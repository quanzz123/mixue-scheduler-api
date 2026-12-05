import { ApiProperty } from '@nestjs/swagger';
import { Role, ShiftPeriod } from '@prisma/client';

export class AvailabilityUserStoreDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id!: string;

  @ApiProperty({ example: 'Mixue Cơ sở 1 - Lê Duẩn' })
  name!: string;

  @ApiProperty({ example: true })
  isPrimary!: boolean;
}

export class AvailabilityUserDto {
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

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ type: [AvailabilityUserStoreDto] })
  stores!: AvailabilityUserStoreDto[];
}

export class AvailabilitySlotResponseDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày làm việc (YYYY-MM-DD)' })
  workDate!: string;

  @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
  period!: ShiftPeriod;
}

export class UserAvailabilityResponseDto {
  @ApiProperty({ type: AvailabilityUserDto })
  user!: AvailabilityUserDto;

  @ApiProperty({ type: [AvailabilitySlotResponseDto] })
  slots!: AvailabilitySlotResponseDto[];
}
