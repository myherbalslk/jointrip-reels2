// 2D cartoon characters drawn with Canvas2D (flat "deadpan bean-head" style:
// white round head, small close-set eyes with heavy lids, pear body, noodle limbs,
// white mittens). The canvas becomes a texture on a lit billboard in the 3D world.

export type Expression =
  | 'neutral'
  | 'happy'
  | 'laugh'
  | 'angry'
  | 'furious'
  | 'shock'
  | 'sad'
  | 'smug'
  | 'worried'
  | 'sleepy'
  | 'cry'
  | 'determined'
  | 'confused';

export type Pose =
  | 'stand'
  | 'walk'
  | 'run'
  | 'point'
  | 'wave'
  | 'arms_up'
  | 'celebrate'
  | 'facepalm'
  | 'shrug'
  | 'think'
  | 'hands_hips'
  | 'sit'
  | 'fall'
  | 'phone'
  | 'carry'
  | 'scared'
  | 'work';

export interface Look {
  shirt: string;
  pants: string;
  hat?: 'none' | 'cap' | 'sunhat' | 'police' | 'helmet' | 'headscarf' | 'straw' | 'beanie';
  hatColor?: string;
  hair?: 'none' | 'short' | 'bun' | 'long' | 'curly' | 'pony' | 'bald';
  hairColor?: string;
  facial?: 'none' | 'mustache' | 'beard' | 'stubble';
  glasses?: boolean;
  sunglasses?: boolean;
  bottom?: 'pants' | 'shorts' | 'sarong' | 'skirt' | 'dress';
  pattern?: 'none' | 'stripes' | 'checks' | 'dots' | 'floral';
  pattern2?: string;
  tie?: string;
  backpack?: string;
  height?: number; // 0.8 (kid) .. 1.15 (tall)
  build?: number; // 0.85 thin .. 1.25 wide
  skin?: string; // head/hand colour, default white (channel style)
}

export const W = 512;
export const H = 1024;
const INK = '#2a1612';
const LIMB = '#2b2230';
const MITTEN = '#ffffff';

interface Joints {
  lean: number; // deg body lean (+ = right)
  bob: number; // px up
  headTilt: number;
  lSh: number; // shoulder angle deg (0 = down, + = out/up)
  lEl: number; // elbow bend deg
  rSh: number;
  rEl: number;
  lHip: number; // + = forward (to the right of canvas)
  rHip: number;
  lKnee: number;
  rKnee: number;
  rot: number; // whole-body rotation (fall)
  squash: number;
  prop?: 'phone' | 'box';
}

const D = Math.PI / 180;

