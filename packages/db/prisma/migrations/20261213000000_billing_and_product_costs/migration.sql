CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'CANCELLED', 'PENDING');

CREATE TABLE "Subscription" (
  "id" UUID NOT NULL,
  "shopId" UUID NOT NULL,
  "planId" TEXT NOT NULL DEFAULT 'FREE',
  "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "shopifySubscriptionId" TEXT,
  "isTest" BOOLEAN NOT NULL DEFAULT true,
  "activatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "cancelledAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Subscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UsageRecord" (
  "id" UUID NOT NULL,
  "shopId" UUID NOT NULL,
  "metric" TEXT NOT NULL,
  "periodKey" TEXT NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "UsageRecord_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ProductCost" (
  "id" UUID NOT NULL,
  "shopId" UUID NOT NULL,
  "variantId" UUID NOT NULL,
  "cogs" DECIMAL(19,4) NOT NULL,
  "shippingCost" DECIMAL(19,4),
  "paymentFeePercent" DECIMAL(5,2),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ProductCost_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Subscription_shopId_key" ON "Subscription"("shopId");
CREATE INDEX "Subscription_planId_status_idx" ON "Subscription"("planId", "status");
CREATE UNIQUE INDEX "UsageRecord_shopId_metric_periodKey_key" ON "UsageRecord"("shopId", "metric", "periodKey");
CREATE INDEX "UsageRecord_shopId_periodKey_idx" ON "UsageRecord"("shopId", "periodKey");
CREATE UNIQUE INDEX "ProductCost_variantId_key" ON "ProductCost"("variantId");
CREATE UNIQUE INDEX "ProductCost_shopId_variantId_key" ON "ProductCost"("shopId", "variantId");

ALTER TABLE "Subscription" ADD CONSTRAINT "Subscription_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "UsageRecord" ADD CONSTRAINT "UsageRecord_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "ProductCost" ADD CONSTRAINT "ProductCost_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "ProductCost" ADD CONSTRAINT "ProductCost_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ShopifyVariant"("id") ON DELETE CASCADE;
