// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {MarketPricing} from "../../src/market/MarketPricing.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";

interface MarketTestVm {
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function chainId(uint256 id) external;
    function expectRevert(bytes4 selector) external;
    function expectRevert(bytes calldata data) external;
    function expectEmit(bool topic1, bool topic2, bool topic3, bool data, address emitter) external;
    function expectCall(address callee, bytes calldata data, uint64 count) external;
    function mockCallRevert(address callee, bytes calldata data, bytes calldata revertData) external;
}

abstract contract MarketFixture {
    MarketTestVm internal constant VM = MarketTestVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address internal constant SELLER = address(0xA1);
    address internal constant BUYER = address(0xB1);
    address internal constant TREASURY = address(0xC1);
    address internal constant RESERVE = address(0xD1);
    address internal constant OTHER_BUYER = address(0xB2);
    bytes32 internal constant SELLER_GROUP = bytes32("seller");
    bytes32 internal constant BUYER_GROUP = bytes32("buyer");
    bytes32 internal constant TREASURY_GROUP = bytes32("treasury");
    bytes32 internal constant RESERVE_GROUP = bytes32("reserve");

    uint64 internal constant CYCLE_START = 1_795_132_800;
    uint64 internal constant WINDOW_END = 1_797_724_800;
    uint64 internal constant PROPOSAL_TIME = 1_795_996_800;
    uint64 internal constant BUYER_EXPIRY = 1_796_083_200;
    uint64 internal constant OFFER_EXPIRY = 1_796_169_600;
    uint256 internal constant AMOUNT = 30_000_000;
    uint256 internal constant BID_RATE = 1_078_000;
    uint256 internal constant SPREAD = 323_400;
    uint256 internal constant PENALTY = 323_400;
    uint256 internal constant SELLER_NET = 31_693_200;
    uint256 internal constant TREASURY_ATOMS = 646_800;
    uint256 internal constant GROSS = 32_340_000;

    EligibilityRegistry internal registry;
    PolicyRegistry internal policies;
    RestrictedCurrency internal eur;
    RestrictedCurrency internal usd;
    Market internal market;
    PolicyRef internal active;

    function setUp() public {
        VM.warp(PROPOSAL_TIME);
        seed(CYCLE_START, 100_000_000, 15_000_000);
    }

    function seed(uint64 sellerEurAnchor, uint256 buyerUsd, uint256 treasuryUsd) internal {
        registry = new EligibilityRegistry(address(this));
        addGroup(SELLER_GROUP, SELLER, 1, sellerEurAnchor);
        addGroup(BUYER_GROUP, BUYER, 2, CYCLE_START);
        addGroup(TREASURY_GROUP, TREASURY, 1, CYCLE_START);
        addGroup(RESERVE_GROUP, RESERVE, 2, CYCLE_START);
        registry.linkWallet(OTHER_BUYER, BUYER_GROUP);

        policies = makePolicyRegistry(PolicyConfig(1, AssetPolicy(2500, 7 days), AssetPolicy(2500, 7 days), 1632));
        active = policies.activePolicy();

        RestrictedCurrency.Allocation[] memory balances = new RestrictedCurrency.Allocation[](4);
        balances[0] = RestrictedCurrency.Allocation(SELLER, 60_000_000);
        balances[1] = RestrictedCurrency.Allocation(BUYER, 10_000_000);
        balances[2] = RestrictedCurrency.Allocation(TREASURY, 0);
        balances[3] = RestrictedCurrency.Allocation(RESERVE, 130_000_000);
        eur = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.EUR, balances);
        balances[0].amount = 5_000_000;
        balances[1].amount = buyerUsd;
        balances[2].amount = treasuryUsd;
        balances[3].amount = 195_000_000 - buyerUsd - treasuryUsd;
        usd = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.USD, balances);
        market = new Market(eur, usd, TREASURY, referenceQuote(), economics());
    }

    function makePolicyRegistry(PolicyConfig memory config) internal virtual returns (PolicyRegistry) {
        return new PolicyRegistry(address(this), config);
    }

    function addGroup(bytes32 id, address wallet, uint8 jurisdiction, uint64 eurAnchor) private {
        registry.registerGroup(id, eurAnchor, CYCLE_START);
        registry.configureGroup(id, true, jurisdiction, WINDOW_END + 10 days);
        registry.linkWallet(wallet, id);
    }

    function referenceQuote() internal pure returns (MarketBook.ReferenceQuote memory) {
        return MarketBook.ReferenceQuote(bytes32("fixture-quote"), 1_100_000, CYCLE_START);
    }

    function economics() internal pure returns (MarketPricing.Config memory) {
        return MarketPricing.Config(1, CYCLE_START, 30 days, 100, 100);
    }

    function offer(uint256 amount, uint64 expiry) internal returns (uint256) {
        VM.prank(SELLER);
        return market.createOffer(amount, expiry, active);
    }

    function propose(uint256 offerId, address buyer, uint256 rate, uint64 expiry) internal returns (uint256) {
        VM.prank(buyer);
        return market.createProposal(offerId, rate, expiry, active);
    }

    function canonicalProposal() internal returns (uint256 id, uint256 proposalId, bytes32 termsHash) {
        id = offer(AMOUNT, OFFER_EXPIRY);
        proposalId = propose(id, BUYER, BID_RATE, BUYER_EXPIRY);
        termsHash = market.getProposal(id, proposalId).terms.termsHash;
    }

    function approve(uint256 eurAllowance, uint256 usdAllowance) internal {
        VM.prank(SELLER);
        eur.approve(address(market), eurAllowance);
        VM.prank(BUYER);
        usd.approve(address(market), usdAllowance);
    }

    function accept(uint256 offerId, uint256 proposalId, bytes32 termsHash) internal {
        VM.prank(SELLER);
        market.acceptProposal(offerId, proposalId, active, termsHash);
    }
}

