import { ShiftPeriod } from '@prisma/client';
import { PERIOD_ORDER } from './scheduler.constants';

const ISO_DATE_ONLY_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;
const MS_PER_WEEK = 7 * MS_PER_DAY;

/**
 * Parse chuỗi YYYY-MM-DD sang đối tượng Date ở mốc 00:00:00.000Z.
 * Trả về null nếu sai định dạng hoặc ngày không tồn tại trên lịch (ví dụ 2026-02-30).
 */
export function parseIsoDateUtc(dateStr: string): Date | null {
  const match = ISO_DATE_ONLY_REGEX.exec(dateStr.trim());
  if (!match) {
    return null;
  }

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

export function toUtcDateOnly(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function addUtcDays(date: Date, days: number): Date {
  const result = toUtcDateOnly(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export function diffUtcDaysInclusive(startDate: Date, endDate: Date): number {
  const startUtc = toUtcDateOnly(startDate).getTime();
  const endUtc = toUtcDateOnly(endDate).getTime();
  return Math.round((endUtc - startUtc) / MS_PER_DAY) + 1;
}

export function buildDateList(startDate: Date, endDate: Date): Date[] {
  const dates: Date[] = [];
  let current = toUtcDateOnly(startDate);
  const end = toUtcDateOnly(endDate);

  while (current <= end) {
    dates.push(current);
    current = addUtcDays(current, 1);
  }
  return dates;
}

export function formatIsoDate(date: Date): string {
  return toUtcDateOnly(date).toISOString().slice(0, 10);
}

/**
 * Lấy ngày Thứ 2 đầu tuần dương lịch (00:00:00.000Z) chứa `date`.
 */
export function getCalendarWeekStart(date: Date): Date {
  const normalized = toUtcDateOnly(date);
  const dayOfWeek = normalized.getUTCDay(); // 0 = CN, 1 = Thứ 2, ..., 6 = Thứ 7
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  return addUtcDays(normalized, diffToMonday);
}

/**
 * Lấy ngày Chủ nhật cuối tuần dương lịch (00:00:00.000Z) chứa `date`.
 */
export function getCalendarWeekEnd(date: Date): Date {
  return addUtcDays(getCalendarWeekStart(date), 6);
}

/**
 * Khóa định danh tuần dương lịch theo ngày Thứ 2 đầu tuần (YYYY-MM-DD).
 */
export function getCalendarWeekKey(date: Date): string {
  return formatIsoDate(getCalendarWeekStart(date));
}

/**
 * Chỉ số tuần dương lịch liên tục để xoay vòng lịch nghỉ / tie-breaker giữa các tuần.
 */
export function getCalendarWeekIndex(date: Date): number {
  return Math.floor(getCalendarWeekStart(date).getTime() / MS_PER_WEEK);
}

export function compareShiftPeriod(a: ShiftPeriod, b: ShiftPeriod): number {
  return PERIOD_ORDER.indexOf(a) - PERIOD_ORDER.indexOf(b);
}

/**
 * Băm FNV-1a 32-bit tất định dựa trên (weekKey, userId) để xoay vòng tie-breaker công bằng mỗi tuần,
 * tránh thiên vị nhân viên theo thứ tự bảng chữ cái của tên.
 */
export function computeWeeklyRotationRank(userId: string, weekKey: string): number {
  const seed = `${weekKey}:${userId}`;
  let hash = 0x811c9dc5;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}
