# LapLlace · Prévia 07/12

- [Aplicação Railway](https://glinalab-hackaton-production.up.railway.app/) · [Mercado](https://glinalab-hackaton-production.up.railway.app/mercado) · [Central de evidências](https://glinalab-hackaton-production.up.railway.app/?view=evidence)
- Release Linux `b76deb21561ebaa1747786be2d7bc9ca6dc58c6d`, SHA-256 do tar `2a8229cf2d528fcb996dc360cd0827d8e27173ad4e114784bf8dc3b07749c8bb`. O deploy Railway `032f7412-5bbe-4341-ad3a-74209407bb78` apresentou os hashes do servidor e do build ID do tar verificado. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46836266868) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46836267951)
- O diário consolidado contém 300 recibos de sucesso com hashes distintos, nonces 29 a 328, ligados ao manifesto SHA-256 `af33e53ec671cf69a49a3fe73d9e105e9029fa9ddb3883301eadf1186290bbcf`. Foram `62.390.992.497.524.912` wei em taxas e `42.205.602.000.000.000` wei em créditos de uso, somando `104.596.594.497.524.912` wei Sepolia. [Primeira transação](https://sepolia.etherscan.io/tx/0x365587c91515a70f7cda3d48a35c4396215bc30ae24655230896ba8459d9fe10) · [Última transação](https://sepolia.etherscan.io/tx/0x666299a26e58ca6126a1a0bd3a31ccc21a017fc6143191e562914979561eeff1)
- Um Chromium sem sessão abriu a home, o Mercado e a central de evidências e confirmou link para recibo Sepolia. A navegação não reservou vagas.
- O lote prevê três instâncias públicas, duas reservadas à banca e uma de contingência em cada modalidade. A janela termina em 07/12/2026 às 23h59 BRT. As chaves da contingência ficam no cofre local. [Orçamento e escopo](../operations/preview-07-12.json)

## Publicação final e verificação

- O corte A4 final e o Copiloto estão publicados no candidato Linux `b12e908f64197bc7d0e8deee10e109131ac74316`. SHA-256 do tar `a8e384170628de0b69607f7876cc07f873eeed4681e46d9ecac041637f989697`. [Bootstrap](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46922935300) · [Q10](https://github.com/01110100chony/glinalab-hackaton/actions/runs/46922943011)
- O pool-readiness verificou as 12 instâncias dos três perfis no bloco Sepolia 12.256.112. O redeploy de ativação confirmou G1 e G2 em modo real e releu o marcador SQLite no mesmo volume.
- Um navegador com uma sessão pública G2 e a credencial de avaliador recebeu HTTP 200 do Copiloto. A geração produziu um rascunho para revisão, e o assessor respondeu com estado `assessed`.
- O teste público reservou uma instância G1 e um mercado G2. Permanecem duas instâncias públicas por modalidade, além das duas da banca e uma de contingência por modalidade. A consulta da sessão G1 e a leitura do livro G2 no Railway ficaram indisponíveis durante o teste. O leitor do livro respondeu com o mesmo manifesto em dois RPCs fora do Railway. As jornadas on-chain da configuração pública seguem sem confirmação.

## Submissão

Use a URL Railway como demonstração e o [repositório](https://github.com/01110100chony/glinalab-hackaton) como código-fonte. A [documentação da demonstração](../demo/README.md) reúne o roteiro e as capturas. A evidência do piloto descreve o caminho de mercado e a liquidação em Sepolia. [Piloto Sepolia](market-sepolia.md)
