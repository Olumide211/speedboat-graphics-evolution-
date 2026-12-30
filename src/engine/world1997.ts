// ===== SECTION: 1997 — early 3D (PS1 / N64): low-poly, Gouraud shading, vertex snapping =====
import * as THREE from 'three';
import type { Assets } from './assets';
import { BACKDROP, type EraWorld } from './era';
import {
  RIVER_VERT,
  addBoulders,
  addLighthouses,
  addSailboats,
  addTerrain,
  addTrees,
  addWater,
  boulderMatrix,
  clusterGeometry,
  conePineGeometry,
  faceColors,
  finishWorld,
  getSoups,
  instanced,
  newScene,
  paint,
  srgb,
  treeMatrix,
} from './eraKit';
import { archMatrix, buildArchGeometry } from './geom';
import { createBoat1997 } from './boat';
import { boatDistance } from '../timeline';
import { riverFrame } from './river';
import { tilingNoise2 } from './rng';

const SUN_DIR = new THREE.Vector3(Math.cos(0.28) * Math.cos((184.8 * Math.PI) / 180), Math.sin(0.28), Math.cos(0.28) * Math.sin((184.8 * Math.PI) / 180)).normalize();

// ===== SECTION: Gouraud material =====
const GOURAUD_VERT = /* glsl */ `
uniform vec3 uLightDir;
uniform vec3 uLightCol;
uniform vec3 uAmb;
uniform vec2 uSnap;
varying vec3 vCol;
void main() {
  #ifdef USE_INSTANCING
    mat4 m = modelMatrix * instanceMatrix;
  #else
    mat4 m = modelMatrix;
  #endif
  vec3 n = normalize(mat3(m) * normal);
  float d = max(dot(n, uLightDir), 0.0);
  vec3 c = vec3(1.0);
  #ifdef USE_COLOR
    c = color;
  #endif
  #ifdef USE_INSTANCING_COLOR
    c *= instanceColor;
  #endif
  vCol = c * (uAmb + uLightCol * d);
  gl_Position = projectionMatrix * viewMatrix * m * vec4(position, 1.0);
  // PS1-style vertex snapping
  gl_Position.xy = floor(gl_Position.xy / gl_Position.w * uSnap + 0.5) / uSnap * gl_Position.w;
}`;
const GOURAUD_FRAG = /* glsl */ `
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
}`;

export function makeGouraudMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uLightDir: { value: SUN_DIR.clone() },
      uLightCol: { value: new THREE.Color(1.0, 0.78, 0.55).multiplyScalar(0.95) },
      uAmb: { value: new THREE.Color(0.3, 0.3, 0.42) },
      uSnap: { value: new THREE.Vector2(427, 240) },
    },
    vertexShader: GOURAUD_VERT,
    fragmentShader: GOURAUD_FRAG,
    vertexColors: true,
  });
}

