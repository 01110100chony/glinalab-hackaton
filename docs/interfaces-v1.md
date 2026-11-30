# Interfaces v1

A [especificação de interfaces](../LapLace_Execucao_v2/execucao/INTERFACES.md) define seletores, campos HTTP, hash de política e economia. A [arquitetura](../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) define ciclos de vida e critérios de revalidação. A [ADR 0001](adr/0001-bootstrap.md) fixa as escolhas de integração do bootstrap.

- `@lapllace/contracts-api` publica os tipos v1, erros, origens de evidência, estados e unidades. O subpath `/validation` expõe validação de política, sessão, ações públicas e assistência. Os [schemas](../packages/contracts-api/schemas/) podem ser consumidos separadamente.
- [PolicyTypes.sol](../contracts/src/interfaces/PolicyTypes.sol) publica os tipos Solidity compartilhados. O [encoder de viem](../packages/chain/src/policy-hash.ts) serializa o domínio, rede, endereço do Registry e configuração por `abi.encode`. As [ABIs de transferência](../packages/chain/src/abi/transfer.ts) de C10/C11 são geradas por `forge build --root contracts` seguido de `node scripts/generate-transfer-abis.mjs`.
- [Fixtures v1](../fixtures/) são exemplos sintéticos de política, preço, concentração e requisições da UI. As quantidades JSON em atoms são strings decimais. Casos de aprovação e simulação dependem da implantação real.
- `DecisionProvider.assess(request, signal)` usa a entrada e a proveniência de [CONTRATOS_APIS.md](../LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md). O gerador `suggestCases` usa contrato separado em AI10/AI11. O bootstrap congela o schema da sugestão; a chamada do provedor depende do spike.

Mudanças em formato, domínio, seletor, unidade ou contrato HTTP passam por A1 antes de consumidores dependerem delas.
