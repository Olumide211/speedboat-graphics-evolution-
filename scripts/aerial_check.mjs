// Projects loop landmarks for candidate aerial cameras.
import path from 'node:path';
import fs from 'node:fs';
import { build } from 'esbuild';
const out = path.resolve('notes/_label_bundle.mjs');
await build({
  stdin: { contents: "export * from './src/timeline'; export * from './src/engine/river'; export * from './src/engine/terrain';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const T = await import(out);
const { cameraAt, ARCH_THETA, radiusAtTheta, terrainHeight } = T;
function project(c, p) {
  const f = [c.tx - c.px, c.ty - c.py, c.tz - c.pz];
  const fl = Math.hypot(...f);
  const F = f.map((v) => v / fl);
  let r = [F[1] * 0 - F[2] * 1, F[2] * 0 - F[0] * 0, F[0] * 1 - F[1] * 0];
  const rl = Math.hypot(...r);
  r = r.map((v) => v / rl);
  const u = [r[1] * F[2] - r[2] * F[1], r[2] * F[0] - r[0] * F[2], r[0] * F[1] - r[1] * F[0]];
  const d = [p[0] - c.px, p[1] - c.py, p[2] - c.pz];
  const z = d[0] * F[0] + d[1] * F[1] + d[2] * F[2];
  const x = d[0] * r[0] + d[1] * r[1] + d[2] * r[2];
  const y = d[0] * u[0] + d[1] * u[1] + d[2] * u[2];
  const t = Math.tan((c.fov * Math.PI) / 360);
  return [x / (z * t * (16 / 9)), y / (z * t)];
}
const fmt = (q) => '(' + q[0].toFixed(2) + ', ' + q[1].toFixed(2) + ')';
function report(name, c) {
  console.log('== ' + name + ' cam(' + c.px.toFixed(0) + ',' + c.py.toFixed(0) + ',' + c.pz.toFixed(0) + ') -> (' + c.tx.toFixed(0) + ',' + c.ty.toFixed(0) + ',' + c.tz.toFixed(0) + ') fov ' + c.fov);
  const rows = [];
  for (let k = 0; k < 7; k++) {
    const th = k === 6 ? Math.PI * 1.5 : 0.5 * (ARCH_THETA[k] + ARCH_THETA[k + 1]);
    const r = radiusAtTheta(th);
    const P = (rho, y) => project(c, [rho * Math.cos(th), y, rho * Math.sin(th)]);
    rows.push('  sector ' + k + ': river ' + fmt(P(r, 0)) + '  inner bank ' + fmt(P(r - 18, 0)) + '  outer bank ' + fmt(P(r + 18, 0)) + '  wall top ' + fmt(P(r + 64, Math.max(8, terrainHeight(th, r + 64)))) + '  label@wall+14 ' + fmt(P(r + 64, Math.max(8, terrainHeight(th, r + 64)) + 14)));
  }
  console.log(rows.join('\n'));
  console.log('  centre ' + fmt(project(c, [0, 0, 0])) + '  left junction ' + fmt(project(c, [-74.8, 0, 0])) + '  right junction ' + fmt(project(c, [92.8, 0, 0])));
}
report('current f600', cameraAt(600));
const cams = [
  { name: 'I', p: [-30, 170, -230], t: [4, 0, 10], fov: 40 },
  { name: 'J', p: [-30, 185, -215], t: [4, 0, 12], fov: 40 },
  { name: 'K', p: [-30, 160, -240], t: [4, 0, 14], fov: 38 },
  { name: 'L', p: [-30, 175, -225], t: [6, 0, 16], fov: 42 },
];
for (const q of cams) report(q.name, { px: q.p[0], py: q.p[1], pz: q.p[2], tx: q.t[0], ty: q.t[1], tz: q.t[2], fov: q.fov });
const base = cams[3];
const c = { px: base.p[0], py: base.p[1], pz: base.p[2], tx: base.t[0], ty: base.t[1], tz: base.t[2], fov: base.fov };
for (const [deg, rho, y] of [[270, 55, 22], [250, 55, 22], [290, 55, 22], [270, 30, 44], [240, 50, 30], [300, 50, 30]]) {
  const th = (deg * Math.PI) / 180;
  console.log('  2026 label cand', deg, rho, y, fmt(project(c, [rho * Math.cos(th), y, rho * Math.sin(th)])));
}
fs.unlinkSync(out);
