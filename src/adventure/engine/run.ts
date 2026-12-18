/**
 * The adventure run engine: one attempt at one level.
 *
 * `createRun` builds the starting state; `runReducer` applies actions.
 * Randomness goes through a seeded RNG stored in state and time through
 * `elapsedMs`, so a run is replayable from (seed, actions). The headless
 * balance bot (engine/bot.ts) drives this same reducer.
 *
 * Every action ends the same way: queued fight events are resolved against
 * the live rules (rules/engine.ts `drain`), per-weapon timed evolutions are
 * evaluated, then `resolve` decides what's next.
 */
import type { AttributeName, BoardConnection, Card, CardReward, Color, PlayerStats, Shape, Weapon } from '@/types';
import type { EnemyEvent } from '@/types/enemy';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import { MATCH_REWARDS, getBoardSizeForAttributes } from '@/utils/gameConfig';
import { getAdjacentIndices, isAllCircleSet, orderExplosionWaveIndices, orderFireWaveIndices } from '@/utils/weaponEffects';
import { ATTRIBUTE_VALUES, isValidCombination } from '@/utils/gameUtils';
import { resolveMatch } from '@/utils/matchResolution';
import { getLinkedDestructionPositions, selectPositionsToConnect } from '@/utils/connectionUtils';
import { DEFAULT_PLAYER_STATS, rollBridgeEffects } from '@/utils/gameDefinitions';
import { createInitialRoundStats } from '@/game/roundStats';
import type {
  AdventureSave,
  AdventureWeapon,
  BeltBadge,
  FeatureFlag,
  FightLogMathItem,
  LevelDef,
  ParrySpec,
  PassiveId,
  RunAction,
  RunEventType,
  RunReliefOptions,
  RunState,
  SetFollowUpItem,
  SummitRunScaling,
  SynergyAttrId,
} from '../types';
import type { Effect, WeaponTriggerKind } from '../rules/types';
import { createRng } from './rng';
import { rollEntropyProc, seedProcAccumulator, shouldUseEntropy } from './entropy';
import {
  allSets,
  canMatchLockedCurse,
  countDifferentAttributes,
  differingAttributes,
  hasAnySet,
  isAllUniqueMatch,
  isAscendingMatch,
  isCardSelectable,
  isGeoMatch,
  isRainbowMatch,
  isSelectable,
  primaryMatchLabel,
} from './sets';
import { boardVariety, buildDeck, deckCopies, kindsOfSet } from './dealer';
import {
  createOpeningTutorialState,
  dealOpeningTutorialPhaseBoard,
  recordOpeningTutorialMatch,
  shouldUseOpeningTutorial,
  tutorialAttributesForPhase,
  tutorialHpFloor,
} from './openingTutorial';
import { applyWeaponToStats, fighterPassives, resolveWholeStats, startingLoadout, type LoadoutOptions } from '../loadout';
import { getArmoryWeapon, getSwappedArmoryWeapon, understudyOf, understudyRightCopies } from '../data/armory';
import { ownerOfEvent } from '../data/weaponGuide';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import {
  createInitialFightMetrics,
  createInitialSynergyCounters,
} from '../data/synergy';
import { weaponBuilds } from '../weaponLevels';
import { createFoe } from '../data/foes';
import { BASE_RULES, rollCoinCardValue, TRICK_RULES } from '../data/rules';
import { evalEvoFormula } from '../data/evoScaling';
import { PASSIVES } from '../data/passives';
import { PARRY_RULES } from '../data/parry';
import {
  challengeProgress,
  computeRunCompletedChallengeIds,
  computeRunEarnedStars,
  evaluateChallenge,
  evaluateLevelChallenges,
} from './challenges';
import { levelChallengesOf } from '../data/levelChallenges';
import { applyUnparriedStrike, initParryState, reconcileActiveParryWindup, resolveParryOnSet, setMatchesCounter, tickParry } from './parry';
import {
  addBranchingConnection, addCoins, addConnection, addHints, addRandomConnections, addTime, begin, bumpSynergy,
  chanceStatsOf, clearCardLocks, COLLATERAL_DAMAGE, consumeShieldHit, consumeTriggeredConnections, dealDamage, destroyCards, drawCard, effectiveLinkDamageMult, emit,
  empowerBoard, enqueue, ensureBoardHasSet, ensureMutableDeck, ensureMutableRoundStatsMatch, ensureSlotBonus, ensureSlotBonusBySource, finish, flushRevealedCards, foeMultiplier, GRID_COLS, growBoard, heal, hurt,
  igniteCardSlots, isCardEmber, isShadingActiveNow, lastStandMultiplier, MAX_ECHOES_PER_ACTION, MAX_SHIELDS, mods, newLinkSlots, notifyBridgeTriggered, notifyEvoEvent,
  passiveTuningOf, pruneSimplifiedAttributes, recordFmColorSet, recordWeaponEffectTriggered, recycle, refill, reflashVeiledShells, refreshSources, removeBoardSlots, returnToDeck, rollBridges, setSynergy, snareTarget,
  syncEnemyCounters, syncLiveSynergy, syncTraps, toDeckCard, totalShields, touchable, updateCards,
  MAX_BOARD, MAX_BURNS_PER_ACTION, type AutoSetOptions, type Draft, type FightHooks, type SetDamageFold, TIME_HEADROOM,
  CLOCK_SLOW_CAP_PCT,
} from './fight';
import {
  cardMarkCount,
  cleanseHazardCard,
  isCardCrackedSticky,
  isCardHazard,
  isCardMarked,
  isCardSticky,
  isCardStickyOrCracked,
  isCardWanted,
} from './cardPredicates';
import {
  effectiveWeaponIdAt,
  getWeaponEvolution,
  liveSources,
} from './sources';
import { recordFightStart, recordLog } from './fightLog';
import { afterSetGear, gearSetBonus, holdCards, initGear, onMistakeGear, onWaveStartGear, resolveTwins, syncGear, tarRows, tickGear, type GearSet } from './gear';
import {
  ascendEvolutions,
  ascendWeaponEvolution,
  chargeWeaponEvolutions,
  endEvolution,
  suppressEvolution,
  evaluateWeaponEvolutionsOnSet,
  evaluateWeaponEvolutionsOnEvent,
  extendEvolutions,
  igniteWeaponEvolution,
  initWeaponEvolutions,
  setAdvancesChargingEvo,
  syncWeaponEvolutions,
  tickEvolutions,
  type SetEvalTelemetry,
} from './evolutions';
import { growthModifiers, WEAPON_GROWTH } from '../data/weaponGrowth';
import { handleGrowthSignal, isHintedSet, noteGrowth, seedGrowth } from './growth';
import { executeTrapReverseBlast, placeOpeningTraps, resolveTrapsOnSet, springSnares, tickTimeBombs } from './hazards';
import {
  activeLocksOf,
  activeSimplifiedTraits,
  adaptParryRequirement,
  advanceDimensionOnMatch,
  applyChallengeModifiersToLevel,
  defaultLockedValue,
  dimensionLabel,
  dimensionMultiplierFor,
  dimensionStepMultiplier,
  effectiveDimensions,
  initDimensionState,
  isPermanentlyUnlockedTrait,
  matchDimensionTier,
  resetDimensionForWave,
  resolveStartingAttributes,
  tickDimension,
  traitCountLabel,
} from './dimensions';
import { initialSurge, setSurgeActive, surgeFlatBonus, surgeMultiplier, tickSurge } from './surge';
import {
  advanceCombo, afterSetPassives, consumeHotStreak, decayCombo, evaluateNewPassivesOnSet, initPassives,
  kindlePendingEmber, onBoardReadyPassives, onFoeOrStageEndPassives, onMistakePassives, onRefillPassives,
  onWaveStartPassives, passiveSetDamageBreakdown, patientWindowMs, peekVeiledShell, restingPassiveState, tickPassives,
} from './passives';
import { applyEffect, checkIdle, conditionsHold, drain, resetIdleRules, resetWaveRuleCaps, scaleCount, weaponFired } from '../rules/engine';

export { passiveTuningOf, activeEnemyCounters, type ActiveWeaponCounter } from './fight';

const COLL_ATTRIBUTION_TYPES: readonly (readonly [
  'explosion' | 'laser' | 'ricochet' | 'connected',
  RunEventType,
])[] = [
  ['explosion', 'blast'],
  ['laser', 'laser'],
  ['ricochet', 'ricochet'],
  ['connected', 'link'],
];

const FOLLOW_UP_DMG_EVENTS = new Set<RunEventType>([
  'hit', 'blast', 'laser', 'ricochet', 'pinata_break', 'board_wipe', 'links_snapped', 'cairn_shatter',
]);

const FREE_PLAY_COLLATERAL = { explosion: 1, laser: 2, ricochet: 1, connected: 1 } as const;

/** Effective stats & weapons for combat rolls (includes Understudy right-neighbor copies under Tight Stage). */
const effectiveCombatLoadout = (d: Draft): { stats: PlayerStats; weapons: Weapon[] } => {
  if (mods(d).understudyCopyBothWhenCompact && d.board.length < 12) {
    const extras = understudyRightCopies(d.weapons, d.weaponBuilds);
    if (extras.length > 0) {
      let stats = d.stats;
      for (const ex of extras) stats = applyWeaponToStats(stats, ex);
      return { stats, weapons: [...d.weapons, ...extras] };
    }
  }
  return { stats: d.stats, weapons: d.weapons };
};

/** What one matched card is worth in Adventure Mode (base 2 + Holo +4 + canonical Card Power). */
export const baseCardReward = (c: Card): CardReward => ({
  cardId: c.id,
  points:
    (BASE_RULES.cardBasePoints ?? 2) +
    (c.holo ? (BASE_RULES.holoCardBonus ?? 4) : 0) +
    (c.bonusPoints ?? 0),
  money: MATCH_REWARDS.baseMoney + (c.bonusMoney ?? 0),
});

/** Normalize Free Play `resolveMatch` rewards to Adventure's elevated card base (2) & collateral (2/4/2/2) values. */
const normalizeAdventureRewards = (
  d: Draft,
  cards: readonly Card[],
  rewards: readonly CardReward[]
): CardReward[] => {
  const byId = new Map<string, Card>();
  for (const c of cards) byId.set(c.id, d.board.find(b => b.id === c.id) ?? c);
  const cardBase = BASE_RULES.cardBasePoints ?? 2;
  const holoBonus = BASE_RULES.holoCardBonus ?? 4;
  const cardPowerMult = Math.max(0.1, d.fightScaling?.cardPowerMult ?? 1);
  return rewards.map(r => {
    if (!r.effectType) {
      const live = byId.get(r.cardId);
      if (!live) return { ...r, points: Math.max(cardBase, r.points ?? cardBase) };
      const scaledBonus = Math.round((live.bonusPoints ?? 0) * cardPowerMult * 10) / 10;
      return {
        ...r,
        points: cardBase + (live.holo ? holoBonus : 0) + scaledBonus,
      };
    }
    if (r.effectType in COLLATERAL_DAMAGE) {
      const et = r.effectType as keyof typeof COLLATERAL_DAMAGE;
      const delta = COLLATERAL_DAMAGE[et] - FREE_PLAY_COLLATERAL[et];
      const scalingExtra =
        et === 'explosion'
          ? (d.fightScaling?.blastDamageBonus ?? 0)
          : et === 'laser'
            ? (d.fightScaling?.laserDamageBonus ?? 0)
            : 0;
      const linkMult = et === 'connected' ? effectiveLinkDamageMult(d) : 1;
      const rawPts = (r.points ?? FREE_PLAY_COLLATERAL[et]) + delta + scalingExtra;
      const finalPts = et === 'connected' ? rawPts * linkMult : rawPts;
      return finalPts !== r.points ? { ...r, points: finalPts } : r;
    }
    return r;
  });
};

export const SACRIFICE_BASE_DAMAGE = 18;
export const SACRIFICE_COOLDOWN_MS = 15000;
export const HINT_COOLDOWN_MS = 8000;

/** Explicit Sacrifice / Redraw unlocks in World 2 from 2-6 onward (and in practice/sandbox). */
export const isSacrificeUnlocked = (level: LevelDef): boolean => {
  if (level.rules.sandbox) return true;
  if (level.biome === 'canyon' || level.biome === 'peaks' || level.biome === 'summit') return true;
  if (level.biome === 'woods') {
    const ref = level.branchOf ?? level.id;
    const match = /^2-(\d+)/.exec(ref);
    return match ? Number(match[1]) >= 6 : false;
  }
  return false;
};

export type { RunAction };

// ─── Helpers ────────────────────────────────────────────────────────────────

const scaledFoeHp = (baseHp: number, reliefScale = 1): number => {
  return reliefScale === 1 ? baseHp : Math.max(1, Math.round(baseHp * reliefScale));
};

const ENEMY_EVENT_MAP: Partial<Record<EnemyEvent['type'], RunEventType>> = {
  card_became_dud: 'dud',
  card_became_facedown: 'face_down',
  positions_shuffled: 'shuffle',
  attribute_changed: 'attr_shift',
  card_removed: 'card_removed',
  inactivity_penalty: 'inactivity',
  time_stolen: 'time_stolen',
  bomb_placed: 'bomb',
  countdown_warning: 'countdown',
};

const slotsOf = (d: Draft, ids: readonly string[]): number[] =>
  ids.map(id => d.board.findIndex(c => c.id === id)).filter(i => i >= 0);

const emitEnemyEvents = (d: Draft, events: EnemyEvent[]) => {
  let mutatedBoard = false;
  for (const e of events) {
    const t = ENEMY_EVENT_MAP[e.type];
    if (!t) continue;
    if (e.type === 'attribute_changed' || e.type === 'positions_shuffled') mutatedBoard = true;
    const ids = 'cardIds' in e ? e.cardIds : 'cardId' in e ? [e.cardId] : [];
    emit(d, t, undefined, undefined, { slots: slotsOf(d, ids) });
  }
  if (mutatedBoard) reflashVeiledShells(d, 1500);
};

const syncBiggestHit = (d: Draft, hitDamage: number) => {
  const dmg = Math.max(0, Math.round(hitDamage));
  if (dmg <= 0) return;
  if (dmg > d.biggestHit) d.biggestHit = dmg;
  if (dmg > d.fightMetrics.maxSingleHit) d.fightMetrics.maxSingleHit = dmg;
};

const syncStats = (d: Draft) => {
  const s = d.roundStats;
  s.timeRemaining = Math.ceil(d.timeLeft ?? 0);
  s.cardsRemaining = d.board.length;
  s.hintsRemaining = d.stats.hints;
  s.currentScore = d.totalDamage;
};

const isCoopMovesExhausted = (d: Draft): boolean =>
  Boolean(d.isCoop && d.movesLeft !== null && d.movesLeft <= 0);

/** Decide what happens next after any state change. Order matters. */
const resolve = (d: Draft, allowCoopTimeout = false) => {
  if (d.status === 'won' || d.status === 'lost') return;
  syncStats(d);
  if (d.status !== 'playing') return;

  if (d.foeHp <= 0) {
    onFoeOrStageEndPassives(d);
    if (d.wave < d.level.foes.length - 1) {
      emit(d, 'foe_defeated');
      d.status = 'intermission';
      return;
    }
    const replacing = new Set(d.replacing);
    let brokenOnWin = 0;
    d.board = d.board.map(c => {
      if (replacing.has(c.id) && !isCardSticky(c) && (isCardCrackedSticky(c) || (c.bounty ?? 0) > 0)) {
        brokenOnWin += 1;
        return { ...c, health: undefined, wasSticky: false };
      }
      return c;
    });
    if (brokenOnWin > 0) d.roundStats.tripleCardsCleared += brokenOnWin;
    d.status = 'won';
    d.endReason = 'defeated';
    const completedIds = computeRunCompletedChallengeIds(d);
    const activeChallengeCount = evaluateLevelChallenges(d).filter(e => e.active).length;
    d.completedChallengeIds = completedIds;
    d.challengeMet =
      levelChallengesOf(d.level).length > 0
        ? activeChallengeCount > 0 && completedIds.length >= activeChallengeCount
        : d.level.starRule?.kind === 'goals'
          ? evaluateChallenge(d, d.level.starRule.star2).met && evaluateChallenge(d, d.level.starRule.star3).met
          : challengeProgress(d).met;
    emit(d, 'foe_defeated');
    return;
  }
  if (d.hearts !== null && d.hearts <= 0) {
    if (d.level.rules.sandbox && d.maxHearts !== null) {
      d.hearts = d.maxHearts;
      emit(d, 'breather', d.maxHearts);
    } else if (d.isCoop) {
      if (!d.caged) {
        onFoeOrStageEndPassives(d);
        d.caged = true;
        d.purityChain = 0;
        d.lastDiffCount = 0;
        d.combo = 0;
        d.bonusCombo = 0;
        d.cleanStreak = 0;
        d.passive.hotStreak = false;
        syncLiveSynergy(d);
        emit(d, 'rule', undefined, 'CAGED!');
      }
    } else {
      onFoeOrStageEndPassives(d);
      d.status = 'lost';
      d.endReason = 'hearts';
      return;
    }
  }
  // Under the Main Objective system, campaign stages require defeating the enemy to clear.
  // Synthetic test levels without `mainObjective`/`challenges` preserve legacy survival behavior.
  const mustDefeatToWin =
    d.level.mainObjective?.kind === 'defeat' ||
    d.level.mainObjective?.kind === 'guided_intro' ||
    levelChallengesOf(d.level).length > 0 ||
    d.level.starRule?.kind === 'goals';
  if (d.movesLeft !== null && d.movesLeft <= 0) {
    if (d.isCoop) {
      // Co-Op Adventure move exhaustion puts the local player in spectate until allies finish or server forces defeat
      return;
    }
    onFoeOrStageEndPassives(d);
    d.status = mustDefeatToWin ? 'lost' : 'won';
    d.endReason = 'survived';
    emit(d, 'moves_out');
    return;
  }
  if (d.timeLeft !== null && d.timeLeft <= 0) {
    if (d.isCoop && !allowCoopTimeout) {
      // Local TICK expiry in timed Co-Op waits for authoritative server FIGHT_ENDED / COOP_SYNC_TIME instead of ending on clock skew
      d.timeLeft = 0;
      return;
    }
    onFoeOrStageEndPassives(d);
    d.status = mustDefeatToWin ? 'lost' : 'won';
    d.endReason = 'survived';
    emit(d, 'time_up');
    return;
  }
};

// ─── Scoring a Set ──────────────────────────────────────────────────────────

const PURITY_DAMAGE = [0, 0, 3, 7, 12, 18];

/** Escalating Purity: returns the bonus damage, coins, and chain step reached for this Set. */
const advancePurity = (d: Draft, diffCount: number): { damage: number; coins: number; chain: number } => {
  if (!d.features.has('purity')) return { damage: 0, coins: 0, chain: 0 };
  if (diffCount === 0) {
    d.purityChain = 0;
    d.lastDiffCount = 0;
    return { damage: 0, coins: 0, chain: 0 };
  }
  if (d.purityChain === 0 || diffCount <= d.lastDiffCount) {
    d.purityChain = 1;
    d.lastDiffCount = diffCount;
    return { damage: 0, coins: 0, chain: 1 };
  }
  d.purityChain += 1;
  const chain = d.purityChain;
  d.lastDiffCount = diffCount;
  d.maxPurityChain = Math.max(d.maxPurityChain, d.purityChain);
  d.purityChainsTriggered += 1;
  d.fightMetrics.purityChains += 1;
  bumpSynergy(d, 'prism', 1);
  if (d.purityChain >= 3) {
    d.threeStepPuritiesTriggered += 1;
    d.fightMetrics.threeStepPurities += 1;
    bumpSynergy(d, 'prism', 1);
  }
  const damage = PURITY_DAMAGE[Math.min(d.purityChain, PURITY_DAMAGE.length - 1)];
  const coins = d.purityChain - 1;
  const reachedMax = diffCount === d.attributes.length;
  emit(d, reachedMax ? 'purity_max' : 'purity', d.purityChain, `Purity ×${d.purityChain}`);
  if (reachedMax) {
    d.purityChain = 0;
    d.lastDiffCount = 0;
  }
  return { damage, coins, chain };
};

const startingLinkOwner = (weapons: readonly Weapon[]): string => {
  const w = weapons.find(x => (x.effects?.startingConnections ?? 0) > 0);
  return w ? `weapon:${w.id}` : 'weapon:web-weaver';
};

const activeLinkOwner = (weapons: readonly Weapon[]): string => {
  const w = weapons.find(x => (x.effects?.connectionChance ?? 0) > 0);
  return w ? `weapon:${w.id}` : 'weapon:connector';
};

const placeStartingLinks = (d: Draft) => {
  const total = Math.round(d.stats.startingConnections ?? 0);
  if (total <= 0) return;
  let placed = 0;
  for (const w of d.weapons) {
    const cnt = Math.round(w.effects?.startingConnections ?? 0);
    if (cnt > 0 && placed < total) {
      const want = Math.min(cnt, total - placed);
      placed += addRandomConnections(d, want, `weapon:${w.id}`);
    }
  }
  if (placed < total) {
    addRandomConnections(d, total - placed, startingLinkOwner(d.weapons));
  }
};

const emitBoardWeapons = (d: Draft, rewards: CardReward[], fx: WeaponEffectResult | undefined) => {
  const place = (cards: readonly Card[]) => {
    const on = cards.map(c => ({ c, i: d.board.findIndex(b => b.id === c.id) })).filter(x => x.i >= 0);
    return { slots: on.map(x => x.i), cards: on.map(x => (isCardSticky(x.c) ? null : d.board[x.i])) };
  };
  const tell = (type: 'link_burst' | 'echo', cards: readonly Card[], source?: string) => {
    const at = place(cards);
    if (at.slots.length) {
      emit(d, type, undefined, String(at.slots.length), type === 'echo' ? { slots: at.slots } : { ...at, ...(source ? { source } : {}) });
    }
  };
  if (fx) {
    fx.autoMatchedSets.forEach(set => tell('echo', set));
  }
  const linked = new Set(rewards.filter(r => r.effectType === 'connected').map(r => r.cardId));
  if (linked.size) {
    const linkedCards = d.board.filter(c => linked.has(c.id));
    const linkedSlots = new Set(linkedCards.map(c => d.board.findIndex(b => b.id === c.id)).filter(i => i >= 0));
    const creator = d.connections.find(c => linkedSlots.has(c.positionA) || linkedSlots.has(c.positionB))?.createdBy;
    const owner = creator && creator !== 'natural' ? creator : (() => {
      const held = ownerOfEvent('link_burst', undefined, d.weapons.map(w => w.id));
      return held ? `weapon:${held}` : undefined;
    })();
    tell('link_burst', linkedCards, owner);
  }
};

const fireBoardWeapons = (
  d: Draft,
  fx: WeaponEffectResult,
  routed: { expHit: number; laserHit: number; ricHit: number; fireHit: number }
) => {
  const fired: [boolean, Parameters<typeof weaponFired>[1], Effect][] = [
    [routed.expHit > 0, 'explosion', { do: 'explode', area: { shape: 'random', count: fx.explosiveCards.length } }],
    [routed.laserHit > 0, 'laser', { do: 'laser', area: { shape: 'random', count: fx.laserCards.length } }],
    [routed.fireHit > 0, 'fire', { do: 'ignite', count: fx.fireCards.length }],
    [routed.ricHit > 0, 'ricochet', { do: 'ricochet', count: fx.ricochetCards.length }],
    [fx.bonusHealing > 0, 'heal', { do: 'heal', amount: fx.bonusHealing }],
    [fx.bonusCoins > 0, 'coin', { do: 'coins', amount: fx.bonusCoins }],
    [fx.bonusTime > 0, 'time', { do: 'time', seconds: fx.bonusTime }],
    [fx.bonusHints > 0, 'hint', { do: 'hint', amount: fx.bonusHints }],
    [fx.boardGrowth > 0, 'growth', { do: 'growBoard', count: fx.boardGrowth }],
  ];
  for (const [on, kind, replay] of fired) if (on) weaponFired(d, kind, replay);
  for (let i = 0; i < fx.autoMatchedSets.length; i++) {
    weaponFired(d, 'echo', { do: 'autoSet' });
  }
};

interface MatchOptions {
  /** Scored for the player (Big Scoop, echo triggers): costs no move; the caller replaces the cards at once */
  auto?: boolean;
  /** True when this Set was scored by an Echo trigger (enables `echoSet` trigger & Echo scaling) */
  isEcho?: boolean;
  /** True when Temporal Rift should not re-trigger on time gain from this Set */
  noRiftRetrigger?: boolean;
  /** Attribution key for Echo Sets (e.g. 'passive:big_scoop', 'weapon:echo-stone', rule key) */
  echoSource?: string;
  /** One of the picked cards was being pointed out */
  hinted?: boolean;
  /** Bandit Raccoon Contraband Set (1-trait near-miss forged via Forgery Stamp) */
  contraband?: boolean;
}

