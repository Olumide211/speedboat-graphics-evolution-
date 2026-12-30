// ===== SECTION: imports =====
import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { cancelRender, continueRender, delayRender, staticFile } from 'remotion';

// ===== SECTION: asset table =====
// Every asset is loaded through staticFile() so Three.js only ever touches the local bundle.
export const ASSET_FILES = {
  boat: 'assets/speedboat.glb',
  lighthouse: 'assets/lighthouse.glb',
  pine: 'assets/pine_tree.glb',
  sailboat: 'assets/sailboat.glb',
  hdr: 'assets/sunset_river_2k.hdr',
  decal: 'assets/decal_breezeog.png',
} as const;

export type Assets = {
  boat: GLTF;
  lighthouse: GLTF;
  pine: GLTF;
  sailboat: GLTF;
  hdr: THREE.DataTexture;
  /** Raw RGBA pixels of the 1024x512 BREEZEOG nameplate (row 0 = top of the image). */
  decalPixels: Uint8ClampedArray;
  decalWidth: number;
  decalHeight: number;
  /** Direction of the HDRI sun in the equirect texture's own frame (unit vector). */
  hdrSunDir: THREE.Vector3;
};

// ===== SECTION: singleton loader =====
let cache: Assets | null = null;
let pending: Promise<Assets> | null = null;

function loadImagePixels(url: string): Promise<{ pixels: Uint8ClampedArray; width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        reject(new Error('2D canvas unavailable for decal readback'));
        return;
      }
      ctx.drawImage(img, 0, 0);
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height);
      resolve({ pixels: data.data, width: canvas.width, height: canvas.height });
    };
    img.onerror = () => reject(new Error('Failed to load image ' + url));
    img.src = url;
  });
}

/** Finds the brightest pixel of the equirect HDR (the sun) and converts it to a direction. */
function findSunDirection(tex: THREE.DataTexture): THREE.Vector3 {
  const img = tex.image as { data: Uint16Array | Float32Array; width: number; height: number };
  const { data, width, height } = img;
  const isHalf = data instanceof Uint16Array;
  const toFloat = (v: number): number => {
    if (!isHalf) return v;
    // minimal half-float decode
    const s = (v & 0x8000) ? -1 : 1;
    const e = (v >> 10) & 0x1f;
    const f = v & 0x3ff;
    if (e === 0) return s * Math.pow(2, -14) * (f / 1024);
    if (e === 31) return f ? NaN : s * Infinity;
    return s * Math.pow(2, e - 15) * (1 + f / 1024);
  };
  let best = -1;
  let bx = 0;
  let by = 0;
  // scan a coarse grid, then refine around the winner
  const lum = (x: number, y: number): number => {
    const i = (y * width + x) * 4;
    return toFloat(data[i]) + toFloat(data[i + 1]) + toFloat(data[i + 2]);
  };
  for (let y = 0; y < height; y += 4) {
    for (let x = 0; x < width; x += 4) {
      const l = lum(x, y);
      if (l > best) {
        best = l;
        bx = x;
        by = y;
      }
    }
  }
  for (let y = Math.max(0, by - 4); y < Math.min(height, by + 5); y++) {
    for (let x = Math.max(0, bx - 4); x < Math.min(width, bx + 5); x++) {
      const l = lum(x, y);
      if (l > best) {
        best = l;
        bx = x;
        by = y;
      }
    }
  }
  // DataTexture from HDRLoader is stored top-row-first with flipY = true, so image row 0 is v = 1.
  const u = (bx + 0.5) / width;
  const v = 1 - (by + 0.5) / height;
  const az = (u - 0.5) * Math.PI * 2;
  const el = (v - 0.5) * Math.PI;
  return new THREE.Vector3(Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az));
}

export function loadAssets(): Promise<Assets> {
  if (cache) return Promise.resolve(cache);
  if (pending) return pending;
  const handle = delayRender('Loading 3D assets (GLB / HDR / PNG)');
  const gltfLoader = new GLTFLoader();
  const hdrLoader = new HDRLoader();
  pending = (async () => {
    try {
      const [boat, lighthouse, pine, sailboat, hdr, decal] = await Promise.all([
        gltfLoader.loadAsync(staticFile(ASSET_FILES.boat)),
        gltfLoader.loadAsync(staticFile(ASSET_FILES.lighthouse)),
        gltfLoader.loadAsync(staticFile(ASSET_FILES.pine)),
        gltfLoader.loadAsync(staticFile(ASSET_FILES.sailboat)),
        hdrLoader.loadAsync(staticFile(ASSET_FILES.hdr)),
        loadImagePixels(staticFile(ASSET_FILES.decal)),
      ]);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      hdr.colorSpace = THREE.LinearSRGBColorSpace;
      hdr.minFilter = THREE.LinearFilter;
      hdr.magFilter = THREE.LinearFilter;
      hdr.generateMipmaps = false;
      hdr.needsUpdate = true;
      const assets: Assets = {
        boat,
        lighthouse,
        pine,
        sailboat,
        hdr,
        decalPixels: decal.pixels,
        decalWidth: decal.width,
        decalHeight: decal.height,
        hdrSunDir: findSunDirection(hdr),
      };
      cache = assets;
      continueRender(handle);
      return assets;
    } catch (err) {
      // Report the failure to Remotion instead of silently substituting shapes.
      cancelRender(err);
      throw err;
    }
  })();
  return pending;
}

export function getAssetsSync(): Assets | null {
  return cache;
}
