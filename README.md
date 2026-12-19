# Gris

[中文说明](README.zh-CN.md)

**Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise.**

**Built on TapeOut itself.** Every node's grade is computed on X Layer by a circuit I taped out on TapeOut (`1.2.449`, 25 NAND and 2 LATCH), the dashboard is served from chain on DeWEB, and alerts travel as sealed TapeRelay circuit messages. [Rerun the circuit yourself, no wallet](https://1-2-449.tapekit.org/#/circuit).

**Why nothing else can catch it:** when a TapeRelay node drops a file's record, it keeps serving the bytes for 30 days and then deletes them, so every keyless check (HEAD, GET, uptime pings) says healthy until the file is gone; only the owner's signed listing sees the gap, and Gris turns it into an alert and a one-signature repair. [See it caught on mainnet](#a-keyless-check-vs-gris-mainnet-nov-27).

### A keyless check vs Gris, mainnet, Nov 27

Same file (`gris-test.txt`), same node (relay2), real release on mainnet. Times are Lagos time, UTC+1.

| | Keyless check: HEAD on relay2 | Gris watcher, keyless grade | Gris, owner's signed check |
|---|---|---|---|
| Before the release | `200 200 200` | healthy | relay2: all 3 blocks recorded |
| After the release, 14:24 | `200 200 200`, bytes still served | relay2 healthy (epoch 498830, 15:01) | relay2: 3 of 3 blocks no longer recorded. **Thin.** Alert sent at 15:01 |
| After one signature, 15:05 | still served | healthy | 3 claimed back, every block recorded. **Alive.** All-clear at 16:01 |

A keyless monitor would have reported this file healthy for 30 days, right up to the deletion. The HEAD results are the release script's own output (`spikes/src/release-one.ts`); the epoch line is from the watcher's log; the screenshots are below.

## The problem, how Gris differs, what's next

### What problem Gris solves

Decentralized storage runs on trust: a node says it holds your file, and nobody independent checks. On TapeRelay it is worse than downtime. When a node drops a file's record, it keeps serving the bytes for 30 days and then deletes them, so every outside check says healthy until the file is gone. Owners find out after the loss. Of the 25 apps on X Layer that keep files on TapeRelay, 2 keep every copy on a single node, so one node going down takes all their files with it.

### How Gris differs from existing solutions

Uptime monitors and HEAD checks only see whether bytes are served, so they miss the 30-day silent drop. The table above is the proof from mainnet on Nov 27: a keyless check said `200 200 200` while Gris caught the dropped record, sent an alert, and the owner repaired it with one signature. Gris also takes no node's word for anything:

- **Independent checks.** It checks every copy on every node itself.
- **Graded on chain.** Each node's grade is computed on X Layer by a circuit taped out on TapeOut, and anyone can [rerun it with no wallet](https://1-2-449.tapekit.org/#/circuit).
- **Alerts where owners are.** Sealed TapeRelay messages, plus Telegram through [@tryGrisbot](https://t.me/tryGrisbot).
- **Repair in one signature.**
- **Payments are live.** Plans are paid in USD₮0 through OKX's x402 on X Layer ([Business model](#business-model)). The first payment settled on mainnet on Nov 29, a test between my own two wallets: [`0x080959b0…5bddbe0f`](https://www.oklink.com/x-layer/tx/0x080959b0efe2697a2ba6280b3ba8ac6d9d739881bb66503764010a955bddbe0f).

### What's next

1. **First apps.** Onboard the first apps, starting with the 2 that keep every copy on one node, through the Accelerate community and the TapeOut Telegram.
2. **Watching for any share link.** Telegram-only watching, signed with any wallet, no TapeOut circuit needed.
3. **More networks.** Connectors for IPFS pinning services, then Filecoin and Arweave. The checks, the on-chain grading circuit, the alerts and the repair stay the same; only the node connector is new for each network ([Beyond TapeRelay](#beyond-taperelay)).
4. **Revenue.** Grow it through the App plans (20 and 50 USD₮0 a month) and the [MCP server](#for-ai-agents) for AI agents that depend on stored files.
5. **A guarantee on Gris itself.** If Gris misses an hourly check, the owner's plan is extended for free. The scorecard already shows which hours were written, so the guarantee can be checked by anyone. Grades are already readable by any contract today ([Use Gris grades in your contract](#use-gris-grades-in-your-contract)).

## For judges: 3 minutes

1. **No wallet, 30 seconds.** Open https://1-2-449.tapekit.org/#/check (or the mirror, https://trygris.vercel.app/#/check), click "Try the TapeRelay whitepaper", and see **Alive** with the coverage map.
2. **On-chain grades.** The Nodes page (`#/nodes`) reads the [scorecard](https://www.oklink.com/x-layer/address/0xD99BBb647770e78AD7139F005c6900afB5fbdc02) on X Layer. Each grade comes from the TapeOut circuit `1.2.449` on the [circuits contract](https://www.oklink.com/x-layer/address/0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb) ([tapeout tx](https://www.oklink.com/x-layer/tx/0x15ae084640ae7079ad20cf4bf3385d7281673b84afaf05e9695f0669e9458302)). Every hour since the first record at 06:00 UTC on Nov 25: 170 batches in 170 hours by 07:00 UTC on Dec 2, one transaction each (watcher nonce 170), none missed. The Circuit page (`#/circuit`) reruns the circuit's `step()` read-only for the latest epoch, and "Prove every case" runs all 128 possible cases through it on X Layer.
3. **The full loop on mainnet, Nov 27.** relay2 really dropped its records for `gris-test.txt`. The owner's signed check caught it (Thin, amber), the alert arrived on Telegram (my operator bot, [@tryGrisbot](https://t.me/tryGrisbot)) and in the TapeRelay inbox at 15:01, one signature repaired it (3 claimed back), and the all-clear came at 16:01. Times are Lagos time, UTC+1. Judges cannot sign as the owner, so these screenshots from that run are the evidence:

   | Before: all 3 blocks recorded | The gap: relay2 no longer records 3 of 3 | Thin: relay2 amber |
   |---|---|---|
   | ![The owner's signed check before the drop: relay2, relay5 and relay1 record all 3 blocks](docs/images/nov27/02-healthy-records.jpg) | ![The signed check after the drop: relay2, 3 of 3 blocks no longer recorded](docs/images/nov27/04-gap-records.jpg) | ![Thin, with relay2's cells amber: present but not recorded](docs/images/nov27/03-thin-amber-map.jpg) |
   | **The alert, 15:01** | **One signature: 3 claimed back** | **Alive again** |
   | ![The Telegram alert at 15:01: relay2 no longer records 3 of its 3 blocks](docs/images/nov27/07-telegram-alert.jpg) | ![The repair: relay2 3 claimed back, checked again, every block recorded](docs/images/nov27/05-repaired.jpg) | ![Alive: all three nodes healthy after the repair](docs/images/nov27/06-alive-green.jpg) |

4. **Verify it yourself, read-only, no key.** From `contracts/`, with Foundry's `cast`:
   - `./script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02` prints `batches written: N` and the last epoch, one line per node, then `ok    the watcher is writing`. N was 170 at 07:00 UTC on Dec 2 and grows by one every hour.
   - `./script/check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 https://trygris.vercel.app/` prints `ok    <file> on the mirror matches the copy on chain (0x…)` for each of the five files.
5. **Demo video:** https://youtu.be/JOzDS6hDAq0 (2:18). **For agents:** `node bin/gris-mcp.mjs` starts the read-only MCP server (four tools, stdio; setup in [For AI agents](#for-ai-agents)).

TapeRelay keeps an app's files on independent nodes, and its deletion rules run on a timer. Gris checks every block of a file on every node that holds it, warns the owner while there is still time to act, repairs with one signature, and grades every node on X Layer with a TapeOut circuit anyone can rerun.

I built this alone for the X Layer TapeOut Accelerate hackathon. It covers:
- the checks engine and the `gris` CLI;
- the dashboard;
- the watcher;
- the scorecard contract and the verdict circuit;
- the Gris Action.

## On mainnet

Live dashboard, served from chain on DeWEB: **https://1-2-449.tapekit.org/** (circuit `1.2.449`, container [`0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12`](https://www.oklink.com/x-layer/address/0xDa8E66FDaF3111FCe53E8cBe0F7224eE500bEC12)). No wallet needed to view it. Updates on X: [@tryGris](https://x.com/tryGris).

In TapeTape (the TapeOut messenger's DeWEB browser), open **`tape://1.2.449.tape/`** (typing `1.2.449` also works). Per TAP-10 §3.1 and §3.2 the name is `<circuit id>.<area code>.<processor number>.tape`: circuit 1, area code 2 for X Layer, processor 449. The site follows TAP-10 §7.2 (its files are stored as `index.html`, `app.js` and so on, with no leading `/`) and needs no service worker: it registers none, its paths are relative and its routes are `#/` routes, so it should run the same in a WebView as on the web gateway. I have not yet opened it inside TapeTape itself.

Mirror: a fast copy of the same files on Vercel, tryGris, at https://trygris.vercel.app/ ([`docs/mirror.md`](docs/mirror.md)). The DeWEB site is the canonical one. On Nov 27, all five files on the mirror matched the copy on chain. `contracts/script/check.sh mirror` checks that the mirror serves the on-chain files byte for byte.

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

## Check availability badge

Put a live check of your file in your own README. The badge image is in this repo, and the link opens Gris with your link already checked:

```markdown
[![Check availability](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/check-availability.svg)](https://1-2-449.tapekit.org/#/check?link=<your link, URL-encoded>)
```

![Check availability](docs/badge/check-availability.svg)

To make the link: `node -e 'console.log(encodeURIComponent(process.argv[1]))' '<share link or hash@app>'`, then paste the output after `link=`.

`#/check?link=` takes a share link or `hash@app`. The check runs on load, in the browser. The key after `#k=` never leaves the browser: it sits after the `#` of the page address, which browsers never send to a server, and the page uses it only to open the file index locally. But a badge in a public README publishes the link, key and all, so anyone who reads the README can open the file. Use a share link only for a file you mean to share. A public file works without a key, as `hash@app`.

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

## Who it is for

1. **Builders whose apps keep files on TapeRelay.** There are 25 such apps on X Layer today (`data/network-map.json`). First in line are the 2 that keep every copy on relay1, so one node going down takes all their files: `聊天 - TapeRelay` (`1388.2.265`) and `1398.2.265`. The network map names them publicly, and one more node in their discovery file fixes it.
2. **AI agents that rely on stored files.** They use Gris through its read-only MCP server: `check_link`, `node_scorecards`, `network_coverage`, `cutoff_status`.

How I reach them:
- the Accelerate builder community;
- the TapeOut Telegram;
- the public network map, which shows each app its own single-node risk;
- the MCP server, for agent builders.

## Business model

| Plan | Price | What it covers |
|---|---|---|
| Check a link | Free, always | Any share link, any time. No wallet. |
| Free | Free | 1 watched file per app (an app is one owner circuit). |
| Personal | 2 USD₮0 per extra file per 30 days | One more file of the app. |
| App | 20 USD₮0 per 30 days | Up to 100 watched files of the app. |
| App Plus | 50 USD₮0 per 30 days | Up to 1,000 watched files of the app. |
| Above 1,000 files | Ask [@tryGris](https://x.com/tryGris) | No payment path on the site. |

An upgrade from App to App Plus starts a new 30 days at the higher cap; it is not prorated. The plan is set by the amount paid (exactly 2, 20 or 50 USD₮0), never by what the page says. Renew by signing again every 30 days; there are no automatic charges.

| What | Who pays | Status |
|---|---|---|
| The share-link check (dashboard, CLI, MCP `check_link`) | Nobody. It stays free forever. | Live |
| Watching a file: record checks, alerts and one-signature repair | Each owner's first watched file is free. Then Personal, App or App Plus, as in the table above. The owner signs one EIP-3009 authorization in their wallet (no gas); it travels inside the sealed, signed subscription, and the watcher settles it through OKX's x402 facilitator on X Layer, then confirms the USD₮0 Transfer on chain before crediting. Payments go to my own receive address (`GRIS_PAY_TO`), never the deployer or the watcher. | Live. Three days before a paid file lapses the owner is warned (TapeRelay message and linked Telegram), then Gris stops watching it; nothing is deleted. First payment settled on mainnet, Nov 29 at 23:15 UTC: 2 USD₮0 for `gris-guide.txt`, [`0x080959b0…5bddbe0f`](https://www.oklink.com/x-layer/tx/0x080959b0efe2697a2ba6280b3ba8ac6d9d739881bb66503764010a955bddbe0f). A test by me: payer and receiver are both my wallets. |
| A public badge for node operators, linking to a live node page read from their on-chain scorecard | Free for operators: their record is public on X Layer either way | Live. The badge image is static; the node page behind it is live (see Badge for node operators). |

Why owners pay and keep paying:
- losing files is permanent, and the deletion rules keep running whether anyone watches or not;
- every hour adds to a public record of how each node behaves, and new nodes will need that record to earn trust.

## Go to market

No ad spend. Each line says what is live today and what is planned.

| # | Step | Status |
|---|---|---|
| 1 | **Free wedge.** The share-link check needs no wallet and no sign-up, and answers in about 15 seconds, on DeWEB (https://1-2-449.tapekit.org/) and on the tryGris mirror (https://trygris.vercel.app/). Each check also lists the owner-only rows, such as dropped records and over-quota deletion, which watching covers. So a builder sees what watching would catch. | Live |
| 2 | **First users.** The 25 TapeRelay apps, starting with the 2 that keep every file on relay1 (`1388.2.265`, titled "聊天 - TapeRelay", and `1398.2.265`; both still relay1 only on Nov 29). I onboard them myself: free watching for the first apps during launch, set up by hand. | Planned |
| 3 | **Where builders already work.** The Gris GitHub Action in their CI. | Live |
| | The MCP server for their agents. | Live |
| | A link from TapeRelay's own tools, if the TapeOut team agrees. | Planned |
| 4 | **Operators as distribution.** Each node has a live page read from its on-chain scorecard, and a badge that links to it for its users. Healthy operators share it, and that brings their apps to Gris. | Live |
| 5 | **Public proof.** The hourly on-chain record: every hour since the first record at 06:00 UTC on Nov 25, none missed (170 batches in 170 hours by 07:00 UTC on Dec 2). `contracts/script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02` reads the current number. | Live |
| | A weekly network-health post on X (@tryGris), from the scorecard. | Planned |
| 6 | **Pricing.** Checking a link is free, always. 1 watched file per app is free; Personal 2 USD₮0 per extra file, App 20 USD₮0 (up to 100 files) and App Plus 50 USD₮0 (up to 1,000 files), each per 30 days through x402 on X Layer; above 1,000, ask @tryGris. | Live |
| 7 | **What I measure.** Files watched, apps covered, dropped records caught, repairs completed. | Planned |

## Badge for node operators

![Graded on X Layer by Gris](docs/badge/graded-by-gris.svg)

Each TapeRelay node has a live page on the Gris dashboard, read straight from the scorecard on X Layer:
- its current grade, latency, and objects checked and ok;
- the last 7 days, hour by hour, with uptime;
- the transaction of its latest write, and a link to prove the circuit.

Operators can put the badge on their own site. The badge image is static: it is a plain SVG in this repo and shows no grade. The page it links to is live. Copy the line for your node:

- **relay1**

  ```markdown
  [![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/relay1.taperelay.com)
  ```
- **relay2**

  ```markdown
  [![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/relay2.taperelay.com)
  ```
- **relay3**

  ```markdown
  [![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/relay3.taperelay.com)
  ```
- **relay4**

  ```markdown
  [![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/relay4.taperelay.com)
  ```
- **relay5**

  ```markdown
  [![Graded on X Layer by Gris](https://raw.githubusercontent.com/UEddy/Gris/main/docs/badge/graded-by-gris.svg)](https://1-2-449.tapekit.org/#/node/relay5.taperelay.com)
  ```

## Use Gris grades in your contract

Live today, no permission needed. Every grade the circuit computes is stored in the scorecard contract on X Layer, so any contract or app can read it and act on it: for example, store new files only on nodes graded healthy, or pause a feature when the node it depends on is down.

Scorecard: [`0xD99BBb647770e78AD7139F005c6900afB5fbdc02`](https://www.oklink.com/x-layer/address/0xD99BBb647770e78AD7139F005c6900afB5fbdc02) (chain 196). Nodes are keyed by their operator id in the TapeRelay registry (relay1 is 1, relay2 is 6); each [node page](https://1-2-449.tapekit.org/#/nodes) shows its id.

```solidity
interface IGrisScorecard {
    struct Record {
        uint32 epoch;          // hour number; 0 means no record
        uint8 bits;            // bit 0 reachable, 1 recorded, 2 size match, 3 hash match, 4 latency in band
        uint8 state;           // consecutive failed epochs, 0 to 3, from the circuit
        uint8 verdict;         // 0 HEALTHY, 1 DEGRADED, 2 DOWN, from the circuit
        uint32 objectsChecked;
        uint32 objectsOk;
        uint32 latencyMs;
        uint64 writtenAt;      // block timestamp
    }
    function latest(uint64 node) external view returns (Record memory);
    function history(uint64 node, uint32 fromEpoch, uint32 count) external view returns (Record[] memory);
}

contract UsesGris {
    IGrisScorecard constant GRIS = IGrisScorecard(0xD99BBb647770e78AD7139F005c6900afB5fbdc02);

    /// Healthy, and graded within the last two hours.
    function nodeIsHealthy(uint64 node) public view returns (bool) {
        IGrisScorecard.Record memory r = GRIS.latest(node);
        return r.epoch != 0 && r.verdict == 0 && block.timestamp - r.writtenAt <= 2 hours;
    }
}
```

From the command line: `cast call 0xD99BBb647770e78AD7139F005c6900afB5fbdc02 "latest(uint64)" 6 --rpc-url https://rpc.xlayer.tech` returns relay2's latest record.

Always check `writtenAt`: a grade is only as fresh as the last hourly write, and a contract should not trust an old one.

## Beyond TapeRelay

Planned. Gris starts with TapeRelay, and the same design can watch files elsewhere:

| # | Step | Status |
|---|---|---|
| 1 | **Telegram-only watching for any share link.** Anyone holding a share link signs with any wallet and gets alerts on Telegram. No TapeOut circuit needed. | Planned |
| 2 | **IPFS pinning services.** A connector that asks pinning services whether they still hold a file. | Planned |
| 3 | **Filecoin, then Arweave.** One connector for each. | Planned |

The checks, the grading circuit on X Layer, the alerts and the one-signature repair stay the same. Only the node connector is new for each network.

## For AI agents

Gris has a read-only MCP server, so an AI agent can check TapeRelay storage the way the dashboard does. It has four tools:

| Tool | What it answers |
|---|---|
| `check_link` | Is this share link (or `hash@app`) still alive? The verdict (Alive, Thin, At risk, Down), coverage per node and the deletion countdowns. The file key is used locally and never returned or logged. |
| `node_scorecards` | The five nodes' grades from the scorecard on X Layer, the last epoch, the record count and the TapeOut circuit that graded them. |
| `network_coverage` | Every TapeRelay app and how many nodes it uses, including the single-node apps. |
| `cutoff_status` | Whether a cutoff is proposed for any node in the TapeRelay registry. |

**Read-only, no exceptions:**
- It never signs anything, and never asks for a wallet or a key.
- It never writes, repairs or subscribes. Those stay in the owner's own wallet on the dashboard, and the tool descriptions tell the agent so.
- Every reply from a node or the RPC has a time limit and a size cap.

It runs over stdio, built on the official MCP TypeScript SDK, `@modelcontextprotocol/server` 2.4.0 (pinned).

Local (WSL Ubuntu), after the quick start's `npm ci --ignore-scripts`:

```bash
npm run mcp          # starts the server on stdio; an MCP client normally starts it for you
```

To add Gris to Claude Desktop (Settings, Developer, Edit Config), or any MCP client that reads the same format, put this in `claude_desktop_config.json`, using the full path to your clone:

```json
{
  "mcpServers": {
    "gris": {
      "command": "node",
      "args": ["/full/path/to/Gris/bin/gris-mcp.mjs"]
    }
  }
}
```

On Windows the path looks like `"C:\\Users\\me\\Gris\\bin\\gris-mcp.mjs"`. Restart the client, then ask, for example:

> Is this TapeRelay file still alive? https://www.taperelay.com/f/1.2.0.tape/e5788f0149e66b693d5da1c31207118716842511598fe2aca8c888cc1bd884f4#k=rx3-h-KvoQAwBiedlpAFvo1OmgJWpaJK7bohphQRgTs

`node scripts/mcp-smoke.mjs` starts the server the same way a client does and calls all four tools against mainnet, read-only.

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
| Dropped records on my own files | With `GRIS_RECORDS_KEY` (a key for Gris's circuit with only "store and read files"), the watcher lists the records of subscribed files that belong to Gris's own circuit, and alerts when a node stops recording blocks and when they are recorded again. Other owners use their own signed check or the Gris Action. | spike 3: a dropped record is invisible without the owner's key |

How the keys stay safe:
- The owner's key never leaves their wallet. The wallet signs one short session (15 minutes, only the scopes needed), and the session key lives only in the page's memory until the action ends.
- Signed requests go straight from the page to the app's own TapeRelay nodes. Gris has no server.
- Gris's own developer key (send and receive messages only) is used only by the watcher, from its root-only env file.

The listing, repair and message logic is the official TapeRelay and TapeStore code, unchanged. The tests (`test/signed.test.ts`) run it against an in-memory mock of the nodes. The Gris Action uses the same signed listing in the owner's own CI.

### How Telegram alerts reach the right person

Per-owner Telegram alerts go through [@tryGrisbot](https://t.me/tryGrisbot). Everything below is what `src/watcher/telegram-links.ts` (`ownersFor`, `sink`, `unlinkOwner`) and `src/watcher/relay-alerts.ts` do; the tests in `test/telegram.test.ts`, `test/signed.test.ts` and `test/payments.test.ts` check it.

**Linking.** When the owner ticks "Also alert me on Telegram" and subscribes, the page makes a random 256-bit code (43 base64url characters) and puts it inside the sealed, signed subscription. Only Gris can open that body, and the nodes never see the code. "Open in Telegram" sends `/start <code>` to the bot. The watcher links the chat only if the code matches the latest subscription of an owner whose message was accepted and verified: signed by the circuit's current holder (or a session it signed), and naming that same circuit as the owner. A code works once (its SHA-256 hash is kept as used) and for 30 minutes from the subscription's date, or from when the watcher first saw it if the subscription is dated in the future.

**Routing.** Each alert has a kind, and the kind decides who gets it:

| Alert | TapeRelay inbox | Linked Telegram chats |
|---|---|---|
| A file fell below 2 healthy copies or is back, or a node dropped or restored its record (`copies`, `record`) | Every owner whose subscription includes that file | Only chats linked to that owner **for that file** |
| A node went down or came back from down, or is flapping (`verdict`) | Owners whose app uses that node, and owners whose nodes could not be read | Every chat linked to those owners |
| A forced cutoff was proposed or executed (`cutoff-*`) | Every subscribed owner (the alert names no single node) | Every chat linked to those owners |
| Billing: a receipt, a refusal, a plan about to lapse (`billing`) | That owner only | Every chat linked to that owner |
| Account: the reply to an unlink (`account`) | That owner only | That owner's chats (none are left after an unlink) |
| Operator: failed or missed epochs, low gas, mismatches, the daily summary | No owner | No owner's chat |

**Only what needs action is sent right away** (`src/watcher/quiet.ts`, since Dec 19, after relay5 flipped between healthy and degraded every hour or two and each flip was a message):
- a node that goes down is said at once, and its recovery once it has held 2 epochs; any other grade change counts only after it holds 2 epochs, and "degraded" is never sent on its own;
- a node that keeps going back to the grade it just left (3 times in 6 hours) gets one "unstable" message, then nothing until it has held one grade for 6 hours, unless it goes down;
- a file is sent only when it falls below 2 healthy copies, again if it gets worse, and once when it is back; a copy lost with 2 or more left is not sent;
- dropped records, cutoffs, billing and unlink replies are sent as before.
Everything left out goes into the next daily summary (grade changes per node, worst grade, and each file's lowest copy count). Replayed on Dec 11's flapping, about 12 messages become one.

The operator chat (`TELEGRAM_CHAT_ID`, my own) is separate from all of this: it gets a copy of every alert the watcher raises, owners' alerts included, and is never linked by a code.

**What a message contains.** A Telegram alert is `Gris: ` and the alert's text: the file's label, the node's host, counts and dates, and for billing the plan, amount and settle transaction. The TapeRelay message is sealed to the owner's key and also carries the dashboard link. Neither carries a share-link key or a file key.

**What is stored, and what never is.** `telegram-links.json` (mode 0600, on the watcher only) holds chat ids, owner circuit names, file labels and root hashes, the date of the subscription each link came from, the `getUpdates` offset, SHA-256 hashes of codes used or seen, and which unlinks were applied (owner and signed date). Never stored: the code itself, any text a chat sends, the alert texts, share-link keys, file keys. Logs name an owner and a count, never a chat id.

**The forwarded-link risk, and the fix.** The link carries the code, so whoever opens it first within its 30 minutes gets the owner's alerts. A link forwarded by mistake could put another chat on the owner's alerts, and before Nov 30 only `/stop` from that chat could remove it. Now:
- the page says it next to "Open in Telegram" and in the FAQ: "This link works once, for 30 minutes. Don't share it: whoever opens it first gets your alerts.";
- **Unlink all Telegram chats** on the Alerts page sends one sealed, signed `gris/telegram-unlink/v1` message from the owner's circuit, checked like a subscription. The watcher removes every chat linked to that owner from a subscription signed at or before the unlink, keeps that owner's links in other owners' chats untouched, keeps watching their files and keeps their plan. Each removed chat gets one last message ("This chat was unlinked by the owner of <circuit>."), and the owner gets a TapeRelay reply: "Unlinked N Telegram chat(s). Watching continues." A forged or unsigned unlink is refused, and one read again (the watcher re-reads the whole inbox every round) is applied once. A chat linked later, from a new subscription, stays;
- **Unsubscribe** (`gris/unsubscribe/v1`, one signature) stops watching every file and removes the owner's chats the same way, with the same goodbye. A paid plan stays until its date, for a later subscription.

**Language.** The site is in English and Simplified Chinese: a browser or phone whose language starts with "zh" gets Chinese, the header's "中文 / EN" switches it, and the choice is remembered. The page puts its language in the sealed subscription (`lang`: `en` or `zh-CN`; missing means English, so older subscriptions are unchanged), the watcher keeps it in its ledger, and that owner's alerts, receipts and unlink replies arrive in it, as TapeRelay messages and in their linked chats. The bot answers `/start`, `/stop` and `/status` in Chinese when the sender's Telegram is set to Chinese. Operator alerts and logs stay English. Terms: [`docs/i18n-glossary.md`](docs/i18n-glossary.md); every string with its back-translation: [`docs/i18n-review.md`](docs/i18n-review.md).

**`/status` and `/stop`.** In a chat, `/status` lists the files and app that this chat gets alerts for, and nothing about other chats. `/stop` unlinks this chat from every owner it was linked to. The bot answers private chats only, never echoes what it is sent, and shows no chat id anywhere.

## The parts

| Part | Where | What it does |
|---|---|---|
| Dashboard | `src/web`, `web/` | Network map with "what if a node goes down", the share-link checker, coverage map, countdowns, node scorecards and a page per node, the circuit proof (all 128 cases on X Layer), a start-here guide, alerts, plans and payment, unlink and unsubscribe. Runs every check in the browser; signed actions use the owner's wallet. About 280 KB, 16 on-chain transactions on DeWEB, mirrored byte for byte on Vercel. |
| Watcher | `src/watcher`, `deploy/` | Every epoch: keyless checks, the verdict, one batch to the scorecard. Watches the registry for forced cutoffs. Telegram alerts to me: a failed or missed epoch, a relay degraded or down, gas below 0.002 OKB, and a daily 09:00 Lagos summary (tested on a fork with `npm run fork:selfalerts`). Dry run by default; systemd unit for my droplet. For owners: reads signed subscriptions every 5 minutes, keeps the ledger of watched files and plans, settles payments through x402, and sends each owner's alerts to their TapeRelay inbox and linked Telegram chats. |
| Dead-watcher check | `.github/workflows/deadman.yml`, `scripts/deadman.mjs` | A backup check on GitHub's servers, outside the droplet: it reads the scorecard without a key and alerts my Telegram if no epoch was written for 2 hours. It is scheduled hourly, but it runs only when GitHub schedules it, in practice far less often (GitHub ran it 7 times between Nov 24 and Nov 27), so it is not a guaranteed hourly check. It runs from the default branch, `main`. The watcher's own Telegram alerts and its daily summary are the first line. Tested on a fork with `npm run fork:deadman`. |
| Telegram bot | [@tryGrisbot](https://t.me/tryGrisbot), token only on the droplet and in the repo's Actions secrets, `src/watcher/telegram-links.ts` | Two jobs. **Operator channel:** my own chat (`TELEGRAM_CHAT_ID`) gets everything: owners' file alerts, failed or missed epochs, low gas, the dead-watcher backup check and a daily 09:00 Lagos summary. **Per-owner alerts by deep link:** an owner who ticks "Also alert me on Telegram" when subscribing signs once and taps once. A random one-time code (256 bits) goes inside the sealed, signed subscription, and "Open in Telegram" sends `/start <code>` to the bot. The watcher reads it by long polling (`getUpdates`, no webhook, no open port), matches it against an accepted, signature-verified subscription, and links that chat. A code works once, for 30 minutes; don't share the link, because whoever opens it first gets the alerts. From then on the owner's file alerts (a copy lost, a record dropped or restored, trouble on a node their app uses) go to their TapeRelay inbox and to that chat; operator alerts never do. The owner can remove every linked chat at once with one signature (**Unlink all Telegram chats**, `gris/telegram-unlink/v1`), and Unsubscribe removes them too. The bot answers only `/start`, `/stop` and `/status`, never echoes what it is sent, and stores only chat ids, circuit names and file hashes. Routing in full: [How Telegram alerts reach the right person](#how-telegram-alerts-reach-the-right-person). The Nov 27 alert screenshot above is from this bot. |
| Scorecard | `contracts/` | One record per node per epoch. The grade is computed on chain by the taped-out verdict circuit. |
| Gris Action | `action/` | Record checks in the owner's own CI, with the owner's key in the owner's secrets. |
| Payments | `src/signed/payment.ts`, `src/watcher/payments.ts` | One price table for the site and the watcher. An EIP-3009 authorization signed in the owner's wallet, settled through OKX's x402 facilitator, and credited only after the USD₮0 transfer is confirmed on chain. |
| MCP server and CLI | `src/mcp`, `src/cli`, `bin/` | Read-only tools for AI agents ([For AI agents](#for-ai-agents)) and the `gris` command line. Neither signs or holds a key. |

Four compressed screenshots are in `docs/` (292 KB in total):

![Home](docs/home-desktop-dark.png)
![Alerts](docs/alerts-desktop-dark.png)
![Node scorecards](docs/nodes-desktop-light.png)
![Network on a phone](docs/network-phone-dark.png)

The full set, desktop and phone (412, 390 and 360 px), dark and light, comes from `node scripts/screens.cjs` and is not kept in the repo. `node scripts/wallet-check.cjs` injects fake OKX Wallet and Keplr into a real browser and checks that each signing flow asks the chosen wallet (EIP-6963 picker, then `window.okxwallet`, then `window.ethereum`). `node scripts/features-check.cjs` checks the circuit page (netlist from the tapeout transaction, the rerun matches), the deep link (the key never leaves the page), the before/after panel and the FAQ. `node scripts/score-fallback.cjs` forces the on-chain scorecard read to fail, then to be slow, and checks that the Nodes page never shows a grade that did not come from the scorecard.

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
npm test          # 157 tests (Dec 1): engine, CLI, watcher, Action, the signed features, payments, Telegram links, the MCP server and the Chinese version, against fake nodes holding real files built by the TapeRelay client library
npm run typecheck
npx tsx scripts/i18n-review.ts --check     # every Chinese string has a back-translation (docs/i18n-review.md)
```

Browser checks, with the site served (`npm run serve:web`); each also runs in Chinese with `LANG=zh-CN`:

```bash
LANG=zh-CN node scripts/i18n-check.cjs     # every route in Chinese: no English left outside the never-translate list, no overflow at 360/390 px
LANG=en node scripts/i18n-check.cjs        # every route in English: no Chinese, the toggle remembers the choice
node scripts/features-check.cjs           # circuit proof (128 cases), node page, guide, plans, Telegram option
node scripts/wallet-check.cjs             # the EIP-6963 picker and signing path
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
- the taped-out circuit against the rule on all 128 rows (and since Nov 29 on mainnet too, below);
- the watcher writing epochs (640,843 gas for a 5-node epoch), including a signed mainnet-mode write.

Verified on mainnet with my keys (Nov 25, `spikes/FINDINGS.md`):
- release is per node;
- released bytes stay readable;
- repair restores the records (5 of 5, by claim);
- circuit messages up to about 2,800 bytes are delivered and opened, 14 of 14.

Verified on mainnet since (Nov 27 to 30):
- a dropped record caught, alerted and repaired with one signature (Nov 27, the table at the top);
- all 128 cases of the circuit through `step()` on X Layer, 128 of 128 (Nov 29, the Circuit page);
- a paid file settled through OKX's x402 facilitator and checked on chain before crediting (Nov 29, Evidence);
- Telegram linking, routing, owner-signed unlink and relinking, on my own chat (Nov 28 and 30).
- 7 full days of hourly records: 170 batches from epoch 498774 (06:00 UTC, Nov 25) to epoch 498943 (07:00 UTC, Dec 2), watcher nonce 170, none missed.

Not verified yet:
- whether a message reaches every node in the recipient's discovery file or only one;
- repair by re-upload, for the later case where a node has already deleted the bytes. That can only happen about 37 days after a release, so it cannot be shown before judging. Repair in the normal case, before deletion, is verified on mainnet twice (Nov 25, 5 of 5; Nov 27, 3 of 3 claimed back);
- the site inside TapeTape itself: the name and file paths follow TAP-10, but I have not opened it in the app.

### Evidence

Each claim links to the transaction, node response or file that shows it. Every watcher incident, what caused it and what changed, is in [`docs/incidents.md`](docs/incidents.md).

| Claim | Evidence |
|---|---|
| The first paid file (Personal, 2 USD₮0) was settled through OKX's x402 facilitator and confirmed on chain before crediting; the receipt reached the TapeRelay inbox and Telegram 2 s later. A test between my own two wallets. | [`0x080959b0…5bddbe0f`](https://www.oklink.com/x-layer/tx/0x080959b0efe2697a2ba6280b3ba8ac6d9d739881bb66503764010a955bddbe0f) |
| I bought BEM on the OKX DEX (the deployer's only purchase) | [`0x0f462012…574be9`](https://www.oklink.com/x-layer/tx/0x0f462012fbe98b47d1a605f2e7f24cec25fc0d9adafc7c34be4142122e574be9) |
| The Gris processor exists: BEM approval, then `createCPU` (0.1 BEM) | [`0x96e5155c…aae91b`](https://www.oklink.com/x-layer/tx/0x96e5155c80db0967748fd162d6d04ba331fccbf40eb3b795487864b74baae91b), [`0x877bdbee…512a34`](https://www.oklink.com/x-layer/tx/0x877bdbeea16f258079f4b236110cc041e569291fc0141808698d48b392512a34) |
| Transistors minted: 25 NAND, then 2 LATCH (an approval and 0.01 BEM each) | [`0xddb521fd…22a00b`](https://www.oklink.com/x-layer/tx/0xddb521fd424394cda7924d5d475aed9fee575ce83b54b6cec27308758d22a00b), [`0xe5fa5987…7c9b65`](https://www.oklink.com/x-layer/tx/0xe5fa5987100cfc914df77d45a4de4a116d54a1f6291e82a281cf02269e7c9b65), [`0xc30e7736…75bf8c`](https://www.oklink.com/x-layer/tx/0xc30e77367518730cea67c1c1812bebf11912b8a6fe27a82ddf8e614a4975bf8c), [`0x076237cc…0f12cf`](https://www.oklink.com/x-layer/tx/0x076237cc95b58495597a67af2f1436e088bda46be8c8bf8a08f5f8658c0f12cf) |
| The verdict circuit is taped out: 25 NAND + 2 LATCH, circuit 1 (`tapeout`, 0.0013 OKB) | [`0x15ae0846…458302`](https://www.oklink.com/x-layer/tx/0x15ae084640ae7079ad20cf4bf3385d7281673b84afaf05e9695f0669e9458302) |
| The scorecard is deployed and points at that circuit | [`0x0df63859…79de0b`](https://www.oklink.com/x-layer/tx/0x0df638599a0c6611ec2d9b395888dd08c115831a3168caaadd9091542679de0b) |
| The watcher was funded with 0.005 OKB | [`0xdfc35456…fc32e0`](https://www.oklink.com/x-layer/tx/0xdfc3545606e0d5b1ee244a692646a66bd4d1af4c73f70cb1485fbbf66afc32e0) |
| Gris's container is open (0.08 OKB) | [`0x94bf4b0f…78792b`](https://www.oklink.com/x-layer/tx/0x94bf4b0f86456fb709692b4b44298b2200af3b4e4c3591103f57def72978792b) |
| The dashboard was written to DeWEB: index.html, app.css, app.js (5 chunks), config.json, network.json | [`0x2937ae4e…ac750d`](https://www.oklink.com/x-layer/tx/0x2937ae4e6fbf73d0ac82a6c5fc5b71c7c39c70ee68210cfbb9e4a9dafbac750d), [`0x19ad41a3…5dec34`](https://www.oklink.com/x-layer/tx/0x19ad41a391a4a27cb5d288d2e228231c66f69b741aadabab1e7c0c28b45dec34), [`0x31223b02…16ca1e`](https://www.oklink.com/x-layer/tx/0x31223b02b508354e441f81c7911cbdb3c83a694c3d088836338c92a35b16ca1e), [`0x8b9bdf04…d55b20`](https://www.oklink.com/x-layer/tx/0x8b9bdf04588bb2e105bbedf855402a2bc67a32904220ca384eb603b6b4d55b20), [`0xa731c7a9…5e4044`](https://www.oklink.com/x-layer/tx/0xa731c7a9364d78a8608dbcab2c3abf1af499d1f989142b7ed6baf13ad35e4044), [`0xf436ee1c…d85440`](https://www.oklink.com/x-layer/tx/0xf436ee1c99e94b95906ded8399e10e70390a04c3015c2f6e10097465f7d85440), [`0x42f33e3c…72d372`](https://www.oklink.com/x-layer/tx/0x42f33e3c7863b89b48c8997f00dbd9fb124e2ac4d67c4a3ce809fabdea72d372), [`0xf37aa7b2…7f3229`](https://www.oklink.com/x-layer/tx/0xf37aa7b2c36a54414def4e0f84d79a1e4ab3d92c292f689de347bae5e87f3229), [`0xb72d8010…2510a8`](https://www.oklink.com/x-layer/tx/0xb72d8010ab25fcbdbb594cdbb0d47a030b5f6958e1c0b1f754ca69538f2510a8) |
| The name `1.2.449.tape` is activated (DomainBinding `bind`) | [`0xc9d84c0c…a364d1`](https://www.oklink.com/x-layer/tx/0xc9d84c0c539fd3a5cb063f5ec9fc0059e82f5d3d564eb709f33d9cf43aa364d1) |
| Discovery file, nodes only, before the spikes | [`0x9594225e…7a8cce`](https://www.oklink.com/x-layer/tx/0x9594225e2181b507ff2d21b10aa06bd2f1dfde82cbf3753df4edab54ac7a8cce) |
| Discovery file with keys set in the TapeRelay console for spike 8 (three keys; the last, `x25519:0sna…`, was used) | [`0xc6b32992…115bd0`](https://www.oklink.com/x-layer/tx/0xc6b32992cedd305454b216c28ef20c1fe72d0bf516a29278107eaed62b115bd0), [`0xa73de244…5f161f`](https://www.oklink.com/x-layer/tx/0xa73de2441770b8a72ac403399e9c215d1e30f88d32eb06dee9f4272ddb5f161f), [`0x11ca353f…7e03a5`](https://www.oklink.com/x-layer/tx/0x11ca353f58b4ceb71c8c901be1440bdb74add441567ac2e4e2978d2a1f7e03a5) |
| Discovery file with Gris's own key, made on the droplet (`x25519:-Iaem…`), nodes relay2, relay5, relay1 | [`0x53b7081f…e9cb32`](https://www.oklink.com/x-layer/tx/0x53b7081fa86c8ed3516ecdaf7fdb9c3131eedb4cf6b6801e15a9020c81e9cb32) |
| The dashboard was republished with signed features on: app.css, app.js (8 chunks) | [`0xcd598914…a031d1`](https://www.oklink.com/x-layer/tx/0xcd598914d070e0d49fd7bdaec69687de8754b0033c2d3bf84fd9fecf71a031d1), [`0x86b986dc…156461`](https://www.oklink.com/x-layer/tx/0x86b986dc0b2528d56e1f13e3f908a377f1f737827b0c9b80cd8314cee3156461), [`0xf4ee63c9…312954`](https://www.oklink.com/x-layer/tx/0xf4ee63c9242510b1c237fdeb9ab3c8bb270632e2c9a2004b508c59c780312954), [`0xa562b254…aa5dd6`](https://www.oklink.com/x-layer/tx/0xa562b254262344daa049741f2b807893d4d5b91caf0ad03224dd5d7161aa5dd6), [`0x8adf8aa0…7a1504`](https://www.oklink.com/x-layer/tx/0x8adf8aa03edb7333f67ba17a9159a472878d18d9af592e80a7741154907a1504), [`0xa2984174…f89c0b`](https://www.oklink.com/x-layer/tx/0xa29841748242d1517575777ee626be6667e0978d7ae90c85b430667cfaf89c0b), [`0x3bd19487…83ae37`](https://www.oklink.com/x-layer/tx/0x3bd19487b267ea6306770ff5b79ca68eca979366a99ba8abb548b73a7783ae37), [`0xb8249d42…74e875`](https://www.oklink.com/x-layer/tx/0xb8249d42fc73af35e2d61efa40998ecfd81a63ab52c111303be8841d7574e875), [`0xa6445324…c3d626`](https://www.oklink.com/x-layer/tx/0xa64453241ad581be952959bde1700bb769f23e08c5a9b916f93f7a3300c3d626) |
| The dashboard republished with the holder check (app.js in 9 chunks, Nov 26) | [`0x6916a683…29b441`](https://www.oklink.com/x-layer/tx/0x6916a683bff8b2e1efbe82f60cc37c1167d4934ac27ce0096892ff21bf29b441), [`0x764248d3…d9a2e6`](https://www.oklink.com/x-layer/tx/0x764248d32037608dcfe4b692f2c3b25a5fbc39b8c45803ddd5376d3942d9a2e6), [`0x5ddcc9d1…24ac43`](https://www.oklink.com/x-layer/tx/0x5ddcc9d1c4c425577950cece763a1e5f97b73c88e6d791d358d85869aa24ac43), [`0x2ab29751…b1c703`](https://www.oklink.com/x-layer/tx/0x2ab29751e2efcf1b95260307864ec83e69b5ec8cd3c7501a45c5d64656b1c703), [`0xe35da35f…7ca619`](https://www.oklink.com/x-layer/tx/0xe35da35f5312b5ad542d61e3dc9136a7cb9f353e1b603360ba9046e49e7ca619), [`0xd3264870…042e87`](https://www.oklink.com/x-layer/tx/0xd32648709a9be9d9b86908a820399a199758efe934c463437a9e665942042e87), [`0x0ae24a6e…84552d`](https://www.oklink.com/x-layer/tx/0x0ae24a6e4d7df76c68d1bfc42b69a19efbe0ecdfc638f04fdc8d829ba284552d), [`0xcdf8f2f4…2893ac`](https://www.oklink.com/x-layer/tx/0xcdf8f2f4c2839593ae7bbb3b8f7f9bc8c9d76758a0c816792fb4ab508d2893ac), [`0xfb5aac51…74f4b3`](https://www.oklink.com/x-layer/tx/0xfb5aac51f5a2d2c4275cdedbaea3b47d3fa0604570e4f35facf152247074f4b3) |
| The watcher writes a record every hour | First record [`0xb150324b…ac473c`](https://www.oklink.com/x-layer/tx/0xb150324bf681e3d029adbe7481afe8ff1b6809fe66d1dac98901d5dbedac473c) at 06:43 UTC on Nov 25. Every later one is in the watcher's history: [`0x8781A2…A22405`](https://www.oklink.com/x-layer/address/0x8781A2B6eD3efBFA325edA07E2505db0c4A22405) |
| No epoch missed | 170 batches for 170 epochs, from epoch 498774 (06:00 UTC, Nov 25) to epoch 498943 (07:00 UTC, Dec 2), watcher nonce 170, read with `contracts/script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02`, which prints the current count |
| Subscriptions and alerts as circuit messages, end to end | Nov 26: my subscription to gris-test.txt accepted (`--show-subscriptions`), and a test alert delivered and opened (`--send-test-alert`, `--show-inbox`). These are messages, not transactions, so they have no explorer link |
| The dashboard is served from chain | https://1-2-449.tapekit.org/; `contracts/script/check.sh deweb 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1` matches every file on chain to the build |
| Gris's identity: holder, nodes and key | `node scripts/check-identity.mjs 1.2.449` |
| Release, repair and circuit messages on mainnet | `spikes/results/03-05-release-repair.json`, `spikes/results/08-messages.json` (Nov 25) |
| A node answers a keyless check | `spikes/results/01-head.json` and `spikes/results/02-range.json` |
| The network map | `data/network-map.json`, read from chain on Nov 23 |

All 44 deployer transactions (nonces 0 to 43) are listed above, and all succeeded. I found them read-only from the chain: a binary search on the deployer's nonce, then each transaction's receipt and calldata.

## FAQ

**What does Gris check?** Every object of a file (its index and its blocks) on every node its app names: is it there, is it the right size, and for a sample of blocks, do the bytes hash to their names. With the owner's signature it also checks whether each node still records them.

**Why can't a normal check see a dropped record?** A node keeps serving bytes for 30 days after it stops recording them, so a download still works. Only the owner's signed listing shows the missing record. I verified this on mainnet.

**Who grades the nodes, and can I verify it?** Every hour the watcher sends five yes-or-no checks per node to the scorecard contract on X Layer. The contract asks the TapeOut circuit `1.2.449` for the grade. The dashboard's Circuit page reruns the circuit with a read-only call, with no wallet.

**Is my file key sent anywhere?** No. The key after `#k=` in a share link stays in the browser: browsers never send the part after `#` to a server, and the page only uses it to open the file index locally. The nodes are asked for blocks by their hashes.

**What does it cost?** Checking a link is free, always. Watching: 1 file per app is free; then Personal is 2 USD₮0 per extra file per 30 days, App is 20 USD₮0 per 30 days for up to 100 files, and App Plus is 50 USD₮0 per 30 days for up to 1,000 files (above that, ask @tryGris). You pay with one signature in your wallet (x402 through OKX's facilitator on X Layer; no gas), and renew by signing again: there are no automatic charges. Three days before a plan or a paid file runs out Gris warns you; then it keeps your free file and any file paid on its own, and stops the rest. Nothing is ever deleted.

**Can I get alerts on Telegram?** Yes. When you subscribe, tick "Also alert me on Telegram", sign once, then tap "Open in Telegram" and Start in [@tryGrisbot](https://t.me/tryGrisbot). The link works once, for 30 minutes, and only for a subscription your own circuit signed. Don't share it: whoever opens it first gets your alerts. If a link reached someone else, press **Unlink all Telegram chats** on the Alerts page: one signature removes every chat linked to your app, and watching continues. In a chat, `/status` shows what that chat gets and `/stop` unlinks it. Gris stores the chat id and your file hashes, never a share-link key.

**Do I need a wallet?** Not to check a link, see the network or read the grades. Only the owner's own actions (the signed record check, repair and alerts) ask the owner's wallet to sign, and Gris never holds a key.

**What can agents do?** Ask questions through a read-only MCP server with four tools: `check_link`, `node_scorecards`, `network_coverage` and `cutoff_status`. An agent cannot sign, repair, subscribe or hold a key through it.

**What happens if a node is down?** Its row turns red, and the check says how many healthy copies are left. On the scorecard, one failed round is degraded and three in a row is down. Nodes do not copy to each other, so an app whose files are only on that node cannot reach them until it is back.

**Is the site centralised?** The canonical site is served from chain on DeWEB, at https://1-2-449.tapekit.org/. tryGris (https://trygris.vercel.app/) is a fast mirror with byte-identical files, checked by sha256 against the copy on chain (`contracts/script/check.sh mirror`). The only always-on part is the watcher, and it holds no user keys.

**Who built it?** One developer, UEddy, alone, for the X Layer TapeOut Accelerate hackathon. Updates on X: [@tryGris](https://x.com/tryGris).

## Troubleshooting

**"The Service Worker installed but did not take over this page" on the live site.**
- This happens after a hard reload (Ctrl+Shift+R, or Shift with the reload button). A hard reload makes the browser bypass service workers for that one load, so the DeWEB gateway's loader cannot hand the page to the site.
- The fix is a normal reload (F5 or Ctrl+R) once. The gateway's own message says the same.
- My dashboard cannot reload itself in that case: on a hard reload its code never runs, because the message comes from the gateway's loader (`/.tape/boot.js`), not from Gris.

**`check.sh` says "RPC error, retry".**
- The public RPC did not answer one check twice in a row. That is not a STOP: run the same command again. The script exits with code 3 in that case, and 1 only for a real STOP.

## Dependency advisories

`npm audit` (Dec 2) flags three advisories. None reaches the running watcher or the site in a way that can be exploited:

| Package | Advisory | Where it is used | Why it does not apply |
|---|---|---|---|
| `ws` (through `viem`) | [GHSA-37g9-w4hg-h9qr](https://github.com/advisories/GHSA-37g9-w4hg-h9qr): memory exhaustion from pong replies on a WebSocket | `viem` bundles it for WebSocket RPC | Gris talks to X Layer only over HTTP RPC and opens no WebSocket. The latest `viem` (2.58.8) still ships the same `ws`; I upgrade when it moves. |
| `zod` 3 (inside `@okxweb3/x402-core`) | [GHSA-mrhx-c7xc-m3w5](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5): memory exhaustion validating oversized collections | the OKX SDK validates OKX's own facilitator replies | The input is OKX's API response, not user input, and payments are checked on chain before any credit. No fixed `x402-core` exists yet. |
| `cross-spawn` (inside the MCP client used by tests) | [GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m): command injection spawning batch files on Windows | development only | Not installed on the droplet (`npm ci --omit=dev`). Updated to 7.1.2 on Dec 2 anyway. |

## Secret scan

I scan the full git history with gitleaks (v8.30.1, settings in `.gitleaks.toml`) before the repo goes public:

```bash
gitleaks git . --log-opts="--all" --redact -c .gitleaks.toml
```

The only allowance is the BEM token contract address, which is public.

Code MIT. Built by me, Eddy.
