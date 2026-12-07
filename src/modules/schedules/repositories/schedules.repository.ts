import { Injectable } from '@nestjs/common';
import { Prisma, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

export const SCHEDULE_SELECT = {
  id: true,
  storeId: true,
  userId: true,
  workDate: true,
  period: true,
  status: true,
  createdAt: true,
  updatedAt: true,
  user: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      role: true,
      maxHoursPerWeek: true,
    },
  },
  store: {
    select: {
      id: true,
      name: true,
    },
  },
} satisfies Prisma.ScheduleSelect;

export type ScheduleWithDetails = Prisma.ScheduleGetPayload<{
  select: typeof SCHEDULE_SELECT;
}>;

const buildStoreContextSelect = (startDate: Date, endDate: Date) =>
  ({
    id: true,
    name: true,
    staffPerShift: true,
    shiftRequirements: {
      select: {
        dayOfWeek: true,
        period: true,
        requiredStaff: true,
      },
      orderBy: [{ dayOfWeek: 'asc' }, { period: 'asc' }],
    },
    userStores: {
      where: {
        user: { isActive: true },
      },
      select: {
        isPrimary: true,
        user: {
          select: {
            id: true,
            fullName: true,
            phone: true,
            role: true,
            maxHoursPerWeek: true,
            availabilities: {
              where: {
                workDate: { gte: startDate, lte: endDate },
              },
              select: {
                workDate: true,
                period: true,
              },
              orderBy: [{ workDate: 'asc' }, { period: 'asc' }],
            },
          },
        },
      },
      orderBy: [{ isPrimary: 'desc' }, { user: { fullName: 'asc' } }],
    },
  }) satisfies Prisma.StoreSelect;

export type StoreSchedulingContext = Prisma.StoreGetPayload<{
  select: ReturnType<typeof buildStoreContextSelect>;
}>;

export const SCHEDULE_CONFLICT_SELECT = {
  userId: true,
  storeId: true,
  workDate: true,
  period: true,
  status: true,
  user: {
    select: { fullName: true },
  },
  store: {
    select: { name: true },
  },
} satisfies Prisma.ScheduleSelect;

export type ScheduleConflict = Prisma.ScheduleGetPayload<{
  select: typeof SCHEDULE_CONFLICT_SELECT;
}>;

export const EXPORT_STORE_SELECT = {
  id: true,
  name: true,
  staffPerShift: true,
  shiftRequirements: {
    select: {
      dayOfWeek: true,
      period: true,
      requiredStaff: true,
    },
    orderBy: [{ dayOfWeek: 'asc' }, { period: 'asc' }],
  },
} satisfies Prisma.StoreSelect;

export type ExportStoreInfo = Prisma.StoreGetPayload<{
  select: typeof EXPORT_STORE_SELECT;
}>;

@Injectable()
export class SchedulesRepository {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Lấy danh sách lịch đã xếp trong khoảng ngày [startDate, endDate]
   * kèm thông tin nhân viên và cửa hàng; hỗ trợ lọc theo storeId, userId, status.
   */
  findWeeklySchedules(filter: {
    startDate: Date;
    endDate: Date;
    storeId?: string;
    storeIds?: string[];
    userId?: string;
    status?: ScheduleStatus;
  }): Promise<ScheduleWithDetails[]> {
    const { startDate, endDate, storeId, storeIds, userId, status } = filter;

    return this.prisma.schedule.findMany({
      where: {
        workDate: { gte: startDate, lte: endDate },
        ...(storeId ? { storeId } : {}),
        ...(storeIds && storeIds.length > 0 ? { storeId: { in: storeIds } } : {}),
        ...(userId ? { userId } : {}),
        ...(status ? { status } : {}),
      },
      select: SCHEDULE_SELECT,
      orderBy: [{ workDate: 'asc' }, { period: 'asc' }, { user: { fullName: 'asc' } }],
    });
  }

