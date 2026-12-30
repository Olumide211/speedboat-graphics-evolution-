// ===== SECTION: 2004 — mid-2000s PS2 / GameCube: smooth geometry, diffuse textures, big sun =====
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
  addWorldUV,
  boulderMatrix,
  clusterGeometry,
  finishWorld,
  getSoups,
  instanced,
  newScene,
  srgb,
  treeMatrix,
} from './eraKit';
import { archMatrix, buildArchGeometry } from './geom';
import { createBoat2004 } from './boat';
import { boatDistance } from '../timeline';
import { riverFrame } from './river';
import { getDetailNormalTexture, getDiffuseTexture, getNoiseTexture } from './textures';
import { createSpray } from './spray';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

const DEG = Math.PI / 180;
const SUN_AZ = 200 * DEG;
const SUN_EL = 9 * DEG;
export const SUN_2004 = new THREE.Vector3(Math.cos(SUN_EL) * Math.cos(SUN_AZ), Math.sin(SUN_EL), Math.cos(SUN_EL) * Math.sin(SUN_AZ)).normalize();
const SKY_HORIZON = srgb(0xffc27a);
const SKY_MID = srgb(0xe8835a);
const SKY_TOP = srgb(0x4a5fa8);

const STRATA = [srgb(0xc98a5a), srgb(0xb0703f), srgb(0xd9a06a), srgb(0x9a5e38), srgb(0xe0b07a)];
const GRASS_A = srgb(0x6a9a3e);
const GRASS_B = srgb(0x8a9a48);
const SAND = srgb(0xe6c890);
const BED = srgb(0x2a5f6a);

