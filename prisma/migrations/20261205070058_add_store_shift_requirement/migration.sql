-- CreateTable
CREATE TABLE "StoreShiftRequirement" (
    "id" TEXT NOT NULL,
    "storeId" TEXT NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "period" "ShiftPeriod" NOT NULL,
    "requiredStaff" INTEGER NOT NULL,

    CONSTRAINT "StoreShiftRequirement_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "StoreShiftRequirement_storeId_dayOfWeek_period_key" ON "StoreShiftRequirement"("storeId", "dayOfWeek", "period");

-- AddForeignKey
ALTER TABLE "StoreShiftRequirement" ADD CONSTRAINT "StoreShiftRequirement_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;
