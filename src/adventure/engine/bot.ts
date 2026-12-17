/**
 * Headless bot that plays a level through the same reducer the UI uses.
 * Used to tune foe HP / timers against target star rates. It plays the save
 * it is given, or with a BuildPlan gears up first like a player at the
 * preview (botBuilds.ts: skill nodes for the stars earned, charms, evolutions).
 */
import { activeSetGrowthMask, setMatchesGrowthMask } from './growth';
import type { AttributeName, Card } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import { attrsToMask, countInvalidTripleAttrs } from '@/utils/setMath';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { getBoardSizeForAttributes } from '@/utils/gameConfig';
import type { AdventureSave, ChallengeDef, LevelDef, RunReliefOptions, RunState } from '../types';
import { createRng, type Rng } from './rng';
import { computeStars, createRun, runReducer, type RunOverrides } from './run';
import { perfectWindowBounds, setMatchesCounter } from './parry';
import {
  currentDimensionStep,
  effectiveDimensions,
  setAdvancesDimensionGate,
} from './dimensions';
import { allSets, canMatchLockedCurse, countDifferentAttributes, isAllUniqueMatch, isCardSelectable, isRainbowMatch, isSelectable } from './sets';
import { matchesTutorialPattern, tutorialMissingPattern } from './openingTutorial';
import {
  albumPageOf,
  areSlotsCluster,
  areSlotsNonTouching,
  boundingBoxSlots,
  bowlingLine,
  completedBingoLines,
  matchColorsAndShapes,
  pendulumHalfOf,
} from './gear';
import { levelChallengesOf } from '../data/levelChallenges';
import type { Modifiers } from '../rules/types';
import { growthModifiers } from '../data/weaponGrowth';
import { prepSetAdvancingEvos, scorePreppedSetEvos } from './evolutions';
import { challengeCount } from './challenges';
import { isCardEmber, snareTarget } from './fight';
import { cardExplicitMarks, isCardHazard, isCardMarked, isCardSticky } from './cardPredicates';
import { PASSIVE_TUNING } from '../data/passives';
import { beatPocketForValues } from './passives';
import { modifiersOf } from './sources';
import { gearUp, type BuildPlan } from './botBuilds';
import {
  BOTS,
  CALIBRATED_HUMAN_CLEAN,
  HUMAN_5S_MEDIAN,
  beltCognitiveLoadFactor,
  boardCrowdFactor,
  type BotProfile,
} from './botProfiles';

export {
  BOTS,
  CALIBRATED_HUMAN_CLEAN,
  HUMAN_5S_MEDIAN,
  beltCognitiveLoadFactor,
  boardCrowdFactor,
  type BotProfile,
};

const sampleStandardNormal = (rng: Rng): number => {
  const u1 = Math.max(1e-12, rng.next());
  const u2 = rng.next();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
};

const EMPTY_STR_SET: ReadonlySet<string> = new Set();
const EMPTY_NUM_SET: ReadonlySet<number> = new Set();

const trapCards = (s: RunState) => {
  let defusers: Set<string> | null = null;
  let snared: Set<string> | null = null;
  let bombs: Set<string> | null = s.timeBombIds.length > 0 ? new Set(s.timeBombIds) : null;
  const board = s.board;
  const len = board.length;
  for (let i = 0; i < len; i++) {
    const c = board[i];
    if (c.snare) {
      if (!snared) snared = new Set();
      snared.add(c.id);
      const t = snareTarget(i, c.snare, len);
      if (t !== null) {
        if (!defusers) defusers = new Set();
        defusers.add(board[t].id);
      }
    }
    if (c.hasBomb || c.hasCountdown) {
      if (!bombs) bombs = new Set();
      bombs.add(c.id);
    }
  }
  return {
    defusers: defusers ?? EMPTY_STR_SET,
    snared: snared ?? EMPTY_STR_SET,
    bombs: bombs ?? EMPTY_STR_SET,
  };
};

type Goal = ChallengeDef['kind'] | 'triple' | 'faceDown' | 'safe';

const ENEMY_GOALS: [RegExp, Goal][] = [
  [/all-different|all[- ]unique/i, 'allDiffSets'],
  [/triple/i, 'triple'],
  [/bomb|countdown/i, 'defuseTraps'],
  [/face-down|revealed/i, 'faceDown'],
  [/damage/i, 'safe'],
];

const activeChallengesOf = (s: RunState): ChallengeDef[] => {
  const chs = levelChallengesOf(s.level);
  if (chs.length > 0) {
    const out: ChallengeDef[] = [];
    for (const c of chs) {
      if (c.mode === 'always_on' && c.condition) out.push(c.condition);
      else if (c.mode === 'toggle' && c.condition && s.activeChallengeIds?.includes(c.id)) out.push(c.condition);
    }
    if (out.length > 0) return out;
  }
  const rule = s.level.starRule;
  if (rule?.kind === 'goals') return [rule.star2, rule.star3];
  return [s.level.challenge];
};

const goalsForChallenge = (s: RunState, c: ChallengeDef): Goal[] => {
  if (c.kind === 'enemy') {
    if (s.foe.checkDefeatCondition(s.roundStats)) return [];
    const text = s.foe.defeatConditionText ?? '';
    return ENEMY_GOALS.filter(([re]) => re.test(text)).map(([, goal]) => goal);
  }
  if (c.kind === 'fullHearts') return s.roundStats.damageReceived === 0 ? ['fullHearts'] : [];
  if (c.kind === 'noMistakes') return s.mistakes === 0 ? ['noMistakes'] : [];
  if (c.kind === 'colorSweep') return (challengeCount(s, c) ?? 0) < 3 ? ['colorSweep'] : [];
  if (c.kind === 'shapeSweep') return (challengeCount(s, c) ?? 0) < 3 ? ['shapeSweep'] : [];
  if (!('n' in c) || c.n === undefined) return [];
  const count = challengeCount(s, c);
  return count !== null && count < c.n ? [c.kind] : [];
};

const chasing = (s: RunState): Goal[] => {
  const out: Goal[] = [];
  for (const c of activeChallengesOf(s)) {
    for (const g of goalsForChallenge(s, c)) {
      if (!out.includes(g)) out.push(g);
    }
  }
  return out;
};

/** Active challenge goals the bot is currently chasing (handles standard + `starRule.kind === 'goals'`). */
export const chasingGoals = chasing;

const cardAttrValue = (c: Card, a: AttributeName) => (a === 'background' ? c.background ?? 'white' : c[a]);

/** Standing modifiers currently live on `s` (weapons, active evolutions & growth). */
const currentModifiers = (s: RunState): Modifiers =>
  modifiersOf({
    weapons: s.weapons,
    weaponEvolutions: s.weaponEvolutions,
    growth: growthModifiers(s.growth ?? {}),
    boardLength: s.board.length,
    blankEvolutionRules: s.blankEvolutionRules,
  });

/** Monkey: reorder `[c0, c1, c2]` ascending by value so the highest-value card lands at index 2 (3rd tap). */
const orderSetForFighter = (s: RunState, set: Card[]): Card[] => {
  if (!s.passives.includes('third_card_crown') || set.length !== 3) return set;
  const slotById = new Map<string, number>();
  s.board.forEach((c, i) => slotById.set(c.id, i));
  const rank = (c: Card): number => {
    const slot = slotById.get(c.id) ?? -1;
    const slotPow = slot >= 0 ? (s.slotBonus?.[slot] ?? 0) : 0;
    let r = (c.bonusPoints ?? 0) * 3 + slotPow * 3 + (c.bonusMoney ?? 0) * 2;
    if (c.holo) r += 26;
    if ((c.bounty ?? 0) > 0) r += 16;
    if ((c.chest ?? 0) > 0) r += 14;
    if (isCardMarked(c, s.gear.bounty)) r += 12;
    if (isCardSticky(c)) r += 10;
    if (isCardHazard(c)) r += 10;
    if (c.isWild) r += 8;
    return r;
  };
  return [...set].sort((a, b) => rank(a) - rank(b));
};

