// ===== SECTION: 2026 — superb cinematic PBR world =====
import * as THREE from 'three';
import type { Assets } from './assets';
import { BACKDROP, ENV_GLSL, envRotation, makeMembrane, setShadowFlags, type EraWorld, type FrameCtx } from './era';
import { archMatrix, buildArchGeometry, buildTerrainChunk, buildWaterChunk, clusterSoup, clusteredGeometry, soupFromObject } from './geom';
import { BOULDERS, LIGHTHOUSES, SAILBOATS, SAILBOAT_WATERLINE, TREES } from './layout';
import { FPS, TAU, boatDistance } from '../timeline';
import { riverFrame } from './river';
import { SUN_DIR } from './terrain';
import { SUN_MAP_EXTENT, getDetailNormalTexture, getNoiseTexture, getSunShadowTexture } from './textures';
import { createModernBoat, soupColor } from './boat';
import { fbm2, mulberry32 } from './rng';
import { POINT_FRAG, POINT_VERT, createSpray } from './spray';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// ===== SECTION: rock / terrain material =====
const ROCK_VERT_DECL = /* glsl */ `
attribute vec2 aRiver;
attribute float aSun;
varying vec2 vRiver;
varying float vSun;
varying vec3 vWPos;
varying vec3 vWNormal;`;

const ROCK_VERT_BODY = /* glsl */ `
vRiver = aRiver;
vSun = aSun;
#ifdef USE_INSTANCING
  mat4 rockM = modelMatrix * instanceMatrix;
#else
  mat4 rockM = modelMatrix;
#endif
vWPos = (rockM * vec4(transformed, 1.0)).xyz;
vWNormal = normalize(mat3(rockM) * objectNormal);`;

