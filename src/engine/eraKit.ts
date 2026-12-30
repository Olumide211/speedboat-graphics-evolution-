// ===== SECTION: shared building blocks for the era worlds =====
import * as THREE from 'three';
import type { Assets } from './assets';
import {
  buildArchGeometry,
  buildTerrainChunk,
  buildWaterChunk,
  clusterSoup,
  clusteredEdges,
  clusteredGeometry,
  soupFromObject,
  voxelizeSoup,
  type ArchDetail,
  type TerrainOpts,
  type TriSoup,
  type WaterOpts,
} from './geom';
import { BOULDERS, LIGHTHOUSES, SAILBOATS, SAILBOAT_WATERLINE, TREES, type BoulderInst, type LighthouseInst, type SailboatInst, type TreeInst } from './layout';
import { soupColor, type BoatRig } from './boat';
import { makeMembrane, type EraWorld, type FrameCtx, type Membrane } from './era';
import { TAU } from '../timeline';
import { riverFrame } from './river';
import { boatDistance } from '../timeline';

// ===== SECTION: triangle soups of the supplied props =====
let soups: { pine: TriSoup; lighthouse: TriSoup; sailboat: TriSoup } | null = null;
export function getSoups(assets: Assets): { pine: TriSoup; lighthouse: TriSoup; sailboat: TriSoup } {
  if (!soups) {
    soups = {
      pine: soupFromObject(assets.pine.scene, (m) => soupColor(m)),
      lighthouse: soupFromObject(assets.lighthouse.scene, (m) => soupColor(m)),
      sailboat: soupFromObject(assets.sailboat.scene, (m) => soupColor(m)),
    };
  }
  return soups;
}

