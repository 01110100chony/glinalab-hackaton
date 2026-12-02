import { createReservePilotGet } from "../../../../../../packages/server/src/reserve/pilot-http.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const GET = createReservePilotGet();
