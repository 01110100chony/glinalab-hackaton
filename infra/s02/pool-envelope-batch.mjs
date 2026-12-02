import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, resolve } from "node:path";
import { parseG1Json } from "../../packages/server/src/session/verify-g1-manifest.ts";
import { chainId, hash32, json, need, planPool, uint } from "./pool-planner.mjs";

const policyPath = new URL("../../fixtures/policy-v1.json", import.meta.url);
const signerAddress = /^0x(?!0{40}$)[a-f\d]{40}$/i;
const shaPattern = /^[a-f\d]{64}$/;
const releaseProfiles = ["public", "banca", "ensaio"];
const roles = ["eligibilityRegistry", "policyRegistry", "token", "market"];
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

function address(value) {
  need(typeof value === "string" && signerAddress.test(value), "Endereço público inválido.");
  return value.toLowerCase();
}

function verifyRelease(inventory, snapshot, policy) {
  const deadline = uint(snapshot.deadline, 64);
  const now = uint(snapshot.observed.timestamp, 64);
  need(now < deadline, "O prazo de liberação já encerrou.");
  for (const instance of inventory.instances) {
    need(releaseProfiles.includes(instance.profile), "Use public, banca ou ensaio para contingência.");
    need(uint(instance.validUntil, 64) > deadline, "Validade dos grupos precisa cobrir o prazo de liberação.");
    const groups = Object.hasOwn(instance.groups, "eurBaseAt") ? [instance.groups] : Object.values(instance.groups);
    for (const group of groups) {
      const maturity = ["eur", "usd"].map(asset => uint(group[`${asset}BaseAt`], 64) +
        uint(policy[asset].lockDurationSeconds, 64));
      need(maturity.every(at => at < deadline), "A carência de um ativo ultrapassa o prazo de liberação.");
    }
    if (instance.market) {
      const { reference, economics } = instance.market;
      const start = uint(economics.cycleStartsAt, 64);
      const end = start + uint(economics.cycleDurationSeconds, 64);
      need(uint(reference.observedAt, 64) <= now && start < deadline && end > deadline,
        "Referência ou validade econômica do Market não cobre o prazo de liberação.");
    }
  }
  const distribution = Object.fromEntries(["G1","G2"].map(type => {
    const enrolled = inventory.instances.filter(instance => Boolean(instance.market) === (type === "G2"));
    const counts = Object.fromEntries(releaseProfiles.map(profile => [profile,enrolled.filter(row => row.profile === profile).length]));
    need([4,6].includes(enrolled.length) && counts.banca === 2 && counts.ensaio === 1 &&
      counts.public === enrolled.length-3, "Cada tipo precisa de 4 ou 6 instâncias, duas banca e uma contingência.");
    return [type,{total:enrolled.length, ...counts}];
  }));
  need(distribution.G1.total === distribution.G2.total, "Use a mesma quantidade de G1 e G2 no lote.");
  return distribution;
}

function verifyReservedState(snapshot, instances) {
  const addresses = new Set(snapshot.reserved.addresses.map(address));
  const groups = new Set(snapshot.reserved.groupIds.map(hash32));
  const ids = new Set(snapshot.reserved.instanceIds);
  for (const row of instances) {
    const wallets = row.allocations.EURf.map(entry => entry.wallet);
    const planned = [...wallets,...Object.values(row.targets).map(target => target.address)];
    if (row.market) planned.push(row.market.address);
    need(!ids.has(row.instanceId) && !addresses.has(address(row.operator)) && planned.every(addr => !addresses.has(address(addr))) &&
      row.allocations.EURf.every(entry => !groups.has(hash32(entry.groupId))), "Instância cruza endereço ou grupo reservado.");
  }
}

