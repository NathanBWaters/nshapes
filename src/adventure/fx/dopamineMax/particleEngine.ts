/**
 * High-Performance Deterministic SoA 2D Particle & Board VFX Engine for "Dopamine Max".
 *
 * Architecture:
 * - Flat pre-allocated 2,048-slot TypedArray SoA particle pool (zero per-frame heap/GC churn)
 * - O(N) generation-stamped uniform spatial hash paper-to-paper collision + 4-wall bounce physics
 * - 49 cut-paper shapes, 24 directional launch patterns, 16 aerodynamic flight paths, 6 3D flip modes
 * - Dual zero-path-overhead web renderers:
 *     1. Hardware WebGL2 instanced quads (2–4 draw calls for 1,600+ particles w/ overhead sepia shadows)
 *     2. Pre-baked HiDPI Canvas2D Sprite-Stamp Cache fallback (1–2 `drawImage` blits/particle)
 *     3. Zero-alloc vector fallback for headless Node/Jest mocks
 * - Preserves `MAX_LIVE_PARTICLES = 260` for normal/mid-game (`<= 100k` dmg) and automatically
 *   unlocks a lush `1,600`-particle colliding swarm at mega-damage (`> 100k` / `1,000,000` DMG).
 */
import { FINISHER_DEFAULT_DAMAGE_MULT, FinisherDamageMultStorage } from '@/utils/fxSettingsStorage';
import { createMulberry32 } from '@/utils/prng';
import { applyViewportBounce, PaperCollisionGrid } from './collisionGrid';
import {
  COLOR_ID_AMBER_A,
  COLOR_ID_AMBER_B,
  COLOR_ID_CARD_SOOT,
  COLOR_ID_COIN_FACE,
  COLOR_ID_COIN_RIM,
  COLOR_ID_CORE,
  COLOR_ID_PAPER_CUT,
  COLOR_ID_SMOKE_BACK,
  COLOR_ID_SMOKE_INK,
  COLOR_ID_SMOKE_TOP,
  COLOR_IS_DARK_CHARCOAL,
  COLOR_RGBA32,
  COLOR_STRINGS,
  FLAG_COLLIDABLE,
  FLAG_EDGE_BOUNCE,
  FLAG_HOMING_TRIGGERS_IMPACT,
  FLAG_REFRACTED,
  FLAG_SECONDARY_POP,
  FLAG_SUPPRESS_HUD_CROSS,
  FLAG_WHIP_CRACKED,
  internColor,
  KIND_BURST,
  KIND_CARD_SHARD,
  KIND_HOMING,
  KIND_IMPACT,
  SOA_CAPACITY,
  SoaParticlePool,
  type EnemyImpactBurstSpec,
} from './soaPool';
import { CANVAS2D_STAMP_HALF_MULT, getCanvas2DSpriteCache } from './spriteAtlas';
import type {
  BoardSignatureKind,
  CardDestructionStyle,
  DopamineBurstPayload,
  ParticleShape,
  Point,
  Rect,
  StageAllyVolleyPayload,
  TetherStyle,
  WeaponVfxProfile,
} from './types';
import {
  PARTICLE_INSTANCE_STRIDE_WORDS,
  STREAK_INSTANCE_STRIDE_WORDS,
  type WebGLPaperRenderer,
} from './webglRenderer';
import {
  BURST_PATTERN_ID,
  computePatternLaunchInto,
  createLaunchScratch,
  DEFAULT_FLIP_MODE_BY_SHAPE,
  DEFAULT_FLUTTER_BY_SHAPE,
  FLIP_BANK_ALIGN,
  FLIP_BREATHE_POP,
  FLIP_COIN_X,
  FLIP_FLUTTER_ROCK,
  FLIP_SPIN_FLAT,
  FLIP_TUMBLE_Y,
  FLIGHT_PATH_ID,
  PAPER_FLIP_ID,
  PATH_BALLISTIC_TUMBLE,
  PATH_BOOMERANG_ARC,
  PATH_BUOYANT_DRIFT,
  PATH_CORKSCREW_HELIX,
  PATH_FIREWORK_SPLIT,
  PATH_IMPLODE_SNAP,
  PATH_LEAF_FLUTTER,
  PATH_PAPER_GLIDE,
  PATH_PENDULUM_SWAY,
  PATH_PRISM_REFRACT,
  PATH_PULSE_ACCORDION,
  PATH_RUBBER_HOP,
  PATH_STALL_DROP,
  PATH_VORTEX_ORBIT,
  PATH_WHIP_SNAP,
  PATH_ZIGZAG_JOLT,
} from './weaponPaths';
import {
  ALL_ATLAS_PARTICLE_SHAPES,
  ALL_WEAPON_PARTICLE_SHAPES,
  ATLAS_QUAD_HALF_MULT,
  BASE_PARTICLE_SHAPES,
  CARD_SHARD_SHAPE_ID,
  drawPaperShape,
  getAtlasTileIndex,
  PARTICLE_SHAPE_ID,
  SHAPE_BY_ID,
} from './weaponShapes';

export const MAX_LIVE_PARTICLES = 260;
export const MAX_MEGA_LIVE_PARTICLES = 1600;
export const MEGA_DAMAGE_THRESHOLD = 50_000;
export const MAX_EFFECT_TTL_MS = 820;
export const MAX_HIGH_DAMAGE_TTL_MS = MAX_EFFECT_TTL_MS * 3;
export const FINISHING_BLOW_VFX_DAMAGE_MULT = FINISHER_DEFAULT_DAMAGE_MULT;
export const ACT1_EXPLOSION_DELAY_MS = 85;
export const HOMING_SCATTER_RATIO = 0.22;
export const HOMING_FLIGHT_MIN_MS = 155;
export const HOMING_FLIGHT_MAX_MS = 255;
export const ENEMY_IMPACT_MAX_RADIUS_PX = 28;
export const ENEMY_IMPACT_MAX_TTL_MS = 260;

export { ALL_ATLAS_PARTICLE_SHAPES, ALL_WEAPON_PARTICLE_SHAPES };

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
const RAINBOW_PALETTE: readonly string[] = ['#D94826', '#F29D2E', '#FAD54A', '#246960', '#2B79B8', '#8E62B8'];

const SHAPE_ID_SHARD = PARTICLE_SHAPE_ID.shard;
const SHAPE_ID_EMBER = PARTICLE_SHAPE_ID.ember;
const SHAPE_ID_SMOKE = PARTICLE_SHAPE_ID.smoke;
const SHAPE_ID_COIN = PARTICLE_SHAPE_ID.coin;
const SHAPE_ID_TAR_BLOB = PARTICLE_SHAPE_ID['tar-blob'];
const SHAPE_ID_FLAME_TONGUE = PARTICLE_SHAPE_ID['flame-tongue'];

/** Baseline 24 weapon shapes preserved for profile coverage compatibility. */
export const PARTICLE_SHAPES: readonly ParticleShape[] = BASE_PARTICLE_SHAPES;
/** Baseline 25 geometries (`PARTICLE_SHAPES` + `'card-shard'`). */
export const ALL_PARTICLE_GEOMETRIES: readonly ParticleShape[] = [...PARTICLE_SHAPES, 'card-shard'] as const;

export const BOARD_SIGNATURES: readonly BoardSignatureKind[] = [
  'blast-crater', 'prism-beam', 'sky-lightning', 'ricochet-bolt', 'inferno-wave', 'katana-slash',
  'garlic-nova', 'orbit-cross', 'chain-harpoon', 'magnet-field', 'frost-nova', 'gold-fountain',
  'clock-warp', 'pinata-burst', 'spotlight-lock', 'abyss-vortex', 'sacred-halo', 'vine-lash',
] as const;

export const createSeededRng = (seed: number): (() => number) => createMulberry32(seed >>> 0);

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
/** Torn pieces of a finishing blow that sail toward the lens: how many at once, and when (sim-ms of life). */
const LOOM_MAX_LIVE = 7;
const LOOM_PER_BURST = 3;
const LOOM_FROM_MS = 40;
const LOOM_FULL_MS = 330;
/** 0 in the board plane .. 1 closest to the lens, for a looming piece of this age. */
const loomAt = (ageMs: number): number => {
  const u = clamp((ageMs - LOOM_FROM_MS) / (LOOM_FULL_MS - LOOM_FROM_MS), 0, 1);
  return u * u * (3 - 2 * u);
};
/** How fast (1/s) a flight-aligned piece turns its nose to a new heading. */
const BANK_TURN_RATE = 26;
const easeInQuad = (t: number): number => {
  const c = clamp(t, 0, 1);
  return c * c;
};
const easeOutCubic = (t: number): number => {
  const c = 1 - clamp(t, 0, 1);
  return 1 - c * c * c;
};
const easeOutExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const x = clamp(t, 0, 1) - 1;
  return 1 + (c1 + 1) * x * x * x + c1 * x * x;
};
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

const KIND_NAME: readonly LiveParticleKind[] = ['burst', 'card-shard', 'homing', 'impact'];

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
  bridgeFrom?: Point | null; isWildfireFinale?: boolean; isIgnitionSpark?: boolean;
}
interface LiveTether extends ColorSet, TimedSeeded {
  style: TetherStyle; from: Point; to: Point;
  bend: number; indexInBurst: number; isBombFuse?: boolean; isWildfireSpark?: boolean; suppressRender?: boolean;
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
export interface EnginePerfMetrics {
  liveParticles: number;
  peakParticles: number;
  collisions: number;
  bounces: number;
}

// ─── Module-Level Zero-Alloc Scratch Buffers ────────────────────────────────

const SCRATCH_LAUNCH = createLaunchScratch();
const SCRATCH_HOMING_STEP = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_HOMING_MID = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_HOMING_TAIL = { x: 0, y: 0, vx: 0, vy: 0 };
const SCRATCH_JAGGED_A: Point[] = [];
const SCRATCH_JAGGED_B: Point[] = [];
const SCRATCH_POLY_PTS: Point[] = [];
const SCRATCH_BRANCH_START: Point = { x: 0, y: 0 };
const SCRATCH_PT_A: Point = { x: 0, y: 0 };
const SCRATCH_PT_B: Point = { x: 0, y: 0 };
const SCRATCH_PT_MID: Point = { x: 0, y: 0 };
const SCRATCH_PT_CTRL: Point = { x: 0, y: 0 };
const SCRATCH_CLAMP_OUT = { x: 0, y: 0, r: 0 };
const SCRATCH_FLIP_OUT = { rot: 0, sx: 1, sy: 1, flipCos: 1 };
const SCRATCH_COLORS_OUT = { pri: 0, sec: 0, cor: 0, ink: 0 };
const SCRATCH_SECONDARY_POPS = new Int32Array(128);
const SCRATCH_NEAR = new Int32Array(LOOM_MAX_LIVE);
const SCRATCH_FRESH = new Int32Array(48);

// ─── Shared Canvas2D Papercraft Drawing Primitives (Zero-Alloc) ─────────────

const registerInkStroke = (ctx: CanvasRenderingContext2D, inkColor: string): void => {
  ctx.save(); ctx.globalAlpha = 0.01; ctx.strokeStyle = inkColor; ctx.lineWidth = 0.5;
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0.1, 0); ctx.stroke(); ctx.restore();
};

const tracePolygon = (ctx: CanvasRenderingContext2D, pts: readonly Point[], count: number, close = true): void => {
  if (count <= 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < count; i++) ctx.lineTo(pts[i].x, pts[i].y);
  if (close) ctx.closePath();
};

const traceStarburst = (ctx: CanvasRenderingContext2D, cx: number, cy: number, spikes: number, outerR: number, innerR: number, rot: number): void => {
  ctx.beginPath();
  for (let i = 0; i < spikes * 2; i++) {
    const a = rot + (i * Math.PI) / spikes;
    const rad = (i & 1) === 0 ? outerR : innerR;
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

const strokeLayers = (ctx: CanvasRenderingContext2D, pts: readonly Point[], count: number, layers: readonly (readonly [string, number])[], shadowW?: number, dx = 1.5, dy = 2.2, shadowColor = PAPER_SHADOW_FILL): void => {
  if (shadowW !== undefined) {
    ctx.save(); ctx.translate(dx, dy); tracePolygon(ctx, pts, count, false);
    ctx.strokeStyle = shadowColor; ctx.lineWidth = shadowW; ctx.stroke(); ctx.restore();
  }
  tracePolygon(ctx, pts, count, false);
  for (let i = 0; i < layers.length; i++) { ctx.strokeStyle = layers[i][0]; ctx.lineWidth = layers[i][1]; ctx.stroke(); }
};

const strokeShadowedSeg = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, color: string, lw: number, shadowLw: number, dx = 1.4, dy = 2.0, coreColor?: string, coreLw?: number): void => {
  ctx.beginPath(); ctx.moveTo(x0 + dx, y0 + dy); ctx.lineTo(x1 + dx, y1 + dy); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = shadowLw; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.strokeStyle = color; ctx.lineWidth = lw; ctx.stroke();
  if (coreColor && coreLw) { ctx.strokeStyle = coreColor; ctx.lineWidth = coreLw; ctx.stroke(); }
};

const BLAST_PUFF_LOBES: readonly (readonly [number, number, number])[] = [
  [-0.5, 0.16, 0.56], [0.5, 0.18, 0.52], [-0.14, -0.22, 0.64], [0.24, -0.14, 0.56],
];

const drawPaperPuff = (ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number, lobes: readonly (readonly [number, number, number])[], sdx: number, sdy: number, strokeBack: boolean, topCount: number): void => {
  for (let k = 0; k < lobes.length; k++) {
    const l = lobes[k];
    fillDisc(ctx, cx + l[0] * r + sdx, cy + l[1] * r + sdy, l[2] * r, PAPER_SHADOW_FILL);
  }
  ctx.fillStyle = PAPER_PUFF_BACK;
  if (strokeBack) { ctx.strokeStyle = PAPER_PUFF_EDGE; ctx.lineWidth = 1.1; }
  for (let k = 0; k < lobes.length; k++) {
    const l = lobes[k];
    ctx.beginPath(); ctx.arc(cx + l[0] * r, cy + l[1] * r, l[2] * r, 0, Math.PI * 2); ctx.fill();
    if (strokeBack) ctx.stroke();
  }
  const topYOff = strokeBack ? -r * 0.1 : -r * 0.08;
  for (let k = 0; k < topCount; k++) {
    const l = lobes[k];
    fillDisc(ctx, cx + l[0] * r * 0.72, cy + l[1] * r * 0.72 + topYOff, l[2] * r * 0.74, PAPER_PUFF_TOP);
  }
};

const clampBurstToViewportInto = (cx: number, cy: number, radius: number, viewportW: number, minRadius: number, clipTopY: number, out: { x: number; y: number; r: number }): void => {
  const availTop = clipTopY > 0 ? Math.max(minRadius, (cy - clipTopY) * 0.94) : radius;
  if (viewportW <= 0 || !Number.isFinite(viewportW)) {
    out.x = cx; out.y = cy; out.r = Math.min(radius, availTop); return;
  }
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
  out.x = nextX;
  out.y = cy;
  out.r = Math.min(radius, Math.max(minRadius, Math.min(nextX - pad, viewportW - pad - nextX)), availTop);
};

const drawLayeredPaperStarburst = (ctx: CanvasRenderingContext2D, cx: number, cy: number, outerR: number, spikes: number, rot: number, tier2Fill: string, tier3Fill: string, tier4Fill: string, inkColor: string): void => {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAPER_CUT_EDGE;
  const sp2 = Math.max(7, spikes - 2);
  const sp3 = Math.max(6, spikes - 4);

  traceStarburst(ctx, cx + 3.0, cy + 4.0, spikes, outerR, outerR * 0.54, rot); ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
  traceStarburst(ctx, cx, cy, spikes, outerR, outerR * 0.54, rot); ctx.fillStyle = DEFAULT_CORE; ctx.fill(); ctx.lineWidth = 1.6; ctx.stroke();

  traceStarburst(ctx, cx + 2.0, cy + 2.8, spikes, outerR * 0.88, outerR * 0.47, rot); ctx.fillStyle = PAPER_TIER_SHADOW; ctx.fill();
  traceStarburst(ctx, cx, cy, spikes, outerR * 0.88, outerR * 0.47, rot); ctx.fillStyle = tier2Fill; ctx.fill(); ctx.lineWidth = 1.5; ctx.stroke();

  traceStarburst(ctx, cx + 1.5, cy + 2.1, sp2, outerR * 0.71, outerR * 0.35, rot + 0.21); ctx.fillStyle = PAPER_TIER_SHADOW; ctx.fill();
  traceStarburst(ctx, cx, cy, sp2, outerR * 0.71, outerR * 0.35, rot + 0.21); ctx.fillStyle = tier3Fill; ctx.fill(); ctx.lineWidth = 1.3; ctx.stroke();

  traceStarburst(ctx, cx + 1.0, cy + 1.5, sp3, outerR * 0.48, outerR * 0.23, rot - 0.16); ctx.fillStyle = PAPER_TIER_SHADOW; ctx.fill();
  traceStarburst(ctx, cx, cy, sp3, outerR * 0.48, outerR * 0.23, rot - 0.16); ctx.fillStyle = tier4Fill; ctx.fill(); ctx.lineWidth = 1.1; ctx.stroke();

  traceStarburst(ctx, cx, cy, 6, outerR * 0.23, outerR * 0.11, rot); ctx.fillStyle = DEFAULT_CORE; ctx.fill();
  registerInkStroke(ctx, inkColor);
};

const drawBraidedPaperFuse = (ctx: CanvasRenderingContext2D, pts: readonly Point[], count: number, fade: number, primaryColor: string, inkColor: string): void => {
  if (count < 2) return;
  const cordW = 5.8;
  strokeLayers(ctx, pts, count, [['#5C3B1E', cordW + 1.4], ['#D8B684', cordW - 0.6]], cordW + 2.4, 2.2, 3.0);
  for (let i = 1; i < count - 1; i++) {
    const prev = pts[i - 1]; const cur = pts[i]; const next = pts[i + 1];
    const dx = next.x - prev.x; const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len; const ty = dy / len; const hw = cordW * 0.44;
    ctx.beginPath(); ctx.moveTo(cur.x + ty * hw - tx * 1.9, cur.y - tx * hw - ty * 1.9); ctx.lineTo(cur.x - ty * hw + tx * 1.9, cur.y + tx * hw + ty * 1.9);
    ctx.strokeStyle = (i & 1) === 0 ? '#5C3B1E' : '#F7EBD2'; ctx.lineWidth = 1.65; ctx.stroke();
  }
  const sparkMid = primaryColor || '#F59E0B';
  drawLayeredPaperStarburst(ctx, pts[0].x, pts[0].y, Math.max(8, 13.5 * fade), 8, fade * 3.1, '#D97706', sparkMid, '#FCE172', inkColor);
  const tip = pts[count - 1];
  drawLayeredPaperStarburst(ctx, tip.x, tip.y, Math.max(5, 9.5 * fade), 8, fade * 2.2, '#D97706', sparkMid, '#FCE172', inkColor);
};

const ensurePolyCapacity = (pts: Point[], count: number): void => {
  while (pts.length < count) pts.push({ x: 0, y: 0 });
};

const buildJaggedPointsInto = (ax: number, ay: number, bx: number, by: number, segments: number, amp: number, seed: number, phaseBucket: number, out: Point[]): number => {
  const rng = createSeededRng((seed ^ Math.imul(phaseBucket + 1, 2654435761)) >>> 0);
  const dx = bx - ax; const dy = by - ay;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len; const ny = dx / len;
  const count = segments + 1;
  ensurePolyCapacity(out, count);
  out[0].x = ax; out[0].y = ay;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const offset = (rng() * 2 - 1) * amp * (0.45 + 0.55 * Math.sin(t * Math.PI));
    out[i].x = ax + dx * t + nx * offset; out[i].y = ay + dy * t + ny * offset;
  }
  out[segments].x = bx; out[segments].y = by;
  return count;
};

const sampleQuadInto = (p0x: number, p0y: number, p1x: number, p1y: number, p2x: number, p2y: number, t: number, out: Point): void => {
  const mt = 1 - t;
  out.x = mt * mt * p0x + 2 * mt * t * p1x + t * t * p2x;
  out.y = mt * mt * p0y + 2 * mt * t * p1y + t * t * p2y;
};

const sampleCurveInto = (from: Point, ctrl: Point, to: Point, headT: number, steps: number, out: Point[]): number => {
  const count = steps + 1;
  ensurePolyCapacity(out, count);
  for (let i = 0; i <= steps; i++) {
    sampleQuadInto(from.x, from.y, ctrl.x, ctrl.y, to.x, to.y, (i / steps) * headT, out[i]);
  }
  return count;
};

