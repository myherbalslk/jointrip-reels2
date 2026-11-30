import React, { useLayoutEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { cloneModel, type Kit } from './assets';

export type TimeOfDay = 'day' | 'golden' | 'night' | 'overcast' | 'rain';

export const rng = (seed: number) => {
  let s = Math.abs(Math.floor(seed)) % 2147483646 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
};

// ------------------------------------------------------------------ lighting presets
export const LOOK: Record<TimeOfDay, { top: string; horizon: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number; fog: string; sunPos: [number, number, number]; exposure: number }> = {
  day: { top: '#3e7fd2', horizon: '#bfd8f2', sun: '#fff1dc', sunI: 3.2, hemiSky: '#bcd8ff', hemiGround: '#7a6a4a', hemiI: 1.25, fog: '#c4dbf2', sunPos: [18, 30, 14], exposure: 1.0 },
  golden: { top: '#5a6fb8', horizon: '#ffc47c', sun: '#ffb36b', sunI: 3.4, hemiSky: '#9aa6ff', hemiGround: '#6a4a3a', hemiI: 0.9, fog: '#f2c095', sunPos: [-30, 8, -20], exposure: 1.0 },
  night: { top: '#050b1f', horizon: '#1d2b55', sun: '#9fb6ff', sunI: 0.9, hemiSky: '#3a4f8f', hemiGround: '#141420', hemiI: 0.55, fog: '#1a2448', sunPos: [10, 25, 10], exposure: 1.15 },
  overcast: { top: '#8796a8', horizon: '#c9d0d8', sun: '#e8ecf0', sunI: 1.6, hemiSky: '#c0c8d4', hemiGround: '#6a665a', hemiI: 1.4, fog: '#c2c9d1', sunPos: [10, 30, 10], exposure: 1.0 },
  rain: { top: '#3d4654', horizon: '#6e7886', sun: '#c8d2e0', sunI: 0.9, hemiSky: '#8792a5', hemiGround: '#3a3a3a', hemiI: 1.0, fog: '#5e6876', sunPos: [10, 30, 10], exposure: 1.05 },
};

const skyVert = `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const skyFrag = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 sunDir; uniform vec3 sunCol; uniform float clouds; uniform float time; uniform float night;
varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=.5; } return v; }
void main(){
  vec3 d = normalize(vW - cameraPosition);
  float y = clamp(d.y, 0., 1.);
  vec3 col = mix(horizon, top, pow(y, .55));
  float s = max(dot(d, normalize(sunDir)), 0.);
  col += sunCol * (pow(s, 600.) * 4. + pow(s, 12.) * .25);
  if (clouds > 0. && d.y > 0.02) {
    vec2 uv = d.xz / (d.y + .12) * 1.4 + vec2(time * .01, 0.);
    float c = smoothstep(.52, .78, fbm(uv));
    vec3 cc = mix(vec3(1.), horizon * 1.05, .25) * (night > .5 ? .25 : 1.);
    float shadeC = smoothstep(.55, .9, fbm(uv + .35));
    cc *= 1. - shadeC * .22;
    col = mix(col, cc, c * clouds * smoothstep(.02, .2, d.y));
  }
  if (night > .5 && d.y > 0.) {
    vec2 sp = floor(d.xz / (d.y + .3) * 220.);
    float st = step(.9975, h(sp));
    col += vec3(st) * smoothstep(0., .25, d.y);
  }
  gl_FragColor = vec4(col, 1.);
}`;

export const Sky: React.FC<{ tod: TimeOfDay; time: number }> = ({ tod, time }) => {
  const L = LOOK[tod];
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          top: { value: new THREE.Color() },
          horizon: { value: new THREE.Color() },
          sunDir: { value: new THREE.Vector3() },
          sunCol: { value: new THREE.Color() },
          clouds: { value: 1 },
          time: { value: 0 },
          night: { value: 0 },
        },
      }),
    [],
  );
  mat.uniforms.top.value.set(L.top);
  mat.uniforms.horizon.value.set(L.horizon);
  mat.uniforms.sunDir.value.set(...L.sunPos);
  mat.uniforms.sunCol.value.set(tod === 'night' ? '#dfe6ff' : L.sun);
  mat.uniforms.clouds.value = tod === 'rain' || tod === 'overcast' ? 1.6 : tod === 'night' ? 0.4 : 0.85;
  mat.uniforms.time.value = time;
  mat.uniforms.night.value = tod === 'night' ? 1 : 0;
  return (
    <mesh material={mat} renderOrder={-1} frustumCulled={false}>
      <sphereGeometry args={[400, 32, 16]} />
    </mesh>
  );
};

