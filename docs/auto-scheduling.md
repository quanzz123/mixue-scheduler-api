# Thuật toán Xếp lịch Tự động (`auto-generate` & `auto-generate-bulk`)

Tài liệu mô tả luồng xử lý và thuật toán gợi ý xếp lịch nháp (**preview-only, chưa ghi vào DB**) trong [SchedulesAutoGeneratorService](../src/modules/schedules/services/schedules-auto-generator.service.ts).

---

## 1. Các Endpoint & Chế độ hoạt động

| Endpoint | Phạm vi | Ràng buộc `maxHoursPerWeek` | Ghi DB? |
| :--- | :--- | :--- | :--- |
| `POST /api/schedules/auto-generate` | **1 cửa hàng** (`storeId`) | **Bỏ qua** (`ignoreMaxHours = true`) để ưu tiên lấp đủ ca | Không (trả preview) |
| `POST /api/schedules/auto-generate-bulk` | **Nhiều cửa hàng** (`storeIds?`, bỏ trống = tất cả) | **Áp dụng** (`currentHours + 4 <= maxHoursPerWeek`) | Không (trả preview) |

- **Quyền truy cập:** `ADMIN`, `SHIFT_LEADER`.
- **Quy ước:** Mỗi ca (`MORNING`, `AFTERNOON`, `EVENING`) tương ứng **4 giờ** (`HOURS_PER_SHIFT = 4`), khoảng ngày tối đa `31` ngày.
- **Đầu ra:**
  - `items`: Danh sách ca `PUBLISHED` hiện có + các ca gợi ý `DRAFT` (với ID tạm `preview-...`).
  - `shortages`: Danh sách các ca chưa xếp đủ người (gồm `storeId`, `storeName`, `workDate`, `period`, `requiredStaff`, `assignedCount`, `missingCount`, `reason`).

---

## 2. Sơ đồ luồng thuật toán (2 vòng)

```mermaid
flowchart TD
    A["Nhận storeIds, startDate, endDate, ignoreMaxHours"] --> B["Tải Context các cửa hàng, Lịch quán ngoài & Ca đã PUBLISHED"]
    B --> C["Khởi tạo busySlots, assignedHoursMap, assignedDaysMap"]
    C --> D["Sinh các ca còn thiếu (needed > 0) cho toàn bộ cửa hàng"]
    D --> E["Vòng 1: Sắp xếp theo primaryAvailableCount tăng dần"]
    E --> F["fillSlot(onlyPrimary = true): Giữ nhân viên CHÍNH cho từng quán"]
    F --> G["Lọc các ca vẫn còn needed > 0"]
    G --> H["Vòng 2: Sắp xếp theo availablePartTimeCount tăng dần"]
    H --> I["fillSlot(onlyPrimary = false): Bổ sung bằng nhân viên HỖ TRỢ"]
    I --> J{"Còn ca nào needed > 0?"}
    J -- "Có" --> K["Ghi nhận vào shortages (kèm storeId, storeName)"]
    J -- "Không" --> L["Ghép PUBLISHED + draftItems (preview) & trả kết quả"]
    K --> L
```

---

## 3. Chi tiết từng bước

### Bước 1: Thu thập ngữ cảnh & khóa lịch cố định
Hệ thống tải song song:
1. **Ngữ cảnh các cửa hàng** (`findStoresSchedulingContext`): `staffPerShift` mặc định, `StoreShiftRequirement` theo `(dayOfWeek, period)`, danh sách nhân viên đang hoạt động trong `UserStore` (kèm `isPrimary`, `maxHoursPerWeek`) và `Availability` của họ trong khoảng ngày.
2. **Lịch bận cố định**:
   - Các ca nhân viên đã được xếp ở **cửa hàng nằm ngoài `storeIds`** (`findConflictsInOtherStores`).
   - Các ca đã ở trạng thái **`PUBLISHED`** tại các cửa hàng trong `storeIds`.

