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
| 2 | Ranged GET returns exact bytes | PASS (461-byte object). The 1 MiB block check in item 3's script picked a 96-byte object on Nov 25 (a spike bug, now fixed); not rerun |
| 3 | Bytes still readable after a release | YES, verified on mainnet Nov 25: bytes are still served after release, so coverage must track records, not HEAD |
| 4 | Release is per node | PASS on mainnet Nov 25: 5 of 5 objects missing on relay1 only, relay2 and relay5 intact |
| 5 | repairReplicas restores a copy, and what it returns | PASS on mainnet Nov 25: repaired 5, claimed 5, failed none |
| 6 | /v1/info contents; package expiry from the payment contract | PASS, both keyless |
| 7 | serversOf returns a circuit's nodes from the discovery file | PASS |
| 8 | Circuit messages work as alerts within the limits | PASS on mainnet Nov 25: up to about 2,800 bytes accepted, 2,900 refused; a burst of 10 at 1 a second accepted; 14 of 14 delivered and opened |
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

## 3. Bytes still readable after a release: YES (mainnet, Nov 25)

- Why: release needs a developer key with "delete files". I don't hold keys, so I wrote the test for me to run: `src/03-05-release-repair.ts`.
- What the sources say:
  - Guide section 7: "Releasing removes only the records under your circuit... Until the bytes are deleted, anyone who knows the hash can still read them." A file deleted with a developer key stays in the recycle bin for 7 days. Bytes no other circuit references are kept up to 30 more days, about 37 days in total.
  - The comment on `checkReplicas` in `@tapestore/client/src/replicas.mjs` says HEAD only shows that the node has the content, not that it is recorded under this account. HEAD also answers "present" if another circuit stored the same bytes.
- Expected result: bytes stay readable after release, so HEAD can't show coverage. Coverage has to come from the signed object list (`checkReplicas`, which pages `GET /v1/objects`). The script records the real answer.

## 4. Release is per node: PASS (mainnet, Nov 25)

- Why: same as item 3.
- What the sources say: guide section 7 says release "is done once on each node". `createStoreClient().release(server, auth, objects)` sends `POST /v1/objects/release` to one server, at most 1,000 objects per call. `store.remove` loops over the servers one at a time.
- Expected result: yes. The script releases on one node only (`--target` picks which), then checks that only that node shows the objects as missing.
- Open point the script will settle: the key's server list may name the same machine twice (`:4246` and `:443`). The script records whether a release on one port shows on the other.

## 5. repairReplicas: PASS (mainnet, Nov 25)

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

## 8. Circuit messages as alerts: PASS (mainnet, Nov 25)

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

**Correction (Phase 3, 2026-11-23):** the factory and the newer processors now charge in BEM, not OKB. `deployFee()` (1e7 units) is 0.1 BEM, pulled by `createCPU`, which is no longer payable. Mints on processors made by the current factory cost `protocolFee()` = 0.01 BEM per call, paid by approve then `mint` with no value. The tapeout fee is unchanged: 0.0013 OKB, sent with the call. See the Phase 3 section.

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

## Keyed spikes on mainnet (2026-11-25)

I ran spikes 3 to 8 on mainnet on Nov 25, against Gris's own circuit `1.2.449`, behind the spike guard (`src/guard.ts`):
- each spike started inside minutes 05 to 40 of the hour;
- each touched only its own throwaway file, never a watched object.

Results are in `results/03-05-release-repair.json`, `results/06-info.json`, `results/07-serversof.json` and `results/08-messages.json`.

How I label each claim:
- "verified": the result file shows it;
- "not verified": the run did not show it.

