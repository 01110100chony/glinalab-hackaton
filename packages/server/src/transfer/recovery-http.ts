export function isRecoveryRequest(request: Request) {
  return request.headers.get("x-lapllace-intent") === "recover-action";
}

export function recoveryOriginMatches(request: Request, allowedOrigin: string | undefined) {
  const origin = request.headers.get("origin");
  const site = request.headers.get("sec-fetch-site");
  return Boolean(allowedOrigin && origin === allowedOrigin && (!site || site === "same-origin") &&
    /^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("content-type") ?? ""));
}
