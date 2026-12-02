import { createHash } from "node:crypto";
import { isAbsolute, resolve } from "node:path";
import type { Transport } from "viem";
import type { MarketActor } from "../../../chain/src/market-local.ts";
import { readConfiguration } from "../session/g1-configuration.ts";
import { createG1Admission } from "../session/g1-admission.ts";
import type { PublicAcquisition } from "../session/g1-admission.ts";
import { readEvaluationProfile } from "../session/evaluation-profile.ts";
import type { EvaluationProfile } from "../session/evaluation-profile.ts";
import { bindVolume } from "../session/g1-host.ts";
import type { G1SignerProvider } from "../session/g1-host.ts";
import { createG1Scheduler } from "../session/g1-scheduler.ts";
import { readOperatorFile } from "../session/operator-file.ts";
import { parseG1Json } from "../session/verify-g1-manifest.ts";
import { createMarketSessionHttp, marketCapability, marketHttpError, marketReceiptCookieName } from "./market-http.ts";
import { exactRecord, parseMarketManifest } from "./market-manifest.ts";
import type { createLocalMarketRuntime } from "./market-runtime.ts";
import { readMarketPoolIndex } from "./market-store.ts";
import type { MarketAcquisition, MarketPoolAdmission } from "./market-store.ts";

type Environment = Readonly<Record<string, string | undefined>>;
type Dependencies = Readonly<{ transport?: Transport; provider?: G1SignerProvider; volumeRoot?: string }>;
type Configuration = ReturnType<typeof readConfiguration>;
type Partition = "public" | "reserved" | "contingency";
type Entry = { instanceId: string; partition: Partition; config: Configuration; signersPath?: string; lensPath?: string; lensDigest?: string };
type Acquire = (instance: string, role: MarketActor, authorization: PublicAcquisition, token: string | null) => Promise<MarketAcquisition>;
type Runtime = ReturnType<typeof createLocalMarketRuntime>;
type Reference = Awaited<ReturnType<Runtime["readPolicyReference"]>>;
type PolicyReference = Exclude<Reference, { ok: true }> | (Extract<Reference, { ok: true }> & { storage: () => string });
type Reconciliation = { status: string; kind?: string; code?: string };
type Child = {
  http: {
    getOffers(request: Request): Promise<Response>;
    preflight(request: Request): Promise<Response>;
    postAction(request: Request): Promise<Response>;
    getAttempt(request: Request): Promise<Response>;
    getTransaction(request: Request, hash: string): Promise<Response>;
    policyImpact(request: Request): Promise<Response>;
  };
  acquirePublic: Acquire;
  policyIntentReference(token: string | null): Promise<PolicyReference>;
  reconcileOnce(): Promise<Reconciliation>;
};
const digest = /^[a-f0-9]{64}$/;

function checkedDigest(value: unknown) {
  if (typeof value !== "string" || !digest.test(value)) throw new Error("Invalid Market pool digest");
  return value;
}

function readEntries(env: Environment, evaluation: EvaluationProfile, readCatalog: (config: Configuration, instanceId: string) =>
  { refs: Record<MarketActor, string> }): Entry[] {
  const bytes = readOperatorFile(env.LAPLACE_G2_POOL_PATH ?? "", 16_384, { privateFile: true });
  if (createHash("sha256").update(bytes).digest("hex") !== checkedDigest(env.LAPLACE_G2_POOL_SHA256)) {
    throw new Error("Market pool digest mismatch");
  }
  const input = exactRecord(parseG1Json(bytes), ["schemaVersion", "bindings"]);
  if (input.schemaVersion !== "1" || !Array.isArray(input.bindings) || input.bindings.length !== 6) {
    throw new Error("Six Market bindings required");
  }
  const addresses = new Set<string>();
  const controllers = new Set<string>();
  const refs = new Set<string>();
  const signerFiles = new Set<string>();
  const ids = new Set<string>();
  const entries = input.bindings.map((raw): Entry => {
    const { partition, configPath, configSha256, signersPath, lens } = exactRecord(raw, [
      "partition", "configPath", "configSha256", "signersPath", "lens",
    ]);
    if ((partition !== "public" && partition !== "reserved" && partition !== "contingency") || typeof configPath !== "string") {
      throw new Error("Invalid Market pool entry");
    }
    if (partition === "contingency" ? signersPath !== null :
      typeof signersPath !== "string" || !isAbsolute(signersPath) || signerFiles.has(resolve(signersPath))) {
      throw new Error("Invalid Market pool signer path");
    }
    if (typeof signersPath === "string") signerFiles.add(resolve(signersPath));
    const config = readConfiguration(configPath, checkedDigest(configSha256));
    const binding = parseMarketManifest(config.manifestBytes, config.expectedSha256);
    if (ids.has(binding.instanceId)) throw new Error("Duplicate Market binding");
    ids.add(binding.instanceId);
    for (const ref of Object.values(readCatalog(config, binding.instanceId).refs)) {
      if (refs.has(ref)) throw new Error("Shared Market signer");
      refs.add(ref);
    }
    for (const address of Object.values(binding.controllers)) {
      if (addresses.has(address)) throw new Error("Market controller overlaps a binding");
      controllers.add(address);
    }
    for (const address of [
      ...Object.values(binding.actors), binding.treasury, binding.market.address, binding.eligibilityRegistry.address,
      binding.policyRegistry.address, binding.tokens.EURf.address, binding.tokens.USDf.address,
    ]) {
      if (addresses.has(address) || controllers.has(address)) throw new Error("Shared Market resource");
      addresses.add(address);
    }
    const entry: Entry = { instanceId: binding.instanceId, partition, config,
      ...(typeof signersPath === "string" && { signersPath }) };
    if (lens === null) return entry;
    const { path, sha256 } = exactRecord(lens, ["path", "sha256"]);
    if (typeof path !== "string" || !isAbsolute(path)) throw new Error("Invalid Market Lens path");
    return { ...entry, lensPath: path, lensDigest: checkedDigest(sha256) };
  });
  const reserved = entries.filter((entry) => entry.partition === "reserved");
  if (!reserved.length || !entries.some((entry) => entry.partition === "contingency") ||
      entries.filter((entry) => entry.partition === "public").length < 2 ||
      reserved.length !== evaluation.reservedInstanceIds.length ||
      reserved.some(({ instanceId }) => !evaluation.reservedInstanceIds.includes(instanceId)) ||
      entries.some(({ config }) => config.volumeId !== entries[0].config.volumeId)) {
    throw new Error("Invalid Market pool partition or volume");
  }
  return entries;
}

