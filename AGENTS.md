# AGENTS.md · LapLlace D09

Entregue o mercado fictício permissionado do Hacklab Glina. Priorize acesso anônimo, transferência permitida e negada, oferta, proposta, liquidação atômica, preço e histórico verificáveis. Reserve comparação regulatória e IA para depois do núcleo.

## Comece pela tarefa

- Use [STATUS.md](STATUS.md) para prioridade, estado e aceite. Consulte [ownership](docs/operations/OWNERSHIP.md) antes de editar e [orquestração](docs/operations/ORCHESTRATION.md) ao coordenar ou entregar um bloco.
- Confirme SHA, branch e paths no início do bloco e quando a base mudar. Decida autonomamente no seu ownership. A1 é o integrador único e mantém interfaces, ABI, fixtures canônicas, manifestos, lockfile e configuração compartilhada. Encaminhe deltas nesses arquivos a A1 e preserve trabalho concorrente.
- A1, A2, A3 e A5 são as quatro sessões Codex. A4 usa o aplicativo oficial Antigravity operado manualmente pelo proprietário, com worktree e handoff Git próprios. Codex não lança, registra ou controla A4 por nenhum meio. Workers e subagentes adicionais são proibidos.
- Continue pelos itens elegíveis do bloco após cada commit, teste ou checkpoint. Construa e valide localmente com interfaces v1, fixtures identificadas e Anvil enquanto o aceite externo estiver pendente. Cada bloqueio afeta apenas a ação dependente.
- Verifique o risco alterado e registre SHA, comportamento, teste, bloqueio real e próxima ação. Após dois ciclos focados sem avanço, reavalie a abordagem e avance nos itens independentes. Feche o despacho pelo [protocolo Orca](docs/operations/ORCHESTRATION.md#entrega-e-coordenação) quando fechar o bloco. Continue a próxima atribuição já disponível. Ceda o turno quando restar espera, limite do ambiente ou falta de trabalho elegível.

## Contratos e fontes

Dentro dos limites do ambiente, aplique nesta ordem o edital e as exigências externas aplicáveis, as autorizações do proprietário, as regras operacionais vigentes, [interfaces v1](docs/interfaces-v1.md) e invariantes, [STATUS.md](STATUS.md), handoffs específicos e históricos. Corrija contradições na fonte. Use os schemas congelados em `packages/contracts-api/`. Em `LapLlace_Execucao_v2/`, consulte 03 para escopo, 04 para arquitetura, 05 para rastreabilidade e 06 para a matriz de validação. Os prompts históricos dão contexto à atribuição vigente.

Use npm workspaces com `package-lock.json`, Node/Next.js/TypeScript, viem, SQLite em volume persistente, Solidity/OpenZeppelin 5.x e Foundry. Dependências exigem versão, licença e lockfile verificados. Sepolia (11155111) é a testnet do projeto. Use ativos e dados fictícios, sem mainnet ou fundos reais.

## Invariantes

1. Use o mesmo avaliador Solidity para execução e consulta, em toda transferência positiva incluindo `transferFrom`. Allowance é permissão de gasto; elegibilidade vem do Registry.
2. Supply é fixa após bootstrap, que também conserva agregados. Sem mint/burn/forcedTransfer de produção. Concentração usa saldo por `groupId` e supply fixa; intragrupo e deconcentração respeitam ausência de aumento. Carência usa o marco sintético grupo/ativo, que permanece após recebimento de poeira. Jurisdição e epochs vêm do Registry.
3. EURf/USDf têm seis decimais. Quantias são inteiras e viajam em strings JSON. Ofertas/propostas são imutáveis, com múltiplas propostas integrais por oferta. Aceite e liquidação ocorrem juntos, sem escrow, partial fill, AMM ou matching automático.
4. Revalide política, epochs, janela econômica, prazos, saldos e allowances. A→B→A invalida consentimento antigo. Qualquer perna falha e tudo reverte, inclusive allowances e estado. A tesouraria segue as regras.
5. Política candidata exige configuração restrita, revisão autorizada e base esperada. Consulta, relatório e IA são consultivos. O modelo não tem signer, chave ou ferramenta de ativação.
6. Isole sessões públicas e carteiras. Timeout após envio é UNKNOWN/pending até reconciliar hash, nonce e estado. Preserve leases com pendências. Ações HTTP usam alvos e argumentos enumerados.

## Evidência e permissões

Mudanças de baixo risco usam verificação focada. Fluxos, APIs e configuração usam teste funcional e revisão do diff. Saldo, ABI, assinatura, autorização, isolamento, persistência crítica, licenças e artefato exigem verificações específicas e revisão independente aplicável. Rode os gates completos no candidato de entrega e reutilize provas do mesmo insumo e risco.

Separe fixture, replay, `eth_call`, envio, confirmação e reversão. Receipts e explicações têm fontes distintas. Registre suites inexistentes como skipped. Em contratos use `forge … --root contracts`. Testes finitos sustentam o caso executado, sem promessas de conformidade regulatória ou segurança de produção.

Para IA, use o [contrato dos providers](LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md) e o [protocolo de avaliação](evals/README.md). A3 usa dev e envia somente `row.input` com instruções fixas. A5 controla o novo holdout fora do Git compartilhado. A avaliação final exige isolamento verificado, rótulos revisados e freeze.

Preserve sandbox, políticas de conta e orçamento. Segredos ficam fora de Git, logs, prompts e fixtures. Ações externas/sensíveis, uso pago e submissão exigem autorização aplicável. Preserve worktrees e branches concorrentes.
