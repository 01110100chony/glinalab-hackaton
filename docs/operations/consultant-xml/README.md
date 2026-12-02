# Consultor · XML auditável v1

O LapLlace registra cada resposta final, proposta, confirmação de revisão e comparação como um instantâneo verificável. Em **Início** ou **Políticas**, abra **Ver registro auditável** para conferir os parâmetros, a referência e a proveniência. **Exportar XML** baixa o mesmo instantâneo. A importação aceita somente os dois documentos LapLlace v1 abaixo.

| Raiz | Conteúdo | Uso |
| --- | --- | --- |
| `LapLlaceAuditRecord` | Evento auditável, com digest obrigatório. | Conferir a integridade, ler a decisão e, havendo alterações estruturadas, derivar uma nova candidata. |
| `LapLlacePolicyRequest` | Objetivo sintético, com referência, contexto e parâmetros opcionais. O digest é opcional. | Inspecionar uma solicitação e acionar explicitamente a interpretação. |

O namespace é `urn:lapllace:consultant:1`. Cada raiz declara `schemaVersion="1"` e contém `Payload`. `Integrity` contém exatamente `algorithm` = `JCS-SHA-256` e `digest` em 64 caracteres hexadecimais minúsculos. A validação usa uma gramática XML restrita seguida pelo [JSON Schema versionado](../../../packages/contracts-api/schemas/consultant-xml.schema.json) do objeto decodificado e pelas regras de domínio. O formato é específico do LapLlace. [Tipos e unidades](../../../packages/contracts-api/src/consultant-record.ts) · [Parser e serializador](../../../packages/contracts-api/src/consultant-xml.ts)

## Conferir um arquivo

1. Abra **Importar XML**. Cole o texto, selecione um arquivo ou use **Carregar exemplo**.
2. Confira a estrutura, o digest quando declarado e o resumo. Esta etapa é determinística e roda no navegador.
3. Selecione **Interpretar e propor regra**. Apenas essa ação chama os provedores. O estudo mostra o caminho no XML, o parâmetro interpretado e os valores vigente e proposto.
4. Revise a candidata. Editar os parâmetros invalida a revisão para o comparativo. Aplique a **Simulação local** quando o comparativo com MarketLens não estiver disponível ou a sessão não tiver um livro compatível.
5. Exporte a proposta, revisão ou comparação. Cada arquivo vincula sua revisão exata ao evento anterior da candidata. Uma nova análise derivada tem outro identificador e registra o digest do arquivo de origem.

O exemplo define o teto de EURf em `1000 bps` = **10% da oferta por grupo**. A confirmação revisa a candidata na sessão anônima. A execução permanece `not-executed`. Para um registro importado, a interface exibe revisão e execução declaradas como histórico. A inferência seguinte usa a referência atual. A revisão do documento importado não é reaplicada.

## Reproduzir a verificação

```powershell
node scripts/verify-consultant-xml.mjs docs/operations/consultant-xml/record-v1.xml
node scripts/verify-consultant-xml.mjs docs/operations/consultant-xml/request-v1.xml
node scripts/verify-consultant-xml.mjs docs/operations/consultant-xml/invalid-version.xml
node --test tests/unit/consultant-xml.test.ts
```

O terceiro comando deve falhar. O [registro de exemplo](record-v1.xml) é uma fixture. O [payload canônico em bytes UTF-8](record-v1.jcs.json) e o [vetor SHA-256](record-v1.sha256) conferem sem IA. A [solicitação válida](request-v1.xml) tem referência em branco por design e a [versão inválida](invalid-version.xml) demonstra a rejeição antes da inferência.

O mapeamento transforma elementos com nomes únicos em propriedades. Um elemento escalar vira uma string, mantendo espaços do conteúdo. Listas usam `list="true"` e filhos `item`, em ordem. Indentação entre filhos é descartada. O verificador aplica JCS conforme RFC 8785 ao **objeto inteiro de Payload** e calcula SHA-256 da sua representação UTF-8. Identidade, revisão, modelos, fontes, referência, alegações de execução e conteúdo estão cobertos. Raiz e namespace são verificados em separado. `Integrity` fica fora do payload para evitar autorreferência. A ordenação de campos no XML ou formatação entre campos pode mudar o hash de arquivo e manter o digest semântico. O verificador informa ambos. [RFC 8785](https://www.rfc-editor.org/rfc/rfc8785)

Estrutura válida, integridade, origem, regra no domínio, revisão e execução são verificações distintas. Alguém capaz de alterar o XML pode recalcular o digest. A v1 não assina registros nem autentica autoria. A revisão registra a ação na sessão anônima e a configuração correspondente. A avaliação Decision 1.1 é automatizada. Revisões em Playwright e no ensaio técnico ficam rotuladas na evidência e não contam para Q21.

## Limites e retenção

- Até 256 KiB UTF-8, 16 níveis e 2.000 elementos. O parser rejeita DTD, instruções de processamento, namespaces adicionados, atributos fora do esquema, elementos desconhecidos, campos duplicados e versões não suportadas. Referências externas são declarativas, sem acesso a arquivos ou rede durante a leitura. [Modelo de parser](../../../packages/contracts-api/src/consultant-xml.ts) · [OWASP XML](https://cheatsheetseries.owasp.org/cheatsheets/XML_External_Entity_Prevention_Cheat_Sheet.html)
- A interpretação limita objetivo, parâmetros e contexto combinados a 2.000 bytes UTF-8. Recusas indicam o limite e preservam a inspeção local. Valores de concentração usam basis points, carência usa segundos e jurisdição usa uma direção por par A/B/C. O servidor valida as declarações, a referência atual e a saída do modelo. A API compartilha a cota existente de análise de política. [HTTP](../../../packages/server/src/market/policy-intent-http.ts)
- Os últimos 32 eventos são mantidos na sessão da aba por até 24h, aplicadas na abertura e na próxima gravação. Trocar idioma, aba do produto ou recarregar a página mantém os eventos que a sessão do navegador ainda guarda. Exporte para arquivar fora do navegador. Se o armazenamento da sessão estiver indisponível, os registros ficam na memória até sair da página.
- O pedido e o contexto conversacional livre são representados por digest. O registro usa a resposta entregue com redação de padrões sensíveis, parâmetros estruturados e referências utilizadas. O servidor guarda os estudos sanitizados no armazenamento já existente. A conversa inteira e o XML importado ficam fora desse histórico de servidor. O documento não concede acesso a sessões, signers ou operações.
