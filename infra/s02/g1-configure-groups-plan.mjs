import { encodeFunctionData, keccak256 } from "viem";

// Reviewed proposal from g1-configure-review-sepolia.json, block 12242724.
const reviewed = [
  [true, 1, 32554n, 40693],
  [true, 2, 32554n, 40693],
  [false, 1, 32679n, 40849],
  [true, 3, 32554n, 40693],
  [true, 1, 32530n, 40663],
];
const validUntil = 1798608000n;
export const configurationCap = 20359103257456n;
// Confirmed reserve registration in docs/evidence/s02-g1.md.
export const finalRegistration = {
  hash: "0x3df9830a709647346e725ad07a418c277e0f3a18ac3de5a176e314e7f9ca146c",
  blockNumber: "12242720",
  blockHash: "0x115b2e6ecb210830fc0dff9b7cb596f3a4a9dd1de1419f1f4c66ed9e611e677c",
};

export function configurationSteps(plan, abi, registrations) {
  const steps = reviewed.map(([approved, jurisdiction, estimate, gas], index) => {
    const { id, groupId, eur, usd, envelope } = registrations[index];
    const order = 7 + index;
    const step = plan.steps[order - 1];
    const data = encodeFunctionData({ abi, functionName: "configureGroup", args: [groupId, approved, jurisdiction, validUntil] });
    const after = { approved, jurisdiction, validUntil, epoch: 2n };
    const expected = step.verify?.groupState;
    if (step.order !== order || step.id !== id.replace("register:", "configure:") ||
      step.functionName !== "configureGroup" || step.calldata !== data || step.calldataKeccak256 !== keccak256(data) ||
      step.dependsOn?.length !== 1 || step.dependsOn[0] !== id ||
      step.verify?.event !== "GroupConfigured" || step.verify.groupId !== groupId ||
      expected?.approved !== approved || expected?.jurisdiction !== jurisdiction ||
      expected?.validUntil !== String(validUntil) || expected?.epoch !== "2") {
      throw new Error("A configuração diverge da revisão do plano.");
    }
    return {
      id: step.id, order, groupId, eur, usd, after, estimate,
      envelope: { ...envelope, nonce: 9 + index, data, gas: String(gas) },
    };
  });
  const cap = steps.reduce((sum, { envelope }) => sum + BigInt(envelope.gas) * BigInt(envelope.maxFeePerGas), 0n);
  if (cap !== configurationCap) throw new Error("O teto combinado das configurações diverge da revisão.");
  return steps;
}
