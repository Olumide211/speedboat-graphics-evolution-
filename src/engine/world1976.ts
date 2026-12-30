// ===== SECTION: 1976 — minimalist black-and-white arcade =====
import * as THREE from 'three';
import type { Assets } from './assets';
import { HASH_GLSL, type EraWorld } from './era';
import {
  RIVER_VERT,
  addArches,
  addBoulders,
  addLighthouses,
  addSailboats,
  addTerrain,
  addTrees,
  addWater,
  blockyPineGeometry,
  boulderMatrix,
  faceColors,
  finishWorld,
  getSoups,
  instanced,
  newScene,
  paint,
  treeMatrix,
  voxelGeometry,
} from './eraKit';
import { archMatrix, buildArchGeometry } from './geom';
import { createBoat1976 } from './boat';
import { boatDistance } from '../timeline';
import { riverFrame } from './river';

const WHITE: [number, number, number] = [1, 1, 1];
const BLACK: [number, number, number] = [0, 0, 0];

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
  // dashed white current lines in three lanes per side
  float lane = abs(p.y);
  float laneIdx = floor(lane / 6.0);
  float lanePos = lane - laneIdx * 6.0;
  float inLane = step(1.2, lanePos) * step(lanePos, 2.2);
  float ph = fract((p.x - uTime * 5.0) / 8.0 + laneIdx * 0.37);
  float dash = step(ph, 0.42) * inLane * step(1.0, vShore);
  // blocky V-shaped wake and stern wash
  vec2 cell = floor(vec2(b, l) / 0.8);
  float cb = (cell.x + 0.5) * 0.8;
  float cl = (cell.y + 0.5) * 0.8;
  float W = 1.3 + cb * 0.33;
  float arm = step(abs(abs(cl) - W), 0.5) * step(1.6, cb) * step(cb, 36.0);
  float wash = step(abs(cl), 1.25 + cb * 0.02) * step(3.2, cb) * step(cb, 17.0) * step(0.42, hash12(cell));
  float on = max(dash, max(arm, wash));
  gl_FragColor = vec4(vec3(on), 1.0);
}`;

export function createWorld1976(assets: Assets, index: number): EraWorld {
  const { scene, chunks } = newScene();
  const soups = getSoups(assets);

  // ---- terrain: black tops, pure-white stepped faces ----
  const terrainMat = new THREE.MeshBasicMaterial({ vertexColors: true });
  addTerrain(chunks, { stepMeters: 3.4, detail: 0.5, quantize: 2.5, sunBake: false }, terrainMat, (geo) =>
    faceColors(geo, (nx, ny, nz, cx, cy) => (cy > -0.3 && Math.abs(ny) < 0.55 ? WHITE : BLACK)),
  );

  // ---- water ----
  const time = { value: 0 };
  const boat = { value: new THREE.Vector2() };
  const waterMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uBoat: boat, uCircuit: { value: 528 } },
    vertexShader: RIVER_VERT,
    fragmentShader: WATER_FRAG,
  });
  addWater(chunks, { stepMeters: 3.4, latSteps: 12, overlap: 2.5 }, waterMat);

  // ---- arches: white blocks with black outlines ----
  const archGeo = faceColors(buildArchGeometry('blocky'), (nx, ny, nz, cx, cy, cz) => (nz > 0.5 ? WHITE : Math.abs(nz) < 0.5 && cz < 3.5 ? WHITE : BLACK));
  const archEdges = new THREE.EdgesGeometry(archGeo, 1);
  const lineMat = new THREE.LineBasicMaterial({ color: 0x000000 });
  for (let k = 0; k < 7; k++) {
    const g = new THREE.Group();
    g.matrixAutoUpdate = false;
    g.matrix.copy(archMatrix(k));
    g.add(new THREE.Mesh(archGeo, terrainMat));
    g.add(new THREE.LineSegments(archEdges, lineMat));
    chunks[k].add(g);
  }
  void addArches;

  // ---- props ----
  const pineGeo = blockyPineGeometry(WHITE, [WHITE]);
  addTrees(chunks, (list) => [instanced(pineGeo, terrainMat, list.map(treeMatrix))]);
  const boxGeo = paint(new THREE.BoxGeometry(1.6, 1.3, 1.6).toNonIndexed(), WHITE);
  addBoulders(chunks, (list) => [instanced(boxGeo, terrainMat, list.map(boulderMatrix))]);

  const lhGeo = voxelGeometry(soups.lighthouse, 0.55);
  paint(lhGeo, WHITE);
  const lhEdges = new THREE.EdgesGeometry(lhGeo, 1);
  addLighthouses(chunks, (lh) => {
    const g = new THREE.Group();
    g.position.set(lh.x, lh.y, lh.z);
    g.rotation.y = lh.rot;
    g.add(new THREE.Mesh(lhGeo, terrainMat));
    g.add(new THREE.LineSegments(lhEdges, lineMat));
    return g;
  });
  const sbGeo = voxelGeometry(soups.sailboat, 0.5);
  paint(sbGeo, WHITE);
  const sbEdges = new THREE.EdgesGeometry(sbGeo, 1);
  const sailboats = addSailboats(chunks, () => {
    const g = new THREE.Group();
    g.add(new THREE.Mesh(sbGeo, terrainMat));
    g.add(new THREE.LineSegments(sbEdges, lineMat));
    return g;
  }, 0.7);

  // ---- boat ----
  const boatRig = createBoat1976(assets);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };

  return finishWorld({
    index,
    scene,
    chunks,
    boat: boatRig,
    glow: [0.1, 0.1, 0.1],
    timeUniforms: [time],
    followCamera: [],
    sailboats,
    onUpdate(ctx) {
      riverFrame(boatDistance(ctx.frame), f);
      boat.value.set(f.s, 0);
    },
  });
}
