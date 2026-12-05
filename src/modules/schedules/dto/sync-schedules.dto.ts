import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ShiftPeriod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsOptional,
  IsUUID,
  ValidateNested,
} from 'class-validator';

export class ScheduleSlotAssignDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày làm việc (YYYY-MM-DD)' })
  @IsDateString()
  workDate!: string;

  @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
  @IsEnum(ShiftPeriod)
  period!: ShiftPeriod;

  @ApiProperty({
    type: [String],
    example: ['4800e1cc-5536-40aa-9e94-4be014119c27'],
    description: 'Danh sách ID nhân viên được xếp vào ca này',
  })
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  userIds!: string[];
}

export class StoreScheduleSyncItemDto {
  @ApiProperty({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'ID cửa hàng cần đồng bộ lịch nháp',
  })
  @IsUUID('4')
  storeId!: string;

  @ApiProperty({
    type: [ScheduleSlotAssignDto],
    description: 'Danh sách các ca và nhân viên được xếp tại cửa hàng này (truyền [] để xóa lịch DRAFT tuần đó)',
  })
  @IsArray()
  @ArrayMaxSize(93) // Tối đa 31 ngày x 3 ca
  @ValidateNested({ each: true })
  @Type(() => ScheduleSlotAssignDto)
  items!: ScheduleSlotAssignDto[];
}

export class SyncSchedulesDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({
    default: false,
    description: 'true = cho phép xếp Part-time dù chưa đăng ký rảnh trong Availability',
  })
  @IsOptional()
  @IsBoolean()
  forceOverride?: boolean = false;

  @ApiProperty({
    type: [StoreScheduleSyncItemDto],
    description: 'Danh sách các cửa hàng và lịch nháp cần đồng bộ cùng lúc',
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => StoreScheduleSyncItemDto)
  stores!: StoreScheduleSyncItemDto[];
}
