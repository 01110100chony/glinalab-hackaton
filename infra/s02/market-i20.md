# I20 · Ensaio controlado do Market em Sepolia

Este procedimento usa o Market `0x75637e82DC059ffF67A3623fD74CE62fc92182a7` já implantado. O operador verifica a criação em `12247420`, transação `0x97c7bfd4f9fa3213bf68121f4e169b476db2d02f0d06b50a338d2d5e5a09ef35`, e confere o mesmo runtime no snapshot. A criação usou 27.225.583 gas. EURf, USDf, os dois registries e a tesouraria foram conferidos contra o runtime e getters. A política ativa é v1, epoch 1, e a cotação de referência é 1,10 USDf/EURf. O ciclo vai de `1795996800` a `1798588800`, com spread e penalidade de 100 bps cada.

## Custódia e janela de execução

Antes do funding, A1 deve pedir ao custodiante prova de controle dos endereços de seller e buyer e confirmar que são reservados para a rodada. Use endereço público e uma assinatura de desafio com domínio I20, rede Sepolia, Market, papel, identificador aleatório e expiração. Verifique a recuperação do endereço fora da cadeia. Mantenha chaves e referências de conta na custódia existente. A tesouraria é passiva nesta rodada e o Registry é administrado separadamente. Reserve nela uma janela exclusiva de suspensão e restauração com autorização explícita. Pause o runtime que usa o buyer do I10 durante a execução e faça uma reconciliação final de nonces e leases antes de reativá-lo.

| Papel | Endereço público | EURf / USDf | SepETH em wei | Nonce no snapshot |
| --- | --- | ---: | ---: | ---: |
| Administrador | `0x007fe4921772b7ED32aA28E8edEA84f798bb2Ec2` | — | 225.652.731.440.594.507 | 26 |
| Seller `approved` | `0xDD569136a924783E48558DE87D64e6E68a4730fc` | 100 / 110 | 0 | 0 |
| Buyer `sender` | `0x9C0b98B39c731717041f87EDdFC43bd1ebCE4864` | 150 / 320 | 296.976.000.000.000 | 0 |
| Tesouraria `concentration-target` | `0x1E4Ebc09bEEF3138B3EdFc14DD8FA291ab7d8c71` | 180 / 140 | 0 | 0 |

Snapshot PublicNode `12247546`, hash `0xf129ec1b2a342e7685698a181f2277599ea10839a621bb748aeb5490e3b84116`. Os nonces conferem em bloco, `latest` e `pending`. Os três grupos estão aprovados e disjuntos, carteiras com epoch 1 e grupos com epoch 2. A carência de EURf saindo do seller e USDf saindo do buyer maturou, e ambos os allowances ERC-20 para o Market estavam zero. O saldo inicial do grupo seller é 150 EURf e 110 USDf. O da tesouraria é 230 EURf e 140 USDf. A tesouraria fica abaixo do teto de 250 USDf após o crédito. A custódia dos participantes segue sem confirmação nesta sessão.

## Envelope candidato

Rede 11155111, EIP-1559, sem access list. Prioridade **100.000.000** e max fee **100.000.016 wei/gas**, com base confirmada e pendente de 8 wei no snapshot. O pior caso por operação é `value + gasCap × maxFee`. O limite de cada linha é fixo no plano submetido à revisão. O preflight independente exige `ceil(estimate × 1,25)` dentro dele. Todos os valores de transação são zero, salvo os dois fundings. O plano JSON codifica destino e calldata exatos. Propostas e aceites têm calldata pendente dos IDs e `termsHash` dos recibos e getters correspondentes.

| Operação em ordem | Ator/nonce | Alvo e argumentos | Gas simulado | Teto |
| --- | --- | --- | ---: | ---: |
| `fund-seller` | admin 26 | seller · `0x` · 596.445.395.431.248 wei | 204.600 | 259.239 |
| `fund-buyer` | admin 27 | buyer · `0x` · 505.845.204.693.296 wei | 21.000 | 259.239 |
| `positive-offer` | seller 0 | Market · 30 EURf, validade, política | 1.569.411 | 2.084.358 |
| `positive-proposal` | buyer 0 | Market · ID da oferta, preço 1,078, validade, política | 2.302.222 | 3.057.429 |
| `positive-seller-approve` | seller 1 | EURf · Market, 30.000.000 átomos | 128.285 | 170.378 |
| `positive-buyer-approve` | buyer 1 | USDf · Market, 32.340.000 átomos | 128.285 | 170.378 |
| `positive-accept` | seller 2 | Market · IDs, política, termos | 664.095 | 933.867 |
| `negative-offer` | seller 3 | Market · segunda oferta de 30 EURf | 1.373.571 | 2.084.358 |
| `negative-proposal` | buyer 2 | Market · proposta integral para a segunda oferta | 2.204.302 | 3.057.429 |
| `negative-seller-approve` | seller 4 | EURf · Market, 30.000.000 átomos | 128.285 | 170.378 |
| `negative-buyer-approve` | buyer 3 | USDf · Market, 32.340.000 átomos | 128.285 | 170.378 |
| `suspend-treasury` | admin 28 | Registry · tesouraria, `true` | 31.031 | 100.000 |
| `negative-accept` | seller 5 | Market · IDs, política, termos da segunda proposta | 161.886 | 521.114 |
| `restore-treasury` | admin 29 | Registry · tesouraria, `false` | 31.019 | 100.000 |

