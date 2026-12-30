// ===== SECTION: 1990 — vibrant 16-bit pixel art =====
import * as THREE from 'three';
import type { Assets } from './assets';
import { BACKDROP, HASH_GLSL, type EraWorld } from './era';
import {
  RIVER_VERT,
  addBoulders,
  addLighthouses,
  addSailboats,
  addTerrain,
  addTrees,
  addWater,
  blockyPineGeometry,
  boulderMatrix,
  clusterGeometry,
  faceColors,
  finishWorld,
  getSoups,
  instanced,
  newScene,
  paint,
  srgb,
  treeMatrix,
  voxelGeometry,
} from './eraKit';
import { archMatrix, buildArchGeometry } from './geom';
import { createBoat1990, shadeByFace } from './boat';
import { boatDistance } from '../timeline';
import { riverFrame } from './river';
import { getNoiseTexture } from './textures';

const SAND = srgb(0xf3dca2);
const SAND_DARK = srgb(0xd9b877);
const ROCK_A = srgb(0xe9b56c);
const ROCK_B = srgb(0xd08a45);
const ROCK_C = srgb(0xb86b3a);
const LAV_A = srgb(0xb79ad6);
const LAV_B = srgb(0x8e70b8);
const GRASS_A = srgb(0x58b34c);
const GRASS_B = srgb(0x3f9440);
const BED = srgb(0x2b5fb8);
const SUN: [number, number, number] = [0.47, 0.78, 0.41];

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */ `
uniform sampler2D tNoise;
uniform float uAerial;
uniform vec3 uBackdrop;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = clamp(d.y, 0.0, 1.0);
  float band = floor(e * 9.0) / 9.0;
  vec3 col = mix(vec3(0.17, 0.52, 0.95), vec3(0.01, 0.08, 0.68), band);
  // blocky clouds
  vec2 cuv = vec2(atan(d.z, d.x) * 3.0, d.y * 9.0);
  vec2 cell = floor(cuv * 6.0) / 6.0;
  float n = texture2D(tNoise, cell * 0.11 + 0.3).r;
  float cloud = step(0.6, n) * step(0.05, d.y) * step(d.y, 0.5);
  float lit = step(0.66, texture2D(tNoise, cell * 0.11 + 0.3 + vec2(0.0, 0.025)).r);
  col = mix(col, mix(vec3(0.62, 0.78, 0.98), vec3(1.0), lit), cloud);
  gl_FragColor = vec4(mix(col, uBackdrop, uAerial), 1.0);
}`;

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec2 uBoat;
uniform float uCircuit;
varying vec3 vW;
varying vec2 vRiver;
varying float vShore;
varying vec2 vLat;
varying vec2 vWall;
${HASH_GLSL}
void main() {
  vec2 p = vRiver;
  float b = mod(uBoat.x - p.x + uCircuit, uCircuit);
  float l = p.y - uBoat.y;
  vec3 col = mix(vec3(0.27, 0.69, 0.92), vec3(0.03, 0.2, 0.74), step(2.2, vShore));
  col = mix(col, vec3(0.01, 0.11, 0.5), step(7.5, vShore));
  // animated pixel highlights drifting with the current
  vec2 cell = floor(vec2(p.x - uTime * 4.0, p.y));
  float h = hash12(cell);
  float tw = step(0.9, h) * step(0.5, fract(h * 7.0 + uTime * 1.5));
  col = mix(col, vec3(1.0), tw * 0.85);
  // pixel wake
  vec2 wc = floor(vec2(b, l) / 0.9);
  float cb = (wc.x + 0.5) * 0.9;
  float cl = (wc.y + 0.5) * 0.9;
  float W = 1.3 + cb * 0.33;
  float arm = step(abs(abs(cl) - W), 0.55) * step(1.6, cb) * step(cb, 30.0) * step(0.3, hash12(wc + 7.0));
  float wash = step(abs(cl), 1.3 + cb * 0.025) * step(3.0, cb) * step(cb, 14.0) * step(0.35, hash12(wc + 3.0));
  col = mix(col, vec3(1.0), max(arm, wash));
  gl_FragColor = vec4(col, 1.0);
}`;

function boost(geo: THREE.BufferGeometry, gain: number): THREE.BufferGeometry {
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setXYZ(i, Math.min(1, c.getX(i) * gain), Math.min(1, c.getY(i) * gain), Math.min(1, c.getZ(i) * gain));
  c.needsUpdate = true;
  return geo;
}

export function createWorld1990(assets: Assets, index: number): EraWorld {
  const { scene, chunks } = newScene();
  const soups = getSoups(assets);
  const flat = new THREE.MeshBasicMaterial({ vertexColors: true });

  // ---- terrain ----
  addTerrain(chunks, { stepMeters: 3.6, detail: 0.45, quantize: 2.0, sunBake: false }, flat, (geo) =>
    faceColors(geo, (nx, ny, nz, cx, cy, cz) => {
      if (cy < -0.2) return BED;
      if (Math.abs(ny) < 0.6) {
        const band = Math.floor(cy / 3.2) % 3;
        const sun = nx * SUN[0] + ny * SUN[1] + nz * SUN[2];
        if (sun < -0.05) return band === 1 ? LAV_B : LAV_A;
        return band === 0 ? ROCK_A : band === 1 ? ROCK_B : ROCK_C;
      }
      if (cy < 2.6) return cy < 0.9 ? SAND_DARK : SAND;
      return (Math.floor(cx / 9) + Math.floor(cz / 9)) & 1 ? GRASS_A : GRASS_B;
    }),
  );

  // ---- water ----
  const time = { value: 0 };
  const boat = { value: new THREE.Vector2() };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uBoat: boat, uCircuit: { value: 528 } },
    vertexShader: RIVER_VERT,
    fragmentShader: WATER_FRAG,
  });
  addWater(chunks, { stepMeters: 3.6, latSteps: 12, overlap: 2.5 }, waterMat);

  // ---- arches ----
  const archGeo = faceColors(buildArchGeometry('blocky'), (nx, ny, nz) => (nz > 0.5 ? ROCK_A : nz < -0.5 ? LAV_B : Math.abs(nx) > 0.5 ? ROCK_C : ROCK_B));
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(archGeo, flat);
    m.matrixAutoUpdate = false;
    m.matrix.copy(archMatrix(k));
    chunks[k].add(m);
  }
  // floating red-and-white lifebuoy ring in front of the 1990 -> 1997 archway
  const ringGeo = new THREE.TorusGeometry(8.2, 1.35, 8, 32);
  ringGeo.translate(0, 9.9, -0.4);
  const ring = faceColors(ringGeo, (nx, ny, nz, cx, cy) => {
    const a = Math.atan2(cy - 9.9, cx) + Math.PI;
    return Math.floor((a / (Math.PI * 2)) * 8) % 2 === 0 ? srgb(0xe23b2e) : srgb(0xf6f2e8);
  });
  const ringMesh = new THREE.Mesh(ring, flat);
  ringMesh.matrixAutoUpdate = false;
  ringMesh.matrix.copy(archMatrix(3));
  chunks[3].add(ringMesh);

  // ---- props ----
  const pineGeo = shadeByFace(blockyPineGeometry(srgb(0x7a4a2a), [srgb(0x2f8a3c), srgb(0x3f9e45), srgb(0x55b550), srgb(0x6cc45a)]), [1.0, 0.85, 0.7]);
  addTrees(chunks, (list) => [instanced(pineGeo, flat, list.map(treeMatrix))]);
  const boulderGeo = shadeByFace(paint(new THREE.BoxGeometry(1.6, 1.3, 1.6).toNonIndexed(), srgb(0x9a8676)), [1.0, 0.82, 0.66]);
  addBoulders(chunks, (list) => [instanced(boulderGeo, flat, list.map(boulderMatrix))]);

  const lhGeo = shadeByFace(boost(clusterGeometry(soups.lighthouse, 0.5, false), 1.35), [1.0, 0.86, 0.72]);
  addLighthouses(chunks, (lh) => {
    const m = new THREE.Mesh(lhGeo, flat);
    m.position.set(lh.x, lh.y, lh.z);
    m.rotation.y = lh.rot;
    return m;
  });
  const sbGeo = shadeByFace(boost(voxelGeometry(soups.sailboat, 0.4), 1.3), [1.0, 0.86, 0.72]);
  const sailboats = addSailboats(chunks, () => new THREE.Mesh(sbGeo, flat), 0.95);

  // ---- sky ----
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { tNoise: { value: getNoiseTexture() }, uAerial: { value: 0 }, uBackdrop: { value: BACKDROP.clone() } },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 32, 16), skyMat);
  sky.renderOrder = 100;
  sky.frustumCulled = false;
  scene.add(sky);

  const boatRig = createBoat1990(assets);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };

  return finishWorld({
    index,
    scene,
    chunks,
    boat: boatRig,
    glow: [1.0, 0.85, 0.35],
    timeUniforms: [time],
    followCamera: [sky],
    sailboats,
    onUpdate(ctx) {
      riverFrame(boatDistance(ctx.frame), f);
      boat.value.set(f.s, 0);
      skyMat.uniforms.uAerial.value = ctx.aerial;
    },
  });
}
