import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class ResetPasswordDto {
    @ApiProperty({ example: 'NewPass@123', minLength: 8, description: 'Mật khẩu mới' })
    @IsString()
    @MinLength(8)
    newPassword!: string;
}