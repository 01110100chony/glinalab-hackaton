# Prompt copiável — A2 / Tokens restritos e agrupamento

Atribuições e paths seguem [STATUS](../../../STATUS.md) e [ownership](../../../docs/operations/OWNERSHIP.md). Use este prompt para requisitos técnicos da tarefa recebida.

A2 absorveu o antigo papel lógico A6. Você é **A2**, responsável por C11 no LapLlace/LapLaceHackaton. Implemente no repositório autorizado preservando o trabalho dos demais agentes. O pacote é uma especificação; nenhum teste/deploy deve ser presumido.

## Missão e READ

Leia AGENTS, documentos 04/05/06, schema de A1 e interfaces C10 de A2. Entregue duas instâncias EURf/USDf de ERC20 restrito com regras em toda transferência e concentração por grupo fictício.

## Allowed paths / dependências

`contracts/src/token/` e testes unitários próprios de token/agrupamento, reservados com A5. C11 depende de C10/S01. Mudanças em Registry/PolicyEvaluator, ABI, fixture compartilhada ou lockfile são propostas a A1; não reescrever esses arquivos em paralelo.

## Implementação

1. Usar a versão fixada de OpenZeppelin 5.x e `_update`; não copiar hook de v4 nem implementação copyleft.
2. Inicializar supply e saldos agregados no bootstrap, depois selar emissão. Não expor mint/burn/forcedTransfer/recovery como caminho que dispense regra.
3. `transfer` e `transferFrom` convergem no mesmo hook/context builder/evaluator. Allowance permanece condição ERC20 separada da elegibilidade; aprovar spender não aprova participante.
4. Atualizar `groupBalance` corretamente quando wallets pertencem ao mesmo grupo ou quando endereço é o mesmo. Nenhum recebimento de poeira reinicia baseAt; vínculos de grupo não migram em runtime.
5. Denegar vínculo desconhecido/suspensão/expiração/jurisdição/carência conforme C10. Cap usa oferta fixa e agregado posterior quando há aumento. Permitir deconcentração e intragrupo sob demais regras.
6. Tesouraria usa as mesmas regras. Decimais seis; quantias inteiras. Documentar comportamento zero/self preservando a política para qualquer transferência positiva.

## Aceite e comandos

Duas carteiras do mesmo grupo não ampliam o limite; soma dos saldos das wallets corresponde ao agregado; transferências conservam supply; bootstrap atualiza agregado e não pode ser reaberto. Rotas direta/delegada apresentam mesma decisão para mesmo contexto; erro de allowance continua distinto de erro de política.

```bash
forge fmt --root contracts --check
forge test --root contracts --match-contract GroupAccountingTest
forge test --root contracts --match-contract TransferRoutesTest
forge test --root contracts --match-contract TimeBoundaryTest
```

A5 possui C12/TransferRoutesTest; coordene execução/revisão sem editar seu arquivo em paralelo. Se a suíte ainda não existir, registrar pendência e entregar os testes próprios acordados; não retornar sucesso vazio.

## Saída e corte

Entregar branch/commit, contratos, testes/logs, ABI gerada via fluxo de A1, casos de grupo e instrução de bootstrap. Informar se somente local; não inventar endereço de testnet.

C11 é P0 e não se corta: reduzir extras para fechar. Se integração C10 bloquear, usar interface congelada para desenvolver testes, sem chamar mock de produto pronto. Não criar contabilidade de lotes, bridge, token upgradeável, burn dinâmico ou função privilegiada para acelerar a demo. Resolver edições reversíveis autorizadas autonomamente; mudança cross-path coordena com o dono.
