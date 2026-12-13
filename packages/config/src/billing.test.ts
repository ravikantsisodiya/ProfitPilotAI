import { describe, expect, it } from "vitest";
import { mayUseAi } from "./billing.js";
describe("billing limits", () => it("enforces configured limits", () => { expect(mayUseAi("FREE", 19)).toBe(true); expect(mayUseAi("FREE", 20)).toBe(false); }));
