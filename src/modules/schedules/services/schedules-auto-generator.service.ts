import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ScheduleStatus } from '@prisma/client';
import {
  ScheduleEngine,
  addUtcDays,
  compareShiftPeriod,
  diffUtcDaysInclusive,
  formatIsoDate,
  getCalendarWeekEnd,
  getCalendarWeekStart,
  parseIsoDateUtc,
  toUtcDateOnly,
  type SchedulerStoreInput,
} from '../../../core/scheduler';
import {
  AutoGenerateBulkSchedulesDto,
  AutoGenerateSchedulesDto,
  AutoGenerateSchedulesResponseDto,
  ScheduleItemResponseDto,
  ScheduleUserDto,
} from '../dto';
import {
  SchedulesRepository,
  type ScheduleWithDetails,
  type StoreSchedulingContext,
} from '../repositories';

@Injectable()
export class SchedulesAutoGeneratorService {
  constructor(
    private readonly schedulesRepository: SchedulesRepository,
    private readonly scheduleEngine: ScheduleEngine,
  ) {}

  autoGenerate(
    dto: AutoGenerateSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    return this.generateForStores(
      [dto.storeId],
      dto.startDate,
      dto.endDate,
      dto.allowOvertime ?? true,
    );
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

    return this.generateForStores(
      targetStoreIds,
      dto.startDate,
      dto.endDate,
      dto.allowOvertime ?? true,
    );
  }

  private async generateForStores(
    storeIds: string[],
    startStr: string,
    endStr: string,
    allowOvertime: boolean,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    const { startDate, endDate } = this.parseAndValidateDateRange(startStr, endStr);
    const { contextStartDate, contextEndDate } = this.computeContextQueryBounds(
      startDate,
      endDate,
    );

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
        startDate: contextStartDate,
        endDate: contextEndDate,
      }),
      this.schedulesRepository.findWeeklySchedules({
        startDate: contextStartDate,
        endDate: contextEndDate,
        storeIds,
        status: ScheduleStatus.PUBLISHED,
      }),
    ]);

    const { draftAssignments, shortages } = this.scheduleEngine.generate({
      startDate,
      endDate,
      stores: contexts.map((ctx) => this.toStoreInput(ctx)),
      externalAssignments: externalSchedules.map((ext) => ({
        userId: ext.userId,
        workDate: ext.workDate,
        period: ext.period,
      })),
      publishedAssignments: publishedSchedules.map((pub) => ({
        storeId: pub.storeId,
        userId: pub.userId,
        userRole: pub.user.role,
        workDate: pub.workDate,
        period: pub.period,
      })),
      options: { allowOvertime },
    });

    const candidateUserMap = this.buildCandidateUserMap(contexts);
    const storeContextMap = new Map(contexts.map((ctx) => [ctx.id, ctx]));

    const draftItems: ScheduleItemResponseDto[] = draftAssignments.map((r) => {
      const workDate = formatIsoDate(r.workDate);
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

    const publishedInRange = publishedSchedules.filter((pub) => {
      const pubDate = toUtcDateOnly(pub.workDate);
      return pubDate >= startDate && pubDate <= endDate;
    });

    const items = [...this.toItemResponses(publishedInRange), ...draftItems].sort(
      (a, b) => {
        if (a.workDate !== b.workDate) {
          return a.workDate.localeCompare(b.workDate);
        }
        const pDiff = compareShiftPeriod(a.period, b.period);
        if (pDiff !== 0) return pDiff;
        return a.user.fullName.localeCompare(b.user.fullName, 'vi');
      },
    );

    return {
      items,
      shortages,
    };
  }

  private parseAndValidateDateRange(
    startStr: string,
    endStr: string,
  ): { startDate: Date; endDate: Date } {
    const startDate = parseIsoDateUtc(startStr);
    const endDate = parseIsoDateUtc(endStr);

    if (!startDate || !endDate) {
      throw new BadRequestException(
        'startDate và endDate phải là ngày hợp lệ theo định dạng YYYY-MM-DD',
      );
    }

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    const diffDays = diffUtcDaysInclusive(startDate, endDate);
    if (diffDays > 31) {
      throw new BadRequestException('Khoảng ngày không được vượt quá 31 ngày');
    }

    return { startDate, endDate };
  }

  /**
   * Mở rộng biên truy vấn lịch sử đã xếp ra trọn các tuần dương lịch giao với [startDate, endDate]
   * và tối thiểu thêm 1 ngày liền trước / liền sau để tính chính xác:
   * - tổng giờ đã làm trong tuần dương lịch (maxHoursPerWeek)
   * - số ngày đã đi làm trong tuần của Trưởng ca
   * - phát hiện Clopening (ca Tối ngày trước -> ca Sáng ngày sau)
   */
  private computeContextQueryBounds(
    startDate: Date,
    endDate: Date,
  ): { contextStartDate: Date; contextEndDate: Date } {
    const weekStart = getCalendarWeekStart(startDate);
    const prevDay = addUtcDays(startDate, -1);
    const contextStartDate = prevDay < weekStart ? prevDay : weekStart;

    const weekEnd = getCalendarWeekEnd(endDate);
    const nextDay = addUtcDays(endDate, 1);
    const contextEndDate = nextDay > weekEnd ? nextDay : weekEnd;

    return { contextStartDate, contextEndDate };
  }

  private toStoreInput(ctx: StoreSchedulingContext): SchedulerStoreInput {
    return {
      id: ctx.id,
      name: ctx.name,
      staffPerShift: ctx.staffPerShift,
      shiftRequirements: ctx.shiftRequirements,
      staff: ctx.userStores.map((us) => ({
        id: us.user.id,
        fullName: us.user.fullName,
        phone: us.user.phone,
        role: us.user.role,
        maxHoursPerWeek: us.user.maxHoursPerWeek,
        isPrimary: us.isPrimary,
        availabilities: us.user.availabilities,
      })),
    };
  }

  private buildCandidateUserMap(
    contexts: StoreSchedulingContext[],
  ): Map<string, ScheduleUserDto> {
    const userMap = new Map<string, ScheduleUserDto>();
    for (const ctx of contexts) {
      for (const us of ctx.userStores) {
        userMap.set(us.user.id, {
          id: us.user.id,
          fullName: us.user.fullName,
          phone: us.user.phone,
          role: us.user.role,
          maxHoursPerWeek: us.user.maxHoursPerWeek,
        });
      }
    }
    return userMap;
  }

  private toItemResponses(records: ScheduleWithDetails[]): ScheduleItemResponseDto[] {
    return records.map((r) => ({
      id: r.id,
      storeId: r.storeId,
      userId: r.userId,
      workDate: formatIsoDate(r.workDate),
      period: r.period,
      status: r.status,
      user: r.user,
      store: r.store,
    }));
  }
}
