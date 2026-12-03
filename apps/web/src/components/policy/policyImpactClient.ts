import { RULE_FAILURE } from "@lapllace/contracts-api";
import type { PolicyConfigJson, PolicyRefJson, SnapshotRefJson, UIntDec } from "@lapllace/contracts-api";
import { isCanonicalUintDec } from "../integration/atoms.ts";
import { isValidHexHash } from "../integration/publicTransferClient.ts";

export interface PolicyCaseLeg {
  asset: number;
  from: string;
  to: string;
  amountAtoms: UIntDec;
}

export interface PolicySideOutcome {
  material: {
    allowed: boolean;
    code: string | null;
    failedStep: number | null;
    availableAtoms: UIntDec;
    requiredAtoms: UIntDec;
    failureMask: UIntDec;
    primaryFailure: number;
    availableAt: UIntDec;
    maxIncomingAtoms: UIntDec;
  };
  administrative: {
    code: string | null;
    requiresReconsent: boolean;
  };
}

export interface PolicyImpactCaseResult {
  offerId: UIntDec;
  proposalId: UIntDec;
  label?: string;
  amountEurLabel?: string;
  steps: PolicyCaseLeg[];
  active: PolicySideOutcome;
  candidate: PolicySideOutcome;
  materialChanged: boolean;
}

export interface PolicyImpactResult {
  sourceKind: "eth_call" | "local-reference";
  originLabel: string;
  requestId: string;
  chainId: string;
  snapshot: SnapshotRefJson;
  policyRef: PolicyRefJson;
  candidateHash: string;
  cases: PolicyImpactCaseResult[];
  affectedOfferIds: UIntDec[];
  reconsentOfferIds: UIntDec[];
  humanReviewRequired: true;
  postActivationNote: string;
}

