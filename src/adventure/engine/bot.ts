/**
 * Headless bot that plays a level through the same reducer the UI uses.
 * Used to tune foe HP / timers against target star rates. It plays the save
 * it is given, or with a BuildPlan gears up first like a player at the
 * preview (botBuilds.ts: skill nodes for the stars earned, charms, evolutions).
 */
import { setWouldGrow } from './growth';
import type { AttributeName, Card } from '@/types';
import { isValidCombination } from '@/utils/gameUtils';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { getBoardSizeForAttributes } from '@/utils/gameConfig';
import type { AdventureSave, ChallengeDef, LevelDef, RunReliefOptions, RunState } from '../types';
import { createRng, type Rng } from './rng';
import { computeStars, createRun, runReducer, type RunOverrides } from './run';
import { setMatchesCounter } from './parry';
import {
  activeLocksOf,
  adaptParryRequirement,
  currentDimensionStep,
  effectiveDimensions,
  setAdvancesDimensionGate,
} from './dimensions';
import { allSets, canMatchLockedCurse, countDifferentAttributes, isAllUniqueMatch, isCardSelectable, isRainbowMatch, isSelectable } from './sets';
import { matchesTutorialPattern, tutorialMissingPattern } from './openingTutorial';
import { albumPageOf } from './gear';
import type { Modifiers } from '../rules/types';
import { growthModifiers } from '../data/weaponGrowth';
import { setAdvancesChargingEvo } from './evolutions';
import { challengeCount } from './challenges';
import { isCardEmber, snareTarget } from './fight';
import { isCardHazard, isCardMarked, isCardSticky } from './cardPredicates';
import { beatPocketForValues, patientWindowMsForMods } from './passives';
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

