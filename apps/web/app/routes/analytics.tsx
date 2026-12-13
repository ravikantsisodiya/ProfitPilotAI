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
import {
  assessPricing,
  calculateProfit,
  detectOpportunities,
  evaluateAutomation,
  matchProduct,
} from "@profitpilot/analytics";
import { tenantWhere } from "@profitpilot/db";
import { useState } from "react";
import { type LoaderFunctionArgs, useLoaderData } from "react-router";
import { prisma } from "../db.server.js";
import { requireTenant } from "../tenant.server.js";

export async function loader({ request }: LoaderFunctionArgs) {
  const tenant = await requireTenant(request);
  const [orderSummary, products, productCosts] = await Promise.all([
    prisma.shopifyOrder.aggregate({
      where: tenantWhere(tenant),
      _sum: { totalPrice: true },
      _count: true,
    }),
    prisma.shopifyProduct.findMany({
      where: tenantWhere(tenant),
      include: { variants: { take: 1, include: { cost: true } } },
      take: 25,
      orderBy: { updatedAt: "desc" },
    }),
    prisma.productCost.count({ where: tenantWhere(tenant) }),
  ]);

  const totalRevenue = Number(orderSummary._sum.totalPrice?.toString() ?? "0");
  const storeProfit = calculateProfit({ revenue: totalRevenue });

  return {
    orderCount: orderSummary._count,
    configuredCostsCount: productCosts,
    storeProfit,
    sampleProducts: products.map((product) => ({
      id: product.id,
      title: product.title,
      price: Number(product.variants[0]?.price.toString() ?? "0"),
      cogs: product.variants[0]?.cost ? Number(product.variants[0].cost.cogs.toString()) : null,
    })),
  };
}

