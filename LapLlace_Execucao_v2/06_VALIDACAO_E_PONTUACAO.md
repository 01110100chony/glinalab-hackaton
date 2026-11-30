# 06 — Validação, evidências e pontuação

**LapLlace · Hacklab Glina 2026 · Desafio 09**  
Versão de planejamento: 29/11/2026. Horários: Brasília.

**Estado real:** este documento define o que verificar. O pacote analisado não comprova implementação, implantação, testes executados, inferência real, avaliação humana ou resultados de usuários. Os critérios abaixo só estarão cumpridos depois de produzir e revisar as evidências. Nenhuma meta é resultado observado.

## 1. O que precisamos provar

O núcleo é um mercado fictício EURf/USDf com quatro regras aplicadas no próprio ativo: aprovação, carência, concentração agregada por `groupId` sintético e jurisdição fictícia. Transferência direta, oferta, proposta, aceite, histórico e preço precisam funcionar com dados de demonstração. A liquidação revalida as condições atuais e executa todas as pernas atomicamente. O diferencial ensaia, usando o mesmo avaliador Solidity, como uma política candidata afetaria negociações abertas; JEV aponta ambiguidades para revisão e Azure sugere testes revisados por humanos. Nenhum modelo autoriza liquidação, assina ou ativa política.

As referências normativas são **E01**, PDF revisado em 27/11/2026; **E02**, enunciado D09 copiado da plataforma; e **E03**, guia de apoio de 28/10/2026. E01 prevalece em conflito (19.7). Detalhamentos de E02 são tratados como cobertura prioritária; extensões avançadas continuam identificadas como tais.

## 2. Matriz requisito → evidência → teste → rubrica

IM = Impacto; CR = Criatividade; VA = Validação; RE = Relevância; AP = Apresentação. A relação indica onde a evidência pode ajudar, sem converter teste em pontuação automática.

| ID / fonte | Requisito e evidência a produzir | Verificação objetiva | Critérios |
|---|---|---|---|
| V01 · E01 p.10 | Contratos em testnet: endereço, rede, deploy, commit e ABI | Abrir explorador e consultar estado correspondente ao commit | VA, RE |
| V02 · E01 p.10 | Quatro regras: matriz permitida/negada com parâmetros | Teste positivo, negativo e fronteira por regra nos dois tokens | VA, RE |
| V03 · E01 p.10; E03 | Transferências direta e delegada: recibos e testes | `transfer` e `transferFrom` não contornam política | VA, RE |
| V04 · E01 p.10; E02 | Mercado: oferta, proposta distinta, aceite e histórico | E2E completo com vendedor e comprador fictícios | RE, AP |
| V05 · E02; E03 | Revalidação: carteira revogada entre proposta e aceite | Liquidação reverte; saldos e oferta permanecem coerentes | VA, CR |
| V06 · E02; E03 | Cancelamento, expiração e aceite único | Aceite cancelado/expirado/duplicado falha, sem transferência parcial | VA, RE |
| V07 · E01 p.10; E02 | Preço: cotação, deságio, spread, penalidade e custos separados | Inteiros/unidades/arredondamento conferem com recibo e saldos | VA, RE, AP |
| V08 · E02 | Incentivo econômico: venda/resgate/compra primária simulados | Cenários favorável e desfavorável; nenhuma demanda presumida | IM, CR, VA |
| V09 · E01 p.10; E03 | Mensagem PT-BR: motivo e ação | Cada erro estável possui texto; usuário explica próximo passo | RE, AP |
| V10 · E02 | Operação aprovada e bloqueada no explorador | Separar consulta, tx revertida e tx concluída | VA, AP |
| V11 · E02; E03 | Dados fictícios, sem informação pessoal on-chain | Inspecionar storage, calldata, eventos, fixtures e logs | VA, RE |
| V12 · E02 avançado | Mudança de política: snapshot, versões e casos afetados | Mesmo avaliador Solidity, mesmas entradas; diff reproduzível | CR, VA, IM |
| V13 · Decisão estratégica | Assistência JEV/Azure: dataset, saídas e revisão | Holdout, abstenção, falhas, rastreabilidade; autoridade sempre humana/contratual | VA, CR |
| V14 · E02 avançado; E03 | Invariantes, fuzzing e gás | Execução com versão, seed/configuração e saída preservadas | VA |
| V15 · E01 9.2-A | Demo pública sem conta, instalação ou extensão | Pessoa em navegador anônimo conclui fluxo com acesso pronto | RE, AP; eliminatório |
| V16 · E01 9.2/9.5 | Fonte, documentação, licenças e declaração de IA | Links abrem; comandos reproduzem; inventário corresponde ao lockfile | VA; eliminatório |
| V17 · Estratégia de validação; apoia E01 Anexo III | Compreensão e utilidade em amostra pequena | Teste com 3–5 pessoas; observações e falhas honestamente registradas | IM, VA, RE, AP |

