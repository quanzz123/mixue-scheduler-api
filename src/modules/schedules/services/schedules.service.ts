import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Role, ScheduleStatus } from '@prisma/client';
import {
  diffUtcDaysInclusive,
  parseIsoDateUtc,
} from '../../../core/scheduler';
import {
  AutoGenerateBulkSchedulesDto,
  AutoGenerateSchedulesDto,
  AutoGenerateSchedulesResponseDto,
  ExportAllSchedulesQueryDto,
  ExportSchedulesQueryDto,
  PublishSchedulesDto,
  PublishSchedulesResponseDto,
  QueryMySchedulesDto,
  QuerySchedulesDto,
  ScheduleItemResponseDto,
  StaffHoursSummaryDto,
  SyncSchedulesDto,
  WeeklySchedulesResponseDto,
} from '../dto';
import { SchedulesRepository, type ScheduleWithDetails } from '../repositories';
import { SchedulesAutoGeneratorService } from './schedules-auto-generator.service';
import { SchedulesExcelService } from './schedules-excel.service';

const HOURS_PER_SHIFT = 4;

@Injectable()
export class SchedulesService {
  constructor(
    private readonly schedulesRepository: SchedulesRepository,
    private readonly schedulesAutoGeneratorService: SchedulesAutoGeneratorService,
    private readonly schedulesExcelService: SchedulesExcelService,
  ) {}

  async findAll(query: QuerySchedulesDto): Promise<WeeklySchedulesResponseDto> {
    const { startDate, endDate } = this.parseDateRange(query.startDate, query.endDate);

    const records = await this.schedulesRepository.findWeeklySchedules({
      startDate,
      endDate,
      storeId: query.storeId,
      status: query.status,
    });

    return this.toWeeklyResponse(records);
  }

  async findMine(
    userId: string,
    query: QueryMySchedulesDto,
  ): Promise<WeeklySchedulesResponseDto> {
    const { startDate, endDate } = this.parseDateRange(query.startDate, query.endDate);

    const records = await this.schedulesRepository.findWeeklySchedules({
      startDate,
      endDate,
      userId,
      status: ScheduleStatus.PUBLISHED,
    });

    return this.toWeeklyResponse(records);
  }

