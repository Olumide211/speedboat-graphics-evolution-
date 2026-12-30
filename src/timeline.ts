// ===== SECTION: film constants =====
import { CIRCUIT_LENGTH, riverFrame } from './engine/river';

export const FPS = 30;
export const WIDTH = 1920;
export const HEIGHT = 1080;
export const DURATION_FRAMES = 720; // 24.0 s
export const DURATION_SECONDS = DURATION_FRAMES / FPS;
export const BOAT_SPEED = 22; // m/s
export const M_PER_FRAME = BOAT_SPEED / FPS;
export const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

// ===== SECTION: eras and portals =====
export const ERA_IDS = ['1976', '1983', '1990', '1997', '2004', '2014', '2026'] as const;
export type EraId = (typeof ERA_IDS)[number];
export const ERA_YEARS = [1976, 1983, 1990, 1997, 2004, 2014, 2026] as const;
export const MODERN_ERA = 6;

/** Frame at which the boat's centre crosses the arch plane leading INTO era k. */
export const PORTAL_FRAMES = [60, 120, 180, 240, 300, 360, 420] as const;
/** Arc length (m) of the arch plane leading into era k. */
export const PORTAL_S = [0, 44, 88, 132, 176, 220, 264] as const;
/** True for the 1990 -> 1997 portal, whose opening is the floating lifebuoy ring. */
export const PORTAL_IS_LIFEBUOY = [false, false, false, true, false, false, false] as const;

export const WIPE_LEAD = 6; // wipe starts at F - 6
export const WIPE_TAIL = 6; // wipe ends at F + 6
export const HUD_COUNT_LEAD = 12; // HUD year starts counting at F - 12
export const PORTAL_FRAME_LEAD = 15; // from F - 15 the opening is framed prominently

// ===== SECTION: section boundaries (frames) =====
export const HERO_START = 420;
export const HERO_SETTLE_START = 465;
export const HERO_SETTLE_END = 520;
export const HERO_END = 539;
export const AERIAL_START = 540;
export const AERIAL_HOLD_START = 570;
export const AERIAL_HOLD_END = 629;
export const DIVE_START = 630;
export const DIVE_END = 675;
export const LABELS_IN_START = 552;
export const LABELS_IN_END = 570;
export const LABELS_OUT_START = 630;
export const LABELS_OUT_END = 645;
export const HUD_OUT_START = 540;
export const HUD_OUT_END = 549;
export const HUD_IN_START = 660;
export const HUD_IN_END = 672;
export const CREDIT_IN_START = 666;
export const CREDIT_IN_END = 675;
export const CREDIT_OUT_START = 716;
export const CREDIT_OUT_END = 719;
export const CREDIT_MAX_OPACITY = 0.85;
/** Only credit text allowed on screen. */
export const CREDIT_TEXT = 'Breeze \u00d7 MiniMax M4';

// ===== SECTION: small helpers =====
export function clamp(x: number, a: number, b: number): number {
  return x < a ? a : x > b ? b : x;
}
export function smoothstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
export function smootherstep(a: number, b: number, x: number): number {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}
export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
export function wrapFrame(frame: number): number {
  const f = frame % DURATION_FRAMES;
  return f < 0 ? f + DURATION_FRAMES : f;
}

// ===== SECTION: boat motion =====
/** Distance (m) travelled along the closed circuit. Pure modulo function of the frame. */
export function boatDistance(frame: number): number {
  const s = (frame - PORTAL_FRAMES[0]) * M_PER_FRAME;
  const m = s % CIRCUIT_LENGTH;
  return m < 0 ? m + CIRCUIT_LENGTH : m;
}

/** Index (into ERA_IDS) of the era the boat is in at this frame. */
export function eraIndexAtFrame(frame: number): number {
  const f = wrapFrame(frame);
  let idx = MODERN_ERA;
  for (let k = 0; k < PORTAL_FRAMES.length; k++) if (f >= PORTAL_FRAMES[k]) idx = k;
  return idx;
}

