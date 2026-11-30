import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { staticFile } from 'remotion';

// Catalogue of CC0 models (Kenney + KayKit) with the real-world size we want.
// fit: target size in metres along the given axis ('h' height, 'l' longest horizontal side).
export interface ModelDef {
  file: string;
  fit: number;
  axis: 'h' | 'l';
}

export const MODELS: Record<string, ModelDef> = {
  // vehicles
  car: { file: 'kenney/sedan.glb', fit: 4.3, axis: 'l' },
  car_sports: { file: 'kenney/sedan-sports.glb', fit: 4.3, axis: 'l' },
  suv: { file: 'kenney/suv.glb', fit: 4.6, axis: 'l' },
  taxi: { file: 'kenney/taxi.glb', fit: 4.3, axis: 'l' },
  police_car: { file: 'kenney/police.glb', fit: 4.5, axis: 'l' },
  van: { file: 'kenney/van.glb', fit: 4.9, axis: 'l' },
  truck: { file: 'kenney/truck.glb', fit: 6.5, axis: 'l' },
  delivery: { file: 'kenney/delivery.glb', fit: 5.5, axis: 'l' },
  ambulance: { file: 'kenney/ambulance.glb', fit: 5.4, axis: 'l' },
  firetruck: { file: 'kenney/firetruck.glb', fit: 7.5, axis: 'l' },
  garbage_truck: { file: 'kenney/garbage-truck.glb', fit: 7, axis: 'l' },
  tractor: { file: 'kenney/tractor.glb', fit: 3.8, axis: 'l' },
  cone: { file: 'kenney/cone.glb', fit: 0.7, axis: 'h' },
  box: { file: 'kenney/box.glb', fit: 0.6, axis: 'h' },
  tire: { file: 'kenney/debris-tire.glb', fit: 0.7, axis: 'l' },
  // city (KayKit)
  building_a: { file: 'kaykit/building_A.gltf', fit: 9, axis: 'h' },
  building_b: { file: 'kaykit/building_B.gltf', fit: 11, axis: 'h' },
  building_c: { file: 'kaykit/building_C.gltf', fit: 13, axis: 'h' },
  building_d: { file: 'kaykit/building_D.gltf', fit: 10, axis: 'h' },
  building_e: { file: 'kaykit/building_E.gltf', fit: 12, axis: 'h' },
  building_f: { file: 'kaykit/building_F.gltf', fit: 9, axis: 'h' },
  building_g: { file: 'kaykit/building_G.gltf', fit: 14, axis: 'h' },
  building_h: { file: 'kaykit/building_H.gltf', fit: 10, axis: 'h' },
  streetlight: { file: 'kaykit/streetlight.gltf', fit: 5.5, axis: 'h' },
  trafficlight: { file: 'kaykit/trafficlight_A.gltf', fit: 4.5, axis: 'h' },
  bench: { file: 'kaykit/bench.gltf', fit: 1.8, axis: 'l' },
  bush: { file: 'kaykit/bush.gltf', fit: 1.1, axis: 'h' },
  firehydrant: { file: 'kaykit/firehydrant.gltf', fit: 0.8, axis: 'h' },
  dumpster: { file: 'kaykit/dumpster.gltf', fit: 1.4, axis: 'h' },
  trash: { file: 'kaykit/trash_A.gltf', fit: 1, axis: 'h' },
  watertower: { file: 'kaykit/watertower.gltf', fit: 14, axis: 'h' },
  // suburban (Kenney city kit)
  house_a: { file: 'kcity/building-type-a.glb', fit: 7, axis: 'h' },
  house_b: { file: 'kcity/building-type-b.glb', fit: 7, axis: 'h' },
  house_c: { file: 'kcity/building-type-c.glb', fit: 7.5, axis: 'h' },
  house_d: { file: 'kcity/building-type-d.glb', fit: 7, axis: 'h' },
  house_e: { file: 'kcity/building-type-e.glb', fit: 6.5, axis: 'h' },
  house_f: { file: 'kcity/building-type-f.glb', fit: 7.5, axis: 'h' },
  house_g: { file: 'kcity/building-type-g.glb', fit: 7, axis: 'h' },
  house_h: { file: 'kcity/building-type-h.glb', fit: 7, axis: 'h' },
  fence: { file: 'kcity/fence-1x4.glb', fit: 4, axis: 'l' },
  fence_low: { file: 'kcity/fence-low.glb', fit: 1, axis: 'l' },
  planter: { file: 'kcity/planter.glb', fit: 1.2, axis: 'l' },
  tree_city: { file: 'kcity/tree-large.glb', fit: 6.5, axis: 'h' },
  tree_city_small: { file: 'kcity/tree-small.glb', fit: 4, axis: 'h' },
  // nature (Kenney fantasy kit)
  tree: { file: 'kfantasy/tree.glb', fit: 7, axis: 'h' },
  tree_high: { file: 'kfantasy/tree-high.glb', fit: 9, axis: 'h' },
  tree_round: { file: 'kfantasy/tree-high-round.glb', fit: 8.5, axis: 'h' },
  tree_crooked: { file: 'kfantasy/tree-crooked.glb', fit: 7, axis: 'h' },
  tree_large: { file: 'kfantasy/tree-high-crooked.glb', fit: 9, axis: 'h' },
  rock: { file: 'kfantasy/rock-large.glb', fit: 2.2, axis: 'h' },
  rock_wide: { file: 'kfantasy/rock-wide.glb', fit: 1.4, axis: 'h' },
  rock_small: { file: 'kfantasy/rock-small.glb', fit: 0.6, axis: 'h' },
  windmill: { file: 'kfantasy/windmill.glb', fit: 12, axis: 'h' },
  watermill: { file: 'kfantasy/watermill.glb', fit: 7, axis: 'h' },
  // interior (KayKit furniture)
  couch: { file: 'furniture/couch_pillows.gltf', fit: 2.2, axis: 'l' },
  armchair: { file: 'furniture/armchair_pillows.gltf', fit: 1.0, axis: 'l' },
  table: { file: 'furniture/table_medium.gltf', fit: 1.6, axis: 'l' },
  table_low: { file: 'furniture/table_low.gltf', fit: 1.2, axis: 'l' },
  chair: { file: 'furniture/chair_A_wood.gltf', fit: 0.95, axis: 'h' },
  bed: { file: 'furniture/bed_double_A.gltf', fit: 2.2, axis: 'l' },
  shelf: { file: 'furniture/shelf_B_large_decorated.gltf', fit: 2, axis: 'h' },
  cabinet: { file: 'furniture/cabinet_medium_decorated.gltf', fit: 1.2, axis: 'h' },
  lamp: { file: 'furniture/lamp_standing.gltf', fit: 1.8, axis: 'h' },
  rug: { file: 'furniture/rug_rectangle_stripes_A.gltf', fit: 3, axis: 'l' },
  picture: { file: 'furniture/pictureframe_large_A.gltf', fit: 1, axis: 'l' },
  plant: { file: 'furniture/cactus_medium_A.gltf', fit: 0.9, axis: 'h' },
};

