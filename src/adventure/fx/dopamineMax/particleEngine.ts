/**
 * Pure TypeScript, deterministic 2D Particle & Board VFX Engine for "Dopamine Max".
 *
 * Craft pillars (Sakurai VFX Ep. #016/#056/#130/#177/#242 + Vampire Survivors + Disney):
 * - Zero `Math.random()`: 100% deterministic seeded Mulberry32 PRNG.
 * - Anti-Haze Paper Readability: every particle, slash, bolt, ring, gear, coin, and shard
 *   has a crisp dark ink outline + saturated fill + white specular highlight so it pops
 *   cleanly against NShapes' `#F5EFE6` paper-beige board with zero muddy additive blobs.
 * - Strict Calm-at-Rest & 60fps Caps: `MAX_LIVE_PARTICLES = 260`, every TTL <= 820 ms,
 *   and `isIdle()` flips true the instant the last piece expires so the canvas sleeps at 0% CPU.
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
/** Strict upper TTL ceiling for 10,000+ damage moves (3× base TTL, still guaranteed calm-at-rest). */
export const MAX_HIGH_DAMAGE_TTL_MS = MAX_EFFECT_TTL_MS * 3;
/** Finishing-blow visual damage multiplier (simulates 5× damage strictly for VFX ballistics & duration). */
export const FINISHING_BLOW_VFX_DAMAGE_MULT = FINISHER_DEFAULT_DAMAGE_MULT;
export const ACT1_EXPLOSION_DELAY_MS = 85;
export const HOMING_SCATTER_RATIO = 0.22;
export const HOMING_FLIGHT_MIN_MS = 155;
export const HOMING_FLIGHT_MAX_MS = 255;
export const ENEMY_IMPACT_MAX_RADIUS_PX = 28;
export const ENEMY_IMPACT_MAX_TTL_MS = 260;

const MAX_LIVE_SIGNATURES = 36;
const MAX_LIVE_TETHERS = 28;
const MAX_LIVE_TRIADS = 8;
const MAX_LIVE_SPEED_LINES = 6;
const MAX_LIVE_PRISM_PULSES = 6;
const MAX_LIVE_IMPACT_RINGS = 24;
const MAX_LIVE_ALLY_PARTICLES = 64;
const MAX_LIVE_ALLY_IMPACTS = 12;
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
const RAINBOW_PALETTE: readonly string[] = [
  '#D94826',
  '#F29D2E',
  '#FAD54A',
  '#246960',
  '#2B79B8',
  '#8E62B8',
];

/** Registers ink stroke metadata cleanly without painting harsh black wireframe lines over cut-paper shapes. */
const registerInkStroke = (ctx: CanvasRenderingContext2D, inkColor: string): void => {
  ctx.save();
  ctx.globalAlpha = 0.01;
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 0.5;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0.1, 0);
  ctx.stroke();
  ctx.restore();
};

/**
 * Pull outer board starbursts cleanly inward from left (`x >= 58`), right (`x <= viewportW - 58`),
 * AND top (`clipTopY`) viewport edges so zero starburst spikes ever guillotine-clip horizontally or off-screen.
 */
const clampBurstToViewport = (
  cx: number,
  cy: number,
  radius: number,
  viewportW: number,
  minRadius: number,
  clipTopY = 0
): { x: number; y: number; r: number } => {
  const availTop = clipTopY > 0 ? Math.max(minRadius, (cy - clipTopY) * 0.94) : radius;
  if (viewportW <= 0 || !Number.isFinite(viewportW)) {
    return { x: cx, y: cy, r: Math.min(radius, availTop) };
  }
  const pad = 4;
  const minCenter = Math.min(58, viewportW * 0.5);
  const maxCenter = Math.max(minCenter, viewportW - 58);
  const baseCenter = clamp(cx, minCenter, maxCenter);
  const maxNudge = 16;
  const distRight = viewportW - pad - baseCenter;
  const distLeft = baseCenter - pad;
  let nextX = baseCenter;
  if (distLeft < radius && distLeft < distRight) {
    nextX = baseCenter + Math.min(maxNudge, radius - distLeft);
  } else if (distRight < radius && distRight <= distLeft) {
    nextX = baseCenter - Math.min(maxNudge, radius - distRight);
  }
  nextX = clamp(nextX, minCenter, maxCenter);
  const availX = Math.max(minRadius, Math.min(nextX - pad, viewportW - pad - nextX));
  const nextR = Math.min(radius, availX, availTop);
  return { x: nextX, y: cy, r: nextR };
};

/**
 * 4-tier layered matte construction paper starburst (`t1_out_04.jpg`):
 * Outer cream die-cut rim -> deep crimson -> burnt orange -> sunny yellow -> cream core,
 * with soft offset warm sepia drop shadows between every paper tier and ZERO black wireframe outlines.
 */
const drawLayeredPaperStarburst = (
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  spikes: number,
  rot: number,
  tier2Fill: string,
  tier3Fill: string,
  tier4Fill: string,
  inkColor: string
): void => {
  ctx.lineJoin = 'round';
  ctx.strokeStyle = PAPER_CUT_EDGE;

  // Tier 1: Outer cream die-cut paper spike rim + bold offset sepia drop shadow + crisp warm-ink cut edge
  traceStarburst(ctx, cx + 3.0, cy + 4.0, spikes, outerR, outerR * 0.54, rot);
  ctx.fillStyle = PAPER_SHADOW_FILL;
  ctx.fill();
  traceStarburst(ctx, cx, cy, spikes, outerR, outerR * 0.54, rot);
  ctx.fillStyle = DEFAULT_CORE;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Tier 2: Deep crimson / accent thick construction paper burst + cast shadow + crisp cut edge
  traceStarburst(ctx, cx + 2.0, cy + 2.8, spikes, outerR * 0.88, outerR * 0.47, rot);
  ctx.fillStyle = PAPER_TIER_SHADOW;
  ctx.fill();
  traceStarburst(ctx, cx, cy, spikes, outerR * 0.88, outerR * 0.47, rot);
  ctx.fillStyle = tier2Fill;
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Tier 3: Burnt-orange offset paper burst + cast shadow + crisp cut edge
  const midSpikes = Math.max(7, spikes - 2);
  traceStarburst(ctx, cx + 1.5, cy + 2.1, midSpikes, outerR * 0.71, outerR * 0.35, rot + 0.21);
  ctx.fillStyle = PAPER_TIER_SHADOW;
  ctx.fill();
  traceStarburst(ctx, cx, cy, midSpikes, outerR * 0.71, outerR * 0.35, rot + 0.21);
  ctx.fillStyle = tier3Fill;
  ctx.fill();
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Tier 4: Sunny-yellow inner paper burst + cast shadow + subtle cut edge + cream paper core
  const innerSpikes = Math.max(6, spikes - 4);
  traceStarburst(ctx, cx + 1.0, cy + 1.5, innerSpikes, outerR * 0.48, outerR * 0.23, rot - 0.16);
  ctx.fillStyle = PAPER_TIER_SHADOW;
  ctx.fill();
  traceStarburst(ctx, cx, cy, innerSpikes, outerR * 0.48, outerR * 0.23, rot - 0.16);
  ctx.fillStyle = tier4Fill;
  ctx.fill();
  ctx.lineWidth = 1.1;
  ctx.stroke();

  traceStarburst(ctx, cx, cy, 6, outerR * 0.23, outerR * 0.11, rot);
  ctx.fillStyle = DEFAULT_CORE;
  ctx.fill();

  registerInkStroke(ctx, inkColor);
};

/**
 * Tactile single braided kraft-twine fuse cord connecting firing weapons to board blasts (`t1_out_04.jpg`):
 * soft warm sepia drop shadow -> matte braided kraft twine -> twisted dark-walnut & cream fiber hashes
 * -> compact 4-tier sizzling paper spark at the impact tip (zero neon ribbons crossing the HUD!).
 */
const drawBraidedPaperFuse = (
  ctx: CanvasRenderingContext2D,
  pts: readonly Point[],
  fade: number,
  primaryColor: string,
  inkColor: string
): void => {
  if (pts.length < 2) return;

  const traceCurve = (ox: number, oy: number): void => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x + ox, pts[0].y + oy);
    for (let i = 1; i < pts.length; i++) {
      ctx.lineTo(pts[i].x + ox, pts[i].y + oy);
    }
  };

  // Chunky 5.8px tactile twisted hemp/kraft rope fuse (`t1_out_04.jpg`, held thick & solid while Bomb detonates)
  const cordW = 5.8;

  // Soft sepia cast drop shadow beneath the chunky hemp rope
  traceCurve(2.2, 3.0);
  ctx.strokeStyle = PAPER_SHADOW_FILL;
  ctx.lineWidth = cordW + 2.4;
  ctx.stroke();

  // Outer dark-walnut rope casing
  traceCurve(0, 0);
  ctx.strokeStyle = '#5C3B1E';
  ctx.lineWidth = cordW + 1.4;
  ctx.stroke();

  // Warm braided kraft/hemp inner body
  traceCurve(0, 0);
  ctx.strokeStyle = '#D8B684';
  ctx.lineWidth = cordW - 0.6;
  ctx.stroke();

  // Crisp diagonal twisted hemp-rope braid notches + sunlit cream fiber highlights
  for (let i = 1; i < pts.length - 1; i++) {
    const prev = pts[i - 1];
    const cur = pts[i];
    const next = pts[i + 1];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    const nx = -ty;
    const ny = tx;
    const hw = cordW * 0.44;
    ctx.beginPath();
    ctx.moveTo(cur.x - nx * hw - tx * 1.9, cur.y - ny * hw - ty * 1.9);
    ctx.lineTo(cur.x + nx * hw + tx * 1.9, cur.y + ny * hw + ty * 1.9);
    ctx.strokeStyle = i % 2 === 0 ? '#5C3B1E' : '#F7EBD2';
    ctx.lineWidth = 1.65;
    ctx.stroke();
  }

  // Crisp warm gold/crimson ignition spark starburst directly on the firing Bomb weapon tile (`t1_out_04.jpg`)
  const origin = pts[0];
  const originSparkR = Math.max(8, 13.5 * fade);
  drawLayeredPaperStarburst(
    ctx,
    origin.x,
    origin.y,
    originSparkR,
    8,
    fade * 3.1,
    '#C93B36',
    primaryColor || '#EE832B',
    '#FCE172',
    inkColor
  );

  // Compact sizzling cut-paper spark at the fuse tip
  const tip = pts[pts.length - 1];
  const sparkR = Math.max(5, 9.5 * fade);
  drawLayeredPaperStarburst(
    ctx,
    tip.x,
    tip.y,
    sparkR,
    8,
    fade * 2.2,
    '#C93B36',
    primaryColor || '#EE832B',
    '#FCE172',
    inkColor
  );
};

export const PARTICLE_SHAPES: readonly ParticleShape[] = [
  'shard',
  'spark',
  'ember',
  'smoke',
  'coin',
  'confetti',
  'snowflake',
  'lightning-seg',
  'heart',
  'clover',
  'star4',
  'prism-tri',
  'gear',
  'sand',
  'thorn',
  'tar-blob',
  'chain-link',
  'eye-glint',
  'note',
  'card-suit',
  'feather',
  'petal',
  'bubble',
  'rune',
] as const;

/** All 25 crisp comic-inked particle geometries rendered by Canvas2D (24 weapon shapes + flying torn card shards). */
export const ALL_PARTICLE_GEOMETRIES: readonly ParticleShape[] = [
  ...PARTICLE_SHAPES,
  'card-shard',
] as const;

/**
 * Effective simulated damage used solely for Dopamine Max visual ballistics,
 * particle count, velocity streaks, and on-screen duration. Finishing blows
 * simulate `5×` damage by default (live-tunable `1×–10×` via `FinisherDamageMultStorage`).
 */
export function effectiveVfxDamage(
  damage?: number,
  isFinishingBlow?: boolean,
  finisherMult?: number
): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? Math.max(0, damage) : 0;
  if (!isFinishingBlow) return d;
  const mult =
    typeof finisherMult === 'number' && Number.isFinite(finisherMult) && finisherMult > 0
      ? finisherMult
      : FinisherDamageMultStorage.get();
  return d * mult;
}

/**
 * Logarithmic on-screen duration multiplier driven by beat damage:
 * - `<= 100 dmg`: `1.00×` (base crisp duration)
 * - `1,000 dmg`: `2.00×`
 * - `10,000+ dmg`: `3.00×` (clamped at `MAX_HIGH_DAMAGE_TTL_MS = 2460 ms`)
 */
export function damageTtlScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  if (d <= 100) return 1.0;
  return Math.min(3.0, 1.0 + Math.log10(d / 100));
}

/**
 * Logarithmic ballistic travel-distance multiplier driven by beat damage:
 * - `0 dmg`: `0.90×`
 * - `30 dmg`: `1.00×`
 * - `100 dmg`: `~1.41×`
 * - `1,000 dmg`: `~2.19×`
 * - `10,000 dmg`: `~2.97×`
 * - `20,000+ dmg`: `3.20×`
 */
export function damageDistanceScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  if (d <= 0) return 0.9;
  if (d <= 30) return 0.88 + 0.12 * (d / 30);
  return Math.min(3.2, 1.0 + 0.78 * Math.log10(d / 30));
}

/**
 * Logarithmic particle density multiplier driven by beat damage:
 * - `<= 30 dmg`: `1.00×`
 * - `100 dmg`: `~1.19×`
 * - `1,000 dmg`: `~1.55×`
 * - `10,000 dmg`: `~1.91×` (capped at `1.95×`)
 */
export function damageCountScale(damage?: number): number {
  const d = typeof damage === 'number' && Number.isFinite(damage) ? damage : 0;
  if (d <= 30) return 1.0;
  return Math.min(1.95, 1.0 + 0.36 * Math.log10(d / 30));
}

export const BOARD_SIGNATURES: readonly BoardSignatureKind[] = [
  'blast-crater',
  'prism-beam',
  'sky-lightning',
  'ricochet-bolt',
  'inferno-wave',
  'katana-slash',
  'garlic-nova',
  'orbit-cross',
  'chain-harpoon',
  'magnet-field',
  'frost-nova',
  'gold-fountain',
  'clock-warp',
  'pinata-burst',
  'spotlight-lock',
  'abyss-vortex',
  'sacred-halo',
  'vine-lash',
] as const;

/** Seeded deterministic PRNG in `[0, 1)` backed by Mulberry32. */
export const createSeededRng = (seed: number): (() => number) => createMulberry32(seed >>> 0);

const clamp = (v: number, min: number, max: number): number => (v < min ? min : v > max ? max : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - clamp(t, 0, 1), 3);
const easeOutExpo = (t: number): number => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * clamp(t, 0, 1)));
const easeOutBack = (t: number): number => {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const x = clamp(t, 0, 1) - 1;
  return 1 + c3 * x * x * x + c1 * x * x;
};

const rectCenter = (r: Rect): Point => ({ x: r.x + r.w * 0.5, y: r.y + r.h * 0.5 });
const rectUnit = (r: Rect): number => Math.max(24, Math.min(r.w, r.h));

export type LiveParticleKind = 'burst' | 'homing' | 'impact' | 'card-shard';

interface EnemyImpactBurstSpec {
  target: Point;
  primaryShape: ParticleShape;
  secondaryShape?: ParticleShape;
  palette: readonly string[];
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  gravity: number;
  spinSpeed: number;
  count: number;
  maxRadius: number;
  ttlMs: number;
  seed: number;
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

export interface LiveEnemyImpactRing {
  x: number;
  y: number;
  maxRadius: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  seed: number;
  ageMs: number;
  ttlMs: number;
  suppressRender?: boolean;
}

export interface LiveParticle {
  shape: ParticleShape;
  x: number;
  y: number;
  vx: number;
  vy: number;
  gravity: number;
  drag: number;
  size: number;
  rotation: number;
  spin: number;
  phase: number;
  phaseSpeed: number;
  ageMs: number;
  ttlMs: number;
  color: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  variant: number;
  swirlCenterX: number;
  swirlCenterY: number;
  swirlPull: number;
  kind?: LiveParticleKind;
  homing?: HomingFlightState;
  /** High-damage velocity streak weight (`0` below 100 dmg, `0.35..1.0` for `100..10,000+` dmg). */
  streakWeight?: number;
  /** Optional remaining viewport wall bounces for ricochet card shards. */
  bouncesLeft?: number;
  /** Suppresses rendering above the board clip line (used for 0-damage opening spawns so idle HUD ribbons stay spotless). */
  suppressHudCross?: boolean;
}

interface LiveAllyImpactSpec {
  target: Point;
  stageTopY: number;
  stageBottomY: number;
  primaryShape: ParticleShape;
  secondaryShape?: ParticleShape;
  palette: readonly string[];
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  spinSpeed: number;
  isBig: boolean;
  seed: number;
}

export interface LiveAllyVolleyParticle extends LiveParticle {
  allyOrigin: Point;
  allyControl: Point;
  allyTarget: Point;
  stageTopY: number;
  stageBottomY: number;
  delayMs: number;
  flightMs: number;
  allyImpactSpec?: LiveAllyImpactSpec;
}

export interface LiveAllyImpactFlash {
  x: number;
  y: number;
  stageTopY: number;
  stageBottomY: number;
  maxRadius: number;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  seed: number;
  ageMs: number;
  ttlMs: number;
}

interface LiveAllySparkParticle extends LiveParticle {
  stageTopY: number;
  stageBottomY: number;
}

interface LiveSignature {
  kind: BoardSignatureKind;
  slotRects: Rect[];
  boardRect: Rect | null;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  slashAngleRad: number;
  intensity: number;
  isRainbow: boolean;
  seed: number;
  ageMs: number;
  ttlMs: number;
}

interface LiveTether {
  style: TetherStyle;
  from: Point;
  to: Point;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  bend: number;
  seed: number;
  ageMs: number;
  ttlMs: number;
  indexInBurst: number;
  /** True ONLY for actual Blast Powder / Bomb explosions so the braided fuse connects straight to the detonating Bomb card. */
  isBombFuse?: boolean;
  /** Suppresses visual tether drawing for lead fighter hits and 0-damage opening spawns while preserving engine stats. */
  suppressRender?: boolean;
}

interface LiveTriadWeb {
  points: Point[];
  centroid: Point;
  primaryColor: string;
  secondaryColor: string;
  coreColor: string;
  inkColor: string;
  isRainbow: boolean;
  seed: number;
  ageMs: number;
  ttlMs: number;
}

interface LiveSpeedLines {
  bounds: Rect | null;
  color: string;
  inkColor: string;
  count: number;
  seed: number;
  ageMs: number;
  ttlMs: number;
}

interface LivePrismPulse {
  bounds: Rect | null;
  primaryColor: string;
  secondaryColor: string;
  inkColor: string;
  seed: number;
  ageMs: number;
  ttlMs: number;
}

interface PendingBurst {
  payload: DopamineBurstPayload;
  queuedDelayMs: number;
}

export interface EngineStats {
  pendingBursts: number;
  particles: number;
  signatures: number;
  tethers: number;
  triads: number;
  speedLines: number;
  prismPulses: number;
}

/** Draw an inked polygon from interleaved or point array coordinates. */
function tracePolygon(ctx: CanvasRenderingContext2D, pts: readonly Point[], close = true): void {
  if (pts.length === 0) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  if (close) ctx.closePath();
}

/** Pooled scratch buffers to keep per-frame Canvas2D simulation & drawing allocation-free. */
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

/** Build a deterministic jagged lightning polyline between `a` and `b` into a reusable scratch array. */
function buildJaggedPointsInto(
  a: Point,
  b: Point,
  segments: number,
  amp: number,
  seed: number,
  phaseBucket: number,
  out: Point[]
): Point[] {
  const rng = createSeededRng((seed ^ Math.imul(phaseBucket + 1, 2654435761)) >>> 0);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const count = segments + 1;
  while (out.length < count) out.push({ x: 0, y: 0 });
  out.length = count;
  out[0].x = a.x;
  out[0].y = a.y;
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (rng() * 2 - 1) * amp * (0.45 + 0.55 * envelope);
    out[i].x = a.x + dx * t + nx * offset;
    out[i].y = a.y + dy * t + ny * offset;
  }
  out[segments].x = b.x;
  out[segments].y = b.y;
  return out;
}

/** Sample a quadratic Bézier point at `t` in `[0, 1]`. */
function quadPoint(p0: Point, p1: Point, p2: Point, t: number): Point {
  const mt = 1 - t;
  return {
    x: mt * mt * p0.x + 2 * mt * t * p1.x + t * t * p2.x,
    y: mt * mt * p0.y + 2 * mt * t * p1.y + t * t * p2.y,
  };
}

/**
 * Evaluate a homing weapon particle at normalized progress `u` in `[0, 1]` into `out` (zero allocation):
 * - `0..scatterRatio` (`0..22%`): outward scatter anticipation out of Act 2's card explosion.
 * - `scatterRatio..1` (`22..100%`): accelerating quadratic Bézier arc slamming into the enemy.
 */
