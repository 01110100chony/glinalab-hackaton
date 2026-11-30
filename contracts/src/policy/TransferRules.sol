// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../registry/PolicyRegistry.sol";
import {AssetPolicy, PolicyConfig, PolicyRef} from "../interfaces/PolicyTypes.sol";

library TransferRules {
    enum Failure {
        None,
        WalletSuspendedOrUnlinked,
        OriginNotApproved,
        RecipientNotApproved,
        ApprovalExpired,
        Jurisdiction,
        Lockup,
        Concentration
    }

    struct Transfer {
        EligibilityRegistry.Asset asset;
        address from;
        address to;
        uint256 amount;
        uint256 fromBalance;
        uint256 recipientGroupBalance;
        uint256 fixedSupply;
    }

    struct TransferContext {
        Transfer movement;
        EligibilityRegistry.WalletState from;
        EligibilityRegistry.WalletState to;
        EligibilityRegistry.GroupState origin;
        EligibilityRegistry.GroupState recipient;
        uint64 baseAt;
        uint256 timestamp;
    }

    struct MaterialDecision {
        uint256 failureMask;
        uint64 availableAt;
        uint256 maxIncomingAtoms;
        Failure primaryFailure;
    }

    struct Decision {
        uint256 failureMask;
        uint64 availableAt;
        uint256 maxIncomingAtoms;
        bytes32 configHash;
        uint64 activationEpoch;
        Failure primaryFailure;
    }

    error LockMaturityOutOfRange();

    function evaluate(EligibilityRegistry registry, PolicyRegistry policies, Transfer memory movement)
        internal
        view
        returns (Decision memory)
    {
        (PolicyConfig memory config, PolicyRef memory policy) = policies.activePolicyConfig();
        MaterialDecision memory result = evaluate(config, collectContext(registry, movement));
        return Decision(
            result.failureMask,
            result.availableAt,
            result.maxIncomingAtoms,
            policy.configHash,
            policy.activationEpoch,
            result.primaryFailure
        );
    }

    function collectContext(EligibilityRegistry registry, Transfer memory movement)
        internal
        view
        returns (TransferContext memory context)
    {
        context.movement = movement;
        context.from = registry.walletState(movement.from);
        context.to = registry.walletState(movement.to);
        context.origin = registry.groupState(context.from.groupId);
        context.recipient = registry.groupState(context.to.groupId);
        context.baseAt = registry.baseAt(context.from.groupId, movement.asset);
        context.timestamp = block.timestamp;
    }

    /// @dev Use a validated policy config and the snapshot for the transfer being evaluated.
    function evaluate(PolicyConfig memory config, TransferContext memory context)
        internal
        pure
        returns (MaterialDecision memory result)
    {
        Transfer memory movement = context.movement;
        EligibilityRegistry.WalletState memory from = context.from;
        EligibilityRegistry.WalletState memory to = context.to;
        EligibilityRegistry.GroupState memory origin = context.origin;
        EligibilityRegistry.GroupState memory recipient = context.recipient;

        if (from.groupId == 0 || to.groupId == 0 || from.suspended || to.suspended) record(result, 3);
        if (origin.epoch != 0 && !origin.approved) record(result, 0);
        if (recipient.epoch != 0 && !recipient.approved) record(result, 1);
        if (
            (origin.approved && context.timestamp >= origin.validUntil)
                || (recipient.approved && context.timestamp >= recipient.validUntil)
        ) record(result, 2);

        uint256 pairBit = uint256(origin.jurisdiction) * 4 + recipient.jurisdiction;
        if (origin.jurisdiction == 0 || recipient.jurisdiction == 0 || config.allowedPairsMask & (1 << pairBit) == 0) {
            record(result, 4);
        }

        AssetPolicy memory asset = movement.asset == EligibilityRegistry.Asset.EUR ? config.eur : config.usd;
        if (from.groupId != 0) {
            uint256 maturity = uint256(context.baseAt) + asset.lockDurationSeconds;
            if (maturity > type(uint64).max) revert LockMaturityOutOfRange();
            result.availableAt = uint64(maturity);
            if (context.timestamp < maturity) record(result, 5);
        }

        if (from.groupId != 0 && from.groupId == to.groupId) {
            result.maxIncomingAtoms = type(uint256).max;
        } else if (to.groupId != 0) {
            uint256 bps = asset.maxConcentrationBps;
            uint256 supply = movement.fixedSupply;
            // Split the product before multiplying so even a uint256 supply is safe.
            uint256 cap = (supply / 10_000) * bps + ((supply % 10_000) * bps) / 10_000;
            if (cap > movement.recipientGroupBalance) result.maxIncomingAtoms = cap - movement.recipientGroupBalance;
            if (movement.amount > result.maxIncomingAtoms) record(result, 6);
        }
    }

    function record(MaterialDecision memory result, uint8 bit) private pure {
        result.failureMask |= 1 << bit;
        if (result.primaryFailure != Failure.None) return;
        // Bits 0..2 follow the wallet failure in precedence despite their lower bit positions.
        result.primaryFailure = Failure(bit == 3 ? 1 : bit < 3 ? bit + 2 : bit + 1);
    }
}