export const Lighting: React.FC<{ tod: TimeOfDay; focus?: [number, number, number] }> = ({ tod, focus = [0, 0, 0] }) => {
  const L = LOOK[tod];
  const scene = useThree((s) => s.scene);
  const light = useMemo(() => {
    const d = new THREE.DirectionalLight();
    d.castShadow = true;
    d.shadow.mapSize.set(2048, 2048);
    d.shadow.bias = -0.0004;
    d.shadow.normalBias = 0.03;
    d.shadow.radius = 3;
    const c = d.shadow.camera as THREE.OrthographicCamera;
    c.left = -22;
    c.right = 22;
    c.top = 22;
    c.bottom = -22;
    c.near = 1;
    c.far = 120;
    return d;
  }, []);
  light.color.set(L.sun);
  light.intensity = L.sunI;
  const sp = new THREE.Vector3(...L.sunPos).normalize().multiplyScalar(50);
  light.position.set(focus[0] + sp.x, sp.y, focus[2] + sp.z);
  light.target.position.set(focus[0], 0, focus[2]);
  useLayoutEffect(() => {
    scene.add(light);
    scene.add(light.target);
    return () => {
      scene.remove(light);
      scene.remove(light.target);
    };
  }, [scene, light]);
  useLayoutEffect(() => {
    scene.fog = new THREE.Fog(L.fog, tod === 'night' ? 25 : 45, tod === 'rain' ? 120 : 260);
    scene.background = new THREE.Color(L.horizon);
  }, [scene, L.fog, L.horizon, tod]);
  return <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />;
};

// ------------------------------------------------------------------ painted textures
const texCache = new Map<string, THREE.Texture>();

function canvasTex(key: string, size: number, paint: (c: CanvasRenderingContext2D, s: number) => void, repeat = 1) {
  const k = `${key}:${repeat}`;
  if (texCache.has(k)) return texCache.get(k)!;
  const cv = document.createElement('canvas');
  cv.width = cv.height = size;
  const ctx = cv.getContext('2d')!;
  paint(ctx, size);
  const t = new THREE.CanvasTexture(cv);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  texCache.set(k, t);
  return t;
}

export function grassTex(repeat: number, base = '#5d9e3a') {
  return canvasTex(
    'grass' + base,
    512,
    (c, s) => {
      c.fillStyle = base;
      c.fillRect(0, 0, s, s);
      const r = rng(7);
      for (let i = 0; i < 9000; i++) {
        const x = r() * s;
        const y = r() * s;
        const l = 0.75 + r() * 0.5;
        const col = new THREE.Color(base).multiplyScalar(l);
        c.strokeStyle = `#${col.getHexString()}`;
        c.lineWidth = 1.5;
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 6);
        c.stroke();
      }
      for (let i = 0; i < 40; i++) {
        c.fillStyle = `rgba(30,60,20,${0.05 + r() * 0.08})`;
        c.beginPath();
        c.arc(r() * s, r() * s, 20 + r() * 60, 0, Math.PI * 2);
        c.fill();
      }
    },
    repeat,
  );
}