/** Shared by the terrain, the arches and the boulders. 'arch' mode ignores the baked river attributes. */
export function makeRockMaterial(mode: 'terrain' | 'arch', hi: boolean): THREE.MeshLambertMaterial {
  // Lambert lighting: the rock is diffuse, and this skips the costly image-based specular lookups per pixel
  const mat = new THREE.MeshLambertMaterial({ color: 0xffffff });
  mat.defines = { ...(mat.defines ?? {}), ...(mode === 'arch' ? { ROCK_ARCH: '' } : {}), ...(hi ? {} : { ROCK_2014: '' }) };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.tNoise = { value: getNoiseTexture() };
    shader.uniforms.tDetail = { value: getDetailNormalTexture() };
    shader.uniforms.tSunMap = { value: getSunShadowTexture() };
    shader.uniforms.uAmbBoost = { value: mode === 'terrain' ? 1.8 : 1.5 };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + ROCK_VERT_DECL)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + ROCK_VERT_BODY);
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
uniform sampler2D tNoise;
uniform sampler2D tDetail;
uniform sampler2D tSunMap;
uniform float uAmbBoost;
varying vec2 vRiver;
varying float vSun;
varying vec3 vWPos;
varying vec3 vWNormal;
vec3 gAlbedo;
float gRough;
float gAO;
vec3 gWorldN;
float gSun;
float gDetail;
const float SUN_EXTENT = 320.0;
vec3 strataColor(float b) {
  float i = mod(b, 6.0);
  vec3 c = i < 1.0 ? vec3(0.60, 0.33, 0.20) : i < 2.0 ? vec3(0.74, 0.47, 0.29) : i < 3.0 ? vec3(0.50, 0.27, 0.17) : i < 4.0 ? vec3(0.80, 0.58, 0.38) : i < 5.0 ? vec3(0.56, 0.30, 0.20) : vec3(0.68, 0.42, 0.27);
  return c;
}`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `{
  vec3 nW = normalize(vWNormal);
  float slope = 1.0 - nW.y;
  vec3 p = vWPos;
  float h = p.y;
  float nA = texture2D(tNoise, p.xz * 0.013).r;
  float nB = texture2D(tNoise, p.xz * 0.061 + 0.37).g;
  float nC = texture2D(tNoise, p.xz * 0.31).r;
  float sy = h * 0.36 + (nA - 0.5) * 4.0 + (nB - 0.5) * 1.2;
  float band = floor(sy);
  vec3 rock = mix(strataColor(band), strataColor(band + 1.0), smoothstep(0.72, 1.0, fract(sy)));
  rock *= 0.78 + 0.44 * nC;
  rock *= mix(0.75, 1.08, nB);
  vec3 sand = vec3(0.72, 0.58, 0.4) * (0.85 + 0.3 * nB);
  vec3 veg = mix(vec3(0.17, 0.22, 0.09), vec3(0.4, 0.36, 0.16), nB) * (0.8 + 0.4 * nC);
  float rockMask = smoothstep(0.2, 0.4, slope + (nB - 0.5) * 0.12);
  float vegMask = (1.0 - rockMask) * smoothstep(2.4, 4.5, h) * smoothstep(0.3, 0.55, nA * 0.7 + nB * 0.4);
  vec3 col = mix(sand, veg, vegMask);
  col = mix(col, rock, rockMask);
  #ifdef ROCK_2014
    float wet = 0.0;
  #else
    float wet = 1.0 - smoothstep(0.05, 0.75, h);
    col *= mix(1.0, 0.5, wet);
  #endif
  col = mix(col, vec3(0.06, 0.08, 0.07), 1.0 - smoothstep(-1.2, -0.1, h));
  gAlbedo = col;
  gRough = mix(0.93, 0.38, wet * (1.0 - rockMask * 0.5));
  gDetail = mix(0.25, 1.0, rockMask) + vegMask * 0.3;
  gAO = mix(1.0, 0.6 + 0.4 * smoothstep(0.0, 16.0, h), rockMask) * (0.86 + 0.14 * nC);
  gWorldN = nW;
  float shadowH = texture2D(tSunMap, p.xz / (2.0 * SUN_EXTENT) + 0.5).r * 100.0 - 10.0;
  gSun = smoothstep(shadowH - 0.6, shadowH + 1.6, h + 0.5);
  diffuseColor.rgb = col;
}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gRough;')
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `#include <normal_fragment_maps>
{
  vec3 nW = gWorldN;
  vec3 bw = pow(abs(nW), vec3(4.0));
  bw /= (bw.x + bw.y + bw.z);
  vec3 p = vWPos;
  vec3 acc = vec3(0.0);
  #ifdef ROCK_2014
    vec2 d2 = texture2D(tDetail, p.xz * 0.13).xy * 2.0 - 1.0;
    acc = vec3(d2.x, 0.0, d2.y) * 0.9;
  #else
  for (int i = 0; i < 1; i++) {
    float s = 0.21;
    vec3 tx = texture2D(tDetail, p.zy * s).xyz * 2.0 - 1.0;
    vec3 ty = texture2D(tDetail, p.xz * s).xyz * 2.0 - 1.0;
    vec3 tz = texture2D(tDetail, p.xy * s).xyz * 2.0 - 1.0;
    vec3 nx = vec3(tx.xy + nW.zy, abs(tx.z) * nW.x);
    vec3 ny = vec3(ty.xy + nW.xz, abs(ty.z) * nW.y);
    vec3 nz = vec3(tz.xy + nW.xy, abs(tz.z) * nW.z);
    acc += normalize(nx.zyx * bw.x + ny.xzy * bw.y + nz.xyz * bw.z) - nW;
  }
  #endif
  vec3 wn = normalize(nW + acc * gDetail * 0.85);
  normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
}`,
      )
      .replace(
        '#include <lights_fragment_begin>',
        /* glsl */ `#include <lights_fragment_begin>
reflectedLight.directDiffuse *= gSun;
reflectedLight.directSpecular *= gSun;`,
      )
      .replace(
        '#include <lights_fragment_end>',
        /* glsl */ `#include <lights_fragment_end>
reflectedLight.indirectDiffuse *= gAO * uAmbBoost;
reflectedLight.indirectSpecular *= gAO;`,
      );
  };
  return mat;
}

// ===== SECTION: river water =====
const WATER_VERT = /* glsl */ `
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

const WATER_FRAG = /* glsl */ `
uniform sampler2D tNoise;
uniform sampler2D tDetail;
uniform sampler2D tEnv;
uniform sampler2D tSunMap;
uniform float uTime;
uniform float uEnvRot;
uniform float uEnvExp;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uAmb;
uniform vec3 uWallCol;
uniform vec2 uBoat;
uniform float uCircuit;
varying vec3 vW;
varying vec2 vRiver;
varying float vShore;
varying vec2 vLat;
varying vec2 vWall;
${ENV_GLSL}

