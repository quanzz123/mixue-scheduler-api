import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsOptional,
  IsUUID,
} from 'class-validator';

export class AutoGenerateSchedulesDto {
  @ApiProperty({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'ID cửa hàng cần xếp lịch tự động',
  })
  @IsUUID('4')
  storeId!: string;

  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;
}

export class AutoGenerateBulkSchedulesDto {
  @ApiPropertyOptional({
    type: [String],
    example: ['57da0e88-a330-44fe-ada9-64b35d6b401b'],
    description: 'Danh sách ID cửa hàng cần xếp tự động (bỏ trống = xếp toàn bộ cửa hàng)',
  })
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  storeIds?: string[];

  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;
}
