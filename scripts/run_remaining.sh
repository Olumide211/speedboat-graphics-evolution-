#!/bin/bash
# ===== SECTION: remaining render work =====
# Waits for the first worker (segments 3 and 5), renders segments 0, 1, 2 and 4 one after
# another (a second worker in parallel gives no gain: one software-GPU process already uses
# both cores), then concatenates without re-encoding and verifies with ffprobe.
cd "$(dirname "$0")/.." || exit 1
while pgrep -f 'render_final.mjs --segments 3,5' > /dev/null; do sleep 5; done
echo "worker A finished $(date -u +%H:%M:%SZ)" >> qc/final/render_driver.log
node scripts/render_final.mjs --segments 0,1,2,4 --no-concat > qc/final/render_worker_b.log 2>&1
RB=$?
echo "worker B exit $RB $(date -u +%H:%M:%SZ)" >> qc/final/render_driver.log
node scripts/render_final.mjs --concat-only > qc/final/render_concat.log 2>&1
RC=$?
echo "concat exit $RC $(date -u +%H:%M:%SZ)" >> qc/final/render_driver.log
exit $RC
