import React from 'react';
import type { Action, CharacterId } from '../types';

// Chibi-style 3D characters built from primitives (no external models needed,
// so rendering works offline on any CI runner).

export interface Look {
  name: string;
  skin: string;
  shirt: string;
  pants: string;
  hair: string;
  hairStyle: 'short' | 'long' | 'bun' | 'cap' | 'bald_mustache';
  accessory?: 'glasses' | 'phone' | 'bag' | 'none';
  height: number;
}

export const CAST: Record<Exclude<CharacterId, 'narrator'>, Look> = {
  kasun: { name: 'Kasun', skin: '#b07a52', shirt: '#2f80ed', pants: '#2d3142', hair: '#1b1b1b', hairStyle: 'short', accessory: 'bag', height: 1.0 },
  nethmi: { name: 'Nethmi', skin: '#c48a60', shirt: '#ff5d8f', pants: '#f2f2f2', hair: '#20120a', hairStyle: 'long', accessory: 'phone', height: 0.95 },
  saman: { name: 'Saman Aiya', skin: '#8d5a3b', shirt: '#f2c94c', pants: '#4f4f4f', hair: '#2b2b2b', hairStyle: 'bald_mustache', accessory: 'none', height: 1.05 },
  dilini: { name: 'Dilini', skin: '#a8714d', shirt: '#27ae60', pants: '#34495e', hair: '#140c06', hairStyle: 'bun', accessory: 'glasses', height: 0.93 },
  ravi: { name: 'Ravi', skin: '#9c6644', shirt: '#eb5757', pants: '#1f3a5f', hair: '#111', hairStyle: 'cap', accessory: 'none', height: 1.02 },
};

interface Props {
  id: Exclude<CharacterId, 'narrator'>;
  frame: number; // frame relative to scene start
  fps: number;
  action: Action;
  talking: boolean;
  position: [number, number, number];
  facing?: number; // y rotation
  seed?: number;
}

const Mat: React.FC<{ color: string; rough?: number }> = ({ color, rough = 0.7 }) => (
  <meshStandardMaterial color={color} roughness={rough} metalness={0} />
);

