// ===== SECTION: fullscreen passes and era post-processing =====
import * as THREE from 'three';
import { HASH_GLSL } from './era';

// ===== SECTION: helpers =====
export const FS_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`;

export function makePass(fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: FS_VERT,
    fragmentShader,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  });
}

export class FSQuad {
  private mesh: THREE.Mesh;
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  constructor() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial());
    this.mesh.frustumCulled = false;
  }
  render(gl: THREE.WebGLRenderer, material: THREE.Material, target: THREE.WebGLRenderTarget | null): void {
    this.mesh.material = material;
    gl.setRenderTarget(target);
    gl.render(this.mesh, this.camera);
  }
}

export const COMMON_GLSL = /* glsl */ `
${HASH_GLSL}
vec3 worldPos(sampler2D depthTex, vec2 uv, mat4 invViewProj) {
  float d = texture2D(depthTex, uv).x;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 w = invViewProj * c;
  return w.xyz / w.w;
}
vec3 farPoint(vec2 uv, mat4 invViewProj) {
  vec4 w = invViewProj * vec4(uv * 2.0 - 1.0, 1.0, 1.0);
  return w.xyz / w.w;
}`;

// ===== SECTION: tone mapping (three.js AgX and ACES, MIT) =====
export const TONEMAP_GLSL = /* glsl */ `
const mat3 LINEAR_REC2020_TO_LINEAR_SRGB = mat3(
  vec3(1.6605, -0.1246, -0.0182),
  vec3(-0.5876, 1.1329, -0.1006),
  vec3(-0.0728, -0.0083, 1.1187));
const mat3 LINEAR_SRGB_TO_LINEAR_REC2020 = mat3(
  vec3(0.6274, 0.0691, 0.0164),
  vec3(0.3293, 0.9195, 0.0880),
  vec3(0.0433, 0.0113, 0.8956));
