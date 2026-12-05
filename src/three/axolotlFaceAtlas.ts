/**
 * Studio-Grade 2D Vector Face Texture Generator for the 3D Toon Axolotl.
 *
 * Covers:
 *   - ALL 10 Swappable Mashimaro/Mochi Eye Styles (`EyeStyleId`)
 *   - ALL 23 Gameplay Emotions (`RigEmotionId`) + `'idle_blink'` & Omni acting aliases
 *     (`'attack'`, `'cheer'`, `'hurt'`, `'sleepy'`)
 *   - Lazy on-demand `CanvasTexture` caching (instant startup, minimal VRAM, clean dispose!)
 */
import * as THREE from 'three';
import type { EyeStyleId, RigEmotionId } from '@/rig/types';

export type AxolotlExpressionId =
  | RigEmotionId
  | 'idle_blink'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy';

const INK = '#361E1D';
const BLUSH_BASE = '#EC888C';
const BLUSH_HURT = '#ED7875';
const MOUTH_DARK = '#762E3B';
const TONGUE_CORAL = '#F49297';
const SHADES_FILL = '#2D1C1C';
const SWEAT_BLUE = '#6CC4EA';
const SWEAT_HI = '#D9F4FF';
const GOLD_STAR = '#F6C945';
const WHITE = '#FFFDF9';

function drawBlush(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  color: string,
  alpha: number,
  softRadius = 0.62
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
  mirror: boolean,
  lineW = 20.5
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (mirror) ctx.scale(-1, 1);
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const turns = 2.15;
  const steps = 120;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = -0.22 + t * turns * Math.PI * 2;
    const r = maxR * (0.14 + 0.86 * t);
    const x = Math.cos(angle) * r;
    const y = Math.sin(angle) * r * 1.13;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  ctx.restore();
}

function drawStarShape(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number,
  fill: string,
  stroke = INK,
  lineW = 12
) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 === 0 ? outerR : innerR;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  if (lineW > 0) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineW;
    ctx.lineJoin = 'round';
    ctx.stroke();
  }
  ctx.restore();
}

function drawSparkle4(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r: number,
  fill = GOLD_STAR
) {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.16, cy - r * 0.16, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.16, cy + r * 0.16, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.16, cy + r * 0.16, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.16, cy - r * 0.16, cx, cy - r);
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

