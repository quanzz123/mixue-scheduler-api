import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsOptional, IsUUID, ValidateNested } from 'class-validator';

export class AssignStaffDto {
    @ApiProperty({
        example: '550e8400-e29b-41d4-a716-446655440000',
        description: 'ID của nhân viên cần gán vào cửa hàng',
    })
    @IsUUID()
    userId!: string;

    @ApiPropertyOptional({
        example: true,
        default: false,
        description: 'true = Cửa hàng chính của nhân viên, false = Cửa hàng hỗ trợ',
    })
    @IsOptional()
    @IsBoolean()
    isPrimary?: boolean;
}

export class AssignStaffBulkDto {
    @ApiProperty({
        type: [AssignStaffDto],
        description: 'Danh sách nhân viên cần gán vào cửa hàng',
    })
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(50)
    @ValidateNested({ each: true })
    @Type(() => AssignStaffDto)
    items!: AssignStaffDto[];
}