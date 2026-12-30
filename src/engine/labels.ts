// ===== SECTION: floating 3D year labels of the aerial reveal =====
import * as THREE from 'three';
import { ERA_YEARS } from '../timeline';
import { ARCH_THETA, terrainHeight } from './terrain';
import { radiusAtTheta } from './river';
import { buildText3D } from './geom';

export type LabelScene = {
  scene: THREE.Scene;
  update(camera: THREE.PerspectiveCamera, opacity: number): void;
  dispose(): void;
};

const LABEL_VERT = /* glsl */ `
attribute float aFace;
varying float vFace;
void main() {
  vFace = aFace;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const LABEL_FRAG = /* glsl */ `
uniform float uOpacity;
varying float vFace;
void main() {
  vec3 front = vec3(1.0, 0.93, 0.62);
  vec3 side = vec3(0.32, 0.2, 0.08);
  gl_FragColor = vec4(mix(side, front, vFace), uOpacity);
}`;

const BACK_VERT = /* glsl */ `
void main() {
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;
const BACK_FRAG = /* glsl */ `
uniform float uOpacity;
void main() {
  gl_FragColor = vec4(0.012, 0.014, 0.03, uOpacity * 0.9);
}`;

export function createLabelScene(): LabelScene {
  const scene = new THREE.Scene();
  const material = new THREE.ShaderMaterial({
    uniforms: { uOpacity: { value: 0 } },
    vertexShader: LABEL_VERT,
    fragmentShader: LABEL_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  // dark plate slightly larger than the digits and a little behind them: strong contrast on any terrain
  const backMaterial = new THREE.ShaderMaterial({
    uniforms: { uOpacity: material.uniforms.uOpacity },
    vertexShader: BACK_VERT,
    fragmentShader: BACK_FRAG,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  const meshes: THREE.Mesh[] = [];
  const backs: THREE.Mesh[] = [];
  const plateGeo = new THREE.PlaneGeometry(47, 19);
  const fwd = new THREE.Vector3();
  const tilt = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -0.38);
  for (let k = 0; k < 7; k++) {
    // retro eras: floating above the top of the far canyon wall; 2026: above the island, inside its arc
    const th = k === 6 ? Math.PI * 1.5 : 0.5 * (ARCH_THETA[k] + ARCH_THETA[k + 1]);
    const r = radiusAtTheta(th);
    const rho = k === 6 ? r - 30 : r + 64;
    const y = k === 6 ? 22 : Math.max(8, terrainHeight(th, rho)) + 14;
    const geo = buildText3D(String(ERA_YEARS[k]), 2.0, 2.2);
    const mesh = new THREE.Mesh(geo, material);
    mesh.position.set(rho * Math.cos(th), y, rho * Math.sin(th));
    mesh.frustumCulled = false;
    mesh.renderOrder = 10 + k;
    scene.add(mesh);
    meshes.push(mesh);
    const back = new THREE.Mesh(plateGeo, backMaterial);
    back.frustumCulled = false;
    back.renderOrder = k;
    scene.add(back);
    backs.push(back);
  }
  return {
    scene,
    update(camera: THREE.PerspectiveCamera, opacity: number) {
      material.uniforms.uOpacity.value = opacity;
      camera.getWorldDirection(fwd);
      for (let i = 0; i < meshes.length; i++) {
        meshes[i].quaternion.copy(camera.quaternion).multiply(tilt);
        backs[i].quaternion.copy(meshes[i].quaternion);
        backs[i].position.copy(meshes[i].position).addScaledVector(fwd, 3);
      }
    },
    dispose() {
      meshes.forEach((m) => m.geometry.dispose());
      plateGeo.dispose();
      material.dispose();
      backMaterial.dispose();
    },
  };
}
