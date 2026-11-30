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
    title: "Entrada inválida",
    message: "Verifique o ativo, o destinatário e a quantidade com até 6 casas decimais.",
    action: "Corrija os campos destacados e refaça a pré-verificação.",
    severity: "danger",
  },
  NOT_AUTHORIZED: {
    code: "NOT_AUTHORIZED",
    title: "Sessão ou papel sem autorização",
    message: "Esta ação não pertence ao perfil ativo nesta sessão.",
    action: "Reinicie a sessão de demonstração para continuar.",
    severity: "danger",
  },
  PARTY_NOT_APPROVED: {
    code: "PARTY_NOT_APPROVED",
    title: "Elegibilidade ausente ou revogada",
    message: "Uma das carteiras não possui aprovação vigente de compliance.",
    action: "Selecione um destinatário aprovado ou revise a habilitação com o operador.",
    severity: "danger",
  },
  APPROVAL_EXPIRED: {
    code: "APPROVAL_EXPIRED",
    title: "Aprovação expirada",
    message: "O prazo de validade da habilitação deste participante venceu.",
    action: "Renove a habilitação e refaça a pré-verificação antes de enviar.",
    severity: "danger",
  },
  LOCKUP_ACTIVE: {
    code: "LOCKUP_ACTIVE",
    title: "Carência mínima em vigor",
    message: "O ativo ainda cumpre o período mínimo de 7 dias desde a habilitação do grupo remetente.",
    action: "Aguarde a data de liberação informada. Pagamento de taxa não antecipa a carência.",
    severity: "danger",
  },
  CONCENTRATION_LIMIT: {
    code: "CONCENTRATION_LIMIT",
    title: "Limite de concentração excedido",
    message: "A soma das carteiras do grupo destinatário ultrapassaria o teto vigente sobre a oferta fixa.",
    action: "Reduza a quantidade para o máximo adicional permitido ou escolha outro destinatário.",
    severity: "danger",
  },
  JURISDICTION_BLOCKED: {
    code: "JURISDICTION_BLOCKED",
    title: "Par de jurisdições bloqueado",
    message: "A política ativa não autoriza transferências entre a jurisdição de origem e a de destino.",
    action: "Escolha um destinatário em jurisdição permitida (A ou B) ou consulte as políticas vigentes.",
    severity: "danger",
  },
  BALANCE_TOO_LOW: {
    code: "BALANCE_TOO_LOW",
    title: "Saldo disponível insuficiente",
    message: "O saldo disponível neste ativo é inferior ao valor solicitado.",
    action: "Reduza a quantidade para dentro do saldo disponível.",
    severity: "danger",
  },
  ALLOWANCE_TOO_LOW: {
    code: "ALLOWANCE_TOO_LOW",
    title: "Autorização de gasto insuficiente",
    message: "Falta autorização técnica de gasto (allowance) para a rota delegada.",
    action: "Autorize o valor separadamente — allowance não concede elegibilidade.",
    severity: "warn",
  },
  POLICY_CHANGED: {
    code: "POLICY_CHANGED",
    title: "Política alterada desde a consulta",
    message: "A configuração ou versão ativa mudou após a pré-verificação (proteção contra reativação indevida).",
    action: "Refaça a pré-verificação sobre a política vigente antes de confirmar.",
    severity: "warn",
  },
  ELIGIBILITY_CHANGED: {
    code: "ELIGIBILITY_CHANGED",
    title: "Estado de elegibilidade alterado",
    message: "A situação cadastral de uma das partes mudou após a consulta inicial.",
    action: "Atualize a sessão e reavalie as regras antes de enviar.",
    severity: "warn",
  },
  ECONOMIC_WINDOW_CHANGED: {
    code: "ECONOMIC_WINDOW_CHANGED",
    title: "Janela econômica atualizada",
    message: "Os parâmetros econômicos mudaram de janela.",
    action: "Recalcule os termos antes de prosseguir.",
    severity: "warn",
  },
  OFFER_TERMINAL: {
    code: "OFFER_TERMINAL",
    title: "Oferta encerrada",
    message: "A oferta já foi liquidada, cancelada ou expirou.",
    action: "Consulte o histórico e selecione outra oferta.",
    severity: "warn",
  },
  PROPOSAL_TERMINAL: {
    code: "PROPOSAL_TERMINAL",
    title: "Proposta encerrada",
    message: "Esta proposta não aceita mais liquidação.",
    action: "Verifique o histórico ou envie uma nova proposta.",
    severity: "warn",
  },
  SELF_REVIEW_FORBIDDEN: {
    code: "SELF_REVIEW_FORBIDDEN",
    title: "Autoaprovação bloqueada",
    message: "O proponente da política não pode aprovar a própria revisão.",
    action: "Encaminhe para outro revisor autorizado.",
    severity: "danger",
  },
  REVIEW_MISMATCH: {
    code: "REVIEW_MISMATCH",
    title: "Revisão incompatível com a base",
    message: "O relatório ou base informada não corresponde ao estado esperado.",
    action: "Gere uma nova comparação no snapshot atual.",
    severity: "warn",
  },
  IDEMPOTENCY_CONFLICT: {
    code: "IDEMPOTENCY_CONFLICT",
    title: "Conflito de chave de idempotência",
    message: "A mesma chave de idempotência foi reutilizada com parâmetros diferentes.",
    action: "Inicie uma nova tentativa ou acompanhe a operação já registrada.",
    severity: "warn",
  },
  SNAPSHOT_UNAVAILABLE: {
    code: "SNAPSHOT_UNAVAILABLE",
    title: "Snapshot histórico indisponível",
    message: "Não foi possível consultar o bloco informado sem alterar o contexto.",
    action: "Selecione um snapshot recente disponível.",
    severity: "warn",
  },
  RPC_UNAVAILABLE: {
    code: "RPC_UNAVAILABLE",
    title: "Camada de consulta temporariamente indisponível",
    message: "O serviço não respondeu dentro do tempo esperado.",
    action: "Aguarde e refaça a pré-verificação; nenhuma transação foi confirmada.",
    severity: "warn",
  },
  TX_STATUS_UNKNOWN: {
    code: "TX_STATUS_UNKNOWN",
    title: "Confirmação incerta após envio",
    message: "O envio excedeu o tempo limite antes de retornar um recibo final.",
    action: "Não reenvie automaticamente. Use Reconciliar estado para checar o resultado.",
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
  { bit: RULE_FAILURE.approval_expired, key: "approval_expired", label: "Aprovação vencida" },
  { bit: RULE_FAILURE.wallet_suspended_or_unlinked, key: "wallet_suspended_or_unlinked", label: "Carteira suspensa ou não vinculada" },
  { bit: RULE_FAILURE.jurisdiction, key: "jurisdiction", label: "Par de jurisdições bloqueado" },
  { bit: RULE_FAILURE.lockup, key: "lockup", label: "Carência mínima ainda ativa" },
  { bit: RULE_FAILURE.concentration, key: "concentration", label: "Teto agregado de concentração excedido" },
];

export function describeFailureMask(mask: number): FailureFlagInfo[] {
  return FAILURE_FLAG_DESCRIPTORS.filter((flag) => (mask & flag.bit) !== 0);
}
