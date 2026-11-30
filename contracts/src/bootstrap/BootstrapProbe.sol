// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

/// @notice Compile and deploy probe for S00/S02.
contract BootstrapProbe {
    function atomScale() external pure returns (uint256) {
        return Math.mulDiv(10 ** 12, 1, 10 ** 6);
    }
}
