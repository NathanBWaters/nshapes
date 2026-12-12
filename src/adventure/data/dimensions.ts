/**
 * Dynamic Enemy Dimensions — canonical Campaign & Starfall Summit profiles.
 *
 * Design contract:
 *  - World 1 (`1-1`..`1-10`): strict trait-teaching ramp
 *      * `1-1`..`1-4`: ONLY `shape` & `color` (1D -> 2D, 9 cards)
 *      * `1-5`..`1-10`: `number` unlocked at `1-5` (Nutkin: 1D Number, All Blue Bolts!)
 *        through `1-10` (1D->2D->3D and 2D->3D; ZERO shading in W1!)
 *  - World 2 (`2-1`..`2-10`): timed `shape`/`color`/`number` (ZERO shading!),
 *      early foes start 1D for an 18-22s confidence high before escalating 1D->2D->3D;
 *      mid/late foes & Boss start 2D (varied pairs) -> 3D (fixed 12-card board).
 *  - World 3 (`3-1`..`3-10`): `shading` unlocked at `3-1` (Dusty Mammoth: 1D Shading,
 *      All 1 Orange Circle!) -> ALL 4 traits interchangeable! Fixed `boardSize: 15`
 *      on every 4D-capable stage (step or Surge).
 *  - World 4 (`4-1`..`4-11`) & World 5 (`5-1`..`5-5`): 2D->3D->4D (early W4) and
 *      varied-subset 3D->4D (late W4, W5, Bosses). `5-5` The Hydra assigns distinct
 *      per-wave `FoeDef.dimensions` to Heads I, II, and III.
 *  - Side Branches (13 total): 7 feature rare Experimental Conditional Fast-Track Gates
 *      (each with a generous slow fallback so zero players are ever softlocked);
 *      6 use clean timed/move interchangeable ladders.
 *  - Practice (`1-4D`): stays driven dynamically by `resolvePracticeLevel` so unlocked
 *      traits (`2D` pre-1-5, `3D` post-1-5) and sandbox tests remain exact.
 */
import type { Color, Shading, Shape } from '@/types';
import type { DimensionGate, DimensionProfile, DimensionStep, DimensionTrait, FinaleBossSlug, TraitLocks } from '../types';

export const ALL_DIMENSION_TRAITS: readonly DimensionTrait[] = ['shape', 'color', 'number', 'shading'];

/** The 7 side branches featuring rare Experimental Conditional Fast-Track Gates. */
export const CONDITIONAL_BRANCH_IDS: readonly string[] = [
  '1-5F',
  '2-5C',
  '2-9P',
  '3-3E',
  '3-3E2',
  '4-2E',
  '4-7E2',
];

/** Maximum permanently unlocked dimensions on a profile (start + all steps). */
export const peakPermanentDimensions = (profile: DimensionProfile): number => {
  const traits = new Set<DimensionTrait>(profile.start);
  for (const step of profile.steps) traits.add(step.addTrait);
  return traits.size;
};

/** Maximum dimensions reachable during a fight (including +1D Trait Surge when < 4D). */
export const peakDimensionsOf = (profile: DimensionProfile, hasShadingSurge = false): number => {
  const permanent = peakPermanentDimensions(profile);
  const canSurge = Boolean(profile.surge || hasShadingSurge);
  return canSurge && permanent < 4 ? Math.min(4, permanent + 1) : permanent;
};

/** True when a profile can reach 4D (via permanent steps OR Trait Surge), requiring `boardSize >= 15`. */
export const canReach4D = (profile: DimensionProfile, hasShadingSurge = false): boolean =>
  peakDimensionsOf(profile, hasShadingSurge) >= 4;

/** True when any escalation step carries a conditional fast-track gate. */
export const hasConditionalGate = (profile: DimensionProfile): boolean =>
  profile.steps.some(step => Boolean(step.gate));

const COLOR_WORD: Record<Color, string> = {
  red: 'Orange',
  green: 'Blue',
  purple: 'Pink',
};

const SHAPE_PLURAL: Record<Shape, string> = {
  oval: 'Circles',
  diamond: 'Triangles',
  squiggle: 'Bolts',
};

const SHAPE_SINGULAR: Record<Shape, string> = {
  oval: 'Circle',
  diamond: 'Triangle',
  squiggle: 'Bolt',
};

const SHADING_WORD: Record<Shading, string> = {
  solid: 'Solid',
  striped: 'Striped',
  open: 'Open',
};

/**
 * Plain-English description of the opening locked visual signature (e.g.
 * `"All Blue Bolts"`, `"All 1 Orange Circle"`, `"All Double Triangles"`).
 */
