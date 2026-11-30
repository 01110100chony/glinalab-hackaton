# 07 · Pitch, storyboard e demonstração

**Objetivo: vídeo de até 175 segundos, com margem para o limite de 180s.** O roteiro é uma peça de execução futura. Todas as falas que descrevem funcionamento devem ser mantidas somente após evidência real. Não há vídeo, deploy, transação ou avaliação de modelo já produzidos por este pacote.

## 1. História central

“Uma negociação estava pronta. Uma regra mudou. O operador consegue ver o efeito antes de ativá-la, e o contrato impede que uma aprovação antiga seja usada para executar uma operação agora proibida.”

O protagonista inicial é quem tenta negociar; o operador aparece quando a mudança explica o problema. A stack cabe em uma legenda técnica final. Os três conceitos que o avaliador precisa lembrar são: **preço compreensível, regra aplicada no ativo e mudança ensaiada antes da ativação**.

## 2. Telas mínimas

| Tela | Conteúdo que precisa ser legível | Evitar |
|---|---|---|
| Entrada | “Experimentar com participantes fictícios”; rede de teste; sem cadastro | Pedir extensão, email, dados pessoais ou faucet |
| Carteira/transferência | saldo, destinatário, quantidade, quatro regras e ação de bloqueio | Stack trace, hexadecimal como mensagem principal |
| Oferta/proposta | 30 EURf, cotação fictícia 1,10, proposta 1,078, bruto/custos/líquido, validade | Gráfico de trading ornamental ou taxa escondida |
| Ensaio | v1/v2, caso 150+30=180/1000, permitido→negado, snapshot e cláusula | Um score abstrato de “risco de compliance” |
| Confirmação/histórico | receipt de sucesso, caso revertido, política/epoch e explorer | Apresentar preflight como transação ou evento de falha inexistente |
| Evidências | links para suíte, invariantes, relatório IA/usuários, limites | Porcentagens sem numerador, denominador ou experimento |

## 3. Storyboard de 175 segundos

| Tempo | Cena e operação | Evidência / mensagem |
|---|---|---|
| 0–15s | Começar pela proposta de Ana e pelo aviso de que a elegibilidade pode mudar | Problema concreto em linguagem simples |
| 15–35s | Mostrar quatro regras e uma transferência direta concluída entre carteiras de teste | D09 explícito; não depender do marketplace para demonstrar transferência |
| 35–65s | Ana publica 30 EURf; Bruno propõe 1,078; abrir preço 32,34/31,6932/0,6468 | Oferta, proposta, aceite preparado e economia transparentes |
| 65–105s | Operador ensaia 25%→15%; grupo Bruno tem 150 em duas carteiras; chegada a 180=18% | Diferença material, regra, snapshot, carência/jurisdição preservadas; consentimento separado |
| 105–130s | Na cena de revogação, aprovação muda depois da proposta; tentativa controlada é revertida | Revalidação real e saldos inalterados; hash/status visíveis |
| 130–150s | Abrir outra proposta válida de participante elegível e aceitar; ver as duas pernas e custos | Contrato conclui o que pode; primeira tentativa não consumiu saldo/estado parcialmente |
| 150–175s | Evidências reais e ligação com operador/parceiros; encerrar com a tese | Testes, limites e utilidade; sem prometer produção, liquidez ou contratação |

Total: **175s**. A cena de mudança e a de revogação podem usar cenários separados, claramente identificados, para não criar dependência de reset artificial da blockchain. A trajetória mostrada precisa ser consistente com o estado e as versões de cada instância.

## 4. Texto falado base

Usar somente depois dos gates correspondentes. Esta versão deixa espaço para cliques e leitura. Se o diferencial não estiver pronto, usar o plano B, não narrar telas fictícias como produto entregue.

> Ana quer vender trinta euros tokenizados de demonstração. Bruno quer comprar. O preço foi combinado, mas uma negociação pode deixar de ser permitida antes de terminar. Como mostrar isso às pessoas e impedir que passe pelo caminho errado?
>
> O LapLlace aplica quatro regras no próprio ativo: aprovação, carência, concentração e jurisdição. Elas também valem em transferências diretas e delegadas. Aqui está uma transferência permitida, com o registro na rede de teste.
>
> No mercado, Ana publica a oferta e Bruno envia uma proposta. A cotação fictícia é um dólar e dez por euro. Ele propõe um dólar e setenta e oito milésimos: paga trinta e dois vírgula trinta e quatro. A tela separa deságio, spread e penalidade. Ana recebe trinta e um vírgula seis nove três dois; a estrutura recebe zero vírgula seis quatro seis oito. A conta fecha.
>
> Agora o operador considera reduzir a concentração máxima de vinte e cinco para quinze por cento. Bruno já possui cento e cinquenta unidades, somadas em duas carteiras. Com a compra, chegaria a dezoito por cento. Antes de ativar a regra, o LapLlace mostra exatamente qual proposta mudaria, por qual motivo e sob qual estado da rede.
>
> Esse cálculo usa a mesma lógica Solidity da execução. A análise semântica, quando disponível, ajuda a apontar ambiguidades da cláusula. Ela não aprova carteiras nem assina operações. A decisão de alterar a política exige revisão explícita.
>
> Nesta outra cena, a aprovação do comprador foi revogada depois da proposta. A tentativa falha no contrato e nenhum saldo é transferido parcialmente. A interface explica a pendência e mostra a evidência. Já a proposta de um participante elegível é liquidada integralmente, com recibo das duas moedas e dos custos.
>
> O código, os testes e os casos da demonstração estão disponíveis para conferência. Tudo aqui é fictício e está em rede de teste. A contribuição do LapLlace é permitir que um operador enxergue o efeito de uma regra antes de ativá-la, enquanto o contrato protege cada liquidação pelas condições vigentes.

