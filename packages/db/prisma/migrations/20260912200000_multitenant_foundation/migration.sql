CREATE TYPE "MembershipRole" AS ENUM ('OWNER', 'STAFF', 'AGENCY');
CREATE TYPE "AuditActorType" AS ENUM ('SYSTEM', 'USER', 'SHOPIFY');

CREATE TABLE "User" ("id" UUID NOT NULL, "email" TEXT, "displayName" TEXT, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "User_pkey" PRIMARY KEY ("id"));
CREATE TABLE "Shop" ("id" UUID NOT NULL, "shopifyDomain" TEXT NOT NULL, "shopifyShopId" TEXT, "name" TEXT, "currencyCode" TEXT, "timezone" TEXT, "installedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "uninstalledAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "Shop_pkey" PRIMARY KEY ("id"));
CREATE TABLE "ShopMembership" ("id" UUID NOT NULL, "shopId" UUID NOT NULL, "userId" UUID NOT NULL, "role" "MembershipRole" NOT NULL DEFAULT 'OWNER', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ShopMembership_pkey" PRIMARY KEY ("id"));
CREATE TABLE "ShopSession" ("id" TEXT NOT NULL, "shopId" UUID NOT NULL, "userId" UUID, "isOnline" BOOLEAN NOT NULL DEFAULT false, "accessTokenCiphertext" TEXT NOT NULL, "scopes" TEXT NOT NULL, "expiresAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, CONSTRAINT "ShopSession_pkey" PRIMARY KEY ("id"));
CREATE TABLE "AuditLog" ("id" UUID NOT NULL, "shopId" UUID NOT NULL, "actorUserId" UUID, "actorType" "AuditActorType" NOT NULL, "action" TEXT NOT NULL, "resourceType" TEXT NOT NULL, "resourceId" TEXT, "requestId" TEXT, "metadata" JSONB, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id"));

CREATE UNIQUE INDEX "User_email_key" ON "User"("email");
CREATE UNIQUE INDEX "Shop_shopifyDomain_key" ON "Shop"("shopifyDomain");
CREATE UNIQUE INDEX "Shop_shopifyShopId_key" ON "Shop"("shopifyShopId");
CREATE UNIQUE INDEX "ShopMembership_shopId_userId_key" ON "ShopMembership"("shopId", "userId");
CREATE INDEX "ShopMembership_userId_shopId_idx" ON "ShopMembership"("userId", "shopId");
CREATE INDEX "ShopSession_shopId_isOnline_idx" ON "ShopSession"("shopId", "isOnline");
CREATE INDEX "AuditLog_shopId_createdAt_idx" ON "AuditLog"("shopId", "createdAt");
CREATE INDEX "AuditLog_shopId_resourceType_resourceId_idx" ON "AuditLog"("shopId", "resourceType", "resourceId");

ALTER TABLE "ShopMembership" ADD CONSTRAINT "ShopMembership_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "ShopMembership" ADD CONSTRAINT "ShopMembership_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE;
ALTER TABLE "ShopSession" ADD CONSTRAINT "ShopSession_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "ShopSession" ADD CONSTRAINT "ShopSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE SET NULL;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_shopId_fkey" FOREIGN KEY ("shopId") REFERENCES "Shop"("id") ON DELETE CASCADE;
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorUserId_fkey" FOREIGN KEY ("actorUserId") REFERENCES "User"("id") ON DELETE SET NULL;
