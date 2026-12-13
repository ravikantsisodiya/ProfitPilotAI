export type InsightKind = "FACT" | "OBSERVATION" | "PREDICTION" | "RECOMMENDATION";
export type Insight = Readonly<{ kind: InsightKind; title: string; evidence: string[]; confidence: number; recommendation?: string }>;
export function createInsight(insight: Insight): Insight {
  if (!insight.evidence.length) throw new Error("Insights require evidence");
  if (insight.confidence < 0 || insight.confidence > 1) throw new Error("Confidence must be between 0 and 1");
  if (insight.kind === "RECOMMENDATION" && !insight.recommendation) throw new Error("Recommendations require an action");
  return insight;
}