**Release, records and repair (`results/03-05-release-repair.json`), verified:**
- Baseline: after upload, every object of the test file was recorded on relay1, relay2 and relay5.
- **Readable after release: yes.** After releasing on relay1, HEAD and a ranged GET still served the bytes there. HEAD cannot show coverage, so Gris tracks records (the owner's signed listing), as designed.
- **Release is per node.** After `release` on relay1:
  - relay1 listed 5 of 5 objects as missing;
  - relay2 and relay5 still had all 5 recorded;
  - the released objects showed in relay1's recycle bin, each with the releasing session key's address.
- **Repair works by claim.** `repairReplicas` returned `repaired 5, claimed 5, failed []` for relay1, and the next listing found nothing missing. No bytes were uploaded: the node still held them, so a claim re-recorded them. This matches the library source.
- The `--cleanup` removal ran at the end.

**The "2.block" FAIL was a spike bug, not a node fault.** The script took `objects[0]`, which was a 96-byte index or envelope object, and asked for bytes 524288 onward. The node answered 416 (range not satisfiable), which is correct.
- The script now picks the largest object (by HEAD content-length). It reports "could not decide" if no object is over 516 KiB.
- Not rerun yet. Nothing in Gris depends on ranged reads of large blocks: the engine hashes whole objects on a rotating sample.

**Circuit messages (`results/08-messages.json`), verified:**

| Body text | Result |
|---|---|
| 100, 1,000, 2,700, 2,800 bytes | accepted |
| 2,900 and 3,200 bytes | refused, `too-large`. The library's message: over 4,096 characters once sealed, about 2,870 bytes of text |

- A burst of 10 at 1 per second was all accepted, with no rate limit hit.
- Delivery status was `delivered` for all 14, and all 14 were opened from the inbox with the circuit's key.
- What this changed in the code:
  - every alert and subscription body is capped at 2,000 bytes before sealing (`MAX_BODY_BYTES` in `src/signed/messages.ts`): alerts are trimmed, and subscriptions are split into numbered parts;
  - the watcher uses a subscription only once every part has arrived. Before this, a subscription for a file of more than about 25 blocks would have been refused as too large.

**Inbox retention differs by node (`results/06-info.json`), verified:**
- relay1 reports `inboxDays: 3`. relay2 to relay5 report 30.
- An alert waiting unread on relay1 is gone after 3 days.
- What this changed:
  - the Nodes page marks relay1 "inbox 3 d" and says so in plain words;
  - the watcher submits alerts through the nodes that keep messages longest first (`preferLongInbox`);
  - Gris's discovery file lists relay2 and relay5 before relay1.

**Not verified:**
- Whether a message is delivered to every node in the recipient's discovery file or only one. This decides whether listing relay1 last really keeps alerts off it. Delivery lands on the recipient's nodes, which Gris does not choose for other people's apps.
- Whether a key listing both `:4246` and `:443` sees one release on both. The spike's key listed only `:443`.
- Repair by upload, after a node has deleted the bytes (about 37 days after release). It cannot be reached before the deadline.

**The live scorecard stayed healthy through every spike**, verified on chain and on the Nodes page: 5 batches, all relays verdict 0 (healthy).

**After the spikes:**
- `SIGNED_FEATURES` is switched on (`src/signed/flag.ts`).
- The encryption key the console set on Gris's circuit for spike 8 is replaced in Block 4 of `docs/pc-day.md` by the droplet's key.
- The spike developer key is revoked.

## Block 4.9 on mainnet (2026-11-26): why the first subscription was not used

- **What happened.** At 12:20 UTC on Nov 26 I subscribed Gris's own circuit (1.2.449) to a test file from the dashboard. The 13:00 epoch showed "0 subscribed owner(s)". `--show-subscriptions` listed 15 items, all "not-mine": the 14 spike 8 messages and my subscription.
- **What "not-mine" means.** In `verifyNotice` (`@taperelay/client/src/inbox.mjs`), it means the notice's `to` is not the circuit the reader says it is. It is not about keys: it is checked before any key is tried.
- **The bug was mine.**
  - The watcher used `GRIS_CIRCUIT=1.2.449` from the env file as-is.
  - Every notice is addressed to the full name `1.2.449.tape`.
  - So every message failed that comparison. That is also why the spike 8 messages said "not-mine" rather than "sealed to an old key".
- **Fixed:**
  - the watcher normalises the name;
  - the reader normalises it again;
  - a regression test covers the short form.
- **The key was not the problem.**
  - The page reads Gris's key directly from the discovery file on chain: an `eth_call` to the SiteRegistry through the configured RPCs, with no gateway, cache or service worker in between.
  - The file holds exactly one key entry.
  - Both RPCs return `x25519:-IaemHmPeQHQN5EfLG0mqu4b1HORrPmOgaWl7LNTYHs`, the droplet's key from tx `0x53b7081f…cb32` (verified on Nov 26).
  - The page now reads the key through every RPC, refuses if they disagree, and shows the key before the wallet opens.
- **What is still open.** The 12:20 subscription can only be read by the fixed watcher. If it opens with the current key, it will be accepted as is; if not, the reason will now say "sealed to an old key, resubscribe".
- **Why a sealed body cannot name its key.** Each key slot holds only a one-time public key and ciphertext, so a body that does not open shows nothing about the key it was sealed to.

## Phase 1b (2026-11-23): three read-only checks

- No key, no wallet, no transaction. Everything below is an `eth_call`, a log read or a public HTTP request.
- Scripts are in `1b/`. Results are in `results/1b-*.json`.
- How I label each claim:
  - "verified": I read it on chain or at the source.
  - "simulated": an `eth_call` from that address. Nothing was sent.
  - "inferred": my reading of the evidence, not proven.

| # | Question | Result |
|---|---|---|
| 1 | Forced cutoff: who can propose, execute, cancel; what the evidence must commit to; proxy, admin, owner; verified source | Only the arbiter, a 3-of-5 Safe. The evidence hash is not checked at all. UUPS proxy. Source not verified on Sourcify. No cutoff has ever been proposed |
| 2 | Keyless path from a public share link to every object hash, then HEAD on its nodes | YES for the whitepaper link: 3 objects, each on all 3 of the circuit's nodes |
| 3 | Can containers and sites be listed on chain for a census? | YES for circuits, containers, sites and TapeRelay circuits (25 found). NO public file lists exist on chain, so the public file census finds 0 files |

### 1. Forced cutoff on the TapeRelay registry

Script: `1b/01-cutoff.ts`, result: `results/1b-01-cutoff.json`.

**Proxy (verified)**
- `0x7F344D6e34803eFC9e78189528E1438de68c9b3E` is 122 bytes of code that delegate every call to the address in the EIP-1967 implementation slot.
- Implementation: `0xc701c50fe06cda6f4acdd76c40393ece49497436` (23,831 bytes).
- The EIP-1967 admin slot and beacon slot are both empty. The implementation has `upgradeToAndCall(address,bytes)` and `proxiableUUID()`. So it is a UUPS proxy: upgrades go through the implementation, gated by its `upgradeAdmin()` role.
- There is no `owner()` function (the call reverts). The roles are:
  - `upgradeAdmin()` = `0xb3d85b42a045c1a88d800cad0f55d2566a4d3138`
  - `arbiter()` = `currentArbiter()` = the same address
  - `pendingArbiter()` = none
- The proxy was deployed in block 75,530,471 (2026-11-10 08:31 UTC) by `0x571d447f4f24688ec35ccf07f1d6993655f6af15`.

**Who the arbiter is (verified)**
- `0xb3d8…3138` is a Safe 1.4.1 multisig: `getThreshold()` = 3, `nonce()` = 6, singleton `0x29fcb43b46531bca003ddc8fcb67ffe91900c762`.
- Its 5 owners (`getOwners()`):
  - `0x571d447f4f24688ec35ccf07f1d6993655f6af15`
  - `0x1183a1a0f98dd2ef8f66895c6811bbf43032843e`
  - `0x10234c956afb92e72981395bd2d7bfb93be83efa`
  - `0x9e511687c9cb754c9879e94409c8c68e33968789`
  - `0x847fd73f075130b5913b72d846fdb8b947091bc5`
- The same Safe is `owner()` of the TapeOut processor factory `0x1f09…0761`.
- The first owner, `0x571d…af15`, has several other roles:
  - it deployed the registry;
  - it is the factory's protocol wallet;
  - it holds circuit `1.2.0`;
  - it is the `stakedBy` address of operator 1.
- So one team controls the factory upgrades, the registry upgrades, every cutoff and one of the official node stakes.

**Functions (verified by exact keccak match)**
- The implementation's dispatcher has 74 selectors. 53 of them match a signature I hashed myself. I used the public openchain signature database only for suggestions; every name I report I checked by computing keccak256.
- Cutoff functions:
  - `proposeCutoff(uint64,bytes32)` (0xb4ff183c)
  - `executeCutoff(uint64)` (0x458be6c1)
  - `cancelCutoff(uint64)` (0x8c83fa78)
  - `getCutoff(uint64)` (0xab446c07)
- Other functions found: `stake(uint64,uint256,uint256)`, `declareExit(uint64)`, `completeExit(uint64)`, `isFrozen(uint64)`, a slash flow (`getSlash`, `executeSlash`, `cancelSlash`, `expireSlash`), and payout pools with Merkle claims (`getPool`, `claim(uint256,address,uint256,bytes32[])`, `claimedBy`).

**Who can call what (simulated)**

| Caller | `proposeCutoff(1, random hash)` | `proposeCutoff(1, 0x00…00)` | `proposeCutoff(999, …)` | `executeCutoff(1)` | `cancelCutoff(1)` |
|---|---|---|---|---|---|
| random new address | NotArbiter() | NotArbiter() | NotArbiter() | NotArbiter() | NotArbiter() |
| operator 1's staker `0x571d…` | NotArbiter() | NotArbiter() | NotArbiter() | NotArbiter() | NotArbiter() |
| arbiter Safe `0xb3d8…` | succeeds | succeeds | NoStake() | 0xa3fada56 | 0xa3fada56 |

The error names `NotArbiter()` (0xccb665a6) and `NoStake()` (0xcacf989a) are exact keccak matches. I could not name 0xa3fada56.

What this means:
- Propose: only the arbiter. Verified by simulation. Other callers, including a node's own staker, are refused before any other check.
- Execute and cancel: refused for everyone except the arbiter today. For the arbiter, they fail with 0xa3fada56, most likely "no open cutoff" (inferred). The auth check runs first even when nothing is open, so I infer these are arbiter-only too. I could not prove that a non-arbiter is still refused once a cutoff is open. That needs a propose followed by an execute in one simulation, and the X Layer RPC refuses `eth_simulateV1` ("rpc method is not whitelisted"). A local fork (anvil) would settle it in Phase 2 without spending.
- Evidence: the contract takes any `bytes32`, including all zeros (simulated). Nothing on chain says what it must commit to. In the client library it is only called "evidence hash". So the evidence is whatever the arbiter chooses (inferred). That is exactly the gap an independent public performance record could fill.
- Timing: the contract has `MIN_DELAY()` = 1 day and `MAX_DELAY()` = 30 days. I could not read the delay used for a cutoff (inferred: somewhere in that range).
- Other live parameters (verified):

| Parameter | Value |
|---|---|
| `minStake()` | 1 |
| `grace()` | 7 days |
| `slashWindow()` | 30 days |
| `reviewPeriod()` | 30 days |
| `rootDelay()` | 7 days |
| `maxFreeze()` | 30 days |
| `EXIT_NOTICE()` | 90 days |
| `MIN_NOTICE()` | 7 days |
| `MIN_REVIEW()` | 7 days |
| `MAX_REVIEW()` | 180 days |
| `MAX_FREEZE()` | 90 days |
| `slashCount()`, `releaseCount()`, `poolCount()` | 0 each |

**Events (verified)**
- I read every log of the registry from block 75,530,471 to the head (11,096 windows of 100 blocks, 0 failed requests). There are 16 logs, none of them a cutoff:
  - at deployment: `Upgraded`, `ArbiterChanged(address,address)` and `UpgradeAdminChanged(address,address)`;
  - 9 `Staked(uint64,address,uint256,uint256)`;
  - 4 events from `declareExit(uint64)` calls by `0x571d…`, for operator ids 2, 3, 4 and 5.
- Operator ids 2 to 5 are not in today's `/v1/info`. The live nodes use ids 1, 6, 7, 8 and 9. `getStake` shows ids 2 to 5 as `exiting`, with `exitAt` on 2027-02-14 (the 90-day `EXIT_NOTICE()`), and ids 1, 6, 7, 8 and 9 as `active`, each with a stake of 1 (verified). So early test operators are being retired by exit, not by cutoff (inferred).
- `slashCount()` = 0 agrees: no cutoff or slash has happened.

**Is the source verified?**
- Sourcify (`https://sourcify.dev/server/v2/contract/196/<address>`) has no match for the proxy or the implementation. Verified.
- web3.okx.com's explorer shows a bot check to automated browsers, so I stopped there. OKLink's address page loaded but returned no contract data.
- So on the X Layer explorers the status is unknown. I need to open https://www.oklink.com/x-layer/address/0x7f344d6e34803efc9e78189528e1438de68c9b3e by hand and look for a "Contract" tab with source code.
- I found no published Solidity for `TapeRelayStake` on GitHub or in the examples package.

### 2. Keyless public file lists

Script: `1b/02-public-files.ts`, result: `results/1b-02-public-files.json`.

**Share link to every object (verified)**
- The English whitepaper link on the home page is `https://www.taperelay.com/f/1.2.0.tape/e578…84f4#k=…`. It is an encrypted file whose file key is in the link after `#k=`.
- `parseShareLink` gives the circuit, the envelope hash and the key.
- `serversOf("1.2.0.tape")` gives relay1, relay2 and relay5.
- `readEncryptedFileWithKey` opens and verifies the whole file: 431,246 bytes, `XIP-TapeRelay-EN.pdf`, `application/pdf`.
- I wrapped the client's `fetch` and recorded every object it requested: 3 objects (the envelope first, then the file's other objects).
- HEAD on all five nodes: each of the 3 objects returns 200 on relay1, relay2 and relay5 (its own nodes) and 404 on relay3 and relay4. That is 3 healthy copies of every object.

