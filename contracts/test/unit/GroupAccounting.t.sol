// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {AssetPolicy, PolicyConfig, PolicyRef} from "../../src/interfaces/PolicyTypes.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";

interface TokenVm {
    function warp(uint256 timestamp) external;
    function prank(address caller) external;
    function expectRevert(bytes4 selector) external;
    function expectRevert(bytes calldata revertData) external;
    function expectEmit(bool topic1, bool topic2, bool topic3, bool data, address emitter) external;
}

contract SupplyHarness is RestrictedCurrency {
    constructor(EligibilityRegistry eligibility, PolicyRegistry policies, Allocation[] memory allocations)
        RestrictedCurrency(eligibility, policies, EligibilityRegistry.Asset.EUR, allocations)
    {}

    function attemptMint(address wallet, uint256 amount) external {
        _mint(wallet, amount);
    }

    function attemptBurn(address wallet, uint256 amount) external {
        _burn(wallet, amount);
    }
}

abstract contract GroupAccountingFixture {
    TokenVm internal constant VM = TokenVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    uint256 internal constant UNIT = 1_000_000;
    uint256 internal constant SUPPLY = 1_000 * UNIT;
    uint64 internal constant START = 10 days;
    uint64 internal constant MATURITY = START + 7 days;
    uint64 internal constant EXPIRY = MATURITY + 10 days;

    address internal constant ALICE = address(0xA1);
    address internal constant ALICE_OTHER = address(0xA2);
    address internal constant BOB = address(0xB1);
    address internal constant BOB_OTHER = address(0xB2);
    address internal constant TREASURY = address(0xC1);
    address internal constant SPENDER = address(0xD1);
    address internal constant UNKNOWN = address(0xD2);
    bytes32 internal constant A = bytes32("A");
    bytes32 internal constant B = bytes32("B");
    bytes32 internal constant TREASURY_GROUP = bytes32("T");

    EligibilityRegistry internal eligibility;
    PolicyRegistry internal policies;
    SupplyHarness internal eur;
    RestrictedCurrency internal usd;

    function setUp() public {
        VM.warp(MATURITY);
        eligibility = new EligibilityRegistry(address(this));
        eligibility.registerGroup(A, START, START + 1);
        eligibility.registerGroup(B, START, START);
        eligibility.registerGroup(TREASURY_GROUP, START - 1 days, START - 1 days);
        eligibility.configureGroup(A, true, 1, EXPIRY);
        eligibility.configureGroup(B, true, 2, EXPIRY);
        eligibility.configureGroup(TREASURY_GROUP, true, 1, EXPIRY);
        eligibility.linkWallet(ALICE, A);
        eligibility.linkWallet(ALICE_OTHER, A);
        eligibility.linkWallet(BOB, B);
        eligibility.linkWallet(BOB_OTHER, B);
        eligibility.linkWallet(TREASURY, TREASURY_GROUP);
        policies = new PolicyRegistry(
            address(this), PolicyConfig(1, AssetPolicy(2500, 7 days), AssetPolicy(2500, 7 days), 1632)
        );
        RestrictedCurrency.Allocation[] memory allocations = new RestrictedCurrency.Allocation[](5);
        allocations[0] = RestrictedCurrency.Allocation(ALICE, 500 * UNIT);
        allocations[1] = RestrictedCurrency.Allocation(ALICE_OTHER, 50 * UNIT);
        allocations[2] = RestrictedCurrency.Allocation(BOB, 90 * UNIT);
        allocations[3] = RestrictedCurrency.Allocation(BOB_OTHER, 110 * UNIT);
        allocations[4] = RestrictedCurrency.Allocation(TREASURY, 250 * UNIT);
        eur = new SupplyHarness(eligibility, policies, allocations);
        usd = new RestrictedCurrency(eligibility, policies, EligibilityRegistry.Asset.USD, allocations);
    }

    function transfer(RestrictedCurrency token, address from, address to, uint256 amount) internal {
        VM.prank(from);
        require(token.transfer(to, amount), "transfer did not return true");
    }

    function approve(RestrictedCurrency token, address owner, uint256 amount) internal {
        VM.prank(owner);
        require(token.approve(SPENDER, amount), "approve did not return true");
    }

    function policyRevert(TransferRules.Decision memory decision) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(
            RestrictedCurrency.TransferRestricted.selector,
            decision.primaryFailure,
            decision.failureMask,
            decision.availableAt,
            decision.maxIncomingAtoms
        );
    }

    function checkAccounting(RestrictedCurrency token, uint256 groupA, uint256 groupB, uint256 groupT) internal view {
        require(token.groupBalance(A) == groupA && token.groupBalance(B) == groupB, "unexpected group balance");
        require(token.groupBalance(TREASURY_GROUP) == groupT, "unexpected treasury aggregate");
        require(groupA == token.balanceOf(ALICE) + token.balanceOf(ALICE_OTHER), "wrong origin aggregate");
        require(groupB == token.balanceOf(BOB) + token.balanceOf(BOB_OTHER), "wrong recipient aggregate");
        require(groupT == token.balanceOf(TREASURY), "wrong treasury aggregate");
        require(token.groupBalance(bytes32(0)) == 0, "unlinked group balance");
        require(groupA + groupB + groupT == token.totalSupply(), "groups do not conserve supply");
        require(token.totalSupply() == SUPPLY && token.fixedSupply() == SUPPLY, "supply changed");
    }
}

