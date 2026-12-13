import "@shopify/shopify-app-react-router/adapters/node";
import { ApiVersion, shopifyApp } from "@shopify/shopify-app-react-router/server";
import { parseServerEnvironment } from "@profitpilot/config";
import { EncryptedPrismaSessionStorage } from "@profitpilot/db";
import { prisma } from "./db.server.js";

const environment = parseServerEnvironment(process.env);

export const shopify = shopifyApp({
  apiKey: environment.SHOPIFY_API_KEY,
  apiSecretKey: environment.SHOPIFY_API_SECRET,
  apiVersion: ApiVersion.July26,
  appUrl: environment.SHOPIFY_APP_URL,
  scopes: environment.SHOPIFY_SCOPES.split(",").map((scope) => scope.trim()),
  sessionStorage: new EncryptedPrismaSessionStorage(prisma, environment.SHOPIFY_SESSION_ENCRYPTION_KEY),
  useOnlineTokens: true,
});

export const authenticate = shopify.authenticate;

export default shopify;

