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
  Select,
  Text,
  TextField,
} from "@shopify/polaris";
import { BILLING_PLANS, mayUseAi, type PlanId } from "@profitpilot/config";
import { createTenantRepositories, resolveTenantFromShopDomain } from "@profitpilot/db";
import { useState } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { prisma } from "../db.server.js";
import { authenticate } from "../shopify.server.js";

const PLAN_IDS = Object.keys(BILLING_PLANS) as PlanId[];
type PaidShopifyPlan = "STARTER" | "GROWTH" | "PRO";

function isPaidShopifyPlan(planId: PlanId): planId is PaidShopifyPlan {
  return planId === "STARTER" || planId === "GROWTH" || planId === "PRO";
}

function isPlanId(value: string): value is PlanId {
  return PLAN_IDS.includes(value as PlanId);
}

export async function loader({ request }: LoaderFunctionArgs) {
  const { billing, session } = await authenticate.admin(request);
  const tenant = await resolveTenantFromShopDomain(prisma, session.shop);
  const repos = createTenantRepositories(prisma, tenant);
  const isDevMode = process.env.NODE_ENV !== "production";

  let billingApiAvailable = true;
  try {
    const check = await billing.check({ isTest: isDevMode });
    const activeShopifySub = check.appSubscriptions[0];
    if (activeShopifySub && isPlanId(activeShopifySub.name)) {
      await repos.subscription.setPlan({
        planId: activeShopifySub.name,
        status: "ACTIVE",
        shopifySubscriptionId: activeShopifySub.id,
        isTest: activeShopifySub.test,
      });
    }
  } catch {
    billingApiAvailable = false;
  }

  const [subscription, usedRequests] = await Promise.all([
    repos.subscription.get(),
    repos.usage.getAiRequests(),
  ]);

  const activePlanId = isPlanId(subscription.planId) ? subscription.planId : "FREE";

  return {
    activePlanId,
    subscriptionStatus: subscription.status,
    shopifySubscriptionId: subscription.shopifySubscriptionId,
    activatedAt: subscription.activatedAt.toISOString(),
    usedRequests,
    billingApiAvailable,
    isDevMode,
    plans: PLAN_IDS.map((id) => ({
      id,
      monthlyUsd: BILLING_PLANS[id].monthlyUsd,
      aiRequests: Number.isFinite(BILLING_PLANS[id].aiRequests)
        ? BILLING_PLANS[id].aiRequests
        : null,
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const { billing, session } = await authenticate.admin(request);
  const tenant = await resolveTenantFromShopDomain(prisma, session.shop);
  const repos = createTenantRepositories(prisma, tenant);
  const isDevMode = process.env.NODE_ENV !== "production";

  const formData = await request.formData();
  const rawPlan = String(formData.get("planId") ?? "");
  const mode = String(formData.get("mode") ?? "shopify");

  if (!isPlanId(rawPlan)) {
    return { ok: false as const, error: "Invalid plan selected.", canSwitchLocally: false };
  }

  if (rawPlan === "FREE") {
    const current = await repos.subscription.get();
    if (current.shopifySubscriptionId) {
      try {
        await billing.cancel({
          subscriptionId: current.shopifySubscriptionId,
          isTest: isDevMode,
          prorate: true,
        });
      } catch {
        // Proceed to local downgrade if Shopify subscription is already inactive.
      }
    }
    await repos.subscription.setPlan({
      planId: "FREE",
      status: "ACTIVE",
      shopifySubscriptionId: null,
      isTest: isDevMode,
    });
    await repos.audit.create({
      actorType: "USER",
      action: "PLAN_CHANGED:FREE",
      resourceType: "subscription",
      metadata: { planId: "FREE", mode: "downgrade" },
    });
    return { ok: true as const, planId: "FREE" as PlanId, message: "Switched to FREE plan." };
  }

  if (mode === "local") {
    if (!isDevMode) {
      return {
        ok: false as const,
        error: "Local plan switching is disabled in production.",
        canSwitchLocally: false,
      };
    }
    await repos.subscription.setPlan({
      planId: rawPlan,
      status: "ACTIVE",
      shopifySubscriptionId: null,
      isTest: true,
    });
    await repos.audit.create({
      actorType: "USER",
      action: `PLAN_CHANGED_DEV:${rawPlan}`,
      resourceType: "subscription",
      metadata: { planId: rawPlan, mode: "local_dev" },
    });
    return {
      ok: true as const,
      planId: rawPlan,
      message: `Activated ${rawPlan} plan in local dev mode.`,
    };
  }

  if (!isPaidShopifyPlan(rawPlan)) {
    return {
      ok: false as const,
      error: "Enterprise plans require custom provisioning.",
      canSwitchLocally: isDevMode,
    };
  }

  try {
    await billing.request({
      plan: rawPlan,
      isTest: isDevMode,
    });
    return { ok: true as const, planId: rawPlan, message: `Requested ${rawPlan} plan.` };
  } catch (error) {
    if (error instanceof Response) {
      throw error;
    }
    return {
      ok: false as const,
      error: error instanceof Error ? error.message : "Shopify billing request failed.",
      canSwitchLocally: isDevMode,
    };
  }
}

export default function PlansPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const [selectedPlan, setSelectedPlan] = useState<PlanId>(data.activePlanId);
  const [usedRequestsInput, setUsedRequestsInput] = useState(String(data.usedRequests));

  const isSubmitting = fetcher.state !== "idle";
  const quotaAllowed = mayUseAi(selectedPlan, Number(usedRequestsInput) || 0);
  const activePlanConfig = BILLING_PLANS[data.activePlanId];
  const activeQuotaLabel = Number.isFinite(activePlanConfig.aiRequests)
    ? `${data.usedRequests} / ${activePlanConfig.aiRequests.toLocaleString()}`
    : `${data.usedRequests} / Unlimited`;

  function selectPlan(planId: PlanId, mode: "shopify" | "local") {
    fetcher.submit({ planId, mode }, { method: "post" });
  }

  return (
    <Page title="Plans & Billing">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="200">
              <InlineStack align="space-between" blockAlign="center">
                <Text as="h2" variant="headingMd">
                  Current Plan: {data.activePlanId}
                </Text>
                <Badge tone="success">{data.subscriptionStatus}</Badge>
              </InlineStack>
              <Text as="p" variant="bodyMd">
                AI Requests used this month: {activeQuotaLabel}
              </Text>
              {!data.billingApiAvailable && (
                <Text as="p" variant="bodySm" tone="subdued">
                  Shopify Billing API did not return an active subscription in this dev environment;
                  local plan selection is enabled for development testing.
                </Text>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        {fetcher.data?.ok === true && (
          <Layout.Section>
            <Banner tone="success" title="Plan updated">
              <Text as="p" variant="bodyMd">
                {fetcher.data.message}
              </Text>
            </Banner>
          </Layout.Section>
        )}

        {fetcher.data?.ok === false && (
          <Layout.Section>
            <Banner tone="warning" title="Billing notice">
              <Text as="p" variant="bodyMd">
                {fetcher.data.error}
              </Text>
            </Banner>
          </Layout.Section>
        )}

        <Layout.Section>
          <InlineGrid columns={{ xs: 1, sm: 2, md: 3 }} gap="400">
            {data.plans.map((plan) => {
              const isCurrent = plan.id === data.activePlanId;
              return (
                <Card key={plan.id}>
                  <BlockStack gap="300">
                    <InlineStack align="space-between">
                      <Text as="h2" variant="headingMd">
                        {plan.id}
                      </Text>
                      <Badge tone={isCurrent ? "success" : "info"}>
                        {plan.monthlyUsd === null ? "Custom" : `$${plan.monthlyUsd}/mo`}
                      </Badge>
                    </InlineStack>
                    <Text as="p" variant="bodyMd">
                      {plan.aiRequests === null
                        ? "Unlimited AI requests"
                        : `${plan.aiRequests.toLocaleString()} AI requests / month`}
                    </Text>
                    <InlineStack gap="200">
                      {isCurrent ? (
                        <Badge tone="success">Active plan</Badge>
                      ) : plan.id === "FREE" ? (
                        <Button
                          loading={isSubmitting}
                          onClick={() => selectPlan("FREE", "shopify")}
                        >
                          Switch to FREE
                        </Button>
                      ) : plan.id === "ENTERPRISE" ? (
                        data.isDevMode ? (
                          <Button
                            loading={isSubmitting}
                            onClick={() => selectPlan("ENTERPRISE", "local")}
                          >
                            Select in Dev
                          </Button>
                        ) : (
                          <Badge>Contact sales</Badge>
                        )
                      ) : (
                        <>
                          <Button
                            variant="primary"
                            loading={isSubmitting}
                            onClick={() => selectPlan(plan.id, "shopify")}
                          >
                            Select via Shopify
                          </Button>
                          {data.isDevMode && (
                            <Button
                              loading={isSubmitting}
                              onClick={() => selectPlan(plan.id, "local")}
                            >
                              Switch in Dev
                            </Button>
                          )}
                        </>
                      )}
                    </InlineStack>
                  </BlockStack>
                </Card>
              );
            })}
          </InlineGrid>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Quota Simulator (@profitpilot/config)
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                <Select
                  label="Plan"
                  options={PLAN_IDS.map((id) => ({ label: id, value: id }))}
                  value={selectedPlan}
                  onChange={(value) => setSelectedPlan(value as PlanId)}
                />
                <TextField
                  label="Simulated used AI requests"
                  type="number"
                  value={usedRequestsInput}
                  onChange={setUsedRequestsInput}
                  autoComplete="off"
                />
              </InlineGrid>
              <Badge tone={quotaAllowed ? "success" : "critical"}>
                {quotaAllowed ? "AI access allowed" : "Monthly AI quota reached"}
              </Badge>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
