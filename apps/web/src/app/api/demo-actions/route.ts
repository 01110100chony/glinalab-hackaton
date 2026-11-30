import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";
import { hasMarketCapability, isMarketAction } from "../../../../../../packages/server/src/market/market-http.ts";
import { defaultG1Host } from "../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";
export const GET = (request: Request) => hasMarketCapability(request) ? defaultMarketHost.http.getAttempt(request) : defaultG1Host.http.getAttempt(request);
export const POST = async (request: Request) => await isMarketAction(request) ?
  defaultMarketHost.http.postAction(request) : defaultG1Host.http.postAction(request);
