# Aceite técnico · Consultor XML no Railway

**Runtime** `0510e6f901814f5eab38c10a2fb080d48871c69b` · 02/12/2026, 20h13–20h15 BRT. [Demo](https://glinalab-hackaton-production.up.railway.app/?view=home) · [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46991989910) · [Q10 Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46991989470)

O tar Linux x64 aprovado tem SHA-256 `c99dfe8b11632746df776a2a0e0bc96c6405e28ecac40ec33b0e750bb7d60f37`. As 11 fases Q10 ficaram `passed`. Railway `4328b381-f5c5-4eea-a81f-14ddd2d7a26d` respondeu HTTP 200 em `/api/health` e apresentou os mesmos hashes SHA-256 do `server.js` (`1489cfb35ba598aa21f8fbb23b37826bb2a5b01e303cd5e7a12cd64afeccd8d5`) e de `.next/BUILD_ID` (`5a44f2d6cb0d484666e6b5b6e802ce26e6c13a83e38d7a6a2f4cfee851783de6`). A imagem é `sha256:ba19f58171c2e5aaff017f1b649572f5c0e6b2f993a6f33110a2339eeaf9b899`. O novo contêiner releu a tentativa G1 e os estados de mercado no volume `/data`. A distribuição excluiu arquivos de credencial, signers e metadados Git.

## Percursos públicos

| Percurso | Evidência observada | Ambiente |
| --- | --- | --- |
| Resposta PT-BR com fonte | Modelo retornado `gpt-6-luna-2026-09-22`, 2.902 ms até o registro, fonte `regras-transferencia`. [Captura](../demo/screenshots/xml-01-resposta-pt-1440.png) | Railway, inferência real, Chromium anônimo |
| Resposta em inglês com fonte | Mesmo modelo retornado, 2.713 ms até o registro, mesma fonte versionada no SHA documental `7e481ff`. [Captura](../demo/screenshots/xml-05-resposta-en-1440.png) | Railway, inferência real, Chromium anônimo |
| Exemplo → interpretar XML | Referência da política v1 na Sepolia, bloco **12.259.567**, teto EURf **2.500 → 1.000 bps** (25% → 10%). Luna real e `microsoft-decision-1.1` real (`assessed`). A requisição levou 3.175 ms. [Candidata](../demo/screenshots/xml-02-proposta-pt-1440.png) | Railway, inferência real e referência `eth_call` |
| Revisar → comparar | Confirmação explícita do ensaio técnico, mesmo estudo, revisão 1. A comparação avaliou dois casos do cenário local rotulado. [Registro](../demo/screenshots/xml-03-comparacao-pt-1440.png) | Railway para revisão, simulação local no navegador para impacto |
| Exportar → validar → reimportar | Arquivo exportado confere com o digest semântico. Ao reabrir em inglês a interface preservou revisão 1, verificou o digest e identificou autoria não autenticada. Layout conferido em 320, 390 e 1440 px. [Captura](../demo/screenshots/xml-04-reimportacao-en-390.png) · [XML do ensaio](consultant-xml-comparison.xml) | Railway, verificação local, sem inferência na reimportação |
| Derivar do registro em outra sessão | O upload do registro anterior gerou a análise `aa6d21f6-6921-468f-9f3e-dc34cf5d7f3d`, revisão 0, exige nova revisão. O XML novo vincula ID e digest do registro original e aponta para a referência corrente do bloco 12.259.614. Digest `3399fa5f13d9f8827586e6919ce5041ca2245981e2b74de4ae0d3ba3fa6710d2`. | Railway, Luna e Decision reais, sessão anônima independente |

Digest semântico do registro exportado `6dbd2e633a432ef285c0c356c96bed21ee52995072ba0316121614fed756307d`. SHA-256 do arquivo `19da41bdabfaaed34784aaec2e360fc60fe363a6409a9368ab849a2bdd075bc0`. O documento registra `execution: not-executed`. Esse ensaio automatizado usa dados fictícios e a revisão da sessão anônima. Q21 e o holdout seguem sem coleta independente. [Contrato e reprodução](../operations/consultant-xml/README.md)

Para repetir, abra **Início → Importar XML → Carregar exemplo → Interpretar e propor regra**. Confirme a revisão e selecione **Simulação local**. Abra **Ver registro auditável → Exportar XML** e volte a **Importar XML** para conferir o arquivo. Para conferir o digest fora do navegador, execute o verificador abaixo.

```text
node scripts/verify-consultant-xml.mjs docs/evidence/consultant-xml-comparison.xml
```

No mesmo release, as consultas anônimas de 30 EURf exibiram **Dentro das regras** e **Rota de jurisdição bloqueada** no bloco 12.259.594. A página de Mercado abriu o cartão histórico I20 com as três pernas e recibos. O acesso à evidência do lote 0712 fica no relatório E11. Os testes dessas telas fizeram somente consultas. [Permitida](../demo/screenshots/release-g1-consulta-permitida-1440.png) · [Bloqueada](../demo/screenshots/release-g1-consulta-bloqueada-1440.png) · [Histórico I20](../demo/screenshots/release-mercado-historico-1440.png) · [Recibos 0712](s02-gas.md#e11--aceite-g2-do-lote-0712)

## Gates e capacidade

- Bootstrap aprovou lint, tipos, build, ABIs, snapshot de gás, regressão e licenças. Node unitários: **139/143**, quatro skips. Providers: **30/30**. Playwright: **46/46**. Foundry: **96/96**. Rodadas Anvil dedicadas confirmaram um caso G1 de reconciliação e um I20, com um skip adicional no grupo G1. Inventário npm: 391 entradas.
- Após o ensaio o diário manteve uma vaga pública G1 livre e dois pares públicos G2 livres. Duas reservas da banca e uma contingência por modalidade. A sessão de G1 com `UNKNOWN` permanece protegida. O host mantém 15 signers participantes. As três chaves de contingência permanecem locais.
- Contadores existentes às 20h15 BRT mostram **9/60** perguntas e **8/100** análises no envelope vigente. O ensaio técnico consumiu três chamadas de conversa e uma de análise (Luna + Decision). A primeira validação da resposta inglesa havia capturado o registro português anterior. A execução direcionada em sessão nova conferiu o evento em inglês. O SQLite registrou as cotas e exibiu os mesmos contadores de admissão antes e depois. A janela do perfil encerra na virada de 07/12 para 08/12 BRT.
- O ensaio independente de derivação consumiu uma análise adicional. A vaga G1 em `UNKNOWN` continuou protegida no último check. PublicNode e thirdweb ainda retornaram tx e recibo ausentes e nonces `0/0`, na cabeça comum 12.259.607.
