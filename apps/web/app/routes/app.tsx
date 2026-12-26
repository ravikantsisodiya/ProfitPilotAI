import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  InlineGrid,
  InlineStack,
  Layout,
  Page,
  Text,
} from "@shopify/polaris";
import { BILLING_PLANS, type PlanId } from "@profitpilot/config";
import { createTenantRepositories, tenantWhere } from "@profitpilot/db";
import { APP_NAME, APP_TAGLINE } from "@profitpilot/shared";
import { useLoaderData } from "react-router";
import { prisma } from "../db.server.js";
import { getStoreAlerts } from "../store-insights.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: { request: Request }) {
  const tenant = await requireTenant(request);
  const repos = createTenantRepositories(prisma, tenant);

  const [customers, snapshots, costCount, subscription, usedRequests, alertsSummary] =
    await Promise.all([
      prisma.shopifyCustomer.count({ where: tenantWhere(tenant) }),
      prisma.inventorySnapshot.count({ where: tenantWhere(tenant) }),
      prisma.productCost.count({ where: tenantWhere(tenant) }),
      repos.subscription.get(),
      repos.usage.getAiRequests(),
      getStoreAlerts(tenant),
    ]);

  const planId = (
    Object.keys(BILLING_PLANS).includes(subscription.planId) ? subscription.planId : "FREE"
  ) as PlanId;
  const limit = BILLING_PLANS[planId].aiRequests;

  return {
    products: alertsSummary.totalProducts,
    orders: alertsSummary.totalOrders,
    customers,
    snapshots,
    totalOrderRevenue: alertsSummary.totalOrderRevenue,
    costCount,
    planId,
    usedRequests,
    aiLimit: Number.isFinite(limit) ? limit : null,
    lowInventoryCount: alertsSummary.lowInventoryCount,
    lowMarginCount: alertsSummary.lowMarginCount,
    topAlerts: alertsSummary.alerts.slice(0, 5),
  };
}

export default function AppHome() {
  const metrics = useLoaderData<typeof loader>();
  return (
    <Page title={APP_NAME}>
      <Layout>
        <Layout.Section>
          <InlineStack align="space-between" blockAlign="center">
            <Text as="p" variant="bodyMd">
              {APP_TAGLINE}
            </Text>
            <InlineStack gap="200">
              <Badge tone="success">{`Plan: ${metrics.planId}`}</Badge>
              <Badge tone="info">
                {metrics.aiLimit === null
                  ? `AI Usage: ${metrics.usedRequests} / Unlimited`
                  : `AI Usage: ${metrics.usedRequests} / ${metrics.aiLimit}`}
              </Badge>
            </InlineStack>
          </InlineStack>
        </Layout.Section>

        <Layout.Section>
          <InlineGrid columns={{ xs: 1, sm: 2, md: 4 }} gap="400">
            {[
              ["Products", metrics.products],
              ["Orders", metrics.orders],
              ["Low-stock alerts", metrics.lowInventoryCount],
              ["Inventory snapshots", metrics.snapshots],
            ].map(([label, value]) => (
              <Card key={String(label)}>
                <Text as="p" variant="headingLg">
                  {value}
                </Text>
                <Text as="p" variant="bodySm" tone="subdued">
                  {label}
                </Text>
              </Card>
            ))}
          </InlineGrid>
        </Layout.Section>

        {metrics.topAlerts.length > 0 && (
          <Layout.Section>
            <Card>
              <BlockStack gap="300">
                <InlineStack align="space-between" blockAlign="center">
                  <Text as="h2" variant="headingMd">
                    Needs Attention Today
                  </Text>
                  <Button url="/alerts">View all alerts</Button>
                </InlineStack>
                {metrics.topAlerts.map((alert) => (
                  <Banner
                    key={alert.id}
                    tone={
                      alert.severity === "critical"
                        ? "critical"
                        : alert.severity === "warning"
                          ? "warning"
                          : "info"
                    }
                    title={alert.title}
                  >
                    <Text as="p" variant="bodyMd">
                      {alert.evidence.join(" • ")} — {alert.recommendation}
                    </Text>
                  </Banner>
                ))}
              </BlockStack>
            </Card>
          </Layout.Section>
        )}

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                What should I do next?
              </Text>
              <Text as="p" variant="bodyMd">
                {metrics.products === 0
                  ? "Sync your Shopify products and orders first so ProfitPilot AI has real store evidence. Unsynced metrics are never invented."
                  : `Synced ${metrics.products} products and ${metrics.orders} orders (gross revenue ${metrics.totalOrderRevenue.toFixed(2)}, ${metrics.costCount} variant costs configured, ${metrics.lowInventoryCount} low-inventory alert(s), ${metrics.lowMarginCount} low-margin alert(s)).`}
              </Text>
              <InlineStack gap="200">
                <Button url="/alerts" variant="primary">
                  View alerts
                </Button>
                <Button url="/products">Sync &amp; review products</Button>
                <Button url="/orders">View orders</Button>
                <Button url="/analytics">Profit &amp; pricing</Button>
                <Button url="/ai">AI assistant</Button>
                <Button url="/plans">Change plan</Button>
              </InlineStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
