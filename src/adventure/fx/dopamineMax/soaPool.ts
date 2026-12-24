/**
 * Pre-allocated Structure-of-Arrays (SoA) TypedArray Particle Pool + Color Interning Table.
 *
 * Zero per-frame heap allocations, O(1) swap-pop, O(excess) priority eviction,
 * and contiguous float/byte memory layout for cache-friendly 60fps physics & WebGL2 uploads.
 */
import type { ParticleShape, Point } from './types';

export const SOA_CAPACITY = 2048;

export const KIND_BURST = 0;
export const KIND_CARD_SHARD = 1;
export const KIND_HOMING = 2;
export const KIND_IMPACT = 3;

export const FLAG_SUPPRESS_HUD_CROSS = 1 << 0;
export const FLAG_SECONDARY_POP = 1 << 1;
export const FLAG_REFRACTED = 1 << 2;
export const FLAG_WHIP_CRACKED = 1 << 3;
export const FLAG_EDGE_BOUNCE = 1 << 4;
export const FLAG_COLLIDABLE = 1 << 5;
export const FLAG_HOMING_TRIGGERS_IMPACT = 1 << 6;

export interface EnemyImpactBurstSpec {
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

// ─── Global Interned Color Table (hex string <-> Uint16 ID <-> Packed RGBA32) ─

const MAX_INTERNED_COLORS = 4096;
const colorIdByStr = new Map<string, number>();
export const COLOR_STRINGS: string[] = [];
export const COLOR_RGBA32 = new Uint32Array(MAX_INTERNED_COLORS);
export const COLOR_IS_DARK_CHARCOAL = new Uint8Array(MAX_INTERNED_COLORS);

const DARK_CHARCOAL_SET = new Set(['#1E1410', '#161412', '#26211E', '#1F0F08', '#171C21']);

const hexNibble = (ch: number): number => {
  if (ch >= 48 && ch <= 57) return ch - 48;
  if (ch >= 65 && ch <= 70) return ch - 55;
  if (ch >= 97 && ch <= 102) return ch - 87;
  return 0;
};

/** Parse `#RGB`, `#RRGGBB`, or `rgba(r,g,b,a)` into little-endian packed `0xAABBGGRR` for WebGL2. */
export function parseCssColorToRgba32(css: string): number {
  const s = css.trim();
  if (s.charCodeAt(0) === 35) { // '#'
    if (s.length === 7) {
      const r = (hexNibble(s.charCodeAt(1)) << 4) | hexNibble(s.charCodeAt(2));
      const g = (hexNibble(s.charCodeAt(3)) << 4) | hexNibble(s.charCodeAt(4));
      const b = (hexNibble(s.charCodeAt(5)) << 4) | hexNibble(s.charCodeAt(6));
      return (255 << 24) | (b << 16) | (g << 8) | r;
    }
    if (s.length === 4) {
      const r = hexNibble(s.charCodeAt(1)) * 17;
      const g = hexNibble(s.charCodeAt(2)) * 17;
      const b = hexNibble(s.charCodeAt(3)) * 17;
      return (255 << 24) | (b << 16) | (g << 8) | r;
    }
    if (s.length === 9) {
      const r = (hexNibble(s.charCodeAt(1)) << 4) | hexNibble(s.charCodeAt(2));
      const g = (hexNibble(s.charCodeAt(3)) << 4) | hexNibble(s.charCodeAt(4));
      const b = (hexNibble(s.charCodeAt(5)) << 4) | hexNibble(s.charCodeAt(6));
      const a = (hexNibble(s.charCodeAt(7)) << 4) | hexNibble(s.charCodeAt(8));
      return (a << 24) | (b << 16) | (g << 8) | r;
    }
  }
  const m = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i.exec(s);
  if (m) {
    const r = Math.max(0, Math.min(255, Math.round(Number(m[1]))));
    const g = Math.max(0, Math.min(255, Math.round(Number(m[2]))));
    const b = Math.max(0, Math.min(255, Math.round(Number(m[3]))));
    const a = m[4] !== undefined ? Math.max(0, Math.min(255, Math.round(Number(m[4]) * 255))) : 255;
    return (a << 24) | (b << 16) | (g << 8) | r;
  }
  return 0xffffffff;
}

export function internColor(css: string): number {
  const existing = colorIdByStr.get(css);
  if (existing !== undefined) return existing;
  const idx = COLOR_STRINGS.length;
  if (idx >= MAX_INTERNED_COLORS) return 0;
  COLOR_STRINGS.push(css);
  COLOR_RGBA32[idx] = parseCssColorToRgba32(css);
  COLOR_IS_DARK_CHARCOAL[idx] = DARK_CHARCOAL_SET.has(css.toUpperCase()) ? 1 : 0;
  colorIdByStr.set(css, idx);
  return idx;
}

// Pre-intern common paper & ink constants so indices 0..9 are always hot
export const COLOR_ID_INK = internColor('#161412');
export const COLOR_ID_CORE = internColor('#FFF8E4');
export const COLOR_ID_AMBER_A = internColor('#D97706');
export const COLOR_ID_AMBER_B = internColor('#F59E0B');
export const COLOR_ID_SMOKE_TOP = internColor('#FAF4E6');
export const COLOR_ID_SMOKE_BACK = internColor('#D9CCB4');
export const COLOR_ID_SMOKE_INK = internColor('#786044');
export const COLOR_ID_COIN_FACE = internColor('#F5C642');
export const COLOR_ID_COIN_RIM = internColor('#C98A1A');
export const COLOR_ID_CARD_SOOT = internColor('#26211E');
export const COLOR_ID_PAPER_CUT = internColor('#4A2C16');

// ─── Flat SoA Particle Pool ──────────────────────────────────────────────────

export class SoaParticlePool {
  public readonly capacity: number;
  public count = 0;

