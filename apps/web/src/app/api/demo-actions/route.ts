import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";
import { isMarketAction } from "../../../../../../packages/server/src/market/market-http.ts";
import { scopedActionRead } from "../../../../../../packages/server/src/session/action-read-scope.ts";
import { defaultG1Host } from "../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";
export const GET = (request: Request) => scopedActionRead(request, {
  transfer: () => defaultG1Host.http.getAttempt(request),
  market: () => defaultMarketHost.http.getAttempt(request),
});
export const POST = async (request: Request) => await isMarketAction(request) ?
  defaultMarketHost.http.postAction(request) : defaultG1Host.http.postAction(request);
