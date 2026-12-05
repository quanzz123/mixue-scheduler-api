# Tài liệu Mixue Scheduler API

Bộ tài liệu mô tả kiến trúc mã nguồn và thiết kế cơ sở dữ liệu của dự án **Mixue Scheduler Backend** (`be/`).

## Danh mục tài liệu

1. [Kiến trúc hệ thống & cấu trúc thư mục](./architecture.md)
   - Tổ chức `src/` (`common`, `config`, `core`, `modules`)
   - Cấu hình môi trường (`ConfigModule` & `env.validation.ts`)
   - Luồng xử lý request & xác thực JWT (`JwtAuthGuard`, `JwtStrategy`, `RolesGuard`)
2. [Thiết kế Cơ sở dữ liệu (PostgreSQL + Prisma)](./database.md)
   - Sơ đồ quan hệ (ERD)
   - Chi tiết từng `enum`, `model`, trường dữ liệu và ràng buộc (`@unique`, `Cascade`)
3. [Hướng dẫn Deploy lên VPS (Docker)](./deploy-vps.md)
   - Cài Docker, mở Firewall, cấu hình `.env` trên VPS
   - Build/run với `docker-compose.prod.yml`, tạo tài khoản `ADMIN` và cập nhật code
4. [Thuật toán Xếp lịch Tự động (`auto-generate` & `auto-generate-bulk`)](./auto-scheduling.md)
   - Thuật toán 2 vòng (giữ nhân viên chính trước, luân chuyển hỗ trợ sau) và sắp xếp theo độ khan hiếm (MRV)
   - Chế độ preview-only, quy tắc `maxHoursPerWeek` và xử lý ca thiếu người (`shortages`)

## Khởi chạy nhanh (Local Dev)

```powershell
# 1. Bật PostgreSQL trên Docker (cổng 5433)
docker compose up -d

# 2. Cài dependencies & sinh Prisma Client
yarn install
yarn prisma generate

# 3. Chạy migration (nếu DB mới)
yarn prisma migrate dev

# 4. Chạy server ở chế độ watch
yarn dev
```

Kiểm tra server đang hoạt động tại: `GET http://localhost:3000/api/health`.
