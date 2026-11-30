# Interfaces v1

A [especificação de interfaces](../LapLace_Execucao_v2/execucao/INTERFACES.md) define seletores, campos HTTP, hash de política e economia. A [arquitetura](../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) define ciclos de vida e critérios de revalidação. A [ADR 0001](adr/0001-bootstrap.md) fixa as escolhas de integração do bootstrap.

- `@lapllace/contracts-api` publica os tipos v1, erros, origens de evidência, estados e unidades. O subpath `/validation` expõe validação de política, sessão, ações públicas e assistência. Os [schemas](../packages/contracts-api/schemas/) podem ser consumidos separadamente.
- [PolicyTypes.sol](../contracts/src/interfaces/PolicyTypes.sol) publica os tipos Solidity compartilhados. O [encoder de viem](../packages/chain/src/policy-hash.ts) serializa o domínio, rede, endereço do Registry e configuração por `abi.encode`. As [ABIs de transferência](../packages/chain/src/abi/transfer.ts) de C10/C11 são geradas por `forge build --root contracts` seguido de `node scripts/generate-transfer-abis.mjs`.
- [Fixtures v1](../fixtures/) são exemplos sintéticos de política, preço, concentração e requisições da UI. As quantidades JSON em atoms são strings decimais. Casos de aprovação e simulação dependem da implantação real.
- `DecisionProvider.assess(request, signal)` usa a entrada e a proveniência de [CONTRATOS_APIS.md](../LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md). O gerador `suggestCases` usa contrato separado em AI10/AI11. O bootstrap congela o schema da sugestão; a chamada do provedor depende do spike.

Mudanças em formato, domínio, seletor, unidade ou contrato HTTP passam por A1 antes de consumidores dependerem delas.

## Sessão de demonstração

`POST /api/demo-sessions` recebe `{scenario: "transfer"}` no G1. HTTP 201 devolve `{scenario, expiresAt, source}` e emite o cookie de lease `HttpOnly`. `expiresAt` é uma string decimal em segundos UTC. O valor atual de `source` é `"synthetic"`. A emissão de lease G1 verificado usará `"real"` com o mesmo envelope. A autorização sempre é conferida no servidor.

## Preflight HTTP de transferência

Envie `POST /api/preflight` na mesma origem de `POST /api/demo-sessions`. O navegador transporta o cookie `HttpOnly` do lease. O body contém somente `action: "TRANSFER"` e `args` com `asset`, `recipientRole` e `amountAtoms`. A consulta exige um lease real ativo com a reserva e o manifesto conferidos no servidor. O ambiente sem configuração verificada retorna indisponibilidade e mantém as fixtures restritas a desenvolvimento e testes.

Uma decisão consultada retorna HTTP 200 com `Cache-Control: no-store` e os seguintes campos.

| Campos | Semântica |
|---|---|
| `schemaVersion`, `action`, `requestId`, `origin`, `chainId` | `"1"`, `"TRANSFER"`, UUID, `"eth_call"` e `"11155111"`. |
| `snapshot`, `policyRef` | `{manifestHash, blockNumber, blockHash, blockTimestamp}` e `{configHash, activationEpoch}` do bloco canônico observado. |
| `materialResult` | `{allowed, failureMask, primaryReason, availableAt, maxIncomingAtoms, reasons}`. Máscara em decimal e códigos de motivo conforme as regras. `primaryReason` é nulo para máscara zero. `availableAt` usa segundos UTC e é zero quando a regra não indica espera. |
| `administrativeResult` | `{allowed, code}` da simulação da chamada `transfer`. Código nulo em sucesso, `TRANSFER_RESTRICTED` para restrição material ou `BALANCE_TOO_LOW` para saldo insuficiente. |
| `asset`, `recipientRole`, `amountAtoms` | Ação enumerada avaliada. |
| `sender`, `recipient`, `supplyAtoms` | Cada participante tem `{groupId, balanceAtoms, groupBalanceAtoms}` para o ativo consultado. `supplyAtoms` é a oferta fixa. Valores são strings decimais. |

HTTP 400 indica entrada inválida, 401 um lease ausente ou expirado, 403 um lease fora da instância verificada e 503 `SNAPSHOT_UNAVAILABLE` ou `RPC_UNAVAILABLE`. O envelope de erro segue `ApiError`. O retorno pode mostrar uma transferência permitida ou bloqueada no snapshot, sem recibo, hash de transação ou confirmação de execução. O endpoint de sessão ainda retorna apenas leases sintéticos nesta etapa de integração.