contract GroupAccountingTest is GroupAccountingFixture {
    event Transfer(address indexed from, address indexed to, uint256 value);

    function testBootstrapInitializesBothCurrenciesAndSealsSupply() public {
        require(keccak256(bytes(eur.symbol())) == keccak256("EURf"));
        require(keccak256(bytes(usd.symbol())) == keccak256("USDf"));
        require(eur.decimals() == 6 && usd.decimals() == 6);
        require(eur.asset() == EligibilityRegistry.Asset.EUR && usd.asset() == EligibilityRegistry.Asset.USD);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
        checkAccounting(usd, 550 * UNIT, 200 * UNIT, 250 * UNIT);

        VM.expectRevert(RestrictedCurrency.SupplySealed.selector);
        eur.attemptMint(ALICE, 1);
        VM.expectRevert(RestrictedCurrency.SupplySealed.selector);
        eur.attemptBurn(ALICE, 1);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testBootstrapRejectsUnlinkedWalletAndEmptySupply() public {
        RestrictedCurrency.Allocation[] memory allocations = new RestrictedCurrency.Allocation[](1);
        allocations[0] = RestrictedCurrency.Allocation(UNKNOWN, 1);
        VM.expectRevert(abi.encodeWithSelector(RestrictedCurrency.UnlinkedBootstrapWallet.selector, UNKNOWN));
        new RestrictedCurrency(eligibility, policies, EligibilityRegistry.Asset.EUR, allocations);

        allocations[0] = RestrictedCurrency.Allocation(ALICE, 0);
        VM.expectRevert(RestrictedCurrency.EmptySupply.selector);
        new RestrictedCurrency(eligibility, policies, EligibilityRegistry.Asset.EUR, allocations);
    }

    function testTwoRecipientWalletsShareCapAcrossDirectAndDelegatedTransfers() public {
        uint256 room = 50 * UNIT;
        transfer(eur, ALICE, BOB, room - 1);
        approve(eur, ALICE_OTHER, 2);
        VM.prank(SPENDER);
        require(eur.transferFrom(ALICE_OTHER, BOB_OTHER, 1));
        require(eur.allowance(ALICE_OTHER, SPENDER) == 1, "wrong allowance");

        TransferRules.Decision memory denied = eur.previewTransfer(ALICE_OTHER, BOB_OTHER, 1);
        require(denied.primaryFailure == TransferRules.Failure.Concentration && denied.failureMask == 64);
        require(denied.maxIncomingAtoms == 0);
        VM.expectRevert(policyRevert(denied));
        VM.prank(SPENDER);
        eur.transferFrom(ALICE_OTHER, BOB_OTHER, 1);
        require(eur.allowance(ALICE_OTHER, SPENDER) == 1, "allowance consumed by revert");
        checkAccounting(eur, 500 * UNIT, 250 * UNIT, 250 * UNIT);
    }

    function testIntragroupAboveCapAndDeconcentrationConserveAggregates() public {
        transfer(eur, ALICE, ALICE_OTHER, 10 * UNIT);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
        transfer(eur, ALICE_OTHER, BOB_OTHER, 10 * UNIT);
        checkAccounting(eur, 540 * UNIT, 210 * UNIT, 250 * UNIT);
    }

    function testPositiveSelfTransfersUsePolicy() public {
        uint256 beforeBalance = eur.balanceOf(ALICE);
        transfer(eur, ALICE, ALICE, UNIT);
        require(eur.balanceOf(ALICE) == beforeBalance);
        eligibility.setWalletSuspended(ALICE, true);
        approve(eur, ALICE, 1);

        TransferRules.Decision memory denied = eur.previewTransfer(ALICE, ALICE, 1);
        require(denied.primaryFailure == TransferRules.Failure.WalletSuspendedOrUnlinked && denied.failureMask == 8);
        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        eur.transfer(ALICE, 1);
        VM.expectRevert(policyRevert(denied));
        VM.prank(SPENDER);
        eur.transferFrom(ALICE, ALICE, 1);
        require(eur.allowance(ALICE, SPENDER) == 1 && eur.balanceOf(ALICE) == beforeBalance);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testAllowanceAndPolicyErrorsAreDistinctAcrossRoutes() public {
        eligibility.setWalletSuspended(BOB, true);
        TransferRules.Decision memory denied = eur.previewTransfer(ALICE, BOB, 1);
        PolicyRef memory active = policies.activePolicy();
        require(denied.configHash == active.configHash && denied.activationEpoch == active.activationEpoch);
        require(denied.primaryFailure == TransferRules.Failure.WalletSuspendedOrUnlinked && denied.failureMask == 8);

        VM.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, SPENDER, 0, 1));
        VM.prank(SPENDER);
        eur.transferFrom(ALICE, BOB, 1);

        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        eur.transfer(BOB, 1);

        approve(eur, ALICE, 1);
        VM.expectRevert(policyRevert(denied));
        VM.prank(SPENDER);
        eur.transferFrom(ALICE, BOB, 1);

        require(eur.allowance(ALICE, SPENDER) == 1);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testInsufficientBalanceKeepsAllowanceAndGroupState() public {
        transfer(eur, ALICE_OTHER, ALICE, 1);
        uint256 amount = 50 * UNIT;
        approve(eur, ALICE_OTHER, amount);
        require(eur.previewTransfer(ALICE_OTHER, BOB, amount).failureMask == 0);
        VM.expectRevert(
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, ALICE_OTHER, amount - 1, amount)
        );
        VM.prank(SPENDER);
        eur.transferFrom(ALICE_OTHER, BOB, amount);
        require(eur.allowance(ALICE_OTHER, SPENDER) == amount);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testZeroTransfersFollowERC20WithoutPolicy() public {
        VM.expectEmit(true, true, false, true, address(eur));
        emit Transfer(UNKNOWN, BOB, 0);
        transfer(eur, UNKNOWN, BOB, 0);

        VM.prank(UNKNOWN);
        eur.approve(SPENDER, 9);
        VM.expectEmit(true, true, false, true, address(eur));
        emit Transfer(UNKNOWN, BOB, 0);
        VM.prank(SPENDER);
        require(eur.transferFrom(UNKNOWN, BOB, 0));
        require(eur.allowance(UNKNOWN, SPENDER) == 9);

        VM.expectRevert(abi.encodeWithSelector(IERC20Errors.ERC20InvalidReceiver.selector, address(0)));
        eur.transfer(address(0), 0);
        VM.expectRevert(RestrictedCurrency.ZeroPolicyAmount.selector);
        eur.previewTransfer(UNKNOWN, BOB, 0);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testTreasuryIsSubjectToCapAndEligibility() public {
        TransferRules.Decision memory denied = eur.previewTransfer(ALICE, TREASURY, 1);
        require(denied.failureMask == 64);
        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        eur.transfer(TREASURY, 1);
        transfer(eur, TREASURY, BOB, 1);

        eligibility.setWalletSuspended(TREASURY, true);
        denied = eur.previewTransfer(ALICE, TREASURY, 1);
        require(denied.failureMask == 8);
        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        eur.transfer(TREASURY, 1);

        eligibility.setWalletSuspended(TREASURY, false);
        transfer(eur, ALICE, TREASURY, 1);
        checkAccounting(eur, 550 * UNIT - 1, 200 * UNIT + 1, 250 * UNIT);
    }
}

contract TimeBoundaryTest is GroupAccountingFixture {
    function testDustDoesNotRestartAssetLockAndExactMaturityAllowsTransfer() public {
        VM.warp(MATURITY - 1);
        transfer(eur, TREASURY, BOB, 1);
        TransferRules.Decision memory denied = eur.previewTransfer(BOB, TREASURY, 1);
        require(denied.primaryFailure == TransferRules.Failure.Lockup && denied.availableAt == MATURITY);
        VM.expectRevert(policyRevert(denied));
        VM.prank(BOB);
        eur.transfer(TREASURY, 1);

        VM.warp(MATURITY);
        transfer(eur, BOB, TREASURY, 1);
        require(eligibility.baseAt(B, EligibilityRegistry.Asset.EUR) == START);
        checkAccounting(eur, 550 * UNIT, 200 * UNIT, 250 * UNIT);
    }

    function testCurrencyUsesItsOwnAnchor() public {
        transfer(eur, ALICE, BOB, 1);
        TransferRules.Decision memory denied = usd.previewTransfer(ALICE, BOB, 1);
        require(denied.primaryFailure == TransferRules.Failure.Lockup && denied.availableAt == MATURITY + 1);
        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        usd.transfer(BOB, 1);

        VM.warp(MATURITY + 1);
        transfer(usd, ALICE, BOB, 1);
        checkAccounting(eur, 550 * UNIT - 1, 200 * UNIT + 1, 250 * UNIT);
        checkAccounting(usd, 550 * UNIT - 1, 200 * UNIT + 1, 250 * UNIT);
    }

    function testApprovalExpiryIsExclusive() public {
        VM.warp(EXPIRY - 1);
        transfer(eur, ALICE, BOB, 1);
        VM.warp(EXPIRY);
        TransferRules.Decision memory denied = eur.previewTransfer(ALICE, BOB, 1);
        require(denied.primaryFailure == TransferRules.Failure.ApprovalExpired && denied.failureMask == 4);
        VM.expectRevert(policyRevert(denied));
        VM.prank(ALICE);
        eur.transfer(BOB, 1);
        checkAccounting(eur, 550 * UNIT - 1, 200 * UNIT + 1, 250 * UNIT);
    }
}
