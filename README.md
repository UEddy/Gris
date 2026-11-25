# Gris

**Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise.**

TapeRelay keeps an app's files on independent nodes, and its deletion rules run on a timer. Gris checks every block of a file on every node, warns the owner while there is still time to act, repairs with one signature, and grades every node on X Layer with a TapeOut circuit anyone can rerun.

I built this alone for the X Layer TapeOut Accelerate hackathon. It covers:
- the checks engine and the `gris` CLI;
- the dashboard;
- the watcher;
- the scorecard contract and the verdict circuit;
- the Gris Action.

## On mainnet

Live dashboard, served from chain on DeWEB: **https://1-2-449.tapekit.org/** (circuit `1.2.449`, container [`0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12`](https://www.oklink.com/x-layer/address/0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12)). No wallet needed to view it.

<!-- gris:mainnet:start -->
| What | Address on X Layer |
|---|---|
| Verdict processor (TapeOut circuits contract) | [`0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb`](https://www.oklink.com/x-layer/address/0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb) |
| Verdict circuit id | 1 |
| Scorecard | [`0xD99BBb647770e78AD7139F005c6900afB5fbdc02`](https://www.oklink.com/x-layer/address/0xD99BBb647770e78AD7139F005c6900afB5fbdc02) |
| Watcher (writes records, holds only gas) | [`0x8781A2B6eD3efBFA325edA07E2505db0c4A22405`](https://www.oklink.com/x-layer/address/0x8781A2B6eD3efBFA325edA07E2505db0c4A22405) |
| Deployer | [`0x44B50416759638987f91aCC8269cbDe3aC579DB8`](https://www.oklink.com/x-layer/address/0x44B50416759638987f91aCC8269cbDe3aC579DB8) |

The dashboard reads this scorecard by default. Anyone can check it, read only: `contracts/script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02`.
<!-- gris:mainnet:end -->

## Quick start (60 seconds)

Needs Node.js 22.12 or newer. No wallet and no key.

Local (WSL Ubuntu):

```bash
git clone https://github.com/UEddy/Gris && cd Gris
npm ci --ignore-scripts
./bin/gris.mjs check "https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs"
```

Local (Windows PowerShell):

```powershell
git clone https://github.com/UEddy/Gris; cd Gris
npm ci --ignore-scripts
node bin/gris.mjs check "https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs"
```

That is the TapeRelay whitepaper. Gris lists its objects from the link alone, checks each one on each of its nodes, fully reads and hashes a rotating sample, and reads the package expiry from the payment contract.

## Commands

| Command | What it does |
|---|---|
| `gris check <share link>` | Every object of the file, on every node the circuit names. Keyless: the file key is in the link. |
| `gris check <manifest hash> --circuit 1.2.0` | The same for a public file. Keyless. |
| `gris check <circuit>` | The circuit's nodes and package expiry. Files are not listed on chain, so it says what it needs to check them. |
| `gris map` | Every circuit on X Layer that uses TapeRelay, and the nodes each depends on, read from chain. |
| `gris verdict r c s h l --state n` | The health rule, run locally exactly as the TapeOut circuit runs it. |

Options for `check`: `--all-nodes` (also look on all five official nodes), `--sample <n>` (objects fully hashed this round), `--epoch <n>`, `--state <file>` (keep failure counts between runs), `--json`.

## What each cell means

| State | Meaning |
|---|---|
| healthy | present, right size, and the sampled bytes hash to the object's name |
| missing | the node answers 404 |
| taken down for legal reasons (451) | the operator took it down |
| node unreachable | no answer, or 429 or 5xx |
| wrong size | the length differs from the known size |
| corrupted | the sampled bytes do not hash to the name |
| listed but unreadable | HEAD says present, but the bytes cannot be read |
| recorded but unreadable | the owner's listing says it is recorded there, but it cannot be read |
| present but not recorded | the bytes are there but not recorded under the circuit, so they will be deleted |

## The three ways to give Gris your files

1. A share link (keyless). The link carries the file key, so Gris can open the index and list every block without downloading the blocks.
2. A public manifest hash (keyless).
3. The owner's signed listing. Only the owner can show which objects are recorded on each node. Gris never holds the key: the listing is signed in the owner's browser or in the owner's own CI. In the code it sits behind one interface (`src/engine/listing.ts`); the signed version is built and switched off (see below).

## Signed features (on since Nov 25)

Four features need a signature. They sit behind one switch, `SIGNED_FEATURES` in `src/signed/flag.ts`. I switched it on after my keyed spikes passed on mainnet on Nov 25 (`spikes/FINDINGS.md`).

| Feature | What it does | Verified on mainnet by |
|---|---|---|
| Owner listing | Asks each node which of a file's blocks are recorded under the app. Read only. | spikes 3 to 5: release is per node, and released bytes stay readable, so only this listing shows a dropped record |
| One-click repair | Claims back blocks a node still holds, copies the rest from a node that has them, then lists again. | spike 5: repaired 5, claimed 5, failed none |
| Subscribe with my signature | The owner signs a sealed circuit message to Gris naming the files to watch: hashes only, never a file key, split into parts of at most 2,000 bytes. | spike 8: messages up to about 2,800 bytes, delivered and opened |
| Alerts as circuit messages | The watcher checks subscribed files every epoch (for alerts only, never for the grade) and sends each alert as a sealed TapeRelay message from Gris's circuit, at most 2,000 bytes. | spike 8, and spike 6 for where it sends: relay1 keeps unread messages 3 days, the others 30 |

How the keys stay safe:
- The owner's key never leaves their wallet. The wallet signs one short session (15 minutes, only the scopes needed), and the session key lives only in the page's memory until the action ends.
- Signed requests go straight from the page to the app's own TapeRelay nodes. Gris has no server.
- Gris's own developer key (send and receive messages only) is used only by the watcher, from its root-only env file.

The listing, repair and message logic is the official TapeRelay and TapeStore code, unchanged. The tests (`test/signed.test.ts`) run it against an in-memory mock of the nodes. The Gris Action uses the same signed listing in the owner's own CI.

## The parts

| Part | Where | What it does |
|---|---|---|
| Dashboard | `src/web`, `web/` | Network map with "what if a node goes down", the share-link checker, coverage map, countdowns, node scorecards, alerts. Runs every check in the browser; signed actions use the owner's wallet. 223 KB, 12 on-chain transactions on DeWEB. |
| Watcher | `src/watcher`, `deploy/` | Every epoch: keyless checks, the verdict, one batch to the scorecard. Watches the registry for forced cutoffs. Telegram alerts to me: a failed or missed epoch, a relay degraded or down, gas below 0.002 OKB, and a daily 09:00 Lagos summary (tested on a fork with `npm run fork:selfalerts`). Dry run by default; systemd unit for my droplet. |
| Dead-watcher check | `.github/workflows/deadman.yml`, `scripts/deadman.mjs` | Hourly on GitHub's free tier, outside the droplet: reads the scorecard without a key and alerts my Telegram if no epoch was written for 2 hours. Off until the scorecard address is set. Tested on a fork with `npm run fork:deadman`. |
| Scorecard | `contracts/` | One record per node per epoch. The grade is computed on chain by the taped-out verdict circuit. |
| Gris Action | `action/` | Record checks in the owner's own CI, with the owner's key in the owner's secrets. |

Four compressed screenshots are in `docs/` (292 KB in total):

![Home](docs/home-desktop-dark.png)
![Alerts](docs/alerts-desktop-dark.png)
![Node scorecards](docs/nodes-desktop-light.png)
![Network on a phone](docs/network-phone-dark.png)

The full set, desktop and phone, dark and light, comes from `node scripts/screens.cjs` and is not kept in the repo.

The dashboard reads discovery files with a lighter reader than the official `@taperelay/client` one, so the bundle stays small. I checked it against the official reader on all 25 TapeRelay circuits and they matched on every one (`spikes/3/readers-vs-kernel.ts`).

Dashboard, Local (WSL Ubuntu):

```bash
npm run build:web && npm run serve:web     # http://127.0.0.1:8090/
```

Watcher dry run against a local fork (see `contracts/README.md` for the fork):

```bash
./bin/gris-watcher.mjs --dry-run --once --fork-rpc http://127.0.0.1:8545 --scorecard <fork scorecard> --watcher 0x6772697300000000000000000000000000000002
```

## Tests

```bash
npm test          # 72 tests: engine, CLI, watcher, Action and the signed features, against fake nodes holding real files built by the TapeRelay client library
npm run typecheck
```

## What is verified and what is not

Verified on mainnet, without a key or a transaction (details in `spikes/FINDINGS.md`):
- keyless HEAD and ranged reads on all five nodes;
- package expiry from the payment contract;
- discovery files;
- share-link coverage end to end;
- the network map;
- my verdict simulator against on-chain `step()` (16 of 16 on an existing 2-latch circuit).

Verified on a local fork of X Layer mainnet, without spending:
- only the registry's arbiter can propose, execute or cancel a forced cutoff, with a 3-day delay;
- the full deployment (processor, verdict circuit, scorecard), staged exactly as on mainnet, with the dedicated deployer account;
- the taped-out circuit against the rule on all 128 rows;
- the watcher writing epochs (640,843 gas for a 5-node epoch), including a signed mainnet-mode write.

Verified on mainnet with my keys (Nov 25, `spikes/FINDINGS.md`):
- release is per node;
- released bytes stay readable;
- repair restores the records (5 of 5, by claim);
- circuit messages up to about 2,800 bytes are delivered and opened, 14 of 14.

Not verified yet:
- whether a message reaches every node in the recipient's discovery file or only one;
- repair by upload, after a node has deleted the bytes (about 37 days after a release);
- 7 days of mainnet records: the watcher went live on Nov 25, so the window completes on Dec 2.

### Evidence

Each claim links to the transaction, node response or file that shows it.

| Claim | Evidence |
|---|---|
| The Gris processor exists | `<processor creation tx>` |
| The verdict circuit is taped out | `<tapeout tx>` |
| The scorecard is deployed and points at the circuit | `<scorecard deploy tx>` |
| The watcher writes records every hour | `<first watcher record tx>`, then `<scorecard events page>` |
| 7 days of continuous records | `<check.sh watcher output on the submission day>` |
| The dashboard is served from chain | https://1-2-449.tapekit.org/, name activated by [`0xc9d84c0c…a364d1`](https://www.oklink.com/x-layer/tx/0xc9d84c0c539fd3a5cb063f5ec9fc0059e82f5d3d564eb709f33d9cf43aa364d1); `contracts/script/check.sh deweb 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1` matches every file to the build |
| A node answers a keyless check | `results/` and `<a HEAD response for a whitepaper block>` |
| The network map | `data/network-map.json`, read from chain on `<date>` |

## Secret scan

I scan the full git history with gitleaks (v8.30.1, settings in `.gitleaks.toml`) before the repo goes public:

```bash
gitleaks git . --log-opts="--all" --redact -c .gitleaks.toml
```

The only allowance is the BEM token contract address, which is public.

Code MIT. Built by me, Eddy.