export const Character: React.FC<Props> = ({ id, frame, fps, action, talking, position, facing = 0, seed = 0 }) => {
  const look = CAST[id];
  const t = frame / fps + seed * 1.37;

  // --- base motion values ---
  let bodyY = Math.sin(t * 2.2) * 0.015; // breathing
  let bodyRotZ = 0;
  let bodyRotX = 0;
  let headRotX = 0;
  let headRotZ = Math.sin(t * 0.9) * 0.04;
  let armLz = 0.25; // left arm swing outwards
  let armRz = -0.25;
  let armLx = 0;
  let armRx = 0;
  let legL = 0;
  let legR = 0;
  let x = 0;
  let eyeScale = 1;
  let mouthOpen = talking ? 0.25 + Math.abs(Math.sin(t * 16)) * 0.75 : 0.12;
  let eyesClosed = false;

  switch (action) {
    case 'wave':
      armRz = -2.6 + Math.sin(t * 10) * 0.35;
      break;
    case 'jump': {
      const p = Math.abs(Math.sin(t * 4));
      bodyY = p * 0.45;
      armLz = 1.2 + p;
      armRz = -1.2 - p;
      break;
    }
    case 'laugh':
      bodyRotZ = Math.sin(t * 14) * 0.08;
      headRotX = -0.25;
      mouthOpen = 0.8 + Math.abs(Math.sin(t * 14)) * 0.4;
      eyesClosed = true;
      armLz = 0.6;
      armRz = -0.6;
      break;
    case 'shock':
      eyeScale = 1.6;
      armLz = 2.4;
      armRz = -2.4;
      mouthOpen = 1.2;
      bodyY = Math.min(1, frame / 6) * 0.1;
      break;
    case 'dance':
      bodyRotZ = Math.sin(t * 6) * 0.2;
      bodyY = Math.abs(Math.sin(t * 6)) * 0.12;
      armLz = 1.6 + Math.sin(t * 6) * 0.8;
      armRz = -1.6 + Math.sin(t * 6) * 0.8;
      legL = Math.sin(t * 6) * 0.3;
      legR = -Math.sin(t * 6) * 0.3;
      break;
    case 'walk':
    case 'run': {
      const speed = action === 'run' ? 12 : 7;
      legL = Math.sin(t * speed) * 0.6;
      legR = -legL;
      armLx = -legL;
      armRx = legL;
      bodyY = Math.abs(Math.sin(t * speed)) * 0.05;
      x = ((frame / fps) * (action === 'run' ? 1.4 : 0.6)) % 3 - 1.5;
      break;
    }
    case 'selfie':
      armRz = -2.0;
      armRx = -0.8;
      headRotZ = 0.2;
      break;
    case 'facepalm':
      armRz = -2.2;
      armRx = -1.4;
      headRotX = 0.35;
      eyesClosed = true;
      break;
    case 'sleep':
      headRotZ = 0.45;
      headRotX = 0.3;
      eyesClosed = true;
      mouthOpen = 0.15;
      bodyY = Math.sin(t * 1.5) * 0.02;
      break;
    case 'talk':
    case 'idle':
    default:
      if (talking) {
        // gesture a bit while talking
        armRz = -0.4 - Math.abs(Math.sin(t * 3)) * 0.5;
        bodyRotX = Math.sin(t * 3) * 0.03;
      }
  }

  // blink every ~3s
  const blink = (t % 3.1) < 0.12;
  const eyeH = eyesClosed || blink ? 0.12 : 1;

  const s = look.height;

  return (
    <group position={[position[0] + x, position[1], position[2]]} rotation={[0, facing, 0]} scale={[s, s, s]}>
      {/* blob shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, 0]}>
        <circleGeometry args={[0.42, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.22} />
      </mesh>
      <group position={[0, bodyY, 0]} rotation={[bodyRotX, 0, bodyRotZ]}>
        {/* legs */}
        <group position={[-0.13, 0.55, 0]} rotation={[legL, 0, 0]}>
          <mesh position={[0, -0.25, 0]}>
            <capsuleGeometry args={[0.09, 0.32, 6, 12]} />
            <Mat color={look.pants} />
          </mesh>
          <mesh position={[0, -0.5, 0.05]}>
            <boxGeometry args={[0.17, 0.08, 0.26]} />
            <Mat color="#222" />
          </mesh>
        </group>
        <group position={[0.13, 0.55, 0]} rotation={[legR, 0, 0]}>
          <mesh position={[0, -0.25, 0]}>
            <capsuleGeometry args={[0.09, 0.32, 6, 12]} />
            <Mat color={look.pants} />
          </mesh>
          <mesh position={[0, -0.5, 0.05]}>
            <boxGeometry args={[0.17, 0.08, 0.26]} />
            <Mat color="#222" />
          </mesh>
        </group>
        {/* torso */}
        <mesh position={[0, 0.85, 0]}>
          <capsuleGeometry args={[0.26, 0.32, 8, 16]} />
          <Mat color={look.shirt} />
        </mesh>
        {/* bag */}
        {look.accessory === 'bag' && (
          <mesh position={[0, 0.9, -0.28]}>
            <boxGeometry args={[0.4, 0.45, 0.18]} />
            <Mat color="#e67e22" />
          </mesh>
        )}
        {/* arms */}
        <group position={[-0.3, 1.08, 0]} rotation={[armLx, 0, -armLz]}>
          <mesh position={[0, -0.22, 0]}>
            <capsuleGeometry args={[0.075, 0.3, 6, 12]} />
            <Mat color={look.shirt} />
          </mesh>
          <mesh position={[0, -0.44, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <Mat color={look.skin} />
          </mesh>
        </group>
        <group position={[0.3, 1.08, 0]} rotation={[armRx, 0, -armRz]}>
          <mesh position={[0, -0.22, 0]}>
            <capsuleGeometry args={[0.075, 0.3, 6, 12]} />
            <Mat color={look.shirt} />
          </mesh>
          <mesh position={[0, -0.44, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <Mat color={look.skin} />
          </mesh>
          {(look.accessory === 'phone' || action === 'selfie') && (
            <mesh position={[0, -0.52, 0.05]}>
              <boxGeometry args={[0.12, 0.22, 0.02]} />
              <Mat color="#111" rough={0.2} />
            </mesh>
          )}
        </group>
        {/* head */}
        <group position={[0, 1.55, 0]} rotation={[headRotX, 0, headRotZ]}>
          <mesh>
            <sphereGeometry args={[0.42, 32, 32]} />
            <Mat color={look.skin} rough={0.6} />
          </mesh>
          {/* ears */}
          <mesh position={[-0.41, 0, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <Mat color={look.skin} />
          </mesh>
          <mesh position={[0.41, 0, 0]}>
            <sphereGeometry args={[0.08, 12, 12]} />
            <Mat color={look.skin} />
          </mesh>
          {/* eyes */}
          {[-0.14, 0.14].map((ex) => (
            <group key={ex} position={[ex, 0.05, 0.37]} scale={[eyeScale, eyeScale * eyeH, eyeScale]}>
              <mesh>
                <sphereGeometry args={[0.085, 16, 16]} />
                <meshStandardMaterial color="#fff" roughness={0.3} />
              </mesh>
              <mesh position={[0, 0, 0.06]}>
                <sphereGeometry args={[0.05, 16, 16]} />
                <meshStandardMaterial color="#1a1a1a" roughness={0.2} />
              </mesh>
              <mesh position={[0.02, 0.02, 0.1]}>
                <sphereGeometry args={[0.015, 8, 8]} />
                <meshBasicMaterial color="#fff" />
              </mesh>
            </group>
          ))}
          {/* brows */}
          {[-0.14, 0.14].map((ex) => (
            <mesh key={'b' + ex} position={[ex, 0.19 + (action === 'shock' ? 0.06 : 0), 0.37]} rotation={[0, 0, ex > 0 ? -0.1 : 0.1]}>
              <boxGeometry args={[0.13, 0.025, 0.02]} />
              <Mat color={look.hair} />
            </mesh>
          ))}
          {/* glasses */}
          {look.accessory === 'glasses' &&
            [-0.14, 0.14].map((ex) => (
              <mesh key={'g' + ex} position={[ex, 0.05, 0.43]}>
                <torusGeometry args={[0.1, 0.015, 8, 24]} />
                <Mat color="#222" />
              </mesh>
            ))}
          {/* cheeks */}
          {[-0.24, 0.24].map((ex) => (
            <mesh key={'c' + ex} position={[ex, -0.08, 0.33]}>
              <sphereGeometry args={[0.05, 12, 12]} />
              <meshStandardMaterial color="#e07a7a" transparent opacity={0.5} />
            </mesh>
          ))}
          {/* mouth */}
          <mesh position={[0, -0.16, 0.39]} scale={[1, Math.max(0.15, mouthOpen), 1]}>
            <sphereGeometry args={[0.06, 16, 16]} />
            <meshStandardMaterial color="#5a1a1a" />
          </mesh>
          {/* hair */}
          <Hair look={look} />
        </group>
      </group>
    </group>
  );
};

const Hair: React.FC<{ look: Look }> = ({ look }) => {
  const c = look.hair;
  switch (look.hairStyle) {
    case 'short':
      return (
        <mesh position={[0, 0.12, -0.02]} scale={[1.04, 0.8, 1.04]}>
          <sphereGeometry args={[0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
          <Mat color={c} />
        </mesh>
      );
    case 'long':
      return (
        <group>
          <mesh position={[0, 0.1, -0.02]} scale={[1.07, 0.9, 1.07]}>
            <sphereGeometry args={[0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Mat color={c} />
          </mesh>
          <mesh position={[0, -0.25, -0.18]}>
            <capsuleGeometry args={[0.36, 0.4, 8, 16]} />
            <Mat color={c} />
          </mesh>
        </group>
      );
    case 'bun':
      return (
        <group>
          <mesh position={[0, 0.1, -0.02]} scale={[1.05, 0.85, 1.05]}>
            <sphereGeometry args={[0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Mat color={c} />
          </mesh>
          <mesh position={[0, 0.42, -0.15]}>
            <sphereGeometry args={[0.16, 16, 16]} />
            <Mat color={c} />
          </mesh>
        </group>
      );
    case 'cap':
      return (
        <group>
          <mesh position={[0, 0.14, 0]} scale={[1.06, 0.75, 1.06]}>
            <sphereGeometry args={[0.42, 32, 16, 0, Math.PI * 2, 0, Math.PI / 2]} />
            <Mat color="#1f3a5f" />
          </mesh>
          <mesh position={[0, 0.18, 0.38]} rotation={[0.25, 0, 0]}>
            <boxGeometry args={[0.5, 0.03, 0.3]} />
            <Mat color="#1f3a5f" />
          </mesh>
        </group>
      );
    case 'bald_mustache':
      return (
        <group>
          <mesh position={[0, 0.02, -0.08]} scale={[1.05, 0.55, 1.0]}>
            <sphereGeometry args={[0.42, 32, 16, Math.PI * 0.15, Math.PI * 1.7, Math.PI / 3, Math.PI / 3]} />
            <Mat color={c} />
          </mesh>
          <mesh position={[0, -0.09, 0.4]} scale={[1, 0.4, 0.5]}>
            <sphereGeometry args={[0.12, 16, 16]} />
            <Mat color={c} />
          </mesh>
        </group>
      );
  }
};
