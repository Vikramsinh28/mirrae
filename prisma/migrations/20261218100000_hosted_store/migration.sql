-- Hosted store pages: a new shop type, the page's settings, and its clothes. Adds only; no existing data changes.
ALTER TYPE "ShopPlatform" ADD VALUE 'HOSTED';

ALTER TABLE "Shop" ADD COLUMN "storefrontConfig" JSONB;

CREATE TABLE "ShopProduct" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "shopId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "priceLabel" TEXT,
    "category" TEXT,
    "imageKey" TEXT NOT NULL,
    "hidden" BOOLEAN NOT NULL DEFAULT false,
    "sizes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "soldOutSizes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopProduct_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShopProduct_shopId_createdAt_idx" ON "ShopProduct"("shopId", "createdAt");

ALTER TABLE "ShopProduct" ADD CONSTRAINT "ShopProduct_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE ON UPDATE CASCADE;
