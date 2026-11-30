import React, { useMemo } from 'react';
import * as THREE from 'three';

// Procedural 19th-century sailing ship (brigantine) + rowboat. Length along X, bow towards +X.

const WOOD_DARK = '#5a3a22';
const WOOD = '#8a5a34';
const WOOD_LIGHT = '#b07a4a';
const SAIL = '#efe6d0';

function hullGeometry(len: number, beam: number, height: number) {
  // top-view outline: pointed bow (+x), rounded stern (-x)
  const s = new THREE.Shape();
  const L = len / 2;
  const B = beam / 2;
  s.moveTo(-L, -B * 0.8);
  s.quadraticCurveTo(-L - 0.6, 0, -L, B * 0.8);
  s.lineTo(L * 0.45, B);
  s.quadraticCurveTo(L * 0.85, B * 0.7, L, 0);
  s.quadraticCurveTo(L * 0.85, -B * 0.7, L * 0.45, -B);
  s.lineTo(-L, -B * 0.8);
  const g = new THREE.ExtrudeGeometry(s, { depth: height, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.3, bevelSegments: 3, steps: 1 });
  g.rotateX(-Math.PI / 2); // extrude upwards
  g.computeVertexNormals();
  return g;
}

function sailGeometry(w: number, h: number, billow: number) {
  const g = new THREE.PlaneGeometry(w, h, 10, 8);
  const pos = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / (w / 2);
    const y = pos.getY(i) / (h / 2);
    pos.setZ(i, billow * (1 - x * x) * (1 - 0.5 * y * y));
  }
  g.computeVertexNormals();
  return g;
}

const Mat: React.FC<{ c: string; r?: number }> = ({ c, r = 0.8 }) => <meshStandardMaterial color={c} roughness={r} flatShading />;

