import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import {
  AutoGenerateBulkSchedulesDto,
  AutoGenerateSchedulesDto,
  AutoGenerateSchedulesResponseDto,
  ScheduleItemResponseDto,
  ScheduleShortageDto,
} from '../dto';
import { SchedulesRepository, type ScheduleWithDetails } from '../repositories';

const HOURS_PER_SHIFT = 4;
const PERIOD_ORDER: ShiftPeriod[] = [
  ShiftPeriod.MORNING,
  ShiftPeriod.AFTERNOON,
  ShiftPeriod.EVENING,
];

interface StaffCandidate {
  id: string;
  fullName: string;
  phone: string;
  role: Role;
  maxHoursPerWeek: number;
  isPrimary: boolean;
}

@Injectable()
export class SchedulesAutoGeneratorService {
  constructor(private readonly schedulesRepository: SchedulesRepository) {}

  autoGenerate(
    dto: AutoGenerateSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    return this.generateForStores([dto.storeId], dto.startDate, dto.endDate, true);
  }

  async autoGenerateBulk(
    dto: AutoGenerateBulkSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    const targetStoreIds = dto.storeIds?.length
      ? [...new Set(dto.storeIds)]
      : await this.schedulesRepository.findAllStoreIds();

    if (targetStoreIds.length === 0) {
      throw new NotFoundException('Không có cửa hàng nào để xếp lịch');
    }

    return this.generateForStores(targetStoreIds, dto.startDate, dto.endDate);
  }

  private async generateForStores(
    storeIds: string[],
    startStr: string,
    endStr: string,
    ignoreMaxHours = false,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    const startDate = new Date(startStr);
    const endDate = new Date(endStr);

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    const diffDays =
      Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays > 31) {
      throw new BadRequestException('Khoảng ngày không được vượt quá 31 ngày');
    }

    const contexts = await this.schedulesRepository.findStoresSchedulingContext(
      storeIds,
      startDate,
      endDate,
    );
    if (contexts.length !== storeIds.length) {
      throw new NotFoundException('Có cửa hàng không tồn tại');
    }

    const allUserIds = Array.from(
      new Set(contexts.flatMap((ctx) => ctx.userStores.map((us) => us.user.id))),
    );

    const [externalSchedules, publishedSchedules] = await Promise.all([
      this.schedulesRepository.findConflictsInOtherStores({
        userIds: allUserIds,
        excludeStoreIds: storeIds,
        startDate,
        endDate,
      }),
      this.schedulesRepository.findWeeklySchedules({
        startDate,
        endDate,
        storeIds,
        status: ScheduleStatus.PUBLISHED,
      }),
    ]);

    // Trạng thái dùng chung cho toàn bộ các cửa hàng trong đợt xếp lịch
    const busySlots = new Set<string>();
    const assignedHoursMap = new Map<string, number>();
    const assignedDaysMap = new Map<string, Set<string>>();

    const markBusy = (userId: string, workDateStr: string, period: ShiftPeriod) => {
      busySlots.add(`${userId}|${workDateStr}|${period}`);
      assignedHoursMap.set(userId, (assignedHoursMap.get(userId) ?? 0) + HOURS_PER_SHIFT);
      const days = assignedDaysMap.get(userId) ?? new Set<string>();
      days.add(workDateStr);
      assignedDaysMap.set(userId, days);
    };

    for (const ext of externalSchedules) {
      markBusy(ext.userId, this.formatIsoDate(ext.workDate), ext.period);
    }

    // Đếm các ca đã PUBLISHED theo từng (storeId, workDate, period)
    const publishedPerSlot = new Map<string, { count: number; hasLeader: boolean }>();
    for (const pub of publishedSchedules) {
      const dateStr = this.formatIsoDate(pub.workDate);
      markBusy(pub.userId, dateStr, pub.period);

      const slotKey = `${pub.storeId}|${dateStr}|${pub.period}`;
      const info = publishedPerSlot.get(slotKey) ?? { count: 0, hasLeader: false };
      info.count += 1;
      if (pub.user.role === Role.SHIFT_LEADER) {
        info.hasLeader = true;
      }
      publishedPerSlot.set(slotKey, info);
    }