/** Score a Set: traps, foe reaction, Synergy hooks, active evolutions, permanent slotBonus, damage, rewards, weapon triggers, passives. */
const applyMatch = (
  d: Draft,
  cards: Card[],
  rawRewards: CardReward[],
  fx: WeaponEffectResult | undefined,
  opts: MatchOptions = {}
): SetEvalTelemetry => {
  const allRewards = normalizeAdventureRewards(d, cards, rawRewards);
  const matched = cards.slice(0, 3).map(c => d.board.find(b => b.id === c.id) ?? c);
  const matchedIds = new Set(matched.map(c => c.id));
  const matchedSlots = matched.map(mc => d.board.findIndex(bc => bc.id === mc.id)).filter(i => i >= 0);

  // D10: Separate weapon blast/laser/ricochet collateral so Adventure routes them through canonical `destroyCards`
  // (honoring dullLasers, blastShieldSpec, ricochetCircleBonus, ricochetCompactRebounce, Chaos Conduit, Soul Harvest!)
  const routedCollateralIds = new Set<string>();
  if (fx) {
    for (const c of fx.explosiveCards) if (!matchedIds.has(c.id)) routedCollateralIds.add(c.id);
    for (const c of fx.laserCards) if (!matchedIds.has(c.id)) routedCollateralIds.add(c.id);
    for (const c of fx.ricochetCards) if (!matchedIds.has(c.id)) routedCollateralIds.add(c.id);
  }
  const primaryCards = cards.filter(c => !routedCollateralIds.has(c.id));
  const rewards = allRewards.filter(r => matchedIds.has(r.cardId) || !routedCollateralIds.has(r.cardId));

  // Snapshot board & resource state BEFORE Set mutations for `board_state`, `board_geometry`, and `boosted` conditions
  const prevSetSlots = [...d.gear.lastSetSlots];
  const boardLengthSnap = d.board.length;
  const linkedSlotSetSnap = new Set<number>(d.connections.flatMap(c => [c.positionA, c.positionB]));
  const slotBonusSnap = d.slotBonus ? [...d.slotBonus] : [];
  const heartsSnap = d.hearts;
  const maxHeartsSnap = d.maxHearts;
  const shieldsSnap = totalShields(d);

  const prevCtx = d._setCtx;
  const prevSetMult = d._setMultiplier;
  const prevInAutoSet = d._setFold?.inAutoSet ?? false;
  if (opts.auto && d._setFold) d._setFold.inAutoSet = true;
  const hadEmbersBeforeSet = d.board.some(c => isCardEmber(c) && !d.replacing.includes(c.id));
  const prismFreeNoteBeforeSet = d.passive.prismFreeNote;

  // D3: Check manual-hint membership BEFORE clearing manualHintCardIds / isHint
  const matchedManualHint = matched.some(c => c.isHint || d.manualHintCardIds.includes(c.id));
  const hinted = !opts.auto && (isHintedSet(d, opts.hinted) || matchedManualHint);
  if (!opts.auto) {
    d.hintUsedThisSet = false;
    d.mistakeRewardUsedThisSet = false;
    if (d.manualHintCardIds.length > 0) d.manualHintCardIds = [];
    if (d.board.some(c => c.isHint)) {
      d.board = d.board.map(c => (c.isHint ? { ...c, isHint: false } : c));
    }
    if (hinted && d.growthMemo.lastHintAtMs !== null) {
      d.growthMemo = { ...d.growthMemo, lastHintAtMs: null };
    }
  }
  const matchedGiantHostIds = new Set(primaryCards.filter(c => c.isGiant).map(c => c.id));
  const giantShadowIds =
    matchedGiantHostIds.size > 0
      ? d.board.filter(c => c.giantHostId && matchedGiantHostIds.has(c.giantHostId)).map(c => c.id)
      : [];
  d.replacing = [...new Set([...d.replacing, ...primaryCards.map(c => c.id), ...giantShadowIds])];
  d._turnCardsDestroyed += primaryCards.length;

  const simplifiedAttrs = d.simplified
    ? [d.simplified.attribute, ...(d.simplified.also ? [d.simplified.also.attribute] : [])]
    : undefined;
  const diffAttrs = differingAttributes(matched, d.attributes);
  const diffCount = countDifferentAttributes(matched, d.attributes);
  const rainbow =
    isRainbowMatch(matched, d.attributes, simplifiedAttrs) ||
    (Boolean(mods(d).wildCountsAsRainbow) && matched.some(c => c.isWild));
  const allUnique = isAllUniqueMatch(matched, d.attributes, simplifiedAttrs);
  const geoMatch = isGeoMatch(matched, d.attributes, simplifiedAttrs);
  const ascendingMatch = isAscendingMatch(matched, d.attributes, simplifiedAttrs);
  const matchType = primaryMatchLabel(matched, d.attributes, simplifiedAttrs) ?? undefined;
  const sinceLastMs = d.elapsedMs - d.lastMatchAtMs;
  const sinceLastRealMs = d.realElapsedMs - d.lastMatchRealMs;

  const concrete = matched.filter(c => !c.isWild);
  const sameColor = concrete.length <= 1 || concrete.every(c => c.color === concrete[0].color);
  const setColor: Color | null = sameColor && concrete.length > 0 ? concrete[0].color : null;
  const sameShape = concrete.length <= 1 || concrete.every(c => c.shape === concrete[0].shape);
  const setShape: Shape | null = sameShape && concrete.length > 0 ? concrete[0].shape : null;
  const allDiffShape = concrete.length <= 1 || new Set(concrete.map(c => c.shape)).size === concrete.length;
  const numberVals = concrete.map(c => c.number);
  const numberMode: 'same' | 'diff' | 'none' =
    concrete.length <= 1 || numberVals.every(v => v === numberVals[0])
      ? 'same'
      : new Set(numberVals).size === concrete.length
        ? 'diff'
        : 'none';
  const numberValue: 1 | 2 | 3 | null = numberMode === 'same' && concrete.length > 0 ? concrete[0].number : null;
  if (!opts.auto) d._lastMatchedNumber = numberValue;

  const shadingActive = isShadingActiveNow(d);
  const allDiffShading =
    shadingActive &&
    (concrete.length <= 1 || new Set(concrete.map(c => c.shading)).size === concrete.length);
  const inSingleRow =
    matchedSlots.length === 3 &&
    (new Set(matchedSlots.map(s => Math.floor(s / GRID_COLS))).size === 1 ||
      new Set(matchedSlots.map(s => s % GRID_COLS)).size === 1);
  const currentTarRows = tarRows(d);
  const allInTarRow =
    currentTarRows.length > 0 &&
    matchedSlots.length === 3 &&
    matchedSlots.every(s => currentTarRows.includes(Math.floor(s / GRID_COLS)));
  const pinatasInSet = matched.filter(c => (c.bounty ?? 0) > 0 && !(c.cairnTier && c.cairnTier > 0)).length;
  const lockedCurseMatched = matched.some(c => Boolean(c.locked && c.cursedUntil !== undefined));
  const fogWithin4s = matched.some(c => {
    const flippedAt = d.ruleState[`__fogFlipped:${c.id}`]?.times?.[0];
    return flippedAt !== undefined && d.elapsedMs - flippedAt <= 4000;
  });
  const bountyBeforeMatch = d.gear.bounty ? { ...d.gear.bounty } : null;
  const wantedInSet = matched.some(c => isCardWanted(c, bountyBeforeMatch));
  const markedIdx = matched.findIndex(c => isCardMarked(c, bountyBeforeMatch));
  const markedSlot = markedIdx >= 0 ? matchedSlots[markedIdx] : undefined;
  const rallyCadence = mods(d).rallyEveryN ?? 4;
  const nextMatchNo = d.matches + 1;
  const nextManualMatchNo = opts.auto ? d.manualMatches : d.manualMatches + 1;
  const onRallyTrigger =
    !opts.isEcho &&
    d.weapons.some((_, idx) => effectiveWeaponIdAt(d.weapons, idx) === 'rally-horn') &&
    (d.setsThisWave === 0 || (rallyCadence > 0 && nextManualMatchNo % rallyCadence === 0));

  const holoInSet = matched.filter(c => c.holo).length;
  const markedInSet = matched.reduce((sum, c) => sum + cardMarkCount(c, bountyBeforeMatch), 0);

  const setCtx = {
    diffCount,
    rainbow,
    allUnique,
    geoMatch,
    ascendingMatch,
    sinceLastMs,
    sinceLastRealMs,
    firstOfWave: d.setsThisWave === 0,
    matchNo: nextMatchNo,
    manualMatchNo: nextManualMatchNo,
    nonFoeMult: 1,
    fold: null as SetDamageFold | null,
    hinted,
    holoInSet,
    isEcho: !!opts.isEcho,
    noRiftRetrigger: !!opts.noRiftRetrigger,
    matchedCards: matched,
    slots: matchedSlots,
    prevSetSlots,
    sameColor,
    setColor,
    sameShape,
    setShape,
    allDiffShape,
    numberMode,
    numberValue,
    shadingActive,
    allDiffShading,
    inSingleRow,
    allInTarRow,
    pinatasInSet,
    markedSlot,
    linkedSlotSet: linkedSlotSetSnap,
    onRallyTrigger,
    lockedCurseMatched,
    wantedInSet,
    bounty: bountyBeforeMatch,
    tarRowIndices: currentTarRows,
    fogWithin4s,
    parryKind: null as 'parry' | 'perfect' | null,
  };
  d._setCtx = setCtx;

  // Defer evolution event notifications until after `dealDamage` resolves so killing blows
  // on the final foe never ignite dead-on-arrival evolutions mid-Set before HP drops to 0.
  const prevDeferredEvo = d._deferredEvoEvents;
  const deferredEvo: import('./fight').EvoHookEvent[] = [];
  d._deferredEvoEvents = deferredEvo;

  // Update clean streak & live 30-node Synergy counters before Synergy hooks evaluate
  if (!opts.auto) {
    d.cleanStreak += 1;
    if (d.cleanStreak > d.maxCleanStreak) d.maxCleanStreak = d.cleanStreak;
    if (d.cleanStreak > d.fightMetrics.maxCleanStreak) d.fightMetrics.maxCleanStreak = d.cleanStreak;
  }
  if (inSingleRow) {
    d.fightMetrics.sameRowSets = (d.fightMetrics.sameRowSets ?? 0) + 1;
  }
  if (holoInSet > 0) d.fightMetrics.holoCards += holoInSet;
  syncLiveSynergy(d);
  if (markedInSet > 0) bumpSynergy(d, 'marks', markedInSet);
  if (allUnique) bumpSynergy(d, 'prism', 2);
  else if (rainbow || diffCount >= 4) bumpSynergy(d, 'prism', 1);
  if (hinted) bumpSynergy(d, 'hints', 1);
  // 10 Granular Card Trait Synergy Nodes
  if (sameColor && setColor === 'red') bumpSynergy(d, 'color_orange', 1);
  else if (sameColor && setColor === 'green') bumpSynergy(d, 'color_blue', 1);
  else if (sameColor && setColor === 'purple') bumpSynergy(d, 'color_purple', 1);
  if (sameShape && setShape === 'oval') bumpSynergy(d, 'shape_circle', 1);
  else if (sameShape && setShape === 'diamond') bumpSynergy(d, 'shape_triangle', 1);
  else if (sameShape && setShape === 'squiggle') bumpSynergy(d, 'shape_bolt', 1);
  if (d.attributes.includes('number')) {
    if (numberMode === 'diff') bumpSynergy(d, 'number_diff', 1);
    else if (numberMode === 'same') bumpSynergy(d, 'number_same', 1);
  }
  if (shadingActive) bumpSynergy(d, 'shading', 1);

  const traps = resolveTrapsOnSet(d, matched);

  const enemyResult = d.foe.onValidMatch(matched, d.board, d._foeRng.next);
  syncEnemyCounters(d);
  const statMods = d.foe.getStatModifiers();
  emitEnemyEvents(d, enemyResult.events);
  if (enemyResult.cardModifications?.length) {
    for (const mod of enemyResult.cardModifications) {
      const targetIdx = d.board.findIndex(c => c.id === mod.cardId);
      if (targetIdx < 0) continue;
      d.board = d.board.map((c, idx) => (idx === targetIdx ? { ...c, ...mod.changes } : c));
    }
  }
  const purity = opts.auto ? { damage: 0, coins: 0, chain: d.purityChain } : advancePurity(d, diffCount);

  // Unified Balatro-style damage pipeline: SUM(all additions) × PRODUCT(tight multipliers)
  const parryRes = resolveParryOnSet(d, matched, !!opts.auto);
  setCtx.parryKind = parryRes.kind === 'parry' || parryRes.kind === 'perfect' ? parryRes.kind : null;
  // D4: Hot Streak & Speed Combo belong to manual Sets so Echoes never steal primed bursts
  const hotStreak = opts.auto ? { mult: 1, flat: 0 } : consumeHotStreak(d);
  if (!opts.auto) {
    const prevCombo = d.combo;
    advanceCombo(d);
    if (d.combo > prevCombo && d.combo > 1) {
      enqueue(d, 'comboStep');
    }
  }
  const m = mods(d);
  const rawPoints = rewards.reduce((sum, r) => sum + (r.points ?? 0), 0);
  const slotPowerMult = Math.max(0.1, d.fightScaling?.slotPowerMult ?? 1);
  const rawSlotBonusTotal = matchedSlots.reduce((sum, idx) => sum + (d.slotBonus?.[idx] ?? 0), 0);
  const slotBonusTotal = Math.round(rawSlotBonusTotal * slotPowerMult * 10) / 10;
  const surgeMult = surgeMultiplier(d);
  const surgeFlat = surgeFlatBonus(d);
  const newPassives = evaluateNewPassivesOnSet(d, {
    matched,
    slots: matchedSlots,
    diffCount,
    rainbow,
    auto: !!opts.auto,
    contraband: !!opts.contraband,
    hinted,
    sameShape,
    setShape,
    parryKind: parryRes.kind,
    surgeMult,
    hadEmbersBeforeSet,
    prismFreeNoteBeforeSet,
  });
  const points = rawPoints;
  const flatItems: FightLogMathItem[] = [];

  const describeSource = (key: string): { label: string; sourceRef?: string; defaultNote?: string } => {
    if (key.startsWith('evo:')) {
      const id = key.slice(4);
      return { label: getWeaponEvolution(id)?.name ?? id, sourceRef: key, defaultNote: 'active Evolution' };
    }
    if (key.startsWith('passive:')) {
      const id = key.slice(8) as PassiveId;
      return { label: PASSIVES[id]?.name ?? id, sourceRef: key, defaultNote: 'Fighter Passive' };
    }
    if (key.startsWith('weapon:')) {
      const id = key.slice(7);
      const w = d.weapons.find(x => x.id === id);
      return { label: w?.name ?? getArmoryWeapon(id)?.name ?? id, sourceRef: key, defaultNote: 'weapon bonus' };
    }
    if (key.startsWith('summit:')) {
      const id = key.slice(7);
      const label =
        id === 'slot_mastery'
          ? 'Summit Slot Mastery'
          : id === 'resonance'
            ? 'Summit Resonance'
            : 'Starfall Summit';
      return { label, sourceRef: key, defaultNote: 'Starfall Summit' };
    }
    const rightSlot = /^w(\d+):([^:]+):right$/.exec(key);
    if (rightSlot) {
      const wid = rightSlot[2];
      const w = d.weapons.find(x => x.id === wid);
      return { label: w?.name ?? getArmoryWeapon(wid)?.name ?? wid, sourceRef: `weapon:${wid}`, defaultNote: 'Understudy copy' };
    }
    const slot = /^w(\d+):(.*)$/.exec(key);
    if (slot) {
      const w = d.weapons[Number(slot[1])];
      return { label: w?.name ?? slot[2], sourceRef: `weapon:${w?.id ?? slot[2]}`, defaultNote: 'weapon bonus' };
    }
    return { label: 'Weapon scaling', defaultNote: 'weapon growth' };
  };

  const causedByEvoOf = (ref?: string): string | undefined =>
    ref?.startsWith('evo:') ? ref.slice(4) : undefined;

  const slotBonusItems: FightLogMathItem[] = [];
  if (slotBonusTotal > 0) {
    const bySrc = new Map<string, number>();
    let accounted = 0;
    for (const idx of matchedSlots) {
      const srcMap = d.slotBonusBySource?.[idx];
      if (!srcMap) continue;
      for (const [src, val] of Object.entries(srcMap)) {
        if (val <= 0) continue;
        const scaled = val * slotPowerMult;
        bySrc.set(src, (bySrc.get(src) ?? 0) + scaled);
        accounted += scaled;
      }
    }
    for (const [src, amt] of bySrc.entries()) {
      const rounded = Math.round(amt * 10) / 10;
      if (rounded <= 0) continue;
      const isNatural = src === 'natural' || src === 'bonus:board_power';
      const info = isNatural
        ? { label: 'Board-Slot Power', sourceRef: 'bonus:board_power' }
        : describeSource(src);
      const ref = info.sourceRef ?? src;
      const evoId = causedByEvoOf(ref);
      const item: FightLogMathItem = {
        label: isNatural ? 'Board-Slot Power' : `${info.label} (Slot)`,
        amount: rounded,
        note: slotPowerMult !== 1
          ? `permanent slot power ×${Math.round(slotPowerMult * 100) / 100}`
          : 'permanent damage on matched board slots',
        sourceRef: ref,
        scalingTier: 'scaling',
        ...(evoId ? { causedByEvoId: evoId } : {}),
      };
      slotBonusItems.push(item);
      flatItems.push(item);
    }
    const rem = Math.round((slotBonusTotal - accounted) * 10) / 10;
    if (rem > 0.05 || slotBonusItems.length === 0) {
      const fbItem: FightLogMathItem = {
        label: 'Board-Slot Power',
        amount: slotBonusItems.length === 0 ? slotBonusTotal : rem,
        note: 'permanent damage on matched board slots',
        sourceRef: 'bonus:board_power',
        scalingTier: 'scaling',
      };
      slotBonusItems.push(fbItem);
      flatItems.push(fbItem);
    }
  }

  if (surgeFlat !== 0) {
    flatItems.push({ label: 'Shading Surge', amount: surgeFlat, note: '4-trait Shading Surge flat bonus' });
  }
  if (parryRes.flatBonus > 0) {
    flatItems.push({
      label: parryRes.kind === 'perfect' ? 'Perfect Parry' : 'Counter Parry',
      amount: parryRes.flatBonus,
      note: parryRes.kind === 'perfect' ? 'golden window parry bonus' : 'countered telegraphed strike',
    });
  }
  if (parryRes.tidalCounterBonus > 0) {
    flatItems.push({
      label: 'Tidal Counter',
      amount: parryRes.tidalCounterBonus,
      note: 'counter splash wave',
    });
  }
  if (hotStreak.flat > 0) {
    flatItems.push({ label: 'Hot Streak', amount: hotStreak.flat, note: 'max Combo flat bonus' });
  }
  if (d.fightBaseDamageBonus !== 0) {
    flatItems.push({ label: 'Battle Scaling', amount: d.fightBaseDamageBonus, note: 'fight-long base damage', scalingTier: 'scaling' });
  }
  const queuedTimeSurgeBonus = !opts.auto ? (d.nextSetBonusDamage ?? 0) : 0;
  if (queuedTimeSurgeBonus > 0) {
    d.nextSetBonusDamage = 0;
    flatItems.push({
      label: 'Time Surge',
      amount: queuedTimeSurgeBonus,
      note: 'untimed Time conversion bonus',
      sourceRef: 'bonus:time_surge',
    });
  }

  // Fold Piñata break bounties for primary cards breaking on this Set into flat BEFORE multipliers
  let pinataBounty = 0;
  const breakingPinataIds: string[] = [];
  const seenCards = new Set<string>();
  const alreadyPaidPinatas = new Set(d.paidPinataIds ?? []);
  const stillReplacing = new Set(d.replacing);
  for (const c of primaryCards) {
    if (seenCards.has(c.id) || alreadyPaidPinatas.has(c.id) || !stillReplacing.has(c.id)) continue;
    seenCards.add(c.id);
    const live = d.board.find(b => b.id === c.id) ?? c;
    const willStay =
      isCardSticky(live) ||
      (matchedIds.has(live.id) && ((!!live.shackle && !matchedIds.has(live.shackle)) || live.tar === 1));
    if (!willStay && (live.bounty ?? 0) > 0) {
      pinataBounty += live.bounty!;
      breakingPinataIds.push(live.id);
    }
  }
  if (pinataBounty > 0) {
    d.paidPinataIds = [...new Set([...(d.paidPinataIds ?? []), ...breakingPinataIds])];
    d.fightMetrics.pinatasBroken += breakingPinataIds.length;
    flatItems.push({
      label: 'Piñata',
      amount: pinataBounty,
      note: breakingPinataIds.length === 1 ? 'piñata broken in this match' : `${breakingPinataIds.length} piñatas broken`,
      sourceRef: 'weapon:pinata',
    });
  }

  if (purity.damage !== 0) {
    flatItems.push({ label: 'Purity chain', amount: purity.damage, note: `${purity.chain}-match Purity streak` });
  }
  if (traps.items.length > 0) {
    flatItems.push(...traps.items);
  } else if (traps.bonus !== 0) {
    flatItems.push({ label: 'Traps cleared', amount: traps.bonus, note: 'cleared hazard cards in this match' });
  }

  const sources = liveSources({
    weapons: d.weapons,
    weaponEvolutions: d.weaponEvolutions,
    growth: growthModifiers(d.growth ?? {}),
    boardLength: d.board.length,
    weaponBuilds: d.weaponBuilds,
    blankEvolutionRules: d.blankEvolutionRules,
    weaponSwaps: d.weaponSwaps,
  });

  const LONG_TERM_SCALES = new Set<string>([
    'setsPlayed', 'manualSets', 'cleanStreak', 'tightropeStreak', 'activeEvos', 'totalEvoTiers',
    'totalSlotPower', 'totalGrowthStacks', 'parriesLanded', 'boardWipes', 'cardsBurned',
    'echoesFired', 'trapsDefused', 'totalBlasts', 'overheals', 'coinsEarned', 'ownEvoTier',
  ]);

  const ownerWeaponIdForKey = (key: string): string | undefined => {
    const base = key.split('#')[0];
    if (base.startsWith('evo:')) return getWeaponEvolution(base.slice(4))?.weaponId;
    const rightSlot = /^w(\d+):([^:]+):right$/.exec(base);
    if (rightSlot) return rightSlot[2];
    const slot = /^w(\d+):([^:]+)/.exec(base);
    if (slot) return effectiveWeaponIdAt(d.weapons, Number(slot[1])) || slot[2];
    if (base.startsWith('weapon:')) return base.slice(7);
    return undefined;
  };

  let conditional = 0;
  for (const { key, source } of sources) {
    const srcEvoId = key.startsWith('evo:') ? key.slice(4) : undefined;
    const ownerWeaponId = ownerWeaponIdForKey(key);
    const baseSrcTier = key.startsWith('scaling_passive:') ? 'scaling' as const : 'base' as const;
    for (const c of source.modifiers?.conditionalDamage ?? []) {
      if (conditionsHold(d, c.when, ownerWeaponId)) {
        conditional += c.amount;
        if (c.amount !== 0) {
          const info = describeSource(key);
          flatItems.push({
            label: info.label,
            amount: c.amount,
            note: info.defaultNote,
            ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
            scalingTier: baseSrcTier,
            ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
          });
        }
      }
    }
    for (const sds of source.modifiers?.setDamagePerScale ?? []) {
      if (!conditionsHold(d, sds.when, ownerWeaponId)) continue;
      const count = scaleCount(d, sds.scale, ownerWeaponId);
      if (count <= 0 || sds.amount === 0) continue;
      let amt = count * sds.amount;
      if (sds.cap !== undefined) amt = Math.min(sds.cap, amt);
      amt = Math.round(amt * 10) / 10;
      if (amt !== 0) {
        conditional += amt;
        const info = describeSource(key);
        flatItems.push({
          label: info.label,
          amount: amt,
          note: info.defaultNote,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          scalingTier: LONG_TERM_SCALES.has(sds.scale) ? 'scaling' : baseSrcTier,
          ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
        });
      }
    }
    const firedEvoDmgLabels = new Set<string>();
    for (const ed of source.modifiers?.evoDamage ?? []) {
      if (ed.label && firedEvoDmgLabels.has(ed.label)) continue;
      if (!conditionsHold(d, ed.when, ownerWeaponId)) continue;
      const amt = evalEvoFormula(ed.formula, d.evoCounter ?? 0, 'damage', ed.cap);
      if (amt !== 0) {
        if (ed.label) firedEvoDmgLabels.add(ed.label);
        conditional += amt;
        const info = describeSource(key);
        flatItems.push({
          label: ed.label ?? info.label,
          amount: amt,
          note: `EVO Counter (${d.evoCounter ?? 0})`,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          scalingTier: 'scaling',
          ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
        });
      }
    }
  }
  // Permanent fight-long scaling bonuses on Sets (attributed baseDamageBySource, Same-Number, Combo/Snowball step, Cascade Echo, Feedback Loop)
  let fightScalingSetFlat = 0;
  for (const [srcRef, entry] of Object.entries(d.fightScaling?.baseDamageBySource ?? {})) {
    if (!Number.isFinite(entry.amount) || entry.amount === 0) continue;
    const rounded = Math.round(entry.amount * 10) / 10;
    fightScalingSetFlat += rounded;
    const evoId = entry.causedByEvoId ?? causedByEvoOf(srcRef);
    flatItems.push({
      label: entry.label,
      amount: rounded,
      note: 'fight-long base scaling',
      sourceRef: srcRef,
      scalingTier: 'scaling',
      ...(evoId ? { causedByEvoId: evoId } : {}),
    });
  }
  if (!opts.auto && d.combo > 0 && (d.fightScaling?.comboStepDamageBonus ?? 0) > 0) {
    const amt = Math.round(d.combo * d.fightScaling!.comboStepDamageBonus! * 10) / 10;
    if (amt > 0) {
      fightScalingSetFlat += amt;
      flatItems.push({
        label: 'Combo Scaling',
        amount: amt,
        note: `${d.combo} Combo steps`,
        sourceRef: 'passive:combo',
        scalingTier: 'scaling',
      });
    }
  }
  if (numberMode === 'same' && (d.fightScaling?.sameNumberDamageBonus ?? 0) > 0) {
    const amt = d.fightScaling!.sameNumberDamageBonus!;
    fightScalingSetFlat += amt;
    flatItems.push({ label: 'Number Lock', amount: amt, note: 'permanent Same-Number bonus', scalingTier: 'scaling' });
  }
  if (opts.isEcho) {
    if ((d.fightScaling?.cascadeEchoDamageBonus ?? 0) > 0) {
      const amt = d.fightScaling!.cascadeEchoDamageBonus!;
      fightScalingSetFlat += amt;
      flatItems.push({ label: 'Cascade Core', amount: amt, note: 'permanent Echo bonus', sourceRef: 'weapon:cascade-core', scalingTier: 'scaling' });
    }
    if (m.evoLocalEchoChancePerStack) {
      const nextStacks = (d.evoCounters?.feedbackEchoes ?? 0) + 1;
      d.evoCounters = { ...(d.evoCounters ?? {}), feedbackEchoes: nextStacks };
      const amt = nextStacks * m.evoLocalEchoChancePerStack.damagePerEcho;
      if (amt > 0) {
        fightScalingSetFlat += amt;
        flatItems.push({ label: 'Feedback Loop', amount: amt, note: `${nextStacks} Echo stack${nextStacks === 1 ? '' : 's'}`, sourceRef: 'weapon:chain-reaction', scalingTier: 'scaling' });
      }
    }
  }

  if (d.bonusDamagePerMatch !== 0) {
    flatItems.push({ label: 'Heavy Hitter', amount: d.bonusDamagePerMatch, note: 'Workshop upgrade', scalingTier: 'base' });
  }
  for (const { key, source } of sources) {
    if (key === 'growth') continue;
    const amt = source.modifiers?.setDamage ?? 0;
    if (amt !== 0) {
      const info = describeSource(key);
      const srcEvoId = key.startsWith('evo:') ? key.slice(4) : undefined;
      flatItems.push({
        label: info.label,
        amount: amt,
        note: info.defaultNote,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
        scalingTier: key.startsWith('scaling_passive:') ? 'scaling' : 'base',
        ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
      });
    }
  }
  const growthEntries: { wId: string; wName: string; stacks: number; mods: NonNullable<NonNullable<(typeof WEAPON_GROWTH)[string]>[number]['mods']> }[] = [];
  for (const [gKey, track] of Object.entries(d.growth ?? {})) {
    if (!track.stacks) continue;
    const [wId, index] = gKey.split('#');
    const def = WEAPON_GROWTH[wId]?.[Number(index)];
    if (!def?.mods) continue;
    const wName = d.weapons.find(w => w.id === wId)?.name ?? getArmoryWeapon(wId)?.name ?? wId;
    growthEntries.push({ wId, wName, stacks: track.stacks, mods: def.mods });
    const sd = (def.mods.setDamage ?? 0) * track.stacks;
    if (sd !== 0) {
      flatItems.push({
        label: wName,
        amount: sd,
        note: `${track.stacks} scaling stack${track.stacks === 1 ? '' : 's'}`,
        sourceRef: `weapon:${wId}`,
        scalingTier: 'scaling',
      });
    }
  }

  const gearSet: GearSet = {
    matched,
    slots: matchedSlots,
    diffCount,
    auto: !!opts.auto,
  };
  const tricks = gearSetBonus(d, gearSet);
  const passives = passiveSetDamageBreakdown(d, sinceLastRealMs, { auto: !!opts.auto });
  const growthDamage = (m.hintHeldDamage ?? 0) * d.stats.hints;
  for (const { key, source } of sources) {
    if (key === 'growth') continue;
    const hh = (source.modifiers?.hintHeldDamage ?? 0) * d.stats.hints;
    if (hh !== 0) {
      const info = describeSource(key);
      const srcEvoId = key.startsWith('evo:') ? key.slice(4) : undefined;
      flatItems.push({
        label: info.label,
        amount: hh,
        note: `${d.stats.hints} hint${d.stats.hints === 1 ? '' : 's'} held`,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
        scalingTier: key.startsWith('scaling_passive:') ? 'scaling' : 'base',
        ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
      });
    }
  }
  for (const g of growthEntries) {
    const hh = (g.mods.hintHeldDamage ?? 0) * g.stacks * d.stats.hints;
    if (hh !== 0) {
      flatItems.push({
        label: g.wName,
        amount: hh,
        note: `${d.stats.hints} hint${d.stats.hints === 1 ? '' : 's'} held`,
        sourceRef: `weapon:${g.wId}`,
        scalingTier: 'scaling',
      });
    }
  }
  flatItems.push(...passives.items, ...newPassives.flatItems, ...tricks.flatItems);

  const preSlowFlat =
    points +
    slotBonusTotal +
    surgeFlat +
    parryRes.flatBonus +
    parryRes.tidalCounterBonus +
    hotStreak.flat +
    d.fightBaseDamageBonus +
    queuedTimeSurgeBonus +
    pinataBounty +
    purity.damage +
    traps.bonus +
    d.bonusDamagePerMatch +
    (m.setDamage ?? 0) +
    conditional +
    fightScalingSetFlat +
    passives.bonus +
    newPassives.flat +
    tricks.flat +
    growthDamage;

  // Untimed-level fallback: clock slow converts into +10% base damage per 10% slow
  let untimedSlowBonus = 0;
  if (d.timeLeft === null && (m.clockSlowPct ?? 0) > 0 && preSlowFlat > 0) {
    const slowPct = Math.min(CLOCK_SLOW_CAP_PCT, m.clockSlowPct!);
    untimedSlowBonus = Math.max(1, Math.round(preSlowFlat * (slowPct / 100)));
    flatItems.push({ label: 'Clock Slow', amount: untimedSlowBonus, note: `+${slowPct}% untimed slow bonus` });
  }

  const unclampedFlat = preSlowFlat + untimedSlowBonus;
  const flat = Math.max(0, unclampedFlat);
  if (unclampedFlat < 0) {
    flatItems.push({ label: 'Minimum damage floor', amount: -unclampedFlat, note: 'Match damage cannot drop below 0' });
  }

  const rainbowBaseMult = rainbow ? Math.max(0.1, 1 + (m.rainbowMultiplierBonus ?? 0)) : 1;
  const rainbowBoosted = rainbow && rainbowBaseMult > 1;

  const perHoloMult = (BASE_RULES.holoCardMult ?? 0.2) + (d.fightScaling?.holoMultBonus ?? 0) + (m.holoMultBonus ?? 0);
  const holoMult = holoInSet > 0 ? Math.max(1, 1 + holoInSet * perHoloMult + newPassives.holoMultExtra) : 1;
  const resEnemyMult = enemyResult.pointsMultiplier || 1;
  const statEnemyMult = statMods.pointsMultiplier || 1;
  // Deduplicate enemy static PointsMultiplierEffect (returned by both onValidMatch and getStatModifiers) so 2× never squares into 4×
  const enemyMult =
    resEnemyMult !== 1 && statEnemyMult !== 1 && Math.abs(resEnemyMult - statEnemyMult) < 1e-6
      ? resEnemyMult
      : resEnemyMult * statEnemyMult;
  // Reserve primed nextSetMultiplier for manual Sets only so Echoes never steal it
  const usedNextSetMult = opts.auto ? 1 : d.nextSetMultiplier;
  const preTricksSetMult = Math.min(BASE_RULES.maxNextSetMultiplier, usedNextSetMult * hotStreak.mult);
  const setMult = preTricksSetMult * tricks.multiplier;
  if (!opts.auto) d.nextSetMultiplier = 1;

  const multItems: FightLogMathItem[] = [];
  if (surgeMult !== 1) {
    multItems.push({ label: 'Shading Surge', amount: surgeMult, note: '4-trait Shading Surge multiplier', scalingTier: 'base' });
  }
  if (rainbow) {
    let runningRainbow = 1;
    for (const { key, source } of sources) {
      if (key === 'growth') continue;
      const bonus = source.modifiers?.rainbowMultiplierBonus ?? 0;
      if (bonus === 0) continue;
      const next = Math.max(0.1, runningRainbow + bonus);
      const factor = next / runningRainbow;
      const info = describeSource(key);
      const srcEvoId = key.startsWith('evo:') ? key.slice(4) : undefined;
      multItems.push({
        label: info.label,
        amount: Math.round(factor * 1000) / 1000,
        note: runningRainbow === 1 ? 'all different colors' : `+${bonus}× on Rainbow Matches`,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
        scalingTier: key.startsWith('scaling_passive:') ? 'scaling' : 'base',
        ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
      });
      runningRainbow = next;
    }
    for (const g of growthEntries) {
      const bonus = (g.mods.rainbowMultiplierBonus ?? 0) * g.stacks;
      if (bonus === 0) continue;
      const next = Math.max(0.1, runningRainbow + bonus);
      const factor = next / runningRainbow;
      multItems.push({
        label: g.wName,
        amount: Math.round(factor * 1000) / 1000,
        note: `${g.stacks} scaling stack${g.stacks === 1 ? '' : 's'}`,
        sourceRef: `weapon:${g.wId}`,
        scalingTier: 'scaling',
      });
      runningRainbow = next;
    }
  }
  if (holoMult !== 1) {
    const holoCreators = [...new Set(matched.filter(c => c.holo && c.holoBy && c.holoBy !== 'natural').map(c => c.holoBy!))];
    const holoRef = holoCreators.length === 1 ? holoCreators[0] : 'bonus:holo';
    const holoEvoId = causedByEvoOf(holoRef);
    multItems.push({
      label: holoInSet === 1 ? 'Holo Card' : `${holoInSet}× Holo Cards`,
      amount: Math.round(holoMult * 1000) / 1000,
      note: `+${Math.round((holoMult - 1) * 100)}% Holo shine`,
      ...(holoRef !== 'bonus:holo' ? { sourceRef: holoRef } : {}),
      scalingTier: holoRef !== 'bonus:holo' || (d.fightScaling?.holoMultBonus ?? 0) > 0 ? 'scaling' : 'base',
      ...(holoEvoId ? { causedByEvoId: holoEvoId } : {}),
    });
  }
  let conditionalMult = 1;
  let standingCompMult = 1;
  let scalePerMult = 1;
  for (const { key, source } of sources) {
    const srcEvoId = key.startsWith('evo:') ? key.slice(4) : undefined;
    const ownerWeaponId = ownerWeaponIdForKey(key);
    const baseSrcTier = key.startsWith('scaling_passive:') ? 'scaling' as const : 'base' as const;
    for (const cm of source.modifiers?.conditionalMultiplier ?? []) {
      if (conditionsHold(d, cm.when, ownerWeaponId) && cm.multiplier !== 1) {
        conditionalMult *= cm.multiplier;
        const info = describeSource(key);
        multItems.push({
          label: info.label,
          amount: Math.round(cm.multiplier * 1000) / 1000,
          note: info.defaultNote,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          scalingTier: baseSrcTier,
          ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
        });
      }
    }
    if (key !== 'growth' && source.modifiers?.compoundingMult && Math.abs(source.modifiers.compoundingMult - 1) >= 0.005) {
      const cmVal = Math.max(0.1, source.modifiers.compoundingMult);
      standingCompMult *= cmVal;
      const info = describeSource(key);
      multItems.push({
        label: info.label,
        amount: Math.round(cmVal * 1000) / 1000,
        note: info.defaultNote,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
        scalingTier: baseSrcTier,
        ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
      });
    }
    for (const sms of source.modifiers?.setMultPerScale ?? []) {
      if (!conditionsHold(d, sms.when, ownerWeaponId)) continue;
      const count = scaleCount(d, sms.scale, ownerWeaponId);
      if (count <= 0) continue;
      let factor =
        sms.mode === 'compounding'
          ? Math.pow(Math.max(0.01, sms.perUnit), count)
          : 1 + count * sms.perUnit;
      if (sms.cap !== undefined) factor = Math.min(sms.cap, factor);
      factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.round(factor * 1000) / 1000));
      if (Math.abs(factor - 1) >= 0.005) {
        scalePerMult *= factor;
        const info = describeSource(key);
        multItems.push({
          label: info.label,
          amount: factor,
          note: `${count}× ${sms.scale} scaling`,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          scalingTier: 'scaling',
          ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
        });
      }
    }
    for (const em of source.modifiers?.evoMultiplier ?? []) {
      if (!conditionsHold(d, em.when, ownerWeaponId)) continue;
      const factor = evalEvoFormula(em.formula, d.evoCounter ?? 0, 'mult', em.cap);
      if (Math.abs(factor - 1) >= 0.005) {
        scalePerMult *= factor;
        const info = describeSource(key);
        multItems.push({
          label: em.label ?? info.label,
          amount: factor,
          note: `EVO Counter (${d.evoCounter ?? 0})`,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          scalingTier: 'scaling',
          ...(srcEvoId ? { causedByEvoId: srcEvoId } : {}),
        });
      }
    }
  }
  for (const g of growthEntries) {
    if (g.mods.compoundingMult && Math.abs(g.mods.compoundingMult - 1) >= 0.005) {
      const factor = Math.max(0.1, Math.min(BASE_RULES.maxFightMultBucket, Math.pow(g.mods.compoundingMult, g.stacks)));
      standingCompMult *= factor;
      multItems.push({
        label: g.wName,
        amount: Math.round(factor * 1000) / 1000,
        note: `${g.stacks} scaling stack${g.stacks === 1 ? '' : 's'}`,
        sourceRef: `weapon:${g.wId}`,
        scalingTier: 'scaling',
      });
    }
  }

  let earlyPenaltyMult = 1;
  if (!opts.auto && m.earlySetMultPenalty && nextManualMatchNo <= m.earlySetMultPenalty.untilSet) {
    earlyPenaltyMult = Math.max(0.1, m.earlySetMultPenalty.mult);
    if (Math.abs(earlyPenaltyMult - 1) >= 0.005) {
      multItems.push({
        label: 'Slow Start',
        amount: Math.round(earlyPenaltyMult * 1000) / 1000,
        note: `Matches 1–${m.earlySetMultPenalty.untilSet} drawback`,
        scalingTier: 'base',
      });
    }
  }

  // Axis 3: Compounding fight-long ×Mult buckets (`∏ bucket.value`)
  let compoundingFightMult = 1;
  for (const b of Object.values(d.fightScaling?.fightMults ?? {})) {
    if (!Number.isFinite(b.value) || b.value <= 0 || Math.abs(b.value - 1) < 0.005) continue;
    compoundingFightMult *= b.value;
    const evoId = b.causedByEvoId ?? causedByEvoOf(b.sourceRef);
    multItems.push({
      label: b.label,
      amount: Math.round(b.value * 1000) / 1000,
      note: b.stacks > 0 ? `${b.stacks} scaling stack${b.stacks === 1 ? '' : 's'}` : 'compounding multiplier',
      sourceRef: b.sourceRef,
      scalingTier: 'scaling',
      ...(evoId ? { causedByEvoId: evoId } : {}),
    });
  }

  const markScaleMult = markedInSet > 0 ? Math.max(0.1, d.fightScaling?.markMult ?? 1) : 1;
  if (Math.abs(markScaleMult - 1) >= 0.005) {
    multItems.push({
      label: 'Mark Amplification',
      amount: Math.round(markScaleMult * 1000) / 1000,
      note: 'permanent Mark damage scaling',
      sourceRef: 'bonus:marks',
      scalingTier: 'scaling',
    });
  }
  // Applied ONCE inside applyMatch on Echo Sets (never double-multiplied with parent Set's _setMultiplier)
  const echoScaleMult = opts.isEcho
    ? Math.max(0.1, (d.fightScaling?.echoDamageMult ?? 1) * (m.echoDamageMult ?? 1))
    : 1;
  if (Math.abs(echoScaleMult - 1) >= 0.005) {
    multItems.push({
      label: 'Echo Amplification',
      amount: Math.round(echoScaleMult * 1000) / 1000,
      note: 'Echo Match scaling multiplier',
      sourceRef: opts.echoSource ?? 'weapon:echo-stone',
      scalingTier: 'scaling',
    });
  }
  let summitResonanceMult = 1;
  const rawRes = d.summitScaling?.resonanceMult ?? 1;
  if (rawRes > 1) {
    const ramp = Math.min(1, d.matches / 6);
    summitResonanceMult = 1 + (rawRes - 1) * ramp;
    if (Math.abs(summitResonanceMult - 1) >= 0.005) {
      multItems.push({
        label: 'Summit Resonance',
        amount: Math.round(summitResonanceMult * 1000) / 1000,
        note: 'Starfall Summit ramped Resonance',
        sourceRef: 'summit:resonance',
        scalingTier: 'scaling',
      });
    }
  }

  if (enemyMult !== 1) multItems.push({ label: enemyMult > 1 ? `${d.foeName} Weakness` : d.foeName, amount: enemyMult, note: enemyMult < 1 ? 'foe resistance' : 'foe vulnerability', scalingTier: 'base' });
  if (preTricksSetMult !== 1) multItems.push({ label: hotStreak.mult > 1 ? 'Hot Streak' : 'Next-Match boost', amount: preTricksSetMult, note: hotStreak.mult > 1 ? 'max Combo passive' : 'saved multiplier', scalingTier: 'base' });

  const parryMult = parryRes.multiplier;
  if (parryMult !== 1) {
    multItems.push({
      label: parryRes.kind === 'perfect' ? 'Perfect Parry' : 'Counter Parry',
      amount: parryMult,
      note: parryRes.kind === 'perfect' ? 'golden window counter explosion' : 'countered telegraphed strike',
      scalingTier: 'base',
    });
  }
  multItems.push(...newPassives.multItems, ...tricks.multItems);

  const effDim = effectiveDimensions(d);
  const scoreDim = matchDimensionTier(d, hinted);
  const dimMult = dimensionMultiplierFor(scoreDim);
  if (dimMult > 1 || (hinted && effDim > 1)) {
    const dimLbl = hinted && effDim > 1 ? `${dimensionLabel(d)} (Hinted)` : dimensionLabel(d);
    const simpCount = activeSimplifiedTraits(d).length;
    const stormAdded = d.passive.stormTier > 0 ? d.passive.stormAddedAttrs : [];
    const surgeAttr = d.surge?.active ? (d.surge.surgeTrait ?? d.dimension?.surgeTrait ?? null) : null;
    const dimNote = hinted && effDim > 1
      ? `Hinted match scores 1 trait tier lower (${traitCountLabel(scoreDim)} = ×${dimMult.toLocaleString()} vs manual ×${dimensionMultiplierFor(effDim).toLocaleString()})`
      : d.surge?.active
        ? `Trait Surge +1 trait (×${dimensionStepMultiplier(
            surgeAttr ? effectiveDimensions({ attributes: d.attributes.filter(a => a !== surgeAttr), simplified: d.simplified }) : Math.max(1, effDim - 1),
            effDim
          )})`
        : stormAdded.length > 0
          ? `Voltaic Storm +${stormAdded.length} ${stormAdded.length === 1 ? 'trait' : 'traits'} (×${dimensionStepMultiplier(
              effectiveDimensions({ attributes: d.attributes.filter(a => !stormAdded.includes(a)), simplified: d.simplified }),
              effDim
            )})`
          : simpCount > 0
            ? `Clarity simplified −${simpCount} ${simpCount === 1 ? 'trait' : 'traits'} (full ×${dimMult.toLocaleString()} kept)`
            : `${effDim} active board ${effDim === 1 ? 'trait' : 'traits'} (×2 · ×2.5 · ×5 · ×6 scaling)`;
    if (dimMult > 1) {
      multItems.unshift({
        label: dimLbl,
        amount: dimMult,
        note: dimNote,
        sourceRef: 'bonus:dimension',
        scalingTier: 'base',
      });
    }
  }

  const compoundingTotal =
    standingCompMult *
    scalePerMult *
    compoundingFightMult *
    markScaleMult *
    echoScaleMult *
    summitResonanceMult;
  const rawNonDimTotalMult =
    surgeMult *
    rainbowBaseMult *
    holoMult *
    conditionalMult *
    enemyMult *
    setMult *
    newPassives.mult *
    parryMult *
    earlyPenaltyMult *
    compoundingTotal;
  const nonDimTotalMult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, rawNonDimTotalMult));
  const nonDimNonFoeMult = enemyMult !== 0 ? nonDimTotalMult / enemyMult : nonDimTotalMult;
  const totalMult = Math.min(BASE_RULES.maxTotalMultiplier, Math.max(0.01, rawNonDimTotalMult * dimMult));
  // Keep `_setMultiplier` / `setCtx.nonFoeMult` free of `dimMult` because standalone `dealDamage`
  // multiplies by `dimensionMultiplier(d)` once — guaranteeing ZERO double-dipping everywhere!
  d._setMultiplier = nonDimNonFoeMult;
  setCtx.nonFoeMult = nonDimNonFoeMult;

  const dmg = flat * totalMult;
  const hpBeforeSet = d.foeHp;
  const hit = dealDamage(d, dmg, { alreadyDimensionScaled: true });
  d._deferredEvoEvents = prevDeferredEvo;
  const isSurgeHit = Boolean(d.surge?.active);
  emit(d, isSurgeHit ? 'surge_hit' : rainbowBoosted ? 'rainbow' : 'hit', hit, undefined, { slots: gearSet.slots });
  const primaryEventId = d.eventSeq;
  const primaryLineIdx = d._lines.length - 1;
  if (isSurgeHit && d.surge) {
    d.surge = { ...d.surge, sets: d.surge.sets + 1 };
    d.fightMetrics.surgeSets += 1;
  }
  if (!opts.auto) emitBoardWeapons(d, rewards, fx);
  for (const evoEv of deferredEvo) {
    notifyEvoEvent(d, evoEv);
  }
  const tutMinHp = tutorialHpFloor(d.openingTutorial, d.foeMaxHp);
  const ownFold: SetDamageFold = {
    setCtx,
    isPrimary: !opts.auto,
    baseFlat: flat,
    totalMult,
    dealtSoFar: hit,
    hpBeforeSet,
    overkillCredited: tutMinHp === 0 && hpBeforeSet > 0 && hit > hpBeforeSet ? hit - hpBeforeSet : 0,
    inAutoSet: false,
    primaryEventId,
    primaryLineIdx,
  };
  setCtx.fold = ownFold;

  if (opts.auto) {
    const line = d._lines[d._lines.length - 1];
    line.text = 'Echo Match';
    if (opts.echoSource) {
      line.source = opts.echoSource;
      const ev = d.events[d.events.length - 1];
      if (ev && ev.id === primaryEventId) ev.source = opts.echoSource;
    }
  } else {
    const collateral: NonNullable<RunState['log'][number]['set']>['collateral'] = {};
    const collBySrc = new Map<string, { label: string; amount: number; sourceRef: string; scalingTier: 'base' | 'scaling'; causedByEvoId?: string }>();
    const heldIds = d.weapons.map(w => w.id);
    const matchedSlotSet = new Set(matchedSlots);
    for (const r of rewards) {
      if (matchedIds.has(r.cardId) || !r.effectType) continue;
      const pts = r.points ?? 0;
      collateral[r.effectType] = (collateral[r.effectType] ?? 0) + pts;
      if (pts <= 0) continue;
      let ref: string | undefined;
      if (r.effectType === 'connected') {
        const slotIdx = d.board.findIndex(b => b.id === r.cardId);
        if (slotIdx >= 0) {
          const directConn = d.connections.find(
            c =>
              (c.positionA === slotIdx && matchedSlotSet.has(c.positionB)) ||
              (c.positionB === slotIdx && matchedSlotSet.has(c.positionA))
          );
          const anyConn = directConn ?? d.connections.find(c => c.positionA === slotIdx || c.positionB === slotIdx);
          if (anyConn?.createdBy && anyConn.createdBy !== 'natural') ref = anyConn.createdBy;
        }
        if (!ref) {
          const owner = ownerOfEvent('link_burst', undefined, heldIds);
          ref = owner ? `weapon:${owner}` : 'fx:link';
        }
      } else {
        const evMap: Record<string, RunEventType> = { explosion: 'blast', laser: 'laser', ricochet: 'ricochet' };
        const owner = evMap[r.effectType] ? ownerOfEvent(evMap[r.effectType], undefined, heldIds) : null;
        ref = owner ? `weapon:${owner}` : `fx:${r.effectType === 'explosion' ? 'blast' : r.effectType}`;
      }
      const isFx = ref.startsWith('fx:');
      const info = isFx ? { label: r.effectType === 'connected' ? 'Linked Cards' : r.effectType, sourceRef: ref } : describeSource(ref);
      const canonRef = info.sourceRef ?? ref;
      const evoId = causedByEvoOf(canonRef);
      const tier: 'base' | 'scaling' =
        canonRef.startsWith('evo:') || canonRef.startsWith('scaling_passive:') ? 'scaling' : 'base';
      const cur = collBySrc.get(canonRef);
      if (cur) cur.amount += pts;
      else collBySrc.set(canonRef, { label: info.label, amount: pts, sourceRef: canonRef, scalingTier: tier, ...(evoId ? { causedByEvoId: evoId } : {}) });
    }
    const collateralItems: FightLogMathItem[] = [...collBySrc.values()].map(c => ({
      label: c.label,
      amount: Math.round(c.amount * 10) / 10,
      note: 'collateral card damage',
      sourceRef: c.sourceRef,
      scalingTier: c.scalingTier,
      ...(c.causedByEvoId ? { causedByEvoId: c.causedByEvoId } : {}),
    }));

    const matchedPts = rewards.filter(r => matchedIds.has(r.cardId)).reduce((sum, r) => sum + (r.points ?? 0), 0);
    const cardBase = BASE_RULES.cardBasePoints ?? 2;
    const baseCards = matched.length * cardBase;
    const cardBonus = Math.max(0, Math.round((matchedPts - baseCards) * 10) / 10);
    const holoBonusEach = BASE_RULES.holoCardBonus ?? 4;
    const holoPts = holoInSet * holoBonusEach;
    const cardPowerMult = Math.max(0.1, d.fightScaling?.cardPowerMult ?? 1);
    const powerBonus = Math.round(matched.reduce((sum, c) => sum + (c.bonusPoints ?? 0) * cardPowerMult, 0) * 10) / 10;

    // Provenance-tagged Card Power & Holo flat breakdown (`cardPowerItems`)
    const cardBonusBySrc = new Map<string, { amt: number; scalingTier: 'base' | 'scaling'; kind: 'holo' | 'power' }>();
    const addCardBonusPart = (src: string, amt: number, scalingTier: 'base' | 'scaling', kind: 'holo' | 'power') => {
      if (amt <= 0) return;
      const key = `${kind}|${scalingTier}|${src}`;
      const cur = cardBonusBySrc.get(key);
      if (cur) cur.amt += amt;
      else cardBonusBySrc.set(key, { amt, scalingTier, kind });
    };
    for (const c of matched) {
      if (c.holo && holoBonusEach > 0) {
        const src = c.holoBy && c.holoBy !== 'natural' ? c.holoBy : 'bonus:holo';
        addCardBonusPart(src, holoBonusEach, src === 'bonus:holo' ? 'base' : 'scaling', 'holo');
      }
      const bp = c.bonusPoints ?? 0;
      if (bp > 0) {
        if (c.powerBySource && Object.keys(c.powerBySource).length > 0) {
          let accounted = 0;
          for (const [src, rawAmt] of Object.entries(c.powerBySource)) {
            if (rawAmt <= 0) continue;
            accounted += rawAmt;
            const isNat = src === 'natural';
            addCardBonusPart(isNat ? 'set:card_bonus' : src, rawAmt * cardPowerMult, isNat ? 'base' : 'scaling', 'power');
          }
          const rem = bp - accounted;
          if (rem > 0.05) {
            addCardBonusPart('set:card_bonus', rem * cardPowerMult, 'base', 'power');
          }
        } else {
          addCardBonusPart('set:card_bonus', bp * cardPowerMult, 'base', 'power');
        }
      }
    }
    const cardPowerItems: FightLogMathItem[] = [];
    for (const [key, entry] of cardBonusBySrc.entries()) {
      const src = key.split('|').slice(2).join('|');
      const rounded = Math.round(entry.amt * 10) / 10;
      if (rounded <= 0) continue;
      const info =
        src === 'bonus:holo'
          ? { label: 'Holo Card', sourceRef: 'bonus:holo' }
          : src === 'set:card_bonus'
            ? { label: 'Card Bonuses', sourceRef: 'set:card_bonus' }
            : describeSource(src);
      const canonRef = info.sourceRef ?? src;
      const evoId = causedByEvoOf(canonRef);
      cardPowerItems.push({
        label: entry.kind === 'holo' && src !== 'bonus:holo' ? `${info.label} (Holo)` : info.label,
        amount: rounded,
        note: entry.kind === 'holo' ? 'Holo card bonus' : 'Card Power bonus',
        sourceRef: canonRef,
        scalingTier: entry.scalingTier,
        ...(evoId ? { causedByEvoId: evoId } : {}),
      });
    }

    const cardBonusParts: string[] = [];
    if (holoPts > 0) cardBonusParts.push(`${holoInSet} Holo card${holoInSet === 1 ? '' : 's'} (+${holoPts})`);
    if (powerBonus > 0) {
      const cnt = matched.filter(c => (c.bonusPoints ?? 0) > 0).length;
      cardBonusParts.push(`${cnt} Power card${cnt === 1 ? '' : 's'} (+${powerBonus})`);
    }
    if (cardBonus > holoPts + powerBonus + 0.05) {
      cardBonusParts.push(`extra card points (+${Math.round((cardBonus - holoPts - powerBonus) * 10) / 10})`);
    }
    d._logSet = {
      cards: matchedPts,
      cardCount: matched.length,
      baseCards,
      ...(cardBonus > 0 ? { cardBonus } : {}),
      ...(slotBonusTotal > 0 ? { slotBonus: slotBonusTotal } : {}),
      ...(cardPowerItems.length > 0 ? { cardPowerItems } : {}),
      ...(slotBonusItems.length > 0 ? { slotBonusItems } : {}),
      ...(collateralItems.length > 0 ? { collateralItems } : {}),
      ...(cardBonusParts.length > 0 ? { cardBonusNote: cardBonusParts.join(', ') } : {}),
      baseDamageBeforeMult: Math.round(flat * 10) / 10,
      effectiveDimensions: effDim,
      dimensionMultiplier: dimMult,
      ...(surgeMult !== 1 ? { surgeMultiplier: surgeMult } : {}),
      ...(holoMult !== 1 ? { holoMultiplier: Math.round(holoMult * 1000) / 1000 } : {}),
      ...(Math.abs(compoundingTotal - 1) >= 0.005 ? { compoundingMult: Math.round(compoundingTotal * 1000) / 1000 } : {}),
      collateral,
      flatBonus: Math.round((flat - rawPoints) * 10) / 10,
      ...(flatItems.length > 0 ? { flatItems } : {}),
      multiplier: totalMult,
      ...(multItems.length > 0 ? { multItems } : {}),
      rainbow: rainbowBoosted,
      ...(matchType ? { matchType } : {}),
      extra: 0,
      hit,
      diffTraits: diffCount,
      sinceLastMs,
      combo: d.combo,
    };
    d.lastSetIgnition = {
      id: d.eventSeq,
      math: d._logSet,
      effectiveDimensions: effDim,
      dimensionMultiplier: dimMult,
      ...(parryRes.kind === 'parry' || parryRes.kind === 'perfect' ? { parryKind: parryRes.kind } : {}),
      lethal: d.foeHp <= 0,
      isBossOrElite: !!(d.level.isBoss || d.level.isElite || d.level.branchOf),
      foeName: d.foeName,
    };
    d._setFold = ownFold;
  }
  if (hotStreak.mult > 1 || hotStreak.flat > 0) emit(d, 'hot_streak_hit', hotStreak.mult);
  resolveTwins(d, matched);
  holdCards(d, matched);
  if (traps.blastSlots.length > 0) {
    executeTrapReverseBlast(d, traps.blastSlots);
  }
  afterSetGear(d, gearSet);
  springSnares(d, traps.sprungSlots);

  // Bookkeeping & stats for defeat conditions and Bounties (`fightMetrics`)
  d.matches += 1;
  if (!opts.auto) d.manualMatches += 1;
  d.setsThisWave += 1;
  d.fightMetrics.sets += 1;
  if (d.movesLeft !== null && !opts.auto) d.movesLeft -= 1;
  ensureMutableRoundStatsMatch(d);
  const s = d.roundStats;
  s.totalMatches += 1;
  s.currentStreak += 1;
  s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  s.matchTimes.push(sinceLastMs);
  s.consecutiveInvalidMatches = 0;
  d.lastMatchAtMs = d.elapsedMs;
  d.lastMatchRealMs = d.realElapsedMs;
  for (const c of matched) {
    s.shapesMatched.add(c.shape);
    s.colorsMatched.add(c.color);
    s.colorMatchCounts.set(c.color, (s.colorMatchCounts.get(c.color) ?? 0) + 1);
  }
  if (allUnique) {
    s.allDifferentMatches += 1;
  }
  if (rainbow) {
    d.fightMetrics.rainbows += 1;
  }
  if (pinatasInSet > 0) {
    d.pinatasMatched = (d.pinatasMatched ?? 0) + pinatasInSet;
  }
  if (sameColor && setColor) {
    s.allSameColorMatches += 1;
    d.colorSets[setColor] += 1;
    d.fightMetrics.sameColorSets += 1;
    recordFmColorSet(d, setColor);
  }
  if (sameShape) {
    d.fightMetrics.sameShapeSets += 1;
    if (setShape) {
      const prevCounts = d.shapeSets ?? { diamond: 0, oval: 0, squiggle: 0 };
      d.shapeSets = { ...prevCounts, [setShape]: prevCounts[setShape] + 1 };
    }
  }
  if (!opts.auto) {
    const prevStreak = d.shapeSetStreak ?? { diamond: 0, oval: 0, squiggle: 0 };
    const prevMax = d.maxShapeSetStreak ?? { diamond: 0, oval: 0, squiggle: 0 };
    const nextStreak: Record<Shape, number> = { diamond: 0, oval: 0, squiggle: 0 };
    if (sameShape && setShape) {
      nextStreak[setShape] = prevStreak[setShape] + 1;
    }
    d.shapeSetStreak = nextStreak;
    d.maxShapeSetStreak = {
      diamond: Math.max(prevMax.diamond, nextStreak.diamond),
      oval: Math.max(prevMax.oval, nextStreak.oval),
      squiggle: Math.max(prevMax.squiggle, nextStreak.squiggle),
    };
  }
  if (diffCount === 1) {
    d.fightMetrics.oneDiffSets += 1;
    if (diffAttrs.length === 1 && diffAttrs[0] === 'number') d.fightMetrics.numberOnlyDiffSets += 1;
  }
  if (numberMode === 'diff' && d.attributes.includes('number')) {
    d.fightMetrics.numberTriadSets += 1;
  }
  if (!opts.auto && sinceLastMs <= 4500) d.fightMetrics.quickSets += 1;
  if (!opts.auto && sinceLastRealMs >= patientWindowMs(d)) d.fightMetrics.patientSets += 1;
  if (hinted) d.fightMetrics.hintedSets += 1;
  if (matched.some(c => c.shape === 'squiggle')) s.squiggleMatches += 1;

  const faceDownCount = matched.filter(c => c.wasOriginallyFaceDown || c.isFaceDown).length;
  s.faceDownCardsMatched += faceDownCount;
  if (faceDownCount > 0) {
    bumpSynergy(d, 'hazards', faceDownCount);
    for (let k = 0; k < faceDownCount; k++) notifyEvoEvent(d, { on: 'hazard', hazardKind: 'face_down' });
  }
  s.bombsDefused += matched.filter(c => c.hasBomb).length;
  s.countdownCardsMatched += matched.filter(c => c.hasCountdown).length;

  const powerCards = matched.filter(c => (c.bonusPoints ?? 0) > 0).length;
  const goldCards = matched.filter(c => (c.bonusMoney ?? 0) > 0).length;
  const bonusCards = matched.filter(c => (c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0 || !!c.holo).length;
  d.bonusCardsMatched += bonusCards;
  d.fightMetrics.powerCards += powerCards;
  d.fightMetrics.goldCards += goldCards;
  d.fightMetrics.bonusCardsMatched += bonusCards;
  if (powerCards > 0) bumpSynergy(d, 'board_power', powerCards);

  // Destruction synergy & Soul Harvest bridge for direct connected cards (weapon blasts/lasers/ricochets go via destroyCards)
  const directCollateralCount = Math.max(0, primaryCards.length - matched.length);
  if (directCollateralCount > 0) {
    d._turnCardsDestroyed += directCollateralCount;
    bumpSynergy(d, 'destruction', directCollateralCount);
    for (let k = 0; k < directCollateralCount; k++) {
      for (const bw of rollBridges(d, 'onDestruction')) {
        if (bw.bridgeEffect?.effect === 'heal') {
          if (heal(d, bw.bridgeEffect.amount ?? 1)) {
            enqueue(d, 'weapon', 'heal');
            notifyBridgeTriggered(d, bw);
          }
        }
      }
    }
  }

  // Rewards (including dynamic Bounty Atlas `markedCardBonusCoins` across ALL Mark flavors)
  const markedBonusCoins = markedInSet > 0 ? markedInSet * (m.markedCardBonusCoins ?? 0) : 0;
  const rewardMoney = rewards.reduce((sum, r) => sum + (r.money ?? 0), 0);
  const money = Math.max(0, rewardMoney + markedBonusCoins + (fx?.bonusCoins ?? 0) + purity.coins + newPassives.bonusCoins);
  addCoins(d, money);
  heal(d, rewards.reduce((sum, r) => sum + (r.healing ?? 0), 0) + (fx?.bonusHealing ?? 0));
  const baseHints = rewards.reduce((sum, r) => sum + (r.hint ?? 0), 0) + (fx?.bonusHints ?? 0);
  if (baseHints > 0) addHints(d, baseHints);

  const connected = rewards.filter(r => r.effectType === 'connected').length;
  const connectedIds = new Set(rewards.filter(r => r.effectType === 'connected').map(r => r.cardId));
  const connSlots = connected > 0
    ? d.board.map((c, i) => (connectedIds.has(c.id) ? i : -1)).filter(i => i >= 0)
    : [];
  // Exclude solo-shackled Chain Gang cards (they remain on board Sticky and do not snap their tether)
  const destroyedMatchedSlots = matchedSlots.filter(slot => {
    const c = d.board[slot];
    return c && !(c.shackle && !matchedIds.has(c.shackle));
  });
  const consumedLinks = consumeTriggeredConnections(
    d,
    new Set<number>([...destroyedMatchedSlots, ...connSlots]),
    { deferRefill: true }
  );
  const totalLinksBroken = Math.max(connected, consumedLinks.snappedCount);
  if (totalLinksBroken > 0) {
    d.fightMetrics.linksDestroyed += totalLinksBroken;
    bumpSynergy(d, 'links', totalLinksBroken);
    // If both endpoints of a Link were matched directly inside the Set (e.g., Chain Gang pair), emit link_burst visual/audio
    if (connected === 0 && consumedLinks.snappedSlots.length > 0) {
      const snapSrc = consumedLinks.snappedConnections[0]?.createdBy;
      emit(d, 'link_burst', undefined, String(consumedLinks.snappedCount), {
        slots: consumedLinks.snappedSlots,
        ...(snapSrc && snapSrc !== 'natural' ? { source: snapSrc } : {}),
      });
    }
  }
  const linkTimeBonus = totalLinksBroken * (d.stats.echoTimeBonusPerLink || 0);
  const timeGained = addTime(d, (fx?.bonusTime ?? 0) + (enemyResult.timeDelta ?? 0) + linkTimeBonus);

  // D10: Route base weapon blasts, lasers, ricochets, and fire ignitions through canonical `destroyCards` & `igniteCardSlots`!
  let routedExpHit = 0;
  let routedLaserHit = 0;
  let routedRicHit = 0;
  let routedFireHit = 0;
  const shouldForceTutorialBlast =
    !opts.auto &&
    isAllCircleSet(matched) &&
    Boolean(d.openingTutorial && d.openingTutorial.phase === 'weapon' && d.openingTutorial.forceNextBlast);
  if (shouldForceTutorialBlast && d.openingTutorial) {
    const adjSet = new Set<number>();
    for (const sIdx of matchedSlots) {
      for (const aIdx of getAdjacentIndices(sIdx, d.board.length)) {
        if (touchable(d, aIdx) && !matchedSlots.includes(aIdx)) {
          adjSet.add(aIdx);
        }
      }
    }
    const forcedSlots = orderExplosionWaveIndices([...adjSet], d.board.length);
    if (forcedSlots.length > 0) {
      routedExpHit = destroyCards(d, forcedSlots, 'explosion');
    }
    d.openingTutorial = {
      ...d.openingTutorial,
      forceNextBlast: false,
      firstBlastLanded: routedExpHit > 0 || d.openingTutorial.firstBlastLanded,
    };
  }
  if (fx) {
    if (!shouldForceTutorialBlast && fx.explosiveCards.length > 0) {
      routedExpHit = destroyCards(d, slotsOf(d, fx.explosiveCards.map(c => c.id)), 'explosion');
    }
    if (fx.laserCards.length > 0) {
      routedLaserHit = destroyCards(d, slotsOf(d, fx.laserCards.map(c => c.id)), 'laser');
    }
    if (fx.ricochetCards.length > 0) {
      routedRicHit = destroyCards(d, slotsOf(d, fx.ricochetCards.map(c => c.id)), 'ricochet');
    }
    if (fx.bonusHealing > 0) recordWeaponEffectTriggered(d, 'heal');
    if (fx.bonusHints > 0) recordWeaponEffectTriggered(d, 'hint');
    if (fx.bonusTime > 0) recordWeaponEffectTriggered(d, 'time');
    if (fx.bonusCoins > 0) recordWeaponEffectTriggered(d, 'coin');
    if (fx.boardGrowth > 0) recordWeaponEffectTriggered(d, 'growth');
    if (fx.autoMatchedSets.length > 0) recordWeaponEffectTriggered(d, 'echo');
    if (fx.autoMatchedSets.length > 0) {
      d.fightMetrics.echoes += fx.autoMatchedSets.length;
      if (fx.autoMatchedSets.length >= 2) d.fightMetrics.doubleEchoes += 1;
      bumpSynergy(d, 'echoes', fx.autoMatchedSets.length);
    }
    if (fx.fireCards.length > 0) {
      routedFireHit = igniteCardSlots(d, slotsOf(d, fx.fireCards.map(c => c.id)), d._setMultiplier);
    }
  }
  if (!opts.auto && d.openingTutorial) {
    d.openingTutorial = recordOpeningTutorialMatch(d.openingTutorial, matched, d.attributes);
  }

  // Enemy board effects
  if (enemyResult.cardsToFlip.length) {
    const flip = new Set(enemyResult.cardsToFlip);
    d.board = d.board.map(c => {
      if (!flip.has(c.id)) return c;
      if (c.isFaceDown && !d.replacing.includes(c.id)) {
        d._revealedCardIds.add(c.id);
      }
      return { ...c, isFaceDown: false, wasOriginallyFaceDown: true };
    });
  }
  if (enemyResult.cardsToRemove.length) {
    const rm = new Set(enemyResult.cardsToRemove);
    const keep = new Set(primaryCards.map(c => c.id));
    const keepMask = d.board.map(c => !rm.has(c.id) || keep.has(c.id));
    removeBoardSlots(d, keepMask);
    syncLiveSynergy(d);
    emit(d, 'card_removed');
  }
  const growthFired = fx?.boardGrowth ?? 0;
  if (growthFired > 0) growBoard(d, growthFired);

  // Connector weapons (using effective stats for Tight Stage right-copy, damped entropy at <= 35%, and true 3-card Neural Network branching)
  const effLoadout = effectiveCombatLoadout(d);
  const connChance = effLoadout.stats.connectionChance ?? 0;
  let linkTriggered = false;
  if (connChance > 0) {
    if (shouldUseEntropy(connChance)) {
      const ent = rollEntropyProc(d.procAccum ?? {}, 'link', connChance, () => d._rng.next());
      d.procAccum = ent.nextState;
      linkTriggered = ent.triggered;
    } else {
      linkTriggered = d._rng.next() * 100 < connChance;
    }
  }
  if (linkTriggered) {
    const positions = matched.map(mc => d.board.findIndex(bc => bc.id === mc.id)).filter(p => p >= 0);
    const pair = selectPositionsToConnect(positions, d.connections, d.board.length);
    if (pair) {
      const before = d.connections.length;
      const connRef = activeLinkOwner(effLoadout.weapons);
      addConnection(d, pair[0], pair[1], connRef);
      if (effLoadout.stats.bonusConnectionChance > 0 && d._rng.next() * 100 < effLoadout.stats.bonusConnectionChance) {
        const branchRef = effLoadout.weapons.some(w => w.id === 'neural-network') ? 'weapon:neural-network' : connRef;
        addBranchingConnection(d, pair, branchRef);
      }
      emit(d, 'link', d.connections.length - before, undefined, { slots: newLinkSlots(d, before), source: connRef });
    }
  }

  // Understudy Shaded Double: left weapon fires twice on manual Sets during Shading
  if (!opts.auto && shadingActive && m.understudyDoubleLeftInShading) {
    refireLeftWeapon(d, 1);
  }

  if (!opts.auto) noteGrowth(d, { on: 'set', cards: matched, slots: gearSet.slots, rainbow, hinted, sinceLastMs: sinceLastRealMs });

  // Rule triggers (resolved by drain at the end of the action)
  if (fx) {
    fireBoardWeapons(
      d,
      { ...fx, boardGrowth: growthFired },
      { expHit: routedExpHit, laserHit: routedLaserHit, ricHit: routedRicHit, fireHit: routedFireHit }
    );
  } else if (routedExpHit > 0) {
    weaponFired(d, 'explosion', { do: 'explode', area: { shape: 'random', count: routedExpHit } });
  }
  if (linkTimeBonus > 0 && timeGained > 0 && !(fx && fx.bonusTime > 0)) {
    weaponFired(d, 'time', { do: 'time', seconds: linkTimeBonus });
  }
  enqueue(d, 'set');
  if (opts.isEcho) {
    recordWeaponEffectTriggered(d, 'echo');
    enqueue(d, 'echoSet');
    enqueue(d, 'weapon', 'echo');
    if (opts.echoSource?.startsWith('weapon:')) {
      d._turnWeaponsTriggered.add(opts.echoSource.slice(7));
    }
  } else if (!opts.auto) {
    enqueue(d, 'manualSet');
  }
  if (!opts.isEcho && fx?.autoMatchedSets?.length) {
    for (let i = 0; i < fx.autoMatchedSets.length; i++) enqueue(d, 'echoSet');
  }
  if (rainbow) enqueue(d, 'rainbow');
  if (bonusCards > 0) enqueue(d, 'bonusCardMatched');
  if (markedInSet > 0) enqueue(d, 'markedMatched');
  for (let i = 0; i < totalLinksBroken; i++) enqueue(d, 'linkDestroyed');
  resetIdleRules(d);

  newPassives.postRun();
  afterSetPassives(d, matched, rainbow, !!opts.auto, parryRes.kind === 'parry' || parryRes.kind === 'perfect');
  d._setCtx = prevCtx;
  if (opts.auto) {
    d._setMultiplier = prevSetMult;
    if (d._setFold) d._setFold.inAutoSet = prevInAutoSet;
  }

  return {
    matched,
    slots: matchedSlots,
    prevSetSlots,
    diffCount,
    differingAttrs: diffAttrs,
    sameColor,
    color: setColor,
    sameShape,
    shape: setShape,
    allDiffShape,
    numberMode,
    numberValue,
    rainbow,
    sinceLastMs,
    sinceLastRealMs,
    combo: d.combo,
    cleanStreak: d.cleanStreak,
    hinted,
    parryKind: parryRes.kind,
    tricksPaid: d._turnTricksPaid,
    boardLength: boardLengthSnap,
    linkedSlotSet: linkedSlotSetSnap,
    slotBonuses: slotBonusSnap,
    hearts: heartsSnap,
    maxHearts: maxHeartsSnap,
    shields: shieldsSnap,
    bounty: bountyBeforeMatch,
  };
};

