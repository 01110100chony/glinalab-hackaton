import { closeSync, lstatSync, mkdirSync, openSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import process from "node:process";
import { defaultMarketHost } from "./market-host.ts";
import { marketCookieName, marketCookiePath } from "./market-http.ts";

const actors = ["seller", "buyer"] as const;
type Host = Pick<typeof defaultMarketHost, "checkRehearsalAdmission" | "issue">;

function checkDestination(path: string) {
  if (!isAbsolute(path) || resolve(path) !== path) return false;
  const parent = dirname(path);
  const parentStat = lstatSync(parent);
  return parentStat.isDirectory() && realpathSync(parent) === parent &&
    (!process.getuid || (parentStat.uid === process.getuid() && (parentStat.mode & 0o077) === 0)) &&
    !lstatSync(path, { throwIfNoEntry: false });
}

/** Trusted operator only. The result is safe to log; cookies go straight to private files. */
export async function runMarketAdmission(args: readonly string[], host: Host = defaultMarketHost) {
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
  if (command === "--check") return "ready";

  const files: number[] = [];
  try {
    mkdirSync(output, { mode: 0o700 });
    for (const actor of actors) files.push(openSync(join(output, actor + ".json"), "wx", 0o600));
    const admission = await host.issue();
    if (!admission || admission.expiresAt <= Date.now()) return "incomplete";
    for (const [index, actor] of actors.entries()) {
      const cookie = { name: marketCookieName, value: admission.tokens[actor], domain: hostname, path: marketCookiePath,
        expires: admission.expiresAt / 1000, httpOnly: true, secure: true, sameSite: "Strict" };
      writeFileSync(files[index], JSON.stringify({ cookies: [cookie], origins: [] }), { flush: true });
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

if (import.meta.main) {
  // The deployed driver checks POSIX ownership and modes; Windows has a different ACL model.
  const status = process.getuid ? await runMarketAdmission(process.argv.slice(2)) : "unsupported-platform";
  process.stdout.write(status + "\n");
  process.exitCode = status === "ready" || status === "issued" ? 0 : 1;
}
