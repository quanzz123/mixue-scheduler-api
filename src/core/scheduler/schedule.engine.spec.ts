import { Role, ShiftPeriod } from '@prisma/client';
import { ScheduleEngine } from './schedule.engine';
import type { SchedulerStoreInput } from './scheduler.types';
import { buildDateList, formatIsoDate, parseIsoDateUtc } from './scheduler.utils';

describe('ScheduleEngine (Upgraded)', () => {
  let engine: ScheduleEngine;

  beforeEach(() => {
    engine = new ScheduleEngine();
  });

  const d = (iso: string): Date => {
    const parsed = parseIsoDateUtc(iso);
    if (!parsed) throw new Error(`Invalid test date: ${iso}`);
    return parsed;
  };

  describe('Correctness: UTC date parsing & per-calendar-week maxHoursPerWeek', () => {
    it('validates strict YYYY-MM-DD UTC dates and rejects impossible calendar dates', () => {
      expect(parseIsoDateUtc('2026-12-07')?.toISOString()).toBe(
        '2026-12-07T00:00:00.000Z',
      );
      expect(parseIsoDateUtc('2026-02-30')).toBeNull();
      expect(parseIsoDateUtc('2026-12-07T00:00:00+07:00')).toBeNull();
    });

    it('evaluates maxHoursPerWeek independently per calendar week across multi-week ranges', () => {
      // 2 tuần liên tiếp: Tuần 1 (2026-12-07 -> 2026-12-13) & Tuần 2 (2026-12-14 -> 2026-12-20)
      const startDate = d('2026-12-07');
      const endDate = d('2026-12-20');
      const allDates = buildDateList(startDate, endDate);

      const store: SchedulerStoreInput = {
        id: 'store-1',
        name: 'Mixue Cơ sở 1',
        staffPerShift: 1,
        shiftRequirements: [],
        staff: [
          {
            id: 'pt-1',
            fullName: 'Nhân Viên A',
            phone: '0900000001',
            role: Role.PART_TIME,
            maxHoursPerWeek: 8, // Tối đa 2 ca (8h) mỗi tuần
            isPrimary: true,
            availabilities: allDates.map((workDate) => ({
              workDate,
              period: ShiftPeriod.MORNING,
            })),
          },
        ],
      };

      const result = engine.generate({
        startDate,
        endDate,
        stores: [store],
        externalAssignments: [],
        publishedAssignments: [],
        options: { allowOvertime: false },
      });

      // Mỗi tuần được nhận đủ 2 ca => tổng 2 tuần = 4 ca (không bị kẹt ở tuần 2)
      expect(result.draftAssignments).toHaveLength(4);
      const week1Count = result.draftAssignments.filter(
        (a) => formatIsoDate(a.workDate) <= '2026-12-13',
      ).length;
      const week2Count = result.draftAssignments.filter(
        (a) => formatIsoDate(a.workDate) >= '2026-12-14',
      ).length;
      expect(week1Count).toBe(2);
      expect(week2Count).toBe(2);
    });

    it('treats maxHoursPerWeek as a soft-constraint overtime (prefers within-quota first, falls back only when needed)', () => {
      const date1 = d('2026-12-07');
      const date2 = d('2026-12-08');

      const store: SchedulerStoreInput = {
        id: 'store-1',
        name: 'Mixue Cơ sở 1',
        staffPerShift: 1,
        shiftRequirements: [
          { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 1 },
          { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 0 },
          { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 0 },
          { dayOfWeek: 2, period: ShiftPeriod.MORNING, requiredStaff: 1 },
          { dayOfWeek: 2, period: ShiftPeriod.AFTERNOON, requiredStaff: 1 },
          { dayOfWeek: 2, period: ShiftPeriod.EVENING, requiredStaff: 0 },
        ],
        staff: [
          {
            id: 'pt-capped',
            fullName: 'Bạn Chạm Trần',
            phone: '0900000001',
            role: Role.PART_TIME,
            maxHoursPerWeek: 4, // Chỉ có định mức 1 ca (4h)
            isPrimary: true,
            availabilities: [
              { workDate: date1, period: ShiftPeriod.MORNING },
              { workDate: date2, period: ShiftPeriod.MORNING },
              { workDate: date2, period: ShiftPeriod.AFTERNOON },
            ],
          },
          {
            id: 'pt-fresh',
            fullName: 'Bạn Còn Giờ',
            phone: '0900000002',
            role: Role.PART_TIME,
            maxHoursPerWeek: 12,
            isPrimary: true,
            availabilities: [{ workDate: date2, period: ShiftPeriod.MORNING }],
          },
        ],
      };

      const softResult = engine.generate({
        startDate: date1,
        endDate: date2,
        stores: [store],
        externalAssignments: [],
        publishedAssignments: [],
        options: { allowOvertime: true },
      });

      // date1 MORNING -> pt-capped (4h, chạm trần)
      // date2 MORNING -> ưu tiên pt-fresh (còn định mức) thay vì ép pt-capped overtime sớm
      // date2 AFTERNOON -> chỉ có pt-capped rảnh => fallback overtime cho pt-capped
      expect(softResult.shortages).toHaveLength(0);
      expect(
        softResult.draftAssignments.find(
          (a) =>
            formatIsoDate(a.workDate) === '2026-12-08' &&
            a.period === ShiftPeriod.MORNING,
        )?.userId,
      ).toBe('pt-fresh');
      expect(
        softResult.draftAssignments.find(
          (a) =>
            formatIsoDate(a.workDate) === '2026-12-08' &&
            a.period === ShiftPeriod.AFTERNOON,
        )?.userId,
      ).toBe('pt-capped');
    });
  });

  describe('Quality: Separate Leader/Part-time phases, Dynamic MRV & Least Flexible / Weekly Rotation', () => {
    it('assigns SHIFT_LEADER even to slots that already have a PUBLISHED PART_TIME staff', () => {
      const date = d('2026-12-07');
      const store: SchedulerStoreInput = {
        id: 'store-1',
        name: 'Mixue Cơ sở 1',
        staffPerShift: 2,
        shiftRequirements: [
          { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 2 },
          { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 2 },
          { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 0 },
        ],
        staff: [
          {
            id: 'leader-1',
            fullName: 'Trưởng Ca 1',
            phone: '0900000001',
            role: Role.SHIFT_LEADER,
            maxHoursPerWeek: 4, // Chỉ còn đúng 1 ca trong tuần
            isPrimary: true,
            availabilities: [{ workDate: date, period: ShiftPeriod.MORNING }],
          },
          {
            id: 'pt-pub',
            fullName: 'Part-time Đã Chốt',
            phone: '0900000002',
            role: Role.PART_TIME,
            maxHoursPerWeek: 24,
            isPrimary: true,
            availabilities: [],
          },
        ],
      };

      const result = engine.generate({
        startDate: date,
        endDate: date,
        stores: [store],
        externalAssignments: [],
        publishedAssignments: [
          {
            storeId: 'store-1',
            userId: 'pt-pub',
            userRole: Role.PART_TIME,
            workDate: date,
            period: ShiftPeriod.MORNING,
          },
        ],
        options: { allowOvertime: false },
      });

      expect(result.draftAssignments).toEqual([
        {
          storeId: 'store-1',
          userId: 'leader-1',
          workDate: date,
          period: ShiftPeriod.MORNING,
        },
      ]);
    });

    it('prioritizes least-flexible candidate at equal weekly hours when slot scarcity is tied', () => {
      const d1 = d('2026-12-07');
      const d2 = d('2026-12-08');
      const store: SchedulerStoreInput = {
        id: 'store-1',
        name: 'Mixue Cơ sở 1',
        staffPerShift: 1,
        shiftRequirements: [
          { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 1 },
          { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 0 },
          { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 0 },
          { dayOfWeek: 2, period: ShiftPeriod.MORNING, requiredStaff: 1 },
          { dayOfWeek: 2, period: ShiftPeriod.AFTERNOON, requiredStaff: 0 },
          { dayOfWeek: 2, period: ShiftPeriod.EVENING, requiredStaff: 0 },
        ],
        staff: [
          {
            id: 'pt-flexible',
            fullName: 'An (Rảnh 2 Ca, Tên Vần A)',
            phone: '0900000001',
            role: Role.PART_TIME,
            maxHoursPerWeek: 24,
            isPrimary: true,
            availabilities: [
              { workDate: d1, period: ShiftPeriod.MORNING },
              { workDate: d2, period: ShiftPeriod.MORNING },
            ],
          },
          {
            id: 'pt-scarce',
            fullName: 'Vy (Chỉ Rảnh Đúng d1, Tên Vần V)',
            phone: '0900000002',
            role: Role.PART_TIME,
            maxHoursPerWeek: 24,
            isPrimary: true,
            availabilities: [{ workDate: d1, period: ShiftPeriod.MORNING }],
          },
          {
            id: 'pt-day2',
            fullName: 'Bình (Rảnh d2)',
            phone: '0900000003',
            role: Role.PART_TIME,
            maxHoursPerWeek: 24,
            isPrimary: true,
            availabilities: [{ workDate: d2, period: ShiftPeriod.MORNING }],
          },
        ],
      };

      // Cả d1 MORNING và d2 MORNING đều có đúng 2 ứng viên rảnh => d1 chạy trước;
      // tại d1 MORNING, cả An và Vy đều đang 0h nhưng Vy chỉ còn 1 ca rảnh (flex=1 < An flex=2) nên Vy được ưu tiên chọn!
      const result = engine.generate({
        startDate: d1,
        endDate: d2,
        stores: [store],
        externalAssignments: [],
        publishedAssignments: [],
      });

      expect(result.shortages).toHaveLength(0);
      expect(result.draftAssignments[0]).toEqual({
        storeId: 'store-1',
        userId: 'pt-scarce',
        workDate: d1,
        period: ShiftPeriod.MORNING,
      });
    });

    it('rotates tie-breaker across weeks instead of always picking alphabetical first name', () => {
      const makeSingleSlotWeek = (mondayIso: string) => {
        const date = d(mondayIso);
        const candidates = Array.from({ length: 6 }, (_, idx) => ({
          id: `user-${idx + 1}`,
          fullName: idx === 0 ? 'An' : `Nhân Viên ${idx + 1}`,
          phone: `090000000${idx + 1}`,
          role: Role.PART_TIME,
          maxHoursPerWeek: 24,
          isPrimary: true,
          availabilities: [{ workDate: date, period: ShiftPeriod.MORNING }],
        }));

        const res = engine.generate({
          startDate: date,
          endDate: date,
          stores: [
            {
              id: 'store-1',
              name: 'Mixue 1',
              staffPerShift: 1,
              shiftRequirements: [
                { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 1 },
                { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 0 },
                { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 0 },
              ],
              staff: candidates,
            },
          ],
          externalAssignments: [],
          publishedAssignments: [],
        });

        return res.draftAssignments[0].userId;
      };

      const winnersAcrossWeeks = new Set([
        makeSingleSlotWeek('2026-12-07'),
        makeSingleSlotWeek('2026-12-14'),
        makeSingleSlotWeek('2026-12-21'),
        makeSingleSlotWeek('2026-12-28'),
      ]);

      // Cùng 1 tuần gọi lại phải tất định 100%
      expect(makeSingleSlotWeek('2026-12-07')).toBe(makeSingleSlotWeek('2026-12-07'));
      // Qua nhiều tuần, người chiến thắng phải xoay vòng chứ không cố định 1 người
      expect(winnersAcrossWeeks.size).toBeGreaterThan(1);
    });
  });

  describe('Ergonomics: Max 2 shifts/day, Split-shift & Clopening penalties, Leader days off', () => {
    it('enforces hard cap of at most 2 shifts per day even when allowOvertime is true', () => {
      const date = d('2026-12-07');
      const result = engine.generate({
        startDate: date,
        endDate: date,
        stores: [
          {
            id: 'store-1',
            name: 'Mixue Cơ sở 1',
            staffPerShift: 1,
            shiftRequirements: [],
            staff: [
              {
                id: 'pt-only',
                fullName: 'Nhân Viên Duy Nhất',
                phone: '0900000001',
                role: Role.PART_TIME,
                maxHoursPerWeek: 24,
                isPrimary: true,
                availabilities: [
                  { workDate: date, period: ShiftPeriod.MORNING },
                  { workDate: date, period: ShiftPeriod.AFTERNOON },
                  { workDate: date, period: ShiftPeriod.EVENING },
                ],
              },
            ],
          },
        ],
        externalAssignments: [],
        publishedAssignments: [],
        options: { allowOvertime: true },
      });

      expect(result.draftAssignments).toHaveLength(2);
      expect(result.shortages).toHaveLength(1);
    });

    it('penalizes split shifts (Morning + Evening) and Clopening (Evening -> next Morning)', () => {
      const prevDate = d('2026-12-06');
      const date = d('2026-12-07');

      // 1. Kiểm tra Clopening: pt-clopen vừa làm EVENING tối hôm trước, pt-rested chưa làm tối qua
      const clopenResult = engine.generate({
        startDate: date,
        endDate: date,
        stores: [
          {
            id: 'store-1',
            name: 'Mixue 1',
            staffPerShift: 1,
            shiftRequirements: [
              { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 1 },
              { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 0 },
              { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 0 },
            ],
            staff: [
              {
                id: 'pt-clopen',
                fullName: 'An (Làm Tối Hôm Qua)',
                phone: '0900000001',
                role: Role.PART_TIME,
                maxHoursPerWeek: 24,
                isPrimary: true,
                availabilities: [{ workDate: date, period: ShiftPeriod.MORNING }],
              },
              {
                id: 'pt-rested',
                fullName: 'Bình (Nghỉ Tối Hôm Qua)',
                phone: '0900000002',
                role: Role.PART_TIME,
                maxHoursPerWeek: 24,
                isPrimary: true,
                availabilities: [{ workDate: date, period: ShiftPeriod.MORNING }],
              },
            ],
          },
        ],
        externalAssignments: [
          { userId: 'pt-clopen', workDate: prevDate, period: ShiftPeriod.EVENING },
        ],
        publishedAssignments: [],
      });

      expect(clopenResult.draftAssignments[0].userId).toBe('pt-rested');

      // 2. Kiểm tra Split Shift: ca EVENING chọn giữa người đang làm MORNING (ca gãy) vs người đang làm AFTERNOON (ca liền kề)
      const splitResult = engine.generate({
        startDate: date,
        endDate: date,
        stores: [
          {
            id: 'store-1',
            name: 'Mixue 1',
            staffPerShift: 1,
            shiftRequirements: [
              { dayOfWeek: 1, period: ShiftPeriod.MORNING, requiredStaff: 1 },
              { dayOfWeek: 1, period: ShiftPeriod.AFTERNOON, requiredStaff: 1 },
              { dayOfWeek: 1, period: ShiftPeriod.EVENING, requiredStaff: 1 },
            ],
            staff: [
              {
                id: 'pt-morning',
                fullName: 'An',
                phone: '0900000001',
                role: Role.PART_TIME,
                maxHoursPerWeek: 24,
                isPrimary: true,
                availabilities: [{ workDate: date, period: ShiftPeriod.EVENING }],
              },
              {
                id: 'pt-afternoon',
                fullName: 'Bình',
                phone: '0900000002',
                role: Role.PART_TIME,
                maxHoursPerWeek: 24,
                isPrimary: true,
                availabilities: [{ workDate: date, period: ShiftPeriod.EVENING }],
              },
            ],
          },
        ],
        externalAssignments: [],
        publishedAssignments: [
          {
            storeId: 'store-1',
            userId: 'pt-morning',
            userRole: Role.PART_TIME,
            workDate: date,
            period: ShiftPeriod.MORNING,
          },
          {
            storeId: 'store-1',
            userId: 'pt-afternoon',
            userRole: Role.PART_TIME,
            workDate: date,
            period: ShiftPeriod.AFTERNOON,
          },
        ],
      });

      expect(splitResult.draftAssignments[0]).toMatchObject({
        period: ShiftPeriod.EVENING,
        userId: 'pt-afternoon',
      });
    });

    it('guarantees at least 1 full day off per 7-day week and staggers days off across Shift Leaders', () => {
      const startDate = d('2026-12-07'); // Thứ 2
      const endDate = d('2026-12-13'); // Chủ nhật

      const result = engine.generate({
        startDate,
        endDate,
        stores: [
          {
            id: 'store-1',
            name: 'Mixue Cơ sở 1',
            staffPerShift: 1,
            shiftRequirements: [],
            staff: [
              {
                id: 'leader-1',
                fullName: 'Trưởng Ca 1',
                phone: '0900000001',
                role: Role.SHIFT_LEADER,
                maxHoursPerWeek: 48,
                isPrimary: true,
                availabilities: [],
              },
              {
                id: 'leader-2',
                fullName: 'Trưởng Ca 2',
                phone: '0900000002',
                role: Role.SHIFT_LEADER,
                maxHoursPerWeek: 48,
                isPrimary: true,
                availabilities: [],
              },
            ],
          },
        ],
        externalAssignments: [],
        publishedAssignments: [],
      });

      const leader1Days = new Set(
        result.draftAssignments
          .filter((a) => a.userId === 'leader-1')
          .map((a) => formatIsoDate(a.workDate)),
      );
      const leader2Days = new Set(
        result.draftAssignments
          .filter((a) => a.userId === 'leader-2')
          .map((a) => formatIsoDate(a.workDate)),
      );

      // Mỗi Trưởng ca làm tối đa 6/7 ngày (luôn có >= 1 ngày off trọn vẹn)
      expect(leader1Days.size).toBeLessThanOrEqual(6);
      expect(leader2Days.size).toBeLessThanOrEqual(6);

      // Ngày Chủ nhật (2026-12-13) không bị bỏ rơi mất sạch Trưởng ca (vì ngày off được lệch nhau vào ngày thường)
      const sundayAssignments = result.draftAssignments.filter(
        (a) => formatIsoDate(a.workDate) === '2026-12-13',
      );
      expect(sundayAssignments.length).toBe(3);
    });

    it('respects explicit daysOff for Shift Leaders', () => {
      const date = d('2026-12-07');
      const result = engine.generate({
        startDate: date,
        endDate: date,
        stores: [
          {
            id: 'store-1',
            name: 'Mixue Cơ sở 1',
            staffPerShift: 1,
            shiftRequirements: [],
            staff: [
              {
                id: 'leader-off',
                fullName: 'Trưởng Ca Nghỉ Phép',
                phone: '0900000001',
                role: Role.SHIFT_LEADER,
                maxHoursPerWeek: 48,
                isPrimary: true,
                availabilities: [],
                daysOff: ['2026-12-07'],
              },
            ],
          },
        ],
        externalAssignments: [],
        publishedAssignments: [],
      });

      expect(result.draftAssignments).toHaveLength(0);
      expect(result.shortages).toHaveLength(3);
    });
  });
});
