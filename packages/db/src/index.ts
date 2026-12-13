import { PrismaClient, type Prisma } from "@prisma/client";
import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Session } from "@shopify/shopify-api";
import type { SessionStorage } from "@shopify/shopify-app-session-storage";

export const DATABASE_PACKAGE_NAME = "@profitpilot/db";

export type TenantContext = Readonly<{ shopId: string }>;

type StoredSession = {
  id: string;
  shop: string;
  state: string;
  isOnline: boolean;
  scope?: string;
  expires?: string;
  accessToken?: string | undefined;
  onlineAccessInfo?: unknown | undefined;
};

function crypt(value: string, key: string, decrypt = false) {
  const keyBytes = Buffer.from(key, "base64");
  if (keyBytes.length !== 32)
    throw new Error("SHOPIFY_SESSION_ENCRYPTION_KEY must decode to 32 bytes");
  if (!decrypt) {
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", keyBytes, iv);
    const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
  }
  const input = Buffer.from(value, "base64");
  const decipher = createDecipheriv("aes-256-gcm", keyBytes, input.subarray(0, 12));
  decipher.setAuthTag(input.subarray(12, 28));
  return Buffer.concat([decipher.update(input.subarray(28)), decipher.final()]).toString("utf8");
}

/** Shopify session persistence with AES-256-GCM encrypted token payloads. */
export class EncryptedPrismaSessionStorage implements SessionStorage {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly encryptionKey: string,
  ) {}
  async storeSession(session: Session) {
    const shop = await this.prisma.shop.upsert({
      where: { shopifyDomain: session.shop },
      create: { shopifyDomain: session.shop },
      update: { uninstalledAt: null },
    });
    const payload: StoredSession = {
      id: session.id,
      shop: session.shop,
      state: session.state,
      isOnline: session.isOnline,
    };
    if (session.scope) payload.scope = session.scope;
    if (session.expires) payload.expires = session.expires.toISOString();
    if (session.accessToken) payload.accessToken = session.accessToken;
    if (session.onlineAccessInfo) payload.onlineAccessInfo = session.onlineAccessInfo;
    await this.prisma.shopSession.upsert({
      where: { id: session.id },
      create: {
        id: session.id,
        shopId: shop.id,
        isOnline: session.isOnline,
        accessTokenCiphertext: crypt(session.accessToken ?? "", this.encryptionKey),
        payloadCiphertext: crypt(JSON.stringify(payload), this.encryptionKey),
        scopes: session.scope ?? "",
        expiresAt: session.expires ?? null,
      },
      update: {
        shopId: shop.id,
        isOnline: session.isOnline,
        accessTokenCiphertext: crypt(session.accessToken ?? "", this.encryptionKey),
        payloadCiphertext: crypt(JSON.stringify(payload), this.encryptionKey),
        scopes: session.scope ?? "",
        expiresAt: session.expires ?? null,
      },
    });
    return true;
  }
  async loadSession(id: string) {
    const record = await this.prisma.shopSession.findUnique({ where: { id } });
    if (!record) return undefined;
    const data = JSON.parse(
      crypt(record.payloadCiphertext, this.encryptionKey, true),
    ) as StoredSession;
    return new Session({
      id: data.id,
      shop: data.shop,
      state: data.state,
      isOnline: data.isOnline,
      ...(data.scope ? { scope: data.scope } : {}),
      ...(data.expires ? { expires: new Date(data.expires) } : {}),
      ...(data.accessToken ? { accessToken: data.accessToken } : {}),
      ...(data.onlineAccessInfo
        ? { onlineAccessInfo: data.onlineAccessInfo as NonNullable<Session["onlineAccessInfo"]> }
        : {}),
    });
  }
  async deleteSession(id: string) {
    return (await this.prisma.shopSession.deleteMany({ where: { id } })).count > 0;
  }
  async deleteSessions(ids: string[]) {
    await this.prisma.shopSession.deleteMany({ where: { id: { in: ids } } });
    return true;
  }
  async findSessionsByShop(shop: string) {
    const rows = await this.prisma.shopSession.findMany({
      where: { shop: { shopifyDomain: shop } },
    });
    return Promise.all(rows.map((row) => this.loadSession(row.id))).then((items) =>
      items.filter((item): item is Session => Boolean(item)),
    );
  }
}

export async function resolveTenantFromShopDomain(
  prisma: PrismaClient,
  shopifyDomain: string,
): Promise<TenantContext> {
  const shop = await prisma.shop.findFirstOrThrow({
    where: { shopifyDomain, uninstalledAt: null },
    select: { id: true },
  });
  return { shopId: shop.id };
}

export function tenantWhere(tenant: TenantContext) {
  return { shopId: tenant.shopId };
}

export function currentBillingPeriodKey(date = new Date()): string {
  return date.toISOString().slice(0, 7);
}

/**
 * Creates the only repository surface that application features may use for
 * tenant-owned records. A caller cannot substitute a browser-provided shop ID.
 */
