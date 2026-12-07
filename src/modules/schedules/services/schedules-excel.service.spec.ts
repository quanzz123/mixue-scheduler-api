import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { parseIsoDateUtc } from '../../../core/scheduler';
import { SchedulesExcelService } from './schedules-excel.service';

describe('SchedulesExcelService', () => {
  let service: SchedulesExcelService;

  beforeEach(() => {
    service = new SchedulesExcelService();
  });

  const d = (iso: string): Date => parseIsoDateUtc(iso)!;

  it('renders an empty shift matrix frame and empty summary message when there are no schedules', async () => {
    const buffer = await service.buildScheduleWorkbookBuffer({
      stores: [
        {
          id: 'store-1',
          name: 'GO',
          staffPerShift: 2,
          shiftRequirements: [],
        },
      ],
      records: [],
      startDate: d('2026-12-07'),
      endDate: d('2026-12-08'),
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    expect(workbook.worksheets.map((s) => s.name)).toEqual([
      'Lịch phân ca',
      'Tổng hợp giờ công',
    ]);

    const matrixSheet = workbook.getWorksheet('Lịch phân ca')!;
    expect(matrixSheet.getCell(1, 1).value).toBe('GO');
    expect(matrixSheet.getCell(2, 2).value).toBe('Thứ 2\n7/12');
    expect(matrixSheet.getCell(3, 1).value).toBe('SÁNG\n08:00-12:00');
    expect(matrixSheet.getCell(3, 2).value).toBe('');
    expect(matrixSheet.getCell(4, 2).value).toBe('');
    expect(matrixSheet.getCell(5, 2).value).toBe('');

    const summarySheet = workbook.getWorksheet('Tổng hợp giờ công')!;
    expect(summarySheet.getCell(3, 1).value).toBe(
      'Chưa có ca làm việc nào được xếp trong khoảng thời gian này',
    );
  });

  it('stacks multiple stores vertically like the reference template and supports DRAFT/PUBLISHED', async () => {
    const date1 = d('2026-12-07');
    const date2 = d('2026-12-08');

    const buffer = await service.buildScheduleWorkbookBuffer({
      stores: [
        {
          id: 'store-go',
          name: 'GO',
          staffPerShift: 2,
          shiftRequirements: [],
        },
        {
          id: 'store-ltk',
          name: 'LTK',
          staffPerShift: 2,
          shiftRequirements: [],
        },
      ],
      records: [
        {
          id: 'rec-1',
          storeId: 'store-go',
          userId: 'leader-1',
          workDate: date1,
          period: ShiftPeriod.MORNING,
          status: ScheduleStatus.PUBLISHED,
          createdAt: date1,
          updatedAt: date1,
          user: {
            id: 'leader-1',
            fullName: 'Nguyễn Văn An',
            phone: '0900000001',
            role: Role.SHIFT_LEADER,
            maxHoursPerWeek: 48,
          },
          store: { id: 'store-go', name: 'GO' },
        },
        {
          id: 'rec-2',
          storeId: 'store-go',
          userId: 'pt-1',
          workDate: date1,
          period: ShiftPeriod.MORNING,
          status: ScheduleStatus.DRAFT,
          createdAt: date1,
          updatedAt: date1,
          user: {
            id: 'pt-1',
            fullName: 'Trần Thị Bình',
            phone: '0900000002',
            role: Role.PART_TIME,
            maxHoursPerWeek: 4,
          },
          store: { id: 'store-go', name: 'GO' },
        },
        {
          id: 'rec-3',
          storeId: 'store-ltk',
          userId: 'pt-1',
          workDate: date2,
          period: ShiftPeriod.AFTERNOON,
          status: ScheduleStatus.PUBLISHED,
          createdAt: date2,
          updatedAt: date2,
          user: {
            id: 'pt-1',
            fullName: 'Trần Thị Bình',
            phone: '0900000002',
            role: Role.PART_TIME,
            maxHoursPerWeek: 4,
          },
          store: { id: 'store-ltk', name: 'LTK' },
        },
      ],
      startDate: date1,
      endDate: date2,
    });

    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(buffer as unknown as ArrayBuffer);

    const matrixSheet = workbook.getWorksheet('Lịch phân ca')!;
    // Khối GO: hàng 1 (tên quán), hàng 2 (ngày), hàng 3-5 (Sáng/Chiều/Tối)
    expect(matrixSheet.getCell(1, 1).value).toBe('GO');
    expect(matrixSheet.getCell(3, 2).value).toBe(
      'Nguyễn Văn An\nTrần Thị Bình [Nháp]',
    );

    // Khối LTK: hàng 7 (tên quán), hàng 8 (ngày), hàng 9-11 (Sáng/Chiều/Tối)
    expect(matrixSheet.getCell(7, 1).value).toBe('LTK');
    expect(matrixSheet.getCell(10, 3).value).toBe('Trần Thị Bình');

    const summarySheet = workbook.getWorksheet('Tổng hợp giờ công')!;
    expect(summarySheet.getCell(3, 2).value).toBe('Nguyễn Văn An');
    expect(summarySheet.getCell(3, 7).value).toBe(1);
    expect(summarySheet.getCell(3, 8).value).toBe(4);

    expect(summarySheet.getCell(4, 2).value).toBe('Trần Thị Bình');
    expect(summarySheet.getCell(4, 5).value).toBe('S* (GO)');
    expect(summarySheet.getCell(4, 6).value).toBe('C (LTK)');
    expect(summarySheet.getCell(4, 7).value).toBe(2);
    expect(summarySheet.getCell(4, 8).value).toBe(8);
    expect(summarySheet.getCell(4, 10).value).toBe('Vượt định mức tuần');
  });
});
