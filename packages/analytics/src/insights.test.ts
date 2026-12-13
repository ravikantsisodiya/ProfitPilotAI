import { describe, expect, it } from "vitest";
import { createInsight } from "./insights.js";
describe("createInsight", () => it("rejects unsupported claims", () => { expect(() => createInsight({ kind: "FACT", title: "Unsupported", evidence: [], confidence: 1 })).toThrow("evidence"); expect(createInsight({ kind: "RECOMMENDATION", title: "Restock", evidence: ["8 days inventory"], confidence: 0.8, recommendation: "Review reorder" })).toMatchObject({ kind: "RECOMMENDATION" }); }));
