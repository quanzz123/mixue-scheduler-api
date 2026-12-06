import { Role, ShiftPeriod } from '@prisma/client';

export interface SchedulerAvailability {
  workDate: Date;
  period: ShiftPeriod;
}

export interface SchedulerStaffMember {
  id: string;
  fullName: string;
  phone: string;
  role: Role;
  maxHoursPerWeek: number;
  isPrimary: boolean;
  availabilities: SchedulerAvailability[];
  /** Danh sách ngày nghỉ tường minh (YYYY-MM-DD hoặc Date), hỗ trợ ngày phép/off của Trưởng ca */
  daysOff?: Array<Date | string>;
}

export interface SchedulerShiftRequirement {
  dayOfWeek: number;
  period: ShiftPeriod;
  requiredStaff: number;
}

export interface SchedulerStoreInput {
  id: string;
  name: string;
  staffPerShift: number;
  shiftRequirements: SchedulerShiftRequirement[];
  staff: SchedulerStaffMember[];
}

export interface SchedulerExternalAssignment {
  userId: string;
  workDate: Date;
  period: ShiftPeriod;
}

export interface SchedulerPublishedAssignment {
  storeId: string;
  userId: string;
  userRole: Role;
  workDate: Date;
  period: ShiftPeriod;
}

export interface SchedulerEngineOptions {
  /**
   * Cho phép vượt maxHoursPerWeek như ràng buộc mềm (soft-constraint overtime)
   * chỉ khi không còn ứng viên nào còn trong định mức tuần. Mặc định: true.
   */
  allowOvertime?: boolean;
}

export interface SchedulerEngineInput {
  startDate: Date;
  endDate: Date;
  stores: SchedulerStoreInput[];
  externalAssignments: SchedulerExternalAssignment[];
  publishedAssignments: SchedulerPublishedAssignment[];
  options?: SchedulerEngineOptions;
}

export interface SchedulerDraftAssignment {
  storeId: string;
  userId: string;
  workDate: Date;
  period: ShiftPeriod;
}

export interface SchedulerShortage {
  storeId: string;
  storeName: string;
  workDate: string;
  period: ShiftPeriod;
  requiredStaff: number;
  assignedCount: number;
  missingCount: number;
  reason?: string;
}

export interface SchedulerEngineResult {
  draftAssignments: SchedulerDraftAssignment[];
  shortages: SchedulerShortage[];
}