## 3. Plano técnico de testes

### 3.1 Regras, identidades e fronteiras

Cada regra precisa de fixture em que seja a única causa de falha, além de combinações. Aprovação cobre remetente/destinatário ausentes, não aprovados, revogados e eventualmente expirados. A permissão de gasto do ERC-20 é testada separadamente: `allowance` não aprova identidade. Carência cobre um segundo antes, exatamente no limite e depois; a cobrança de penalidade nunca habilita uma transferência ainda bloqueada.

Concentração utiliza o denominador e a escala definidos na especificação. Testar exatamente o teto, uma unidade acima, recebimento por duas carteiras do mesmo `groupId`, transferência interna do grupo e auto-transferência. A agregação não pode contar duas vezes a mesma pessoa nem permitir evasão por fragmentação. O vínculo de grupo é imutável no P0; qualquer tentativa de alterá-lo deve falhar, inclusive por administrador. Migração de grupo é extensão fora de escopo. Jurisdição cobre pares permitidos, proibidos e atributo ausente.

Repetir os caminhos pertinentes em EURf e USDf, inclusive débitos/créditos de taxa. Quando múltiplas regras falham, testar a precedência determinística do erro de execução e a lista explicativa da pré-checagem. Validar emissões e exceções administrativas separadamente: não aceitar um caminho privilegiado que liquide negociações proibidas.

### 3.2 Mercado e conservação

O conjunto mínimo inclui: criação autorizada; quantidade/preço inválidos; proposta de terceiro; aceite por quem não é vendedor; saldo insuficiente; `allowance` insuficiente em qualquer perna; termos expirados; cancelamento; revogação; mudança de política; proposta obsoleta; segundo aceite; duas transações concorrendo pela mesma oferta; falha do pagamento após tentativa de entregar ativo.

Para cada falha, comparar saldos por token, taxa, estado da oferta e supply antes/depois. Nenhuma liquidação parcial pode sobreviver. Em sucesso, a soma dos créditos deve equivaler à dos débitos em cada moeda. Definir expiração com igualdade explícita, por exemplo `now >= expiresAt`; usar a mesma convenção nos testes e na interface. Testar arredondamento nas menores unidades, valores máximos admitidos e limites de taxas, sem ponto flutuante.

### 3.3 Regressão, governança e modelo

O ensaio deve fixar bloco/snapshot, timestamp lógico, saldos, grupos, elegibilidade, ofertas e versões das políticas. Comparar política ativa e candidata sobre **as mesmas entradas**. Duas chamadas com estado diferente não demonstram o efeito isolado da mudança. O resultado identifica casos que permanecem permitidos, permanecem negados, passam a ser bloqueados ou passam a ser permitidos, com regra responsável.

Testar uma candidata que muda o teto e outra com jurisdição/carência. Verificar que reexecutar o snapshot retorna o mesmo resultado e que um caso mostrado na UI corresponde à saída do avaliador. A ativação exige revisão e transação administrativa; o ensaio não altera o estado ativo. Uma divergência entre explicação e contrato é bug, nunca autorização alternativa. O serviço de modelos não recebe capacidade de assinatura, segredo administrativo ou endpoint genérico de escrita.

### 3.4 Invariantes e execução

As invariantes essenciais são conservação em transferências; liquidação de oferta no máximo uma vez; destinatário elegível em toda transferência válida; respeito ao teto agregado; ausência de mudança parcial após revert; ausência de ativação por usuário sem papel. Fuzzing deve explorar sequências de criar/propor/revogar/alterar/cancelar/aceitar, com atores autorizados e não autorizados, além de números isolados.

Comandos planejados, a implementar no repositório antes de anunciar reprodutibilidade: `forge test --root contracts` e `forge snapshot --root contracts`; `npm run test:unit`, `npm run typecheck` e `npm run test:e2e` para integração e interface. CI deve executar verificação de contrato, tipos, lint, testes relevantes e build. Guardar a saída real e a configuração, evitando apresentar um arquivo de workflow ainda não executado como evidência.

