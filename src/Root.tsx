import React from 'react';
import { Composition } from 'remotion';
import { AssetCheck } from './AssetCheck';
import { Film } from './Film';
import { FPS, HEIGHT, WIDTH, DURATION_FRAMES } from './timeline';

export const RemotionRoot: React.FC = () => {
  return (
    <>
      {/* M1 verification composition: loads and shows every supplied asset. */}
      <Composition id="AssetCheck" component={AssetCheck} durationInFrames={30} fps={FPS} width={WIDTH} height={HEIGHT} />
      {/* The film. */}
      <Composition
        id="SpeedboatEvolution"
        component={Film}
        durationInFrames={DURATION_FRAMES}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ renderScale: 1 }}
      />
      {/* QC only: one extra frame so that the virtual loop frame 720 can be rendered. */}
      <Composition
        id="SpeedboatEvolutionLoopCheck"
        component={Film}
        durationInFrames={DURATION_FRAMES + 1}
        fps={FPS}
        width={WIDTH}
        height={HEIGHT}
        defaultProps={{ renderScale: 1 }}
      />
    </>
  );
};
