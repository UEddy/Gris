# Submission: X Layer TapeOut Accelerate

Everything I paste into the form, in the form's order. Deadline: Dec 7, 23:59 UTC (00:59 Dec 8 in Lagos). I plan to submit on Dec 6.

Placeholders to fill once mainnet is done are marked `<...>`. The personal fields are mine to fill in by hand.

## Form fields

| Field | What I enter |
|---|---|
| Project name | Gris |
| Logo (256 x 256) | `brand/icon-256-dark.png` (light version: `brand/icon-256-light.png`) |
| Project X account | `<@handle>`, using `brand/avatar-400-dark.png` and `brand/banner-1500x500-dark.png` |
| Team size | 1 |
| Elevator pitch | Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise. |
| GitHub repo | `https://github.com/UEddy/Gris` (switch it to public before submitting) |
| Demo video | `<video link>`, 3 minutes at most (the draft is 2:02) |
| Project website | https://1-2-449.tapekit.org/ |
| Verdict processor | `0x06Ba166258a89a26801C57193c4c3bb21bBeaCDb` |
| Verdict circuit id | `1` |
| Scorecard contract | `0xD99BBb647770e78AD7139F005c6900afB5fbdc02` |
| Full name, nationality, Telegram, email, background | I fill these in myself |

## Description

**Gris: The availability layer for decentralized storage. Independent proof that storage nodes keep their promise.**

TapeRelay stores an app's files on independent nodes, and its deletion rules run on a timer:
- a package expires;
- a record is dropped;
- an app goes over its space.

Each rule starts a countdown, and nothing tells the owner. Losing the last copy is permanent.

**The product**

Gris checks every block of every watched file on every node, every round.

1. **Check a link.** Anyone can paste a share link and see, in seconds, which nodes hold every block. It needs no wallet: the file key stays in the page.
2. **Warn early.** When a node stops holding a block, Gris works out which deletion rule will remove it and when. It warns the owner while the 30-day clock still has time on it.
3. **Repair with one signature.** Repair claims the block back where the node still has it, copies it from a healthy node where not, and checks again. The proof is the nodes' own answers. No fee, no transaction.
4. **Grade every node on chain.** Each round, the watcher sends five check bits per node to a scorecard contract on X Layer:
   - reachable;
   - recorded;
   - right size;
   - right bytes;
   - fast enough.

   The contract calls Gris's verdict circuit, a TapeOut circuit, to decide healthy, degraded or down. Anyone can rerun the same circuit and get the same grade.
5. **Map the network.** A keyless map of every TapeRelay app and the nodes it depends on. Today, 2 of 25 apps keep every copy on relay1, and the dashboard shows what a second node would change.

The dashboard is a static site served from chain on DeWEB. The watcher is the only always-on part, and it holds no user keys.

**Target users and how they are reached**

My target users are TapeRelay builders: anyone whose app stores user files on TapeRelay. I reach them through:
- the Accelerate builder community;
- the TapeOut Telegram;
- a public scorecard and network map that every builder can open without a wallet.

The network map shows each app's single-node risk, which is a direct reason to start using Gris.

**Revenue model**

- Free: public scorecards, the network map and link checks.
- Paid tier: automatic repair and alerts across many circuits, for apps with many files and users.
- Later, when TapeRelay opens to third-party nodes: fees from node operators for certified availability, backed by the on-chain record.

**Why users pay and keep using it**

Losing files is permanent, and the deletion rules keep running whether anyone watches or not. The value grows with time. Each round adds to a public record of how every node has behaved, and new nodes will need that record to earn trust.

**TapeOut features used**

- **A processor of my own.** I created "Gris" through the TapeOut factory (`createCPU`, fee paid in BEM).
- **Transistor mints.** 25 NAND and 2 LATCH transistors (ERC-1155), minted on that processor.
- **A tapeout.** The verdict circuit:
  - a 183-byte netlist of 25 NAND gates and 2 LATCH gates;
  - 5 inputs, 3 one-hot outputs, and a 2-bit state that counts failed rounds in a row;
  - it is held as an ERC-721 circuit.
- **On-chain `step()`.** The scorecard contract calls the circuit every round for every node, so the grade comes from the circuit, not from Gris. All 128 rows of the truth table follow the rule in my simulator. The simulator matched on-chain `step()` 16 of 16 times on an existing 2-latch circuit, and my fork tests run the taped-out circuit itself.
- **Built on TapeRelay and DeWEB, which run on TapeOut circuits.** Gris uses:
  - discovery files from the SiteRegistry, to find each app's nodes;
  - the TapeRelay object API, for keyless checks;
  - TapeRelay circuit messages, for alerts (built, switched on after my keyed tests);
  - DeWEB, to host the dashboard.

**What is new**

All of it was built during the event:
- the checks engine;
- the verdict circuit;
- the scorecard contract;
- the watcher;
- the dashboard;
- the GitHub Action;
- the network map.

**What is verified and what is not**

- Verified on mainnet:
  - keyless checks on all five nodes;
  - the deletion rules' inputs;
  - the network map;
  - my verdict simulator against on-chain `step()`.
- After the deploy: the processor, circuit and scorecard addresses above, and at least 7 days of watcher records on X Layer.
- Not yet switched on: the owner listing, one-click repair, subscriptions and circuit-message alerts. They are built and tested against mock nodes. They turn on once my keyed tests confirm the real nodes' behaviour. The demo labels these parts as example data.

## Launch post (X)

269 characters, counting the link as 23:

> Gris: the availability layer for decentralized storage.
>
> TapeRelay deletes on a timer. Gris checks every block on every node, grades each node with a TapeOut circuit on X Layer, and warns owners 30 days before a copy is gone.
>
> Try it, no wallet: https://1-2-449.tapekit.org/

I attach the demo video to the post.

## Before I submit

- [ ] Fill in the processor address, circuit id and scorecard address from `contracts/deployments/196.json`.
- [ ] The watcher has written at least 7 days of records (`./script/check.sh watcher 0xD99BBb647770e78AD7139F005c6900afB5fbdc02`).
- [x] The dashboard is on DeWEB (live since Nov 25 at https://1-2-449.tapekit.org/), and the website field points at it.
- [ ] The repo is public, and the README leads with the same one-line definition.
- [ ] The final video has the voiceover and is under 2:45.
- [ ] Recheck the voting page and GitHub for another TapeRelay availability monitor.
