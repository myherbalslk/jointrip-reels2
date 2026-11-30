import { useEffect, useMemo } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import {
  BlendFunction,
  BloomEffect,
  BrightnessContrastEffect,
  DepthOfFieldEffect,
  Effect,
  EffectAttribute,
  EffectComposer,
  EffectPass,
  HueSaturationEffect,
  RenderPass,
  ToneMappingEffect,
  ToneMappingMode,
  VignetteEffect,
} from 'postprocessing';

// Ink outline from depth discontinuities (silhouettes) – gives the hand-drawn look.
const inkFrag = /* glsl */ `
uniform float thickness;
uniform vec3 inkColor;
uniform float strength;
float lin(float d){ return getViewZ(d); }
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor){
  vec2 px = thickness / resolution;
  float c = -lin(depth);
  float e = 0.0;
  for (int i = 0; i < 4; i++){
    vec2 o = i == 0 ? vec2(px.x,0.) : i == 1 ? vec2(-px.x,0.) : i == 2 ? vec2(0.,px.y) : vec2(0.,-px.y);
    float n = -lin(readDepth(uv + o));
    e = max(e, abs(n - c) / max(c, 0.001));
  }
  float edge = smoothstep(0.02, 0.06, e) * (1.0 - smoothstep(60.0, 160.0, c));
  outputColor = vec4(mix(inputColor.rgb, inkColor, edge * strength), inputColor.a);
}`;

class InkEffect extends Effect {
  constructor() {
    super('InkEffect', inkFrag, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, THREE.Uniform>([
        ['thickness', new THREE.Uniform(1.8)],
        ['inkColor', new THREE.Uniform(new THREE.Color('#0b0a0c'))],
        ['strength', new THREE.Uniform(0.85)],
      ]),
    });
  }
}

// Cinematic grade: vibrance (boosts dull colours more than vivid ones), split toning
// (cool/purple shadows + warm highlights) and a gentle S-curve.
const gradeFrag = /* glsl */ `
uniform float warm;
uniform float sat;
uniform float contrastS;
uniform vec3 shadowTint;
uniform vec3 highTint;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor){
  vec3 c = clamp(inputColor.rgb, 0., 1.);
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  float mx = max(c.r, max(c.g, c.b)), mn = min(c.r, min(c.g, c.b));
  float chroma = mx - mn;
  c = mix(vec3(l), c, sat + (1.0 - chroma) * 0.25);
  vec3 shadowW = vec3(1.0 - smoothstep(0.0, 0.5, l));
  vec3 highW = vec3(smoothstep(0.45, 1.0, l));
  c = mix(c, c * (shadowTint * 1.6), shadowW * 0.28);
  c = mix(c, c * (highTint * 1.25) + highTint * 0.05, highW * 0.22);
  c += vec3(warm, warm * 0.4, -warm * 0.6) * (1.0 - l);
  c = mix(c, c * c * (3.0 - 2.0 * c), contrastS);
  outputColor = vec4(c, inputColor.a);
}`;

class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', gradeFrag, {
      uniforms: new Map<string, THREE.Uniform>([
        ['warm', new THREE.Uniform(0.02)],
        ['sat', new THREE.Uniform(1.25)],
        ['contrastS', new THREE.Uniform(0.15)],
        ['shadowTint', new THREE.Uniform(new THREE.Color('#3b4bd1'))],
        ['highTint', new THREE.Uniform(new THREE.Color('#ffd27a'))],
      ]),
    });
  }
}

export interface PostSettings {
  focusDistance: number; // metres from camera
  blur: number; // 0 = sharp
  bloom?: number;
  warm?: number;
  sat?: number;
  contrast?: number;
  shadowTint?: string;
  highTint?: string;
  exposure?: number;
}

export const Post: React.FC<{ s: PostSettings }> = ({ s }) => {
  const { gl, scene, camera, size } = useThree();
  const { composer, dof, dofPass, grade, bloom, bc } = useMemo(() => {
    gl.toneMapping = THREE.NoToneMapping;
    const composer = new EffectComposer(gl, { multisampling: 0, frameBufferType: THREE.HalfFloatType });
    composer.addPass(new RenderPass(scene, camera));
    const ink = new InkEffect();
    composer.addPass(new EffectPass(camera, ink));
    const dof = new DepthOfFieldEffect(camera, { worldFocusDistance: 6, worldFocusRange: 4, bokehScale: 3, resolutionScale: 0.5 });
    const bloom = new BloomEffect({ luminanceThreshold: 0.72, luminanceSmoothing: 0.25, intensity: 0.55, mipmapBlur: true, radius: 0.7 });
    const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX });
    const grade = new GradeEffect();
    const bc = new BrightnessContrastEffect({ brightness: 0.02, contrast: 0.06 });
    const vig = new VignetteEffect({ offset: 0.35, darkness: 0.38, blendFunction: BlendFunction.NORMAL });
    const dofPass = new EffectPass(camera, dof);
    composer.addPass(dofPass);
    composer.addPass(new EffectPass(camera, bloom, tone, grade, bc, vig));
    return { composer, dof, dofPass, grade, bloom, bc };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gl, scene, camera]);

  useEffect(() => {
    composer.setSize(size.width, size.height);
  }, [composer, size]);

  useEffect(() => () => composer.dispose(), [composer]);

  dof.cocMaterial.worldFocusDistance = s.focusDistance;
  dof.cocMaterial.worldFocusRange = Math.max(1.5, s.focusDistance * 0.5);
  dof.bokehScale = s.blur;
  dofPass.enabled = s.blur > 0.5; // skip the expensive blur on sharp (wide) shots
  bloom.intensity = s.bloom ?? 0.45;
  (grade.uniforms.get('warm') as THREE.Uniform).value = s.warm ?? 0.02;
  (grade.uniforms.get('sat') as THREE.Uniform).value = s.sat ?? 1.25;
  (grade.uniforms.get('contrastS') as THREE.Uniform).value = s.contrast ?? 0.15;
  (grade.uniforms.get('shadowTint') as THREE.Uniform).value.set(s.shadowTint ?? '#3b4bd1');
  (grade.uniforms.get('highTint') as THREE.Uniform).value.set(s.highTint ?? '#ffd27a');
  bc.brightness = (s.exposure ?? 1) - 1 + 0.02;

  useFrame(() => {
    composer.render();
  }, 1);
  return null;
};
