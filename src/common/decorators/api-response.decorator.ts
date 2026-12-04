// Dùng cho phần tài liệu Swagger UI (/docs) để hiển thị khung Example Value / Schema trả về, không ảnh hưởng dữ liệu runtime.
import { applyDecorators, type Type } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import { PaginationMetaDto } from '../dto';

interface ApiSuccessResponseOptions {
  /** HTTP status code (mặc định 200, dùng 201 cho API tạo mới) */
  status?: number;
  /** true nếu dữ liệu trả về trong `data` là mảng */
  isArray?: boolean;
  /** Mô tả ngắn cho response trên Swagger */
  description?: string;
}

/**
 * Custom Swagger decorator giúp hiển thị response theo đúng format
 * `{ success: true, data: ... }` do TransformInterceptor bọc lại.
 */
export function ApiSuccessResponse<TModel extends Type<unknown>>(
  model: TModel,
  options: ApiSuccessResponseOptions = {},
) {
  const { status = 200, isArray = false, description } = options;

  return applyDecorators(
    // Đăng ký model DTO vào Swagger schemas để $ref bên dưới tham chiếu được
    ApiExtraModels(model),
    ApiResponse({
      status,
      description,
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: isArray
            ? { type: 'array', items: { $ref: getSchemaPath(model) } }
            : { $ref: getSchemaPath(model) },
        },
        required: ['success', 'data'],
      },
    }),
  );
}


export function ApiPaginatedResponse<TModel extends Type<unknown>>(
  model: TModel,
  description?: string,
) {
  return applyDecorators(
    ApiExtraModels(model, PaginationMetaDto),
    ApiResponse({
      status: 200,
      description,
      schema: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: true },
          data: {
            type: 'object',
            properties: {
              items: { type: 'array', items: { $ref: getSchemaPath(model) } },
              meta: { $ref: getSchemaPath(PaginationMetaDto) },
            },
            required: ['items', 'meta'],
          },
        },
        required: ['success', 'data'],
      },
    }),
  );
}