Se a extensão de lastro entrar, acrescentar testes de atestador autorizado, sequência, validade, expiração, déficit e pausa de novas emissões. Verificar que transferências existentes seguem a política especificada e que reativação é controlada. O lastro é sintético: a atestação registra a declaração de um custodiante simulado, sem comprovar reservas reais. Se a extensão for cortada, declarar sua ausência e não alegar cobertura integral de todas as extensões difíceis de E02.

## 4. Avaliação de JEV e Azure

Manter a meta de **60 casos sintéticos: 36 para ajuste e 24 de holdout**. O split original reservado consta no histórico Git e foi aposentado. A avaliação final exige o [procedimento de substituição e custódia de A5](../evals/README.md). Esse conjunto ainda não foi validado por humanos nem executado contra provedores. Antes do primeiro teste, um revisor estabelece rótulo, justificativa e casos em que a resposta correta é abstenção. Quando houver discordância, resolver ou marcar ambiguidades explicitamente; não deixar o modelo avaliado produzir sua própria verdade de referência.

O conjunto cobre cláusula clara, ambiguidade, contradição texto/configuração, parâmetro ausente, fronteira, fora de escopo e prompt injection. Separar por famílias de exemplos: paráfrases quase idênticas não podem vazar entre ajuste e holdout. Congelar o holdout, versão do prompt, modelo/deployment e parâmetros antes da execução final.

JEV é avaliada na identificação/triagem de problemas semânticos para revisão. Azure é avaliado na produção de rascunhos estruturados de casos de teste; esses rascunhos precisam de esquema válido e expectativas definidas/revisadas por pessoa a partir da especificação, antes da execução determinística. Não usar a saída do código testado como seu próprio gabarito. O baseline é um formulário estruturado com validação exata, acrescido de revisão humana, não outro modelo tomado como juiz infalível.

Registrar por caso: ID, split, rótulo, input/hash, versão, resposta bruta sanitizada, resultado tipado, recusa/abstenção, erro, latência e consumo observado. Relatar acertos, falsos alertas, problemas omitidos, taxa de abstenção e cobertura; para teste gerado, medir validade estrutural, pertinência e expectativa correta. Valores de confiança do provedor não equivalem a calibração no domínio, certeza jurídica ou probabilidade de fraude.

**Gate de produto:** manter revisão humana sempre; conservar o componente somente se trouxer benefício observado sobre o baseline sem prejudicar compreensão ou tempo de tarefa. Um resultado bonito em poucos exemplos escolhidos não basta. Se não houver inferência real ou avaliação suficiente, mostrar o recurso como experimental, reduzir a geração a rascunho manual e remover afirmações de ganho. Não generalizar desempenho de 24 casos para produção.

Testar timeout, indisponibilidade, limite de uso, JSON inválido, schema inesperado e resposta com instrução de ativar política. Todos levam a revisão/manual, sem alterar o núcleo. Replay deve exibir “resposta gravada”, com origem/data; não apresentá-lo como chamada ao vivo. A demo obrigatória continua disponível com os provedores desligados.

## 5. Teste com 3–5 pessoas

Recrutar uma amostra de conveniência, idealmente com participantes de diferentes familiaridades técnicas. Usar identificadores P01–P05; não coletar dados financeiros, documentos ou nomes na blockchain. Explicar que é um protótipo fictício e pedir consentimento para registrar observações. Essa amostra identifica dificuldades, sem representar estatisticamente o público da Glina.

| Tarefa | Sucesso observável | Registrar |
|---|---|---|
| Entrar e transferir | Conclui sem criar conta/instalar extensão | Tempo, ajuda solicitada, falha |
| Entender bloqueio | Explica a razão e o próximo passo com suas palavras | Resposta literal curta e mal-entendido |
| Conferir preço | Identifica total do comprador, líquido do vendedor e receitas/custos | Erro de conta/conceito |
| Negociar | Distingue oferta, proposta e aceite; encontra histórico | Conclusão, hesitação, tela problemática |
| Rever mudança | Identifica negociação afetada e por quê | Compreensão, confiança excessiva na IA |

Executar primeiro teste cedo para corrigir o maior impedimento, depois repetir as tarefas alteradas. Para comparar revisão manual e assistida, usar casos de dificuldade semelhante e alternar ordem, explicitando possível efeito de aprendizagem. Reportar contagens e tempos observados, sem transformar três pessoas em percentuais publicitários de eficácia. Não fabricar depoimentos, aprovação institucional ou economia de horas.