So anyone who holds a share link has keyless coverage of that file, down to every object.

**Public files, no key at all (by code, not by a live file)**
- For a public file from `store.upload`, `fileObjects(client, servers, "manifest", hash)` lists every object from the manifest hash alone. The guide says public files can be read by anyone.
- The script supports `--manifest <sha256> --circuit <name>` for this case. I could not run it, because I found no public manifest hash anywhere public (item 3).

**The §7.1 claim (verified, and it changes the premise)**
- The header comment in `siteregistry.mjs` says public file manifests can be written to the container's on-chain site.
- No function in `@taperelay/client` or `@tapestore/client` 0.1.0-test.132 does that on its own. `writeSiteFile` is called only for the discovery file and for whole-site publishing.
- Circuit `1.2.0`'s site holds only `.well-known/taperelay.json`. None of the 25 TapeRelay circuits found in item 3 has a manifest or file list on its site.
- Conclusion: apps don't publish file lists on chain today. Keyless coverage needs a share link or a manifest hash given to Gris.

**Cost note:** listing an encrypted file's objects this way downloads the whole file once (431 KB here). For large files, the list should be cached after the first read, and later checks use HEAD only.

### 3. Census: what can be enumerated on chain

Script: `1b/03-census.ts`, result: `results/1b-03-census.json`. All reads are batched through Multicall3.

