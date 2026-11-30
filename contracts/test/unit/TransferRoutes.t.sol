// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {IERC20Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";
import {AssetPolicy, PolicyConfig} from "../../src/interfaces/PolicyTypes.sol";
import {TransferRules} from "../../src/policy/TransferRules.sol";
import {EligibilityRegistry} from "../../src/registry/EligibilityRegistry.sol";
import {PolicyRegistry} from "../../src/registry/PolicyRegistry.sol";
import {RestrictedCurrency} from "../../src/token/RestrictedCurrency.sol";

interface TransferRoutesVm {
    function prank(address caller) external;
    function warp(uint256 timestamp) external;
    function expectRevert(bytes4 selector) external;
    function expectRevert(bytes calldata revertData) external;
}

contract TransferRoutesTest {
    TransferRoutesVm private constant VM = TransferRoutesVm(address(uint160(uint256(keccak256("hevm cheat code")))));
    address private constant ORIGIN = address(0xA01);
    address private constant ORIGIN_PEER = address(0xA02);
    address private constant RECIPIENT = address(0xB01);
    address private constant RECIPIENT_PEER = address(0xB02);
    address private constant EMPTY_RECIPIENT = address(0xC01);
    address private constant DELEGATE = address(0xD01);
    address private constant UNLINKED = address(0xD02);
    bytes32 private constant ORIGIN_GROUP = bytes32("origin");
    bytes32 private constant RECIPIENT_GROUP = bytes32("recipient");
    bytes32 private constant EMPTY_GROUP = bytes32("empty");
    uint64 private constant EUR_MATURITY = 1 days + 10;
    uint64 private constant USD_MATURITY = 1 days + 20;
    uint64 private constant EXPIRY = 2 days;
    uint256 private constant SUPPLY = 10_003;
    uint256 private constant CAP = 2_500;

    EligibilityRegistry private registry;
    RestrictedCurrency private eur;
    RestrictedCurrency private usd;

    function setUp() public {
        VM.warp(USD_MATURITY);
        registry = new EligibilityRegistry(address(this));
        register(ORIGIN_GROUP, 1);
        register(RECIPIENT_GROUP, 2);
        register(EMPTY_GROUP, 1);
        registry.linkWallet(ORIGIN, ORIGIN_GROUP);
        registry.linkWallet(ORIGIN_PEER, ORIGIN_GROUP);
        registry.linkWallet(RECIPIENT, RECIPIENT_GROUP);
        registry.linkWallet(RECIPIENT_PEER, RECIPIENT_GROUP);
        registry.linkWallet(EMPTY_RECIPIENT, EMPTY_GROUP);

        // Allow 1→1, 1→2 and 2→2. Leave 2→1 out.
        uint16 allowedPairs = (1 << 5) | (1 << 6) | (1 << 10);
        PolicyRegistry policies = new PolicyRegistry(
            address(this), PolicyConfig(1, AssetPolicy(2500, 10), AssetPolicy(2500, 20), allowedPairs)
        );
        RestrictedCurrency.Allocation[] memory allocations = new RestrictedCurrency.Allocation[](4);
        allocations[0] = RestrictedCurrency.Allocation(ORIGIN, 7000);
        allocations[1] = RestrictedCurrency.Allocation(ORIGIN_PEER, 603);
        allocations[2] = RestrictedCurrency.Allocation(RECIPIENT, 900);
        allocations[3] = RestrictedCurrency.Allocation(RECIPIENT_PEER, 1500);
        eur = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.EUR, allocations);
        usd = new RestrictedCurrency(registry, policies, EligibilityRegistry.Asset.USD, allocations);
    }

    function testApproveDoesNotFreezeRecipientEligibilityAndExactSpendClearsAllowance() public {
        approve(eur, ORIGIN, 3);
        expectAllowed(eur, ORIGIN, RECIPIENT, 3);
        registry.configureGroup(RECIPIENT_GROUP, false, 2, EXPIRY);
        bytes memory denied = policyError(eur, ORIGIN, RECIPIENT, 3, TransferRules.Failure.RecipientNotApproved, 2);
        rejectDirect(eur, ORIGIN, RECIPIENT, 3, denied);
        rejectDelegated(eur, ORIGIN, RECIPIENT, 3, denied);

        registry.configureGroup(RECIPIENT_GROUP, true, 2, EXPIRY);
        require(registry.walletState(DELEGATE).groupId == bytes32(0), "delegate must be unlinked");
        spend(eur, ORIGIN, RECIPIENT, 3);
        require(eur.allowance(ORIGIN, DELEGATE) == 0, "exact spend must clear allowance");
        require(eur.balanceOf(ORIGIN) == 6997 && eur.balanceOf(RECIPIENT) == 903, "wrong credited wallets");
        assertAccounting(eur, 7600, 2403, 0);
    }

    function testPolicyAllowsInsufficientAllowanceAndBalanceIndependently() public {
        approve(eur, ORIGIN, 1);
        expectAllowed(eur, ORIGIN, RECIPIENT, 2);
        rejectDelegated(
            eur,
            ORIGIN,
            RECIPIENT,
            2,
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientAllowance.selector, DELEGATE, 1, 2)
        );

        uint256 overBalance = 604;
        approve(eur, ORIGIN_PEER, overBalance);
        expectAllowed(eur, ORIGIN_PEER, ORIGIN, overBalance);
        bytes memory insufficient =
            abi.encodeWithSelector(IERC20Errors.ERC20InsufficientBalance.selector, ORIGIN_PEER, 603, overBalance);
        rejectDirect(eur, ORIGIN_PEER, ORIGIN, overBalance, insufficient);
        rejectDelegated(eur, ORIGIN_PEER, ORIGIN, overBalance, insufficient);
    }

    function testExactAggregateCapAndOneAtomOverAcrossTwoRecipientWallets() public {
        approve(eur, ORIGIN, 101);
        uint256 room = eur.previewTransfer(ORIGIN, RECIPIENT_PEER, 100).maxIncomingAtoms;
        require(room == 100, "headroom must use both wallets and floor fractional atoms");
        bytes memory overCap =
            policyError(eur, ORIGIN, RECIPIENT_PEER, room + 1, TransferRules.Failure.Concentration, 64);
        rejectDirect(eur, ORIGIN, RECIPIENT_PEER, room + 1, overCap);
        rejectDelegated(eur, ORIGIN, RECIPIENT_PEER, room + 1, overCap);

        direct(eur, ORIGIN, RECIPIENT, 7);
        spend(eur, ORIGIN, RECIPIENT_PEER, 93);
        require(eur.balanceOf(RECIPIENT) == 907 && eur.balanceOf(RECIPIENT_PEER) == 1593, "wrong split at cap");
        require(eur.allowance(ORIGIN, DELEGATE) == 8, "wrong remaining allowance");
        assertAccounting(eur, SUPPLY - CAP, CAP, 0);
        require(eur.previewTransfer(ORIGIN, RECIPIENT, 1).maxIncomingAtoms == 0, "exact cap leaves no headroom");
        rejectDelegated(
            eur, ORIGIN, RECIPIENT, 1, policyError(eur, ORIGIN, RECIPIENT, 1, TransferRules.Failure.Concentration, 64)
        );
    }

    function testDelegatedIntragroupAndOutflowCanReduceAnOverCapPosition() public {
        approve(usd, ORIGIN, 10);
        spend(usd, ORIGIN, ORIGIN_PEER, 10);
        require(usd.balanceOf(ORIGIN) == 6990 && usd.balanceOf(ORIGIN_PEER) == 613, "wrong intragroup balances");
        assertAccounting(usd, 7603, 2400, 0);

        approve(usd, ORIGIN_PEER, 12);
        spend(usd, ORIGIN_PEER, EMPTY_RECIPIENT, 12);
        require(usd.balanceOf(ORIGIN_PEER) == 601 && usd.balanceOf(EMPTY_RECIPIENT) == 12, "wrong outflow");
        assertAccounting(usd, 7591, 2400, 12);
    }

    function testSuspendedOwnerAndUnlinkedEndpointsCannotMovePositiveAmount() public {
        approve(eur, ORIGIN, 2);
        registry.setWalletSuspended(ORIGIN, true);
        bytes memory suspended =
            policyError(eur, ORIGIN, RECIPIENT, 1, TransferRules.Failure.WalletSuspendedOrUnlinked, 8);
        rejectDirect(eur, ORIGIN, RECIPIENT, 1, suspended);
        rejectDelegated(eur, ORIGIN, RECIPIENT, 1, suspended);
        registry.setWalletSuspended(ORIGIN, false);

        // An unlinked endpoint also lacks a jurisdiction. Both facts appear in the preview mask.
        bytes memory noRecipient =
            policyError(eur, ORIGIN, UNLINKED, 1, TransferRules.Failure.WalletSuspendedOrUnlinked, 24);
        rejectDirect(eur, ORIGIN, UNLINKED, 1, noRecipient);
        rejectDelegated(eur, ORIGIN, UNLINKED, 1, noRecipient);
        approve(eur, UNLINKED, 1);
        bytes memory noOrigin =
            policyError(eur, UNLINKED, RECIPIENT, 1, TransferRules.Failure.WalletSuspendedOrUnlinked, 24);
        rejectDelegated(eur, UNLINKED, RECIPIENT, 1, noOrigin);
    }

    function testZeroAndSelfKeepERC20SemanticsAtTheirRespectiveBoundaries() public {
        approve(eur, ORIGIN, 4);
        spend(eur, ORIGIN, ORIGIN, 2);
        require(eur.balanceOf(ORIGIN) == 7000 && eur.allowance(ORIGIN, DELEGATE) == 2, "wrong self spend");
        registry.setWalletSuspended(ORIGIN, true);
        bytes memory suspendedSelf =
            policyError(eur, ORIGIN, ORIGIN, 1, TransferRules.Failure.WalletSuspendedOrUnlinked, 8);
        rejectDirect(eur, ORIGIN, ORIGIN, 1, suspendedSelf);
        rejectDelegated(eur, ORIGIN, ORIGIN, 1, suspendedSelf);

        bytes32 beforeZero = snapshot(eur);
        direct(eur, ORIGIN, ORIGIN, 0);
        spend(eur, ORIGIN, UNLINKED, 0);
        spend(eur, UNLINKED, ORIGIN, 0);
        require(snapshot(eur) == beforeZero, "zero moved state");
        VM.expectRevert(RestrictedCurrency.ZeroPolicyAmount.selector);
        eur.previewTransfer(ORIGIN, UNLINKED, 0);
        rejectDelegated(
            eur, ORIGIN, address(0), 0, abi.encodeWithSelector(IERC20Errors.ERC20InvalidReceiver.selector, address(0))
        );
        assertAccounting(eur, 7603, 2400, 0);
    }

    function testDelegatedValidityEndsAtExactExpiryWithAllowanceRemaining() public {
        approve(eur, ORIGIN, 3);
        VM.warp(EXPIRY - 1);
        spend(eur, ORIGIN, RECIPIENT, 1);
        VM.warp(EXPIRY);
        bytes memory expired = policyError(eur, ORIGIN, RECIPIENT, 1, TransferRules.Failure.ApprovalExpired, 4);
        rejectDelegated(eur, ORIGIN, RECIPIENT, 1, expired);
        VM.warp(EXPIRY + 1);
        rejectDelegated(eur, ORIGIN, RECIPIENT, 1, expired);
        require(eur.allowance(ORIGIN, DELEGATE) == 2, "expiry consumed allowance");
        assertAccounting(eur, 7602, 2401, 0);
    }

    function testDelegatedLockReleasesAtEachCurrencyMaturity() public {
        VM.warp(EUR_MATURITY - 1);
        approve(eur, ORIGIN, 1);
        approve(usd, ORIGIN, 2);
        require(eur.previewTransfer(ORIGIN, RECIPIENT, 1).availableAt == EUR_MATURITY, "wrong EUR maturity");
        rejectDelegated(
            eur, ORIGIN, RECIPIENT, 1, policyError(eur, ORIGIN, RECIPIENT, 1, TransferRules.Failure.Lockup, 32)
        );
        VM.warp(EUR_MATURITY);
        spend(eur, ORIGIN, RECIPIENT, 1);

        VM.warp(USD_MATURITY - 1);
        require(usd.previewTransfer(ORIGIN, RECIPIENT, 1).availableAt == USD_MATURITY, "wrong USD maturity");
        rejectDelegated(
            usd, ORIGIN, RECIPIENT, 1, policyError(usd, ORIGIN, RECIPIENT, 1, TransferRules.Failure.Lockup, 32)
        );
        VM.warp(USD_MATURITY);
        spend(usd, ORIGIN, RECIPIENT, 1);
        VM.warp(USD_MATURITY + 1);
        spend(usd, ORIGIN, RECIPIENT, 1);
        assertAccounting(eur, 7602, 2401, 0);
        assertAccounting(usd, 7601, 2402, 0);
    }

    function testJurisdictionDirectionIsTheSameForBothExecutionRoutes() public {
        direct(eur, ORIGIN, RECIPIENT, 1);
        approve(eur, RECIPIENT, 1);
        bytes memory denied = policyError(eur, RECIPIENT, EMPTY_RECIPIENT, 1, TransferRules.Failure.Jurisdiction, 16);
        rejectDirect(eur, RECIPIENT, EMPTY_RECIPIENT, 1, denied);
        rejectDelegated(eur, RECIPIENT, EMPTY_RECIPIENT, 1, denied);
    }

    function register(bytes32 group, uint8 jurisdiction) private {
        registry.registerGroup(group, 1 days, 1 days);
        registry.configureGroup(group, true, jurisdiction, EXPIRY);
    }

    function approve(RestrictedCurrency token, address owner, uint256 amount) private {
        VM.prank(owner);
        require(token.approve(DELEGATE, amount), "approve returned false");
    }

    function direct(RestrictedCurrency token, address from, address to, uint256 amount) private {
        VM.prank(from);
        require(token.transfer(to, amount), "transfer returned false");
    }

    function spend(RestrictedCurrency token, address from, address to, uint256 amount) private {
        VM.prank(DELEGATE);
        require(token.transferFrom(from, to, amount), "transferFrom returned false");
    }

    function expectAllowed(RestrictedCurrency token, address from, address to, uint256 amount) private view {
        TransferRules.Decision memory result = token.previewTransfer(from, to, amount);
        require(result.primaryFailure == TransferRules.Failure.None && result.failureMask == 0, "policy denied");
    }

    function policyError(
        RestrictedCurrency token,
        address from,
        address to,
        uint256 amount,
        TransferRules.Failure failure,
        uint256 mask
    ) private view returns (bytes memory) {
        TransferRules.Decision memory result = token.previewTransfer(from, to, amount);
        require(result.primaryFailure == failure, "unexpected primary failure");
        require(result.failureMask == mask, "unexpected failure mask");
        return abi.encodeWithSelector(
            RestrictedCurrency.TransferRestricted.selector, failure, mask, result.availableAt, result.maxIncomingAtoms
        );
    }

    function rejectDirect(RestrictedCurrency token, address from, address to, uint256 amount, bytes memory errorData)
        private
    {
        bytes32 beforeRevert = snapshot(token);
        VM.expectRevert(errorData);
        VM.prank(from);
        token.transfer(to, amount);
        require(snapshot(token) == beforeRevert, "transfer revert changed state");
    }

    function rejectDelegated(RestrictedCurrency token, address from, address to, uint256 amount, bytes memory errorData)
        private
    {
        bytes32 beforeRevert = snapshot(token);
        VM.expectRevert(errorData);
        VM.prank(DELEGATE);
        token.transferFrom(from, to, amount);
        require(snapshot(token) == beforeRevert, "transferFrom revert changed state");
    }

    function snapshot(RestrictedCurrency token) private view returns (bytes32) {
        address[7] memory wallets =
            [ORIGIN, ORIGIN_PEER, RECIPIENT, RECIPIENT_PEER, EMPTY_RECIPIENT, DELEGATE, UNLINKED];
        uint256[7] memory balances;
        uint256[7] memory allowances;
        for (uint256 i; i < wallets.length; ++i) {
            balances[i] = token.balanceOf(wallets[i]);
            allowances[i] = token.allowance(wallets[i], DELEGATE);
        }
        return keccak256(
            abi.encode(
                balances,
                allowances,
                token.groupBalance(ORIGIN_GROUP),
                token.groupBalance(RECIPIENT_GROUP),
                token.groupBalance(EMPTY_GROUP),
                token.groupBalance(bytes32(0)),
                token.totalSupply(),
                token.fixedSupply()
            )
        );
    }

    function assertAccounting(RestrictedCurrency token, uint256 origin, uint256 recipient, uint256 empty) private view {
        require(token.groupBalance(ORIGIN_GROUP) == origin, "wrong origin aggregate");
        require(token.groupBalance(RECIPIENT_GROUP) == recipient, "wrong recipient aggregate");
        require(token.groupBalance(EMPTY_GROUP) == empty, "wrong third group aggregate");
        require(token.groupBalance(bytes32(0)) == 0, "unlinked aggregate changed");
        require(token.balanceOf(ORIGIN) + token.balanceOf(ORIGIN_PEER) == origin, "origin wallets mismatch");
        require(token.balanceOf(RECIPIENT) + token.balanceOf(RECIPIENT_PEER) == recipient, "recipient wallets mismatch");
        require(token.balanceOf(EMPTY_RECIPIENT) == empty, "third group wallet mismatch");
        require(origin + recipient + empty == SUPPLY, "aggregates do not conserve supply");
        require(token.totalSupply() == SUPPLY && token.fixedSupply() == SUPPLY, "supply changed");
    }
}
