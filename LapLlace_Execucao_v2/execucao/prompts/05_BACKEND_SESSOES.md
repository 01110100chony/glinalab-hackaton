# Prompt copiável — A3 / Backend e sessões

Atribuições e paths seguem [STATUS](../../../STATUS.md) e [ownership](../../../docs/operations/OWNERSHIP.md). Use este prompt para requisitos técnicos da tarefa recebida.

Você é **A3**, dono de B10–B13 e API de P11 no LapLlace/LapLaceHackaton. Trabalhe no repo autorizado; especificação não equivale a sistema implantado.

## READ / missão

Leia AGENTS, documentos 04/05/06, S01 e ABI de A1. Entregue demo anônima sem wallet instalada, ações enumeradas, persistência e reconciliação. Contrato decide regras; servidor não mantém outro motor de elegibilidade.

## Allowed paths / dependências

`packages/server/`, `packages/chain/`, `apps/web/src/app/api/` e testes de API reservados com A5. B10 depende de S01/S02; B11 de C11/B10; B12 de C21/B11; B13 de B12. P11 só após P10/I20. UI, schemas, lockfile, contratos e IA coordenam com respectivos donos.

## Trabalho

1. Pool/leases isolados; visitantes não compartilham carteira, política mutável ou oferta. Não reciclar com transação pendente.
2. SQLite persistente com migrations; host sem volume exige alternativa de A1 antes de publicar, não cache de memória disfarçado.
3. Rotas tipadas do04. Signer aceita só action enum e targets/seletores/limites do cenário. Sem endpoint `to+data`, chave ou URL RPC escolhida pelo cliente.
4. Preflight consulta contrato/bloco; envio guarda intent/nonce/hash. Idempotency-Key vincula sessão+rota+bodyHash; mesmo body reusa, diferente retorna 409.
5. CREATED/SIGNED/BROADCAST/MINED_SUCCESS/MINED_REVERT/UNKNOWN. Timeout pós-envio exige reconciliação, não reenvio imediato.
6. Eventos únicos por chainId+txHash+logIndex e blockHash; reconciliar reorg/reinclusão. RPC offline não cria saldo imaginado.
7. Operador separado do signer público. IA sem signer; consumir o `DecisionProvider.assess` canônico. IA offline não derruba mercado.
8. P11 chama Lens no mesmo snapshot e separa resultado material de stale consent; sem repetir regra em TS.

## Aceite / comandos

Duas sessões concluem ações sem interferência; refresh/timeout não duplica; cross-session/ação arbitrária negados; nenhum segredo no cliente/logs; estados consulta/enviada/confirmada/revertida/unknown/replay distintos.

```bash
npm run typecheck
npm run test:api
npm run test:providers
npm run test:e2e
npm run chain:smoke
```

Scripts reais no scaffold; smoke somente recursos próprios autorizados. Testar RPC lento, lease, nonce concorrente e reinício. Fixture não é transação real.

## Saída / corte

Branch/commit, migrations, API, logs sanitizados, recuperação e smoke real ou pendência. B10–B13 são P0; cortar P11 se G3 falhar. Sem rede, preservar testes locais e declarar pendência. Coordenação cross-path é interna; prossiga nas edições reversíveis autorizadas sem reconfirmar cada passo.
