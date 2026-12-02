import { randomUUID } from "node:crypto";

type Scope = "transfer" | "market";

/** Each selected handler authenticates its own lease. */
export function scopedActionRead(request: Request, handlers: Record<Scope, () => Response | Promise<Response>>) {
  const cookies = (request.headers.get("cookie") ?? "").split(";").map((part) => part.trim());
  const transfers = cookies.filter((part) => part.startsWith("lapllace_demo=")).length;
  const markets = cookies.filter((part) => part.startsWith("lapllace_market=")).length;
  const marketReceipts = cookies.filter((part) => part.startsWith("lapllace_market_receipt=")).length;
  const scope = request.headers.get("X-Lapllace-Action-Scope");
  if (transfers > 1 || markets > 1 || marketReceipts > 1 || (scope === null && transfers && (markets || marketReceipts)) ||
      (scope !== null && scope !== "transfer" && scope !== "market")) {
    return Response.json({
      requestId: randomUUID(), code: "INVALID_INPUT", action: "TRANSACTION_STATUS",
      message: "Selecione o escopo da tentativa.", retryable: false, details: {},
    }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  return handlers[scope ?? (markets || marketReceipts ? "market" : "transfer")]();
}
