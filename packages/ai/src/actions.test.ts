import { describe, expect, it } from "vitest";
import { transitionAction } from "./actions.js";
describe("action approvals", () => it("requires approval before execution", () => { expect(() => transitionAction("PREVIEWED", "EXECUTING")).toThrow("Invalid"); expect(transitionAction("APPROVED", "EXECUTING")).toBe("EXECUTING"); }));
