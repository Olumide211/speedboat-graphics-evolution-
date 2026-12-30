# REPORT — Speedboat Graphics Evolution (16:9)

## 1. Result

- Final film: `out/speedboat_graphics_evolution_16x9.mp4`
- Verified by ffprobe and a full decode: **PASS** (see section 4).
- 1920x1080, 30 fps, 720 frames, 24.00 s, H.264 yuv420p, fast-start MP4, **silent: one video stream, zero audio streams**.
- Built and rendered autonomously in Remotion + React Three Fiber; every asset is loaded locally through `staticFile()`.

## 2. Wall-clock

| | |
| --- | --- |
| Start | 2026-12-29T12:16:53Z |
| End | 2026-12-29T17:36:55Z |
| Command | `date -u +"%Y-%m-%dT%H:%M:%SZ"` (start saved to `.build_start_time.txt`, end read when this report was written) |

## 3. Environment and package versions

| | |
| --- | --- |
| Node.js | v22.19.0 |
| ffmpeg | ffmpeg version 5.1.9-0+deb12u1 Copyright (c) 2000-2026 the FFmpeg developers |
| Browser | Google Chrome for Testing 159.0.8154.6 |
| GL backend | `swangle` (`angle` and `swiftshader` cannot create a WebGL context in this GPU-less sandbox) |

| Package | Version |
| --- | --- |
| `@react-three/drei` | 10.7.9 |
| `@react-three/fiber` | 9.8.2 |
| `@react-three/postprocessing` | 3.2.3 |
| `@remotion/cli` | 4.0.552 |
| `@remotion/three` | 4.0.552 |
| `postprocessing` | 6.39.6 |
| `react` | 19.3.1 |
| `react-dom` | 19.3.1 |
| `remotion` | 4.0.552 |
| `three` | 0.187.0 |
| `@types/react` | 19.2.2 |
| `@types/react-dom` | 19.2.2 |
| `@types/three` | 0.187.0 |
| `pngjs` | 7.0.0 |
| `sharp` | 0.35.6 |
| `typescript` | 5.9.3 |

## 4. Exact ffprobe output of the final file

Command: `ffprobe -v error -count_frames -show_entries stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,nb_read_frames,duration:format=duration,size,format_name -of json <file>`

```json
{
 "streams": [
  {
   "index": 0,
   "codec_name": "h264",
   "codec_type": "video",
   "width": 1920,
   "height": 1080,
   "pix_fmt": "yuv420p",
   "r_frame_rate": "30/1",
   "duration": "24.000000",
   "nb_frames": "720",
   "nb_read_frames": "720"
  }
 ],
 "format": {
  "format_name": "mov,mp4,m4a,3gp,3g2,mj2",
  "duration": "24.000000",
  "size": "63636875"
 }
}
```

Streams (one line each):

```
{"index":0,"codec_name":"h264","codec_type":"video","width":1920,"height":1080,"pix_fmt":"yuv420p","r_frame_rate":"30/1","duration":"24.000000","nb_frames":"720","nb_read_frames":"720"}
```

Decode check: `ffmpeg -v error -i <file> -f null -` exited with code 0 and printed nothing.

## 5. Milestones and QC still paths

| Milestone | Evidence |
| --- | --- |
| M1 setup and asset check | `out/m1_asset_check.mp4` (1 s, 1920x1080, 30 frames, exit 0, 0 WebGL errors), `qc/m1/assetcheck_swangle.png` |
| M2 timeline and scene plan | `src/timeline.ts`, `notes/scene_plan.md`, `notes/scene_plan_numbers.md` |
| M3 2026 hero scene and decals | `qc/m3/hero_0000.png`, `qc/m3/hero_0030.png`, `qc/m3/hero_0495.png`, `qc/m3/stern.png` (stern close-up) |
| M4 earlier eras | `qc/m4/era_0090.png` (1976), `era_0150.png` (1983), `era_0210.png` (1990), `era_0270.png` (1997), `era_0330.png` (2004), `era_0390.png` (2014); re-rendered after fixes in `qc/m4b/` |
| M5 portal wipes | `qc/m5/wipe_0045.png`, `wipe_0060.png`, `wipe_0120.png`, `wipe_0180.png`, `wipe_0240.png`, `wipe_0300.png`, `wipe_0360.png`, `wipe_0420.png` |
| M6 aerial, loop, credit | `qc/m6/aerial_0540.png`, `0570`, `0600`, `0629`, `0630`, `0660`, `0690`, `0719` |
| M7 QC passes | `qc/final/` (contact sheets, brightness scan), `qc/determinism/` and `qc/determinism.log` (determinism, loop frame) |
| M8 final render | `out/segments/` (six 120-frame segments), `out/speedboat_graphics_evolution_16x9.mp4`, `out/ffprobe_final.json` |
| M9 report | this file |

## 6. Programmatic QC of the final file

- Brightness scan (320x180 luma, every frame): 720 frames, mean luma min 54.13 / max 144.66 / average 113.43.
- Black frames (mean < 3): none. White frames (mean > 238): none.
- Loop seam: frame 719 -> 0 difference 7.393 against 7.017 for 718 -> 719 (continuous: true).
- Frame-difference spikes (expected only at the designed portal wipes and the fast camera moves): none.
- Determinism: 5 comparisons, 5 pixel-identical (frames 0, 150, 495, 690 rendered twice in different orders, and the virtual frame 720 against frame 0). Evidence: qc/determinism.log.

## 7. Issues found and fixed

### M1 — setup and asset check
- No Google Drive connector exists in this environment (only Matrix media tools), so the seven files were
  downloaded directly from the public share link into `public/assets/`. Sizes match the manifest exactly.
