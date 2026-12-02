// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {MarketPricing} from "../../src/market/MarketPricing.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";

contract CleanupActor {
    function offer(Market market, PolicyRef calldata active, uint64 expiresAt) external returns (uint256) {
        return market.createOffer(30_000_000, expiresAt, active);
    }

    function propose(Market market, uint256 offerId, PolicyRef calldata active, uint64 expiresAt)
        external
        returns (uint256)
    {
        return market.createProposal(offerId, 1_078_000, expiresAt, active);
    }

    function approve(RestrictedCurrency token, Market market, uint256 amount) external {
        require(token.approve(address(market), amount));
    }

    function cancel(Market market, uint256 offerId) external {
        market.cancelOffer(offerId);
    }

    function accept(Market market, uint256 offerId, uint256 proposalId, PolicyRef calldata active, bytes32 termsHash)
        external
    {
        market.acceptProposal(offerId, proposalId, active, termsHash);
    }
}

/// @dev The entrypoint also runs in a single Anvil eth_call with the test runtime installed as a local code override.
contract I20CleanupTest {
    bytes32 private constant SELLER = bytes32("seller");
    bytes32 private constant BUYER = bytes32("buyer");
    bytes32 private constant TREASURY = bytes32("treasury");
    uint256 private constant LOT = 30_000_000;
    uint256 private constant GROSS = 32_340_000;

    struct Fixture {
        Market market;
        RestrictedCurrency eur;
        RestrictedCurrency usd;
        EligibilityRegistry registry;
        CleanupActor seller;
        CleanupActor buyer;
        address treasury;
        PolicyRef active;
        uint64 expiry;
    }

    function _wallet(EligibilityRegistry registry, bytes32 groupId, address wallet, uint8 jurisdiction) private {
        registry.registerGroup(groupId, 0, 0);
        registry.configureGroup(groupId, true, jurisdiction, uint64(block.timestamp + 31 days));
        registry.linkWallet(wallet, groupId);
    }

    function _setup() private returns (Fixture memory f) {
        uint64 nowAt = uint64(block.timestamp);
        f.expiry = nowAt + 1 days;
        f.registry = new EligibilityRegistry(address(this));
        f.seller = new CleanupActor();
        f.buyer = new CleanupActor();
        f.treasury = address(0xA550);
        _wallet(f.registry, SELLER, address(f.seller), 2);
        _wallet(f.registry, BUYER, address(f.buyer), 1);
        _wallet(f.registry, TREASURY, f.treasury, 1);
        PolicyRegistry policy =
            new PolicyRegistry(address(this), PolicyConfig(1, AssetPolicy(10_000, 0), AssetPolicy(10_000, 0), 1632));
        f.active = policy.activePolicy();
        RestrictedCurrency.Allocation[] memory balances = new RestrictedCurrency.Allocation[](3);
        balances[0] = RestrictedCurrency.Allocation(address(f.seller), LOT);
        balances[1] = RestrictedCurrency.Allocation(address(f.buyer), 120_000_000);
        balances[2] = RestrictedCurrency.Allocation(f.treasury, 180_000_000);
        f.eur = new RestrictedCurrency(f.registry, policy, EligibilityRegistry.Asset.EUR, balances);
        balances[0].amount = 31_693_200;
        balances[1].amount = 287_660_000;
        balances[2].amount = 140_646_800;
        f.usd = new RestrictedCurrency(f.registry, policy, EligibilityRegistry.Asset.USD, balances);
        f.market = new Market(
            f.eur,
            f.usd,
            f.treasury,
            MarketBook.ReferenceQuote(bytes32("quote"), 1_100_000, nowAt),
            MarketPricing.Config(1, nowAt, 30 days, 100, 100)
        );
    }

    function _positions(Fixture memory f) private view returns (bytes32) {
        address[3] memory actors = [address(f.seller), address(f.buyer), f.treasury];
        bytes32[3] memory groups = [SELLER, BUYER, TREASURY];
        uint256[14] memory values;
        for (uint256 i; i < actors.length; ++i) {
            values[4 * i] = f.eur.balanceOf(actors[i]);
            values[4 * i + 1] = f.usd.balanceOf(actors[i]);
            values[4 * i + 2] = f.eur.groupBalance(groups[i]);
            values[4 * i + 3] = f.usd.groupBalance(groups[i]);
        }
        values[12] = f.eur.totalSupply();
        values[13] = f.usd.totalSupply();
        return keccak256(abi.encode(values));
    }

    function proveSettlement() external returns (uint256 settleGas) {
        Fixture memory f = _setup();
        uint256 id = f.seller.offer(f.market, f.active, f.expiry);
        uint256 proposal = f.buyer.propose(f.market, id, f.active, f.expiry);
        bytes32 terms = f.market.getProposal(id, proposal).terms.termsHash;
        f.seller.approve(f.eur, f.market, LOT);
        f.buyer.approve(f.usd, f.market, GROSS);
        uint256 sellerUsd = f.usd.balanceOf(address(f.seller));
        uint256 buyerEur = f.eur.balanceOf(address(f.buyer));
        uint256 buyerUsd = f.usd.balanceOf(address(f.buyer));
        uint256 treasuryUsd = f.usd.balanceOf(f.treasury);
        uint256 start = gasleft();
        f.seller.accept(f.market, id, proposal, f.active, terms);
        settleGas = start - gasleft();
        require(f.eur.balanceOf(address(f.seller)) == 0 && f.eur.balanceOf(address(f.buyer)) == buyerEur + LOT);
        require(f.usd.balanceOf(address(f.seller)) == sellerUsd + 31_693_200);
        require(f.usd.balanceOf(address(f.buyer)) == buyerUsd - GROSS);
        require(f.usd.balanceOf(f.treasury) == treasuryUsd + 646_800);
        require(f.eur.allowance(address(f.seller), address(f.market)) == 0);
        require(f.usd.allowance(address(f.buyer), address(f.market)) == 0);
        require(f.market.offerStatus(id) == MarketBook.OfferStatus.Settled);
        require(f.market.proposalStatus(id, proposal) == MarketBook.ProposalStatus.Settled);
    }

    function _verifyBlocked(Fixture memory f, uint256 id, uint256 proposal, bytes32 terms, bytes32 before) private {
        try f.seller.accept(f.market, id, proposal, f.active, terms) {
            revert("old consent unexpectedly settled");
        } catch (bytes memory reason) {
            require(bytes4(reason) == Market.EligibilityChanged.selector);
        }
        require(f.market.offerStatus(id) == MarketBook.OfferStatus.Open);
        require(f.market.proposalStatus(id, proposal) == MarketBook.ProposalStatus.Live);
        require(f.eur.allowance(address(f.seller), address(f.market)) == LOT);
        require(f.usd.allowance(address(f.buyer), address(f.market)) == GROSS);
        require(_positions(f) == before);
    }

    function proveCleanup() external returns (uint256 cancelGas, uint256 eurGas, uint256 usdGas) {
        Fixture memory f = _setup();
        uint256 id = f.seller.offer(f.market, f.active, f.expiry);
        uint256 proposal = f.buyer.propose(f.market, id, f.active, f.expiry);
        bytes32 terms = f.market.getProposal(id, proposal).terms.termsHash;
        f.seller.approve(f.eur, f.market, LOT);
        f.buyer.approve(f.usd, f.market, GROSS);
        bytes32 before = _positions(f);
        f.registry.setWalletSuspended(f.treasury, true);
        EligibilityRegistry.WalletState memory treasury = f.registry.walletState(f.treasury);
        require(treasury.epoch == 2 && treasury.suspended);
        _verifyBlocked(f, id, proposal, terms, before);
        f.registry.setWalletSuspended(f.treasury, false);
        treasury = f.registry.walletState(f.treasury);
        require(treasury.epoch == 3 && !treasury.suspended);
        _verifyBlocked(f, id, proposal, terms, before);

        try f.buyer.cancel(f.market, id) {
            revert("buyer cancelled seller offer");
        } catch (bytes memory reason) {
            require(bytes4(reason) == MarketBook.Unauthorized.selector);
        }
        uint256 start = gasleft();
        f.seller.cancel(f.market, id);
        cancelGas = start - gasleft();
        start = gasleft();
        f.seller.approve(f.eur, f.market, 0);
        eurGas = start - gasleft();
        start = gasleft();
        f.buyer.approve(f.usd, f.market, 0);
        usdGas = start - gasleft();

        require(f.market.offerStatus(id) == MarketBook.OfferStatus.Cancelled);
        require(f.market.proposalStatus(id, proposal) == MarketBook.ProposalStatus.InvalidatedByOfferState);
        require(f.eur.allowance(address(f.seller), address(f.market)) == 0);
        require(f.usd.allowance(address(f.buyer), address(f.market)) == 0);
        require(_positions(f) == before);
    }

    function testCleanupAfterRestorePreservesPositionsAndRejectsOtherSeller() external {
        (uint256 cancelGas, uint256 eurGas, uint256 usdGas) = this.proveCleanup();
        require(cancelGas > 0 && eurGas > 0 && usdGas > 0);
    }

    function testSettlementWithExactApprovalsExecutesAllThreeLegs() external {
        require(this.proveSettlement() > 0);
    }
}
