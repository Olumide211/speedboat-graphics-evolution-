// ===== SECTION: deterministic placement of every prop (shared by all eras) =====
import { ARCH_THETA, archDistance, riverHalfWidth, terrainHeight, terrainNormal } from './terrain';
import { radiusAtTheta } from './river';
import { fbm2, mulberry32 } from './rng';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

export function sectorOfTheta(theta: number): number {
  let th = theta % TAU;
  if (th < 0) th += TAU;
  // sector k spans ARCH_THETA[k] .. ARCH_THETA[k + 1]; sector 6 spans ARCH_THETA[6] .. 2*pi
  let k = 6;
  for (let i = 0; i < 7; i++) if (th >= ARCH_THETA[i]) k = i;
  return k;
}

function sectorRange(k: number): [number, number] {
  return [ARCH_THETA[k], k === 6 ? TAU : ARCH_THETA[k + 1]];
}

export type TreeInst = { x: number; y: number; z: number; scale: number; rot: number; tilt: number; sector: number; lod: number; lateral: number };
export type BoulderInst = { x: number; y: number; z: number; sx: number; sy: number; sz: number; rx: number; ry: number; rz: number; sector: number };
export type LighthouseInst = { x: number; y: number; z: number; rot: number; sector: number; theta: number };
export type SailboatInst = { x: number; z: number; rot: number; sector: number; phase: number };

function buildTrees(): TreeInst[] {
  const trees: TreeInst[] = [];
  const nrm: [number, number, number] = [0, 1, 0];
  for (let k = 0; k < 7; k++) {
    const rnd = mulberry32(7000 + k * 131);
    const [th0, th1] = sectorRange(k);
    const target = k === 6 ? 110 : 46;
    let placed = 0;
    let guard = 0;
    while (placed < target && guard++ < 6000) {
      const th = th0 + rnd() * (th1 - th0);
      const island = rnd() < 0.38;
      const r = radiusAtTheta(th);
      const w = riverHalfWidth(th);
      const e = island ? 8 + Math.pow(rnd(), 1.8) * (r - w - 12) : 12 + Math.pow(rnd(), 1.9) * 150;
      const rho = island ? r - w - e : r + w + e;
      if (rho < 6) continue;
      const { ds } = archDistance(th);
      if (ds < 19) continue;
      const x = rho * Math.cos(th);
      const z = rho * Math.sin(th);
      if (fbm2(x * 0.03 + 11.3, z * 0.03 - 4.1, 3, 55) < -0.08) continue; // clusters
      terrainNormal(th, rho, nrm);
      if (nrm[1] < 0.8) continue;
      const h = terrainHeight(th, rho);
      if (h < 1.2) continue;
      trees.push({
        x,
        y: h - 0.25,
        z,
        scale: 0.42 + rnd() * 0.36,
        rot: rnd() * TAU,
        tilt: (rnd() - 0.5) * 0.08,
        sector: k,
        lod: 1,
        lateral: Math.abs(rho - r),
      });
      placed++;
    }
  }
  // full-detail model for the trees closest to the hero lane
  const near = trees.filter((t) => t.lateral < 56).sort((a, b) => a.lateral - b.lateral);
  for (let i = 0; i < Math.min(34, near.length); i++) near[i].lod = 0;
  return trees;
}

function buildBoulders(): BoulderInst[] {
  const out: BoulderInst[] = [];
  const rnd = mulberry32(9107);
  let guard = 0;
  while (out.length < 240 && guard++ < 20000) {
    const th = rnd() * TAU;
    const r = radiusAtTheta(th);
    const w = riverHalfWidth(th);
    const side = rnd() < 0.5 ? 1 : -1;
    const e = -3.5 + Math.pow(rnd(), 1.6) * 17;
    const rho = r + side * (w + e);
    const { ds } = archDistance(th);
    if (ds < 12 && Math.abs(rho - r) < w - 2) continue; // keep the arch openings clear
    const h = terrainHeight(th, rho);
    if (h < -1.4) continue;
    const big = rnd() < 0.12;
    const s = big ? 1.6 + rnd() * 2.2 : 0.45 + rnd() * 1.1;
    out.push({
      x: rho * Math.cos(th),
      y: h - s * 0.28,
      z: rho * Math.sin(th),
      sx: s * (0.8 + rnd() * 0.6),
      sy: s * (0.55 + rnd() * 0.45),
      sz: s * (0.8 + rnd() * 0.6),
      rx: (rnd() - 0.5) * 0.7,
      ry: rnd() * TAU,
      rz: (rnd() - 0.5) * 0.7,
      sector: sectorOfTheta(th),
    });
  }
  return out;
}

const LIGHTHOUSE_SPOTS: [number, number, number][] = [
  // theta (deg), side (+1 outer / -1 island), distance from the shore (m)
  [300, 1, 27],
  [206, -1, 21],
];
// every earlier era gets a lighthouse on the rocky headland in front of its exit arch,
// so it stays in view for the whole two-second segment
for (let k = 0; k < 6; k++) LIGHTHOUSE_SPOTS.push([(ARCH_THETA[k + 1] * 180) / Math.PI - 7, 1, 22]);

function buildLighthouses(): LighthouseInst[] {
  return LIGHTHOUSE_SPOTS.map(([deg, side, e]) => {
    const th = deg * DEG;
    const r = radiusAtTheta(th);
    const w = riverHalfWidth(th);
    const rho = r + side * (w + e);
    return {
      x: rho * Math.cos(th),
      y: terrainHeight(th, rho) - 0.5,
      z: rho * Math.sin(th),
      rot: th + 0.6,
      sector: sectorOfTheta(th),
      theta: th,
    };
  });
}

const SAILBOAT_SPOTS: [number, number][] = [
  // theta (deg), lateral offset (m, + outer bank)
  [247, -13.5],
  [290, 12.6],
  [338, 12.4],
];
// one sailboat per earlier era, well off the hero lane, a little before the exit arch
for (let k = 0; k < 6; k++) SAILBOAT_SPOTS.push([(ARCH_THETA[k + 1] * 180) / Math.PI - 9, k % 2 === 0 ? 12.2 : -12.2]);

function buildSailboats(): SailboatInst[] {
  const rnd = mulberry32(4411);
  return SAILBOAT_SPOTS.map(([deg, d]) => {
    const th = deg * DEG;
    const r = radiusAtTheta(th);
    const rho = r + d;
    const x = rho * Math.cos(th);
    const z = rho * Math.sin(th);
    const heading = Math.atan2(-Math.sin(th), Math.cos(th)) + (rnd() - 0.5) * 0.5;
    return { x, z, rot: heading, sector: sectorOfTheta(th), phase: rnd() * TAU };
  });
}

export const TREES: TreeInst[] = buildTrees();
export const BOULDERS: BoulderInst[] = buildBoulders();
export const LIGHTHOUSES: LighthouseInst[] = buildLighthouses();
export const SAILBOATS: SailboatInst[] = buildSailboats();
export const SAILBOAT_WATERLINE = 1.85;
