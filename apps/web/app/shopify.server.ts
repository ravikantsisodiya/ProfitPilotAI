import "@shopify/shopify-app-react-router/adapters/node";
import {
  ApiVersion,
  AppDistribution,
  BillingInterval,
  shopifyApp,
} from "@shopify/shopify-app-react-router/server";
import { BILLING_PLANS, parseServerEnvironment } from "@profitpilot/config";
import { EncryptedPrismaSessionStorage } from "@profitpilot/db";
import { prisma } from "./db.server.js";
import { loadWorkspaceEnv } from "./env.server.js";

loadWorkspaceEnv();

const environment = parseServerEnvironment(process.env);

export const shopify = shopifyApp({
  apiKey: environment.SHOPIFY_API_KEY,
  apiSecretKey: environment.SHOPIFY_API_SECRET,
  apiVersion: ApiVersion.July26,
  appUrl: environment.SHOPIFY_APP_URL,
  scopes: environment.SHOPIFY_SCOPES.split(",").map((scope) => scope.trim()),
  sessionStorage: new EncryptedPrismaSessionStorage(
    prisma,
    environment.SHOPIFY_SESSION_ENCRYPTION_KEY,
  ),
  billing: {
    STARTER: {
      lineItems: [
        {
          amount: BILLING_PLANS.STARTER.monthlyUsd!,
          currencyCode: "USD",
          interval: BillingInterval.Every30Days,
        },
      ],
    },
    GROWTH: {
      lineItems: [
        {
          amount: BILLING_PLANS.GROWTH.monthlyUsd!,
          currencyCode: "USD",
          interval: BillingInterval.Every30Days,
        },
      ],
    },
    PRO: {
      lineItems: [
        {
          amount: BILLING_PLANS.PRO.monthlyUsd!,
          currencyCode: "USD",
          interval: BillingInterval.Every30Days,
        },
      ],
    },
  },
  distribution: AppDistribution.AppStore,
  useOnlineTokens: true,
});

export const apiVersion = ApiVersion.July26;
export const addDocumentResponseHeaders = shopify.addDocumentResponseHeaders;
export const login = shopify.login;
export const registerWebhooks = shopify.registerWebhooks;
export const sessionStorage = shopify.sessionStorage;

type AdminAuthResult = Awaited<ReturnType<typeof shopify.authenticate.admin>>;
const adminAuthInFlight = new WeakMap<Request, Promise<AdminAuthResult>>();

/** Deduplicates concurrent authenticate.admin calls across parent/child React Router loaders. */
export const authenticate = {
  ...shopify.authenticate,
  admin(request: Request): Promise<AdminAuthResult> {
    const existing = adminAuthInFlight.get(request);
    if (existing) return existing;
    const promise = shopify.authenticate.admin(request);
    adminAuthInFlight.set(request, promise);
    return promise;
  },
};

export default shopify;
