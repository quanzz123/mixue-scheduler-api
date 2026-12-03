import { PrismaClient, Role } from '@prisma/client';
import * as bcrypt from 'bcrypt';

const prisma = new PrismaClient();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Thiếu biến môi trường ${name} (xem .env.example)`);
  }
  return value;
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Không được chạy seed ở môi trường production');
  }

  // 1. Cửa hàng mẫu (Store không có field unique nên kiểm tra theo name)
  const storeName = 'Mixue Cơ sở 1 - Lê Duẩn';
  const store =
    (await prisma.store.findFirst({ where: { name: storeName } })) ??
    (await prisma.store.create({
      data: { name: storeName, address: '123 Lê Duẩn, Hà Nội' },
    }));

  // 2. Các ca làm mẫu cho cửa hàng
  const shifts = [
    { name: 'Ca Sáng', startTime: '08:00', endTime: '12:00' },
    { name: 'Ca Chiều', startTime: '12:00', endTime: '17:00' },
    { name: 'Ca Tối', startTime: '17:00', endTime: '22:00' },
  ];
  for (const shift of shifts) {
    const exists = await prisma.shiftTemplate.findFirst({
      where: { storeId: store.id, name: shift.name },
    });
    if (!exists) {
      await prisma.shiftTemplate.create({
        data: { ...shift, storeId: store.id, requiredStaff: 2 },
      });
    }
  }

  // 3. Tài khoản mẫu (upsert theo phone nên chạy lại nhiều lần vẫn an toàn)
  const users = [
    {
      fullName: 'Admin',
      phone: requireEnv('SEED_ADMIN_PHONE'),
      password: requireEnv('SEED_ADMIN_PASSWORD'),
      role: Role.ADMIN,
      maxHoursPerWeek: 48,
      homeStoreId: null,
    },
    {
      fullName: 'Trưởng ca Demo',
      phone: requireEnv('SEED_LEADER_PHONE'),
      password: requireEnv('SEED_LEADER_PASSWORD'),
      role: Role.SHIFT_LEADER,
      maxHoursPerWeek: 48,
      homeStoreId: store.id,
    },
    {
      fullName: 'Nhân viên Demo',
      phone: requireEnv('SEED_STAFF_PHONE'),
      password: requireEnv('SEED_STAFF_PASSWORD'),
      role: Role.PART_TIME,
      maxHoursPerWeek: 24,
      homeStoreId: store.id,
    },
  ];

  for (const { password, ...data } of users) {
    await prisma.user.upsert({
      where: { phone: data.phone },
      update: {},
      create: { ...data, password: await bcrypt.hash(password, 10) },
    });
  }

  console.log('Seed thành công.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
