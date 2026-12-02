import { resolve } from "node:path";
import { versions } from "node:process";
import type { Transport } from "viem";
import { createLocalMarketAdapter } from "../../../chain/src/market-local.ts";
import type { MarketActor } from "../../../chain/src/market-local.ts";
import type { LensTarget } from "../../../chain/src/policy-comparison.ts";
import { rpcTransport, readConfiguration } from "../session/g1-configuration.ts";
import { createG1Admission } from "../session/g1-admission.ts";
import { readEvaluationProfile } from "../session/evaluation-profile.ts";
import { bindVolume, resolveSigners } from "../session/g1-host.ts";
import type { G1SignerProvider } from "../session/g1-host.ts";
import { createG1Scheduler } from "../session/g1-scheduler.ts";
import { createLocalG1SignerProvider } from "../session/g1-signer-provider.ts";
import { readRehearsal } from "../session/rehearsal.ts";
import { createMarketHttp, createMarketSessionHttp } from "./market-http.ts";
import { exactRecord, marketPositiveInteger, parseMarketManifest, readMarketLensBinding } from "./market-manifest.ts";
import { createLocalMarketRuntime } from "./market-runtime.ts";
import { createMarketPoolHost } from "./market-pool-host.ts";
import type { PublicAcquisition } from "../session/g1-admission.ts";

if (!versions.node || typeof window !== "undefined") throw new Error("Market host is server-only");

