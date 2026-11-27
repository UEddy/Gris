# Gris launch film

A 46-second launch film for X, separate from the demo video. It is built to work muted, because X autoplays without sound: the meaning is carried by the type on screen. Voice and music are optional slots.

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
| `gris-launch-16x9.mp4` | 1920x1080, 30 fps, 46 s | X, desktop |
| `gris-launch-4x5.mp4` | 1080x1350, 30 fps, 46 s | X mobile feed |
| `gris-loop-6s.mp4` | 1920x1080, 30 fps, 6 s | replies; the last frame matches the first |
| `gris-poster-1600x900.png` | 1600x900 | the post's poster frame |
| `*-half.mp4` | half size | previews |

Encoding follows X's media best practices on docs.x.com:
- H.264 High profile, yuv420p, progressive;
- 30 fps (X allows up to 60);
- the video bitrate is 16 Mbps (X asks for at least 5,000 kbps);
- AAC LC at 192 kbps when there is audio.

A 46-second file is far under X's size limits (8 GB, or 16 GB with Premium). Two notes from the same docs:
- X plays 1080p only for subscribed accounts; others get 720p.
- The API docs list a maximum of 1280x1024. The 4:5 file is 1080x1350, so if an upload through the API refuses it, I post it from the X app instead.

## Render

Local (WSL Ubuntu), from `video/`:

```bash
npm ci
mkdir -p public/capture/nov27 && unzip -j ~/gris-capture.zip -d public/capture/nov27   # the Nov 27 screenshots
./launch/render.sh                                                                        # everything, into out/launch/
```

With audio: save `music.mp3` (the music bed I make in ElevenLabs Music, or a licensed track) and/or `voice.mp3` in `public/launch/`, then run `MUSIC=1 VOICE=1 ./launch/render.sh`. No audio file is in the repo.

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
