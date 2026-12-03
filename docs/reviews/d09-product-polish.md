# LapLlace · Acabamento de marca e políticas

Base pública `792fa6deaa2ba63b336b40300ca6ba1e572fba3e`. A rodada melhora a leitura da proposta, leva ao comprovante G2 e dá ao comparativo de políticas um resultado que a banca consegue explicar. O candidato fica em uma branch de revisão separada do corte de submissão.

## Mudanças

- **Entrada.** LapLlace é o título principal. A descrição fala em consultar bloqueios, estudar mudanças e conferir liquidação. A primeira tela conserva o roteiro em três passos e oferece acesso direto ao Passport do lote 0712. O comprovante histórico tem indicação própria de Sepolia. [Entrada anterior](d09-product-excellence/landing-candidato-1440.png) · [Candidato desktop](d09-product-polish/landing-1440.png) · [Candidato mobile](d09-product-polish/landing-320-en.png)
- **Políticas.** O resultado coloca referência e candidata lado a lado para cada proposta. Quando o avaliador identifica uma falha, mostra o motivo, a perna e o sentido. O painel só apresenta margem quando há concentração comprovada naquela perna. Novo consentimento aparece separado da elegibilidade. As máscaras e as premissas do cenário estão disponíveis sob demanda. [Comparativo mobile](d09-product-polish/policy-390.png)
- **Uso sem IA disponível.** A falha HTTP e a resposta de análise sem candidata oferecem **Continuar sem IA**. O editor manual mantém a referência e permite repetir a simulação fictícia. Uma análise que já tem candidata continua sujeita à revisão existente. A consulta das propostas da sessão de Mercado conserva a ação e o escopo pré-existentes.
- **Compatibilidade com o Lens.** O cliente aceita os papéis inteiros 0, 1 e 2 retornados pelo ABI v1 e os normaliza para texto ao apresentar e exportar um novo registro. Os registros XML existentes conservam seus dados e digest. A interface consegue descrever inclusive o terceiro movimento quando a resposta aponta a tesouraria.

## Evidência e escopo

No cenário local de EURf, o total emitido é 200 e o grupo comprador parte de 10. Com a candidata de 10%, a entrada máxima é 10 EURf. A proposta de 5 EURf pode continuar elegível com a rota aberta. A de 30 EURf falha por concentração. Fechar o sentido B → A mostra a distinção entre as pernas. A proposta de 5 EURf falha no movimento ilustrativo em USDf por jurisdição. A de 30 EURf já falha no primeiro movimento, em EURf, com margem de 10 EURf. Esse cenário local usa dois movimentos ilustrativos e não reproduz a liquidação histórica. [Prova do caso G2](https://sepolia.etherscan.io/tx/0x63a04c30e41adee92a1eecb6e9efdefde5eff4c768982fdc23e6c803d6cabfdd) · [Escopo do Lens na demo](../evidence/d09-closeout.md#capacidade-e-pilotos)

O comparativo local foi exercitado com e sem uma candidata produzida pelo fixture do consultor. O atalho do Passaporte abre o comprovante em um clique a partir da entrada, inclusive por teclado com JavaScript desabilitado. As verificações usam contextos novos do Chromium, dados fictícios e respostas HTTP interceptadas, sem admissões nem envios.

- Playwright local com 60 casos de interface, API e acessibilidade aprovados, além de 3 casos da suíte pública em localhost.
- Oito testes unitários aprovados para motivo, margem, primeira perna bloqueada, mudança nos dois sentidos e compatibilidade do Lens com a tesouraria.
- Build otimizado, TypeScript, lint e verificações de fixtures e licenças aprovados. O build conserva dois avisos preexistentes de rastreamento de arquivos no backend de Mercado.
- Capturas do build final em 1440, 390 e 320 px, em PT-BR e inglês. A validação do formato Lens foi offline com os tipos do ABI. A comparação com propostas de sessão requer um Lens configurado e o contexto de Mercado correspondente.

A2 verificou as promessas do produto, conferiu o diff e encontrou a omissão do primeiro movimento bloqueado. A3 implementou os motivos e a margem e confirmou a incompatibilidade do cliente com os ordinais do Lens e a preservação do XML. A revisão adversarial de A5 foi solicitada e ficou na fila por limite da sessão Orca. Uma rodada com avaliadores reais e uma nova promoção do Railway continuam fora deste candidato.
