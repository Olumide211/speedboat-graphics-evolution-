// ===== SECTION: shared era types, portal membrane and small helpers =====
import * as THREE from 'three';
import { archMatrix, buildMembraneGeometry } from './geom';
import { PORTAL_IS_LIFEBUOY } from '../timeline';
import { getNoiseTexture } from './textures';

export type FrameCtx = {
  frame: number;
  time: number; // seconds, always in [0, 24)
  camera: THREE.PerspectiveCamera;
  aerial: number; // 0 = era sky, 1 = dark aerial backdrop
  nextPortal: number; // index of the arch the boat is approaching
  nextTexture: THREE.Texture | null; // final image of the era beyond that arch
  resolution: [number, number];
  glitch: number; // amount of static on the first portal (0..1)
  /** True when this era is rendered only to be seen through the approaching portal: its boat and spray are hidden. */
  portalView: boolean;
};

export type EraWorld = {
  index: number;
  scene: THREE.Scene;
  chunks: THREE.Group[];
  /** Canonical terrain geometries (one per sector) used for the aerial depth pre-pass. */
  canonGeometries?: THREE.BufferGeometry[];
  /** Direction towards the era's sun, when the era has one (2004 lens flare). */
  sunDir?: THREE.Vector3;
  setMode(mode: 'full' | 'chunk', k: number): void;
  /** Hides the boat and particle effects while a reflection probe is captured (skyOnly also hides the terrain). */
  setProbeMode?(on: boolean, skyOnly?: boolean): void;
  update(ctx: FrameCtx): void;
};

/** Backdrop colour of the aerial reveal (linear). */
export const BACKDROP = new THREE.Color(0.006, 0.009, 0.016);

// ===== SECTION: portal membrane =====
const MEMBRANE_VERT = /* glsl */ `
varying vec2 vLocal;
void main() {
  vLocal = position.xy;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const MEMBRANE_FRAG = /* glsl */ `
uniform sampler2D tNext;
uniform sampler2D tNoise;
uniform vec2 uRes;
uniform float uTime;
uniform float uGlitch;
uniform float uLive;
uniform vec3 uGlow;
varying vec2 vLocal;
float hash(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
void main() {
  vec2 suv = gl_FragCoord.xy / uRes;
  vec3 col = uGlow * (0.55 + 0.45 * texture2D(tNoise, vLocal * 0.07 + vec2(0.0, uTime * 0.125)).r);
  if (uLive > 0.5) {
    col = texture2D(tNext, suv).rgb;
    if (uGlitch > 0.001) {
      // first portal: monochrome static with tearing and glimpses of 1976
      vec2 cell = floor(vLocal * 8.0);
      float tick = mod(floor(uTime * 15.0), 360.0);
      float st = hash(cell + tick * 0.37);
      float st2 = hash(cell * 1.7 + tick * 0.11 + 3.1);
      float row = floor(vLocal.y * 2.4 + tick * 0.21);
      float tear = step(0.74, hash(vec2(row, tick)));
      vec2 guv = suv + vec2(0.0, (hash(vec2(row * 1.3, tick + 5.0)) - 0.5) * 0.07 * tear);
      vec3 next = texture2D(tNext, guv).rgb;
      float glimpse = step(0.6, st2) * (0.5 + 0.5 * tear);
      float lum = mix(0.015, 0.42, st * st);
      col = mix(next, vec3(lum), uGlitch * (1.0 - glimpse * 0.8));
      col += vec3(0.22) * tear * st * uGlitch * 0.5;
    }
  }
  gl_FragColor = vec4(col, 0.0); // alpha 0 flags the membrane for the compositor
}`;

export type Membrane = {
  mesh: THREE.Mesh;
  material: THREE.ShaderMaterial;
  place(portal: number): void;
};

/** Creates the portal surface that shows the next era through the arch opening. */
export function makeMembrane(glow: [number, number, number]): Membrane {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      tNext: { value: null },
      tNoise: { value: getNoiseTexture() },
      uRes: { value: new THREE.Vector2(1920, 1080) },
      uTime: { value: 0 },
      uGlitch: { value: 0 },
      uLive: { value: 0 },
      uGlow: { value: new THREE.Color(glow[0], glow[1], glow[2]) },
    },
    vertexShader: MEMBRANE_VERT,
    fragmentShader: MEMBRANE_FRAG,
    depthWrite: true,
    depthTest: true,
    transparent: false,
    side: THREE.DoubleSide,
  });
  const normal = buildMembraneGeometry(false);
  const buoy = buildMembraneGeometry(true);
  const mesh = new THREE.Mesh(normal, material);
  mesh.matrixAutoUpdate = false;
  mesh.frustumCulled = false;
  return {
    mesh,
    material,
    place(portal: number) {
      mesh.geometry = PORTAL_IS_LIFEBUOY[portal] ? buoy : normal;
      mesh.matrix.copy(archMatrix(portal));
      mesh.matrixWorldNeedsUpdate = true;
    },
  };
}

// ===== SECTION: sky helpers =====
export const ENV_GLSL = /* glsl */ `
vec3 envColor(sampler2D tex, vec3 d, float rot, float exposure) {
  float u = atan(d.z, d.x) / 6.28318530718 + 0.5 - rot / 6.28318530718;
  float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265359 + 0.5;
  return texture2D(tex, vec2(u, v)).rgb * exposure;
}`;

/** Rotation (rad) that brings the HDRI sun to the world sun azimuth. */
export function envRotation(hdrSunDir: THREE.Vector3): number {
  const hdrAz = Math.atan2(hdrSunDir.z, hdrSunDir.x);
  return 184.8 * (Math.PI / 180) - hdrAz;
}

// ===== SECTION: shared GLSL snippets =====
export const HASH_GLSL = /* glsl */ `
float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}`;

export function setShadowFlags(root: THREE.Object3D, cast: boolean, receive: boolean): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = cast;
      m.receiveShadow = receive;
    }
  });
}
