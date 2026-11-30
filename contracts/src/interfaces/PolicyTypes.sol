// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

struct AssetPolicy {
    uint16 maxConcentrationBps;
    uint64 lockDurationSeconds;
}

struct PolicyConfig {
    uint16 formatVersion;
    AssetPolicy eur;
    AssetPolicy usd;
    uint16 allowedPairsMask;
}

struct PolicyRef {
    bytes32 configHash;
    uint64 activationEpoch;
}

struct SnapshotRef {
    uint64 blockNumber;
    bytes32 blockHash;
    uint64 blockTimestamp;
    bytes32 manifestHash;
}