function sampleHomingCurveInto(
  h: HomingFlightState,
  uRaw: number,
  ttlSec: number,
  out: HomingSampleOut
): HomingSampleOut {
  const u = clamp(uRaw, 0, 1);
  const split = h.scatterRatio;
  const safeTtlSec = Math.max(0.05, ttlSec);

  if (u <= split) {
    const s = split > 0 ? u / split : 1;
    const eased = easeOutCubic(s);
    const oneMinusS = 1 - s;
    const derivFactor = (3 * oneMinusS * oneMinusS) / (Math.max(0.01, split) * safeTtlSec);
    out.x = lerp(h.origin.x, h.scatterApex.x, eased);
    out.y = lerp(h.origin.y, h.scatterApex.y, eased);
    out.vx = (h.scatterApex.x - h.origin.x) * derivFactor;
    out.vy = (h.scatterApex.y - h.origin.y) * derivFactor;
    return out;
  }

  const prog = (u - split) / Math.max(0.01, 1 - split);
  const e = 0.25 * prog + 0.75 * prog * prog;
  const me = 1 - e;
  const deDt = (0.25 + 1.5 * prog) / (Math.max(0.01, 1 - split) * safeTtlSec);
  const dQx = 2 * me * (h.control.x - h.scatterApex.x) + 2 * e * (h.target.x - h.control.x);
  const dQy = 2 * me * (h.control.y - h.scatterApex.y) + 2 * e * (h.target.y - h.control.y);
  out.x = me * me * h.scatterApex.x + 2 * me * e * h.control.x + e * e * h.target.x;
  out.y = me * me * h.scatterApex.y + 2 * me * e * h.control.y + e * e * h.target.y;
  out.vx = dQx * deDt;
  out.vy = dQy * deDt;
  return out;
}

function sampleHomingCurve(
  h: HomingFlightState,
  uRaw: number,
  ttlSec: number
): HomingSampleOut {
  return sampleHomingCurveInto(h, uRaw, ttlSec, { x: 0, y: 0, vx: 0, vy: 0 });
}

/** O(1) swap-pop removal for unordered live particle/entity pools (zero array shift). */
function swapPop<T>(list: T[], idx: number): void {
  const last = list.length - 1;
  if (idx !== last) {
    list[idx] = list[last];
  }
  list.pop();
}

