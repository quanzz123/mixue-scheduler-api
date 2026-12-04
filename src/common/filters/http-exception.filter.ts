import {
    ArgumentsHost,
    Catch,
    ExceptionFilter,
    HttpException,
    HttpStatus,
} from '@nestjs/common';
import { Request, Response } from 'express';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
    catch(exception: unknown, host: ArgumentsHost) {
        const ctx = host.switchToHttp();
        const response = ctx.getResponse<Response>();
        const request = ctx.getRequest<Request>();

        const statusCode =
            exception instanceof HttpException
                ? exception.getStatus()
                : HttpStatus.INTERNAL_SERVER_ERROR;

        const exceptionResponse =
            exception instanceof HttpException
                ? exception.getResponse()
                : 'Internal server error';

        let message: string | string[] = 'Internal server error';
        let errors: unknown = undefined;

        if (typeof exceptionResponse === 'string') {
            message = exceptionResponse;
        } else if (typeof exceptionResponse === 'object' && exceptionResponse !== null) {
            const errorResponse = exceptionResponse as Record<string, unknown>;

            if (typeof errorResponse.message === 'string' || Array.isArray(errorResponse.message)) {
                message = errorResponse.message;
            }

            if (errorResponse.errors !== undefined) {
                errors = errorResponse.errors;
            }
        }

        response.status(statusCode).json({
            success: false,
            statusCode,
            message,
            ...(errors !== undefined ? { errors } : {}),
            timestamp: new Date().toISOString(),
            path: request.url,
        });
    }
}

// xử lý lỗi tập trung , chuẩn hóa các response về cùng một dạng
// {
//   "success": false,
//   "statusCode": 400,
//   "message": "Validation failed",
//   "errors": [
//     {
//       "field": "email",
//       "messages": ["email must be an email"]
//     }
//   ],
//   "timestamp": "2026-12-04T03:00:00.000Z",
//   "path": "/api/users"
// }