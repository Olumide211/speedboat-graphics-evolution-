// ===== SECTION: per-frame render orchestration =====
import * as THREE from 'three';
import type { Assets } from './assets';
import {
  FPS,
  PORTAL_IS_LIFEBUOY,
  aerialBlendAt,
  biomeBlendAt,
  boatDistance,
  cameraAt,
  eraIndexAtFrame,
  glitchAmountAt,
  labelOpacityAt,
  nextEraIndexAtFrame,
  wipeAt,
  wrapFrame,
  type CameraState,
} from '../timeline';
import { BACKDROP, type EraWorld, type FrameCtx } from './era';
import { createWorld2014, createWorld2026 } from './world2026';
import { createWorld1976 } from './world1976';
import { createWorld1983 } from './world1983';
import { createWorld1990 } from './world1990';
import { createWorld1997 } from './world1997';
import { createWorld2004 } from './world2004';
import { AO_BLUR_FRAG, AO_FRAG, Bloom, COMBINE_FRAG, COMPOSITE_FRAG, DOF_BLUR_FRAG, DOF_MIX_FRAG, ERA_FINAL_FRAG, FINAL_2026_FRAG, FSQuad, makePass } from './post';
import { ARCH_THETA, SUN_DIR } from './terrain';
import { riverFrame } from './river';
import { createLabelScene, type LabelScene } from './labels';

// ===== SECTION: era registry =====
type EraRender = { scale: number; samples: number; nearest: boolean };
/** Internal resolution factor, MSAA samples and upscale filter of each era. */
export const ERA_RENDER: EraRender[] = [
  { scale: 1, samples: 0, nearest: false }, // 1976
  { scale: 1, samples: 0, nearest: false }, // 1983
  { scale: 0.25, samples: 0, nearest: true }, // 1990: 480x270
  { scale: 1 / 3, samples: 0, nearest: true }, // 1997: 640x360
  { scale: 2 / 3, samples: 0, nearest: false }, // 2004
  { scale: 1, samples: 0, nearest: false }, // 2014 (edges are anti-aliased by FXAA in the compositor)
  { scale: 1, samples: 0, nearest: false }, // 2026 (edges are anti-aliased by FXAA in the compositor)
];

const ERA_BUILDERS: ((assets: Assets, index: number) => EraWorld)[] = [
  createWorld1976,
  createWorld1983,
  createWorld1990,
  createWorld1997,
  createWorld2004,
  createWorld2014,
  createWorld2026,
];
/** Define that selects the final-pass look of each retro era. */
const ERA_DEFINES = ['ERA_1976', 'ERA_1983', 'ERA_1990', 'ERA_1997', 'ERA_2004', '', ''];

/** Luminous edge colour of the wipe into each era (linear). */
const EDGE_COLORS: [number, number, number][] = [
  [1.0, 1.0, 1.0],
  [0.35, 1.0, 0.62],
  [1.0, 0.85, 0.35],
  [1.0, 0.6, 0.35],
  [1.0, 0.8, 0.5],
  [0.75, 0.9, 1.0],
  [1.0, 0.9, 0.7],
];

function hdrTarget(w: number, h: number, samples = 0, depth = false, nearest = false): THREE.WebGLRenderTarget {
  const rt = new THREE.WebGLRenderTarget(w, h, {
    type: THREE.HalfFloatType,
    format: THREE.RGBAFormat,
    minFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
    magFilter: nearest ? THREE.NearestFilter : THREE.LinearFilter,
    generateMipmaps: false,
    depthBuffer: depth,
    samples,
  });
  if (depth) {
    rt.depthTexture = new THREE.DepthTexture(w, h);
    rt.depthTexture.minFilter = THREE.NearestFilter;
    rt.depthTexture.magFilter = THREE.NearestFilter;
  }
  return rt;
}

