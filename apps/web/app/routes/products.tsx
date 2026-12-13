import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  IndexTable,
  InlineGrid,
  InlineStack,
  Layout,
  Link as PolarisLink,
  Page,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { calculateProfit } from "@profitpilot/analytics";
import { createTenantRepositories, tenantWhere } from "@profitpilot/db";
import { useEffect, useMemo, useState } from "react";
import {
  type ActionFunctionArgs,
  Link,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
  useSearchParams,
} from "react-router";
import { prisma } from "../db.server.js";
import { getLatestVariantInventory } from "../store-insights.server.js";
import { syncProducts } from "../sync.server.js";
import { requireTenant } from "../tenant.server.js";

type CostDraft = { cogs: string; shippingCost: string };

function productStatusTone(status: string) {
  if (status === "ACTIVE") return "success" as const;
  if (status === "DRAFT") return "info" as const;
  return "enabled" as const;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const [shop, products, productCursor] = await Promise.all([
    prisma.shop.findUnique({
      where: { id: tenant.shopId },
      select: { shopifyDomain: true },
    }),
    prisma.shopifyProduct.findMany({
      where: tenantWhere(tenant),
      include: {
        variants: {
          orderBy: { title: "asc" },
          include: {
            cost: true,
            snapshots: { orderBy: { capturedAt: "desc" }, take: 20 },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
      take: 100,
    }),
    prisma.syncCursor.findUnique({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "products" } },
    }),
  ]);

  return {
    shopDomain: shop?.shopifyDomain ?? "",
    lastProductsSyncAt: productCursor?.syncedAt ? productCursor.syncedAt.toISOString() : null,
    products: products.map((product) => ({
      id: product.id,
      shopifyId: product.shopifyId,
      numericId: product.shopifyId.split("/").pop() ?? "",
      title: product.title,
      status: product.status,
      updatedAt: (product.updatedAtShopify ?? product.updatedAt).toISOString(),
      variants: product.variants.map((variant) => ({
        id: variant.id,
        title: variant.title,
        sku: variant.sku ?? "—",
        price: variant.price.toString(),
        available: getLatestVariantInventory(variant.snapshots),
        cogs: variant.cost?.cogs.toString() ?? null,
        shippingCost: variant.cost?.shippingCost?.toString() ?? null,
      })),
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const formData = await request.formData();
  const intent = String(formData.get("intent") ?? "sync_products");

  try {
    if (intent === "save_bulk_costs") {
      const tenant = await requireTenant(request);
      const repos = createTenantRepositories(prisma, tenant);
      const rawItems = String(formData.get("items") ?? "[]");
      const parsed = JSON.parse(rawItems) as Array<{
        variantId: string;
        cogs: string;
        shippingCost: string;
      }>;

      if (!Array.isArray(parsed) || parsed.length === 0) {
        return {
          ok: false as const,
          error: "Enter at least one variant COGS value before saving.",
        };
      }

      const validItems: Array<{
        variantId: string;
        cogs: string;
        shippingCost: string | null;
      }> = [];

      for (const entry of parsed) {
        const cogsNum = Number(entry.cogs);
        if (!entry.variantId || !Number.isFinite(cogsNum) || cogsNum < 0) {
          return {
            ok: false as const,
            error: "Every entered COGS value must be a valid non-negative number.",
          };
        }
        const shippingRaw = entry.shippingCost.trim();
        const shippingNum = shippingRaw === "" ? null : Number(shippingRaw);
        if (shippingNum !== null && (!Number.isFinite(shippingNum) || shippingNum < 0)) {
          return {
            ok: false as const,
            error: "Shipping cost must be blank or a non-negative number.",
          };
        }
        validItems.push({
          variantId: entry.variantId,
          cogs: cogsNum.toFixed(4),
          shippingCost: shippingNum === null ? null : shippingNum.toFixed(4),
        });
      }

      await repos.productCosts.upsertMany(validItems);
      await repos.audit.create({
        actorType: "USER",
        action: "PRODUCT_COSTS_BULK_UPDATED",
        resourceType: "product_cost",
        metadata: { updatedCount: validItems.length },
      });
      return {
        ok: true as const,
        message: `Saved COGS/shipping for ${validItems.length} variant(s).`,
      };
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
  const [searchParams] = useSearchParams();
  const isBusy = fetcher.state !== "idle";

  const [searchQuery, setSearchQuery] = useState(searchParams.get("q") ?? "");
  const [filterMode, setFilterMode] = useState<"all" | "low_stock" | "missing_cogs">("all");
  const [bulkCogsFill, setBulkCogsFill] = useState("");
  const [bulkShippingFill, setBulkShippingFill] = useState("");

  useEffect(() => {
    const paramQuery = searchParams.get("q");
    if (paramQuery !== null) {
      setSearchQuery(paramQuery);
    }
  }, [searchParams]);

  const [costDrafts, setCostDrafts] = useState<Record<string, CostDraft>>(() => {
    const initial: Record<string, CostDraft> = {};
    for (const product of data.products) {
      for (const variant of product.variants) {
        initial[variant.id] = {
          cogs: variant.cogs !== null ? String(Number(variant.cogs)) : "",
          shippingCost: variant.shippingCost !== null ? String(Number(variant.shippingCost)) : "",
        };
      }
    }
    return initial;
  });

  const filteredProducts = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.products.filter((product) => {
      const matchesQuery =
        query === "" ||
        product.title.toLowerCase().includes(query) ||
        product.status.toLowerCase().includes(query) ||
        product.variants.some(
          (variant) =>
            variant.title.toLowerCase().includes(query) ||
            variant.sku.toLowerCase().includes(query),
        );

      if (!matchesQuery) return false;
      if (filterMode === "low_stock") {
        return product.variants.some(
          (variant) => variant.available !== null && variant.available < 10,
        );
      }
      if (filterMode === "missing_cogs") {
        return product.variants.some((variant) => variant.cogs === null);
      }
      return true;
    });
  }, [data.products, searchQuery, filterMode]);

  const filteredVariants = useMemo(
    () =>
      filteredProducts.flatMap((product) =>
        product.variants.map((variant) => ({
          ...variant,
          productTitle: product.title,
        })),
      ),
    [filteredProducts],
  );

  const lowStockProducts = data.products.filter((product) =>
    product.variants.some((variant) => variant.available !== null && variant.available < 10),
  );

  function updateDraft(variantId: string, field: keyof CostDraft, value: string) {
    setCostDrafts((previous) => ({
      ...previous,
      [variantId]: {
        cogs: previous[variantId]?.cogs ?? "",
        shippingCost: previous[variantId]?.shippingCost ?? "",
        [field]: value,
      },
    }));
  }

  function applyBulkToFiltered() {
    setCostDrafts((previous) => {
      const next = { ...previous };
      for (const variant of filteredVariants) {
        const current = next[variant.id] ?? { cogs: "", shippingCost: "" };
        next[variant.id] = {
          cogs: bulkCogsFill.trim() !== "" ? bulkCogsFill.trim() : current.cogs,
          shippingCost:
            bulkShippingFill.trim() !== "" ? bulkShippingFill.trim() : current.shippingCost,
        };
      }
      return next;
    });
  }

  function saveBulkCosts() {
    const itemsToSave = filteredVariants
      .map((variant) => {
        const draft = costDrafts[variant.id];
        return {
          variantId: variant.id,
          cogs: draft?.cogs.trim() ?? "",
          shippingCost: draft?.shippingCost.trim() ?? "",
        };
      })
      .filter((entry) => entry.cogs !== "");

    fetcher.submit(
      { intent: "save_bulk_costs", items: JSON.stringify(itemsToSave) },
      { method: "post" },
    );
  }

  return (
    <Page
      title="Products & Inventory"
      primaryAction={{
        content: isBusy ? "Syncing..." : "Sync products & inventory",
        loading: isBusy,
        onAction: () => fetcher.submit({ intent: "sync_products" }, { method: "post" }),
      }}
      secondaryActions={[{ content: "View orders", url: "/orders" }]}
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
        {lowStockProducts.length > 0 && (
          <Layout.Section>
            <Banner
              tone="warning"
              title={`${lowStockProducts.length} product(s) have low inventory (< 10 units)`}
              action={{ content: "Open Alerts", url: "/alerts" }}
            >
              <Text as="p" variant="bodyMd">
                Low-stock products: {lowStockProducts.map((item) => item.title).join(", ")}.
              </Text>
            </Banner>
          </Layout.Section>
        )}

        <Layout.Section>
          <Card padding="0">
            <BlockStack gap="300">
              <div style={{ padding: "16px 16px 0 16px" }}>
                <BlockStack gap="300">
                  <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                    <TextField
                      label="Search products"
                      placeholder="Search by title, variant, SKU, or status..."
                      value={searchQuery}
                      onChange={setSearchQuery}
                      clearButton
                      onClearButtonClick={() => setSearchQuery("")}
                      autoComplete="off"
                    />
                    <Select
                      label="Filter"
                      options={[
                        { label: "All products", value: "all" },
                        { label: "Low stock (< 10 units)", value: "low_stock" },
                        { label: "Missing COGS", value: "missing_cogs" },
                      ]}
                      value={filterMode}
                      onChange={(value) =>
                        setFilterMode(value as "all" | "low_stock" | "missing_cogs")
                      }
                    />
                  </InlineGrid>

                  <Text as="p" variant="bodySm" tone="subdued">
                    Showing {filteredProducts.length} of {data.products.length} products • Last
                    synced:{" "}
                    {data.lastProductsSyncAt
                      ? new Date(data.lastProductsSyncAt).toLocaleString()
                      : "Never"}
                  </Text>
                </BlockStack>
              </div>

              {filteredProducts.length === 0 ? (
                <div style={{ padding: "16px" }}>
                  <Text as="p" variant="bodyMd">
                    {data.products.length === 0
                      ? 'No synced products yet. Add products in your Shopify store admin, then click "Sync products & inventory" to load them here for review.'
                      : "No products match your search or filter."}
                  </Text>
                </div>
              ) : (
                <IndexTable
                  resourceName={{ singular: "product", plural: "products" }}
                  itemCount={filteredProducts.length}
                  selectable={false}
                  headings={[
                    { title: "Product" },
                    { title: "Status" },
                    { title: "Inventory" },
                    { title: "Price" },
                    { title: "COGS & Margin" },
                    { title: "Actions", alignment: "end" },
                  ]}
                >
                  {filteredProducts.map((product, index) => {
                    const firstVariant = product.variants[0];
                    const totalAvailable = product.variants.reduce(
                      (sum, variant) => sum + (variant.available ?? 0),
                      0,
                    );
                    const hasInventory = product.variants.some(
                      (variant) => variant.available !== null,
                    );
                    const configuredVariant = product.variants.find(
                      (variant) => variant.cogs !== null,
                    );
                    const margin =
                      configuredVariant && configuredVariant.cogs !== null
                        ? calculateProfit({
                            revenue: Number(configuredVariant.price),
                            cogs: Number(configuredVariant.cogs),
                            ...(configuredVariant.shippingCost !== null
                              ? { shippingCost: Number(configuredVariant.shippingCost) }
                              : {}),
                          })
                        : null;

                    const adminProductUrl =
                      data.shopDomain && product.numericId
                        ? `https://${data.shopDomain}/admin/products/${product.numericId}`
                        : null;

                    return (
                      <IndexTable.Row id={product.id} key={product.id} position={index}>
                        <IndexTable.Cell>
                          <BlockStack gap="050">
                            <Link to={`/analytics?productId=${product.id}`}>
                              <Text as="span" variant="bodyMd" fontWeight="semibold">
                                {product.title}
                              </Text>
                            </Link>
                            <Text as="span" variant="bodySm" tone="subdued">
                              {`${product.variants.length} variant(s) • SKU: ${firstVariant?.sku ?? "—"}`}
                            </Text>
                          </BlockStack>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Badge tone={productStatusTone(product.status)}>{product.status}</Badge>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          {!hasInventory ? (
                            <Badge>Not tracked</Badge>
                          ) : totalAvailable === 0 ? (
                            <Badge tone="critical">0 in stock</Badge>
                          ) : totalAvailable < 10 ? (
                            <Badge tone="warning">{`${totalAvailable} in stock`}</Badge>
                          ) : (
                            <Badge tone="success">{`${totalAvailable} in stock`}</Badge>
                          )}
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Text as="span" variant="bodyMd">
                            {firstVariant ? Number(firstVariant.price).toFixed(2) : "—"}
                          </Text>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          {configuredVariant?.cogs ? (
                            <BlockStack gap="050">
                              <Text as="span" variant="bodySm">
                                {`COGS: ${Number(configuredVariant.cogs).toFixed(2)}`}
                              </Text>
                              {margin?.grossMarginPercent !== null &&
                                margin?.grossMarginPercent !== undefined && (
                                  <Badge
                                    tone={margin.grossMarginPercent < 20 ? "critical" : "success"}
                                  >
                                    {`Margin: ${margin.grossMarginPercent}%`}
                                  </Badge>
                                )}
                            </BlockStack>
                          ) : (
                            <Badge tone="attention">Needs COGS</Badge>
                          )}
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <InlineStack gap="200" align="end">
                            <Button url={`/analytics?productId=${product.id}`} size="slim">
                              Analyze
                            </Button>
                            {adminProductUrl && (
                              <PolarisLink url={adminProductUrl} external>
                                Admin
                              </PolarisLink>
                            )}
                          </InlineStack>
                        </IndexTable.Cell>
                      </IndexTable.Row>
                    );
                  })}
                </IndexTable>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {filteredVariants.length > 0 && (
          <Layout.Section>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingMd">
                    Bulk COGS &amp; Shipping Cost Editor ({filteredVariants.length} variants shown)
                  </Text>
                  <Button variant="primary" loading={isBusy} onClick={saveBulkCosts}>
                    Save all entered costs
                  </Button>
                </InlineStack>

                <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                  <TextField
                    label="Bulk fill COGS"
                    type="number"
                    placeholder="e.g. 25"
                    value={bulkCogsFill}
                    onChange={setBulkCogsFill}
                    autoComplete="off"
                  />
                  <TextField
                    label="Bulk fill Shipping"
                    type="number"
                    placeholder="e.g. 5"
                    value={bulkShippingFill}
                    onChange={setBulkShippingFill}
                    autoComplete="off"
                  />
                  <BlockStack align="end">
                    <Button onClick={applyBulkToFiltered}>
                      {`Apply to ${filteredVariants.length} shown variant(s)`}
                    </Button>
                  </BlockStack>
                </InlineGrid>

                <BlockStack gap="200">
                  {filteredVariants.slice(0, 50).map((variant) => {
                    const draft = costDrafts[variant.id] ?? { cogs: "", shippingCost: "" };
                    return (
                      <InlineGrid key={variant.id} columns={{ xs: 1, sm: 4 }} gap="200">
                        <BlockStack gap="050">
                          <Text as="p" variant="bodyMd">
                            <strong>{variant.productTitle}</strong> ({variant.title})
                          </Text>
                          <Text as="p" variant="bodySm" tone="subdued">
                            Price: {variant.price} • Stock: {variant.available ?? "—"} • SKU:{" "}
                            {variant.sku}
                          </Text>
                        </BlockStack>
                        <TextField
                          label="Unit COGS"
                          labelHidden
                          placeholder="Unit COGS"
                          type="number"
                          value={draft.cogs}
                          onChange={(value) => updateDraft(variant.id, "cogs", value)}
                          autoComplete="off"
                        />
                        <TextField
                          label="Shipping Cost"
                          labelHidden
                          placeholder="Shipping (optional)"
                          type="number"
                          value={draft.shippingCost}
                          onChange={(value) => updateDraft(variant.id, "shippingCost", value)}
                          autoComplete="off"
                        />
                        <Text as="p" variant="bodySm" tone="subdued">
                          {variant.cogs ? `Saved COGS: ${variant.cogs}` : "Not saved yet"}
                        </Text>
                      </InlineGrid>
                    );
                  })}
                </BlockStack>
              </BlockStack>
            </Card>
          </Layout.Section>
        )}
      </Layout>
    </Page>
  );
}
