// Projects candidate label positions into the aerial camera to check framing.
import path from 'node:path';
import fs from 'node:fs';
import { build } from 'esbuild';

const out = path.resolve('notes/_label_bundle.mjs');
await build({
  stdin: { contents: "export * from './src/timeline'; export * from './src/engine/river'; export * from './src/engine/terrain';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const T = await import(out);
const { cameraAt, ERA_YEARS, ARCH_THETA, radiusAtTheta, terrainHeight } = T;

function project(c, p) {
  const f = [c.tx - c.px, c.ty - c.py, c.tz - c.pz];
  const fl = Math.hypot(...f);
  const F = f.map((v) => v / fl);
  const up = [0, 1, 0];
  let r = [F[1] * up[2] - F[2] * up[1], F[2] * up[0] - F[0] * up[2], F[0] * up[1] - F[1] * up[0]];
  const rl = Math.hypot(...r);
  r = r.map((v) => v / rl);
  const u = [r[1] * F[2] - r[2] * F[1], r[2] * F[0] - r[0] * F[2], r[0] * F[1] - r[1] * F[0]];
  const d = [p[0] - c.px, p[1] - c.py, p[2] - c.pz];
  const z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2];
  const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
  const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const t = Math.tan((c.fov * Math.PI) / 360);
  return { x: x / (z * t * (16 / 9)), y: y / (z * t), depth: z };
}

const spots = [];
for (let k = 0; k < 7; k++) {
  const th = k === 6 ? Math.PI * 1.5 : 0.5 * (ARCH_THETA[k] + ARCH_THETA[k + 1]);
  const r = radiusAtTheta(th);
  for (const [name, rho, lift] of [['outer+66', r + 66, 24], ['outer+40', r + 40, 20], ['outer+20', r + 20, 30], ['inner-30', r - 30, 26]]) {
    const x = rho * Math.cos(th), z = rho * Math.sin(th);
    const y = Math.max(8, terrainHeight(th, rho)) + lift;
    spots.push({ k, year: ERA_YEARS[k], name, p: [x, y, z] });
  }
}
for (const fr of [570, 600, 629]) {
  const c = cameraAt(fr);
  console.log('frame', fr, 'cam', c.px.toFixed(1), c.py.toFixed(1), c.pz.toFixed(1), 'fov', c.fov);
  for (const s of spots) {
    const q = project(c, s.p);
    console.log('  ' + s.year + ' ' + s.name.padEnd(9) + ' ndc x=' + q.x.toFixed(2) + ' y=' + q.y.toFixed(2) + ' depth=' + q.depth.toFixed(0));
  }
}
fs.unlinkSync(out);