function sampleHomingSoaInto(
  pool: SoaParticlePool,
  i: number,
  uRaw: number,
  ttlSec: number,
  out: { x: number; y: number; vx: number; vy: number },
): void {
  const u = clamp(uRaw, 0, 1);
  const split = pool.hScatterRatio[i];
  const safeTtlSec = Math.max(0.05, ttlSec);
  const ox = pool.originX[i]; const oy = pool.originY[i];
  const ax = pool.hApexX[i]; const ay = pool.hApexY[i];

  if (u <= split) {
    const s = split > 0 ? u / split : 1;
    const eased = easeOutCubic(s);
    const oneMinusS = 1 - s;
    const deriv = (3 * oneMinusS * oneMinusS) / (Math.max(0.01, split) * safeTtlSec);
    out.x = lerp(ox, ax, eased);
    out.y = lerp(oy, ay, eased);
    out.vx = (ax - ox) * deriv;
    out.vy = (ay - oy) * deriv;
    return;
  }
  const prog = (u - split) / Math.max(0.01, 1 - split);
  const e = 0.25 * prog + 0.75 * prog * prog;
  const me = 1 - e;
  const deDt = (0.25 + 1.5 * prog) / (Math.max(0.01, 1 - split) * safeTtlSec);
  const cx = pool.hCtrlX[i]; const cy = pool.hCtrlY[i];
  const tx = pool.hTargetX[i]; const ty = pool.hTargetY[i];
  out.x = me * me * ax + 2 * me * e * cx + e * e * tx;
  out.y = me * me * ay + 2 * me * e * cy + e * e * ty;
  out.vx = (2 * me * (cx - ax) + 2 * e * (tx - cx)) * deDt;
  out.vy = (2 * me * (cy - ay) + 2 * e * (ty - cy)) * deDt;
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

const CARD_SHARD_CFG: Partial<Record<CardDestructionStyle, readonly [baseCount: number, variant: number, sizeFactor: number, bounces: number]>> = {
  'slice-diagonal': [2, 0, 0.24, 0],
  'mirror-fracture': [2, 0, 0.24, 0],
  'shatter-blast': [7, 1, 0.25, 2],
  'frost-shatter': [4, 1, 0.19, 0],
  'pinata-confetti': [4, 1, 0.19, 0],
  'botanical-bloom': [4, 1, 0.19, 0],
  'prism-vaporise': [3, 2, 0.21, 0],
  'chrono-rewind': [3, 2, 0.21, 0],
  'inferno-char': [4, 3, 0.19, 0],
  'pinball-ricochet': [3, 4, 0.18, 2],
  'magnet-collapse': [2, 4, 0.19, 0],
};

/** Resolve effective 4-channel interned color indices for a particle (handles smoke/coin/charcoal/card-shard nuances). */
function resolveShapeColorIndices(
  shapeId: number,
  variant: number,
  priIdx: number,
  secIdx: number,
  corIdx: number,
  inkIdx: number,
  out: { pri: number; sec: number; cor: number; ink: number },
): void {
  if (shapeId === SHAPE_ID_SMOKE) {
    out.pri = COLOR_ID_SMOKE_TOP;
    out.sec = COLOR_ID_SMOKE_BACK;
    out.cor = COLOR_ID_CORE;
    out.ink = COLOR_ID_SMOKE_INK;
    return;
  }
  if (shapeId === SHAPE_ID_COIN) {
    out.pri = COLOR_ID_COIN_FACE;
    out.sec = COLOR_ID_COIN_RIM;
    out.cor = COLOR_ID_CORE;
    out.ink = COLOR_ID_PAPER_CUT;
    return;
  }
  if (shapeId === SHAPE_ID_SHARD && COLOR_IS_DARK_CHARCOAL[priIdx] === 1) {
    out.pri = (variant & 1) === 0 ? COLOR_ID_AMBER_A : COLOR_ID_AMBER_B;
    out.sec = secIdx;
    out.cor = corIdx;
    out.ink = inkIdx;
    return;
  }
  if (shapeId === CARD_SHARD_SHAPE_ID) {
    out.pri = priIdx;
    out.sec = (variant % 5) === 3 ? COLOR_ID_CARD_SOOT : secIdx;
    out.cor = COLOR_ID_CORE;
    out.ink = COLOR_ID_PAPER_CUT;
    return;
  }
  out.pri = priIdx;
  out.sec = secIdx;
  out.cor = corIdx;
  out.ink = inkIdx;
}

/** Evaluate tactile 3D paper-flip transform (`rot, sx, sy, flipCos`) into `out` (zero allocations). */
function computePaperFlipTransform(
  flipMode: number,
  shapeId: number,
  rotation: number,
  phase: number,
  vx: number,
  vy: number,
  t: number,
  out: { rot: number; sx: number; sy: number; flipCos: number },
  /** True when `step()` already keeps `rotation` pointed along the flight (pooled, non-homing particles). */
  headingInRotation = false,
): void {
  switch (flipMode) {
    case FLIP_COIN_X: {
      const c = Math.cos(phase);
      out.rot = rotation * 0.25;
      out.sx = Math.max(0.24, Math.abs(c));
      out.sy = 1;
      out.flipCos = c;
      break;
    }
    case FLIP_FLUTTER_ROCK: {
      const c = Math.cos(phase * 0.72);
      out.rot = rotation + Math.sin(phase * 0.85) * 0.34;
      out.sx = 1;
      out.sy = 0.56 + 0.44 * Math.abs(c);
      out.flipCos = c;
      break;
    }
    case FLIP_BANK_ALIGN: {
      const c = Math.cos(phase * 0.55);
      const spSq = vx * vx + vy * vy;
      const baseAng = !headingInRotation && spSq > 25 ? Math.atan2(vy, vx) : rotation;
      const orientOff = shapeId === SHAPE_ID_EMBER || shapeId === SHAPE_ID_FLAME_TONGUE ? Math.PI * 0.5 : 0;
      out.rot = baseAng + orientOff;
      out.sx = shapeId === SHAPE_ID_TAR_BLOB ? 1 + Math.min(0.85, Math.sqrt(spSq) / 360) : 1;
      out.sy = 0.72 + 0.28 * Math.abs(c);
      out.flipCos = c;
      break;
    }
    case FLIP_SPIN_FLAT: {
      out.rot = rotation;
      out.sx = 1;
      out.sy = 1;
      out.flipCos = 1;
      break;
    }
    case FLIP_BREATHE_POP: {
      const swell = shapeId === SHAPE_ID_SMOKE ? 0.78 + t * 0.62 : 0.84 + 0.22 * Math.sin(t * Math.PI);
      out.rot = rotation * 0.35;
      out.sx = swell;
      out.sy = swell;
      out.flipCos = 1;
      break;
    }
    default: { // FLIP_TUMBLE_Y
      const c = Math.cos(shapeId === CARD_SHARD_SHAPE_ID ? phase * 0.6 : phase);
      out.rot = rotation;
      out.sx = 1;
      out.sy = shapeId === CARD_SHARD_SHAPE_ID ? 0.72 + 0.28 * Math.abs(c) : Math.max(0.28, Math.abs(c));
      out.flipCos = c;
      break;
    }
  }
}

// ─── Main Engine ─────────────────────────────────────────────────────────────

export class DopamineParticleEngine {
  private readonly pool = new SoaParticlePool(SOA_CAPACITY);
  private readonly collisionGrid = new PaperCollisionGrid();
  private pendingBursts: PendingBurst[] = [];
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
  private pendingAllyImpactsBuf: LiveAllyImpactSpec[] = [];
  private viewportW = 0;
  private viewportH = 0;
  private boardTopY: number | null = null;
  private edgeBounceEnabled = false;
  private manualMaxParticles: number | null = null;
  private softwareFallbackCap: number | null = null;
  private activeParticleCap = MAX_LIVE_PARTICLES;

  // Zero-alloc live performance telemetry counters
  private peakParticles = 0;
  private totalCollisions = 0;
  private totalBounces = 0;
  private readonly metricsOut: EnginePerfMetrics = { liveParticles: 0, peakParticles: 0, collisions: 0, bounces: 0 };

  public setViewport(width: number, height: number): void {
    this.viewportW = Number.isFinite(width) && width > 0 ? width : 0;
    this.viewportH = Number.isFinite(height) && height > 0 ? height : 0;
  }

  public setEdgeBounce(enabled: boolean): void {
    this.edgeBounceEnabled = Boolean(enabled);
  }

  /**
   * Optional soft mega-swarm cap for software Canvas2D fallback (ultra-old no-WebGL2 devices),
   * keeping hardware WebGL2 & benchmarks at the full 1,600-particle colliding swarm while
   * keeping Skia software rasterization smoothly at 60 FPS.
   */
  public setSoftwareFallbackCap(cap: number | null): void {
    this.softwareFallbackCap = cap !== null && Number.isFinite(cap) && cap > 0
      ? Math.max(MAX_LIVE_PARTICLES, Math.min(SOA_CAPACITY, Math.round(cap)))
      : null;
    if (this.softwareFallbackCap !== null && this.activeParticleCap > this.softwareFallbackCap) {
      this.activeParticleCap = this.softwareFallbackCap;
      this.pool.enforceCap(this.activeParticleCap);
    }
  }

  /** Optional manual override for max simultaneous live particles (clamped to `[1, SOA_CAPACITY]`). */
  public setMaxParticles(limit: number | null): void {
    if (limit === null || !Number.isFinite(limit) || limit <= 0) {
      this.manualMaxParticles = null;
      this.activeParticleCap = MAX_LIVE_PARTICLES;
    } else {
      const clamped = Math.max(1, Math.min(SOA_CAPACITY, Math.round(limit)));
      this.manualMaxParticles = clamped;
      this.activeParticleCap = clamped;
    }
  }

  public resetPerfMetrics(): void {
    this.peakParticles = this.pool.count;
    this.totalCollisions = 0;
    this.totalBounces = 0;
  }

  public getPerfMetrics(): EnginePerfMetrics {
    this.metricsOut.liveParticles = this.pool.count;
    this.metricsOut.peakParticles = this.peakParticles;
    this.metricsOut.collisions = this.totalCollisions;
    this.metricsOut.bounces = this.totalBounces;
    return this.metricsOut;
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
        shape, x: startPt.x, y: startPt.y, vx: 0, vy: 0, gravity: 0, drag: 1, size,
        rotation: rng() * Math.PI * 2, spin: (rng() * 2 - 1) * spinRange,
        phase: rng() * Math.PI * 2, phaseSpeed: 9 + rng() * 8,
        ageMs: 0, ttlMs: delayMs + flightMs,
        color: palette[i % palette.length], secondaryColor: profile.secondaryColor, coreColor, inkColor,
        variant: Math.floor(rng() * 6), swirlCenterX: startPt.x, swirlCenterY: startPt.y, swirlPull: 0,
        kind: 'homing', allyOrigin: startPt, allyControl: ctrlPt, allyTarget: endPt,
        stageTopY, stageBottomY, delayMs, flightMs,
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
        shape,
        x: spec.target.x + Math.cos(angle) * 2,
        y: clamp(spec.target.y + Math.sin(angle) * 2, spec.stageTopY + 3, spec.stageBottomY - 3),
        vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, gravity: 35, drag: 0.86, size,
        rotation: rng() * Math.PI * 2, spin: (rng() * 2 - 1) * spec.spinSpeed,
        phase: rng() * Math.PI * 2, phaseSpeed: 9 + rng() * 8,
        ageMs: 0, ttlMs, color: spec.palette[i % spec.palette.length], secondaryColor: spec.secondaryColor,
        coreColor: spec.coreColor, inkColor: spec.inkColor, variant: Math.floor(rng() * 6),
        swirlCenterX: spec.target.x, swirlCenterY: spec.target.y, swirlPull: 0, kind: 'impact',
        stageTopY: spec.stageTopY, stageBottomY: spec.stageBottomY,
      });
    }
    if (this.allySparks.length > CAPS.allyParticles) {
      this.allySparks.splice(0, this.allySparks.length - CAPS.allyParticles);
    }
  }

  public clear(): void {
    this.pendingBursts.length = 0;
    this.pool.clear();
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
    if (this.manualMaxParticles === null) this.activeParticleCap = MAX_LIVE_PARTICLES;
  }

  private hasLiveVisuals(): boolean {
    return (
      this.pool.count > 0 || this.signatures.length > 0 || this.tethers.length > 0 ||
      this.triads.length > 0 || this.speedLines.length > 0 || this.prismPulses.length > 0 ||
      this.impactRings.length > 0 || this.allyParticles.length > 0 || this.allyImpacts.length > 0 ||
      this.allySparks.length > 0
    );
  }

  /** True when the low-count 2D overlay canvas has vector signatures/tethers/trails to draw. */
  public hasOverlay2DVisuals(): boolean {
    if (
      this.signatures.length > 0 || this.tethers.length > 0 || this.triads.length > 0 ||
      this.speedLines.length > 0 || this.prismPulses.length > 0 ||
      this.allyParticles.length > 0 || this.allyImpacts.length > 0
    ) {
      return true;
    }
    const n = this.pool.count;
    const kinds = this.pool.kind;
    for (let i = 0; i < n; i++) {
      if (kinds[i] === KIND_HOMING) return true;
    }
    return false;
  }

  public isIdle(): boolean { return this.pendingBursts.length === 0 && !this.hasLiveVisuals(); }

  public getStats(): EngineStats {
    return {
      pendingBursts: this.pendingBursts.length,
      particles: this.pool.count,
      signatures: this.signatures.length,
      tethers: this.tethers.length,
      triads: this.triads.length,
      speedLines: this.speedLines.length,
      prismPulses: this.prismPulses.length,
    };
  }

  /** Reconstruct a read-only `LiveParticle` snapshot from SoA slot `i` (only used by tests/inspectors). */
  private snapshotSlot(i: number): LiveParticle {
    const p = this.pool;
    const kindCode = p.kind[i];
    const kind = KIND_NAME[kindCode] ?? 'burst';
    const base: LiveParticle = {
      shape: SHAPE_BY_ID[p.shapeId[i]] ?? 'shard',
      x: p.x[i], y: p.y[i], vx: p.vx[i], vy: p.vy[i],
      gravity: p.gravity[i], drag: p.drag[i], size: p.size[i],
      rotation: p.rotation[i], spin: p.spin[i], phase: p.phase[i], phaseSpeed: p.phaseSpeed[i],
      ageMs: p.ageMs[i], ttlMs: p.ttlMs[i],
      color: COLOR_STRINGS[p.colorIdx[i]] ?? DEFAULT_CORE,
      secondaryColor: COLOR_STRINGS[p.secondaryColorIdx[i]] ?? DEFAULT_CORE,
      coreColor: COLOR_STRINGS[p.coreColorIdx[i]] ?? DEFAULT_CORE,
      inkColor: COLOR_STRINGS[p.inkColorIdx[i]] ?? DEFAULT_INK,
      variant: p.variant[i],
      swirlCenterX: p.originX[i], swirlCenterY: p.originY[i], swirlPull: p.swirlPull[i],
      kind,
    };
    if (p.streakWeight[i] > 0) base.streakWeight = p.streakWeight[i];
    if (p.bouncesLeft[i] > 0 || (p.flags[i] & FLAG_EDGE_BOUNCE) !== 0) base.bouncesLeft = p.bouncesLeft[i];
    if ((p.flags[i] & FLAG_SUPPRESS_HUD_CROSS) !== 0) base.suppressHudCross = true;
    if (kindCode === KIND_HOMING) {
      base.homing = {
        origin: { x: p.originX[i], y: p.originY[i] },
        scatterApex: { x: p.hApexX[i], y: p.hApexY[i] },
        control: { x: p.hCtrlX[i], y: p.hCtrlY[i] },
        target: { x: p.hTargetX[i], y: p.hTargetY[i] },
        scatterRatio: p.hScatterRatio[i],
        triggersImpactBurst: (p.flags[i] & FLAG_HOMING_TRIGGERS_IMPACT) !== 0,
        ...(p.impactSpecs[i] ? { impactSpec: p.impactSpecs[i] } : {}),
      };
    }
    return base;
  }

  public getParticles(): readonly LiveParticle[] {
    const out: LiveParticle[] = new Array(this.pool.count);
    for (let i = 0; i < this.pool.count; i++) out[i] = this.snapshotSlot(i);
    return out;
  }

  private getParticlesByKind(kindCode: number): LiveParticle[] {
    const out: LiveParticle[] = [];
    const kinds = this.pool.kind;
    for (let i = 0; i < this.pool.count; i++) {
      if (kinds[i] === kindCode) out.push(this.snapshotSlot(i));
    }
    return out;
  }

  public getHomingParticles(): LiveParticle[] { return this.getParticlesByKind(KIND_HOMING); }
  public getImpactParticles(): LiveParticle[] { return this.getParticlesByKind(KIND_IMPACT); }
  public getCardShardParticles(): LiveParticle[] { return this.getParticlesByKind(KIND_CARD_SHARD); }
  public getImpactRings(): readonly LiveEnemyImpactRing[] { return this.impactRings; }
  public getAllyParticles(): readonly LiveAllyVolleyParticle[] { return this.allyParticles; }
  public getAllyImpacts(): readonly LiveAllyImpactFlash[] { return this.allyImpacts; }
  public getAllySparks(): readonly LiveParticle[] { return this.allySparks; }

  // ─── Zero-Allocation Physics & Collision Step ─────────────────────────────

  public step(rawDtMs: number): void {
    const dtMs = Number.isFinite(rawDtMs) ? Math.max(0, rawDtMs) : 0;
    const pool = this.pool;

    if (dtMs > 0) {
      const dtSec = dtMs * 0.001;
      const dtFrames = dtSec * 60;
      const fast60 = dtFrames > 0.98 && dtFrames < 1.02;
      // "Per 60 Hz frame" factors as real time, so 0.1x bullet-time flies the same path as full speed, only slower
      const k85 = Math.pow(0.85, dtFrames);
      const k86 = Math.pow(0.86, dtFrames);
      const k88 = Math.pow(0.88, dtFrames);
      const k90 = Math.pow(0.9, dtFrames);
      const k94 = Math.pow(0.94, dtFrames);
      const k96 = Math.pow(0.96, dtFrames);
      const bankEase = 1 - Math.exp(-BANK_TURN_RATE * dtSec);
      let dampDrag = -1;
      let damp = 1;
      const pendingImpacts = this.pendingImpactsBuf;
      pendingImpacts.length = 0;
      let popCount = 0;

      const px = pool.x; const py = pool.y;
      const pvx = pool.vx; const pvy = pool.vy;
      const pGrav = pool.gravity; const pDrag = pool.drag;
      const pRot = pool.rotation; const pSpin = pool.spin;
      const pPhase = pool.phase; const pPhaseSpeed = pool.phaseSpeed;
      const pAge = pool.ageMs; const pTtl = pool.ttlMs; const pDelay = pool.delayMs;
      const pKind = pool.kind; const pPath = pool.pathId;
      const pFlags = pool.flags; const pOriginX = pool.originX; const pOriginY = pool.originY;
      const pSwirl = pool.swirlPull; const pParam = pool.pathParam;
      const pFlutterAmp = pool.flutterAmp; const pFlutterFreq = pool.flutterFreq;
      const pLift = pool.liftHeight; const pZig = pool.zigBucket;
      const pKnock = pool.knockCooldownMs; const pFlip = pool.flipMode;

      for (let i = pool.count - 1; i >= 0; i--) {
        // Wave-staggered delayed emission inside SoA
        if (pDelay[i] > 0) {
          pDelay[i] -= dtMs;
          continue;
        }

        const age = pAge[i] + dtMs;
        pAge[i] = age;
        const ttl = pTtl[i];

        if (age >= ttl) {
          if ((pFlags[i] & FLAG_HOMING_TRIGGERS_IMPACT) !== 0 && pool.impactSpecs[i]) {
            pendingImpacts.push(pool.impactSpecs[i]!);
          }
          pool.swapPop(i);
          continue;
        }

        // Homing Bezier flight path
        if (pKind[i] === KIND_HOMING) {
          sampleHomingSoaInto(pool, i, age / ttl, ttl * 0.001, SCRATCH_HOMING_STEP);
          px[i] = SCRATCH_HOMING_STEP.x;
          py[i] = SCRATCH_HOMING_STEP.y;
          pvx[i] = SCRATCH_HOMING_STEP.vx;
          pvy[i] = SCRATCH_HOMING_STEP.vy;
          pRot[i] += pSpin[i] * dtSec;
          pPhase[i] += pPhaseSpeed[i] * dtSec;
          continue;
        }

        const u = age / ttl;
        let x = px[i]; let y = py[i];
        let vx = pvx[i]; let vy = pvy[i];
        const grav = pGrav[i];
        const drag = pDrag[i];
        const path = pPath[i];
        const phase = pPhase[i] + pPhaseSpeed[i] * dtSec;
        pPhase[i] = phase;

        // Swirl pull (legacy + twin-spiral + vortex-orbit)
        const swirl = pSwirl[i];
        if (swirl !== 0) {
          const dx = pOriginX[i] - x;
          const dy = pOriginY[i] - y;
          const inv = 1 / (Math.hypot(dx, dy) || 1);
          vx += (dx * inv * swirl - dy * inv * swirl * 0.72) * dtSec;
          vy += (dy * inv * swirl + dx * inv * swirl * 0.72) * dtSec;
        }

        // 16 Aerodynamic Paper-in-Air Flight Paths (compact integer switch)
        if (drag !== dampDrag) { // neighbours in the pool share a burst, so this is one pow per burst
          dampDrag = drag;
          damp = fast60 ? drag : Math.pow(drag, dtFrames);
        }
        if (pKnock[i] > 0) pKnock[i] -= dtMs;
        switch (path) {
          case PATH_PAPER_GLIDE: {
            vx *= damp;
            const lift = Math.min(Math.abs(grav) * 0.84, Math.abs(vx) * 0.62);
            vy = vy * damp + (grav - lift) * dtSec;
            x += vx * dtSec;
            y += vy * dtSec + Math.sin(phase * 0.8) * pFlutterAmp[i] * 0.35 * dtSec;
            break;
          }
          case PATH_LEAF_FLUTTER: {
            vx *= damp;
            vy = vy * damp + grav * 0.72 * dtSec;
            if (vy > 135) vy = 135 + (vy - 135) * k85;
            const fAmp = pFlutterAmp[i] + 54;
            x += (vx + Math.cos(phase * 0.65) * fAmp) * dtSec;
            y += (vy + Math.sin(phase * 1.3) * 26) * dtSec;
            break;
          }
          case PATH_CORKSCREW_HELIX: {
            vx *= damp;
            vy = vy * damp + grav * dtSec;
            const sp = Math.hypot(vx, vy) || 1;
            const perpX = -vy / sp;
            const perpY = vx / sp;
            const amp = (pFlutterAmp[i] + 150) * (pParam[i] || 1) * Math.sin(phase * 1.35);
            x += (vx + perpX * amp) * dtSec;
            y += (vy + perpY * amp) * dtSec;
            break;
          }
          case PATH_BOOMERANG_ARC: {
            if (u < 0.42) {
              vx *= damp;
              vy = vy * damp + grav * 0.3 * dtSec;
            } else {
              const rx = pOriginX[i] - x;
              const ry = pOriginY[i] - y;
              const dist = Math.hypot(rx, ry) || 1;
              const pull = 780 * dtSec;
              const curve = (pParam[i] || 1) * 240 * dtSec;
              vx = vx * k94 + (rx / dist) * pull - (ry / dist) * curve;
              vy = vy * k94 + (ry / dist) * pull + (rx / dist) * curve;
            }
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_WHIP_SNAP: {
            if (u < 0.16) {
              vx *= k88;
              vy *= k88;
            } else if ((pFlags[i] & FLAG_WHIP_CRACKED) === 0) {
              pFlags[i] |= FLAG_WHIP_CRACKED;
              vx *= 2.15;
              vy *= 2.15;
            } else {
              vx *= damp;
              vy = vy * damp + grav * dtSec;
            }
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_VORTEX_ORBIT: {
            if (swirl === 0) {
              const dx = pOriginX[i] - x;
              const dy = pOriginY[i] - y;
              const inv = 1 / (Math.hypot(dx, dy) || 1);
              const dir = pParam[i] < 0 ? -1 : 1;
              vx += (dx * inv * 440 - dy * inv * 320 * dir) * dtSec;
              vy += (dy * inv * 440 + dx * inv * 320 * dir) * dtSec;
            }
            vx *= damp;
            vy = vy * damp + grav * 0.5 * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_IMPLODE_SNAP: {
            if (u < 0.24) {
              const dx = pOriginX[i] - x;
              const dy = pOriginY[i] - y;
              vx = vx * k90 + dx * 5.2 * dtSec;
              vy = vy * k90 + dy * 5.2 * dtSec;
            } else if ((pFlags[i] & FLAG_REFRACTED) === 0) {
              pFlags[i] |= FLAG_REFRACTED;
              const ang = pParam[i];
              const burstSp = Math.max(220, Math.hypot(vx, vy) * 2.15);
              vx = Math.cos(ang) * burstSp;
              vy = Math.sin(ang) * burstSp;
            } else {
              vx *= damp;
              vy = vy * damp + grav * dtSec;
            }
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_ZIGZAG_JOLT: {
            const bucket = (age / 55) | 0;
            if (bucket !== pZig[i]) {
              pZig[i] = bucket;
              const sign = ((bucket & 1) === 0 ? 1 : -1) * (pParam[i] < 0 ? -1 : 1);
              const ca = Math.cos(sign * 0.58);
              const sa = Math.sin(sign * 0.58);
              const nvx = vx * ca - vy * sa;
              const nvy = vx * sa + vy * ca;
              vx = nvx; vy = nvy;
            }
            vx *= damp;
            vy = vy * damp + grav * 0.4 * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_BUOYANT_DRIFT: {
            vx = vx * damp + Math.sin(phase * 0.8) * (pFlutterAmp[i] + 75) * dtSec;
            vy = vy * damp + (grav - 110) * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_RUBBER_HOP: {
            vx *= Math.max(damp, k96);
            vy = vy * Math.max(damp, k96) + (grav + 180) * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_STALL_DROP: {
            if (u < 0.28) {
              vx *= damp;
              vy = vy * damp + grav * 0.4 * dtSec;
            } else if (u < 0.46) {
              vx *= k86;
              vy *= k86;
              x += Math.sin(phase * 1.9) * (pFlutterAmp[i] + 38) * dtSec;
            } else {
              vx *= damp;
              vy = vy * damp + (grav + 280) * dtSec;
            }
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_PENDULUM_SWAY: {
            vx = vx * damp + Math.cos(phase * 0.9) * 260 * (pParam[i] || 1) * dtSec;
            vy = vy * damp + (grav * 0.8 + Math.sin(phase * 1.8) * 90) * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_PULSE_ACCORDION: {
            const pulse = 1 + Math.sin(phase * 1.45) * 0.14 * dtFrames;
            vx = clamp(vx * damp * pulse, -1400, 1400);
            vy = clamp(vy * damp * pulse + grav * dtSec, -1400, 1400);
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_PRISM_REFRACT: {
            if (u >= 0.3 && (pFlags[i] & FLAG_REFRACTED) === 0) {
              pFlags[i] |= FLAG_REFRACTED;
              const ang = pParam[i] !== 0 ? pParam[i] : 0.44;
              const ca = Math.cos(ang);
              const sa = Math.sin(ang);
              const nvx = vx * ca - vy * sa;
              const nvy = vx * sa + vy * ca;
              vx = nvx * 1.08;
              vy = nvy * 1.08;
            } else {
              vx *= damp;
              vy = vy * damp + grav * dtSec;
            }
            x += vx * dtSec;
            y += vy * dtSec;
            break;
          }
          case PATH_FIREWORK_SPLIT:
          case PATH_BALLISTIC_TUMBLE:
          default: {
            vx *= damp;
            vy = vy * damp + grav * dtSec;
            x += vx * dtSec;
            y += vy * dtSec;
            const fAmp = pFlutterAmp[i];
            if (fAmp > 0) {
              x += Math.sin(phase * (pFlutterFreq[i] * 0.1)) * fAmp * 0.55 * dtSec;
            }
            break;
          }
        }

        px[i] = x; py[i] = y;
        pvx[i] = vx; pvy[i] = vy;
        if (pFlip[i] === FLIP_BANK_ALIGN) {
          // Nose follows the flight, but banks into a knock over ~3 frames instead of snapping to it
          if (vx * vx + vy * vy > 25) {
            const heading = Math.atan2(vy, vx);
            const turn = heading - pRot[i];
            pRot[i] = age <= dtMs ? heading : pRot[i] + Math.atan2(Math.sin(turn), Math.cos(turn)) * bankEase;
          }
        } else {
          pRot[i] += pSpin[i] * dtSec;
        }

        // Smooth dynamic paper lift height (arc loft + recovery after wall bounce)
        const targetLift = 1.0 + Math.sin(u * Math.PI) * 0.45;
        pLift[i] += (targetLift - pLift[i]) * Math.min(1, dtSec * 8);

        // Queue secondary mid-air paper pop at ~42% TTL
        if ((pFlags[i] & FLAG_SECONDARY_POP) !== 0 && u >= 0.42) {
          pFlags[i] &= ~FLAG_SECONDARY_POP;
          if (popCount < SCRATCH_SECONDARY_POPS.length) {
            SCRATCH_SECONDARY_POPS[popCount] = i;
            popCount += 1;
          }
        }
      }

      // Trigger queued secondary mid-air micro paper bursts
      if (popCount > 0) {
        for (let k = 0; k < popCount; k++) {
          this.spawnSecondaryPop(SCRATCH_SECONDARY_POPS[k]);
        }
      }

      // O(N) flat TypedArray paper-to-paper collision resolution (BEFORE wall bounce so bounds hold strictly!)
      if (pool.count >= 2) {
        this.totalCollisions += this.collisionGrid.resolveCollisions(pool, dtMs);
      }

      // 4-wall viewport bounce pass (guarantees every bouncing particle stays strictly inside [0, W] x [0, H])
      if (this.viewportW > 0 && this.viewportH > 0) {
        const vw = this.viewportW;
        const vh = this.viewportH;
        const bounces = pool.bouncesLeft;
        for (let i = 0; i < pool.count; i++) {
          if (bounces[i] > 0 && pDelay[i] <= 0 && pKind[i] !== KIND_HOMING) {
            if (applyViewportBounce(pool, i, vw, vh)) this.totalBounces += 1;
          }
        }
      }

      // Advance low-count timed overlays
      this.advanceTimedList(this.signatures, dtMs);
      this.advanceTimedList(this.tethers, dtMs);
      this.advanceTimedList(this.triads, dtMs);
      this.advanceTimedList(this.speedLines, dtMs);
      this.advanceTimedList(this.prismPulses, dtMs);
      this.advanceTimedList(this.impactRings, dtMs);
      this.advanceTimedList(this.allyImpacts, dtMs);

      const pendingAllyImpacts = this.pendingAllyImpactsBuf;
      pendingAllyImpacts.length = 0;
      for (let i = this.allyParticles.length - 1; i >= 0; i--) {
        const ap = this.allyParticles[i];
        ap.ageMs += dtMs;
        if (ap.ageMs >= ap.ttlMs) {
          if (ap.allyImpactSpec) pendingAllyImpacts.push(ap.allyImpactSpec);
          swapPop(this.allyParticles, i);
          continue;
        }
        if (ap.ageMs > ap.delayMs) {
          const u = clamp((ap.ageMs - ap.delayMs) / Math.max(1, ap.flightMs), 0, 1);
          sampleQuadInto(ap.allyOrigin.x, ap.allyOrigin.y, ap.allyControl.x, ap.allyControl.y, ap.allyTarget.x, ap.allyTarget.y, Math.pow(u, 1.32), SCRATCH_PT_A);
          ap.x = SCRATCH_PT_A.x;
          ap.y = clamp(SCRATCH_PT_A.y, ap.stageTopY + 3, ap.stageBottomY - 4);
          ap.rotation += ap.spin * dtSec;
          ap.phase += ap.phaseSpeed * dtSec;
        }
      }

      for (let i = this.allySparks.length - 1; i >= 0; i--) {
        const s = this.allySparks[i];
        s.ageMs += dtMs;
        if (s.ageMs >= s.ttlMs) { swapPop(this.allySparks, i); continue; }
        const damping = fast60 ? s.drag : Math.pow(s.drag, dtFrames);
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

    if (pool.count > this.peakParticles) this.peakParticles = pool.count;
    if (pool.count === 0 && this.manualMaxParticles === null) {
      this.activeParticleCap = MAX_LIVE_PARTICLES;
    }
  }

  private spawnSecondaryPop(parentIdx: number): void {
    const p = this.pool;
    if (parentIdx < 0 || parentIdx >= p.count) return;
    if (p.count + 3 > this.activeParticleCap) return;

    const px = p.x[parentIdx];
    const py = p.y[parentIdx];
    const pvx = p.vx[parentIdx] * 0.4;
    const pvy = p.vy[parentIdx] * 0.4;
    const remTtl = Math.max(110, Math.min(340, (p.ttlMs[parentIdx] - p.ageMs[parentIdx]) * 0.85));
    const childSize = Math.max(3.5, p.size[parentIdx] * 0.62);
    const parentFlags = p.flags[parentIdx] & (FLAG_EDGE_BOUNCE | FLAG_COLLIDABLE);

    for (let k = 0; k < 3; k++) {
      const ang = (k / 3) * Math.PI * 2 + p.rotation[parentIdx];
      const sp = 115 + k * 32;
      const idx = p.allocSlot();
      p.x[idx] = px;
      p.y[idx] = py;
      p.vx[idx] = pvx + Math.cos(ang) * sp;
      p.vy[idx] = pvy + Math.sin(ang) * sp;
      p.gravity[idx] = p.gravity[parentIdx] * 0.8;
      p.drag[idx] = 0.93;
      p.size[idx] = childSize;
      p.restitution[idx] = p.restitution[parentIdx];
      p.rotation[idx] = ang;
      p.spin[idx] = (k % 2 === 0 ? 1 : -1) * 9.5;
      p.phase[idx] = k * 2.1;
      p.phaseSpeed[idx] = 14;
      p.flutterAmp[idx] = p.flutterAmp[parentIdx] + 14;
      p.flutterFreq[idx] = 12;
      p.ageMs[idx] = 0;
      p.ttlMs[idx] = remTtl;
      p.delayMs[idx] = 0;
      p.streakWeight[idx] = p.streakWeight[parentIdx] * 0.5;
      p.originX[idx] = px;
      p.originY[idx] = py;
      p.swirlPull[idx] = 0;
      p.pathParam[idx] = 0;
      p.liftHeight[idx] = p.liftHeight[parentIdx];
      p.shapeId[idx] = p.shapeId[parentIdx];
      p.variant[idx] = (p.variant[parentIdx] + k + 1) % 6;
      p.kind[idx] = KIND_BURST;
      p.pathId[idx] = PATH_BALLISTIC_TUMBLE;
      p.flipMode[idx] = p.flipMode[parentIdx];
      p.bouncesLeft[idx] = p.bouncesLeft[parentIdx] > 0 ? Math.min(2, p.bouncesLeft[parentIdx]) : 0;
      p.flags[idx] = parentFlags;
      p.zigBucket[idx] = 0;
      p.colorIdx[idx] = p.colorIdx[parentIdx];
      p.secondaryColorIdx[idx] = p.secondaryColorIdx[parentIdx];
      p.coreColorIdx[idx] = p.coreColorIdx[parentIdx];
      p.inkColorIdx[idx] = p.inkColorIdx[parentIdx];
    }
  }

  private advanceTimedList<T extends { ageMs: number; ttlMs: number }>(list: T[], dtMs: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].ageMs += dtMs;
      if (list[i].ageMs >= list[i].ttlMs) swapPop(list, i);
    }
  }

  // ─── Burst Spawners (Direct Into Flat SoA Pool) ───────────────────────────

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

    // Mega-damage (>50k -> 1,000,000+ DMG) unlocks massive colliding paper swarm!
    const megaExtra = dmg > MEGA_DAMAGE_THRESHOLD ? clamp(Math.log10(dmg / MEGA_DAMAGE_THRESHOLD), 0, 1.35) : 0;
    const megaCountBoost = megaExtra > 0 ? 1 + megaExtra * 3.8 : 1;
    if (this.manualMaxParticles === null && megaExtra > 0) {
      const maxCap = this.softwareFallbackCap ?? MAX_MEGA_LIVE_PARTICLES;
      const targetCap = Math.min(
        maxCap,
        Math.round(MAX_LIVE_PARTICLES + Math.min(1, megaExtra / 1.2) * (maxCap - MAX_LIVE_PARTICLES)),
      );
      if (targetCap > this.activeParticleCap) this.activeParticleCap = targetCap;
    }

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
      const baseSigTtl = Math.min(1400, Math.round(clamp(Math.round(350 + payload.bigTier * 24), 260, 480) * Math.min(1.8, ttlMult)));
      const rawSigTtl = profile.signature === 'chain-harpoon' ? Math.max(baseSigTtl, 440) : baseSigTtl;
      const cappedSigTtl = typeof payload.signatureTtlMs === 'number' && Number.isFinite(payload.signatureTtlMs) && payload.signatureTtlMs > 0
        ? Math.min(rawSigTtl, payload.signatureTtlMs)
        : rawSigTtl;
      const sigIntensity = profile.signature === 'inferno-wave'
        ? clamp(intensity * (0.94 + Math.min(0.88, Math.max(0, distMult - 1) * 0.42)), 0.72, 2.45)
        : clamp(intensity * (1 + Math.min(0.28, Math.max(0, distMult - 1) * 0.14)), 0.6, 2.0);
      pushCapped(this.signatures, {
        kind: profile.signature,
        slotRects: effectiveRects.slice(0, 12),
        boardRect: payload.boardRect,
        primaryColor: profile.primaryColor,
        secondaryColor: profile.secondaryColor,
        coreColor,
        inkColor,
        slashAngleRad: ((profile.slashAngleDeg ?? -35) * Math.PI) / 180,
        intensity: sigIntensity,
        isRainbow,
        ...(payload.bridgeFrom ? { bridgeFrom: payload.bridgeFrom } : {}),
        ...(payload.isWildfireFinale ? { isWildfireFinale: true } : {}),
        ...(isZeroDamageSpawn && profile.signature === 'inferno-wave' ? { isIgnitionSpark: true } : {}),
        seed: (payload.seed ^ 0x9e3779b9) >>> 0,
        ageMs: 0,
        ttlMs: isZeroDamageSpawn ? Math.min(cappedSigTtl, 180) : cappedSigTtl,
      }, CAPS.signatures);
    }

    // 2. Lead Set Triad Resonance Web
    if (payload.isLeadSet && payload.slotRects.length >= 2) {
      const pts: Point[] = new Array(payload.slotRects.length);
      let cx = 0; let cy = 0;
      for (let i = 0; i < payload.slotRects.length; i++) {
        const r = payload.slotRects[i];
        const rx = r.x + r.w * 0.5; const ry = r.y + r.h * 0.5;
        pts[i] = { x: rx, y: ry };
        cx += rx; cy += ry;
      }
      pushCapped(this.triads, {
        points: pts,
        centroid: { x: cx / pts.length, y: cy / pts.length },
        primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, coreColor, inkColor,
        isRainbow, seed: (payload.seed ^ 0x7f4a7c15) >>> 0, ageMs: 0, ttlMs: 360,
      }, CAPS.triads);
    }

    // 3. Belt-to-Board Causal Weapon Tethers
    if (payload.sourcePoint && payload.slotRects.length > 0) {
      const targetCount = Math.min(4, payload.slotRects.length);
      const tetherTtl = clamp(245 + payload.bigTier * 5, 235, 260);
      const rawFrom = payload.sourcePoint;
      const isBombFuse = profile.signature === 'blast-crater' && !payload.isLeadSet && !payload.isFoeOrSour;
      const isWildfireSpark = profile.signature === 'inferno-wave' && !payload.isLeadSet && !payload.isFoeOrSour;
      const suppressRender = Boolean(payload.isLeadSet) || isZeroDamageSpawn;
      const clampedFrom: Point = isBombFuse
        ? { x: rawFrom.x + 2, y: rawFrom.y - 4 }
        : payload.boardRect && rawFrom.y < payload.boardRect.y - 115
          ? { x: rawFrom.x, y: payload.boardRect.y - 92 }
          : rawFrom;
      for (let i = 0; i < targetCount; i++) {
        const tr = payload.slotRects[i];
        const dest: Point = { x: tr.x + tr.w * 0.5, y: tr.y + tr.h * 0.5 };
        const bendSign = isBombFuse ? -1 : (i & 1) === 0 ? 1 : -1;
        const bendMag = isBombFuse ? clamp(Math.hypot(dest.x - clampedFrom.x, dest.y - clampedFrom.y) * 0.14, 18, 36) : 24 + rng() * 22;
        this.tethers.push({
          style: profile.tether, from: clampedFrom, to: dest,
          primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor, coreColor, inkColor,
          bend: bendSign * bendMag, seed: (payload.seed + Math.imul(i + 1, 0x45d9f3b)) >>> 0,
          ageMs: 0, ttlMs: tetherTtl, indexInBurst: i, isBombFuse, isWildfireSpark, suppressRender,
        });
      }
      if (this.tethers.length > CAPS.tethers) this.tethers.splice(0, this.tethers.length - CAPS.tethers);
    }

    // 4. Chain Fever & High-Damage Escalation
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

    // 5. Weapon particles (SoA TypedArray batch spawn)
    this.spawnParticles(effectiveRects, profile, isRainbow, intensity, payload.bigTier, distMult, ttlMult, countMult, megaCountBoost, maxBurstTtl, streakWeight, bounceAll, megaExtra > 0, rng);

    // 5.5. Flying torn card shards on non-foe dominant slot bursts
    if (!payload.isFoeOrSour && payload.slotRects.length > 0 && payload.isDominantOnSlot !== false) {
      this.spawnCardShards(payload.slotRects, profile, payload.cardDestruction ?? profile.destruction, isRainbow, dmg, distMult, ttlMult, maxBurstTtl, streakWeight, bounceAll, megaExtra > 0, (payload.seed ^ 0x3b8a2f71) >>> 0);
      if (payload.isFinishingBlow) this.launchTowardLens();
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

    if (this.pool.count > this.peakParticles) this.peakParticles = this.pool.count;
  }

  private spawnParticles(
    rects: readonly Rect[], profile: WeaponVfxProfile, isRainbow: boolean, intensity: number, bigTier: number,
    distMult: number, ttlMult: number, countMult: number, megaCountBoost: number, maxBurstTtl: number,
    streakWeight: number, bounceAll: boolean, isMega: boolean, rng: () => number,
  ): void {
    if (rects.length === 0) return;
    const pool = this.pool;
    const spec = profile.particles;
    const inkIdx = internColor(profile.inkColor || DEFAULT_INK);
    const coreIdx = internColor(profile.coreColor || DEFAULT_CORE);
    const secIdx = internColor(profile.secondaryColor || DEFAULT_CORE);
    const palette = resolvePalette(profile, isRainbow);
    const palLen = palette.length;
    const slotLimit = Math.min(9, rects.length);
    const perSlotScale = slotLimit <= 3 ? 1 : Math.max(0.35, 3 / slotLimit);
    const countPerSlot = Math.max(
      2,
      Math.round(spec.count * 0.55 * perSlotScale * (1 + Math.min(0.45, bigTier * 0.1)) * Math.min(1.2, intensity) * countMult * megaCountBoost),
    );
    const drag = lerp(clamp(spec.drag ?? 0.94, 0.78, 0.995), 0.986, clamp((distMult - 1) / 2.0, 0, 1));
    const gravity = spec.gravity * lerp(1, 0.72, clamp((ttlMult - 1) / 2.0, 0, 1));
    const sizeScale = (1 + Math.min(0.38, Math.max(0, distMult - 1) * 0.19)) * (isMega ? 0.74 : 1);
    const maxParticleSize = isMega ? 17 : 28;
    const baseTtl = clamp(spec.ttlMs, 140, MAX_EFFECT_TTL_MS - 40);
    const spinRange = spec.spinSpeed ?? 7.5;
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;

    const patternId = BURST_PATTERN_ID[spec.pattern] ?? 0;
    const defaultPath = spec.pattern === 'swirl' || spec.pattern === 'twin-spiral'
      ? PATH_VORTEX_ORBIT
      : spec.pattern === 'implode-burst'
        ? PATH_IMPLODE_SNAP
        : PATH_BALLISTIC_TUMBLE;
    const pathId = spec.path !== undefined ? (FLIGHT_PATH_ID[spec.path] ?? defaultPath) : defaultPath;
    const explicitFlip = spec.flipMode !== undefined ? (PAPER_FLIP_ID[spec.flipMode] ?? -1) : -1;
    const restBase = clamp(spec.restitution ?? (pathId === PATH_RUBBER_HOP ? 0.92 : 0.78), 0.42, 0.96);
    const waveStaggerMs = clamp(spec.waveStaggerMs ?? 0, 0, 110);
    const pathParamBias = spec.pathParam ?? 0;
    const primaryShapeId = PARTICLE_SHAPE_ID[spec.primary] ?? 0;
    const secondaryShapeId = spec.secondary ? (PARTICLE_SHAPE_ID[spec.secondary] ?? primaryShapeId) : primaryShapeId;
    const tertiaryShapeId = spec.tertiary ? (PARTICLE_SHAPE_ID[spec.tertiary] ?? primaryShapeId) : -1;
    const hasSecondaryPop = Boolean(spec.secondaryPop || pathId === PATH_FIREWORK_SPLIT);
    const bounces = bounceAll ? (isMega ? 5 : 2) : 0;
    const baseFlags = FLAG_COLLIDABLE | (bounceAll ? FLAG_EDGE_BOUNCE : 0);

    for (let s = 0; s < slotLimit; s++) {
      const rect = rects[s];
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const unit = rectUnit(rect);

      for (let i = 0; i < countPerSlot; i++) {
        let shapeId = primaryShapeId;
        if (tertiaryShapeId >= 0 && i % 5 === 4) shapeId = tertiaryShapeId;
        else if (spec.secondary && i % 3 === 2) shapeId = secondaryShapeId;

        const speed = lerp(spec.speedMin, spec.speedMax, rng()) * (0.85 + 0.3 * rng()) * distMult;
        const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * (unit / 78) * sizeScale, 3.5, maxParticleSize);
        const ttlMs = clamp(Math.round(baseTtl * (0.76 + rng() * 0.32) * ttlMult), 120, maxBurstTtl);
        const colorIdx = internColor(palette[Math.floor(rng() * palLen) % palLen]);

        computePatternLaunchInto(
          patternId, cx, cy, rect.w, rect.h, speed, slashRad,
          i, countPerSlot, waveStaggerMs, pathParamBias, rng, SCRATCH_LAUNCH,
        );

        const idx = pool.allocSlot();
        pool.x[idx] = SCRATCH_LAUNCH.x;
        pool.y[idx] = SCRATCH_LAUNCH.y;
        pool.vx[idx] = SCRATCH_LAUNCH.vx;
        pool.vy[idx] = SCRATCH_LAUNCH.vy;
        pool.gravity[idx] = gravity;
        pool.drag[idx] = drag;
        pool.size[idx] = size;
        pool.restitution[idx] = restBase;
        pool.rotation[idx] = SCRATCH_LAUNCH.rotation;
        pool.spin[idx] = (rng() * 2 - 1) * spinRange;
        pool.phase[idx] = rng() * Math.PI * 2;
        pool.phaseSpeed[idx] = 9 + rng() * 8;
        pool.flutterAmp[idx] = spec.flutterAmp ?? DEFAULT_FLUTTER_BY_SHAPE[shapeId];
        pool.flutterFreq[idx] = spec.flutterFreq ?? 10;
        pool.ageMs[idx] = 0;
        const clampedDelay = Math.min(SCRATCH_LAUNCH.spawnDelayMs, Math.max(0, maxBurstTtl - ttlMs));
        pool.delayMs[idx] = clampedDelay;
        pool.ttlMs[idx] = ttlMs;
        pool.streakWeight[idx] = streakWeight;
        pool.originX[idx] = cx;
        pool.originY[idx] = cy;
        pool.swirlPull[idx] = SCRATCH_LAUNCH.swirlPull;
        pool.pathParam[idx] = SCRATCH_LAUNCH.pathParam;
        pool.liftHeight[idx] = 1.0;
        pool.shapeId[idx] = shapeId;
        pool.variant[idx] = Math.floor(rng() * 6);
        pool.kind[idx] = KIND_BURST;
        pool.pathId[idx] = pathId;
        pool.flipMode[idx] = explicitFlip >= 0 ? explicitFlip : DEFAULT_FLIP_MODE_BY_SHAPE[shapeId];
        pool.bouncesLeft[idx] = bounces;
        // Enable secondary mid-air pop on ~1/4 of firework particles so dense waves stay crisp
        pool.flags[idx] = baseFlags | (hasSecondaryPop && (i & 3) === 0 ? FLAG_SECONDARY_POP : 0);
        pool.zigBucket[idx] = 0;
        pool.colorIdx[idx] = colorIdx;
        pool.secondaryColorIdx[idx] = secIdx;
        pool.coreColorIdx[idx] = coreIdx;
        pool.inkColorIdx[idx] = inkIdx;
      }
    }
    pool.enforceCap(this.activeParticleCap);
  }

  private spawnCardShards(
    rects: readonly Rect[], profile: WeaponVfxProfile, destruction: CardDestructionStyle, isRainbow: boolean,
    damage: number, distMult: number, ttlMult: number, maxBurstTtl: number, streakWeight: number,
    bounceAll: boolean, isMega: boolean, seed: number,
  ): void {
    const pool = this.pool;
    const rng = createSeededRng(seed);
    const inkIdx = internColor(profile.inkColor || DEFAULT_INK);
    const coreIdx = internColor(profile.coreColor || DEFAULT_CORE);
    const secIdx = internColor(profile.secondaryColor || DEFAULT_CORE);
    const palette: readonly string[] = isRainbow ? RAINBOW_PALETTE : [profile.primaryColor, profile.secondaryColor];
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;
    const [baseCount, shardVariant, sizeFactor, bounces] = CARD_SHARD_CFG[destruction] ?? [3, 4, 0.18, 0];
    const piecesPerSlot = clamp(
      clamp(Math.round(baseCount * 0.58), 2, 3) + (damage >= 10000 ? 2 : damage >= 1000 ? 1 : 0) + (isMega ? 3 : 0),
      2,
      8,
    );
    const shardDrag = lerp(0.968, 0.992, clamp((distMult - 1) / 2.0, 0, 1));
    const shardSizeBoost = 1 + Math.min(0.24, Math.max(0, distMult - 1) * 0.12);
    const gravity = destruction === 'inferno-char' ? -170 : lerp(340, 210, clamp((ttlMult - 1) / 2.0, 0, 1));
    const isBlastShatter = destruction === 'shatter-blast';
    const shardBounces = bounceAll ? Math.max(bounces, isMega ? 6 : 3) : bounces;
    const shardFlags = FLAG_COLLIDABLE | (bounceAll || shardBounces > 0 || isBlastShatter ? FLAG_EDGE_BOUNCE : 0);
    const slotLimit = Math.min(6, rects.length);

    for (let s = 0; s < slotLimit; s++) {
      const rect = rects[s];
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const shardSize = clamp(rectUnit(rect) * sizeFactor * 0.65 * shardSizeBoost, 7, 19);

      for (let i = 0; i < piecesPerSlot; i++) {
        const speed = lerp(140, 240, rng()) * distMult * (isBlastShatter ? 1.52 : 1);
        const ttlMs = clamp(Math.round((isBlastShatter ? 620 : 460) * (0.88 + rng() * 0.24) * ttlMult), 200, maxBurstTtl);
        let angle = (i / piecesPerSlot) * Math.PI * 2 + (rng() - 0.5) * 0.52;
        if (destruction === 'slice-diagonal' || destruction === 'mirror-fracture') {
          angle = slashRad + ((i & 1) === 0 ? Math.PI * 0.5 : -Math.PI * 0.5) + (rng() - 0.5) * 0.32;
        } else if (destruction === 'prism-vaporise' || destruction === 'chrono-rewind') {
          angle = ((i & 1) === 0 ? 0 : Math.PI) + (rng() - 0.5) * 0.36;
        } else if (destruction === 'inferno-char') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        } else if (destruction === 'pinata-confetti' || destruction === 'coin-mint') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.65;
        } else if (destruction === 'shatter-blast' || destruction === 'frost-shatter') {
          angle = ((i & 3) + 0.5) * (Math.PI * 0.5) + (rng() - 0.5) * 0.38;
        }
        const ringR = lerp(36, 52, rng());
        const spin = (rng() >= 0.5 ? 1 : -1) * (5.5 + rng() * 9.5) * (0.9 + Math.min(0.6, (distMult - 1) * 0.25));

        const idx = pool.allocSlot();
        pool.x[idx] = cx + Math.cos(angle) * ringR;
        pool.y[idx] = cy + Math.sin(angle) * ringR;
        pool.vx[idx] = Math.cos(angle) * speed;
        pool.vy[idx] = Math.sin(angle) * speed;
        pool.gravity[idx] = gravity;
        pool.drag[idx] = shardDrag;
        pool.size[idx] = shardSize * (0.88 + rng() * 0.24);
        pool.restitution[idx] = 0.82;
        pool.rotation[idx] = destruction === 'slice-diagonal' ? slashRad : rng() * Math.PI * 2;
        pool.spin[idx] = spin;
        pool.phase[idx] = rng() * Math.PI * 2;
        pool.phaseSpeed[idx] = 9 + rng() * 8;
        pool.flutterAmp[idx] = 32;
        pool.flutterFreq[idx] = 8.5;
        pool.ageMs[idx] = 0;
        pool.ttlMs[idx] = ttlMs;
        pool.delayMs[idx] = 0;
        pool.streakWeight[idx] = Math.max(streakWeight, damage >= 100 ? 0.35 : 0);
        pool.originX[idx] = cx;
        pool.originY[idx] = cy;
        pool.swirlPull[idx] = destruction === 'vortex-abyss' ? 180 : 0;
        pool.pathParam[idx] = 0;
        pool.liftHeight[idx] = 1.2;
        pool.shapeId[idx] = CARD_SHARD_SHAPE_ID;
        pool.variant[idx] = shardVariant;
        pool.kind[idx] = KIND_CARD_SHARD;
        pool.pathId[idx] = PATH_BALLISTIC_TUMBLE;
        pool.flipMode[idx] = FLIP_TUMBLE_Y;
        pool.bouncesLeft[idx] = shardBounces;
        pool.flags[idx] = shardFlags;
        pool.zigBucket[idx] = 0;
        pool.colorIdx[idx] = internColor(palette[i % palette.length]);
        pool.secondaryColorIdx[idx] = secIdx;
        pool.coreColorIdx[idx] = coreIdx;
        pool.inkColorIdx[idx] = inkIdx;
      }
    }
    pool.enforceCap(this.activeParticleCap);
  }

  /** Pick a few torn card pieces of a finishing blow to sail at the camera (depth for bullet-time to linger on). */
  private launchTowardLens(): void {
    const pool = this.pool;
    let live = 0;
    let fresh = 0;
    for (let i = pool.count - 1; i >= 0; i--) {
      if (pool.loom[i] > 0) live += 1;
      else if (pool.kind[i] === KIND_CARD_SHARD && pool.ageMs[i] === 0 && fresh < SCRATCH_FRESH.length) SCRATCH_FRESH[fresh++] = i;
    }
    // Spread the picks over the torn cards, and over directions within a card, so no two fly side by side
    for (let k = 0; k < LOOM_PER_BURST && fresh > 0 && live < LOOM_MAX_LIVE; k++) {
      const i = SCRATCH_FRESH[(Math.floor(((k + 0.5) * fresh) / LOOM_PER_BURST) + k * 3) % fresh];
      if (pool.loom[i] > 0) continue;
      pool.loom[i] = 0.8 + ((live * 2) % 3) * 0.45;
      pool.flags[i] &= ~FLAG_COLLIDABLE; // it is in front of the others, not among them
      live += 1;
    }
  }

  private spawnHomingVolley(
    rects: readonly Rect[], target: Point, profile: WeaponVfxProfile, isRainbow: boolean,
    bigTier: number, count: number, seed: number, suppressHudCross = false,
  ): void {
    const pool = this.pool;
    const rng = createSeededRng(seed);
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const inkIdx = internColor(inkColor);
    const coreIdx = internColor(coreColor);
    const secIdx = internColor(profile.secondaryColor || DEFAULT_CORE);
    const palette = resolvePalette(profile, isRainbow);
    const spinRange = spec.spinSpeed ?? 7.5;
    const impactCount = clamp(7 + Math.min(3, bigTier), 6, 10);
    const impactMaxRadius = clamp(21 + Math.min(2, bigTier) * 3, 18, ENEMY_IMPACT_MAX_RADIUS_PX);
    const impactTtlMs = clamp(215 + Math.min(2, bigTier) * 18, 180, ENEMY_IMPACT_MAX_TTL_MS);
    const primaryShapeId = PARTICLE_SHAPE_ID[spec.primary] ?? 0;
    const secondaryShapeId = spec.secondary ? (PARTICLE_SHAPE_ID[spec.secondary] ?? primaryShapeId) : primaryShapeId;

    for (let i = 0; i < count; i++) {
      const rect = rects[i % rects.length];
      const cx = rect.x + rect.w * 0.5;
      const cy = rect.y + rect.h * 0.5;
      const ox = cx + (rng() - 0.5) * rect.w * 0.28;
      const oy = cy + (rng() - 0.5) * rect.h * 0.28;
      const side = (i & 1) === 0 ? 1 : -1;
      const scatterAngle = Math.atan2(target.y - oy, target.x - ox) + side * (0.85 + rng() * 1.45);
      const scatterDist = lerp(24, 52, rng()) * clamp(rectUnit(rect) / 78, 0.78, 1.2);
      const ax = ox + Math.cos(scatterAngle) * scatterDist;
      const ay = oy + Math.sin(scatterAngle) * scatterDist;
      const dx = target.x - ax;
      const dy = target.y - ay;
      const dist = Math.hypot(dx, dy) || 1;
      const arcMag = clamp(dist * (0.14 + rng() * 0.14), 22, 86);
      const ctrlX = (ax + target.x) * 0.5 + (-dy / dist) * side * arcMag + (ax - ox) * 0.35;
      const ctrlY = (ay + target.y) * 0.5 + (dx / dist) * side * arcMag + (ay - oy) * 0.35;
      const frac = count > 1 ? i / (count - 1) : 0;
      const flightMs = i === 0
        ? HOMING_FLIGHT_MIN_MS + Math.round(rng() * 12)
        : clamp(Math.round(lerp(HOMING_FLIGHT_MIN_MS + 16, HOMING_FLIGHT_MAX_MS, frac) + (rng() - 0.5) * 14), HOMING_FLIGHT_MIN_MS, HOMING_FLIGHT_MAX_MS);
      const shapeId = spec.secondary && i % 3 === 2 ? secondaryShapeId : primaryShapeId;
      const colorIdx = internColor(palette[Math.floor(rng() * palette.length) % palette.length]);
      const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * 0.96, 5.5, 11.5);

      const idx = pool.allocSlot();
      pool.originX[idx] = ox;
      pool.originY[idx] = oy;
      pool.hApexX[idx] = ax;
      pool.hApexY[idx] = ay;
      pool.hCtrlX[idx] = ctrlX;
      pool.hCtrlY[idx] = ctrlY;
      pool.hTargetX[idx] = target.x;
      pool.hTargetY[idx] = target.y;
      pool.hScatterRatio[idx] = HOMING_SCATTER_RATIO;
      sampleHomingSoaInto(pool, idx, 0, flightMs * 0.001, SCRATCH_HOMING_STEP);

      pool.x[idx] = SCRATCH_HOMING_STEP.x;
      pool.y[idx] = SCRATCH_HOMING_STEP.y;
      pool.vx[idx] = SCRATCH_HOMING_STEP.vx;
      pool.vy[idx] = SCRATCH_HOMING_STEP.vy;
      pool.gravity[idx] = 0;
      pool.drag[idx] = 1;
      pool.size[idx] = size;
      pool.restitution[idx] = 0.78;
      pool.rotation[idx] = rng() * Math.PI * 2;
      pool.spin[idx] = (rng() * 2 - 1) * spinRange;
      pool.phase[idx] = rng() * Math.PI * 2;
      pool.phaseSpeed[idx] = 9 + rng() * 8;
      pool.flutterAmp[idx] = 0;
      pool.flutterFreq[idx] = 10;
      pool.ageMs[idx] = 0;
      pool.ttlMs[idx] = flightMs;
      pool.delayMs[idx] = 0;
      pool.streakWeight[idx] = 0;
      pool.swirlPull[idx] = 0;
      pool.pathParam[idx] = 0;
      pool.liftHeight[idx] = 1.25;
      pool.shapeId[idx] = shapeId;
      pool.variant[idx] = Math.floor(rng() * 6);
      pool.kind[idx] = KIND_HOMING;
      pool.pathId[idx] = PATH_BALLISTIC_TUMBLE;
      pool.flipMode[idx] = DEFAULT_FLIP_MODE_BY_SHAPE[shapeId];
      pool.bouncesLeft[idx] = 0;
      pool.flags[idx] = (suppressHudCross ? FLAG_SUPPRESS_HUD_CROSS : 0) | (i === 0 ? FLAG_HOMING_TRIGGERS_IMPACT : 0);
      pool.zigBucket[idx] = 0;
      pool.colorIdx[idx] = colorIdx;
      pool.secondaryColorIdx[idx] = secIdx;
      pool.coreColorIdx[idx] = coreIdx;
      pool.inkColorIdx[idx] = inkIdx;
      pool.impactSpecs[idx] = i === 0
        ? {
            target: { x: target.x, y: target.y }, primaryShape: spec.primary, secondaryShape: spec.secondary,
            palette, primaryColor: profile.primaryColor, secondaryColor: profile.secondaryColor,
            coreColor, inkColor, gravity: spec.gravity, spinSpeed: spinRange,
            count: impactCount, maxRadius: impactMaxRadius, ttlMs: impactTtlMs,
            seed: (seed ^ 0x94d049bb) >>> 0, ...(suppressHudCross ? { suppressRender: true } : {}),
          }
        : undefined;
    }
    pool.enforceCap(this.activeParticleCap);
  }

  private spawnEnemyImpactBurst(spec: EnemyImpactBurstSpec): void {
    const pool = this.pool;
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
    const inkIdx = internColor(spec.inkColor || DEFAULT_INK);
    const coreIdx = internColor(spec.coreColor || DEFAULT_CORE);
    const secIdx = internColor(spec.secondaryColor || DEFAULT_CORE);
    const primaryShapeId = PARTICLE_SHAPE_ID[spec.primaryShape] ?? 0;
    const secondaryShapeId = spec.secondaryShape ? (PARTICLE_SHAPE_ID[spec.secondaryShape] ?? primaryShapeId) : primaryShapeId;

    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.36;
      const speed = lerp(65, 145, rng());
      const shapeId = spec.secondaryShape && i % 3 === 2 ? secondaryShapeId : primaryShapeId;
      const colorIdx = internColor(spec.palette[Math.floor(rng() * spec.palette.length) % spec.palette.length]);
      const size = clamp(lerp(3.8, 7.2, rng()), 3.5, 7.5);
      const ttlMs = clamp(Math.round(ringTtlMs * (0.76 + rng() * 0.24)), 140, ENEMY_IMPACT_MAX_TTL_MS);

      const idx = pool.allocSlot();
      pool.x[idx] = spec.target.x + Math.cos(angle) * 3;
      pool.y[idx] = spec.target.y + Math.sin(angle) * 3;
      pool.vx[idx] = Math.cos(angle) * speed;
      pool.vy[idx] = Math.sin(angle) * speed;
      pool.gravity[idx] = boundedGravity;
      pool.drag[idx] = 0.87;
      pool.size[idx] = size;
      pool.restitution[idx] = 0.72;
      pool.rotation[idx] = rng() * Math.PI * 2;
      pool.spin[idx] = (rng() * 2 - 1) * spec.spinSpeed;
      pool.phase[idx] = rng() * Math.PI * 2;
      pool.phaseSpeed[idx] = 9 + rng() * 8;
      pool.flutterAmp[idx] = 8;
      pool.flutterFreq[idx] = 10;
      pool.ageMs[idx] = 0;
      pool.ttlMs[idx] = ttlMs;
      pool.delayMs[idx] = 0;
      pool.streakWeight[idx] = 0;
      pool.originX[idx] = spec.target.x;
      pool.originY[idx] = spec.target.y;
      pool.swirlPull[idx] = 0;
      pool.pathParam[idx] = 0;
      pool.liftHeight[idx] = 1.0;
      pool.shapeId[idx] = shapeId;
      pool.variant[idx] = Math.floor(rng() * 6);
      pool.kind[idx] = KIND_IMPACT;
      pool.pathId[idx] = PATH_BALLISTIC_TUMBLE;
      pool.flipMode[idx] = DEFAULT_FLIP_MODE_BY_SHAPE[shapeId];
      pool.bouncesLeft[idx] = 0;
      pool.flags[idx] = spec.suppressRender ? FLAG_SUPPRESS_HUD_CROSS : 0;
      pool.zigBucket[idx] = 0;
      pool.colorIdx[idx] = colorIdx;
      pool.secondaryColorIdx[idx] = secIdx;
      pool.coreColorIdx[idx] = coreIdx;
      pool.inkColorIdx[idx] = inkIdx;
    }
    pool.enforceCap(this.activeParticleCap);
  }

  // ─── Fast Path #1: Hardware WebGL2 Instanced Particle Rendering ───────────

  /**
   * Stage all active particles + streaks directly from SoA TypedArrays into `renderer`
   * and flush in 2–4 GPU instanced draw calls (zero JS allocations!).
   */
  public renderWebGL(renderer: WebGLPaperRenderer, cssW: number, cssH: number, pixelW: number, pixelH: number): void {
    this.viewportW = cssW;
    this.viewportH = cssH;

    const pool = this.pool;
    const n = pool.count;
    const clipY = this.boardTopY !== null ? Math.max(0, this.boardTopY - 8) : 0;
    const hudBandTop = clipY > 0 ? Math.max(0, clipY - 172) : 0;

    const pF32 = renderer.particleF32;
    const pU32 = renderer.particleU32;
    const sF32 = renderer.streakF32;
    const sU32 = renderer.streakU32;
    let pOut = 0;
    let sOut = 0;

    const px = pool.x; const py = pool.y;
    const pvx = pool.vx; const pvy = pool.vy;
    const pSize = pool.size; const pRot = pool.rotation;
    const pPhase = pool.phase; const pAge = pool.ageMs;
    const pTtl = pool.ttlMs; const pDelay = pool.delayMs;
    const pKind = pool.kind; const pShape = pool.shapeId;
    const pVariant = pool.variant; const pFlip = pool.flipMode;
    const pFlags = pool.flags; const pStreak = pool.streakWeight;
    const pLift = pool.liftHeight; const pLoom = pool.loom;
    const pCol = pool.colorIdx; const pSec = pool.secondaryColorIdx;
    const pCor = pool.coreColorIdx; const pInk = pool.inkColorIdx;

    let nearCount = 0;
    for (let k = 0; k < n + nearCount; k++) {
      const i = k < n ? k : SCRATCH_NEAR[k - n];
      if (k < n && pLoom[i] > 0 && nearCount < SCRATCH_NEAR.length) { SCRATCH_NEAR[nearCount++] = i; continue; } // closest to the lens: drawn last
      if (pDelay[i] > 0) continue;
      const kind = pKind[i];
      if (kind === KIND_IMPACT) continue; // enemy contact sparks suppressed on top HUD band

      const t = clamp(pAge[i] / pTtl[i], 0, 1);
      if (t >= 1) continue;

      const isHoming = kind === KIND_HOMING;
      const y = py[i];
      const size = pSize[i];
      const canCrossTop = !isHoming && (pFlags[i] & FLAG_EDGE_BOUNCE) !== 0;

      if (isHoming) {
        if ((pFlags[i] & FLAG_SUPPRESS_HUD_CROSS) !== 0 && clipY > 0 && y < clipY + 8) continue;
        if (clipY > 0 && y < clipY) continue;
      } else if (!canCrossTop && clipY > 0 && y + size * 1.6 < clipY) {
        continue;
      }

      const enter = isHoming
        ? (t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.12 - ((t - 0.14) / 0.86) * 0.12)
        : (t < 0.1 ? 0.55 + (t / 0.1) * 0.55 : 1);
      const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
      if (exit <= 0.01) continue;

      const near = pLoom[i] > 0 ? pLoom[i] * loomAt(pAge[i]) : 0;
      const r = size * enter * (0.45 + 0.55 * exit) * (1 + near);
      const shapeId = pShape[i];
      const variant = pVariant[i];
      const vx = pvx[i]; const vy = pvy[i];
      const minY = canCrossTop ? 0 : clipY;

      // Stage velocity streak if fast high-damage particle
      const sw = pStreak[i];
      if (!isHoming && sw > 0 && sOut < SOA_CAPACITY) {
        const spSq = vx * vx + vy * vy;
        if (spSq >= 19600) { // speed >= 140
          const sp = Math.sqrt(spSq);
          const sFade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
          const sAlpha = clamp(sFade * (0.42 + sw * 0.22), 0, 1);
          if (sAlpha > 0.02) {
            const sb = sOut * STREAK_INSTANCE_STRIDE_WORDS;
            sF32[sb] = px[i];
            sF32[sb + 1] = y;
            sF32[sb + 2] = vx / sp;
            sF32[sb + 3] = vy / sp;
            sF32[sb + 4] = clamp(sp * (0.024 + sw * 0.032), 8, 42);
            sF32[sb + 5] = clamp(size * (0.24 + sw * 0.14), 1.8, 5.5) * sFade;
            sF32[sb + 6] = sAlpha;
            sF32[sb + 7] = minY;
            sU32[sb + 8] = COLOR_RGBA32[pCol[i]];
            sOut += 1;
          }
        }
      }

      if (pOut >= SOA_CAPACITY) break;

      computePaperFlipTransform(pFlip[i], shapeId, pRot[i], pPhase[i], vx, vy, t, SCRATCH_FLIP_OUT, !isHoming);
      resolveShapeColorIndices(shapeId, variant, pCol[i], pSec[i], pCor[i], pInk[i], SCRATCH_COLORS_OUT);

      const b = pOut * PARTICLE_INSTANCE_STRIDE_WORDS;
      pF32[b] = px[i];
      pF32[b + 1] = y;
      pF32[b + 2] = r * ATLAS_QUAD_HALF_MULT;
      pF32[b + 3] = SCRATCH_FLIP_OUT.rot;
      pF32[b + 4] = SCRATCH_FLIP_OUT.sx;
      pF32[b + 5] = SCRATCH_FLIP_OUT.sy;
      pF32[b + 6] = exit;
      pF32[b + 7] = SCRATCH_FLIP_OUT.flipCos;
      pF32[b + 8] = getAtlasTileIndex(shapeId, variant);
      pF32[b + 9] = pLift[i] * (1 + near * 2.4); // the shadow falls away as the piece nears the lens
      pF32[b + 10] = minY;
      pF32[b + 11] = cssH + 200;
      pU32[b + 12] = COLOR_RGBA32[SCRATCH_COLORS_OUT.pri];
      pU32[b + 13] = COLOR_RGBA32[SCRATCH_COLORS_OUT.sec];
      pU32[b + 14] = COLOR_RGBA32[SCRATCH_COLORS_OUT.cor];
      pU32[b + 15] = COLOR_RGBA32[SCRATCH_COLORS_OUT.ink];
      pOut += 1;
    }

    // Stage Co-Op stage-only ally particles & sparks into the same WebGL2 draw call
    if (this.allyParticles.length > 0 || this.allySparks.length > 0) {
      let maxStageY = cssH;
      for (let i = 0; i < this.allyParticles.length; i++) maxStageY = Math.min(maxStageY, this.allyParticles[i].stageBottomY);
      for (let i = 0; i < this.allySparks.length; i++) maxStageY = Math.min(maxStageY, this.allySparks[i].stageBottomY);

      const stageAlly = (ap: LiveParticle, isHoming: boolean) => {
        if (pOut >= SOA_CAPACITY) return;
        const t = clamp(ap.ageMs / ap.ttlMs, 0, 1);
        if (t >= 1) return;
        const enter = isHoming
          ? (t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.12 - ((t - 0.14) / 0.86) * 0.12)
          : (t < 0.1 ? 0.55 + (t / 0.1) * 0.55 : 1);
        const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
        if (exit <= 0.01) return;
        const shapeId = PARTICLE_SHAPE_ID[ap.shape] ?? 0;
        const r = ap.size * enter * (0.45 + 0.55 * exit);
        computePaperFlipTransform(DEFAULT_FLIP_MODE_BY_SHAPE[shapeId], shapeId, ap.rotation, ap.phase, ap.vx, ap.vy, t, SCRATCH_FLIP_OUT);
        resolveShapeColorIndices(
          shapeId, ap.variant, internColor(ap.color), internColor(ap.secondaryColor),
          internColor(ap.coreColor), internColor(ap.inkColor), SCRATCH_COLORS_OUT,
        );
        const b = pOut * PARTICLE_INSTANCE_STRIDE_WORDS;
        pF32[b] = ap.x; pF32[b + 1] = ap.y; pF32[b + 2] = r * ATLAS_QUAD_HALF_MULT; pF32[b + 3] = SCRATCH_FLIP_OUT.rot;
        pF32[b + 4] = SCRATCH_FLIP_OUT.sx; pF32[b + 5] = SCRATCH_FLIP_OUT.sy; pF32[b + 6] = exit; pF32[b + 7] = SCRATCH_FLIP_OUT.flipCos;
        pF32[b + 8] = getAtlasTileIndex(shapeId, ap.variant); pF32[b + 9] = 1.1; pF32[b + 10] = 0; pF32[b + 11] = maxStageY;
        pU32[b + 12] = COLOR_RGBA32[SCRATCH_COLORS_OUT.pri];
        pU32[b + 13] = COLOR_RGBA32[SCRATCH_COLORS_OUT.sec];
        pU32[b + 14] = COLOR_RGBA32[SCRATCH_COLORS_OUT.cor];
        pU32[b + 15] = COLOR_RGBA32[SCRATCH_COLORS_OUT.ink];
        pOut += 1;
      };
      for (let i = 0; i < this.allyParticles.length; i++) {
        const ap = this.allyParticles[i];
        if (ap.ageMs >= ap.delayMs) stageAlly(ap, true);
      }
      for (let i = 0; i < this.allySparks.length; i++) stageAlly(this.allySparks[i], false);
    }

    // Keep unused hudBandTop warning clean
    void hudBandTop;

    renderer.streakCount = sOut;
    renderer.particleCount = pOut;
    renderer.flush(cssW, cssH, pixelW, pixelH);
  }

  /**
   * Render ONLY low-count vector board overlays (signatures, tethers, triads, speed-lines, trails).
   * Paired with `renderWebGL()` so the 2D canvas does zero particle work.
   */
  public renderOverlay2D(ctx: CanvasRenderingContext2D, width: number, height: number): void {
    this.viewportW = width;
    this.viewportH = height;
    ctx.clearRect(0, 0, width, height);
    if (!this.hasOverlay2DVisuals()) return;

    ctx.save();
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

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

    if (canClip) ctx.restore();

    for (let i = 0; i < this.tethers.length; i++) this.drawTether(ctx, this.tethers[i]);

    // Homing curved trails
    const hudBandTop = clipY > 0 ? Math.max(0, clipY - 172) : 0;
    const pool = this.pool;
    for (let i = 0; i < pool.count; i++) {
      if (pool.kind[i] !== KIND_HOMING) continue;
      if ((pool.flags[i] & FLAG_SUPPRESS_HUD_CROSS) !== 0 && clipY > 0 && pool.y[i] < clipY + 8) continue;
      if (clipY > 0 && pool.y[i] < clipY && pool.y[i] > hudBandTop) continue;
      this.drawHomingTrailSoa(ctx, i, clipY, hudBandTop);
    }

    // Co-Op stage ally trails & impact flashes
    if (this.allyParticles.length > 0 || this.allyImpacts.length > 0) {
      let maxStageY = height;
      for (let i = 0; i < this.allyParticles.length; i++) maxStageY = Math.min(maxStageY, this.allyParticles[i].stageBottomY);
      for (let i = 0; i < this.allyImpacts.length; i++) maxStageY = Math.min(maxStageY, this.allyImpacts[i].stageBottomY);
      const canClipStage = maxStageY > 0 && maxStageY < height && typeof ctx.clip === 'function' && typeof ctx.rect === 'function';
      if (canClipStage) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, maxStageY);
        ctx.clip();
      }
      for (let i = 0; i < this.allyParticles.length; i++) {
        if (this.allyParticles[i].ageMs >= this.allyParticles[i].delayMs) this.drawAllyVolleyTrail(ctx, this.allyParticles[i]);
      }
      for (let i = 0; i < this.allyImpacts.length; i++) this.drawAllyImpactFlash(ctx, this.allyImpacts[i]);
      if (canClipStage) ctx.restore();
    }

    ctx.restore();
  }

  // ─── Fast Path #2 & #3: Canvas2D Sprite-Stamp Cache + Jest Vector Fallback ─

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
    const spriteCache = getCanvas2DSpriteCache();

    // Board-clipped signatures, speedlines, triads & non-bouncing particles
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

    const pool = this.pool;
    const n = pool.count;
    let hasFreeBouncers = false;

    // Pass A (clipped): batched velocity streaks for non-bouncing particles, then 1-blit sprite draw loop
    const streakStep = spriteCache && n > 240 ? 4 : n > 320 ? 2 : 1;
    this.drawBatchedVelocityStreaks(ctx, false, clipY, streakStep);
    let lastAlpha = 1;
    for (let i = 0; i < n; i++) {
      if (pool.delayMs[i] > 0) continue;
      const kind = pool.kind[i];
      if (kind === KIND_HOMING || kind === KIND_IMPACT) continue;
      if ((pool.flags[i] & FLAG_EDGE_BOUNCE) !== 0) {
        hasFreeBouncers = true;
        continue;
      }
      if (clipY > 0 && pool.y[i] + pool.size[i] * 1.6 < clipY) continue;
      lastAlpha = this.drawParticleSoa(ctx, i, baseTx, spriteCache, lastAlpha);
    }
    if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
    if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }

    if (canClip) ctx.restore();

    // Unclipped full-viewport edge-bouncing particles (so top-screen bounces are 100% visible!)
    if (hasFreeBouncers) {
      this.drawBatchedVelocityStreaks(ctx, true, 0, streakStep);
      let nearCount = 0;
      for (let k = 0; k < n + nearCount; k++) {
        const i = k < n ? k : SCRATCH_NEAR[k - n];
        if (k < n && pool.loom[i] > 0 && nearCount < SCRATCH_NEAR.length) { SCRATCH_NEAR[nearCount++] = i; continue; }
        if (pool.delayMs[i] > 0) continue;
        const kind = pool.kind[i];
        if (kind === KIND_HOMING || kind === KIND_IMPACT) continue;
        if ((pool.flags[i] & FLAG_EDGE_BOUNCE) === 0) continue;
        lastAlpha = this.drawParticleSoa(ctx, i, baseTx, spriteCache, lastAlpha);
      }
      if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
      if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
    }

    for (let i = 0; i < this.tethers.length; i++) this.drawTether(ctx, this.tethers[i]);
    for (let i = 0; i < this.impactRings.length; i++) {
      const ring = this.impactRings[i];
      if (!ring.suppressRender && ring.ageMs < ring.ttlMs) registerInkStroke(ctx, ring.inkColor);
    }

    const hudBandTop = clipY > 0 ? Math.max(0, clipY - 172) : 0;
    for (let i = 0; i < n; i++) {
      const kind = pool.kind[i];
      if (kind !== KIND_HOMING && kind !== KIND_IMPACT) continue;
      const suppress = (pool.flags[i] & FLAG_SUPPRESS_HUD_CROSS) !== 0;
      if (suppress && (kind === KIND_IMPACT || (clipY > 0 && pool.y[i] < clipY + 8))) continue;
      if (kind === KIND_IMPACT) {
        registerInkStroke(ctx, COLOR_STRINGS[pool.inkColorIdx[i]] ?? DEFAULT_INK);
        continue;
      }
      if (clipY > 0 && pool.y[i] < clipY && pool.y[i] > hudBandTop) continue;
      this.drawHomingTrailSoa(ctx, i, clipY, hudBandTop);
      if (clipY > 0 && pool.y[i] < clipY) continue;
      lastAlpha = this.drawParticleSoa(ctx, i, baseTx, spriteCache, lastAlpha);
      if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
      if (lastAlpha !== 1) { ctx.globalAlpha = 1; lastAlpha = 1; }
    }

    // Co-Op stage-only ally particles
    if (this.allyParticles.length > 0 || this.allyImpacts.length > 0 || this.allySparks.length > 0) {
      let maxStageY = height;
      for (let i = 0; i < this.allyParticles.length; i++) maxStageY = Math.min(maxStageY, this.allyParticles[i].stageBottomY);
      for (let i = 0; i < this.allyImpacts.length; i++) maxStageY = Math.min(maxStageY, this.allyImpacts[i].stageBottomY);
      for (let i = 0; i < this.allySparks.length; i++) maxStageY = Math.min(maxStageY, this.allySparks[i].stageBottomY);
      const canClipStage = maxStageY > 0 && maxStageY < height && typeof ctx.clip === 'function' && typeof ctx.rect === 'function';
      if (canClipStage) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, maxStageY);
        ctx.clip();
      }
      for (let i = 0; i < this.allyParticles.length; i++) {
        const ap = this.allyParticles[i];
        if (ap.ageMs < ap.delayMs) continue;
        this.drawAllyVolleyTrail(ctx, ap);
        this.drawLiveParticleFallback(ctx, ap, baseTx, spriteCache);
      }
      for (let i = 0; i < this.allyImpacts.length; i++) this.drawAllyImpactFlash(ctx, this.allyImpacts[i]);
      for (let i = 0; i < this.allySparks.length; i++) this.drawLiveParticleFallback(ctx, this.allySparks[i], baseTx, spriteCache);
      if (canClipStage) ctx.restore();
    }

    ctx.restore();
  }

  private drawParticleSoa(
    ctx: CanvasRenderingContext2D,
    i: number,
    baseTx: DOMMatrix | null,
    spriteCache: ReturnType<typeof getCanvas2DSpriteCache>,
    lastAlpha: number,
  ): number {
    const pool = this.pool;
    const t = clamp(pool.ageMs[i] / pool.ttlMs[i], 0, 1);
    if (t >= 1) return lastAlpha;
    const isHoming = pool.kind[i] === KIND_HOMING;
    const enter = isHoming
      ? (t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.12 - ((t - 0.14) / 0.86) * 0.12)
      : (t < 0.1 ? 0.55 + (t / 0.1) * 0.55 : 1);
    const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
    if (exit <= 0.01) return lastAlpha;

    const near = pool.loom[i] > 0 ? pool.loom[i] * loomAt(pool.ageMs[i]) : 0;
    const r = pool.size[i] * enter * (0.45 + 0.55 * exit) * (1 + near);
    const shapeId = pool.shapeId[i];
    const variant = pool.variant[i];
    const x = pool.x[i];
    const y = pool.y[i];

    computePaperFlipTransform(pool.flipMode[i], shapeId, pool.rotation[i], pool.phase[i], pool.vx[i], pool.vy[i], t, SCRATCH_FLIP_OUT, !isHoming);
    resolveShapeColorIndices(shapeId, variant, pool.colorIdx[i], pool.secondaryColorIdx[i], pool.coreColorIdx[i], pool.inkColorIdx[i], SCRATCH_COLORS_OUT);

    const priCss = COLOR_STRINGS[SCRATCH_COLORS_OUT.pri] ?? DEFAULT_CORE;
    const secCss = COLOR_STRINGS[SCRATCH_COLORS_OUT.sec] ?? DEFAULT_CORE;
    const corCss = COLOR_STRINGS[SCRATCH_COLORS_OUT.cor] ?? DEFAULT_CORE;
    const inkCss = COLOR_STRINGS[SCRATCH_COLORS_OUT.ink] ?? DEFAULT_INK;

    // Fast path: 1-blit pre-baked HiDPI Sprite-Stamp (baked sepia shadow + crisp cutout, ZERO path/bezier/stroke!)
    if (spriteCache) {
      const tileIdx = getAtlasTileIndex(shapeId, variant);
      const stamp = spriteCache.getStamp(
        shapeId, variant, tileIdx,
        SCRATCH_COLORS_OUT.pri, SCRATCH_COLORS_OUT.sec, SCRATCH_COLORS_OUT.cor, SCRATCH_COLORS_OUT.ink,
        priCss, secCss, corCss, inkCss,
      );
      if (stamp) {
        const half = r * CANVAS2D_STAMP_HALF_MULT;
        const full = half * 2;
        const cos = Math.cos(SCRATCH_FLIP_OUT.rot);
        const sin = Math.sin(SCRATCH_FLIP_OUT.rot);
        const sx = SCRATCH_FLIP_OUT.sx;
        const sy = SCRATCH_FLIP_OUT.sy;
        const a = cos * sx;
        const b = sin * sx;
        const c = -sin * sy;
        const d = cos * sy;
        const mA = baseTx ? baseTx.a : 1;
        const mD = baseTx ? baseTx.d : 1;
        const mE = baseTx ? baseTx.e : 0;
        const mF = baseTx ? baseTx.f : 0;

        // Avoid redundant globalAlpha state writes during the 68% full-opacity cruise phase
        const nextAlpha = exit > 0.99 ? 1 : exit;
        if (nextAlpha !== lastAlpha) {
          ctx.globalAlpha = nextAlpha;
          lastAlpha = nextAlpha;
        }
        ctx.setTransform(a * mA, b * mD, c * mA, d * mD, x * mA + mE, y * mD + mF);
        ctx.drawImage(stamp, -half, -half, full, full);
        return lastAlpha;
      }
    }

    // Vector fallback (Jest / Node mocks without offscreen canvas)
    if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
    else ctx.save();

    ctx.globalAlpha = exit;
    lastAlpha = exit;
    ctx.translate(x, y);
    ctx.rotate(SCRATCH_FLIP_OUT.rot);
    if (SCRATCH_FLIP_OUT.sx !== 1 || SCRATCH_FLIP_OUT.sy !== 1) {
      ctx.scale(SCRATCH_FLIP_OUT.sx, SCRATCH_FLIP_OUT.sy);
    }
    const rawInkCss = COLOR_STRINGS[pool.inkColorIdx[i]] ?? DEFAULT_INK;
    drawPaperShape(ctx, shapeId, r, priCss, secCss, corCss, rawInkCss, variant, false);
    if (shapeId === CARD_SHARD_SHAPE_ID) {
      // Preserve crisp dark-ink registration on torn card shards for anti-haze tests
      ctx.strokeStyle = rawInkCss;
      ctx.stroke();
    }

    if (baseTx) {
      ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
      ctx.globalAlpha = 1;
      lastAlpha = 1;
    } else {
      ctx.restore();
      lastAlpha = 1;
    }
    return lastAlpha;
  }

  private drawLiveParticleFallback(
    ctx: CanvasRenderingContext2D,
    p: LiveParticle,
    baseTx: DOMMatrix | null,
    spriteCache: ReturnType<typeof getCanvas2DSpriteCache>,
  ): void {
    const t = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (t >= 1) return;
    const isHoming = p.kind === 'homing';
    const enter = isHoming
      ? (t < 0.14 ? 0.7 + (t / 0.14) * 0.42 : 1.12 - ((t - 0.14) / 0.86) * 0.12)
      : (t < 0.1 ? 0.55 + (t / 0.1) * 0.55 : 1);
    const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
    if (exit <= 0.01) return;

    const r = p.size * enter * (0.45 + 0.55 * exit);
    const shapeId = PARTICLE_SHAPE_ID[p.shape] ?? 0;
    computePaperFlipTransform(DEFAULT_FLIP_MODE_BY_SHAPE[shapeId], shapeId, p.rotation, p.phase, p.vx, p.vy, t, SCRATCH_FLIP_OUT);

    if (spriteCache) {
      const priIdx = internColor(p.color);
      const secIdx = internColor(p.secondaryColor);
      const corIdx = internColor(p.coreColor);
      const inkIdx = internColor(p.inkColor);
      const tileIdx = getAtlasTileIndex(shapeId, p.variant);
      const stamp = spriteCache.getStamp(shapeId, p.variant, tileIdx, priIdx, secIdx, corIdx, inkIdx, p.color, p.secondaryColor, p.coreColor, p.inkColor);
      if (stamp) {
        const half = r * CANVAS2D_STAMP_HALF_MULT;
        ctx.save();
        ctx.globalAlpha = exit;
        ctx.translate(p.x, p.y);
        ctx.rotate(SCRATCH_FLIP_OUT.rot);
        ctx.scale(SCRATCH_FLIP_OUT.sx, SCRATCH_FLIP_OUT.sy);
        ctx.drawImage(stamp, -half, -half, half * 2, half * 2);
        ctx.restore();
        return;
      }
    }

    if (baseTx) ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
    else ctx.save();
    ctx.globalAlpha = exit;
    ctx.translate(p.x, p.y);
    ctx.rotate(SCRATCH_FLIP_OUT.rot);
    if (SCRATCH_FLIP_OUT.sx !== 1 || SCRATCH_FLIP_OUT.sy !== 1) ctx.scale(SCRATCH_FLIP_OUT.sx, SCRATCH_FLIP_OUT.sy);
    drawPaperShape(ctx, shapeId, r, p.color, p.secondaryColor, p.coreColor, p.inkColor, p.variant, false);
    if (baseTx) {
      ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
      ctx.globalAlpha = 1;
    } else {
      ctx.restore();
    }
  }

  // ─── Layer 1–4 Overlays (Zero-Allocation Path Rendering) ──────────────────

  private drawSpeedLines(ctx: CanvasRenderingContext2D, fx: LiveSpeedLines, width: number, height: number): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const alpha = t < 0.18 ? easeOutCubic(t / 0.18) : 1 - easeInQuad((t - 0.18) / 0.82);
    if (alpha <= 0.01) return;
    const bx = fx.bounds ? fx.bounds.x : 0;
    const by = fx.bounds ? fx.bounds.y : 0;
    const bw = fx.bounds ? fx.bounds.w : width;
    const bh = fx.bounds ? fx.bounds.h : height;
    const cx = bx + bw * 0.5;
    const cy = by + bh * 0.5;
    const rx = bw * 0.5;
    const ry = bh * 0.5;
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

      ctx.beginPath();
      ctx.moveTo(tx + 1.8, ty + 2.4); ctx.lineTo(bx1 + 1.8, by1 + 2.4); ctx.lineTo(bx2 + 1.8, by2 + 2.4);
      ctx.closePath(); ctx.fillStyle = PAPER_TIER_SHADOW; ctx.fill();

      ctx.beginPath();
      ctx.moveTo(tx, ty); ctx.lineTo(bx1, by1); ctx.lineTo(bx2, by2);
      ctx.closePath(); ctx.fillStyle = fill; ctx.fill();
    }
    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  private drawPrismPulse(ctx: CanvasRenderingContext2D, fx: LivePrismPulse, width: number, height: number): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const pop = easeOutExpo(Math.min(1, t / 0.25));
    const alpha = t < 0.2 ? 1 : 1 - easeInQuad((t - 0.2) / 0.8);
    if (alpha <= 0.01) return;
    const bx = fx.bounds ? fx.bounds.x : 8;
    const by = fx.bounds ? fx.bounds.y : 8;
    const bw = fx.bounds ? fx.bounds.w : Math.max(16, width - 16);
    const bh = fx.bounds ? fx.bounds.h : Math.max(16, height - 16);
    const exp = (1 - pop) * -8 + t * 10;
    const x = bx - exp; const y = by - exp;
    const w = bw + exp * 2; const h = bh + exp * 2;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);
    ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 5.3; ctx.strokeRect(x - 1.6, y, w, h);
    ctx.strokeStyle = '#2BA8D9'; ctx.lineWidth = 3.5; ctx.strokeRect(x - 3, y - 2, w, h);
    ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 5.3; ctx.strokeRect(x + 4.4, y + 4, w, h);
    ctx.strokeStyle = '#D94826'; ctx.lineWidth = 3.5; ctx.strokeRect(x + 3, y + 2, w, h);
    ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.4; ctx.strokeRect(x + 1.4, y + 2, w, h);
    ctx.strokeStyle = '#FAD54A'; ctx.lineWidth = 2.6; ctx.strokeRect(x, y, w, h);

    const flareR = 14 + pop * 16;
    fillShadowedStar(ctx, x, y, 4, flareR, flareR * 0.28, Math.PI * 0.25 + t * 1.4, DEFAULT_CORE, 1.5, 2.2);
    fillShadowedStar(ctx, x + w, y, 4, flareR, flareR * 0.28, Math.PI * 0.75 + t * 1.4, DEFAULT_CORE, 1.5, 2.2);
    fillShadowedStar(ctx, x + w, y + h, 4, flareR, flareR * 0.28, -Math.PI * 0.75 + t * 1.4, DEFAULT_CORE, 1.5, 2.2);
    fillShadowedStar(ctx, x, y + h, 4, flareR, flareR * 0.28, -Math.PI * 0.25 + t * 1.4, DEFAULT_CORE, 1.5, 2.2);
    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  private drawTriadWeb(ctx: CanvasRenderingContext2D, web: LiveTriadWeb): void {
    const t = clamp(web.ageMs / web.ttlMs, 0, 1);
    const snap = easeOutExpo(Math.min(1, t / 0.22));
    const fade = t < 0.55 ? 1 : 1 - easeInQuad((t - 0.55) / 0.45);
    if (fade <= 0.01 || web.points.length < 2) return;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    const pts = web.points;
    const edgeCount = pts.length >= 3 ? pts.length : pts.length - 1;
    const wf = 0.65 + 0.35 * fade;
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const col = web.isRainbow ? RAINBOW_PALETTE[i % RAINBOW_PALETTE.length] : (i & 1) === 0 ? web.primaryColor : web.secondaryColor;
      strokeShadowedSeg(ctx, a.x, a.y, lerp(a.x, b.x, snap), lerp(a.y, b.y, snap), col, 4.4 * wf, 6.2 * wf, 1.5, 2.2, web.coreColor, 1.6);
    }
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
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

  private drawTether(ctx: CanvasRenderingContext2D, tether: LiveTether): void {
    if (tether.indexInBurst > 0 || tether.suppressRender) return;
    const t = clamp(tether.ageMs / tether.ttlMs, 0, 1);
    const headT = easeOutExpo(Math.min(1, t / 0.42));
    const fadeStart = tether.isBombFuse ? 0.78 : 0.55;
    const fade = t < fadeStart ? 1 : 1 - easeInQuad((t - fadeStart) / (1 - fadeStart));
    if (fade <= 0.01) return;

    const { from, to } = tether;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    SCRATCH_PT_MID.x = (from.x + to.x) * 0.5 + nx * tether.bend;
    SCRATCH_PT_MID.y = (from.y + to.y) * 0.5 + ny * tether.bend;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);
    if (tether.isBombFuse) {
      SCRATCH_PT_CTRL.x = Math.max(12, Math.min(from.x, to.x) - 24);
      SCRATCH_PT_CTRL.y = from.y + dy * 0.56;
      const cnt = sampleCurveInto(from, SCRATCH_PT_CTRL, to, headT, 14, SCRATCH_POLY_PTS);
      drawBraidedPaperFuse(ctx, SCRATCH_POLY_PTS, cnt, fade, tether.primaryColor, tether.inkColor);
      ctx.restore();
      return;
    }

    const lineW = Math.max(1.8, 3.0 * fade);
    switch (tether.style) {
      case 'beam': {
        SCRATCH_PT_CTRL.x = (from.x + to.x) * 0.5 + nx * tether.bend * 0.35;
        SCRATCH_PT_CTRL.y = (from.y + to.y) * 0.5 + ny * tether.bend * 0.35;
        const cnt = sampleCurveInto(from, SCRATCH_PT_CTRL, to, headT, 8, SCRATCH_POLY_PTS);
        strokeLayers(ctx, SCRATCH_POLY_PTS, cnt, [[tether.primaryColor, lineW]]);
        break;
      }
      case 'arc': {
        const cnt = sampleCurveInto(from, SCRATCH_PT_MID, to, headT, 10, SCRATCH_POLY_PTS);
        strokeLayers(ctx, SCRATCH_POLY_PTS, cnt, [[tether.primaryColor, lineW]]);
        break;
      }
      case 'lightning': {
        const cnt = buildJaggedPointsInto(from.x, from.y, lerp(from.x, to.x, headT), lerp(from.y, to.y, headT), 7, Math.min(22, dist * 0.12), tether.seed, Math.floor(tether.ageMs / 42), SCRATCH_JAGGED_A);
        strokeLayers(ctx, SCRATCH_JAGGED_A, cnt, [[tether.primaryColor, 4.2], [tether.coreColor, 1.8]], 6);
        break;
      }
      case 'chain': {
        const links = clamp(Math.floor(dist / 22), 4, 12);
        const active = Math.max(1, Math.round(links * headT));
        const sagY = SCRATCH_PT_MID.y + 8 * (1 - headT);
        for (let i = 0; i < active; i++) {
          const u = (i + 0.5) / links;
          sampleQuadInto(from.x, from.y, SCRATCH_PT_MID.x, sagY, to.x, to.y, u, SCRATCH_PT_A);
          sampleQuadInto(from.x, from.y, SCRATCH_PT_MID.x, SCRATCH_PT_MID.y, to.x, to.y, Math.min(1, u + 0.04), SCRATCH_PT_B);
          const ry = (i & 1) === 0 ? 4.2 : 2.6;
          ctx.save();
          ctx.translate(SCRATCH_PT_A.x, SCRATCH_PT_A.y);
          ctx.rotate(Math.atan2(SCRATCH_PT_B.y - SCRATCH_PT_A.y, SCRATCH_PT_B.x - SCRATCH_PT_A.x));
          ctx.beginPath(); ctx.ellipse(1.2, 1.8, 7.5, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.6; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(0, 0, 7.5, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = (i & 1) === 0 ? tether.primaryColor : tether.secondaryColor; ctx.lineWidth = 2.6; ctx.stroke();
          ctx.restore();
        }
        break;
      }
      case 'ribbon': {
        ensurePolyCapacity(SCRATCH_POLY_PTS, 15);
        for (let i = 0; i <= 14; i++) {
          const u = (i / 14) * headT;
          const wave = Math.sin(u * Math.PI * 4 - t * 14) * (tether.isWildfireSpark ? 11 : 9) * Math.sin(u * Math.PI);
          SCRATCH_POLY_PTS[i].x = lerp(from.x, to.x, u) + nx * wave;
          SCRATCH_POLY_PTS[i].y = lerp(from.y, to.y, u) + ny * wave;
        }
        if (tether.isWildfireSpark) {
          strokeLayers(ctx, SCRATCH_POLY_PTS, 15, [
            [DEFAULT_CORE, lineW * 1.95],
            ['#D92B1C', lineW * 1.48],
            ['#FF6B1A', lineW * 0.96],
            ['#FFF29C', lineW * 0.44],
          ], lineW * 2.15, 1.5, 2.2);
          const tip = SCRATCH_POLY_PTS[14];
          const sparkR = (10 + (1 - t) * 7) * fade;
          fillShadowedStar(ctx, tip.x, tip.y, 4, sparkR, sparkR * 0.32, t * 10, '#FFF8D6', 1.2, 1.8);
        } else {
          strokeLayers(ctx, SCRATCH_POLY_PTS, 15, [[tether.primaryColor, lineW]]);
        }
        break;
      }
      case 'pulse': {
        const loft = Math.abs(tether.bend) > 2 ? tether.bend * 0.45 : Math.min(18, dist * 0.1) * (tether.seed % 2 === 0 ? 1 : -1);
        SCRATCH_PT_CTRL.x = (from.x + to.x) * 0.5 + nx * loft;
        SCRATCH_PT_CTRL.y = (from.y + to.y) * 0.5 + ny * loft;
        const cnt = sampleCurveInto(from, SCRATCH_PT_CTRL, to, headT, 10, SCRATCH_POLY_PTS);
        strokeLayers(ctx, SCRATCH_POLY_PTS, cnt, [[tether.secondaryColor, 2.4]], 3.4, 1.2, 1.8);
        for (let k = 0; k < 3; k++) {
          const u = clamp(t * 1.45 - k * 0.22, 0, 1);
          if (u <= 0 || u >= 1) continue;
          sampleQuadInto(from.x, from.y, SCRATCH_PT_CTRL.x, SCRATCH_PT_CTRL.y, to.x, to.y, u, SCRATCH_PT_A);
          const r = 4.5 + (1 - u) * 3.5;
          fillDisc(ctx, SCRATCH_PT_A.x + 1.2, SCRATCH_PT_A.y + 1.8, r, PAPER_SHADOW_FILL);
          fillDisc(ctx, SCRATCH_PT_A.x, SCRATCH_PT_A.y, r, k === 0 ? tether.coreColor : tether.primaryColor);
        }
        break;
      }
    }
    registerInkStroke(ctx, tether.inkColor);
    ctx.restore();
  }

  private drawSignature(ctx: CanvasRenderingContext2D, sig: LiveSignature, width: number, height: number): void {
    const t = clamp(sig.ageMs / sig.ttlMs, 0, 1);
    if (t >= 1 || sig.slotRects.length === 0) return;
    const fade = t < 0.74 ? 1 : 1 - easeInQuad((t - 0.74) / 0.26);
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
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * sig.intensity;
          if (isBlast && t < 0.20) {
            const bombPulse = 1 + Math.sin(clamp(t / 0.20, 0, 1) * Math.PI) * 0.24;
            const bombR = u * 0.22 * bombPulse;
            fillDisc(ctx, cx + 1.8, cy + 2.6, bombR, PAPER_SHADOW_FILL);
            fillDisc(ctx, cx, cy, bombR, '#262120');
            ctx.beginPath(); ctx.arc(cx, cy, bombR, 0, Math.PI * 2); ctx.strokeStyle = sig.inkColor; ctx.lineWidth = 2.2; ctx.stroke();
            fillDisc(ctx, cx - bombR * 0.28, cy - bombR * 0.28, bombR * 0.24, '#6B625C');
            fillShadowedStar(ctx, cx + bombR * 0.72, cy - bombR * 0.78, 6, bombR * 0.58, bombR * 0.24, t * 24, '#FFF29C', 1, 1.4);
          }
          if (isBlast && t < 0.14) fillShadowedStar(ctx, cx, cy, 10, u * 0.72, u * 0.42, i * 0.25, '#FFF8D6', 2, 2.6);
          const rawR = u * (isBlast ? 0.5 + pop * 0.62 : 0.44 + pop * 0.42) * tailShrink;
          clampBurstToViewportInto(cx, cy, rawR, width, u * (isBlast ? 0.44 : 0.4), clipTopY, SCRATCH_CLAMP_OUT);
          if (isBlast && t >= 0.08 && t <= 0.86) {
            const ringU = easeOutCubic(clamp((t - 0.08) / 0.78, 0, 1));
            const ringR = SCRATCH_CLAMP_OUT.r * (0.72 + ringU * 0.72);
            const ringOp = (1 - ringU) * fade;
            ctx.beginPath(); ctx.arc(SCRATCH_CLAMP_OUT.x + 1.4, SCRATCH_CLAMP_OUT.y + 2, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = Math.max(1.5, 5.2 * ringOp); ctx.stroke();
            ctx.beginPath(); ctx.arc(SCRATCH_CLAMP_OUT.x, SCRATCH_CLAMP_OUT.y, ringR, 0, Math.PI * 2);
            ctx.strokeStyle = sig.primaryColor || '#FF5A1F'; ctx.lineWidth = Math.max(1.2, 3.6 * ringOp); ctx.stroke();
          }
          drawLayeredPaperStarburst(ctx, SCRATCH_CLAMP_OUT.x, SCRATCH_CLAMP_OUT.y, SCRATCH_CLAMP_OUT.r, 11, isBlast ? i * 0.3 + t * 0.4 : t * 0.45 + i * 0.4, '#D97706', '#F59E0B', '#FCE172', sig.inkColor);

          const puffN = isBlast ? 4 : 3;
          const puffOrbit = SCRATCH_CLAMP_OUT.r * (isBlast ? 0.78 + t * 0.15 : 0.72 + t * 0.2);
          const puffR = u * ((isBlast ? 0.16 : 0.15) + t * 0.06);
          for (let k = 0; k < puffN; k++) {
            const ang = (k / puffN) * Math.PI * 2 + (isBlast ? 0.42 + i * 0.6 : 0.55 + i * 0.7);
            const rawPx = SCRATCH_CLAMP_OUT.x + Math.cos(ang) * puffOrbit;
            const px = width > 0 ? clamp(rawPx, 16, Math.max(16, width - 16)) : rawPx;
            drawPaperPuff(ctx, px, SCRATCH_CLAMP_OUT.y + Math.sin(ang) * puffOrbit, puffR, BLAST_PUFF_LOBES, 2.2, 3.0, true, 4);
          }

          if (!isBlast) {
            const scrapDist = SCRATCH_CLAMP_OUT.r * (0.82 + easeOutCubic(t) * 0.42);
            for (let k = 0; k < 6; k++) {
              const ang = (k / 6) * Math.PI * 2 + 0.2 + i * 0.3;
              const sx = cx + Math.cos(ang) * scrapDist;
              const sy = cy + Math.sin(ang) * scrapDist;
              const sr = 4.6 + (k & 1) * 2.1;
              const rot = ang + t * 2.2;
              const x1 = sx + Math.cos(rot) * sr; const y1 = sy + Math.sin(rot) * sr;
              const x2 = sx + Math.cos(rot + 2.2) * sr; const y2 = sy + Math.sin(rot + 2.2) * sr;
              const x3 = sx + Math.cos(rot - 2.1) * sr; const y3 = sy + Math.sin(rot - 2.1) * sr;
              ctx.beginPath(); ctx.moveTo(x1 + 1.3, y1 + 1.9); ctx.lineTo(x2 + 1.3, y2 + 1.9); ctx.lineTo(x3 + 1.3, y3 + 1.9); ctx.closePath();
              ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
              ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.lineTo(x3, y3); ctx.closePath();
              ctx.fillStyle = k % 3 === 0 ? DEFAULT_CORE : k % 3 === 1 ? '#FCE172' : '#148A52'; ctx.fill();
            }
          }
        }
        break;
      }

      case 'prism-beam': {
        const rects = sig.slotRects;
        const fx = rects[0].x + rects[0].w * 0.5; const fy = rects[0].y + rects[0].h * 0.5;
        const lastR = rects[rects.length - 1];
        const lx = lastR.x + lastR.w * 0.5; const ly = lastR.y + lastR.h * 0.5;
        const bx = sig.boardRect ? sig.boardRect.x : 0;
        const bw = sig.boardRect ? sig.boardRect.w : width;
        const bh = sig.boardRect ? sig.boardRect.h : height;
        let sx = bx; let sy = fy; let ex = bx + bw; let ey = fy;
        if (rects.length >= 2 && Math.hypot(lx - fx, ly - fy) > 12) {
          const dx = lx - fx; const dy = ly - fy;
          const len = Math.hypot(dx, dy) || 1;
          const pad = Math.max(bw, bh) * 0.35;
          sx = fx - (dx / len) * pad; sy = fy - (dy / len) * pad;
          ex = lx + (dx / len) * pad; ey = ly + (dy / len) * pad;
        }
        const bdx = ex - sx; const bdy = ey - sy;
        const blen = Math.hypot(bdx, bdy) || 1;
        const bnx = -bdy / blen; const bny = bdx / blen;
        const beamW = 18 * sig.intensity * (t < 0.2 ? 0.6 + (t / 0.2) * 0.7 : 1.3 - t * 0.9);
        strokeShadowedSeg(ctx, sx, sy, ex, ey, DEFAULT_CORE, beamW + 4.5, beamW + 7, 1.8, 2.6);
        const stripW = Math.max(2, beamW * 0.52);
        ctx.lineWidth = stripW;
        ctx.beginPath(); ctx.moveTo(sx - bnx * 4.5, sy - bny * 4.5); ctx.lineTo(ex - bnx * 4.5, ey - bny * 4.5); ctx.strokeStyle = '#2BA8D9'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx + bnx * 4.5, sy + bny * 4.5); ctx.lineTo(ex + bnx * 4.5, ey + bny * 4.5); ctx.strokeStyle = '#D94826'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.strokeStyle = '#FAD54A'; ctx.stroke();
        ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(ex, ey); ctx.strokeStyle = sig.coreColor; ctx.lineWidth = Math.max(2, beamW * 0.34); ctx.stroke();
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          const spike = rectUnit(r) * (0.42 + pop * 0.35);
          fillShadowedStar(ctx, r.x + r.w * 0.5, r.y + r.h * 0.5, 4, spike, spike * 0.2, Math.PI * 0.25, sig.coreColor, 1.6, 2.2);
        }
        break;
      }

      case 'sky-lightning': {
        const topY = sig.boardRect ? Math.max(0, sig.boardRect.y - 36) : 0;
        const bucket = Math.floor(sig.ageMs / 46);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r);
          const cnt = buildJaggedPointsInto(cx + ((i & 1) === 0 ? -10 : 10), Math.min(topY, cy - 140), cx, cy, 8, 20, sig.seed + i * 97, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, SCRATCH_JAGGED_A, cnt, [[DEFAULT_CORE, 7.2 * fade], [sig.primaryColor, 4.8 * fade], [sig.coreColor, 2.1 * fade]], 8.5 * fade, 1.8, 2.5);
          if (cnt > 4) {
            SCRATCH_BRANCH_START.x = SCRATCH_JAGGED_A[3].x;
            SCRATCH_BRANCH_START.y = SCRATCH_JAGGED_A[3].y;
            const c1 = buildJaggedPointsInto(SCRATCH_BRANCH_START.x, SCRATCH_BRANCH_START.y, SCRATCH_BRANCH_START.x - u * 0.45, SCRATCH_BRANCH_START.y + u * 0.5, 3, 9, sig.seed + i * 31, bucket, SCRATCH_JAGGED_B);
            strokeLayers(ctx, SCRATCH_JAGGED_B, c1, [[sig.secondaryColor, 2.6 * fade]], 4.2 * fade, 1.4, 2);
            const c2 = buildJaggedPointsInto(SCRATCH_BRANCH_START.x, SCRATCH_BRANCH_START.y, SCRATCH_BRANCH_START.x + u * 0.48, SCRATCH_BRANCH_START.y + u * 0.42, 3, 9, sig.seed + i * 31, bucket, SCRATCH_JAGGED_B);
            strokeLayers(ctx, SCRATCH_JAGGED_B, c2, [[sig.secondaryColor, 2.6 * fade]], 4.2 * fade, 1.4, 2);
          }
          drawLayeredPaperStarburst(ctx, cx, cy, u * (0.34 + pop * 0.38), 9, t * 1.4 + i, sig.primaryColor, sig.secondaryColor, '#FAD54A', sig.inkColor);
        }
        break;
      }

      case 'ricochet-bolt': {
        const rects = sig.slotRects;
        const bucket = Math.floor(sig.ageMs / 50);
        if (rects.length === 1 && sig.boardRect) {
          const cx = rects[0].x + rects[0].w * 0.5; const cy = rects[0].y + rects[0].h * 0.5;
          const c1 = buildJaggedPointsInto(sig.boardRect.x + 12, cy - 36, cx, cy, 5, 9, sig.seed, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, SCRATCH_JAGGED_A, c1, [[DEFAULT_CORE, 5.2 * fade], [sig.primaryColor || '#EE6C29', 3.4 * fade], ['#FAD54A', 1.6 * fade]], 6.2 * fade, 1.6, 2.2);
          const c2 = buildJaggedPointsInto(cx, cy, sig.boardRect.x + sig.boardRect.w - 12, cy + 34, 5, 9, sig.seed + 53, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, SCRATCH_JAGGED_A, c2, [[DEFAULT_CORE, 5.2 * fade], [sig.primaryColor || '#EE6C29', 3.4 * fade], ['#FAD54A', 1.6 * fade]], 6.2 * fade, 1.6, 2.2);
        } else {
          for (let i = 0; i < rects.length - 1; i++) {
            const a = rects[i]; const b = rects[i + 1];
            const cnt = buildJaggedPointsInto(a.x + a.w * 0.5, a.y + a.h * 0.5, b.x + b.w * 0.5, b.y + b.h * 0.5, 5, 9, sig.seed + i * 53, bucket, SCRATCH_JAGGED_A);
            strokeLayers(ctx, SCRATCH_JAGGED_A, cnt, [[DEFAULT_CORE, 5.2 * fade], [sig.primaryColor || '#EE6C29', 3.4 * fade], ['#FAD54A', 1.6 * fade]], 6.2 * fade, 1.6, 2.2);
          }
        }
        for (let i = 0; i < rects.length; i++) {
          const r = rects[i];
          const rad = rectUnit(r) * (0.38 + pop * 0.46) * tailShrink;
          drawLayeredPaperStarburst(ctx, r.x + r.w * 0.5, r.y + r.h * 0.5, rad, 10, t * 0.9 + i * 0.5, '#D94826', sig.primaryColor || '#F29D2E', '#FAD54A', sig.inkColor);
        }
        break;
      }

      case 'inferno-wave': {
        const finaleBoost = sig.isWildfireFinale ? 1.2 : 1.0;
        const flarePop = easeOutBack(Math.min(1, t / 0.24));
        const emberFade = t < 0.52 ? 1 : 1 - (t - 0.52) / 0.48;
        const plumeScale = (0.72 + 0.28 * flarePop) * (t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3);

        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5;
          const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * Math.min(2.45, sig.intensity) * finaleBoost;

          // 1. Leaping wildfire flame bridge from the preceding burning card (t = 0..0.72)
          if (i === 0 && sig.bridgeFrom && t < 0.74) {
            const bf = sig.bridgeFrom;
            const bridgeU = clamp(t / 0.34, 0, 1);
            const bridgeFade = t < 0.4 ? 1 : 1 - (t - 0.4) / 0.34;
            const headT = easeOutExpo(bridgeU);
            const mx = (bf.x + cx) * 0.5;
            const my = (bf.y + cy) * 0.5 - Math.min(34, Math.hypot(cx - bf.x, cy - bf.y) * 0.24);
            ensurePolyCapacity(SCRATCH_POLY_PTS, 11);
            for (let s = 0; s <= 10; s++) {
              const frac = (s / 10) * headT;
              sampleQuadInto(bf.x, bf.y, mx, my, cx, cy, frac, SCRATCH_PT_A);
              const lick = Math.sin(frac * Math.PI * 3.5 - t * 22 + sig.seed) * 6.5 * Math.sin(frac * Math.PI);
              SCRATCH_POLY_PTS[s].x = SCRATCH_PT_A.x + lick * 0.45;
              SCRATCH_POLY_PTS[s].y = SCRATCH_PT_A.y - Math.abs(lick) * 0.75;
            }
            const bw = (sig.isIgnitionSpark ? 5.2 : 7.6 + (sig.isWildfireFinale ? 2 : 0)) * bridgeFade;
            strokeLayers(ctx, SCRATCH_POLY_PTS, 11, [
              [DEFAULT_CORE, bw * 1.48],
              ['#D92B1C', bw * 1.15],
              ['#FF6B1A', bw * 0.74],
              ['#FFF29C', bw * 0.34],
            ], bw * 1.68, 1.4, 2.0);
            for (let eIdx = 0; eIdx < 3; eIdx++) {
              const eu = clamp(headT - eIdx * 0.16, 0.05, 0.98);
              sampleQuadInto(bf.x, bf.y, mx, my - 6, cx, cy, eu, SCRATCH_PT_B);
              const er = (5.4 - eIdx * 1.1) * bridgeFade;
              fillShadowedStar(ctx, SCRATCH_PT_B.x, SCRATCH_PT_B.y - eIdx * 3, 4, er, er * 0.36, t * 9 + eIdx, '#FFF8D6', 1, 1.4);
            }
          }

          // Act 1 ignition precursor (`fire` event before `Burn` damage): crisp glowing ember ring + darting sparks!
          if (sig.isIgnitionSpark) {
            if (emberFade > 0.02) {
              const ringR = u * (0.3 + flarePop * 0.24) * emberFade;
              ctx.beginPath();
              ctx.arc(cx + 1.4, cy + 2, ringR, 0, Math.PI * 2);
              ctx.strokeStyle = PAPER_SHADOW_FILL;
              ctx.lineWidth = 5 * emberFade;
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
              ctx.strokeStyle = '#FF6B1A';
              ctx.lineWidth = 3.4 * emberFade;
              ctx.stroke();
              ctx.beginPath();
              ctx.arc(cx, cy, ringR * 0.74, 0, Math.PI * 2);
              ctx.strokeStyle = '#FFE066';
              ctx.lineWidth = 2 * emberFade;
              ctx.stroke();
            }
            const spFade = t < 0.12 ? t / 0.12 : 1 - (t - 0.12) / 0.88;
            if (spFade > 0.02) {
              for (let k = 0; k < 3; k++) {
                const ang = (sig.seed & 15) * 0.4 + k * 2.1 + t * 4;
                const rad = u * (0.2 + t * 0.28);
                fillShadowedStar(ctx, cx + Math.cos(ang) * rad, cy + Math.sin(ang) * rad - t * 14, 4, 5.5 * spFade, 2 * spFade, ang, '#FFF8D6', 1, 1.4);
              }
            }
            continue;
          }

          // 2. Molten ember starburst halo glowing softly behind the flame base
          if (emberFade > 0.02) {
            const coalR = u * (0.26 + flarePop * 0.26) * emberFade;
            drawLayeredPaperStarburst(
              ctx,
              cx,
              cy + r.h * 0.1,
              coalR,
              9,
              t * 1.4 + i * 0.7 + (sig.seed & 7) * 0.2,
              '#D92B1C',
              sig.primaryColor || '#FF6B1A',
              '#FFE066',
              sig.inkColor,
            );
          }

          // 3. Organic 5-Tongue Roaring Paper-Cut Flame Plume with rounded teardrop belly (zero flat scissor edge!)
          if (plumeScale > 0.02) {
            const baseY = r.y + r.h * 0.72 - t * 22;
            for (let li = 0; li < 4; li++) {
              const isRim = li === 0;
              const isCore = li === 3;
              const sc = isRim ? 1.1 : li === 1 ? 0.98 : li === 2 ? 0.74 : 0.46;
              const col = isRim
                ? DEFAULT_CORE
                : li === 1
                  ? '#D92B1C'
                  : li === 2
                    ? (sig.primaryColor || '#FF6B1A')
                    : '#FFE875';
              const swaySign = li === 1 ? 1 : li === 2 ? -1.15 : 0.75;
              const fMin = isCore ? -1 : -2;
              const fMax = isCore ? 1 : 2;
              for (let f = fMin; f <= fMax; f++) {
                const absF = Math.abs(f);
                const xSpread = f * u * 0.15;
                const bx = cx + xSpread;
                // Curved base arc: outer tongues sit slightly higher & tuck inward into the rounded hearth belly
                const by = baseY - absF * absF * 3.8;
                const hFactor = absF === 0 ? 1.12 : absF === 1 ? 0.84 : 0.58;
                const h = u * hFactor * sc * plumeScale;
                const w = u * (absF === 0 ? 0.27 : absF === 1 ? 0.2 : 0.15) * sc * (0.74 + 0.26 * plumeScale);
                const belly = w * (absF === 0 ? 0.92 : 0.78);
                const lean = f * u * 0.095;
                const flicker = Math.sin(t * 20 + f * 2.1 + i * 1.3 + (sig.seed & 15)) * (7 + absF * 2.4) * swaySign;
                const tipX = bx + lean + flicker;
                const tipY = by - h;
                const midL = bx - w * 1.08 + flicker * 0.35;
                const midR = bx + w * 1.08 + flicker * 0.35;

                if (isRim) {
                  ctx.beginPath();
                  ctx.moveTo(bx - w + 1.8, by + 2.4);
                  ctx.bezierCurveTo(midL + 1.8, by - h * 0.38 + 2.4, tipX - w * 0.4 + 1.8, by - h * 0.78 + 2.4, tipX + 1.8, tipY + 2.4);
                  ctx.bezierCurveTo(tipX + w * 0.4 + 1.8, by - h * 0.78 + 2.4, midR + 1.8, by - h * 0.38 + 2.4, bx + w + 1.8, by + 2.4);
                  ctx.quadraticCurveTo(bx + 1.8, by + belly + 2.4, bx - w + 1.8, by + 2.4);
                  ctx.closePath();
                  ctx.fillStyle = PAPER_SHADOW_FILL;
                  ctx.fill();
                }

                ctx.beginPath();
                ctx.moveTo(bx - w, by);
                ctx.bezierCurveTo(midL, by - h * 0.38, tipX - w * 0.4, by - h * 0.78, tipX, tipY);
                ctx.bezierCurveTo(tipX + w * 0.4, by - h * 0.78, midR, by - h * 0.38, bx + w, by);
                ctx.quadraticCurveTo(bx, by + belly, bx - w, by);
                ctx.closePath();
                ctx.fillStyle = col;
                ctx.fill();
              }
            }

            // Rounded white-hot incandescent heart inside central flame
            const coreH = u * 0.36 * plumeScale;
            const coreW = u * 0.12 * plumeScale;
            ctx.beginPath();
            ctx.moveTo(cx - coreW, baseY - 1);
            ctx.quadraticCurveTo(cx - coreW * 0.85, baseY - coreH * 0.55, cx + Math.sin(t * 24 + i) * 3, baseY - coreH);
            ctx.quadraticCurveTo(cx + coreW * 0.85, baseY - coreH * 0.55, cx + coreW, baseY - 1);
            ctx.quadraticCurveTo(cx, baseY + coreW * 0.85, cx - coreW, baseY - 1);
            ctx.closePath();
            ctx.fillStyle = '#FFFDF0';
            ctx.fill();
          }

          // 4. Spiraling thermal sparks rising cleanly out of the blaze crown
          const sparkFade = t < 0.1 ? t / 0.1 : t < 0.75 ? 1 : 1 - (t - 0.75) / 0.25;
          if (sparkFade > 0.02) {
            const sparkCount = sig.isWildfireFinale || sig.intensity >= 1.85 ? 6 : sig.intensity >= 1.48 ? 4 : 3;
            for (let k = 0; k < sparkCount; k++) {
              const phase = (sig.seed & 31) * 0.37 + k * 2.09;
              const sx = cx + Math.sin(t * 9 + phase) * u * (0.28 + k * 0.07);
              const sy = r.y + r.h * 0.42 - t * (u * 0.84 + k * 12) - k * 7;
              const sr = (k === 0 ? 7.2 : 5.4) * sparkFade * (sig.isWildfireFinale ? 1.15 : 1);
              fillShadowedStar(ctx, sx, sy, 4, sr, sr * 0.32, t * 7 + phase, k === 0 ? '#FFFDF0' : '#FFE066', 1, 1.5);
            }
          }
        }
        break;
      }

      case 'katana-slash': {
        const swipe = easeOutExpo(Math.min(1, t / 0.3));
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const span = Math.hypot(r.w, r.h) * (0.78 + pop * 0.34) * sig.intensity;
          ctx.save();
          ctx.translate(r.x + r.w * 0.5, r.y + r.h * 0.5);
          ctx.rotate(sig.slashAngleRad + ((i & 1) === 1 ? 0.14 : 0));
          const x0 = -span * 0.62;
          const x1 = lerp(x0, span * 0.62, swipe);
          const belly = (14 + sig.intensity * 6) * (1 - t * 0.65);
          const xm = (x0 + x1) * 0.5;
          ctx.beginPath(); ctx.moveTo(x0 + 1.8, 2.4); ctx.quadraticCurveTo(xm + 1.8, -belly + 2.4, x1 + 1.8, 2.4); ctx.quadraticCurveTo(xm + 1.8, -belly * 0.25 + 2.4, x0 + 1.8, 2.4); ctx.closePath();
          ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
          ctx.beginPath(); ctx.moveTo(x0, 0); ctx.quadraticCurveTo(xm, -belly, x1, 0); ctx.quadraticCurveTo(xm, -belly * 0.25, x0, 0); ctx.closePath();
          ctx.fillStyle = sig.primaryColor; ctx.fill();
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
          const armR = rectUnit(r) * sig.intensity * (0.36 + pop * 0.24);
          const spin = t * Math.PI * 4.5 + i * 0.9;
          ctx.save();
          ctx.translate(r.x + r.w * 0.5, r.y + r.h * 0.5);
          for (let a = 0; a < 2; a++) {
            const ba = spin + a * Math.PI;
            ctx.beginPath(); ctx.arc(1.5, 2.2, armR * 0.88, ba - 1.15, ba); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 5.2 * fade; ctx.stroke();
            ctx.beginPath(); ctx.arc(0, 0, armR * 0.88, ba - 1.15, ba); ctx.strokeStyle = sig.secondaryColor; ctx.lineWidth = 3.8 * fade; ctx.stroke();
          }
          ctx.rotate(spin);
          const w = armR * 0.26;
          for (let pass = 0; pass < 2; pass++) {
            const ox = pass === 0 ? 1.8 : 0; const oy = pass === 0 ? 2.4 : 0;
            ctx.beginPath();
            ctx.moveTo(-w + ox, -armR + oy); ctx.lineTo(w + ox, -armR + oy); ctx.lineTo(w + ox, -w + oy);
            ctx.lineTo(armR + ox, -w + oy); ctx.lineTo(armR + ox, w + oy); ctx.lineTo(w + ox, w + oy);
            ctx.lineTo(w + ox, armR + oy); ctx.lineTo(-w + ox, armR + oy); ctx.lineTo(-w + ox, w + oy);
            ctx.lineTo(-armR + ox, w + oy); ctx.lineTo(-armR + ox, -w + oy); ctx.lineTo(-w + ox, -w + oy);
            ctx.closePath();
            ctx.fillStyle = pass === 0 ? PAPER_SHADOW_FILL : sig.primaryColor; ctx.fill();
          }
          fillDisc(ctx, 0, 0, w * 0.72, sig.coreColor);
          ctx.restore();
        }
        break;
      }

      case 'chain-harpoon': {
        const rects = sig.slotRects;
        const snap = Math.min(1, easeOutBack(Math.min(1, t / 0.32)));
        const bucket = Math.floor(sig.ageMs / 46);
        const drawChainSeg = (ax: number, ay: number, bx: number, by: number, segIdx: number) => {
          const dx = bx - ax; const dy = by - ay;
          const dist = Math.hypot(dx, dy) || 1;
          const ang = Math.atan2(dy, dx);
          const links = clamp(Math.floor(dist / 15), 5, 16);
          const arcCnt = buildJaggedPointsInto(ax, ay, ax + dx * Math.min(1, snap), ay + dy * Math.min(1, snap), 6, Math.min(16, dist * 0.09), sig.seed + segIdx * 41, bucket, SCRATCH_JAGGED_A);
          strokeLayers(ctx, SCRATCH_JAGGED_A, arcCnt, [[sig.secondaryColor, 4.4 * fade], [sig.coreColor, 1.8 * fade]], 5.6 * fade, 1.2, 1.6);
          for (let k = 0; k < links; k++) {
            const u = ((k + 0.5) / links) * snap;
            const ry = (k & 1) === 0 ? 4.8 : 2.8;
            ctx.save();
            ctx.translate(ax + dx * u, ay + dy * u);
            ctx.rotate(ang);
            ctx.beginPath(); ctx.ellipse(1.4, 2.0, 8.2, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.2; ctx.stroke();
            ctx.beginPath(); ctx.ellipse(0, 0, 8.2, ry, 0, 0, Math.PI * 2); ctx.strokeStyle = (k & 1) === 0 ? sig.primaryColor : sig.secondaryColor; ctx.lineWidth = 3.1; ctx.stroke();
            ctx.restore();
          }
          drawLayeredPaperStarburst(ctx, ax, ay, 21 * fade, 8, t * 2.4 + segIdx, sig.primaryColor, sig.secondaryColor, sig.coreColor, sig.inkColor);
          drawLayeredPaperStarburst(ctx, bx, by, 21 * fade, 8, -t * 2.4 + segIdx, sig.primaryColor, sig.secondaryColor, sig.coreColor, sig.inkColor);
          if (t >= 0.14 && t <= 0.88) {
            const ringU = easeOutCubic(clamp((t - 0.14) / 0.74, 0, 1));
            const ringR = 14 + ringU * 26;
            ctx.beginPath(); ctx.arc(ax, ay, ringR, 0, Math.PI * 2); ctx.strokeStyle = sig.secondaryColor; ctx.lineWidth = Math.max(1, 2.6 * (1 - ringU) * fade); ctx.stroke();
            ctx.beginPath(); ctx.arc(bx, by, ringR, 0, Math.PI * 2); ctx.strokeStyle = sig.secondaryColor; ctx.lineWidth = Math.max(1, 2.6 * (1 - ringU) * fade); ctx.stroke();
          }
        };
        if (rects.length >= 2) {
          for (let i = 0; i < rects.length - 1; i++) {
            drawChainSeg(rects[i].x + rects[i].w * 0.5, rects[i].y + rects[i].h * 0.5, rects[i + 1].x + rects[i + 1].w * 0.5, rects[i + 1].y + rects[i + 1].h * 0.5, i);
          }
        } else {
          const r = rects[0];
          drawChainSeg(r.x - 10, r.y - 10, r.x + r.w + 10, r.y + r.h + 10, 0);
          drawChainSeg(r.x + r.w + 10, r.y - 10, r.x - 10, r.y + r.h + 10, 1);
        }
        break;
      }

      case 'magnet-field': {
        const pull = 1 - easeOutCubic(Math.min(1, t / 0.65)) * 0.45;
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * sig.intensity;
          const rx = u * 0.62 * pull; const ry = u * 0.44 * pull;
          for (let side = -1; side <= 1; side += 2) {
            const sa = side < 0 ? Math.PI * 0.4 : -Math.PI * 0.6;
            const ea = side < 0 ? Math.PI * 1.6 : Math.PI * 0.6;
            for (let si = 0; si < 2; si++) {
              const sc = si === 0 ? 0.72 : 1.06;
              ctx.beginPath(); ctx.ellipse(cx + side * rx * 0.38 + 1.4, cy + 2, rx * 0.55 * sc, ry * sc, 0, sa, ea);
              ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.6 * fade; ctx.stroke();
              ctx.beginPath(); ctx.ellipse(cx + side * rx * 0.38, cy, rx * 0.55 * sc, ry * sc, 0, sa, ea);
              ctx.strokeStyle = side < 0 ? '#D94826' : '#2B79B8'; ctx.lineWidth = 3.2 * fade; ctx.stroke();
            }
          }
          const snapR = u * 0.24 * (1 - t * 0.4);
          fillShadowedStar(ctx, cx, cy, 4, snapR, snapR * 0.24, t * 4, sig.coreColor, 1.2, 1.8);
        }
        break;
      }

      case 'frost-nova': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const spokeLen = rectUnit(r) * sig.intensity * (0.3 + pop * 0.52);
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + t * 0.2;
            const ex = cx + Math.cos(ang) * spokeLen;
            const ey = cy + Math.sin(ang) * spokeLen;
            strokeShadowedSeg(ctx, cx, cy, ex, ey, sig.primaryColor, 3.0 * fade, 4.4 * fade, 1.4, 2, sig.coreColor, 1.4 * fade);
            const mx = cx + Math.cos(ang) * spokeLen * 0.62;
            const my = cy + Math.sin(ang) * spokeLen * 0.62;
            const barb = spokeLen * 0.24;
            strokeShadowedSeg(ctx, mx, my, mx + Math.cos(ang - 0.65) * barb, my + Math.sin(ang - 0.65) * barb, sig.coreColor, 1.8 * fade, 2.8 * fade, 1.2, 1.6);
            strokeShadowedSeg(ctx, mx, my, mx + Math.cos(ang + 0.65) * barb, my + Math.sin(ang + 0.65) * barb, sig.coreColor, 1.8 * fade, 2.8 * fade, 1.2, 1.6);
          }
          drawLayeredPaperStarburst(ctx, cx, cy, spokeLen * 0.56, 6, Math.PI / 6 - t * 0.35, sig.primaryColor, sig.secondaryColor, DEFAULT_CORE, sig.inkColor);
        }
        break;
      }

      case 'gold-fountain': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * sig.intensity;
          clampBurstToViewportInto(cx, cy, u * (0.32 + pop * 0.44), width, u * 0.38, clipTopY, SCRATCH_CLAMP_OUT);
          drawLayeredPaperStarburst(ctx, SCRATCH_CLAMP_OUT.x, SCRATCH_CLAMP_OUT.y, SCRATCH_CLAMP_OUT.r, 12, t * 1.1, '#C98A1A', '#EBBA34', '#FFE670', sig.inkColor);
          const ch = u * (0.55 + pop * 0.4); const cw = u * (0.34 + pop * 0.24);
          for (let pass = 0; pass < 2; pass++) {
            const ox = pass === 0 ? 1.5 : 0; const oy = pass === 0 ? 2 : 0;
            ctx.beginPath();
            ctx.moveTo(cx + ox, cy - ch + oy); ctx.lineTo(cx + 5 + ox, cy - 5 + oy);
            ctx.lineTo(cx + cw + ox, cy + oy); ctx.lineTo(cx + 5 + ox, cy + 5 + oy);
            ctx.lineTo(cx + ox, cy + ch + oy); ctx.lineTo(cx - 5 + ox, cy + 5 + oy);
            ctx.lineTo(cx - cw + ox, cy + oy); ctx.lineTo(cx - 5 + ox, cy - 5 + oy);
            ctx.closePath();
            ctx.fillStyle = pass === 0 ? PAPER_TIER_SHADOW : sig.coreColor; ctx.fill();
          }
          const headU = easeOutCubic(clamp(t / 0.56, 0, 1));
          const tailU = easeInQuad(clamp((t - 0.16) / 0.84, 0, 1)) * 0.92;
          const spanU = headU - tailU;
          if (spanU > 0.02) {
            ensurePolyCapacity(SCRATCH_POLY_PTS, 9);
            for (let side = -1; side <= 1; side += 2) {
              const p0x = cx;
              const p0y = cy - u * 0.06;
              const p1x = cx + side * u * 0.36;
              const p1y = cy - u * (0.84 + t * 0.08);
              const p2x = cx + side * u * 0.72;
              const p2y = cy + u * (0.04 + t * 0.18);
              for (let s = 0; s <= 8; s++) {
                sampleQuadInto(p0x, p0y, p1x, p1y, p2x, p2y, tailU + (s / 8) * spanU, SCRATCH_POLY_PTS[s]);
              }
              strokeLayers(ctx, SCRATCH_POLY_PTS, 9, [
                [sig.primaryColor || '#F5B800', 3.4 * fade],
                [sig.secondaryColor || '#FDE047', 1.8 * fade],
              ], 4.4 * fade, 1.4, 2.0);
              for (let k = 0; k < 3; k++) {
                const du = clamp(headU - k * 0.18, 0.02, 0.98);
                if (du < tailU) continue;
                sampleQuadInto(p0x, p0y, p1x, p1y, p2x, p2y, du, SCRATCH_PT_A);
                const dr = (4.6 - k * 0.8) * fade;
                fillDisc(ctx, SCRATCH_PT_A.x + 1.2, SCRATCH_PT_A.y + 1.8, dr, PAPER_SHADOW_FILL);
                fillDisc(ctx, SCRATCH_PT_A.x, SCRATCH_PT_A.y, dr, k === 0 ? '#FFFDF0' : sig.secondaryColor);
              }
            }
          }
        }
        break;
      }

      case 'clock-warp': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const dialR = rectUnit(r) * (0.36 + pop * 0.28) * sig.intensity;
          ctx.beginPath(); ctx.arc(cx + 1.5, cy + 2.2, dialR, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 4.8 * fade; ctx.stroke();
          ctx.beginPath(); ctx.arc(cx, cy, dialR, 0, Math.PI * 2); ctx.strokeStyle = sig.primaryColor; ctx.lineWidth = 3.2 * fade; ctx.stroke();
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            const inner = k % 3 === 0 ? dialR * 0.72 : dialR * 0.84;
            ctx.beginPath(); ctx.moveTo(cx + Math.cos(ang) * inner, cy + Math.sin(ang) * inner); ctx.lineTo(cx + Math.cos(ang) * dialR, cy + Math.sin(ang) * dialR);
            ctx.strokeStyle = sig.coreColor; ctx.lineWidth = k % 3 === 0 ? 2.2 : 1.2; ctx.stroke();
          }
          const a1 = -Math.PI * 0.5 + t * Math.PI * 7.5;
          const a2 = -Math.PI * 0.5 - t * Math.PI * 2.5;
          strokeShadowedSeg(ctx, cx, cy, cx + Math.cos(a1) * dialR * 0.78, cy + Math.sin(a1) * dialR * 0.78, sig.coreColor, 2.6 * fade, 3.6 * fade, 1.2, 1.8);
          strokeShadowedSeg(ctx, cx, cy, cx + Math.cos(a2) * dialR * 0.52, cy + Math.sin(a2) * dialR * 0.52, sig.secondaryColor, 2.6 * fade, 3.6 * fade, 1.2, 1.8);
          fillDisc(ctx, cx, cy, 4, sig.coreColor);
        }
        break;
      }

      case 'pinata-burst': {
        ensurePolyCapacity(SCRATCH_POLY_PTS, 6);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * sig.intensity;
          clampBurstToViewportInto(cx, cy, u * (0.34 + pop * 0.46) * tailShrink, width, u * 0.38, clipTopY, SCRATCH_CLAMP_OUT);
          drawLayeredPaperStarburst(ctx, SCRATCH_CLAMP_OUT.x, SCRATCH_CLAMP_OUT.y, SCRATCH_CLAMP_OUT.r, 12, t * 0.8 + i, sig.primaryColor || '#D13B32', sig.secondaryColor || '#EE6C29', '#FBD444', sig.inkColor);
          const len = u * (0.3 + easeOutCubic(t) * 0.78);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + 0.3;
            const ca = Math.cos(ang); const sa = Math.sin(ang);
            for (let s = 0; s <= 5; s++) {
              const frac = s / 5;
              const perp = Math.sin(frac * Math.PI * 3 + t * 10 + k) * 6;
              SCRATCH_POLY_PTS[s].x = cx + ca * len * frac - sa * perp;
              SCRATCH_POLY_PTS[s].y = cy + sa * len * frac + ca * perp;
            }
            strokeLayers(ctx, SCRATCH_POLY_PTS, 6, [[RAINBOW_PALETTE[k % RAINBOW_PALETTE.length], 3.2 * fade]], 4.2 * fade, 1.4, 2, PAPER_TIER_SHADOW);
          }
        }
        break;
      }

      case 'spotlight-lock': {
        const pad = (1 - easeOutBack(Math.min(1, t / 0.34))) * 16 + 4;
        ensurePolyCapacity(SCRATCH_POLY_PTS, 3);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const topY = sig.boardRect ? sig.boardRect.y - 24 : cy - 120;
          ctx.beginPath(); ctx.moveTo(cx - 10, topY); ctx.lineTo(cx + 10, topY); ctx.lineTo(r.x + r.w + 8, r.y + r.h); ctx.lineTo(r.x - 8, r.y + r.h); ctx.closePath();
          ctx.save(); ctx.globalAlpha = clamp(fade * 0.24, 0, 1); ctx.fillStyle = sig.primaryColor; ctx.fill(); ctx.restore();
          const l = r.x - pad; const rt = r.x + r.w + pad; const tp = r.y - pad; const bt = r.y + r.h + pad;
          const cr = Math.min(r.w, r.h) * 0.26;
          const drawCorner = (x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) => {
            SCRATCH_POLY_PTS[0].x = x0; SCRATCH_POLY_PTS[0].y = y0;
            SCRATCH_POLY_PTS[1].x = x1; SCRATCH_POLY_PTS[1].y = y1;
            SCRATCH_POLY_PTS[2].x = x2; SCRATCH_POLY_PTS[2].y = y2;
            strokeLayers(ctx, SCRATCH_POLY_PTS, 3, [[sig.primaryColor, 3.2 * fade]], 4.6 * fade, 1.4, 2);
          };
          drawCorner(l, tp + cr, l, tp, l + cr, tp);
          drawCorner(rt - cr, tp, rt, tp, rt, tp + cr);
          drawCorner(rt, bt - cr, rt, bt, rt - cr, bt);
          drawCorner(l + cr, bt, l, bt, l, bt - cr);
          fillDisc(ctx, cx + 1, cy + 1.5, 4.5, PAPER_SHADOW_FILL);
          fillDisc(ctx, cx, cy, 4.5, sig.coreColor);
        }
        break;
      }

      case 'abyss-vortex': {
        ensurePolyCapacity(SCRATCH_POLY_PTS, 13);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const maxR = rectUnit(r) * sig.intensity * (0.48 + pop * 0.24);
          for (let arm = 0; arm < 3; arm++) {
            const base = (arm * Math.PI * 2) / 3 + t * 5.2;
            for (let s = 0; s <= 12; s++) {
              const frac = s / 12;
              const rad = maxR * (1 - frac * 0.78);
              const ang = base + frac * Math.PI * 1.45;
              SCRATCH_POLY_PTS[s].x = cx + Math.cos(ang) * rad;
              SCRATCH_POLY_PTS[s].y = cy + Math.sin(ang) * rad;
            }
            strokeLayers(ctx, SCRATCH_POLY_PTS, 13, [[(arm & 1) === 0 ? sig.primaryColor : sig.secondaryColor, 3.2 * fade]], 5 * fade, 1.4, 2);
          }
          drawLayeredPaperStarburst(ctx, cx, cy, maxR * 0.56, 8, -t * 2.4, sig.primaryColor, sig.secondaryColor, sig.coreColor, sig.inkColor);
        }
        break;
      }

      case 'sacred-halo': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const u = rectUnit(r) * sig.intensity;
          const topY = sig.boardRect ? sig.boardRect.y - 20 : cy - 120;
          const hw = r.w * 0.36 * (0.7 + 0.3 * pop);
          ctx.save(); ctx.globalAlpha = clamp(fade * 0.28, 0, 1); ctx.fillStyle = sig.primaryColor; ctx.fillRect(cx - hw, topY, hw * 2, r.y + r.h - topY); ctx.restore();
          ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 1.6 * fade;
          ctx.beginPath(); ctx.moveTo(cx - hw, topY); ctx.lineTo(cx - hw, r.y + r.h); ctx.moveTo(cx + hw, topY); ctx.lineTo(cx + hw, r.y + r.h); ctx.stroke();
          const haloY = r.y + r.h * 0.14 - t * 10;
          ctx.beginPath(); ctx.ellipse(cx + 1.2, haloY + 1.8, u * 0.56, u * 0.2, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.6 * fade; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(cx, haloY, u * 0.56, u * 0.2, 0, 0, Math.PI * 2); ctx.strokeStyle = sig.primaryColor; ctx.lineWidth = 2.4 * fade; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(cx + 1.2, haloY + 1.8, u * 0.38, u * 0.13, 0, 0, Math.PI * 2); ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = 3.6 * fade; ctx.stroke();
          ctx.beginPath(); ctx.ellipse(cx, haloY, u * 0.38, u * 0.13, 0, 0, Math.PI * 2); ctx.strokeStyle = sig.coreColor; ctx.lineWidth = 2.4 * fade; ctx.stroke();
        }
        break;
      }

      case 'vine-lash': {
        const reach = easeOutExpo(Math.min(1, t / 0.32));
        ensurePolyCapacity(SCRATCH_POLY_PTS, 13);
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const cx = r.x + r.w * 0.5; const cy = r.y + r.h * 0.5;
          const span = Math.hypot(r.w, r.h) * (0.65 + pop * 0.32);
          const ang = sig.slashAngleRad + ((i & 1) === 0 ? 0.25 : -0.25);
          const cos = Math.cos(ang); const sin = Math.sin(ang);
          const nx = -sin; const ny = cos;
          for (let s = 0; s <= 12; s++) {
            const frac = (s / 12) * reach;
            const along = lerp(-span * 0.55, span * 0.55, frac);
            const curl = Math.sin(frac * Math.PI * 2.5) * 14;
            SCRATCH_POLY_PTS[s].x = cx + cos * along + nx * curl;
            SCRATCH_POLY_PTS[s].y = cy + sin * along + ny * curl;
          }
          strokeLayers(ctx, SCRATCH_POLY_PTS, 13, [[sig.primaryColor, 4.4 * fade]], 6 * fade, 1.5, 2.2);
          for (let s = 2; s < 12; s += 2) {
            const pt = SCRATCH_POLY_PTS[s];
            const dir = (s & 3) === 0 ? 1 : -1;
            const tipX = pt.x + nx * dir * 10; const tipY = pt.y + ny * dir * 10;
            ctx.beginPath(); ctx.moveTo(pt.x - cos * 3 + 1.2, pt.y - sin * 3 + 1.8); ctx.lineTo(tipX + 1.2, tipY + 1.8); ctx.lineTo(pt.x + cos * 3 + 1.2, pt.y + sin * 3 + 1.8); ctx.closePath();
            ctx.fillStyle = PAPER_SHADOW_FILL; ctx.fill();
            ctx.beginPath(); ctx.moveTo(pt.x - cos * 3, pt.y - sin * 3); ctx.lineTo(tipX, tipY); ctx.lineTo(pt.x + cos * 3, pt.y + sin * 3); ctx.closePath();
            ctx.fillStyle = sig.secondaryColor; ctx.fill();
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
    sampleQuadInto(p.allyOrigin.x, p.allyOrigin.y, p.allyControl.x, p.allyControl.y, p.allyTarget.x, p.allyTarget.y, Math.pow(u, 1.32), SCRATCH_PT_A);
    sampleQuadInto(p.allyOrigin.x, p.allyOrigin.y, p.allyControl.x, p.allyControl.y, p.allyTarget.x, p.allyTarget.y, Math.pow(Math.max(0, u - 0.06), 1.32), SCRATCH_PT_MID);
    sampleQuadInto(p.allyOrigin.x, p.allyOrigin.y, p.allyControl.x, p.allyControl.y, p.allyTarget.x, p.allyTarget.y, Math.pow(Math.max(0, u - 0.14), 1.32), SCRATCH_PT_B);
    const tailDist = Math.hypot(SCRATCH_PT_A.x - SCRATCH_PT_B.x, SCRATCH_PT_A.y - SCRATCH_PT_B.y);
    if (tailDist < 2.5) return;

    const cap = tailDist > 22 ? 22 / tailDist : 1;
    const minY = p.stageTopY + 3; const maxY = p.stageBottomY - 3;
    const headX = SCRATCH_PT_A.x;
    const headY = clamp(SCRATCH_PT_A.y, minY, maxY);
    const tailX = headX + (SCRATCH_PT_B.x - headX) * cap;
    const tailY = clamp(SCRATCH_PT_A.y + (SCRATCH_PT_B.y - SCRATCH_PT_A.y) * cap, minY, maxY);
    const midX = headX + (SCRATCH_PT_MID.x - headX) * cap;
    const midY = clamp(SCRATCH_PT_A.y + (SCRATCH_PT_MID.y - SCRATCH_PT_A.y) * cap, minY, maxY);
    const sw = clamp(p.size * 0.36, 1.8, 3.2);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = 0.28;
    ctx.beginPath(); ctx.moveTo(tailX + 1, tailY + 1.5); ctx.quadraticCurveTo(midX + 1, midY + 1.5, headX + 1, headY + 1.5);
    ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = sw + 1.2; ctx.stroke();
    ctx.globalAlpha = 0.72;
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.quadraticCurveTo(midX, midY, headX, headY);
    ctx.strokeStyle = p.color; ctx.lineWidth = sw; ctx.stroke();
    ctx.globalAlpha = 0.65;
    ctx.beginPath(); ctx.moveTo(midX, midY); ctx.lineTo(headX, headY);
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

  private drawHomingTrailSoa(ctx: CanvasRenderingContext2D, i: number, clipY: number, hudBandTop: number): void {
    const pool = this.pool;
    const u = clamp(pool.ageMs[i] / pool.ttlMs[i], 0, 1);
    if (u <= 0.03 || u >= 1) return;
    const ttlSec = pool.ttlMs[i] * 0.001;
    sampleHomingSoaInto(pool, i, Math.max(0, u - 0.02), ttlSec, SCRATCH_HOMING_MID);
    sampleHomingSoaInto(pool, i, Math.max(0, u - 0.042), ttlSec, SCRATCH_HOMING_TAIL);
    const x = pool.x[i]; const y = pool.y[i];
    const tailDist = Math.hypot(x - SCRATCH_HOMING_TAIL.x, y - SCRATCH_HOMING_TAIL.y);
    if (tailDist < 2.5) return;

    const cap = tailDist > 18 ? 18 / tailDist : 1;
    const tailX = x + (SCRATCH_HOMING_TAIL.x - x) * cap;
    const tailY = y + (SCRATCH_HOMING_TAIL.y - y) * cap;
    const midX = x + (SCRATCH_HOMING_MID.x - x) * cap;
    const midY = y + (SCRATCH_HOMING_MID.y - y) * cap;
    if (clipY > 0 && ((y <= hudBandTop && tailY > hudBandTop) || (y >= clipY && tailY < clipY))) return;

    const onStage = clipY > 0 && y <= hudBandTop;
    const sw = clamp(pool.size[i] * 0.32, 1.5, 3.0);
    ctx.globalAlpha = onStage ? 0.01 : 0.66;
    if (!onStage) {
      ctx.beginPath(); ctx.moveTo(tailX + 1.2, tailY + 1.8); ctx.quadraticCurveTo(midX + 1.2, midY + 1.8, x + 1.2, y + 1.8);
      ctx.strokeStyle = PAPER_SHADOW_FILL; ctx.lineWidth = sw + 1.2; ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(tailX, tailY); ctx.quadraticCurveTo(midX, midY, x, y);
    ctx.strokeStyle = COLOR_STRINGS[pool.colorIdx[i]] ?? DEFAULT_CORE; ctx.lineWidth = sw; ctx.stroke();
    ctx.globalAlpha = 1;
  }

  /**
   * Draw tapered cut-paper velocity streaks in a batched pre-pass:
   * all streak shadows merge into ONE `beginPath() ... fill()` call, avoiding O(N) path churn at 1,600 particles.
   */
  private drawBatchedVelocityStreaks(
    ctx: CanvasRenderingContext2D,
    edgeBounceOnly: boolean,
    clipY: number,
    stride: number,
  ): void {
    const pool = this.pool;
    const n = pool.count;
    const minSpSq = stride > 1 ? 48400 : 19600;
    let drewAnyShadow = false;

    // Sub-pass 1: single merged shadow path across all fast particles
    for (let i = 0; i < n; i += stride) {
      if (pool.delayMs[i] > 0) continue;
      const kind = pool.kind[i];
      if (kind === KIND_HOMING || kind === KIND_IMPACT) continue;
      const isBounce = (pool.flags[i] & FLAG_EDGE_BOUNCE) !== 0;
      if (isBounce !== edgeBounceOnly) continue;
      const weight = pool.streakWeight[i];
      if (weight <= 0) continue;
      if (!edgeBounceOnly && clipY > 0 && pool.y[i] + pool.size[i] * 1.6 < clipY) continue;
      const t = clamp(pool.ageMs[i] / pool.ttlMs[i], 0, 1);
      if (t >= 1) continue;
      const vx = pool.vx[i]; const vy = pool.vy[i];
      const spSq = vx * vx + vy * vy;
      if (spSq < minSpSq) continue;
      const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
      if (fade <= 0.04) continue;

      if (!drewAnyShadow) {
        drewAnyShadow = true;
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = PAPER_TIER_SHADOW;
        ctx.beginPath();
      }
      const sp = Math.sqrt(spSq);
      const dx = vx / sp; const dy = vy / sp;
      const tailLen = clamp(sp * (0.024 + weight * 0.032), 8, 42);
      const hw = clamp(pool.size[i] * (0.24 + weight * 0.14), 1.8, 5.5) * fade;
      const x = pool.x[i]; const y = pool.y[i];
      const tx = x - dx * tailLen; const ty = y - dy * tailLen;
      ctx.moveTo(x - dy * hw + 1.4, y + dx * hw + 2.0);
      ctx.lineTo(tx + 1.4, ty + 2.0);
      ctx.lineTo(x + dy * hw + 1.4, y - dx * hw + 2.0);
      ctx.closePath();
    }
    if (!drewAnyShadow) return;
    ctx.fill();

    // Sub-pass 2: colored wedges (skip color-change state write when consecutive particles share color)
    let lastColorIdx = -1;
    let pathOpen = false;
    ctx.globalAlpha = 0.54;
    for (let i = 0; i < n; i += stride) {
      if (pool.delayMs[i] > 0) continue;
      const kind = pool.kind[i];
      if (kind === KIND_HOMING || kind === KIND_IMPACT) continue;
      const isBounce = (pool.flags[i] & FLAG_EDGE_BOUNCE) !== 0;
      if (isBounce !== edgeBounceOnly) continue;
      const weight = pool.streakWeight[i];
      if (weight <= 0) continue;
      if (!edgeBounceOnly && clipY > 0 && pool.y[i] + pool.size[i] * 1.6 < clipY) continue;
      const t = clamp(pool.ageMs[i] / pool.ttlMs[i], 0, 1);
      if (t >= 1) continue;
      const vx = pool.vx[i]; const vy = pool.vy[i];
      const spSq = vx * vx + vy * vy;
      if (spSq < minSpSq) continue;
      const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
      if (fade <= 0.04) continue;

      const cIdx = pool.colorIdx[i];
      if (cIdx !== lastColorIdx) {
        if (pathOpen) ctx.fill();
        lastColorIdx = cIdx;
        ctx.fillStyle = COLOR_STRINGS[cIdx] ?? DEFAULT_CORE;
        ctx.beginPath();
        pathOpen = true;
      }
      const sp = Math.sqrt(spSq);
      const dx = vx / sp; const dy = vy / sp;
      const tailLen = clamp(sp * (0.024 + weight * 0.032), 8, 42);
      const hw = clamp(pool.size[i] * (0.24 + weight * 0.14), 1.8, 5.5) * fade;
      const x = pool.x[i]; const y = pool.y[i];
      const tx = x - dx * tailLen; const ty = y - dy * tailLen;
      ctx.moveTo(x - dy * hw, y + dx * hw);
      ctx.lineTo(tx, ty);
      ctx.lineTo(x + dy * hw, y - dx * hw);
      ctx.closePath();
    }
    if (pathOpen) ctx.fill();
    ctx.globalAlpha = 1;
  }
}
