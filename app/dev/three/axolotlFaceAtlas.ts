/**
 * Crisp 2D Canvas Vector Face Texture Generator for the 3D Toon Axolotl (Round 3).
 *
 * Upgraded per Dream Loop R2 critique:
 *   - Airier, ~10% larger turnaround spiral eyes positioned cleanly inside cheek curve
 *     (never clipping in 3/4 view) and lifted slightly above the wavy smile
 *   - Attack: bolder slanted angry-cute eyebrows right above `> <` eyes + giant roaring
 *     `D`-mouth (#6B2532 interior + #F08A8F coral tongue)
 *   - Cheer: taller rounder joyful Sanrio giggle mouth + crisp `> <` eyes
 *   - Hurt: REMOVED off-model white `///` hatch marks; replaced with huge, lush soft
 *     airbrushed radial rosy blush clouds (~2.3x radius!) + narrower `> <` eyes + soft
 *     curved cheek-puff dimple arcs `( w )`
 *
 * Strictly dev-only (`app/dev/` is stripped from production builds).
 */
import * as THREE from 'three';

export type AxolotlExpressionId =
  | 'neutral'
  | 'idle_blink'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy';

const INK = '#231A16';
const BLUSH_BASE = '#E58880';
const BLUSH_HURT = '#E87770';
const MOUTH_DARK = '#6B2532';
const TONGUE_CORAL = '#F08A8F';

function drawBlush(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  softRadius = 0.65
) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
  grad.addColorStop(0, color);
  grad.addColorStop(softRadius, color);
  grad.addColorStop(1, 'rgba(232, 119, 112, 0)');
  ctx.globalAlpha = alpha;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSpiralEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  mirror: boolean
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (mirror) ctx.scale(-1, 1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = 20.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Airy, wide-spaced Ref #08 calligraphic spiral (~2.15 turns)
  const turns = 2.15;
  const steps = 120;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = -0.22 + t * turns * Math.PI * 2;
    const r = maxR * (0.14 + 0.86 * t);
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 1.06;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWavySmile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  amp: number,
  lineW = 16.5
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - halfW, cy - amp * 0.28);
  ctx.bezierCurveTo(
    cx - halfW * 0.56,
    cy + amp * 1.22,
    cx - halfW * 0.22,
    cy - amp * 0.92,
    cx,
    cy - amp * 0.50
  );
  ctx.bezierCurveTo(
    cx + halfW * 0.22,
    cy - amp * 0.92,
    cx + halfW * 0.56,
    cy + amp * 1.22,
    cx + halfW,
    cy - amp * 0.28
  );
  ctx.stroke();
  ctx.restore();
}

function drawChevronEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  dir: 1 | -1,
  w: number,
  h: number
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 21;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - dir * w, cy - h);
  ctx.quadraticCurveTo(cx + dir * w * 0.14, cy - h * 0.20, cx + dir * w, cy);
  ctx.quadraticCurveTo(cx + dir * w * 0.14, cy + h * 0.20, cx - dir * w, cy + h);
  ctx.stroke();
  ctx.restore();
}