/** March Hare beat pocket bounds mirrored for bot pacing. */
const botBeatPocketMs = (s: RunState, pt?: Readonly<Record<string, number>>): { minMs: number; maxMs: number } =>
  beatPocketForValues(
    PASSIVE_TUNING.four_four_pocket['beat.minMs'] + (pt?.['beat.minMs'] ?? 0),
    PASSIVE_TUNING.four_four_pocket['beat.maxMs'] + (pt?.['beat.maxMs'] ?? 0),
    s.attributes.length
  );

/**
 * Which Set a player who can see the board picks:
 *  1. Urgent survival (`focus`): Counter-Parry during wind-up, imminent thorns,
 *     active ★★★ challenge goals, bombs & snare defusers.
 *  2. Payoff opportunity scorer (`care`): evaluates Holo cards, Marked cards,
 *     charging weapon evolution objectives, Trick, Gamble, Piñata, Link, Surge,
 *     Rainbow & Growth payoffs.
 */
export const chooseSet = (s: RunState, sets: Card[][], bot: BotProfile, rng: Rng, m: Modifiers): Card[] => {
  if (s.openingTutorial) {
    const missing = tutorialMissingPattern(s.openingTutorial);
    if (missing) {
      const targetSets = sets.filter(set => matchesTutorialPattern(set, s.attributes, missing));
      if (targetSets.length > 0) return orderSetForFighter(s, rng.pick(targetSets));
    }
  }
  const care = bot.searchCare ?? (bot.huntsRainbows ? 0.6 : 0.3);
  const focus = bot.parryFocus ?? (bot.name === 'expert' ? 0.96 : bot.huntsRainbows ? 0.85 : 0.6);
  const { defusers, snared, bombs } = trapCards(s);
  const has = (set: Card[], ids: ReadonlySet<string>) =>
    ids.size > 0 && (ids.has(set[0].id) || ids.has(set[1].id) || ids.has(set[2].id));
  const hasActiveEgg = (m.gooseHoloChance ?? 0) > 0 && !s.gear.gooseBroken && s.board.some(c => c.goldenEgg);
  const prefer = (pred: (set: Card[]) => boolean, chance = care) => {
    let hits: Card[][] | null = null;
    let eggFreeHits: Card[][] | null = null;
    for (let i = 0; i < sets.length; i++) {
      if (pred(sets[i])) {
        if (!hits) hits = [];
        hits.push(sets[i]);
        if (hasActiveEgg && !sets[i].some(c => c.goldenEgg)) {
          if (!eggFreeHits) eggFreeHits = [];
          eggFreeHits.push(sets[i]);
        }
      }
    }
    const pool = eggFreeHits ?? hits;
    return pool && rng.next() < chance ? rng.pick(pool) : null;
  };
  const simplifiedAttrs = s.simplified
    ? [s.simplified.attribute, ...(s.simplified.also ? [s.simplified.also.attribute] : [])]
    : undefined;
  const rainbow = (set: Card[]) => isRainbowMatch(set, s.attributes, simplifiedAttrs);
  const allUnique = (set: Card[]) => isAllUniqueMatch(set, s.attributes, simplifiedAttrs);
  const activeChallenges = activeChallengesOf(s);
  const hasRainbowPayoff =
    (m.rainbowMultiplierBonus ?? 0) > 0 ||
    s.weapons.some(w => w.id === 'catalyst-prism') ||
    s.fighter === 'Emperor Penguin';

  const slotById = new Map<string, number>();
  for (let i = 0; i < s.board.length; i++) slotById.set(s.board[i].id, i);
  let linkedSlots: ReadonlySet<number> = EMPTY_NUM_SET;
  if (s.connections.length > 0) {
    const ls = new Set<number>();
    for (let i = 0; i < s.connections.length; i++) {
      const conn = s.connections[i];
      ls.add(conn.positionA);
      ls.add(conn.positionB);
    }
    linkedSlots = ls;
  }

  const preppedEvos = prepSetAdvancingEvos(s.weaponEvolutions);
  const hasRainbowConflictEvo = Boolean(
    preppedEvos &&
      !activeChallenges.some(c => c.kind === 'rainbows') &&
      preppedEvos.some(
        e =>
          e.tracker.phase === 'charging' &&
          (e.cond.kind === 'trait_cycle' || e.cond.kind === 'exact_diff_traits')
      )
  );
  const growthMask = activeSetGrowthMask(s);
  const slotsBuf: [number, number, number] = [-1, -1, -1];

  const goalPick = (goal: Goal): Card[] | null => {
    switch (goal) {
      case 'evolutions':
      case 'distinctEvolutions':
      case 'maxSimultaneousEvos':
        return preppedEvos
          ? prefer(set => {
              slotsBuf[0] = slotById.get(set[0].id) ?? -1;
              slotsBuf[1] = slotById.get(set[1].id) ?? -1;
              slotsBuf[2] = slotById.get(set[2].id) ?? -1;
              return scorePreppedSetEvos(s, set, slotsBuf, linkedSlots, preppedEvos) > 0;
            }, focus)
          : null;
      case 'defuseTraps': return prefer(set => has(set, bombs) || has(set, defusers), focus);
      case 'fullHearts':
      case 'safe':
        return prefer(set => has(set, bombs) || has(set, defusers), focus) ?? prefer(set => !has(set, snared), focus);
      case 'triple': return prefer(set => set.some(c => (c.health ?? 1) > 1), focus);
      case 'faceDown': return prefer(set => set.some(c => c.wasOriginallyFaceDown), focus);
      case 'bonusCards': return prefer(set => set.some(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || !!c.holo), focus);
      case 'colorSets': {
        const ch = activeChallenges.find(
          (c): c is Extract<ChallengeDef, { kind: 'colorSets' }> => c.kind === 'colorSets'
        );
        return ch ? prefer(set => set.every(c => c.isWild || c.color === ch.color), focus) : null;
      }
      case 'shapeSets': {
        const ch = activeChallenges.find(
          (c): c is Extract<ChallengeDef, { kind: 'shapeSets' }> => c.kind === 'shapeSets'
        );
        return ch ? prefer(set => set.every(c => c.isWild || c.shape === ch.shape), focus) : null;
      }
      case 'sameColorSets':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          return concrete.length <= 1 || concrete.every(c => c.color === concrete[0].color);
        }, focus);
      case 'sameShapeSets':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          return concrete.length <= 1 || concrete.every(c => c.shape === concrete[0].shape);
        }, focus);
      case 'sameNumberSets':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          return concrete.length <= 1 || concrete.every(c => c.number === concrete[0].number);
        }, focus);
      case 'oneDiffSets':
        return prefer(set => countDifferentAttributes(set, s.attributes) === 1, focus);
      case 'sameRowSets':
        return prefer(set => {
          const i0 = slotById.get(set[0].id) ?? -1;
          const i1 = slotById.get(set[1].id) ?? -1;
          const i2 = slotById.get(set[2].id) ?? -1;
          if (i0 < 0 || i1 < 0 || i2 < 0) return false;
          return (
            (Math.floor(i0 / 3) === Math.floor(i1 / 3) && Math.floor(i1 / 3) === Math.floor(i2 / 3)) ||
            (i0 % 3 === i1 % 3 && i1 % 3 === i2 % 3)
          );
        }, focus);
      case 'colorSweep':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          if (concrete.length === 0 || !concrete.every(c => c.color === concrete[0].color)) return false;
          return (s.colorSets[concrete[0].color] ?? 0) === 0;
        }, focus);
      case 'shapeSweep':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          if (concrete.length === 0 || !concrete.every(c => c.shape === concrete[0].shape)) return false;
          return (s.shapeSets?.[concrete[0].shape] ?? 0) === 0;
        }, focus);
      case 'diffNumberSets':
        return prefer(set => {
          const concrete = set.filter(c => !c.isWild);
          return concrete.length > 0 && new Set(concrete.map(c => c.number)).size === concrete.length;
        }, focus);
      case 'allDiffSets': return prefer(allUnique, focus);
      case 'rainbows': return prefer(rainbow, focus);
      case 'pinatas':
        return prefer(set => set.some(c => (c.bounty ?? 0) > 0 && !(c.cairnTier && c.cairnTier > 0)), focus);
      case 'bigHit': return hasRainbowPayoff ? prefer(rainbow, focus) : null;
      case 'purityChain': {
        if (!s.features.has('purity') || rng.next() >= focus) return null;
        const floor = s.purityChain > 0 ? s.lastDiffCount : 0;
        const climbing = sets.filter(set => countDifferentAttributes(set, s.attributes) > floor);
        if (!climbing.length) return null;
        const low = Math.min(...climbing.map(set => countDifferentAttributes(set, s.attributes)));
        return rng.pick(climbing.filter(set => countDifferentAttributes(set, s.attributes) === low));
      }
      default: return null;
    }
  };

  let picked: Card[] | null = null;
  if (s.parry && s.parry.phase === 'windup') {
    const effCounter = s.parry.spec.counter;
    if (effCounter.kind !== 'any') {
      picked = prefer(set => setMatchesCounter(set, s.attributes, effCounter), focus);
    }
  }
  const hasAnyThorn = s.board.some(c => c.thornAt !== undefined && c.thornAt - s.elapsedMs <= 8000);
  if (hasAnyThorn) {
    picked ??= prefer(set => set.some(c => c.thornAt !== undefined && c.thornAt - s.elapsedMs <= 8000), focus);
  }
  for (const goal of chasing(s)) picked ??= goalPick(goal);
  if (bombs.size > 0 || defusers.size > 0) {
    picked ??= prefer(set => has(set, bombs) || has(set, defusers), focus);
  }
  if (picked) return orderSetForFighter(s, picked);

  const hasCairnPassive = s.passives.includes('living_monument');
  const turtleSlot = hasCairnPassive ? s.passive.turtleSlot : null;
  const turtleMisses = hasCairnPassive ? s.passive.turtleSpotMisses : 0;
  const turtleDmg = hasCairnPassive ? s.passive.turtleSpotDamage : 0;
  const turtleLethalShatter =
    turtleSlot !== null &&
    turtleMisses >= 2 &&
    turtleDmg > 0 &&
    Math.round(turtleDmg * 2) * (s.foe.getStatModifiers().pointsMultiplier || 1) >= s.foeHp;
  const hasEmberPassive = s.passives.includes('crucible_blaze');
  const hasEmberOnBoard = hasEmberPassive && s.board.some(isCardEmber);
  const hasLadderPassive = s.passives.includes('chromatic_ladder');
  const hasMimicPassive = s.passives.includes('three_shell_finale');
  const hasVeiledOnBoard = hasMimicPassive && s.board.some(c => Boolean(c.veiled));
  const veiledCountOnBoard = hasMimicPassive ? s.board.filter(c => Boolean(c.veiled)).length : 0;
  const hasMonkeyPassive = s.passives.includes('third_card_crown');
  const hasStormPassive = s.passives.includes('voltaic_storm');

  const mirrorHeld = (m.mirrorDamage ?? 0) > 0;
  let mirrorSlots: ReadonlySet<number> = EMPTY_NUM_SET;
  if (mirrorHeld) {
    const ms = new Set<number>();
    for (const i of s.gear.lastSetSlots) ms.add(i);
    const depth = Math.round(m.mirrorDepth ?? 0);
    for (let k = 0; k < Math.min(depth, s.gear.mirrorMemory.length); k++) {
      for (const i of s.gear.mirrorMemory[k]) ms.add(i);
    }
    mirrorSlots = ms;
  }

  const ropeHeld = (m.tightropeDamage ?? 0) > 0 && s.gear.lastSetSlots.length > 0;
  let ropeSlots: ReadonlySet<number> = EMPTY_NUM_SET;
  if (ropeHeld) {
    const rs = new Set<number>();
    for (const i of s.gear.lastSetSlots) {
      rs.add(i);
      for (const adj of getAdjacentIndices(i, s.board.length)) rs.add(adj);
    }
    ropeSlots = rs;
  }

  const albumHeld = (m.albumDamage ?? 0) > 0;
  const markerHeld = (m.magnetDamage ?? 0) > 0;
  const bountyHeld = (m.bountyDamage ?? 0) > 0 && s.gear.bounty !== null;
  const tarHeld = (m.tarDamage ?? 0) > 0;
  const decoyHeld = (m.decoyDamage ?? 0) > 0;
  const oddHeld = (m.oddOneOutDamage ?? 0) > 0;
  const lassoHeld = (m.lassoPerCard ?? 0) > 0;
  const bowlingHeld = (m.bowlingDamage ?? 0) > 0;
  const pendulumHeld = (m.pendulumDamage ?? 0) > 0;
  const longShotHeld = (m.longShotBasePct ?? 0) > 0;
  const bingoHeld = (m.bingoDamage ?? 0) > 0;
  const bingoStampSet = bingoHeld ? new Set(s.gear.bingoStamps) : EMPTY_NUM_SET;
  const fallingHeld = (m.fallingPower ?? 0) > 0;
  const giantHeld = (m.giantCardMult ?? 0) > 1;
  const paintHeld = (m.paintPower ?? 0) > 0;
  const neatHeld = (m.neatClusterPct ?? 0) > 0;
  const polarHeld = (m.polarMultPct ?? 0) > 0;
  const keystoneHeld = (m.keystoneCrowns ?? 0) > 0;
  const gooseHeld = (m.gooseHoloChance ?? 0) > 0 && !s.gear.gooseBroken && s.board.some(c => c.goldenEgg);
  const chestThreshold = (m.chestStart ?? 12) + 3 * (m.chestGrowth ?? 4);
  const surgeMult = s.surge?.active && s.surge.surgeTrait ? 1.5 : 1;
  const decoySight =
    bot.name === 'expert'
      ? 0.35
      : bot.name === 'average'
        ? 0.2
        : bot.name === 'novice'
          ? 0.08
          : bot.huntsRainbows
            ? 0.25
            : 0.08;
  // Observable near-twin pair check (purely public card traits — zero X-ray peeking at private `c.decoyOf`!)
  const isObservableNearTwin = (a: Card, b: Card): boolean => {
    if (a.isWild || b.isWild || a.isFaceDown || b.isFaceDown || a.veiled || b.veiled) return false;
    let diffs = 0;
    for (let k = 0; k < s.attributes.length; k++) {
      const attr = s.attributes[k];
      if (cardAttrValue(a, attr) !== cardAttrValue(b, attr)) {
        diffs += 1;
        if (diffs > 1) return false;
      }
    }
    return diffs === 1;
  };
  const nAttrs = s.attributes.length;
  const hasDimensionGate = Boolean(currentDimensionStep(s)?.gate);
  const needRainbowScore = bot.huntsRainbows && hasRainbowPayoff;
  const hasSnared = snared.size > 0;
  const hasLinked = linkedSlots.size > 0;
  const blastChance = Math.min(100, Math.max(0, s.stats.explosionChance ?? 0));
  const blastDmgPerCard = 2 + (s.stats.explosionDamage ?? 0);
  const fireChance = Math.min(100, Math.max(0, s.stats.fireSpreadChance ?? 0));
  const burnDmgPerCard = 2 + (s.stats.burnDamage ?? 0);
  const slotBonus = s.slotBonus;

  let bestScore = -Infinity;
  let bestSets: Card[][] = [];

  for (let si = 0; si < sets.length; si++) {
    const set = sets[si];
    let score = 0;
    let diffCache = -1;
    slotsBuf[0] = slotById.get(set[0].id) ?? -1;
    slotsBuf[1] = slotById.get(set[1].id) ?? -1;
    slotsBuf[2] = slotById.get(set[2].id) ?? -1;
    let wantedCount = 0;
    let bonusPtsCards = 0;
    let linkedCount = 0;
    let touchesRope = false;
    let touchesMirror = false;
    let hasTar = false;
    let hasShacklePair = false;
    let hasSoloShackle = false;
    let hasDecoyPair = false;

    for (let i = 0; i < 3; i++) {
      const c = set[i];
      const slot = slotsBuf[i];
      if (c.holo) score += 12 * surgeMult;
      const explicitMarks = cardExplicitMarks(c);
      if (explicitMarks > 0) score += (markerHeld ? 10 : 8) * explicitMarks;
      if (c.doubler) score += 16 * surgeMult;
      if ((c.bounty ?? 0) > 0) {
        score += !isCardSticky(c) ? 16 * surgeMult : 8;
      }
      if (c.rusted) score += 15 * surgeMult;
      else if ((c.rust ?? 0) > 0) score -= 5;
      if (c.thawed) score += 15 * surgeMult;
      if (c.fuseHot) score += 14;
      else if (c.fuseAt !== undefined) score -= 7;
      if (c.thornAt !== undefined) score += 13;
      if (c.chest !== undefined) {
        score += c.chest >= chestThreshold ? 15 * surgeMult : -9;
      }
      if (c.hot) score += 11;
      if (c.twinOf) score += 9;
      if (c.shackle) {
        const sh = c.shackle;
        if (set[0].id === sh || set[1].id === sh || set[2].id === sh) hasShacklePair = true;
        else hasSoloShackle = true;
      }
      if (bountyHeld && !c.isWild && cardAttrValue(c, s.gear.bounty!.attribute) === s.gear.bounty!.value) {
        wantedCount += 1;
      }
      if (tarHeld && c.tar !== undefined) hasTar = true;
      if ((c.bonusPoints ?? 0) >= 4) bonusPtsCards += 1;
      if (slot >= 0) {
        const slotPow = slotBonus ? (slotBonus[slot] ?? 0) : 0;
        if (slotPow > 0) score += Math.min(18, slotPow * 1.5);
        if (hasLinked && linkedSlots.has(slot)) linkedCount += 1;
        if (ropeHeld && ropeSlots.has(slot)) touchesRope = true;
        if (mirrorHeld && mirrorSlots.has(slot)) touchesMirror = true;
      }
      if (hasSnared && snared.has(c.id)) score -= 22;
      if (giantHeld && c.isGiant) score += 28 * surgeMult;
      if (gooseHeld && c.goldenEgg) score -= 85;
      if (keystoneHeld && (c.keystoneCount ?? 0) > 0) score += 4;
    }

    if (lassoHeld) {
      const box = boundingBoxSlots(slotsBuf, s.board);
      if (box.extraSlots.length > 0) {
        score += Math.min(28, box.rectSlots.length * box.extraSlots.length * 0.65);
      }
    }
    if (bowlingHeld) {
      const bowl = bowlingLine(slotsBuf, s.board);
      if (bowl?.kind === 'strike') score += 26 * surgeMult;
      else if (bowl?.kind === 'spare') score += 8 + bowl.extraSlots.length * 4;
    }
    if (pendulumHeld) {
      const half = pendulumHalfOf(slotsBuf, s.board.length, s.gear.pendulumSide);
      if (s.gear.pendulumSide !== null) {
        if (half === s.gear.pendulumSide) score += 20 + Math.min(12, (s.gear.pendulumSwings ?? 0) * 3);
        else score -= 12;
      } else if (half !== null) {
        score += 14;
      }
    }
    if (longShotHeld && areSlotsNonTouching(slotsBuf, s.board.length)) {
      const box = boundingBoxSlots(slotsBuf, s.board);
      score += (12 + box.extraSlots.length * 2.5) * surgeMult;
    }
    if (bingoHeld) {
      let fresh = 0;
      const merged = new Set(bingoStampSet);
      for (let i = 0; i < 3; i++) {
        const sl = slotsBuf[i];
        if (sl >= 0 && !merged.has(sl)) {
          merged.add(sl);
          fresh += 1;
        }
      }
      const lines = completedBingoLines(merged, s.board.length);
      if (lines.length > 0) score += 24 * lines.length * surgeMult;
      else if (fresh > 0) score += fresh * 4;
    }
    if (fallingHeld) {
      const avgRow = (Math.floor(Math.max(0, slotsBuf[0]) / 3) + Math.floor(Math.max(0, slotsBuf[1]) / 3) + Math.floor(Math.max(0, slotsBuf[2]) / 3)) / 3;
      score += avgRow * 3;
    }
    if (paintHeld && s.attributes.includes('color')) {
      const concrete = set.filter(c => !c.isWild);
      if (concrete.length > 0 && concrete.every(c => c.color === concrete[0].color)) score += 12;
    }
    if (neatHeld && areSlotsCluster(slotsBuf, s.board.length)) {
      score += 18 * surgeMult;
    }
    if (polarHeld && ((s.gear.lastMatchColors?.length ?? 0) > 0 || (s.gear.lastMatchShapes?.length ?? 0) > 0)) {
      const { colors, shapes } = matchColorsAndShapes(set);
      const prevColors = s.gear.lastMatchColors ?? [];
      const prevShapes = s.gear.lastMatchShapes ?? [];
      const noColor = colors.length > 0 && prevColors.length > 0 && !colors.some(c => prevColors.includes(c));
      const noShape = shapes.length > 0 && prevShapes.length > 0 && !shapes.some(sh => prevShapes.includes(sh));
      if (noColor && noShape) score += (28 + ((m.polarTrueOppositeBonus ?? 0) > 0 ? 10 : 0)) * surgeMult;
      else if (noColor || noShape) score += 20 * surgeMult;
    }

    if (decoyHeld && (isObservableNearTwin(set[0], set[1]) || isObservableNearTwin(set[0], set[2]) || isObservableNearTwin(set[1], set[2]))) {
      hasDecoyPair = true;
    }
    if (hasShacklePair) score += 14;
    if (hasSoloShackle) score -= 8;
    if (hasDecoyPair && rng.next() < decoySight) score += 10;
    if (wantedCount > 0) score += wantedCount * (markerHeld ? 10 : 5);
    if (hasTar) score += 7;
    if (bonusPtsCards > 0) score += Math.min(15, bonusPtsCards * 5);
    if (linkedCount > 0) score += linkedCount * 4;
    if (ropeHeld) score += touchesRope ? 10 : -12;
    if (mirrorHeld && touchesMirror) score += 7;
    if (albumHeld && albumPageOf(set, s.attributes, s.gear.album, s.gear.albumPages) !== null) score += 8;
    if (oddHeld) {
      if (diffCache < 0) diffCache = countDifferentAttributes(set, s.attributes);
      if (diffCache === 1 || (nAttrs >= 4 && diffCache === nAttrs - 1)) score += 8;
    }
    if (growthMask !== 0 && setMatchesGrowthMask(s, set, slotsBuf, s.attributes, growthMask)) score += 6;
    if (preppedEvos) {
      const evoHits = scorePreppedSetEvos(s, set, slotsBuf, linkedSlots, preppedEvos);
      if (evoHits > 0) {
        score += evoHits * 9 + (hasRainbowConflictEvo && needRainbowScore && !rainbow(set) ? 4 : 0);
      }
    }
    if (needRainbowScore && rainbow(set)) {
      score += 11 * surgeMult;
    }
    if (
      blastChance > 0 &&
      (set[0].isWild || set[0].shape === 'oval') &&
      (set[1].isWild || set[1].shape === 'oval') &&
      (set[2].isWild || set[2].shape === 'oval')
    ) {
      const adj = new Set<number>();
      for (let i = 0; i < 3; i++) {
        const sl = slotsBuf[i];
        if (sl < 0) continue;
        for (const a of getAdjacentIndices(sl, s.board.length)) {
          if (a !== slotsBuf[0] && a !== slotsBuf[1] && a !== slotsBuf[2]) adj.add(a);
        }
      }
      score += (blastChance / 100) * Math.max(1, adj.size) * Math.min(4.5, blastDmgPerCard * 0.75) * surgeMult;
    }
    if (
      fireChance > 0 &&
      (set[0].isWild || set[0].color === 'red') &&
      (set[1].isWild || set[1].color === 'red') &&
      (set[2].isWild || set[2].color === 'red')
    ) {
      const adj = new Set<number>();
      for (let i = 0; i < 3; i++) {
        const sl = slotsBuf[i];
        if (sl < 0) continue;
        for (const a of getAdjacentIndices(sl, s.board.length)) {
          if (a !== slotsBuf[0] && a !== slotsBuf[1] && a !== slotsBuf[2]) adj.add(a);
        }
      }
      score += (fireChance / 100) * Math.max(1, adj.size) * Math.min(4.8, burnDmgPerCard * 0.85) * surgeMult;
    }

    // 8 Brotato fighters: passive-aware Set scoring
    if (hasCairnPassive && turtleSlot !== null) {
      const hitsTurtle =
        slotsBuf[0] === turtleSlot || slotsBuf[1] === turtleSlot || slotsBuf[2] === turtleSlot;
      if (turtleLethalShatter && !hitsTurtle) {
        score += 50;
      } else if (hitsTurtle) {
        score += 30 + Math.min(24, turtleDmg * 0.4) + (turtleMisses === 1 ? 16 : turtleMisses >= 2 ? 36 : 0);
      } else {
        score -= 14 + turtleMisses * 14;
      }
    }
    if (hasEmberPassive) {
      const streak = Math.max(0, s.passive.emberStreak ?? 0);
      let emberHits = 0;
      for (let i = 0; i < 3; i++) {
        const c = set[i];
        if (c.emberUntil !== undefined || c.emberSetsLeft !== undefined) {
          emberHits += 1;
          const expiringSoon =
            c.emberUntil !== undefined ? c.emberUntil - s.elapsedMs <= 2500 : (c.emberSetsLeft ?? 2) <= 1;
          score += 34 + Math.min(30, streak * 6) + (expiringSoon ? 10 : 0);
        }
      }
      if (emberHits === 0 && hasEmberOnBoard) {
        score -= 22 + Math.min(24, streak * 6);
      }
    }
    if (hasLadderPassive) {
      if (diffCache < 0) diffCache = countDifferentAttributes(set, s.attributes);
      const prev = s.passive.prismPrevDiff;
      if (prev > 0 && diffCache > prev) {
        score += diffCache === prev + 1 ? 26 : 20;
      } else if (prev > 0 && diffCache === prev && !s.passive.prismFreeNote) {
        score -= 32;
      } else if ((prev === 0 || prev >= nAttrs) && diffCache === 1) {
        score += 14;
      }
    }
    if (hasMimicPassive) {
      const veiledInSet = (set[0].veiled ? 1 : 0) + (set[1].veiled ? 1 : 0) + (set[2].veiled ? 1 : 0);
      const chain = s.passive.platypusBlindChain ?? 0;
      const multiWanted = veiledCountOnBoard >= 3;
      if (veiledInSet > 0) {
        score += 28 + Math.min(4, chain) * 6;
        if (veiledInSet >= 2) {
          score += (multiWanted ? 22 : 10) * (veiledInSet - 1);
        }
      } else if (hasVeiledOnBoard) {
        score -= chain > 0 ? 22 : 14;
      }
    }
    if (hasMonkeyPassive && set.length === 3) {
      const v0 = 2 + (set[0].holo ? 6 : 0) + (set[0].bonusPoints ?? 0) + (slotsBuf[0] >= 0 ? (slotBonus?.[slotsBuf[0]] ?? 0) : 0) + (set[0].bonusMoney ?? 0) * 1.5;
      const v1 = 2 + (set[1].holo ? 6 : 0) + (set[1].bonusPoints ?? 0) + (slotsBuf[1] >= 0 ? (slotBonus?.[slotsBuf[1]] ?? 0) : 0) + (set[1].bonusMoney ?? 0) * 1.5;
      const v2 = 2 + (set[2].holo ? 6 : 0) + (set[2].bonusPoints ?? 0) + (slotsBuf[2] >= 0 ? (slotBonus?.[slotsBuf[2]] ?? 0) : 0) + (set[2].bonusMoney ?? 0) * 1.5;
      const maxV = v0 >= v1 ? (v0 >= v2 ? v0 : v2) : (v1 >= v2 ? v1 : v2);
      const sumOthers = v0 + v1 + v2 - maxV;
      // Reward high-variance Sets where 1 strong 3rd card dwarfs 2 cheap early cards
      const crownLift = maxV * 2 - sumOthers * 0.5;
      score += Math.max(0, crownLift * 1.4);
      if (set[0].holo || set[1].holo || set[2].holo) score += 10;
    }
    if (hasStormPassive) {
      if ((set[0].isWild || set[0].shape === 'squiggle') && (set[1].isWild || set[1].shape === 'squiggle') && (set[2].isWild || set[2].shape === 'squiggle')) {
        score += s.passive.stormTier === 0 ? 32 : s.passive.stormTier === 1 ? 26 : 16;
      }
    }

    // Dynamic Dimension Gate prioritization: fast-tracking +1 trait = ×2 damage jump!
    if (hasDimensionGate && setAdvancesDimensionGate(s, set, slotsBuf, linkedSlots, { bombs, defusers })) {
      score += 42;
    }
    if (score > bestScore + 1) {
      bestScore = score;
      bestSets = [set];
    } else if (score >= bestScore - 1) {
      bestSets.push(set);
    }
  }

  const passiveAware =
    hasCairnPassive || hasEmberPassive || hasLadderPassive || hasMimicPassive || hasMonkeyPassive || hasStormPassive || hasDimensionGate;
  const pickChance =
    gooseHeld
      ? Math.max(care, 0.92)
      : ropeHeld
        ? Math.max(care, 0.8)
        : hasDimensionGate
          ? Math.max(care, focus)
          : passiveAware
            ? Math.max(care, bot.huntsRainbows ? 0.78 : 0.55)
            : care;
  if (bestScore > 0 && bestSets.length > 0 && rng.next() < pickChance) {
    return orderSetForFighter(s, rng.pick(bestSets));
  }
  const safeSet =
    prefer(set => !has(set, snared) && (!gooseHeld || !set.some(c => c.goldenEgg)), gooseHeld ? 0.92 : care) ??
    prefer(set => !has(set, snared));
  return orderSetForFighter(s, safeSet ?? rng.pick(sets));
};

