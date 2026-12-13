import { describe, expect, it } from "vitest";
import { assessPricing } from "./pricing.js";
describe("assessPricing", () => it("never proposes below the minimum margin price", () => expect(assessPricing({ currentPrice: 150, cost: 100, marketPrices: [120, 125, 130], minimumMarginPercent: 30, conversionStrong: false }).candidatePrice).toBeCloseTo(142.86, 2)));
