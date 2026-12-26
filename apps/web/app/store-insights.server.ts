import { calculateProfit, evaluateAutomation } from "@profitpilot/analytics";
import { tenantWhere, type TenantContext } from "@profitpilot/db";
import { prisma } from "./db.server.js";

export type StoreAlert = {
  id: string;
  type:
    | "LOW_INVENTORY"
    | "LOW_MARGIN"
    | "MISSING_COST_CONFIG"
    | "ORDER_COST_MISSING"
    | "ORDER_STOCK_PRESSURE";
  severity: "critical" | "warning" | "info";
  title: string;
  productTitle: string;
  variantTitle: string;
  evidence: string[];
  recommendation: string;
  actionUrl: string;
};

export type StoreAlertsSummary = {
  alerts: StoreAlert[];
  lowInventoryCount: number;
  lowMarginCount: number;
  missingCostCount: number;
  totalProducts: number;
  totalOrders: number;
  totalOrderRevenue: number;
};

export function getLatestVariantInventory(
  snapshots: Array<{ locationId: string | null; available: number }>,
): number | null {
  const latestByLocation = new Map<string, number>();
  for (const snapshot of snapshots) {
    const locationKey = snapshot.locationId ?? "default";
    if (!latestByLocation.has(locationKey)) {
      latestByLocation.set(locationKey, snapshot.available);
    }
  }
  if (latestByLocation.size === 0) return null;
  return Array.from(latestByLocation.values()).reduce((sum, quantity) => sum + quantity, 0);
}

/** Evaluates synced inventory, cost, and order rows without fabricating missing metrics. */
export async function getStoreAlerts(tenant: TenantContext): Promise<StoreAlertsSummary> {
  const [products, totalOrders, orderSum] = await Promise.all([
    prisma.shopifyProduct.findMany({
      where: tenantWhere(tenant),
      include: {
        variants: {
          include: {
            cost: true,
            snapshots: {
              orderBy: { capturedAt: "desc" },
              take: 20,
            },
          },
        },
      },
      orderBy: { updatedAt: "desc" },
    }),
    prisma.shopifyOrder.count({ where: tenantWhere(tenant) }),
    prisma.shopifyOrder.aggregate({
      where: tenantWhere(tenant),
      _sum: { totalPrice: true },
    }),
  ]);

  const alerts: StoreAlert[] = [];
  let lowInventoryCount = 0;
  let lowMarginCount = 0;
  let missingCostCount = 0;
  let configuredCostCount = 0;

  for (const product of products) {
    for (const variant of product.variants) {
      const available = getLatestVariantInventory(variant.snapshots);
      if (available !== null) {
        const inventoryRule = evaluateAutomation(
          { metric: "inventory", operator: "LT", threshold: 10, action: "ALERT" },
          available,
        );
        if (inventoryRule.matched) {
          lowInventoryCount += 1;
          alerts.push({
            id: `low-inv-${variant.id}`,
            type: "LOW_INVENTORY",
            severity: available <= 3 ? "critical" : "warning",
            title:
              available === 0
                ? `${product.title} (${variant.title}) is out of stock`
                : `${product.title} (${variant.title}) has low inventory (${available} left)`,
            productTitle: product.title,
            variantTitle: variant.title,
            evidence: [
              `Available inventory: ${available} units`,
              "Automation rule: inventory < 10 triggers ALERT",
              `Current price: ${variant.price.toString()}`,
            ],
            recommendation:
              available === 0
                ? "Restock this variant or mark it unavailable until inventory arrives."
                : "Reorder stock soon and avoid discounting while inventory is low.",
            actionUrl: "/products",
          });
        }
      }

      if (variant.cost) {
        configuredCostCount += 1;
        const profit = calculateProfit({
          revenue: Number(variant.price.toString()),
          cogs: Number(variant.cost.cogs.toString()),
          ...(variant.cost.shippingCost !== null
            ? { shippingCost: Number(variant.cost.shippingCost.toString()) }
            : {}),
        });
        if (profit.grossMarginPercent !== null) {
          const marginRule = evaluateAutomation(
            { metric: "margin", operator: "LT", threshold: 20, action: "CREATE_REVIEW" },
            profit.grossMarginPercent,
          );
          if (marginRule.matched) {
            lowMarginCount += 1;
            alerts.push({
              id: `low-margin-${variant.id}`,
              type: "LOW_MARGIN",
              severity: profit.grossMarginPercent < 10 ? "critical" : "warning",
              title: `${product.title} (${variant.title}) has low margin (${profit.grossMarginPercent}%)`,
              productTitle: product.title,
              variantTitle: variant.title,
              evidence: [
                `Selling price: ${variant.price.toString()}`,
                `Configured COGS: ${variant.cost.cogs.toString()}`,
                `Calculated gross margin: ${profit.grossMarginPercent}% (rule threshold < 20%)`,
              ],
              recommendation: "Review pricing or supplier cost before running discounts.",
              actionUrl: "/analytics",
            });
          }
        }
      } else {
        missingCostCount += 1;
      }
    }
  }

  const totalOrderRevenue = Number(orderSum._sum.totalPrice?.toString() ?? "0");

  if (totalOrders > 0 && lowInventoryCount > 0) {
    alerts.push({
      id: "order-stock-pressure",
      type: "ORDER_STOCK_PRESSURE",
      severity: "warning",
      title: `Active order demand (${totalOrders} order(s)) with ${lowInventoryCount} low-stock variant(s)`,
      productTitle: "Orders & Inventory",
      variantTitle: "Storewide",
      evidence: [
        `Synced orders: ${totalOrders} (gross revenue ${totalOrderRevenue.toFixed(2)})`,
        `Low-inventory variants (< 10 units): ${lowInventoryCount}`,
      ],
      recommendation: "Prioritize restocking low-inventory items that already have order demand.",
      actionUrl: "/products",
    });
  }

  if (totalOrders > 0 && configuredCostCount === 0) {
    alerts.push({
      id: "order-cost-missing",
      type: "ORDER_COST_MISSING",
      severity: "warning",
      title: `Synced ${totalOrders} order(s) (${totalOrderRevenue.toFixed(2)} revenue), but order gross profit is unavailable`,
      productTitle: "Orders & Profit",
      variantTitle: "Cost configuration",
      evidence: [
        `Synced orders: ${totalOrders} with gross revenue ${totalOrderRevenue.toFixed(2)}`,
        "Configured variant COGS: 0",
      ],
      recommendation:
        "Use Bulk COGS & Shipping on the Products page so order profit and low-margin alerts can be computed.",
      actionUrl: "/products",
    });
  }

  if (missingCostCount > 0) {
    alerts.push({
      id: "missing-cost-config",
      type: "MISSING_COST_CONFIG",
      severity: "info",
      title: `${missingCostCount} synced variant(s) do not have COGS configured yet`,
      productTitle: "Store configuration",
      variantTitle: "All unconfigured variants",
      evidence: [
        `${missingCostCount} synced variants have no ProductCost record`,
        "ProfitPilot AI never estimates COGS without merchant input",
      ],
      recommendation: "Add unit COGS on the Products page to unlock margin alerts.",
      actionUrl: "/products",
    });
  }

  // Surface critical alerts before warnings and informational prompts.
  const order = { critical: 0, warning: 1, info: 2 } as const;
  alerts.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    alerts,
    lowInventoryCount,
    lowMarginCount,
    missingCostCount,
    totalProducts: products.length,
    totalOrders,
    totalOrderRevenue,
  };
}
