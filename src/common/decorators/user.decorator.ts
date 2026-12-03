//lấy thông tin user đã đăng nhập từ request.user
import { createParamDecorator, ExecutionContext } from '@nestjs/common';

export interface RequestUser {
    id: string;
    phone: string;
    role: string;
    homeStoreId: string | null;
}

export const CurrentUser = createParamDecorator(
    (_data: unknown, ctx: ExecutionContext): RequestUser => {
        const request = ctx.switchToHttp().getRequest<{ user: RequestUser }>();
        return request.user;
    },
);