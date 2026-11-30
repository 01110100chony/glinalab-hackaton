import {
  POLICY_DOMAIN_LABEL,
  RULE_FAILURE,
  SEPOLIA_CHAIN_ID,
  type ApiError,
  type Asset,
  type PolicyConfigJson,
  type RecipientRole,
  type UIntDec,
} from "@lapllace/contracts-api";
import { isDemoAction, isPolicyConfig } from "@lapllace/contracts-api/validation";
import {
  computeCapAtoms,
  formatAtomsParts,
  formatBrasiliaTimestamp,
  formatBpsPercent,
  formatConcentrationRatioBps,
  isCanonicalUintDec,
} from "./atoms";
import { ERROR_CATALOG } from "./errorCatalog";
import type {
  ConcentrationProjection,
  CorrectiveSuggestion,
  PreflightResponse,
  RecipientOption,
  RuleEvaluationItem,
  TransferGateway,
  TransferPreflightInput,
  TransferSessionState,
} from "./transferGateway";

const FIXTURE_POLICY_V1: PolicyConfigJson = {
  formatVersion: "1",
  eur: { capBps: "2500", lockDurationSeconds: "604800" },
  usd: { capBps: "2500", lockDurationSeconds: "604800" },
  pairsMask: "1632",
};

if (!isPolicyConfig(FIXTURE_POLICY_V1)) {
  throw new Error("Fixture policy-v1 inválida para o contrato schema v1.");
}

// Reference synthetic epoch timestamps aligned with fixtures/economic_scenarios.json (2026-11-30 BRT)
const BASE_NOW_EPOCH = 1796016000n;
const LOCK_BASE_EPOCH = BASE_NOW_EPOCH - 604800n - 86400n;
const VALID_UNTIL_EPOCH = BASE_NOW_EPOCH + 30n * 86400n;

function buildInitialRecipients(): RecipientOption[] {
  return [
    {
      role: "approved",
      displayName: "Bruno · P-0286",
      participantCode: "P-0286",
      groupId: "G-02",
      jurisdictionCode: 2,
      jurisdictionLabel: "Jurisdição B",
      approved: true,
      walletsCount: 2,
      walletBreakdownEurAtoms: ["100000000", "50000000"],
      eurGroupBalanceAtoms: "150000000",
      usdGroupBalanceAtoms: "110000000",
      scenarioNote: "Habilitado em Jurisdição B · 150,00 EURf somados em 2 carteiras.",
    },
    {
      role: "not-approved",
      displayName: "Carla · P-0312",
      participantCode: "P-0312",
      groupId: "G-03",
      jurisdictionCode: 1,
      jurisdictionLabel: "Jurisdição A",
      approved: false,
      walletsCount: 1,
      walletBreakdownEurAtoms: ["40000000"],
      eurGroupBalanceAtoms: "40000000",
      usdGroupBalanceAtoms: "65000000",
      scenarioNote: "Participante sem aprovação vigente no registro de elegibilidade.",
    },
    {
      role: "blocked-jurisdiction",
      displayName: "Diego · P-0409",
      participantCode: "P-0409",
      groupId: "G-04",
      jurisdictionCode: 3,
      jurisdictionLabel: "Jurisdição C",
      approved: true,
      walletsCount: 1,
      walletBreakdownEurAtoms: ["25000000"],
      eurGroupBalanceAtoms: "25000000",
      usdGroupBalanceAtoms: "90000000",
      scenarioNote: "Habilitado em Jurisdição C — rota A → C restrita pela política ativa.",
    },
    {
      role: "concentration-target",
      displayName: "Érica · P-0518",
      participantCode: "P-0518",
      groupId: "G-05",
      jurisdictionCode: 1,
      jurisdictionLabel: "Jurisdição A",
      approved: true,
      walletsCount: 2,
      walletBreakdownEurAtoms: ["180000000", "50000000"],
      eurGroupBalanceAtoms: "230000000",
      usdGroupBalanceAtoms: "140000000",
      scenarioNote: "Soma 230,00 EURf (23,00%) em 2 carteiras; margem adicional de 20,00 EURf.",
    },
  ];
}

