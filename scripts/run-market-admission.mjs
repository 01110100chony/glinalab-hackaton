// Copy beside apps/web/server.js in the audited standalone artifact.
import { createRequire } from "node:module";

const args = process.argv.slice(2);
let status = "invalid-command";
if (args.length === 2 && (args[0] === "--check" || args[0] === "--issue")) {
  const require = createRequire(import.meta.url);
  try {
    const { marketAdmissionCommand } = require("./.next/server/instrumentation.js");
    status = await marketAdmissionCommand(args);
  } catch {
    status = "operator-entry-unavailable";
  }
}
process.stdout.write(status + "\n");
process.exitCode = status === "ready" || status === "issued" ? 0 : 1;
