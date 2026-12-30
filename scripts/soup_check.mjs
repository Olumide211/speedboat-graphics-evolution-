// Diagnostic: counts the triangle colours extracted from each supplied GLB.
import fs from 'node:fs';
import path from 'node:path';
import { build } from 'esbuild';
const out = path.resolve('notes/_soup_bundle.mjs');
await build({
  stdin: { contents: "export { soupFromObject, clusterSoup } from './src/engine/geom'; export { soupColor } from './src/engine/boat'; export { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'; export * as THREE from 'three';", resolveDir: process.cwd(), loader: 'ts' },
  bundle: true, format: 'esm', platform: 'node', outfile: out, logLevel: 'error',
});
const M = await import(out);
for (const name of ['lighthouse', 'sailboat', 'pine_tree', 'speedboat']) {
  const buf = fs.readFileSync('public/assets/' + name + '.glb');
  const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
  const gltf = await new Promise((res, rej) => new M.GLTFLoader().parse(ab, '', res, rej));
  const soup = M.soupFromObject(gltf.scene, (m) => M.soupColor(m));
  const n = soup.pos.length / 9;
  const hist = new Map();
  for (let t = 0; t < n; t++) {
    const key = [soup.col[t * 9], soup.col[t * 9 + 1], soup.col[t * 9 + 2]].map((v) => v.toFixed(3)).join(',');
    hist.set(key, (hist.get(key) || 0) + 1);
  }
  const top = [...hist.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(name, 'tris', n, 'distinct colours', hist.size, 'top:', top.map(([k, v]) => k + ' x' + v).join(' | '));
  if (name === 'lighthouse') {
    const cl = M.clusterSoup(soup, 0.5);
    const h2 = new Map();
    for (let t = 0; t < cl.colors.length / 3; t++) {
      const key = [cl.colors[t * 3], cl.colors[t * 3 + 1], cl.colors[t * 3 + 2]].map((v) => v.toFixed(3)).join(',');
      h2.set(key, (h2.get(key) || 0) + 1);
    }
    console.log('  clustered(0.5): tris', cl.tris.length / 3, 'top:', [...h2.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => k + ' x' + v).join(' | '));
  }
}
fs.unlinkSync(out);
