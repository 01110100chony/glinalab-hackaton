import { closeSync, constants, fstatSync, lstatSync, openSync, readSync } from "node:fs";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { versions } from "node:process";
import { http } from "viem";
import type { Transport } from "viem";
import { createDemoHttp } from "./demo-http.ts";
import { createG1Runtime } from "./g1-runtime.ts";
import type { G1ExecutionConfig, G1SignerBinding } from "./g1-runtime.ts";
import { parseG1Json } from "./verify-g1-manifest.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("G1 host composition is server-only");

type Environment = Readonly<Record<string, string | undefined>>;
type Signer = Pick<G1ExecutionConfig["signers"][number], "address" | "prepare">;
export type G1SignerProvider = Readonly<{
  // Resolves an authorized and ready dedicated signer without signing at startup.
  resolveSigner: (binding: G1SignerBinding, signal: AbortSignal) => Promise<Signer | null>;
  submit: G1ExecutionConfig["submit"];
}>;
type Dependencies = Readonly<{ signerProvider?: G1SignerProvider; transport?: Transport; volumeRoot?: string; pageSize?: number }>;
type Runtime = ReturnType<typeof createG1Runtime>;
type Status = Awaited<ReturnType<Runtime["startupStatus"]>>;
type BlockCode = Extract<Status, { status: "blocked" }>["code"] |
  "INVALID_MODE" | "CONFIG_UNAVAILABLE" | "TRANSPORT_UNAVAILABLE" | "VOLUME_UNAVAILABLE";
type HostState =
  | { status: "blocked"; code: BlockCode }
  | { status: "offline"; http: ReturnType<typeof createDemoHttp> }
  | { status: "ready"; http: ReturnType<typeof createDemoHttp>; runtime: Runtime; checkVolume: () => void };

const defaultVolume = "/data";
const volumeFile = ".lapllace-g1-volume";
const fileLimit = 1024 * 1024;
const hostBlocked = (code: BlockCode) => ({ status: "blocked" as const, code });
const unavailableHttp = createDemoHttp({ g1: createG1Runtime({ mode: "unavailable", databasePath: "" }) });

function readBytes(path: string, limit: number) {
  if (!isAbsolute(path)) throw new Error("Absolute operator file required");
  const fd = openSync(path, constants.O_RDONLY | constants.O_NONBLOCK);
  try {
    if (!fstatSync(fd).isFile()) throw new Error("Operator file must be regular");
    const bytes = Buffer.alloc(limit + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const received = readSync(fd, bytes, offset, bytes.length - offset, null);
      if (received === 0) return bytes.subarray(0, offset);
      offset += received;
    }
    throw new Error("Operator file exceeds size limit");
  } finally {
    closeSync(fd);
  }
}

function fields(value: unknown, keys: readonly string[]) {
  if (value === null || typeof value !== "object" || Array.isArray(value) ||
      Object.keys(value).length !== keys.length || !keys.every((key) => Object.hasOwn(value, key))) {
    throw new Error("Invalid G1 host configuration fields");
  }
  return value as Record<string, unknown>;
}

function uint256(value: unknown) {
  if (typeof value !== "string" || !/^(0|[1-9][0-9]{0,77})$/.test(value)) throw new Error("Invalid G1 limit");
  const number = BigInt(value);
  if (number >= 1n << 256n) throw new Error("Invalid G1 limit");
  return number;
}

