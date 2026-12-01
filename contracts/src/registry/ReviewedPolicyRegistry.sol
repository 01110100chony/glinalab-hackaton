// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig, PolicyRef} from "../interfaces/PolicyTypes.sol";
import {PolicyRegistry} from "./PolicyRegistry.sol";

/// @notice Opt-in registry with immutable operator roles and explicit approval before activation.
contract ReviewedPolicyRegistry is PolicyRegistry {
    struct SnapshotRef {
        uint64 blockNumber;
        bytes32 blockHash;
        uint64 blockTimestamp;
        bytes32 manifestHash;
    }

    struct Review {
        uint256 candidateId;
        bytes32 configHash;
        PolicyRef base;
        bytes32 reportHash;
        SnapshotRef snapshot;
        address reviewedBy;
        uint256 reviewedAt;
    }

    address public immutable reviewer;
    address public immutable activator;
    uint256 private reviewCount;
    mapping(uint256 => Review) private reviews;

    error SelfReviewForbidden();
    error InvalidEvidenceReference();
    error ReviewMismatch();

    event PolicyReviewed(
        uint256 indexed reviewId,
        uint256 indexed candidateId,
        address indexed reviewedBy,
        bytes32 configHash,
        PolicyRef base,
        bytes32 reportHash,
        SnapshotRef snapshot,
        uint256 reviewedAt
    );
    event PolicyActivated(
        uint256 indexed candidateId,
        uint256 indexed reviewId,
        address indexed activatedBy,
        address reviewedBy,
        PolicyRef previous,
        PolicyRef current,
        bytes32 reportHash,
        uint256 activatedAt
    );

    constructor(address proposer_, address reviewer_, address activator_, PolicyConfig memory initialConfig)
        PolicyRegistry(proposer_, initialConfig)
    {
        if (reviewer_ == address(0) || activator_ == address(0)) revert Unauthorized();
        reviewer = reviewer_;
        activator = activator_;
    }

    /// @notice Record explicit reviewer approval. The references attest approval, not successful tests.
    function reviewPolicy(
        uint256 candidateId,
        bytes32 reportHash,
        SnapshotRef calldata snapshot,
        PolicyRef calldata expectedBase
    ) external returns (uint256 reviewId) {
        if (msg.sender != reviewer) revert Unauthorized();
        Candidate memory proposal = _candidate(candidateId);
        if (msg.sender == proposal.proposer) revert SelfReviewForbidden();
        _requireActive(expectedBase);
        _requireActive(proposal.base);
        if (
            reportHash == bytes32(0) || snapshot.blockHash == bytes32(0) || snapshot.manifestHash == bytes32(0)
                || snapshot.blockNumber >= block.number || snapshot.blockTimestamp == 0
                || snapshot.blockTimestamp > block.timestamp
        ) revert InvalidEvidenceReference();

        reviewId = ++reviewCount;
        reviews[reviewId] =
            Review(candidateId, proposal.configHash, proposal.base, reportHash, snapshot, msg.sender, block.timestamp);
        emit PolicyReviewed(
            reviewId, candidateId, msg.sender, proposal.configHash, proposal.base, reportHash, snapshot, block.timestamp
        );
    }

    function review(uint256 reviewId) external view returns (Review memory result) {
        result = reviews[reviewId];
        if (result.reviewedBy == address(0)) revert ReviewMismatch();
    }

    function activatePolicy(uint256 candidateId, uint256 reviewId, PolicyRef calldata expectedActive)
        external
        returns (PolicyRef memory current)
    {
        if (msg.sender != activator) revert Unauthorized();
        _requireActive(expectedActive);
        Candidate memory proposal = _candidate(candidateId);
        Review storage approval = reviews[reviewId];
        if (
            approval.reviewedBy != reviewer || approval.candidateId != candidateId
                || approval.configHash != proposal.configHash || approval.base.configHash != proposal.base.configHash
                || approval.base.activationEpoch != proposal.base.activationEpoch
        ) revert ReviewMismatch();

        current = _activate(proposal);
        emit PolicyActivated(
            candidateId,
            reviewId,
            msg.sender,
            approval.reviewedBy,
            proposal.base,
            current,
            approval.reportHash,
            block.timestamp
        );
    }
}
