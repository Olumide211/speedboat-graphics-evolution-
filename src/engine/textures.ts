// ===== SECTION: locally generated textures =====
import * as THREE from 'three';
import { hash2, tilingNoise2 } from './rng';
import { SUN_DIR, terrainHeight } from './terrain';
import type { Assets } from './assets';

const TAU = Math.PI * 2;

// ===== SECTION: tiling noise and detail normal maps =====
let noiseTex: THREE.DataTexture | null = null;
let normalTex: THREE.DataTexture | null = null;

function heightField(N: number): Float32Array {
  const h = new Float32Array(N * N);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      h[y * N + x] =
        0.5 * tilingNoise2(u * 4, v * 4, 4, 101) +
        0.25 * tilingNoise2(u * 8, v * 8, 8, 102) +
        0.125 * tilingNoise2(u * 16, v * 16, 16, 103) +
        0.0625 * tilingNoise2(u * 32, v * 32, 32, 104) +
        0.03125 * tilingNoise2(u * 64, v * 64, 64, 105);
    }
  }
  return h;
}

function worley(u: number, v: number, period: number, seed: number): number {
  const x = u * period;
  const y = v * period;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  let best = 9;
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = ix + i;
      const cy = iy + j;
      const wx = ((cx % period) + period) % period;
      const wy = ((cy % period) + period) % period;
      const px = cx + hash2(wx, wy, seed);
      const py = cy + hash2(wx, wy, seed + 7);
      const d = (px - x) * (px - x) + (py - y) * (py - y);
      if (d < best) best = d;
    }
  }
  return Math.min(1, Math.sqrt(best));
}

/** RGBA tiling noise: R = fbm, G = second fbm, B = cellular, A = white noise. */
export function getNoiseTexture(): THREE.DataTexture {
  if (noiseTex) return noiseTex;
  const N = 256;
  const h = heightField(N);
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const o = (y * N + x) * 4;
      data[o] = Math.round(Math.min(1, h[y * N + x] / 0.97) * 255);
      const g =
        0.55 * tilingNoise2(u * 6, v * 6, 6, 201) + 0.3 * tilingNoise2(u * 14, v * 14, 14, 202) + 0.15 * tilingNoise2(u * 30, v * 30, 30, 203);
      data[o + 1] = Math.round(g * 255);
      data[o + 2] = Math.round(worley(u, v, 14, 301) * 255);
      data[o + 3] = Math.round(hash2(x, y, 401) * 255);
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  noiseTex = tex;
  return tex;
}

/** Tiling tangent-space normal map derived from the fbm height field. */
export function getDetailNormalTexture(): THREE.DataTexture {
  if (normalTex) return normalTex;
  const N = 256;
  const h = heightField(N);
  const data = new Uint8Array(N * N * 4);
  const at = (x: number, y: number): number => h[((y + N) % N) * N + ((x + N) % N)];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 9;
      const dy = (at(x, y - 1) - at(x, y + 1)) * 9;
      const l = Math.hypot(dx, dy, 1);
      const o = (y * N + x) * 4;
      data[o] = Math.round((dx / l) * 127.5 + 127.5);
      data[o + 1] = Math.round((dy / l) * 127.5 + 127.5);
      data[o + 2] = Math.round((1 / l) * 127.5 + 127.5);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  normalTex = tex;
  return tex;
}

// ===== SECTION: tiling diffuse detail texture (2004) =====
let diffuseTex: THREE.DataTexture | null = null;
export function getDiffuseTexture(): THREE.DataTexture {
  if (diffuseTex) return diffuseTex;
  const N = 128;
  const data = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const u = x / N;
      const v = y / N;
      const n = 0.55 * tilingNoise2(u * 6, v * 6, 6, 501) + 0.3 * tilingNoise2(u * 16, v * 16, 16, 502) + 0.15 * tilingNoise2(u * 40, v * 40, 40, 503);
      const speck = hash2(x, y, 504) > 0.9 ? 0.86 : 1;
      const g = Math.round((0.66 + 0.34 * n) * speck * 255);
      const o = (y * N + x) * 4;
      data[o] = g;
      data[o + 1] = Math.round(g * 0.97);
      data[o + 2] = Math.round(g * 0.93);
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  diffuseTex = tex;
  return tex;
}