Não ler seis casas decimais em todas as cenas. Os números completos permanecem na tela; a narração pode dizer “31,69 aproximadamente” **somente se a tela mantiver o líquido exato e a diferença de arredondamento estiver clara**. Preferir as falas precisas acima na gravação ensaiada.

## 5. Como mostrar IA sem transformar a demo em espera

Se houver integração e eval reais, reservar até 8–10s dentro da cena 65–105s para uma cláusula como “transferências após sete dias”, sem marco inicial. O modelo sinaliza necessidade de esclarecimento; o operador fixa a interpretação no formulário, que continua passando por validação exata. Pode-se mostrar uma inferência real previamente registrada, identificada como resultado daquela execução. Não dizer “ao vivo” se a gravação usa cache, cortes ou replay.

Azure pode aparecer no centro de evidências com uma sugestão de caso revisada que efetivamente tenha acrescentado cobertura. Não mostrar geração de código arbitrário, triagem de pessoas reais ou votação de modelos. Sem resultado confiável, retirar a fala de IA e usar os segundos para mostrar o bloqueio e o recibo.

## 6. Preparação técnica da gravação

Preparar um cenário de transferência direta, um de mudança de política, um de revogação e um de liquidação válida. Cada um tem IDs e endereços reais do deploy no manifesto final. Antes de gravar, conferir saldo, allowance, validade, carência, preço e status das propostas. Não publicar chaves, painéis privados ou dados pessoais.

Para a tentativa bloqueada aparecer no explorer, é preciso uma transação revertida real. A estimativa automática pode impedir envio; o harness autorizado pode usar gas explícito apenas na função e fixture negada da testnet própria, com limite estrito. O receipt não contém evento `TransferDenied` persistido após revert. A explicação deriva de erro de preflight/trace/teste, e a origem precisa estar identificada. Se não houver trace, não afirmar reconstrução perfeita do estado intra-bloco.

Vídeo pode usar cortes para evitar espera de rede, desde que mostre o que de fato ocorreu. A demo interativa continua sendo a URL pública que o avaliador abre e testa sem instalação. Replay e vídeo são apoio e contingência de apresentação; **não substituem o requisito de funcionamento no navegador**.

## 7. Texto curto para a plataforma

### Versão fiel ao estado atual, para descrição de proposta

LapLlace é uma proposta de mercado de moedas fictícias que aplica regras de aprovação, carência, concentração e jurisdição no próprio token. O projeto prevê transferência direta, negociação por oferta e proposta, preço detalhado e liquidação atômica em testnet. Seu diferencial é ensaiar mudanças de política sobre negociações abertas, mostrando casos afetados e motivos antes da ativação. JEV e modelos Azure serão avaliados como apoio à revisão de cláusulas e casos; a autorização permanece determinística e a revisão é humana.

### Versão de submissão, usar somente se comprovada

LapLlace demonstra transferências e negociação de EURf/USDf fictícios sob quatro regras executadas no token. O participante publica oferta, recebe proposta, confere cotação, spread e penalidade e liquida a troca integralmente em testnet. Antes de ativar uma mudança, o operador compara políticas sobre negociações abertas e identifica casos afetados usando o mesmo avaliador Solidity. A demo oferece acesso de teste pronto, explicações em português, histórico e evidências reproduzíveis. A assistência de IA é opcional e não autoriza nem assina operações.

Se o ensaio não for entregue, remover a frase sobre comparação e usar o posicionamento do plano B. Não copiar “evidências reproduzíveis” se os links ainda forem placeholders. A declaração de uso de IA deve separar ferramentas usadas no desenvolvimento de inferências que realmente fazem parte do produto.

## 8. Plano B completo

**Título:** LapLlace — negociação fictícia com regras no ativo e preço transparente.

Roteiro: 0–20s problema; 20–45s quatro regras e transferência direta; 45–95s oferta/proposta/preço/aceite; 95–130s revogação e bloqueio; 130–155s operação válida e histórico; 155–175s evidências e valor. Usar mensagens determinísticas para todos os erros. Retirar ensaio/IA/lastro das alegações de funcionalidades prontas.

Se só IA estiver indisponível, conservar o ensaio e revisão manual; esse é o plano B preferido. Se o ensaio também falhar, conservar o mercado. Se o mercado, a testnet ou o acesso anônimo não funcionarem, o plano B ainda não está apto a submissão: corrigir P0.

## 9. Evidência real versus cenário inventado

| Elemento | Pode ser fictício | Precisa ser observado antes de alegar |
|---|---|---|
| Pessoas, moedas, preço, jurisdições, cláusulas | Sim; marcar explicitamente | Não sugerir vínculo com cliente/dado real da Glina |
| Hash de tx/endereço/rede | Não inventar como prova | Deploy, receipt e status no explorer |
| Quantidade e resultado de testes | Não | Log/commit, casos e limitações |
| Saída de IA | Fixture somente como replay identificado | Provider/modelo/prompt/input/status e inferência real para alegar integração |
| Tempo/feedback de usuários | Não | Participantes consentidos, tarefas, números e falhas reais |
| Interesse institucional e ganhos | Hipóteses podem ser descritas | Conversa autorizada ou medida antes de dizer validados |

O pitch deve mostrar uma realização limitada e verificável. O objetivo profissional é tornar visível a qualidade das decisões, da execução e da comunicação; o edital não promete contratação e restringe divulgação técnica após cessão às equipes Top 3 [E01, 12.5/13.8/17].
