# LapLlace

LapLlace é um protótipo de mercado permissionado para equipes que operam com carteiras verificadas. Quem transfere consegue entender um bloqueio e saber o que corrigir. Quem avalia uma mudança de regra pode revisar a candidata proposta pelo Copiloto e comparar quais ofertas mudariam de elegibilidade. Quem audita a negociação pode verificar o preço e conferir as três pernas da liquidação no mesmo recibo.

O protótipo foi criado para o Desafio 09 do Hacklab Glina 2026 com EURf e USDf fictícios. As provas de liquidação vêm da Sepolia. A simulação local de políticas é consultiva e preserva os recibos históricos.

[Abrir demonstração](https://glinalab-hackaton-production.up.railway.app/) · [Guia de continuidade](docs/operations/GUIA-DE-CONTINUIDADE.md) · [Guia de avaliação e pitch](docs/demo/submissao-d09.md) · [Evidências D09](docs/evidence/d09-delivery-evidence.md) · [Estado da prévia](docs/evidence/preview-07-12.md)

A demonstração usa a Sepolia e dados sintéticos. Depois da apresentação, **Início** permite perguntar sobre o projeto, abrir as fontes e revisar uma candidata de política na conversa. O estudo segue para **Políticas** com a mesma referência e revisão. Em **Transferir**, consulte as regras antes de reservar uma sessão. Em **Mercado**, confira o histórico verificado e os recibos. As experiências transacionais dependem de vagas temporárias. A assistência usa os provedores da equipe. [Base, contratos e cotas](packages/decision/README.md#perguntas-sobre-o-projeto)

Respostas, propostas, revisões e comparações têm registro auditável. Abra **Importar XML** e **Carregar exemplo** para estudar um limite de 10% em EURf. Confira a estrutura e o digest, revise a candidata e exporte a decisão. A revisão permanece consultiva. [Guia XML v1](docs/operations/consultant-xml/README.md) · [Matriz requisito e prova](docs/evidence/d09-delivery-evidence.md)

## Bootstrap local

Use Node 24.14.1, npm 11.11.0, Python 3.12 ou posterior e Foundry 1.10.1 no PATH. O materializador verifica a origem do Next e gera o pacote em `vendor/` antes de `npm ci`. Foundry instala solc 0.8.39 no primeiro build.

```sh
python -B scripts/materialize-next.py
npm ci
npm run lint
npm run typecheck
npm run build
npm run start
```

A página inicial e `/api/health` ficam em `http://localhost:3000`. Os testes Playwright iniciam o próprio servidor na porta 3187 usando o build local. Para rodar navegador, instale `npx --no-install playwright install chromium`.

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

`npm run chain:smoke` exige `SEPOLIA_RPC_URL` e verifica rede/bloco. Com `SEPOLIA_SMOKE_CONTRACT_ADDRESS` também verifica o retorno do probe no mesmo bloco. Use `.env.example` como referência para configuração privada.

[Interfaces de referência](LapLlace_Execucao_v2/execucao/INTERFACES.md), [schemas v1](packages/contracts-api/schemas), [decisões do bootstrap](docs/adr/0001-bootstrap.md) e [inventário inicial](docs/dependencies.md).
