/**
 * Summit Peak Big-Brain Mini-Challenges & Green + / Red − Crimson Dares Engine (Master Plan v3 §7.3 & §8).
 *
 * 100% pure, deterministic TypeScript — zero React imports, ZERO Counters/Parries, ZERO banned words.
 *
 * Hard Invariants:
 *  - All 8 Big-Brain Relics carry ZERO penalty on miss!
 *  - Safe Breathers (Rainbow for Color Waltz, 1-2-3 for Count Cadence, All-Different Shape for Shape Carousel)
 *    pause streaks without breaking them!
 *  - Echoes are 100% transparent (neither advance nor break); Full Wildcards & Hinted Sets NEVER advance
 *    Big-Brain / Hint-Earner streaks (Single-Trait Wildcards DO!).
 *  - Cross-floor streak persistence; 4 Hint-Earners cap Hints at LAB_MAX_HINTS = 5, overflowing into
 *    +25 coins & +10% damage all climb!
 *  - Standard difficulty exposes ONLY the 3 cozy non-trap Dares (0 Lethal Traps or Bombed Chests!).
 *  - Challenging & Big Brain expose all 6 Dares (guaranteed legal Set on armed Lethal Traps; Instant Defeat
 *    on solo miss; personal Co-Op cage instead of party wipe; 5s Sudden-Death clamp on Hourglass Hoard!).
 */
import { ITEM } from './itemNumbers';
import type { AttributeName, CharacterName } from '@/types';
import type { IconName } from '@/components/Icon';
import { LAB_BIG_BRAIN_CHALLENGES, LAB_CRIMSON_DARES, LAB_RELIC_MAP } from './catalog';
import {
  allValidSetsWithWilds,
  applyRetriggerStamp,
  classifyLabSetWithWilds,
  isCardUnmatchable,
  isDeckCardBuffEligible,
  type LabDeckState,
} from './deckEngine';
import { labDifficulty } from './difficulty';
import { HERO, LAB_MAX_HINTS } from './heroRules';
import { applyLabHeartDamage } from './enemyEngine';
import type {
  BigBrainChallengeDef,
  BigBrainChallengeId,
  CrimsonDareDef,
  CrimsonDareId,
  LabCard,
  LabDeckCard,
  LabDifficultyId,
  LabFightState,
  LabRunState,
} from './types';

export type ColorPatternKey = 'orange' | 'blue' | 'purple' | 'rainbow' | 'mixed';

/** Chest already waiting: a Dare chest pays the same fallback as any other chest (`+25¢`, `+20¢` per Treasure Map). */
export const dareChestFallbackCoins = (run: Pick<LabRunState, 'relics'>): number =>
  25 + run.relics.filter(id => id === 'treasure-map').length * 20;

const getColorPatternFromCards = (cards: readonly LabCard[]): ColorPatternKey => {
  if (cards.length !== 3) return 'mixed';
  const [a, b, c] = cards;
  if (a.color === b.color && b.color === c.color) {
    if (a.color === 'red') return 'orange';
    if (a.color === 'green') return 'blue';
    return 'purple';
  }
  if (a.color !== b.color && b.color !== c.color && a.color !== c.color) {
    return 'rainbow';
  }
  return 'mixed';
};

// ─── Constants & Types ───────────────────────────────────────────────────────

export const BIG_BRAIN_HINT_OVERFLOW_COINS = 25;
export const BIG_BRAIN_HINT_OVERFLOW_DMG_PCT = 10;

export const HOURGLASS_COST_MS = 15000;
export const HOURGLASS_SUDDEN_DEATH_FLOOR_MS = 5000;
export const HOURGLASS_CHEST_COUNT = 4;

export const BOMBED_CHEST_FUSE_CHAL_MS = 15000;
export const BOMBED_CHEST_FUSE_BB_MS = 13000;

export interface HintGrantResult {
  run: LabRunState;
  hintsGranted: number;
  overflowCount: number;
  overflowCoins: number;
  overflowDmgPct: number;
}

export interface BigBrainSetInfo {
  matchedCards: readonly LabCard[];
  activeAttributes: readonly AttributeName[];
  /** Number of differing traits among active traits (0..4). Optional — derived from cards if omitted. */
  differingTraitCount?: number;
  /** Optional inclusive `[min, max]` differing-trait range under the Generous Wild Law (for ambiguous `wildMask` Sets). */
  differingTraitRange?: readonly [number, number];
  isRainbow?: boolean;
  isAllUnique?: boolean;
  isAllDiffShapes?: boolean;
  isAllDiffNumbers?: boolean;
  allOrange?: boolean;
  allBlue?: boolean;
  allPurple?: boolean;
  allCircles?: boolean;
  allTriangles?: boolean;
  allBolts?: boolean;
  all1s?: boolean;
  all2s?: boolean;
  all3s?: boolean;
  isEcho?: boolean;
  hinted?: boolean;
  usedFullWild?: boolean;
  /** True when a single-trait wild (not a Full Wildcard) was used — counts honestly! */
  usedSingleTraitWild?: boolean;
  /** Set true on the killing Set of the floor so `clean_floor` completes immediately! */
  foeDefeated?: boolean;
  /** Optional explicit color pattern history carried across floors for `chameleon_crown`. */
  lastChameleonPattern?: ColorPatternKey | null;
}

export interface BigBrainCompletionReward {
  challengeId: BigBrainChallengeId;
  relicId: string;
  name: string;
  bonusDmgPct: number;
  bonusCritPct: number;
  replayTriggered: boolean;
  hintsGranted: number;
  overflowCoins: number;
  overflowDmgPct: number;
}

export interface BigBrainAdvanceResult {
  run: LabRunState;
  fight: LabFightState;
  completions: BigBrainCompletionReward[];
  breathersTriggered: BigBrainChallengeId[];
  replaysGranted: number;
  lastChameleonPattern: ColorPatternKey | null;
}

export interface BigBrainHudPip {
  id: BigBrainChallengeId;
  relicId: string;
  name: string;
  icon: IconName;
  accent: string;
  progress: number;
  target: number;
  earnsHint: boolean;
  nextLabel: string;
  breatherLabel?: string;
  pips: readonly ('filled' | 'next' | 'empty')[];
  status: 'active' | 'breather' | 'paused' | 'complete' | 'missed_floor';
}

// ─── Crimson Dare Runtime State & Result Contracts ───────────────────────────

export interface ActiveLethalTrap {
  dareId: 'guillotine_crown' | 'clockwork_snare';
  slot: number;
  cardId: string;
  armedAtMs: number;
  fuseMs: number;
  defusesRequired: number;
  defusesCompleted: number;
}

export interface ActiveBombedChest {
  slot: number;
  cardId: string;
  armedAtMs: number;
  fuseMs: number;
}

export interface LabCrimsonDareRuntimeState {
  /** Hourglass Hoard: tracks whether the first Cursed Chest match already happened (for 5s Sudden-Death clamp). */
  hourglassFirstMatchUsed: boolean;
  hourglassChestsMatched: number;
  /** Personal Co-Op sandbar ms remaining for Hourglass Hoard (does not drain party timer). */
  personalSandbarMs: number | null;
  /** Glass Vow: saved pre-floor Max Hearts & Hearts so they restore cleanly on the next Shop! */
  glassVowActiveThisFloor: boolean;
  glassVowSavedMaxHearts: number | null;
  glassVowSavedHearts: number | null;
  /** Baseline maxHearts right after Glass Vow activated (normally `2`) so post-vow +/-maxHearts deltas survive restore! */
  glassVowBaselineMaxHearts?: number | null;
  /** Explicit optional maxHearts delta accumulator during Glass Vow. */
  glassVowMaxHeartsDelta?: number;
  /** Tight-Box Vow: shrinks this floor's board to 6 cards (Cairn slot 4 stays safe!). */
  tightBoxActiveThisFloor: boolean;
  /** Active Bombed Chest (Challenging & Big Brain ONLY). */
  bombedChest: ActiveBombedChest | null;
  /** True only after this floor's Bombed Chest was actually matched/defused (reset every floor; separate from cumulative `treasuresEarned`). */
  bombedChestDefused?: boolean;
  /** Active Lethal Trap (Challenging & Big Brain ONLY; locks Hints while armed!). */
  lethalTrap: ActiveLethalTrap | null;
  /** Tracks which lethal dares were armed during this floor (for Turn-1 KO exact-price refund!). */
  armedLethalDares: CrimsonDareId[];
  /** Tracks which lethal dares were already defused this floor. */
  defusedLethalDares: CrimsonDareId[];
  /** Exact coins paid when activating each Lethal Dare (0 if free gift / Blood Shop -> Turn-1 refund pays exact price!). */
  lethalDarePaidPrices?: Partial<Record<CrimsonDareId, number>>;
  /** Last tick elapsed ms for pausing Bombed Chest & Lethal Trap fuses during `isChainPlaying`. */
  lastTickMs?: number;
  /** Pending Retrigger stamps earned from Clockwork Snare. */
  retriggerStampsEarned: number;
  /** Pending Treasure rewards earned from Hourglass Hoard / Bombed Chest. */
  treasuresEarned: number;
}

export interface DareActivationResult {
  ok: boolean;
  reason?: string;
  run: LabRunState;
  dareRuntime: LabCrimsonDareRuntimeState;
  coinsSpent: number;
}

