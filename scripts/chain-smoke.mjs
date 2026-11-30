import { createPublicClient, http, isAddress } from "viem";
import { sepolia } from "viem/chains";

const url = process.env.SEPOLIA_RPC_URL;
const address = process.env.SEPOLIA_SMOKE_CONTRACT_ADDRESS;
if (!url) throw new Error("Configure SEPOLIA_RPC_URL para executar o smoke.");
if (address && !isAddress(address)) throw new Error("Endereço de probe inválido.");

try {
  const client = createPublicClient({ chain: sepolia, transport: http(url, { timeout: 8000, retryCount: 0 }) });
  const chainId = await client.getChainId();
  if (chainId !== sepolia.id) throw new Error("chainId não corresponde à Sepolia");
  const block = await client.getBlock();
  const evidence = { mode: "rpc-read", chainId, blockNumber: block.number.toString(), blockHash: block.hash };
  if (address) {
    const result = await client.readContract({
      address,
      abi: [{ type: "function", name: "atomScale", stateMutability: "pure", inputs: [], outputs: [{ type: "uint256" }] }],
      functionName: "atomScale",
      blockNumber: block.number,
    });
    if (result !== 1_000_000n) throw new Error("Probe retornou escala incorreta");
    Object.assign(evidence, { mode: "eth_call", address, atomScale: result.toString() });
  }
  console.log(JSON.stringify(evidence));
} catch {
  console.error("Smoke Sepolia falhou ao verificar rede, bloco ou probe. URL privada omitida.");
  process.exitCode = 1;
}
