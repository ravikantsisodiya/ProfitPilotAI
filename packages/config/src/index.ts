import { z } from "zod";

export { BILLING_PLANS, mayUseAi, type PlanId } from "./billing.js";

const serverEnvironmentSchema = z.object({
  DATABASE_URL: z.string().url(),
  OPENAI_API_KEY: z.string().min(1),
  REDIS_URL: z.string().url(),
  SHOPIFY_API_KEY: z.string().min(1),
  SHOPIFY_API_SECRET: z.string().min(1),
  SHOPIFY_APP_URL: z.string().url(),
  SHOPIFY_SCOPES: z.string().min(1),
  SHOPIFY_SESSION_ENCRYPTION_KEY: z.string().min(43),
});

export type ServerEnvironment = z.infer<typeof serverEnvironmentSchema>;

export function parseServerEnvironment(environment: NodeJS.ProcessEnv): ServerEnvironment {
  // Shopify CLI injects SCOPES rather than SHOPIFY_SCOPES during `shopify app dev`.
  const normalizedEnvironment: NodeJS.ProcessEnv = {
    ...environment,
    SHOPIFY_SCOPES: environment.SHOPIFY_SCOPES || environment.SCOPES,
  };
  return serverEnvironmentSchema.parse(normalizedEnvironment);
}
