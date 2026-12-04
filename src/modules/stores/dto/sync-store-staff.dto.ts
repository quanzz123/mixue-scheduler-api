import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, ValidateNested } from 'class-validator';
import { AssignStaffDto } from './assign-staff.dto';

export class SyncStoreStaffDto {
    @ApiProperty({
        type: [AssignStaffDto],
        description: 'Danh sách nhân viên mới của cửa hàng (truyền [] để gỡ toàn bộ)',
    })
    @IsArray()
    @ArrayMaxSize(100)
    @ValidateNested({ each: true })
    @Type(() => AssignStaffDto)
    items!: AssignStaffDto[];
}