import { spawnSync } from "node:child_process";
import { closeSync, lstatSync, mkdirSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import process from "node:process";
import { defaultMarketHost } from "./market-host.ts";
import { marketCookieName, marketCookiePath, marketReceiptCookieName } from "./market-http.ts";

const actors = ["seller", "buyer"] as const;
type Host = Pick<typeof defaultMarketHost, "checkRehearsalAdmission" | "issue">;

function privateWindowsParent(parent: string) {
  const root = process.env.SystemRoot;
  if (!root || !isAbsolute(root)) return false;
  const script = `
    $ErrorActionPreference = 'Stop'
    $sidType = [System.Security.Principal.SecurityIdentifier]
    $user = [System.Security.Principal.WindowsIdentity]::GetCurrent().User.Value
    $acl = [System.IO.Directory]::GetAccessControl($env:LAPLACE_OPERATOR_DESTINATION)
    if (!$acl.AreAccessRulesProtected -or $acl.GetOwner($sidType).Value -ne $user) { exit 1 }
    $inheritsOwner = $false
    foreach ($rule in $acl.GetAccessRules($true, $true, $sidType)) {
      if ($rule.AccessControlType -ne 'Allow') { continue }
      $sid = $rule.IdentityReference.Value
      if ($sid -notin @($user, 'S-1-5-18')) { exit 1 }
      if ($sid -eq $user -and $rule.InheritanceFlags -eq 3 -and $rule.PropagationFlags -eq 0) { $inheritsOwner = $true }
    }
    if (!$inheritsOwner) { exit 1 }
    exit 0
  `;
  const result = spawnSync(join(root, "System32/WindowsPowerShell/v1.0/powershell.exe"),
    ["-NoProfile", "-NonInteractive", "-EncodedCommand", Buffer.from(script, "utf16le").toString("base64")], {
      env: { NODE_ENV: "production", SystemRoot: root, LAPLACE_OPERATOR_DESTINATION: parent },
      stdio: "ignore", windowsHide: true, timeout: 5000,
    });
  return result.status === 0;
}

function checkDestination(path: string) {
  if (!isAbsolute(path) || resolve(path) !== path) return false;
  const parent = dirname(path);
  const parentStat = lstatSync(parent);
  return parentStat.isDirectory() && realpathSync(parent) === parent &&
    (!process.getuid || (parentStat.uid === process.getuid() && (parentStat.mode & 0o077) === 0)) &&
    !lstatSync(path, { throwIfNoEntry: false });
}

/** Trusted operator only. The result is safe to log; cookies go straight to private files. */
export async function runMarketAdmission(args: readonly string[], host: Host = defaultMarketHost,
  checkPrivacy: (parent: string) => boolean = () => true) {
  const [command, output] = args;
  if (args.length !== 2 || (command !== "--check" && command !== "--issue")) return "invalid-command";
  try {
    if (!checkDestination(output)) return "invalid-destination";
  } catch {
    return "invalid-destination";
  }
  let hostname: string;
  try {
    const configured = await host.checkRehearsalAdmission();
    if (!configured) return "unavailable";
    const origin = new URL(configured);
    if (origin.protocol !== "https:" || origin.origin !== configured) return "unavailable";
    hostname = origin.hostname;
  } catch {
    return "unavailable";
  }
  if (!checkPrivacy(dirname(output))) return "invalid-destination";
  if (command === "--check") return "ready";

  const files: number[] = [];
  try {
    mkdirSync(output, { mode: 0o700 });
    for (const actor of actors) files.push(openSync(join(output, actor + ".json"), "wx", 0o600));
    const admission = await host.issue();
    if (!admission || admission.expiresAt <= Date.now()) return "incomplete";
    for (const [index, actor] of actors.entries()) {
      const cookie = (name: string, value: string, expiresAt: number) => ({
        name, value, domain: hostname, path: marketCookiePath, expires: expiresAt / 1000,
        httpOnly: true, secure: true, sameSite: "Strict",
      });
      const cookies = [
        cookie(marketCookieName, admission.tokens[actor], admission.expiresAt),
        cookie(marketReceiptCookieName, admission.receiptTokens[actor], admission.receiptExpiresAt),
      ];
      writeFileSync(files[index], JSON.stringify({ cookies, origins: [] }), { flush: true });
    }
    writeFileSync(join(output, "READY"), "", { flag: "wx", mode: 0o600, flush: true });
    return "issued";
  } catch {
    // A crash or write failure after SQLite commits must never trigger another issue.
    return "incomplete";
  } finally {
    for (const fd of files) closeSync(fd);
  }
}

export function runMarketAdmissionCommand(args: readonly string[]) {
  return runMarketAdmission(args, defaultMarketHost,
    process.platform === "win32" ? privateWindowsParent : () => Boolean(process.getuid));
}
