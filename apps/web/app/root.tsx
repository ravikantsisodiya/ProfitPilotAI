import "@shopify/polaris/build/esm/styles.css";
import { AppProvider } from "@shopify/polaris";
import type { ReactNode } from "react";
import { Outlet } from "react-router";

export default function AppRoot(): ReactNode {
  return (
    <AppProvider i18n={{}}>
      <Outlet />
    </AppProvider>
  );
}