const replaceCards = (d: Draft, ids: Set<string>, ended: boolean): number[] => {
  const indices: number[] = [];
  const stickyBroken: { slot: number; hasBounty: boolean }[] = [];
  const paidSet = new Set(d.paidPinataIds ?? []);
  const m = mods(d);
  const snowHoloCrack = Boolean(m.stickyProtectsSnowball);
  const resetThorn =
    d.elapsedMs + TRICK_RULES.thornMs + TRICK_RULES.thornMsPerExtraTrait * Math.max(0, d.attributes.length - 3);
  d.board = d.board.map((c, i) => {
    if (!ids.has(c.id)) return c;
    if (isCardSticky(c)) {
      const nextHp = (c.health ?? 1) - 1;
      if (nextHp <= 1) {
        return {
          ...c,
          health: undefined,
          wasSticky: true,
          ...(c.tar === 1 ? { tar: 2 as const } : {}),
          selected: false,
          ...(snowHoloCrack ? { holo: true } : {}),
          ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
        };
      }
      return {
        ...c,
        health: nextHp,
        selected: false,
        ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
      };
    }
    const cracked = isCardCrackedSticky(c);
    const hasBounty = (c.bounty ?? 0) > 0;
    if (cracked || hasBounty) {
      stickyBroken.push({ slot: i, hasBounty });
    }
    indices.push(i);
    return c;
  });
  // Giant Card: when a Giant anchor leaves the board, also replace its 3 covered shadow slots cleanly
  const clearedGiantIds = new Set<string>();
  for (const idx of indices) {
    const c = d.board[idx];
    if (c?.isGiant) clearedGiantIds.add(c.id);
  }
  if (clearedGiantIds.size > 0) {
    const idxSet = new Set(indices);
    for (let j = 0; j < d.board.length; j++) {
      const sh = d.board[j];
      if (sh?.giantHostId && clearedGiantIds.has(sh.giantHostId) && !idxSet.has(j)) {
        indices.push(j);
        idxSet.add(j);
      }
    }
    indices.sort((a, b) => a - b);
  }
  returnToDeck(d, indices.map(i => d.board[i]));
  for (const { slot: i, hasBounty } of stickyBroken) {
    const c = d.board[i];
    if (!c) continue;
    d.roundStats.tripleCardsCleared += 1;
    if (ended) continue;
    d._lastTriggerSlot = i;
    if (hasBounty && c.bounty) {
      if (paidSet.has(c.id)) {
        emit(d, 'pinata_break', undefined, undefined, { slots: [i] });
      } else {
        d.fightMetrics.pinatasBroken += 1;
        emit(d, 'pinata_break', dealDamage(d, c.bounty * d._setMultiplier * foeMultiplier(d)), undefined, { slots: [i] });
      }
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
    }
    if (c.isWild && m.wildsArriveSticky) {
      addCoins(d, m.wildsArriveSticky.crackCoins);
    }
  }
  if (!ended && stickyBroken.length > 0) {
    d.fightMetrics.stickyBroken += stickyBroken.length;
    bumpSynergy(d, 'sticky', stickyBroken.length);
    for (const { hasBounty } of stickyBroken) {
      enqueue(d, 'stickyBroken', undefined, undefined, hasBounty ? { bountyOnly: true } : undefined);
    }
  }
  if (d.paidPinataIds?.length) {
    d.paidPinataIds = d.paidPinataIds.filter(id => !ids.has(id));
  }
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (!ids.has(k)) nextMults[k] = v;
    }
    d.burnMults = nextMults;
  }
  if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
    const nextIgn: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
      if (!ids.has(k)) nextIgn[k] = v;
    }
    d.burnIgnitedBy = nextIgn;
  }
  return indices.filter(i => i >= 0 && i < d.board.length);
};

