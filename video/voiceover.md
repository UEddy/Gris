# Gris demo: voiceover

The plain text for ElevenLabs is `voiceover.txt`, one paragraph per scene. This file is the same text with the timing.

How it is written (from voiceover research, and ElevenLabs' own guidance on pacing):
- short spoken lines, one idea at a time, contractions, everyday words;
- narration that matches what is on screen at that moment;
- a calm, confident read, not a hype voice;
- pauses come from punctuation: full stops, and a "..." where a person would naturally stop. No em dashes and no SSML break tags (v3 and v4 voices ignore them).

Word rules: none of "know", "every", "each" or "nothing", including inside longer words. Checked by script.

To add the voice: I generated one take of `voiceover.v4.txt` (ElevenLabs v4, audio tags) and cut it per scene with `./split-voice.sh vo-cuts.json <take.mp3> public/vo` at the word times in `vo-cuts.json`. Or, by hand:
1. Generate each paragraph as its own file, with the same voice and settings for all nine. Generate a line twice and keep the better take if one sounds off.
2. Save them as `public/vo/<scene id>.mp3`, named exactly as the nine scene ids below, from `01-rules.mp3` to `07-end.mp3`.
3. Render with `--props='{"voice":true}'`. The alert and repair scenes need the Nov 27 screenshots in `public/capture/nov27/` (from gris-capture.zip).

Total: 2:18. The limit is 2:30.

## 01-rules (0:00 to 0:15)
On screen: the nodes' own deletion rules appear, then "30 days" takes the frame (live /v1/info).

> TapeRelay keeps your files on independent nodes. And those nodes run on a clock. If a node drops your record, it deletes the bytes thirty days later. No warning. No email. Just gone.

## 02-alert (0:15 to 0:43)
On screen: the mainnet run of Nov 27, from my screenshots: the check of gris-test.txt, all three nodes recording, relay2's records gone, Thin with relay2 amber, then the real Telegram alert (live).

> So I built Gris. Here's a test file, on three nodes, all healthy. Now relay2 drops its record. The bytes are still sitting there, so a quick check says it's fine. Gris doesn't buy it. The owner's signed check reads the records, spots the gap, and starts the countdown. Then it alerts the owner, inside their own TapeRelay app. Here's the same alert on my Telegram.

## 03-repair (0:43 to 0:59)
On screen: the same run: the repair section, "relay2: 3 claimed back", "Checked again", then Alive and the healthy coverage map (live).

> Fixing it takes one signature. Gris asks relay2 to take the block back... then checks again. Green. No fee, no transaction. And the proof isn't my word. It's the nodes' own answers.

## 04-alive (0:59 to 1:15)
On screen: a share link pasted, the real timer, "Alive" (live).

> You don't have to own a file to check it. Paste any share link. No wallet, no sign-up. Gris asks the nodes for the file, and a few seconds later, you've got your answer. Alive.

## 04b-agent (1:15 to 1:20)
On screen: an agent asks Gris through MCP whether the link is alive: the real request and answer from a read-only run on mainnet.

> Agents can ask, too. Gris has a read-only MCP server.

## 05-network (1:20 to 1:44)
On screen: the network, the two single-node apps, "what if relay1 goes down", then back to the two apps (live).

> Then I looked at the whole network. Twenty-five TapeRelay apps. Most spread their files across two or three nodes. Two of them keep it all on relay1. If relay1 goes down, those two go dark. One more node would fix that. Builders like these two are who I made Gris for, along with their agents.

## 06-scorecard (1:44 to 2:03)
On screen: the mainnet scorecard and the circuit grade (live).

> And the nodes get a grade, around the clock. Not from me. From a circuit taped out on TapeOut, on X Layer. Gris sends five simple checks, and the circuit makes the call. Healthy, degraded, or down. Anyone can rerun it and get the same answer.

## 06b-model (2:03 to 2:14)
On screen: the business model. Checking a link: free, forever (live). Watching a file: per file, per month, in USD₮0 on X Layer via x402 (features live and free today, payment planned). Node operators: a public badge (planned).

> Checking a link stays free, forever. Watching your files, with alerts and repair, will cost a small fee per file, per month, paid in stablecoin on X Layer.

## 07-end (2:14 to 2:18)
On screen: the logo and the line, then a hard cut.

> Gris. The availability layer for decentralized storage.
