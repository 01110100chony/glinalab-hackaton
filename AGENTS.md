# AGENTS.md · LapLlace D09

Entregue o mercado fictício permissionado do Hacklab Glina, com liquidação atômica, preço explicável e evidência verificável. Priorize transferência permitida e negada ponta a ponta, mercado completo e validação. Ensaio de políticas e IA dependem dos gates.

## Comece pela tarefa

- Leia [STATUS.md](STATUS.md) para ID, dependências, critério de aceite e gate. Consulte [ownership](docs/operations/OWNERSHIP.md) antes de editar e os [protocolos de coordenação e handoff](docs/operations/ORCHESTRATION.md) para despachar, entregar ou integrar.
- Confirme SHA base, branch e paths atribuídos. A1 mantém interfaces, ABI, fixtures canônicas, manifestos, lockfile, configuração compartilhada e integração. Proponha mudanças nesses arquivos a A1. Preserve trabalho concorrente e mantenha uma tarefa ativa por sessão.
- A1, A2, A3 e A5 são as quatro sessões Codex. A4 usa o aplicativo oficial Antigravity operado manualmente pelo proprietário, com worktree e handoff Git próprios. Codex não lança, registra ou controla A4 por nenhum meio. Workers e subagentes adicionais são proibidos.
- Teste o risco alterado, depois o gate pertinente, e registre comandos, resultados e evidências. Após dois ciclos focados sem avanço, registre o bloqueio e passe ao trabalho independente autorizado. Encerre cada dispatch pelo [protocolo Orca](docs/operations/ORCHESTRATION.md#entrega-e-coordenação) e prossiga pelos itens elegíveis do bloco ou pela próxima atribuição já autorizada. Ceda o turno quando restar espera, houver limite do ambiente ou faltar trabalho elegível. A1 distingue implementação, revisão e integração.

## Contratos e fontes

O edital oficial recebido prevalece sobre materiais de apoio. Em `LapLlace_Execucao_v2/`, leia 03 para escopo, 04 para regras e arquitetura, 05 para rastreabilidade do backlog e 06 para validação. Use [interfaces v1](docs/interfaces-v1.md) e os schemas congelados em `packages/contracts-api/`. A1 registra conflitos materiais em ADR. Prompts especializados descrevem módulos e só entram em execução com atribuição explícita.

Use npm workspaces com `package-lock.json`, Node/Next.js/TypeScript, viem, SQLite em volume persistente, Solidity/OpenZeppelin 5.x e Foundry. Dependências exigem versão, licença e lockfile verificados. Sepolia (11155111) é a testnet do projeto. Use ativos e dados fictícios, sem mainnet ou fundos reais.

## Invariantes

1. Use o mesmo avaliador Solidity para execução e consulta, em toda transferência positiva incluindo `transferFrom`. Allowance é permissão de gasto; elegibilidade vem do Registry.
2. Supply é fixa após bootstrap, que também conserva agregados. Sem mint/burn/forcedTransfer de produção. Concentração usa saldo por `groupId` e supply fixa; intragrupo e deconcentração respeitam ausência de aumento. Carência usa o marco sintético grupo/ativo, que permanece após recebimento de poeira. Jurisdição e epochs vêm do Registry.
3. EURf/USDf têm seis decimais. Quantias são inteiras e viajam em strings JSON. Ofertas/propostas são imutáveis, com múltiplas propostas integrais por oferta. Aceite e liquidação ocorrem juntos, sem escrow, partial fill, AMM ou matching automático.
4. Revalide política, epochs, janela econômica, prazos, saldos e allowances. A→B→A invalida consentimento antigo. Qualquer perna falha e tudo reverte, inclusive allowances e estado. A tesouraria segue as regras.
5. Política candidata exige configuração restrita, revisão autorizada e base esperada. Consulta, relatório e IA são consultivos. O modelo não tem signer, chave ou ferramenta de ativação.
6. Isole sessões públicas e carteiras. Timeout após envio é UNKNOWN/pending até reconciliar hash, nonce e estado. Preserve leases com pendências. Ações HTTP usam alvos e argumentos enumerados.

## Evidência e permissões

Separe fixture, replay, `eth_call`, envio, confirmação e reversão. Receipts e explicações têm fontes distintas. Registre suites inexistentes como skipped. Em contratos use `forge … --root contracts`. Testes finitos sustentam o caso executado, sem promessas de conformidade regulatória ou segurança de produção.

Para IA, use o [contrato dos providers](LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md) e o [protocolo de avaliação](evals/README.md). A3 usa dev e envia somente `row.input` com instruções fixas. A5 controla o novo holdout fora do Git compartilhado. A avaliação final exige isolamento verificado, rótulos revisados e freeze.

Preserve sandbox, políticas de conta e orçamento. Segredos ficam fora de Git, logs, prompts e fixtures. Ações externas/sensíveis, uso pago e submissão exigem autorização aplicável. Preserve worktrees e branches concorrentes.
