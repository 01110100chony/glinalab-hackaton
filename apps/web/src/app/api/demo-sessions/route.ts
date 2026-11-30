import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import type { ApiError } from "@lapllace/contracts-api";
import { isDemoSessionRequest } from "@lapllace/contracts-api/validation";
import { openLeaseStore } from "../../../../../../packages/server/src/session/leases.ts";
import type { ScenarioPool } from "../../../../../../packages/server/src/session/leases.ts";

export const runtime = "nodejs";

const leaseSeconds = 300;
const syntheticPool: ScenarioPool = (scenario) => [{ id: "synthetic-transfer-1", scenario }];
const headers = { "Cache-Control": "no-store" };

function failure(status: number, code: ApiError["code"], message: string, retryable: boolean) {
  const error: ApiError = {
    code,
    message,
    action: "CREATE_DEMO_SESSION",
    details: {},
    requestId: randomUUID(),
    retryable,
  };
  return NextResponse.json(error, { status, headers });
}

export async function POST(request: Request) {
  const input: unknown = await request.json().catch(() => null);
  if (!isDemoSessionRequest(input)) {
    return failure(400, "INVALID_INPUT", "Cenário de demonstração inválido.", false);
  }

  try {
    const store = openLeaseStore(process.env.LAPLACE_SQLITE_PATH ?? "./data/demo-sessions.sqlite");
    try {
      const lease = store.acquire(syntheticPool, input.scenario, leaseSeconds * 1000);
      if (!lease) {
        return failure(503, "SNAPSHOT_UNAVAILABLE", "As instâncias de demonstração estão ocupadas.", true);
      }

      const response = NextResponse.json(
        { scenario: input.scenario, expiresAt: String(Math.floor(lease.expiresAt / 1000)), source: "synthetic" },
        { status: 201, headers },
      );
      response.cookies.set("lapllace_demo", lease.token, {
        httpOnly: true,
        sameSite: "strict",
        secure: new URL(request.url).protocol === "https:",
        path: "/api",
        expires: new Date(lease.expiresAt),
      });
      return response;
    } finally {
      store.close();
    }
  } catch {
    return failure(503, "SNAPSHOT_UNAVAILABLE", "Serviço de demonstração indisponível.", true);
  }
}