float wakeFoam(vec2 p, out vec2 nOff) {
  float b = mod(uBoat.x - p.x + uCircuit, uCircuit);
  float l = p.y - uBoat.y;
  float al = abs(l);
  float W = 1.25 + b * 0.31;
  float env = smoothstep(1.5, 5.0, b) * exp(-b / 60.0);
  float armW = 0.45 + 0.03 * b;
  float arm = exp(-pow((al - W) / armW, 2.0)) * env;
  float inside = (1.0 - smoothstep(W * 0.7, W, al)) * env;
  float ph = b * 1.9 - pow(al / max(W, 0.1), 2.0) * 3.0 - uTime * 4.974;
  nOff = vec2(cos(ph) * inside * 0.55, sign(l) * sin(ph * 0.5) * inside * 0.25);
  float washW = 1.5 + 0.022 * b;
  float wash = (1.0 - smoothstep(washW * 0.55, washW, al)) * smoothstep(3.0, 5.5, b) * exp(-b / 26.0);
  float nA = texture2D(tNoise, p * vec2(0.35, 0.6) + 0.13).r;
  float nB = texture2D(tNoise, p * vec2(1.1, 1.7)).g;
  float nC = texture2D(tNoise, p * vec2(0.09, 0.21) + 0.5).r;
  float fn = nA * 0.6 + nB * 0.4;
  float arms = arm * smoothstep(0.38, 0.72, fn + arm * 0.3) * (0.55 + 0.45 * nC);
  float washF = wash * smoothstep(0.3, 0.64, fn + wash * 0.45) * (0.7 + 0.3 * nC);
  return clamp(arms + washF, 0.0, 1.0);
}