contract PricingTest is MarketFixture {
    function testCanonicalQuoteAndTermsHash() public {
        (uint256 offerId, uint256 proposalId, bytes32 hash) = canonicalProposal();
        MarketBook.Offer memory sellOffer = market.getOffer(offerId);
        MarketBook.Proposal memory proposal = market.getProposal(offerId, proposalId);
        MarketBook.ProposalTerms memory terms = proposal.terms;

        require(sellOffer.referenceQuote.rateMicros == 1_100_000 && sellOffer.baseAmountAtoms == AMOUNT);
        require(proposal.bidRateMicros == BID_RATE && proposal.expiresAt == BUYER_EXPIRY);
        require(terms.grossQuoteAtoms == GROSS && terms.totalBuyerAtoms == GROSS);
        require(terms.spreadAtoms == SPREAD && terms.penaltyAtoms == PENALTY);
        require(
            terms.sellerNetAtoms == SELLER_NET && terms.sellerNetAtoms + terms.spreadAtoms + terms.penaltyAtoms == GROSS
        );
        require(terms.economicWindowEnd == WINDOW_END && terms.economicsVersion == 1);
        bytes32 econ = keccak256(abi.encode(keccak256("LapLlace.MarketEconomics.v1"), economics()));
        require(terms.economicsHash == econ && terms.economicsHash == market.economicsHash());
        require(terms.sellerEpochs.groupEpoch == 2 && terms.sellerEpochs.walletEpoch == 1);
        require(terms.buyerEpochs.groupEpoch == 2 && terms.buyerEpochs.walletEpoch == 1);
        require(terms.treasuryEpochs.groupEpoch == 2 && terms.treasuryEpochs.walletEpoch == 1);
        require(
            proposal.consentedPolicyRef.configHash == active.configHash
                && proposal.consentedPolicyRef.activationEpoch == 1
        );

        proposal.terms.termsHash = bytes32(0);
        bytes32 rebuilt = keccak256(
            abi.encode(
                keccak256("LapLlace.MarketTerms.v1"), block.chainid, address(market), TREASURY, sellOffer, proposal
            )
        );
        require(hash == rebuilt && hash != bytes32(0));
    }

    function testDiscountIsAlreadyInBidAndFloorResidualStaysWithSeller() public {
        uint256 offerId = offer(AMOUNT, OFFER_EXPIRY);
        uint256 cheap = propose(offerId, BUYER, 1_034_000, BUYER_EXPIRY);
        MarketBook.ProposalTerms memory terms = market.getProposal(offerId, cheap).terms;
        require(terms.grossQuoteAtoms == 31_020_000 && terms.sellerNetAtoms == 30_399_600);
        require(terms.spreadAtoms + terms.penaltyAtoms == 620_400);

        uint256 tinyOffer = offer(199, OFFER_EXPIRY);
        uint256 tinyProposal = propose(tinyOffer, BUYER, 1_000_001, BUYER_EXPIRY);
        terms = market.getProposal(tinyOffer, tinyProposal).terms;
        require(terms.grossQuoteAtoms == 199 && terms.spreadAtoms == 1 && terms.penaltyAtoms == 1);
        require(terms.sellerNetAtoms == 197 && terms.totalBuyerAtoms == 199);
    }

    function testMaturityTMinusOneTAndTPlusOne() public {
        uint64 expiry = WINDOW_END + 2 days;
        uint256 offerId = offer(AMOUNT, expiry);
        VM.warp(WINDOW_END - 1);
        uint256 beforeId = propose(offerId, BUYER, BID_RATE, expiry);
        MarketBook.Proposal memory beforeCut = market.getProposal(offerId, beforeId);
        require(beforeCut.expiresAt == WINDOW_END && beforeCut.terms.penaltyAtoms == PENALTY);

        VM.warp(WINDOW_END);
        require(market.proposalStatus(offerId, beforeId) == MarketBook.ProposalStatus.Expired);
        uint256 atId = propose(offerId, BUYER, BID_RATE, expiry);
        MarketBook.Proposal memory atCut = market.getProposal(offerId, atId);
        require(atCut.expiresAt == expiry && atCut.terms.penaltyAtoms == 0);
        require(atCut.terms.spreadAtoms == SPREAD && atCut.terms.sellerNetAtoms == 32_016_600);

        VM.warp(WINDOW_END + 1);
        uint256 afterId = propose(offerId, BUYER, BID_RATE, expiry - 1);
        MarketBook.Proposal memory afterCut = market.getProposal(offerId, afterId);
        require(afterCut.expiresAt == expiry - 1 && afterCut.terms.penaltyAtoms == 0);
        require(afterCut.terms.termsHash != atCut.terms.termsHash);
        require(beforeCut.terms.termsHash == market.getProposal(offerId, beforeId).terms.termsHash);
    }

    function testInvalidEconomicsAndUint64WindowBoundary() public {
        MarketPricing.Config memory config = economics();
        config.spreadBps = 9900;
        VM.expectRevert(MarketPricing.InvalidEconomics.selector);
        new Market(eur, usd, TREASURY, referenceQuote(), config);

        config = economics();
        config.cycleStartsAt = type(uint64).max - config.cycleDurationSeconds;
        Market exactEnd = new Market(eur, usd, TREASURY, referenceQuote(), config);
        require(exactEnd.economicWindowEnd() == type(uint64).max);
        ++config.cycleStartsAt;
        VM.expectRevert(MarketPricing.EconomicWindowOutOfRange.selector);
        new Market(eur, usd, TREASURY, referenceQuote(), config);
    }

    function testPositiveInputsStillRequireAnAtomOfQuote() public {
        uint256 offerId = offer(1, OFFER_EXPIRY);
        VM.expectRevert(MarketPricing.ZeroGrossQuote.selector);
        VM.prank(BUYER);
        market.createProposal(offerId, 999_999, BUYER_EXPIRY, active);
    }

    function testMulDivHandlesFullWidthAndRejectsUnrepresentableGross() public {
        MarketPricing.Amounts memory amounts = MarketPricing.calculate(type(uint256).max, 1_000_000, 100, 100);
        require(amounts.gross == type(uint256).max && amounts.spread == type(uint256).max / 100);
        require(amounts.sellerNet + amounts.spread + amounts.penalty == amounts.gross);

        uint256 offerId = offer(type(uint256).max, OFFER_EXPIRY);
        VM.expectRevert(abi.encodeWithSignature("Panic(uint256)", 0x11));
        VM.prank(BUYER);
        market.createProposal(offerId, 1_000_001, BUYER_EXPIRY, active);
    }
}