export function sandTex(repeat: number) {
  return canvasTex(
    'sand',
    512,
    (c, s) => {
      c.fillStyle = '#e9d29a';
      c.fillRect(0, 0, s, s);
      const r = rng(11);
      for (let i = 0; i < 12000; i++) {
        c.fillStyle = r() > 0.5 ? 'rgba(160,120,60,0.18)' : 'rgba(255,255,240,0.25)';
        c.fillRect(r() * s, r() * s, 2, 2);
      }
    },
    repeat,
  );
}

export function asphaltTex() {
  return canvasTex('asphalt', 512, (c, s) => {
    c.fillStyle = '#4b4d52';
    c.fillRect(0, 0, s, s);
    const r = rng(3);
    for (let i = 0; i < 14000; i++) {
      const g = 50 + r() * 50;
      c.fillStyle = `rgba(${g},${g},${g + 4},0.35)`;
      c.fillRect(r() * s, r() * s, 2, 2);
    }
    // cracks
    c.strokeStyle = 'rgba(25,25,28,0.5)';
    c.lineWidth = 2;
    for (let i = 0; i < 6; i++) {
      let x = r() * s;
      let y = r() * s;
      c.beginPath();
      c.moveTo(x, y);
      for (let k = 0; k < 6; k++) {
        x += (r() - 0.5) * 50;
        y += (r() - 0.5) * 50;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  });
}

export function floorTex() {
  return canvasTex(
    'floor',
    512,
    (c, s) => {
      const r = rng(5);
      for (let i = 0; i < 8; i++) {
        const l = 0.85 + r() * 0.2;
        c.fillStyle = `#${new THREE.Color('#b9845a').multiplyScalar(l).getHexString()}`;
        c.fillRect(0, (i * s) / 8, s, s / 8);
        c.fillStyle = 'rgba(60,30,10,0.6)';
        c.fillRect(0, (i * s) / 8, s, 3);
        c.fillRect(((r() * s) | 0), (i * s) / 8, 3, s / 8);
      }
    },
    3,
  );
}

// ------------------------------------------------------------------ model placement
export interface Placement {
  id: string;
  p: [number, number, number];
  ry?: number;
  s?: number;
  tint?: string;
}

export const Model: React.FC<{ kit: Kit; m: Placement }> = ({ kit, m }) => {
  const obj = useMemo(() => cloneModel(kit, m.id, m.tint), [kit, m.id, m.tint]);
  if (!obj) return null;
  return <primitive object={obj} position={m.p} rotation={[0, m.ry ?? 0, 0]} scale={m.s ?? 1} />;
};

export const Models: React.FC<{ kit: Kit; list: Placement[] }> = ({ kit, list }) => (
  <>
    {list.map((m, i) => (
      <Model key={i + m.id} kit={kit} m={m} />
    ))}
  </>
);

// ------------------------------------------------------------------ procedural bits
export const Ground: React.FC<{ tex: THREE.Texture; color?: string; size?: number; y?: number }> = ({ tex, color = '#ffffff', size = 600, y = 0 }) => (
  <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, y, 0]} receiveShadow>
    <planeGeometry args={[size, size]} />
    <meshStandardMaterial map={tex} color={color} roughness={0.95} />
  </mesh>
);

export const Road: React.FC<{ z: number; width?: number; length?: number; x?: number; rot?: number; lines?: 'double_yellow' | 'white_dash' }> = ({ z, width = 7, length = 400, x = 0, rot = 0, lines = 'double_yellow' }) => {
  const tex = useMemo(() => {
    const t = asphaltTex().clone();
    t.repeat.set(length / 8, width / 8);
    t.needsUpdate = true;
    return t;
  }, [length, width]);
  return (
    <group position={[x, 0, z]} rotation={[0, rot, 0]}>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]} receiveShadow>
        <planeGeometry args={[length, width]} />
        <meshStandardMaterial map={tex} roughness={0.9} />
      </mesh>
      {/* shoulders */}
      {[-1, 1].map((s) => (
        <mesh key={s} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, s * (width / 2 - 0.25)]}>
          <planeGeometry args={[length, 0.15]} />
          <meshStandardMaterial color="#f2f2f2" roughness={0.6} />
        </mesh>
      ))}
      {lines === 'double_yellow' ? (
        [-0.12, 0.12].map((o) => (
          <mesh key={o} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, o]}>
            <planeGeometry args={[length, 0.12]} />
            <meshStandardMaterial color="#f2c230" roughness={0.6} />
          </mesh>
        ))
      ) : (
        Array.from({ length: Math.floor(length / 6) }).map((_, i) => (
          <mesh key={i} rotation={[-Math.PI / 2, 0, 0]} position={[-length / 2 + i * 6, 0.03, 0]}>
            <planeGeometry args={[3, 0.15]} />
            <meshStandardMaterial color="#f5f5f5" roughness={0.6} />
          </mesh>
        ))
      )}
    </group>
  );
};