void main() {
  vec3 toCam = cameraPosition - vW;
  float dist = length(toCam);
  vec3 V = toCam / dist;
  vec2 p = vRiver;
  vec2 T = vec2(-vLat.y, vLat.x);
  vec2 L = vLat;
  vec2 n1 = texture2D(tDetail, (p + vec2(uTime * 0.75, 0.0)) / 6.0).xy * 2.0 - 1.0;
  #ifdef WATER_2014
    vec2 nxy = n1 * 1.1;
  #else
    vec2 n2 = texture2D(tDetail, (p * vec2(1.0, 1.3) + vec2(uTime * 0.4792, uTime * 0.2875)) / 2.3).xy * 2.0 - 1.0;
    vec2 nxy = n1 * 0.8 + n2 * 0.5;
  #endif
  vec2 wn;
  float wake = wakeFoam(p, wn);
  nxy += wn;
  float att = clamp(45.0 / dist, 0.35, 1.0);
  vec3 N = normalize(vec3(0.0, 1.0, 0.0) + vec3(T.x * nxy.x + L.x * nxy.y, 0.0, T.y * nxy.x + L.y * nxy.y) * 0.38 * att);

  float NdV = max(dot(N, V), 0.0);
  float F = 0.02 + 0.98 * pow(1.0 - NdV, 5.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  R = normalize(R);
  vec3 env = envColor(tEnv, R, uEnvRot, uEnvExp);
  float rl = max(length(R.xz), 1e-3);
  float lat = dot(R.xz / rl, L);
  float wallTan = lat > 0.0 ? vWall.x : vWall.y;
  float skyVis = smoothstep(0.75, 1.25, (R.y / rl) / (wallTan * abs(lat) + 1e-3));
  #ifdef WATER_2014
    vec3 refl = env;
  #else
    vec3 refl = mix(uWallCol, env, skyVis);
  #endif

  vec2 sunXZ = normalize(uSunDir.xz);
  float shadowH = texture2D(tSunMap, vW.xz / 640.0 + 0.5).r * 100.0 - 10.0;
  float sunVis = smoothstep(-3.5, 1.0, -shadowH);

  // soft boat shadow on the water
  float b = mod(uBoat.x - p.x + uCircuit, uCircuit);
  float l = p.y - uBoat.y;
  float along = -b;
  vec2 shOff = vec2(dot(-sunXZ, T), dot(-sunXZ, L)) * (1.3 / (uSunDir.y / length(uSunDir.xz)));
  vec2 sq = abs(vec2(along, l) - shOff) - vec2(3.4, 1.2);
  float shadow = (1.0 - smoothstep(-0.3, 1.6, max(sq.x, sq.y))) * sunVis;
  float lit = sunVis * (1.0 - 0.85 * shadow);

  vec3 Hh = normalize(V + uSunDir);
  float NdH = max(dot(N, Hh), 0.0);
  #ifdef WATER_2014
    float spec = pow(NdH, 140.0) * 1.3;
  #else
    float spec = pow(NdH, 480.0) * 8.0 + pow(NdH, 80.0) * 0.45;
  #endif
  vec3 glint = uSunCol * spec * lit;

  float depthF = smoothstep(0.0, 7.0, vShore);
  vec3 body = mix(vec3(0.045, 0.2, 0.19), vec3(0.01, 0.065, 0.095), depthF) * (uAmb + uSunCol * 0.22 * lit);

  float lap = 0.5 + 0.5 * sin(vShore * 5.0 - uTime * 2.618 + texture2D(tNoise, p * 0.05).r * 6.0);
  float shore = (1.0 - smoothstep(0.0, 1.1, vShore)) * (0.35 + 0.65 * lap) * smoothstep(-0.6, 0.1, vShore);
  float hullW = 1.28 * pow(max(1.0 - pow((along + 0.3) / 3.95, 2.0), 0.0), 0.6);
  float sd = abs(l) - hullW;
  float ring = (1.0 - smoothstep(0.0, 0.45, abs(sd - 0.1))) * step(-3.6, along) * step(along, 3.75);
  float bowF = (1.0 - smoothstep(0.05, 0.9, sd)) * smoothstep(0.0, 2.8, along) * step(along, 3.9) * smoothstep(0.42, 0.75, texture2D(tNoise, p * vec2(0.9, 1.4)).g + 0.2);
  float foam = clamp(shore + wake * 0.85 + ring * 0.7 + bowF * 0.6, 0.0, 1.0);
  vec3 foamCol = vec3(0.9, 0.94, 0.97) * (uAmb * 0.85 + uSunCol * 0.2 * lit) * 0.86;

  vec3 col = mix(body, refl, F) + glint;
  col = mix(col, foamCol, foam);
  float edge = texture2D(tNoise, p * 0.11).r;
  float alpha = smoothstep(-0.45, 0.7, vShore + (edge - 0.5) * 0.7);
  gl_FragColor = vec4(col, alpha);
}`;

// ===== SECTION: sky =====
const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */ `
uniform sampler2D tEnv;
uniform float uRot;
uniform float uExp;
uniform vec3 uBackdrop;
uniform float uAerial;
varying vec3 vDir;
${ENV_GLSL}
void main() {
  vec3 d = normalize(vDir);
  vec3 col = envColor(tEnv, d, uRot, uExp);
  gl_FragColor = vec4(mix(col, uBackdrop, uAerial), 1.0);
}`;

// ===== SECTION: spray, mist and light shafts =====
const SHAFT_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SHAFT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vUv;
void main() {
  float across = 1.0 - abs(vUv.x * 2.0 - 1.0);
  float along = smoothstep(0.0, 0.2, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));
  float a = across * across * along * uOpacity;
  gl_FragColor = vec4(uColor * a, 1.0);
}`;

// ===== SECTION: world builder =====
export type ModernEra = '2014' | '2026';

export function createWorldModern(assets: Assets, index: number, era: ModernEra): EraWorld {
  const hi = era === '2026';
  const scene = new THREE.Scene();
  const chunks: THREE.Group[] = [];
  for (let k = 0; k < 7; k++) {
    const g = new THREE.Group();
    g.name = 'chunk' + k;
    chunks.push(g);
    scene.add(g);
  }
  const envRot = envRotation(assets.hdrSunDir);

  // ---- terrain ----
  const rockTerrain = makeRockMaterial('terrain', hi);
  const canonGeometries: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 7; k++) {
    const geo = buildTerrainChunk(k, { stepMeters: 1.55, detail: 1, quantize: 0, sunBake: false });
    canonGeometries.push(geo);
    const mesh = new THREE.Mesh(geo, rockTerrain);
    mesh.receiveShadow = true;
    mesh.castShadow = false; // large-scale canyon shadows come from the sun-shadow height map
    chunks[k].add(mesh);
  }

  // ---- arches ----
  const rockArch = makeRockMaterial('arch', hi);
  const archGeo = buildArchGeometry('high');
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(archGeo, rockArch);
    m.matrixAutoUpdate = false;
    m.matrix.copy(archMatrix(k));
    m.castShadow = true;
    m.receiveShadow = true;
    chunks[k].add(m);
  }

  // ---- water ----
  const sunColor = new THREE.Color(1.0, 0.63, 0.33).multiplyScalar(5.2);
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      tNoise: { value: getNoiseTexture() },
      tDetail: { value: getDetailNormalTexture() },
      tEnv: { value: assets.hdr },
      tSunMap: { value: getSunShadowTexture() },
      uTime: { value: 0 },
      uEnvRot: { value: envRot },
      uEnvExp: { value: 1.0 },
      uSunDir: { value: new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]) },
      uSunCol: { value: sunColor.clone() },
      uAmb: { value: new THREE.Color(0.3, 0.37, 0.5) },
      uWallCol: { value: new THREE.Color(0.16, 0.1, 0.07) },
      uBoat: { value: new THREE.Vector2(0, 0) },
      uCircuit: { value: 528 },
    },
    defines: hi ? {} : { WATER_2014: '' },
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
  });
  for (let k = 0; k < 7; k++) {
    const geo = buildWaterChunk(k, { stepMeters: 1.55, latSteps: 20, overlap: 2.5 });
    const mesh = new THREE.Mesh(geo, waterMat);
    mesh.renderOrder = 1;
    chunks[k].add(mesh);
  }

  // ---- pines ----
  const pineRoot = assets.pine.scene;
  pineRoot.updateMatrixWorld(true);
  const pineParts: THREE.Mesh[] = [];
  pineRoot.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) pineParts.push(m);
  });
  const pineSoup = soupFromObject(pineRoot, (m) => soupColor(m));
  const pineFarGeo = clusteredGeometry(clusterSoup(pineSoup, 0.9), true);
  const pineFarMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  const rnd = mulberry32(5521);
  for (let k = 0; k < 7; k++) {
    for (const lod of [0, 1]) {
      const list = TREES.filter((t) => t.sector === k && t.lod === lod);
      if (list.length === 0) continue;
      const mats = list.map((t) => {
        dummy.position.set(t.x, t.y, t.z);
        dummy.rotation.set(t.tilt, t.rot, t.tilt * 0.7);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        return dummy.matrix.clone();
      });
      const tints = list.map(() => {
        const v = 0.82 + rnd() * 0.36;
        return new THREE.Color(v * (0.95 + rnd() * 0.12), v, v * (0.9 + rnd() * 0.15));
      });
      if (lod === 0) {
        for (const part of pineParts) {
          const im = new THREE.InstancedMesh(part.geometry, part.material, list.length);
          const local = new THREE.Matrix4().copy(pineRoot.matrixWorld).invert().multiply(part.matrixWorld);
          const mm = new THREE.Matrix4();
          for (let i = 0; i < list.length; i++) {
            mm.multiplyMatrices(mats[i], local);
            im.setMatrixAt(i, mm);
            im.setColorAt(i, tints[i]);
          }
          im.castShadow = k === 6; // only the trees along the hero segment need to cast real-time shadows
          im.receiveShadow = true;
          im.instanceMatrix.needsUpdate = true;
          im.computeBoundingSphere();
          chunks[k].add(im);
        }
      } else {
        const im = new THREE.InstancedMesh(pineFarGeo, pineFarMat, list.length);
        for (let i = 0; i < list.length; i++) {
          im.setMatrixAt(i, mats[i]);
          im.setColorAt(i, tints[i]);
        }
        im.castShadow = false;
        im.receiveShadow = true;
        im.instanceMatrix.needsUpdate = true;
        im.computeBoundingSphere();
        chunks[k].add(im);
      }
    }
  }

  // ---- boulders ----
  let boulderGeo: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1, 2);
  boulderGeo.deleteAttribute('normal');
  boulderGeo.deleteAttribute('uv');
  boulderGeo = mergeVertices(boulderGeo, 1e-4);
  {
    const p = boulderGeo.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i);
      const y = p.getY(i);
      const z = p.getZ(i);
      const d = 1 + 0.22 * fbm2(x * 1.7 + y * 0.9, z * 1.7 - y * 1.1, 3, 811) + 0.08 * fbm2(x * 5 + z * 3, y * 5, 2, 812);
      p.setXYZ(i, x * d, y * d, z * d);
    }
    boulderGeo.computeVertexNormals();
  }
  for (let k = 0; k < 7; k++) {
    const list = BOULDERS.filter((b) => b.sector === k);
    const im = new THREE.InstancedMesh(boulderGeo, rockArch, list.length);
    list.forEach((b, i) => {
      dummy.position.set(b.x, b.y, b.z);
      dummy.rotation.set(b.rx, b.ry, b.rz);
      dummy.scale.set(b.sx, b.sy, b.sz);
      dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix);
      const v = 0.62 + rnd() * 0.25;
      tint.setRGB(v, v * 0.96, v * 0.95);
      im.setColorAt(i, tint);
    });
    im.castShadow = true;
    im.receiveShadow = true;
    im.instanceMatrix.needsUpdate = true;
    im.computeBoundingSphere();
    chunks[k].add(im);
  }

  // ---- lighthouses with rotating beacons ----
  const beacons: THREE.Object3D[] = [];
  const beamGeo = new THREE.CylinderGeometry(0.25, 2.6, 70, 16, 1, true);
  beamGeo.translate(0, -35, 0);
  beamGeo.rotateX(Math.PI / 2); // cone axis along +Z
  const beamMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.0, 0.72, 0.36),
    transparent: true,
    opacity: 0.085,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.2, 1.0) });
  for (const lh of LIGHTHOUSES) {
    const obj = assets.lighthouse.scene.clone(true);
    obj.position.set(lh.x, lh.y, lh.z);
    obj.rotation.y = lh.rot;
    setShadowFlags(obj, true, true);
    chunks[lh.sector].add(obj);
    const beacon = new THREE.Group();
    beacon.position.set(lh.x, lh.y + 15.4, lh.z);
    const b1 = new THREE.Mesh(beamGeo, beamMat);
    const b2 = new THREE.Mesh(beamGeo, beamMat);
    b2.rotation.y = Math.PI;
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.55, 12, 8), glowMat);
    beacon.add(b1, b2, lamp);
    beacon.renderOrder = 4;
    chunks[lh.sector].add(beacon);
    beacons.push(beacon);
  }

  // ---- sailboats ----
  const sailboats: { obj: THREE.Object3D; phase: number }[] = [];
  for (const sb of SAILBOATS) {
    const holder = new THREE.Group();
    holder.position.set(sb.x, -SAILBOAT_WATERLINE, sb.z);
    holder.rotation.y = sb.rot;
    const obj = assets.sailboat.scene.clone(true);
    setShadowFlags(obj, true, true);
    holder.add(obj);
    chunks[sb.sector].add(holder);
    sailboats.push({ obj: holder, phase: sb.phase });
  }

  // ---- sky ----
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      tEnv: { value: assets.hdr },
      uRot: { value: envRot },
      uExp: { value: 1.0 },
      uBackdrop: { value: BACKDROP.clone() },
      uAerial: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    depthTest: true,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(2500, 48, 24), skyMat);
  sky.renderOrder = 100; // after the opaque geometry, so covered sky pixels are never shaded
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- lights ----
  const sun = new THREE.DirectionalLight(sunColor.clone(), 1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  const sc = sun.shadow.camera;
  sc.left = -36;
  sc.right = 36;
  sc.top = 36;
  sc.bottom = -36;
  sc.near = 20;
  sc.far = 420;
  sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.06;
  scene.add(sun);
  scene.add(sun.target);
  const hemi = new THREE.HemisphereLight(new THREE.Color(0.5, 0.62, 1.0), new THREE.Color(0.34, 0.22, 0.14), 0.55);
  scene.add(hemi);

  // ---- boat ----
  const boat = createModernBoat(assets, true);
  scene.add(boat.root);

  // ---- spray ----
  const spray = createSpray(hi ? 1800 : 700, 2207, [0.9, 0.92, 0.95]);
  scene.add(spray.points);

  // ---- river mist ----
  const mistRnd = mulberry32(9931);
  const mistBase: { x: number; y: number; z: number; phase: number; size: number }[] = [];
  for (let i = 0; i < (hi ? 46 : 0); i++) {
    const th = Math.PI + mistRnd() * Math.PI;
    const side = mistRnd() < 0.5 ? -1 : 1;
    const r = 84 + 9 * Math.cos(th) + side * (13 + mistRnd() * 16);
    mistBase.push({ x: r * Math.cos(th), y: 1.0 + mistRnd() * 3.0, z: r * Math.sin(th), phase: mistRnd() * TAU, size: 10 + mistRnd() * 12 });
  }
  const mistPos = new Float32Array(mistBase.length * 3);
  const mistSize = new Float32Array(mistBase.length);
  const mistAlpha = new Float32Array(mistBase.length);
  const mistGeo = new THREE.BufferGeometry();
  mistGeo.setAttribute('position', new THREE.BufferAttribute(mistPos, 3));
  mistGeo.setAttribute('aSize', new THREE.BufferAttribute(mistSize, 1));
  mistGeo.setAttribute('aAlpha', new THREE.BufferAttribute(mistAlpha, 1));
  const mistMat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1000 }, uMaxSize: { value: 420 }, uColor: { value: new THREE.Color(1.0, 0.74, 0.5) } },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const mist = new THREE.Points(mistGeo, mistMat);
  mist.frustumCulled = false;
  mist.renderOrder = 5;
  scene.add(mist);

  // ---- light shafts ----
  const shaftMat = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(1.0, 0.72, 0.42) }, uOpacity: { value: 0.16 } },
    vertexShader: SHAFT_VERT,
    fragmentShader: SHAFT_FRAG,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });
  const shafts: { mesh: THREE.Mesh; center: THREE.Vector3 }[] = [];
  const shaftGeo = new THREE.PlaneGeometry(1, 1);
  const shaftSpots: [number, number, number, number][] = [
    // theta (deg), lateral offset (m), height (m), width (m)
    [196, -6, 22, 7],
    [228, 8, 26, 9],
    [262, -10, 24, 8],
    [300, 2, 28, 10],
    [338, -4, 24, 8],
  ];
  for (const [deg, lat, hgt, width] of hi ? shaftSpots : []) {
    const th = (deg * Math.PI) / 180;
    const r = 84 + 9 * Math.cos(th) + lat;
    const mesh = new THREE.Mesh(shaftGeo, shaftMat);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    scene.add(mesh);
    shafts.push({ mesh, center: new THREE.Vector3(r * Math.cos(th), hgt, r * Math.sin(th)) });
  }

  // ---- portal membrane ----
  const membrane = makeMembrane(hi ? [0.62, 0.6, 0.58] : [0.5, 0.58, 0.78]);
  scene.add(membrane.mesh);

  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  const boatPos = new THREE.Vector3();
  const axis = new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]).normalize();
  const right = new THREE.Vector3().crossVectors(axis, new THREE.Vector3(0, 1, 0)).normalize();
  const upv = new THREE.Vector3().crossVectors(right, axis).normalize();
  const tmp = new THREE.Vector3();
  const tmp2 = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const mBasis = new THREE.Matrix4();
  let chunkMode: number | null = null;

  return {
    index,
    scene,
    chunks,
    canonGeometries,
    /** Hides the boat and the particle effects while the reflection probe is captured. */
    setProbeMode(on: boolean, skyOnly = false) {
      boat.root.visible = !on;
      spray.points.visible = !on;
      mist.visible = !on;
      membrane.mesh.visible = !on;
      for (const s of shafts) s.mesh.visible = !on;
      for (const c of chunks) c.visible = !skyOnly;
    },
    setMode(mode: 'full' | 'chunk', k: number) {
      chunkMode = mode === 'chunk' ? k : null;
      sun.castShadow = mode === 'full';
      for (let i = 0; i < 7; i++) chunks[i].visible = mode === 'full' || i === k;
      boat.root.visible = mode === 'full' || k === 6;
      membrane.mesh.visible = mode === 'full';
      spray.points.visible = mode === 'full';
      mist.visible = mode === 'full' || k === 6;
      for (const s of shafts) s.mesh.visible = mode === 'full' || k === 6;
    },
    update(ctx: FrameCtx) {
      const { frame, time, camera } = ctx;
      if (ctx.portalView) {
        boat.root.visible = false;
        spray.points.visible = false;
      }
      boat.update(frame);
      boatPos.copy(boat.root.position);
      riverFrame(boatDistance(frame), f);

      // sun follows the boat, snapped to shadow-map texels
      const texel = 72 / 1024;
      const pr = Math.round(boatPos.dot(right) / texel) * texel;
      const pu = Math.round(boatPos.dot(upv) / texel) * texel;
      const pa = boatPos.dot(axis);
      tmp.set(0, 0, 0).addScaledVector(right, pr).addScaledVector(upv, pu).addScaledVector(axis, pa);
      sun.target.position.copy(tmp);
      sun.position.copy(tmp).addScaledVector(axis, 200);
      sun.target.updateMatrixWorld();

      sky.position.copy(camera.position);
      skyMat.uniforms.uAerial.value = ctx.aerial;
      waterMat.uniforms.uTime.value = time;
      waterMat.uniforms.uBoat.value.set(f.s, 0);

      // spray
      const scale = ctx.resolution[1] / (2 * Math.tan((camera.fov * Math.PI) / 360));
      spray.update(frame, time, scale);
      mistMat.uniforms.uScale.value = scale;

      // mist
      const w = TAU / 24;
      for (let i = 0; i < mistBase.length; i++) {
        const b = mistBase[i];
        mistPos[i * 3] = b.x + 3.5 * Math.sin(w * 2 * time + b.phase);
        mistPos[i * 3 + 1] = b.y + 0.6 * Math.sin(w * 3 * time + b.phase * 1.7);
        mistPos[i * 3 + 2] = b.z + 3.5 * Math.cos(w * 2 * time + b.phase * 0.6);
        mistSize[i] = b.size;
        mistAlpha[i] = 0.022 * (0.6 + 0.4 * Math.sin(w * 4 * time + b.phase * 2.3));
      }
      mistGeo.getAttribute('position').needsUpdate = true;
      mistGeo.getAttribute('aAlpha').needsUpdate = true;
      mistGeo.getAttribute('aSize').needsUpdate = true;

      // light shafts: quads stretched along the sun direction, turned towards the camera
      for (const s of shafts) {
        tmp.copy(camera.position).sub(s.center);
        tmp2.crossVectors(axis, tmp).normalize();
        const len = 70;
        mBasis.makeBasis(tmp2, axis, new THREE.Vector3().crossVectors(tmp2, axis));
        q.setFromRotationMatrix(mBasis);
        s.mesh.quaternion.copy(q);
        s.mesh.position.copy(s.center);
        s.mesh.scale.set(9, len, 1);
      }
      shaftMat.uniforms.uOpacity.value = 0.16 * (1 - ctx.aerial);

      for (let i = 0; i < beacons.length; i++) beacons[i].rotation.y = (time / 6) * TAU + i * 1.3;
      for (const s of sailboats) {
        s.obj.position.y = -SAILBOAT_WATERLINE + 0.07 * Math.sin(w * 9 * time + s.phase);
        s.obj.rotation.z = 0.035 * Math.sin(w * 7 * time + s.phase * 1.9);
      }

      // membrane
      membrane.place(ctx.nextPortal);
      membrane.material.uniforms.uTime.value = time;
      membrane.material.uniforms.uRes.value.set(ctx.resolution[0], ctx.resolution[1]);
      const live = ctx.nextTexture !== null && chunkMode === null;
      membrane.material.uniforms.uLive.value = live ? 1 : 0;
      membrane.material.uniforms.uGlitch.value = ctx.glitch;
      membrane.material.uniforms.tNext.value = ctx.nextTexture;
    },
  };
}

// ===== SECTION: era entry points =====
export function createWorld2026(assets: Assets, index: number): EraWorld {
  return createWorldModern(assets, index, '2026');
}
export function createWorld2014(assets: Assets, index: number): EraWorld {
  return createWorldModern(assets, index, '2014');
}
