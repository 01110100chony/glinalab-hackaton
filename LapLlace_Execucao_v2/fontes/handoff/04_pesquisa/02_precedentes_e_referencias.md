# Precedentes técnicos e referências para benchmarking

Consulta: 29/11/2026. Este inventário é um ponto de partida para a pesquisa independente, não uma revisão exaustiva nem autorização de copiar código. Verificar versões, licença e fonte original antes de reutilizar qualquer implementação. Os links são externos; não há cópias integrais de documentação de terceiros no ZIP. O edital proíbe copyleft (9.5 e 13.5).

| Referência primária | Capacidade documentada | Oportunidade/limite para LapLlace |
|---|---|---|
| [ERC-3643 / T-REX](https://eips.ethereum.org/EIPS/eip-3643) | Interfaces de token permissionado, identidade, elegibilidade, `canTransfer`, `transferFrom` e compliance | Padrão já estabelece o precedente; não apresentar compliance on-chain como invenção. Pode estudar interfaces e comportamento, não presumir implementação integral ou certificação. |
| [ERC-20](https://eips.ethereum.org/EIPS/eip-20) | Interface de saldo, transfer, transferFrom, allowance e eventos | Separar aprovação de gasto de elegibilidade; tratar caminhos delegados. |
| [Tokeny T-REX repository](https://github.com/TokenySolutions/T-REX) | Implementação de ERC-3643, registro de identidade, compliance e token | A análise histórica alerta para GPL-3.0; verificar licença do commit. Estudar o padrão e não copiar componentes copyleft. |
| [Tokeny — mercado secundário](https://docs.tokeny.com/docs/secondary-market) | Transferências autorizadas, condicionais, whitelisting e DvP/atomic swap | Marketplace permissionado e liquidação atômica têm precedentes claros. Comparar experiência, formação de preço e gestão de mudança. |
| [Tokeny — plataforma T-REX](https://docs.tokeny.com/docs/t-rex-platform) | Portal de emissor/investidor, compliance e marketplace white-label | Não tentar competir em quantidade; focar na contribuição testável. |
| [Fireblocks — políticas](https://fireblocks.readme.io/docs/set-transaction-authorization-policy) | Regras de autorização, APIs para políticas e rascunhos, revisão/publicação | Governança e draft de política também têm precedentes. Buscar diferencial na ligação entre cláusula, regressão, economia e execução. |
| [Open Policy Agent — testes](https://www.openpolicyagent.org/docs/policy-testing) | Teste de regras de política-as-code, fixtures, relatórios de erro e cobertura | Regressão de políticas não é uma invenção isolada; usar padrões de teste e comparação sem vender ineditismo. |
| [OPA — decision logs](https://www.openpolicyagent.org/docs/management-decision-logs) | Rastreamento de decisão, revisão de bundle, input e resultado | Inspiração para versão, caso e prova; cuidar da privacidade e distinção entre pré-checagem e transação. |
| [OpenZeppelin — access control](https://docs.openzeppelin.com/contracts/5.x/access-control) | Papéis e controle administrativo | Fixar versão e licença permissiva; limitar admin, alteração e emissão. |
| [Foundry — testes de invariantes](https://www.getfoundry.sh/guides/invariant-testing) | Sequências de chamadas e invariantes | Usar casos permitidos e negados; não confundir testes com prova formal. |
| [Foundry — gas tracking](https://www.getfoundry.sh/forge/gas-tracking) | Medição de consumo de gás | Evidência técnica reproduzível, não custo financeiro fabricado. |
| [Solidity — security considerations](https://docs.soliditylang.org/en/latest/security-considerations.html) | Riscos de execução, dados públicos, reentrância e outros cuidados | Nunca gravar dados pessoais reais; testar liquidação e permissões. |
| [Alloy](https://alloy.rs/) / [docs](https://docs.rs/alloy/latest/alloy/) | Integração EVM em Rust, interfaces tipadas | Avaliar spike de leitura/preflight/recibo antes de consolidar arquitetura. |
| [Codex — documentação](https://developers.openai.com/codex/) | Orientação de projeto e fluxos de desenvolvimento | Verificar AGENTS.md, worktrees, subagentes e funcionalidades disponíveis no ambiente do participante. |

## Tese de diferenciação para desafiar

O núcleo D09 tem precedentes. A inovação candidata está na combinação contextual de: políticas de transferência com execução determinística; comparação de versões e regressões em cenários; identificação semântica de ambiguidades; revisão humana; evidência rastreável; fluxo econômico do mercado fictício. Avaliar precedentes que já combinem essas capacidades. Pesquisar também mecanismos econômicos e simulação de liquidez, sistemas de change management, engines de policy-as-code como Cedar, atestações de custódia e testes de contratos. Não afirmar originalidade absoluta por não encontrar uma solução idêntica.

## Critérios de benchmarking que o agente deve preencher

Para cada projeto: fonte primária, data/versão, licença, problema, cliente, funcionalidades, fronteiras de confiança, modelo de política, testes/controle de mudança, preço/mercado, evidência, pontos reutilizáveis legalmente, lacunas em relação ao D09, diferença que LapLlace pode demonstrar. Priorizar referências que realmente alterem uma decisão de escopo. Nenhum concorrente do hackathon foi identificado ou inspecionado neste pacote.