function readConfiguration(path: string) {
  const config = fields(parseG1Json(readBytes(path, 16384)), [
    "schemaVersion", "catalogPath", "manifestPath", "manifestSha256", "volumeId", "limits",
  ]);
  const { catalogPath, manifestPath, manifestSha256, volumeId } = config;
  if (config.schemaVersion !== "1" || typeof catalogPath !== "string" || typeof manifestPath !== "string" ||
      typeof manifestSha256 !== "string" || !/^[a-fA-F0-9]{64}$/.test(manifestSha256) ||
      typeof volumeId !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(volumeId)) throw new Error("Invalid G1 host configuration");

  const input = fields(config.limits, [
    "maxGas", "maxFeePerGas", "maxPriorityFeePerGas", "maxCostWei", "maxAmountAtoms", "maxActions", "windowMs",
  ]);
  const fees = {
    maxGas: uint256(input.maxGas), maxFeePerGas: uint256(input.maxFeePerGas),
    maxPriorityFeePerGas: uint256(input.maxPriorityFeePerGas), maxCostWei: uint256(input.maxCostWei),
  };
  const maxAmountAtoms = uint256(input.maxAmountAtoms);
  const { maxActions, windowMs } = input;
  if (fees.maxGas === 0n || fees.maxFeePerGas === 0n || fees.maxCostWei === 0n || maxAmountAtoms === 0n ||
      fees.maxPriorityFeePerGas > fees.maxFeePerGas || typeof maxActions !== "number" ||
      !Number.isSafeInteger(maxActions) || maxActions <= 0 || typeof windowMs !== "number" ||
      !Number.isSafeInteger(windowMs) || windowMs <= 0) throw new Error("Invalid G1 host limits");

  return {
    volumeId, expectedSha256: manifestSha256, fees, maxAmountAtoms, maxActions, windowMs,
    manifestBytes: readBytes(manifestPath, fileLimit), privateCatalog: parseG1Json(readBytes(catalogPath, fileLimit)),
  };
}

function bindVolume(rootPath: string, path: string, volumeId: string) {
  if (!isAbsolute(rootPath) || !isAbsolute(path)) throw new Error("Absolute volume and database required");
  const root = resolve(rootPath);
  const databasePath = resolve(path);
  const marker = join(root, volumeFile);
  if (dirname(databasePath) !== root || databasePath === marker) throw new Error("Database must be directly in the G1 volume");
  const check = () => {
    const directory = lstatSync(root, { bigint: true });
    const identity = lstatSync(marker, { bigint: true });
    const database = lstatSync(databasePath, { bigint: true });
    if (!directory.isDirectory() || !identity.isFile() || !database.isFile() ||
        identity.dev !== directory.dev || database.dev !== directory.dev ||
        readBytes(marker, 128).toString("utf8").trim() !== volumeId) throw new Error("G1 volume unavailable");
    return [directory.dev, directory.ino, database.dev, database.ino];
  };
  const expected = check();
  return { databasePath, checkVolume() {
    if (!check().every((value, index) => value === expected[index])) throw new Error("G1 volume changed");
  } };
}

function rpcTransport(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.hash) throw new Error("Invalid G1 RPC transport");
  return http(url.href, { retryCount: 0, timeout: 5000, fetchOptions: { redirect: "error" } });
}

