# Gris contracts

`GrisScorecard` stores one record per TapeRelay node per epoch. The watcher sends the five check bits, and the contract runs the Gris verdict circuit (a taped-out TapeOut circuit) with each node's previous failure count to get the grade. So the grade comes from the circuit, not from the watcher.

- Only the watcher address can write. Anyone can read: `latest(node)`, `recordOf(node, epoch)`, `history(node, from, count)`, `evidenceOf(epoch)`.
- There is no owner, no admin and no upgrade path. Nothing is payable, so the contract holds no funds.
- Epochs only move forward. A missed epoch stays empty, and that is how gaps show.
- Each epoch stores the SHA-256 of the watcher's full log for that epoch.

## Build and test

Pinned: Foundry 1.10.0, solc 0.8.39, forge-std v1.17.0 (a git submodule).

Local (WSL Ubuntu), from `contracts/`:

```bash
git submodule update --init
forge test      # 16 unit and fuzz tests pass; the 3 fork tests show as skipped without XLAYER_RPC
XLAYER_RPC=https://rpc.xlayer.tech forge test --match-path 'test/fork/*' -vv   # real TapeOut contracts on a local fork
```

## Rehearse the deployment (free, local only)

```bash
XLAYER_RPC=https://rpc.xlayer.tech ./script/fork-rehearsal.sh
```

This starts Anvil forked from X Layer, borrows BEM on the fork, creates a Gris processor, tapes out the verdict circuit and deploys the scorecard. Nothing reaches the real chain. Result: `deployments/196-fork.json`.

## Deploy on mainnet (later, signed by me)

Mainnet costs, read 2026-11-23:
- 0.1 BEM for the processor;
- 0.02 BEM for two mint calls;
- 0.0013 OKB for the tapeout;
- about 3.8 million gas.

```bash
WATCHER=0x<watcher address> forge script script/Deploy.s.sol --rpc-url https://rpc.xlayer.tech --broadcast --account gris-deployer --sender $ME
```

`--account gris-deployer` signs with a dedicated deployer account whose key sits in an encrypted Foundry keystore (imported once with `cast wallet import gris-deployer --interactive`); forge only asks for the keystore password. My main wallet is never used. To reuse an existing processor or circuit, set `CIRCUITS` and `CIRCUIT_ID`.

I run it in three stages (`STAGE=processor`, `circuit`, `scorecard`) and check each on the explorer and with `script/check.sh` (read-only) before the next. The exact steps are in `docs/mainnet-steps.md`. The fork rehearsal runs the same three stages and checks.
