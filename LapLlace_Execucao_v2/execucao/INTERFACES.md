# Interfaces canônicas de planejamento — v1

Este arquivo congela nomes, unidades e assinaturas para o scaffold. **Não contém uma API implantada, ABI compilada ou contrato auditado.** O integrador deve gerar a ABI real a partir do Solidity implementado e verificar as assinaturas abaixo. Não criar ABI JSON ou endereços fictícios que pareçam deployment existente.

## 1. Dados JSON, unidades e mapeamento ABI

Todo inteiro derivado da ABI é uma **string decimal canônica**: `"0"` ou sequência sem zeros à esquerda, sem expoente, sinal positivo ou separador. Amounts e taxas não são floats. Valores assinados só aparecem em deltas/ganhos comparativos. Identificadores opacos HTTP continuam strings; flags são booleanas.

| JSON | Solidity | Unidade/semântica |
|---|---|---|
| `formatVersion` | `uint16 formatVersion` | `"1"` |
| `eur.capBps` / `usd.capBps` | `uint16 maxConcentrationBps` | 1..10000 bps |
| `lockDurationSeconds` | `uint64 lockDurationSeconds` | segundos, inclusive zero se política permitir |
| `pairsMask` | `uint16 allowedPairsMask` | bit `fromJurisdiction * 4 + toJurisdiction` |
| `configHash` | `bytes32` | hex com prefixo 0x e 64 dígitos |
| `activationEpoch` | `uint64` | contador monotônico de ativação |
| `baseAmountAtoms`, saldos, custos | `uint256` | unidades mínimas de 10^-6 |
| `rateMicros` | `uint256` | USDf/EURf × 10^6 |
| `expiresAt`, `createdAt` | `uint64` | UTC epoch seconds; UI pode mostrar Brasília |
| `groupEpoch`, `walletEpoch` | `uint64` | incrementos em mudanças materiais |

Par canônico: **base EURf, quote USDf**, ambos com 6 decimais. `pairsMask="1632"` habilita apenas A→A, A→B, B→A, B→B, com A=1 e B=2. Unknown=0 nunca habilitado; C=3 fica negada nas fixtures. Os nomes JSON curtos `capBps`/`pairsMask` mapeiam explicitamente os nomes Solidity longos; não manter dois schemas JSON concorrentes.

O schema em [schemas/policy.schema.json](schemas/policy.schema.json) rejeita campos adicionais. A validação de limites numéricos uint64/uint16 e bits proibidos é adicional à sintaxe de strings. O script fornecido implementa somente o subconjunto de JSON Schema utilizado por esse arquivo e verifica os limites semânticos; não é um validador geral.

```ts
// Tipos legíveis da especificação; validar em runtime, não apenas por cast.
type UIntDec = string;
type Hash32 = string;
type Address = string;
type PolicyConfigJson = {
  formatVersion: "1";
  eur: { capBps: UIntDec; lockDurationSeconds: UIntDec };
  usd: { capBps: UIntDec; lockDurationSeconds: UIntDec };
  pairsMask: UIntDec;
};
type PolicyRefJson = { configHash: Hash32; activationEpoch: UIntDec };
type SnapshotRefJson = {
  blockNumber: UIntDec;
  blockHash: Hash32;
  blockTimestamp: UIntDec;
  manifestHash: Hash32;
};
```

## 2. Tipos Solidity e identidade

```solidity
struct AssetPolicy {
    uint16 maxConcentrationBps;
    uint64 lockDurationSeconds;
}
struct PolicyConfig {
    uint16 formatVersion;
    AssetPolicy eur;
    AssetPolicy usd;
    uint16 allowedPairsMask;
}
struct PolicyRef {
    bytes32 configHash;
    uint64 activationEpoch;
}
struct SnapshotRef {
    uint64 blockNumber;
    bytes32 blockHash;
    uint64 blockTimestamp;
    bytes32 manifestHash;
}
```

Domínio canônico proposto: `bytes32 constant POLICY_DOMAIN = keccak256("LapLlace.PolicyConfig.v1");`.

```solidity
configHash = keccak256(abi.encode(
    POLICY_DOMAIN,
    block.chainid,       // uint256
    address(registry),   // endereço do PolicyRegistry deste cenário
    config.formatVersion,
    config.eur,          // tuple(uint16,uint64)
    config.usd,          // tuple(uint16,uint64)
    config.allowedPairsMask
));
```

Usar `abi.encode`, não `abi.encodePacked` ou hash do texto JSON. viem deve codificar esses mesmos tipos/ordem. `candidateId` é identificador administrativo separado; nonce/proponente/bloco de registro não entram no `configHash`. Cada ativação incrementa `activationEpoch`, inclusive retorno A→B→A. Consentimento e `expectedBase` comparam hash **e** epoch.

## 3. Assinaturas de contrato

