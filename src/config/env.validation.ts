import { plainToInstance } from 'class-transformer';
import {
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsString,
    Max,
    Min,
    validateSync,
} from 'class-validator';
//(kiểm tra biến môi trường ngay khi khởi động
//  — thiếu DATABASE_URL hoặc JWT_SECRET sẽ báo lỗi ngay)
class EnvironmentVariables {
    @IsOptional()
    @IsString()
    NODE_ENV?: string;

    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(65535)
    PORT?: number;

    @IsString()
    @IsNotEmpty()
    DATABASE_URL!: string;

    @IsString()
    @IsNotEmpty()
    JWT_SECRET!: string;

    @IsOptional()
    @IsString()
    JWT_EXPIRES_IN?: string;

    @IsOptional()
    @IsString()
    CORS_ORIGINS?: string;
}

export function validate(config: Record<string, unknown>) {
    const validatedConfig = plainToInstance(EnvironmentVariables, config, {
        enableImplicitConversion: true,
    });

    const errors = validateSync(validatedConfig, {
        skipMissingProperties: false,
    });

    if (errors.length > 0) {
        throw new Error(errors.toString());
    }

    return validatedConfig;
}