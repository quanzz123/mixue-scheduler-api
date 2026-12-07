import { Injectable } from '@nestjs/common';
import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import {
  HOURS_PER_SHIFT,
  PERIOD_ORDER,
  buildDateList,
  compareShiftPeriod,
  formatIsoDate,
  getCalendarWeekKey,
} from '../../../core/scheduler';
import type { ExportStoreInfo, ScheduleWithDetails } from '../repositories';

const DAY_LABELS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

const PERIOD_LABELS: Record<ShiftPeriod, string> = {
  [ShiftPeriod.MORNING]: 'SÁNG\n08:00-12:00',
  [ShiftPeriod.AFTERNOON]: 'CHIỀU\n13:00-17:00',
  [ShiftPeriod.EVENING]: 'TỐI\n18:00-22:00',
};

const PERIOD_TO_CODE: Record<ShiftPeriod, string> = {
  [ShiftPeriod.MORNING]: 'S',
  [ShiftPeriod.AFTERNOON]: 'C',
  [ShiftPeriod.EVENING]: 'T',
};

const ROLE_LABELS: Record<Role, string> = {
  [Role.ADMIN]: 'Quản trị viên',
  [Role.SHIFT_LEADER]: 'Trưởng ca',
  [Role.PART_TIME]: 'Part-time',
};

const THIN_BORDER: Partial<ExcelJS.Borders> = {
  top: { style: 'thin', color: { argb: 'FF94A3B8' } },
  left: { style: 'thin', color: { argb: 'FF94A3B8' } },
  bottom: { style: 'thin', color: { argb: 'FF94A3B8' } },
  right: { style: 'thin', color: { argb: 'FF94A3B8' } },
};

