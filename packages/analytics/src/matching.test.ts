import { describe, expect, it } from "vitest";
import { matchProduct } from "./matching.js";
describe("matchProduct", () => it("requires confidence before comparison", () => { expect(matchProduct({ title: "Blue Running Shoe", gtin: "123" }, { title: "Unrelated Shoe", gtin: "123" })).toMatchObject({ confidence: 1, comparable: true }); expect(matchProduct({ title: "Blue Running Shoe" }, { title: "Red Sandal" }).comparable).toBe(false); }));
