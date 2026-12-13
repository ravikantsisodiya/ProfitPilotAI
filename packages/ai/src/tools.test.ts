import { describe, expect, it } from "vitest";
import { authorizeTool } from "./tools.js";
describe("assistant tool policy", () => it("blocks unapproved writes", () => { expect(authorizeTool("get_opportunities").allowed).toBe(true); expect(authorizeTool("execute_action").allowed).toBe(false); }));
