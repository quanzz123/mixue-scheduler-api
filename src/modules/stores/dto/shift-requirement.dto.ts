import { ApiProperty } from '@nestjs/swagger';
import { ShiftPeriod } from '@prisma/client';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsEnum, IsInt, Max, Min, ValidateNested } from 'class-validator';

export class ShiftRequirementItemDto {
    @ApiProperty({ example: 1, minimum: 0, maximum: 6, description: '0 = CN, 1 = T2, ..., 6 = T7' })
    @IsInt()
    @Min(0)
    @Max(6)
    dayOfWeek!: number;

    @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
    @IsEnum(ShiftPeriod)
    period!: ShiftPeriod;

    @ApiProperty({ example: 2, minimum: 1, maximum: 20, description: 'Số nhân sự cần cho ca này' })
    @IsInt()
    @Min(1)
    @Max(20)
    requiredStaff!: number;
}

export class SyncShiftRequirementsDto {
    @ApiProperty({
        type: [ShiftRequirementItemDto],
        description: 'Danh sách định mức ca của cửa hàng (truyền [] để reset về mặc định staffPerShift)',
    })
    @IsArray()
    @ArrayMaxSize(21) // Tối đa 7 ngày x 3 ca
    @ValidateNested({ each: true })
    @Type(() => ShiftRequirementItemDto)
    items!: ShiftRequirementItemDto[];
}

export class ShiftRequirementResponseDto {
    @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
    id!: string;

    @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
    storeId!: string;

    @ApiProperty({ example: 1 })
    dayOfWeek!: number;

    @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
    period!: ShiftPeriod;

    @ApiProperty({ example: 2 })
    requiredStaff!: number;
}