const WEAPON_TRIGGER: Partial<Record<NonNullable<Weapon['specialEffect']>, WeaponTriggerKind>> = {
  explosive: 'explosion',
  laser: 'laser',
  fire: 'fire',
  ricochet: 'ricochet',
  echo: 'echo',
  healing: 'heal',
  coinGain: 'coin',
  timeGain: 'time',
  hintGain: 'hint',
  boardGrowth: 'growth',
};

/** Smart Echo Set selector for Resonance Wave, Buddy Gem, and Twin Echoes. */
const selectEchoSet = (
  d: Draft,
  sets: Card[][],
  priority?: AutoSetOptions['priority']
): Card[] => {
  if (sets.length <= 1 || !priority) return d._rng.pick(sets);
  const slotById = new Map<string, number>();
  d.board.forEach((c, i) => slotById.set(c.id, i));
  const linkedSlots = new Set<number>(d.connections.flatMap(c => [c.positionA, c.positionB]));

  if (priority === 'same_number') {
    const sameNum = sets.filter(set => {
      const concrete = set.filter(c => !c.isWild);
      return concrete.length <= 1 || concrete.every(c => c.number === concrete[0].number);
    });
    return sameNum.length > 0 ? d._rng.pick(sameNum) : d._rng.pick(sets);
  }

  let bestScore = -1;
  let bestSets: Card[][] = [];
  for (const set of sets) {
    let score = 0;
    if (priority === 'hazards_marks_holo') {
      for (const c of set) {
        if (c.hasBomb || c.hasCountdown || c.thornAt !== undefined || c.fuseAt !== undefined || c.fuseHot) score += 4;
        if (c.holo) score += 3;
        if (isCardMarked(c, d.gear.bounty)) score += 3;
        if (c.wasOriginallyFaceDown) score += 2;
      }
    } else if (priority === 'evo_charge') {
      const slots = set.map(c => slotById.get(c.id) ?? -1);
      for (const t of d.weaponEvolutions) {
        if (t.phase !== 'charging' || t.weaponId === 'echo-stone') continue;
        if (setAdvancesChargingEvo(d, set, slots, linkedSlots, t)) {
          score += t.almostReady ? 3 : 2;
        }
      }
    }
    if (score > bestScore) {
      bestScore = score;
      bestSets = [set];
    } else if (score === bestScore) {
      bestSets.push(set);
    }
  }
  return bestScore > 0 && bestSets.length > 0 ? d._rng.pick(bestSets) : d._rng.pick(sets);
};

const triggerEffectFor = (kind: WeaponTriggerKind): Effect => {
  switch (kind) {
    case 'explosion': return { do: 'explode', area: { shape: 'random', count: 4 } };
    case 'laser': return { do: 'laser', area: { shape: 'row' } };
    case 'fire': return { do: 'ignite', count: 1 };
    case 'ricochet': return { do: 'ricochet', count: 2 };
    case 'echo': return { do: 'autoSet' };
    case 'heal': return { do: 'heal', amount: 1 };
    case 'coin': return { do: 'coins', amount: 2 };
    case 'time': return { do: 'time', seconds: 3 };
    case 'hint': return { do: 'hint', amount: 1 };
    case 'growth': return { do: 'growBoard', count: 1 };
  }
};

/** Re-fire Understudy's left neighbor weapon (`refireLeftWeapon` / `understudyDoubleLeftInShading`). */
const refireLeftWeapon = (d: Draft, times: number): boolean => {
  if (times <= 0) return false;
  let usIdx = -1;
  for (let i = 1; i < d.weapons.length; i++) {
    if (d.weapons[i].id === UNDERSTUDY_ID && d.weapons[i - 1]?.id !== UNDERSTUDY_ID) {
      usIdx = i;
      break;
    }
  }
  if (usIdx <= 0) return false;
  const left = d.weapons[usIdx - 1];
  if (!left || left.id === UNDERSTUDY_ID) return false;
  let firedAny = false;
  const trigKind = left.specialEffect ? WEAPON_TRIGGER[left.specialEffect] : undefined;
  const leftRuleKey = `w${usIdx - 1}:${left.id}#0`;
  for (let t = 0; t < times; t++) {
    if (trigKind) {
      applyEffect(d, triggerEffectFor(trigKind), left.name, left.id);
      firedAny = true;
    } else {
      const adv = left as AdventureWeapon;
      const firstRule = adv.rules?.[0];
      if (firstRule?.effects?.length) {
        const rs = d.ruleState[leftRuleKey];
        if (firstRule.maxPerFight !== undefined && (rs?.fightFirings ?? 0) >= firstRule.maxPerFight) break;
        if (firstRule.maxPerWave !== undefined && (rs?.waveFirings ?? 0) >= firstRule.maxPerWave) break;
        if (firstRule.maxPerTurn !== undefined && (d._turnRuleFirings.get(leftRuleKey) ?? 0) >= firstRule.maxPerTurn) break;
        if (firstRule.maxPerFight !== undefined || firstRule.maxPerWave !== undefined) {
          d.ruleState[leftRuleKey] = {
            ...(rs ?? {}),
            fightFirings: (rs?.fightFirings ?? 0) + 1,
            waveFirings: (rs?.waveFirings ?? 0) + 1,
          };
        }
        if (firstRule.maxPerTurn !== undefined) {
          d._turnRuleFirings.set(leftRuleKey, (d._turnRuleFirings.get(leftRuleKey) ?? 0) + 1);
        }
        for (const eff of firstRule.effects) {
          if (applyEffect(d, eff, left.name, left.id)) firedAny = true;
        }
      } else {
        const dealt = dealDamage(d, 10 * d._setMultiplier * foeMultiplier(d));
        if (dealt > 0) {
          emit(d, 'hit', dealt, left.name);
          firedAny = true;
        }
      }
    }
  }
  return firedAny;
};

const autoSet = (d: Draft, sourceOrOpts?: string | AutoSetOptions): boolean => {
  const opts: AutoSetOptions =
    typeof sourceOrOpts === 'string' ? { source: sourceOrOpts } : (sourceOrOpts ?? {});

  // Hard anti-loop & FX_BUDGET guard
  if (d._echoesThisAction >= MAX_ECHOES_PER_ACTION || d._echoDepth >= 2) return false;

  const m = mods(d);
  // Unified Echo suppression / banking (Ice Block Frozen Echo Bank, Temporal Rift Echo Bank)
  if (!opts.bypassBank) {
    if (
      m.suppressEchoesWhileFrozen &&
      (d.bankedEchoes ?? 0) < m.suppressEchoesWhileFrozen.maxBank &&
      d.board.some((c, i) => touchable(d, i) && (c.frozen ?? 0) > 0)
    ) {
      const nextBank = (d.bankedEchoes ?? 0) + 1;
      d.bankedEchoes = nextBank;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: nextBank };
      emit(d, 'rule', nextBank, 'Echo Frozen!');
      return false;
    }
    const suppressCap = m.suppressEchoBankCount ?? 0;
    if (suppressCap > 0 && (d.bankedEchoes ?? 0) < suppressCap) {
      const nextBank = (d.bankedEchoes ?? 0) + 1;
      d.bankedEchoes = nextBank;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: nextBank };
      emit(d, 'rule', nextBank, 'Echo Banked!');
      return false;
    }
  }

  const availableBoard = d.board.filter(c => !d.replacing.includes(c.id));
  const sets = allSets(availableBoard, d.attributes);
  if (sets.length === 0) return false;

  // Canonical single-source Echo accounting (only incremented when an Echo Set actually executes)
  d._echoesThisAction += 1;
  d._echoDepth += 1;
  d.fightMetrics.echoes += 1;
  if (d._echoesThisAction === 2) d.fightMetrics.doubleEchoes += 1;
  bumpSynergy(d, 'echoes', 1);

  try {
    const priority = opts.priority ?? m.echoPriority;
    const set = selectEchoSet(d, sets, priority);
    const setSlots = set.map(c => d.board.findIndex(b => b.id === c.id)).filter(i => i >= 0);

    // Full-Trigger Parity: pass full `d.board` so 3-column grid geometry and `d.connections` indices stay aligned,
    // then strip any cards already leaving in `d.replacing` from returned collateral.
    const preEchoReplacing = new Set(d.replacing);
    const combatLoadout = effectiveCombatLoadout(d);
    const resolved = resolveMatch({
      board: d.board,
      selected: set,
      playerStats: { ...combatLoadout.stats, echoChance: 0 },
      weapons: combatLoadout.weapons,
      activeAttributes: d.attributes,
      connections: d.connections,
      rng: d._weaponRng.next,
      procAccum: d.procAccum ?? {},
      skipEchoRoll: true,
    });
    if (resolved.weaponEffects.nextProcAccum) {
      d.procAccum = resolved.weaponEffects.nextProcAccum;
    }

    const notReplacing = (c: Card) => !preEchoReplacing.has(c.id);
    const echoFx = {
      ...resolved.weaponEffects,
      explosiveCards: resolved.weaponEffects.explosiveCards.filter(notReplacing),
      laserCards: resolved.weaponEffects.laserCards.filter(notReplacing),
      ricochetCards: resolved.weaponEffects.ricochetCards.filter(notReplacing),
      fireCards: resolved.weaponEffects.fireCards.filter(notReplacing),
    };

    // Cascade Core (`onEcho → fireCard`): roll directly inside canonical autoSet BEFORE Vent the Core!
    if (combatLoadout.weapons.some(w => w.specialEffect === 'bridge')) {
      const busyIds = new Set<string>([
        ...d.replacing,
        ...resolved.cards.map(c => c.id),
        ...echoFx.fireCards.map(c => c.id),
      ]);
      const candidates = d.board.filter(c => !c.onFire && !busyIds.has(c.id));
      for (const b of rollBridgeEffects('onEcho', combatLoadout.weapons, d._weaponRng.next)) {
        if (b.effect === 'fireCard') {
          const count = b.amount ?? 1;
          let addedAny = false;
          for (let i = 0; i < count && candidates.length > 0; i++) {
            const pickIdx = Math.floor(d._weaponRng.next() * candidates.length);
            const [picked] = candidates.splice(pickIdx, 1);
            busyIds.add(picked.id);
            echoFx.fireCards.push(picked);
            addedAny = true;
          }
          if (addedAny) notifyEvoEvent(d, { on: 'own', weaponId: 'cascade-core' });
        }
      }
    }

    // Cascade Core Vent the Core: cancel next N Echo fire ignitions for permanent Echo damage + heal
    if (echoFx.fireCards.length > 0 && m.cancelEchoIgnitions && (d.suppressedEchoIgnitionsLeft ?? 0) > 0) {
      echoFx.fireCards = [];
      d.suppressedEchoIgnitionsLeft = Math.max(0, (d.suppressedEchoIgnitionsLeft ?? 0) - 1);
      d.evoCounters = { ...(d.evoCounters ?? {}), suppressedEchoIgnitions: (d.evoCounters?.suppressedEchoIgnitions ?? 0) + 1 };
      d.fightScaling = {
        ...(d.fightScaling ?? {}),
        cascadeEchoDamageBonus: (d.fightScaling?.cascadeEchoDamageBonus ?? 0) + m.cancelEchoIgnitions.bonusEchoDamage,
      };
      if (m.cancelEchoIgnitions.healAmount > 0) heal(d, m.cancelEchoIgnitions.healAmount);
      emit(d, 'rule', m.cancelEchoIgnitions.bonusEchoDamage, 'Core Vented!');
      if (d.suppressedEchoIgnitionsLeft <= 0) {
        endEvolution(d, 'cascade-core');
      }
    }

    const allCards: Card[] = [];
    const allRewards: CardReward[] = [];
    for (let idx = 0; idx < resolved.cards.length; idx++) {
      const c = resolved.cards[idx];
      if (!preEchoReplacing.has(c.id)) {
        allCards.push(c);
        if (resolved.rewards[idx]) allRewards.push(resolved.rewards[idx]);
      }
    }
    emit(d, 'echo', undefined, String(set.length), { slots: setSlots });
    const echoTel = applyMatch(d, allCards, allRewards, echoFx, {
      auto: true,
      isEcho: true,
      noRiftRetrigger: opts.noRiftRetrigger,
      echoSource: opts.source,
    });

    // Only replace primary Echo cards that actually remain in d.replacing (routed blast/laser/ricochet were handled by destroyCards!)
    // Also clear any Giant Card shadow slots covered by replaced hosts so shadow IDs never leak permanently in d.replacing.
    const replacingSet = new Set(d.replacing);
    const ids = new Set(allCards.map(c => c.id).filter(id => replacingSet.has(id)));
    const clearFromReplacing = new Set(ids);
    for (const c of d.board) {
      if (c.giantHostId && ids.has(c.giantHostId)) clearFromReplacing.add(c.id);
    }
    d.replacing = d.replacing.filter(id => !clearFromReplacing.has(id));
    const indices = replaceCards(d, ids, false);
    if (indices.length) {
      const refilledSlots = refill(d, indices, { scope: 'echo_slots' });
      onRefillPassives(d, refilledSlots, 'echo_slots');
    }

    // Echo Parity: first Echo Set per manual turn advances charging weapon evolutions (powers Buddy Gem without chained multi-evo spikes!)
    if (d._echoesThisAction <= 1) {
      evaluateWeaponEvolutionsOnSet(d, echoTel);
    }

    return true;
  } finally {
    d._echoDepth = Math.max(0, d._echoDepth - 1);
  }
};