export type ModelId = keyof typeof MODELS;
export type Kit = Map<string, THREE.Object3D>;

let kitPromise: Promise<Kit> | null = null;

function normalise(root: THREE.Object3D, def: ModelDef) {
  const box = new THREE.Box3().setFromObject(root);
  const size = box.getSize(new THREE.Vector3());
  const ref = def.axis === 'h' ? size.y : Math.max(size.x, size.z);
  const k = ref > 0 ? def.fit / ref : 1;
  root.scale.multiplyScalar(k);
  const b2 = new THREE.Box3().setFromObject(root);
  const c = b2.getCenter(new THREE.Vector3());
  // put the model on the ground, centred
  root.position.x -= c.x;
  root.position.z -= c.z;
  root.position.y -= b2.min.y;
  const wrap = new THREE.Group();
  wrap.add(root);
  wrap.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.castShadow = true;
      m.receiveShadow = true;
      const mat = m.material as THREE.MeshStandardMaterial;
      if (mat && 'roughness' in mat) {
        mat.roughness = Math.max(0.55, mat.roughness ?? 0.8);
        mat.metalness = Math.min(0.15, mat.metalness ?? 0);
      }
    }
  });
  return wrap;
}

export function loadKit(ids: string[]): Promise<Kit> {
  if (kitPromise) return kitPromise;
  const loader = new GLTFLoader();
  const unique = [...new Set(ids)].filter((id) => MODELS[id]);
  kitPromise = Promise.all(
    unique.map((id) =>
      loader
        .loadAsync(staticFile(`models/${MODELS[id].file}`))
        .then((g) => [id, normalise(g.scene, MODELS[id])] as const)
        .catch((e) => {
          console.warn('model failed', id, e);
          return [id, null] as const;
        }),
    ),
  ).then((list) => {
    const kit: Kit = new Map();
    for (const [id, obj] of list) if (obj) kit.set(id, obj);
    return kit;
  });
  return kitPromise;
}

export function cloneModel(kit: Kit, id: string, tint?: string): THREE.Object3D | null {
  const src = kit.get(id);
  if (!src) return null;
  const c = src.clone(true);
  if (tint) {
    c.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && m.material) {
        const mat = (m.material as THREE.MeshStandardMaterial).clone();
        mat.color = new THREE.Color(tint).lerp(mat.color, 0.35);
        m.material = mat;
      }
    });
  }
  return c;
}
