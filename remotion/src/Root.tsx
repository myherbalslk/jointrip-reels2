import React from 'react';
import { Composition } from 'remotion';
import { CastSheet } from './v2/CastSheet';
import { ReelV2 } from './v2/ReelV2';
import type { ReelV2Props } from './v2/types';
import sampleV2 from './v2/sample-v2.json';

const FPS = 30;

export const RemotionRoot: React.FC = () => (
  <>
    <Composition
      id="ReelV2"
      component={ReelV2}
      fps={FPS}
      width={1080}
      height={1920}
      durationInFrames={FPS * 30}
      defaultProps={sampleV2 as unknown as ReelV2Props}
      calculateMetadata={({ props }) => ({ durationInFrames: Math.ceil((props as ReelV2Props).timeline.duration * FPS) })}
    />
    <Composition id="CastSheet" component={CastSheet} fps={FPS} width={1080} height={1080} durationInFrames={60} />
  </>
);
