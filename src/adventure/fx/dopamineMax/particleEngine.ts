/**
 * Pure TypeScript, deterministic 2D Particle & Board VFX Engine for "Dopamine Max".
 *
 * Zero `Math.random()` (seeded Mulberry32), layered cut-paper visuals with soft
 * sepia shadows + ink registration, `MAX_LIVE_PARTICLES = 260`, and calm-at-rest TTLs.
 */
import { FINISHER_DEFAULT_DAMAGE_MULT, FinisherDamageMultStorage } from '@/utils/fxSettingsStorage';
import { createMulberry32 } from '@/utils/prng';
import type {
  BoardSignatureKind,
  CardDestructionStyle,
  DopamineBurstPayload,
  ParticleBurstPattern,
  ParticleShape,
  Point,
  Rect,
  StageAllyVolleyPayload,
  TetherStyle,
  WeaponVfxProfile,
} from './types';

export const MAX_LIVE_PARTICLES = 260;
export const MAX_EFFECT_TTL_MS = 820;
export const MAX_HIGH_DAMAGE_TTL_MS = MAX_EFFECT_TTL_MS * 3;
export const FINISHING_BLOW_VFX_DAMAGE_MULT = FINISHER_DEFAULT_DAMAGE_MULT;
export const ACT1_EXPLOSION_DELAY_MS = 85;
export const HOMING_SCATTER_RATIO = 0.22;
export const HOMING_FLIGHT_MIN_MS = 155;
export const HOMING_FLIGHT_MAX_MS = 255;
export const ENEMY_IMPACT_MAX_RADIUS_PX = 28;
export const ENEMY_IMPACT_MAX_TTL_MS = 260;

const CAPS = {
  signatures: 36,
  tethers: 28,
  triads: 8,
  speedLines: 6,
  prismPulses: 6,
  impactRings: 24,
  allyParticles: 64,
  allyImpacts: 12,
} as const;
const ALLY_IMPACT_MAX_RADIUS_PX = 20;
const ALLY_IMPACT_TTL_MS = 180;

const DEFAULT_INK = '#161412';
const DEFAULT_CORE = '#FFF8E4';
const PAPER_SHADOW_FILL = 'rgba(48, 28, 12, 0.36)';
const PAPER_TIER_SHADOW = 'rgba(48, 28, 12, 0.34)';
const PAPER_CUT_EDGE = '#4A2C16';
const PAPER_PUFF_BACK = '#D9CCB4';
const PAPER_PUFF_TOP = '#FAF4E6';
const PAPER_PUFF_EDGE = 'rgba(120, 96, 68, 0.55)';
const PAPER_CARD_EDGE = 'rgba(154, 128, 93, 0.42)';
const DARK_CHARCOAL_HEX = new Set(['#1E1410', '#161412', '#26211E', '#1F0F08', '#171C21']);
const RAINBOW_PALETTE: readonly string[] = ['#D94826', '#F29D2E', '#FAD54A', '#246960', '#2B79B8', '#8E62B8'];

export const PARTICLE_SHAPES: readonly ParticleShape[] = [
  'shard', 'spark', 'ember', 'smoke', 'coin', 'confetti', 'snowflake', 'lightning-seg',
  'heart', 'clover', 'star4', 'prism-tri', 'gear', 'sand', 'thorn', 'tar-blob',
  'chain-link', 'eye-glint', 'note', 'card-suit', 'feather', 'petal', 'bubble', 'rune',
] as const;

export const ALL_PARTICLE_GEOMETRIES: readonly ParticleShape[] = [...PARTICLE_SHAPES, 'card-shard'] as const;

export const BOARD_SIGNATURES: readonly BoardSignatureKind[] = [
  'blast-crater', 'prism-beam', 'sky-lightning', 'ricochet-bolt', 'inferno-wave', 'katana-slash',
  'garlic-nova', 'orbit-cross', 'chain-harpoon', 'magnet-field', 'frost-nova', 'gold-fountain',
  'clock-warp', 'pinata-burst', 'spotlight-lock', 'abyss-vortex', 'sacred-halo', 'vine-lash',
] as const;

export const createSeededRng = (seed: number): (() => number) => createMulberry32(seed >>> 0);

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const x = clamp(t, 0, 1) - 1;
  return 1 + (c1 + 1) * x * x * x + c1 * x * x;
};
const rectCenter = (r: Rect): Point => ({ x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 });
const rectUnit = (r: Rect): number => Math.max(24, Math.min(r.w, r.h));

const finitePos = (n?: number): number => (typeof n === 'number' && Number.isFinite(n) ? Math.max(0, n) : 0);

export function effectiveVfxDamage(damage?: number, isFinishingBlow?: boolean, finisherMult?: number): number {
  const d = finitePos(damage);
  if (!isFinishingBlow) return d;
  const mult = typeof finisherMult === 'number' && Number.isFinite(finisherMult) && finisherMult > 0
    ? finisherMult
    : FinisherDamageMultStorage.get();
  return d * mult;
}

export function damageTtlScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  return d <= 100 ? 1.0 : Math.min(3.0, 1.0 + Math.log10(d / 100));
}

export function damageDistanceScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  if (d <= 0) return 0.9;
  if (d <= 30) return 0.88 + 0.12 * (d / 30);
  return Math.min(3.2, 1.0 + 0.78 * Math.log10(d / 30));
}

export function damageCountScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  return d <= 30 ? 1.0 : Math.min(1.95, 1.0 + 0.36 * Math.log10(d / 30));
}

export type LiveParticleKind = 'burst' | 'homing' | 'impact' | 'card-shard';

interface ColorSet {
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
}
interface TimedSeeded {
  seed: number;
  ageMs: number;
  ttlMs: number;
}
interface StageBounds {
  stageTopY: number;
  stageBottomY: number;
}
interface ImpactSpecBase extends ColorSet {
  target: Point;
  primaryShape: ParticleShape;
  secondaryShape?: ParticleShape;
  palette: readonly string[];
  spinSpeed: number;
  seed: number;
}
interface EnemyImpactBurstSpec extends ImpactSpecBase {
  gravity: number;
  count: number;
  maxRadius: number;
  ttlMs: number;
  suppressRender?: boolean;
}
export interface HomingFlightState {
  origin: Point;
  scatterApex: Point;
  control: Point;
  target: Point;
  scatterRatio: number;
  triggersImpactBurst: boolean;
  impactSpec?: EnemyImpactBurstSpec;
}
export interface LiveEnemyImpactRing extends ColorSet, TimedSeeded {
  x: number;
  y: number;
  maxRadius: number;
  suppressRender?: boolean;
}
export interface LiveParticle {
  shape: ParticleShape;
  x: number; y: number; vx: number; vy: number;
  gravity: number; drag: number; size: number;
  rotation: number; spin: number; phase: number; phaseSpeed: number;
  ageMs: number; ttlMs: number;
  color: string; secondaryColor: string; coreColor: string; inkColor: string;
  variant: number; swirlCenterX: number; swirlCenterY: number; swirlPull: number;
  kind?: LiveParticleKind;
  homing?: HomingFlightState;
  streakWeight?: number;
  bouncesLeft?: number;
  suppressHudCross?: boolean;
}
interface LiveAllyImpactSpec extends ImpactSpecBase, StageBounds {
  isBig: boolean;
}
export interface LiveAllyVolleyParticle extends LiveParticle, StageBounds {
  allyOrigin: Point; allyControl: Point; allyTarget: Point;
  delayMs: number; flightMs: number;
  allyImpactSpec?: LiveAllyImpactSpec;
}
export interface LiveAllyImpactFlash extends ColorSet, TimedSeeded, StageBounds {
  x: number; y: number; maxRadius: number;
}
interface LiveAllySparkParticle extends LiveParticle, StageBounds {}
interface LiveSignature extends ColorSet, TimedSeeded {
  kind: BoardSignatureKind; slotRects: Rect[]; boardRect: Rect | null;
  slashAngleRad: number; intensity: number; isRainbow: boolean;
}
interface LiveTether extends ColorSet, TimedSeeded {
  style: TetherStyle; from: Point; to: Point;
  bend: number; indexInBurst: number; isBombFuse?: boolean; suppressRender?: boolean;
}
interface LiveTriadWeb extends ColorSet, TimedSeeded {
  points: Point[]; centroid: Point; isRainbow: boolean;
}
interface LiveSpeedLines extends TimedSeeded {
  bounds: Rect | null; color: string; inkColor: string; count: number;
}
interface LivePrismPulse extends TimedSeeded {
  bounds: Rect | null; primaryColor: string; secondaryColor: string; inkColor: string;
}
interface PendingBurst { payload: DopamineBurstPayload; queuedDelayMs: number; }
export interface EngineStats {
  pendingBursts: number; particles: number; signatures: number;
  tethers: number; triads: number; speedLines: number; prismPulses: number;
}

interface HomingSampleOut {
  x: number;
  y: number;
  vx: number;
  vy: number;
}
const SCRATCH_HOMING_STEP: HomingSampleOut = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_HOMING_MID: HomingSampleOut = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_HOMING_TAIL: HomingSampleOut = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_JAGGED_A: Point[] = [];
const SCRATCH_JAGGED_B: Point[] = [];
const SCRATCH_BRANCH_START: Point = { x: 0, y: 0 };

// ─── Shared Canvas2D Papercraft Drawing Primitives ──────────────────────────

const registerInkStroke = (ctx: CanvasRenderingContext2D, inkColor: string): void => {
  ctx.save(); ctx.globalAlpha = 0.01; ctx.strokeStyle = inkColor; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0.1, 0); ctx.stroke(); ctx.restore();
};

const tracePolygon = (ctx: CanvasRenderingContext2D, pts: readonly Point[], close = true): void => {
  if (pts.length === 0) return;
  ctx.beginPath(); ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
};

const traceFlatPoly = (ctx: CanvasRenderingContext2D, c: readonly number[], sx: number, sy: number, ox = 0, oy = 0, close = true): void => {
  ctx.beginPath(); ctx.moveTo(c[0] * sx + ox, c[1] * sy + oy);
  for (let i = 2; i < c.length; i += 2) ctx.lineTo(c[i] * sx + ox, c[i + 1] * sy + oy);
  if (close) ctx.closePath();
};

const traceStarburst = (ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number, rot: number): void => {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = rot + (i * Math.PI) / spikes;
    const rad = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(a) * rad;
    const py = cy + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
  }
  ctx.closePath();
};

const fillShadowedStar = (ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number, rot: number, fill: string, dx = 1.4, dy = 2.0): void => {
  traceStarburst(ctx, cx + dx, cy + dy, spikes, outerR, innerR, rot); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
  traceStarburst(ctx, cx, cy, spikes, outerR, innerR, rot); ctx.fillStyle = fill; ctx.fill();
};

const fillDisc = (ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string): void => {
  ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fillStyle = fill; ctx.fill();
};

const shadowFillFn = (ctx: CanvasRenderingContext2D, trace: (ox: number, oy: number) => void, fill: string, dx = 1.4, dy = 2.0, shadow = PAPER_SHADOW_FILL): void => {
  trace(dx, dy); ctx.fillStyle = shadow; ctx.fill();
  trace(0, 0); ctx.fillStyle = fill; ctx.fill();
};

const shadowPoly = (ctx: CanvasRenderingContext2D, c: readonly number[], sx: number, sy: number, fill: string, dx = 1.4, dy = 2.0, stroke?: string, strokeW?: number): void => {
  traceFlatPoly(ctx, c, sx, sy, dx, dy); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
  traceFlatPoly(ctx, c, sx, sy, 0, 0); ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; if (strokeW !== undefined) ctx.lineWidth = strokeW; ctx.stroke(); }
};

const strokeLayers = (ctx: CanvasRenderingContext2D, pts: readonly Point[], layers: readonly (readonly [string, number])[], shadowW?: number, dx = 1.5, dy = 2.2, shadowColor = PAPER_SHADOW_FILL): void => {
  if (shadowW !== undefined) {
    ctx.save(); ctx.translate(dx, dy); tracePolygon(ctx, pts, false);
    ctx.strokeStyle = shadowColor; ctx.lineWidth = shadowW; ctx.stroke(); ctx.restore();
  }
  tracePolygon(ctx, pts, false);
  for (let i = 0; i < layers.length; i++) { ctx.strokeStyle = layers[i][0]; ctx.lineWidth = layers[i][1]; ctx.stroke(); }
};

const strokeShadowedSeg = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, lw: number, shadowLw: number, dx = 1.4, dy = 2.0, coreColor?: string, coreLw?: number): void => {
  ctx.beginPath(); ctx.moveTo(x0 + dx, y0 + dy); ctx.lineTo(x1 + dx, y1 + dy); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = shadowLw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke();
  if (coreColor && coreLw) { ctx.strokeStyle = coreColor; ctx.lineWidth = coreLw; ctx.stroke(); }
};

const drawPaperPuff = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, lobes: readonly (readonly [number, number, number])[], sdx: number, sdy: number, strokeBack: boolean, topCount: number, topShadow: boolean): void => {
  for (const [lx, ly, lr] of lobes) fillDisc(ctx, cx + lx * r + sdx, cy + ly * r + sdy, lr * r, PAPER_SHADOW_FILL);
  ctx.fillStyle = PAPER_PUFF_BACK;
  if (strokeBack) { ctx.strokeStyle = PAPER_PUFF_EDGE; ctx.lineWidth = 1.1; }
  for (const [lx, ly, lr] of lobes) {
    ctx.beginPath(); ctx.arc(cx + lx * r, cy + ly * r, lr * r, 0, Math.PI * 2); ctx.fill();
    if (strokeBack) ctx.stroke();
  }
  if (topShadow) {
    for (let k = 0; k < topCount; k++) {
      const [lx, ly, lr] = lobes[k];
      fillDisc(ctx, cx + lx * r * 0.72 + 1.0, cy + ly * r * 0.72 - r * 0.08 + 1.4, lr * r * 0.74, 'rgba(44, 28, 16, 0.12)');
    }
  }
  const topYOff = strokeBack ? -r * 0.1 : -r * 0.08;
  for (let k = 0; k < topCount; k++) {
    const [lx, ly, lr] = lobes[k];
    fillDisc(ctx, cx + lx * r * 0.72, cy + ly * r * 0.72 + topYOff, lr * r * 0.74, PAPER_PUFF_TOP);
  }
};

const BLAST_PUFF_LOBES: readonly (readonly [number, number, number])[] = [[-0.5, 0.16, 0.56], [0.5, 0.18, 0.52], [-0.14, -0.22, 0.64], [0.24, -0.14, 0.56]];
const SMOKE_PUFF_LOBES: readonly (readonly [number, number, number])[] = [[-0.42, 0.14, 0.54], [0.42, 0.16, 0.5], [0, -0.24, 0.64], [0, 0.24, 0.44]];

const clampBurstToViewport = (cx: number, cy: number, radius: number, viewportW: number, minRadius: number, clipTopY = 0): { x: number; y: number; r: number } => {
  const availTop = clipTopY > 0 ? Math.max(minRadius, (cy - clipTopY) * 0.94) : radius;
  if (viewportW <= 0 || !Number.isFinite(viewportW)) return { x: cx, y: cy, r: Math.min(radius, availTop) };
  const pad = 4;
  const minCenter = Math.min(58, viewportW * 0.5);
  const maxCenter = Math.max(minCenter, viewportW - 58);
  const baseCenter = clamp(cx, minCenter, maxCenter);
  const distRight = viewportW - pad - baseCenter;
  const distLeft = baseCenter - pad;
  let nextX = baseCenter;
  if (distLeft < radius && distLeft < distRight) nextX = baseCenter + Math.min(16, radius - distLeft);
  else if (distRight < radius && distRight <= distLeft) nextX = baseCenter - Math.min(16, radius - distRight);
  nextX = clamp(nextX, minCenter, maxCenter);
  return { x: nextX, y: cy, r: Math.min(radius, Math.max(minRadius, Math.min(nextX - pad, viewportW - pad - nextX)), availTop) };
};

const drawLayeredPaperStarburst = (ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, spikes: number, rot: number, tier2Fill: string, tier3Fill: string, tier4Fill: string, inkColor: string): void => {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAPER_CUT_EDGE;
  const tiers: readonly (readonly [number, number, number, number, number, number, string, string, number])[] = [
    [spikes, 1.0, 0.54, 0, 3.0, 4.0, PAPER_SHADOW_FILL, DEFAULT_CORE, 1.6],
    [spikes, 0.88, 0.47, 0, 2.0, 2.8, PAPER_TIER_SHADOW, tier2Fill, 1.5],
    [Math.max(7, spikes - 2), 0.71, 0.35, 0.21, 1.5, 2.1, PAPER_TIER_SHADOW, tier3Fill, 1.3],
    [Math.max(6, spikes - 4), 0.48, 0.23, -0.16, 1.0, 1.5, PAPER_TIER_SHADOW, tier4Fill, 1.1],
  ];
  for (const [sp, oS, iS, dR, sdx, sdy, shCol, fill, lw] of tiers) {
    traceStarburst(ctx, cx + sdx, cy + sdy, sp, outerR * oS, outerR * iS, rot + dR); ctx.fillStyle = shCol; ctx.fill();
    traceStarburst(ctx, cx, cy, sp, outerR * oS, outerR * iS, rot + dR); ctx.fillStyle = fill; ctx.fill(); ctx.lineWidth = lw; ctx.stroke();
  }
  traceStarburst(ctx, cx, cy, 6, outerR * 0.23, outerR * 0.11, rot); ctx.fillStyle = DEFAULT_CORE; ctx.fill();
  registerInkStroke(ctx, inkColor);
};

