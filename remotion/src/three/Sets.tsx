import React, { useLayoutEffect, useMemo } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { SetId, TimeOfDay } from '../types';

// Sri Lanka themed low-poly sets. All procedural – no downloads.

const rand = (seed: number) => {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

const M: React.FC<{ c: string; r?: number; e?: string; ei?: number }> = ({ c, r = 0.85, e, ei }) => (
  <meshStandardMaterial color={c} roughness={r} emissive={e ?? '#000'} emissiveIntensity={ei ?? 0} flatShading />
);

export const SKY: Record<TimeOfDay, { sky: string; fog: string; sun: string; sunI: number; amb: number; hemiG: string }> = {
  day: { sky: '#7ec8f2', fog: '#bfe3f7', sun: '#fff4e0', sunI: 2.4, amb: 0.9, hemiG: '#6a8f3a' },
  sunset: { sky: '#f59e6b', fog: '#f7c39b', sun: '#ffb070', sunI: 2.0, amb: 0.7, hemiG: '#5b4a3a' },
  night: { sky: '#0d1630', fog: '#16213e', sun: '#8fa8ff', sunI: 0.9, amb: 0.75, hemiG: '#1a1a2e' },
};

// background + fog must live on the scene itself (not on a nested group)
export const SceneBg: React.FC<{ color: string; fog?: string }> = ({ color, fog }) => {
  const scene = useThree((st) => st.scene);
  useLayoutEffect(() => {
    scene.background = new THREE.Color(color);
    scene.fog = fog ? new THREE.Fog(fog, 18, 60) : null;
  }, [scene, color, fog]);
  return null;
};

export const Lights: React.FC<{ tod: TimeOfDay; bg?: string }> = ({ tod, bg }) => {
  const s = SKY[tod];
  return (
    <>
      <SceneBg color={bg ?? s.sky} fog={bg ? undefined : s.fog} />
      <hemisphereLight args={[s.sky, s.hemiG, s.amb]} />
      <directionalLight position={[6, 10, 6]} intensity={s.sunI} color={s.sun} />
      <ambientLight intensity={0.25} />
    </>
  );
};

const Ground: React.FC<{ color: string }> = ({ color }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, 0]}>
    <planeGeometry args={[200, 200]} />
    <M c={color} />
  </mesh>
);

export const PalmTree: React.FC<{ p: [number, number, number]; s?: number; lean?: number }> = ({ p, s = 1, lean = 0.15 }) => (
  <group position={p} scale={s} rotation={[0, 0, lean]}>
    <mesh position={[0, 1.6, 0]}>
      <cylinderGeometry args={[0.08, 0.14, 3.2, 7]} />
      <M c="#8b5a2b" />
    </mesh>
    {Array.from({ length: 7 }).map((_, i) => (
      <mesh key={i} position={[0, 3.2, 0]} rotation={[0.9, (i / 7) * Math.PI * 2, 0]}>
        <coneGeometry args={[0.25, 1.8, 4]} />
        <M c="#2e8b3a" />
      </mesh>
    ))}
  </group>
);

export const Tree: React.FC<{ p: [number, number, number]; s?: number; c?: string }> = ({ p, s = 1, c = '#3f8f3f' }) => (
  <group position={p} scale={s}>
    <mesh position={[0, 0.6, 0]}>
      <cylinderGeometry args={[0.1, 0.15, 1.2, 6]} />
      <M c="#6b4226" />
    </mesh>
    <mesh position={[0, 1.6, 0]}>
      <icosahedronGeometry args={[0.8, 0]} />
      <M c={c} />
    </mesh>
  </group>
);

const Hills: React.FC<{ seed: number; color: string; z: number; count?: number; scale?: number }> = ({ seed, color, z, count = 9, scale = 1 }) => {
  const items = useMemo(() => {
    const r = rand(seed);
    return Array.from({ length: count }).map((_, i) => ({
      x: (i - count / 2) * 7 + r() * 3,
      h: (4 + r() * 6) * scale,
      w: (4 + r() * 3) * scale,
    }));
  }, [seed, count, scale]);
  return (
    <group position={[0, 0, z]}>
      {items.map((h, i) => (
        <mesh key={i} position={[h.x, h.h / 2 - 0.5, 0]}>
          <coneGeometry args={[h.w, h.h, 6]} />
          <M c={color} />
        </mesh>
      ))}
    </group>
  );
};

