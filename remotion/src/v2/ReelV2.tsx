import React, { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import { AbsoluteFill, Audio, continueRender, delayRender, interpolate, staticFile, useCurrentFrame, useVideoConfig } from 'remotion';
import { ThreeCanvas } from '@remotion/three';
import { useThree } from '@react-three/fiber';
import { loadKit, type Kit } from './assets';
import { Character3D } from './Character3D';
import { actorPos, computeCamera, type CamState } from './camera';
import { LOCATION_MODELS, LocationView, ROAD_Z } from './locations';
import { Post } from './Post';
import { Rowboat, Ship } from './ship';
import { LOOK, Lighting, Model, Sky, type TimeOfDay } from './world';
import type { Beat, BeatProp, Fx, ReelV2Props, TimedLineV2 } from './types';

const FONT = 'NotoLatin, NotoSinhala, sans-serif';

function useFonts() {
  const [h] = useState(() => delayRender('fonts'));
  useEffect(() => {
    const faces = [
      new FontFace('NotoSinhala', `url(${staticFile('fonts/NotoSansSinhala-Bold.woff2')})`, { weight: '700' }),
      new FontFace('NotoLatin', `url(${staticFile('fonts/NotoSans-ExtraBold.woff2')})`, { weight: '700' }),
    ];
    Promise.all(faces.map((f) => f.load()))
      .then((l) => l.forEach((x) => document.fonts.add(x)))
      .finally(() => continueRender(h));
  }, [h]);
}

function useKit(ids: string[]) {
  const [kit, setKit] = useState<Kit | null>(null);
  const [h] = useState(() => delayRender('models', { timeoutInMilliseconds: 120000 }));
  useEffect(() => {
    loadKit(ids).then((k) => {
      setKit(k);
      continueRender(h);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [h]);
  return kit;
}

// ------------------------------------------------------------------ camera rig with impact shake
const CameraRig: React.FC<{ c: CamState; shake: number; f: number }> = ({ c, shake, f }) => {
  const camera = useThree((s) => s.camera) as THREE.PerspectiveCamera;
  const sx = shake ? Math.sin(f * 91.7) * shake : 0; // flips every frame, deterministic
  const sy = shake ? Math.cos(f * 57.3) * shake * 0.7 : 0;
  camera.position.set(c.pos[0] + sx, c.pos[1] + sy, c.pos[2]);
  camera.up.set(Math.sin(c.roll), Math.cos(c.roll), 0);
  camera.lookAt(c.look[0], c.look[1], c.look[2]);
  camera.fov = c.fov;
  camera.near = 0.1;
  camera.far = 900;
  camera.updateProjectionMatrix();
  return null;
};

// ------------------------------------------------------------------ props (vehicles etc.)
function propTransform(pr: BeatProp, p: number, secs: number, laneZ: number) {
  const z = pr.z ?? laneZ;
  let x = pr.x;
  let y = 0;
  let ry = ((pr.ry ?? 0) * Math.PI) / 180;
  let rz = 0;
  switch (pr.motion) {
    case 'drive_right':
      x = pr.x - 14 + 28 * p;
      ry = Math.PI / 2;
      break;
    case 'drive_left':
      x = pr.x + 14 - 28 * p;
      ry = -Math.PI / 2;
      break;
    case 'crash': {
      const hit = 0.45;
      if (p < hit) x = pr.x - 18 * Math.pow(1 - p / hit, 2) - 0;
      else {
        const k = (p - hit) * 10;
        x = pr.x + Math.sin(Math.min(k, Math.PI)) * 0.3;
        rz = Math.sin(Math.min(k * 2, Math.PI)) * 0.06;
      }
      ry = Math.PI / 2;
      break;
    }
    case 'fall': {
      const k = Math.min(1, secs / 0.6);
      y = 8 * (1 - k * k) + (k >= 1 ? Math.abs(Math.sin((secs - 0.6) * 9)) * Math.exp(-(secs - 0.6) * 4) * 0.6 : 0);
      break;
    }
    case 'bounce':
      y = Math.abs(Math.sin(secs * 5)) * 0.35;
      break;
    case 'spin':
      ry += secs * 3;
      break;
  }
  return { pos: [x, y, z] as [number, number, number], ry, rz };
}

// ------------------------------------------------------------------ emoji fx sprites
const FX_GLYPH: Partial<Record<Fx, string>> = {
  exclaim: '❗',
  question: '❓',
  anger: '💢',
  sweat: '💦',
  sparkle: '✨',
  hearts: '❤️',
  zzz: '💤',
  money: '💸',
  idea: '💡',
};
const spriteCache = new Map<string, THREE.SpriteMaterial>();
function glyphMat(g: string) {
  if (spriteCache.has(g)) return spriteCache.get(g)!;
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const ctx = cv.getContext('2d')!;
  ctx.font = '200px "Noto Color Emoji", "Apple Color Emoji", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(g, 128, 140);
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true });
  spriteCache.set(g, m);
  return m;
}

// ------------------------------------------------------------------ captions (one word at a time)
const BlockCaption: React.FC<{ text: string; t0: number; t: number }> = ({ text, t0, t }) => {
  const s = interpolate((t - t0) * 30, [0, 4], [0.9, 1], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 60, right: 60, top: '68%', textAlign: 'center' }}>
      <span
        style={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 66,
          color: '#ffffff',
          WebkitTextStroke: '10px #000',
          paintOrder: 'stroke fill',
          display: 'inline-block',
          transform: `scale(${s})`,
          textShadow: '0 6px 12px rgba(0,0,0,0.35)',
          lineHeight: 1.35,
        }}
      >
        {text}
      </span>
    </div>
  );
};