  // Position, velocity & physical properties
  public readonly x: Float32Array;
  public readonly y: Float32Array;
  public readonly vx: Float32Array;
  public readonly vy: Float32Array;
  public readonly gravity: Float32Array;
  public readonly drag: Float32Array;
  public readonly size: Float32Array;
  public readonly restitution: Float32Array;

  // Rotation, 3D paper-flip tumble & aerodynamic flutter
  public readonly rotation: Float32Array;
  public readonly spin: Float32Array;
  public readonly phase: Float32Array;
  public readonly phaseSpeed: Float32Array;
  public readonly flutterAmp: Float32Array;
  public readonly flutterFreq: Float32Array;

  // Lifespan, delay & trail weight
  public readonly ageMs: Float32Array;
  public readonly ttlMs: Float32Array;
  public readonly delayMs: Float32Array;
  public readonly streakWeight: Float32Array;

  // Path origin / swirl anchor & steering param
  public readonly originX: Float32Array;
  public readonly originY: Float32Array;
  public readonly swirlPull: Float32Array;
  public readonly pathParam: Float32Array;
  public readonly liftHeight: Float32Array;
  /** Sim-ms until this piece may be knocked again (one clean ricochet, then it commits to its new heading). */
  public readonly knockCooldownMs: Float32Array;
  /** 0 = flies in the board plane; > 0 = sails toward the lens, growing to `1 + loom` times its size. */
  public readonly loom: Float32Array;

  // Compact opcodes & counters
  public readonly shapeId: Uint8Array;
  public readonly variant: Uint8Array;
  public readonly kind: Uint8Array;
  public readonly pathId: Uint8Array;
  public readonly flipMode: Uint8Array;
  public readonly bouncesLeft: Int8Array;
  public readonly flags: Uint8Array;
  public readonly zigBucket: Int16Array;

  // Interned color indices (4 channels per particle)
  public readonly colorIdx: Uint16Array;
  public readonly secondaryColorIdx: Uint16Array;
  public readonly coreColorIdx: Uint16Array;
  public readonly inkColorIdx: Uint16Array;