export const describeTraitLocks = (
  locks?: TraitLocks,
  activeTraits: readonly DimensionTrait[] = []
): string | null => {
  if (!locks) return null;
  const active = new Set<DimensionTrait>(activeTraits);
  const parts: string[] = [];

  const lockedNum = !active.has('number') ? locks.number : undefined;
  const lockedShading = !active.has('shading') && locks.shading && locks.shading !== 'solid' ? locks.shading : undefined;
  const lockedColor = !active.has('color') ? locks.color : undefined;
  const lockedShape = !active.has('shape') ? locks.shape : undefined;

  if (lockedNum !== undefined && (lockedColor || lockedShape)) {
    if (lockedNum === 1 && lockedShape) parts.push('1');
    else if (lockedNum === 2) parts.push('Double');
    else if (lockedNum === 3) parts.push('Triple');
  } else if (lockedNum !== undefined) {
    parts.push(lockedNum === 1 ? 'Singles' : lockedNum === 2 ? 'Doubles' : 'Triples');
  }

  if (lockedShading) parts.push(SHADING_WORD[lockedShading]);
  if (lockedColor) parts.push(COLOR_WORD[lockedColor]);
  if (lockedShape) {
    parts.push(lockedNum === 1 ? SHAPE_SINGULAR[lockedShape] : SHAPE_PLURAL[lockedShape]);
  }

  if (parts.length === 0) return null;
  return `All ${parts.join(' ')}`;
};

// ─── Per-Wave Hydra Head Profiles (5-5 Final Boss) ──────────────────────────

export const HYDRA_HEAD_DIMENSIONS: Readonly<Record<1 | 2 | 3, DimensionProfile>> = {
  1: {
    start: ['shape', 'color', 'number'],
    locks: { shading: 'solid' },
    steps: [{ addTrait: 'shading', atSec: 22 }],
    surge: { trait: 'shading', calmMs: 12000, surgeMs: 10000 },
  },
  2: {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'squiggle' },
    steps: [{ addTrait: 'shape', atSec: 18 }],
    surge: { trait: 'shape', calmMs: 10000, surgeMs: 8000 },
  },
  3: {
    start: ['shape', 'color', 'shading'],
    locks: { number: 3 },
    steps: [{ addTrait: 'number', atSec: 12 }],
    surge: { trait: 'number', calmMs: 8000, surgeMs: 8000 },
  },
};

/** Canonical 3D->4D Dimension profiles for each of the Three Finale Overlords (Adventure 5-5 & Starfall Summit). */
export const FINALE_BOSS_DIMENSIONS: Readonly<Record<FinaleBossSlug, DimensionProfile>> = {
  'all-the-brains': {
    start: ['shape', 'color', 'number'],
    locks: { shading: 'solid' },
    steps: [{ addTrait: 'shading', atSec: 20 }],
    surge: { trait: 'shading', calmMs: 10000, surgeMs: 9000 },
  },
  'nebula-tri-hydra': HYDRA_HEAD_DIMENSIONS[3],
  'chrono-architect-zero': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 2 },
    steps: [{ addTrait: 'number', atSec: 18 }],
    surge: { trait: 'number', calmMs: 11000, surgeMs: 8000 },
  },
};

// ─── Campaign Level Dimension Profiles (All 59 Levels in `LEVELS`) ───────────

