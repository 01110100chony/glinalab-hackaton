# Verificação do pacote LapLlace — v2

**Data da revisão: 29/11/2026, referência de Brasília.**

## Escopo da verificação

Este registro trata dos documentos, interfaces propostas, dados sintéticos e exemplos numéricos deste pacote. Não é relatório de teste de uma aplicação. Nenhum contrato foi compilado ou implantado, nenhuma API autenticada foi chamada, e não houve teste com usuários, gravação de vídeo ou submissão ao evento.

## Resultado observado

| Conferência | Resultado |
|---|---|
| Entregáveis do Prompt Mestre | Oito documentos principais presentes, mais README de execução |
| Auditoria de requisitos | 60 IDs distintos nas matrizes do diagnóstico |
| Instruções de execução | AGENTS.md e nove prompts por responsabilidade presentes |
| Interfaces e apoio | INTERFACES.md, contrato dos provedores, protocolo de evals e script de conferência presentes |
| Markdown novo | 23 arquivos, incluindo este registro; blocos de código fechados |
| Referências locais | 17 links Markdown locais conferidos nos documentos novos; nenhum destino ausente. Não se reescreveram referências do material histórico |
| Dados estruturados | Cinco arquivos JSON parseados; dois arquivos JSONL com 60 linhas válidas |
| Divisão dos evals | 36 exemplos de desenvolvimento e 24 de holdout; seis categorias, com 6/4 exemplos por categoria |
| Identidade dos casos | 60 IDs distintos; rótulos de família sem interseção entre os splits |
| Estado dos evals | Todos marcados como sintéticos não validados, `needs_review`, `authoritative: false`, revisão humana exigida e `not_run` |
| Fontes preservadas | Os 39 arquivos do ZIP original correspondem byte a byte às cópias em `fontes/handoff/`; o Prompt Mestre separado acompanha o pacote |
| Coerência de interfaces | DecisionRequest/DecisionResult, hash+epoch de política, termos da proposta e unidades alinhados nos documentos vigentes |
| Roteiro | Texto falado com 330 palavras e storyboard planejado de 175 segundos; duração real ainda precisa ser ensaiada e medida |

A ausência de interseção entre rótulos de família não prova independência semântica ou ausência de contaminação. O protocolo exige revisão humana dos exemplos e isolamento operacional do holdout. A conferência dos links locais não equivale a garantir disponibilidade futura dos sites externos.

## Conferência numérica executada

Comando executado a partir da raiz do pacote:

```bash
python3 execucao/scripts/check_spec.py
```

Código de saída observado: **0**.

```text
ESCOPO: verificação de especificação e fixtures; NÃO são testes do produto.
OK políticas: 2 fixtures; EUR 2500→1500 bps; USD 2500; carência 604800 s; máscara 1632.
OK economia [favoravel]: comprador 32.340000; vendedor 31.693200; estrutura 0.646800 USDf.
OK economia [desfavoravel_desagio_6pct]: comprador 31.020000; vendedor 30.399600; estrutura 0.620400 USDf.
OK economia [apos_maturidade]: comprador 32.340000; vendedor 32.016600; estrutura 0.323400 USDf.
OK maturidade: proposta antiga expira em T; nova em T cobra 0 bps e tem expiração normal após T.
OK concentração: 150 + 30 = 180/1000 = 18%; passa 25% e falha 15%; igualdade de 15% permite.
CONCLUÍDO: somente consistência dos artefatos de planejamento. Contratos/APIs/deploy não foram testados.
```

O script usa inteiros Python e um validador restrito ao schema fornecido. Não verifica overflow da EVM, autorização de carteiras, comportamento de contratos, atomicidade real, disponibilidade de testnet ou compatibilidade entre versões de dependências. Esses riscos têm testes e gates próprios no plano de implementação.

## Integridade identificável

| Arquivo | SHA-256 |
|---|---|
| PDF original do edital | `a7935580c83de23fb77c4d67c6f5d4d0515cc404b6f0e86a4c659d74f908b7c8` |
| `execucao/evals/dev.jsonl` | `8c6222060bc8c3974ae9db5bded1d2aa1535c009257e0686db89a364a96f0ccc` |
| `execucao/evals/holdout.jsonl` | `0327ceec96a6054dca057f30e5a7dc76ba380da554938202e10d849af37cdf1e` |

`MANIFESTO_SHA256.txt` relaciona os arquivos do pacote, exceto o próprio manifesto. O arquivo ZIP foi conferido quanto à leitura integral e à correspondência dos conteúdos arquivados. Hashes permitem identificar alterações; não certificam a correção do projeto.

## O que permanece pendente

Implementar e testar o produto; gerar ABI a partir de contratos compilados; fixar e verificar dependências e licenças transitivas; comprovar testnet, deploy e demo anônima; confirmar os hosts e créditos das contas JEV/Azure; revisar os rótulos e executar evals; obter observações reais de usuários; gravar o pitch; conferir comunicados oficiais e requisitos de submissão.

Não há neste pacote: resultado de modelo, nota recebida da banca, probabilidade de vitória, ganho institucional medido, validação jurídica, auditoria de reservas ou autorização de publicação de portfólio após eventual cessão.

