import { ApiProperty } from '@nestjs/swagger';
import { IsNotEmpty, IsString, MinLength } from 'class-validator';

export class LoginDto {
    @ApiProperty({ example: '0900000001', description: 'Số điện thoại đăng nhập' })
    @IsString()
    @IsNotEmpty()
    phone!: string;

    @ApiProperty({ example: '12345678', minLength: 8 })
    @IsString()
    @MinLength(8)
    password!: string;
}