| Step | Call | Count (verified) |
|---|---|---|
| Processors | factory `cpuCount()`, `cpus(i)` | 442 |
| Circuits | each processor's `nextId()` | 12,141 |
| Containers | opener `accountOf(circuits, id)`, `isOpened` | 12,141 addresses, 160 opened |
| Sites | SiteRegistry `pathCount(container)`, `pathsRange` | 110 containers with a site, 1,695 paths |
| TapeRelay circuits | site holds `.well-known/taperelay.json` | 25 |

- The 25 circuits: `1.2.0, 105.2.0, 1.2.2, 1.2.168, 1.2.179, 1.2.245, 152.2.265, 1388.2.265, 1389.2.265, 1390.2.265, 1392.2.265 to 1400.2.265, 43.2.287, 303.2.323, 1.2.333, 1.2.420, 2.2.420, 1.2.429`.
- How many of them list each node in their discovery file (`parseDiscovery`): relay1 20, relay2 19, relay3 16, relay4 11, relay5 11.

Public files:
- Paths on TapeRelay circuit sites, other than the discovery file: 58. None is typed or named like a TapeRelay manifest or list. They are website files such as `index.html` and `app.js`.
- I read every site file up to 96,000 bytes: 1,534 of 1,695, across all 110 sites. No share link (`/f/<circuit>.tape/<hash>`) appears in any of them.
- The TapeRelay circuit sites contain 18 distinct 64-hex strings. None of them is served by any node (HEAD 404 on all five), so none is a TapeRelay object.
- Result: 0 public files can be found from the chain alone, so I can't count files with fewer than 2 healthy copies network-wide.
- The only public files I know of are the two whitepapers linked from the home page. Their objects have 3 copies each.