/** Vertex shader shared by every era's river surface (attributes come from buildWaterChunk). */
export const RIVER_VERT = /* glsl */ `
attribute vec2 aRiver;
attribute float aShore;
attribute vec2 aLat;
attribute vec2 aWall;
varying vec3 vW;
varying vec2 vRiver;
varying float vShore;
varying vec2 vLat;
varying vec2 vWall;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vRiver = aRiver;
  vShore = aShore;
  vLat = aLat;
  vWall = aWall;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

// ===== SECTION: terrain / water / arches =====
export function addTerrain(chunks: THREE.Group[], opts: TerrainOpts, material: THREE.Material, post?: (geo: THREE.BufferGeometry) => THREE.BufferGeometry): THREE.BufferGeometry[] {
  const geos: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const raw = buildTerrainChunk(k, opts);
    const geo = post ? post(raw) : raw;
    geos.push(raw);
    const mesh = new THREE.Mesh(geo, material);
    chunks[k].add(mesh);
  }
  return geos;
}

export function addWater(chunks: THREE.Group[], opts: WaterOpts, material: THREE.Material): void {
  for (let k = 0; k < 7; k++) {
    const mesh = new THREE.Mesh(buildWaterChunk(k, opts), material);
    mesh.renderOrder = 1;
    chunks[k].add(mesh);
  }
}

export function addArches(chunks: THREE.Group[], detail: ArchDetail, material: THREE.Material): void {
  const geo = buildArchGeometry(detail);
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(geo, material);
    m.matrixAutoUpdate = false;
    m.matrix.copy(archMatrixOf(k));
    chunks[k].add(m);
  }
}
import { archMatrix } from './geom';
function archMatrixOf(k: number): THREE.Matrix4 {
  return archMatrix(k);
}

// ===== SECTION: per-face colouring =====
/** Converts to a non-indexed geometry and paints every triangle with one flat colour. */
export function faceColors(geo: THREE.BufferGeometry, fn: (nx: number, ny: number, nz: number, cx: number, cy: number, cz: number) => [number, number, number], flat = true): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const p = g.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  const nor = flat ? new Float32Array(p.count * 3) : null;
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const c = new THREE.Vector3();
  const n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    c.fromBufferAttribute(p, i + 2);
    n.subVectors(b, a).cross(c.clone().sub(a)).normalize();
    const rgb = fn(n.x, n.y, n.z, (a.x + b.x + c.x) / 3, (a.y + b.y + c.y) / 3, (a.z + b.z + c.z) / 3);
    for (let q = 0; q < 3; q++) {
      col[(i + q) * 3] = rgb[0];
      col[(i + q) * 3 + 1] = rgb[1];
      col[(i + q) * 3 + 2] = rgb[2];
      if (nor) {
        nor[(i + q) * 3] = n.x;
        nor[(i + q) * 3 + 1] = n.y;
        nor[(i + q) * 3 + 2] = n.z;
      }
    }
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (nor) g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  return g;
}

/** Sets every vertex colour to one value. */
export function paint(geo: THREE.BufferGeometry, rgb: [number, number, number]): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    col[i * 3] = rgb[0];
    col[i * 3 + 1] = rgb[1];
    col[i * 3 + 2] = rgb[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

// ===== SECTION: instancing helpers =====
const dummy = new THREE.Object3D();
export function treeMatrix(t: TreeInst): THREE.Matrix4 {
  dummy.position.set(t.x, t.y, t.z);
  dummy.rotation.set(t.tilt, t.rot, t.tilt * 0.7);
  dummy.scale.setScalar(t.scale);
  dummy.updateMatrix();
  return dummy.matrix.clone();
}
export function boulderMatrix(b: BoulderInst): THREE.Matrix4 {
  dummy.position.set(b.x, b.y, b.z);
  dummy.rotation.set(b.rx, b.ry, b.rz);
  dummy.scale.set(b.sx, b.sy, b.sz);
  dummy.updateMatrix();
  return dummy.matrix.clone();
}

export function instanced(geo: THREE.BufferGeometry, material: THREE.Material, matrices: THREE.Matrix4[], tint?: (i: number) => THREE.Color): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, material, matrices.length);
  matrices.forEach((m, i) => {
    im.setMatrixAt(i, m);
    if (tint) im.setColorAt(i, tint(i));
  });
  im.instanceMatrix.needsUpdate = true;
  im.computeBoundingSphere();
  return im;
}

export function addTrees(chunks: THREE.Group[], build: (list: TreeInst[]) => THREE.Object3D[]): void {
  for (let k = 0; k < 7; k++) {
    const list = TREES.filter((t) => t.sector === k);
    if (list.length) for (const o of build(list)) chunks[k].add(o);
  }
}
export function addBoulders(chunks: THREE.Group[], build: (list: BoulderInst[]) => THREE.Object3D[]): void {
  for (let k = 0; k < 7; k++) {
    const list = BOULDERS.filter((b) => b.sector === k);
    if (list.length) for (const o of build(list)) chunks[k].add(o);
  }
}
export function addLighthouses(chunks: THREE.Group[], build: (lh: LighthouseInst) => THREE.Object3D): void {
  for (const lh of LIGHTHOUSES) chunks[lh.sector].add(build(lh));
}
export function addSailboats(chunks: THREE.Group[], build: (sb: SailboatInst) => THREE.Object3D, yaw = 0): { obj: THREE.Object3D; phase: number }[] {
  const out: { obj: THREE.Object3D; phase: number }[] = [];
  for (const sb of SAILBOATS) {
    const holder = new THREE.Group();
    holder.position.set(sb.x, -SAILBOAT_WATERLINE, sb.z);
    holder.rotation.y = sb.rot + yaw;
    holder.add(build(sb));
    chunks[sb.sector].add(holder);
    out.push({ obj: holder, phase: sb.phase });
  }
  return out;
}

// ===== SECTION: low-poly prop geometries =====
function coloredBox(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, rgb: [number, number, number]): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(sx, sy, sz).toNonIndexed();
  g.translate(cx, cy, cz);
  return paint(g, rgb);
}
function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  for (const g of parts) {
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    const c = g.getAttribute('color');
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      nor.push(n.getX(i), n.getY(i), n.getZ(i));
      col.push(c ? c.getX(i) : 1, c ? c.getY(i) : 1, c ? c.getZ(i) : 1);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  out.computeBoundingSphere();
  return out;
}

/** Stacked-box pine, about 19 m tall (matches the supplied model at scale 1). */
export function blockyPineGeometry(trunk: [number, number, number], tiers: [number, number, number][]): THREE.BufferGeometry {
  const parts = [coloredBox(0, 2, 0, 1.1, 4, 1.1, trunk)];
  const spec: [number, number][] = [
    [6.2, 7.6],
    [10.6, 5.8],
    [14.7, 3.8],
    [18.2, 2.0],
  ];
  spec.forEach(([y, w], i) => parts.push(coloredBox(0, y, 0, w, i === 3 ? 3 : 4.4, w, tiers[Math.min(i, tiers.length - 1)])));
  return merge(parts);
}

/** Faceted cone pine for the low-poly eras. */
export function conePineGeometry(radial: number, dark: [number, number, number], light: [number, number, number], trunk: [number, number, number]): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const t = new THREE.CylinderGeometry(0.5, 0.7, 5, Math.max(4, radial - 2), 1).toNonIndexed();
  t.translate(0, 2.5, 0);
  parts.push(paint(t, trunk));
  const tiers = 3;
  for (let i = 0; i < tiers; i++) {
    const r = 5.2 - i * 1.5;
    const h = 6.4;
    const c = new THREE.ConeGeometry(r, h, radial, 1).toNonIndexed();
    c.translate(0, 5.5 + i * 4.3 + h / 2, 0);
    c.computeVertexNormals();
    parts.push(paint(c, i === tiers - 1 ? light : dark));
  }
  return merge(parts);
}

/** Wireframe pine: edges plus a black occluding solid. */
export function wirePineGeometry(): { lines: THREE.BufferGeometry; solid: THREE.BufferGeometry } {
  const solidParts: THREE.BufferGeometry[] = [];
  const trunk = new THREE.CylinderGeometry(0.5, 0.7, 5, 5, 1).toNonIndexed();
  trunk.translate(0, 2.5, 0);
  solidParts.push(trunk);
  for (let i = 0; i < 3; i++) {
    const c = new THREE.ConeGeometry(5.2 - i * 1.5, 6.4, 6, 1).toNonIndexed();
    c.translate(0, 5.5 + i * 4.3 + 3.2, 0);
    solidParts.push(c);
  }
  const solid = merge(solidParts);
  const lines = new THREE.EdgesGeometry(solid, 1);
  return { lines, solid };
}

export function clusterGeometry(soup: TriSoup, grid: number, smooth: boolean): THREE.BufferGeometry {
  return clusteredGeometry(clusterSoup(soup, grid), smooth);
}
export function clusterWire(soup: TriSoup, grid: number, minLength: number): { lines: THREE.BufferGeometry; solid: THREE.BufferGeometry } {
  const c = clusterSoup(soup, grid);
  return { lines: clusteredEdges(c, minLength), solid: clusteredGeometry(c, false) };
}
export function voxelGeometry(soup: TriSoup, cell: number, anchorZ?: number): THREE.BufferGeometry {
  return voxelizeSoup(soup, cell, anchorZ);
}
export { merge as mergeColored };

// ===== SECTION: vector-wireframe material (1983) =====
/** Adds the barycentric attribute used for edge detection. Geometry must be non-indexed. */export function addBary(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const n = g.getAttribute('position').count;
  const b = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) b[i * 3 + (i % 3)] = 1;
  g.setAttribute('aBary', new THREE.BufferAttribute(b, 3));
  return g;
}

const WIRE_VERT = /* glsl */ `
attribute vec3 aBary;
varying vec3 vBary;
void main() {
  vBary = aBary;
  #ifdef USE_INSTANCING
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  #else
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
  #endif
  gl_Position = projectionMatrix * mv;
}`;
const WIRE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uWidth;
varying vec3 vBary;
void main() {
  vec3 d = fwidth(vBary);
  vec3 a = smoothstep(vec3(0.0), d * uWidth, vBary);
  float edge = 1.0 - min(min(a.x, a.y), a.z);
  gl_FragColor = vec4(uColor * edge, 1.0);
}`;

