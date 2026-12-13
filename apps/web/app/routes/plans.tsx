import {
  Badge,
  BlockStack,
  Card,
  InlineGrid,
  InlineStack,
  Layout,
  Page,
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { BILLING_PLANS, mayUseAi, type PlanId } from "@profitpilot/config";
import { useState } from "react";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { requireTenant } from "../tenant.server.js";

const PLAN_IDS = Object.keys(BILLING_PLANS) as PlanId[];

export async function loader({ request }: LoaderFunctionArgs) {
  await requireTenant(request);
  return {
    plans: PLAN_IDS.map((id) => ({
      id,
      monthlyUsd: BILLING_PLANS[id].monthlyUsd,
      aiRequests: Number.isFinite(BILLING_PLANS[id].aiRequests)
        ? BILLING_PLANS[id].aiRequests
        : null,
    })),
  };
}

export default function PlansPage() {
  const { plans } = useLoaderData<typeof loader>();
  const [selectedPlan, setSelectedPlan] = useState<PlanId>("FREE");
  const [usedRequests, setUsedRequests] = useState("10");

  const allowed = mayUseAi(selectedPlan, Number(usedRequests) || 0);

  return (
    <Page title="Plans & AI Quotas">
      <Layout>
        <Layout.Section>
          <InlineGrid columns={{ xs: 1, sm: 2, md: 3 }} gap="400">
            {plans.map((plan) => (
              <Card key={plan.id}>
                <BlockStack gap="200">
                  <InlineStack align="space-between">
                    <Text as="h2" variant="headingMd">
                      {plan.id}
                    </Text>
                    <Badge tone={plan.id === "PRO" ? "success" : "info"}>
                      {plan.monthlyUsd === null ? "Custom" : `$${plan.monthlyUsd}/mo`}
                    </Badge>
                  </InlineStack>
                  <Text as="p" variant="bodyMd">
                    {plan.aiRequests === null
                      ? "Unlimited AI requests"
                      : `${plan.aiRequests.toLocaleString()} AI requests / month`}
                  </Text>
                </BlockStack>
              </Card>
            ))}
          </InlineGrid>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Quota Check (@profitpilot/config)
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                <Select
                  label="Plan"
                  options={PLAN_IDS.map((id) => ({ label: id, value: id }))}
                  value={selectedPlan}
                  onChange={(value) => setSelectedPlan(value as PlanId)}
                />
                <TextField
                  label="Used AI requests this cycle"
                  type="number"
                  value={usedRequests}
                  onChange={setUsedRequests}
                  autoComplete="off"
                />
              </InlineGrid>
              <Badge tone={allowed ? "success" : "critical"}>
                {allowed ? "AI access allowed" : "Monthly AI quota reached"}
              </Badge>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
