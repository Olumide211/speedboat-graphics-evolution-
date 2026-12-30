import React, { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { useCurrentFrame, useVideoConfig } from 'remotion';
import { useThree } from '@react-three/fiber';
import { loadAssets, type Assets } from './engine/assets';

// ===== SECTION: M1 asset check =====
// Minimal scene that proves every supplied file loads through staticFile() and renders.
export const AssetCheck: React.FC = () => {
  const frame = useCurrentFrame();
  const { width, height, fps } = useVideoConfig();
  const [assets, setAssets] = useState<Assets | null>(null);
  useEffect(() => {
    let mounted = true;
    loadAssets().then((a) => mounted && setAssets(a));
    return () => {
      mounted = false;
    };
  }, []);
  const decalTexture = useMemo(() => {
    if (!assets) return null;
    const bytes = new Uint8Array(assets.decalPixels.length);
    bytes.set(assets.decalPixels);
    const tex = new THREE.DataTexture(bytes, assets.decalWidth, assets.decalHeight, THREE.RGBAFormat);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.flipY = true;
    tex.needsUpdate = true;
    return tex;
  }, [assets]);
  if (!assets || !decalTexture) return null;
  const angle = (frame / fps) * 0.6;
  return (
    <ThreeCanvas
      width={width}
      height={height}
      dpr={1}
      flat
      gl={{ antialias: true, preserveDrawingBuffer: true }}
      camera={{ fov: 45, near: 0.1, far: 500, position: [Math.sin(angle) * 22, 7, Math.cos(angle) * 22] }}
    >
      <AssetScene assets={assets} decalTexture={decalTexture} frame={frame} />
    </ThreeCanvas>
  );
};

const AssetScene: React.FC<{ assets: Assets; decalTexture: THREE.Texture; frame: number }> = ({ assets, decalTexture, frame }) => {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  useLayoutEffect(() => {
    camera.lookAt(0, 2, 0);
  }, [camera, frame]);
  useEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const env = pmrem.fromEquirectangular(assets.hdr).texture;
    scene.environment = env;
    return () => {
      scene.environment = null;
      env.dispose();
      pmrem.dispose();
    };
  }, [gl, scene, assets]);
  return (
    <>
      <color attach="background" args={['#101418']} />
      <directionalLight position={[10, 20, 8]} intensity={2.2} />
      <hemisphereLight args={['#ffd9b0', '#27404a', 0.8]} />
      <primitive object={assets.boat.scene} position={[0, 0, 0]} />
      <primitive object={assets.lighthouse.scene} position={[-14, 0, -6]} />
      <primitive object={assets.pine.scene} position={[14, 0, -8]} scale={0.6} />
      <primitive object={assets.sailboat.scene} position={[12, -1.85, 8]} />
      <mesh position={[0, 4.4, -4]}>
        <planeGeometry args={[4, 2]} />
        <meshBasicMaterial map={decalTexture} transparent />
      </mesh>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.2, 0]}>
        <circleGeometry args={[60, 64]} />
        <meshStandardMaterial color="#2a5560" roughness={0.25} metalness={0.1} />
      </mesh>
    </>
  );
};