/** Era index whose arch is the next one ahead of the boat (the era visible through the portal). */
export function nextEraIndexAtFrame(frame: number): number {
  const f = wrapFrame(frame);
  for (let k = 0; k < PORTAL_FRAMES.length; k++) if (f < PORTAL_FRAMES[k]) return k;
  return 0; // after portal 7 (frame 420) the next arch leads back to 1976
}

export type BoatAttitude = { heave: number; pitch: number; roll: number };
/** Deterministic planing attitude. All terms are integer multiples of 1/24 Hz, so frame 720 == frame 0. */
export function boatAttitude(frame: number): BoatAttitude {
  const w = TAU / DURATION_SECONDS;
  const t = wrapFrame(frame) / FPS;
  const heave = clamp(0.03 * Math.sin(w * 7 * t + 0.4) + 0.01 * Math.sin(w * 17 * t + 1.3), -0.04, 0.04);
  const pitchDeg = 2.55 + 0.35 * Math.sin(w * 5 * t + 0.9) + 0.12 * Math.sin(w * 13 * t + 0.2); // bow up 2..3 deg
  const rollDeg = 1.2 + 0.45 * Math.sin(w * 6 * t + 2.0) + 0.15 * Math.sin(w * 19 * t); // banked into the right-hand turn
  return { heave, pitch: -pitchDeg * DEG, roll: rollDeg * DEG };
}

/** Propeller spin angle (rad) about its local Z axis: 2 rev/s, exactly 48 turns per loop. */
export function propellerAngle(frame: number): number {
  return (wrapFrame(frame) / FPS) * TAU * 2;
}

// ===== SECTION: portal wipe curves =====
export type WipeState = {
  portal: number; // index of the portal (0..6)
  from: number; // era index before the portal
  to: number; // era index after the portal
  frame: number; // portal frame F
  t: number; // 0 at F - 6 .. 1 at F + 6
  /** Offset (m) of the wipe outline from the arch opening, measured in the arch plane. */
  grow: number;
};
const WIPE_GROW_START = [-3.5, -3.5, -3.5, 0, -3.5, -3.5, -3.5];
const WIPE_GROW_END = 18;
const WIPE_CURVE_EXP = 2.2;

export function wipeAt(frame: number): WipeState | null {
  const f = wrapFrame(frame);
  for (let k = 0; k < PORTAL_FRAMES.length; k++) {
    const F = PORTAL_FRAMES[k];
    if (f >= F - WIPE_LEAD && f <= F + WIPE_TAIL) {
      const t = (f - (F - WIPE_LEAD)) / (WIPE_LEAD + WIPE_TAIL);
      const g0 = WIPE_GROW_START[k];
      const grow = g0 + (WIPE_GROW_END - g0) * Math.pow(t, WIPE_CURVE_EXP);
      return { portal: k, from: (k + 6) % 7, to: k, frame: F, t, grow };
    }
  }
  return null;
}

/** Frames until the next portal crossing (0 on the crossing frame). */
export function framesToNextPortal(frame: number): number {
  const f = wrapFrame(frame);
  for (let k = 0; k < PORTAL_FRAMES.length; k++) if (f < PORTAL_FRAMES[k]) return PORTAL_FRAMES[k] - f;
  return DURATION_FRAMES - f + PORTAL_FRAMES[0];
}

// ===== SECTION: HUD year, credit and label fades =====
export type HudYear = { value: number; era: number; counting: boolean; t: number };
/** Bottom-left year label. Counts from the current year to the next between F - 12 and F. */
export function hudYearAt(frame: number): HudYear {
  const f = wrapFrame(frame);
  const era = eraIndexAtFrame(f);
  for (let k = 0; k < PORTAL_FRAMES.length; k++) {
    const F = PORTAL_FRAMES[k];
    if (f < F) {
      const from = k === 0 ? ERA_YEARS[MODERN_ERA] : ERA_YEARS[k - 1];
      const to = ERA_YEARS[k];
      const start = F - HUD_COUNT_LEAD;
      if (f < start) return { value: from, era, counting: false, t: 0 };
      const t = (f - start + 1) / HUD_COUNT_LEAD; // first step at F - 12, lands exactly on F
      return { value: Math.round(from + (to - from) * t), era, counting: f < F, t };
    }
  }
  return { value: ERA_YEARS[MODERN_ERA], era, counting: false, t: 0 };
}

