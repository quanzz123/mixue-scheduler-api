import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class CreateStoreDto {
  @ApiProperty({
    example: 'Mixue Cơ sở 1 - Lê Duẩn',
    description: 'Tên cửa hàng',
    maxLength: 150,
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(150)
  name!: string;

  @ApiProperty({
    example: '123 Lê Duẩn, Hoàn Kiếm, Hà Nội',
    description: 'Địa chỉ cửa hàng',
    maxLength: 255,
  })
  @Transform(trim)
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  address!: string;

  @ApiPropertyOptional({
    type: Number,
    example: 2,
    default: 2,
    minimum: 1,
    maximum: 20,
    description: 'Số nhân sự cần cho mỗi ca tại cửa hàng (1 Trưởng ca + Part-time)',
  })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(20)
  staffPerShift?: number;
}
