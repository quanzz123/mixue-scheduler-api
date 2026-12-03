# Kiến trúc hệ thống & Cấu trúc thư mục

Dự án được xây dựng bằng **NestJS 12**, **Prisma ORM 6**, và **PostgreSQL 16** (chạy qua Docker ở cổng `5433`).

---

## 1. Cấu trúc thư mục `src/`

```text
src/
├── common/                 # Thành phần dùng chung giữa các module nghiệp vụ
│   ├── decorators/         # @Roles(), @CurrentUser(), index.ts
│   └── guards/             # JwtAuthGuard, RolesGuard, index.ts
├── config/                 # Cấu hình tập trung & kiểm tra biến môi trường
│   ├── app.config.ts       # Cấu hình app (nodeEnv, port)
│   ├── jwt.config.ts       # Cấu hình JWT (secret, expiresIn)
│   ├── env.validation.ts   # Validate .env bằng class-validator khi khởi động
│   └── index.ts            # Barrel export configurations & validate
├── core/                   # Hạ tầng lõi dùng toàn hệ thống
│   ├── prisma/             # PrismaModule (@Global) & PrismaService
│   └── health/             # HealthModule & HealthController (GET /api/health)
├── modules/                # Các module nghiệp vụ
│   └── auth/               # Đăng nhập, JWT strategy, DTO
├── app.controller.ts
├── app.module.ts           # Module gốc nạp ConfigModule, PrismaModule, HealthModule, AuthModule
├── app.service.ts
└── main.ts                 # Điểm khởi chạy: prefix /api, CORS, ValidationPipe, port
```

---

## 2. Vai trò từng lớp (Layer)

### `config/` — Quản lý cấu hình
- **`app.config.ts` & `jwt.config.ts`:** Dùng `registerAs(...)` của `@nestjs/config` để gom nhóm biến môi trường theo namespace (`app.*`, `jwt.*`) và hỗ trợ gợi ý kiểu dữ liệu (`ConfigType`).
- **`env.validation.ts`:** Dùng `plainToInstance` + `validateSync` (`class-validator`) kiểm tra các biến bắt buộc (`DATABASE_URL`, `JWT_SECRET`) và kiểu dữ liệu (`PORT`, `NODE_ENV`, `JWT_EXPIRES_IN`) ngay khi server khởi động. Nếu thiếu biến bắt buộc, ứng dụng sẽ dừng ngay lập tức thay vì lỗi âm thầm khi chạy.

### `core/` — Hạ tầng lõi
- **`prisma/`:** `PrismaModule` được đánh dấu `@Global()` nên `PrismaService` có thể được inject ở mọi module mà không cần import lại. `PrismaService` kế thừa `PrismaClient` và kết nối/ngắt kết nối tự động qua `OnModuleInit` / `OnModuleDestroy`.
- **`health/`:** Cung cấp endpoint `GET /api/health`, chạy truy vấn `SELECT 1` qua `PrismaService` để kiểm tra cả ứng dụng và kết nối PostgreSQL (`200 OK` nếu bình thường, `503 Service Unavailable` nếu mất kết nối DB).

### `common/` — Dùng chung toàn hệ thống
- **`decorators/`:**
  - `@Roles(...roles)`: Gắn metadata danh sách `Role` được phép truy cập vào route hoặc controller.
  - `@CurrentUser()`: Param decorator trích xuất `request.user` vào handler của controller.
- **`guards/`:**
  - `JwtAuthGuard`: Kế thừa `AuthGuard('jwt')`, kích hoạt `JwtStrategy` để xác thực Bearer Token.
  - `RolesGuard`: Đọc metadata từ `@Roles()` và đối chiếu với `request.user.role`.

### `modules/` — Nghiệp vụ
Chứa từng domain độc lập của hệ thống xếp lịch Mixue (`auth`, và các module tiếp theo như `stores`, `users`, `shift-templates`, `availabilities`, `schedules`).

---

## 3. Luồng khởi động & xử lý Request

### Khởi động (`main.ts`)
1. Khởi tạo `AppModule` (nạp `ConfigModule` + validate `.env`, kết nối `PrismaService`).
2. Đặt global prefix `/api` cho toàn bộ endpoint.
3. Bật CORS (`app.enableCors()`) để FE gọi được API.
4. Bật `ValidationPipe` toàn cục với:
   - `whitelist: true` — tự động loại bỏ các field không khai báo trong DTO.
   - `forbidNonWhitelisted: true` — báo lỗi `400` nếu client gửi thừa field lạ.
   - `transform: true` — tự động ép kiểu dữ liệu theo DTO.
5. Lắng nghe tại cổng lấy từ `ConfigService` (`app.port`, mặc định `3000`).

### Luồng xác thực JWT trên một API được bảo vệ
```text
Client gửi header: Authorization: Bearer <accessToken>
  │
  ▼
JwtAuthGuard
  │ gọi Passport strategy 'jwt'
  ▼
JwtStrategy
  ├─ Kiểm tra chữ ký & hạn token bằng jwtConfig.secret
  ├─ Giải mã payload ({ sub, phone, role })
  ├─ Truy vấn Prisma: user.findUnique({ where: { id: payload.sub } })
  └─ Gắn thông tin user (không gồm password) vào request.user
  │
  ▼
RolesGuard (nếu route có @Roles(...))
  └─ Kiểm tra request.user.role có nằm trong danh sách cho phép không
  │
  ▼
Controller
  └─ Nhận thông tin người dùng qua @CurrentUser()
```
