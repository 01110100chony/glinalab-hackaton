// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {AssetPolicy, PolicyConfig} from "../interfaces/PolicyTypes.sol";
import {TransferRules} from "../policy/TransferRules.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../registry/PolicyRegistry.sol";

/// @notice Isolated six-decimal pilot backed by declarations of a simulated custodian.
contract BackedPilotToken is ERC20 {
    struct Attestation {
        uint256 coverageAtoms;
        uint64 observedAt;
        uint64 validUntil;
        uint64 nonce;
    }

    error InvalidConfiguration();
    error Unauthorized();
    error InvalidAttestation();
    error MintPaused();
    error CoverageUnavailable();
    error InsufficientCoverage(uint256 supplyAtoms, uint256 mintAtoms, uint256 coverageAtoms);
    error IneligibleRecipient(address wallet);
    error MintConcentration(uint256 postMintGroupAtoms, uint256 capAtoms);
    error ZeroPolicyAmount();
    error BurnDisabled();
    error TransferRestricted(
        TransferRules.Failure primaryFailure, uint256 failureMask, uint64 availableAt, uint256 maxIncomingAtoms
    );

    event CoverageAttested(uint64 indexed nonce, uint256 coverageAtoms, uint64 observedAt, uint64 validUntil);
    event MintPauseChanged(bool paused);

    EligibilityRegistry public immutable eligibilityRegistry;
    PolicyRegistry public immutable policyRegistry;
    EligibilityRegistry.Asset public immutable asset;
    address public immutable custodian;
    address public immutable minter;
    Attestation public attestation;
    bool public mintPaused;
    mapping(bytes32 groupId => uint256 atoms) public groupBalance;

    constructor(
        EligibilityRegistry eligibilityRegistry_,
        PolicyRegistry policyRegistry_,
        EligibilityRegistry.Asset asset_,
        address custodian_,
        address minter_
    ) ERC20("Synthetic Backing Pilot", "PILOT") {
        if (
            address(eligibilityRegistry_).code.length == 0 || address(policyRegistry_).code.length == 0
                || custodian_ == address(0) || minter_ == address(0) || custodian_ == minter_
        ) revert InvalidConfiguration();
        eligibilityRegistry = eligibilityRegistry_;
        policyRegistry = policyRegistry_;
        asset = asset_;
        custodian = custodian_;
        minter = minter_;
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }

    /// @notice Record the latest synthetic declaration, including reductions and zero coverage.
    function attest(uint256 coverageAtoms, uint64 observedAt, uint64 validUntil, uint64 nonce) external {
        if (msg.sender != custodian) revert Unauthorized();
        Attestation memory previous = attestation;
        if (
            observedAt == 0 || observedAt < previous.observedAt || observedAt > block.timestamp
                || validUntil <= block.timestamp || uint256(nonce) != uint256(previous.nonce) + 1
        ) revert InvalidAttestation();
        attestation = Attestation(coverageAtoms, observedAt, validUntil, nonce);
        emit CoverageAttested(nonce, coverageAtoms, observedAt, validUntil);
    }

    function setMintPaused(bool paused) external {
        if (msg.sender != eligibilityRegistry.administrator()) revert Unauthorized();
        mintPaused = paused;
        emit MintPauseChanged(paused);
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    function previewTransfer(address from, address to, uint256 amount)
        external
        view
        returns (TransferRules.Decision memory)
    {
        if (amount == 0) revert ZeroPolicyAmount();
        return _evaluateTransfer(from, to, amount, eligibilityRegistry.walletState(to).groupId);
    }

    function _update(address from, address to, uint256 amount) internal override {
        if (to == address(0)) revert BurnDisabled();
        if (from == address(0)) {
            bytes32 group = _checkMint(to, amount);
            super._update(from, to, amount);
            groupBalance[group] += amount;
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

    function _checkMint(address to, uint256 amount) private view returns (bytes32) {
        if (msg.sender != minter) revert Unauthorized();
        if (amount == 0) revert ZeroPolicyAmount();
        if (mintPaused) revert MintPaused();
        Attestation memory current = attestation;
        if (current.nonce == 0 || block.timestamp >= current.validUntil) revert CoverageUnavailable();
        uint256 supply = totalSupply();
        uint256 coverage = current.coverageAtoms;
        if (supply > coverage || amount > coverage - supply) revert InsufficientCoverage(supply, amount, coverage);

        EligibilityRegistry.WalletState memory wallet = eligibilityRegistry.walletState(to);
        EligibilityRegistry.GroupState memory group = eligibilityRegistry.groupState(wallet.groupId);
        if (
            wallet.groupId == bytes32(0) || wallet.suspended || !group.approved || group.jurisdiction == 0
                || block.timestamp >= group.validUntil
        ) revert IneligibleRecipient(to);
        (PolicyConfig memory config,) = policyRegistry.activePolicyConfig();
        AssetPolicy memory limits = asset == EligibilityRegistry.Asset.EUR ? config.eur : config.usd;
        uint256 cap = Math.mulDiv(supply + amount, limits.maxConcentrationBps, 10_000);
        uint256 groupAtoms = groupBalance[wallet.groupId] + amount;
        if (groupAtoms > cap) revert MintConcentration(groupAtoms, cap);
        return wallet.groupId;
    }

    function _evaluateTransfer(address from, address to, uint256 amount, bytes32 toGroup)
        private
        view
        returns (TransferRules.Decision memory)
    {
        // Unlike the live currencies, this pilot's denominator is the current issued supply.
        return TransferRules.evaluate(
            eligibilityRegistry,
            policyRegistry,
            TransferRules.Transfer(asset, from, to, amount, balanceOf(from), groupBalance[toGroup], totalSupply())
        );
    }
}
