import { prisma } from "./db.server.js";
import { adminGraphql } from "./shopify-graphql.server.js";
import { requireTenant } from "./tenant.server.js";

type ProductsResponse = {
  products: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string;
      title: string;
      status: string;
      updatedAt: string;
      variants: {
        nodes: Array<{
          id: string;
          title: string;
          sku: string | null;
          price: string;
          inventoryItem: {
            id: string;
            inventoryLevels?: {
              nodes: Array<{
                location: { id: string } | null;
                quantities: Array<{ quantity: number }>;
              }>;
            };
          };
        }>;
      };
    }>;
  };
};

type OrdersResponse = {
  orders: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string;
      processedAt: string | null;
      totalPriceSet: {
        shopMoney: { amount: string; currencyCode: string };
      };
    }>;
  };
};

const PRODUCTS_QUERY = `#graphql
query Products($after: String) {
  products(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      status
      updatedAt
      variants(first: 100) {
        nodes {
          id
          title
          sku
          price
          inventoryItem {
            id
            inventoryLevels(first: 10) {
              nodes {
                location { id }
                quantities(names: ["available"]) { quantity }
              }
            }
          }
        }
      }
    }
  }
}`;

const ORDERS_QUERY = `#graphql
query Orders($after: String) {
  orders(first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      processedAt
      totalPriceSet {
        shopMoney { amount currencyCode }
      }
    }
  }
}`;

/** Cursor-paginates product and inventory data with compound tenant keys. */
export async function syncProducts(request: Request) {
  const tenant = await requireTenant(request);
  let after =
    (
      await prisma.syncCursor.findUnique({
        where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } },
      })
    )?.cursor ?? null;

  do {
    const data = await adminGraphql<ProductsResponse>(request, PRODUCTS_QUERY, { after });
    for (const product of data.products.nodes) {
      const stored = await prisma.shopifyProduct.upsert({
        where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: product.id } },
        create: {
          shopId: tenant.shopId,
          shopifyId: product.id,
          title: product.title,
          status: product.status,
          updatedAtShopify: new Date(product.updatedAt),
        },
        update: {
          title: product.title,
          status: product.status,
          updatedAtShopify: new Date(product.updatedAt),
        },
      });
      for (const variant of product.variants.nodes) {
        const storedVariant = await prisma.shopifyVariant.upsert({
          where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: variant.id } },
          create: {
            shopId: tenant.shopId,
            productId: stored.id,
            shopifyId: variant.id,
            title: variant.title,
            sku: variant.sku,
            price: variant.price,
            inventoryItemId: variant.inventoryItem.id,
          },
          update: {
            productId: stored.id,
            title: variant.title,
            sku: variant.sku,
            price: variant.price,
            inventoryItemId: variant.inventoryItem.id,
          },
        });
        const levels = variant.inventoryItem.inventoryLevels?.nodes ?? [];
        for (const level of levels) {
          const available = level.quantities[0]?.quantity ?? 0;
          await prisma.inventorySnapshot.create({
            data: {
              shopId: tenant.shopId,
              variantId: storedVariant.id,
              locationId: level.location?.id ?? null,
              available,
            },
          });
        }
      }
    }
    after = data.products.pageInfo.hasNextPage ? data.products.pageInfo.endCursor : null;
    await prisma.syncCursor.upsert({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } },
      create: { shopId: tenant.shopId, resource: "products", cursor: after, syncedAt: new Date() },
      update: { cursor: after, syncedAt: new Date() },
    });
  } while (after);
}

/** Cursor-paginates order totals without storing unnecessary customer PII. */
export async function syncOrders(request: Request) {
  const tenant = await requireTenant(request);
  let after =
    (
      await prisma.syncCursor.findUnique({
        where: { shopId_resource: { shopId: tenant.shopId, resource: "orders" } },
      })
    )?.cursor ?? null;

  do {
    const data = await adminGraphql<OrdersResponse>(request, ORDERS_QUERY, { after });
    for (const order of data.orders.nodes) {
      await prisma.shopifyOrder.upsert({
        where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: order.id } },
        create: {
          shopId: tenant.shopId,
          shopifyId: order.id,
          currencyCode: order.totalPriceSet.shopMoney.currencyCode,
          totalPrice: order.totalPriceSet.shopMoney.amount,
          processedAt: order.processedAt ? new Date(order.processedAt) : null,
        },
        update: {
          currencyCode: order.totalPriceSet.shopMoney.currencyCode,
          totalPrice: order.totalPriceSet.shopMoney.amount,
          processedAt: order.processedAt ? new Date(order.processedAt) : null,
        },
      });
    }
    after = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
    await prisma.syncCursor.upsert({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "orders" } },
      create: { shopId: tenant.shopId, resource: "orders", cursor: after, syncedAt: new Date() },
      update: { cursor: after, syncedAt: new Date() },
    });
  } while (after);
}