const drawBraidedPaperFuse = (ctx: CanvasRenderingContext2D, pts: readonly Point[], fade: number, primaryColor: string, inkColor: string): void => {
  if (pts.length < 2) return;
  const cordW = 5.8;
  strokeLayers(ctx, pts, [['#5C3B1E', cordW + 1.4], ['#D8B684', cordW - 0.6]], cordW + 2.4, 2.2, 3.0);
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1]; const cur = pts[i]; const next = pts[i + 1];
    const dx = next.x - prev.x; const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len; const ty = dy / len; const hw = cordW * 0.44;
    ctx.beginPath(); ctx.moveTo(cur.x + ty * hw - tx * 1.9, cur.y - tx * hw - ty * 1.9); ctx.lineTo(cur.x - ty * hw + tx * 1.9, cur.y + tx * hw + ty * 1.9);
    ctx.strokeStyle = i % 2 === 0 ? '#5C3B1E' : '#F7EBD2'; ctx.lineWidth = 1.65; ctx.stroke();
  }
  const sparkMid = primaryColor || '#F59E0B';
  drawLayeredPaperStarburst(ctx, pts[0].x, pts[0].y, Math.max(8, 13.5 * fade), 8, fade * 3.1, '#D97706', sparkMid, '#FCE172', inkColor);
  const tip = pts[pts.length - 1];
  drawLayeredPaperStarburst(ctx, tip.x, tip.y, Math.max(5, 9.5 * fade), 8, fade * 2.2, '#D97706', sparkMid, '#FCE172', inkColor);
};

const buildJaggedPointsInto = (a: Point, b: Point, segments: number, amp: number, seed: number, phaseBucket: number, out: Point[]): Point[] => {
  const rng = createSeededRng((seed ^ Math.imul(phaseBucket + 1, 2654435761)) >>> 0);
  const dx = b.x - a.x; const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len; const ny = dx / len;
  const count = segments + 1;
  while (out.length < count) out.push({ x: 0, y: 0 });
  out.length = count;
  out[0].x = a.x; out[0].y = a.y;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const offset = (rng() * 2 - 1) * amp * (0.45 + 0.55 * Math.sin(t * Math.PI));
    out[i].x = a.x + dx * t + nx * offset; out[i].y = a.y + dy * t + ny * offset;
  }
  out[segments].x = b.x; out[segments].y = b.y;
  return out;
};

const quadPoint = (p0: Point, p1: Point, p2: Point, t: number): Point => {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
};

function sampleHomingCurveInto(h: HomingFlightState, uRaw: number, ttlSec: number, out: HomingSampleOut): HomingSampleOut {
  const u = clamp(uRaw, 0, 1);
  const split = h.scatterRatio;
  const safeTtlSec = Math.max(0.05, ttlSec);
  if (u <= split) {
    const s = split > 0 ? u / split : 1;
    const eased = easeOutCubic(s);
    const oneMinusS = 1 - s;
    const deriv = (3 * oneMinusS * oneMinusS) / (Math.max(0.01, split) * safeTtlSec);
    out.x = lerp(h.origin.x, h.scatterApex.x, eased);
    out.y = lerp(h.origin.y, h.scatterApex.y, eased);
    out.vx = (h.scatterApex.x - h.origin.x) * deriv;
    out.vy = (h.scatterApex.y - h.origin.y) * deriv;
    return out;
  }
  const prog = (u - split) / Math.max(0.01, 1 - split);
  const e = 0.25 * prog + 0.75 * prog * prog;
  const me = 1 - e;
  const deDt = (0.25 + 1.5 * prog) / (Math.max(0.01, 1 - split) * safeTtlSec);
  out.x = me * me * h.scatterApex.x + 2 * me * e * h.control.x + e * e * h.target.x;
  out.y = me * me * h.scatterApex.y + 2 * me * e * h.control.y + e * e * h.target.y;
  out.vx = (2 * me * (h.control.x - h.scatterApex.x) + 2 * e * (h.target.x - h.control.x)) * deDt;
  out.vy = (2 * me * (h.control.y - h.scatterApex.y) + 2 * e * (h.target.y - h.control.y)) * deDt;
  return out;
}

const swapPop = <T>(list: T[], idx: number): void => {
  const last = list.length - 1;
  if (idx !== last) list[idx] = list[last];
  list.pop();
};

const pushCapped = <T>(list: T[], item: T, max: number): void => {
  list.push(item);
  if (list.length > max) list.splice(0, list.length - max);
};

const resolvePalette = (profile: WeaponVfxProfile, isRainbow: boolean, blendRainbow = false): readonly string[] => {
  const specPal = profile.particles.palette;
  const base = specPal && specPal.length > 0
    ? specPal
    : [profile.primaryColor, profile.secondaryColor, profile.coreColor || DEFAULT_CORE];
  if (!isRainbow) return base;
  if (!blendRainbow || profile.rainbow) return RAINBOW_PALETTE;
  return [base[0], RAINBOW_PALETTE[0], RAINBOW_PALETTE[2], base[1] ?? RAINBOW_PALETTE[4], RAINBOW_PALETTE[5], RAINBOW_PALETTE[3]];
};

// Static normalized polygon coordinate tables (zero per-particle allocations)
const POLY_SHARD = [-0.9, -0.25, 0, -1.15, 0.95, -0.1, 0.45, 0.95, -0.65, 0.6];
const POLY_SHARD_BEVEL = [0, -0.78, 0.48, -0.08, -0.14, 0.18];
const POLY_EMBER_OUT = [0, -1.18, 0.82, 0.1, 0, 0.94, -0.82, 0.1];
const POLY_EMBER_HALF = [-0.82, 0.1, 0.82, 0.1, 0, 0.94];
const POLY_EMBER_IN = [0, -0.68, 0.48, 0.1, 0, 0.58, -0.48, 0.1];
const POLY_CONF_TRI = [0, -1.15, 1.05, 0.72, -0.95, 0.45];
const POLY_CONF_DIA = [0, -1.05, 1.05, 0, 0, 1.05, -1.05, 0];
const POLY_CONF_HALF = [-1.05, 0, 1.05, 0, 0, 1.05];
const POLY_CONF_IN = [0, -0.56, 0.56, 0, 0, 0.56, -0.56, 0];
const POLY_PRISM_OUT = [0, -1, 0.92, 0.72, -0.92, 0.72];
const POLY_PRISM_IN = [0, -0.45, 0.3, 0.34, -0.3, 0.34];
const POLY_SAND = [0, -0.85, 0.7, 0, 0, 0.85, -0.7, 0];
const POLY_RUNE = [0, -1.12, 0.86, 0, 0, 1.12, -0.86, 0];
const POLY_LIGHTNING = [-1.2, -0.55, -0.2, -0.1, -0.45, 0.25, 0.45, -0.18, 0.2, 0.2, 1.2, 0.6];
const POLY_CARD0 = [-1, -1, 0.88, -1, 1, 0.24, -0.52, 1, -1, 0.78];
const POLY_CARD0_PIP = [-0.56, -0.56, 0.42, -0.56, 0.42, -0.14, -0.56, -0.14];
const POLY_CARD1 = [-1, -1, 0.85, -1, 1, -0.35, 0.56, 0, 0.92, 0.46, 0.28, 0.94, -0.18, 0.58, -0.72, 1, -1, 0.62];
const POLY_CARD1_PIP = [-0.2, -0.56, 0.24, -0.14, -0.2, 0.28, -0.64, -0.14];
const POLY_CARD2 = [-1, -1, 1, -1, 0.92, 1, -0.94, 1];
const POLY_CARD3 = [-1, -1, 1, -1, 0.96, 0.35, 0.44, 0.88, 0, 0.42, -0.48, 0.94, -1, 0.38];
const POLY_CARD3_SOOT = [-0.96, 0.02, 0.96, -0.06, 0.96, 0.35, 0.44, 0.88, 0, 0.42, -0.48, 0.94, -1, 0.38];
const POLY_CARD3_GLOW = [-0.96, 0.02, 0.96, -0.06, 0.96, 0.14, -0.96, 0.18];
const POLY_CARD3_SEAM = [0.92, 0.34, 0.44, 0.86, 0, 0.42, -0.48, 0.9, -0.94, 0.38];
const POLY_CARD4 = [-1, -1, 1, -1, 1, 0.48, 0.22, 0.98, -0.36, 0.62, -1, 0.88];
const POLY_CARD4_PIP = [0, -0.42, 0.42, 0, 0, 0.42, -0.42, 0];

const CARD_SHARD_CFG: Partial<Record<CardDestructionStyle, readonly [baseCount: number, variant: number, sizeFactor: number, bounces: number]>> = {
  'slice-diagonal': [2, 0, 0.24, 0],
  'mirror-fracture': [2, 0, 0.24, 0],
  'shatter-blast': [4, 1, 0.19, 0],
  'frost-shatter': [4, 1, 0.19, 0],
  'pinata-confetti': [4, 1, 0.19, 0],
  'botanical-bloom': [4, 1, 0.19, 0],
  'prism-vaporise': [3, 2, 0.21, 0],
  'chrono-rewind': [3, 2, 0.21, 0],
  'inferno-char': [4, 3, 0.19, 0],
  'pinball-ricochet': [3, 4, 0.18, 2],
  'magnet-collapse': [2, 4, 0.19, 0],
};

const makeParticle = (
  shape: ParticleShape,
  x: number,
  y: number,
  vx: number,
  vy: number,
  gravity: number,
  drag: number,
  size: number,
  ttlMs: number,
  color: string,
  secondaryColor: string,
  coreColor: string,
  inkColor: string,
  spinRange: number,
  rng: () => number,
  kind: LiveParticleKind,
  swirlX = x,
  swirlY = y,
  swirlPull = 0,
  extra?: Partial<LiveParticle>,
): LiveParticle => ({
  shape, x, y, vx, vy, gravity, drag, size,
  rotation: rng() * Math.PI * 2,
  spin: (rng() * 2 - 1) * spinRange,
  phase: rng() * Math.PI * 2,
  phaseSpeed: 9 + rng() * 8,
  ageMs: 0,
  ttlMs,
  color,
  secondaryColor,
  coreColor,
  inkColor,
  variant: Math.floor(rng() * 6),
  swirlCenterX: swirlX,
  swirlCenterY: swirlY,
  swirlPull,
  kind,
  ...extra,
});

export class DopamineParticleEngine {
  private pendingBursts: PendingBurst[] = [];
  private particles: LiveParticle[] = [];
  private signatures: LiveSignature[] = [];
  private tethers: LiveTether[] = [];
  private triads: LiveTriadWeb[] = [];
  private speedLines: LiveSpeedLines[] = [];
  private prismPulses: LivePrismPulse[] = [];
  private impactRings: LiveEnemyImpactRing[] = [];
  private allyParticles: LiveAllyVolleyParticle[] = [];
  private allyImpacts: LiveAllyImpactFlash[] = [];
  private allySparks: LiveAllySparkParticle[] = [];
  private pendingImpactsBuf: EnemyImpactBurstSpec[] = [];
  private viewportW = 0;
  private viewportH = 0;
  private boardTopY: number | null = null;
  private edgeBounceEnabled = false;

  public setViewport(width: number, height: number): void {
    this.viewportW = Number.isFinite(width) && width > 0 ? width : 0;
    this.viewportH = Number.isFinite(height) && height > 0 ? height : 0;
  }

  public setEdgeBounce(enabled: boolean): void {
    this.edgeBounceEnabled = Boolean(enabled);
  }

  public enqueue(payload: DopamineBurstPayload): void {
    if (payload.boardRect && Number.isFinite(payload.boardRect.y)) this.boardTopY = payload.boardRect.y;
    const queuedDelayMs = Math.min(MAX_EFFECT_TTL_MS, finitePos(payload.delayMs) + finitePos(payload.explosionDelayMs));
    if (queuedDelayMs <= 0) this.spawnBurst(payload);
    else this.pendingBursts.push({ payload, queuedDelayMs });
  }

  public enqueueAllyVolley(payload: StageAllyVolleyPayload): void {
    const rng = createSeededRng((payload.seed ^ 0x9e3779b9) >>> 0);
    const { profile, origin, target, stageTopY, stageBottomY } = payload;
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette = resolvePalette(profile, payload.isRainbow, true);
    const spinRange = spec.spinSpeed ?? 6.5;
    const count = clamp(Math.round(payload.count), 3, 10);
    const leadFlightMs = clamp(Math.round(payload.leadFlightMs), 120, 260);
    const maxFlightMs = clamp(Math.round(payload.maxFlightMs), leadFlightMs, 320);
    const safeMinY = stageTopY + 5;
    const safeMaxY = Math.max(safeMinY + 6, stageBottomY - 5);
    const dist = Math.hypot(target.x - origin.x, target.y - origin.y) || 1;
    const midX = (origin.x + target.x) * 0.5;
    const midY = (origin.y + target.y) * 0.5;

    for (let i = 0; i < count; i++) {
      const frac = count > 1 ? i / (count - 1) : 0;
      const delayMs = i === 0 ? 0 : Math.round(frac * 44);
      const flightMs = i === 0
        ? leadFlightMs
        : clamp(Math.round(lerp(leadFlightMs + 10, maxFlightMs, frac) + (rng() - 0.5) * 10), leadFlightMs, maxFlightMs);
      const startPt: Point = { x: origin.x + (rng() - 0.5) * 8, y: clamp(origin.y + (rng() - 0.5) * 8, safeMinY, safeMaxY) };
      const endPt: Point = { x: target.x + (rng() - 0.5) * 6, y: clamp(target.y + (rng() - 0.5) * 8, safeMinY, safeMaxY) };
      const arcUp = clamp(dist * (0.22 + rng() * 0.1) + 12, 20, 42);
      const ctrlPt: Point = { x: midX + (rng() - 0.5) * 14, y: clamp(midY - arcUp + (i % 3 === 2 ? 5 : 0), safeMinY, safeMaxY - 6) };
      const shape: ParticleShape = spec.secondary && i % 3 === 2 ? spec.secondary : spec.primary;
      const baseSize = lerp(Math.max(4.8, spec.sizeMin * 0.92), Math.min(7.8, spec.sizeMax * 0.78), rng());
      const size = clamp((i === 0 ? baseSize * 1.08 : baseSize * 0.9) * (shape === 'bubble' || shape === 'smoke' ? 0.76 : 1), 4.4, 8.2);
      const allyImpactSpec: LiveAllyImpactSpec | undefined = i === 0
        ? {
            target: { x: target.x, y: clamp(target.y, safeMinY, safeMaxY) },
            stageTopY, stageBottomY, primaryShape: spec.primary, secondaryShape: spec.secondary,
            palette, primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor,
            coreColor, inkColor, spinSpeed: spinRange, isBig: payload.isBig,
            seed: (payload.seed ^ 0x94d049bb) >>> 0,
          }
        : undefined;

      this.allyParticles.push({
        ...makeParticle(shape, startPt.x, startPt.y, 0, 0, 0, 1, size, delayMs + flightMs,
          palette[i % palette.length], profile.secondaryColor, coreColor, inkColor, spinRange, rng, 'homing'),
        allyOrigin: startPt, allyControl: ctrlPt, allyTarget: endPt, stageTopY, stageBottomY, delayMs, flightMs,
        ...(allyImpactSpec ? { allyImpactSpec } : {}),
      });
    }
    if (this.allyParticles.length > CAPS.allyParticles) {
      this.allyParticles.splice(0, this.allyParticles.length - CAPS.allyParticles);
    }
  }

