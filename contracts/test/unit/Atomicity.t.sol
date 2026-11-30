// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {SettlementPreview} from "../../src/market/SettlementPreview.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";
import {MarketFixture} from "./Pricing.t.sol";

contract AtomicityTest is MarketFixture {
    error RevertAfterSettlement();

    function testTreasuryGroupRevocationAndRestorationRequireFreshConsent() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        MarketBook.PartyEpochs memory recorded = market.getProposal(id, proposalId).terms.treasuryEpochs;
        EligibilityRegistry.GroupState memory original = registry.groupState(TREASURY_GROUP);

        registry.configureGroup(TREASURY_GROUP, false, original.jurisdiction, original.validUntil);
        require(!registry.groupState(TREASURY_GROUP).approved, "treasury remains approved");
        rejectAccept(id, proposalId, hash, abi.encodeWithSelector(Market.EligibilityChanged.selector));

        registry.configureGroup(TREASURY_GROUP, true, original.jurisdiction, original.validUntil);
        EligibilityRegistry.GroupState memory restored = registry.groupState(TREASURY_GROUP);
        require(restored.approved && restored.jurisdiction == original.jurisdiction, "group was not restored");
        require(restored.validUntil == original.validUntil && restored.epoch == recorded.groupEpoch + 2, "bad epoch");
        require(registry.walletState(TREASURY).epoch == recorded.walletEpoch, "wallet epoch changed");
        require(usd.previewTransfer(BUYER, TREASURY, TREASURY_ATOMS).failureMask == 0, "treasury leg still denied");
        rejectAccept(id, proposalId, hash, abi.encodeWithSelector(Market.EligibilityChanged.selector));
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Live, "consent check mutated book");

        uint256 freshId = propose(id, BUYER, BID_RATE, BUYER_EXPIRY);
        MarketBook.ProposalTerms memory fresh = market.getProposal(id, freshId).terms;
        require(fresh.treasuryEpochs.groupEpoch == restored.epoch && fresh.termsHash != hash, "stale renewed terms");
        accept(id, freshId, fresh.termsHash);
        assertCanonicalSettlement(id, freshId, 100_000_000, 15_000_000);
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.InvalidatedByOfferState);
    }

    function testCompetingOffersRevalidateSharedAllowanceAfterFirstSettlement() public {
        uint256 first = offer(10_000_000, OFFER_EXPIRY);
        uint256 second = offer(10_000_000, OFFER_EXPIRY);
        uint256 firstProposal = propose(first, BUYER, BID_RATE, BUYER_EXPIRY);
        uint256 secondProposal = propose(second, BUYER, BID_RATE, BUYER_EXPIRY);
        MarketBook.ProposalTerms memory firstTerms = market.getProposal(first, firstProposal).terms;
        MarketBook.ProposalTerms memory secondTerms = market.getProposal(second, secondProposal).terms;
        uint256 gross = 10_780_000;
        uint256 fee = 215_600;
        require(firstTerms.totalBuyerAtoms == gross && secondTerms.totalBuyerAtoms == gross, "wrong quote");
        require(secondTerms.spreadAtoms + secondTerms.penaltyAtoms == fee, "wrong treasury leg");
        approve(20_000_000, 2 * gross - 1);

        accept(first, firstProposal, firstTerms.termsHash);
        require(market.offerStatus(first) == MarketBook.OfferStatus.Settled, "first sale did not settle");
        require(usd.allowance(BUYER, address(market)) == gross - 1, "wrong residual allowance");
        require(gross - 1 > secondTerms.sellerNetAtoms && gross - 1 > fee, "legs are not individually affordable");
        bytes32 firstSettlement = snapshot(first, firstProposal);
        rejectAccept(
            second,
            secondProposal,
            secondTerms.termsHash,
            abi.encodeWithSelector(SettlementPreview.AllowanceTooLow.selector, uint8(2), fee - 1, fee)
        );
        require(snapshot(first, firstProposal) == firstSettlement, "second attempt changed the first sale");
        require(market.offerStatus(second) == MarketBook.OfferStatus.Open, "second sale became terminal");

        approve(10_000_000, gross);
        accept(second, secondProposal, secondTerms.termsHash);
        require(market.proposalStatus(second, secondProposal) == MarketBook.ProposalStatus.Settled);
        require(usd.balanceOf(TREASURY) == 15_000_000 + 2 * fee, "treasury credited more than once per sale");
        require(usd.allowance(BUYER, address(market)) == 0 && eur.allowance(SELLER, address(market)) == 0);
        rejectAccept(
            second, secondProposal, secondTerms.termsHash, abi.encodeWithSelector(MarketBook.OfferTerminal.selector)
        );
    }

    function testGroupFundsDoNotReplaceBuyerBalanceForCombinedQuoteLegs() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        transferUsd(BUYER, OTHER_BUYER, 100_000_000 - GROSS + 1);
        require(usd.groupBalance(BUYER_GROUP) == 100_000_000, "intragroup move changed aggregate");
        require(usd.balanceOf(BUYER) == GROSS - 1, "wrong individual balance");
        require(GROSS - 1 > SELLER_NET && GROSS - 1 > TREASURY_ATOMS, "legs must fit individually");

        rejectAccept(
            id,
            proposalId,
            hash,
            abi.encodeWithSelector(
                SettlementPreview.BalanceTooLow.selector, uint8(2), TREASURY_ATOMS - 1, TREASURY_ATOMS
            )
        );
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Live);
        transferUsd(OTHER_BUYER, BUYER, 1);
        accept(id, proposalId, hash);
        assertCanonicalSettlement(id, proposalId, GROSS, 15_000_000);
        require(usd.groupBalance(BUYER_GROUP) == usd.balanceOf(OTHER_BUYER), "peer balance not conserved");
    }

    function testTreasuryInflowAfterConsentUsesCurrentCapAndExactCapCanSettle() public {
        uint256 cap = 50_000_000;
        uint256 treasurySeed = cap - TREASURY_ATOMS;
        seed(CYCLE_START, 100_000_000, treasurySeed);
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        transferUsd(RESERVE, TREASURY, 1);

        rejectAccept(
            id,
            proposalId,
            hash,
            abi.encodeWithSelector(
                SettlementPreview.SettlementPolicyDenied.selector,
                uint8(2),
                TransferRules.Failure.Concentration,
                uint256(64),
                CYCLE_START + 7 days,
                TREASURY_ATOMS - 1
            )
        );
        transferUsd(TREASURY, RESERVE, 1);
        accept(id, proposalId, hash);
        assertCanonicalSettlement(id, proposalId, 100_000_000, treasurySeed);
        require(usd.groupBalance(TREASURY_GROUP) == cap, "treasury did not reach exact cap");
    }

    function testWithdrawalBeforeAcceptAndAcceptBeforeWithdrawalAreTerminalInOrder() public {
        (uint256 id, uint256 withdrawn, bytes32 oldHash) = canonicalProposal();
        uint256 winner = propose(id, BUYER, BID_RATE, BUYER_EXPIRY);
        bytes32 winnerHash = market.getProposal(id, winner).terms.termsHash;
        approve(AMOUNT, GROSS);

        VM.prank(BUYER);
        market.withdrawProposal(id, withdrawn);
        require(market.proposalStatus(id, withdrawn) == MarketBook.ProposalStatus.Withdrawn);
        rejectAccept(id, withdrawn, oldHash, abi.encodeWithSelector(MarketBook.ProposalTerminal.selector));
        accept(id, winner, winnerHash);
        assertCanonicalSettlement(id, winner, 100_000_000, 15_000_000);

        bytes32 settled = snapshot(id, winner);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(BUYER);
        market.withdrawProposal(id, winner);
        require(snapshot(id, winner) == settled, "failed withdrawal changed settlement");
        rejectAccept(id, winner, winnerHash, abi.encodeWithSelector(MarketBook.OfferTerminal.selector));
        require(market.proposalStatus(id, withdrawn) == MarketBook.ProposalStatus.Withdrawn, "withdrawal history lost");
    }

    function testProposalAndEconomicDeadlinesLeaveBalancesAndConsentUntouched() public {
        uint256 id = offer(AMOUNT, WINDOW_END + 2 days);
        uint256 shortId = propose(id, BUYER, BID_RATE, WINDOW_END - 1);
        uint256 cappedId = propose(id, BUYER, BID_RATE, WINDOW_END + 1 days);
        MarketBook.Proposal memory shorter = market.getProposal(id, shortId);
        MarketBook.Proposal memory capped = market.getProposal(id, cappedId);
        require(shorter.expiresAt == WINDOW_END - 1 && capped.expiresAt == WINDOW_END, "wrong deadlines");
        require(capped.terms.penaltyAtoms == PENALTY, "wrong pre-window penalty");
        approve(AMOUNT, GROSS);

        VM.warp(WINDOW_END - 1);
        require(market.proposalStatus(id, shortId) == MarketBook.ProposalStatus.Expired);
        require(market.proposalStatus(id, cappedId) == MarketBook.ProposalStatus.Live);
        rejectAccept(id, shortId, shorter.terms.termsHash, abi.encodeWithSelector(MarketBook.ProposalTerminal.selector));

        VM.warp(WINDOW_END);
        require(market.offerStatus(id) == MarketBook.OfferStatus.Open);
        require(market.proposalStatus(id, cappedId) == MarketBook.ProposalStatus.Expired);
        rejectAccept(id, cappedId, capped.terms.termsHash, abi.encodeWithSelector(MarketBook.ProposalTerminal.selector));
        uint256 freshId = propose(id, BUYER, BID_RATE, WINDOW_END + 1 days);
        MarketBook.Proposal memory fresh = market.getProposal(id, freshId);
        require(fresh.expiresAt == WINDOW_END + 1 days && fresh.terms.penaltyAtoms == 0, "wrong post-window terms");
        require(fresh.terms.termsHash != capped.terms.termsHash, "old consent reused");
        VM.warp(WINDOW_END + 1);
        accept(id, freshId, fresh.terms.termsHash);
        require(usd.balanceOf(TREASURY) == 15_000_000 + SPREAD, "stale penalty charged");
        require(market.proposalStatus(id, freshId) == MarketBook.ProposalStatus.Settled);
    }

    function testRevertAfterAllThreeRealTransfersRestoresEntireSettlement() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        bytes32 beforeAccept = snapshot(id, proposalId);

        VM.expectRevert(RevertAfterSettlement.selector);
        this.settleThenRevert(id, proposalId, hash);
        require(snapshot(id, proposalId) == beforeAccept, "outer revert changed settlement state");
        require(market.offerStatus(id) == MarketBook.OfferStatus.Open);
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Live);

        accept(id, proposalId, hash);
        assertCanonicalSettlement(id, proposalId, 100_000_000, 15_000_000);
        rejectAccept(id, proposalId, hash, abi.encodeWithSelector(MarketBook.OfferTerminal.selector));
    }

    // Fail in the enclosing call after observing the real settlement, without mocking a token.
    function settleThenRevert(uint256 id, uint256 proposalId, bytes32 hash) external {
        require(msg.sender == address(this));
        accept(id, proposalId, hash);
        assertCanonicalSettlement(id, proposalId, 100_000_000, 15_000_000);
        revert RevertAfterSettlement();
    }

    function assertCanonicalSettlement(uint256 id, uint256 proposalId, uint256 buyerUsd, uint256 treasuryUsd)
        private
        view
    {
        require(market.offerStatus(id) == MarketBook.OfferStatus.Settled, "offer not settled");
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Settled, "proposal not settled");
        require(eur.balanceOf(SELLER) == 30_000_000 && eur.balanceOf(BUYER) == 40_000_000, "wrong EUR leg");
        require(usd.balanceOf(SELLER) == 5_000_000 + SELLER_NET, "wrong seller quote leg");
        require(usd.balanceOf(TREASURY) == treasuryUsd + TREASURY_ATOMS, "wrong treasury quote leg");
        require(usd.balanceOf(BUYER) == buyerUsd - GROSS, "wrong total quote debit");
        require(eur.allowance(SELLER, address(market)) == 0 && usd.allowance(BUYER, address(market)) == 0);
    }

    function transferUsd(address from, address to, uint256 amount) private {
        VM.prank(from);
        require(usd.transfer(to, amount), "USD transfer failed");
    }

    function rejectAccept(uint256 id, uint256 proposalId, bytes32 hash, bytes memory revertData) private {
        bytes32 beforeAccept = snapshot(id, proposalId);
        VM.expectRevert(revertData);
        accept(id, proposalId, hash);
        require(snapshot(id, proposalId) == beforeAccept, "revert changed balances, allowances or book");
    }

    function snapshot(uint256 id, uint256 proposalId) private view returns (bytes32) {
        return keccak256(
            abi.encode(
                market.getOffer(id),
                market.getProposal(id, proposalId),
                market.offerStatus(id),
                market.proposalStatus(id, proposalId),
                tokenSnapshot(eur),
                tokenSnapshot(usd)
            )
        );
    }

    function tokenSnapshot(RestrictedCurrency token) private view returns (bytes32) {
        address[6] memory wallets = [SELLER, BUYER, OTHER_BUYER, TREASURY, RESERVE, address(market)];
        uint256[6] memory balances;
        uint256[6] memory allowances;
        for (uint256 i; i < wallets.length; ++i) {
            balances[i] = token.balanceOf(wallets[i]);
            allowances[i] = token.allowance(wallets[i], address(market));
        }
        return keccak256(
            abi.encode(
                balances,
                allowances,
                token.groupBalance(SELLER_GROUP),
                token.groupBalance(BUYER_GROUP),
                token.groupBalance(TREASURY_GROUP),
                token.groupBalance(RESERVE_GROUP),
                token.groupBalance(bytes32(0)),
                token.totalSupply(),
                token.fixedSupply()
            )
        );
    }
}
