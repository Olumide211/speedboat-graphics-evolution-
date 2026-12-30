#!/bin/bash
# ===== SECTION: QC pass on the final video =====
# Builds contact sheets (eras, portal transitions, aerial reveal and loop, stern nameplates)
# and runs the programmatic brightness / cut / loop-seam scan.
set -e
cd "$(dirname "$0")/.."
V=out/speedboat_graphics_evolution_16x9.mp4
mkdir -p qc/final
python3 scripts/qc.py sheet --video "$V" --frames 0,30,90,150,210,270,330,390,495,600 --out qc/final/sheet_eras.png --cols 5 --width 384
python3 scripts/qc.py sheet --video "$V" --frames 45,54,57,60,63,66,114,120,126,174,180,186,234,240,246,294,300,306,354,360,366,414,420,426 --out qc/final/sheet_portals.png --cols 6 --width 320
python3 scripts/qc.py sheet --video "$V" --frames 530,540,550,560,570,600,629,640,650,660,670,680,700,719 --out qc/final/sheet_aerial_loop.png --cols 5 --width 384
python3 scripts/qc.py scan --video "$V" --out qc/final/scan.json
# stern nameplate close-ups (lower-centre crop at full resolution)
for f in 0 90 150 210 270 330 390 495; do
  ffmpeg -v error -y -i "$V" -vf "select='eq(n\,$f)',crop=960:540:480:500" -vsync 0 -frames:v 1 "qc/final/stern_$f.png"
done
python3 scripts/qc.py sheet --stills qc/final --pattern 'stern_*.png' --out qc/final/sheet_stern.png --cols 4 --width 480
echo "QC pass written to qc/final"