/** Deterministic entry point into the bot's Set chooser for unit tests. */
export const pickBotSet = (s: RunState, sets: Card[][], bot: BotProfile, seed = 1): Card[] | null => {
  if (sets.length === 0) return null;
  return chooseSet(s, sets, bot, createRng(seed), currentModifiers(s));
};

const nearMiss = (cards: Card[], attrs: AttributeName[], rng: Rng): Card[] | null => {
  const pool = rng.shuffle(cards);
  const mask = attrsToMask(attrs);
  const len = pool.length;
  for (let i = 0; i < len; i++) {
    const a = pool[i];
    for (let j = i + 1; j < len; j++) {
      const b = pool[j];
      for (let k = j + 1; k < len; k++) {
        if (countInvalidTripleAttrs(a, b, pool[k], mask) === 1) return [a, b, pool[k]];
      }
    }
  }
  return null;
};

export interface SimOptions {
  /** Pass on every level-up pick, so the fight measures only what was brought in */
  skipPicks?: boolean;
  /** Optional CreateRun overrides (used by Starfall Summit & lab counterfactuals) */
  overrides?: RunOverrides;
  /** Optional run-level relief / Friendly Tailwind modifiers */
  relief?: RunReliefOptions;
  /** Override accumulated features (used by Starfall Summit balance simulations) */
  features?: RunState['features'];
  /** Opt-in lab telemetry: count firings & zero-op firings per rule key */
  trackRuleFirings?: boolean;
}