export interface DareArmResult {
  armed: boolean;
  reason?: string;
  fight: LabFightState;
  dareRuntime: LabCrimsonDareRuntimeState;
  trapSlot: number | null;
}

export interface DareMatchResult {
  run: LabRunState;
  fight: LabFightState;
  dareRuntime: LabCrimsonDareRuntimeState;
  deckState?: LabDeckState;
  timeLostMs: number;
  suddenDeathClamped: boolean;
  heartsLost: number;
  shieldsBroken: number;
  treasuresGranted: number;
  trapsDefused: CrimsonDareId[];
  bonusDmgPctGranted: number;
  retriggerStampsGranted: number;
  armedNow: CrimsonDareId[];
}

export interface DareTickResult {
  run: LabRunState;
  fight: LabFightState;
  dareRuntime: LabCrimsonDareRuntimeState;
  heartsLost: number;
  shieldsBroken: number;
  instantDefeat: boolean;
  caged: boolean;
  expiredDare: CrimsonDareId | null;
  reason?: string;
}

export interface DareFloorClearResult {
  run: LabRunState;
  dareRuntime: LabCrimsonDareRuntimeState;
  refundedCoins: number;
  bonusDmgPctGranted: number;
  coinBonusPctActive: number;
  restoredMaxHearts: number | null;
}

// ─── Hint Cap & Overflow Helper (LAB_MAX_HINTS = 5) ──────────────────────────

/**
 * Grants Hints up to `LAB_MAX_HINTS = 5`.
 * Every Hint earned past `5/5` pays `+25 coins` AND `+10% damage all climb`!
 */
export const grantLabHintWithOverflow = (
  run: LabRunState,
  count = 1
): HintGrantResult => {
  const n = Math.max(0, Math.floor(count));
  const nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
  };
  let hintsGranted = 0;
  let overflowCount = 0;
  let overflowCoins = 0;
  let overflowDmgPct = 0;

  for (let i = 0; i < n; i++) {
    if (nextRun.hints < LAB_MAX_HINTS) {
      nextRun.hints += 1;
      hintsGranted += 1;
    } else {
      overflowCount += 1;
      overflowCoins += BIG_BRAIN_HINT_OVERFLOW_COINS;
      overflowDmgPct += BIG_BRAIN_HINT_OVERFLOW_DMG_PCT;
      nextRun.coins += BIG_BRAIN_HINT_OVERFLOW_COINS;
      nextRun.attrs.totalCoinsEarned += BIG_BRAIN_HINT_OVERFLOW_COINS;
      nextRun.attrs.bonusMatchDmgPct += BIG_BRAIN_HINT_OVERFLOW_DMG_PCT;
    }
  }

  return {
    run: nextRun,
    hintsGranted,
    overflowCount,
    overflowCoins,
    overflowDmgPct,
  };
};

// ─── Big-Brain Trait Inspection Helpers ──────────────────────────────────────

const CHALLENGE_BY_ID: ReadonlyMap<BigBrainChallengeId, BigBrainChallengeDef> = new Map(
  LAB_BIG_BRAIN_CHALLENGES.map(c => [c.id, c])
);

const deriveSetTraits = (info: BigBrainSetInfo) => {
  const cards = info.matchedCards;
  const attrs = info.activeAttributes;
  const has3 = cards.length === 3;

  const sameTrait = (k: 'color' | 'shape' | 'number' | 'shading'): boolean =>
    has3 && attrs.includes(k) && cards[0][k] === cards[1][k] && cards[1][k] === cards[2][k];
  const diffTrait = (k: 'color' | 'shape' | 'number' | 'shading'): boolean =>
    has3 &&
    attrs.includes(k) &&
    cards[0][k] !== cards[1][k] &&
    cards[1][k] !== cards[2][k] &&
    cards[0][k] !== cards[2][k];

  const isRainbow = info.isRainbow ?? diffTrait('color');
  const isAllDiffShapes = info.isAllDiffShapes ?? diffTrait('shape');
  const isAllDiffNumbers = info.isAllDiffNumbers ?? diffTrait('number');
  const isAllDiffShading = diffTrait('shading');

  let differingTraitCount = info.differingTraitCount;
  let differingTraitRange: readonly [number, number];
  if (info.differingTraitRange) {
    differingTraitRange = info.differingTraitRange;
    if (differingTraitCount === undefined) differingTraitCount = info.differingTraitRange[1];
  } else if (differingTraitCount === undefined && has3 && cards.some(c => Boolean(c.wildMask))) {
    const wc = classifyLabSetWithWilds(cards, attrs);
    const maxD =
      (wc.isRainbow ? 1 : 0) +
      (wc.isAllDiffShapes ? 1 : 0) +
      (wc.isAllDiffNumbers ? 1 : 0) +
      (wc.isAllDiffShading ? 1 : 0);
    const minD =
      (wc.isRainbow && !wc.allSameColor ? 1 : 0) +
      (wc.isAllDiffShapes && !wc.allSameShape ? 1 : 0) +
      (wc.isAllDiffNumbers && !wc.allSameNumber ? 1 : 0) +
      (wc.isAllDiffShading && !wc.allSameShading ? 1 : 0);
    differingTraitCount = maxD;
    differingTraitRange = [minD, maxD];
  } else {
    if (differingTraitCount === undefined) {
      differingTraitCount =
        (isRainbow ? 1 : 0) +
        (isAllDiffShapes ? 1 : 0) +
        (isAllDiffNumbers ? 1 : 0) +
        (isAllDiffShading ? 1 : 0);
    }
    differingTraitRange = [differingTraitCount, differingTraitCount];
  }

  const isAllUnique =
    info.isAllUnique ?? (attrs.length >= 2 && differingTraitCount >= attrs.length);

  const allOrange = info.allOrange ?? (sameTrait('color') && cards[0].color === 'red');
  const allBlue = info.allBlue ?? (sameTrait('color') && cards[0].color === 'green');
  const allPurple = info.allPurple ?? (sameTrait('color') && cards[0].color === 'purple');

  const allCircles = info.allCircles ?? (sameTrait('shape') && cards[0].shape === 'oval');
  const allTriangles = info.allTriangles ?? (sameTrait('shape') && cards[0].shape === 'diamond');
  const allBolts = info.allBolts ?? (sameTrait('shape') && cards[0].shape === 'squiggle');

  const all1s = info.all1s ?? (sameTrait('number') && cards[0].number === 1);
  const all2s = info.all2s ?? (sameTrait('number') && cards[0].number === 2);
  const all3s = info.all3s ?? (sameTrait('number') && cards[0].number === 3);

  let colorPattern: ColorPatternKey = 'mixed';
  if (isRainbow) colorPattern = 'rainbow';
  else if (allOrange) colorPattern = 'orange';
  else if (allBlue) colorPattern = 'blue';
  else if (allPurple) colorPattern = 'purple';
  else if (has3) colorPattern = getColorPatternFromCards(cards);

  return {
    differingTraitCount,
    differingTraitRange,
    isRainbow,
    isAllUnique,
    isAllDiffShapes,
    isAllDiffNumbers,
    allOrange,
    allBlue,
    allPurple,
    allCircles,
    allTriangles,
    allBolts,
    all1s,
    all2s,
    all3s,
    colorPattern,
  };
};

// ─── 8 Big-Brain Challenges Resolver (`advanceBigBrainChallenges`) ───────────

/**
 * Advances all owned Big-Brain Mini-Challenges on a resolved Set.
 *  - Zero penalty on miss!
 *  - Safe Breathers (`Rainbow`, `1-2-3`, `All-Different Shape`) pause without breaking streak!
 *  - Echoes are 100% transparent (neither advance nor break)!
 *  - Full Wildcards & Hinted Sets NEVER advance Big-Brain / Hint-Earner streaks!
 *  - Single-Trait Wildcards count honestly!
 *  - Persists streaks cross-floor on `run.challengeProgress` and mirrors onto `fight.challengeProgress`.
 */
