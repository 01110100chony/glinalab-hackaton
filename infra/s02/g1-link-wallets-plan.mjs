import { decodeFunctionData, encodeFunctionData, isAddressEqual, keccak256 } from "viem";
import { configurationSteps } from "./g1-configure-groups-plan.mjs";

const assignments = [
  ["sender", 0], ["approved", 1], ["approved-aux", 1], ["not-approved", 2],
  ["blocked-jurisdiction", 3], ["concentration-target", 4], ["concentration-aux", 4], ["reserve", 5],
];
export const linkCap = 243868439018944n;
export const finalConfiguration = {
  hash: "0xee31d0447c287660c507c9297e472a94d369a4ebd7467ca651c68d92e289d0c0",
  blockNumber: "12242794",
  blockHash: "0xfdb3d1c687b375bab417f0f26ad3ed9e7d5caaa806d852e9281ca31daceeecc9",
};

export function linkPhase(plan, abi, registrations) {
  const configurations = configurationSteps(plan, abi, registrations);
  const groups = [...configurations, registrations[5]];
  const wallets = new Set();
  const steps = assignments.map(([role, groupIndex], index) => {
    const order = 12 + index;
    const row = plan.steps[order - 1];
    const { functionName, args } = decodeFunctionData({ abi, data: row.calldata });
    const [wallet, groupId] = args;
    const group = groups[groupIndex];
    const gas = groupIndex === 4 ? 304813n : 304843n;
    const estimate = groupIndex === 4 ? 243850n : 243874n;
    const data = encodeFunctionData({ abi, functionName: "linkWallet", args: [wallet, groupId] });
    const dependencies = group.after ? [registrations[groupIndex].id, group.id] : [group.id];
    const binding = row.verify?.walletState;
    if (row.order !== order || row.id !== `link:${role}` || row.functionName !== "linkWallet" ||
      functionName !== "linkWallet" || data !== row.calldata || keccak256(data) !== row.calldataKeccak256 ||
      groupId !== group.groupId || row.verify?.event !== "WalletLinked" || !isAddressEqual(wallet, row.verify.wallet) ||
      binding?.groupId !== groupId || binding.suspended !== false || binding.epoch !== "1" ||
      JSON.stringify(row.dependsOn) !== JSON.stringify(dependencies) || wallets.has(wallet.toLowerCase())) {
      throw new Error("Vínculo diverge do plano revisado.");
    }
    wallets.add(wallet.toLowerCase());
    const { eur, usd, after, envelope } = group;
    return {
      id: row.id, order, wallet, groupId, eur, usd, after, estimate,
      envelope: { ...envelope, data, nonce: 14 + index, gas: gas.toString() },
    };
  });
  const total = steps.reduce((sum, { envelope }) => sum + BigInt(envelope.gas) * BigInt(envelope.maxFeePerGas), 0n);
  if (total !== linkCap) throw new Error("Teto dos vínculos diverge da revisão.");
  return { steps, cap: linkCap, anchor: { ...finalConfiguration, step: configurations.at(-1) }, groups };
}