  async syncBulk(dto: SyncSchedulesDto): Promise<WeeklySchedulesResponseDto> {
    const { startDate, endDate } = this.parseDateRange(dto.startDate, dto.endDate, 31);

    // Kiểm tra không trùng storeId trong payload
    const storeIds = dto.stores.map((s) => s.storeId);
    const uniqueStoreIds = [...new Set(storeIds)];
    if (uniqueStoreIds.length !== storeIds.length) {
      throw new BadRequestException('Danh sách stores có storeId bị trùng lặp');
    }

    const contexts = await this.schedulesRepository.findStoresSchedulingContext(
      uniqueStoreIds,
      startDate,
      endDate,
    );
    if (contexts.length !== uniqueStoreIds.length) {
      throw new NotFoundException('Có cửa hàng không tồn tại');
    }

    const contextMap = new Map(contexts.map((c) => [c.id, c]));
    const uniqueUserIdSet = new Set<string>();

    // Validate từng cửa hàng: ngày trong tuần, không trùng ca trong cùng cửa hàng, nhân viên thuộc UserStore
    for (const storeEntry of dto.stores) {
      const context = contextMap.get(storeEntry.storeId)!;
      const storeUserIds = new Set(context.userStores.map((us) => us.user.id));
      const slotKeys = new Set<string>();

      for (const item of storeEntry.items) {
        const workDate = new Date(item.workDate);
        if (workDate < startDate || workDate > endDate) {
          throw new BadRequestException(
            `Ngày ${item.workDate} nằm ngoài khoảng ${dto.startDate} - ${dto.endDate}`,
          );
        }

        const slotKey = `${item.workDate}|${item.period}`;
        if (slotKeys.has(slotKey)) {
          throw new BadRequestException(
            `Ca ${item.period} ngày ${item.workDate} bị lặp lại tại cửa hàng ${context.name}`,
          );
        }
        slotKeys.add(slotKey);

        for (const userId of item.userIds) {
          if (!storeUserIds.has(userId)) {
            throw new BadRequestException(
              `Nhân viên ${userId} không thuộc cửa hàng ${context.name} hoặc đã ngừng hoạt động`,
            );
          }
          uniqueUserIdSet.add(userId);
        }
      }
    }

    const uniqueUserIds = Array.from(uniqueUserIdSet);

    // Kiểm tra trùng ca ở các cửa hàng khác ngoài danh sách đang đồng bộ
    const externalConflicts = await this.schedulesRepository.findConflictsInOtherStores({
      userIds: uniqueUserIds,
      excludeStoreIds: uniqueStoreIds,
      startDate,
      endDate,
    });
    const externalConflictMap = new Map(
      externalConflicts.map((c) => [
        `${c.userId}|${this.formatIsoDate(c.workDate)}|${c.period}`,
        c,
      ]),
    );

    // Theo dõi trùng ca giữa các cửa hàng ngay trong cùng payload gửi lên
    const payloadAssignedMap = new Map<string, string>();
    const records: Array<{
      storeId: string;
      userId: string;
      workDate: Date;
      period: SyncSchedulesDto['stores'][number]['items'][number]['period'];
    }> = [];

    for (const storeEntry of dto.stores) {
      const context = contextMap.get(storeEntry.storeId)!;
      const storeUserMap = new Map(context.userStores.map((us) => [us.user.id, us.user]));

      const availabilitySet = new Set<string>();
      for (const us of context.userStores) {
        for (const av of us.user.availabilities) {
          availabilitySet.add(
            `${us.user.id}|${this.formatIsoDate(av.workDate)}|${av.period}`,
          );
        }
      }

      for (const item of storeEntry.items) {
        const slotUserIds = [...new Set(item.userIds)];
        for (const userId of slotUserIds) {
          const user = storeUserMap.get(userId)!;
          const key = `${userId}|${item.workDate}|${item.period}`;

          const assignedStoreName = payloadAssignedMap.get(key);
          if (assignedStoreName) {
            throw new ConflictException(
              `Nhân viên ${user.fullName} bị xếp trùng ca ${item.period} ngày ${item.workDate} giữa ${assignedStoreName} và ${context.name}`,
            );
          }

          const extConflict = externalConflictMap.get(key);
          if (extConflict) {
            throw new ConflictException(
              `Nhân viên ${extConflict.user.fullName} đã được xếp ca ${item.period} ngày ${item.workDate} tại ${extConflict.store.name}`,
            );
          }

          if (
            !dto.forceOverride &&
            user.role === Role.PART_TIME &&
            !availabilitySet.has(key)
          ) {
            throw new BadRequestException(
              `Nhân viên ${user.fullName} chưa đăng ký rảnh ca ${item.period} ngày ${item.workDate}`,
            );
          }

          payloadAssignedMap.set(key, context.name);
          records.push({
            storeId: storeEntry.storeId,
            userId,
            workDate: new Date(item.workDate),
            period: item.period,
          });
        }
      }
    }

    const syncedRecords = await this.schedulesRepository.syncDraftForStores({
      storeIds: uniqueStoreIds,
      startDate,
      endDate,
      records,
    });

    return this.toWeeklyResponse(syncedRecords);
  }

  async publish(dto: PublishSchedulesDto): Promise<PublishSchedulesResponseDto> {
    const { startDate, endDate } = this.parseDateRange(dto.startDate, dto.endDate, 31);

    const publishedCount = await this.schedulesRepository.publishByRange({
      startDate,
      endDate,
      storeId: dto.storeId,
    });

    return { publishedCount };
  }

  autoGenerate(
    dto: AutoGenerateSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    return this.schedulesAutoGeneratorService.autoGenerate(dto);
  }