export const simulateRun = (level: LevelDef, save: AdventureSave, bot: BotProfile, seed: number, plan?: BuildPlan, opts: SimOptions = {}) =>
  playRun(level, plan ? gearUp(save, plan, seed) : save, bot, seed, plan?.chaseRecipes !== false, opts);

const inactivityLimit = (s: RunState): number | null => {
  const m = /(\d+)s inactivity/.exec(s.foe.description ?? '');
  return m ? Number(m[1]) : null;
};

const submit = (s: RunState, picked: Card[], hinted = false): RunState => {
  const v = isValidCombination(picked, s.attributes);
  const canStampForge = s.passives.includes('counterfeit_stamp') && s.passive.stampReady;
  const contraband = !v.isValid && v.invalidAttributes.length === 1 && canStampForge;
  let next: RunState;
  if (v.isValid) {
    next = runReducer(s, { type: 'MATCH', cards: picked, hinted, resolveWeapons: true });
    const ids = next.replacing.length > 0 ? next.replacing : picked.map(c => c.id);
    next = runReducer(next, { type: 'REPLACE', ids });
  } else if (contraband) {
    next = runReducer(s, { type: 'MATCH', cards: picked, contraband: true, resolveWeapons: true });
    const ids = next.replacing.length > 0 ? next.replacing : picked.map(c => c.id);
    next = runReducer(next, { type: 'REPLACE', ids });
  } else {
    next = runReducer(s, { type: 'INVALID', cards: picked });
    next = runReducer(next, { type: 'REPLACE', ids: picked.map(c => c.id) });
  }
  let burnGuard = 0;
  while (next.status === 'playing' && burnGuard++ < 24) {
    const burning = next.board.find(x => x.onFire);
    if (!burning) break;
    next = runReducer(next, { type: 'BURN', card: burning });
  }
  return next;
};