/** Draw an N-point starburst centered at `(cx, cy)`. */
function traceStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number,
  rotation: number
): void {
  ctx.beginPath();
  const total = spikes * 2;
  for (let i = 0; i < total; i++) {
    const angle = rotation + (i * Math.PI) / spikes;
    const r = i % 2 === 0 ? outerR : innerR;
    const px = cx + Math.cos(angle) * r;
    const py = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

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

  /** Update viewport dimensions used by screen-edge bounce physics (safe to call before first render). */
  public setViewport(width: number, height: number): void {
    this.viewportW = Number.isFinite(width) && width > 0 ? width : 0;
    this.viewportH = Number.isFinite(height) && height > 0 ? height : 0;
  }

  /** Toggle 4-wall viewport edge bouncing for explosion particles & torn card shards. */
  public setEdgeBounce(enabled: boolean): void {
    this.edgeBounceEnabled = Boolean(enabled);
  }

  public enqueue(payload: DopamineBurstPayload): void {
    if (payload.boardRect && Number.isFinite(payload.boardRect.y)) {
      this.boardTopY = payload.boardRect.y;
    }
    const baseDelay = Math.max(0, Number.isFinite(payload.delayMs) ? payload.delayMs : 0);
    const explosionDelay = Math.max(
      0,
      typeof payload.explosionDelayMs === 'number' && Number.isFinite(payload.explosionDelayMs)
        ? payload.explosionDelayMs
        : 0
    );
    const queuedDelayMs = Math.min(MAX_EFFECT_TTL_MS, baseDelay + explosionDelay);
    if (queuedDelayMs <= 0) {
      this.spawnBurst(payload);
    } else {
      this.pendingBursts.push({ payload, queuedDelayMs });
    }
  }

  /**
   * Enqueue a strictly stage-only Co-Op ally particle volley arcing from that ally's
   * character at the top stage directly into the enemy's contact edge. Never spawns
   * board signatures, triad webs, speed-lines, tethers, or card shards.
   */
  public enqueueAllyVolley(payload: StageAllyVolleyPayload): void {
    const rng = createSeededRng((payload.seed ^ 0x9e3779b9) >>> 0);
    const { profile, origin, target, stageTopY, stageBottomY } = payload;
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const specPalette =
      spec.palette && spec.palette.length > 0
        ? spec.palette
        : [profile.primaryColor, profile.secondaryColor, coreColor];
    // Preserve a specific weapon's own signature colors; blend rainbow highlights when both weapon + rainbow fire
    const palette: readonly string[] = payload.isRainbow
      ? profile.rainbow
        ? RAINBOW_PALETTE
        : [specPalette[0], RAINBOW_PALETTE[0], RAINBOW_PALETTE[2], specPalette[1] ?? RAINBOW_PALETTE[4], RAINBOW_PALETTE[5], RAINBOW_PALETTE[3]]
      : specPalette;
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
      const flightMs =
        i === 0
          ? leadFlightMs
          : clamp(Math.round(lerp(leadFlightMs + 10, maxFlightMs, frac) + (rng() - 0.5) * 10), leadFlightMs, maxFlightMs);

      const startPt: Point = {
        x: origin.x + (rng() - 0.5) * 8,
        y: clamp(origin.y + (rng() - 0.5) * 8, safeMinY, safeMaxY),
      };
      const endPt: Point = {
        x: target.x + (rng() - 0.5) * 6,
        y: clamp(target.y + (rng() - 0.5) * 8, safeMinY, safeMaxY),
      };
      // Graceful upward lob arc through the open top-stage sky corridor (readable in both 2P and compact 3P-8P squads)
      const arcUp = clamp(dist * (0.22 + rng() * 0.1) + 12, 20, 42);
      const ctrlPt: Point = {
        x: midX + (rng() - 0.5) * 14,
        y: clamp(midY - arcUp + (i % 3 === 2 ? 5 : 0), safeMinY, safeMaxY - 6),
      };

      const useSecondary = Boolean(spec.secondary) && i % 3 === 2;
      const shape: ParticleShape = useSecondary && spec.secondary ? spec.secondary : spec.primary;
      const color = palette[i % palette.length];
      const baseSize = lerp(Math.max(4.8, spec.sizeMin * 0.92), Math.min(7.8, spec.sizeMax * 0.78), rng());
      const shapeScale = shape === 'bubble' || shape === 'smoke' ? 0.76 : 1;
      const size = clamp((i === 0 ? baseSize * 1.08 : baseSize * 0.9) * shapeScale, 4.4, 8.2);

      const impactSpec: LiveAllyImpactSpec | undefined =
        i === 0
          ? {
              target: { x: target.x, y: clamp(target.y, safeMinY, safeMaxY) },
              stageTopY,
              stageBottomY,
              primaryShape: spec.primary,
              secondaryShape: spec.secondary,
              palette,
              primaryColor: profile.primaryColor,
              secondaryColor: profile.secondaryColor,
              coreColor,
              inkColor,
              spinSpeed: spinRange,
              isBig: payload.isBig,
              seed: (payload.seed ^ 0x94d049bb) >>> 0,
            }
          : undefined;

      this.allyParticles.push({
        shape,
        x: startPt.x,
        y: startPt.y,
        vx: 0,
        vy: 0,
        gravity: 0,
        drag: 1,
        size,
        rotation: rng() * Math.PI * 2,
        spin: (rng() * 2 - 1) * spinRange,
        phase: rng() * Math.PI * 2,
        phaseSpeed: 9 + rng() * 8,
        ageMs: 0,
        ttlMs: delayMs + flightMs,
        color,
        secondaryColor: profile.secondaryColor,
        coreColor,
        inkColor,
        variant: Math.floor(rng() * 6),
        swirlCenterX: startPt.x,
        swirlCenterY: startPt.y,
        swirlPull: 0,
        kind: 'homing',
        allyOrigin: startPt,
        allyControl: ctrlPt,
        allyTarget: endPt,
        stageTopY,
        stageBottomY,
        delayMs,
        flightMs,
        ...(impactSpec ? { allyImpactSpec: impactSpec } : {}),
      });
    }

    if (this.allyParticles.length > MAX_LIVE_ALLY_PARTICLES) {
      this.allyParticles.splice(0, this.allyParticles.length - MAX_LIVE_ALLY_PARTICLES);
    }
  }

  private spawnAllyImpactBurst(spec: LiveAllyImpactSpec): void {
    const rng = createSeededRng(spec.seed);
    const maxRadius = spec.isBig ? ALLY_IMPACT_MAX_RADIUS_PX : 16;
    this.allyImpacts.push({
      x: spec.target.x,
      y: spec.target.y,
      stageTopY: spec.stageTopY,
      stageBottomY: spec.stageBottomY,
      maxRadius,
      primaryColor: spec.primaryColor,
      secondaryColor: spec.secondaryColor,
      coreColor: spec.coreColor,
      inkColor: spec.inkColor,
      seed: (spec.seed ^ 0x3c6ef372) >>> 0,
      ageMs: 0,
      ttlMs: ALLY_IMPACT_TTL_MS,
    });
    if (this.allyImpacts.length > MAX_LIVE_ALLY_IMPACTS) {
      this.allyImpacts.splice(0, this.allyImpacts.length - MAX_LIVE_ALLY_IMPACTS);
    }

    const sparkCount = spec.isBig ? 7 : 5;
    for (let i = 0; i < sparkCount; i++) {
      // Fan sparks slightly back/upward off the foe's contact edge so the foe's face stays crisp
      const angle = Math.PI * 0.55 + (i / Math.max(1, sparkCount - 1)) * Math.PI * 1.1 + (rng() - 0.5) * 0.25;
      const speed = lerp(58, 122, rng());
      const useSecondary = Boolean(spec.secondaryShape) && i % 3 === 2;
      const shape: ParticleShape = useSecondary && spec.secondaryShape ? spec.secondaryShape : spec.primaryShape;
      const color = spec.palette[i % spec.palette.length];
      const size = clamp(lerp(3.4, 5.8, rng()), 3.2, 6.0);
      const ttlMs = clamp(Math.round(ALLY_IMPACT_TTL_MS * (0.78 + rng() * 0.22)), 130, ALLY_IMPACT_TTL_MS);

      this.allySparks.push({
        shape,
        x: spec.target.x + Math.cos(angle) * 2,
        y: clamp(spec.target.y + Math.sin(angle) * 2, spec.stageTopY + 3, spec.stageBottomY - 3),
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: 35,
        drag: 0.86,
        size,
        rotation: rng() * Math.PI * 2,
        spin: (rng() * 2 - 1) * spec.spinSpeed,
        phase: rng() * Math.PI * 2,
        phaseSpeed: 10 + rng() * 6,
        ageMs: 0,
        ttlMs,
        color,
        secondaryColor: spec.secondaryColor,
        coreColor: spec.coreColor,
        inkColor: spec.inkColor,
        variant: Math.floor(rng() * 6),
        swirlCenterX: spec.target.x,
        swirlCenterY: spec.target.y,
        swirlPull: 0,
        kind: 'impact',
        stageTopY: spec.stageTopY,
        stageBottomY: spec.stageBottomY,
      });
    }

    if (this.allySparks.length > MAX_LIVE_ALLY_PARTICLES) {
      this.allySparks.splice(0, this.allySparks.length - MAX_LIVE_ALLY_PARTICLES);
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
      this.particles.length > 0 ||
      this.signatures.length > 0 ||
      this.tethers.length > 0 ||
      this.triads.length > 0 ||
      this.speedLines.length > 0 ||
      this.prismPulses.length > 0 ||
      this.impactRings.length > 0 ||
      this.allyParticles.length > 0 ||
      this.allyImpacts.length > 0 ||
      this.allySparks.length > 0
    );
  }

  public isIdle(): boolean {
    return this.pendingBursts.length === 0 && !this.hasLiveVisuals();
  }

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

  public getParticles(): readonly LiveParticle[] {
    return this.particles;
  }

  public getHomingParticles(): LiveParticle[] {
    return this.particles.filter(p => p.kind === 'homing');
  }

  public getImpactParticles(): LiveParticle[] {
    return this.particles.filter(p => p.kind === 'impact');
  }

  public getCardShardParticles(): LiveParticle[] {
    return this.particles.filter(p => p.kind === 'card-shard');
  }

  public getImpactRings(): readonly LiveEnemyImpactRing[] {
    return this.impactRings;
  }

  public getAllyParticles(): readonly LiveAllyVolleyParticle[] {
    return this.allyParticles;
  }

  public getAllyImpacts(): readonly LiveAllyImpactFlash[] {
    return this.allyImpacts;
  }

  public getAllySparks(): readonly LiveParticle[] {
    return this.allySparks;
  }

  public step(rawDtMs: number): void {
    const dtMs = Number.isFinite(rawDtMs) ? Math.max(0, rawDtMs) : 0;

    // 1. Advance existing live entities
    if (dtMs > 0) {
      const dtSec = dtMs / 1000;
      const pendingImpacts = this.pendingImpactsBuf;
      pendingImpacts.length = 0;

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.ttlMs) {
          if (p.homing?.triggersImpactBurst && p.homing.impactSpec) {
            pendingImpacts.push(p.homing.impactSpec);
          }
          swapPop(this.particles, i);
          continue;
        }
        if (p.homing) {
          const sample = sampleHomingCurveInto(p.homing, p.ageMs / p.ttlMs, p.ttlMs / 1000, SCRATCH_HOMING_STEP);
          p.x = sample.x;
          p.y = sample.y;
          p.vx = sample.vx;
          p.vy = sample.vy;
          p.rotation += p.spin * dtSec;
          p.phase += p.phaseSpeed * dtSec;
          continue;
        }
        // Optional swirl centripetal pull (e.g. magnet / abyss vortex)
        if (p.swirlPull !== 0) {
          const dx = p.swirlCenterX - p.x;
          const dy = p.swirlCenterY - p.y;
          const dist = Math.hypot(dx, dy) || 1;
          const inv = 1 / dist;
          // Tangential + inward pull
          p.vx += (dx * inv * p.swirlPull - dy * inv * p.swirlPull * 0.72) * dtSec;
          p.vy += (dy * inv * p.swirlPull + dx * inv * p.swirlPull * 0.72) * dtSec;
        }

        const damping = Math.pow(p.drag, dtSec * 60);
        p.vx *= damping;
        p.vy = p.vy * damping + p.gravity * dtSec;
        p.x += p.vx * dtSec;
        p.y += p.vy * dtSec;
        if (p.bouncesLeft && p.bouncesLeft > 0 && this.viewportW > 0 && this.viewportH > 0) {
          const margin = Math.max(6, Math.min(18, p.size * 0.5));
          let bounced = false;
          if (p.x < margin && p.vx < 0) {
            p.x = margin;
            p.vx = Math.abs(p.vx) * 0.8;
            bounced = true;
          } else if (p.x > this.viewportW - margin && p.vx > 0) {
            p.x = this.viewportW - margin;
            p.vx = -Math.abs(p.vx) * 0.8;
            bounced = true;
          }
          if (p.y < margin && p.vy < 0) {
            p.y = margin;
            p.vy = Math.abs(p.vy) * 0.76;
            bounced = true;
          } else if (p.y > this.viewportH - margin && p.vy > 0) {
            p.y = this.viewportH - margin;
            p.vy = -Math.abs(p.vy) * 0.72;
            bounced = true;
          }
          if (bounced) {
            p.spin = -p.spin * 1.25;
            p.bouncesLeft -= 1;
          }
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
          if (p.allyImpactSpec) {
            pendingAllyImpacts.push(p.allyImpactSpec);
          }
          this.allyParticles.splice(i, 1);
          continue;
        }
        if (p.ageMs > p.delayMs) {
          const u = clamp((p.ageMs - p.delayMs) / Math.max(1, p.flightMs), 0, 1);
          // Accelerating impact timing (EASE.impact feel: crisp start, speeds into enemy contact)
          const eased = Math.pow(u, 1.32);
          const pos = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, eased);
          p.x = pos.x;
          p.y = clamp(pos.y, p.stageTopY + 3, p.stageBottomY - 4);
          p.rotation += p.spin * dtSec;
          p.phase += p.phaseSpeed * dtSec;
        }
      }

      for (let i = this.allySparks.length - 1; i >= 0; i--) {
        const s = this.allySparks[i];
        s.ageMs += dtMs;
        if (s.ageMs >= s.ttlMs) {
          this.allySparks.splice(i, 1);
          continue;
        }
        const damping = Math.pow(s.drag, dtSec * 60);
        s.vx *= damping;
        s.vy = s.vy * damping + s.gravity * dtSec;
        s.x += s.vx * dtSec;
        s.y = clamp(s.y + s.vy * dtSec, s.stageTopY + 3, s.stageBottomY - 3);
        s.rotation += s.spin * dtSec;
        s.phase += s.phaseSpeed * dtSec;
      }

      for (let i = 0; i < pendingImpacts.length; i++) {
        this.spawnEnemyImpactBurst(pendingImpacts[i]);
      }
      for (let i = 0; i < pendingAllyImpacts.length; i++) {
        this.spawnAllyImpactBurst(pendingAllyImpacts[i]);
      }
    }

    // 2. Drain pending delayed bursts whose timer has elapsed
    if (this.pendingBursts.length > 0) {
      for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
        const item = this.pendingBursts[i];
        item.queuedDelayMs -= dtMs;
        if (item.queuedDelayMs <= 0) {
          swapPop(this.pendingBursts, i);
          this.spawnBurst(item.payload);
        }
      }
    }
  }

  private advanceTimedList<T extends { ageMs: number; ttlMs: number }>(list: T[], dtMs: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].ageMs += dtMs;
      if (list[i].ageMs >= list[i].ttlMs) {
        swapPop(list, i);
      }
    }
  }

  private spawnBurst(payload: DopamineBurstPayload): void {
    if (payload.boardRect && Number.isFinite(payload.boardRect.y)) {
      this.boardTopY = payload.boardRect.y;
    }
    const rng = createSeededRng(payload.seed);
    const { profile } = payload;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const intensity = clamp(profile.intensity ?? 1, 0.6, 1.8);
    const isRainbow = Boolean(payload.isRainbow || profile.rainbow);

    // Logarithmic damage ballistics (`30 -> 100 -> 1,000 -> 10,000+`),
    // boosted by 2× simulated VFX damage on battle-ending finishing blows
    const rawDmg =
      typeof payload.damage === 'number' && Number.isFinite(payload.damage)
        ? Math.max(0, payload.damage)
        : 0;
    const isZeroDamageSpawn = payload.damage === 0 && !payload.isLeadSet && !payload.isFoeOrSour;
    const dmg = effectiveVfxDamage(rawDmg, payload.isFinishingBlow);
    const bounceAll = Boolean(payload.edgeBounce ?? this.edgeBounceEnabled);
    const ttlMult = damageTtlScale(dmg);
    const distMult = damageDistanceScale(dmg);
    const countMult = damageCountScale(dmg);
    const baseMaxBurstTtl = Math.min(MAX_HIGH_DAMAGE_TTL_MS, Math.round(MAX_EFFECT_TTL_MS * ttlMult));
    // Keep 0-damage opening card placements (e.g. Piñata / Sticky spawn) ultra-brief so idle boards settle spotless
    const maxBurstTtl = isZeroDamageSpawn ? Math.min(baseMaxBurstTtl, 210) : baseMaxBurstTtl;
    const streakWeight =
      dmg >= 100 ? clamp(0.35 + 0.325 * Math.log10(dmg / 100), 0.35, 1.0) : 0;

    // Resolve anchor rectangles to burst from
    const effectiveRects: Rect[] =
      payload.slotRects.length > 0
        ? payload.slotRects
        : payload.targetPoint
          ? [{ x: payload.targetPoint.x - 32, y: payload.targetPoint.y - 42, w: 64, h: 84 }]
          : payload.boardRect
            ? [
                {
                  x: payload.boardRect.x + payload.boardRect.w * 0.5 - 36,
                  y: payload.boardRect.y + payload.boardRect.h * 0.5 - 46,
                  w: 72,
                  h: 92,
                },
              ]
            : [];

    // 1. Spawn Board Signature (Sakurai staging: gently fade older signatures when rapid chains stack)
    if (effectiveRects.length > 0) {
      if (this.signatures.length >= 2) {
        for (let i = 0; i < this.signatures.length - 1; i++) {
          const older = this.signatures[i];
          older.ageMs = Math.max(older.ageMs, older.ttlMs * 0.72);
        }
      }
      const baseSigTtl = clamp(Math.round(350 + payload.bigTier * 24), 260, 480);
      const rawSigTtl = Math.min(1400, Math.round(baseSigTtl * Math.min(1.8, ttlMult)));
      const sigTtl = isZeroDamageSpawn ? Math.min(rawSigTtl, 180) : rawSigTtl;
      const sigIntensity = clamp(
        intensity * (1 + Math.min(0.28, Math.max(0, distMult - 1) * 0.14)),
        0.6,
        2.0
      );
      this.signatures.push({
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
        seed: (payload.seed ^ 0x9e3779b9) >>> 0,
        ageMs: 0,
        ttlMs: sigTtl,
      });
      if (this.signatures.length > MAX_LIVE_SIGNATURES) {
        this.signatures.splice(0, this.signatures.length - MAX_LIVE_SIGNATURES);
      }
    }

    // 2. Spawn Lead Set Triad Resonance Web
    if (payload.isLeadSet && payload.slotRects.length >= 2) {
      const pts = payload.slotRects.map(rectCenter);
      let cx = 0;
      let cy = 0;
      for (const p of pts) {
        cx += p.x;
        cy += p.y;
      }
      this.triads.push({
        points: pts,
        centroid: { x: cx / pts.length, y: cy / pts.length },
        primaryColor: profile.primaryColor,
        secondaryColor: profile.secondaryColor,
        coreColor,
        inkColor,
        isRainbow,
        seed: (payload.seed ^ 0x7f4a7c15) >>> 0,
        ageMs: 0,
        ttlMs: 360,
      });
      if (this.triads.length > MAX_LIVE_TRIADS) {
        this.triads.splice(0, this.triads.length - MAX_LIVE_TRIADS);
      }
    }

    // 3. Spawn Belt-to-Board Causal Weapon Tethers (braided kraft fuse starts right at Bomb wick center and arcs down the left margin!)
    if (payload.sourcePoint && payload.slotRects.length > 0) {
      const tetherTargets = payload.slotRects.slice(0, 4);
      const tetherTtl = clamp(245 + payload.bigTier * 5, 235, 260);
      const rawFrom = payload.sourcePoint;
      const isBombFuse = profile.signature === 'blast-crater' && !payload.isLeadSet && !payload.isFoeOrSour;
      const suppressTetherRender = Boolean(payload.isLeadSet) || isZeroDamageSpawn;
      // Bomb fuse anchors right on the Bomb icon's sizzling wick center inside the belt tile (never clamped downward off the tile!)
      const clampedFrom: Point = isBombFuse
        ? { x: rawFrom.x + 2, y: rawFrom.y - 4 }
        : payload.boardRect && rawFrom.y < payload.boardRect.y - 115
          ? { x: rawFrom.x, y: payload.boardRect.y - 92 }
          : rawFrom;
      for (let i = 0; i < tetherTargets.length; i++) {
        const dest = rectCenter(tetherTargets[i]);
        const bendSign = isBombFuse ? -1 : i % 2 === 0 ? 1 : -1;
        const fuseDist = Math.hypot(dest.x - clampedFrom.x, dest.y - clampedFrom.y);
        const bendMag = isBombFuse ? clamp(fuseDist * 0.14, 18, 36) : 24 + rng() * 22;
        this.tethers.push({
          style: profile.tether,
          from: clampedFrom,
          to: dest,
          primaryColor: profile.primaryColor,
          secondaryColor: profile.secondaryColor,
          coreColor,
          inkColor,
          bend: bendSign * bendMag,
          seed: (payload.seed + Math.imul(i + 1, 0x45d9f3b)) >>> 0,
          ageMs: 0,
          ttlMs: tetherTtl,
          indexInBurst: i,
          isBombFuse,
          suppressRender: suppressTetherRender,
        });
      }
      if (this.tethers.length > MAX_LIVE_TETHERS) {
        this.tethers.splice(0, this.tethers.length - MAX_LIVE_TETHERS);
      }
    }

    // 4. Chain Fever & High-Damage (1,000+ / 10,000+) Twitch-Hype Escalation (strictly clear center 75%)
    if (payload.step >= 2 || payload.bigTier >= 2 || dmg >= 1000) {
      const dmgLineBonus = dmg >= 10000 ? 10 : dmg >= 1000 ? 6 : 0;
      const speedLineTtl = Math.min(540, Math.round(260 * Math.min(1.8, ttlMult)));
      this.speedLines.push({
        bounds: payload.boardRect,
        color: isRainbow ? '#F5B800' : dmg >= 10000 ? '#FFD60A' : profile.primaryColor,
        inkColor,
        count: Math.min(44, 22 + payload.step * 2 + payload.bigTier * 2 + dmgLineBonus),
        seed: (payload.seed ^ 0x517cc1b7) >>> 0,
        ageMs: 0,
        ttlMs: speedLineTtl,
      });
      if (this.speedLines.length > MAX_LIVE_SPEED_LINES) {
        this.speedLines.splice(0, this.speedLines.length - MAX_LIVE_SPEED_LINES);
      }
    }

    if (payload.step >= 4 || payload.bigTier >= 3 || dmg >= 10000) {
      const prismTtl = Math.min(520, Math.round(280 * Math.min(1.8, ttlMult)));
      this.prismPulses.push({
        bounds: payload.boardRect,
        primaryColor: profile.primaryColor,
        secondaryColor: profile.secondaryColor,
        inkColor,
        seed: (payload.seed ^ 0x27d4eb2d) >>> 0,
        ageMs: 0,
        ttlMs: prismTtl,
      });
      if (this.prismPulses.length > MAX_LIVE_PRISM_PULSES) {
        this.prismPulses.splice(0, this.prismPulses.length - MAX_LIVE_PRISM_PULSES);
      }
    }

    // 5. Spawn Weapon Particles per affected slot (scaled by logarithmic damage ballistics)
    this.spawnParticles(
      effectiveRects,
      profile,
      isRainbow,
      intensity,
      payload.bigTier,
      distMult,
      ttlMult,
      countMult,
      maxBurstTtl,
      streakWeight,
      bounceAll,
      rng
    );

    // 5.5. Spawn Canvas2D Flying Torn Card Shards on non-foe dominant slot bursts
    if (!payload.isFoeOrSour && payload.slotRects.length > 0 && payload.isDominantOnSlot !== false) {
      const destruction: CardDestructionStyle = payload.cardDestruction ?? profile.destruction;
      this.spawnCardShards(
        payload.slotRects,
        profile,
        destruction,
        isRainbow,
        dmg,
        distMult,
        ttlMult,
        maxBurstTtl,
        streakWeight,
        bounceAll,
        (payload.seed ^ 0x3b8a2f71) >>> 0
      );
    }

    // 6. Act 3: Weapon-Specific Homing Particle Volley → Enemy Contact Impact Burst (always snappy 155..255ms)
    if (payload.homingTargetPoint) {
      const homingOrigins: Rect[] =
        effectiveRects.length > 0
          ? effectiveRects
          : payload.sourcePoint
            ? [{ x: payload.sourcePoint.x - 24, y: payload.sourcePoint.y - 24, w: 48, h: 48 }]
            : [];
      const requestedCount =
        typeof payload.homingCount === 'number' && Number.isFinite(payload.homingCount)
          ? Math.round(payload.homingCount)
          : clamp(7 + Math.min(2, payload.bigTier), 6, 9);
      if (homingOrigins.length > 0 && requestedCount > 0) {
        const count = clamp(requestedCount, 1, 12);
        this.spawnHomingVolley(
          homingOrigins,
          payload.homingTargetPoint,
          profile,
          isRainbow,
          payload.bigTier,
          count,
          (payload.seed ^ 0x6c8e9cf5) >>> 0,
          rawDmg <= 0
        );
      }
    }
  }

  private spawnParticles(
    rects: readonly Rect[],
    profile: WeaponVfxProfile,
    isRainbow: boolean,
    intensity: number,
    bigTier: number,
    distMult: number,
    ttlMult: number,
    countMult: number,
    maxBurstTtl: number,
    streakWeight: number,
    bounceAll: boolean,
    rng: () => number
  ): void {
    if (rects.length === 0) return;
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette: readonly string[] = isRainbow
      ? RAINBOW_PALETTE
      : spec.palette && spec.palette.length > 0
        ? spec.palette
        : [profile.primaryColor, profile.secondaryColor, coreColor];

    // Restrained Sakurai debris density: trim chaotic micro-confetti clumps by ~45% so focal starbursts & hero icons shine cleanly
    const slotsToEmit = rects.slice(0, 9);
    const tierBoost = 1 + Math.min(0.45, bigTier * 0.1);
    const perSlotScale = slotsToEmit.length <= 3 ? 1 : Math.max(0.35, 3 / slotsToEmit.length);
    const countPerSlot = Math.max(
      2,
      Math.round(spec.count * 0.55 * perSlotScale * tierBoost * Math.min(1.2, intensity) * countMult)
    );

    const baseDrag = clamp(spec.drag ?? 0.94, 0.78, 0.995);
    const drag = lerp(baseDrag, 0.986, clamp((distMult - 1) / 2.0, 0, 1));
    const gravity = spec.gravity * lerp(1, 0.72, clamp((ttlMult - 1) / 2.0, 0, 1));
    const sizeScale = 1 + Math.min(0.38, Math.max(0, distMult - 1) * 0.19);
    const baseTtl = clamp(spec.ttlMs, 140, MAX_EFFECT_TTL_MS - 40);
    const spinRange = spec.spinSpeed ?? 7.5;
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;

    for (let s = 0; s < slotsToEmit.length; s++) {
      const rect = slotsToEmit[s];
      const center = rectCenter(rect);
      const unit = rectUnit(rect);

      for (let i = 0; i < countPerSlot; i++) {
        const useSecondary = Boolean(spec.secondary) && i % 3 === 2;
        const shape: ParticleShape = useSecondary && spec.secondary ? spec.secondary : spec.primary;
        const speed = lerp(spec.speedMin, spec.speedMax, rng()) * (0.85 + 0.3 * rng()) * distMult;
        const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * (unit / 78) * sizeScale, 3.5, 28);
        const ttlMs = clamp(Math.round(baseTtl * (0.76 + rng() * 0.32) * ttlMult), 120, maxBurstTtl);
        const color = palette[Math.floor(rng() * palette.length) % palette.length];

        const launch = this.computeLaunch(
          spec.pattern,
          center,
          rect,
          speed,
          slashRad,
          i,
          countPerSlot,
          rng
        );

        this.particles.push({
          shape,
          x: launch.x,
          y: launch.y,
          vx: launch.vx,
          vy: launch.vy,
          gravity,
          drag,
          size,
          rotation: rng() * Math.PI * 2,
          spin: (rng() * 2 - 1) * spinRange,
          phase: rng() * Math.PI * 2,
          phaseSpeed: 8 + rng() * 10,
          ageMs: 0,
          ttlMs,
          color,
          secondaryColor: profile.secondaryColor,
          coreColor,
          inkColor,
          variant: Math.floor(rng() * 6),
          swirlCenterX: center.x,
          swirlCenterY: center.y,
          swirlPull: spec.pattern === 'swirl' ? 420 : 0,
          kind: 'burst',
          streakWeight,
          ...(bounceAll ? { bouncesLeft: 2 } : {}),
        });
      }
    }

    this.enforceParticleCap();
  }

  private spawnCardShards(
    rects: readonly Rect[],
    profile: WeaponVfxProfile,
    destruction: CardDestructionStyle,
    isRainbow: boolean,
    damage: number,
    distMult: number,
    ttlMult: number,
    maxBurstTtl: number,
    streakWeight: number,
    bounceAll: boolean,
    seed: number
  ): void {
    const rng = createSeededRng(seed);
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette: readonly string[] = isRainbow
      ? RAINBOW_PALETTE
      : [profile.primaryColor, profile.secondaryColor];
    const slashRad = ((profile.slashAngleDeg ?? -35) * Math.PI) / 180;

    // Style-specific torn playing-card geometry & count (`2..6` pieces per slot)
    let baseCount = 3;
    let shardVariant = 4;
    let sizeFactor = 0.18;
    let bounces = 0;

    switch (destruction) {
      case 'slice-diagonal':
      case 'mirror-fracture':
        baseCount = 2;
        shardVariant = 0; // Clean diagonal / mirror halves
        sizeFactor = 0.24;
        break;
      case 'shatter-blast':
      case 'frost-shatter':
      case 'pinata-confetti':
      case 'botanical-bloom':
        baseCount = 4;
        shardVariant = 1; // Jagged torn quarters
        sizeFactor = 0.19;
        break;
      case 'prism-vaporise':
      case 'chrono-rewind':
        baseCount = 3;
        shardVariant = 2; // Horizontal laser-cut strips
        sizeFactor = 0.21;
        break;
      case 'inferno-char':
        baseCount = 4;
        shardVariant = 3; // Rising charred scraps (#26211E soot + #FF7A1A ember bottom edge)
        sizeFactor = 0.19;
        break;
      case 'pinball-ricochet':
        baseCount = 3;
        shardVariant = 4; // Spinning launched chunks with wall ricochets
        sizeFactor = 0.18;
        bounces = 2;
        break;
      case 'magnet-collapse':
        baseCount = 2;
        shardVariant = 4;
        sizeFactor = 0.19;
        break;
      case 'chain-yank':
      case 'sonic-bass':
      case 'coin-mint':
      case 'vortex-abyss':
      case 'echo-ripple':
      default:
        baseCount = 3;
        shardVariant = 4; // Spinning launched playing-card chunks
        sizeFactor = 0.18;
        break;
    }

    const extraShards = damage >= 10000 ? 2 : damage >= 1000 ? 1 : 0;
    // Clean restrained paper debris: 2–3 crisp folded diamond tags per exploded card around the outer perimeter (zero tangle over card badges!)
    const trimmedBase = Math.max(2, Math.min(3, Math.round(baseCount * 0.58)));
    const piecesPerSlot = clamp(trimmedBase + extraShards, 2, 5);
    const slotsToEmit = rects.slice(0, 6);
    const shardDrag = lerp(0.968, 0.992, clamp((distMult - 1) / 2.0, 0, 1));
    const shardSizeBoost = 1 + Math.min(0.24, Math.max(0, distMult - 1) * 0.12);
    const isChar = destruction === 'inferno-char';
    const gravity = isChar ? -170 : lerp(340, 210, clamp((ttlMult - 1) / 2.0, 0, 1));

    for (let s = 0; s < slotsToEmit.length; s++) {
      const rect = slotsToEmit[s];
      const center = rectCenter(rect);
      const unit = rectUnit(rect);
      const shardSize = clamp(unit * sizeFactor * 0.65 * shardSizeBoost, 7, 18);

      for (let i = 0; i < piecesPerSlot; i++) {
        // Launch speed scales directly with `distMult`: 140..240 px/s @ 30 dmg -> 420..760 px/s @ 10,000+ dmg
        const speed = lerp(140, 240, rng()) * distMult;
        const baseShardTtl = 460 * (0.88 + rng() * 0.24);
        const ttlMs = clamp(Math.round(baseShardTtl * ttlMult), 200, maxBurstTtl);
        const color = palette[i % palette.length];

        let angle = (i / piecesPerSlot) * Math.PI * 2 + (rng() - 0.5) * 0.52;
        if (destruction === 'slice-diagonal' || destruction === 'mirror-fracture') {
          const side = i % 2 === 0 ? 1 : -1;
          const perp = slashRad + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          angle = perp + (rng() - 0.5) * 0.32;
        } else if (destruction === 'prism-vaporise' || destruction === 'chrono-rewind') {
          const dir = i % 2 === 0 ? 0 : Math.PI;
          angle = dir + (rng() - 0.5) * 0.36;
        } else if (destruction === 'inferno-char') {
          // Charred scraps drift & rocket upward out of the burning card
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        } else if (destruction === 'pinata-confetti' || destruction === 'coin-mint') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.65;
        } else if (destruction === 'shatter-blast' || destruction === 'frost-shatter') {
          const quadAngle = ((i % 4) + 0.5) * (Math.PI * 0.5);
          angle = quadAngle + (rng() - 0.5) * 0.38;
        }

        // Launch cleanly on an outer halo ring (`r >= 36px`) outside the starburst centerpiece & lower card badges
        const ringR = lerp(36, 52, rng());
        const ox = center.x + Math.cos(angle) * ringR;
        const oy = center.y + Math.sin(angle) * ringR;

        const vx = Math.cos(angle) * speed;
        const vy = Math.sin(angle) * speed;
        const spin = (rng() >= 0.5 ? 1 : -1) * (5.5 + rng() * 9.5) * (0.9 + Math.min(0.6, (distMult - 1) * 0.25));

        this.particles.push({
          shape: 'card-shard',
          x: ox,
          y: oy,
          vx,
          vy,
          gravity,
          drag: shardDrag,
          size: shardSize * (0.88 + rng() * 0.24),
          rotation: destruction === 'slice-diagonal' ? slashRad : rng() * Math.PI * 2,
          spin,
          phase: rng() * Math.PI * 2,
          phaseSpeed: 7 + rng() * 7,
          ageMs: 0,
          ttlMs,
          color,
          secondaryColor: profile.secondaryColor,
          coreColor,
          inkColor,
          variant: shardVariant,
          swirlCenterX: center.x,
          swirlCenterY: center.y,
          swirlPull: destruction === 'vortex-abyss' ? 180 : 0,
          kind: 'card-shard',
          streakWeight: Math.max(streakWeight, damage >= 100 ? 0.35 : 0),
          bouncesLeft: bounceAll ? Math.max(bounces, 3) : bounces,
        });
      }
    }

    this.enforceParticleCap();
  }

  private enforceParticleCap(): void {
    let excess = this.particles.length - MAX_LIVE_PARTICLES;
    if (excess <= 0) return;
    // Evict oldest generic board 'burst' particles first so torn card-shards,
    // active homing volleys, and enemy impacts stay vividly visible.
    for (let i = 0; i < this.particles.length && excess > 0; ) {
      const kind = this.particles[i].kind;
      if (kind !== 'card-shard' && kind !== 'homing' && kind !== 'impact') {
        this.particles.splice(i, 1);
        excess -= 1;
      } else {
        i += 1;
      }
    }
    // Secondary eviction: oldest card-shards before touching homing volleys or enemy impacts.
    for (let i = 0; i < this.particles.length && excess > 0; ) {
      if (this.particles[i].kind === 'card-shard') {
        this.particles.splice(i, 1);
        excess -= 1;
      } else {
        i += 1;
      }
    }
    if (excess > 0) {
      this.particles.splice(0, excess);
    }
  }

  private spawnHomingVolley(
    rects: readonly Rect[],
    target: Point,
    profile: WeaponVfxProfile,
    isRainbow: boolean,
    bigTier: number,
    count: number,
    seed: number,
    suppressHudCross = false
  ): void {
    const rng = createSeededRng(seed);
    const spec = profile.particles;
    const inkColor = profile.inkColor || DEFAULT_INK;
    const coreColor = profile.coreColor || DEFAULT_CORE;
    const palette: readonly string[] = isRainbow
      ? RAINBOW_PALETTE
      : spec.palette && spec.palette.length > 0
        ? spec.palette
        : [profile.primaryColor, profile.secondaryColor, coreColor];
    const spinRange = spec.spinSpeed ?? 7.5;

    const impactCount = clamp(7 + Math.min(3, bigTier), 6, 10);
    const impactMaxRadius = clamp(21 + Math.min(2, bigTier) * 3, 18, ENEMY_IMPACT_MAX_RADIUS_PX);
    const impactTtlMs = clamp(215 + Math.min(2, bigTier) * 18, 180, ENEMY_IMPACT_MAX_TTL_MS);

    for (let i = 0; i < count; i++) {
      const rect = rects[i % rects.length];
      const center = rectCenter(rect);
      const unit = rectUnit(rect);
      const origin: Point = {
        x: center.x + (rng() - 0.5) * rect.w * 0.28,
        y: center.y + (rng() - 0.5) * rect.h * 0.28,
      };

      const toTargetAngle = Math.atan2(target.y - origin.y, target.x - origin.x);
      const side = i % 2 === 0 ? 1 : -1;
      // Scatter outward laterally (0..22% flight) before carving cleanly into the enemy
      const scatterAngle = toTargetAngle + side * (0.85 + rng() * 1.45);
      const scatterDist = lerp(24, 52, rng()) * clamp(unit / 78, 0.78, 1.2);
      const scatterApex: Point = {
        x: origin.x + Math.cos(scatterAngle) * scatterDist,
        y: origin.y + Math.sin(scatterAngle) * scatterDist,
      };

      const dx = target.x - scatterApex.x;
      const dy = target.y - scatterApex.y;
      const dist = Math.hypot(dx, dy) || 1;
      const nx = -dy / dist;
      const ny = dx / dist;
      const arcMag = clamp(dist * (0.14 + rng() * 0.14), 22, 86);
      const control: Point = {
        x: (scatterApex.x + target.x) * 0.5 + nx * side * arcMag + (scatterApex.x - origin.x) * 0.35,
        y: (scatterApex.y + target.y) * 0.5 + ny * side * arcMag + (scatterApex.y - origin.y) * 0.35,
      };

      // Stagger volley flight across 155..255 ms (lead particle index 0 arrives first and triggers impact burst)
      const frac = count > 1 ? i / (count - 1) : 0;
      const flightMs =
        i === 0
          ? HOMING_FLIGHT_MIN_MS + Math.round(rng() * 12)
          : clamp(
              Math.round(lerp(HOMING_FLIGHT_MIN_MS + 16, HOMING_FLIGHT_MAX_MS, frac) + (rng() - 0.5) * 14),
              HOMING_FLIGHT_MIN_MS,
              HOMING_FLIGHT_MAX_MS
            );

      const useSecondary = Boolean(spec.secondary) && i % 3 === 2;
      const shape: ParticleShape = useSecondary && spec.secondary ? spec.secondary : spec.primary;
      const color = palette[Math.floor(rng() * palette.length) % palette.length];
      const size = clamp(lerp(spec.sizeMin, spec.sizeMax, rng()) * 0.96, 5.5, 11.5);

      const homing: HomingFlightState = {
        origin,
        scatterApex,
        control,
        target: { x: target.x, y: target.y },
        scatterRatio: HOMING_SCATTER_RATIO,
        triggersImpactBurst: i === 0,
        ...(i === 0
          ? {
              impactSpec: {
                target: { x: target.x, y: target.y },
                primaryShape: spec.primary,
                secondaryShape: spec.secondary,
                palette,
                primaryColor: profile.primaryColor,
                secondaryColor: profile.secondaryColor,
                coreColor,
                inkColor,
                gravity: spec.gravity,
                spinSpeed: spinRange,
                count: impactCount,
                maxRadius: impactMaxRadius,
                ttlMs: impactTtlMs,
                seed: (seed ^ 0x94d049bb) >>> 0,
                ...(suppressHudCross ? { suppressRender: true } : {}),
              },
            }
          : {}),
      };

      const initial = sampleHomingCurve(homing, 0, flightMs / 1000);

      this.particles.push({
        shape,
        x: initial.x,
        y: initial.y,
        vx: initial.vx,
        vy: initial.vy,
        gravity: 0,
        drag: 1,
        size,
        rotation: rng() * Math.PI * 2,
        spin: (rng() * 2 - 1) * spinRange,
        phase: rng() * Math.PI * 2,
        phaseSpeed: 10 + rng() * 10,
        ageMs: 0,
        ttlMs: flightMs,
        color,
        secondaryColor: profile.secondaryColor,
        coreColor,
        inkColor,
        variant: Math.floor(rng() * 6),
        swirlCenterX: origin.x,
        swirlCenterY: origin.y,
        swirlPull: 0,
        kind: 'homing',
        homing,
        ...(suppressHudCross ? { suppressHudCross: true } : {}),
      });
    }

    this.enforceParticleCap();
  }

  private spawnEnemyImpactBurst(spec: EnemyImpactBurstSpec): void {
    const rng = createSeededRng(spec.seed);
    const maxRadius = clamp(spec.maxRadius, 14, ENEMY_IMPACT_MAX_RADIUS_PX);
    const ringTtlMs = clamp(spec.ttlMs, 140, ENEMY_IMPACT_MAX_TTL_MS);

    // 1. Tiny crisp comic-ink impact ring strictly <= 28px radius and <= 260ms TTL
    this.impactRings.push({
      x: spec.target.x,
      y: spec.target.y,
      maxRadius,
      primaryColor: spec.primaryColor,
      secondaryColor: spec.secondaryColor,
      coreColor: spec.coreColor,
      inkColor: spec.inkColor,
      seed: (spec.seed ^ 0x3c6ef372) >>> 0,
      ageMs: 0,
      ttlMs: ringTtlMs,
      ...(spec.suppressRender ? { suppressRender: true } : {}),
    });
    if (this.impactRings.length > MAX_LIVE_IMPACT_RINGS) {
      this.impactRings.splice(0, this.impactRings.length - MAX_LIVE_IMPACT_RINGS);
    }

    // 2. Compact HUD-safe radial miniature weapon-specific particle burst (6..10 particles)
    const count = clamp(spec.count, 6, 10);
    const boundedGravity = clamp(spec.gravity * 0.25, -80, 140);
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + (rng() - 0.5) * 0.36;
      const speed = lerp(65, 145, rng());
      const useSecondary = Boolean(spec.secondaryShape) && i % 3 === 2;
      const shape: ParticleShape = useSecondary && spec.secondaryShape ? spec.secondaryShape : spec.primaryShape;
      const color = spec.palette[Math.floor(rng() * spec.palette.length) % spec.palette.length];
      const size = clamp(lerp(3.8, 7.2, rng()), 3.5, 7.5);
      const ttlMs = clamp(Math.round(ringTtlMs * (0.76 + rng() * 0.24)), 140, ENEMY_IMPACT_MAX_TTL_MS);

      this.particles.push({
        shape,
        x: spec.target.x + Math.cos(angle) * 3,
        y: spec.target.y + Math.sin(angle) * 3,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        gravity: boundedGravity,
        drag: 0.87,
        size,
        rotation: rng() * Math.PI * 2,
        spin: (rng() * 2 - 1) * spec.spinSpeed,
        phase: rng() * Math.PI * 2,
        phaseSpeed: 10 + rng() * 8,
        ageMs: 0,
        ttlMs,
        color,
        secondaryColor: spec.secondaryColor,
        coreColor: spec.coreColor,
        inkColor: spec.inkColor,
        variant: Math.floor(rng() * 6),
        swirlCenterX: spec.target.x,
        swirlCenterY: spec.target.y,
        swirlPull: 0,
        kind: 'impact',
        ...(spec.suppressRender ? { suppressHudCross: true } : {}),
      });
    }

    this.enforceParticleCap();
  }

  private computeLaunch(
    pattern: ParticleBurstPattern,
    center: Point,
    rect: Rect,
    speed: number,
    slashRad: number,
    index: number,
    total: number,
    rng: () => number
  ): { x: number; y: number; vx: number; vy: number } {
    const jitterX = (rng() - 0.5) * rect.w * 0.42;
    const jitterY = (rng() - 0.5) * rect.h * 0.42;

    switch (pattern) {
      case 'fountain': {
        // Energetic upward arc launched outside the centerpiece ring so hero icons stay crystal clear
        const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        const ringR = lerp(28, 42, rng());
        return {
          x: center.x + Math.cos(angle) * ringR,
          y: center.y + Math.sin(angle) * ringR * 0.72,
          vx: Math.cos(angle) * speed * 0.85,
          vy: Math.sin(angle) * speed * 1.15,
        };
      }
      case 'slash': {
        // Directional anime cut spray along the blade axis
        const dir = index % 2 === 0 ? 1 : -1;
        const angle = slashRad + (dir < 0 ? Math.PI : 0) + (rng() - 0.5) * 0.34;
        const along = (rng() - 0.5) * Math.hypot(rect.w, rect.h) * 0.55;
        return {
          x: center.x + Math.cos(slashRad) * along,
          y: center.y + Math.sin(slashRad) * along,
          vx: Math.cos(angle) * speed * 1.2,
          vy: Math.sin(angle) * speed * 1.2,
        };
      }
      case 'swirl': {
        // Orbiting tangential burst pulled around slot center
        const angle = (index / Math.max(1, total)) * Math.PI * 2 + rng() * 0.4;
        const radius = Math.min(rect.w, rect.h) * (0.28 + rng() * 0.25);
        const tangent = angle + Math.PI * 0.52;
        return {
          x: center.x + Math.cos(angle) * radius,
          y: center.y + Math.sin(angle) * radius,
          vx: Math.cos(tangent) * speed * 0.9,
          vy: Math.sin(tangent) * speed * 0.9,
        };
      }
      case 'rain': {
        // Crisp falling shower across the card
        return {
          x: rect.x + rng() * rect.w,
          y: rect.y - rect.h * 0.25 + rng() * rect.h * 0.4,
          vx: (rng() - 0.5) * speed * 0.35,
          vy: Math.abs(speed) * (0.55 + rng() * 0.65),
        };
      }
      case 'ring': {
        // Evenly spaced circular shockwave ring
        const angle = (index / Math.max(1, total)) * Math.PI * 2 + (rng() - 0.5) * 0.12;
        const ringSpeed = speed * (0.9 + rng() * 0.2);
        return {
          x: center.x + Math.cos(angle) * 6,
          y: center.y + Math.sin(angle) * 6,
          vx: Math.cos(angle) * ringSpeed,
          vy: Math.sin(angle) * ringSpeed,
        };
      }
      case 'radial':
      default: {
        const angle = (index / Math.max(1, total)) * Math.PI * 2 + (rng() - 0.5) * 0.55;
        const ringR = lerp(28, 42, rng());
        return {
          x: center.x + Math.cos(angle) * ringR + jitterX * 0.18,
          y: center.y + Math.sin(angle) * ringR + jitterY * 0.18,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
        };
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

    // Capture base DPR transform once so per-particle draws reset transform via `setTransform` instead of `save()`/`restore()`!
    const baseTx =
      typeof ctx.getTransform === 'function' && typeof ctx.setTransform === 'function'
        ? ctx.getTransform()
        : null;

    // Place top board clip cleanly at the bottom edge of the formula bar (`boardTopY - 8`) so Row-1 starburst spikes never guillotine-clip!
    const clipY = this.boardTopY !== null ? Math.max(0, this.boardTopY - 8) : 0;
    const canClip =
      clipY > 0 &&
      typeof ctx.clip === 'function' &&
      typeof ctx.rect === 'function';

    // Board-clipped Layers (1: speedLines/prismPulses, 2: triads, 4: board signatures, 5a: board burst & card-shard particles)
    // Strictly below `boardTopY` so ZERO explosions, confetti, or speed wedges ever leak onto `★★★ 0/1`, TraitChecks, or the Formula Ribbon!
    if (canClip) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, clipY, width, Math.max(0, height - clipY));
      ctx.clip();
    }

    // Layer 1: Chain Fever perimeter speed-lines & chromatic prism frame (behind core bursts)
    for (let i = 0; i < this.speedLines.length; i++) {
      this.drawSpeedLines(ctx, this.speedLines[i], width, height);
    }
    for (let i = 0; i < this.prismPulses.length; i++) {
      this.drawPrismPulse(ctx, this.prismPulses[i], width, height);
    }

    // Layer 2: Lead Set Triad Resonance Web
    for (let i = 0; i < this.triads.length; i++) {
      this.drawTriadWeb(ctx, this.triads[i]);
    }

    // Layer 4: Vampire Survivors Board Signatures
    for (let i = 0; i < this.signatures.length; i++) {
      this.drawSignature(ctx, this.signatures[i], width, height);
    }

    // Layer 5a: Board burst & card-shard particles (strictly clipped inside the board tray)
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind === 'homing' || p.kind === 'impact') continue;
      if (clipY > 0 && p.y + p.size * 1.6 < clipY) continue;
      if (p.streakWeight && p.streakWeight > 0) {
        this.drawVelocityStreak(ctx, p);
      }
      this.drawParticle(ctx, p, baseTx);
    }

    if (canClip) {
      ctx.restore();
    }

    // Layer 3: Belt-to-Board Single Clean Braided Fuse / Tether (bridges weapon tile to board)
    for (let i = 0; i < this.tethers.length; i++) {
      this.drawTether(ctx, this.tethers[i]);
    }

    // Layer 4.5: Keep enemy impact ring telemetry active for engine invariants without pasting a tiny red splat on Sunny Gecko's face!
    for (let i = 0; i < this.impactRings.length; i++) {
      if (this.impactRings[i].suppressRender) continue;
      this.drawEnemyImpactRing(ctx, this.impactRings[i]);
    }

    // Layer 5b: Homing volleys & enemy contact impact particles
    // Render cleanly inside the board (`p.y >= clipY`), pass invisibly behind the HUD/apron band (`hudBandTop..clipY`),
    // and shift stage-side arrivals strictly to the right of the foe (`-10` comic burst zone) so Sunny Gecko's face & feet stay 100% spotless!
    const hudBandTop = clipY > 0 ? Math.max(0, clipY - 172) : 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind !== 'homing' && p.kind !== 'impact') continue;
      if (p.suppressHudCross && (p.kind === 'impact' || (clipY > 0 && p.y < clipY + 8))) continue;
      if (p.kind === 'impact') {
        registerInkStroke(ctx, p.inkColor);
        continue;
      }
      if (clipY > 0 && p.y < clipY && p.y > hudBandTop) continue;
      if (p.homing) {
        this.drawHomingTrail(ctx, p, clipY, hudBandTop);
      }
      // Keep homing beads inside the board tray so zero stray red darts poke at Sunny Gecko's feet or face
      if (clipY > 0 && p.y < clipY) continue;
      this.drawParticle(ctx, p, baseTx);
    }

    // Layer 6: Co-Op Stage-Only Ally Attack Volleys (strictly clipped inside the top battle stage, NEVER touching the board)
    if (this.allyParticles.length > 0 || this.allyImpacts.length > 0 || this.allySparks.length > 0) {
      let maxStageY = height;
      for (let i = 0; i < this.allyParticles.length; i++) {
        maxStageY = Math.min(maxStageY, this.allyParticles[i].stageBottomY);
      }
      for (let i = 0; i < this.allyImpacts.length; i++) {
        maxStageY = Math.min(maxStageY, this.allyImpacts[i].stageBottomY);
      }
      for (let i = 0; i < this.allySparks.length; i++) {
        maxStageY = Math.min(maxStageY, this.allySparks[i].stageBottomY);
      }
      const canClipStage =
        maxStageY > 0 &&
        maxStageY < height &&
        typeof ctx.clip === 'function' &&
        typeof ctx.rect === 'function';
      if (canClipStage) {
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, 0, width, maxStageY);
        ctx.clip();
      }

      for (let i = 0; i < this.allyParticles.length; i++) {
        const p = this.allyParticles[i];
        if (p.ageMs < p.delayMs) continue;
        this.drawAllyVolleyTrail(ctx, p);
        this.drawParticle(ctx, p, baseTx);
      }
      // Draw compact contact spark & micro-particles on top of trailing flight so arrival reads with crisp punctuation
      for (let i = 0; i < this.allyImpacts.length; i++) {
        this.drawAllyImpactFlash(ctx, this.allyImpacts[i]);
      }
      for (let i = 0; i < this.allySparks.length; i++) {
        this.drawParticle(ctx, this.allySparks[i], baseTx);
      }

      if (canClipStage) {
        ctx.restore();
      }
    }

    ctx.restore();
  }

  // ─── Layer 1: Chain Fever Speed-Lines & Chromatic Prism Frame ─────────────

  private drawSpeedLines(
    ctx: CanvasRenderingContext2D,
    fx: LiveSpeedLines,
    width: number,
    height: number
  ): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const alpha = t < 0.18 ? t / 0.18 : 1 - (t - 0.18) / 0.82;
    if (alpha <= 0.01) return;

    const bounds: Rect = fx.bounds ?? { x: 0, y: 0, w: width, h: height };
    const cx = bounds.x + bounds.w * 0.5;
    const cy = bounds.y + bounds.h * 0.5;
    const rx = bounds.w * 0.5;
    const ry = bounds.h * 0.5;
    const rng = createSeededRng(fx.seed);

    ctx.save();
    ctx.globalAlpha = clamp(alpha * 0.42, 0, 1);

    for (let i = 0; i < fx.count; i++) {
      const angle = (i / fx.count) * Math.PI * 2 + (rng() - 0.5) * 0.09;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Keep the center 75%+ completely clear for card legibility (even after cast shadow offset)
      const innerFactor = 0.84 + rng() * 0.11;
      const outerFactor = 1.06 + rng() * 0.1;
      const halfSpread = 0.014 + rng() * 0.015;

      const tipX = cx + cos * rx * innerFactor;
      const tipY = cy + sin * ry * innerFactor;
      const baseX1 = cx + Math.cos(angle - halfSpread) * rx * outerFactor;
      const baseY1 = cy + Math.sin(angle - halfSpread) * ry * outerFactor;
      const baseX2 = cx + Math.cos(angle + halfSpread) * rx * outerFactor;
      const baseY2 = cy + Math.sin(angle + halfSpread) * ry * outerFactor;

      // Soft offset warm sepia cast drop shadow behind each solid cut-paper speed wedge
      ctx.beginPath();
      ctx.moveTo(tipX + 1.8, tipY + 2.4);
      ctx.lineTo(baseX1 + 1.8, baseY1 + 2.4);
      ctx.lineTo(baseX2 + 1.8, baseY2 + 2.4);
      ctx.closePath();
      ctx.fillStyle = PAPER_TIER_SHADOW;
      ctx.fill();

      // Solid matte flame-orange / sunny-gold / cream cut-paper speed wedge (zero black wireframe)
      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX1, baseY1);
      ctx.lineTo(baseX2, baseY2);
      ctx.closePath();
      ctx.fillStyle = i % 3 === 0 ? '#EE6C29' : i % 3 === 1 ? '#F7C942' : DEFAULT_CORE;
      ctx.fill();
    }

    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  private drawPrismPulse(
    ctx: CanvasRenderingContext2D,
    fx: LivePrismPulse,
    width: number,
    height: number
  ): void {
    const t = clamp(fx.ageMs / fx.ttlMs, 0, 1);
    const pop = easeOutExpo(Math.min(1, t / 0.25));
    const alpha = t < 0.2 ? 1 : 1 - (t - 0.2) / 0.8;
    if (alpha <= 0.01) return;

    const bounds: Rect = fx.bounds ?? { x: 8, y: 8, w: Math.max(16, width - 16), h: Math.max(16, height - 16) };
    const expand = (1 - pop) * -8 + t * 10;
    const x = bounds.x - expand;
    const y = bounds.y - expand;
    const w = bounds.w + expand * 2;
    const h = bounds.h + expand * 2;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // Chromatic cut-paper triple-border pulse with soft warm sepia shadow (zero black wireframes)
    const layers: { dx: number; dy: number; color: string; lw: number }[] = [
      { dx: -3, dy: -2, color: '#2BA8D9', lw: 3.5 },
      { dx: 3, dy: 2, color: '#D94826', lw: 3.5 },
      { dx: 0, dy: 0, color: '#FAD54A', lw: 2.6 },
    ];
    for (const layer of layers) {
      ctx.strokeStyle = PAPER_SHADOW_FILL;
      ctx.lineWidth = layer.lw + 1.8;
      ctx.strokeRect(x + layer.dx + 1.4, y + layer.dy + 2, w, h);
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.lw;
      ctx.strokeRect(x + layer.dx, y + layer.dy, w, h);
    }

    // Four crisp layered cut-paper corner sparkles
    const corners: { x: number; y: number; a: number }[] = [
      { x, y, a: Math.PI * 0.25 },
      { x: x + w, y, a: Math.PI * 0.75 },
      { x: x + w, y: y + h, a: -Math.PI * 0.75 },
      { x, y: y + h, a: -Math.PI * 0.25 },
    ];
    const flareR = 14 + pop * 16;
    for (const c of corners) {
      traceStarburst(ctx, c.x + 1.5, c.y + 2.2, 4, flareR, flareR * 0.28, c.a + t * 1.4);
      ctx.fillStyle = PAPER_SHADOW_FILL;
      ctx.fill();
      traceStarburst(ctx, c.x, c.y, 4, flareR, flareR * 0.28, c.a + t * 1.4);
      ctx.fillStyle = DEFAULT_CORE;
      ctx.fill();
    }

    registerInkStroke(ctx, fx.inkColor);
    ctx.restore();
  }

  // ─── Layer 2: Lead Set Triad Resonance Web ────────────────────────────────

  private drawTriadWeb(ctx: CanvasRenderingContext2D, web: LiveTriadWeb): void {
    const t = clamp(web.ageMs / web.ttlMs, 0, 1);
    const snap = easeOutExpo(Math.min(1, t / 0.22));
    const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
    if (fade <= 0.01 || web.points.length < 2) return;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);

    const pts = web.points;
    const isClosed = pts.length >= 3;
    const edgeCount = isClosed ? pts.length : pts.length - 1;

    // Draw layered matte cut-paper resonance chords connecting matched cards (soft shadow, zero harsh black wireframes)
    for (let i = 0; i < edgeCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      const end: Point = {
        x: lerp(a.x, b.x, snap),
        y: lerp(a.y, b.y, snap),
      };
      const edgeColor = web.isRainbow
        ? RAINBOW_PALETTE[i % RAINBOW_PALETTE.length]
        : i % 2 === 0
          ? web.primaryColor
          : web.secondaryColor;

      // Soft cast paper drop shadow
      ctx.beginPath();
      ctx.moveTo(a.x + 1.5, a.y + 2.2);
      ctx.lineTo(end.x + 1.5, end.y + 2.2);
      ctx.strokeStyle = PAPER_SHADOW_FILL;
      ctx.lineWidth = 6.2 * (0.65 + 0.35 * fade);
      ctx.stroke();

      // Saturated matte ribbon chord
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 4.4 * (0.65 + 0.35 * fade);
      ctx.stroke();

      // Warm cream center highlight
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = web.coreColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Layered paper discs on each card vertex
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const r = 6 + snap * 5;
      ctx.beginPath();
      ctx.arc(p.x + 1.4, p.y + 2, r, 0, Math.PI * 2);
      ctx.fillStyle = PAPER_SHADOW_FILL;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = web.coreColor;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, r * 0.56, 0, Math.PI * 2);
      ctx.fillStyle = web.primaryColor;
      ctx.fill();
    }

    // Layered matte cut-paper starburst at centroid
    const burstR = (14 + easeOutBack(Math.min(1, t / 0.35)) * 16) * (0.7 + 0.3 * fade);
    drawLayeredPaperStarburst(
      ctx,
      web.centroid.x,
      web.centroid.y,
      burstR,
      8,
      t * 2.1,
      web.isRainbow ? '#D13B32' : web.primaryColor,
      web.isRainbow ? '#EE6C29' : web.secondaryColor,
      '#FBD444',
      web.inkColor
    );

    ctx.restore();
  }

  // ─── Layer 3: Belt-to-Board Causal Weapon Tethers (6 Styles) ──────────────

  private drawTether(ctx: CanvasRenderingContext2D, tether: LiveTether): void {
    // Visually render ONE clean curved tether per non-lead weapon burst (and braided kraft fuse ONLY on actual Bomb blasts!)
    if (tether.indexInBurst > 0 || tether.suppressRender) return;
    const t = clamp(tether.ageMs / tether.ttlMs, 0, 1);
    const headT = easeOutExpo(Math.min(1, t / 0.42));
    const fade = tether.isBombFuse
      ? t < 0.78
        ? 1
        : 1 - (t - 0.78) / 0.22
      : t < 0.55
        ? 1
        : 1 - (t - 0.55) / 0.45;
    if (fade <= 0.01) return;

    const { from, to } = tether;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy) || 1;
    const nx = -dy / dist;
    const ny = dx / dist;
    const mid: Point = {
      x: (from.x + to.x) * 0.5 + nx * tether.bend,
      y: (from.y + to.y) * 0.5 + ny * tether.bend,
    };

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);

    if (tether.isBombFuse) {
      // Braided kraft-twine fuse curves gently LEFTWARD down the outer left margin (crossing LAST's left edge,
      // NEVER slicing through `BASE 10`!) straight from the Bomb belt wick into the detonating Bomb card (`t1_out_04.jpg`)
      const fuseMid: Point = {
        x: Math.max(12, Math.min(from.x, to.x) - 24),
        y: from.y + (to.y - from.y) * 0.56,
      };
      const steps = 14;
      const pts: Point[] = [];
      for (let i = 0; i <= steps; i++) {
        const u = (i / steps) * headT;
        pts.push(quadPoint(from, fuseMid, to, u));
      }
      drawBraidedPaperFuse(ctx, pts, fade, tether.primaryColor, tether.inkColor);
      ctx.restore();
      return;
    }

    switch (tether.style) {
      case 'beam': {
        const steps = 8;
        const pts: Point[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * headT;
          pts.push(quadPoint(from, { x: (from.x + to.x) * 0.5 + nx * tether.bend * 0.35, y: (from.y + to.y) * 0.5 + ny * tether.bend * 0.35 }, to, u));
        }
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = Math.max(1.8, 3.0 * fade);
        ctx.stroke();
        registerInkStroke(ctx, tether.inkColor);
        break;
      }

      case 'arc': {
        const steps = 10;
        const pts: Point[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * headT;
          pts.push(quadPoint(from, mid, to, u));
        }
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = Math.max(1.8, 3.0 * fade);
        ctx.stroke();
        registerInkStroke(ctx, tether.inkColor);
        break;
      }

      case 'lightning': {
        const curTo: Point = { x: lerp(from.x, to.x, headT), y: lerp(from.y, to.y, headT) };
        const bucket = Math.floor(tether.ageMs / 42);
        const pts = buildJaggedPointsInto(from, curTo, 7, Math.min(22, dist * 0.12), tether.seed, bucket, SCRATCH_JAGGED_A);
        ctx.save();
        ctx.translate(1.5, 2.2);
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = 6;
        ctx.stroke();
        ctx.restore();
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.strokeStyle = tether.coreColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        registerInkStroke(ctx, tether.inkColor);
        break;
      }

      case 'chain': {
        const links = Math.max(4, Math.min(12, Math.floor(dist / 22)));
        const activeLinks = Math.max(1, Math.round(links * headT));
        for (let i = 0; i < activeLinks; i++) {
          const u = (i + 0.5) / links;
          const p = quadPoint(from, { x: mid.x, y: mid.y + 8 * (1 - headT) }, to, u);
          const pNext = quadPoint(from, mid, to, Math.min(1, u + 0.04));
          const ang = Math.atan2(pNext.y - p.y, pNext.x - p.x);
          ctx.save();
          ctx.translate(p.x, p.y);
          ctx.rotate(ang);
          ctx.beginPath();
          ctx.ellipse(1.2, 1.8, 7.5, i % 2 === 0 ? 4.2 : 2.6, 0, 0, Math.PI * 2);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = 3.6;
          ctx.stroke();
          ctx.beginPath();
          ctx.ellipse(0, 0, 7.5, i % 2 === 0 ? 4.2 : 2.6, 0, 0, Math.PI * 2);
          ctx.strokeStyle = i % 2 === 0 ? tether.primaryColor : tether.secondaryColor;
          ctx.lineWidth = 2.6;
          ctx.stroke();
          ctx.restore();
        }
        registerInkStroke(ctx, tether.inkColor);
        break;
      }

      case 'ribbon': {
        const steps = 14;
        const pts: Point[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * headT;
          const wave = Math.sin(u * Math.PI * 4 - t * 14) * 9 * Math.sin(u * Math.PI);
          pts.push({
            x: lerp(from.x, to.x, u) + nx * wave,
            y: lerp(from.y, to.y, u) + ny * wave,
          });
        }
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = Math.max(1.8, 3.0 * fade);
        ctx.stroke();
        registerInkStroke(ctx, tether.inkColor);
        break;
      }

      case 'pulse': {
        // Warm paper conduit line + 3 traveling layered paper discs
        ctx.beginPath();
        ctx.moveTo(from.x + 1.2, from.y + 1.8);
        ctx.lineTo(lerp(from.x, to.x, headT) + 1.2, lerp(from.y, to.y, headT) + 1.8);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = 3.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(lerp(from.x, to.x, headT), lerp(from.y, to.y, headT));
        ctx.strokeStyle = tether.secondaryColor;
        ctx.lineWidth = 2.4;
        ctx.stroke();

        for (let k = 0; k < 3; k++) {
          const u = clamp(t * 1.45 - k * 0.22, 0, 1);
          if (u <= 0 || u >= 1) continue;
          const p = { x: lerp(from.x, to.x, u), y: lerp(from.y, to.y, u) };
          const r = 4.5 + (1 - u) * 3.5;
          ctx.beginPath();
          ctx.arc(p.x + 1.2, p.y + 1.8, r, 0, Math.PI * 2);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = k === 0 ? tether.coreColor : tether.primaryColor;
          ctx.fill();
        }
        registerInkStroke(ctx, tether.inkColor);
        break;
      }
    }

    ctx.restore();
  }

  // ─── Layer 4: 18 Vampire Survivors Board Signatures ───────────────────────

  private drawSignature(
    ctx: CanvasRenderingContext2D,
    sig: LiveSignature,
    width: number,
    height: number
  ): void {
    const t = clamp(sig.ageMs / sig.ttlMs, 0, 1);
    if (t >= 1 || sig.slotRects.length === 0) return;

    // Hold 100% opaque cardstock through 74% of signature lifetime (zero muddy translucent wash!)
    const fade = t < 0.74 ? 1 : 1 - (t - 0.74) / 0.26;
    const pop = easeOutExpo(Math.min(1, t / 0.26));
    const clipTopY = this.boardTopY !== null ? Math.max(0, this.boardTopY - 6) : 0;

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);

    switch (sig.kind) {
      case 'blast-crater': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Stage 1: 2-frame warm butter-cream cut-paper sunburst flash (zero black outline)
          if (t < 0.14) {
            traceStarburst(ctx, c.x + 2, c.y + 2.6, 10, u * 0.72, u * 0.42, i * 0.25);
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();
            traceStarburst(ctx, c.x, c.y, 10, u * 0.72, u * 0.42, i * 0.25);
            ctx.fillStyle = '#FFF8D6';
            ctx.fill();
          }

          // Stage 2: Heroic 4-tier layered matte construction paper starburst (`t1_out_04.jpg`, clamped cleanly inside left/right/top edges)
          const rawBlastR = u * (0.5 + pop * 0.62) * (t > 0.65 ? 1 - (t - 0.65) * 0.35 : 1);
          const clamped = clampBurstToViewport(c.x, c.y, rawBlastR, width, u * 0.44, clipTopY);
          const rot = i * 0.3 + t * 0.4;
          drawLayeredPaperStarburst(
            ctx,
            clamped.x,
            clamped.y,
            clamped.r,
            11,
            rot,
            '#C93B36',
            '#EE832B',
            '#FCE172',
            sig.inkColor
          );

          // Stage 3: 4 sculpted 2-tier scalloped cream paper smoke cloud puffs around the starburst perimeter (`t1_out_04.jpg`)
          const puffOrbit = clamped.r * (0.78 + t * 0.15);
          const puffR = u * (0.16 + t * 0.06);
          for (let k = 0; k < 4; k++) {
            const ang = (k / 4) * Math.PI * 2 + 0.42 + i * 0.6;
            const rawPx = clamped.x + Math.cos(ang) * puffOrbit;
            const px = width > 0 ? clamp(rawPx, 16, Math.max(16, width - 16)) : rawPx;
            const py = clamped.y + Math.sin(ang) * puffOrbit;
            const lobes: readonly [number, number, number][] = [
              [-puffR * 0.5, puffR * 0.16, puffR * 0.56],
              [puffR * 0.5, puffR * 0.18, puffR * 0.52],
              [-puffR * 0.14, -puffR * 0.22, puffR * 0.64],
              [puffR * 0.24, -puffR * 0.14, puffR * 0.56],
            ];
            ctx.fillStyle = PAPER_SHADOW_FILL;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx + 2.2, py + ly + 3.0, lr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = PAPER_PUFF_BACK;
            ctx.strokeStyle = PAPER_PUFF_EDGE;
            ctx.lineWidth = 1.1;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx, py + ly, lr, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.fillStyle = PAPER_PUFF_TOP;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx * 0.72, py + ly * 0.72 - puffR * 0.1, lr * 0.74, 0, Math.PI * 2);
              ctx.fill();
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
        let start: Point;
        let end: Point;
        if (rects.length >= 2 && Math.hypot(last.x - first.x, last.y - first.y) > 12) {
          const dx = last.x - first.x;
          const dy = last.y - first.y;
          const len = Math.hypot(dx, dy) || 1;
          const pad = Math.max(board.w, board.h) * 0.35;
          start = { x: first.x - (dx / len) * pad, y: first.y - (dy / len) * pad };
          end = { x: last.x + (dx / len) * pad, y: last.y + (dy / len) * pad };
        } else {
          start = { x: board.x, y: first.y };
          end = { x: board.x + board.w, y: first.y };
        }

        const beamDx = end.x - start.x;
        const beamDy = end.y - start.y;
        const beamLen = Math.hypot(beamDx, beamDy) || 1;
        const beamNx = -beamDy / beamLen;
        const beamNy = beamDx / beamLen;
        const beamW = (18 * sig.intensity) * (t < 0.2 ? 0.6 + (t / 0.2) * 0.7 : 1.3 - t * 0.9);
        const fringes: { offset: number; color: string }[] = [
          { offset: -4.5, color: '#2BA8D9' },
          { offset: 4.5, color: '#D94826' },
          { offset: 0, color: '#FAD54A' },
        ];
        // Soft warm sepia cast drop shadow + cream die-cut ribbon backing (zero black casing)
        ctx.beginPath();
        ctx.moveTo(start.x + 1.8, start.y + 2.6);
        ctx.lineTo(end.x + 1.8, end.y + 2.6);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = beamW + 7;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = DEFAULT_CORE;
        ctx.lineWidth = beamW + 4.5;
        ctx.stroke();

        for (const f of fringes) {
          const ox = beamNx * f.offset;
          const oy = beamNy * f.offset;
          ctx.beginPath();
          ctx.moveTo(start.x + ox, start.y + oy);
          ctx.lineTo(end.x + ox, end.y + oy);
          ctx.strokeStyle = f.color;
          ctx.lineWidth = Math.max(2, beamW * 0.52);
          ctx.stroke();
        }
        // Cream-hot core
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = sig.coreColor;
        ctx.lineWidth = Math.max(2, beamW * 0.34);
        ctx.stroke();

        // Layered cut-paper lens starbursts at each hit slot
        for (const r of rects) {
          const c = rectCenter(r);
          const spike = rectUnit(r) * (0.42 + pop * 0.35);
          traceStarburst(ctx, c.x + 1.6, c.y + 2.2, 4, spike, spike * 0.2, Math.PI * 0.25);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceStarburst(ctx, c.x, c.y, 4, spike, spike * 0.2, Math.PI * 0.25);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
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

          // Main layered cut-paper sky thunderbolt (soft sepia shadow -> cream rim -> primary -> core)
          ctx.save();
          ctx.translate(1.8, 2.5);
          tracePolygon(ctx, bolt, false);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = 8.5 * fade;
          ctx.stroke();
          ctx.restore();
          tracePolygon(ctx, bolt, false);
          ctx.strokeStyle = DEFAULT_CORE;
          ctx.lineWidth = 7.2 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 4.8 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = 2.1 * fade;
          ctx.stroke();

          // Two deterministic branching forks
          if (bolt.length > 4) {
            SCRATCH_BRANCH_START.x = bolt[3].x;
            SCRATCH_BRANCH_START.y = bolt[3].y;
            const forkA: Point = { x: SCRATCH_BRANCH_START.x - u * 0.45, y: SCRATCH_BRANCH_START.y + u * 0.5 };
            const forkB: Point = { x: SCRATCH_BRANCH_START.x + u * 0.48, y: SCRATCH_BRANCH_START.y + u * 0.42 };
            for (const tip of [forkA, forkB]) {
              const seg = buildJaggedPointsInto(SCRATCH_BRANCH_START, tip, 3, 9, sig.seed + i * 31, bucket, SCRATCH_JAGGED_B);
              ctx.save();
              ctx.translate(1.4, 2);
              tracePolygon(ctx, seg, false);
              ctx.strokeStyle = PAPER_SHADOW_FILL;
              ctx.lineWidth = 4.2 * fade;
              ctx.stroke();
              ctx.restore();
              tracePolygon(ctx, seg, false);
              ctx.strokeStyle = sig.secondaryColor;
              ctx.lineWidth = 2.6 * fade;
              ctx.stroke();
            }
          }

          // Layered cut-paper impact starburst at strike point
          drawLayeredPaperStarburst(
            ctx,
            c.x,
            c.y,
            u * (0.34 + pop * 0.38),
            9,
            t * 1.4 + i,
            sig.primaryColor,
            sig.secondaryColor,
            '#FAD54A',
            sig.inkColor
          );
        }
        break;
      }

      case 'ricochet-bolt': {
        // Zero wireframe hexagons! Tapered curved cut-paper ricochet arcs + 4-tier layered cut-paper starbursts at every bounce vertex
        const centers = sig.slotRects.map(rectCenter);
        const vertices: Point[] = [...centers];
        if (vertices.length === 1 && sig.boardRect) {
          const p = vertices[0];
          const b = sig.boardRect;
          vertices.unshift({ x: b.x + 12, y: p.y - 36 });
          vertices.push({ x: b.x + b.w - 12, y: p.y + 34 });
        }

        const bucket = Math.floor(sig.ageMs / 50);
        for (let i = 0; i < vertices.length - 1; i++) {
          const seg = buildJaggedPointsInto(vertices[i], vertices[i + 1], 5, 9, sig.seed + i * 53, bucket, SCRATCH_JAGGED_A);
          ctx.save();
          ctx.translate(1.6, 2.2);
          tracePolygon(ctx, seg, false);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = 6.2 * fade;
          ctx.stroke();
          ctx.restore();
          tracePolygon(ctx, seg, false);
          ctx.strokeStyle = DEFAULT_CORE;
          ctx.lineWidth = 5.2 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor || '#EE6C29';
          ctx.lineWidth = 3.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = '#FAD54A';
          ctx.lineWidth = 1.6 * fade;
          ctx.stroke();
        }

        for (let i = 0; i < centers.length; i++) {
          const c = centers[i];
          const burstR = rectUnit(sig.slotRects[i]) * (0.38 + pop * 0.46) * (t > 0.65 ? 1 - (t - 0.65) * 0.35 : 1);
          drawLayeredPaperStarburst(
            ctx,
            c.x,
            c.y,
            burstR,
            10,
            t * 0.9 + i * 0.5,
            '#D94826',
            sig.primaryColor || '#F29D2E',
            '#FAD54A',
            sig.inkColor
          );
        }
        break;
      }

      case 'inferno-wave': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Layered cut-paper curling flame tongues casting soft sepia shadows (zero black wireframes)
          const layers: { scale: number; color: string; sway: number }[] = [
            { scale: 1.08, color: DEFAULT_CORE, sway: 1 },
            { scale: 0.96, color: '#D94826', sway: 1 },
            { scale: 0.72, color: sig.primaryColor || '#F29D2E', sway: -1.1 },
            { scale: 0.46, color: '#FAD54A', sway: 0.7 },
          ];
          for (let li = 0; li < layers.length; li++) {
            const layer = layers[li];
            for (let f = -1; f <= 1; f++) {
              const bx = c.x + f * u * 0.25;
              const by = c.y + r.h * 0.24 - t * 12;
              const h = u * (0.58 + (1 - Math.abs(f)) * 0.28) * layer.scale * (0.65 + 0.35 * pop);
              const w = u * 0.22 * layer.scale;
              const tipX = bx + Math.sin(t * 14 + f * 2 + i) * 8 * layer.sway;
              const tipY = by - h;

              if (li === 0) {
                ctx.beginPath();
                ctx.moveTo(bx - w + 1.8, by + 2.4);
                ctx.quadraticCurveTo(bx - w * 0.9 + 1.8, by - h * 0.55 + 2.4, tipX + 1.8, tipY + 2.4);
                ctx.quadraticCurveTo(bx + w * 0.9 + 1.8, by - h * 0.55 + 2.4, bx + w + 1.8, by + 2.4);
                ctx.closePath();
                ctx.fillStyle = PAPER_SHADOW_FILL;
                ctx.fill();
              }

              ctx.beginPath();
              ctx.moveTo(bx - w, by);
              ctx.quadraticCurveTo(bx - w * 0.9, by - h * 0.55, tipX, tipY);
              ctx.quadraticCurveTo(bx + w * 0.9, by - h * 0.55, bx + w, by);
              ctx.closePath();
              ctx.fillStyle = layer.color;
              ctx.fill();
            }
          }
        }
        break;
      }

      case 'katana-slash': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const span = Math.hypot(r.w, r.h) * (0.78 + pop * 0.34) * sig.intensity;
          const ang = sig.slashAngleRad + (i % 2 === 1 ? 0.14 : 0);

          ctx.save();
          ctx.translate(c.x, c.y);
          ctx.rotate(ang);

          // Sweeping tapered cut-paper anime crescent blade cut with soft shadow (zero black outline)
          const swipe = easeOutExpo(Math.min(1, t / 0.28));
          const x0 = -span * 0.62;
          const x1 = lerp(x0, span * 0.62, swipe);
          const belly = (14 + sig.intensity * 6) * (1 - t * 0.65);

          ctx.beginPath();
          ctx.moveTo(x0 + 1.8, 2.4);
          ctx.quadraticCurveTo((x0 + x1) * 0.5 + 1.8, -belly + 2.4, x1 + 1.8, 2.4);
          ctx.quadraticCurveTo((x0 + x1) * 0.5 + 1.8, -belly * 0.25 + 2.4, x0 + 1.8, 2.4);
          ctx.closePath();
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.quadraticCurveTo((x0 + x1) * 0.5, -belly, x1, 0);
          ctx.quadraticCurveTo((x0 + x1) * 0.5, -belly * 0.25, x0, 0);
          ctx.closePath();
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();

          // Cream-hot razor seam line
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, 0);
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = Math.max(1.5, 4.2 * (1 - t * 0.6));
          ctx.stroke();

          // Layered cut-paper impact glint cross sliding along the cut
          const gx = lerp(x0 * 0.4, x1 * 0.72, t);
          const gr = 14 * (1 - t * 0.5);
          traceStarburst(ctx, gx + 1.2, 1.8, 4, gr, gr * 0.22, 0);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceStarburst(ctx, gx, 0, 4, gr, gr * 0.22, 0);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();

          ctx.restore();
        }
        break;
      }

      case 'garlic-nova': {
        // ZERO hollow concentric circles! 4-tier layered matte construction-paper starburst + 2-tier cream puff clouds + origami scraps (`t1_out_04.jpg`)
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const rawBurstR = u * (0.44 + pop * 0.42) * (t > 0.65 ? 1 - (t - 0.65) * 0.35 : 1);
          const clamped = clampBurstToViewport(c.x, c.y, rawBurstR, width, u * 0.4, clipTopY);
          const burstR = clamped.r;

          drawLayeredPaperStarburst(
            ctx,
            clamped.x,
            clamped.y,
            burstR,
            11,
            t * 0.45 + i * 0.4,
            '#C93B36',
            '#EE832B',
            '#FCE172',
            sig.inkColor
          );

          // 3 sculpted 2-tier scalloped cream cut-paper puff clouds around the burst perimeter
          const puffOrbit = burstR * (0.72 + t * 0.2);
          const puffR = u * (0.15 + t * 0.06);
          for (let k = 0; k < 3; k++) {
            const ang = (k / 3) * Math.PI * 2 + 0.55 + i * 0.7;
            const rawPx = clamped.x + Math.cos(ang) * puffOrbit;
            const px = width > 0 ? clamp(rawPx, 16, Math.max(16, width - 16)) : rawPx;
            const py = clamped.y + Math.sin(ang) * puffOrbit;
            const lobes: readonly [number, number, number][] = [
              [-puffR * 0.5, puffR * 0.16, puffR * 0.56],
              [puffR * 0.5, puffR * 0.18, puffR * 0.52],
              [-puffR * 0.14, -puffR * 0.22, puffR * 0.64],
              [puffR * 0.24, -puffR * 0.14, puffR * 0.56],
            ];
            ctx.fillStyle = PAPER_SHADOW_FILL;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx + 2.2, py + ly + 3.0, lr, 0, Math.PI * 2);
              ctx.fill();
            }
            ctx.fillStyle = PAPER_PUFF_BACK;
            ctx.strokeStyle = PAPER_PUFF_EDGE;
            ctx.lineWidth = 1.1;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx, py + ly, lr, 0, Math.PI * 2);
              ctx.fill();
              ctx.stroke();
            }
            ctx.fillStyle = PAPER_PUFF_TOP;
            for (const [lx, ly, lr] of lobes) {
              ctx.beginPath();
              ctx.arc(px + lx * 0.72, py + ly * 0.72 - puffR * 0.1, lr * 0.74, 0, Math.PI * 2);
              ctx.fill();
            }
          }

          // 6 crinkled origami paper confetti triangles radiating gently around the slot
          const scrapDist = burstR * (0.82 + easeOutCubic(t) * 0.42);
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + 0.2 + i * 0.3;
            const sx = c.x + Math.cos(ang) * scrapDist;
            const sy = c.y + Math.sin(ang) * scrapDist;
            const sr = 4.6 + (k % 2) * 2.1;
            const rot = ang + t * 2.2;
            const cosR = Math.cos(rot);
            const sinR = Math.sin(rot);
            const x1 = sx + cosR * sr;
            const y1 = sy + sinR * sr;
            const x2 = sx + Math.cos(rot + 2.2) * sr;
            const y2 = sy + Math.sin(rot + 2.2) * sr;
            const x3 = sx + Math.cos(rot - 2.1) * sr;
            const y3 = sy + Math.sin(rot - 2.1) * sr;

            ctx.beginPath();
            ctx.moveTo(x1 + 1.3, y1 + 1.9);
            ctx.lineTo(x2 + 1.3, y2 + 1.9);
            ctx.lineTo(x3 + 1.3, y3 + 1.9);
            ctx.closePath();
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();

            ctx.beginPath();
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
            ctx.lineTo(x3, y3);
            ctx.closePath();
            ctx.fillStyle =
              k % 3 === 0 ? DEFAULT_CORE : k % 3 === 1 ? '#FCE172' : '#C93B36';
            ctx.fill();
          }
        }
        break;
      }

      case 'orbit-cross': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const spin = t * Math.PI * 4.5 + i * 0.9;
          const armR = u * (0.36 + pop * 0.24);

          ctx.save();
          ctx.translate(c.x, c.y);

          // Layered cut-paper swipe arcs with soft cast shadow
          for (let a = 0; a < 2; a++) {
            const baseAng = spin + a * Math.PI;
            ctx.beginPath();
            ctx.arc(1.5, 2.2, armR * 0.88, baseAng - 1.15, baseAng);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 5.2 * fade;
            ctx.stroke();
            ctx.beginPath();
            ctx.arc(0, 0, armR * 0.88, baseAng - 1.15, baseAng);
            ctx.strokeStyle = sig.secondaryColor;
            ctx.lineWidth = 3.8 * fade;
            ctx.stroke();
          }

          // Spinning layered golden cut-paper cross sigil
          ctx.rotate(spin);
          const w = armR * 0.26;
          const traceCross = (ox: number, oy: number) => {
            ctx.beginPath();
            ctx.moveTo(-w + ox, -armR + oy);
            ctx.lineTo(w + ox, -armR + oy);
            ctx.lineTo(w + ox, -w + oy);
            ctx.lineTo(armR + ox, -w + oy);
            ctx.lineTo(armR + ox, w + oy);
            ctx.lineTo(w + ox, w + oy);
            ctx.lineTo(w + ox, armR + oy);
            ctx.lineTo(-w + ox, armR + oy);
            ctx.lineTo(-w + ox, w + oy);
            ctx.lineTo(-armR + ox, w + oy);
            ctx.lineTo(-armR + ox, -w + oy);
            ctx.lineTo(-w + ox, -w + oy);
            ctx.closePath();
          };
          traceCross(1.8, 2.4);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceCross(0, 0);
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();

          ctx.beginPath();
          ctx.arc(0, 0, w * 0.72, 0, Math.PI * 2);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.restore();
        }
        break;
      }

      case 'chain-harpoon': {
        const rects = sig.slotRects;
        const pairs: [Point, Point][] = [];
        if (rects.length >= 2) {
          for (let i = 0; i < rects.length - 1; i++) {
            pairs.push([rectCenter(rects[i]), rectCenter(rects[i + 1])]);
          }
        } else {
          const r = rects[0];
          pairs.push([
            { x: r.x - 10, y: r.y - 10 },
            { x: r.x + r.w + 10, y: r.y + r.h + 10 },
          ]);
          pairs.push([
            { x: r.x + r.w + 10, y: r.y - 10 },
            { x: r.x - 10, y: r.y + r.h + 10 },
          ]);
        }

        const snap = easeOutBack(Math.min(1, t / 0.35));
        for (const [a, b] of pairs) {
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 1;
          const ang = Math.atan2(dy, dx);
          const links = Math.max(4, Math.min(14, Math.floor(dist / 16)));
          for (let k = 0; k < links; k++) {
            const u = ((k + 0.5) / links) * Math.min(1, snap);
            const lx = a.x + dx * u;
            const ly = a.y + dy * u;
            ctx.save();
            ctx.translate(lx, ly);
            ctx.rotate(ang);
            ctx.beginPath();
            ctx.ellipse(1.2, 1.8, 7, k % 2 === 0 ? 4 : 2.3, 0, 0, Math.PI * 2);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 3.4;
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(0, 0, 7, k % 2 === 0 ? 4 : 2.3, 0, 0, Math.PI * 2);
            ctx.strokeStyle = k % 2 === 0 ? sig.primaryColor : sig.secondaryColor;
            ctx.lineWidth = 2.4;
            ctx.stroke();
            ctx.restore();
          }

          for (const anchor of [a, b]) {
            traceStarburst(ctx, anchor.x + 1.2, anchor.y + 1.8, 6, 12 * fade, 4 * fade, t * 5);
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();
            traceStarburst(ctx, anchor.x, anchor.y, 6, 12 * fade, 4 * fade, t * 5);
            ctx.fillStyle = sig.coreColor;
            ctx.fill();
          }
        }
        break;
      }

      case 'magnet-field': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const pull = 1 - easeOutCubic(Math.min(1, t / 0.65)) * 0.45;
          const rx = u * 0.62 * pull;
          const ry = u * 0.44 * pull;

          for (let side = -1; side <= 1; side += 2) {
            const color = side < 0 ? '#D94826' : '#2B79B8';
            for (let ring = 0; ring < 2; ring++) {
              const sc = 0.72 + ring * 0.34;
              ctx.beginPath();
              ctx.ellipse(
                c.x + side * rx * 0.38 + 1.4,
                c.y + 2,
                rx * 0.55 * sc,
                ry * sc,
                0,
                side < 0 ? Math.PI * 0.4 : -Math.PI * 0.6,
                side < 0 ? Math.PI * 1.6 : Math.PI * 0.6
              );
              ctx.strokeStyle = PAPER_SHADOW_FILL;
              ctx.lineWidth = 4.6 * fade;
              ctx.stroke();

              ctx.beginPath();
              ctx.ellipse(
                c.x + side * rx * 0.38,
                c.y,
                rx * 0.55 * sc,
                ry * sc,
                0,
                side < 0 ? Math.PI * 0.4 : -Math.PI * 0.6,
                side < 0 ? Math.PI * 1.6 : Math.PI * 0.6
              );
              ctx.strokeStyle = color;
              ctx.lineWidth = 3.2 * fade;
              ctx.stroke();
            }
          }

          const snapR = u * 0.24 * (1 - t * 0.4);
          traceStarburst(ctx, c.x + 1.2, c.y + 1.8, 4, snapR, snapR * 0.24, t * 4);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceStarburst(ctx, c.x, c.y, 4, snapR, snapR * 0.24, t * 4);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
        }
        break;
      }

      case 'frost-nova': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const spokeLen = u * (0.3 + pop * 0.52);

          // 6-spoke cut-paper frost star crystals with soft sepia shadow (zero wireframe hexagons)
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + t * 0.2;
            const ex = c.x + Math.cos(ang) * spokeLen;
            const ey = c.y + Math.sin(ang) * spokeLen;
            ctx.beginPath();
            ctx.moveTo(c.x + 1.4, c.y + 2);
            ctx.lineTo(ex + 1.4, ey + 2);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 4.4 * fade;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(ex, ey);
            ctx.strokeStyle = sig.primaryColor;
            ctx.lineWidth = 3.0 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = 1.4 * fade;
            ctx.stroke();

            const mx = c.x + Math.cos(ang) * spokeLen * 0.62;
            const my = c.y + Math.sin(ang) * spokeLen * 0.62;
            const barb = spokeLen * 0.24;
            for (const d of [-0.65, 0.65]) {
              ctx.beginPath();
              ctx.moveTo(mx + 1.2, my + 1.6);
              ctx.lineTo(mx + Math.cos(ang + d) * barb + 1.2, my + Math.sin(ang + d) * barb + 1.6);
              ctx.strokeStyle = PAPER_SHADOW_FILL;
              ctx.lineWidth = 2.8 * fade;
              ctx.stroke();
              ctx.beginPath();
              ctx.moveTo(mx, my);
              ctx.lineTo(mx + Math.cos(ang + d) * barb, my + Math.sin(ang + d) * barb);
              ctx.strokeStyle = sig.coreColor;
              ctx.lineWidth = 1.8 * fade;
              ctx.stroke();
            }
          }

          drawLayeredPaperStarburst(
            ctx,
            c.x,
            c.y,
            spokeLen * 0.56,
            6,
            Math.PI / 6 - t * 0.35,
            sig.primaryColor,
            sig.secondaryColor,
            DEFAULT_CORE,
            sig.inkColor
          );
        }
        break;
      }

      case 'gold-fountain': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Radiant 4-tier layered golden cut-paper starburst (clamped cleanly inside left/right/top edges)
          const rawStarR = u * (0.32 + pop * 0.44);
          const clamped = clampBurstToViewport(c.x, c.y, rawStarR, width, u * 0.38, clipTopY);
          drawLayeredPaperStarburst(ctx, clamped.x, clamped.y, clamped.r, 12, t * 1.1, '#C98A1A', '#EBBA34', '#FFE670', sig.inkColor);

          // Tall shimmering cream paper gleam cross with soft cast shadow
          const crossH = u * (0.55 + pop * 0.4);
          const crossW = u * (0.34 + pop * 0.24);
          ctx.beginPath();
          ctx.moveTo(c.x + 1.5, c.y - crossH + 2);
          ctx.lineTo(c.x + 6.5, c.y - 3);
          ctx.lineTo(c.x + crossW + 1.5, c.y + 2);
          ctx.lineTo(c.x + 6.5, c.y + 7);
          ctx.lineTo(c.x + 1.5, c.y + crossH + 2);
          ctx.lineTo(c.x - 3.5, c.y + 7);
          ctx.lineTo(c.x - crossW + 1.5, c.y + 2);
          ctx.lineTo(c.x - 3.5, c.y - 3);
          ctx.closePath();
          ctx.fillStyle = PAPER_TIER_SHADOW;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(c.x, c.y - crossH);
          ctx.lineTo(c.x + 5, c.y - 5);
          ctx.lineTo(c.x + crossW, c.y);
          ctx.lineTo(c.x + 5, c.y + 5);
          ctx.lineTo(c.x, c.y + crossH);
          ctx.lineTo(c.x - 5, c.y + 5);
          ctx.lineTo(c.x - crossW, c.y);
          ctx.lineTo(c.x - 5, c.y - 5);
          ctx.closePath();
          ctx.fillStyle = sig.coreColor;
          ctx.fill();

          // Twin golden paper ribbon arcs rising from the slot
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(c.x + 1.5, c.y + 2);
            ctx.quadraticCurveTo(
              c.x + side * u * 0.36 + 1.5,
              c.y - u * 0.72 + 2,
              c.x + side * u * 0.65 * pop + 1.5,
              c.y - u * 0.22 + 2
            );
            ctx.strokeStyle = PAPER_TIER_SHADOW;
            ctx.lineWidth = 3.8 * fade;
            ctx.stroke();

            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.quadraticCurveTo(
              c.x + side * u * 0.36,
              c.y - u * 0.72,
              c.x + side * u * 0.65 * pop,
              c.y - u * 0.22
            );
            ctx.strokeStyle = sig.secondaryColor;
            ctx.lineWidth = 2.6 * fade;
            ctx.stroke();
          }
        }
        break;
      }

      case 'clock-warp': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const dialR = rectUnit(r) * (0.36 + pop * 0.28) * sig.intensity;

          // Layered matte cut-paper brass/cobalt clock ring with soft sepia shadow (zero black wireframe)
          ctx.beginPath();
          ctx.arc(c.x + 1.5, c.y + 2.2, dialR, 0, Math.PI * 2);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = 4.8 * fade;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(c.x, c.y, dialR, 0, Math.PI * 2);
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 3.2 * fade;
          ctx.stroke();

          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            const inner = k % 3 === 0 ? dialR * 0.72 : dialR * 0.84;
            ctx.beginPath();
            ctx.moveTo(c.x + Math.cos(ang) * inner, c.y + Math.sin(ang) * inner);
            ctx.lineTo(c.x + Math.cos(ang) * dialR, c.y + Math.sin(ang) * dialR);
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = k % 3 === 0 ? 2.2 : 1.2;
            ctx.stroke();
          }

          const minAng = -Math.PI * 0.5 + t * Math.PI * 7.5;
          const hrAng = -Math.PI * 0.5 - t * Math.PI * 2.5;
          for (const [ang, len, col] of [
            [minAng, dialR * 0.78, sig.coreColor],
            [hrAng, dialR * 0.52, sig.secondaryColor],
          ] as const) {
            ctx.beginPath();
            ctx.moveTo(c.x + 1.2, c.y + 1.8);
            ctx.lineTo(c.x + Math.cos(ang) * len + 1.2, c.y + Math.sin(ang) * len + 1.8);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 3.6 * fade;
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len);
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.6 * fade;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
        }
        break;
      }

      case 'pinata-burst': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Festive 4-tier layered matte cut-paper starburst (clamped cleanly inside left/right/top edges)
          const rawStarR = u * (0.34 + pop * 0.46) * (t > 0.65 ? 1 - (t - 0.65) * 0.35 : 1);
          const clamped = clampBurstToViewport(c.x, c.y, rawStarR, width, u * 0.38, clipTopY);
          const rot = t * 0.8 + i;
          drawLayeredPaperStarburst(
            ctx,
            clamped.x,
            clamped.y,
            clamped.r,
            12,
            rot,
            sig.primaryColor || '#D13B32',
            sig.secondaryColor || '#EE6C29',
            '#FBD444',
            sig.inkColor
          );

          // 6 radiating matte crepe-paper streamer ribbons casting soft warm sepia shadows
          for (let k = 0; k < 6; k++) {
            const ang = (k / 6) * Math.PI * 2 + 0.3;
            const len = u * (0.3 + easeOutCubic(t) * 0.78);
            const pts: Point[] = [];
            for (let s = 0; s <= 5; s++) {
              const frac = s / 5;
              const d = len * frac;
              const perp = Math.sin(frac * Math.PI * 3 + t * 10 + k) * 6;
              pts.push({
                x: c.x + Math.cos(ang) * d - Math.sin(ang) * perp,
                y: c.y + Math.sin(ang) * d + Math.cos(ang) * perp,
              });
            }
            ctx.save();
            ctx.translate(1.4, 2.0);
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = PAPER_TIER_SHADOW;
            ctx.lineWidth = 4.2 * fade;
            ctx.stroke();
            ctx.restore();
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = RAINBOW_PALETTE[k % RAINBOW_PALETTE.length];
            ctx.lineWidth = 3.2 * fade;
            ctx.stroke();
          }
        }
        break;
      }

      case 'spotlight-lock': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const pad = (1 - easeOutBack(Math.min(1, t / 0.34))) * 16 + 4;
          const topY = sig.boardRect ? sig.boardRect.y - 24 : c.y - 120;

          // Sweeping translucent golden spotlight cone
          ctx.beginPath();
          ctx.moveTo(c.x - 10, topY);
          ctx.lineTo(c.x + 10, topY);
          ctx.lineTo(r.x + r.w + 8, r.y + r.h);
          ctx.lineTo(r.x - 8, r.y + r.h);
          ctx.closePath();
          ctx.save();
          ctx.globalAlpha = clamp(fade * 0.24, 0, 1);
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();
          ctx.restore();

          // 4 snapping inked sniper reticle corner brackets
          const left = r.x - pad;
          const right = r.x + r.w + pad;
          const top = r.y - pad;
          const bottom = r.y + r.h + pad;
          const corner = Math.min(r.w, r.h) * 0.26;
          const brackets: Point[][] = [
            [
              { x: left, y: top + corner },
              { x: left, y: top },
              { x: left + corner, y: top },
            ],
            [
              { x: right - corner, y: top },
              { x: right, y: top },
              { x: right, y: top + corner },
            ],
            [
              { x: right, y: bottom - corner },
              { x: right, y: bottom },
              { x: right - corner, y: bottom },
            ],
            [
              { x: left + corner, y: bottom },
              { x: left, y: bottom },
              { x: left, y: bottom - corner },
            ],
          ];
          for (const br of brackets) {
            ctx.save();
            ctx.translate(1.4, 2);
            tracePolygon(ctx, br, false);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 4.6 * fade;
            ctx.stroke();
            ctx.restore();
            tracePolygon(ctx, br, false);
            ctx.strokeStyle = sig.primaryColor;
            ctx.lineWidth = 3.2 * fade;
            ctx.stroke();
          }

          // Center crosshair lock dot
          ctx.beginPath();
          ctx.arc(c.x + 1, c.y + 1.5, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          ctx.beginPath();
          ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
        }
        break;
      }

      case 'abyss-vortex': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const maxR = u * (0.48 + pop * 0.24);

          // 3-arm layered cut-paper spiral vortex ribbons with soft shadow (zero black wireframe)
          for (let arm = 0; arm < 3; arm++) {
            const base = (arm * Math.PI * 2) / 3 + t * 5.2;
            const pts: Point[] = [];
            for (let s = 0; s <= 12; s++) {
              const frac = s / 12;
              const rad = maxR * (1 - frac * 0.78);
              const ang = base + frac * Math.PI * 1.45;
              pts.push({ x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad });
            }
            ctx.save();
            ctx.translate(1.4, 2);
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 5 * fade;
            ctx.stroke();
            ctx.restore();
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = arm % 2 === 0 ? sig.primaryColor : sig.secondaryColor;
            ctx.lineWidth = 3.2 * fade;
            ctx.stroke();
          }

          drawLayeredPaperStarburst(
            ctx,
            c.x,
            c.y,
            maxR * 0.56,
            8,
            -t * 2.4,
            sig.primaryColor,
            sig.secondaryColor,
            sig.coreColor,
            sig.inkColor
          );
        }
        break;
      }

      case 'sacred-halo': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const topY = sig.boardRect ? sig.boardRect.y - 20 : c.y - 120;

          const beamHalfW = r.w * 0.36 * (0.7 + 0.3 * pop);
          ctx.save();
          ctx.globalAlpha = clamp(fade * 0.28, 0, 1);
          ctx.fillStyle = sig.primaryColor;
          ctx.fillRect(c.x - beamHalfW, topY, beamHalfW * 2, r.y + r.h - topY);
          ctx.restore();

          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(c.x + side * beamHalfW, topY);
            ctx.lineTo(c.x + side * beamHalfW, r.y + r.h);
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = 1.6 * fade;
            ctx.stroke();
          }

          const haloY = r.y + r.h * 0.14 - t * 10;
          for (const [rx, ry, col] of [
            [u * 0.56, u * 0.2, sig.primaryColor],
            [u * 0.38, u * 0.13, sig.coreColor],
          ] as const) {
            ctx.beginPath();
            ctx.ellipse(c.x + 1.2, haloY + 1.8, rx, ry, 0, 0, Math.PI * 2);
            ctx.strokeStyle = PAPER_SHADOW_FILL;
            ctx.lineWidth = 3.6 * fade;
            ctx.stroke();
            ctx.beginPath();
            ctx.ellipse(c.x, haloY, rx, ry, 0, 0, Math.PI * 2);
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.4 * fade;
            ctx.stroke();
          }
        }
        break;
      }

      case 'vine-lash': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const span = Math.hypot(r.w, r.h) * (0.65 + pop * 0.32);
          const ang = sig.slashAngleRad + (i % 2 === 0 ? 0.25 : -0.25);
          const cos = Math.cos(ang);
          const sin = Math.sin(ang);
          const nx = -sin;
          const ny = cos;

          const pts: Point[] = [];
          const steps = 12;
          const reach = easeOutExpo(Math.min(1, t / 0.32));
          for (let s = 0; s <= steps; s++) {
            const frac = (s / steps) * reach;
            const along = lerp(-span * 0.55, span * 0.55, frac);
            const curl = Math.sin(frac * Math.PI * 2.5) * 14;
            pts.push({
              x: c.x + cos * along + nx * curl,
              y: c.y + sin * along + ny * curl,
            });
          }

          ctx.save();
          ctx.translate(1.5, 2.2);
          tracePolygon(ctx, pts, false);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = 6 * fade;
          ctx.stroke();
          ctx.restore();
          tracePolygon(ctx, pts, false);
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 4.4 * fade;
          ctx.stroke();

          for (let s = 2; s < pts.length - 1; s += 2) {
            const p = pts[s];
            const dir = s % 4 === 0 ? 1 : -1;
            const tipX = p.x + nx * dir * 10;
            const tipY = p.y + ny * dir * 10;
            ctx.beginPath();
            ctx.moveTo(p.x - cos * 3 + 1.2, p.y - sin * 3 + 1.8);
            ctx.lineTo(tipX + 1.2, tipY + 1.8);
            ctx.lineTo(p.x + cos * 3 + 1.2, p.y + sin * 3 + 1.8);
            ctx.closePath();
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();
            ctx.beginPath();
            ctx.moveTo(p.x - cos * 3, p.y - sin * 3);
            ctx.lineTo(tipX, tipY);
            ctx.lineTo(p.x + cos * 3, p.y + sin * 3);
            ctx.closePath();
            ctx.fillStyle = sig.secondaryColor;
            ctx.fill();
          }
        }
        break;
      }
    }

    registerInkStroke(ctx, sig.inkColor);
    ctx.restore();
  }

  // ─── Layer 4.5 & Homing Trails: Enemy Impact Rings & Curved Volley Streaks ──

  private drawEnemyImpactRing(ctx: CanvasRenderingContext2D, ring: LiveEnemyImpactRing): void {
    const t = clamp(ring.ageMs / ring.ttlMs, 0, 1);
    if (t >= 1) return;
    // Keep Sunny Gecko's expressive recoiling face 100% unobstructed (FxStage's bold `-10` comic starburst to the right owns stage impact!)
    registerInkStroke(ctx, ring.inkColor);
  }

  private drawAllyVolleyTrail(ctx: CanvasRenderingContext2D, p: LiveAllyVolleyParticle): void {
    const u = clamp((p.ageMs - p.delayMs) / Math.max(1, p.flightMs), 0, 1);
    if (u <= 0.03 || u >= 1) return;
    const eHead = Math.pow(u, 1.32);
    const eMid = Math.pow(Math.max(0, u - 0.06), 1.32);
    const eTail = Math.pow(Math.max(0, u - 0.14), 1.32);
    const head = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, eHead);
    const mid = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, eMid);
    const rawTail = quadPoint(p.allyOrigin, p.allyControl, p.allyTarget, eTail);
    const tailDist = Math.hypot(head.x - rawTail.x, head.y - rawTail.y);
    if (tailDist < 2.5) return;

    const cap = tailDist > 22 ? 22 / tailDist : 1;
    const tailX = head.x + (rawTail.x - head.x) * cap;
    const tailY = clamp(head.y + (rawTail.y - head.y) * cap, p.stageTopY + 3, p.stageBottomY - 3);
    const midX = head.x + (mid.x - head.x) * cap;
    const midY = clamp(head.y + (mid.y - head.y) * cap, p.stageTopY + 3, p.stageBottomY - 3);
    const headY = clamp(head.y, p.stageTopY + 3, p.stageBottomY - 3);
    const strokeW = clamp(p.size * 0.36, 1.8, 3.2);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.globalAlpha = 0.28;
    ctx.beginPath();
    ctx.moveTo(tailX + 1.0, tailY + 1.5);
    ctx.quadraticCurveTo(midX + 1.0, midY + 1.5, head.x + 1.0, headY + 1.5);
    ctx.strokeStyle = PAPER_SHADOW_FILL;
    ctx.lineWidth = strokeW + 1.2;
    ctx.stroke();

    ctx.globalAlpha = 0.72;
    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.quadraticCurveTo(midX, midY, head.x, headY);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = strokeW;
    ctx.stroke();

    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.moveTo(midX, midY);
    ctx.lineTo(head.x, headY);
    ctx.strokeStyle = p.coreColor || DEFAULT_CORE;
    ctx.lineWidth = Math.max(1.0, strokeW * 0.42);
    ctx.stroke();

    ctx.restore();
  }

  private drawAllyImpactFlash(ctx: CanvasRenderingContext2D, flash: LiveAllyImpactFlash): void {
    const t = clamp(flash.ageMs / Math.max(1, flash.ttlMs), 0, 1);
    if (t >= 1) return;
    const pop = easeOutExpo(Math.min(1, t / 0.38));
    const fade = t < 0.42 ? 1 : 1 - (t - 0.42) / 0.58;
    if (fade <= 0.02) return;
    const outerR = Math.max(5, flash.maxRadius * (0.42 + pop * 0.58));
    const rot = (flash.seed % 100) * 0.03 + t * 0.85;

    ctx.save();
    ctx.globalAlpha = clamp(fade * 0.92, 0, 1);
    ctx.lineJoin = 'round';

    // Compact 2-tier matte cut-paper contact spark (strictly smaller than local hero starbursts)
    traceStarburst(ctx, flash.x + 1.4, flash.y + 2.0, 6, outerR, outerR * 0.46, rot);
    ctx.fillStyle = PAPER_SHADOW_FILL;
    ctx.fill();

    traceStarburst(ctx, flash.x, flash.y, 6, outerR, outerR * 0.46, rot);
    ctx.fillStyle = DEFAULT_CORE;
    ctx.fill();
    ctx.strokeStyle = PAPER_CUT_EDGE;
    ctx.lineWidth = 1.25;
    ctx.stroke();

    traceStarburst(ctx, flash.x, flash.y, 6, outerR * 0.74, outerR * 0.34, rot + 0.18);
    ctx.fillStyle = flash.primaryColor;
    ctx.fill();

    traceStarburst(ctx, flash.x, flash.y, 6, outerR * 0.36, outerR * 0.16, rot);
    ctx.fillStyle = flash.coreColor || DEFAULT_CORE;
    ctx.fill();

    registerInkStroke(ctx, flash.inkColor);
    ctx.restore();
  }

  private drawHomingTrail(
    ctx: CanvasRenderingContext2D,
    p: LiveParticle,
    clipY: number,
    hudBandTop: number
  ): void {
    const h = p.homing;
    if (!h) return;
    const u = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (u <= 0.03 || u >= 1) return;

    const ttlSec = p.ttlMs / 1000;
    const mid = sampleHomingCurveInto(h, Math.max(0, u - 0.02), ttlSec, SCRATCH_HOMING_MID);
    const rawTail = sampleHomingCurveInto(h, Math.max(0, u - 0.042), ttlSec, SCRATCH_HOMING_TAIL);
    const tailDist = Math.hypot(p.x - rawTail.x, p.y - rawTail.y);
    if (tailDist < 2.5) return;

    // Cap tail length to <= 18px so homing sparks leave a delicate cut-paper comet whisper inside the board
    const cap = tailDist > 18 ? 18 / tailDist : 1;
    const tailX = p.x + (rawTail.x - p.x) * cap;
    const tailY = p.y + (rawTail.y - p.y) * cap;
    const midX = p.x + (mid.x - p.x) * cap;
    const midY = p.y + (mid.y - p.y) * cap;

    // Never allow a trail tail to poke into the HUD/apron text band
    if (
      clipY > 0 &&
      ((p.y <= hudBandTop && tailY > hudBandTop) ||
        (p.y >= clipY && tailY < clipY))
    ) {
      return;
    }

    const onStage = clipY > 0 && p.y <= hudBandTop;
    const strokeW = clamp(p.size * 0.32, 1.5, 3.0);

    // Above the board (on the stage near the foe), keep the trail invisible so zero stray red darts poke at Sunny Gecko's feet or face
    ctx.globalAlpha = onStage ? 0.01 : 0.66;

    if (!onStage) {
      ctx.beginPath();
      ctx.moveTo(tailX + 1.2, tailY + 1.8);
      ctx.quadraticCurveTo(midX + 1.2, midY + 1.8, p.x + 1.2, p.y + 1.8);
      ctx.strokeStyle = PAPER_SHADOW_FILL;
      ctx.lineWidth = strokeW + 1.2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.moveTo(tailX, tailY);
    ctx.quadraticCurveTo(midX, midY, p.x, p.y);
    ctx.strokeStyle = p.color;
    ctx.lineWidth = strokeW;
    ctx.stroke();

    ctx.globalAlpha = 1;
  }

  /**
   * Tapered solid cut-paper velocity speed-streak wedge rendered behind high-damage
   * (`100+` / `1,000+` / `10,000+`) burst particles and flying torn card shards.
   */
  private drawVelocityStreak(ctx: CanvasRenderingContext2D, p: LiveParticle): void {
    const weight = p.streakWeight ?? 0;
    if (weight <= 0) return;
    const t = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (t >= 1) return;
    const speed = Math.hypot(p.vx, p.vy);
    if (speed < 140) return;

    const fade = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
    const alpha = clamp(fade * (0.42 + weight * 0.22), 0, 1);
    if (alpha <= 0.02) return;

    const invSpeed = 1 / speed;
    const dirX = p.vx * invSpeed;
    const dirY = p.vy * invSpeed;
    const nx = -dirY;
    const ny = dirX;
    const tailLen = clamp(speed * (0.024 + weight * 0.032), 8, 42);
    const halfW = clamp(p.size * (0.24 + weight * 0.14), 1.8, 5.5) * fade;
    const tx = p.x - dirX * tailLen;
    const ty = p.y - dirY * tailLen;

    ctx.globalAlpha = alpha;
    // Soft cast paper drop shadow
    ctx.beginPath();
    ctx.moveTo(p.x + nx * halfW + 1.4, p.y + ny * halfW + 2.0);
    ctx.lineTo(tx + 1.4, ty + 2.0);
    ctx.lineTo(p.x - nx * halfW + 1.4, p.y - ny * halfW + 2.0);
    ctx.closePath();
    ctx.fillStyle = PAPER_TIER_SHADOW;
    ctx.fill();

    // Soft matte cut-paper wedge tail (zero harsh white needles!)
    ctx.beginPath();
    ctx.moveTo(p.x + nx * halfW, p.y + ny * halfW);
    ctx.lineTo(tx, ty);
    ctx.lineTo(p.x - nx * halfW, p.y - ny * halfW);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // ─── Layer 5: 25 Bespoke Sakurai Ink-Outlined Vector Particles ────────────

  private drawParticle(
    ctx: CanvasRenderingContext2D,
    p: LiveParticle,
    baseTx: DOMMatrix | null
  ): void {
    const t = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (t >= 1) return;

    const isHoming = p.kind === 'homing';
    // Homing projectiles stay 100% solid right up to enemy contact; burst/impact fade cleanly at the tail
    const enter = isHoming
      ? t < 0.14
        ? 0.7 + (t / 0.14) * 0.42
        : 1.12 - ((t - 0.14) / 0.86) * 0.12
      : t < 0.1
        ? 0.55 + (t / 0.1) * 0.55
        : 1;
    const exit = isHoming ? 1 : t < 0.68 ? 1 : 1 - (t - 0.68) / 0.32;
    const alpha = clamp(exit, 0, 1);
    if (alpha <= 0.01) return;

    const r = p.size * enter * (0.45 + 0.55 * exit);
    const inkW = clamp(r * 0.22, 1.3, 2.4);

    if (baseTx) {
      ctx.setTransform(baseTx.a, baseTx.b, baseTx.c, baseTx.d, baseTx.e, baseTx.f);
    } else {
      ctx.save();
    }
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.lineWidth = inkW;
    ctx.strokeStyle = p.inkColor;

    switch (p.shape) {
      case 'shard': {
        // Warm cut-paper cardstock confetti shard (remap any pitch-black charcoal fills to vibrant crimson/orange!)
        const sr = r * 0.68;
        const upper = p.color.toUpperCase();
        const warmFill =
          upper === '#1E1410' || upper === '#161412' || upper === '#26211E' || upper === '#1F0F08' || upper === '#171C21'
            ? p.variant % 2 === 0
              ? '#C93B36'
              : '#EE832B'
            : p.color;
        ctx.rotate(p.rotation);
        // Soft warm sepia cast cut-paper shadow
        ctx.beginPath();
        ctx.moveTo(-sr * 0.9 + 1.6, -sr * 0.25 + 2.2);
        ctx.lineTo(1.6, -sr * 1.15 + 2.2);
        ctx.lineTo(sr * 0.95 + 1.6, -sr * 0.1 + 2.2);
        ctx.lineTo(sr * 0.45 + 1.6, sr * 0.95 + 2.2);
        ctx.lineTo(-sr * 0.65 + 1.6, sr * 0.6 + 2.2);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        // Crisp cream die-cut outer edge + warm construction paper shard
        ctx.beginPath();
        ctx.moveTo(-sr * 0.9, -sr * 0.25);
        ctx.lineTo(0, -sr * 1.15);
        ctx.lineTo(sr * 0.95, -sr * 0.1);
        ctx.lineTo(sr * 0.45, sr * 0.95);
        ctx.lineTo(-sr * 0.65, sr * 0.6);
        ctx.closePath();
        ctx.fillStyle = warmFill;
        ctx.fill();
        ctx.strokeStyle = DEFAULT_CORE;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        // Folded origami bevel highlight facet
        ctx.beginPath();
        ctx.moveTo(0, -sr * 0.78);
        ctx.lineTo(sr * 0.48, -sr * 0.08);
        ctx.lineTo(-sr * 0.14, sr * 0.18);
        ctx.closePath();
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'spark': {
        // Compact folded origami 4-point cut-paper star scrap with soft sepia shadow (ZERO harsh razor needles!)
        const sr = r * 0.88;
        ctx.rotate(p.rotation);
        traceStarburst(ctx, 1.5, 2.1, 4, sr, sr * 0.36, 0);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        traceStarburst(ctx, 0, 0, 4, sr, sr * 0.36, 0);
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();

        traceStarburst(ctx, 0, 0, 4, sr * 0.68, sr * 0.26, 0);
        ctx.fillStyle = p.color;
        ctx.fill();
        break;
      }

      case 'ember': {
        const er = r * 0.8;
        const angle = Math.atan2(p.vy, p.vx) + Math.PI * 0.5;
        ctx.rotate(angle);
        // Crisp angled folded origami diamond scrap with bright colored inner patch & soft cast shadow (zero black outline)
        ctx.beginPath();
        ctx.moveTo(1.5, -er * 1.18 + 2.1);
        ctx.lineTo(er * 0.82 + 1.5, er * 0.1 + 2.1);
        ctx.lineTo(1.5, er * 0.94 + 2.1);
        ctx.lineTo(-er * 0.82 + 1.5, er * 0.1 + 2.1);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -er * 1.18);
        ctx.lineTo(er * 0.82, er * 0.1);
        ctx.lineTo(0, er * 0.94);
        ctx.lineTo(-er * 0.82, er * 0.1);
        ctx.closePath();
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-er * 0.82, er * 0.1);
        ctx.lineTo(er * 0.82, er * 0.1);
        ctx.lineTo(0, er * 0.94);
        ctx.closePath();
        ctx.fillStyle = 'rgba(182, 160, 128, 0.22)';
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -er * 0.68);
        ctx.lineTo(er * 0.48, er * 0.1);
        ctx.lineTo(0, er * 0.58);
        ctx.lineTo(-er * 0.48, er * 0.1);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        break;
      }

      case 'smoke': {
        const grow = 0.78 + t * 0.62;
        const sr = r * grow;
        ctx.rotate(p.rotation * 0.35);
        // Clean 2-tier matte cream/warm-sand scalloped cut-paper puff cloud with soft sepia cast shadow (ZERO black outlines!)
        const lobes: readonly [number, number, number][] = [
          [-sr * 0.42, sr * 0.14, sr * 0.54],
          [sr * 0.42, sr * 0.16, sr * 0.5],
          [0, -sr * 0.24, sr * 0.64],
          [0, sr * 0.24, sr * 0.44],
        ];
        // Outer cast sepia shadow
        ctx.fillStyle = PAPER_SHADOW_FILL;
        for (const [lx, ly, lr] of lobes) {
          ctx.beginPath();
          ctx.arc(lx + 1.8, ly + 2.5, lr, 0, Math.PI * 2);
          ctx.fill();
        }
        // Tier 1: Warm-sand shaded lower paper puff
        ctx.fillStyle = PAPER_PUFF_BACK;
        for (const [lx, ly, lr] of lobes) {
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
          ctx.fill();
        }
        // Tier 2 shadow + matte cream top scalloped puff
        ctx.fillStyle = 'rgba(44, 28, 16, 0.12)';
        for (let k = 0; k < 3; k++) {
          const [lx, ly, lr] = lobes[k];
          ctx.beginPath();
          ctx.arc(lx * 0.72 + 1.0, ly * 0.72 - sr * 0.08 + 1.4, lr * 0.74, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = PAPER_PUFF_TOP;
        for (let k = 0; k < 3; k++) {
          const [lx, ly, lr] = lobes[k];
          ctx.beginPath();
          ctx.arc(lx * 0.72, ly * 0.72 - sr * 0.08, lr * 0.74, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }

      case 'coin': {
        const tilt = Math.cos(p.phase);
        const rx = Math.max(0.24, Math.abs(tilt)) * r;
        ctx.rotate(p.rotation * 0.25);

        // Soft cast sepia drop shadow beneath layered matte gold cut-paper medallion (ZERO black stroke!)
        ctx.beginPath();
        ctx.ellipse(1.5, 2.2, rx, r, 0, 0, Math.PI * 2);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        // Warm bronze-gold extruded paper rim
        ctx.beginPath();
        ctx.ellipse(tilt >= 0 ? 1.4 : -1.4, 0.4, rx, r, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#C98A1A';
        ctx.fill();

        // Matte sunny-gold face
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2);
        ctx.fillStyle = '#F5C642';
        ctx.fill();

        // Embossed inner warm-cream medallion ring
        if (rx > r * 0.35) {
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.54, r * 0.58, 0, 0, Math.PI * 2);
          ctx.strokeStyle = DEFAULT_CORE;
          ctx.lineWidth = Math.max(1.1, inkW * 0.7);
          ctx.stroke();
        }
        break;
      }

      case 'confetti': {
        const cr = r * 0.76;
        const flutter = Math.max(0.28, Math.abs(Math.cos(p.phase)));
        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        if (p.variant % 2 === 0) {
          // Crisp angled solid triangular cut-paper confetti shard with cast shadow (t1_out_04.jpg)
          ctx.beginPath();
          ctx.moveTo(1.5, -cr * 1.15 + 2.0);
          ctx.lineTo(cr * 1.05 + 1.5, cr * 0.72 + 2.0);
          ctx.lineTo(-cr * 0.95 + 1.5, cr * 0.45 + 2.0);
          ctx.closePath();
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, -cr * 1.15);
          ctx.lineTo(cr * 1.05, cr * 0.72);
          ctx.lineTo(-cr * 0.95, cr * 0.45);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
        } else {
          // Compact folded origami cream diamond scrap with bright colored inner diamond (ZERO black outline!)
          ctx.beginPath();
          ctx.moveTo(1.5, -cr * 1.05 + 2.0);
          ctx.lineTo(cr * 1.05 + 1.5, 2.0);
          ctx.lineTo(1.5, cr * 1.05 + 2.0);
          ctx.lineTo(-cr * 1.05 + 1.5, 2.0);
          ctx.closePath();
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, -cr * 1.05);
          ctx.lineTo(cr * 1.05, 0);
          ctx.lineTo(0, cr * 1.05);
          ctx.lineTo(-cr * 1.05, 0);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(-cr * 1.05, 0);
          ctx.lineTo(cr * 1.05, 0);
          ctx.lineTo(0, cr * 1.05);
          ctx.closePath();
          ctx.fillStyle = 'rgba(182, 160, 128, 0.22)';
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, -cr * 0.56);
          ctx.lineTo(cr * 0.56, 0);
          ctx.lineTo(0, cr * 0.56);
          ctx.lineTo(-cr * 0.56, 0);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
        }
        break;
      }

      case 'snowflake': {
        ctx.rotate(p.rotation);
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const ex = Math.cos(ang) * r * 1.12;
          const ey = Math.sin(ang) * r * 1.12;
          ctx.beginPath();
          ctx.moveTo(1.2, 1.8);
          ctx.lineTo(ex + 1.2, ey + 1.8);
          ctx.strokeStyle = PAPER_SHADOW_FILL;
          ctx.lineWidth = inkW + 1.2;
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = p.color;
          ctx.lineWidth = inkW + 0.6;
          ctx.stroke();

          const mx = ex * 0.6;
          const my = ey * 0.6;
          const b = r * 0.36;
          for (const d of [-0.7, 0.7]) {
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + Math.cos(ang + d) * b, my + Math.sin(ang + d) * b);
            ctx.strokeStyle = p.coreColor;
            ctx.lineWidth = Math.max(1.1, inkW * 0.75);
            ctx.stroke();
          }
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'lightning-seg': {
        ctx.rotate(p.rotation);
        const traceBolt = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.moveTo(-r * 1.2 + ox, -r * 0.55 + oy);
          ctx.lineTo(-r * 0.2 + ox, -r * 0.1 + oy);
          ctx.lineTo(-r * 0.45 + ox, r * 0.25 + oy);
          ctx.lineTo(r * 0.45 + ox, -r * 0.18 + oy);
          ctx.lineTo(r * 0.2 + ox, r * 0.2 + oy);
          ctx.lineTo(r * 1.2 + ox, r * 0.6 + oy);
        };
        traceBolt(1.4, 2.0);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = inkW + 2.4;
        ctx.stroke();
        traceBolt(0, 0);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW + 1.4;
        ctx.stroke();
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1, inkW * 0.65);
        ctx.stroke();
        break;
      }

      case 'heart': {
        ctx.rotate(p.rotation * 0.22);
        const traceHeart = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.moveTo(ox, r * 0.92 + oy);
          ctx.bezierCurveTo(-r * 1.35 + ox, r * 0.1 + oy, -r * 1.15 + ox, -r * 1.05 + oy, ox, -r * 0.35 + oy);
          ctx.bezierCurveTo(r * 1.15 + ox, -r * 1.05 + oy, r * 1.35 + ox, r * 0.1 + oy, ox, r * 0.92 + oy);
          ctx.closePath();
        };
        traceHeart(1.4, 2.0);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();
        traceHeart(0, 0);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(-r * 0.38, -r * 0.28, r * 0.22, r * 0.13, -0.55, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'clover': {
        ctx.rotate(p.rotation);
        for (let k = 0; k < 4; k++) {
          ctx.save();
          ctx.rotate((k * Math.PI) / 2);
          ctx.beginPath();
          ctx.moveTo(1.2, 1.8);
          ctx.bezierCurveTo(-r * 0.62 + 1.2, -r * 0.48 + 1.8, -r * 0.45 + 1.2, -r * 1.12 + 1.8, 1.2, -r * 0.85 + 1.8);
          ctx.bezierCurveTo(r * 0.45 + 1.2, -r * 1.12 + 1.8, r * 0.62 + 1.2, -r * 0.48 + 1.8, 1.2, 1.8);
          ctx.closePath();
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-r * 0.62, -r * 0.48, -r * 0.45, -r * 1.12, 0, -r * 0.85);
          ctx.bezierCurveTo(r * 0.45, -r * 1.12, r * 0.62, -r * 0.48, 0, 0);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'star4': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(1.5, -r * 1.2 + 2.0);
        ctx.quadraticCurveTo(r * 0.18 + 1.5, -r * 0.18 + 2.0, r * 1.2 + 1.5, 2.0);
        ctx.quadraticCurveTo(r * 0.18 + 1.5, r * 0.18 + 2.0, 1.5, r * 1.2 + 2.0);
        ctx.quadraticCurveTo(-r * 0.18 + 1.5, r * 0.18 + 2.0, -r * 1.2 + 1.5, 2.0);
        ctx.quadraticCurveTo(-r * 0.18 + 1.5, -r * 0.18 + 2.0, 1.5, -r * 1.2 + 2.0);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 1.2);
        ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r * 1.2, 0);
        ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r * 1.2);
        ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r * 1.2, 0);
        ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r * 1.2);
        ctx.closePath();
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 0.92);
        ctx.quadraticCurveTo(r * 0.14, -r * 0.14, r * 0.92, 0);
        ctx.quadraticCurveTo(r * 0.14, r * 0.14, 0, r * 0.92);
        ctx.quadraticCurveTo(-r * 0.14, r * 0.14, -r * 0.92, 0);
        ctx.quadraticCurveTo(-r * 0.14, -r * 0.14, 0, -r * 0.92);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.26, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'prism-tri': {
        ctx.rotate(p.rotation);
        const h = r * 1.12;
        ctx.beginPath();
        ctx.moveTo(1.5, -h + 2.1);
        ctx.lineTo(h * 0.92 + 1.5, h * 0.72 + 2.1);
        ctx.lineTo(-h * 0.92 + 1.5, h * 0.72 + 2.1);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(h * 0.92, h * 0.72);
        ctx.lineTo(-h * 0.92, h * 0.72);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -h * 0.45);
        ctx.lineTo(h * 0.3, h * 0.34);
        ctx.lineTo(-h * 0.3, h * 0.34);
        ctx.closePath();
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'gear': {
        ctx.rotate(p.rotation);
        const teeth = 8;
        const outerR = r * 1.1;
        const innerR = r * 0.74;
        const traceGear = (ox: number, oy: number) => {
          ctx.beginPath();
          for (let k = 0; k < teeth * 2; k++) {
            const a0 = (k * Math.PI) / teeth;
            const rad = k % 2 === 0 ? outerR : innerR;
            const px = Math.cos(a0) * rad + ox;
            const py = Math.sin(a0) * rad + oy;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };
        traceGear(1.4, 2.0);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();
        traceGear(0, 0);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'sand': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(1.2, -r * 0.85 + 1.8);
        ctx.lineTo(r * 0.7 + 1.2, 1.8);
        ctx.lineTo(1.2, r * 0.85 + 1.8);
        ctx.lineTo(-r * 0.7 + 1.2, 1.8);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 0.85);
        ctx.lineTo(r * 0.7, 0);
        ctx.lineTo(0, r * 0.85);
        ctx.lineTo(-r * 0.7, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.fillStyle = p.coreColor;
        ctx.beginPath();
        ctx.arc(r * 0.74, -r * 0.5, r * 0.24, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.arc(-r * 0.7, r * 0.56, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'thorn': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(-r * 0.8 + 1.4, r * 0.85 + 2.0);
        ctx.quadraticCurveTo(-r * 0.45 + 1.4, -r * 0.65 + 2.0, r * 1.1 + 1.4, -r * 0.9 + 2.0);
        ctx.quadraticCurveTo(r * 0.15 + 1.4, -r * 0.05 + 2.0, r * 0.55 + 1.4, r * 0.85 + 2.0);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-r * 0.8, r * 0.85);
        ctx.quadraticCurveTo(-r * 0.45, -r * 0.65, r * 1.1, -r * 0.9);
        ctx.quadraticCurveTo(r * 0.15, -r * 0.05, r * 0.55, r * 0.85);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-r * 0.32, r * 0.42);
        ctx.quadraticCurveTo(-r * 0.1, -r * 0.25, r * 0.68, -r * 0.62);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1, inkW * 0.65);
        ctx.stroke();
        break;
      }

      case 'tar-blob': {
        const speed = Math.hypot(p.vx, p.vy);
        const angle = speed > 10 ? Math.atan2(p.vy, p.vx) : p.rotation;
        const stretch = 1 + Math.min(0.85, speed / 360);
        ctx.rotate(angle);

        ctx.beginPath();
        ctx.ellipse(1.4, 2.0, r * 0.92 * stretch, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.92 * stretch, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(-r * 1.22 * stretch, r * 0.12, r * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(r * 0.2, -r * 0.26, r * 0.34, r * 0.14, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'chain-link': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.ellipse(1.2, 1.8, r * 1.12, r * 0.62, 0, 0, Math.PI * 2);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = inkW + 2.2;
        ctx.stroke();
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.12, r * 0.62, 0, 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW + 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.6);
        ctx.lineTo(r * 0.45, -r * 0.6);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.1, inkW * 0.65);
        ctx.stroke();
        break;
      }

      case 'eye-glint': {
        ctx.rotate(p.rotation * 0.15);
        const traceGlint = (ox: number, oy: number) => {
          ctx.beginPath();
          ctx.moveTo(-r * 1.6 + ox, oy);
          ctx.lineTo(ox, -r * 0.24 + oy);
          ctx.lineTo(r * 1.6 + ox, oy);
          ctx.lineTo(ox, r * 0.24 + oy);
          ctx.closePath();
          ctx.moveTo(ox, -r * 1.18 + oy);
          ctx.lineTo(r * 0.22 + ox, oy);
          ctx.lineTo(ox, r * 1.18 + oy);
          ctx.lineTo(-r * 0.22 + ox, oy);
          ctx.closePath();
        };
        traceGlint(1.4, 2.0);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();
        traceGlint(0, 0);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'note': {
        ctx.rotate(p.rotation * 0.22);
        ctx.beginPath();
        ctx.ellipse(-r * 0.28 + 1.2, r * 0.56 + 1.8, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(-r * 0.28, r * 0.56, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(r * 0.18 + 1.2, r * 0.44 + 1.8);
        ctx.lineTo(r * 0.18 + 1.2, -r * 1.05 + 1.8);
        ctx.quadraticCurveTo(r * 0.95 + 1.2, -r * 0.85 + 1.8, r * 0.85 + 1.2, -r * 0.18 + 1.8);
        ctx.strokeStyle = PAPER_SHADOW_FILL;
        ctx.lineWidth = inkW + 1.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(r * 0.18, r * 0.44);
        ctx.lineTo(r * 0.18, -r * 1.05);
        ctx.quadraticCurveTo(r * 0.95, -r * 0.85, r * 0.85, -r * 0.18);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW + 0.6;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-r * 0.42, r * 0.46, r * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'card-suit': {
        ctx.rotate(p.rotation * 0.3);
        if (p.variant % 2 === 0) {
          const traceSuit = (ox: number, oy: number) => {
            ctx.beginPath();
            ctx.moveTo(ox, -r * 1.12 + oy);
            ctx.quadraticCurveTo(r * 0.45 + ox, -r * 0.35 + oy, r * 0.9 + ox, oy);
            ctx.quadraticCurveTo(r * 0.45 + ox, r * 0.35 + oy, ox, r * 1.12 + oy);
            ctx.quadraticCurveTo(-r * 0.45 + ox, r * 0.35 + oy, -r * 0.9 + ox, oy);
            ctx.quadraticCurveTo(-r * 0.45 + ox, -r * 0.35 + oy, ox, -r * 1.12 + oy);
            ctx.closePath();
          };
          traceSuit(1.4, 2.0);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceSuit(0, 0);
          ctx.fillStyle = p.color;
          ctx.fill();
        } else {
          const traceSpade = (ox: number, oy: number) => {
            ctx.beginPath();
            ctx.moveTo(ox, -r * 1.12 + oy);
            ctx.bezierCurveTo(r * 1.12 + ox, -r * 0.15 + oy, r * 1.08 + ox, r * 0.85 + oy, r * 0.22 + ox, r * 0.55 + oy);
            ctx.lineTo(r * 0.38 + ox, r * 1.05 + oy);
            ctx.lineTo(-r * 0.38 + ox, r * 1.05 + oy);
            ctx.lineTo(-r * 0.22 + ox, r * 0.55 + oy);
            ctx.bezierCurveTo(-r * 1.08 + ox, r * 0.85 + oy, -r * 1.12 + ox, -r * 0.15 + oy, ox, -r * 1.12 + oy);
            ctx.closePath();
          };
          traceSpade(1.4, 2.0);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceSpade(0, 0);
          ctx.fillStyle = p.color;
          ctx.fill();
        }
        ctx.beginPath();
        ctx.arc(-r * 0.18, -r * 0.24, r * 0.18, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'feather': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(-r * 1.15 + 1.4, r * 0.45 + 2.0);
        ctx.quadraticCurveTo(-r * 0.15 + 1.4, -r * 0.88 + 2.0, r * 1.2 + 1.4, -r * 0.35 + 2.0);
        ctx.quadraticCurveTo(r * 0.2 + 1.4, r * 0.65 + 2.0, -r * 1.15 + 1.4, r * 0.45 + 2.0);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-r * 1.15, r * 0.45);
        ctx.quadraticCurveTo(-r * 0.15, -r * 0.88, r * 1.2, -r * 0.35);
        ctx.quadraticCurveTo(r * 0.2, r * 0.65, -r * 1.15, r * 0.45);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(-r * 1.3, r * 0.52);
        ctx.quadraticCurveTo(0, -r * 0.1, r * 1.05, -r * 0.28);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.2, inkW * 0.75);
        ctx.stroke();
        break;
      }

      case 'petal': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(1.4, r * 0.95 + 2.0);
        ctx.bezierCurveTo(-r * 0.95 + 1.4, r * 0.35 + 2.0, -r * 0.78 + 1.4, -r * 0.82 + 2.0, 1.4, -r * 1.12 + 2.0);
        ctx.bezierCurveTo(r * 0.78 + 1.4, -r * 0.82 + 2.0, r * 0.95 + 1.4, r * 0.35 + 2.0, 1.4, r * 0.95 + 2.0);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, r * 0.95);
        ctx.bezierCurveTo(-r * 0.95, r * 0.35, -r * 0.78, -r * 0.82, 0, -r * 1.12);
        ctx.bezierCurveTo(r * 0.78, -r * 0.82, r * 0.95, r * 0.35, 0, r * 0.95);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, r * 0.65);
        ctx.lineTo(0, -r * 0.65);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1, inkW * 0.65);
        ctx.stroke();
        break;
      }

      case 'bubble': {
        ctx.beginPath();
        ctx.arc(1.2, 1.8, r, 0, Math.PI * 2);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.82, 0, Math.PI * 2);
        ctx.save();
        ctx.globalAlpha = alpha * 0.55;
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.restore();

        ctx.beginPath();
        ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.24, r * 0.13, -0.7, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'rune': {
        ctx.rotate(p.rotation * 0.35);
        ctx.beginPath();
        ctx.moveTo(1.4, -r * 1.12 + 2.0);
        ctx.lineTo(r * 0.86 + 1.4, 2.0);
        ctx.lineTo(1.4, r * 1.12 + 2.0);
        ctx.lineTo(-r * 0.86 + 1.4, 2.0);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 1.12);
        ctx.lineTo(r * 0.86, 0);
        ctx.lineTo(0, r * 1.12);
        ctx.lineTo(-r * 0.86, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        if (p.variant % 3 === 0) {
          ctx.moveTo(0, -r * 0.7);
          ctx.lineTo(0, r * 0.7);
          ctx.moveTo(-r * 0.4, -r * 0.2);
          ctx.lineTo(r * 0.4, r * 0.2);
        } else if (p.variant % 3 === 1) {
          ctx.moveTo(-r * 0.38, -r * 0.34);
          ctx.lineTo(r * 0.38, -r * 0.34);
          ctx.lineTo(-r * 0.38, r * 0.34);
          ctx.lineTo(r * 0.38, r * 0.34);
        } else {
          ctx.moveTo(0, -r * 0.68);
          ctx.lineTo(r * 0.4, 0);
          ctx.lineTo(0, r * 0.68);
          ctx.moveTo(-r * 0.34, 0);
          ctx.lineTo(r * 0.34, 0);
        }
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.2, inkW * 0.85);
        ctx.stroke();
        break;
      }

      case 'card-shard': {
        const shardVariant = Math.abs(p.variant) % 5;
        const flutter = 0.72 + 0.28 * Math.abs(Math.cos(p.phase * 0.6));
        const cardInkW = Math.max(1.2, inkW * 0.7);
        // Soft warm sepia cast tabletop shadow under floating cardstock shard
        ctx.save();
        ctx.translate(2.4, 3.2);
        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fillRect(-r * 0.88, -r * 1.0, r * 1.76, r * 1.92);
        ctx.restore();

        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = PAPER_CARD_EDGE;

        if (shardVariant === 0) {
          // Clean diagonal-cut half-card (`slice-diagonal` / `mirror-fracture`)
          const hw = r * 0.92;
          const hh = r * 1.18;
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw * 0.88, -hh);
          ctx.lineTo(hw, hh * 0.24);
          ctx.lineTo(-hw * 0.52, hh);
          ctx.lineTo(-hw, hh * 0.78);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();
          ctx.stroke();

          // Colored inner weapon/card pip stripe
          ctx.beginPath();
          ctx.moveTo(-hw * 0.56, -hh * 0.56);
          ctx.lineTo(hw * 0.42, -hh * 0.56);
          ctx.lineTo(hw * 0.42, -hh * 0.14);
          ctx.lineTo(-hw * 0.56, -hh * 0.14);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();

          // Razor specular highlight along the clean diagonal cut seam
          ctx.beginPath();
          ctx.moveTo(hw * 0.86, hh * 0.18);
          ctx.lineTo(-hw * 0.44, hh * 0.88);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.2, cardInkW * 0.75);
          ctx.stroke();
        } else if (shardVariant === 1) {
          // Compact folded cut-paper diamond scrap (`shatter-blast` / `frost-shatter` / `pinata-confetti` / `botanical-bloom` — soft cast shadow, zero black wireframe!)
          const hw = r * 0.86;
          const hh = r * 0.94;
          const traceScrap = (ox: number, oy: number) => {
            ctx.beginPath();
            ctx.moveTo(-hw + ox, -hh + oy);
            ctx.lineTo(hw * 0.85 + ox, -hh + oy);
            ctx.lineTo(hw + ox, -hh * 0.35 + oy);
            ctx.lineTo(hw * 0.56 + ox, oy);
            ctx.lineTo(hw * 0.92 + ox, hh * 0.46 + oy);
            ctx.lineTo(hw * 0.28 + ox, hh * 0.94 + oy);
            ctx.lineTo(-hw * 0.18 + ox, hh * 0.58 + oy);
            ctx.lineTo(-hw * 0.72 + ox, hh + oy);
            ctx.lineTo(-hw + ox, hh * 0.62 + oy);
            ctx.closePath();
          };
          traceScrap(1.5, 2.1);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceScrap(0, 0);
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();

          // Weapon/card pip diamond
          ctx.beginPath();
          ctx.moveTo(-hw * 0.2, -hh * 0.56);
          ctx.lineTo(hw * 0.24, -hh * 0.14);
          ctx.lineTo(-hw * 0.2, hh * 0.28);
          ctx.lineTo(-hw * 0.64, -hh * 0.14);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
        } else if (shardVariant === 2) {
          // Horizontal laser-cut playing-card strip (`prism-vaporise` / `chrono-rewind`)
          const hw = r * 1.38;
          const hh = r * 0.44;
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw * 0.92, hh);
          ctx.lineTo(-hw * 0.94, hh);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();
          ctx.stroke();

          // Colored inner pip ribbon
          ctx.fillStyle = p.color;
          ctx.fillRect(-hw * 0.58, -hh * 0.42, hw * 1.16, hh * 0.84);

          // Luminous laser-cut edge highlight
          ctx.beginPath();
          ctx.moveTo(-hw * 0.88, -hh * 0.72);
          ctx.lineTo(hw * 0.88, -hh * 0.72);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.2, cardInkW * 0.65);
          ctx.stroke();
        } else if (shardVariant === 3) {
          // Rising charred card scrap (`inferno-char`): ivory card stock + #26211E soot + glowing #FF7A1A ember bottom seam
          const hw = r * 0.95;
          const hh = r * 1.05;
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw * 0.96, hh * 0.35);
          ctx.lineTo(hw * 0.44, hh * 0.88);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.48, hh * 0.94);
          ctx.lineTo(-hw, hh * 0.38);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();

          // Charred soot lower band (layered rich solid fills — zero per-particle `createLinearGradient()` GPU alloc!)
          ctx.beginPath();
          ctx.moveTo(-hw * 0.96, hh * 0.02);
          ctx.lineTo(hw * 0.96, -hh * 0.06);
          ctx.lineTo(hw * 0.96, hh * 0.35);
          ctx.lineTo(hw * 0.44, hh * 0.88);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.48, hh * 0.94);
          ctx.lineTo(-hw, hh * 0.38);
          ctx.closePath();
          ctx.fillStyle = '#26211E';
          ctx.fill();
          ctx.beginPath();
          ctx.moveTo(-hw * 0.96, hh * 0.02);
          ctx.lineTo(hw * 0.96, -hh * 0.06);
          ctx.lineTo(hw * 0.96, hh * 0.14);
          ctx.lineTo(-hw * 0.96, hh * 0.18);
          ctx.closePath();
          ctx.fillStyle = 'rgba(255, 253, 245, 0.22)';
          ctx.fill();

          // Colored inner pip dot near top unburned stock
          ctx.beginPath();
          ctx.arc(-hw * 0.25, -hh * 0.48, r * 0.24, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();

          // Glowing #FF7A1A ember border along the torn bottom seam
          ctx.beginPath();
          ctx.moveTo(hw * 0.92, hh * 0.34);
          ctx.lineTo(hw * 0.44, hh * 0.86);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.48, hh * 0.9);
          ctx.lineTo(-hw * 0.94, hh * 0.38);
          ctx.strokeStyle = '#FF7A1A';
          ctx.lineWidth = Math.max(1.8, cardInkW * 0.9);
          ctx.stroke();
        } else {
          // Compact spinning folded paper chunk with soft cast drop shadow (zero harsh black outline!)
          const hw = r * 0.8;
          const hh = r * 1.0;
          const traceChunk = (ox: number, oy: number) => {
            ctx.beginPath();
            ctx.moveTo(-hw + ox, -hh + oy);
            ctx.lineTo(hw + ox, -hh + oy);
            ctx.lineTo(hw + ox, hh * 0.48 + oy);
            ctx.lineTo(hw * 0.22 + ox, hh * 0.98 + oy);
            ctx.lineTo(-hw * 0.36 + ox, hh * 0.62 + oy);
            ctx.lineTo(-hw + ox, hh * 0.88 + oy);
            ctx.closePath();
          };
          traceChunk(1.4, 2.0);
          ctx.fillStyle = PAPER_SHADOW_FILL;
          ctx.fill();
          traceChunk(0, 0);
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();

          // Bold colored inner pip diamond
          ctx.beginPath();
          ctx.moveTo(0, -hh * 0.42);
          ctx.lineTo(hw * 0.42, 0);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.42, 0);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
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
