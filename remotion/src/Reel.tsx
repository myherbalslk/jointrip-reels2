import React, { useEffect, useState } from 'react';
import {
  AbsoluteFill,
  Audio,
  continueRender,
  delayRender,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { Character, CAST } from './three/Character';
import { SetView } from './three/Sets';
import type { Actor, CharacterId, ReelProps, Scene, TimedLine } from './types';
import { PhoneOverlay } from './PhoneOverlay';

const BRAND = '#00b37e';
const FONT = 'NotoLatin, NotoSinhala, sans-serif';

const POS: Record<NonNullable<Actor['pos']>, number> = {
  far_left: -2.0,
  left: -1.05,
  center: 0,
  right: 1.05,
  far_right: 2.0,
};

const SPEAKER_COLOR: Record<CharacterId, string> = {
  kasun: '#6fb6ff',
  nethmi: '#ff8fb5',
  saman: '#ffd65a',
  dilini: '#7ee39b',
  ravi: '#ff8a7a',
  narrator: '#ffffff',
};

function useSinhalaFont() {
  const [handle] = useState(() => delayRender('font'));
  useEffect(() => {
    const faces = [
      new FontFace('NotoSinhala', `url(${staticFile('fonts/NotoSansSinhala-Bold.woff2')})`, { weight: '700' }),
      new FontFace('NotoLatin', `url(${staticFile('fonts/NotoSans-ExtraBold.woff2')})`, { weight: '700' }),
    ];
    Promise.all(faces.map((f) => f.load()))
      .then((loaded) => {
        loaded.forEach((l) => document.fonts.add(l));
        continueRender(handle);
      })
      .catch((e) => {
        console.warn('font failed', e);
        continueRender(handle);
      });
  }, [handle]);
}

function actorX(actors: Actor[], a: Actor, i: number) {
  if (a.pos) return POS[a.pos];
  const n = actors.length;
  const spacing = n >= 4 ? 1.3 : 1.5;
  return (i - (n - 1) / 2) * spacing;
}

// ---------------------------------------------------------------- camera
type Shot = { pos: [number, number, number]; look: [number, number, number] };

const CameraRig: React.FC<{ shot: Shot }> = ({ shot }) => {
  const camera = useThree((s) => s.camera);
  camera.position.set(...shot.pos);
  camera.lookAt(...shot.look);
  camera.updateProjectionMatrix();
  return null;
};

function computeShot(scene: Scene, lineIdx: number, sceneT: number, lineT: number, lineDur: number): Shot {
  const cam = scene.camera ?? 'auto';
  const actors = scene.actors;
  const push = Math.min(1, lineT / Math.max(0.5, lineDur));
  const wide: Shot = { pos: [0, 2.3, 9.5 - sceneT * 0.25], look: [0, 1.3, -1] };
  const speaker = scene.lines[lineIdx]?.speaker;
  const si = actors.findIndex((a) => a.id === speaker);

  const close = (i: number, side: number): Shot => {
    const x = actorX(actors, actors[i], i);
    return { pos: [x + side * 0.9, 1.75, 3.6 - push * 0.6], look: [x, 1.45, 0] };
  };

  switch (cam) {
    case 'wide':
      return wide;
    case 'orbit': {
      const a = sceneT * 0.25;
      return { pos: [Math.sin(a) * 8, 2.6, Math.cos(a) * 8], look: [0, 1.2, 0] };
    }
    case 'dolly_in':
      return { pos: [0, 2 - sceneT * 0.05, 10 - sceneT * 1.1], look: [0, 1.3, 0] };
    case 'low_angle':
      return { pos: [0.5, 0.5, 6 - sceneT * 0.2], look: [0, 1.8, 0] };
    case 'closeup':
      return si >= 0 ? close(si, 0) : close(0, 0);
    case 'auto':
    default:
      if (scene.set === 'phone_app') return { pos: [0, 2.2, 7 - sceneT * 0.2], look: [0, 1.4, -2] };
      if (si >= 0 && actors.length > 1) return close(si, lineIdx % 2 === 0 ? 1 : -1);
      if (si >= 0) return { pos: [0.6, 1.9, 5 - push * 0.8], look: [actorX(actors, actors[si], si), 1.3, 0] };
      return lineIdx % 2 === 0 ? wide : { pos: [-3, 1.6, 7 - push], look: [0, 1.3, -1] };
  }
}

// ---------------------------------------------------------------- captions
function chunks(text: string, size = 3) {
  const words = text.split(/\s+/).filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i < words.length; i += size) out.push(words.slice(i, i + size).join(' '));
  return out.length ? out : [''];
}

