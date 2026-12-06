import { Injectable } from '@nestjs/common';
import { Role, ShiftPeriod } from '@prisma/client';
import {
  CLOPENING_PENALTY,
  CONTIGUOUS_SECOND_SHIFT_LEADER_PENALTY,
  CONTIGUOUS_SECOND_SHIFT_PART_TIME_PENALTY,
  HOURS_PER_SHIFT,
  LEADER_OFF_DAY_POOL,
  MAX_LEADER_WORK_DAYS_PER_WEEK,
  MAX_SHIFTS_PER_DAY,
  PERIOD_ORDER,
  SPLIT_SHIFT_PENALTY,
} from './scheduler.constants';
import type {
  SchedulerDraftAssignment,
  SchedulerEngineInput,
  SchedulerEngineResult,
  SchedulerShortage,
  SchedulerStaffMember,
  SchedulerStoreInput,
} from './scheduler.types';
import {
  addUtcDays,
  buildDateList,
  compareShiftPeriod,
  computeWeeklyRotationRank,
  formatIsoDate,
  getCalendarWeekIndex,
  getCalendarWeekKey,
  parseIsoDateUtc,
  toUtcDateOnly,
} from './scheduler.utils';

interface NormalizedCandidate {
  id: string;
  fullName: string;
  phone: string;
  role: Role;
  maxHoursPerWeek: number;
  isPrimary: boolean;
  hasExplicitAvailability: boolean;
  availabilitySet: Set<string>;
  daysOffSet: Set<string>;
}

interface SlotState {
  storeId: string;
  storeName: string;
  date: Date;
  workDateStr: string;
  prevDateStr: string;
  nextDateStr: string;
  weekKey: string;
  period: ShiftPeriod;
  requiredStaff: number;
  assignedCount: number;
  needed: number;
  hasLeader: boolean;
  shiftLeaders: NormalizedCandidate[];
  partTimers: NormalizedCandidate[];
}

interface SchedulingState {
  busySlots: Set<string>;
  dailyPeriodsMap: Map<string, Set<ShiftPeriod>>;
  weeklyHoursMap: Map<string, number>;
  weeklyDaysMap: Map<string, Set<string>>;
  publishedPerSlot: Map<string, { count: number; hasLeader: boolean }>;
  leaderAutoOffDatesMap: Map<string, Set<string>>;
}

interface MrvPassConfig {
  role: Role;
  onlyPrimary: boolean;
  allowOvertimeNow: boolean;
  maxTotalInSlot?: number;
}