export const LEVEL_DIMENSIONS: Readonly<Record<string, DimensionProfile>> = {
  // ═══ WORLD 1: SUNNY MEADOW — strict trait-teaching ramp (move-limited) ═══
  // 1-1..1-4: ONLY shape & color (9 cards, max 2D)
  '1-1': {
    // First-time run uses 4-phase openingTutorial.ts (1D Color -> 1D Shape -> 2D Color+Shape);
    // replay & LevelPreview display the matching 1D Color -> 2D +Shape ramp.
    start: ['color'],
    locks: { shape: 'oval', number: 1, shading: 'solid' },
    steps: [{ addTrait: 'shape', atMoves: 2 }],
  },
  '1-2': {
    // All Circles varying Color (lets player chase 2 All-Orange matches right away!) -> 2D +Shape
    start: ['color'],
    locks: { shape: 'oval', number: 1, shading: 'solid' },
    steps: [{ addTrait: 'shape', atMoves: 3 }],
  },
  '1-3': {
    // All Orange varying Shape -> 2D +Color
    start: ['shape'],
    locks: { color: 'red', number: 1, shading: 'solid' },
    steps: [{ addTrait: 'color', atMoves: 4 }],
  },
  '1-4': {
    // All Bolts varying Color -> 2D +Shape
    start: ['color'],
    locks: { shape: 'squiggle', number: 1, shading: 'solid' },
    steps: [{ addTrait: 'shape', atMoves: 3 }],
  },

  // 1-5..1-10: Number unlocked at 1-5! (12 cards, 1-10 Boss 15 cards; max 3D, ZERO shading)
  '1-5': {
    // Signature Number debut: All Blue Bolts varying 1/2/3 -> +Color (move 4) -> +Shape (move 7)
    start: ['number'],
    locks: { shape: 'squiggle', color: 'green', shading: 'solid' },
    steps: [
      { addTrait: 'color', atMoves: 4 },
      { addTrait: 'shape', atMoves: 7 },
    ],
  },
  '1-6': {
    // Double Triangles varying Color -> +Number (move 3) -> +Shape (move 6)
    start: ['color'],
    locks: { shape: 'diamond', number: 2, shading: 'solid' },
    steps: [
      { addTrait: 'number', atMoves: 3 },
      { addTrait: 'shape', atMoves: 6 },
    ],
  },
  '1-7': {
    // Triple Pink varying Shape -> +Number (move 3) -> +Color (move 6)
    start: ['shape'],
    locks: { color: 'purple', number: 3, shading: 'solid' },
    steps: [
      { addTrait: 'number', atMoves: 3 },
      { addTrait: 'color', atMoves: 6 },
    ],
  },
  '1-8': {
    // All Circles (Number + Color) -> +Shape (move 4)
    start: ['number', 'color'],
    locks: { shape: 'oval', shading: 'solid' },
    steps: [{ addTrait: 'shape', atMoves: 4 }],
  },
  '1-9': {
    // All Orange (Shape + Number) -> +Color (move 4)
    start: ['shape', 'number'],
    locks: { color: 'red', shading: 'solid' },
    steps: [{ addTrait: 'color', atMoves: 4 }],
  },
  '1-10': {
    // World 1 Boss Iron Shell: All Triples (Shape + Color) -> +Number (move 4)
    start: ['shape', 'color'],
    locks: { number: 3, shading: 'solid' },
    steps: [{ addTrait: 'number', atMoves: 4 }],
  },

  // ═══ WORLD 2: WHISPERING WOODS — timed, shape/color/number only (12 cards, ZERO shading) ═══
  '2-1': {
    // Confidence-building 1D Color (Single Circles) -> +Shape (18s) -> +Number (32s)
    start: ['color'],
    locks: { shape: 'oval', number: 1, shading: 'solid' },
    steps: [
      { addTrait: 'shape', atSec: 18 },
      { addTrait: 'number', atSec: 32 },
    ],
  },
  '2-2': {
    // 1D Number (Orange Triangles) -> +Color (18s) -> +Shape (36s)
    start: ['number'],
    locks: { color: 'red', shape: 'diamond', shading: 'solid' },
    steps: [
      { addTrait: 'color', atSec: 18 },
      { addTrait: 'shape', atSec: 36 },
    ],
  },
  '2-3': {
    // 1D Shape (Double Pink) -> +Number (18s) -> +Color (36s)
    start: ['shape'],
    locks: { color: 'purple', number: 2, shading: 'solid' },
    steps: [
      { addTrait: 'number', atSec: 18 },
      { addTrait: 'color', atSec: 36 },
    ],
  },
  '2-4': {
    // 1D Color (Double Bolts) -> +Number (18s) -> +Shape (34s)
    start: ['color'],
    locks: { shape: 'squiggle', number: 2, shading: 'solid' },
    steps: [
      { addTrait: 'number', atSec: 18 },
      { addTrait: 'shape', atSec: 34 },
    ],
  },
  '2-5': {
    // 2D (Shape + Number, All Orange) -> +Color (30s)
    start: ['shape', 'number'],
    locks: { color: 'red', shading: 'solid' },
    steps: [{ addTrait: 'color', atSec: 30 }],
  },
  '2-6': {
    // 2D (Number + Color, All Triangles) -> +Shape (24s)
    start: ['number', 'color'],
    locks: { shape: 'diamond', shading: 'solid' },
    steps: [{ addTrait: 'shape', atSec: 24 }],
  },
  '2-7': {
    // 2D (Color + Shape, All Triples) -> +Number (26s)
    start: ['color', 'shape'],
    locks: { number: 3, shading: 'solid' },
    steps: [{ addTrait: 'number', atSec: 26 }],
  },
  '2-8': {
    // 2D (Number + Shape, All Pink) -> +Color (28s)
    start: ['number', 'shape'],
    locks: { color: 'purple', shading: 'solid' },
    steps: [{ addTrait: 'color', atSec: 28 }],
  },
  '2-9': {
    // 2D (Color + Number, All Bolts) -> +Shape (24s)
    start: ['color', 'number'],
    locks: { shape: 'squiggle', shading: 'solid' },
    steps: [{ addTrait: 'shape', atSec: 24 }],
  },
  '2-10': {
    // World 2 Boss Trap Weaver: 2D (Shape + Color, All Doubles) -> +Number (28s)
    start: ['shape', 'color'],
    locks: { number: 2, shading: 'solid' },
    steps: [{ addTrait: 'number', atSec: 28 }],
  },

  // ═══ WORLD 3: EMBER CANYON — Shading unlocked at 3-1! All 4 traits interchangeable (15 cards) ═══
  '3-1': {
    // Signature Shading debut: 1D Shading (All 1 Orange Circle, varying solid/striped/open)
    // -> 2D +Color (18s) -> 3D +Shape (34s) + complementary 4D Trait Surge (+Number)
    start: ['shading'],
    locks: { shape: 'oval', color: 'red', number: 1 },
    steps: [
      { addTrait: 'color', atSec: 18 },
      { addTrait: 'shape', atSec: 34 },
    ],
    surge: { trait: 'number', calmMs: 24000, surgeMs: 18000 },
  },
  '3-2': {
    // 2D (Shading + Color, Double Triangles) -> 3D +Number (24s) + 4D Surge (+Shape)
    start: ['shading', 'color'],
    locks: { shape: 'diamond', number: 2 },
    steps: [{ addTrait: 'number', atSec: 24 }],
    surge: { trait: 'shape', calmMs: 26000, surgeMs: 18000 },
  },
  '3-3': {
    // 1D Shading (1 Blue Triangle) -> 2D +Shape (10s) -> 3D +Color (20s) -> 4D +Number (32s) + early 4D Surge
    start: ['shading'],
    locks: { shape: 'diamond', color: 'green', number: 1 },
    steps: [
      { addTrait: 'shape', atSec: 10 },
      { addTrait: 'color', atSec: 20 },
      { addTrait: 'number', atSec: 32 },
    ],
    surge: { trait: 'number', calmMs: 18000, surgeMs: 14000 },
  },
  '3-4': {
    // Breather waves: 2D (Number + Shading, Orange Circles) -> 3D +Color (18s) + 4D Surge (+Shape)
    start: ['number', 'shading'],
    locks: { color: 'red', shape: 'oval' },
    steps: [{ addTrait: 'color', atSec: 18 }],
    surge: { trait: 'shape', calmMs: 20000, surgeMs: 18000 },
  },
  '3-5': {
    // 2D (Shape + Shading, Triple Blue) -> 3D +Number (20s) + crisp 4D Surge (+Color) for surgeSets: 2
    start: ['shape', 'shading'],
    locks: { color: 'green', number: 3 },
    steps: [{ addTrait: 'number', atSec: 20 }],
    surge: { trait: 'color', calmMs: 22000, surgeMs: 18000 },
  },
  '3-6': {
    // 2D (Shading + Color, Triple Bolts) -> 3D +Shape (26s) + 4D Surge (+Number)
    start: ['shading', 'color'],
    locks: { shape: 'squiggle', number: 3 },
    steps: [{ addTrait: 'shape', atSec: 26 }],
    surge: { trait: 'number', calmMs: 36000, surgeMs: 14000 },
  },
  '3-7': {
    // Non-surge breather: 2D (Number + Shading, Pink Triangles) -> 3D +Color (24s) -> 4D +Shape (60s)
    start: ['number', 'shading'],
    locks: { color: 'purple', shape: 'diamond' },
    steps: [
      { addTrait: 'color', atSec: 24 },
      { addTrait: 'shape', atSec: 60 },
    ],
  },
  '3-8': {
    // Non-surge: 2D (Color + Shading, Double Circles) -> 3D +Shape (22s) -> 4D +Number (56s)
    start: ['color', 'shading'],
    locks: { shape: 'oval', number: 2 },
    steps: [
      { addTrait: 'shape', atSec: 22 },
      { addTrait: 'number', atSec: 56 },
    ],
  },
  '3-9': {
    // 2D (Number + Color, Striped Bolts) -> 3D +Shape (14s) + early 4D Surge (+Shading) before Raven steals clock!
    start: ['number', 'color'],
    locks: { shape: 'squiggle', shading: 'striped' },
    steps: [{ addTrait: 'shape', atSec: 14 }],
    surge: { trait: 'shading', calmMs: 16000, surgeMs: 18000 },
  },
  '3-10': {
    // World 3 Boss Charging Boar (non-surge): 3D (Shape + Color + Shading, All Triples) -> 4D +Number (34s)
    start: ['shape', 'color', 'shading'],
    locks: { number: 3 },
    steps: [{ addTrait: 'number', atSec: 34 }],
  },

  // ═══ WORLD 4: FROZEN PEAKS — 2D->3D->4D (early) and varied 3D->4D (mid/late & Boss) ═══
  '4-1': {
    start: ['shading', 'color'],
    locks: { shape: 'oval', number: 2 },
    steps: [
      { addTrait: 'shape', atSec: 18 },
      { addTrait: 'number', atSec: 44 },
    ],
    surge: { trait: 'number', calmMs: 26000, surgeMs: 15000 },
  },
  '4-2': {
    start: ['number', 'shading'],
    locks: { color: 'green', shape: 'squiggle' },
    steps: [
      { addTrait: 'color', atSec: 18 },
      { addTrait: 'shape', atSec: 42 },
    ],
    surge: { trait: 'shape', calmMs: 26000, surgeMs: 15000 },
  },
  '4-3': {
    // Breather: 2D (Shape + Shading, Single Pink) -> 3D +Color (22s) + 4D Surge (+Number)
    start: ['shape', 'shading'],
    locks: { color: 'purple', number: 1 },
    steps: [{ addTrait: 'color', atSec: 22 }],
    surge: { trait: 'number', calmMs: 30000, surgeMs: 16000 },
  },
  '4-4': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 2 },
    steps: [{ addTrait: 'number', atSec: 32 }],
    surge: { trait: 'number', calmMs: 18000, surgeMs: 14000 },
  },
  '4-5': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'diamond' },
    steps: [{ addTrait: 'shape', atSec: 34 }],
    surge: { trait: 'shape', calmMs: 20000, surgeMs: 14000 },
  },
  '4-6': {
    start: ['shape', 'number', 'shading'],
    locks: { color: 'green' },
    steps: [{ addTrait: 'color', atSec: 30 }],
  },
  '4-7': {
    // Breather: 2D (Color + Number, Open Circles) -> 3D +Shape (20s) -> 4D +Shading (44s)
    start: ['color', 'number'],
    locks: { shape: 'oval', shading: 'open' },
    steps: [
      { addTrait: 'shape', atSec: 20 },
      { addTrait: 'shading', atSec: 44 },
    ],
  },
  '4-8': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'oval' },
    steps: [{ addTrait: 'shape', atSec: 28 }],
    surge: { trait: 'shape', calmMs: 16000, surgeMs: 12000 },
  },
  '4-9': {
    start: ['shape', 'shading', 'number'],
    locks: { color: 'purple' },
    steps: [{ addTrait: 'color', atSec: 26 }],
  },
  '4-10': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 3 },
    steps: [{ addTrait: 'number', atSec: 24 }],
  },
  '4-11': {
    // World 4 Boss Ancient Dragon: 3D (Shape + Color + Number) -> 4D +Shading (36s) + Dragonfire Surge
    start: ['shape', 'color', 'number'],
    locks: { shading: 'solid' },
    steps: [{ addTrait: 'shading', atSec: 36 }],
    surge: { trait: 'shading', calmMs: 20000, surgeMs: 15000 },
  },

  // ═══ WORLD 5: STARFALL SUMMIT — varied 3D->4D gauntlet + 3-head Hydra Finale ═══
  '5-1': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'squiggle' },
    steps: [{ addTrait: 'shape', atSec: 22 }],
  },
  '5-2': {
    start: ['shape', 'shading', 'number'],
    locks: { color: 'red' },
    steps: [{ addTrait: 'color', atSec: 12 }],
  },
  '5-3': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 1 },
    steps: [{ addTrait: 'number', atSec: 24 }],
    surge: { trait: 'number', calmMs: 14000, surgeMs: 10000 },
  },
  '5-4': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'diamond' },
    steps: [{ addTrait: 'shape', atSec: 20 }],
  },
  '5-5': FINALE_BOSS_DIMENSIONS['all-the-brains'],
  '5-5B': HYDRA_HEAD_DIMENSIONS[1],
  '5-5C': FINALE_BOSS_DIMENSIONS['chrono-architect-zero'],

  // ═══ SIDE BRANCHES (13 TOTAL): 7 EXPERIMENTAL CONDITIONAL GATES + 6 TIMED/MOVE LADDERS ═══
  // 1/7 Conditional Gate — Combo Gate (move-limited W1)
  '1-5F': {
    start: ['color'],
    locks: { shape: 'squiggle', number: 1, shading: 'solid' },
    steps: [
      {
        addTrait: 'shape',
        gate: { kind: 'combo_reach', target: 2, label: 'Reach Combo 2', fallbackMoves: 5 },
      },
      {
        addTrait: 'number',
        gate: { kind: 'combo_reach', target: 3, label: 'Reach Combo 3', fallbackMoves: 9 },
      },
    ],
  },
  // 2/7 Conditional Gate — Bonus Cards Gate (timed W2)
  '2-5C': {
    start: ['shape'],
    locks: { color: 'green', number: 2, shading: 'solid' },
    steps: [
      {
        addTrait: 'color',
        gate: { kind: 'bonus_cards', target: 2, label: 'Match 2 Bonus Cards', fallbackSec: 30 },
      },
      { addTrait: 'number', atSec: 46 },
    ],
  },
  // Clean Ladder (1/6) — Bully Boar (timed W2)
  '2-8B': {
    start: ['number', 'shape'],
    locks: { color: 'red', shading: 'solid' },
    steps: [{ addTrait: 'color', atSec: 26 }],
  },
  // 3/7 Conditional Gate — Rainbow Gate (timed W2)
  '2-9P': {
    start: ['color', 'shape'],
    locks: { number: 1, shading: 'solid' },
    steps: [
      {
        addTrait: 'number',
        gate: { kind: 'rainbow_sets', target: 2, label: 'Make 2 Rainbow Matches', fallbackSec: 35 },
      },
    ],
  },
  // 4/7 Conditional Gate — Fire / Ignition Gate (timed W3 — signature "lit things on fire" gate!)
  '3-3E': {
    start: ['color', 'shading'],
    locks: { shape: 'oval', number: 1 },
    steps: [
      {
        addTrait: 'number',
        gate: { kind: 'ignite_cards', target: 2, label: 'Light 2 Cards on Fire', fallbackSec: 38 },
      },
      { addTrait: 'shape', atSec: 54 },
    ],
  },
  // 5/7 Conditional Gate — Trap Defuse Gate (timed W3)
  '3-3E2': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 2 },
    steps: [
      {
        addTrait: 'number',
        gate: { kind: 'defuse_traps', target: 2, label: 'Defuse 2 Traps', fallbackSec: 40 },
      },
    ],
  },
  // Clean Ladder (2/6) — Wet Crab (timed W3 with Surge)
  '3-5P': {
    start: ['shading', 'shape'],
    locks: { color: 'green', number: 2 },
    steps: [{ addTrait: 'color', atSec: 24 }],
    surge: { trait: 'number', calmMs: 30000, surgeMs: 16000 },
  },
  // Clean Ladder (3/6) — Nightmare Squid (timed W3, 2D->3D->4D)
  '3-8E': {
    start: ['shading', 'number'],
    locks: { color: 'purple', shape: 'squiggle' },
    steps: [
      { addTrait: 'color', atSec: 22 },
      { addTrait: 'shape', atSec: 44 },
    ],
  },
  // 6/7 Conditional Gate — Parry Gate (move-limited W4)
  '4-2E': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'diamond' },
    steps: [
      {
        addTrait: 'shape',
        gate: { kind: 'parry_landed', target: 1, label: 'Land 1 Parry', fallbackMoves: 6 },
      },
    ],
  },
  // Clean Ladder (4/6) — Savage Claws (timed W4, 3D->4D)
  '4-2E2': {
    start: ['shape', 'color', 'shading'],
    locks: { number: 1 },
    steps: [{ addTrait: 'number', atSec: 28 }],
  },
  // Clean Ladder (5/6) — Stone Sentinel (timed W4 with Surge, 3D->4D)
  '4-5E': {
    start: ['shading', 'shape', 'number'],
    locks: { color: 'red' },
    steps: [{ addTrait: 'color', atSec: 30 }],
    surge: { trait: 'color', calmMs: 18000, surgeMs: 12000 },
  },
  // Clean Ladder (6/6) — Hoarding Beaver (timed W4, 3D->4D)
  '4-7E': {
    start: ['shading', 'color', 'number'],
    locks: { shape: 'oval' },
    steps: [{ addTrait: 'shape', atSec: 26 }],
  },
  // 7/7 Conditional Gate — All-Unique Gate (timed W4)
  '4-7E2': {
    start: ['shape', 'shading', 'number'],
    locks: { color: 'purple' },
    steps: [
      {
        addTrait: 'color',
        gate: { kind: 'all_unique_sets', target: 2, label: 'Make 2 All-Unique Matches', fallbackSec: 40 },
      },
    ],
  },
};