/** Hidden-line neon wireframe: dark faces with glowing edges. */
export function makeWireMaterial(rgb: [number, number, number], width = 1.4): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(rgb[0], rgb[1], rgb[2]) }, uWidth: { value: width } },
    vertexShader: WIRE_VERT,
    fragmentShader: WIRE_FRAG,
  });
}

/** sRGB hex -> linear RGB triple. */
export function srgb(hex: number): [number, number, number] {
  const c = new THREE.Color(hex);
  return [c.r, c.g, c.b];
}

/** Planar world-space UVs for tiling diffuse textures. */
export function addWorldUV(geo: THREE.BufferGeometry, scale: number): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  const uv = new Float32Array(p.count * 2);
  for (let i = 0; i < p.count; i++) {
    uv[i * 2] = p.getX(i) * scale;
    uv[i * 2 + 1] = p.getZ(i) * scale;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  return geo;
}

// ===== SECTION: generic world assembly =====
export type WorldSpec = {
  index: number;
  scene: THREE.Scene;
  chunks: THREE.Group[];
  boat: BoatRig;
  glow: [number, number, number];
  /** Uniforms that receive the film time in seconds. */
  timeUniforms: { value: number }[];
  /** Objects that must follow the camera (sky domes). */
  followCamera: THREE.Object3D[];
  /** Objects hidden while a reflection probe is captured. */
  probeHidden?: THREE.Object3D[];
  /** Objects shown only when the whole era world is rendered (not in the aerial chunk pass). */
  fullOnly?: THREE.Object3D[];
  /** Direction towards the era's sun (used by the 2004 lens flare). */
  sunDir?: THREE.Vector3;
  sailboats?: { obj: THREE.Object3D; phase: number }[];
  onUpdate?: (ctx: FrameCtx) => void;
};

