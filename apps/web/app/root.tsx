import "@shopify/polaris/build/esm/styles.css";
import { AppProvider as PolarisAppProvider } from "@shopify/polaris";
import enTranslations from "@shopify/polaris/locales/en.json" with { type: "json" };
import type { ComponentProps, ReactNode } from "react";
import { Link, Links, Meta, Outlet, Scripts, ScrollRestoration } from "react-router";

type PolarisLinkProps = ComponentProps<
  NonNullable<ComponentProps<typeof PolarisAppProvider>["linkComponent"]>
>;

function PolarisRouterLink({
  children,
  url,
  external,
  className,
  id,
  style,
  onClick,
  target,
  download,
  "aria-label": ariaLabel,
}: PolarisLinkProps) {
  const sharedProps = {
    ...(className ? { className } : {}),
    ...(id ? { id } : {}),
    ...(style ? { style } : {}),
    ...(onClick ? { onClick } : {}),
    ...(ariaLabel ? { "aria-label": ariaLabel } : {}),
  };

  if (external || /^(https?:|mailto:|tel:)/.test(url)) {
    return (
      <a
        href={url}
        {...sharedProps}
        {...(external ? { target: "_blank" } : target ? { target } : {})}
        {...(download !== undefined ? { download } : {})}
        rel="noopener noreferrer"
      >
        {children}
      </a>
    );
  }

  return (
    <Link to={url} {...sharedProps}>
      {children}
    </Link>
  );
}

export default function AppRoot(): ReactNode {
  return (
    <html lang="en">
      <head>
        <meta charSet="utf-8" />
        <meta name="viewport" content="width=device-width,initial-scale=1" />
        <Meta />
        <Links />
      </head>
      <body>
        <PolarisAppProvider i18n={enTranslations} linkComponent={PolarisRouterLink}>
          <Outlet />
        </PolarisAppProvider>
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}