export const advanceBigBrainChallenges = (
  run: LabRunState,
  fight: LabFightState,
  setInfo: BigBrainSetInfo
): BigBrainAdvanceResult => {
  let nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    challengeProgress: { ...(run.challengeProgress ?? {}) },
  };
  const nextFight: LabFightState = {
    ...fight,
    challengeProgress: { ...(fight.challengeProgress ?? run.challengeProgress ?? {}) },
  };

  const prevChameleon =
    setInfo.lastChameleonPattern ??
    (run as LabRunState & { lastChameleonPattern?: ColorPatternKey | null }).lastChameleonPattern ??
    null;
  const completions: BigBrainCompletionReward[] = [];
  const breathersTriggered: BigBrainChallengeId[] = [];
  let replaysGranted = 0;

  // Echoes are 100% transparent: neither advance nor break any Big-Brain streak!
  if (setInfo.isEcho) {
    return {
      run: nextRun,
      fight: nextFight,
      completions,
      breathersTriggered,
      replaysGranted,
      lastChameleonPattern: prevChameleon,
    };
  }

  const traits = deriveSetTraits(setInfo);
  const owned = new Set(nextRun.relics);
  const progress = nextRun.challengeProgress!;
  const blockedFromAdvancing = Boolean(setInfo.hinted || setInfo.usedFullWild);

  const setProg = (id: BigBrainChallengeId, val: number) => {
    progress[id] = val;
    nextFight.challengeProgress![id] = val;
  };
  const getProg = (id: BigBrainChallengeId): number => progress[id] ?? 0;

  const awardCompletion = (
    id: BigBrainChallengeId,
    opts: { dmgPct?: number; critPct?: number; replay?: boolean; replays?: number; hint?: boolean; hints?: number }
  ) => {
    const def = CHALLENGE_BY_ID.get(id)!;
    let hintsGranted = 0;
    let overflowCoins = 0;
    let overflowDmgPct = 0;
    if (opts.dmgPct) {
      nextRun.attrs.bonusMatchDmgPct += opts.dmgPct;
    }
    if (opts.critPct) {
      nextRun.attrs.bonusCritPct += opts.critPct;
    }
    const replayCount = opts.replays ?? (opts.replay ? 1 : 0);
    if (replayCount > 0) {
      replaysGranted += replayCount;
    }
    const hintCount = opts.hints ?? (opts.hint ? 1 : 0);
    if (hintCount > 0) {
      const h = grantLabHintWithOverflow(nextRun, hintCount);
      nextRun = { ...h.run, challengeProgress: progress };
      hintsGranted = h.hintsGranted;
      overflowCoins = h.overflowCoins;
      overflowDmgPct = h.overflowDmgPct;
    }
    completions.push({
      challengeId: id,
      relicId: def.relicId,
      name: def.name,
      bonusDmgPct: opts.dmgPct ?? 0,
      bonusCritPct: opts.critPct ?? 0,
      replayTriggered: replayCount > 0,
      hintsGranted,
      overflowCoins,
      overflowDmgPct,
    });
  };

  const activeColor = setInfo.activeAttributes.includes('color');
  const activeNumber = setInfo.activeAttributes.includes('number');
  const activeShape = setInfo.activeAttributes.includes('shape');
  const canAscend3 = setInfo.activeAttributes.length >= 3;

  // 1. Ascending Ladder: 1 -> 2 -> 3+ differing traits => +70% damage all climb (pauses when <3 traits active!)
  if (owned.has('ascending-ladder') && !blockedFromAdvancing && canAscend3) {
    const step = getProg('ascending_ladder');
    const [minDiff, maxDiff] = traits.differingTraitRange;
    const matchesNeeded = (target: number) =>
      target >= 3 ? maxDiff >= 3 : minDiff <= target && target <= maxDiff;
    const hitNext =
      (step === 0 && matchesNeeded(1)) ||
      (step === 1 && matchesNeeded(2)) ||
      (step === 2 && matchesNeeded(3));
    if (hitNext) {
      const next = step + 1;
      if (next >= 3) {
        setProg('ascending_ladder', 0);
        awardCompletion('ascending_ladder', { dmgPct: 70 });
      } else {
        setProg('ascending_ladder', next);
      }
    } else {
      // Zero penalty on miss; seamlessly restart at 1 if this Set satisfies step 0 (1 diff trait)
      setProg('ascending_ladder', matchesNeeded(1) ? 1 : 0);
    }
  }

  // 2. Color Waltz: Orange -> Blue -> Purple (check hitNext BEFORE breather so 1 target card + 2 single-trait Wilds advance!)
  if (owned.has('color-waltz') && !blockedFromAdvancing && activeColor) {
    const step = getProg('color_waltz');
    const hitNext =
      (step === 0 && traits.allOrange) ||
      (step === 1 && traits.allBlue) ||
      (step === 2 && traits.allPurple);
    if (hitNext) {
      const next = step + 1;
      if (next >= 3) {
        setProg('color_waltz', 0);
        awardCompletion('color_waltz', { dmgPct: 100 });
      } else {
        setProg('color_waltz', next);
      }
    } else if (traits.isRainbow) {
      breathersTriggered.push('color_waltz');
    } else {
      setProg('color_waltz', traits.allOrange ? 1 : 0);
    }
  }

  // 3. Count Cadence: All-1s -> All-2s -> All-3s (check hitNext BEFORE breather so single-trait Wilds advance!) => plays 3 times (+2 replays)!
  if (owned.has('count-cadence') && !blockedFromAdvancing && activeNumber) {
    const step = getProg('count_cadence');
    const hitNext =
      (step === 0 && traits.all1s) ||
      (step === 1 && traits.all2s) ||
      (step === 2 && traits.all3s);
    if (hitNext) {
      const next = step + 1;
      if (next >= 3) {
        setProg('count_cadence', 0);
        awardCompletion('count_cadence', { replays: 2 });
      } else {
        setProg('count_cadence', next);
      }
    } else if (traits.isAllDiffNumbers) {
      breathersTriggered.push('count_cadence');
    } else {
      setProg('count_cadence', traits.all1s ? 1 : 0);
    }
  }

  // 4. Shape Carousel: Circles -> Triangles -> Bolts (check hitNext BEFORE breather so single-trait Wilds advance!)
  if (owned.has('shape-carousel') && !blockedFromAdvancing && activeShape) {
    const step = getProg('shape_carousel');
    const hitNext =
      (step === 0 && traits.allCircles) ||
      (step === 1 && traits.allTriangles) ||
      (step === 2 && traits.allBolts);
    if (hitNext) {
      const next = step + 1;
      if (next >= 3) {
        setProg('shape_carousel', 0);
        awardCompletion('shape_carousel', { dmgPct: 35 });
      } else {
        setProg('shape_carousel', next);
      }
    } else if (traits.isAllDiffShapes) {
      breathersTriggered.push('shape_carousel');
    } else {
      setProg('shape_carousel', traits.allCircles ? 1 : 0);
    }
  }

  // 5. Five-Star Genius (Hint-Earner #1): all-different Sets in a row => a Hint and damage for the climb
  if (owned.has('five-star-genius') && !blockedFromAdvancing) {
    if (traits.isAllUnique) {
      const next = getProg('five_star_genius') + 1;
      if (next >= ITEM.fiveStar.inARow) {
        setProg('five_star_genius', 0);
        awardCompletion('five_star_genius', { dmgPct: ITEM.fiveStar.damagePct, hint: true });
      } else {
        setProg('five_star_genius', next);
      }
    } else {
      setProg('five_star_genius', 0);
    }
  }

  // 6. Clean Floor (Hint-Earner #2): 0 mistakes & 0 Hints all floor => +1 Hint & +20% damage all climb
  if (owned.has('clean-floor')) {
    const stillClean =
      nextFight.mistakes === 0 &&
      nextFight.hintsUsed === 0 &&
      !setInfo.hinted;
    if (setInfo.foeDefeated && stillClean) {
      setProg('clean_floor', 0);
      awardCompletion('clean_floor', { dmgPct: 30, hint: true });
    } else {
      setProg('clean_floor', stillClean ? 1 : 0);
    }
  }

  // 7. Chameleon Crown (Hint-Earner #3): Rainbow Matches in a row (pauses if color is inactive!)
  const nextChameleonPattern = prevChameleon;
  if (owned.has('chameleon-crown') && !blockedFromAdvancing && activeColor) {
    if (traits.isRainbow) {
      const next = getProg('chameleon_crown') + 1;
      if (next >= ITEM.chameleon.inARow) {
        setProg('chameleon_crown', 0);
        awardCompletion('chameleon_crown', { dmgPct: ITEM.chameleon.damagePct, hint: true });
      } else {
        setProg('chameleon_crown', next);
      }
    } else {
      setProg('chameleon_crown', 0);
    }
  }

  (nextRun as LabRunState & { lastChameleonPattern?: ColorPatternKey | null }).lastChameleonPattern =
    nextChameleonPattern;

  return {
    run: nextRun,
    fight: nextFight,
    completions,
    breathersTriggered,
    replaysGranted,
    lastChameleonPattern: nextChameleonPattern,
  };
};

// ─── Calm HUD Pip Display Helper (`getBigBrainHudPips`) ──────────────────────

const NEXT_STEP_LABELS: Readonly<Record<BigBrainChallengeId, readonly string[]>> = {
  ascending_ladder: ['1 different trait', '2 different traits', '3+ different traits'],
  color_waltz: ['All Orange', 'All Blue', 'All Purple'],
  count_cadence: ['All 1s', 'All 2s', 'All 3s'],
  shape_carousel: ['All Circles', 'All Triangles', 'All Bolts'],
  five_star_genius: ['All-Different'],
  clean_floor: ['No mistakes or Hints'],
  chameleon_crown: ['Rainbow Match'],
};

const BREATHER_LABELS: Readonly<Partial<Record<BigBrainChallengeId, string>>> = {
  color_waltz: 'Rainbow safe',
  count_cadence: '1-2-3 safe',
  shape_carousel: '3 different shapes safe',
};

