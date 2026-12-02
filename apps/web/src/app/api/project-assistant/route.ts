import { defaultMarketHost } from "../../../../../../packages/server/src/market/market-host.ts";
import { createProjectAssistantRoute } from "../../../../../../packages/server/src/market/project-assistant-http.ts";

export const runtime = "nodejs";
export const POST = createProjectAssistantRoute(process.env, (token) => defaultMarketHost.policyIntentReference(token));
