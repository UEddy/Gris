// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

/// @notice The TapeOut circuits contract of a processor: step() runs a taped-out circuit with state.
interface ITapeOutCircuits {
    function step(uint256 id, bytes calldata state, bytes calldata inputs) external view returns (bytes memory newState, bytes memory outputs);
}

/// @title GrisScorecard
/// @notice One record per TapeRelay node per epoch. The grade is not taken on trust from the watcher:
/// the watcher submits the five check bits, and this contract runs the Gris verdict circuit (a taped-out
/// TapeOut circuit) with each node's previous failure count to get the new count and the verdict.
/// There is no owner and no admin. The contract cannot receive or hold funds. Only the watcher can write.
contract GrisScorecard {
    /// Verdicts, as the circuit's one-hot outputs decode them.
    uint8 public constant HEALTHY = 0;
    uint8 public constant DEGRADED = 1;
    uint8 public constant DOWN = 2;

    /// At most this many records in one epoch batch.
    uint256 public constant MAX_BATCH = 64;

    /// What the watcher sends for one node.
    struct RecordIn {
        uint64 node;            // the operator id in the TapeRelay registry (relay1 = 1, relay2 = 6, ...)
        uint8 bits;             // bit 0 reachable, 1 recorded, 2 size match, 3 hash match, 4 latency in band
        uint32 objectsChecked;
        uint32 objectsOk;
        uint32 latencyMs;       // median HEAD latency this epoch
    }

    /// What is stored: one slot per node per epoch.
    struct Record {
        uint32 epoch;
        uint8 bits;
        uint8 state;            // consecutive failed epochs, 0 to 3, from the circuit
        uint8 verdict;          // HEALTHY, DEGRADED or DOWN, from the circuit
        uint32 objectsChecked;
        uint32 objectsOk;
        uint32 latencyMs;
        uint64 writtenAt;       // block timestamp
    }

    address public immutable watcher;
    ITapeOutCircuits public immutable verdictCircuits;
    uint256 public immutable verdictCircuitId;

    /// The last epoch written. Epochs only move forward; an epoch with no batch is a gap and stays visible as one.
    uint32 public lastEpoch;
    /// Number of batches written.
    uint32 public batchCount;

    mapping(uint64 node => mapping(uint32 epoch => Record)) private _records;
    mapping(uint64 node => uint32) public lastEpochOf;
    /// SHA-256 of the epoch's public evidence file (the watcher's full log for that epoch).
    mapping(uint32 epoch => bytes32) public evidenceOf;

    event EpochWritten(uint32 indexed epoch, uint256 records, bytes32 evidence);
    event NodeRecorded(uint64 indexed node, uint32 indexed epoch, uint8 bits, uint8 state, uint8 verdict);

    error NotWatcher();
    error EpochNotAfterLast(uint32 epoch, uint32 lastEpoch);
    error EmptyBatch();
    error BatchTooLarge(uint256 size);
    error DuplicateNode(uint64 node);
    error BadBits(uint8 bits);
    error BadCounts(uint32 objectsChecked, uint32 objectsOk);
    error BadCircuitOutput();
    error ZeroAddress();

    constructor(address watcher_, ITapeOutCircuits verdictCircuits_, uint256 verdictCircuitId_) {
        if (watcher_ == address(0) || address(verdictCircuits_) == address(0)) revert ZeroAddress();
        watcher = watcher_;
        verdictCircuits = verdictCircuits_;
        verdictCircuitId = verdictCircuitId_;
    }

    /// @notice Writes one epoch for up to MAX_BATCH nodes. Each node's new state and verdict come from the circuit.
    function writeEpoch(uint32 epoch, RecordIn[] calldata batch, bytes32 evidence) external {
        if (msg.sender != watcher) revert NotWatcher();
        if (epoch <= lastEpoch) revert EpochNotAfterLast(epoch, lastEpoch);
        uint256 n = batch.length;
        if (n == 0) revert EmptyBatch();
        if (n > MAX_BATCH) revert BatchTooLarge(n);

        for (uint256 i = 0; i < n; ++i) {
            RecordIn calldata r = batch[i];
            if (r.bits > 31) revert BadBits(r.bits);
            if (r.objectsOk > r.objectsChecked) revert BadCounts(r.objectsChecked, r.objectsOk);
            for (uint256 j = 0; j < i; ++j) {
                if (batch[j].node == r.node) revert DuplicateNode(r.node);
            }
            uint32 prevEpoch = lastEpochOf[r.node];
            uint8 prevState = prevEpoch == 0 ? 0 : _records[r.node][prevEpoch].state;
            (uint8 state, uint8 verdict) = _step(prevState, r.bits);
            _records[r.node][epoch] = Record({
                epoch: epoch,
                bits: r.bits,
                state: state,
                verdict: verdict,
                objectsChecked: r.objectsChecked,
                objectsOk: r.objectsOk,
                latencyMs: r.latencyMs,
                writtenAt: uint64(block.timestamp)
            });
            lastEpochOf[r.node] = epoch;
            emit NodeRecorded(r.node, epoch, r.bits, state, verdict);
        }
        lastEpoch = epoch;
        ++batchCount;
        evidenceOf[epoch] = evidence;
        emit EpochWritten(epoch, n, evidence);
    }

    /// @dev Runs the verdict circuit: inputs are the five bits, state is the 2-bit failure count (LSB first).
    function _step(uint8 prevState, uint8 bits) internal view returns (uint8 state, uint8 verdict) {
        (bytes memory ns, bytes memory out) = verdictCircuits.step(verdictCircuitId, abi.encodePacked(prevState), abi.encodePacked(bits));
        if (ns.length == 0 || out.length == 0) revert BadCircuitOutput();
        state = uint8(ns[0]) & 3;
        uint8 o = uint8(out[0]) & 7;
        if (o == 1) verdict = HEALTHY;
        else if (o == 2) verdict = DEGRADED;
        else if (o == 4) verdict = DOWN;
        else revert BadCircuitOutput();
    }

    /// @notice One node's record for one epoch. epoch == 0 in the result means there is none (a gap).
    function recordOf(uint64 node, uint32 epoch) external view returns (Record memory) {
        return _records[node][epoch];
    }

    /// @notice The latest record of a node.
    function latest(uint64 node) external view returns (Record memory) {
        return _records[node][lastEpochOf[node]];
    }

    /// @notice `count` consecutive epochs from `fromEpoch` for one node; missing epochs come back empty.
    function history(uint64 node, uint32 fromEpoch, uint32 count) external view returns (Record[] memory out) {
        if (count > 500) count = 500;
        out = new Record[](count);
        for (uint32 i = 0; i < count; ++i) out[i] = _records[node][fromEpoch + i];
    }
}
