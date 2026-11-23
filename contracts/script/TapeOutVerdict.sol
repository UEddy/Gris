// SPDX-License-Identifier: MIT
pragma solidity 0.8.39;

import {ITapeOutFactory, ITapeOutTransistors, ITapeOutCircuitsFull, IERC20Min} from "../src/ITapeOut.sol";
import {VerdictNetlist} from "../src/VerdictNetlist.sol";

/// @notice Shared by the deploy script and the fork test: create a processor (or reuse one), mint exactly the
/// transistors the verdict circuit burns, and tape it out. Every fee is read live and paid exactly.
/// Checked on 2026-11-23 against mainnet:
///  - createCPU is no longer payable: the factory pulls deployFee() in BEM (approve first; 1e7 units = 0.1 BEM);
///  - processors made by the current factory charge mints in BEM: protocolFee() BEM units per mint call, paid by
///    approve + transferFrom (mint is sent with no value). Older processors still charge OKB with the call.
///  - tapeout still takes TAPEOUT_FEE() in OKB, exactly.
library TapeOutVerdict {
    address internal constant FACTORY = 0x1f09DAeFA827f02CBb40967cc91b259763760761;
    address internal constant BEM = 0x60e62Efa9405d6873C5deaBD4E6CC91c25363952;

    function createProcessor(string memory name, string memory symbol, string memory story, uint256 supply, uint256 mintPrice) internal returns (address transistors, address circuits) {
        IERC20Min(BEM).approve(FACTORY, ITapeOutFactory(FACTORY).deployFee());
        (transistors, circuits) = ITapeOutFactory(FACTORY).createCPU(name, symbol, story, supply, mintPrice);
    }

    /// The token a processor's mints are paid in: BEM for current processors, address(0) (OKB) for older ones.
    function payToken(ITapeOutTransistors t) internal view returns (address token) {
        (bool ok, bytes memory out) = address(t).staticcall(abi.encodeWithSignature("BEM()"));
        if (ok && out.length == 32) token = abi.decode(out, (address));
    }

    function _mint(ITapeOutTransistors t, uint256 id, uint256 amount) private {
        uint256 cost = amount * t.mintPrice() + t.protocolFee();
        address token = payToken(t);
        if (token == address(0)) {
            t.mint{value: cost}(id, amount);
        } else {
            IERC20Min(token).approve(address(t), cost);
            t.mint(id, amount);
        }
    }

    /// `holder` is the account that sends the transactions (the transistors are minted to and burned from it).
    function tapeOut(ITapeOutCircuitsFull circuits, address holder) internal returns (uint256 id) {
        ITapeOutTransistors t = ITapeOutTransistors(circuits.transistors());
        uint256 haveNand = t.balanceOf(holder, 0);
        uint256 haveLatch = t.balanceOf(holder, 1);
        if (haveNand < VerdictNetlist.NAND_COUNT) _mint(t, 0, VerdictNetlist.NAND_COUNT - haveNand);
        if (haveLatch < VerdictNetlist.LATCH_COUNT) _mint(t, 1, VerdictNetlist.LATCH_COUNT - haveLatch);
        id = circuits.tapeout{value: circuits.TAPEOUT_FEE()}(VerdictNetlist.bytes_(), VerdictNetlist.N_IN, VerdictNetlist.N_OUT);
    }
}