As estimativas isoladas no snapshot foram 207.391/21.000 gas para funding, 129.377 por approval e 1.583.034 para a primeira oferta. Elas são referências, ainda sem a prova de saldo executável do seller. A simulação progressiva de 14 passos, com `eth_simulateV1`, `validation: true` e sem overrides, mediu a tabela. Confirmou 30 EURf seller→buyer, 31,6932 USDf buyer→seller e 0,6468 USDf buyer→tesouraria na liquidação simulada. No aceite negativo, houve `EligibilityChanged()` com zero logs, seguido de restauração simulada. Os IDs simulados ficam fora da autorização e cada passo real depende dos seus recibos.

O teto de débito do administrador é **1.174.138.411.620.192 wei**, formado pelos dois valores de funding, gas do funding, suspensão e restauração. O teto de gas de toda a rodada é **1.313.854.710.216.720 wei**, incluindo o gas gasto pelo seller e buyer a partir do funding. As cifras medem coisas distintas. Preserve **157.259.701.403.472 wei** do buyer para I10. O plano reserva o custo de restauração antes de suspender a tesouraria. Quaisquer operações de limpeza ou cenário adicional exigem orçamento próprio.

## Operação manual por etapa

Com RPC Sepolia aprovado, gere um novo envelope se a validade ou os nonces observados mudarem. Use armazenamento privado persistente para o plano, as assinaturas e todos os intentos. A1 deve aprovar o digest e os tetos antes do primeiro funding. `preview` exige duas confirmações e prova de efeito dos predecessores, revalida runtime, estado, nonce e saldo no snapshot, e simula o revert isoladamente após observar a suspensão real. O comando nunca usa as identificações simuladas. Confirme o receipt de restauração ao concluir.

```powershell
node infra/s02/market-i20.mjs plan | Set-Content -LiteralPath $planFile -Encoding utf8NoBOM
if ($LASTEXITCODE -ne 0) { throw 'Plano I20 indisponível' }
$reviewedDigest = node --input-type=module -e "import {readFileSync} from 'node:fs'; import {keccak256} from 'viem'; console.log(keccak256(readFileSync(process.argv[1])))" $planFile
# Confira o digest com A1 antes de continuar.
$p = node infra/s02/market-i20.mjs preview $intentDir $planFile $reviewedDigest $stepId | ConvertFrom-Json
if ($LASTEXITCODE -ne 0 -or $p.status -ne 'READY_FOR_REVIEW') { throw 'Preview recusado' }
```

Após autorização da etapa, o proprietário escolhe a conta já aprovada para `step.from`, assina localmente o digest EIP-1559 e mantém a saída fora da tela e de logs. O operador recupera o endereço da assinatura e exige envelope idêntico. Use `submit` uma vez e preserve o intento. Em `UNKNOWN` ou perda de resposta, use apenas `check` com o mesmo diretório. O modo `--recover` permite restaurar a tesouraria com autorização explícita se o aceite negativo for abandonado antes de existir intento e o seller estiver sem nonce pendente. Se o aceite negativo já tiver intento, reconcilie-o antes de avançar. A restauração incrementa o epoch de novo. O aceite antigo não volta a ser válido. Após preservar a evidência do revert, A1 deve revisar separadamente o cancelamento da segunda oferta e a revogação dos approvals remanescentes antes de reabrir o runtime.

```powershell
if (Test-Path -LiteralPath $signatureFile) { throw 'Assinatura já existe' }
$sig = cast wallet sign --account $approvedAccount --no-hash $p.signingHash
if ($LASTEXITCODE -ne 0 -or $sig -notmatch '^0x[0-9a-f]{130}$') { throw 'Assinatura falhou' }
Set-Content -LiteralPath $signatureFile -Value $sig -Encoding ascii
Remove-Variable sig
node infra/s02/market-i20.mjs assemble $intentDir $planFile $reviewedDigest $stepId $signatureFile
if ($LASTEXITCODE -ne 0) { throw 'Envelope fora do plano' }
$rawFile = Join-Path $intentDir "$stepId.raw"
node infra/s02/market-i20.mjs submit $intentDir $planFile $reviewedDigest $stepId $rawFile
node infra/s02/market-i20.mjs check $intentDir $planFile $reviewedDigest $stepId
```

Avance somente com `CONFIRMED`. Para a negativa, confira `receiptStatus: 0x0`, ausência de logs e invariância dos seis saldos, dois allowances e dois estados. A causa específica vem da simulação validada após a suspensão. O recibo da transação só registra reversão.