/** Returns calm, steady HUD pip metadata for every owned Big-Brain Challenge relic. */
export const getBigBrainHudPips = (
  run: Pick<LabRunState, 'relics' | 'challengeProgress'>,
  fight?: (Pick<LabFightState, 'mistakes' | 'hintsUsed' | 'challengeProgress'> & Partial<Pick<LabFightState, 'activeAttributes' | 'simplifiedTrait'>>) | null
): BigBrainHudPip[] => {
  const owned = new Set(run.relics);
  const progressMap = fight?.challengeProgress ?? run.challengeProgress ?? {};
  const effectiveAttrs = fight?.activeAttributes
    ? fight.activeAttributes.filter(a => a !== fight.simplifiedTrait)
    : null;
  const out: BigBrainHudPip[] = [];

  for (const def of LAB_BIG_BRAIN_CHALLENGES) {
    if (!owned.has(def.relicId)) continue;
    const relic = LAB_RELIC_MAP.get(def.relicId);
    let progress = Math.max(0, Math.min(def.targetSteps, progressMap[def.id] ?? 0));
    let status: BigBrainHudPip['status'] = 'active';
    let pausedLabel: string | null = null;

    if (def.id === 'clean_floor' && fight) {
      const clean = fight.mistakes === 0 && fight.hintsUsed === 0;
      progress = clean ? 1 : 0;
      status = clean ? 'active' : 'missed_floor';
    } else if (progress >= def.targetSteps) {
      status = 'complete';
    } else if (effectiveAttrs) {
      if (def.id === 'ascending_ladder' && effectiveAttrs.length < 3) {
        status = 'paused';
        pausedLabel = 'Paused (needs 3+ traits)';
      } else if ((def.id === 'color_waltz' || def.id === 'chameleon_crown') && !effectiveAttrs.includes('color')) {
        status = 'paused';
        pausedLabel = 'Paused (Color is off)';
      } else if (def.id === 'count_cadence' && !effectiveAttrs.includes('number')) {
        status = 'paused';
        pausedLabel = 'Paused (Count is off)';
      } else if (def.id === 'shape_carousel' && !effectiveAttrs.includes('shape')) {
        status = 'paused';
        pausedLabel = 'Paused (Shape is off)';
      }
    }

    const labels = NEXT_STEP_LABELS[def.id];
    const nextLabel = pausedLabel ?? labels[Math.min(progress, labels.length - 1)] ?? def.ruleStamp;
    const pips: ('filled' | 'next' | 'empty')[] = [];
    for (let i = 0; i < def.targetSteps; i++) {
      if (i < progress) pips.push('filled');
      else if (i === progress && status === 'active') pips.push('next');
      else pips.push('empty');
    }

    out.push({
      id: def.id,
      relicId: def.relicId,
      name: def.name,
      icon: relic?.icon ?? 'lorc/flat-star',
      accent: relic?.accent ?? '#7C3AED',
      progress,
      target: def.targetSteps,
      earnsHint: def.earnsHint,
      nextLabel,
      breatherLabel: BREATHER_LABELS[def.id],
      pips,
      status,
    });
  }

  return out;
};

// ─── 6 Green + / Red − Crimson Dares Engine ──────────────────────────────────

export const createCrimsonDareRuntimeState = (): LabCrimsonDareRuntimeState => ({
  hourglassFirstMatchUsed: false,
  hourglassChestsMatched: 0,
  personalSandbarMs: null,
  glassVowActiveThisFloor: false,
  glassVowSavedMaxHearts: null,
  glassVowSavedHearts: null,
  glassVowBaselineMaxHearts: null,
  glassVowMaxHeartsDelta: 0,
  tightBoxActiveThisFloor: false,
  bombedChest: null,
  bombedChestDefused: false,
  lethalTrap: null,
  armedLethalDares: [],
  defusedLethalDares: [],
  lethalDarePaidPrices: {},
  lastTickMs: 0,
  retriggerStampsEarned: 0,
  treasuresEarned: 0,
});

/**
 * Returns available Crimson Dares for this run & difficulty.
 * HARD INVARIANT: Standard ALWAYS returns ONLY the 3 cozy non-trap Dares
 * (`hourglass_hoard`, `glass_vow`, `tight_box_vow`) — ZERO Lethal Traps or Bombed Chests!
 * Challenging & Big Brain return all 6 Dares (respecting `excludedFloors`, e.g., Glass Vow excluded on Shop 5).
 */
export const getAvailableCrimsonDares = (
  run: Pick<LabRunState, 'floor' | 'activeDares'> | null | undefined,
  difficulty: LabDifficultyId = 'standard',
  opts?: { shopFloor?: number; includeAlreadyActive?: boolean }
): CrimsonDareDef[] => {
  const diff = labDifficulty(difficulty);
  const floor = opts?.shopFloor ?? run?.floor ?? 2;
  const active = new Set(run?.activeDares ?? []);

  return LAB_CRIMSON_DARES.filter(dare => {
    // HARD INVARIANT: 0 trap Dares on Standard!
    if (!diff.trapsEnabled && (dare.isTrap || dare.minDifficulty !== 'standard')) {
      return false;
    }
    if (dare.excludedFloors?.includes(floor)) {
      return false;
    }
    if (!opts?.includeAlreadyActive && active.has(dare.id)) {
      return false;
    }
    return true;
  });
};

/** True when player is allowed to spend a Hint (locked while an armed Lethal Trap is ticking!). */
export const canUseHintWithDare = (dareRuntime: LabCrimsonDareRuntimeState | null | undefined): boolean =>
  !dareRuntime?.lethalTrap;

/** Trait-scaled Lethal Trap fuse duration (Chal 14/18/24s · BB 12/16/21s · Sloth +4s). */
export const getLethalTrapFuseMs = (
  activeTraitCount: number,
  difficulty: LabDifficultyId,
  heroId?: CharacterName | null
): number => {
  const isBB = labDifficulty(difficulty).id === 'big_brain';
  const traits = Math.max(2, Math.min(4, Math.floor(activeTraitCount)));
  let sec = isBB
    ? traits <= 2 ? 12 : traits === 3 ? 16 : 21
    : traits <= 2 ? 14 : traits === 3 ? 18 : 24;
  if (heroId === 'Sleepy Sloth') {
    sec += HERO.slothStallBufferMs / 1000;
  }
  return sec * 1000;
};

/** Activates a Crimson Dare in the Shop, enforcing Standard 0-trap gate and coin cost. */
export const activateCrimsonDare = (
  run: LabRunState,
  dareId: CrimsonDareId,
  difficulty: LabDifficultyId = 'standard',
  existingRuntime?: LabCrimsonDareRuntimeState,
  opts?: { priceOverride?: number }
): DareActivationResult => {
  const diff = labDifficulty(difficulty);
  const dare = LAB_CRIMSON_DARES.find(d => d.id === dareId);
  const rt = existingRuntime ? { ...existingRuntime } : createCrimsonDareRuntimeState();

  if (!dare) {
    return { ok: false, reason: 'Unknown Crimson Dare.', run, dareRuntime: rt, coinsSpent: 0 };
  }
  if (!diff.trapsEnabled && (dare.isTrap || dare.minDifficulty !== 'standard')) {
    return {
      ok: false,
      reason: 'Trap Crimson Dares are disabled on Standard difficulty.',
      run,
      dareRuntime: rt,
      coinsSpent: 0,
    };
  }
  if (dare.excludedFloors?.includes(run.floor)) {
    return {
      ok: false,
      reason: `${dare.name} is not offered on Floor ${run.floor}.`,
      run,
      dareRuntime: rt,
      coinsSpent: 0,
    };
  }
  const effectivePrice = opts?.priceOverride !== undefined ? Math.max(0, opts.priceOverride) : dare.price;
  if (run.coins < effectivePrice) {
    return { ok: false, reason: 'Not enough coins for this Dare.', run, dareRuntime: rt, coinsSpent: 0 };
  }

  const nextRun: LabRunState = {
    ...run,
    coins: run.coins - effectivePrice,
    activeDares: [...new Set([...(run.activeDares ?? []), dareId])],
    deck: run.deck ? run.deck.map(c => ({ ...c })) : undefined,
  };

  if (dareId === 'hourglass_hoard' && nextRun.deck) {
    const isBaseEligible = (c: LabDeckCard): boolean =>
      !c.isCursedChest &&
      !c.isBombedChest &&
      c.material !== 'steel' &&
      !c.isTrapSpike &&
      !c.isChrysalis;
    const isDeckSticky = (c: LabDeckCard): boolean =>
      Boolean((c.stickyCharges ?? 0) > 0 || c.stamps?.includes('sticky'));
    const nonStickyIdxs: number[] = [];
    const stickyFallbackIdxs: number[] = [];
    for (let i = 0; i < nextRun.deck.length; i++) {
      const c = nextRun.deck[i];
      if (!isBaseEligible(c)) continue;
      if (isDeckSticky(c)) stickyFallbackIdxs.push(i);
      else nonStickyIdxs.push(i);
    }
    const chosen = [...nonStickyIdxs, ...stickyFallbackIdxs].slice(0, HOURGLASS_CHEST_COUNT);
    for (const idx of chosen) {
      const card = nextRun.deck[idx];
      card.isCursedChest = true;
      if (card.stickyCharges !== undefined) delete card.stickyCharges;
      if (card.stamps?.includes('sticky')) {
        const stripped = card.stamps.filter(s => s !== 'sticky');
        card.stamps = stripped.length > 0 ? stripped : undefined;
      }
    }
  } else if (dareId === 'glass_vow') {
    rt.glassVowActiveThisFloor = true;
    rt.glassVowSavedMaxHearts = nextRun.maxHearts;
    rt.glassVowSavedHearts = nextRun.hearts;
    rt.glassVowBaselineMaxHearts = 2;
    rt.glassVowMaxHeartsDelta = 0;
    nextRun.maxHearts = 2;
    nextRun.hearts = Math.min(nextRun.hearts, 2);
  } else if (dareId === 'tight_box_vow') {
    rt.tightBoxActiveThisFloor = true;
  } else if (dareId === 'guillotine_crown' || dareId === 'clockwork_snare') {
    rt.lethalDarePaidPrices = {
      ...(rt.lethalDarePaidPrices ?? {}),
      [dareId]: effectivePrice,
    };
  }

  return {
    ok: true,
    run: nextRun,
    dareRuntime: rt,
    coinsSpent: effectivePrice,
  };
};