function createInitialSession(counter: number): TransferSessionState {
  const padded = String(counter).padStart(3, "0");
  return {
    sessionId: `sim-${padded}`,
    mode: "development-fixture",
    origin: "fixture",
    networkLabel: "Sepolia (rede de teste)",
    chainId: SEPOLIA_CHAIN_ID,
    fictionalNotice: "Ativos fictícios EURf e USDf, sem valor monetário ou lastro real.",
    expiresAtEpoch: (BASE_NOW_EPOCH + 1800n).toString(),
    participant: {
      displayName: "Ana · P-0147",
      participantCode: "P-0147",
      groupId: "G-01",
      walletHint: "Carteira de sessão simulada #01",
      jurisdictionCode: 1,
      jurisdictionLabel: "Jurisdição A",
      approved: true,
      validUntilEpoch: VALID_UNTIL_EPOCH.toString(),
      groupEpoch: "1",
      walletEpoch: "1",
      eurBalanceAtoms: "150000000",
      usdBalanceAtoms: "320000000",
      eurAllowanceInfo: "Allowance ERC-20 é independente da elegibilidade cadastral.",
      usdAllowanceInfo: "Allowance ERC-20 é independente da elegibilidade cadastral.",
      lockupBaseAtEpoch: LOCK_BASE_EPOCH.toString(),
      lockupEndsAtEpoch: (LOCK_BASE_EPOCH + 604800n).toString(),
    },
    fixedSupply: {
      EURf: "1000000000",
      USDf: "1000000000",
    },
    policy: {
      label: `Política v1 · ${POLICY_DOMAIN_LABEL}`,
      config: FIXTURE_POLICY_V1,
      activationEpoch: "1",
      configHash: null,
      economicCycleDays: "30 dias (janela comercial do mercado secundário)",
    },
    recipients: buildInitialRecipients(),
  };
}

function makeApiError(
  code: ApiError["code"],
  requestId: string,
  details: ApiError["details"],
  retryable = false,
  customMessage?: string,
  customAction?: string,
): ApiError {
  const catalog = ERROR_CATALOG[code];
  return {
    code,
    message: customMessage ?? catalog.message,
    action: customAction ?? catalog.action,
    details,
    requestId,
    retryable,
  };
}

function isPairAllowed(pairsMask: UIntDec, fromJurisdiction: number, toJurisdiction: number): boolean {
  if (fromJurisdiction === 0 || toJurisdiction === 0) return false;
  const bit = BigInt(fromJurisdiction * 4 + toJurisdiction);
  return ((BigInt(pairsMask) >> bit) & 1n) === 1n;
}

function buildConcentrationProjection(
  session: TransferSessionState,
  recipient: RecipientOption,
  asset: Asset,
  amountAtoms: bigint,
): ConcentrationProjection {
  const fixedSupply = BigInt(session.fixedSupply[asset]);
  const capBps = asset === "EURf" ? session.policy.config.eur.capBps : session.policy.config.usd.capBps;
  const capAtoms = computeCapAtoms(session.fixedSupply[asset], capBps);

  const beforeBalance =
    asset === "EURf" ? BigInt(recipient.eurGroupBalanceAtoms) : BigInt(recipient.usdGroupBalanceAtoms);
  const walletBreakdown =
    asset === "EURf" ? recipient.walletBreakdownEurAtoms : [recipient.usdGroupBalanceAtoms];
  const afterBalance = beforeBalance + amountAtoms;
  const maxAdditional = capAtoms > beforeBalance ? capAtoms - beforeBalance : 0n;
  const exceedsCap = afterBalance > capAtoms;

  return {
    recipientGroupId: recipient.groupId,
    recipientWalletsCount: asset === "EURf" ? recipient.walletsCount : 1,
    walletBreakdownAtoms: walletBreakdown,
    beforeAtoms: beforeBalance.toString(),
    transferAtoms: amountAtoms.toString(),
    afterAtoms: afterBalance.toString(),
    fixedSupplyAtoms: fixedSupply.toString(),
    capBps,
    capAtoms: capAtoms.toString(),
    maxAdditionalAtoms: maxAdditional.toString(),
    beforePercentBps: formatConcentrationRatioBps(beforeBalance.toString(), fixedSupply.toString()),
    afterPercentBps: formatConcentrationRatioBps(afterBalance.toString(), fixedSupply.toString()),
    exceedsCap,
  };
}

