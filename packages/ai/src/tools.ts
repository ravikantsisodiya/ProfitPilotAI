export type AssistantTool = "get_store_metrics" | "get_product_metrics" | "get_inventory_risk" | "get_opportunities" | "preview_action" | "execute_action";
const writeTools = new Set<AssistantTool>(["preview_action", "execute_action"]);
export function authorizeTool(tool: AssistantTool, approvedActionId?: string) {
  if (!writeTools.has(tool)) return { allowed: true, reason: "Read-only tool" };
  return approvedActionId ? { allowed: true, reason: "Approved action" } : { allowed: false, reason: "Merchant approval is required for write tools" };
}
