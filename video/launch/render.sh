#!/usr/bin/env bash
# Renders the launch film. Local (WSL Ubuntu), from video/:  ./launch/render.sh
# 1. reads the live scorecard numbers (read-only), 2. renders 16:9, 4:5, the 6 s loop and the poster,
# 3. makes half-size previews. Output goes to video/out/launch/ (not committed).
# X (docs.x.com media best practices): H.264 High profile, yuv420p, 30 fps, video bitrate at least 5,000 kbps.
# I render at 16 Mbps. Optional audio: put music.mp3 and/or voice.mp3 in public/launch/ and set MUSIC=1 / VOICE=1.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=out/launch; mkdir -p "$OUT"
(cd .. && node --import tsx scripts/launch-data.mjs)
[ -f public/capture/nov27/07-telegram-alert.jpg ] || { echo "Missing public/capture/nov27/: unzip gris-capture.zip there first (video/launch/README.md)."; exit 1; }
flag() { [ -n "${1:-}" ] && echo true || echo false; }
PROPS="{\"music\":$(flag "${MUSIC:-}"),\"voice\":$(flag "${VOICE:-}")}"
export GRIS_FIXED_BITRATE=1
R="npx remotion render launch/index.ts"
FLAGS="--codec=h264 --pixel-format=yuv420p --video-bitrate=16M --audio-codec=aac --audio-bitrate=192k"
$R GrisLaunch   "$OUT/gris-launch-16x9.mp4" $FLAGS --props="$PROPS"
$R GrisLaunch45 "$OUT/gris-launch-4x5.mp4"  $FLAGS --props="$PROPS"
$R GrisLoop     "$OUT/gris-loop-6s.mp4"     $FLAGS
npx remotion still launch/index.ts GrisLaunch "$OUT/gris-poster-1600x900.png" --frame=96 --scale=0.8333333333
for f in gris-launch-16x9 gris-launch-4x5; do
  ffmpeg -loglevel error -y -i "$OUT/$f.mp4" -vf "scale=iw/2:ih/2" -c:v libx264 -profile:v high -pix_fmt yuv420p -b:v 5M -c:a copy "$OUT/$f-half.mp4"
done
for f in "$OUT"/*.mp4; do printf '%s  ' "$f"; ffprobe -v error -select_streams v:0 -show_entries stream=profile,pix_fmt,width,height,r_frame_rate,bit_rate -show_entries format=duration,size -of compact=p=0:nk=1 "$f" | tr '\n' ' '; echo; done
