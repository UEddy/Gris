// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Script, console2} from "forge-std/Script.sol";
import {GrisScorecard, ITapeOutCircuits} from "../src/GrisScorecard.sol";
import {ITapeOutCircuitsFull} from "../src/ITapeOut.sol";
import {TapeOutVerdict} from "./TapeOutVerdict.sol";

/// @notice Deploys Gris on X Layer, in this order:
///  1. (unless CIRCUITS is set) a new TapeOut processor named Gris, owned by the sender;
///  2. (unless CIRCUIT_ID is set) the verdict circuit, taped out on that processor;
///  3. the scorecard, with WATCHER as the only writer.
/// The same script runs on a local fork (for the rehearsal) and later on mainnet, signed by me in my own wallet:
///   forge script script/Deploy.s.sol --rpc-url <url> --broadcast --account gris-deployer --sender <deployer address>
/// STAGE splits it so I can check each part on the explorer before the next (default "all"):
///   STAGE=processor                                   step 1 only
///   STAGE=circuit   CIRCUITS=0x..                     step 2 only
///   STAGE=scorecard CIRCUITS=0x.. CIRCUIT_ID=n WATCHER=0x..   step 3 only
/// WATCHER is needed only when the scorecard is deployed.
/// It writes deployments/<chainId>.json (or deployments/<DEPLOY_LABEL>.json) when the scorecard is deployed.
/// Costs on mainnet (read 2026-11-23): 0.1 BEM processor fee, 0.01 BEM per mint call (two calls), 0.0013 OKB tapeout fee, plus gas.
contract Deploy is Script {
    function run() external returns (address circuits, uint256 circuitId, address scorecard) {
        bytes32 stage = keccak256(bytes(vm.envOr("STAGE", string("all"))));
        bool all = stage == keccak256("all");
        bool onlyProcessor = stage == keccak256("processor");
        bool onlyCircuit = stage == keccak256("circuit");
        bool onlyScorecard = stage == keccak256("scorecard");
        require(all || onlyProcessor || onlyCircuit || onlyScorecard, "STAGE must be all, processor, circuit or scorecard");
        circuits = vm.envOr("CIRCUITS", address(0));
        circuitId = vm.envOr("CIRCUIT_ID", uint256(0));
        require(!onlyProcessor || circuits == address(0), "STAGE=processor makes a new processor: unset CIRCUITS");
        require(!(onlyCircuit || onlyScorecard) || circuits != address(0), "set CIRCUITS to the processor's circuits contract");
        require(!onlyCircuit || circuitId == 0, "STAGE=circuit tapes out a new circuit: unset CIRCUIT_ID");
        require(!onlyScorecard || circuitId != 0, "set CIRCUIT_ID to the verdict circuit id");
        address watcher = (all || onlyScorecard) ? vm.envAddress("WATCHER") : address(0);

        vm.startBroadcast();
        address sender = msg.sender;
        if (circuits == address(0)) {
            (, circuits) = TapeOutVerdict.createProcessor("Gris", "GRIS", "Gris: the availability layer for decentralized storage. This processor holds the verdict circuit that grades TapeRelay nodes.", 10_000, 0);
        }
        if (onlyProcessor) {
            vm.stopBroadcast();
            console2.log("processor circuits contract (simulated; confirm with check.sh processor <tx>)", circuits);
            return (circuits, 0, address(0));
        }
        if (circuitId == 0) circuitId = TapeOutVerdict.tapeOut(ITapeOutCircuitsFull(circuits), sender);
        if (onlyCircuit) {
            vm.stopBroadcast();
            console2.log("verdict circuit id (simulated; confirm with check.sh circuit <tx>)", circuitId);
            return (circuits, circuitId, address(0));
        }
        if (onlyScorecard) {
            (uint32 nIn, uint32 nOut, uint32 nState, uint32 gates) = ITapeOutCircuitsFull(circuits).circuitInfo(circuitId);
            require(nIn == 5 && nOut == 3 && nState == 2 && gates == 27, "CIRCUIT_ID is not the Gris verdict circuit (5 in, 3 out, 2 state, 27 gates)");
        }
        scorecard = address(new GrisScorecard(watcher, ITapeOutCircuits(circuits), circuitId));
        vm.stopBroadcast();

        console2.log("verdict circuits contract", circuits);
        console2.log("verdict circuit id", circuitId);
        console2.log("scorecard", scorecard);
        string memory k = "deploy";
        vm.serializeUint(k, "chainId", block.chainid);
        vm.serializeAddress(k, "deployer", sender);
        vm.serializeAddress(k, "watcher", watcher);
        vm.serializeAddress(k, "verdictCircuits", circuits);
        vm.serializeUint(k, "verdictCircuitId", circuitId);
        string memory json = vm.serializeAddress(k, "scorecard", scorecard);
        vm.writeJson(json, string.concat("./deployments/", vm.envOr("DEPLOY_LABEL", vm.toString(block.chainid)), ".json"));
    }
}
