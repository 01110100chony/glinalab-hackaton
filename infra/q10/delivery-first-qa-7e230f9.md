# Delivery First · QA independente

Base de testes `7e230f91c0aae1b54e580891140d13d3586b2754`. O Chromium exercitou o tar Linux do SHA `10816abf3c64fc2ebca1d01798b65ed4c6e72d78`, SHA-256 `7418ded6f843964cff4f9e1cdb27e61472db40e2761e0b7afd04f4f768229545`, extraído em scratch e servido em loopback com Node e SQLite descartável no Windows. O aceite Q10 desse tar permanece o já registrado. [Revisão do tar](release-review-10816ab.md)

| Ambiente | Resultado observado | Limite da prova |
|---|---|---|
| Chromium local, HTTP do próprio tar | Dois contextos independentes. O marcador local de A persistiu após refresh e ficou ausente em B. Ambos abriram a consulta pública sem referência configurada, mostraram indisponibilidade e conservaram a evidência acessível. Zero pedidos de admissão e zero cookies do LapLlace. | Prova de isolamento de armazenamento e exploração anônima. Carteiras e leases reais exigem configuração autorizada. |
| Chromium local, HTTP interceptado nos pontos de ação | A consulta pública permitida foi revalidada como negada por concentração na sessão fixture. A UI não ofereceu confirmação. Em resposta perdida, o refresh consultou a mesma chave e houve somente um POST. | A UI do tar é real. Resultados interceptados são fixtures e não constituem consulta ou recibo canônico. |
| Node/SQLite local na base de testes | 14/14 no conjunto com duas integrações Anvil, sete fixtures da matriz e cinco casos de isolamento e persistência. G1 e G2 disputaram a mesma carteira nos dois sentidos. Uma carteira em UNKNOWN sobreviveu a refresh/reabertura enquanto a outra progrediu. | Transporte injetado nos unitários. Anvil local usa dados e signers descartáveis. |
| Anvil loopback na base de testes | G1 usou chain ID 11155111 local, liquidou no bloco 24 com um envio e reconciliou em processo novo. G2 usou 31337, liquidou as três pernas no bloco 27 e minerou a reversão separada após revogação no bloco 38. A reversão teve zero logs e preservou saldos, allowances e livro. | Ambos são recibos reais da cadeia local. Nenhuma operação foi executada na Sepolia. |
| Foundry offline na base de testes | 9/9 rotas de transferência e 7/7 casos de atomicidade, incluindo rollback após as três pernas. | Teste de contrato, sem observação do navegador nessa camada. |

Chromium passou 4/4 casos na extração exata, sem build. Os logs e a configuração de ensaio ficam no scratch do despacho. Nenhuma verificação de Railway foi executada sem aviso de A1. Q11/Q12 reais aguardam confirmação de host, volume e janela autorizada.

## Admissão anônima e sequência de host

- No corte de A3, use dois perfis limpos. Landing, navegação, consulta e refresh devem dispensar cadastro e não reservar carteira. Registre separadamente requests de visita, admissão explícita, preflight e envio. A consulta pública indisponível deve continuar oferecendo a entrada de evidência.
- Depois de A1 confirmar o host e o mesmo artefato, verifique por leitura a página, assets, `/api/health`, acesso anônimo e ausência de cookie ou reserva na exploração. A1 opera a promoção e o restart. Vincule a observação de reabertura ao volume e à identidade do runtime que A1 confirmar.
- Com uma janela autorizada, complete a [matriz de aceite](../q10-matriz-i10-i20.md). Observe duas leases, 404 recíprocos de ação privada, exclusão de G1/G2, negativa consultiva e zero envios, além do mesmo intento no recovery. Recibo separado e estado pré/pós sustentam a reversão e as três pernas. Preserve desfecho e custos por recibo. [Runbook do host](../../docs/operations/RAILWAY.md)

## Q21 · Roteiro e ficha de coleta local

A1 coordena 3–5 voluntários e a janela. Antes de iniciar, explique que a operação local usa dados fictícios e obtenha consentimento para anotações sanitizadas. Sem consentimento, não abra ficha. Use aliases P01–P05. Anote se a origem de cada tarefa foi fixture ou Anvil. O observador abre a ficha vazia para cada sessão autorizada. Nenhuma sessão ocorreu até aqui.

1. Entre na experiência e localize a consulta. Explique quando começaria uma transação.
2. Leia a negativa e diga, com suas palavras, o motivo e o próximo passo.
3. Identifique o total do comprador, o líquido do vendedor e os custos. Distinga oferta, proposta e aceite e encontre o histórico.
4. Diante de uma resposta perdida, diga o que faria e encontre a ação existente. O observador mede separadamente se houve novo envio.

| Campo | A preencher pelo observador |
|---|---|
| Identificação da sessão | Alias, consentimento, versão do roteiro, SHA do candidato, hash do tar, ambiente e origem |
| Medida por tarefa | Ordem, identificador da tarefa, duração desde o fim da leitura, resultado sem ajuda/com ajuda/falhou, ajuda solicitada |
| Observação | Tela ou etapa de hesitação, erro, explicação do participante em nota curta consentida |
| Referência técnica | ID de evidência independente e indicador de envio/reemissão, ou `não observado` |

Interrompa a cronometragem na conclusão ou desistência. Separe evidência técnica de relato do participante. Preserve somente a ficha sanitizada e revise as tarefas que precisarem de reteste. [Roteiro existente](release-review-10816ab.md#roteiro-humano-preso-a-este-artefato) · [Q21/V17](../../LapLlace_Execucao_v2/06_VALIDACAO_E_PONTUACAO.md#5-teste-com-35-pessoas)

## Checklist de release

Conferi o edital recebido e a matriz V16/V17. O item 9.2-A exige repositório e links públicos, demo sem conta, login ou instalação, e vídeo ou slides acessíveis. Os itens 9.4–9.6 e 13.5 exigem evidência das licenças permissivas, declaração de terceiros e regularidade do material. Q10 cobre o tar aceito. A conferência anônima dos links finais, as declarações e o selo oficial continuam com A1 e o proprietário. O prazo oficial é 04/12/2026 às 23h59 BRT. O índice F10 na base ainda referencia a falha Q10 histórica em V16. Use o run aceito na atualização do índice, preservando o histórico. [Edital, 9.2-A e 9.3–9.6](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026_texto_extraido.txt#L188) · [Edital, 13.5](../../LapLlace_Execucao_v2/fontes/handoff/01_fontes_originais/Edital_Hacklab_Glina_2026_texto_extraido.txt#L323) · [Índice F10](../../docs/evidence/d09-delivery-evidence.md)