export function poseJoints(pose: Pose, t: number, seed = 0): Joints {
  const j: Joints = { lean: 0, bob: 0, headTilt: Math.sin(t * 1.3 + seed) * 2, lSh: 8, lEl: 10, rSh: 8, rEl: 10, lHip: 3, rHip: -3, lKnee: 0, rKnee: 0, rot: 0, squash: 1 };
  const breathe = Math.sin(t * 2.4 + seed) * 2;
  j.bob = breathe;
  switch (pose) {
    case 'walk': {
      const p = t * 7 + seed;
      const s = Math.sin(p);
      j.lHip = s * 24;
      j.rHip = -s * 24;
      j.lKnee = Math.max(0, -Math.cos(p)) * 25;
      j.rKnee = Math.max(0, Math.cos(p)) * 25;
      j.lSh = 10 - s * 22;
      j.rSh = 10 + s * 22;
      j.bob = Math.abs(Math.cos(p)) * 14;
      j.lean = 4;
      break;
    }
    case 'run': {
      const p = t * 12 + seed;
      const s = Math.sin(p);
      j.lHip = s * 42;
      j.rHip = -s * 42;
      j.lKnee = Math.max(0, -Math.cos(p)) * 60;
      j.rKnee = Math.max(0, Math.cos(p)) * 60;
      j.lSh = 20 - s * 50;
      j.rSh = 20 + s * 50;
      j.lEl = 70;
      j.rEl = 70;
      j.bob = Math.abs(Math.cos(p)) * 26;
      j.lean = 12;
      break;
    }
    case 'point':
      j.rSh = 95;
      j.rEl = 0;
      j.lean = 3;
      break;
    case 'wave':
      j.rSh = 150 + Math.sin(t * 10) * 18;
      j.rEl = 20 + Math.sin(t * 10) * 20;
      break;
    case 'arms_up':
      j.lSh = 160 + Math.sin(t * 9) * 8;
      j.rSh = 160 - Math.sin(t * 9) * 8;
      j.lEl = 10;
      j.rEl = 10;
      j.bob = Math.abs(Math.sin(t * 9)) * 10;
      break;
    case 'celebrate': {
      const b = Math.abs(Math.sin(t * 7));
      j.lSh = 150;
      j.rSh = 150;
      j.lEl = 30;
      j.rEl = 30;
      j.bob = b * 60;
      j.lHip = -10 * b;
      j.rHip = 10 * b;
      break;
    }
    case 'facepalm':
      j.rSh = 120;
      j.rEl = 140;
      j.headTilt = 8;
      j.lean = 4;
      break;
    case 'shrug':
      j.lSh = 60;
      j.rSh = 60;
      j.lEl = -95;
      j.rEl = -95;
      j.headTilt = -6;
      j.bob = 6 + Math.abs(Math.sin(t * 3)) * 6;
      break;
    case 'think':
      j.rSh = 70;
      j.rEl = 150;
      j.lSh = 35;
      j.lEl = 100;
      j.headTilt = 7;
      break;
    case 'hands_hips':
      j.lSh = 40;
      j.rSh = 40;
      j.lEl = -110;
      j.rEl = -110;
      j.lHip = 8;
      j.rHip = -8;
      break;
    case 'sit':
      j.lHip = 85;
      j.rHip = 80;
      j.lKnee = -85;
      j.rKnee = -80;
      j.bob = -170;
      j.lSh = 20;
      j.rSh = 20;
      j.lEl = 60;
      j.rEl = 60;
      break;
    case 'fall':
      j.rot = -78;
      j.lSh = 140;
      j.rSh = 120;
      j.lHip = 25;
      j.rHip = -15;
      j.bob = -40;
      break;
    case 'phone':
      j.rSh = 55;
      j.rEl = 125;
      j.headTilt = 6;
      j.prop = 'phone';
      break;
    case 'carry':
      j.lSh = 60;
      j.rSh = 60;
      j.lEl = 70;
      j.rEl = 70;
      j.prop = 'box';
      break;
    case 'scared': {
      const sh = Math.sin(t * 40) * 3;
      j.lSh = 110;
      j.rSh = 110;
      j.lEl = 120;
      j.rEl = 120;
      j.lean = -6 + sh;
      j.lHip = 10;
      j.rHip = -14;
      j.lKnee = 12;
      j.rKnee = 12;
      break;
    }
    case 'work': {
      // pulling a rope / scrubbing: both arms reach forward and pull back in rhythm
      const w = Math.sin(t * 5 + seed);
      j.lSh = 75 + w * 25;
      j.rSh = 70 - w * 25;
      j.lEl = 40 - w * 20;
      j.rEl = 40 + w * 20;
      j.lean = 6 + w * 3;
      j.lKnee = 10;
      j.rKnee = 4;
      j.bob = Math.abs(w) * 6;
      break;
    }
    case 'stand':
    default:
      break;
  }
  return j;
}

// ------------------------------------------------------------------ drawing helpers
function outlineFill(ctx: CanvasRenderingContext2D, fill: string, lw = 7) {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = lw;
  ctx.strokeStyle = INK;
  ctx.stroke();
}

function shade(hex: string, k: number) {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = Math.min(255, Math.max(0, ((n >> 16) & 255) * k));
  const g = Math.min(255, Math.max(0, ((n >> 8) & 255) * k));
  const b = Math.min(255, Math.max(0, (n & 255) * k));
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}

