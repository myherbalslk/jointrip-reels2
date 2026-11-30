import React, { useMemo } from 'react';
import * as THREE from 'three';
import type { Kit } from './assets';
import type { LocationId } from './types';
import { Rowboat, Ship, ShipDeck } from './ship';
import { Ground, Hills, Models, Palm, Road, floorTex, grassTex, rng, sandTex, type Placement, type TimeOfDay } from './world';

// Every location shares one "stage": characters stand around z = 0, x in [-4, 4],
// the camera looks from +z towards -z. Roads run along x behind or under the stage.

export const LOCATION_MODELS: Record<LocationId, string[]> = {
  country_road: ['tree_round', 'tree', 'tree_large', 'tree_crooked', 'rock', 'rock_small', 'rock_wide', 'fence', 'windmill'],
  town_street: ['building_a', 'building_b', 'building_c', 'building_d', 'building_e', 'building_f', 'building_g', 'building_h', 'streetlight', 'trafficlight', 'bench', 'firehydrant', 'dumpster', 'trash', 'tree_city', 'bush', 'car', 'taxi'],
  village: ['house_a', 'house_b', 'house_c', 'house_d', 'house_e', 'house_f', 'house_g', 'house_h', 'fence', 'planter', 'tree_city', 'tree_city_small', 'tree_round', 'bush'],
  beach: ['rock', 'rock_wide', 'rock_small'],
  tea_hills: ['tree_round', 'tree_high', 'tree', 'rock_small'],
  mountain_top: ['rock', 'rock_wide', 'rock_small', 'tree_crooked'],
  campfire: ['tree_high', 'tree_round', 'tree', 'rock', 'rock_small'],
  living_room: ['couch', 'armchair', 'table_low', 'shelf', 'lamp', 'rug', 'picture', 'plant', 'cabinet', 'chair', 'table'],
  sea: [],
  ship_deck: [],
};

// Distance band where vehicles drive for each location (z of the road lane)
export const ROAD_Z: Partial<Record<LocationId, number>> = {
  country_road: -5,
  town_street: -5,
  village: -6,
  tea_hills: -6,
};

function scatter(seed: number, n: number, ids: string[], xr: [number, number], zr: [number, number], avoid?: (x: number, z: number) => boolean): Placement[] {
  const r = rng(seed);
  const out: Placement[] = [];
  let guard = 0;
  while (out.length < n && guard++ < n * 20) {
    const x = xr[0] + r() * (xr[1] - xr[0]);
    const z = zr[0] + r() * (zr[1] - zr[0]);
    if (avoid && avoid(x, z)) continue;
    out.push({ id: ids[Math.floor(r() * ids.length)], p: [x, 0, z], ry: r() * Math.PI * 2, s: 0.8 + r() * 0.5 });
  }
  return out;
}

const Water: React.FC<{ t: number; tod: TimeOfDay; open?: boolean; y?: number }> = ({ t, tod, open = false, y = 0.05 }) => {
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        uniforms: { t: { value: 0 }, deep: { value: new THREE.Color() }, shallow: { value: new THREE.Color() }, openSea: { value: 0 } },
        vertexShader: `uniform float t; varying vec2 vUv; varying float vH; void main(){ vUv=uv; vec3 p=position; float h=sin(p.x*.35+t*1.4)*.12+sin(p.y*.5+t*1.1)*.1; p.z+=h; vH=h; gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);} `,
        fragmentShader: `uniform vec3 deep; uniform vec3 shallow; uniform float t; uniform float openSea; varying vec2 vUv; varying float vH; void main(){ float shore=max(openSea, smoothstep(.0,.08,vUv.y)); vec3 c=mix(vec3(1.),mix(shallow,deep,smoothstep(.05,.6,vUv.y)),shore); float sp=step(.985, fract(sin(dot(floor(vUv*vec2(300.,120.)+t*.5),vec2(12.9,78.2)))*43758.)); c+=sp*.35+vH*.6; gl_FragColor=vec4(c,1.);} `,
      }),
    [],
  );
  mat.uniforms.t.value = t;
  mat.uniforms.deep.value.set(tod === 'night' ? '#0a2340' : tod === 'golden' ? '#1f6f9a' : '#1688b8');
  mat.uniforms.shallow.value.set(open ? (tod === 'night' ? '#0d3355' : tod === 'rain' || tod === 'overcast' ? '#2f5f75' : '#1f86ad') : tod === 'night' ? '#14456a' : '#3fd0d8');
  mat.uniforms.openSea.value = open ? 1 : 0;
  if (open) {
    return (
      <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, -100]}>
        <planeGeometry args={[600, 600, 200, 200]} />
      </mesh>
    );
  }
  return (
    <mesh material={mat} rotation={[-Math.PI / 2, 0, 0]} position={[0, y, -60]}>
      <planeGeometry args={[400, 110, 160, 60]} />
    </mesh>
  );
};

