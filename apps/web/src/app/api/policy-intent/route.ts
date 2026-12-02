import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";
import { createPolicyIntentRoute } from "../../../../../../packages/server/src/market/policy-intent-http.ts";

export const runtime = "nodejs";
export const POST = createPolicyIntentRoute(process.env, defaultMarketHost);
