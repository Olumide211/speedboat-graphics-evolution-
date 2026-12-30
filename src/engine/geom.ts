// ===== SECTION: geometry builders =====
import * as THREE from 'three';
import { ARCH, ARCH_THETA, outerWallFactor, outerWallHeight, riverHalfWidth, sunVisibility, terrainHeight, terrainNormal } from './terrain';
import { radiusAtTheta, sAtTheta } from './river';
import { fbm2, valueNoise2 } from './rng';

const TAU = Math.PI * 2;

// ===== SECTION: polar terrain chunks =====
export type TerrainOpts = {
  stepMeters: number; // theta spacing along the centre line
  detail: number; // lateral detail multiplier (1 = full, 0.5 = half)
  quantize: number; // 0 = smooth, else height step in metres
  sunBake: boolean;
  color?: (theta: number, rho: number, h: number, n: [number, number, number], d: number, w: number) => [number, number, number];
};

type LatSeg = { a: (r: number, w: number) => number; b: (r: number, w: number) => number; n: number };

function lateralSegments(thetaMid: number, detail: number): LatSeg[] {
  const r = radiusAtTheta(thetaMid);
  const w = riverHalfWidth(thetaMid);
  const d = Math.max(0.2, detail);
  const n = (len: number, step: number): number => Math.max(1, Math.round((len / step) * d));
  const shoreIn = r - w;
  const shoreOut = r + w;
  return [
    { a: () => 0, b: () => 38, n: n(38, 3.2) },
    { a: () => 38, b: (rr, ww) => rr - ww - 40, n: n(shoreIn - 40 - 38, 6) },
    { a: (rr, ww) => rr - ww - 40, b: (rr, ww) => rr - ww - 8, n: n(32, 3) },
    { a: (rr, ww) => rr - ww - 8, b: (rr, ww) => rr - ww, n: n(8, 1.3) },
    { a: (rr, ww) => rr - ww, b: (rr, ww) => rr + ww, n: 8 },
    { a: (rr, ww) => rr + ww, b: (rr, ww) => rr + ww + 16, n: n(16, 1.3) },
    { a: (rr, ww) => rr + ww + 16, b: (rr, ww) => rr + ww + 50, n: n(34, 1.5) },
    { a: (rr, ww) => rr + ww + 50, b: (rr, ww) => rr + ww + 110, n: n(60, 5) },
    { a: (rr, ww) => rr + ww + 110, b: (rr, ww) => rr + ww + 290, n: n(180, 20) },
  ];
}

export function chunkThetaRange(k: number): [number, number] {
  const a = ARCH_THETA[k];
  const b = k === 6 ? TAU : ARCH_THETA[k + 1];
  return [a, b];
}

export function chunkThetaSteps(k: number, stepMeters: number): number {
  const [a, b] = chunkThetaRange(k);
  return Math.max(2, Math.round(((b - a) * radiusAtTheta(0.5 * (a + b))) / stepMeters));
}

