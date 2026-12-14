-- CreateEnum
CREATE TYPE "ShopPlan" AS ENUM ('FREE', 'STARTER', 'GROWTH', 'PRO');

-- CreateEnum
CREATE TYPE "ShopifySubscriptionStatus" AS ENUM ('PENDING', 'ACTIVE', 'DECLINED', 'EXPIRED', 'CANCELLED', 'FROZEN');

-- AlterTable: every existing shop starts on FREE with a fresh 30-day period from now
ALTER TABLE "Shop" ADD COLUMN     "plan" "ShopPlan" NOT NULL DEFAULT 'FREE',
ADD COLUMN     "planCreditsUsed" DOUBLE PRECISION NOT NULL DEFAULT 0,
ADD COLUMN     "planPeriodStart" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;

-- AlterTable
ALTER TABLE "TryOnJob" ADD COLUMN     "paidFromPlan" DOUBLE PRECISION NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "ShopifySubscription" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shopId" UUID,
    "shopDomain" TEXT NOT NULL,
    "gid" TEXT NOT NULL,
    "plan" "ShopPlan" NOT NULL,
    "priceUsd" DECIMAL(10,2) NOT NULL,
    "test" BOOLEAN NOT NULL,
    "status" "ShopifySubscriptionStatus" NOT NULL DEFAULT 'PENDING',
    "activatedAt" TIMESTAMP(3),
    "endedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ShopifySubscription_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ShopifySubscription_gid_key" ON "ShopifySubscription"("gid");

-- CreateIndex
CREATE INDEX "ShopifySubscription_shopId_status_idx" ON "ShopifySubscription"("shopId", "status");

-- AddForeignKey
ALTER TABLE "ShopifySubscription" ADD CONSTRAINT "ShopifySubscription_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE SET NULL ON UPDATE CASCADE;
