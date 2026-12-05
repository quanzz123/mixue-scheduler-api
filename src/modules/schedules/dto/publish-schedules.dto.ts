import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsUUID } from 'class-validator';

export class PublishSchedulesDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'ID cửa hàng cần công bố (bỏ trống = công bố toàn bộ cửa hàng)',
  })
  @IsOptional()
  @IsUUID('4')
  storeId?: string;
}
