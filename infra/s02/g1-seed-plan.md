# S02 · Plano offline de elegibilidade G1

O gerador materializa as 19 operações de elegibilidade do [ensaio G1](../../docs/evidence/s02-g1.md), na ordem de `s02-g1/local-plan.json` do despacho `ctx_51e9d3424cb4`. Use Node 24 e o viem fixado no lockfile. O comando lê a ABI de `contracts/out/EligibilityRegistry.sol/EligibilityRegistry.json`. Use a cópia Foundry já validada pelo A1. No ensaio, o SHA-256 de `JSON.stringify(artifact.abi)` foi `5f3e976adfc5f3df97df966fdaceecdac1e1bf183a6b9aa3d33ab5ecff3ecc9e`.

## Entradas públicas

- `chainId` como string, `"11155111"` para Sepolia ou `"31337"` para o exemplo sintético.
- Endereços do remetente de deploy, dos dois registries e dos papéis de administrador e proponente. O cenário permite um endereço exercer os dois papéis de controle. As oito carteiras ficam separadas desses endereços, do deployer e dos registries.
- Referência de cada criação com hash da transação, número decimal do bloco e hash do bloco. Confira os recibos canônicos a que essas referências correspondem.
- Seis IDs de grupo `bytes32` distintos e oito endereços de carteira distintos, conforme os papéis do exemplo. Informe os marcos de EURf e USDf por grupo e a validade comum dos cinco grupos configurados, em segundos Unix e strings decimais `uint64`. A reserva mantém validade, aprovação e jurisdição iniciais.
- Use somente esses dados públicos. Mantenha chaves, hashes ou referências de chaves, caminhos para segredos, assinaturas e dados privados fora do JSON. Preencha campos de hash de recibo e ID de grupo exclusivamente com os valores públicos correspondentes.

## Gerar e revisar

```powershell
node infra/s02/g1-seed-plan.mjs .\seed-input.json
node --test infra/s02/g1-seed-plan.test.mjs
```

O plano aponta todas as chamadas para `prerequisites.eligibilityRegistry.address` e o remetente administrativo é `prerequisites.eligibilityRegistry.administrator`. Cada passo inclui a ordem, o calldata e seu Keccak-256, as dependências diretas e o efeito esperado no recibo e nos getters. O `planKeccak256` cobre o JSON compacto de todos os outros campos, em UTF-8 e na ordem emitida. O processo faz apenas leitura de arquivos e codificação local. As referências de recibo registram a entrada da revisão e exigem validação do A1.

1. Confira cadeia, canonicidade, sucesso e endereço dos dois recibos, o runtime completo com imutáveis, os papéis declarados e a [política v1](../../fixtures/policy-v1.json) ativa com sua referência de hash e epoch. Confira também a validade e os marcos com essa política e a janela de demonstração. Para iniciar, verifique que os grupos e vínculos novos ainda estão vazios.
2. Revise as três fases, na ordem de seis registros, cinco configurações e oito vínculos. A1 confere as dependências diretas e transitivas. Antes de cada autorização independente, confira o recibo e efeito da operação anterior e reestime a chamada individual com remetente, nonce, estado e taxas reais e valor zero. Depois de cada recibo, compare o evento e o estado no bloco do recibo. Em retomada, reconcilie os passos anteriores pelos recibos e efeitos antes de retomar a sequência.
3. Após os oito vínculos confirmados, valide o estado final dos seis grupos, marcos, vínculos e política. Só então prepare a etapa de EURf e USDf, com os registries confirmados e as alocações abaixo. Cada moeda tem 1.000 unidades de supply fixa e seis decimais. EURf usa oito alocações e USDf usa seis. Reestime cada criação isoladamente e trate funding em separado. O Market aguarda preflight isolado com as dependências reais.