function summarizeDeployers(instances, deployers, budgetReserveWei, maxFee) {
  const observations = new Map();
  for (const row of deployers) {
    const actor = address(row.address);
    need(!observations.has(actor), "Snapshot duplicado para o deployer.");
    observations.set(actor,row);
  }
  const grouped = Map.groupBy(instances, row => address(row.operator));
  return Array.from(grouped, ([actor, rows]) => {
    const observed = observations.get(actor);
    need(observed, "Falta saldo e nonce canônico do deployer do inventário.");
    const balance = uint(observed.balanceWei);
    const nonce = uint(observed.blockNonce,64);
    need(nonce === uint(observed.latestNonce,64) && nonce === uint(observed.pendingNonce,64),
      "Nonce confirmado e pendente do deployer precisam coincidir.");
    rows.sort((left,right) => left.operations[0].nonce < right.operations[0].nonce ? -1 : 1);
    let nextNonce = nonce;
    let budget = 0n;
    for (const row of rows) {
      for (const operation of row.operations) {
        need(operation.nonce === nextNonce++ && operation.chainId === chainId && operation.type === "eip1559" &&
          operation.maxFeePerGas === maxFee, "Nonce ou campos do envelope divergiram no lote.");
        budget += operation.gas * operation.maxFeePerGas + operation.value;
      }
    }
    const reserve = uint(budgetReserveWei[actor] ?? "0");
    need(balance >= budget + reserve, "Saldo do deployer insuficiente para o teto e reserva declarada.");
    return {address:actor,nonce,nextNonce,balanceWei:balance,maxDebitWei:budget,reservedWei:reserve,remainingWei:balance-budget-reserve};
  });
}

export function buildBatch({ inventory, artifacts, policy, snapshot, binding, budgetReserveWei = {} }) {
  need(snapshot.schemaVersion === "1" && snapshot.chainId === chainId && inventory.chainId === chainId, "Sepolia 11155111 obrigatória.");
  const observed = snapshot.observed;
  uint(observed.number,64);
  hash32(observed.hash);
  const maxFee = uint(inventory.pricing.maxFeePerGas);
  const base = [observed.baseFeePerGas,observed.pendingBaseFeePerGas].map(value => uint(value));
  need(base.every(value => value <= maxFee), "Base fee observada acima do teto declarado.");
  const distribution = verifyRelease(inventory,snapshot,policy);
  const hosts = planPool(inventory,artifacts,policy);
  const instances = Object.values(hosts).flatMap(host => host.instances.map(row => ({ ...row, profile:host.profile })));
  instances.sort((left, right) => address(left.operator).localeCompare(address(right.operator)) ||
    (left.operations[0].nonce < right.operations[0].nonce ? -1 : 1));
  verifyReservedState(snapshot,instances);
  const deployers = summarizeDeployers(instances,snapshot.deployers,budgetReserveWei,maxFee);
  const files = new Map();
  const index = [];
  for (const row of instances) {
    const type = row.market ? "G2" : "G1";
    const kind = row.profile === "ensaio" ? "contingency" : row.profile;
    const operations = row.operations.map((operation, i) => {
      const { id,kind,to,data,from,nonce,gas,type,chainId,value,maxFeePerGas,maxPriorityFeePerGas, expectedAddress,
        calldataHash,dependsOn } = operation;
      const envelope = { chainId,type,from,to,nonce,data,value,gas,maxFeePerGas,maxPriorityFeePerGas };
      return { id,kind,envelope,expectedAddress,calldataHash,
        dependencies: [...dependsOn.map(step => ({instanceId:row.instanceId,step})),
          ...(!i && row.priorSegment ? [{instanceId:row.priorSegment.instanceId,step:row.priorSegment.operation}] : [])],
        sha256:sha256(json(envelope)) };
    });
    const file = `${row.instanceId}.json`;
    const content = json({ status:"REVIEW_ONLY_UNSIGNED",chainId,revision:binding,anchor:observed,instanceId:row.instanceId,
      type,kind,targets:row.targets,market:row.market && {address:row.market.address,codeHash:row.market.codeHash},
      budget:row.budget,operations });
    files.set(file,content);
    index.push({ instanceId:row.instanceId, type, kind, file, deployer:row.operator,
      firstNonce:row.operations[0].nonce, lastNonce:row.nextNonce-1n,
      operations:operations.length, sha256:sha256(content), maxDebitWei:row.budget.totalMaxWei });
  }
  const totalMaxDebitWei = deployers.reduce((sum, row) => sum+row.maxDebitWei,0n);
  need(totalMaxDebitWei === index.reduce((sum,row) => sum+row.maxDebitWei,0n),"Soma de tetos divergente.");
  const manifest = { status:"REVIEW_ONLY_UNSIGNED",chainId,revision:binding,anchor:observed,deadline:snapshot.deadline,
    serviceId:inventory.serviceId,distribution,deployers,totalMaxDebitWei,instances:index };
  return {manifest,files};
}

