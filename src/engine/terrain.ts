// ===== SECTION: shared canyon shape =====
import { radiusAtTheta, thetaAtS, polar } from './river';
import { clamp, fbm2, lerp, smoothstep, valueNoise2 } from './rng';
import { PORTAL_S } from '../timeline';

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

// ===== SECTION: arch constants =====
export const ARCH = {
  halfWidth: 11, // 22 m clear width
  clearHeight: 20, // 20 m clear height at the crown
  spring: 11.5, // height where the curved top starts
  pillar: 5.5, // pillar thickness
  depth: 7, // stone depth beyond the portal plane
  top: 26.5, // top of the lintel
  wing: 9, // wing wall length beyond the pillar
  wingTop: 11, // wing wall height at its outer end
  base: -2.5, // how far the stone reaches below the water
};

/** Travel angles of the seven arch planes (rad, increasing with s). */
export const ARCH_THETA: number[] = PORTAL_S.map((s) => thetaAtS(s));
/** Centre-line radius at each arch. */
export const ARCH_RADIUS: number[] = ARCH_THETA.map((th) => radiusAtTheta(th));

// ===== SECTION: sun =====
/** World direction towards the sun: azimuth 184.8 deg (towards -X), elevation raised to 10 deg. */
export const SUN_AZIMUTH = 184.8 * DEG;
export const SUN_ELEVATION = 10 * DEG;
export const SUN_DIR: [number, number, number] = [
  Math.cos(SUN_ELEVATION) * Math.cos(SUN_AZIMUTH),
  Math.sin(SUN_ELEVATION),
  Math.cos(SUN_ELEVATION) * Math.sin(SUN_AZIMUTH),
];

// ===== SECTION: river width =====
export const RIVER_HALF_WIDTH = 18;
export function riverHalfWidth(theta: number): number {
  return RIVER_HALF_WIDTH + 1.2 * Math.sin(3 * theta + 0.7) + 0.8 * Math.sin(7 * theta + 2.1);
}

// ===== SECTION: outer wall profile =====
/** 1 = tall canyon wall on the outer bank, 0 = low open bank. */
export function outerWallFactor(theta: number): number {
  let th = theta % TAU;
  if (th < 0) th += TAU;
  if (th <= Math.PI) return 1 - smoothstep(88 * DEG, 106 * DEG, th);
  return smoothstep(262 * DEG, 280 * DEG, th);
}
export function outerWallHeight(theta: number): number {
  return 52 + 9 * valueNoise2(theta * 2.3 + 5.1, 0.37, 91);
}

function tiered(t: number): number {
  // three steep risers separated by ledges
  const a = smoothstep(0.0, 0.26, t) * 0.4;
  const b = smoothstep(0.4, 0.66, t) * 0.34;
  const c = smoothstep(0.8, 1.0, t) * 0.26;
  return a + b + c;
}

/** Signed along-river distance (m) to the nearest arch plane. */
export function archDistance(theta: number): { index: number; ds: number } {
  let th = theta % TAU;
  if (th < 0) th += TAU;
  let best = 0;
  let bestAbs = 1e9;
  for (let k = 0; k < 7; k++) {
    let d = th - ARCH_THETA[k];
    if (d > Math.PI) d -= TAU;
    if (d < -Math.PI) d += TAU;
    if (Math.abs(d) < bestAbs) {
      bestAbs = Math.abs(d);
      best = k;
    }
  }
  return { index: best, ds: bestAbs * radiusAtTheta(th) };
}

// ===== SECTION: terrain height =====
/**
 * Height (m) of the canyon at travel angle theta and radius rho.
 * d = rho - r(theta) is the signed lateral offset (+ outer bank / port, - island / starboard).
 */