const TeaRows: React.FC = () => {
  const mesh = useMemo(() => {
    const geo = new THREE.SphereGeometry(0.7, 8, 6);
    geo.scale(1, 0.7, 1);
    const mat = new THREE.MeshStandardMaterial({ color: '#3f8a35', roughness: 0.95, flatShading: true });
    const rows = 14;
    const per = 60;
    const m = new THREE.InstancedMesh(geo, mat, rows * per);
    const d = new THREE.Object3D();
    const r = rng(42);
    let i = 0;
    for (let row = 0; row < rows; row++) {
      for (let k = 0; k < per; k++) {
        const x = -45 + k * 1.5 + (row % 2) * 0.75;
        const z = -3 - row * 1.8;
        if (Math.abs(z + 6) < 1.6) continue; // path
        d.position.set(x, 0.35 + row * 0.18, z);
        const s = 0.9 + r() * 0.3;
        d.scale.set(s, s, s);
        d.updateMatrix();
        m.setMatrixAt(i, d.matrix);
        m.setColorAt(i, new THREE.Color('#3f8a35').multiplyScalar(0.8 + r() * 0.35));
        i++;
      }
    }
    m.count = i;
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }, []);
  return <primitive object={mesh} />;
};

const Campfire: React.FC<{ t: number }> = ({ t }) => {
  const f = 0.85 + Math.sin(t * 13) * 0.1 + Math.sin(t * 29) * 0.06;
  return (
    <group position={[0, 0, -1.6]}>
      <pointLight position={[0, 1.1, 0]} color="#ff8a3c" intensity={30 * f} distance={16} decay={1.7} castShadow={false} />
      {[0, 1, 2, 3].map((i) => (
        <mesh key={i} position={[0, 0.12, 0]} rotation={[0, (i * Math.PI) / 4, Math.PI / 2]} castShadow>
          <cylinderGeometry args={[0.07, 0.07, 1.2, 6]} />
          <meshStandardMaterial color="#5a3a1a" />
        </mesh>
      ))}
      <mesh position={[0, 0.5 * f, 0]} scale={[1, f, 1]}>
        <coneGeometry args={[0.38, 1.0, 8]} />
        <meshBasicMaterial color={new THREE.Color('#ff6a00').multiplyScalar(2.2)} toneMapped={false} />
      </mesh>
      <mesh position={[0, 0.38 * f, 0]} scale={[1, f, 1]}>
        <coneGeometry args={[0.2, 0.65, 8]} />
        <meshBasicMaterial color={new THREE.Color('#ffd36a').multiplyScalar(2.6)} toneMapped={false} />
      </mesh>
    </group>
  );
};

const Tent: React.FC<{ p: [number, number, number]; c: string; ry?: number }> = ({ p, c, ry = 0 }) => (
  <mesh position={[p[0], 1.0, p[2]]} rotation={[0, ry + Math.PI / 4, 0]} castShadow receiveShadow>
    <coneGeometry args={[1.6, 2, 4]} />
    <meshStandardMaterial color={c} roughness={0.8} flatShading />
  </mesh>
);

