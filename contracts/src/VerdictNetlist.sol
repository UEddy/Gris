// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice The Gris verdict circuit, byte for byte as built and tested in Phase 1 (25 NAND + 2 LATCH, 183 bytes).
/// Inputs: reachable, recorded, size match, hash match, latency in band. State: 2-bit failure count.
/// Outputs (one-hot): healthy, degraded, down.
library VerdictNetlist {
    uint32 internal constant N_IN = 5;
    uint32 internal constant N_OUT = 3;
    uint256 internal constant NAND_COUNT = 25;
    uint256 internal constant LATCH_COUNT = 2;

    function bytes_() internal pure returns (bytes memory) {
        return hex"010000130100001800000002000003000000090000090000000a0000040000000b00000b0000000c0000050000000d00000d0000000e00000600000008000008000000070000100000000f000011000000120000120000000700000700000008000008000000140000150000000f0000160000001700001700000018000013000000180000190000001300001900000018000018000000130000130000001c00001d0000001e00001e0000001a00001b00000019000019";
    }
}
