import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role, ScheduleStatus, ShiftPeriod } from '@prisma/client';

export class ScheduleUserDto {
  @ApiProperty({ example: '4800e1cc-5536-40aa-9e94-4be014119c27' })
  id!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName!: string;

  @ApiProperty({ example: '0912345678' })
  phone!: string;

  @ApiProperty({ enum: Role, example: Role.PART_TIME })
  role!: Role;

  @ApiProperty({ example: 24 })
  maxHoursPerWeek!: number;
}

export class ScheduleStoreDto {
  @ApiProperty({ example: '57da0e88-a330-44fe-ada9-64b35d6b401b' })
  id!: string;

  @ApiProperty({ example: 'Mixue Cơ sở 1 - Lê Duẩn' })
  name!: string;
}

export class ScheduleItemResponseDto {
  @ApiProperty({ example: '9b1deb4d-3b7d-4bad-9bdd-2b0d7b3dcb6d' })
  id!: string;

  @ApiProperty({ example: '57da0e88-a330-44fe-ada9-64b35d6b401b' })
  storeId!: string;

  @ApiProperty({ example: '4800e1cc-5536-40aa-9e94-4be014119c27' })
  userId!: string;

  @ApiProperty({ example: '2026-12-07', description: 'Ngày làm việc (YYYY-MM-DD)' })
  workDate!: string;

  @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
  period!: ShiftPeriod;

  @ApiProperty({ enum: ScheduleStatus, example: ScheduleStatus.DRAFT })
  status!: ScheduleStatus;

  @ApiProperty({ type: ScheduleUserDto })
  user!: ScheduleUserDto;

  @ApiProperty({ type: ScheduleStoreDto })
  store!: ScheduleStoreDto;
}

export class StaffHoursSummaryDto {
  @ApiProperty({ example: '4800e1cc-5536-40aa-9e94-4be014119c27' })
  userId!: string;

  @ApiProperty({ example: 'Nguyễn Văn A' })
  fullName!: string;

  @ApiProperty({ enum: Role, example: Role.PART_TIME })
  role!: Role;

  @ApiProperty({ example: 5, description: 'Số ca đã xếp trong tuần' })
  assignedShifts!: number;

  @ApiProperty({ example: 20, description: 'Tổng số giờ đã xếp (số ca x 4h)' })
  assignedHours!: number;

  @ApiProperty({ example: 24 })
  maxHoursPerWeek!: number;

  @ApiProperty({ example: false, description: 'true nếu assignedHours > maxHoursPerWeek' })
  isOvertime!: boolean;
}

export class WeeklySchedulesResponseDto {
  @ApiProperty({ type: [ScheduleItemResponseDto] })
  items!: ScheduleItemResponseDto[];

  @ApiProperty({ type: [StaffHoursSummaryDto] })
  staffHours!: StaffHoursSummaryDto[];
}

export class PublishSchedulesResponseDto {
  @ApiProperty({ example: 18, description: 'Số ca làm việc đã chuyển sang PUBLISHED' })
  publishedCount!: number;
}

export class ScheduleShortageDto {
  @ApiProperty({ example: '57da0e88-a330-44fe-ada9-64b35d6b401b' })
  storeId!: string;

  @ApiProperty({ example: 'Mixue Cơ sở 1 - Lê Duẩn' })
  storeName!: string;

  @ApiProperty({ example: '2026-12-07' })
  workDate!: string;

  @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.EVENING })
  period!: ShiftPeriod;

  @ApiProperty({ example: 3 })
  requiredStaff!: number;

  @ApiProperty({ example: 2 })
  assignedCount!: number;

  @ApiProperty({ example: 1 })
  missingCount!: number;

  @ApiPropertyOptional({ example: 'Không đủ nhân viên đăng ký rảnh cho ca này' })
  reason?: string;
}

export class AutoGenerateSchedulesResponseDto {
  @ApiProperty({ type: [ScheduleItemResponseDto] })
  items!: ScheduleItemResponseDto[];

  @ApiProperty({ type: [ScheduleShortageDto] })
  shortages!: ScheduleShortageDto[];
}
