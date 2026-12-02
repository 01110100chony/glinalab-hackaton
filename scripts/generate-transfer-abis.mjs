import { mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const outputs = {
  transfer: [
    ["eligibilityRegistryAbi", "EligibilityRegistry"],
    ["policyRegistryAbi", "PolicyRegistry"],
    ["restrictedCurrencyAbi", "RestrictedCurrency"],
  ],
  market: [["marketAbi", "Market"]],
  lens: [["marketLensAbi", "MarketLens"]],
  "backed-pilot": [["backedPilotTokenAbi", "BackedPilotToken"]],
};

for (const [file, contracts] of Object.entries(outputs)) {
  const output = new URL(`packages/chain/src/abi/${file}.ts`, root);
  const sections = await Promise.all(contracts.map(async ([name, contract]) => {
    const path = new URL(`contracts/out/${contract}.sol/${contract}.json`, root);
    const { abi } = JSON.parse(await readFile(path, "utf8"));
    if (!Array.isArray(abi) || abi.length === 0) throw new Error(`ABI Foundry ausente: ${contract}`);
    return `export const ${name} = ${JSON.stringify(abi, null, 2)} as const;`;
  }));
  const generated = [
    "// Gerado de artefatos Foundry por scripts/generate-transfer-abis.mjs.",
    ...sections,
  ].join("\n\n") + "\n";

  if (process.argv[2] === "--check") {
    const current = await readFile(output, "utf8");
    if (current.replaceAll("\r\n", "\n") !== generated) throw new Error(`ABI desatualizada: ${file}.ts`);
  } else {
    await mkdir(new URL("./", output), { recursive: true });
    await writeFile(output, generated);
  }
}
