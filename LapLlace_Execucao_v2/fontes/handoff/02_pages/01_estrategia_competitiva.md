# Estratégia competitiva do LapLlace para o Desafio 09

**Page original:** https://chatgpt.com/space/page_30ed81e3da14819183d523704c212cfb

Espelho offline consolidado, baseado na leitura da Page em 29/11/2026. Preserva a estrutura, as decisões, as tabelas de planejamento e as principais nuances, mas não é exportação literal de todos os blocos/metadados. Os links internos foram substituídos por caminhos no pacote. **Nota de revisão posterior:** o escopo de preço fixo/ativo único abaixo pertence à formulação anterior; o enunciado detalhado recuperado especifica mercado secundário de moedas fictícias, proposta de compra, preço e custos. Use `../03_proposta/03_matriz_requisitos_e_lacunas.md` para corrigir essas lacunas, sem reescrever a origem histórica.

O LapLlace deve concentrar a participação em uma entrega verificável: transferência direta e mercado secundário fictício com as mesmas regras no contrato, revalidação no aceite e explicações em português. Prioridade: Validação e Relevância, cada uma com mínimo 12. Os +10 não compensam notas abaixo desses mínimos. A meta é reconhecimento e competitividade, sem inventar resultados. O logotipo neon e a imagem da banca estão no diretório de fontes originais.

## Base confirmada e decisões de projeto

| Situação | Conteúdo | Tratamento |
|---|---|---|
| Edital | D09 Difícil; 5 critérios de 20; +10 na abertura | Escopo e rubrica |
| Informado pelo usuário | +10 obtidos | Preservar check-in na composição definitiva |
| Conversas 27/11 | Escolha D09 e potencial de infraestrutura; reconhecimento e contatos | Posicionamento técnico/institucional |
| Recurso informado | Cerca de nove agentes | Paralelizar módulos com revisão humana |
| Sugestão anterior | AEGIS, compliance, políticas IA, liquidez/lastro | Nome de trabalho opcional; identidade LapLlace |
| Hipóteses | arquitetura, métricas, melhorias | Medir antes de declarar resultados |

O edital revisado em 27/11 prevalece sobre materiais conflitantes (19.7/19.9). O Anexo I p.10 lista as entregas. A Page distinguia políticas avançadas, gas, fuzzing, simulação econômica, atestações e pausa como extensões não explicitadas no Anexo I. O enunciado detalhado e guia devem complementar a leitura — ver revisão posterior.

## Critérios de avaliação e +10

| Critério | Peso | Estratégia |
|---|---:|---|
| Impacto | 20 | benefício investidor/operador, testar compreensão e execução |
| Criatividade | 20 | combinação de regra, revalidação, explicação e evidência |
| Validação | 20 | testnet, unitários, casos reproduzíveis nos dois fluxos |
| Relevância | 20 | cobrir cada entregável e oferecer demo pronta |
| Apresentação | 20 | história clara, vídeo até 3 minutos, provas fáceis de encontrar |

Nota final = I + C + V + R + A + bônus (médias, bônus 0 ou 10). Validação e Relevância precisam separadamente de média 12. Checklist 9.2-A anterior à pontuação. +10 se pelo menos um integrante definitivo realizou check-in na abertura 27/11 19h, não gravação. Desempate na ordem dos critérios e primeiro selo. Dificuldade e quantidade de agentes não têm pontos próprios. (8.3, 10.3 e Anexo III p.13.)

| Cenário hipotético histórico | I/C/V/R/A | Base | +10 | Mínimos |
|---|---|---:|---:|---|
| Prova insuficiente | 18/18/11/14/19 | 80 | 90 | não classifica |
| MVP completo | 15/15/17/18/17 | 82 | 92 | atende |
| Execução forte | 18/18/19/19/19 | 93 | 103 | atende |

Não prever colocação. Bônus não diferencia equipes que também o têm. A análise de refinamento posterior em `../03_proposta/02_auditoria_de_competitividade.md` propôs 98/104 como outros cenários condicionais.

## Posicionamento e diferenciais

Permitir transferência/negociação entre participantes elegíveis com preço, condições e motivos de bloqueio. Para operadores, manter política coerente entre caminhos e evidência da decisão. Redução de tentativas inválidas e retrabalho é hipótese; expansão para produtos/instituições não é tração. ERC-3643 possui registro de identidade, compliance e precheck; não alegar ineditismo.

| Diferencial | Prova |
|---|---|
| Política comum aos dois fluxos | Casos repetidos em transferência e mercado |
| Revalidar no aceite | Revogação depois da oferta bloqueia execução |
| Explicação e ação legítima | Motivo e próxima ação (aguardar/revisar) |
| Política rastreável | Parâmetro e versão vinculados à operação |
| Centro de evidências | Requisito, teste, configuração, transação |

Hipóteses: explicação acionável melhora entendimento; caso de revogação torna valor claro; política comum reduz divergências; matriz ajuda inspeção; assistente reduz esforço de configurar. Testar, não presumir. "Proof of coverage" deve ser matriz de cobertura, não prova formal.