export default function AnalyticsPage() {
  const data = useLoaderData<typeof loader>();

  const [revenue, setRevenue] = useState(String(data.storeProfit.netRevenue || 1000));
  const [cogs, setCogs] = useState(
    data.sampleProducts[0]?.cogs !== null && data.sampleProducts[0]?.cogs !== undefined
      ? String(data.sampleProducts[0].cogs)
      : "400",
  );
  const [discounts, setDiscounts] = useState("50");
  const [refunds, setRefunds] = useState("0");
  const [shippingCost, setShippingCost] = useState("60");
  const [paymentFees, setPaymentFees] = useState("30");

  const parsedProfit = calculateProfit({
    revenue: Number(revenue) || 0,
    ...(cogs.trim() !== "" ? { cogs: Number(cogs) || 0 } : {}),
    ...(discounts.trim() !== "" ? { discounts: Number(discounts) || 0 } : {}),
    ...(refunds.trim() !== "" ? { refunds: Number(refunds) || 0 } : {}),
    ...(shippingCost.trim() !== "" ? { shippingCost: Number(shippingCost) || 0 } : {}),
    ...(paymentFees.trim() !== "" ? { paymentFees: Number(paymentFees) || 0 } : {}),
  });

  const defaultPrice =
    data.sampleProducts[0]?.price && data.sampleProducts[0].price > 0
      ? data.sampleProducts[0].price
      : 100;
  const [currentPrice, setCurrentPrice] = useState(String(defaultPrice));
  const [unitCost, setUnitCost] = useState(
    data.sampleProducts[0]?.cogs !== null && data.sampleProducts[0]?.cogs !== undefined
      ? String(data.sampleProducts[0].cogs)
      : "50",
  );
  const [marketPricesText, setMarketPricesText] = useState("85, 90, 95");
  const [minMargin, setMinMargin] = useState("20");
  const [inventoryCount, setInventoryCount] = useState("10");
  const [avgDailySales, setAvgDailySales] = useState("2");
  const [unitsSold, setUnitsSold] = useState("25");
  const [ruleMetric, setRuleMetric] = useState<"inventory" | "margin">("inventory");
  const [ruleThreshold, setRuleThreshold] = useState("15");
  const [ruleValue, setRuleValue] = useState("10");
  const [merchantTitle, setMerchantTitle] = useState(
    data.sampleProducts[0]?.title ?? "Organic Cotton Tee",
  );
  const [competitorTitle, setCompetitorTitle] = useState("Organic Cotton T-Shirt");

  const marketPrices = marketPricesText
    .split(",")
    .map((item) => Number(item.trim()))
    .filter((value) => Number.isFinite(value) && value > 0);

  const pricing = assessPricing({
    currentPrice: Number(currentPrice) || 0,
    ...(unitCost.trim() !== "" ? { cost: Number(unitCost) || 0 } : {}),
    marketPrices,
    minimumMarginPercent: Number(minMargin) || 0,
    conversionStrong: false,
  });

  const opportunities = detectOpportunities({
    inventory: Number(inventoryCount) || 0,
    averageDailySales: Number(avgDailySales) || 0,
    unitsSold: Number(unitsSold) || 0,
    ...(parsedProfit.grossMarginPercent !== null
      ? { grossMarginPercent: parsedProfit.grossMarginPercent }
      : {}),
  });

  const automation = evaluateAutomation(
    {
      metric: ruleMetric,
      operator: "LT",
      threshold: Number(ruleThreshold) || 0,
      action: ruleMetric === "inventory" ? "ALERT" : "CREATE_REVIEW",
    },
    Number(ruleValue) || 0,
  );

  const matchResult = matchProduct({ title: merchantTitle }, { title: competitorTitle });

  return (
    <Page title="Profit, Pricing & Opportunities">
      <Layout>
        <Layout.Section>
          <Card>
            <BlockStack gap="200">
              <Text as="h2" variant="headingMd">
                Synced Store Accounting Snapshot ({data.orderCount} orders,{" "}
                {data.configuredCostsCount} variant costs configured)
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">
                    Net revenue
                  </Text>
                  <Text as="p" variant="headingLg">
                    {data.storeProfit.netRevenue.toFixed(2)}
                  </Text>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">
                    Gross profit
                  </Text>
                  <Text as="p" variant="headingLg">
                    {data.storeProfit.grossProfit === null
                      ? "Unavailable"
                      : data.storeProfit.grossProfit.toFixed(2)}
                  </Text>
                </BlockStack>
                <BlockStack gap="100">
                  <Text as="p" variant="bodySm" tone="subdued">
                    Missing inputs
                  </Text>
                  <Text as="p" variant="bodyMd">
                    {data.storeProfit.unavailableInputs.join(", ") || "None"}
                  </Text>
                </BlockStack>
              </InlineGrid>
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Profit Simulator (@profitpilot/analytics)
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                <TextField
                  label="Revenue"
                  type="number"
                  value={revenue}
                  onChange={setRevenue}
                  autoComplete="off"
                />
                <TextField
                  label="COGS (leave blank for null)"
                  type="number"
                  value={cogs}
                  onChange={setCogs}
                  autoComplete="off"
                />
                <TextField
                  label="Discounts"
                  type="number"
                  value={discounts}
                  onChange={setDiscounts}
                  autoComplete="off"
                />
                <TextField
                  label="Refunds"
                  type="number"
                  value={refunds}
                  onChange={setRefunds}
                  autoComplete="off"
                />
                <TextField
                  label="Shipping cost"
                  type="number"
                  value={shippingCost}
                  onChange={setShippingCost}
                  autoComplete="off"
                />
                <TextField
                  label="Payment fees"
                  type="number"
                  value={paymentFees}
                  onChange={setPaymentFees}
                  autoComplete="off"
                />
              </InlineGrid>
              <InlineStack gap="300">
                <Badge tone="info">{`Net Revenue: ${parsedProfit.netRevenue}`}</Badge>
                <Badge tone={parsedProfit.grossProfit === null ? "warning" : "success"}>
                  {`Gross Profit: ${parsedProfit.grossProfit ?? "null"}`}
                </Badge>
                <Badge>
                  {`Gross Margin: ${parsedProfit.grossMarginPercent === null ? "null" : `${parsedProfit.grossMarginPercent}%`}`}
                </Badge>
              </InlineStack>
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Pricing Assessment &amp; Product Matching
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 2 }} gap="300">
                <TextField
                  label="Current price"
                  type="number"
                  value={currentPrice}
                  onChange={setCurrentPrice}
                  autoComplete="off"
                />
                <TextField
                  label="Unit cost"
                  type="number"
                  value={unitCost}
                  onChange={setUnitCost}
                  autoComplete="off"
                />
                <TextField
                  label="Market prices (comma-separated, >= 3)"
                  value={marketPricesText}
                  onChange={setMarketPricesText}
                  autoComplete="off"
                />
                <TextField
                  label="Minimum margin %"
                  type="number"
                  value={minMargin}
                  onChange={setMinMargin}
                  autoComplete="off"
                />
                <TextField
                  label="Merchant title"
                  value={merchantTitle}
                  onChange={setMerchantTitle}
                  autoComplete="off"
                />
                <TextField
                  label="Competitor title"
                  value={competitorTitle}
                  onChange={setCompetitorTitle}
                  autoComplete="off"
                />
              </InlineGrid>
              <InlineStack gap="200">
                <Badge tone="attention">{`Pricing: ${pricing.status}`}</Badge>
                {pricing.candidatePrice !== null && (
                  <Badge tone="info">{`Candidate Price: ${pricing.candidatePrice.toFixed(2)}`}</Badge>
                )}
                <Badge tone={matchResult.comparable ? "success" : "warning"}>
                  {`Match confidence: ${(matchResult.confidence * 100).toFixed(0)}%`}
                </Badge>
              </InlineStack>
              <Text as="p" variant="bodySm" tone="subdued">
                {pricing.evidence.join(" ")}
              </Text>
            </BlockStack>
          </Card>
        </Layout.Section>

        <Layout.Section>
          <Card>
            <BlockStack gap="300">
              <Text as="h2" variant="headingMd">
                Opportunities &amp; Automation Rules
              </Text>
              <InlineGrid columns={{ xs: 1, sm: 3 }} gap="300">
                <TextField
                  label="Inventory units"
                  type="number"
                  value={inventoryCount}
                  onChange={setInventoryCount}
                  autoComplete="off"
                />
                <TextField
                  label="Avg daily sales"
                  type="number"
                  value={avgDailySales}
                  onChange={setAvgDailySales}
                  autoComplete="off"
                />
                <TextField
                  label="Units sold"
                  type="number"
                  value={unitsSold}
                  onChange={setUnitsSold}
                  autoComplete="off"
                />
                <Select
                  label="Automation metric"
                  options={[
                    { label: "inventory", value: "inventory" },
                    { label: "margin", value: "margin" },
                  ]}
                  value={ruleMetric}
                  onChange={(value) => setRuleMetric(value as "inventory" | "margin")}
                />
                <TextField
                  label="Rule threshold (<)"
                  type="number"
                  value={ruleThreshold}
                  onChange={setRuleThreshold}
                  autoComplete="off"
                />
                <TextField
                  label="Current value"
                  type="number"
                  value={ruleValue}
                  onChange={setRuleValue}
                  autoComplete="off"
                />
              </InlineGrid>
              <InlineStack gap="200">
                <Badge tone={automation.matched ? "warning" : "info"}>
                  {`Automation: ${automation.matched ? automation.action : "NO_MATCH"}`}
                </Badge>
                {opportunities.length === 0 ? (
                  <Badge tone="success">No risk opportunities triggered</Badge>
                ) : (
                  opportunities.map((item) => (
                    <Badge key={item.type} tone={item.severity === "high" ? "critical" : "warning"}>
                      {`${item.type} (${item.severity})`}
                    </Badge>
                  ))
                )}
              </InlineStack>
            </BlockStack>
          </Card>
        </Layout.Section>
      </Layout>
    </Page>
  );
}
