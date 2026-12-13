import {
  Badge,
  Banner,
  BlockStack,
  Button,
  Card,
  DataTable,
  InlineStack,
  Layout,
  Page,
  Select,
  Text,
} from "@shopify/polaris";
import {
  type ActionStatus,
  type AssistantTool,
  authorizeTool,
  transitionAction,
} from "@profitpilot/ai";
import { BILLING_PLANS, mayUseAi, type PlanId } from "@profitpilot/config";
import { createTenantRepositories } from "@profitpilot/db";
import { useState } from "react";
import {
  type ActionFunctionArgs,
  type LoaderFunctionArgs,
  useFetcher,
  useLoaderData,
} from "react-router";
import { prisma } from "../db.server.js";
import { requireTenant } from "../tenant.server.js";

const TOOLS: AssistantTool[] = [
  "get_store_metrics",
  "get_product_metrics",
  "get_inventory_risk",
  "get_opportunities",
  "preview_action",
  "execute_action",
];

const STATUSES: ActionStatus[] = [
  "RECOMMENDED",
  "PREVIEWED",
  "APPROVED",
  "EXECUTING",
  "VERIFIED",
  "FAILED",
];

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const repos = createTenantRepositories(prisma, tenant);
  const [logs, subscription, usedRequests] = await Promise.all([
    repos.audit.list(25),
    repos.subscription.get(),
    repos.usage.getAiRequests(),
  ]);

  const planId = (
    Object.keys(BILLING_PLANS).includes(subscription.planId) ? subscription.planId : "FREE"
  ) as PlanId;
  const limit = BILLING_PLANS[planId].aiRequests;

  return {
    planId,
    usedRequests,
    limit: Number.isFinite(limit) ? limit : null,
    auditLogs: logs.map((entry) => ({
      id: entry.id,
      action: entry.action,
      actorType: entry.actorType,
      resourceType: entry.resourceType,
      createdAt: entry.createdAt.toISOString(),
    })),
  };
}

export async function action({ request }: ActionFunctionArgs) {
  const tenant = await requireTenant(request);
  const repos = createTenantRepositories(prisma, tenant);
  const [subscription, usedRequests] = await Promise.all([
    repos.subscription.get(),
    repos.usage.getAiRequests(),
  ]);
  const planId = (
    Object.keys(BILLING_PLANS).includes(subscription.planId) ? subscription.planId : "FREE"
  ) as PlanId;

  if (!mayUseAi(planId, usedRequests)) {
    return {
      quotaExceeded: true as const,
      allowed: false,
      reason: `Monthly AI quota reached for ${planId} plan. Upgrade in Plans & Billing.`,
    };
  }

  const formData = await request.formData();
  const tool = String(formData.get("tool") ?? "get_store_metrics") as AssistantTool;
  const approvedActionId = String(formData.get("approvedActionId") ?? "").trim() || undefined;
  const decision = authorizeTool(tool, approvedActionId);

  await repos.usage.incrementAiRequests(1);
  await repos.audit.create({
    actorType: "USER",
    action: `AI_TOOL_CHECK:${tool}:${decision.allowed ? "ALLOWED" : "BLOCKED"}`,
    resourceType: "assistant_tool",
    resourceId: approvedActionId ?? null,
    metadata: { allowed: decision.allowed, reason: decision.reason, planId },
  });

  return { quotaExceeded: false as const, ...decision };
}

