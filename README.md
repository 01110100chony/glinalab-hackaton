# LapLlace

**Mercado permissionado com regras verificáveis e liquidação atômica.**

Protótipo do **Hacklab Glina 2026 · Desafio 09**, com EURf e USDf fictícios na Sepolia.

[**Experimentar a demo**](https://glinalab-hackaton-production.up.railway.app/) · [Prévia narrada do pitch](https://github.com/01110100chony/glinalab-hackaton/releases/download/d09-cinematic-pitch/LapLlace_Pitch_2026_Previa_Narracao_IA_1080p.mp4) · [Slides do pitch](docs/demo/slides-d09.pdf) · [Release v1.0.0-hackathon](https://github.com/01110100chony/glinalab-hackaton/releases/tag/v1.0.0-hackathon)

[![Tela inicial do LapLlace em desktop, com acesso à demo, ao roteiro da banca e ao Passaporte G2](docs/readme/entrada.png)](https://glinalab-hackaton-production.up.railway.app/)

## Pitch

Uma carteira pode ter saldo e ainda assim estar impedida de transferir. Em um mercado permissionado, a elegibilidade dos participantes e a política vigente podem mudar entre a proposta e o aceite. Se a decisão fica espalhada entre sistemas, quem opera recebe um bloqueio difícil de corrigir, e quem audita precisa reconstruir quais regras e valores foram aplicados.

O LapLlace coloca a regra no ativo. A consulta explica a decisão antes do envio, e o mesmo avaliador Solidity aplica a regra na execução, inclusive em chamadas diretas ao contrato. No aceite, o mercado revalida a proposta e liquida as três pernas juntas. O **Compliance Passport** liga os valores exibidos à evidência pública do recibo.

Para quem governa as regras, o Copiloto transforma uma intenção em candidata para revisão humana. A equipe consegue estudar quais propostas mudariam de elegibilidade antes de decidir sobre a política. O ganho é saber o que corrigir antes de operar, o que conferir depois e o que uma nova regra poderia mudar.

## A demo em três passos

Abra em uma aba anônima. Todo o percurso abaixo dispensa cadastro e reserva de vaga.

### 1. Consulte uma rota bloqueada

Em **Transferir**, selecione **Jurisdição bloqueada** e pressione **Consultar regras**. A interface identifica a restrição da rota e orienta escolher um destinatário em jurisdição permitida. A consulta faz uma leitura na Sepolia, sem enviar transação. [Abrir Transferir](https://glinalab-hackaton-production.up.railway.app/?view=transfer&recipient=blocked-jurisdiction)

![Consulta desktop em Transferir com a regra de jurisdição bloqueada e a orientação para escolher uma rota permitida](docs/readme/transferir.png)

### 2. Abra a liquidação G2 e confira o evento

No **Passaporte G2**, o comprador pagou **32,34 USDf** por **30 EURf**. O vendedor recebeu **31,6932 USDf** e a tesouraria recebeu **0,6468 USDf** no mesmo recibo. Selecione **Pagamento ao vendedor** e abra o **Transfer #13** para conferir o valor no log. [Abrir Passaporte G2](https://glinalab-hackaton-production.up.railway.app/?view=passport&operation=g2-0712) · [Recibo na Sepolia](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd)

![Passaporte G2 em desktop com as três pernas da liquidação, o pagamento ao vendedor e o atalho para o Transfer número 13](docs/readme/passaporte-g2.png)

### 3. Simule uma mudança de política

Em **Políticas**, abra o exemplo manual de **25% → 10%** para o teto de concentração em EURf. A proposta de 5 EURf segue elegível, e a de 30 EURf seria bloqueada por concentração. O comparativo mostra a perna bloqueada, a margem e a necessidade de novo consentimento. A simulação é local, e a operação G2 conserva a política histórica do recibo. [Abrir Políticas](https://glinalab-hackaton-production.up.railway.app/?view=policies&fromPassport=g2-0712) · [Exemplo auditável em XML](docs/evidence/consultant-xml-comparison.xml)

![Comparação desktop de políticas com a elegibilidade das propostas e o bloqueio por concentração no cenário local](docs/readme/politicas.png)

## Engenharia e evidências

[Experimento de liquidação e integração institucional](docs/evidence/institutional-benchmark.md) · [Cliente de consulta em Node](examples/institutional/consult-transfer.mjs)

- **Contratos e liquidação.** O avaliador cobre aprovação, jurisdição, carência e concentração por grupo. O mercado revalida consentimento e executa as transferências atomicamente. Há recibos de G1 e G2 na Sepolia e testes locais de reversão. [Contratos e interfaces](docs/interfaces-v1.md) · [Recibo G1](https://sepolia.etherscan.io/tx/0xae36dd0c56fa02af17ae2c0c2ea435b6e334bf2679fed52a7e3b323b56ba0c0d)
- **Aplicação.** Next.js, React e TypeScript apresentam o fluxo. Viem faz a ponte com a rede. SQLite mantém isolamento de sessão, idempotência e reconciliação. [Guia de continuidade](docs/operations/GUIA-DE-CONTINUIDADE.md) · [Schemas v1](packages/contracts-api/schemas)
- **IA e escopo da demo.** A assistência depende do perfil e da referência disponíveis. A interpretação e a revisão geram um registro XML verificável. A simulação manual fica disponível na interface. Escritas na Sepolia dependem das vagas, e o comparativo público usa o cenário local enquanto faltar o vínculo com o MarketLens. [Guia XML v1](docs/operations/consultant-xml/README.md) · [Matriz D09](docs/evidence/d09-delivery-evidence.md) · [Veredito do release](https://github.com/01110100chony/glinalab-hackaton/releases/download/v1.0.0-hackathon/FINAL_RELEASE_VERDICT.md)

## Rodar localmente

Use Node 24.14.1, npm 11.11.0, Python 3.12 ou posterior e Foundry 1.10.1. O materializador verifica a origem do Next e prepara o pacote em `vendor/` antes de instalar as dependências. Foundry instala solc 0.8.39 no primeiro build.

```sh
python -B scripts/materialize-next.py
npm ci
npm run lint
npm run typecheck
npm run build
npm run start
```

A página inicial e `/api/health` ficam em `http://localhost:3000`. Playwright inicia um servidor em localhost usando o build. Instale o Chromium com `npx --no-install playwright install chromium` antes dos testes de navegador.

```sh
npm run test:unit
npm run test:providers
npm run test:api
npm run test:e2e
npm run test:a11y
npm run fixtures:check
npm run licenses:check
npm run evals -- --split dev
forge fmt --root contracts --check
forge test --root contracts
forge snapshot --root contracts --check
```

`npm run chain:smoke` exige `SEPOLIA_RPC_URL` e verifica a rede e o bloco. Opcionalmente, `SEPOLIA_SMOKE_CONTRACT_ADDRESS` permite conferir o retorno do probe. [Exemplo de configuração](.env.example) · [Licenças e dependências](docs/dependencies.md)

[Guia de avaliação e roteiro](docs/demo/submissao-d09.md) · [Estado e evidências do lote 0712](docs/evidence/preview-07-12.md) · [Decisões do bootstrap](docs/adr/0001-bootstrap.md)