const isStrictDareTrapExcluded = (c: LabCard | undefined): boolean =>
  Boolean(
    !c ||
      isCardUnmatchable(c) ||
      c.goldenEgg ||
      c.orchardKind ||
      c.chest ||
      c.isTrapBomb ||
      c.isTrapSpike ||
      c.isBombedChest ||
      c.isCursedChest ||
      c.isBrainCard
  );

/** Picks a solvable non-hazard/non-Orchard/non-Brain slot for a Dare trap, preferring clean unlinked slots before saturated fallbacks. */
const pickDareTrapSlot = (
  fight: LabFightState,
  solvableSlots: ReadonlySet<number>,
  rng: () => number
): number | null => {
  const linkedSlotSet = new Set<number>();
  for (const conn of fight.connections ?? []) {
    linkedSlotSet.add(conn.positionA);
    linkedSlotSet.add(conn.positionB);
  }
  const eligible: number[] = [];
  for (let i = 0; i < fight.board.length; i++) {
    const c = fight.board[i];
    if (isStrictDareTrapExcluded(c) || !solvableSlots.has(i)) continue;
    eligible.push(i);
  }
  if (eligible.length === 0) return null;

  const isSticky = (c: LabCard): boolean =>
    Boolean((c.stickyCharges ?? c.health ?? 1) > 1 || c.stickyCharges === 1 || c.stamps?.includes('sticky'));
  const isClean = (i: number): boolean => {
    const c = fight.board[i];
    return (
      !linkedSlotSet.has(i) &&
      !c.stamps?.length &&
      !c.isMirrorSplitter &&
      !c.bounty &&
      !c.marked &&
      !c.magnet &&
      !c.isGoldenBall &&
      i !== fight.hiddenChestSlot &&
      !isSticky(c)
    );
  };
  const isCleanExceptSticky = (i: number): boolean => {
    const c = fight.board[i];
    return (
      !linkedSlotSet.has(i) &&
      !c.stamps?.some(s => s !== 'sticky') &&
      !c.isMirrorSplitter &&
      !c.bounty &&
      !c.marked &&
      !c.magnet &&
      !c.isGoldenBall &&
      i !== fight.hiddenChestSlot
    );
  };
  const isUnlinkedNonToy = (i: number): boolean => {
    const c = fight.board[i];
    return !linkedSlotSet.has(i) && !c.bounty && !c.isGoldenBall && i !== fight.hiddenChestSlot;
  };

  const cleanPool = eligible.filter(isClean);
  let pool = cleanPool;
  if (pool.length === 0) {
    const stickyOnlyPool = eligible.filter(isCleanExceptSticky);
    pool = stickyOnlyPool.length > 0 ? stickyOnlyPool : eligible.filter(isUnlinkedNonToy);
  }
  if (pool.length === 0) pool = eligible;
  return pool[Math.floor(rng() * pool.length) % pool.length];
};

/**
 * Arms a Bombed Chest (`bombed_chest`) onto a guaranteed solvable non-Orchard Class M slot.
 * Stamps `isBombedChest: true, isTrapBomb: true` (NEVER `chest: 15`, so Orchard / Greedy Chest stays separate!).
 * Strictly blocked on Standard difficulty.
 */
export const armBombedChestDare = (
  fight: LabFightState,
  difficulty: LabDifficultyId,
  rng: () => number = () => 0.5,
  heroId?: CharacterName | null,
  existingRuntime?: LabCrimsonDareRuntimeState,
  elapsedMs?: number
): DareArmResult => {
  const diff = labDifficulty(difficulty);
  const rt: LabCrimsonDareRuntimeState = existingRuntime
    ? {
        ...existingRuntime,
        armedLethalDares: [...existingRuntime.armedLethalDares],
        defusedLethalDares: [...existingRuntime.defusedLethalDares],
        lethalDarePaidPrices: existingRuntime.lethalDarePaidPrices
          ? { ...existingRuntime.lethalDarePaidPrices }
          : undefined,
      }
    : createCrimsonDareRuntimeState();

  if (!diff.trapsEnabled) {
    return {
      armed: false,
      reason: 'Bombed Chest never arms on Standard difficulty.',
      fight,
      dareRuntime: rt,
      trapSlot: null,
    };
  }

  const sets = allValidSetsWithWilds(fight.board, fight.activeAttributes, {
    simplifiedTrait: fight.simplifiedTrait ?? null,
  });
  if (sets.length === 0) {
    return { armed: false, reason: 'No legal Match on board for Bombed Chest.', fight, dareRuntime: rt, trapSlot: null };
  }
  const solvableSlots = new Set<number>();
  for (const s of sets) {
    solvableSlots.add(s[0]);
    solvableSlots.add(s[1]);
    solvableSlots.add(s[2]);
  }
  const slot = pickDareTrapSlot(fight, solvableSlots, rng);
  if (slot === null) {
    return { armed: false, reason: 'No eligible solvable card.', fight, dareRuntime: rt, trapSlot: null };
  }

  const board = fight.board.map((c, i) =>
    i === slot ? { ...c, isBombedChest: true, isTrapBomb: true } : { ...c }
  );
  const baseFuse = diff.id === 'big_brain' ? BOMBED_CHEST_FUSE_BB_MS : BOMBED_CHEST_FUSE_CHAL_MS;
  const slothBonus = heroId === 'Sleepy Sloth' ? HERO.slothStallBufferMs : 0;

  rt.bombedChest = {
    slot,
    cardId: board[slot].id,
    armedAtMs: elapsedMs ?? fight.elapsedMs,
    fuseMs: baseFuse + slothBonus,
  };
  const activeTrapSlots = [...new Set([...(fight.activeTrapSlots ?? []), slot])];
  return {
    armed: true,
    fight: { ...fight, board, activeTrapSlots },
    dareRuntime: rt,
    trapSlot: slot,
  };
};

/**
 * Arms a Lethal Dare Trap (`guillotine_crown` or `clockwork_snare`) onto a card guaranteed
 * to belong to at least 1 legal Set on the live board (respecting single-trait & full wilds)!
 * Strictly blocked on Standard difficulty (returns `armed: false`).
 */
export const armLethalDareTrap = (
  fight: LabFightState,
  dareId: 'guillotine_crown' | 'clockwork_snare',
  difficulty: LabDifficultyId,
  rng: () => number = () => 0.5,
  heroId?: CharacterName | null,
  existingRuntime?: LabCrimsonDareRuntimeState,
  elapsedMs?: number
): DareArmResult => {
  const diff = labDifficulty(difficulty);
  const rt: LabCrimsonDareRuntimeState = existingRuntime
    ? {
        ...existingRuntime,
        armedLethalDares: [...existingRuntime.armedLethalDares],
        defusedLethalDares: [...existingRuntime.defusedLethalDares],
        lethalDarePaidPrices: existingRuntime.lethalDarePaidPrices
          ? { ...existingRuntime.lethalDarePaidPrices }
          : undefined,
      }
    : createCrimsonDareRuntimeState();

  if (!diff.trapsEnabled) {
    return {
      armed: false,
      reason: 'Lethal Traps never arm on Standard difficulty.',
      fight,
      dareRuntime: rt,
      trapSlot: null,
    };
  }

  // Find cards that participate in at least 1 guaranteed legal Set (wild- & simplifiedTrait-aware!).
  const sets = allValidSetsWithWilds(fight.board, fight.activeAttributes, {
    simplifiedTrait: fight.simplifiedTrait ?? null,
  });
  if (sets.length === 0) {
    return {
      armed: false,
      reason: 'No legal Match on board to anchor Lethal Trap.',
      fight,
      dareRuntime: rt,
      trapSlot: null,
    };
  }

  const solvableSlots = new Set<number>();
  for (const s of sets) {
    solvableSlots.add(s[0]);
    solvableSlots.add(s[1]);
    solvableSlots.add(s[2]);
  }

  const slot = pickDareTrapSlot(fight, solvableSlots, rng);
  if (slot === null) {
    return { armed: false, reason: 'No eligible solvable card.', fight, dareRuntime: rt, trapSlot: null };
  }

  const board = fight.board.map((c, i) => (i === slot ? { ...c, isTrapBomb: true } : { ...c }));
  const fuseMs = getLethalTrapFuseMs(fight.activeAttributes.length, diff.id, heroId);
  const defusesRequired = diff.id === 'big_brain' ? 2 : 1;

  rt.lethalTrap = {
    dareId,
    slot,
    cardId: board[slot].id,
    armedAtMs: elapsedMs ?? fight.elapsedMs,
    fuseMs,
    defusesRequired,
    defusesCompleted: 0,
  };
  if (!rt.armedLethalDares.includes(dareId)) {
    rt.armedLethalDares.push(dareId);
  }

  const activeTrapSlots = [...new Set([...(fight.activeTrapSlots ?? []), slot])];
  return {
    armed: true,
    fight: { ...fight, board, activeTrapSlots },
    dareRuntime: rt,
    trapSlot: slot,
  };
};

