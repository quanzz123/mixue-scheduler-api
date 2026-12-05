# Thiết kế Cơ sở dữ liệu (PostgreSQL + Prisma)

Tài liệu mô tả toàn bộ `enum`, `model`, ý nghĩa từng trường và quan hệ trong [prisma/schema.prisma](../prisma/schema.prisma).

---

## 1. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    Store ||--o{ UserStore : "has (1-N)"
    User ||--o{ UserStore : "assigned (1-N)"
    Store ||--o{ StoreShiftRequirement : "configures (1-N)"
    Store ||--o{ Schedule : "has (1-N)"
    User ||--o{ Availability : "registers (1-N)"
    User ||--o{ Schedule : "assigned to (1-N)"
```

---

## 2. Các Enum

### `Role` — Vai trò người dùng
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `ADMIN` | Quản trị viên hệ thống, quản lý toàn bộ cơ sở, nhân sự và lịch |
| `SHIFT_LEADER` | Trưởng ca, quản lý lịch làm việc tại cơ sở được phân công |
| `PART_TIME` | Nhân viên bán thời gian, đăng ký ca rảnh và xem lịch được xếp |

### `ScheduleStatus` — Trạng thái lịch làm việc
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `DRAFT` | Bản nháp đang được quản lý/trưởng ca sắp xếp, chưa công bố |
| `PUBLISHED` | Lịch đã chốt và công bố cho nhân viên |

### `ShiftPeriod` — Khung ca làm việc cố định trong ngày
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `MORNING` | Ca Sáng (`08:00 - 12:00`) |
| `AFTERNOON` | Ca Chiều (`13:00 - 17:00`) |
| `EVENING` | Ca Tối (`18:00 - 22:00`) |

---

## 3. Chi tiết các Bảng (Models)

### `Store` — Cơ sở / Cửa hàng Mixue
Lưu thông tin các chi nhánh cửa hàng và định mức nhân sự mỗi ca.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID của cửa hàng |
| `name` | `String` | Bắt buộc | Tên cửa hàng (VD: `Mixue Cơ sở 1 - Lê Duẩn`) |
| `address` | `String` | Bắt buộc | Địa chỉ chi nhánh |
| `staffPerShift` | `Int` | `@default(2)` | Số nhân sự cần cho mỗi ca tại quán (1 Trưởng ca + Part-time) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo bản ghi |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Quan hệ:**
- `userStores`: Danh sách phân công nhân viên vào cơ sở (`UserStore[]`).
- `shiftRequirements`: Định mức nhân sự riêng theo Thứ và Buổi (`StoreShiftRequirement[]`).
- `schedules`: Danh sách lịch phân công tại cơ sở (`Schedule[]`).

---

### `User` — Tài khoản & Nhân viên
Lưu thông tin đăng nhập, phân quyền và giới hạn giờ làm hàng tuần.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID của người dùng |
| `fullName` | `String` | Bắt buộc | Họ và tên nhân viên |
| `phone` | `String` | `@unique` | Số điện thoại, dùng làm định danh đăng nhập |
| `password` | `String` | Bắt buộc | Mật khẩu đã mã hóa (`bcrypt`) |
| `role` | `Role` | `@default(PART_TIME)` | Vai trò (`ADMIN`, `SHIFT_LEADER`, `PART_TIME`) |
| `maxHoursPerWeek` | `Int` | `@default(24)` | Số giờ làm tối đa/tuần (Trưởng ca: `48h`, Part-time: `20–24h`) |
| `isActive` | `Boolean` | `@default(true)` | Trạng thái hoạt động (`true` = đang làm việc, `false` = ngừng hoạt động) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo tài khoản |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Quan hệ:**
- `userStores`: Danh sách các cửa hàng nhân viên được phép làm việc (`UserStore[]`).
- `availabilities`: Các buổi rảnh nhân viên đã đăng ký (`Availability[]`).
- `schedules`: Các ca làm việc nhân viên được xếp (`Schedule[]`).

---

### `UserStore` — Phân công nhân viên theo cơ sở (N-N)
Cho phép một nhân viên gắn với quán chính và có thể hỗ trợ luân chuyển sang các quán khác.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `userId` | `String` | FK → `User.id` (`onDelete: Cascade`) | ID nhân viên |
| `storeId` | `String` | FK → `Store.id` (`onDelete: Cascade`) | ID cửa hàng |
| `isPrimary` | `Boolean` | `@default(false)` | `true` = Quán chính của nhân viên, `false` = Quán hỗ trợ luân chuyển |

**Ràng buộc:**
- `@@id([userId, storeId])`: Khóa chính phức hợp, mỗi cặp `(userId, storeId)` chỉ tồn tại 1 lần.
- Khi xóa `User` hoặc `Store`, bản ghi phân công liên quan tự động bị xóa (`Cascade`).

---

### `Availability` — Đăng ký lịch rảnh của nhân viên
Lưu các ngày và buổi (`MORNING` / `AFTERNOON` / `EVENING`) mà nhân viên Part-time đăng ký có thể đi làm.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID |
| `userId` | `String` | FK → `User.id` (`onDelete: Cascade`) | ID nhân viên đăng ký |
| `workDate` | `DateTime` | `@db.Date` | Ngày làm việc (chỉ lưu phần ngày `YYYY-MM-DD`) |
| `period` | `ShiftPeriod` | Bắt buộc | Buổi đăng ký (`MORNING`, `AFTERNOON`, `EVENING`) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm đăng ký |

**Ràng buộc đặc biệt:**
- `@@unique([userId, workDate, period])`: Chặn 1 nhân viên đăng ký trùng cùng một buổi trong cùng một ngày 2 lần.
- Khi xóa `User`, bản ghi `Availability` liên quan tự động bị xóa (`Cascade`).

---

### `Schedule` — Lịch làm việc chính thức / nháp
Lưu kết quả phân công nhân viên vào từng buổi theo từng ngày tại cửa hàng.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID |
| `storeId` | `String` | FK → `Store.id` (`onDelete: Cascade`) | ID cửa hàng diễn ra ca làm |
| `userId` | `String` | FK → `User.id` (`onDelete: Cascade`) | ID nhân viên được xếp ca |
| `workDate` | `DateTime` | `@db.Date` | Ngày làm việc (`YYYY-MM-DD`) |
| `period` | `ShiftPeriod` | Bắt buộc | Buổi làm việc (`MORNING`, `AFTERNOON`, `EVENING`) |
| `status` | `ScheduleStatus` | `@default(DRAFT)` | Trạng thái lịch (`DRAFT` hoặc `PUBLISHED`) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo phân công |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Ràng buộc đặc biệt:**
- `@@unique([userId, workDate, period])`: Khóa cứng — 1 nhân viên chỉ làm tối đa 1 quán trong cùng 1 buổi của ngày đó.
- Khi xóa `Store` hoặc `User`, bản ghi `Schedule` liên quan tự động bị xóa (`Cascade`).

---

### `StoreShiftRequirement` — Định mức nhân sự theo Thứ & Buổi
Cấu hình số nhân sự cần cho từng ngày trong tuần và từng buổi của cửa hàng. Nếu ca nào chưa cấu hình trong bảng này, hệ thống tự lấy giá trị mặc định `Store.staffPerShift`.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID |
| `storeId` | `String` | FK → `Store.id` (`onDelete: Cascade`) | ID cửa hàng |
| `dayOfWeek` | `Int` | `0..6` | Thứ trong tuần (`0` = Chủ nhật, `1` = Thứ 2, ..., `6` = Thứ 7) |
| `period` | `ShiftPeriod` | Bắt buộc | Buổi làm việc (`MORNING`, `AFTERNOON`, `EVENING`) |
| `requiredStaff` | `Int` | Bắt buộc | Số nhân sự cần cho ca này |

**Ràng buộc đặc biệt:**
- `@@unique([storeId, dayOfWeek, period])`: Mỗi cửa hàng chỉ có 1 dòng định mức cho mỗi cặp `(dayOfWeek, period)`.
- Khi xóa `Store`, các dòng định mức liên quan tự động bị xóa (`Cascade`).

---

## 4. Quy trình Migrate khi thêm / sửa bảng mới

### Trên máy cá nhân (Development)
1. **Chỉnh sửa schema** tại [prisma/schema.prisma](../prisma/schema.prisma) và kiểm tra cú pháp:
   ```bash
   npx prisma validate
   ```
2. **Tạo file migration và áp dụng xuống DB local** (lệnh này tự động chạy `prisma generate` để cập nhật `@prisma/client`):
   ```bash
   npx prisma migrate dev --name add_store_shift_requirement
   ```
   *(Thay `add_store_shift_requirement` bằng tên mô tả ngắn gọn thay đổi của bạn.)*
3. **Commit lên Git:** Nhớ commit cả `prisma/schema.prisma` lẫn thư mục migration mới sinh ra trong `prisma/migrations/`.

### Trên VPS (Production)
> [!CAUTION]
> Tuyệt đối **không** chạy `prisma migrate dev` trên VPS/Production vì có thể reset hoặc làm mất dữ liệu thật. Chỉ dùng `prisma migrate deploy`.

- **Nếu deploy bằng Docker** (theo [deploy-vps.md](./deploy-vps.md)): Chỉ cần `git pull` và chạy `docker compose -f docker-compose.prod.yml up -d --build`, container sẽ tự chạy `npx prisma migrate deploy`.
- **Nếu chạy trực tiếp bằng Node / PM2:**
  ```bash
  git pull
  cd be
  npx prisma migrate deploy
  npx prisma generate
  npm run build
  pm2 restart <tên-process-be>
  ```
