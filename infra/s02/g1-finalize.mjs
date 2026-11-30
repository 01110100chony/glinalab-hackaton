import { createHash } from "node:crypto";
import { readFile, realpath, stat } from "node:fs/promises";
import { keccak256, padHex, toHex } from "viem";
import { administrator, chainId, eligibility, planDigest, policy } from "./g1-register-groups-evidence.mjs";
import { call, checkGroup, checkWallet, equalHex, rpcNumber, runCli, runPhase } from "./g1-register-groups.mjs";
import { linkPhase } from "./g1-link-wallets-plan.mjs";
import { finalizationCap, finalizePlan } from "./g1-finalize-plan.mjs";

const systemAddress = "0xfffffffffffffffffffffffffffffffffffffffe";
const transferTopic = keccak256(toHex("Transfer(address,address,uint256)"));

async function proveToken(rpc, abi, token, block) {
  const read = (method, args) => call(rpc, abi, token.creation, method, block, args);
  const [runtime, asset, symbol, decimals, totalSupply, fixedSupply, registry, policyAddress] = await Promise.all([
    rpc("eth_getCode", [token.creation, block]), read("asset"), read("symbol"), read("decimals"),
    read("totalSupply"), read("fixedSupply"), read("eligibilityRegistry"), read("policyRegistry"),
  ]);
  if (!equalHex(keccak256(runtime), token.runtimeHash) || asset !== token.asset || symbol !== token.id ||
    decimals !== 6 || totalSupply !== token.supply || fixedSupply !== token.supply ||
    !equalHex(registry, eligibility.address) || !equalHex(policyAddress, policy.address)) {
    throw new Error("Runtime, metadados, oferta ou registries do token divergem.");
  }
  const wallets = [];
  for (const { wallet, groupId, amount } of token.wallets) {
    const balance = await read("balanceOf", [wallet]);
    if (balance !== amount) throw new Error("Saldo inicial de carteira diverge.");
    wallets.push({ wallet, groupId, amount: balance.toString() });
  }
  const groups = [];
  for (const [groupId, amount] of token.aggregates) {
    const balance = await read("groupBalance", [groupId]);
    if (balance !== amount) throw new Error("Agregado inicial de grupo diverge.");
    groups.push({ groupId, amount: balance.toString() });
  }
  return {
    asset: token.id, address: token.creation, runtimeHash: token.runtimeHash, decimals, supply: totalSupply.toString(), wallets, groups,
  };
}

async function checkBindings(rpc, abi, groups, links, block) {
  for (const group of groups) await checkGroup(rpc, abi, group, block);
  for (const link of links) await checkWallet(rpc, abi, link, block, true);
}

async function walletBalance(rpc, wallet, block) {
  return rpcNumber(await rpc("eth_getBalance", [wallet, block]));
}

async function proveFunding(rpc, tx, receipt) {
  // Sepolia's EIP-7708 log binds the native transfer to the reviewed envelope.
  const [log] = receipt.logs ?? [];
  const topics = [transferTopic, padHex(tx.from, { size: 32 }), padHex(tx.to, { size: 32 })];
  if (receipt.logs?.length !== 1 || !equalHex(log.address, systemAddress) || log.removed === true ||
    !equalHex(log.transactionHash, receipt.transactionHash) || !equalHex(log.blockHash, receipt.blockHash) ||
    rpcNumber(log.blockNumber) !== rpcNumber(receipt.blockNumber) ||
    log.topics?.length !== topics.length || !topics.every((topic, i) => equalHex(log.topics[i], topic)) ||
    !equalHex(log.data, toHex(BigInt(tx.value), { size: 32 }))) {
    throw new Error("Log nativo do funding diverge da transferência revisada.");
  }
  const fundingBlock = await rpc("eth_getBlockByNumber", [receipt.blockNumber, false]);
  if (!equalHex(fundingBlock?.hash, receipt.blockHash) || !/^0x[0-9a-f]{64}$/i.test(fundingBlock?.parentHash)) {
    throw new Error("Bloco do funding ou hash do pai divergente.");
  }
  const previous = { blockHash: fundingBlock.parentHash, requireCanonical: true };
  const current = { blockHash: receipt.blockHash, requireCanonical: true };
  const [before, after] = await Promise.all([
    walletBalance(rpc, tx.to, previous), walletBalance(rpc, tx.to, current),
  ]);
  if (before !== 0n || after !== BigInt(tx.value)) {
    throw new Error("Recibo ou saldo do funding diverge do valor e saldo inicial revisados.");
  }
  return { wallet: tx.to, valueWei: tx.value, previousBalanceWei: before.toString(), balanceWei: after.toString() };
}

