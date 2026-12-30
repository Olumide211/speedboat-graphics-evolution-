import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const out = path.resolve('notes/_soup_bundle2.mjs');
await build({
  stdin: { contents: "export { soupFromObject, clusterSoup, clusteredGeometry } from './src/engine/geom'; export { soupColor, shadeByFace } from './src/engine/boat'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; export * as THREE from 'three';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const M = await import(out);
const buf = fs.readFileSync('public/assets/lighthouse.glb');
const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
const gltf = await new Promise((res, rej) => new M.GLTFLoader().parse(ab, '', res, rej));
const soup = M.soupFromObject(gltf.scene, (m) => M.soupColor(m));
const isRed = (r, g, b) => r > 0.3 && g < 0.1 && b < 0.1;
const bands = {};
for (let t = 0; t < soup.pos.length / 9; t++) {
  if (!isRed(soup.col[t * 9], soup.col[t * 9 + 1], soup.col[t * 9 + 2])) continue;
  const y = (soup.pos[t * 9 + 1] + soup.pos[t * 9 + 4] + soup.pos[t * 9 + 7]) / 3;
  const k = Math.floor(y / 1.0);
  bands[k] = (bands[k] || 0) + 1;
}
console.log('red triangles by 1 m height band (soup):', JSON.stringify(bands));
const geo = M.clusteredGeometry(M.clusterSoup(soup, 0.5), false);
const c = geo.getAttribute('color');
const n = geo.getAttribute('normal');
const p = geo.getAttribute('position');
let red = 0, redOut = 0, white = 0;
for (let i = 0; i < c.count; i++) {
  if (isRed(c.getX(i), c.getY(i), c.getZ(i))) { red++; if (n.getX(i) * p.getX(i) + n.getZ(i) * p.getZ(i) > 0) redOut++; }
  else if (c.getX(i) > 0.8 && c.getY(i) > 0.8) white++;
}
console.log('clustered geo: red verts', red, 'of which outward-facing', redOut, '| white verts', white, '| total', c.count);
fs.unlinkSync(out);
