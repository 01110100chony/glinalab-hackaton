// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {EligibilityRegistry} from "../registry/EligibilityRegistry.sol";

library SettlementPlan {
    uint8 internal constant SELLER = 0;
    uint8 internal constant BUYER = 1;
    uint8 internal constant TREASURY = 2;

    struct Step {
        EligibilityRegistry.Asset asset;
        uint8 from;
        uint8 to;
        uint256 amount;
    }

    function build(uint256 baseAtoms, uint256 sellerNetAtoms, uint256 treasuryAtoms)
        internal
        pure
        returns (Step[3] memory)
    {
        return [
            Step(EligibilityRegistry.Asset.EUR, SELLER, BUYER, baseAtoms),
            Step(EligibilityRegistry.Asset.USD, BUYER, SELLER, sellerNetAtoms),
            Step(EligibilityRegistry.Asset.USD, BUYER, TREASURY, treasuryAtoms)
        ];
    }
}
