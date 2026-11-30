// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyRef} from "../interfaces/PolicyTypes.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../token/RestrictedCurrency.sol";

/// @notice Fixed EURf/USDf offer book. A concrete market supplies the proposal economics and atomic settlement.
abstract contract MarketBook {
    enum OfferStatus {
        Open,
        Settled,
        Cancelled,
        Expired
    }

    enum ProposalStatus {
        Live,
        Withdrawn,
        Rejected,
        Settled,
        Expired,
        StalePolicy,
        InvalidatedByOfferState
    }

    struct ReferenceQuote {
        bytes32 id;
        uint256 rateMicros;
        uint64 observedAt;
    }

    struct Offer {
        uint256 id;
        address seller;
        RestrictedCurrency baseToken;
        RestrictedCurrency quoteToken;
        uint256 baseAmountAtoms;
        ReferenceQuote referenceQuote;
        uint64 expiresAt;
        PolicyRef offeredPolicyRef;
        uint256 nonce;
    }

    struct PartyEpochs {
        uint64 groupEpoch;
        uint64 walletEpoch;
    }

    struct ProposalTerms {
        uint256 grossQuoteAtoms;
        uint256 spreadAtoms;
        uint256 penaltyAtoms;
        uint256 sellerNetAtoms;
        uint256 totalBuyerAtoms;
        uint64 economicsVersion;
        bytes32 economicsHash;
        uint64 economicWindowEnd;
        PartyEpochs sellerEpochs;
        PartyEpochs buyerEpochs;
        PartyEpochs treasuryEpochs;
        bytes32 termsHash;
    }

    struct Proposal {
        uint256 id;
        uint256 offerId;
        address buyer;
        uint256 bidRateMicros;
        uint64 expiresAt;
        PolicyRef consentedPolicyRef;
        ProposalTerms terms;
    }

    struct ProposalDraft {
        uint256 id;
        address buyer;
        uint256 bidRateMicros;
        uint64 latestExpiresAt;
        PolicyRef policyRef;
    }

    RestrictedCurrency public immutable baseToken;
    RestrictedCurrency public immutable quoteToken;
    address public immutable treasury;
    EligibilityRegistry public immutable eligibilityRegistry;
    PolicyRegistry public immutable policyRegistry;
    bytes32 public immutable referenceQuoteId;
    uint256 public immutable referenceRateMicros;
    uint64 public immutable referenceObservedAt;

    uint256 private offerCount;
    uint256 private proposalCount;
    mapping(address seller => uint256 nonce) private sellerNonces;
    mapping(uint256 offerId => Offer) private offers;
    mapping(uint256 proposalId => Proposal) private proposals;
    mapping(uint256 offerId => OfferStatus) private storedOfferStatus;
    mapping(uint256 proposalId => ProposalStatus) private storedProposalStatus;

    error InvalidPair();
    error InvalidTreasury();
    error InvalidReferenceQuote();
    error InvalidAmount();
    error InvalidExpiry();
    error UnknownOffer();
    error UnknownProposal();
    error Unauthorized();
    error BuyerUnlinked();
    error SameGroup();
    error PolicyChanged();
    error OfferTerminal();
    error ProposalTerminal();

    event OfferCreated(uint256 indexed offerId, address indexed seller);
    event ProposalCreated(uint256 indexed offerId, uint256 indexed proposalId, address indexed buyer);
    event ProposalWithdrawn(uint256 indexed offerId, uint256 indexed proposalId);
    event ProposalRejected(uint256 indexed offerId, uint256 indexed proposalId);
    event OfferCancelled(uint256 indexed offerId);

    constructor(
        RestrictedCurrency baseToken_,
        RestrictedCurrency quoteToken_,
        address treasury_,
        ReferenceQuote memory referenceQuote
    ) {
        if (
            address(baseToken_).code.length == 0 || address(quoteToken_).code.length == 0
                || baseToken_.asset() != EligibilityRegistry.Asset.EUR
                || quoteToken_.asset() != EligibilityRegistry.Asset.USD
        ) revert InvalidPair();

        EligibilityRegistry eligibility = baseToken_.eligibilityRegistry();
        PolicyRegistry policies = baseToken_.policyRegistry();
        if (
            address(quoteToken_.eligibilityRegistry()) != address(eligibility)
                || address(quoteToken_.policyRegistry()) != address(policies)
        ) {
            revert InvalidPair();
        }
        if (treasury_ == address(0)) revert InvalidTreasury();
        if (
            referenceQuote.id == bytes32(0) || referenceQuote.rateMicros == 0 || referenceQuote.observedAt == 0
                || referenceQuote.observedAt > block.timestamp
        ) revert InvalidReferenceQuote();

        baseToken = baseToken_;
        quoteToken = quoteToken_;
        treasury = treasury_;
        eligibilityRegistry = eligibility;
        policyRegistry = policies;
        referenceQuoteId = referenceQuote.id;
        referenceRateMicros = referenceQuote.rateMicros;
        referenceObservedAt = referenceQuote.observedAt;
    }

    function createOffer(uint256 baseAmountAtoms, uint64 expiresAt, PolicyRef calldata expectedPolicy)
        external
        returns (uint256 offerId)
    {
        if (baseAmountAtoms == 0) revert InvalidAmount();
        if (expiresAt <= block.timestamp) revert InvalidExpiry();
        _requireActivePolicy(expectedPolicy);

        offerId = ++offerCount;
        offers[offerId] = Offer({
            id: offerId,
            seller: msg.sender,
            baseToken: baseToken,
            quoteToken: quoteToken,
            baseAmountAtoms: baseAmountAtoms,
            referenceQuote: ReferenceQuote(referenceQuoteId, referenceRateMicros, referenceObservedAt),
            expiresAt: expiresAt,
            offeredPolicyRef: expectedPolicy,
            nonce: ++sellerNonces[msg.sender]
        });
        emit OfferCreated(offerId, msg.sender);
    }

    function createProposal(
        uint256 offerId,
        uint256 bidRateMicros,
        uint64 requestedExpiresAt,
        PolicyRef calldata expectedPolicy
    ) external returns (uint256 proposalId) {
        Offer storage offer = _getOffer(offerId);
        _requireOpen(offer);
        if (bidRateMicros == 0) revert InvalidAmount();
        if (requestedExpiresAt <= block.timestamp) revert InvalidExpiry();
        _requireActivePolicy(expectedPolicy);
        if (!_samePolicy(offer.offeredPolicyRef, expectedPolicy)) revert PolicyChanged();

        bytes32 buyerGroup = eligibilityRegistry.walletState(msg.sender).groupId;
        if (buyerGroup == bytes32(0)) revert BuyerUnlinked();
        if (buyerGroup == eligibilityRegistry.walletState(offer.seller).groupId) revert SameGroup();

        proposalId = proposalCount + 1;
        uint64 latestExpiry = requestedExpiresAt < offer.expiresAt ? requestedExpiresAt : offer.expiresAt;
        (ProposalTerms memory terms, uint64 expiresAt) = _buildProposalTerms(
            offer, ProposalDraft(proposalId, msg.sender, bidRateMicros, latestExpiry, expectedPolicy)
        );
        if (expiresAt <= block.timestamp || expiresAt > latestExpiry) revert InvalidExpiry();

        proposalCount = proposalId;
        proposals[proposalId] =
            Proposal(proposalId, offerId, msg.sender, bidRateMicros, expiresAt, expectedPolicy, terms);
        emit ProposalCreated(offerId, proposalId, msg.sender);
    }

    function withdrawProposal(uint256 offerId, uint256 proposalId) external {
        Offer storage offer = _getOffer(offerId);
        Proposal storage proposal = _getProposal(offer, proposalId);
        if (msg.sender != proposal.buyer) revert Unauthorized();
        _requireLive(offer, proposal);
        storedProposalStatus[proposalId] = ProposalStatus.Withdrawn;
        emit ProposalWithdrawn(offerId, proposalId);
    }

    function rejectProposal(uint256 offerId, uint256 proposalId) external {
        _settlementCandidate(offerId, proposalId);
        storedProposalStatus[proposalId] = ProposalStatus.Rejected;
        emit ProposalRejected(offerId, proposalId);
    }

    function cancelOffer(uint256 offerId) external {
        Offer storage offer = _getOffer(offerId);
        if (msg.sender != offer.seller) revert Unauthorized();
        _requireOpen(offer);
        storedOfferStatus[offerId] = OfferStatus.Cancelled;
        emit OfferCancelled(offerId);
    }

    function getOffer(uint256 offerId) external view returns (Offer memory) {
        return _getOffer(offerId);
    }

    function getProposal(uint256 offerId, uint256 proposalId) external view returns (Proposal memory) {
        return _getProposal(_getOffer(offerId), proposalId);
    }

    function offerStatus(uint256 offerId) external view returns (OfferStatus) {
        return _offerStatus(_getOffer(offerId));
    }

    function proposalStatus(uint256 offerId, uint256 proposalId) external view returns (ProposalStatus) {
        Offer storage offer = _getOffer(offerId);
        return _proposalStatus(offer, _getProposal(offer, proposalId));
    }

    /// @dev The draft contains identity, policy and the latest possible expiry.
    /// The market computes final economics, epochs and hash using the returned exclusive expiry.
    function _buildProposalTerms(Offer storage offer, ProposalDraft memory draft)
        internal
        view
        virtual
        returns (ProposalTerms memory terms, uint64 expiresAt);

    function _settlementCandidate(uint256 offerId, uint256 proposalId)
        internal
        view
        returns (Offer storage offer, Proposal storage proposal)
    {
        offer = _getOffer(offerId);
        proposal = _getProposal(offer, proposalId);
        if (msg.sender != offer.seller) revert Unauthorized();
        _requireLive(offer, proposal);
    }

    /// @dev Use inside the atomic settlement transaction after revalidation and before token transfers.
    function _markSettled(uint256 offerId, uint256 proposalId) internal {
        _settlementCandidate(offerId, proposalId);
        storedOfferStatus[offerId] = OfferStatus.Settled;
        storedProposalStatus[proposalId] = ProposalStatus.Settled;
    }

    function _getOffer(uint256 offerId) internal view returns (Offer storage offer) {
        offer = offers[offerId];
        if (offer.id == 0) revert UnknownOffer();
    }

    function _getProposal(Offer storage offer, uint256 proposalId) internal view returns (Proposal storage proposal) {
        proposal = proposals[proposalId];
        if (proposal.offerId != offer.id) revert UnknownProposal();
    }

    function _requireActivePolicy(PolicyRef memory expectedPolicy) internal view {
        if (!_samePolicy(expectedPolicy, policyRegistry.activePolicy())) revert PolicyChanged();
    }

    function _requireOpen(Offer storage offer) private view {
        if (_offerStatus(offer) != OfferStatus.Open) revert OfferTerminal();
    }

    function _requireLive(Offer storage offer, Proposal storage proposal) private view {
        _requireOpen(offer);
        ProposalStatus status = _proposalStatus(offer, proposal);
        if (status == ProposalStatus.StalePolicy) revert PolicyChanged();
        if (status != ProposalStatus.Live) revert ProposalTerminal();
    }

    function _offerStatus(Offer storage offer) private view returns (OfferStatus) {
        OfferStatus status = storedOfferStatus[offer.id];
        if (status == OfferStatus.Open && block.timestamp >= offer.expiresAt) return OfferStatus.Expired;
        return status;
    }

    function _proposalStatus(Offer storage offer, Proposal storage proposal) private view returns (ProposalStatus) {
        ProposalStatus status = storedProposalStatus[proposal.id];
        if (status != ProposalStatus.Live) return status;
        if (_offerStatus(offer) != OfferStatus.Open) return ProposalStatus.InvalidatedByOfferState;
        if (block.timestamp >= proposal.expiresAt) return ProposalStatus.Expired;
        if (!_samePolicy(proposal.consentedPolicyRef, policyRegistry.activePolicy())) {
            return ProposalStatus.StalePolicy;
        }
        return ProposalStatus.Live;
    }

    function _samePolicy(PolicyRef memory left, PolicyRef memory right) private pure returns (bool) {
        return left.configHash == right.configHash && left.activationEpoch == right.activationEpoch;
    }
}
