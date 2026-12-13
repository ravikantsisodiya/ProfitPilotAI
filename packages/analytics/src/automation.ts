export type AutomationRule = Readonly<{ metric: "inventory" | "margin"; operator: "LT"; threshold: number; action: "ALERT" | "CREATE_REVIEW" }>;
export function evaluateAutomation(rule: AutomationRule, value: number) {
  const matched = rule.operator === "LT" && value < rule.threshold;
  return { matched, action: matched ? rule.action : null };
}
