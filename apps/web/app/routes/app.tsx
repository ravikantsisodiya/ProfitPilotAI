import {
  Badge,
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
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: { request: Request }) {
  const tenant = await requireTenant(request);
  const repos = createTenantRepositories(prisma, tenant);

  const [products, orders, customers, snapshots, orderSum, costCount, subscription, usedRequests] =
    await Promise.all([
      prisma.shopifyProduct.count({ where: tenantWhere(tenant) }),
      prisma.shopifyOrder.count({ where: tenantWhere(tenant) }),
      prisma.shopifyCustomer.count({ where: tenantWhere(tenant) }),
      prisma.inventorySnapshot.count({ where: tenantWhere(tenant) }),
      prisma.shopifyOrder.aggregate({ where: tenantWhere(tenant), _sum: { totalPrice: true } }),
      prisma.productCost.count({ where: tenantWhere(tenant) }),
      repos.subscription.get(),
      repos.usage.getAiRequests(),
    ]);

  const planId = (
    Object.keys(BILLING_PLANS).includes(subscription.planId) ? subscription.planId : "FREE"
  ) as PlanId;
  const limit = BILLING_PLANS[planId].aiRequests;

  return {
    products,
    orders,
    customers,
    snapshots,
    totalOrderRevenue: Number(orderSum._sum.totalPrice?.toString() ?? "0"),
    costCount,
    planId,
    usedRequests,
    aiLimit: Number.isFinite(limit) ? limit : null,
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
              ["Customers", metrics.customers],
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

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                What should I do next?
              </Text>
              <Text as="p" variant="bodyMd">
                {metrics.products === 0
                  ? "Sync your Shopify products and orders first so ProfitPilot AI has real store evidence. Unsynced metrics are never invented."
                  : `Synced ${metrics.products} products and ${metrics.orders} orders (gross revenue ${metrics.totalOrderRevenue.toFixed(2)}, ${metrics.costCount} variant costs configured). Review pricing, profit margins, and plans below.`}
              </Text>
              <InlineStack gap="200">
                <Button url="/products" variant="primary">
                  Sync &amp; review products
                </Button>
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