## MVP priorizado (formulação histórica)

P0: contrato testnet, quatro regras, transferência direta, mercado fictício (oferta/aceite), preço explicado, erros acionáveis, testes por regra, demo sem cadastro ou instalação e submissão. Escolha histórica: ativo único, moeda teste, uma rede, oferta a preço fixo com aceite integral e perfis preparados. A oferta não reserva saldo. **Revisão posterior:** não omitir proposta de compra, câmbio e economia explicitados no enunciado detalhado.

P1: revogação pronta para demonstração (revalidação em si é correção do núcleo), centro de evidências, versão/configuração de políticas, integração/invariantes, teste com 3–5 pessoas, gas. P2: IA para rascunho de parâmetros (revisão humana), liquidez/lastro/pausa de emissões, painel institucional. Fora: dinheiro/KYC real, multichain, AMM próprio, múltiplos ativos/ordens parciais complexas e geração autônoma de contratos. Se fluxo completo não está estável em 01/12, cortar P2 e reduzir P1. A nova proposta reconsidera a necessidade de moedas fictícias e priorização da simulação econômica.

## Arquitetura histórica e semântica

Uma web, serviço pequeno de demo e testnet. Solidity + Foundry candidatos, TypeScript interface; escolha final pela capacidade de integração. Diagrama:

```mermaid
flowchart TD
 UI[Demo pública em português] --> S[Serviço de demonstração]
 S --> M[Mercado secundário]
 S --> T[Token restrito]
 S --> P[Consulta às políticas]
 M --> T
 M --> C[Moeda fictícia]
 T --> P
 G[Admin autorizado] --> P
 T --> E[Recibos e evidências]
 M --> E
 P --> E
```

UI: perfis, transferências, ofertas, preços e explicações. Serviço: sessões, carteiras de teste prontas e operações restritas; chaves fora do navegador. Registro/política: aprovação, validade, jurisdição e parâmetros; mesma consulta e execução. Token: todos os caminhos, inclusive mercado. Mercado: oferta, quantidade, preço, validade/estado, troca atômica. Evidências: configuração, testes, endereço e recibo; distinguir consulta de envio. Dados sintéticos, não documentos pessoais on-chain.

| Regra | Definição histórica para MVP | Casos |
|---|---|---|
| Aprovação | ambas as carteiras válidas na execução | aprovada, não aprovada, expirada, revogada após oferta |
| Carência | instante de liberação por ativo; aquisição secundária não reinicia | antes, instante, depois |
| Concentração | saldo final do destinatário <= limite da oferta total fixa | abaixo, exatamente, acima, auto-transferência |
| Jurisdição | matriz de categorias fictícias permitidas | permitido, negado, atributo ausente |

Semânticas de protótipo, não interpretação jurídica. Carência por lote e oferta total variável exigem desenho extra. Encerrar emissão/queima durante cenário fixo. Instâncias independentes podem facilitar carência vigente/encerrada.

Execução: (1) validar oferta aberta, não expirada, termos; (2) checar regras atuais, saldos e autorizações; (3) marcar consumida e trocar ativo/moeda na mesma transação; (4) reverter tudo se pagamento/taxa/entrega falhar, tratar retorno falso de token; (5) recibo com oferta, valores e versão. Aprovação de carteira != allowance. Precheck não garante execução. Revogação deve bloquear; alteração material de política invalida cotação anterior e exige revisão. Papel admin explícito. Carteira controlada pelo serviço é facilidade de testnet, não custódia de produção.

## Preço e transparência histórica

Exemplo original: referência 100 créditos/cota, anúncio 98, 10 cotas, 1% taxa vendedor. Referência 1.000; anúncio 980; desconto 20 (2%) já refletido, não cobrar novamente como spread; taxa 9,80; líquido vendedor 970,20; comprador 980; total fecha. Arredondamento único. Carência bloqueia transferência e penalidade padrão zero, resgate com multa seria outro fluxo. Não comprova liquidez. **Não tomar este exemplo como requisito completo:** o enunciado detalhado fala em cotação, spread, penalidade e venda/resgate no cenário de moedas fictícias. Reformular coerentemente.

## Evidências e testes

| O que demonstrar | Evidência |
|---|---|
| 4 regras | sucesso, falha e fronteiras com configuração |
| Coerência | repetir casos nos dois fluxos |
| Revogação | sequência e saldos antes/depois |
| Atomicidade | pagamento falha sem troca parcial |
| Aceite único | segunda execução, cancelamento, expiração |
| Admin | tentativa não autorizada e mudança rastreável |
| Compreensão | tarefas com 3–5 pessoas, dúvidas e conclusão |
| Inovação | precedente vs contribuição de fato implementada |

