// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";

interface MarketRaceVm {
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
    function expectEmit(bool topic1, bool topic2, bool topic3, bool data, address emitter) external;
    function mockCall(address callee, bytes calldata data, bytes calldata returnData) external;
}

contract MarketBookHarness is MarketBook {
    uint64 private testExpiry;

    constructor(
        RestrictedCurrency base,
        RestrictedCurrency quote,
        address treasury_,
        ReferenceQuote memory referenceQuote
    ) MarketBook(base, quote, treasury_, referenceQuote) {}

    function setTestExpiry(uint64 expiresAt) external {
        testExpiry = expiresAt;
    }

    function markSettledForTest(uint256 offerId, uint256 proposalId) external {
        _markSettled(offerId, proposalId);
    }

    // Sentinel used only to verify that the book preserves the builder's payload.
    function _buildProposalTerms(Offer storage offer, ProposalDraft memory draft)
        internal
        view
        override
        returns (ProposalTerms memory terms, uint64 expiresAt)
    {
        expiresAt = testExpiry == 0 ? draft.latestExpiresAt : testExpiry;
        terms.termsHash = keccak256(abi.encode(draft.id, offer.id, draft.buyer, draft.bidRateMicros, expiresAt));
    }
}

contract MarketRaceTest {
    MarketRaceVm private constant VM = MarketRaceVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant SELLER = address(0xA1);
    address private constant SELLER_OTHER = address(0xA2);
    address private constant BUYER = address(0xB1);
    address private constant BUYER_OTHER = address(0xB2);
    address private constant TREASURY = address(0xC1);
    address private constant UNLINKED = address(0xD1);
    uint64 private constant NOW = 20 days;
    uint64 private constant OFFER_DEADLINE = NOW + 2 days;
    uint64 private constant PROPOSAL_DEADLINE = NOW + 1 days;
    uint256 private constant BASE_AMOUNT = 30_000_000;
    uint256 private constant BID_RATE = 1_078_000;
    uint256 private constant REFERENCE_RATE = 1_100_000;
    bytes32 private constant REFERENCE_ID = bytes32("demo-quote");

    EligibilityRegistry private registry;
    PolicyRegistry private policies;
    RestrictedCurrency private eur;
    RestrictedCurrency private usd;
    MarketBookHarness private book;
    PolicyRef private active;

    event OfferCreated(uint256 indexed offerId, address indexed seller);
    event ProposalCreated(uint256 indexed offerId, uint256 indexed proposalId, address indexed buyer);
    event ProposalWithdrawn(uint256 indexed offerId, uint256 indexed proposalId);
    event ProposalRejected(uint256 indexed offerId, uint256 indexed proposalId);
    event OfferCancelled(uint256 indexed offerId);

    function setUp() public {
        VM.warp(NOW);
        registry = new EligibilityRegistry(address(this));
        addGroup(bytes32("seller"), SELLER, SELLER_OTHER);
        addGroup(bytes32("buyer"), BUYER, BUYER_OTHER);
        addGroup(bytes32("treasury"), TREASURY, address(0));
        policies =
            new PolicyRegistry(address(this), PolicyConfig(1, AssetPolicy(10_000, 0), AssetPolicy(10_000, 0), 1 << 5));
        active = policies.activePolicy();

        RestrictedCurrency.Allocation[] memory allocation = new RestrictedCurrency.Allocation[](1);
        allocation[0] = RestrictedCurrency.Allocation(SELLER, BASE_AMOUNT);
        eur = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.EUR, allocation);
        allocation[0] = RestrictedCurrency.Allocation(BUYER, BASE_AMOUNT);
        usd = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.USD, allocation);
        book = new MarketBookHarness(eur, usd, TREASURY, referenceQuote());
    }

    function testOnlyConfiguredOrderedPairAndDatedReference() public {
        VM.expectRevert(MarketBook.InvalidPair.selector);
        new MarketBookHarness(usd, eur, TREASURY, referenceQuote());
        VM.expectRevert(MarketBook.InvalidPair.selector);
        new MarketBookHarness(eur, eur, TREASURY, referenceQuote());
        VM.expectRevert(MarketBook.InvalidTreasury.selector);
        new MarketBookHarness(eur, usd, address(0), referenceQuote());
        VM.expectRevert(MarketBook.InvalidReferenceQuote.selector);
        new MarketBookHarness(eur, usd, TREASURY, MarketBook.ReferenceQuote(REFERENCE_ID, REFERENCE_RATE, NOW + 1));
    }

    function testOfferSnapshotsQuotePolicyAndCallerWithoutReservingFunds() public {
        VM.expectEmit(true, true, false, true, address(book));
        emit OfferCreated(1, SELLER);
        uint256 offerId = offerFrom(SELLER);
        MarketBook.Offer memory offer = book.getOffer(offerId);
        require(offer.id == 1 && offer.seller == SELLER && offer.nonce == 1);
        require(
            address(offer.baseToken) == address(eur) && address(offer.quoteToken) == address(usd)
                && offer.baseAmountAtoms == BASE_AMOUNT
        );
        require(offer.referenceQuote.id == REFERENCE_ID && offer.referenceQuote.rateMicros == REFERENCE_RATE);
        require(offer.referenceQuote.observedAt == NOW - 1 && offer.expiresAt == OFFER_DEADLINE);
        require(offer.offeredPolicyRef.configHash == active.configHash && offer.offeredPolicyRef.activationEpoch == 1);

        require(eur.balanceOf(address(book)) == 0 && eur.allowance(SELLER, address(book)) == 0);
        VM.prank(SELLER);
        require(eur.transfer(TREASURY, BASE_AMOUNT));
        require(eur.balanceOf(SELLER) == 0 && book.offerStatus(offerId) == MarketBook.OfferStatus.Open);
        MarketBook.Offer memory second = book.getOffer(offerFrom(SELLER));
        MarketBook.Offer memory other = book.getOffer(offerFrom(SELLER_OTHER));
        require(second.id == 2 && second.nonce == 2 && other.id == 3 && other.nonce == 1);
        require(keccak256(abi.encode(book.getOffer(offerId))) == keccak256(abi.encode(offer)));
    }

    function testOfferRequiresPositiveAmountFutureExpiryAndBothPolicyFields() public {
        VM.expectRevert(MarketBook.InvalidAmount.selector);
        book.createOffer(0, OFFER_DEADLINE, active);
        VM.expectRevert(MarketBook.InvalidExpiry.selector);
        book.createOffer(BASE_AMOUNT, NOW, active);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        book.createOffer(BASE_AMOUNT, OFFER_DEADLINE, PolicyRef(active.configHash, active.activationEpoch + 1));
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        book.createOffer(BASE_AMOUNT, OFFER_DEADLINE, PolicyRef(bytes32(0), active.activationEpoch));
        require(offerFrom(SELLER) == 1);
    }

    function testMultipleFullProposalsAndReplacementPreserveHistory() public {
        uint256 offerId = offerFrom(SELLER);
        VM.expectEmit(true, true, true, true, address(book));
        emit ProposalCreated(offerId, 1, BUYER);
        uint256 first = propose(offerId, BUYER);
        MarketBook.Proposal memory original = book.getProposal(offerId, first);
        require(original.id == first && original.offerId == offerId && original.buyer == BUYER);
        require(original.bidRateMicros == BID_RATE && original.expiresAt == PROPOSAL_DEADLINE);
        require(original.consentedPolicyRef.configHash == active.configHash && original.terms.termsHash != 0);

        uint256 competitor = propose(offerId, BUYER_OTHER);
        VM.expectEmit(true, true, false, true, address(book));
        emit ProposalWithdrawn(offerId, first);
        VM.prank(BUYER);
        book.withdrawProposal(offerId, first);
        VM.prank(BUYER);
        uint256 replacement = book.createProposal(offerId, BID_RATE + 1, OFFER_DEADLINE + 1, active);
        MarketBook.Proposal memory updated = book.getProposal(offerId, replacement);
        require(first == 1 && competitor == 2 && replacement == 3);
        require(
            updated.offerId == offerId && updated.bidRateMicros == BID_RATE + 1 && updated.expiresAt == OFFER_DEADLINE
        );
        require(book.proposalStatus(offerId, competitor) == MarketBook.ProposalStatus.Live);
        require(book.proposalStatus(offerId, first) == MarketBook.ProposalStatus.Withdrawn);
        require(keccak256(abi.encode(book.getProposal(offerId, first))) == keccak256(abi.encode(original)));
        require(eur.balanceOf(address(book)) == 0 && usd.balanceOf(address(book)) == 0);
    }

    function testProposalCreationGuardsAndBuilderCannotExtendExpiry() public {
        uint256 offerId = offerFrom(SELLER);
        VM.expectRevert(MarketBook.InvalidAmount.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, 0, PROPOSAL_DEADLINE, active);
        VM.expectRevert(MarketBook.InvalidExpiry.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, BID_RATE, NOW, active);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, PolicyRef(active.configHash, 0));
        VM.expectRevert(MarketBook.BuyerUnlinked.selector);
        VM.prank(UNLINKED);
        book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, active);
        VM.expectRevert(MarketBook.SameGroup.selector);
        VM.prank(SELLER_OTHER);
        book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, active);

        book.setTestExpiry(PROPOSAL_DEADLINE + 1);
        VM.expectRevert(MarketBook.InvalidExpiry.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, active);
        book.setTestExpiry(PROPOSAL_DEADLINE - 1);
        require(propose(offerId, BUYER) == 1);
        require(book.getProposal(offerId, 1).expiresAt == PROPOSAL_DEADLINE - 1);
    }

    function testWithdrawalAndRejectionAreRestrictedAndTerminal() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 first = propose(offerId, BUYER);
        uint256 second = propose(offerId, BUYER_OTHER);

        VM.expectRevert(MarketBook.Unauthorized.selector);
        VM.prank(BUYER_OTHER);
        book.withdrawProposal(offerId, first);
        VM.expectRevert(MarketBook.Unauthorized.selector);
        VM.prank(BUYER);
        book.rejectProposal(offerId, first);
        VM.expectRevert(MarketBook.Unauthorized.selector);
        VM.prank(BUYER);
        book.cancelOffer(offerId);

        VM.expectEmit(true, true, false, true, address(book));
        emit ProposalRejected(offerId, first);
        VM.prank(SELLER);
        book.rejectProposal(offerId, first);
        require(book.proposalStatus(offerId, first) == MarketBook.ProposalStatus.Rejected);
        VM.expectRevert(MarketBook.ProposalTerminal.selector);
        VM.prank(BUYER);
        book.withdrawProposal(offerId, first);

        VM.prank(BUYER_OTHER);
        book.withdrawProposal(offerId, second);
        VM.expectRevert(MarketBook.ProposalTerminal.selector);
        VM.prank(SELLER);
        book.markSettledForTest(offerId, second);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Open);
    }

    function testUnknownAndMismatchedIdsRevert() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 otherOffer = offerFrom(SELLER);
        uint256 proposalId = propose(offerId, BUYER);
        VM.expectRevert(MarketBook.UnknownOffer.selector);
        book.getOffer(0);
        VM.expectRevert(MarketBook.UnknownOffer.selector);
        book.offerStatus(otherOffer + 1);
        VM.expectRevert(MarketBook.UnknownOffer.selector);
        book.createProposal(0, BID_RATE, PROPOSAL_DEADLINE, active);
        VM.expectRevert(MarketBook.UnknownProposal.selector);
        book.getProposal(otherOffer, proposalId);
        VM.expectRevert(MarketBook.UnknownProposal.selector);
        book.proposalStatus(offerId, 0);
        VM.expectRevert(MarketBook.UnknownProposal.selector);
        VM.prank(SELLER);
        book.rejectProposal(otherOffer, proposalId);
    }

    function testExpiryIsExclusiveAndDerivedFromBothDeadlines() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 shortProposal = propose(offerId, BUYER);
        VM.prank(BUYER_OTHER);
        uint256 longProposal = book.createProposal(offerId, BID_RATE, OFFER_DEADLINE + 1, active);
        VM.warp(PROPOSAL_DEADLINE - 1);
        require(book.proposalStatus(offerId, shortProposal) == MarketBook.ProposalStatus.Live);
        VM.warp(PROPOSAL_DEADLINE);
        require(book.proposalStatus(offerId, shortProposal) == MarketBook.ProposalStatus.Expired);
        require(book.proposalStatus(offerId, longProposal) == MarketBook.ProposalStatus.Live);
        VM.expectRevert(MarketBook.ProposalTerminal.selector);
        VM.prank(BUYER);
        book.withdrawProposal(offerId, shortProposal);

        VM.warp(OFFER_DEADLINE - 1);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Open);
        require(book.proposalStatus(offerId, longProposal) == MarketBook.ProposalStatus.Live);
        VM.warp(OFFER_DEADLINE);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Expired);
        require(book.proposalStatus(offerId, longProposal) == MarketBook.ProposalStatus.InvalidatedByOfferState);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(SELLER);
        book.cancelOffer(offerId);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, BID_RATE, OFFER_DEADLINE + 1, active);
    }

    function testPolicyEpochChangeDoesNotReviveOldProposalOrOfferConsent() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 proposalId = propose(offerId, BUYER);
        require(book.proposalStatus(offerId, proposalId) == MarketBook.ProposalStatus.Live);
        PolicyRef memory changed = PolicyRef(bytes32("B"), 2);
        mockActive(changed);
        require(book.proposalStatus(offerId, proposalId) == MarketBook.ProposalStatus.StalePolicy);
        PolicyRef memory restored = PolicyRef(active.configHash, 3);
        mockActive(restored);
        require(book.proposalStatus(offerId, proposalId) == MarketBook.ProposalStatus.StalePolicy);

        VM.expectRevert(MarketBook.PolicyChanged.selector);
        VM.prank(SELLER);
        book.markSettledForTest(offerId, proposalId);
        VM.expectRevert(MarketBook.PolicyChanged.selector);
        VM.prank(BUYER);
        book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, restored);
        VM.prank(SELLER);
        book.cancelOffer(offerId);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Cancelled);
    }

    function testCancellationFirstInvalidatesLiveProposalsWithoutRewritingHistory() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 first = propose(offerId, BUYER);
        uint256 second = propose(offerId, BUYER_OTHER);
        VM.prank(BUYER_OTHER);
        book.withdrawProposal(offerId, second);
        bytes32 prior = keccak256(abi.encode(book.getProposal(offerId, first)));

        VM.expectEmit(true, false, false, true, address(book));
        emit OfferCancelled(offerId);
        VM.prank(SELLER);
        book.cancelOffer(offerId);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Cancelled);
        require(book.proposalStatus(offerId, first) == MarketBook.ProposalStatus.InvalidatedByOfferState);
        require(book.proposalStatus(offerId, second) == MarketBook.ProposalStatus.Withdrawn);
        require(prior == keccak256(abi.encode(book.getProposal(offerId, first))));

        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(SELLER);
        book.markSettledForTest(offerId, first);
        VM.warp(OFFER_DEADLINE + 1);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Cancelled);
    }

    function testInternalSettlementFirstPreventsCancellationAndSecondSettlement() public {
        uint256 offerId = offerFrom(SELLER);
        uint256 winner = propose(offerId, BUYER);
        uint256 competitor = propose(offerId, BUYER_OTHER);
        VM.expectRevert(MarketBook.Unauthorized.selector);
        VM.prank(BUYER);
        book.markSettledForTest(offerId, winner);

        VM.prank(SELLER);
        book.markSettledForTest(offerId, winner);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Settled);
        require(book.proposalStatus(offerId, winner) == MarketBook.ProposalStatus.Settled);
        require(book.proposalStatus(offerId, competitor) == MarketBook.ProposalStatus.InvalidatedByOfferState);

        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(SELLER);
        book.cancelOffer(offerId);
        VM.expectRevert(MarketBook.OfferTerminal.selector);
        VM.prank(SELLER);
        book.markSettledForTest(offerId, competitor);
        VM.warp(OFFER_DEADLINE + 1);
        require(book.offerStatus(offerId) == MarketBook.OfferStatus.Settled);
        require(book.proposalStatus(offerId, winner) == MarketBook.ProposalStatus.Settled);
    }

    function addGroup(bytes32 group, address wallet, address other) private {
        registry.registerGroup(group, 0, 0);
        registry.configureGroup(group, true, 1, OFFER_DEADLINE + 1);
        registry.linkWallet(wallet, group);
        if (other != address(0)) registry.linkWallet(other, group);
    }

    function offerFrom(address seller) private returns (uint256) {
        VM.prank(seller);
        return book.createOffer(BASE_AMOUNT, OFFER_DEADLINE, active);
    }

    function propose(uint256 offerId, address buyer) private returns (uint256) {
        VM.prank(buyer);
        return book.createProposal(offerId, BID_RATE, PROPOSAL_DEADLINE, active);
    }

    function referenceQuote() private pure returns (MarketBook.ReferenceQuote memory) {
        return MarketBook.ReferenceQuote(REFERENCE_ID, REFERENCE_RATE, NOW - 1);
    }

    function mockActive(PolicyRef memory policy) private {
        VM.mockCall(address(policies), abi.encodeCall(policies.activePolicy, ()), abi.encode(policy));
    }
}
