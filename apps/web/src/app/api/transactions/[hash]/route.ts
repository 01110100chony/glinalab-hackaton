import { defaultMarketHost } from "../../../../../../../packages/server/src/market/market-host.ts";
import { scopedActionRead } from "../../../../../../../packages/server/src/session/action-read-scope.ts";
import { defaultG1Host } from "../../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";
export async function GET(request: Request, context: { params: Promise<{ hash: string }> }) {
  const { hash } = await context.params;
  return scopedActionRead(request, {
    transfer: () => defaultG1Host.http.getTransaction(request, hash),
    market: () => defaultMarketHost.http.getTransaction(request, hash),
  });
}
