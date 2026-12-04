import { ApiPropertyOptional, IntersectionType } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Transform } from 'class-transformer';
import { IsBoolean, IsEnum, IsOptional, IsString } from 'class-validator';
import { PaginationQueryDto } from '../../../common/dto';

const toBoolean = ({ value }: { value: unknown }) =>
    value === 'true' ? true : value === 'false' ? false : value;

class FilterStoreStaffDto {
    @ApiPropertyOptional({ description: 'Tìm theo tên hoặc số điện thoại nhân viên' })
    @IsOptional()
    @Transform(({ value }: { value: unknown }) =>
        typeof value === 'string' ? value.trim() || undefined : value,
    )
    @IsString()
    search?: string;

    @ApiPropertyOptional({ enum: Role, description: 'Lọc theo vai trò' })
    @IsOptional()
    @IsEnum(Role)
    role?: Role;

    @ApiPropertyOptional({ description: 'Lọc theo trạng thái hoạt động của nhân viên' })
    @IsOptional()
    @Transform(toBoolean)
    @IsBoolean()
    isActive?: boolean;

    @ApiPropertyOptional({ description: 'Lọc theo loại cửa hàng (true = quán chính, false = hỗ trợ)' })
    @IsOptional()
    @Transform(toBoolean)
    @IsBoolean()
    isPrimary?: boolean;
}

export class QueryStoreStaffDto extends IntersectionType(
    FilterStoreStaffDto,
    PaginationQueryDto,
) { }