/**
 * Synchronously burn one wave of pending `onFire` cards (or a single card when `onlyCardId`
 * is specified by the legacy `BURN` action): deals burn damage in one batched hit event,
 * rolls the 10% neighbor fire-jump (which drains on the very next wave), recycles burned slots,
 * pays coins/synergy/Piñata bounties, and queues `cardBurned` / `cardBroken` / `linkDestroyed`.
 */
const burnPendingCards = (d: Draft, onlyCardId?: string): number => {
  if (d.status !== 'playing') return 0;
  const remainingBudget = Math.max(0, MAX_BURNS_PER_ACTION - d._burnsThisAction);
  if (remainingBudget <= 0) return 0;

  let primarySlots: number[];
  if (onlyCardId !== undefined) {
    const idx = d.board.findIndex(c => c.id === onlyCardId);
    if (idx === -1) return 0;
    primarySlots = [idx];
  } else {
    primarySlots = d.board
      .map((c, i) => (c.onFire && touchable(d, i) ? i : -1))
      .filter(i => i >= 0)
      .sort((a, b) => (d.board[a].fireStartTime ?? 0) - (d.board[b].fireStartTime ?? 0) || a - b)
      .slice(0, remainingBudget);
    if (primarySlots.length === 0) return 0;
  }

  const visited = new Set<number>(primarySlots);
  const linked: number[] = [];
  const linkedArmored: number[] = [];
  if (d.connections.length) {
    const traversed = new Set<number>();
    for (const idx of primarySlots) {
      if (traversed.has(idx)) continue;
      for (const p of getLinkedDestructionPositions(d.connections, idx, traversed)) {
        if (visited.has(p) || p < 0 || p >= d.board.length || !touchable(d, p)) continue;
        visited.add(p);
        if (isCardSticky(d.board[p])) {
          linkedArmored.push(p);
          const lc = d.board[p];
          if (lc && (lc.bounty ?? 0) > 0 && !(lc.cairnTier && lc.cairnTier > 0)) {
            d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
          }
        } else {
          linked.push(p);
        }
      }
    }
  }
  const m = mods(d);
  if (linkedArmored.length > 0) {
    const snowHoloCrack = Boolean(m.stickyProtectsSnowball);
    updateCards(d, linkedArmored, c => {
      const nextHp = (c.health ?? 1) - 1;
      if (nextHp <= 1) {
        return {
          ...c,
          health: undefined,
          wasSticky: true,
          ...(c.tar === 1 ? { tar: 2 as const } : {}),
          ...(snowHoloCrack ? { holo: true } : {}),
        };
      }
      return { ...c, health: nextHp };
    });
  }
  const consumedBurnLinks = consumeTriggeredConnections(d, new Set<number>([...primarySlots, ...linked, ...linkedArmored]));
  const burnLinksBroken = Math.max(linked.length + linkedArmored.length, consumedBurnLinks.snappedCount);

  const burned = [...primarySlots, ...linked];
  const linkedSet = new Set<number>(linked);
  const burnedCards = burned
    .map(i => ({ slot: i, card: d.board[i] }))
    .filter((x): x is { slot: number; card: Card } => Boolean(x.card));
  const burnedCount = burnedCards.length;
  if (burnedCount === 0) return 0;

  d._lastBurnedSlots = burned;
  const primaryBurnCard = d.board[primarySlots[0]];
  const fallbackPrimaryMult = d.burnMults?.[primaryBurnCard?.id] ?? 1;
  const primaryBurnRef = primaryBurnCard ? d.burnIgnitedBy?.[primaryBurnCard.id] : undefined;
  const burnScale = Math.max(0.1, (d.fightScaling?.burnMult ?? 1) * (m.burnMult ?? 1));
  const linkScale = effectiveLinkDamageMult(d);
  const burnPerCard = 2 + (d.stats.burnDamage ?? 0) + (d.fightScaling?.burnDamageBonus ?? 0);
  const rawBurn =
    burnedCards.reduce((sum, { slot, card }) => {
      const cMult = d.burnMults?.[card.id] ?? fallbackPrimaryMult;
      const perCardMult = linkedSet.has(slot) ? linkScale : 1;
      return sum + burnPerCard * cMult * perCardMult;
    }, 0) * burnScale;
  const prevBurnChain = d._chain;
  if (primaryBurnRef) d._chain = [...prevBurnChain, primaryBurnRef];
  try {
    emit(d, 'hit', dealDamage(d, rawBurn * foeMultiplier(d)), 'Burn', {
      slots: burned,
      cards: burnedCards.map(x => x.card),
    });
  } finally {
    d._chain = prevBurnChain;
  }

  // 10% chance per primary burning card that fire jumps to an adjacent untouched card (before recycling)
  const burnedSet = new Set(burned);
  const jumpTargets: number[] = [];
  const jumpMults: Record<string, number> = {};
  const jumpIgniters: Record<string, string> = {};
  if (!m.suppressFire) {
    for (const idx of primarySlots) {
      if (d._rng.next() < 0.1) {
        const pCard = d.board[idx];
        const pMult = d.burnMults?.[pCard?.id] ?? 1;
        const pIgn = pCard ? d.burnIgnitedBy?.[pCard.id] : undefined;
        const adj = getAdjacentIndices(idx, d.board.length).filter(
          i => d.board[i] && touchable(d, i) && !d.board[i].onFire && !burnedSet.has(i) && !jumpTargets.includes(i)
        );
        if (adj.length) {
          const t = d._rng.pick(adj);
          jumpTargets.push(t);
          if (pMult !== 1) jumpMults[d.board[t].id] = pMult;
          if (pIgn) jumpIgniters[d.board[t].id] = pIgn;
        }
      }
    }
  }
  if (jumpTargets.length > 0) {
    const orderedJumps = orderFireWaveIndices(jumpTargets, d.board.length);
    if (Object.keys(jumpMults).length > 0) {
      d.burnMults = { ...(d.burnMults ?? {}), ...jumpMults };
    }
    if (Object.keys(jumpIgniters).length > 0) {
      d.burnIgnitedBy = { ...(d.burnIgnitedBy ?? {}), ...jumpIgniters };
    }
    const jumpOrder = new Map<number, number>();
    orderedJumps.forEach((slotIdx, orderIdx) => jumpOrder.set(slotIdx, orderIdx));
    d.board = d.board.map((c, i) => {
      const orderIdx = jumpOrder.get(i);
      return orderIdx !== undefined ? { ...c, onFire: true, fireStartTime: d.elapsedMs + 1 + orderIdx * 0.001 } : c;
    });
    emit(d, 'fire', orderedJumps.length, undefined, { slots: orderedJumps });
  }

  const paidPinatas = new Set(d.paidPinataIds ?? []);
  const stickyBurnedEvents: boolean[] = [];
  for (const { slot, card: c } of burnedCards) {
    const stickyOrCracked = isCardStickyOrCracked(c);
    const hasBounty = Boolean(c.bounty && !paidPinatas.has(c.id));
    if (stickyOrCracked) {
      stickyBurnedEvents.push(hasBounty);
      d.roundStats.tripleCardsCleared += 1;
    }
    if (hasBounty) {
      if (!stickyOrCracked) {
        stickyBurnedEvents.push(true);
        d.roundStats.tripleCardsCleared += 1;
      }
      const bMult = d.burnMults?.[c.id] ?? fallbackPrimaryMult;
      d.fightMetrics.pinatasBroken += 1;
      if (!(c.cairnTier && c.cairnTier > 0)) {
        d.pinatasMatched = (d.pinatasMatched ?? 0) + 1;
      }
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
      emit(d, 'pinata_break', dealDamage(d, c.bounty! * bMult * foeMultiplier(d)), undefined, { slots: [slot] });
    }
  }
  const burnedIds = new Set(burnedCards.map(x => x.card.id));
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (!burnedIds.has(k)) nextMults[k] = v;
    }
    d.burnMults = nextMults;
  }
  if (d.burnIgnitedBy && Object.keys(d.burnIgnitedBy).length > 0) {
    const nextIgn: Record<string, string> = {};
    for (const [k, v] of Object.entries(d.burnIgnitedBy)) {
      if (!burnedIds.has(k)) nextIgn[k] = v;
    }
    d.burnIgnitedBy = nextIgn;
  }

  // Recycle burned cards BEFORE Synergy/evolution notifications can mutate d.board via openingEffects
  recycle(d, burned, { scope: 'burned_slots' });
  addCoins(d, burnedCount);
  d.fightMetrics.burns += primarySlots.length;
  d.fightMetrics.cardsBurned += burnedCount;
  d._turnCardsDestroyed += burnedCount;
  d._turnCardsBurned += burnedCount;
  d._burnsThisAction += burnedCount;
  bumpSynergy(d, 'burn', burnedCount);
  bumpSynergy(d, 'destruction', burnedCount);
  if (burnLinksBroken > 0) {
    d.fightMetrics.linksDestroyed += burnLinksBroken;
    bumpSynergy(d, 'links', burnLinksBroken);
  }
  if (stickyBurnedEvents.length > 0) {
    d.fightMetrics.stickyBroken += stickyBurnedEvents.length;
    bumpSynergy(d, 'sticky', stickyBurnedEvents.length);
    for (const hasBounty of stickyBurnedEvents) {
      enqueue(d, 'stickyBurned');
      enqueue(d, 'stickyBroken', undefined, undefined, hasBounty ? { bountyOnly: true } : undefined);
    }
  }
  for (let k = 0; k < burnedCount; k++) {
    for (const bw of rollBridges(d, 'onDestruction')) {
      if (bw.bridgeEffect?.effect === 'heal') {
        if (heal(d, bw.bridgeEffect.amount ?? 1)) {
          enqueue(d, 'weapon', 'heal');
          notifyBridgeTriggered(d, bw);
        }
      }
    }
  }
  for (let k = 0; k < primarySlots.length; k++) enqueue(d, 'cardBurned');
  for (let k = 0; k < burnLinksBroken; k++) enqueue(d, 'linkDestroyed');
  return burnedCount;
};

const HOOKS: FightHooks = {
  autoSet,
  burnPending: burnPendingCards,
  applyEffect,
  endEvolution,
  extendEvolutions,
  chargeEvolutions: (d, amount) => chargeWeaponEvolutions(d, 'all', amount),
  ascendEvolutions,
  suppressEvolution,
  refireLeftWeapon,
  onGrowth: handleGrowthSignal,
  onEvoEvent: evaluateWeaponEvolutionsOnEvent,
};

// ─── Setup ──────────────────────────────────────────────────────────────────

export interface RunOverrides extends LoadoutOptions {
  /** Override starting hearts (e.g. carry HP across floors in Starfall Summit) */
  startingHearts?: number;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers (keeps universal chassis) */
  blankEvolutionRules?: boolean;
  /** Enable 2P Co-Op combat rules (Golden Cage at 0 hearts & co-op sync actions; default false) */
  isCoop?: boolean;
  /** Starfall Summit run-wide scaling bonuses (Resonance, Scaling Rate, Evo Mastery, Slot Mastery, Starforge) */
  summitScaling?: SummitRunScaling;
  /** Force the 4-phase guided 1-1 opening tutorial even when 1-1 was already cleared (Replay Walkthrough) */
  forceOpeningTutorial?: boolean;
}

export interface CreateRunOptions {
  seed: number;
  /** Replace the level's accumulated features (dev tools & tests) */
  features?: Set<FeatureFlag>;
  /** Optional overrides used by Starfall Summit runs without affecting Adventure Mode */
  overrides?: RunOverrides;
  /** Optional run-level relief / Friendly Tailwind modifiers */
  relief?: RunReliefOptions;
  /** Opt-in lab telemetry: count firings & zero-op firings per rule key (zero overhead when omitted) */
  trackRuleFirings?: boolean;
}

export const createRun = (rawLevel: LevelDef, save: AdventureSave, opts: CreateRunOptions): RunState => {
  const fighter = save.selectedFighter;
  const rng = createRng(opts.seed);
  const foeRng = createRng((opts.seed ^ 0x2545f491) >>> 0);
  const ov = opts.overrides;
  const relief = opts.relief;
  const forceTut = Boolean(ov?.forceOpeningTutorial);
  const chMod = relief?.tailwindActive ? undefined : relief?.challengeModifier;
  const activeChallengeIds =
    !relief?.tailwindActive && relief?.activeChallengeIds && relief.activeChallengeIds.length > 0
      ? [...relief.activeChallengeIds]
      : undefined;

  // Apply level-level Toggleable Challenge modifiers (+1 Extra Trait, Instant Max Traits, Board Size, Hazards, Trait Surge)
  const level: LevelDef = applyChallengeModifiersToLevel(rawLevel, chMod);

  // Compact Belt modifier (`maxWeapons`): cleanly restricts equipped weapons to the first N belt slots
  const effectiveSave: AdventureSave =
    chMod?.maxWeapons !== undefined && save.charms.length > chMod.maxWeapons
      ? { ...save, charms: save.charms.slice(0, chMod.maxWeapons) }
      : save;

  const loadout = startingLoadout(level, effectiveSave, forceTut ? new Set() : opts.features, () => rng.next(), ov);
  const features = loadout.features;
  const gear = forceTut ? false : features.has('gear');
  const { stats: rawStats, weapons, maxHearts: rawMaxHearts, timer: rawTimer, bonusDamagePerMatch, coinBonusPercent } = loadout;
  const stats = chMod?.noHints ? { ...rawStats, hints: 0 } : rawStats;
  const lockOneHp = gear && (loadout.modifiers.passiveTuning?.['glass.lockOneHp'] ?? 0) > 0;
  let computedMaxHearts =
    rawMaxHearts !== null
      ? lockOneHp
        ? 1
        : Math.max(1, rawMaxHearts + (relief?.extraHearts ?? 0))
      : null;
  if (computedMaxHearts !== null && !lockOneHp && chMod) {
    if (chMod.heartsPenalty && chMod.heartsPenalty > 0) {
      computedMaxHearts = Math.max(1, computedMaxHearts - chMod.heartsPenalty);
    }
    if (chMod.heartsCap !== undefined) {
      computedMaxHearts = Math.min(computedMaxHearts, Math.max(1, chMod.heartsCap));
    }
  }
  const maxHearts = computedMaxHearts;
  const timer =
    rawTimer !== null && relief?.timerScale && relief.timerScale !== 1
      ? Math.max(10, Math.round(rawTimer * relief.timerScale))
      : rawTimer;
  const resolvedHearts =
    features.has('hearts') && maxHearts !== null
      ? ov?.startingHearts !== undefined
        ? Math.max(1, Math.min(maxHearts, ov.startingHearts))
        : maxHearts
      : null;
  const useOpeningTutorial = forceTut || (!gear && shouldUseOpeningTutorial(level, save));
  const openingTutorial = useOpeningTutorial ? createOpeningTutorialState() : null;
  const firstFoe = level.foes[0];
  const dimension = openingTutorial ? null : initDimensionState(level, firstFoe);
  const attributes = openingTutorial
    ? tutorialAttributesForPhase(openingTutorial.phase)
    : resolveStartingAttributes(level, firstFoe);
  const initialLocks = dimension?.profile.locks;
  const baseSize = level.rules.boardSize ?? getBoardSizeForAttributes(attributes.length);
  const crampedChallenge = chMod?.boardSizeDelta !== undefined && chMod.boardSizeDelta < 0;
  const desiredBoardSize = crampedChallenge
    ? baseSize
    : Math.max(baseSize, gear ? baseSize + (stats.fieldSize - DEFAULT_PLAYER_STATS.fieldSize) : baseSize);
  const boardSize = Math.min(MAX_BOARD, desiredBoardSize);
  const boardOverflow = Math.max(0, desiredBoardSize - MAX_BOARD);
  const first = createFoe(level.foes[0], foeRng.next);
  const baseMoves = level.rules.moves !== undefined ? level.rules.moves : null;
  const scaledMoves =
    baseMoves !== null && rawTimer === null && relief?.timerScale && relief.timerScale !== 1
      ? Math.max(3, Math.round(baseMoves * relief.timerScale))
      : baseMoves;
  const startingMoves =
    scaledMoves !== null && chMod?.movesPenalty && chMod.movesPenalty > 0
      ? Math.max(3, scaledMoves - chMod.movesPenalty)
      : scaledMoves;
  const reliefHpScale = relief?.foeHpScale ?? 1;
  const firstFoeHp = scaledFoeHp(level.foes[0].hp, reliefHpScale);
  const totalFoeHp = level.foes.reduce((sum, f) => sum + scaledFoeHp(f.hp, reliefHpScale), 0);
  const initialSynergy = createInitialSynergyCounters(boardSize);
  initialSynergy.hints = features.has('hints') ? stats.hints : 0;
  const startingExtraHearts = features.has('hearts') && maxHearts !== null ? Math.max(0, maxHearts - 3) : 0;
  initialSynergy.vitality = startingExtraHearts;
  initialSynergy.max_hearts = startingExtraHearts;
  const startingShields =
    gear && !chMod?.noHealing
      ? Math.min(MAX_SHIELDS, (loadout.modifiers.startingShields ?? 0) + (loadout.modifiers.freeMistakes ?? 0))
      : 0;
  initialSynergy.shields = startingShields;
  const initialMetrics = createInitialFightMetrics(boardSize);
  initialMetrics.synergy = { ...initialSynergy };
  initialMetrics.synergyPeak = { ...initialSynergy };

  const openingSlotPower = Math.max(0, ov?.summitScaling?.startingSlotPower ?? 0);
  const initialSlotBonus = Array(boardSize).fill(openingSlotPower);
  const initialSlotBonusBySource: Record<string, number>[] = Array.from(
    { length: boardSize },
    (): Record<string, number> => (openingSlotPower > 0 ? { 'summit:slot_mastery': openingSlotPower } : {})
  );

  const state: RunState = {
    level,
    fighter,
    features,
    rng: rng.state,
    foeRng: foeRng.state,
    weaponRng: (opts.seed ^ 0x5bd1e995) >>> 0,
    attributes,
    deck: rng.shuffle(buildDeck(level, attributes, initialLocks)).map(toDeckCard),
    ...(openingTutorial ? { openingTutorial } : {}),
    board: [],
    connections: [],
    slotBonus: initialSlotBonus,
    slotBonusBySource: initialSlotBonusBySource,
    burnIgnitedBy: {},
    growthStatDeltas: {},
    ...(ov?.summitScaling ? { summitScaling: ov.summitScaling } : {}),
    refillBias: null,
    fightScaling: {},
    bankedEchoes: 0,
    suppressedEchoIgnitionsLeft: 0,
    bankedSouls: 0,
    nextParryWindowBonusPct: 0,
    tightropeStreak: 0,
    evoCounters: {},
    destroyedLinksHistory: [],
    coinsEarnedThisFight: 0,
    stats,
    baseChances: chanceStatsOf(stats),
    weapons: gear ? weapons : [],
    hearts: resolvedHearts,
    maxHearts: features.has('hearts') ? maxHearts : null,
    wave: 0,
    foe: first.foe,
    foeName: first.name,
    foeIcon: first.icon,
    foeHp: firstFoeHp,
    foeMaxHp: firstFoeHp,
    totalDamage: 0,
    biggestHit: 0,
    matches: 0,
    manualMatches: 0,
    mistakes: 0,
    cleanStreak: 0,
    maxCleanStreak: 0,
    movesLeft: startingMoves,
    timeLeft: timer,
    timeCap: timer === null ? null : timer + TIME_HEADROOM,
    timeBank: timer === null ? null : Math.round(timer * BASE_RULES.maxTimeGainShare),
    gear: initGear(),
    growth: {},
    synergy: initialSynergy,
    synergyPeak: { ...initialSynergy },
    fightBaseDamageBonus: 0,
    nextSetBonusDamage: 0,
    ...(ov?.blankEvolutionRules ? { blankEvolutionRules: true } : {}),
    ...(ov?.isCoop ? { isCoop: true, caged: false } : {}),
    ...(opts.trackRuleFirings ? { ruleFirings: {}, ruleZeroOps: {} } : {}),
    sacrificeCooldownMs: 0,
    sacrificeUsedThisWave: false,
    mistakeRewardUsedThisSet: false,
    ...(relief ? { relief } : {}),
    ...(relief?.tailwindActive ? { tailwindActive: true } : {}),
    ...(activeChallengeIds ? { activeChallengeIds } : {}),
    ...(chMod && Object.keys(chMod).length > 0 ? { activeChallengeModifier: chMod } : {}),
    growthMemo: { lastSetColor: null, lastHintAtMs: null },
    elapsedMs: 0,
    lastMatchAtMs: 0,
    realElapsedMs: 0,
    lastMatchRealMs: 0,
    replacing: [],
    paidPinataIds: [],
    burnMults: {},
    hintUsedThisSet: false,
    hintCooldownMs: 0,
    manualHintCardIds: [],
    bonusCombo: 0,
    coins: 0,
    status: 'playing',
    endReason: null,
    challengeMet: false,
    roundStats: createInitialRoundStats(totalFoeHp, stats.hints),
    events: [],
    eventSeq: 0,
    log: [],
    bonusDamagePerMatch,
    coinBonusPercent,
    armory: save.armory,
    weaponBuilds: ov?.weaponBuilds ?? weaponBuilds(save),
    ...(loadout.weaponSwaps && loadout.weaponSwaps.length > 0 ? { weaponSwaps: loadout.weaponSwaps } : {}),
    passives: gear && !chMod?.noPassives ? loadout.passives : [],
    passive: restingPassiveState(),
    ruleState: {},
    doubleNext: 0,
    nextSetMultiplier: 1,
    frozenMs: 0,
    simplified: null,
    surge:
      dimension?.profile.surge || level.rules.shadingSurge
        ? initialSurge(dimension?.profile.surge)
        : null,
    ...(dimension ? { dimension } : {}),
    combo: 0,
    maxCombo: 0,
    setsThisWave: 0,
    shields: startingShields,
    waveShields: 0,
    overkillDamage: 0,
    procAccum: seedProcAccumulator(createRng((opts.seed ^ 0x6c8e9cf5) >>> 0).next),
    purityChain: 0,
    lastDiffCount: 0,
    maxPurityChain: 0,
    purityChainsTriggered: 0,
    threeStepPuritiesTriggered: 0,
    equippedEvolutions: { ...(save.equippedEvolutions ?? {}) },
    unlockedWeaponEvolutions: [...(save.unlockedWeaponEvolutions ?? [])],
    weaponEvolutions: [],
    evolutionsTriggered: 0,
    evoCounter: 0,
    evolutionLabTier: loadout.evolutionLabTier,
    forgedEvolutions: [],
    timeBombIds: [],
    hazardRefills: { timeBombs: 0, snares: 0 },
    colorSets: { red: 0, green: 0, purple: 0 },
    shapeSets: { diamond: 0, oval: 0, squiggle: 0 },
    shapeSetStreak: { diamond: 0, oval: 0, squiggle: 0 },
    maxShapeSetStreak: { diamond: 0, oval: 0, squiggle: 0 },
    trapsDefused: 0,
    explosionsTriggered: 0,
    bonusCardsMatched: 0,
    pinatasMatched: 0,
    fightMetrics: initialMetrics,
    parry: initParryState(level, level.foes[0], relief?.parryWindupScale ?? 1, chMod?.forcedCounterParry),
    parriesLanded: 0,
    perfectParriesLanded: 0,
    lastSetIgnition: null,
    _lastMatchedNumber: null,
  };

  const d = begin(state, HOOKS);
  refreshSources(d);
  initPassives(d);
  if (d.waveShields > 0) bumpSynergy(d, 'shields', d.waveShields);
  if (d.openingTutorial) {
    const dealt = dealOpeningTutorialPhaseBoard('color', d._rng, 0);
    d.board = dealt.board;
    d.deck = dealt.deck;
  } else {
    const varied = deckCopies(level, attributes) > 1;
    for (let attempt = 0; attempt < 30; attempt++) {
      const deck = ensureMutableDeck(d);
      for (let bi = 0; bi < d.board.length; bi++) deck.push(toDeckCard(d.board[bi]));
      d.deck = d._rng.shuffle(deck);
      d._deckCloned = true;
      const dealt: Card[] = [];
      for (let i = 0; i < boardSize; i++) dealt.push(drawCard(d));
      d.board = dealt;
      if (varied ? boardVariety(d.board, attributes).kinds >= kindsOfSet(attributes) : hasAnySet(d.board, attributes)) break;
    }
    if (!hasAnySet(d.board, attributes)) {
      const fixed = [...d.board];
      ensureBoardHasSet(d, fixed, fixed.map((_, i) => i));
      d.board = fixed;
    }
  }
  d.events = [];
  d._lines = [];
  syncLiveSynergy(d);
  if (boardOverflow > 0) empowerBoard(d, boardOverflow);
  startFoe(d);
  placeOpeningTraps(d);
  applyChallengeBoardTwist(d, 'start');
  // 1-4 ("Boom Practice") spotlights Gold Coin cards right after Coins & Workshop unlock:
  // guarantee at least one shimmering +15/+20/+25 Gold Coin card on the opening board.
  if (
    d.level.id === '1-4' &&
    d.features.has('coins') &&
    d.features.has('gear') &&
    !d.board.some(c => (c.bonusMoney ?? 0) > 0)
  ) {
    const candidates = d.board
      .map((c, i) => (isSelectable(c) && !c.snare && !c.hasBomb && !c.hasCountdown ? i : -1))
      .filter(i => i >= 0);
    if (candidates.length > 0) {
      const slot = d._rng.pick(candidates);
      const coinValue = rollCoinCardValue(d._rng.next);
      d.board = d.board.map((c, i) => (i === slot ? { ...c, bonusMoney: coinValue } : c));
    }
  }
  onBoardReadyPassives(d);
  placeStartingLinks(d);
  seedGrowth(d);
  enqueue(d, 'fightStart');
  enqueue(d, 'waveStart');
  drain(d);
  // Sync opening gear & live synergy BEFORE initializing per-weapon evolution trackers
  // so Turn-0 starting links (e.g. Chain Gang shackle) or board growth never auto-progress
  // evolutions and `synergy_delta` baselines reflect the settled Turn-0 board.
  syncGear(d);
  syncLiveSynergy(d);
  d.weaponEvolutions = initWeaponEvolutions(
    d.weapons,
    d.equippedEvolutions,
    d.unlockedWeaponEvolutions,
    d.synergy,
    d.features.has('evolutions') && !chMod?.noEvolutions,
    d.weaponSwaps
  );
  syncStats(d);
  syncBiggestHit(d, d.totalDamage);
  recordFightStart(d);
  return finish(d);
};

const startFoe = (d: Draft) => {
  const start = d.foe.onRoundStart(d.board, d._foeRng.next);
  for (const mod of start.cardModifications) {
    d.board = d.board.map(c => (c.id === mod.cardId ? { ...c, ...mod.changes } : c));
  }
  emitEnemyEvents(d, start.events);
  if (d.board.some(c => (c.health ?? 1) > 1)) emit(d, 'triple');
  if (d.board.some(c => c.hasCountdown)) emit(d, 'countdown');
  if (d.board.some(c => c.hasBomb)) emit(d, 'bomb');
  if (d.board.some(c => c.isFaceDown)) emit(d, 'face_down');
};

/** Shuffle live non-replacing board cards cleanly while keeping Giant Card footprints & slot arrays intact. */
const shuffleLiveBoardPositions = (d: Draft): boolean => {
  const replacingSet = new Set(d.replacing);
  const liveIndices = d.board
    .map((c, i) => (!replacingSet.has(c.id) && !c.isGiant && !c.giantHostId ? i : -1))
    .filter(i => i >= 0);
  if (liveIndices.length < 3) return false;
  const shuffled = d._foeRng.shuffle(liveIndices.map(i => d.board[i]));
  const nextBoard = [...d.board];
  liveIndices.forEach((slotIdx, k) => {
    nextBoard[slotIdx] = shuffled[k];
  });
  d.board = nextBoard;
  syncTraps(d);
  emit(d, 'shuffle');
  reflashVeiledShells(d, 1500);
  return true;
};

