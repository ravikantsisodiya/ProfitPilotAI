import { describe, expect, it } from "vitest";
import { DATABASE_PACKAGE_NAME, tenantWhere } from "./index.js";

describe("database package", () => {
  it("exposes its package identity", () => {
    expect(DATABASE_PACKAGE_NAME).toBe("@profitpilot/db");
  });

  it("always scopes tenant-owned queries to the authenticated shop", () => {
    expect(tenantWhere({ shopId: "11111111-1111-1111-1111-111111111111" })).toEqual({
      shopId: "11111111-1111-1111-1111-111111111111",
    });
  });
});
