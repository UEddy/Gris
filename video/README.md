# Gris demo video

A draft of the demo, made with Remotion (4.0.546, pinned) from real recordings of the local dashboard. Remotion is free for individuals.

What is real in it:
- The share-link check, the deletion countdowns and the network map are live: real TapeRelay nodes and real X Layer reads, filmed in a browser.
- The scorecard is read from a local fork of X Layer mainnet, because the scorecard is not deployed yet. The video labels it.
- The alert timeline and the repair are the dashboard's own example data, because signed checks are not switched on yet. The video labels them too.

The cut is in `src/scenes.ts`. The voiceover, timed scene by scene, is in `voiceover.md`.

Local (WSL Ubuntu), from `video/`:

```bash
npm ci --ignore-scripts
# 1. Serve the dashboard (from the repo root): npm run build:web && npm run serve:web
# 2. For the scorecard: run contracts/script/fork-rehearsal.sh and a few watcher epochs on the fork
FORK_SC=0x<fork scorecard> node capture.cjs        # films the five clips into public/capture/
npx remotion studio                                  # preview and adjust
npx remotion render src/index.ts GrisDemo out/gris-demo.mp4
npx remotion render src/index.ts GrisDemo out/gris-demo.mp4 --props='{"voice":true}'   # once public/vo/*.mp3 exist
```

Captures, voice files and renders stay out of git.
