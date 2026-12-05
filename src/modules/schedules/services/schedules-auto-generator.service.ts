import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import {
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

  async autoGenerate(
    dto: AutoGenerateSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    const diffDays =
      Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
    if (diffDays > 31) {
      throw new BadRequestException('Khoảng ngày không được vượt quá 31 ngày');
    }

    const [context] = await this.schedulesRepository.findStoresSchedulingContext(
      [dto.storeId],
      startDate,
      endDate,
    );
    if (!context) {
      throw new NotFoundException('Cửa hàng không tồn tại');
    }

    const allStoreUserIds = context.userStores.map((us) => us.user.id);

    const [externalSchedules, publishedInStore] = await Promise.all([
      this.schedulesRepository.findConflictsInOtherStores({
        userIds: allStoreUserIds,
        excludeStoreIds: [dto.storeId],
        startDate,
        endDate,
      }),
      this.schedulesRepository.findWeeklySchedules({
        startDate,
        endDate,
        storeId: dto.storeId,
        status: ScheduleStatus.PUBLISHED,
      }),
    ]);

    // Theo dõi các ca nhân viên đã bận (ở quán khác hoặc ca đã PUBLISHED tại quán này)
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

    const publishedPerSlot = new Map<string, { count: number; hasLeader: boolean }>();
    for (const pub of publishedInStore) {
      const dateStr = this.formatIsoDate(pub.workDate);
      markBusy(pub.userId, dateStr, pub.period);

      const slotKey = `${dateStr}|${pub.period}`;
      const info = publishedPerSlot.get(slotKey) ?? { count: 0, hasLeader: false };
      info.count += 1;
      if (pub.user.role === Role.SHIFT_LEADER) {
        info.hasLeader = true;
      }
      publishedPerSlot.set(slotKey, info);
    }

    // Map định mức nhân sự theo (dayOfWeek, period) và tập lịch rảnh của Part-time
    const requirementMap = new Map<string, number>(
      context.shiftRequirements.map((req) => [
        `${req.dayOfWeek}|${req.period}`,
        req.requiredStaff,
      ]),
    );

    const availabilitySet = new Set<string>();
    const shiftLeaders: StaffCandidate[] = [];
    const partTimers: StaffCandidate[] = [];

    for (const us of context.userStores) {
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

    // Sinh toàn bộ các ca trong khoảng ngày và sắp xếp theo độ khan hiếm (ít người rảnh nhất xếp trước)
    const dates = this.buildDateList(startDate, endDate);
    const slotsToFill = dates.flatMap((date) => {
      const workDateStr = this.formatIsoDate(date);
      const dayOfWeek = date.getUTCDay();

      return PERIOD_ORDER.map((period) => {
        const requiredStaff =
          requirementMap.get(`${dayOfWeek}|${period}`) ?? context.staffPerShift;
        const pubInfo = publishedPerSlot.get(`${workDateStr}|${period}`) ?? {
          count: 0,
          hasLeader: false,
        };
        const availablePartTimeCount = partTimers.filter(
          (pt) =>
            availabilitySet.has(`${pt.id}|${workDateStr}|${period}`) &&
            !busySlots.has(`${pt.id}|${workDateStr}|${period}`),
        ).length;

        return {
          date,
          workDateStr,
          period,
          requiredStaff,
          publishedCount: pubInfo.count,
          hasLeader: pubInfo.hasLeader,
          availablePartTimeCount,
        };
      });
    });

    slotsToFill.sort((a, b) => a.availablePartTimeCount - b.availablePartTimeCount);

    const draftRecords: Array<{
      storeId: string;
      userId: string;
      workDate: Date;
      period: ShiftPeriod;
    }> = [];
    const shortages: ScheduleShortageDto[] = [];

    for (const slot of slotsToFill) {
      let needed = Math.max(0, slot.requiredStaff - slot.publishedCount);
      if (needed === 0) {
        continue;
      }

      let hasLeader = slot.hasLeader;

      // Ưu tiên chọn 1 Trưởng ca nếu ca chưa có Trưởng ca
      if (!hasLeader && needed > 0) {
        const leader = this.pickBestCandidate(
          shiftLeaders,
          slot.workDateStr,
          slot.period,
          busySlots,
          assignedHoursMap,
          assignedDaysMap,
        );
        if (leader) {
          markBusy(leader.id, slot.workDateStr, slot.period);
          draftRecords.push({
            storeId: dto.storeId,
            userId: leader.id,
            workDate: slot.date,
            period: slot.period,
          });
          hasLeader = true;
          needed -= 1;
        }
      }

      // Chọn Part-time đã đăng ký rảnh cho các vị trí còn lại
      while (needed > 0) {
        const availablePartTimers = partTimers.filter((pt) =>
          availabilitySet.has(`${pt.id}|${slot.workDateStr}|${slot.period}`),
        );
        const picked = this.pickBestCandidate(
          availablePartTimers,
          slot.workDateStr,
          slot.period,
          busySlots,
          assignedHoursMap,
          assignedDaysMap,
        );

        if (!picked) {
          break;
        }

        markBusy(picked.id, slot.workDateStr, slot.period);
        draftRecords.push({
          storeId: dto.storeId,
          userId: picked.id,
          workDate: slot.date,
          period: slot.period,
        });
        needed -= 1;
      }

      if (needed > 0) {
        shortages.push({
          workDate: slot.workDateStr,
          period: slot.period,
          requiredStaff: slot.requiredStaff,
          assignedCount: slot.requiredStaff - needed,
          missingCount: needed,
          reason: !hasLeader
            ? 'Thiếu trưởng ca và/hoặc nhân viên Part-time rảnh hợp lệ'
            : 'Không đủ nhân viên Part-time đăng ký rảnh hoặc đã vượt maxHoursPerWeek',
        });
      }
    }

    // Sắp xếp lại danh sách thiếu người theo thứ tự thời gian
    shortages.sort((a, b) => {
      if (a.workDate !== b.workDate) {
        return a.workDate.localeCompare(b.workDate);
      }
      return PERIOD_ORDER.indexOf(a.period) - PERIOD_ORDER.indexOf(b.period);
    });

    const candidateMap = new Map(
      [...shiftLeaders, ...partTimers].map((c) => [c.id, c]),
    );

    const draftItems: ScheduleItemResponseDto[] = draftRecords.map((r) => {
      const workDate = this.formatIsoDate(r.workDate);
      const user = candidateMap.get(r.userId)!;
      return {
        id: `preview-${dto.storeId}-${workDate}-${r.period}-${r.userId}`,
        storeId: dto.storeId,
        userId: r.userId,
        workDate,
        period: r.period,
        status: ScheduleStatus.DRAFT,
        user: {
          id: user.id,
          fullName: user.fullName,
          phone: user.phone,
          role: user.role,
          maxHoursPerWeek: user.maxHoursPerWeek,
        },
        store: {
          id: context.id,
          name: context.name,
        },
      };
    });

    const items = [...this.toItemResponses(publishedInStore), ...draftItems].sort(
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
  ): StaffCandidate | null {
    const eligible = candidates.filter((c) => {
      if (busySlots.has(`${c.id}|${workDateStr}|${period}`)) {
        return false;
      }
      const currentHours = assignedHoursMap.get(c.id) ?? 0;
      return currentHours + HOURS_PER_SHIFT <= c.maxHoursPerWeek;
    });

    if (eligible.length === 0) {
      return null;
    }

    eligible.sort((a, b) => {
      // 1. Ưu tiên nhân viên có quán chính tại đây
      if (a.isPrimary !== b.isPrimary) {
        return a.isPrimary ? -1 : 1;
      }

      // 2. Ưu tiên người chưa làm ca nào trong ngày đó (tránh làm thông ca)
      const aWorkedToday = assignedDaysMap.get(a.id)?.has(workDateStr) ?? false;
      const bWorkedToday = assignedDaysMap.get(b.id)?.has(workDateStr) ?? false;
      if (aWorkedToday !== bWorkedToday) {
        return aWorkedToday ? 1 : -1;
      }

      // 3. Ưu tiên người có ít giờ đã xếp nhất trong tuần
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
