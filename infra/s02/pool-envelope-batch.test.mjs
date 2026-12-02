import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildBatch, readBatchInputs, writeBatch } from "./pool-envelope-batch.mjs";

const frozenOut = process.env.S02_TEST_FROZEN_OUT;
const fixtureRequired = { skip: !frozenOut && "Set S02_TEST_FROZEN_OUT to the frozen Foundry output" };
const sha = bytes => createHash("sha256").update(bytes).digest("hex");
const address = n => "0x" + n.toString(16).padStart(40, "0");
const hash = n => "0x" + n.toString(16).padStart(64, "0");
const ref = n => `key:00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const now = 1796193048n, deadline = 1796698740n;
const admin = address(900);
const positiveMarket = { sender: "3527417000000000", seller: "3207240000000000" };
const controllerBudgetReserve = { [admin]: "20000003200000" };

async function fixture(t, count) {
  const directory = await mkdtemp(join(tmpdir(), "s02-pool-envelope-"));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const inventory = {
    schemaVersion: "1", chainId: "11155111", serviceId: "synthetic-p0",
    pricing: { maxFeePerGas: "100000016", maxPriorityFeePerGas: "100000000", usageMaxFeePerGas: "1000000000" },
    instances: [],
  };
  let nonce = 29;
  for (const type of ["g1", "g2"]) for (let i = 0; i < count; i++) {
    const market = type === "g2";
    const participant = inventory.instances.length + 1;
    inventory.instances.push({
      instanceId: `fixture-${type}-${i+1}`, profile: ["banca","banca","ensaio"][i] ?? "public",
      deployer: { address: admin, keyRef: ref(1), nextNonce: String(nonce) },
      senderKeyRef: ref(100+participant),
      wallets: { sender: address(1000+participant), ...(market ? { approved: address(2000+participant) } : {}) },
      groups: { eurBaseAt: String(now-8n*86400n), usdBaseAt: String(now-8n*86400n) },
      validUntil: String(deadline+86400n),
      funding: { senderWei: market ? positiveMarket.sender : "299610000000000", sellerWei: market ? positiveMarket.seller : "0" },
      market: market ? { sellerKeyRef: ref(200+participant),
        reference: { id: hash(80+participant), rateMicros: "1100000", observedAt: String(now-86400n) },
        economics: { version: "1", cycleStartsAt: String(now-86400n), cycleDurationSeconds: "2592000", spreadBps: "100", earlyPenaltyBps: "100" },
      } : null,
    });
    nonce += market ? 26 : 24;
  }
  const snapshot = { schemaVersion:"1",chainId:"11155111",deadline:String(deadline),
    observed:{number:"100",hash:hash(100),timestamp:String(now),baseFeePerGas:"8",pendingBaseFeePerGas:"8"},
    deployers:[{address:admin,balanceWei:"1000000000000000000",blockNonce:"29",latestNonce:"29",pendingNonce:"29"}],
    reserved:{addresses:[address(4000)],groupIds:[hash(4000)],instanceIds:["existing"]},
    budgetReserveWei:controllerBudgetReserve,
  };
  const paths = { eligibilityRegistry:"EligibilityRegistry",policyRegistry:"PolicyRegistry",token:"RestrictedCurrency",market:"Market" };
  const index = Object.fromEntries(Object.entries(paths).map(([role,name])=>[role,join(frozenOut,`${name}.sol`,`${name}.json`)]));
  const [inventoryFile,indexFile,snapshotFile] = ["inventory.json","artifacts.json","snapshot.json"].map(name=>join(directory,name));
  const inventoryData=JSON.stringify(inventory);
  const snapshotData=JSON.stringify(snapshot);
  await Promise.all([
    writeFile(inventoryFile,inventoryData),writeFile(indexFile,JSON.stringify(index)),writeFile(snapshotFile,snapshotData),
  ]);
  const args=[inventoryFile,sha(inventoryData),indexFile,snapshotFile,sha(snapshotData)];
  const inputs=await readBatchInputs(...args);
  return { directory, inputs, paths:args };
}

for (const count of [4,6]) {
  test(`four/six disjoint instances per type: ${count}`, fixtureRequired, async t => {
    const {directory,inputs,paths}=await fixture(t,count);
    const batch=buildBatch({...inputs,budgetReserveWei:inputs.snapshot.budgetReserveWei});
    const { manifest }=batch;
    assert.deepEqual(manifest.distribution.G1,{total:count,public:count-3,banca:2,ensaio:1});
    assert.deepEqual(manifest.distribution.G2,manifest.distribution.G1);
    assert.equal(manifest.instances.length,count*2);
    const costs = Object.fromEntries(["G1","G2"].map(type=>[type,manifest.instances.filter(row=>row.type===type)
      .reduce((sum,row)=>sum+row.maxDebitWei,0n)]));
    assert.equal(costs.G1,BigInt(count)*5126356272279280n);
    assert.equal(costs.G2,BigInt(count)*15017681025283632n);
    assert.equal(manifest.totalMaxDebitWei,costs.G1+costs.G2);
    assert.equal(manifest.deployers[0].nextNonce,29n+BigInt(count)*50n);
    assert.ok(manifest.instances.slice(1).every((row,i)=>row.firstNonce===manifest.instances[i].lastNonce+1n));
    const all=[...batch.files.values()].map(JSON.parse);
    assert.ok(all.every(doc=>doc.status==="REVIEW_ONLY_UNSIGNED" && doc.revision.inventorySha256===paths[1]));
    assert.ok([...batch.files.values()].every(text=>!text.includes("key:")));
    const g2=all.find(doc=>doc.type==="G2");
    assert.equal(g2.operations[0].dependencies.length,1);
    assert.notEqual(g2.operations[0].dependencies[0].instanceId,g2.instanceId);
    assert.ok(all.every(doc=>doc.operations.every(op=>op.sha256===sha(JSON.stringify(op.envelope,null,2)+"\n") && op.envelope.type==="eip1559")));
    const output=join(directory,"envelopes");
    const digest=await writeBatch(output,batch);
    assert.equal(sha(await readFile(join(output,"batch.manifest.json"))),digest);
    assert.equal((await readdir(output)).length,count*2+2);
    await assert.rejects(writeBatch(output,batch),{code:"EEXIST"});
    if(process.env.S02_TEST_PROJECTION_DIR) {
      const target=process.env.S02_TEST_PROJECTION_DIR;
      for(const [pathname,name] of [[paths[0],"inventory"],[paths[2],"artifacts"],[paths[3],"snapshot"]]) {
        await writeFile(join(target,`synthetic-${count}-${name}.json`),await readFile(pathname),{flag:"wx"});
      }
      await writeFile(join(target,`projection-${count}.json`),JSON.stringify({status:"SYNTHETIC_COST_PROJECTION",
        distribution:manifest.distribution,costs,total:manifest.totalMaxDebitWei,operations:count*50},
      (_,v)=>typeof v==="bigint"?String(v):v,2)+"\n",{flag:"wx"});
    }
    t.diagnostic(JSON.stringify({ count,costs,total:manifest.totalMaxDebitWei,operations:count*50 },
      (_,value)=>typeof value==="bigint"?String(value):value));
  });
}

test("fails closed on inventory/snapshot substitution, expired groups or markets, overlap, nonce and balance", fixtureRequired, async t => {
  const {inputs,paths}=await fixture(t,4);
  await assert.rejects(readBatchInputs(paths[0],"1".repeat(64),...paths.slice(2)),/inventário diverge/);
  await assert.rejects(readBatchInputs(...paths.slice(0,4),"1".repeat(64)),/snapshot diverge/);
  const modify = apply => {
    const copy = structuredClone(inputs);
    apply(copy);
    return () => buildBatch({...copy,budgetReserveWei:copy.snapshot.budgetReserveWei});
  };
  assert.throws(modify(x=> { x.inventory.instances[0].validUntil=String(deadline); }), /Validade/);
  assert.throws(modify(x=> { x.inventory.instances.find(row=>row.market).market.economics.cycleDurationSeconds="172800"; }), /validade econômica/);
  assert.throws(modify(x=> { x.snapshot.reserved.addresses.push(x.inventory.instances[0].wallets.sender); }), /reservado/);
  assert.throws(modify(x=> { x.snapshot.reserved.addresses.push(admin); }), /reservado/);
  assert.throws(modify(x=> { x.inventory.instances[0].profile="public"; }), /dois|duas/);
  assert.throws(modify(x=> { x.snapshot.deployers[0].pendingNonce="30"; }), /pendente/);
  assert.throws(modify(x=> { x.snapshot.deployers[0].balanceWei="1"; }), /insuficiente/);
});