const Caption: React.FC<{ line: TimedLineV2 | undefined; t: number; mode?: string }> = ({ line, t, mode = 'word' }) => {
  if (!line || mode === 'off') return null;
  if (line.caption) return <BlockCaption text={line.caption} t0={line.start} t={t} />;
  if (mode === 'line') return <BlockCaption text={line.text} t0={line.start} t={t} />;
  const w = line.words.find((x) => t >= x.start && t < x.end + 0.08) ?? null;
  if (!w) return null;
  const local = (t - w.start) * 30;
  const s = interpolate(local, [0, 3], [0.85, 1], { extrapolateRight: 'clamp' });
  return (
    <div style={{ position: 'absolute', left: 40, right: 40, top: '71%', textAlign: 'center' }}>
      <span
        style={{
          fontFamily: FONT,
          fontWeight: 700,
          fontSize: 96,
          color: '#ffffff',
          WebkitTextStroke: '12px #000',
          paintOrder: 'stroke fill',
          display: 'inline-block',
          transform: `scale(${s})`,
          textShadow: '0 6px 12px rgba(0,0,0,0.35)',
          lineHeight: 1.3,
        }}
      >
        {w.text}
      </span>
    </div>
  );
};

const SpeedLines: React.FC<{ t: number }> = ({ t }) => (
  <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0, opacity: 0.55 }}>
    {Array.from({ length: 46 }).map((_, i) => {
      const a = (i / 46) * Math.PI * 2 + Math.sin(i * 12.9) * 0.05;
      const r0 = 520 + ((i * 97 + t * 900) % 260);
      return <line key={i} x1={540 + Math.cos(a) * r0} y1={960 + Math.sin(a) * r0} x2={540 + Math.cos(a) * 1500} y2={960 + Math.sin(a) * 1500} stroke="#fff" strokeWidth={4 + (i % 3) * 3} />;
    })}
  </svg>
);

const Rain: React.FC<{ t: number }> = ({ t }) => (
  <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0, opacity: 0.35 }}>
    {Array.from({ length: 140 }).map((_, i) => {
      const x = (i * 137.5) % 1080;
      const y = ((i * 263 + t * 2600) % 2100) - 100;
      return <line key={i} x1={x} y1={y} x2={x - 18} y2={y + 70} stroke="#dfe8f5" strokeWidth={3} />;
    })}
  </svg>
);

const Impact: React.FC<{ k: number }> = ({ k }) => (
  <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0, opacity: 1 - k }}>
    <polygon
      points={Array.from({ length: 24 })
        .map((_, i) => {
          const a = (i / 24) * Math.PI * 2;
          const r = (i % 2 ? 160 : 420) * (0.6 + k * 0.8);
          return `${540 + Math.cos(a) * r},${900 + Math.sin(a) * r}`;
        })
        .join(' ')}
      fill="#fff6b0"
      opacity={0.55}
    />
  </svg>
);

