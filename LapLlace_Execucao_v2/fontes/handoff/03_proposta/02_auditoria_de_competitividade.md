# Avaliação competitiva — última análise e revisão crítica

Data: 29/11/2026. Base: edital oficial, estratégia e plano LapLlace, contexto público e precedentes; pontuações abaixo são cenários subjetivos, não avaliação de software ou probabilidade de vitória. Não temos propostas finais dos concorrentes, dados internos da Glina ou repo/protótipo inspecionado.

## Veredito

Potencial real de disputar Top 1 condicionado a entrega, relevância e diferenciação mensurável. A proposta anterior é forte em aderência e arquitetura, menos forte em originalidade: tokens permissionados, marketplace e governança de políticas já possuem precedentes. O salto estratégico proposto é **Compliance Regression Intelligence**: aplicar práticas de testes de regressão e versionamento à mudança de políticas de transferência, ligando cláusula, regra, cenário, revisão e execução. O agente deve questionar se esta combinação é realmente superior a outras alternativas. A cobertura da especificidade do D09 (câmbio e economia) precisa ser revisada antes de aumentar P1.

## Pontuação por critério (0–20)

| Critério | Proposta anterior, execução forte | Meta após refinamento | Racional e prova para alcançar faixa alta |
|---|---:|---:|---|
| Impacto | 18 | 19 | Infraestrutura reutilizável para múltiplos operadores/produtos; reduzir erros e esforço é hipótese. Medir tarefas com pessoas e comparação de revisão manual vs assistida; demonstrar benefícios de mercado e de integração sem inventar ROI. |
| Criatividade | 16 | 19 | ERC-3643/Tokeny e Fireblocks reduzem originalidade do núcleo. Regressão, interpretação semântica e trilha de evidências devem formar contribuição específica, demonstrável e comparada com policy-as-code. Não afirmar novidade mundial. |
| Validação | 18 | 19 | Determinismo on-chain, teste de cada regra, invariantes, liquidação, evidências reais e evals. A IA não autoriza. Simulação consistente com contrato; reprodutibilidade e falha de API. |
| Relevância | 19 | 19 | Cobertura de todos os requisitos, incl. oferta/proposta/aceite, mercado de moedas fictícias e formação de preço do enunciado detalhado. A estimativa anterior de 19 precisa ser revista se a simplificação de mercado ficar. Demo sem barreiras. |
| Apresentação | 17 | 18 | Cena concreta de alteração/revogação, negociação e preço, evidência e explicação compreensível. Evitar apresentação arquitetural longa. |
| Total base | 88 | 94 | Metas ilustrativas condicionadas a tudo comprovado. |
| Total com +10 | 98 | 104 | Bônus informado pelo usuário; depende do check-in e equipe definitiva. |

O Anexo III (p. 13) prevê mínimos separados de Validação/Relevância de 12 pontos. Checklist 9.2-A eliminatório. Bônus não compensa mínimo. Empate por Impacto, Criatividade, Validação, Relevância, Apresentação, depois primeiro selo. Dificuldade e quantidade de agentes não dão pontos próprios.

| Cenário hipotético | I | C | V | R | A | Base | Com bônus |
|---|---:|---:|---:|---:|---:|---:|---:|
| Ambicioso incompleto | 15 | 16 | 11 | 14 | 17 | 73 | 83, não classifica |
| MVP convencional bem executado | 15 | 13 | 18 | 19 | 17 | 82 | 92 |
| Proposta anterior bem executada | 18 | 16 | 18 | 19 | 17 | 88 | 98 |
| Proposta refinada e comprovada | 19 | 19 | 19 | 19 | 18 | 94 | 104 |
| Máximo teórico | 20 | 20 | 20 | 20 | 20 | 100 | 110 |

Não assumir que 104 é provável nem inferir posição. Se todos os concorrentes tiverem o bônus, este não gera vantagem relativa. Os valores de impacto precisam ser evidenciados; uma demo simples e impecável pode vencer a nossa se a entrega sofisticada for instável.

