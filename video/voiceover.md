# Gris demo: voiceover

The plain text for ElevenLabs is `voiceover.txt`, one paragraph per scene. This file is the same text with the timing.

How it is written (from voiceover research, and ElevenLabs' own guidance on pacing):
- short spoken lines, one idea at a time, contractions, everyday words;
- narration that matches what is on screen at that moment;
- a calm, confident read, not a hype voice;
- pauses come from punctuation: full stops, and a "..." where a person would naturally stop. No em dashes and no SSML break tags (v3 and v4 voices ignore them).

Word rules: none of "know", "every", "each" or "nothing", including inside longer words. Checked by script.

To add the voice:
1. Generate each paragraph as its own file, with the same voice and settings for all eight. Generate a line twice and keep the better take if one sounds off.
2. Save them as `public/vo/<scene id>.mp3`, named exactly as the eight scene ids below, from `01-rules.mp3` to `07-end.mp3`.
3. Render with `--props='{"voice":true,"alertCapture":true,"repairCapture":true}'` once the step 2 captures are in `public/capture/`.

Total: 1:59. The limit is 2:30, and I keep it under 2:00.

## 01-rules (0:00 to 0:15)
On screen: the nodes' own deletion rules appear, then "30 days" takes the frame (live /v1/info).

> TapeRelay keeps your files on independent nodes. And those nodes run on a clock. If a node drops your record, it deletes the bytes thirty days later. No warning. No email. Just gone.

## 02-alert (0:15 to 0:41)
On screen: the alert sequence (placeholder until the step 2 capture).

> So I built Gris. Here's a test file, on three nodes, all healthy. Now relay2 drops its record. The bytes are still sitting there, so a quick check says it's fine. Gris doesn't buy it. It reads the signed records, spots the gap, and starts the countdown. Then it messages the owner, right inside their own TapeRelay app.

## 03-repair (0:41 to 0:57)
On screen: the repair (placeholder until the step 2 capture).

> Fixing it takes one signature. Gris asks relay2 to take the block back... then checks again. Green. No fee, no transaction. And the proof isn't my word. It's the nodes' own answers.

## 04-alive (0:57 to 1:13)
On screen: a share link pasted, the real timer, "Alive" (live).

> You don't have to own a file to check it. Paste any share link. No wallet, no sign-up. Gris asks the nodes for the file, and a few seconds later, you've got your answer. Alive.

## 04b-agent (1:13 to 1:18)
On screen: an agent asks Gris through MCP whether the link is alive: the real request and answer from a read-only run on mainnet.

> Agents can ask, too. Gris has a read-only MCP server.

## 05-network (1:18 to 1:37)
On screen: the network, the two single-node apps, then "what if relay1 goes down" (live).

> Then I looked at the whole network. Twenty-five TapeRelay apps. Most spread their files across two or three nodes. Two of them keep it all on relay1. If relay1 goes down, those two lose their files. One more node would fix that.

## 06-scorecard (1:37 to 1:56)
On screen: the mainnet scorecard and the circuit grade (live).

> And the nodes get a grade, around the clock. Not from me. From a circuit taped out on TapeOut, on X Layer. Gris sends five simple checks, and the circuit makes the call. Healthy, degraded, or down. Anyone can rerun it and get the same answer.

## 07-end (1:56 to 1:59)
On screen: the logo and the line, then a hard cut.

> Gris. The availability layer for decentralized storage.