async function resolveSigners(provider: G1SignerProvider, bindings: readonly G1SignerBinding[]) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const expired = new Promise<never>((_, reject) => {
      controller.signal.addEventListener("abort", () => reject(new Error("Signer provisioning timed out")), { once: true });
    });
    const checks = Promise.all(bindings.map(async (binding) => {
      const signer = await provider.resolveSigner(Object.freeze(binding), controller.signal);
      if (!signer || typeof signer.prepare !== "function") throw new Error("Signer unavailable");
      return { ...binding, address: signer.address, prepare: signer.prepare.bind(signer) };
    }));
    return await Promise.race([checks, expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Instantiation is inert. Requests and explicitly scheduled reconciliation
 * share the same verified runtime, cursor and already-provisioned SQLite.
 */
export function createG1Host(environment: Environment = process.env, dependencies: Dependencies = {}) {
  const mode = environment.LAPLACE_G1_MODE ?? "offline";
  const configPath = environment.LAPLACE_G1_CONFIG_PATH;
  const rpcUrl = environment.LAPLACE_G1_RPC_URL;
  const sqlitePath = environment.LAPLACE_SQLITE_PATH;
  const { signerProvider, volumeRoot = defaultVolume, pageSize = 5 } = dependencies;
  let startup: Promise<HostState> | undefined;
  let volumeLost = false;

  async function start(): Promise<HostState> {
    if (mode === "offline") return {
      status: "offline",
      http: createDemoHttp({ g1: createG1Runtime({ mode, databasePath: sqlitePath ?? "./data/demo-sessions.sqlite" }) }),
    };
    if (mode !== "real") return hostBlocked("INVALID_MODE");
    if (!signerProvider || typeof signerProvider.resolveSigner !== "function" || typeof signerProvider.submit !== "function") {
      return hostBlocked("PROVIDER_UNAVAILABLE");
    }
    if (!configPath || !Number.isSafeInteger(pageSize) || pageSize < 1 || pageSize > 25) return hostBlocked("CONFIG_UNAVAILABLE");

    let config: ReturnType<typeof readConfiguration>;
    try {
      config = readConfiguration(configPath);
    } catch {
      return hostBlocked("CONFIG_UNAVAILABLE");
    }
    let volume: ReturnType<typeof bindVolume>;
    try {
      volume = bindVolume(volumeRoot, sqlitePath ?? "", config.volumeId);
    } catch {
      return hostBlocked("VOLUME_UNAVAILABLE");
    }
    let transport: Transport;
    try {
      transport = dependencies.transport ?? rpcTransport(rpcUrl ?? "");
    } catch {
      return hostBlocked("TRANSPORT_UNAVAILABLE");
    }
    const { databasePath } = volume;
    function checkVolume() {
      if (volumeLost) throw new Error("G1 volume unavailable");
      try {
        volume.checkVolume();
      } catch (error) {
        volumeLost = true;
        throw error;
      }
    }
    const { privateCatalog, manifestBytes, expectedSha256, fees, maxAmountAtoms, maxActions, windowMs } = config;
    const runtime = createG1Runtime({
      mode, databasePath, privateCatalog, manifestBytes, expectedSha256, transport, assertStorage: checkVolume,
      async execution(bindings) {
        const signers = await resolveSigners(signerProvider, bindings);
        return { signers, submit: signerProvider.submit.bind(signerProvider), fees, maxAmountAtoms, maxActions, windowMs };
      },
    });
    const status = await runtime.startupStatus();
    if (volumeLost) return hostBlocked("VOLUME_UNAVAILABLE");
    if (status.status !== "ready") return hostBlocked(status.status === "blocked" ? status.code : "INVALID_RUNTIME_CONFIG");
    return { status: "ready", http: createDemoHttp({ g1: runtime }), runtime, checkVolume };
  }

  async function state() {
    if (volumeLost) return hostBlocked("VOLUME_UNAVAILABLE");
    const ready = await (startup ??= start().catch(() => hostBlocked("CONFIG_UNAVAILABLE")));
    if (ready.status === "ready") {
      try {
        ready.checkVolume();
      } catch {
        return hostBlocked("VOLUME_UNAVAILABLE");
      }
    }
    return ready;
  }
  async function httpForRequest() {
    const ready = await state();
    return ready.status === "blocked" ? unavailableHttp : ready.http;
  }

  let cursor = 0;
  let running = false;
  return {
    http: {
      createDemoSession: async (request: Request) => (await httpForRequest()).createDemoSession(request),
      preflight: async (request: Request) => (await httpForRequest()).preflight(request),
      postAction: async (request: Request) => (await httpForRequest()).postAction(request),
      getTransaction: async (request: Request, hash: string) => (await httpForRequest()).getTransaction(request, hash),
    },

    /** Internal operator diagnostic with a fixed key set and no raw errors. */
    async status() {
      const ready = await state();
      return ready.status === "blocked" ? ready : { status: ready.status };
    },

    /** Each invocation scans at most one page. The next invocation starts a
     * new sweep after exhaustion. Restarting starts from zero safely.
     */
    async reconcileOnce() {
      if (running) return { status: "busy" as const };
      running = true;
      try {
        const ready = await state();
        if (ready.status === "blocked") return ready;
        if (ready.status === "offline") return { status: "offline" as const };
        const { results, nextAfter } = await ready.runtime.reconcilePending(cursor, pageSize);
        cursor = nextAfter ?? 0;
        let recorded = 0;
        const waiting: Record<string, number> = {};
        for (const item of results) {
          if (item.kind === "recorded") recorded++;
          else if (typeof item.reason === "string") waiting[item.reason] = (waiting[item.reason] ?? 0) + 1;
        }
        return { status: "scanned" as const, scanned: results.length, recorded, waiting, nextAfter };
      } catch {
        return { status: "retry" as const, code: "RECONCILIATION_UNAVAILABLE" as const };
      } finally {
        running = false;
      }
    },
  };
}

// A1 supplies a dedicated provider in the deployment-specific composition.
// Selecting real on this unprovisioned entry point leaves the service closed.
export const defaultG1Host = createG1Host();