const Caption: React.FC<{ line: TimedLine; t: number; fps: number; top?: string }> = ({ line, t, fps, top = '61%' }) => {
  const parts = chunks(line.text);
  const total = parts.reduce((s, p) => s + p.length, 0) || 1;
  const dur = line.end - line.start;
  let acc = 0;
  let idx = parts.length - 1;
  for (let i = 0; i < parts.length; i++) {
    acc += parts[i].length;
    if ((t - line.start) / dur < acc / total) {
      idx = i;
      break;
    }
  }
  // pop animation per chunk
  let chunkStart = line.start;
  for (let i = 0, a = 0; i < idx; i++) {
    a += parts[i].length;
    chunkStart = line.start + (a / total) * dur;
  }
  const local = Math.max(0, (t - chunkStart) * fps);
  const scale = spring({ frame: local, fps, config: { damping: 12, stiffness: 220 }, from: 0.7, to: 1 });
  const color = SPEAKER_COLOR[line.speaker];
  const name = line.speaker === 'narrator' ? '' : CAST[line.speaker as Exclude<CharacterId, 'narrator'>]?.name;
  return (
    <div style={{ position: 'absolute', left: 50, right: 50, top, textAlign: 'center' }}>
      {name ? (
        <div
          style={{
            display: 'inline-block',
            background: color,
            color: '#111',
            fontFamily: FONT,
            fontWeight: 800,
            fontSize: 34,
            padding: '6px 22px',
            borderRadius: 30,
            marginBottom: 14,
          }}
        >
          {name}
        </div>
      ) : null}
      <div
        style={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 78,
          lineHeight: 1.35,
          color: '#fff',
          transform: `scale(${scale})`,
          WebkitTextStroke: '10px #000',
          paintOrder: 'stroke fill',
          textShadow: '0 6px 0 rgba(0,0,0,0.35)',
        }}
      >
        {parts[idx]}
      </div>
    </div>
  );
};

