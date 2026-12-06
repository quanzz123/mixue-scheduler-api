import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsString,
  IsUUID,
  Matches,
  ValidateIf,
} from 'class-validator';

const YYYY_MM_DD_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export class AutoGenerateSchedulesDto {
  @ApiProperty({
    example: '57da0e88-a330-44fe-ada9-64b35d6b401b',
    description: 'ID cửa hàng cần xếp lịch tự động',
  })
  @IsUUID('4')
  storeId!: string;

  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'startDate phải có định dạng YYYY-MM-DD' })
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'endDate phải có định dạng YYYY-MM-DD' })
  endDate!: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description:
      'Cho phép vượt maxHoursPerWeek như ràng buộc mềm khi không còn nhân sự trong định mức tuần',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  allowOvertime?: boolean;
}

export class AutoGenerateBulkSchedulesDto {
  @ApiPropertyOptional({
    type: [String],
    example: ['57da0e88-a330-44fe-ada9-64b35d6b401b'],
    description: 'Danh sách ID cửa hàng cần xếp tự động (bỏ trống = xếp toàn bộ cửa hàng)',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @IsUUID('4', { each: true })
  storeIds?: string[];

  @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'startDate phải có định dạng YYYY-MM-DD' })
  startDate!: string;

  @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
  @IsString()
  @Matches(YYYY_MM_DD_REGEX, { message: 'endDate phải có định dạng YYYY-MM-DD' })
  endDate!: string;

  @ApiPropertyOptional({
    example: true,
    default: true,
    description:
      'Cho phép vượt maxHoursPerWeek như ràng buộc mềm khi không còn nhân sự trong định mức tuần',
  })
  @ValidateIf((_, value) => value !== undefined)
  @IsBoolean()
  allowOvertime?: boolean;
}
