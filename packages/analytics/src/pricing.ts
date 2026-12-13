export type PricingInput = Readonly<{ currentPrice: number; cost?: number; marketPrices: number[]; minimumMarginPercent: number; conversionStrong: boolean }>;
export type PricingAssessment = Readonly<{ status: "POTENTIALLY_OVERPRICED" | "POTENTIALLY_UNDERPRICED" | "CORRECTLY_PRICED" | "INSUFFICIENT_DATA"; marketMedian: number | null; pricePosition: number | null; candidatePrice: number | null; evidence: string[] }>;
const median = (values: number[]) => { const ordered = [...values].sort((a, b) => a - b); const mid = Math.floor(ordered.length / 2); return ordered.length % 2 ? ordered[mid]! : (ordered[mid - 1]! + ordered[mid]!) / 2; };
export function assessPricing(input: PricingInput): PricingAssessment {
  if (!input.cost || input.marketPrices.length < 3) return { status: "INSUFFICIENT_DATA", marketMedian: null, pricePosition: null, candidatePrice: null, evidence: ["At least three competitor prices and product cost are required."] };
  const marketMedian = median(input.marketPrices); const pricePosition = (input.currentPrice - marketMedian) / marketMedian;
  const minimumPrice = input.cost / (1 - input.minimumMarginPercent / 100);
  if (pricePosition > 0.08 && !input.conversionStrong) return { status: "POTENTIALLY_OVERPRICED", marketMedian, pricePosition, candidatePrice: Math.max(marketMedian, minimumPrice), evidence: [`Current price is ${(pricePosition * 100).toFixed(1)}% above market median.`, `Minimum margin price is ${minimumPrice.toFixed(2)}.`] };
  if (pricePosition < -0.08) return { status: "POTENTIALLY_UNDERPRICED", marketMedian, pricePosition, candidatePrice: null, evidence: [`Current price is ${Math.abs(pricePosition * 100).toFixed(1)}% below market median.`] };
  return { status: "CORRECTLY_PRICED", marketMedian, pricePosition, candidatePrice: null, evidence: ["Current price is within 8% of market median or conversion is strong."] };
}