export function terrainHeight(theta: number, rho: number): number {
  const r = radiusAtTheta(theta);
  const d = rho - r;
  const w = riverHalfWidth(theta);
  const ad = Math.abs(d);
  const x = rho * Math.cos(theta);
  const z = rho * Math.sin(theta);
  const n1 = fbm2(x * 0.021 + 3.1, z * 0.021 - 1.7, 4, 11); // large undulation
  const n2 = fbm2(x * 0.09 - 7.3, z * 0.09 + 2.9, 3, 23); // medium bumps

  // rocky headland that reaches the arch pillar on both banks
  const { ds } = archDistance(theta);
  let head = 0;
  if (ds < 15) {
    const along = Math.cos((Math.PI * ds) / 30);
    const lateral = smoothstep(w - 8.5, w - 4, ad) * (1 - smoothstep(w + 10, w + 24, ad));
    head = 5.6 * along * along * lateral * (1 + 0.25 * n2);
  }

  if (ad < w) {
    const u = ad / w;
    const bed = -3.2 * (1 - u * u) - 0.15 + 0.25 * n2 * (1 - u);
    return bed + head;
  }
  const e = ad - w;
  if (d > 0) {
    // ---- outer bank ----
    const beach = e < 7 ? 1.6 * (1 - (1 - e / 7) * (1 - e / 7)) : 1.6;
    const terrace = smoothstep(7, 16, e) * 1.6;
    const base = beach + terrace;
    const low = base + 2.6 * smoothstep(16, 60, e) + 1.3 * n1 * smoothstep(10, 40, e) + 0.5 * n2 * smoothstep(8, 20, e) + 9 * smoothstep(90, 280, e);
    const W = outerWallFactor(theta);
    if (W <= 0.001) return low + head;
    const Hw = outerWallHeight(theta);
    const t = clamp((e - 15) / 31, 0, 1);
    const tt = clamp(t + 0.07 * n2 * (1 - Math.abs(2 * t - 1)), 0, 1);
    const cliff = base + (Hw - base) * tiered(tt);
    const top = Hw + 2.6 * n1 + 0.9 * n2 + 10 * smoothstep(120, 280, e);
    const high = t < 1 ? cliff + 0.7 * n2 : top;
    return lerp(low, high, W) + head;
  }
  // ---- island ----
  const beach = e < 8 ? 1.5 * (1 - (1 - e / 8) * (1 - e / 8)) : 1.5;
  const terrace = smoothstep(8, 30, e) * 3.0;
  let h = beach + terrace + 1.1 * n1 * smoothstep(10, 30, e) + 0.45 * n2 * smoothstep(8, 20, e);
  if (rho < 38) {
    const u = rho / 38;
    const bump = 0.5 * (1 + Math.cos(Math.PI * u));
    h += 25 * bump * bump * (1 + 0.18 * n2) + 1.2 * n2 * bump;
  }
  return h + head;
}

/** Normal of the terrain from finite differences of the height function. */
export function terrainNormal(theta: number, rho: number, out: [number, number, number]): void {
  const dth = 0.0012;
  const dr = 0.35;
  const [x0, z0] = polar(theta, rho);
  const [x1, z1] = polar(theta + dth, rho);
  const [x2, z2] = polar(theta, rho + dr);
  const h0 = terrainHeight(theta, rho);
  const h1 = terrainHeight(theta + dth, rho);
  const h2 = terrainHeight(theta, rho + dr);
  // tangent vectors along theta and rho
  const ax = x1 - x0;
  const ay = h1 - h0;
  const az = z1 - z0;
  const bx = x2 - x0;
  const by = h2 - h0;
  const bz = z2 - z0;
  // n = b x a (points up for a counter-clockwise theta sweep)
  let nx = by * az - bz * ay;
  let ny = bz * ax - bx * az;
  let nz = bx * ay - by * ax;
  if (ny < 0) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const l = Math.hypot(nx, ny, nz) || 1;
  out[0] = nx / l;
  out[1] = ny / l;
  out[2] = nz / l;
}

/** Static sun visibility (0 = in the canyon's shadow, 1 = sunlit) by marching the height field. */
export function sunVisibility(x: number, y: number, z: number): number {
  let vis = 1;
  let t = 2.5;
  for (let i = 0; i < 14; i++) {
    const qx = x + SUN_DIR[0] * t;
    const qy = y + SUN_DIR[1] * t;
    const qz = z + SUN_DIR[2] * t;
    const rho = Math.hypot(qx, qz);
    if (rho > 320) break;
    const h = terrainHeight(Math.atan2(qz, qx), rho);
    const clear = (qy - h) / (0.05 * t + 0.6);
    if (clear < vis) vis = clear;
    if (vis <= 0) return 0;
    t *= 1.42;
  }
  return clamp(vis, 0, 1);
}
