export type PlanId = "FREE" | "STARTER" | "GROWTH" | "PRO" | "ENTERPRISE";
export const BILLING_PLANS: Record<PlanId, { monthlyUsd: number | null; aiRequests: number }> = {
  FREE: { monthlyUsd: 0, aiRequests: 20 }, STARTER: { monthlyUsd: 9, aiRequests: 200 },
  GROWTH: { monthlyUsd: 29, aiRequests: 1_000 }, PRO: { monthlyUsd: 79, aiRequests: 5_000 }, ENTERPRISE: { monthlyUsd: null, aiRequests: Number.POSITIVE_INFINITY },
};
export function mayUseAi(plan: PlanId, usedRequests: number) { return usedRequests < BILLING_PLANS[plan].aiRequests; }
