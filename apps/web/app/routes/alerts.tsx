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
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { getStoreAlerts } from "../store-insights.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  return getStoreAlerts(tenant);
}

export default function AlertsPage() {
  const summary = useLoaderData<typeof loader>();

  return (
    <Page
      title="Store Alerts"
      primaryAction={{
        content: "Sync products & inventory",
        url: "/products",
      }}
    >
      <Layout>
        <Layout.Section>
          <InlineGrid columns={{ xs: 1, sm: 3 }} gap="400">
            <Card>
              <Text as="p" variant="headingLg">
                {summary.lowInventoryCount}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Low inventory alerts (&lt; 10 units)
              </Text>
            </Card>
            <Card>
              <Text as="p" variant="headingLg">
                {summary.lowMarginCount}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Low margin alerts (&lt; 20%)
              </Text>
            </Card>
            <Card>
              <Text as="p" variant="headingLg">
                {summary.missingCostCount}
              </Text>
              <Text as="p" variant="bodySm" tone="subdued">
                Variants missing COGS
              </Text>
            </Card>
          </InlineGrid>
        </Layout.Section>

        <Layout.Section>
          {summary.totalProducts === 0 ? (
            <Banner tone="info" title="No synced store data yet">
              <Text as="p" variant="bodyMd">
                Sync products and inventory on the Products page to detect stockout and margin
                alerts.
              </Text>
            </Banner>
          ) : summary.alerts.length === 0 ? (
            <Banner tone="success" title="No alerts triggered">
              <Text as="p" variant="bodyMd">
                All synced variants are above the low-inventory threshold (10 units) and minimum
                margin target (20%).
              </Text>
            </Banner>
          ) : (
            <BlockStack gap="300">
              {summary.alerts.map((alert) => (
                <Card key={alert.id}>
                  <BlockStack gap="200">
                    <InlineStack align="space-between" blockAlign="center">
                      <Text as="h2" variant="headingMd">
                        {alert.title}
                      </Text>
                      <Badge
                        tone={
                          alert.severity === "critical"
                            ? "critical"
                            : alert.severity === "warning"
                              ? "warning"
                              : "info"
                        }
                      >
                        {alert.severity.toUpperCase()}
                      </Badge>
                    </InlineStack>
                    <BlockStack gap="100">
                      {alert.evidence.map((line) => (
                        <Text key={line} as="p" variant="bodySm" tone="subdued">
                          • {line}
                        </Text>
                      ))}
                    </BlockStack>
                    <Text as="p" variant="bodyMd">
                      <strong>Recommended action:</strong> {alert.recommendation}
                    </Text>
                    <InlineStack>
                      <Button url={alert.actionUrl}>Open related page</Button>
                    </InlineStack>
                  </BlockStack>
                </Card>
              ))}
            </BlockStack>
          )}
        </Layout.Section>
      </Layout>
    </Page>
  );
}
