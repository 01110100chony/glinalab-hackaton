import { encodeDeployData, getContractAddress, keccak256, padHex, toHex } from "viem";
import { administrator, eligibility, policy } from "./g1-register-groups-evidence.mjs";

const supply = 1000000000n;
const fundingWei = 296976000000000n;
const fundingGas = 259239n;
export const finalizationCap = 3402113596821936n;
const reviewedTokens = [
  {
    name: "EURf", gas: 15547074n, rehearsalGas: 15429394n, bytes: 12717,
    hash: "0x0925805d03c2956f44ff795223618db709df1218439fc9396fd994969c34e021",
    units: [150n, 100n, 50n, 40n, 25n, 180n, 50n, 405n],
  },
  {
    name: "USDf", gas: 15245058n, rehearsalGas: 15129757n, bytes: 12589,
    hash: "0xb0eabb43ca3cee1e56d377418c28a0c1d124e8cc8bba8a65574716dace01d827",
    units: [320n, 110n, 0n, 65n, 90n, 140n, 0n, 275n],
  },
];
const immutablePositions = [
  [552, 1087, 1517, 2118, 2371, 2583], [332, 1550], [429, 1594], [706, 1739],
];
const creationHash = "0xb7b6df09f12d3817795cb24038f92046331745a449b5477e8822d4e9d0b7953c";
const runtimeTemplateHash = "0x369713d1150a1178753eab7ba5d312fc552c9c3cc7994ac81e8bf2a59d197a07";
const abiHash = "0xa0ecaa17cd7d08a9d35dc685a28d6ff5233d3fdc12f658f5bbd63141deaa750a";

function requireThat(condition, message) {
  if (!condition) throw new Error(message);
}

export function initializedRuntime(artifact, bindings) {
  const { object, immutableReferences } = artifact.deployedBytecode;
  const ranges = Object.values(immutableReferences).map(refs => refs.map(({ start, length }) => {
    requireThat(length === 32, "Largura imutável divergente.");
    return start;
  }));
  requireThat(keccak256(object) === runtimeTemplateHash &&
    JSON.stringify(ranges) === JSON.stringify(immutablePositions), "Runtime ou posições imutáveis divergentes.");
  const runtime = Buffer.from(object.slice(2), "hex");
  for (const [i, positions] of immutablePositions.entries()) {
    const value = Buffer.from(padHex(bindings[i], { size: 32 }).slice(2), "hex");
    for (const start of positions) value.copy(runtime, start);
  }
  return `0x${runtime.toString("hex")}`;
}

export function verifyFrozenTokenArtifact(artifact) {
  requireThat(keccak256(artifact.bytecode.object) === creationHash &&
    keccak256(toHex(JSON.stringify(artifact.abi))) === abiHash, "Artefato de criação ou ABI difere da cópia congelada.");
}

export function finalizePlan(links, artifact, snapshot) {
  verifyFrozenTokenArtifact(artifact);
  const reviewedAssets = snapshot.assets;
  requireThat(reviewedAssets?.length === 2, "Revisão dos dois tokens ausente.");
  const { envelope } = links[0];
  const tokens = reviewedTokens.map(({ name, gas, rehearsalGas, bytes, hash, units }, asset) => {
    const candidate = reviewedAssets[asset];
    const nonce = 22 + asset;
    const address = getContractAddress({ from: administrator, nonce: BigInt(nonce) });
    const wallets = links.map(({ wallet, groupId }, i) => ({ wallet, groupId, amount: units[i] * 1000000n }));
    const allocations = wallets.filter(row => row.amount > 0n).map(({ wallet, amount }) => ({ wallet, amount }));
    requireThat(allocations.reduce((sum, row) => sum + row.amount, 0n) === supply, "Oferta inicial divergente.");
    const data = encodeDeployData({ abi: artifact.abi, bytecode: artifact.bytecode.object,
      args: [eligibility.address, policy.address, asset, allocations] });
    requireThat(candidate.asset === name && Number(candidate.nonceIfNoOtherTransaction) === nonce &&
      candidate.predictedAddress.toLowerCase() === address.toLowerCase() && candidate.init === data &&
      candidate.calldataKeccak256 === hash && keccak256(data) === hash && (data.length - 2) / 2 === bytes &&
      Number(candidate.initCodeBytes) === bytes && String(candidate.localGasLimit) === rehearsalGas.toString() &&
      JSON.stringify(candidate.alloc.map(row => [row.wallet.toLowerCase(), row.amount])) ===
        JSON.stringify(allocations.map(row => [row.wallet.toLowerCase(), row.amount.toString()])),
    "Initcode ou alocações divergem da revisão.");
    const aggregates = new Map();
    for (const { groupId, amount } of wallets) aggregates.set(groupId, (aggregates.get(groupId) ?? 0n) + amount);
    const runtime = initializedRuntime(artifact, [eligibility.address, policy.address, toHex(asset), toHex(supply)]);
    return {
      id: name, order: 20 + asset, asset, creation: address, wallets, aggregates, supply, runtimeHash: keccak256(runtime),
      envelope: { ...envelope, to: null, nonce, data, gas: gas.toString() },
    };
  });
  const { wallet } = links[0];
  requireThat(snapshot.funding?.to?.toLowerCase() === wallet.toLowerCase() &&
    snapshot.funding.proposedValueWei === fundingWei.toString() && snapshot.funding.currentWei === "0",
  "Destino, origem de saldo ou valor do funding diverge da revisão.");
  const funding = {
    id: "funding:sender", order: 22, estimate: 207391n,
    envelope: { ...envelope, nonce: 24, to: wallet, data: "0x", value: fundingWei.toString(), gas: fundingGas.toString() },
  };
  const cost = [...tokens, funding].reduce((total, { envelope: tx }) =>
    total + BigInt(tx.gas) * BigInt(tx.maxFeePerGas) + BigInt(tx.value), 0n);
  requireThat(cost === finalizationCap, "Teto dos tokens e funding diverge da revisão.");
  return { tokens, funding };
}
