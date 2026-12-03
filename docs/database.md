# Thiết kế Cơ sở dữ liệu (PostgreSQL + Prisma)

Tài liệu mô tả toàn bộ `enum`, `model`, ý nghĩa từng trường và quan hệ trong [prisma/schema.prisma](../prisma/schema.prisma).

---

## 1. Sơ đồ quan hệ (ERD)

```mermaid
erDiagram
    Store ||--o{ User : "homeStore (1-N)"
    Store ||--o{ ShiftTemplate : "has (1-N)"
    Store ||--o{ Schedule : "has (1-N)"
    User ||--o{ Availability : "registers (1-N)"
    User ||--o{ Schedule : "assigned to (1-N)"
    ShiftTemplate ||--o{ Availability : "for shift (1-N)"
    ShiftTemplate ||--o{ Schedule : "for shift (1-N)"
```

---

## 2. Các Enum

### `Role` — Vai trò người dùng
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `ADMIN` | Quản trị viên hệ thống, quản lý toàn bộ cơ sở, nhân sự và lịch |
| `SHIFT_LEADER` | Trưởng ca, có thể quản lý lịch làm việc tại cơ sở |
| `PART_TIME` | Nhân viên bán thời gian, đăng ký ca rảnh và xem lịch được xếp |

### `ScheduleStatus` — Trạng thái lịch làm việc
| Giá trị | Ý nghĩa |
| :--- | :--- |
| `DRAFT` | Bản nháp đang được quản lý/trưởng ca sắp xếp, chưa công bố |
| `PUBLISHED` | Lịch đã chốt và công bố cho nhân viên |

---

## 3. Chi tiết các Bảng (Models)

### `Store` — Cơ sở / Cửa hàng Mixue
Lưu thông tin các chi nhánh cửa hàng.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID của cửa hàng |
| `name` | `String` | Bắt buộc | Tên cửa hàng (VD: `Mixue Cơ sở 1 - Lê Duẩn`) |
| `address` | `String` | Bắt buộc | Địa chỉ chi nhánh |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo bản ghi |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Quan hệ:**
- `users`: Danh sách nhân viên thuộc cơ sở này (`User[]`).
- `shiftTemplates`: Danh sách khung ca làm việc của cơ sở (`ShiftTemplate[]`).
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
| `maxHoursPerWeek` | `Int` | `@default(24)` | Số giờ làm tối đa/tuần (VD: Trưởng ca `48`, Part-time `20–24`) |
| `homeStoreId` | `String?` | Nullable (FK → `Store.id`) | ID cơ sở chính mà nhân viên làm việc (`null` nếu là Admin tổng) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo tài khoản |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Quan hệ:**
- `homeStore`: Liên kết tới bảng `Store` qua `homeStoreId`.
- `availabilities`: Các ca rảnh nhân viên đã đăng ký (`Availability[]`).
- `schedules`: Các ca làm việc nhân viên được xếp (`Schedule[]`).

---

### `ShiftTemplate` — Khung ca làm việc mẫu
Định nghĩa các ca cố định trong ngày của từng cửa hàng (Ca Sáng, Ca Chiều, Ca Tối...).

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID của khung ca |
| `storeId` | `String` | FK → `Store.id` (`onDelete: Cascade`) | ID cửa hàng sở hữu khung ca này |
| `name` | `String` | Bắt buộc | Tên ca (VD: `Ca Sáng`, `Ca Chiều`, `Ca Tối`) |
| `startTime` | `String` | Bắt buộc | Giờ bắt đầu, lưu dạng chuỗi `"HH:mm"` (VD: `"08:00"`) |
| `endTime` | `String` | Bắt buộc | Giờ kết thúc, lưu dạng chuỗi `"HH:mm"` (VD: `"12:00"`) |
| `requiredStaff` | `Int` | `@default(2)` | Số lượng nhân viên tối thiểu cần cho ca này |

**Quan hệ & xóa dây chuyền:**
- Khi xóa `Store`, toàn bộ `ShiftTemplate` thuộc cửa hàng đó sẽ tự động bị xóa (`onDelete: Cascade`).

---

### `Availability` — Đăng ký lịch rảnh của nhân viên
Lưu các ngày và ca mà nhân viên đăng ký có thể đi làm.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID |
| `userId` | `String` | FK → `User.id` (`onDelete: Cascade`) | ID nhân viên đăng ký |
| `shiftTemplateId` | `String` | FK → `ShiftTemplate.id` (`onDelete: Cascade`) | ID khung ca đăng ký |
| `workDate` | `DateTime` | `@db.Date` | Ngày làm việc (chỉ lưu phần ngày `YYYY-MM-DD`) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm đăng ký |

**Ràng buộc đặc biệt:**
- `@@unique([userId, shiftTemplateId, workDate])`: Chặn 1 nhân viên đăng ký trùng cùng một ca trong cùng một ngày 2 lần.
- Khi xóa `User` hoặc `ShiftTemplate`, bản ghi `Availability` liên quan tự động bị xóa (`Cascade`).

---

### `Schedule` — Lịch làm việc chính thức / nháp
Lưu kết quả phân công nhân viên vào từng ca theo từng ngày tại cửa hàng.

| Trường | Kiểu dữ liệu | Ràng buộc / Mặc định | Mô tả |
| :--- | :--- | :--- | :--- |
| `id` | `String` | `@id @default(uuid())` | Khóa chính UUID |
| `storeId` | `String` | FK → `Store.id` (`onDelete: Cascade`) | ID cửa hàng diễn ra ca làm |
| `userId` | `String` | FK → `User.id` (`onDelete: Cascade`) | ID nhân viên được xếp ca |
| `shiftTemplateId` | `String` | FK → `ShiftTemplate.id` (`onDelete: Cascade`) | ID khung ca được xếp |
| `workDate` | `DateTime` | `@db.Date` | Ngày làm việc (`YYYY-MM-DD`) |
| `status` | `ScheduleStatus` | `@default(DRAFT)` | Trạng thái lịch (`DRAFT` hoặc `PUBLISHED`) |
| `createdAt` | `DateTime` | `@default(now())` | Thời điểm tạo phân công |
| `updatedAt` | `DateTime` | `@updatedAt` | Thời điểm cập nhật gần nhất |

**Ràng buộc đặc biệt:**
- `@@unique([userId, shiftTemplateId, workDate])`: Chặn xếp 1 nhân viên làm 2 lần trong cùng một ca của cùng một ngày.
- Khi xóa `Store`, `User` hoặc `ShiftTemplate`, bản ghi `Schedule` liên quan tự động bị xóa (`Cascade`).
