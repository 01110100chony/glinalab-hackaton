# Contrato HTTP para o ensaio de A4

Use o [contrato v1](../../../docs/interfaces-v1.md) para campos, códigos e estados. No modo Anvil, identifique o transporte local. No modo Sepolia, a disponibilização depende do manifesto, do runtime e da janela aprovados para aquela instância.

| Percurso | Configuração do operador | Evidência que o cliente observa |
| --- | --- | --- |
| G1 | `LAPLACE_G1_PUBLIC_REFERENCE` seleciona a instância de leitura no catálogo autenticado. Para emissão anônima, configure também perfil de admissão, origem, signers e instâncias elegíveis. | A consulta pública independe de lease. A admissão devolve `source: "real"` e cookie HttpOnly. Refaça preflight no lease. Grave `Idempotency-Key` junto ao payload para poder ler tentativa e recibo com `X-Lapllace-Action-Scope: transfer`. |
| G2 | Monte o perfil I20 e os signers dedicados. Com SQLite persistente e uma janela aprovada, emita `seller.json` e `buyer.json` pelo launcher privado e importe um arquivo por contexto Chromium. | O cookie `lapllace_market` vincula a sessão ao ator. Na leitura de tentativa e recibo use `X-Lapllace-Action-Scope: market`. Use IDs e `termsHash` observados no livro. |
| P11 | Monte o Lens autenticado e vinculado ao Market. Use a sessão G2 existente. | `POST /api/policy-impact` recebe apenas `candidateConfig` e os pares `offerId`/`proposalId`. Compare os dois resultados no mesmo snapshot e apresente a diferença material e o reconsentimento separadamente. |

Um GET da tentativa em `404` não reserva ação. Para oferecer retomada explícita, preserve a chave, o payload e o escopo da tentativa no cliente e envie `X-Lapllace-Intent: recover-action` no POST da mesma origem. Se a leitura indicar `SIGNED`, `BROADCAST` ou `UNKNOWN`, acompanhe o diário e o recibo pelo GET sem reenviar.

Na referência `1cbfa55`, `PublicTransfer` já persiste a chave e o payload, mas os dois GETs em `handleCheckReceipt` ainda omitem o cabeçalho de escopo. A4 pode ligar `transfer` aos dois GETs e oferecer a ação explícita de retomada para `CREATED` ou 404. O teste HTTP cobre a ambiguidade com os dois cookies e a leitura restrita ao diário indicado.

## Perfil privado I20 no standalone local

Com o launcher no artefato preparado, execute o mesmo harness com `LAPLACE_TEST_G2_PROFILE_NEXT=1` em um processo separado. O launcher verifica o perfil e emite os dois atores no volume do host. O percurso valida uma oferta de 30 EURf, uma proposta de 1.078.000 micros, os approvals exatos de EURf e USDf e o aceite sobre o `termsHash` minerado. A ordem e os nonces vêm do perfil, e a perda da resposta do aceite exige consulta e reconciliação após restart. Os limites e as carteiras da fixture servem ao Anvil. Para Sepolia use o [envelope de operação vigente](../../../docs/operations/SEPOLIA-G1-G2-AUTHORIZATION.md).

## Cenário misto P11 no standalone local

Com os dois paths do [harness](README.md#verificação-local-do-pacote) montados, use `LAPLACE_TEST_P11_MIXED=1 node --test tests/unit/b11-g1-host-anvil.test.ts`. O teste acrescenta as ofertas de 5 e 30 EURf em dois IDs distintos, preservando a fixture original nos outros modos. A candidata limita EURf a 1.000 bps. A oferta 1 continua elegível e a oferta 2 falha na perna EURf com máscara `64` e entrada máxima de `10000000` atoms. O resumo espera `affectedOfferIds: ["2"]` e `reconsentOfferIds: ["1", "2"]`.

Opcionalmente, indique um caminho novo em `LAPLACE_TEST_P11_EVIDENCE_PATH`. O harness grava o par requisição e resposta do P11 local, com o snapshot, sem incluir cookies ou arquivos de atores. A prova de ativação revisada e consentimento obsoleto permanece no cenário Forge de A2.