export function hudOpacityAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f <= HUD_OUT_START) return 1;
  if (f < HUD_OUT_END) return 1 - smoothstep(HUD_OUT_START, HUD_OUT_END, f);
  if (f <= HUD_IN_START) return 0;
  if (f < HUD_IN_END) return smoothstep(HUD_IN_START, HUD_IN_END, f);
  return 1;
}

export function creditOpacityAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f < CREDIT_IN_START) return 0;
  if (f <= CREDIT_IN_END) return CREDIT_MAX_OPACITY * smoothstep(CREDIT_IN_START - 1, CREDIT_IN_END, f);
  if (f < CREDIT_OUT_START) return CREDIT_MAX_OPACITY;
  if (f < CREDIT_OUT_END) return CREDIT_MAX_OPACITY * (1 - smoothstep(CREDIT_OUT_START, CREDIT_OUT_END, f));
  return 0;
}

export function labelOpacityAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f <= LABELS_IN_START || f >= LABELS_OUT_END) return 0;
  if (f < LABELS_IN_END) return smoothstep(LABELS_IN_START, LABELS_IN_END, f);
  if (f <= LABELS_OUT_START) return 1;
  return 1 - smoothstep(LABELS_OUT_START, LABELS_OUT_END, f);
}

/** 0 = chase view (era skies, normal fog), 1 = full aerial treatment (dark backdrop). */
export function aerialBlendAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f <= AERIAL_START) return 0;
  if (f < AERIAL_HOLD_START) return smootherstep(AERIAL_START, AERIAL_HOLD_START, f);
  if (f <= DIVE_START) return 1;
  if (f < DIVE_END) return 1 - smootherstep(DIVE_START, DIVE_END, f);
  return 0;
}

/** Weight of the six retro biomes in the composite (0 = single modern world, 1 = all seven biomes). */
export function biomeBlendAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f <= AERIAL_START) return 0;
  if (f < 551) return smoothstep(AERIAL_START, 551, f);
  if (f <= 646) return 1;
  if (f < 672) return 1 - smoothstep(646, 672, f);
  return 0;
}

/** Amount of glitching static on the first portal (2026 -> 1976). 1 = full static, 0 = clear view of 1976. */
export function glitchAmountAt(frame: number): number {
  const f = wrapFrame(frame);
  if (f < PORTAL_FRAMES[0] + WIPE_TAIL) return 1; // intro: the portal is in full static
  if (f <= 648) return 0; // behind the boat, and calm during the aerial reveal
  if (f < 672) return smoothstep(648, 672, f); // re-arms while the camera dives back
  return 1;
}

// ===== SECTION: camera splines =====
export type CameraState = { px: number; py: number; pz: number; tx: number; ty: number; tz: number; fov: number };

export const CHASE = { back: 15.5, height: 5.3, lookAhead: 16, lookHeight: 1.5, fov: 47 };
export const HERO = { back: 11.2, side: 2.0, up: 2.5, lookBack: 2.2, lookHeight: 1.0, fov: 28 };
export const AERIAL = {
  fov: 42,
  // hold keyframes (world space): a slow drift to the right while the whole circuit is in view
  p0: [-30, 175, -225] as const,
  p1: [-12, 179, -227] as const,
  t0: [6, 0, 16] as const,
  t1: [8, 0, 16] as const,
  rise: [-38, 85, -150] as const, // intermediate key on the way up (frame 556)
  riseTarget: [-6, 0, -30] as const,
  dive: [16, 88, -150] as const, // intermediate key on the way down (frame 652)
  diveTarget: [40, 1.5, -20] as const,
};
const AERIAL_KEY_FRAMES = [AERIAL_START, 556, AERIAL_HOLD_START, AERIAL_HOLD_END, 652, DIVE_END] as const;