- Dependency conflict: `postprocessing@6.39.6` requires `three < 0.188.0`; pinned three to 0.187.0.
- GL backend: `angle` and `swiftshader` cannot create a WebGL context in this GPU-less sandbox; `swangle` works.
- Test render `out/m1_asset_check.mp4`: 1920x1080, 30 fps, 30 frames, H.264, one video stream, no audio, exit code 0,
  zero WebGL errors.

### M2 — timeline and scene plan
- `src/timeline.ts` is the single source of truth (era timing, portal frames, wipe curve, HUD/credit/label fades,
  camera splines, boat attitude).
- `src/engine/river.ts`: closed Catmull-Rom circuit, 528 m, arc-length parameterised.
- `notes/scene_plan.md` + generated `notes/scene_plan_numbers.md`.

### M3 — 2026 hero scene and BREEZEOG decals
- First render showed the hero camera far too close: the outboard hid the second nameplate and the stern was cropped.
  Moved the hero pose to 11.2 m behind, 2.0 m to port, 2.5 m up, 28 deg lens.
- Portal membrane was invisible: its faces pointed away from the approaching camera (back-face culled). Made it double sided.
- Spray rendered as large soft blobs. Reduced droplet size, doubled the count, faded droplets near the lens.
- Wake was two solid stripes. Added foam noise breakup and reduced brightness.
- Per-vertex baked sun shadows looked polygonal. Replaced by a 512x512 sun-shadow height map (bilinear lookup).

### M4 — earlier eras
- Bug: `glitchAmountAt` returned 1 for every frame up to 540, so every portal showed static. Now only the first portal does.
- 1983: boat/sailboat/lighthouse wireframes too dense (bloomed into solid masses). Coarser clustering, lower bloom.
- 2014: overexposed (sail and sand clipped). Exposure 1.0 -> 0.6, ACES instead of AgX, no AO/DOF/mist.
- Props: each era's lighthouse and sailboat sat beside the boat mid-segment and were out of frame. Moved to the
  headland just before each exit arch; more pines near the banks.

### M5 / M6 — portal wipes, aerial reveal, loop
- Aerial camera was too close (near river below the frame, far wall above). Replaced by a lower, farther hold
  (camera about 175 m up, 225 m back, FOV 42) verified by projecting loop landmarks into the frame.
- Year labels moved to the top of the far canyon wall (retro eras) and above the island (2026).

### M5 — portal wipes (frames 45, 60, 120, 180, 240, 300, 360, 420)
- All seven transitions render: next era visible through the arch before the crossing, wipe covers about 97% of
  the frame at F with a luminous edge, old era only at the border, boat changes style at the same position.
- 1990 -> 1997 uses the lifebuoy ring as a circular wipe; the boat is half pixel-art, half low-poly at F.
- Edge band was too thick (0.5 m to 0.3 m). Exit-portal placeholders recoloured (1976 dark, 2014/2026 sky tinted).
- Misread: a white "lighthouse" in frame 180 was the voxelised sailboat seen end-on. The 1990 lighthouse is
  red-and-white striped (verified with a QC close-up camera). Sailboats are now turned broadside in the retro eras.

### M6 — aerial reveal, loop, credit (frames 540, 570, 600, 629, 630, 660, 690, 719)
- Bug: sector lookup used a terrain-only depth pre-pass, so tall objects near a boundary (the 2014 -> 2026 arch)
  were assigned to the neighbouring sector and vanished. Composite now compares each era's own depth buffer.
- Bug: sector index loop covered six arch angles, so the whole 2026 half was classified as sector 5.
- Labels: added a dark plate behind each year and a slight turn so the extrusion shows.

### Optimizations applied before the final render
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

### Determinism and loop-seam check (full resolution, PNG stills)
- Frames 0, 150, 495 and 690 rendered twice in different orders: pixel-identical (max abs diff 0).
- Virtual frame 720 (721-frame QC composition) vs frame 0: pixel-identical (max abs diff 0).
- Evidence: qc/determinism/*.png and qc/determinism.log.

### Final render and QC pass 1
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

### QC pass 2 (after the fix)
- Contact sheets, stern crops and the brightness scan were regenerated from the re-concatenated final file: all seven
  eras, all seven portal transitions, the aerial reveal, the loop ending and the credit behave as specified.
- Both nameplates are now visible on the 1976 and 1990 boats in the final footage.
- Determinism re-confirmed on the final source: frames 0 and 150 are pixel-identical to the earlier renders and frame
  210 (1990 boat after the fix) is pixel-identical across two renders.

## 8. Notes and limitations

- The sun: the HDRI sun sits about 2 degrees above the horizon. The directional light keeps the HDRI sun's azimuth but is raised to 10 degrees so that the low sun clears the outer bank and reaches the river; the sky dome is not tilted.
- Assets: no Google Drive connector exists in this environment, so the seven files were downloaded from the public share link; sizes match the manifest.
- The aerial hold crops the top of the far canyon wall; all seven year labels are inside the frame.
- The film is video-only by design. Music is expected to be added separately.

## 9. Asset attribution (from public/assets/ASSET_MANIFEST.md)

- "Sport Speedboat" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Sailboat" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Red and White Lighthouse" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- "Scots Pine" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0
- Poly Haven "Belfast Sunset (Pure Sky)" (https://polyhaven.com/a/belfast_sunset_puresky), CC0 1.0
- BREEZEOG stern nameplate, custom generated for Breeze, CC0 1.0
- CC BY 4.0: https://creativecommons.org/licenses/by/4.0/
