/**
 * The three ways to climb Summit Peak (`difficulty.ts` — Master Plan v3 §2.3, §2.4 & §7.1):
 *  - Standard:    1.00× health · 0 Traps (cozy & Mom-friendly) · 2T→3T→4T randomized floors · 585s clocks
 *  - Challenging: 1.45× health · Tactical Traps (Bombs, Spikes, Trap Dares) · 585s clocks
 *  - Big Brain:   1.35× health · Combo Traps · +1 Trait on every floor · +15s clock bonus/floor (675s)
 */
import type { AttributeName } from '@/types';
import type { CraftIconName } from '@/components/papercraft';
import { enemyForLabFloor } from './catalog';
import type {
  LabDifficultyId,
  LabEnemyDef,
  LabFloorTraitPlanEntry,
  LabRequiredTrait,
} from './types';

export interface LabDifficultyDef {
  id: LabDifficultyId;
  name: string;
  /** One plain line under the buttons. */
  line: string;
  icon: CraftIconName;
  color: string;
  /** Foe health multiplier (legacy `foeHp` preserved alongside `hpMult`). */
  hpMult: number;
  foeHp: number;
  /** True on Challenging & Big Brain; strictly false on Standard (0 traps!). */
  trapsEnabled: boolean;
  /** Trap density tier: 0 = Standard (none), 1 = Challenging, 2 = Big Brain combo traps. */
  trapDensity: 0 | 1 | 2;
  /** Legacy boolean flag (+1 trait on every floor). */
  extraTrait: boolean;
  /** Numeric extra active trait count (0 on Standard/Challenging, 1 on Big Brain). */
  extraTraitCount: 0 | 1;
  /** Extra clock seconds added to every floor (+15s on Big Brain). */
  clockBonusSec: number;
}

export const LAB_DIFFICULTIES: readonly LabDifficultyDef[] = [
  {
    id: 'standard',
    name: 'Standard',
    line: 'A calm climb. Win 1 look.',
    icon: 'star',
    color: '#2D8A8A',
    hpMult: 1.0,
    foeHp: 1.0,
    trapsEnabled: false,
    trapDensity: 0,
    extraTrait: false,
    extraTraitCount: 0,
    clockBonusSec: 0,
  },
  {
    id: 'challenging',
    name: 'Challenging',
    line: 'Bombs and Spikes. Win 2 looks.',
    icon: 'campfire',
    color: '#C2410C',
    hpMult: 1.24,
    foeHp: 1.24,
    trapsEnabled: true,
    trapDensity: 1,
    extraTrait: false,
    extraTraitCount: 0,
    clockBonusSec: 0,
  },
  {
    id: 'big_brain',
    name: 'Big Brain',
    line: '1 more trait. Win 3 looks.',
    icon: 'sparkles',
    color: '#7C3AED',
    hpMult: 1.5,
    foeHp: 1.5,
    trapsEnabled: true,
    trapDensity: 2,
    extraTrait: true,
    extraTraitCount: 1,
    clockBonusSec: 8,
  },
];

export const labDifficulty = (id: LabDifficultyId | undefined | null): LabDifficultyDef =>
  LAB_DIFFICULTIES.find(d => d.id === id) ?? LAB_DIFFICULTIES[0];

/** 0, 1, 2: also the number a co-op room carries in its `ascension` field. */
export const labDifficultyRank = (id: LabDifficultyId | undefined | null): number =>
  Math.max(0, LAB_DIFFICULTIES.findIndex(d => d.id === id));

export const labDifficultyFromRank = (rank: number | undefined | null): LabDifficultyId =>
  LAB_DIFFICULTIES[Math.max(0, Math.min(LAB_DIFFICULTIES.length - 1, Math.floor(rank ?? 0)))].id;

/**
 * Whole-chain Active-Trait Multiplier (Master Plan v3 §2.1):
 *  - Honest Manual: 1T/2T = ×1, 3T = ×2, 4T = ×8, 5T = ×24
 *  - Hinted Match: strictly half damage (`0.5×`) of manual multiplier (4T ×8→×4, 3T ×2→×1, 2T ×1→×0.5, 5T ×24→×12)
 *  - Full Wildcard: strictly half damage (`0.5×`) of manual multiplier (1T/2T→×0.5, 3T→×1, 4T→×4, 5T→×12)
 */
export const activeTraitMultiplier = (
  activeTraitCount: number,
  opts?: { hinted?: boolean; usedFullWild?: boolean }
): number => {
  const tier = Math.max(1, Math.min(5, Math.floor(activeTraitCount)));
  const manual = tier >= 5 ? 24 : tier === 4 ? 8 : tier === 3 ? 2 : 1;
  const hintedVal = tier >= 5 ? 12 : tier === 4 ? 4 : tier === 3 ? 1 : 0.5;
  if (opts?.hinted && opts?.usedFullWild) {
    return hintedVal * 0.5;
  }
  if (opts?.usedFullWild) {
    return manual * 0.5;
  }
  if (opts?.hinted) {
    return hintedVal;
  }
  return manual;
};

