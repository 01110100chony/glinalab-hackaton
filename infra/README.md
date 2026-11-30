# Implantação

O alvo é Sepolia (11155111). S02 deve anexar um manifesto sem segredos contendo rede, bloco, endereço e hash do deploy mínimo de `BootstrapProbe`. A aplicação precisa de um processo Node e volume persistente para SQLite. O bootstrap usa localhost como prova de build e disponibilidade; a escolha do host externo e o deploy público permanecem em S02 e na sequência de integração.
