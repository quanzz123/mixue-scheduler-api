import { ApiProperty } from '@nestjs/swagger';
import { ShiftPeriod } from '@prisma/client';
import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
    ArrayMinSize,
    IsArray,
    IsDateString,
    IsEnum,
    IsUUID,
    ValidateNested,
} from 'class-validator';

export class AvailabilitySlotDto {
    @ApiProperty({ example: '2026-12-07', description: 'Ngày làm việc (YYYY-MM-DD)' })
    @IsDateString()
    workDate!: string;

    @ApiProperty({ enum: ShiftPeriod, example: ShiftPeriod.MORNING })
    @IsEnum(ShiftPeriod)
    period!: ShiftPeriod;
}

export class UserAvailabilityItemDto {
    @ApiProperty({ example: 'uuid-nhan-vien', description: 'ID nhân viên Part-time' })
    @IsUUID('4')
    userId!: string;

    @ApiProperty({
        type: [AvailabilitySlotDto],
        description: 'Danh sách ca rảnh của nhân viên trong tuần (truyền [] để xóa hết lịch tuần đó)',
    })
    @IsArray()
    @ArrayMaxSize(21) // Tối đa 7 ngày x 3 ca/ngày
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots!: AvailabilitySlotDto[];
}

export class SyncAvailabilitiesDto {
    @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
    @IsDateString()
    startDate!: string;

    @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
    @IsDateString()
    endDate!: string;

    @ApiProperty({
        type: [UserAvailabilityItemDto],
        description: 'Danh sách nhân viên và lịch rảnh tương ứng cần đồng bộ',
    })
    @IsArray()
    @ArrayMinSize(1)
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => UserAvailabilityItemDto)
    items!: UserAvailabilityItemDto[];
}