const SKY_VERT = /* glsl */ `
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const SKY_FRAG = /* glsl */ `
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyMid;
uniform vec3 uSkyTop;
uniform float uAerial;
uniform vec3 uBackdrop;
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  float e = clamp(d.y, 0.0, 1.0);
  vec3 col = mix(uSkyHorizon, uSkyMid, smoothstep(0.0, 0.25, e));
  col = mix(col, uSkyTop, smoothstep(0.2, 0.75, e));
  float s = dot(d, uSunDir);
  col += uSunCol * (smoothstep(0.9920, 0.9940, s) * 3.0 + pow(max(s, 0.0), 24.0) * 0.6 + pow(max(s, 0.0), 4.0) * 0.15);
  gl_FragColor = vec4(mix(col, uBackdrop, uAerial), 1.0);
}`;

const WATER_FRAG = /* glsl */ `
uniform sampler2D tDetail;
uniform sampler2D tNoise;
uniform float uTime;
uniform vec3 uSunDir;
uniform vec3 uSunCol;
uniform vec3 uSkyHorizon;
uniform vec3 uSkyTop;
uniform vec2 uBoat;
uniform float uCircuit;
varying vec3 vW;
varying vec2 vRiver;
varying float vShore;
varying vec2 vLat;
varying vec2 vWall;
vec3 skyColor(vec3 d) {
  float e = clamp(d.y, 0.0, 1.0);
  vec3 c = mix(uSkyHorizon, uSkyTop, smoothstep(0.0, 0.6, e));
  float s = max(dot(d, uSunDir), 0.0);
  return c + uSunCol * (pow(s, 90.0) * 1.2 + pow(s, 10.0) * 0.18);
}
void main() {
  vec3 toCam = cameraPosition - vW;
  vec3 V = normalize(toCam);
  vec2 p = vRiver;
  vec2 n = (texture2D(tDetail, (p + vec2(uTime * 0.625, 0.0)) / 5.0).xy * 2.0 - 1.0)
         + (texture2D(tDetail, (p + vec2(-uTime * 1.0833, 0.2)) / 13.0).xy * 2.0 - 1.0) * 0.7;
  vec3 N = normalize(vec3(n.x * 0.22, 1.0, n.y * 0.22));
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 4.0);
  vec3 R = reflect(-V, N);
  R.y = abs(R.y) + 0.02;
  vec3 refl = skyColor(normalize(R));
  vec3 body = mix(vec3(0.06, 0.34, 0.36), vec3(0.02, 0.15, 0.24), smoothstep(0.0, 6.0, vShore));
  float b = mod(uBoat.x - p.x + uCircuit, uCircuit);
  float l = p.y - uBoat.y;
  float W = 1.3 + b * 0.31;
  float env = smoothstep(1.5, 4.0, b);
  float arm = exp(-pow((abs(l) - W) / 0.55, 2.0)) * env * exp(-b / 50.0);
  float wash = (1.0 - smoothstep(0.9, 1.9, abs(l))) * smoothstep(3.0, 5.0, b) * exp(-b / 22.0);
  float fn = texture2D(tNoise, p * vec2(0.4, 0.7)).r;
  float shore = (1.0 - smoothstep(0.0, 1.3, vShore)) * (0.4 + 0.6 * fn);
  float foam = clamp((arm * 0.9 + wash) * (0.55 + 0.45 * fn) + shore, 0.0, 1.0);
  vec3 col = mix(body, refl, F * 0.9);
  col = mix(col, vec3(0.96, 0.98, 1.0), foam);
  float alpha = clamp(mix(0.8, 0.98, F) + foam, 0.0, 1.0) * smoothstep(-0.5, 0.6, vShore);
  gl_FragColor = vec4(col, alpha);
}`;

function smooth(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  let g = geo;
  g.deleteAttribute('normal');
  if (g.getAttribute('uv')) g.deleteAttribute('uv');
  g = mergeVertices(g, 1e-3);
  g.computeVertexNormals();
  return g;
}

function strataColors(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = geo.getAttribute('position');
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const c = STRATA[Math.floor((p.getY(i) + 40) / 4.5) % 5];
    col[i * 3] = c[0];
    col[i * 3 + 1] = c[1];
    col[i * 3 + 2] = c[2];
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export function createWorld2004(assets: Assets, index: number): EraWorld {
  const { scene, chunks } = newScene();
  const soups = getSoups(assets);
  const diffuse = getDiffuseTexture();
  const lambert = new THREE.MeshLambertMaterial({ vertexColors: true, map: diffuse });

  // ---- terrain ----
  addTerrain(
    chunks,
    {
      stepMeters: 2.6,
      detail: 0.7,
      quantize: 0,
      sunBake: false,
      color: (th, rho, h, n) => {
        if (h < -0.2) return BED;
        if (1 - n[1] > 0.3) return STRATA[Math.floor((h + 40) / 4.5) % 5];
        if (h < 2.6) return SAND;
        return Math.sin(th * 37 + rho * 0.21) > 0 ? GRASS_A : GRASS_B;
      },
    },
    lambert,
    (geo) => addWorldUV(geo, 0.075),
  );

  // ---- water ----
  const time = { value: 0 };
  const boat = { value: new THREE.Vector2() };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      tDetail: { value: getDetailNormalTexture() },
      tNoise: { value: getNoiseTexture() },
      uTime: time,
      uSunDir: { value: SUN_2004.clone() },
      uSunCol: { value: new THREE.Color(1.0, 0.72, 0.42) },
      uSkyHorizon: { value: new THREE.Color(SKY_HORIZON[0], SKY_HORIZON[1], SKY_HORIZON[2]) },
      uSkyTop: { value: new THREE.Color(SKY_TOP[0], SKY_TOP[1], SKY_TOP[2]) },
      uBoat: boat,
      uCircuit: { value: 528 },
    },
    vertexShader: RIVER_VERT,
    fragmentShader: WATER_FRAG,
    transparent: true,
    depthWrite: false,
  });
  addWater(chunks, { stepMeters: 2.6, latSteps: 14, overlap: 2.5 }, waterMat);

  // ---- arches ----
  const archGeo = addWorldUV(strataColors(smooth(buildArchGeometry('mid'))), 0.11);
  for (let k = 0; k < 7; k++) {
    const m = new THREE.Mesh(archGeo, lambert);
    m.matrixAutoUpdate = false;
    m.matrix.copy(archMatrix(k));
    chunks[k].add(m);
  }

  // ---- props ----
  const pineGeo = clusterGeometry(soups.pine, 0.7, true);
  addTrees(chunks, (list) => [instanced(pineGeo, lambert, list.map(treeMatrix))]);
  const boulderMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(0.52, 0.42, 0.35) });
  const boulderGeo = smooth(new THREE.IcosahedronGeometry(1, 1));
  addBoulders(chunks, (list) => [instanced(boulderGeo, boulderMat, list.map(boulderMatrix))]);

  addLighthouses(chunks, (lh) => {
    const obj = assets.lighthouse.scene.clone(true);
    obj.position.set(lh.x, lh.y, lh.z);
    obj.rotation.y = lh.rot;
    return obj;
  });
  const sbGeo = clusterGeometry(soups.sailboat, 0.25, true);
  const sailboats = addSailboats(chunks, () => new THREE.Mesh(sbGeo, lambert), 0.9);

  // ---- sky ----
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: SUN_2004.clone() },
      uSunCol: { value: new THREE.Color(1.0, 0.75, 0.45) },
      uSkyHorizon: { value: new THREE.Color(SKY_HORIZON[0], SKY_HORIZON[1], SKY_HORIZON[2]) },
      uSkyMid: { value: new THREE.Color(SKY_MID[0], SKY_MID[1], SKY_MID[2]) },
      uSkyTop: { value: new THREE.Color(SKY_TOP[0], SKY_TOP[1], SKY_TOP[2]) },
      uAerial: { value: 0 },
      uBackdrop: { value: BACKDROP.clone() },
    },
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

  // ---- lights ----
  const sun = new THREE.DirectionalLight(new THREE.Color(1.0, 0.74, 0.48), 2.4);
  sun.position.copy(SUN_2004).multiplyScalar(100);
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(new THREE.Color(0.8, 0.62, 0.6), new THREE.Color(0.3, 0.22, 0.18), 0.95));

  // ---- boat and spray ----
  const boatRig = createBoat2004(assets);
  const spray = createSpray(900, 3301, [1.0, 0.97, 0.92], 1.15);
  scene.add(spray.points);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };

  return finishWorld({
    index,
    scene,
    chunks,
    boat: boatRig,
    glow: [1.0, 0.8, 0.5],
    timeUniforms: [time],
    followCamera: [sky],
    sailboats,
    probeHidden: [spray.points],
    fullOnly: [spray.points],
    sunDir: SUN_2004,
    onUpdate(ctx) {
      riverFrame(boatDistance(ctx.frame), f);
      boat.value.set(f.s, 0);
      skyMat.uniforms.uAerial.value = ctx.aerial;
      spray.update(ctx.frame, ctx.time, ctx.resolution[1] / (2 * Math.tan((ctx.camera.fov * Math.PI) / 360)));
    },
  });
}
