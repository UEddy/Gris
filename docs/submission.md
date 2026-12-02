# Submission: X Layer TapeOut Accelerate

Everything I paste into the form, in the form's order. Deadline: Dec 7, 23:59 UTC (00:59 Dec 8 in Lagos). I plan to submit on Dec 6.

No placeholder is left. The personal fields are mine to fill in by hand.

## Form fields

| Field | What I enter |
|---|---|
| Project name | Gris |
| Logo (256 x 256) | `brand/icon-256-dark.png` (light version: `brand/icon-256-light.png`) |
| Project X account | [@tryGris](https://x.com/tryGris), using `brand/avatar-400-dark.png` and `brand/banner-1500x500-dark.png` |
| Team size | 1 |
| Elevator pitch | Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise. |
| GitHub repo | `https://github.com/UEddy/Gris` (switch it to public before submitting) |
| Demo video | https://youtu.be/JOzDS6hDAq0 (2:18, under the 3:00 limit) |
| Project website | https://1-2-449.tapekit.org/ (the canonical site, served from chain on DeWEB) |
| Verdict processor | `0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb` |
| Verdict circuit id | `1` |
| Scorecard contract | `0xD99BBb647770e78AD7139F005c6900afB5fbdc02` |
| Full name, nationality, Telegram, email, background | I fill these in myself |

## Description

**For judges: 3 minutes**

1. **No wallet, 30 seconds.** Open https://1-2-449.tapekit.org/#/check (or https://trygris.vercel.app/#/check), click "Try the TapeRelay whitepaper", and see Alive with the coverage map.
2. **On-chain grades.** The Nodes page reads the scorecard `0xD99BBb647770e78AD7139F005c6900afB5fbdc02` on X Layer. The grades come from the TapeOut circuit `1.2.449`: every hour since 06:00 UTC on Nov 25, none missed (170 batches in 170 hours by 07:00 UTC on Dec 2).
3. **The full loop on mainnet, Nov 27.** relay2 dropped its records for `gris-test.txt`. The owner's signed check caught it (Thin, amber), the alert came on Telegram and in the TapeRelay inbox at 15:01, one signature repaired it (3 claimed back), and the all-clear came at 16:01 (Lagos time, UTC+1). The screenshots are in the README, under "For judges", from `docs/images/nov27/`.
4. **Verify it yourself, read-only.** `contracts/script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02` prints the batches written and the last epoch. `check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 https://trygris.vercel.app/` prints "ok" for each of the five files.
5. **Demo video:** https://youtu.be/JOzDS6hDAq0. **For agents:** `node bin/gris-mcp.mjs`, a read-only MCP server with four tools.


Final text, ready to paste.

**Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise.**

Live: https://1-2-449.tapekit.org/ (served from chain on DeWEB; no wallet needed to look). In TapeTape: tape://1.2.449.tape/. Mirror: https://trygris.vercel.app/, the same files on Vercel, checked against the chain copy by sha256.

TapeRelay keeps an app's files on independent nodes, and its deletion rules run on a timer:
- a package expires;
- a record is dropped;
- an app goes over its space.

Each rule starts a countdown, and nothing tells the owner. Losing the last copy is permanent.

**The product**

1. **Check a link.** Anyone can paste a share link and see, in about 15 seconds, whether every block is on every node it should be on, at the right size, with bytes that hash to their names. No wallet: the file key never leaves the page.
2. **See what will be deleted, and when.** The owner clicks "Check records with my signature" and signs one short session in their wallet. Gris lists which blocks each node still records under the app, and the coverage map marks any block that is still served but no longer recorded. That signed listing is the only way to see a dropped record, because a node keeps serving released bytes until it deletes them (I verified this on mainnet). Gris shows each deletion rule's countdown. The same check runs on a schedule in the owner's own CI with the Gris Action.
3. **Repair with one signature.** Repair claims a block back where the node still holds it, copies it from a healthy node where not, and lists again. On mainnet it restored 5 of 5 records. No fee and no transaction: the proof is the nodes' own answers.
4. **Alerts in the owner's own app.** An owner subscribes with one signature: a sealed TapeRelay circuit message naming the files by hash, never by key. The watcher checks those files every hour and sends any alert as a sealed circuit message from Gris's circuit.
5. **A grade for every node, on chain.** Every hour, the watcher sends five check bits per node to a scorecard contract on X Layer:
   - reachable;
   - recorded;
   - right size;
   - right bytes;
   - fast enough.

   The contract calls Gris's verdict circuit, a TapeOut circuit, which decides healthy, degraded or down. Anyone can rerun the same circuit and get the same grade. It has written a record every hour since Nov 25.
6. **A map of the network.** A keyless map of every TapeRelay app and the nodes it depends on. Today, 2 of 25 apps keep every copy on relay1. The map shows what one more node would change.
7. **For AI agents.** A read-only MCP server with four tools:
   - `check_link`;
   - `node_scorecards`;
   - `network_coverage`;
   - `cutoff_status`.

   An agent can ask whether a link is alive, how the nodes are graded, which apps depend on one node, and whether a cutoff is proposed. It never signs, holds a key or writes, so owner actions stay in the owner's wallet.

The dashboard is a static site served from chain on DeWEB. The watcher is the only always-on part, and it holds no user keys. A backup check on GitHub's servers also alerts me if the watcher stops writing; it runs when GitHub schedules it, not on a guaranteed hourly beat.

**Who it is for**

1. **Builders whose apps keep files on TapeRelay.** There are 25 such apps on X Layer today (`data/network-map.json`). First in line are the 2 that keep every copy on relay1, so one node going down takes all their files: `聊天 - TapeRelay` (`1388.2.265`) and `1398.2.265`. The network map names them publicly, and one more node in their discovery file fixes it.
2. **AI agents that rely on stored files.** They use Gris through its read-only MCP server: `check_link`, `node_scorecards`, `network_coverage`, `cutoff_status`.

I reach them through:
- the Accelerate builder community;
- the TapeOut Telegram;
- the public network map, which shows each app its own single-node risk;
- the MCP server, for agent builders.

**Business model**

| Plan | Price | What it covers |
|---|---|---|
| Check a link | Free, always | Any share link, any time. No wallet. |
| Free | Free | 1 watched file per app (an app is one owner circuit). |
| Personal | 2 USD₮0 per extra file per 30 days | One more file of the app. |
| App | 20 USD₮0 per 30 days | Up to 100 watched files of the app. |
| App Plus | 50 USD₮0 per 30 days | Up to 1,000 watched files of the app. |
| Above 1,000 files | Ask @tryGris | No payment path on the site. |

An upgrade from App to App Plus starts a new 30 days, not prorated. Renew by signing again; no automatic charges.

| What | Who pays | Status |
|---|---|---|
| The share-link check (dashboard, CLI, MCP `check_link`) | Nobody. It stays free forever. | Live |
| Watching a file: record checks, alerts and one-signature repair | 1 file per app free, then Personal, App or App Plus as above; one wallet signature (no gas), settled through OKX's x402 facilitator on X Layer and confirmed on chain before it counts | Live. A warning 3 days before a paid file lapses, then Gris stops watching it; nothing is deleted. |
| A public badge for node operators, linking to a live node page read from their on-chain scorecard | Free for operators | Live. The badge image is static; the node page behind it is live. |

Why owners pay and keep paying:
- losing files is permanent, and the deletion rules keep running whether anyone watches or not;
- every hour adds to a public record of how each node behaves, and new nodes will need that record to earn trust.

**Go to market (no ad spend)**

- **Free wedge (live).** The share-link check: no wallet, no sign-up, about 15 seconds, on DeWEB and at https://trygris.vercel.app/. It lists the owner-only rows that watching covers.
- **First users (planned).** The 25 TapeRelay apps, starting with the 2 that keep every file on relay1. I onboard them myself, with free watching during launch.
- **Where builders work.** The GitHub Action (live), the MCP server (live), and a link from TapeRelay's own tools if the TapeOut team agrees (planned).
- **Operators (live).** A live page per node from its on-chain scorecard (#/node/<host>), and a static badge that links to it.
- **Public proof.** The hourly on-chain record (live: every hour since Nov 25, none missed), and a weekly network-health post on X (planned).
- **Pricing (live).** Checking a link is free, always. 1 file per app free; Personal 2 USD₮0 per extra file, App 20 USD₮0 (up to 100 files), App Plus 50 USD₮0 (up to 1,000), each per 30 days through x402 on X Layer; above 1,000, ask @tryGris.
- **What I measure (planned).** Files watched, apps covered, dropped records caught, repairs completed.

**TapeOut features used**

- **A processor of my own:**
  - "Gris" (processor 449), created through the TapeOut factory with `createCPU`, the fee paid in BEM;
  - circuits contract `0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb`.
- **Transistor mints:** 25 NAND and 2 LATCH transistors (ERC-1155), minted on that processor.
- **A tapeout:** the verdict circuit `1.2.449`, circuit id 1:
  - a 183-byte netlist of 25 NAND gates and 2 LATCH gates;
  - 5 inputs, 3 one-hot outputs, and a 2-bit state that counts failed rounds in a row;
  - it is held as an ERC-721 circuit.
- **On-chain `step()`:**
  - the scorecard `0xD99BBb647770e78AD7139F005c6900afB5fbdc02` calls the circuit every hour for every node, so the grade comes from the circuit, not from Gris;
  - all 128 rows of the truth table follow the rule;
  - my simulator matched on-chain `step()` 16 of 16 times.
- **The circuit as Gris's identity.** The same circuit is Gris's TapeRelay account. It has:
  - a DeWEB container holding the dashboard;
  - an activated name (DomainBinding);
  - a discovery file naming its nodes and its message key;
  - circuit messages for subscriptions and alerts.

**What is new**

All of it was built during the event:
- the checks engine and the CLI;
- the verdict circuit;
- the scorecard contract;
- the watcher and its self-alerts;
- the dashboard;
- the GitHub Action;
- the network map;
- the signed features;
- the read-only MCP server for AI agents.

**What is verified and what is not**

- **Verified on mainnet.** Every transaction is linked in the README:
  - the processor, the tapeout and the scorecard;
  - an hourly record since Nov 25, with no epoch missed so far;
  - the dashboard on DeWEB, every file matching the build;
  - keyless checks on all five nodes;
  - release is per node;
  - released bytes stay readable;
  - repair restores the records;
  - circuit messages up to about 2,800 bytes are delivered and opened (14 of 14);
  - a real subscription and a test alert, end to end, on Nov 26.
- **Not verified:**
  - whether a circuit message reaches every node a recipient lists, or only one;
  - repair by upload after a node has deleted the bytes, which only becomes possible about 37 days after a release.

## Launch post (X)

265 characters, counting the link as 23:

> Gris: the availability layer for decentralized storage.
>
> TapeRelay deletes on a timer. Gris checks every block on every node, grades each node with a TapeOut circuit on X Layer, and repairs a lost copy with one signature.
>
> Try it, no wallet: https://1-2-449.tapekit.org/

I attach the launch film to the post (`video/launch`, 46 s, made to work muted): the 16:9 render, with `gris-poster-1600x900.png` as the poster. Replies get the 6-second loop. The demo video goes in the form.

## Before I submit

- [x] Fill in the processor address, circuit id and scorecard address from `contracts/deployments/196.json`.
- [ ] The watcher has written at least 7 days of records (`./script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02`).
- [x] The dashboard is on DeWEB (live since Nov 25 at https://1-2-449.tapekit.org/), and the website field points at it.
- [ ] The repo is public, and the README leads with the same one-line definition.
- [x] The final video has the voiceover and is under 2:30 (`video/NOTES.md`): 2:18, at https://youtu.be/JOzDS6hDAq0.
- [x] The Vercel mirror is deployed from the same `dist/web` as DeWEB (Nov 27: all five files ok), and `./script/check.sh mirror 0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb 1 <mirror url>` says ok for all five files (`docs/mirror.md`). If the mirror URL is not `https://trygris.vercel.app/`, update it here and in the README.
- [ ] Recheck the voting page and GitHub for another TapeRelay availability monitor.
