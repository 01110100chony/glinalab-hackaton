# LapLlace · Experiência Web de Transferência Permissionada

Esta documentação acompanha a interface do LapLlace (Desafio 09 · Hacklab Glina 2026) na worktree `lapllace-a4` (`feat/frontend-core`, sincronizada com `main` `5e8891f`).

## Escopo e integridade dos dados

- **Ativos fictícios:** `EURf` e `USDf` com 6 casas decimais (`10^-6` atoms), sem valor monetário ou lastro real.
- **Modo local de demonstração:** para abrir a bancada de fixtures localmente, defina `LAPLACE_TEST_FIXTURES=1` e execute `npm run dev` com o modo G1 offline. A configuração do Playwright habilita `LAPLACE_TEST_FIXTURES=1` no servidor isolado dos testes. A entrada normal abre em consulta pública e aguarda intenção explícita para reservar uma instância.
- **Proveniência honesta:** nenhum `txHash`, bloco de execução, `configHash` ou link de explorador é fabricado na simulação (`txHash: null`, `explorerUrl: null`).
- **Privacidade anônima:** nenhum cookie é criado no carregamento inicial; preferências visuais ficam em `localStorage` (`lapllace-theme`).

## Verificação local

```powershell
npm run lint
npm run typecheck
npm run build
npm run test:unit
npm run test:api
npm run test:e2e
npm run test:a11y
```