vec3 agxDefaultContrastApprox(vec3 x) {
  vec3 x2 = x * x;
  vec3 x4 = x2 * x2;
  return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232;
}
vec3 agx(vec3 color) {
  const mat3 AgXInsetMatrix = mat3(
    vec3(0.856627153315983, 0.137318972929847, 0.11189821299995),
    vec3(0.0951212405381588, 0.761241990602591, 0.0767994186031903),
    vec3(0.0482516061458583, 0.101439036467562, 0.811302368396859));
  const mat3 AgXOutsetMatrix = mat3(
    vec3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826),
    vec3(-0.11060664309660323, 1.157823702216272, -0.11060664309660294),
    vec3(-0.016493938717834573, -0.016493938717834257, 1.2519364065950405));
  const float AgxMinEv = -12.47393;
  const float AgxMaxEv = 4.026069;
  color = LINEAR_SRGB_TO_LINEAR_REC2020 * color;
  color = AgXInsetMatrix * color;
  color = max(color, 1e-10);
  color = log2(color);
  color = (color - AgxMinEv) / (AgxMaxEv - AgxMinEv);
  color = clamp(color, 0.0, 1.0);
  color = agxDefaultContrastApprox(color);
  color = AgXOutsetMatrix * color;
  color = pow(max(vec3(0.0), color), vec3(2.2));
  color = LINEAR_REC2020_TO_LINEAR_SRGB * color;
  return clamp(color, 0.0, 1.0);
}
vec3 aces(vec3 color) {
  const mat3 ACESInputMat = mat3(
    vec3(0.59719, 0.07600, 0.02840),
    vec3(0.35458, 0.90834, 0.13383),
    vec3(0.04823, 0.01566, 0.83777));
  const mat3 ACESOutputMat = mat3(
    vec3(1.60475, -0.10208, -0.00327),
    vec3(-0.53108, 1.10813, -0.07276),
    vec3(-0.07367, -0.00605, 1.07602));
  color *= 1.0 / 0.6;
  color = ACESInputMat * color;
  vec3 a = color * (color + 0.0245786) - 0.000090537;
  vec3 b = color * (0.983729 * color + 0.4329510) + 0.238081;
  color = a / b;
  color = ACESOutputMat * color;
  return clamp(color, 0.0, 1.0);
}`;

// ===== SECTION: bloom =====
const BLOOM_DOWN = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
uniform float uThreshold;
uniform float uKnee;
uniform float uFirst;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb
         + texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  if (uFirst > 0.5) {
    float br = max(c.r, max(c.g, c.b));
    float soft = clamp(br - uThreshold + uKnee, 0.0, 2.0 * uKnee);
    soft = soft * soft / (4.0 * uKnee + 1e-4);
    c *= max(soft, br - uThreshold) / max(br, 1e-4);
    c = min(c, vec3(20.0));
  }
  gl_FragColor = vec4(c, 1.0);
}`;
const BLOOM_UP = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec3 s = texture2D(tSrc, vUv).rgb * 4.0;
  s += (texture2D(tSrc, vUv + uTexel * vec2(1.0, 0.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 0.0)).rgb
      + texture2D(tSrc, vUv + uTexel * vec2(0.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(0.0, -1.0)).rgb) * 2.0;
  s += texture2D(tSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb
     + texture2D(tSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb;
  gl_FragColor = vec4(s / 16.0, 1.0);
}`;

export class Bloom {
  private levels: THREE.WebGLRenderTarget[] = [];
  private down: THREE.ShaderMaterial;
  private up: THREE.ShaderMaterial;
  constructor(width: number, height: number, levelCount = 4) {
    let w = Math.max(2, Math.round(width / 2));
    let h = Math.max(2, Math.round(height / 2));
    for (let i = 0; i < levelCount; i++) {
      const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
      this.levels.push(rt);
      w = Math.max(2, Math.round(w / 2));
      h = Math.max(2, Math.round(h / 2));
    }
    this.down = makePass(BLOOM_DOWN, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uThreshold: { value: 1 }, uKnee: { value: 0.5 }, uFirst: { value: 0 } });
    this.up = makePass(BLOOM_UP, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
    this.up.blending = THREE.AdditiveBlending;
    this.up.transparent = true;
  }
  /** Returns the accumulated bloom texture (half resolution). */
  render(gl: THREE.WebGLRenderer, quad: FSQuad, source: THREE.Texture, sourceW: number, sourceH: number, threshold: number, knee: number): THREE.Texture {
    let src = source;
    let sw = sourceW;
    let sh = sourceH;
    for (let i = 0; i < this.levels.length; i++) {
      const u = this.down.uniforms;
      u.tSrc.value = src;
      u.uTexel.value.set(1 / sw, 1 / sh);
      u.uThreshold.value = threshold;
      u.uKnee.value = knee;
      u.uFirst.value = i === 0 ? 1 : 0;
      quad.render(gl, this.down, this.levels[i]);
      src = this.levels[i].texture;
      sw = this.levels[i].width;
      sh = this.levels[i].height;
    }
    const prevAuto = gl.autoClear;
    gl.autoClear = false;
    for (let i = this.levels.length - 1; i > 0; i--) {
      const u = this.up.uniforms;
      u.tSrc.value = this.levels[i].texture;
      u.uTexel.value.set(1 / this.levels[i].width, 1 / this.levels[i].height);
      quad.render(gl, this.up, this.levels[i - 1]);
    }
    gl.autoClear = prevAuto;
    return this.levels[0].texture;
  }
  dispose(): void {
    this.levels.forEach((l) => l.dispose());
    this.down.dispose();
    this.up.dispose();
  }
}

// ===== SECTION: 2026 chain: ambient occlusion, mist, depth of field, grade =====
export const AO_FRAG = /* glsl */ `
uniform sampler2D tDepth;
uniform mat4 uProj;
uniform mat4 uInvProj;
uniform float uRadius;
uniform float uIntensity;
uniform float uAspect;
varying vec2 vUv;
${HASH_GLSL}
vec3 viewPos(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 c = vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  vec4 v = uInvProj * c;
  return v.xyz / v.w;
}
void main() {
  float d0 = texture2D(tDepth, vUv).x;
  if (d0 >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = viewPos(vUv);
  float ruv = uRadius * uProj[1][1] * 0.5 / max(-p.z, 0.5);
  ruv = min(ruv, 0.06);
  float ang = hash12(gl_FragCoord.xy) * 6.2831853;
  float occ = 0.0;
  for (int i = 0; i < 8; i++) {
    float a = ang + float(i) * 2.39996;
    float rr = ruv * sqrt((float(i) + 0.5) / 8.0);
    vec3 q = viewPos(vUv + vec2(cos(a) * rr / uAspect, sin(a) * rr));
    vec3 dv = q - p;
    float d2 = dot(dv, dv);
    float nv = dot(dv, normalize(p)) / sqrt(d2 + 1e-4);
    occ += max(nv - 0.1, 0.0) * step(d2, uRadius * uRadius * 6.0);
  }
  float ao = clamp(1.0 - occ * uIntensity / 8.0, 0.0, 1.0);
  gl_FragColor = vec4(ao, ao, ao, 1.0);
}`;

export const AO_BLUR_FRAG = /* glsl */ `
uniform sampler2D tSrc;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  float s = 0.0;
  for (int j = -2; j <= 1; j++) {
    for (int i = -2; i <= 1; i++) {
      s += texture2D(tSrc, vUv + (vec2(float(i), float(j)) + 0.5) * uTexel).r;
    }
  }
  gl_FragColor = vec4(vec3(s / 16.0), 1.0);
}`;

/** Applies ambient occlusion and the analytic height mist (world-space fog with sun in-scatter). */
export const COMBINE_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform sampler2D tAO;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uSunDir;
uniform vec3 uFogCol;
uniform vec3 uFogSunCol;
uniform float uDensity;
uniform float uFalloff;
uniform float uMist;
varying vec2 vUv;
${COMMON_GLSL}
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  float depth = texture2D(tDepth, vUv).x;
  if (depth < 0.99999) {
    col *= mix(1.0, texture2D(tAO, vUv).r, 0.85);
    vec3 wp = worldPos(tDepth, vUv, uInvViewProj);
    vec3 rd = wp - uCamPos;
    float t = length(rd);
    rd /= t;
    float a = uFalloff * rd.y * t;
    float f = abs(a) < 1e-3 ? 1.0 : (1.0 - exp(-a)) / a;
    float fog = 1.0 - exp(-t * uDensity * exp(-max(uCamPos.y, 0.0) * uFalloff) * f);
    float sunAmt = pow(max(dot(rd, uSunDir), 0.0), 5.0);
    col = mix(col, mix(uFogCol, uFogSunCol, sunAmt), fog * uMist);
  }
  gl_FragColor = vec4(col, 1.0);
}`;

/** Half-resolution CoC-weighted disc blur: writes rgb = blurred colour, a = circle of confusion. */
export const DOF_BLUR_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uRange;
uniform float uMaxCoc;
uniform float uAspect;
varying vec2 vUv;
float dist(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  return (uNear * uFar) / (uFar - d * (uFar - uNear));
}
float coc(float dz) {
  return clamp((dz - uFocus) / uRange, 0.0, 1.0);
}
void main() {
  float c0 = coc(dist(vUv));
  vec3 acc = vec3(0.0);
  float wsum = 0.0;
  for (int i = 0; i < 12; i++) {
    float a = float(i) * 2.39996;
    float r = sqrt((float(i) + 0.5) / 12.0);
    vec2 uv = vUv + vec2(cos(a) / uAspect, sin(a)) * r * uMaxCoc;
    float c = coc(dist(uv));
    float w = 0.08 + c;
    acc += texture2D(tColor, uv).rgb * w;
    wsum += w;
  }
  gl_FragColor = vec4(acc / wsum, c0);
}`;

export const DOF_MIX_FRAG = /* glsl */ `
uniform sampler2D tSharp;
uniform sampler2D tBlur;
uniform sampler2D tDepth;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uRange;
varying vec2 vUv;
void main() {
  vec3 sharp = texture2D(tSharp, vUv).rgb;
  float d = texture2D(tDepth, vUv).x;
  float dz = (uNear * uFar) / (uFar - d * (uFar - uNear));
  float c = clamp((dz - uFocus) / uRange, 0.0, 1.0);
  gl_FragColor = vec4(mix(sharp, texture2D(tBlur, vUv).rgb, smoothstep(0.08, 0.7, c)), 1.0);
}`;

/** Final grade of the 2026 era: bloom, exposure, AgX, look, aerial fade, vignette, grain. */
export const FINAL_2026_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tBlur;
uniform sampler2D tBloom;
uniform sampler2D tDepth;
uniform mat4 uInvViewProj;
uniform float uNear;
uniform float uFar;
uniform float uFocus;
uniform float uRange;
uniform float uDof;
uniform float uExposure;
uniform float uBloom;
uniform float uVignette;
uniform float uGrain;
uniform float uSeed;
uniform float uAerial;
uniform float uAces;
uniform vec3 uBackdrop;
varying vec2 vUv;
${COMMON_GLSL}
${TONEMAP_GLSL}
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
  if (uDof > 0.5) {
    // depth of field: blend towards the half-resolution blur by the circle of confusion
    float dz = (uNear * uFar) / (uFar - texture2D(tDepth, vUv).x * (uFar - uNear));
    float coc = clamp((dz - uFocus) / uRange, 0.0, 1.0);
    col = mix(col, texture2D(tBlur, vUv).rgb, smoothstep(0.08, 0.7, coc));
  }
  col += texture2D(tBloom, vUv).rgb * uBloom;
  float l;
  if (uAces > 0.5) {
    // 2014: plain filmic curve, no extra look
    col = aces(col * uExposure);
    l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, 1.05);
  } else {
    // 2026: AgX with a little more contrast and saturation than the neutral base
    col = agx(col * uExposure);
    l = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(vec3(l), col, 1.28);
    col = pow(max(col, 0.0), vec3(1.28));
  }
  if (uAerial > 0.0) {
    float depth = texture2D(tDepth, vUv).x;
    if (depth < 0.99999) {
      vec3 wp = worldPos(tDepth, vUv, uInvViewProj);
      col = mix(col, uBackdrop, smoothstep(140.0, 310.0, length(wp.xz)) * uAerial);
    }
  }
  vec2 c = vUv - 0.5;
  col *= 1.0 - uVignette * smoothstep(0.3, 0.95, length(c * vec2(1.0, 0.8)) * 1.3);
  col += (hash12(gl_FragCoord.xy + uSeed) - 0.5) * uGrain * (1.0 - 0.6 * l);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;

// ===== SECTION: final compositor (portal wipes, aerial biomes, sRGB encode) =====
export const COMPOSITE_FRAG = /* glsl */ `
uniform sampler2D tA;
uniform sampler2D tB;
uniform sampler2D tSceneA;
uniform sampler2D tE0;
uniform sampler2D tE1;
uniform sampler2D tE2;
uniform sampler2D tE3;
uniform sampler2D tE4;
uniform sampler2D tE5;
uniform sampler2D tE6;
uniform sampler2D tScene6;
uniform sampler2D tD0;
uniform sampler2D tD1;
uniform sampler2D tD2;
uniform sampler2D tD3;
uniform sampler2D tD4;
uniform sampler2D tD5;
uniform sampler2D tD6;
uniform int uMode;
uniform vec2 uRes;
uniform float uSeed;
uniform mat4 uInvViewProj;
uniform vec3 uCamPos;
uniform vec3 uArchPos;
uniform vec3 uArchX;
uniform vec3 uArchN;
uniform float uGrow;
uniform float uLifebuoy;
uniform vec3 uEdgeCol;
uniform float uEdgeAmt;
uniform float uBiome;
uniform float uFxaa;
uniform float uArchTheta[7];
uniform vec3 uBackdrop;
varying vec2 vUv;
${COMMON_GLSL}
float sdfOpening(vec2 q) {
  if (uLifebuoy > 0.5) return length(q - vec2(0.0, 9.9)) - 6.9;
  float d = max(abs(q.x) - 11.0, -1.2 - q.y);
  if (q.y > 11.5) {
    vec2 e = vec2(q.x / 11.0, (q.y - 11.5) / 8.5);
    d = max(d, (length(e) - 1.0) * 8.5);
  }
  return d;
}
vec3 backdrop(vec2 uv) {
  vec2 c = uv - vec2(0.5, 0.56);
  float v = dot(c, c);
  return uBackdrop * (1.7 - 1.3 * v);
}
vec3 eraColor(int k) {
  if (k == 0) return textureLod(tE0, vUv, 0.0).rgb;
  if (k == 1) return textureLod(tE1, vUv, 0.0).rgb;
  if (k == 2) return textureLod(tE2, vUv, 0.0).rgb;
  if (k == 3) return textureLod(tE3, vUv, 0.0).rgb;
  if (k == 4) return textureLod(tE4, vUv, 0.0).rgb;
  return textureLod(tE5, vUv, 0.0).rgb;
}
// FXAA on the finished (tone-mapped) era image: lets the modern eras render without MSAA
vec3 fxaa(sampler2D tex, vec2 uv) {
  vec2 px = 1.0 / uRes;
  vec3 rgbM = texture2D(tex, uv).rgb;
  float lNW = dot(texture2D(tex, uv + vec2(-1.0, -1.0) * px).rgb, vec3(0.299, 0.587, 0.114));
  float lNE = dot(texture2D(tex, uv + vec2(1.0, -1.0) * px).rgb, vec3(0.299, 0.587, 0.114));
  float lSW = dot(texture2D(tex, uv + vec2(-1.0, 1.0) * px).rgb, vec3(0.299, 0.587, 0.114));
  float lSE = dot(texture2D(tex, uv + vec2(1.0, 1.0) * px).rgb, vec3(0.299, 0.587, 0.114));
  float lM = dot(rgbM, vec3(0.299, 0.587, 0.114));
  float lMin = min(lM, min(min(lNW, lNE), min(lSW, lSE)));
  float lMax = max(lM, max(max(lNW, lNE), max(lSW, lSE)));
  if (lMax - lMin < max(0.02, lMax * 0.08)) return rgbM;
  vec2 dir = vec2(-((lNW + lNE) - (lSW + lSE)), (lNW + lSW) - (lNE + lSE));
  float dirReduce = max((lNW + lNE + lSW + lSE) * 0.03125, 0.0078125);
  float rcp = 1.0 / (min(abs(dir.x), abs(dir.y)) + dirReduce);
  dir = clamp(dir * rcp, -8.0, 8.0) * px;
  vec3 a = 0.5 * (texture2D(tex, uv + dir * (1.0 / 3.0 - 0.5)).rgb + texture2D(tex, uv + dir * (2.0 / 3.0 - 0.5)).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(tex, uv + dir * -0.5).rgb + texture2D(tex, uv + dir * 0.5).rgb);
  float lB = dot(b, vec3(0.299, 0.587, 0.114));
  return (lB < lMin || lB > lMax) ? a : b;
}
vec3 eraTex(sampler2D tex, vec2 uv) {
  return uFxaa > 0.5 ? fxaa(tex, uv) : texture2D(tex, uv).rgb;
}
vec3 withMembrane(vec3 post, vec4 raw) {
  float flag = 1.0 - smoothstep(0.25, 0.6, raw.a);
  return mix(post, raw.rgb, flag);
}
void main() {
  vec3 col;
  if (uMode == 0) {
    col = withMembrane(eraTex(tA, vUv), texture2D(tSceneA, vUv));
  } else if (uMode == 1) {
    vec3 a = withMembrane(eraTex(tA, vUv), texture2D(tSceneA, vUv));
    vec3 b = eraTex(tB, vUv);
    vec3 far = farPoint(vUv, uInvViewProj);
    vec3 rd = normalize(far - uCamPos);
    float camSide = dot(uCamPos - uArchPos, uArchN);
    float denom = dot(rd, uArchN);
    float d = 1e3;
    if (camSide > 0.0) d = -1e3;
    else if (denom > 1e-4) {
      float t = dot(uArchPos - uCamPos, uArchN) / denom;
      vec3 X = uCamPos + rd * t;
      d = sdfOpening(vec2(dot(X - uArchPos, uArchX), X.y - uArchPos.y));
    }
    float edge = uGrow - d;
    float mask = smoothstep(-0.06, 0.06, edge);
    col = mix(a, b, mask);
    float band = exp(-pow(edge / 0.3, 2.0)) * uEdgeAmt;
    col = mix(col, uEdgeCol, clamp(band * 0.85, 0.0, 1.0));
  } else {
    // Every era renders only its own sector, so the era whose depth buffer is nearest at this
    // pixel is the era that drew it. This keeps arches, lighthouses and trees with their own era
    // even where they overlap a neighbouring sector in screen space.
    float dmin = 1.0;
    int k = 6;
    float d;
    d = textureLod(tD0, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 0; }
    d = textureLod(tD1, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 1; }
    d = textureLod(tD2, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 2; }
    d = textureLod(tD3, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 3; }
    d = textureLod(tD4, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 4; }
    d = textureLod(tD5, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 5; }
    d = textureLod(tD6, vUv, 0.0).x; if (d < dmin) { dmin = d; k = 6; }
    if (dmin >= 0.99999) {
      col = backdrop(vUv);
    } else {
      vec3 modern = withMembrane(eraTex(tE6, vUv), texture2D(tScene6, vUv));
      col = k == 6 ? modern : mix(modern, eraColor(k), uBiome);
    }
  }
  col = max(col, 0.0);
  vec3 s = mix(col * 12.92, 1.055 * pow(col, vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), col));
  s += (hash12(gl_FragCoord.xy + uSeed) - 0.5) / 255.0;
  gl_FragColor = vec4(s, 1.0);
}`;

// ===== SECTION: final pass of the retro eras =====
export const ERA_FINAL_FRAG = /* glsl */ `
uniform sampler2D tColor;
uniform sampler2D tBloom;
uniform sampler2D tDepth;
uniform mat4 uInvViewProj;
uniform float uAerial;
uniform vec3 uBackdrop;
uniform float uBloom;
uniform vec2 uSun;
uniform float uSunFront;
varying vec2 vUv;
${COMMON_GLSL}
float bayer4(vec2 p) {
  int x = int(mod(p.x, 4.0));
  int y = int(mod(p.y, 4.0));
  int i = x + y * 4;
  float m[16] = float[16](0.0, 8.0, 2.0, 10.0, 12.0, 4.0, 14.0, 6.0, 3.0, 11.0, 1.0, 9.0, 15.0, 7.0, 13.0, 5.0);
  return (m[i] + 0.5) / 16.0 - 0.5;
}
void main() {
  vec3 col = texture2D(tColor, vUv).rgb;
#if defined(ERA_1976)
  // very light scanlines
  col *= mod(floor(gl_FragCoord.y), 3.0) < 1.0 ? 0.9 : 1.0;
#elif defined(ERA_1983)
  col += texture2D(tBloom, vUv).rgb * uBloom;
#elif defined(ERA_1990) || defined(ERA_1997)
  // quantised colour with ordered dithering, done in display space like a 15/16-bit framebuffer
  vec3 g = pow(max(col, 0.0), vec3(1.0 / 2.2));
  #ifdef ERA_1990
    float levels = 15.0;
    float amp = 1.0;
  #else
    float levels = 31.0;
    float amp = 0.8;
  #endif
  g = floor(g * levels + 0.5 + bayer4(gl_FragCoord.xy) * amp) / levels;
  col = pow(g, vec3(2.2));
#elif defined(ERA_2004)
  col += texture2D(tBloom, vUv).rgb * uBloom;
  // lens flare from the big sun: streak, glow and three ghosts
  float vis = uSunFront * step(0.99999, texture2D(tDepth, uSun).x);
  vec2 d = vUv - uSun;
  float streak = exp(-abs(d.y) * 90.0) * exp(-abs(d.x) * 2.2) * 0.5;
  float glow = exp(-dot(d, d) * 18.0) * 0.45;
  vec2 c = vec2(0.5);
  vec2 g1 = vUv - (uSun + (c - uSun) * 0.45);
  vec2 g2 = vUv - (uSun + (c - uSun) * 1.25);
  vec2 g3 = vUv - (uSun + (c - uSun) * 1.9);
  float ghosts = exp(-dot(g1, g1) * 420.0) * 0.2 + exp(-dot(g2, g2) * 180.0) * 0.1 + exp(-dot(g3, g3) * 900.0) * 0.18;
  col += (vec3(1.0, 0.72, 0.42) * (streak + glow) + vec3(0.6, 0.8, 1.0) * ghosts) * vis;
#endif
  if (uAerial > 0.0) {
    float depth = texture2D(tDepth, vUv).x;
    if (depth < 0.99999) {
      vec3 wp = worldPos(tDepth, vUv, uInvViewProj);
      col = mix(col, uBackdrop, smoothstep(140.0, 310.0, length(wp.xz)) * uAerial);
    }
  }
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}`;