/** Builds the polar terrain grid of sector k. Edges lie exactly on the two radial arch planes. */
export function buildTerrainChunk(k: number, opts: TerrainOpts): THREE.BufferGeometry {
  const [th0, th1] = chunkThetaRange(k);
  const nt = chunkThetaSteps(k, opts.stepMeters);
  const segs = lateralSegments(0.5 * (th0 + th1), opts.detail);
  const m = segs.reduce((acc, s) => acc + s.n, 0) + 1;
  const count = (nt + 1) * m;
  const pos = new Float32Array(count * 3);
  const nor = new Float32Array(count * 3);
  const river = new Float32Array(count * 2);
  const sun = opts.sunBake ? new Float32Array(count) : null;
  const col = opts.color ? new Float32Array(count * 3) : null;
  const nrm: [number, number, number] = [0, 1, 0];
  const rho = new Array<number>(m);
  let v = 0;
  for (let i = 0; i <= nt; i++) {
    const th = th0 + ((th1 - th0) * i) / nt;
    const r = radiusAtTheta(th);
    const w = riverHalfWidth(th);
    let j = 0;
    for (const s of segs) {
      const a = s.a(r, w);
      const b = s.b(r, w);
      for (let q = 0; q < s.n; q++) rho[j++] = a + ((b - a) * q) / s.n;
    }
    rho[j] = segs[segs.length - 1].b(r, w);
    const s = sAtTheta(th);
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    for (let jj = 0; jj < m; jj++) {
      const rh = rho[jj];
      let h = terrainHeight(th, rh);
      if (opts.quantize > 0) h = Math.round(h / opts.quantize) * opts.quantize;
      const x = rh * cs;
      const z = rh * sn;
      pos[v * 3] = x;
      pos[v * 3 + 1] = h;
      pos[v * 3 + 2] = z;
      terrainNormal(th, rh, nrm);
      nor[v * 3] = nrm[0];
      nor[v * 3 + 1] = nrm[1];
      nor[v * 3 + 2] = nrm[2];
      river[v * 2] = s;
      river[v * 2 + 1] = rh - r;
      if (sun) sun[v] = sunVisibility(x, Math.max(h, 0), z);
      if (col && opts.color) {
        const c = opts.color(th, rh, h, nrm, rh - r, w);
        col[v * 3] = c[0];
        col[v * 3 + 1] = c[1];
        col[v * 3 + 2] = c[2];
      }
      v++;
    }
  }
  const idx = new Uint32Array(nt * (m - 1) * 6);
  let t = 0;
  for (let i = 0; i < nt; i++) {
    for (let jj = 0; jj < m - 1; jj++) {
      const a = i * m + jj;
      const b = (i + 1) * m + jj;
      const c = (i + 1) * m + jj + 1;
      const d = i * m + jj + 1;
      idx[t++] = a;
      idx[t++] = b;
      idx[t++] = d;
      idx[t++] = b;
      idx[t++] = c;
      idx[t++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('aRiver', new THREE.BufferAttribute(river, 2));
  if (sun) geo.setAttribute('aSun', new THREE.BufferAttribute(sun, 1));
  if (col) geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.userData = { nt, m, sector: k };
  geo.computeBoundingSphere();
  geo.computeBoundingBox();
  return geo;
}

/** Regular grid lines of a terrain chunk (row = theta step, column = lateral sample). */
export function gridLines(geo: THREE.BufferGeometry, rowStep: number, colStep: number, minY: number, rowColor: [number, number, number], colColor: [number, number, number]): THREE.BufferGeometry {
  const { nt, m } = geo.userData as { nt: number; m: number };
  const p = geo.getAttribute('position');
  const out: number[] = [];
  const col: number[] = [];
  const push = (a: number, b: number, c: [number, number, number]): void => {
    if (p.getY(a) < minY && p.getY(b) < minY) return;
    out.push(p.getX(a), p.getY(a) + 0.03, p.getZ(a), p.getX(b), p.getY(b) + 0.03, p.getZ(b));
    col.push(c[0], c[1], c[2], c[0], c[1], c[2]);
  };
  for (let i = 0; i <= nt; i += rowStep) {
    for (let j = 0; j < m - 1; j++) push(i * m + j, i * m + j + 1, rowColor);
  }
  for (let j = 0; j < m; j += colStep) {
    for (let i = 0; i < nt; i++) push(i * m + j, (i + 1) * m + j, colColor);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeBoundingSphere();
  return g;
}

// ===== SECTION: water ribbon chunks =====
export type WaterOpts = { stepMeters: number; latSteps: number; overlap: number };

/** River surface of sector k. Attributes: aRiver (s, d), aShore (m to the nearest bank), aLat (outward normal), aWall (tan of wall elevation, outer / inner). */
export function buildWaterChunk(k: number, opts: WaterOpts): THREE.BufferGeometry {
  const [th0, th1] = chunkThetaRange(k);
  const nt = chunkThetaSteps(k, opts.stepMeters);
  const m = opts.latSteps + 1;
  const count = (nt + 1) * m;
  const pos = new Float32Array(count * 3);
  const river = new Float32Array(count * 2);
  const shore = new Float32Array(count);
  const lat = new Float32Array(count * 2);
  const wall = new Float32Array(count * 2);
  let v = 0;
  for (let i = 0; i <= nt; i++) {
    const th = th0 + ((th1 - th0) * i) / nt;
    const r = radiusAtTheta(th);
    const w = riverHalfWidth(th);
    const s = sAtTheta(th);
    const cs = Math.cos(th);
    const sn = Math.sin(th);
    const W = outerWallFactor(th);
    const tanOuter = 0.1 + (outerWallHeight(th) / 64 - 0.1) * W;
    for (let jj = 0; jj < m; jj++) {
      const d = -w - opts.overlap + ((2 * (w + opts.overlap)) * jj) / opts.latSteps;
      const rh = r + d;
      pos[v * 3] = rh * cs;
      pos[v * 3 + 1] = 0;
      pos[v * 3 + 2] = rh * sn;
      river[v * 2] = s;
      river[v * 2 + 1] = d;
      shore[v] = w - Math.abs(d);
      lat[v * 2] = cs;
      lat[v * 2 + 1] = sn;
      wall[v * 2] = tanOuter;
      wall[v * 2 + 1] = 0.2;
      v++;
    }
  }
  const idx = new Uint32Array(nt * (m - 1) * 6);
  let t = 0;
  for (let i = 0; i < nt; i++) {
    for (let jj = 0; jj < m - 1; jj++) {
      const a = i * m + jj;
      const b = (i + 1) * m + jj;
      const c = (i + 1) * m + jj + 1;
      const d = i * m + jj + 1;
      idx[t++] = a;
      idx[t++] = b;
      idx[t++] = d;
      idx[t++] = b;
      idx[t++] = c;
      idx[t++] = d;
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aRiver', new THREE.BufferAttribute(river, 2));
  geo.setAttribute('aShore', new THREE.BufferAttribute(shore, 1));
  geo.setAttribute('aLat', new THREE.BufferAttribute(lat, 2));
  geo.setAttribute('aWall', new THREE.BufferAttribute(wall, 2));
  geo.setIndex(new THREE.BufferAttribute(idx, 1));
  geo.computeBoundingSphere();
  return geo;
}

// ===== SECTION: stone arch =====
/** Outline of the opening (arch-local x across, y up). */
export function archOpeningPoints(curveSegments: number, bottom = ARCH.base): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(ARCH.halfWidth, bottom));
  for (let i = 0; i <= curveSegments; i++) {
    const phi = (Math.PI * i) / curveSegments;
    pts.push(new THREE.Vector2(ARCH.halfWidth * Math.cos(phi), ARCH.spring + (ARCH.clearHeight - ARCH.spring) * Math.sin(phi)));
  }
  pts.push(new THREE.Vector2(-ARCH.halfWidth, bottom));
  return pts;
}

function archOutline(curveSegments: number, rough: number): THREE.Vector2[] {
  const hw = ARCH.halfWidth;
  const px = hw + ARCH.pillar;
  const wx = px + ARCH.wing;
  const pts: THREE.Vector2[] = [];
  pts.push(new THREE.Vector2(-wx, ARCH.base));
  pts.push(new THREE.Vector2(-wx, ARCH.wingTop));
  pts.push(new THREE.Vector2(-px - ARCH.wing * 0.45, ARCH.top - 5.5 + rough * 1.2));
  pts.push(new THREE.Vector2(-px, ARCH.top - 0.6 + rough * 0.8));
  // irregular top
  const topN = 8;
  for (let i = 1; i < topN; i++) {
    const u = i / topN;
    const x = -px + 2 * px * u;
    const bump = rough * (1.1 * valueNoise2(x * 0.21 + 3.3, 1.7, 77) + 0.5 * valueNoise2(x * 0.6, 4.2, 78));
    pts.push(new THREE.Vector2(x, ARCH.top + bump));
  }
  pts.push(new THREE.Vector2(px, ARCH.top - 0.6 - rough * 0.7));
  pts.push(new THREE.Vector2(px + ARCH.wing * 0.45, ARCH.top - 5.5 - rough * 1.1));
  pts.push(new THREE.Vector2(wx, ARCH.wingTop));
  pts.push(new THREE.Vector2(wx, ARCH.base));
  // inner boundary: opening
  const open = archOpeningPoints(curveSegments);
  for (let i = 0; i < open.length; i++) pts.push(open[i].clone());
  return pts;
}

export type ArchDetail = 'high' | 'mid' | 'low' | 'blocky';

/** Arch stone in arch-local coordinates: x lateral (outer bank +), y up, z along travel (front face at z = 0). */
export function buildArchGeometry(detail: ArchDetail): THREE.BufferGeometry {
  if (detail === 'blocky') {
    // 1976 / 1990: stacked blocks
    const parts: THREE.BufferGeometry[] = [];
    const box = (cx: number, cy: number, cz: number, sx: number, sy: number, sz: number): void => {
      const g = new THREE.BoxGeometry(sx, sy, sz);
      g.translate(cx, cy, cz);
      parts.push(g);
    };
    const hw = ARCH.halfWidth;
    const px = hw + ARCH.pillar / 2;
    const h = ARCH.top;
    box(-px, (h + ARCH.base) / 2, ARCH.depth / 2, ARCH.pillar, h - ARCH.base, ARCH.depth);
    box(px, (h + ARCH.base) / 2, ARCH.depth / 2, ARCH.pillar, h - ARCH.base, ARCH.depth);
    box(0, ARCH.clearHeight + (h - ARCH.clearHeight) / 2, ARCH.depth / 2, 2 * (hw + ARCH.pillar), h - ARCH.clearHeight, ARCH.depth);
    // stepped haunches inside the upper corners
    box(-hw + 1.6, ARCH.clearHeight - 1.2, ARCH.depth / 2, 3.2, 2.4, ARCH.depth);
    box(hw - 1.6, ARCH.clearHeight - 1.2, ARCH.depth / 2, 3.2, 2.4, ARCH.depth);
    box(-hw + 0.8, ARCH.clearHeight - 3.6, ARCH.depth / 2, 1.6, 2.4, ARCH.depth);
    box(hw - 0.8, ARCH.clearHeight - 3.6, ARCH.depth / 2, 1.6, 2.4, ARCH.depth);
    const wx = hw + ARCH.pillar + ARCH.wing / 2;
    box(-wx, (ARCH.wingTop + ARCH.base) / 2, ARCH.depth / 2, ARCH.wing, ARCH.wingTop - ARCH.base, ARCH.depth);
    box(wx, (ARCH.wingTop + ARCH.base) / 2, ARCH.depth / 2, ARCH.wing, ARCH.wingTop - ARCH.base, ARCH.depth);
    return mergeNonIndexed(parts);
  }
  const curve = detail === 'high' ? 30 : detail === 'mid' ? 14 : 7;
  const pts = archOutline(curve, detail === 'high' ? 1 : detail === 'mid' ? 0.5 : 0);
  const shape = new THREE.Shape(pts);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: ARCH.depth,
    steps: detail === 'high' ? 5 : detail === 'mid' ? 2 : 1,
    bevelEnabled: detail === 'high',
    bevelSize: 0.45,
    bevelThickness: 0.45,
    bevelOffset: -0.45,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.deleteAttribute('uv');
  if (detail === 'high') {
    // roughen the stone away from the flat portal face
    const p = geo.getAttribute('position') as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      let z = p.getZ(i);
      const front = z < 0.6;
      const n1 = fbm2(x * 0.16 + y * 0.11 + 9.1, z * 0.16 - y * 0.07, 3, 301);
      const n2 = fbm2(y * 0.45 + 2.2, x * 0.3 + z * 0.4, 2, 302);
      const amp = front ? 0.0 : 0.85;
      const ny = front ? 0 : 0.5 * n1;
      const nx = front ? 0.25 * n2 * Math.sign(x) * (Math.abs(x) > ARCH.halfWidth + 0.2 ? 1 : 0) : 0.45 * n1 * (Math.abs(x) > ARCH.halfWidth + 0.2 ? 1 : 0);
      z = Math.max(0, z + amp * 0.5 * n2);
      p.setXYZ(i, x + nx, y + ny, z);
    }
    p.needsUpdate = true;
  }
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return geo;
}

/** World matrix of arch k: origin on the centre line, x = outward radial, y = up, z = direction of travel across the plane. */
export function archMatrix(k: number): THREE.Matrix4 {
  const th = ARCH_THETA[k];
  const r = radiusAtTheta(th);
  const cs = Math.cos(th);
  const sn = Math.sin(th);
  const m = new THREE.Matrix4();
  m.makeBasis(new THREE.Vector3(cs, 0, sn), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-sn, 0, cs));
  m.setPosition(r * cs, 0, r * sn);
  return m;
}

/** Membrane filling the opening (or the lifebuoy disc) in arch-local coordinates at z = 0. */
export function buildMembraneGeometry(lifebuoy: boolean): THREE.BufferGeometry {
  if (lifebuoy) {
    const g = new THREE.CircleGeometry(6.9, 48);
    g.translate(0, 9.9, 0);
    return g;
  }
  const pts = archOpeningPoints(36, -1.2);
  const shape = new THREE.Shape(pts);
  return new THREE.ShapeGeometry(shape);
}

export function mergeNonIndexed(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  for (const g0 of parts) {
    const g = g0.index ? g0.toNonIndexed() : g0;
    if (!g.getAttribute('normal')) g.computeVertexNormals();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.computeBoundingSphere();
  return out;
}

// ===== SECTION: triangle soups (for the simplified era boats and props) =====
export type TriSoup = { pos: number[]; col: number[] };

export function soupFromObject(root: THREE.Object3D, colorOf: (material: THREE.Material, mesh: THREE.Mesh) => [number, number, number]): TriSoup {
  root.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const m = new THREE.Matrix4();
  const v = new THREE.Vector3();
  const pos: number[] = [];
  const col: number[] = [];
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.visible) return;
    const g = mesh.geometry as THREE.BufferGeometry;
    const p = g.getAttribute('position');
    if (!p) return;
    m.multiplyMatrices(inv, mesh.matrixWorld);
    const c = colorOf(mesh.material as THREE.Material, mesh);
    const idx = g.getIndex();
    const triCount = idx ? idx.count / 3 : p.count / 3;
    for (let t = 0; t < triCount; t++) {
      for (let q = 0; q < 3; q++) {
        const i = idx ? idx.getX(t * 3 + q) : t * 3 + q;
        v.fromBufferAttribute(p, i).applyMatrix4(m);
        pos.push(v.x, v.y, v.z);
        col.push(c[0], c[1], c[2]);
      }
    }
  });
  return { pos, col };
}

