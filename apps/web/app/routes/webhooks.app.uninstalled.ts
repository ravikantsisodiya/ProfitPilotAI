import type { ActionFunctionArgs } from "react-router";
import { prisma } from "../db.server.js";
import { authenticate } from "../shopify.server.js";

export async function action({ request }: ActionFunctionArgs) {
  const { shop } = await authenticate.webhook(request);
  await prisma.$transaction([
    prisma.shop.updateMany({ where: { shopifyDomain: shop }, data: { uninstalledAt: new Date() } }),
    prisma.shopSession.deleteMany({ where: { shop: { shopifyDomain: shop } } }),
  ]);
  return new Response(null, { status: 200 });
}
