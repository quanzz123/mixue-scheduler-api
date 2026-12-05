import { Injectable } from '@nestjs/common';
import { Prisma, ShiftPeriod } from '@prisma/client';
import { PrismaService } from '../../../core/prisma/prisma.service';

export const SHIFT_REQUIREMENT_SELECT = {
  id: true,
  storeId: true,
  dayOfWeek: true,
  period: true,
  requiredStaff: true,
} satisfies Prisma.StoreShiftRequirementSelect;

export type ShiftRequirementRecord = Prisma.StoreShiftRequirementGetPayload<{
  select: typeof SHIFT_REQUIREMENT_SELECT;
}>;

@Injectable()
export class StoreShiftRequirementsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findByStoreId(storeId: string): Promise<ShiftRequirementRecord[]> {
    return this.prisma.storeShiftRequirement.findMany({
      where: { storeId },
      select: SHIFT_REQUIREMENT_SELECT,
      orderBy: [{ dayOfWeek: 'asc' }, { period: 'asc' }],
    });
  }

  upsert(
    storeId: string,
    item: { dayOfWeek: number; period: ShiftPeriod; requiredStaff: number },
  ): Promise<ShiftRequirementRecord> {
    return this.prisma.storeShiftRequirement.upsert({
      where: {
        storeId_dayOfWeek_period: {
          storeId,
          dayOfWeek: item.dayOfWeek,
          period: item.period,
        },
      },
      update: { requiredStaff: item.requiredStaff },
      create: {
        storeId,
        dayOfWeek: item.dayOfWeek,
        period: item.period,
        requiredStaff: item.requiredStaff,
      },
      select: SHIFT_REQUIREMENT_SELECT,
    });
  }

  sync(
    storeId: string,
    items: Array<{ dayOfWeek: number; period: ShiftPeriod; requiredStaff: number }>,
  ): Promise<ShiftRequirementRecord[]> {
    return this.prisma.$transaction(async (tx) => {
      await tx.storeShiftRequirement.deleteMany({ where: { storeId } });

      if (items.length === 0) {
        return [];
      }

      await tx.storeShiftRequirement.createMany({
        data: items.map((item) => ({
          storeId,
          dayOfWeek: item.dayOfWeek,
          period: item.period,
          requiredStaff: item.requiredStaff,
        })),
      });

      return tx.storeShiftRequirement.findMany({
        where: { storeId },
        select: SHIFT_REQUIREMENT_SELECT,
        orderBy: [{ dayOfWeek: 'asc' }, { period: 'asc' }],
      });
    });
  }

  async deleteById(storeId: string, requirementId: string): Promise<boolean> {
    const result = await this.prisma.storeShiftRequirement.deleteMany({
      where: { id: requirementId, storeId },
    });
    return result.count > 0;
  }
}
