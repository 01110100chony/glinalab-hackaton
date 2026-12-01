import { ERROR_CODES, RULE_FAILURE } from "@lapllace/contracts-api";

export type ErrorCode = (typeof ERROR_CODES)[number];

export interface ErrorDescriptor {
  code: ErrorCode;
  title: string;
  message: string;
  action: string;
  severity: "danger" | "warn";
}

export const ERROR_CATALOG: Record<ErrorCode, ErrorDescriptor> = {
  INVALID_INPUT: {
    code: "INVALID_INPUT",
    title: "Confira os dados informados.",
    message: "Use um valor positivo com até seis casas decimais e parâmetros válidos.",
    action: "Corrija o campo destacado e consulte novamente.",
    severity: "danger",
  },
  NOT_AUTHORIZED: {
    code: "NOT_AUTHORIZED",
    title: "Sessão sem autorização.",
    message: "Esta ação não pertence ao perfil ou lease ativo.",
    action: "Inicie ou renove a sessão antes de prosseguir.",
    severity: "danger",
  },
  PARTY_NOT_APPROVED: {
    code: "PARTY_NOT_APPROVED",
    title: "Participante sem aprovação.",
    message: "Uma das partes não possui habilitação ativa no registro de elegibilidade.",
    action: "Escolha um destinatário habilitado para continuar.",
    severity: "danger",
  },
  APPROVAL_EXPIRED: {
    code: "APPROVAL_EXPIRED",
    title: "Aprovação expirada.",
    message: "O prazo de validade da habilitação do participante expirou.",
    action: "Renove a habilitação e consulte as regras novamente.",
    severity: "danger",
  },
  LOCKUP_ACTIVE: {
    code: "LOCKUP_ACTIVE",
    title: "Carência mínima em vigor.",
    message: "O grupo ainda cumpre o prazo de sete dias desde a liberação do ativo.",
    action: "Aguarde a data de liberação. Taxas comerciais nunca antecipam a carência.",
    severity: "danger",
  },
  CONCENTRATION_LIMIT: {
    code: "CONCENTRATION_LIMIT",
    title: "Limite do grupo excedido.",
    message: "A soma das carteiras do grupo destinatário ultrapassaria o teto vigente.",
    action: "Reduza a quantidade para dentro da margem disponível ou troque o destinatário.",
    severity: "danger",
  },
  JURISDICTION_BLOCKED: {
    code: "JURISDICTION_BLOCKED",
    title: "Rota de jurisdição bloqueada.",
    message: "A política vigente não autoriza transferências entre a origem e o destino selecionados.",
    action: "Escolha um destinatário em jurisdição permitida (A ou B).",
    severity: "danger",
  },
  BALANCE_TOO_LOW: {
    code: "BALANCE_TOO_LOW",
    title: "Saldo insuficiente.",
    message: "O saldo disponível neste ativo é menor que a quantidade solicitada.",
    action: "Reduza a quantidade para dentro do saldo disponível.",
    severity: "danger",
  },
  ALLOWANCE_TOO_LOW: {
    code: "ALLOWANCE_TOO_LOW",
    title: "Autorização de gasto insuficiente.",
    message: "Falta allowance para o contrato movimentar o valor da operação.",
    action: "Aprove o gasto separadamente — allowance não substitui elegibilidade.",
    severity: "warn",
  },
  POLICY_CHANGED: {
    code: "POLICY_CHANGED",
    title: "Verifique novamente.",
    message: "A política ativa mudou desde a consulta anterior.",
    action: "Execute uma nova verificação sobre a política vigente antes de confirmar.",
    severity: "warn",
  },
  ELIGIBILITY_CHANGED: {
    code: "ELIGIBILITY_CHANGED",
    title: "Elegibilidade alterada.",
    message: "A habilitação de uma das partes mudou desde a consulta inicial.",
    action: "Consulte novamente para atualizar o veredito.",
    severity: "warn",
  },
  ECONOMIC_WINDOW_CHANGED: {
    code: "ECONOMIC_WINDOW_CHANGED",
    title: "Janela econômica atualizada.",
    message: "Os termos econômicos mudaram de janela antes da confirmação.",
    action: "Atualize o livro e gere novos termos antes de aceitar.",
    severity: "warn",
  },
  OFFER_TERMINAL: {
    code: "OFFER_TERMINAL",
    title: "Oferta encerrada.",
    message: "A oferta já foi liquidada, cancelada ou expirou.",
    action: "Selecione outra oferta aberta no livro.",
    severity: "warn",
  },
  PROPOSAL_TERMINAL: {
    code: "PROPOSAL_TERMINAL",
    title: "Proposta encerrada.",
    message: "Esta proposta não está mais aberta para aceite.",
    action: "Consulte o livro atualizado ou envie outra proposta.",
    severity: "warn",
  },
  SELF_REVIEW_FORBIDDEN: {
    code: "SELF_REVIEW_FORBIDDEN",
    title: "Autoaprovação bloqueada.",
    message: "O proponente da política não pode aprovar a própria revisão.",
    action: "Encaminhe para outro revisor autorizado.",
    severity: "danger",
  },
  REVIEW_MISMATCH: {
    code: "REVIEW_MISMATCH",
    title: "Revisão incompatível.",
    message: "A política ou base informada não corresponde ao snapshot atual.",
    action: "Gere uma nova consulta sobre a base vigente.",
    severity: "warn",
  },
  IDEMPOTENCY_CONFLICT: {
    code: "IDEMPOTENCY_CONFLICT",
    title: "Conflito de idempotência.",
    message: "A mesma chave já foi usada para outra operação.",
    action: "Consulte a tentativa registrada ou inicie uma nova intenção.",
    severity: "warn",
  },
  SNAPSHOT_UNAVAILABLE: {
    code: "SNAPSHOT_UNAVAILABLE",
    title: "Consulta indisponível.",
    message: "Não foi possível ler um snapshot verificado no momento.",
    action: "Tente novamente em instantes; nenhuma regra foi avaliada.",
    severity: "warn",
  },
  RPC_UNAVAILABLE: {
    code: "RPC_UNAVAILABLE",
    title: "Consulta indisponível.",
    message: "O serviço de rede não respondeu dentro do prazo.",
    action: "Tente consultar novamente; isso não indica bloqueio de regra.",
    severity: "warn",
  },
  TX_STATUS_UNKNOWN: {
    code: "TX_STATUS_UNKNOWN",
    title: "Confirmação pendente.",
    message: "A resposta do envio não chegou a tempo de confirmar o recibo.",
    action: "Consulte a tentativa existente sem enviar novamente.",
    severity: "warn",
  },
};