export type Clustered = { verts: number[]; tris: number[]; colors: number[] };

/** Vertex-clustering decimation: every triangle keeps its own flat colour. */
export function clusterSoup(soup: TriSoup, grid: number): Clustered {
  const map = new Map<string, number>();
  const verts: number[] = [];
  const tris: number[] = [];
  const colors: number[] = [];
  const n = soup.pos.length / 9;
  const ids = [0, 0, 0];
  for (let t = 0; t < n; t++) {
    for (let q = 0; q < 3; q++) {
      const x = soup.pos[t * 9 + q * 3];
      const y = soup.pos[t * 9 + q * 3 + 1];
      const z = soup.pos[t * 9 + q * 3 + 2];
      const key = Math.round(x / grid) + ',' + Math.round(y / grid) + ',' + Math.round(z / grid);
      let id = map.get(key);
      if (id === undefined) {
        id = verts.length / 3;
        map.set(key, id);
        verts.push(x, y, z);
      }
      ids[q] = id;
    }
    if (ids[0] === ids[1] || ids[1] === ids[2] || ids[0] === ids[2]) continue;
    tris.push(ids[0], ids[1], ids[2]);
    colors.push(soup.col[t * 9], soup.col[t * 9 + 1], soup.col[t * 9 + 2]);
  }
  return { verts, tris, colors };
}

