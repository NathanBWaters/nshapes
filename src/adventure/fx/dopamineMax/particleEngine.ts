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

const DEFAULT_INK = '#161412';
const DEFAULT_CORE = '#FBF8F1';
const PAPER_SHADOW_FILL = 'rgba(54, 41, 32, 0.24)';
const PAPER_PUFF_LIGHT = '#F1E9D8';
const PAPER_PUFF_SHADE = '#D6C7AC';
const RAINBOW_PALETTE: readonly string[] = [
  '#C93B36',
  '#E86B24',
  '#F2C744',
  '#246960',
  '#1E73B8',
  '#8E62B8',
];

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

/** Build a deterministic jagged lightning polyline between `a` and `b`. */
function buildJaggedPoints(
  a: Point,
  b: Point,
  segments: number,
  amp: number,
  seed: number,
  phaseBucket: number
): Point[] {
  const rng = createSeededRng((seed ^ Math.imul(phaseBucket + 1, 2654435761)) >>> 0);
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const pts: Point[] = [a];
  for (let i = 1; i < segments; i++) {
    const t = i / segments;
    const envelope = Math.sin(t * Math.PI);
    const offset = (rng() * 2 - 1) * amp * (0.45 + 0.55 * envelope);
    pts.push({
      x: a.x + dx * t + nx * offset,
      y: a.y + dy * t + ny * offset,
    });
  }
  pts.push(b);
  return pts;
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
 * Evaluate a homing weapon particle at normalized progress `u` in `[0, 1]`:
 * - `0..scatterRatio` (`0..22%`): outward scatter anticipation out of Act 2's card explosion.
 * - `scatterRatio..1` (`22..100%`): accelerating quadratic Bézier arc slamming into the enemy.
 */
function sampleHomingCurve(
  h: HomingFlightState,
  uRaw: number,
  ttlSec: number
): { x: number; y: number; vx: number; vy: number } {
  const u = clamp(uRaw, 0, 1);
  const split = h.scatterRatio;
  const safeTtlSec = Math.max(0.05, ttlSec);

  if (u <= split) {
    const s = split > 0 ? u / split : 1;
    const eased = easeOutCubic(s);
    const x = lerp(h.origin.x, h.scatterApex.x, eased);
    const y = lerp(h.origin.y, h.scatterApex.y, eased);
    const oneMinusS = 1 - s;
    const derivFactor = (3 * oneMinusS * oneMinusS) / (Math.max(0.01, split) * safeTtlSec);
    return {
      x,
      y,
      vx: (h.scatterApex.x - h.origin.x) * derivFactor,
      vy: (h.scatterApex.y - h.origin.y) * derivFactor,
    };
  }

  const prog = (u - split) / Math.max(0.01, 1 - split);
  const e = 0.25 * prog + 0.75 * prog * prog;
  const pt = quadPoint(h.scatterApex, h.control, h.target, e);
  const deDt = (0.25 + 1.5 * prog) / (Math.max(0.01, 1 - split) * safeTtlSec);
  const dQx = 2 * (1 - e) * (h.control.x - h.scatterApex.x) + 2 * e * (h.target.x - h.control.x);
  const dQy = 2 * (1 - e) * (h.control.y - h.scatterApex.y) + 2 * e * (h.target.y - h.control.y);
  return {
    x: pt.x,
    y: pt.y,
    vx: dQx * deDt,
    vy: dQy * deDt,
  };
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
  private viewportW = 0;
  private viewportH = 0;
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

  public clear(): void {
    this.pendingBursts.length = 0;
    this.particles.length = 0;
    this.signatures.length = 0;
    this.tethers.length = 0;
    this.triads.length = 0;
    this.speedLines.length = 0;
    this.prismPulses.length = 0;
    this.impactRings.length = 0;
  }

  private hasLiveVisuals(): boolean {
    return (
      this.particles.length > 0 ||
      this.signatures.length > 0 ||
      this.tethers.length > 0 ||
      this.triads.length > 0 ||
      this.speedLines.length > 0 ||
      this.prismPulses.length > 0 ||
      this.impactRings.length > 0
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

  public step(rawDtMs: number): void {
    const dtMs = Number.isFinite(rawDtMs) ? Math.max(0, rawDtMs) : 0;

    // 1. Advance existing live entities
    if (dtMs > 0) {
      const dtSec = dtMs / 1000;
      const pendingImpacts: EnemyImpactBurstSpec[] = [];

      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.ageMs += dtMs;
        if (p.ageMs >= p.ttlMs) {
          if (p.homing?.triggersImpactBurst && p.homing.impactSpec) {
            pendingImpacts.push(p.homing.impactSpec);
          }
          this.particles.splice(i, 1);
          continue;
        }
        if (p.homing) {
          const sample = sampleHomingCurve(p.homing, p.ageMs / p.ttlMs, p.ttlMs / 1000);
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

      for (let i = 0; i < pendingImpacts.length; i++) {
        this.spawnEnemyImpactBurst(pendingImpacts[i]);
      }
    }

    // 2. Drain pending delayed bursts whose timer has elapsed
    if (this.pendingBursts.length > 0) {
      for (let i = this.pendingBursts.length - 1; i >= 0; i--) {
        const item = this.pendingBursts[i];
        item.queuedDelayMs -= dtMs;
        if (item.queuedDelayMs <= 0) {
          this.pendingBursts.splice(i, 1);
          this.spawnBurst(item.payload);
        }
      }
    }
  }

  private advanceTimedList<T extends { ageMs: number; ttlMs: number }>(list: T[], dtMs: number): void {
    for (let i = list.length - 1; i >= 0; i--) {
      list[i].ageMs += dtMs;
      if (list[i].ageMs >= list[i].ttlMs) {
        list.splice(i, 1);
      }
    }
  }

  private spawnBurst(payload: DopamineBurstPayload): void {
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
    const dmg = effectiveVfxDamage(rawDmg, payload.isFinishingBlow);
    const bounceAll = Boolean(payload.edgeBounce ?? this.edgeBounceEnabled);
    const ttlMult = damageTtlScale(dmg);
    const distMult = damageDistanceScale(dmg);
    const countMult = damageCountScale(dmg);
    const maxBurstTtl = Math.min(MAX_HIGH_DAMAGE_TTL_MS, Math.round(MAX_EFFECT_TTL_MS * ttlMult));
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
      const sigTtl = Math.min(1400, Math.round(baseSigTtl * Math.min(1.8, ttlMult)));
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

    // 3. Spawn Belt-to-Board Causal Weapon Tethers
    if (payload.sourcePoint && payload.slotRects.length > 0) {
      const tetherTargets = payload.slotRects.slice(0, 4);
      const tetherTtl = clamp(200 + payload.bigTier * 12, 180, 260);
      for (let i = 0; i < tetherTargets.length; i++) {
        const dest = rectCenter(tetherTargets[i]);
        const bendSign = i % 2 === 0 ? 1 : -1;
        this.tethers.push({
          style: profile.tether,
          from: payload.sourcePoint,
          to: dest,
          primaryColor: profile.primaryColor,
          secondaryColor: profile.secondaryColor,
          coreColor,
          inkColor,
          bend: bendSign * (22 + rng() * 24),
          seed: (payload.seed + Math.imul(i + 1, 0x45d9f3b)) >>> 0,
          ageMs: 0,
          ttlMs: tetherTtl,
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
          (payload.seed ^ 0x6c8e9cf5) >>> 0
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

    // Keep multi-slot bursts lively without flooding all 260 slots in one frame
    const slotsToEmit = rects.slice(0, 9);
    const tierBoost = 1 + Math.min(0.45, bigTier * 0.1);
    const perSlotScale = slotsToEmit.length <= 3 ? 1 : Math.max(0.35, 3 / slotsToEmit.length);
    const countPerSlot = Math.max(
      3,
      Math.round(spec.count * perSlotScale * tierBoost * Math.min(1.3, intensity) * countMult)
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
    const piecesPerSlot = clamp(baseCount + extraShards, 2, 6);
    const slotsToEmit = rects.slice(0, 6);
    const shardDrag = lerp(0.968, 0.992, clamp((distMult - 1) / 2.0, 0, 1));
    const shardSizeBoost = 1 + Math.min(0.24, Math.max(0, distMult - 1) * 0.12);
    const isChar = destruction === 'inferno-char';
    const gravity = isChar ? -170 : lerp(340, 210, clamp((ttlMult - 1) / 2.0, 0, 1));

    for (let s = 0; s < slotsToEmit.length; s++) {
      const rect = slotsToEmit[s];
      const center = rectCenter(rect);
      const unit = rectUnit(rect);
      const shardSize = clamp(unit * sizeFactor * shardSizeBoost, 10, 28);

      for (let i = 0; i < piecesPerSlot; i++) {
        // Launch speed scales directly with `distMult`: 140..240 px/s @ 30 dmg -> 420..760 px/s @ 10,000+ dmg
        const speed = lerp(140, 240, rng()) * distMult;
        const baseShardTtl = 460 * (0.88 + rng() * 0.24);
        const ttlMs = clamp(Math.round(baseShardTtl * ttlMult), 200, maxBurstTtl);
        const color = palette[i % palette.length];

        let ox = center.x + (rng() - 0.5) * rect.w * 0.44;
        let oy = center.y + (rng() - 0.5) * rect.h * 0.44;
        let angle = (i / piecesPerSlot) * Math.PI * 2 + (rng() - 0.5) * 0.52;

        if (destruction === 'slice-diagonal' || destruction === 'mirror-fracture') {
          const side = i % 2 === 0 ? 1 : -1;
          const perp = slashRad + (side > 0 ? Math.PI * 0.5 : -Math.PI * 0.5);
          angle = perp + (rng() - 0.5) * 0.32;
          ox = center.x + Math.cos(perp) * rect.w * 0.16;
          oy = center.y + Math.sin(perp) * rect.h * 0.16;
        } else if (destruction === 'prism-vaporise' || destruction === 'chrono-rewind') {
          const rowFrac = piecesPerSlot > 1 ? i / (piecesPerSlot - 1) - 0.5 : 0;
          oy = center.y + rowFrac * rect.h * 0.62;
          const dir = i % 2 === 0 ? 0 : Math.PI;
          angle = dir + (rng() - 0.5) * 0.36;
        } else if (destruction === 'inferno-char') {
          // Charred scraps drift & rocket upward out of the burning card
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
          oy = center.y + rect.h * 0.12 + (rng() - 0.5) * rect.h * 0.28;
        } else if (destruction === 'pinata-confetti' || destruction === 'coin-mint') {
          angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.65;
        } else if (destruction === 'shatter-blast' || destruction === 'frost-shatter') {
          const quadAngle = ((i % 4) + 0.5) * (Math.PI * 0.5);
          angle = quadAngle + (rng() - 0.5) * 0.38;
          ox = center.x + Math.cos(quadAngle) * rect.w * 0.22;
          oy = center.y + Math.sin(quadAngle) * rect.h * 0.22;
        }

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
    seed: number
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
        // Energetic upward arc (coins, confetti, rising embers)
        const angle = -Math.PI * 0.5 + (rng() - 0.5) * 1.15;
        return {
          x: center.x + jitterX * 0.7,
          y: center.y + rect.h * 0.12 + jitterY * 0.35,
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
        return {
          x: center.x + jitterX,
          y: center.y + jitterY,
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

    // Layer 3: Belt-to-Board Causal Weapon Tethers
    for (let i = 0; i < this.tethers.length; i++) {
      this.drawTether(ctx, this.tethers[i]);
    }

    // Layer 4: Vampire Survivors Board Signatures
    for (let i = 0; i < this.signatures.length; i++) {
      this.drawSignature(ctx, this.signatures[i], width, height);
    }

    // Layer 4.5: Act-3 HUD-Safe Enemy Contact Impact Rings (strictly <= 28px radius)
    for (let i = 0; i < this.impactRings.length; i++) {
      this.drawEnemyImpactRing(ctx, this.impactRings[i]);
    }

    // Layer 5: Crisp Ink-Outlined Vector Particles, Flying Torn Card Shards & Speed-Streak Tails
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i];
      if (p.kind === 'homing' && p.homing) {
        this.drawHomingTrail(ctx, p);
      } else if (p.streakWeight && p.streakWeight > 0) {
        this.drawVelocityStreak(ctx, p);
      }
      this.drawParticle(ctx, p);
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
    ctx.globalAlpha = clamp(alpha * 0.9, 0, 1);

    for (let i = 0; i < fx.count; i++) {
      const angle = (i / fx.count) * Math.PI * 2 + (rng() - 0.5) * 0.09;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      // Keep the center 75%+ completely clear for card legibility
      const innerFactor = 0.78 + rng() * 0.14;
      const outerFactor = 1.12 + rng() * 0.16;
      const halfSpread = 0.014 + rng() * 0.018;

      const tipX = cx + cos * rx * innerFactor;
      const tipY = cy + sin * ry * innerFactor;
      const baseX1 = cx + Math.cos(angle - halfSpread) * rx * outerFactor;
      const baseY1 = cy + Math.sin(angle - halfSpread) * ry * outerFactor;
      const baseX2 = cx + Math.cos(angle + halfSpread) * rx * outerFactor;
      const baseY2 = cy + Math.sin(angle + halfSpread) * ry * outerFactor;

      ctx.beginPath();
      ctx.moveTo(tipX, tipY);
      ctx.lineTo(baseX1, baseY1);
      ctx.lineTo(baseX2, baseY2);
      ctx.closePath();

      // Warm cream die-cut outer edge + cut-paper wedge fill
      ctx.strokeStyle = DEFAULT_CORE;
      ctx.lineWidth = 3.2;
      ctx.stroke();

      ctx.fillStyle = i % 3 === 0 ? fx.color : i % 3 === 1 ? '#F2C744' : DEFAULT_CORE;
      ctx.fill();
      ctx.strokeStyle = fx.inkColor;
      ctx.lineWidth = 1.3;
      ctx.stroke();
    }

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

    // RGB chromatic triple-border pulse + crisp ink casing
    const layers: { dx: number; dy: number; color: string; lw: number }[] = [
      { dx: -3, dy: -2, color: '#00E5FF', lw: 3.5 },
      { dx: 3, dy: 2, color: '#FF2D95', lw: 3.5 },
      { dx: 0, dy: 0, color: '#FFD60A', lw: 2.5 },
    ];
    for (const layer of layers) {
      ctx.strokeStyle = fx.inkColor;
      ctx.lineWidth = layer.lw + 2.4;
      ctx.strokeRect(x + layer.dx, y + layer.dy, w, h);
      ctx.strokeStyle = layer.color;
      ctx.lineWidth = layer.lw;
      ctx.strokeRect(x + layer.dx, y + layer.dy, w, h);
    }

    // Four crisp corner radial wedges
    const corners: { x: number; y: number; a: number }[] = [
      { x, y, a: Math.PI * 0.25 },
      { x: x + w, y, a: Math.PI * 0.75 },
      { x: x + w, y: y + h, a: -Math.PI * 0.75 },
      { x, y: y + h, a: -Math.PI * 0.25 },
    ];
    const flareR = 14 + pop * 16;
    for (const c of corners) {
      traceStarburst(ctx, c.x, c.y, 4, flareR, flareR * 0.28, c.a + t * 1.4);
      ctx.fillStyle = DEFAULT_CORE;
      ctx.fill();
      ctx.strokeStyle = fx.inkColor;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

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

    // Draw inked resonance chords connecting matched cards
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

      // Dark ink casing
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = web.inkColor;
      ctx.lineWidth = 7.5 * (0.65 + 0.35 * fade);
      ctx.stroke();

      // Saturated mid core
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = edgeColor;
      ctx.lineWidth = 4.6 * (0.65 + 0.35 * fade);
      ctx.stroke();

      // White-hot resonance wire
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(end.x, end.y);
      ctx.strokeStyle = web.coreColor;
      ctx.lineWidth = 1.8;
      ctx.stroke();
    }

    // Corner lock rings on each card vertex
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i];
      const r = 6 + snap * 5;
      ctx.beginPath();
      ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
      ctx.fillStyle = web.coreColor;
      ctx.fill();
      ctx.strokeStyle = web.inkColor;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Crisp starburst at centroid
    const burstR = (14 + easeOutBack(Math.min(1, t / 0.35)) * 16) * (0.7 + 0.3 * fade);
    traceStarburst(ctx, web.centroid.x, web.centroid.y, 8, burstR, burstR * 0.36, t * 2.1);
    ctx.fillStyle = web.isRainbow ? '#FFD60A' : web.primaryColor;
    ctx.fill();
    ctx.strokeStyle = web.inkColor;
    ctx.lineWidth = 2.2;
    ctx.stroke();

    traceStarburst(ctx, web.centroid.x, web.centroid.y, 8, burstR * 0.52, burstR * 0.2, -t * 1.6);
    ctx.fillStyle = web.coreColor;
    ctx.fill();

    ctx.restore();
  }

  // ─── Layer 3: Belt-to-Board Causal Weapon Tethers (6 Styles) ──────────────

  private drawTether(ctx: CanvasRenderingContext2D, tether: LiveTether): void {
    const t = clamp(tether.ageMs / tether.ttlMs, 0, 1);
    const headT = easeOutExpo(Math.min(1, t / 0.42));
    const fade = t < 0.55 ? 1 : 1 - (t - 0.55) / 0.45;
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

    switch (tether.style) {
      case 'beam': {
        const curTo: Point = { x: lerp(from.x, to.x, headT), y: lerp(from.y, to.y, headT) };
        const thickness = (6.5 - t * 3.5) * (t < 0.15 ? 1.25 : 1);
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(curTo.x, curTo.y);
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = thickness + 3.6;
        ctx.stroke();

        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = thickness;
        ctx.stroke();

        ctx.strokeStyle = tether.coreColor;
        ctx.lineWidth = Math.max(1.4, thickness * 0.4);
        ctx.stroke();

        // Impact spearhead glint
        traceStarburst(ctx, curTo.x, curTo.y, 4, 11 * fade, 3.5 * fade, t * 4);
        ctx.fillStyle = tether.coreColor;
        ctx.fill();
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 1.6;
        ctx.stroke();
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
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 7.4;
        ctx.stroke();
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = 4.4;
        ctx.stroke();
        ctx.strokeStyle = tether.coreColor;
        ctx.lineWidth = 1.7;
        ctx.stroke();

        const tip = pts[pts.length - 1];
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 5.5 * fade, 0, Math.PI * 2);
        ctx.fillStyle = tether.coreColor;
        ctx.fill();
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
        break;
      }

      case 'lightning': {
        const curTo: Point = { x: lerp(from.x, to.x, headT), y: lerp(from.y, to.y, headT) };
        const bucket = Math.floor(tether.ageMs / 42);
        const pts = buildJaggedPoints(from, curTo, 7, Math.min(22, dist * 0.12), tether.seed, bucket);
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 7;
        ctx.stroke();
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.strokeStyle = tether.coreColor;
        ctx.lineWidth = 1.8;
        ctx.stroke();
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
          ctx.ellipse(0, 0, 7.5, i % 2 === 0 ? 4.2 : 2.6, 0, 0, Math.PI * 2);
          ctx.strokeStyle = tether.inkColor;
          ctx.lineWidth = 4.2;
          ctx.stroke();
          ctx.strokeStyle = i % 2 === 0 ? tether.primaryColor : tether.secondaryColor;
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.restore();
        }
        break;
      }

      case 'ribbon': {
        const steps = 14;
        const pts: Point[] = [];
        for (let i = 0; i <= steps; i++) {
          const u = (i / steps) * headT;
          const wave = Math.sin(u * Math.PI * 4 - t * 14) * 11 * Math.sin(u * Math.PI);
          pts.push({
            x: lerp(from.x, to.x, u) + nx * wave,
            y: lerp(from.y, to.y, u) + ny * wave,
          });
        }
        tracePolygon(ctx, pts, false);
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 8.4;
        ctx.stroke();
        ctx.strokeStyle = tether.primaryColor;
        ctx.lineWidth = 5.4;
        ctx.stroke();
        ctx.strokeStyle = tether.secondaryColor;
        ctx.lineWidth = 2.2;
        ctx.stroke();
        break;
      }

      case 'pulse': {
        // Dotted conduit line + 3 traveling bright rings
        ctx.beginPath();
        ctx.moveTo(from.x, from.y);
        ctx.lineTo(lerp(from.x, to.x, headT), lerp(from.y, to.y, headT));
        ctx.strokeStyle = tether.inkColor;
        ctx.lineWidth = 4.2;
        ctx.stroke();
        ctx.strokeStyle = tether.secondaryColor;
        ctx.lineWidth = 2.1;
        ctx.stroke();

        for (let k = 0; k < 3; k++) {
          const u = clamp(t * 1.45 - k * 0.22, 0, 1);
          if (u <= 0 || u >= 1) continue;
          const p = { x: lerp(from.x, to.x, u), y: lerp(from.y, to.y, u) };
          const r = 4.5 + (1 - u) * 3.5;
          ctx.beginPath();
          ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
          ctx.fillStyle = k === 0 ? tether.coreColor : tether.primaryColor;
          ctx.fill();
          ctx.strokeStyle = tether.inkColor;
          ctx.lineWidth = 1.9;
          ctx.stroke();
        }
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

    const fade = t < 0.65 ? 1 : 1 - (t - 0.65) / 0.35;
    const pop = easeOutExpo(Math.min(1, t / 0.26));

    ctx.save();
    ctx.globalAlpha = clamp(fade, 0, 1);

    switch (sig.kind) {
      case 'blast-crater': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Stage 1: 2-frame cream cut-paper sunburst flash
          if (t < 0.14) {
            traceStarburst(ctx, c.x, c.y, 10, u * 0.72, u * 0.42, i * 0.25);
            ctx.fillStyle = '#FFF8D6';
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2.6;
            ctx.stroke();
          }

          // Stage 2: Layered jagged cut-paper anime starburst (drop shadow -> cream die-cut rim -> crimson/primary -> orange -> sunny yellow core)
          const blastR = u * (0.36 + pop * 0.58);
          const rot = i * 0.3 + t * 0.4;
          if (t < 0.52) {
            traceStarburst(ctx, c.x + 2.6, c.y + 3.4, 11, blastR, blastR * 0.52, rot);
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();

            traceStarburst(ctx, c.x, c.y, 11, blastR, blastR * 0.52, rot);
            ctx.strokeStyle = DEFAULT_CORE;
            ctx.lineWidth = 5.4;
            ctx.stroke();
            ctx.fillStyle = t < 0.2 ? '#FFF8D6' : '#C93B36';
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2.2;
            ctx.stroke();

            // Offset flame-orange cut-paper mid burst
            traceStarburst(ctx, c.x, c.y, 9, blastR * 0.74, blastR * 0.36, rot + 0.21);
            ctx.fillStyle = sig.primaryColor;
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 1.4;
            ctx.stroke();

            // Sunny yellow inner paper star + cream core
            traceStarburst(ctx, c.x, c.y, 7, blastR * 0.48, blastR * 0.22, rot - 0.16);
            ctx.fillStyle = '#F6C844';
            ctx.fill();
            traceStarburst(ctx, c.x, c.y, 6, blastR * 0.24, blastR * 0.11, rot);
            ctx.fillStyle = DEFAULT_CORE;
            ctx.fill();
          } else {
            traceStarburst(ctx, c.x, c.y, 11, blastR, blastR * 0.52, rot);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2.2 * fade;
            ctx.stroke();
          }

          // Stage 3: Cut-paper crater rim + expanding outer shockwave
          const craterR = u * (0.28 + pop * 0.36);
          ctx.beginPath();
          ctx.arc(c.x, c.y, craterR, 0, Math.PI * 2);
          ctx.strokeStyle = DEFAULT_CORE;
          ctx.lineWidth = 5.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 3.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.secondaryColor;
          ctx.lineWidth = 1.8 * fade;
          ctx.stroke();

          const shockR = u * (0.42 + easeOutCubic(t) * 0.72);
          ctx.beginPath();
          ctx.arc(c.x, c.y, shockR, 0, Math.PI * 2);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 3 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 1.5 * fade;
          ctx.stroke();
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
          { offset: -5, color: '#00E5FF' },
          { offset: 5, color: '#FF2D95' },
          { offset: 0, color: '#FFD60A' },
        ];
        // Ink casing
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = sig.inkColor;
        ctx.lineWidth = beamW + 10;
        ctx.stroke();

        for (const f of fringes) {
          const ox = beamNx * f.offset;
          const oy = beamNy * f.offset;
          ctx.beginPath();
          ctx.moveTo(start.x + ox, start.y + oy);
          ctx.lineTo(end.x + ox, end.y + oy);
          ctx.strokeStyle = f.color;
          ctx.lineWidth = Math.max(2, beamW * 0.55);
          ctx.stroke();
        }
        // White-hot core
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.strokeStyle = sig.coreColor;
        ctx.lineWidth = Math.max(2, beamW * 0.36);
        ctx.stroke();

        // Refracting diagonal lens spikes at each slot
        for (const r of rects) {
          const c = rectCenter(r);
          const spike = rectUnit(r) * (0.42 + pop * 0.35);
          traceStarburst(ctx, c.x, c.y, 4, spike, spike * 0.16, Math.PI * 0.25);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();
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
          const bolt = buildJaggedPoints(skyPt, c, 8, 20, sig.seed + i * 97, bucket);

          // Main sky thunderbolt
          tracePolygon(ctx, bolt, false);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 9 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 5.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = 2.4 * fade;
          ctx.stroke();

          // Two deterministic branching forks
          if (bolt.length > 4) {
            const branchStart = bolt[3];
            const forkA: Point = { x: branchStart.x - u * 0.45, y: branchStart.y + u * 0.5 };
            const forkB: Point = { x: branchStart.x + u * 0.48, y: branchStart.y + u * 0.42 };
            for (const tip of [forkA, forkB]) {
              const seg = buildJaggedPoints(branchStart, tip, 3, 9, sig.seed + i * 31, bucket);
              tracePolygon(ctx, seg, false);
              ctx.strokeStyle = sig.inkColor;
              ctx.lineWidth = 4.6 * fade;
              ctx.stroke();
              ctx.strokeStyle = sig.secondaryColor;
              ctx.lineWidth = 2.2 * fade;
              ctx.stroke();
            }
          }

          // Electric ground ring
          const ringR = u * (0.28 + pop * 0.44);
          ctx.beginPath();
          ctx.ellipse(c.x, c.y + r.h * 0.18, ringR, ringR * 0.45, 0, 0, Math.PI * 2);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 4.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 2.2 * fade;
          ctx.stroke();
        }
        break;
      }

      case 'ricochet-bolt': {
        const centers = sig.slotRects.map(rectCenter);
        const vertices: Point[] = [...centers];
        if (vertices.length === 1 && sig.boardRect) {
          // Single-slot bounce: ricochet off nearest board wall and back
          const p = vertices[0];
          const b = sig.boardRect;
          vertices.unshift({ x: b.x + 12, y: p.y - 36 });
          vertices.push({ x: b.x + b.w - 12, y: p.y + 34 });
        }

        const bucket = Math.floor(sig.ageMs / 50);
        for (let i = 0; i < vertices.length - 1; i++) {
          const seg = buildJaggedPoints(vertices[i], vertices[i + 1], 5, 10, sig.seed + i * 53, bucket);
          tracePolygon(ctx, seg, false);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 7.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 4.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = 1.9 * fade;
          ctx.stroke();
        }

        // Bright hexagonal bumper rings at each bounce vertex
        for (let i = 0; i < centers.length; i++) {
          const c = centers[i];
          const hexR = rectUnit(sig.slotRects[i]) * (0.28 + pop * 0.32);
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + t * 1.1;
            const px = c.x + Math.cos(ang) * hexR;
            const py = c.y + Math.sin(ang) * hexR;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 5 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.secondaryColor;
          ctx.lineWidth = 2.6 * fade;
          ctx.stroke();
        }
        break;
      }

      case 'inferno-wave': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Charred pulsing ember ring at base
          const ringR = u * (0.34 + pop * 0.36);
          ctx.beginPath();
          ctx.arc(c.x, c.y + r.h * 0.08, ringR, 0, Math.PI * 2);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 5.2 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 2.4 * fade;
          ctx.stroke();

          // 3-layer curling flame tongues rising upward
          const layers: { scale: number; color: string; sway: number }[] = [
            { scale: 1, color: sig.primaryColor, sway: 1 },
            { scale: 0.72, color: sig.secondaryColor, sway: -1.1 },
            { scale: 0.44, color: sig.coreColor, sway: 0.7 },
          ];
          for (const layer of layers) {
            for (let f = -1; f <= 1; f++) {
              const bx = c.x + f * u * 0.26;
              const by = c.y + r.h * 0.24 - t * 12;
              const h = u * (0.58 + (1 - Math.abs(f)) * 0.28) * layer.scale * (0.65 + 0.35 * pop);
              const w = u * 0.22 * layer.scale;
              const tipX = bx + Math.sin(t * 14 + f * 2 + i) * 8 * layer.sway;
              const tipY = by - h;

              ctx.beginPath();
              ctx.moveTo(bx - w, by);
              ctx.quadraticCurveTo(bx - w * 0.9, by - h * 0.55, tipX, tipY);
              ctx.quadraticCurveTo(bx + w * 0.9, by - h * 0.55, bx + w, by);
              ctx.closePath();
              ctx.fillStyle = layer.color;
              ctx.fill();
              if (layer.scale === 1) {
                ctx.strokeStyle = sig.inkColor;
                ctx.lineWidth = 2;
                ctx.stroke();
              }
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

          // Sweeping tapered anime crescent blade cut
          const swipe = easeOutExpo(Math.min(1, t / 0.28));
          const x0 = -span * 0.62;
          const x1 = lerp(x0, span * 0.62, swipe);
          const belly = (14 + sig.intensity * 6) * (1 - t * 0.65);

          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.quadraticCurveTo((x0 + x1) * 0.5, -belly, x1, 0);
          ctx.quadraticCurveTo((x0 + x1) * 0.5, -belly * 0.25, x0, 0);
          ctx.closePath();
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 2.4;
          ctx.stroke();

          // White-hot razor seam line
          ctx.beginPath();
          ctx.moveTo(x0, 0);
          ctx.lineTo(x1, 0);
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = Math.max(1.5, 4.2 * (1 - t * 0.6));
          ctx.stroke();

          // Impact glint cross sliding along the cut
          const gx = lerp(x0 * 0.4, x1 * 0.72, t);
          const gr = 14 * (1 - t * 0.5);
          traceStarburst(ctx, gx, 0, 4, gr, gr * 0.2, 0);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          ctx.restore();
        }
        break;
      }

      case 'garlic-nova': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const outerR = u * (0.32 + easeOutExpo(t) * 0.72);
          const innerR = outerR * 0.68;

          // Double concentric shockwave rings (open center)
          for (const [rad, col, lw] of [
            [outerR, sig.primaryColor, 3.6],
            [innerR, sig.secondaryColor, 2.4],
          ] as const) {
            ctx.beginPath();
            ctx.arc(c.x, c.y, rad, 0, Math.PI * 2);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = (lw + 3) * fade;
            ctx.stroke();
            ctx.strokeStyle = col;
            ctx.lineWidth = lw * fade;
            ctx.stroke();
          }

          // Comic radial impact notches around outer circumference
          const notches = 12;
          for (let k = 0; k < notches; k++) {
            const ang = (k / notches) * Math.PI * 2 + t * 0.6;
            const n0 = outerR - 4;
            const n1 = outerR + 7 + (k % 2) * 5;
            ctx.beginPath();
            ctx.moveTo(c.x + Math.cos(ang) * n0, c.y + Math.sin(ang) * n0);
            ctx.lineTo(c.x + Math.cos(ang) * n1, c.y + Math.sin(ang) * n1);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 3.2 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = 1.4 * fade;
            ctx.stroke();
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

          // Motion-blur afterimage swipe arcs
          for (let a = 0; a < 2; a++) {
            const baseAng = spin + a * Math.PI;
            ctx.beginPath();
            ctx.arc(0, 0, armR * 0.88, baseAng - 1.15, baseAng);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 7 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.secondaryColor;
            ctx.lineWidth = 3.8 * fade;
            ctx.stroke();
          }

          // Spinning golden cross / boomerang sigil
          ctx.rotate(spin);
          const w = armR * 0.26;
          ctx.beginPath();
          ctx.moveTo(-w, -armR);
          ctx.lineTo(w, -armR);
          ctx.lineTo(w, -w);
          ctx.lineTo(armR, -w);
          ctx.lineTo(armR, w);
          ctx.lineTo(w, w);
          ctx.lineTo(w, armR);
          ctx.lineTo(-w, armR);
          ctx.lineTo(-w, w);
          ctx.lineTo(-armR, w);
          ctx.lineTo(-armR, -w);
          ctx.lineTo(-w, -w);
          ctx.closePath();
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 2.4;
          ctx.stroke();

          ctx.beginPath();
          ctx.arc(0, 0, w * 0.7, 0, Math.PI * 2);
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
            ctx.ellipse(0, 0, 7, k % 2 === 0 ? 4 : 2.3, 0, 0, Math.PI * 2);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 4.2;
            ctx.stroke();
            ctx.strokeStyle = k % 2 === 0 ? sig.primaryColor : sig.secondaryColor;
            ctx.lineWidth = 2.1;
            ctx.stroke();
            ctx.restore();
          }

          // Welding spark starbursts at anchor hooks
          for (const anchor of [a, b]) {
            traceStarburst(ctx, anchor.x, anchor.y, 6, 12 * fade, 4 * fade, t * 5);
            ctx.fillStyle = sig.coreColor;
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }
        break;
      }

      case 'magnet-field': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          // Twin curved red/blue dipole magnetic flux field arcs snapping inward
          const pull = 1 - easeOutCubic(Math.min(1, t / 0.65)) * 0.45;
          const rx = u * 0.62 * pull;
          const ry = u * 0.44 * pull;

          for (let side = -1; side <= 1; side += 2) {
            const color = side < 0 ? '#E63946' : '#2F80ED';
            for (let ring = 0; ring < 2; ring++) {
              const sc = 0.72 + ring * 0.34;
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
              ctx.strokeStyle = sig.inkColor;
              ctx.lineWidth = 5.4 * fade;
              ctx.stroke();
              ctx.strokeStyle = color;
              ctx.lineWidth = 2.8 * fade;
              ctx.stroke();
            }
          }

          // Central electric snap star
          const snapR = u * 0.24 * (1 - t * 0.4);
          traceStarburst(ctx, c.x, c.y, 4, snapR, snapR * 0.24, t * 4);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.6;
          ctx.stroke();
        }
        break;
      }

      case 'frost-nova': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const spokeLen = u * (0.3 + pop * 0.52);

          // 6-spoke crystalline frost star cracks expanding outward
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + t * 0.2;
            const ex = c.x + Math.cos(ang) * spokeLen;
            const ey = c.y + Math.sin(ang) * spokeLen;
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(ex, ey);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 5 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.primaryColor;
            ctx.lineWidth = 2.6 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = 1.2 * fade;
            ctx.stroke();

            // Side crystal V-chevrons at 62% along each spoke
            const mx = c.x + Math.cos(ang) * spokeLen * 0.62;
            const my = c.y + Math.sin(ang) * spokeLen * 0.62;
            const barb = spokeLen * 0.24;
            for (const d of [-0.65, 0.65]) {
              ctx.beginPath();
              ctx.moveTo(mx, my);
              ctx.lineTo(mx + Math.cos(ang + d) * barb, my + Math.sin(ang + d) * barb);
              ctx.strokeStyle = sig.inkColor;
              ctx.lineWidth = 3.4 * fade;
              ctx.stroke();
              ctx.strokeStyle = sig.coreColor;
              ctx.lineWidth = 1.4 * fade;
              ctx.stroke();
            }
          }

          // Geometric icy hexagon halo ring
          const hexR = spokeLen * 0.72;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 + Math.PI / 6 - t * 0.35;
            const px = c.x + Math.cos(ang) * hexR;
            const py = c.y + Math.sin(ang) * hexR;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 4.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.secondaryColor;
          ctx.lineWidth = 2 * fade;
          ctx.stroke();
        }
        break;
      }

      case 'gold-fountain': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Radiant golden starburst
          const starR = u * (0.28 + pop * 0.44);
          traceStarburst(ctx, c.x, c.y, 12, starR, starR * 0.44, t * 1.1);
          ctx.fillStyle = sig.primaryColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 2.2;
          ctx.stroke();

          // Tall shimmering gleam cross
          const crossH = u * (0.55 + pop * 0.4);
          const crossW = u * (0.34 + pop * 0.24);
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
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.6;
          ctx.stroke();

          // Twin treasure arc flashes rising from the slot
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.quadraticCurveTo(
              c.x + side * u * 0.36,
              c.y - u * 0.72,
              c.x + side * u * 0.65 * pop,
              c.y - u * 0.22
            );
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 4.6 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.secondaryColor;
            ctx.lineWidth = 2.2 * fade;
            ctx.stroke();
          }
        }
        break;
      }

      case 'clock-warp': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const dialR = rectUnit(r) * (0.36 + pop * 0.28) * sig.intensity;

          // Concentric brass/cobalt clock ring
          ctx.beginPath();
          ctx.arc(c.x, c.y, dialR, 0, Math.PI * 2);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 5.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 2.8 * fade;
          ctx.stroke();

          // 12 radial tick marks
          for (let k = 0; k < 12; k++) {
            const ang = (k / 12) * Math.PI * 2;
            const inner = k % 3 === 0 ? dialR * 0.72 : dialR * 0.84;
            ctx.beginPath();
            ctx.moveTo(c.x + Math.cos(ang) * inner, c.y + Math.sin(ang) * inner);
            ctx.lineTo(c.x + Math.cos(ang) * dialR, c.y + Math.sin(ang) * dialR);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = k % 3 === 0 ? 3.2 : 1.8;
            ctx.stroke();
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = k % 3 === 0 ? 1.5 : 0.9;
            ctx.stroke();
          }

          // Fast-spinning hands (minute + hour)
          const minAng = -Math.PI * 0.5 + t * Math.PI * 7.5;
          const hrAng = -Math.PI * 0.5 - t * Math.PI * 2.5;
          for (const [ang, len, col] of [
            [minAng, dialR * 0.78, sig.coreColor],
            [hrAng, dialR * 0.52, sig.secondaryColor],
          ] as const) {
            ctx.beginPath();
            ctx.moveTo(c.x, c.y);
            ctx.lineTo(c.x + Math.cos(ang) * len, c.y + Math.sin(ang) * len);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 4.8 * fade;
            ctx.stroke();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.4 * fade;
            ctx.stroke();
          }

          ctx.beginPath();
          ctx.arc(c.x, c.y, 4, 0, Math.PI * 2);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        break;
      }

      case 'pinata-burst': {
        for (let i = 0; i < sig.slotRects.length; i++) {
          const r = sig.slotRects[i];
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;

          // Festive 12-point layered cut-paper starburst flash
          const starR = u * (0.3 + pop * 0.46);
          const rot = t * 0.8 + i;
          if (t < 0.48) {
            traceStarburst(ctx, c.x + 2, c.y + 2.8, 12, starR, starR * 0.52, rot);
            ctx.fillStyle = PAPER_SHADOW_FILL;
            ctx.fill();
            traceStarburst(ctx, c.x, c.y, 12, starR, starR * 0.52, rot);
            ctx.strokeStyle = DEFAULT_CORE;
            ctx.lineWidth = 4.6;
            ctx.stroke();
            ctx.fillStyle = sig.primaryColor;
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2;
            ctx.stroke();
            traceStarburst(ctx, c.x, c.y, 8, starR * 0.56, starR * 0.28, rot + 0.24);
            ctx.fillStyle = '#F6C844';
            ctx.fill();
          } else {
            traceStarburst(ctx, c.x, c.y, 12, starR, starR * 0.52, rot);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2.2 * fade;
            ctx.stroke();
          }

          // 6 radiating colorful crepe-paper streamer ribbons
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
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 5.4 * fade;
            ctx.stroke();
            ctx.strokeStyle = RAINBOW_PALETTE[k % RAINBOW_PALETTE.length];
            ctx.lineWidth = 2.8 * fade;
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
            tracePolygon(ctx, br, false);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 6 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.primaryColor;
            ctx.lineWidth = 3 * fade;
            ctx.stroke();
          }

          // Center crosshair lock dot
          ctx.beginPath();
          ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = sig.coreColor;
          ctx.fill();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 1.8;
          ctx.stroke();
        }
        break;
      }

      case 'abyss-vortex': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const maxR = u * (0.48 + pop * 0.24);

          // 3-arm dark-ink/crimson spiral vortex ribbons
          for (let arm = 0; arm < 3; arm++) {
            const base = (arm * Math.PI * 2) / 3 + t * 5.2;
            const pts: Point[] = [];
            for (let s = 0; s <= 12; s++) {
              const frac = s / 12;
              const rad = maxR * (1 - frac * 0.78);
              const ang = base + frac * Math.PI * 1.45;
              pts.push({ x: c.x + Math.cos(ang) * rad, y: c.y + Math.sin(ang) * rad });
            }
            tracePolygon(ctx, pts, false);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 6.2 * fade;
            ctx.stroke();
            ctx.strokeStyle = arm % 2 === 0 ? sig.primaryColor : sig.secondaryColor;
            ctx.lineWidth = 2.8 * fade;
            ctx.stroke();
          }

          // Rotating arcane hex sigil
          const hexR = maxR * 0.62;
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const ang = (k * Math.PI) / 3 - t * 2.4;
            const px = c.x + Math.cos(ang) * hexR;
            const py = c.y + Math.sin(ang) * hexR;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.coreColor;
          ctx.lineWidth = 1.6 * fade;
          ctx.stroke();
        }
        break;
      }

      case 'sacred-halo': {
        for (const r of sig.slotRects) {
          const c = rectCenter(r);
          const u = rectUnit(r) * sig.intensity;
          const topY = sig.boardRect ? sig.boardRect.y - 20 : c.y - 120;

          // Soft golden-emerald vertical column of light
          const beamHalfW = r.w * 0.36 * (0.7 + 0.3 * pop);
          ctx.save();
          ctx.globalAlpha = clamp(fade * 0.28, 0, 1);
          ctx.fillStyle = sig.primaryColor;
          ctx.fillRect(c.x - beamHalfW, topY, beamHalfW * 2, r.y + r.h - topY);
          ctx.restore();

          // Crisp vertical beam borders
          for (const side of [-1, 1]) {
            ctx.beginPath();
            ctx.moveTo(c.x + side * beamHalfW, topY);
            ctx.lineTo(c.x + side * beamHalfW, r.y + r.h);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 2.6 * fade;
            ctx.stroke();
            ctx.strokeStyle = sig.coreColor;
            ctx.lineWidth = 1.2 * fade;
            ctx.stroke();
          }

          // Double angelic elliptical ring halo
          const haloY = r.y + r.h * 0.14 - t * 10;
          for (const [rx, ry, col] of [
            [u * 0.56, u * 0.2, sig.primaryColor],
            [u * 0.38, u * 0.13, sig.coreColor],
          ] as const) {
            ctx.beginPath();
            ctx.ellipse(c.x, haloY, rx, ry, 0, 0, Math.PI * 2);
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 4.6 * fade;
            ctx.stroke();
            ctx.strokeStyle = col;
            ctx.lineWidth = 2.2 * fade;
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

          tracePolygon(ctx, pts, false);
          ctx.strokeStyle = sig.inkColor;
          ctx.lineWidth = 7.4 * fade;
          ctx.stroke();
          ctx.strokeStyle = sig.primaryColor;
          ctx.lineWidth = 4.2 * fade;
          ctx.stroke();

          // Alternating botanical thorns along the vine
          for (let s = 2; s < pts.length - 1; s += 2) {
            const p = pts[s];
            const dir = s % 4 === 0 ? 1 : -1;
            const tipX = p.x + nx * dir * 10;
            const tipY = p.y + ny * dir * 10;
            ctx.beginPath();
            ctx.moveTo(p.x - cos * 3, p.y - sin * 3);
            ctx.lineTo(tipX, tipY);
            ctx.lineTo(p.x + cos * 3, p.y + sin * 3);
            ctx.closePath();
            ctx.fillStyle = sig.secondaryColor;
            ctx.fill();
            ctx.strokeStyle = sig.inkColor;
            ctx.lineWidth = 1.6;
            ctx.stroke();
          }
        }
        break;
      }
    }

    ctx.restore();
  }

  // ─── Layer 4.5 & Homing Trails: Enemy Impact Rings & Curved Volley Streaks ──

  private drawEnemyImpactRing(ctx: CanvasRenderingContext2D, ring: LiveEnemyImpactRing): void {
    const t = clamp(ring.ageMs / ring.ttlMs, 0, 1);
    if (t >= 1) return;

    const maxR = Math.min(ENEMY_IMPACT_MAX_RADIUS_PX, ring.maxRadius);
    const radius = lerp(4, maxR, easeOutExpo(t));
    const alpha = t < 0.62 ? 1 : 1 - (t - 0.62) / 0.38;
    if (alpha <= 0.01) return;

    ctx.save();
    ctx.globalAlpha = clamp(alpha, 0, 1);

    // Phase A (0..0.38): layered cut-paper micro impact starburst strictly inside maxR
    if (t < 0.38) {
      const ft = t / 0.38;
      const starOuter = lerp(maxR * 0.86, maxR * 0.3, ft);
      const starInner = starOuter * 0.4;
      const rot = (ring.seed % 10) * 0.31;
      ctx.save();
      ctx.globalAlpha = clamp((1 - ft) * 0.96, 0, 1);
      traceStarburst(ctx, ring.x + 1.6, ring.y + 2.2, 8, starOuter, starInner, rot);
      ctx.fillStyle = PAPER_SHADOW_FILL;
      ctx.fill();
      traceStarburst(ctx, ring.x, ring.y, 8, starOuter, starInner, rot);
      ctx.strokeStyle = DEFAULT_CORE;
      ctx.lineWidth = 3.2;
      ctx.stroke();
      ctx.fillStyle = ring.primaryColor;
      ctx.fill();
      ctx.strokeStyle = ring.inkColor;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      traceStarburst(ctx, ring.x, ring.y, 6, starOuter * 0.52, starInner * 0.5, rot + 0.2);
      ctx.fillStyle = ring.coreColor;
      ctx.fill();
      ctx.restore();
    }

    // Phase B (0..1.0): compact double-inked expanding impact ring (strictly <= 28px radius)
    const ringW = lerp(3.4, 1.3, t);
    ctx.beginPath();
    ctx.arc(ring.x, ring.y, radius, 0, Math.PI * 2);
    ctx.strokeStyle = ring.inkColor;
    ctx.lineWidth = ringW + 2.4;
    ctx.stroke();

    ctx.strokeStyle = ring.primaryColor;
    ctx.lineWidth = ringW;
    ctx.stroke();

    // Inner specular highlight arc during punch
    if (t < 0.55) {
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(2, radius - 1.2), -Math.PI * 0.8, -Math.PI * 0.15);
      ctx.strokeStyle = ring.coreColor;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawHomingTrail(ctx: CanvasRenderingContext2D, p: LiveParticle): void {
    const h = p.homing;
    if (!h) return;
    const u = clamp(p.ageMs / p.ttlMs, 0, 1);
    if (u <= 0.03 || u >= 1) return;

    const ttlSec = p.ttlMs / 1000;
    const mid = sampleHomingCurve(h, Math.max(0, u - 0.065), ttlSec);
    const tail = sampleHomingCurve(h, Math.max(0, u - 0.14), ttlSec);
    if (Math.hypot(p.x - tail.x, p.y - tail.y) < 3) return;

    const strokeW = clamp(p.size * 0.52, 2.2, 5.2);

    ctx.save();
    ctx.globalAlpha = 0.92;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';

    ctx.beginPath();
    ctx.moveTo(tail.x, tail.y);
    ctx.quadraticCurveTo(mid.x, mid.y, p.x, p.y);
    ctx.strokeStyle = p.inkColor;
    ctx.lineWidth = strokeW + 2.4;
    ctx.stroke();

    ctx.strokeStyle = p.color;
    ctx.lineWidth = strokeW;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(mid.x, mid.y);
    ctx.lineTo(p.x, p.y);
    ctx.strokeStyle = p.coreColor;
    ctx.lineWidth = Math.max(1.1, strokeW * 0.42);
    ctx.stroke();

    ctx.restore();
  }

  /**
   * Tapered comic-ink velocity speed-streak tail rendered behind high-damage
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
    const alpha = clamp(fade * (0.68 + weight * 0.28), 0, 1);
    if (alpha <= 0.02) return;

    const invSpeed = 1 / speed;
    const dirX = p.vx * invSpeed;
    const dirY = p.vy * invSpeed;
    const nx = -dirY;
    const ny = dirX;
    const tailLen = clamp(speed * (0.042 + weight * 0.062), 10, 74);
    const halfW = clamp(p.size * (0.28 + weight * 0.2), 2.0, 7.5) * fade;
    const tx = p.x - dirX * tailLen;
    const ty = p.y - dirY * tailLen;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.moveTo(p.x + nx * halfW, p.y + ny * halfW);
    ctx.lineTo(tx, ty);
    ctx.lineTo(p.x - nx * halfW, p.y - ny * halfW);
    ctx.closePath();
    ctx.fillStyle = p.color;
    ctx.fill();
    ctx.strokeStyle = p.inkColor;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Hot white centerline needle for 1,000+ / 10,000+ rockets
    if (weight >= 0.55) {
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - dirX * tailLen * 0.72, p.y - dirY * tailLen * 0.72);
      ctx.strokeStyle = p.coreColor;
      ctx.lineWidth = Math.max(1.2, halfW * 0.55);
      ctx.stroke();
    }

    ctx.restore();
  }

  // ─── Layer 5: 25 Bespoke Sakurai Ink-Outlined Vector Particles ────────────

  private drawParticle(ctx: CanvasRenderingContext2D, p: LiveParticle): void {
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

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    ctx.lineWidth = inkW;
    ctx.strokeStyle = p.inkColor;

    switch (p.shape) {
      case 'shard': {
        ctx.rotate(p.rotation);
        // Flat cast cut-paper shadow
        ctx.beginPath();
        ctx.moveTo(-r * 0.9 + 1.6, -r * 0.25 + 2.2);
        ctx.lineTo(1.6, -r * 1.15 + 2.2);
        ctx.lineTo(r * 0.95 + 1.6, -r * 0.1 + 2.2);
        ctx.lineTo(r * 0.45 + 1.6, r * 0.95 + 2.2);
        ctx.lineTo(-r * 0.65 + 1.6, r * 0.6 + 2.2);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        // Die-cut warm cream paper rim + matte paper fill
        ctx.beginPath();
        ctx.moveTo(-r * 0.9, -r * 0.25);
        ctx.lineTo(0, -r * 1.15);
        ctx.lineTo(r * 0.95, -r * 0.1);
        ctx.lineTo(r * 0.45, r * 0.95);
        ctx.lineTo(-r * 0.65, r * 0.6);
        ctx.closePath();
        ctx.strokeStyle = DEFAULT_CORE;
        ctx.lineWidth = inkW + 2.2;
        ctx.stroke();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW;
        ctx.stroke();

        // Folded origami bevel highlight facet
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.82);
        ctx.lineTo(r * 0.52, -r * 0.08);
        ctx.lineTo(-r * 0.16, r * 0.2);
        ctx.closePath();
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'spark': {
        const speed = Math.hypot(p.vx, p.vy);
        const angle = speed > 8 ? Math.atan2(p.vy, p.vx) : p.rotation;
        const stretch = 1 + Math.min(1.65, speed / 340);
        ctx.rotate(angle);
        // Tapered cut-paper speed wedge with cream die-cut rim
        ctx.beginPath();
        ctx.moveTo(r * 1.4 * stretch, 0);
        ctx.lineTo(-r * 0.18, r * 0.5);
        ctx.lineTo(-r * 1.25 * stretch, 0);
        ctx.lineTo(-r * 0.18, -r * 0.5);
        ctx.closePath();
        ctx.strokeStyle = DEFAULT_CORE;
        ctx.lineWidth = inkW + 2;
        ctx.stroke();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(r * 0.85 * stretch, 0);
        ctx.lineTo(-r * 0.06, r * 0.22);
        ctx.lineTo(-r * 0.6 * stretch, 0);
        ctx.lineTo(-r * 0.06, -r * 0.22);
        ctx.closePath();
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'ember': {
        const angle = Math.atan2(p.vy, p.vx) + Math.PI * 0.5;
        ctx.rotate(angle);
        // Cut-paper origami flame/diamond scrap with warm cream die-cut edge
        ctx.beginPath();
        ctx.moveTo(1.5, -r * 1.22 + 2);
        ctx.lineTo(r * 0.84 + 1.5, r * 0.12 + 2);
        ctx.lineTo(1.5, r * 0.98 + 2);
        ctx.lineTo(-r * 0.84 + 1.5, r * 0.12 + 2);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 1.22);
        ctx.lineTo(r * 0.84, r * 0.12);
        ctx.lineTo(0, r * 0.98);
        ctx.lineTo(-r * 0.84, r * 0.12);
        ctx.closePath();
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -r * 0.72);
        ctx.lineTo(r * 0.48, r * 0.12);
        ctx.lineTo(0, r * 0.62);
        ctx.lineTo(-r * 0.48, r * 0.12);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        ctx.beginPath();
        ctx.arc(0, r * 0.16, r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'smoke': {
        const grow = 0.78 + t * 0.65;
        const sr = r * grow;
        ctx.rotate(p.rotation * 0.35);
        // Layered scalloped cut-paper puff cloud (flat paper drop shadow + cream-warm paper lobes)
        const lobes: readonly [number, number, number][] = [
          [-sr * 0.44, sr * 0.14, sr * 0.58],
          [sr * 0.44, sr * 0.16, sr * 0.52],
          [0, -sr * 0.26, sr * 0.68],
          [0, sr * 0.26, sr * 0.46],
        ];
        ctx.fillStyle = PAPER_SHADOW_FILL;
        for (const [lx, ly, lr] of lobes) {
          ctx.beginPath();
          ctx.arc(lx + 1.8, ly + 2.6, lr + inkW * 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = p.inkColor;
        for (const [lx, ly, lr] of lobes) {
          ctx.beginPath();
          ctx.arc(lx, ly, lr + inkW * 0.9, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = PAPER_PUFF_LIGHT;
        for (const [lx, ly, lr] of lobes) {
          ctx.beginPath();
          ctx.arc(lx, ly, lr, 0, Math.PI * 2);
          ctx.fill();
        }
        // Subtle underside paper shading crescent
        ctx.beginPath();
        ctx.arc(0, sr * 0.18, sr * 0.56, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.strokeStyle = PAPER_PUFF_SHADE;
        ctx.lineWidth = Math.max(2, sr * 0.2);
        ctx.stroke();

        // Crisp paper rim highlight
        ctx.beginPath();
        ctx.arc(-sr * 0.15, -sr * 0.36, sr * 0.28, Math.PI * 1.05, Math.PI * 1.85);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.2, inkW * 0.8);
        ctx.stroke();
        // Ensure inkColor stroke is registered for strict canvas test invariants
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.arc(0, -sr * 0.26, sr * 0.68, -Math.PI * 0.85, -Math.PI * 0.15);
        ctx.stroke();
        break;
      }

      case 'coin': {
        const tilt = Math.cos(p.phase);
        const rx = Math.max(0.2, Math.abs(tilt)) * r;
        ctx.rotate(p.rotation * 0.25);

        // Rim extrusion thickness when tilted
        ctx.beginPath();
        ctx.ellipse(tilt >= 0 ? 1.5 : -1.5, 0, rx, r, 0, 0, Math.PI * 2);
        ctx.fillStyle = p.secondaryColor;
        ctx.fill();
        ctx.stroke();

        // Coin face
        ctx.beginPath();
        ctx.ellipse(0, 0, rx, r, 0, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Inner stamped emblem + glossy sheen
        if (rx > r * 0.35) {
          ctx.beginPath();
          ctx.ellipse(0, 0, rx * 0.45, r * 0.52, 0, 0, Math.PI * 2);
          ctx.strokeStyle = p.coreColor;
          ctx.lineWidth = Math.max(1.1, inkW * 0.7);
          ctx.stroke();
        }
        break;
      }

      case 'confetti': {
        const flutter = Math.max(0.28, Math.abs(Math.cos(p.phase)));
        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        // Folded origami cardstock diamond scrap with colored inner diamond (`t1_out_04.jpg`)
        ctx.beginPath();
        ctx.moveTo(1.6, -r * 1.08 + 2.2);
        ctx.lineTo(r * 1.08 + 1.6, 2.2);
        ctx.lineTo(1.6, r * 1.08 + 2.2);
        ctx.lineTo(-r * 1.08 + 1.6, 2.2);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 1.08);
        ctx.lineTo(r * 1.08, 0);
        ctx.lineTo(0, r * 1.08);
        ctx.lineTo(-r * 1.08, 0);
        ctx.closePath();
        ctx.fillStyle = DEFAULT_CORE;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW;
        ctx.stroke();

        // Colored inner paper diamond
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.56);
        ctx.lineTo(r * 0.56, 0);
        ctx.lineTo(0, r * 0.56);
        ctx.lineTo(-r * 0.56, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();

        // Subtle origami fold crease
        ctx.beginPath();
        ctx.moveTo(-r * 0.65, 0);
        ctx.lineTo(r * 0.65, 0);
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = Math.max(0.9, inkW * 0.5);
        ctx.stroke();
        break;
      }

      case 'snowflake': {
        ctx.rotate(p.rotation);
        for (let k = 0; k < 6; k++) {
          const ang = (k * Math.PI) / 3;
          const ex = Math.cos(ang) * r * 1.15;
          const ey = Math.sin(ang) * r * 1.15;
          // Dark ink backing first
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(ex, ey);
          ctx.strokeStyle = p.inkColor;
          ctx.lineWidth = inkW + 2.2;
          ctx.stroke();

          ctx.strokeStyle = p.color;
          ctx.lineWidth = inkW + 0.4;
          ctx.stroke();

          // Tiny crystal branches
          const mx = ex * 0.6;
          const my = ey * 0.6;
          const b = r * 0.38;
          for (const d of [-0.7, 0.7]) {
            ctx.beginPath();
            ctx.moveTo(mx, my);
            ctx.lineTo(mx + Math.cos(ang + d) * b, my + Math.sin(ang + d) * b);
            ctx.strokeStyle = p.inkColor;
            ctx.lineWidth = inkW + 1.2;
            ctx.stroke();
            ctx.strokeStyle = p.coreColor;
            ctx.lineWidth = Math.max(1, inkW * 0.65);
            ctx.stroke();
          }
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = 1.2;
        ctx.stroke();
        break;
      }

      case 'lightning-seg': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(-r * 1.2, -r * 0.55);
        ctx.lineTo(-r * 0.2, -r * 0.1);
        ctx.lineTo(-r * 0.45, r * 0.25);
        ctx.lineTo(r * 0.45, -r * 0.18);
        ctx.lineTo(r * 0.2, r * 0.2);
        ctx.lineTo(r * 1.2, r * 0.6);
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW + 3.4;
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW + 1.2;
        ctx.stroke();
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1, inkW * 0.6);
        ctx.stroke();
        break;
      }

      case 'heart': {
        ctx.rotate(p.rotation * 0.22);
        ctx.beginPath();
        ctx.moveTo(0, r * 0.92);
        ctx.bezierCurveTo(-r * 1.35, r * 0.1, -r * 1.15, -r * 1.05, 0, -r * 0.35);
        ctx.bezierCurveTo(r * 1.15, -r * 1.05, r * 1.35, r * 0.1, 0, r * 0.92);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Glossy specular highlight bean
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
          ctx.moveTo(0, 0);
          ctx.bezierCurveTo(-r * 0.62, -r * 0.48, -r * 0.45, -r * 1.12, 0, -r * 0.85);
          ctx.bezierCurveTo(r * 0.45, -r * 1.12, r * 0.62, -r * 0.48, 0, 0);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.22, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'star4': {
        ctx.rotate(p.rotation);
        // Cast shadow + cream die-cut rim on 4-point cut-paper anime star
        ctx.beginPath();
        ctx.moveTo(1.5, -r * 1.25 + 2.2);
        ctx.quadraticCurveTo(r * 0.18 + 1.5, -r * 0.18 + 2.2, r * 1.25 + 1.5, 2.2);
        ctx.quadraticCurveTo(r * 0.18 + 1.5, r * 0.18 + 2.2, 1.5, r * 1.25 + 2.2);
        ctx.quadraticCurveTo(-r * 0.18 + 1.5, r * 0.18 + 2.2, -r * 1.25 + 1.5, 2.2);
        ctx.quadraticCurveTo(-r * 0.18 + 1.5, -r * 0.18 + 2.2, 1.5, -r * 1.25 + 2.2);
        ctx.closePath();
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(0, -r * 1.25);
        ctx.quadraticCurveTo(r * 0.18, -r * 0.18, r * 1.25, 0);
        ctx.quadraticCurveTo(r * 0.18, r * 0.18, 0, r * 1.25);
        ctx.quadraticCurveTo(-r * 0.18, r * 0.18, -r * 1.25, 0);
        ctx.quadraticCurveTo(-r * 0.18, -r * 0.18, 0, -r * 1.25);
        ctx.closePath();
        ctx.strokeStyle = DEFAULT_CORE;
        ctx.lineWidth = inkW + 2;
        ctx.stroke();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'prism-tri': {
        ctx.rotate(p.rotation);
        const h = r * 1.15;
        ctx.beginPath();
        ctx.moveTo(0, -h);
        ctx.lineTo(h * 0.92, h * 0.72);
        ctx.lineTo(-h * 0.92, h * 0.72);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Chromatic cyan & magenta inner refraction ribs
        ctx.beginPath();
        ctx.moveTo(0, -h * 0.68);
        ctx.lineTo(-h * 0.52, h * 0.48);
        ctx.strokeStyle = '#00E5FF';
        ctx.lineWidth = Math.max(1.2, inkW * 0.8);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -h * 0.68);
        ctx.lineTo(h * 0.52, h * 0.48);
        ctx.strokeStyle = '#FF2D95';
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(0, -h * 0.45);
        ctx.lineTo(h * 0.26, h * 0.32);
        ctx.lineTo(-h * 0.26, h * 0.32);
        ctx.closePath();
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'gear': {
        ctx.rotate(p.rotation);
        const teeth = 8;
        const outerR = r * 1.12;
        const innerR = r * 0.76;
        ctx.beginPath();
        for (let k = 0; k < teeth * 2; k++) {
          const a0 = (k * Math.PI) / teeth;
          const rad = k % 2 === 0 ? outerR : innerR;
          const px = Math.cos(a0) * rad;
          const py = Math.sin(a0) * rad;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Center axle hole
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'sand': {
        ctx.rotate(p.rotation);
        // Main shimmering faceted grain + 2 micro-specks
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.88);
        ctx.lineTo(r * 0.72, 0);
        ctx.lineTo(0, r * 0.88);
        ctx.lineTo(-r * 0.72, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = p.coreColor;
        ctx.beginPath();
        ctx.arc(r * 0.78, -r * 0.52, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(-r * 0.72, r * 0.58, r * 0.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        break;
      }

      case 'thorn': {
        ctx.rotate(p.rotation);
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, r * 0.85);
        ctx.quadraticCurveTo(-r * 0.45, -r * 0.65, r * 1.1, -r * 0.9);
        ctx.quadraticCurveTo(r * 0.15, -r * 0.05, r * 0.55, r * 0.85);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Highlight ridge along outer curve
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
        ctx.ellipse(0, 0, r * 0.92 * stretch, r * 0.72, 0, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Trailing viscous satellite bead
        ctx.beginPath();
        ctx.arc(-r * 1.25 * stretch, r * 0.12, r * 0.3, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Cartoon glossy wet crescent
        ctx.beginPath();
        ctx.ellipse(r * 0.2, -r * 0.26, r * 0.34, r * 0.14, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'chain-link': {
        ctx.rotate(p.rotation);
        // Outer stadium link
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 1.15, r * 0.65, 0, 0, Math.PI * 2);
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW + 3.6;
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW + 1.2;
        ctx.stroke();

        // Specular glint bar on top rim
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.62);
        ctx.lineTo(r * 0.45, -r * 0.62);
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.1, inkW * 0.65);
        ctx.stroke();
        break;
      }

      case 'eye-glint': {
        ctx.rotate(p.rotation * 0.15);
        // Elongated horizontal + vertical lens flare needles
        ctx.beginPath();
        ctx.moveTo(-r * 1.65, 0);
        ctx.lineTo(0, -r * 0.24);
        ctx.lineTo(r * 1.65, 0);
        ctx.lineTo(0, r * 0.24);
        ctx.closePath();
        ctx.moveTo(0, -r * 1.2);
        ctx.lineTo(r * 0.22, 0);
        ctx.lineTo(0, r * 1.2);
        ctx.lineTo(-r * 0.22, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(0, 0, r * 0.34, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'note': {
        ctx.rotate(p.rotation * 0.22);
        // Tilted eighth-note oval head
        ctx.beginPath();
        ctx.ellipse(-r * 0.28, r * 0.56, r * 0.52, r * 0.38, -0.35, 0, Math.PI * 2);
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Upright stem + waving flag
        ctx.beginPath();
        ctx.moveTo(r * 0.18, r * 0.44);
        ctx.lineTo(r * 0.18, -r * 1.05);
        ctx.quadraticCurveTo(r * 0.95, -r * 0.85, r * 0.85, -r * 0.18);
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW + 2.2;
        ctx.stroke();
        ctx.strokeStyle = p.color;
        ctx.lineWidth = inkW;
        ctx.stroke();

        // Specular dot on notehead
        ctx.beginPath();
        ctx.arc(-r * 0.42, r * 0.46, r * 0.14, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        break;
      }

      case 'card-suit': {
        ctx.rotate(p.rotation * 0.3);
        if (p.variant % 2 === 0) {
          // Concave playing-card diamond
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.15);
          ctx.quadraticCurveTo(r * 0.45, -r * 0.35, r * 0.92, 0);
          ctx.quadraticCurveTo(r * 0.45, r * 0.35, 0, r * 1.15);
          ctx.quadraticCurveTo(-r * 0.45, r * 0.35, -r * 0.92, 0);
          ctx.quadraticCurveTo(-r * 0.45, -r * 0.35, 0, -r * 1.15);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.stroke();
        } else {
          // Classic upright spade
          ctx.beginPath();
          ctx.moveTo(0, -r * 1.15);
          ctx.bezierCurveTo(r * 1.15, -r * 0.15, r * 1.1, r * 0.85, r * 0.22, r * 0.55);
          ctx.lineTo(r * 0.38, r * 1.08);
          ctx.lineTo(-r * 0.38, r * 1.08);
          ctx.lineTo(-r * 0.22, r * 0.55);
          ctx.bezierCurveTo(-r * 1.1, r * 0.85, -r * 1.15, -r * 0.15, 0, -r * 1.15);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();
          ctx.stroke();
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
        ctx.moveTo(-r * 1.15, r * 0.45);
        ctx.quadraticCurveTo(-r * 0.15, -r * 0.88, r * 1.2, -r * 0.35);
        ctx.quadraticCurveTo(r * 0.2, r * 0.65, -r * 1.15, r * 0.45);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Central quill rachis shaft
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
        ctx.moveTo(0, r * 0.95);
        ctx.bezierCurveTo(-r * 0.95, r * 0.35, -r * 0.78, -r * 0.82, 0, -r * 1.12);
        ctx.bezierCurveTo(r * 0.78, -r * 0.82, r * 0.95, r * 0.35, 0, r * 0.95);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Botanical mid-vein highlight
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
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.save();
        ctx.globalAlpha = alpha * 0.42;
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.restore();
        ctx.strokeStyle = p.inkColor;
        ctx.lineWidth = inkW + 0.4;
        ctx.stroke();

        // Inner colored rim tint
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(1, r - inkW * 0.8), 0, Math.PI * 2);
        ctx.strokeStyle = p.color;
        ctx.lineWidth = Math.max(1, inkW * 0.7);
        ctx.stroke();

        // Glossy window highlight + lower bounce dot
        ctx.beginPath();
        ctx.ellipse(-r * 0.34, -r * 0.34, r * 0.26, r * 0.14, -0.7, 0, Math.PI * 2);
        ctx.fillStyle = p.coreColor;
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.35, r * 0.35, r * 0.11, 0, Math.PI * 2);
        ctx.fill();
        break;
      }

      case 'rune': {
        ctx.rotate(p.rotation * 0.35);
        // Arcane angular diamond seal
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.15);
        ctx.lineTo(r * 0.88, 0);
        ctx.lineTo(0, r * 1.15);
        ctx.lineTo(-r * 0.88, 0);
        ctx.closePath();
        ctx.fillStyle = p.color;
        ctx.fill();
        ctx.stroke();

        // Glowing inner glyph stroke (3 deterministic variants)
        ctx.beginPath();
        if (p.variant % 3 === 0) {
          ctx.moveTo(0, -r * 0.72);
          ctx.lineTo(0, r * 0.72);
          ctx.moveTo(-r * 0.42, -r * 0.22);
          ctx.lineTo(r * 0.42, r * 0.22);
        } else if (p.variant % 3 === 1) {
          ctx.moveTo(-r * 0.38, -r * 0.35);
          ctx.lineTo(r * 0.38, -r * 0.35);
          ctx.lineTo(-r * 0.38, r * 0.35);
          ctx.lineTo(r * 0.38, r * 0.35);
        } else {
          ctx.moveTo(0, -r * 0.7);
          ctx.lineTo(r * 0.42, 0);
          ctx.lineTo(0, r * 0.7);
          ctx.moveTo(-r * 0.35, 0);
          ctx.lineTo(r * 0.35, 0);
        }
        ctx.strokeStyle = p.coreColor;
        ctx.lineWidth = Math.max(1.2, inkW * 0.85);
        ctx.stroke();
        break;
      }

      case 'card-shard': {
        const shardVariant = Math.abs(p.variant) % 5;
        const flutter = 0.72 + 0.28 * Math.abs(Math.cos(p.phase * 0.6));
        const cardInkW = Math.max(1.8, inkW);
        // Subtle flat cast tabletop shadow under floating cardstock shard
        ctx.save();
        ctx.translate(2.2, 3.0);
        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        ctx.fillStyle = PAPER_SHADOW_FILL;
        ctx.fillRect(-r * 0.88, -r * 1.0, r * 1.76, r * 1.92);
        ctx.restore();

        ctx.rotate(p.rotation);
        ctx.scale(1, flutter);
        ctx.lineWidth = cardInkW;
        ctx.strokeStyle = p.inkColor;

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
          ctx.lineWidth = Math.max(1.4, cardInkW * 0.75);
          ctx.stroke();
        } else if (shardVariant === 1) {
          // Jagged torn playing-card quarter (`shatter-blast` / `frost-shatter` / `pinata-confetti` / `botanical-bloom`)
          const hw = r * 0.96;
          const hh = r * 1.06;
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw * 0.85, -hh);
          ctx.lineTo(hw, -hh * 0.35);
          ctx.lineTo(hw * 0.56, 0);
          ctx.lineTo(hw * 0.92, hh * 0.46);
          ctx.lineTo(hw * 0.28, hh * 0.94);
          ctx.lineTo(-hw * 0.18, hh * 0.58);
          ctx.lineTo(-hw * 0.72, hh);
          ctx.lineTo(-hw, hh * 0.62);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();
          ctx.stroke();

          // Weapon/card pip diamond & stripe
          ctx.beginPath();
          ctx.moveTo(-hw * 0.22, -hh * 0.62);
          ctx.lineTo(hw * 0.24, -hh * 0.18);
          ctx.lineTo(-hw * 0.22, hh * 0.26);
          ctx.lineTo(-hw * 0.68, -hh * 0.18);
          ctx.closePath();
          ctx.fillStyle = p.color;
          ctx.fill();

          // Crisp white paper-edge gleam
          ctx.beginPath();
          ctx.moveTo(-hw * 0.72, -hh * 0.76);
          ctx.lineTo(hw * 0.45, -hh * 0.76);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.1, cardInkW * 0.6);
          ctx.stroke();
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

          // Charred soot lower band (uses real Canvas2D gradient when available, solid #26211E fallback)
          ctx.beginPath();
          ctx.moveTo(-hw * 0.96, hh * 0.02);
          ctx.lineTo(hw * 0.96, -hh * 0.06);
          ctx.lineTo(hw * 0.96, hh * 0.35);
          ctx.lineTo(hw * 0.44, hh * 0.88);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.48, hh * 0.94);
          ctx.lineTo(-hw, hh * 0.38);
          ctx.closePath();
          if (typeof ctx.createLinearGradient === 'function') {
            const grad = ctx.createLinearGradient(0, -hh * 0.08, 0, hh * 0.95);
            grad.addColorStop(0, 'rgba(38, 33, 30, 0.25)');
            grad.addColorStop(0.55, '#26211E');
            grad.addColorStop(1, '#1A1512');
            ctx.fillStyle = grad;
          } else {
            ctx.fillStyle = '#26211E';
          }
          ctx.fill();

          // Colored inner pip dot near top unburned stock
          ctx.beginPath();
          ctx.arc(-hw * 0.25, -hh * 0.48, r * 0.24, 0, Math.PI * 2);
          ctx.fillStyle = p.color;
          ctx.fill();

          // Thick outer comic ink border
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw * 0.96, hh * 0.35);
          ctx.lineTo(hw * 0.44, hh * 0.88);
          ctx.lineTo(0, hh * 0.42);
          ctx.lineTo(-hw * 0.48, hh * 0.94);
          ctx.lineTo(-hw, hh * 0.38);
          ctx.closePath();
          ctx.strokeStyle = p.inkColor;
          ctx.lineWidth = cardInkW;
          ctx.stroke();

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
          // Spinning launched playing-card chunk (ricochet / chain / sonic / coin / vortex / magnet / echo)
          const hw = r * 0.88;
          const hh = r * 1.12;
          ctx.beginPath();
          ctx.moveTo(-hw, -hh);
          ctx.lineTo(hw, -hh);
          ctx.lineTo(hw, hh * 0.48);
          ctx.lineTo(hw * 0.22, hh * 0.98);
          ctx.lineTo(-hw * 0.36, hh * 0.62);
          ctx.lineTo(-hw, hh * 0.88);
          ctx.closePath();
          ctx.fillStyle = DEFAULT_CORE;
          ctx.fill();
          ctx.stroke();

          // Bold colored inner pip stripe + mini diamond
          ctx.fillStyle = p.color;
          ctx.fillRect(-hw * 0.62, -hh * 0.56, hw * 1.24, hh * 0.34);
          ctx.beginPath();
          ctx.moveTo(0, -hh * 0.04);
          ctx.lineTo(hw * 0.34, hh * 0.28);
          ctx.lineTo(0, hh * 0.6);
          ctx.lineTo(-hw * 0.34, hh * 0.28);
          ctx.closePath();
          ctx.fillStyle = p.secondaryColor;
          ctx.fill();

          // Crisp white paper highlight
          ctx.beginPath();
          ctx.moveTo(-hw * 0.7, -hh * 0.78);
          ctx.lineTo(hw * 0.55, -hh * 0.78);
          ctx.strokeStyle = '#FFFFFF';
          ctx.lineWidth = Math.max(1.1, cardInkW * 0.6);
          ctx.stroke();
        }
        break;
      }
    }

    ctx.restore();
  }
}
