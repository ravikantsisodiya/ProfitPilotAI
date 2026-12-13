export type ActionStatus = "RECOMMENDED" | "PREVIEWED" | "APPROVED" | "EXECUTING" | "VERIFIED" | "FAILED";
const transitions: Record<ActionStatus, ActionStatus[]> = { RECOMMENDED: ["PREVIEWED"], PREVIEWED: ["APPROVED"], APPROVED: ["EXECUTING"], EXECUTING: ["VERIFIED", "FAILED"], VERIFIED: [], FAILED: [] };
export function transitionAction(current: ActionStatus, next: ActionStatus): ActionStatus {
  if (!transitions[current].includes(next)) throw new Error(`Invalid action transition: ${current} → ${next}`);
  return next;
}
