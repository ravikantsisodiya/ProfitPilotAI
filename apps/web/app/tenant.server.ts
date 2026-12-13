import { resolveTenantFromShopDomain, type TenantContext } from "@profitpilot/db";
import { prisma } from "./db.server.js";
import { authenticate } from "./shopify.server.js";

/** Resolves tenant identity exclusively from Shopify's verified admin session. */
export async function requireTenant(request: Request): Promise<TenantContext> {
  const { session } = await authenticate.admin(request);
  try {
    return await resolveTenantFromShopDomain(prisma, session.shop);
  } catch {
    // Recover cleanly if a verified session exists right after reinstall before Shop row updates.
    const shop = await prisma.shop.upsert({
      where: { shopifyDomain: session.shop },
      create: { shopifyDomain: session.shop },
      update: { uninstalledAt: null },
      select: { id: true },
    });
    return { shopId: shop.id };
  }
}