    const candidateUserMap = new Map<
      string,
      { id: string; fullName: string; phone: string; role: Role; maxHoursPerWeek: number }
    >();
    const storeContextMap = new Map(contexts.map((ctx) => [ctx.id, ctx]));

    const dates = this.buildDateList(startDate, endDate);
    const slotsToFill: Array<{
      storeId: string;
      storeName: string;
      date: Date;
      workDateStr: string;
      period: ShiftPeriod;
      requiredStaff: number;
      assignedCount: number;
      needed: number;
      hasLeader: boolean;
      primaryAvailableCount: number;
      availablePartTimeCount: number;
      shiftLeaders: StaffCandidate[];
      partTimers: StaffCandidate[];
      availabilitySet: Set<string>;
    }> = [];

    for (const ctx of contexts) {
      const requirementMap = new Map<string, number>(
        ctx.shiftRequirements.map((req) => [
          `${req.dayOfWeek}|${req.period}`,
          req.requiredStaff,
        ]),
      );

      const availabilitySet = new Set<string>();
      const shiftLeaders: StaffCandidate[] = [];
      const partTimers: StaffCandidate[] = [];

      for (const us of ctx.userStores) {
        candidateUserMap.set(us.user.id, {
          id: us.user.id,
          fullName: us.user.fullName,
          phone: us.user.phone,
          role: us.user.role,
          maxHoursPerWeek: us.user.maxHoursPerWeek,
        });

        const candidate: StaffCandidate = {
          id: us.user.id,
          fullName: us.user.fullName,
          phone: us.user.phone,
          role: us.user.role,
          maxHoursPerWeek: us.user.maxHoursPerWeek,
          isPrimary: us.isPrimary,
        };

        if (us.user.role === Role.SHIFT_LEADER) {
          shiftLeaders.push(candidate);
        } else if (us.user.role === Role.PART_TIME) {
          partTimers.push(candidate);
          for (const av of us.user.availabilities) {
            availabilitySet.add(
              `${us.user.id}|${this.formatIsoDate(av.workDate)}|${av.period}`,
            );
          }
        }
      }

      for (const date of dates) {
        const workDateStr = this.formatIsoDate(date);
        const dayOfWeek = date.getUTCDay();

        for (const period of PERIOD_ORDER) {
          const requiredStaff =
            requirementMap.get(`${dayOfWeek}|${period}`) ?? ctx.staffPerShift;
          const pubInfo = publishedPerSlot.get(`${ctx.id}|${workDateStr}|${period}`) ?? {
            count: 0,
            hasLeader: false,
          };
          const needed = Math.max(0, requiredStaff - pubInfo.count);
          if (needed === 0) {
            continue;
          }

          const availableList = partTimers.filter(
            (pt) =>
              availabilitySet.has(`${pt.id}|${workDateStr}|${period}`) &&
              !busySlots.has(`${pt.id}|${workDateStr}|${period}`),
          );

          slotsToFill.push({
            storeId: ctx.id,
            storeName: ctx.name,
            date,
            workDateStr,
            period,
            requiredStaff,
            assignedCount: pubInfo.count,
            needed,
            hasLeader: pubInfo.hasLeader,
            primaryAvailableCount: availableList.filter((pt) => pt.isPrimary).length,
            availablePartTimeCount: availableList.length,
            shiftLeaders,
            partTimers,
            availabilitySet,
          });
        }
      }
    }

    const draftRecords: Array<{
      storeId: string;
      userId: string;
      workDate: Date;
      period: ShiftPeriod;
    }> = [];

