import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";
import { isMarketAction } from "../../../../../../packages/server/src/market/market-http.ts";
import { defaultG1Host } from "../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";
export const POST = async (request: Request) => await isMarketAction(request) ?
  defaultMarketHost.http.preflight(request) : defaultG1Host.http.preflight(request);
