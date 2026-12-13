import type { ActionFunctionArgs } from "react-router";
import { syncProducts } from "../sync.server.js";
export async function action({ request }: ActionFunctionArgs) { await syncProducts(request); return Response.json({ ok: true }); }
