import { BadRequestException, Injectable } from '@nestjs/common';
import { ShiftPeriod } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import type { UserWithAvailabilities } from '../availabilities.repository';
import type {
  AvailabilitySlotDto,
  ImportAvailabilityErrorDto,
  ImportAvailabilitiesPreviewResponseDto,
  UserAvailabilityItemDto,
} from '../dto';

const PERIOD_TO_CODE: Record<ShiftPeriod, string> = {
  [ShiftPeriod.MORNING]: 'S',
  [ShiftPeriod.AFTERNOON]: 'C',
  [ShiftPeriod.EVENING]: 'T',
};

const CODE_TO_PERIOD: Record<string, ShiftPeriod> = {
  S: ShiftPeriod.MORNING,
  C: ShiftPeriod.AFTERNOON,
  T: ShiftPeriod.EVENING,
};

const DAY_LABELS = ['Chủ nhật', 'Thứ 2', 'Thứ 3', 'Thứ 4', 'Thứ 5', 'Thứ 6', 'Thứ 7'];

@Injectable()
export class AvailabilitiesExcelService {
  async buildTemplateBuffer(params: {
    users: UserWithAvailabilities[];
    startDate: Date;
    endDate: Date;
  }): Promise<Buffer> {
    const { users, startDate, endDate } = params;
    const dates = this.buildDateList(startDate, endDate);

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('LichRanh');

    const startStr = this.formatIsoDate(startDate);
    const endStr = this.formatIsoDate(endDate);

    // Dòng 1: Hướng dẫn sử dụng
    const totalCols = 4 + dates.length;
    sheet.mergeCells(1, 1, 1, totalCols);
    const guideCell = sheet.getCell(1, 1);
    guideCell.value = `Lịch rảnh (${startStr} đến ${endStr}) — Nhập S (Sáng), C (Chiều), T (Tối), cách nhau bằng dấu phẩy (vd: S, C). Không sửa cột ID.`;
    guideCell.font = { italic: true, size: 10, color: { argb: 'FF475569' } };
    guideCell.alignment = { vertical: 'middle', horizontal: 'left' };
    sheet.getRow(1).height = 24;

    // Dòng 2: Header
    const headers = [
      'userId',
      'Họ và tên',
      'SĐT',
      'Cơ sở',
      ...dates.map((d) => this.formatDayHeader(d)),
    ];
    const headerRow = sheet.getRow(2);
    headerRow.values = headers;
    headerRow.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    headerRow.fill = {
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: 'FF1E293B' },
    };
    headerRow.alignment = { vertical: 'middle', horizontal: 'center' };
    headerRow.height = 26;

    // Ẩn cột userId để tránh sửa nhầm nhưng vẫn giữ định danh chính xác
    sheet.getColumn(1).hidden = true;
    sheet.getColumn(1).width = 38;
    sheet.getColumn(2).width = 24;
    sheet.getColumn(3).width = 15;
    sheet.getColumn(4).width = 28;
    for (let i = 5; i <= totalCols; i++) {
      sheet.getColumn(i).width = 16;
    }

    // Dòng 3+: Dữ liệu nhân viên + lịch rảnh hiện tại
    users.forEach((user, idx) => {
      const rowIndex = idx + 3;
      const slotsByDate = new Map<string, string[]>();
      for (const av of user.availabilities) {
        const key = this.formatIsoDate(av.workDate);
        const list = slotsByDate.get(key) ?? [];
        list.push(PERIOD_TO_CODE[av.period]);
        slotsByDate.set(key, list);
      }

      const storeText = user.userStores
        .map((us) => (us.isPrimary ? `${us.store.name} (Chính)` : us.store.name))
        .join(', ');

      const rowValues = [
        user.id,
        user.fullName,
        user.phone,
        storeText,
        ...dates.map((d) => (slotsByDate.get(this.formatIsoDate(d)) ?? []).join(', ')),
      ];

      const row = sheet.getRow(rowIndex);
      row.values = rowValues;
      row.alignment = { vertical: 'middle' };
      for (let col = 5; col <= totalCols; col++) {
        row.getCell(col).alignment = { vertical: 'middle', horizontal: 'center' };
      }
    });

