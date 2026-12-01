// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig, PolicyRef} from "../interfaces/PolicyTypes.sol";

contract PolicyRegistry {
    bytes32 public constant POLICY_DOMAIN = keccak256("LapLlace.PolicyConfig.v1");
    uint16 private constant UNKNOWN_JURISDICTION_BITS = 0x111f;

    struct Candidate {
        PolicyConfig config;
        bytes32 configHash;
        PolicyRef base;
        address proposer;
    }

    error Unauthorized();
    error InvalidConfig();
    error PolicyChanged();
    error UnknownCandidate();

    address public immutable proposer;
    PolicyRef private active;
    PolicyConfig private activeConfig;
    uint256 private candidateCount;
    mapping(uint256 => Candidate) private candidates;

    event PolicyProposed(uint256 indexed candidateId, bytes32 indexed configHash, address indexed proposedBy);

    constructor(address proposer_, PolicyConfig memory initialConfig) {
        if (proposer_ == address(0)) revert Unauthorized();
        proposer = proposer_;
        validateConfig(initialConfig);
        activeConfig = initialConfig;
        active = PolicyRef(hashConfig(initialConfig), 1);
    }

    function activePolicy() external view returns (PolicyRef memory) {
        return active;
    }

    function activePolicyConfig() external view returns (PolicyConfig memory, PolicyRef memory) {
        return (activeConfig, active);
    }

    function hashConfig(PolicyConfig memory config) public view returns (bytes32) {
        return keccak256(
            abi.encode(
                POLICY_DOMAIN,
                block.chainid,
                address(this),
                config.formatVersion,
                config.eur,
                config.usd,
                config.allowedPairsMask
            )
        );
    }

    function proposePolicy(PolicyConfig calldata config, PolicyRef calldata expectedBase)
        external
        returns (uint256 candidateId)
    {
        if (msg.sender != proposer) revert Unauthorized();
        _requireActive(expectedBase);
        validateConfig(config);

        candidateId = ++candidateCount;
        bytes32 configHash = hashConfig(config);
        candidates[candidateId] = Candidate(config, configHash, expectedBase, msg.sender);
        emit PolicyProposed(candidateId, configHash, msg.sender);
    }

    function candidate(uint256 candidateId) external view returns (Candidate memory result) {
        return _candidate(candidateId);
    }

    function _candidate(uint256 candidateId) internal view returns (Candidate memory result) {
        result = candidates[candidateId];
        if (result.proposer == address(0)) revert UnknownCandidate();
    }

    function _requireActive(PolicyRef memory expected) internal view {
        if (expected.configHash != active.configHash || expected.activationEpoch != active.activationEpoch) {
            revert PolicyChanged();
        }
    }

    /// @dev Only an extension that has verified authorization and an approved review should call this.
    function _activate(Candidate memory approved) internal returns (PolicyRef memory) {
        _requireActive(approved.base);
        activeConfig = approved.config;
        active = PolicyRef(approved.configHash, active.activationEpoch + 1);
        return active;
    }

    function validateConfig(PolicyConfig memory config) private pure {
        if (
            config.formatVersion != 1 || config.eur.maxConcentrationBps == 0 || config.eur.maxConcentrationBps > 10_000
                || config.usd.maxConcentrationBps == 0 || config.usd.maxConcentrationBps > 10_000
                || config.allowedPairsMask & UNKNOWN_JURISDICTION_BITS != 0
        ) revert InvalidConfig();
    }
}