export function runFinalization(rpc, options) {
  const { linksDirectory, directory, artifact, snapshot, abis } = options;
  if (typeof linksDirectory !== "string" || linksDirectory === directory || !artifact || !snapshot) {
    throw new Error("Informe os intentos dos vínculos, um diretório separado para a fase e os dois artefatos revisados.");
  }
  return runPhase(rpc, options, 20, 22, (plan, abi, registrations) => {
    const phase = linkPhase(plan, abi, registrations);
    const { tokens, funding } = finalizePlan(phase.steps, artifact, snapshot);
    const bindings = (rpc, block) => checkBindings(rpc, abi, phase.groups, phase.steps, block);
    const steps = tokens.map(token => ({
      ...token,
      async before(rpc, block) {
        await bindings(rpc, block);
        if (await rpc("eth_getCode", [token.creation, block]) !== "0x") {
          throw new Error("O endereço previsto do token já possui código.");
        }
      },
      proof: (rpc, receipt) => proveToken(rpc, artifact.abi, token, { blockHash: receipt.blockHash, requireCanonical: true }),
    }));
    steps.push({
      ...funding,
      async before(rpc, block) {
        await bindings(rpc, block);
        const wallet = funding.envelope.to;
        for (const token of tokens) {
          await proveToken(rpc, artifact.abi, token, block);
        }
        if (await rpc("eth_getCode", [wallet, block]) !== "0x" ||
          await walletBalance(rpc, wallet, block) !== 0n || await walletBalance(rpc, wallet, "pending") !== 0n) {
          throw new Error("Funding exige carteira sem código e saldo confirmado e pendente zero.");
        }
      },
      proof: (rpc, receipt) => proveFunding(rpc, funding.envelope, receipt),
    });
    return {
      steps, cap: finalizationCap, priorPhase: { steps: phase.steps, directory: linksDirectory },
      async report(rpc, fundingReceipt, linkReceipts, tokenReceipts) {
        const { blockHash, blockNumber } = fundingReceipt;
        const block = { blockHash, requireCanonical: true };
        await bindings(rpc, block);
        const [active, admin, proposer, eligibilityCode, policyCode] = await Promise.all([
          call(rpc, abis.policy, policy.address, "activePolicy", block),
          call(rpc, abi, eligibility.address, "administrator", block),
          call(rpc, abis.policy, policy.address, "proposer", block),
          rpc("eth_getCode", [eligibility.address, block]), rpc("eth_getCode", [policy.address, block]),
        ]);
        if (!equalHex(active.configHash, policy.configHash) || active.activationEpoch !== 1n) {
          throw new Error("Política ativa no bloco final do seed diverge.");
        }
        if (!equalHex(admin, administrator) || !equalHex(proposer, administrator) ||
          !equalHex(keccak256(eligibilityCode), eligibility.runtimeHash) || !equalHex(keccak256(policyCode), policy.runtimeHash)) {
          throw new Error("Runtime ou administrador dos registries diverge no bloco final do seed.");
        }
        const assets = [];
        for (const [i, token] of tokens.entries()) {
          const { hash: transactionHash, blockNumber, blockHash } = tokenReceipts[i];
          assets.push({ ...await proveToken(rpc, artifact.abi, token, block), transactionHash, blockNumber, blockHash });
        }
        const targets = Object.fromEntries(assets.map(({ asset, address, runtimeHash }) =>
          [asset, { address, codeHash: runtimeHash }]));
        targets.eligibilityRegistry = { address: eligibility.address, codeHash: keccak256(eligibilityCode) };
        targets.policyRegistry = { address: policy.address, codeHash: keccak256(policyCode) };
        const manifest = {
          schemaVersion: "1", chainId: String(chainId), blockNumber, blockHash,
          instances: [{ instanceId: "g1-transfer-sepolia-1", targets }],
        };
        return {
          manifest, manifestSha256: createHash("sha256").update(JSON.stringify(manifest)).digest("hex"),
          chainId, planKeccak256: planDigest, administrator, blockHash, blockNumber,
          eligibilityRegistry: eligibility.address, policyRegistry: policy.address,
          registryRuntimeHashes: { eligibility: eligibility.runtimeHash, policy: policy.runtimeHash },
          policyRef: { configHash: active.configHash, activationEpoch: active.activationEpoch.toString() },
          links: linkReceipts.map(({ wallet, groupId, hash, blockNumber, blockHash }) => ({ wallet, groupId, hash, blockNumber, blockHash })),
          assets,
          funding: {
            wallet: fundingReceipt.wallet, hash: fundingReceipt.hash, valueWei: fundingReceipt.valueWei,
            balanceWei: fundingReceipt.balanceWei, blockNumber, blockHash,
          },
          nextNonceIfUnchanged: toHex(25),
        };
      },
    };
  });
}

if (import.meta.main) {
  await runCli(runFinalization, /^2[0-2]$/, "20..22", async ([links, artifactFile, reviewFile, ...extra], directory) => {
    if (!links || !artifactFile || !reviewFile || extra.length !== 0) {
      throw new Error("Informe diretório dos vínculos, artefato RestrictedCurrency congelado e g1-after-config-review.json.");
    }
    const linksDirectory = await realpath(links);
    if (!(await stat(linksDirectory)).isDirectory() || linksDirectory === await realpath(directory)) {
      throw new Error("Use diretórios separados para os intentos dos vínculos e da finalização.");
    }
    const artifact = JSON.parse(await readFile(artifactFile, "utf8"));
    const snapshot = JSON.parse(await readFile(reviewFile, "utf8"));
    return { linksDirectory, artifact, snapshot };
  });
}
