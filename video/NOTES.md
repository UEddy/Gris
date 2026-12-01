# Notes for the final video pass

## v5 cut (Dec 1): the current one

The voiceover is `voiceover.v5.txt`. It replaces v4, which said paid watching "will cost" and predates the circuit proof, node pages, per-owner Telegram and the first payment. Story: BEFORE (the silent drop, proven on mainnet), THE SHIFT (Gris), AFTER (anyone can check; graded on chain; proven case by case; paid and live). Under 2:30, ends abruptly on the logo.

Claims in v5, each checked against the chain or the logs:
- "Three times, the node said OK": the keyless HEAD on relay2 returned `200 200 200` for gris-test.txt's three blocks on Nov 27 after the release (README benchmark table). Show that table row on screen.
- "keeps serving the bytes for thirty days": `afterLastReferenceDays` 30 on relay1 to relay5 (spikes/FINDINGS.md).
- "the alert lands in the TapeRelay inbox and on their Telegram": per-owner Telegram linking is live since Nov 28; show the Nov 27 alert and the Nov 28 linked-chat alert, labelled with their dates.
- "all one hundred and twenty-eight cases": the Circuit page's "Prove every case", 128 of 128 on X Layer (block 77,222,932 on Nov 29, or a fresh run filmed live).
- "any contract on X Layer can read the grades": the scorecard's `latest(uint64)` (README, Use Gris grades in your contract).
- "Two of them keep every file on a single node": 1388.2.265 and 1398.2.265, relay1 only, rechecked on Nov 29.
- Prices: 1 file free, Personal 2 USD₮0 per file, App 20 USD₮0 up to 100 files, per 30 days (src/signed/payment.ts). Payments are live, so v5 says "it's", not "will cost".
- "The first payment settled on mainnet on November twenty-ninth": tx 0x080959b0…5bddbe0f at 23:15 UTC. On screen, label it "test payment between my own two wallets".
- Never show or say TapeTape: it is not tested yet.

The rules and claims below still apply where they don't conflict with v5.


No rendering until mainnet is live. Then one final pass, with these rules.

## Rules

- **Pace.** No shot stays still for longer than about 4 seconds.
- **Length.** The whole video is under 2:30.
- **Ending.** It ends abruptly on the logo. No fade and no music tail.
- **One element per scene.** Each scene punches in on its one element:
  - opening: the 30-day line;
  - the red cell;
  - alerts: the phone message;
  - the check: "Alive" with the timer;
  - the network: the 2 highlighted apps;
  - the scorecard: the circuit grade;
  - the business model: one row at a time.

## Scenes

- **Opening.** The developer guide's own deletion-rule lines appear one by one, then the 30-day line takes the frame.
- **Alerts.** I build this as a sequence instead of scrolling the page:
  1. a healthy row;
  2. a block is lost;
  3. its cell turns red;
  4. the countdown appears;
  5. the phone notification slides in;
  6. the repair rows appear one by one;
  7. the cell turns green.
- **Scorecard.** I reshoot it with real mainnet records, not the fork.

## Claims to keep exact

- The dead-watcher check on GitHub is a backup that runs when GitHub schedules it. I do not call it hourly or guaranteed. If it appears at all, I say: "a backup check on GitHub's servers alerts me if the watcher goes quiet".
- The watcher writes a record every hour on chain. That is the hourly claim, and the scorecard proves it.
- The MCP server is read-only and has four tools: `check_link`, `node_scorecards`, `network_coverage`, `cutoff_status`. I never say an agent can repair, subscribe, sign or hold a key through it.
- The business-model scene keeps live and planned apart, as the README does: the share-link check is free forever and live; paid watching (per file, per month, in USD₮0 on X Layer via x402) is planned, and its features are live and free today; the operator badge is planned. The voiceover says "will cost", never "costs". Paid watching went live on Nov 28, after the video was made; the line "will cost" was exact when recorded, and the README now says what is live.
- The alert and repair scenes are my screenshots of the mainnet run on Nov 27 (gris-test.txt on relay2, relay5 and relay1), not a mock-up. The Telegram alert is the watcher's alert to my own Telegram. Owners who subscribe get the same alert as a circuit message in their TapeRelay app, so the voiceover says "Here's the same alert on my Telegram".
- The agent beat shows a real MCP call to the Gris server on mainnet (`scripts/mcp-smoke.mjs --save`). It is a client calling the server, not a recorded chat, and the label on screen says so.

## Before rendering

- The voiceover in `voiceover.md` needs retiming to the new cut.
- Every scene label still says which data is live and which is example data.

## The launch film (video/launch)

- The film's numbers come from the chain at render time (`scripts/launch-data.mjs`): the record count, "None missed" (or the real number missed), "5 of 5 healthy now". I never type a count by hand. If I add the optional voice, its count matches the render.
- "It's already being deleted" and the 30-day countdown describe the countdown after a dropped record: bytes no longer recorded are deleted after `afterLastReferenceDays` (30) on relay1 to relay5. The film shows the rule's source on screen.
- The amber cells, the alert and the repair are the Nov 27 run of gris-test.txt. The film labels it "X Layer mainnet, Nov 27".
- The film does not mention paid watching. If a version ever does, it says "planned".

