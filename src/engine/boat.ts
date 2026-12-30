// ===== SECTION: speedboat rigs for every era =====
import * as THREE from 'three';
import type { Assets } from './assets';
import { boatAttitude, boatDistance, propellerAngle } from '../timeline';
import { riverFrame } from './river';
import { clusterSoup, clusteredEdges, clusteredGeometry, soupFromObject, voxelizeSoup, type TriSoup } from './geom';
import { makeDecalTexture } from './textures';

export type BoatRig = { root: THREE.Group; update: (frame: number) => void };

/** Waterline of the supplied GLB (Body.userData.waterline). */
export const WATERLINE = 0.598;
/** Planing lift: the wrapper sits at -0.528 instead of -0.598. */
export const PLANING_LIFT = 0.07;

// ===== SECTION: rig =====
function makeRig(inner: THREE.Object3D, propeller: THREE.Object3D | null): BoatRig {
  const root = new THREE.Group();
  const attitude = new THREE.Group();
  const wrapper = new THREE.Group();
  wrapper.position.y = -WATERLINE + PLANING_LIFT;
  wrapper.add(inner);
  attitude.add(wrapper);
  root.add(attitude);
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  return {
    root,
    update(frame: number) {
      riverFrame(boatDistance(frame), f);
      root.position.set(f.x, 0, f.z);
      root.rotation.y = Math.atan2(f.tx, f.tz);
      const a = boatAttitude(frame);
      attitude.position.y = a.heave;
      attitude.rotation.x = a.pitch;
      attitude.rotation.z = a.roll;
      if (propeller) propeller.rotation.z = propellerAngle(frame);
    },
  };
}

// ===== SECTION: BREEZEOG stern nameplates =====
/** Two copies of the nameplate on the transom, one each side of the outboard, both reading left to right. */
export function makeDecals(material: THREE.Material, zOffset = 0): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.PlaneGeometry(0.74, 0.37);
  const right = new THREE.Vector3(-1, 0, 0);
  const up = new THREE.Vector3(0, 1, -0.12).normalize();
  const normal = new THREE.Vector3(0, -0.12, -1).normalize();
  const basis = new THREE.Matrix4().makeBasis(right, up, normal);
  for (const x of [-0.68, 0.68]) {
    const d = new THREE.Mesh(geo, material);
    d.quaternion.setFromRotationMatrix(basis);
    d.position.set(x, 1.064, -3.3824 - zOffset);
    d.renderOrder = 2;
    g.add(d);
  }
  return g;
}

function modernDecalMaterial(tex: THREE.Texture): THREE.MeshPhysicalMaterial {
  return new THREE.MeshPhysicalMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    roughness: 0.2,
    metalness: 0,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    emissive: new THREE.Color(1, 1, 1),
    emissiveMap: tex,
    emissiveIntensity: 0.1,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
    side: THREE.FrontSide,
  });
}

// ===== SECTION: material colours for the simplified boats =====
const FALLBACK: Record<string, [number, number, number]> = {
  Teak: [0.4, 0.25, 0.12],
  Screens: [0.01, 0.02, 0.04],
  Leather_Dark: [0.035, 0.025, 0.02],
  Glass_Tint: [0.05, 0.1, 0.14],
  Glass_Dark: [0.02, 0.04, 0.07],
  Windscreen: [0.05, 0.1, 0.14],
  Sailcloth: [0.9, 0.88, 0.82],
  Deck: [0.75, 0.72, 0.66],
  Pine_Needles: [0.1, 0.26, 0.12],
  Pine_Bark: [0.26, 0.15, 0.09],
  Pine_Bark_Upper: [0.36, 0.2, 0.11],
  Spruce_Cone: [0.3, 0.18, 0.09],
  Lens: [0.95, 0.9, 0.6],
  Lamp: [1.0, 0.92, 0.6],
  Glass: [0.5, 0.7, 0.8],
  Brass: [0.8, 0.6, 0.25],
};

export function soupColor(material: THREE.Material): [number, number, number] {
  const m = material as THREE.MeshStandardMaterial;
  const fb = FALLBACK[m.name];
  if (fb) return fb;
  if (m.color) return [m.color.r, m.color.g, m.color.b];
  return [0.5, 0.5, 0.5];
}

const soupCache = new Map<string, TriSoup>();
function boatSoup(assets: Assets): TriSoup {
  let s = soupCache.get('boat');
  if (!s) {
    s = soupFromObject(assets.boat.scene, (m) => soupColor(m));
    soupCache.set('boat', s);
  }
  return s;
}

// ===== SECTION: 2014 / 2026: the supplied model =====
export function createModernBoat(assets: Assets, shadows: boolean): BoatRig {
  const scene = assets.boat.scene.clone(true);
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = shadows;
      mesh.receiveShadow = shadows;
    }
  });
  const prop = scene.getObjectByName('Propeller') ?? null;
  const inner = new THREE.Group();
  inner.add(scene);
  inner.add(makeDecals(modernDecalMaterial(makeDecalTexture(assets, 'full'))));
  return makeRig(inner, prop);
}

