# Matriz de requisitos, conflitos e lacunas prioritárias

Fonte primária: `../01_fontes_originais/Edital_Hacklab_Glina_2026.pdf`, versão revisada 27/11/2026, p. 10 D09, p. 13 avaliação; `D09_enunciado_integral_extraido.md` preserva texto fornecido da plataforma; `09-guia(1).md` é apoio datado 28/10/2026. Edital prevalece em divergência (19.7). Abaixo, "planejado" não significa implementado.

| Item | Fonte/nível | Plano anterior | Lacuna/decisão de revisão | Evidência |
|---|---|---|---|---|
| Contrato em rede de teste | Edital D09 | Solidity/EVM | Confirmar rede, deployment e interação pública | Endereço, link explorador, commit e transações |
| Ao menos 4 regras | Edital D09, enunciado, guia | Aprovação, carência, concentração, jurisdição | Especificar parâmetros, ordem, limites e combinações | Teste por regra e fronteira |
| Transferência direta | Edital D09 | Token restrito | Aplicar todas as rotas inclusive transferFrom | Sucesso e falha, unitários |
| Mercado secundário fictício | Edital D09 | Oferta de ativo a preço fixo, aceite integral | **Alta: enunciado detalhado exige mercado de moedas tokenizadas fictícias**; modelar FX, oferta de venda, proposta de compra, aceite, histórico; confirmar interpretação com mentoria | Fluxo navegável e transações |
| Regra econômica explicada | Edital D09 | Exemplo 100/98 com taxa 1%, penalidade zero | **Alta: enunciado menciona cotação de tela, spread da estrutura, penalidade antecipada, comparação vender/resgatar, incentivo e não esvaziamento de entrada primária.** Definir contas e cenário compatível com carência | Memória de cálculo, exemplo, simulação com hipóteses |
| Explicações em português e ação sugerida | Edital D09 | Mapeamento por código | Separar preflight e execução; não depender de IA para texto obrigatório; tratar múltiplas falhas | Casos e compreensão de leigos |
| Unitários por regra | Edital D09 | Foundry | Rodar testes reais, não só escrever | Comando, log, matriz |
| Revalidação no aceite | Guia e enunciado | Parte da correção, cena P1 | **P0 de correção**; cenário de revogação e mudança de política | Saldos/estado antes e depois, falha real |
| Histórico e operações em explorador | Enunciado detalhado | Recibo/evidência | Histórico de oferta/proposta; não alegar eventos persistentes de transação revertida | Status, hash e consulta diferenciados |
| Privacidade | Enunciado e guia | Perfis sintéticos | Não gravar dados pessoais reais; categorias de jurisdição sintéticas | Explicação e inventário |
| Configuração por gestor, atualização segura | Nível difícil do enunciado | Versionamento P1 | Escopo controlado e revisão; rastreabilidade | Ativação autorizada, teste de permissão |
| Fuzzing/invariantes e gas | Nível difícil do enunciado/guia | P1 | Priorizar sequência, concorrência, conservação e aceite único | Logs reproduzíveis e relatório de gas |
| Simulação econômica avançada | Nível difícil do enunciado | P2 | Avaliar subir em prioridade; diferenciação deve considerar o núcleo econômico | Casos e premissas, comparação de incentivos |
| Lastro/atestações/pausa de novas emissões | Nível difícil do enunciado/guia, não listado no Anexo I D09 | P2 | Avaliar valor e prazo; não declarar obrigatório no edital nem nível difícil completo se omitido; sem prova de custódia real | Atestação fictícia, expiração, cobertura, pausa |
| Demo pública sem instalação/login | Edital 9.2-A | Serviço de demonstração | Isolamento, dados/saldos de teste, segredo no servidor, rate limit, disponibilidade | Abrir anônimo e executar sem configurar |
| Repositório público, vídeo/slides, todos os campos e selo | Edital 9.2/9.2-A | Checklist | Publicar e verificar até resultado | Links e selo |
| Prazo | Edital 9.3, Anexo II | 04/12 23h59 BRT, meta 18h | Gates internos e primeiro selo para último desempate | Registro de envio |
| Bônus +10 | 8.3/Anexo III | Usuário informou check-in | Confirmar equipe definitiva e registro | Condição elegível, sem multiplicação por contas |
| Mínimo de 12 em V e R | Anexo III | Preservado | Sem atalhos; checklist anterior à pontuação | Critérios e provas |
| Declaração de IA, licenças | 9.2, 9.4, 9.5, 13.5 | CI e inventário | Validar licenças inclusive transitivas e termos dos modelos/ativos, evitar copyleft | Inventário, versões e declaração |
| Direitos e portfólio | 13.1–13.8, 17 | Risco identificado | Top 3 cede direitos patrimoniais; não premiados licença ampla; divulgação técnica pós-cessão exige autorização; pedir autorização e não incluir ativos anteriores sem esclarecer | Plano de autoria e contato oficial |
| Decision API | Hipótese estratégica, não requisito | Azure como candidato, JEV não identificado | **Atualização:** usuário confirmou JEV Decision API; documentação Jev e Microsoft-Decision encontrada; testar contratos distintos e comparar benefício | Spike, evals, fallback; nenhum modelo autoriza |

**Conclusão de auditoria:** o maior risco de relevância não estava no uso de IA, e sim na simplificação da negociação e da economia. O agente deve reconciliar edital + enunciado + guia, não inventar obrigatoriedades e não ignorar a especificidade. Todas as decisões P1/P2 e estimativas de nota precisam ser revistas após esse ajuste.
