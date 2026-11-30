// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {MarketLens} from "../../src/lens/MarketLens.sol";
import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {SettlementPreview} from "../../src/market/SettlementPreview.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {MarketFixture} from "./Pricing.t.sol";

interface PolicyComparisonVm {
    function mockCall(address target, bytes calldata data, bytes calldata returned) external;
}

contract PolicyComparisonTest is MarketFixture {
    function testIdenticalPoliciesUseIndependentOverlaysAndMatchSettlement() public {
        MarketLens lens = new MarketLens(market);
        (uint256 id, uint256 proposal, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        (MarketLens.TradePreview memory left, MarketLens.TradePreview memory right) =
            lens.compareTrade(config, id, proposal);
        require(left.materialAllowed && right.materialAllowed && left.failedStep == 255 && right.failedStep == 255);
        require(left.blockNumber == right.blockNumber && left.blockTimestamp == right.blockTimestamp);
        require(left.blockNumber == block.number && left.blockTimestamp == block.timestamp);
        require(left.evaluatedConfigHash == active.configHash && right.evaluatedConfigHash == active.configHash);
        require(!left.requiresReconsent && !right.requiresReconsent);
        require(left.steps[0].amount == AMOUNT && left.steps[1].amount == SELLER_NET);
        require(left.steps[2].amount == TREASURY_ATOMS);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == GROSS);
        accept(id, proposal, termsHash);
        require(market.offerStatus(id) == MarketBook.OfferStatus.Settled);
        require(usd.balanceOf(TREASURY) == 15_000_000 + TREASURY_ATOMS);
    }

    function testAffordableLegsIndividuallyStillFailSequentiallyAndRollBack() public {
        uint256 available = 31_700_000;
        seed(CYCLE_START, available, 15_000_000);
        MarketLens lens = new MarketLens(market);
        (uint256 id, uint256 proposal, bytes32 termsHash) = canonicalProposal();
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        require(available > SELLER_NET && available > TREASURY_ATOMS);
        require(usd.previewTransfer(BUYER, SELLER, SELLER_NET).failureMask == 0);
        require(usd.previewTransfer(BUYER, TREASURY, TREASURY_ATOMS).failureMask == 0);

        approve(AMOUNT, available);
        (MarketLens.TradePreview memory left, MarketLens.TradePreview memory right) =
            lens.compareTrade(config, id, proposal);
        require(!left.materialAllowed && !right.materialAllowed && left.failedStep == 2 && right.failedStep == 2);
        require(left.failure == MarketLens.MaterialFailure.Allowance && left.availableAtoms == available - SELLER_NET);
        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.AllowanceTooLow.selector, uint8(2), left.availableAtoms, left.requiredAtoms
            )
        );
        accept(id, proposal, termsHash);

        approve(AMOUNT, GROSS);
        left = lens.previewTrade(config, id, proposal);
        require(!left.materialAllowed && left.failedStep == 2 && left.failure == MarketLens.MaterialFailure.Balance);
        require(left.availableAtoms == available - SELLER_NET && left.requiredAtoms == TREASURY_ATOMS);
        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.BalanceTooLow.selector, uint8(2), left.availableAtoms, left.requiredAtoms
            )
        );
        accept(id, proposal, termsHash);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.balanceOf(BUYER) == available);
        require(usd.allowance(BUYER, address(market)) == GROSS);
        require(market.offerStatus(id) == MarketBook.OfferStatus.Open);
    }

    function testTreasuryPolicyAndConsentAreIndependent() public {
        seed(CYCLE_START, 100_000_000, 49_500_000);
        MarketLens lens = new MarketLens(market);
        (uint256 id, uint256 proposal, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, type(uint256).max);
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        config.usd.maxConcentrationBps = 2600;
        (MarketLens.TradePreview memory left, MarketLens.TradePreview memory right) =
            lens.compareTrade(config, id, proposal);
        require(!left.materialAllowed && left.failedStep == 2 && left.failure == MarketLens.MaterialFailure.Policy);
        require(left.decision.primaryFailure == TransferRules.Failure.Concentration && left.decision.failureMask == 64);
        require(left.decision.maxIncomingAtoms == 500_000 && left.decision.availableAt == CYCLE_START + 7 days);
        require(right.materialAllowed && right.requiresReconsent && !left.requiresReconsent);
        require(
            right.evaluatedConfigHash == policies.hashConfig(config) && right.evaluatedConfigHash != active.configHash
        );
        require(right.observedActive.configHash == active.configHash && right.observedActive.activationEpoch == 1);
        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.SettlementPolicyDenied.selector,
                left.failedStep,
                left.decision.primaryFailure,
                left.decision.failureMask,
                left.decision.availableAt,
                left.decision.maxIncomingAtoms
            )
        );
        accept(id, proposal, termsHash);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == type(uint256).max);

        config = PolicyConfig(1, AssetPolicy(2500, 7 days), AssetPolicy(2600, 6 days), 1632);
        registry.setWalletSuspended(TREASURY, true);
        right = lens.previewTrade(config, id, proposal);
        require(!right.materialAllowed && right.failedStep == 2 && right.decision.failureMask == 8);
        require(right.administrativeCode == MarketLens.AdministrativeCode.EligibilityChanged);
        registry.setWalletSuspended(TREASURY, false);
        right = lens.previewTrade(config, id, proposal);
        require(right.materialAllowed && right.requiresReconsent);
        require(right.administrativeCode == MarketLens.AdministrativeCode.EligibilityChanged);
        VM.expectRevert(Market.EligibilityChanged.selector);
        accept(id, proposal, termsHash);
        require(
            usd.balanceOf(TREASURY) == 49_500_000
                && market.proposalStatus(id, proposal) == MarketBook.ProposalStatus.Live
        );
    }

    function testInvalidCandidateAndTerminalProposalAreReportedSeparately() public {
        MarketLens lens = new MarketLens(market);
        (uint256 id, uint256 proposal,) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        config.allowedPairsMask |= 1;
        VM.expectRevert(MarketLens.InvalidCandidate.selector);
        lens.previewTrade(config, id, proposal);
        (config,) = policies.activePolicyConfig();
        VM.prank(BUYER);
        market.withdrawProposal(id, proposal);
        MarketLens.TradePreview memory result = lens.previewTrade(config, id, proposal);
        require(result.materialAllowed && result.administrativeCode == MarketLens.AdministrativeCode.ProposalTerminal);
    }

    function testIdenticalHashWithNewPolicyEpochStillRequiresConsent() public {
        MarketLens lens = new MarketLens(market);
        (uint256 id, uint256 proposal, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        PolicyRef memory reactivated = PolicyRef(active.configHash, active.activationEpoch + 2);
        // P12 activation is outside this scope. Model its observed A -> B -> A ref at the registry boundary.
        PolicyComparisonVm(address(VM))
            .mockCall(address(policies), abi.encodeCall(policies.activePolicy, ()), abi.encode(reactivated));
        PolicyComparisonVm(address(VM))
            .mockCall(
                address(policies), abi.encodeCall(policies.activePolicyConfig, ()), abi.encode(config, reactivated)
            );
        (MarketLens.TradePreview memory left, MarketLens.TradePreview memory right) =
            lens.compareTrade(config, id, proposal);
        require(left.materialAllowed && right.materialAllowed && left.requiresReconsent && right.requiresReconsent);
        require(left.administrativeCode == MarketLens.AdministrativeCode.PolicyChanged);
        require(right.observedActive.activationEpoch == reactivated.activationEpoch);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        accept(id, proposal, termsHash);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == GROSS);
    }
}
