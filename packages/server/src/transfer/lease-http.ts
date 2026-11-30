import type { resolveActiveLease } from "../session/leases.ts";

export function leaseToken(request: Request) {
  const matches = (request.headers.get("cookie") ?? "").split(";")
    .map((part) => part.trim()).filter((part) => part.startsWith("lapllace_demo="));
  if (matches.length !== 1) return null;
  const token = matches[0].slice("lapllace_demo=".length);
  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

export function matchesReservation(lease: NonNullable<ReturnType<typeof resolveActiveLease>>, expected: readonly string[]) {
  return lease.kind === "real" && lease.addresses.length === expected.length &&
    lease.addresses.every((address, index) => address === expected[index]);
}
