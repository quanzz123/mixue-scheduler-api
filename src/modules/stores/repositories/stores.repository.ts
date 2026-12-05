import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

export const STORE_SELECT = {
  id: true,
  name: true,
  address: true,
  staffPerShift: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: { userStores: true },
  },
} satisfies Prisma.StoreSelect;

export const USER_STORE_STAFF_SELECT = {
  isPrimary: true,
  user: {
    select: {
      id: true,
      fullName: true,
      phone: true,
      role: true,
      maxHoursPerWeek: true,
      isActive: true,
    },
  },
} satisfies Prisma.UserStoreSelect;

export type StoreWithCount = Prisma.StoreGetPayload<{ select: typeof STORE_SELECT }>;
export type UserStoreWithUser = Prisma.UserStoreGetPayload<{
  select: typeof USER_STORE_STAFF_SELECT;
}>;
@Injectable()
export class StoresRepository {
  constructor(private readonly prisma: PrismaService) { }

  // ======================create=======================================
  create(data: Prisma.StoreCreateInput): Promise<StoreWithCount> {
    return this.prisma.store.create({
      data,
      select: STORE_SELECT,
    });
  }

  // ======================read=======================================
  async findAll(filter: {
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: StoreWithCount[]; total: number }> {
    let matchedIds: string[] | undefined;
    if (filter.search) {
      // unaccent: tìm kiếm không phân biệt dấu tiếng Việt (extension đã bật bằng migration)
      const pattern = `%${filter.search}%`;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "Store"
        WHERE unaccent("name") ILIKE unaccent(${pattern})
           OR unaccent("address") ILIKE unaccent(${pattern})
      `;
      matchedIds = rows.map((row) => row.id);

      if (matchedIds.length === 0) {
        return { items: [], total: 0 };
      }
    }

    const where: Prisma.StoreWhereInput = matchedIds
      ? { id: { in: matchedIds } }
      : {};

    const [items, total] = await this.prisma.$transaction([
      this.prisma.store.findMany({
        where,
        select: STORE_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: filter.offset,
        take: filter.limit,
      }),
      this.prisma.store.count({ where }),
    ]);

    return { items, total };
  }

  findById(id: string): Promise<StoreWithCount | null> {
    return this.prisma.store.findUnique({
      where: { id },
      select: STORE_SELECT,
    });
  }

  findByName(name: string, excludeId?: string): Promise<{ id: string } | null> {
    return this.prisma.store.findFirst({
      where: {
        name: { equals: name, mode: 'insensitive' },
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    });
  }

  // ======================update=======================================
  update(id: string, data: Prisma.StoreUpdateInput): Promise<StoreWithCount> {
    return this.prisma.store.update({
      where: { id },
      data,
      select: STORE_SELECT,
    });
  }

  // ======================delete=======================================
  delete(id: string): Promise<StoreWithCount> {
    return this.prisma.store.delete({
      where: { id },
      select: STORE_SELECT,
    });
  }
  // =================================================user store==============================================================================
  findUsersByIds(userIds: string[]): Promise<Array<{ id: string; isActive: boolean }>> {
    return this.prisma.user.findMany({
      where: { id: { in: userIds } },
      select: { id: true, isActive: true },
    });
  }

  findUserStores(storeId: string, userIds: string[]): Promise<Array<{ userId: string }>> {
    return this.prisma.userStore.findMany({
      where: { storeId, userId: { in: userIds } },
      select: { userId: true },
    });
  }
  async findStaffByStoreId(
    storeId: string,
    filter: {
      search?: string;
      role?: Role;
      isActive?: boolean;
      isPrimary?: boolean;
      limit: number;
      offset: number;
    },
  ): Promise<{ items: UserStoreWithUser[]; total: number }> {
    const userWhere: Prisma.UserWhereInput = {
      ...(filter.role !== undefined ? { role: filter.role } : {}),
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(filter.search
        ? {
          OR: [
            { fullName: { contains: filter.search, mode: 'insensitive' } },
            { phone: { contains: filter.search, mode: 'insensitive' } },
          ],
        }
        : {}),
    };

    const where: Prisma.UserStoreWhereInput = {
      storeId,
      ...(filter.isPrimary !== undefined ? { isPrimary: filter.isPrimary } : {}),
      ...(Object.keys(userWhere).length > 0 ? { user: userWhere } : {}),
    };

    const [items, total] = await this.prisma.$transaction([
      this.prisma.userStore.findMany({
        where,
        select: USER_STORE_STAFF_SELECT,
        orderBy: [{ isPrimary: 'desc' }, { user: { fullName: 'asc' } }],
        skip: filter.offset,
        take: filter.limit,
      }),
      this.prisma.userStore.count({ where }),
    ]);

    return { items, total };
  }

  async assignStaff(
    storeId: string,
    items: Array<{ userId: string; isPrimary: boolean }>,
  ): Promise<UserStoreWithUser[]> {
    const userIds = items.map((item) => item.userId);
    const primaryUserIds = items
      .filter((item) => item.isPrimary)
      .map((item) => item.userId);

    return this.prisma.$transaction(async (tx) => {
      // 1. Với những nhân viên được đánh dấu là quán chính, hạ isPrimary ở các quán cũ về false
      if (primaryUserIds.length > 0) {
        await tx.userStore.updateMany({
          where: { userId: { in: primaryUserIds }, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      // 2. Tạo hàng loạt bản ghi phân công mới
      await tx.userStore.createMany({
        data: items.map((item) => ({
          storeId,
          userId: item.userId,
          isPrimary: item.isPrimary,
        })),
      });

      // 3. Lấy lại dữ liệu kèm thông tin user để map sang StoreStaffResponseDto[]
      return tx.userStore.findMany({
        where: { storeId, userId: { in: userIds } },
        select: USER_STORE_STAFF_SELECT,
      });
    });
  }
  async syncStaff(
    storeId: string,
    items: Array<{ userId: string; isPrimary: boolean }>,
  ): Promise<UserStoreWithUser[]> {
    const primaryUserIds = items
      .filter((item) => item.isPrimary)
      .map((item) => item.userId);

    return this.prisma.$transaction(async (tx) => {
      // 1. Xóa toàn bộ phân công hiện tại của cửa hàng này
      await tx.userStore.deleteMany({
        where: { storeId },
      });

      // Nếu danh sách mới rỗng thì kết thúc sớm
      if (items.length === 0) {
        return [];
      }

      // 2. Với những người được đánh dấu là quán chính, hạ isPrimary ở các quán khác về false
      if (primaryUserIds.length > 0) {
        await tx.userStore.updateMany({
          where: { userId: { in: primaryUserIds }, isPrimary: true },
          data: { isPrimary: false },
        });
      }

      // 3. Tạo lại danh sách phân công mới
      await tx.userStore.createMany({
        data: items.map((item) => ({
          storeId,
          userId: item.userId,
          isPrimary: item.isPrimary,
        })),
      });

      // 4. Trả về danh sách sau khi đồng bộ (quán chính lên trước)
      return tx.userStore.findMany({
        where: { storeId },
        select: USER_STORE_STAFF_SELECT,
        orderBy: [{ isPrimary: 'desc' }, { user: { fullName: 'asc' } }],
      });
    });
  }
}
