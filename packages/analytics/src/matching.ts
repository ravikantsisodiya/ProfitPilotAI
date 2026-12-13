export type MatchCandidate = Readonly<{ gtin?: string; mpn?: string; brand?: string; title: string; sku?: string; variant?: string }>;
export type ProductMatch = Readonly<{ confidence: number; comparable: boolean; reasons: string[] }>;
const normalized = (value: string | undefined) => value?.trim().toLowerCase() ?? "";
export function matchProduct(merchant: MatchCandidate, competitor: MatchCandidate): ProductMatch {
  if (merchant.gtin && merchant.gtin === competitor.gtin) return { confidence: 1, comparable: true, reasons: ["Exact GTIN match"] };
  if (merchant.mpn && merchant.mpn === competitor.mpn && normalized(merchant.brand) === normalized(competitor.brand)) return { confidence: 0.95, comparable: true, reasons: ["Exact MPN and brand match"] };
  const titleWords = normalized(merchant.title).split(/\s+/).filter(Boolean); const competitorWords = new Set(normalized(competitor.title).split(/\s+/));
  const overlap = titleWords.length ? titleWords.filter((word) => competitorWords.has(word)).length / titleWords.length : 0;
  const brandMatch = normalized(merchant.brand) !== "" && normalized(merchant.brand) === normalized(competitor.brand);
  const variantMatch = normalized(merchant.variant) !== "" && normalized(merchant.variant) === normalized(competitor.variant);
  const confidence = Math.min(0.85, overlap * 0.55 + (brandMatch ? 0.2 : 0) + (variantMatch ? 0.15 : 0));
  return { confidence, comparable: confidence >= 0.8, reasons: [`Title overlap: ${(overlap * 100).toFixed(0)}%`, ...(brandMatch ? ["Brand match"] : []), ...(variantMatch ? ["Variant match"] : [])] };
}