export interface FailureFlagInfo {
  bit: number;
  key: keyof typeof RULE_FAILURE;
  label: string;
}

const FAILURE_FLAG_DESCRIPTORS: FailureFlagInfo[] = [
  { bit: RULE_FAILURE.origin_not_approved, key: "origin_not_approved", label: "Origem sem aprovação vigente" },
  { bit: RULE_FAILURE.recipient_not_approved, key: "recipient_not_approved", label: "Destinatário sem aprovação vigente" },
  { bit: RULE_FAILURE.approval_expired, key: "approval_expired", label: "Aprovação expirada" },
  { bit: RULE_FAILURE.wallet_suspended_or_unlinked, key: "wallet_suspended_or_unlinked", label: "Carteira suspensa ou desvinculada" },
  { bit: RULE_FAILURE.jurisdiction, key: "jurisdiction", label: "Rota de jurisdição bloqueada" },
  { bit: RULE_FAILURE.lockup, key: "lockup", label: "Carência mínima em vigor" },
  { bit: RULE_FAILURE.concentration, key: "concentration", label: "Limite do grupo excedido" },
];

export function describeFailureMask(mask: number): FailureFlagInfo[] {
  return FAILURE_FLAG_DESCRIPTORS.filter((flag) => (mask & flag.bit) !== 0);
}

const FALLBACK_ERROR: ErrorDescriptor = {
  code: "RPC_UNAVAILABLE",
  title: "Operação não permitida.",
  message: "Verifique os dados informados e consulte as regras novamente.",
  action: "Consulte os detalhes técnicos ou tente novamente.",
  severity: "danger",
};

export function getErrorCatalogEntry(code?: string | null): ErrorDescriptor {
  if (!code) return FALLBACK_ERROR;
  if (Object.prototype.hasOwnProperty.call(ERROR_CATALOG, code)) {
    return ERROR_CATALOG[code as ErrorCode];
  }
  return FALLBACK_ERROR;
}
