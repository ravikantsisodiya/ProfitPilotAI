import { resolveTenantFromShopDomain, type TenantContext } from "@profitpilot/db";
import { authenticate } from "./shopify.server.js";
import { prisma } from "./db.server.js";

/** Resolves tenant identity exclusively from Shopify's verified admin session. */
export async function requireTenant(request: Request): Promise<TenantContext> {
  const { session } = await authenticate.admin(request);
  return resolveTenantFromShopDomain(prisma, session.shop);
}
