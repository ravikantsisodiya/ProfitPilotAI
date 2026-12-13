import { describe, expect, it } from "vitest";
import { transitionAction } from "../packages/ai/src/actions.js";
import { authorizeTool } from "../packages/ai/src/tools.js";
import { calculateProfit } from "../packages/analytics/src/profit.js";
import { assessPricing } from "../packages/analytics/src/pricing.js";
import { validateExternalUrl } from "../packages/shared/src/security.js";

describe("critical product contracts", () => {
  it("cannot execute an unapproved action", () => {
    expect(authorizeTool("execute_action").allowed).toBe(false);
    expect(() => transitionAction("PREVIEWED", "EXECUTING")).toThrow();
  });
  it("does not manufacture profit or unsafe pricing", () => {
    expect(calculateProfit({ revenue: 100 }).grossProfit).toBeNull();
    expect(assessPricing({ currentPrice: 100, marketPrices: [90, 100], minimumMarginPercent: 20, conversionStrong: false }).status).toBe("INSUFFICIENT_DATA");
  });
  it("rejects internal competitor endpoints", () => expect(() => validateExternalUrl("https://192.168.0.1/data")).toThrow());
});
