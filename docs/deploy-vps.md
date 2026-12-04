# Hướng dẫn Deploy Backend lên VPS (Docker)

Tài liệu hướng dẫn từng bước triển khai **Mixue Scheduler API** lên VPS Ubuntu/Debian bằng **Docker** và **Docker Compose**, sử dụng [Dockerfile](../Dockerfile) và [docker-compose.prod.yml](../docker-compose.prod.yml).

---

## 1. Chuẩn bị trên VPS (chỉ làm 1 lần đầu)

SSH vào VPS với quyền `root` (hoặc user có quyền `sudo`):

```bash
# Cài Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
```

### Mở Firewall
1. **Trên trang quản trị của nhà cung cấp VPS** (mục *Tường lửa / Security Group / Firewall*):
   - Đảm bảo có quy tắc cho phép **Inbound (Đầu vào) · ACCEPT · TCP · Cổng đích `3000`** (nguồn `All` / `0.0.0.0/0`).
   - *(Khi cài thêm Nginx/HTTPS sau này, mở thêm cổng `80` và `443`.)*
2. **Bên trong OS (nếu VPS có bật `ufw` hoặc `firewalld`):**
   ```bash
   # Nếu dùng ufw (Ubuntu/Debian):
   ufw allow 22/tcp
   ufw allow 3000/tcp
   ufw enable

   # Nếu dùng firewalld (CentOS/AlmaLinux/Rocky):
   firewall-cmd --permanent --add-port=3000/tcp
   firewall-cmd --reload
   ```

---

## 2. Clone mã nguồn & tạo file `.env`

```bash
mkdir -p /opt/apps && cd /opt/apps
git clone https://github.com/quanzz123/mixue-scheduler-api.git
cd mixue-scheduler-api
```

Tạo file `.env` trên VPS (thay mật khẩu DB và `JWT_SECRET` bằng giá trị mạnh):

```bash
cat > .env << 'EOF'
PORT=3000
NODE_ENV=production
CORS_ORIGINS=

DB_USER=postgres
DB_PASSWORD=MatKhauDbManh123!
DB_NAME=mixue_scheduler

JWT_SECRET=thay_bang_chuoi_random_it_nhat_32_ky_tu
JWT_EXPIRES_IN=7d
EOF
```

> [!TIP]
> - Có thể sinh `JWT_SECRET` ngẫu nhiên bằng lệnh: `openssl rand -hex 32`.
> - Khi đã có domain của Frontend, điền vào `CORS_ORIGINS` (ví dụ: `CORS_ORIGINS=https://mixue.example.com`). Để trống nếu chỉ đang test API trực tiếp.
> - Để **tạm bật Swagger (`/docs`)** khi test API trên VPS, đặt `NODE_ENV=staging`. Khi chạy chính thức, đổi lại `NODE_ENV=production`.

---

## 3. Build và khởi chạy Container

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Docker sẽ tự động:
1. Khởi chạy PostgreSQL 16 (`mixue-db-prod`, chỉ mở trong mạng nội bộ Docker).
2. Chạy `npx prisma migrate deploy` để áp dụng các migration mới nhất.
3. Khởi động NestJS (`mixue-api-prod`) tại cổng `3000`.

Kiểm tra trạng thái và log:
```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f api
```

Kiểm tra healthcheck ngay trên VPS:
```bash
curl -i http://localhost:3000/api/health
```
Kết quả mong đợi: `HTTP/1.1 200 OK` và `"status":"ok","database":"up"`.

---

## 4. Tạo tài khoản `ADMIN` đầu tiên

File [prisma/seed.ts](../prisma/seed.ts) chặn không cho chạy khi `NODE_ENV=production`. Để tạo tài khoản `ADMIN` đầu tiên trên VPS, chạy lệnh sau:

```bash
docker exec -it mixue-api-prod node -e '
const { PrismaClient } = require("@prisma/client");
const bcrypt = require("bcrypt");
(async () => {
  const p = new PrismaClient();
  const hash = await bcrypt.hash("Admin@123", 10);
  await p.user.upsert({
    where: { phone: "0900000001" },
    update: {},
    create: { fullName: "Admin", phone: "0900000001", password: hash, role: "ADMIN", maxHoursPerWeek: 48 },
  });
  console.log("Created admin successfully");
  await p.$disconnect();
})();
'
```
*(Nhớ đổi mật khẩu ngay sau khi đăng nhập nếu triển khai cho môi trường thật.)*

---

## 5. Cập nhật code mới lên VPS

Mỗi khi push code mới từ máy cá nhân lên GitHub, chạy trên VPS:

```bash
cd /opt/apps/mixue-scheduler-api
git pull
docker compose -f docker-compose.prod.yml up -d --build
```

---

## 6. Bật / Tắt Swagger trên VPS

- **Bật tạm để test API:**
  ```bash
  sed -i 's/^NODE_ENV=.*/NODE_ENV=staging/' .env
  docker compose -f docker-compose.prod.yml up -d
  ```
  Truy cập: `http://<IP_VPS>:3000/docs`

- **Tắt lại khi chạy chính thức:**
  ```bash
  sed -i 's/^NODE_ENV=.*/NODE_ENV=production/' .env
  docker compose -f docker-compose.prod.yml up -d
  ```

---

## 7. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân phổ biến | Cách xử lý |
| :--- | :--- | :--- |
| Trình duyệt báo **Connection timed out** | Firewall trên trang quản trị VPS hoặc OS chưa mở cổng `3000` | Kiểm tra `curl http://localhost:3000/api/health` trên VPS; nếu OK thì mở Inbound TCP `3000` ở Firewall VPS |
| Container `api` restart liên tục | Thiếu biến môi trường trong `.env` (như `JWT_SECRET`, `DB_PASSWORD`) | Chạy `docker compose -f docker-compose.prod.yml logs --tail 50 api` để xem biến bị thiếu |
| `git pull` báo conflict ở `docker-compose.prod.yml` | Đã sửa trực tiếp file trên VPS | Chạy `git checkout -- docker-compose.prod.yml` rồi `git pull` lại |
| Lỗi **Mixed Content** khi FE HTTPS gọi BE HTTP | FE chạy `https://` còn BE chỉ có `http://<IP_VPS>:3000` | Trỏ tên miền về VPS và cài Nginx/Caddy làm reverse proxy bật SSL (HTTPS) |
