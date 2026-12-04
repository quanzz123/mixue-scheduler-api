import { ApiProperty } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class StoreStaffResponseDto {
    @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
    userId!: string;

    @ApiProperty({ example: 'Nguyễn Văn An' })
    fullName!: string;

    @ApiProperty({ example: '0353678923' })
    phone!: string;

    @ApiProperty({ enum: Role, example: Role.PART_TIME })
    role!: Role;

    @ApiProperty({ example: 24 })
    maxHoursPerWeek!: number;

    @ApiProperty({ example: true })
    isActive!: boolean;

    @ApiProperty({ example: true })
    isPrimary!: boolean;
}