export function finishWorld(spec: WorldSpec): EraWorld {
  const membrane: Membrane = makeMembrane(spec.glow);
  spec.scene.add(membrane.mesh);
  spec.scene.add(spec.boat.root);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  let full = true;
  return {
    index: spec.index,
    scene: spec.scene,
    chunks: spec.chunks,
    sunDir: spec.sunDir,
    setMode(mode: 'full' | 'chunk', k: number) {
      full = mode === 'full';
      for (let i = 0; i < 7; i++) spec.chunks[i].visible = full || i === k;
      spec.boat.root.visible = full || k === 6;
      membrane.mesh.visible = full;
    },
    setProbeMode(on: boolean) {
      spec.boat.root.visible = !on;
      membrane.mesh.visible = !on;
      for (const o of spec.probeHidden ?? []) o.visible = !on;
    },
    update(ctx: FrameCtx) {
      spec.boat.update(ctx.frame);
      for (const u of spec.timeUniforms) u.value = ctx.time;
      for (const o of spec.followCamera) o.position.copy(ctx.camera.position);
      const w = TAU / 24;
      if (spec.sailboats) {
        for (const s of spec.sailboats) {
          s.obj.position.y = -SAILBOAT_WATERLINE + 0.07 * Math.sin(w * 9 * ctx.time + s.phase);
          s.obj.rotation.z = 0.035 * Math.sin(w * 7 * ctx.time + s.phase * 1.9);
        }
      }
      membrane.place(ctx.nextPortal);
      membrane.material.uniforms.uTime.value = ctx.time;
      membrane.material.uniforms.uRes.value.set(ctx.resolution[0], ctx.resolution[1]);
      membrane.material.uniforms.uLive.value = ctx.nextTexture !== null ? 1 : 0;
      membrane.material.uniforms.tNext.value = ctx.nextTexture;
      membrane.material.uniforms.uGlitch.value = ctx.glitch;
      spec.onUpdate?.(ctx);
      if (ctx.portalView) spec.boat.root.visible = false;
      for (const o of spec.fullOnly ?? []) o.visible = full && !ctx.portalView;
      void f;
      void boatDistance;
      void riverFrame;
    },
  };
}

export function newScene(): { scene: THREE.Scene; chunks: THREE.Group[] } {
  const scene = new THREE.Scene();
  const chunks: THREE.Group[] = [];
  for (let k = 0; k < 7; k++) {
    const g = new THREE.Group();
    g.name = 'chunk' + k;
    chunks.push(g);
    scene.add(g);
  }
  return { scene, chunks };
}