const Room: React.FC<{ tod: TimeOfDay }> = ({ tod }) => (
  <group>
    <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
      <planeGeometry args={[14, 12]} />
      <meshStandardMaterial map={floorTex()} roughness={0.8} />
    </mesh>
    {/* back wall with window */}
    <mesh position={[0, 2.5, -4]} receiveShadow>
      <boxGeometry args={[14, 5, 0.2]} />
      <meshStandardMaterial color="#e9d8bd" roughness={0.95} />
    </mesh>
    <mesh position={[2.8, 2.6, -3.88]}>
      <planeGeometry args={[2.4, 1.6]} />
      <meshBasicMaterial color={new THREE.Color(tod === 'night' ? '#1a2a55' : '#bfe4ff').multiplyScalar(tod === 'night' ? 1 : 1.3)} toneMapped={false} />
    </mesh>
    <mesh position={[2.8, 2.6, -3.86]}>
      <boxGeometry args={[2.6, 0.08, 0.05]} />
      <meshStandardMaterial color="#7a5232" />
    </mesh>
    {/* side walls */}
    {[-7, 7].map((x) => (
      <mesh key={x} position={[x, 2.5, 1]} rotation={[0, Math.PI / 2, 0]} receiveShadow>
        <boxGeometry args={[10, 5, 0.2]} />
        <meshStandardMaterial color="#e3cfae" roughness={0.95} />
      </mesh>
    ))}
    <mesh position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]}>
      <planeGeometry args={[14, 12]} />
      <meshStandardMaterial color="#f4ead8" />
    </mesh>
    <pointLight position={[0, 4.2, 0]} color="#ffe2b0" intensity={tod === 'night' ? 25 : 8} distance={14} decay={1.6} />
    {tod !== 'night' && <spotLight position={[2.8, 4, -6]} target-position={[0.5, 0, 1]} angle={0.5} penumbra={0.6} intensity={60} color="#ffe0a8" castShadow />}
  </group>
);

// Warm practical lights (lamps, lanterns, windows) + fireflies – make night scenes glow.
const PRACTICALS: Partial<Record<LocationId, [number, number, number][]>> = {
  town_street: [[-5, 5.2, -1.9], [7, 5.2, -1.9], [-17, 5.2, -1.9], [19, 5.2, -1.9]],
  village: [[-9, 2.2, -9.3], [-3, 2.2, -9.3], [5, 2.2, -9.3], [11, 2.2, -9.3]],
  country_road: [[-6.5, 2.4, -8.8], [5.5, 2.4, -8.8]],
  beach: [[-3.5, 1.4, -2.5], [4.5, 1.4, -3.5]],
  tea_hills: [[-4, 1.6, -5], [6, 1.6, -5]],
};

const Glow: React.FC<{ p: [number, number, number]; c?: string; i?: number; t: number; k: number }> = ({ p, c = '#ffb45a', i = 14, t, k }) => {
  const f = 1 + Math.sin(t * 7 + k * 3) * 0.05;
  return (
    <group position={p}>
      <pointLight color={c} intensity={i * f} distance={11} decay={1.6} />
      <mesh>
        <sphereGeometry args={[0.22, 12, 12]} />
        <meshBasicMaterial color={new THREE.Color(c).multiplyScalar(3)} toneMapped={false} />
      </mesh>
    </group>
  );
};

const Fireflies: React.FC<{ t: number }> = ({ t }) => (
  <group>
    {Array.from({ length: 26 }).map((_, i) => {
      const r = rng(100 + i);
      const x = (r() - 0.5) * 16;
      const z = -1 - r() * 9;
      const y = 0.6 + r() * 2.2;
      const on = 0.5 + 0.5 * Math.sin(t * (1.5 + r() * 2) + i);
      return (
        <mesh key={i} position={[x + Math.sin(t * 0.6 + i) * 0.4, y + Math.sin(t * 0.9 + i * 2) * 0.25, z]}>
          <sphereGeometry args={[0.045, 6, 6]} />
          <meshBasicMaterial color={new THREE.Color('#d8ff6a').multiplyScalar(2 + on * 3)} toneMapped={false} />
        </mesh>
      );
    })}
  </group>
);

