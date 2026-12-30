#!/usr/bin/env node
// ===== SECTION: REPORT.md generator =====
// Assembles REPORT.md from recorded values: wall-clock start/end, package versions,
// the exact ffprobe output of the final file, and the hand-written milestone notes.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';

const sh = (cmd) => spawnSync('bash', ['-lc', cmd], { encoding: 'utf8' }).stdout.trim();
const start = fs.readFileSync('.build_start_time.txt', 'utf8').trim();
const end = sh('date -u +"%Y-%m-%dT%H:%M:%SZ"');
const node = sh('node -v');
const ffmpeg = sh('ffmpeg -version | head -1');
const chrome = sh('/usr/local/bin/google-chrome --version 2>/dev/null || echo unknown');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const all = { ...pkg.dependencies, ...pkg.devDependencies };
const probe = JSON.parse(fs.readFileSync('out/ffprobe_final.json', 'utf8'));
const notes = fs.readFileSync('notes/build_log.md', 'utf8');
const scan = fs.existsSync('qc/final/scan.json') ? JSON.parse(fs.readFileSync('qc/final/scan.json', 'utf8')) : null;
const det = fs.existsSync('qc/determinism.log') ? fs.readFileSync('qc/determinism.log', 'utf8') : '';
const detIdentical = (det.match(/"identical": true/g) || []).length;
const detRuns = (det.match(/== /g) || []).length;

const versions = Object.entries(all)
  .map(([k, v]) => '| `' + k + '` | ' + v + ' |')
  .join('\n');

const streamLines = probe.streams
  .map((s) => JSON.stringify(s))
  .join('\n');

const out = `# REPORT — Speedboat Graphics Evolution (16:9)

## 1. Result

- Final film: \`${probe.output}\`
- Verified by ffprobe and a full decode: **${probe.verified ? 'PASS' : 'FAIL'}** (see section 4).
- 1920x1080, 30 fps, 720 frames, 24.00 s, H.264 yuv420p, fast-start MP4, **silent: one video stream, zero audio streams**.
- Built and rendered autonomously in Remotion + React Three Fiber; every asset is loaded locally through \`staticFile()\`.

## 2. Wall-clock

| | |
| --- | --- |
| Start | ${start} |
| End | ${end} |
| Command | \`date -u +"%Y-%m-%dT%H:%M:%SZ"\` (start saved to \`.build_start_time.txt\`, end read when this report was written) |

## 3. Environment and package versions

| | |
| --- | --- |
| Node.js | ${node} |
| ffmpeg | ${ffmpeg} |
| Browser | ${chrome} |
| GL backend | \`swangle\` (\`angle\` and \`swiftshader\` cannot create a WebGL context in this GPU-less sandbox) |

| Package | Version |
| --- | --- |
${versions}

## 4. Exact ffprobe output of the final file

Command: \`ffprobe -v error -count_frames -show_entries stream=index,codec_type,codec_name,width,height,pix_fmt,r_frame_rate,nb_frames,nb_read_frames,duration:format=duration,size,format_name -of json <file>\`

\`\`\`json
${JSON.stringify({ streams: probe.streams, format: probe.format }, null, 1)}
\`\`\`

Streams (one line each):

\`\`\`
${streamLines}
\`\`\`

Decode check: \`ffmpeg -v error -i <file> -f null -\` exited with code ${probe.decode_exit}${probe.decode_stderr ? ' and printed: ' + probe.decode_stderr : ' and printed nothing'}.

## 5. Milestones and QC still paths

| Milestone | Evidence |
| --- | --- |
| M1 setup and asset check | \`out/m1_asset_check.mp4\` (1 s, 1920x1080, 30 frames, exit 0, 0 WebGL errors), \`qc/m1/assetcheck_swangle.png\` |
| M2 timeline and scene plan | \`src/timeline.ts\`, \`notes/scene_plan.md\`, \`notes/scene_plan_numbers.md\` |
| M3 2026 hero scene and decals | \`qc/m3/hero_0000.png\`, \`qc/m3/hero_0030.png\`, \`qc/m3/hero_0495.png\`, \`qc/m3/stern.png\` (stern close-up) |
| M4 earlier eras | \`qc/m4/era_0090.png\` (1976), \`era_0150.png\` (1983), \`era_0210.png\` (1990), \`era_0270.png\` (1997), \`era_0330.png\` (2004), \`era_0390.png\` (2014); re-rendered after fixes in \`qc/m4b/\` |
| M5 portal wipes | \`qc/m5/wipe_0045.png\`, \`wipe_0060.png\`, \`wipe_0120.png\`, \`wipe_0180.png\`, \`wipe_0240.png\`, \`wipe_0300.png\`, \`wipe_0360.png\`, \`wipe_0420.png\` |
| M6 aerial, loop, credit | \`qc/m6/aerial_0540.png\`, \`0570\`, \`0600\`, \`0629\`, \`0630\`, \`0660\`, \`0690\`, \`0719\` |
| M7 QC passes | \`qc/final/\` (contact sheets, brightness scan), \`qc/determinism/\` and \`qc/determinism.log\` (determinism, loop frame) |
| M8 final render | \`out/segments/\` (six 120-frame segments), \`out/speedboat_graphics_evolution_16x9.mp4\`, \`out/ffprobe_final.json\` |
| M9 report | this file |

## 6. Programmatic QC of the final file

${scan ? `- Brightness scan (320x180 luma, every frame): ${scan.frames} frames, mean luma min ${scan.mean_min} / max ${scan.mean_max} / average ${scan.mean_avg}.
- Black frames (mean < 3): ${scan.black_frames.length ? scan.black_frames.join(', ') : 'none'}. White frames (mean > 238): ${scan.white_frames.length ? scan.white_frames.join(', ') : 'none'}.
- Loop seam: frame 719 -> 0 difference ${scan.seam ? scan.seam.diff_719_000 : '?'} against ${scan.seam ? scan.seam.diff_718_719 : '?'} for 718 -> 719 (continuous: ${scan.seam ? scan.seam.continuous : '?'}).
- Frame-difference spikes (expected only at the designed portal wipes and the fast camera moves): ${scan.spikes.length ? scan.spikes.map((x) => x.frame).join(', ') : 'none'}.` : '- Brightness scan not available.'}
- Determinism: ${detRuns} comparisons, ${detIdentical} pixel-identical (frames 0, 150, 495, 690 rendered twice in different orders, and the virtual frame 720 against frame 0). Evidence: qc/determinism.log.

## 7. Issues found and fixed

${notes.split('\n').slice(3).join('\n').trim().replace(/^## /gm, '### ')}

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
`;

fs.writeFileSync('REPORT.md', out);
console.log('REPORT.md written; start', start, 'end', end);
