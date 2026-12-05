import { ApiProperty, ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { IsDateString, IsOptional, IsString, IsUUID } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto';

export class AvailabilitiesFilterDto {
  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsDateString()
  endDate!: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Lọc theo ID cơ sở (bỏ trống = tất cả cơ sở)',
  })
  @IsOptional()
  @IsUUID('4')
  storeId?: string;

  @ApiPropertyOptional({
    example: 'Nguyễn',
    description: 'Tìm theo tên hoặc SĐT nhân viên',
  })
  @IsOptional()
  @IsString()
  search?: string;
}

export class QueryAvailabilitiesDto extends IntersectionType(
  AvailabilitiesFilterDto,
  PaginationQueryDto,
) {}
