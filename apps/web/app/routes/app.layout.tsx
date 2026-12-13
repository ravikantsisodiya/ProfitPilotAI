import { NavMenu } from "@shopify/app-bridge-react";
import { InlineStack, Button, Box } from "@shopify/polaris";
import { AppProvider } from "@shopify/shopify-app-react-router/react";
import { boundary } from "@shopify/shopify-app-react-router/server";
import {
  type HeadersFunction,
  type LoaderFunctionArgs,
  Outlet,
  useLoaderData,
  useLocation,
  useRouteError,
} from "react-router";
import { authenticate } from "../shopify.server.js";

const NAV_ITEMS = [
  { to: "/", label: "Home" },
  { to: "/alerts", label: "Alerts" },
  { to: "/products", label: "Products" },
  { to: "/orders", label: "Orders" },
  { to: "/analytics", label: "Profit & Pricing" },
  { to: "/ai", label: "AI Assistant" },
  { to: "/plans", label: "Plans" },
] as const;

export async function loader({ request }: LoaderFunctionArgs) {
  await authenticate.admin(request);
  return { apiKey: process.env.SHOPIFY_API_KEY ?? "" };
}

export default function EmbeddedAppLayout() {
  const { apiKey } = useLoaderData<typeof loader>();
  const location = useLocation();

  return (
    <AppProvider embedded apiKey={apiKey}>
      <NavMenu>
        <a href="/" rel="home">
          Home
        </a>
        <a href="/alerts">Alerts</a>
        <a href="/products">Products</a>
        <a href="/orders">Orders</a>
        <a href="/analytics">Profit &amp; Pricing</a>
        <a href="/ai">AI Assistant</a>
        <a href="/plans">Plans</a>
      </NavMenu>
      <Box padding="300" paddingBlockEnd="0">
        <InlineStack gap="200">
          {NAV_ITEMS.map((item) => (
            <Button
              key={item.to}
              url={item.to}
              variant={location.pathname === item.to ? "primary" : "secondary"}
              size="slim"
            >
              {item.label}
            </Button>
          ))}
        </InlineStack>
      </Box>
      <Outlet />
    </AppProvider>
  );
}

export function ErrorBoundary() {
  return boundary.error(useRouteError());
}

export const headers: HeadersFunction = (headersArgs) => {
  return boundary.headers(headersArgs);
};