export const LocationView: React.FC<{ id: LocationId; kit: Kit; tod: TimeOfDay; t: number; hasActors?: boolean }> = ({ id, kit, tod, t, hasActors = true }) => {
  const layout = useMemo(() => buildLayout(id), [id]);
  return (
    <group>
      {layout.ground}
      <Models kit={kit} list={layout.models} />
      {id === 'beach' && <Water t={t} tod={tod} />}
      {id === 'sea' && (
        <>
          <Water t={t} tod={tod} open y={-0.15} />
          <group position={[-4, 0, -30]} rotation={[0, 0.95, 0]}>
            <Ship t={t} />
          </group>
          {hasActors && <Rowboat t={t} scale={1.15} />}
        </>
      )}
      {id === 'ship_deck' && (
        <>
          <Water t={t} tod={tod} open y={-3} />
          <ShipDeck t={t} />
        </>
      )}
      {id === 'tea_hills' && <TeaRows />}
      {id === 'campfire' && <Campfire t={t} />}
      {id === 'living_room' && <Room tod={tod} />}
      {layout.extra}
      {(tod === 'night' || (tod === 'golden' && id === 'town_street')) &&
        (PRACTICALS[id] ?? []).map((pp, k) => <Glow key={k} p={pp} t={t} k={k} i={tod === 'night' ? 16 : 6} />)}
      {tod === 'night' && ['country_road', 'village', 'tea_hills', 'campfire', 'beach'].includes(id) && <Fireflies t={t} />}
    </group>
  );
};

