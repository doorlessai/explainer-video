#!/bin/bash
# Renders film segments 4 at a time, joins them, adds out/mix.wav. Usage: ./render.sh
set -e; cd "$(dirname "$0")"; mkdir -p out/seg; rm -f out/seg/*
cat > out/one.mjs <<'JS'
import { renderExplainer } from "../../../core/render/render-video.mjs";
const [i, a, n] = process.argv.slice(2).map(Number);
await renderExplainer({ target: "index.html", startTime: a / 30, duration: n / 30, fps: 30, outMp4: `out/seg/${String(i).padStart(2, "0")}.mp4` }); console.log("segment", i, "done");
JS
N=$(node --input-type=module -e "import fs from 'fs'; const a=JSON.parse(fs.readFileSync('clock_now.js','utf8').replace('export default ','').replace(';','')); console.log(Math.round((a.at(-1)+.6+3.6)*30))")
K=12; S=$(( (N + K - 1) / K ))
for i in $(seq 0 $((K-1))); do a=$((i*S)); n=$S; [ $((a+n)) -gt $N ] && n=$((N-a)); echo "$i $a $n"; done | xargs -P 4 -L 1 node out/one.mjs
for f in out/seg/*.mp4; do echo "file 'seg/$(basename $f)'"; done > out/list.txt
ffmpeg -v error -y -f concat -safe 0 -i out/list.txt -i out/mix.wav -c:v copy -c:a aac -b:a 192k -shortest -movflags +faststart out/hawai-jahaz-hindi-viraj.mp4
rm -rf out/seg out/list.txt out/one.mjs; ls -la out