@Injectable()
export class ScheduleEngine {
  generate(input: SchedulerEngineInput): SchedulerEngineResult {
    const allowOvertime = input.options?.allowOvertime ?? true;
    const startDate = toUtcDateOnly(input.startDate);
    const endDate = toUtcDateOnly(input.endDate);
    const dates = buildDateList(startDate, endDate);

    const state = this.initializeState(input);
    const { slotsToFill, candidateOpenSlotsMap } = this.buildSlotsAndIndex(
      input.stores,
      dates,
      state,
    );
    this.assignStaggeredLeaderOffDays(input.stores, dates, state);

    const draftAssignments: SchedulerDraftAssignment[] = [];

    // Pha 1: Phân bổ riêng SHIFT_LEADER trong định mức giờ tuần (ưu tiên nhân sự chính -> hỗ trợ)
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.SHIFT_LEADER,
      onlyPrimary: true,
      allowOvertimeNow: false,
    });
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.SHIFT_LEADER,
      onlyPrimary: false,
      allowOvertimeNow: false,
    });

    // Pha 2A: Chống trắng ca (0 người) bằng PART_TIME trong định mức giờ tuần
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.PART_TIME,
      onlyPrimary: true,
      allowOvertimeNow: false,
      maxTotalInSlot: 1,
    });
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.PART_TIME,
      onlyPrimary: false,
      allowOvertimeNow: false,
      maxTotalInSlot: 1,
    });

    // Pha 2B: Lấp đầy định mức PART_TIME còn lại trong định mức giờ tuần
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.PART_TIME,
      onlyPrimary: true,
      allowOvertimeNow: false,
    });
    this.runDynamicMrvPass(slotsToFill, state, candidateOpenSlotsMap, draftAssignments, {
      role: Role.PART_TIME,
      onlyPrimary: false,
      allowOvertimeNow: false,
    });

    // Pha 3: Fallback Soft-Constraint Overtime (chỉ kích hoạt cho ca vẫn còn thiếu người)
    if (allowOvertime) {
      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.SHIFT_LEADER,
          onlyPrimary: true,
          allowOvertimeNow: true,
        },
      );
      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.SHIFT_LEADER,
          onlyPrimary: false,
          allowOvertimeNow: true,
        },
      );

      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.PART_TIME,
          onlyPrimary: true,
          allowOvertimeNow: true,
          maxTotalInSlot: 1,
        },
      );
      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.PART_TIME,
          onlyPrimary: false,
          allowOvertimeNow: true,
          maxTotalInSlot: 1,
        },
      );

      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.PART_TIME,
          onlyPrimary: true,
          allowOvertimeNow: true,
        },
      );
      this.runDynamicMrvPass(
        slotsToFill,
        state,
        candidateOpenSlotsMap,
        draftAssignments,
        {
          role: Role.PART_TIME,
          onlyPrimary: false,
          allowOvertimeNow: true,
        },
      );
    }

    draftAssignments.sort((a, b) => {
      const aDate = formatIsoDate(a.workDate);
      const bDate = formatIsoDate(b.workDate);
      if (aDate !== bDate) {
        return aDate.localeCompare(bDate);
      }
      const pDiff = compareShiftPeriod(a.period, b.period);
      if (pDiff !== 0) return pDiff;
      if (a.storeId !== b.storeId) {
        return a.storeId.localeCompare(b.storeId);
      }
      return a.userId.localeCompare(b.userId);
    });

    const shortages = this.buildShortages(slotsToFill, allowOvertime);

    return {
      draftAssignments,
      shortages,
    };
  }

  private initializeState(input: SchedulerEngineInput): SchedulingState {
    const state: SchedulingState = {
      busySlots: new Set<string>(),
      dailyPeriodsMap: new Map<string, Set<ShiftPeriod>>(),
      weeklyHoursMap: new Map<string, number>(),
      weeklyDaysMap: new Map<string, Set<string>>(),
      publishedPerSlot: new Map<string, { count: number; hasLeader: boolean }>(),
      leaderAutoOffDatesMap: new Map<string, Set<string>>(),
    };

    for (const ext of input.externalAssignments) {
      const normalizedDate = toUtcDateOnly(ext.workDate);
      const dateStr = formatIsoDate(normalizedDate);
      const weekKey = getCalendarWeekKey(normalizedDate);
      this.markBusy(state, ext.userId, dateStr, weekKey, ext.period);
    }

    for (const pub of input.publishedAssignments) {
      const normalizedDate = toUtcDateOnly(pub.workDate);
      const dateStr = formatIsoDate(normalizedDate);
      const weekKey = getCalendarWeekKey(normalizedDate);
      this.markBusy(state, pub.userId, dateStr, weekKey, pub.period);

      const slotKey = `${pub.storeId}|${dateStr}|${pub.period}`;
      const info = state.publishedPerSlot.get(slotKey) ?? {
        count: 0,
        hasLeader: false,
      };
      info.count += 1;
      if (pub.userRole === Role.SHIFT_LEADER) {
        info.hasLeader = true;
      }
      state.publishedPerSlot.set(slotKey, info);
    }

    return state;
  }

  private markBusy(
    state: SchedulingState,
    userId: string,
    workDateStr: string,
    weekKey: string,
    period: ShiftPeriod,
  ): void {
    const slotKey = `${userId}|${workDateStr}|${period}`;
    if (state.busySlots.has(slotKey)) {
      return;
    }
    state.busySlots.add(slotKey);

    const dayKey = `${userId}|${workDateStr}`;
    const dailyPeriods = state.dailyPeriodsMap.get(dayKey) ?? new Set<ShiftPeriod>();
    dailyPeriods.add(period);
    state.dailyPeriodsMap.set(dayKey, dailyPeriods);

    const userWeekKey = `${userId}|${weekKey}`;
    state.weeklyHoursMap.set(
      userWeekKey,
      (state.weeklyHoursMap.get(userWeekKey) ?? 0) + HOURS_PER_SHIFT,
    );

    const weekDays = state.weeklyDaysMap.get(userWeekKey) ?? new Set<string>();
    weekDays.add(workDateStr);
    state.weeklyDaysMap.set(userWeekKey, weekDays);
  }

  private normalizeCandidate(member: SchedulerStaffMember): NormalizedCandidate {
    const availabilitySet = new Set<string>();
    for (const av of member.availabilities) {
      availabilitySet.add(`${formatIsoDate(av.workDate)}|${av.period}`);
    }

    const daysOffSet = new Set<string>();
    if (member.daysOff) {
      for (const rawOff of member.daysOff) {
        if (rawOff instanceof Date) {
          daysOffSet.add(formatIsoDate(rawOff));
        } else {
          const parsed = parseIsoDateUtc(rawOff);
          if (parsed) {
            daysOffSet.add(formatIsoDate(parsed));
          }
        }
      }
    }

    return {
      id: member.id,
      fullName: member.fullName,
      phone: member.phone,
      role: member.role,
      maxHoursPerWeek: member.maxHoursPerWeek,
      isPrimary: member.isPrimary,
      hasExplicitAvailability: availabilitySet.size > 0,
      availabilitySet,
      daysOffSet,
    };
  }

  private buildSlotsAndIndex(
    stores: SchedulerStoreInput[],
    dates: Date[],
    state: SchedulingState,
  ): {
    slotsToFill: SlotState[];
    candidateOpenSlotsMap: Map<string, SlotState[]>;
  } {
    const slotsToFill: SlotState[] = [];
    const candidateOpenSlotsMap = new Map<string, SlotState[]>();

    const registerCandidateSlot = (candidateId: string, slot: SlotState) => {
      const list = candidateOpenSlotsMap.get(candidateId) ?? [];
      list.push(slot);
      candidateOpenSlotsMap.set(candidateId, list);
    };

    for (const store of stores) {
      const requirementMap = new Map<string, number>(
        store.shiftRequirements.map((req) => [
          `${req.dayOfWeek}|${req.period}`,
          req.requiredStaff,
        ]),
      );

      const shiftLeaders: NormalizedCandidate[] = [];
      const partTimers: NormalizedCandidate[] = [];

      for (const member of store.staff) {
        const normalized = this.normalizeCandidate(member);
        if (normalized.role === Role.SHIFT_LEADER) {
          shiftLeaders.push(normalized);
        } else if (normalized.role === Role.PART_TIME) {
          partTimers.push(normalized);
        }
      }

      for (const date of dates) {
        const workDateStr = formatIsoDate(date);
        const prevDateStr = formatIsoDate(addUtcDays(date, -1));
        const nextDateStr = formatIsoDate(addUtcDays(date, 1));
        const weekKey = getCalendarWeekKey(date);
        const dayOfWeek = date.getUTCDay();

        for (const period of PERIOD_ORDER) {
          const requiredStaff =
            requirementMap.get(`${dayOfWeek}|${period}`) ?? store.staffPerShift;
          const pubInfo = state.publishedPerSlot.get(
            `${store.id}|${workDateStr}|${period}`,
          ) ?? {
            count: 0,
            hasLeader: false,
          };
          const needed = Math.max(0, requiredStaff - pubInfo.count);
          if (needed === 0) {
            continue;
          }

          const slot: SlotState = {
            storeId: store.id,
            storeName: store.name,
            date,
            workDateStr,
            prevDateStr,
            nextDateStr,
            weekKey,
            period,
            requiredStaff,
            assignedCount: pubInfo.count,
            needed,
            hasLeader: pubInfo.hasLeader,
            shiftLeaders,
            partTimers,
          };

          slotsToFill.push(slot);

          for (const leader of shiftLeaders) {
            if (
              !leader.daysOffSet.has(workDateStr) &&
              (!leader.hasExplicitAvailability ||
                leader.availabilitySet.has(`${workDateStr}|${period}`))
            ) {
              registerCandidateSlot(leader.id, slot);
            }
          }

          for (const pt of partTimers) {
            if (
              !pt.daysOffSet.has(workDateStr) &&
              pt.availabilitySet.has(`${workDateStr}|${period}`)
            ) {
              registerCandidateSlot(pt.id, slot);
            }
          }
        }
      }
    }

    return { slotsToFill, candidateOpenSlotsMap };
  }

  /**
   * Bố trí ngày off lệch nhau (staggered) vào ngày thường cho các SHIFT_LEADER
   * chưa đăng ký lịch rảnh/ngày nghỉ tường minh khi xếp lịch cho tuần mở cửa đủ 7 ngày.
   * Tránh tình trạng nhiều Trưởng ca làm liên tục Thứ 2 -> Thứ 7 rồi đồng loạt nghỉ hết vào Chủ nhật.
   */
  private assignStaggeredLeaderOffDays(
    stores: SchedulerStoreInput[],
    dates: Date[],
    state: SchedulingState,
  ): void {
    const datesByWeek = new Map<string, Date[]>();
    for (const date of dates) {
      const weekKey = getCalendarWeekKey(date);
      const list = datesByWeek.get(weekKey) ?? [];
      list.push(date);
      datesByWeek.set(weekKey, list);
    }

    // Gán mỗi Trưởng ca vào đúng 1 cửa hàng đại diện (ưu tiên cửa hàng chính isPrimary)
    const leaderHomeStoreMap = new Map<string, string>();
    const leaderHasCustomSchedule = new Set<string>();

    for (const store of stores) {
      for (const member of store.staff) {
        if (member.role !== Role.SHIFT_LEADER) {
          continue;
        }
        if (
          member.availabilities.length > 0 ||
          (member.daysOff && member.daysOff.length > 0)
        ) {
          leaderHasCustomSchedule.add(member.id);
        }
        if (member.isPrimary || !leaderHomeStoreMap.has(member.id)) {
          leaderHomeStoreMap.set(member.id, store.id);
        }
      }
    }

    for (const store of stores) {
      const requirementMap = new Map<string, number>(
        store.shiftRequirements.map((req) => [
          `${req.dayOfWeek}|${req.period}`,
          req.requiredStaff,
        ]),
      );

      const autoOffLeaders = store.staff
        .filter(
          (m) =>
            m.role === Role.SHIFT_LEADER &&
            leaderHomeStoreMap.get(m.id) === store.id &&
            !leaderHasCustomSchedule.has(m.id),
        )
        .sort((a, b) => a.id.localeCompare(b.id));

      if (autoOffLeaders.length === 0) {
        continue;
      }

      for (const [weekKey, weekDates] of datesByWeek.entries()) {
        if (weekDates.length < 7) {
          continue;
        }

        // Kiểm tra cửa hàng có mở cửa cả 7 ngày trong tuần đó không
        const openDateByDayOfWeek = new Map<number, string>();
        for (const d of weekDates) {
          const dow = d.getUTCDay();
          const hasDemand = PERIOD_ORDER.some(
            (p) => (requirementMap.get(`${dow}|${p}`) ?? store.staffPerShift) > 0,
          );
          if (hasDemand) {
            openDateByDayOfWeek.set(dow, formatIsoDate(d));
          }
        }

        // Nếu quán đã đóng cửa >= 1 ngày trong tuần, Trưởng ca tự động có ngày nghỉ
        if (openDateByDayOfWeek.size < 7) {
          continue;
        }

        const weekIndex = getCalendarWeekIndex(weekDates[0]);

        for (let idx = 0; idx < autoOffLeaders.length; idx += 1) {
          const leader = autoOffLeaders[idx];
          const existingWorkedDays =
            state.weeklyDaysMap.get(`${leader.id}|${weekKey}`) ?? new Set<string>();

          // Nếu Trưởng ca đã có lịch chốt >= 6 ngày thì ngày còn lại tự động bị chặn bởi MAX_LEADER_WORK_DAYS_PER_WEEK
          if (existingWorkedDays.size >= MAX_LEADER_WORK_DAYS_PER_WEEK) {
            continue;
          }

          for (let step = 0; step < LEADER_OFF_DAY_POOL.length; step += 1) {
            const candidateDow =
              LEADER_OFF_DAY_POOL[(idx + weekIndex + step) % LEADER_OFF_DAY_POOL.length];
            const offDateStr = openDateByDayOfWeek.get(candidateDow);
            if (offDateStr && !existingWorkedDays.has(offDateStr)) {
              const offSet =
                state.leaderAutoOffDatesMap.get(leader.id) ?? new Set<string>();
              offSet.add(offDateStr);
              state.leaderAutoOffDatesMap.set(leader.id, offSet);
              break;
            }
          }
        }
      }
    }
  }

  /**
   * Chạy 1 pha gán nhân sự theo Dynamic MRV (Minimum Remaining Values):
   * trước mỗi lượt gán 1 vị trí, tính lại số ứng viên hợp lệ thực tế của toàn bộ các ca,
   * luôn chọn ca khan hiếm nhất (> 0 ứng viên) để gán trước rồi cập nhật trạng thái ngay.
   */
  private runDynamicMrvPass(
    slotsToFill: SlotState[],
    state: SchedulingState,
    candidateOpenSlotsMap: Map<string, SlotState[]>,
    draftAssignments: SchedulerDraftAssignment[],
    config: MrvPassConfig,
  ): void {
    while (true) {
      let bestSlot: SlotState | null = null;
      let bestEligibleCandidates: NormalizedCandidate[] = [];

      for (const slot of slotsToFill) {
        if (slot.needed <= 0) {
          continue;
        }
        if (
          config.maxTotalInSlot !== undefined &&
          slot.assignedCount >= config.maxTotalInSlot
        ) {
          continue;
        }
        if (config.role === Role.SHIFT_LEADER && slot.hasLeader) {
          continue;
        }

        const pool =
          config.role === Role.SHIFT_LEADER ? slot.shiftLeaders : slot.partTimers;
        const eligible = pool.filter((c) =>
          this.isCandidateEligible(c, slot, state, config),
        );

        if (eligible.length === 0) {
          continue;
        }

        if (
          bestSlot === null ||
          this.isMoreConstrainedSlot(
            slot,
            eligible.length,
            bestSlot,
            bestEligibleCandidates.length,
          )
        ) {
          bestSlot = slot;
          bestEligibleCandidates = eligible;
        }
      }

      if (bestSlot === null) {
        break;
      }

      const picked = this.pickBestCandidate(
        bestEligibleCandidates,
        bestSlot,
        state,
        candidateOpenSlotsMap,
      );

      this.markBusy(
        state,
        picked.id,
        bestSlot.workDateStr,
        bestSlot.weekKey,
        bestSlot.period,
      );
      draftAssignments.push({
        storeId: bestSlot.storeId,
        userId: picked.id,
        workDate: bestSlot.date,
        period: bestSlot.period,
      });

      if (config.role === Role.SHIFT_LEADER) {
        bestSlot.hasLeader = true;
      }
      bestSlot.assignedCount += 1;
      bestSlot.needed -= 1;
    }
  }

  private isMoreConstrainedSlot(
    candidateSlot: SlotState,
    candidateEligibleCount: number,
    currentBestSlot: SlotState,
    currentBestEligibleCount: number,
  ): boolean {
    if (candidateEligibleCount !== currentBestEligibleCount) {
      return candidateEligibleCount < currentBestEligibleCount;
    }
    if (candidateSlot.assignedCount !== currentBestSlot.assignedCount) {
      return candidateSlot.assignedCount < currentBestSlot.assignedCount;
    }
    if (candidateSlot.workDateStr !== currentBestSlot.workDateStr) {
      return candidateSlot.workDateStr < currentBestSlot.workDateStr;
    }
    const periodDiff = compareShiftPeriod(
      candidateSlot.period,
      currentBestSlot.period,
    );
    if (periodDiff !== 0) {
      return periodDiff < 0;
    }
    return candidateSlot.storeId < currentBestSlot.storeId;
  }

  private isCandidateEligible(
    candidate: NormalizedCandidate,
    slot: SlotState,
    state: SchedulingState,
    config: MrvPassConfig,
  ): boolean {
    if (config.onlyPrimary && !candidate.isPrimary) {
      return false;
    }

    const { workDateStr, weekKey, period } = slot;

    if (state.busySlots.has(`${candidate.id}|${workDateStr}|${period}`)) {
      return false;
    }

    // Chặn cứng tối đa 2 ca / ngày (Ergonomics Hard Constraint)
    const todayPeriods = state.dailyPeriodsMap.get(`${candidate.id}|${workDateStr}`);
    if (todayPeriods && todayPeriods.size >= MAX_SHIFTS_PER_DAY) {
      return false;
    }

    if (candidate.daysOffSet.has(workDateStr)) {
      return false;
    }

    if (candidate.role === Role.PART_TIME) {
      if (!candidate.availabilitySet.has(`${workDateStr}|${period}`)) {
        return false;
      }
    } else if (candidate.role === Role.SHIFT_LEADER) {
      if (
        candidate.hasExplicitAvailability &&
        !candidate.availabilitySet.has(`${workDateStr}|${period}`)
      ) {
        return false;
      }

      if (state.leaderAutoOffDatesMap.get(candidate.id)?.has(workDateStr)) {
        return false;
      }

      const weekDays = state.weeklyDaysMap.get(`${candidate.id}|${weekKey}`);
      const alreadyWorkingToday = weekDays?.has(workDateStr) ?? false;
      if (
        !alreadyWorkingToday &&
        (weekDays?.size ?? 0) >= MAX_LEADER_WORK_DAYS_PER_WEEK
      ) {
        return false;
      }
    }

    if (!config.allowOvertimeNow) {
      const currentWeekHours =
        state.weeklyHoursMap.get(`${candidate.id}|${weekKey}`) ?? 0;
      if (currentWeekHours + HOURS_PER_SHIFT > candidate.maxHoursPerWeek) {
        return false;
      }
    }

    return true;
  }

  private pickBestCandidate(
    eligible: NormalizedCandidate[],
    slot: SlotState,
    state: SchedulingState,
    candidateOpenSlotsMap: Map<string, SlotState[]>,
  ): NormalizedCandidate {
    const metricsMap = new Map<
      string,
      {
        wouldOvertime: boolean;
        overtimeExcessHours: number;
        ergonomicPenalty: number;
        currentWeekHours: number;
        remainingFlexibility: number;
        rotationRank: number;
      }
    >();

    for (const c of eligible) {
      const currentWeekHours =
        state.weeklyHoursMap.get(`${c.id}|${slot.weekKey}`) ?? 0;
      const projectedHours = currentWeekHours + HOURS_PER_SHIFT;
      const overtimeExcessHours = Math.max(0, projectedHours - c.maxHoursPerWeek);

      metricsMap.set(c.id, {
        wouldOvertime: overtimeExcessHours > 0,
        overtimeExcessHours,
        ergonomicPenalty: this.computeErgonomicPenalty(c, slot, state),
        currentWeekHours,
        remainingFlexibility: this.countRemainingFlexibility(
          c.id,
          state,
          candidateOpenSlotsMap,
        ),
        rotationRank: computeWeeklyRotationRank(c.id, slot.weekKey),
      });
    }

    const sorted = [...eligible].sort((a, b) => {
      const ma = metricsMap.get(a.id)!;
      const mb = metricsMap.get(b.id)!;

      // 1. Ưu tiên tuyệt đối ứng viên không vượt maxHoursPerWeek (Soft-constraint overtime)
      if (ma.wouldOvertime !== mb.wouldOvertime) {
        return ma.wouldOvertime ? 1 : -1;
      }
      if (ma.wouldOvertime && ma.overtimeExcessHours !== mb.overtimeExcessHours) {
        return ma.overtimeExcessHours - mb.overtimeExcessHours;
      }

      // 2. Ưu tiên nhân sự thuộc cửa hàng chính (isPrimary)
      if (a.isPrimary !== b.isPrimary) {
        return a.isPrimary ? -1 : 1;
      }

      // 3. Điểm phạt thể lực (ca đôi liền kề, Clopening Tối -> Sáng, ca gãy Sáng - Tối)
      if (ma.ergonomicPenalty !== mb.ergonomicPenalty) {
        return ma.ergonomicPenalty - mb.ergonomicPenalty;
      }

      // 4. Cân bằng tổng giờ làm trong tuần dương lịch hiện tại
      if (ma.currentWeekHours !== mb.currentWeekHours) {
        return ma.currentWeekHours - mb.currentWeekHours;
      }

      // 5. Ưu tiên ứng viên còn ít ca rảnh khả dụng hơn (Least Flexible Candidate First)
      if (ma.remainingFlexibility !== mb.remainingFlexibility) {
        return ma.remainingFlexibility - mb.remainingFlexibility;
      }

      // 6. Tie-breaker xoay vòng công bằng theo tuần (không thiên vị tên ABC)
      if (ma.rotationRank !== mb.rotationRank) {
        return ma.rotationRank - mb.rotationRank;
      }

      return a.id.localeCompare(b.id);
    });

    return sorted[0];
  }

  private computeErgonomicPenalty(
    candidate: NormalizedCandidate,
    slot: SlotState,
    state: SchedulingState,
  ): number {
    let penalty = 0;

    const todayPeriods = state.dailyPeriodsMap.get(
      `${candidate.id}|${slot.workDateStr}`,
    );
    if (todayPeriods && todayPeriods.size > 0) {
      const isSplitShift =
        (slot.period === ShiftPeriod.MORNING &&
          todayPeriods.has(ShiftPeriod.EVENING)) ||
        (slot.period === ShiftPeriod.EVENING &&
          todayPeriods.has(ShiftPeriod.MORNING));

      if (isSplitShift) {
        penalty += SPLIT_SHIFT_PENALTY;
      } else {
        penalty +=
          candidate.role === Role.SHIFT_LEADER
            ? CONTIGUOUS_SECOND_SHIFT_LEADER_PENALTY
            : CONTIGUOUS_SECOND_SHIFT_PART_TIME_PENALTY;
      }
    }

    // Kiểm tra Clopening 2 chiều: Tối hôm trước -> Sáng hôm nay, hoặc Tối hôm nay -> Sáng ngày mai
    if (slot.period === ShiftPeriod.MORNING) {
      const prevPeriods = state.dailyPeriodsMap.get(
        `${candidate.id}|${slot.prevDateStr}`,
      );
      if (prevPeriods?.has(ShiftPeriod.EVENING)) {
        penalty += CLOPENING_PENALTY;
      }
    } else if (slot.period === ShiftPeriod.EVENING) {
      const nextPeriods = state.dailyPeriodsMap.get(
        `${candidate.id}|${slot.nextDateStr}`,
      );
      if (nextPeriods?.has(ShiftPeriod.MORNING)) {
        penalty += CLOPENING_PENALTY;
      }
    }

    return penalty;
  }

  private countRemainingFlexibility(
    candidateId: string,
    state: SchedulingState,
    candidateOpenSlotsMap: Map<string, SlotState[]>,
  ): number {
    const candidateSlots = candidateOpenSlotsMap.get(candidateId);
    if (!candidateSlots || candidateSlots.length === 0) {
      return 0;
    }

    const availableKeys = new Set<string>();
    const autoOffDates = state.leaderAutoOffDatesMap.get(candidateId);

    for (const s of candidateSlots) {
      if (s.needed <= 0) {
        continue;
      }
      if (autoOffDates?.has(s.workDateStr)) {
        continue;
      }
      const timeKey = `${s.workDateStr}|${s.period}`;
      if (state.busySlots.has(`${candidateId}|${timeKey}`)) {
        continue;
      }
      const todayCount =
        state.dailyPeriodsMap.get(`${candidateId}|${s.workDateStr}`)?.size ?? 0;
      if (todayCount >= MAX_SHIFTS_PER_DAY) {
        continue;
      }
      availableKeys.add(timeKey);
    }

    return availableKeys.size;
  }

  private buildShortages(
    slotsToFill: SlotState[],
    allowOvertime: boolean,
  ): SchedulerShortage[] {
    const shortages: SchedulerShortage[] = slotsToFill
      .filter((slot) => slot.needed > 0)
      .map((slot) => ({
        storeId: slot.storeId,
        storeName: slot.storeName,
        workDate: slot.workDateStr,
        period: slot.period,
        requiredStaff: slot.requiredStaff,
        assignedCount: slot.requiredStaff - slot.needed,
        missingCount: slot.needed,
        reason:
          !slot.hasLeader && slot.shiftLeaders.length > 0
            ? 'Thiếu trưởng ca hợp lệ (chạm giới hạn ca/ngày, ngày nghỉ tuần hoặc giờ tuần) và/hoặc nhân viên Part-time rảnh'
            : allowOvertime
              ? 'Không đủ nhân viên đăng ký rảnh hợp lệ (hoặc đã chạm giới hạn tối đa 2 ca/ngày)'
              : 'Không đủ nhân viên đăng ký rảnh hợp lệ (hoặc đã chạm giới hạn 2 ca/ngày / maxHoursPerWeek)',
      }));

    shortages.sort((a, b) => {
      if (a.workDate !== b.workDate) {
        return a.workDate.localeCompare(b.workDate);
      }
      const pDiff = compareShiftPeriod(a.period, b.period);
      if (pDiff !== 0) return pDiff;
      return a.storeName.localeCompare(b.storeName, 'vi');
    });

    return shortages;
  }
}
