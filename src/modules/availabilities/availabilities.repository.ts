import { Injectable } from '@nestjs/common';
import { Prisma, Role, ShiftPeriod } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

const buildUserAvailabilitySelect = (startDate?: Date, endDate?: Date) =>
  ({
    id: true,
    fullName: true,
    phone: true,
    role: true,
    maxHoursPerWeek: true,
    isActive: true,
    userStores: {
      select: {
        isPrimary: true,
        store: {
          select: {
            id: true,
            name: true,
          },
        },
      },
      orderBy: [{ isPrimary: 'desc' }, { store: { name: 'asc' } }],
    },
    availabilities: {
      ...(startDate && endDate
        ? {
            where: {
              workDate: { gte: startDate, lte: endDate },
            },
          }
        : {}),
      select: {
        workDate: true,
        period: true,
      },
      orderBy: [{ workDate: 'asc' }, { period: 'asc' }],
    },
  }) satisfies Prisma.UserSelect;

export type UserWithAvailabilities = Prisma.UserGetPayload<{
  select: ReturnType<typeof buildUserAvailabilitySelect>;
}>;

@Injectable()
export class AvailabilitiesRepository {
  constructor(private readonly prisma: PrismaService) {}

  findValidPartTimeUserIds(userIds: string[]): Promise<Array<{ id: string }>> {
    return this.prisma.user.findMany({
      where: {
        id: { in: userIds },
        isActive: true,
        role: Role.PART_TIME,
      },
      select: { id: true },
    });
  }

  findUserWithAvailabilitiesById(
    userId: string,
    startDate?: Date,
    endDate?: Date,
  ): Promise<UserWithAvailabilities | null> {
    return this.prisma.user.findFirst({
      where: {
        id: userId,
        isActive: true,
        role: Role.PART_TIME,
      },
      select: buildUserAvailabilitySelect(startDate, endDate),
    });
  }

  findAllActivePartTimeUsers(): Promise<
    Array<{ id: string; fullName: string; phone: string }>
  > {
    return this.prisma.user.findMany({
      where: {
        isActive: true,
        role: Role.PART_TIME,
      },
      select: {
        id: true,
        fullName: true,
        phone: true,
      },
      orderBy: { fullName: 'asc' },
    });
  }

  async findUsersWithAvailabilities(filter: {
    startDate: Date;
    endDate: Date;
    storeId?: string;
    search?: string;
  }): Promise<UserWithAvailabilities[]> {
    const where = await this.buildPartTimeUsersWhere(filter);
    if (!where) {
      return [];
    }

    return this.prisma.user.findMany({
      where,
      select: buildUserAvailabilitySelect(filter.startDate, filter.endDate),
      orderBy: { fullName: 'asc' },
    });
  }

  async findUsersWithAvailabilitiesPaginated(filter: {
    startDate: Date;
    endDate: Date;
    storeId?: string;
    search?: string;
    limit: number;
    offset: number;
  }): Promise<{ items: UserWithAvailabilities[]; total: number }> {
    const where = await this.buildPartTimeUsersWhere(filter);
    if (!where) {
      return { items: [], total: 0 };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: buildUserAvailabilitySelect(filter.startDate, filter.endDate),
        orderBy: { fullName: 'asc' },
        skip: filter.offset,
        take: filter.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, total };
  }

  private async buildPartTimeUsersWhere(filter: {
    storeId?: string;
    search?: string;
  }): Promise<Prisma.UserWhereInput | null> {
    let matchedUserIds: string[] | undefined;
    if (filter.search?.trim()) {
      const pattern = `%${filter.search.trim()}%`;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "User"
        WHERE "isActive" = true
          AND "role" = 'PART_TIME'
          AND (
            unaccent("fullName") ILIKE unaccent(${pattern})
            OR "phone" ILIKE ${pattern}
          )
      `;
      matchedUserIds = rows.map((r) => r.id);
      if (matchedUserIds.length === 0) {
        return null;
      }
    }

    return {
      isActive: true,
      role: Role.PART_TIME,
      ...(matchedUserIds ? { id: { in: matchedUserIds } } : {}),
      ...(filter.storeId ? { userStores: { some: { storeId: filter.storeId } } } : {}),
    };
  }

  async syncForUsers(params: {
    userIds: string[];
    startDate: Date;
    endDate: Date;
    records: Array<{ userId: string; workDate: Date; period: ShiftPeriod }>;
  }): Promise<UserWithAvailabilities[]> {
    const { userIds, startDate, endDate, records } = params;

    return this.prisma.$transaction(async (tx) => {
      // 1. Xóa toàn bộ lịch rảnh cũ trong khoảng tuần của các userId được gửi lên
      await tx.availability.deleteMany({
        where: {
          userId: { in: userIds },
          workDate: { gte: startDate, lte: endDate },
        },
      });

      // 2. Tạo lại các slot mới (skipDuplicates tránh lỗi nếu payload lỡ trùng slot trong 1 user)
      if (records.length > 0) {
        await tx.availability.createMany({
          data: records,
          skipDuplicates: true,
        });
      }

      // 3. Trả về danh sách nhân viên kèm lịch rảnh sau khi đồng bộ
      return tx.user.findMany({
        where: { id: { in: userIds } },
        select: buildUserAvailabilitySelect(startDate, endDate),
        orderBy: { fullName: 'asc' },
      });
    });
  }
}