export async function readBatchInputs(inventoryFile, reviewedInventoryHash, artifactIndexFile, snapshotFile, reviewedSnapshotHash) {
  const [inventoryBytes, artifactIndexBytes, snapshotBytes, policyBytes] = await Promise.all([
    readFile(inventoryFile),readFile(artifactIndexFile),readFile(snapshotFile),readFile(policyPath),
  ]);
  const inventorySha256 = sha256(inventoryBytes);
  const snapshotSha256 = sha256(snapshotBytes);
  need(shaPattern.test(reviewedInventoryHash) && inventorySha256 === reviewedInventoryHash, "SHA-256 do inventário diverge.");
  need(shaPattern.test(reviewedSnapshotHash) && snapshotSha256 === reviewedSnapshotHash, "SHA-256 do snapshot diverge.");
  const index = parseG1Json(artifactIndexBytes);
  need(index && Object.keys(index).length === roles.length && roles.every(role => Object.hasOwn(index,role)), "Índice de artefatos inválido.");
  const parsed = await Promise.all(roles.map(async role => {
    const path = index[role];
    need(typeof path === "string" && path.length > 0,"Caminho de artefato inválido.");
    const bytes = await readFile(isAbsolute(path) ? path : resolve(dirname(artifactIndexFile),path));
    return [role,parseG1Json(bytes),sha256(bytes)];
  }));
  return {
    inventory:parseG1Json(inventoryBytes),snapshot:parseG1Json(snapshotBytes),policy:parseG1Json(policyBytes),
    artifacts:Object.fromEntries(parsed.map(([role,data]) => [role,data])),
    binding:{ inventorySha256,snapshotSha256,artifactIndexSha256:sha256(artifactIndexBytes),policySha256:sha256(policyBytes),
      artifactSha256:Object.fromEntries(parsed.map(([role,,hash]) => [role,hash])) },
  };
}

export async function writeBatch(output, batch) {
  await mkdir(output,{mode:0o700});
  const write = (name, contents) => writeFile(join(output,name),contents,{flag:"wx",mode:0o600});
  for (const [name,contents] of batch.files) await write(name,contents);
  const manifest = json(batch.manifest);
  await write("batch.manifest.json",manifest);
  await write("batch.manifest.sha256",sha256(manifest)+"\n");
  return sha256(manifest);
}

if (import.meta.main) {
  try {
    const [inventory,digest,artifacts,snapshot,snapshotDigest,output,...some] = process.argv.slice(2);
    need(output && !some.length,"Uso: pool-envelope-batch.mjs <inventory> <inventory-sha256> <artifacts> <snapshot> <snapshot-sha256> <new-output-dir>");
    const inputs = await readBatchInputs(inventory,digest,artifacts,snapshot,snapshotDigest);
    // The reserve is supplied with the observed public deployment snapshot, never with signer material.
    const batch = buildBatch({...inputs,budgetReserveWei:inputs.snapshot.budgetReserveWei});
    const manifestSha256 = await writeBatch(output,batch);
    console.log(json({status:batch.manifest.status,manifestSha256,totalMaxDebitWei:batch.manifest.totalMaxDebitWei}));
  } catch(error) {
    console.error(error.code ? "Não foi possível ler os insumos ou gravar o lote exclusivo." : error.message);
    process.exitCode=1;
  }
}
