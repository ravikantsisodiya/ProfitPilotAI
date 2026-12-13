import {
  BlockStack,
  Button,
  Card,
  InlineGrid,
  InlineStack,
  Layout,
  Page,
  Text,
} from "@shopify/polaris";
import { APP_NAME, APP_TAGLINE } from "@profitpilot/shared";
import { useLoaderData } from "react-router";
import { prisma } from "../db.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: { request: Request }) {
  const tenant = await requireTenant(request);
  const [products, orders, customers, snapshots] = await Promise.all([
    prisma.shopifyProduct.count({ where: { shopId: tenant.shopId } }),
    prisma.shopifyOrder.count({ where: { shopId: tenant.shopId } }),
    prisma.shopifyCustomer.count({ where: { shopId: tenant.shopId } }),
    prisma.inventorySnapshot.count({ where: { shopId: tenant.shopId } }),
  ]);
  return { products, orders, customers, snapshots };
}

export default function AppHome() {
  const metrics = useLoaderData<typeof loader>();
  return (
    <Page title={APP_NAME}>
      <Layout>
        <Layout.Section>
          <Text as="p" variant="bodyMd">
            {APP_TAGLINE}
          </Text>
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
                Run a product sync to populate evidence-backed business metrics. Revenue, profit,
                opportunities, and AI recommendations remain unavailable until their supporting data
                is synchronized.
              </Text>
              <InlineStack gap="200">
                <Button url="/products" variant="primary">
                  Sync &amp; review products
                </Button>
                <Button url="/analytics">Profit &amp; pricing</Button>
                <Button url="/ai">AI assistant</Button>
                <Button url="/plans">View plans</Button>
              </InlineStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
