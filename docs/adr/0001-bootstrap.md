# ADR 0001 · Base, rede e precedência das interfaces

S00/S01 reproduzem o monorepo escolhido em [04](../../LapLlace_Execucao_v2/04_ARQUITETURA_E_ESPECIFICACAO.md) e [05](../../LapLlace_Execucao_v2/05_PLANO_EXECUCAO_MULTIAGENTE.md). Node 24.14.1 usa SQLite nativo para a persistência do servidor. O host de demonstração precisa de volume persistente. Foundry 1.10.1 usa solc 0.8.39 com alvo EVM Cancun para limitar as instruções exigidas pelo bytecode.

A rede escolhida é Ethereum Sepolia, chain ID 11155111. O smoke público de S00 é leitura RPC. S02 exige faucet, deploy mínimo e manifesto observado. A fonte da escolha é a [documentação de redes Ethereum](https://ethereum.org/developers/docs/networks/).

O mapa resumido da seção 9 de 04 chama o campo de ativação HTTP de `expectedBaseRef`. A especificação especializada de [interfaces v1](../../LapLlace_Execucao_v2/execucao/INTERFACES.md) usa `expectedActive` na ativação e `expectedBase` em proposta/revisão. Aplicar esta distinção no v1. Cada referência compara hash e epoch. A proposta original e os dois textos continuam disponíveis para rastreabilidade.

Para U10/B10, a sessão de transferência usa o discriminante `transfer`. O gateway resolve `approved`, `not-approved`, `blocked-jurisdiction` e `concentration-target` dentro do lease. O ambiente sintético define carteiras, grupos, estado e política. Nenhum papel público inclui administração. Os nomes são contratos de apresentação e roteamento; a avaliação material permanece no Solidity.

O schema de política e as fixtures v1 de execução têm paridade com o pacote original conferida automaticamente. A API de assistência segue [CONTRATOS_APIS.md](../../LapLlace_Execucao_v2/execucao/providers/CONTRATOS_APIS.md). O holdout original é rastreado desde o commit que importou o pacote. A5 deve verificar a independência e, se a cegueira não puder ser sustentada, reservar novo holdout fora dos checkouts de ajuste antes do freeze.