/**
 * Deterministic board-level Challenge Modifier twists (`fogOfWar`, `dudsEvery`, `armorEvery`)
 * that always preserve at least one legal face-up Set on the board.
 */
const applyChallengeBoardTwist = (d: Draft, phase: 'start' | 'match') => {
  const chMod = d.activeChallengeModifier;
  if (!chMod || d.status !== 'playing') return;
  const replacingSet = new Set(d.replacing);
  const allowLocked = canMatchLockedCurse(d);

  // Fog of War: starts with N cards face-down; each match reveals 1 face-down card, and every K matches flips 1 card face-down
  if (chMod.fogOfWar) {
    if (phase === 'match') {
      const hiddenIdx = d.board.findIndex(c => c.isFaceDown && c.fogFlipAt === undefined && !replacingSet.has(c.id));
      if (hiddenIdx >= 0) {
        const revealedId = d.board[hiddenIdx].id;
        d._revealedCardIds.add(revealedId);
        d.board = d.board.map((c, i) =>
          i === hiddenIdx ? { ...c, isFaceDown: false, wasOriginallyFaceDown: true } : c
        );
      }
    }
    const wantFlip =
      phase === 'start'
        ? Math.max(1, chMod.fogOfWar.start)
        : d.manualMatches > 0 && d.manualMatches % Math.max(1, chMod.fogOfWar.every) === 0
          ? 1
          : 0;
    let flipped = 0;
    const flippedSlots: number[] = [];
    for (let k = 0; k < wantFlip; k++) {
      const candidates = d.board
        .map((c, i) =>
          !replacingSet.has(c.id) && !c.isFaceDown && !c.isDud && !c.hasBomb && !c.hasCountdown && !c.snare ? i : -1
        )
        .filter(i => i >= 0);
      if (candidates.length <= 3) break;
      const order = d._foeRng.shuffle(candidates);
      for (const idx of order) {
        const trial = d.board.map((c, i) => (i === idx ? { ...c, isFaceDown: true } : c));
        const live = trial.filter(c => !replacingSet.has(c.id));
        if (hasAnySet(live, d.attributes, allowLocked)) {
          d.board = trial;
          flipped += 1;
          flippedSlots.push(idx);
          break;
        }
      }
    }
    if (flipped > 0) emit(d, 'face_down', flipped, undefined, { slots: flippedSlots });
  }

  // Space Debris (`dudsEvery`): drops a Junk card on Turn 1 and every N matches (capped so Sets stay plentiful)
  if (chMod.dudsEvery && chMod.dudsEvery > 0) {
    const shouldDrop = phase === 'start' || (d.manualMatches > 0 && d.manualMatches % chMod.dudsEvery === 0);
    const maxDuds = d.board.length >= 15 ? 3 : 2;
    const curDuds = d.board.filter(c => c.isDud && !replacingSet.has(c.id)).length;
    if (shouldDrop && curDuds < maxDuds) {
      const candidates = d.board
        .map((c, i) =>
          !replacingSet.has(c.id) && !c.isDud && !c.isFaceDown && !c.hasBomb && !c.hasCountdown && !c.snare && (c.health ?? 1) <= 1
            ? i
            : -1
        )
        .filter(i => i >= 0);
      const order = d._foeRng.shuffle(candidates);
      for (const idx of order) {
        const trial = d.board.map((c, i) => (i === idx ? { ...c, isDud: true } : c));
        const live = trial.filter(c => !replacingSet.has(c.id));
        if (hasAnySet(live, d.attributes, allowLocked)) {
          d.board = trial;
          emit(d, 'dud', undefined, undefined, { slots: [idx] });
          break;
        }
      }
    }
  }

  // Armored Deck (`armorEvery`): plates a clean board card with 2-hit armor on Turn 1 and every N matches
  if (chMod.armorEvery && chMod.armorEvery > 0) {
    const shouldPlate = phase === 'start' || (d.manualMatches > 0 && d.manualMatches % chMod.armorEvery === 0);
    const curArmored = d.board.filter(c => (c.health ?? 1) > 1 && !replacingSet.has(c.id)).length;
    if (shouldPlate && curArmored < 3) {
      const candidates = d.board
        .map((c, i) =>
          !replacingSet.has(c.id) && !c.isDud && !c.isFaceDown && !c.hasBomb && !c.hasCountdown && (c.health ?? 1) <= 1
            ? i
            : -1
        )
        .filter(i => i >= 0);
      if (candidates.length > 0) {
        const idx = d._foeRng.pick(candidates);
        d.board = d.board.map((c, i) => (i === idx ? { ...c, health: 2 } : c));
        emit(d, 'triple', undefined, undefined, { slots: [idx] });
      }
    }
  }
};

const fmtBadgeNum = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

const resolveLineSource = (d: Draft, key?: string): { label?: string; sourceRef?: string; weaponId?: string } => {
  if (!key) return {};
  const base = key.split('#')[0];
  if (base.startsWith('evo:')) {
    const evo = getWeaponEvolution(base.slice(4));
    return { label: evo?.name ?? base, sourceRef: base, ...(evo?.weaponId ? { weaponId: evo.weaponId } : {}) };
  }
  if (base.startsWith('passive:')) {
    const pid = base.slice(8) as PassiveId;
    return { label: PASSIVES[pid]?.name ?? base, sourceRef: base };
  }
  if (base.startsWith('summit:')) {
    const id = base.slice(7);
    return {
      label: id === 'slot_mastery' ? 'Summit Slot Mastery' : id === 'resonance' ? 'Summit Resonance' : 'Starfall Summit',
      sourceRef: base,
    };
  }
  if (base.startsWith('weapon:')) {
    const wid = base.slice(7);
    const w = d.weapons.find(x => x.id === wid);
    return { label: w?.name ?? wid, sourceRef: base, weaponId: wid };
  }
  const slot = /^w(\d+):(.*)$/.exec(base);
  if (slot) {
    const w = d.weapons[Number(slot[1])];
    const id = w?.id ?? slot[2];
    return { label: w?.name ?? id, sourceRef: `weapon:${id}`, weaponId: id };
  }
  return {};
};

const finalizeTurnIgnition = (d: Draft, beforeDamage: number) => {
  if (!d.lastSetIgnition) return;
  const turnDamage = Math.max(0, Math.round(d.totalDamage - beforeDamage));
  const held = d.weapons.map(w => w.id);
  const math = d.lastSetIgnition.math;

  const followUps: SetFollowUpItem[] = [];
  const dmgByWeapon = new Map<string, number>();
  const multByWeapon = new Map<string, number>();
  const fxByWeapon = new Map<string, string>();

  for (const item of math.flatItems ?? []) {
    if (item.amount !== 0 && item.sourceRef?.startsWith('weapon:')) {
      const id = item.sourceRef.slice(7);
      dmgByWeapon.set(id, (dmgByWeapon.get(id) ?? 0) + item.amount);
    }
  }
  for (const item of math.multItems ?? []) {
    if (Math.abs(item.amount - 1) >= 0.01 && item.sourceRef?.startsWith('weapon:')) {
      const id = item.sourceRef.slice(7);
      multByWeapon.set(id, (multByWeapon.get(id) ?? 1) * item.amount);
    }
  }
  for (let ci = 0; ci < COLL_ATTRIBUTION_TYPES.length; ci++) {
    const [k, evType] = COLL_ATTRIBUTION_TYPES[ci];
    const amt = math.collateral[k] ?? 0;
    if (amt <= 0) continue;
    const owner = ownerOfEvent(evType, undefined, held);
    if (owner) dmgByWeapon.set(owner, (dmgByWeapon.get(owner) ?? 0) + amt);
  }

  let skippedPrimarySetHit = false;
  for (const line of d._lines) {
    const isPrimary =
      !skippedPrimarySetHit &&
      !line.text &&
      (line.type === 'hit' || line.type === 'rainbow' || line.type === 'surge_hit');
    if (isPrimary) {
      skippedPrimarySetHit = true;
      continue;
    }
    const src = resolveLineSource(d, line.source);
    const owner = src.weaponId ?? ownerOfEvent(line.type, line.text, held) ?? undefined;
    const amt = line.amount ?? 0;

    const isFollowUpDmg =
      FOLLOW_UP_DMG_EVENTS.has(line.type) ||
      ((line.type === 'rainbow' || line.type === 'surge_hit') && line.text === 'Echo Match');
    if (isFollowUpDmg && amt > 0) {
      const isDestroyCountLine = line.type === 'blast' || line.type === 'laser' || line.type === 'ricochet';
      const ownerName = isDestroyCountLine && owner ? d.weapons.find(w => w.id === owner)?.name : undefined;
      const safeText = isDestroyCountLine && /^\d+$/.test(line.text ?? '') ? undefined : line.text;
      const fallbackLabel =
        line.type === 'pinata_break'
          ? 'Piñata'
          : line.type === 'blast'
            ? 'Explosion'
            : line.type === 'laser'
              ? 'Laser'
              : line.type === 'ricochet'
                ? 'Ricochet'
                : line.type === 'board_wipe'
                  ? 'Board Wipe'
                  : line.type === 'links_snapped'
                    ? 'Linked Cards'
                    : line.type === 'cairn_shatter'
                      ? 'Turtle Spot'
                      : 'Bonus hit';
      const label = src.label ?? ownerName ?? safeText ?? fallbackLabel;
      const ref = src.sourceRef ?? (owner ? `weapon:${owner}` : undefined);
      const causedByEvoId = line.causedByEvoId ?? (ref?.startsWith('evo:') ? ref.slice(4) : undefined);
      followUps.push({
        label,
        amount: Math.round(amt * 10) / 10,
        ...(ref ? { sourceRef: ref } : {}),
        ...(line.scalingTier ? { scalingTier: line.scalingTier } : {}),
        ...(causedByEvoId ? { causedByEvoId } : {}),
      });
      if (owner) dmgByWeapon.set(owner, (dmgByWeapon.get(owner) ?? 0) + amt);
      continue;
    }

    if (!owner || fxByWeapon.has(owner)) continue;
    if (line.type === 'fire' && amt > 0) fxByWeapon.set(owner, `🔥${Math.round(amt)}`);
    else if (line.type === 'heal' && amt > 0) fxByWeapon.set(owner, `+${Math.round(amt)}♥`);
    else if (line.type === 'coins' && amt > 0) fxByWeapon.set(owner, `+${Math.round(amt)} ${Math.round(amt) === 1 ? 'COIN' : 'COINS'}`);
    else if (line.type === 'time_gain' && amt > 0) fxByWeapon.set(owner, `+${fmtBadgeNum(amt)}s`);
    else if (line.type === 'power_up' && amt > 0) fxByWeapon.set(owner, `⚡+${Math.round(amt)}`);
    else if (line.type === 'slot_empower' && amt > 0) fxByWeapon.set(owner, `⚡SLOT+${Math.round(amt)}`);
    else if (line.type === 'pinata') fxByWeapon.set(owner, 'ARMOR');
    else if (line.type === 'sticky_applied') fxByWeapon.set(owner, 'STICKY');
    else if (line.type === 'link') fxByWeapon.set(owner, 'LINK');
    else if (line.type === 'echo') fxByWeapon.set(owner, 'ECHO');
    else if (line.type === 'grow') fxByWeapon.set(owner, '+1 CARD');
    else if (line.type === 'shrink') fxByWeapon.set(owner, 'SHRINK');
    else if (line.type === 'shading_on') fxByWeapon.set(owner, 'SHADING');
    else if (line.type === 'holo_spawn') fxByWeapon.set(owner, 'HOLO');
    else if (line.type === 'marked') fxByWeapon.set(owner, 'MARK');
  }

  const beltBadges: Record<string, BeltBadge> = {};
  for (const id of held) {
    const mult = multByWeapon.get(id);
    const dmg = dmgByWeapon.get(id);
    const fx = fxByWeapon.get(id);
    if (mult && Math.abs(mult - 1) >= 0.01) {
      beltBadges[id] = { text: `×${fmtBadgeNum(mult)}`, kind: 'mult' };
    } else if (dmg && dmg !== 0) {
      beltBadges[id] = { text: `${dmg > 0 ? '+' : ''}${fmtBadgeNum(dmg)}`, kind: followUps.some(f => f.sourceRef === `weapon:${id}`) ? 'fx' : 'flat' };
    } else if (fx) {
      beltBadges[id] = { text: fx, kind: 'fx' };
    }
  }

  d.lastSetIgnition = {
    ...d.lastSetIgnition,
    turnDamage,
    ...(followUps.length > 0 ? { followUps } : {}),
    ...(Object.keys(beltBadges).length > 0 ? { beltBadges } : {}),
    lethal: d.lastSetIgnition.lethal || d.foeHp <= 0,
  };
};

const pinataGoalTarget = (d: Draft): number => {
  const rule = d.level.starRule;
  if (rule?.kind !== 'goals') return 0;
  if (rule.star3.kind === 'pinatas') return rule.star3.n;
  if (rule.star2.kind === 'pinatas') return rule.star2.n;
  return 0;
};

const pinataBountyOf = (d: Draft): number => {
  const w = d.weapons.find(x => x.id === 'pinata') as AdventureWeapon | undefined;
  for (const r of w?.rules ?? []) {
    for (const e of r.effects) {
      if (e.do === 'makeSticky' && e.asPinata && typeof e.bounty === 'number' && e.bounty > 0) {
        return e.bounty;
      }
    }
  }
  return 14;
};

/**
 * On `goals` levels with a `pinatas` target (e.g. 1-2 `Match 2 Piñatas`), guarantee a fresh
 * Sticky Piñata spawns whenever none remains live on the board while progress is still below goal
 * and the player has Piñata equipped, so 95-HP foes can't die before a 2nd Piñata appears.
 */
const ensureGoalPinataOnBoard = (d: Draft) => {
  if (d.status !== 'playing') return;
  const target = pinataGoalTarget(d);
  if (target <= 0) return;
  const progress = Math.max(d.pinatasMatched ?? 0, d.fightMetrics.pinatasBroken);
  if (progress >= target) return;
  const weaponIdx = d.weapons.findIndex(w => w.id === 'pinata');
  if (weaponIdx < 0) return;

  const replacingSet = new Set(d.replacing);
  const hasLivePinata = d.board.some(
    c => (c.bounty ?? 0) > 0 && !(c.cairnTier && c.cairnTier > 0) && (!replacingSet.has(c.id) || isCardSticky(c))
  );
  if (hasLivePinata) return;

  const clean = d.board
    .map((c, i) => (touchable(d, i) && isSelectable(c) && !(c.bounty ?? 0) && !isCardHazard(c) ? i : -1))
    .filter(i => i >= 0);
  const fallback =
    clean.length > 0
      ? clean
      : d.board.map((c, i) => (touchable(d, i) && isSelectable(c) ? i : -1)).filter(i => i >= 0);
  if (fallback.length === 0) return;

  const slot = d._rng.pick(fallback);
  const bounty = pinataBountyOf(d);
  const prevChain = d._chain;
  d._chain = [...prevChain, `w${weaponIdx}:pinata#goal`];
  updateCards(d, [slot], c => ({
    ...c,
    health: (c.health ?? 1) + 1,
    wasSticky: undefined,
    bounty: (c.bounty ?? 0) + bounty,
  }));
  bumpSynergy(d, 'sticky', 1);
  bumpSynergy(d, 'marks', 1);
  emit(d, 'pinata', 1, undefined, { slots: [slot] });
  d._chain = prevChain;
  syncLiveSynergy(d);
};

/** Shared post-resolution pipeline for manual Sets and Bandit Raccoon Contraband Sets. */
const runManualMatchPipeline = (
  d: Draft,
  matchCards: Card[],
  matchRewards: CardReward[] | undefined,
  matchEffects: WeaponEffectResult | undefined,
  before: number,
  opts: { hinted?: boolean; contraband?: boolean } = {}
) => {
  if (matchEffects?.nextProcAccum) {
    d.procAccum = matchEffects.nextProcAccum;
  }
  for (const key of Object.keys(d.ruleState)) {
    if (key.startsWith('__turnAscended:')) delete d.ruleState[key];
  }
  d._turnCardsDestroyed = 0;
  d._turnCardsBurned = 0;
  d._turnTricksPaid.clear();
  const beforeCardsBurned = d.fightMetrics.cardsBurned;
  const beforeTrapsDefused = d.trapsDefused;
  const beforeLinksDestroyed = d.fightMetrics.linksDestroyed;
  const beforeBonusCards = d.bonusCardsMatched;
  const beforeParries = d.parriesLanded;
  const beforeLinesLen = d._lines.length;
  const attrsBeforeMatch = [...d.attributes];
  const simpBeforeMatch = activeSimplifiedTraits(d);

  const setTel = applyMatch(d, matchCards, matchRewards ?? [], matchEffects, opts);
  drain(d);

  // Adventure full-trigger-parity Echo roll (ALWAYS runs in both live UI and headless whenever no legacy autoMatchedSets were provided)
  if (d.status === 'playing' && !(matchEffects?.autoMatchedSets?.length)) {
    const echoMods = mods(d);
    const postLoadout = effectiveCombatLoadout(d);
    let anyEchoFired = false;
    let effEchoChance = (postLoadout.stats.echoChance ?? 0) + (d.fightScaling?.echoChanceBonus ?? 0);
    if (echoMods.evoLocalEchoChancePerStack) {
      const stacks = d.evoCounters?.feedbackEchoes ?? 0;
      effEchoChance += Math.min(
        echoMods.evoLocalEchoChancePerStack.maxPct,
        stacks * echoMods.evoLocalEchoChancePerStack.pctPerEcho
      );
    }
    effEchoChance = Math.min(100, Math.max(0, effEchoChance));
    let echoTriggered = false;
    if (effEchoChance > 0) {
      if (d.procAccum && shouldUseEntropy(effEchoChance)) {
        const rolled = rollEntropyProc(d.procAccum, 'echo', effEchoChance, d._weaponRng.next);
        d.procAccum = rolled.nextState;
        echoTriggered = rolled.triggered;
      } else {
        echoTriggered = d._weaponRng.next() * 100 < effEchoChance;
      }
    }
    if (echoTriggered) {
      const fired = autoSet(d, { source: 'weapon:echo-stone', priority: echoMods.echoPriority });
      if (fired) {
        anyEchoFired = true;
        // Chain Reaction follow-up Echo (works identically in live UI and headless!)
        if ((postLoadout.stats.chainReactionChance ?? 0) > 0 && d._weaponRng.next() * 100 < postLoadout.stats.chainReactionChance) {
          if (autoSet(d, { source: 'weapon:chain-reaction', priority: echoMods.echoPriority })) {
            anyEchoFired = true;
          }
        }
      }
    }
    if (anyEchoFired) drain(d);
  }

  // Finalize exact Set-turn metrics AFTER synchronous folds, weapon procs, Echoes & burn waves, then evaluate per-weapon evolutions!
  const turnBaseDamage = d._setFold?.baseFlat ?? 0;
  const turnTotalDamage = Math.max(0, Math.round(d.totalDamage - before));
  setTel.tricksPaid = d._turnTricksPaid;
  d.fightMetrics.maxBaseDamage = Math.max(d.fightMetrics.maxBaseDamage, Math.round(turnBaseDamage));
  syncBiggestHit(d, turnTotalDamage);
  d.fightMetrics.maxCardsDestroyedInSet = Math.max(d.fightMetrics.maxCardsDestroyedInSet, d._turnCardsDestroyed);

  evaluateWeaponEvolutionsOnSet(d, setTel);
  if (d._queue.length > 0 || d.board.some(c => c.onFire)) drain(d);
  applyChallengeBoardTwist(d, 'match');
  ensureGoalPinataOnBoard(d);

  // Dynamic Enemy Dimensions: evaluate fast-track gates and move-based escalations after match resolves
  if (d.dimension && d.status === 'playing' && d.foeHp > 0) {
    const ignitedFromEvents = d._lines
      .slice(beforeLinesLen)
      .reduce((sum, l) => sum + (l.type === 'fire' || l.type === 'ember_kindle' ? (l.amount ?? 1) : 0), 0);
    const ignitedDelta = Math.max(d.fightMetrics.cardsBurned - beforeCardsBurned, ignitedFromEvents);
    const allUniqueThisSet = isAllUniqueMatch(
      [...setTel.matched],
      attrsBeforeMatch,
      simpBeforeMatch.length > 0 ? simpBeforeMatch : undefined
    );
    advanceDimensionOnMatch(d, {
      matched: setTel.matched,
      auto: false,
      allUnique: allUniqueThisSet,
      rainbow: setTel.rainbow,
      sameColor: setTel.sameColor,
      sameShape: setTel.sameShape,
      numberMode: setTel.numberMode,
      combo: setTel.combo,
      parryLanded: d.parriesLanded > beforeParries,
      trapsDefusedDelta: d.trapsDefused - beforeTrapsDefused,
      linksDestroyedDelta: d.fightMetrics.linksDestroyed - beforeLinksDestroyed,
      ignitedDelta,
      bonusCardsMatchedDelta: d.bonusCardsMatched - beforeBonusCards,
    });
  }

  if (d.ruleState.__resetTightrope?.fired) {
    const nextRuleState = { ...d.ruleState };
    delete nextRuleState.__resetTightrope;
    d.ruleState = nextRuleState;
    d.tightropeStreak = 0;
    d.evoCounters = { ...(d.evoCounters ?? {}), tightropeStreak: 0 };
  }

  d._setMultiplier = 1;
  d._setFold = null;
  finalizeTurnIgnition(d, before);
  if (d.replacing.length > 0 && d._ascendedThisAction.size > 0) {
    for (const evoId of d._ascendedThisAction) {
      d.ruleState[`__turnAscended:${evoId}`] = { matchCount: d.manualMatches };
    }
  }
  if (d.replacing.length === 0) {
    kindlePendingEmber(d);
  }
  syncBiggestHit(d, d.totalDamage - before);
};

/** Bandit Raccoon: execute a 1-trait near-miss as a full Contraband Set (consumes Forgery Stamp). */
const executeContrabandMatch = (d: Draft, cards: Card[], before: number) => {
  d.passive.stampReady = false;
  d.passive.stampProgress = 0;
  const combatLoadout = effectiveCombatLoadout(d);
  const resolved = resolveMatch({
    board: d.board,
    selected: cards.slice(0, 3),
    playerStats: { ...combatLoadout.stats, echoChance: 0 },
    weapons: combatLoadout.weapons,
    activeAttributes: d.attributes,
    connections: d.connections,
    rng: d._weaponRng.next,
    procAccum: d.procAccum ?? {},
    skipEchoRoll: true,
  });
  runManualMatchPipeline(d, resolved.cards, resolved.rewards, resolved.weaponEffects, before, { contraband: true });
};

/** Advance a multi-wave fight cleanly to `targetWave` (shared by `NEXT_WAVE` and `COOP_SYNC_BOSS`). */
const advanceToWave = (d: Draft, targetWave: number): boolean => {
  if (targetWave <= d.wave || targetWave >= d.level.foes.length) return false;
  // Flush any pending matched/replacing slots from the prior wave so no ghost cards linger into the next wave
  if (d.replacing.length > 0) {
    const pendingIds = new Set(d.replacing);
    d.replacing = [];
    const pendingSlots = replaceCards(d, pendingIds, false);
    if (pendingSlots.length > 0) {
      refill(d, pendingSlots, { skipFoeDrawEffects: true, quiet: true });
    }
  }
  d.foe.onRoundEnd();
  d.wave = targetWave;
  const def = d.level.foes[d.wave];
  const next = createFoe(def, d._foeRng.next);
  const hp = scaledFoeHp(def.hp, d.relief?.foeHpScale ?? 1);
  d.foe = next.foe;
  d.foeName = next.name;
  d.foeIcon = next.icon;
  d.foeHp = hp;
  d.foeMaxHp = hp;
  d.hintUsedThisSet = false;
  d.manualHintCardIds = [];
  d.mistakeRewardUsedThisSet = false;
  d.sacrificeUsedThisWave = false;
  d.paidPinataIds = [];
  d.burnMults = {};
  d.burnIgnitedBy = {};
  d.pendingQuenchEffects = undefined;
  d.nextSetBonusDamage = 0;
  d._lastMatchedNumber = null;
  d._lastReusedSlots = undefined;
  // Clear stale hint flags, orphaned previous-wave enemy bombs (`hasBomb`/`bombTimer`),
  // and orphaned enemy countdowns (`hasCountdown`/`countdownTimer` not belonging to stage `timeBombIds`)
  const timeBombSet = new Set(d.timeBombIds);
  if (
    d.board.some(
      c =>
        c.isHint ||
        c.hasBomb ||
        c.bombTimer !== undefined ||
        ((c.hasCountdown || c.countdownTimer !== undefined) && !timeBombSet.has(c.id))
    )
  ) {
    d.board = d.board.map(c => {
      const isOrphanCountdown = (c.hasCountdown || c.countdownTimer !== undefined) && !timeBombSet.has(c.id);
      if (!c.isHint && !c.hasBomb && c.bombTimer === undefined && !isOrphanCountdown) return c;
      const nextCard: Card = { ...c, isHint: false };
      delete nextCard.hasBomb;
      delete nextCard.bombTimer;
      if (isOrphanCountdown) {
        delete nextCard.hasCountdown;
        delete nextCard.countdownTimer;
      }
      return nextCard;
    });
  }
  if (!(mods(d).keepLinks ?? 0)) d.connections = [];
  d.pendingBrokenLinkSlots = undefined;
  d.setsThisWave = 0;
  d.tightropeStreak = 0;
  d.evoCounters = { ...(d.evoCounters ?? {}), tightropeStreak: 0 };
  if (d.shadingOverrideUntilMs !== undefined) {
    d.shadingOverrideUntilMs = undefined;
    const keepShading =
      Boolean(d.surge?.active && (d.surge.surgeTrait ?? 'shading') === 'shading') ||
      isPermanentlyUnlockedTrait(d, 'shading') ||
      (d.passive.stormAddedAttrs ?? []).includes('shading');
    if (!keepShading) {
      d.attributes = d.attributes.filter(a => a !== 'shading');
      const lockedShading = defaultLockedValue('shading', activeLocksOf(d)) as Card['shading'];
      d.board = d.board.map(c => (c.shading === lockedShading ? c : { ...c, shading: lockedShading }));
      pruneSimplifiedAttributes(d, ['shading']);
    }
  }
  resetDimensionForWave(d, def);
  ensureSlotBonus(d);
  ensureSlotBonusBySource(d);
  d.parry = initParryState(d.level, def, d.relief?.parryWindupScale ?? 1, d.activeChallengeModifier?.forcedCounterParry);
  d.status = 'playing';
  refreshSources(d);
  onWaveStartPassives(d);
  onWaveStartGear(d);
  resetWaveRuleCaps(d);
  emit(d, 'wave', d.wave + 1);
  startFoe(d);
  onBoardReadyPassives(d);
  placeStartingLinks(d);
  enqueue(d, 'waveStart');
  drain(d);
  return true;
};

// ─── Reducer ────────────────────────────────────────────────────────────────