/** Trailing chase camera, 15.5 m behind and 5.3 m above the water, looking ahead along the river. */
export function chasePose(frame: number): CameraState {
  const sb = boatDistance(frame);
  const c = riverFrame(sb - CHASE.back);
  const a = riverFrame(sb + CHASE.lookAhead);
  const ph = (sb / CIRCUIT_LENGTH) * TAU;
  const drift = 0.9 * Math.sin(ph * 2 + 0.6);
  const lift = 0.3 * Math.sin(ph * 3 + 1.1);
  return {
    px: c.x + c.nx * drift,
    py: CHASE.height + lift,
    pz: c.z + c.nz * drift,
    tx: a.x,
    ty: CHASE.lookHeight,
    tz: a.z,
    fov: CHASE.fov,
  };
}

/** Rear three-quarter hero angle on the port side: stern nameplates large and lit by the low sun. */
export function heroPose(frame: number): CameraState {
  const sb = boatDistance(frame);
  const b = riverFrame(sb);
  const u = clamp((frame - HERO_SETTLE_START) / (HERO_SETTLE_END - HERO_SETTLE_START), 0, 1);
  const back = HERO.back - 0.8 * u;
  const side = HERO.side + 0.4 * u;
  const up = HERO.up - 0.2 * u;
  return {
    px: b.x - b.tx * back + b.nx * side,
    py: up,
    pz: b.z - b.tz * back + b.nz * side,
    tx: b.x - b.tx * HERO.lookBack,
    ty: HERO.lookHeight,
    tz: b.z - b.tz * HERO.lookBack,
    fov: HERO.fov,
  };
}

function heroWeight(frame: number): number {
  if (frame <= HERO_START || frame >= HERO_END + 1) return 0;
  if (frame < HERO_SETTLE_START) return smootherstep(HERO_START, HERO_SETTLE_START, frame);
  if (frame <= HERO_SETTLE_END) return 1;
  return 1 - smootherstep(HERO_SETTLE_END, HERO_END + 1, frame);
}

function mixPose(a: CameraState, b: CameraState, w: number): CameraState {
  return {
    px: lerp(a.px, b.px, w),
    py: lerp(a.py, b.py, w),
    pz: lerp(a.pz, b.pz, w),
    tx: lerp(a.tx, b.tx, w),
    ty: lerp(a.ty, b.ty, w),
    tz: lerp(a.tz, b.tz, w),
    fov: lerp(a.fov, b.fov, w),
  };
}

type Key = { f: number; p: [number, number, number]; t: [number, number, number]; fov: number; mp: [number, number, number]; mt: [number, number, number]; mf: number };

function chaseVelocity(frame: number): { p: [number, number, number]; t: [number, number, number] } {
  const a = chasePose(frame - 0.5);
  const b = chasePose(frame + 0.5);
  return {
    p: [b.px - a.px, b.py - a.py, b.pz - a.pz],
    t: [b.tx - a.tx, b.ty - a.ty, b.tz - a.tz],
  };
}

