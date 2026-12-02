import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";

export const runtime = "nodejs";
export const GET = defaultMarketHost.sessions.get;
export const POST = defaultMarketHost.sessions.post;
