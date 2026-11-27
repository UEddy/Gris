#!/usr/bin/env bash
# Cuts one ElevenLabs take into one clip per scene, at the times in a cuts file.
# Local (WSL Ubuntu), from video/:
#   ./split-voice.sh vo-cuts.json        <demo take.mp3>    public/vo
#   ./split-voice.sh launch/vo-cuts.json <launch take.mp3>  public/launch/vo
# Loudness is evened to -16 LUFS (true peak -1.5 dB) on the whole take first (a take of one short line can land
# a little quieter; GAIN_DB adds gain to every clip it cuts), then each clip gets a short fade in
# and out so no cut clicks. Needs ffmpeg and python3. The clips are not committed (my own voice takes).
set -euo pipefail
cuts=$1 take=$2 out=$3
mkdir -p "$out"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
ffmpeg -loglevel error -y -i "$take" -af loudnorm=I=-16:TP=-1.5:LRA=11 -ar 44100 -ac 1 "$tmp/norm.wav"
python3 -c 'import json,sys; [print(k, a, b) for k,(a,b) in json.load(open(sys.argv[1]))["cuts"].items()]' "$cuts" | while read -r id a b; do
  len=$(python3 -c "print(round($b - $a, 3))")
  fo=$(python3 -c "print(round(max(0, $len - 0.08), 3))")
  ffmpeg -nostdin -loglevel error -y -ss "$a" -to "$b" -i "$tmp/norm.wav" -af "volume=${GAIN_DB:-0}dB,alimiter=limit=0.84,afade=t=in:d=0.02,afade=t=out:st=$fo:d=0.08" -c:a libmp3lame -b:a 192k "$out/$id.mp3"
  printf '%-14s %6.2f s\n' "$id" "$len"
done