let aerialKeys: Key[] | null = null;
function getAerialKeys(): Key[] {
  if (aerialKeys) return aerialKeys;
  const c0 = chasePose(AERIAL_START);
  const c1 = chasePose(DIVE_END + 1);
  const v0 = chaseVelocity(AERIAL_START);
  const v1 = chaseVelocity(DIVE_END + 1);
  const raw: { f: number; p: [number, number, number]; t: [number, number, number]; fov: number }[] = [
    { f: AERIAL_KEY_FRAMES[0], p: [c0.px, c0.py, c0.pz], t: [c0.tx, c0.ty, c0.tz], fov: c0.fov },
    { f: AERIAL_KEY_FRAMES[1], p: [...AERIAL.rise], t: [...AERIAL.riseTarget], fov: 44 },
    { f: AERIAL_KEY_FRAMES[2], p: [...AERIAL.p0], t: [...AERIAL.t0], fov: AERIAL.fov },
    { f: AERIAL_KEY_FRAMES[3], p: [...AERIAL.p1], t: [...AERIAL.t1], fov: AERIAL.fov },
    { f: AERIAL_KEY_FRAMES[4], p: [...AERIAL.dive], t: [...AERIAL.diveTarget], fov: 44 },
    { f: AERIAL_KEY_FRAMES[5], p: [c1.px, c1.py, c1.pz], t: [c1.tx, c1.ty, c1.tz], fov: c1.fov },
  ];
  const keys: Key[] = raw.map((k) => ({ ...k, mp: [0, 0, 0], mt: [0, 0, 0], mf: 0 }));
  const n = keys.length;
  for (let i = 0; i < n; i++) {
    if (i === 0) {
      keys[i].mp = v0.p;
      keys[i].mt = v0.t;
      keys[i].mf = 0;
    } else if (i === n - 1) {
      keys[i].mp = v1.p;
      keys[i].mt = v1.t;
      keys[i].mf = 0;
    } else if (i === 2 || i === 3) {
      // slow drift across the hold
      const h = keys[3].f - keys[2].f;
      for (let c = 0; c < 3; c++) {
        keys[i].mp[c] = (keys[3].p[c] - keys[2].p[c]) / h;
        keys[i].mt[c] = (keys[3].t[c] - keys[2].t[c]) / h;
      }
      keys[i].mf = 0;
    } else {
      const h = keys[i + 1].f - keys[i - 1].f;
      for (let c = 0; c < 3; c++) {
        keys[i].mp[c] = (keys[i + 1].p[c] - keys[i - 1].p[c]) / h;
        keys[i].mt[c] = (keys[i + 1].t[c] - keys[i - 1].t[c]) / h;
      }
      keys[i].mf = (keys[i + 1].fov - keys[i - 1].fov) / h;
    }
  }
  aerialKeys = keys;
  return keys;
}

function hermite(p0: number, p1: number, m0: number, m1: number, h: number, u: number): number {
  const u2 = u * u;
  const u3 = u2 * u;
  return (2 * u3 - 3 * u2 + 1) * p0 + (u3 - 2 * u2 + u) * h * m0 + (-2 * u3 + 3 * u2) * p1 + (u3 - u2) * h * m1;
}

function aerialPose(frame: number): CameraState {
  const keys = getAerialKeys();
  let i = 0;
  while (i < keys.length - 2 && frame > keys[i + 1].f) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const h = b.f - a.f;
  const u = clamp((frame - a.f) / h, 0, 1);
  const out: CameraState = { px: 0, py: 0, pz: 0, tx: 0, ty: 0, tz: 0, fov: 0 };
  const P = [0, 0, 0];
  const T = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    P[c] = hermite(a.p[c], b.p[c], a.mp[c], b.mp[c], h, u);
    T[c] = hermite(a.t[c], b.t[c], a.mt[c], b.mt[c], h, u);
  }
  out.px = P[0];
  out.py = P[1];
  out.pz = P[2];
  out.tx = T[0];
  out.ty = T[1];
  out.tz = T[2];
  out.fov = hermite(a.fov, b.fov, a.mf, b.mf, h, u);
  return out;
}

/** Camera for any frame. Periodic: cameraAt(720) === cameraAt(0). */
export function cameraAt(frame: number): CameraState {
  const f = wrapFrame(frame);
  if (f < HERO_START) return chasePose(f);
  if (f < AERIAL_START) return mixPose(chasePose(f), heroPose(f), heroWeight(f));
  if (f <= DIVE_END) return aerialPose(f);
  return chasePose(f);
}

// ===== SECTION: HUD layout =====
export const HUD_LAYOUT = { left: 54, bottom: 44, height: 58 };
export const CREDIT_LAYOUT = { right: 54, bottom: 44, size: 26 };
