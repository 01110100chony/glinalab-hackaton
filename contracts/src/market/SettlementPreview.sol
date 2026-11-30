// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig} from "../interfaces/PolicyTypes.sol";
import {TransferRules} from "../policy/TransferRules.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {RestrictedCurrency} from "../token/RestrictedCurrency.sol";
import {SettlementPlan} from "./SettlementPlan.sol";

library SettlementPreview {
    struct Position {
        uint256 balance;
        uint256 groupBalance;
        uint256 allowance;
    }

    struct Snapshot {
        // Indexed first by asset, then by party. Each of the three parties has a distinct group.
        Position[3][2] positions;
        TransferRules.TransferContext[3] contexts;
    }

    error BalanceTooLow(uint8 step, uint256 availableAtoms, uint256 requiredAtoms);
    error AllowanceTooLow(uint8 step, uint256 availableAtoms, uint256 requiredAtoms);
    error SettlementPolicyDenied(
        uint8 step,
        TransferRules.Failure primaryFailure,
        uint256 failureMask,
        uint64 availableAt,
        uint256 maxIncomingAtoms
    );

    function capture(
        EligibilityRegistry registry,
        RestrictedCurrency[2] memory tokens,
        address[3] memory wallets,
        bytes32[3] memory groups,
        SettlementPlan.Step[3] memory steps,
        address spender
    ) internal view returns (Snapshot memory snapshot) {
        uint256[2] memory supplies;
        for (uint256 asset; asset < tokens.length; ++asset) {
            RestrictedCurrency token = tokens[asset];
            supplies[asset] = token.fixedSupply();
            for (uint256 party; party < wallets.length; ++party) {
                snapshot.positions[asset][party] = Position(
                    token.balanceOf(wallets[party]),
                    token.groupBalance(groups[party]),
                    token.allowance(wallets[party], spender)
                );
            }
        }

        for (uint256 i; i < steps.length; ++i) {
            SettlementPlan.Step memory step = steps[i];
            TransferRules.Transfer memory movement = TransferRules.Transfer({
                asset: step.asset,
                from: wallets[step.from],
                to: wallets[step.to],
                amount: step.amount,
                fromBalance: 0,
                recipientGroupBalance: 0,
                fixedSupply: supplies[uint256(step.asset)]
            });
            snapshot.contexts[i] = TransferRules.collectContext(registry, movement);
        }
    }

    function run(PolicyConfig memory policy, Snapshot memory snapshot, SettlementPlan.Step[3] memory steps)
        internal
        pure
    {
        for (uint8 i; i < steps.length; ++i) {
            SettlementPlan.Step memory step = steps[i];
            uint256 asset = uint256(step.asset);
            Position memory from = snapshot.positions[asset][step.from];
            Position memory to = snapshot.positions[asset][step.to];

            if (step.amount > from.allowance) revert AllowanceTooLow(i, from.allowance, step.amount);
            TransferRules.TransferContext memory context = snapshot.contexts[i];
            context.movement.fromBalance = from.balance;
            context.movement.recipientGroupBalance = to.groupBalance;
            TransferRules.MaterialDecision memory decision = TransferRules.evaluate(policy, context);
            uint256 failures = decision.failureMask;
            // At zero fees, the treasury must remain eligible but there is no transfer to enforce.
            if (step.amount == 0) failures &= 0x0f;
            if (failures != 0) {
                revert SettlementPolicyDenied(
                    i, decision.primaryFailure, failures, decision.availableAt, decision.maxIncomingAtoms
                );
            }
            if (step.amount > from.balance) revert BalanceTooLow(i, from.balance, step.amount);
            if (step.amount == 0) continue;

            from.balance -= step.amount;
            from.groupBalance -= step.amount;
            if (from.allowance != type(uint256).max) from.allowance -= step.amount;
            to.balance += step.amount;
            to.groupBalance += step.amount;
            snapshot.positions[asset][step.from] = from;
            snapshot.positions[asset][step.to] = to;
        }
    }
}
