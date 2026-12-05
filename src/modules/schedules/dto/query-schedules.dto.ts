import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { ScheduleStatus } from '@prisma/client';
import { IsDateString, IsEnum, IsOptional, IsUUID } from 'class-validator';

export class QueryMySchedulesDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;
}

export class QuerySchedulesDto extends QueryMySchedulesDto {
  @ApiPropertyOptional({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'Lọc theo ID cửa hàng (bỏ trống = tất cả cửa hàng)',
  })
  @IsOptional()
  @IsUUID('4')
  storeId?: string;

  @ApiPropertyOptional({
    enum: ScheduleStatus,
    example: ScheduleStatus.DRAFT,
    description: 'Lọc theo trạng thái lịch (DRAFT hoặc PUBLISHED)',
  })
  @IsOptional()
  @IsEnum(ScheduleStatus)
  status?: ScheduleStatus;
}