const trapCards = (s: RunState) => {
  const defusers = new Set<string>();
  const snared = new Set<string>();
  s.board.forEach((c, i) => {
    if (!c.snare) return;
    snared.add(c.id);
    const t = snareTarget(i, c.snare, s.board.length);
    if (t !== null) defusers.add(s.board[t].id);
  });
  const bombs = new Set([...s.timeBombIds, ...s.board.filter(c => c.hasBomb || c.hasCountdown).map(c => c.id)]);
  return { defusers, snared, bombs };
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

/** Standing modifiers currently live on `s` (weapons, skill nodes, scaling passive, active evolutions & growth). */
const currentModifiers = (s: RunState): Modifiers =>
  modifiersOf({
    skillNodes: s.skillNodes,
    weapons: s.weapons,
    weaponEvolutions: s.weaponEvolutions,
    scalingPassive: s.scalingPassive,
    growth: growthModifiers(s.growth ?? {}),
    boardLength: s.board.length,
    blankEvolutionRules: s.blankEvolutionRules,
  });

/** Count how many currently charging weapon evolutions a candidate Set actively advances. */
const countChargingEvosAdvanced = (
  s: RunState,
  set: readonly Card[],
  slots: readonly number[],
  linkedSlots: ReadonlySet<number>,
): number => {
  if (s.weaponEvolutions.length === 0) return 0;
  let hits = 0;
  for (const t of s.weaponEvolutions) {
    if (t.phase !== 'charging') continue;
    if (setAdvancesChargingEvo(s, set, slots, linkedSlots, t)) {
      hits += t.almostReady ? 2 : 1;
    }
  }
  return hits;
};

/** Monkey: reorder `[c0, c1, c2]` ascending by value so the highest-value / stance-synergistic card lands at index 2 (3rd tap). */
const orderSetForFighter = (s: RunState, set: Card[]): Card[] => {
  if (!s.passives.includes('third_card_crown') || set.length !== 3) return set;
  const sp = s.scalingPassive;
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
    if (sp === 'monkey_golden_finale') {
      if ((c.bonusPoints ?? 0) > 0 || c.holo || (c.bonusMoney ?? 0) > 0 || slotPow > 0) r += 45;
    } else if (sp === 'monkey_bounty_king') {
      if (isCardMarked(c, s.gear.bounty) || isCardSticky(c) || isCardHazard(c)) r += 55;
    } else if (sp === 'monkey_trickster_hoard') {
      if (c.holo || (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || slotPow > 0) r += 30;
    }
    return r;
  };
  return [...set].sort((a, b) => rank(a) - rank(b));
};

/** March Hare beat pocket bounds mirrored for bot pacing (accounts for skill-tree widening & Conductor's Encore). */
const botBeatPocketMs = (s: RunState, pt?: Readonly<Record<string, number>>): { minMs: number; maxMs: number } =>
  beatPocketForValues(
    2200 + (pt?.['beat.minMs'] ?? 0),
    4400 + (pt?.['beat.maxMs'] ?? 0),
    s.attributes.length,
    s.scalingPassive === 'hare_fermata_overture' ? 0.25 : 0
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
  const has = (set: Card[], ids: Set<string>) => set.some(c => ids.has(c.id));
  const prefer = (pred: (set: Card[]) => boolean, chance = care) => {
    const hits = sets.filter(pred);
    return hits.length && rng.next() < chance ? rng.pick(hits) : null;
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
  s.board.forEach((c, i) => slotById.set(c.id, i));
  const linkedSlots = new Set<number>();
  for (const conn of s.connections) {
    linkedSlots.add(conn.positionA);
    linkedSlots.add(conn.positionB);
  }

  const goalPick = (goal: Goal): Card[] | null => {
    switch (goal) {
      case 'evolutions':
        return prefer(set => {
          const slots = set.map(c => slotById.get(c.id) ?? -1);
          return countChargingEvosAdvanced(s, set, slots, linkedSlots) > 0;
        }, focus);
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
    const effCounter = adaptParryRequirement(s.parry.spec.counter, s.attributes, activeLocksOf(s));
    if (effCounter.kind !== 'any') {
      picked = prefer(set => setMatchesCounter(set, s.attributes, effCounter), focus);
    }
  }
  picked ??= prefer(set => set.some(c => c.thornAt !== undefined && c.thornAt - s.elapsedMs <= 8000), focus);
  for (const goal of chasing(s)) picked ??= goalPick(goal);
  picked ??= prefer(set => has(set, bombs) || has(set, defusers), focus);
  if (picked) return orderSetForFighter(s, picked);

  const hasCairnPassive = s.passives.includes('living_monument');
  const hasCairnOnBoard = hasCairnPassive && s.board.some(c => (c.cairnTier ?? 0) > 0);
  const hasEmberPassive = s.passives.includes('crucible_blaze');
  const hasEmberOnBoard = hasEmberPassive && s.board.some(isCardEmber);
  const hasLadderPassive = s.passives.includes('chromatic_ladder');
  const hasMimicPassive = s.passives.includes('three_shell_finale');
  const hasVeiledOnBoard = hasMimicPassive && s.board.some(c => Boolean(c.veiled));
  const veiledCountOnBoard = hasMimicPassive ? s.board.filter(c => Boolean(c.veiled)).length : 0;
  const hasMonkeyPassive = s.passives.includes('third_card_crown');
  const hasStormPassive = s.passives.includes('voltaic_storm');

  const mirrorHeld = (m.mirrorDamage ?? 0) > 0;
  const mirrorSlots = new Set<number>();
  if (mirrorHeld) {
    for (const i of s.gear.lastSetSlots) mirrorSlots.add(i);
    const depth = Math.round(m.mirrorDepth ?? 0);
    for (let k = 0; k < Math.min(depth, s.gear.mirrorMemory.length); k++) {
      for (const i of s.gear.mirrorMemory[k]) mirrorSlots.add(i);
    }
  }

  const ropeHeld = (m.tightropeDamage ?? 0) > 0 && s.gear.lastSetSlots.length > 0;
  const ropeSlots = new Set<number>();
  if (ropeHeld) {
    for (const i of s.gear.lastSetSlots) {
      ropeSlots.add(i);
      for (const adj of getAdjacentIndices(i, s.board.length)) ropeSlots.add(adj);
    }
  }

  const albumHeld = (m.albumDamage ?? 0) > 0;
  const bountyHeld = (m.bountyDamage ?? 0) > 0 && s.gear.bounty !== null;
  const tarHeld = (m.tarDamage ?? 0) > 0;
  const oddHeld = (m.oddOneOutDamage ?? 0) > 0;
  const chestThreshold = (m.chestStart ?? 12) + 3 * (m.chestGrowth ?? 4);
  const surgeMult = s.surge?.active ? 1.5 : 1;
  const decoySight =
    bot.name === 'expert'
      ? 0.3
      : bot.name === 'average'
        ? 0.15
        : bot.name === 'novice'
          ? 0.05
          : bot.huntsRainbows
            ? 0.2
            : 0.05;
  const nAttrs = s.attributes.length;

  let bestScore = -Infinity;
  let bestSets: Card[][] = [];

  for (const set of sets) {
    let score = 0;
    let diffCache: number | null = null;
    const getDiff = () => (diffCache ??= countDifferentAttributes(set, s.attributes));
    const slots = set.map(c => slotById.get(c.id) ?? -1);
    const isRb = rainbow(set);
    let wantedCount = 0;
    let bonusPtsCards = 0;
    let linkedCount = 0;
    let touchesRope = false;
    let touchesMirror = false;
    let hasTar = false;
    let hasShacklePair = false;
    let hasSoloShackle = false;
    let hasDecoyPair = false;

    for (let i = 0; i < set.length; i++) {
      const c = set[i];
      const slot = slots[i];
      if (c.holo) score += 12 * surgeMult;
      if (c.marked) score += 8;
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
      if (c.magnet) score += 10;
      if (c.twinOf) score += 9;
      if (c.shackle) {
        if (set.some(o => o.id === c.shackle)) hasShacklePair = true;
        else hasSoloShackle = true;
      }
      if (c.decoyOf && set.some(o => o.id === c.decoyOf)) hasDecoyPair = true;
      if (bountyHeld && !c.isWild && cardAttrValue(c, s.gear.bounty!.attribute) === s.gear.bounty!.value) {
        wantedCount += 1;
      }
      if (tarHeld && c.tar !== undefined) hasTar = true;
      if ((c.bonusPoints ?? 0) >= 4) bonusPtsCards += 1;
      if (slot >= 0) {
        const slotPow = s.slotBonus?.[slot] ?? 0;
        if (slotPow > 0) score += Math.min(18, slotPow * 1.5);
        if (linkedSlots.has(slot)) linkedCount += 1;
        if (ropeHeld && ropeSlots.has(slot)) touchesRope = true;
        if (mirrorHeld && mirrorSlots.has(slot)) touchesMirror = true;
      }
      if (snared.has(c.id)) score -= 22;
    }

    if (hasShacklePair) score += 14;
    if (hasSoloShackle) score -= 8;
    if (hasDecoyPair && rng.next() < decoySight) score += 10;
    if (wantedCount > 0) score += wantedCount * 5;
    if (hasTar) score += 7;
    if (bonusPtsCards > 0) score += Math.min(15, bonusPtsCards * 5);
    if (linkedCount > 0) score += linkedCount * 4;
    if (ropeHeld) score += touchesRope ? 10 : -12;
    if (mirrorHeld && touchesMirror) score += 7;
    if (albumHeld && albumPageOf(set, s.attributes, s.gear.album, s.gear.albumPages) !== null) score += 8;
    if (oddHeld) {
      const d = getDiff();
      if (d === 1 || (nAttrs >= 4 && d === nAttrs - 1)) score += 8;
    }
    if (setWouldGrow(s, set, s.attributes)) score += 6;
    const evoHits = countChargingEvosAdvanced(s, set, slots, linkedSlots);
    if (evoHits > 0) score += evoHits * 9;
    if (bot.huntsRainbows && hasRainbowPayoff && isRb) {
      score += 11 * surgeMult;
    }

    // 8 Brotato fighters: passive-aware Set scoring
    if (hasCairnPassive) {
      const cairns = set.filter(c => (c.cairnTier ?? 0) > 0);
      if (cairns.length >= 2) score += 42;
      else if (cairns.some(c => (c.cairnTier ?? 0) >= 3)) score += 36;
      else if (cairns.length === 1) score += 24 + (cairns[0].cairnErosion === 1 ? 10 : 0);
      else if (hasCairnOnBoard) score -= 10;
    }
    if (hasEmberPassive) {
      let emberHits = 0;
      for (const c of set) {
        if (c.emberUntil !== undefined) {
          emberHits += 1;
          score += c.emberUntil - s.elapsedMs <= 2500 ? 30 : 18;
        } else if (c.emberSetsLeft !== undefined) {
          emberHits += 1;
          score += c.emberSetsLeft <= 1 ? 30 : 18;
        }
      }
      if (emberHits === 0 && hasEmberOnBoard) score -= 12;
    }
    if (hasLadderPassive) {
      const diff = getDiff();
      const prev = s.passive.prismPrevDiff;
      if (prev > 0 && diff > prev) {
        score += diff === prev + 1 ? 26 : 20;
      } else if (prev > 0 && diff === prev && !s.passive.prismFreeNote) {
        score -= 32;
      } else if ((prev === 0 || prev >= nAttrs) && diff === 1) {
        score += 14;
      }
    }
    if (hasMimicPassive) {
      const veiledInSet = set.filter(c => Boolean(c.veiled)).length;
      const chain = s.passive.platypusBlindChain ?? 0;
      const multiWanted =
        veiledCountOnBoard >= 3 ||
        (m.passiveTuning?.['mimic.multiShellStep'] ?? 0) > 0 ||
        (m.passiveTuning?.['glass.octopus'] ?? 0) > 0 ||
        s.scalingPassive === 'octopus_kraken_choreography' ||
        s.scalingPassive === 'octopus_grand_prestige' ||
        s.scalingPassive === 'octopus_ink_mirror';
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
      const vals = set
        .map((c, idx) => {
          const sl = slots[idx];
          const slotPow = sl >= 0 ? (s.slotBonus?.[sl] ?? 0) : 0;
          return 2 + (c.holo ? 6 : 0) + (c.bonusPoints ?? 0) + slotPow + (c.bonusMoney ?? 0) * 1.5;
        })
        .sort((a, b) => a - b);
      // Reward high-variance Sets where 1 strong 3rd card dwarfs 2 cheap early cards
      const crownLift = vals[2] * 2 - (vals[0] + vals[1]) * 0.5;
      score += Math.max(0, crownLift * 1.4);
      if (set.some(c => Boolean(c.holo))) score += 10;
    }
    if (hasStormPassive) {
      const isAllBolt = set.every(c => c.isWild || c.shape === 'squiggle');
      if (isAllBolt) {
        score += s.passive.stormTier === 0 ? 32 : s.passive.stormTier === 1 ? 26 : 16;
      }
    }

    // 1-Max-HP Glass Cannon keystone piloting: maximize fighter-specific damage triggers & avoid snares
    const pt = m.passiveTuning;
    if ((pt?.['glass.lockOneHp'] ?? 0) > 0) {
      if (has(set, snared)) score -= 35;
      if ((pt?.['glass.corgi'] ?? 0) > 0) {
        const bonusCards = set.filter(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo)).length;
        score += bonusCards * 20;
      }
      if ((pt?.['glass.penguin'] ?? 0) > 0 && isRb) score += 22;
      if ((pt?.['glass.frog'] ?? 0) > 0 && isRb) score += 16;
      if ((pt?.['glass.jellyfish'] ?? 0) > 0 && set.every(c => c.isWild || c.shape === 'squiggle')) score += 20;
      if ((pt?.['glass.octopus'] ?? 0) > 0 && set.filter(c => Boolean(c.veiled)).length >= 2) score += 26;
      if ((pt?.['glass.monkey'] ?? 0) > 0 && set.some(c => Boolean(c.holo) || (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || isCardMarked(c, s.gear.bounty))) {
        score += 20;
      }
    }

    // Dynamic Dimension Gate prioritization: fast-tracking +1D = ×10 damage jump!
    if (setAdvancesDimensionGate(s, set, slots, linkedSlots, { bombs, defusers })) {
      score += 42;
    }

    // Late-term Scaling Passive-aware Set piloting (all 14 fighters)
    const sp = s.scalingPassive;
    if (sp) {
      const concrete = set.filter(c => !c.isWild);
      const isSameNum = concrete.length <= 1 || concrete.every(c => c.number === concrete[0].number);
      const is123 = concrete.length > 1 && new Set(concrete.map(c => c.number)).size === concrete.length;
      const hasMarked = set.some(c => isCardMarked(c, s.gear.bounty));
      const hasHolo = set.some(c => Boolean(c.holo));
      const hasBonus = set.some(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || Boolean(c.holo));
      const isAllOrange = concrete.length <= 1 || concrete.every(c => c.color === 'red');
      const isAllBolt = set.every(c => c.isWild || c.shape === 'squiggle');

      switch (sp) {
        case 'fox_phantom_heist':
          if (s.combo >= 4) score += hasMarked ? 30 : -14;
          break;
        case 'penguin_aurora_refraction':
          score += hasHolo ? 24 : -10;
          break;
        case 'corgi_golden_retriever':
          score += hasBonus ? 24 : -12;
          break;
        case 'axolotl_coral_network':
          score += linkedCount > 0 ? 20 : -10;
          break;
        case 'cairn_avalanche_quarry': {
          const cairns = set.filter(c => (c.cairnTier ?? 0) > 0);
          if (cairns.length >= 2) score += 26;
          else if (cairns.length === 1 && (cairns[0].cairnTier ?? 0) >= 3) score -= 14;
          break;
        }
        case 'drake_white_hot_furnace': {
          let wh = 0;
          for (const c of set) {
            if ((c.emberUntil !== undefined && c.emberUntil - s.elapsedMs <= 2500) || c.emberSetsLeft === 1) wh += 1;
          }
          if (wh > 0) score += 22 * wh;
          break;
        }
        case 'drake_ash_phoenix':
          if (set.some(isCardHazard)) score += 24;
          break;
        case 'drake_solar_flare': {
          const embers = set.filter(isCardEmber).length;
          if (isAllOrange) score += 24;
          if (embers >= 2) score += 26;
          break;
        }
        case 'frog_spectrum_cascade':
          if (is123) score += 24;
          if (isSameNum) score -= 26;
          break;
        case 'raccoon_black_market_syndicate':
          if (hasMarked) score += s.passive.stampReady ? 22 : 30;
          break;
        case 'octopus_grand_prestige': {
          const vc = set.filter(c => Boolean(c.veiled)).length;
          if (vc >= 2) score += 24;
          break;
        }
        case 'octopus_ink_mirror': {
          const vc = set.filter(c => Boolean(c.veiled)).length;
          if (vc >= 3) score += 32;
          else if (vc >= 1) score += 16;
          break;
        }
        case 'octopus_kraken_choreography': {
          const vc = set.filter(c => Boolean(c.veiled)).length;
          if (vc >= 2) score += 34;
          break;
        }
        case 'monkey_golden_finale':
          if (hasBonus) score += 26;
          break;
        case 'monkey_bounty_king':
          if (set.some(c => isCardMarked(c, s.gear.bounty) || isCardSticky(c) || isCardHazard(c))) score += 30;
          else score -= 12;
          break;
        case 'monkey_trickster_hoard':
          if (hasBonus || hasMarked) score += 22;
          else score -= 14;
          break;
        case 'jellyfish_voltaic_conduit':
          if (isAllBolt) score += 24;
          break;
        case 'hare_fermata_overture':
          if (isSameNum) score += 22;
          break;
        default:
          break;
      }
    }

    if (score > bestScore + 1) {
      bestScore = score;
      bestSets = [set];
    } else if (score >= bestScore - 1) {
      bestSets.push(set);
    }
  }

  const hasDimensionGate = Boolean(currentDimensionStep(s)?.gate);
  const passiveAware =
    hasCairnPassive || hasEmberPassive || hasLadderPassive || hasMimicPassive || hasMonkeyPassive || hasStormPassive || Boolean(s.scalingPassive) || hasDimensionGate;
  const pickChance = ropeHeld
    ? Math.max(care, 0.8)
    : hasDimensionGate
      ? Math.max(care, focus)
      : passiveAware
        ? Math.max(care, bot.huntsRainbows ? 0.78 : 0.55)
        : care;
  if (bestScore > 0 && bestSets.length > 0 && rng.next() < pickChance) {
    return orderSetForFighter(s, rng.pick(bestSets));
  }
  return orderSetForFighter(s, prefer(set => !has(set, snared)) ?? rng.pick(sets));
};

/** Deterministic entry point into the bot's Set chooser for unit tests. */
export const pickBotSet = (s: RunState, sets: Card[][], bot: BotProfile, seed = 1): Card[] | null => {
  if (sets.length === 0) return null;
  return chooseSet(s, sets, bot, createRng(seed), currentModifiers(s));
};

const nearMiss = (cards: Card[], attrs: AttributeName[], rng: Rng): Card[] | null => {
  const pool = rng.shuffle(cards);
  for (let i = 0; i < pool.length; i++)
    for (let j = i + 1; j < pool.length; j++)
      for (let k = j + 1; k < pool.length; k++) {
        const v = isValidCombination([pool[i], pool[j], pool[k]], attrs);
        if (!v.isValid && v.invalidAttributes.length === 1) return [pool[i], pool[j], pool[k]];
      }
  return null;
};

export interface SimOptions {
  /** Pass on every level-up pick, so the fight measures only what was brought in */
  skipPicks?: boolean;
  /** Optional CreateRun overrides (used by Starfall Summit & lab counterfactuals) */
  overrides?: RunOverrides;
  /** Optional run-level relief / Friendly Tailwind / Starfall Cauldron wager modifiers */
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
  const graceUsed = !v.isValid && v.invalidAttributes.length === 1 && (s.stats.graces > 0 || canStampForge);
  let next: RunState;
  if (v.isValid) {
    next = runReducer(s, { type: 'MATCH', cards: picked, graceUsed: false, hinted, resolveWeapons: true });
    const ids = next.replacing.length > 0 ? next.replacing : picked.map(c => c.id);
    next = runReducer(next, { type: 'REPLACE', ids });
  } else if (graceUsed) {
    next = runReducer(s, { type: 'GRACE_SAVE', cards: picked });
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
  let cachedModsKey: {
    weapons: RunState['weapons'];
    evos: RunState['weaponEvolutions'];
    boardLength: number;
    growth: RunState['growth'];
    nodes: RunState['skillNodes'];
    mods: Modifiers;
  } | null = null;
  const getMods = (st: RunState): Modifiers => {
    if (
      cachedModsKey &&
      cachedModsKey.weapons === st.weapons &&
      cachedModsKey.evos === st.weaponEvolutions &&
      cachedModsKey.boardLength === st.board.length &&
      cachedModsKey.growth === st.growth &&
      cachedModsKey.nodes === st.skillNodes
    ) {
      return cachedModsKey.mods;
    }
    const m = currentModifiers(st);
    cachedModsKey = {
      weapons: st.weapons,
      evos: st.weaponEvolutions,
      boardLength: st.board.length,
      growth: st.growth,
      nodes: st.skillNodes,
      mods: m,
    };
    return m;
  };
  while ((s.status === 'playing' || s.status === 'intermission') && guard++ < 2000) {
    if (s.status === 'intermission') {
      s = runReducer(s, { type: 'NEXT_WAVE' });
      continue;
    }
    const fullBoard = s.level.rules.boardSize ?? getBoardSizeForAttributes(s.attributes.length);
    const selectableCount = s.board.filter(isSelectable).length;
    const crowd = boardCrowdFactor(selectableCount, fullBoard);
    const sigma = bot.findTimeSigma && bot.findTimeSigma > 0 ? bot.findTimeSigma : 0;
    const pace =
      sigma > 0
        ? Math.min(bot.maxPaceMultiplier ?? 5.0, Math.max(0.3, Math.exp(sampleStandardNormal(rng) * sigma)))
        : 0.6 + rng.next() * 0.8;
    const traits = effectiveDimensions(s);
    const wild = s.board.some(c => c.isWild && isSelectable(c)) ? 0.65 : 1;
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
    const stormNeedsUnhinted =
      s.passives.includes('voltaic_storm') && s.passive.stormTier >= 1 && !s.passive.stormSatisfied;
    const canHint =
      s.features.has('hints') &&
      s.stats.hints > 0 &&
      (s.hintCooldownMs ?? 0) <= 0 &&
      !uiMods.disableManualHint &&
      !stormNeedsUnhinted;
    const hintsLeftChallenge = activeChallengesOf(s).find(
      (c): c is Extract<ChallengeDef, { kind: 'hintsLeft' }> => c.kind === 'hintsLeft'
    );
    const conserveHints = hintsLeftChallenge !== undefined && s.stats.hints <= hintsLeftChallenge.n;
    const hintEagerness =
      s.scalingPassive === 'axolotl_prophetic_tide' && s.stats.hints >= 2
        ? Math.max(bot.hintEagerness, 0.85)
        : (runMods.hintHeldDamage ?? 0) > 0 && !goals.includes('useHints')
          ? bot.hintEagerness * 0.5
          : bot.hintEagerness;
    let hinted =
      canHint &&
      (goals.includes('useHints') ||
        (s.scalingPassive === 'axolotl_prophetic_tide' && s.stats.hints >= 2 && rng.next() < hintEagerness) ||
        (!conserveHints && slow && rng.next() < hintEagerness));
    if (hinted) {
      s = runReducer(s, { type: 'USE_HINT' });
      think *= 0.5;
    }
    const graces = s.features.has('graces') ? s.stats.graces : 0;
    const canContraband =
      s.passives.includes('counterfeit_stamp') && (s.passive.stampReady || graces > 0);
    const forgeContraband =
      !hinted && canContraband && rng.next() < (bot.name === 'novice' ? 0.5 : 0.75);
    const bold = forgeContraband || (!hinted && graces > 0 && goals.includes('graceSaves') && pace > 0.8);
    if (bold) think *= forgeContraband ? 0.78 : 0.5;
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
    // Snap Viper: invest realistic pre-spot / Coil scan time before Set #1, then snap Set #2 / #3 inside 3s
    if (s.passives.includes('coiled_ambush')) {
      if (s.passive.viperFlurryStep === 0) {
        if (!s.parry || s.parry.phase !== 'windup') {
          const curSets = allSets(s.board, s.attributes, canMatchLockedCurse(s));
          if (curSets.length >= 2) {
            think += 1.8;
            if (think < 4.5 && rng.next() < 0.45) {
              think = 4.5 + rng.next() * 1.5;
            }
          }
        }
      } else if (s.passive.viperFlurryStep === 1) {
        const chainSec = Math.max(1, Math.floor((s.passive.viperChainMsLeft - 500) / 1000));
        const preSpotChance = bot.name === 'novice' ? 0.6 : bot.name === 'expert' ? 0.92 : 0.84;
        if (think > chainSec && rng.next() < preSpotChance) {
          think = Math.max(1, Math.min(2, chainSec));
        }
      } else if (s.passive.viperFlurryStep === 2) {
        const chainSec = Math.max(1, Math.floor((s.passive.viperChainMsLeft - 500) / 1000));
        const baseTriple = bot.name === 'novice' ? 0.2 : bot.name === 'expert' ? 0.65 : 0.35;
        const tripleChance = Math.min(0.92, baseTriple + (s.scalingPassive === 'viper_neurotoxin_fangs' ? 0.25 : 0));
        if (think > chainSec && rng.next() < tripleChance) {
          think = Math.max(1, Math.min(2, chainSec));
        }
      }
    }
    // Emperor Penguin (`penguin_permafrost_canvas` or `penguin-glass-1` Brittle Ice): pace patient shots cleanly when safe
    if (
      (s.scalingPassive === 'penguin_permafrost_canvas' || (runMods.passiveTuning?.['glass.penguin'] ?? 0) > 0) &&
      (!s.parry || s.parry.phase !== 'windup') &&
      s.combo === 0
    ) {
      const needSec = Math.ceil(patientWindowMsForMods(runMods.passiveTuning, s.attributes.length) / 1000);
      if (think < needSec && think >= needSec - 2.5 && rng.next() < (bot.name === 'expert' ? 0.8 : 0.55)) {
        think = needSec;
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
        s.parry.msLeft > 3500 &&
        s.parry.msLeft <= 5500 &&
        think < (s.parry.msLeft - 3000) / 1000 &&
        s.combo === 0 &&
        !((runMods.glassDamage ?? 0) > 0 && !s.gear.glassBroken) &&
        rng.next() < parryWaitChance
      ) {
        think = Math.max(think, (s.parry.msLeft - 2500) / 1000);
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
      const peekPunished = s.scalingPassive === 'octopus_grand_prestige' || s.scalingPassive === 'octopus_ink_mirror';
      if (rng.next() >= shellMemory) {
        const faceUpSets = sets.filter(set => set.every(c => !c.veiled));
        if (faceUpSets.length > 0 && (veiledCards.length < 5 || peekPunished)) {
          sets = faceUpSets;
        } else if (faceUpSets.length === 0 || (!peekPunished && veiledCards.length >= 5)) {
          const veiled = veiledCards[0];
          if (veiled) s = runReducer(s, { type: 'PEEK_SHELL', cardId: veiled.id });
        }
      }
    }
    const slip = rng.next() < bot.mistakeRate * (hinted ? 0.5 : 1) * (rushed ? 2 : 1);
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
    dist[r.stars] += 1;
    coins += r.coins;
  }
  return { dist: dist.map(n => n / runs), avgCoins: coins / runs };
};
