import type { Beat, BeatActor } from './types';

export interface CamState {
  pos: [number, number, number];
  look: [number, number, number];
  fov: number;
  roll: number;
  focus: number; // focus distance for DOF
  blur: number; // bokeh scale
}

const easeOut = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const smooth = (x: number) => {
  const t = Math.min(1, Math.max(0, x));
  return t * t * t * (t * (t * 6 - 15) + 10);
};

export function actorPos(a: BeatActor, p: number): [number, number, number] {
  const x = a.to_x !== undefined ? a.x + (a.to_x - a.x) * smooth(p) : a.x;
  return [x, 0, a.z ?? 0];
}

function centroid(actors: BeatActor[], p: number): [number, number, number] {
  if (!actors.length) return [0, 0, 0];
  const s = actors.reduce((acc, a) => {
    const q = actorPos(a, p);
    return [acc[0] + q[0], 0, acc[2] + q[2]] as [number, number, number];
  }, [0, 0, 0] as [number, number, number]);
  return [s[0] / actors.length, 0, s[2] / actors.length];
}

/**
 * p = progress through the beat 0..1, secs = seconds into the beat, dur = beat length.
 * Moves are "ease-out bursts" (fast start, settle) followed by a slow creep,
 * so the frame is never frozen – this matches the reference channel's camera feel.
 */
// What an empty scene (no characters) should look at, per location: its most interesting view.
const SCENIC: Record<string, { pos: [number, number, number]; look: [number, number, number] }> = {
  sea: { pos: [6, 3, 12], look: [-4, 5, -30] },
  ship_deck: { pos: [1.5, 2.2, 7], look: [0, 6, -10] },
  beach: { pos: [0, 1.8, 9], look: [0, 1.6, -25] },
  mountain_top: { pos: [0, 2.2, 8], look: [0, 0, -60] },
  tea_hills: { pos: [0, 2.4, 9], look: [0, 3, -40] },
  campfire: { pos: [0, 1.6, 6], look: [0, 0.8, -1.6] },
  living_room: { pos: [0, 1.7, 5], look: [0, 1.4, -3] },
};

