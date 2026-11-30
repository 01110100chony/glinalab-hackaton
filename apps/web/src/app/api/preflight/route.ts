import { createPreflightPost } from "../../../../../../packages/server/src/transfer/preflight-post.ts";

export const runtime = "nodejs";

// A1 must wire the trusted manifest verifier after S02. No environment flag
// or fixture can activate real preflight on its own.
export const POST = createPreflightPost();
