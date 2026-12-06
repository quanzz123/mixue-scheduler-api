import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import { jest } from '@jest/globals';
import { ScheduleEngine, parseIsoDateUtc } from '../../../core/scheduler';
import { SchedulesRepository } from '../repositories';
import { SchedulesAutoGeneratorService } from './schedules-auto-generator.service';

describe('SchedulesAutoGeneratorService', () => {
  let service: SchedulesAutoGeneratorService;
  let repository: {
    findAllStoreIds: ReturnType<typeof jest.fn>;
    findStoresSchedulingContext: ReturnType<typeof jest.fn>;
    findConflictsInOtherStores: ReturnType<typeof jest.fn>;
    findWeeklySchedules: ReturnType<typeof jest.fn>;
  };

  beforeEach(async () => {
    repository = {
      findAllStoreIds: jest.fn(),
      findStoresSchedulingContext: jest.fn(),
      findConflictsInOtherStores: jest.fn(),
      findWeeklySchedules: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SchedulesAutoGeneratorService,
        ScheduleEngine,
        {
          provide: SchedulesRepository,
          useValue: repository,
        },
      ],
    }).compile();

    service = moduleRef.get(SchedulesAutoGeneratorService);
  });

  it('throws BadRequestException for invalid calendar dates or reversed ranges', async () => {
    await expect(
      service.autoGenerate({
        storeId: 'store-1',
        startDate: '2026-02-30',
        endDate: '2026-03-01',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.autoGenerate({
        storeId: 'store-1',
        startDate: '2026-12-10',
        endDate: '2026-12-07',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when store context is missing', async () => {
    repository.findStoresSchedulingContext.mockResolvedValue([]);

    await expect(
      service.autoGenerate({
        storeId: 'missing-store',
        startDate: '2026-12-07',
        endDate: '2026-12-07',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('expands context query bounds to full calendar week & adjacent days while returning only requested range items', async () => {
    const friDate = parseIsoDateUtc('2026-12-11')!;
    const monDate = parseIsoDateUtc('2026-12-07')!;

    repository.findStoresSchedulingContext.mockResolvedValue([
      {
        id: 'store-1',
        name: 'Mixue Cơ sở 1',
        staffPerShift: 1,
        shiftRequirements: [],
        userStores: [
          {
            isPrimary: true,
            user: {
              id: 'leader-1',
              fullName: 'Trưởng Ca A',
              phone: '0900000001',
              role: Role.SHIFT_LEADER,
              maxHoursPerWeek: 48,
              availabilities: [],
            },
          },
        ],
      },
    ]);
    repository.findConflictsInOtherStores.mockResolvedValue([]);
    repository.findWeeklySchedules.mockResolvedValue([
      // Ca PUBLISHED đầu tuần (Thứ 2) dùng để tính giờ tuần, không được lọt vào items trả về của ngày Thứ 6
      {
        id: 'pub-monday',
        storeId: 'store-1',
        userId: 'leader-1',
        workDate: monDate,
        period: ShiftPeriod.MORNING,
        status: ScheduleStatus.PUBLISHED,
        createdAt: monDate,
        updatedAt: monDate,
        user: {
          id: 'leader-1',
          fullName: 'Trưởng Ca A',
          phone: '0900000001',
          role: Role.SHIFT_LEADER,
          maxHoursPerWeek: 48,
        },
        store: { id: 'store-1', name: 'Mixue Cơ sở 1' },
      },
      // Ca PUBLISHED đúng ngày Thứ 6 (2026-12-11) đang yêu cầu
      {
        id: 'pub-friday',
        storeId: 'store-1',
        userId: 'leader-1',
        workDate: friDate,
        period: ShiftPeriod.MORNING,
        status: ScheduleStatus.PUBLISHED,
        createdAt: friDate,
        updatedAt: friDate,
        user: {
          id: 'leader-1',
          fullName: 'Trưởng Ca A',
          phone: '0900000001',
          role: Role.SHIFT_LEADER,
          maxHoursPerWeek: 48,
        },
        store: { id: 'store-1', name: 'Mixue Cơ sở 1' },
      },
    ]);

    const response = await service.autoGenerate({
      storeId: 'store-1',
      startDate: '2026-12-11',
      endDate: '2026-12-11',
    });

    // Kiểm tra biên query được mở từ Thứ 2 đầu tuần (2026-12-07) đến Chủ nhật cuối tuần (2026-12-13)
    expect(repository.findWeeklySchedules).toHaveBeenCalledWith({
      startDate: parseIsoDateUtc('2026-12-07'),
      endDate: parseIsoDateUtc('2026-12-13'),
      storeIds: ['store-1'],
      status: ScheduleStatus.PUBLISHED,
    });

    // Vì tối đa 2 ca/ngày và đã có 1 ca PUBLISHED buổi sáng, Trưởng ca nhận thêm tối đa 1 ca (buổi chiều)
    expect(response.items.every((i) => i.workDate === '2026-12-11')).toBe(true);
    expect(response.items).toHaveLength(2);
    expect(response.items[0]).toMatchObject({
      id: 'pub-friday',
      period: ShiftPeriod.MORNING,
      status: ScheduleStatus.PUBLISHED,
    });
    expect(response.items[1]).toMatchObject({
      id: 'preview-store-1-2026-12-11-AFTERNOON-leader-1',
      period: ShiftPeriod.AFTERNOON,
      status: ScheduleStatus.DRAFT,
    });
    expect(response.shortages).toHaveLength(1);
    expect(response.shortages[0].period).toBe(ShiftPeriod.EVENING);
  });
});
