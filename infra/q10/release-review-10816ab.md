# Q10 · Revisão independente do tar e preparação de Q11, Q12 e Q21

**Parecer Q10.** O par vinculado a `10816abf3c64fc2ebca1d01798b65ed4c6e72d78` reproduziu o aceite físico nas verificações dirigidas abaixo. O job Linux concluiu com `eligible=true` e as onze fases aprovadas. A1 decide a promoção. [Run 46699705749](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46699705749) · [Artefato 15515811004](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46699705749/artifacts/15515811004)

| Identificador | Valor |
|---|---|
| Artefato | `q10-runtime-10816abf3c64fc2ebca1d01798b65ed4c6e72d78` |
| SHA-256 de `runtime.tar` | `7418ded6f843964cff4f9e1cdb27e61472db40e2761e0b7afd04f4f768229545` |
| SHA-256 de `release-report.json` | `ea107a420270dbafa64282c07e180302debd929b68b85af967e0d154db46e9aa` |
| SHA-256 do inventário físico | `1a7d701b2f4905f20c70641d710bcbd26456cfd6c72bcc43be52f4dd1ad27543` |
| SHA-256 do lockfile relido de Git | `07e81569d03fa562bc2131df2d36e0330fbbc1170c3a939c4b6f01e769be3354` |

A cópia local indicada no despacho estava ausente. A revisão baixou, em scratch, somente o artefato já publicado pelo run e verificou o hash esperado antes de extrair uma cópia separada. O par publicado contém dois arquivos regulares. O tar contém 1.404 arquivos regulares e 307 diretórios, sem links simbólicos.

| Risco | Verificação independente | Resultado |
|---|---|---|
| SHA, pacote e elegibilidade | Cruzei `headSha` do run, SHA do candidato, SHA-256 do tar e hash do lockfile a partir do objeto Git. Reexecutei `verify_promotion_pair` do commit exato. | Passou. `nextServerConditions.findings=[]`. |
| Código e notices | Li os membros do tar e comparei SHA-256 do manifesto pai, dos quatro JS e dos 26 avisos físicos com o registro integrado e o relatório. | Passou. Exatamente quatro JS. Os 20 avisos de `next-server`, incluindo React Loadable, e os seis já auditados conferem. |
| Externos | Conferi no tar os bytes dos 23 destinos e os manifests e avisos de seis donos. Rodei `inspect-next-server.mjs --runtime-evidence` na extração descartável e comparei o resultado inteiro com o do runner. | Passou. As quatro exceções `import(e)` e o `require('critters')` opcional de Pages são os únicos destinos não resolvidos reportados. |
| Configuração e inventário | Li o `nextConfig` de `apps/web/server.js` no tar e recalculei o hash do inventário. Examinei nomes de fontes, executáveis nativos e WASM. | Passou. `customCacheHandlers=false` e `optimizeCss=false`. O relatório registra 61 pacotes, 98 avisos, zero fontes e nativos, `clientBoundaryReviewed=true` e zero achados físicos. |

O verificador de condições do `next-server` também passou no par exato. O smoke e o cgroup são evidência do run Linux. Health, página e asset retornaram 200, a lease sintética retornou 201, e o segundo pedido após o reinício sobre o mesmo SQLite descartável retornou o `503 SNAPSHOT_UNAVAILABLE` esperado. O pico foi de 91.525.120 bytes sob o limite de 536.870.912, com zero OOM. A confirmação da persistência e saúde no serviço que receber este SHA segue a validação do host. [Job Linux](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46699705749/job/142829494889) · [Runbook do host](../../docs/operations/RAILWAY.md#validação-do-host)

Para repetir em caminhos de scratch separados, use os scripts de `10816ab`, o Next 16.4.6 auditado com seus mapas e uma extração previamente validada. O primeiro comando confere o par de promoção. O segundo confere sua prova de configuração e notices. O terceiro recalcula a resolução a partir dos módulos físicos.

```sh
PYTHONPATH="$control/infra/q10" python -B -c 'import sys; from pathlib import Path; from prerelease import verify_promotion_pair; verify_promotion_pair(sys.argv[1], Path(sys.argv[2]))' "$candidate" "$artifact"
node "$control/infra/q10/next-server-final-conditions.mjs" "$candidate" "$artifact/runtime.tar" "$artifact/release-report.json"
node "$control/infra/q10/inspect-next-server.mjs" --runtime-evidence "$audited_next" "$extraction/runtime"
```

## Roteiro humano preso a este artefato

Use os casos e o formato da [matriz independente](../q10-matriz-i10-i20.md#roteiro-independente-no-sha-consolidado). No cabeçalho de cada coleta, registre SHA completo, hash do tar, run, origem, versão do roteiro e URL ou alias do ambiente efetivamente observado. Para ensaio local, anote `fixture` ou `anvil` e a origem separada de qualquer captura UI. Para o aceite real, A1 confirma que o host serve este tar, que o volume privado permanece preparado e que os bindings G1/G2 e o acesso Sepolia 11155111 foram autorizados. Compare blocos e recibos canônicos só nas operações aprovadas por A1. [Validação local e real](../../docs/operations/RAILWAY.md#validação-do-host) · [Operador I20](../s02/market-i20.md)

| ID | Preparação e ponto de observação | Dependência para o aceite |
|---|---|---|
| Q11 | Abra A/B em contextos independentes e confira aliases, carteiras e instâncias distintas. Registre 404 nos dois sentidos para consultas privadas. Exercite exclusão de carteira compartilhada entre catálogos, refresh durante RPC lento e perda de resposta. Preserve o mesmo intento, nonce e hash quando observados, e confira uma única submissão no diário. | Host isolado e SQLite no volume correto. Cenário controlado para demora e restart. Ação real e diário dependem da janela autorizada. |
| Q12 | Vincule `I10-allowed`, `I10-denied`, `I20-settled` e `I20-revoked` ao mesmo SHA. Para cada negativa, recolha `eth_call` e zero envios pela UI. A evidência separada de revert exige autorização, recibo e estado canônico antes e depois. Compare epochs, supply, saldos/allowances, oferta/proposta e as três pernas quando houver tesouraria. Um segundo aceite autorizado deve deixar a liquidação única. | Sepolia e papéis G1/G2 aprovados, mesmas alturas e recibos nos dois contextos. Em I20, preserve a exclusão do buyer compartilhado e a provisão de restauração no cenário de revogação. |
| Q21 | Prepare 3–5 participantes consentidos, aliases P01–P05. Use as tarefas de entrada, motivo da negativa, preço bruto/líquido, negociação e recuperação. Cronometre do fim da leitura até conclusão ou desistência. Anote tarefa, ordem, ajuda, erro, tempo e comentário consentido. Registre interpretação de UNKNOWN separadamente da prova técnica de idempotência. | O ensaio de compreensão pode usar fixtures locais rotuladas. Sessões reais no candidato exigem host revisado, janela, participantes e, para transações de aceite, os mesmos pré-requisitos Q11/Q12. |

O verificador da matriz passou **7/7 fixtures** com `node --test --test-isolation=none tests/unit/q12-acceptance-matrix.test.ts`. A evidência existente de Q11 usa SQLite sintético e transporte injetado. Nenhum navegador, participante ou transação Sepolia foi observado nesta revisão. Q11/Q12 seguem pendentes de execução real, e Q21 está preparado para coleta. [Matriz, testes e coleta](../q10-matriz-i10-i20.md) · [Plano Q21/V17](../../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md#5-teste-com-35-pessoas)
