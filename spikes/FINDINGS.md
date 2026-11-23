# Gris Phase 1: mainnet findings

I check every assumption in the Gris spec on X Layer mainnet (chain 196) before writing product code.
Each item lists the request I sent, what came back, the date, and pass or fail.
Raw results for every keyless check are in `results/*.json`.

- Run date: 2026-11-22 (UTC), from a cloud Linux machine, Node v22.23.5
- Sources I read in full first: https://www.taperelay.com/docs/DEVELOPERS.en (footer: TapeRelay v0.1.0-test.132) and https://www.taperelay.com/developers
- Client libraries: `@taperelay/client` and `@tapestore/client` 0.1.0-test.132, the latest on npm (published 2026-11-17), matching the docs footer
- Reachability from my machine: taperelay.com yes, relay1 to relay5 on port 443 yes, X Layer RPC yes. Port 4246 timed out from here, so all my node requests use port 443. The guide says :4246 and :443 are the same machine.

## Summary

| # | Question | Result |
|---|---|---|
| 1 | HEAD works on all five nodes without a key | PASS |
| 2 | Ranged GET returns exact bytes | PASS (461-byte object); 1 MiB block check is in item 3's script |
| 3 | Bytes still readable after a release | NOT TESTED (needs my key). The docs and the client library both say yes |
| 4 | Release is per node | NOT TESTED (needs my key). The docs and the library code say yes |
| 5 | repairReplicas restores a copy, and what it returns | NOT TESTED (needs my key). Return shape read from the library source |
| 6 | /v1/info contents; package expiry from the payment contract | PASS, both keyless |
| 7 | serversOf returns a circuit's nodes from the discovery file | PASS |
| 8 | Circuit messages work as alerts within the limits | NOT TESTED (needs my key, backup file and recovery code) |
| 9 | Exact contract addresses | PASS, all four have code on chain |
| 10 | Latch verdict circuit and step() | PASS in simulation; my simulator matches on-chain step() 16 of 16 times. Not taped out |

## 1. HEAD /v1/objects/{sha256} without a key: PASS

- Request: `HEAD https://relayN.taperelay.com/v1/objects/{sha256}` for N = 1 to 5, no headers.
- Present object: `c6d5257342c998359ac01835c116a4ea1d1203faaa194c4e08e41a41ef9f1feb` (an envelope from a share link on the TapeRelay home page, circuit `1.2.0`).
- Absent object: a fresh random 64-hex hash each run.
- Expected location: `serversOf("1.2.0")` says relay1, relay2 and relay5.

| Node | Present | Absent |
|---|---|---|
| relay1 | 200 | 404 |
| relay2 | 200 | 404 |
| relay3 | 404 (not one of its nodes) | 404 |
| relay4 | 404 (not one of its nodes) | 404 |
| relay5 | 200 | 404 |

- Present response headers: `content-length: 461`, `content-type: application/octet-stream`, `accept-ranges: bytes`, `etag: "<sha256>"`, `cache-control: public, max-age=31536000, immutable`.
- Absent response headers: `content-type: application/json; charset=utf-8`, `cache-control: no-store`, no length.
- Response time: about 0.6 to 1.0 s per request from my machine.
- The guide also says a node may return 451 when it takes a file down for legal reasons. I did not see one.
- Script: `src/01-head.ts`, result: `results/01-head.json`.

## 2. Ranged GET returns exact bytes: PASS

- Request: one full `GET /v1/objects/{sha256}`, then `Range: bytes=0-0`, `0-99`, `230-460`, `397-460`, and a range past the end.
- The full body hashes to the object's name on relay1, relay2 and relay5.
- Every range returned `206` with the right `content-range` (for example `bytes 0-99/461`) and exactly the bytes of that slice of the full object.
- A range past the end returned `416`.
- relay3 and relay4 returned 404 for the full read, because the object is not stored there. That is not a range failure.
- Limit of this test: the object is only 461 bytes. Item 3's script repeats the check on a real 1 MiB block.
- Script: `src/02-range.ts`, result: `results/02-range.json`.

What this means: a node can't fake a range unless I already know the right bytes. Objects are named by the SHA-256 of all their bytes, so the strongest keyless check is to read a whole object (at most 1 MiB) and compare its hash to its name. Range sampling only saves bandwidth if I store hashes of the ranges from an earlier full read.

## 3. Bytes still readable after a release: NOT TESTED

