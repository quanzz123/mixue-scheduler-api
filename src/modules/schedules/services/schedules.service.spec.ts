import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { jest } from '@jest/globals';
import { SchedulesRepository } from '../repositories';
import { SchedulesAutoGeneratorService } from './schedules-auto-generator.service';
import { SchedulesExcelService } from './schedules-excel.service';
import { SchedulesService } from './schedules.service';

describe('SchedulesService (exportExcel)', () => {
  let service: SchedulesService;
  let repository: {
    findStoresForExport: ReturnType<typeof jest.fn>;
    findWeeklySchedules: ReturnType<typeof jest.fn>;
  };

  beforeEach(async () => {
    repository = {
      findStoresForExport: jest.fn(),
      findWeeklySchedules: jest.fn(),
    };

    const moduleRef = await Test.createTestingModule({
      providers: [
        SchedulesService,
        SchedulesExcelService,
        {
          provide: SchedulesAutoGeneratorService,
          useValue: {},
        },
        {
          provide: SchedulesRepository,
          useValue: repository,
        },
      ],
    }).compile();

    service = moduleRef.get(SchedulesService);
  });

  it('rejects invalid calendar dates and ranges > 31 days', async () => {
    await expect(
      service.exportExcel({
        startDate: '2026-02-30',
        endDate: '2026-03-01',
      }),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.exportExcel({
        startDate: '2026-12-01',
        endDate: '2027-01-05',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('throws NotFoundException when storeId does not exist', async () => {
    repository.findStoresForExport.mockResolvedValue([]);
    repository.findWeeklySchedules.mockResolvedValue([]);

    await expect(
      service.exportExcel({
        startDate: '2026-12-07',
        endDate: '2026-12-13',
        storeId: '57da0e88-a330-44fe-ada9-64b35d6b401b',
      }),
    ).rejects.toThrow(NotFoundException);
  });

  it('returns Excel buffer and slugified filename even when schedules are empty', async () => {
    repository.findStoresForExport.mockResolvedValue([
      {
        id: '57da0e88-a330-44fe-ada9-64b35d6b401b',
        name: 'Mixue Cơ sở 1 - Lê Duẩn',
        staffPerShift: 2,
        shiftRequirements: [],
      },
    ]);
    repository.findWeeklySchedules.mockResolvedValue([]);

    const result = await service.exportExcel({
      startDate: '2026-12-07',
      endDate: '2026-12-13',
      storeId: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    });

    expect(result.filename).toBe(
      'lich-lam-viec-mixue-co-so-1-le-duan-2026-12-07_2026-12-13.xlsx',
    );
    expect(Buffer.isBuffer(result.buffer)).toBe(true);
    expect(result.buffer.length).toBeGreaterThan(0);
  });

  it('exports all stores via exportAllExcel without storeId filter', async () => {
    repository.findStoresForExport.mockResolvedValue([
      { id: 's1', name: 'GO', staffPerShift: 2, shiftRequirements: [] },
      { id: 's2', name: 'LTK', staffPerShift: 2, shiftRequirements: [] },
    ]);
    repository.findWeeklySchedules.mockResolvedValue([]);

    const result = await service.exportAllExcel({
      startDate: '2026-12-07',
      endDate: '2026-12-13',
    });

    expect(repository.findStoresForExport).toHaveBeenCalledWith(undefined);
    expect(result.filename).toBe('lich-lam-viec-2026-12-07_2026-12-13.xlsx');
    expect(Buffer.isBuffer(result.buffer)).toBe(true);
  });
});
