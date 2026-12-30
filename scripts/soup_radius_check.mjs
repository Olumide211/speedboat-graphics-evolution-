import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const out = path.resolve('notes/_soup_bundle3.mjs');
await build({
  stdin: { contents: "export { soupFromObject, clusterSoup } from './src/engine/geom'; export { soupColor } from './src/engine/boat'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const M = await import(out);
const buf = fs.readFileSync('public/assets/lighthouse.glb');
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const gltf = await new Promise((res, rej) => new M.GLTFLoader().parse(ab, '', res, rej));
const soup = M.soupFromObject(gltf.scene, (m) => M.soupColor(m));
const isRed = (r, g, b) => r > 0.3 && g < 0.1 && b < 0.1;
const isWhite = (r, g, b) => r > 0.85 && g > 0.85 && b > 0.8 && r < 0.9;
const stats = (pred) => {
  const byBand = {};
  for (let t = 0; t < soup.pos.length / 9; t++) {
    if (!pred(soup.col[t * 9], soup.col[t * 9 + 1], soup.col[t * 9 + 2])) continue;
    let y = 0, rad = 0;
    for (let q = 0; q < 3; q++) { y += soup.pos[t * 9 + q * 3 + 1] / 3; rad += Math.hypot(soup.pos[t * 9 + q * 3], soup.pos[t * 9 + q * 3 + 2]) / 3; }
    const k = Math.floor(y);
    (byBand[k] = byBand[k] || []).push(rad);
  }
  const o = {};
  for (const k of Object.keys(byBand)) { const a = byBand[k]; o[k] = a.length + ' tris r=' + (a.reduce((s, v) => s + v, 0) / a.length).toFixed(3); }
  return o;
};
console.log('soup red   :', JSON.stringify(stats(isRed)));
console.log('soup white :', JSON.stringify(stats(isWhite)));
const cl = M.clusterSoup(soup, 0.5);
const cr = { red: {}, white: {} };
for (let t = 0; t < cl.tris.length / 3; t++) {
  const r = cl.colors[t * 3], g = cl.colors[t * 3 + 1], b = cl.colors[t * 3 + 2];
  const kind = isRed(r, g, b) ? 'red' : isWhite(r, g, b) ? 'white' : null;
  if (!kind) continue;
  let y = 0, rad = 0;
  for (let q = 0; q < 3; q++) { const vi = cl.tris[t * 3 + q] * 3; y += cl.verts[vi + 1] / 3; rad += Math.hypot(cl.verts[vi], cl.verts[vi + 2]) / 3; }
  const k = Math.floor(y);
  (cr[kind][k] = cr[kind][k] || []).push(rad);
}
for (const kind of ['red', 'white']) {
  const o = {};
  for (const k of Object.keys(cr[kind])) { const a = cr[kind][k]; o[k] = a.length + ' tris r=' + (a.reduce((s, v) => s + v, 0) / a.length).toFixed(3); }
  console.log('clustered ' + kind + ':', JSON.stringify(o));
}
fs.unlinkSync(out);
