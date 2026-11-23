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
///   forge script script/Deploy.s.sol --rpc-url <url> --broadcast --interactives 1
/// It writes deployments/<chainId>.json (or deployments/<DEPLOY_LABEL>.json).
/// Costs on mainnet (read 2026-11-23): 0.1 BEM processor fee, 0.01 BEM per mint call (two calls), 0.0013 OKB tapeout fee, plus gas.
contract Deploy is Script {
    function run() external returns (address circuits, uint256 circuitId, address scorecard) {
        address watcher = vm.envAddress("WATCHER");
        circuits = vm.envOr("CIRCUITS", address(0));
        circuitId = vm.envOr("CIRCUIT_ID", uint256(0));

        vm.startBroadcast();
        address sender = msg.sender;
        if (circuits == address(0)) {
            (, circuits) = TapeOutVerdict.createProcessor("Gris", "GRIS", "Gris: the availability layer for decentralized storage. This processor holds the verdict circuit that grades TapeRelay nodes.", 10_000, 0);
        }
        if (circuitId == 0) circuitId = TapeOutVerdict.tapeOut(ITapeOutCircuitsFull(circuits), sender);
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
