import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readdir, rm, rmdir } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

if (process.argv.length !== 3) {
  throw new Error("Uso: node scripts/smoke-web-runtime.mjs <runtime extraído>");
}
const runtime = resolve(process.argv[2]);
const executable = join(runtime, "apps/web/server.js");
const host = "127.0.0.1";
const scratch = await mkdtemp(join(tmpdir(), "lapllace-runtime-smoke-"));
const database = join(scratch, "probe.sqlite");
const env = Object.fromEntries(["PATH", "SystemRoot", "ComSpec", "PATHEXT", "TEMP", "TMP", "USERPROFILE"]
  .map((key) => [key, process.env[key]])
  .filter(([, value]) => value !== undefined));
Object.assign(env, {
  LOCALAPPDATA: scratch,
  NEXT_TELEMETRY_DISABLED: "1",
  HOSTNAME: host,
  LAPLACE_SQLITE_PATH: database,
});

async function withRuntime(check) {
  const lease = createServer().listen(0, host);
  await once(lease, "listening");
  const { port } = lease.address();
  await new Promise((resolve, reject) => lease.close((error) => error ? reject(error) : resolve()));
  const origin = `http://${host}:${port}`;

  const child = spawn(process.execPath, [executable], {
    cwd: runtime, env: { ...env, PORT: String(port) }, stdio: ["ignore", "inherit", "inherit"], windowsHide: true,
  });
  const closed = once(child, "close");
  try {
    const deadline = Date.now() + 15_000;
    let health;
    while (Date.now() < deadline && child.exitCode === null && child.signalCode === null) {
      health = await Promise.race([
        fetch(origin + "/api/health", { signal: AbortSignal.timeout(2000) }).catch(() => null),
        closed.then(() => null),
      ]);
      if (health) break;
      await delay(200);
    }
    assert.equal(health?.status, 200, "Health deve retornar HTTP 200");
    assert.deepEqual(await health.json(), { status: "ok", schemaVersion: "1" });
    await check(origin);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
    await closed;
  }
}

function requestLease(origin) {
  return fetch(origin + "/api/demo-sessions", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ scenario: "transfer" }),
    signal: AbortSignal.timeout(5000),
  });
}

async function verifyMarketOffline(origin) {
  const page = await fetch(origin + "/mercado", { signal: AbortSignal.timeout(5000) });
  assert.equal(page.status, 200);
  assert.match(page.headers.get("content-type") ?? "", /^text\/html\b/u);
  await page.body?.cancel();

  const common = { signal: AbortSignal.timeout(5000), headers: { cookie: `lapllace_market=${"A".repeat(43)}` } };
  const offers = await fetch(origin + "/api/offers", common);
  const impact = await fetch(origin + "/api/policy-impact", {
    ...common,
    method: "POST",
    headers: { ...common.headers, "content-type": "application/json" },
    body: JSON.stringify({ candidateConfig: { formatVersion: "1", pairsMask: "1632",
      eur: { capBps: "2500", lockDurationSeconds: "0" }, usd: { capBps: "2500", lockDurationSeconds: "0" } },
    cases: [{ offerId: "1", proposalId: "1" }] }),
  });
  for (const [action, response] of [["LIST_OFFERS", offers], ["POLICY_IMPACT", impact]]) {
    assert.equal(response.status, 503);
    assert.equal(response.headers.get("cache-control"), "no-store");
    assert.equal(response.headers.get("set-cookie"), null);
    const payload = await response.json();
    assert.equal(payload.code, "SNAPSHOT_UNAVAILABLE");
    assert.equal(payload.action, action);
  }
}

try {
  const launcher = join(runtime, "apps/web/run-market-admission.mjs");
  const admission = spawnSync(process.execPath, [launcher, "--check", join(scratch, "operator-output")], {
    cwd: runtime, env, encoding: "utf8", timeout: 5000, windowsHide: true,
  });
  assert.ifError(admission.error);
  assert.equal(admission.status, 1);
  assert.equal(admission.stdout.trim(), "unavailable", "Operador sem perfil precisa recusar a admissão.");
  assert.deepEqual(await readdir(scratch), [], "A admissão recusada deixou arquivos locais.");
  await withRuntime(async (origin) => {
    const index = await fetch(origin + "/", { signal: AbortSignal.timeout(5000) });
    assert.equal(index.status, 200);
    assert.match(index.headers.get("content-type") ?? "", /^text\/html\b/u);
    await index.body?.cancel();

    const chunks = await readdir(join(runtime, "apps/web/.next/static/chunks"));
    const assetName = chunks.find((name) => name.endsWith(".js"));
    assert.ok(assetName, "O pacote precisa conter ao menos um chunk JavaScript");
    const asset = await fetch(origin + "/_next/static/chunks/" + encodeURIComponent(assetName),
      { signal: AbortSignal.timeout(5000) });
    assert.equal(asset.status, 200);
    await asset.body?.cancel();

    await verifyMarketOffline(origin);
    const granted = await requestLease(origin);
    assert.equal(granted.status, 201);
    assert.equal((await granted.json()).source, "synthetic");
  });
  await withRuntime(async (origin) => {
    const busy = await requestLease(origin);
    assert.equal(busy.status, 503);
    assert.equal((await busy.json()).code, "SNAPSHOT_UNAVAILABLE");
  });
  console.log(JSON.stringify({ health: 200, index: 200, staticChunk: 200, lease: 201, afterRestart: 503 }));
} finally {
  await rm(database, { force: true });
  await rm(database + "-wal", { force: true });
  await rm(database + "-shm", { force: true });
  await rm(database + "-journal", { force: true });
  await rmdir(scratch).catch((error) => {
    if (error.code !== "ENOTEMPTY") throw error;
  });
}