/** Helper syncing Clockwork Snare Retrigger stamps onto `deck`, `drawPile`, and `discardPile` cleanly. */
export const applyClockworkSnareRetriggersToDeckState = (
  deckState: LabDeckState,
  count: number
): LabDeckState => {
  let remaining = Math.max(0, Math.floor(count));
  if (remaining === 0 || deckState.deck.length === 0) return deckState;
  const updatedById = new Map<string, LabDeckState['deck'][number]>();
  const nextDeck = [...deckState.deck];
  // Pass 1: prefer clean buff-eligible non-Dare-chest cards so Hourglass Hoard Cursed Chests at deck[0..3] aren't prioritized.
  // Pass 2: allow remaining buff-eligible cards (still enforcing `isDeckCardBuffEligible`: never Steel or Spike Traps!).
  for (let pass = 0; pass < 2 && remaining > 0; pass++) {
    for (let i = 0; i < nextDeck.length && remaining > 0; i++) {
      const c = nextDeck[i];
      if (!isDeckCardBuffEligible(c) || (c.retriggerCount ?? 0) >= 2) continue;
      if (pass === 0 && (c.isCursedChest || c.isBombedChest)) continue;
      if (pass === 1 && updatedById.has(c.id)) continue;
      const stamped = applyRetriggerStamp(c, 1);
      if (stamped.applied > 0) {
        remaining -= 1;
        nextDeck[i] = stamped.card;
        updatedById.set(stamped.card.id, stamped.card);
      }
    }
  }
  if (updatedById.size === 0) return deckState;
  return {
    ...deckState,
    deck: nextDeck,
    drawPile: deckState.drawPile.map(c => updatedById.get(c.id) ?? c),
    discardPile: deckState.discardPile.map(c => updatedById.get(c.id) ?? c),
  };
};

/**
 * Resolves Crimson Dare interactions when a player matches a Set:
 *  - Hourglass Hoard: Cursed Chest costs 15s (first match clamps cleanly to 5s Sudden-Death floor!; Co-Op uses personal sandbar).
 *  - Bombed Chest: matching ticking Chest pays Treasure and costs 1 heart (Shield blocks!).
 *  - Guillotine Crown / Clockwork Snare: matching the trapped card defuses it (grants +50%/+70% climb dmg or +3/+4 Retriggers!).
 *  - Arms pending Lethal Traps cleanly after Set 1 (if foe still alive & Chal/BB!).
 */
