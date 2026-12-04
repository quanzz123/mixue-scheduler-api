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
  constructor(private readonly prisma: PrismaService) {}

  create(data: Prisma.UserCreateInput): Promise<UserWithStores> {
    return this.prisma.user.create({
      data,
      select: USER_SELECT,
    });
  }

  findAll(filter?: {
    storeId?: string;
    role?: Role;
    isActive?: boolean;
  }): Promise<UserWithStores[]> {
    return this.prisma.user.findMany({
      where: {
        ...(filter?.role ? { role: filter.role } : {}),
        ...(filter?.isActive !== undefined ? { isActive: filter.isActive } : {}),
        ...(filter?.storeId
          ? { userStores: { some: { storeId: filter.storeId } } }
          : {}),
      },
      select: USER_SELECT,
      orderBy: { createdAt: 'desc' },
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

  update(id: string, data: Prisma.UserUpdateInput): Promise<UserWithStores> {
    return this.prisma.user.update({
      where: { id },
      data,
      select: USER_SELECT,
    });
  }

  delete(id: string): Promise<UserWithStores> {
    return this.prisma.user.delete({
      where: { id },
      select: USER_SELECT,
    });
  }
}
