# Hướng dẫn Deploy Backend lên VPS (Docker)

Tài liệu hướng dẫn triển khai **Mixue Scheduler API** lên VPS Ubuntu/Debian bằng **Docker** và **Docker Compose**, sử dụng [Dockerfile](../Dockerfile) và [docker-compose.prod.yml](../docker-compose.prod.yml). Hỗ trợ 2 mô hình Database: **dùng Neon bên ngoài** (khuyên dùng cho VPS 1 GB RAM) hoặc **chạy PostgreSQL trực tiếp trên VPS**.

---

## 1. Chuẩn bị trên VPS (chỉ làm 1 lần đầu)

SSH vào VPS với quyền `root` (hoặc user có quyền `sudo`):

```bash
# 1. Tạo Swap 2 GB (bắt buộc cho VPS 1 GB RAM để không tràn RAM khi docker build)
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
echo '/swapfile none swap sw 0 0' >> /etc/fstab

# 2. Cài Docker & Docker Compose
curl -fsSL https://get.docker.com | sh
```

### Mở Firewall
1. **Trên trang quản trị của nhà cung cấp VPS** (mục *Tường lửa / Security Group / Firewall*):
   - Cho phép **Inbound · ACCEPT · TCP · Cổng đích `3000`** (nguồn `0.0.0.0/0`).
   - *(Khi cài thêm Nginx/HTTPS sau này, mở thêm cổng `80` và `443`.)*
2. **Bên trong OS (nếu VPS bật `ufw` hoặc `firewalld`):**
   ```bash
   # Ubuntu/Debian (ufw):
   ufw allow 22/tcp
   ufw allow 3000/tcp
   ufw enable

   # CentOS/AlmaLinux/Rocky (firewalld):
   firewall-cmd --permanent --add-port=3000/tcp
   firewall-cmd --reload
   ```

---

## 2. Clone mã nguồn

```bash
mkdir -p /opt/apps && cd /opt/apps
git clone https://github.com/quanzz123/mixue-scheduler-api.git
cd mixue-scheduler-api
```

---

## 3. Chọn mô hình Database & Cấu hình `.env`

### Phương án A: Dùng Database trên Neon (Khuyên dùng)
Phù hợp với [docker-compose.prod.yml](../docker-compose.prod.yml) mặc định (chỉ chạy 1 container `mixue-api-prod`, tiết kiệm RAM/SSD và có sẵn hạ tầng Neon).

1. Trên **Neon Console** (chọn region **Singapore `ap-southeast-1`**) → bấm **Connect**:
   - Bật **Connection pooling** (có `-pooler`) → copy làm `DATABASE_URL`.
   - Tắt **Connection pooling** (không có `-pooler`) → copy làm `DIRECT_URL`.
2. Tạo file `.env` trên VPS:
   ```bash
   cat > .env << 'EOF'
   PORT=3000
   NODE_ENV=production
   CORS_ORIGINS=

   DATABASE_URL="postgresql://neondb_owner:MAT_KHAU@ep-xxx-pooler.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"
   DIRECT_URL="postgresql://neondb_owner:MAT_KHAU@ep-xxx.ap-southeast-1.aws.neon.tech/neondb?sslmode=require"

   JWT_SECRET=thay_bang_chuoi_random_it_nhat_32_ky_tu
   JWT_EXPIRES_IN=7d
   EOF
   ```

---

### Phương án B: Chạy PostgreSQL ngay trên VPS
Nếu muốn tự host DB trong Docker trên cùng VPS, bạn cần:

1. Tạo file `.env` trên VPS:
   ```bash
   cat > .env << 'EOF'
   PORT=3000
   NODE_ENV=production
   CORS_ORIGINS=

   DB_USER=postgres
   DB_PASSWORD=MatKhauDbManh123!
   DB_NAME=mixue_scheduler
   DATABASE_URL=postgresql://postgres:MatKhauDbManh123!@db:5432/mixue_scheduler
   DIRECT_URL=postgresql://postgres:MatKhauDbManh123!@db:5432/mixue_scheduler

   JWT_SECRET=thay_bang_chuoi_random_it_nhat_32_ky_tu
   JWT_EXPIRES_IN=7d
   EOF
   ```
