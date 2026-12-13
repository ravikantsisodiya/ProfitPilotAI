import { authenticate } from "./shopify.server.js";

type GraphQlEnvelope<T> = { data?: T; errors?: Array<{ message: string }>; extensions?: { cost?: { throttleStatus?: { currentlyAvailable: number; restoreRate: number } } } };

/** Executes tenant-authenticated Admin GraphQL with bounded retries for throttling. */
export async function adminGraphql<T>(request: Request, query: string, variables: Record<string, unknown> = {}): Promise<T> {
  const { admin } = await authenticate.admin(request);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const response = await admin.graphql(query, { variables });
    const body = (await response.json()) as GraphQlEnvelope<T>;
    if (!body.errors?.length) {
      if (!body.data) throw new Error("Shopify GraphQL returned no data");
      return body.data;
    }
    const throttled = body.errors.some((error) => /throttl/i.test(error.message));
    if (!throttled || attempt === 2) throw new Error(body.errors.map((error) => error.message).join("; "));
    const status = body.extensions?.cost?.throttleStatus;
    const waitMs = status ? Math.max(250, ((50 - status.currentlyAvailable) / Math.max(status.restoreRate, 1)) * 1000) : 1_000;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }
  throw new Error("Unreachable");
}