function drawSweatDrop(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale = 1.0) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);
  ctx.beginPath();
  ctx.moveTo(0, -48);
  ctx.bezierCurveTo(22, -14, 34, 10, 32, 26);
  ctx.arc(0, 26, 32, 0, Math.PI, false);
  ctx.bezierCurveTo(-34, 10, -22, -14, 0, -48);
  ctx.closePath();
  ctx.fillStyle = SWEAT_BLUE;
  ctx.fill();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 11;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Glossy droplet highlight
  ctx.fillStyle = SWEAT_HI;
  ctx.beginPath();
  ctx.ellipse(-10, 14, 7, 15, -0.25, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawSingleEyeStyle(
  ctx: CanvasRenderingContext2D,
  style: EyeStyleId,
  cx: number,
  cy: number,
  isRight: boolean
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.fillStyle = INK;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (style === 'spiral_swirl') {
    drawSpiralEye(ctx, cx, cy, 92, isRight, 20.5);
  } else if (style === 'happy_arcs') {
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(cx - 68, cy + 22);
    ctx.quadraticCurveTo(cx, cy - 52, cx + 68, cy + 22);
    ctx.stroke();
  } else if (style === 'chill_lines') {
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(cx - 66, cy + 8);
    ctx.quadraticCurveTo(cx, cy + 16, cx + 66, cy + 8);
    ctx.stroke();
  } else if (style === 'diamond_gleam') {
    ctx.beginPath();
    ctx.moveTo(cx, cy - 72);
    ctx.lineTo(cx + 62, cy);
    ctx.lineTo(cx, cy + 72);
    ctx.lineTo(cx - 62, cy);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 38);
    ctx.lineTo(cx + 30, cy);
    ctx.lineTo(cx, cy + 38);
    ctx.lineTo(cx - 30, cy);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'googly_wide') {
    ctx.fillStyle = WHITE;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(cx + (isRight ? -8 : 8), cy + 4, 34, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(cx + (isRight ? -18 : -2), cy - 10, 12, 0, Math.PI * 2);
    ctx.fill();
  } else if (style === 'star_eyes') {
    drawStarShape(ctx, cx, cy, 78, 36, INK, INK, 6);
    drawStarShape(ctx, cx - 10, cy - 10, 26, 12, GOLD_STAR, INK, 0);
  } else if (style === 'plus_cross') {
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy);
    ctx.lineTo(cx + 56, cy);
    ctx.moveTo(cx, cy - 56);
    ctx.lineTo(cx, cy + 56);
    ctx.stroke();
  } else if (style === 'sleepy_lids') {
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(cx, cy + 16, 40, 0, Math.PI, false);
    ctx.fill();
    ctx.lineWidth = 22;
    ctx.beginPath();
    ctx.moveTo(cx - 68, cy + 6);
    ctx.lineTo(cx + 68, cy + 6);
    ctx.stroke();
  } else if (style === 'target_rings') {
    ctx.fillStyle = WHITE;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.arc(cx, cy, 74, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(cx, cy, 44, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, Math.PI * 2);
    ctx.fill();
  } else {
    // cozy_dots
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.ellipse(cx, cy + 4, 48, 56, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = WHITE;
    ctx.beginPath();
    ctx.arc(cx - 14, cy - 16, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cx + 12, cy + 16, 7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawWavySmile(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW: number,
  amp: number,
  lineW = 17.5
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
  h: number,
  lineW = 21
) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - dir * w, cy - h);
  ctx.quadraticCurveTo(cx + dir * w * 0.14, cy - h * 0.20, cx + dir * w, cy);
  ctx.quadraticCurveTo(cx + dir * w * 0.14, cy + h * 0.20, cx - dir * w, cy + h);
  ctx.stroke();
  ctx.restore();
}

function drawHappyArcEye(ctx: CanvasRenderingContext2D, cx: number, cy: number, halfW = 70, lift = 50, lineW = 22) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - halfW, cy + 24);
  ctx.quadraticCurveTo(cx, cy - lift, cx + halfW, cy + 24);
  ctx.stroke();
  ctx.restore();
}

function drawClosedArcEye(ctx: CanvasRenderingContext2D, cx: number, cy: number, halfW = 70, dip = 44, lineW = 20) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - halfW, cy + 8);
  ctx.quadraticCurveTo(cx, cy + dip, cx + halfW, cy + 8);
  ctx.stroke();
  ctx.restore();
}