// ===== SECTION: canyon sun-shadow height map =====
let sunMap: THREE.DataTexture | null = null;
export const SUN_MAP_EXTENT = 320; // world half-size covered by the map (m)

/**
 * For every (x, z) the height above which a point is lit by the sun. One bilinear lookup
 * then gives smooth, resolution-independent canyon shadows on terrain, arches and water.
 */
export function getSunShadowTexture(): THREE.DataTexture {
  if (sunMap) return sunMap;
  const N = 512;
  const data = new Uint8Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = ((i + 0.5) / N) * 2 * SUN_MAP_EXTENT - SUN_MAP_EXTENT;
      const z = ((j + 0.5) / N) * 2 * SUN_MAP_EXTENT - SUN_MAP_EXTENT;
      let S = -10;
      let t = 2;
      for (let k = 0; k < 16; k++) {
        const qx = x + SUN_DIR[0] * t;
        const qz = z + SUN_DIR[2] * t;
        const rho = Math.hypot(qx, qz);
        if (rho > 330) break;
        const s = terrainHeight(Math.atan2(qz, qx), rho) - SUN_DIR[1] * t;
        if (s > S) S = s;
        t *= 1.35;
      }
      const o = (j * N + i) * 4;
      data[o] = Math.max(0, Math.min(255, Math.round(((S + 10) / 100) * 255)));
      data[o + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  sunMap = tex;
  return tex;
}

// ===== SECTION: BREEZEOG nameplate restyling =====
export type DecalStyle = 'full' | 'print2004' | 'lowres' | 'pixel' | 'vector' | 'bw';

function makeCanvas(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D;
  return { canvas, ctx };
}

function boxDownsample(src: Uint8ClampedArray, sw: number, sh: number, factor: number): { data: Uint8ClampedArray; w: number; h: number } {
  const w = sw / factor;
  const h = sh / factor;
  const out = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let j = 0; j < factor; j++) {
        for (let i = 0; i < factor; i++) {
          const o = ((y * factor + j) * sw + x * factor + i) * 4;
          r += src[o];
          g += src[o + 1];
          b += src[o + 2];
          a += src[o + 3];
        }
      }
      const n = factor * factor;
      const o = (y * w + x) * 4;
      out[o] = r / n;
      out[o + 1] = g / n;
      out[o + 2] = b / n;
      out[o + 3] = a / n;
    }
  }
  return { data: out, w, h };
}

function posterize(v: number, levels: number): number {
  return Math.round((Math.round((v / 255) * (levels - 1)) / (levels - 1)) * 255);
}

const PIXEL_PALETTE: [number, number, number][] = [
  [16, 18, 30],
  [28, 42, 74],
  [70, 92, 122],
  [143, 163, 184],
  [200, 210, 222],
  [244, 248, 255],
];

function nearestPalette(r: number, g: number, b: number): [number, number, number] {
  let best = PIXEL_PALETTE[0];
  let bd = 1e9;
  for (const c of PIXEL_PALETTE) {
    const d = (c[0] - r) * (c[0] - r) + (c[1] - g) * (c[1] - g) + (c[2] - b) * (c[2] - b);
    if (d < bd) {
      bd = d;
      best = c;
    }
  }
  return best;
}

