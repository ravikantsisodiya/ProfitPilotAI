import { Banner, BlockStack, Card, DataTable, Layout, Page, Text } from "@shopify/polaris";
import { tenantWhere } from "@profitpilot/db";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { prisma } from "../db.server.js";
import { syncProducts } from "../sync.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const [products, syncCursor] = await Promise.all([
    prisma.shopifyProduct.findMany({
      where: tenantWhere(tenant),
      include: { variants: { orderBy: { title: "asc" } } },
      orderBy: { updatedAt: "desc" },
      take: 50,
    }),
    prisma.syncCursor.findUnique({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } },
    }),
  ]);

  return {
    lastSyncedAt: syncCursor?.syncedAt ? syncCursor.syncedAt.toISOString() : null,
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
      })),
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    await syncProducts(request);
    return { ok: true as const, syncedAt: new Date().toISOString() };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Product sync failed",
    };
  }
}

export default function ProductsPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const isSyncing = fetcher.state !== "idle";

  const rows = data.products.map((product) => {
    const firstVariant = product.variants[0];
    const priceSummary =
      product.variants.length > 1
        ? `${product.variants.length} variants (from ${firstVariant?.price ?? "0"})`
        : (firstVariant?.price ?? "—");
    const skuSummary =
      product.variants
        .map((variant) => variant.sku)
        .filter((sku) => sku !== "—")
        .join(", ") || "—";

    return [
      product.title,
      product.status,
      String(product.variants.length),
      skuSummary,
      priceSummary,
      new Date(product.updatedAt).toLocaleString(),
    ];
  });

  return (
    <Page
      title="Products"
      primaryAction={{
        content: isSyncing ? "Syncing..." : "Sync products from Shopify",
        loading: isSyncing,
        onAction: () => fetcher.submit({}, { method: "post" }),
      }}
    >
      <Layout>
        {fetcher.data?.ok === true && (
          <Layout.Section>
            <Banner tone="success" title="Product sync completed">
              <Text as="p" variant="bodyMd">
                Synced at {new Date(fetcher.data.syncedAt).toLocaleString()}.
              </Text>
            </Banner>
          </Layout.Section>
        )}
        {fetcher.data?.ok === false && (
          <Layout.Section>
            <Banner tone="critical" title="Product sync failed">
              <Text as="p" variant="bodyMd">
                {fetcher.data.error}
              </Text>
            </Banner>
          </Layout.Section>
        )}
        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="p" variant="bodySm" tone="subdued">
                Last synced:{" "}
                {data.lastSyncedAt ? new Date(data.lastSyncedAt).toLocaleString() : "Never synced"}
              </Text>
              {rows.length === 0 ? (
                <Text as="p" variant="bodyMd">
                  No synced products yet. Add products in your Shopify store admin, then click
                  &ldquo;Sync products from Shopify&rdquo; to load them here for review.
                </Text>
              ) : (
                <DataTable
                  columnContentTypes={["text", "text", "numeric", "text", "text", "text"]}
                  headings={["Title", "Status", "Variants", "SKUs", "Price", "Updated"]}
                  rows={rows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