    const fillSlot = (
      slot: (typeof slotsToFill)[number],
      options: { onlyPrimary: boolean; maxTotalInSlot?: number },
    ) => {
      const { onlyPrimary, maxTotalInSlot } = options;
      const targetCount =
        maxTotalInSlot !== undefined
          ? Math.min(slot.requiredStaff, maxTotalInSlot)
          : slot.requiredStaff;
      let toAdd = Math.max(0, targetCount - slot.assignedCount);

      if (toAdd <= 0 || slot.needed <= 0) {
        return;
      }

      if (!slot.hasLeader && toAdd > 0) {
        const leaders = onlyPrimary
          ? slot.shiftLeaders.filter((l) => l.isPrimary)
          : slot.shiftLeaders;
        const leader = this.pickBestCandidate(
          leaders,
          slot.workDateStr,
          slot.period,
          busySlots,
          assignedHoursMap,
          assignedDaysMap,
          ignoreMaxHours,
        );
        if (leader) {
          markBusy(leader.id, slot.workDateStr, slot.period);
          draftRecords.push({
            storeId: slot.storeId,
            userId: leader.id,
            workDate: slot.date,
            period: slot.period,
          });
          slot.hasLeader = true;
          slot.assignedCount += 1;
          slot.needed -= 1;
          toAdd -= 1;
        }
      }

      while (toAdd > 0 && slot.needed > 0) {
        const availablePartTimers = slot.partTimers.filter(
          (pt) =>
            (!onlyPrimary || pt.isPrimary) &&
            slot.availabilitySet.has(`${pt.id}|${slot.workDateStr}|${slot.period}`),
        );
        const picked = this.pickBestCandidate(
          availablePartTimers,
          slot.workDateStr,
          slot.period,
          busySlots,
          assignedHoursMap,
          assignedDaysMap,
          ignoreMaxHours,
        );

        if (!picked) {
          break;
        }

        markBusy(picked.id, slot.workDateStr, slot.period);
        draftRecords.push({
          storeId: slot.storeId,
          userId: picked.id,
          workDate: slot.date,
          period: slot.period,
        });
        slot.assignedCount += 1;
        slot.needed -= 1;
        toAdd -= 1;
      }
    };

    // Pha 1: Đảm bảo mỗi ca có tối thiểu 1 người trước (tránh để ca nào trống 0 người)
    const emptySlots = slotsToFill.filter((slot) => slot.assignedCount === 0);
    emptySlots.sort((a, b) => a.primaryAvailableCount - b.primaryAvailableCount);
    for (const slot of emptySlots) {
      fillSlot(slot, { onlyPrimary: true, maxTotalInSlot: 1 });
    }

    const stillEmptySlots = emptySlots.filter((slot) => slot.assignedCount === 0);
    stillEmptySlots.sort((a, b) => a.availablePartTimeCount - b.availablePartTimeCount);
    for (const slot of stillEmptySlots) {
      fillSlot(slot, { onlyPrimary: false, maxTotalInSlot: 1 });
    }

    // Pha 2: Lấp đầy định mức còn lại (ưu tiên nhân viên chính trước, hỗ trợ sau)
    const slotsNeedingMore = slotsToFill.filter((slot) => slot.needed > 0);
    slotsNeedingMore.sort((a, b) => a.primaryAvailableCount - b.primaryAvailableCount);
    for (const slot of slotsNeedingMore) {
      fillSlot(slot, { onlyPrimary: true });
    }

    const remainingSlots = slotsNeedingMore.filter((slot) => slot.needed > 0);
    remainingSlots.sort((a, b) => a.availablePartTimeCount - b.availablePartTimeCount);
    for (const slot of remainingSlots) {
      fillSlot(slot, { onlyPrimary: false });
    }

    const shortages: ScheduleShortageDto[] = remainingSlots
      .filter((slot) => slot.needed > 0)
      .map((slot) => ({
        storeId: slot.storeId,
        storeName: slot.storeName,
        workDate: slot.workDateStr,
        period: slot.period,
        requiredStaff: slot.requiredStaff,
        assignedCount: slot.requiredStaff - slot.needed,
        missingCount: slot.needed,
        reason: !slot.hasLeader
          ? 'Thiếu trưởng ca và/hoặc nhân viên Part-time rảnh hợp lệ'
          : ignoreMaxHours
            ? 'Không đủ nhân viên Part-time đăng ký rảnh cho ca này'
            : 'Không đủ nhân viên Part-time đăng ký rảnh hoặc đã vượt maxHoursPerWeek',
      }));

