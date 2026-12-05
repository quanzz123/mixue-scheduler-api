import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { UserAvailabilityItemDto } from './sync-availabilities.dto';

export class ImportAvailabilityErrorDto {
  @ApiProperty({ example: 5, description: 'Số dòng bị lỗi trong file Excel' })
  row!: number;

  @ApiPropertyOptional({ example: 'Phạm Minh D' })
  fullName?: string;

  @ApiPropertyOptional({ example: 'Thứ 4 (09/12)' })
  column?: string;

  @ApiProperty({ example: "Ký tự 'X' không hợp lệ (chỉ nhận S, C, T)" })
  message!: string;
}

export class ImportAvailabilitiesPreviewResponseDto {
  @ApiProperty({ example: 7, description: 'Số nhân viên đọc thành công' })
  validCount!: number;

  @ApiProperty({ example: 1, description: 'Số lỗi phát hiện trong file' })
  errorCount!: number;

  @ApiProperty({ type: [ImportAvailabilityErrorDto] })
  errors!: ImportAvailabilityErrorDto[];

  @ApiProperty({
    type: [UserAvailabilityItemDto],
    description: 'Dữ liệu hợp lệ để gửi thẳng lên PUT /availabilities/bulk-sync',
  })
  items!: UserAvailabilityItemDto[];
}