What can be enumerated:
- Circuits, containers, sites, which circuits use TapeRelay, and which nodes each one names. Verified.
- Operators: the Directory contract lists them (Phase 1 item 7).
- Not files. Inferred from the above: those are listed only by the signed `GET /v1/objects`, or by links that live off chain.

### What Phase 1b changes in the spec

1. Coverage has three inputs, not one:
   - a share link (keyless, verified);
   - a public manifest hash (keyless, by code);
   - the owner's signed listing (everything, including encrypted files never shared).
   The spec's "A plus B" stays, with "paste a share link" added as the zero-signature entry point. It also makes the demo easier: the whitepaper link works today.
2. "Find the app" by circuit gives its nodes, not its files. The screen after pasting a circuit should say so plainly and offer the three inputs above.
3. A network-level view is possible without anyone's key. Gris can show all 25 TapeRelay circuits and which nodes each depends on (relay1 is in 20 of 25). It is a real, verified number for the scorecard page. A per-file census is not possible.
4. The cutoff story is stronger than the spec says:
   - one 3-of-5 Safe proposes, executes and cancels cutoffs;
   - the same Safe upgrades the registry and owns the TapeOut factory;
   - the evidence field accepts any 32 bytes, even zeros.
   Suggested wording for the spec row: "Cutoffs are decided by one 3-of-5 multisig and the evidence field is unchecked; there is no public, independent record a cutoff could point to." Gris's on-chain epoch records could be that record. That last part is my pitch, not a fact about TapeRelay.