export const dimensionProfileForLevel = (levelId: string): DimensionProfile | undefined =>
  LEVEL_DIMENSIONS[levelId];

// ─── Starfall Summit Dimension Profile Builder ──────────────────────────────

const hashKey = (key: string): number => {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

/** Varied 1D starters across ALL 4 playable traits for Act 1 Rows 0–2 Skirmishes. */
const SUMMIT_1D_PRESETS: readonly {
  start: DimensionTrait;
  locks: TraitLocks;
  next: [DimensionTrait, DimensionTrait];
}[] = [
  { start: 'number', locks: { shape: 'squiggle', color: 'green', shading: 'solid' }, next: ['color', 'shape'] },
  { start: 'shading', locks: { shape: 'oval', color: 'red', number: 1 }, next: ['color', 'shape'] },
  { start: 'color', locks: { shape: 'diamond', number: 2, shading: 'solid' }, next: ['shape', 'number'] },
  { start: 'shape', locks: { color: 'purple', number: 3, shading: 'solid' }, next: ['number', 'color'] },
  { start: 'number', locks: { shape: 'oval', color: 'purple', shading: 'striped' }, next: ['shading', 'color'] },
  { start: 'shading', locks: { shape: 'squiggle', color: 'green', number: 2 }, next: ['number', 'color'] },
];

/** Varied 2D starters across interchangeable trait pairs for Act 1 Rows 3–6 & early Elites. */
const SUMMIT_2D_PRESETS: readonly {
  start: [DimensionTrait, DimensionTrait];
  locks: TraitLocks;
  next: [DimensionTrait, DimensionTrait];
}[] = [
  { start: ['number', 'color'], locks: { shape: 'squiggle', shading: 'solid' }, next: ['shape', 'shading'] },
  { start: ['shading', 'color'], locks: { shape: 'diamond', number: 2 }, next: ['number', 'shape'] },
  { start: ['shape', 'number'], locks: { color: 'red', shading: 'solid' }, next: ['color', 'shading'] },
  { start: ['shading', 'shape'], locks: { color: 'green', number: 3 }, next: ['color', 'number'] },
  { start: ['number', 'shading'], locks: { color: 'purple', shape: 'oval' }, next: ['color', 'shape'] },
  { start: ['shape', 'color'], locks: { number: 1, shading: 'striped' }, next: ['number', 'shading'] },
];

/** All 4 distinct 3D subsets for Act 1 Boss/Late Elites and Act 2–3 / Endless climbs. */
const SUMMIT_3D_PRESETS: readonly {
  start: [DimensionTrait, DimensionTrait, DimensionTrait];
  locks: TraitLocks;
  fourth: DimensionTrait;
}[] = [
  { start: ['shape', 'color', 'number'], locks: { shading: 'solid' }, fourth: 'shading' },
  { start: ['shading', 'color', 'number'], locks: { shape: 'squiggle' }, fourth: 'shape' },
  { start: ['shape', 'color', 'shading'], locks: { number: 3 }, fourth: 'number' },
  { start: ['shape', 'number', 'shading'], locks: { color: 'purple' }, fourth: 'color' },
];

const toTimedGate = (gate: DimensionGate, fallbackSec: number): DimensionGate => ({
  kind: gate.kind,
  target: gate.target,
  label: gate.label,
  fallbackSec: gate.fallbackSec ?? fallbackSec,
});

const remainingTraitsOf = (used: readonly DimensionTrait[]): DimensionTrait[] =>
  ALL_DIMENSION_TRAITS.filter(t => !used.includes(t));

/**
 * Deterministically builds a varied interchangeable `DimensionProfile` for a
 * Starfall Summit encounter without perturbing the encounter generator's `rng` stream.
 * Preserves the source Adventure level's visual locks and conditional fast-track gate
 * when drawing from a conditional side-branch level.
 */
export const buildSpireDimensionProfile = (opts: {
  act: number;
  row: number;
  kind: 'skirmish' | 'elite' | 'boss';
  sourceLevelId: string;
  encounterId: string;
}): DimensionProfile => {
  const { act, row, kind, sourceLevelId, encounterId } = opts;
  const seed = hashKey(`${encounterId}|${sourceLevelId}|${act}|${row}|${kind}`);
  const srcProfile = LEVEL_DIMENSIONS[sourceLevelId];
  const srcGateStep = srcProfile?.steps.find(s => Boolean(s.gate));

  // Preserve source level's thematic locks & conditional fast-track gate when present!
  if (srcProfile && srcGateStep?.gate) {
    const locks = srcProfile.locks ? { ...srcProfile.locks } : undefined;
    const baseFallback = srcGateStep.gate.fallbackSec ?? (srcGateStep.gate.fallbackMoves ? srcGateStep.gate.fallbackMoves * 5 : 32);

    // Act 1 Row 0 Battle 1 Skirmish (e.g. 1-5F): brisk 1D -> 2D (gate), 3D only near the end
    if (act <= 1 && kind === 'skirmish' && row === 0) {
      const start = srcProfile.start.slice(0, 1);
      const rest = remainingTraitsOf(start);
      const t1 = srcGateStep.addTrait;
      const t2 = rest.find(t => t !== t1 && t !== 'shading') ?? rest.find(t => t !== t1) ?? rest[0];
      return {
        start,
        ...(locks ? { locks } : {}),
        steps: [
          { addTrait: t1, gate: toTimedGate(srcGateStep.gate, Math.min(18, baseFallback)) },
          { addTrait: t2, atSec: 52, atMoves: 10 },
        ],
      };
    }

    // Act 1 Rows 1–2 Skirmish: accessible 1D -> 2D (gate) -> 3D
    if (act <= 1 && kind === 'skirmish' && row <= 2) {
      const start = srcProfile.start.slice(0, 1);
      const rest = remainingTraitsOf(start);
      const t1 = srcGateStep.addTrait;
      const t2 = rest.find(t => t !== t1) ?? rest[0];
      return {
        start,
        ...(locks ? { locks } : {}),
        steps: [
          { addTrait: t1, gate: toTimedGate(srcGateStep.gate, Math.min(24, baseFallback)) },
          { addTrait: t2, atSec: 40, atMoves: 11 },
        ],
      };
    }

    // Act 1 Rows 3–5 Skirmish: 2D -> 3D (gate) (+ 4D Surge on rows 4–5)
    if (act <= 1 && kind === 'skirmish' && row <= 5) {
      const start =
        srcProfile.start.length >= 2
          ? srcProfile.start.slice(0, 2)
          : [srcProfile.start[0], remainingTraitsOf(srcProfile.start).find(t => t !== srcGateStep.addTrait) ?? 'shape'];
      const t1 = start.includes(srcGateStep.addTrait) ? remainingTraitsOf(start)[0] : srcGateStep.addTrait;
      const fourth = remainingTraitsOf([...start, t1])[0];
      return {
        start,
        ...(locks ? { locks } : {}),
        steps: [{ addTrait: t1, gate: toTimedGate(srcGateStep.gate, Math.min(28, baseFallback)) }],
        ...(row >= 4 && fourth ? { surge: { trait: fourth, calmMs: 30000, surgeMs: 15000 } } : {}),
      };
    }

    // Act 1 Early Elites (rows 0–4) or Row 6 Skirmish: 2D -> 3D (gate) -> 4D (or 3D -> 4D gate if source starts 3D)
    if (act <= 1 && (kind === 'elite' || (kind === 'skirmish' && row >= 6))) {
      if (srcProfile.start.length >= 3 || row >= 5) {
        const start3 =
          srcProfile.start.length >= 3
            ? srcProfile.start.slice(0, 3)
            : [...srcProfile.start, ...remainingTraitsOf(srcProfile.start)].slice(0, 3);
        const fourth = remainingTraitsOf(start3)[0];
        return {
          start: start3,
          ...(locks ? { locks } : {}),
          steps: [{ addTrait: fourth, gate: toTimedGate(srcGateStep.gate, Math.min(30, baseFallback)) }],
          surge: { trait: fourth, calmMs: 18000, surgeMs: 12000 },
        };
      }
      const start2 =
        srcProfile.start.length >= 2
          ? srcProfile.start.slice(0, 2)
          : [srcProfile.start[0], remainingTraitsOf(srcProfile.start).find(t => t !== srcGateStep.addTrait) ?? 'shape'];
      const t1 = start2.includes(srcGateStep.addTrait) ? remainingTraitsOf(start2)[0] : srcGateStep.addTrait;
      const fourth = remainingTraitsOf([...start2, t1])[0];
      return {
        start: start2,
        ...(locks ? { locks } : {}),
        steps: [
          { addTrait: t1, gate: toTimedGate(srcGateStep.gate, Math.min(28, baseFallback)) },
          { addTrait: fourth, atSec: 46 },
        ],
      };
    }

    // Act 2+ / Boss with conditional gate: 3D -> 4D (fast-track gate + rapid fallback + Surge)
    const start3 =
      srcProfile.start.length >= 3
        ? srcProfile.start.slice(0, 3)
        : [...srcProfile.start, ...remainingTraitsOf(srcProfile.start)].slice(0, 3);
    const fourth = remainingTraitsOf(start3)[0];
    const rapidFallback = act >= 3 ? Math.min(24, baseFallback) : Math.min(30, baseFallback);
    return {
      start: start3,
      ...(locks ? { locks } : {}),
      steps: [{ addTrait: fourth, gate: toTimedGate(srcGateStep.gate, rapidFallback) }],
      surge: { trait: fourth, calmMs: act >= 3 ? 12000 : 16000, surgeMs: 10000 },
    };
  }

  // Standard varied interchangeable Summit presets by (act, row, kind):
  // Note: Summit timed steps also carry a generous `atMoves` safety ceiling so clock-freezing
  // fighters (e.g. Emperor Penguin Deep Freeze) never get trapped in 1D/2D indefinitely!
  // 1a. Act 1 Row 0 (Battle 1, 1 weapon): snappy 1D -> 2D opener with 3D only near the end!
  // Preserves the canonical 1D starter trait & locked look of early Adventure 1D->2D / 1D->2D->3D foes.
  if (act <= 1 && kind === 'skirmish' && row === 0) {
    if (srcProfile && srcProfile.start.length === 1) {
      const start = [srcProfile.start[0]];
      const t1 = srcProfile.steps[0]?.addTrait ?? remainingTraitsOf(start)[0];
      const t2 =
        srcProfile.steps[1]?.addTrait ??
        remainingTraitsOf([...start, t1]).find(t => t !== 'shading') ??
        remainingTraitsOf([...start, t1])[0];
      return {
        start,
        ...(srcProfile.locks ? { locks: { ...srcProfile.locks } } : {}),
        steps: [
          { addTrait: t1, atSec: 14, atMoves: 4 },
          { addTrait: t2, atSec: 52, atMoves: 10 },
        ],
      };
    }
    const preset = SUMMIT_1D_PRESETS[seed % SUMMIT_1D_PRESETS.length];
    return {
      start: [preset.start],
      locks: { ...preset.locks },
      steps: [
        { addTrait: preset.next[0], atSec: 14, atMoves: 4 },
        { addTrait: preset.next[1], atSec: 52, atMoves: 10 },
      ],
    };
  }

  // 1b. Act 1 Rows 1–2 Skirmishes: Easy 1D -> 2D -> 3D (varied across all 4 traits)
  if (act <= 1 && kind === 'skirmish' && row <= 2) {
    const preset = SUMMIT_1D_PRESETS[seed % SUMMIT_1D_PRESETS.length];
    return {
      start: [preset.start],
      locks: { ...preset.locks },
      steps: [
        { addTrait: preset.next[0], atSec: 16, atMoves: 5 },
        { addTrait: preset.next[1], atSec: 36, atMoves: 11 },
      ],
    };
  }

  // 2. Act 1 Rows 3–5 Skirmishes: 2D -> 3D (+ Trait Surge to 4D on rows 4–5!)
  if (act <= 1 && kind === 'skirmish' && row <= 5) {
    const preset = SUMMIT_2D_PRESETS[seed % SUMMIT_2D_PRESETS.length];
    return {
      start: [...preset.start],
      locks: { ...preset.locks },
      steps: [{ addTrait: preset.next[0], atSec: row === 3 ? 24 : 22, atMoves: 7 }],
      ...(row >= 4 ? { surge: { trait: preset.next[1], calmMs: 30000, surgeMs: 15000 } } : {}),
    };
  }

  // 3. Act 1 Row 6 Skirmish or Act 1 Rows 0–4 Elite: 2D -> 3D -> 4D
  if (act <= 1 && ((kind === 'skirmish' && row >= 6) || (kind === 'elite' && row <= 4))) {
    const preset = SUMMIT_2D_PRESETS[seed % SUMMIT_2D_PRESETS.length];
    return {
      start: [...preset.start],
      locks: { ...preset.locks },
      steps: [
        { addTrait: preset.next[0], atSec: 18, atMoves: 6 },
        { addTrait: preset.next[1], atSec: 40, atMoves: 13 },
      ],
    };
  }

  // 4. Act 1 Late Elites (row >= 5), Act 1 Boss, and Act 2–3 / Endless: 3D -> 4D (+ early Surge!)
  const preset3 = SUMMIT_3D_PRESETS[seed % SUMMIT_3D_PRESETS.length];
  const atSec =
    act <= 1
      ? kind === 'boss'
        ? 28
        : 26
      : act === 2
        ? kind === 'boss'
          ? 16
          : kind === 'elite'
            ? 18
            : 22
        : kind === 'boss'
          ? 10
          : kind === 'elite'
            ? 12
            : 16;
  const atMoves = act <= 1 ? 8 : act === 2 ? 6 : 4;
  const calmMs = act <= 1 ? 16000 : act === 2 ? 14000 : 12000;
  const surgeMs = act <= 1 ? 12000 : 10000;
  const steps: DimensionStep[] = [{ addTrait: preset3.fourth, atSec, atMoves }];

  return {
    start: [...preset3.start],
    locks: { ...preset3.locks },
    steps,
    surge: { trait: preset3.fourth, calmMs, surgeMs },
  };
};
