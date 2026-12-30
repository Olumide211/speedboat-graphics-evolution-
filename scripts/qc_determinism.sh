#!/bin/bash
# ===== SECTION: determinism and loop-seam check =====
# Renders the same frames twice in different orders, plus the virtual loop frame 720, and
# compares the PNGs pixel by pixel. Usage: bash scripts/qc_determinism.sh
set -e
cd "$(dirname "$0")/.."
mkdir -p qc/determinism
node scripts/render.mjs still SpeedboatEvolution qc/determinism/a.png --frames 495,150,0,690
node scripts/render.mjs still SpeedboatEvolution qc/determinism/b.png --frames 0,690,495,150
node scripts/render.mjs still SpeedboatEvolutionLoopCheck qc/determinism/loop.png --frames 720
for f in 0000 0150 0495 0690; do
  echo "== frame $f: first render vs second render (different order)"
  python3 scripts/qc.py compare "qc/determinism/a_$f.png" "qc/determinism/b_$f.png"
done
echo "== virtual frame 720 vs frame 0"
python3 scripts/qc.py compare qc/determinism/loop.png qc/determinism/a_0000.png
