import { ApiProperty } from '@nestjs/swagger';

export class StoreResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id!: string;

  @ApiProperty({ example: 'Mixue Cơ sở 1 - Lê Duẩn' })
  name!: string;

  @ApiProperty({ example: '123 Lê Duẩn, Hoàn Kiếm, Hà Nội' })
  address!: string;

  @ApiProperty({
    example: 2,
    description: 'Số nhân sự cần cho mỗi ca tại cửa hàng',
  })
  staffPerShift!: number;

  @ApiProperty({
    example: 5,
    description: 'Số nhân viên được phân công vào cửa hàng',
  })
  staffCount!: number;

  @ApiProperty({ example: '2026-12-04T10:00:00.000Z' })
  createdAt!: Date;

  @ApiProperty({ example: '2026-12-04T10:00:00.000Z' })
  updatedAt!: Date;
}
