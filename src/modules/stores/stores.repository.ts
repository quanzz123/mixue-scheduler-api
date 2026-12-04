import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../core/prisma/prisma.service';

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

export type StoreWithCount = Prisma.StoreGetPayload<{ select: typeof STORE_SELECT }>;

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
}