function evaluateFixtureRules(
  session: TransferSessionState,
  input: TransferPreflightInput,
  requestId: string,
): PreflightResponse {
  const actionPayload = {
    action: "TRANSFER" as const,
    args: {
      asset: input.asset,
      recipientRole: input.recipientRole,
      amountAtoms: input.amountAtoms,
    },
  };

  if (!isDemoAction(actionPayload) || !isCanonicalUintDec(input.amountAtoms) || BigInt(input.amountAtoms) <= 0n) {
    throw new Error("Parâmetros fora do contrato canônico DemoAction.");
  }

  const recipient = session.recipients.find((r) => r.role === input.recipientRole) ?? session.recipients[0];
  const amount = BigInt(input.amountAtoms);
  const senderBalance = BigInt(
    input.asset === "EURf" ? session.participant.eurBalanceAtoms : session.participant.usdBalanceAtoms,
  );
  const assetPolicy = input.asset === "EURf" ? session.policy.config.eur : session.policy.config.usd;
  const concentration = buildConcentrationProjection(session, recipient, input.asset, amount);

  if (input.condition === "rpc-unavailable") {
    const rpcErr = makeApiError(
      "RPC_UNAVAILABLE",
      requestId,
      { condition: "rpc-unavailable", origin: "fixture" },
      true,
    );
    return {
      requestId,
      evaluatedAtEpoch: BASE_NOW_EPOCH.toString(),
      mode: session.mode,
      origin: "fixture",
      allowed: false,
      failureMask: 0,
      primaryError: rpcErr,
      availableAtEpoch: null,
      maxIncomingAtoms: concentration.maxAdditionalAtoms,
      policyLabel: session.policy.label,
      activationEpoch: session.policy.activationEpoch,
      configHash: session.policy.configHash,
      rules: [],
      concentration,
      correctiveSuggestion: {
        label: "Restaurar simulação normal",
        patch: { condition: "normal" },
      },
      actionPayload,
    };
  }

  let failureMask = 0;
  const originApproved = input.condition !== "eligibility-revoked" && session.participant.approved;
  const recipientApproved = recipient.approved;
  const approvalExpired = input.condition === "eligibility-revoked";
  const jurisdictionAllowed = isPairAllowed(
    session.policy.config.pairsMask,
    session.participant.jurisdictionCode,
    recipient.jurisdictionCode,
  );
  const lockupActive = input.condition === "lockup-active";
  const lockAvailableAt = lockupActive
    ? (BASE_NOW_EPOCH + 86400n).toString()
    : session.participant.lockupEndsAtEpoch;

  if (!originApproved) failureMask |= RULE_FAILURE.origin_not_approved;
  if (!recipientApproved) failureMask |= RULE_FAILURE.recipient_not_approved;
  if (approvalExpired) failureMask |= RULE_FAILURE.approval_expired;
  if (!jurisdictionAllowed) failureMask |= RULE_FAILURE.jurisdiction;
  if (lockupActive) failureMask |= RULE_FAILURE.lockup;
  if (concentration.exceedsCap) failureMask |= RULE_FAILURE.concentration;

  const eligibilityPassed = originApproved && recipientApproved && !approvalExpired;
  const balancePassed = amount <= senderBalance;
  const policyChanged = input.condition === "policy-changed";

  const rules: RuleEvaluationItem[] = [
    {
      id: "eligibility",
      name: "Elegibilidade",
      passed: eligibilityPassed,
      summary: eligibilityPassed
        ? "Origem e destinatário habilitados"
        : !originApproved || approvalExpired
          ? "Habilitação do remetente expirada ou revogada"
          : `${recipient.displayName} sem aprovação vigente`,
      detail: eligibilityPassed
        ? `${session.participant.displayName} e ${recipient.displayName} possuem aprovação válida até ${formatBrasiliaTimestamp(session.participant.validUntilEpoch)}.`
        : !originApproved || approvalExpired
          ? "A habilitação do grupo remetente está vencida ou revogada. Autorização de gasto não substitui aprovação cadastral."
          : `${recipient.displayName} não está aprovado para receber ativos neste cenário.`,
      limitText: `Validade até ${formatBrasiliaTimestamp(session.participant.validUntilEpoch)}`,
      conditionText: "Origem e destino aprovados, carteiras ativas e validade vigente.",
    },
    {
      id: "jurisdiction",
      name: "Jurisdição",
      passed: jurisdictionAllowed,
      summary: jurisdictionAllowed
        ? `Rota permitida (${session.participant.jurisdictionLabel} → ${recipient.jurisdictionLabel})`
        : `Rota bloqueada (${session.participant.jurisdictionLabel} → ${recipient.jurisdictionLabel})`,
      detail: jurisdictionAllowed
        ? "A política vigente autoriza transferências entre as jurisdições A e B."
        : `A matriz de jurisdições bloqueia transferências da ${session.participant.jurisdictionLabel} para a ${recipient.jurisdictionLabel}.`,
      limitText: "Permitidas: A ↔ A, A ↔ B, B ↔ B",
      conditionText: "Par origem → destino autorizado na matriz vigente.",
    },
    {
      id: "lockup",
      name: "Carência mínima",
      passed: !lockupActive,
      summary: lockupActive
        ? `Bloqueada até ${formatBrasiliaTimestamp(lockAvailableAt)}`
        : "Carência de 7 dias cumprida",
      detail: lockupActive
        ? "O prazo rígido de 7 dias ainda não venceu; taxa comercial nunca libera carência."
        : `Prazo de 7 dias liberado desde ${formatBrasiliaTimestamp(session.participant.lockupEndsAtEpoch)}.`,
      limitText: `Prazo rígido: 7 dias (${assetPolicy.lockDurationSeconds} s)`,
      conditionText: "Tempo decorrido desde a habilitação >= carência configurada.",
    },
    {
      id: "concentration",
      name: "Concentração por grupo",
      passed: !concentration.exceedsCap,
      summary: concentration.exceedsCap
        ? `${formatBpsPercent(concentration.afterPercentBps)} excede teto de ${formatBpsPercent(concentration.capBps)}`
        : `${formatBpsPercent(concentration.afterPercentBps)} de ${formatBpsPercent(concentration.capBps)} permitidos`,
      detail: `${recipient.groupId} soma ${formatAtomsParts(concentration.beforeAtoms).full} ${input.asset} em ${concentration.recipientWalletsCount} ${concentration.recipientWalletsCount === 1 ? "carteira" : "carteiras"}; após envio atinge ${formatAtomsParts(concentration.afterAtoms).full} ${input.asset}.`,
      limitText: `Teto ${formatBpsPercent(concentration.capBps)} (${formatAtomsParts(concentration.capAtoms).full} ${input.asset}) · Restante: ${formatAtomsParts(concentration.maxAdditionalAtoms).full} ${input.asset}`,
      conditionText: "Soma das carteiras do grupo destinatário <= teto sobre oferta fixa.",
    },
  ];

  let primaryError: ApiError | null = null;
  let correctiveSuggestion: CorrectiveSuggestion | null = null;

  if (policyChanged) {
    primaryError = makeApiError(
      "POLICY_CHANGED",
      requestId,
      { expectedEpoch: session.policy.activationEpoch, observedEpoch: "2" },
      true,
    );
    correctiveSuggestion = {
      label: "Sincronizar com política vigente",
      patch: { condition: "normal" },
    };
  } else if (!originApproved || approvalExpired) {
    primaryError = makeApiError(
      approvalExpired ? "APPROVAL_EXPIRED" : "PARTY_NOT_APPROVED",
      requestId,
      { groupId: session.participant.groupId, role: "origin" },
    );
    correctiveSuggestion = {
      label: "Restaurar aprovação do remetente",
      patch: { condition: "normal" },
    };
  } else if (!recipientApproved) {
    primaryError = makeApiError("PARTY_NOT_APPROVED", requestId, {
      recipientRole: recipient.role,
      groupId: recipient.groupId,
    });
    correctiveSuggestion = {
      label: "Trocar para destinatário aprovado (Bruno · P-0286)",
      patch: { recipientRole: "approved" },
    };
  } else if (!jurisdictionAllowed) {
    primaryError = makeApiError("JURISDICTION_BLOCKED", requestId, {
      fromJurisdiction: String(session.participant.jurisdictionCode),
      toJurisdiction: String(recipient.jurisdictionCode),
      pairsMask: session.policy.config.pairsMask,
    });
    correctiveSuggestion = {
      label: "Trocar para destinatário elegível (Bruno · Jurisdição B)",
      patch: { recipientRole: "approved" },
    };
  } else if (lockupActive) {
    primaryError = makeApiError(
      "LOCKUP_ACTIVE",
      requestId,
      { availableAt: lockAvailableAt, availableAtBrt: formatBrasiliaTimestamp(lockAvailableAt) },
      false,
      `A transferência fica disponível em ${formatBrasiliaTimestamp(lockAvailableAt)}. Pagamento de taxa não antecipa a carência.`,
    );
    correctiveSuggestion = {
      label: "Avançar relógio para pós-carência",
      patch: { condition: "normal" },
    };
  } else if (concentration.exceedsCap) {
    const maxAllowedFormatted = formatAtomsParts(concentration.maxAdditionalAtoms).full;
    primaryError = makeApiError(
      "CONCENTRATION_LIMIT",
      requestId,
      {
        maxIncomingAtoms: concentration.maxAdditionalAtoms,
        capBps: concentration.capBps,
        projectedAfterAtoms: concentration.afterAtoms,
      },
      false,
      `A posição agregada do grupo ${recipient.groupId} ultrapassaria ${formatBpsPercent(concentration.capBps)}; máximo adicional permitido: ${maxAllowedFormatted} ${input.asset}.`,
    );
    if (BigInt(concentration.maxAdditionalAtoms) > 0n) {
      correctiveSuggestion = {
        label: `Ajustar para máximo permitido (${maxAllowedFormatted} ${input.asset})`,
        patch: { amountAtoms: concentration.maxAdditionalAtoms },
      };
    } else {
      correctiveSuggestion = {
        label: "Trocar para destinatário abaixo do teto (Bruno · P-0286)",
        patch: { recipientRole: "approved" },
      };
    }
  } else if (!balancePassed) {
    primaryError = makeApiError(
      "BALANCE_TOO_LOW",
      requestId,
      {
        asset: input.asset,
        availableAtoms: senderBalance.toString(),
        requestedAtoms: amount.toString(),
      },
      false,
      `Saldo disponível de ${formatAtomsParts(senderBalance.toString()).full} ${input.asset} é menor que ${formatAtomsParts(input.amountAtoms).full} ${input.asset}.`,
    );
    if (senderBalance > 0n) {
      correctiveSuggestion = {
        label: `Ajustar para saldo disponível (${formatAtomsParts(senderBalance.toString()).full} ${input.asset})`,
        patch: { amountAtoms: senderBalance.toString() },
      };
    }
  }

  return {
    requestId,
    evaluatedAtEpoch: BASE_NOW_EPOCH.toString(),
    mode: session.mode,
    origin: "fixture",
    allowed: primaryError === null && failureMask === 0 && balancePassed,
    failureMask,
    primaryError,
    availableAtEpoch: lockupActive ? lockAvailableAt : session.participant.lockupEndsAtEpoch,
    maxIncomingAtoms: concentration.maxAdditionalAtoms,
    policyLabel: session.policy.label,
    activationEpoch: policyChanged ? "2" : session.policy.activationEpoch,
    configHash: session.policy.configHash,
    rules,
    concentration,
    correctiveSuggestion,
    actionPayload,
  };
}

