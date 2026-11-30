// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {PolicyConfig, PolicyRef} from "../interfaces/PolicyTypes.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {RestrictedCurrency} from "../token/RestrictedCurrency.sol";
import {MarketBook} from "./MarketBook.sol";
import {MarketPricing} from "./MarketPricing.sol";
import {SettlementPlan} from "./SettlementPlan.sol";
import {SettlementPreview} from "./SettlementPreview.sol";

/// @notice Settles an entire EURf/USDf offer against a single proposal in one transaction.
contract Market is MarketBook, ReentrancyGuard {
    using SafeERC20 for IERC20;

    bytes32 public constant ECONOMICS_DOMAIN = keccak256("LapLlace.MarketEconomics.v1");
    bytes32 public constant TERMS_DOMAIN = keccak256("LapLlace.MarketTerms.v1");

    struct Participants {
        address[3] wallets;
        bytes32[3] groups;
        PartyEpochs[3] epochs;
    }

    uint64 public immutable economicsVersion;
    uint64 public immutable cycleStartsAt;
    uint64 public immutable economicWindowEnd;
    uint16 public immutable spreadBps;
    uint16 public immutable earlyPenaltyBps;
    bytes32 public immutable economicsHash;

    error TermsChanged();
    error ParticipantUnlinked(address wallet);
    error EligibilityChanged();
    error EconomicWindowChanged();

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

    constructor(
        RestrictedCurrency base,
        RestrictedCurrency quote,
        address treasury_,
        ReferenceQuote memory reference_,
        MarketPricing.Config memory economics
    ) MarketBook(base, quote, treasury_, reference_) {
        economicWindowEnd = MarketPricing.validate(economics);
        economicsVersion = economics.version;
        cycleStartsAt = economics.cycleStartsAt;
        spreadBps = economics.spreadBps;
        earlyPenaltyBps = economics.earlyPenaltyBps;
        economicsHash = keccak256(abi.encode(ECONOMICS_DOMAIN, economics));
    }

    function acceptProposal(
        uint256 offerId,
        uint256 proposalId,
        PolicyRef calldata expectedPolicy,
        bytes32 expectedTermsHash
    ) external nonReentrant {
        (Offer storage offer, Proposal storage proposal) = _settlementCandidate(offerId, proposalId);
        (PolicyConfig memory policy, PolicyRef memory active) = policyRegistry.activePolicyConfig();
        if (
            expectedPolicy.configHash != active.configHash || expectedPolicy.activationEpoch != active.activationEpoch
                || expectedPolicy.configHash != proposal.consentedPolicyRef.configHash
                || expectedPolicy.activationEpoch != proposal.consentedPolicyRef.activationEpoch
        ) revert PolicyChanged();
        if (expectedTermsHash != proposal.terms.termsHash || expectedTermsHash != _hashTerms(offer, proposal)) {
            revert TermsChanged();
        }

        Participants memory participants = _participants(offer.seller, proposal.buyer);
        _requireEpochs(participants.epochs, proposal.terms);
        _requireEconomics(offer.baseAmountAtoms, proposal);

        uint256 treasuryAtoms = proposal.terms.spreadAtoms + proposal.terms.penaltyAtoms;
        SettlementPlan.Step[3] memory steps =
            SettlementPlan.build(offer.baseAmountAtoms, proposal.terms.sellerNetAtoms, treasuryAtoms);
        RestrictedCurrency[2] memory tokens = [baseToken, quoteToken];
        SettlementPreview.run(
            policy,
            SettlementPreview.capture(
                eligibilityRegistry, tokens, participants.wallets, participants.groups, steps, address(this)
            ),
            steps
        );

        _markSettled(offerId, proposalId);
        _executeSteps(tokens, participants.wallets, steps);
        emit TradeSettled(
            offerId,
            proposalId,
            expectedTermsHash,
            offer.seller,
            proposal.buyer,
            treasury,
            offer.baseAmountAtoms,
            proposal.terms.sellerNetAtoms,
            treasuryAtoms
        );
    }

    function _buildProposalTerms(Offer storage offer, ProposalDraft memory draft)
        internal
        view
        override
        returns (ProposalTerms memory terms, uint64 expiresAt)
    {
        expiresAt = draft.latestExpiresAt;
        if (block.timestamp < economicWindowEnd && economicWindowEnd < expiresAt) expiresAt = economicWindowEnd;

        MarketPricing.Amounts memory amounts = _currentPrice(offer.baseAmountAtoms, draft.bidRateMicros);
        Participants memory participants = _participants(offer.seller, draft.buyer);
        terms.grossQuoteAtoms = amounts.gross;
        terms.spreadAtoms = amounts.spread;
        terms.penaltyAtoms = amounts.penalty;
        terms.sellerNetAtoms = amounts.sellerNet;
        terms.totalBuyerAtoms = amounts.gross;
        terms.economicsVersion = economicsVersion;
        terms.economicsHash = economicsHash;
        terms.economicWindowEnd = economicWindowEnd;
        terms.sellerEpochs = participants.epochs[SettlementPlan.SELLER];
        terms.buyerEpochs = participants.epochs[SettlementPlan.BUYER];
        terms.treasuryEpochs = participants.epochs[SettlementPlan.TREASURY];
        terms.termsHash = _hashTerms(
            offer, Proposal(draft.id, offer.id, draft.buyer, draft.bidRateMicros, expiresAt, draft.policyRef, terms)
        );
    }

    function _participants(address seller, address buyer) private view returns (Participants memory participants) {
        participants.wallets = [seller, buyer, treasury];
        for (uint256 i; i < participants.wallets.length; ++i) {
            address wallet = participants.wallets[i];
            EligibilityRegistry.WalletState memory state = eligibilityRegistry.walletState(wallet);
            if (state.groupId == bytes32(0)) revert ParticipantUnlinked(wallet);
            participants.groups[i] = state.groupId;
            participants.epochs[i] = PartyEpochs(eligibilityRegistry.groupState(state.groupId).epoch, state.epoch);
        }

        bytes32[3] memory groups = participants.groups;
        if (groups[0] == groups[1] || groups[0] == groups[2] || groups[1] == groups[2]) revert SameGroup();
    }

    function _requireEpochs(PartyEpochs[3] memory current, ProposalTerms storage terms) private view {
        if (
            !_sameEpochs(current[SettlementPlan.SELLER], terms.sellerEpochs)
                || !_sameEpochs(current[SettlementPlan.BUYER], terms.buyerEpochs)
                || !_sameEpochs(current[SettlementPlan.TREASURY], terms.treasuryEpochs)
        ) revert EligibilityChanged();
    }

    function _sameEpochs(PartyEpochs memory current, PartyEpochs storage recorded) private view returns (bool) {
        return current.groupEpoch == recorded.groupEpoch && current.walletEpoch == recorded.walletEpoch;
    }

    function _currentPrice(uint256 baseAtoms, uint256 bidRateMicros)
        private
        view
        returns (MarketPricing.Amounts memory)
    {
        uint16 penaltyBps = block.timestamp < economicWindowEnd ? earlyPenaltyBps : 0;
        return MarketPricing.calculate(baseAtoms, bidRateMicros, spreadBps, penaltyBps);
    }

    function _requireEconomics(uint256 baseAtoms, Proposal storage proposal) private view {
        ProposalTerms storage terms = proposal.terms;
        if (
            terms.economicsVersion != economicsVersion || terms.economicsHash != economicsHash
                || terms.economicWindowEnd != economicWindowEnd
                || (block.timestamp < economicWindowEnd && proposal.expiresAt > economicWindowEnd)
        ) revert EconomicWindowChanged();

        MarketPricing.Amounts memory price = _currentPrice(baseAtoms, proposal.bidRateMicros);
        if (
            price.gross != terms.grossQuoteAtoms || price.spread != terms.spreadAtoms
                || price.penalty != terms.penaltyAtoms || price.sellerNet != terms.sellerNetAtoms
                || price.gross != terms.totalBuyerAtoms
        ) revert EconomicWindowChanged();
    }

    function _hashTerms(Offer memory offer, Proposal memory proposal) private view returns (bytes32) {
        // The encoded proposal includes this field as zero so the preimage never contains its own hash.
        proposal.terms.termsHash = bytes32(0);
        return keccak256(abi.encode(TERMS_DOMAIN, block.chainid, address(this), treasury, offer, proposal));
    }

    function _executeSteps(
        RestrictedCurrency[2] memory tokens,
        address[3] memory wallets,
        SettlementPlan.Step[3] memory steps
    ) private {
        for (uint256 i; i < steps.length; ++i) {
            SettlementPlan.Step memory step = steps[i];
            if (step.amount == 0) continue;
            IERC20(address(tokens[uint256(step.asset)]))
                .safeTransferFrom(wallets[step.from], wallets[step.to], step.amount);
        }
    }
}