const playRun = (level: LevelDef, save: AdventureSave, bot: BotProfile, seed: number, _chase: boolean, opts: SimOptions = {}) => {
  const rng = createRng(seed ^ 0x9e3779b9);
  let s = createRun(level, save, {
    seed,
    ...(opts.features ? { features: opts.features } : {}),
    ...(opts.overrides ? { overrides: opts.overrides } : {}),
    ...(opts.relief ? { relief: opts.relief } : {}),
    ...(opts.trackRuleFirings ? { trackRuleFirings: true } : {}),
  });
  let guard = 0;
  let viperPreSpotted = false;
  let cachedModsKey: {
    weapons: RunState['weapons'];
    evos: RunState['weaponEvolutions'];
    boardLength: number;
    growth: RunState['growth'];
    mods: Modifiers;
  } | null = null;
  const getMods = (st: RunState): Modifiers => {
    if (
      cachedModsKey &&
      cachedModsKey.weapons === st.weapons &&
      cachedModsKey.evos === st.weaponEvolutions &&
      cachedModsKey.boardLength === st.board.length &&
      cachedModsKey.growth === st.growth
    ) {
      return cachedModsKey.mods;
    }
    const m = currentModifiers(st);
    cachedModsKey = {
      weapons: st.weapons,
      evos: st.weaponEvolutions,
      boardLength: st.board.length,
      growth: st.growth,
      mods: m,
    };
    return m;
  };
  // Panda (`last_stand`): decide once per fight whether to open with the risky 1-heart 2× gambit.
  // In Adventure Mode hearts reset every fight, so players often drop to 1 heart on low-heart fights
  // (<= 5 hearts and no bomb/snare hazard spam) — never throwing away 8–15 hearts on high-hazard elites.
  // In Starfall Summit hearts persist across all 9 floors, so players only intentionally drop to 1 heart
  // when already close (<= 2 hearts, or <= 4 on a Boss) rather than burning 8 persistent hearts on Floor 1.
  const isSummitRun = s.level.id.startsWith('spire-');
  const pandaGambitChance =
    bot.name === 'expert' ? 0.85 : bot.name === 'novice' ? 0.2 : bot.mistakeRate <= 0.06 ? 0.75 : 0.35;
  const pandaDropBudget = isSummitRun ? (s.level.isBoss ? 4 : 2) : 5;
  const hasHeartHazards = Boolean(s.level.rules.hazards?.timeBombs || s.level.rules.hazards?.snares);
  const pandaWantsLastStand =
    s.passives.includes('last_stand') &&
    s.hearts !== null &&
    !s.level.rules.sandbox &&
    !hasHeartHazards &&
    s.hearts <= pandaDropBudget &&
    rng.next() < pandaGambitChance;
  while ((s.status === 'playing' || s.status === 'intermission') && guard++ < 2000) {
    if (s.status === 'intermission') {
      s = runReducer(s, { type: 'NEXT_WAVE' });
      continue;
    }
    // Panda opening gambit: rapidly drop down to 1 heart at fight start to unlock 2× Last Stand damage
    if (
      pandaWantsLastStand &&
      s.matches === 0 &&
      s.hearts !== null &&
      s.hearts > 1 &&
      (s.shields ?? 0) + (s.waveShields ?? 0) === 0 &&
      (!s.parry || s.parry.phase !== 'windup') &&
      (s.timeLeft === null || s.timeLeft > 20) &&
      (s.movesLeft === null || s.movesLeft > s.hearts + 4) &&
      !s.weapons.some(w => w.id === 'glass-sword' && !s.gear.glassBroken)
    ) {
      const dropGoals = chasing(s);
      const safeToDrop =
        !dropGoals.includes('fullHearts') && !dropGoals.includes('noMistakes') && !dropGoals.includes('safe');
      const hotCost = s.board.some(c => c.hot) ? 2 : 1;
      const foeDmgMult = s.foe.getStatModifiers().damageMultiplier || 1;
      const estLoss = Math.max(1, Math.floor(hotCost * foeDmgMult));
      if (safeToDrop && s.hearts - estLoss >= 1) {
        s = runReducer(s, { type: 'TICK', ms: 500 });
        if (s.status !== 'playing') continue;
        const allowCurseDrop = canMatchLockedCurse(s);
        const selDrop = s.board.filter(c => isCardSelectable(c, allowCurseDrop));
        if (selDrop.length >= 3) {
          let badTriple = nearMiss(selDrop, s.attributes, rng);
          if (!badTriple) {
            for (let a = 0; a < selDrop.length - 2 && !badTriple; a++) {
              for (let b = a + 1; b < selDrop.length - 1 && !badTriple; b++) {
                for (let c = b + 1; c < selDrop.length && !badTriple; c++) {
                  const cand = [selDrop[a], selDrop[b], selDrop[c]];
                  if (!isValidCombination(cand, s.attributes).isValid) badTriple = cand;
                }
              }
            }
          }
          if (badTriple) {
            s = submit(s, badTriple);
            continue;
          }
        }
      }
    }
    const fullBoard = s.level.rules.boardSize ?? getBoardSizeForAttributes(s.attributes.length);
    let selectableCount = 0;
    let hasSelectableWild = false;
    for (let bi = 0; bi < s.board.length; bi++) {
      const c = s.board[bi];
      if (isSelectable(c)) {
        selectableCount++;
        if (c.isWild) hasSelectableWild = true;
      }
    }
    const crowd = boardCrowdFactor(selectableCount, fullBoard);
    const sigma = bot.findTimeSigma && bot.findTimeSigma > 0 ? bot.findTimeSigma : 0;
    const pace =
      sigma > 0
        ? Math.min(bot.maxPaceMultiplier ?? 5.0, Math.max(0.3, Math.exp(sampleStandardNormal(rng) * sigma)))
        : 0.6 + rng.next() * 0.8;
    const traits = effectiveDimensions(s);
    const wild = hasSelectableWild ? 0.65 : 1;
    const traitScanSec =
      bot.highTraitSecondsPerAttribute !== undefined && traits > 3
        ? bot.secondsPerAttribute * 3 + bot.highTraitSecondsPerAttribute * (traits - 3)
        : bot.secondsPerAttribute * traits;
    const baseThink =
      bot.baseReactionSec !== undefined && Number.isFinite(bot.baseReactionSec)
        ? Math.max(0, bot.baseReactionSec) + traitScanSec
        : traitScanSec;
    let think = baseThink * pace * crowd * wild;
    if (bot.cognitiveLoadByWeapon || bot.cognitiveLoadByRole) {
      think *= beltCognitiveLoadFactor(s.weapons, bot);
    }
    const slow = pace > 1;
    const goals = chasing(s);
    const uiMods = s.foe.getUIModifiers();
    const runMods = getMods(s);
    // Genuine human visual-scan utility aids:
    // - Keystone Crown pins the top 1–3 hub cards (cutting Set search space without adding damage).
    // - Neat Freak auto-sorts the board by Color → Shape → Number → Shading for cleaner scanning.
    if ((runMods.keystoneCrowns ?? 0) > 0) {
      let crownedOnBoard = 0;
      for (let bi = 0; bi < s.board.length; bi++) {
        if ((s.board[bi].keystoneCount ?? 0) > 0) crownedOnBoard++;
      }
      if (crownedOnBoard > 0) {
        think *= Math.max(0.68, 0.92 - Math.min(3, crownedOnBoard) * 0.08);
      }
    }
    if ((runMods.neatClusterPct ?? 0) > 0) {
      think *= 0.92;
    }
    const stormNeedsUnhinted =
      s.passives.includes('voltaic_storm') && s.passive.stormTier >= 1 && !s.passive.stormSatisfied;
    const canHint =
      s.features.has('hints') &&
      s.stats.hints > 0 &&
      (s.hintCooldownMs ?? 0) <= 0 &&
      !uiMods.disableManualHint &&
      !stormNeedsUnhinted;
    const activeChs = activeChallengesOf(s);
    const hasNoHintsChallenge = activeChs.some(c => c.kind === 'noHints');
    const hintsLeftChallenge = activeChs.find(
      (c): c is Extract<ChallengeDef, { kind: 'hintsLeft' }> => c.kind === 'hintsLeft'
    );
    const conserveHints =
      hasNoHintsChallenge || (hintsLeftChallenge !== undefined && s.stats.hints <= hintsLeftChallenge.n);
    const hintEagerness =
      (runMods.hintHeldDamage ?? 0) > 0 && !goals.includes('useHints')
        ? bot.hintEagerness * 0.5
        : bot.hintEagerness;
    let hinted =
      canHint &&
      (goals.includes('useHints') ||
        (!conserveHints && slow && rng.next() < hintEagerness));
    if (hinted) {
      s = runReducer(s, { type: 'USE_HINT' });
      think *= 0.5;
    }
    const canContraband =
      s.passives.includes('counterfeit_stamp') && s.passive.stampReady;
    const forgeContraband =
      !hinted && canContraband && rng.next() < (bot.name === 'novice' ? 0.5 : 0.75);
    const bold = forgeContraband;
    if (bold) think *= 0.78;
    // Panda at 1 heart: real players verify cards slightly more carefully to protect their final heart
    // (applied BEFORE urgent parry/inactivity/storm rush clamps so Panda never multiplies parryLeft past expiry)
    const pandaAtOneHeart = s.passives.includes('last_stand') && s.hearts === 1;
    if (pandaAtOneHeart) think *= 1.12;
    let rushed = false;
    const limit = inactivityLimit(s);
    if (limit !== null) {
      const left = limit - (s.elapsedMs - s.lastMatchAtMs) / 1000 - 2;
      if (think > left && !hinted && canHint) {
        s = runReducer(s, { type: 'USE_HINT' });
        think *= 0.5;
        hinted = true;
      }
      if (think > left) {
        think = Math.max(1, left);
        rushed = true;
      }
    }
    const focus = bot.parryFocus ?? (bot.name === 'expert' ? 0.96 : bot.huntsRainbows ? 0.85 : 0.6);
    // Storm Jellyfish: rush think inside the 10s Storm survival window without using Hints
    if (stormNeedsUnhinted) {
      const stormSecLeft = Math.max(1, s.passive.stormMsLeft / 1000 - 1.5);
      if (think > stormSecLeft && rng.next() < Math.max(focus, 0.78)) {
        think = Math.max(1, stormSecLeft);
        rushed = true;
      }
    }
    // Sleepy Sloth: invest realistic pre-spot / Coil scan time before Set #1, then snap Set #2 / #3 inside 3s
    // Conservation of scan time: pay realistic pre-spot time before Set #1 (even while waiting on a parry windup)
    if (s.passives.includes('coiled_ambush')) {
      if (s.passive.viperFlurryStep === 0) {
        viperPreSpotted = false;
        const curSets = allSets(s.board, s.attributes, canMatchLockedCurse(s));
        const urgentThreat =
          (s.parry?.phase === 'windup' && s.parry.msLeft <= 4500) ||
          s.board.some(
            c =>
              (c.hasCountdown && (c.countdownTimer ?? 99) <= 5) ||
              (c.hasBomb && (c.bombTimer ?? 99) <= 5) ||
              (c.thornAt !== undefined && c.thornAt - s.elapsedMs <= 4500)
          );
        if (curSets.length >= 2 && !urgentThreat) {
          if (!s.parry || s.parry.phase !== 'windup') {
            think += Math.max(2.2, baseThink * 0.55);
            if (think < 4.8 && rng.next() < 0.45) {
              think = 4.8 + rng.next() * 1.5;
            }
          } else {
            think += 1.4;
          }
          viperPreSpotted = true;
        }
      } else if (s.passive.viperFlurryStep === 1) {
        const chainSec = Math.max(1, Math.floor((s.passive.viperChainMsLeft - 500) / 1000));
        const basePreSpot = bot.name === 'novice' ? 0.6 : bot.name === 'expert' ? 0.92 : 0.84;
        const preSpotChance = s.hearts !== null && s.hearts <= 2 ? Math.max(basePreSpot, 0.94) : basePreSpot;
        if (viperPreSpotted && think > chainSec && rng.next() < preSpotChance) {
          think = Math.max(1, Math.min(2, chainSec));
        } else if (think > chainSec && !hinted && !conserveHints && canHint) {
          // Real players spend an emergency Hint rather than eat a -1♥ Overextend penalty
          s = runReducer(s, { type: 'USE_HINT' });
          think = Math.max(1, Math.min(2, chainSec));
          hinted = true;
        }
      } else if (s.passive.viperFlurryStep === 2) {
        const chainSec = Math.max(1, Math.floor((s.passive.viperChainMsLeft - 500) / 1000));
        const tripleChance = bot.name === 'novice' ? 0.2 : bot.name === 'expert' ? 0.65 : 0.35;
        if (viperPreSpotted && think > chainSec && rng.next() < tripleChance) {
          think = Math.max(1.5, Math.min(2.5, chainSec));
        }
      }
    }
    // March Hare: rhythm-align think toward the 4/4 Beat Pocket when within reach
    if (s.passives.includes('four_four_pocket') && s.setsThisWave > 0 && (!s.parry || s.parry.phase !== 'windup')) {
      const { minMs, maxMs } = botBeatPocketMs(s, runMods.passiveTuning);
      const minNeed = Math.max(1, Math.ceil((minMs - s.passive.hareBeatElapsedMs) / 1000));
      const maxNeed = Math.max(minNeed, Math.floor((maxMs - s.passive.hareBeatElapsedMs) / 1000));
      const rhythmSkill = bot.name === 'expert' ? 0.85 : bot.name === 'novice' ? 0.5 : 0.72;
      if (Math.abs(think - (minNeed + maxNeed) / 2) <= 2.5 && rng.next() < rhythmSkill) {
        think = minNeed + (maxNeed > minNeed && rng.next() < 0.5 ? 1 : 0);
      }
    }
    const parryWaitChance =
      bot.perfectParryWaitChance !== undefined
        ? bot.perfectParryWaitChance
        : bot.name === 'expert'
          ? 0.4
          : 0;
    if (s.parry && s.parry.phase === 'windup') {
      const parryLeft = s.parry.msLeft / 1000 - 1;
      const bounds = perfectWindowBounds(s.parry);
      const perfectWinMs = Math.max(1000, Math.round((bounds.endPct - bounds.startPct) * s.parry.durationMs));
      const perfectEntryMsLeft = Math.round((1 - bounds.startPct) * s.parry.durationMs);
      const targetMsLeft = Math.max(1200, Math.round(perfectEntryMsLeft - Math.min(1000, perfectWinMs * 0.35)));
      if (think > parryLeft && rng.next() < focus) {
        if (!hinted && !conserveHints && canHint) {
          s = runReducer(s, { type: 'USE_HINT' });
          think *= 0.5;
          hinted = true;
        }
        if (think > parryLeft) {
          think = Math.max(1, parryLeft);
          rushed = true;
        }
      } else if (
        parryWaitChance > 0 &&
        s.parry.msLeft > perfectEntryMsLeft &&
        s.parry.msLeft <= perfectEntryMsLeft + 2500 &&
        think < (s.parry.msLeft - targetMsLeft) / 1000 &&
        s.combo === 0 &&
        !((runMods.glassDamage ?? 0) > 0 && !s.gear.glassBroken) &&
        rng.next() < parryWaitChance
      ) {
        think = Math.max(think, (s.parry.msLeft - targetMsLeft) / 1000);
      }
    }
    const ticks = Math.max(1, Math.round(think));
    for (let i = 0; i < ticks && s.status === 'playing'; i++) s = runReducer(s, { type: 'TICK', ms: 1000 });
    if (s.status !== 'playing') continue;

    const allowCurse = canMatchLockedCurse(s);
    const selectableCards = s.board.filter(c => isCardSelectable(c, allowCurse));
    if (selectableCards.length < 3) {
      s = runReducer(s, { type: 'TICK', ms: 1000 });
      continue;
    }
    let sets = allSets(s.board, s.attributes, allowCurse);
    // Crafty Platypus: model realistic human short-term memory on Veiled shells (avoid oracle memory; peek sparingly when stuck or clogged)
    if (s.passives.includes('three_shell_finale') && s.board.some(c => c.veiled)) {
      const shellMemory = bot.name === 'expert' ? 0.80 : bot.name === 'novice' ? 0.42 : 0.62;
      const veiledCards = s.board.filter(c => c.veiled);
      if (rng.next() >= shellMemory) {
        const faceUpSets = sets.filter(set => set.every(c => !c.veiled));
        if (faceUpSets.length > 0 && veiledCards.length < 5) {
          sets = faceUpSets;
        } else if (faceUpSets.length === 0 || veiledCards.length >= 5) {
          const veiled = veiledCards[0];
          if (veiled) s = runReducer(s, { type: 'PEEK_SHELL', cardId: veiled.id });
        }
      }
    }
    const slip =
      rng.next() < bot.mistakeRate * (hinted ? 0.5 : 1) * (rushed ? 2 : 1) * (pandaAtOneHeart ? 0.45 : 1);
    if (bold || !sets.length || slip) {
      const near = bold || rng.next() < bot.nearMissRate ? nearMiss(selectableCards, s.attributes, rng) : null;
      s = submit(s, near ?? rng.shuffle(selectableCards).slice(0, 3));
      continue;
    }
    s = submit(s, chooseSet(s, sets, bot, rng, getMods(s)), hinted);
  }
  return { stars: computeStars(s), coins: s.coins, state: s };
};

export const starDistribution = (level: LevelDef, save: AdventureSave, bot: BotProfile, runs = 60, plan?: BuildPlan) => {
  const dist = [0, 0, 0, 0];
  let coins = 0;
  for (let i = 0; i < runs; i++) {
    const r = simulateRun(level, save, bot, 1000 + i * 7919, plan);
    const won = r.state.status === 'won';
    const ko = won && r.state.endReason === 'defeated';
    const bucket = !won ? 0 : !ko ? 1 : r.stars > 0 ? 3 : 2;
    dist[bucket] += 1;
    coins += r.coins;
  }
  return { dist: dist.map(n => n / runs), avgCoins: coins / runs };
};
