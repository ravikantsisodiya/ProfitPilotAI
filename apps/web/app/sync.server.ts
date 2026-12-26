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
          inventoryItem: { id: string } | null;
        }>;
      };
    }>;
  };
};

type InventoryLevelsResponse = {
  nodes: Array<{
    id?: string;
    inventoryLevels?: {
      nodes: Array<{
        location: { id: string } | null;
        quantities: Array<{ quantity: number }>;
      }>;
    };
  } | null>;
};

type OrdersResponse = {
  orders: {
    pageInfo: { hasNextPage: boolean; endCursor: string | null };
    nodes: Array<{
      id: string;
      name: string;
      displayFinancialStatus: string | null;
      displayFulfillmentStatus: string | null;
      processedAt: string | null;
      totalPriceSet: {
        shopMoney: { amount: string; currencyCode: string };
      };
      lineItems: {
        nodes: Array<{
          title: string;
          sku: string | null;
          quantity: number;
          originalUnitPriceSet: {
            shopMoney: { amount: string };
          };
          product: { id: string } | null;
          variant: { id: string } | null;
        }>;
      };
    }>;
  };
};

// Keep nested connections flat so Shopify's GraphQL query cost stays well under the 1000-point limit.
const PRODUCTS_QUERY = `#graphql
query Products($after: String) {
  products(first: 50, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      title
      status
      updatedAt
      variants(first: 50) {
        nodes {
          id
          title
          sku
          price
          inventoryItem { id }
        }
      }
    }
  }
}`;

const INVENTORY_LEVELS_QUERY = `#graphql
query InventoryLevels($ids: [ID!]!) {
  nodes(ids: $ids) {
    ... on InventoryItem {
      id
      inventoryLevels(first: 5) {
        nodes {
          location { id }
          quantities(names: ["available"]) { quantity }
        }
      }
    }
  }
}`;

const ORDERS_QUERY = `#graphql
query Orders($after: String) {
  orders(first: 25, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id
      name
      displayFinancialStatus
      displayFulfillmentStatus
      processedAt
      totalPriceSet {
        shopMoney { amount currencyCode }
      }
      lineItems(first: 15) {
        nodes {
          title
          sku
          quantity
          originalUnitPriceSet {
            shopMoney { amount }
          }
          product { id }
          variant { id }
        }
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
    const variantByInventoryItemId = new Map<string, string>();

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
        const inventoryItemId = variant.inventoryItem?.id ?? null;
        const storedVariant = await prisma.shopifyVariant.upsert({
          where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: variant.id } },
          create: {
            shopId: tenant.shopId,
            productId: stored.id,
            shopifyId: variant.id,
            title: variant.title,
            sku: variant.sku,
            price: variant.price,
            inventoryItemId,
          },
          update: {
            productId: stored.id,
            title: variant.title,
            sku: variant.sku,
            price: variant.price,
            inventoryItemId,
          },
        });
        if (inventoryItemId) {
          variantByInventoryItemId.set(inventoryItemId, storedVariant.id);
        }
      }
    }

    const inventoryItemIds = Array.from(variantByInventoryItemId.keys());
    for (let index = 0; index < inventoryItemIds.length; index += 20) {
      const batch = inventoryItemIds.slice(index, index + 20);
      const levelsData = await adminGraphql<InventoryLevelsResponse>(
        request,
        INVENTORY_LEVELS_QUERY,
        { ids: batch },
      );
      for (const node of levelsData.nodes) {
        if (!node?.id) continue;
        const variantId = variantByInventoryItemId.get(node.id);
        if (!variantId) continue;
        for (const level of node.inventoryLevels?.nodes ?? []) {
          await prisma.inventorySnapshot.create({
            data: {
              shopId: tenant.shopId,
              variantId,
              locationId: level.location?.id ?? null,
              available: level.quantities[0]?.quantity ?? 0,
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

/** Cursor-paginates order totals, statuses, and line items without customer PII. */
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
    const shopifyProductIds = Array.from(
      new Set(
        data.orders.nodes.flatMap((order) =>
          order.lineItems.nodes
            .map((item) => item.product?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ),
    );
    const shopifyVariantIds = Array.from(
      new Set(
        data.orders.nodes.flatMap((order) =>
          order.lineItems.nodes
            .map((item) => item.variant?.id)
            .filter((id): id is string => Boolean(id)),
        ),
      ),
    );

    const [matchedProducts, matchedVariants] = await Promise.all([
      shopifyProductIds.length > 0
        ? prisma.shopifyProduct.findMany({
            where: { shopId: tenant.shopId, shopifyId: { in: shopifyProductIds } },
            select: { id: true, shopifyId: true },
          })
        : Promise.resolve([]),
      shopifyVariantIds.length > 0
        ? prisma.shopifyVariant.findMany({
            where: { shopId: tenant.shopId, shopifyId: { in: shopifyVariantIds } },
            select: { id: true, shopifyId: true },
          })
        : Promise.resolve([]),
    ]);

    const productIdByShopifyId = new Map(matchedProducts.map((item) => [item.shopifyId, item.id]));
    const variantIdByShopifyId = new Map(matchedVariants.map((item) => [item.shopifyId, item.id]));

    for (const order of data.orders.nodes) {
      const storedOrder = await prisma.shopifyOrder.upsert({
        where: { shopId_shopifyId: { shopId: tenant.shopId, shopifyId: order.id } },
        create: {
          shopId: tenant.shopId,
          shopifyId: order.id,
          orderName: order.name,
          financialStatus: order.displayFinancialStatus,
          fulfillmentStatus: order.displayFulfillmentStatus,
          currencyCode: order.totalPriceSet.shopMoney.currencyCode,
          totalPrice: order.totalPriceSet.shopMoney.amount,
          processedAt: order.processedAt ? new Date(order.processedAt) : null,
        },
        update: {
          orderName: order.name,
          financialStatus: order.displayFinancialStatus,
          fulfillmentStatus: order.displayFulfillmentStatus,
          currencyCode: order.totalPriceSet.shopMoney.currencyCode,
          totalPrice: order.totalPriceSet.shopMoney.amount,
          processedAt: order.processedAt ? new Date(order.processedAt) : null,
        },
      });

      await prisma.shopifyOrderLineItem.deleteMany({
        where: { shopId: tenant.shopId, orderId: storedOrder.id },
      });

      if (order.lineItems.nodes.length > 0) {
        await prisma.shopifyOrderLineItem.createMany({
          data: order.lineItems.nodes.map((item) => ({
            shopId: tenant.shopId,
            orderId: storedOrder.id,
            productId: item.product?.id
              ? (productIdByShopifyId.get(item.product.id) ?? null)
              : null,
            variantId: item.variant?.id
              ? (variantIdByShopifyId.get(item.variant.id) ?? null)
              : null,
            shopifyProductId: item.product?.id ?? null,
            shopifyVariantId: item.variant?.id ?? null,
            title: item.title,
            sku: item.sku,
            quantity: item.quantity,
            unitPrice: item.originalUnitPriceSet.shopMoney.amount,
          })),
        });
      }
    }
    after = data.orders.pageInfo.hasNextPage ? data.orders.pageInfo.endCursor : null;
    await prisma.syncCursor.upsert({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "orders" } },
      create: { shopId: tenant.shopId, resource: "orders", cursor: after, syncedAt: new Date() },
      update: { cursor: after, syncedAt: new Date() },
    });
  } while (after);
}
