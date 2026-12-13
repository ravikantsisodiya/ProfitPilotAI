import type { ActionFunctionArgs } from "react-router";
import { prisma } from "../db.server.js";
import { authenticate } from "../shopify.server.js";

export async function action({ request }: ActionFunctionArgs) {
  const { topic, shop, payload } = await authenticate.webhook(request);

  switch (topic) {
    case "CUSTOMERS_DATA_REQUEST":
      break;
    case "CUSTOMERS_REDACT": {
      const customerEmail =
        typeof payload === "object" && payload !== null && "customer" in payload
          ? (payload as { customer?: { email?: unknown } }).customer?.email
          : undefined;
      if (typeof customerEmail === "string" && customerEmail.length > 0) {
        await prisma.shopifyCustomer.updateMany({
          where: { shop: { shopifyDomain: shop }, email: customerEmail },
          data: { email: null },
        });
      }
      break;
    }
    case "SHOP_REDACT":
      await prisma.shop.deleteMany({ where: { shopifyDomain: shop } });
      break;
    default:
      throw new Response("Unhandled compliance webhook topic", { status: 404 });
  }

  return new Response(null, { status: 200 });
}
