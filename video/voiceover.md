# Gris demo: voiceover

One block per scene, timed to the cut in `src/scenes.ts`. Each block fits its scene at a calm pace of about 2.5 words a second, with a short breath at the end.

To add the voice:
1. Generate each block in ElevenLabs as its own file. Use the same voice and settings for all eight.
2. Save the files as `public/vo/01-hook.mp3` to `public/vo/08-end.mp3`, named exactly as the scene ids below.
3. Render with the voice: `npx remotion render src/index.ts GrisDemo out/gris-demo.mp4 --props='{"voice":true}'`

If a line runs long, I change the scene's `dur` in `src/scenes.ts` rather than speeding up the voice.

Total: 2:02. The limit is 2:45, with a hard cap of 3:00.

---

## 01-hook (0:00 to 0:06, 6 s)
On screen: the hook line on black.

> This file could be gone in thirty days, and nothing would tell you.

## 02-rules (0:06 to 0:22, 16 s)
On screen: the risk countdowns for a real file, read live.

> TapeRelay keeps files on independent nodes, and it deletes on a timer. A package runs out. A record is dropped. An app goes over its space. Every rule starts a countdown, and nobody is watching it.

## 03-warned (0:22 to 0:38, 16.4 s)
On screen: the alert timeline, then a zoom into the phone. Labelled as example data.

> Gris watches. Every round, it checks every block on every node. When relay2 stops recording a block, the owner gets a message in their own TapeRelay app. Thirty days before the copy is gone.

## 04-repair (0:38 to 0:54, 15.5 s)
On screen: the repair and the nodes' answers. Labelled as example data.

> Repair takes one signature. Gris asks the node to record the block again, then checks. The proof is not Gris's word. It is the nodes' own answers. No fee, and no transaction.

## 05-stranger (0:54 to 1:09, 15.6 s)
On screen: a share link pasted into the checker, a real-time counter, and "Alive". Live.

> You don't have to own a file to check it. Paste any share link. No wallet. Gris lists every block and asks every node. Alive: every copy, every byte.

## 06-network (1:09 to 1:34, 25 s)
On screen: the network map and "what if relay1 goes down". Live.

> Then it looks at the whole network. Twenty-five TapeRelay apps. Most spread their files over two or three nodes. Two keep every copy on relay1. If relay1 goes down, those two apps lose their files. One more node in their discovery file fixes it.

## 07-scorecard (1:34 to 1:58, 24 s)
On screen: the node scorecard. Labelled as a local fork of X Layer mainnet.

> Every round, every node gets a grade. Not from Gris: from a circuit taped out on TapeOut, on X Layer. The watcher sends five check bits, and the circuit decides: healthy, degraded or down. Anyone can rerun it and get the same answer.

## 08-end (1:58 to 2:02, 3.5 s)
On screen: the logo and the line. Hard cut, no music tail.

> Gris. The availability layer for decentralized storage.