export type PolicyImpactFetchOutcome =
  | { ok: true; result: PolicyImpactResult }
  | { ok: false; status: number; code: string; message: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readDec(value: unknown): UIntDec | null {
  if (typeof value === "string" && isCanonicalUintDec(value)) return value;
  if (typeof value === "number" && Number.isInteger(value) && value >= 0) return String(value);
  return null;
}

function readParty(value: unknown): string | null {
  if (typeof value === "string") return value;
  return value === 0 || value === 1 || value === 2 ? String(value) : null;
}

function parseSideOutcome(raw: unknown): PolicySideOutcome | null {
  if (!isRecord(raw) || !isRecord(raw.material) || !isRecord(raw.administrative)) return null;
  const m = raw.material;
  const a = raw.administrative;
  const availableAtoms = readDec(m.availableAtoms);
  const requiredAtoms = readDec(m.requiredAtoms);
  const failureMask = readDec(m.failureMask);
  const availableAt = readDec(m.availableAt);
  const maxIncomingAtoms = readDec(m.maxIncomingAtoms);
  if (
    typeof m.allowed !== "boolean" ||
    !availableAtoms ||
    !requiredAtoms ||
    !failureMask ||
    !availableAt ||
    !maxIncomingAtoms ||
    typeof m.primaryFailure !== "number" ||
    typeof a.requiresReconsent !== "boolean"
  ) {
    return null;
  }
  return {
    material: {
      allowed: m.allowed,
      code: typeof m.code === "string" ? m.code : null,
      failedStep: typeof m.failedStep === "number" ? m.failedStep : null,
      availableAtoms,
      requiredAtoms,
      failureMask,
      primaryFailure: m.primaryFailure,
      availableAt,
      maxIncomingAtoms,
    },
    administrative: {
      code: typeof a.code === "string" ? a.code : null,
      requiresReconsent: a.requiresReconsent,
    },
  };
}

export function parsePolicyImpactResponse(raw: unknown): PolicyImpactResult | null {
  if (!isRecord(raw) || raw.schemaVersion !== "1" || raw.origin !== "eth_call") return null;
  if (raw.humanReviewRequired !== true || typeof raw.chainId !== "string") return null;
  if (!isValidHexHash(raw.candidateHash) || !isRecord(raw.snapshot) || !isRecord(raw.policyRef)) {
    return null;
  }
  const blockNumber = readDec(raw.snapshot.blockNumber);
  const blockTimestamp = readDec(raw.snapshot.blockTimestamp) ?? "0";
  const activationEpoch = readDec(raw.policyRef.activationEpoch);
  if (
    !blockNumber ||
    !activationEpoch ||
    !isValidHexHash(raw.snapshot.blockHash) ||
    !isValidHexHash(raw.snapshot.manifestHash) ||
    !isValidHexHash(raw.policyRef.configHash)
  ) {
    return null;
  }
  if (
    !Array.isArray(raw.cases) ||
    !Array.isArray(raw.affectedOfferIds) ||
    !Array.isArray(raw.reconsentOfferIds)
  ) {
    return null;
  }

  const parsedCases: PolicyImpactCaseResult[] = [];
  for (const item of raw.cases) {
    if (!isRecord(item) || !Array.isArray(item.steps)) return null;
    const offerId = readDec(item.offerId);
    const proposalId = readDec(item.proposalId);
    const active = parseSideOutcome(item.active);
    const candidate = parseSideOutcome(item.candidate);
    if (!offerId || !proposalId || !active || !candidate || typeof item.materialChanged !== "boolean") {
      return null;
    }
    const steps: PolicyCaseLeg[] = [];
    for (const s of item.steps) {
      if (!isRecord(s)) return null;
      const amountAtoms = readDec(s.amountAtoms);
      const from = readParty(s.from);
      const to = readParty(s.to);
      if (
        typeof s.asset !== "number" ||
        from === null ||
        to === null ||
        !amountAtoms
      ) {
        return null;
      }
      steps.push({ asset: s.asset, from, to, amountAtoms });
    }
    parsedCases.push({
      offerId,
      proposalId,
      steps,
      active,
      candidate,
      materialChanged: item.materialChanged,
    });
  }

  return {
    sourceKind: "eth_call",
    originLabel: "Consulta determinística on-chain (eth_call)",
    requestId: typeof raw.requestId === "string" ? raw.requestId : "lens-read",
    chainId: raw.chainId,
    snapshot: {
      blockNumber,
      blockHash: raw.snapshot.blockHash as `0x${string}`,
      blockTimestamp,
      manifestHash: raw.snapshot.manifestHash as `0x${string}`,
    },
    policyRef: {
      configHash: raw.policyRef.configHash as `0x${string}`,
      activationEpoch,
    },
    candidateHash: raw.candidateHash,
    cases: parsedCases,
    affectedOfferIds: raw.affectedOfferIds.filter((id): id is string => typeof id === "string"),
    reconsentOfferIds: raw.reconsentOfferIds.filter((id): id is string => typeof id === "string"),
    humanReviewRequired: true,
    postActivationNote:
      "Após revisão e ativação separadas no piloto, propostas antigas ainda elegíveis exigem novo consentimento antes da liquidação.",
  };
}

export async function postPolicyImpact(
  candidateConfig: PolicyConfigJson,
  cases: ReadonlyArray<{ offerId: UIntDec; proposalId: UIntDec }>,
  fetcher: typeof fetch = fetch,
): Promise<PolicyImpactFetchOutcome> {
  try {
    const response = await fetcher("/api/policy-impact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      cache: "no-store",
      body: JSON.stringify({ candidateConfig, cases }),
    });
    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      const code = isRecord(body) && typeof body.code === "string" ? body.code : "SNAPSHOT_UNAVAILABLE";
      const message =
        isRecord(body) && typeof body.message === "string"
          ? body.message
          : response.status === 401
            ? "Entre em uma sessão de mercado ou carregue o cenário local rotulado para simular impacto."
            : "Comparador on-chain indisponível neste ambiente.";
      return { ok: false, status: response.status, code, message };
    }

    const parsed = parsePolicyImpactResponse(body);
    if (!parsed) {
      return {
        ok: false,
        status: 502,
        code: "SNAPSHOT_UNAVAILABLE",
        message: "Resposta de comparação de políticas fora do contrato v1.",
      };
    }
    return { ok: true, result: parsed };
  } catch {
    return {
      ok: false,
      status: 503,
      code: "RPC_UNAVAILABLE",
      message: "Não foi possível alcançar o serviço de comparação de políticas.",
    };
  }
}

export const LOCAL_POLICY_ASSUMPTIONS = {
  supplyAtoms: "200000000",
  buyerGroupAtoms: "10000000",
  holdingSeconds: "604800",
} as const;