@Injectable()
export class SchedulesExcelService {
  async buildScheduleWorkbookBuffer(params: {
    stores: ExportStoreInfo[];
    records: ScheduleWithDetails[];
    startDate: Date;
    endDate: Date;
  }): Promise<Buffer> {
    const { stores, records, startDate, endDate } = params;
    const dates = buildDateList(startDate, endDate);

    const workbook = new ExcelJS.Workbook();
    workbook.creator = 'Mixue Scheduler';
    workbook.created = new Date();

    this.buildShiftMatrixSheet(workbook, {
      stores,
      records,
      dates,
      startDate,
      endDate,
    });

    this.buildStaffHoursSheet(workbook, {
      storesCount: stores.length,
      records,
      dates,
      startDate,
      endDate,
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  private buildShiftMatrixSheet(
    workbook: ExcelJS.Workbook,
    params: {
      stores: ExportStoreInfo[];
      records: ScheduleWithDetails[];
      dates: Date[];
      startDate: Date;
      endDate: Date;
    },
  ): void {
    const { stores, records, dates, startDate, endDate } = params;
    const sheet = workbook.addWorksheet('Lịch phân ca');

    const totalCols = 1 + dates.length;
    sheet.getColumn(1).width = 18;
    for (let i = 2; i <= totalCols; i++) {
      sheet.getColumn(i).width = 18;
    }

    const slotRecordsMap = new Map<string, ScheduleWithDetails[]>();
    for (const r of records) {
      const key = `${r.storeId}|${formatIsoDate(r.workDate)}|${r.period}`;
      const list = slotRecordsMap.get(key) ?? [];
      list.push(r);
      slotRecordsMap.set(key, list);
    }

    if (stores.length === 0) {
      sheet.mergeCells(1, 1, 1, totalCols);
      const cell = sheet.getCell(1, 1);
      cell.value = `Không có cửa hàng nào trong hệ thống (${this.formatDisplayDate(startDate)} - ${this.formatDisplayDate(endDate)})`;
      cell.font = { italic: true, size: 11, color: { argb: 'FF475569' } };
      return;
    }

    let currentRow = 1;

    for (const store of stores) {
      // Hàng tiêu đề cửa hàng (căn giữa, chữ đậm lớn như mẫu)
      sheet.mergeCells(currentRow, 1, currentRow, totalCols);
      const titleCell = sheet.getCell(currentRow, 1);
      titleCell.value = this.sanitizeText(store.name);
      titleCell.font = { bold: true, size: 14, color: { argb: 'FF0F172A' } };
      titleCell.alignment = { vertical: 'middle', horizontal: 'center' };
      sheet.getRow(currentRow).height = 28;
      currentRow += 1;

      // Hàng header ngày (2 dòng: Thứ X / D/M)
      const headerRow = sheet.getRow(currentRow);
      headerRow.values = ['', ...dates.map((d) => this.formatMatrixDayHeader(d))];
      headerRow.height = 34;
      for (let col = 1; col <= totalCols; col++) {
        const cell = headerRow.getCell(col);
        cell.font = { size: 10, color: { argb: 'FF0F172A' } };
        cell.alignment = {
          vertical: 'middle',
          horizontal: 'center',
          wrapText: true,
        };
        cell.border = THIN_BORDER;
      }
      currentRow += 1;

      // 3 hàng ca (SÁNG / CHIỀU / TỐI)
      for (const period of PERIOD_ORDER) {
        const row = sheet.getRow(currentRow);
        const periodCell = row.getCell(1);
        periodCell.value = PERIOD_LABELS[period];
        periodCell.font = { bold: true, size: 10, color: { argb: 'FF0F172A' } };
        periodCell.alignment = {
          vertical: 'middle',
          horizontal: 'center',
          wrapText: true,
        };
        periodCell.border = THIN_BORDER;

        let maxLines = 2;

        dates.forEach((date, dateIdx) => {
          const col = 2 + dateIdx;
          const workDateStr = formatIsoDate(date);
          const slotKey = `${store.id}|${workDateStr}|${period}`;
          const slotRecords = [...(slotRecordsMap.get(slotKey) ?? [])].sort(
            (a, b) => {
              const aIsLeader = a.user.role === Role.SHIFT_LEADER ? 0 : 1;
              const bIsLeader = b.user.role === Role.SHIFT_LEADER ? 0 : 1;
              if (aIsLeader !== bIsLeader) return aIsLeader - bIsLeader;
              return a.user.fullName.localeCompare(b.user.fullName, 'vi');
            },
          );

          const lines = slotRecords.map((r) => {
            const draftTag = r.status === ScheduleStatus.DRAFT ? ' [Nháp]' : '';
            return this.sanitizeText(`${r.user.fullName}${draftTag}`);
          });

          maxLines = Math.max(maxLines, lines.length);

          const cell = row.getCell(col);
          cell.value = lines.join('\n');
          cell.font = { size: 10, color: { argb: 'FF0F172A' } };
          cell.alignment = {
            vertical: 'middle',
            horizontal: 'center',
            wrapText: true,
          };
          cell.border = THIN_BORDER;
        });

        row.height = Math.max(48, maxLines * 17 + 12);
        currentRow += 1;
      }

      currentRow += 1;
    }
  }

  private buildStaffHoursSheet(
    workbook: ExcelJS.Workbook,
    params: {
      storesCount: number;
      records: ScheduleWithDetails[];
      dates: Date[];
      startDate: Date;
      endDate: Date;
    },
  ): void {
    const { storesCount, records, dates, startDate, endDate } = params;
    const sheet = workbook.addWorksheet('Tổng hợp giờ công');

    const totalCols = 8 + dates.length;
    sheet.mergeCells(1, 1, 1, totalCols);
    const titleCell = sheet.getCell(1, 1);
    titleCell.value = `TỔNG HỢP GIỜ CÔNG NHÂN VIÊN (${this.formatDisplayDate(startDate)} - ${this.formatDisplayDate(endDate)})`;
    titleCell.font = { bold: true, size: 12, color: { argb: 'FF0F172A' } };
    titleCell.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 28;

    const headers = [
      'STT',
      'Họ và tên',
      'SĐT',
      'Vai trò',
      ...dates.map((d) => this.formatDayHeader(d)),
      'Tổng số ca',
      'Tổng giờ (x4h)',
      'Định mức/tuần',
      'Ghi chú',
    ];

    const headerRow = sheet.getRow(2);
    headerRow.values = headers;
    headerRow.height = 26;
    for (let col = 1; col <= totalCols; col++) {
      const cell = headerRow.getCell(col);
      cell.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: 'FF1E293B' },
      };
      cell.alignment = { vertical: 'middle', horizontal: 'center' };
      cell.border = THIN_BORDER;
    }

    sheet.getColumn(1).width = 6;
    sheet.getColumn(2).width = 24;
    sheet.getColumn(3).width = 14;
    sheet.getColumn(4).width = 14;
    for (let i = 0; i < dates.length; i++) {
      sheet.getColumn(5 + i).width = storesCount > 1 ? 20 : 15;
    }
    sheet.getColumn(5 + dates.length).width = 13;
    sheet.getColumn(6 + dates.length).width = 15;
    sheet.getColumn(7 + dates.length).width = 15;
    sheet.getColumn(8 + dates.length).width = 20;

    if (records.length === 0) {
      sheet.mergeCells(3, 1, 3, totalCols);
      const emptyCell = sheet.getCell(3, 1);
      emptyCell.value = 'Chưa có ca làm việc nào được xếp trong khoảng thời gian này';
      emptyCell.font = { italic: true, color: { argb: 'FF64748B' } };
      emptyCell.alignment = { vertical: 'middle', horizontal: 'center' };
      emptyCell.border = THIN_BORDER;
      sheet.getRow(3).height = 28;
      return;
    }

    const userRecordsMap = new Map<string, ScheduleWithDetails[]>();
    for (const r of records) {
      const list = userRecordsMap.get(r.userId) ?? [];
      list.push(r);
      userRecordsMap.set(r.userId, list);
    }

    const groupedUsers = Array.from(userRecordsMap.values()).sort((a, b) => {
      const roleA = a[0].user.role === Role.SHIFT_LEADER ? 0 : 1;
      const roleB = b[0].user.role === Role.SHIFT_LEADER ? 0 : 1;
      if (roleA !== roleB) return roleA - roleB;
      return a[0].user.fullName.localeCompare(b[0].user.fullName, 'vi');
    });

    groupedUsers.forEach((userRecords, idx) => {
      const rowIndex = 3 + idx;
      const user = userRecords[0].user;

      const byDateMap = new Map<string, ScheduleWithDetails[]>();
      const weeklyHoursMap = new Map<string, number>();

      for (const r of userRecords) {
        const dateKey = formatIsoDate(r.workDate);
        const list = byDateMap.get(dateKey) ?? [];
        list.push(r);
        byDateMap.set(dateKey, list);

        const weekKey = getCalendarWeekKey(r.workDate);
        weeklyHoursMap.set(
          weekKey,
          (weeklyHoursMap.get(weekKey) ?? 0) + HOURS_PER_SHIFT,
        );
      }

      const hasOvertimeWeek = Array.from(weeklyHoursMap.values()).some(
        (hours) => hours > user.maxHoursPerWeek,
      );

      const dateCells = dates.map((d) => {
        const dayRecords = [...(byDateMap.get(formatIsoDate(d)) ?? [])].sort(
          (a, b) => compareShiftPeriod(a.period, b.period),
        );
        if (dayRecords.length === 0) {
          return '';
        }
        return dayRecords
          .map((r) => {
            const code = PERIOD_TO_CODE[r.period];
            const draftTag = r.status === ScheduleStatus.DRAFT ? '*' : '';
            return storesCount > 1
              ? `${code}${draftTag} (${r.store.name})`
              : `${code}${draftTag}`;
          })
          .join(', ');
      });

      const totalShifts = userRecords.length;
      const totalHours = totalShifts * HOURS_PER_SHIFT;

      const row = sheet.getRow(rowIndex);
      row.values = [
        idx + 1,
        this.sanitizeText(user.fullName),
        this.sanitizeText(user.phone),
        ROLE_LABELS[user.role] ?? user.role,
        ...dateCells.map((val) => this.sanitizeText(val)),
        totalShifts,
        totalHours,
        user.maxHoursPerWeek,
        hasOvertimeWeek ? 'Vượt định mức tuần' : '',
      ];
      row.height = 24;

      for (let col = 1; col <= totalCols; col++) {
        const cell = row.getCell(col);
        cell.border = THIN_BORDER;
        const isCenter = col === 1 || col >= 4;
        cell.alignment = {
          vertical: 'middle',
          horizontal: isCenter ? 'center' : 'left',
          wrapText: true,
        };
        if (hasOvertimeWeek && col === totalCols) {
          cell.font = { bold: true, color: { argb: 'FFB45309' } };
          cell.fill = {
            type: 'pattern',
            pattern: 'solid',
            fgColor: { argb: 'FFFEF3C7' },
          };
        }
      }
    });
  }

  private formatMatrixDayHeader(date: Date): string {
    const dayName = DAY_LABELS[date.getUTCDay()];
    const day = date.getUTCDate();
    const month = date.getUTCMonth() + 1;
    return `${dayName}\n${day}/${month}`;
  }

  private formatDayHeader(date: Date): string {
    const dayName = DAY_LABELS[date.getUTCDay()];
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${dayName} (${dd}/${mm})`;
  }

  private formatDisplayDate(date: Date): string {
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    const yyyy = date.getUTCFullYear();
    return `${dd}/${mm}/${yyyy}`;
  }

  private sanitizeText(value: string): string {
    if (/^[=+\-@\t\r]/.test(value)) {
      return `'${value}`;
    }
    return value;
  }
}
