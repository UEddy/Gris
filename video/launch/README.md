# Gris launch film

A 48-second launch film for X, separate from the demo video. It is built to work muted, because X autoplays without sound: the meaning is carried by the type on screen. Voice and music are optional slots.

## What is real

There is no stock footage, and no number is typed in by hand:
- **The coverage map, the amber cells and the repair:** the Nov 27 mainnet run of `gris-test.txt` on relay2, relay5 and relay1. relay2's records were released, the signed check found the gap, the alert went out, and one signature repaired it. The lines on screen are the dashboard's own words from that run (gris-capture.zip).
- **The alert:** my screenshot of the real Telegram alert, cropped to the message.
- **"30 days":** the nodes' own rule, `afterLastReferenceDays`, read from `/v1/info` on relay1 to relay5 (`public/capture/rules.json`).
- **25 apps, 2 on one node:** `data/network-map.json`.
- **The scorecard:** the strips, the record count, "None missed" and "5 of 5 healthy now" are read from X Layer by `scripts/launch-data.mjs` right before rendering (`public/launch/data.json`). If an epoch is ever missed, the film says how many instead of "None missed".
- **The UI plates behind the type:** screenshots of the live dashboard (`public/launch/ui-*.png`) and of the Nov 27 run.

## Formats

| Output | Size | Use |
|---|---|---|
| `gris-launch-16x9.mp4` | 1920x1080, 30 fps, 47.9 s | the post |
| `gris-loop-6s.mp4` | 1920x1080, 30 fps, 6 s | replies; the last frame matches the first |
| `gris-poster-1600x900.png` | 1600x900 | the post's poster frame |
| `gris-launch-16x9-half.mp4` | 960x540 | preview |

Encoding follows X's media best practices on docs.x.com:
- H.264 High profile, yuv420p, progressive;
- 30 fps (X allows up to 60);
- the video bitrate is 16 Mbps (X asks for at least 5,000 kbps);
- AAC LC at 192 kbps when there is audio.

A 48-second file is far under X's size limits (8 GB, or 16 GB with Premium). Two notes from the same docs:
- X plays 1080p only for subscribed accounts; others get 720p.
- The API docs list a maximum of 1280x1024 for uploads through the API. I post from the X app, which takes 1920x1080.

## Render

Local (WSL Ubuntu), from `video/`:

```bash
npm ci
mkdir -p public/capture/nov27 && unzip -j ~/gris-capture.zip -d public/capture/nov27   # the Nov 27 screenshots
./launch/render.sh                                                                        # everything, into out/launch/
```

With audio:
- the voice: one ElevenLabs v4 take of `launch/voiceover.v4.txt`, cut per scene with `./split-voice.sh launch/vo-cuts.json <take.mp3> public/launch/vo`;
- the clock line, retaken so "Storage" is said properly: `GAIN_DB=0.4 ./split-voice.sh launch/vo-cuts-clock-retake.json <retake.m4a> public/launch/vo`, run after the first one;
- music: `public/launch/music.mp3`, a bed I make in ElevenLabs Music, or a licensed track;
- then `KEEP_DATA=1 VOICE=1 ./launch/render.sh`, adding `MUSIC=1` when there is music. `KEEP_DATA=1` keeps the record count in `public/launch/data.json` (58, read at 15:00 UTC on Nov 27) so the number on screen matches the voice. A new take with the current count can drop it.

No audio file is in the repo. The scenes are timed to that take: the type lands with the words, and the film cuts to black right after the last one.

The fonts ship in `public/launch/fonts/` (OFL, subset), so the render needs no network except for the scorecard read.

## Optional voiceover

The film works muted. If I add a voice, this is the text, one line per scene. It follows the same word rules as the demo: none of "know", "every", "each" or "nothing", no em dashes. The record count must match the number on screen at render time; `public/launch/data.json` has it.

```
Your file is still online. But it's already being deleted.
Storage nodes delete on a clock. Thirty days. And nobody tells you.
Gris sees it. The owner signs once, Gris reads the records, and the alert lands.
One signature. The copy is back.
Twenty-five apps keep their files on TapeRelay. Two of them live on one node.
Graded on chain, by a circuit taped out on TapeOut, on X Layer. Fifty-eight hourly records. None missed.
Gris. The availability layer for decentralized storage.
```