type Environment = Readonly<Record<string, string | undefined>>;
type Dependencies = Readonly<{ transport?: Transport; provider?: G1SignerProvider; volumeRoot?: string }>;
type Runtime = ReturnType<typeof createLocalMarketRuntime>;
type Configured = {
  status: "ready";
  instanceId: string;
  runtime: Runtime;
  http: ReturnType<typeof createMarketHttp>;
  provisionExecution: () => Promise<boolean>;
  policyIntentStorage: () => string;
  rehearsal: boolean;
  hasLens: boolean;
  origin: string;
};
type Unavailable = { status: "blocked" | "offline"; code?: string };
type State = Configured | Unavailable;
const unavailable = createMarketHttp();
const blocked = (code: string) => ({ status: "blocked" as const, code });
const roles = ["seller", "buyer"] as const;
const keyRef = /^key:[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function readMarketCatalog(config: ReturnType<typeof readConfiguration>, instanceId: string) {
  const catalog = exactRecord(config.privateCatalog, ["instanceId", "keyRefs", "maxBidRateMicros"]);
  const rawRefs = exactRecord(catalog.keyRefs, roles);
  if (catalog.instanceId !== instanceId || typeof rawRefs.seller !== "string" || typeof rawRefs.buyer !== "string" ||
      !keyRef.test(rawRefs.seller) || !keyRef.test(rawRefs.buyer) || rawRefs.seller === rawRefs.buyer) {
    throw new Error("Invalid Market catalog");
  }
  return { refs: { seller: rawRefs.seller, buyer: rawRefs.buyer }, maxBidRateMicros: marketPositiveInteger(catalog.maxBidRateMicros) };
}

function createSingleMarketHost(env: Environment, deps: Dependencies, pool?: {
  config: ReturnType<typeof readConfiguration>;
  evaluation: NonNullable<ReturnType<typeof readEvaluationProfile>>;
}) {
  const lensPath = env.LAPLACE_G3_LENS_CONFIG_PATH;
  const lensDigest = env.LAPLACE_G3_LENS_CONFIG_SHA256;
  let evaluation: ReturnType<typeof readEvaluationProfile>;
  let invalidEvaluation = false;
  if (env.LAPLACE_G2_MODE === "real") {
    try {
      evaluation = pool?.evaluation ?? readEvaluationProfile(env.LAPLACE_G2_EVALUATION_PROFILE_PATH, env.LAPLACE_G2_EVALUATION_PROFILE_SHA256);
    } catch {
      invalidEvaluation = true;
    }
  }
  const admission = (() => {
    const instanceId = env.LAPLACE_G2_ADMISSION_INSTANCE_ID;
    if (env.LAPLACE_G2_MODE !== "real" || !instanceId || invalidEvaluation) return undefined;
    const reserved = evaluation?.reservedInstanceIds ?? [];
    if (reserved.some((id) => id !== instanceId)) return undefined;
    try {
      return createG1Admission({ key: env.LAPLACE_G2_ADMISSION_KEY ?? "", origin: env.LAPLACE_G2_PUBLIC_ORIGIN ?? "",
        publicInstanceIds: reserved.length ? [] : [instanceId], maxAcquisitions: Number(env.LAPLACE_G2_MAX_ACQUISITIONS ?? ""),
        windowMs: Number(env.LAPLACE_G2_ACQUISITION_WINDOW_MS ?? ""), evaluation }, "market");
    } catch {
      return undefined;
    }
  })();
  let setup: Promise<State> | undefined;
  let journal: Promise<State> | undefined;
  let startup: Promise<State> | undefined;
  let volumeLost = false;
  let running = false;

  async function configure(): Promise<State> {
    if (!env.LAPLACE_G2_MODE || env.LAPLACE_G2_MODE === "offline") return { status: "offline" };
    if (env.LAPLACE_G2_MODE !== "real") return blocked("INVALID_MODE");
    if (invalidEvaluation || evaluation && !admission && !pool) return blocked("INVALID_CONFIG");
    let config: ReturnType<typeof readConfiguration>;
    let binding: ReturnType<typeof parseMarketManifest>;
    let refs: Record<MarketActor, string>;
    let cursorKey: Buffer;
    let origin: string;
    let maxBidRateMicros: bigint;
    let rehearsal: ReturnType<typeof readRehearsal>;
    try {
      config = pool?.config ?? readConfiguration(env.LAPLACE_G2_CONFIG_PATH ?? "");
      binding = parseMarketManifest(config.manifestBytes, config.expectedSha256);
      rehearsal = readRehearsal("g2", env.LAPLACE_G2_REHEARSAL_PATH, env.LAPLACE_G2_REHEARSAL_SHA256);
      if (evaluation && (rehearsal || binding.instanceId !== env.LAPLACE_G2_ADMISSION_INSTANCE_ID)) return blocked("INVALID_CONFIG");
      try {
        ({ refs, maxBidRateMicros } = readMarketCatalog(config, binding.instanceId));
      } catch {
        return blocked("INVALID_CATALOG");
      }
      const encoded = env.LAPLACE_G2_CURSOR_KEY ?? "";
      cursorKey = Buffer.from(encoded, "base64url");
      origin = env.LAPLACE_G2_PUBLIC_ORIGIN ?? "";
      if (cursorKey.length !== 32 || cursorKey.toString("base64url") !== encoded ||
          new URL(origin).origin !== origin || !origin.startsWith("https://")) return blocked("INVALID_CONFIG");
    } catch {
      return blocked("MANIFEST_OR_CONFIG_UNAVAILABLE");
    }

    let volume: ReturnType<typeof bindVolume>;
    try {
      const db = env.LAPLACE_SQLITE_PATH ?? "";
      if (!db || resolve(db) !== db) return blocked("VOLUME_UNAVAILABLE");
      volume = bindVolume(deps.volumeRoot ?? "/data", db, config.volumeId);
    } catch {
      return blocked("VOLUME_UNAVAILABLE");
    }
    const assertStorage = () => {
      if (volumeLost) throw new Error("Market volume unavailable");
      try {
        volume.checkVolume();
      } catch {
        volumeLost = true;
        throw new Error("Market volume changed");
      }
    };

    let transport: Transport;
    try {
      transport = deps.transport ?? rpcTransport(env.LAPLACE_G2_RPC_URL ?? "", env.LAPLACE_SEPOLIA_READ_FALLBACK_URL);
      await createLocalMarketAdapter(transport, binding).verify();
    } catch {
      return blocked("CHAIN_BINDING_UNAVAILABLE");
    }

    let lens: LensTarget | undefined;
    if (lensPath && lensDigest) {
      try {
        lens = readMarketLensBinding(lensPath, lensDigest, binding);
      } catch {
        // G3 is optional. A broken binding leaves P11 unavailable while G2 can start normally.
      }
    }
    let execution: { signers: Awaited<ReturnType<typeof resolveSigners>>; provider: G1SignerProvider } | undefined;
    const runtime = createLocalMarketRuntime({
      binding, databasePath: volume.databasePath, transport, assertStorage, limits: config.fees,
      lens, rehearsal, evaluation,
      extendedLogWindows: Boolean(evaluation && !deps.transport && env.LAPLACE_SEPOLIA_READ_FALLBACK_URL),
      executionReady: () => Boolean(execution),
      capacity: { maxAmountAtoms: config.maxAmountAtoms, maxBidRateMicros, maxActions: config.maxActions, windowMs: config.windowMs },
      prepare: (role, draft, limits, beforeSign) => {
        if (!execution) throw new Error("Market signer unavailable");
        return execution.signers[roles.indexOf(role)].prepare(draft, limits, beforeSign);
      },
      submit: (bytes) => {
        if (!execution) throw new Error("Market signer unavailable");
        return execution.provider.submit(bytes);
      },
    });
    let provisioning: Promise<boolean> | undefined;
    function provisionExecution() {
      // A closed window defers the shared attempt until an authorized admission.
      if (rehearsal && !rehearsal.open() || evaluation && Date.now() >= evaluation.deadline) return Promise.resolve(false);
      return provisioning ??= bindExecution();
    }

    async function bindExecution() {
      try {
        assertStorage();
        let provider = deps.provider;
        const signerPath = env.LAPLACE_G2_SIGNERS_PATH;
        if (!provider && signerPath) {
          const budget = rehearsal ? runtime.remainingRehearsalBudget() : undefined;
          provider = createLocalG1SignerProvider(signerPath, transport, budget ? (address) => {
            const role = roles.find((role) => binding.actors[role].toLowerCase() === address.toLowerCase());
            if (!role) throw new Error("Market signer is outside the catalog");
            return budget[role];
          } : config.fees.maxCostWei, { retryProvisioningBalance: true });
        }
        if (!provider || typeof provider.submit !== "function") return false;
        const signers = await resolveSigners(provider, roles.map((role) => ({
          chainId: binding.chainId, instanceId: binding.instanceId, address: binding.actors[role], keyRef: refs[role],
        })));
        if (signers.some((signer, index) => signer.address.toLowerCase() !== binding.actors[roles[index]].toLowerCase())) return false;
        assertStorage();
        execution = { signers, provider };
        return true;
      } catch {
        return false;
      }
    }
    return { status: "ready", instanceId: binding.instanceId, runtime, http: createMarketHttp({ runtime, cursorKey, recoveryOrigin: origin }),
      provisionExecution, rehearsal: Boolean(rehearsal), hasLens: Boolean(lens), origin,
      policyIntentStorage() { assertStorage(); return volume.databasePath; } };
  }

  const configured = () => volumeLost ? Promise.resolve(blocked("VOLUME_UNAVAILABLE")) :
    setup ??= configure().catch(() => blocked("CONFIG_UNAVAILABLE"));

  async function prepareJournal(): Promise<State> {
    const host = await configured();
    if (host.status !== "ready") return host;
    try {
      host.runtime.checkStorage();
    } catch {
      return blocked("VOLUME_UNAVAILABLE");
    }
    return host;
  }

  const journalReady = () => volumeLost ? Promise.resolve(blocked("VOLUME_UNAVAILABLE")) :
    journal ??= prepareJournal().catch(() => blocked("CONFIG_UNAVAILABLE"));

  async function start(): Promise<State> {
    const host = await journalReady();
    if (host.status !== "ready") return host;
    return await host.provisionExecution() || host.rehearsal ? host : blocked("SIGNER_UNAVAILABLE");
  }

  const state = () => volumeLost ? Promise.resolve(blocked("VOLUME_UNAVAILABLE")) :
    startup ??= start().catch(() => blocked("CONFIG_UNAVAILABLE"));

  async function reconcileOnce() {
    if (running) return { status: "busy" as const };
    running = true;
    try {
      const host = await journalReady();
      if (host.status !== "ready") return { status: host.status, code: host.code };
      if (volumeLost) return blocked("VOLUME_UNAVAILABLE");
      const observation = await host.runtime.reconcile();
      return { status: "scanned" as const, kind: observation.kind };
    } catch {
      return volumeLost ? blocked("VOLUME_UNAVAILABLE") : { status: "retry" as const };
    } finally {
      running = false;
    }
  }

  const scheduler = createG1Scheduler({ reconcileOnce });
  let scheduled = false;
  function scheduleReceipts() {
    if (pool || scheduled || volumeLost) return;
    scheduled = true;
    scheduler.start();
  }

  async function httpForRequest() {
    const host = await state();
    if (host.status === "ready" || host.code === "SIGNER_UNAVAILABLE") scheduleReceipts();
    return host.status === "ready" ? host.http : unavailable;
  }

  async function receiptHttpForRequest() {
    const host = await configured();
    if (host.status !== "ready") return unavailable;
    scheduleReceipts();
    return host.http;
  }

  async function acquirePublic(instanceId: string, role: MarketActor, acquisition: PublicAcquisition, activeToken: string | null) {
    const host = await state();
    return host.status === "ready" && host.instanceId === instanceId && await host.provisionExecution() ?
      host.runtime.acquirePublic(instanceId, role, acquisition, activeToken) : { kind: "unavailable" as const };
  }

  return {
    async policyIntentReference(token: string | null) {
      const host = await configured();
      if (host.status !== "ready") return { ok: false as const, code: "SNAPSHOT_UNAVAILABLE" as const };
      const result = await host.runtime.readPolicyReference(token);
      return result.ok ? { ...result, storage: host.policyIntentStorage } : result;
    },
    sessions: createMarketSessionHttp(admission, acquirePublic),
    acquirePublic,
    http: {
      async policyImpact(request: Request) {
        // The verified read path never starts the execution bootstrap or scheduler.
        const host = lensPath && lensDigest ? await configured() : null;
        return (host?.status === "ready" && host.hasLens ? host.http : unavailable).policyImpact(request);
      },
      getOffers: async (request: Request) => (await httpForRequest()).getOffers(request),
      preflight: async (request: Request) => (await httpForRequest()).preflight(request),
      postAction: async (request: Request) => (await httpForRequest()).postAction(request),
      getAttempt: async (request: Request) => (await receiptHttpForRequest()).getAttempt(request),
      getTransaction: async (request: Request, hash: string) => (await receiptHttpForRequest()).getTransaction(request, hash),
    },
    async status() {
      const host = await state();
      return host.status === "ready" ? { status: host.status } : { status: host.status, code: host.code };
    },
    async checkRehearsalAdmission() {
      if (!env.LAPLACE_G2_REHEARSAL_PATH || !env.LAPLACE_G2_REHEARSAL_SHA256) return null;
      const host = await state();
      return host.status === "ready" && await host.provisionExecution() && host.runtime.canIssueRehearsal() ? host.origin : null;
    },
    // The operator can issue a pair to separate private contexts before anonymous admission.
    async issue(ttlMs?: number) {
      const host = await state();
      return host.status === "ready" && await host.provisionExecution() ? host.runtime.issue(ttlMs) : null;
    },
    reconcileOnce,
    stop: () => scheduler.stop(),
  };
}

export function createMarketHost(env: Environment = process.env, deps: Dependencies = {}) {
  return env.LAPLACE_G2_MODE === "real" && (env.LAPLACE_G2_POOL_PATH || env.LAPLACE_G2_POOL_SHA256) ?
    createMarketPoolHost(env, deps, createSingleMarketHost, readMarketCatalog) : createSingleMarketHost(env, deps);
}

const state = globalThis as typeof globalThis & { lapllaceG2Host?: ReturnType<typeof createMarketHost> };
export const defaultMarketHost = state.lapllaceG2Host ??= createMarketHost();
