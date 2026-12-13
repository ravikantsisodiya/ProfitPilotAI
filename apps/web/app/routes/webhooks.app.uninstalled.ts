import type { ActionFunctionArgs } from "react-router";
import { authenticate } from "../shopify.server.js";
import { prisma } from "../db.server.js";

export async function action({ request }: ActionFunctionArgs) {
  const { shop } = await authenticate.webhook(request);
  await prisma.shop.updateMany({ where: { shopifyDomain: shop }, data: { uninstalledAt: new Date() } });
  return new Response(null, { status: 200 });
}
