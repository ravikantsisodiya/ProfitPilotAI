import { prisma } from "./db.server.js";
import { adminGraphql } from "./shopify-graphql.server.js";
import { requireTenant } from "./tenant.server.js";

type ProductsResponse = {
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string; title: string; status: string; updatedAt: string;
      variants: { nodes: Array<{ id: string; title: string; sku: string | null; price: string; inventoryItem: { id: string } }> };
    }>;
  };
};
const PRODUCTS_QUERY = `#graphql
query Products($after: String) { products(first: 100, after: $after) { pageInfo { hasNextPage endCursor } nodes { id title status updatedAt variants(first: 100) { nodes { id title sku price inventoryItem { id } } } } } }`;

/** Cursor-paginates product data and uses compound tenant keys for every upsert. */
export async function syncProducts(request: Request) {
  const tenant = await requireTenant(request);
  let after = (await prisma.syncCursor.findUnique({ where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } } }))?.cursor ?? null;
  do {
    const data = await adminGraphql<ProductsResponse>(request, PRODUCTS_QUERY, { after });
    for (const product of data.products.nodes) {
      const stored = await prisma.shopifyProduct.upsert({ where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: product.id } }, create: { shopId: tenant.shopId, shopifyId: product.id, title: product.title, status: product.status, updatedAtShopify: new Date(product.updatedAt) }, update: { title: product.title, status: product.status, updatedAtShopify: new Date(product.updatedAt) } });
      for (const variant of product.variants.nodes) await prisma.shopifyVariant.upsert({ where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: variant.id } }, create: { shopId: tenant.shopId, productId: stored.id, shopifyId: variant.id, title: variant.title, sku: variant.sku, price: variant.price, inventoryItemId: variant.inventoryItem.id }, update: { productId: stored.id, title: variant.title, sku: variant.sku, price: variant.price, inventoryItemId: variant.inventoryItem.id } });
    }
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    await prisma.syncCursor.upsert({ where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } }, create: { shopId: tenant.shopId, resource: "products", cursor: after, syncedAt: new Date() }, update: { cursor: after, syncedAt: new Date() } });
  } while (after);
}
