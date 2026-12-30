// ===== SECTION: closed river circuit (pure math, no three.js) =====
// The circuit is a smooth closed curve: a closed uniform Catmull-Rom spline through control
// points that lie on the polar "egg" r(theta) = R0 + A*cos(theta).  Travel direction is
// increasing theta.  The spline is resampled by arc length so that speed is constant and the
// total length is exactly CIRCUIT_LENGTH (528 m).
//
// World axes: +Y up, river surface y = 0.  A point at travel angle theta and radius rho is
// (rho*cos(theta), 0, rho*sin(theta)).  The loop is clockwise seen from above, so the outer
// bank is on the boat's LEFT (port) and the central island on its RIGHT (starboard).

export const CIRCUIT_LENGTH = 528;
export const SEGMENT_LENGTH = 44;
export const EGG_A = 9; // radial amplitude of the egg (m)

const TAU = Math.PI * 2;
const CTRL_N = 72; // control points (every 5 degrees)
const DENSE_PER_SPAN = 24;
const TABLE_N = 5280; // 0.1 m spacing

// ===== SECTION: polar helper =====
function eggLength(R0: number, A: number): number {
  const n = 20000;
  let len = 0;
  let px = R0 + A;
  let pz = 0;
  for (let i = 1; i <= n; i++) {
    const th = (i / n) * TAU;
    const r = R0 + A * Math.cos(th);
    const x = r * Math.cos(th);
    const z = r * Math.sin(th);
    len += Math.hypot(x - px, z - pz);
    px = x;
    pz = z;
  }
  return len;
}

function solveR0(): number {
  let lo = 70;
  let hi = 95;
  for (let i = 0; i < 60; i++) {
    const mid = 0.5 * (lo + hi);
    if (eggLength(mid, EGG_A) > CIRCUIT_LENGTH) hi = mid;
    else lo = mid;
  }
  return 0.5 * (lo + hi);
}

// ===== SECTION: spline tables =====
export type RiverSample = {
  s: number; // arc length (m)
  theta: number; // travel angle (rad)
  r: number; // distance from the loop centre
  x: number;
  z: number;
  tx: number; // unit tangent (travel direction)
  tz: number;
  nx: number; // unit outward normal (port / outer bank)
  nz: number;
};

const R0 = solveR0();