export const Hills: React.FC<{ seed: number; z: number; color: string; height?: number; spread?: number }> = ({ seed, z, color, height = 25, spread = 400 }) => {
  const geo = useMemo(() => {
    const g = new THREE.PlaneGeometry(spread, 80, 120, 20);
    const r = rng(seed);
    const ph = [r() * 10, r() * 10, r() * 10];
    const pos = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i);
      const y = pos.getY(i); // 0 at centre, +40 back
      const back = (y + 40) / 80; // 0 front .. 1 back
      const hgt = (Math.sin(x * 0.02 + ph[0]) * 0.5 + 0.5) * 0.6 + (Math.sin(x * 0.051 + ph[1]) * 0.5 + 0.5) * 0.3 + (Math.sin(x * 0.13 + ph[2]) * 0.5 + 0.5) * 0.1;
      pos.setZ(i, hgt * height * Math.sin(back * Math.PI));
    }
    g.computeVertexNormals();
    return g;
  }, [seed, height, spread]);
  return (
    <mesh geometry={geo} rotation={[-Math.PI / 2, 0, 0]} position={[0, -0.5, z]} receiveShadow>
      <meshStandardMaterial color={color} roughness={1} flatShading />
    </mesh>
  );
};

// palm tree (Kenney has none) – segmented trunk + leaf fronds
export const Palm: React.FC<{ p: [number, number, number]; h?: number; lean?: number; ry?: number }> = ({ p, h = 7, lean = 0.18, ry = 0 }) => {
  const segs = 8;
  return (
    <group position={p} rotation={[0, ry, 0]}>
      {Array.from({ length: segs }).map((_, i) => {
        const t = i / segs;
        return (
          <mesh key={i} position={[Math.sin(t * 1.4) * lean * h, (i + 0.5) * (h / segs), 0]} rotation={[0, 0, -lean * 0.8 * t]} castShadow>
            <cylinderGeometry args={[0.16 - t * 0.05, 0.19 - t * 0.05, h / segs + 0.02, 8]} />
            <meshStandardMaterial color={i % 2 ? '#8a6640' : '#7a5836'} roughness={0.9} />
          </mesh>
        );
      })}
      <group position={[Math.sin(1.4) * lean * h, h, 0]}>
        {Array.from({ length: 9 }).map((_, i) => (
          <group key={i} rotation={[0, (i / 9) * Math.PI * 2, 0]}>
            <mesh position={[1.4, -0.35, 0]} rotation={[0, 0, -0.45]} castShadow>
              <boxGeometry args={[3, 0.04, 0.7]} />
              <meshStandardMaterial color={i % 2 ? '#2f8a3a' : '#3a9a44'} roughness={0.8} />
            </mesh>
          </group>
        ))}
        {[0, 1, 2].map((i) => (
          <mesh key={'c' + i} position={[Math.cos(i * 2.1) * 0.25, -0.3, Math.sin(i * 2.1) * 0.25]} castShadow>
            <sphereGeometry args={[0.22, 10, 10]} />
            <meshStandardMaterial color="#6b4a1f" />
          </mesh>
        ))}
      </group>
    </group>
  );
};