const Dashboard: React.FC<{ t: number }> = ({ t }) => (
  <svg width="1080" height="1920" style={{ position: 'absolute', inset: 0 }}>
    <path d="M0 0 H1080 V260 Q540 200 0 260 Z" fill="#141414" />
    <rect x="0" y="0" width="70" height="1920" fill="#161616" />
    <rect x="1010" y="0" width="70" height="1920" fill="#161616" />
    <path d="M0 1420 Q540 1330 1080 1420 V1920 H0 Z" fill="#1d1b1a" />
    <path d="M60 1450 Q540 1380 1020 1450" stroke="#2c2a28" strokeWidth="18" fill="none" />
    <g transform={`translate(540 1700) rotate(${Math.sin(t * 1.3) * 4})`}>
      <circle r="300" fill="none" stroke="#0e0e0e" strokeWidth="60" />
      <rect x="-300" y="-22" width="600" height="44" fill="#0e0e0e" />
      <rect x="-30" y="0" width="60" height="300" fill="#0e0e0e" />
      <circle r="70" fill="#262626" />
    </g>
    <circle cx="300" cy="1480" r="60" fill="#0a0a0a" stroke="#333" strokeWidth="6" />
    <circle cx="780" cy="1480" r="60" fill="#0a0a0a" stroke="#333" strokeWidth="6" />
    <line x1="300" y1="1480" x2={300 + Math.cos(-2 + t * 0.2) * 45} y2={1480 + Math.sin(-2 + t * 0.2) * 45} stroke="#ff5a2a" strokeWidth="6" />
    <line x1="780" y1="1480" x2={780 + Math.cos(-2.4) * 45} y2={1480 + Math.sin(-2.4) * 45} stroke="#ff5a2a" strokeWidth="6" />
  </svg>
);