export const Van: React.FC<{ p: [number, number, number]; frame: number; moving?: boolean; color?: string }> = ({ p, frame, moving = false, color = '#ffffff' }) => {
  const wheelRot = moving ? -frame * 0.3 : 0;
  const bounce = moving ? Math.sin(frame * 0.5) * 0.02 : 0;
  return (
    <group position={[p[0], p[1] + bounce, p[2]]}>
      <mesh position={[0, 0.85, 0]}>
        <boxGeometry args={[3.2, 1.2, 1.5]} />
        <M c={color} r={0.4} />
      </mesh>
      <mesh position={[1.25, 0.6, 0]}>
        <boxGeometry args={[0.8, 0.7, 1.48]} />
        <M c={color} r={0.4} />
      </mesh>
      {/* windows */}
      {[-1.0, -0.2, 0.6].map((x) => (
        <mesh key={x} position={[x, 1.05, 0.76]}>
          <boxGeometry args={[0.65, 0.45, 0.02]} />
          <M c="#2b4a6b" r={0.1} />
        </mesh>
      ))}
      {/* JoinTrip stripe */}
      <mesh position={[0, 0.55, 0.76]}>
        <boxGeometry args={[3.1, 0.12, 0.02]} />
        <M c="#00b37e" />
      </mesh>
      {[-1.0, 1.1].map((x) =>
        [-0.72, 0.72].map((z) => (
          <mesh key={`${x}${z}`} position={[x, 0.3, z]} rotation={[Math.PI / 2, wheelRot, 0]}>
            <cylinderGeometry args={[0.3, 0.3, 0.2, 14]} />
            <M c="#1d1d1d" />
          </mesh>
        )),
      )}
    </group>
  );
};

const TukTuk: React.FC<{ p: [number, number, number] }> = ({ p }) => (
  <group position={p} rotation={[0, -0.6, 0]}>
    <mesh position={[0, 0.7, 0]}>
      <boxGeometry args={[1.2, 0.9, 1.0]} />
      <M c="#d62828" r={0.4} />
    </mesh>
    <mesh position={[0, 1.3, 0]}>
      <boxGeometry args={[1.3, 0.12, 1.1]} />
      <M c="#111" />
    </mesh>
    {[[-0.45, -0.5], [-0.45, 0.5], [0.6, 0]].map(([x, z], i) => (
      <mesh key={i} position={[x, 0.22, z]} rotation={[Math.PI / 2, 0, 0]}>
        <cylinderGeometry args={[0.22, 0.22, 0.15, 12]} />
        <M c="#1d1d1d" />
      </mesh>
    ))}
  </group>
);

const Stars: React.FC = () => {
  const geo = useMemo(() => {
    const r = rand(7);
    const pts: number[] = [];
    for (let i = 0; i < 400; i++) pts.push((r() - 0.5) * 120, 8 + r() * 40, -30 - r() * 30);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  }, []);
  return (
    <points geometry={geo}>
      <pointsMaterial color="#ffffff" size={0.25} sizeAttenuation />
    </points>
  );
};

const Sun: React.FC<{ tod: TimeOfDay }> = ({ tod }) => (
  <mesh position={[8, tod === 'sunset' ? 4 : 18, -45]}>
    <sphereGeometry args={[tod === 'night' ? 1.6 : 3, 24, 24]} />
    <meshBasicMaterial color={tod === 'night' ? '#f4f1de' : tod === 'sunset' ? '#ff7b3a' : '#fff6c9'} fog={false} />
  </mesh>
);

// --------------------------------------------------------------- sets

