import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';

export class UserStoreInfoDto {
    @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
    storeId!: string;

    @ApiProperty({ example: 'Mixue Cơ sở 1 - Lê Duẩn' })
    storeName!: string;

    @ApiProperty({ example: true })
    isPrimary!: boolean;
}

export class UserResponseDto {
    @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
    id!: string;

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

    @ApiPropertyOptional({ type: [UserStoreInfoDto] })
    stores?: UserStoreInfoDto[];

    @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
    createdAt!: Date;

    @ApiProperty({ example: '2026-12-03T10:00:00.000Z' })
    updatedAt!: Date;
}