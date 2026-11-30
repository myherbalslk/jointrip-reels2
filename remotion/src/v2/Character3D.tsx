import React, { useMemo } from 'react';
import * as THREE from 'three';
import { useThree } from '@react-three/fiber';
import { drawCharacter, H, W, type Expression, type Look, type Pose } from './toon';

// A lit, shadow-casting billboard that always turns to face the camera (around Y).
const BASE_H = 1.75; // metres for height = 1

interface Props {
  look: Look;
  pose: Pose;
  expr: Expression;
  t: number;
  talk: number;
  gaze: number;
  seed: number;
  position: [number, number, number];
  facing: 'left' | 'right' | 'camera';
  scale?: number;
}

export const Character3D: React.FC<Props> = ({ look, pose, expr, t, talk, gaze, seed, position, facing, scale = 1 }) => {
  const camera = useThree((s) => s.camera);
  const { canvas, tex, mat, depthMat } = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      transparent: false,
      alphaTest: 0.5,
      side: THREE.DoubleSide,
      roughness: 0.9,
      metalness: 0,
      emissive: new THREE.Color('#ffffff'),
      emissiveMap: tex,
      emissiveIntensity: 0.32, // keeps faces readable at night / golden hour
    });
    const depthMat = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: tex, alphaTest: 0.5 });
    return { canvas, tex, mat, depthMat };
  }, []);

  // redraw every frame (cheap: one 512x1024 canvas)
  const ctx = canvas.getContext('2d')!;
  ctx.save();
  if (facing === 'left') {
    ctx.translate(W, 0);
    ctx.scale(-1, 1);
  }
  drawCharacter(ctx, { look, pose, expr, t, talk, gaze: facing === 'camera' ? gaze * 0.3 : 0.6, seed });
  ctx.restore();
  tex.needsUpdate = true;

  const h = BASE_H * (look.height ?? 1) * scale;
  const w = h * (W / H);
  const yaw = Math.atan2(camera.position.x - position[0], camera.position.z - position[2]);
  return (
    <group position={position}>
      {/* soft contact shadow */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.03, 0]}>
        <circleGeometry args={[w * 0.32, 24]} />
        <meshBasicMaterial color="#000" transparent opacity={0.28} depthWrite={false} />
      </mesh>
      <mesh
        rotation={[0, yaw, 0]}
        position={[0, h / 2 - h * 0.012, 0]}
        material={mat}
        customDepthMaterial={depthMat}
        castShadow
        receiveShadow={false}
        userData={{ isCharacter: true }}
      >
        <planeGeometry args={[w, h]} />
      </mesh>
    </group>
  );
};