As assinaturas abaixo são de especificação; nomes de retorno não integram o seletor. Valores retornados estruturados devem ser gerados do código real. Não publicar seletores hex calculados a partir de uma ABI que ainda não foi implementada.

### Política e revisão

```solidity
function activePolicy() external view returns (PolicyRef memory);
function hashConfig(PolicyConfig calldata config) external view returns (bytes32);
function proposePolicy(PolicyConfig calldata config, PolicyRef calldata expectedBase)
    external returns (uint256 candidateId);
function reviewPolicy(uint256 candidateId, bytes32 reportHash,
    SnapshotRef calldata snapshot, PolicyRef calldata expectedBase)
    external returns (uint256 reviewId);
function activatePolicy(uint256 candidateId, uint256 reviewId,
    PolicyRef calldata expectedActive) external returns (PolicyRef memory);
```

`reviewPolicy` significa **aprovar explicitamente** uma revisão. Rejeitar uma candidata não cria um review aprovado; pode ser registro off-chain de decisão no P0. Se o produto acrescentar rejeição on-chain, deve criar método/estado separado documentado, sem reutilizar silenciosamente o método de aprovação.

- `proposePolicy` grava configuração imutável, proponente e base hash+epoch.
- `reviewPolicy` exige `REVIEWER_ROLE`, `msg.sender != proposer` e base atual correspondente. Guarda revisor, candidateId/configHash, base, reportHash e snapshot de forma imutável. Ambos os papéis no mesmo endereço não autorizam autoaprovação.
- `activatePolicy` exige `ACTIVATOR_ROLE`, review aprovado pertencente àquela candidata/configuração/base e igualdade de expectedActive. Não basta o cliente fornecer um reportHash arbitrário.
- Snapshot e hash do relatório são referências de evidência submetidas pelo revisor; não são prova on-chain de que testes ou consultas realmente ocorreram. Configuração muda → nova candidata/revisão.
- Chaves distintas controladas pelo mesmo humano demonstram papéis técnicos, não independência humana. Autorizações públicas só se aplicam à instância isolada de demo.

### Mercado fixo EURf/USDf

```solidity
function createOffer(uint256 baseAmountAtoms, uint64 expiresAt,
    PolicyRef calldata expectedPolicy) external returns (uint256 offerId);
function createProposal(uint256 offerId, uint256 bidRateMicros,
    uint64 requestedExpiresAt, PolicyRef calldata expectedPolicy)
    external returns (uint256 proposalId);
function withdrawProposal(uint256 offerId, uint256 proposalId) external;
function rejectProposal(uint256 offerId, uint256 proposalId) external;
function cancelOffer(uint256 offerId) external;
function acceptProposal(uint256 offerId, uint256 proposalId,
    PolicyRef calldata expectedPolicy, bytes32 expectedTermsHash) external;
```

O Market tem endereços base/quote/tesouraria configurados no bootstrap. A cotação fictícia de referência é configurada/identificada no cenário, não uma URL ou cotação externa fornecida livremente pelo cliente. Vendedor/comprador derivam de `msg.sender`, nunca de campo de autoridade confiado ao HTTP. Propostas e custos são computados e registrados no contrato. Não há escrow ou parcial.

`expectedTermsHash` cobre rede/Market, offerId, proposalId, seller, buyer, tokens, quantidade, preço, custos, líquido, prazo, versão econômica e PolicyRef. Capturar groupEpoch e walletEpoch das partes; mudanças materiais invalidam consentimento antigo mesmo após reaprovação. Snapshot de taxa não muda silenciosamente.

### Lens sem candidata previamente registrada

```solidity
function previewTrade(PolicyConfig calldata candidateConfig,
    uint256 offerId, uint256 proposalId)
    external view returns (TradePreview memory);
```

`TradePreview` deve conter: `evaluatedConfigHash`; `observedActive` (PolicyRef); `materialAllowed`; `administrativeCode`; `requiresReconsent`; `failedStep` (255 se nenhum); `blockNumber`; `blockTimestamp`; e etapas/razões estruturadas. Não inventar activationEpoch para uma candidata ainda não ativada: a referência ativa observada e o hash hipotético são campos diferentes.

Receber configuração em calldata evita consultar registro que não existia no bloco histórico. A Lens e os demais contratos precisam existir no bloco escolhido; erro de snapshot não pode virar chamada latest silenciosa. `blockHash` vem do RPC, não de `blockhash(block.number)`.

Compartilhar em Solidity `SettlementPlan.build`, `TransferContextLib`, `PolicyEvaluator` e `SettlementPreview.run`. O overlay em memória é indexado por token+carteira e token+grupo e consome saldo/allowance em sequência: EURf vendedor→comprador; USDf comprador→vendedor; USDf comprador→tesouraria. O aceite usa o mesmo plano; cada token ainda revalida no hook. Resultado negativo não significa aplicação parcial dos deltas. TS não é motor de regras.