// ------------------------------------------------------------------ main composition
export const ReelV2: React.FC<ReelV2Props> = ({ story, timeline, watermark }) => {
  useFonts();
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const t = frame / fps;

  const needed = useMemo(() => {
    const ids = new Set<string>();
    story.beats.forEach((b) => {
      LOCATION_MODELS[b.location]?.forEach((m) => ids.add(m));
      b.props?.forEach((p) => ids.add(p.model));
    });
    return [...ids];
  }, [story]);
  const kit = useKit(needed);

  const tb = timeline.beats.find((b) => t >= b.start && t < b.end) ?? timeline.beats[timeline.beats.length - 1];
  const beat: Beat = story.beats[tb.index];
  const dur = Math.max(0.5, tb.end - tb.start);
  const secs = t - tb.start;
  const p = Math.min(1, secs / dur);
  const tod: TimeOfDay = beat.time ?? (beat.location === 'campfire' ? 'night' : 'day');

  const lines = timeline.lines.filter((l) => l.beat === tb.index);
  const cur = lines.find((l) => t >= l.start && t < l.end) ?? null;
  const capLine = timeline.lines.find((l) => t >= l.start - 0.02 && t < l.end + 0.1);
  const speaking = cur && cur.speaker !== 'narrator' ? cur.speaker : null;
  const inWord = cur ? cur.words.some((w) => t >= w.start && t < w.end) : false;

  const cam = computeCamera(beat, p, secs, dur, speaking);
  const fx = new Set(beat.fx ?? []);
  // impact: shake + burst ~45% into a crash beat, else at beat start
  const hasCrash = beat.props?.some((pr) => pr.motion === 'crash');
  const impactAt = hasCrash ? dur * 0.45 : 0.05;
  const sinceImpact = secs - impactAt;
  const impactOn = fx.has('impact') || hasCrash;
  const shake = impactOn && sinceImpact >= 0 && sinceImpact < 0.35 ? 0.25 * (1 - sinceImpact / 0.35) : 0;
  const flash = fx.has('flash') || tb.index === 1 ? interpolate(secs, [0, 0.13], [0.85, 0], { extrapolateRight: 'clamp' }) : 0;
  const laneZ = ROAD_Z[beat.location] ?? -5;
  const fxTarget = beat.actors.find((a) => a.id === (beat.fx_target ?? speaking ?? beat.camera?.target)) ?? beat.actors[0];
  const fxPos = fxTarget ? actorPos(fxTarget, p) : null;
  const glyphs = [...fx].map((f) => FX_GLYPH[f]).filter(Boolean) as string[];
  const pov = beat.camera?.shot === 'pov_drive';

  return (
    <AbsoluteFill style={{ backgroundColor: '#000' }}>
      <Audio src={staticFile(timeline.audio)} />
      {kit && (
        <ThreeCanvas
          width={width}
          height={height}
          shadows
          gl={{ antialias: false, powerPreference: 'high-performance' }}
          camera={{ fov: 40, near: 0.1, far: 900, position: [0, 2, 9] }}
        >
          <CameraRig c={cam} shake={shake} f={frame} />
          <Sky tod={tod} time={t} />
          <Lighting tod={tod} focus={[cam.look[0], 0, cam.look[2]]} cam={cam.pos} />
          <LocationView id={beat.location} kit={kit} tod={tod} t={t} hasActors={beat.actors.length > 0} />
          {(beat.props ?? []).map((pr, i) => {
            const tr = propTransform(pr, p, secs, laneZ);
            return (
              <group key={`${tb.index}-${i}`} position={tr.pos} rotation={[0, tr.ry, tr.rz]}>
                {pr.model === 'ship' ? (
                  <Ship t={t} scale={0.8} />
                ) : pr.model === 'rowboat' ? (
                  <Rowboat t={t} />
                ) : (
                  <Model kit={kit} m={{ id: pr.model, p: [0, 0, 0], tint: pr.tint }} />
                )}
              </group>
            );
          })}
          {!pov &&
            beat.actors.map((a, i) => {
              const c = story.cast[a.id];
              if (!c) return null;
              const pos = actorPos(a, p);
              const moving = a.to_x !== undefined && Math.abs(a.to_x - a.x) > 0.3 && p < 0.98;
              let pose = a.pose ?? 'stand';
              if (moving && pose !== 'run') pose = 'walk';
              const face = moving ? (a.to_x! > a.x ? 'right' : 'left') : a.face ?? 'camera';
              const talk = speaking === a.id && inWord ? 0.25 + Math.abs(Math.sin(t * 17)) * 0.75 : 0;
              return (
                <Character3D
                  key={`${tb.index}-${a.id}`}
                  look={c.look}
                  pose={pose}
                  expr={a.expr ?? 'neutral'}
                  t={secs + i * 0.37}
                  talk={talk}
                  gaze={0}
                  seed={i}
                  position={pos}
                  facing={face}
                  scale={a.scale}
                />
              );
            })}
          {fxPos &&
            glyphs.map((g, i) => {
              const pop = Math.min(1, secs * 6);
              const bob = Math.sin(secs * 5 + i) * 0.05;
              return (
                <sprite
                  key={g}
                  material={glyphMat(g)}
                  position={[fxPos[0] + (i - (glyphs.length - 1) / 2) * 0.4 + 0.3, 1.62 * (fxTarget?.scale ?? 1) + bob, fxPos[2]]}
                  scale={[0.36 * pop, 0.36 * pop, 1]}
                />
              );
            })}
          <Post s={{ focusDistance: cam.focus, blur: cam.blur, bloom: LOOK[tod].bloom, warm: tod === 'golden' ? 0.04 : 0.015, sat: LOOK[tod].sat, contrast: LOOK[tod].contrast, shadowTint: LOOK[tod].shadowTint, highTint: LOOK[tod].highTint }} />
        </ThreeCanvas>
      )}

      {pov && <Dashboard t={secs} />}
      {(fx.has('rain') || tod === 'rain') && <Rain t={t} />}
      {fx.has('speed_lines') && <SpeedLines t={t} />}
      {impactOn && sinceImpact >= 0 && sinceImpact < 0.3 && <Impact k={sinceImpact / 0.3} />}
      <AbsoluteFill style={{ backgroundColor: '#fff', opacity: flash }} />
      <Caption line={capLine} t={t} mode={story.captions} />
      {beat.text_overlay ? (
        <div style={{ position: 'absolute', top: 230, left: 50, right: 50, textAlign: 'center', opacity: interpolate(secs, [0, 0.2], [0, 1], { extrapolateRight: 'clamp' }) }}>
          <span
            style={{
              fontFamily: FONT,
              fontWeight: 700,
              fontSize: 74,
              lineHeight: 1.4,
              background: '#ffdd00',
              color: '#111',
              padding: '10px 26px',
              borderRadius: 18,
              boxDecorationBreak: 'clone',
              WebkitBoxDecorationBreak: 'clone',
            }}
          >
            {beat.text_overlay}
          </span>
        </div>
      ) : null}
      {watermark ? (
        <div style={{ position: 'absolute', bottom: 150, right: 44, fontFamily: FONT, fontWeight: 700, fontSize: 30, color: 'rgba(255,255,255,0.75)', textShadow: '0 2px 6px rgba(0,0,0,0.6)' }}>
          {watermark}
        </div>
      ) : null}
    </AbsoluteFill>
  );
};
