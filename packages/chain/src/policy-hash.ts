import { encodeAbiParameters, keccak256, parseAbiParameters, toHex } from "viem";
import { POLICY_DOMAIN_LABEL } from "@lapllace/contracts-api";
import type { Address, AssetPolicyJson, PolicyConfigJson } from "@lapllace/contracts-api";

const domain = keccak256(toHex(POLICY_DOMAIN_LABEL));
const policyParameters = parseAbiParameters(
  "bytes32, uint256, address, uint16, (uint16,uint64), (uint16,uint64), uint16",
);

function assetTuple(asset: AssetPolicyJson): readonly [number, bigint] {
  return [Number(asset.capBps), BigInt(asset.lockDurationSeconds)];
}

export function configHash(chainId: bigint, registry: Address, config: PolicyConfigJson) {
  return keccak256(encodeAbiParameters(policyParameters, [
    domain, chainId, registry, Number(config.formatVersion),
    assetTuple(config.eur), assetTuple(config.usd), Number(config.pairsMask),
  ]));
}