  // Homing Bezier flight arrays (only populated when kind === KIND_HOMING)
  public readonly hApexX: Float32Array;
  public readonly hApexY: Float32Array;
  public readonly hCtrlX: Float32Array;
  public readonly hCtrlY: Float32Array;
  public readonly hTargetX: Float32Array;
  public readonly hTargetY: Float32Array;
  public readonly hScatterRatio: Float64Array;
  public readonly impactSpecs: (EnemyImpactBurstSpec | undefined)[];

  constructor(capacity = SOA_CAPACITY) {
    this.capacity = capacity;
    this.x = new Float32Array(capacity);
    this.y = new Float32Array(capacity);
    this.vx = new Float32Array(capacity);
    this.vy = new Float32Array(capacity);
    this.gravity = new Float32Array(capacity);
    this.drag = new Float32Array(capacity);
    this.size = new Float32Array(capacity);
    this.restitution = new Float32Array(capacity);

    this.rotation = new Float32Array(capacity);
    this.spin = new Float32Array(capacity);
    this.phase = new Float32Array(capacity);
    this.phaseSpeed = new Float32Array(capacity);
    this.flutterAmp = new Float32Array(capacity);
    this.flutterFreq = new Float32Array(capacity);

    this.ageMs = new Float32Array(capacity);
    this.ttlMs = new Float32Array(capacity);
    this.delayMs = new Float32Array(capacity);
    this.streakWeight = new Float32Array(capacity);

    this.originX = new Float32Array(capacity);
    this.originY = new Float32Array(capacity);
    this.swirlPull = new Float32Array(capacity);
    this.pathParam = new Float32Array(capacity);
    this.liftHeight = new Float32Array(capacity);
    this.knockCooldownMs = new Float32Array(capacity);
    this.loom = new Float32Array(capacity);

    this.shapeId = new Uint8Array(capacity);
    this.variant = new Uint8Array(capacity);
    this.kind = new Uint8Array(capacity);
    this.pathId = new Uint8Array(capacity);
    this.flipMode = new Uint8Array(capacity);
    this.bouncesLeft = new Int8Array(capacity);
    this.flags = new Uint8Array(capacity);
    this.zigBucket = new Int16Array(capacity);

    this.colorIdx = new Uint16Array(capacity);
    this.secondaryColorIdx = new Uint16Array(capacity);
    this.coreColorIdx = new Uint16Array(capacity);
    this.inkColorIdx = new Uint16Array(capacity);

    this.hApexX = new Float32Array(capacity);
    this.hApexY = new Float32Array(capacity);
    this.hCtrlX = new Float32Array(capacity);
    this.hCtrlY = new Float32Array(capacity);
    this.hTargetX = new Float32Array(capacity);
    this.hTargetY = new Float32Array(capacity);
    this.hScatterRatio = new Float64Array(capacity);
    this.impactSpecs = new Array<EnemyImpactBurstSpec | undefined>(capacity);
  }

  public clear(): void {
    for (let i = 0; i < this.count; i++) this.impactSpecs[i] = undefined;
    this.count = 0;
  }

  /** Allocate a new slot; if physically full, evicts one burst slot in O(1) amortized. */
  public allocSlot(): number {
    if (this.count < this.capacity) {
      const idx = this.count;
      this.count = idx + 1;
      return this.resetSlot(idx);
    }
    // Pool at physical hard capacity: recycle first burst slot or slot 0
    for (let i = 0; i < this.count; i++) {
      if (this.kind[i] === KIND_BURST) return this.resetSlot(i);
    }
    return this.resetSlot(0);
  }

  /** Clear the fields spawners leave at rest, so a recycled slot never inherits its last owner's state. */
  private resetSlot(idx: number): number {
    this.impactSpecs[idx] = undefined;
    this.knockCooldownMs[idx] = 0;
    this.loom[idx] = 0;
    return idx;
  }

