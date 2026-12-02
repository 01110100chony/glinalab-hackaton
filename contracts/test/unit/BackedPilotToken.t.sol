// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {ReviewedPolicyRegistry} from "../../src/registry/ReviewedPolicyRegistry.sol";
import {BackedPilotToken} from "../../src/token/BackedPilotToken.sol";

interface PilotVm {
    function warp(uint256 timestamp) external;
    function roll(uint256 height) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
    function expectRevert(bytes calldata reason) external;
}

contract BackedPilotTokenTest {
    PilotVm private constant VM = PilotVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant CUSTODIAN = address(0xC1);
    address private constant MINTER = address(0xD1);
    address private constant ALICE = address(0xA1);
    address private constant ALICE_OTHER = address(0xA2);
    address private constant BOB = address(0xB1);
    address private constant SPENDER = address(0xE1);
    address private constant REVIEWER = address(0xF1);
    address private constant ACTIVATOR = address(0xF2);
    bytes32 private constant A = bytes32("A");
    bytes32 private constant B = bytes32("B");
    uint64 private constant NOW = 10 days;
    uint64 private constant VALID_UNTIL = NOW + 1 days;
    uint64 private constant GROUP_UNTIL = NOW + 10 days;

    EligibilityRegistry private eligibility;
    ReviewedPolicyRegistry private policies;
    BackedPilotToken private pilot;

    function setUp() public {
        VM.warp(NOW);
        eligibility = new EligibilityRegistry(address(this));
        eligibility.registerGroup(A, 0, 0);
        eligibility.registerGroup(B, 0, 0);
        eligibility.configureGroup(A, true, 1, GROUP_UNTIL);
        eligibility.configureGroup(B, true, 2, GROUP_UNTIL);
        eligibility.linkWallet(ALICE, A);
        eligibility.linkWallet(ALICE_OTHER, A);
        eligibility.linkWallet(BOB, B);
        policies = new ReviewedPolicyRegistry(address(this), REVIEWER, ACTIVATOR, pilotBootstrapConfig());
        pilot = new BackedPilotToken(eligibility, policies, EligibilityRegistry.Asset.EUR, CUSTODIAN, MINTER);
    }

    function config(uint16 cap) private pure returns (PolicyConfig memory) {
        return PolicyConfig(1, AssetPolicy(cap, 7 days), AssetPolicy(2500, 7 days), 1632);
    }

    function pilotBootstrapConfig() private pure returns (PolicyConfig memory) {
        return config(10_000);
    }

    function attest(uint256 coverage, uint64 nonce) private {
        VM.prank(CUSTODIAN);
        pilot.attest(coverage, uint64(block.timestamp), VALID_UNTIL, nonce);
    }

    function issue(address recipient, uint256 amount) private {
        VM.prank(MINTER);
        pilot.mint(recipient, amount);
    }

    function testZeroSupplyRequiresAttestationAndMinter() public {
        require(pilot.totalSupply() == 0 && pilot.decimals() == 6);
        (PolicyConfig memory bootstrap,) = policies.activePolicyConfig();
        require(bootstrap.eur.maxConcentrationBps == 10_000 && bootstrap.usd.maxConcentrationBps == 2500);
        VM.expectRevert(BackedPilotToken.CoverageUnavailable.selector);
        issue(ALICE, 1);
        attest(10, 1);
        VM.expectRevert(BackedPilotToken.Unauthorized.selector);
        pilot.mint(ALICE, 10);
        VM.expectRevert(BackedPilotToken.ZeroPolicyAmount.selector);
        issue(ALICE, 0);
        issue(ALICE, 10);
        require(pilot.totalSupply() == 10 && pilot.balanceOf(ALICE) == 10 && pilot.groupBalance(A) == 10);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.InsufficientCoverage.selector, 10, 1, 10));
        issue(BOB, 1);
        require(pilot.totalSupply() == 10 && pilot.groupBalance(B) == 0);
    }

    function testAttestationRejectsUnauthorizedFutureStaleAndReplayedData() public {
        VM.expectRevert(BackedPilotToken.Unauthorized.selector);
        pilot.attest(10, NOW, VALID_UNTIL, 1);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        attest(10, 2);
        attest(10, 1);
        VM.warp(NOW + 1);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        attest(11, 1);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        VM.prank(CUSTODIAN);
        pilot.attest(11, NOW + 2, VALID_UNTIL, 2);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        VM.prank(CUSTODIAN);
        pilot.attest(11, NOW - 1, VALID_UNTIL, 2);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        VM.prank(CUSTODIAN);
        pilot.attest(11, NOW + 1, NOW + 1, 2);
        (uint256 coverage, uint64 observedAt, uint64 validUntil, uint64 nonce) = pilot.attestation();
        require(coverage == 10 && observedAt == NOW && validUntil == VALID_UNTIL && nonce == 1);
    }

    function testNonceAndNewDeadlineCannotRenewTheSameObservation() public {
        attest(10, 1);
        VM.warp(VALID_UNTIL);
        VM.expectRevert(BackedPilotToken.InvalidAttestation.selector);
        VM.prank(CUSTODIAN);
        pilot.attest(10, NOW, VALID_UNTIL + 1 days, 2);
        VM.expectRevert(BackedPilotToken.CoverageUnavailable.selector);
        issue(ALICE, 1);
        VM.prank(CUSTODIAN);
        pilot.attest(10, VALID_UNTIL, VALID_UNTIL + 1 days, 2);
        issue(ALICE, 1);
        require(pilot.totalSupply() == 1);
    }

    function testManualPauseDoesNotReplaceLiveCoverageOrBlockTransfers() public {
        attest(100, 1);
        issue(ALICE, 60);
        VM.expectRevert(BackedPilotToken.Unauthorized.selector);
        VM.prank(MINTER);
        pilot.setMintPaused(true);
        pilot.setMintPaused(true);
        VM.expectRevert(BackedPilotToken.MintPaused.selector);
        issue(ALICE, 1);
        VM.prank(ALICE);
        pilot.transfer(ALICE_OTHER, 1);
        VM.prank(ALICE_OTHER);
        pilot.transfer(ALICE, 1);
        VM.warp(NOW + 1);
        attest(59, 2);
        pilot.setMintPaused(false);
        require(!pilot.mintPaused());
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.InsufficientCoverage.selector, 60, 1, 59));
        issue(BOB, 1);
        require(pilot.totalSupply() == 60 && pilot.balanceOf(ALICE) == 60 && pilot.groupBalance(A) == 60);

        VM.prank(ALICE);
        pilot.approve(SPENDER, 8);
        require(pilot.previewTransfer(ALICE, BOB, 8).failureMask == 0);
        VM.prank(SPENDER);
        pilot.transferFrom(ALICE, BOB, 8);
        require(pilot.totalSupply() == 60 && pilot.groupBalance(A) == 52 && pilot.groupBalance(B) == 8);
        VM.warp(NOW + 2);
        attest(100, 3);
        VM.warp(VALID_UNTIL - 1);
        issue(BOB, 1);
        VM.warp(VALID_UNTIL);
        VM.expectRevert(BackedPilotToken.CoverageUnavailable.selector);
        issue(BOB, 1);
        VM.prank(BOB);
        pilot.transfer(ALICE_OTHER, 1);
        require(pilot.totalSupply() == 61 && pilot.groupBalance(A) + pilot.groupBalance(B) == 61);
    }

    function testMintEligibilityAndDelegatedTransferRestriction() public {
        attest(100, 1);
        issue(ALICE, 10);
        eligibility.setWalletSuspended(BOB, true);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.IneligibleRecipient.selector, BOB));
        issue(BOB, 1);
        VM.prank(ALICE);
        pilot.approve(SPENDER, 2);
        TransferRules.Decision memory denied = pilot.previewTransfer(ALICE, BOB, 2);
        require(denied.failureMask == 8);
        VM.expectRevert(
            abi.encodeWithSelector(
                BackedPilotToken.TransferRestricted.selector,
                denied.primaryFailure,
                denied.failureMask,
                denied.availableAt,
                denied.maxIncomingAtoms
            )
        );
        VM.prank(SPENDER);
        pilot.transferFrom(ALICE, BOB, 2);
        require(pilot.allowance(ALICE, SPENDER) == 2 && pilot.groupBalance(A) == 10 && pilot.groupBalance(B) == 0);
    }

    function testMintConcentrationUsesPostMintSupplyAndGroupAggregate() public {
        attest(100, 1);
        issue(ALICE, 40);
        issue(BOB, 40);
        PolicyRef memory base = policies.activePolicy();
        uint256 candidate = policies.proposePolicy(config(5000), base);
        VM.roll(100);
        VM.prank(REVIEWER);
        uint256 reviewId = policies.reviewPolicy(
            candidate,
            bytes32(uint256(1)),
            ReviewedPolicyRegistry.SnapshotRef(99, bytes32(uint256(2)), NOW, bytes32(uint256(3))),
            base
        );
        VM.prank(ACTIVATOR);
        policies.activatePolicy(candidate, reviewId, base);
        BackedPilotToken empty =
            new BackedPilotToken(eligibility, policies, EligibilityRegistry.Asset.EUR, CUSTODIAN, MINTER);
        VM.prank(CUSTODIAN);
        empty.attest(100, NOW, VALID_UNTIL, 1);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.MintConcentration.selector, 1, 0));
        VM.prank(MINTER);
        empty.mint(ALICE, 1);
        require(empty.totalSupply() == 0);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.MintConcentration.selector, 41, 40));
        issue(ALICE_OTHER, 1);
        require(pilot.totalSupply() == 80 && pilot.groupBalance(A) == 40 && pilot.balanceOf(ALICE_OTHER) == 0);
    }

    function testFuzzCoverageAndConservationAtFullWidth(uint256 issued) public {
        if (issued == 0) issued = 1;
        attest(issued, 1);
        issue(ALICE, issued);
        VM.prank(ALICE);
        pilot.transfer(ALICE_OTHER, issued);
        VM.prank(ALICE_OTHER);
        pilot.transfer(BOB, issued);
        require(pilot.totalSupply() == issued && pilot.groupBalance(A) == 0 && pilot.groupBalance(B) == issued);
        require(pilot.balanceOf(ALICE) == 0 && pilot.balanceOf(ALICE_OTHER) == 0 && pilot.balanceOf(BOB) == issued);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.InsufficientCoverage.selector, issued, 1, issued));
        issue(ALICE, 1);
    }

    function testMaximumCoverageRejectsOneMoreAtomWithoutOverflow() public {
        uint256 limit = type(uint256).max;
        attest(limit, 1);
        issue(ALICE, limit - 1);
        issue(BOB, 1);
        VM.expectRevert(abi.encodeWithSelector(BackedPilotToken.InsufficientCoverage.selector, limit, 1, limit));
        issue(BOB, 1);
        require(pilot.totalSupply() == limit && pilot.groupBalance(A) == limit - 1 && pilot.groupBalance(B) == 1);
    }
}
