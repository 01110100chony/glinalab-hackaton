# 04 · Onboarding em 5 minutos

Materiais de apoio: roteiros, testes e referências sugeridos. As entregas exigidas continuam na aba Enunciado. Ferramentas são opcionais; use dados sintéticos, respeite as licenças das fontes e registre as versões consultadas.

Tornar o cadastro rápido, recuperável e transparente sobre o que foi conferido e o que depende de análise humana.

## Por onde começar

- Mapeie as decisões antes de desenhar as telas: quem solicita, por que o dado é necessário, qual validação existe e qual próximo estado. Ajuste o fluxo ao limite de telas e tempo do enunciado.

- Separe validação de campo, qualidade do arquivo e verificação de identidade. Formato de e-mail válido não prova titularidade; documento recebido não significa cadastro aprovado.

- Prototipe a jornada normal e as exceções desde o início. Dê uma instrução concreta para corrigir erro, preserve o que já foi preenchido e permita revisar antes de enviar.

- Se usar extração automática ou agente, apresente campo extraído, evidência e incerteza. Uma sugestão de risco deve encaminhar a revisão humana, sem fingir uma análise regulatória real.

## Dados e materiais para preparar

- Crie três perfis TESTE: completo, documento ilegível e divergência entre ficha e comprovante. Use arquivos sintéticos, marcados FICTÍCIO, e respostas simuladas do verificador.

- Prepare uma matriz de documentos com finalidade, obrigatoriedade no cenário, prazo fictício de validade, motivo de recusa e mensagem de reenvio.

- Defina estados como rascunho, enviado, em análise, pendência e concluído. No nível de cofre, registre versão do arquivo, classificação, campos extraídos e acesso por papel.

- Escreva quais dados ficam na demonstração, quem pode acessá-los e como são apagados. Para testes públicos, use somente os perfis inventados; voluntários testam a experiência sem fornecer documentos próprios.

## Uma pendência que a pessoa consegue resolver

Perfil TESTE-002 envia uma imagem cortada. A interface mostra “Não conseguimos ler o endereço. Envie novamente o comprovante completo”, mantém os outros campos e indica a etapa pendente. O analista vê o motivo e a nova versão, sem perder o histórico da primeira tentativa.

## Como testar

- Cronometre início, preenchimento, envio e conclusão percebida. Separe tempo ativo do usuário de espera simulada por análise.

- Teste voltar, recarregar, reenviar arquivo e interromper a conexão. Verifique se o estado exibido corresponde ao estado salvo.

- Teste tamanho/tipo de arquivo, campos obrigatórios e instruções por teclado. Uma mensagem precisa indicar o campo e a correção.

- Tente consultar documentos de outro perfil pela API no ambiente de teste. A proteção deve existir no servidor, além da interface.

## Referências comentadas

- [W3C WAI · Formulários acessíveis](https://www.w3.org/WAI/tutorials/forms/) — Inglês. Consulte rótulos, instruções e mensagens de validação. Aplique ao fluxo no celular e verifique se ele pode ser concluído usando apenas o teclado.

- [GOV.UK · Revisar respostas](https://design-system.service.gov.uk/patterns/check-answers/) — Inglês. Use o padrão de revisão final para dar confiança no envio e permitir correções sem preencher tudo novamente.

- [ANPD · Guia de segurança da informação](https://www.gov.br/anpd/pt-br/centrais-de-conteudo/materiais-educativos-e-publicacoes/processo-guia-orientativo-sobre-seguranca-da-informacao-para-agentes-de-tratamento-de-pequeno-porte.pdf) — Português · PDF. Leia as medidas de controle de acesso e proteção de dados. Use para planejar o cofre e a demonstração; o guia não certifica conformidade do protótipo.

- [OWASP · Autorização](https://cheatsheetseries.owasp.org/cheatsheets/Authorization_Cheat_Sheet.html) — Inglês. Estude a verificação de permissões a cada operação. Transforme sua matriz de papéis em testes de acesso permitido e negado no servidor.

## Termos para aprofundar

- onboarding progressivo KYC experiência do usuário

- recuperação de erros formulários acessíveis

- minimização de dados cofre de documentos


Pesquisa e revisão: 28/10/2026. Referências externas podem mudar.