function limb(ctx: CanvasRenderingContext2D, x: number, y: number, a1: number, a2: number, l1: number, l2: number, side: number, width: number, color: string) {
  // a1 measured from straight down, side = -1 left / +1 right (mirrors outward direction)
  const ang1 = a1 * D * side;
  const ex = x + Math.sin(ang1) * l1;
  const ey = y + Math.cos(ang1) * l1;
  const ang2 = ang1 + a2 * D * side;
  const hx = ex + Math.sin(ang2) * l2;
  const hy = ey + Math.cos(ang2) * l2;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.quadraticCurveTo(ex, ey, hx, hy);
  ctx.strokeStyle = INK;
  ctx.lineWidth = width + 8;
  ctx.stroke();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
  return { ex, ey, hx, hy, ang2 };
}

function mitten(ctx: CanvasRenderingContext2D, x: number, y: number, r = 20, skin = MITTEN) {
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 1.08, 0, 0, Math.PI * 2);
  outlineFill(ctx, skin, 6);
}

function eyes(ctx: CanvasRenderingContext2D, cx: number, cy: number, e: Expression, look: number, blink: boolean, skin: string) {
  const gap = 36;
  const rx = 13;
  const ry = 18;
  for (const s of [-1, 1]) {
    const x = cx + s * gap + look * 6;
    const y = cy;
    if (blink || e === 'laugh' || (e === 'happy' && false)) {
      ctx.beginPath();
      if (e === 'laugh') {
        ctx.moveTo(x - 14, y + 4);
        ctx.quadraticCurveTo(x, y - 16, x + 14, y + 4);
      } else {
        ctx.moveTo(x - 14, y + 2);
        ctx.lineTo(x + 14, y + 2);
      }
      ctx.lineWidth = 7;
      ctx.strokeStyle = INK;
      ctx.stroke();
      continue;
    }
    let erx = rx;
    let ery = ry;
    if (e === 'shock') {
      erx = 22;
      ery = 26;
    }
    if (e === 'shock') {
      ctx.beginPath();
      ctx.ellipse(x, y, erx, ery, 0, 0, Math.PI * 2);
      outlineFill(ctx, '#ffffff', 5);
      ctx.beginPath();
      ctx.ellipse(x + look * 4, y + 2, 7, 8, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#111';
      ctx.fill();
      continue;
    }
    ctx.beginPath();
    ctx.ellipse(x, y, erx, ery, 0, 0, Math.PI * 2);
    ctx.fillStyle = e === 'furious' ? '#d21f1f' : '#141414';
    ctx.fill();
    if (e === 'furious') {
      ctx.beginPath();
      ctx.ellipse(x, y, 5, 6, 0, 0, Math.PI * 2);
      ctx.fillStyle = '#ffdd55';
      ctx.fill();
    }
    // heavy flat lid (the deadpan look)
    const lid: Record<Expression, number> = {
      neutral: 0.5, happy: 0.25, laugh: 0, angry: 0.55, furious: 0.45, shock: 0, sad: 0.45, smug: 0.62, worried: 0.3,
      sleepy: 0.85, cry: 0.5, determined: 0.55, confused: 0.4,
    };
    const l = lid[e];
    if (l > 0) {
      let slant = 0;
      if (e === 'angry' || e === 'furious' || e === 'determined') slant = s * -0.35;
      if (e === 'sad' || e === 'worried' || e === 'cry') slant = s * 0.35;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(slant);
      ctx.beginPath();
      const top = -ery - 4;
      const cut = -ery + 2 * ery * l;
      ctx.rect(-erx - 6, top, erx * 2 + 12, cut - top);
      ctx.fillStyle = skin;
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(-erx - 4, cut);
      ctx.lineTo(erx + 4, cut);
      ctx.lineWidth = 6;
      ctx.strokeStyle = INK;
      ctx.stroke();
      ctx.restore();
    }
  }
  // brows for strong emotions
  const brow = (dy: number, tilt: number) => {
    for (const s of [-1, 1]) {
      const x = cx + s * gap + look * 6;
      ctx.beginPath();
      ctx.moveTo(x - 18, cy - 34 + dy - s * tilt);
      ctx.lineTo(x + 18, cy - 34 + dy + s * tilt);
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.strokeStyle = INK;
      ctx.stroke();
    }
  };
  if (e === 'angry' || e === 'furious' || e === 'determined') brow(6, 9);
  if (e === 'sad' || e === 'worried' || e === 'cry') brow(0, -8);
  if (e === 'shock') brow(-14, 0);
  if (e === 'confused') {
    const x = cx + 36 + look * 6;
    ctx.beginPath();
    ctx.moveTo(x - 16, cy - 46);
    ctx.lineTo(x + 16, cy - 40);
    ctx.lineWidth = 8;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
  if (e === 'smug') {
    const x = cx - 36 + look * 6;
    ctx.beginPath();
    ctx.moveTo(x - 16, cy - 44);
    ctx.quadraticCurveTo(x, cy - 54, x + 16, cy - 44);
    ctx.lineWidth = 7;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }
}

function mouth(ctx: CanvasRenderingContext2D, cx: number, cy: number, e: Expression, talk: number, look: number) {
  const x = cx + look * 6;
  ctx.lineCap = 'round';
  ctx.strokeStyle = INK;
  ctx.lineWidth = 6;
  const open = talk; // 0..1
  if (e === 'shock' || e === 'scared' as Expression) {
    ctx.beginPath();
    ctx.ellipse(x, cy + 6, 14, 18 + open * 6, 0, 0, Math.PI * 2);
    outlineFill(ctx, '#4a1414', 5);
    return;
  }
  if (e === 'laugh' || (open > 0.15 && (e === 'happy' || e === 'celebrate' as Expression))) {
    ctx.beginPath();
    ctx.moveTo(x - 24, cy - 2);
    ctx.quadraticCurveTo(x, cy + 34 + open * 8, x + 24, cy - 2);
    ctx.closePath();
    outlineFill(ctx, '#4a1414', 5);
    return;
  }
  if (open > 0.15) {
    ctx.beginPath();
    ctx.ellipse(x, cy + 4, 11, 4 + open * 12, 0, 0, Math.PI * 2);
    outlineFill(ctx, '#4a1414', 5);
    return;
  }
  ctx.beginPath();
  switch (e) {
    case 'happy':
    case 'smug':
      ctx.moveTo(x - 16, cy);
      ctx.quadraticCurveTo(x + (e === 'smug' ? 8 : 0), cy + 14, x + 18, cy - (e === 'smug' ? 6 : 0));
      break;
    case 'sad':
    case 'cry':
    case 'angry':
    case 'furious':
      ctx.moveTo(x - 14, cy + 8);
      ctx.quadraticCurveTo(x, cy - 6, x + 14, cy + 8);
      break;
    case 'worried':
      ctx.moveTo(x - 16, cy + 4);
      ctx.quadraticCurveTo(x - 8, cy - 4, x, cy + 4);
      ctx.quadraticCurveTo(x + 8, cy + 12, x + 16, cy + 4);
      break;
    case 'determined':
      ctx.moveTo(x - 14, cy + 4);
      ctx.lineTo(x + 14, cy + 4);
      break;
    default:
      // tiny deadpan frown
      ctx.moveTo(x - 9, cy + 6);
      ctx.quadraticCurveTo(x, cy + 1, x + 9, cy + 6);
  }
  ctx.stroke();
}

// ------------------------------------------------------------------ main draw
export interface DrawState {
  look: Look;
  pose: Pose;
  expr: Expression;
  t: number; // seconds
  talk: number; // 0..1 mouth open
  gaze: number; // -1..1 eye direction
  seed: number;
}

export function drawCharacter(ctx: CanvasRenderingContext2D, s: DrawState) {
  const { look } = s;
  const skin = look.skin ?? '#ffffff';
  const j = poseJoints(s.pose, s.t, s.seed);
  const build = look.build ?? 1;
  ctx.clearRect(0, 0, W, H);
  ctx.save();
  // overall transform: feet anchored at (256, 1000)
  ctx.translate(256, 1000);
  ctx.rotate(j.rot * D);
  ctx.translate(0, -j.bob);
  ctx.translate(-256, -1000);

  const hipY = 690;
  const shY = 470;
  const headCx = 256;
  const headCy = 345;

  // ---------- legs (behind body)
  const legColor = look.bottom === 'shorts' || look.bottom === 'skirt' || look.bottom === 'dress' ? LIMB : look.pants;
  const legW = look.bottom === 'pants' || !look.bottom ? 26 : 13;
  const legs = [
    { x: 256 - 34 * build, hip: j.lHip, knee: j.lKnee },
    { x: 256 + 34 * build, hip: j.rHip, knee: j.rKnee },
  ];
  for (const L of legs) {
    const a1 = -L.hip; // forward = right of canvas
    const r = limb(ctx, L.x, hipY, a1, L.knee, 150, 150, 1, look.bottom === 'sarong' ? 13 : legW, look.bottom === 'sarong' ? LIMB : legColor);
    // shoe
    ctx.beginPath();
    ctx.ellipse(r.hx + 12, r.hy + 4, 26, 13, 0, 0, Math.PI * 2);
    outlineFill(ctx, '#2a2a2a', 5);
  }

  // ---------- backpack (behind)
  if (look.backpack) {
    ctx.beginPath();
    ctx.roundRect(256 - 120 * build, 470, 60, 170, 20);
    outlineFill(ctx, look.backpack, 6);
  }

  // ---------- body
  ctx.save();
  ctx.translate(256, hipY);
  ctx.rotate(j.lean * D);
  ctx.translate(-256, -hipY);

  const bw = 92 * build; // half width at hips
  const tw = 64 * build; // half width at shoulders
  const bodyPath = () => {
    ctx.beginPath();
    ctx.moveTo(256 - tw, shY);
    ctx.bezierCurveTo(256 - tw - 10, shY + 80, 256 - bw - 12, hipY - 60, 256 - bw, hipY + 20);
    ctx.quadraticCurveTo(256, hipY + 58, 256 + bw, hipY + 20);
    ctx.bezierCurveTo(256 + bw + 12, hipY - 60, 256 + tw + 10, shY + 80, 256 + tw, shY);
    ctx.quadraticCurveTo(256, shY - 22, 256 - tw, shY);
    ctx.closePath();
  };
  bodyPath();
  ctx.fillStyle = look.shirt;
  ctx.fill();
  // pattern
  if (look.pattern && look.pattern !== 'none') {
    ctx.save();
    bodyPath();
    ctx.clip();
    ctx.strokeStyle = look.pattern2 ?? shade(look.shirt, 0.7);
    ctx.fillStyle = look.pattern2 ?? shade(look.shirt, 0.7);
    if (look.pattern === 'stripes') {
      ctx.lineWidth = 14;
      for (let y = shY; y < hipY + 60; y += 38) {
        ctx.beginPath();
        ctx.moveTo(100, y);
        ctx.lineTo(420, y);
        ctx.stroke();
      }
    } else if (look.pattern === 'checks') {
      ctx.lineWidth = 9;
      ctx.globalAlpha = 0.7;
      for (let x = 120; x < 420; x += 36) {
        ctx.beginPath();
        ctx.moveTo(x, shY - 30);
        ctx.lineTo(x, hipY + 60);
        ctx.stroke();
      }
      for (let y = shY; y < hipY + 60; y += 36) {
        ctx.beginPath();
        ctx.moveTo(100, y);
        ctx.lineTo(420, y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (look.pattern === 'dots' || look.pattern === 'floral') {
      for (let y = shY + 10; y < hipY + 60; y += 40)
        for (let x = 140 + ((y / 40) % 2) * 20; x < 400; x += 42) {
          ctx.beginPath();
          ctx.arc(x, y, look.pattern === 'floral' ? 9 : 6, 0, Math.PI * 2);
          ctx.fill();
        }
    }
    ctx.restore();
  }
  // soft cel shadow on the right side
  ctx.save();
  bodyPath();
  ctx.clip();
  ctx.fillStyle = 'rgba(40,20,60,0.16)';
  ctx.beginPath();
  ctx.ellipse(256 + bw * 0.95, hipY - 40, bw * 0.45, 260, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  bodyPath();
  ctx.lineWidth = 7;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // sarong / skirt / dress wrap over hips
  if (look.bottom === 'sarong' || look.bottom === 'skirt' || look.bottom === 'dress') {
    const top = look.bottom === 'dress' ? shY + 120 : hipY - 30;
    const len = look.bottom === 'sarong' ? 250 : look.bottom === 'dress' ? 210 : 150;
    ctx.beginPath();
    ctx.moveTo(256 - bw - 4, top);
    ctx.lineTo(256 - bw - 22, hipY + len - 40);
    ctx.quadraticCurveTo(256, hipY + len - 20, 256 + bw + 22, hipY + len - 40);
    ctx.lineTo(256 + bw + 4, top);
    ctx.closePath();
    outlineFill(ctx, look.pants, 7);
    if (look.bottom === 'sarong') {
      ctx.strokeStyle = shade(look.pants, 0.65);
      ctx.lineWidth = 8;
      for (let k = 0; k < 3; k++) {
        ctx.beginPath();
        ctx.moveTo(256 - bw - 8 - k * 4, top + 50 + k * 60);
        ctx.lineTo(256 + bw + 8 + k * 4, top + 50 + k * 60);
        ctx.stroke();
      }
    }
  }
  // tie / collar
  if (look.tie) {
    ctx.beginPath();
    ctx.moveTo(256, shY - 8);
    ctx.lineTo(244, shY + 20);
    ctx.lineTo(256, shY + 150);
    ctx.lineTo(268, shY + 20);
    ctx.closePath();
    outlineFill(ctx, look.tie, 5);
  }
  ctx.beginPath();
  ctx.moveTo(256 - 34, shY - 8);
  ctx.lineTo(256, shY + 22);
  ctx.lineTo(256 + 34, shY - 8);
  ctx.lineWidth = 6;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // ---------- arms
  const arms = [
    { x: 256 - tw + 6, a: j.lSh, e: j.lEl, side: -1 },
    { x: 256 + tw - 6, a: j.rSh, e: j.rEl, side: 1 },
  ];
  const hands: { x: number; y: number }[] = [];
  for (const A of arms) {
    const r = limb(ctx, A.x, shY + 14, A.a, A.e, 112, 105, A.side, 12, LIMB);
    hands.push({ x: r.hx, y: r.hy });
  }
  if (j.prop === 'box') {
    ctx.beginPath();
    ctx.rect(256 - 80, shY + 70, 160, 120);
    outlineFill(ctx, '#c8955a', 7);
  }
  for (const h of hands) mitten(ctx, h.x, h.y, 20, skin);
  if (j.prop === 'phone') {
    const h = hands[1];
    ctx.beginPath();
    ctx.roundRect(h.x - 16, h.y - 46, 32, 56, 6);
    outlineFill(ctx, '#222', 4);
  }
  ctx.restore(); // body lean

  // ---------- head
  ctx.save();
  ctx.translate(headCx + Math.sin(j.lean * D) * 220, headCy);
  ctx.rotate((j.headTilt + j.lean * 0.5) * D);
  ctx.translate(-headCx, -headCy);
  const hrx = 132;
  const hry = 124;

  // hair behind
  const hc = look.hairColor ?? '#1c1410';
  if (look.hair === 'long' || look.hair === 'pony') {
    ctx.beginPath();
    if (look.hair === 'long') ctx.roundRect(headCx - hrx - 14, headCy - hry, (hrx + 14) * 2, hry * 2 + 70, [hrx, hrx, 40, 40]);
    else ctx.ellipse(headCx - hrx + 10, headCy + 40, 40, 90, 0.3, 0, Math.PI * 2);
    outlineFill(ctx, hc, 7);
  }
  if (look.hair === 'bun') {
    ctx.beginPath();
    ctx.arc(headCx, headCy - hry - 18, 42, 0, Math.PI * 2);
    outlineFill(ctx, hc, 7);
  }
  if (look.hat === 'headscarf') {
    ctx.beginPath();
    ctx.ellipse(headCx, headCy + 10, hrx + 22, hry + 26, 0, 0, Math.PI * 2);
    outlineFill(ctx, look.hatColor ?? '#8e44ad', 7);
  }

  // skull
  ctx.beginPath();
  ctx.ellipse(headCx, headCy, hrx, hry, 0, 0, Math.PI * 2);
  ctx.fillStyle = skin;
  ctx.fill();
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(60,40,90,0.10)';
  ctx.beginPath();
  ctx.ellipse(headCx + 70, headCy + 50, 110, 120, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.beginPath();
  ctx.ellipse(headCx, headCy, hrx, hry, 0, 0, Math.PI * 2);
  ctx.lineWidth = 8;
  ctx.strokeStyle = INK;
  ctx.stroke();

  // hair front
  if (look.hair === 'short' || look.hair === 'curly' || look.hair === 'bun' || look.hair === 'long' || look.hair === 'pony') {
    ctx.beginPath();
    ctx.ellipse(headCx, headCy - 30, hrx + 4, hry - 10, 0, Math.PI * 1.02, Math.PI * 1.98);
    if (look.hair === 'curly') {
      for (let a = 0; a <= 8; a++) {
        const ang = Math.PI * (1.05 + a * 0.11);
        ctx.moveTo(headCx + Math.cos(ang) * (hrx + 6), headCy - 30 + Math.sin(ang) * (hry - 6));
        ctx.arc(headCx + Math.cos(ang) * (hrx - 6), headCy - 30 + Math.sin(ang) * (hry - 16), 24, 0, Math.PI * 2);
      }
    }
    ctx.quadraticCurveTo(headCx, headCy - 70, headCx - hrx + 2, headCy - 34);
    outlineFill(ctx, hc, 7);
  }

  const gaze = s.gaze;
  // blink every ~2-4 s for 4 frames
  const bt = (s.t + s.seed * 0.77) % 3.3;
  const blink = bt < 0.13 && s.expr !== 'shock';
  const eyeY = headCy - 18;
  eyes(ctx, headCx, eyeY, s.expr, gaze, blink, skin);
  if (look.glasses || look.sunglasses) {
    for (const sx of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(headCx + sx * 36 + gaze * 6, eyeY, 30, 24, 0, 0, Math.PI * 2);
      if (look.sunglasses) outlineFill(ctx, '#151515', 6);
      else {
        ctx.lineWidth = 6;
        ctx.strokeStyle = INK;
        ctx.stroke();
      }
    }
    ctx.beginPath();
    ctx.moveTo(headCx - 6 + gaze * 6, eyeY - 4);
    ctx.lineTo(headCx + 6 + gaze * 6, eyeY - 4);
    ctx.stroke();
  }
  const mouthY = headCy + 52;
  if (look.facial === 'mustache') {
    ctx.beginPath();
    ctx.ellipse(headCx + gaze * 6 - 18, mouthY - 16, 24, 12, 0.25, 0, Math.PI * 2);
    ctx.ellipse(headCx + gaze * 6 + 18, mouthY - 16, 24, 12, -0.25, 0, Math.PI * 2);
    ctx.fillStyle = hc;
    ctx.fill();
  }
  if (look.facial === 'beard' || look.facial === 'stubble') {
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(headCx, headCy, hrx - 4, hry - 4, 0, 0.15 * Math.PI, 0.85 * Math.PI);
    ctx.closePath();
    ctx.fillStyle = look.facial === 'beard' ? hc : 'rgba(40,30,30,0.22)';
    ctx.fill();
    ctx.restore();
  }
  mouth(ctx, headCx, mouthY, s.expr, s.talk, gaze);

  // tears / sweat / sleepy z
  if (s.expr === 'cry') {
    ctx.fillStyle = '#5ab8ff';
    for (const sx of [-1, 1]) {
      const yy = eyeY + 20 + ((s.t * 120) % 80);
      ctx.beginPath();
      ctx.ellipse(headCx + sx * 40, yy, 8, 12, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  if (s.expr === 'worried') {
    ctx.beginPath();
    ctx.ellipse(headCx + 110, headCy - 50 + Math.sin(s.t * 4) * 4, 12, 18, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#7fd0ff';
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.strokeStyle = INK;
    ctx.stroke();
  }

  // hats
  const hatC = look.hatColor ?? '#c0392b';
  switch (look.hat) {
    case 'cap':
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 60, hrx - 4, 86, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      outlineFill(ctx, hatC, 7);
      ctx.beginPath();
      ctx.ellipse(headCx + 70, headCy - 62, 86, 18, 0, 0, Math.PI * 2);
      outlineFill(ctx, shade(hatC, 0.8), 7);
      break;
    case 'police':
      ctx.beginPath();
      ctx.moveTo(headCx - 120, headCy - 70);
      ctx.lineTo(headCx - 100, headCy - 170);
      ctx.quadraticCurveTo(headCx, headCy - 210, headCx + 100, headCy - 170);
      ctx.lineTo(headCx + 120, headCy - 70);
      ctx.closePath();
      outlineFill(ctx, hatC, 7);
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 70, 150, 22, 0, 0, Math.PI * 2);
      outlineFill(ctx, '#1a1a1a', 7);
      ctx.beginPath();
      ctx.arc(headCx, headCy - 125, 18, 0, Math.PI * 2);
      outlineFill(ctx, '#f2c94c', 5);
      break;
    case 'sunhat':
    case 'straw':
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 74, 205, 34, 0, 0, Math.PI * 2);
      outlineFill(ctx, look.hat === 'straw' ? '#e8c46a' : hatC, 7);
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 98, 112, 70, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      outlineFill(ctx, look.hat === 'straw' ? '#e0b85a' : hatC, 7);
      ctx.beginPath();
      ctx.rect(headCx - 110, headCy - 112, 220, 18);
      ctx.fillStyle = shade(hatC, 0.6);
      ctx.fill();
      break;
    case 'helmet':
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 30, hrx + 16, hry + 6, 0, Math.PI * 0.93, Math.PI * 2.07);
      ctx.closePath();
      outlineFill(ctx, hatC, 7);
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 40, hrx - 10, 30, 0, 0, Math.PI);
      ctx.fillStyle = 'rgba(120,180,220,0.55)';
      ctx.fill();
      break;
    case 'beanie':
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 52, hrx, 100, 0, Math.PI, Math.PI * 2);
      ctx.closePath();
      outlineFill(ctx, hatC, 7);
      ctx.beginPath();
      ctx.arc(headCx, headCy - 160, 22, 0, Math.PI * 2);
      outlineFill(ctx, '#fff', 6);
      break;
    case 'headscarf':
      ctx.beginPath();
      ctx.ellipse(headCx, headCy - 6, hrx + 20, hry + 18, 0, Math.PI * 1.1, Math.PI * 1.9);
      ctx.closePath();
      outlineFill(ctx, hatC, 7);
      break;
  }
  ctx.restore(); // head
  ctx.restore(); // overall
}