export const resolveCrimsonDareOnMatch = (
  run: LabRunState,
  fight: LabFightState,
  dareRuntime: LabCrimsonDareRuntimeState,
  matchCtx: {
    matchedSlots: readonly number[];
    matchedCards: readonly LabCard[];
    isEcho?: boolean;
    foeDefeated?: boolean;
    heroId?: CharacterName | null;
  },
  difficulty: LabDifficultyId = 'standard',
  rng: () => number = () => 0.5,
  opts?: { coopMode?: boolean; deckState?: LabDeckState }
): DareMatchResult => {
  const diff = labDifficulty(difficulty);
  let nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    ...(run.deck ? { deck: run.deck.map(c => ({ ...c })) } : null),
  };
  let nextFight: LabFightState = { ...fight, board: fight.board.map(c => ({ ...c })) };
  let nextDeckState: LabDeckState | undefined = opts?.deckState;
  let rt: LabCrimsonDareRuntimeState = {
    ...dareRuntime,
    armedLethalDares: [...dareRuntime.armedLethalDares],
    defusedLethalDares: [...dareRuntime.defusedLethalDares],
    lethalDarePaidPrices: dareRuntime.lethalDarePaidPrices
      ? { ...dareRuntime.lethalDarePaidPrices }
      : undefined,
    lethalTrap: dareRuntime.lethalTrap ? { ...dareRuntime.lethalTrap } : null,
    bombedChest: dareRuntime.bombedChest ? { ...dareRuntime.bombedChest } : null,
  };

  let timeLostMs = 0;
  let suddenDeathClamped = false;
  let heartsLost = 0;
  let shieldsBroken = 0;
  let treasuresGranted = 0;
  const trapsDefused: CrimsonDareId[] = [];
  let bonusDmgPctGranted = 0;
  let retriggerStampsGranted = 0;
  const armedNow: CrimsonDareId[] = [];

  if (matchCtx.isEcho) {
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      ...(nextDeckState ? { deckState: nextDeckState } : null),
      timeLostMs,
      suddenDeathClamped,
      heartsLost,
      shieldsBroken,
      treasuresGranted,
      trapsDefused,
      bonusDmgPctGranted,
      retriggerStampsGranted,
      armedNow,
    };
  }

  const activeDares = new Set(nextRun.activeDares ?? []);

  // 1. Hourglass Hoard: matched Cursed Chest ONLY (`c.isCursedChest`, NEVER `c.chest` / `greedy-chest`!)
  // Clears `isCursedChest` on match; if `pendingTreasure` is already occupied, awards +25¢ fallback instead of draining 15s for 0 reward!
  if (activeDares.has('hourglass_hoard')) {
    const matchedCursedCards = matchCtx.matchedCards.filter(c => Boolean(c.isCursedChest));
    let treasureSlotAvailable = !nextRun.pendingTreasure;
    for (const cursedCard of matchedCursedCards) {
      // Clear `isCursedChest` on live board & canonical deck so each of the 4 Cursed Chests opens once!
      const liveIdx = nextFight.board.findIndex(c => c.id === cursedCard.id);
      if (liveIdx >= 0 && nextFight.board[liveIdx].isCursedChest) {
        nextFight.board[liveIdx] = { ...nextFight.board[liveIdx], isCursedChest: false };
      }
      const deckId = cursedCard.deckCardId;
      if (deckId && nextRun.deck) {
        const dIdx = nextRun.deck.findIndex(dc => dc.id === deckId);
        if (dIdx >= 0 && nextRun.deck[dIdx].isCursedChest) {
          nextRun.deck[dIdx] = { ...nextRun.deck[dIdx], isCursedChest: false };
        }
      }
      if (deckId && nextDeckState) {
        const clearCursed = <T extends { id: string; isCursedChest?: boolean }>(c: T): T =>
          c.id === deckId && c.isCursedChest ? { ...c, isCursedChest: false } : c;
        nextDeckState = {
          ...nextDeckState,
          deck: nextDeckState.deck.map(clearCursed),
          drawPile: nextDeckState.drawPile.map(clearCursed),
          discardPile: nextDeckState.discardPile.map(clearCursed),
        };
      }

      rt.hourglassChestsMatched += 1;
      if (!treasureSlotAvailable) {
        // Pending Treasure Chest already waiting: pay the chest fallback (+25¢, +20¢ per Treasure Map) and do NOT drain 15s for 0 reward!
        const fallbackCoins = dareChestFallbackCoins(nextRun);
        nextRun.coins += fallbackCoins;
        nextRun.attrs.totalCoinsEarned += fallbackCoins;
        continue;
      }

      treasureSlotAvailable = false;
      treasuresGranted += 1;
      rt.treasuresEarned += 1;
      if (opts?.coopMode) {
        const curPersonal = rt.personalSandbarMs ?? nextFight.timeLeftMs;
        const after = curPersonal - HOURGLASS_COST_MS;
        if (!rt.hourglassFirstMatchUsed && after < HOURGLASS_SUDDEN_DEATH_FLOOR_MS) {
          rt.personalSandbarMs = HOURGLASS_SUDDEN_DEATH_FLOOR_MS;
          suddenDeathClamped = true;
          timeLostMs += Math.max(0, curPersonal - HOURGLASS_SUDDEN_DEATH_FLOOR_MS);
        } else {
          rt.personalSandbarMs = Math.max(0, after);
          timeLostMs += Math.min(curPersonal, HOURGLASS_COST_MS);
        }
        rt.hourglassFirstMatchUsed = true;
      } else {
        const before = nextFight.timeLeftMs;
        const rawAfter = before - HOURGLASS_COST_MS;
        if (!rt.hourglassFirstMatchUsed && rawAfter < HOURGLASS_SUDDEN_DEATH_FLOOR_MS) {
          nextFight.timeLeftMs = HOURGLASS_SUDDEN_DEATH_FLOOR_MS;
          suddenDeathClamped = true;
          timeLostMs += Math.max(0, before - HOURGLASS_SUDDEN_DEATH_FLOOR_MS);
        } else {
          nextFight.timeLeftMs = Math.max(0, rawAfter);
          timeLostMs += Math.min(before, HOURGLASS_COST_MS);
        }
        rt.hourglassFirstMatchUsed = true;
      }
    }
    // Clear `'hourglass_hoard'` from `activeDares` once 0 Cursed Chests remain in deck & board!
    const hasRemainingCursedChest =
      nextFight.board.some(c => Boolean(c.isCursedChest)) ||
      Boolean(nextRun.deck?.some(c => Boolean(c.isCursedChest))) ||
      Boolean(
        nextDeckState &&
          (nextDeckState.deck.some(c => Boolean(c.isCursedChest)) ||
            nextDeckState.drawPile.some(c => Boolean(c.isCursedChest)) ||
            nextDeckState.discardPile.some(c => Boolean(c.isCursedChest)))
      );
    if (matchedCursedCards.length > 0 && !hasRemainingCursedChest) {
      nextRun.activeDares = (nextRun.activeDares ?? []).filter(id => id !== 'hourglass_hoard');
    }
  }

  // 2. Bombed Chest (Challenging/BB ONLY): matching ticking Chest grants Treasure, costs 1 heart (Shield blocks!)
  if (diff.trapsEnabled && rt.bombedChest) {
    const chestRef = rt.bombedChest;
    const matchedChest =
      matchCtx.matchedSlots.includes(chestRef.slot) ||
      matchCtx.matchedCards.some(c => c.id === chestRef.cardId || Boolean(c.isBombedChest));
    if (matchedChest) {
      const liveSlot = nextFight.board.findIndex(c => c.id === chestRef.cardId);
      const slotCard = nextFight.board[chestRef.slot];
      const slotMatchesRef = Boolean(
        slotCard &&
          (slotCard.id === chestRef.cardId || matchCtx.matchedCards.some(mc => mc.id === slotCard.id))
      );
      const clearIdx = liveSlot >= 0 ? liveSlot : slotMatchesRef ? chestRef.slot : -1;
      if (clearIdx >= 0 && nextFight.board[clearIdx]) {
        nextFight.board[clearIdx] = {
          ...nextFight.board[clearIdx],
          isTrapBomb: false,
          isBombedChest: false,
        };
      }
      rt.bombedChest = null;
      rt.bombedChestDefused = true;
      if (nextRun.pendingTreasure || treasuresGranted > 0) {
        // Pending Treasure Chest already waiting: disarm cleanly and pay the chest fallback instead of draining 1 heart for 0 reward!
        const fallbackCoins = dareChestFallbackCoins(nextRun);
        nextRun.coins += fallbackCoins;
        nextRun.attrs.totalCoinsEarned += fallbackCoins;
      } else {
        treasuresGranted += 1;
        rt.treasuresEarned += 1;
        const hit = applyLabHeartDamage(nextFight, 1, {
          run: nextRun,
          coopMode: opts?.coopMode,
          source: 'bombed_chest',
        });
        nextFight = hit.fight;
        nextRun = hit.run ?? nextRun;
        heartsLost += hit.heartsLost;
        shieldsBroken += hit.shieldsBroken;
      }
    }
  }

  // 3. Defuse armed Lethal Trap (Guillotine Crown / Clockwork Snare — Challenging/BB ONLY!)
  if (diff.trapsEnabled && rt.lethalTrap) {
    const trap = rt.lethalTrap;
    const matchedTrap =
      matchCtx.matchedSlots.includes(trap.slot) ||
      matchCtx.matchedCards.some(c => c.id === trap.cardId);
    if (matchedTrap) {
      const liveSlot = nextFight.board.findIndex(c => c.id === trap.cardId);
      const slotCard = nextFight.board[trap.slot];
      const slotMatchesRef = Boolean(
        slotCard &&
          (slotCard.id === trap.cardId || matchCtx.matchedCards.some(mc => mc.id === slotCard.id))
      );
      const clearIdx = liveSlot >= 0 ? liveSlot : slotMatchesRef ? trap.slot : -1;
      if (clearIdx >= 0 && nextFight.board[clearIdx]) {
        nextFight.board[clearIdx] = { ...nextFight.board[clearIdx], isTrapBomb: false };
      }
      trap.defusesCompleted += 1;
      if (trap.defusesCompleted >= trap.defusesRequired) {
        const isBB = diff.id === 'big_brain';
        rt.lethalTrap = null;
        rt.defusedLethalDares.push(trap.dareId);
        trapsDefused.push(trap.dareId);
        if (trap.dareId === 'guillotine_crown') {
          // Big Brain Twin-Snare: 2 sequential defuses grant boosted +45% (Challenging: +30%)
          const dmgPct = isBB ? 45 : 30;
          nextRun.attrs.bonusMatchDmgPct += dmgPct;
          bonusDmgPctGranted += dmgPct;
        } else if (trap.dareId === 'clockwork_snare') {
          const stamps = isBB ? 4 : 3;
          rt.retriggerStampsEarned += stamps;
          retriggerStampsGranted += stamps;
          if (nextDeckState) {
            nextDeckState = applyClockworkSnareRetriggersToDeckState(nextDeckState, stamps);
            nextRun.deck = nextDeckState.deck;
          }
        }
      } else {
        // Big Brain Twin-Snare: immediately re-arm 2nd sequential trap ONLY while the foe is still alive!
        const canRearm = !matchCtx.foeDefeated && nextFight.foeHp > 0;
        const rearmed = canRearm
          ? armLethalDareTrap(
              nextFight,
              trap.dareId,
              diff.id,
              rng,
              matchCtx.heroId,
              rt,
              nextFight.elapsedMs
            )
          : null;
        if (rearmed?.armed && rearmed.dareRuntime.lethalTrap) {
          rearmed.dareRuntime.lethalTrap.defusesCompleted = trap.defusesCompleted;
          nextFight = rearmed.fight;
          rt = rearmed.dareRuntime;
          armedNow.push(trap.dareId);
        } else {
          // Foe already defeated or board cannot safely arm Trap #2: settle cleanly & award the earned defusal reward!
          const isBB = diff.id === 'big_brain';
          rt.lethalTrap = null;
          rt.defusedLethalDares.push(trap.dareId);
          trapsDefused.push(trap.dareId);
          if (trap.dareId === 'guillotine_crown') {
            const dmgPct = isBB ? 45 : 30;
            nextRun.attrs.bonusMatchDmgPct += dmgPct;
            bonusDmgPctGranted += dmgPct;
          } else if (trap.dareId === 'clockwork_snare') {
            const stamps = isBB ? 4 : 3;
            rt.retriggerStampsEarned += stamps;
            retriggerStampsGranted += stamps;
            if (nextDeckState) {
              nextDeckState = applyClockworkSnareRetriggersToDeckState(nextDeckState, stamps);
              nextRun.deck = nextDeckState.deck;
            }
          }
        }
      }
    }
  }

  // 4. Arm pending Lethal Traps cleanly after Set 1 (if foe still alive & Chal/BB!)
  if (
    diff.trapsEnabled &&
    !matchCtx.foeDefeated &&
    nextFight.foeHp > 0 &&
    nextFight.matches >= 1 &&
    !rt.lethalTrap
  ) {
    const lethalIds: ('guillotine_crown' | 'clockwork_snare')[] = [
      'guillotine_crown',
      'clockwork_snare',
    ];
    for (const lid of lethalIds) {
      if (activeDares.has(lid) && !rt.armedLethalDares.includes(lid)) {
        const arm = armLethalDareTrap(
          nextFight,
          lid,
          diff.id,
          rng,
          matchCtx.heroId,
          rt,
          nextFight.elapsedMs
        );
        if (arm.armed) {
          nextFight = arm.fight;
          rt = arm.dareRuntime;
          armedNow.push(lid);
          break; // Arm one Lethal Trap at a time!
        }
      }
    }
  }

  nextFight.activeTrapSlots = nextFight.board
    .map((c, i) => (c.isTrapBomb || c.isTrapSpike || c.isBombedChest ? i : -1))
    .filter(i => i >= 0);

  return {
    run: nextRun,
    fight: nextFight,
    dareRuntime: rt,
    ...(nextDeckState ? { deckState: nextDeckState } : null),
    timeLostMs,
    suddenDeathClamped,
    heartsLost,
    shieldsBroken,
    treasuresGranted,
    trapsDefused,
    bonusDmgPctGranted,
    retriggerStampsGranted,
    armedNow,
  };
};

/**
 * Ticks active Crimson Dare trap timers (Challenging & Big Brain ONLY) and Co-Op Hourglass Hoard personal sandbar.
 *  - Shifts `armedAtMs += dtMs` during `isChainPlaying` so chain animations NEVER expire traps!
 *  - Missing a Lethal Trap (`guillotine_crown` / `clockwork_snare`):
 *      * Solo: Instant Defeat (`fight.status = 'lost'`, `instantDefeat: true`)!
 *      * Co-Op: Personal Cage ONLY (`fight.caged = true`, NO party wipe!).
 *  - Missing a Bombed Chest: clears `isTrapBomb`/`isBombedChest` on the board card and costs 1 heart (Shield blocks!).
 */
