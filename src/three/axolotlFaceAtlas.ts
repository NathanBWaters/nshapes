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
import type { Character3DFaceStyle } from './character3DProfiles';
import { drawRoundedRect } from './webglResilience';
export { drawRoundedRect } from './webglResilience';

export type AxolotlExpressionId =
  | RigEmotionId
  | 'idle_blink'
  | 'attack'
  | 'cheer'
  | 'hurt'
  | 'sleepy';

const DEFAULT_FACE_STYLE: Character3DFaceStyle = {
  mouthKind: 'axolotl_wave',
  cheekStyle: 'oval',
  cheekColor: '#EC888C',
  darkEyeMask: false,
  noseColor: null,
};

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
  softRadius = 0.62,
  cheekStyle: 'oval' | 'hashes' = 'oval'
) {
  if (cheekStyle === 'hashes') {
    ctx.save();
    ctx.strokeStyle = color;
    ctx.globalAlpha = Math.min(1, alpha + 0.08);
    ctx.lineWidth = 14;
    ctx.lineCap = 'round';
    for (const off of [-34, 0, 34]) {
      ctx.beginPath();
      ctx.moveTo(cx + off - 14, cy + 26);
      ctx.lineTo(cx + off + 14, cy - 26);
      ctx.stroke();
    }
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(1, ry / rx);
  const grad = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx * 1.12);
  grad.addColorStop(0, color);
  grad.addColorStop(softRadius * 0.56, color);
  grad.addColorStop(1, 'rgba(232, 119, 112, 0)');
  ctx.globalAlpha = alpha * 0.88;
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(0, 0, rx * 1.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawCapybaraNostrils(ctx: CanvasRenderingContext2D, cx: number, cy: number) {
  ctx.save();
  ctx.fillStyle = INK;
  // Two angled teardrop nostrils high on the creamy-tan capybara snout
  ctx.save();
  ctx.translate(cx - 56, cy - 86);
  ctx.rotate(0.45);
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(cx + 56, cy - 86);
  ctx.rotate(-0.45);
  ctx.beginPath();
  ctx.ellipse(0, 0, 22, 13, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Iconic serene vertical capybara philtrum descending into the calm mouth!
  ctx.strokeStyle = INK;
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx, cy - 52);
  ctx.lineTo(cx, cy - 2);
  ctx.stroke();
  ctx.restore();
}

function drawSpeciesNose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  style: Character3DFaceStyle
) {
  if (!style.noseColor) return;
  ctx.save();
  ctx.fillStyle = style.noseColor;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  if (style.mouthKind === 'cat') {
    // Cute small rounded cat triangle nose
    ctx.beginPath();
    ctx.moveTo(cx - 24, cy - 10);
    ctx.lineTo(cx + 24, cy - 10);
    ctx.lineTo(cx, cy + 16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else {
    // Plump rounded canine/panda bean nose
    ctx.beginPath();
    ctx.ellipse(cx, cy, 26, 17, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = WHITE;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.ellipse(cx - 8, cy - 5, 7, 4, -0.2, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawCatWhiskers(ctx: CanvasRenderingContext2D, blushLx: number, blushRx: number, cy: number) {
  ctx.save();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 15;
  ctx.lineCap = 'round';
  for (const [sign, bx] of [
    [-1, blushLx - 10],
    [1, blushRx + 10],
  ] as const) {
    ctx.beginPath();
    ctx.moveTo(bx, cy - 22);
    ctx.lineTo(bx + sign * 88, cy - 34);
    ctx.moveTo(bx, cy + 12);
    ctx.lineTo(bx + sign * 90, cy + 20);
    ctx.stroke();
  }
  ctx.restore();
}

function drawSpiralEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  maxR: number,
  mirror: boolean,
  lineW = 20.5,
  strokeColor = INK
) {
  ctx.save();
  ctx.translate(cx, cy);
  if (mirror) ctx.scale(-1, 1);
  ctx.strokeStyle = strokeColor;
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
  isRight: boolean,
  darkMask = false
) {
  const eyeInk = darkMask ? WHITE : INK;
  const eyeInner = darkMask ? INK : WHITE;
  ctx.save();
  ctx.strokeStyle = eyeInk;
  ctx.fillStyle = eyeInk;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  if (style === 'spiral_swirl') {
    drawSpiralEye(ctx, cx, cy, 92, isRight, 20.5, eyeInk);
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
    ctx.fillStyle = eyeInner;
    ctx.beginPath();
    ctx.moveTo(cx, cy - 38);
    ctx.lineTo(cx + 30, cy);
    ctx.lineTo(cx, cy + 38);
    ctx.lineTo(cx - 30, cy);
    ctx.closePath();
    ctx.fill();
  } else if (style === 'googly_wide') {
    ctx.fillStyle = WHITE;
    ctx.strokeStyle = INK;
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
    drawStarShape(ctx, cx, cy, 78, 36, darkMask ? GOLD_STAR : INK, eyeInk, 6);
    drawStarShape(ctx, cx - 10, cy - 10, 26, 12, darkMask ? WHITE : GOLD_STAR, INK, 0);
  } else if (style === 'plus_cross') {
    ctx.lineWidth = 24;
    ctx.beginPath();
    ctx.moveTo(cx - 56, cy);
    ctx.lineTo(cx + 56, cy);
    ctx.moveTo(cx, cy - 56);
    ctx.lineTo(cx, cy + 56);
    ctx.stroke();
  } else if (style === 'sleepy_lids') {
    ctx.fillStyle = eyeInk;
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
    ctx.strokeStyle = INK;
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
    if (darkMask) {
      // High-contrast crisp cream-rimmed expressive eye inside dark Panda/Raccoon mask
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 4, 54, 60, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 6, 36, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = WHITE;
      ctx.beginPath();
      ctx.arc(cx - 11, cy - 10, 14, 0, Math.PI * 2);
      ctx.fill();
    } else {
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
  lineW = 21,
  strokeColor = INK
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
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

function drawHappyArcEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW = 70,
  lift = 50,
  lineW = 22,
  strokeColor = INK
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - halfW, cy + 24);
  ctx.quadraticCurveTo(cx, cy - lift, cx + halfW, cy + 24);
  ctx.stroke();
  ctx.restore();
}

function drawClosedArcEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  halfW = 70,
  dip = 44,
  lineW = 20,
  strokeColor = INK
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = lineW;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - halfW, cy + 8);
  ctx.quadraticCurveTo(cx, cy + dip, cx + halfW, cy + 8);
  ctx.stroke();
  ctx.restore();
}

function drawCrossEye(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  r = 56,
  lineW = 22,
  strokeColor = INK
) {
  ctx.save();
  ctx.strokeStyle = strokeColor;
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
  canvas?: HTMLCanvasElement,
  faceStyle: Character3DFaceStyle = DEFAULT_FACE_STYLE
): HTMLCanvasElement {
  const c = canvas ?? document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  ctx.clearRect(0, 0, c.width, c.height);

  const cx = 512;
  const eyeLx = 308;
  const eyeRx = 716;
  const eyeY = 188 + (faceStyle.eyeOffsetY ?? 0);
  const blushLx = 216;
  const blushRx = 808;
  const blushY = 296;
  const mouthY = 300 + (faceStyle.mouthOffsetY ?? 0);
  const darkMask = faceStyle.darkEyeMask;
  const eyeInk = darkMask ? WHITE : INK;
  const chStyle = faceStyle.cheekStyle;
  const blushCol = faceStyle.cheekColor || BLUSH_BASE;
  const hasBeak = Boolean(faceStyle.has3DBeak);
  const hasSnout = Boolean(faceStyle.has3DSnout);

  const drawOpenMouth = (x: number, y: number, halfW: number, depth: number) => {
    if (hasSnout) {
      // Anchor compact cheerful mouth strictly below Plump Pig's 3D snout so it never clips the snout or bottom UV edge.
      drawOpenGiggleMouth(ctx, x, Math.max(y, 388), Math.min(halfW, 92), Math.min(depth, 94));
      return;
    }
    drawOpenGiggleMouth(ctx, x, y, halfW, depth);
  };

  const drawClosedSmile = (x: number, y: number, halfW: number, amp: number, lw = 18) => {
    if (hasBeak) return;
    if (hasSnout) {
      // Adorable compact asymmetrical piggy grin tucked cleanly below the 3D oval snout!
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw * 0.96;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(x - halfW * 0.44, y + 6);
      ctx.quadraticCurveTo(x + halfW * 0.14, y + amp * 1.15, x + halfW * 0.56, y - 14);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (faceStyle.capybaraSnout) {
      drawCapybaraNostrils(ctx, x, y);
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw * 0.92;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x - halfW * 0.54, y + 6);
      ctx.quadraticCurveTo(x - halfW * 0.24, y + 18, x, y - 4);
      ctx.quadraticCurveTo(x + halfW * 0.24, y + 18, x + halfW * 0.54, y + 6);
      ctx.stroke();
      ctx.restore();
      return;
    }
    if (faceStyle.mouthKind === 'cat' || faceStyle.mouthKind === 'canine' || faceStyle.mouthKind === 'panda_smile') {
      // Crisp cute Mashimaro `ω` / `w` mammal smile anchored directly below nose!
      ctx.save();
      ctx.strokeStyle = INK;
      ctx.lineWidth = lw;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const w = halfW * 0.72;
      ctx.beginPath();
      ctx.moveTo(x - w, y - 4);
      ctx.quadraticCurveTo(x - w * 0.5, y + amp * 1.45, x, y - 10);
      ctx.quadraticCurveTo(x + w * 0.5, y + amp * 1.45, x + w, y - 4);
      ctx.stroke();
      if (faceStyle.noseColor) {
        ctx.beginPath();
        ctx.moveTo(x, y - 34);
        ctx.lineTo(x, y - 10);
        ctx.lineWidth = lw * 0.78;
        ctx.stroke();
      }
      ctx.restore();
      return;
    }
    drawWavySmile(ctx, x, y, halfW, amp, lw);
  };

  if (faceStyle.whiskers) {
    drawCatWhiskers(ctx, blushLx, blushRx, blushY - 12);
  }

  // Normalize Omni aliases to their canonical RigEmotionId counterparts where identical
  if (expression === 'neutral') {
    drawBlush(ctx, blushLx, blushY, 90, 46, blushCol, 0.84, 0.50, chStyle);
    drawBlush(ctx, blushRx, blushY, 90, 46, blushCol, 0.84, 0.50, chStyle);
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY, false, darkMask);
    drawSingleEyeStyle(ctx, eyeStyle, eyeRx, eyeY, true, darkMask);
    drawClosedSmile(cx, mouthY, 102, 24, 18.5);
    drawSpeciesNose(ctx, cx, mouthY - 40, faceStyle);
  } else if (expression === 'idle_blink') {
    drawBlush(ctx, blushLx, blushY + 4, 90, 46, blushCol, 0.86, 0.50, chStyle);
    drawBlush(ctx, blushRx, blushY + 4, 90, 46, blushCol, 0.86, 0.50, chStyle);
    drawHappyArcEye(ctx, eyeLx + 14, eyeY, 70, 48, 22, eyeInk);
    drawHappyArcEye(ctx, eyeRx - 14, eyeY, 70, 48, 22, eyeInk);
    drawClosedSmile(cx, mouthY + 2, 94, 24, 18.5);
    drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
  } else if (expression === 'attack' || expression === 'attack_fierce') {
    drawBlush(ctx, blushLx + 18, blushY + 12, 84, 45, blushCol, 0.85, 0.62, chStyle);
    drawBlush(ctx, blushRx - 28, blushY + 12, 84, 45, blushCol, 0.85, 0.62, chStyle);
    const atkEyeLx = eyeLx + 22;
    const atkEyeRx = eyeRx - 46;
    drawChevronEye(ctx, atkEyeLx, eyeY + 10, 1, 66, 40, 21, eyeInk);
    drawChevronEye(ctx, atkEyeRx, eyeY + 10, -1, 64, 38, 21, eyeInk);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(atkEyeLx - 18, eyeY - 76);
    ctx.lineTo(atkEyeLx + 66, eyeY - 24);
    ctx.moveTo(atkEyeRx + 18, eyeY - 76);
    ctx.lineTo(atkEyeRx - 60, eyeY - 24);
    ctx.stroke();
    if (!hasBeak) {
      drawOpenMouth(cx - 10, mouthY - 48, 152, 260);
      drawSpeciesNose(ctx, cx - 10, mouthY - 70, faceStyle);
    }
  } else if (expression === 'cheer' || expression === 'ecstatic_joy') {
    drawBlush(ctx, blushLx + 8, blushY + 8, 96, 48, blushCol, 0.86, 0.62, chStyle);
    drawBlush(ctx, blushRx - 8, blushY + 8, 96, 48, blushCol, 0.86, 0.62, chStyle);
    drawChevronEye(ctx, eyeLx + 14, eyeY - 2, 1, 76, 46, 21, eyeInk);
    drawChevronEye(ctx, eyeRx - 14, eyeY - 2, -1, 76, 46, 21, eyeInk);
    if (!hasBeak) {
      drawOpenMouth(cx, mouthY - 28, 136, 192);
      drawSpeciesNose(ctx, cx, mouthY - 58, faceStyle);
    }
  } else if (expression === 'hurt' || expression === 'pain_wince') {
    drawBlush(ctx, blushLx + 8, blushY + 4, 138, 102, BLUSH_HURT, 0.88, 0.34, chStyle);
    drawBlush(ctx, blushRx - 8, blushY + 4, 138, 102, BLUSH_HURT, 0.88, 0.34, chStyle);
    drawChevronEye(ctx, eyeLx + 54, eyeY - 6, 1, 66, 38, 21, eyeInk);
    drawChevronEye(ctx, eyeRx - 54, eyeY - 6, -1, 66, 38, 21, eyeInk);
    if (!hasBeak) {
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
      drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
    }
  } else if (expression === 'sleepy' || expression === 'sleepy_doze') {
    drawBlush(ctx, blushLx, blushY + 4, 82, 42, blushCol, 0.82, 0.76, chStyle);
    drawBlush(ctx, blushRx, blushY + 4, 82, 42, blushCol, 0.82, 0.76, chStyle);
    drawClosedArcEye(ctx, eyeLx + 12, eyeY + 2, 70, 44, 20, eyeInk);
    drawClosedArcEye(ctx, eyeRx - 12, eyeY + 2, 70, 44, 20, eyeInk);
    drawClosedSmile(cx, mouthY + 4, 88, 20, 17.5);
    drawSpeciesNose(ctx, cx, mouthY - 36, faceStyle);
  } else if (expression === 'confident') {
    drawBlush(ctx, blushLx, blushY + 4, 88, 44, blushCol, 0.76, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 4, 88, 44, blushCol, 0.76, 0.62, chStyle);
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY + 8, false, darkMask);
    drawSingleEyeStyle(ctx, eyeStyle, eyeRx, eyeY + 8, true, darkMask);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 52, eyeY - 94);
    ctx.quadraticCurveTo(eyeLx, eyeY - 82, eyeLx + 54, eyeY - 76);
    ctx.moveTo(eyeRx - 54, eyeY - 86);
    ctx.quadraticCurveTo(eyeRx + 6, eyeY - 122, eyeRx + 56, eyeY - 96);
    ctx.stroke();
    if (!hasBeak) {
      ctx.beginPath();
      ctx.moveTo(cx - 72, mouthY + 6);
      ctx.quadraticCurveTo(cx + 12, mouthY + 26, cx + 92, mouthY - 26);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 40, faceStyle);
    }
  } else if (expression === 'cool_shades') {
    drawBlush(ctx, blushLx, blushY + 6, 94, 48, blushCol, 0.74, 0.36, chStyle);
    drawBlush(ctx, blushRx, blushY + 6, 94, 48, blushCol, 0.74, 0.36, chStyle);
    ctx.save();
    ctx.fillStyle = SHADES_FILL;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 18;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    drawRoundedRect(ctx, eyeLx - 108, eyeY - 64, 214, 128, [22, 22, 62, 54]);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    drawRoundedRect(ctx, eyeRx - 106, eyeY - 64, 214, 128, [22, 22, 54, 62]);
    ctx.fill();
    ctx.stroke();
    ctx.lineWidth = 20;
    ctx.beginPath();
    ctx.moveTo(eyeLx + 102, eyeY - 34);
    ctx.quadraticCurveTo(cx, eyeY - 52, eyeRx - 102, eyeY - 34);
    ctx.moveTo(eyeLx - 108, eyeY - 38);
    ctx.lineTo(eyeLx - 166, eyeY - 52);
    ctx.moveTo(eyeRx + 108, eyeY - 38);
    ctx.lineTo(eyeRx + 166, eyeY - 52);
    ctx.stroke();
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
    ctx.strokeStyle = INK;
    ctx.lineWidth = 19;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeRx - 44, eyeY - 92);
    ctx.quadraticCurveTo(eyeRx + 12, eyeY - 124, eyeRx + 62, eyeY - 94);
    if (!hasBeak) {
      ctx.moveTo(cx - 64, mouthY + 12);
      ctx.quadraticCurveTo(cx + 22, mouthY + 26, cx + 96, mouthY - 26);
    }
    ctx.stroke();
    if (!hasBeak) drawSpeciesNose(ctx, cx, mouthY - 40, faceStyle);
  } else if (expression === 'focused') {
    drawBlush(ctx, blushLx, blushY + 6, 82, 40, blushCol, 0.70, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 6, 82, 40, blushCol, 0.70, 0.62, chStyle);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 10, eyeY + 12, false, darkMask);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 10, eyeY + 12, true, darkMask);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 22;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 52, eyeY - 72);
    ctx.lineTo(eyeLx + 66, eyeY - 36);
    ctx.moveTo(eyeRx + 52, eyeY - 72);
    ctx.lineTo(eyeRx - 66, eyeY - 36);
    ctx.stroke();
    if (!hasBeak) {
      ctx.beginPath();
      ctx.moveTo(cx - 62, mouthY + 4);
      ctx.quadraticCurveTo(cx, mouthY - 10, cx + 62, mouthY + 4);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
    }
  } else if (expression === 'fired_up') {
    drawBlush(ctx, blushLx, blushY + 8, 96, 48, BLUSH_HURT, 0.85, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 8, 96, 48, BLUSH_HURT, 0.85, 0.62, chStyle);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 6, eyeY + 6, false, darkMask);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 6, eyeY + 6, true, darkMask);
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
    if (!hasBeak) {
      drawOpenMouth(cx, mouthY - 34, 134, 198);
      drawSpeciesNose(ctx, cx, mouthY - 60, faceStyle);
    }
  } else if (expression === 'counter_parry') {
    drawBlush(ctx, blushLx, blushY + 6, 86, 42, blushCol, 0.78, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 6, 86, 42, blushCol, 0.78, 0.62, chStyle);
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
    if (!hasBeak) {
      drawOpenMouth(cx, mouthY - 24, 124, 168);
      drawSpeciesNose(ctx, cx, mouthY - 56, faceStyle);
    }
  } else if (expression === 'shield_block') {
    drawBlush(ctx, blushLx + 10, blushY + 8, 90, 46, blushCol, 0.80, 0.62, chStyle);
    drawBlush(ctx, blushRx - 10, blushY + 8, 90, 46, blushCol, 0.80, 0.62, chStyle);
    drawChevronEye(ctx, eyeLx + 20, eyeY + 6, 1, 70, 42, 21, eyeInk);
    drawChevronEye(ctx, eyeRx - 20, eyeY + 6, -1, 70, 42, 21, eyeInk);
    if (!hasBeak) {
      ctx.fillStyle = WHITE;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 17;
      ctx.beginPath();
      drawRoundedRect(ctx, cx - 86, mouthY - 22, 172, 56, 26);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - 32, mouthY - 22);
      ctx.lineTo(cx - 32, mouthY + 34);
      ctx.moveTo(cx + 32, mouthY - 22);
      ctx.lineTo(cx + 32, mouthY + 34);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 46, faceStyle);
    }
  } else if (expression === 'urgent_sweat') {
    drawBlush(ctx, blushLx, blushY + 12, 82, 42, blushCol, 0.72, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 12, 82, 42, blushCol, 0.72, 0.62, chStyle);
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
    if (!hasBeak) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 96, mouthY + 18);
      ctx.bezierCurveTo(cx - 56, mouthY - 28, cx - 22, mouthY + 42, cx, mouthY);
      ctx.bezierCurveTo(cx + 22, mouthY - 32, cx + 56, mouthY + 38, cx + 96, mouthY + 12);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 40, faceStyle);
    }
    drawSweatDrop(ctx, eyeRx + 104, eyeY - 82, 1.05);
  } else if (expression === 'mistake_oops') {
    drawBlush(ctx, blushLx + 8, blushY + 6, 110, 62, BLUSH_HURT, 0.84, 0.40, chStyle);
    drawBlush(ctx, blushRx - 8, blushY + 6, 110, 62, BLUSH_HURT, 0.84, 0.40, chStyle);
    drawChevronEye(ctx, eyeLx + 20, eyeY + 4, 1, 68, 42, 21, eyeInk);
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
    drawClosedSmile(cx, mouthY + 8, 72, 26, 17.5);
    drawSpeciesNose(ctx, cx, mouthY - 36, faceStyle);
    drawSweatDrop(ctx, eyeRx + 102, eyeY - 84, 0.96);
  } else if (expression === 'grace_relief') {
    drawBlush(ctx, blushLx, blushY + 4, 96, 48, blushCol, 0.82, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 4, 96, 48, blushCol, 0.82, 0.62, chStyle);
    drawClosedArcEye(ctx, eyeLx + 12, eyeY - 4, 72, 52, 21, eyeInk);
    drawClosedArcEye(ctx, eyeRx - 12, eyeY - 4, 72, 52, 21, eyeInk);
    drawClosedSmile(cx, mouthY + 4, 92, 24, 17);
    drawSpeciesNose(ctx, cx, mouthY - 36, faceStyle);
    drawSweatDrop(ctx, eyeRx + 98, eyeY - 76, 0.84);
  } else if (expression === 'battered_grit') {
    drawBlush(ctx, blushLx, blushY + 10, 82, 42, blushCol, 0.72, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 10, 82, 42, blushCol, 0.72, 0.62, chStyle);
    drawChevronEye(ctx, eyeLx + 18, eyeY + 10, 1, 64, 38, 21, eyeInk);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 8, eyeY + 10, true, darkMask);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 21;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeRx + 54, eyeY - 74);
    ctx.lineTo(eyeRx - 64, eyeY - 36);
    ctx.stroke();
    if (!hasBeak) {
      ctx.beginPath();
      ctx.moveTo(cx - 72, mouthY + 16);
      ctx.quadraticCurveTo(cx + 8, mouthY - 12, cx + 82, mouthY + 10);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
    }
  } else if (expression === 'dizzy_ko') {
    drawBlush(ctx, blushLx, blushY + 10, 88, 44, blushCol, 0.72, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 10, 88, 44, blushCol, 0.72, 0.62, chStyle);
    drawCrossEye(ctx, eyeLx + 12, eyeY + 4, 54, 23, eyeInk);
    drawCrossEye(ctx, eyeRx - 12, eyeY + 4, 54, 23, eyeInk);
    if (!hasBeak) {
      ctx.strokeStyle = INK;
      ctx.lineWidth = 18;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 86, mouthY + 16);
      ctx.bezierCurveTo(cx - 42, mouthY - 26, cx + 42, mouthY + 46, cx + 86, mouthY + 2);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
    }
    drawSparkle4(ctx, cx - 72, eyeY - 96, 26, GOLD_STAR);
    drawSparkle4(ctx, cx + 72, eyeY - 102, 22, GOLD_STAR);
  } else if (expression === 'heal_bliss') {
    drawBlush(ctx, blushLx + 4, blushY + 2, 118, 66, BLUSH_HURT, 0.84, 0.42, chStyle);
    drawBlush(ctx, blushRx - 4, blushY + 2, 118, 66, BLUSH_HURT, 0.84, 0.42, chStyle);
    drawHappyArcEye(ctx, eyeLx + 12, eyeY, 72, 54, 22, eyeInk);
    drawHappyArcEye(ctx, eyeRx - 12, eyeY, 72, 54, 22, eyeInk);
    drawClosedSmile(cx, mouthY + 4, 96, 26, 17.5);
    drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
    drawSparkle4(ctx, eyeLx - 94, eyeY - 68, 28, GOLD_STAR);
    drawSparkle4(ctx, eyeRx + 94, eyeY - 68, 28, GOLD_STAR);
  } else if (expression === 'powerup_hype') {
    drawBlush(ctx, blushLx + 6, blushY + 8, 108, 56, BLUSH_HURT, 0.86, 0.62, chStyle);
    drawBlush(ctx, blushRx - 6, blushY + 8, 108, 56, BLUSH_HURT, 0.86, 0.62, chStyle);
    drawStarShape(ctx, eyeLx + 8, eyeY - 2, 82, 36, GOLD_STAR, INK, 13);
    drawStarShape(ctx, eyeRx - 8, eyeY - 2, 82, 36, GOLD_STAR, INK, 13);
    if (!hasBeak) {
      drawOpenMouth(cx, mouthY - 30, 146, 214);
      drawSpeciesNose(ctx, cx, mouthY - 58, faceStyle);
    }
  } else if (expression === 'aha_hint') {
    drawBlush(ctx, blushLx, blushY + 6, 94, 46, blushCol, 0.82, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 6, 94, 46, blushCol, 0.82, 0.62, chStyle);
    drawSingleEyeStyle(ctx, 'googly_wide', eyeLx + 6, eyeY + 4, false, darkMask);
    drawSingleEyeStyle(ctx, 'googly_wide', eyeRx - 6, eyeY + 4, true, darkMask);
    drawSparkle4(ctx, cx, eyeY - 102, 34, GOLD_STAR);
    if (!hasBeak) {
      ctx.fillStyle = MOUTH_DARK;
      ctx.strokeStyle = INK;
      ctx.lineWidth = 17;
      ctx.beginPath();
      ctx.ellipse(cx, mouthY + 8, 42, 48, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 46, faceStyle);
    }
  } else if (expression === 'pet_blush') {
    drawBlush(ctx, blushLx + 16, blushY, 152, 92, BLUSH_HURT, 0.90, 0.34, chStyle);
    drawBlush(ctx, blushRx - 16, blushY, 152, 92, BLUSH_HURT, 0.90, 0.34, chStyle);
    drawHappyArcEye(ctx, eyeLx + 16, eyeY, 72, 54, 22, eyeInk);
    drawHappyArcEye(ctx, eyeRx - 16, eyeY, 72, 54, 22, eyeInk);
    drawClosedSmile(cx, mouthY + 2, 86, 24, 17.5);
    drawSpeciesNose(ctx, cx, mouthY - 38, faceStyle);
  } else if (expression === 'victory_proud') {
    drawBlush(ctx, blushLx, blushY + 4, 102, 52, blushCol, 0.86, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 4, 102, 52, blushCol, 0.86, 0.62, chStyle);
    drawHappyArcEye(ctx, eyeLx + 12, eyeY + 2, 74, 54, 22, eyeInk);
    drawHappyArcEye(ctx, eyeRx - 12, eyeY + 2, 74, 54, 22, eyeInk);
    if (!hasBeak) {
      drawOpenMouth(cx, mouthY - 22, 128, 172);
      drawSpeciesNose(ctx, cx, mouthY - 56, faceStyle);
    }
    drawSparkle4(ctx, eyeLx - 94, eyeY - 76, 26, GOLD_STAR);
    drawSparkle4(ctx, eyeRx + 94, eyeY - 76, 26, GOLD_STAR);
  } else if (expression === 'defeat_slump') {
    drawBlush(ctx, blushLx, blushY + 12, 82, 40, blushCol, 0.62, 0.62, chStyle);
    drawBlush(ctx, blushRx, blushY + 12, 82, 40, blushCol, 0.62, 0.62, chStyle);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeLx + 12, eyeY + 16, false, darkMask);
    drawSingleEyeStyle(ctx, 'cozy_dots', eyeRx - 12, eyeY + 16, true, darkMask);
    ctx.strokeStyle = INK;
    ctx.lineWidth = 20;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(eyeLx - 56, eyeY - 46);
    ctx.lineTo(eyeLx + 58, eyeY - 82);
    ctx.moveTo(eyeRx + 56, eyeY - 46);
    ctx.lineTo(eyeRx - 58, eyeY - 82);
    ctx.stroke();
    if (!hasBeak) {
      ctx.beginPath();
      ctx.moveTo(cx - 64, mouthY + 26);
      ctx.quadraticCurveTo(cx, mouthY - 18, cx + 64, mouthY + 26);
      ctx.stroke();
      drawSpeciesNose(ctx, cx, mouthY - 36, faceStyle);
    }
  } else if (expression === 'silly_blep') {
    drawBlush(ctx, blushLx + 6, blushY + 4, 104, 54, BLUSH_HURT, 0.85, 0.62, chStyle);
    drawBlush(ctx, blushRx - 6, blushY + 4, 104, 54, BLUSH_HURT, 0.85, 0.62, chStyle);
    drawSingleEyeStyle(ctx, eyeStyle, eyeLx, eyeY, false, darkMask);
    drawChevronEye(ctx, eyeRx - 16, eyeY + 4, -1, 72, 42, 22, eyeInk);
    drawClosedSmile(cx, mouthY - 4, 92, 22, 17.5);
    drawSpeciesNose(ctx, cx, mouthY - 40, faceStyle);
    // Adorable coral blep tongue sticking out cleanly!
    const tongueY = hasBeak ? mouthY + 34 : mouthY + 2;
    ctx.fillStyle = TONGUE_CORAL;
    ctx.strokeStyle = INK;
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(cx - 38, tongueY);
    ctx.bezierCurveTo(cx - 42, tongueY + 84, cx + 42, tongueY + 84, cx + 38, tongueY);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, tongueY + 12);
    ctx.lineTo(cx, tongueY + 50);
    ctx.lineWidth = 11;
    ctx.stroke();
  }

  return c;
}