    const arrayBuffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(arrayBuffer);
  }

  async parseAndValidateImport(params: {
    buffer: Buffer;
    startDate: Date;
    endDate: Date;
    activeUsers: Array<{ id: string; fullName: string; phone: string }>;
  }): Promise<ImportAvailabilitiesPreviewResponseDto> {
    const { buffer, startDate, endDate, activeUsers } = params;
    const dates = this.buildDateList(startDate, endDate);

    const workbook = new ExcelJS.Workbook();
    try {
      await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
    } catch {
      throw new BadRequestException('File Excel không hợp lệ hoặc bị hỏng');
    }

    const sheet = workbook.worksheets[0];
    if (!sheet) {
      throw new BadRequestException('File Excel không có sheet dữ liệu');
    }

    const userById = new Map(activeUsers.map((u) => [u.id, u]));
    const userByPhone = new Map(activeUsers.map((u) => [u.phone.trim(), u]));

    const errors: ImportAvailabilityErrorDto[] = [];
    const items: UserAvailabilityItemDto[] = [];
    const seenUserIds = new Set<string>();

    for (let rowNum = 3; rowNum <= sheet.rowCount; rowNum++) {
      const row = sheet.getRow(rowNum);
      const rawUserId = this.cellToString(row.getCell(1).value);
      const rawFullName = this.cellToString(row.getCell(2).value);
      const rawPhone = this.cellToString(row.getCell(3).value);

      // Bỏ qua dòng trống hoàn toàn
      if (!rawUserId && !rawFullName && !rawPhone) {
        continue;
      }

      const matchedUser =
        (rawUserId ? userById.get(rawUserId) : undefined) ??
        (rawPhone ? userByPhone.get(rawPhone) : undefined);

      if (!matchedUser) {
        errors.push({
          row: rowNum,
          fullName: rawFullName || undefined,
          message: 'Không tìm thấy nhân viên Part-time đang hoạt động khớp với ID/SĐT',
        });
        continue;
      }

      if (seenUserIds.has(matchedUser.id)) {
        errors.push({
          row: rowNum,
          fullName: matchedUser.fullName,
          message: 'Nhân viên bị lặp lại ở nhiều dòng trong file',
        });
        continue;
      }
      seenUserIds.add(matchedUser.id);

      const slots: AvailabilitySlotDto[] = [];
      let rowHasError = false;

      for (let i = 0; i < dates.length; i++) {
        const colIdx = 5 + i;
        const date = dates[i];
        const workDate = this.formatIsoDate(date);
        const colHeader = this.formatDayHeader(date);
        const rawCell = this.cellToString(row.getCell(colIdx).value);

        if (!rawCell) {
          continue;
        }

        const { periods, invalidTokens } = this.parseShiftCodes(rawCell);
        if (invalidTokens.length > 0) {
          rowHasError = true;
          errors.push({
            row: rowNum,
            fullName: matchedUser.fullName,
            column: colHeader,
            message: `Ký tự '${invalidTokens.join(', ')}' không hợp lệ (chỉ nhận S, C, T)`,
          });
          continue;
        }

        for (const period of periods) {
          slots.push({ workDate, period });
        }
      }

      if (!rowHasError) {
        items.push({ userId: matchedUser.id, slots });
      }
    }

    return {
      validCount: items.length,
      errorCount: errors.length,
      errors,
      items,
    };
  }

  private parseShiftCodes(raw: string): {
    periods: ShiftPeriod[];
    invalidTokens: string[];
  } {
    const cleaned = raw.toUpperCase().replace(/[\s,;/|+]+/g, '');
    const periods = new Set<ShiftPeriod>();
    const invalidTokens: string[] = [];

    for (const char of cleaned) {
      const period = CODE_TO_PERIOD[char];
      if (period) {
        periods.add(period);
      } else {
        invalidTokens.push(char);
      }
    }

    return {
      periods: Array.from(periods),
      invalidTokens,
    };
  }

  private buildDateList(startDate: Date, endDate: Date): Date[] {
    const dates: Date[] = [];
    const current = new Date(startDate);
    while (current <= endDate) {
      dates.push(new Date(current));
      current.setUTCDate(current.getUTCDate() + 1);
    }
    return dates;
  }

  private formatIsoDate(date: Date): string {
    return date.toISOString().slice(0, 10);
  }

  private formatDayHeader(date: Date): string {
    const dayName = DAY_LABELS[date.getUTCDay()];
    const dd = String(date.getUTCDate()).padStart(2, '0');
    const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
    return `${dayName} (${dd}/${mm})`;
  }

  private cellToString(value: ExcelJS.CellValue): string {
    if (value === null || value === undefined) {
      return '';
    }
    if (typeof value === 'object' && 'text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if (typeof value === 'object' && 'result' in value) {
      return String(value.result ?? '').trim();
    }
    return String(value).trim();
  }
}
