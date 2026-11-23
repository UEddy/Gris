// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test, console2} from "forge-std/Test.sol";
import {GrisScorecard, ITapeOutCircuits} from "../../src/GrisScorecard.sol";
import {ITapeOutCircuitsFull} from "../../src/ITapeOut.sol";
import {VerdictNetlist} from "../../src/VerdictNetlist.sol";
import {TapeOutVerdict} from "../../script/TapeOutVerdict.sol";
import {MockVerdictCircuits} from "../MockVerdictCircuits.sol";

/// @notice Runs against a local fork of X Layer mainnet (XLAYER_RPC). Tapes out the real verdict netlist on a
/// new processor, checks it against the rule for all 128 rows, and measures the gas of a 5-node epoch batch.
/// Skipped when XLAYER_RPC is not set. Nothing reaches the real chain.
contract ScorecardForkTest is Test {
    ITapeOutCircuitsFull circuits;
    uint256 id;
    GrisScorecard sc;
    address watcher = makeAddr("watcher");
    bool forked;

    function onERC1155Received(address, address, uint256, uint256, bytes calldata) external pure returns (bytes4) { return this.onERC1155Received.selector; }
    function onERC1155BatchReceived(address, address, uint256[] calldata, uint256[] calldata, bytes calldata) external pure returns (bytes4) { return this.onERC1155BatchReceived.selector; }
    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) { return this.onERC721Received.selector; }

    function setUp() public {
        string memory rpc = vm.envOr("XLAYER_RPC", string(""));
        if (bytes(rpc).length == 0) return;
        vm.createSelectFork(rpc);
        forked = true;
        vm.deal(address(this), 10 ether);
        deal(0x60e62Efa9405d6873C5deaBD4E6CC91c25363952, address(this), 1e8); // 1 BEM on the fork, for the two mint fees
        (, address c) = TapeOutVerdict.createProcessor("Gris", "GRIS", "fork rehearsal", 10_000, 0);
        circuits = ITapeOutCircuitsFull(c);
        id = TapeOutVerdict.tapeOut(circuits, address(this));
        sc = new GrisScorecard(watcher, ITapeOutCircuits(c), id);
    }

    function test_fork_circuitIsTheVerdictNetlist() public {
        vm.skip(!forked);
        (uint32 nIn, uint32 nOut, uint32 nState, uint32 gates) = circuits.circuitInfo(id);
        assertEq(nIn, 5);
        assertEq(nOut, 3);
        assertEq(nState, 2);
        assertEq(gates, VerdictNetlist.NAND_COUNT + VerdictNetlist.LATCH_COUNT);
    }

    function test_fork_realCircuitMatchesTheRuleForAll128Rows() public {
        vm.skip(!forked);
        MockVerdictCircuits rule = new MockVerdictCircuits();
        for (uint8 st = 0; st < 4; ++st) for (uint8 x = 0; x < 32; ++x) {
            (bytes memory a, bytes memory ao) = circuits.step(id, abi.encodePacked(st), abi.encodePacked(x));
            (bytes memory b, bytes memory bo) = rule.step(0, abi.encodePacked(st), abi.encodePacked(x));
            assertEq(uint8(a[0]) & 3, uint8(b[0]), "new state");
            assertEq(uint8(ao[0]) & 7, uint8(bo[0]), "outputs");
        }
    }

    function test_fork_gasForAFiveNodeEpoch() public {
        vm.skip(!forked);
        uint64[5] memory ids = [uint64(1), 6, 7, 8, 9];
        uint256[3] memory used;
        for (uint32 e = 1; e <= 3; ++e) {
            GrisScorecard.RecordIn[] memory b = new GrisScorecard.RecordIn[](5);
            for (uint256 i = 0; i < 5; ++i) b[i] = GrisScorecard.RecordIn({node: ids[i], bits: e == 2 && i == 0 ? 30 : 31, objectsChecked: 12, objectsOk: 12, latencyMs: 300});
            vm.prank(watcher);
            uint256 g = gasleft();
            sc.writeEpoch(e, b, keccak256(abi.encode(e)));
            used[e - 1] = g - gasleft();
        }
        console2.log("gas, first 5-node epoch (new slots)", used[0]);
        console2.log("gas, second 5-node epoch", used[1]);
        console2.log("gas, third 5-node epoch", used[2]);
        assertEq(sc.latest(1).verdict, sc.HEALTHY());
        assertEq(sc.recordOf(1, 2).verdict, sc.DEGRADED());
        assertLt(used[1], 1_000_000);
    }
}