function applyBalanceMutation(
  session: TransferSessionState,
  asset: Asset,
  recipientRole: RecipientRole,
  amountAtoms: bigint,
): TransferSessionState {
  const nextSenderEur =
    asset === "EURf"
      ? (BigInt(session.participant.eurBalanceAtoms) - amountAtoms).toString()
      : session.participant.eurBalanceAtoms;
  const nextSenderUsd =
    asset === "USDf"
      ? (BigInt(session.participant.usdBalanceAtoms) - amountAtoms).toString()
      : session.participant.usdBalanceAtoms;

  const nextRecipients = session.recipients.map((rec) => {
    if (rec.role !== recipientRole) return rec;
    if (asset === "EURf") {
      const firstWallet = BigInt(rec.walletBreakdownEurAtoms[0] ?? "0") + amountAtoms;
      const nextBreakdown = [firstWallet.toString(), ...rec.walletBreakdownEurAtoms.slice(1)];
      return {
        ...rec,
        walletBreakdownEurAtoms: nextBreakdown,
        eurGroupBalanceAtoms: (BigInt(rec.eurGroupBalanceAtoms) + amountAtoms).toString(),
      };
    }
    return {
      ...rec,
      usdGroupBalanceAtoms: (BigInt(rec.usdGroupBalanceAtoms) + amountAtoms).toString(),
    };
  });

  return {
    ...session,
    participant: {
      ...session.participant,
      eurBalanceAtoms: nextSenderEur,
      usdBalanceAtoms: nextSenderUsd,
    },
    recipients: nextRecipients,
  };
}

