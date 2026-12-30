import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { ThreeCanvas } from '@remotion/three';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { useFrame, useThree } from '@react-three/fiber';
import { loadAssets, type Assets } from './engine/assets';
import { Pipeline } from './engine/pipeline';
import { boatDistance, type CameraState } from './timeline';
import { riverFrame } from './engine/river';
import { LIGHTHOUSES } from './engine/layout';
import { Hud } from './hud/Hud';
import { Credit } from './hud/Credit';

// ===== SECTION: film component =====
export type FilmProps = {
  /** Internal render resolution factor (1 = 1920x1080). Only used for quick QC previews. */
  renderScale: number;
  /** QC only: 'stern' renders a close-up of the transom instead of the film camera. */
  debugView?: string;
};

/** Close-up of the stern nameplates (QC only). */
function sternCamera(frame: number): CameraState {
  const f = riverFrame(boatDistance(frame));
  return {
    px: f.x - f.tx * 6.6 + f.nx * 0.9,
    py: 1.05,
    pz: f.z - f.tz * 6.6 + f.nz * 0.9,
    tx: f.x - f.tx * 3.38,
    ty: 0.62,
    tz: f.z - f.tz * 3.38,
    fov: 30,
  };
}

/** Close-up of the lighthouse on the 1990 headland, seen along the river so nothing blocks it (QC only). */
function lighthouseCamera(): CameraState {
  const lh = LIGHTHOUSES[4];
  const d = Math.hypot(lh.x, lh.z);
  const rx = lh.x / d;
  const rz = lh.z / d;
  const tx = -rz;
  const tz = rx;
  return {
    px: lh.x + tx * 26 - rx * 14,
    py: 9,
    pz: lh.z + tz * 26 - rz * 14,
    tx: lh.x,
    ty: 9,
    tz: lh.z,
    fov: 40,
  };
}
const Engine: React.FC<{ assets: Assets; debugView?: string }> = ({ assets, debugView }) => {
  const gl = useThree((s) => s.gl);
  const size = useThree((s) => s.size);
  const dpr = useThree((s) => s.viewport.dpr);
  const frame = useCurrentFrame();
  const pipeline = useMemo(() => {
    const w = Math.max(2, Math.round(size.width * dpr));
    const h = Math.max(2, Math.round(size.height * dpr));
    return new Pipeline(gl, assets, w, h);
  }, [gl, assets, size.width, size.height, dpr]);
  useEffect(() => {
    if (debugView === 'stern') pipeline.debugCamera = sternCamera(frame);
    if (debugView === 'lighthouse') pipeline.debugCamera = lighthouseCamera();
    (window as unknown as { __sbe?: unknown }).__sbe = { timings: pipeline.timings, pipeline };
    return () => {
      pipeline.dispose();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pipeline]);
  const logged = React.useRef(false);
  useFrame(() => {
    pipeline.render(frame);
    if (!logged.current) {
      logged.current = true;
      console.log('SBE timings ' + JSON.stringify(pipeline.timings));
    } else {
      const t = pipeline.timings;
      console.log('SBE frame ' + frame + ' js ' + t.js.toFixed(0) + ' ms, gpu wait ' + t.gpu.toFixed(0) + ' ms, total ' + t.total.toFixed(0) + ' ms');
    }
  }, 1);
  return null;
};

export const Film: React.FC<FilmProps> = ({ renderScale, debugView }) => {
  const { width, height } = useVideoConfig();
  const [assets, setAssets] = useState<Assets | null>(null);
  useEffect(() => {
    let mounted = true;
    loadAssets().then((a) => mounted && setAssets(a));
    return () => {
      mounted = false;
    };
  }, []);
  return (
    <AbsoluteFill style={{ backgroundColor: '#000', overflow: 'hidden' }}>
      {assets ? (
        <ThreeCanvas
          width={width}
          height={height}
          dpr={renderScale}
          flat
          gl={{ antialias: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }}
          camera={{ fov: 47, near: 0.3, far: 6000, position: [0, 5, 0] }}
        >
          <Engine assets={assets} debugView={debugView} />
        </ThreeCanvas>
      ) : null}
      <Hud />
      <Credit />
    </AbsoluteFill>
  );
};
