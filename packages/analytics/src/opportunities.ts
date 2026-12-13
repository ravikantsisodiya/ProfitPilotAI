export type OpportunityType = "STOCKOUT_RISK" | "LOW_MARGIN_HIGH_SALES" | "HIGH_TRAFFIC_LOW_CONVERSION";
export type Opportunity = Readonly<{ type: OpportunityType; severity: "low" | "medium" | "high"; evidence: string[] }>;
export type ProductSignals = Readonly<{ inventory: number; averageDailySales: number; grossMarginPercent?: number; unitsSold: number; visits?: number; conversionRate?: number; baselineConversionRate?: number }>;

export function detectOpportunities(signal: ProductSignals): Opportunity[] {
  const results: Opportunity[] = [];
  const daysRemaining = signal.averageDailySales > 0 ? signal.inventory / signal.averageDailySales : null;
  if (daysRemaining !== null && daysRemaining <= 14) results.push({ type: "STOCKOUT_RISK", severity: daysRemaining <= 7 ? "high" : "medium", evidence: [`Inventory: ${signal.inventory}`, `Average daily sales: ${signal.averageDailySales}`, `Estimated days remaining: ${daysRemaining.toFixed(1)}`] });
  if (signal.grossMarginPercent !== undefined && signal.grossMarginPercent < 20 && signal.unitsSold >= 10) results.push({ type: "LOW_MARGIN_HIGH_SALES", severity: "high", evidence: [`Gross margin: ${signal.grossMarginPercent}%`, `Units sold: ${signal.unitsSold}`] });
  if (signal.visits !== undefined && signal.visits >= 100 && signal.conversionRate !== undefined && signal.baselineConversionRate !== undefined && signal.conversionRate < signal.baselineConversionRate * 0.8) results.push({ type: "HIGH_TRAFFIC_LOW_CONVERSION", severity: "medium", evidence: [`Visits: ${signal.visits}`, `Conversion rate: ${signal.conversionRate}%`, `Baseline conversion rate: ${signal.baselineConversionRate}%`] });
  return results;
}
