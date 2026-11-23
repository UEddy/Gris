// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ITapeOutCircuits} from "../src/GrisScorecard.sol";

/// @notice Test double: the same rule as the netlist, written in Solidity, so unit and fuzz tests run fast.
/// The fork test checks the real taped-out circuit gives the same answers.
contract MockVerdictCircuits is ITapeOutCircuits {
    bool public broken;
    function setBroken(bool b) external { broken = b; }

    function step(uint256, bytes calldata state, bytes calldata inputs) external view returns (bytes memory, bytes memory) {
        if (broken) return (hex"", hex"");
        uint8 s = state.length == 0 ? 0 : uint8(state[0]) & 3;
        uint8 x = inputs.length == 0 ? 0 : uint8(inputs[0]) & 31;
        uint8 ns = x == 31 ? 0 : (s >= 3 ? 3 : s + 1);
        uint8 out = ns == 0 ? 1 : (ns == 3 ? 4 : 2);
        return (abi.encodePacked(ns), abi.encodePacked(out));
    }
}