- Why: release needs a developer key with "delete files". I don't hold keys, so I wrote the test for me to run: `src/03-05-release-repair.ts`.
- What the sources say:
  - Guide section 7: "Releasing removes only the records under your circuit... Until the bytes are deleted, anyone who knows the hash can still read them." A file deleted with a developer key stays in the recycle bin for 7 days. Bytes no other circuit references are kept up to 30 more days, about 37 days in total.
  - The comment on `checkReplicas` in `@tapestore/client/src/replicas.mjs` says HEAD only shows that the node has the content, not that it is recorded under this account. HEAD also answers "present" if another circuit stored the same bytes.
- Expected result: bytes stay readable after release, so HEAD can't show coverage. Coverage has to come from the signed object list (`checkReplicas`, which pages `GET /v1/objects`). The script records the real answer.

## 4. Release is per node: NOT TESTED

- Why: same as item 3.
- What the sources say: guide section 7 says release "is done once on each node". `createStoreClient().release(server, auth, objects)` sends `POST /v1/objects/release` to one server, at most 1,000 objects per call. `store.remove` loops over the servers one at a time.
- Expected result: yes. The script releases on one node only (`--target` picks which), then checks that only that node shows the objects as missing.
- Open point the script will settle: the key's server list may name the same machine twice (`:4246` and `:443`). The script records whether a release on one port shows on the other.

## 5. repairReplicas: NOT TESTED

- Why: needs a key with "store and read files".
- What the library source says (`replicas.mjs`):
  - It takes the report from `checkReplicas`. For each node it first tries `claim`, which re-records bytes the node still holds without uploading them. Anything it can't claim, it reads from a node that has it and uploads.
  - It returns `{ [server]: { repaired, claimed, failed: [hashes], code? } }`.
  - It returns no transaction and no on-chain record. There is nothing to link to on a block explorer, only the node responses.
- Note: right after a release the bytes are still on the node, so the script will most likely show repair by claim (`claimed` > 0), not by upload. The upload path only runs once the node has deleted the bytes (after about 37 days), which I can't reach before the deadline.

## 6. GET /v1/info and package expiry: PASS

`GET https://relayN.taperelay.com/v1/info` answers on all five nodes without a key. The settings are identical except for the operator id:

- `quota.storageBytes: 5368709120` (5 GiB, free amount only)
- `retention: { afterLastReferenceDays: 30, afterNotOkDays: 90, afterOverQuotaDays: 90, inboxDays: 30, uploadDays: 30 }`
- `pricing.payments: [{ chain: "eip155:196", contract: "0x0b02e11b0d4aa2ba7f497422d3aca59e6e2463c6", operator: <id> }]`
  - Operator ids: relay1 = 1, relay2 = 6, relay3 = 7, relay4 = 8, relay5 = 9
- `features: scopes, gateway-stats, server-messages, dev-keys, recycle-bin, push, self-id, self-keys, self-ephemeral`
- `servers`: `relayN.taperelay.com:4246` and `:443`; `operator.contact: https://x.com/TapeOutWorld`; `mirrors: https://www.taperelay.com/mirror/relayN.taperelay.com`

Payment contract `0x0B02e11b0d4aa2BA7F497422D3AcA59e6e2463c6`, plain `eth_call`, no key:

- `packageIdsOf(operatorId, 0, 100)` and `getPackage(id)` list each node's packages.
  - The active ones are #17 to #21: 5 GiB, 90 days, 500000 = 0.005 BEM (BEM has 8 decimals). This matches the guide.
  - Older packages are still listed with `active = false`.
- `quotaOf(operatorId, "1.2.0.tape")` returns the paid bytes and the earliest expiry.
  - Example: relay1 returns 2147483648 bytes, expiring 1802248867 (2027-02-10 08:41 UTC). The other four return 0, 0.
- `holdingsOf(operatorId, circuit)` returns each package with its own expiry.

So package expiry dates are public. Usage (`GET /v1/usage/{circuit}`) still needs a signature with the "objects" scope.

- Script: `src/06-info.ts`, result: `results/06-info.json`.

## 7. serversOf reads a circuit's nodes from its discovery file: PASS

- `serversOf(createKernel(), "1.2.0")` (from `@taperelay/client`) returns: `relay1.taperelay.com:4246, relay1.taperelay.com:443, relay2.taperelay.com:4246, relay2.taperelay.com:443, relay5.taperelay.com:4246, relay5.taperelay.com:443`. That is the same list `readDiscovery` gives.
- An unknown circuit (`999999.2.0`) fails with code `no-servers` and a plain message. It does not hang.
- Name clash to keep in mind: the Directory contract also has `serversOf(uint64 operatorId)`. It returns an operator's own server list, not a circuit's. Both work. The scorecard can use the contract one.
- Script: `src/07-serversof.ts`, result: `results/07-serversof.json`.

