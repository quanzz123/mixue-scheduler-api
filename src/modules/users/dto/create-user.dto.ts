import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { IsBoolean, IsEnum, IsInt, IsNotEmpty, IsOptional, IsString, Max, Min, MinLength } from 'class-validator';


export class CreateUserDto {

    @ApiProperty({ example: 'Nguyen van an', description: 'Tên Nhân viên' })
    @IsString()
    @IsNotEmpty()
    fullName!: string

    @ApiProperty({ example: '0353678923', description: 'Sdt nhân viên' })
    @IsString()
    @IsNotEmpty()
    phone!: string

    @ApiProperty({ example: '12345678', minLength: 8, description: 'mật khẩu' })
    @IsString()
    @MinLength(8)
    password!: string

    @ApiPropertyOptional({ enum: Role })
    @IsOptional()
    @IsEnum(Role)
    role?: Role

    @ApiPropertyOptional({ example: 24, default: 24, minimum: 4, maximum: 168, description: 'Số giờ làm tối đa trong tuần' })
    @IsOptional()
    @IsInt()
    @Min(4)
    @Max(168)
    maxHoursPerWeek?: number

    @ApiPropertyOptional({ example: true, default: true, description: 'Trạng thái hoạt động của nhân viên' })
    @IsOptional()
    @IsBoolean()
    isActive?: boolean
}