  /**
   * Lấy thông tin cửa hàng và định mức nhân sự phục vụ xuất lịch Excel.
   */
  findStoresForExport(storeId?: string): Promise<ExportStoreInfo[]> {
    return this.prisma.store.findMany({
      where: storeId ? { id: storeId } : undefined,
      select: EXPORT_STORE_SELECT,
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Lấy danh sách toàn bộ ID cửa hàng trong hệ thống.
   */
  async findAllStoreIds(): Promise<string[]> {
    const stores = await this.prisma.store.findMany({
      select: { id: true },
      orderBy: { createdAt: 'asc' },
    });
    return stores.map((s) => s.id);
  }

  /**
   * Lấy toàn bộ ngữ cảnh xếp lịch của danh sách cửa hàng trong tuần:
   * định mức mặc định (staffPerShift), định mức riêng từng ca (StoreShiftRequirement),
   * nhân viên thuộc cửa hàng (UserStore) và lịch rảnh (Availability) của họ.
   */
  findStoresSchedulingContext(
    storeIds: string[],
    startDate: Date,
    endDate: Date,
  ): Promise<StoreSchedulingContext[]> {
    if (storeIds.length === 0) {
      return Promise.resolve([]);
    }

    return this.prisma.store.findMany({
      where: { id: { in: storeIds } },
      select: buildStoreContextSelect(startDate, endDate),
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
  }

  /**
   * Kiểm tra xem các nhân viên đã được xếp ca ở các cửa hàng nằm ngoài danh sách
   * excludeStoreIds trong cùng khoảng ngày [startDate, endDate] hay chưa (chặn trùng ca).
   */
  findConflictsInOtherStores(params: {
    userIds: string[];
    excludeStoreIds: string[];
    startDate: Date;
    endDate: Date;
  }): Promise<ScheduleConflict[]> {
    const { userIds, excludeStoreIds, startDate, endDate } = params;
    if (userIds.length === 0) {
      return Promise.resolve([]);
    }

    return this.prisma.schedule.findMany({
      where: {
        userId: { in: userIds },
        storeId: { notIn: excludeStoreIds },
        workDate: { gte: startDate, lte: endDate },
      },
      select: SCHEDULE_CONFLICT_SELECT,
    });
  }

  /**
   * Đồng bộ lịch nháp (DRAFT) trong tuần cho nhiều cửa hàng trong cùng 1 transaction:
   * xóa các ca DRAFT cũ của các storeIds, tạo lại danh sách DRAFT mới (giữ nguyên ca PUBLISHED),
   * rồi trả về toàn bộ lịch tuần của các cửa hàng đó.
   */
  syncDraftForStores(params: {
    storeIds: string[];
    startDate: Date;
    endDate: Date;
    records: Array<{ storeId: string; userId: string; workDate: Date; period: ShiftPeriod }>;
  }): Promise<ScheduleWithDetails[]> {
    const { storeIds, startDate, endDate, records } = params;

    return this.prisma.$transaction(async (tx) => {
      // 1. Chỉ xóa các ca DRAFT trong tuần của các cửa hàng được gửi lên (giữ nguyên ca PUBLISHED)
      await tx.schedule.deleteMany({
        where: {
          storeId: { in: storeIds },
          status: ScheduleStatus.DRAFT,
          workDate: { gte: startDate, lte: endDate },
        },
      });

      // 2. Tạo lại các ca DRAFT mới
      if (records.length > 0) {
        await tx.schedule.createMany({
          data: records.map((r) => ({
            storeId: r.storeId,
            userId: r.userId,
            workDate: r.workDate,
            period: r.period,
            status: ScheduleStatus.DRAFT,
          })),
          skipDuplicates: true,
        });
      }

      // 3. Trả về toàn bộ lịch tuần của các cửa hàng sau khi đồng bộ
      return tx.schedule.findMany({
        where: {
          storeId: { in: storeIds },
          workDate: { gte: startDate, lte: endDate },
        },
        select: SCHEDULE_SELECT,
        orderBy: [{ workDate: 'asc' }, { period: 'asc' }, { user: { fullName: 'asc' } }],
      });
    });
  }

  /**
   * Chốt và công bố lịch: chuyển trạng thái các ca từ DRAFT sang PUBLISHED
   * trong khoảng ngày [startDate, endDate] (theo storeId hoặc toàn hệ thống).
   */
  async publishByRange(params: {
    startDate: Date;
    endDate: Date;
    storeId?: string;
  }): Promise<number> {
    const { startDate, endDate, storeId } = params;

    const result = await this.prisma.schedule.updateMany({
      where: {
        workDate: { gte: startDate, lte: endDate },
        status: ScheduleStatus.DRAFT,
        ...(storeId ? { storeId } : {}),
      },
      data: {
        status: ScheduleStatus.PUBLISHED,
      },
    });

    return result.count;
  }
}