## 8. Circuit messages as alerts: NOT TESTED

- Why: sending needs a developer key with "send messages" and "receive messages", and the circuit must have an encryption key set. The backup file and recovery code are needed to open replies.
- What the guide says:
  - Messages are free.
  - At most 4,096 characters once encrypted, which is about 2,800 bytes of text.
  - "Anti-flood rate limits", with no number given.
  - Retried for up to 72 hours. Read messages stay up to 30 days.
  - `deliveryStatus` is public.
- The script `src/08-messages.ts` sends to my own circuit:
  - one message at each of 100, 1000, 2700, 2800, 2900 and 3200 bytes, to find the real limit;
  - a burst of 10 messages, 1 per second, to see if rate limits answer;
  - then it checks delivery status, opens the inbox and marks the messages read.
- Related finding for the spec: nodes send "node notices" (downtime, shutdown, announcements) only to circuits with an encryption key, read with `pullServerMessages`. Gris could pass these on as alerts too.

## 9. Contract addresses (TapeRelay home page, "Contracts and docs"): PASS

| Contract | X Layer address | On chain |
|---|---|---|
| BEM | `0x60e62Efa9405d6873C5deaBD4E6CC91c25363952` | 13,138 bytes of code; symbol BEM, 8 decimals |
| Payments | `0x0B02e11b0d4aa2BA7F497422D3AcA59e6e2463c6` | 24,520 bytes; same address each node names in /v1/info |
| Registry | `0x7F344D6e34803eFC9e78189528E1438de68c9b3E` | 122 bytes (a proxy, so it can be upgraded) |
| Directory | `0x45e1A892eC4b9DB3F0206E4B8c1F09F7a8F67A5b` | 4,514 bytes |

BNB Chain addresses on the same page (contracts deployed, no nodes yet): BEM `0x5ce033B2bFCa3Af30b3e8C8457DeaF776A8b695a`, Payments `0x0AAF8a22E07FaeC048a6411222B2b653E75977E3`, Registry `0xa09E909b6a30fbdBf7F4c0b8479e887Ab7c5542a`, Directory `0x78246B248556d8634fBD3fCecdbEA2b15619479e`. I did not check those on chain.

The Registry is more than a list. For each of the five operator ids, `inGoodStanding = true`, `getStake` status `active`, and stake `1` (one base unit, so a token amount). There is no open forced cutoff.

The client library describes stake statuses `none, active, exiting, completed, defaulted`, time-limited freezes, and a "forced cutoff" that carries an evidence hash. So the protocol does have an on-chain penalty path. During the test it holds almost nothing.

- Script: `src/09-contracts.ts`, result: `results/09-contracts.json`.

## 10. Latch-based verdict circuit and step(): PASS in research, not taped out

The circuit, built and simulated by `src/10-verdict-circuit.ts`, has three parts.

Inputs, one round of checks for one node:
- 0: reachable
- 1: recorded
- 2: size match
- 3: hash match
- 4: latency in band

State: a 2-bit count of failed rounds in a row, kept in two LATCHes. It stops at 3.

Rule:
- All five checks pass: the count goes to 0.
- Any check fails: the count goes up by 1, up to 3.

Outputs, one-hot:
- healthy (count 0)
- degraded (count 1 or 2)
- down (count 3)

So one failed round reads degraded, three in a row read down, and one good round resets to healthy.

Results:
- Size: 25 NAND + 2 LATCH, 183 bytes.
  - Netlist: `0x010000130100001800000002000003000000090000090000000a0000040000000b00000b000000...`. The full hex is in `results/10-verdict-circuit.json`.