Từ dữ liệu trên, thuật toán khởi tạo 3 cấu trúc dùng chung cho toàn bộ đợt chạy:
- `busySlots`: Tập khóa `${userId}|${workDate}|${period}` để chặn xếp trùng ca giữa các cửa hàng.
- `assignedHoursMap`: Tổng số giờ đã xếp trong tuần của từng nhân viên (`+4h` mỗi ca).
- `assignedDaysMap`: Tập các ngày nhân viên đã có ca để hạn chế xếp thông nhiều ca trong cùng 1 ngày.

### Bước 2: Sinh danh sách ca cần xếp (`needed > 0`)
Với mỗi cửa hàng, mỗi ngày trong `[startDate, endDate]` và 3 buổi (`MORNING`, `AFTERNOON`, `EVENING`):
- Tra `StoreShiftRequirement` theo `(dayOfWeek, period)`; nếu chưa cấu hình thì fallback về `Store.staffPerShift`.
- Tính `needed = Math.max(0, requiredStaff - publishedCount)`. Nếu `needed === 0` thì bỏ qua.
- Đếm `primaryAvailableCount` (số `PART_TIME` chính của quán rảnh ở ca đó) và `availablePartTimeCount` (tổng số `PART_TIME` của quán rảnh ở ca đó).

### Bước 3: Thuật toán 2 vòng (2-Pass)
Để tránh tình trạng các cửa hàng ít ca/ít người lấy mất nhân viên chính của các cửa hàng lớn trước, thuật toán tách làm **2 vòng**:

1. **Vòng 1 — Giữ nhân viên chính (`onlyPrimary = true`):**
   - Sắp xếp toàn bộ `slotsToFill` theo `primaryAvailableCount` tăng dần (MRV).
   - Ở mỗi ca, chỉ xét các `SHIFT_LEADER` và `PART_TIME` có `isPrimary === true` tại cửa hàng đó.
2. **Vòng 2 — Luân chuyển nhân viên hỗ trợ (`onlyPrimary = false`):**
   - Lấy các ca vẫn còn `needed > 0` sau Vòng 1, sắp xếp theo `availablePartTimeCount` tăng dần.
   - Mở rộng xét cả nhân viên hỗ trợ (`isPrimary === false`) còn rảnh và chưa bận ở ca đó để lấp các vị trí còn thiếu.

Trong cả 2 vòng, hàm `fillSlot` luôn **ưu tiên xếp 1 `SHIFT_LEADER` trước** (nếu ca chưa có Trưởng ca ở trạng thái `PUBLISHED`), sau đó mới xếp `PART_TIME` có đăng ký rảnh trong `Availability`.

### Bước 4: Tiêu chí lọc & chọn ứng viên (`pickBestCandidate`)
- **Điều kiện lọc cứng:**
  1. Nhân viên chưa nằm trong `busySlots` tại `(workDate, period)`.
  2. Nếu `ignoreMaxHours === false` (áp dụng cho `auto-generate-bulk`): `currentHours + 4 <= maxHoursPerWeek`. *(Riêng `auto-generate` 1 cửa hàng đặt `ignoreMaxHours = true` để lấp tối đa các ca thiếu người.)*
- **Thứ tự ưu tiên sắp xếp ứng viên:**
  1. `isPrimary === true` (nhân viên chính trước nhân viên hỗ trợ).
  2. Chưa làm ca nào trong ngày `workDate` đó (tránh xếp thông nhiều ca trong 1 ngày).
  3. Tổng số giờ đã xếp trong tuần (`assignedHours`) **thấp nhất** (chia đều giờ làm; khi `ignoreMaxHours = true` vẫn ưu tiên người ít giờ trước).
  4. Theo thứ tự `fullName` tăng dần (tiếng Việt).

### Bước 5: Trả về Preview & Cảnh báo thiếu người
- Các ca vẫn còn `needed > 0` sau Vòng 2 được đưa vào `shortages` (sắp xếp theo `workDate`, `period`, `storeName`).
- Trả về `{ items, shortages }` **mà không ghi xuống DB**; Frontend hiển thị bản gợi ý trên ma trận để quản lý xem, chỉnh sửa và bấm **`Lưu nháp`** (`PUT /api/schedules/bulk-sync`) hoặc **`CÔNG BỐ LỊCH`** (`POST /api/schedules/publish`).
