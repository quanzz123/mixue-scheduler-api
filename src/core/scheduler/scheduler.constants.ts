import { ShiftPeriod } from '@prisma/client';

export const HOURS_PER_SHIFT = 4;

export const MAX_SHIFTS_PER_DAY = 2;

export const MAX_LEADER_WORK_DAYS_PER_WEEK = 6;

export const CONTIGUOUS_SECOND_SHIFT_LEADER_PENALTY = 5;
export const CONTIGUOUS_SECOND_SHIFT_PART_TIME_PENALTY = 15;
export const CLOPENING_PENALTY = 25;
export const SPLIT_SHIFT_PENALTY = 35;

/**
 * Thứ tự ngày ưu tiên bố trí ngày nghỉ xoay vòng cho Trưởng ca trong tuần đủ 7 ngày:
 * ưu tiên ngày thường (Thứ 2 -> Thứ 6) trước, hạn chế rơi vào Thứ 7 / Chủ nhật đông khách.
 */
export const LEADER_OFF_DAY_POOL: readonly number[] = [1, 2, 3, 4, 5, 6, 0];

export const PERIOD_ORDER: readonly ShiftPeriod[] = [
  ShiftPeriod.MORNING,
  ShiftPeriod.AFTERNOON,
  ShiftPeriod.EVENING,
];
