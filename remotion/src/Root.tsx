import React from 'react';
import { Composition } from 'remotion';
import { Reel } from './Reel';
import type { ReelProps } from './types';
import sample from './sample-props.json';

const FPS = 30;

export const RemotionRoot: React.FC = () => (
  <Composition
    id="Reel"
    component={Reel}
    fps={FPS}
    width={1080}
    height={1920}
    durationInFrames={FPS * 30}
    defaultProps={sample as unknown as ReelProps}
    calculateMetadata={({ props }) => ({
      durationInFrames: Math.ceil((props as ReelProps).timeline.duration * FPS),
    })}
  />
);
