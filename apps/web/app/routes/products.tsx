import {
  Banner,
  BlockStack,
  Button,
  Card,
  DataTable,
  InlineGrid,
  InlineStack,
  Layout,
  Page,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { createTenantRepositories, tenantWhere } from "@profitpilot/db";
import { useState } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { prisma } from "../db.server.js";
import { syncOrders, syncProducts } from "../sync.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const [products, productCursor, orderCursor, orderCount] = await Promise.all([
    prisma.shopifyProduct.findMany({
      where: tenantWhere(tenant),
      include: {
        variants: {
          orderBy: { title: "asc" },
          include: {
            cost: true,
            snapshots: { orderBy: { capturedAt: "desc" }, take: 1 },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    prisma.syncCursor.findUnique({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } },
    }),
    prisma.syncCursor.findUnique({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "orders" } },
    }),
    prisma.shopifyOrder.count({ where: tenantWhere(tenant) }),
  ]);

  return {
    lastProductsSyncAt: productCursor?.syncedAt ? productCursor.syncedAt.toISOString() : null,
    lastOrdersSyncAt: orderCursor?.syncedAt ? orderCursor.syncedAt.toISOString() : null,
    orderCount,
    products: products.map((product) => ({
      id: product.id,
      shopifyId: product.shopifyId,
      title: product.title,
      status: product.status,
      updatedAt: (product.updatedAtShopify ?? product.updatedAt).toISOString(),
      variants: product.variants.map((variant) => ({
        id: variant.id,
        title: variant.title,
        sku: variant.sku ?? "—",
        price: variant.price.toString(),
        available: variant.snapshots[0]?.available ?? null,
        cogs: variant.cost?.cogs.toString() ?? null,
      })),
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "sync_products");

  try {
    if (intent === "sync_orders") {
      await syncOrders(request);
      return { ok: true as const, message: "Orders synced from Shopify." };
    }
    if (intent === "save_cost") {
      const tenant = await requireTenant(request);
      const repos = createTenantRepositories(prisma, tenant);
      const variantId = String(formData.get("variantId") ?? "");
      const cogs = Number(formData.get("cogs"));
      const shippingRaw = String(formData.get("shippingCost") ?? "").trim();
      const shippingCost = shippingRaw === "" ? null : Number(shippingRaw);
      if (!variantId || !Number.isFinite(cogs) || cogs < 0) {
        return { ok: false as const, error: "Valid variant and non-negative COGS are required." };
      }
      if (shippingCost !== null && (!Number.isFinite(shippingCost) || shippingCost < 0)) {
        return { ok: false as const, error: "Shipping cost must be a non-negative number." };
      }
      await repos.productCosts.upsert({
        variantId,
        cogs: cogs.toFixed(4),
        shippingCost: shippingCost === null ? null : shippingCost.toFixed(4),
      });
      await repos.audit.create({
        actorType: "USER",
        action: "PRODUCT_COST_UPDATED",
        resourceType: "product_cost",
        resourceId: variantId,
        metadata: { cogs, shippingCost },
      });
      return { ok: true as const, message: "Product cost saved." };
    }
    await syncProducts(request);
    return { ok: true as const, message: "Products and inventory synced from Shopify." };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Operation failed",
    };
  }
}

export default function ProductsPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const isBusy = fetcher.state !== "idle";

  const variantOptions = data.products.flatMap((product) =>
    product.variants.map((variant) => ({
      label: `${product.title} — ${variant.title} (${variant.price})`,
      value: variant.id,
    })),
  );

  const [selectedVariantId, setSelectedVariantId] = useState(variantOptions[0]?.value ?? "");
  const [cogsInput, setCogsInput] = useState("");
  const [shippingInput, setShippingInput] = useState("");

  const rows = data.products.map((product) => {
    const firstVariant = product.variants[0];
    const totalAvailable = product.variants.reduce(
      (sum, variant) => sum + (variant.available ?? 0),
      0,
    );
    const hasInventory = product.variants.some((variant) => variant.available !== null);
    const configuredCogs = product.variants.find((variant) => variant.cogs !== null)?.cogs;

    return [
      product.title,
      product.status,
      String(product.variants.length),
      firstVariant?.price ?? "—",
      hasInventory ? String(totalAvailable) : "—",
      configuredCogs ?? "Unconfigured",
      new Date(product.updatedAt).toLocaleString(),
    ];
  });

  return (
    <Page
      title="Products, Inventory & Costs"
      primaryAction={{
        content: isBusy ? "Working..." : "Sync products & inventory",
        loading: isBusy,
        onAction: () => fetcher.submit({ intent: "sync_products" }, { method: "post" }),
      }}
      secondaryActions={[
        {
          content: "Sync orders",
          loading: isBusy,
          onAction: () => fetcher.submit({ intent: "sync_orders" }, { method: "post" }),
        },
      ]}
    >
      <Layout>
        {fetcher.data?.ok === true && (
          <Layout.Section>
            <Banner tone="success" title="Updated">
              <Text as="p" variant="bodyMd">
                {fetcher.data.message}
              </Text>
            </Banner>
          </Layout.Section>
        )}
        {fetcher.data?.ok === false && (
          <Layout.Section>
            <Banner tone="critical" title="Error">
              <Text as="p" variant="bodyMd">
                {fetcher.data.error}
              </Text>
            </Banner>
          </Layout.Section>
        )}

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <InlineStack gap="400">
                <Text as="p" variant="bodySm" tone="subdued">
                  Products synced:{" "}
                  {data.lastProductsSyncAt
                    ? new Date(data.lastProductsSyncAt).toLocaleString()
                    : "Never"}
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  Orders synced ({data.orderCount}):{" "}
                  {data.lastOrdersSyncAt
                    ? new Date(data.lastOrdersSyncAt).toLocaleString()
                    : "Never"}
                </Text>
              </InlineStack>
              {rows.length === 0 ? (
                <Text as="p" variant="bodyMd">
                  No synced products yet. Add products in your Shopify store admin, then click
                  &ldquo;Sync products &amp; inventory&rdquo; to load them here for review.
                </Text>
              ) : (
                <DataTable
                  columnContentTypes={[
                    "text",
                    "text",
                    "numeric",
                    "text",
                    "numeric",
                    "text",
                    "text",
                  ]}
                  headings={[
                    "Title",
                    "Status",
                    "Variants",
                    "Price",
                    "Available",
                    "COGS",
                    "Updated",
                  ]}
                  rows={rows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {variantOptions.length > 0 && (
          <Layout.Section>
            <Card>
              <BlockStack gap="300">
                <Text as="h2" variant="headingMd">
                  Configure Product Cost (COGS &amp; Shipping)
                </Text>
                <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                  <Select
                    label="Product variant"
                    options={variantOptions}
                    value={selectedVariantId}
                    onChange={setSelectedVariantId}
                  />
                  <TextField
                    label="Unit COGS"
                    type="number"
                    value={cogsInput}
                    onChange={setCogsInput}
                    autoComplete="off"
                  />
                  <TextField
                    label="Shipping cost (optional)"
                    type="number"
                    value={shippingInput}
                    onChange={setShippingInput}
                    autoComplete="off"
                  />
                </InlineGrid>
                <InlineStack>
                  <Button
                    variant="primary"
                    loading={isBusy}
                    onClick={() =>
                      fetcher.submit(
                        {
                          intent: "save_cost",
                          variantId: selectedVariantId,
                          cogs: cogsInput,
                          shippingCost: shippingInput,
                        },
                        { method: "post" },
                      )
                    }
                  >
                    Save product cost
                  </Button>
                </InlineStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        )}
      </Layout>
    </Page>
  );
}
