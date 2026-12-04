import { Injectable } from '@nestjs/common';
import { Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

export const USER_SELECT = {
  id: true,
  fullName: true,
  phone: true,
  role: true,
  maxHoursPerWeek: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  userStores: {
    select: {
      storeId: true,
      isPrimary: true,
      store: {
        select: { name: true },
      },
    },
  },
} satisfies Prisma.UserSelect;

export type UserWithStores = Prisma.UserGetPayload<{ select: typeof USER_SELECT }>;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) { }

  // ======================create=======================================
  create(data: Prisma.UserCreateInput): Promise<UserWithStores> {
    return this.prisma.user.create({
      data,
      select: USER_SELECT,
    });
  }
  // ======================read=======================================
  private async buildWhere(filter: {
    search?: string;
    storeId?: string;
    role?: Role;
    roles?: Role[];
    isActive?: boolean;
  }): Promise<Prisma.UserWhereInput | null> {
    let matchedIds: string[] | undefined;
    if (filter.search) {
      const pattern = `%${filter.search}%`;
      const rows = await this.prisma.$queryRaw<Array<{ id: string }>>`
        SELECT id
        FROM "User"
        WHERE unaccent("fullName") ILIKE unaccent(${pattern})
           OR phone ILIKE ${pattern}
      `;
      matchedIds = rows.map((row) => row.id);

      if (matchedIds.length === 0) {
        return null;
      }
    }

    const roleFilter: Prisma.UserWhereInput = filter.roles?.length
      ? { role: { in: filter.roles } }
      : filter.role
        ? { role: filter.role }
        : {};

    return {
      ...(matchedIds ? { id: { in: matchedIds } } : {}),
      ...roleFilter,
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(filter.storeId
        ? { userStores: { some: { storeId: filter.storeId } } }
        : {}),
    };
  }

  async findAll(filter: {
    search?: string;
    storeId?: string;
    role?: Role;
    isActive?: boolean;
    limit: number;
    offset: number;
  }) {
    const where = await this.buildWhere(filter);
    if (!where) {
      return { items: [], total: 0 };
    }

    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        select: USER_SELECT,
        orderBy: { createdAt: 'desc' },
        skip: filter.offset,
        take: filter.limit,
      }),
      this.prisma.user.count({ where }),
    ]);

    return { items, total };
  }

  async findAllWithoutPagination(filter: {
    search?: string;
    storeId?: string;
    roles?: Role[];
    isActive?: boolean;
  }): Promise<UserWithStores[]> {
    const where = await this.buildWhere(filter);
    if (!where) {
      return [];
    }

    return this.prisma.user.findMany({
      where,
      select: USER_SELECT,
      orderBy: { fullName: 'asc' },
    });
  }

  findById(id: string): Promise<UserWithStores | null> {
    return this.prisma.user.findUnique({
      where: { id },
      select: USER_SELECT,
    });
  }

  findByPhone(phone: string, excludeId?: string): Promise<{ id: string } | null> {
    return this.prisma.user.findFirst({
      where: {
        phone,
        ...(excludeId ? { NOT: { id: excludeId } } : {}),
      },
      select: { id: true },
    });
  }
  // ======================update=======================================
  update(id: string, data: Prisma.UserUpdateInput): Promise<UserWithStores> {
    return this.prisma.user.update({
      where: { id },
      data,
      select: USER_SELECT,
    });
  }
  // ======================delete=======================================
  delete(id: string): Promise<UserWithStores> {
    return this.prisma.user.delete({
      where: { id },
      select: USER_SELECT,
    });
  }
}