export const runReducer = (state: RunState, action: RunAction): RunState => {
  if (action.type === 'CLEAR_EVENTS') {
    return { ...state, events: state.events.filter(e => e.id > action.upTo) };
  }
  if (action.type === 'TUTORIAL_MARK_INSPECTED') {
    if (!state.openingTutorial || state.openingTutorial.breakdownInspected) return state;
    return {
      ...state,
      openingTutorial: { ...state.openingTutorial, breakdownInspected: true },
    };
  }
  const ended = state.status === 'won' || state.status === 'lost';
  if (ended && action.type !== 'REPLACE') return state;
  if (action.type === 'TICK') {
    if (state.status !== 'playing' || state.devClockFrozen) return state;
    if (!Number.isFinite(action.ms) || action.ms <= 0) return state;
  }

  const d = begin(state, HOOKS);
  const actionStartDamage = d.totalDamage;
  let loggedAction: RunAction = action;

  switch (action.type) {
    case 'MATCH': {
      if (d.status !== 'playing' || d.caged || (d.isCoop && d.movesLeft !== null && d.movesLeft <= 0)) return state;
      if (!Array.isArray(action.cards) || action.cards.length < 3) return state;
      const primaryThree = action.cards.slice(0, 3);
      if (
        primaryThree.some(
          c =>
            !c ||
            typeof c.id !== 'string' ||
            typeof c.shape !== 'string' ||
            typeof c.color !== 'string' ||
            typeof c.number !== 'number'
        )
      ) {
        return state;
      }
      const primaryIdSet = new Set(primaryThree.map(c => c.id));
      if (primaryIdSet.size !== 3) return state;
      const allowCurse = canMatchLockedCurse(d);
      const isReplayMatch = Boolean((action as unknown as Record<symbol, unknown>)[Symbol.for('trioevo.replayInflatedMatch')]);
      const boardById = new Map(d.board.map(c => [c.id, c]));
      if (!isReplayMatch) {
        for (const c of primaryThree) {
          const live = boardById.get(c.id);
          if (live && !isCardSelectable(live, allowCurse)) return state;
        }
      }
      const comboCheck = isValidCombination(primaryThree, d.attributes);
      const before = d.totalDamage;
      if (action.contraband) {
        if (!d.passives.includes('counterfeit_stamp') || !d.passive.stampReady) return state;
        if (!isReplayMatch && !comboCheck.isValid && comboCheck.invalidAttributes.length !== 1) return state;
        loggedAction = { type: 'MATCH', cards: action.cards, contraband: true };
        executeContrabandMatch(d, action.cards, before);
        break;
      }
      if (!isReplayMatch && !comboCheck.isValid) return state;
      let matchCards = action.cards;
      let matchRewards = action.rewards;
      let matchEffects = action.effects;
      const combatLoadout = effectiveCombatLoadout(d);
      const runEngineWeapons = Boolean(action.resolveWeapons || !matchRewards);
      if (runEngineWeapons) {
        const liveSelected = primaryThree.map(c => boardById.get(c.id) ?? c);
        const resolved = resolveMatch({
          board: d.board,
          selected: liveSelected,
          // Adventure runs full-trigger-parity Echoes directly via `autoSet` below
          playerStats: { ...combatLoadout.stats, echoChance: 0 },
          weapons: combatLoadout.weapons,
          activeAttributes: d.attributes,
          connections: d.connections,
          rng: d._weaponRng.next,
          procAccum: d.procAccum ?? {},
          skipEchoRoll: true,
        });
        matchCards = resolved.cards;
        matchRewards = resolved.rewards;
        matchEffects = resolved.weaponEffects;
      }
      runManualMatchPipeline(d, matchCards, matchRewards, matchEffects, before, { hinted: action.hinted });
      break;
    }

    case 'SACRIFICE': {
      if (d.status !== 'playing' || d.caged || (d.isCoop && d.movesLeft !== null && d.movesLeft <= 0)) return state;
      if (d.hearts === null || d.hearts <= 1) return state;
      const isTimed = d.timeLeft !== null;
      if (isTimed ? (d.sacrificeCooldownMs ?? 0) > 0 : Boolean(d.sacrificeUsedThisWave)) return state;

      const before = d.totalDamage;
      const eligible = (c: Card) => !d.replacing.includes(c.id) && !c.giantHostId;
      const clogPriority = (c: Card): number => {
        if (c.isDud) return 0;
        if (c.locked || c.cursedUntil !== undefined || (c.frozen ?? 0) > 0) return 1;
        if (c.isFaceDown) return 2;
        if (c.thornAt !== undefined || c.snare || c.hasBomb || c.hasCountdown || c.fuseAt !== undefined) return 3;
        return 4;
      };

      const chosenIndices: number[] = [];
      const chosenSet = new Set<number>();
      for (const id of action.cardIds) {
        if (chosenIndices.length >= 3) break;
        const idx = d.board.findIndex(c => c.id === id);
        if (idx >= 0 && !chosenSet.has(idx) && eligible(d.board[idx])) {
          chosenIndices.push(idx);
          chosenSet.add(idx);
        }
      }
      if (chosenIndices.length < 3) {
        const rest = d.board
          .map((c, i) => ({ c, i, prio: clogPriority(c) }))
          .filter(x => !chosenSet.has(x.i) && eligible(x.c))
          .sort((a, b) => a.prio - b.prio || a.i - b.i);
        for (const item of rest) {
          if (chosenIndices.length >= 3) break;
          chosenIndices.push(item.i);
          chosenSet.add(item.i);
        }
      }
      if (chosenIndices.length === 0) return state;

      hurt(d, 1, { bypassShield: true, source: 'passive' });

      const sweptCards = chosenIndices.map(i => d.board[i]);
      // Scale Sacrifice cleanly past World 1: world difficulty + Heavy Hitter + swept Card/Slot Power + live fightMult
      const difficultyScale = Math.max(1, Math.round(d.level.difficulty ?? 1));
      const sweptBonusPower = chosenIndices.reduce(
        (sum, idx) => sum + Math.max(0, d.board[idx]?.bonusPoints ?? 0) + Math.max(0, d.slotBonus?.[idx] ?? 0),
        0
      );
      let sacFightMult = 1;
      for (const b of Object.values(d.fightScaling?.fightMults ?? {})) {
        if (b && Number.isFinite(b.value) && b.value > 0) sacFightMult *= b.value;
      }
      const sacrificeRaw =
        (SACRIFICE_BASE_DAMAGE * difficultyScale + Math.max(0, d.bonusDamagePerMatch ?? 0) + sweptBonusPower) *
        Math.min(BASE_RULES.maxTotalMultiplier, Math.max(1, sacFightMult)) *
        lastStandMultiplier(d) *
        foeMultiplier(d);
      const shockDmg = dealDamage(d, sacrificeRaw);
      emit(d, 'hit', shockDmg, 'Sacrifice!', { slots: chosenIndices, cards: sweptCards });
      bumpSynergy(d, 'destruction', sweptCards.length);
      for (let k = 0; k < sweptCards.length; k++) {
        const c = sweptCards[k];
        const slot = chosenIndices[k];
        if (c.isDud) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'dud' }); }
        if (c.isFaceDown) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'face_down' }); }
        if (c.hasCountdown || c.hasBomb || d.timeBombIds.includes(c.id)) {
          d.trapsDefused += 1;
          d.fightMetrics.trapsDefused += 1;
          bumpSynergy(d, 'hazards', 1);
          notifyEvoEvent(d, { on: 'hazard', hazardKind: 'bomb' });
          emit(d, 'trap_defused', undefined, 'bomb', { slots: [slot] });
          enqueue(d, 'trapDefused');
        }
        if (c.snare) {
          d.trapsDefused += 1;
          d.fightMetrics.trapsDefused += 1;
          bumpSynergy(d, 'hazards', 1);
          notifyEvoEvent(d, { on: 'hazard', hazardKind: 'snare' });
          emit(d, 'trap_defused', undefined, 'snare', { slots: [slot] });
          enqueue(d, 'trapDefused');
        }
      }

      // If a Giant Card host was chosen for Sacrifice, dissolve its 3 shadow cards cleanly before refilling
      const sacrificedGiantHosts = new Set(sweptCards.filter(c => c.isGiant).map(c => c.id));
      if (sacrificedGiantHosts.size > 0) {
        d.board = d.board.map(c => {
          if (c.giantHostId && sacrificedGiantHosts.has(c.giantHostId)) {
            const { giantHostId: _gh, ...rest } = c;
            return rest;
          }
          return c;
        });
      }
      const sweptIds = new Set(sweptCards.map(c => c.id));
      if (d.timeBombIds.length) {
        d.timeBombIds = d.timeBombIds.filter(id => !sweptIds.has(id));
      }
      returnToDeck(d, sweptCards);
      const refilledSlots = refill(d, chosenIndices, { skipFoeDrawEffects: true, quiet: true });
      updateCards(d, refilledSlots, clearCardLocks);
      const allowCurse = canMatchLockedCurse(d);
      const liveAfterSacrifice = d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
      if (!hasAnySet(liveAfterSacrifice, d.attributes, allowCurse)) {
        const fixed = [...d.board];
        ensureBoardHasSet(d, fixed, refilledSlots, { skipFoeDrawEffects: true });
        d.board = fixed;
      }
      syncLiveSynergy(d);

      if (isTimed) d.sacrificeCooldownMs = SACRIFICE_COOLDOWN_MS;
      d.sacrificeUsedThisWave = true;
      drain(d);
      syncBiggestHit(d, d.totalDamage - before);
      break;
    }

    case 'INVALID': {
      if (d.status !== 'playing' || d.caged || isCoopMovesExhausted(d)) return state;
      // Bandit Raccoon: exact 1-trait near-miss with Forgery Stamp executes as a full Contraband Set!
      if (
        d.passives.includes('counterfeit_stamp') &&
        action.cards.length === 3 &&
        d.passive.stampReady
      ) {
        const liveCards = action.cards.map(c => d.board.find(b => b.id === c.id) ?? c);
        const check = isValidCombination(liveCards, d.attributes);
        if (!check.isValid && check.invalidAttributes.length === 1) {
          const before = d.totalDamage;
          loggedAction = { type: 'MATCH', cards: liveCards, contraband: true };
          executeContrabandMatch(d, liveCards, before);
          break;
        }
      }

      d.mistakes += 1;
      d.fightMetrics.mistakes += 1;
      d.purityChain = 0;
      d.lastDiffCount = 0;
      d.cleanStreak = 0;
      d.shapeSetStreak = { diamond: 0, oval: 0, squiggle: 0 };
      syncLiveSynergy(d);
      if (
        d.passives.includes('crucible_blaze') &&
        action.cards.some(c => isCardEmber(d.board.find(b => b.id === c.id) ?? c))
      ) {
        d.passive.emberStreak = 0;
      }
      d.replacing = [...new Set([...d.replacing, ...action.cards.map(c => c.id)])];
      const s = d.roundStats;
      s.invalidMatches += 1;
      s.currentStreak = 0;
      s.consecutiveInvalidMatches += 1;
      onMistakePassives(d);

      if (d.passives.includes('counterfeit_stamp')) {
        // Felony Bust (2+-trait miss or un-stamped 1-trait miss): honors `mistakePenalty: 'double_heart'`,
        // caps enemy damageMultiplier escalation, and emits actual heart loss (or SHIELDED when Overshields block 100%).
        const felonyHearts = Math.max(1, Math.round(passiveTuningOf(d, 'contraband.felonyHearts') || 2));
        const doubleHeartExtra = d.activeChallengeModifier?.mistakePenalty === 'double_heart' ? 1 : 0;
        const foeScaled = Math.min(3, Math.max(1, Math.floor(felonyHearts * (d.foe.getStatModifiers().damageMultiplier || 1))));
        const felonyDmg = foeScaled + doubleHeartExtra;
        const heartsBefore = d.hearts ?? 0;
        hurt(d, felonyDmg, 'mistake');
        const actualHeartLoss = Math.max(0, heartsBefore - (d.hearts ?? 0));
        emit(
          d,
          'felony_bust',
          actualHeartLoss,
          actualHeartLoss > 0 ? `FELONY BUST! −${actualHeartLoss}♥` : 'FELONY BUST! SHIELDED!'
        );
        if (actualHeartLoss > 0) onMistakeGear(d);
      } else {
        const shieldedMistake = consumeShieldHit(d);
        if (!shieldedMistake) {
          const baseMistakeDmg = d.activeChallengeModifier?.mistakePenalty === 'double_heart' ? 2 : 1;
          hurt(d, Math.floor(baseMistakeDmg * (d.foe.getStatModifiers().damageMultiplier || 1)), { bypassShield: true, source: 'mistake' });
          onMistakeGear(d);
        }
      }

      if (d.activeChallengeModifier?.mistakePenalty === 'shuffle_clock' && d.status === 'playing') {
        shuffleLiveBoardPositions(d);
        if (d.timeLeft !== null) {
          d.timeLeft = Math.max(0, d.timeLeft - 6);
          emit(d, 'time_stolen', 6, 'Mistake −6s');
        } else if (d.movesLeft !== null) {
          d.movesLeft = Math.max(0, d.movesLeft - 1);
          emit(d, 'rule', undefined, 'Mistake −1 move');
        }
      }

      // Mimic Octopus: Shell Snap on a Veiled card mistake flips it face-up and snaps −3s (−1 move untimed)
      if (d.passives.includes('three_shell_finale')) {
        const veiledSlots = action.cards
          .map(c => d.board.findIndex(b => b.id === c.id))
          .filter(i => i >= 0 && d.board[i]?.veiled);
        if (veiledSlots.length > 0) {
          updateCards(d, veiledSlots, c => ({ ...c, veiled: false, veiledFlashUntilMs: undefined }));
          const snapSec = Math.max(0, passiveTuningOf(d, 'mimic.veiledMistakeSec') || 3);
          if (d.timeLeft !== null && snapSec > 0) {
            d.timeLeft = Math.max(0, d.timeLeft - snapSec);
          } else if (d.movesLeft !== null) {
            d.movesLeft = Math.max(0, d.movesLeft - 1);
          }
          emit(
            d,
            'shell_snap',
            snapSec,
            d.timeLeft !== null ? `Shell Snap −${snapSec}s` : 'Shell Snap −1 move',
            { slots: veiledSlots }
          );
        }
      }

      noteGrowth(d, { on: 'mistake', cards: action.cards });
      notifyEvoEvent(d, { on: 'mistake' });
      emit(d, 'mistake');
      enqueue(d, 'mistake');
      const res = d.foe.onInvalidMatch(action.cards, d.board, d._foeRng.next);
      if (res.cardsToRemove.length) {
        const rm = new Set(res.cardsToRemove);
        const picked = new Set(action.cards.map(c => c.id));
        const keepMask = d.board.map(c => !rm.has(c.id) || picked.has(c.id));
        removeBoardSlots(d, keepMask);
        syncLiveSynergy(d);
        emit(d, 'card_removed');
      }
      emitEnemyEvents(d, res.events);
      drain(d);
      d.mistakeRewardUsedThisSet = true;
      break;
    }

    case 'REPLACE': {
      // Strictly filter by `d.replacing` so delayed UI collateral REPLACE never destroys shielded/dulled cards!
      const replacingSet = new Set(d.replacing);
      const ids = new Set(action.ids.filter(id => replacingSet.has(id)));
      if (ids.size === 0) return state;
      // Carry same-turn Ascension locks from MATCH into its paired REPLACE so 1 manual turn can never ascend an evo twice
      for (const key in d.ruleState) {
        if (key.startsWith('__turnAscended:') && d.ruleState[key]?.matchCount === d.manualMatches) {
          d._ascendedThisAction.add(key.slice('__turnAscended:'.length));
        }
      }
      const clearFromReplacing = new Set(ids);
      for (const c of d.board) {
        if (c.giantHostId && ids.has(c.giantHostId)) clearFromReplacing.add(c.id);
      }
      d.replacing = d.replacing.filter(id => !clearFromReplacing.has(id));
      const indices = replaceCards(d, ids, ended);
      if (ended) {
        return finish(d, state);
      }
      const nextTutPhase = d.replacing.length === 0 ? d.openingTutorial?.pendingPhase ?? null : null;
      if (nextTutPhase && d.openingTutorial) {
        if (nextTutPhase === 'shape' || nextTutPhase === 'combine') {
          const dealt = dealOpeningTutorialPhaseBoard(nextTutPhase, d._rng, d.eventSeq + 1);
          d.attributes = tutorialAttributesForPhase(nextTutPhase);
          d.board = dealt.board;
          d.deck = dealt.deck;
          d.openingTutorial = {
            ...d.openingTutorial,
            phase: nextTutPhase,
            phaseMatches: 0,
            pendingPhase: null,
          };
          emit(
            d,
            'rule',
            undefined,
            nextTutPhase === 'shape' ? 'New Feature: Shape!' : 'Color + Shape!'
          );
        } else if (nextTutPhase === 'weapon') {
          const blastPowder = getArmoryWeapon('blast-powder', d.weaponBuilds);
          if (blastPowder && !d.weapons.some(w => w.id === 'blast-powder')) {
            d.weapons = [...d.weapons, blastPowder];
            d.stats = applyWeaponToStats(d.stats, blastPowder);
            d.baseChances = chanceStatsOf(d.stats);
            refreshSources(d);
            seedGrowth(d);
          }
          d.openingTutorial = {
            ...d.openingTutorial,
            phase: 'weapon',
            phaseMatches: 0,
            pendingPhase: null,
            weaponGiven: true,
            damageBarUnlocked: true,
            forceNextBlast: true,
          };
          const refilledSlots = refill(d, indices, { scope: 'matched_slots' });
          onRefillPassives(d, refilledSlots, 'matched_slots');
          emit(d, 'rule', undefined, 'Blast Powder!');
        }
      } else {
        const refilledSlots = refill(d, indices, { scope: 'matched_slots' });
        onRefillPassives(d, refilledSlots, 'matched_slots');
      }
      d._lastMatchedNumber = null;
      d._lastReusedSlots = undefined;
      syncLiveSynergy(d);
      drain(d);
      ensureGoalPinataOnBoard(d);
      if (d.replacing.length > 0) {
        for (const evoId of d._ascendedThisAction) {
          d.ruleState[`__turnAscended:${evoId}`] = { matchCount: d.manualMatches };
        }
      } else {
        for (const key in d.ruleState) {
          if (key.startsWith('__turnAscended:')) delete d.ruleState[key];
        }
      }
      break;
    }

    case 'BURN': {
      if (d.status !== 'playing') return state;
      if (burnPendingCards(d, action.card.id) === 0) return state;
      drain(d);
      break;
    }

    case 'TICK': {
      if (d.status !== 'playing') return state;
      if (d.devClockFrozen) return state;
      d._clock = true;
      // D5: Real elapsed time always advances even while Deep Freeze pauses the fight clock!
      d.realElapsedMs += action.ms;
      if ((d.hintCooldownMs ?? 0) > 0) d.hintCooldownMs = Math.max(0, (d.hintCooldownMs ?? 0) - action.ms);
      const frozenUsed = d.frozenMs > 0 ? Math.min(d.frozenMs, action.ms) : 0;
      if (frozenUsed > 0) d.frozenMs = Math.max(0, d.frozenMs - frozenUsed);
      const activeMs = action.ms - frozenUsed;
      if (activeMs > 0) {
        d.elapsedMs += activeMs;
        if ((d.sacrificeCooldownMs ?? 0) > 0) d.sacrificeCooldownMs = Math.max(0, (d.sacrificeCooldownMs ?? 0) - activeMs);
        decayCombo(d);
        tickClock(d, activeMs);
        checkIdle(d);
        tickGear(d);
      }
      tickPassives(d, activeMs, action.ms);
      drain(d);
      if (d._pendingStrikeSpec) {
        const pendingSpec = d._pendingStrikeSpec;
        d._pendingStrikeSpec = null;
        if (d.status === 'playing') {
          applyUnparriedStrike(d, pendingSpec);
          drain(d);
        }
      }
      break;
    }

    case 'PEEK_SHELL': {
      if (d.status !== 'playing' || d.caged || isCoopMovesExhausted(d)) return state;
      if (!peekVeiledShell(d, action.cardId)) return state;
      drain(d);
      break;
    }

    case 'USE_HINT': {
      if (d.status !== 'playing' || d.caged || isCoopMovesExhausted(d)) return state;
      if (d.stats.hints <= 0) return state;
      if (d.foe?.getUIModifiers?.()?.disableManualHint) return state;
      if (d.hintUsedThisSet || (d.hintCooldownMs ?? 0) > 0) return state;
      d.hintUsedThisSet = true;
      d.hintCooldownMs = HINT_COOLDOWN_MS;
      d.stats = { ...d.stats, hints: Math.max(0, d.stats.hints - 1) };
      d.roundStats.hintsUsed += 1;
      d.fightMetrics.hintsUsed += 1;
      const pickSmartHintSet = (candidates: Card[][]): Card[] => {
        const m = mods(d);
        const slotOfId = new Map<string, number>();
        d.board.forEach((c, idx) => slotOfId.set(c.id, idx));
        const timeBombSet = new Set(d.timeBombIds);
        const windupParry = d.parry?.phase === 'windup' ? d.parry : null;
        const effectiveParryReq = windupParry
          ? adaptParryRequirement(windupParry.spec.counter, d.attributes, activeLocksOf(d), d.simplified)
          : null;
        const bloodCurseActive = Boolean(m.matchLockedCursesWithHeart);
        const gooseEggActive = (m.gooseHoloChance ?? 0) > 0 && !d.gear.gooseBroken;

        let best = candidates[0];
        let bestScore = -Infinity;
        for (const set of candidates) {
          const idSet = new Set(set.map(c => c.id));
          let score = 0;

          // Avoid springing Snares (unless the same Set also includes the snare's defuse target!)
          for (let bi = 0; bi < d.board.length; bi++) {
            const bc = d.board[bi];
            if (!bc.snare) continue;
            const targetIdx = snareTarget(bi, bc.snare, d.board.length);
            const defusedBySet = targetIdx !== null && idSet.has(d.board[targetIdx].id);
            if (defusedBySet) {
              score += 40;
            } else if (idSet.has(bc.id)) {
              score -= 120;
            }
          }

          for (const c of set) {
            if (bloodCurseActive && c.locked && c.cursedUntil !== undefined) score -= 120;
            if (gooseEggActive && c.goldenEgg) score -= 60;
            if (timeBombSet.has(c.id) || c.hasBomb || c.hasCountdown) {
              const rawT = c.countdownTimer ?? c.bombTimer ?? 15;
              const sec = rawT > 120 ? rawT / 1000 : rawT;
              score += sec < 8 ? 75 : 50;
            }
            if (c.thornAt !== undefined) score += 30;
            if (c.fuseHot) score += 20;
            if (c.holo) score += 8;
            if ((c.bonusPoints ?? 0) > 0 || (c.bonusMoney ?? 0) > 0) score += 4;
            const sl = slotOfId.get(c.id);
            if (sl !== undefined && (d.slotBonus?.[sl] ?? 0) > 0) score += 4;
          }

          if (effectiveParryReq && setMatchesCounter(set, d.attributes, effectiveParryReq)) {
            score += 85;
          }

          if (score > bestScore) {
            bestScore = score;
            best = set;
          }
        }
        return best;
      };
      // D3: Engine picks the smartest safe Hint Set once, stores its IDs in `manualHintCardIds`, and stamps `isHint`
      const available = d.board.filter(c => !d.replacing.includes(c.id));
      const sets = allSets(available, d.attributes, canMatchLockedCurse(d));
      if (sets.length > 0) {
        const picked = pickSmartHintSet(sets);
        const pickedIds = picked.map(c => c.id);
        const pickedSet = new Set(pickedIds);
        d.manualHintCardIds = pickedIds;
        d.board = d.board.map(c => ({ ...c, isHint: pickedSet.has(c.id) }));
      } else {
        d.manualHintCardIds = [];
      }
      bumpSynergy(d, 'hints', 1);
      enqueue(d, 'hintUsed');
      drain(d);
      // If `hintUsed` triggers (e.g. Echo / board shrink) removed a hinted card during this action, re-pick a live Set
      if (d.manualHintCardIds.length > 0) {
        const liveAvail = new Set(d.board.filter(c => !d.replacing.includes(c.id)).map(c => c.id));
        if (d.manualHintCardIds.some(id => !liveAvail.has(id))) {
          const postAvail = d.board.filter(c => !d.replacing.includes(c.id));
          const postSets = allSets(postAvail, d.attributes, canMatchLockedCurse(d));
          if (postSets.length > 0) {
            const repickedIds = pickSmartHintSet(postSets).map(c => c.id);
            const repickedSet = new Set(repickedIds);
            d.manualHintCardIds = repickedIds;
            d.board = d.board.map(c => ({ ...c, isHint: repickedSet.has(c.id) }));
          } else {
            d.manualHintCardIds = [];
            if (d.board.some(c => c.isHint)) {
              d.board = d.board.map(c => (c.isHint ? { ...c, isHint: false } : c));
            }
          }
        }
      }
      break;
    }

    case 'NEXT_WAVE': {
      if (d.status !== 'intermission') return state;
      advanceToWave(d, d.wave + 1);
      break;
    }

    case 'DEV_SET_FOE_HP': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      d.foeHp = Math.max(0, Math.min(d.foeMaxHp, Math.round(action.hp)));
      break;
    }

    case 'DEV_FREEZE_CLOCK': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      d.devClockFrozen = action.frozen !== undefined ? action.frozen : !d.devClockFrozen;
      break;
    }

    case 'DEV_TRIGGER_EVO': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      const idx = action.weaponId
        ? d.weaponEvolutions.findIndex(e => e.weaponId === action.weaponId)
        : d.weaponEvolutions.findIndex(e => e.phase !== 'active');
      if (idx >= 0) {
        const cur = d.weaponEvolutions[idx];
        if (cur.phase === 'active' && cur.permanent) {
          ascendWeaponEvolution(d, idx);
        } else {
          igniteWeaponEvolution(d, idx);
        }
        drain(d);
      }
      break;
    }

    case 'DEV_ADVANCE_EVO': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      const amount = Math.max(1, Math.round(action.amount ?? 1));
      chargeWeaponEvolutions(d, action.weaponId ? 'self' : 'all', amount, action.weaponId);
      drain(d);
      break;
    }

    case 'DEV_TRIGGER_PARRY': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      if (action.clear) {
        d.parry = null;
        break;
      }
      const fallbackSpec: ParrySpec = d.parry?.spec ?? {
        attackName: 'Practice Swing',
        icon: 'lorc/sword-clash',
        cooldownMs: 8000,
        windupMs: 9000,
        perfectWindowMs: PARRY_RULES.perfectWindowMs,
        counter: { kind: 'any' },
        penalty: 'glancing',
        penaltyAmount: 1,
      };
      const spec: ParrySpec = action.counter
        ? {
            ...fallbackSpec,
            attackName:
              action.counter.kind === 'any'
                ? 'Timing Strike'
                : action.counter.kind === 'color'
                  ? 'Orange Volley'
                  : action.counter.kind === 'shape'
                    ? 'Circle Slam'
                    : action.counter.kind === 'all_different'
                      ? 'Prism Surge'
                      : 'Counter Drill',
            counter: action.counter,
          }
        : fallbackSpec;
      const isPerfect = action.window === 'perfect';
      const msLeft = isPerfect ? Math.max(800, spec.perfectWindowMs - 100) : spec.windupMs;
      d.parry = {
        spec,
        phase: 'windup',
        msLeft,
        durationMs: spec.windupMs,
        warned: isPerfect,
        stallsUsed: 0,
        parries: d.parry?.parries ?? 0,
        perfectParries: d.parry?.perfectParries ?? 0,
      };
      if (isPerfect) emit(d, 'parry_warn', Math.ceil(msLeft / 1000), spec.attackName);
      break;
    }

    case 'DEV_TOGGLE_SURGE': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      const want = action.active !== undefined ? action.active : !d.surge?.active;
      setSurgeActive(d, want);
      break;
    }

    case 'DEV_SWAP_LOADOUT': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      if (!d.features.has('gear')) d.features = new Set([...d.features, 'gear']);
      if (action.fighter && action.fighter !== d.fighter) {
        onWaveStartPassives(d);
        d.fighter = action.fighter;
        d.passives = [...fighterPassives(action.fighter)];
        initPassives(d);
        onBoardReadyPassives(d);
      }
      const rebuildWeapons = (ids: string[]) => {
        const nextWeapons: Weapon[] = [];
        let stats = {
          ...DEFAULT_PLAYER_STATS,
          hints: d.stats.hints,
        };
        for (const id of ids) {
          const raw = id === UNDERSTUDY_ID
            ? getArmoryWeapon(id, d.weaponBuilds)
            : getSwappedArmoryWeapon(id, d.weaponBuilds, undefined, d.weaponSwaps);
          if (!raw) continue;
          const built =
            raw.id === UNDERSTUDY_ID
              ? understudyOf(raw, nextWeapons[nextWeapons.length - 1]?.id, d.weaponBuilds)
              : raw;
          const resolved: Weapon = { ...built, effects: resolveWholeStats(built.effects, () => d._rng.next()) };
          nextWeapons.push(resolved);
          stats = applyWeaponToStats(stats, resolved);
        }
        stats.hints = Math.min(stats.maxHints, Math.max(0, stats.hints));
        d.weapons = nextWeapons;
        d.stats = stats;
        d.baseChances = chanceStatsOf(stats);
        syncWeaponEvolutions(d);
      };
      if (action.weaponId) {
        const lv = Math.max(1, Math.min(5, Math.round(action.weaponLevel ?? 1)));
        const existing = d.weaponBuilds[action.weaponId];
        d.weaponBuilds = {
          ...d.weaponBuilds,
          [action.weaponId]: { level: lv, tuning: existing?.tuning ?? {} },
        };
        const ids = d.weapons.some(w => w.id === action.weaponId)
          ? d.weapons.map(w => w.id)
          : [...d.weapons.map(w => w.id), action.weaponId];
        rebuildWeapons(ids);
      } else if (action.toggleWeaponId) {
        const id = action.toggleWeaponId;
        const ids = d.weapons.some(w => w.id === id)
          ? d.weapons.filter(w => w.id !== id).map(w => w.id)
          : [...d.weapons.map(w => w.id), id];
        rebuildWeapons(ids);
      }
      refreshSources(d);
      break;
    }

    case 'DEV_SET_HEARTS': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      const target = Math.max(1, Math.round(action.hearts));
      d.maxHearts = d.maxHearts === null ? target : Math.max(d.maxHearts, target);
      d.hearts = Math.min(d.maxHearts, target);
      break;
    }

    case 'DEV_RESET_DUMMY': {
      const allow = d.level.rules.sandbox || typeof __DEV__ === 'undefined' || Boolean(__DEV__);
      if (!allow || d.status !== 'playing') return state;
      d.totalDamage = 0;
      d.biggestHit = 0;
      d.matches = 0;
      d.manualMatches = 0;
      d.mistakes = 0;
      d.cleanStreak = 0;
      d.maxCleanStreak = 0;
      d.combo = 0;
      d.maxCombo = 0;
      d.bonusCombo = 0;
      d.fightBaseDamageBonus = 0;
      d.nextSetBonusDamage = 0;
      d.doubleNext = 0;
      d.nextSetMultiplier = 1;
      d.frozenMs = 0;
      d.simplified = null;
      d.parriesLanded = 0;
      d.perfectParriesLanded = 0;
      d.evoCounter = 0;
      d.ruleState = {};
      d.growth = {};
      d.pendingQuenchEffects = undefined;
      d.hintUsedThisSet = false;
      d.hintCooldownMs = 0;
      d.manualHintCardIds = [];
      d.slotBonus = Array(d.board.length).fill(0);
      d.slotBonusBySource = Array.from({ length: d.board.length }, () => ({}));
      d.burnMults = {};
      d.burnIgnitedBy = {};
      d.growthStatDeltas = {};
      // Rebuild weapons back to un-grown baseline and reverse any grown stat/chance deltas
      const resetStats = { ...d.stats } as unknown as Record<string, number>;
      const resetChances = { ...d.baseChances };
      d.weapons = d.weapons.map(old => {
        const fresh = getArmoryWeapon(old.id, d.weaponBuilds);
        if (!fresh) return old;
        for (const [k, v] of Object.entries(fresh.effects)) {
          const beforeVal = (old.effects as Record<string, unknown>)[k];
          if (typeof v !== 'number' || typeof beforeVal !== 'number' || v === beforeVal) continue;
          if (k in resetChances) resetChances[k] += v - beforeVal;
          else if (typeof resetStats[k] === 'number') resetStats[k] += v - beforeVal;
        }
        return fresh;
      });
      d.stats = resetStats as unknown as typeof d.stats;
      d.baseChances = resetChances;
      d.refillBias = null;
      d.fightScaling = {};
      d.bankedEchoes = 0;
      d.suppressedEchoIgnitionsLeft = 0;
      d.bankedSouls = 0;
      d.nextParryWindowBonusPct = 0;
      d.tightropeStreak = 0;
      d.evoCounters = {};
      d.destroyedLinksHistory = [];
      d.coinsEarnedThisFight = 0;
      if (
        d.shadingOverrideUntilMs !== undefined ||
        (d.attributes.includes('shading') &&
          !(d.surge?.active && (d.surge.surgeTrait ?? 'shading') === 'shading') &&
          !isPermanentlyUnlockedTrait(d, 'shading') &&
          !(d.passive.stormAddedAttrs ?? []).includes('shading'))
      ) {
        d.shadingOverrideUntilMs = undefined;
        const keepShading =
          Boolean(d.surge?.active && (d.surge.surgeTrait ?? 'shading') === 'shading') ||
          isPermanentlyUnlockedTrait(d, 'shading') ||
          (d.passive.stormAddedAttrs ?? []).includes('shading');
        if (!keepShading) {
          d.attributes = d.attributes.filter(a => a !== 'shading');
          d.board = d.board.map(c => (c.shading === 'solid' ? c : { ...c, shading: 'solid' }));
          pruneSimplifiedAttributes(d, ['shading']);
        }
      }
      d.purityChain = 0;
      d.lastDiffCount = 0;
      d.elapsedMs = 0;
      d.lastMatchAtMs = 0;
      d.realElapsedMs = 0;
      d.lastMatchRealMs = 0;
      d.foeHp = d.foeMaxHp;
      d.lastSetIgnition = null;
      const freshSyn = createInitialSynergyCounters(d.board.length);
      d.synergy = freshSyn;
      d.synergyPeak = { ...freshSyn };
      d.fightMetrics = createInitialFightMetrics(d.board.length);
      syncLiveSynergy(d);
      d.weaponEvolutions = initWeaponEvolutions(
        d.weapons,
        d.equippedEvolutions,
        d.unlockedWeaponEvolutions,
        d.synergy,
        d.features.has('evolutions'),
        d.weaponSwaps
      );
      d.evolutionsTriggered = 0;
      d.forgedEvolutions = [];
      if (d.hearts !== null && d.maxHearts !== null) d.hearts = d.maxHearts;
      refreshSources(d);
      seedGrowth(d);
      recordFightStart(d);
      syncStats(d);
      return finish(d, state);
    }

    case 'COOP_SYNC_BOSS': {
      const targetWave =
        action.waveIndex !== undefined && Number.isFinite(action.waveIndex)
          ? Math.floor(action.waveIndex)
          : undefined;
      const wantsWaveAdvance =
        targetWave !== undefined && targetWave > d.wave && targetWave < d.level.foes.length;
      if (!d.isCoop || (d.status !== 'playing' && !(d.status === 'intermission' && wantsWaveAdvance))) {
        return state;
      }
      d._clock = true;
      if (wantsWaveAdvance && targetWave !== undefined) {
        advanceToWave(d, targetWave);
      }
      if (action.foeName) {
        d.foeName = action.foeName;
      }
      if (action.foeMaxHp !== undefined && Number.isFinite(action.foeMaxHp) && action.foeMaxHp > 0) {
        d.foeMaxHp = Math.max(1, Math.round(action.foeMaxHp));
      }
      const prevHp = d.foeHp;
      const nextHp = Number.isFinite(action.foeHp)
        ? Math.max(0, Math.min(d.foeMaxHp, Math.round(action.foeHp)))
        : Math.max(0, Math.min(d.foeMaxHp, prevHp));
      d.foeHp = nextHp;
      if (action.allyHit && Number.isFinite(action.allyHit.amount) && action.allyHit.amount > 0) {
        const dmg = Math.round(action.allyHit.amount);
        const label = action.allyHit.allyName ? `${action.allyHit.allyName}` : 'Ally';
        if (prevHp > nextHp) {
          const applied = prevHp - nextHp;
          emit(d, action.allyHit.isRainbow ? 'rainbow' : 'hit', applied, label);
        } else {
          emit(d, 'rule', dmg, `${label} hit`);
        }
      }
      if (action.parry && d.parry) {
        const p = d.parry;
        const sync = action.parry;
        const validSyncMs =
          typeof sync.msLeft === 'number' && Number.isFinite(sync.msLeft) ? sync.msLeft : undefined;
        const validSyncDur =
          typeof sync.durationMs === 'number' && Number.isFinite(sync.durationMs)
            ? sync.durationMs
            : undefined;
        const isNewCrossParry = Boolean(sync.crossParry);
        if (isNewCrossParry) {
          const perfect = Boolean(sync.crossParry?.perfect);
          const nextDur = Math.max(1000, Math.round(validSyncDur ?? p.spec.cooldownMs));
          const nextMs = Math.max(0, Math.min(nextDur, Math.round(validSyncMs ?? nextDur)));
          d.parry = {
            ...p,
            phase: 'calm',
            msLeft: nextMs,
            durationMs: nextDur,
            perfectStartPct: undefined,
            perfectEndPct: undefined,
            warned: false,
            stallsUsed: 0,
            parries: p.parries + 1,
            perfectParries: p.perfectParries + (perfect ? 1 : 0),
          };
          d.parriesLanded += 1;
          d.fightMetrics.parries += 1;
          if (perfect) {
            d.perfectParriesLanded += 1;
            d.fightMetrics.perfectParries += 1;
          }
          bumpSynergy(d, 'parries', perfect ? 2 : 1);
          const mult = perfect ? PARRY_RULES.perfectParryMult : PARRY_RULES.counterParryMult;
          const label = sync.crossParry?.allyName
            ? `${sync.crossParry.allyName} Cross-Parry`
            : p.spec.attackName;
          emit(d, perfect ? 'perfect_parry' : 'parry', mult, label);
          enqueue(d, 'parry', undefined, undefined, { perfect });
          drain(d);
        } else {
          const phaseChanged = sync.phase !== p.phase;
          const fallbackDur = sync.phase === 'windup' ? p.spec.windupMs : p.spec.cooldownMs;
          const nextDur = Math.max(1000, Math.round(validSyncDur ?? (phaseChanged ? fallbackDur : p.durationMs)));
          const nextMs = Math.max(0, Math.min(nextDur, Math.round(validSyncMs ?? (phaseChanged ? nextDur : p.msLeft))));
          d.parry = {
            ...p,
            phase: sync.phase,
            msLeft: nextMs,
            durationMs: nextDur,
            warned:
              sync.phase === 'windup'
                ? phaseChanged
                  ? nextMs <= p.spec.perfectWindowMs
                  : p.warned || nextMs <= p.spec.perfectWindowMs
                : false,
            ...(phaseChanged ? { stallsUsed: 0 } : {}),
          };
        }
      }
      break;
    }

    case 'COOP_SYNC_SYNERGY': {
      if (!d.isCoop || d.status !== 'playing') return state;
      let changed = false;
      if (action.counters) {
        for (const [key, raw] of Object.entries(action.counters)) {
          if (typeof raw !== 'number' || !Number.isFinite(raw) || !(key in d.synergy)) continue;
          const attr = key as SynergyAttrId;
          const merged = Math.max(d.synergy[attr], Math.round(raw));
          if (merged !== d.synergy[attr]) {
            setSynergy(d, attr, merged);
            changed = true;
          }
        }
      }
      if (action.deltas) {
        for (const [key, raw] of Object.entries(action.deltas)) {
          if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0 || !(key in d.synergy)) continue;
          const attr = key as SynergyAttrId;
          bumpSynergy(d, attr, Math.round(raw));
          changed = true;
        }
      }
      if (!changed) return state;
      refreshSources(d);
      if (d._queue.length > 0) drain(d);
      break;
    }

    case 'COOP_RECEIVE_GIFT': {
      if (!d.isCoop || d.status !== 'playing') return state;
      d._clock = true;
      const sender = action.fromName ? `${action.fromName}: ` : '';
      if (action.gift === 'wild_card') {
        const selectableNonWild = d.board
          .map((c, i) => (touchable(d, i) && isSelectable(c) && !c.isWild ? i : -1))
          .filter(i => i >= 0);
        const candidates =
          selectableNonWild.length > 0
            ? selectableNonWild
            : d.board.map((c, i) => (touchable(d, i) && !c.isWild ? i : -1)).filter(i => i >= 0);
        if (candidates.length > 0) {
          const slot = d._rng.pick(candidates);
          updateCards(d, [slot], c => ({ ...clearCardLocks(c), isWild: true }));
          emit(d, 'rule', undefined, `${sender}WILD CARD!`, { slots: [slot] });
        }
      } else if (action.gift === 'heal') {
        if (!d.caged && d.hearts !== null && d.maxHearts !== null) {
          heal(d, 1);
          drain(d);
        }
      } else if (action.gift === 'cleanse') {
        const primary = d.board
          .map((c, i) =>
            touchable(d, i) &&
            (c.cursedUntil !== undefined || (c.frozen ?? 0) > 0 || c.isDud || (c.isFaceDown && c.fogFlipAt === undefined) || c.locked)
              ? i
              : -1
          )
          .filter(i => i >= 0);
        const candidates =
          primary.length > 0
            ? primary
            : d.board.map((c, i) => (touchable(d, i) && isCardHazard(c) ? i : -1)).filter(i => i >= 0);
        if (candidates.length > 0) {
          const slot = d._rng.pick(candidates);
          const targetId = d.board[slot].id;
          updateCards(d, [slot], cleanseHazardCard);
          if (d.timeBombIds.includes(targetId)) {
            d.timeBombIds = d.timeBombIds.filter(id => id !== targetId);
          }
          bumpSynergy(d, 'hazards', 1);
          emit(d, 'rule', undefined, `${sender}CLEANSED!`, { slots: [slot] });
          drain(d);
        }
      }
      break;
    }

    case 'COOP_SET_CAGED': {
      if (!d.isCoop || d.status !== 'playing') return state;
      d._clock = true;
      if (action.caged) {
        if (d.caged && (d.hearts === null || d.hearts === 0)) return state;
        d.caged = true;
        if (d.hearts !== null) d.hearts = 0;
        d.purityChain = 0;
        d.lastDiffCount = 0;
        d.combo = 0;
        d.bonusCombo = 0;
        d.cleanStreak = 0;
        d.passive.hotStreak = false;
        syncLiveSynergy(d);
        emit(d, 'rule', undefined, 'CAGED!');
      } else {
        if (!d.caged && (d.hearts === null || d.hearts > 0)) return state;
        d.caged = false;
        d.replacing = [];
        const rawRevive =
          typeof action.reviveHearts === 'number' && Number.isFinite(action.reviveHearts)
            ? action.reviveHearts
            : 2;
        const targetHearts = Math.max(1, Math.round(rawRevive));
        if (d.hearts !== null && d.maxHearts !== null) {
          d.hearts = Math.min(d.maxHearts, targetHearts);
        }
        const cleansedSlots: number[] = [];
        d.board = d.board.map((c, idx) => {
          if (isCardHazard(c)) {
            cleansedSlots.push(idx);
            return cleanseHazardCard(c);
          }
          return c;
        });
        if (d.timeBombIds.length > 0) d.timeBombIds = [];
        emit(
          d,
          'heal',
          d.hearts ?? targetHearts,
          action.rescuedByName ? `${action.rescuedByName} rescued you!` : 'RESCUED!'
        );
        if (cleansedSlots.length > 0) {
          bumpSynergy(d, 'hazards', cleansedSlots.length);
          emit(d, 'rule', undefined, 'CLEANSED!', { slots: cleansedSlots });
        }
        drain(d);
      }
      break;
    }

    case 'COOP_FORCE_DEFEAT': {
      if (!d.isCoop) return state;
      d._clock = true;
      const mustDefeatToWin =
        d.level.mainObjective?.kind === 'defeat' ||
        d.level.mainObjective?.kind === 'guided_intro' ||
        levelChallengesOf(d.level).length > 0 ||
        d.level.starRule?.kind === 'goals';
      const survivedOutOfMoves =
        action.reason === 'out_of_moves' &&
        !d.caged &&
        (d.hearts === null || d.hearts > 0) &&
        !mustDefeatToWin;
      d.status = survivedOutOfMoves ? 'won' : 'lost';
      d.endReason = action.reason === 'out_of_moves' ? 'survived' : 'hearts';
      if (action.reason === 'both_caged') {
        d.caged = true;
        if (d.hearts !== null) d.hearts = 0;
      }
      if (action.reason === 'time_up' && d.timeLeft !== null) {
        d.timeLeft = 0;
      }
      if (action.reason === 'out_of_moves' && d.movesLeft !== null) {
        d.movesLeft = 0;
      }
      emit(
        d,
        action.reason === 'time_up' ? 'time_up' : action.reason === 'out_of_moves' ? 'moves_out' : 'hurt',
        action.reason === 'time_up' || action.reason === 'out_of_moves' ? undefined : 1,
        action.reason === 'both_caged' ? 'BOTH CAGED!' : undefined
      );
      break;
    }

    case 'COOP_SYNC_TIME': {
      if (!d.isCoop || d.status !== 'playing') return state;
      const hasValidTimeLeft = Number.isFinite(action.timeLeft);
      const hasValidTimeCap =
        action.timeCap !== undefined && Number.isFinite(action.timeCap) && action.timeCap >= 0;
      if (!hasValidTimeLeft && !hasValidTimeCap) return state;
      d._clock = true;
      if (hasValidTimeLeft) d.timeLeft = Math.max(0, action.timeLeft);
      if (hasValidTimeCap && action.timeCap !== undefined) d.timeCap = action.timeCap;
      break;
    }
  }

  syncTraps(d);
  syncGear(d);
  // Keep `manualHintCardIds` consistent with live board (clear if any hinted card left the board via wipe/redeal/sacrifice)
  if (d.manualHintCardIds.length > 0) {
    const liveIds = new Set(d.board.map(c => c.id));
    if (d.manualHintCardIds.some(id => !liveIds.has(id))) {
      d.manualHintCardIds = [];
      if (action.type !== 'USE_HINT') {
        d.hintUsedThisSet = false;
      }
      if (d.board.some(c => c.isHint)) {
        d.board = d.board.map(c => (c.isHint ? { ...c, isHint: false } : c));
      }
    }
  }
  if (action.type !== 'DEV_TRIGGER_PARRY') {
    reconcileActiveParryWindup(d);
  }
  syncBiggestHit(d, d.totalDamage - actionStartDamage);
  resolve(d, action.type === 'COOP_SYNC_TIME');
  flushRevealedCards(d);
  recordLog(d, state, loggedAction);
  const lastLogDamage = d.log.length > 0 ? d.log[d.log.length - 1].damage : 0;
  const prevBiggest = d.biggestHit;
  syncBiggestHit(d, Math.max(d.totalDamage - actionStartDamage, lastLogDamage));
  if (d.status === 'won') {
    const completedIds = computeRunCompletedChallengeIds(d);
    const activeChallengeCount = evaluateLevelChallenges(d).filter(e => e.active).length;
    d.completedChallengeIds = completedIds;
    if (d.biggestHit > prevBiggest || levelChallengesOf(d.level).length > 0) {
      d.challengeMet =
        levelChallengesOf(d.level).length > 0
          ? activeChallengeCount > 0 && completedIds.length >= activeChallengeCount
          : d.level.starRule?.kind === 'goals'
            ? evaluateChallenge(d, d.level.starRule.star2).met && evaluateChallenge(d, d.level.starRule.star3).met
            : challengeProgress(d).met;
    }
  }
  return finish(d, state);
};

