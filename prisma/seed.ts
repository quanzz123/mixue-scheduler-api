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
      data: {
        name: storeName,
        address: '123 Lê Duẩn, Hà Nội',
        staffPerShift: 2,
      },
    }));

  // 2. Tài khoản mẫu (upsert theo phone nên chạy lại nhiều lần vẫn an toàn)
  const users = [
    {
      fullName: 'Admin',
      phone: requireEnv('SEED_ADMIN_PHONE'),
      password: requireEnv('SEED_ADMIN_PASSWORD'),
      role: Role.ADMIN,
      maxHoursPerWeek: 48,
      assignPrimaryStore: false,
    },
    {
      fullName: 'Trưởng ca Demo',
      phone: requireEnv('SEED_LEADER_PHONE'),
      password: requireEnv('SEED_LEADER_PASSWORD'),
      role: Role.SHIFT_LEADER,
      maxHoursPerWeek: 48,
      assignPrimaryStore: true,
    },
    {
      fullName: 'Nhân viên Demo',
      phone: requireEnv('SEED_STAFF_PHONE'),
      password: requireEnv('SEED_STAFF_PASSWORD'),
      role: Role.PART_TIME,
      maxHoursPerWeek: 24,
      assignPrimaryStore: true,
    },
  ];

  for (const { password, assignPrimaryStore, ...data } of users) {
    const user = await prisma.user.upsert({
      where: { phone: data.phone },
      update: {},
      create: { ...data, password: await bcrypt.hash(password, 10) },
    });

    if (assignPrimaryStore) {
      await prisma.userStore.upsert({
        where: {
          userId_storeId: {
            userId: user.id,
            storeId: store.id,
          },
        },
        update: {},
        create: {
          userId: user.id,
          storeId: store.id,
          isPrimary: true,
        },
      });
    }
  }

  console.log('Seed thành công.');
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
