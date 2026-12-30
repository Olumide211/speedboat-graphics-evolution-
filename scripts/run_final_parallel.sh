#!/bin/bash
# ===== SECTION: parallel final render driver =====
# The software GPU process is effectively single-threaded in this sandbox, so the six 120-frame
# segments are rendered by two worker processes at once (memory use is about 1.2 GB each).
# Worker A: segments 3, 5 (frames 360-479, 600-719). Worker B: segments 0, 1, 2, 4.
# Afterwards the segments are concatenated without re-encoding and verified with ffprobe.
cd "$(dirname "$0")/.." || exit 1
mkdir -p out/segments qc/final
echo "driver start $(date -u +%H:%M:%SZ)" > qc/final/render_driver.log
node scripts/render_final.mjs --segments 3,5 --no-concat > qc/final/render_worker_a.log 2>&1 &
A=$!
node scripts/render_final.mjs --segments 0,1,2,4 --no-concat > qc/final/render_worker_b.log 2>&1 &
B=$!
wait $A
RA=$?
wait $B
RB=$?
echo "workers done a=$RA b=$RB $(date -u +%H:%M:%SZ)" >> qc/final/render_driver.log
if [ $RA -ne 0 ] || [ $RB -ne 0 ]; then
  echo "a render worker failed" >> qc/final/render_driver.log
  exit 1
fi
node scripts/render_final.mjs --concat-only > qc/final/render_concat.log 2>&1
RC=$?
echo "concat exit $RC $(date -u +%H:%M:%SZ)" >> qc/final/render_driver.log
exit $RC