5. Phase 2 test to add: a local fork (anvil, free) to run propose then execute and see whether execute is arbiter-only, and the real cutoff delay.

## Phase 2 (2026-11-23): forced cutoff on a local fork

- Script: `fork/fork-test.mjs`. Result: `results/2-fork-cutoff.json`.
- Tool: Hardhat 2.29.2, its in-process network forked from `https://rpc.xlayer.tech` at block 76,642,590.
- Free, and nothing reaches the real chain. On the fork, Hardhat lets the test send as the arbiter Safe without its keys.
- I first tried Foundry's anvil, but running a downloaded binary was blocked in my environment. Hardhat comes from npm with a pinned version.
- Hardhat's newest release is 3.22.0. I used the 2.x line (2.29.2, released 2026-11-11) because its forking setup for a chain it does not know (chain 196) is simple and documented.

| Step | Caller | Result |
|---|---|---|
| propose a cutoff on operator 1 | arbiter Safe | succeeds |
| execute while open, before the delay | random address | NotArbiter() |
| execute while open, before the delay | arbiter | TooEarly() (0x085de625, exact keccak match) |
| execute after the delay | random address | NotArbiter() |
| execute after the delay | operator 1's own staker | NotArbiter() |
| execute after the delay | arbiter | succeeds |
| cancel an open cutoff (from a snapshot taken before execute) | random address | NotArbiter() |
| cancel an open cutoff | operator 1's staker | NotArbiter() |
| cancel an open cutoff | arbiter | succeeds |

What this settles:

- **Execute and cancel are arbiter-only, even while a cutoff is open.** Verified on the fork; this was inferred in Phase 1b.
- **The real delay is 3 days**: `getCutoff` returns `executableAt - proposedAt = 259200` seconds.
- **Proposing changes nothing yet.** While a cutoff is open, the operator stays `active` and `inGoodStanding` stays true.
- **Executing pushes the operator out.**
  - Status becomes `exiting`, and `inGoodStanding` becomes false.
  - `exitAt` is set to the moment the cutoff was proposed, so the exit is already due.
  - The stake (1 unit) is not taken.
  - It emits the same event topic as `declareExit` (`0xcd7decf0…`), plus `0x924e7209…`.
- **Cancelling restores everything.** The operator is `active` and `inGoodStanding` again.

Event topics a watcher can follow on mainnet (names unknown):

| Topic | Emitted by |
|---|---|
| `0xcefdf73d…` | propose |
| `0x924e7209…` (with `0xcd7decf0…`) | execute |
| `0xb1f49a15…` | cancel |

The full topics are in the result file.

What it means for Gris:

- A cutoff gives a 3-day public warning on chain before a node is pushed out.
- After that, every circuit on that node depends on its other nodes. The network map shows which ones: today 2 circuits name relay1 alone.
- Alerting on a proposed cutoff is a cheap, keyless feature for the watcher, and fits the spec's "warn well before" promise.


## Phase 3 (2026-11-23): what the build changed