function buildTable(): RiverSample[] {
  const ctrl: [number, number][] = [];
  for (let i = 0; i < CTRL_N; i++) {
    const th = (i / CTRL_N) * TAU;
    const r = R0 + EGG_A * Math.cos(th);
    ctrl.push([r * Math.cos(th), r * Math.sin(th)]);
  }
  const cr = (i: number, u: number): [number, number] => {
    const p0 = ctrl[(i - 1 + CTRL_N) % CTRL_N];
    const p1 = ctrl[i % CTRL_N];
    const p2 = ctrl[(i + 1) % CTRL_N];
    const p3 = ctrl[(i + 2) % CTRL_N];
    const u2 = u * u;
    const u3 = u2 * u;
    const f = (a: number, b: number, c: number, d: number): number =>
      0.5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
    return [f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])];
  };
  // dense polyline
  const dense: [number, number][] = [];
  for (let i = 0; i < CTRL_N; i++) {
    for (let k = 0; k < DENSE_PER_SPAN; k++) dense.push(cr(i, k / DENSE_PER_SPAN));
  }
  const m = dense.length;
  const cum: number[] = [0];
  for (let i = 1; i <= m; i++) {
    const a = dense[i - 1];
    const b = dense[i % m];
    cum.push(cum[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const total = cum[m];
  const scale = CIRCUIT_LENGTH / total;
  // uniform arc-length resampling (scaled so the closed length is exactly 528 m)
  const out: RiverSample[] = [];
  let j = 0;
  for (let i = 0; i < TABLE_N; i++) {
    const s = (i / TABLE_N) * CIRCUIT_LENGTH;
    const target = s / scale;
    while (j < m - 1 && cum[j + 1] < target) j++;
    const seg = cum[j + 1] - cum[j];
    const u = seg > 0 ? (target - cum[j]) / seg : 0;
    const a = dense[j];
    const b = dense[(j + 1) % m];
    const x = (a[0] + (b[0] - a[0]) * u) * scale;
    const z = (a[1] + (b[1] - a[1]) * u) * scale;
    out.push({ s, theta: 0, r: 0, x, z, tx: 0, tz: 0, nx: 0, nz: 0 });
  }
  // angles (monotonic increasing, unwrapped) and frames
  let prev = Math.atan2(out[0].z, out[0].x);
  out[0].theta = prev;
  for (let i = 1; i < TABLE_N; i++) {
    let th = Math.atan2(out[i].z, out[i].x);
    while (th < prev) th += TAU;
    out[i].theta = th;
    prev = th;
  }
  for (let i = 0; i < TABLE_N; i++) {
    const a = out[(i - 1 + TABLE_N) % TABLE_N];
    const b = out[(i + 1) % TABLE_N];
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const l = Math.hypot(tx, tz);
    tx /= l;
    tz /= l;
    const o = out[i];
    o.tx = tx;
    o.tz = tz;
    // outward normal = tangent rotated towards increasing radius
    let nx = tz;
    let nz = -tx;
    if (nx * o.x + nz * o.z < 0) {
      nx = -nx;
      nz = -nz;
    }
    o.nx = nx;
    o.nz = nz;
    o.r = Math.hypot(o.x, o.z);
  }
  return out;
}

export const RIVER: RiverSample[] = buildTable();
export const RIVER_R0 = R0;

// ===== SECTION: queries =====
export function wrapS(s: number): number {
  const m = s % CIRCUIT_LENGTH;
  return m < 0 ? m + CIRCUIT_LENGTH : m;
}

/** Interpolated river frame at arc length s (periodic). */
export function riverFrame(s: number, out?: RiverSample): RiverSample {
  const sw = wrapS(s);
  const f = (sw / CIRCUIT_LENGTH) * TABLE_N;
  const i0 = Math.floor(f) % TABLE_N;
  const i1 = (i0 + 1) % TABLE_N;
  const u = f - Math.floor(f);
  const a = RIVER[i0];
  const b = RIVER[i1];
  const o: RiverSample = out ?? { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  o.s = sw;
  o.x = a.x + (b.x - a.x) * u;
  o.z = a.z + (b.z - a.z) * u;
  let dth = b.theta - a.theta;
  if (i1 === 0) dth += TAU;
  o.theta = a.theta + dth * u;
  let tx = a.tx + (b.tx - a.tx) * u;
  let tz = a.tz + (b.tz - a.tz) * u;
  const l = Math.hypot(tx, tz);
  tx /= l;
  tz /= l;
  o.tx = tx;
  o.tz = tz;
  o.nx = tz;
  o.nz = -tx;
  if (o.nx * o.x + o.nz * o.z < 0) {
    o.nx = -o.nx;
    o.nz = -o.nz;
  }
  o.r = Math.hypot(o.x, o.z);
  return o;
}

/** Travel angle (rad, unwrapped so that it increases with s) at arc length s. */
export function thetaAtS(s: number): number {
  const sw = wrapS(s);
  const f = (sw / CIRCUIT_LENGTH) * TABLE_N;
  const i0 = Math.floor(f) % TABLE_N;
  const i1 = (i0 + 1) % TABLE_N;
  const u = f - Math.floor(f);
  const a = RIVER[i0].theta;
  let b = RIVER[i1].theta;
  if (i1 === 0) b += TAU;
  return a + (b - a) * u;
}

/** Arc length at travel angle theta (theta is taken modulo 2*pi). */
export function sAtTheta(theta: number): number {
  let th = theta % TAU;
  if (th < 0) th += TAU;
  // binary search on the monotonic table
  let lo = 0;
  let hi = TABLE_N - 1;
  if (th <= RIVER[0].theta) return 0;
  if (th >= RIVER[hi].theta) {
    const span = TAU - RIVER[hi].theta + RIVER[0].theta;
    const u = span > 0 ? (th - RIVER[hi].theta) / span : 0;
    return (hi + u) * (CIRCUIT_LENGTH / TABLE_N);
  }
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (RIVER[mid].theta <= th) lo = mid;
    else hi = mid;
  }
  const a = RIVER[lo].theta;
  const b = RIVER[hi].theta;
  const u = b > a ? (th - a) / (b - a) : 0;
  return (lo + u) * (CIRCUIT_LENGTH / TABLE_N);
}

/** Radius of the centre line at travel angle theta. */
export function radiusAtTheta(theta: number): number {
  return R0 + EGG_A * Math.cos(theta);
}

/** Polar -> world XZ. */
export function polar(theta: number, rho: number): [number, number] {
  return [rho * Math.cos(theta), rho * Math.sin(theta)];
}

/** Signed lateral offset from the centre line (positive = outer bank) for a world XZ point. */
export function lateralOffset(x: number, z: number): number {
  return Math.hypot(x, z) - radiusAtTheta(Math.atan2(z, x));
}
