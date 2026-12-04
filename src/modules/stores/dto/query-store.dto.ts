import { ApiPropertyOptional, IntersectionType } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import { IsOptional, IsString } from "class-validator";
import { PaginationQueryDto } from "../../../common/dto";

class FilterQueryDto {

    @ApiPropertyOptional({ description: 'Tìm theo tên của hàng' })
    @IsOptional()
    @Transform(({ value }: { value: unknown }) =>
        typeof value === 'string' ? value.trim() : value,
    )
    @IsString()
    search!: string
}


export class QueryStoreDto extends IntersectionType(
    FilterQueryDto,
    PaginationQueryDto,
) { }
