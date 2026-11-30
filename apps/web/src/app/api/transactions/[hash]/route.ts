import { defaultG1Runtime } from "../../../../../../../packages/server/src/session/g1-runtime.ts";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  return defaultG1Runtime.getTransaction(request, hash);
}