export class Pipeline {
  private gl: THREE.WebGLRenderer;
  private assets: Assets;
  readonly width: number;
  readonly height: number;
  private camera: THREE.PerspectiveCamera;
  private worlds: (EraWorld | null)[] = [null, null, null, null, null, null, null];
  private sceneRT: THREE.WebGLRenderTarget[] = [];
  private finalRT: THREE.WebGLRenderTarget[] = [];
  private quad = new FSQuad();
  private bloom: Bloom;
  private rtAO: THREE.WebGLRenderTarget;
  private rtAOBlur: THREE.WebGLRenderTarget;
  private rtCombine: THREE.WebGLRenderTarget;
  private rtDofBlur: THREE.WebGLRenderTarget;
  private rtDofMix: THREE.WebGLRenderTarget;
  private canonRT: THREE.WebGLRenderTarget;
  private canonScene = new THREE.Scene();
  private labels: LabelScene;
  private envProbe: THREE.Texture | null = null;
  private invViewProj = new THREE.Matrix4();
  private aoMat: THREE.ShaderMaterial;
  private aoBlurMat: THREE.ShaderMaterial;
  private combineMat: THREE.ShaderMaterial;
  private dofBlurMat: THREE.ShaderMaterial;
  private dofMixMat: THREE.ShaderMaterial;
  private finalMat: THREE.ShaderMaterial;
  private compositeMat: THREE.ShaderMaterial;
  private eraFinal: THREE.ShaderMaterial[] = [];
  private tmpVec = new THREE.Vector3();
  private tmpDir = new THREE.Vector3();
  private pixel = new Uint8Array(4);
  /** Optional camera override for QC close-ups (not used by the film). */
  public debugCamera: CameraState | null = null;
  public timings: Record<string, number> = {};

