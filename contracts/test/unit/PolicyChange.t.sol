// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {MarketLens} from "../../src/lens/MarketLens.sol";
import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {SettlementPreview} from "../../src/market/SettlementPreview.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {ReviewedPolicyRegistry} from "../../src/registry/ReviewedPolicyRegistry.sol";
import {MarketFixture} from "./Pricing.t.sol";

interface PolicyChangeVm {
    function roll(uint256 number) external;
}

contract PolicyChangeTest is MarketFixture {
    address private constant REVIEWER = address(0x7001);
    address private constant ACTIVATOR = address(0x7002);
    bytes32 private constant REPORT = keccak256("reviewed artifact");

    function makePolicyRegistry(PolicyConfig memory config) internal override returns (PolicyRegistry) {
        return new ReviewedPolicyRegistry(address(this), REVIEWER, ACTIVATOR, config);
    }

    function snapshot() private returns (ReviewedPolicyRegistry.SnapshotRef memory) {
        PolicyChangeVm(address(VM)).roll(100);
        return
            ReviewedPolicyRegistry.SnapshotRef(99, keccak256("block"), uint64(block.timestamp), keccak256("manifest"));
    }

    function reviewCandidate(uint256 candidateId, PolicyRef memory base) private returns (uint256) {
        ReviewedPolicyRegistry.SnapshotRef memory evidence = snapshot();
        VM.prank(REVIEWER);
        return ReviewedPolicyRegistry(address(policies)).reviewPolicy(candidateId, REPORT, evidence, base);
    }

    function activateConfig(PolicyConfig memory config, PolicyRef memory base) private returns (PolicyRef memory) {
        uint256 candidateId = policies.proposePolicy(config, base);
        uint256 reviewId = reviewCandidate(candidateId, base);
        VM.prank(ACTIVATOR);
        return ReviewedPolicyRegistry(address(policies)).activatePolicy(candidateId, reviewId, base);
    }

    function testRoleSeparationAndNoSelfReview() public {
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        ReviewedPolicyRegistry.SnapshotRef memory evidence = snapshot();
        VM.prank(REVIEWER);
        VM.expectRevert(PolicyRegistry.Unauthorized.selector);
        policies.proposePolicy(config, active);
        uint256 candidateId = policies.proposePolicy(config, active);
        VM.prank(SELLER);
        VM.expectRevert(PolicyRegistry.Unauthorized.selector);
        target.reviewPolicy(candidateId, REPORT, evidence, active);
        uint256 reviewId = reviewCandidate(candidateId, active);
        VM.prank(REVIEWER);
        VM.expectRevert(PolicyRegistry.Unauthorized.selector);
        target.activatePolicy(candidateId, reviewId, active);

        ReviewedPolicyRegistry mixed = new ReviewedPolicyRegistry(address(this), address(this), ACTIVATOR, config);
        PolicyRef memory base = mixed.activePolicy();
        candidateId = mixed.proposePolicy(config, base);
        VM.expectRevert(ReviewedPolicyRegistry.SelfReviewForbidden.selector);
        mixed.reviewPolicy(candidateId, REPORT, evidence, base);
    }

    function testReviewBindsImmutableCandidateAndArtifactAndCannotBeReused() public {
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        config.eur.maxConcentrationBps = 1000;
        uint256 candidateId = policies.proposePolicy(config, active);
        bytes32 hash = policies.hashConfig(config);
        uint256 parallelId = policies.proposePolicy(config, active);
        uint256 reviewId = reviewCandidate(candidateId, active);
        ReviewedPolicyRegistry.Review memory proof = target.review(reviewId);
        require(proof.reviewedBy == REVIEWER && proof.reportHash == REPORT && proof.snapshot.blockNumber == 99);
        require(proof.reviewedAt == block.timestamp);
        require(proof.candidateId == candidateId && proof.configHash == hash && proof.base.activationEpoch == 1);
        require(policies.candidate(candidateId).config.eur.maxConcentrationBps == 1000);

        VM.prank(ACTIVATOR);
        VM.expectRevert(ReviewedPolicyRegistry.ReviewMismatch.selector);
        target.activatePolicy(parallelId, reviewId, active);
        VM.prank(ACTIVATOR);
        VM.expectRevert(ReviewedPolicyRegistry.ReviewMismatch.selector);
        target.activatePolicy(candidateId, 0, active);
        uint256 parallelReview = reviewCandidate(parallelId, active);
        VM.prank(ACTIVATOR);
        PolicyRef memory changed = target.activatePolicy(candidateId, reviewId, active);
        require(changed.configHash == hash && changed.activationEpoch == 2);
        VM.prank(ACTIVATOR);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.activatePolicy(parallelId, parallelReview, changed);
        ReviewedPolicyRegistry.SnapshotRef memory evidence = snapshot();
        VM.prank(REVIEWER);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.reviewPolicy(parallelId, REPORT, evidence, changed);
        require(target.review(reviewId).reportHash == REPORT);
    }

    function testReviewRejectsMissingEvidenceAndStaleEpoch() public {
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        uint256 candidateId = policies.proposePolicy(config, active);
        ReviewedPolicyRegistry.SnapshotRef memory evidence = snapshot();
        VM.prank(REVIEWER);
        VM.expectRevert(ReviewedPolicyRegistry.InvalidEvidenceReference.selector);
        target.reviewPolicy(candidateId, bytes32(0), evidence, active);
        VM.prank(REVIEWER);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.reviewPolicy(candidateId, REPORT, evidence, PolicyRef(active.configHash, 2));
        uint256 reviewId = reviewCandidate(candidateId, active);
        VM.prank(ACTIVATOR);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.activatePolicy(candidateId, reviewId, PolicyRef(active.configHash, 2));
        require(policies.activePolicy().activationEpoch == 1);
    }

    function testDifferentialAndRealReturnToPriorHashRequireNewConsent() public {
        MarketLens lens = new MarketLens(market);
        (uint256 first, uint256 proposal, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory original,) = policies.activePolicyConfig();
        (PolicyConfig memory strict,) = policies.activePolicyConfig();
        strict.eur.maxConcentrationBps = 1000;
        {
            (MarketLens.TradePreview memory oldResult, MarketLens.TradePreview memory strictResult) =
                lens.compareTrade(strict, first, proposal);
            require(oldResult.materialAllowed && !strictResult.materialAllowed && strictResult.failedStep == 0);
            require(strictResult.requiresReconsent && !oldResult.requiresReconsent);
        }
        PolicyRef memory changed = activateConfig(strict, active);
        require(eur.previewTransfer(SELLER, BUYER, AMOUNT).failureMask == 64);

        PolicyRef memory restored = activateConfig(original, changed);
        require(restored.configHash == active.configHash && restored.activationEpoch == 3);
        MarketLens.TradePreview memory restoredResult = lens.previewTrade(original, first, proposal);
        require(restoredResult.materialAllowed && restoredResult.requiresReconsent);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        accept(first, proposal, termsHash);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == GROSS);
        require(market.offerStatus(first) == MarketBook.OfferStatus.Open);

        active = restored;
        (uint256 renewed, uint256 newProposal, bytes32 newTerms) = canonicalProposal();
        accept(renewed, newProposal, newTerms);
        require(market.offerStatus(renewed) == MarketBook.OfferStatus.Settled);
    }

    function testDemoMixedPolicyImpactAndStaleConsentAfterReviewedActivation() public {
        uint256 smallAmount = 5_000_000;
        uint256 small = offer(smallAmount, OFFER_EXPIRY);
        uint256 smallProposal = propose(small, BUYER, BID_RATE, BUYER_EXPIRY);
        (uint256 large, uint256 largeProposal,) = canonicalProposal();
        approve(AMOUNT, GROSS);
        MarketLens lens = new MarketLens(market);
        (PolicyConfig memory candidate,) = policies.activePolicyConfig();
        candidate.eur.maxConcentrationBps = 1000;

        MarketLens.TradePreview memory denied;
        {
            (MarketLens.TradePreview memory live, MarketLens.TradePreview memory next) =
                lens.compareTrade(candidate, small, smallProposal);
            require(live.materialAllowed && next.materialAllowed && next.failedStep == type(uint8).max);
            require(!live.requiresReconsent && next.requiresReconsent && next.decision.failureMask == 0);
            (MarketLens.TradePreview memory liveLarge, MarketLens.TradePreview memory nextLarge) =
                lens.compareTrade(candidate, large, largeProposal);
            require(liveLarge.materialAllowed && !nextLarge.materialAllowed && nextLarge.failedStep == 0);
            require(nextLarge.decision.failureMask == 64 && nextLarge.decision.maxIncomingAtoms == 10_000_000);
            require(nextLarge.decision.primaryFailure == TransferRules.Failure.Concentration);
            require(live.blockNumber == nextLarge.blockNumber && live.blockTimestamp == nextLarge.blockTimestamp);
            require(next.evaluatedConfigHash == nextLarge.evaluatedConfigHash);
            denied = nextLarge;
        }

        active = activateConfig(candidate, active);
        require(active.activationEpoch == 2 && active.configHash == denied.evaluatedConfigHash);
        MarketLens.TradePreview memory stale = lens.previewTrade(candidate, small, smallProposal);
        require(stale.materialAllowed && stale.requiresReconsent && stale.decision.failureMask == 0);
        require(stale.administrativeCode == MarketLens.AdministrativeCode.PolicyChanged);
        MarketBook.Proposal memory existing = market.getProposal(small, smallProposal);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        accept(small, smallProposal, existing.terms.termsHash);

        TransferRules.Decision memory direct = eur.previewTransfer(SELLER, BUYER, AMOUNT);
        require(
            direct.failureMask == denied.decision.failureMask && direct.primaryFailure == denied.decision.primaryFailure
        );
        require(
            direct.maxIncomingAtoms == denied.decision.maxIncomingAtoms
                && direct.availableAt == denied.decision.availableAt
        );
        require(eur.previewTransfer(SELLER, BUYER, smallAmount).failureMask == 0);
        {
            (uint256 fresh, uint256 proposal, bytes32 terms) = canonicalProposal();
            VM.expectRevert(
                abi.encodeWithSelector(
                    SettlementPreview.SettlementPolicyDenied.selector,
                    denied.failedStep,
                    direct.primaryFailure,
                    direct.failureMask,
                    direct.availableAt,
                    direct.maxIncomingAtoms
                )
            );
            accept(fresh, proposal, terms);
            require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == GROSS);
        }
        uint256 renewed = offer(smallAmount, OFFER_EXPIRY);
        uint256 newProposal = propose(renewed, BUYER, BID_RATE, BUYER_EXPIRY);
        accept(renewed, newProposal, market.getProposal(renewed, newProposal).terms.termsHash);
        require(market.offerStatus(renewed) == MarketBook.OfferStatus.Settled);
    }

    function testReturningToSameHashDoesNotReviveConsumedOrUnusedReviews() public {
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        (PolicyConfig memory original,) = policies.activePolicyConfig();
        (PolicyConfig memory strict,) = policies.activePolicyConfig();
        strict.eur.maxConcentrationBps = 1000;
        uint256 first = policies.proposePolicy(strict, active);
        uint256 competing = policies.proposePolicy(strict, active);
        uint256 firstReview = reviewCandidate(first, active);
        uint256 competingReview = reviewCandidate(competing, active);
        VM.prank(ACTIVATOR);
        PolicyRef memory changed = target.activatePolicy(first, firstReview, active);
        PolicyRef memory restored = activateConfig(original, changed);
        require(restored.configHash == active.configHash && restored.activationEpoch == 3);

        VM.prank(ACTIVATOR);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.activatePolicy(first, firstReview, restored);
        VM.prank(ACTIVATOR);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.activatePolicy(competing, competingReview, restored);
        require(target.review(firstReview).base.activationEpoch == 1);
        require(target.review(competingReview).base.activationEpoch == 1);
        require(policies.activePolicy().activationEpoch == 3);

        PolicyRef memory renewed = activateConfig(strict, restored);
        require(renewed.configHash == changed.configHash && renewed.activationEpoch == 4);
    }

    function testSameConfigActivationInvalidatesAlternateReviewAndPriorConsent() public {
        MarketLens lens = new MarketLens(market);
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        (uint256 offerId, uint256 proposalId, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory config, PolicyRef memory base) = policies.activePolicyConfig();
        uint256 candidateId = policies.proposePolicy(config, base);
        uint256 firstReview = reviewCandidate(candidateId, base);
        uint256 alternateReview = reviewCandidate(candidateId, base);
        require(firstReview != alternateReview && target.review(alternateReview).base.activationEpoch == 1);

        VM.prank(ACTIVATOR);
        active = target.activatePolicy(candidateId, firstReview, base);
        require(active.configHash == base.configHash && active.activationEpoch == 2);
        VM.prank(ACTIVATOR);
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        target.activatePolicy(candidateId, alternateReview, active);
        require(policies.activePolicy().activationEpoch == 2);

        MarketLens.TradePreview memory result = lens.previewTrade(config, offerId, proposalId);
        require(result.materialAllowed && result.requiresReconsent);
        require(result.administrativeCode == MarketLens.AdministrativeCode.PolicyChanged);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        accept(offerId, proposalId, termsHash);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.allowance(BUYER, address(market)) == GROSS);
    }

    function testEligibilityChangeBetweenReviewAndActivationRemainsIndependent() public {
        ReviewedPolicyRegistry target = ReviewedPolicyRegistry(address(policies));
        MarketLens lens = new MarketLens(market);
        (uint256 offerId, uint256 proposalId, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        config.usd.maxConcentrationBps = 2600;
        uint256 candidateId = policies.proposePolicy(config, active);
        uint256 reviewId = reviewCandidate(candidateId, active);
        registry.setWalletSuspended(TREASURY, true);
        registry.setWalletSuspended(TREASURY, false);

        {
            (MarketLens.TradePreview memory live, MarketLens.TradePreview memory proposed) =
                lens.compareTrade(config, offerId, proposalId);
            require(live.materialAllowed && proposed.materialAllowed);
            require(live.administrativeCode == MarketLens.AdministrativeCode.EligibilityChanged);
            require(proposed.administrativeCode == live.administrativeCode && proposed.requiresReconsent);
            require(live.observedActive.activationEpoch == 1 && proposed.observedActive.activationEpoch == 1);
        }
        VM.expectRevert(Market.EligibilityChanged.selector);
        accept(offerId, proposalId, termsHash);

        uint256 renewed = propose(offerId, BUYER, BID_RATE, BUYER_EXPIRY);
        bytes32 renewedHash = market.getProposal(offerId, renewed).terms.termsHash;
        VM.prank(ACTIVATOR);
        active = target.activatePolicy(candidateId, reviewId, active);
        MarketLens.TradePreview memory afterActivation = lens.previewTrade(config, offerId, renewed);
        require(afterActivation.materialAllowed && afterActivation.requiresReconsent);
        require(afterActivation.administrativeCode == MarketLens.AdministrativeCode.PolicyChanged);
        require(afterActivation.observedActive.activationEpoch == 2);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        accept(offerId, renewed, renewedHash);

        require(eur.allowance(SELLER, address(market)) == AMOUNT && usd.allowance(BUYER, address(market)) == GROSS);
        require(eur.balanceOf(SELLER) == 60_000_000 && usd.balanceOf(TREASURY) == 15_000_000);
        (uint256 freshOffer, uint256 freshProposal, bytes32 freshTerms) = canonicalProposal();
        accept(freshOffer, freshProposal, freshTerms);
        require(market.offerStatus(freshOffer) == MarketBook.OfferStatus.Settled);
    }
}
