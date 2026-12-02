# Configuração do host de ensaio

`runtime.env.example` começa offline, sem RPC, chaves, signers ou perfil ativo. `host.template.json` mostra a configuração de bootstrap comum a G1 e G2. Seus tetos são ilustrativos. Use os tetos aprovados para a instância e calcule o digest dos bytes exatos do manifesto.

## Janelas e quotas

| Perfil | Campos que o operador fixa | Validação no runtime |
| --- | --- | --- |
| G1 público | IDs elegíveis, `MAX_ACQUISITIONS` e `ACQUISITION_WINDOW_MS` na configuração de ambiente | A quota é compartilhada no SQLite. A chave de admissão tem 32 bytes em base64url e permanece estável durante reinícios. |
| G1 e G2 | `maxActions`, `windowMs`, `maxAmountAtoms`, `maxGas`, `maxFeePerGas`, `maxPriorityFeePerGas`, `maxCostWei` no JSON de bootstrap | Os valores numéricos de gas, wei e atoms são strings decimais. `maxActions` e `windowMs` são inteiros positivos em JSON. O catálogo G2 também limita `maxBidRateMicros`. |
| Ensaio privado | `deadlineUtc`, `maxTotalCostWei` e `steps` no perfil autenticado. Cada passo fixa `role`, `sender`, `target`, `nonce`, `limits` e `input` | O servidor valida a janela UTC, o estado do arquivo de controle, o manifesto e a sequência. O driver G2 verifica prontidão antes de reservar e grava duas capacidades de uso privado. |

O arquivo de ensaio usa `schemaVersion: "1"`, `chainId: "11155111"`, `instanceId`, `manifestHash` com prefixo `0x`, `deadlineUtc` no formato `AAAA-MM-DDTHH:MM:SSZ`, `controlPath` absoluto, `maxTotalCostWei` decimal e `steps`. O perfil G1 também inclui `recipient`. Use os atores, alvos, nonces, argumentos e limites do plano autorizado. Cada passo de gasto tem `limits` com os mesmos quatro campos de gas e wei do bootstrap. Guarde perfil, arquivo de controle e signers fora do repositório. Em Linux, use arquivos regulares de acesso exclusivo ao usuário do processo.

## Verificações do ambiente

- Use a mesma configuração do host, o SQLite persistente como filho direto de `/data` e o identificador correspondente em `/data/.lapllace-g1-volume`.
- Fixe os digests esperados dos manifests, dos perfis e do Lens. O RPC e as origens públicas usam HTTPS. Configure os signers dedicados por catálogo. Uma operação sem signer válido fica indisponível.
- Depois de configurar e aprovar o ensaio G2, `node apps/web/run-market-admission.mjs --check <novo-destino-privado>` verifica a prontidão sem emitir. Execute `--issue` apenas no momento autorizado. Ausência de perfil ou signer mantém o comando indisponível.
- G3 precisa de uma sessão G2 já emitida e de um Lens autenticado e vinculado ao Market. P11 usa o mesmo snapshot canônico para as duas avaliações e funciona sem signer.

## Verificação local do pacote

Use `LAPLACE_TEST_STANDALONE_ROOT` para indicar a raiz do artefato já preparado e `LAPLACE_G1_ANVIL_ARTIFACT_ROOT` para indicar os artefatos Foundry. Execute `node --test tests/unit/b11-g1-host-anvil.test.ts` com `LAPLACE_TEST_CONVERGENCE_NEXT=1` para o fluxo G1/G2/G3. Em outro processo, use `LAPLACE_TEST_I20_DRIVER_NEXT=1` para verificar o launcher empacotado com dois contextos Chromium. Cada teste cria seu SQLite e executa Anvil em loopback.

O [checkpoint de contrato para A4](http-ui-checkpoint.md) registra o cenário misto de P11 e o perfil necessário ao navegador.

O [perfil positivo I20](i20-positive-runtime.md) descreve a admissão pública de dois atores e os controles para a janela autorizada.
