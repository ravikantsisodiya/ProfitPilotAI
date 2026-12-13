import { describe, expect, it } from "vitest";
import { APP_NAME, APP_TAGLINE } from "./index.js";

describe("shared application identity", () => {
  it("exports the approved product name and tagline", () => {
    expect(APP_NAME).toBe("ProfitPilot AI");
    expect(APP_TAGLINE).toBe("Your AI Business Manager for Shopify");
  });
});