Registrar caso, regra, commit, configuração, comando, esperado/observado e limitação. Só linkar tx real; pré-checagem é consulta. Testar saldo, allowance, revogação, mudança, concorrência, falha de liquidação; invariantes: conservação da oferta, aceite único, sem parcialidade, nenhuma transferência concluída em violação da política no instante de execução. Uma carteira revogada não perde automaticamente os ativos já possuídos. Gas consumido em transação revertida pode ocorrer. Fuzz/invariants Foundry com atores e sequências que efetivamente exercitam sucesso/falha. Reportar ambiente do gas. Teste humano: abrir demo, tentar transferência, explicar bloqueio, encontrar ação e conferir preço; medir conclusão sem ajuda, tempo, explicação; comparação equivalente e ordem de exposição; amostra pequena, não generalizar.

## Cronograma e nove agentes

Prazo 04/12 23h59 BRT; avaliação 05–07/12, resultado 07/12; links públicos até divulgação. 29/11: semânticas, fixtures, interfaces, donos; 30/11: transferência, 4 regras, teste e testnet; 01/12: mercado e aceite; 02/12: revogação, fronteiras, evidências, entrada anônima e primeira submissão; 03/12: usuários, correções, pitch, congelamento; 04/12: links, licenças, IA, equipe e envio até 18h (meta). Editar até prazo, primeiro selo como último desempate. Mentorias do edital: 30/11 10–12h, 02/12 18–19h, 03/12 19–21h, 04/12 18–21h; confirmar comunicados.

Nove frentes históricas: requisitos/semântica; token/política; mercado; UI transferência; UI negociação; verificação independente; deploy/demo; documentação/evidências; pitch/identidade. Equipe formal 1–4 humanos, IA é ferramenta e deve ser declarada. Um humano integra, interfaces antes de paralelizar, revisar fluxo integrado diariamente. O plano operacional posterior agrega em cinco frentes principais.

## Estratégia de apresentação

Cena: comprador aprovado visualiza oferta/precheck positivo; admin revoga aprovação; aceite é bloqueado pelo contrato; UI informa motivo/ação, saldos iguais; outro perfil elegível conclui compra e vê preço, recibo e evidência. Mensagem: "A aprovação desta carteira não está válida. A transferência foi bloqueada. Solicite revisão ao responsável pela aprovação." Não orientar a contornar política.

| Tempo | Conteúdo |
|---|---|
| 0–20s | problema e perfil fictício |
| 20–35s | proposta LapLlace |
| 35–95s | revogação, bloqueio, compra válida |
| 95–120s | transferência direta e preço |
| 120–145s | testnet e provas reais |
| 145–165s | impacto e diferencial frente aos precedentes |
| 165–175s | fechamento e demo |

Margem 5s, sem logo longo ou enumeração de stack. Edital admite slides e vídeo acima de 3 min afeta Apresentação, não desclassifica por si só; preferir vídeo dentro do limite. Página oficial: problema/benefício, botão de demo e vídeo, entregáveis, evidências, arquitetura, reprodução, limitações e licenças. Preparar respostas: revogação; bypass; precedentes; quem altera regras; preço fictício; o que falta para produção.

## Riscos, direitos e checklist

Riscos críticos: demo exige login/extensão; regra só UI; falta fluxo direto ou mercado; V/R abaixo de 12; links inacessíveis ou sem selo. Altos: integração de agentes, estado compartilhado/testnet, regra ambígua, excesso de IA/lastro, licença incompatível, promessas sem evidência. Mitigar com perfis sintéticos, isolamento, limite de uso, matriz, revisão diária, gate 01/12, inventário e testes anônimos. Glina não fornece arquitetura proprietária; dados fictícios declarados.

IP: Top 3 cede direitos patrimoniais amplos e exclusivos (13.1); não premiados concedem licença ampla não exclusiva, gratuita e por prazo indeterminado (13.1-A). Menção à participação/desafio/resultado ressalvada, detalhamento técnico pós-cessão exige autorização escrita (13.8). Uso pode ocorrer sem indicação de nome; não há promessa de emprego. 1º R$15 mil equipe, 2º/3º visita institucional (12); cerimônia 07/12 17h prevista USP, presença facultativa. Consentimento facultativo de prospecção (17), planejar contato e autorização de case; evitar incorporar ativos próprios anteriores de alto valor sem esclarecimento escrito.

Checklist técnico: quatro regras, ambos fluxos testnet, preço, bloqueios, unitários, evidências, perfis fictícios e demo pronta. Checklist oficial: nome/resumo, repo público, demo pública sem login/cadastro/instalação, pitch/slides, docs de tecnologias/testes/reprodução/limitações/dados/licenças, declaração IA, equipe até 4 e D09, preservar bônus, linguagem adequada, links anônimos até resultado, selo antes de 04/12 23h59. Fixar stack, testnet, semântica e interface; confirmar desafio registrado e bônus. Ver edital 7, 9, 10, 13, Anexo II/III.

## Identidade e fontes

LapLlace é a marca; logo neon horizontal para abertura breve/cabeçalho, logo geométrico para telas internas, conferir contraste. Azul profundo/ciano, estados com texto e ícone, não só cor. Os dois logos e screenshot da banca estão em `../01_fontes_originais/`. Fonte do prazo e regras: PDF oficial; histórico 27/11 e análises anteriores no pacote; referências ERC-3643, Solidity, Foundry em `../04_pesquisa/02_precedentes_e_referencias.md`.