function drawCrossEye(ctx: CanvasRenderingContext2D, cx: number, cy: number, r = 56, lineW = 22) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - r, cy - r);
  ctx.lineTo(cx + r, cy + r);
  ctx.moveTo(cx + r, cy - r);
  ctx.lineTo(cx - r, cy + r);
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
  eyeStyle: EyeStyleId = 'spiral_swirl',
  canvas?: HTMLCanvasElement
): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.clearRect(0, 0, c.width, c.height);

  // Calibrated to Axolotl_FaceDecal (az in [-78°, +78°], el in [-40°, +34°]):
  // Gives generous pink cheek margin in 3/4 view & clean inset eye in 90° Side Profile!
  // Calibrated to Axolotl_FaceDecal (az in [-72°, +72°]): eyes sit cleanly inset inside pink cheek margin in Profile/45°!
  const cx = 512;
  const eyeLx = 308;
  const eyeRx = 716;
  const eyeY = 188;
  const blushLx = 216;
  const blushRx = 808;
  const blushY = 296;
  const mouthY = 300;

  // Normalize Omni aliases to their canonical RigEmotionId counterparts where identical
  if (expression === 'neutral') {
    // Soft feathered warm dusty-coral cheek ovals tucked neatly inside cheek margin!
    drawBlush(ctx, blushLx, blushY, 90, 46, BLUSH_BASE, 0.84, 0.50);
    drawBlush(ctx, blushRx, blushY, 90, 46, BLUSH_BASE, 0.84, 0.50);
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY, false);
    drawSingleEyeStyle(ctx, eyeStyle, eyeRx, eyeY, true);
    drawWavySmile(ctx, cx, mouthY, 102, 24, 18.5);
  } else if (expression === 'idle_blink') {
    drawBlush(ctx, blushLx, blushY + 4, 90, 46, BLUSH_BASE, 0.86, 0.50);
    drawBlush(ctx, blushRx, blushY + 4, 90, 46, BLUSH_BASE, 0.86, 0.50);
    drawHappyArcEye(ctx, eyeLx + 14, eyeY, 70, 48);
    drawHappyArcEye(ctx, eyeRx - 14, eyeY, 70, 48);
    drawWavySmile(ctx, cx, mouthY + 2, 94, 24, 18.5);
  } else if (expression === 'attack' || expression === 'attack_fierce') {
    drawBlush(ctx, blushLx + 18, blushY + 12, 84, 45, BLUSH_BASE, 0.85);
    drawBlush(ctx, blushRx - 28, blushY + 12, 84, 45, BLUSH_BASE, 0.85);
    // Keep extra pink cheek margin on far right '<' eye during dynamic 3/4 Attack lunge!
    const atkEyeLx = eyeLx + 22;
    const atkEyeRx = eyeRx - 46;
    drawChevronEye(ctx, atkEyeLx, eyeY + 10, 1, 66, 40);
    drawChevronEye(ctx, atkEyeRx, eyeY + 10, -1, 64, 38);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(atkEyeLx - 18, eyeY - 76);
    ctx.lineTo(atkEyeLx + 66, eyeY - 24);
    ctx.moveTo(atkEyeRx + 18, eyeY - 76);
    ctx.lineTo(atkEyeRx - 60, eyeY - 24);
    ctx.stroke();
    drawOpenGiggleMouth(ctx, cx - 10, mouthY - 48, 152, 260);
  } else if (expression === 'cheer' || expression === 'ecstatic_joy') {
    drawBlush(ctx, blushLx + 8, blushY + 8, 96, 48, BLUSH_BASE, 0.86);
    drawBlush(ctx, blushRx - 8, blushY + 8, 96, 48, BLUSH_BASE, 0.86);
    drawChevronEye(ctx, eyeLx + 14, eyeY - 2, 1, 76, 46);
    drawChevronEye(ctx, eyeRx - 14, eyeY - 2, -1, 76, 46);
    drawOpenGiggleMouth(ctx, cx, mouthY - 28, 136, 192);
  } else if (expression === 'hurt' || expression === 'pain_wince') {
    drawBlush(ctx, blushLx + 8, blushY + 4, 138, 102, BLUSH_HURT, 0.88, 0.34);
    drawBlush(ctx, blushRx - 8, blushY + 4, 138, 102, BLUSH_HURT, 0.88, 0.34);
    drawChevronEye(ctx, eyeLx + 54, eyeY - 6, 1, 66, 38);
    drawChevronEye(ctx, eyeRx - 54, eyeY - 6, -1, 66, 38);
    // Soft adorable pursed cheek-pinch pout matching Target Omni Hurt (rounder `)-(`, not stiff `]-[`!)
    drawWavySmile(ctx, cx, mouthY + 2, 54, 18, 18);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 78, mouthY - 52);
    ctx.bezierCurveTo(cx - 46, mouthY - 14, cx - 46, mouthY + 22, cx - 76, mouthY + 56);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx + 78, mouthY - 52);
    ctx.bezierCurveTo(cx + 46, mouthY - 14, cx + 46, mouthY + 22, cx + 76, mouthY + 56);
    ctx.stroke();
  } else if (expression === 'sleepy' || expression === 'sleepy_doze') {
    drawBlush(ctx, blushLx, blushY + 4, 82, 42, BLUSH_BASE, 0.82, 0.76);
    drawBlush(ctx, blushRx, blushY + 4, 82, 42, BLUSH_BASE, 0.82, 0.76);
    drawClosedArcEye(ctx, eyeLx + 12, eyeY + 2, 70, 44);
    drawClosedArcEye(ctx, eyeRx - 12, eyeY + 2, 70, 44);
    drawWavySmile(ctx, cx, mouthY + 4, 88, 20, 17.5);
  } else if (expression === 'confident') {
    drawBlush(ctx, blushLx, blushY + 4, 88, 44, BLUSH_BASE, 0.76);
    drawBlush(ctx, blushRx, blushY + 4, 88, 44, BLUSH_BASE, 0.76);
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY + 8, false);
    drawSingleEyeStyle(ctx, eyeStyle, eyeRx, eyeY + 8, true);
    // Confident cocked brows + slick smirk
    ctx.strokeStyle = INK;
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 52, eyeY - 94);
    ctx.quadraticCurveTo(eyeLx, eyeY - 82, eyeLx + 54, eyeY - 76);
    ctx.moveTo(eyeRx - 54, eyeY - 86);
    ctx.quadraticCurveTo(eyeRx + 6, eyeY - 122, eyeRx + 56, eyeY - 96);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 72, mouthY + 6);
    ctx.quadraticCurveTo(cx + 12, mouthY + 26, cx + 92, mouthY - 26);
    ctx.stroke();
  } else if (expression === 'cool_shades') {
    drawBlush(ctx, blushLx, blushY + 6, 94, 48, BLUSH_BASE, 0.74, 0.36);
    drawBlush(ctx, blushRx, blushY + 6, 94, 48, BLUSH_BASE, 0.74, 0.36);
    // Iconic sleek 2D comic sunglasses with diagonal specular shine glints + slick smirk!
    ctx.save();
    ctx.fillStyle = SHADES_FILL;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    // Left lens
    ctx.beginPath();
    ctx.roundRect(eyeLx - 108, eyeY - 64, 214, 128, [22, 22, 62, 54]);
    ctx.fill();
    ctx.stroke();
    // Right lens
    ctx.beginPath();
    ctx.roundRect(eyeRx - 106, eyeY - 64, 214, 128, [22, 22, 54, 62]);
    ctx.fill();
    ctx.stroke();
    // Top bridge & temples
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(eyeLx + 102, eyeY - 34);
    ctx.quadraticCurveTo(cx, eyeY - 52, eyeRx - 102, eyeY - 34);
    ctx.moveTo(eyeLx - 108, eyeY - 38);
    ctx.lineTo(eyeLx - 166, eyeY - 52);
    ctx.moveTo(eyeRx + 108, eyeY - 38);
    ctx.lineTo(eyeRx + 166, eyeY - 52);
    ctx.stroke();
    // Crisp white comic diagonal shine stripes
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.moveTo(eyeLx - 64, eyeY + 34);
    ctx.lineTo(eyeLx - 12, eyeY - 34);
    ctx.moveTo(eyeLx - 22, eyeY + 36);
    ctx.lineTo(eyeLx + 16, eyeY - 14);
    ctx.moveTo(eyeRx - 64, eyeY + 34);
    ctx.lineTo(eyeRx - 12, eyeY - 34);
    ctx.moveTo(eyeRx - 22, eyeY + 36);
    ctx.lineTo(eyeRx + 16, eyeY - 14);
    ctx.stroke();
    ctx.restore();
    // Cocked cool right brow & smug grin
    ctx.strokeStyle = INK;
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeRx - 44, eyeY - 92);
    ctx.quadraticCurveTo(eyeRx + 12, eyeY - 124, eyeRx + 62, eyeY - 94);
    ctx.moveTo(cx - 64, mouthY + 12);
    ctx.quadraticCurveTo(cx + 22, mouthY + 26, cx + 96, mouthY - 26);
    ctx.stroke();
  } else if (expression === 'focused') {
    drawBlush(ctx, blushLx, blushY + 6, 82, 40, BLUSH_BASE, 0.70);
    drawBlush(ctx, blushRx, blushY + 6, 82, 40, BLUSH_BASE, 0.70);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 10, eyeY + 12, false);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 10, eyeY + 12, true);
    // Intense furrowed focus brows + tight resolute line mouth
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 52, eyeY - 72);
    ctx.lineTo(eyeLx + 66, eyeY - 36);
    ctx.moveTo(eyeRx + 52, eyeY - 72);
    ctx.lineTo(eyeRx - 66, eyeY - 36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 62, mouthY + 4);
    ctx.quadraticCurveTo(cx, mouthY - 10, cx + 62, mouthY + 4);
    ctx.stroke();
  } else if (expression === 'fired_up') {
    drawBlush(ctx, blushLx, blushY + 8, 96, 48, BLUSH_HURT, 0.85);
    drawBlush(ctx, blushRx, blushY + 8, 96, 48, BLUSH_HURT, 0.85);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 6, eyeY + 6, false);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 6, eyeY + 6, true);
    drawSparkle4(ctx, eyeLx + 22, eyeY - 10, 26, GOLD_STAR);
    drawSparkle4(ctx, eyeRx - 22, eyeY - 10, 26, GOLD_STAR);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 56, eyeY - 84);
    ctx.lineTo(eyeLx + 68, eyeY - 40);
    ctx.moveTo(eyeRx + 56, eyeY - 84);
    ctx.lineTo(eyeRx - 68, eyeY - 40);
    ctx.stroke();
    drawOpenGiggleMouth(ctx, cx, mouthY - 34, 134, 198);
  } else if (expression === 'counter_parry') {
    drawBlush(ctx, blushLx, blushY + 6, 86, 42, BLUSH_BASE, 0.78);
    drawBlush(ctx, blushRx, blushY + 6, 86, 42, BLUSH_BASE, 0.78);
    drawStarShape(ctx, eyeLx + 8, eyeY + 4, 72, 32, GOLD_STAR, INK, 12);
    drawStarShape(ctx, eyeRx - 8, eyeY + 4, 72, 32, GOLD_STAR, INK, 12);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 50, eyeY - 92);
    ctx.lineTo(eyeLx + 68, eyeY - 56);
    ctx.moveTo(eyeRx + 50, eyeY - 92);
    ctx.lineTo(eyeRx - 68, eyeY - 56);
    ctx.stroke();
    drawOpenGiggleMouth(ctx, cx, mouthY - 24, 124, 168);
  } else if (expression === 'shield_block') {
    drawBlush(ctx, blushLx + 10, blushY + 8, 90, 46, BLUSH_BASE, 0.80);
    drawBlush(ctx, blushRx - 10, blushY + 8, 90, 46, BLUSH_BASE, 0.80);
    drawChevronEye(ctx, eyeLx + 20, eyeY + 6, 1, 70, 42);
    drawChevronEye(ctx, eyeRx - 20, eyeY + 6, -1, 70, 42);
    // Clenched grit teeth bar!
    ctx.fillStyle = WHITE;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.roundRect(cx - 86, mouthY - 22, 172, 56, 26);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 32, mouthY - 22);
    ctx.lineTo(cx - 32, mouthY + 34);
    ctx.moveTo(cx + 32, mouthY - 22);
    ctx.lineTo(cx + 32, mouthY + 34);
    ctx.stroke();
  } else if (expression === 'urgent_sweat') {
    drawBlush(ctx, blushLx, blushY + 12, 82, 42, BLUSH_BASE, 0.72);
    drawBlush(ctx, blushRx, blushY + 12, 82, 42, BLUSH_BASE, 0.72);
    // Panicked wide rings with tiny pinprick pupils!
    for (const ex of [eyeLx + 8, eyeRx - 8]) {
      ctx.fillStyle = WHITE;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 68, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.arc(ex, eyeY, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    // Wobbly panic wave mouth + anime sweat drop!
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 96, mouthY + 18);
    ctx.bezierCurveTo(cx - 56, mouthY - 28, cx - 22, mouthY + 42, cx, mouthY);
    ctx.bezierCurveTo(cx + 22, mouthY - 32, cx + 56, mouthY + 38, cx + 96, mouthY + 12);
    ctx.stroke();
    drawSweatDrop(ctx, eyeRx + 104, eyeY - 82, 1.05);
  } else if (expression === 'mistake_oops') {
    drawBlush(ctx, blushLx + 8, blushY + 6, 110, 62, BLUSH_HURT, 0.84, 0.40);
    drawBlush(ctx, blushRx - 8, blushY + 6, 110, 62, BLUSH_HURT, 0.84, 0.40);
    // Asymmetric startled `>  O` oops eyes + sheepish squiggle + sweat drop!
    drawChevronEye(ctx, eyeLx + 20, eyeY + 4, 1, 68, 42);
    ctx.fillStyle = WHITE;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.beginPath();
    ctx.arc(eyeRx - 10, eyeY, 62, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.beginPath();
    ctx.arc(eyeRx - 14, eyeY + 4, 24, 0, Math.PI * 2);
    ctx.fill();
    drawWavySmile(ctx, cx, mouthY + 8, 72, 26, 17.5);
    drawSweatDrop(ctx, eyeRx + 102, eyeY - 84, 0.96);
  } else if (expression === 'grace_relief') {
    drawBlush(ctx, blushLx, blushY + 4, 96, 48, BLUSH_BASE, 0.82);
    drawBlush(ctx, blushRx, blushY + 4, 96, 48, BLUSH_BASE, 0.82);
    drawClosedArcEye(ctx, eyeLx + 12, eyeY - 4, 72, 52, 21);
    drawClosedArcEye(ctx, eyeRx - 12, eyeY - 4, 72, 52, 21);
    drawWavySmile(ctx, cx, mouthY + 4, 92, 24, 17);
    drawSweatDrop(ctx, eyeRx + 98, eyeY - 76, 0.84);
  } else if (expression === 'battered_grit') {
    drawBlush(ctx, blushLx, blushY + 10, 82, 42, BLUSH_BASE, 0.72);
    drawBlush(ctx, blushRx, blushY + 10, 82, 42, BLUSH_BASE, 0.72);
    drawChevronEye(ctx, eyeLx + 18, eyeY + 10, 1, 64, 38);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 8, eyeY + 10, true);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 21;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeRx + 54, eyeY - 74);
    ctx.lineTo(eyeRx - 64, eyeY - 36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 72, mouthY + 16);
    ctx.quadraticCurveTo(cx + 8, mouthY - 12, cx + 82, mouthY + 10);
    ctx.stroke();
  } else if (expression === 'dizzy_ko') {
    drawBlush(ctx, blushLx, blushY + 10, 88, 44, BLUSH_BASE, 0.72);
    drawBlush(ctx, blushRx, blushY + 10, 88, 44, BLUSH_BASE, 0.72);
    drawCrossEye(ctx, eyeLx + 12, eyeY + 4, 54, 23);
    drawCrossEye(ctx, eyeRx - 12, eyeY + 4, 54, 23);
    // Dizzy wavy ko mouth + forehead stars
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(cx - 86, mouthY + 16);
    ctx.bezierCurveTo(cx - 42, mouthY - 26, cx + 42, mouthY + 46, cx + 86, mouthY + 2);
    ctx.stroke();
    drawSparkle4(ctx, cx - 72, eyeY - 96, 26, GOLD_STAR);
    drawSparkle4(ctx, cx + 72, eyeY - 102, 22, GOLD_STAR);
  } else if (expression === 'heal_bliss') {
    drawBlush(ctx, blushLx + 4, blushY + 2, 118, 66, BLUSH_HURT, 0.84, 0.42);
    drawBlush(ctx, blushRx - 4, blushY + 2, 118, 66, BLUSH_HURT, 0.84, 0.42);
    drawHappyArcEye(ctx, eyeLx + 12, eyeY, 72, 54, 22);
    drawHappyArcEye(ctx, eyeRx - 12, eyeY, 72, 54, 22);
    drawWavySmile(ctx, cx, mouthY + 4, 96, 26, 17.5);
    drawSparkle4(ctx, eyeLx - 94, eyeY - 68, 28, GOLD_STAR);
    drawSparkle4(ctx, eyeRx + 94, eyeY - 68, 28, GOLD_STAR);
  } else if (expression === 'powerup_hype') {
    drawBlush(ctx, blushLx + 6, blushY + 8, 108, 56, BLUSH_HURT, 0.86);
    drawBlush(ctx, blushRx - 6, blushY + 8, 108, 56, BLUSH_HURT, 0.86);
    drawStarShape(ctx, eyeLx + 8, eyeY - 2, 82, 36, GOLD_STAR, INK, 13);
    drawStarShape(ctx, eyeRx - 8, eyeY - 2, 82, 36, GOLD_STAR, INK, 13);
    drawOpenGiggleMouth(ctx, cx, mouthY - 30, 146, 214);
  } else if (expression === 'aha_hint') {
    drawBlush(ctx, blushLx, blushY + 6, 94, 46, BLUSH_BASE, 0.82);
    drawBlush(ctx, blushRx, blushY + 6, 94, 46, BLUSH_BASE, 0.82);
    drawSingleEyeStyle(ctx, 'googly_wide', eyeLx + 6, eyeY + 4, false);
    drawSingleEyeStyle(ctx, 'googly_wide', eyeRx - 6, eyeY + 4, true);
    drawSparkle4(ctx, cx, eyeY - 102, 34, GOLD_STAR);
    // Excited little 'o' gasp!
    ctx.fillStyle = MOUTH_DARK;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 17;
    ctx.beginPath();
    ctx.ellipse(cx, mouthY + 8, 42, 48, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  } else if (expression === 'pet_blush') {
    drawBlush(ctx, blushLx + 16, blushY, 152, 92, BLUSH_HURT, 0.90, 0.34);
    drawBlush(ctx, blushRx - 16, blushY, 152, 92, BLUSH_HURT, 0.90, 0.34);
    drawHappyArcEye(ctx, eyeLx + 16, eyeY, 72, 54, 22);
    drawHappyArcEye(ctx, eyeRx - 16, eyeY, 72, 54, 22);
    drawWavySmile(ctx, cx, mouthY + 2, 86, 24, 17.5);
  } else if (expression === 'victory_proud') {
    drawBlush(ctx, blushLx, blushY + 4, 102, 52, BLUSH_BASE, 0.86);
    drawBlush(ctx, blushRx, blushY + 4, 102, 52, BLUSH_BASE, 0.86);
    drawHappyArcEye(ctx, eyeLx + 12, eyeY + 2, 74, 54, 22);
    drawHappyArcEye(ctx, eyeRx - 12, eyeY + 2, 74, 54, 22);
    drawOpenGiggleMouth(ctx, cx, mouthY - 22, 128, 172);
    drawSparkle4(ctx, eyeLx - 94, eyeY - 76, 26, GOLD_STAR);
    drawSparkle4(ctx, eyeRx + 94, eyeY - 76, 26, GOLD_STAR);
  } else if (expression === 'defeat_slump') {
    drawBlush(ctx, blushLx, blushY + 12, 82, 40, BLUSH_BASE, 0.62);
    drawBlush(ctx, blushRx, blushY + 12, 82, 40, BLUSH_BASE, 0.62);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 12, eyeY + 16, false);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 12, eyeY + 16, true);
    // Sad droopy inner-raised eyebrows + tiny frown
    ctx.strokeStyle = INK;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 56, eyeY - 46);
    ctx.lineTo(eyeLx + 58, eyeY - 82);
    ctx.moveTo(eyeRx + 56, eyeY - 46);
    ctx.lineTo(eyeRx - 58, eyeY - 82);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx - 64, mouthY + 26);
    ctx.quadraticCurveTo(cx, mouthY - 18, cx + 64, mouthY + 26);
    ctx.stroke();
  } else if (expression === 'silly_blep') {
    drawBlush(ctx, blushLx + 6, blushY + 4, 104, 54, BLUSH_HURT, 0.85);
    drawBlush(ctx, blushRx - 6, blushY + 4, 104, 54, BLUSH_HURT, 0.85);
    // Cheeky `;P` wink! Left eye open style, right eye crisp `<` wink!
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY, false);
    drawChevronEye(ctx, eyeRx - 16, eyeY + 4, -1, 72, 42, 22);
    drawWavySmile(ctx, cx, mouthY - 4, 92, 22, 17.5);
    // Adorable coral blep tongue sticking out cleanly!
    ctx.fillStyle = TONGUE_CORAL;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(cx - 38, mouthY + 2);
    ctx.bezierCurveTo(cx - 42, mouthY + 86, cx + 42, mouthY + 86, cx + 38, mouthY + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, mouthY + 14);
    ctx.lineTo(cx, mouthY + 52);
    ctx.lineWidth = 11;
    ctx.stroke();
  }

  return c;
}