function buildLayout(id: LocationId): { ground: React.ReactNode; models: Placement[]; extra?: React.ReactNode } {
  switch (id) {
    case 'country_road': {
      const models: Placement[] = [
        { id: 'tree_large', p: [-6.5, 0, -1.5], ry: 0.4, s: 1.15 },
        { id: 'fence', p: [-8, 0, -9], ry: 0 },
        { id: 'fence', p: [-4, 0, -9], ry: 0 },
        { id: 'fence', p: [0, 0, -9], ry: 0 },
        { id: 'fence', p: [4, 0, -9], ry: 0 },
        { id: 'fence', p: [8, 0, -9], ry: 0 },
        { id: 'rock_small', p: [3.2, 0, 1.4] },
        { id: 'rock', p: [9, 0, 2], ry: 1 },
        { id: 'windmill', p: [-30, 0, -60], ry: 0.5 },
        ...scatter(5, 22, ['tree_round', 'tree', 'tree_crooked', 'tree_large'], [-60, 60], [-55, -12]),
        ...scatter(9, 8, ['tree_round', 'tree', 'rock_wide'], [-40, 40], [4, 18], (x) => Math.abs(x) < 8),
      ];
      return {
        ground: (
          <>
            <Ground tex={grassTex(60)} />
            <Road z={-5} />
            <Hills seed={3} z={-120} color="#5f9a52" height={30} />
          </>
        ),
        models,
        extra: (
          <>
            <Palm p={[7.5, 0, -1.5]} h={8} lean={-0.2} />
            <Palm p={[-11, 0, -2.5]} h={9} />
            <Palm p={[14, 0, -12]} h={10} lean={0.1} />
            <Palm p={[-18, 0, -14]} h={8.5} lean={-0.12} />
            <Palm p={[22, 0, -20]} h={9.5} />
          </>
        ),
      };
    }
    case 'town_street': {
      const bl = ['building_a', 'building_b', 'building_c', 'building_d', 'building_e', 'building_f', 'building_g', 'building_h'];
      const r = rng(17);
      const models: Placement[] = [];
      for (let i = 0; i < 12; i++) models.push({ id: bl[Math.floor(r() * bl.length)], p: [-33 + i * 6, 0, -13], ry: 0 });
      for (let i = 0; i < 8; i++) models.push({ id: bl[Math.floor(r() * bl.length)], p: [-21 + i * 6, 0, 9.5], ry: Math.PI });
      models.push(
        { id: 'streetlight', p: [-5, 0, -1.6], ry: Math.PI },
        { id: 'streetlight', p: [7, 0, -1.6], ry: Math.PI },
        { id: 'bench', p: [3.5, 0, 1.6], ry: Math.PI },
        { id: 'firehydrant', p: [-2.5, 0, -1.2] },
        { id: 'trash', p: [5.2, 0, 1.4] },
        { id: 'tree_city', p: [-8.5, 0, 2.2] },
        { id: 'bush', p: [8.5, 0, 2] },
        { id: 'taxi', p: [-12, 0, -3.2], ry: Math.PI / 2 },
        { id: 'trafficlight', p: [11, 0, -1.5], ry: Math.PI },
      );
      return {
        ground: (
          <>
            <Ground tex={grassTex(40, '#6c7a5a')} color="#9a9a9a" />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, 1]} receiveShadow>
              <planeGeometry args={[200, 5]} />
              <meshStandardMaterial color="#b9b4aa" roughness={0.9} />
            </mesh>
            <mesh position={[0, 0.08, -1.45]} receiveShadow castShadow>
              <boxGeometry args={[200, 0.16, 0.3]} />
              <meshStandardMaterial color="#d8d4ca" />
            </mesh>
            <Road z={-5} lines="white_dash" />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.04, -9.5]} receiveShadow>
              <planeGeometry args={[200, 4]} />
              <meshStandardMaterial color="#b9b4aa" roughness={0.9} />
            </mesh>
          </>
        ),
        models,
      };
    }
    case 'village': {
      const hs = ['house_a', 'house_b', 'house_c', 'house_d', 'house_e', 'house_f', 'house_g', 'house_h'];
      const r = rng(23);
      const models: Placement[] = [];
      for (let i = 0; i < 7; i++) models.push({ id: hs[Math.floor(r() * hs.length)], p: [-27 + i * 9, 0, -14], ry: 0, tint: ['#f2e6c9', '#f7c8a0', '#cfe8d0', '#f4d58d', '#e8b4a0'][i % 5] });
      models.push(
        { id: 'fence', p: [-10, 0, -9.5] },
        { id: 'fence', p: [-6, 0, -9.5] },
        { id: 'fence', p: [6, 0, -9.5] },
        { id: 'fence', p: [10, 0, -9.5] },
        { id: 'tree_city', p: [-7, 0, -1.2] },
        { id: 'tree_round', p: [8, 0, -2], s: 0.8 },
        { id: 'planter', p: [3, 0, 1.6] },
        { id: 'bush', p: [-4, 0, 1.8] },
        ...scatter(31, 14, ['tree_round', 'tree_city', 'tree_city_small'], [-60, 60], [-40, -20]),
      );
      return {
        ground: (
          <>
            <Ground tex={grassTex(60, '#6aa548')} />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -6]} receiveShadow>
              <planeGeometry args={[200, 5]} />
              <meshStandardMaterial color="#b88a5a" roughness={1} />
            </mesh>
            <Hills seed={8} z={-110} color="#4f8f4a" height={35} />
          </>
        ),
        models,
        extra: (
          <>
            <Palm p={[-12, 0, -4]} h={8} />
            <Palm p={[13, 0, -5]} h={9} lean={-0.15} />
            <Palm p={[18, 0, -16]} h={10} />
          </>
        ),
      };
    }
    case 'beach':
      return {
        ground: <Ground tex={sandTex(50)} />,
        models: [
          { id: 'rock', p: [-9, 0, -3], ry: 0.5, s: 1.4 },
          { id: 'rock_wide', p: [7, 0, -2], ry: 1.2 },
          { id: 'rock_small', p: [2.5, 0, 1.5] },
          { id: 'rock', p: [25, 0, -8], s: 2.5 },
        ],
        extra: (
          <>
            <Palm p={[-5.5, 0, -1]} h={7.5} lean={0.25} ry={0.3} />
            <Palm p={[6, 0, -3.5]} h={8.5} lean={-0.22} ry={2} />
            <Palm p={[-14, 0, -6]} h={9} lean={0.15} />
            <Palm p={[15, 0, 2]} h={7} lean={-0.3} />
            {/* fishing boat (oruwa) */}
            <group position={[10, 0.15, -9]} rotation={[0, 0.3, 0]}>
              <mesh castShadow>
                <boxGeometry args={[5, 0.5, 0.9]} />
                <meshStandardMaterial color="#e8a33d" />
              </mesh>
              <mesh position={[0, 0.05, 1.5]} castShadow>
                <boxGeometry args={[4, 0.2, 0.2]} />
                <meshStandardMaterial color="#5a3a1a" />
              </mesh>
              {[-1.2, 1.2].map((x) => (
                <mesh key={x} position={[x, 0.1, 0.8]} rotation={[Math.PI / 2, 0, 0]}>
                  <cylinderGeometry args={[0.06, 0.06, 1.4, 6]} />
                  <meshStandardMaterial color="#5a3a1a" />
                </mesh>
              ))}
            </group>
          </>
        ),
      };
    case 'tea_hills':
      return {
        ground: (
          <>
            <Ground tex={grassTex(60, '#4f8f3a')} />
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, -6]} receiveShadow>
              <planeGeometry args={[200, 3]} />
              <meshStandardMaterial color="#a8794c" roughness={1} />
            </mesh>
            <Hills seed={12} z={-70} color="#3f7f3a" height={28} />
            <Hills seed={19} z={-140} color="#6f9a8a" height={55} />
          </>
        ),
        models: [{ id: 'tree_round', p: [-7, 0, 0.5] }, ...scatter(44, 10, ['tree_high', 'tree_round'], [-60, 60], [-50, -30])],
      };
    case 'mountain_top':
      return {
        ground: (
          <>
            <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
              <circleGeometry args={[14, 40]} />
              <meshStandardMaterial color="#8a8274" roughness={1} />
            </mesh>
            {/* sea of clouds below */}
            <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, -6, 0]}>
              <planeGeometry args={[800, 800]} />
              <meshStandardMaterial color="#f4f1ff" roughness={1} />
            </mesh>
            <Hills seed={77} z={-160} color="#5e6f8a" height={60} spread={600} />
          </>
        ),
        models: [
          { id: 'rock', p: [-6, 0, -2], s: 1.6 },
          { id: 'rock', p: [7, 0, -3], s: 1.9, ry: 2 },
          { id: 'rock_wide', p: [-3, 0, -6], s: 1.5 },
          { id: 'rock_small', p: [2, 0, 1.8] },
          { id: 'tree_crooked', p: [9, 0, 1], s: 0.8 },
        ],
      };
    case 'campfire':
      return {
        ground: <Ground tex={grassTex(60, '#3d5a2e')} />,
        models: [
          { id: 'rock', p: [-2.6, 0, -2.6], s: 0.5 },
          { id: 'rock_small', p: [2.4, 0, -2.2] },
          ...scatter(51, 30, ['tree_high', 'tree_round', 'tree'], [-40, 40], [-40, -8]),
          ...scatter(52, 10, ['tree_high', 'tree_round'], [-30, 30], [5, 20], (x) => Math.abs(x) < 9),
        ],
        extra: (
          <>
            <Tent p={[-4.5, 0, -5]} c="#e76f51" ry={0.3} />
            <Tent p={[4.8, 0, -5.5]} c="#2a9d8f" ry={-0.4} />
          </>
        ),
      };
    case 'sea':
    case 'ship_deck':
      return { ground: null, models: [] };
    case 'living_room':
      return {
        ground: null,
        models: [
          { id: 'couch', p: [-2.6, 0, -3], ry: 0 },
          { id: 'table_low', p: [-2.6, 0, -1.4] },
          { id: 'rug', p: [-1, 0, -0.5] },
          { id: 'shelf', p: [-5.6, 0, -3.5] },
          { id: 'lamp', p: [-4.6, 0, -3.3] },
          { id: 'plant', p: [5.5, 0, -3.3] },
          { id: 'cabinet', p: [0.6, 0, -3.5] },
          { id: 'table', p: [4.2, 0, -1.6], ry: Math.PI / 2 },
          { id: 'chair', p: [3.4, 0, -1.6], ry: Math.PI / 2 },
        ],
      };
  }
}
