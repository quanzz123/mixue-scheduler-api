-- CreateEnum
CREATE TYPE "ShiftPeriod" AS ENUM ('MORNING', 'AFTERNOON', 'EVENING');

-- DropForeignKey
ALTER TABLE "Availability" DROP CONSTRAINT "Availability_shiftTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "Schedule" DROP CONSTRAINT "Schedule_shiftTemplateId_fkey";

-- DropForeignKey
ALTER TABLE "ShiftTemplate" DROP CONSTRAINT "ShiftTemplate_storeId_fkey";

-- DropForeignKey
ALTER TABLE "User" DROP CONSTRAINT "User_homeStoreId_fkey";

-- DropIndex
DROP INDEX "Availability_userId_shiftTemplateId_workDate_key";

-- DropIndex
DROP INDEX "Schedule_userId_shiftTemplateId_workDate_key";

-- AlterTable
ALTER TABLE "Availability" DROP COLUMN "shiftTemplateId",
ADD COLUMN     "period" "ShiftPeriod" NOT NULL;

-- AlterTable
ALTER TABLE "Schedule" DROP COLUMN "shiftTemplateId",
ADD COLUMN     "period" "ShiftPeriod" NOT NULL;

-- AlterTable
ALTER TABLE "Store" ADD COLUMN     "staffPerShift" INTEGER NOT NULL DEFAULT 2;

-- AlterTable
ALTER TABLE "User" DROP COLUMN "homeStoreId";

-- DropTable
DROP TABLE "ShiftTemplate";

-- CreateTable
CREATE TABLE "UserStore" (
    "userId" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "UserStore_pkey" PRIMARY KEY ("userId","storeId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Availability_userId_workDate_period_key" ON "Availability"("userId", "workDate", "period");

-- CreateIndex
CREATE UNIQUE INDEX "Schedule_userId_workDate_period_key" ON "Schedule"("userId", "workDate", "period");

-- AddForeignKey
ALTER TABLE "UserStore" ADD CONSTRAINT "UserStore_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "UserStore" ADD CONSTRAINT "UserStore_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
