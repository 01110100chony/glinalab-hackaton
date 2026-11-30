import { offlineTransferHttp } from "../../../../../../../packages/server/src/transfer/transfer-http.ts";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  return offlineTransferHttp.getTransaction(request, hash);
}
