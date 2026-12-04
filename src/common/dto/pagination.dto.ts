import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class PaginationQueryDto {
    @ApiPropertyOptional({ type: Number, example: 20, default: 20, minimum: 1, maximum: 100 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(1)
    @Max(100)
    limit: number = 20;

    @ApiPropertyOptional({ type: Number, example: 0, default: 0, minimum: 0 })
    @IsOptional()
    @Type(() => Number)
    @IsInt()
    @Min(0)
    offset: number = 0;
}

export class PaginationMetaDto {
    @ApiProperty({ example: 42 })
    total!: number;

    @ApiProperty({ example: 20 })
    limit!: number;

    @ApiProperty({ example: 0 })
    offset!: number;
}

export interface PaginatedResult<T> {
    items: T[];
    meta: PaginationMetaDto;
}