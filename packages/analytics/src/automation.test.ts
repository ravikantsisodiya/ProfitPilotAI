import { describe, expect, it } from "vitest";
import { evaluateAutomation } from "./automation.js";
describe("automation", () => it("only creates safe actions", () => expect(evaluateAutomation({ metric: "inventory", operator: "LT", threshold: 10, action: "ALERT" }, 9)).toEqual({ matched: true, action: "ALERT" })));
