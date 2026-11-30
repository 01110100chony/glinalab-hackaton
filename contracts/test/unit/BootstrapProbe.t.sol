// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {BootstrapProbe} from "../../src/bootstrap/BootstrapProbe.sol";

contract BootstrapProbeTest {
    function testAtomScale() public {
        BootstrapProbe probe = new BootstrapProbe();
        require(probe.atomScale() == 1_000_000, "unexpected atom scale");
    }
}
