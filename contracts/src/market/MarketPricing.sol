// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

library MarketPricing {
    uint256 internal constant RATE_SCALE = 1_000_000;
    uint256 internal constant BPS_SCALE = 10_000;

    struct Config {
        uint64 version;
        uint64 cycleStartsAt;
        uint64 cycleDurationSeconds;
        uint16 spreadBps;
        uint16 earlyPenaltyBps;
    }

    struct Amounts {
        uint256 gross;
        uint256 spread;
        uint256 penalty;
        uint256 sellerNet;
    }

    error InvalidEconomics();
    error EconomicWindowOutOfRange();
    error ZeroGrossQuote();

    function validate(Config memory config) internal pure returns (uint64) {
        if (
            config.version == 0 || config.cycleDurationSeconds == 0
                || uint256(config.spreadBps) + config.earlyPenaltyBps >= BPS_SCALE
        ) revert InvalidEconomics();

        uint256 end = uint256(config.cycleStartsAt) + config.cycleDurationSeconds;
        if (end > type(uint64).max) revert EconomicWindowOutOfRange();
        return uint64(end);
    }

    function calculate(uint256 baseAtoms, uint256 bidRateMicros, uint16 spreadBps, uint16 penaltyBps)
        internal
        pure
        returns (Amounts memory amounts)
    {
        amounts.gross = Math.mulDiv(baseAtoms, bidRateMicros, RATE_SCALE);
        if (amounts.gross == 0) revert ZeroGrossQuote();
        amounts.spread = Math.mulDiv(amounts.gross, spreadBps, BPS_SCALE);
        amounts.penalty = Math.mulDiv(amounts.gross, penaltyBps, BPS_SCALE);
        // With combined rates validated below 100%, the buyer funds both portions and a positive seller net.
        amounts.sellerNet = amounts.gross - amounts.spread - amounts.penalty;
    }
}
