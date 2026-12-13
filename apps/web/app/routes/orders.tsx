import {
  Badge,
  Banner,
  BlockStack,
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
import { tenantWhere } from "@profitpilot/db";
import { useMemo, useState } from "react";
import {
  type ActionFunctionArgs,
  Link,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { prisma } from "../db.server.js";
import { getLatestVariantInventory } from "../store-insights.server.js";
import { syncOrders } from "../sync.server.js";
import { requireTenant } from "../tenant.server.js";

function paymentTone(status: string | null) {
  if (!status) return "info" as const;
  if (status === "PAID") return "success" as const;
  if (status === "PENDING" || status === "AUTHORIZED" || status === "PARTIALLY_PAID") {
    return "attention" as const;
  }
  if (status === "REFUNDED" || status === "VOIDED") return "warning" as const;
  return "info" as const;
}

function fulfillmentTone(status: string | null) {
  if (!status) return "info" as const;
  if (status === "FULFILLED") return "success" as const;
  if (status === "UNFULFILLED" || status === "PARTIALLY_FULFILLED") return "attention" as const;
  return "info" as const;
}

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const [shop, orders, orderCursor] = await Promise.all([
    prisma.shop.findUnique({
      where: { id: tenant.shopId },
      select: { shopifyDomain: true },
    }),
    prisma.shopifyOrder.findMany({
      where: tenantWhere(tenant),
      include: {
        lineItems: {
          include: {
            product: { select: { id: true, title: true } },
            variant: {
              include: {
                cost: true,
                snapshots: { orderBy: { capturedAt: "desc" }, take: 20 },
              },
            },
          },
        },
      },
      orderBy: [{ processedAt: "desc" }, { updatedAt: "desc" }],
      take: 100,
    }),
    prisma.syncCursor.findUnique({
      where: { shopId_resource: { shopId: tenant.shopId, resource: "orders" } },
    }),
  ]);

  return {
    shopDomain: shop?.shopifyDomain ?? "",
    lastSyncedAt: orderCursor?.syncedAt ? orderCursor.syncedAt.toISOString() : null,
    orders: orders.map((order) => {
      const numericId = order.shopifyId.split("/").pop() ?? "";
      const items = order.lineItems.map((item) => {
        const available = item.variant ? getLatestVariantInventory(item.variant.snapshots) : null;
        const unitCogs = item.variant?.cost ? Number(item.variant.cost.cogs.toString()) : null;
        const unitShipping =
          item.variant?.cost?.shippingCost !== null &&
          item.variant?.cost?.shippingCost !== undefined
            ? Number(item.variant.cost.shippingCost.toString())
            : 0;
        return {
          id: item.id,
          title: item.title,
          productTitle: item.product?.title ?? item.title,
          productId: item.productId,
          sku: item.sku,
          quantity: item.quantity,
          unitPrice: item.unitPrice.toString(),
          available,
          unitCogs,
          unitShipping,
        };
      });

      const hasAllCosts = items.length > 0 && items.every((item) => item.unitCogs !== null);
      const totalCogs = hasAllCosts
        ? items.reduce((sum, item) => sum + (item.unitCogs ?? 0) * item.quantity, 0)
        : undefined;
      const totalShipping = hasAllCosts
        ? items.reduce((sum, item) => sum + item.unitShipping * item.quantity, 0)
        : undefined;

      const profit = calculateProfit({
        revenue: Number(order.totalPrice.toString()),
        ...(totalCogs !== undefined ? { cogs: totalCogs } : {}),
        ...(totalShipping !== undefined && totalShipping > 0
          ? { shippingCost: totalShipping }
          : {}),
      });

      const hasLowStock = items.some((item) => item.available !== null && item.available < 10);

      let appStatus: "HEALTHY" | "LOW_MARGIN" | "LOW_STOCK_RISK" | "NEEDS_COGS" = "NEEDS_COGS";
      if (profit.grossMarginPercent !== null && profit.grossMarginPercent < 20) {
        appStatus = "LOW_MARGIN";
      } else if (hasLowStock) {
        appStatus = "LOW_STOCK_RISK";
      } else if (profit.grossProfit !== null) {
        appStatus = "HEALTHY";
      }

      return {
        id: order.id,
        numericId,
        orderName: order.orderName ?? `#${numericId}`,
        financialStatus: order.financialStatus ?? "UNKNOWN",
        fulfillmentStatus: order.fulfillmentStatus ?? "UNFULFILLED",
        currencyCode: order.currencyCode,
        totalPrice: order.totalPrice.toString(),
        processedAt: (order.processedAt ?? order.updatedAt).toISOString(),
        grossProfit: profit.grossProfit,
        grossMarginPercent: profit.grossMarginPercent,
        appStatus,
        items,
      };
    }),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  try {
    await syncOrders(request);
    return { ok: true as const, message: "Orders, statuses, and product links synced." };
  } catch (error) {
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Order sync failed",
    };
  }
}

export default function OrdersPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const isSyncing = fetcher.state !== "idle";

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "PAID" | "UNFULFILLED" | "NEEDS_ATTENTION"
  >("all");

  const filteredOrders = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return data.orders.filter((order) => {
      const matchesQuery =
        query === "" ||
        order.orderName.toLowerCase().includes(query) ||
        order.financialStatus.toLowerCase().includes(query) ||
        order.fulfillmentStatus.toLowerCase().includes(query) ||
        order.items.some((item) => item.productTitle.toLowerCase().includes(query));

      if (!matchesQuery) return false;
      if (statusFilter === "PAID") return order.financialStatus === "PAID";
      if (statusFilter === "UNFULFILLED") return order.fulfillmentStatus === "UNFULFILLED";
      if (statusFilter === "NEEDS_ATTENTION") {
        return order.appStatus === "LOW_MARGIN" || order.appStatus === "LOW_STOCK_RISK";
      }
      return true;
    });
  }, [data.orders, searchQuery, statusFilter]);

  const totalRevenue = data.orders.reduce((sum, order) => sum + Number(order.totalPrice), 0);
  const paidCount = data.orders.filter((order) => order.financialStatus === "PAID").length;
  const attentionCount = data.orders.filter(
    (order) => order.appStatus === "LOW_MARGIN" || order.appStatus === "LOW_STOCK_RISK",
  ).length;

  return (
    <Page
      title="Orders"
      primaryAction={{
        content: isSyncing ? "Syncing..." : "Sync orders from Shopify",
        loading: isSyncing,
        onAction: () => fetcher.submit({}, { method: "post" }),
      }}
      secondaryActions={[{ content: "Open Products", url: "/products" }]}
    >
      <Layout>
        {fetcher.data?.ok === true && (
          <Layout.Section>
            <Banner tone="success" title="Orders synced">
              <Text as="p" variant="bodyMd">
                {fetcher.data.message}
              </Text>
            </Banner>
          </Layout.Section>
        )}
        {fetcher.data?.ok === false && (
          <Layout.Section>
            <Banner tone="critical" title="Order sync failed">
              <Text as="p" variant="bodyMd">
                {fetcher.data.error}
              </Text>
            </Banner>
          </Layout.Section>
        )}

        <Layout.Section>
          <InlineGrid columns={{ xs: 1, sm: 3 }} gap="400">
            <Card>
              <Text as="p" variant="headingLg">
                {data.orders.length}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Synced orders ({paidCount} paid)
              </Text>
            </Card>
            <Card>
              <Text as="p" variant="headingLg">
                {totalRevenue.toFixed(2)}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Gross order revenue
              </Text>
            </Card>
            <Card>
              <Text as="p" variant="headingLg">
                {attentionCount}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Orders needing margin / stock review
              </Text>
            </Card>
          </InlineGrid>
        </Layout.Section>

        <Layout.Section>
          <Card padding="0">
            <BlockStack gap="300">
              <div style={{ padding: "16px 16px 0 16px" }}>
                <BlockStack gap="300">
                  <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                    <TextField
                      label="Search orders"
                      placeholder="Search by order #, payment status, fulfillment, or product..."
                      value={searchQuery}
                      onChange={setSearchQuery}
                      clearButton
                      onClearButtonClick={() => setSearchQuery("")}
                      autoComplete="off"
                    />
                    <Select
                      label="Filter orders"
                      options={[
                        { label: "All orders", value: "all" },
                        { label: "Paid orders", value: "PAID" },
                        { label: "Unfulfilled orders", value: "UNFULFILLED" },
                        { label: "Needs app attention (margin / stock)", value: "NEEDS_ATTENTION" },
                      ]}
                      value={statusFilter}
                      onChange={(value) =>
                        setStatusFilter(value as "all" | "PAID" | "UNFULFILLED" | "NEEDS_ATTENTION")
                      }
                    />
                  </InlineGrid>
                  <Text as="p" variant="bodySm" tone="subdued">
                    Last synced:{" "}
                    {data.lastSyncedAt ? new Date(data.lastSyncedAt).toLocaleString() : "Never"} •
                    Showing {filteredOrders.length} of {data.orders.length} orders
                  </Text>
                </BlockStack>
              </div>

              {filteredOrders.length === 0 ? (
                <div style={{ padding: "16px" }}>
                  <Text as="p" variant="bodyMd">
                    {data.orders.length === 0
                      ? 'No synced orders yet. Create an order in Shopify Admin and click "Sync orders from Shopify".'
                      : "No orders match your search or filter."}
                  </Text>
                </div>
              ) : (
                <IndexTable
                  resourceName={{ singular: "order", plural: "orders" }}
                  itemCount={filteredOrders.length}
                  selectable={false}
                  headings={[
                    { title: "Order" },
                    { title: "Date" },
                    { title: "Payment" },
                    { title: "Fulfillment" },
                    { title: "Products (click to open)" },
                    { title: "App Status" },
                    { title: "Total", alignment: "end" },
                  ]}
                >
                  {filteredOrders.map((order, index) => {
                    const adminOrderUrl =
                      data.shopDomain && order.numericId
                        ? `https://${data.shopDomain}/admin/orders/${order.numericId}`
                        : null;

                    return (
                      <IndexTable.Row id={order.id} key={order.id} position={index}>
                        <IndexTable.Cell>
                          {adminOrderUrl ? (
                            <PolarisLink url={adminOrderUrl} external>
                              <Text as="span" variant="bodyMd" fontWeight="semibold">
                                {order.orderName}
                              </Text>
                            </PolarisLink>
                          ) : (
                            <Text as="span" variant="bodyMd" fontWeight="semibold">
                              {order.orderName}
                            </Text>
                          )}
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Text as="span" variant="bodySm" tone="subdued">
                            {new Date(order.processedAt).toLocaleDateString()}
                          </Text>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Badge tone={paymentTone(order.financialStatus)}>
                            {order.financialStatus}
                          </Badge>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Badge tone={fulfillmentTone(order.fulfillmentStatus)}>
                            {order.fulfillmentStatus}
                          </Badge>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          {order.items.length === 0 ? (
                            <Text as="span" variant="bodySm" tone="subdued">
                              Click &ldquo;Sync orders from Shopify&rdquo; to load items
                            </Text>
                          ) : (
                            <BlockStack gap="100">
                              {order.items.map((item) => (
                                <InlineStack key={item.id} gap="100" blockAlign="center">
                                  <Link to={`/products?q=${encodeURIComponent(item.productTitle)}`}>
                                    {item.productTitle}
                                  </Link>
                                  <Text as="span" variant="bodySm" tone="subdued">
                                    × {item.quantity}
                                    {item.available !== null ? ` (Stock: ${item.available})` : ""}
                                  </Text>
                                </InlineStack>
                              ))}
                            </BlockStack>
                          )}
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <BlockStack gap="100">
                            {order.appStatus === "LOW_MARGIN" && (
                              <Badge tone="critical">Low Margin</Badge>
                            )}
                            {order.appStatus === "LOW_STOCK_RISK" && (
                              <Badge tone="warning">Low Stock Risk</Badge>
                            )}
                            {order.appStatus === "HEALTHY" && (
                              <Badge tone="success">Profitable</Badge>
                            )}
                            {order.appStatus === "NEEDS_COGS" && (
                              <Link
                                to={
                                  order.items[0]
                                    ? `/products?q=${encodeURIComponent(order.items[0].productTitle)}`
                                    : "/products"
                                }
                              >
                                <Badge tone="attention">Needs COGS</Badge>
                              </Link>
                            )}
                            {order.grossProfit !== null && (
                              <Text as="span" variant="bodySm" tone="subdued">
                                {`Profit: ${order.grossProfit.toFixed(2)} (${order.grossMarginPercent}%)`}
                              </Text>
                            )}
                          </BlockStack>
                        </IndexTable.Cell>
                        <IndexTable.Cell>
                          <Text as="span" variant="bodyMd" alignment="end" fontWeight="medium">
                            {`${order.currencyCode} ${Number(order.totalPrice).toFixed(2)}`}
                          </Text>
                        </IndexTable.Cell>
                      </IndexTable.Row>
                    );
                  })}
                </IndexTable>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