function drawOpenGiggleMouth(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  depth: number
) {
  ctx.save();
  const buildPath = () => {
    ctx.beginPath();
    ctx.moveTo(cx - halfW, cy - 10);
    ctx.bezierCurveTo(
      cx - halfW * 0.5,
      cy + 16,
      cx - halfW * 0.18,
      cy - 20,
      cx,
      cy - 16
    );
    ctx.bezierCurveTo(
      cx + halfW * 0.18,
      cy - 20,
      cx + halfW * 0.5,
      cy + 16,
      cx + halfW,
      cy - 10
    );
    ctx.bezierCurveTo(
      cx + halfW * 0.96,
      cy + depth * 1.06,
      cx - halfW * 0.96,
      cy + depth * 1.06,
      cx - halfW,
      cy - 10
    );
    ctx.closePath();
  };

  buildPath();
  ctx.fillStyle = MOUTH_DARK;
  ctx.fill();

  ctx.save();
  buildPath();
  ctx.clip();
  ctx.fillStyle = TONGUE_CORAL;
  ctx.beginPath();
  ctx.ellipse(cx, cy + depth * 0.84, halfW * 0.80, depth * 0.48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  buildPath();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 17.5;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
  ctx.restore();
}

export function renderAxolotlFaceCanvas(
  expression: AxolotlExpressionId,
  canvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.clearRect(0, 0, c.width, c.height);

  // Calibrated to Axolotl_FaceDecal (az in [-72°, +72°], el in [-40°, +34°]):
  // Slightly wider-set cute eyes (matching Target Front & giving clean inset in 90° Side Profile!)
  const cx = 512;
  const eyeLx = 266;
  const eyeRx = 758;
  const eyeY = 194;
  const blushLx = 166;
  const blushRx = 858;
  const blushY = 304;
  const mouthY = 306;

  if (expression === 'neutral') {
    drawBlush(ctx, blushLx, blushY, 96, 48, BLUSH_BASE, 0.80);
    drawBlush(ctx, blushRx, blushY, 96, 48, BLUSH_BASE, 0.80);
    drawSpiralEye(ctx, eyeLx, eyeY, 86, false);
    drawSpiralEye(ctx, eyeRx, eyeY, 86, true);
    // Compact kawaii w-smile
    drawWavySmile(ctx, cx, mouthY, 90, 22, 17.5);
  } else if (expression === 'idle_blink') {
    drawBlush(ctx, blushLx, blushY + 4, 96, 48, BLUSH_BASE, 0.84);
    drawBlush(ctx, blushRx, blushY + 4, 96, 48, BLUSH_BASE, 0.84);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    for (const ex of [eyeLx + 14, eyeRx - 14]) {
      ctx.beginPath();
      ctx.moveTo(ex - 70, eyeY + 26);
      ctx.quadraticCurveTo(ex, eyeY - 48, ex + 70, eyeY + 26);
      ctx.stroke();
    }
    drawWavySmile(ctx, cx, mouthY + 2, 92, 24, 17.5);
  } else if (expression === 'attack') {
    drawBlush(ctx, blushLx + 16, blushY + 12, 86, 46, BLUSH_BASE, 0.85);
    drawBlush(ctx, blushRx - 24, blushY + 12, 86, 46, BLUSH_BASE, 0.85);
    // Shift far right '<' eye cleanly inward so it NEVER clips the right cheek rim in Attack 3/4!
    const atkEyeLx = eyeLx + 22;
    const atkEyeRx = eyeRx - 34;
    drawChevronEye(ctx, atkEyeLx, eyeY + 10, 1, 68, 42);
    drawChevronEye(ctx, atkEyeRx, eyeY + 10, -1, 66, 40);
    // Extra-bold unmistakable slanted angry-cute brow ticks right above > < eyes!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 24;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(atkEyeLx - 14, eyeY - 70);
    ctx.lineTo(atkEyeLx + 66, eyeY - 26);
    ctx.moveTo(atkEyeRx + 14, eyeY - 70);
    ctx.lineTo(atkEyeRx - 62, eyeY - 26);
    ctx.stroke();
    // Tall energetic open roaring D-mouth!
    drawOpenGiggleMouth(ctx, cx - 4, mouthY - 48, 152, 260);
  } else if (expression === 'cheer') {
    drawBlush(ctx, blushLx + 8, blushY + 8, 94, 48, BLUSH_BASE, 0.85);
    drawBlush(ctx, blushRx - 8, blushY + 8, 94, 48, BLUSH_BASE, 0.85);
    drawChevronEye(ctx, eyeLx + 14, eyeY - 2, 1, 76, 46);
    drawChevronEye(ctx, eyeRx - 14, eyeY - 2, -1, 76, 46);
    drawOpenGiggleMouth(ctx, cx, mouthY - 28, 136, 192);
  } else if (expression === 'hurt') {
    // Huge lush round airbrushed rosy cheek-puff blush clouds!
    drawBlush(ctx, blushLx + 12, blushY + 4, 154, 114, BLUSH_HURT, 0.88, 0.28);
    drawBlush(ctx, blushRx - 12, blushY + 4, 154, 114, BLUSH_HURT, 0.88, 0.28);
    // Snug expressive > < eyes framing a TALL pinched `)w(` cheek-puff pout!
    drawChevronEye(ctx, eyeLx + 58, eyeY - 6, 1, 66, 38);
    drawChevronEye(ctx, eyeRx - 58, eyeY - 6, -1, 66, 38);
    drawWavySmile(ctx, cx, mouthY - 2, 62, 20, 17.5);
    // Tall graceful inward-pinched cheek parentheses `)  (` curving smoothly around the cat `w`!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 88, mouthY - 66);
    ctx.bezierCurveTo(cx - 54, mouthY - 22, cx - 54, mouthY + 24, cx - 90, mouthY + 72);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 88, mouthY - 66);
    ctx.bezierCurveTo(cx + 54, mouthY - 22, cx + 54, mouthY + 24, cx + 90, mouthY + 72);
    ctx.stroke();
  } else if (expression === 'sleepy') {
    drawBlush(ctx, blushLx, blushY + 4, 92, 46, BLUSH_BASE, 0.78);
    drawBlush(ctx, blushRx, blushY + 4, 92, 46, BLUSH_BASE, 0.78);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    for (const ex of [eyeLx + 12, eyeRx - 12]) {
      ctx.beginPath();
      ctx.moveTo(ex - 70, eyeY + 10);
      ctx.quadraticCurveTo(ex, eyeY + 44, ex + 70, eyeY + 10);
      ctx.stroke();
    }
    drawWavySmile(ctx, cx, mouthY + 4, 88, 20, 16.5);
  }

  return c;
}

export function createAxolotlFaceTextures(): Record<AxolotlExpressionId, THREE.CanvasTexture> {
  const ids: AxolotlExpressionId[] = [
    'neutral',
    'idle_blink',
    'attack',
    'cheer',
    'hurt',
    'sleepy',
  ];
  const out = {} as Record<AxolotlExpressionId, THREE.CanvasTexture>;
  for (const id of ids) {
    const canvas = renderAxolotlFaceCanvas(id);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    out[id] = tex;
  }
  return out;
}
