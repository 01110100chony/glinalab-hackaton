# LapLlace · Guia de continuidade

Use este guia para manter o código, reproduzir a demo e operar um release. Para gravar o pitch e preencher o formulário, abra o [storyboard de submissão](../demo/submissao-d09.md).

## Ponto de partida

O D09 pede regras de transferência aplicadas no token, bloqueios explicáveis em português e um mercado secundário entre carteiras habilitadas. EURf e USDf são unidades fictícias, com seis casas decimais e oferta fixa. A rede externa é Sepolia (chain ID 11155111). [Enunciado D09](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/D09_enunciado_integral_extraido.md)

- **Código.** Trabalhe a partir da [main](https://github.com/01110100chony/glinalab-hackaton/tree/main). O corte publicado com XML auditável é `0510e6f901814f5eab38c10a2fb080d48871c69b`. Commits posteriores podem registrar o aceite documental do mesmo runtime. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46991989910) · [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46991989470)
- **Host.** A demo está no serviço `glinalab-hackaton`, ambiente `production`. O deploy `4328b381-f5c5-4eea-a81f-14ddd2d7a26d` respondeu health, conferiu os hashes do tar e preservou o volume SQLite. [Demo](https://glinalab-hackaton-production.up.railway.app/) · [Health](https://glinalab-hackaton-production.up.railway.app/api/health) · [Evidência e recuperação](../evidence/consultant-xml-railway.md)
- **Responsáveis.** Confira SHA, diff e worktrees antes de editar. A1 integra mudanças de API, ABI, configuração compartilhada e releases. Frontend, backend, Solidity e QA têm áreas próprias. Handoffs antigos registram decisões da época. Use o aceite hospedado mais recente para comunicar o estado da demo. [Regras do repositório](../../AGENTS.md) · [Ownership](OWNERSHIP.md) · [Status](../../STATUS.md) · [Aceite hospedado](../evidence/preview-07-12.md#aceite-final-do-lote-0712)

| Módulo | O que a equipe observou |
| --- | --- |
| **Início e Políticas** | GPT-6 Luna respondeu em inglês com fonte versionada no Railway. A análise em inglês gerou uma candidata de 10% e abriu o mesmo estudo em Políticas. Luna e Microsoft Decision 1.1 passaram na geração e revisão em português pela interface. A base curada oferece resumos nos dois idiomas e trechos originais marcados em português. [Contrato de IA](../../packages/decision/README.md#perguntas-sobre-o-projeto) |
| **G1 · Transferir** | Consultas públicas permitidas e bloqueadas. Uma sessão pública confirmou 30 EURf pela aplicação na Sepolia. O primeiro intento segue `UNKNOWN` e com a vaga protegida em outra instância. [Diário, recibo e saldos G1](../evidence/d09-closeout.md#g1--confirmação-e-reconciliação) |
| **G2 · Mercado** | Dois contextos anônimos completaram oferta, proposta, approvals e aceite no lote 0712. Cinco recibos Sepolia, evento `TradeSettled` e saldos conferidos. Rollback e condições negativas adicionais foram demonstrados em Anvil. [Prova G2](../evidence/preview-07-12.md#g2--mercado) · [Gás E11](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712) |
| **P11 · Impacto** | O cenário local demonstra elegibilidade e reconsentimento. Dois RPCs Sepolia aceitaram a simulação de um MarketLens com orçamento combinado. O perfil ao vivo permanece sem o vínculo e pode devolver 503. [Preflight](../evidence/preview-07-12.md#p11-no-pool) |
| **Lastro** | `BackedPilotToken` usa PILOT, separado de EURf e USDf. Anvil demonstrou recusa de emissão por cobertura insuficiente, supply preservada e retomada após nova atestação válida. A interface oferece cenários locais rotulados. [Prova do piloto](../evidence/d09-delivery-evidence.md#evidências-locais-do-nível-difícil) |
| **Economia e Evidências** | O simulador compara deságio, spread, penalidade, entrada primária e resgate. A central liga cada prova ao ambiente correspondente. Q21 e holdout externo seguem sem coleta registrada. [Matriz V01–V17](../evidence/d09-delivery-evidence.md) |

O contrato v1 do XML auditável cobre respostas finais, candidatas, revisões e comparações. Abra **Importar XML** e confira o exemplo de EURf. Os tipos e o esquema vivem em `packages/contracts-api`. A origem importada e a revisão atual ficam ligadas por identificador e digest. [Guia e vetores](consultant-xml/README.md)

## Começar no computador

Instale Git, Node 24.14.1, npm 11.11.0 e Python 3.12 ou superior. Use Foundry 1.10.1 para Solidity e Anvil. Execute da raiz do monorepo npm.

```sh
git clone https://github.com/01110100chony/glinalab-hackaton.git
cd glinalab-hackaton
python -B scripts/materialize-next.py
npm ci
npm run dev
```

Abra [localhost:3000](http://localhost:3000/) e entre pela apresentação ou acesse [Início](http://localhost:3000/?view=home) diretamente. O materializador gera o pacote Next auditado em `vendor/` antes de instalar o lockfile. Para rodar também a bancada local de transferências, encerre o servidor e use os comandos abaixo no PowerShell.

```powershell
$env:LAPLACE_TEST_FIXTURES='1'
$env:LAPLACE_G1_MODE='offline'
npm run dev
```

Fixtures cobrem mudanças de interface. Anvil cobre transações locais. Para Sepolia, use o perfil e as autorizações do ambiente correspondente. O [template de runtime](../../packages/server/examples/runtime.env.example) lista nomes de variáveis e padrões offline. O [guia do host](../../packages/server/examples/README.md#verificação-local-do-pacote) traz flags para testes de standalone com Anvil e Chromium.

## Onde mexer

| Mudança | Arquivos de entrada | Verificação |
| --- | --- | --- |
| Página inicial, abas, temas e idioma | [Página](../../apps/web/src/app/page.tsx), [apresentação](../../apps/web/src/components/assembly/EditorialOpening.tsx), [AppShell](../../apps/web/src/components/shell/AppShell.tsx), [tokens](../../apps/web/src/app/tokens.css), [i18n](../../apps/web/src/components/i18n/). O catálogo inglês usa o texto em PT-BR como chave. Atualize o par de idiomas quando mudar um rótulo. | Links diretos, teclado, movimento reduzido, temas e larguras 320/390/1440. O seletor atualiza `lang` e mantém estudo e conversa. |
| Conversa e fontes | [ProjectAssistant](../../apps/web/src/components/assistant/ProjectAssistant.tsx), [roteamento de intenção](../../apps/web/src/components/assistant/assistantIntent.ts), [endpoint](../../packages/server/src/market/project-assistant-http.ts), [recuperação de trechos](../../packages/decision/project-knowledge.ts), [curadoria PT-BR](../ai/project-knowledge.json) e [resumos EN](../../packages/decision/project-knowledge.en.json). | Pergunta explicativa recupera fontes. Mudança explícita passa pela análise de política. A base continua disponível sem inferência. |
| Política, revisão e impacto | [PolicyStudio](../../apps/web/src/components/policy/PolicyStudio.tsx), [PolicyWorkspace](../../apps/web/src/components/policy/PolicyWorkspace.tsx), [policy-intent-http](../../packages/server/src/market/policy-intent-http.ts) e [MarketLens](../../contracts/src/lens/MarketLens.sol). | Preserve `analysisId`, revisão, manifesto, snapshot, `configHash` e epoch. Edição exige nova revisão antes do P11. |
| Consulta, envio e erros de G1 | [PublicTransfer](../../apps/web/src/components/integration/PublicTransfer.tsx), [simulação](../../apps/web/src/components/transfer/TransferWorkbench.tsx), [handlers](../../packages/server/src/transfer/), [admissão](../../packages/server/src/session/g1-admission.ts). | Separe consulta, negativa preventiva, envio, reconciliação e recibo. Preserve o lease e a chave de idempotência. |
| Livro, oferta, proposta e aceite de G2 | [MarketWorkspace](../../apps/web/src/components/market/MarketWorkspace.tsx), [gateway](../../apps/web/src/components/market/MarketGateway.ts), [pool e handlers](../../packages/server/src/market/), [Solidity Market](../../contracts/src/market/). | Use contextos separados para vendedor e comprador. Preserve o snapshot da paginação, o escopo do papel, os approvals exatos e a revalidação atômica. |
| Regra aplicada a transferências | [RestrictedCurrency](../../contracts/src/token/RestrictedCurrency.sol), [registries](../../contracts/src/registry/), [schemas v1](../../packages/contracts-api/schemas/) e [decisões de interface](../interfaces-v1.md). | Rode regras, caminhos ERC-20, agregação por grupo, atomicidade e invariantes. Mudança de ABI ou schema precisa de revisão conjunta com os consumidores. |
| Lastro, economia ou prova exibida | [Lastro](../../apps/web/src/components/reserve/), [leitor do piloto](../../packages/server/src/reserve/), [contrato PILOT](../../contracts/src/token/BackedPilotToken.sol), [Economia](../../apps/web/src/components/economics/), [Evidências](../../apps/web/src/components/evidence/) e [Inspector](../../apps/web/src/components/inspector/). | Valide fórmulas, unidade e proveniência. Mostre se o resultado veio de simulação, `eth_call`, evento ou recibo. |

Ao atualizar o conhecimento, preserve os IDs dos trechos e revise os resumos em inglês. Gere o índice a partir do commit que já contém os documentos revisados. O script fixa a versão, o caminho e as linhas das fontes.

```sh
node scripts/build-project-knowledge.mjs <SHA-das-fontes-revisadas>
node scripts/build-project-knowledge.mjs --check
```

### Atravessando as camadas

1. **Consulta G1.** O navegador pede uma leitura de Sepolia. O mesmo avaliador Solidity que protege `transfer` e `transferFrom` confere carteiras habilitadas, carência do grupo por ativo, concentração agregada por grupo sobre a oferta fixa e jurisdição direcional. A interface mostra motivo e ação corretiva. Quantidades v1 viajam como strings inteiras em atoms. Cada unidade tem 10⁶ atoms.
2. **Envio G1.** Um lease limita a sessão e o servidor revalida a ação. SQLite preserva idempotência, intenção e estado. Viem envia pelo signer dedicado. Em `UNKNOWN`, consulte hash, nonce e estado nos RPCs. Preserve diário e vaga até reconciliar.
3. **Mercado G2.** O vendedor oferece 30 EURf, o comprador propõe 1,078000 USDf/EURf, ambos aprovam os valores exatos e o vendedor aceita. O contrato revalida elegibilidade, prazos, epoch, saldos e allowances. Três pernas liquidam juntas. Uma falha reverte todas. O pool 0712 tem pares independentes e orçamento por ator, operação e janela.
4. **IA e P11.** `/api/project-assistant` usa trechos versionados e contador independente. Aceita `language` com `pt-BR` ou `en`. A rota `/api/policy-intent` usa a política de referência para análise, revisão, histórico e comparação. Luna extrai parâmetros e Decision 1.1 avalia consistência. A ativação de política segue um processo separado com papéis próprios.
5. **Evidências.** Um status local e um evento on-chain carregam informações diferentes. Confira rede, bloco, status e hash no explorador. Use os rótulos do visualizador e o E11 para citar a rodada correta. [Interfaces v1](../interfaces-v1.md) · [Matriz D09](../evidence/d09-delivery-evidence.md)

## Testar a mudança certa

| Alteração | Comandos |
| --- | --- |
| TypeScript, estilo ou i18n | `npm run lint`, `npm run typecheck`, `npm run build`. Instale Chromium com `npx --no-install playwright install chromium` e rode `npm run test:e2e` ou um arquivo específico com `npx --no-install playwright test --project=e2e project-assistant.test.ts`. O Playwright abre o servidor na porta 3187. |
| Estados da UI e acessibilidade | `npm run test:a11y`. Testes de Mercado e admissão estão em `tests/e2e/u11-market.test.ts`, `tests/e2e/q11-market-public.test.ts` e `tests/e2e/assessment-access.test.ts`. |
| Backend, API e IA | `npm run test:unit`, `npm run test:api`, `npm run test:providers`. Use os testes Anvil do [guia do host](../../packages/server/examples/README.md#verificação-local-do-pacote) quando o fluxo precisar de envio, persistência e reconciliação. |
| Solidity e preço | `forge fmt --root contracts --check`, `forge test --root contracts`, `forge snapshot --root contracts --check`. Confira [invariantes](../../contracts/test/invariant/README.md) e [E11](../evidence/s02-gas.md#e11--aceite-g2-do-lote-0712). |
| Dependências e distribuição | `npm run licenses:check` para o lockfile. Na entrega, Bootstrap e Q10 inspecionam o candidato exato, incluindo licenças, avisos, artefato e smoke. [Runbook Q10](../../infra/q10-ci-distribuicao.md) |

Registre SHA, cenário, origem da evidência e pendência real. Use etiquetas distintas para fixture, replay, Anvil, consulta Sepolia, envio e recibo confirmado.

## Operar o Railway e atender a banca

1. **Publicar.** Dispare `q10-prerelease.yml` com o `candidate_sha` exato e confira também Bootstrap. Baixe `runtime.tar` e `release-report.json` do mesmo run. `infra/q10/prepare_railway.py` valida o par e monta o contexto de upload. Promova no serviço existente e confira hashes, health, navegação anônima e reabertura do volume pelo UID do runtime. [Runbook Railway](RAILWAY.md)
2. **Persistência.** A produção roda com uma réplica e SQLite em `/data/lapllace.sqlite`. Preserve volume, WAL, chaves de admissão e perfis de assinatura ao trocar o artefato. Valide com o probe de persistência antes de atribuir um erro ao frontend.
3. **Origens.** Quando houver mudança de domínio aprovada, revise `LAPLACE_G2_PUBLIC_ORIGIN`, envelopes de IA que incluem a origem, cookies e URLs do material de avaliação. A URL indicada acima é a referência de entrega.
4. **Capacidade.** O lote provisionou seis G1 e seis G2, com três públicos, dois da banca e um de contingência por modalidade. A admissão usa leases de até 20 minutos até 07/12/2026 às 23h59 BRT. A última rodada documentada deixou duas vagas públicas e duas reservas por modalidade, mais a contingência local. A disponibilidade atual depende do diário. Navegação, consultas públicas e recibos congelados ficam fora da reserva. [Escopo do lote](preview-07-12.json)
5. **Acesso da banca.** O mesmo código de demonstração corresponde aos perfis G1 e G2. Use-o nos contextos de vendedor e comprador para um par reservado. Sem código, os botões usam a partição pública. Compartilhe o código com a equipe e no canal privado da avaliação. O host valida o digest em cada perfil, e a reserva segue o prazo e a capacidade do lote. [Guia de avaliação](../demo/submissao-d09.md#guia-rápido-de-avaliação)
6. **Custódia.** Solicite acesso Railway ao proprietário. As chaves de providers ficam nas variáveis privadas do serviço. Os signers participantes estão em provisionamento protegido, com a contingência isolada e o keystore administrativo sob custódia local. Abra uma configuração real só com os limites e a autorização do cenário.
7. **Falha de RPC ou prazo.** Para leitura, use o mecanismo de contingência e confira o snapshot. Se houve assinatura, preserve o estado e reconcilie. Para recuperar vaga expirada, use o operador apenas com prova de contas e Market intactos, ausência de ações e backup verificável. [Operador de recuperação](../../infra/s02/recover-unused-0712.cjs) · [Aceite e backup](../evidence/preview-07-12.md#aceite-final-do-lote-0712)

### Atalhos para problemas comuns

| Sintoma | Primeira checagem |
| --- | --- |
| Mercado pede papel | O livro da sessão precisa de um papel. Use o histórico para conferir a evidência antes de iniciar sessão. |
| Código válido com vaga indisponível | Confira partição, prazo, ocupação e estado do diário. Evite consumir reservas da banca em smoke. |
| G1 pendente | Abra a tentativa no mesmo contexto. Preserve o diário e verifique recibo, hash e nonces. |
| Política retorna 409, 429 ou 503 | Confira referência, cota ou disponibilidade, respectivamente. Continue no modo manual com a referência disponível. |
| Impacto ao vivo 503 ou Lastro sem piloto | Use o cenário local rotulado. A leitura ao vivo depende do Lens ou do piloto vinculado àquele ambiente. |
| Rótulo só mudou em português | Atualize o catálogo inglês e rode o teste de idioma. Mensagens antigas da conversa mantêm o idioma de origem. |

A entrega final exige que um integrante insira o link público do pitch, confira os demais campos e verifique o selo de envio. [Storyboard e formulário](../demo/submissao-d09.md)