## 6. Pontuação condicional e red team

E01, Anexo III, prevê cinco médias de 0–20, bônus de 0/10 e mínimos separados de 12 em VA e RE. Os números abaixo são **ilustrações de julgamento**, não avaliação do produto atual, previsão ou probabilidade de Top 1.

| Cenário | IM | CR | VA | RE | AP | Base | +10 elegível |
|---|---:|---:|---:|---:|---:|---:|---:|
| MVP completo, claro e convencional | 15 | 12 | 17 | 18 | 17 | 79 | 89 |
| Execução forte com diferencial comprovado | 18 | 17 | 19 | 19 | 18 | 91 | 101 |
| Ambicioso, com validação insuficiente | 15 | 16 | 10 | 13 | 16 | 70 | 80; não classifica |

O cenário forte pressupõe cobertura completa, evidências reproduzíveis, demonstração acessível e diferencial compreendido; não basta ter mais funcionalidades. O bônus depende de um integrante da composição definitiva ter realizado check-in ao vivo. Ele não compensa VA/RE abaixo de 12, nem necessariamente diferencia concorrentes. Desempate: IM, CR, VA, RE, AP e depois primeiro selo de projeto enviado (E01 10.3).

Um concorrente simples pode vencer com UX e história superiores: responder com teste anônimo e preço legível. Um especialista blockchain pode superar a segurança: responder com invariantes, revalidação e evidência do contrato. Uma equipe com validação institucional pode superar impacto: responder com hipóteses honestas, testes de uso e interfaces claras, sem inventar contatos. Dificuldade e quantidade de agentes não dão pontos próprios.

## 7. Gates, submissão e continuidade

**Gate técnico:** P0 completo na testnet, cálculos conferidos e falhas críticas resolvidas. **Gate de diferencial:** ensaio reproduzível pelo mesmo avaliador e sem risco ao núcleo; se falhar, remover a camada avançada. **Gate de apresentação:** terceiro consegue testar anonimamente e explicar bloqueio/preço. **Gate final:** checklist oficial inteiro cumprido.

- D09 e composição de 1–4 participantes registrados; condições individuais e autorização de menor, se aplicável, regulares (E01 4.2, 5, 7).
- Código, demo e vídeo/slides públicos; demo sem baixar, instalar ou registrar; links testados anonimamente (9.2-A).
- Nome, resumo, documentação, limites, dados fictícios, licenças e declaração das ferramentas de IA preenchidos; selo “Projeto enviado”.
- Sem chaves, material confidencial, plágio, componente copyleft incorporado ou linguagem imprópria; inventário de versões e termos revisado (9.4–9.6, 13.5, 14, 18).
- Vídeo de até três minutos como meta; slides ou excesso de duração afetam Apresentação, sem constituir isoladamente desclassificação (9.2).
- Submissão completa até **04/12, 18h**, meta interna; prazo oficial **04/12/2026, 23h59, Brasília**. Guardar confirmação e versão submetida, sem placeholders.

Manter links e operação da demo até o resultado de **07/12**. Reservar recursos de hospedagem/testnet, limitar abuso sem exigir cadastro e verificar disponibilidade. Congelar a versão avaliada, sem substituir silenciosamente o projeto após o prazo. Documentar qualquer incidente real.

## 8. IP e objetivo profissional

E01 13.1 prevê cessão patrimonial para o Top 3; 2º/3º recebem visita, sem dinheiro. Não premiados mantêm titularidade com licença ampla não exclusiva à Glina (13.1-A). Após cessão, divulgação técnica em portfólio exige autorização escrita; a exceção cobre participação, desafio e resultado sem detalhamento técnico (13.8). O repositório permanece público até o resultado e poderá depois ser transferido ou tornado privado mediante solicitação.

A identificação de talentos é objetivo do evento, e existe consentimento facultativo para prospecção (1.2, 17). Isso não garante indicação, estágio ou emprego (12.5). Para o objetivo profissional do participante, a evidência mais forte é mostrar decisões bem justificadas, limites reconhecidos, implementação verificável e capacidade de entregar. Solicitar autorização de estudo de caso técnico após o resultado pode preservar esse valor sem presumir direitos de publicação.

**Critério de sucesso deste plano:** cada afirmação importante do pitch aponta para uma evidência existente. O que não foi medido permanece hipótese; o que não foi implementado permanece extensão declarada.