### Representação canônica para seletores

```text
hashConfig((uint16,(uint16,uint64),(uint16,uint64),uint16))
proposePolicy((uint16,(uint16,uint64),(uint16,uint64),uint16),(bytes32,uint64))
reviewPolicy(uint256,bytes32,(uint64,bytes32,uint64,bytes32),(bytes32,uint64))
activatePolicy(uint256,uint256,(bytes32,uint64))
createOffer(uint256,uint64,(bytes32,uint64))
createProposal(uint256,uint256,uint64,(bytes32,uint64))
withdrawProposal(uint256,uint256)
rejectProposal(uint256,uint256)
cancelOffer(uint256)
acceptProposal(uint256,uint256,(bytes32,uint64),bytes32)
previewTrade((uint16,(uint16,uint64),(uint16,uint64),uint16),uint256,uint256)
```

## 4. Economia e fronteira de vencimento

Fórmulas em inteiros com floor:

```text
gross = baseAmountAtoms * bidRateMicros // 1_000_000
spread = gross * spreadBps // 10_000
penalty = gross * appliedPenaltyBps // 10_000
sellerNet = gross - spread - penalty
buyerTotal = gross
treasury = spread + penalty
```

O deságio já está em `bidRateMicros`; não subtraí-lo outra vez. Antes da maturidade do ciclo, a proposta expira em `min(offerExpiresAt, requestedExpiresAt, economicWindowEnd)`. O prazo é exclusivo: `now < expiresAt`.

Na implementação Solidity, usar `Math.mulDiv` do OpenZeppelin com arredondamento para baixo nos produtos/divisões, ou demonstrar limites explícitos que impeçam overflow antes de multiplicar. O resultado precisa caber em uint256; não usar casts que truncam. Validar `baseAt + lockDurationSeconds <= type(uint64).max` e `cycleStartsAt + cycleDurationSeconds <= type(uint64).max` antes de converter/gravar o prazo; rejeitar configuração/contexto fora do intervalo. O Python possui inteiros de precisão arbitrária: o checker de fixtures não substitui esses testes de overflow no contrato.

**No instante da maturidade e depois dela:** proposta nova cobra penalidade zero e usa `min(offerExpiresAt, requestedExpiresAt)`, sem ficar artificialmente limitada a uma fronteira passada. Proposta antiga vence na fronteira e não muda de preço sozinha. Carência de 7 dias é bloqueio distinto e nunca comprado pela penalidade.

Fixtures: favorável bruto 32,34/líquido 31,6932/estrutura 0,6468; deságio 6% bruto 31,02/líquido 30,3996/estrutura 0,6204; pós-maturidade bruto 32,34/líquido 32,0166/estrutura 0,3234. São escolhas de cenário, não condições da Glina ou dados empíricos.

Concentração canônica: duas carteiras somam 100+50=150 EURf; compra 30 →180/1000=18%; teto 25% permite e teto 15% nega. Igualdade 120+30=150/1000=15% permite. O checker só confirma essa conta, não aprovação, saldo/allowance real ou demais regras.

## 5. Mapa HTTP e schemas de entrada

Este é um mapa de contrato; nenhum servidor ou OpenAPI gerado é apresentado como existente. Entrada desconhecida é rejeitada. Sessão pública usa cookie HttpOnly/SameSite e identifica apenas cenário fictício; cliente não escolhe private key ou admin.

| Rota | Contrato de entrada | Resposta/limite |
|---|---|---|
| GET `/api/config` | sem body | schemaVersion, mode, chainId, endereços reais quando implantados, par, decimais, versões |
| POST `/api/demo-sessions` | `{scenario: string-enum}` | lease de cenário isolado; cookie; expiresAt |
| GET `/api/offers` | cursor opaco opcional | ofertas/propostas, snapshot e estados derivados |
| POST `/api/preflight` | `{action, args}` com ação enumerada abaixo | `policyRef`, snapshot, material/administrativeResult, custos e razões; sem assinatura |
| POST `/api/demo-actions` | mesma união action/args; Idempotency-Key obrigatório | requestId, txHash quando houver, estado de envio; nunca calldata/target arbitrário |
| GET `/api/transactions/:hash` | hash32 do cenário | receipt/status/proveniência; pending/unknown não é confirmação |
| POST `/api/policy-comparisons` | `{candidateConfig: PolicyConfigJson, offerProposalIds: [{offerId,proposalId}], snapshotBlockNumber: UIntDec}` | relatório por oferta/proposta no mesmo bloco; deduplicação; limites de quantidade |
| POST `/api/decision-reviews` | DecisionRequest de `providers/CONTRATOS_APIS.md` | DecisionResult canônico; assess; sem autoridade de política |
| GET `/api/evidence/:id` | id opaco autorizado | evidência com origem live/replay/fixture, referências e limitações |
| POST `/api/operator/policies/propose` | `{candidateConfig, expectedBase: PolicyRefJson}` | auth operador; candidateId/txHash; chave restrita à instância |
| POST `/api/operator/policies/review` | `{candidateId, reportHash, snapshot: SnapshotRefJson, expectedBase}` | auth revisor distinto; reviewId/txHash; gesto explícito de aprovar |
| POST `/api/operator/policies/activate` | `{candidateId,reviewId,expectedActive:PolicyRefJson}` | auth ativador; novo PolicyRef/txHash; fora do signer público genérico |

