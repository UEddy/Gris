# Watcher incidents

## Epoch 498823 (Nov 27, 07:00 UTC): the first write attempt failed, and the retry recorded it

**What happened.** At 07:00 the watcher's first write for epoch 498823 failed with "Execution reverted for an unknown reason". The alert went out, and the retry in the same hour recorded the epoch. The record is still unbroken: 51 of 51, no gaps.

**What the chain shows** (read-only checks, Nov 27):
- **The epoch was written once, by the retry:**
  - transaction [`0xeb8b09d8…12f6de97`](https://www.oklink.com/x-layer/tx/0xeb8b09d811067396054a3e2c9ebeb7833c33b8b732457a8e1e28d3df12f6de97);
  - block 76993844, 07:01:20 UTC;
  - watcher nonce 49, status success.
- **No failed transaction was mined.** I scanned blocks 76993700 to 76993850 and found no other transaction from the watcher. Its nonce goes straight from the 06:00 write to 49. So the failure happened while viem was estimating gas, before anything was signed or sent. It cost no gas, and there is no receipt to read.
- **The contract state was not the cause.** I replayed the exact calldata of the successful write as a gas estimate from the watcher at three blocks, on both public RPCs (`rpc.xlayer.tech` and `xlayerrpc.okx.com`), and all six estimates succeeded with 647,084 gas:
  - 76993764, the first block of the epoch;
  - 76993800;
  - 76993843, the block before the write.
- **The revert carried no data.** The scorecard's own errors, such as `EpochNotAfterLast` and `NotWatcher`, always carry their name. "Unknown reason" means the node returned a revert with no data.

**Most likely cause.** The RPC node that answered the first `eth_estimateGas` failed once, and reported that as a revert with no data. The same call succeeds on both RPCs at every block of that hour. I cannot prove more than that from the chain, because the failed call left nothing on it. The watcher's own log on the droplet has the first error in full (command below).

**What I found while checking, and fixed:**
1. **Gas headroom.** The write used 640,831 of a 647,084 gas limit, under 1% spare. The limit was the bare estimate, and the circuit's gas depends on each node's state, so a write that lands a block later could run out of gas and burn its fee. The gas limit is now the estimate times 1.3. Only gas used is charged, so the headroom costs nothing unless it is needed.
2. **A second RPC for the estimate.** If the estimate fails on the first RPC, the watcher estimates and sends through `xlayerrpc.okx.com` in the same attempt. If both fail, nothing is sent.
3. **The reason, named.** When an estimate reverts with data, the alert names the scorecard's error, such as `EpochNotAfterLast(498823, 498823)`. Without data, it says which RPC failed and that nothing was sent.
4. **Full addresses in alerts.** The alert text was cut at 160 characters, which cut the scorecard address to `…6900afB5f`. Alerts now use viem's short message, without the "Request Arguments" dump. Any text that must be shortened is cut at a space, so an address or hash is never split (tested in `test/watcher.test.ts`).

**To read the first error in full.** Droplet (Ubuntu, over SSH as root):

```bash
journalctl -u gris-watcher --since "2026-11-27 06:59:00" --until "2026-11-27 07:03:00" --no-pager -o cat | grep -iE "epoch 498823|failed|revert" | head -20
```

**To put the fix on the droplet**, I follow `docs/pc-day.md`, section 4.2: archive, copy, install, restart. The env file is not touched. Then:

```bash
journalctl -u gris-watcher -n 15 --no-pager      # "mainnet preflight ok", then the next hour's "write mainnet success"
```

## Epochs 498857, 498858 and 498860 (Nov 28, 17:00 to 20:00 UTC): false "not recorded" alerts from a second run of the same epoch

**What happened.** Three hourly alerts said an epoch "was not recorded on chain". Each one came about 40 seconds after that epoch's own log line `write mainnet success`. The chain refused the second attempt with `EpochNotAfterLast(e, e)`: it already held the epoch.

**What the chain shows** (read-only, Nov 28, `contracts/script/check.sh watcher`):
- 87 batches written and watcher nonce 87 by epoch 498860: one transaction per epoch, no duplicate sent;
- every failed attempt stopped at the gas estimate, so nothing was signed or sent and no gas was spent;
- no hour is missing.

**Cause.** The watcher ticks every 60 seconds and marks an epoch done only when the whole run ends. Since paid watching (Nov 28), a run continues after the write to check subscribed files, so it can last longer than 60 seconds. The next tick then started the same epoch again. Epoch 498859 finished in time and had no second run.

**Fix** (commit `a2a729f`, on the droplet from 20:36 UTC on Nov 28):
- one tick at a time: a tick that finds the previous one still running does nothing;
- `EpochNotAfterLast(e, e)` for the epoch being written counts as already recorded, not as a failure, so a restart after a write cannot raise a false alert either.

No further "not recorded" alert after the fix.
