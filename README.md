# Gris

**Gris: The availability layer for decentralized storage.**

Independent proof that storage nodes keep their promise, starting with TapeRelay on X Layer. Gris checks every object of a file on every node, warns before files are deleted, and grades each node with a rule anyone can rerun.

This is a one-person build for the X Layer TapeOut Accelerate hackathon. Built so far, all tested without spending anything: the checks engine, the `gris` CLI, the dashboard, the watcher, the scorecard contract and the Gris Action. Nothing is deployed on mainnet yet.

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

## Signed features (built, switched off)

Four features need a signature, so they sit behind one switch, `SIGNED_FEATURES` in `src/signed/flag.ts`. It stays `false` until my keyed spikes confirm how the real nodes behave:

| Feature | What it does | Confirmed by |
|---|---|---|
| Owner listing | Asks each node which of a file's blocks are recorded under the app. Read only. | spikes 3 to 5 |
| One-click repair | Claims back blocks a node still holds, copies the rest from a node that has them, then lists again. | spikes 3 to 5 |
| Subscribe with my signature | The owner signs a sealed circuit message to Gris naming the files to watch (hashes only, never a file key). | spikes 6 to 8 |
| Alerts as circuit messages | The watcher sends each alert as a sealed TapeRelay message from Gris's circuit to the subscribed app. | spike 8 |

How the keys stay safe:
- The owner's key never leaves their wallet. The wallet signs one short session (15 minutes, only the scopes needed), and the session key lives only in the page's memory until the action ends.
- Signed requests go straight from the page to the app's own TapeRelay nodes. Gris has no server.
- Gris's own developer key is used only by the watcher, from its root-only env file.

The listing, repair and message logic is the official TapeRelay and TapeStore code, unchanged. The tests (`test/signed.test.ts`) run it against an in-memory mock of the nodes. While the switch is off, the build leaves all of this code out of the dashboard, and the buttons are disabled previews.

## The parts

| Part | Where | What it does |
|---|---|---|
| Dashboard | `src/web`, `web/` | Network map with "what if a node goes down", the share-link checker, coverage map, countdowns, node scorecards, alerts. Runs every check in the browser, without a key. 150 KB, 9 on-chain transactions on DeWEB. |
| Watcher | `src/watcher`, `deploy/` | Every epoch: keyless checks, the verdict, one batch to the scorecard. Watches the registry for forced cutoffs. Telegram alerts. Dry run by default; systemd unit for my droplet. |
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
npm test          # 49 tests: engine, CLI, watcher and Action, against fake nodes holding real files built by the TapeRelay client library
npm run typecheck
```

## What is verified and what is not

- Verified on mainnet (`spikes/FINDINGS.md`): keyless HEAD and ranged reads on all five nodes, package expiry from the payment contract, discovery files, share-link coverage end to end, the network map, and that the verdict simulator matches on-chain `step()`.
- Verified on a local fork, without spending (`spikes/fork`): only the registry's arbiter can propose, execute or cancel a forced cutoff, with a 3-day delay.
- Verified on a local fork: the full deployment (processor, verdict circuit, scorecard), the real circuit against the rule on all 128 rows, and the watcher writing epochs (640,843 gas per 5-node epoch).
- Not verified yet: anything that needs my developer key (release, repair, record listing, signed alerts). Nothing is deployed on mainnet.

Code MIT. Built by me, Eddy.
