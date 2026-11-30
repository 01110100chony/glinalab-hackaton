# ADR 0002 · Coordenação de cinco sessões

Aceita em 30/11/2026. Aplica-se à operação posterior ao bootstrap S00/S01.

A topologia de nove papéis lógicos do pacote v2 foi substituída por cinco sessões. A1 coordena no Orca e A2, A3 e A5 são os únicos workers Codex elegíveis. A2 absorve os antigos papéis de token e mercado (A6/A7), A3 absorve IA (A8), A5 absorve revisão independente (A9). A4 executa frontend e produto no aplicativo oficial Antigravity, sob operação manual do proprietário. A1 revisa seus commits. Essa sessão permanece externa ao runtime do Orca.

Cada especialista trabalha em worktree exclusiva a partir de um SHA compartilhado. A1 integra em `main`. IDs, dependências técnicas, gates, critérios, invariantes e requisitos do D09 continuam no [backlog](../../STATUS.md) e nas especificações do pacote. [Ownership](../operations/OWNERSHIP.md) resolve alocação de arquivos. [Operação](../operations/ORCHESTRATION.md) resolve vinculação, conclusão e revisão.

B10 pode preparar o lease offline com S01. O aceite integral continua condicionado a S02. C10 e U10 também podem avançar enquanto A5 trata G0. A5 recebe faucet, deploy e host em S02, e CI hospedada e inventário LGPL em Q10.

O holdout original está no histórico Git compartilhado e foi retirado da avaliação cega. O plano de [substituição e custódia](../../evals/README.md) exige um corpus novo sob A5 e uma fronteira de acesso verificada antes de AI12. Worktrees, arquivos ignorados e contas de modelo no mesmo usuário Windows compartilham a superfície de acesso a arquivos.
