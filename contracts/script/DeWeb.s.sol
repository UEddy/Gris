// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {Script, console2} from "forge-std/Script.sol";

interface IContainerOpener {
    function FEE() external view returns (uint256);
    function open(address cpu, uint256 id) external payable;
    function accountOf(address cpu, uint256 id) external view returns (address);
    function isOpened(address cpu, uint256 id) external view returns (bool);
}

interface ISiteRegistry {
    function putFile(address container, string calldata path, string calldata contentType, bytes32 sha256Hash, bytes calldata firstChunk) external;
    function appendChunk(address container, string calldata path, uint256 index, bytes calldata chunk) external;
    function fileInfo(address container, string calldata path) external view returns (uint256 size, string memory contentType, bytes32 sha256Hash, uint256 updatedAt, uint256 chunkCount);
}

/// @notice Puts Gris on DeWEB, signed by the Gris deployer (the holder of the verdict circuit), in three stages:
///   STAGE=open       opens the circuit's container (pays the opener's FEE(), 0.08 OKB on 2026-11-23)
///   STAGE=site       writes the dashboard (dist/web) into the container, 24,000 bytes per transaction
///   STAGE=discovery  writes .well-known/taperelay.json (dist/deweb/taperelay.json), with Gris's TapeRelay nodes and
///                    its encryption key, so owners can message Gris and Gris can message them
/// Env: CIRCUITS (the processor's circuits contract), CIRCUIT_ID. Files already on chain with the same hash are
/// skipped, and a file cut off half way is resumed, so a stage is safe to run again.
///   forge script script/DeWeb.s.sol --rpc-url <url> --broadcast --slow --account gris-deployer --sender <deployer>
contract DeWeb is Script {
    IContainerOpener constant OPENER = IContainerOpener(0x536adD8F30f03b69f6fbF29d425A816A0dC50106);
    ISiteRegistry constant REGISTRY = ISiteRegistry(0xd6EFb7adCc9c83dC4924Ad56f6a8E4e969b9ADB6);
    uint256 constant CHUNK = 24000;

    function run() external {
        address circuits = vm.envAddress("CIRCUITS");
        uint256 id = vm.envUint("CIRCUIT_ID");
        bytes32 stage = keccak256(bytes(vm.envString("STAGE")));
        address container = OPENER.accountOf(circuits, id);   // fixed in advance, even before the container is opened
        bool opened = OPENER.isOpened(circuits, id);

        if (stage == keccak256("open")) {
            require(!opened, "the container is already open");
            uint256 fee = OPENER.FEE();
            console2.log("opening the container, fee (wei):", fee);
            vm.startBroadcast();
            OPENER.open{value: fee}(circuits, id);
            vm.stopBroadcast();
            console2.log("container:", OPENER.accountOf(circuits, id));
            return;
        }
        require(opened, "open the container first (STAGE=open)");
        console2.log("container:", container);
        vm.startBroadcast();
        if (stage == keccak256("site")) {
            string[5] memory files = ["index.html", "app.css", "app.js", "config.json", "network.json"];
            for (uint256 i = 0; i < files.length; i++) _write(container, files[i], string.concat("../dist/web/", files[i]));
        } else if (stage == keccak256("discovery")) {
            _write(container, ".well-known/taperelay.json", "../dist/deweb/taperelay.json");
        } else {
            revert("STAGE must be open, site or discovery");
        }
        vm.stopBroadcast();
    }

    function _type(string memory path) internal pure returns (string memory) {
        bytes32 h = keccak256(bytes(path));
        if (h == keccak256("index.html")) return "text/html; charset=utf-8";
        if (h == keccak256("app.css")) return "text/css; charset=utf-8";
        if (h == keccak256("app.js")) return "text/javascript; charset=utf-8";
        return "application/json";
    }

    function _write(address container, string memory path, string memory local) internal {
        bytes memory data = vm.readFileBinary(local);
        require(data.length > 0, "empty file");
        bytes32 hash = sha256(data);
        string memory ct = _type(path);
        uint256 total = (data.length + CHUNK - 1) / CHUNK;
        (uint256 size, string memory haveType, bytes32 haveHash,, uint256 have) = REGISTRY.fileInfo(container, path);
        uint256 next = 0;
        if (have > 0 && haveHash == hash && keccak256(bytes(haveType)) == keccak256(bytes(ct)) && have <= total && size == _min(data.length, have * CHUNK)) next = have;
        if (next == total) { console2.log("already on chain:", path); return; }
        if (next == 0) { REGISTRY.putFile(container, path, ct, hash, _chunk(data, 0)); next = 1; }
        for (uint256 i = next; i < total; i++) REGISTRY.appendChunk(container, path, i, _chunk(data, i));
        console2.log(string.concat("wrote ", path, ", chunks:"), total);
    }

    function _chunk(bytes memory data, uint256 i) internal pure returns (bytes memory out) {
        uint256 start = i * CHUNK;
        uint256 end = _min(data.length, start + CHUNK);
        out = new bytes(end - start);
        for (uint256 k = 0; k < out.length; k++) out[k] = data[start + k];
    }

    function _min(uint256 a, uint256 b) internal pure returns (uint256) { return a < b ? a : b; }
}