// ===== SECTION: sky: crisp banded sunset gradient =====
const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform float uAerial;
uniform vec3 uBackdrop;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = clamp(d.y, 0.0, 1.0);
  float b = floor(e * 16.0) / 16.0;
  vec3 horizon = vec3(1.0, 0.34, 0.04);
  vec3 mid = vec3(0.48, 0.06, 0.14);
  vec3 top = vec3(0.006, 0.01, 0.11);
  vec3 col = b < 0.22 ? mix(horizon, mid, b / 0.22) : mix(mid, top, (b - 0.22) / 0.78);
  float s = max(dot(d, uSunDir), 0.0);
  col += vec3(1.0, 0.5, 0.12) * step(0.988, s) * 0.8 + vec3(0.6, 0.2, 0.04) * step(0.955, s) * 0.4;
  gl_FragColor = vec4(mix(col, uBackdrop, uAerial), 1.0);
}`;

// ===== SECTION: water: affine-mapped low-resolution scrolling texture =====
const WATER_VERT = /* glsl */ `
attribute vec2 aRiver;
attribute float aShore;
uniform vec3 uLightCol;
uniform vec3 uAmb;
varying vec2 vUvAff;
varying float vW;
varying vec2 vRiver;
varying float vShore;
varying vec3 vLit;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * viewMatrix * w;
  vUvAff = (aRiver / 8.0) * gl_Position.w; // affine (non perspective-correct) texture coordinates
  vW = gl_Position.w;
  vRiver = aRiver;
  vShore = aShore;
  vLit = uAmb + uLightCol * 0.6;
}`;
const WATER_FRAG = /* glsl */ `
uniform sampler2D tWater;
uniform float uTime;
uniform vec2 uBoat;
uniform float uCircuit;
varying vec2 vUvAff;
varying float vW;
varying vec2 vRiver;
varying float vShore;
varying vec3 vLit;
void main() {
  vec2 uv = vUvAff / vW + vec2(uTime * 0.5, 0.0);
  vec3 col = texture2D(tWater, uv).rgb * vLit;
  float b = mod(uBoat.x - vRiver.x + uCircuit, uCircuit);
  float l = vRiver.y - uBoat.y;
  float W = 1.3 + b * 0.31;
  float env = smoothstep(1.5, 4.0, b);
  float arm = exp(-pow((abs(l) - W) / 0.5, 2.0)) * env * exp(-b / 50.0);
  float wash = (1.0 - smoothstep(1.0, 1.9, abs(l))) * smoothstep(3.0, 5.0, b) * exp(-b / 22.0);
  float shore = 1.0 - smoothstep(0.0, 1.0, vShore);
  col = mix(col, vec3(0.75, 0.9, 0.95) * vLit, clamp(arm * 0.8 + wash * 0.9 + shore * 0.6, 0.0, 1.0));
  gl_FragColor = vec4(col, 1.0);
}`;

function makeWaterTexture(): THREE.DataTexture {
  const N = 64;
  const data = new Uint8Array(N * N * 4);
  const pal = [srgb(0x2a6a8c), srgb(0x3a88a6), srgb(0x58a8bc), srgb(0x8ccbd4)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const n = 0.6 * tilingNoise2((x / N) * 6, (y / N) * 6, 6, 601) + 0.4 * tilingNoise2((x / N) * 14, (y / N) * 14, 14, 602);
      const c = pal[Math.min(3, Math.floor(n * 4.2))];
      const o = (y * N + x) * 4;
      data[o] = Math.round(Math.pow(c[0], 1 / 2.2) * 255);
      data[o + 1] = Math.round(Math.pow(c[1], 1 / 2.2) * 255);
      data[o + 2] = Math.round(Math.pow(c[2], 1 / 2.2) * 255);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

const ROCKS = [srgb(0x8b5a3c), srgb(0x7a4b33), srgb(0x9c6a45), srgb(0x6e4630)];
const GRASS = srgb(0x5e8c3a);
const SAND = srgb(0xd9b77a);
const BED = srgb(0x2e5a7a);

export function createWorld1997(assets: Assets, index: number): EraWorld {
  const { scene, chunks } = newScene();
  const soups = getSoups(assets);
  const gouraud = makeGouraudMaterial();

  // ---- terrain ----
  addTerrain(chunks, { stepMeters: 4.0, detail: 0.4, quantize: 0, sunBake: false }, gouraud, (geo) =>
    faceColors(geo, (nx, ny, nz, cx, cy) => {
      if (cy < -0.2) return BED;
      if (Math.abs(ny) < 0.62) return ROCKS[Math.floor(cy / 5) & 3];
      return cy < 3 ? SAND : GRASS;
    }),
  );

  // ---- water ----
  const time = { value: 0 };
  const boat = { value: new THREE.Vector2() };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      tWater: { value: makeWaterTexture() },
      uTime: time,
      uBoat: boat,
      uCircuit: { value: 528 },
      uLightCol: gouraud.uniforms.uLightCol,
      uAmb: gouraud.uniforms.uAmb,
    },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
  });
  addWater(chunks, { stepMeters: 4.0, latSteps: 10, overlap: 2.5 }, waterMat);

  // ---- arches ----
  const archGeo = faceColors(buildArchGeometry('low'), (nx, ny, nz) => (nz > 0.5 ? srgb(0xa58a70) : Math.abs(ny) > 0.5 ? srgb(0x8c725c) : srgb(0x77604e)));
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(archGeo, gouraud);
    m.matrixAutoUpdate = false;
    m.matrix.copy(archMatrix(k));
    chunks[k].add(m);
  }

  // ---- props ----
  const pineGeo = conePineGeometry(5, srgb(0x2f6b3a), srgb(0x4a8a45), srgb(0x5a3a22));
  addTrees(chunks, (list) => [instanced(pineGeo, gouraud, list.map(treeMatrix))]);
  const boulderGeo = new THREE.IcosahedronGeometry(1, 0);
  paint(boulderGeo, srgb(0x8a7466));
  addBoulders(chunks, (list) => [instanced(boulderGeo, gouraud, list.map(boulderMatrix))]);

  const lhGeo = clusterGeometry(soups.lighthouse, 0.6, false);
  addLighthouses(chunks, (lh) => {
    const m = new THREE.Mesh(lhGeo, gouraud);
    m.position.set(lh.x, lh.y, lh.z);
    m.rotation.y = lh.rot;
    return m;
  });
  const sbGeo = clusterGeometry(soups.sailboat, 0.45, false);
  const sailboats = addSailboats(chunks, () => new THREE.Mesh(sbGeo, gouraud), 0.7);

  // ---- sky ----
  const skyMat = new THREE.ShaderMaterial({
    uniforms: { uSunDir: { value: SUN_DIR.clone() }, uAerial: { value: 0 }, uBackdrop: { value: BACKDROP.clone() } },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 24, 12), skyMat);
  sky.renderOrder = 100;
  sky.frustumCulled = false;
  scene.add(sky);

  const boatRig = createBoat1997(assets, gouraud);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };

  return finishWorld({
    index,
    scene,
    chunks,
    boat: boatRig,
    glow: [1.0, 0.6, 0.3],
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
