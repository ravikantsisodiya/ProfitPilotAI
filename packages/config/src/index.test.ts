import { describe, expect, it } from "vitest";
import { parseServerEnvironment } from "./index.js";

describe("parseServerEnvironment", () => {
  it("accepts a complete server-side configuration", () => {
    expect(
      parseServerEnvironment({
        DATABASE_URL: "postgresql://user:password@example.com/profitpilot",
        OPENAI_API_KEY: "test-key",
        REDIS_URL: "redis://localhost:6379",
        SHOPIFY_API_KEY: "key",
        SHOPIFY_API_SECRET: "secret",
        SHOPIFY_APP_URL: "https://profitpilot.example",
        SHOPIFY_SCOPES: "read_products",
        SHOPIFY_SESSION_ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
      }),
    ).toMatchObject({ SHOPIFY_SCOPES: "read_products" });
  });

  it("falls back to Shopify CLI SCOPES when SHOPIFY_SCOPES is unset", () => {
    expect(
      parseServerEnvironment({
        DATABASE_URL: "postgresql://user:password@example.com/profitpilot",
        OPENAI_API_KEY: "test-key",
        REDIS_URL: "redis://localhost:6379",
        SHOPIFY_API_KEY: "key",
        SHOPIFY_API_SECRET: "secret",
        SHOPIFY_APP_URL: "https://profitpilot.example",
        SCOPES: "read_products,read_orders",
        SHOPIFY_SESSION_ENCRYPTION_KEY: "MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY=",
      }),
    ).toMatchObject({ SHOPIFY_SCOPES: "read_products,read_orders" });
  });
});
