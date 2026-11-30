import { defaultDemoHttp } from "../../../../../../../packages/server/src/session/demo-http.ts";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  return defaultDemoHttp.getTransaction(request, hash);
}