// ===== SECTION: 2004: smoother boat, simple specular =====
export function createBoat2004(assets: Assets): BoatRig {
  const cl = clusterSoup(boatSoup(assets), 0.055);
  const mesh = new THREE.Mesh(
    clusteredGeometry(cl, true),
    new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: new THREE.Color(0.55, 0.55, 0.55) }),
  );
  const decal = new THREE.MeshPhongMaterial({
    map: makeDecalTexture(assets, 'print2004'),
    transparent: true,
    alphaTest: 0.5,
    shininess: 60,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const inner = new THREE.Group();
  inner.add(mesh);
  inner.add(makeDecals(decal, 0.06));
  return makeRig(inner, null);
}

// ===== SECTION: 1997: low-poly, faceted =====
export function createBoat1997(assets: Assets, material: THREE.Material): BoatRig {
  const cl = clusterSoup(boatSoup(assets), 0.2);
  const mesh = new THREE.Mesh(clusteredGeometry(cl, false), material);
  const decal = new THREE.MeshBasicMaterial({
    map: makeDecalTexture(assets, 'lowres'),
    transparent: true,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const inner = new THREE.Group();
  inner.add(mesh);
  inner.add(makeDecals(decal, 0.1));
  return makeRig(inner, null);
}

/**
 * The blocky boats get an extra voxel layer behind the sloping upper transom, which would swallow
 * the nameplates. This removes that layer in the two nameplate areas so the plates sit on the surface.
 */
const carveNameplates = (x: number, y: number, z: number): boolean =>
  Math.abs(x) > 0.24 && Math.abs(x) < 1.14 && y > 0.8 && y < 1.36 && z < -3.378;

// ===== SECTION: 1990: chunky pixel-art boat =====
export function createBoat1990(assets: Assets): BoatRig {
  const geo = voxelizeSoup(boatSoup(assets), 0.25, -3.378, carveNameplates);
  shadeByFace(geo, [1.0, 0.84, 0.68]);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  const decal = new THREE.MeshBasicMaterial({
    map: makeDecalTexture(assets, 'pixel'),
    transparent: true,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const inner = new THREE.Group();
  inner.add(mesh);
  inner.add(makeDecals(decal, 0.014));
  return makeRig(inner, null);
}

/** Multiplies the per-face colour by a simple three-tone factor (top / sun side / shadow side). */
export function shadeByFace(geo: THREE.BufferGeometry, tones: [number, number, number]): THREE.BufferGeometry {
  const n = geo.getAttribute('normal');
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) {
    const t = n.getY(i) > 0.5 ? tones[0] : n.getX(i) + n.getZ(i) * 0.5 > 0 ? tones[1] : tones[2];
    c.setXYZ(i, c.getX(i) * t, c.getY(i) * t, c.getZ(i) * t);
  }
  c.needsUpdate = true;
  return geo;
}

// ===== SECTION: 1983: neon wireframe with hidden-line occlusion =====
export function createBoat1983(assets: Assets, _lineMaterial: THREE.Material, occluderMaterial: THREE.Material): BoatRig {
  const cl = clusterSoup(boatSoup(assets), 0.42);
  const edges = clusteredEdges(cl, 0.02);
  {
    const p = edges.getAttribute('position');
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const t = Math.min(1, Math.max(0, p.getY(i) / 2.3));
      col[i * 3] = 0.28 + (0.22 - 0.28) * t;
      col[i * 3 + 1] = 1.9 + (1.45 - 1.9) * t;
      col[i * 3 + 2] = 0.8 + (1.9 - 0.8) * t;
    }
    edges.setAttribute('color', new THREE.BufferAttribute(col, 3));
  }
  const lines = new THREE.LineSegments(edges, new THREE.LineBasicMaterial({ vertexColors: true }));
  const occluder = new THREE.Mesh(clusteredGeometry(cl, false), occluderMaterial);
  const decal = new THREE.MeshBasicMaterial({
    map: makeDecalTexture(assets, 'vector'),
    transparent: true,
    alphaTest: 0.5,
    color: new THREE.Color(1.5, 1.5, 1.5),
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const inner = new THREE.Group();
  inner.add(occluder);
  inner.add(lines);
  inner.add(makeDecals(decal, 0.03));
  return makeRig(inner, null);
}

// ===== SECTION: 1976: white blocks with black outlines =====
export function createBoat1976(assets: Assets): BoatRig {
  const geo = voxelizeSoup(boatSoup(assets), 0.3, -3.378, carveNameplates);
  const c = geo.getAttribute('color');
  for (let i = 0; i < c.count; i++) c.setXYZ(i, 1, 1, 1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true }));
  const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geo, 1), new THREE.LineBasicMaterial({ color: 0x000000 }));
  const decal = new THREE.MeshBasicMaterial({
    map: makeDecalTexture(assets, 'bw'),
    transparent: true,
    alphaTest: 0.5,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const inner = new THREE.Group();
  inner.add(mesh);
  inner.add(edges);
  inner.add(makeDecals(decal, 0.014));
  return makeRig(inner, null);
}
