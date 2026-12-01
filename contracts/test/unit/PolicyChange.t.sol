// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {MarketLens} from "../../src/lens/MarketLens.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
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
}
