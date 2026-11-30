# Implantação

O alvo é Sepolia (11155111). S02 deve anexar um manifesto sem segredos contendo rede, bloco, endereço e hash do deploy mínimo de `BootstrapProbe`. A aplicação precisa de um processo Node e volume persistente para SQLite. O bootstrap usa localhost como prova de build e disponibilidade; a escolha do host externo e o deploy público permanecem em S02 e na sequência de integração.

S02 é de A5. Registre autorização aplicável, origem do faucet, recibo confirmado e evidência de persistência. Q10 também é de A5 e verifica a CI hospedada, o inventário e a distribuição de opcionais LGPL do Next.js. Veja [S02](../docs/handoff/A5-S02.md), [Q10](../docs/handoff/A5-Q10.md) e o [workflow](../.github/workflows/bootstrap.yml). A1 revisa alterações de A5.