2. Bổ sung service `db` vào [docker-compose.prod.yml](../docker-compose.prod.yml):
   ```yaml
   services:
     db:
       image: postgres:16-alpine
       container_name: mixue-db-prod
       restart: unless-stopped
       environment:
         POSTGRES_USER: ${DB_USER:-postgres}
         POSTGRES_PASSWORD: ${DB_PASSWORD:?DB_PASSWORD is required}
         POSTGRES_DB: ${DB_NAME:-mixue_scheduler}
       volumes:
         - db_data_prod:/var/lib/postgresql/data
       healthcheck:
         test: ['CMD-SHELL', 'pg_isready -U ${DB_USER:-postgres} -d ${DB_NAME:-mixue_scheduler}']
         interval: 5s
         timeout: 5s
         retries: 5

     api:
       build:
         context: .
         dockerfile: Dockerfile
       container_name: mixue-api-prod
       restart: unless-stopped
       env_file:
         - .env
       environment:
         NODE_ENV: ${NODE_ENV:-production}
         DATABASE_URL: postgresql://${DB_USER:-postgres}:${DB_PASSWORD:?DB_PASSWORD is required}@db:5432/${DB_NAME:-mixue_scheduler}
         DIRECT_URL: postgresql://${DB_USER:-postgres}:${DB_PASSWORD:?DB_PASSWORD is required}@db:5432/${DB_NAME:-mixue_scheduler}
       ports:
         - '${PORT:-3000}:3000'
       depends_on:
         db:
           condition: service_healthy
       healthcheck:
         test: ['CMD-SHELL', 'wget -qO- http://localhost:${PORT:-3000}/api/health || exit 1']
         interval: 15s
         timeout: 5s
         retries: 3
         start_period: 20s

   volumes:
     db_data_prod:
   ```
   *(Lưu ý: nếu VPS không có Backup/Snapshot tự động, hãy định kỳ sao lưu DB bằng `docker exec mixue-db-prod pg_dump -U postgres -d mixue_scheduler > backup.sql`.)*

> [!TIP]
> - Sinh `JWT_SECRET` ngẫu nhiên bằng lệnh: `openssl rand -hex 32`.
> - Khi đã có domain của Frontend, điền vào `CORS_ORIGINS` (ví dụ: `CORS_ORIGINS=https://mixue.example.com`).
> - Để **tạm bật Swagger (`/docs`)** khi test API trên VPS, đặt `NODE_ENV=staging`. Khi chạy chính thức, đổi lại `NODE_ENV=production`.

---

## 4. Build và khởi chạy Container

```bash
docker compose -f docker-compose.prod.yml up -d --build
```

Docker sẽ tự động:
1. Chạy `npx prisma migrate deploy` để áp dụng các migration mới nhất vào DB (Neon hoặc DB nội bộ).
2. Khởi động NestJS (`mixue-api-prod`) tại cổng `3000`.

Kiểm tra trạng thái, log và healthcheck:
```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f api
curl -i http://localhost:3000/api/health
```
Kết quả mong đợi: `HTTP/1.1 200 OK` và `"status":"ok","database":"up"`.

---

## 5. Chuyển dữ liệu từ DB trên VPS sang Neon (nếu đổi từ Phương án B → A)

```bash
# 1. Xuất dữ liệu từ container mixue-db-prod trên VPS
docker exec mixue-db-prod pg_dump -U postgres -d mixue_scheduler --no-owner --no-acl > backup_vps.sql

# 2. (Nếu Neon đã có bảng cũ) làm sạch schema public trước khi nạp
docker run --rm -i postgres:16-alpine psql "<DIRECT_URL_NEON>" -c "DROP SCHEMA public CASCADE; CREATE SCHEMA public;"

# 3. Nạp file backup lên Neon (dùng DIRECT_URL không có -pooler)
docker run --rm -i postgres:16-alpine psql "<DIRECT_URL_NEON>" < backup_vps.sql

# 4. Tắt và dọn container DB cũ sau khi API chạy ổn định với Neon
docker stop mixue-db-prod && docker rm mixue-db-prod
docker rmi postgres:16-alpine
```

---

## 6. Tạo tài khoản `ADMIN` đầu tiên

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

## 7. Cập nhật code mới & Dọn dẹp Docker trên VPS

Mỗi khi push code mới từ máy cá nhân lên GitHub, chạy trên VPS:

```bash
cd /opt/apps/mixue-scheduler-api
git pull
docker compose -f docker-compose.prod.yml up -d --build
docker image prune -f
```

---

## 8. Bật / Tắt Swagger trên VPS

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

## 9. Xử lý sự cố thường gặp

| Triệu chứng | Nguyên nhân phổ biến | Cách xử lý |
| :--- | :--- | :--- |
| Trình duyệt báo **Connection timed out** | Firewall trên trang quản trị VPS hoặc OS chưa mở cổng `3000` | Kiểm tra `curl http://localhost:3000/api/health` trên VPS; nếu OK thì mở Inbound TCP `3000` ở Firewall VPS |
| Container `api` restart liên tục | Thiếu/sai `DATABASE_URL`, `DIRECT_URL`, `JWT_SECRET` trong `.env` | Chạy `docker logs --tail 50 mixue-api-prod` để xem lỗi cụ thể |
| `docker build` bị treo hoặc lỗi `137` | Hết RAM trên VPS 1 GB | Tạo Swap 2 GB theo Mục 1 trước khi build |
| `git pull` báo conflict ở `docker-compose.prod.yml` | Đã sửa trực tiếp file trên VPS | Chạy `git checkout -- docker-compose.prod.yml` rồi `git pull` lại |
| Lỗi **Mixed Content** khi FE HTTPS gọi BE HTTP | FE chạy `https://` còn BE chỉ có `http://<IP_VPS>:3000` | Trỏ tên miền về VPS và cài Nginx/Caddy làm reverse proxy bật SSL (HTTPS) |