export const Ship: React.FC<{ scale?: number; t?: number; withSails?: boolean; rock?: boolean }> = ({ scale = 1, t = 0, withSails = true, rock = true }) => {
  const LEN = 22;
  const BEAM = 6;
  const H = 3;
  const hull = useMemo(() => hullGeometry(LEN, BEAM, H), []);
  const sailBig = useMemo(() => sailGeometry(7.5, 4.2, 0.9), []);
  const sailTop = useMemo(() => sailGeometry(6, 3.2, 0.7), []);
  const jib = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0, 9, 0, 7, 0, 0], 3));
    g.computeVertexNormals();
    return g;
  }, []);
  const roll = rock ? Math.sin(t * 0.8) * 0.035 : 0;
  const pitch = rock ? Math.sin(t * 0.55 + 1) * 0.02 : 0;
  const bob = rock ? Math.sin(t * 0.9) * 0.12 : 0;
  const masts = [3.5, -4.5];
  return (
    <group scale={scale} position={[0, bob - 1.4 * scale, 0]} rotation={[roll, 0, pitch]}>
      {/* hull */}
      <mesh geometry={hull} castShadow receiveShadow>
        <meshStandardMaterial color={WOOD_DARK} roughness={0.85} />
      </mesh>
      {/* white waterline band + dark bottom */}
      <mesh position={[0, 0.6, 0]} scale={[1.005, 0.12, 1.02]} geometry={hull}>
        <meshStandardMaterial color="#e9e2d0" roughness={0.8} />
      </mesh>
      {/* deck */}
      <mesh position={[0, H + 0.31, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[LEN * 0.92, BEAM * 0.86]} />
        <Mat c={WOOD_LIGHT} />
      </mesh>
      {/* railings */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[-1, H + 0.9, sd * (BEAM / 2 - 0.1)]} castShadow>
          <boxGeometry args={[LEN * 0.8, 0.12, 0.12]} />
          <Mat c={WOOD} />
        </mesh>
      ))}
      {Array.from({ length: 14 }).map((_, i) =>
        [-1, 1].map((sd) => (
          <mesh key={`${i}${sd}`} position={[-LEN * 0.4 + i * 1.3, H + 0.6, sd * (BEAM / 2 - 0.1)]}>
            <boxGeometry args={[0.1, 0.6, 0.1]} />
            <Mat c={WOOD} />
          </mesh>
        )),
      )}
      {/* stern cabin */}
      <mesh position={[-LEN / 2 + 2.2, H + 1.2, 0]} castShadow>
        <boxGeometry args={[3, 1.8, BEAM * 0.7]} />
        <Mat c={WOOD} />
      </mesh>
      {/* bowsprit */}
      <mesh position={[LEN / 2 + 2, H + 1.2, 0]} rotation={[0, 0, -1.3]} castShadow>
        <cylinderGeometry args={[0.12, 0.18, 6, 8]} />
        <Mat c={WOOD} />
      </mesh>
      {/* masts, yards, sails */}
      {masts.map((x, mi) => (
        <group key={x} position={[x, H, 0]}>
          <mesh position={[0, 7, 0]} castShadow>
            <cylinderGeometry args={[0.18, 0.28, 14, 10]} />
            <Mat c={WOOD} />
          </mesh>
          {[5, 9.5].map((y, yi) => (
            <group key={y} position={[0, y, 0]}>
              <mesh rotation={[Math.PI / 2, 0, 0]} castShadow>
                <cylinderGeometry args={[0.09, 0.09, yi ? 6.6 : 8, 8]} />
                <Mat c={WOOD} />
              </mesh>
              {withSails && (
                <mesh geometry={yi ? sailTop : sailBig} position={[0.15, -(yi ? 1.6 : 2.1), 0]} rotation={[0, Math.PI / 2, 0]} castShadow>
                  <meshStandardMaterial color={SAIL} roughness={0.9} side={THREE.DoubleSide} />
                </mesh>
              )}
            </group>
          ))}
          {/* crow's nest on the front mast */}
          {mi === 0 && (
            <mesh position={[0, 11.2, 0]}>
              <cylinderGeometry args={[0.7, 0.6, 0.5, 10, 1, true]} />
              <meshStandardMaterial color={WOOD} side={THREE.DoubleSide} />
            </mesh>
          )}
          {/* flag */}
          <mesh position={[0.7, 14.2, 0]} rotation={[0, 0, Math.sin(t * 6 + mi) * 0.1]}>
            <planeGeometry args={[1.4, 0.7]} />
            <meshStandardMaterial color={mi ? '#c0392b' : '#1f4e8c'} side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
      {withSails && (
        <mesh geometry={jib} position={[LEN / 2 - 1, H + 1.2, 0]} rotation={[0, 0, 0]}>
          <meshStandardMaterial color={SAIL} side={THREE.DoubleSide} roughness={0.9} />
        </mesh>
      )}
      {/* rigging */}
      {masts.flatMap((x) =>
        [-1, 1].map((sd) => {
          const a = new THREE.Vector3(x, H + 13.5, 0);
          const b = new THREE.Vector3(x - 2.5, H + 0.9, sd * (BEAM / 2 - 0.1));
          const mid = a.clone().add(b).multiplyScalar(0.5);
          const len = a.distanceTo(b);
          const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
          return (
            <mesh key={`${x}${sd}`} position={mid} quaternion={q}>
              <cylinderGeometry args={[0.03, 0.03, len, 4]} />
              <meshStandardMaterial color="#2a2018" />
            </mesh>
          );
        }),
      )}
    </group>
  );
};

export const Rowboat: React.FC<{ t?: number; scale?: number }> = ({ t = 0, scale = 1 }) => {
  const hull = useMemo(() => hullGeometry(4.2, 1.7, 0.6), []);
  return (
    <group scale={scale} position={[0, Math.sin(t * 1.3) * 0.06 - 0.25, 0]} rotation={[Math.sin(t * 1.1) * 0.04, 0, Math.sin(t * 0.9) * 0.03]}>
      <mesh geometry={hull} castShadow receiveShadow>
        <meshStandardMaterial color="#9a5f34" roughness={0.85} />
      </mesh>
      {[-0.9, 0.6].map((x) => (
        <mesh key={x} position={[x, 0.75, 0]}>
          <boxGeometry args={[0.35, 0.08, 1.5]} />
          <Mat c={WOOD_LIGHT} />
        </mesh>
      ))}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[0, 0.8, sd * 1.05]} rotation={[sd * 0.5, 0, 0.15]}>
          <cylinderGeometry args={[0.04, 0.04, 2.6, 6]} />
          <Mat c={WOOD} />
        </mesh>
      ))}
    </group>
  );
};

