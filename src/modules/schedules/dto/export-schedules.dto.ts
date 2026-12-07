import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScheduleStatus } from '@prisma/client';
import { IsEnum, IsString, IsUUID, Matches, ValidateIf } from 'class-validator';

const YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class ExportSchedulesQueryDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'startDate phải có định dạng YYYY-MM-DD' })
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'endDate phải có định dạng YYYY-MM-DD' })
  endDate!: string;

  @ApiPropertyOptional({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'Lọc theo ID cửa hàng (bỏ trống = xuất tất cả cửa hàng)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsUUID('4')
  storeId?: string;

  @ApiPropertyOptional({
    enum: ScheduleStatus,
    example: ScheduleStatus.PUBLISHED,
    description: 'Lọc theo trạng thái lịch (bỏ trống = xuất cả DRAFT và PUBLISHED)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;
}

export class ExportAllSchedulesQueryDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'startDate phải có định dạng YYYY-MM-DD' })
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'endDate phải có định dạng YYYY-MM-DD' })
  endDate!: string;

  @ApiPropertyOptional({
    enum: ScheduleStatus,
    example: ScheduleStatus.PUBLISHED,
    description: 'Lọc theo trạng thái lịch (bỏ trống = xuất cả DRAFT và PUBLISHED)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;
}
