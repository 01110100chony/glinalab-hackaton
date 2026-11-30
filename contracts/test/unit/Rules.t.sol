// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";

interface RulesVm {
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
}

contract RulesTest {
    RulesVm private constant VM = RulesVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    bytes32 private constant A = bytes32("A");
    bytes32 private constant B = bytes32("B");
    address private constant ALICE = address(1);
    address private constant BOB = address(2);
    address private constant ALICE_OTHER = address(3);
    uint64 private constant START = 1000;
    uint64 private constant MATURITY = START + 7 days;
    uint64 private constant EXPIRY = MATURITY + 10 days;

    EligibilityRegistry private eligibility;
    PolicyRegistry private policies;

    function setUp() public {
        VM.warp(MATURITY);
        eligibility = new EligibilityRegistry(address(this));
        eligibility.registerGroup(A, START, START + 1);
        eligibility.registerGroup(B, START, START);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        eligibility.configureGroup(B, true, 2, EXPIRY);
        eligibility.linkWallet(ALICE, A);
        eligibility.linkWallet(ALICE_OTHER, A);
        eligibility.linkWallet(BOB, B);
        policies = new PolicyRegistry(address(this), fixturePolicy());
    }

    function testApprovalAndExpiry() public {
        eligibility.configureGroup(A, false, 1, EXPIRY);
        check(assess(ALICE, BOB, 1, 0), 1, TransferRules.Failure.OriginNotApproved);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        eligibility.configureGroup(B, false, 2, EXPIRY);
        check(assess(ALICE, BOB, 1, 0), 2, TransferRules.Failure.RecipientNotApproved);
        eligibility.configureGroup(B, true, 2, EXPIRY);
        VM.warp(EXPIRY - 1);
        check(assess(ALICE, BOB, 1, 0), 0, TransferRules.Failure.None);
        VM.warp(EXPIRY);
        check(assess(ALICE, BOB, 1, 0), 4, TransferRules.Failure.ApprovalExpired);
    }

    function testUnknownAndDirectionalJurisdiction() public {
        eligibility.configureGroup(B, true, 0, EXPIRY);
        check(assess(ALICE, BOB, 1, 0), 16, TransferRules.Failure.Jurisdiction);
        check(assess(BOB, ALICE, 1, 0), 16, TransferRules.Failure.Jurisdiction);
        eligibility.configureGroup(B, true, 2, EXPIRY);
        PolicyConfig memory config = fixturePolicy();
        config.allowedPairsMask = 1 << 6;
        policies = new PolicyRegistry(address(this), config);
        check(assess(ALICE, BOB, 1, 0), 0, TransferRules.Failure.None);
        check(assess(BOB, ALICE, 1, 0), 16, TransferRules.Failure.Jurisdiction);
    }

    function testLockBoundariesAndAssetAnchor() public {
        VM.warp(MATURITY - 1);
        TransferRules.Decision memory decision = assess(ALICE, BOB, 1, 0);
        check(decision, 32, TransferRules.Failure.Lockup);
        require(decision.availableAt == MATURITY);
        VM.warp(MATURITY);
        check(assess(ALICE, BOB, 1, 0), 0, TransferRules.Failure.None);
        check(
            TransferRules.evaluate(
                eligibility,
                policies,
                TransferRules.Transfer(EligibilityRegistry.Asset.USD, ALICE, BOB, 1, 100, 0, 1003)
            ),
            32,
            TransferRules.Failure.Lockup
        );
        VM.warp(MATURITY + 1);
        check(assess(ALICE, BOB, 1, 0), 0, TransferRules.Failure.None);
    }

    function testCapAndCapPlusOneAtom() public view {
        TransferRules.Decision memory atCap = assess(ALICE, BOB, 50, 200);
        check(atCap, 0, TransferRules.Failure.None);
        require(atCap.maxIncomingAtoms == 50);
        check(assess(ALICE, BOB, 51, 200), 64, TransferRules.Failure.Concentration);
    }

    function testIntragroupAndDeconcentration() public view {
        check(assess(ALICE, ALICE_OTHER, 1, 900), 0, TransferRules.Failure.None);
        check(assess(ALICE, BOB, 1, 251), 64, TransferRules.Failure.Concentration);
        check(assess(BOB, ALICE, 1, 0), 0, TransferRules.Failure.None);
    }

    function testCombinedMaskAndPrecedence() public {
        VM.warp(MATURITY - 1);
        eligibility.configureGroup(A, false, 1, EXPIRY);
        eligibility.configureGroup(B, true, 0, MATURITY - 1);
        eligibility.setWalletSuspended(ALICE, true);
        check(assess(ALICE, BOB, 1, 250), 125, TransferRules.Failure.WalletSuspendedOrUnlinked);
        eligibility.setWalletSuspended(ALICE, false);
        check(assess(ALICE, BOB, 1, 250), 117, TransferRules.Failure.OriginNotApproved);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        check(assess(ALICE, BOB, 1, 250), 116, TransferRules.Failure.ApprovalExpired);
        eligibility.configureGroup(B, true, 0, EXPIRY);
        check(assess(ALICE, BOB, 1, 250), 112, TransferRules.Failure.Jurisdiction);
        eligibility.configureGroup(B, true, 2, EXPIRY);
        check(assess(ALICE, BOB, 1, 250), 96, TransferRules.Failure.Lockup);
        VM.warp(MATURITY);
        check(assess(ALICE, BOB, 1, 250), 64, TransferRules.Failure.Concentration);
    }

    function testImmutableLinkAndMaterialEpochs() public {
        VM.expectRevert(EligibilityRegistry.InvalidWallet.selector);
        eligibility.linkWallet(ALICE, B);
        VM.expectRevert(EligibilityRegistry.InvalidGroup.selector);
        eligibility.registerGroup(A, 0, 0);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        require(eligibility.groupState(A).epoch == 2);
        eligibility.configureGroup(A, false, 1, EXPIRY);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        require(eligibility.groupState(A).epoch == 4);
        eligibility.setWalletSuspended(ALICE, true);
        eligibility.setWalletSuspended(ALICE, false);
        require(eligibility.walletState(ALICE).epoch == 3);
        require(eligibility.baseAt(A, EligibilityRegistry.Asset.EUR) == START);
        require(eligibility.baseAt(A, EligibilityRegistry.Asset.USD) == START + 1);
    }

    function testPolicyDomainAndRestrictedCandidate() public {
        PolicyConfig memory config = fixturePolicy();
        PolicyRef memory active = policies.activePolicy();
        bytes32 expected = keccak256(
            abi.encode(
                keccak256("LapLlace.PolicyConfig.v1"),
                block.chainid,
                address(policies),
                uint16(1),
                uint16(2500),
                uint64(604800),
                uint16(2500),
                uint64(604800),
                uint16(1632)
            )
        );
        require(active.configHash == expected && active.activationEpoch == 1);
        PolicyRegistry other = new PolicyRegistry(address(this), config);
        require(other.hashConfig(config) != expected);

        VM.expectRevert(PolicyRegistry.Unauthorized.selector);
        VM.prank(ALICE);
        policies.proposePolicy(config, active);

        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        policies.proposePolicy(config, PolicyRef(active.configHash, active.activationEpoch + 1));
        VM.expectRevert(PolicyRegistry.PolicyChanged.selector);
        policies.proposePolicy(config, PolicyRef(bytes32(uint256(1)), active.activationEpoch));

        config.eur.maxConcentrationBps = 1500;
        uint256 id = policies.proposePolicy(config, active);
        PolicyRegistry.Candidate memory candidate = policies.candidate(id);
        require(candidate.config.eur.maxConcentrationBps == 1500 && candidate.configHash == policies.hashConfig(config));
        require(
            candidate.base.configHash == active.configHash && candidate.base.activationEpoch == active.activationEpoch
        );
        require(candidate.proposer == address(this) && policies.activePolicy().configHash == active.configHash);
    }

    function testInvalidPolicyParameters() public {
        PolicyConfig memory config = fixturePolicy();
        PolicyRef memory active = policies.activePolicy();
        config.formatVersion = 2;
        VM.expectRevert(PolicyRegistry.InvalidConfig.selector);
        policies.proposePolicy(config, active);

        config = fixturePolicy();
        config.usd.maxConcentrationBps = 10_001;
        VM.expectRevert(PolicyRegistry.InvalidConfig.selector);
        policies.proposePolicy(config, active);

        config = fixturePolicy();
        config.eur.maxConcentrationBps = 0;
        VM.expectRevert(PolicyRegistry.InvalidConfig.selector);
        policies.proposePolicy(config, active);

        config = fixturePolicy();
        config.allowedPairsMask |= 1 << 4;
        VM.expectRevert(PolicyRegistry.InvalidConfig.selector);
        policies.proposePolicy(config, active);
    }

    function testLockMaturityAcceptsUint64Max() public {
        registerBoundaryOrigin(type(uint64).max - 7 days);
        VM.warp(type(uint64).max - 1);
        TransferRules.Decision memory decision = assess(address(4), BOB, 1, 0);
        check(decision, 32, TransferRules.Failure.Lockup);
        require(decision.availableAt == type(uint64).max, "unexpected latest maturity");
    }

    function testLockMaturityRejectsUint64MaxPlusOne() public {
        registerBoundaryOrigin(type(uint64).max - 7 days + 1);
        VM.expectRevert(TransferRules.LockMaturityOutOfRange.selector);
        this.assess(address(4), BOB, 1, 0);
    }

    function testActiveAndPureParityForAllowedTransfer() public view {
        checkParity(activeMovement(50), 0, TransferRules.Failure.None);
    }

    function testActiveAndPureParityForCombinedFailures() public {
        VM.warp(MATURITY - 1);
        eligibility.configureGroup(B, true, 0, MATURITY - 1);
        eligibility.setWalletSuspended(ALICE, true);
        checkParity(activeMovement(51), 124, TransferRules.Failure.WalletSuspendedOrUnlinked);
    }

    function testExplicitPolicyUsesSameSnapshot() public view {
        TransferRules.Transfer memory movement = activeMovement(50);
        TransferRules.TransferContext memory context = TransferRules.collectContext(eligibility, movement);
        require(context.movement.fromBalance == 100, "unexpected origin balance");
        (PolicyConfig memory config,) = policies.activePolicyConfig();
        require(TransferRules.evaluate(config, context).failureMask == 0);

        config.eur.maxConcentrationBps = 1500;
        TransferRules.MaterialDecision memory candidate = TransferRules.evaluate(config, context);
        require(candidate.failureMask == 64 && candidate.primaryFailure == TransferRules.Failure.Concentration);
        require(candidate.maxIncomingAtoms == 0 && candidate.availableAt == MATURITY);
        check(TransferRules.evaluate(eligibility, policies, movement), 0, TransferRules.Failure.None);
    }

    function registerBoundaryOrigin(uint64 anchor) private {
        bytes32 groupId = bytes32("C");
        eligibility.registerGroup(groupId, anchor, anchor);
        eligibility.configureGroup(groupId, true, 1, type(uint64).max);
        eligibility.configureGroup(B, true, 2, type(uint64).max);
        eligibility.linkWallet(address(4), groupId);
    }

    function activeMovement(uint256 amount) private pure returns (TransferRules.Transfer memory) {
        return TransferRules.Transfer(EligibilityRegistry.Asset.EUR, ALICE, BOB, amount, 100, 200, 1003);
    }

    function checkParity(TransferRules.Transfer memory movement, uint256 mask, TransferRules.Failure primary)
        private
        view
    {
        (PolicyConfig memory config, PolicyRef memory policy) = policies.activePolicyConfig();
        TransferRules.TransferContext memory context = TransferRules.collectContext(eligibility, movement);
        TransferRules.MaterialDecision memory explicit = TransferRules.evaluate(config, context);
        TransferRules.Decision memory active = TransferRules.evaluate(eligibility, policies, movement);

        check(active, mask, primary);
        require(active.failureMask == explicit.failureMask && active.primaryFailure == explicit.primaryFailure);
        require(active.availableAt == explicit.availableAt && active.maxIncomingAtoms == explicit.maxIncomingAtoms);
        require(active.configHash == policy.configHash && active.activationEpoch == policy.activationEpoch);
    }

    function fixturePolicy() private pure returns (PolicyConfig memory) {
        return PolicyConfig(1, AssetPolicy(2500, 7 days), AssetPolicy(2500, 7 days), 1632);
    }

    function assess(address from, address to, uint256 amount, uint256 recipientGroupBalance)
        public
        view
        returns (TransferRules.Decision memory)
    {
        return TransferRules.evaluate(
            eligibility,
            policies,
            TransferRules.Transfer(EligibilityRegistry.Asset.EUR, from, to, amount, 100, recipientGroupBalance, 1003)
        );
    }

    function check(TransferRules.Decision memory decision, uint256 mask, TransferRules.Failure primary) private pure {
        require(decision.failureMask == mask, "unexpected mask");
        require(decision.primaryFailure == primary, "unexpected primary failure");
    }
}
