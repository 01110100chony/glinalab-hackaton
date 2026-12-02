// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Market} from "../../src/market/Market.sol";
import {MarketBook} from "../../src/market/MarketBook.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";
import {MarketFixture} from "../unit/Pricing.t.sol";

contract SystemInvariantTest is MarketFixture {
    function testFuzzSettlementSequence(bytes32 seedValue) public {
        (uint256 offerId, uint256 proposalId, bytes32 termsHash) = canonicalProposal();
        approve(AMOUNT, GROSS);
        uint256 initialEur = eur.totalSupply();
        uint256 initialUsd = usd.totalSupply();
        bool settled;

        for (uint256 index; index < 16; ++index) {
            uint256 action = uint8(seedValue[index]) % 7;
            if (action == 0) {
                registry.setWalletSuspended(TREASURY, true);
            } else if (action == 1) {
                registry.setWalletSuspended(TREASURY, false);
            } else if (action == 2) {
                approve(0, 0);
            } else if (action == 3) {
                approve(AMOUNT, GROSS);
            } else if (action == 4) {
                VM.warp(OFFER_EXPIRY);
            } else {
                bytes32 beforeAccept = bookAndLedger(offerId, proposalId);
                VM.prank(action == 5 ? SELLER : BUYER);
                (bool success,) = address(market)
                    .call(abi.encodeCall(Market.acceptProposal, (offerId, proposalId, active, termsHash)));
                if (success) {
                    require(action == 5 && !settled, "wrong actor or duplicate settlement");
                    require(market.offerStatus(offerId) == MarketBook.OfferStatus.Settled, "offer not settled");
                    require(
                        market.proposalStatus(offerId, proposalId) == MarketBook.ProposalStatus.Settled,
                        "proposal not settled"
                    );
                    require(eur.allowance(SELLER, address(market)) == 0, "EUR allowance not consumed");
                    require(usd.allowance(BUYER, address(market)) == 0, "USD allowance not consumed");
                    settled = true;
                } else {
                    require(bookAndLedger(offerId, proposalId) == beforeAccept, "revert changed state");
                }
            }

            invariantLedger(eur, initialEur);
            invariantLedger(usd, initialUsd);
            require(usd.balanceOf(TREASURY) == 15_000_000 + (settled ? TREASURY_ATOMS : 0), "treasury credit drift");
            require(eur.balanceOf(BUYER) == 10_000_000 + (settled ? AMOUNT : 0), "buyer credit drift");
        }
    }

    function bookAndLedger(uint256 offerId, uint256 proposalId) private view returns (bytes32) {
        return keccak256(
            abi.encode(
                market.offerStatus(offerId),
                market.proposalStatus(offerId, proposalId),
                tokenLedger(eur),
                tokenLedger(usd)
            )
        );
    }

    function tokenLedger(RestrictedCurrency token) private view returns (bytes32) {
        return keccak256(
            abi.encode(
                token.totalSupply(),
                token.balanceOf(SELLER),
                token.balanceOf(BUYER),
                token.balanceOf(OTHER_BUYER),
                token.balanceOf(TREASURY),
                token.balanceOf(RESERVE),
                token.groupBalance(SELLER_GROUP),
                token.groupBalance(BUYER_GROUP),
                token.groupBalance(TREASURY_GROUP),
                token.groupBalance(RESERVE_GROUP),
                token.allowance(SELLER, address(market)),
                token.allowance(BUYER, address(market))
            )
        );
    }

    function invariantLedger(RestrictedCurrency token, uint256 initial) private view {
        uint256 seller = token.balanceOf(SELLER);
        uint256 buyer = token.balanceOf(BUYER) + token.balanceOf(OTHER_BUYER);
        uint256 treasury = token.balanceOf(TREASURY);
        uint256 reserve = token.balanceOf(RESERVE);
        require(token.totalSupply() == initial && seller + buyer + treasury + reserve == initial, "conservation failed");
        require(
            token.groupBalance(SELLER_GROUP) == seller && token.groupBalance(BUYER_GROUP) == buyer
                && token.groupBalance(TREASURY_GROUP) == treasury && token.groupBalance(RESERVE_GROUP) == reserve,
            "aggregate drift"
        );
    }
}
