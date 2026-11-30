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
export interface LookDef {
  top: string; horizon: string; glow: string; sun: string; sunI: number; hemiSky: string; hemiGround: string; hemiI: number;
  fog: string; sunPos: [number, number, number]; exposure: number;
  fill: string; fillI: number; rim: string; rimI: number;
  shadowTint: string; highTint: string; sat: number; contrast: number; bloom: number;
}
// Vivid, "eye-candy" presets: saturated skies, warm key light, coloured (blue/purple) shadows,
// a soft fill from the camera so characters pop, and a rim/back light for depth.
export const LOOK: Record<TimeOfDay, LookDef> = {
  day: { top: '#1c64d8', horizon: '#8fd3ff', glow: '#fff3c4', sun: '#ffe7bd', sunI: 3.8, hemiSky: '#8fc2ff', hemiGround: '#9a8640', hemiI: 1.15, fog: '#a9dcff', sunPos: [22, 28, 12], exposure: 1.0,
    fill: '#cfe6ff', fillI: 0.9, rim: '#fff0c8', rimI: 1.6, shadowTint: '#3b4bd1', highTint: '#ffd27a', sat: 1.28, contrast: 0.16, bloom: 0.55 },
  golden: { top: '#2e3a9c', horizon: '#ff8a3d', glow: '#ff5f7a', sun: '#ff9a45', sunI: 4.6, hemiSky: '#8f7bff', hemiGround: '#a2523a', hemiI: 0.95, fog: '#ff9f6b', sunPos: [-28, 9, -26], exposure: 1.02,
    fill: '#ffb7c8', fillI: 0.8, rim: '#ffb14d', rimI: 3.2, shadowTint: '#5a2fb5', highTint: '#ffb347', sat: 1.32, contrast: 0.18, bloom: 0.8 },
  night: { top: '#02061c', horizon: '#2a2878', glow: '#5b4bd6', sun: '#8fb4ff', sunI: 1.4, hemiSky: '#3c5ad0', hemiGround: '#1a1030', hemiI: 0.85, fog: '#1d1c55', sunPos: [12, 26, -8], exposure: 1.18,
    fill: '#7f9dff', fillI: 0.7, rim: '#6fb0ff', rimI: 2.4, shadowTint: '#2a1a80', highTint: '#ffb35c', sat: 1.3, contrast: 0.2, bloom: 1.0 },
  overcast: { top: '#5f7fa0', horizon: '#c9d8e2', glow: '#e9eef2', sun: '#eef2f6', sunI: 1.9, hemiSky: '#c0d0e0', hemiGround: '#6f6a50', hemiI: 1.5, fog: '#c2d0da', sunPos: [10, 30, 10], exposure: 1.02,
    fill: '#dde8f2', fillI: 0.8, rim: '#ffffff', rimI: 0.8, shadowTint: '#2f5f7a', highTint: '#ffe0a8', sat: 1.18, contrast: 0.14, bloom: 0.45 },
  rain: { top: '#26334a', horizon: '#5d7086', glow: '#8aa0b8', sun: '#bcd0e6', sunI: 1.2, hemiSky: '#7f96b5', hemiGround: '#303438', hemiI: 1.1, fog: '#4d5f75', sunPos: [10, 30, 10], exposure: 1.08,
    fill: '#a8c0e0', fillI: 0.8, rim: '#9fd0ff', rimI: 1.6, shadowTint: '#1f3a6a', highTint: '#ffd08a', sat: 1.15, contrast: 0.2, bloom: 0.7 },
};

const skyVert = `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`;
const skyFrag = `
uniform vec3 top; uniform vec3 horizon; uniform vec3 glow; uniform vec3 sunDir; uniform vec3 sunCol; uniform float clouds; uniform float time; uniform float night;
varying vec3 vW;
float h(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
float n(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<5;i++){ v+=a*n(p); p*=2.03; a*=.5; } return v; }
void main(){
  vec3 d = normalize(vW - cameraPosition);
  float y = clamp(d.y, 0., 1.);
  vec3 col = mix(horizon, top, pow(y, .5));
  float s = max(dot(d, normalize(sunDir)), 0.);
  // coloured glow band above the horizon, stronger towards the sun
  col = mix(col, glow, (1. - smoothstep(0., .22, y)) * (.25 + .55 * pow(s, 3.)));
  col += sunCol * (pow(s, 900.) * 6. + pow(s, 40.) * .6 + pow(s, 6.) * .18);
  if (clouds > 0. && d.y > 0.02) {
    vec2 uv = d.xz / (d.y + .12) * 1.4 + vec2(time * .01, 0.);
    float c = smoothstep(.52, .78, fbm(uv));
    vec3 cc = mix(vec3(1.), horizon * 1.05, .25) * (night > .5 ? .3 : 1.);
    float shadeC = smoothstep(.55, .9, fbm(uv + .35));
    cc = mix(cc, top * .9 + glow * .15, shadeC * .45);          // cool cloud bellies
    cc += sunCol * pow(s, 4.) * (1. - shadeC) * .6;              // warm sun-lit edges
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
          glow: { value: new THREE.Color() },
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
  mat.uniforms.glow.value.set(L.glow);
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

export const Lighting: React.FC<{ tod: TimeOfDay; focus?: [number, number, number]; cam?: [number, number, number] }> = ({ tod, focus = [0, 0, 0], cam = [0, 2, 9] }) => {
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
  // fill comes from the camera side (keeps faces bright), rim from behind the subject (edge glow on 3D objects)
  const dx = cam[0] - focus[0];
  const dz = cam[2] - focus[2];
  const len = Math.hypot(dx, dz) || 1;
  return (
    <>
      <hemisphereLight args={[L.hemiSky, L.hemiGround, L.hemiI]} />
      <directionalLight position={[focus[0] + (dx / len) * 10 + 3, 6, focus[2] + (dz / len) * 10]} target-position={[focus[0], 1, focus[2]]} color={L.fill} intensity={L.fillI} />
      <directionalLight position={[focus[0] - (dx / len) * 12, 7, focus[2] - (dz / len) * 12]} target-position={[focus[0], 1, focus[2]]} color={L.rim} intensity={L.rimI} />
    </>
  );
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

export function grassTex(repeat: number, base = '#4fae36') {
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
