// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {SettlementPreview} from "../../src/market/SettlementPreview.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {MarketFixture} from "./Pricing.t.sol";

contract MarketSettlementTest is MarketFixture {
    error SimulatedTokenFailure();

    event TradeSettled(
        uint256 indexed offerId,
        uint256 indexed proposalId,
        bytes32 indexed termsHash,
        address seller,
        address buyer,
        address treasury,
        uint256 baseAmountAtoms,
        uint256 sellerNetAtoms,
        uint256 treasuryAtoms
    );

    function testSettlesAllLegsAndInvalidatesCompetitor() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        uint256 competitor = propose(id, OTHER_BUYER, BID_RATE, BUYER_EXPIRY);
        approve(AMOUNT, GROSS);
        VM.expectEmit(true, true, true, true, address(market));
        emit TradeSettled(id, proposalId, hash, SELLER, BUYER, TREASURY, AMOUNT, SELLER_NET, TREASURY_ATOMS);
        accept(id, proposalId, hash);

        require(eur.balanceOf(SELLER) == 30_000_000 && eur.balanceOf(BUYER) == 40_000_000);
        require(
            usd.balanceOf(SELLER) == 5_000_000 + SELLER_NET && usd.balanceOf(TREASURY) == 15_000_000 + TREASURY_ATOMS
        );
        require(usd.balanceOf(BUYER) == 100_000_000 - GROSS);
        require(eur.groupBalance(BUYER_GROUP) == 40_000_000);
        require(usd.groupBalance(TREASURY_GROUP) == 15_000_000 + TREASURY_ATOMS);
        require(usd.groupBalance(BUYER_GROUP) == 100_000_000 - GROSS);
        require(eur.allowance(SELLER, address(market)) == 0 && usd.allowance(BUYER, address(market)) == 0);
        require(eur.totalSupply() == 200_000_000 && usd.totalSupply() == 200_000_000);
        require(eur.balanceOf(address(market)) == 0 && usd.balanceOf(address(market)) == 0);
        require(market.offerStatus(id) == MarketBook.OfferStatus.Settled);
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Settled);
        require(market.proposalStatus(id, competitor) == MarketBook.ProposalStatus.InvalidatedByOfferState);
        require(market.getProposal(id, proposalId).terms.termsHash == hash);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(SELLER);
        market.cancelOffer(id);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        accept(id, competitor, hash);
    }

    function testCanonicalQuoteDuringCarenciaDoesNotPermitSettlement() public {
        seed(PROPOSAL_TIME, 100_000_000, 15_000_000);
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        require(market.getProposal(id, proposalId).terms.grossQuoteAtoms == GROSS);
        approve(AMOUNT, GROSS);

        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.SettlementPolicyDenied.selector,
                uint8(0),
                TransferRules.Failure.Lockup,
                uint256(32),
                PROPOSAL_TIME + 7 days,
                uint256(40_000_000)
            )
        );
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, 15_000_000, AMOUNT, GROSS);
    }

    function testAggregateAllowanceRejectsTwoIndividuallyAffordableLegs() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        uint256 shortAllowance = 31_700_000;
        approve(AMOUNT, shortAllowance);
        require(shortAllowance > SELLER_NET && shortAllowance > TREASURY_ATOMS);
        require(usd.previewTransfer(BUYER, SELLER, SELLER_NET).failureMask == 0);
        require(usd.previewTransfer(BUYER, TREASURY, TREASURY_ATOMS).failureMask == 0);

        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.AllowanceTooLow.selector, uint8(2), shortAllowance - SELLER_NET, TREASURY_ATOMS
            )
        );
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, 15_000_000, AMOUNT, shortAllowance);
    }

    function testAggregateBalanceRejectsTwoIndividuallyAffordableLegs() public {
        uint256 shortBalance = 31_700_000;
        seed(CYCLE_START, shortBalance, 15_000_000);
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        require(shortBalance > SELLER_NET && shortBalance > TREASURY_ATOMS);
        require(usd.previewTransfer(BUYER, SELLER, SELLER_NET).failureMask == 0);
        require(usd.previewTransfer(BUYER, TREASURY, TREASURY_ATOMS).failureMask == 0);

        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.BalanceTooLow.selector, uint8(2), shortBalance - SELLER_NET, TREASURY_ATOMS
            )
        );
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, shortBalance, 15_000_000, AMOUNT, GROSS);
    }

    function testTreasuryConcentrationRejectsLastLeg() public {
        uint256 treasurySeed = 49_500_000;
        seed(CYCLE_START, 100_000_000, treasurySeed);
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.SettlementPolicyDenied.selector,
                uint8(2),
                TransferRules.Failure.Concentration,
                uint256(64),
                CYCLE_START + 7 days,
                uint256(500_000)
            )
        );
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, treasurySeed, AMOUNT, GROSS);
    }

    function testLastTokenRevertRollsBackTwoEarlierTokenCalls() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        VM.expectCall(address(eur), abi.encodeCall(eur.transferFrom, (SELLER, BUYER, AMOUNT)), 1);
        VM.expectCall(address(usd), abi.encodeCall(usd.transferFrom, (BUYER, SELLER, SELLER_NET)), 1);
        VM.expectCall(address(usd), abi.encodeCall(usd.transferFrom, (BUYER, TREASURY, TREASURY_ATOMS)), 1);
        VM.mockCallRevert(
            address(usd),
            abi.encodeCall(usd.transferFrom, (BUYER, TREASURY, TREASURY_ATOMS)),
            abi.encodeWithSelector(SimulatedTokenFailure.selector)
        );

        VM.expectRevert(SimulatedTokenFailure.selector);
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, 15_000_000, AMOUNT, GROSS);
    }

    function testConsentRejectsWrongPolicyHashChainAndRenewedWallet() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        VM.prank(SELLER);
        market.acceptProposal(id, proposalId, PolicyRef(active.configHash, active.activationEpoch + 1), hash);
        VM.expectRevert(Market.TermsChanged.selector);
        accept(id, proposalId, bytes32(uint256(1)));

        uint256 originalChain = block.chainid;
        VM.chainId(originalChain + 1);
        VM.expectRevert(Market.TermsChanged.selector);
        accept(id, proposalId, hash);
        VM.chainId(originalChain);

        registry.setWalletSuspended(BUYER, true);
        registry.setWalletSuspended(BUYER, false);
        VM.expectRevert(Market.EligibilityChanged.selector);
        accept(id, proposalId, hash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, 15_000_000, AMOUNT, GROSS);
    }

    function testMaturityRequiresNewConsentAndKeepsInfiniteAllowance() public {
        uint64 expiry = WINDOW_END + 2 days;
        uint256 id = offer(AMOUNT, expiry);
        VM.warp(WINDOW_END - 1);
        uint256 oldId = propose(id, BUYER, BID_RATE, expiry);
        bytes32 oldHash = market.getProposal(id, oldId).terms.termsHash;
        approve(type(uint256).max, type(uint256).max);

        VM.warp(WINDOW_END);
        VM.expectRevert(MarketBook.ProposalTerminal.selector);
        accept(id, oldId, oldHash);
        uint256 updatedId = propose(id, BUYER, BID_RATE, expiry);
        MarketBook.ProposalTerms memory terms = market.getProposal(id, updatedId).terms;
        require(terms.termsHash != oldHash && terms.penaltyAtoms == 0 && terms.sellerNetAtoms == 32_016_600);
        accept(id, updatedId, terms.termsHash);
        require(usd.balanceOf(SELLER) == 37_016_600 && usd.balanceOf(TREASURY) == 15_323_400);
        require(eur.allowance(SELLER, address(market)) == type(uint256).max);
        require(usd.allowance(BUYER, address(market)) == type(uint256).max);
    }

    function testPenalizedProposalStillSettlesAtTMinusOne() public {
        uint256 id = offer(AMOUNT, WINDOW_END + 2 days);
        VM.warp(WINDOW_END - 1);
        uint256 proposalId = propose(id, BUYER, BID_RATE, WINDOW_END + 1 days);
        MarketBook.ProposalTerms memory terms = market.getProposal(id, proposalId).terms;
        require(terms.penaltyAtoms == PENALTY);
        approve(AMOUNT, GROSS);
        accept(id, proposalId, terms.termsHash);
        require(usd.balanceOf(TREASURY) == 15_000_000 + TREASURY_ATOMS);
    }

    function testZeroFeesAtTPlusOneNeedNoTreasuryTransfer() public {
        uint256 id = offer(1, WINDOW_END + 2 days);
        VM.warp(WINDOW_END + 1);
        uint256 proposalId = propose(id, BUYER, 1_000_000, WINDOW_END + 1 days);
        MarketBook.ProposalTerms memory terms = market.getProposal(id, proposalId).terms;
        require(terms.sellerNetAtoms == 1 && terms.spreadAtoms == 0 && terms.penaltyAtoms == 0);
        approve(1, 1);
        VM.expectCall(address(usd), abi.encodeCall(usd.transferFrom, (BUYER, TREASURY, uint256(0))), 0);
        accept(id, proposalId, terms.termsHash);
        require(usd.balanceOf(SELLER) == 5_000_001 && usd.balanceOf(TREASURY) == 15_000_000);
    }

    function testTreasuryMustBeDistinctAndEligibleEvenWithZeroFees() public {
        Market normal = market;
        market = new Market(eur, usd, SELLER, referenceQuote(), economics());
        uint256 id = offer(1, OFFER_EXPIRY);
        VM.expectRevert(MarketBook.SameGroup.selector);
        VM.prank(BUYER);
        market.createProposal(id, 1_000_000, BUYER_EXPIRY, active);

        market = normal;
        registry.configureGroup(TREASURY_GROUP, true, 1, PROPOSAL_TIME + 1);
        id = offer(1, OFFER_EXPIRY);
        uint256 proposalId = propose(id, BUYER, 1_000_000, BUYER_EXPIRY);
        MarketBook.ProposalTerms memory terms = market.getProposal(id, proposalId).terms;
        require(terms.spreadAtoms == 0 && terms.penaltyAtoms == 0);
        approve(1, 1);

        VM.warp(PROPOSAL_TIME + 1);
        VM.expectRevert(
            abi.encodeWithSelector(
                SettlementPreview.SettlementPolicyDenied.selector,
                uint8(2),
                TransferRules.Failure.ApprovalExpired,
                uint256(4),
                CYCLE_START + 7 days,
                uint256(35_000_000)
            )
        );
        accept(id, proposalId, terms.termsHash);
        assertOpenAndUnchanged(id, proposalId, 100_000_000, 15_000_000, 1, 1);
    }

    function testOnlySellerCanAcceptAndCancellationWinsWhenFirst() public {
        (uint256 id, uint256 proposalId, bytes32 hash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        VM.expectRevert(MarketBook.Unauthorized.selector);
        VM.prank(BUYER);
        market.acceptProposal(id, proposalId, active, hash);
        VM.prank(SELLER);
        market.cancelOffer(id);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        accept(id, proposalId, hash);
        require(market.offerStatus(id) == MarketBook.OfferStatus.Cancelled);
        assertUnchanged(100_000_000, 15_000_000, AMOUNT, GROSS);
    }

    function assertOpenAndUnchanged(
        uint256 id,
        uint256 proposalId,
        uint256 initialUsd,
        uint256 treasurySeed,
        uint256 eurAllowance,
        uint256 usdAllowance
    ) private view {
        require(market.offerStatus(id) == MarketBook.OfferStatus.Open);
        require(market.proposalStatus(id, proposalId) == MarketBook.ProposalStatus.Live);
        assertUnchanged(initialUsd, treasurySeed, eurAllowance, usdAllowance);
    }

    function assertUnchanged(uint256 initialUsd, uint256 treasurySeed, uint256 eurAllowance, uint256 usdAllowance)
        private
        view
    {
        require(eur.balanceOf(SELLER) == 60_000_000 && eur.balanceOf(BUYER) == 10_000_000);
        require(usd.balanceOf(SELLER) == 5_000_000 && usd.balanceOf(BUYER) == initialUsd);
        require(usd.balanceOf(TREASURY) == treasurySeed);
        require(eur.groupBalance(SELLER_GROUP) == 60_000_000 && eur.groupBalance(BUYER_GROUP) == 10_000_000);
        require(usd.groupBalance(SELLER_GROUP) == 5_000_000 && usd.groupBalance(BUYER_GROUP) == initialUsd);
        require(usd.groupBalance(TREASURY_GROUP) == treasurySeed);
        require(
            eur.allowance(SELLER, address(market)) == eurAllowance
                && usd.allowance(BUYER, address(market)) == usdAllowance
        );
        require(eur.totalSupply() == 200_000_000 && usd.totalSupply() == 200_000_000);
    }
}