  private spawnAllyImpactBurst(spec: LiveAllyImpactSpec): void {
    const rng = createSeededRng(spec.seed);
    pushCapped(this.allyImpacts, {
      x: spec.target.x, y: spec.target.y, stageTopY: spec.stageTopY, stageBottomY: spec.stageBottomY,
      maxRadius: spec.isBig ? ALLY_IMPACT_MAX_RADIUS_PX : 16,
      primaryColor: spec.primaryColor, secondaryColor: spec.secondaryColor, coreColor: spec.coreColor, inkColor: spec.inkColor,
      seed: (spec.seed ^ 0x3c6ef372) >>> 0, ageMs: 0, ttlMs: ALLY_IMPACT_TTL_MS,
    }, CAPS.allyImpacts);

    const sparkCount = spec.isBig ? 7 : 5;
    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.PI * 0.55 + (i / Math.max(1, sparkCount - 1)) * Math.PI * 1.1 + (rng() - 0.5) * 0.25;
      const speed = lerp(58, 122, rng());
      const shape: ParticleShape = spec.secondaryShape && i % 3 === 2 ? spec.secondaryShape : spec.primaryShape;
      const size = clamp(lerp(3.4, 5.8, rng()), 3.2, 6.0);
      const ttlMs = clamp(Math.round(ALLY_IMPACT_TTL_MS * (0.78 + rng() * 0.22)), 130, ALLY_IMPACT_TTL_MS);
      this.allySparks.push({
        ...makeParticle(shape, spec.target.x + Math.cos(angle) * 2,
          clamp(spec.target.y + Math.sin(angle) * 2, spec.stageTopY + 3, spec.stageBottomY - 3),
          Math.cos(angle) * speed, Math.sin(angle) * speed, 35, 0.86, size, ttlMs,
          spec.palette[i % spec.palette.length], spec.secondaryColor, spec.coreColor, spec.inkColor,
          spec.spinSpeed, rng, 'impact', spec.target.x, spec.target.y),
        stageTopY: spec.stageTopY, stageBottomY: spec.stageBottomY,
      });
    }
    if (this.allySparks.length > CAPS.allyParticles) {
      this.allySparks.splice(0, this.allySparks.length - CAPS.allyParticles);
    }
  }

  public clear(): void {
    this.pendingBursts.length = 0;
    this.particles.length = 0;
    this.signatures.length = 0;
    this.tethers.length = 0;
    this.triads.length = 0;
    this.speedLines.length = 0;
    this.prismPulses.length = 0;
    this.impactRings.length = 0;
    this.allyParticles.length = 0;
    this.allyImpacts.length = 0;
    this.allySparks.length = 0;
    this.boardTopY = null;
  }

  private hasLiveVisuals(): boolean {
    return (
      this.particles.length > 0 || this.signatures.length > 0 || this.tethers.length > 0 ||
      this.triads.length > 0 || this.speedLines.length > 0 || this.prismPulses.length > 0 ||
      this.impactRings.length > 0 || this.allyParticles.length > 0 || this.allyImpacts.length > 0 ||
      this.allySparks.length > 0
    );
  }

  public isIdle(): boolean { return this.pendingBursts.length === 0 && !this.hasLiveVisuals(); }

  public getStats(): EngineStats {
    return {
      pendingBursts: this.pendingBursts.length,
      particles: this.particles.length,
      signatures: this.signatures.length,
      tethers: this.tethers.length,
      triads: this.triads.length,
      speedLines: this.speedLines.length,
      prismPulses: this.prismPulses.length,
    };
  }

  public getParticles(): readonly LiveParticle[] { return this.particles; }
  public getHomingParticles(): LiveParticle[] { return this.particles.filter(p => p.kind === 'homing'); }
  public getImpactParticles(): LiveParticle[] { return this.particles.filter(p => p.kind === 'impact'); }
  public getCardShardParticles(): LiveParticle[] { return this.particles.filter(p => p.kind === 'card-shard'); }
  public getImpactRings(): readonly LiveEnemyImpactRing[] { return this.impactRings; }
  public getAllyParticles(): readonly LiveAllyVolleyParticle[] { return this.allyParticles; }
  public getAllyImpacts(): readonly LiveAllyImpactFlash[] { return this.allyImpacts; }
  public getAllySparks(): readonly LiveParticle[] { return this.allySparks; }

  public step(rawDtMs: number): void {
    const dtMs = Number.isFinite(rawDtMs) ? Math.max(0, rawDtMs) : 0;
    if (dtMs > 0) {
      const dtSec = dtMs / 1000;
      const pendingImpacts = this.pendingImpactsBuf;
      pendingImpacts.length = 0;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.ttlMs) {
          if (p.homing?.triggersImpactBurst && p.homing.impactSpec) pendingImpacts.push(p.homing.impactSpec);
          swapPop(this.particles, i);
          continue;
        }
        if (p.homing) {
          const sample = sampleHomingCurveInto(p.homing, p.ageMs / p.ttlMs, p.ttlMs / 1000, SCRATCH_HOMING_STEP);
          p.x = sample.x; p.y = sample.y; p.vx = sample.vx; p.vy = sample.vy;
          p.rotation += p.spin * dtSec;
          p.phase += p.phaseSpeed * dtSec;
          continue;
        }
        if (p.swirlPull !== 0) {
          const dx = p.swirlCenterX - p.x;
          const dy = p.swirlCenterY - p.y;
          const inv = 1 / (Math.hypot(dx, dy) || 1);
          p.vx += (dx * inv * p.swirlPull - dy * inv * p.swirlPull * 0.72) * dtSec;
          p.vy += (dy * inv * p.swirlPull + dx * inv * p.swirlPull * 0.72) * dtSec;
        }
        const damping = Math.pow(p.drag, dtSec * 60);
        p.vx *= damping;
        p.vy = p.vy * damping + p.gravity * dtSec;
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        if (p.bouncesLeft && p.bouncesLeft > 0 && this.viewportW > 0 && this.viewportH > 0) {
          const margin = clamp(p.size * 0.5, 6, 18);
          let bounced = false;
          if (p.x < margin && p.vx < 0) { p.x = margin; p.vx = Math.abs(p.vx) * 0.8; bounced = true; }
          else if (p.x > this.viewportW - margin && p.vx > 0) { p.x = this.viewportW - margin; p.vx = -Math.abs(p.vx) * 0.8; bounced = true; }
          if (p.y < margin && p.vy < 0) { p.y = margin; p.vy = Math.abs(p.vy) * 0.76; bounced = true; }
          else if (p.y > this.viewportH - margin && p.vy > 0) { p.y = this.viewportH - margin; p.vy = -Math.abs(p.vy) * 0.72; bounced = true; }
          if (bounced) { p.spin = -p.spin * 1.25; p.bouncesLeft -= 1; }
        }
        p.rotation += p.spin * dtSec;
        p.phase += p.phaseSpeed * dtSec;
      }

      this.advanceTimedList(this.signatures, dtMs);
      this.advanceTimedList(this.tethers, dtMs);
      this.advanceTimedList(this.triads, dtMs);
      this.advanceTimedList(this.speedLines, dtMs);
      this.advanceTimedList(this.prismPulses, dtMs);
      this.advanceTimedList(this.impactRings, dtMs);
      this.advanceTimedList(this.allyImpacts, dtMs);

      const pendingAllyImpacts: LiveAllyImpactSpec[] = [];
      for (let i = this.allyParticles.length - 1; i >= 0; i--) {
        const p = this.allyParticles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.ttlMs) {
          if (p.allyImpactSpec) pendingAllyImpacts.push(p.allyImpactSpec);
          this.allyParticles.splice(i, 1);
          continue;
        }
        if (p.ageMs > p.delayMs) {
          const u = clamp((p.ageMs - p.delayMs) / Math.max(1, p.flightMs), 0, 1);
          const pos = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, Math.pow(u, 1.32));
          p.x = pos.x;
          p.y = clamp(pos.y, p.stageTopY + 3, p.stageBottomY - 4);
          p.rotation += p.spin * dtSec;
          p.phase += p.phaseSpeed * dtSec;
        }
      }

      for (let i = this.allySparks.length - 1; i >= 0; i--) {
        const s = this.allySparks[i];
        s.ageMs += dtMs;
        if (s.ageMs >= s.ttlMs) { this.allySparks.splice(i, 1); continue; }
        const damping = Math.pow(s.drag, dtSec * 60);
        s.vx *= damping;
        s.vy = s.vy * damping + s.gravity * dtSec;
        s.x += s.vx * dtSec;
        s.y = clamp(s.y + s.vy * dtSec, s.stageTopY + 3, s.stageBottomY - 3);
        s.rotation += s.spin * dtSec;
        s.phase += s.phaseSpeed * dtSec;
      }

      for (let i = 0; i < pendingImpacts.length; i++) this.spawnEnemyImpactBurst(pendingImpacts[i]);
      for (let i = 0; i < pendingAllyImpacts.length; i++) this.spawnAllyImpactBurst(pendingAllyImpacts[i]);
    }

    for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
      const item = this.pendingBursts[i];
      item.queuedDelayMs -= dtMs;
      if (item.queuedDelayMs <= 0) {
        swapPop(this.pendingBursts, i);
        this.spawnBurst(item.payload);
      }
    }
  }

  private advanceTimedList<T extends { ageMs: number; ttlMs: number }>(list: T[], dtMs: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].ageMs += dtMs;
      if (list[i].ageMs >= list[i].ttlMs) swapPop(list, i);
    }
  }

  private spawnBurst(payload: DopamineBurstPayload): void {
    if (payload.boardRect && Number.isFinite(payload.boardRect.y)) this.boardTopY = payload.boardRect.y;
    const rng = createSeededRng(payload.seed);
    const { profile } = payload;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const intensity = clamp(profile.intensity ?? 1, 0.6, 1.8);
    const isRainbow = Boolean(payload.isRainbow || profile.rainbow);

    const rawDmg = finitePos(payload.damage);
    const isZeroDamageSpawn = payload.damage === 0 && !payload.isLeadSet && !payload.isFoeOrSour;
    const dmg = effectiveVfxDamage(rawDmg, payload.isFinishingBlow);
    const bounceAll = Boolean(payload.edgeBounce ?? this.edgeBounceEnabled);
    const ttlMult = damageTtlScale(dmg);
    const distMult = damageDistanceScale(dmg);
    const countMult = damageCountScale(dmg);
    const baseMaxTtl = Math.min(MAX_HIGH_DAMAGE_TTL_MS, Math.round(MAX_EFFECT_TTL_MS * ttlMult));
    const maxBurstTtl = isZeroDamageSpawn ? Math.min(baseMaxTtl, 210) : baseMaxTtl;
    const streakWeight = dmg >= 100 ? clamp(0.35 + 0.325 * Math.log10(dmg / 100), 0.35, 1.0) : 0;

    const effectiveRects: Rect[] = payload.slotRects.length > 0
      ? payload.slotRects
      : payload.targetPoint
        ? [{ x: payload.targetPoint.x - 32, y: payload.targetPoint.y - 42, w: 64, h: 84 }]
        : payload.boardRect
          ? [{ x: payload.boardRect.x + payload.boardRect.w * 0.5 - 36, y: payload.boardRect.y + payload.boardRect.h * 0.5 - 46, w: 72, h: 92 }]
          : [];

    // 1. Board signature
    if (effectiveRects.length > 0) {
      if (this.signatures.length >= 2) {
        for (let i = 0; i < this.signatures.length - 1; i++) {
          this.signatures[i].ageMs = Math.max(this.signatures[i].ageMs, this.signatures[i].ttlMs * 0.72);
        }
      }
      const rawSigTtl = Math.min(1400, Math.round(clamp(Math.round(350 + payload.bigTier * 24), 260, 480) * Math.min(1.8, ttlMult)));
      pushCapped(this.signatures, {
        kind: profile.signature,
        slotRects: effectiveRects.slice(0, 12),
        boardRect: payload.boardRect,
        primaryColor: profile.primaryColor,
        secondaryColor: profile.secondaryColor,
        coreColor,
        inkColor,
        slashAngleRad: ((profile.slashAngleDeg ?? -35) * Math.PI) / 180,
        intensity: clamp(intensity * (1 + Math.min(0.28, Math.max(0, distMult - 1) * 0.14)), 0.6, 2.0),
        isRainbow,
        seed: (payload.seed ^ 0x9e3779b9) >>> 0,
        ageMs: 0,
        ttlMs: isZeroDamageSpawn ? Math.min(rawSigTtl, 180) : rawSigTtl,
      }, CAPS.signatures);
    }

    // 2. Lead Set Triad Resonance Web
    if (payload.isLeadSet && payload.slotRects.length >= 2) {
      const pts = payload.slotRects.map(rectCenter);
      let cx = 0;
      let cy = 0;
      for (const p of pts) { cx += p.x; cy += p.y; }
      pushCapped(this.triads, {
        points: pts,
        centroid: { x: cx / pts.length, y: cy / pts.length },
        primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, coreColor, inkColor,
        isRainbow, seed: (payload.seed ^ 0x7f4a7c15) >>> 0, ageMs: 0, ttlMs: 360,
      }, CAPS.triads);
    }

    // 3. Belt-to-Board Causal Weapon Tethers
    if (payload.sourcePoint && payload.slotRects.length > 0) {
      const targets = payload.slotRects.slice(0, 4);
      const tetherTtl = clamp(245 + payload.bigTier * 5, 235, 260);
      const rawFrom = payload.sourcePoint;
      const isBombFuse = profile.signature === 'blast-crater' && !payload.isLeadSet && !payload.isFoeOrSour;
      const suppressRender = Boolean(payload.isLeadSet) || isZeroDamageSpawn;
      const clampedFrom: Point = isBombFuse
        ? { x: rawFrom.x + 2, y: rawFrom.y - 4 }
        : payload.boardRect && rawFrom.y < payload.boardRect.y - 115
          ? { x: rawFrom.x, y: payload.boardRect.y - 92 }
          : rawFrom;
      for (let i = 0; i < targets.length; i++) {
        const dest = rectCenter(targets[i]);
        const bendSign = isBombFuse ? -1 : i % 2 === 0 ? 1 : -1;
        const bendMag = isBombFuse ? clamp(Math.hypot(dest.x - clampedFrom.x, dest.y - clampedFrom.y) * 0.14, 18, 36) : 24 + rng() * 22;
        this.tethers.push({
          style: profile.tether, from: clampedFrom, to: dest,
          primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, coreColor, inkColor,
          bend: bendSign * bendMag, seed: (payload.seed + Math.imul(i + 1, 0x45d9f3b)) >>> 0,
          ageMs: 0, ttlMs: tetherTtl, indexInBurst: i, isBombFuse, suppressRender,
        });
      }
      if (this.tethers.length > CAPS.tethers) this.tethers.splice(0, this.tethers.length - CAPS.tethers);
    }

    // 4. Chain Fever & High-Damage Twitch-Hype Escalation
    if (payload.step >= 2 || payload.bigTier >= 2 || dmg >= 1000) {
      const dmgLineBonus = dmg >= 10000 ? 10 : dmg >= 1000 ? 6 : 0;
      pushCapped(this.speedLines, {
        bounds: payload.boardRect,
        color: isRainbow ? '#F5B800' : dmg >= 10000 ? '#FFD60A' : profile.primaryColor,
        inkColor,
        count: Math.min(44, 22 + payload.step * 2 + payload.bigTier * 2 + dmgLineBonus),
        seed: (payload.seed ^ 0x517cc1b7) >>> 0,
        ageMs: 0,
        ttlMs: Math.min(540, Math.round(260 * Math.min(1.8, ttlMult))),
      }, CAPS.speedLines);
    }
    if (payload.step >= 4 || payload.bigTier >= 3 || dmg >= 10000) {
      pushCapped(this.prismPulses, {
        bounds: payload.boardRect, primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, inkColor,
        seed: (payload.seed ^ 0x27d4eb2d) >>> 0, ageMs: 0,
        ttlMs: Math.min(520, Math.round(280 * Math.min(1.8, ttlMult))),
      }, CAPS.prismPulses);
    }

    // 5. Weapon particles
    this.spawnParticles(effectiveRects, profile, isRainbow, intensity, payload.bigTier, distMult, ttlMult, countMult, maxBurstTtl, streakWeight, bounceAll, rng);

    // 5.5. Flying torn card shards on non-foe dominant slot bursts
    if (!payload.isFoeOrSour && payload.slotRects.length > 0 && payload.isDominantOnSlot !== false) {
      this.spawnCardShards(payload.slotRects, profile, payload.cardDestruction ?? profile.destruction, isRainbow, dmg, distMult, ttlMult, maxBurstTtl, streakWeight, bounceAll, (payload.seed ^ 0x3b8a2f71) >>> 0);
    }

    // 6. Act 3: Weapon-Specific Homing Particle Volley -> Enemy Contact Impact Burst
    if (payload.homingTargetPoint) {
      const homingOrigins: Rect[] = effectiveRects.length > 0
        ? effectiveRects
        : payload.sourcePoint
          ? [{ x: payload.sourcePoint.x - 24, y: payload.sourcePoint.y - 24, w: 48, h: 48 }]
          : [];
      const reqCount = typeof payload.homingCount === 'number' && Number.isFinite(payload.homingCount)
        ? Math.round(payload.homingCount)
        : clamp(7 + Math.min(2, payload.bigTier), 6, 9);
      if (homingOrigins.length > 0 && reqCount > 0) {
        this.spawnHomingVolley(homingOrigins, payload.homingTargetPoint, profile, isRainbow, payload.bigTier, clamp(reqCount, 1, 12), (payload.seed ^ 0x6c8e9cf5) >>> 0, rawDmg <= 0);
      }
    }
  }

  private spawnParticles(
    rects: readonly Rect[], profile: WeaponVfxProfile, isRainbow: boolean, intensity: number, bigTier: number,
    distMult: number, ttlMult: number, countMult: number, maxBurstTtl: number, streakWeight: number, bounceAll: boolean, rng: () => number,
  ): void {
    if (rects.length === 0) return;
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette = resolvePalette(profile, isRainbow);
    const slots = rects.slice(0, 9);
    const perSlotScale = slots.length <= 3 ? 1 : Math.max(0.35, 3 / slots.length);
    const countPerSlot = Math.max(2, Math.round(spec.count * 0.55 * perSlotScale * (1 + Math.min(0.45, bigTier * 0.1)) * Math.min(1.2, intensity) * countMult));
    const drag = lerp(clamp(spec.drag ?? 0.94, 0.78, 0.995), 0.986, clamp((distMult - 1) / 2.0, 0, 1));
    const gravity = spec.gravity * lerp(1, 0.72, clamp((ttlMult - 1) / 2.0, 0, 1));
    const sizeScale = 1 + Math.min(0.38, Math.max(0, distMult - 1) * 0.19);
    const baseTtl = clamp(spec.ttlMs, 140, MAX_EFFECT_TTL_MS - 40);
    const spinRange = spec.spinSpeed ?? 7.5;
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;

    for (const rect of slots) {
      const center = rectCenter(rect);
      const unit = rectUnit(rect);
      for (let i = 0; i < countPerSlot; i++) {
        const shape: ParticleShape = spec.secondary && i % 3 === 2 ? spec.secondary : spec.primary;
        const speed = lerp(spec.speedMin, spec.speedMax, rng()) * (0.85 + 0.3 * rng()) * distMult;
        const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * (unit / 78) * sizeScale, 3.5, 28);
        const ttlMs = clamp(Math.round(baseTtl * (0.76 + rng() * 0.32) * ttlMult), 120, maxBurstTtl);
        const color = palette[Math.floor(rng() * palette.length) % palette.length];
        const launch = this.computeLaunch(spec.pattern, center, rect, speed, slashRad, i, countPerSlot, rng);
        this.particles.push(makeParticle(
          shape, launch.x, launch.y, launch.vx, launch.vy, gravity, drag, size, ttlMs,
          color, profile.secondaryColor, coreColor, inkColor, spinRange, rng, 'burst',
          center.x, center.y, spec.pattern === 'swirl' ? 420 : 0,
          { streakWeight, ...(bounceAll ? { bouncesLeft: 2 } : {}) },
        ));
      }
    }
    this.enforceParticleCap();
  }

  private spawnCardShards(
    rects: readonly Rect[], profile: WeaponVfxProfile, destruction: CardDestructionStyle, isRainbow: boolean,
    damage: number, distMult: number, ttlMult: number, maxBurstTtl: number, streakWeight: number, bounceAll: boolean, seed: number,
  ): void {
    const rng = createSeededRng(seed);
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette: readonly string[] = isRainbow ? RAINBOW_PALETTE : [profile.primaryColor, profile.secondaryColor];
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;
    const [baseCount, shardVariant, sizeFactor, bounces] = CARD_SHARD_CFG[destruction] ?? [3, 4, 0.18, 0];
    const piecesPerSlot = clamp(clamp(Math.round(baseCount * 0.58), 2, 3) + (damage >= 10000 ? 2 : damage >= 1000 ? 1 : 0), 2, 5);
    const shardDrag = lerp(0.968, 0.992, clamp((distMult - 1) / 2.0, 0, 1));
    const shardSizeBoost = 1 + Math.min(0.24, Math.max(0, distMult - 1) * 0.12);
    const gravity = destruction === 'inferno-char' ? -170 : lerp(340, 210, clamp((ttlMult - 1) / 2.0, 0, 1));

    for (const rect of rects.slice(0, 6)) {
      const center = rectCenter(rect);
      const shardSize = clamp(rectUnit(rect) * sizeFactor * 0.65 * shardSizeBoost, 7, 18);
      for (let i = 0; i < piecesPerSlot; i++) {
        const speed = lerp(140, 240, rng()) * distMult;
        const ttlMs = clamp(Math.round(460 * (0.88 + rng() * 0.24) * ttlMult), 200, maxBurstTtl);
        let angle = (i / piecesPerSlot) * Math.PI * 2 + (rng() - 0.5) * 0.52;
        if (destruction === 'slice-diagonal' || destruction === 'mirror-fracture') {
          angle = slashRad + (i % 2 === 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng() - 0.5) * 0.32;
        } else if (destruction === 'prism-vaporise' || destruction === 'chrono-rewind') {
          angle = (i % 2 === 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.36;
        } else if (destruction === 'inferno-char') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        } else if (destruction === 'pinata-confetti' || destruction === 'coin-mint') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.65;
        } else if (destruction === 'shatter-blast' || destruction === 'frost-shatter') {
          angle = ((i % 4) + 0.5) * (Math.PI * 0.5) + (rng() - 0.5) * 0.38;
        }
        const ringR = lerp(36, 52, rng());
        const spin = (rng() >= 0.5 ? 1 : -1) * (5.5 + rng() * 9.5) * (0.9 + Math.min(0.6, (distMult - 1) * 0.25));
        this.particles.push(makeParticle(
          'card-shard', center.x + Math.cos(angle) * ringR, center.y + Math.sin(angle) * ringR,
          Math.cos(angle) * speed, Math.sin(angle) * speed, gravity, shardDrag,
          shardSize * (0.88 + rng() * 0.24), ttlMs, palette[i % palette.length], profile.secondaryColor,
          coreColor, inkColor, 0, rng, 'card-shard', center.x, center.y,
          destruction === 'vortex-abyss' ? 180 : 0,
          {
            rotation: destruction === 'slice-diagonal' ? slashRad : rng() * Math.PI * 2,
            spin,
            variant: shardVariant,
            streakWeight: Math.max(streakWeight, damage >= 100 ? 0.35 : 0),
            bouncesLeft: bounceAll ? Math.max(bounces, 3) : bounces,
          },
        ));
      }
    }
    this.enforceParticleCap();
  }

  private enforceParticleCap(): void {
    let excess = this.particles.length - MAX_LIVE_PARTICLES;
    if (excess <= 0) return;
    const evictIf = (pred: (k: LiveParticleKind | undefined) => boolean) => {
      for (let i = 0; i < this.particles.length && excess > 0; ) {
        if (pred(this.particles[i].kind)) { this.particles.splice(i, 1); excess -= 1; }
        else i += 1;
      }
    };
    evictIf(k => k !== 'card-shard' && k !== 'homing' && k !== 'impact');
    evictIf(k => k === 'card-shard');
    if (excess > 0) this.particles.splice(0, excess);
  }

  private spawnHomingVolley(
    rects: readonly Rect[], target: Point, profile: WeaponVfxProfile, isRainbow: boolean,
    bigTier: number, count: number, seed: number, suppressHudCross = false,
  ): void {
    const rng = createSeededRng(seed);
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette = resolvePalette(profile, isRainbow);
    const spinRange = spec.spinSpeed ?? 7.5;
    const impactCount = clamp(7 + Math.min(3, bigTier), 6, 10);
    const impactMaxRadius = clamp(21 + Math.min(2, bigTier) * 3, 18, ENEMY_IMPACT_MAX_RADIUS_PX);
    const impactTtlMs = clamp(215 + Math.min(2, bigTier) * 18, 180, ENEMY_IMPACT_MAX_TTL_MS);

    for (let i = 0; i < count; i++) {
      const rect = rects[i % rects.length];
      const center = rectCenter(rect);
      const origin: Point = { x: center.x + (rng() - 0.5) * rect.w * 0.28, y: center.y + (rng() - 0.5) * rect.h * 0.28 };
      const side = i % 2 === 0 ? 1 : -1;
      const scatterAngle = Math.atan2(target.y - origin.y, target.x - origin.x) + side * (0.85 + rng() * 1.45);
      const scatterDist = lerp(24, 52, rng()) * clamp(rectUnit(rect) / 78, 0.78, 1.2);
      const scatterApex: Point = { x: origin.x + Math.cos(scatterAngle) * scatterDist, y: origin.y + Math.sin(scatterAngle) * scatterDist };
      const dx = target.x - scatterApex.x;
      const dy = target.y - scatterApex.y;
      const dist = Math.hypot(dx, dy) || 1;
      const arcMag = clamp(dist * (0.14 + rng() * 0.14), 22, 86);
      const control: Point = {
        x: (scatterApex.x + target.x) * 0.5 + (-dy / dist) * side * arcMag + (scatterApex.x - origin.x) * 0.35,
        y: (scatterApex.y + target.y) * 0.5 + (dx / dist) * side * arcMag + (scatterApex.y - origin.y) * 0.35,
      };
      const frac = count > 1 ? i / (count - 1) : 0;
      const flightMs = i === 0
        ? HOMING_FLIGHT_MIN_MS + Math.round(rng() * 12)
        : clamp(Math.round(lerp(HOMING_FLIGHT_MIN_MS + 16, HOMING_FLIGHT_MAX_MS, frac) + (rng() - 0.5) * 14), HOMING_FLIGHT_MIN_MS, HOMING_FLIGHT_MAX_MS);
      const shape: ParticleShape = spec.secondary && i % 3 === 2 ? spec.secondary : spec.primary;
      const color = palette[Math.floor(rng() * palette.length) % palette.length];
      const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * 0.96, 5.5, 11.5);
      const homing: HomingFlightState = {
        origin, scatterApex, control, target: { x: target.x, y: target.y },
        scatterRatio: HOMING_SCATTER_RATIO, triggersImpactBurst: i === 0,
        ...(i === 0 ? {
          impactSpec: {
            target: { x: target.x, y: target.y }, primaryShape: spec.primary, secondaryShape: spec.secondary,
            palette, primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor,
            coreColor, inkColor, gravity: spec.gravity, spinSpeed: spinRange,
            count: impactCount, maxRadius: impactMaxRadius, ttlMs: impactTtlMs,
            seed: (seed ^ 0x94d049bb) >>> 0, ...(suppressHudCross ? { suppressRender: true } : {}),
          },
        } : {}),
      };
      const init = sampleHomingCurveInto(homing, 0, flightMs / 1000, SCRATCH_HOMING_STEP);
      this.particles.push(makeParticle(
        shape, init.x, init.y, init.vx, init.vy, 0, 1, size, flightMs,
        color, profile.secondaryColor, coreColor, inkColor, spinRange, rng, 'homing',
        origin.x, origin.y, 0, { homing, ...(suppressHudCross ? { suppressHudCross: true } : {}) },
      ));
    }
    this.enforceParticleCap();
  }

  private spawnEnemyImpactBurst(spec: EnemyImpactBurstSpec): void {
    const rng = createSeededRng(spec.seed);
    const ringTtlMs = clamp(spec.ttlMs, 140, ENEMY_IMPACT_MAX_TTL_MS);
    pushCapped(this.impactRings, {
      x: spec.target.x, y: spec.target.y, maxRadius: clamp(spec.maxRadius, 14, ENEMY_IMPACT_MAX_RADIUS_PX),
      primaryColor: spec.primaryColor, secondaryColor: spec.secondaryColor, coreColor: spec.coreColor, inkColor: spec.inkColor,
      seed: (spec.seed ^ 0x3c6ef372) >>> 0, ageMs: 0, ttlMs: ringTtlMs,
      ...(spec.suppressRender ? { suppressRender: true } : {}),
    }, CAPS.impactRings);

    const count = clamp(spec.count, 6, 10);
    const boundedGravity = clamp(spec.gravity * 0.25, -80, 140);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.36;
      const speed = lerp(65, 145, rng());
      const shape: ParticleShape = spec.secondaryShape && i % 3 === 2 ? spec.secondaryShape : spec.primaryShape;
      const color = spec.palette[Math.floor(rng() * spec.palette.length) % spec.palette.length];
      const size = clamp(lerp(3.8, 7.2, rng()), 3.5, 7.5);
      const ttlMs = clamp(Math.round(ringTtlMs * (0.76 + rng() * 0.24)), 140, ENEMY_IMPACT_MAX_TTL_MS);
      this.particles.push(makeParticle(
        shape, spec.target.x + Math.cos(angle) * 3, spec.target.y + Math.sin(angle) * 3,
        Math.cos(angle) * speed, Math.sin(angle) * speed, boundedGravity, 0.87, size, ttlMs,
        color, spec.secondaryColor, spec.coreColor, spec.inkColor, spec.spinSpeed, rng, 'impact',
        spec.target.x, spec.target.y, 0, spec.suppressRender ? { suppressHudCross: true } : undefined,
      ));
    }
    this.enforceParticleCap();
  }

  private computeLaunch(
    pattern: ParticleBurstPattern, center: Point, rect: Rect, speed: number,
    slashRad: number, index: number, total: number, rng: () => number,
  ): { x: number; y: number; vx: number; vy: number } {
    const jx = (rng() - 0.5) * rect.w * 0.42;
    const jy = (rng() - 0.5) * rect.h * 0.42;
    switch (pattern) {
      case 'fountain': {
        const a = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        const rr = lerp(28, 42, rng());
        return { x: center.x + Math.cos(a) * rr, y: center.y + Math.sin(a) * rr * 0.72, vx: Math.cos(a) * speed * 0.85, vy: Math.sin(a) * speed * 1.15 };
      }
      case 'slash': {
        const a = slashRad + (index % 2 === 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.34;
        const along = (rng() - 0.5) * Math.hypot(rect.w, rect.h) * 0.55;
        return { x: center.x + Math.cos(slashRad) * along, y: center.y + Math.sin(slashRad) * along, vx: Math.cos(a) * speed * 1.2, vy: Math.sin(a) * speed * 1.2 };
      }
      case 'swirl': {
        const a = (index / Math.max(1, total)) * Math.PI * 2 + rng() * 0.4;
        const r = Math.min(rect.w, rect.h) * (0.28 + rng() * 0.25);
        const tan = a + Math.PI * 0.52;
        return { x: center.x + Math.cos(a) * r, y: center.y + Math.sin(a) * r, vx: Math.cos(tan) * speed * 0.9, vy: Math.sin(tan) * speed * 0.9 };
      }
      case 'rain':
        return { x: rect.x + rng() * rect.w, y: rect.y - rect.h * 0.25 + rng() * rect.h * 0.4, vx: (rng() - 0.5) * speed * 0.35, vy: Math.abs(speed) * (0.55 + rng() * 0.65) };
      case 'ring': {
        const a = (index / Math.max(1, total)) * Math.PI * 2 + (rng() - 0.5) * 0.12;
        const rs = speed * (0.9 + rng() * 0.2);
        return { x: center.x + Math.cos(a) * 6, y: center.y + Math.sin(a) * 6, vx: Math.cos(a) * rs, vy: Math.sin(a) * rs };
      }
      default: {
        const a = (index / Math.max(1, total)) * Math.PI * 2 + (rng() - 0.5) * 0.55;
        const rr = lerp(28, 42, rng());
        return { x: center.x + Math.cos(a) * rr + jx * 0.18, y: center.y + Math.sin(a) * rr + jy * 0.18, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed };
      }
    }
  }

  public render(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    this.viewportW = width;
    this.viewportH = height;
    ctx.clearRect(0, 0, width, height);
    if (!this.hasLiveVisuals()) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    const baseTx = typeof ctx.getTransform === 'function' && typeof ctx.setTransform === 'function' ? ctx.getTransform() : null;
    const clipY = this.boardTopY !== null ? Math.max(0, this.boardTopY - 8) : 0;
    const canClip = clipY > 0 && typeof ctx.clip === 'function' && typeof ctx.rect === 'function';

    if (canClip) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipY, width, Math.max(0, height - clipY));
      ctx.clip();
    }

    for (let i = 0; i < this.speedLines.length; i++) this.drawSpeedLines(ctx, this.speedLines[i], width, height);
    for (let i = 0; i < this.prismPulses.length; i++) this.drawPrismPulse(ctx, this.prismPulses[i], width, height);
    for (let i = 0; i < this.triads.length; i++) this.drawTriadWeb(ctx, this.triads[i]);
    for (let i = 0; i < this.signatures.length; i++) this.drawSignature(ctx, this.signatures[i], width, height);

    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind === 'homing' || p.kind === 'impact') continue;
      if (clipY > 0 && p.y + p.size * 1.6 < clipY) continue;
      if (p.streakWeight && p.streakWeight > 0) this.drawVelocityStreak(ctx, p);
      this.drawParticle(ctx, p, baseTx);
    }

    if (canClip) ctx.restore();

    for (let i = 0; i < this.tethers.length; i++) this.drawTether(ctx, this.tethers[i]);
    for (let i = 0; i < this.impactRings.length; i++) {
      const ring = this.impactRings[i];
      if (!ring.suppressRender && ring.ageMs < ring.ttlMs) registerInkStroke(ctx, ring.inkColor);
    }

    const hudBandTop = clipY > 0 ? Math.max(0, clipY - 172) : 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind !== 'homing' && p.kind !== 'impact') continue;
      if (p.suppressHudCross && (p.kind === 'impact' || (clipY > 0 && p.y < clipY + 8))) continue;
      if (p.kind === 'impact') { registerInkStroke(ctx, p.inkColor); continue; }
      if (clipY > 0 && p.y < clipY && p.y > hudBandTop) continue;
      if (p.homing) this.drawHomingTrail(ctx, p, clipY, hudBandTop);
      if (clipY > 0 && p.y < clipY) continue;
      this.drawParticle(ctx, p, baseTx);
    }

    if (this.allyParticles.length > 0 || this.allyImpacts.length > 0 || this.allySparks.length > 0) {
      let maxStageY = height;
      for (const a of this.allyParticles) maxStageY = Math.min(maxStageY, a.stageBottomY);
      for (const a of this.allyImpacts) maxStageY = Math.min(maxStageY, a.stageBottomY);
      for (const a of this.allySparks) maxStageY = Math.min(maxStageY, a.stageBottomY);
      const canClipStage = maxStageY > 0 && maxStageY < height && typeof ctx.clip === 'function' && typeof ctx.rect === 'function';
      if (canClipStage) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, maxStageY);
        ctx.clip();
      }
      for (const p of this.allyParticles) {
        if (p.ageMs < p.delayMs) continue;
        this.drawAllyVolleyTrail(ctx, p);
        this.drawParticle(ctx, p, baseTx);
      }
      for (const f of this.allyImpacts) this.drawAllyImpactFlash(ctx, f);
      for (const s of this.allySparks) this.drawParticle(ctx, s, baseTx);
      if (canClipStage) ctx.restore();
    }

    ctx.restore();
  }

  // ─── Layer 1–2: Speed-Lines, Prism Pulse, Triad Web ───────────────────────

  private drawSpeedLines(ctx: CanvasRenderingContext2D, fx: LiveSpeedLines, width: number, height: number): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const alpha = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
    if (alpha <= 0.01) return;
    const b = fx.bounds ?? { x: 0, y: 0, w: width, h: height };
    const cx = b.x + b.w * 0.5;
    const cy = b.y + b.h * 0.5;
    const rx = b.w * 0.5;
    const ry = b.h * 0.5;
    const rng = createSeededRng(fx.seed);

    ctx.save();
    ctx.globalAlpha = clamp(alpha * 0.42, 0, 1);
    for (let i = 0; i < fx.count; i++) {
      const a = (i / fx.count) * Math.PI * 2 + (rng() - 0.5) * 0.09;
      const inF = 0.84 + rng() * 0.11;
      const outF = 1.06 + rng() * 0.1;
      const hs = 0.014 + rng() * 0.015;
      const tx = cx + Math.cos(a) * rx * inF;
      const ty = cy + Math.sin(a) * ry * inF;
      const bx1 = cx + Math.cos(a - hs) * rx * outF;
      const by1 = cy + Math.sin(a - hs) * ry * outF;
      const bx2 = cx + Math.cos(a + hs) * rx * outF;
      const by2 = cy + Math.sin(a + hs) * ry * outF;
      const fill = i % 3 === 0 ? '#EE6C29' : i % 3 === 1 ? '#F7C942' : DEFAULT_CORE;
      shadowFillFn(ctx, (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(tx + ox, ty + oy);
        ctx.lineTo(bx1 + ox, by1 + oy);
        ctx.lineTo(bx2 + ox, by2 + oy);
        ctx.closePath();
      }, fill, 1.8, 2.4, PAPER_TIER_SHADOW);
    }
    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  private drawPrismPulse(ctx: CanvasRenderingContext2D, fx: LivePrismPulse, width: number, height: number): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const pop = easeOutExpo(Math.min(1, t / 0.25));
    const alpha = t < 0.2 ? 1 : 1 - (t - 0.2) / 0.8;
    if (alpha <= 0.01) return;
    const b = fx.bounds ?? { x: 8, y: 8, w: Math.max(16, width - 16), h: Math.max(16, height - 16) };
    const exp = (1 - pop) * -8 + t * 10;
    const x = b.x - exp;
    const y = b.y - exp;
    const w = b.w + exp * 2;
    const h = b.h + exp * 2;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    for (const [dx, dy, color, lw] of [[-3, -2, '#2BA8D9', 3.5], [3, 2, '#D94826', 3.5], [0, 0, '#FAD54A', 2.6]] as const) {
      ctx.strokeStyle = PAPER_SHADOW_FILL;
      ctx.lineWidth = lw + 1.8;
      ctx.strokeRect(x + dx + 1.4, y + dy + 2, w, h);
      ctx.strokeStyle = color;
      ctx.lineWidth = lw;
      ctx.strokeRect(x + dx, y + dy, w, h);
    }
    const flareR = 14 + pop * 16;
    for (const [cx, cy, a] of [[x, y, Math.PI * 0.25], [x + w, y, Math.PI * 0.75], [x + w, y + h, -Math.PI * 0.75], [x, y + h, -Math.PI * 0.25]] as const) {
      fillShadowedStar(ctx, cx, cy, 4, flareR, flareR * 0.28, a + t * 1.4, DEFAULT_CORE, 1.5, 2.2);
    }
    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  private drawTriadWeb(ctx: CanvasRenderingContext2D, web: LiveTriadWeb): void {
    const t = clamp(web.ageMs / web.ttlMs, 0, 1);
    const snap = easeOutExpo(Math.min(1, t / 0.22));
    const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    if (fade <= 0.01 || web.points.length < 2) return;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    const pts = web.points;
    const edgeCount = pts.length >= 3 ? pts.length : pts.length - 1;
    const wf = 0.65 + 0.35 * fade;
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const col = web.isRainbow ? RAINBOW_PALETTE[i % RAINBOW_PALETTE.length] : i % 2 === 0 ? web.primaryColor : web.secondaryColor;
      strokeShadowedSeg(ctx, a.x, a.y, lerp(a.x, b.x, snap), lerp(a.y, b.y, snap), col, 4.4 * wf, 6.2 * wf, 1.5, 2.2, web.coreColor, 1.6);
    }
    for (const p of pts) {
      const r = 6 + snap * 5;
      fillDisc(ctx, p.x + 1.4, p.y + 2, r, PAPER_SHADOW_FILL);
      fillDisc(ctx, p.x, p.y, r, web.coreColor);
      fillDisc(ctx, p.x, p.y, r * 0.56, web.primaryColor);
    }
    const burstR = (14 + easeOutBack(Math.min(1, t / 0.35)) * 16) * (0.7 + 0.3 * fade);
    drawLayeredPaperStarburst(ctx, web.centroid.x, web.centroid.y, burstR, 8, t * 2.1,
      web.isRainbow ? '#D13B32' : web.primaryColor, web.isRainbow ? '#EE6C29' : web.secondaryColor, '#FBD444', web.inkColor);
    ctx.restore();
  }

  // ─── Layer 3: Belt-to-Board Tethers (6 Styles) ────────────────────────────

  private drawTether(ctx: CanvasRenderingContext2D, tether: LiveTether): void {
    if (tether.indexInBurst > 0 || tether.suppressRender) return;
    const t = clamp(tether.ageMs / tether.ttlMs, 0, 1);
    const headT = easeOutExpo(Math.min(1, t / 0.42));
    const fadeStart = tether.isBombFuse ? 0.78 : 0.55;
    const fade = t < fadeStart ? 1 : 1 - (t - fadeStart) / (1 - fadeStart);
    if (fade <= 0.01) return;

    const { from, to } = tether;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const mid: Point = { x: (from.x + to.x) * 0.5 + nx * tether.bend, y: (from.y + to.y) * 0.5 + ny * tether.bend };
    const sampleCurve = (ctrl: Point, steps: number): Point[] => {
      const pts: Point[] = [];
      for (let i = 0; i <= steps; i++) pts.push(quadPoint(from, ctrl, to, (i / steps) * headT));
      return pts;
    };

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    if (tether.isBombFuse) {
      const fuseMid: Point = { x: Math.max(12, Math.min(from.x, to.x) - 24), y: from.y + dy * 0.56 };
      drawBraidedPaperFuse(ctx, sampleCurve(fuseMid, 14), fade, tether.primaryColor, tether.inkColor);
      ctx.restore();
      return;
    }

    const lineW = Math.max(1.8, 3.0 * fade);
    switch (tether.style) {
      case 'beam': {
        const ctrl: Point = { x: (from.x + to.x) * 0.5 + nx * tether.bend * 0.35, y: (from.y + to.y) * 0.5 + ny * tether.bend * 0.35 };
        strokeLayers(ctx, sampleCurve(ctrl, 8), [[tether.primaryColor, lineW]]);
        break;
      }
      case 'arc':
        strokeLayers(ctx, sampleCurve(mid, 10), [[tether.primaryColor, lineW]]);
        break;
      case 'lightning': {
        const curTo: Point = { x: lerp(from.x, to.x, headT), y: lerp(from.y, to.y, headT) };
        const pts = buildJaggedPointsInto(from, curTo, 7, Math.min(22, dist * 0.12), tether.seed, Math.floor(tether.ageMs / 42), SCRATCH_JAGGED_A);
        strokeLayers(ctx, pts, [[tether.primaryColor, 4.2], [tether.coreColor, 1.8]], 6);
        break;
      }
      case 'chain': {
        const links = clamp(Math.floor(dist / 22), 4, 12);
        const active = Math.max(1, Math.round(links * headT));
        const sagMid: Point = { x: mid.x, y: mid.y + 8 * (1 - headT) };
        for (let i = 0; i < active; i++) {
          const u = (i + 0.5) / links;
          const p = quadPoint(from, sagMid, to, u);
          const pNext = quadPoint(from, mid, to, Math.min(1, u + 0.04));
          const ry = i % 2 === 0 ? 4.2 : 2.6;
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(Math.atan2(pNext.y - p.y, pNext.x - p.x));
          ctx.beginPath(); ctx.ellipse(1.2, 1.8, 7.5, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.6; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(0, 0, 7.5, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = i % 2 === 0 ? tether.primaryColor : tether.secondaryColor; ctx.lineWidth = 2.6; ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'ribbon': {
        const pts: Point[] = [];
        for (let i = 0; i <= 14; i++) {
          const u = (i / 14) * headT;
          const wave = Math.sin(u * Math.PI * 4 - t * 14) * 9 * Math.sin(u * Math.PI);
          pts.push({ x: lerp(from.x, to.x, u) + nx * wave, y: lerp(from.y, to.y, u) + ny * wave });
        }
        strokeLayers(ctx, pts, [[tether.primaryColor, lineW]]);
        break;
      }
      case 'pulse': {
        strokeShadowedSeg(ctx, from.x, from.y, lerp(from.x, to.x, headT), lerp(from.y, to.y, headT), tether.secondaryColor, 2.4, 3.4, 1.2, 1.8);
        for (let k = 0; k < 3; k++) {
          const u = clamp(t * 1.45 - k * 0.22, 0, 1);
          if (u <= 0 || u >= 1) continue;
          const px = lerp(from.x, to.x, u);
          const py = lerp(from.y, to.y, u);
          const r = 4.5 + (1 - u) * 3.5;
          fillDisc(ctx, px + 1.2, py + 1.8, r, PAPER_SHADOW_FILL);
          fillDisc(ctx, px, py, r, k === 0 ? tether.coreColor : tether.primaryColor);
        }
        break;
      }
    }
    registerInkStroke(ctx, tether.inkColor);
    ctx.restore();
  }

  // ─── Layer 4: 18 Vampire Survivors Board Signatures ───────────────────────

  private drawSignature(ctx: CanvasRenderingContext2D, sig: LiveSignature, width: number, height: number): void {
    const t = clamp(sig.ageMs / sig.ttlMs, 0, 1);
    if (t >= 1 || sig.slotRects.length === 0) return;
    const fade = t < 0.74 ? 1 : 1 - (t - 0.74) / 0.26;
    const pop = easeOutExpo(Math.min(1, t / 0.26));
    const tailShrink = t > 0.65 ? 1 - (t - 0.65) * 0.35 : 1;
    const clipTopY = this.boardTopY !== null ? Math.max(0, this.boardTopY - 6) : 0;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);

    switch (sig.kind) {
      case 'blast-crater':
      case 'garlic-nova': {
        const isBlast = sig.kind === 'blast-crater';
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          if (isBlast && t < 0.14) fillShadowedStar(ctx, c.x, c.y, 10, u * 0.72, u * 0.42, i * 0.25, '#FFF8D6', 2, 2.6);
          const rawR = u * (isBlast ? 0.5 + pop * 0.62 : 0.44 + pop * 0.42) * tailShrink;
          const cl = clampBurstToViewport(c.x, c.y, rawR, width, u * (isBlast ? 0.44 : 0.4), clipTopY);
          drawLayeredPaperStarburst(ctx, cl.x, cl.y, cl.r, 11, isBlast ? i * 0.3 + t * 0.4 : t * 0.45 + i * 0.4, '#D97706', '#F59E0B', '#FCE172', sig.inkColor);

          const puffN = isBlast ? 4 : 3;
          const puffOrbit = cl.r * (isBlast ? 0.78 + t * 0.15 : 0.72 + t * 0.2);
          const puffR = u * ((isBlast ? 0.16 : 0.15) + t * 0.06);
          for (let k = 0; k < puffN; k++) {
            const ang = (k / puffN) * Math.PI * 2 + (isBlast ? 0.42 + i * 0.6 : 0.55 + i * 0.7);
            const rawPx = cl.x + Math.cos(ang) * puffOrbit;
            const px = width > 0 ? clamp(rawPx, 16, Math.max(16, width - 16)) : rawPx;
            drawPaperPuff(ctx, px, cl.y + Math.sin(ang) * puffOrbit, puffR, BLAST_PUFF_LOBES, 2.2, 3.0, true, 4, false);
          }

          if (!isBlast) {
            const scrapDist = cl.r * (0.82 + easeOutCubic(t) * 0.42);
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2 + 0.2 + i * 0.3;
              const sx = c.x + Math.cos(ang) * scrapDist;
              const sy = c.y + Math.sin(ang) * scrapDist;
              const sr = 4.6 + (k % 2) * 2.1;
              const rot = ang + t * 2.2;
              const x1 = sx + Math.cos(rot) * sr; const y1 = sy + Math.sin(rot) * sr;
              const x2 = sx + Math.cos(rot + 2.2) * sr; const y2 = sy + Math.sin(rot + 2.2) * sr;
              const x3 = sx + Math.cos(rot - 2.1) * sr; const y3 = sy + Math.sin(rot - 2.1) * sr;
              shadowFillFn(ctx, (ox, oy) => {
                ctx.beginPath(); ctx.moveTo(x1 + ox, y1 + oy); ctx.lineTo(x2 + ox, y2 + oy); ctx.lineTo(x3 + ox, y3 + oy); ctx.closePath();
              }, k % 3 === 0 ? DEFAULT_CORE : k % 3 === 1 ? '#FCE172' : '#148A52', 1.3, 1.9);
            }
          }
        }
        break;
      }

      case 'prism-beam': {
        const rects = sig.slotRects;
        const first = rectCenter(rects[0]);
        const last = rectCenter(rects[rects.length - 1]);
        const board = sig.boardRect ?? { x: 0, y: 0, w: width, h: height };
        let start: Point = { x: board.x, y: first.y };
        let end: Point = { x: board.x + board.w, y: first.y };
        if (rects.length >= 2 && Math.hypot(last.x - first.x, last.y - first.y) > 12) {
          const dx = last.x - first.x; const dy = last.y - first.y;
          const len = Math.hypot(dx, dy) || 1;
          const pad = Math.max(board.w, board.h) * 0.35;
          start = { x: first.x - (dx / len) * pad, y: first.y - (dy / len) * pad };
          end = { x: last.x + (dx / len) * pad, y: last.y + (dy / len) * pad };
        }
        const bdx = end.x - start.x; const bdy = end.y - start.y;
        const blen = Math.hypot(bdx, bdy) || 1;
        const bnx = -bdy / blen; const bny = bdx / blen;
        const beamW = 18 * sig.intensity * (t < 0.2 ? 0.6 + (t / 0.2) * 0.7 : 1.3 - t * 0.9);
        strokeShadowedSeg(ctx, start.x, start.y, end.x, end.y, DEFAULT_CORE, beamW + 4.5, beamW + 7, 1.8, 2.6);
        for (const [off, col] of [[-4.5, '#2BA8D9'], [4.5, '#D94826'], [0, '#FAD54A']] as const) {
          ctx.beginPath(); ctx.moveTo(start.x + bnx * off, start.y + bny * off); ctx.lineTo(end.x + bnx * off, end.y + bny * off);
          ctx.strokeStyle = col; ctx.lineWidth = Math.max(2, beamW * 0.52); ctx.stroke();
        }
        ctx.beginPath(); ctx.moveTo(start.x, start.y); ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = sig.coreColor; ctx.lineWidth = Math.max(2, beamW * 0.34); ctx.stroke();
        for (const r of rects) {
          const c = rectCenter(r);
          const spike = rectUnit(r) * (0.42 + pop * 0.35);
          fillShadowedStar(ctx, c.x, c.y, 4, spike, spike * 0.2, Math.PI * 0.25, sig.coreColor, 1.6, 2.2);
        }
        break;
      }

      case 'sky-lightning': {
        const topY = sig.boardRect ? Math.max(0, sig.boardRect.y - 36) : 0;
        const bucket = Math.floor(sig.ageMs / 46);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r);
          const skyPt: Point = { x: c.x + (i % 2 === 0 ? -10 : 10), y: Math.min(topY, c.y - 140) };
          const bolt = buildJaggedPointsInto(skyPt, c, 8, 20, sig.seed + i * 97, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, bolt, [[DEFAULT_CORE, 7.2 * fade], [sig.primaryColor, 4.8 * fade], [sig.coreColor, 2.1 * fade]], 8.5 * fade, 1.8, 2.5);
          if (bolt.length > 4) {
            SCRATCH_BRANCH_START.x = bolt[3].x;
            SCRATCH_BRANCH_START.y = bolt[3].y;
            for (const [fx, fy] of [[-u * 0.45, u * 0.5], [u * 0.48, u * 0.42]] as const) {
              const seg = buildJaggedPointsInto(SCRATCH_BRANCH_START, { x: SCRATCH_BRANCH_START.x + fx, y: SCRATCH_BRANCH_START.y + fy }, 3, 9, sig.seed + i * 31, bucket, SCRATCH_JAGGED_B);
              strokeLayers(ctx, seg, [[sig.secondaryColor, 2.6 * fade]], 4.2 * fade, 1.4, 2);
            }
          }
          drawLayeredPaperStarburst(ctx, c.x, c.y, u * (0.34 + pop * 0.38), 9, t * 1.4 + i, sig.primaryColor, sig.secondaryColor, '#FAD54A', sig.inkColor);
        }
        break;
      }

      case 'ricochet-bolt': {
        const centers = sig.slotRects.map(rectCenter);
        const verts: Point[] = [...centers];
        if (verts.length === 1 && sig.boardRect) {
          verts.unshift({ x: sig.boardRect.x + 12, y: verts[0].y - 36 });
          verts.push({ x: sig.boardRect.x + sig.boardRect.w - 12, y: verts[0].y + 34 });
        }
        const bucket = Math.floor(sig.ageMs / 50);
        for (let i = 0; i < verts.length - 1; i++) {
          const seg = buildJaggedPointsInto(verts[i], verts[i + 1], 5, 9, sig.seed + i * 53, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, seg, [[DEFAULT_CORE, 5.2 * fade], [sig.primaryColor || '#EE6C29', 3.4 * fade], ['#FAD54A', 1.6 * fade]], 6.2 * fade, 1.6, 2.2);
        }
        for (let i = 0; i < centers.length; i++) {
          const r = rectUnit(sig.slotRects[i]) * (0.38 + pop * 0.46) * tailShrink;
          drawLayeredPaperStarburst(ctx, centers[i].x, centers[i].y, r, 10, t * 0.9 + i * 0.5, '#D94826', sig.primaryColor || '#F29D2E', '#FAD54A', sig.inkColor);
        }
        break;
      }

      case 'inferno-wave': {
        const flameLayers: readonly (readonly [number, string, number])[] = [
          [1.08, DEFAULT_CORE, 1], [0.96, '#D94826', 1], [0.72, sig.primaryColor || '#F29D2E', -1.1], [0.46, '#FAD54A', 0.7],
        ];
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          for (let li = 0; li < flameLayers.length; li++) {
            const [sc, col, sway] = flameLayers[li];
            for (let f = -1; f <= 1; f++) {
              const bx = c.x + f * u * 0.25;
              const by = c.y + r.h * 0.24 - t * 12;
              const h = u * (0.58 + (1 - Math.abs(f)) * 0.28) * sc * (0.65 + 0.35 * pop);
              const w = u * 0.22 * sc;
              const tipX = bx + Math.sin(t * 14 + f * 2 + i) * 8 * sway;
              const tipY = by - h;
              const traceFlame = (ox: number, oy: number) => {
                ctx.beginPath();
                ctx.moveTo(bx - w + ox, by + oy);
                ctx.quadraticCurveTo(bx - w * 0.9 + ox, by - h * 0.55 + oy, tipX + ox, tipY + oy);
                ctx.quadraticCurveTo(bx + w * 0.9 + ox, by - h * 0.55 + oy, bx + w + ox, by + oy);
                ctx.closePath();
              };
              if (li === 0) shadowFillFn(ctx, traceFlame, col, 1.8, 2.4);
              else { traceFlame(0, 0); ctx.fillStyle = col; ctx.fill(); }
            }
          }
        }
        break;
      }

      case 'katana-slash': {
        const swipe = easeOutExpo(Math.min(1, t / 0.28));
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const span = Math.hypot(r.w, r.h) * (0.78 + pop * 0.34) * sig.intensity;
          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(sig.slashAngleRad + (i % 2 === 1 ? 0.14 : 0));
          const x0 = -span * 0.62;
          const x1 = lerp(x0, span * 0.62, swipe);
          const belly = (14 + sig.intensity * 6) * (1 - t * 0.65);
          const xm = (x0 + x1) * 0.5;
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath(); ctx.moveTo(x0 + ox, oy);
            ctx.quadraticCurveTo(xm + ox, -belly + oy, x1 + ox, oy);
            ctx.quadraticCurveTo(xm + ox, -belly * 0.25 + oy, x0 + ox, oy);
            ctx.closePath();
          }, sig.primaryColor, 1.8, 2.4);
          ctx.beginPath(); ctx.moveTo(x0, 0); ctx.lineTo(x1, 0);
          ctx.strokeStyle = sig.coreColor; ctx.lineWidth = Math.max(1.5, 4.2 * (1 - t * 0.6)); ctx.stroke();
          fillShadowedStar(ctx, lerp(x0 * 0.4, x1 * 0.72, t), 0, 4, 14 * (1 - t * 0.5), 14 * (1 - t * 0.5) * 0.22, 0, sig.coreColor, 1.2, 1.8);
          ctx.restore();
        }
        break;
      }

      case 'orbit-cross': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const armR = rectUnit(r) * sig.intensity * (0.36 + pop * 0.24);
          const spin = t * Math.PI * 4.5 + i * 0.9;
          ctx.save();
          ctx.translate(c.x, c.y);
          for (let a = 0; a < 2; a++) {
            const ba = spin + a * Math.PI;
            ctx.beginPath(); ctx.arc(1.5, 2.2, armR * 0.88, ba - 1.15, ba); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 5.2 * fade; ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, armR * 0.88, ba - 1.15, ba); ctx.strokeStyle = sig.secondaryColor; ctx.lineWidth = 3.8 * fade; ctx.stroke();
          }
          ctx.rotate(spin);
          const w = armR * 0.26;
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath();
            ctx.moveTo(-w + ox, -armR + oy); ctx.lineTo(w + ox, -armR + oy); ctx.lineTo(w + ox, -w + oy);
            ctx.lineTo(armR + ox, -w + oy); ctx.lineTo(armR + ox, w + oy); ctx.lineTo(w + ox, w + oy);
            ctx.lineTo(w + ox, armR + oy); ctx.lineTo(-w + ox, armR + oy); ctx.lineTo(-w + ox, w + oy);
            ctx.lineTo(-armR + ox, w + oy); ctx.lineTo(-armR + ox, -w + oy); ctx.lineTo(-w + ox, -w + oy);
            ctx.closePath();
          }, sig.primaryColor, 1.8, 2.4);
          fillDisc(ctx, 0, 0, w * 0.72, sig.coreColor);
          ctx.restore();
        }
        break;
      }

      case 'chain-harpoon': {
        const rects = sig.slotRects;
        const pairs: [Point, Point][] = rects.length >= 2
          ? rects.slice(0, -1).map((r, i) => [rectCenter(r), rectCenter(rects[i + 1])])
          : [
              [{ x: rects[0].x - 10, y: rects[0].y - 10 }, { x: rects[0].x + rects[0].w + 10, y: rects[0].y + rects[0].h + 10 }],
              [{ x: rects[0].x + rects[0].w + 10, y: rects[0].y - 10 }, { x: rects[0].x - 10, y: rects[0].y + rects[0].h + 10 }],
            ];
        const snap = Math.min(1, easeOutBack(Math.min(1, t / 0.35)));
        for (const [a, b] of pairs) {
          const dx = b.x - a.x; const dy = b.y - a.y;
          const ang = Math.atan2(dy, dx);
          const links = clamp(Math.floor((Math.hypot(dx, dy) || 1) / 16), 4, 14);
          for (let k = 0; k < links; k++) {
            const u = ((k + 0.5) / links) * snap;
            const ry = k % 2 === 0 ? 4 : 2.3;
            ctx.save();
            ctx.translate(a.x + dx * u, a.y + dy * u);
            ctx.rotate(ang);
            ctx.beginPath(); ctx.ellipse(1.2, 1.8, 7, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.4; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(0, 0, 7, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = k % 2 === 0 ? sig.primaryColor : sig.secondaryColor; ctx.lineWidth = 2.4; ctx.stroke();
            ctx.restore();
          }
          for (const anc of [a, b]) fillShadowedStar(ctx, anc.x, anc.y, 6, 12 * fade, 4 * fade, t * 5, sig.coreColor, 1.2, 1.8);
        }
        break;
      }

      case 'magnet-field': {
        const pull = 1 - easeOutCubic(Math.min(1, t / 0.65)) * 0.45;
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const rx = u * 0.62 * pull;
          const ry = u * 0.44 * pull;
          for (const side of [-1, 1] as const) {
            const sa = side < 0 ? Math.PI * 0.4 : -Math.PI * 0.6;
            const ea = side < 0 ? Math.PI * 1.6 : Math.PI * 0.6;
            for (const sc of [0.72, 1.06]) {
              ctx.beginPath(); ctx.ellipse(c.x + side * rx * 0.38 + 1.4, c.y + 2, rx * 0.55 * sc, ry * sc, 0, sa, ea);
              ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.6 * fade; ctx.stroke();
              ctx.beginPath(); ctx.ellipse(c.x + side * rx * 0.38, c.y, rx * 0.55 * sc, ry * sc, 0, sa, ea);
              ctx.strokeStyle = side < 0 ? '#D94826' : '#2B79B8'; ctx.lineWidth = 3.2 * fade; ctx.stroke();
            }
          }
          const snapR = u * 0.24 * (1 - t * 0.4);
          fillShadowedStar(ctx, c.x, c.y, 4, snapR, snapR * 0.24, t * 4, sig.coreColor, 1.2, 1.8);
        }
        break;
      }

      case 'frost-nova': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const spokeLen = rectUnit(r) * sig.intensity * (0.3 + pop * 0.52);
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + t * 0.2;
            const ex = c.x + Math.cos(ang) * spokeLen;
            const ey = c.y + Math.sin(ang) * spokeLen;
            strokeShadowedSeg(ctx, c.x, c.y, ex, ey, sig.primaryColor, 3.0 * fade, 4.4 * fade, 1.4, 2, sig.coreColor, 1.4 * fade);
            const mx = c.x + Math.cos(ang) * spokeLen * 0.62;
            const my = c.y + Math.sin(ang) * spokeLen * 0.62;
            const barb = spokeLen * 0.24;
            for (const d of [-0.65, 0.65]) {
              strokeShadowedSeg(ctx, mx, my, mx + Math.cos(ang + d) * barb, my + Math.sin(ang + d) * barb, sig.coreColor, 1.8 * fade, 2.8 * fade, 1.2, 1.6);
            }
          }
          drawLayeredPaperStarburst(ctx, c.x, c.y, spokeLen * 0.56, 6, Math.PI / 6 - t * 0.35, sig.primaryColor, sig.secondaryColor, DEFAULT_CORE, sig.inkColor);
        }
        break;
      }

      case 'gold-fountain': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const cl = clampBurstToViewport(c.x, c.y, u * (0.32 + pop * 0.44), width, u * 0.38, clipTopY);
          drawLayeredPaperStarburst(ctx, cl.x, cl.y, cl.r, 12, t * 1.1, '#C98A1A', '#EBBA34', '#FFE670', sig.inkColor);
          const ch = u * (0.55 + pop * 0.4);
          const cw = u * (0.34 + pop * 0.24);
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath();
            ctx.moveTo(c.x + ox, c.y - ch + oy); ctx.lineTo(c.x + 5 + ox, c.y - 5 + oy);
            ctx.lineTo(c.x + cw + ox, c.y + oy); ctx.lineTo(c.x + 5 + ox, c.y + 5 + oy);
            ctx.lineTo(c.x + ox, c.y + ch + oy); ctx.lineTo(c.x - 5 + ox, c.y + 5 + oy);
            ctx.lineTo(c.x - cw + ox, c.y + oy); ctx.lineTo(c.x - 5 + ox, c.y - 5 + oy);
            ctx.closePath();
          }, sig.coreColor, 1.5, 2, PAPER_TIER_SHADOW);
          for (const side of [-1, 1] as const) {
            const traceArc = (ox: number, oy: number) => {
              ctx.beginPath(); ctx.moveTo(c.x + ox, c.y + oy);
              ctx.quadraticCurveTo(c.x + side * u * 0.36 + ox, c.y - u * 0.72 + oy, c.x + side * u * 0.65 * pop + ox, c.y - u * 0.22 + oy);
            };
            traceArc(1.5, 2); ctx.strokeStyle = PAPER_TIER_SHADOW; ctx.lineWidth = 3.8 * fade; ctx.stroke();
            traceArc(0, 0); ctx.strokeStyle = sig.secondaryColor; ctx.lineWidth = 2.6 * fade; ctx.stroke();
          }
        }
        break;
      }

      case 'clock-warp': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const dialR = rectUnit(r) * (0.36 + pop * 0.28) * sig.intensity;
          ctx.beginPath(); ctx.arc(c.x + 1.5, c.y + 2.2, dialR, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.8 * fade; ctx.stroke();
          ctx.beginPath(); ctx.arc(c.x, c.y, dialR, 0, Math.PI * 2); ctx.strokeStyle = sig.primaryColor; ctx.lineWidth = 3.2 * fade; ctx.stroke();
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            const inner = k % 3 === 0 ? dialR * 0.72 : dialR * 0.84;
            ctx.beginPath(); ctx.moveTo(c.x + Math.cos(ang) * inner, c.y + Math.sin(ang) * inner); ctx.lineTo(c.x + Math.cos(ang) * dialR, c.y + Math.sin(ang) * dialR);
            ctx.strokeStyle = sig.coreColor; ctx.lineWidth = k % 3 === 0 ? 2.2 : 1.2; ctx.stroke();
          }
          for (const [ang, len, col] of [
            [-Math.PI * 0.5 + t * Math.PI * 7.5, dialR * 0.78, sig.coreColor],
            [-Math.PI * 0.5 - t * Math.PI * 2.5, dialR * 0.52, sig.secondaryColor],
          ] as const) {
            strokeShadowedSeg(ctx, c.x, c.y, c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len, col, 2.6 * fade, 3.6 * fade, 1.2, 1.8);
          }
          fillDisc(ctx, c.x, c.y, 4, sig.coreColor);
        }
        break;
      }

      case 'pinata-burst': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const cl = clampBurstToViewport(c.x, c.y, u * (0.34 + pop * 0.46) * tailShrink, width, u * 0.38, clipTopY);
          drawLayeredPaperStarburst(ctx, cl.x, cl.y, cl.r, 12, t * 0.8 + i, sig.primaryColor || '#D13B32', sig.secondaryColor || '#EE6C29', '#FBD444', sig.inkColor);
          const len = u * (0.3 + easeOutCubic(t) * 0.78);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + 0.3;
            const pts: Point[] = [];
            for (let s = 0; s <= 5; s++) {
              const frac = s / 5;
              const perp = Math.sin(frac * Math.PI * 3 + t * 10 + k) * 6;
              pts.push({ x: c.x + Math.cos(ang) * len * frac - Math.sin(ang) * perp, y: c.y + Math.sin(ang) * len * frac + Math.cos(ang) * perp });
            }
            strokeLayers(ctx, pts, [[RAINBOW_PALETTE[k % RAINBOW_PALETTE.length], 3.2 * fade]], 4.2 * fade, 1.4, 2, PAPER_TIER_SHADOW);
          }
        }
        break;
      }

      case 'spotlight-lock': {
        const pad = (1 - easeOutBack(Math.min(1, t / 0.34))) * 16 + 4;
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const topY = sig.boardRect ? sig.boardRect.y - 24 : c.y - 120;
          ctx.beginPath(); ctx.moveTo(c.x - 10, topY); ctx.lineTo(c.x + 10, topY); ctx.lineTo(r.x + r.w + 8, r.y + r.h); ctx.lineTo(r.x - 8, r.y + r.h); ctx.closePath();
          ctx.save(); ctx.globalAlpha = clamp(fade * 0.24, 0, 1); ctx.fillStyle = sig.primaryColor; ctx.fill(); ctx.restore();
          const l = r.x - pad; const rt = r.x + r.w + pad; const tp = r.y - pad; const bt = r.y + r.h + pad;
          const cr = Math.min(r.w, r.h) * 0.26;
          for (const br of [
            [{ x: l, y: tp + cr }, { x: l, y: tp }, { x: l + cr, y: tp }],
            [{ x: rt - cr, y: tp }, { x: rt, y: tp }, { x: rt, y: tp + cr }],
            [{ x: rt, y: bt - cr }, { x: rt, y: bt }, { x: rt - cr, y: bt }],
            [{ x: l + cr, y: bt }, { x: l, y: bt }, { x: l, y: bt - cr }],
          ]) {
            strokeLayers(ctx, br, [[sig.primaryColor, 3.2 * fade]], 4.6 * fade, 1.4, 2);
          }
          fillDisc(ctx, c.x + 1, c.y + 1.5, 4.5, PAPER_SHADOW_FILL);
          fillDisc(ctx, c.x, c.y, 4.5, sig.coreColor);
        }
        break;
      }

      case 'abyss-vortex': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const maxR = rectUnit(r) * sig.intensity * (0.48 + pop * 0.24);
          for (let arm = 0; arm < 3; arm++) {
            const base = (arm * Math.PI * 2) / 3 + t * 5.2;
            const pts: Point[] = [];
            for (let s = 0; s <= 12; s++) {
              const frac = s / 12;
              const rad = maxR * (1 - frac * 0.78);
              const ang = base + frac * Math.PI * 1.45;
              pts.push({ x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad });
            }
            strokeLayers(ctx, pts, [[arm % 2 === 0 ? sig.primaryColor : sig.secondaryColor, 3.2 * fade]], 5 * fade, 1.4, 2);
          }
          drawLayeredPaperStarburst(ctx, c.x, c.y, maxR * 0.56, 8, -t * 2.4, sig.primaryColor, sig.secondaryColor, sig.coreColor, sig.inkColor);
        }
        break;
      }

      case 'sacred-halo': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const topY = sig.boardRect ? sig.boardRect.y - 20 : c.y - 120;
          const hw = r.w * 0.36 * (0.7 + 0.3 * pop);
          ctx.save(); ctx.globalAlpha = clamp(fade * 0.28, 0, 1); ctx.fillStyle = sig.primaryColor; ctx.fillRect(c.x - hw, topY, hw * 2, r.y + r.h - topY); ctx.restore();
          ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 1.6 * fade;
          for (const side of [-1, 1]) { ctx.beginPath(); ctx.moveTo(c.x + side * hw, topY); ctx.lineTo(c.x + side * hw, r.y + r.h); ctx.stroke(); }
          const haloY = r.y + r.h * 0.14 - t * 10;
          for (const [rx, ry, col] of [[u * 0.56, u * 0.2, sig.primaryColor], [u * 0.38, u * 0.13, sig.coreColor]] as const) {
            ctx.beginPath(); ctx.ellipse(c.x + 1.2, haloY + 1.8, rx, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.6 * fade; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(c.x, haloY, rx, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = col; ctx.lineWidth = 2.4 * fade; ctx.stroke();
          }
        }
        break;
      }

      case 'vine-lash': {
        const reach = easeOutExpo(Math.min(1, t / 0.32));
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const span = Math.hypot(r.w, r.h) * (0.65 + pop * 0.32);
          const ang = sig.slashAngleRad + (i % 2 === 0 ? 0.25 : -0.25);
          const cos = Math.cos(ang); const sin = Math.sin(ang);
          const nx = -sin; const ny = cos;
          const pts: Point[] = [];
          for (let s = 0; s <= 12; s++) {
            const frac = (s / 12) * reach;
            const along = lerp(-span * 0.55, span * 0.55, frac);
            const curl = Math.sin(frac * Math.PI * 2.5) * 14;
            pts.push({ x: c.x + cos * along + nx * curl, y: c.y + sin * along + ny * curl });
          }
          strokeLayers(ctx, pts, [[sig.primaryColor, 4.4 * fade]], 6 * fade, 1.5, 2.2);
          for (let s = 2; s < pts.length - 1; s += 2) {
            const p = pts[s];
            const dir = s % 4 === 0 ? 1 : -1;
            const tipX = p.x + nx * dir * 10;
            const tipY = p.y + ny * dir * 10;
            shadowFillFn(ctx, (ox, oy) => {
              ctx.beginPath(); ctx.moveTo(p.x - cos * 3 + ox, p.y - sin * 3 + oy); ctx.lineTo(tipX + ox, tipY + oy); ctx.lineTo(p.x + cos * 3 + ox, p.y + sin * 3 + oy); ctx.closePath();
            }, sig.secondaryColor, 1.2, 1.8);
          }
        }
        break;
      }
    }

    registerInkStroke(ctx, sig.inkColor);
    ctx.restore();
  }

  // ─── Trails, Impact Flash & Velocity Streaks ──────────────────────────────

  private drawAllyVolleyTrail(ctx: CanvasRenderingContext2D, p: LiveAllyVolleyParticle): void {
    const u = clamp((p.ageMs - p.delayMs) / Math.max(1, p.flightMs), 0, 1);
    if (u <= 0.03 || u >= 1) return;
    const head = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, Math.pow(u, 1.32));
    const mid = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, Math.pow(Math.max(0, u - 0.06), 1.32));
    const rawTail = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, Math.pow(Math.max(0, u - 0.14), 1.32));
    const tailDist = Math.hypot(head.x - rawTail.x, head.y - rawTail.y);
    if (tailDist < 2.5) return;

    const cap = tailDist > 22 ? 22 / tailDist : 1;
    const clampY = (y: number) => clamp(y, p.stageTopY + 3, p.stageBottomY - 3);
    const tailX = head.x + (rawTail.x - head.x) * cap;
    const tailY = clampY(head.y + (rawTail.y - head.y) * cap);
    const midX = head.x + (mid.x - head.x) * cap;
    const midY = clampY(head.y + (mid.y - head.y) * cap);
    const headY = clampY(head.y);
    const sw = clamp(p.size * 0.36, 1.8, 3.2);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.moveTo(tailX + 1, tailY + 1.5); ctx.quadraticCurveTo(midX + 1, midY + 1.5, head.x + 1, headY + 1.5);
    ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = sw + 1.2; ctx.stroke();
    ctx.globalAlpha = 0.72;
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.quadraticCurveTo(midX, midY, head.x, headY);
    ctx.strokeStyle = p.color; ctx.lineWidth = sw; ctx.stroke();
    ctx.globalAlpha = 0.65;
    ctx.beginPath(); ctx.moveTo(midX, midY); ctx.lineTo(head.x, headY);
    ctx.strokeStyle = p.coreColor || DEFAULT_CORE; ctx.lineWidth = Math.max(1, sw * 0.42); ctx.stroke();
    ctx.restore();
  }

  private drawAllyImpactFlash(ctx: CanvasRenderingContext2D, flash: LiveAllyImpactFlash): void {
    const t = clamp(flash.ageMs / Math.max(1, flash.ttlMs), 0, 1);
    if (t >= 1) return;
    const fade = t < 0.42 ? 1 : 1 - (t - 0.42) / 0.58;
    if (fade <= 0.02) return;
    const outerR = Math.max(5, flash.maxRadius * (0.42 + easeOutExpo(Math.min(1, t / 0.38)) * 0.58));
    const rot = (flash.seed % 100) * 0.03 + t * 0.85;

    ctx.save();
    ctx.globalAlpha = clamp(fade * 0.92, 0, 1);
    ctx.lineJoin = 'round';
    fillShadowedStar(ctx, flash.x, flash.y, 6, outerR, outerR * 0.46, rot, DEFAULT_CORE);
    ctx.strokeStyle = PAPER_CUT_EDGE; ctx.lineWidth = 1.25; ctx.stroke();
    traceStarburst(ctx, flash.x, flash.y, 6, outerR * 0.74, outerR * 0.34, rot + 0.18);
    ctx.fillStyle = flash.primaryColor; ctx.fill();
    traceStarburst(ctx, flash.x, flash.y, 6, outerR * 0.36, outerR * 0.16, rot);
    ctx.fillStyle = flash.coreColor || DEFAULT_CORE; ctx.fill();
    registerInkStroke(ctx, flash.inkColor);
    ctx.restore();
  }

  private drawHomingTrail(ctx: CanvasRenderingContext2D, p: LiveParticle, clipY: number, hudBandTop: number): void {
    const h = p.homing;
    if (!h) return;
    const u = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (u <= 0.03 || u >= 1) return;
    const ttlSec = p.ttlMs / 1000;
    const mid = sampleHomingCurveInto(h, Math.max(0, u - 0.02), ttlSec, SCRATCH_HOMING_MID);
    const rawTail = sampleHomingCurveInto(h, Math.max(0, u - 0.042), ttlSec, SCRATCH_HOMING_TAIL);
    const tailDist = Math.hypot(p.x - rawTail.x, p.y - rawTail.y);
    if (tailDist < 2.5) return;

    const cap = tailDist > 18 ? 18 / tailDist : 1;
    const tailX = p.x + (rawTail.x - p.x) * cap;
    const tailY = p.y + (rawTail.y - p.y) * cap;
    const midX = p.x + (mid.x - p.x) * cap;
    const midY = p.y + (mid.y - p.y) * cap;
    if (clipY > 0 && ((p.y <= hudBandTop && tailY > hudBandTop) || (p.y >= clipY && tailY < clipY))) return;

    const onStage = clipY > 0 && p.y <= hudBandTop;
    const sw = clamp(p.size * 0.32, 1.5, 3.0);
    ctx.globalAlpha = onStage ? 0.01 : 0.66;
    if (!onStage) {
      ctx.beginPath(); ctx.moveTo(tailX + 1.2, tailY + 1.8); ctx.quadraticCurveTo(midX + 1.2, midY + 1.8, p.x + 1.2, p.y + 1.8);
      ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = sw + 1.2; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.quadraticCurveTo(midX, midY, p.x, p.y);
    ctx.strokeStyle = p.color; ctx.lineWidth = sw; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  private drawVelocityStreak(ctx: CanvasRenderingContext2D, p: LiveParticle): void {
    const weight = p.streakWeight ?? 0;
    const t = clamp(p.ageMs / p.ttlMs, 0, 1);
    const speed = Math.hypot(p.vx, p.vy);
    if (weight <= 0 || t >= 1 || speed < 140) return;
    const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
    const alpha = clamp(fade * (0.42 + weight * 0.22), 0, 1);
    if (alpha <= 0.02) return;

    const dx = p.vx / speed; const dy = p.vy / speed;
    const tailLen = clamp(speed * (0.024 + weight * 0.032), 8, 42);
    const hw = clamp(p.size * (0.24 + weight * 0.14), 1.8, 5.5) * fade;
    const tx = p.x - dx * tailLen; const ty = p.y - dy * tailLen;
    ctx.globalAlpha = alpha;
    shadowFillFn(ctx, (ox, oy) => {
      ctx.beginPath();
      ctx.moveTo(p.x - dy * hw + ox, p.y + dx * hw + oy);
      ctx.lineTo(tx + ox, ty + oy);
      ctx.lineTo(p.x + dy * hw + ox, p.y - dx * hw + oy);
      ctx.closePath();
    }, p.color, 1.4, 2.0, PAPER_TIER_SHADOW);
    ctx.globalAlpha = 1;
  }

  // ─── Layer 5: 25 Bespoke Vector Particle Geometries ───────────────────────

  private drawParticle(ctx: CanvasRenderingContext2D, p: LiveParticle, baseTx: DOMMatrix | null): void {
    const t = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (t >= 1) return;
    const isHoming = p.kind === 'homing';
    const enter = isHoming
      ? (t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.12 - ((t - 0.14) / 0.86) * 0.12)
      : (t < 0.1 ? 0.55 + (t / 0.1) * 0.55 : 1);
    const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
    const alpha = clamp(exit, 0, 1);
    if (alpha <= 0.01) return;

    const r = p.size * enter * (0.45 + 0.55 * exit);
    const inkW = clamp(r * 0.22, 1.3, 2.4);

    if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
    else ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.lineWidth = inkW;
    ctx.strokeStyle = p.inkColor;

    switch (p.shape) {
      case 'shard': {
        const sr = r * 0.68;
        const warmFill = DARK_CHARCOAL_HEX.has(p.color.toUpperCase()) ? (p.variant % 2 === 0 ? '#D97706' : '#F59E0B') : p.color;
        ctx.rotate(p.rotation);
        shadowPoly(ctx, POLY_SHARD, sr, sr, warmFill, 1.6, 2.2, DEFAULT_CORE, 1.4);
        traceFlatPoly(ctx, POLY_SHARD_BEVEL, sr, sr);
        ctx.fillStyle = p.coreColor; ctx.fill();
        break;
      }
      case 'spark':
        ctx.rotate(p.rotation);
        fillShadowedStar(ctx, 0, 0, 4, r * 0.88, r * 0.88 * 0.36, 0, DEFAULT_CORE, 1.5, 2.1);
        traceStarburst(ctx, 0, 0, 4, r * 0.88 * 0.68, r * 0.88 * 0.26, 0);
        ctx.fillStyle = p.color; ctx.fill();
        break;
      case 'ember': {
        const er = r * 0.8;
        ctx.rotate(Math.atan2(p.vy, p.vx) + Math.PI * 0.5);
        shadowPoly(ctx, POLY_EMBER_OUT, er, er, DEFAULT_CORE, 1.5, 2.1);
        traceFlatPoly(ctx, POLY_EMBER_HALF, er, er); ctx.fillStyle = 'rgba(182, 160, 128, 0.22)'; ctx.fill();
        traceFlatPoly(ctx, POLY_EMBER_IN, er, er); ctx.fillStyle = p.color; ctx.fill();
        break;
      }
      case 'smoke':
        ctx.rotate(p.rotation * 0.35);
        drawPaperPuff(ctx, 0, 0, r * (0.78 + t * 0.62), SMOKE_PUFF_LOBES, 1.8, 2.5, false, 3, true);
        break;
      case 'coin': {
        const tilt = Math.cos(p.phase);
        const rx = Math.max(0.24, Math.abs(tilt)) * r;
        ctx.rotate(p.rotation * 0.25);
        ctx.beginPath(); ctx.ellipse(1.5, 2.2, rx, r, 0, 0, Math.PI * 2); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
        ctx.beginPath(); ctx.ellipse(tilt >= 0 ? 1.4 : -1.4, 0.4, rx, r, 0, 0, Math.PI * 2); ctx.fillStyle = '#C98A1A'; ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2); ctx.fillStyle = '#F5C642'; ctx.fill();
        if (rx > r * 0.35) {
          ctx.beginPath(); ctx.ellipse(0, 0, rx * 0.54, r * 0.58, 0, 0, Math.PI * 2);
          ctx.strokeStyle = DEFAULT_CORE; ctx.lineWidth = Math.max(1.1, inkW * 0.7); ctx.stroke();
        }
        break;
      }
      case 'confetti': {
        const cr = r * 0.76;
        ctx.rotate(p.rotation);
        ctx.scale(1, Math.max(0.28, Math.abs(Math.cos(p.phase))));
        if (p.variant % 2 === 0) {
          shadowPoly(ctx, POLY_CONF_TRI, cr, cr, p.color, 1.5, 2.0);
        } else {
          shadowPoly(ctx, POLY_CONF_DIA, cr, cr, DEFAULT_CORE, 1.5, 2.0);
          traceFlatPoly(ctx, POLY_CONF_HALF, cr, cr); ctx.fillStyle = 'rgba(182, 160, 128, 0.22)'; ctx.fill();
          traceFlatPoly(ctx, POLY_CONF_IN, cr, cr); ctx.fillStyle = p.color; ctx.fill();
        }
        break;
      }
      case 'snowflake':
        ctx.rotate(p.rotation);
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const ex = Math.cos(ang) * r * 1.12;
          const ey = Math.sin(ang) * r * 1.12;
          strokeShadowedSeg(ctx, 0, 0, ex, ey, p.color, inkW + 0.6, inkW + 1.2, 1.2, 1.8);
          for (const d of [-0.7, 0.7]) {
            ctx.beginPath(); ctx.moveTo(ex * 0.6, ey * 0.6);
            ctx.lineTo(ex * 0.6 + Math.cos(ang + d) * r * 0.36, ey * 0.6 + Math.sin(ang + d) * r * 0.36);
            ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1.1, inkW * 0.75); ctx.stroke();
          }
        }
        fillDisc(ctx, 0, 0, r * 0.28, p.coreColor);
        break;
      case 'lightning-seg':
        ctx.rotate(p.rotation);
        traceFlatPoly(ctx, POLY_LIGHTNING, r, r, 1.4, 2.0, false); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = inkW + 2.4; ctx.stroke();
        traceFlatPoly(ctx, POLY_LIGHTNING, r, r, 0, 0, false); ctx.strokeStyle = p.color; ctx.lineWidth = inkW + 1.4; ctx.stroke();
        ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
        break;
      case 'heart':
        ctx.rotate(p.rotation * 0.22);
        shadowFillFn(ctx, (ox, oy) => {
          ctx.beginPath(); ctx.moveTo(ox, r * 0.92 + oy);
          ctx.bezierCurveTo(-r * 1.35 + ox, r * 0.1 + oy, -r * 1.15 + ox, -r * 1.05 + oy, ox, -r * 0.35 + oy);
          ctx.bezierCurveTo(r * 1.15 + ox, -r * 1.05 + oy, r * 1.35 + ox, r * 0.1 + oy, ox, r * 0.92 + oy);
          ctx.closePath();
        }, p.color);
        ctx.beginPath(); ctx.ellipse(-r * 0.38, -r * 0.28, r * 0.22, r * 0.13, -0.55, 0, Math.PI * 2); ctx.fillStyle = p.coreColor; ctx.fill();
        break;
      case 'clover':
        ctx.rotate(p.rotation);
        for (let k = 0; k < 4; k++) {
          ctx.save(); ctx.rotate((k * Math.PI) / 2);
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath(); ctx.moveTo(ox, oy);
            ctx.bezierCurveTo(-r * 0.62 + ox, -r * 0.48 + oy, -r * 0.45 + ox, -r * 1.12 + oy, ox, -r * 0.85 + oy);
            ctx.bezierCurveTo(r * 0.45 + ox, -r * 1.12 + oy, r * 0.62 + ox, -r * 0.48 + oy, ox, oy);
            ctx.closePath();
          }, p.color, 1.2, 1.8);
          ctx.restore();
        }
        fillDisc(ctx, 0, 0, r * 0.24, p.coreColor);
        break;
      case 'star4': {
        ctx.rotate(p.rotation);
        const traceStar4 = (s: number, k: number, ox: number, oy: number) => {
          ctx.beginPath(); ctx.moveTo(ox, -s + oy);
          ctx.quadraticCurveTo(k + ox, -k + oy, s + ox, oy);
          ctx.quadraticCurveTo(k + ox, k + oy, ox, s + oy);
          ctx.quadraticCurveTo(-k + ox, k + oy, -s + ox, oy);
          ctx.quadraticCurveTo(-k + ox, -k + oy, ox, -s + oy);
          ctx.closePath();
        };
        shadowFillFn(ctx, (ox, oy) => traceStar4(r * 1.2, r * 0.18, ox, oy), DEFAULT_CORE, 1.5, 2.0);
        traceStar4(r * 0.92, r * 0.14, 0, 0); ctx.fillStyle = p.color; ctx.fill();
        fillDisc(ctx, 0, 0, r * 0.26, p.coreColor);
        break;
      }
      case 'prism-tri': {
        const h = r * 1.12;
        ctx.rotate(p.rotation);
        shadowPoly(ctx, POLY_PRISM_OUT, h, h, p.color, 1.5, 2.1);
        traceFlatPoly(ctx, POLY_PRISM_IN, h, h); ctx.fillStyle = p.coreColor; ctx.fill();
        break;
      }
      case 'gear':
        ctx.rotate(p.rotation);
        fillShadowedStar(ctx, 0, 0, 8, r * 1.1, r * 0.74, 0, p.color);
        fillDisc(ctx, 0, 0, r * 0.34, p.coreColor);
        break;
      case 'sand':
        ctx.rotate(p.rotation);
        shadowPoly(ctx, POLY_SAND, r, r, p.color, 1.2, 1.8);
        fillDisc(ctx, r * 0.74, -r * 0.5, r * 0.24, p.coreColor);
        fillDisc(ctx, -r * 0.7, r * 0.56, r * 0.2, p.coreColor);
        break;
      case 'thorn':
        ctx.rotate(p.rotation);
        shadowFillFn(ctx, (ox, oy) => {
          ctx.beginPath(); ctx.moveTo(-r * 0.8 + ox, r * 0.85 + oy);
          ctx.quadraticCurveTo(-r * 0.45 + ox, -r * 0.65 + oy, r * 1.1 + ox, -r * 0.9 + oy);
          ctx.quadraticCurveTo(r * 0.15 + ox, -r * 0.05 + oy, r * 0.55 + ox, r * 0.85 + oy);
          ctx.closePath();
        }, p.color);
        ctx.beginPath(); ctx.moveTo(-r * 0.32, r * 0.42); ctx.quadraticCurveTo(-r * 0.1, -r * 0.25, r * 0.68, -r * 0.62);
        ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
        break;
      case 'tar-blob': {
        const speed = Math.hypot(p.vx, p.vy);
        const stretch = 1 + Math.min(0.85, speed / 360);
        ctx.rotate(speed > 10 ? Math.atan2(p.vy, p.vx) : p.rotation);
        ctx.beginPath(); ctx.ellipse(1.4, 2.0, r * 0.92 * stretch, r * 0.72, 0, 0, Math.PI * 2); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
        ctx.beginPath(); ctx.ellipse(0, 0, r * 0.92 * stretch, r * 0.72, 0, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill();
        fillDisc(ctx, -r * 1.22 * stretch, r * 0.12, r * 0.3, p.color);
        ctx.beginPath(); ctx.ellipse(r * 0.2, -r * 0.26, r * 0.34, r * 0.14, -0.35, 0, Math.PI * 2); ctx.fillStyle = p.coreColor; ctx.fill();
        break;
      }
      case 'chain-link':
        ctx.rotate(p.rotation);
        ctx.beginPath(); ctx.ellipse(1.2, 1.8, r * 1.12, r * 0.62, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = inkW + 2.2; ctx.stroke();
        ctx.beginPath(); ctx.ellipse(0, 0, r * 1.12, r * 0.62, 0, 0, Math.PI * 2); ctx.strokeStyle = p.color; ctx.lineWidth = inkW + 1.4; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-r * 0.5, -r * 0.6); ctx.lineTo(r * 0.45, -r * 0.6); ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1.1, inkW * 0.65); ctx.stroke();
        break;
      case 'eye-glint':
        ctx.rotate(p.rotation * 0.15);
        shadowFillFn(ctx, (ox, oy) => {
          ctx.beginPath();
          ctx.moveTo(-r * 1.6 + ox, oy); ctx.lineTo(ox, -r * 0.24 + oy); ctx.lineTo(r * 1.6 + ox, oy); ctx.lineTo(ox, r * 0.24 + oy); ctx.closePath();
          ctx.moveTo(ox, -r * 1.18 + oy); ctx.lineTo(r * 0.22 + ox, oy); ctx.lineTo(ox, r * 1.18 + oy); ctx.lineTo(-r * 0.22 + ox, oy); ctx.closePath();
        }, p.color);
        fillDisc(ctx, 0, 0, r * 0.34, p.coreColor);
        break;
      case 'note':
        ctx.rotate(p.rotation * 0.22);
        ctx.beginPath(); ctx.ellipse(-r * 0.28 + 1.2, r * 0.56 + 1.8, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
        ctx.beginPath(); ctx.ellipse(-r * 0.28, r * 0.56, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2); ctx.fillStyle = p.color; ctx.fill();
        for (const [ox, oy, col, lw] of [[1.2, 1.8, PAPER_SHADOW_FILL, inkW + 1.6], [0, 0, p.color, inkW + 0.6]] as const) {
          ctx.beginPath(); ctx.moveTo(r * 0.18 + ox, r * 0.44 + oy); ctx.lineTo(r * 0.18 + ox, -r * 1.05 + oy);
          ctx.quadraticCurveTo(r * 0.95 + ox, -r * 0.85 + oy, r * 0.85 + ox, -r * 0.18 + oy);
          ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.stroke();
        }
        fillDisc(ctx, -r * 0.42, r * 0.46, r * 0.14, p.coreColor);
        break;
      case 'card-suit':
        ctx.rotate(p.rotation * 0.3);
        if (p.variant % 2 === 0) {
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath(); ctx.moveTo(ox, -r * 1.12 + oy);
            ctx.quadraticCurveTo(r * 0.45 + ox, -r * 0.35 + oy, r * 0.9 + ox, oy);
            ctx.quadraticCurveTo(r * 0.45 + ox, r * 0.35 + oy, ox, r * 1.12 + oy);
            ctx.quadraticCurveTo(-r * 0.45 + ox, r * 0.35 + oy, -r * 0.9 + ox, oy);
            ctx.quadraticCurveTo(-r * 0.45 + ox, -r * 0.35 + oy, ox, -r * 1.12 + oy);
            ctx.closePath();
          }, p.color);
        } else {
          shadowFillFn(ctx, (ox, oy) => {
            ctx.beginPath(); ctx.moveTo(ox, -r * 1.12 + oy);
            ctx.bezierCurveTo(r * 1.12 + ox, -r * 0.15 + oy, r * 1.08 + ox, r * 0.85 + oy, r * 0.22 + ox, r * 0.55 + oy);
            ctx.lineTo(r * 0.38 + ox, r * 1.05 + oy); ctx.lineTo(-r * 0.38 + ox, r * 1.05 + oy); ctx.lineTo(-r * 0.22 + ox, r * 0.55 + oy);
            ctx.bezierCurveTo(-r * 1.08 + ox, r * 0.85 + oy, -r * 1.12 + ox, -r * 0.15 + oy, ox, -r * 1.12 + oy);
            ctx.closePath();
          }, p.color);
        }
        fillDisc(ctx, -r * 0.18, -r * 0.24, r * 0.18, p.coreColor);
        break;
      case 'feather':
        ctx.rotate(p.rotation);
        shadowFillFn(ctx, (ox, oy) => {
          ctx.beginPath(); ctx.moveTo(-r * 1.15 + ox, r * 0.45 + oy);
          ctx.quadraticCurveTo(-r * 0.15 + ox, -r * 0.88 + oy, r * 1.2 + ox, -r * 0.35 + oy);
          ctx.quadraticCurveTo(r * 0.2 + ox, r * 0.65 + oy, -r * 1.15 + ox, r * 0.45 + oy);
          ctx.closePath();
        }, p.color);
        ctx.beginPath(); ctx.moveTo(-r * 1.3, r * 0.52); ctx.quadraticCurveTo(0, -r * 0.1, r * 1.05, -r * 0.28);
        ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1.2, inkW * 0.75); ctx.stroke();
        break;
      case 'petal':
        ctx.rotate(p.rotation);
        shadowFillFn(ctx, (ox, oy) => {
          ctx.beginPath(); ctx.moveTo(ox, r * 0.95 + oy);
          ctx.bezierCurveTo(-r * 0.95 + ox, r * 0.35 + oy, -r * 0.78 + ox, -r * 0.82 + oy, ox, -r * 1.12 + oy);
          ctx.bezierCurveTo(r * 0.78 + ox, -r * 0.82 + oy, r * 0.95 + ox, r * 0.35 + oy, ox, r * 0.95 + oy);
          ctx.closePath();
        }, p.color);
        ctx.beginPath(); ctx.moveTo(0, r * 0.65); ctx.lineTo(0, -r * 0.65);
        ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1, inkW * 0.65); ctx.stroke();
        break;
      case 'bubble':
        fillDisc(ctx, 1.2, 1.8, r, PAPER_SHADOW_FILL);
        fillDisc(ctx, 0, 0, r, DEFAULT_CORE);
        ctx.save(); ctx.globalAlpha = alpha * 0.55; fillDisc(ctx, 0, 0, r * 0.82, p.color); ctx.restore();
        ctx.beginPath(); ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.24, r * 0.13, -0.7, 0, Math.PI * 2); ctx.fillStyle = p.coreColor; ctx.fill();
        break;
      case 'rune':
        ctx.rotate(p.rotation * 0.35);
        shadowPoly(ctx, POLY_RUNE, r, r, p.color);
        ctx.beginPath();
        if (p.variant % 3 === 0) {
          ctx.moveTo(0, -r * 0.7); ctx.lineTo(0, r * 0.7); ctx.moveTo(-r * 0.4, -r * 0.2); ctx.lineTo(r * 0.4, r * 0.2);
        } else if (p.variant % 3 === 1) {
          ctx.moveTo(-r * 0.38, -r * 0.34); ctx.lineTo(r * 0.38, -r * 0.34); ctx.lineTo(-r * 0.38, r * 0.34); ctx.lineTo(r * 0.38, r * 0.34);
        } else {
          ctx.moveTo(0, -r * 0.68); ctx.lineTo(r * 0.4, 0); ctx.lineTo(0, r * 0.68); ctx.moveTo(-r * 0.34, 0); ctx.lineTo(r * 0.34, 0);
        }
        ctx.strokeStyle = p.coreColor; ctx.lineWidth = Math.max(1.2, inkW * 0.85); ctx.stroke();
        break;
      case 'card-shard': {
        const sv = Math.abs(p.variant) % 5;
        const flutter = 0.72 + 0.28 * Math.abs(Math.cos(p.phase * 0.6));
        const cardInkW = Math.max(1.2, inkW * 0.7);
        ctx.save(); ctx.translate(2.4, 3.2); ctx.rotate(p.rotation); ctx.scale(1, flutter);
        ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fillRect(-r * 0.88, -r * 1.0, r * 1.76, r * 1.92); ctx.restore();
        ctx.rotate(p.rotation); ctx.scale(1, flutter);
        ctx.lineWidth = 1.1; ctx.strokeStyle = PAPER_CARD_EDGE;

        if (sv === 0) {
          const hw = r * 0.92; const hh = r * 1.18;
          traceFlatPoly(ctx, POLY_CARD0, hw, hh); ctx.fillStyle = DEFAULT_CORE; ctx.fill(); ctx.stroke();
          traceFlatPoly(ctx, POLY_CARD0_PIP, hw, hh); ctx.fillStyle = p.color; ctx.fill();
          ctx.beginPath(); ctx.moveTo(hw * 0.86, hh * 0.18); ctx.lineTo(-hw * 0.44, hh * 0.88);
          ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(1.2, cardInkW * 0.75); ctx.stroke();
        } else if (sv === 1) {
          const hw = r * 0.86; const hh = r * 0.94;
          shadowPoly(ctx, POLY_CARD1, hw, hh, DEFAULT_CORE, 1.5, 2.1);
          traceFlatPoly(ctx, POLY_CARD1_PIP, hw, hh); ctx.fillStyle = p.color; ctx.fill();
        } else if (sv === 2) {
          const hw = r * 1.38; const hh = r * 0.44;
          traceFlatPoly(ctx, POLY_CARD2, hw, hh); ctx.fillStyle = DEFAULT_CORE; ctx.fill(); ctx.stroke();
          ctx.fillStyle = p.color; ctx.fillRect(-hw * 0.58, -hh * 0.42, hw * 1.16, hh * 0.84);
          ctx.beginPath(); ctx.moveTo(-hw * 0.88, -hh * 0.72); ctx.lineTo(hw * 0.88, -hh * 0.72);
          ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = Math.max(1.2, cardInkW * 0.65); ctx.stroke();
        } else if (sv === 3) {
          const hw = r * 0.95; const hh = r * 1.05;
          traceFlatPoly(ctx, POLY_CARD3, hw, hh); ctx.fillStyle = DEFAULT_CORE; ctx.fill();
          traceFlatPoly(ctx, POLY_CARD3_SOOT, hw, hh); ctx.fillStyle = '#26211E'; ctx.fill();
          traceFlatPoly(ctx, POLY_CARD3_GLOW, hw, hh); ctx.fillStyle = 'rgba(255, 253, 245, 0.22)'; ctx.fill();
          fillDisc(ctx, -hw * 0.25, -hh * 0.48, r * 0.24, p.color);
          traceFlatPoly(ctx, POLY_CARD3_SEAM, hw, hh, 0, 0, false);
          ctx.strokeStyle = '#FF7A1A'; ctx.lineWidth = Math.max(1.8, cardInkW * 0.9); ctx.stroke();
        } else {
          const hw = r * 0.8; const hh = r * 1.0;
          shadowPoly(ctx, POLY_CARD4, hw, hh, DEFAULT_CORE);
          traceFlatPoly(ctx, POLY_CARD4_PIP, hw, hh); ctx.fillStyle = p.color; ctx.fill();
        }
        break;
      }
    }

    registerInkStroke(ctx, p.inkColor);
    if (baseTx) {
      ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
      ctx.globalAlpha = 1;
    } else {
      ctx.restore();
    }
  }
}