const DeckMast: React.FC<{ z: number; t: number; small?: boolean }> = ({ z, small }) => {
  const big = useMemo(() => sailGeometry(small ? 7 : 8.6, 4, 1.1), [small]);
  const top = useMemo(() => sailGeometry(small ? 5.6 : 6.8, 3.2, 0.9), [small]);
  return (
    <group position={[0, 0, z]}>
      <mesh position={[0, 9, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.34, 18, 12]} />
        <Mat c={WOOD} />
      </mesh>
      {[
        [10.2, big, small ? 7.4 : 9],
        [14.6, top, small ? 6 : 7.2],
      ].map(([y, g, w], i) => (
        <group key={i} position={[0, y as number, 0]}>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[0.1, 0.1, w as number, 8]} />
            <Mat c={WOOD} />
          </mesh>
          <mesh geometry={g as THREE.BufferGeometry} position={[0, i ? -1.6 : -2.05, 0.2]} castShadow>
            <meshStandardMaterial color={SAIL} side={THREE.DoubleSide} roughness={0.9} />
          </mesh>
        </group>
      ))}
    </group>
  );
};

// Ship deck world: characters stand on the deck (y = 0); ocean below, masts and sails above.
export const ShipDeck: React.FC<{ t: number }> = ({ t }) => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow position={[0, 0, -6]}>
      <planeGeometry args={[11, 30]} />
      <meshStandardMaterial color={WOOD_LIGHT} roughness={0.9} />
    </mesh>
    {/* plank lines */}
    {Array.from({ length: 12 }).map((_, i) => (
      <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-5 + i * 0.9, 0.005, -6]}>
        <planeGeometry args={[0.04, 30]} />
        <meshBasicMaterial color="#6e4a2c" />
      </mesh>
    ))}
    {/* side walls + rails */}
    {[-1, 1].map((sd) => (
      <group key={sd}>
        <mesh position={[sd * 5.5, 0.5, -6]} castShadow receiveShadow>
          <boxGeometry args={[0.3, 1.0, 30]} />
          <Mat c={WOOD} />
        </mesh>
        <mesh position={[sd * 5.5, 1.05, -6]}>
          <boxGeometry args={[0.45, 0.12, 30]} />
          <Mat c={WOOD_DARK} />
        </mesh>
      </group>
    ))}
    {/* masts stand well behind the stage; sails start high above the characters' heads */}
    <DeckMast z={-10} t={t} />
    <DeckMast z={-22} t={t} small />
    {/* barrels, crates, rope coils */}
    {[[-3.8, -2], [-4.2, -3.2], [-3.4, -3.4], [3.9, -6], [4.1, -7.2]].map(([x, z], i) => (
      <mesh key={'b' + i} position={[x, 0.55, z]} castShadow>
        <cylinderGeometry args={[0.45, 0.4, 1.1, 14]} />
        <Mat c={i % 2 ? '#7a4e2a' : '#8b5a30'} />
      </mesh>
    ))}
    {[[3.6, -2.4], [4.2, -3.1]].map(([x, z], i) => (
      <mesh key={'c' + i} position={[x, 0.4, z]} rotation={[0, i * 0.4, 0]} castShadow>
        <boxGeometry args={[0.9, 0.8, 0.9]} />
        <Mat c="#a0703c" />
      </mesh>
    ))}
    {[[-2.6, 1.6], [2.4, 1.8]].map(([x, z], i) => (
      <mesh key={'r' + i} position={[x, 0.08, z]} rotation={[-Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.35, 0.08, 8, 20]} />
        <Mat c="#c9a66b" />
      </mesh>
    ))}
    {/* ship's wheel at the back */}
    <group position={[0, 1.3, -11]}>
      <mesh>
        <torusGeometry args={[0.7, 0.06, 8, 24]} />
        <Mat c={WOOD_DARK} />
      </mesh>
      {Array.from({ length: 8 }).map((_, i) => (
        <mesh key={i} rotation={[0, 0, (i * Math.PI) / 4]}>
          <boxGeometry args={[1.8, 0.06, 0.06]} />
          <Mat c={WOOD_DARK} />
        </mesh>
      ))}
    </group>
  </group>
);