/** Builds the era-specific nameplate texture from the supplied 1024x512 PNG. */
export function makeDecalTexture(assets: Assets, style: DecalStyle): THREE.Texture {
  const SW = assets.decalWidth;
  const SH = assets.decalHeight;
  const src = assets.decalPixels;
  let canvas: HTMLCanvasElement;
  let nearest = false;
  if (style === 'full' || style === 'vector' || style === 'bw') {
    const { canvas: c, ctx } = makeCanvas(SW, SH);
    const img = ctx.createImageData(SW, SH);
    const d = img.data;
    if (style === 'full') {
      d.set(src);
    } else {
      const lum = new Float32Array(SW * SH);
      for (let i = 0; i < SW * SH; i++) lum[i] = (0.299 * src[i * 4] + 0.587 * src[i * 4 + 1] + 0.114 * src[i * 4 + 2]) / 255;
      if (style === 'bw') {
        for (let i = 0; i < SW * SH; i++) {
          const on = lum[i] > 0.56 && src[i * 4 + 3] > 128;
          d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = on ? 255 : 0;
          d[i * 4 + 3] = src[i * 4 + 3] > 128 ? 255 : 0;
        }
      } else {
        // vector: neon outlines of the lettering and the badge
        const edge = new Uint8Array(SW * SH);
        for (let y = 1; y < SH - 1; y++) {
          for (let x = 1; x < SW - 1; x++) {
            const i = y * SW + x;
            const gx = Math.abs(lum[i + 1] - lum[i - 1]);
            const gy = Math.abs(lum[i + SW] - lum[i - SW]);
            const a = src[i * 4 + 3] > 128 ? 1 : 0;
            const aEdge = Math.abs((src[(i + 1) * 4 + 3] > 128 ? 1 : 0) - (src[(i - 1) * 4 + 3] > 128 ? 1 : 0)) + Math.abs((src[(i + SW) * 4 + 3] > 128 ? 1 : 0) - (src[(i - SW) * 4 + 3] > 128 ? 1 : 0));
            if (gx + gy > 0.22) edge[i] = 2;
            else if (aEdge > 0 && a) edge[i] = 1;
          }
        }
        for (let y = 1; y < SH - 1; y++) {
          for (let x = 1; x < SW - 1; x++) {
            const i = y * SW + x;
            let e = 0;
            for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) e = Math.max(e, edge[i + j * SW + k]);
            const o = i * 4;
            if (e === 2) {
              d[o] = 60;
              d[o + 1] = 255;
              d[o + 2] = 140;
            } else if (e === 1) {
              d[o] = 60;
              d[o + 1] = 230;
              d[o + 2] = 255;
            } else {
              d[o] = d[o + 1] = d[o + 2] = 0;
            }
            d[o + 3] = src[o + 3] > 128 ? 255 : 0;
          }
        }
      }
    }
    ctx.putImageData(img, 0, 0);
    canvas = c;
  } else {
    const factor = style === 'print2004' ? 2 : style === 'lowres' ? 4 : 8;
    const ds = boxDownsample(src, SW, SH, factor);
    const { canvas: c, ctx } = makeCanvas(ds.w, ds.h);
    const img = ctx.createImageData(ds.w, ds.h);
    const d = img.data;
    for (let i = 0; i < ds.w * ds.h; i++) {
      const o = i * 4;
      const inside = ds.data[o + 3] > 110;
      if (style === 'pixel') {
        const p = nearestPalette(ds.data[o], ds.data[o + 1], ds.data[o + 2]);
        d[o] = p[0];
        d[o + 1] = p[1];
        d[o + 2] = p[2];
      } else if (style === 'lowres') {
        d[o] = posterize(ds.data[o], 5);
        d[o + 1] = posterize(ds.data[o + 1], 5);
        d[o + 2] = posterize(ds.data[o + 2], 5);
      } else {
        d[o] = posterize(ds.data[o], 8);
        d[o + 1] = posterize(ds.data[o + 1], 8);
        d[o + 2] = posterize(ds.data[o + 2], 8);
      }
      d[o + 3] = inside ? 255 : 0;
    }
    ctx.putImageData(img, 0, 0);
    canvas = c;
    nearest = style !== 'print2004';
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.magFilter = nearest ? THREE.NearestFilter : THREE.LinearFilter;
  tex.minFilter = nearest ? THREE.NearestFilter : THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = !nearest;
  tex.needsUpdate = true;
  return tex;
}

export { TAU };