export const SetView: React.FC<{ set: SetId; tod: TimeOfDay; frame: number }> = ({ set, tod, frame }) => {
  const sky = (
    <>
      <Lights tod={tod} />
      {tod === 'night' ? <Stars /> : null}
      <Sun tod={tod} />
    </>
  );
  switch (set) {
    case 'road_van':
      return (
        <group>
          {sky}
          <Ground color="#5f9e3a" />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.01, -3]}>
            <planeGeometry args={[200, 3.2]} />
            <M c="#454545" />
          </mesh>
          {Array.from({ length: 30 }).map((_, i) => (
            <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-40 + i * 3, 0.02, -3]}>
              <planeGeometry args={[1.2, 0.12]} />
              <meshBasicMaterial color="#f5f5f5" />
            </mesh>
          ))}
          <Van p={[0.5, 0, -3]} frame={frame} />
          <Tree p={[-5, 0, -7]} s={1.4} />
          <Tree p={[6, 0, -8]} s={1.7} c="#2f7d32" />
          <PalmTree p={[-7.5, 0, -5]} s={1.1} />
          <Hills seed={3} color="#4c8a3a" z={-22} />
          <Hills seed={9} color="#3a6f45" z={-35} scale={1.6} />
        </group>
      );
    case 'mountain_view':
      return (
        <group>
          {sky}
          <Ground color="#4f9a3f" />
          {/* tea bush rows */}
          {Array.from({ length: 7 }).map((_, row) =>
            Array.from({ length: 16 }).map((_, i) => (
              <mesh key={`${row}-${i}`} position={[-12 + i * 1.6 + (row % 2) * 0.8, 0.3, -5 - row * 1.7]}>
                <sphereGeometry args={[0.55, 7, 5]} />
                <M c={row % 2 ? '#2f7d32' : '#3d8b3d'} />
              </mesh>
            )),
          )}
          <Hills seed={5} color="#3f7f45" z={-20} scale={1.3} />
          <Hills seed={11} color="#5d8f86" z={-34} scale={2} />
          {/* mist */}
          <mesh position={[0, 3, -26]}>
            <planeGeometry args={[120, 6]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={tod === 'night' ? 0.05 : 0.35} />
          </mesh>
          <Tree p={[-6, 0, -2]} s={1.3} />
        </group>
      );
    case 'beach': {
      const wave = Math.sin(frame * 0.06) * 0.15;
      return (
        <group>
          {sky}
          <Ground color="#f1d9a0" />
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03 + wave * 0.1, -12 + wave]}>
            <planeGeometry args={[200, 14]} />
            <meshStandardMaterial color={tod === 'night' ? '#123' : '#1aa3c9'} roughness={0.2} metalness={0.1} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, -5.1 + wave]}>
            <planeGeometry args={[200, 0.4]} />
            <meshBasicMaterial color="#ffffff" transparent opacity={0.8} />
          </mesh>
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, -40]}>
            <planeGeometry args={[300, 40]} />
            <meshStandardMaterial color={tod === 'night' ? '#0b1a2a' : '#1488b0'} roughness={0.3} />
          </mesh>
          <PalmTree p={[-4.5, 0, -1.5]} s={1.2} lean={0.25} />
          <PalmTree p={[5, 0, -2.5]} s={1.4} lean={-0.2} />
          <PalmTree p={[-7, 0, -4]} s={1.0} lean={0.1} />
          {/* fishing boat (oruwa) */}
          <group position={[7, 0.2, -8 + wave]}>
            <mesh>
              <boxGeometry args={[3, 0.4, 0.6]} />
              <M c="#f2a541" />
            </mesh>
            <mesh position={[0, 0, 1.0]}>
              <boxGeometry args={[2.5, 0.15, 0.15]} />
              <M c="#6b4226" />
            </mesh>
            <mesh position={[0, 1.2, 0]}>
              <coneGeometry args={[0.8, 2, 3]} />
              <M c="#f4f1de" />
            </mesh>
          </group>
        </group>
      );
    }
    case 'train_bridge': {
      const trainX = ((frame * 0.12) % 60) - 30;
      return (
        <group>
          {sky}
          <Ground color="#3f8a3a" />
          <group position={[0, 0, -12]}>
            {/* arched bridge */}
            <mesh position={[0, 5, 0]}>
              <boxGeometry args={[30, 0.8, 1.6]} />
              <M c="#b07a52" />
            </mesh>
            {Array.from({ length: 9 }).map((_, i) => (
              <mesh key={i} position={[-12 + i * 3, 2.3, 0]}>
                <boxGeometry args={[0.8, 4.6, 1.6]} />
                <M c="#a26a45" />
              </mesh>
            ))}
            {Array.from({ length: 8 }).map((_, i) => (
              <mesh key={'a' + i} position={[-10.5 + i * 3, 4.2, 0]} rotation={[Math.PI / 2, 0, 0]}>
                <torusGeometry args={[1.2, 0.35, 6, 12, Math.PI]} />
                <M c="#a26a45" />
              </mesh>
            ))}
            {/* train */}
            <group position={[trainX, 5.9, 0]}>
              {Array.from({ length: 5 }).map((_, i) => (
                <group key={i} position={[-i * 3.2, 0, 0]}>
                  <mesh>
                    <boxGeometry args={[3, 1.1, 1.3]} />
                    <M c={i === 0 ? '#c0392b' : '#1f5fa8'} r={0.4} />
                  </mesh>
                  <mesh position={[0, 0.15, 0.66]}>
                    <boxGeometry args={[2.4, 0.35, 0.02]} />
                    <M c="#f5e6a8" />
                  </mesh>
                </group>
              ))}
            </group>
          </group>
          <Tree p={[-6, 0, -4]} s={1.6} />
          <Tree p={[6, 0, -5]} s={1.9} c="#2f7d32" />
          <Tree p={[-9, 0, -8]} s={2.2} c="#2a6e2a" />
          <Hills seed={21} color="#2f6e3a" z={-26} scale={1.7} />
        </group>
      );
    }
    case 'city_bus_stop':
      return (
        <group>
          {sky}
          <Ground color="#9a9a9a" />
          {Array.from({ length: 8 }).map((_, i) => {
            const h = 3 + ((i * 37) % 7);
            const colors = ['#f4a261', '#e9c46a', '#2a9d8f', '#e76f51', '#a8dadc', '#ffb4a2'];
            return (
              <mesh key={i} position={[-14 + i * 4, h / 2, -9 - (i % 2) * 2]}>
                <boxGeometry args={[3.4, h, 3]} />
                <M c={colors[i % colors.length]} />
              </mesh>
            );
          })}
          {/* bus halt */}
          <group position={[-3.5, 0, -2.5]}>
            <mesh position={[0, 2.3, 0]}>
              <boxGeometry args={[3, 0.15, 1.4]} />
              <M c="#c0392b" />
            </mesh>
            {[-1.4, 1.4].map((x) => (
              <mesh key={x} position={[x, 1.15, -0.5]}>
                <boxGeometry args={[0.12, 2.3, 0.12]} />
                <M c="#555" />
              </mesh>
            ))}
            <mesh position={[0, 0.5, -0.5]}>
              <boxGeometry args={[2.6, 0.12, 0.5]} />
              <M c="#8b5a2b" />
            </mesh>
          </group>
          <TukTuk p={[4.5, 0, -3]} />
          <Tree p={[7.5, 0, -5]} s={1.2} />
        </group>
      );
    case 'campfire_night': {
      const flick = 0.8 + Math.sin(frame * 0.9) * 0.15 + Math.sin(frame * 2.3) * 0.08;
      return (
        <group>
          <Lights tod="night" />
          <Stars />
          <Sun tod="night" />
          <Ground color="#24361f" />
          <pointLight position={[0, 1.2, -1.5]} color="#ff9a3c" intensity={12 * flick} distance={14} decay={1.6} />
          <group position={[0, 0, -1.5]}>
            {[0, 1, 2, 3].map((i) => (
              <mesh key={i} position={[0, 0.12, 0]} rotation={[0, (i * Math.PI) / 4, Math.PI / 2]}>
                <cylinderGeometry args={[0.06, 0.06, 1.1, 6]} />
                <M c="#5a3a1a" />
              </mesh>
            ))}
            <mesh position={[0, 0.45 * flick, 0]} scale={[1, flick, 1]}>
              <coneGeometry args={[0.32, 0.9, 7]} />
              <meshBasicMaterial color="#ff7b00" />
            </mesh>
            <mesh position={[0, 0.35 * flick, 0]} scale={[1, flick, 1]}>
              <coneGeometry args={[0.18, 0.6, 7]} />
              <meshBasicMaterial color="#ffd166" />
            </mesh>
          </group>
          {[[-4, -5, '#e76f51'], [4.2, -5.5, '#2a9d8f']].map(([x, z, c], i) => (
            <mesh key={i} position={[x as number, 0.9, z as number]} rotation={[0, 0.785, 0]}>
              <coneGeometry args={[1.4, 1.8, 4]} />
              <M c={c as string} />
            </mesh>
          ))}
          <Tree p={[-7, 0, -8]} s={2} c="#1b3b1b" />
          <Tree p={[7, 0, -9]} s={2.3} c="#1b3b1b" />
          <Hills seed={33} color="#101d14" z={-28} scale={1.5} />
        </group>
      );
    }
    case 'waterfall': {
      const flow = (frame * 0.08) % 1;
      return (
        <group>
          {sky}
          <Ground color="#4a8a3c" />
          <mesh position={[0, 6, -12]}>
            <boxGeometry args={[16, 12, 3]} />
            <M c="#6d6875" />
          </mesh>
          <mesh position={[0, 6, -10.4]}>
            <planeGeometry args={[3, 12]} />
            <meshStandardMaterial color="#d7f2ff" transparent opacity={0.9} roughness={0.1} />
          </mesh>
          {Array.from({ length: 6 }).map((_, i) => (
            <mesh key={i} position={[-1 + (i % 3) * 1, 12 - ((flow + i / 6) % 1) * 12, -10.3]}>
              <planeGeometry args={[0.25, 1.4]} />
              <meshBasicMaterial color="#ffffff" transparent opacity={0.7} />
            </mesh>
          ))}
          <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -8]}>
            <circleGeometry args={[4.5, 24]} />
            <meshStandardMaterial color="#3fa7c9" roughness={0.15} />
          </mesh>
          {[[-5, -6], [5, -7], [-3, -9.5], [3.5, -9.8]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.4, z]}>
              <dodecahedronGeometry args={[0.8, 0]} />
              <M c="#7a7a7a" />
            </mesh>
          ))}
          <Tree p={[-7, 0, -6]} s={1.8} c="#2f7d32" />
          <Tree p={[7.5, 0, -6]} s={2} />
        </group>
      );
    }
    case 'phone_app':
    default:
      // Cozy room; the phone itself is drawn as a 2D overlay (PhoneOverlay).
      return (
        <group>
          <Lights tod={tod === 'night' ? 'night' : 'day'} bg="#f6e7d0" />
          <Ground color="#c49a6c" />
          <mesh position={[0, 4, -6]}>
            <boxGeometry args={[30, 8, 0.2]} />
            <M c="#f2dfc3" />
          </mesh>
          {/* window with Sri Lankan view */}
          <mesh position={[3.5, 3.5, -5.85]}>
            <planeGeometry args={[3, 2.2]} />
            <meshBasicMaterial color={tod === 'night' ? '#16213e' : '#7ec8f2'} />
          </mesh>
          {/* sofa */}
          <group position={[-2.5, 0, -4]}>
            <mesh position={[0, 0.5, 0]}>
              <boxGeometry args={[4, 0.6, 1.4]} />
              <M c="#2a9d8f" />
            </mesh>
            <mesh position={[0, 1.2, -0.55]}>
              <boxGeometry args={[4, 1, 0.3]} />
              <M c="#26867a" />
            </mesh>
          </group>
          <mesh position={[5.5, 0.9, -4.5]}>
            <cylinderGeometry args={[0.35, 0.25, 1.8, 10]} />
            <M c="#e76f51" />
          </mesh>
          <mesh position={[5.5, 2.4, -4.5]}>
            <icosahedronGeometry args={[0.9, 0]} />
            <M c="#3f8f3f" />
          </mesh>
        </group>
      );
  }
};