  constructor(gl: THREE.WebGLRenderer, assets: Assets, width: number, height: number) {
    this.gl = gl;
    this.assets = assets;
    this.width = width;
    this.height = height;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;
    gl.toneMapping = THREE.NoToneMapping;
    gl.autoClear = true;
    this.camera = new THREE.PerspectiveCamera(47, width / height, 0.3, 6000);

    const t0 = performance.now();
    this.getWorld(6);
    this.timings.build = performance.now() - t0;

    for (let e = 0; e < 7; e++) {
      const cfg = ERA_RENDER[e];
      const w = Math.max(2, Math.round(width * cfg.scale));
      const h = Math.max(2, Math.round(height * cfg.scale));
      this.sceneRT.push(hdrTarget(w, h, cfg.samples, true));
      this.finalRT.push(cfg.nearest ? hdrTarget(w, h, 0, false, true) : hdrTarget(width, height));
    }
    const hw = Math.max(2, Math.round(width / 2));
    const hh = Math.max(2, Math.round(height / 2));
    this.rtAO = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false });
    this.rtAOBlur = new THREE.WebGLRenderTarget(hw, hh, { depthBuffer: false });
    this.rtCombine = hdrTarget(width, height);
    this.rtDofBlur = hdrTarget(hw, hh);
    this.rtDofMix = hdrTarget(width, height);
    this.bloom = new Bloom(width, height, 4);
    this.canonRT = hdrTarget(width, height, 0, true);

    // canonical terrain for the aerial depth pre-pass
    const canonGeos = this.getWorld(6).canonGeometries ?? [];
    const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
    for (const g of canonGeos) this.canonScene.add(new THREE.Mesh(g, depthOnly));

    this.aoMat = makePass(AO_FRAG, {
      tDepth: { value: null },
      uProj: { value: new THREE.Matrix4() },
      uInvProj: { value: new THREE.Matrix4() },
      uRadius: { value: 0.9 },
      uIntensity: { value: 1.5 },
      uAspect: { value: width / height },
    });
    this.aoBlurMat = makePass(AO_BLUR_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2(1 / hw, 1 / hh) } });
    this.combineMat = makePass(COMBINE_FRAG, {
      tColor: { value: null },
      tDepth: { value: null },
      tAO: { value: null },
      uInvViewProj: { value: this.invViewProj },
      uCamPos: { value: new THREE.Vector3() },
      uSunDir: { value: new THREE.Vector3(SUN_DIR[0], SUN_DIR[1], SUN_DIR[2]) },
      uFogCol: { value: new THREE.Color(0.36, 0.34, 0.38) },
      uFogSunCol: { value: new THREE.Color(1.0, 0.66, 0.36) },
      uDensity: { value: 0.0017 },
      uFalloff: { value: 0.055 },
      uMist: { value: 1 },
    });
    this.dofBlurMat = makePass(DOF_BLUR_FRAG, {
      tColor: { value: null },
      tDepth: { value: null },
      uNear: { value: this.camera.near },
      uFar: { value: this.camera.far },
      uFocus: { value: 15 },
      uRange: { value: 190 },
      uMaxCoc: { value: 0.0045 },
      uAspect: { value: width / height },
    });
    this.dofMixMat = makePass(DOF_MIX_FRAG, {
      tSharp: { value: null },
      tBlur: { value: null },
      tDepth: { value: null },
      uNear: { value: this.camera.near },
      uFar: { value: this.camera.far },
      uFocus: { value: 15 },
      uRange: { value: 190 },
    });
    this.finalMat = makePass(FINAL_2026_FRAG, {
      tColor: { value: null },
      tBlur: { value: null },
      tBloom: { value: null },
      tDepth: { value: null },
      uInvViewProj: { value: this.invViewProj },
      uNear: { value: this.camera.near },
      uFar: { value: this.camera.far },
      uFocus: { value: 15 },
      uRange: { value: 190 },
      uDof: { value: 1 },
      uExposure: { value: 1.0 },
      uBloom: { value: 0.35 },
      uVignette: { value: 0.28 },
      uGrain: { value: 0.018 },
      uSeed: { value: 0 },
      uAerial: { value: 0 },
      uAces: { value: 0 },
      uBackdrop: { value: BACKDROP.clone() },
    });
    this.compositeMat = makePass(COMPOSITE_FRAG, {
      tA: { value: null },
      tB: { value: null },
      tSceneA: { value: null },
      tE0: { value: null },
      tE1: { value: null },
      tE2: { value: null },
      tE3: { value: null },
      tE4: { value: null },
      tE5: { value: null },
      tE6: { value: null },
      tScene6: { value: null },
      tD0: { value: null },
      tD1: { value: null },
      tD2: { value: null },
      tD3: { value: null },
      tD4: { value: null },
      tD5: { value: null },
      tD6: { value: null },
      uMode: { value: 0 },
      uRes: { value: new THREE.Vector2(width, height) },
      uSeed: { value: 0 },
      uInvViewProj: { value: this.invViewProj },
      uCamPos: { value: new THREE.Vector3() },
      uArchPos: { value: new THREE.Vector3() },
      uArchX: { value: new THREE.Vector3() },
      uArchN: { value: new THREE.Vector3() },
      uGrow: { value: 0 },
      uLifebuoy: { value: 0 },
      uEdgeCol: { value: new THREE.Color(1, 1, 1) },
      uEdgeAmt: { value: 0 },
      uBiome: { value: 0 },
      uFxaa: { value: 0 },
      uArchTheta: { value: ARCH_THETA.slice() },
      uBackdrop: { value: BACKDROP.clone() },
    });

    for (let e = 0; e < 5; e++) {
      const m = makePass(ERA_FINAL_FRAG, {
        tColor: { value: null },
        tBloom: { value: null },
        tDepth: { value: null },
        uInvViewProj: { value: this.invViewProj },
        uAerial: { value: 0 },
        uBackdrop: { value: BACKDROP.clone() },
        uBloom: { value: 0 },
        uSun: { value: new THREE.Vector2(0.5, 0.5) },
        uSunFront: { value: 0 },
      });
      m.defines = { [ERA_DEFINES[e]]: '' };
      this.eraFinal.push(m);
    }

    this.labels = createLabelScene();
    const t1 = performance.now();
    this.buildProbe(6, false);
    this.buildProbe(5, true);
    this.timings.probe = performance.now() - t1;
  }

  // ===== SECTION: reflection probe for the modern boat =====
  private buildProbe(e: number, skyOnly: boolean): void {
    const gl = this.gl;
    const world = this.getWorld(e);
    const frame = 495;
    this.applyCamera(cameraAt(frame));
    world.setMode('full', e);
    world.update(this.baseCtx(frame));
    world.setProbeMode?.(true, skyOnly);
    const f = riverFrame(boatDistance(frame));
    const cubeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType, generateMipmaps: false });
    const cubeCam = new THREE.CubeCamera(0.5, 4000, cubeRT);
    cubeCam.position.set(f.x, 2.4, f.z);
    cubeCam.update(gl, world.scene);
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromCubemap(cubeRT.texture).texture;
    world.scene.environment = env;
    if (e === 6) this.envProbe = env;
    cubeRT.dispose();
    pmrem.dispose();
    world.setProbeMode?.(false, false);
    world.setMode('full', e);
    gl.setRenderTarget(null);
  }

  // ===== SECTION: camera =====
  private applyCamera(c: CameraState): void {
    const cam = this.camera;
    cam.fov = c.fov;
    cam.position.set(c.px, c.py, c.pz);
    cam.up.set(0, 1, 0);
    cam.lookAt(c.tx, c.ty, c.tz);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.invViewProj.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).invert();
  }

  private baseCtx(frame: number): FrameCtx {
    return {
      frame,
      time: frame / FPS,
      camera: this.camera,
      aerial: aerialBlendAt(frame),
      nextPortal: 0,
      nextTexture: null,
      resolution: [this.width, this.height],
      glitch: glitchAmountAt(frame),
      portalView: false,
    };
  }

  // ===== SECTION: era rendering =====
  /** Worlds are built lazily and cached, so a still only pays for the eras it shows. */
  private getWorld(e: number): EraWorld {
    let w = this.worlds[e];
    if (!w) {
      const t0 = performance.now();
      w = ERA_BUILDERS[e](this.assets, e);
      this.worlds[e] = w;
      this.timings['build' + e] = performance.now() - t0;
    }
    return w;
  }

  private renderEra(e: number, mode: 'full' | 'chunk', ctx: FrameCtx): void {
    const gl = this.gl;
    const world = this.getWorld(e);
    world.setMode(mode, e);
    world.update({ ...ctx, resolution: [this.sceneRT[e].width, this.sceneRT[e].height] });
    gl.setRenderTarget(this.sceneRT[e]);
    gl.setClearColor(0x000000, 1);
    gl.clear(true, true, true);
    gl.render(world.scene, this.camera);
    this.postEra(e, mode === 'full');
  }

  private postEra(e: number, full: boolean): void {
    if (e >= 5) {
      this.postModern(e, e === 6, full);
      return;
    }
    const gl = this.gl;
    const q = this.quad;
    const src = this.sceneRT[e];
    const u = this.eraFinal[e].uniforms;
    u.tColor.value = src.texture;
    u.tDepth.value = src.depthTexture;
    u.uAerial.value = aerialBlendAt(this.currentFrame);
    if (e === 1) {
      u.tBloom.value = this.bloom.render(gl, q, src.texture, src.width, src.height, 0.2, 0.25);
      u.uBloom.value = 0.55;
    } else if (e === 4) {
      u.tBloom.value = this.bloom.render(gl, q, src.texture, src.width, src.height, 0.8, 0.3);
      u.uBloom.value = 0.45;
      const sunDir = this.getWorld(e).sunDir;
      if (sunDir) {
        const cam = this.camera;
        this.tmpVec.copy(cam.position).addScaledVector(sunDir, 1000).project(cam);
        u.uSun.value.set(this.tmpVec.x * 0.5 + 0.5, this.tmpVec.y * 0.5 + 0.5);
        cam.getWorldDirection(this.tmpDir);
        u.uSunFront.value = sunDir.dot(this.tmpDir) > 0.05 ? 1 : 0;
      }
    }
    q.render(gl, this.eraFinal[e], this.finalRT[e]);
  }

  /** 2014 / 2026 chain: AO, mist, depth of field, bloom, filmic grade. quality scales the extras. */
  private postModern(e: number, hi: boolean, full: boolean): void {
    // the aerial chunk pass skips ambient occlusion, mist and depth of field
    const quality = hi && full ? 1 : 0.6;
    const gl = this.gl;
    const q = this.quad;
    const src = this.sceneRT[e];
    const dst = this.finalRT[e];
    const cam = this.camera;
    const aerial = aerialBlendAt(this.currentFrame);

    let color: THREE.Texture = src.texture;
    let depth: THREE.Texture | null = src.depthTexture;
    if (quality > 0.9) {
      const ao = this.aoMat.uniforms;
      ao.tDepth.value = src.depthTexture;
      ao.uProj.value.copy(cam.projectionMatrix);
      ao.uInvProj.value.copy(cam.projectionMatrixInverse);
      q.render(gl, this.aoMat, this.rtAO);
      this.aoBlurMat.uniforms.tSrc.value = this.rtAO.texture;
      q.render(gl, this.aoBlurMat, this.rtAOBlur);

      const cb = this.combineMat.uniforms;
      cb.tColor.value = src.texture;
      cb.tDepth.value = src.depthTexture;
      cb.tAO.value = this.rtAOBlur.texture;
      cb.uCamPos.value.copy(cam.position);
      cb.uDensity.value = 0.0017 + 0.004 * aerial;
      cb.uFogCol.value.setRGB(0.36, 0.34, 0.38).lerp(BACKDROP, aerial);
      cb.uFogSunCol.value.setRGB(1.0, 0.66, 0.36).lerp(BACKDROP, aerial);
      q.render(gl, this.combineMat, this.rtCombine);

      const focus = this.focusDistance();
      const db = this.dofBlurMat.uniforms;
      db.tColor.value = this.rtCombine.texture;
      db.tDepth.value = src.depthTexture;
      db.uFocus.value = focus;
      q.render(gl, this.dofBlurMat, this.rtDofBlur);
      color = this.rtCombine.texture;
    }

    const bloomTex = this.bloom.render(gl, q, color, this.width, this.height, quality > 0.9 ? 1.15 : 1.3, 0.6);
    const fu = this.finalMat.uniforms;
    fu.tColor.value = color;
    fu.tBlur.value = this.rtDofBlur.texture;
    fu.uDof.value = quality > 0.9 ? 1 : 0;
    fu.uFocus.value = this.focusDistance();
    fu.tBloom.value = bloomTex;
    fu.tDepth.value = depth;
    fu.uSeed.value = (this.currentFrame * 7.31) % 97;
    fu.uAerial.value = aerial;
    fu.uAces.value = hi ? 0 : 1;
    fu.uExposure.value = hi ? 1.0 : 0.6;
    q.render(gl, this.finalMat, dst);
  }

  private focusDistance(): number {
    if (this.debugCamera) return this.debugFocus;
    const f = riverFrame(boatDistance(this.currentFrame));
    return Math.hypot(f.x - this.camera.position.x, 1.2 - this.camera.position.y, f.z - this.camera.position.z);
  }
  private currentFrame = 0;
  private debugFocus = 5;

  // ===== SECTION: frame =====
  render(frameIn: number): void {
    const frame = wrapFrame(frameIn);
    this.currentFrame = frame;
    const gl = this.gl;
    const t0 = performance.now();
    this.applyCamera(this.debugCamera ?? cameraAt(frame));
    const biome = biomeBlendAt(frame);
    const cu = this.compositeMat.uniforms;
    cu.uSeed.value = (frame * 3.17) % 89;
    cu.uCamPos.value.copy(this.camera.position);

    if (biome > 0) {
      const ctx = this.baseCtx(frame);
      if (biome < 1) {
        this.renderEra(0, 'chunk', { ...ctx, nextPortal: 1 });
        this.renderEra(6, 'full', { ...ctx, nextPortal: 0, nextTexture: this.finalRT[0].texture });
      } else {
        this.renderEra(6, 'chunk', { ...ctx, nextPortal: 0 });
      }
      for (let k = 0; k < 6; k++) {
        if (biome < 1 && k === 0) continue;
        this.renderEra(k, 'chunk', { ...ctx, nextPortal: (k + 1) % 7 });
      }
      cu.uMode.value = 2;
      cu.uBiome.value = biome;
      cu.uFxaa.value = 1;
      for (let k = 0; k < 7; k++) {
        cu['tE' + k].value = this.finalRT[k].texture;
        cu['tD' + k].value = this.sceneRT[k].depthTexture;
      }
      cu.tScene6.value = this.sceneRT[6].texture;
    } else {
      const wipe = wipeAt(frame);
      const cur = eraIndexAtFrame(frame);
      const a = wipe ? wipe.from : cur;
      const b = wipe ? wipe.to : nextEraIndexAtFrame(frame);
      const ctx = this.baseCtx(frame);
      if (b !== a) this.renderEra(b, 'full', { ...ctx, nextPortal: (b + 1) % 7, portalView: !wipe });
      this.renderEra(a, 'full', { ...ctx, nextPortal: b, nextTexture: b !== a ? this.finalRT[b].texture : null });
      cu.tA.value = this.finalRT[a].texture;
      cu.tSceneA.value = this.sceneRT[a].texture;
      cu.uFxaa.value = a >= 5 || b >= 5 ? 1 : 0;
      if (wipe) {
        const th = ARCH_THETA[wipe.portal];
        const r = 84 + 9 * Math.cos(th);
        cu.uMode.value = 1;
        cu.tB.value = this.finalRT[b].texture;
        cu.uArchPos.value.set(r * Math.cos(th), 0, r * Math.sin(th));
        cu.uArchX.value.set(Math.cos(th), 0, Math.sin(th));
        cu.uArchN.value.set(-Math.sin(th), 0, Math.cos(th));
        cu.uGrow.value = wipe.grow;
        cu.uLifebuoy.value = PORTAL_IS_LIFEBUOY[wipe.portal] ? 1 : 0;
        const ec = EDGE_COLORS[wipe.to];
        cu.uEdgeCol.value.setRGB(ec[0], ec[1], ec[2]);
        cu.uEdgeAmt.value = Math.pow(Math.sin(Math.PI * wipe.t), 0.5);
      } else {
        cu.uMode.value = 0;
      }
    }
    this.quad.render(gl, this.compositeMat, null);
    const t1 = performance.now();
    this.timings.js = t1 - t0;

    // floating 3D year labels (aerial reveal)
    const lo = labelOpacityAt(frame);
    if (lo > 0) {
      this.labels.update(this.camera, lo);
      gl.setRenderTarget(null);
      gl.autoClear = false;
      gl.clearDepth();
      gl.render(this.labels.scene, this.camera);
      gl.autoClear = true;
    }

    // block until the GPU has really finished, so the screenshot always shows this frame
    gl.setRenderTarget(null);
    const ctx = gl.getContext();
    ctx.readPixels(0, 0, 1, 1, ctx.RGBA, ctx.UNSIGNED_BYTE, this.pixel);
    this.timings.gpu = performance.now() - t1;
    this.timings.total = performance.now() - t0;
  }

  dispose(): void {
    this.sceneRT.forEach((r) => r.dispose());
    this.finalRT.forEach((r) => r.dispose());
    [this.rtAO, this.rtAOBlur, this.rtCombine, this.rtDofBlur, this.rtDofMix, this.canonRT].forEach((r) => r.dispose());
    this.bloom.dispose();
    this.envProbe?.dispose();
    this.labels.dispose();
  }
}
