# Speedboat Graphics Evolution — River Canyon Edition (16:9)

**An animated speedboat short built by MiniMax M4 in Remotion + React Three Fiber: one river, seven eras of game graphics. Code, making-of and credits.**

A white-and-blue speedboat with BREEZEOG nameplates on its stern tears down a river canyon and shoots through seven stone archways. Each archway is a portal into another era of video game graphics: 2026 -> 1976 -> 1983 -> 1990 -> 1997 -> 2004 -> 2014 -> 2026. The film ends with a drone pull-up that shows all seven eras at once along one continuous river, then dives back behind the boat into a seamless loop.

The film is 24 seconds, 1920x1080 at 30 fps, and silent.

| Time | Era | Look |
| --- | --- | --- |
| 0-2 s | 2026 (intro) | Cinematic PBR, golden hour, glitching portal ahead |
| 2-4 s | 1976 | Black-and-white arcade blocks |
| 4-6 s | 1983 | Neon vector wireframe |
| 6-8 s | 1990 | 16-bit pixel art at 480x270 |
| 8-10 s | 1997 | Low-poly PS1 / N64 at 640x360 |
| 10-12 s | 2004 | Smooth PS2 / GameCube-era 3D, big sun and lens flare |
| 12-14 s | 2014 | Modern HD PBR |
| 14-18 s | 2026 | Hero shot, BREEZEOG nameplates large and readable |
| 18-21 s | All seven | Aerial reveal with extruded 3D year labels |
| 21-24 s | 2026 | Dive back behind the boat, seamless loop |

## Making-of

The whole film is a pure function of the frame number. Nothing is simulated or accumulated: the boat, camera, water, spray, portal wipes, labels and credit are all computed from `useCurrentFrame()`, with a seeded PRNG (`mulberry32`) for every placement. Frames can be rendered in any order and come out identical.

- **One world, seven looks.** The river is a closed 528 m Catmull-Rom circuit split into seven sectors, one per era, with the stone arches on the sector boundaries. Each era is its own render pass with its own terrain, water, sky, boat, props and post-processing.
- **Portals.** The opening of the next arch shows the next era's finished image. From six frames before to six frames after the crossing, an expanding mask centred on the arch opening replaces the current era with the next one, and the boat changes style as the edge passes over it.
- **Aerial reveal.** The camera rises to show the whole circuit. All seven era passes are composited by comparing their depth buffers, so each pixel belongs to the era that drew it, and the 3D year labels float above their sectors.
- **Hero boat.** The supplied `speedboat.glb` (default scene only) sits in a rig that follows the river with a small heave, pitch and roll about the waterline. The two BREEZEOG nameplates are mounted on the transom either side of the outboard, restyled per era.
- **Earlier eras.** The retro boats and props are derived from the supplied models: vertex clustering for the low-poly eras, voxelisation for the blocky ones, edge extraction for the wireframe.
- **Rendered in software GL.** The build machine had no GPU, so every frame was rasterised by SwiftShader (about 11-17 s per modern frame at full resolution). The film is rendered in six 120-frame segments and concatenated without re-encoding.

A few things that had to be fixed along the way: the hero camera was too close and the outboard hid one nameplate; the blocky 1976 and 1990 boats grew a voxel layer that swallowed their nameplates; arches near biome boundaries vanished in the aerial view; and the next era's image was misaligned in portals for eras rendered at reduced resolution. The full build log, timings, ffprobe output and QC evidence are in [REPORT.md](REPORT.md).

## What is in this repository

The source code, the scene plan, the build log and the report. The binary files are not included: the 3D models, the sky HDRI, the nameplate image, the stills and the film itself. Their sources and licenses are listed in [CREDITS.md](CREDITS.md). To run the project, put the delivered `public/assets` folder next to `src`.

## Run it

```bash
npm install
npx remotion studio src/index.ts          # preview in the Remotion Studio
node scripts/render.mjs still SpeedboatEvolution out/still.png --frames 495
node scripts/render_final.mjs             # six segments, concat, ffprobe check
```

Rendering needs a Chromium that can create a WebGL 2 context. On a machine without a GPU, pass the software backend: `SBE_GL=swangle`.

## Layout

| Path | Contents |
| --- | --- |
| `src/timeline.ts` | Single source of truth: era timing, portal frames, wipe curve, camera splines, fades |
| `src/engine/river.ts`, `terrain.ts`, `layout.ts` | River circuit, canyon shape, deterministic prop placement |
| `src/engine/world*.ts` | One file per era (1976 to 2026) |
| `src/engine/pipeline.ts`, `post.ts` | Per-frame render passes and the compositor (wipes, aerial, grade) |
| `src/engine/boat.ts` | Boat rigs and nameplates for every era |
| `scripts/` | Render, QC and report helpers |
| `notes/` | Scene plan, generated plan numbers, build log |
| `public/assets/ASSET_MANIFEST.md` | Documentation of the asset pack |

## Credits

Models by vinish.dev (CC BY 4.0), sky by Poly Haven (CC0). Full attribution is in [CREDITS.md](CREDITS.md).
