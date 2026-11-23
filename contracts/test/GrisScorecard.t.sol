// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Test} from "forge-std/Test.sol";
import {GrisScorecard, ITapeOutCircuits} from "../src/GrisScorecard.sol";
import {MockVerdictCircuits} from "./MockVerdictCircuits.sol";

contract GrisScorecardTest is Test {
    GrisScorecard sc;
    MockVerdictCircuits circuit;
    address watcher = makeAddr("watcher");
    uint8 constant ALL = 31;

    function setUp() public {
        circuit = new MockVerdictCircuits();
        sc = new GrisScorecard(watcher, circuit, 1);
    }

    function _rec(uint64 node, uint8 bits) internal pure returns (GrisScorecard.RecordIn memory) {
        return GrisScorecard.RecordIn({node: node, bits: bits, objectsChecked: 10, objectsOk: bits == ALL ? 10 : 7, latencyMs: 250});
    }

    function _five(uint8 bitsForNode1) internal pure returns (GrisScorecard.RecordIn[] memory b) {
        b = new GrisScorecard.RecordIn[](5);
        uint64[5] memory ids = [uint64(1), 6, 7, 8, 9];
        for (uint256 i = 0; i < 5; ++i) b[i] = _rec(ids[i], i == 0 ? bitsForNode1 : ALL);
    }

    function _one(uint64 node, uint8 bits) internal pure returns (GrisScorecard.RecordIn[] memory b) {
        b = new GrisScorecard.RecordIn[](1);
        b[0] = _rec(node, bits);
    }

    // ---- writing and reading ----

    function test_writesFiveNodesAndReadsThemBack() public {
        vm.warp(1_800_000_000);
        vm.prank(watcher);
        sc.writeEpoch(100, _five(ALL), keccak256("log-100"));
        assertEq(sc.lastEpoch(), 100);
        assertEq(sc.batchCount(), 1);
        assertEq(sc.evidenceOf(100), keccak256("log-100"));
        GrisScorecard.Record memory r = sc.recordOf(6, 100);
        assertEq(r.epoch, 100);
        assertEq(r.bits, ALL);
        assertEq(r.state, 0);
        assertEq(r.verdict, sc.HEALTHY());
        assertEq(r.objectsChecked, 10);
        assertEq(r.objectsOk, 10);
        assertEq(r.latencyMs, 250);
        assertEq(r.writtenAt, 1_800_000_000);
        assertEq(sc.lastEpochOf(9), 100);
    }

    function test_verdictFollowsTheCircuitAcrossEpochs() public {
        uint8[5] memory bits = [ALL, ALL - 2, ALL - 8, ALL - 1, ALL]; // pass, fail, fail, fail, pass
        uint8[5] memory want = [0, 1, 1, 2, 0];                      // healthy, degraded, degraded, down, healthy
        uint8[5] memory wantState = [0, 1, 2, 3, 0];
        for (uint32 e = 1; e <= 5; ++e) {
            vm.prank(watcher);
            sc.writeEpoch(e, _one(1, bits[e - 1]), bytes32(0));
            GrisScorecard.Record memory r = sc.latest(1);
            assertEq(r.verdict, want[e - 1]);
            assertEq(r.state, wantState[e - 1]);
        }
    }

    function test_stateStaysAtThreeWhileFailing() public {
        for (uint32 e = 1; e <= 6; ++e) {
            vm.prank(watcher);
            sc.writeEpoch(e, _one(1, 0), bytes32(0));
        }
        assertEq(sc.latest(1).state, 3);
        assertEq(sc.latest(1).verdict, sc.DOWN());
    }

    function test_gapsAreVisibleAndStateCarriesOver() public {
        vm.prank(watcher);
        sc.writeEpoch(10, _one(1, 0), bytes32(0)); // degraded, state 1
        vm.prank(watcher);
        sc.writeEpoch(15, _one(1, 0), bytes32(0)); // epochs 11 to 14 are a gap
        GrisScorecard.Record[] memory h = sc.history(1, 10, 6);
        assertEq(h[0].epoch, 10);
        for (uint256 i = 1; i < 5; ++i) assertEq(h[i].epoch, 0, "gap epochs read back empty");
        assertEq(h[5].epoch, 15);
        assertEq(h[5].state, 2, "the failure count carries over the gap");
    }

    function test_nodesAreIndependent() public {
        vm.prank(watcher);
        sc.writeEpoch(1, _five(0), bytes32(0));
        assertEq(sc.latest(1).verdict, sc.DEGRADED());
        assertEq(sc.latest(6).verdict, sc.HEALTHY());
        // A node can be missing from a batch: it simply has no record that epoch.
        vm.prank(watcher);
        sc.writeEpoch(2, _one(6, ALL), bytes32(0));
        assertEq(sc.lastEpochOf(1), 1);
        assertEq(sc.recordOf(1, 2).epoch, 0);
    }

    function test_historyIsCapped() public view {
        assertEq(sc.history(1, 1, 10_000).length, 500);
    }

    // ---- who can write, and what is refused ----

    function test_onlyTheWatcherCanWrite() public {
        vm.expectRevert(GrisScorecard.NotWatcher.selector);
        sc.writeEpoch(1, _five(ALL), bytes32(0));
        vm.prank(makeAddr("someone"));
        vm.expectRevert(GrisScorecard.NotWatcher.selector);
        sc.writeEpoch(1, _five(ALL), bytes32(0));
    }

    function test_epochsOnlyMoveForward() public {
        vm.startPrank(watcher);
        sc.writeEpoch(5, _one(1, ALL), bytes32(0));
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.EpochNotAfterLast.selector, uint32(5), uint32(5)));
        sc.writeEpoch(5, _one(6, ALL), bytes32(0));
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.EpochNotAfterLast.selector, uint32(4), uint32(5)));
        sc.writeEpoch(4, _one(6, ALL), bytes32(0));
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.EpochNotAfterLast.selector, uint32(0), uint32(5)));
        sc.writeEpoch(0, _one(6, ALL), bytes32(0));
        vm.stopPrank();
    }

    function test_refusesBadBatches() public {
        vm.startPrank(watcher);
        vm.expectRevert(GrisScorecard.EmptyBatch.selector);
        sc.writeEpoch(1, new GrisScorecard.RecordIn[](0), bytes32(0));

        GrisScorecard.RecordIn[] memory big = new GrisScorecard.RecordIn[](65);
        for (uint256 i = 0; i < 65; ++i) big[i] = _rec(uint64(i + 1), ALL);
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.BatchTooLarge.selector, uint256(65)));
        sc.writeEpoch(1, big, bytes32(0));

        GrisScorecard.RecordIn[] memory dup = _five(ALL);
        dup[3].node = 1;
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.DuplicateNode.selector, uint64(1)));
        sc.writeEpoch(1, dup, bytes32(0));

        GrisScorecard.RecordIn[] memory bad = _one(1, 32);
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.BadBits.selector, uint8(32)));
        sc.writeEpoch(1, bad, bytes32(0));

        GrisScorecard.RecordIn[] memory counts = _one(1, ALL);
        counts[0].objectsOk = 11;
        vm.expectRevert(abi.encodeWithSelector(GrisScorecard.BadCounts.selector, uint32(10), uint32(11)));
        sc.writeEpoch(1, counts, bytes32(0));
        vm.stopPrank();
    }

    function test_aBrokenCircuitRevertsTheWholeBatch() public {
        circuit.setBroken(true);
        vm.prank(watcher);
        vm.expectRevert(GrisScorecard.BadCircuitOutput.selector);
        sc.writeEpoch(1, _five(ALL), bytes32(0));
        assertEq(sc.lastEpoch(), 0);
    }

    function test_constructorRefusesZeroAddresses() public {
        vm.expectRevert(GrisScorecard.ZeroAddress.selector);
        new GrisScorecard(address(0), circuit, 1);
        vm.expectRevert(GrisScorecard.ZeroAddress.selector);
        new GrisScorecard(watcher, ITapeOutCircuits(address(0)), 1);
    }

    // ---- no funds, no admin ----

    function test_cannotReceiveFunds() public {
        vm.deal(address(this), 1 ether);
        (bool ok,) = address(sc).call{value: 1 wei}("");
        assertFalse(ok, "plain transfer refused");
        (ok,) = address(sc).call{value: 1 wei}(abi.encodeWithSelector(sc.writeEpoch.selector, uint32(1), _five(ALL), bytes32(0)));
        assertFalse(ok, "writeEpoch is not payable");
        assertEq(address(sc).balance, 0);
    }

    function test_hasNoAdminSurface() public {
        // Any unknown function, including the usual admin names, reverts: there is no fallback.
        string[6] memory names = ["owner()", "withdraw()", "transferOwnership(address)", "upgradeToAndCall(address,bytes)", "setWatcher(address)", "renounceOwnership()"];
        for (uint256 i = 0; i < names.length; ++i) {
            (bool ok,) = address(sc).call(abi.encodeWithSignature(names[i]));
            assertFalse(ok, names[i]);
        }
    }

    // ---- fuzzing the batch writer ----

    /// Random batches: either they revert for a stated reason, or every stored field matches the input and the rule.
    function testFuzz_batchWriter(uint32 epoch, uint8 size, uint256 seed) public {
        size = uint8(bound(size, 1, 64));
        epoch = uint32(bound(epoch, 1, type(uint32).max - 1));
        GrisScorecard.RecordIn[] memory b = new GrisScorecard.RecordIn[](size);
        for (uint256 i = 0; i < size; ++i) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            b[i] = GrisScorecard.RecordIn({
                node: uint64(i + 1 + (r % 3) * 1000),          // distinct ids
                bits: uint8(r >> 8) & 31,
                objectsChecked: uint32(r >> 16) % 10_000,
                objectsOk: 0,
                latencyMs: uint32(r >> 48)
            });
            b[i].objectsOk = b[i].objectsChecked == 0 ? 0 : uint32(r >> 80) % (b[i].objectsChecked + 1);
        }
        vm.prank(watcher);
        sc.writeEpoch(epoch, b, bytes32(seed));
        assertEq(sc.lastEpoch(), epoch);
        assertEq(sc.evidenceOf(epoch), bytes32(seed));
        for (uint256 i = 0; i < size; ++i) {
            GrisScorecard.Record memory s = sc.recordOf(b[i].node, epoch);
            assertEq(s.epoch, epoch);
            assertEq(s.bits, b[i].bits);
            assertEq(s.objectsChecked, b[i].objectsChecked);
            assertEq(s.objectsOk, b[i].objectsOk);
            assertEq(s.latencyMs, b[i].latencyMs);
            uint8 wantState = b[i].bits == 31 ? 0 : 1; // first record of each node
            assertEq(s.state, wantState);
            assertEq(s.verdict, wantState == 0 ? 0 : 1);
        }
    }

    /// Random sequences on one node: the stored state always follows the rule from the previous stored state.
    function testFuzz_stateMachine(uint8[12] memory bitsSeq, uint8 startGap) public {
        uint8 state = 0;
        uint32 epoch = uint32(bound(startGap, 1, 50));
        for (uint256 i = 0; i < bitsSeq.length; ++i) {
            uint8 bits = bitsSeq[i] & 31;
            vm.prank(watcher);
            sc.writeEpoch(epoch, _one(42, bits), bytes32(0));
            state = bits == 31 ? 0 : (state >= 3 ? 3 : state + 1);
            GrisScorecard.Record memory r = sc.latest(42);
            assertEq(r.state, state);
            assertEq(r.verdict, state == 0 ? 0 : (state == 3 ? 2 : 1));
            epoch += 1 + (bitsSeq[i] >> 6); // sometimes leave a gap
        }
    }

    /// Anyone but the watcher is always refused.
    function testFuzz_nonWatcherAlwaysRefused(address caller) public {
        vm.assume(caller != watcher);
        vm.prank(caller);
        vm.expectRevert(GrisScorecard.NotWatcher.selector);
        sc.writeEpoch(1, _five(ALL), bytes32(0));
    }
}
