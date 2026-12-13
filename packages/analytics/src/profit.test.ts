import { describe, expect, it } from "vitest";
import { calculateProfit } from "./profit.js";
describe("calculateProfit", () => {
  it("calculates deterministic profit", () => expect(calculateProfit({ revenue: 1000, discounts: 100, refunds: 50, cogs: 400, shippingCost: 25, paymentFees: 20 })).toMatchObject({ netRevenue: 850, grossProfit: 405, grossMarginPercent: 47.65 }));
  it("does not invent absent costs", () => expect(calculateProfit({ revenue: 100 })).toMatchObject({ grossProfit: null, unavailableInputs: expect.arrayContaining(["COGS"]) }));
});
