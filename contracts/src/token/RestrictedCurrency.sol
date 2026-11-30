// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {TransferRules} from "../policy/TransferRules.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../registry/PolicyRegistry.sol";

contract RestrictedCurrency is ERC20 {
    struct Allocation {
        address wallet;
        uint256 amount;
    }

    EligibilityRegistry public immutable eligibilityRegistry;
    PolicyRegistry public immutable policyRegistry;
    EligibilityRegistry.Asset public immutable asset;
    uint256 public immutable fixedSupply;

    mapping(bytes32 groupId => uint256 atoms) public groupBalance;

    bool private bootstrapOpen;

    error InvalidRegistry();
    error EmptySupply();
    error SupplySealed();
    error UnlinkedBootstrapWallet(address wallet);
    error ZeroPolicyAmount();
    error TransferRestricted(
        TransferRules.Failure primaryFailure, uint256 failureMask, uint64 availableAt, uint256 maxIncomingAtoms
    );

    /// @notice Deploy EURf or USDf with a one-time list of allocations to linked wallets.
    /// @dev Bootstrap establishes the initial positions. A group can start above the cap, which limits later inflows.
    constructor(
        EligibilityRegistry eligibilityRegistry_,
        PolicyRegistry policyRegistry_,
        EligibilityRegistry.Asset asset_,
        Allocation[] memory allocations
    )
        ERC20(
            asset_ == EligibilityRegistry.Asset.EUR ? "EURf" : "USDf",
            asset_ == EligibilityRegistry.Asset.EUR ? "EURf" : "USDf"
        )
    {
        if (address(eligibilityRegistry_).code.length == 0 || address(policyRegistry_).code.length == 0) {
            revert InvalidRegistry();
        }

        eligibilityRegistry = eligibilityRegistry_;
        policyRegistry = policyRegistry_;
        asset = asset_;

        bootstrapOpen = true;
        for (uint256 i; i < allocations.length; ++i) {
            _mint(allocations[i].wallet, allocations[i].amount);
        }
        bootstrapOpen = false;

        fixedSupply = totalSupply();
        if (fixedSupply == 0) revert EmptySupply();
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Return the active policy decision for a positive amount. Check balance and allowance separately.
    function previewTransfer(address from, address to, uint256 amount)
        external
        view
        returns (TransferRules.Decision memory)
    {
        if (amount == 0) revert ZeroPolicyAmount();
        return _evaluateTransfer(from, to, amount, eligibilityRegistry.walletState(to).groupId);
    }

    /// @dev Zero transfers keep native ERC-20 semantics and leave group balances intact.
    /// Every positive transfer, including self-transfers and delegated transfers, checks the active policy.
    function _update(address from, address to, uint256 amount) internal override {
        if (to == address(0)) revert SupplySealed();
        if (from == address(0)) {
            if (!bootstrapOpen) revert SupplySealed();
            bytes32 bootstrapGroup = eligibilityRegistry.walletState(to).groupId;
            if (bootstrapGroup == bytes32(0)) revert UnlinkedBootstrapWallet(to);
            super._update(from, to, amount);
            groupBalance[bootstrapGroup] += amount;
            return;
        }

        if (amount == 0) {
            super._update(from, to, amount);
            return;
        }

        bytes32 toGroup = eligibilityRegistry.walletState(to).groupId;
        TransferRules.Decision memory decision = _evaluateTransfer(from, to, amount, toGroup);
        if (decision.failureMask != 0) {
            revert TransferRestricted(
                decision.primaryFailure, decision.failureMask, decision.availableAt, decision.maxIncomingAtoms
            );
        }

        bytes32 fromGroup = eligibilityRegistry.walletState(from).groupId;
        super._update(from, to, amount);
        if (fromGroup != toGroup) {
            groupBalance[fromGroup] -= amount;
            groupBalance[toGroup] += amount;
        }
    }

    function _evaluateTransfer(address from, address to, uint256 amount, bytes32 toGroup)
        private
        view
        returns (TransferRules.Decision memory)
    {
        return TransferRules.evaluate(
            eligibilityRegistry,
            policyRegistry,
            TransferRules.Transfer(asset, from, to, amount, balanceOf(from), groupBalance[toGroup], fixedSupply)
        );
    }
}
