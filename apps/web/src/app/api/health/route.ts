import { SCHEMA_VERSION } from "@lapllace/contracts-api";

export const runtime = "nodejs";

export function GET() {
  return Response.json({ status: "ok", schemaVersion: SCHEMA_VERSION });
}
