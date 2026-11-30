// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {PolicyConfig, PolicyRef} from "../interfaces/PolicyTypes.sol";
import {Market} from "../market/Market.sol";
import {MarketBook} from "../market/MarketBook.sol";
import {MarketPricing} from "../market/MarketPricing.sol";
import {SettlementPlan} from "../market/SettlementPlan.sol";
import {SettlementPreview} from "../market/SettlementPreview.sol";
import {TransferRules} from "../policy/TransferRules.sol";
import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../token/RestrictedCurrency.sol";

/// @notice Read-only policy comparisons for the project Market and its two RestrictedCurrency tokens.
contract MarketLens {
    enum AdministrativeCode {
        None,
        OfferTerminal,
        ProposalTerminal,
        PolicyChanged,
        EligibilityChanged,
        EconomicWindowChanged
    }

    enum MaterialFailure {
        None,
        Allowance,
        Policy,
        Balance
    }

    struct TradePreview {
        bytes32 evaluatedConfigHash;
        PolicyRef observedActive;
        bool materialAllowed;
        AdministrativeCode administrativeCode;
        bool requiresReconsent;
        uint8 failedStep;
        uint256 blockNumber;
        uint256 blockTimestamp;
        SettlementPlan.Step[3] steps;
        MaterialFailure failure;
        uint256 availableAtoms;
        uint256 requiredAtoms;
        TransferRules.MaterialDecision decision;
    }

    struct TradeSnapshot {
        PolicyConfig activeConfig;
        PolicyRef activeRef;
        PolicyRef consentedRef;
        AdministrativeCode administrativeCode;
        SettlementPlan.Step[3] steps;
        SettlementPreview.Snapshot settlement;
    }

    error InvalidCandidate();
    error InvalidParticipants();

    Market public immutable market;

    constructor(Market market_) {
        market = market_;
    }

    /// @notice Evaluate the candidate against the current state at the chosen RPC block.
    function previewTrade(PolicyConfig calldata candidateConfig, uint256 offerId, uint256 proposalId)
        external
        view
        returns (TradePreview memory)
    {
        _validateCandidate(candidateConfig);
        TradeSnapshot memory snapshot = _capture(offerId, proposalId);
        return _evaluate(candidateConfig, market.policyRegistry().hashConfig(candidateConfig), snapshot);
    }

    /// @notice Capture once and compare both policies against exactly the same pre-trade state.
    function compareTrade(PolicyConfig calldata candidateConfig, uint256 offerId, uint256 proposalId)
        external
        view
        returns (TradePreview memory active, TradePreview memory candidate)
    {
        _validateCandidate(candidateConfig);
        TradeSnapshot memory snapshot = _capture(offerId, proposalId);
        active = _evaluate(snapshot.activeConfig, snapshot.activeRef.configHash, snapshot);
        candidate = _evaluate(candidateConfig, market.policyRegistry().hashConfig(candidateConfig), snapshot);
    }

    /// @dev The external boundary permits catching the settlement errors and gives each call a fresh overlay.
    function evaluateSettlement(
        PolicyConfig calldata policy,
        SettlementPreview.Snapshot calldata snapshot,
        SettlementPlan.Step[3] calldata steps
    ) external pure {
        SettlementPreview.run(policy, snapshot, steps);
    }

    function _capture(uint256 offerId, uint256 proposalId) private view returns (TradeSnapshot memory snapshot) {
        MarketBook.Offer memory offer = market.getOffer(offerId);
        MarketBook.Proposal memory proposal = market.getProposal(offerId, proposalId);
        PolicyRegistry policies = market.policyRegistry();
        (snapshot.activeConfig, snapshot.activeRef) = policies.activePolicyConfig();
        snapshot.consentedRef = proposal.consentedPolicyRef;

        EligibilityRegistry registry = market.eligibilityRegistry();
        address[3] memory wallets = [offer.seller, proposal.buyer, market.treasury()];
        bytes32[3] memory groups;
        MarketBook.PartyEpochs[3] memory recorded =
            [proposal.terms.sellerEpochs, proposal.terms.buyerEpochs, proposal.terms.treasuryEpochs];
        bool epochsChanged;
        for (uint256 i; i < wallets.length; ++i) {
            EligibilityRegistry.WalletState memory state = registry.walletState(wallets[i]);
            groups[i] = state.groupId;
            if (state.groupId == 0) revert InvalidParticipants();
            if (
                state.epoch != recorded[i].walletEpoch
                    || registry.groupState(state.groupId).epoch != recorded[i].groupEpoch
            ) {
                epochsChanged = true;
            }
        }
        if (groups[0] == groups[1] || groups[0] == groups[2] || groups[1] == groups[2]) revert InvalidParticipants();

        snapshot.administrativeCode = _administration(offer, proposal, epochsChanged);
        snapshot.steps = SettlementPlan.build(
            offer.baseAmountAtoms,
            proposal.terms.sellerNetAtoms,
            proposal.terms.spreadAtoms + proposal.terms.penaltyAtoms
        );
        RestrictedCurrency[2] memory tokens = [market.baseToken(), market.quoteToken()];
        snapshot.settlement =
            SettlementPreview.capture(registry, tokens, wallets, groups, snapshot.steps, address(market));
    }

    function _administration(MarketBook.Offer memory offer, MarketBook.Proposal memory proposal, bool epochsChanged)
        private
        view
        returns (AdministrativeCode)
    {
        if (market.offerStatus(offer.id) != MarketBook.OfferStatus.Open) return AdministrativeCode.OfferTerminal;
        MarketBook.ProposalStatus status = market.proposalStatus(offer.id, proposal.id);
        if (status == MarketBook.ProposalStatus.StalePolicy) return AdministrativeCode.PolicyChanged;
        if (status != MarketBook.ProposalStatus.Live) return AdministrativeCode.ProposalTerminal;
        if (epochsChanged) return AdministrativeCode.EligibilityChanged;

        MarketBook.ProposalTerms memory terms = proposal.terms;
        uint64 windowEnd = market.economicWindowEnd();
        MarketPricing.Amounts memory price = MarketPricing.calculate(
            offer.baseAmountAtoms,
            proposal.bidRateMicros,
            market.spreadBps(),
            block.timestamp < windowEnd ? market.earlyPenaltyBps() : 0
        );
        if (
            terms.economicsVersion != market.economicsVersion() || terms.economicsHash != market.economicsHash()
                || terms.economicWindowEnd != windowEnd
                || (block.timestamp < windowEnd && proposal.expiresAt > windowEnd)
                || price.gross != terms.grossQuoteAtoms || price.spread != terms.spreadAtoms
                || price.penalty != terms.penaltyAtoms || price.sellerNet != terms.sellerNetAtoms
                || price.gross != terms.totalBuyerAtoms
        ) return AdministrativeCode.EconomicWindowChanged;
        return AdministrativeCode.None;
    }

    function _evaluate(PolicyConfig memory policy, bytes32 configHash, TradeSnapshot memory snapshot)
        private
        view
        returns (TradePreview memory result)
    {
        result.evaluatedConfigHash = configHash;
        result.observedActive = snapshot.activeRef;
        result.administrativeCode = snapshot.administrativeCode;
        bool changedPolicy = configHash != snapshot.activeRef.configHash
            || configHash != snapshot.consentedRef.configHash
            || snapshot.activeRef.activationEpoch != snapshot.consentedRef.activationEpoch;
        result.requiresReconsent = changedPolicy || snapshot.administrativeCode == AdministrativeCode.EligibilityChanged
            || snapshot.administrativeCode == AdministrativeCode.EconomicWindowChanged;
        if (changedPolicy && result.administrativeCode == AdministrativeCode.None) {
            result.administrativeCode = AdministrativeCode.PolicyChanged;
        }
        result.blockNumber = block.number;
        result.blockTimestamp = block.timestamp;
        result.steps = snapshot.steps;
        try this.evaluateSettlement(policy, snapshot.settlement, snapshot.steps) {
            result.materialAllowed = true;
            result.failedStep = type(uint8).max;
        } catch (bytes memory reason) {
            _decodeFailure(result, reason);
        }
    }

    function _decodeFailure(TradePreview memory result, bytes memory reason) private pure {
        bytes4 selector = bytes4(reason);
        if (
            selector != SettlementPreview.SettlementPolicyDenied.selector
                && selector != SettlementPreview.AllowanceTooLow.selector
                && selector != SettlementPreview.BalanceTooLow.selector
        ) {
            assembly ("memory-safe") {
                revert(add(reason, 32), mload(reason))
            }
        }
        bytes memory args = new bytes(reason.length - 4);
        for (uint256 i; i < args.length; ++i) {
            args[i] = reason[i + 4];
        }
        if (selector == SettlementPreview.SettlementPolicyDenied.selector) {
            result.failure = MaterialFailure.Policy;
            (
                result.failedStep,
                result.decision.primaryFailure,
                result.decision.failureMask,
                result.decision.availableAt,
                result.decision.maxIncomingAtoms
            ) = abi.decode(args, (uint8, TransferRules.Failure, uint256, uint64, uint256));
        } else {
            result.failure = selector == SettlementPreview.AllowanceTooLow.selector
                ? MaterialFailure.Allowance
                : MaterialFailure.Balance;
            (result.failedStep, result.availableAtoms, result.requiredAtoms) =
                abi.decode(args, (uint8, uint256, uint256));
        }
    }

    function _validateCandidate(PolicyConfig calldata config) private pure {
        // PolicyRegistry currently keeps the predicate private. Keep format v1 and its bounds in lockstep.
        if (
            config.formatVersion != 1 || config.eur.maxConcentrationBps == 0 || config.eur.maxConcentrationBps > 10_000
                || config.usd.maxConcentrationBps == 0 || config.usd.maxConcentrationBps > 10_000
                || config.allowedPairsMask & 0x111f != 0
        ) revert InvalidCandidate();
    }
}