// ---------------------------------------------------------------- main
export const Reel: React.FC<ReelProps> = ({ story, timeline }) => {
  useSinhalaFont();
  const frame = useCurrentFrame();
  const { fps, width, height, durationInFrames } = useVideoConfig();
  const t = frame / fps;

  const inEnd = t >= timeline.end_card_start;
  const ts = timeline.scenes.find((s) => t >= s.start && t < s.end) ?? timeline.scenes[timeline.scenes.length - 1];
  const scene = story.scenes[ts.index];
  const sceneT = t - ts.start;
  const sceneFrame = Math.round(sceneT * fps);

  const sceneLines = timeline.lines.filter((l) => l.scene === ts.index);
  const cur =
    sceneLines.find((l) => t >= l.start && t < l.end) ??
    [...sceneLines].reverse().find((l) => t >= l.start) ??
    sceneLines[0];
  const speaking = cur && t >= cur.start && t < cur.end ? cur.speaker : null;
  const lineIdx = cur ? cur.line : 0;
  const shot = computeShot(scene, lineIdx, sceneT, cur ? t - cur.start : 0, cur ? cur.end - cur.start : 1);

  const hookOpacity = interpolate(t, [0, 0.15, 2.3, 2.6], [0, 1, 1, 0], { extrapolateRight: 'clamp' });
  const hookScale = spring({ frame, fps, config: { damping: 9 }, from: 0.4, to: 1 });
  const flash = interpolate(sceneT, [0, 0.12], [0.6, 0], { extrapolateRight: 'clamp' });

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <Audio src={staticFile(timeline.audio)} />
      {timeline.music ? <Audio src={staticFile(timeline.music)} volume={0.1} loop /> : null}

      {!inEnd && (
        <ThreeCanvas width={width} height={height} camera={{ fov: 55, near: 0.1, far: 200, position: [0, 2, 9] }}>
          <CameraRig shot={shot} />
          <SetView set={scene.set} tod={scene.time_of_day ?? 'day'} frame={sceneFrame} />
          {scene.set !== 'phone_app' || scene.actors.length
            ? scene.actors.map((a, i) => (
                <Character
                  key={a.id + i}
                  id={a.id as Exclude<CharacterId, 'narrator'>}
                  frame={sceneFrame}
                  fps={fps}
                  action={a.action ?? 'idle'}
                  talking={speaking === a.id}
                  position={[actorX(scene.actors, a, i), 0, scene.set === 'phone_app' ? -2.5 : 0]}
                  facing={speaking && speaking !== a.id ? (actorX(scene.actors, a, i) < 0 ? 0.35 : -0.35) : 0}
                  seed={i}
                />
              ))
            : null}
        </ThreeCanvas>
      )}

      {/* scene-cut flash */}
      {!inEnd && <AbsoluteFill style={{ backgroundColor: '#fff', opacity: flash }} />}

      {!inEnd && scene.set === 'phone_app' && scene.phone && <PhoneOverlay phone={scene.phone} t={sceneT} fps={fps} font={FONT} />}

      {/* hook */}
      {t < 2.6 && (
        <div
          style={{
            position: 'absolute',
            top: 210,
            left: 60,
            right: 60,
            textAlign: 'center',
            opacity: hookOpacity,
            transform: `scale(${hookScale}) rotate(-2deg)`,
          }}
        >
          <span
            style={{
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: 84,
              lineHeight: 1.4,
              background: '#ffdd00',
              color: '#111',
              padding: '10px 28px',
              borderRadius: 18,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
            }}
          >
            {story.hook_text}
          </span>
        </div>
      )}

      {/* emoji */}
      {!inEnd && scene.emoji && sceneT > 0.3 && (
        <div
          style={{
            position: 'absolute',
            top: 470,
            right: 70,
            fontSize: 130,
            transform: `scale(${spring({ frame: sceneFrame - 9, fps, config: { damping: 8 } })}) rotate(${Math.sin(t * 4) * 10}deg)`,
          }}
        >
          {scene.emoji}
        </div>
      )}

      {!inEnd && cur && t >= cur.start && t < cur.end + 0.25 && <Caption line={cur} t={Math.min(t, cur.end - 0.001)} fps={fps} top={scene.set === 'phone_app' ? '76%' : '61%'} />}

      {/* watermark */}
      {!inEnd && (
        <div
          style={{
            position: 'absolute',
            top: 70,
            left: 50,
            fontFamily: FONT,
            fontWeight: 900,
            fontSize: 40,
            color: '#fff',
            background: 'rgba(0,0,0,0.55)',
            padding: '8px 20px',
            borderRadius: 14,
          }}
        >
          <span style={{ color: BRAND }}>Join</span>Trip.lk
        </div>
      )}

      {/* progress bar */}
      <div style={{ position: 'absolute', bottom: 0, left: 0, height: 12, width: `${(frame / durationInFrames) * 100}%`, background: BRAND }} />

      {inEnd && <EndCard story={story} t={t - timeline.end_card_start} fps={fps} />}
    </AbsoluteFill>
  );
};

const EndCard: React.FC<{ story: ReelProps['story']; t: number; fps: number }> = ({ story, t, fps }) => {
  const s = spring({ frame: t * fps, fps, config: { damping: 10 } });
  return (
    <AbsoluteFill
      style={{
        background: `linear-gradient(160deg, #003d2b, ${BRAND})`,
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: 70,
      }}
    >
      <div style={{ transform: `scale(${s})` }}>
        <div style={{ fontSize: 150 }}>🚐</div>
        <div style={{ fontFamily: FONT, fontWeight: 900, fontSize: 120, color: '#fff' }}>
          <span style={{ color: '#ffdd00' }}>Join</span>Trip.lk
        </div>
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 64, color: '#fff', marginTop: 40, lineHeight: 1.45 }}>
          {story.end_card?.line1 ?? 'තනියම ගියත් තනි නෑ'}
        </div>
        {story.end_card?.line2 ? (
          <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 50, color: '#d9fff0', marginTop: 24, lineHeight: 1.45 }}>
            {story.end_card.line2}
          </div>
        ) : null}
        <div
          style={{
            marginTop: 60,
            display: 'inline-block',
            background: '#fff',
            color: '#003d2b',
            fontFamily: FONT,
            fontWeight: 700,
            fontSize: 48,
            padding: '16px 40px',
            borderRadius: 60,
          }}
        >
          Follow කරන්න 👉
        </div>
      </div>
    </AbsoluteFill>
  );
};