export function simulateLocalPolicyScenario(
  activePolicy: PolicyConfigJson,
  candidateConfig: PolicyConfigJson,
): PolicyImpactResult {
  const refSupplyAtoms = BigInt(LOCAL_POLICY_ASSUMPTIONS.supplyAtoms);
  const buyerHeldAtoms = BigInt(LOCAL_POLICY_ASSUMPTIONS.buyerGroupAtoms);
  const holdingSeconds = BigInt(LOCAL_POLICY_ASSUMPTIONS.holdingSeconds);

  const activeHash = `0x${"1a".repeat(32)}` as `0x${string}`;
  const candBytesChanged =
    candidateConfig.eur.capBps !== activePolicy.eur.capBps ||
    candidateConfig.eur.lockDurationSeconds !== activePolicy.eur.lockDurationSeconds ||
    candidateConfig.usd.capBps !== activePolicy.usd.capBps ||
    candidateConfig.usd.lockDurationSeconds !== activePolicy.usd.lockDurationSeconds ||
    candidateConfig.pairsMask !== activePolicy.pairsMask;
  const candHexSuffix = `${candBytesChanged ? "7e" : "1a"}`.repeat(32);

  const witnessOffers = [
    { offerId: "1", proposalId: "1", amountAtoms: 5_000_000n, amountLabel: "5,00 EURf", quoteAtoms: "5390000" },
    { offerId: "2", proposalId: "2", amountAtoms: 30_000_000n, amountLabel: "30,00 EURf", quoteAtoms: "32340000" },
  ] as const;

  function evaluate(policy: PolicyConfigJson, amount: bigint, quoteAtoms: UIntDec, requiresReconsent: boolean): PolicySideOutcome {
    const limit = refSupplyAtoms * BigInt(policy.eur.capBps) / 10_000n;
    const margin = limit > buyerHeldAtoms ? limit - buyerHeldAtoms : 0n;
    const maskNum = BigInt(policy.pairsMask);
    const baseRouteAllowed = (maskNum & (1n << 6n)) !== 0n;
    const quoteRouteAllowed = (maskNum & (1n << 9n)) !== 0n;
    const lock = BigInt(policy.eur.lockDurationSeconds) > holdingSeconds;
    const exceedsConcentration = buyerHeldAtoms + amount > limit;
    const baseMask =
      (baseRouteAllowed ? 0 : RULE_FAILURE.jurisdiction) |
      (lock ? RULE_FAILURE.lockup : 0) |
      (exceedsConcentration ? RULE_FAILURE.concentration : 0);
    const quoteRouteBlocked = baseMask === 0 && !quoteRouteAllowed;
    const mask = quoteRouteBlocked ? RULE_FAILURE.jurisdiction : baseMask;
    const allowed = mask === 0;
    const primaryFailure = !baseRouteAllowed || quoteRouteBlocked ? 5 : lock ? 6 : exceedsConcentration ? 7 : 0;
    return {
      material: { allowed, code: allowed ? null : "TRANSFER_RESTRICTED", failedStep: allowed ? null : quoteRouteBlocked ? 1 : 0,
        availableAtoms: quoteRouteBlocked ? "0" : margin.toString(),
        requiredAtoms: quoteRouteBlocked ? quoteAtoms : amount.toString(), failureMask: String(mask), primaryFailure,
        availableAt: !quoteRouteBlocked && lock ? (1796016000n - holdingSeconds + BigInt(policy.eur.lockDurationSeconds)).toString() : "0",
        maxIncomingAtoms: quoteRouteBlocked ? "0" : margin.toString() },
      administrative: { code: requiresReconsent ? "POLICY_CHANGED" : null, requiresReconsent },
    };
  }
  const cases: PolicyImpactCaseResult[] = witnessOffers.map((item) => {
    const active = evaluate(activePolicy, item.amountAtoms, item.quoteAtoms, false);
    const candidate = evaluate(candidateConfig, item.amountAtoms, item.quoteAtoms, candBytesChanged);
    return {
      offerId: item.offerId,
      proposalId: item.proposalId,
      label: `Oferta #${item.offerId} · Proposta #${item.proposalId} (${item.amountLabel})`,
      amountEurLabel: item.amountLabel,
      steps: [
        { asset: 0, from: "0", to: "1", amountAtoms: item.amountAtoms.toString() },
        { asset: 1, from: "1", to: "0", amountAtoms: item.quoteAtoms },
      ],
      active,
      candidate,
      materialChanged: active.material.allowed !== candidate.material.allowed,
    };
  });

  return {
    sourceKind: "local-reference",
    originLabel: "Cenário local rotulado · Referência mista",
    requestId: "local-policy-studio-ref",
    chainId: "31337",
    snapshot: {
      blockNumber: "148",
      blockHash: `0x${"4c".repeat(32)}`,
      blockTimestamp: "1796016000",
      manifestHash: `0x${"5d".repeat(32)}`,
    },
    policyRef: {
      configHash: activeHash,
      activationEpoch: "1",
    },
    candidateHash: `0x${candHexSuffix}`,
    cases,
    affectedOfferIds: cases.filter(({ materialChanged }) => materialChanged).map(({ offerId }) => offerId),
    reconsentOfferIds: cases
      .filter((c) => c.candidate.administrative.requiresReconsent)
      .map((c) => c.offerId),
    humanReviewRequired: true,
    postActivationNote:
      "Uma mudança de versão invalida o consentimento anterior. Uma proposta que continuar elegível pode ser refeita após uma ativação separada.",
  };
}