// ─── Seeded Randomized Active Traits Per Floor (Master Plan v3 §2.4) ─────────

const CORE_TRAITS: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];

const normalizeRequiredTrait = (t: LabRequiredTrait): AttributeName =>
  t === 'count' ? 'number' : t;

const ALL_PAIRS: readonly (readonly AttributeName[])[] = [
  ['shape', 'color'],
  ['shape', 'number'],
  ['shape', 'shading'],
  ['color', 'number'],
  ['color', 'shading'],
  ['number', 'shading'],
];

const ALL_TRIPLETS: readonly (readonly AttributeName[])[] = [
  ['shape', 'color', 'number'],
  ['shape', 'color', 'shading'],
  ['shape', 'number', 'shading'],
  ['color', 'number', 'shading'],
];

const ALL_FOUR: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];

const traitKey = (traits: readonly AttributeName[]): string =>
  [...traits].sort().join('+');

const hashSeed = (seed: number, salt: number): number => {
  let h = (Math.imul(seed | 0, 0x9e3779b1) ^ Math.imul(salt | 0, 0x85ebca6b)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d) >>> 0;
  h ^= h >>> 15;
  return h >>> 0;
};

const pickPool = (
  pool: readonly (readonly AttributeName[])[],
  anchors: readonly AttributeName[],
  avoidKey: string | null,
  seed: number,
  salt: number
): readonly AttributeName[] => {
  const anchored = pool.filter(c => anchors.every(a => c.includes(a)));
  const base = anchored.length > 0 ? anchored : pool;
  const distinct = avoidKey ? base.filter(c => traitKey(c) !== avoidKey) : base;
  const finalPool = distinct.length > 0 ? distinct : base;
  return finalPool[hashSeed(seed, salt) % finalPool.length];
};

/**
 * Generates a deterministic, anti-repeat randomized active-trait plan for Floors 1–6.
 * Anchors `requiredTraits` (e.g. Penguin/Tiger `'color'`, Capybara `'shape'`; Co-Op party union)
 * so no hero ever bricks on an inactive trait!
 */
export const generateRunTraitPlan = (
  seed: number,
  difficulty?: LabDifficultyId | null,
  requiredTraits?: readonly LabRequiredTrait[],
  isFirstRun = false,
  /** What the boss's own rule is about: Tri-Hydra asks for Rainbows, so Color has to count from the start. */
  bossTrait?: LabRequiredTrait
): Record<number, LabFloorTraitPlanEntry> => {
  const d = labDifficulty(difficulty);
  const anchors = [...new Set((requiredTraits ?? []).map(normalizeRequiredTrait))].slice(0, 2);
  const plan: Record<number, LabFloorTraitPlanEntry> = {};

  if (d.extraTraitCount > 0) {
    // Big Brain: F1 3T · F2 3T->diff 3T · F3 3T->4T · F4-F6 All 4T
    const f1 = pickPool(ALL_TRIPLETS, anchors, null, seed, 101);
    const f2Start = pickPool(ALL_TRIPLETS, anchors, traitKey(f1), seed, 202);
    const f2Shift = pickPool(ALL_TRIPLETS, anchors, traitKey(f2Start), seed, 252);
    const f3Start = pickPool(ALL_TRIPLETS, anchors, traitKey(f2Shift), seed, 303);

    plan[1] = { start: f1 };
    plan[2] = { start: f2Start, shift: f2Shift, shiftAtPct: 0.5, banner: 'New traits!' };
    plan[3] = { start: f3Start, shift: ALL_FOUR, shiftAtPct: 0.8, banner: 'All 4 traits! Sets hit ×8!' };
    plan[4] = { start: ALL_FOUR };
    plan[5] = { start: ALL_FOUR };
    plan[6] = { start: ALL_FOUR };
    return plan;
  }

  // Standard & Challenging: F1 2T · F2 2T->diff 2T · F3 2T->3T · F4 3T · F5 diff 3T · F6 3T->4T
  const gentleFirstClimb =
    isFirstRun && anchors.length <= 1 && anchors.every(a => a === 'shape' || a === 'color');
  const f1 = gentleFirstClimb
    ? (['shape', 'color'] as const)
    : pickPool(ALL_PAIRS, anchors, null, seed, 101);
  const f2Start = gentleFirstClimb
    ? (anchors.includes('color')
        ? (['color', 'number'] as const)
        : (['shape', 'number'] as const))
    : pickPool(ALL_PAIRS, anchors, traitKey(f1), seed, 202);
  const f2Shift = gentleFirstClimb
    ? (anchors.includes('shape')
        ? (['shape', 'shading'] as const)
        : anchors.includes('color')
          ? (['color', 'shading'] as const)
          : (['color', 'number'] as const))
    : pickPool(ALL_PAIRS, anchors, traitKey(f2Start), seed, 252);
  const f2ActuallyShifts = traitKey(f2Shift) !== traitKey(f2Start);
  const f3Start = pickPool(ALL_PAIRS, anchors, traitKey(f2Shift), seed, 303);
  const f3ShiftOptions = ALL_TRIPLETS.filter(t => f3Start.every(x => t.includes(x)));
  const f3Shift = pickPool(f3ShiftOptions, anchors, null, seed, 353);
  const f4 = pickPool(ALL_TRIPLETS, anchors, traitKey(f3Shift), seed, 404);
  const f5 = pickPool(ALL_TRIPLETS, anchors, traitKey(f4), seed, 505);
  const f6Anchors = bossTrait ? [...new Set([...anchors, normalizeRequiredTrait(bossTrait)])] : anchors;
  const f6Start = pickPool(ALL_TRIPLETS, f6Anchors, traitKey(f5), seed, 606);

  plan[1] = { start: f1 };
  plan[2] = f2ActuallyShifts
    ? { start: f2Start, shift: f2Shift, shiftAtPct: 0.5, banner: 'New traits!' }
    : { start: f2Start };
  plan[3] = { start: f3Start, shift: f3Shift, shiftAtPct: 0.8, banner: 'A third trait! Sets hit ×2!' };
  plan[4] = { start: f4 };
  plan[5] = { start: f5 };
  plan[6] = { start: f6Start, shift: ALL_FOUR, shiftAtPct: 0.85, banner: 'All 4 traits! Sets hit ×8!' };
  return plan;
};

