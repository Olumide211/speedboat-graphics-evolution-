// ===== SECTION: stateless spray particles (shared by 2004, 2014 and 2026) =====
import * as THREE from 'three';
import { FPS, boatDistance } from '../timeline';
import { riverFrame } from './river';
import { mulberry32 } from './rng';

export const POINT_VERT = /* glsl */ `
attribute float aSize;
attribute float aAlpha;
uniform float uScale;
uniform float uMaxSize;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(aSize * uScale / max(-mv.z, 0.1), 1.5, uMaxSize);
  // droplets that drift into the lens fade out instead of filling the frame
  vAlpha = aAlpha * smoothstep(2.5, 6.5, -mv.z);
}`;

export const POINT_FRAG = /* glsl */ `
uniform vec3 uColor;
varying float vAlpha;
void main() {
  vec2 c = gl_PointCoord - 0.5;
  float r = dot(c, c) * 4.0;
  float a = smoothstep(1.0, 0.3, r) * vAlpha;
  if (a < 0.004) discard;
  gl_FragColor = vec4(uColor, a);
}`;

export type Spray = {
  points: THREE.Points;
  /** Pure function of the frame: every particle is re-derived from its seed and age. */
  update(frame: number, time: number, scale: number): void;
};

type SprayParams = {
  n: number;
  phase: Float32Array;
  life: Float32Array;
  ox: Float32Array;
  ol: Float32Array;
  oy: Float32Array;
  vf: Float32Array;
  vl: Float32Array;
  vy: Float32Array;
  size: Float32Array;
  baseAlpha: Float32Array;
};

function makeSprayParams(count: number, seed: number): SprayParams {
  const rnd = mulberry32(seed);
  const p: SprayParams = {
    n: count,
    phase: new Float32Array(count),
    life: new Float32Array(count),
    ox: new Float32Array(count),
    ol: new Float32Array(count),
    oy: new Float32Array(count),
    vf: new Float32Array(count),
    vl: new Float32Array(count),
    vy: new Float32Array(count),
    size: new Float32Array(count),
    baseAlpha: new Float32Array(count),
  };
  for (let i = 0; i < count; i++) {
    const bow = i < count * 0.62;
    p.phase[i] = rnd();
    // lifetimes are 24 / n seconds so the whole system repeats exactly every loop
    p.life[i] = bow ? (rnd() < 0.5 ? 24 / 36 : 24 / 30) : 24 / 40;
    const side = rnd() < 0.5 ? 1 : -1;
    if (bow) {
      p.ox[i] = 1.2 + rnd() * 2.3;
      p.ol[i] = side * (0.3 + (3.5 - p.ox[i]) * 0.36 + rnd() * 0.15);
      p.oy[i] = 0.2 + rnd() * 0.25;
      p.vf[i] = 7 + rnd() * 8;
      p.vl[i] = side * (1.8 + rnd() * 4.6);
      p.vy[i] = 1.8 + rnd() * 3.6;
      p.size[i] = 0.035 + rnd() * 0.07;
      p.baseAlpha[i] = 0.55 + rnd() * 0.4;
    } else {
      p.ox[i] = -4.5 + rnd() * 0.9;
      p.ol[i] = side * (0.25 + rnd() * 0.9);
      p.oy[i] = 0.05 + rnd() * 0.15;
      p.vf[i] = 3.5 + rnd() * 5;
      p.vl[i] = side * (0.2 + rnd() * 1.4);
      p.vy[i] = 0.5 + rnd() * 1.5;
      p.size[i] = 0.04 + rnd() * 0.08;
      p.baseAlpha[i] = 0.4 + rnd() * 0.4;
    }
  }
  return p;
}

export function createSpray(count: number, seed: number, color: [number, number, number], sizeScale = 1): Spray {
  const sp = makeSprayParams(count, seed);
  const pos = new Float32Array(sp.n * 3);
  const size = new Float32Array(sp.n);
  const alpha = new Float32Array(sp.n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
  geo.setAttribute('aAlpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uScale: { value: 1000 }, uMaxSize: { value: 26 }, uColor: { value: new THREE.Color(color[0], color[1], color[2]) } },
    vertexShader: POINT_VERT,
    fragmentShader: POINT_FRAG,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.renderOrder = 3;
  const f = { s: 0, theta: 0, r: 0, x: 0, z: 0, tx: 0, tz: 0, nx: 0, nz: 0 };
  return {
    points,
    update(frame: number, time: number, scale: number) {
      mat.uniforms.uScale.value = scale;
      for (let i = 0; i < sp.n; i++) {
        const life = sp.life[i];
        const age = (((time + sp.phase[i] * life) % life) + life) % life;
        // the particle was thrown from where the boat was at its birth time
        riverFrame(boatDistance(frame - age * FPS), f);
        const ox = sp.ox[i];
        const ol = sp.ol[i];
        pos[i * 3] = f.x + f.tx * ox + f.nx * ol + (f.tx * sp.vf[i] + f.nx * sp.vl[i]) * age;
        pos[i * 3 + 1] = sp.oy[i] + sp.vy[i] * age - 4.9 * age * age;
        pos[i * 3 + 2] = f.z + f.tz * ox + f.nz * ol + (f.tz * sp.vf[i] + f.nz * sp.vl[i]) * age;
        const fadeIn = Math.min(1, age / 0.06);
        const fadeOut = Math.max(0, 1 - age / life);
        const above = Math.min(1, Math.max(0, (pos[i * 3 + 1] + 0.05) / 0.35));
        alpha[i] = sp.baseAlpha[i] * fadeIn * fadeOut * fadeOut * above;
        size[i] = sp.size[i] * sizeScale * (1 + age);
      }
      geo.getAttribute('position').needsUpdate = true;
      geo.getAttribute('aAlpha').needsUpdate = true;
      geo.getAttribute('aSize').needsUpdate = true;
    },
  };
}
