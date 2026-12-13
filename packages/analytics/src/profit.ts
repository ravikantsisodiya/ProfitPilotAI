export type Money = number;

export type ProfitInputs = Readonly<{
  revenue: Money;
  cogs?: Money;
  discounts?: Money;
  refunds?: Money;
  shippingCost?: Money;
  paymentFees?: Money;
}>;

export type ProfitMetrics = Readonly<{
  netRevenue: Money;
  grossProfit: Money | null;
  grossMarginPercent: number | null;
  unavailableInputs: string[];
}>;

const rounded = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;

/** Deterministic accounting only; absent costs produce null—not an estimate. */
export function calculateProfit(input: ProfitInputs): ProfitMetrics {
  const discounts = input.discounts ?? 0;
  const refunds = input.refunds ?? 0;
  const netRevenue = rounded(input.revenue - discounts - refunds);
  const unavailableInputs = [
    ...(input.cogs === undefined ? ["COGS"] : []),
    ...(input.shippingCost === undefined ? ["shipping cost"] : []),
    ...(input.paymentFees === undefined ? ["payment fees"] : []),
  ];
  if (input.cogs === undefined) return { netRevenue, grossProfit: null, grossMarginPercent: null, unavailableInputs };
  const grossProfit = rounded(netRevenue - input.cogs - (input.shippingCost ?? 0) - (input.paymentFees ?? 0));
  return { netRevenue, grossProfit, grossMarginPercent: netRevenue === 0 ? null : rounded((grossProfit / netRevenue) * 100), unavailableInputs };
}