    shortages.sort((a, b) => {
      if (a.workDate !== b.workDate) {
        return a.workDate.localeCompare(b.workDate);
      }
      const pDiff = PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period);
      if (pDiff !== 0) return pDiff;
      return a.storeName.localeCompare(b.storeName, 'vi');
    });

    const draftItems: ScheduleItemResponseDto[] = draftRecords.map((r) => {
      const workDate = this.formatIsoDate(r.workDate);
      const user = candidateUserMap.get(r.userId)!;
      const store = storeContextMap.get(r.storeId)!;
      return {
        id: `preview-${r.storeId}-${workDate}-${r.period}-${r.userId}`,
        storeId: r.storeId,
        userId: r.userId,
        workDate,
        period: r.period,
        status: ScheduleStatus.DRAFT,
        user,
        store: {
          id: store.id,
          name: store.name,
        },
      };
    });

    const items = [...this.toItemResponses(publishedSchedules), ...draftItems].sort(
      (a, b) => {
        if (a.workDate !== b.workDate) {
          return a.workDate.localeCompare(b.workDate);
        }
        const pDiff = PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period);
        if (pDiff !== 0) return pDiff;
        return a.user.fullName.localeCompare(b.user.fullName, 'vi');
      },
    );

    return {
      items,
      shortages,
    };
  }

  private pickBestCandidate(
    candidates: StaffCandidate[],
    workDateStr: string,
    period: ShiftPeriod,
    busySlots: Set<string>,
    assignedHoursMap: Map<string, number>,
    assignedDaysMap: Map<string, Set<string>>,
    ignoreMaxHours: boolean,
  ): StaffCandidate | null {
    const eligible = candidates.filter((c) => {
      if (busySlots.has(`${c.id}|${workDateStr}|${period}`)) {
        return false;
      }
      if (!ignoreMaxHours) {
        const currentHours = assignedHoursMap.get(c.id) ?? 0;
        if (currentHours + HOURS_PER_SHIFT > c.maxHoursPerWeek) {
          return false;
        }
      }
      return true;
    });

    if (eligible.length === 0) {
      return null;
    }

    eligible.sort((a, b) => {
      if (a.isPrimary !== b.isPrimary) {
        return a.isPrimary ? -1 : 1;
      }

      const aWorkedToday = assignedDaysMap.get(a.id)?.has(workDateStr) ?? false;
      const bWorkedToday = assignedDaysMap.get(b.id)?.has(workDateStr) ?? false;
      if (aWorkedToday !== bWorkedToday) {
        return aWorkedToday ? 1 : -1;
      }

      const aHours = assignedHoursMap.get(a.id) ?? 0;
      const bHours = assignedHoursMap.get(b.id) ?? 0;
      if (aHours !== bHours) {
        return aHours - bHours;
      }

      return a.fullName.localeCompare(b.fullName, 'vi');
    });

    return eligible[0];
  }

  private buildDateList(startDate: Date, endDate: Date): Date[] {
    const dates: Date[] = [];
    const current = new Date(startDate);
    while (current <= endDate) {
      dates.push(new Date(current));
      current.setUTCDate(current.getUTCDate() + 1);
    }
    return dates;
  }

  private formatIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private toItemResponses(records: ScheduleWithDetails[]): ScheduleItemResponseDto[] {
    return records.map((r) => ({
      id: r.id,
      storeId: r.storeId,
      userId: r.userId,
      workDate: this.formatIsoDate(r.workDate),
      period: r.period,
      status: r.status,
      user: r.user,
      store: r.store,
    }));
  }
}
