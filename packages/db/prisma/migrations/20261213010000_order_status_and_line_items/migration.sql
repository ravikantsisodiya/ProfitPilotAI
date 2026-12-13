ALTER TABLE "ShopifyOrder"
  ADD COLUMN "orderName" TEXT,
  ADD COLUMN "financialStatus" TEXT,
  ADD COLUMN "fulfillmentStatus" TEXT;

CREATE TABLE "ShopifyOrderLineItem" (
  "id" UUID NOT NULL,
  "shopId" UUID NOT NULL,
  "orderId" UUID NOT NULL,
  "productId" UUID,
  "variantId" UUID,
  "shopifyProductId" TEXT,
  "shopifyVariantId" TEXT,
  "title" TEXT NOT NULL,
  "sku" TEXT,
  "quantity" INTEGER NOT NULL,
  "unitPrice" DECIMAL(19,4) NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ShopifyOrderLineItem_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ShopifyOrderLineItem_shopId_orderId_idx" ON "ShopifyOrderLineItem"("shopId", "orderId");
CREATE INDEX "ShopifyOrderLineItem_shopId_productId_idx" ON "ShopifyOrderLineItem"("shopId", "productId");

ALTER TABLE "ShopifyOrderLineItem" ADD CONSTRAINT "ShopifyOrderLineItem_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "ShopifyOrderLineItem" ADD CONSTRAINT "ShopifyOrderLineItem_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "ShopifyOrder"("id") ON DELETE CASCADE;
ALTER TABLE "ShopifyOrderLineItem" ADD CONSTRAINT "ShopifyOrderLineItem_productId_fkey" FOREIGN KEY ("productId") REFERENCES "ShopifyProduct"("id") ON DELETE SET NULL;
ALTER TABLE "ShopifyOrderLineItem" ADD CONSTRAINT "ShopifyOrderLineItem_variantId_fkey" FOREIGN KEY ("variantId") REFERENCES "ShopifyVariant"("id") ON DELETE SET NULL;
