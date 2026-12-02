# Ownership e worktrees

`STATUS.md` contém o estado, os IDs e as dependências. A coluna de papéis históricos do backlog foi substituída pela sessão responsável. As referências anteriores a A6/A7, A8 e A9 designam especialidades absorvidas por A2, A3 e A5, respectivamente.

| Sessão | Worktree e branch | Responsabilidade e paths |
|---|---|---|
| A1 · Codex/Orca | Worktree principal, `main` | `AGENTS.md`, `STATUS.md`, documentação de integração e ADRs, `packages/contracts-api/**`, `contracts/src/interfaces/**`, ABI gerada, fixtures canônicas, manifestos, lockfile e configuração raiz. Integração e gates. |
| A2 · Codex/Orca | `lapllace-a2`, `feat/blockchain-core` | `contracts/src/{registry,policy,token,market,lens}/**` e seus testes unitários, exceto os independentes reservados a A5. Economia e deltas de fixtures sob coordenação de A1. |
| A3 · Codex/Orca | `lapllace-a3`, `feat/backend-core` | `packages/{server,chain,decision}/**`, `apps/web/src/app/api/**`, testes de API/provider acordados, runner dev, `evals/dev*` e `docs/ai/**`. IA sem signer, ferramentas de ativação ou chaves. |
| A4 · Antigravity oficial | `lapllace-a4`, `feat/frontend-core` | Páginas, componentes, layout e estilo em `apps/web/src/**` fora da API, `docs/demo/**` e os casos explicitamente reservados a U10. Handoff manual ao proprietário. |
| A5 · Codex/Orca | `lapllace-a5`, `test/reliability-core` | `.github/**`, `infra/**`, `contracts/script/**`, `contracts/test/invariant/**`, `TransferRoutes*`, `Atomicity*`, E2E/acessibilidade independentes, scripts operacionais, evidências e inventário de licenças. Custódia do novo holdout em ambiente privado. |

O handoff restringe a faixa do ciclo. A4 tem os testes com prefixos `u10-` e `u11-` em `tests/e2e/` e `tests/a11y/`. A5 mantém os testes independentes nos demais arquivos. Em P11, A3 trabalha na API e A4 na interface. Para Q21 e E10, A1 atribui arquivos distintos antes do início. A5 revisa C12/C22/Q12 e conduz AI12 de modo independente da implementação de A2/A3. A1 revisa os entregáveis de A5 e pede revisão independente de alterações de A1 quando o gate exigir.

O dono decide correções compatíveis com v1 em seus paths. Envie alterações compartilhadas a A1 com delta, exemplo e consumidores afetados. A1 agrupa os deltas e integra os commits selecionados. Coordene colisões de arquivos com o outro dono e avance nos paths próprios com fixtures identificadas. Preserve commits e alterações locais das demais sessões.