- The full truth table, 32 inputs x 4 states = 128 rows, matches the rule and is one-hot in every row: `results/10-verdict-truth-table.json`.
- Scenario check: pass, fail, fail, fail, pass reads healthy, degraded, degraded, down, healthy.
- Proof that I read `step()` correctly: I fetched the netlist of a real 2-latch circuit on X Layer (Cerebr processor `0xB04EB79D1A5EECaabAAfF7B77d7c27578EE693FF`, circuit #14).
  - I simulated it locally, and called `step(14, state, inputs)` on chain for all 16 combinations of state and input.
  - All 16 matched: new state and outputs, with bits packed LSB first.

Live fees read on 2026-11-22 (`results/10-fees.json`), all in wei:

| Fee | Live value | Earlier reading |
|---|---|---|
| Factory `deployFee()` | 10000000 (0.00000000001 OKB) | 0.0066 OKB in October notes |
| Mint protocol fee | 1000000 | |
| `TAPEOUT_FEE()` on the Cerebr processor | 1300000000000000 (0.0013 OKB) | |

Fees change, so I read them live before signing.

Call plan for me to run later. Every transaction is signed by me in my own wallet, nothing is automatic:

1. Choose the processor. Either use my own new one, `createCPU(name, symbol, story, supply, mintPrice)` on factory `0x1f09daefa827f02cbb40967cc91b259763760761`, paying `deployFee()` read live (any excess is kept), or use an existing processor with a low mint price.
2. Mint 25 NAND and 2 LATCH on that processor's transistors contract: `mint(0, 25)` and `mint(1, 2)`. Each call pays `amount x mintPrice + protocolFee` exactly, because any excess is stranded.
3. Dry run, free: `eth_call` of `tapeout(netlist, 5, 3)` from my own address with `value = TAPEOUT_FEE()`. If it returns a circuit id, the real transaction will work. If it reverts, the message names the rule that failed.
4. Send `tapeout(netlist, 5, 3)` with `value = TAPEOUT_FEE()` exactly. Overpaying or underpaying both revert.
5. Check with `step(id, state, inputs)` against every row of the truth table. For example, `step(id, 0x00, 0x1f)` should return new state `0x00` and outputs `0x01` (healthy), and `step(id, 0x02, 0x1e)` should return `0x03` and `0x04` (down).

## What the findings change in the spec

1. Coverage can't be keyless. HEAD shows only that a node holds some bytes with that hash, from any circuit. Listing which objects are recorded under a circuit needs a signature with the "objects" scope. A keyless watcher also can't find out which files a circuit has, and for encrypted files it can't list the blocks without the file key (`fileObjects` on an envelope needs the key pair).
   - Change: the owner signs in the browser to list objects. The coverage map works from that list. The watcher only gets the public object hashes the owner chooses to register with Gris.
   - The keyless part covers availability only: reachable, size, full-object hash.
2. Coverage is per object, not per file. A file is a manifest or envelope plus 1 MiB blocks and index objects. The map should roll objects up into files.
3. "Sampled byte range whose hash matches" needs known bytes. Change it to "full-object hash check on a rotating sample", since objects are at most 1 MiB. Keep ranged reads for a cheaper repeat check after one full read.
4. Package expiry countdowns can be keyless (`quotaOf`, `holdingsOf`). Usage against quota still needs the owner's signature. That matches the spec.
5. The spec row "No stated payment conditions or slashing for operators" is partly wrong.
   - The home page states a 95% / 5% split, escrow released to operators daily, and refunds on shutdown.
   - The Registry has stakes, exit, default, freezes and a forced cutoff with an evidence hash.
   - Better wording: "stakes are nominal during the test, and there is no published availability standard or public record of how nodes perform".
6. Repair returns node responses only, with no transaction. Change the definition of complete from "repair ... shown with a link" to "repair result shown with the node responses that prove it".
7. Two more cell states for the map: 451 (taken down for legal reasons) and "recorded but bytes unreadable".
8. Use port 443 for node checks. Port 4246 was not reachable from my cloud machine.
9. Competition risk: the official template A backend "repairs on a timer", and `store.check` and `store.repair` exist in the library. The independent watcher, the alerts and the public scorecard are what Gris adds.
10. Read fees live: the factory deploy fee is far lower than the October figure.

## How I run the remaining tests

Local (WSL Ubuntu), from the repository root:

```bash
cd spikes
npm ci --ignore-scripts
npm run keyless                 # items 1, 2, 6, 7, 9, 10 (no key)
cp .env.example .env            # then paste TAPERELAY_KEY=trk1_... into .env (git-ignored)
npm run 03 -- --cleanup         # items 3, 4, 5 and the 1 MiB range check
npm run 08                      # item 8; needs TAPERELAY_RECOVERY in .env and the .trkb backup file in spikes/
```

Local (Windows PowerShell), from the repository root:

```powershell
cd spikes
npm ci --ignore-scripts
npm run keyless
Copy-Item .env.example .env     # then paste TAPERELAY_KEY=trk1_... into .env
npm run 03 -- --cleanup
npm run 08
```

Before items 3 to 5 (my steps, in the TapeRelay console with my wallet):
- Have an X Layer circuit with nodes written on chain (one-click setup, about 0.08 OKB plus gas).
- Create an API Key with "store and read files" and "delete files".

Before item 8:
- Add "send messages" and "receive messages" to the key.
- Set the circuit's encryption key on the Keys page (gas only).
- Download the `.trkb` backup into `spikes/`.
- Put the recovery code in `.env` as `TAPERELAY_RECOVERY`.

Keyed runs save their results to `results/local/`, which git ignores, and never print the key.