União de ações públicas permitidas: `TRANSFER` (`asset` EURf ou USDf, `recipientRole` enumerado, `amountAtoms`); `APPROVE_SPEND` (`asset`, `amountAtoms`, spender fixo Market); `CREATE_OFFER` (`baseAmountAtoms`, `expiresAt`, `expectedPolicy`); `CREATE_PROPOSAL` (`offerId`, `bidRateMicros`, `requestedExpiresAt`, `expectedPolicy`); `WITHDRAW_PROPOSAL`/`REJECT_PROPOSAL` (`offerId`,`proposalId`); `CANCEL_OFFER` (`offerId`); `ACCEPT_PROPOSAL` (`offerId`,`proposalId`,`expectedPolicy`,`expectedTermsHash`). Sessão verifica que o papel atribuído pode executar a ação. Não oferecer `ACTIVATE_POLICY` nessa união.

O acesso a revogação e outros controles do cenário de demonstração deve ser um fluxo autorizado próprio, limitado a ações enumeradas naquela instância. Não adicionar uma rota pública de administração global para facilitar a filmagem.

Mesma Idempotency-Key/sessão/bodyHash retorna a mesma requisição; mesma chave com outro body retorna 409. Estados: CREATED, SIGNED, BROADCAST, MINED_SUCCESS, MINED_REVERT, UNKNOWN. Depois de envio incerto, reconciliar antes de reemitir.

## 6. Erros estáveis

Envelope JSON: `{code, message, action, details, requestId, retryable}`. `details` só inclui dados técnicos permitidos e números como strings. Motivo amigável é distinguido de receipt e de preflight. Não expor stack, API key ou contrato de usuário desconhecido.

| Código | Classe/ação |
|---|---|
| INVALID_INPUT | corrigir campo/unidade; HTTP 400 |
| NOT_AUTHORIZED | papel/sessão não autorizado; 401/403 |
| PARTY_NOT_APPROVED / APPROVAL_EXPIRED | revisão de elegibilidade |
| LOCKUP_ACTIVE | aguardar availableAt; custo não libera |
| CONCENTRATION_LIMIT | reduzir quantidade; maxIncomingAtoms |
| JURISDICTION_BLOCKED | rever política sintética |
| BALANCE_TOO_LOW / ALLOWANCE_TOO_LOW | revisar saldo/autorizar gasto |
| POLICY_CHANGED | renovar consentimento hash+epoch |
| ELIGIBILITY_CHANGED | groupEpoch/walletEpoch mudou |
| ECONOMIC_WINDOW_CHANGED | nova proposta com custos atuais |
| OFFER_TERMINAL / PROPOSAL_TERMINAL | consultar histórico |
| SELF_REVIEW_FORBIDDEN / REVIEW_MISMATCH | revisor distinto ou revisão correspondente |
| IDEMPOTENCY_CONFLICT | chave usada com body diferente;409 |
| SNAPSHOT_UNAVAILABLE | escolher novo snapshot; sem fallback silencioso |
| RPC_UNAVAILABLE / TX_STATUS_UNKNOWN | aguardar/reconciliar; não afirmar revert |

`failureMask` de regras: bit 0 origin_not_approved; bit 1 recipient_not_approved; bit 2 approval_expired; bit 3 wallet_suspended_or_unlinked; bit 4 jurisdiction; bit 5 lockup; bit 6 concentration. Ordem principal: vínculo/eligibilidade, jurisdição, carência, concentração. Falhas de operação financeira/allowance e administrativos têm códigos próprios. Se a implementação expuser primeiro o erro nativo ERC20 de allowance, o adapter deve preservá-lo; não alegar que máscara combinada reproduz a ordem do revert sem teste.

## 7. Executar somente a conferência de especificação

Na raiz deste pacote:

```bash
python3 execucao/scripts/check_spec.py
```

Ou a partir de qualquer diretório, usando o caminho absoluto do script. Requer só Python 3 e biblioteca padrão. Confere fixtures de política, aritmética, unidades, soma de custos, fronteira de maturidade e exemplo de concentração. **Não chama RPC, não chama modelo, não compila contrato e não testa o produto.** O mercado final usará o mecanismo Solidity único, não este script Python.