export default function AiAssistantPage() {
  const data = useLoaderData<typeof loader>();
  const fetcher = useFetcher<typeof action>();
  const [selectedTool, setSelectedTool] = useState<AssistantTool>("execute_action");
  const [approvedId, setApprovedId] = useState("");
  const [currentStatus, setCurrentStatus] = useState<ActionStatus>("RECOMMENDED");
  const [nextStatus, setNextStatus] = useState<ActionStatus>("PREVIEWED");
  const [transitionResult, setTransitionResult] = useState<string>("");

  const toolRows = TOOLS.map((tool) => {
    const withoutApproval = authorizeTool(tool);
    return [
      tool,
      withoutApproval.allowed ? "Read-only (auto-allowed)" : "Write (approval required)",
      withoutApproval.reason,
    ];
  });

  const auditRows = data.auditLogs.map((log) => [
    log.action,
    log.actorType,
    log.resourceType,
    new Date(log.createdAt).toLocaleString(),
  ]);

  function handleTestTransition() {
    try {
      const updated = transitionAction(currentStatus, nextStatus);
      setCurrentStatus(updated);
      setTransitionResult(`Transitioned to ${updated}`);
    } catch (error) {
      setTransitionResult(error instanceof Error ? error.message : "Invalid transition");
    }
  }

  return (
    <Page title="AI Assistant & Guardrails">
      <Layout>
        <Layout.Section>
          <Card>
            <InlineStack align="space-between" blockAlign="center">
              <Text as="p" variant="bodyMd">
                Active Plan: <strong>{data.planId}</strong> (AI quota used:{" "}
                {data.limit === null
                  ? `${data.usedRequests} / Unlimited`
                  : `${data.usedRequests} / ${data.limit}`}
                )
              </Text>
              <Button url="/plans">Change plan</Button>
            </InlineStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Tool Authorization Policy (@profitpilot/ai)
              </Text>
              <DataTable
                columnContentTypes={["text", "text", "text"]}
                headings={["Tool", "Access Policy", "Reason"]}
                rows={toolRows}
              />
              <InlineStack gap="300" blockAlign="end">
                <Select
                  label="Test tool call"
                  options={TOOLS.map((tool) => ({ label: tool, value: tool }))}
                  value={selectedTool}
                  onChange={(value) => setSelectedTool(value as AssistantTool)}
                />
                <Select
                  label="Merchant approval"
                  options={[
                    { label: "Unapproved (no action ID)", value: "" },
                    { label: "Approved (action_123)", value: "action_123" },
                  ]}
                  value={approvedId}
                  onChange={setApprovedId}
                />
                <Button
                  variant="primary"
                  loading={fetcher.state !== "idle"}
                  onClick={() =>
                    fetcher.submit(
                      { tool: selectedTool, approvedActionId: approvedId },
                      { method: "post" },
                    )
                  }
                >
                  Check &amp; log authorization
                </Button>
              </InlineStack>
              {fetcher.data && (
                <Banner tone={fetcher.data.allowed ? "success" : "warning"}>
                  <Text as="p" variant="bodyMd">
                    {fetcher.data.allowed ? "Allowed" : "Blocked"}: {fetcher.data.reason}
                  </Text>
                </Banner>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Action Approval State Machine
              </Text>
              <InlineStack gap="300" blockAlign="end">
                <Badge tone="info">{`Current: ${currentStatus}`}</Badge>
                <Select
                  label="Next state"
                  options={STATUSES.map((status) => ({ label: status, value: status }))}
                  value={nextStatus}
                  onChange={(value) => setNextStatus(value as ActionStatus)}
                />
                <Button onClick={handleTestTransition}>Test transition</Button>
                <Button onClick={() => setCurrentStatus("RECOMMENDED")}>Reset</Button>
              </InlineStack>
              {transitionResult && (
                <Text as="p" variant="bodySm" tone="subdued">
                  {transitionResult}
                </Text>
              )}
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Tenant Audit Log (PostgreSQL)
              </Text>
              {auditRows.length === 0 ? (
                <Text as="p" variant="bodyMd">
                  No audit entries recorded yet. Run a tool authorization check above to record one.
                </Text>
              ) : (
                <DataTable
                  columnContentTypes={["text", "text", "text", "text"]}
                  headings={["Action", "Actor", "Resource", "Timestamp"]}
                  rows={auditRows}
                />
              )}
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