/** Non-indexed geometry from clustered triangles. smooth = welded vertex normals, else face normals. */
export function clusteredGeometry(c: Clustered, smooth: boolean): THREE.BufferGeometry {
  const nt = c.tris.length / 3;
  const pos = new Float32Array(nt * 9);
  const col = new Float32Array(nt * 9);
  const nor = new Float32Array(nt * 9);
  const vn = new Float32Array((c.verts.length / 3) * 3);
  for (let t = 0; t < nt; t++) {
    const a = c.tris[t * 3] * 3;
    const b = c.tris[t * 3 + 1] * 3;
    const d = c.tris[t * 3 + 2] * 3;
    const ux = c.verts[b] - c.verts[a];
    const uy = c.verts[b + 1] - c.verts[a + 1];
    const uz = c.verts[b + 2] - c.verts[a + 2];
    const wx = c.verts[d] - c.verts[a];
    const wy = c.verts[d + 1] - c.verts[a + 1];
    const wz = c.verts[d + 2] - c.verts[a + 2];
    const nx = uy * wz - uz * wy;
    const ny = uz * wx - ux * wz;
    const nz = ux * wy - uy * wx;
    for (const vi of [a, b, d]) {
      vn[vi] += nx;
      vn[vi + 1] += ny;
      vn[vi + 2] += nz;
    }
  }
  for (let t = 0; t < nt; t++) {
    const ids = [c.tris[t * 3], c.tris[t * 3 + 1], c.tris[t * 3 + 2]];
    for (let q = 0; q < 3; q++) {
      const vi = ids[q] * 3;
      const o = t * 9 + q * 3;
      pos[o] = c.verts[vi];
      pos[o + 1] = c.verts[vi + 1];
      pos[o + 2] = c.verts[vi + 2];
      col[o] = c.colors[t * 3];
      col[o + 1] = c.colors[t * 3 + 1];
      col[o + 2] = c.colors[t * 3 + 2];
      if (smooth) {
        const l = Math.hypot(vn[vi], vn[vi + 1], vn[vi + 2]) || 1;
        nor[o] = vn[vi] / l;
        nor[o + 1] = vn[vi + 1] / l;
        nor[o + 2] = vn[vi + 2] / l;
      } else {
        const a = ids[0] * 3;
        const b = ids[1] * 3;
        const d = ids[2] * 3;
        const ux = c.verts[b] - c.verts[a];
        const uy = c.verts[b + 1] - c.verts[a + 1];
        const uz = c.verts[b + 2] - c.verts[a + 2];
        const wx = c.verts[d] - c.verts[a];
        const wy = c.verts[d + 1] - c.verts[a + 1];
        const wz = c.verts[d + 2] - c.verts[a + 2];
        const nx = uy * wz - uz * wy;
        const ny = uz * wx - ux * wz;
        const nz = ux * wy - uy * wx;
        const l = Math.hypot(nx, ny, nz) || 1;
        nor[o] = nx / l;
        nor[o + 1] = ny / l;
        nor[o + 2] = nz / l;
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Unique edges of a clustered mesh, for vector wireframes. */
export function clusteredEdges(c: Clustered, minLength: number): THREE.BufferGeometry {
  const seen = new Set<string>();
  const out: number[] = [];
  const nt = c.tris.length / 3;
  for (let t = 0; t < nt; t++) {
    for (let q = 0; q < 3; q++) {
      const a = c.tris[t * 3 + q];
      const b = c.tris[t * 3 + ((q + 1) % 3)];
      const key = a < b ? a + '_' + b : b + '_' + a;
      if (seen.has(key)) continue;
      seen.add(key);
      const dx = c.verts[a * 3] - c.verts[b * 3];
      const dy = c.verts[a * 3 + 1] - c.verts[b * 3 + 1];
      const dz = c.verts[a * 3 + 2] - c.verts[b * 3 + 2];
      if (Math.hypot(dx, dy, dz) < minLength) continue;
      out.push(c.verts[a * 3], c.verts[a * 3 + 1], c.verts[a * 3 + 2], c.verts[b * 3], c.verts[b * 3 + 1], c.verts[b * 3 + 2]);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  geo.computeBoundingSphere();
  return geo;
}

/** Blocky voxelisation of a soup (height-field columns). Returns a flat-shaded, per-face coloured geometry. */
export function voxelizeSoup(soup: TriSoup, cell: number, anchorZ?: number, carve?: (x: number, y: number, z: number) => boolean): THREE.BufferGeometry {
  type Vox = { top: number; col: [number, number, number]; has: boolean };
  const vox = new Map<string, Vox>();
  const colTop = new Map<string, { y: number; col: [number, number, number] }>();
  const colMin = new Map<string, number>();
  const colMax = new Map<string, number>();
  const off = anchorZ !== undefined ? anchorZ : 0;
  const n = soup.pos.length / 9;
  for (let t = 0; t < n; t++) {
    const ax = soup.pos[t * 9];
    const ay = soup.pos[t * 9 + 1];
    const az = soup.pos[t * 9 + 2] - off;
    const bx = soup.pos[t * 9 + 3];
    const by = soup.pos[t * 9 + 4];
    const bz = soup.pos[t * 9 + 5] - off;
    const cx = soup.pos[t * 9 + 6];
    const cy = soup.pos[t * 9 + 7];
    const cz = soup.pos[t * 9 + 8] - off;
    const maxEdge = Math.max(Math.hypot(bx - ax, by - ay, bz - az), Math.hypot(cx - ax, cy - ay, cz - az), Math.hypot(cx - bx, cy - by, cz - bz));
    const steps = Math.max(1, Math.ceil(maxEdge / (cell * 0.5)));
    const cr = soup.col[t * 9];
    const cg = soup.col[t * 9 + 1];
    const cb = soup.col[t * 9 + 2];
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps - i; j++) {
        const u = i / steps;
        const v = j / steps;
        const w = 1 - u - v;
        const x = ax * w + bx * u + cx * v;
        const y = ay * w + by * u + cy * v;
        const z = az * w + bz * u + cz * v;
        const ix = Math.floor(x / cell);
        const iy = Math.floor(y / cell);
        const iz = Math.floor(z / cell);
        const key = ix + ',' + iy + ',' + iz;
        const cur = vox.get(key);
        if (!cur) vox.set(key, { top: y, col: [cr, cg, cb], has: true });
        else if (y > cur.top) {
          cur.top = y;
          cur.col = [cr, cg, cb];
        }
        const ck = ix + ',' + iz;
        const ct = colTop.get(ck);
        if (!ct || y > ct.y) colTop.set(ck, { y, col: [cr, cg, cb] });
        const mn = colMin.get(ck);
        if (mn === undefined || y < mn) colMin.set(ck, y);
        const mx = colMax.get(ck);
        if (mx === undefined || y > mx) colMax.set(ck, y);
      }
    }
  }
  // fill columns
  const filled = new Map<string, [number, number, number]>();
  for (const [ck, ct] of colTop) {
    const [ixs, izs] = ck.split(',');
    const ix = Number(ixs);
    const iz = Number(izs);
    const y0 = Math.floor((colMin.get(ck) as number) / cell);
    const y1 = Math.floor((colMax.get(ck) as number) / cell);
    for (let iy = y0; iy <= y1; iy++) {
      const key = ix + ',' + iy + ',' + iz;
      const v = vox.get(key);
      // optional carve-out, tested at the voxel centre
      if (carve && carve(ix * cell + cell / 2, iy * cell + cell / 2, iz * cell + off + cell / 2)) continue;
      filled.set(key, v ? v.col : ct.col);
    }
  }
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const dirs: [number, number, number][] = [
    [1, 0, 0],
    [-1, 0, 0],
    [0, 1, 0],
    [0, -1, 0],
    [0, 0, 1],
    [0, 0, -1],
  ];
  for (const [key, c] of filled) {
    const [ixs, iys, izs] = key.split(',');
    const ix = Number(ixs) * cell;
    const iy = Number(iys) * cell;
    const iz = Number(izs) * cell + off;
    for (const d of dirs) {
      const nk = Number(ixs) + d[0] + ',' + (Number(iys) + d[1]) + ',' + (Number(izs) + d[2]);
      if (filled.has(nk)) continue;
      // quad corners
      const h = cell / 2;
      const cx = ix + h;
      const cy = iy + h;
      const cz = iz + h;
      const ax = Math.abs(d[0]);
      const ay = Math.abs(d[1]);
      const az = Math.abs(d[2]);
      // two tangent axes
      const t1: [number, number, number] = ax ? [0, 1, 0] : [1, 0, 0];
      const t2: [number, number, number] = az ? [0, 1, 0] : [0, 0, 1];
      const s1 = ax || ay ? t1[0] * d[0] + t1[1] * d[1] + t1[2] * d[2] : 1;
      void s1;
      const p = (su: number, sv: number): [number, number, number] => [
        cx + d[0] * h + t1[0] * su * h + t2[0] * sv * h,
        cy + d[1] * h + t1[1] * su * h + t2[1] * sv * h,
        cz + d[2] * h + t1[2] * su * h + t2[2] * sv * h,
      ];
      let q = [p(-1, -1), p(1, -1), p(1, 1), p(-1, -1), p(1, 1), p(-1, 1)];
      // ensure outward winding: (p1-p0) x (p2-p0) should point along d
      const e1 = [q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]];
      const e2 = [q[2][0] - q[0][0], q[2][1] - q[0][1], q[2][2] - q[0][2]];
      const nx = e1[1] * e2[2] - e1[2] * e2[1];
      const ny = e1[2] * e2[0] - e1[0] * e2[2];
      const nz = e1[0] * e2[1] - e1[1] * e2[0];
      if (nx * d[0] + ny * d[1] + nz * d[2] < 0) q = [q[0], q[2], q[1], q[3], q[5], q[4]];
      for (const pt of q) {
        pos.push(pt[0], pt[1], pt[2]);
        nor.push(d[0], d[1], d[2]);
        col.push(c[0], c[1], c[2]);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeBoundingSphere();
  return geo;
}

// ===== SECTION: 5x7 pixel digits (HUD and floating 3D year labels) =====
export const DIGIT_BITMAPS: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00010', '00100', '01000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
};

/** Horizontal runs [row, colStart, colEndExclusive] of a digit, row 0 = top. */
export function digitRuns(ch: string): [number, number, number][] {
  const bmp = DIGIT_BITMAPS[ch];
  const runs: [number, number, number][] = [];
  if (!bmp) return runs;
  for (let r = 0; r < 7; r++) {
    let c = 0;
    while (c < 5) {
      if (bmp[r][c] === '1') {
        let e = c;
        while (e < 5 && bmp[r][e] === '1') e++;
        runs.push([r, c, e]);
        c = e;
      } else c++;
    }
  }
  return runs;
}

/** Extruded block digits, centred on the origin, facing +Z. Returns non-indexed geometry with a 'face' attribute (1 = front). */
export function buildText3D(text: string, cell: number, depth: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const advance = 6 * cell;
  const x0 = -(text.length * advance - cell) / 2;
  for (let i = 0; i < text.length; i++) {
    for (const [r, c0, c1] of digitRuns(text[i])) {
      const w = (c1 - c0) * cell;
      const g = new THREE.BoxGeometry(w, cell, depth);
      g.translate(x0 + i * advance + c0 * cell + w / 2, (3 - r) * cell, 0);
      parts.push(g);
    }
  }
  const geo = mergeNonIndexed(parts);
  const n = geo.getAttribute('normal');
  const face = new Float32Array(n.count);
  for (let i = 0; i < n.count; i++) face[i] = n.getZ(i) > 0.5 ? 1 : 0;
  geo.setAttribute('aFace', new THREE.BufferAttribute(face, 1));
  return geo;
}
