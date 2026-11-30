// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

contract EligibilityRegistry {
    enum Asset {
        EUR,
        USD
    }

    struct GroupState {
        bool approved;
        uint8 jurisdiction;
        uint64 validUntil;
        uint64 epoch;
    }

    struct WalletState {
        bytes32 groupId;
        bool suspended;
        uint64 epoch;
    }

    error Unauthorized();
    error InvalidGroup();
    error InvalidWallet();
    error InvalidJurisdiction();

    address public immutable administrator;
    mapping(bytes32 => GroupState) private groups;
    mapping(address => WalletState) private wallets;
    mapping(bytes32 => mapping(Asset => uint64)) public baseAt;

    event GroupConfigured(bytes32 indexed groupId, bool approved, uint8 jurisdiction, uint64 validUntil, uint64 epoch);
    event WalletLinked(address indexed wallet, bytes32 indexed groupId);
    event WalletSuspensionChanged(address indexed wallet, bool suspended, uint64 epoch);

    constructor(address administrator_) {
        if (administrator_ == address(0)) revert Unauthorized();
        administrator = administrator_;
    }

    modifier onlyAdministrator() {
        if (msg.sender != administrator) revert Unauthorized();
        _;
    }

    function registerGroup(bytes32 groupId, uint64 eurBaseAt, uint64 usdBaseAt) external onlyAdministrator {
        if (groupId == bytes32(0) || groups[groupId].epoch != 0) revert InvalidGroup();
        groups[groupId].epoch = 1;
        baseAt[groupId][Asset.EUR] = eurBaseAt;
        baseAt[groupId][Asset.USD] = usdBaseAt;
        emit GroupConfigured(groupId, false, 0, 0, 1);
    }

    function configureGroup(bytes32 groupId, bool approved, uint8 jurisdiction, uint64 validUntil)
        external
        onlyAdministrator
    {
        GroupState storage state = groups[groupId];
        if (state.epoch == 0) revert InvalidGroup();
        if (jurisdiction > 3) revert InvalidJurisdiction();
        if (state.approved == approved && state.jurisdiction == jurisdiction && state.validUntil == validUntil) return;

        state.approved = approved;
        state.jurisdiction = jurisdiction;
        state.validUntil = validUntil;
        ++state.epoch;
        emit GroupConfigured(groupId, approved, jurisdiction, validUntil, state.epoch);
    }

    function linkWallet(address wallet, bytes32 groupId) external onlyAdministrator {
        if (groups[groupId].epoch == 0) revert InvalidGroup();
        if (wallet == address(0) || wallets[wallet].groupId != bytes32(0)) revert InvalidWallet();
        wallets[wallet] = WalletState(groupId, false, 1);
        emit WalletLinked(wallet, groupId);
    }

    function setWalletSuspended(address wallet, bool suspended) external onlyAdministrator {
        WalletState storage state = wallets[wallet];
        if (state.epoch == 0) revert InvalidWallet();
        if (state.suspended == suspended) return;

        state.suspended = suspended;
        ++state.epoch;
        emit WalletSuspensionChanged(wallet, suspended, state.epoch);
    }

    function groupState(bytes32 groupId) external view returns (GroupState memory) {
        return groups[groupId];
    }

    function walletState(address wallet) external view returns (WalletState memory) {
        return wallets[wallet];
    }
}
