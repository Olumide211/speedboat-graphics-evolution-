// ===== SECTION: 1983 — glowing neon vector wireframe =====
import * as THREE from 'three';
import type { Assets } from './assets';
import type { EraWorld } from './era';
import {
  RIVER_VERT,
  addBary,
  addBoulders,
  addLighthouses,
  addSailboats,
  addTerrain,
  addTrees,
  addWater,
  boulderMatrix,
  clusterGeometry,
  finishWorld,
  getSoups,
  instanced,
  makeWireMaterial,
  newScene,
  treeMatrix,
  wirePineGeometry,
} from './eraKit';
import { archMatrix, buildArchGeometry, gridLines } from './geom';
import { createBoat1983 } from './boat';
import { boatDistance } from '../timeline';
import { riverFrame } from './river';

const CYAN: [number, number, number] = [0.22, 1.45, 1.9];
const GREEN: [number, number, number] = [0.28, 1.9, 0.8];

const WATER_FRAG = /* glsl */ `
uniform float uTime;
uniform vec2 uBoat;
uniform float uCircuit;
uniform vec3 uGreen;
uniform vec3 uCyan;
varying vec3 vW;
varying vec2 vRiver;
varying float vShore;
varying vec2 vLat;
varying vec2 vWall;
void main() {
  vec2 p = vRiver;
  float b = mod(uBoat.x - p.x + uCircuit, uCircuit);
  float l = p.y - uBoat.y;
  vec2 g = vec2(p.x / 4.0, p.y / 3.0);
  vec2 fw = fwidth(g);
  vec2 f = abs(fract(g) - 0.5);
  vec2 lines = 1.0 - smoothstep(vec2(0.0), fw * 1.3, 0.5 - f);
  float grid = max(lines.x, lines.y) * clamp(1.4 - max(fw.x, fw.y) * 2.5, 0.0, 1.0);
  float W = 1.3 + b * 0.31;
  float env = smoothstep(1.5, 4.0, b);
  float arm = exp(-pow((abs(l) - W) / 0.22, 2.0)) * env * exp(-b / 55.0);
  float washEdge = exp(-pow((abs(l) - (1.3 + b * 0.02)) / 0.18, 2.0)) * smoothstep(3.0, 5.0, b) * exp(-b / 30.0);
  float tr = (1.0 - smoothstep(W * 0.9, W, abs(l))) * env * exp(-b / 45.0);
  float trl = 1.0 - smoothstep(0.0, fwidth(b / 2.0) * 1.3, 0.5 - abs(fract(b / 2.0 - uTime * 2.0) - 0.5));
  vec3 col = uGreen * grid * 0.7 + uCyan * (arm + washEdge) * 0.9 + uGreen * tr * trl * 0.7;
  gl_FragColor = vec4(col, 1.0);
}`;

export function createWorld1983(assets: Assets, index: number): EraWorld {
  const { scene, chunks } = newScene();
  const soups = getSoups(assets);
  const black = new THREE.MeshBasicMaterial({ color: 0x000000, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });
  const lineMat = new THREE.LineBasicMaterial({ vertexColors: true });

  // ---- terrain: black occluder with a glowing grid ----
  const geos = addTerrain(chunks, { stepMeters: 4.4, detail: 0.4, quantize: 0, sunBake: false }, black);
  for (const geo of geos) {
    const dim: [number, number, number] = [CYAN[0] * 0.55, CYAN[1] * 0.55, CYAN[2] * 0.55];
    chunks[geo.userData.sector as number].add(new THREE.LineSegments(gridLines(geo, 2, 2, -0.4, CYAN, dim), lineMat));
  }

  // ---- water grid ----
  const time = { value: 0 };
  const boat = { value: new THREE.Vector2() };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: time,
      uBoat: boat,
      uCircuit: { value: 528 },
      uGreen: { value: new THREE.Color(GREEN[0], GREEN[1], GREEN[2]) },
      uCyan: { value: new THREE.Color(CYAN[0], CYAN[1], CYAN[2]) },
    },
    vertexShader: RIVER_VERT,
    fragmentShader: WATER_FRAG,
  });
  addWater(chunks, { stepMeters: 4.4, latSteps: 12, overlap: 2.5 }, waterMat);

  // ---- arches ----
  const archGeo = buildArchGeometry('low');
  const archEdges = new THREE.EdgesGeometry(archGeo, 20);
  const archLine = new THREE.LineBasicMaterial({ color: new THREE.Color(CYAN[0] * 1.2, CYAN[1] * 1.2, CYAN[2] * 1.2) });
  for (let k = 0; k < 7; k++) {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(archMatrix(k));
    g.add(new THREE.Mesh(archGeo, black));
    g.add(new THREE.LineSegments(archEdges, archLine));
    chunks[k].add(g);
  }

  // ---- props: hidden-line wireframes ----
  const pine = wirePineGeometry();
  const pineMat = makeWireMaterial(GREEN, 1.3);
  addTrees(chunks, (list) => [instanced(addBary(pine.solid), pineMat, list.map(treeMatrix))]);
  const boulderGeo = addBary(new THREE.IcosahedronGeometry(1, 0));
  const boulderMat = makeWireMaterial([0.3, 1.5, 1.2], 1.3);
  addBoulders(chunks, (list) => [instanced(boulderGeo, boulderMat, list.map(boulderMatrix))]);

  const lhGeo = addBary(clusterGeometry(soups.lighthouse, 1.3, false));
  const lhMat = makeWireMaterial(CYAN, 1.3);
  addLighthouses(chunks, (lh) => {
    const m = new THREE.Mesh(lhGeo, lhMat);
    m.position.set(lh.x, lh.y, lh.z);
    m.rotation.y = lh.rot;
    return m;
  });
  const sbGeo = addBary(clusterGeometry(soups.sailboat, 1.1, false));
  const sailboats = addSailboats(chunks, () => new THREE.Mesh(sbGeo, pineMat), 0.6);

  // ---- boat ----
  const boatRig = createBoat1983(assets, lineMat, black);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };

  return finishWorld({
    index,
    scene,
    chunks,
    boat: boatRig,
    glow: [0.2, 1.2, 0.6],
    timeUniforms: [time],
    followCamera: [],
    sailboats,
    onUpdate(ctx) {
      riverFrame(boatDistance(ctx.frame), f);
      boat.value.set(f.s, 0);
    },
  });
}
