# Build log — Speedboat Graphics Evolution (16:9)

Wall-clock start: 2026-12-29T12:16:53Z (recorded with `date -u` into `.build_start_time.txt`).

## M1 — setup and asset check
- No Google Drive connector exists in this environment (only Matrix media tools), so the seven files were
  downloaded directly from the public share link into `public/assets/`. Sizes match the manifest exactly.
- Dependency conflict: `postprocessing@6.39.6` requires `three < 0.188.0`; pinned three to 0.187.0.
- GL backend: `angle` and `swiftshader` cannot create a WebGL context in this GPU-less sandbox; `swangle` works.
- Test render `out/m1_asset_check.mp4`: 1920x1080, 30 fps, 30 frames, H.264, one video stream, no audio, exit code 0,
  zero WebGL errors.

## M2 — timeline and scene plan
- `src/timeline.ts` is the single source of truth (era timing, portal frames, wipe curve, HUD/credit/label fades,
  camera splines, boat attitude).
- `src/engine/river.ts`: closed Catmull-Rom circuit, 528 m, arc-length parameterised.
- `notes/scene_plan.md` + generated `notes/scene_plan_numbers.md`.

## M3 — 2026 hero scene and BREEZEOG decals
- First render showed the hero camera far too close: the outboard hid the second nameplate and the stern was cropped.
  Moved the hero pose to 11.2 m behind, 2.0 m to port, 2.5 m up, 28 deg lens.
- Portal membrane was invisible: its faces pointed away from the approaching camera (back-face culled). Made it double sided.
- Spray rendered as large soft blobs. Reduced droplet size, doubled the count, faded droplets near the lens.
- Wake was two solid stripes. Added foam noise breakup and reduced brightness.
- Per-vertex baked sun shadows looked polygonal. Replaced by a 512x512 sun-shadow height map (bilinear lookup).

## M4 — earlier eras
- Bug: `glitchAmountAt` returned 1 for every frame up to 540, so every portal showed static. Now only the first portal does.
- 1983: boat/sailboat/lighthouse wireframes too dense (bloomed into solid masses). Coarser clustering, lower bloom.
- 2014: overexposed (sail and sand clipped). Exposure 1.0 -> 0.6, ACES instead of AgX, no AO/DOF/mist.
- Props: each era's lighthouse and sailboat sat beside the boat mid-segment and were out of frame. Moved to the
  headland just before each exit arch; more pines near the banks.

## M5 / M6 — portal wipes, aerial reveal, loop
- Aerial camera was too close (near river below the frame, far wall above). Replaced by a lower, farther hold
  (camera about 175 m up, 225 m back, FOV 42) verified by projecting loop landmarks into the frame.
- Year labels moved to the top of the far canyon wall (retro eras) and above the island (2026).

## M5 — portal wipes (frames 45, 60, 120, 180, 240, 300, 360, 420)
- All seven transitions render: next era visible through the arch before the crossing, wipe covers about 97% of
  the frame at F with a luminous edge, old era only at the border, boat changes style at the same position.
- 1990 -> 1997 uses the lifebuoy ring as a circular wipe; the boat is half pixel-art, half low-poly at F.
- Edge band was too thick (0.5 m to 0.3 m). Exit-portal placeholders recoloured (1976 dark, 2014/2026 sky tinted).
- Misread: a white "lighthouse" in frame 180 was the voxelised sailboat seen end-on. The 1990 lighthouse is
  red-and-white striped (verified with a QC close-up camera). Sailboats are now turned broadside in the retro eras.

## M6 — aerial reveal, loop, credit (frames 540, 570, 600, 629, 630, 660, 690, 719)
- Bug: sector lookup used a terrain-only depth pre-pass, so tall objects near a boundary (the 2014 -> 2026 arch)
  were assigned to the neighbouring sector and vanished. Composite now compares each era's own depth buffer.
- Bug: sector index loop covered six arch angles, so the whole 2026 half was classified as sector 5.
- Labels: added a dark plate behind each year and a slight turn so the extrusion shows.

## Optimizations applied before the final render
- Steady-state software-GPU cost per frame (full resolution): 2026 hero 16.9 s, 2014 16.9 s, 2004 12.3 s, 1997 4.6 s,
  1976 3.0 s, 1990 1.2 s, aerial 11.4 s. JavaScript time is negligible; the GPU process used only about 77% of one core.
- 4x MSAA on the modern eras replaced by FXAA in the compositor (sampling cost, reduced first as the brief asks).
- Rock material moved to Lambert lighting with one detail-normal octave; shadow map 2048 -> 1024 with fewer casters;
  far-LOD pines coarsened (they were more expensive than the full-detail trees); boulders lowered from 1280 to 320 triangles.
- Depth-of-field mix folded into the final pass; sky drawn after opaque geometry; water and rock lookups trimmed.
- Aerial chunk pass skips the shadow map, ambient occlusion, mist and depth of field.
- Result: 2026 hero frame 16.9 s -> about 11 s. The film is rendered by two worker processes in parallel
  (segments 3 and 5; segments 0, 1, 2 and 4), then concatenated without re-encoding.
- Removed: all temporary profiling toggles and the micro-benchmark.

## Determinism and loop-seam check (full resolution, PNG stills)
- Frames 0, 150, 495 and 690 rendered twice in different orders: pixel-identical (max abs diff 0).
- Virtual frame 720 (721-frame QC composition) vs frame 0: pixel-identical (max abs diff 0).
- Evidence: qc/determinism/*.png and qc/determinism.log.

## Final render and QC pass 1
- Final render: six 120-frame segments (first attempt with two workers in parallel gave no gain and was switched to
  sequential), concatenated without re-encoding. Verified: 1920x1080, 30 fps, 720 frames, 24.000 s, 1 video stream, 0 audio.
- Scan: no black or white frames, no cut-like spikes, loop seam 719 -> 0 difference 7.39 against 7.02 for 718 -> 719.
- Determinism: frames 0, 150, 495, 690 rendered twice in different orders are pixel-identical; virtual frame 720 is
  pixel-identical to frame 0.
- Defect found in pass 1: the nameplates were hidden on the 1976 and 1990 boats. The blocky boat's sloping upper
  transom becomes an extra voxel layer about 30 cm deep, which swallowed the plates. Fixed by carving that layer away in
  the two nameplate areas (verified with stern close-ups), then re-rendering segments 0 and 1, the only segments that
  contain those boats (the aerial passes render no retro boats).
- Known limitation: at the 480x270 internal resolution of 1990 the nameplate is only about 22 px wide in the chase view,
  so it reads as a pixel badge rather than legible letters; it is legible in the close-up.

## QC pass 2 (after the fix)
- Contact sheets, stern crops and the brightness scan were regenerated from the re-concatenated final file: all seven
  eras, all seven portal transitions, the aerial reveal, the loop ending and the credit behave as specified.
- Both nameplates are now visible on the 1976 and 1990 boats in the final footage.
- Determinism re-confirmed on the final source: frames 0 and 150 are pixel-identical to the earlier renders and frame
  210 (1990 boat after the fix) is pixel-identical across two renders.
