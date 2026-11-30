# LapLlace — pacote de pesquisa e refinamento competitivo

**Hacklab Glina 2026 / Desafio 09.** Handoff para um agente independente. Preparado em 29/11/2026. Objetivo: maximizar a competitividade objetiva pelo Top 1, com inovação útil à Glina, entrega verificável e liberdade de reformular a tese. Não há código, resultados de teste ou credenciais neste pacote.

## Comece aqui

Leia `PROMPT_MESTRE.md` (prompt integral para o próximo agente), o PDF oficial, o enunciado D09 extraído e o guia. Depois leia `03_proposta/01_proposta_atual_refinada.md` e a matriz de lacunas. As Pages registram as decisões anteriores; não use os planos antigos como obrigações imutáveis. A recuperação do enunciado ampliado revelou que o mercado de moedas tokenizadas fictícias requer atenção a oferta, proposta de compra, aceite, histórico, cotação, spread, penalidade e incentivo econômico. O plano anterior simplificava esse fluxo. Corrigir a lacuna antes de investir em funcionalidades avançadas.

## Estrutura do pacote

| Caminho | Conteúdo | Status |
|---|---|---|
| PROMPT_MESTRE.md | Instruções para agente pesquisar, revisar, redesenhar e entregar documentos de execução | Novo; prevalece sobre prompts históricos |
| 01_fontes_originais/ | Edital PDF revisado, texto auxiliar extraído, screenshot da banca, guia D09 original, enunciado integral extraído de texto copiado da plataforma, texto de todos os desafios, logos | Originais preservados; extrações identificadas |
| 02_pages/ | Espaço e duas Pages de estratégia/plano, com links canônicos e espelhos offline de conteúdo | Consolidações fiéis dos pontos e decisões relevantes, não exportações nativas ou literais de todos os blocos/metadados |
| 03_proposta/ | Proposta atual refinada, auditoria de competitividade, matriz de requisitos/lacunas | Hipóteses e recomendações revisáveis; nenhuma implementação comprovada |
| 04_pesquisa/ | Contexto público da Glina, precedentes e referências, documentação e proposta de integração JEV/Azure | Pesquisa inicial; links primários, revalidar versões/disponibilidade |
| 05_historico/ | Análise do outro agente (Texto colado(2)), ZIP de anexos/prompt anterior e arquivos de contexto (demais guias, kits e screenshots, slide DDD) | Histórico, não instruções vigentes; duplicação intencional para preservar ZIP anterior e facilitar leitura |
| MANIFESTO_SHA256.txt | Inventário e checksums dos arquivos no pacote (exceto o próprio manifesto) | Integridade |

## Autoridade das fontes

1. Edital revisado em 27/11/2026, PDF original: prevalece sobre material divergente (19.7). O texto extraído é auxiliar para agentes; conferir PDF (p.10 D09, p.13 rubrica, pp.3–4 entrega, pp.5–6 IP, p.12 cronograma).
2. `Texto colado(1).txt` é cópia do participante de enunciados da plataforma. `D09_enunciado_integral_extraido.md` extrai a seção 9, sem reescrever. O `09-guia(1).md` é material de apoio. O nível difícil traz extensões; não tratar todo recurso como mínimo do edital nem ignorar o detalhamento relevante.
3. A imagem da banca confirma visualmente cinco critérios de 20 e bônus +10. Validação e Relevância exigem média mínima separada de 12; checklist eliminatório. O usuário informou check-in +10; preservar elegibilidade da equipe. Prazo oficial 04/12/2026 23h59 BRT; 18h é meta sugerida.
4. Pages, histórico e proposta são análises, hipóteses ou decisões anteriores. Notas 98/104 etc. são cenários subjetivos e não previsão real. O agente deve contestar decisões e buscar evidências.
5. Fontes externas e documentação são pontos de partida. Não inferir arquitetura ou necessidades internas da Glina. Verificar identidade, modelos, deployment, créditos, termos e licença. JEV é uma Decision API conforme usuário; documentação pública encontrada para Jev AI, com identidade da conta a confirmar. Modelos Azure Foundry incluem alternativas de decision models e geração estruturada. Nenhuma API foi chamada com credencial.

## Observações de completude

Os originais acessíveis foram recuperados da conversa e Library. Não foi localizado um kit específico D09 no ZIP anterior; o guia D09 e o enunciado integral estão incluídos. O ZIP histórico contém todos os anexos então agrupados; os demais kits/desafios são referência competitiva. Os links das Pages apontam às Pages reais; o ambiente permitiu ler seu conteúdo, mas não baixar exportação nativa, por isso foram produzidos espelhos offline consolidados e links para consulta da versão integral autorizada. Os espelhos preservam a estrutura, decisões, critérios, arquitetura, backlog e prompts, mas não cada frase/metadado. O PDF, logos, screenshot, guia e textos originais foram preservados. A pesquisa externa não conseguiu abrir a home da Glina e a plataforma do Hacklab na consulta; usou perfil público institucional, artigo da Glina, edital e enunciados fornecidos. Nenhum saldo ou capacidade de desenvolvimento foi verificado. Não enviar material confidencial ou credenciais para outro agente; usar somente acessos autorizados.

**Instrução para o agente:** ler o prompt mestre, auditar as fontes, pesquisar alternativas relevantes, escolher com liberdade a melhor proposta e entregar um plano verificável, executável e alinhado à Glina, sem prometer vitória.