export interface FixtureGatewayOptions {
  initialSessionCounter?: number;
  initialRequestCounter?: number;
}

export function createFixtureTransferGateway(options?: FixtureGatewayOptions): TransferGateway {
  let sessionCounter = options?.initialSessionCounter ?? 1;
  let requestCounter = options?.initialRequestCounter ?? 1;

  const nextRequestId = (prefix: string) => {
    const id = `${prefix}-${String(requestCounter).padStart(4, "0")}`;
    requestCounter += 1;
    return id;
  };

  return {
    mode: "development-fixture",

    async createSession() {
      const session = createInitialSession(sessionCounter);
      sessionCounter += 1;
      return session;
    },

    async preflightTransfer(session, input) {
      const reqId = nextRequestId("preflight");
      return evaluateFixtureRules(session, input, reqId);
    },

    async executeTransfer(session, input, preflight, idempotencyKey) {
      const reqId = nextRequestId("exec");
      const nowEpoch = (BASE_NOW_EPOCH + BigInt(requestCounter)).toString();

      if (input.condition === "rpc-unavailable") {
        return {
          requestId: reqId,
          idempotencyKey,
          executedAtEpoch: nowEpoch,
          mode: session.mode,
          origin: "fixture",
          txState: "CREATED",
          txHash: null,
          blockNumber: null,
          explorerUrl: null,
          error: makeApiError("RPC_UNAVAILABLE", reqId, { idempotencyKey }, true),
          explanationSource: "Falha simulada antes da submissão da transferência.",
          balancesUpdated: false,
          updatedSession: session,
        };
      }

      if (input.condition === "tx-timeout-unknown") {
        return {
          requestId: reqId,
          idempotencyKey,
          executedAtEpoch: nowEpoch,
          mode: session.mode,
          origin: "fixture",
          txState: "UNKNOWN",
          txHash: null,
          blockNumber: null,
          explorerUrl: null,
          error: makeApiError("TX_STATUS_UNKNOWN", reqId, { idempotencyKey, reconciled: false }, true),
          explanationSource: "Tempo limite simulado após envio. Nenhuma confirmação foi emitida.",
          balancesUpdated: false,
          updatedSession: session,
        };
      }

      if (input.condition === "tx-reverted" || !preflight.allowed) {
        const revertError =
          preflight.primaryError ??
          makeApiError(
            "PARTY_NOT_APPROVED",
            reqId,
            { idempotencyKey, simulatedRevert: true },
            false,
            "A execução foi revertida na verificação final de regras.",
            "Saldos preservados integralmente. Revise elegibilidade e refaça a pré-verificação.",
          );
        return {
          requestId: reqId,
          idempotencyKey,
          executedAtEpoch: nowEpoch,
          mode: session.mode,
          origin: "fixture",
          txState: "MINED_REVERT",
          txHash: null,
          blockNumber: null,
          explorerUrl: null,
          error: revertError,
          explanationSource:
            "Reversão simulada na validação final do contrato; nenhum saldo foi alterado.",
          balancesUpdated: false,
          updatedSession: session,
        };
      }

      const amount = BigInt(input.amountAtoms);
      const updatedSession = applyBalanceMutation(session, input.asset, input.recipientRole, amount);

      return {
        requestId: reqId,
        idempotencyKey,
        executedAtEpoch: nowEpoch,
        mode: session.mode,
        origin: "fixture",
        txState: "MINED_SUCCESS",
        txHash: null,
        blockNumber: null,
        explorerUrl: null,
        error: null,
        explanationSource:
          "Transferência concluída em simulação local. Recibos em rede de teste ficam disponíveis na integração ao vivo.",
        balancesUpdated: true,
        updatedSession,
      };
    },

    async reconcileTransfer(session, previousExecution, input) {
      const reqId = nextRequestId("reconcile");
      const nowEpoch = (BASE_NOW_EPOCH + BigInt(requestCounter)).toString();
      const amount = BigInt(input.amountAtoms);
      const updatedSession = applyBalanceMutation(session, input.asset, input.recipientRole, amount);

      return {
        requestId: reqId,
        idempotencyKey: previousExecution.idempotencyKey,
        executedAtEpoch: nowEpoch,
        mode: session.mode,
        origin: "fixture",
        txState: "MINED_SUCCESS",
        txHash: null,
        blockNumber: null,
        explorerUrl: null,
        error: null,
        explanationSource:
          "Estado reconciliado na simulação local sem reenviar a operação.",
        balancesUpdated: true,
        updatedSession,
      };
    },
  };
}
