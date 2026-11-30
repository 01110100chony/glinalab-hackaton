import { defaultG1Host } from "../../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  return defaultG1Host.http.getTransaction(request, hash);
}