- Scripts and tests live in the main repo (`contracts/`, `src/watcher/`, `src/web/`).
- Nothing was sent to mainnet. Every write went to a local fork.

**TapeOut fees moved to BEM (verified on mainnet, then on a fork).**
- `createCPU` is no longer payable. Sending OKB makes it revert.
- The factory pulls `deployFee()` = 1e7 units of BEM (0.1 BEM) with `transferFrom`. My fork test failed with `ERC20InsufficientAllowance(factory, 0, 10000000)` until I approved it.
- On processors made by the current factory, transistor mints are paid in BEM:
  - `BEM()` returns the BEM token, `mintPrice()` is 0, and `protocolFee()` is 1,000,000 units (0.01 BEM) per mint call;
  - a recent mint on mainnet was `approve(transistors, 1000000)` on BEM, then `mint(1, 3)` with no value (txs `0xf33ba84f…` and `0x23739d33…`).
- `tapeout` still takes `TAPEOUT_FEE()` = 0.0013 OKB, sent with the call.
- So deploying Gris on mainnet costs:
  - 0.1 BEM for the processor;
  - 0.02 BEM for two mint calls (25 NAND, 2 LATCH);
  - 0.0013 OKB for the tapeout;
  - gas: about 3.8 million for processor, circuit and scorecard together, about 0.00008 OKB at 0.02 gwei.
- `contracts/script/TapeOutVerdict.sol` handles both the BEM and the older OKB style.

**The deploy rehearsal works end to end on a local fork** (Foundry 1.10.0 anvil, forked from `rpc.xlayer.tech`). It creates a Gris processor, tapes out the verdict circuit (circuit #1), and deploys the scorecard: `contracts/deployments/196-fork.json`.
- The real taped-out circuit matches the rule on all 128 rows.
- On the fork, Anvil's default test account 0 (`0xf39F…2266`) has contract code on X Layer, so it cannot receive ERC-1155 transistors. The rehearsal uses fresh addresses (`0x6772697300…01` and `…02`) that are impersonated only on the fork.

**Gas for one 5-node epoch** (scorecard `writeEpoch`, which calls the TapeOut circuit's `step()` once per node):

| Measurement | Gas |
|---|---|
| First epoch, as a full transaction (new storage slots) | 731,198 |
| Later epochs, as a full transaction | 640,843 |
| Inside the call, from the fork test | 643,096 and 642,851 |

At the current 0.02 gwei that is about 0.0000128 OKB per epoch, or about 0.0003 OKB per day at one epoch an hour. Most of the gas is the five `step()` calls into the TapeOut circuit, which is the price of having the grade computed on chain by the circuit.

**Cutoff events, read more closely.**
- A proposal's data is `(bytes32 evidence, uint256 proposedAt)`. `executableAt` is not in the event, so the watcher reads it from `getCutoff()`.
- The operator id is the first indexed topic of all three events.

**Browsers can reach everything Gris needs (verified with curl and in Chromium):**
- The five nodes answer `access-control-allow-origin: *`, allow `Range` and expose `ETag` and `Content-Range`.
- Both public X Layer RPCs (`rpc.xlayer.tech`, `xlayerrpc.okx.com`) allow POST from any origin.
- From inside a live DeWEB site on tapekit.org, with its service worker in control, `fetch` to a relay (info, HEAD, ranged GET) and to the RPC all worked. The gateway records off-chain requests but does not block them.
- TapeKit's preview mode (a sandboxed iframe) only allows the chain RPC, so the dashboard needs the gateway, not preview mode.

**The dashboard's small discovery reader** (factory → processor → container → SiteRegistry → `parseDiscovery`) gives exactly the same nodes as the official kernel's `serversOf` for all 25 TapeRelay circuits (`results/3-readers-vs-kernel.json`). It skips the kernel's multi-RPC agreement checks to stay small. The CLI and the watcher still use the kernel.

**Dashboard size on DeWEB:** 150,294 bytes, 9 transactions at 24,000 bytes each (`dist/web-size.txt` after `npm run build:web`).

**DeWEB names:** DomainBinding has no reverse lookup from a site to its name, so I cannot read a bound name for a circuit. The network page uses each app site's `index.html` `<title>` instead (9 of 25 circuits have one) and shows the circuit id as secondary text.
