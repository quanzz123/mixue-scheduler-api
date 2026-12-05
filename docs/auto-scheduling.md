# Thuật toán Xếp lịch Tự động (`POST /api/schedules/auto-generate`)

Tài liệu mô tả luồng xử lý và thuật toán gợi ý xếp lịch nháp (`DRAFT`) cho từng cửa hàng trong [SchedulesAutoGeneratorService](../src/modules/schedules/services/schedules-auto-generator.service.ts).

---

## 1. Mục tiêu & Đầu vào

- **Endpoint:** `POST /api/schedules/auto-generate` (`ADMIN`, `SHIFT_LEADER`)
- **Đầu vào:** `storeId`, `startDate`, `endDate` (tối đa `31` ngày).
- **Quy ước:** Mỗi ca (`MORNING`, `AFTERNOON`, `EVENING`) tương ứng **4 giờ** (`HOURS_PER_SHIFT = 4`).
- **Đầu ra:** `items` (toàn bộ lịch tuần của cửa hàng sau khi lưu nháp) và `shortages` (danh sách các ca chưa xếp đủ người).

---

## 2. Sơ đồ luồng thuật toán

```mermaid
flowchart TD
    A["Nhận storeId, startDate, endDate"] --> B["Lấy Context cửa hàng, Lịch quán khác & Ca đã PUBLISHED"]
    B --> C["Khởi tạo busySlots, assignedHoursMap, assignedDaysMap"]
    C --> D["Sinh tất cả ca (workDate, period) và tính requiredStaff"]
    D --> E["Sắp xếp các ca theo độ khan hiếm (ít Part-time rảnh nhất trước)"]
    E --> F{"Ca còn thiếu người (needed > 0)?"}
    F -- "Không" --> J["Ca tiếp theo"]
    F -- "Có" --> G{"Ca đã có SHIFT_LEADER?"}
    G -- "Chưa" --> H["pickBestCandidate(SHIFT_LEADER) -> gán & cập nhật giờ"]
    G -- "Rồi" --> I["pickBestCandidate(PART_TIME có Availability) -> lặp tới khi đủ"]
    H --> I
    I --> K{"Vẫn còn needed > 0?"}
    K -- "Có" --> L["Ghi nhận vào shortages"]
    K -- "Không" --> J
    L --> J
    J --> M["Lưu DRAFT qua syncDraftForStores & trả về items + shortages"]
```

---

## 3. Chi tiết từng bước

### Bước 1: Thu thập ngữ cảnh & khóa lịch cố định
Hệ thống tải song song:
1. **Ngữ cảnh cửa hàng** (`findStoresSchedulingContext`): `staffPerShift` mặc định, `StoreShiftRequirement` theo `(dayOfWeek, period)`, danh sách nhân viên đang hoạt động trong `UserStore` (kèm `isPrimary`, `maxHoursPerWeek`) và `Availability` của họ trong khoảng ngày.
2. **Lịch bận cố định**:
   - Các ca nhân viên đã được xếp ở **cửa hàng khác** (`findConflictsInOtherStores`).
   - Các ca đã ở trạng thái **`PUBLISHED`** tại chính cửa hàng này.

Từ dữ liệu trên, thuật toán khởi tạo 3 cấu trúc theo dõi trong bộ nhớ:
- `busySlots`: Tập khóa `${userId}|${workDate}|${period}` để chặn xếp trùng ca.
- `assignedHoursMap`: Tổng số giờ đã xếp trong tuần của từng nhân viên (`+4h` mỗi ca).
- `assignedDaysMap`: Tập các ngày nhân viên đã có ca để hạn chế xếp thông nhiều ca trong cùng 1 ngày.

### Bước 2: Tính định mức & Sắp xếp theo độ khan hiếm (MRV)
Với mỗi ngày trong `[startDate, endDate]` và 3 buổi (`MORNING`, `AFTERNOON`, `EVENING`):
- Tra `StoreShiftRequirement` theo `(dayOfWeek, period)`; nếu chưa cấu hình thì fallback về `Store.staffPerShift`.
- Đếm số lượng `PART_TIME` có đăng ký rảnh ở ca đó và chưa bị khóa ở `busySlots`.
- **Sắp xếp danh sách ca tăng dần theo số `PART_TIME` rảnh** — ca khan hiếm nhất (ít người rảnh nhất) được xếp trước để tránh tình trạng các ca dễ chiếm hết quỹ giờ của nhân viên.

### Bước 3: Phân công cho từng ca
Với mỗi ca có `needed = requiredStaff - publishedCount > 0`:
1. **Đảm bảo 1 Trưởng ca (`SHIFT_LEADER`):** Nếu ca chưa có `SHIFT_LEADER` ở trạng thái `PUBLISHED`, gọi `pickBestCandidate` trên tập `SHIFT_LEADER` của quán. Nếu tìm được, đánh dấu bận (`+4h`), thêm vào danh sách nháp và giảm `needed` đi `1`.
2. **Bổ sung `PART_TIME`:** Lọc các `PART_TIME` có đăng ký rảnh trong `Availability` của đúng `(workDate, period)`, gọi `pickBestCandidate` lặp lại cho đến khi `needed === 0` hoặc hết ứng viên hợp lệ.

### Bước 4: Tiêu chí lọc & chọn ứng viên (`pickBestCandidate`)
- **Điều kiện lọc cứng (bắt buộc):**
  1. Nhân viên chưa nằm trong `busySlots` tại `(workDate, period)`.
  2. `currentHours + 4 <= maxHoursPerWeek`.
- **Thứ tự ưu tiên sắp xếp ứng viên:**
  1. `isPrimary === true` (nhân viên thuộc quán chính trước nhân viên luân chuyển).
  2. Chưa làm ca nào trong ngày `workDate` đó (tránh làm thông 2–3 ca liên tiếp trong 1 ngày).
  3. Tổng số giờ đã xếp trong tuần (`assignedHours`) **thấp nhất** (chia đều giờ làm).
  4. Theo thứ tự `fullName` tăng dần (đảm bảo kết quả ổn định).

### Bước 5: Ghi nhận thiếu người & Lưu nháp (`DRAFT`)
- Nếu một ca vẫn còn `needed > 0` sau khi duyệt hết ứng viên, thuật toán **không dừng lỗi** mà thêm vào mảng `shortages` (kèm `requiredStaff`, `assignedCount`, `missingCount`, `reason`), sau đó sắp xếp `shortages` theo thứ tự thời gian `(workDate, period)`.
- Cuối cùng gọi `syncDraftForStores` trong transaction để **chỉ thay thế các ca `DRAFT`** của cửa hàng trong khoảng ngày (giữ nguyên mọi ca đã `PUBLISHED`).
