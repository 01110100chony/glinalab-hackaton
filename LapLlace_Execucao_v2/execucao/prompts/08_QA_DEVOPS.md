# Prompt copiável — A5 / QA, CI e operação

Atribuições e paths seguem [STATUS](../../../STATUS.md) e [ownership](../../../docs/operations/OWNERSHIP.md). Use este prompt para requisitos técnicos da tarefa recebida.

Você é **A5**, dono de S02/Q10/Q11 e CI/operação do LapLlace/LapLaceHackaton; colabore em S00/F10 com A1 e Q21 com A4. O pacote não comprova deploy nem suíte executada.

## READ / missão

Leia AGENTS, documentos 04/05/06/08 e S01. Entregue instalação/build reproduzíveis, demo persistente acessível e evidência. Checklist escrito não prova comportamento.

## Allowed paths / dependências

`.github/`, `infra/`, `tests/e2e/`, scripts operacionais/licenças e `contracts/script/` reservados com A1. Manifestos/lockfile têm dono A1. S02 depende de S00; Q10 contínuo; Q11 de I10/I20; Q21 de produto pronto. A5 também assume revisão independente e custódia privada do holdout. A1 revisa os entregáveis de A5.

## Trabalho

1. Scripts npm reais; suíte/fixture ausente falha. Fixar versões/lockfile com A1. Workflow não executado não é evidência de CI.
2. S02: verificar chainId/RPC/explorer/faucet/deploy mínimo próprio; manifest sem chave; evm_version compatível. Distinguir local/testnet pública.
3. Node+SQLite persistente, backup/export e saúde app/banco/RPC/IA. Preparar build/deploy concreto e executar em ambiente já autorizado; reportar gate real se existir.
4. Q10: inventário código/assets/deps, versões, LICENSE/NOTICE/transitivos. Bloquear código incorporado copyleft conforme edital; separar ferramentas/compilador e registrar dúvida material de interpretação.
5. Segredos fora do cliente/repo/logs; limites gas/frequência; leases/sessões simultâneas isolados. RPC lento não duplica; IA offline não derruba mercado.
6. E2E de sucesso/bloqueio/preço/mercado/revogação/refresh/idempotência e a11y com A4.
7. Gas somente medido, com versão/configuração/seed; F10 liga evidência a commit/ambiente e testa links anônimos. Selo/submissão final segue fluxo autorizado do líder.

## Aceite / comandos

```bash
npm ci
npm run lint
npm run typecheck
npm run fixtures:check
forge fmt --root contracts --check
forge test --root contracts
npm run test:api
npm run test:providers
npm run test:e2e
npm run test:a11y
npm run licenses:check
npm run build
npm run chain:smoke
forge snapshot --root contracts
```

Executar suites pertinentes ao gate e guardar resultado real/skipped. Scripts devem existir, sem passed vazio. Smoke/deploy só próprios recursos autorizados. Duas sessões concluem sem interferência e persistência sobrevive ao reinício. Evitar repetição ampla sem risco concreto.

## Saída / corte

Branch/commit, workflows/logs, manifest, recuperação, inventário/licenças, teste anônimo e pendências. Sem rede/host no G0, resolver antes dos extras. Sem G2/G4, priorizar núcleo/acesso e cortar gráficos. Não compartilhar credenciais nem trocar de rede por improviso. Cross-path coordena com dono/A1; edições reversíveis autorizadas não pedem reconfirmação rotineira.
