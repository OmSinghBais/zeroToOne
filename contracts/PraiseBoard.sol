// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title PraiseBoard
/// @notice A decentralized tipping board where supporters send small ETH tips
///         with notes. The supporter wall is populated from decoded TipSent event
///         logs — no on-chain array stores tips.
contract PraiseBoard is ReentrancyGuard {
    // ──────────────────────────────────────────────
    // State
    // ──────────────────────────────────────────────

    /// @notice The contract deployer who can withdraw accumulated tips.
    address public immutable owner;

    /// @notice Maximum allowed byte-length for a tip note (enforced on-chain).
    uint256 public constant MAX_NOTE_LENGTH = 280;

    // ──────────────────────────────────────────────
    // Events
    // ──────────────────────────────────────────────

    /// @notice Emitted every time a supporter sends a tip.
    /// @dev    The frontend reads *only* this event to build the supporter wall.
    ///         `note` is deliberately NOT indexed so the full string is ABI-decoded
    ///         from log data.
    event TipSent(
        address indexed supporter,
        uint256 amount,
        string note,
        uint256 timestamp
    );

    // ──────────────────────────────────────────────
    // Custom Errors
    // ──────────────────────────────────────────────

    error NotOwner();
    error TipMustBeGreaterThanZero();
    error NoteTooLong();
    error NothingToWithdraw();
    error WithdrawFailed();

    // ──────────────────────────────────────────────
    // Modifiers
    // ──────────────────────────────────────────────

    modifier onlyOwner() {
        if (msg.sender != owner) revert NotOwner();
        _;
    }

    // ──────────────────────────────────────────────
    // Constructor
    // ──────────────────────────────────────────────

    constructor() {
        owner = msg.sender;
    }

    // ──────────────────────────────────────────────
    // External Functions
    // ──────────────────────────────────────────────

    /// @notice Send a tip with an accompanying note.
    /// @param  note A short message (max 280 bytes, enforced on-chain).
    function sendTip(string calldata note) external payable {
        if (msg.value == 0) revert TipMustBeGreaterThanZero();
        if (bytes(note).length > MAX_NOTE_LENGTH) revert NoteTooLong();

        emit TipSent(msg.sender, msg.value, note, block.timestamp);
    }

    /// @notice Withdraw all accumulated ETH. Restricted to the contract owner.
    /// @dev    Protected by OpenZeppelin ReentrancyGuard.
    function withdraw() external onlyOwner nonReentrant {
        uint256 balance = address(this).balance;
        if (balance == 0) revert NothingToWithdraw();

        (bool success, ) = payable(owner).call{value: balance}("");
        if (!success) revert WithdrawFailed();
    }

    /// @notice Allow the contract to receive plain ETH transfers.
    receive() external payable {}
}
