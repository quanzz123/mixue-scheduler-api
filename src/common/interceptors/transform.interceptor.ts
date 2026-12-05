// tự dộng bọc dữ liệu tra về của mọi controller theo dạng {success: true, data: ...}
import {
    CallHandler,
    ExecutionContext,
    Injectable,
    NestInterceptor,
    StreamableFile,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

export interface ApiResponse<T> {
    success: boolean;
    data: T;
}

@Injectable()
export class TransformInterceptor<T>
    implements NestInterceptor<T, ApiResponse<T> | T> {
    intercept(
        _context: ExecutionContext,
        next: CallHandler<T>,
    ): Observable<ApiResponse<T> | T> {
        return next.handle().pipe(
            map((data) => {
                if (data instanceof StreamableFile) {
                    return data;
                }
                return {
                    success: true,
                    data,
                };
            }),
        );
    }
}