export const tickCrimsonDareTimers = (
  run: LabRunState,
  fight: LabFightState,
  dareRuntime: LabCrimsonDareRuntimeState,
  elapsedMs: number,
  difficulty: LabDifficultyId = 'standard',
  opts?: { coopMode?: boolean; isChainPlaying?: boolean; deltaMs?: number }
): DareTickResult => {
  const diff = labDifficulty(difficulty);
  let nextRun: LabRunState = { ...run, attrs: { ...run.attrs } };
  let nextFight: LabFightState = { ...fight, board: fight.board.map(c => ({ ...c })) };
  const rt: LabCrimsonDareRuntimeState = {
    ...dareRuntime,
    armedLethalDares: [...dareRuntime.armedLethalDares],
    defusedLethalDares: [...dareRuntime.defusedLethalDares],
    lethalDarePaidPrices: dareRuntime.lethalDarePaidPrices
      ? { ...dareRuntime.lethalDarePaidPrices }
      : undefined,
    lethalTrap: dareRuntime.lethalTrap ? { ...dareRuntime.lethalTrap } : null,
    bombedChest: dareRuntime.bombedChest ? { ...dareRuntime.bombedChest } : null,
  };

  const prevTick = rt.lastTickMs ?? 0;
  const dtMs =
    opts?.deltaMs !== undefined
      ? Math.max(0, opts.deltaMs)
      : Math.max(0, elapsedMs - prevTick);
  rt.lastTickMs = elapsedMs;

  if (nextFight.status !== 'playing') {
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      heartsLost: 0,
      shieldsBroken: 0,
      instantDefeat: false,
      caged: Boolean(nextFight.caged),
      expiredDare: null,
    };
  }

  // Pause trap fuses & Co-Op sandbar cleanly during chain playback!
  if (opts?.isChainPlaying) {
    if (rt.bombedChest) {
      rt.bombedChest = { ...rt.bombedChest, armedAtMs: rt.bombedChest.armedAtMs + dtMs };
    }
    if (rt.lethalTrap) {
      rt.lethalTrap = { ...rt.lethalTrap, armedAtMs: rt.lethalTrap.armedAtMs + dtMs };
    }
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      heartsLost: 0,
      shieldsBroken: 0,
      instantDefeat: false,
      caged: Boolean(nextFight.caged),
      expiredDare: null,
    };
  }

  // Co-Op Hourglass Hoard personal sandbar countdown (never drains party clock; personal cage on 0!)
  if (opts?.coopMode && rt.personalSandbarMs !== null && !nextFight.caged) {
    rt.personalSandbarMs = Math.max(0, rt.personalSandbarMs - dtMs);
    if (rt.personalSandbarMs <= 0) {
      nextFight.caged = true;
      return {
        run: nextRun,
        fight: nextFight,
        dareRuntime: rt,
        heartsLost: 0,
        shieldsBroken: 0,
        instantDefeat: false,
        caged: true,
        expiredDare: 'hourglass_hoard',
        reason: 'Personal Hourglass Hoard sandbar ran out — caged until rescued or floor clear!',
      };
    }
  }

  if (!diff.trapsEnabled) {
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      heartsLost: 0,
      shieldsBroken: 0,
      instantDefeat: false,
      caged: Boolean(nextFight.caged),
      expiredDare: null,
    };
  }

  let heartsLost = 0;
  let shieldsBroken = 0;

  // 1. Bombed Chest expiration -> clear card flags & cost 1 heart (Shield blocks!)
  if (rt.bombedChest && elapsedMs - rt.bombedChest.armedAtMs >= rt.bombedChest.fuseMs) {
    const expiredChest = rt.bombedChest;
    const liveSlot = nextFight.board.findIndex(c => c.id === expiredChest.cardId);
    const clearIdx = liveSlot >= 0 ? liveSlot : expiredChest.slot;
    if (nextFight.board[clearIdx]) {
      nextFight.board[clearIdx] = {
        ...nextFight.board[clearIdx],
        isTrapBomb: false,
        isBombedChest: false,
      };
    }
    rt.bombedChest = null;
    nextFight.activeTrapSlots = nextFight.board
      .map((c, i) => (c.isTrapBomb || c.isTrapSpike || c.isBombedChest ? i : -1))
      .filter(i => i >= 0);
    const hit = applyLabHeartDamage(nextFight, 1, {
      run: nextRun,
      coopMode: opts?.coopMode,
      source: 'bombed_chest_expire',
    });
    nextFight = hit.fight;
    nextRun = hit.run ?? nextRun;
    heartsLost += hit.heartsLost;
    shieldsBroken += hit.shieldsBroken;
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      heartsLost,
      shieldsBroken,
      instantDefeat: hit.defeated,
      caged: hit.caged,
      expiredDare: 'bombed_chest',
      reason: 'Bombed Chest expired!',
    };
  }

  // 2. Lethal Trap expiration -> clear card flag, Solo Instant Defeat / Co-Op Personal Cage!
  if (rt.lethalTrap && elapsedMs - rt.lethalTrap.armedAtMs >= rt.lethalTrap.fuseMs) {
    const expiredTrap = rt.lethalTrap;
    const expiredId = expiredTrap.dareId;
    const liveSlot = nextFight.board.findIndex(c => c.id === expiredTrap.cardId);
    const clearIdx = liveSlot >= 0 ? liveSlot : expiredTrap.slot;
    if (nextFight.board[clearIdx]) {
      nextFight.board[clearIdx] = { ...nextFight.board[clearIdx], isTrapBomb: false };
    }
    rt.lethalTrap = null;
    nextFight.activeTrapSlots = nextFight.board
      .map((c, i) => (c.isTrapBomb || c.isTrapSpike || c.isBombedChest ? i : -1))
      .filter(i => i >= 0);
    if (opts?.coopMode) {
      nextFight.caged = true;
      return {
        run: nextRun,
        fight: nextFight,
        dareRuntime: rt,
        heartsLost: 0,
        shieldsBroken: 0,
        instantDefeat: false,
        caged: true,
        expiredDare: expiredId,
        reason: 'Missed Lethal Trap — caged until rescued or floor clear!',
      };
    }
    nextFight.status = 'lost';
    nextRun.hearts = 0;
    return {
      run: nextRun,
      fight: nextFight,
      dareRuntime: rt,
      heartsLost: run.hearts,
      shieldsBroken: 0,
      instantDefeat: true,
      caged: false,
      expiredDare: expiredId,
      reason: 'Missed Lethal Trap — Instant Defeat!',
    };
  }

  return {
    run: nextRun,
    fight: nextFight,
    dareRuntime: rt,
    heartsLost: 0,
    shieldsBroken: 0,
    instantDefeat: false,
    caged: Boolean(nextFight.caged),
    expiredDare: null,
  };
};

/**
 * Completes Crimson Dares cleanly on floor victory:
 *  - Restores Glass Vow Max Hearts preserving any +/- maxHearts deltas gained after activation (e.g. Titans Heart / Glass Furnace)!
 *  - Completes Tight-Box Vow & adds +25% damage all climb.
 *  - Refunds exact paid price for any Lethal Dare (`guillotine_crown` / `clockwork_snare`) that never armed due to Turn-1 KO!
 */
export const completeCrimsonDaresOnFloorClear = (
  run: LabRunState,
  dareRuntime: LabCrimsonDareRuntimeState
): DareFloorClearResult => {
  const nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    activeDares: [...(run.activeDares ?? [])],
  };
  const rt: LabCrimsonDareRuntimeState = {
    ...dareRuntime,
    lethalTrap: null,
    bombedChest: null,
    bombedChestDefused: false,
    personalSandbarMs: null,
    lastTickMs: 0,
  };

  let refundedCoins = 0;
  let bonusDmgPctGranted = 0;
  let coinBonusPctActive = 0;
  let restoredMaxHearts: number | null = null;

  const active = new Set(nextRun.activeDares ?? []);

  // Glass Vow restore + permanent +35% coin climb bonus (preserving post-activation +/- maxHearts deltas!)
  if (rt.glassVowActiveThisFloor) {
    rt.glassVowActiveThisFloor = false;
    if (rt.glassVowSavedMaxHearts !== null) {
      const baseline = rt.glassVowBaselineMaxHearts ?? 2;
      const postActivateDelta = (nextRun.maxHearts - baseline) + (rt.glassVowMaxHeartsDelta ?? 0);
      nextRun.maxHearts = Math.max(1, rt.glassVowSavedMaxHearts + postActivateDelta);
      const restoredHeartsBase = (rt.glassVowSavedHearts ?? nextRun.hearts) + Math.max(0, postActivateDelta);
      nextRun.hearts = Math.min(nextRun.maxHearts, Math.max(nextRun.hearts, restoredHeartsBase));
      restoredMaxHearts = nextRun.maxHearts;
    }
    rt.glassVowSavedMaxHearts = null;
    rt.glassVowSavedHearts = null;
    rt.glassVowBaselineMaxHearts = null;
    rt.glassVowMaxHeartsDelta = 0;
    coinBonusPctActive = 35;
  }

  // Tight-Box Vow completion -> +25% damage all climb
  if (rt.tightBoxActiveThisFloor) {
    rt.tightBoxActiveThisFloor = false;
    nextRun.attrs.bonusMatchDmgPct += 25;
    bonusDmgPctGranted += 25;
  }

  // Turn-1 KO Refund (exact paid price — 0 if Blood Shop or Black Market gift!) for Lethal Traps that never armed!
  for (const lid of ['guillotine_crown', 'clockwork_snare'] as const) {
    if (active.has(lid) && !rt.armedLethalDares.includes(lid) && !rt.defusedLethalDares.includes(lid)) {
      const dareDef = LAB_CRIMSON_DARES.find(d => d.id === lid);
      const refund = rt.lethalDarePaidPrices?.[lid] ?? dareDef?.price ?? 20;
      if (refund > 0) {
        nextRun.coins += refund;
        refundedCoins += refund;
      }
    }
  }
  rt.lethalDarePaidPrices = {};

  // Clear one-floor dares after completion (keep glass_vow permanent +35% coin bonus, and hourglass_hoard only while Cursed Chests remain!)
  const hasCursedChestsLeft = nextRun.deck
    ? nextRun.deck.some(c => Boolean(c.isCursedChest))
    : rt.hourglassChestsMatched < HOURGLASS_CHEST_COUNT;
  nextRun.activeDares = (nextRun.activeDares ?? []).filter(
    id => id === 'glass_vow' || (id === 'hourglass_hoard' && hasCursedChestsLeft)
  );

  return {
    run: nextRun,
    dareRuntime: rt,
    refundedCoins,
    bonusDmgPctGranted,
    coinBonusPctActive,
    restoredMaxHearts,
  };
};