export function computeCamera(beat: Beat, p: number, secs: number, dur: number, speaker: string | null): CamState {
  const cam = beat.camera ?? {};
  if (!beat.actors.length && cam.shot !== 'pov_drive') {
    // no characters: a slow cinematic establishing shot of the place (never aim close-ups at empty ground)
    const sc = SCENIC[beat.location] ?? { pos: [0, 2.4, 10] as [number, number, number], look: [0, 1.8, -20] as [number, number, number] };
    const mv = cam.move ?? 'push_in';
    const k = smooth(p);
    let [x, y, z] = sc.pos;
    if (mv === 'pull_out') z += 3 * k;
    else if (mv === 'pan_left') x += 3 - 6 * k;
    else if (mv === 'pan_right') x += -3 + 6 * k;
    else if (mv === 'orbit') {
      const a = -0.35 + 0.7 * k;
      const r = Math.hypot(sc.pos[0] - sc.look[0], sc.pos[2] - sc.look[2]);
      x = sc.look[0] + Math.sin(a) * r;
      z = sc.look[2] + Math.cos(a) * r;
    } else if (mv === 'crane_down') y += 6 * (1 - easeOut(secs / Math.min(2, dur)));
    else if (mv === 'rise') y += 3 * k;
    else z -= 2.2 * k; // push_in / default
    return { pos: [x, y, z], look: sc.look, fov: 45, roll: cam.dutch ? (4 * Math.PI) / 180 : 0, focus: 30, blur: 0 };
  }
  const shot = cam.shot ?? (beat.actors.length > 1 ? 'two_shot' : 'medium');
  const move = cam.move ?? 'push_in';
  const actors = beat.actors;
  const targetId = cam.target ?? speaker ?? actors[0]?.id;
  const target = actors.find((a) => a.id === targetId) ?? actors[0];
  const tp = target ? actorPos(target, p) : [0, 0, 0];
  const c = centroid(actors, p);
  const headY = 1.16 * (target?.scale ?? 1); // head centre of a 1.75 m card

  const burst = easeOut(secs / Math.min(1.2, dur * 0.5)); // 0→1 in ~1 s
  const creep = p; // slow drift across the whole beat

  let dist = 5;
  let height = 1.6;
  let lookY = 1.1;
  let fov = 40;
  let fx = tp[0];
  let fz = tp[2];
  let side = 0.25; // horizontal angle offset (radians)
  let blur = 0;

  switch (shot) {
    case 'wide':
      dist = 11;
      height = 2.4;
      lookY = 1.4;
      fx = c[0];
      fz = c[2];
      fov = 42;
      break;
    case 'two_shot':
      dist = 6.2;
      height = 1.7;
      lookY = 1.2;
      fx = c[0];
      fz = c[2];
      fov = 40;
      blur = 2;
      break;
    case 'medium':
      dist = 3.6;
      height = 1.35;
      lookY = 0.95;
      blur = 3;
      break;
    case 'closeup':
      dist = 2.3;
      height = headY + 0.05;
      lookY = headY - 0.12;
      fov = 38;
      blur = 5;
      break;
    case 'extreme_closeup':
      dist = 1.35;
      height = headY + 0.05;
      lookY = headY;
      fov = 36;
      blur = 6;
      break;
    case 'low':
      dist = 3.2;
      height = 0.35;
      lookY = 1.2;
      fov = 46;
      blur = 2;
      break;
    case 'high':
      dist = 6;
      height = 5;
      lookY = 0.8;
      fx = c[0];
      fz = c[2];
      fov = 42;
      break;
    case 'aerial':
      dist = 11;
      height = 9;
      lookY = 0.6;
      fx = c[0];
      fz = c[2];
      fov = 45;
      side = 0.1;
      break;
    case 'over_shoulder': {
      const other = actors.find((a) => a.id !== targetId);
      if (other) {
        const op = actorPos(other, p);
        // camera just behind "other", looking at target
        const dx = tp[0] - op[0];
        const sgn = Math.sign(dx) || 1;
        return {
          pos: [op[0] - sgn * 0.9, 1.6, op[2] + 1.4 - creep * 0.2],
          look: [tp[0], headY - 0.1, tp[2]],
          fov: 38,
          roll: 0,
          focus: Math.hypot(dx, 1.4) + 0.5,
          blur: 5,
        };
      }
      dist = 2.5;
      break;
    }
    case 'pov_drive':
      return {
        pos: [-20 + secs * 9, 1.25, -5.9],
        look: [-10 + secs * 9, 1.1, -5.6],
        fov: 55,
        roll: Math.sin(secs * 2) * 0.004,
        focus: 30,
        blur: 0,
      };
  }

  // ---- moves
  let ang = side;
  let rise = 0;
  let k = 1; // distance multiplier
  let px = 0;
  switch (move) {
    case 'push_in':
      k = 1.18 - 0.14 * burst - 0.06 * creep;
      break;
    case 'pull_out':
      k = 0.82 + 0.2 * burst + 0.06 * creep;
      break;
    case 'pan_left':
      px = 1.4 - 1.6 * burst - 0.3 * creep;
      break;
    case 'pan_right':
      px = -1.4 + 1.6 * burst + 0.3 * creep;
      break;
    case 'orbit':
      ang = side - 0.5 + 0.8 * smooth(p);
      break;
    case 'crane_down':
      rise = 4 * (1 - burst) + 0.3 * (1 - creep);
      break;
    case 'rise':
      rise = 2.5 * smooth(p);
      break;
    case 'whip': {
      const w = easeOut(secs / 0.3);
      ang = side + (1 - w) * 1.1;
      k = 1 - 0.04 * creep;
      break;
    }
    case 'dolly_zoom': {
      const d = smooth(p);
      k = 0.75 + 0.9 * d;
      fov = fov / (0.75 + 0.9 * d) * 0.95;
      break;
    }
    case 'follow':
      px = 0;
      k = 1 - 0.05 * creep;
      break;
    case 'static':
    default:
      k = 1 - 0.04 * creep;
  }

  const d = dist * k;
  const pos: [number, number, number] = [fx + Math.sin(ang) * d + px, height + rise, fz + Math.cos(ang) * d];
  const look: [number, number, number] = [fx + px * 0.6, lookY, fz];
  const roll = cam.dutch ? (4.5 * Math.PI) / 180 : 0;
  const focus = Math.hypot(pos[0] - tp[0], pos[1] - headY, pos[2] - tp[2]);
  return { pos, look, fov, roll, focus, blur };
}