| Grupo | Carteira | EURf | USDf |
| --- | --- | ---: | ---: |
| Aprovado, jurisdição A | `sender` | 150 | 320 |
| Aprovado, jurisdição B | `approved` | 100 | 110 |
| Aprovado, jurisdição B | `approved-aux` | 50 | 0 |
| Sem aprovação, jurisdição A | `not-approved` | 40 | 65 |
| Aprovado, jurisdição C bloqueada | `blocked-jurisdiction` | 25 | 90 |
| Aprovado, jurisdição A | `concentration-target` | 180 | 140 |
| Aprovado, jurisdição A | `concentration-aux` | 50 | 0 |
| Reserva, estado inicial | `reserve` | 405 | 275 |

As duas carteiras aprovadas somam 150 EURf. As duas do alvo de concentração somam 230 EURf sob o teto de 250 EURf por grupo.

## Exemplo sintético · Anvil 31337

Copie o bloco para um arquivo JSON local para reproduzir os payloads do ensaio. Os endereços, recibos e tempos abaixo pertencem ao cenário sintético.

<!-- g1-seed-synthetic -->
```json
{
  "chainId": "31337",
  "deploymentSigner": "0xe4c0fe9c734f869ea111a7191dbac2b90410b250",
  "eligibilityRegistry": {
    "address": "0x1070a496df04f9892dba3a34407b2821ad2f9956",
    "administrator": "0xe4c0fe9c734f869ea111a7191dbac2b90410b250",
    "receipt": {
      "transactionHash": "0xf0a637a9c4afc51416672f799cfba46a7fe55d50020842023e7e3b1cf99c6591",
      "blockHash": "0x9088ffd66a11d5734a8b00af1aa26fc470c4d4f0e340c8ca97aebc4f43436e0f",
      "blockNumber": "1"
    }
  },
  "policyRegistry": {
    "address": "0x3a2f24858f9d9ae39acae6e66a2055a88f1e5f07",
    "proposer": "0xe4c0fe9c734f869ea111a7191dbac2b90410b250",
    "receipt": {
      "transactionHash": "0x14d09fcc5114d4d4d658cc6e9f3077db24ec4214991d4958cb42e3879f63994d",
      "blockHash": "0x0cba3cd4a4aaa1200a9e46c2654c2ac86970de274624d3473edcd057f13b505e",
      "blockNumber": "2"
    }
  },
  "validUntil": "1798608000",
  "groups": {
    "sender": {
      "groupId": "0x6cbe8e997231da8f9f3637b8f2084bc9dfdee0703753a5aede917c7c8cf6f97a",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    },
    "approved": {
      "groupId": "0x6cd4cd29d781b76d7150201a30a18176d4bd9c2d38f3422e4b87f32dfb856dff",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    },
    "not-approved": {
      "groupId": "0x3677afe0add4de0e6ab30c89553bdfba087d5506eff76826be07efc45ff20ccc",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    },
    "blocked-jurisdiction": {
      "groupId": "0x2d7fd1c8f1e37bfd75b900a2996d7aa26614005c5102b7d0ac061ea056382551",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    },
    "concentration-target": {
      "groupId": "0x571c0c66dbb74469ae99de691e3eb772b537a8bedace0c833eee1b24583b6e25",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    },
    "reserve": {
      "groupId": "0xaea646f8a6bf6cfead4995e4eff2e72989148e3c56c7bb1ade926daea35c1eed",
      "eurBaseAt": "1795324800",
      "usdBaseAt": "1795324800"
    }
  },
  "wallets": {
    "sender": "0x5d96a56b34fd3b124bcaa316c9fbcaf615710c59",
    "approved": "0x8563c991b8e640a70a8b3e1374e1db0a94dff462",
    "approved-aux": "0x7e49fe1d48e964b5a1dc55c76228129383265b2d",
    "not-approved": "0x0dbff602f03fbf1eb343cb15c7745cc4d84b4b92",
    "blocked-jurisdiction": "0x01026cd1cf00e98434b33cbce4225f1ed82011d5",
    "concentration-target": "0x5459dfe41495802b2dd768ac8aa8361ec896d0af",
    "concentration-aux": "0x6e1fa32dbc88f86ff6e8eaefc5c6174a45130b47",
    "reserve": "0x2424d99ad51cf4b9f1eacb9b4764b1778741291a"
  }
}
```
