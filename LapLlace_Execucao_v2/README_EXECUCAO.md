# LapLlace · revisão competitiva e pacote de execução v2

**Hacklab Glina 2026 — Desafio 09. Preparado em 29/11/2026.**

A operação no repositório usa [cinco sessões](../docs/operations/OWNERSHIP.md). A4 recebe handoffs manuais no Antigravity oficial. Consulte [STATUS.md](../STATUS.md) para o estado, [AGENTS.md](../AGENTS.md) para regras compartilhadas e [o protocolo Orca](../docs/operations/ORCHESTRATION.md) para os agentes Codex.

## Decisão

Construir um mercado EURf/USDf fictício, com quatro regras no token e negociação completa. Perseguir um diferencial: **ensaiar o efeito de mudanças de política nas negociações abertas, usando o mesmo avaliador Solidity da execução**. TypeScript/Next.js/viem coordena a aplicação; Jev ajuda na triagem semântica e Azure sugere casos revisados, quando houver acesso e benefício comprovados. Lastro, motor Rust independente, multichain e runtime triplo de modelos ficam fora da entrega padrão.

## Leia nesta ordem para começar a implementar

1. [03_PROPOSTA_FINAL.md](03_PROPOSTA_FINAL.md) — tese, público, economia, escopo e limites.
2. [04_ARQUITETURA_E_ESPECIFICACAO.md](04_ARQUITETURA_E_ESPECIFICACAO.md) — domínio, regras, estados, contratos, segurança, simulação e testes.
3. [05_PLANO_EXECUCAO_MULTIAGENTE.md](05_PLANO_EXECUCAO_MULTIAGENTE.md) — backlog, cronograma e gates; a topologia original de nove papéis foi substituída.
4. [AGENTS.md](execucao/AGENTS.md) e `execucao/prompts/` — instruções de trabalho e prompts por responsabilidade.
5. [06_VALIDACAO_E_PONTUACAO.md](06_VALIDACAO_E_PONTUACAO.md) — o que precisa de prova, evals, usuários e checklist.

Para conferir a fundamentação: [01_DIAGNOSTICO_E_BENCHMARK.md](01_DIAGNOSTICO_E_BENCHMARK.md), [02_ALTERNATIVAS_E_DECISAO.md](02_ALTERNATIVAS_E_DECISAO.md) e [08_FONTES_E_DECISOES.md](08_FONTES_E_DECISOES.md). Para preparar apresentação: [07_PITCH_E_DEMO.md](07_PITCH_E_DEMO.md).

## O que foi entregue no pacote de 29/11

| Estado | Conteúdo |
|---|---|
| Produzido nesta revisão | Oito documentos; auditoria de 60 itens; benchmark e decisão; especificações; plano e prompts; artefatos de interface/preço; 60 casos sintéticos de IA, com rótulos provisórios |
| Verificável no pacote | Integridade de arquivos, JSON, contas econômicas e coerência documental; resultado da conferência final em `VERIFICACAO_DO_PACOTE.md` |
| Não produzido | Aplicação, repositório remoto, contratos compilados/deployados, APIs autenticadas, resultado de IA, testes de usuários, vídeo ou submissão |

Não confundir a conferência de uma especificação com testes do produto. Não transformar os cenários de nota 79/91/70 em previsão; bônus condicional +10 é separado. O pacote trouxe 36 casos dev e 24 casos originalmente reservados. O [novo protocolo de avaliação](../evals/README.md) aposenta a reserva antiga por estar no histórico Git. O manifesto e a verificação do pacote referem-se à versão importada em `6d00b5d`.

## Prazos e cortes

- 30/11, 20h BRT: transferência permitida/negada ponta a ponta em testnet.
- 01/12, 20h: oferta→proposta→aceite, preço, atomicidade, revogação e histórico.
- 02/12, 16h: ensaio reproduzível; sem isso, cortar diferencial avançado.
- 03/12, 12h: congelar recursos e concentrar em correção/validação/pitch.
- 04/12, 18h: meta de submissão completa; prazo oficial recebido 23h59 de Brasília.
- Manter links públicos e demo funcional até resultado 07/12, conferindo comunicados oficiais.

IA é removível; obrigação do D09 não é. Vídeo/replay não substitui a demo interativa. O pool de cenários precisa permitir execução por visitantes anônimos, inclusive concorrentes, sem instalar carteira.

## Correções importantes frente ao handoff original

Jev é modelo da TypeSafe; o serviço `jev-ai.org` é revendedor, e o host dos créditos precisa ser confirmado. O mercado tem oferta e proposta distintas, com duas moedas e custos explícitos. Concentração agrega carteiras por grupo. Carência de transferência e penalidade comercial têm horizontes diferentes. A política usa hash+epoch para impedir retorno A→B→A de reviver consentimentos. A comparação de troca usa estado temporário sequencial em Solidity. Candidata em calldata permite comparação em snapshot anterior ao registro administrativo. A prova é finita e reproduzível, sem alegação de formal verification ou produção regulada.

## Fontes preservadas

`fontes/handoff/` mantém integralmente o conteúdo extraído do ZIP recebido, inclusive histórico, Pages offline e documentos originais. Esses materiais mantêm suas decisões antigas para rastreabilidade; não são a especificação vigente. `fontes/PROMPT_MESTRE_LapLlace.md` é a instrução recebida. Nenhuma Page foi atualizada e nenhuma mensagem foi enviada à Glina ou à organização.

As decisões novas estão nos documentos numerados e nos artefatos de execução. Uma eventual divergência entre eles deve ser resolvida pelo integrador em ADR antes de alterar consumidores. Para obrigações do evento, o edital prevalece.