export function createTenantRepositories(prisma: PrismaClient, tenant: TenantContext) {
  return {
    audit: {
      create(input: Omit<Prisma.AuditLogUncheckedCreateInput, "shopId">) {
        return prisma.auditLog.create({ data: { ...input, ...tenantWhere(tenant) } });
      },
      list(limit = 100) {
        return prisma.auditLog.findMany({
          where: tenantWhere(tenant),
          orderBy: { createdAt: "desc" },
          take: Math.min(Math.max(limit, 1), 100),
        });
      },
    },
    sessions: {
      findById(id: string) {
        return prisma.shopSession.findFirst({ where: { id, ...tenantWhere(tenant) } });
      },
      remove(id: string) {
        return prisma.shopSession.deleteMany({ where: { id, ...tenantWhere(tenant) } });
      },
    },
    subscription: {
      async get() {
        const record = await prisma.subscription.findUnique({ where: tenantWhere(tenant) });
        return (
          record ?? {
            shopId: tenant.shopId,
            planId: "FREE",
            status: "ACTIVE" as const,
            shopifySubscriptionId: null,
            isTest: true,
            activatedAt: new Date(0),
            cancelledAt: null,
          }
        );
      },
      setPlan(input: {
        planId: string;
        status?: "ACTIVE" | "CANCELLED" | "PENDING";
        shopifySubscriptionId?: string | null;
        isTest?: boolean;
      }) {
        const status = input.status ?? "ACTIVE";
        const isCancelled = status === "CANCELLED";
        return prisma.subscription.upsert({
          where: tenantWhere(tenant),
          create: {
            shopId: tenant.shopId,
            planId: input.planId,
            status,
            shopifySubscriptionId: input.shopifySubscriptionId ?? null,
            isTest: input.isTest ?? true,
            activatedAt: new Date(),
            cancelledAt: isCancelled ? new Date() : null,
          },
          update: {
            planId: input.planId,
            status,
            shopifySubscriptionId: input.shopifySubscriptionId ?? null,
            isTest: input.isTest ?? true,
            activatedAt: new Date(),
            cancelledAt: isCancelled ? new Date() : null,
          },
        });
      },
    },
    usage: {
      async getAiRequests(periodKey = currentBillingPeriodKey()) {
        const record = await prisma.usageRecord.findUnique({
          where: {
            shopId_metric_periodKey: {
              shopId: tenant.shopId,
              metric: "ai_requests",
              periodKey,
            },
          },
        });
        return record?.quantity ?? 0;
      },
      incrementAiRequests(amount = 1, periodKey = currentBillingPeriodKey()) {
        return prisma.usageRecord.upsert({
          where: {
            shopId_metric_periodKey: {
              shopId: tenant.shopId,
              metric: "ai_requests",
              periodKey,
            },
          },
          create: {
            shopId: tenant.shopId,
            metric: "ai_requests",
            periodKey,
            quantity: Math.max(0, amount),
          },
          update: {
            quantity: { increment: Math.max(0, amount) },
          },
        });
      },
    },
    productCosts: {
      list() {
        return prisma.productCost.findMany({
          where: tenantWhere(tenant),
        });
      },
      async upsert(input: {
        variantId: string;
        cogs: string;
        shippingCost?: string | null;
        paymentFeePercent?: string | null;
      }) {
        await prisma.shopifyVariant.findFirstOrThrow({
          where: { id: input.variantId, ...tenantWhere(tenant) },
          select: { id: true },
        });
        return prisma.productCost.upsert({
          where: {
            shopId_variantId: {
              shopId: tenant.shopId,
              variantId: input.variantId,
            },
          },
          create: {
            shopId: tenant.shopId,
            variantId: input.variantId,
            cogs: input.cogs,
            shippingCost: input.shippingCost ?? null,
            paymentFeePercent: input.paymentFeePercent ?? null,
          },
          update: {
            cogs: input.cogs,
            shippingCost: input.shippingCost ?? null,
            paymentFeePercent: input.paymentFeePercent ?? null,
          },
        });
      },
      async upsertMany(
        items: Array<{
          variantId: string;
          cogs: string;
          shippingCost?: string | null;
          paymentFeePercent?: string | null;
        }>,
      ) {
        if (items.length === 0) return [];
        const uniqueIds = Array.from(new Set(items.map((item) => item.variantId)));
        const ownedVariants = await prisma.shopifyVariant.findMany({
          where: { id: { in: uniqueIds }, ...tenantWhere(tenant) },
          select: { id: true },
        });
        const ownedSet = new Set(ownedVariants.map((variant) => variant.id));
        if (ownedSet.size !== uniqueIds.length) {
          throw new Error("One or more variants do not belong to the authenticated shop");
        }
        return prisma.$transaction(
          items.map((item) =>
            prisma.productCost.upsert({
              where: {
                shopId_variantId: {
                  shopId: tenant.shopId,
                  variantId: item.variantId,
                },
              },
              create: {
                shopId: tenant.shopId,
                variantId: item.variantId,
                cogs: item.cogs,
                shippingCost: item.shippingCost ?? null,
                paymentFeePercent: item.paymentFeePercent ?? null,
              },
              update: {
                cogs: item.cogs,
                shippingCost: item.shippingCost ?? null,
                paymentFeePercent: item.paymentFeePercent ?? null,
              },
            }),
          ),
        );
      },
    },
  };
}