const oneMore = (traits: readonly AttributeName[]): AttributeName[] => {
  const extra = CORE_TRAITS.find(t => !traits.includes(t));
  return CORE_TRAITS.filter(t => traits.includes(t) || t === extra);
};

/**
 * Per-floor Big Brain health multipliers calibrated for +1 active trait (3T ×2 on F1–2, 3T→4T ×8 on F3, full 4T ×8 on F4–6).
 * Matches Master Plan v3 §2.3 so BlindSoup cannot coast on raw ×8 while focused builds & Nathan seed=66294 crush F6!
 */
const BIG_BRAIN_FLOOR_HP_MULT: Readonly<Record<number, number>> = {
  1: 1.7,
  2: 2.2,
  3: 2.35,
  4: 2.75,
  5: 2.9,
  6: 1.85,
};

/** The foe on a floor, at this difficulty (respecting traps, clocks, health & optional trait plan). */
export const labEnemyFor = (
  floor: number,
  difficulty?: LabDifficultyId | null,
  opts?: { seed?: number; slug?: string; usedSlugs?: ReadonlySet<string>; traitPlan?: Record<number, LabFloorTraitPlanEntry> }
): LabEnemyDef => {
  const d = labDifficulty(difficulty);
  const foe = enemyForLabFloor(floor, {
    seed: opts?.seed,
    slug: opts?.slug,
    usedSlugs: opts?.usedSlugs,
    difficulty: d.id,
  });

  const effectiveHpMult =
    d.id === 'big_brain' ? (BIG_BRAIN_FLOOR_HP_MULT[floor] ?? 1.75) : d.hpMult;
  const hp = effectiveHpMult === 1 ? foe.hp : Math.round((foe.hp * effectiveHpMult) / 10) * 10;
  const timerSec = foe.timerSec + d.clockBonusSec;
  const planEntry = opts?.traitPlan?.[floor];

  if (planEntry) {
    return {
      ...foe,
      hp,
      timerSec,
      startTraits: planEntry.start,
      shiftAtHpPct: planEntry.shift ? (planEntry.shiftAtPct ?? 0.5) : undefined,
      shiftTraits: planEntry.shift,
      shiftBanner: planEntry.shift ? (planEntry.banner ?? (planEntry.shift.length >= 4 ? 'All 4 traits! Sets hit ×8!' : 'The traits changed!')) : undefined,
    };
  }

  if (d.hpMult === 1 && !d.extraTrait && d.clockBonusSec === 0) return foe;
  if (!d.extraTrait) return { ...foe, hp, timerSec };

  const startTraits = oneMore(foe.startTraits);
  const shiftTraits = foe.shiftTraits ? oneMore(foe.shiftTraits) : undefined;
  const shifts = Boolean(shiftTraits && shiftTraits.some(t => !startTraits.includes(t)));
  return {
    ...foe,
    hp,
    timerSec,
    startTraits,
    shiftAtHpPct: shifts ? foe.shiftAtHpPct : undefined,
    shiftTraits: shifts ? shiftTraits : undefined,
    shiftBanner: shifts
      ? (shiftTraits!.length >= 4 ? 'All 4 traits! Sets hit ×8!' : 'The traits changed!')
      : undefined,
  };
};