  /** O(1) swap-pop removal keeping active indices densely packed `[0 .. count - 1]`. */
  public swapPop(idx: number): void {
    const last = this.count - 1;
    if (idx < 0 || idx > last) return;
    if (idx !== last) {
      this.x[idx] = this.x[last];
      this.y[idx] = this.y[last];
      this.vx[idx] = this.vx[last];
      this.vy[idx] = this.vy[last];
      this.gravity[idx] = this.gravity[last];
      this.drag[idx] = this.drag[last];
      this.size[idx] = this.size[last];
      this.restitution[idx] = this.restitution[last];

      this.rotation[idx] = this.rotation[last];
      this.spin[idx] = this.spin[last];
      this.phase[idx] = this.phase[last];
      this.phaseSpeed[idx] = this.phaseSpeed[last];
      this.flutterAmp[idx] = this.flutterAmp[last];
      this.flutterFreq[idx] = this.flutterFreq[last];

      this.ageMs[idx] = this.ageMs[last];
      this.ttlMs[idx] = this.ttlMs[last];
      this.delayMs[idx] = this.delayMs[last];
      this.streakWeight[idx] = this.streakWeight[last];

      this.originX[idx] = this.originX[last];
      this.originY[idx] = this.originY[last];
      this.swirlPull[idx] = this.swirlPull[last];
      this.pathParam[idx] = this.pathParam[last];
      this.liftHeight[idx] = this.liftHeight[last];
      this.knockCooldownMs[idx] = this.knockCooldownMs[last];
      this.loom[idx] = this.loom[last];

      this.shapeId[idx] = this.shapeId[last];
      this.variant[idx] = this.variant[last];
      this.kind[idx] = this.kind[last];
      this.pathId[idx] = this.pathId[last];
      this.flipMode[idx] = this.flipMode[last];
      this.bouncesLeft[idx] = this.bouncesLeft[last];
      this.flags[idx] = this.flags[last];
      this.zigBucket[idx] = this.zigBucket[last];

      this.colorIdx[idx] = this.colorIdx[last];
      this.secondaryColorIdx[idx] = this.secondaryColorIdx[last];
      this.coreColorIdx[idx] = this.coreColorIdx[last];
      this.inkColorIdx[idx] = this.inkColorIdx[last];

      this.hApexX[idx] = this.hApexX[last];
      this.hApexY[idx] = this.hApexY[last];
      this.hCtrlX[idx] = this.hCtrlX[last];
      this.hCtrlY[idx] = this.hCtrlY[last];
      this.hTargetX[idx] = this.hTargetX[last];
      this.hTargetY[idx] = this.hTargetY[last];
      this.hScatterRatio[idx] = this.hScatterRatio[last];
      this.impactSpecs[idx] = this.impactSpecs[last];
    }
    this.impactSpecs[last] = undefined;
    this.count = last;
  }

  /**
   * O(excess) priority eviction without `splice()`:
   * 1. Evict oldest `KIND_BURST` particles first (preserving card shards, homing volleys, and impacts).
   * 2. Then `KIND_CARD_SHARD`.
   * 3. Finally any remaining slots.
   */
  public enforceCap(maxParticles: number): void {
    const cap = maxParticles < this.capacity ? maxParticles : this.capacity;
    let excess = this.count - cap;
    if (excess <= 0) return;

    // Pass 1: evict oldest KIND_BURST from front, advancing i so newly swapped tail items stay safe
    for (let i = 0; i < this.count && excess > 0; i++) {
      if (this.kind[i] === KIND_BURST) {
        this.swapPop(i);
        excess -= 1;
      }
    }
    // If tail swapped in burst items and we still have excess, sweep from front without skipping
    for (let i = 0; i < this.count && excess > 0; ) {
      if (this.kind[i] === KIND_BURST) {
        this.swapPop(i);
        excess -= 1;
      } else {
        i += 1;
      }
    }

    // Pass 2: evict KIND_CARD_SHARD if still over cap
    for (let i = 0; i < this.count && excess > 0; ) {
      if (this.kind[i] === KIND_CARD_SHARD) {
        this.swapPop(i);
        excess -= 1;
      } else {
        i += 1;
      }
    }

    // Pass 3: hard cap fallback
    while (this.count > cap) {
      this.swapPop(0);
    }
  }
}