/** Lazy on-demand GPU CanvasTexture cache supporting all 23 Emotions x 10 Eye Styles. */
export class AxolotlFaceTextureCache {
  private cache = new Map<string, THREE.CanvasTexture>();

  public get(expression: AxolotlExpressionId, eyeStyle: EyeStyleId = 'spiral_swirl'): THREE.CanvasTexture {
    const styleSensitive =
      expression === 'neutral' || expression === 'confident' || expression === 'silly_blep';
    const key = styleSensitive ? `${expression}::${eyeStyle}` : expression;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = renderAxolotlFaceCanvas(expression, eyeStyle);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    this.cache.set(key, tex);
    return tex;
  }

  public dispose(): void {
    for (const tex of this.cache.values()) {
      tex.dispose();
    }
    this.cache.clear();
  }
}

export function createAxolotlFaceTextures(): Record<string, THREE.CanvasTexture> {
  const ids: AxolotlExpressionId[] = ['neutral', 'idle_blink', 'attack', 'cheer', 'hurt', 'sleepy'];
  const out: Record<string, THREE.CanvasTexture> = {};
  for (const id of ids) {
    const canvas = renderAxolotlFaceCanvas(id, 'spiral_swirl');
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.needsUpdate = true;
    out[id] = tex;
  }
  return out;
}
