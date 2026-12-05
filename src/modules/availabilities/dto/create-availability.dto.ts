import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsDateString, ValidateNested } from 'class-validator';
import { AvailabilitySlotDto } from './sync-availabilities.dto';

export class CreateAvailabilityDto {
    @ApiProperty({ example: '2026-12-07', description: 'Ngày bắt đầu tuần (YYYY-MM-DD)' })
    @IsDateString()
    startDate!: string;

    @ApiProperty({ example: '2026-12-13', description: 'Ngày kết thúc tuần (YYYY-MM-DD)' })
    @IsDateString()
    endDate!: string;

    @ApiProperty({
        type: [AvailabilitySlotDto],
        description: 'Danh sách các buổi rảnh trong tuần (truyền [] để hủy toàn bộ lịch tuần đó)',
    })
    @IsArray()
    @ArrayMaxSize(21) // Tối đa 7 ngày x 3 ca/ngày
    @ValidateNested({ each: true })
    @Type(() => AvailabilitySlotDto)
    slots!: AvailabilitySlotDto[];
}