/** Lazy on-demand GPU CanvasTexture cache supporting all 23 Emotions x 10 Eye Styles x 14 Species! */
export class AxolotlFaceTextureCache {
  private cache = new Map<string, THREE.CanvasTexture>();
  private faceStyle: Character3DFaceStyle;
  private maxAnisotropy: number;

  constructor(faceStyle: Character3DFaceStyle = DEFAULT_FACE_STYLE, maxAnisotropy = 4) {
    this.faceStyle = faceStyle;
    this.maxAnisotropy = Math.max(1, Math.min(4, maxAnisotropy));
  }

  public setMaxAnisotropy(maxAnisotropy: number): void {
    this.maxAnisotropy = Math.max(1, Math.min(4, maxAnisotropy || 1));
  }

  public setFaceStyle(faceStyle: Character3DFaceStyle): void {
    if (this.faceStyle === faceStyle) return;
    this.dispose();
    this.faceStyle = faceStyle;
  }

  public get(expression: AxolotlExpressionId, eyeStyle: EyeStyleId = 'spiral_swirl'): THREE.CanvasTexture {
    const styleSensitive =
      expression === 'neutral' || expression === 'confident' || expression === 'silly_blep';
    const key = styleSensitive ? `${expression}::${eyeStyle}` : expression;
    const existing = this.cache.get(key);
    if (existing) return existing;

    const canvas = renderAxolotlFaceCanvas(expression, eyeStyle, undefined, this.faceStyle);
    const tex = new THREE.CanvasTexture(canvas);
    tex.flipY = true;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = this.maxAnisotropy;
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
