# Mixue Scheduler API

Backend API quản lý nhân sự, đăng ký ca làm việc và xếp lịch tự động cho hệ thống cửa hàng Mixue, xây dựng bằng **NestJS**, **Prisma** và **PostgreSQL**.

## Yêu cầu môi trường

- **Node.js** `>= 20.19` hoặc `>= 22.12` (khuyến nghị Node 24, khớp với `Dockerfile`)
- **Yarn**
- **Docker** & **Docker Compose** (để chạy PostgreSQL hoặc deploy container)

## Hướng dẫn chạy dự án (Local Development)

### 1. Cài đặt dependencies

```bash
yarn install
```

### 2. Tạo file biến môi trường `.env`

Copy từ file mẫu `.env.example`:

```bash
cp .env.example .env
```

Mở `.env` và kiểm tra/chỉnh sửa các giá trị quan trọng:

- `DB_PASSWORD` và mật khẩu trong `DATABASE_URL`, `DIRECT_URL` phải **khớp nhau** (ở môi trường local đặt `DIRECT_URL` giống `DATABASE_URL`; khi dùng Neon có connection pooler thì `DIRECT_URL` là chuỗi kết nối trực tiếp không có `-pooler`).
- `JWT_SECRET`: đổi sang chuỗi bí mật bất kỳ (bắt buộc không được để trống).
- `DB_PORT`: mặc định `5432`. Nếu máy đã có PostgreSQL chạy ở cổng này, đổi `DB_PORT` (ví dụ `5433`) và cập nhật cổng tương ứng trong `DATABASE_URL` và `DIRECT_URL`.
- `CORS_ORIGINS`: danh sách origin frontend được phép truy cập (phân tách bằng dấu phẩy nếu có nhiều origin).
- `SEED_*`: thông tin tài khoản mẫu khi chạy seed ở môi trường dev.

### 3. Khởi động PostgreSQL bằng Docker

```bash
docker compose up -d
```

Kiểm tra container database đã sẵn sàng (`healthy`):

```bash
docker compose ps
```

### 4. Sinh Prisma Client, chạy Migration & Seed

```bash
# Sinh Prisma Client
yarn prisma generate

# Áp dụng các migration hiện có vào database
yarn prisma migrate deploy
```

*(Nếu đang phát triển và cần tạo/áp dụng migration mới, dùng `yarn prisma migrate dev`.)*

**(Tuỳ chọn)** Tạo dữ liệu mẫu gồm 1 cửa hàng và 3 tài khoản (`ADMIN`, `SHIFT_LEADER`, `PART_TIME` theo các biến `SEED_*` trong `.env`):

```bash
yarn prisma db seed
```

### 5. Khởi chạy server

```bash
# Chế độ development (tự động reload khi sửa code)
yarn dev
```

Hoặc build và chạy bản production trên máy local:

```bash
yarn build
yarn start:prod
```

### 6. Kiểm tra hoạt động

- **Health check:** `GET http://localhost:3000/api/health`
- **Swagger API Docs:** `http://localhost:3000/docs` *(chỉ bật khi `NODE_ENV !== production`)*

## Chạy bằng Docker (Production)

Dự án có sẵn `Dockerfile` và `docker-compose.prod.yml` (tự động chạy `npx prisma migrate deploy` trước khi khởi động app):

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Xem hướng dẫn đầy đủ tại [docs/deploy-vps.md](./docs/deploy-vps.md).

## Các lệnh thường dùng

| Lệnh | Mô tả |
| --- | --- |
| `yarn dev` / `yarn start:dev` | Chạy server ở chế độ watch |
| `yarn build` | Build TypeScript ra thư mục `dist/` |
| `yarn start:prod` | Chạy bản production (`node dist/main`) |
| `yarn test` | Chạy unit test |
| `yarn test:watch` | Chạy unit test ở chế độ watch |
| `yarn test:cov` | Chạy unit test kèm báo cáo coverage |
| `yarn test:e2e` | Chạy end-to-end test |
| `yarn lint` | Kiểm tra lint với Oxlint |
| `yarn format` | Format code với Prettier |
| `yarn prisma studio` | Mở giao diện web xem/sửa dữ liệu database |

## Tài liệu dự án

- [Tổng quan tài liệu](./docs/README.md)
- [Kiến trúc hệ thống](./docs/architecture.md)
- [Thiết kế cơ sở dữ liệu](./docs/database.md)
- [Thuật toán xếp lịch tự động](./docs/auto-scheduling.md)
- [Hướng dẫn Deploy lên VPS](./docs/deploy-vps.md)