## Valor potencial para a Glina

| Dimensão | Tese de valor | Prova/horizonte |
|---|---|---|
| Governança de alterações | Identificar consequências da política antes de torná-la ativa | Diff determinístico, casos de regressão e revisão; comparação com processo manual |
| Segurança de transferências | Evitar que políticas só existam em UI/planilhas | Aplicação no contrato, revalidação e testes negativos |
| Integração B2B/B2B2C | API reutilizável para parceiros e produtos | Interface e fixtures, adaptação de cenário sem reescrever contrato; não declarar integração real |
| Transparência | Explicar preço e bloqueios em português | Usuários completam tarefa e conferem valores |
| Auditoria | Rastreabilidade e reprodução | Versão, parâmetros, caso, logs e recibo testnet |
| Mercado secundário | Negociação dentro das regras, com custo compreensível | Cenário fictício com oferta/proposta/aceite; simulação econômica e hipóteses explícitas, sem alegar liquidez real |
| Inteligência assistiva | Menos esforço na leitura, identificação de ambiguidade e triagem | JEV/Azure avaliados em holdout, falhas e revisão humana |

A empresa divulga governança/compliance integrados e APIs; pode já ter componentes semelhantes. A tese é valor potencial de um componente, não diagnóstico de uma falha interna. O edital veda acesso a arquitetura proprietária e descreve objetivo de infraestrutura técnica e identificação de talentos. Não presumir contratação.

## Prioridades por retorno competitivo

P0: contrato e quatro regras, transferências, mercado de moedas fictícias, regra econômica, liquidação atômica, revalidação no aceite, mensagens claras, testes e demo. P1: versão de política, comparação/regressão e vínculo cláusula-regra-caso; avaliação JEV/Azure, testes de invariantes, usuários, documentação de gas e economia; considerar atestação/pausa se o valor e o escopo difícil justificarem. P2: geração de políticas por modelos, múltiplos produtos, funcionalidades que não fortaleçam a cena central. Descartar multichain, orquestrador próprio e outras dependências ornamentais. A decisão final é do agente, com base em risco e prazo.

## Red team

- Time com UX simples e pitch impecável pode ganhar em apresentação/relevância: usar história em português, entrada pronta e teste com pessoas.
- Especialista blockchain pode provar segurança melhor: invariantes, testes de combinação e concorrência, testes de transferência delegada, não confundir contagem de testes com segurança comprovada.
- Especialista financeiro pode explicar economia do mercado melhor: cobrir cotação, spread, deságio e penalidade conforme enunciado, justificar incentivos sem prometer liquidez.
- Equipe com proposta específica pode ter criatividade mais clara: um diferencial integrado e comparável, não catálogo de IA.
- Nosso maior risco é scope creep: nove agentes não multiplicam produtividade por nove; caminhos compartilhados, licenças, testnet e integração continuam críticos.

## Critérios de pronto para disputar pontuação alta

- Todos os requisitos oficiais e detalhes do enunciado avaliados (registrar divergência de fonte); contrato, mercado e transferências verificáveis na testnet.
- Teste de revogação entre proposta e aceite, saldos e estado consistentes; preço aberto e histórico.
- Regressão de duas versões com snapshot e casos, revisão e execução; não vender mecanismo trivial como IA.
- Dataset rotulado, evals reais, limitações e ausência de autoridade do modelo; modo degradado sem quebra do P0.
- Teste com usuários e links públicos, pitch de até 3 min, código/documentação/licenças/declaração de IA, selo e bônus elegível.

A recomendação anterior foi manter D09 e evoluir para **LapLlace — Policy Assurance Infrastructure**. A recomendação de revisão é preservar o problema e avaliar criticamente a proposta, incluir o fluxo econômico do enunciado completo e explorar alternativas baseadas em precedentes antes de escolher. Nenhuma nota ou decisão técnica é irrevogável.
