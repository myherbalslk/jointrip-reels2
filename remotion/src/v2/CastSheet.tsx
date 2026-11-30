import React, { useEffect, useRef } from 'react';
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from 'remotion';
import { drawCharacter, H, W, type Expression, type Look, type Pose } from './toon';

const SAMPLES: { look: Look; pose: Pose; expr: Expression }[] = [
  { look: { shirt: '#2e86de', pants: '#34495e', hat: 'cap', hatColor: '#e74c3c', hair: 'short' }, pose: 'stand', expr: 'neutral' },
  { look: { shirt: '#f6e58d', pants: '#6d4c41', hat: 'police', hatColor: '#6d4c41', facial: 'mustache', sunglasses: false, glasses: true, build: 1.2 }, pose: 'point', expr: 'furious' },
  { look: { shirt: '#ff6b81', pants: '#ffffff', hair: 'long', bottom: 'skirt', pattern: 'dots', pattern2: '#fff' }, pose: 'phone', expr: 'happy' },
  { look: { shirt: '#ffffff', pants: '#1e3799', bottom: 'sarong', hair: 'bald', facial: 'mustache', hairColor: '#555', build: 1.15 }, pose: 'hands_hips', expr: 'smug' },
  { look: { shirt: '#20bf6b', pants: '#2d3436', hair: 'bun', glasses: true, backpack: '#e67e22' }, pose: 'walk', expr: 'worried' },
  { look: { shirt: '#a55eea', pants: '#222', hat: 'headscarf', hatColor: '#00a8a8', bottom: 'dress' }, pose: 'shrug', expr: 'confused' },
  { look: { shirt: '#eb3b5a', pants: '#2c3e50', hat: 'straw', pattern: 'checks', pattern2: '#7a1f2e' }, pose: 'run', expr: 'shock' },
  { look: { shirt: '#3dc1d3', pants: '#2c2c54', hair: 'curly', bottom: 'shorts' }, pose: 'celebrate', expr: 'laugh' },
];

const Cell: React.FC<{ i: number }> = ({ i }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  useEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    const s = SAMPLES[i];
    drawCharacter(ctx, { ...s, t: frame / fps, talk: 0, gaze: 0.3, seed: i });
  }, [frame, fps, i]);
  return <canvas ref={ref} width={W} height={H} style={{ width: 270, height: 540 }} />;
};

export const CastSheet: React.FC = () => (
  <AbsoluteFill style={{ background: '#9fd3f5', flexDirection: 'row', flexWrap: 'wrap', alignContent: 'flex-start' }}>
    {SAMPLES.map((_, i) => (
      <Cell key={i} i={i} />
    ))}
  </AbsoluteFill>
);