/** One HTTP origin and SQLite volume. The journal, never a request selector, owns routing. */
export function createMarketPoolHost(
  env: Environment, deps: Dependencies,
  createChild: (env: Environment, deps: Dependencies, pool: { config: Configuration; evaluation: EvaluationProfile }) => Child,
  readCatalog: Parameters<typeof readEntries>[2],
) {
  const setup = (() => {
    try {
      if (env.LAPLACE_G2_REHEARSAL_PATH || env.LAPLACE_G2_REHEARSAL_SHA256) throw new Error("Single-binding rehearsal required");
      const evaluation = readEvaluationProfile(env.LAPLACE_G2_EVALUATION_PROFILE_PATH, env.LAPLACE_G2_EVALUATION_PROFILE_SHA256);
      if (!evaluation) throw new Error("Evaluation profile required");
      const entries = readEntries(env, evaluation, readCatalog);
      const db = env.LAPLACE_SQLITE_PATH ?? "";
      if (!db || resolve(db) !== db) throw new Error("Persistent Market database required");
      const admission = createG1Admission({
        key: env.LAPLACE_G2_ADMISSION_KEY ?? "", origin: env.LAPLACE_G2_PUBLIC_ORIGIN ?? "",
        publicInstanceIds: entries.filter(({ partition }) => partition === "public").map(({ instanceId }) => instanceId),
        maxAcquisitions: Number(env.LAPLACE_G2_MAX_ACQUISITIONS ?? ""), windowMs: Number(env.LAPLACE_G2_ACQUISITION_WINDOW_MS ?? ""),
        evaluation, marketPool: true,
      }, "market");
      const children = new Map(entries.filter(({ partition }) => partition !== "contingency").map((entry) =>
        [entry.instanceId, createChild({
          ...env, LAPLACE_G2_ADMISSION_INSTANCE_ID: entry.instanceId,
          LAPLACE_G2_SIGNERS_PATH: entry.signersPath,
          LAPLACE_G3_LENS_CONFIG_PATH: entry.lensPath, LAPLACE_G3_LENS_CONFIG_SHA256: entry.lensDigest,
        }, deps, { config: entry.config, evaluation })]));
      return { admission, children, db, volumeId: entries[0].config.volumeId };
    } catch {
      return null;
    }
  })();

  let volume: ReturnType<typeof bindVolume> | undefined;
  let volumeLost = false;
  function index(token?: string | null, receipt?: string | null, admission?: MarketPoolAdmission) {
    if (!setup || volumeLost) throw new Error("Market pool unavailable");
    try {
      volume ??= bindVolume(deps.volumeRoot ?? "/data", setup.db, setup.volumeId);
      volume.checkVolume();
    } catch {
      volumeLost = true;
      throw new Error("Market pool volume unavailable");
    }
    return readMarketPoolIndex(volume.databasePath, token, receipt, admission);
  }

  let lastId: string | undefined;
  let running = false;
  async function reconcileOnce(): Promise<Reconciliation> {
    if (!setup) return { status: "blocked" as const, code: "INVALID_POOL" };
    if (running) return { status: "busy" as const };
    running = true;
    try {
      const pending = index().pending.filter((id) => setup.children.has(id)).sort();
      const id = pending.find((value) => !lastId || value > lastId) ?? pending[0];
      if (!id) return { status: "scanned" as const, kind: "idle" as const };
      lastId = id;
      const result = await setup.children.get(id)!.reconcileOnce();
      return result.status === "blocked" ? { status: "retry" } : result;
    } catch {
      return { status: "retry" as const };
    } finally {
      running = false;
    }
  }
  const scheduler = createG1Scheduler({ reconcileOnce });
  const acquirePublic: Acquire = async (_, role, authorization, activeToken) => {
    const { partition, evaluationDeadline: deadline, token, maxAcquisitions } = authorization;
    if (!setup || !authorization.marketPoolReceipt || !partition || !deadline) return { kind: "unavailable" };
    const { children, admission } = setup;
    const ids = partition === "reserved" ? admission.reservedInstanceIds : admission.publicInstanceIds;
    const { instanceId: previous, admitted, occupied: held, counterpart } = index(token, null, { role, partition, deadline, ids });
    if (previous && !ids.includes(previous)) return { kind: "consumed" };
    if (!previous && typeof admitted === "number" && admitted >= maxAcquisitions) return { kind: "limited" };
    const open = ids.filter((id) => !held.includes(id));
    const targets = previous ? [previous] :
      [...open.filter((id) => counterpart.includes(id)), ...open.filter((id) => !counterpart.includes(id))];
    if (!targets.length) return { kind: "consumed" };
    let occupied = false;
    let unavailable = false;
    for (const id of targets) {
      let result: MarketAcquisition;
      try {
        result = await children.get(id)!.acquirePublic(id, role, authorization, activeToken);
      } catch {
        result = { kind: "unavailable" };
      }
      if (result.kind === "assigned") {
        const assigned = children.get(result.instanceId);
        if (!ids.includes(result.instanceId) || !assigned) return { kind: "consumed" };
        const replay = await assigned.acquirePublic(result.instanceId, role, authorization, activeToken);
        return replay.kind === "assigned" ? { kind: "consumed" } : replay;
      }
      if (result.kind === "occupied") occupied = true;
      else if (result.kind === "unavailable") unavailable = true;
      else return result;
    }
    return { kind: occupied && !unavailable ? "consumed" : "unavailable" };
  };

  async function routeRequest(request: Request, action: string, handle: (http: Child["http"]) => Promise<Response>,
    receipts = false) {
    if (!setup) return marketHttpError(503, action, "SNAPSHOT_UNAVAILABLE");
    const token = marketCapability(request);
    const receipt = receipts ? marketCapability(request, marketReceiptCookieName) : null;
    if (!token && !receipt) return marketHttpError(401, action, "NOT_AUTHORIZED");
    try {
      const { instanceId } = index(token, receipt);
      const child = instanceId ? setup.children.get(instanceId) : undefined;
      if (!child) return marketHttpError(401, action, "NOT_AUTHORIZED");
      if (action !== "POLICY_IMPACT") scheduler.start();
      return await handle(child.http);
    } catch {
      return marketHttpError(503, action, "SNAPSHOT_UNAVAILABLE");
    }
  }

  function route(method: Exclude<keyof Child["http"], "getTransaction">, action: string, receipts = false) {
    return (request: Request) => routeRequest(request, action, (http) => http[method](request), receipts);
  }

  return {
    sessions: createMarketSessionHttp(setup?.admission, acquirePublic),
    acquirePublic,
    http: {
      getOffers: route("getOffers", "LIST_OFFERS"),
      preflight: route("preflight", "PREFLIGHT"),
      postAction: route("postAction", "DEMO_ACTION"),
      getAttempt: route("getAttempt", "TRANSACTION_STATUS", true),
      getTransaction: (request: Request, hash: string) =>
        routeRequest(request, "TRANSACTION_STATUS", (http) => http.getTransaction(request, hash), true),
      policyImpact: route("policyImpact", "POLICY_IMPACT"),
    },
    async policyIntentReference(token: string | null) {
      try {
        const instanceId = token === null ? setup?.admission.publicInstanceIds[0] : index(token).instanceId;
        const child = instanceId && setup?.children.get(instanceId);
        if (child) return child.policyIntentReference(token);
        return { ok: false as const, code: "NOT_AUTHORIZED" as const };
      } catch {
        return { ok: false as const, code: "SNAPSHOT_UNAVAILABLE" as const };
      }
    },
    async status() {
      if (!setup) return { status: "blocked" as const, code: "INVALID_POOL" };
      try {
        index();
        return { status: "ready" as const };
      } catch {
        return { status: "blocked" as const, code: "VOLUME_UNAVAILABLE" };
      }
    },
    async checkRehearsalAdmission() { return null; },
    async issue() { return null; },
    reconcileOnce,
    stop: () => scheduler.stop(),
  };
}