  autoGenerateBulk(
    dto: AutoGenerateBulkSchedulesDto,
  ): Promise<AutoGenerateSchedulesResponseDto> {
    return this.schedulesAutoGeneratorService.autoGenerateBulk(dto);
  }

  exportAllExcel(query: ExportAllSchedulesQueryDto): Promise<{
    buffer: Buffer;
    filename: string;
  }> {
    return this.exportExcel({
      startDate: query.startDate,
      endDate: query.endDate,
      status: query.status,
    });
  }

  async exportExcel(query: ExportSchedulesQueryDto): Promise<{
    buffer: Buffer;
    filename: string;
  }> {
    const startDate = parseIsoDateUtc(query.startDate);
    const endDate = parseIsoDateUtc(query.endDate);

    if (!startDate || !endDate) {
      throw new BadRequestException(
        'startDate và endDate phải là ngày hợp lệ theo định dạng YYYY-MM-DD',
      );
    }

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    if (diffUtcDaysInclusive(startDate, endDate) > 31) {
      throw new BadRequestException('Khoảng ngày không được vượt quá 31 ngày');
    }

    const [stores, records] = await Promise.all([
      this.schedulesRepository.findStoresForExport(query.storeId),
      this.schedulesRepository.findWeeklySchedules({
        startDate,
        endDate,
        storeId: query.storeId,
        status: query.status,
      }),
    ]);

    if (query.storeId && stores.length === 0) {
      throw new NotFoundException('Cửa hàng không tồn tại');
    }

    const buffer = await this.schedulesExcelService.buildScheduleWorkbookBuffer({
      stores,
      records,
      startDate,
      endDate,
    });

    const storeSlug =
      query.storeId && stores[0] ? `-${this.toFileSlug(stores[0].name)}` : '';

    return {
      buffer,
      filename: `lich-lam-viec${storeSlug}-${query.startDate}_${query.endDate}.xlsx`,
    };
  }

  private toFileSlug(name: string): string {
    return name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[đĐ]/g, 'd')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  private parseDateRange(
    start: string,
    end: string,
    maxDays?: number,
  ): { startDate: Date; endDate: Date } {
    const startDate = new Date(start);
    const endDate = new Date(end);

    if (startDate > endDate) {
      throw new BadRequestException('startDate phải nhỏ hơn hoặc bằng endDate');
    }

    if (maxDays !== undefined) {
      const diffDays =
        Math.round((endDate.getTime() - startDate.getTime()) / (1000 * 60 * 60 * 24)) + 1;
      if (diffDays > maxDays) {
        throw new BadRequestException(`Khoảng ngày không được vượt quá ${maxDays} ngày`);
      }
    }

    return { startDate, endDate };
  }

  private formatIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private toWeeklyResponse(
    records: ScheduleWithDetails[],
  ): WeeklySchedulesResponseDto {
    const items: ScheduleItemResponseDto[] = records.map((r) => ({
      id: r.id,
      storeId: r.storeId,
      userId: r.userId,
      workDate: this.formatIsoDate(r.workDate),
      period: r.period,
      status: r.status,
      user: r.user,
      store: r.store,
    }));

    const summaryMap = new Map<string, StaffHoursSummaryDto>();
    for (const r of records) {
      const existing = summaryMap.get(r.userId);
      if (existing) {
        existing.assignedShifts += 1;
        existing.assignedHours = existing.assignedShifts * HOURS_PER_SHIFT;
        existing.isOvertime = existing.assignedHours > existing.maxHoursPerWeek;
      } else {
        const assignedHours = HOURS_PER_SHIFT;
        summaryMap.set(r.userId, {
          userId: r.userId,
          fullName: r.user.fullName,
          role: r.user.role,
          assignedShifts: 1,
          assignedHours,
          maxHoursPerWeek: r.user.maxHoursPerWeek,
          isOvertime: assignedHours > r.user.maxHoursPerWeek,
        });
      }
    }

    const staffHours = Array.from(summaryMap.values()).sort((a, b) =>
      a.fullName.localeCompare(b.fullName, 'vi'),
    );

    return { items, staffHours };
  }
}