/** Everything that runs on the fight clock (paused while frozen). */
const tickClock = (d: Draft, ms: number) => {
  const uiMods = d.foe.getUIModifiers();
  const baseSpeed = uiMods.timerSpeedMultiplier !== undefined ? uiMods.timerSpeedMultiplier : 1;
  const speed = baseSpeed * (d.activeChallengeModifier?.clockSpeedMult ?? 1);
  const stasisFrozen = Boolean(uiMods.stasisClockFreeze);
  const slow = 1 - Math.min(CLOCK_SLOW_CAP_PCT, mods(d).clockSlowPct ?? 0) / 100;
  if (d.timeLeft !== null && !stasisFrozen) {
    d.timeLeft = Math.max(0, d.timeLeft - (ms / 1000) * speed * slow);
  }
  const shuffleEverySec = d.activeChallengeModifier?.periodicShuffleSec;
  if (shuffleEverySec && shuffleEverySec > 0 && !stasisFrozen && d.status === 'playing') {
    const intervalMs = shuffleEverySec * 1000;
    const prevBucket = d.ruleState.__chShuffleBucket?.fightFirings ?? 0;
    const nextBucket = Math.floor(d.elapsedMs / intervalMs);
    if (nextBucket > prevBucket) {
      d.ruleState = { ...d.ruleState, __chShuffleBucket: { fightFirings: nextBucket } };
      shuffleLiveBoardPositions(d);
    }
  }
  if (!stasisFrozen) {
    tickSurge(d, ms * speed);
    tickDimension(d, ms * speed);
  }
  tickEvolutions(d, ms);
  if (d.simplified) {
    const remainingMs = d.simplified.remainingMs - ms;
    d.simplified = remainingMs > 0 ? { ...d.simplified, remainingMs } : null;
    if (!d.simplified) emit(d, 'simplify_end');
  }
  if (d.caged || isCoopMovesExhausted(d)) return;
  tickTimeBombs(d, ms);
  tickParry(d, stasisFrozen ? ms : ms * speed);

  const foeTickMs = stasisFrozen ? ms : ms * speed;
  const tick = d.foe.onTick(foeTickMs, d.board, d._foeRng.next);
  syncEnemyCounters(d);
  emitEnemyEvents(d, tick.events);
  if (tick.scoreDelta < 0) {
    const healAmt = Math.min(-tick.scoreDelta, d.foeMaxHp - d.foeHp);
    if (healAmt > 0) {
      d.foeHp += healAmt;
      emit(d, 'regen', healAmt);
    }
  }
  if (tick.instantDeath && d.hearts !== null) {
    hurt(d, d.hearts, 'foe');
  } else if (tick.healthDelta < 0) {
    const explodedBombEv = tick.events.find(e => e.type === 'bomb_exploded');
    const expiredCountdownMod = tick.cardModifications.find(mod => {
      if (mod.changes.hasCountdown !== false) return false;
      const live = d.board.find(c => c.id === mod.cardId);
      return Boolean(live?.hasCountdown);
    });
    if (explodedBombEv && 'cardId' in explodedBombEv) {
      const slot = d.board.findIndex(c => c.id === explodedBombEv.cardId);
      const card = slot >= 0 ? d.board[slot] : undefined;
      if (slot >= 0 && card) emit(d, 'trap_sprung', -tick.healthDelta, 'bomb', { slots: [slot], cards: [card] });
      hurt(d, -tick.healthDelta, { source: 'time_bomb', ...(slot >= 0 ? { slots: [slot], ...(card ? { cards: [card] } : {}) } : {}) });
    } else if (expiredCountdownMod) {
      const slot = d.board.findIndex(c => c.id === expiredCountdownMod.cardId);
      const card = slot >= 0 ? d.board[slot] : undefined;
      if (slot >= 0 && card) emit(d, 'trap_sprung', -tick.healthDelta, 'countdown', { slots: [slot], cards: [card] });
      hurt(d, -tick.healthDelta, { source: 'countdown', ...(slot >= 0 ? { slots: [slot], ...(card ? { cards: [card] } : {}) } : {}) });
    } else {
      hurt(d, -tick.healthDelta, 'foe');
    }
  }
  if (tick.cardsToRemove.length) {
    const rm = new Set(tick.cardsToRemove);
    const keepMask = d.board.map(c => !rm.has(c.id));
    removeBoardSlots(d, keepMask);
    syncLiveSynergy(d);
    if (!tick.events.some(e => e.type === 'card_removed')) emit(d, 'card_removed');
  }
  if (tick.cardModifications.length) {
    const simplifiedSet = new Set<AttributeName>();
    if (d.simplified) {
      simplifiedSet.add(d.simplified.attribute);
      if (d.simplified.also) simplifiedSet.add(d.simplified.also.attribute);
    }
    const mutableTraits = d.attributes.filter(
      a => a !== 'background' && !simplifiedSet.has(a)
    ) as ('shape' | 'color' | 'number' | 'shading')[];
    const traitKeys: readonly ('shape' | 'color' | 'number' | 'shading' | 'background')[] = [
      'shape',
      'color',
      'number',
      'shading',
      'background',
    ];
    for (const mod of tick.cardModifications) {
      const targetIdx = d.board.findIndex(c => c.id === mod.cardId);
      if (targetIdx < 0) continue;
      const target = d.board[targetIdx];
      const hasTraitChange = traitKeys.some(k => mod.changes[k] !== undefined);
      let safeChanges: Partial<Card> = mod.changes;
      if (hasTraitChange) {
        if (target.locked || d.replacing.includes(target.id)) {
          // Never mutate traits on locked or leaving (replacing) cards
          const stripped: Partial<Card> = { ...mod.changes };
          for (const k of traitKeys) delete stripped[k];
          safeChanges = stripped;
        } else {
          let blockedAny = false;
          let keptAnyTrait = false;
          const nextChanges: Partial<Card> = { ...mod.changes };
          for (const k of traitKeys) {
            if (nextChanges[k] === undefined) continue;
            if (!d.attributes.includes(k) || simplifiedSet.has(k)) {
              delete nextChanges[k];
              blockedAny = true;
            } else {
              keptAnyTrait = true;
            }
          }
          // If an enemy tried to mutate an inactive/simplified trait (e.g. shading on 3-trait board),
          // redirect cleanly onto an active, non-simplified trait instead of corrupting the board.
          if (blockedAny && !keptAnyTrait && mutableTraits.length > 0) {
            const attr = mutableTraits[Math.floor(d._foeRng.next() * mutableTraits.length)];
            const curVal = target[attr];
            const vals = (ATTRIBUTE_VALUES[attr] as readonly (string | number)[]).filter(v => v !== curVal);
            if (vals.length > 0) {
              (nextChanges as Record<string, unknown>)[attr] = vals[Math.floor(d._foeRng.next() * vals.length)];
            }
          }
          safeChanges = nextChanges;
        }
      }
      if (Object.keys(safeChanges).length === 0) continue;
      d.board = d.board.map((c, idx) => (idx === targetIdx ? { ...c, ...safeChanges } : c));
    }
  }
  if (tick.cardsToFlip.length) {
    const flip = new Set(tick.cardsToFlip);
    d.board = d.board.map(c => {
      if (!flip.has(c.id)) return c;
      if (c.isFaceDown && !d.replacing.includes(c.id)) {
        d._revealedCardIds.add(c.id);
      }
      return { ...c, isFaceDown: false };
    });
  }
  if (tick.events.length > 0 && tick.events.some(e => e.type === 'positions_shuffled')) {
    const prevBoard = d.board;
    // Keep Giant Card 2×2 footprints anchored in place while shuffling all other slots
    const movableIdx = prevBoard.map((c, i) => (!c.isGiant && !c.giantHostId ? i : -1)).filter(i => i >= 0);
    const shuffledMovable = d._rng.shuffle(movableIdx.map(i => prevBoard[i]));
    const shuffled = [...prevBoard];
    movableIdx.forEach((slotIdx, k) => {
      shuffled[slotIdx] = shuffledMovable[k];
    });
    const idToNewIdx = new Map<string, number>();
    shuffled.forEach((c, idx) => idToNewIdx.set(c.id, idx));
    const oldToNew = prevBoard.map(c => idToNewIdx.get(c.id) ?? -1);
    d.board = shuffled;
    if (d.connections.length > 0) {
      const seenPairs = new Set<string>();
      const remapped: BoardConnection[] = [];
      for (const conn of d.connections) {
        const a = oldToNew[conn.positionA] ?? -1;
        const b = oldToNew[conn.positionB] ?? -1;
        if (a >= 0 && b >= 0 && a !== b) {
          const key = `${Math.min(a, b)}:${Math.max(a, b)}`;
          if (!seenPairs.has(key)) {
            seenPairs.add(key);
            remapped.push({ ...conn, positionA: a, positionB: b });
          }
        }
      }
      d.connections = remapped;
    }
    syncTraps(d);
    syncLiveSynergy(d);
  }
  const allowLockedCurse = canMatchLockedCurse(d);
  const liveBoard =
    d.replacing.length === 0 ? d.board : d.board.filter(c => !d.replacing.includes(c.id));
  if (liveBoard.length >= 3) {
    if (hasAnySet(liveBoard, d.attributes, allowLockedCurse)) {
      if (d.replacing.length === 0) {
        d._verifiedSetBoard = d.board;
        d._verifiedSetAttrs = d.attributes;
        d._verifiedSetAllowLocked = allowLockedCurse;
      }
    } else {
      const recyclable = d.board
        .map((_, i) => i)
        .filter(i => !isCardSticky(d.board[i]) && !d.replacing.includes(d.board[i].id));
      const fallback = recyclable.length > 0
        ? recyclable
        : d.board.map((_, i) => i).filter(i => !d.replacing.includes(d.board[i].id));
      const stuck = d._rng.shuffle(fallback.filter(i => !isSelectable(d.board[i])));
      const open = d._rng.shuffle(fallback.filter(i => isSelectable(d.board[i])));
      const count = open.length < 6 ? Math.max(3, stuck.length) : 3;
      recycle(d, [...stuck, ...open].slice(0, count));
    }
  }
};

/**
 * Compute total stars earned in this victorious run:
 *  - For campaign levels with Optional Challenges (`1–5★` each): returns the sum of
 *    earned challenge stars (`0` when lost or when Friendly Tailwind relief is ON).
 *  - For synthetic test levels without `challenges`: preserves legacy `starRule` scoring.
 */
export const computeStars = (s: RunState): number => {
  if (s.status !== 'won') return 0;
  if (levelChallengesOf(s.level).length > 0) {
    return computeRunEarnedStars(s);
  }
  const rule = s.level.starRule;
  const raw =
    rule?.kind === 'accuracy'
      ? rule.alwaysThreeStars
        ? 3
        : s.mistakes <= rule.threeStarMax
          ? 3
          : s.mistakes <= rule.twoStarMax
            ? 2
            : 1
      : rule?.kind === 'goals'
        ? s.endReason === 'defeated'
          ? 1 + (evaluateChallenge(s, rule.star2).met ? 1 : 0) + (evaluateChallenge(s, rule.star3).met ? 1 : 0)
          : 0
        : s.endReason === 'survived'
          ? 1
          : s.challengeMet
            ? 3
            : 2;
  return s.relief?.starCap !== undefined ? Math.min(s.relief.starCap, raw) : raw;
};
