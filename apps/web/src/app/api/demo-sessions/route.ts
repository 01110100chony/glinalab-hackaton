import { defaultG1Host } from "../../../../../../packages/server/src/session/g1-host.ts";

export const runtime = "nodejs";
export const GET = defaultG1Host.http.getDemoAdmission;
export const POST = defaultG1Host.http.createDemoSession;
