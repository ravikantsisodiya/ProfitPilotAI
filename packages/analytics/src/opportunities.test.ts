import { describe, expect, it } from "vitest";
import { detectOpportunities } from "./opportunities.js";
describe("detectOpportunities", () => it("returns stockout evidence", () => expect(detectOpportunities({ inventory: 20, averageDailySales: 4, unitsSold: 5 })[0]).toMatchObject({ type: "STOCKOUT_RISK", severity: "high" })));
