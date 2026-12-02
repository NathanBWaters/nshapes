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
import type { Card, CardReward, CharacterName, Color, Shape, Weapon } from '@/types';
import type { EnemyEvent } from '@/types/enemy';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import { MATCH_REWARDS, getBoardSizeForAttributes } from '@/utils/gameConfig';
import { getAdjacentIndices } from '@/utils/weaponEffects';
import { resolveMatch } from '@/utils/matchResolution';
import { getLinkedDestructionPositions, selectPositionsToConnect } from '@/utils/connectionUtils';
import { DEFAULT_PLAYER_STATS, canObtainWeapon, rollBridgeEffects } from '@/utils/gameDefinitions';
import { createInitialRoundStats } from '@/game/roundStats';
import type {
  AdventureSave,
  AdventureWeapon,
  BeltBadge,
  CoopCombatGiftKind,
  FeatureFlag,
  FightLogMathItem,
  LevelDef,
  ParryRequirement,
  ParrySpec,
  PassiveId,
  RunEventType,
  RunReliefOptions,
  RunState,
  SetFollowUpItem,
  SynergyAttrId,
  SynergyCounters,
} from '../types';
import type { Effect, WeaponTriggerKind } from '../rules/types';
import { createRng } from './rng';
import { seedProcAccumulator } from './entropy';
import { allSets, countDifferentAttributes, differingAttributes, hasAnySet, isRainbow, isSelectable } from './sets';
import { boardVariety, buildDeck, deckCopies, kindsOfSet } from './dealer';
import { applyWeaponToStats, fighterPassives, resolveWholeStats, startingLoadout, type LoadoutOptions } from '../loadout';
import { getArmoryWeapon, understudyOf } from '../data/armory';
import { ownerOfEvent } from '../data/weaponGuide';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import {
  createInitialFightMetrics,
  createInitialSynergyCounters,
  evaluateWeaponSynergyDamage,
} from '../data/synergy';
import { weaponBuilds } from '../weaponLevels';
import { createFoe } from '../data/foes';
import { BASE_RULES, TRICK_RULES } from '../data/rules';
import { PASSIVES } from '../data/passives';
import { PARRY_RULES } from '../data/parry';
import { challengeProgress } from './challenges';
import { applyUnparriedStrike, initParryState, resolveParryOnSet, tickParry } from './parry';
import {
  addCoins, addConnection, addRandomConnections, addTime, addXp, begin, bumpSynergy, chanceStatsOf,
  clearCardLocks, COLLATERAL_DAMAGE, dealDamage, drawCard, emit, empowerBoard, enqueue, ensureBoardHasSet,
  ensureSlotBonus, finish, foeMultiplier, GRID_COLS, growBoard, heal, hurt, isShadingActiveNow,
  MAX_ECHOES_PER_ACTION, mods, newLinkSlots, notifyEvoEvent, pruneConnections, recordDestroyedLink,
  recycle, refill, refreshSources, returnToDeck, rollBridges, setSynergy, syncEnemyCounters,
  syncLiveSynergy, syncTraps, synergyCtxOf, toDeckCard, touchable, updateCards,
  MAX_BOARD, MAX_BURNS_PER_ACTION, type AutoSetOptions, type Draft, type FightHooks, TIME_HEADROOM, CLOCK_SLOW_CAP_PCT,
} from './fight';
import {
  cleanseHazardCard,
  isCardCrackedSticky,
  isCardHazard,
  isCardMarked,
  isCardSticky,
  isCardStickyOrCracked,
  isCardWanted,
} from './cardPredicates';
import {
  activeWeaponEvolutions,
  effectiveWeaponIdAt,
  effectiveWeaponLevelAt,
  EVOLUTION_CHASSIS,
  getSkillNode,
  getWeaponEvolution,
  liveSources,
} from './sources';
import { recordFightStart, recordLog } from './fightLog';
import { afterSetGear, gearSetBonus, holdCards, initGear, onMistakeGear, onWaveStartGear, resolveTwins, syncGear, tarRows, tickGear, type GearSet } from './gear';
import {
  chargeWeaponEvolutions,
  endEvolution,
  evaluateWeaponEvolutionsOnSet,
  igniteWeaponEvolution,
  initWeaponEvolutions,
  setAdvancesChargingEvo,
  syncWeaponEvolutions,
  tickEvolutions,
  type SetEvalTelemetry,
} from './evolutions';
import { growthModifiers, WEAPON_GROWTH } from '../data/weaponGrowth';
import { isHintedSet, noteGrowth, seedGrowth } from './growth';
import { placeOpeningTraps, resolveTrapsOnSet, springSnares, tickTimeBombs } from './hazards';
import { initialSurge, setSurgeActive, surgeFlatBonus, surgeMultiplier, tickSurge } from './surge';
import {
  advanceCombo, afterSetPassives, consumeHotStreak, decayCombo, initPassives, onMistakePassives,
  onWaveStartPassives, passiveSetDamageBreakdown, restingPassiveState, tickPassives,
} from './passives';
import { applyEffect, checkIdle, conditionsHold, drain, resetFoeBelowRules, resetIdleRules, resetWaveRuleCaps, scaleCount, weaponFired } from '../rules/engine';

export { xpForLevel, passiveTuningOf, activeEnemyCounters, type ActiveWeaponCounter } from './fight';

const FREE_PLAY_COLLATERAL = { explosion: 1, laser: 2, ricochet: 1, connected: 1 } as const;

/** What one matched card is worth in Adventure Mode (base 2 + Holo +4 + Power + Charge). */
export const baseCardReward = (c: Card): CardReward => ({
  cardId: c.id,
  points:
    (BASE_RULES.cardBasePoints ?? 2) +
    (c.holo ? (BASE_RULES.holoCardBonus ?? 4) : 0) +
    (c.bonusPoints ?? 0) +
    (c.charge ?? 0),
  money: MATCH_REWARDS.baseMoney + (c.bonusMoney ?? 0),
  experience: MATCH_REWARDS.baseExperience,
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
  return rewards.map(r => {
    if (!r.effectType || r.effectType === 'grace') {
      const live = byId.get(r.cardId);
      if (!live) return { ...r, points: Math.max(cardBase, r.points ?? cardBase) };
      return {
        ...r,
        points: cardBase + (live.holo ? holoBonus : 0) + (live.bonusPoints ?? 0) + (live.charge ?? 0),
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
      const linkMult = et === 'connected' ? Math.max(1, d.fightScaling?.linkDamageMult ?? 1) : 1;
      const rawPts = (r.points ?? FREE_PLAY_COLLATERAL[et]) + delta + scalingExtra;
      const finalPts = et === 'connected' ? rawPts * linkMult : rawPts;
      return finalPts !== r.points ? { ...r, points: finalPts } : r;
    }
    return r;
  });
};

export const SACRIFICE_BASE_DAMAGE = 18;
export const SACRIFICE_COOLDOWN_MS = 15000;

/** Explicit Sacrifice / Redraw ([GP-05]) unlocks in World 2 from 2-6 onward (and in practice/sandbox). */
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

export type RunAction =
  | {
      type: 'MATCH';
      cards: Card[];
      rewards?: CardReward[];
      effects?: WeaponEffectResult;
      hinted?: boolean;
      graceUsed?: boolean;
      resolveWeapons?: boolean;
    }
  /** Defensive Grace Save ([GP-04]): consumes 1 Grace, spares heart, resets chains, cycles 3 cards, 0 base damage */
  | { type: 'GRACE_SAVE'; cards: Card[] }
  /** Tactical Sacrifice / Redraw ([GP-05]): costs 1♥, sweeps up to 3 cards, deals 18 shockwave */
  | { type: 'SACRIFICE'; cardIds: string[] }
  | { type: 'INVALID'; cards: Card[] }
  | { type: 'REPLACE'; ids: string[] }
  | { type: 'BURN'; card: Card }
  | { type: 'TICK'; ms: number }
  | { type: 'USE_HINT' }
  | { type: 'PICK'; weaponId: string | null }
  | { type: 'BUY'; index: number }
  | { type: 'REROLL' }
  | { type: 'NEXT_WAVE' }
  | { type: 'CLEAR_EVENTS'; upTo: number }
  /** Pure dev/sandbox actions for FightDebugDrawer ([TP-11]) & TrainingLabBar ([TP-12]); gated off in production non-sandbox fights */
  | { type: 'DEV_SET_FOE_HP'; hp: number }
  | { type: 'DEV_FREEZE_CLOCK'; frozen?: boolean }
  | { type: 'DEV_TRIGGER_EVO'; weaponId?: string }
  | { type: 'DEV_ADVANCE_EVO'; weaponId?: string; amount?: number }
  | { type: 'DEV_TRIGGER_PARRY'; window?: 'windup' | 'perfect'; counter?: ParryRequirement; clear?: boolean }
  | { type: 'DEV_TOGGLE_SURGE'; active?: boolean }
  | {
      type: 'DEV_SWAP_LOADOUT';
      fighter?: CharacterName;
      weaponId?: string;
      weaponLevel?: number;
      toggleWeaponId?: string;
    }
  | { type: 'DEV_SET_HEARTS'; hearts: number }
  | { type: 'DEV_RESET_DUMMY' }
  /** Pure deterministic 2P Co-Op reducer actions (inert in solo mode where `isCoop` is falsy). */
  | {
      type: 'COOP_SYNC_BOSS';
      foeHp: number;
      foeMaxHp?: number;
      allyHit?: { amount: number; allyName?: string; isRainbow?: boolean };
      parry?: {
        phase: 'calm' | 'windup' | 'staggered';
        msLeft?: number;
        durationMs?: number;
        crossParry?: { perfect: boolean; allyName?: string };
      };
    }
  | {
      type: 'COOP_SYNC_SYNERGY';
      counters?: Partial<SynergyCounters>;
      deltas?: Partial<SynergyCounters>;
    }
  | {
      type: 'COOP_RECEIVE_GIFT';
      gift: CoopCombatGiftKind;
      fromName?: string;
    }
  | {
      type: 'COOP_SET_CAGED';
      caged: boolean;
      reviveHearts?: number;
      rescuedByName?: string;
    }
  | {
      type: 'COOP_FORCE_DEFEAT';
      reason?: 'hearts' | 'time_up' | 'both_caged' | 'retreat';
    };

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
  for (const e of events) {
    const t = ENEMY_EVENT_MAP[e.type];
    if (!t) continue;
    const ids = 'cardIds' in e ? e.cardIds : 'cardId' in e ? [e.cardId] : [];
    emit(d, t, undefined, undefined, { slots: slotsOf(d, ids) });
  }
};

const syncStats = (d: Draft) => {
  const s = d.roundStats;
  s.timeRemaining = Math.ceil(d.timeLeft ?? 0);
  s.cardsRemaining = d.board.length;
  s.hintsRemaining = d.stats.hints;
  s.gracesRemaining = d.stats.graces;
  s.currentScore = d.totalDamage;
};

const rollPickOptions = (d: Draft, count = 3): Weapon[] => {
  const weapons = d.armory
    .filter(id => !d.weapons.some(w => w.id === id))
    .map(id => getArmoryWeapon(id, d.weaponBuilds))
    .filter((w): w is Weapon => !!w && canObtainWeapon(w, d.weapons));
  const offers = createRng((d._rng.state ^ 0x51ed270b) + d.levelUpsTaken * 7919 + d.rerolls * 104729 + d.wave * 1299709);
  return offers.shuffle(weapons).slice(0, count);
};

const acquireWeapon = (d: Draft, picked: Weapon) => {
  const built = picked.id === UNDERSTUDY_ID ? understudyOf(picked, d.weapons[d.weapons.length - 1]?.id, d.weaponBuilds) : picked;
  const weapon: Weapon = { ...built, effects: resolveWholeStats(built.effects, () => d._rng.next()) };
  d.weapons = [...d.weapons, weapon];
  d.stats = applyWeaponToStats(d.stats, weapon);
  const base = { ...d.baseChances };
  for (const k of Object.keys(base)) {
    const v = (weapon.effects as Record<string, number | undefined>)[k];
    if (typeof v === 'number') base[k] += v;
  }
  d.baseChances = base;
  const m = (weapon as AdventureWeapon).modifiers;
  const extraHearts = (weapon.effects.maxHealth ?? 0) + (m?.maxHearts ?? 0);
  if (extraHearts && d.hearts !== null && d.maxHearts !== null) {
    d.maxHearts = Math.max(1, d.maxHearts + extraHearts);
    d.hearts = Math.min(d.maxHearts, d.hearts + Math.max(0, (weapon.effects.health ?? 0) + (m?.maxHearts ?? 0)));
  }
  if (m?.coinPercent) d.coinBonusPercent += m.coinPercent;
  syncWeaponEvolutions(d);
  refreshSources(d);
};

/** Decide what happens next after any state change. Order matters. */
const resolve = (d: Draft) => {
  if (d.status === 'won' || d.status === 'lost') return;
  syncStats(d);
  if (d.status !== 'playing') return;

  if (d.foeHp <= 0) {
    if (d.wave < d.level.foes.length - 1) {
      emit(d, 'foe_defeated');
      d.status = 'intermission';
      if (d.features.has('shop')) d.shopOptions = rollPickOptions(d, 3);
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
    d.challengeMet = challengeProgress(d).met;
    emit(d, 'foe_defeated');
    return;
  }
  if (d.hearts !== null && d.hearts <= 0) {
    if (d.level.rules.sandbox && d.maxHearts !== null) {
      d.hearts = d.maxHearts;
      emit(d, 'breather', d.maxHearts);
    } else if (d.isCoop) {
      if (!d.caged) {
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
      d.status = 'lost';
      d.endReason = 'hearts';
      return;
    }
  }
  if (d.movesLeft !== null && d.movesLeft <= 0) {
    d.status = 'won';
    d.endReason = 'survived';
    emit(d, 'moves_out');
    return;
  }
  if (d.timeLeft !== null && d.timeLeft <= 0) {
    d.status = 'won';
    d.endReason = 'survived';
    emit(d, 'time_up');
    return;
  }
  if (d.pendingPicks > 0) {
    d.pickOptions = rollPickOptions(d, BASE_RULES.pickOptions + (mods(d).pickOptions ?? 0));
    if (d.pickOptions.length === 0) d.pendingPicks = 0;
    else d.status = 'pick';
  }
};

// ─── Scoring a Set ──────────────────────────────────────────────────────────

const PURITY_DAMAGE = [0, 0, 3, 7, 12, 18];

/** Escalating Purity: returns the bonus damage, coins, and chain step reached for this Set. */
const advancePurity = (d: Draft, diffCount: number, graceUsed: boolean): { damage: number; coins: number; chain: number } => {
  if (!d.features.has('purity')) return { damage: 0, coins: 0, chain: 0 };
  if (graceUsed || diffCount === 0) {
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

const emitBoardWeapons = (d: Draft, rewards: CardReward[], fx: WeaponEffectResult | undefined) => {
  const place = (cards: readonly Card[]) => {
    const on = cards.map(c => ({ c, i: d.board.findIndex(b => b.id === c.id) })).filter(x => x.i >= 0);
    return { slots: on.map(x => x.i), cards: on.map(x => (isCardSticky(x.c) ? null : d.board[x.i])) };
  };
  const tell = (type: 'blast' | 'laser' | 'ricochet' | 'link_burst' | 'echo', cards: readonly Card[]) => {
    const at = place(cards);
    if (at.slots.length) emit(d, type, undefined, String(at.slots.length), type === 'echo' ? { slots: at.slots } : at);
  };
  if (fx) {
    tell('blast', fx.explosiveCards);
    tell('laser', fx.laserCards);
    tell('ricochet', fx.ricochetCards);
    fx.autoMatchedSets.forEach(set => tell('echo', set));
  }
  const linked = new Set(rewards.filter(r => r.effectType === 'connected').map(r => r.cardId));
  if (linked.size) tell('link_burst', d.board.filter(c => linked.has(c.id)));
};

const fireBoardWeapons = (d: Draft, fx: WeaponEffectResult) => {
  const fired: [boolean, Parameters<typeof weaponFired>[1], Effect][] = [
    [fx.explosiveCards.length > 0, 'explosion', { do: 'explode', area: { shape: 'random', count: fx.explosiveCards.length } }],
    [fx.laserCards.length > 0, 'laser', { do: 'laser', area: { shape: 'random', count: fx.laserCards.length } }],
    [fx.fireCards.length > 0, 'fire', { do: 'ignite', count: fx.fireCards.length }],
    [fx.ricochetCards.length > 0, 'ricochet', { do: 'ricochet', count: fx.ricochetCards.length }],
    [fx.bonusHealing > 0, 'heal', { do: 'heal', amount: fx.bonusHealing }],
    [fx.bonusCoins > 0, 'coin', { do: 'coins', amount: fx.bonusCoins }],
    [fx.bonusTime > 0, 'time', { do: 'time', seconds: fx.bonusTime }],
    [fx.bonusHints > 0, 'hint', { do: 'hint', amount: fx.bonusHints }],
    [fx.bonusGraces > 0, 'grace', { do: 'grace', amount: fx.bonusGraces }],
    [fx.bonusExperience > 0, 'xp', { do: 'xp', amount: fx.bonusExperience }],
    [fx.boardGrowth > 0, 'growth', { do: 'growBoard', count: fx.boardGrowth }],
  ];
  for (const [on, kind, replay] of fired) if (on) weaponFired(d, kind, replay);
  for (let i = 0; i < fx.autoMatchedSets.length; i++) {
    weaponFired(d, 'echo', { do: 'trigger', kind: 'echo' });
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
}

/** Score a Set: traps, foe reaction, Synergy hooks, active evolutions, permanent slotBonus, damage, rewards, weapon triggers, passives. */
const applyMatch = (
  d: Draft,
  cards: Card[],
  rawRewards: CardReward[],
  fx: WeaponEffectResult | undefined,
  opts: MatchOptions = {}
): SetEvalTelemetry => {
  const rewards = normalizeAdventureRewards(d, cards, rawRewards);
  const matched = cards.slice(0, 3).map(c => d.board.find(b => b.id === c.id) ?? c);
  const matchedIds = new Set(matched.map(c => c.id));
  const matchedSlots = matched.map(mc => d.board.findIndex(bc => bc.id === mc.id)).filter(i => i >= 0);

  // Snapshot board & resource state BEFORE Set mutations for `board_state`, `board_geometry`, and `boosted` conditions
  const prevSetSlots = [...d.gear.lastSetSlots];
  const boardLengthSnap = d.board.length;
  const activeLinksSnap = d.connections.length;
  const linkedSlotSetSnap = new Set<number>(d.connections.flatMap(c => [c.positionA, c.positionB]));
  const slotBonusSnap = d.slotBonus ? [...d.slotBonus] : [];
  const holoOnBoardSnap = d.board.filter(c => c.holo).length;
  const heartsSnap = d.hearts;
  const maxHeartsSnap = d.maxHearts;
  const hintsSnap = d.stats.hints;
  const gracesSnap = d.stats.graces;

  const prevCtx = d._setCtx;
  const prevSetMult = d._setMultiplier;
  const prevInAutoSet = d._setFold?.inAutoSet ?? false;
  if (opts.auto && d._setFold) d._setFold.inAutoSet = true;
  const graceUsed = rewards.some(r => r.effectType === 'grace');
  if (!opts.auto) {
    d.hintUsedThisSet = false;
    d.mistakeRewardUsedThisSet = false;
    if (d.board.some(c => c.isHint)) {
      d.board = d.board.map(c => (c.isHint ? { ...c, isHint: false } : c));
    }
  }
  d.replacing = [...new Set([...d.replacing, ...cards.map(c => c.id)])];

  const simplifiedAttrs = d.simplified
    ? [d.simplified.attribute, ...(d.simplified.also ? [d.simplified.also.attribute] : [])]
    : undefined;
  const diffAttrs = !graceUsed ? differingAttributes(matched, d.attributes) : [];
  const diffCount = !graceUsed ? countDifferentAttributes(matched, d.attributes) : 0;
  const rainbow = !graceUsed && isRainbow(matched, d.attributes, simplifiedAttrs);
  const sinceLastMs = d.elapsedMs - d.lastMatchAtMs;
  const hinted = !opts.auto && isHintedSet(d, opts.hinted);

  const concrete = matched.filter(c => !c.isWild);
  const sameColor = !graceUsed && (concrete.length <= 1 || concrete.every(c => c.color === concrete[0].color));
  const setColor: Color | null = sameColor && concrete.length > 0 ? concrete[0].color : null;
  const sameShape = !graceUsed && (concrete.length <= 1 || concrete.every(c => c.shape === concrete[0].shape));
  const setShape: Shape | null = sameShape && concrete.length > 0 ? concrete[0].shape : null;
  const allDiffShape = !graceUsed && (concrete.length <= 1 || new Set(concrete.map(c => c.shape)).size === concrete.length);
  const numberVals = concrete.map(c => c.number);
  const numberMode: 'same' | 'diff' | 'none' = graceUsed
    ? 'none'
    : concrete.length <= 1 || numberVals.every(v => v === numberVals[0])
      ? 'same'
      : new Set(numberVals).size === concrete.length
        ? 'diff'
        : 'none';
  const numberValue: 1 | 2 | 3 | null = numberMode === 'same' && concrete.length > 0 ? concrete[0].number : null;

  const shadingActive = isShadingActiveNow(d);
  const allDiffShading =
    !graceUsed &&
    shadingActive &&
    (concrete.length <= 1 || new Set(concrete.map(c => c.shading)).size === concrete.length);
  const inSingleRow =
    matchedSlots.length === 3 && new Set(matchedSlots.map(s => Math.floor(s / GRID_COLS))).size === 1;
  const currentTarRows = tarRows(d);
  const allInTarRow =
    currentTarRows.length > 0 &&
    matchedSlots.length === 3 &&
    matchedSlots.every(s => currentTarRows.includes(Math.floor(s / GRID_COLS)));
  const pinatasInSet = matched.filter(c => (c.bounty ?? 0) > 0).length;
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
  const onRallyTrigger =
    d.weapons.some(w => w.id === 'rally-horn') &&
    (d.setsThisWave === 0 || (rallyCadence > 0 && nextMatchNo % rallyCadence === 0));

  const holoInSet = matched.filter(c => c.holo).length;
  const markedInSet = matched.filter(c => isCardMarked(c, bountyBeforeMatch)).length;

  d._setCtx = {
    diffCount,
    rainbow,
    sinceLastMs,
    firstOfWave: d.setsThisWave === 0,
    matchNo: nextMatchNo,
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
  };

  // Update clean streak & live 28-node Synergy counters before Synergy hooks evaluate
  if (!opts.auto) {
    if (!graceUsed) {
      d.cleanStreak += 1;
      if (d.cleanStreak > d.maxCleanStreak) d.maxCleanStreak = d.cleanStreak;
      if (d.cleanStreak > d.fightMetrics.maxCleanStreak) d.fightMetrics.maxCleanStreak = d.cleanStreak;
    } else {
      d.cleanStreak = 0;
    }
  }
  if (holoInSet > 0) d.fightMetrics.holoCards += holoInSet;
  syncLiveSynergy(d);
  if (markedInSet > 0) bumpSynergy(d, 'marks', markedInSet);
  if (rainbow) bumpSynergy(d, 'prism', 2);
  else if (!graceUsed && diffCount >= 4) bumpSynergy(d, 'prism', 1);
  if (hinted) bumpSynergy(d, 'hints', 1);
  // 10 Granular Card Trait Synergy Nodes
  if (sameColor && setColor === 'red') bumpSynergy(d, 'color_orange', 1);
  else if (sameColor && setColor === 'green') bumpSynergy(d, 'color_blue', 1);
  else if (sameColor && setColor === 'purple') bumpSynergy(d, 'color_pink', 1);
  if (sameShape && setShape === 'oval') bumpSynergy(d, 'shape_circle', 1);
  else if (sameShape && setShape === 'diamond') bumpSynergy(d, 'shape_triangle', 1);
  else if (sameShape && setShape === 'squiggle') bumpSynergy(d, 'shape_bolt', 1);
  if (!graceUsed && d.attributes.includes('number')) {
    if (numberMode === 'diff') bumpSynergy(d, 'number_diff', 1);
    else if (numberMode === 'same') bumpSynergy(d, 'number_same', 1);
  }
  if (shadingActive) bumpSynergy(d, 'shading', 1);

  const traps = resolveTrapsOnSet(d, matched);

  const enemyResult = d.foe.onValidMatch(matched, d.board, d._foeRng.next);
  syncEnemyCounters(d);
  const statMods = d.foe.getStatModifiers();
  emitEnemyEvents(d, enemyResult.events);

  const purity = advancePurity(d, diffCount, graceUsed);

  // Unified Balatro-style damage pipeline: SUM(all additions) × PRODUCT(tight multipliers)
  const parryRes = resolveParryOnSet(d, matched, graceUsed, !!opts.auto);
  if (parryRes.wasStaggered && !opts.auto) bumpSynergy(d, 'parries', 1);
  const hotStreak = consumeHotStreak(d);
  const prevCombo = d.combo;
  advanceCombo(d);
  if (d.combo > prevCombo && d.combo > 1) {
    enqueue(d, 'comboStep');
  }
  const m = mods(d);
  const rawPoints = rewards.reduce((sum, r) => sum + (r.points ?? 0), 0);
  const slotBonusTotal = matchedSlots.reduce((sum, idx) => sum + (d.slotBonus?.[idx] ?? 0), 0);
  const surgeMult = surgeMultiplier(d);
  const surgeFlat = surgeFlatBonus(d);
  const points = rawPoints;
  const flatItems: FightLogMathItem[] = [];

  if (slotBonusTotal > 0) {
    flatItems.push({
      label: 'Board-Slot Power',
      amount: slotBonusTotal,
      note: 'permanent damage on matched board slots',
    });
  }

  const describeSource = (key: string): { label: string; sourceRef?: string; defaultNote?: string } => {
    if (key.startsWith('node:')) {
      const id = key.slice(5);
      return { label: getSkillNode(id)?.name ?? id, sourceRef: key, defaultNote: 'skill node' };
    }
    if (key.startsWith('evo:')) {
      const id = key.slice(4);
      return { label: getWeaponEvolution(id)?.name ?? id, sourceRef: key, defaultNote: 'active Evolution' };
    }
    const slot = /^w(\d+):(.*)$/.exec(key);
    if (slot) {
      const w = d.weapons[Number(slot[1])];
      return { label: w?.name ?? slot[2], sourceRef: `weapon:${w?.id ?? slot[2]}`, defaultNote: 'weapon bonus' };
    }
    return { label: 'Weapon scaling', defaultNote: 'weapon growth' };
  };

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
  if (parryRes.staggerFlatBonus > 0) {
    flatItems.push({ label: 'Staggered!', amount: parryRes.staggerFlatBonus, note: 'bonus damage on staggered foe' });
  }
  if (hotStreak.flat > 0) {
    flatItems.push({ label: 'Hot Streak', amount: hotStreak.flat, note: 'max Combo flat bonus' });
  }
  if (d.fightBaseDamageBonus !== 0) {
    flatItems.push({ label: 'Battle Scaling', amount: d.fightBaseDamageBonus, note: 'fight-long base damage' });
  }

  // Fold Piñata break bounties for cards breaking on this Set into flat BEFORE multipliers
  let pinataBounty = 0;
  const breakingPinataIds: string[] = [];
  const seenCards = new Set<string>();
  for (const c of cards) {
    if (seenCards.has(c.id)) continue;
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
      note: breakingPinataIds.length === 1 ? 'piñata broken in this Set' : `${breakingPinataIds.length} piñatas broken`,
      sourceRef: 'weapon:pinata',
    });
  }

  if (purity.damage !== 0) {
    flatItems.push({ label: 'Purity chain', amount: purity.damage, note: `${purity.chain}-Set Purity streak` });
  }
  if (traps.items.length > 0) {
    flatItems.push(...traps.items);
  } else if (traps.bonus !== 0) {
    flatItems.push({ label: 'Traps cleared', amount: traps.bonus, note: 'cleared hazard cards in this Set' });
  }

  const synCtx = synergyCtxOf(d);
  const sources = liveSources({
    skillNodes: d.skillNodes,
    weapons: d.weapons,
    weaponEvolutions: d.weaponEvolutions,
    weaponBuilds: d.weaponBuilds,
    synergy: d.synergy,
    synergyCtx: synCtx,
    growth: growthModifiers(d.growth ?? {}),
    boardLength: d.board.length,
    blankEvolutionRules: d.blankEvolutionRules,
  });

  // Evaluate native per-weapon Synergy Graph base-damage scaling hooks (supports Understudy left-copy)
  let synergyDamageTotal = 0;
  d.weapons.forEach((w, slotIdx) => {
    const effId = effectiveWeaponIdAt(d.weapons, slotIdx);
    const effLv = effectiveWeaponLevelAt(d.weapons, slotIdx, d.weaponBuilds);
    const syn = evaluateWeaponSynergyDamage(effId, effLv, d.synergy, synCtx);
    if (syn.total > 0) {
      synergyDamageTotal += syn.total;
      for (const line of syn.items) {
        flatItems.push({
          label: w.name,
          amount: line.amount,
          note: line.note,
          sourceRef: `weapon:${w.id}`,
        });
      }
    }
  });
  synergyDamageTotal = Math.round(synergyDamageTotal * 100) / 100;

  let conditional = 0;
  for (const { key, source } of sources) {
    for (const c of source.modifiers?.conditionalDamage ?? []) {
      if (conditionsHold(d, c.when)) {
        conditional += c.amount;
        if (c.amount !== 0) {
          const info = describeSource(key);
          flatItems.push({
            label: info.label,
            amount: c.amount,
            note: info.defaultNote,
            ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
          });
        }
      }
    }
    for (const sds of source.modifiers?.setDamagePerScale ?? []) {
      if (!conditionsHold(d, sds.when)) continue;
      const count = scaleCount(d, sds.scale);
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
        });
      }
    }
  }
  // Permanent fight-long scaling bonuses on Sets (Same-Number, Cascade Echo, Feedback Loop)
  let fightScalingSetFlat = 0;
  if (!graceUsed && numberMode === 'same' && (d.fightScaling?.sameNumberDamageBonus ?? 0) > 0) {
    const amt = d.fightScaling!.sameNumberDamageBonus!;
    fightScalingSetFlat += amt;
    flatItems.push({ label: 'Number Lock', amount: amt, note: 'permanent Same-Number bonus' });
  }
  if (opts.isEcho) {
    if ((d.fightScaling?.cascadeEchoDamageBonus ?? 0) > 0) {
      const amt = d.fightScaling!.cascadeEchoDamageBonus!;
      fightScalingSetFlat += amt;
      flatItems.push({ label: 'Cascade Core', amount: amt, note: 'permanent Echo bonus', sourceRef: 'weapon:cascade-core' });
    }
    if (m.evoLocalEchoChancePerStack) {
      const nextStacks = (d.evoCounters?.feedbackEchoes ?? 0) + 1;
      d.evoCounters = { ...(d.evoCounters ?? {}), feedbackEchoes: nextStacks };
      const amt = nextStacks * m.evoLocalEchoChancePerStack.damagePerEcho;
      if (amt > 0) {
        fightScalingSetFlat += amt;
        flatItems.push({ label: 'Feedback Loop', amount: amt, note: `${nextStacks} Echo stack${nextStacks === 1 ? '' : 's'}`, sourceRef: 'weapon:chain-reaction' });
      }
    }
  }

  if (d.bonusDamagePerMatch !== 0) {
    flatItems.push({ label: 'Heavy Hitter', amount: d.bonusDamagePerMatch, note: 'Workshop upgrade' });
  }
  for (const { key, source } of sources) {
    if (key === 'growth') continue;
    const amt = source.modifiers?.setDamage ?? 0;
    if (amt !== 0) {
      const info = describeSource(key);
      flatItems.push({
        label: info.label,
        amount: amt,
        note: info.defaultNote,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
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
      });
    }
  }

  const gearSet: GearSet = {
    matched,
    slots: matchedSlots,
    diffCount,
    graceUsed,
    auto: !!opts.auto,
  };
  const tricks = gearSetBonus(d, gearSet);
  const passives = passiveSetDamageBreakdown(d, sinceLastMs);
  const growthDamage = (m.hintHeldDamage ?? 0) * d.stats.hints + (hinted ? m.hintedSetDamage ?? 0 : 0);
  for (const { key, source } of sources) {
    if (key === 'growth') continue;
    const hh = (source.modifiers?.hintHeldDamage ?? 0) * d.stats.hints;
    const hs = hinted ? source.modifiers?.hintedSetDamage ?? 0 : 0;
    if (hh !== 0 || hs !== 0) {
      const info = describeSource(key);
      if (hh !== 0) flatItems.push({ label: info.label, amount: hh, note: `${d.stats.hints} hint${d.stats.hints === 1 ? '' : 's'} held`, ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}) });
      if (hs !== 0) flatItems.push({ label: info.label, amount: hs, note: 'matched pointed-out card', ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}) });
    }
  }
  for (const g of growthEntries) {
    const hh = (g.mods.hintHeldDamage ?? 0) * g.stacks * d.stats.hints;
    if (hh !== 0) flatItems.push({ label: g.wName, amount: hh, note: `${d.stats.hints} hint${d.stats.hints === 1 ? '' : 's'} held`, sourceRef: `weapon:${g.wId}` });
    const hs = hinted ? (g.mods.hintedSetDamage ?? 0) * g.stacks : 0;
    if (hs !== 0) flatItems.push({ label: g.wName, amount: hs, note: 'matched pointed-out card', sourceRef: `weapon:${g.wId}` });
  }
  flatItems.push(...passives.items, ...tricks.flatItems);

  const activeEvos = activeWeaponEvolutions(d.weaponEvolutions);
  if (EVOLUTION_CHASSIS.setFlatDamage > 0) {
    for (const evo of activeEvos) {
      flatItems.push({
        label: getWeaponEvolution(evo.evoId)?.name ?? 'Active Evolution',
        amount: EVOLUTION_CHASSIS.setFlatDamage,
        note: 'active Evolution bonus',
        sourceRef: `evo:${evo.evoId}`,
      });
    }
  }

  const unclampedFlat =
    points +
    slotBonusTotal +
    surgeFlat +
    parryRes.flatBonus +
    parryRes.staggerFlatBonus +
    hotStreak.flat +
    d.fightBaseDamageBonus +
    pinataBounty +
    purity.damage +
    traps.bonus +
    d.bonusDamagePerMatch +
    synergyDamageTotal +
    (m.setDamage ?? 0) +
    conditional +
    fightScalingSetFlat +
    passives.bonus +
    tricks.flat +
    growthDamage +
    activeEvos.length * EVOLUTION_CHASSIS.setFlatDamage;
  const flat = Math.max(0, unclampedFlat);
  if (unclampedFlat < 0) {
    flatItems.push({ label: 'Minimum damage floor', amount: -unclampedFlat, note: 'Set damage cannot drop below 0' });
  }

  // Tight, readable multipliers (nerfed from ~2.0× toward ~1.2–1.35×; Evolutions & Holo stack ADDITIVELY)
  const rainbowBaseMult = rainbow ? Math.max(0.1, 1 + (m.rainbowMultiplierBonus ?? 0)) : 1;
  const rainbowBoosted = rainbow && rainbowBaseMult > 1;

  const perEvoAdd = EVOLUTION_CHASSIS.setAdditiveMult + (m.evoAdditiveMultBonus ?? 0);
  const activeEvoMult = activeEvos.length > 0 ? Math.max(1, 1 + activeEvos.length * perEvoAdd) : 1;
  const holoMult = holoInSet > 0 ? 1 + holoInSet * (BASE_RULES.holoCardMult ?? 0.2) : 1;
  const enemyMult = (enemyResult.pointsMultiplier || 1) * (statMods.pointsMultiplier || 1);
  const preTricksSetMult = Math.min(BASE_RULES.maxNextSetMultiplier, d.nextSetMultiplier * hotStreak.mult);
  const setMult = preTricksSetMult * tricks.multiplier;
  d.nextSetMultiplier = 1;

  const multItems: FightLogMathItem[] = [];
  if (surgeMult !== 1) {
    multItems.push({ label: 'Shading Surge', amount: surgeMult, note: '4-trait Shading Surge multiplier' });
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
      multItems.push({
        label: info.label,
        amount: Math.round(factor * 1000) / 1000,
        note: runningRainbow === 1 ? 'all traits different' : `+${bonus}× on Rainbow Sets`,
        ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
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
      });
      runningRainbow = next;
    }
  }
  if (activeEvoMult !== 1) {
    let runningEvo = 1;
    for (const evo of activeEvos) {
      const next = runningEvo + perEvoAdd;
      const factor = next / runningEvo;
      multItems.push({
        label: getWeaponEvolution(evo.evoId)?.name ?? 'Active Evolution',
        amount: Math.round(factor * 1000) / 1000,
        note: `+${Math.round(perEvoAdd * 100)}% active Evolution`,
        sourceRef: `evo:${evo.evoId}`,
      });
      runningEvo = next;
    }
  }
  if (holoMult !== 1) {
    multItems.push({
      label: holoInSet === 1 ? 'Holo Card' : `${holoInSet}× Holo Cards`,
      amount: Math.round(holoMult * 1000) / 1000,
      note: `+${Math.round((holoMult - 1) * 100)}% Holo shine`,
    });
  }
  let conditionalMult = 1;
  for (const { key, source } of sources) {
    for (const cm of source.modifiers?.conditionalMultiplier ?? []) {
      if (conditionsHold(d, cm.when) && cm.multiplier !== 1) {
        conditionalMult *= cm.multiplier;
        const info = describeSource(key);
        multItems.push({
          label: info.label,
          amount: Math.round(cm.multiplier * 1000) / 1000,
          note: info.defaultNote,
          ...(info.sourceRef ? { sourceRef: info.sourceRef } : {}),
        });
      }
    }
  }
  if (enemyMult !== 1) multItems.push({ label: enemyMult > 1 ? `${d.foeName} Weakness` : d.foeName, amount: enemyMult, note: enemyMult < 1 ? 'foe resistance' : 'foe vulnerability' });
  if (preTricksSetMult !== 1) multItems.push({ label: hotStreak.mult > 1 ? 'Hot Streak' : 'Next-Set boost', amount: preTricksSetMult, note: hotStreak.mult > 1 ? 'max Combo passive' : 'saved multiplier' });

  const staggerMult = parryRes.wasStaggered ? PARRY_RULES.staggerDamageMult : 1;
  const parryMult = parryRes.multiplier;
  if (parryMult !== 1) {
    multItems.push({
      label: parryRes.kind === 'perfect' ? 'Perfect Parry' : 'Counter Parry',
      amount: parryMult,
      note: parryRes.kind === 'perfect' ? 'golden window parry' : 'countered telegraphed strike',
    });
  }
  if (staggerMult !== 1) {
    multItems.push({ label: 'Staggered!', amount: staggerMult, note: 'foe staggered by Parry' });
  }
  multItems.push(...tricks.multItems);

  const totalMult =
    surgeMult *
    rainbowBaseMult *
    activeEvoMult *
    holoMult *
    conditionalMult *
    enemyMult *
    setMult *
    parryMult *
    staggerMult;
  d._setMultiplier = enemyMult !== 0 ? totalMult / enemyMult : totalMult;

  const dmg = flat * totalMult;
  const hpBeforeSet = d.foeHp;
  const hit = dealDamage(d, dmg);
  emit(d, surgeMult > 1 ? 'surge_hit' : rainbowBoosted ? 'rainbow' : 'hit', hit, undefined, { slots: gearSet.slots });
  const primaryEventId = d.eventSeq;
  const primaryLineIdx = d._lines.length - 1;
  if (surgeMult > 1 && d.surge) {
    d.surge = { ...d.surge, sets: d.surge.sets + 1 };
    d.fightMetrics.surgeSets += 1;
  }
  if (!opts.auto) emitBoardWeapons(d, rewards, fx);
  if (opts.auto) {
    const line = d._lines[d._lines.length - 1];
    line.text = 'Echo Set';
    if (opts.echoSource) {
      line.source = opts.echoSource;
      const ev = d.events[d.events.length - 1];
      if (ev && ev.id === primaryEventId) ev.source = opts.echoSource;
    }
  } else {
    const collateral: NonNullable<RunState['log'][number]['set']>['collateral'] = {};
    for (const r of rewards) {
      if (matchedIds.has(r.cardId) || !r.effectType) continue;
      collateral[r.effectType] = (collateral[r.effectType] ?? 0) + (r.points ?? 0);
    }
    const matchedPts = rewards.filter(r => matchedIds.has(r.cardId)).reduce((sum, r) => sum + (r.points ?? 0), 0);
    const cardBase = BASE_RULES.cardBasePoints ?? 2;
    const baseCards = matched.length * cardBase;
    const cardBonus = Math.max(0, matchedPts - baseCards);
    const holoPts = holoInSet * (BASE_RULES.holoCardBonus ?? 4);
    const powerBonus = matched.reduce((sum, c) => sum + (c.bonusPoints ?? 0), 0);
    const chargeBonus = matched.reduce((sum, c) => sum + (c.charge ?? 0), 0);
    const cardBonusParts: string[] = [];
    if (holoPts > 0) cardBonusParts.push(`${holoInSet} Holo card${holoInSet === 1 ? '' : 's'} (+${holoPts})`);
    if (powerBonus > 0) {
      const cnt = matched.filter(c => (c.bonusPoints ?? 0) > 0).length;
      cardBonusParts.push(`${cnt} Power card${cnt === 1 ? '' : 's'} (+${powerBonus})`);
    }
    if (chargeBonus > 0) cardBonusParts.push(`charged cards (+${chargeBonus})`);
    if (cardBonus > holoPts + powerBonus + chargeBonus) {
      cardBonusParts.push(`extra card points (+${cardBonus - holoPts - powerBonus - chargeBonus})`);
    }
    d._logSet = {
      cards: matchedPts,
      cardCount: matched.length,
      baseCards,
      ...(cardBonus > 0 ? { cardBonus } : {}),
      ...(slotBonusTotal > 0 ? { slotBonus: slotBonusTotal } : {}),
      ...(cardBonusParts.length > 0 ? { cardBonusNote: cardBonusParts.join(', ') } : {}),
      baseDamageBeforeMult: Math.round(flat * 10) / 10,
      ...(synergyDamageTotal > 0 ? { synergyBonus: Math.round(synergyDamageTotal * 10) / 10 } : {}),
      ...(surgeMult !== 1 ? { surgeMultiplier: surgeMult } : {}),
      ...(holoMult !== 1 ? { holoMultiplier: Math.round(holoMult * 1000) / 1000 } : {}),
      ...(activeEvoMult !== 1 ? { activeEvoMultiplier: Math.round(activeEvoMult * 1000) / 1000 } : {}),
      collateral,
      flatBonus: Math.round((flat - rawPoints) * 10) / 10,
      ...(flatItems.length > 0 ? { flatItems } : {}),
      multiplier: totalMult,
      ...(multItems.length > 0 ? { multItems } : {}),
      rainbow: rainbowBoosted,
      extra: 0,
      hit,
      diffTraits: diffCount,
      graceUsed,
      sinceLastMs,
      combo: d.combo,
    };
    d.lastSetIgnition = {
      id: d.eventSeq,
      math: d._logSet,
      ...(parryRes.kind === 'parry' || parryRes.kind === 'perfect' ? { parryKind: parryRes.kind } : {}),
      ...(parryRes.wasStaggered ? { staggered: true } : {}),
      lethal: d.foeHp <= 0,
      isBossOrElite: !!(d.level.isBoss || d.level.isElite || d.level.branchOf),
      foeName: d.foeName,
    };
    d._setFold = {
      setCtx: d._setCtx,
      baseFlat: flat,
      totalMult,
      dealtSoFar: hit,
      hpBeforeSet,
      overkillCredited: hpBeforeSet > 0 && hit > hpBeforeSet ? hit - hpBeforeSet : 0,
      inAutoSet: false,
      primaryEventId,
      primaryLineIdx,
    };
  }
  if (hotStreak.mult > 1 || hotStreak.flat > 0) emit(d, 'hot_streak_hit', hotStreak.mult);
  resolveTwins(d, matched);
  holdCards(d, matched);
  afterSetGear(d, gearSet);
  springSnares(d, traps.sprung);

  // Bookkeeping & stats for defeat conditions and 200 Bounties (`fightMetrics`)
  d.matches += 1;
  d.setsThisWave += 1;
  d.fightMetrics.sets += 1;
  if (d.movesLeft !== null && !opts.auto) d.movesLeft -= 1;
  const s = d.roundStats;
  s.totalMatches += 1;
  s.currentStreak += 1;
  s.maxStreak = Math.max(s.maxStreak, s.currentStreak);
  s.matchTimes.push(sinceLastMs);
  s.consecutiveInvalidMatches = 0;
  d.lastMatchAtMs = d.elapsedMs;
  for (const c of matched) {
    s.shapesMatched.add(c.shape);
    s.colorsMatched.add(c.color);
    s.colorMatchCounts.set(c.color, (s.colorMatchCounts.get(c.color) ?? 0) + 1);
  }
  if (!graceUsed && rainbow) {
    s.allDifferentMatches += 1;
    d.fightMetrics.rainbows += 1;
  }
  if (sameColor && setColor) {
    s.allSameColorMatches += 1;
    d.colorSets[setColor] += 1;
    d.fightMetrics.sameColorSets += 1;
    d.fightMetrics.colorSets[setColor] += 1;
  }
  if (sameShape) {
    d.fightMetrics.sameShapeSets += 1;
    if (!graceUsed && setShape) {
      const prevCounts = d.shapeSets ?? { diamond: 0, oval: 0, squiggle: 0 };
      d.shapeSets = { ...prevCounts, [setShape]: prevCounts[setShape] + 1 };
    }
  }
  if (!opts.auto) {
    const prevStreak = d.shapeSetStreak ?? { diamond: 0, oval: 0, squiggle: 0 };
    const prevMax = d.maxShapeSetStreak ?? { diamond: 0, oval: 0, squiggle: 0 };
    const nextStreak: Record<Shape, number> = { diamond: 0, oval: 0, squiggle: 0 };
    if (!graceUsed && sameShape && setShape) {
      nextStreak[setShape] = prevStreak[setShape] + 1;
    }
    d.shapeSetStreak = nextStreak;
    d.maxShapeSetStreak = {
      diamond: Math.max(prevMax.diamond, nextStreak.diamond),
      oval: Math.max(prevMax.oval, nextStreak.oval),
      squiggle: Math.max(prevMax.squiggle, nextStreak.squiggle),
    };
  }
  if (!graceUsed && diffCount === 1) {
    d.fightMetrics.oneDiffSets += 1;
    if (diffAttrs.length === 1 && diffAttrs[0] === 'number') d.fightMetrics.numberOnlyDiffSets += 1;
  }
  if (!graceUsed && numberMode === 'diff' && d.attributes.includes('number')) {
    d.fightMetrics.numberTriadSets += 1;
  }
  if (!opts.auto && !graceUsed && sinceLastMs <= 4500) d.fightMetrics.quickSets += 1;
  if (!opts.auto && !graceUsed && sinceLastMs >= 6000) d.fightMetrics.patientSets += 1;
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

  if (graceUsed) {
    d.stats = { ...d.stats, graces: Math.max(0, d.stats.graces - 1) };
    s.gracesUsed += 1;
    d.fightMetrics.gracesSaved += 1;
    emit(d, 'grace');
  }

  // Destruction synergy from collateral/linked cards in resolveMatch
  const collateralCount = Math.max(0, cards.length - matched.length);
  if (collateralCount > 0) bumpSynergy(d, 'destruction', collateralCount);

  // Rewards (including dynamic Bounty Atlas `markedCardBonusCoins` across ALL Mark flavors)
  const markedBonusCoins = markedInSet > 0 ? markedInSet * (m.markedCardBonusCoins ?? 0) : 0;
  const rewardMoney = rewards.reduce((sum, r) => sum + (r.money ?? 0), 0);
  const money = rewardMoney + markedBonusCoins + (fx?.bonusCoins ?? 0) + purity.coins;
  addCoins(d, money);
  const xp = rewards.reduce((sum, r) => sum + (r.experience ?? 0), 0) + (fx?.bonusExperience ?? 0);
  addXp(d, xp);
  heal(d, rewards.reduce((sum, r) => sum + (r.healing ?? 0), 0) + (fx?.bonusHealing ?? 0));
  const baseHints = rewards.reduce((sum, r) => sum + (r.hint ?? 0), 0) + (fx?.bonusHints ?? 0);
  let bridgeHints = 0;
  let bridgeCoins = 0;
  if (d.features.has('coins') && money > 0 && !(fx && fx.bonusCoins > 0)) {
    for (const bw of rollBridges(d, 'onCoinGain')) {
      if (bw.bridgeEffect?.effect === 'gainHint') bridgeHints += bw.bridgeEffect.amount ?? 1;
    }
  }
  if (d.features.has('xp') && xp > 0 && !(fx && fx.bonusExperience > 0)) {
    for (const bw of rollBridges(d, 'onXPGain')) {
      if (bw.bridgeEffect?.effect === 'gainCoin') {
        const amt = bw.bridgeEffect.amount ?? 1;
        bridgeCoins += amt;
        addCoins(d, amt);
      }
    }
  }
  const hints = baseHints + bridgeHints;
  if (hints > 0 && d.features.has('hints')) {
    d.stats = { ...d.stats, hints: Math.min(d.stats.maxHints, d.stats.hints + hints) };
    bumpSynergy(d, 'hints', hints);
    emit(d, 'hint', hints);
    enqueue(d, 'hintGained');
  }
  if (fx?.bonusGraces && d.features.has('graces')) {
    d.stats = { ...d.stats, graces: Math.min(d.stats.maxGraces, d.stats.graces + fx.bonusGraces) };
    bumpSynergy(d, 'graces', fx.bonusGraces);
    enqueue(d, 'graceGained');
  }
  const connected = rewards.filter(r => r.effectType === 'connected').length;
  if (connected > 0) {
    d.fightMetrics.linksDestroyed += connected;
    bumpSynergy(d, 'links', connected);
    const connectedIds = new Set(rewards.filter(r => r.effectType === 'connected').map(r => r.cardId));
    const connSlots = d.board
      .map((c, i) => (connectedIds.has(c.id) ? i : -1))
      .filter(i => i >= 0);
    if (connSlots.length > 0) d._lastDestroyedLinkSlots = [...new Set([...matchedSlots, ...connSlots])];
  }
  const linkTimeBonus = connected * (d.stats.echoTimeBonusPerLink || 0);
  const timeGained = addTime(d, (fx?.bonusTime ?? 0) + (enemyResult.timeDelta ?? 0) + linkTimeBonus);
  if (bridgeHints > 0 && d.features.has('hints')) s.weaponEffectsTriggered.add('hint');
  if (bridgeCoins > 0 && d.features.has('coins')) s.weaponEffectsTriggered.add('coin');
  if (fx) {
    if (fx.explosiveCards.length) {
      s.weaponEffectsTriggered.add('explosion');
      d.explosionsTriggered += 1;
      d.fightMetrics.blasts += 1;
    }
    if (fx.laserCards.length) {
      s.weaponEffectsTriggered.add('laser');
      d.fightMetrics.lasers += 1;
      const laserHolo = fx.laserCards.find(c => c.holo);
      if (laserHolo) {
        const hSlot = d.board.findIndex(c => c.id === laserHolo.id);
        if (hSlot >= 0) {
          d._lastTriggerSlot = hSlot;
          d._lastDrainedHoloSlots = [hSlot];
          enqueue(d, 'laserHitHolo');
        }
      }
    }
    const support: [number, string][] = [
      [fx.bonusHealing, 'heal'], [fx.bonusHints, 'hint'], [fx.bonusTime, 'time'], [fx.bonusGraces, 'grace'],
      [fx.bonusCoins, 'coin'], [fx.bonusExperience, 'xp'], [fx.boardGrowth, 'growth'], [fx.autoMatchedSets.length, 'echo'],
    ];
    for (const [amount, kind] of support) if (amount > 0) s.weaponEffectsTriggered.add(kind);
    if (fx.autoMatchedSets.length > 0) {
      d.fightMetrics.echoes += fx.autoMatchedSets.length;
      if (fx.autoMatchedSets.length >= 2) d.fightMetrics.doubleEchoes += 1;
      bumpSynergy(d, 'echoes', fx.autoMatchedSets.length);
    }
    if (fx.ricochetCards.length) {
      s.weaponEffectsTriggered.add('ricochet');
      d.fightMetrics.ricochets += fx.ricochetCards.length;
      d.fightMetrics.maxRicochetChain = Math.max(d.fightMetrics.maxRicochetChain, fx.ricochetCards.length);
    }
    if (fx.fireCards.length && !m.suppressFire) {
      const replacing = new Set(d.replacing);
      const ids = new Set(fx.fireCards.map(c => c.id));
      const ignited = d.board.filter(c => ids.has(c.id) && !c.onFire && !replacing.has(c.id));
      if (ignited.length > 0) {
        s.weaponEffectsTriggered.add('fire');
        const ignitedIds = new Set(ignited.map(c => c.id));
        const stamp = d.elapsedMs + 1;
        if (d._setMultiplier !== 1) {
          const nextMults = { ...(d.burnMults ?? {}) };
          for (const c of ignited) nextMults[c.id] = d._setMultiplier;
          d.burnMults = nextMults;
        }
        d.board = d.board.map(c => (ignitedIds.has(c.id) ? { ...c, onFire: true, fireStartTime: stamp } : c));
        emit(d, 'fire', ignited.length, undefined, { slots: slotsOf(d, [...ignitedIds]) });
      }
    }
  }

  // Enemy board effects
  if (enemyResult.cardsToFlip.length) {
    const flip = new Set(enemyResult.cardsToFlip);
    d.board = d.board.map(c => (flip.has(c.id) ? { ...c, isFaceDown: false, wasOriginallyFaceDown: true } : c));
  }
  if (enemyResult.cardsToRemove.length) {
    const rm = new Set(enemyResult.cardsToRemove);
    const keep = new Set(cards.map(c => c.id));
    const keepMask = d.board.map(c => !rm.has(c.id) || keep.has(c.id));
    d.board = d.board.filter((_, i) => keepMask[i]);
    if (d.slotBonus) d.slotBonus = d.slotBonus.filter((_, i) => keepMask[i]);
    pruneConnections(d);
    syncLiveSynergy(d);
    emit(d, 'card_removed');
  }
  const growthFired = fx?.boardGrowth ?? 0;
  if (growthFired > 0) growBoard(d, growthFired);

  // Connector weapons
  if (d.stats.connectionChance > 0 && d._rng.next() * 100 < d.stats.connectionChance) {
    const positions = matched.map(mc => d.board.findIndex(bc => bc.id === mc.id)).filter(p => p >= 0);
    const pair = selectPositionsToConnect(positions, d.connections);
    if (pair) {
      const before = d.connections.length;
      addConnection(d, pair[0], pair[1]);
      if (d.stats.bonusConnectionChance > 0 && d._rng.next() * 100 < d.stats.bonusConnectionChance) addRandomConnections(d, 1);
      emit(d, 'link', d.connections.length - before, undefined, { slots: newLinkSlots(d, before) });
    }
  }

  // Understudy Shaded Double: left weapon fires twice on manual Sets during Shading
  if (!opts.auto && shadingActive && m.understudyDoubleLeftInShading) {
    refireLeftWeapon(d, 1);
  }

  if (!opts.auto) noteGrowth(d, { on: 'set', cards: matched, slots: gearSet.slots, rainbow, hinted, sinceLastMs });

  // Rule triggers (resolved by drain at the end of the action)
  if (fx) fireBoardWeapons(d, { ...fx, boardGrowth: growthFired });
  if (bridgeHints > 0 && d.features.has('hints') && !(fx && fx.bonusHints > 0)) {
    weaponFired(d, 'hint', { do: 'hint', amount: bridgeHints });
  }
  if (bridgeCoins > 0 && d.features.has('coins') && !(fx && fx.bonusCoins > 0)) {
    weaponFired(d, 'coin', { do: 'coins', amount: bridgeCoins });
  }
  if (linkTimeBonus > 0 && timeGained > 0 && !(fx && fx.bonusTime > 0)) {
    weaponFired(d, 'time', { do: 'time', seconds: linkTimeBonus });
  }
  enqueue(d, 'set');
  if (opts.isEcho) {
    d.roundStats.weaponEffectsTriggered.add('echo');
    enqueue(d, 'echoSet');
    enqueue(d, 'weapon', 'echo');
    if (opts.echoSource?.startsWith('weapon:')) {
      const wid = opts.echoSource.slice(7);
      d._turnWeaponsTriggered.add(wid);
      enqueue(d, 'weaponProc', undefined, undefined, { weaponId: wid });
    }
  } else if (!opts.auto) {
    enqueue(d, 'manualSet');
  }
  if (!opts.isEcho && fx?.autoMatchedSets?.length) {
    for (let i = 0; i < fx.autoMatchedSets.length; i++) enqueue(d, 'echoSet');
  }
  if (inSingleRow) enqueue(d, 'rowSet');
  if (rainbow) enqueue(d, 'rainbow');
  if (bonusCards > 0) enqueue(d, 'bonusCardMatched');
  if (holoInSet > 0) enqueue(d, 'holoMatched');
  if (markedInSet > 0) enqueue(d, 'markedMatched');
  if (graceUsed) enqueue(d, 'graceUsed');
  for (let i = 0; i < connected; i++) enqueue(d, 'linkDestroyed');
  resetIdleRules(d);

  afterSetPassives(d, matched, rainbow, !!opts.auto);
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
    purityChain: purity.chain,
    baseDamage: flat,
    totalDamage: hit,
    combinedMultiplier: totalMult,
    cardsDestroyedInSet: cards.length,
    sinceLastMs,
    combo: d.combo,
    cleanStreak: d.cleanStreak,
    graceUsed,
    hinted,
    surgeSet: surgeMult > 1,
    parryKind: parryRes.kind,
    wasStaggered: parryRes.wasStaggered,
    tricksPaid: d._turnTricksPaid,
    boardLength: boardLengthSnap,
    activeLinks: activeLinksSnap,
    linkedSlotSet: linkedSlotSetSnap,
    slotBonuses: slotBonusSnap,
    cardsBurnedInSet: d._turnCardsBurned,
    holoOnBoard: holoOnBoardSnap,
    hearts: heartsSnap,
    maxHearts: maxHeartsSnap,
    hints: hintsSnap,
    graces: gracesSnap,
    bounty: bountyBeforeMatch,
  };
};

const replaceCards = (d: Draft, ids: Set<string>, ended: boolean): number[] => {
  const indices: number[] = [];
  const broken: number[] = [];
  const stickyBrokenSlots: number[] = [];
  const paidSet = new Set(d.paidPinataIds ?? []);
  const m = mods(d);
  const snowHoloCrack = Boolean(m.stickyProtectsSnowball);
  const resetThorn =
    d.elapsedMs + TRICK_RULES.thornMs + TRICK_RULES.thornMsPerExtraTrait * Math.max(0, d.attributes.length - 3);
  d.board = d.board.map((c, i) => {
    if (!ids.has(c.id)) return c;
    if (isCardSticky(c)) {
      if ((c.health ?? 1) > 1) {
        const nextHp = (c.health ?? 1) - 1;
        if (nextHp <= 1) {
          return {
            ...c,
            health: undefined,
            wasSticky: true,
            ...(c.tar === 1 ? { tar: 2 as const } : {}),
            ...(c.stay ? { stay: false } : {}),
            selected: false,
            ...(snowHoloCrack ? { holo: true } : {}),
            ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
          };
        }
        return {
          ...c,
          health: nextHp,
          ...(c.stay ? { stay: false } : {}),
          selected: false,
          ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
        };
      }
      return {
        ...c,
        stay: false,
        wasSticky: true,
        selected: false,
        ...(snowHoloCrack ? { holo: true } : {}),
        ...(c.thornAt !== undefined ? { thornAt: resetThorn } : {}),
      };
    }
    const cracked = isCardCrackedSticky(c);
    const hasBounty = (c.bounty ?? 0) > 0;
    if (cracked) {
      broken.push(i);
      stickyBrokenSlots.push(i);
    } else if (hasBounty) {
      broken.push(i);
    }
    indices.push(i);
    return c;
  });
  returnToDeck(d, indices.map(i => d.board[i]));
  for (const i of broken) {
    const c = d.board[i];
    d.roundStats.tripleCardsCleared += 1;
    if (ended) continue;
    d._lastTriggerSlot = i;
    enqueue(d, 'cardBroken');
    if (c.bounty) {
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
      if (paidSet.has(c.id)) {
        emit(d, 'pinata_break', undefined, undefined, { slots: [i] });
      } else {
        d.fightMetrics.pinatasBroken += 1;
        emit(d, 'pinata_break', dealDamage(d, c.bounty * d._setMultiplier * foeMultiplier(d)), undefined, { slots: [i] });
      }
    }
    if (c.isWild && m.wildsArriveSticky) {
      addCoins(d, m.wildsArriveSticky.crackCoins);
    }
  }
  if (!ended && stickyBrokenSlots.length > 0) {
    d.fightMetrics.stickyBroken += stickyBrokenSlots.length;
    bumpSynergy(d, 'sticky', stickyBrokenSlots.length);
    for (let k = 0; k < stickyBrokenSlots.length; k++) enqueue(d, 'stickyBroken');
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
  return indices;
};

const plantSet = (d: Draft, indices: number[]) => {
  const plain = indices.filter(i => {
    const c = d.board[i];
    return !!c && isSelectable(c) && !c.isWild && !c.twinOf && !c.decoyOf && !d.replacing.includes(c.id);
  });
  if (plain.length < 3) return;
  const [a, b, c] = plain.slice(0, 3).map(i => d.board[i]);
  let third = c;
  for (const attribute of d.attributes) {
    const va = attribute === 'background' ? a.background ?? 'white' : a[attribute];
    const vb = attribute === 'background' ? b.background ?? 'white' : b[attribute];
    const value = va === vb ? va : (ATTRIBUTE_VALUES[attribute] as readonly (string | number)[]).find(v => v !== va && v !== vb)!;
    third = { ...third, [attribute]: value } as Card;
  }
  updateCards(d, [plain[2]], () => third);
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
  graceGain: 'grace',
  xpGain: 'xp',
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

/** Re-fire Understudy's left neighbor weapon (`refireLeftWeapon` / `understudyDoubleLeftInShading`). */
const refireLeftWeapon = (d: Draft, times: number): boolean => {
  if (times <= 0) return false;
  const usIdx = d.weapons.findIndex(w => w.id === UNDERSTUDY_ID);
  if (usIdx <= 0) return false;
  const left = d.weapons[usIdx - 1];
  if (!left || left.id === UNDERSTUDY_ID) return false;
  let firedAny = false;
  const trigKind = left.specialEffect ? WEAPON_TRIGGER[left.specialEffect] : undefined;
  for (let t = 0; t < times; t++) {
    if (trigKind) {
      applyEffect(d, { do: 'trigger', kind: trigKind }, left.name, left.id);
      firedAny = true;
    } else {
      const adv = left as AdventureWeapon;
      const firstRule = adv.rules?.[0];
      if (firstRule?.effects?.length) {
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
  // Unified Echo suppression / banking (Ice Block Frozen Echo Bank, Temporal Rift Echo Bank, suppressNextEcho)
  if (!opts.bypassBank) {
    if (m.suppressEchoesWhileFrozen && d.board.some((c, i) => touchable(d, i) && (c.frozen ?? 0) > 0)) {
      const nextBank = Math.min(m.suppressEchoesWhileFrozen.maxBank, (d.bankedEchoes ?? 0) + 1);
      d.bankedEchoes = nextBank;
      d.evoCounters = { ...(d.evoCounters ?? {}), bankedEchoes: nextBank };
      emit(d, 'rule', nextBank, 'Echo Frozen!');
      return false;
    }
    const suppressCap = m.suppressEchoBankCount ?? (d.ruleState.__suppressNextEcho?.fired ? (d.ruleState.__suppressNextEcho.matchCount ?? 1) : 0);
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

    // Full-Trigger Parity: roll board weapons for this Echo Set (with skipEchoRoll: true so recursion stays bounded)
    const resolved = resolveMatch({
      board: availableBoard,
      selected: set,
      playerStats: { ...d.stats, echoChance: 0 },
      weapons: d.weapons,
      activeAttributes: d.attributes,
      connections: d.connections,
      graceUsed: false,
      rng: d._weaponRng.next,
      procAccum: d.procAccum ?? {},
      skipEchoRoll: true,
    });
    if (resolved.weaponEffects.nextProcAccum) {
      d.procAccum = resolved.weaponEffects.nextProcAccum;
    }

    const echoFx = { ...resolved.weaponEffects, fireCards: [...resolved.weaponEffects.fireCards] };

    // Cascade Core (`onEcho → fireCard`): roll directly inside canonical autoSet BEFORE Vent the Core!
    if (d.weapons.some(w => w.specialEffect === 'bridge')) {
      const busyIds = new Set<string>([
        ...d.replacing,
        ...resolved.cards.map(c => c.id),
        ...echoFx.fireCards.map(c => c.id),
      ]);
      const candidates = d.board.filter(c => !c.onFire && !busyIds.has(c.id));
      for (const b of rollBridgeEffects('onEcho', d.weapons, d._weaponRng.next)) {
        if (b.effect === 'fireCard') {
          const count = b.amount ?? 1;
          for (let i = 0; i < count && candidates.length > 0; i++) {
            const pickIdx = Math.floor(d._weaponRng.next() * candidates.length);
            const [picked] = candidates.splice(pickIdx, 1);
            busyIds.add(picked.id);
            echoFx.fireCards.push(picked);
          }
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

    const allCards = resolved.cards;
    const allRewards = resolved.rewards;
    d._turnCardsDestroyed += allCards.length;
    emit(d, 'echo', undefined, String(set.length), { slots: setSlots });
    const echoTel = applyMatch(d, allCards, allRewards, echoFx, {
      auto: true,
      isEcho: true,
      noRiftRetrigger: opts.noRiftRetrigger,
      echoSource: opts.source,
    });

    const ids = new Set(allCards.map(c => c.id));
    d.replacing = d.replacing.filter(id => !ids.has(id));
    const indices = replaceCards(d, ids, false);
    if (indices.length) refill(d, indices, { scope: 'echo_slots' });

    // Echo Parity: first Echo Set per manual turn advances charging weapon evolutions (powers Buddy Gem without chained multi-evo spikes!)
    if (d._echoesThisAction <= 1) {
      evaluateWeaponEvolutionsOnSet(d, echoTel);
    }

    // Temporal Rift (`onTimeGain → triggerEcho`) bridge on Echo Sets, strictly bounded by depth < 2 and noRiftRetrigger
    if (
      !opts.noRiftRetrigger &&
      echoFx.timeGainTriggered &&
      d.status === 'playing' &&
      d._echoDepth < 2 &&
      d.weapons.some(w => w.specialEffect === 'bridge')
    ) {
      for (const b of rollBridgeEffects('onTimeGain', d.weapons, d._weaponRng.next)) {
        if (b.effect === 'triggerEcho') {
          autoSet(d, { source: 'weapon:temporal-rift', priority: mods(d).echoPriority, noRiftRetrigger: true });
        }
      }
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
      .slice(0, remainingBudget);
    if (primarySlots.length === 0) return 0;
  }

  const visited = new Set<number>(primarySlots);
  const linked: number[] = [];
  const triggeredLinkSlots: number[] = [];
  if (d.connections.length) {
    const traversed = new Set<number>();
    for (const idx of primarySlots) {
      if (traversed.has(idx)) continue;
      for (const p of getLinkedDestructionPositions(d.connections, idx, traversed)) {
        if (visited.has(p) || p < 0 || p >= d.board.length || !touchable(d, p) || isCardSticky(d.board[p])) continue;
        visited.add(p);
        linked.push(p);
        triggeredLinkSlots.push(idx, p);
        const conn = d.connections.find(
          c => (c.positionA === idx && c.positionB === p) || (c.positionA === p && c.positionB === idx)
        );
        if (conn) recordDestroyedLink(d, conn);
      }
    }
  }

  const burned = [...primarySlots, ...linked];
  const burnedCards = burned
    .map(i => ({ slot: i, card: d.board[i] }))
    .filter((x): x is { slot: number; card: Card } => Boolean(x.card));
  const burnedCount = burnedCards.length;
  if (burnedCount === 0) return 0;

  d._lastBurnedSlots = burned;
  const fallbackPrimaryMult = d.burnMults?.[d.board[primarySlots[0]]?.id] ?? 1;
  const m = mods(d);
  const burnPerCard = 2 + (d.stats.burnDamage ?? 0) + (m.burnBonusDamage ?? 0) + (d.fightScaling?.burnDamageBonus ?? 0);
  const burnScale = Math.max(0.1, 1 + (m.burnDamageScale ?? 0));
  const rawBurn = burnedCards.reduce((sum, { card }) => {
    const cMult = d.burnMults?.[card.id] ?? fallbackPrimaryMult;
    return sum + burnPerCard * burnScale * cMult;
  }, 0);
  emit(d, 'hit', dealDamage(d, rawBurn * foeMultiplier(d)), 'Burn', {
    slots: burned,
    cards: burnedCards.map(x => x.card),
  });

  // 10% chance per primary burning card that fire jumps to an adjacent untouched card (before recycling)
  const burnedSet = new Set(burned);
  const jumpTargets: number[] = [];
  const jumpMults: Record<string, number> = {};
  if (!m.suppressFire) {
    for (const idx of primarySlots) {
      if (d._rng.next() < 0.1) {
        const pMult = d.burnMults?.[d.board[idx]?.id] ?? 1;
        const adj = getAdjacentIndices(idx, d.board.length).filter(
          i => d.board[i] && touchable(d, i) && !d.board[i].onFire && !burnedSet.has(i) && !jumpTargets.includes(i)
        );
        if (adj.length) {
          const t = d._rng.pick(adj);
          jumpTargets.push(t);
          if (pMult !== 1) jumpMults[d.board[t].id] = pMult;
        }
      }
    }
  }
  if (jumpTargets.length > 0) {
    if (Object.keys(jumpMults).length > 0) {
      d.burnMults = { ...(d.burnMults ?? {}), ...jumpMults };
    }
    updateCards(d, jumpTargets, c => ({ ...c, onFire: true, fireStartTime: d.elapsedMs + 1 }));
    emit(d, 'fire', jumpTargets.length, undefined, { slots: jumpTargets });
  }

  const paidPinatas = new Set(d.paidPinataIds ?? []);
  let brokenCount = 0;
  let stickyBurnedCount = 0;
  for (const { slot, card: c } of burnedCards) {
    const stickyOrCracked = isCardStickyOrCracked(c);
    if (stickyOrCracked) {
      stickyBurnedCount += 1;
      d.roundStats.tripleCardsCleared += 1;
      brokenCount += 1;
    }
    if (c.bounty && !paidPinatas.has(c.id)) {
      if (!stickyOrCracked) {
        d.roundStats.tripleCardsCleared += 1;
        brokenCount += 1;
      }
      const bMult = d.burnMults?.[c.id] ?? fallbackPrimaryMult;
      d.fightMetrics.pinatasBroken += 1;
      notifyEvoEvent(d, { on: 'resource', action: 'pinata_broken' });
      emit(d, 'pinata_break', dealDamage(d, c.bounty * bMult * foeMultiplier(d)), undefined, { slots: [slot] });
    }
  }
  if (d.burnMults && Object.keys(d.burnMults).length > 0) {
    const burnedIds = new Set(burnedCards.map(x => x.card.id));
    const nextMults: Record<string, number> = {};
    for (const [k, v] of Object.entries(d.burnMults)) {
      if (!burnedIds.has(k)) nextMults[k] = v;
    }
    d.burnMults = nextMults;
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
  if (linked.length > 0) {
    d._lastDestroyedLinkSlots = [...new Set(triggeredLinkSlots)];
    d.fightMetrics.linksDestroyed += linked.length;
    bumpSynergy(d, 'links', linked.length);
  }
  if (stickyBurnedCount > 0) {
    d.fightMetrics.stickyBroken += stickyBurnedCount;
    bumpSynergy(d, 'sticky', stickyBurnedCount);
    for (let k = 0; k < stickyBurnedCount; k++) {
      enqueue(d, 'stickyBurned');
      enqueue(d, 'stickyBroken');
    }
  }
  for (let k = 0; k < brokenCount; k++) enqueue(d, 'cardBroken');
  for (let k = 0; k < burnedCount; k++) {
    for (const bw of rollBridges(d, 'onDestruction')) {
      if (bw.bridgeEffect?.effect === 'heal') {
        if (heal(d, bw.bridgeEffect.amount ?? 1)) enqueue(d, 'weapon', 'heal');
      }
    }
  }
  for (let k = 0; k < primarySlots.length; k++) enqueue(d, 'cardBurned');
  linked.forEach(() => enqueue(d, 'linkDestroyed'));
  return burnedCount;
};

const HOOKS: FightHooks = {
  autoSet,
  burnPending: burnPendingCards,
  applyEffect,
  endEvolution,
  refireLeftWeapon,
};

// ─── Setup ──────────────────────────────────────────────────────────────────

export interface RunOverrides extends LoadoutOptions {
  /** Override starting hearts (e.g. carry HP across floors in Starfall Summit) */
  startingHearts?: number;
  /** Lab-only override: omit each active Evolution's bespoke rules/modifiers (keeps universal chassis) */
  blankEvolutionRules?: boolean;
  /** Enable 2P Co-Op combat rules (Golden Cage at 0 hearts & co-op sync actions; default false) */
  isCoop?: boolean;
}

export interface CreateRunOptions {
  seed: number;
  /** Replace the level's accumulated features (dev tools & tests) */
  features?: Set<FeatureFlag>;
  /** Optional overrides used by Starfall Summit runs without affecting Adventure Mode */
  overrides?: RunOverrides;
  /** Optional run-level relief / Tailwind / Cauldron Wager modifiers ([GP-10] / [GP-16]) */
  relief?: RunReliefOptions;
  /** Opt-in lab telemetry: count firings & zero-op firings per rule key (zero overhead when omitted) */
  trackRuleFirings?: boolean;
}

export const createRun = (level: LevelDef, save: AdventureSave, opts: CreateRunOptions): RunState => {
  const fighter = save.selectedFighter;
  const rng = createRng(opts.seed);
  const foeRng = createRng((opts.seed ^ 0x2545f491) >>> 0);
  const ov = opts.overrides;
  const relief = opts.relief;
  const loadout = startingLoadout(level, save, opts.features, () => rng.next(), ov);
  const features = loadout.features;
  const gear = features.has('gear');
  const { stats, weapons, maxHearts: rawMaxHearts, timer: rawTimer, bonusDamagePerMatch, coinBonusPercent } = loadout;
  const maxHearts =
    rawMaxHearts !== null ? Math.max(1, rawMaxHearts + (relief?.extraHearts ?? 0)) : null;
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
  const attributes = level.rules.attributes;
  const baseSize = level.rules.boardSize ?? getBoardSizeForAttributes(attributes.length);
  const desiredBoardSize = Math.max(baseSize, gear ? baseSize + (stats.fieldSize - DEFAULT_PLAYER_STATS.fieldSize) : baseSize);
  const boardSize = Math.min(MAX_BOARD, desiredBoardSize);
  const boardOverflow = Math.max(0, desiredBoardSize - MAX_BOARD);
  const first = createFoe(level.foes[0], foeRng.next);
  const baseMoves = level.rules.moves !== undefined ? level.rules.moves : null;
  const startingMoves =
    baseMoves !== null && rawTimer === null && relief?.timerScale && relief.timerScale !== 1
      ? Math.max(3, Math.round(baseMoves * relief.timerScale))
      : baseMoves;
  const reliefHpScale = relief?.foeHpScale ?? 1;
  const firstFoeHp = scaledFoeHp(level.foes[0].hp, reliefHpScale);
  const totalFoeHp = level.foes.reduce((sum, f) => sum + scaledFoeHp(f.hp, reliefHpScale), 0);
  const initialSynergy = createInitialSynergyCounters(boardSize);
  initialSynergy.hints = features.has('hints') ? stats.hints : 0;
  initialSynergy.graces = features.has('graces') ? stats.graces : 0;
  const startingExtraHearts = features.has('hearts') && maxHearts !== null ? Math.max(0, maxHearts - 3) : 0;
  initialSynergy.vitality = startingExtraHearts;
  initialSynergy.max_hearts = startingExtraHearts;
  const initialMetrics = createInitialFightMetrics(boardSize);
  initialMetrics.synergy = { ...initialSynergy };
  initialMetrics.synergyPeak = { ...initialSynergy };

  const state: RunState = {
    level,
    fighter,
    features,
    rng: rng.state,
    foeRng: foeRng.state,
    weaponRng: (opts.seed ^ 0x5bd1e995) >>> 0,
    attributes,
    deck: rng.shuffle(buildDeck(level)).map(toDeckCard),
    board: [],
    connections: [],
    slotBonus: Array(boardSize).fill(0),
    refillBias: null,
    fightScaling: {},
    boardWipes: 0,
    wipesCancelled: 0,
    pendingWipeCancels: 0,
    bankedEchoes: 0,
    suppressedEchoIgnitionsLeft: 0,
    bankedSouls: 0,
    nextParryWindowBonusPct: 0,
    tightropeStreak: 0,
    evoCounters: {},
    destroyedLinksHistory: [],
    minBoardSizeReached: boardSize,
    coinsEarnedThisFight: 0,
    coinsSpentThisFight: 0,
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
    ...(ov?.blankEvolutionRules ? { blankEvolutionRules: true } : {}),
    ...(ov?.isCoop ? { isCoop: true, caged: false } : {}),
    ...(opts.trackRuleFirings ? { ruleFirings: {}, ruleZeroOps: {} } : {}),
    sacrificeCooldownMs: 0,
    sacrificeUsedThisWave: false,
    mistakeRewardUsedThisSet: false,
    ...(relief ? { relief } : {}),
    ...(relief?.tailwindActive ? { tailwindActive: true } : {}),
    ...(relief?.cauldronWager
      ? { cauldronWager: typeof relief.cauldronWager === 'number' ? relief.cauldronWager : 1 }
      : {}),
    growthMemo: { lastSetColor: null, lastHintAtMs: -1, plantSet: false },
    elapsedMs: 0,
    lastMatchAtMs: 0,
    replacing: [],
    paidPinataIds: [],
    burnMults: {},
    hintUsedThisSet: false,
    bonusCombo: 0,
    coins: 0,
    xp: 0,
    xpLevel: 0,
    pickOptions: [],
    pendingPicks: 0,
    status: 'playing',
    endReason: null,
    challengeMet: false,
    roundStats: createInitialRoundStats(totalFoeHp, stats.hints, stats.graces),
    events: [],
    eventSeq: 0,
    log: [],
    bonusDamagePerMatch,
    coinBonusPercent,
    shopOptions: [],
    rerolls: 0,
    armory: save.armory,
    weaponBuilds: ov?.weaponBuilds ?? weaponBuilds(save),
    passives: gear ? loadout.passives : [],
    passive: restingPassiveState(),
    skillNodes: gear ? loadout.skillNodes : [],
    ruleState: {},
    doubleNext: 0,
    nextSetMultiplier: 1,
    frozenMs: 0,
    simplified: null,
    surge: level.rules.shadingSurge ? initialSurge() : null,
    combo: 0,
    maxCombo: 0,
    setsThisWave: 0,
    freeMistakesLeft: gear ? loadout.modifiers.freeMistakes ?? 0 : 0,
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
    evolutionLabTier: loadout.evolutionLabTier,
    forgedEvolutions: [],
    timeBombIds: [],
    hazardRefills: { timeBombs: 0, snares: 0 },
    colorSets: { red: 0, green: 0, purple: 0 },
    shapeSets: { diamond: 0, oval: 0, squiggle: 0 },
    shapeSetStreak: { diamond: 0, oval: 0, squiggle: 0 },
    maxShapeSetStreak: { diamond: 0, oval: 0, squiggle: 0 },
    trapsDefused: 0,
    trapsSprung: 0,
    explosionsTriggered: 0,
    bonusCardsMatched: 0,
    levelUpsTaken: 0,
    shopBuys: 0,
    fightMetrics: initialMetrics,
    parry: initParryState(level, level.foes[0], relief?.parryWindupScale ?? 1),
    parriesLanded: 0,
    perfectParriesLanded: 0,
    lastSetIgnition: null,
  };

  const d = begin(state, HOOKS);
  refreshSources(d);
  initPassives(d);
  const varied = deckCopies(level) > 1;
  for (let attempt = 0; attempt < 30; attempt++) {
    d.deck.push(...d.board.map(toDeckCard));
    d.deck = d._rng.shuffle(d.deck);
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
  d.events = [];
  d._lines = [];
  syncLiveSynergy(d);
  if (boardOverflow > 0) empowerBoard(d, boardOverflow);
  startFoe(d);
  placeOpeningTraps(d);
  if (d.stats.startingConnections > 0) addRandomConnections(d, d.stats.startingConnections);
  seedGrowth(d);
  enqueue(d, 'fightStart');
  enqueue(d, 'waveStart');
  drain(d);
  // Initialize per-weapon evolution trackers AFTER opening setup/fightStart/waveStart drain
  // so Turn-0 starting links, board growth, or graces never auto-progress or auto-ignite evolutions.
  d.weaponEvolutions = initWeaponEvolutions(
    d.weapons,
    d.equippedEvolutions,
    d.unlockedWeaponEvolutions,
    d.synergy,
    d.features.has('evolutions')
  );
  syncGear(d);
  syncStats(d);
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

const fmtBadgeNum = (n: number): string => {
  const r = Math.round(n * 10) / 10;
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
};

const resolveLineSource = (d: Draft, key?: string): { label?: string; sourceRef?: string; weaponId?: string } => {
  if (!key) return {};
  const base = key.split('#')[0];
  if (base.startsWith('node:')) return { label: getSkillNode(base.slice(5))?.name ?? base, sourceRef: base };
  if (base.startsWith('evo:')) {
    const evo = getWeaponEvolution(base.slice(4));
    return { label: evo?.name ?? base, sourceRef: base, ...(evo?.weaponId ? { weaponId: evo.weaponId } : {}) };
  }
  if (base.startsWith('passive:')) {
    const pid = base.slice(8) as PassiveId;
    return { label: PASSIVES[pid]?.name ?? base, sourceRef: base };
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
  const collTypes: [keyof typeof math.collateral, RunEventType][] = [
    ['explosion', 'blast'],
    ['laser', 'laser'],
    ['ricochet', 'ricochet'],
    ['connected', 'link'],
  ];
  for (const [k, evType] of collTypes) {
    const amt = math.collateral[k] ?? 0;
    if (amt <= 0) continue;
    const owner = ownerOfEvent(evType, undefined, held);
    if (owner) dmgByWeapon.set(owner, (dmgByWeapon.get(owner) ?? 0) + amt);
  }

  const FOLLOW_UP_DMG = new Set<RunEventType>([
    'hit', 'blast', 'laser', 'ricochet', 'pinata_break', 'board_wipe', 'links_snapped',
  ]);
  let skippedPrimarySetHit = false;
  for (const line of d._lines) {
    const isPrimary = !skippedPrimarySetHit && (line.type === 'hit' && !line.text || line.type === 'rainbow' || line.type === 'surge_hit');
    if (isPrimary) {
      skippedPrimarySetHit = true;
      continue;
    }
    const src = resolveLineSource(d, line.source);
    const owner = src.weaponId ?? ownerOfEvent(line.type, line.text, held) ?? undefined;
    const amt = line.amount ?? 0;

    if (FOLLOW_UP_DMG.has(line.type) && amt > 0) {
      const label = src.label ?? line.text ?? (line.type === 'pinata_break' ? 'Piñata' : 'Bonus hit');
      followUps.push({ label, amount: Math.round(amt * 10) / 10, ...(src.sourceRef ? { sourceRef: src.sourceRef } : owner ? { sourceRef: `weapon:${owner}` } : {}) });
      if (owner) dmgByWeapon.set(owner, (dmgByWeapon.get(owner) ?? 0) + amt);
      continue;
    }

    if (!owner || fxByWeapon.has(owner)) continue;
    if (line.type === 'fire' && amt > 0) fxByWeapon.set(owner, `🔥${Math.round(amt)}`);
    else if (line.type === 'heal' && amt > 0) fxByWeapon.set(owner, `+${Math.round(amt)}♥`);
    else if (line.type === 'coins' && amt > 0) fxByWeapon.set(owner, `+${Math.round(amt)}¢`);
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

/** Defensive Grace Save ([GP-04]). */
const applyGraceSave = (d: Draft, cards: Card[]) => {
  const picked = cards.slice(0, 3).map(c => d.board.find(b => b.id === c.id) ?? c);
  d.replacing = [...new Set([...d.replacing, ...picked.map(c => c.id)])];
  d.purityChain = 0;
  d.lastDiffCount = 0;
  d.combo = 0;
  d.bonusCombo = 0;
  d.cleanStreak = 0;
  d.shapeSetStreak = { diamond: 0, oval: 0, squiggle: 0 };
  d.passive.hotStreak = false;
  d.hintUsedThisSet = false;
  d.roundStats.currentStreak = 0;
  d.stats = { ...d.stats, graces: Math.max(0, d.stats.graces - 1) };
  d.roundStats.gracesUsed += 1;
  d.fightMetrics.gracesSaved += 1;
  bumpSynergy(d, 'graces', 1);
  syncLiveSynergy(d);
  emit(d, 'grace');
  enqueue(d, 'graceUsed');
  notifyEvoEvent(d, { on: 'resource', action: 'grace_save' });
};

// ─── Reducer ────────────────────────────────────────────────────────────────

export const runReducer = (state: RunState, action: RunAction): RunState => {
  if (action.type === 'CLEAR_EVENTS') {
    return { ...state, events: state.events.filter(e => e.id > action.upTo) };
  }
  const ended = state.status === 'won' || state.status === 'lost';
  if (ended && action.type !== 'REPLACE') return state;

  const d = begin(state, HOOKS);
  let loggedAction: RunAction = action;

  switch (action.type) {
    case 'MATCH': {
      if (d.status !== 'playing' || d.caged) return state;
      const before = d.totalDamage;
      const isGraceSave =
        Boolean(action.graceUsed) || Boolean(action.rewards?.some(r => r.effectType === 'grace'));
      if (isGraceSave) {
        loggedAction = { type: 'GRACE_SAVE', cards: action.cards };
        applyGraceSave(d, action.cards);
        drain(d);
        d.biggestHit = Math.max(d.biggestHit, d.totalDamage - before);
        break;
      }
      let matchCards = action.cards;
      let matchRewards = action.rewards;
      let matchEffects = action.effects;
      const runEngineWeapons = Boolean(action.resolveWeapons || !matchRewards);
      if (runEngineWeapons) {
        const resolved = resolveMatch({
          board: d.board,
          selected: action.cards.slice(0, 3),
          // Adventure runs full-trigger-parity Echoes directly via `autoSet` below
          playerStats: { ...d.stats, echoChance: 0 },
          weapons: d.weapons,
          activeAttributes: d.attributes,
          connections: d.connections,
          graceUsed: false,
          rng: d._weaponRng.next,
          procAccum: d.procAccum ?? {},
          skipEchoRoll: true,
        });
        matchCards = resolved.cards;
        matchRewards = resolved.rewards;
        matchEffects = resolved.weaponEffects;
      }
      if (matchEffects?.nextProcAccum) {
        d.procAccum = matchEffects.nextProcAccum;
      }
      d._turnCardsDestroyed = matchCards.length;
      d._turnCardsBurned = 0;
      d._turnTricksPaid = new Set();
      const setTel = applyMatch(d, matchCards, matchRewards ?? [], matchEffects, { hinted: action.hinted });
      drain(d);

      // Adventure full-trigger-parity Echo roll (ALWAYS runs in both live UI and headless whenever no legacy autoMatchedSets were provided)
      if (d.status === 'playing' && !(matchEffects?.autoMatchedSets?.length)) {
        const echoMods = mods(d);
        let anyEchoFired = false;
        let effEchoChance = (d.stats.echoChance ?? 0) + (d.fightScaling?.echoChanceBonus ?? 0);
        if (echoMods.evoLocalEchoChancePerStack) {
          const stacks = d.evoCounters?.feedbackEchoes ?? 0;
          effEchoChance += Math.min(
            echoMods.evoLocalEchoChancePerStack.maxPct,
            stacks * echoMods.evoLocalEchoChancePerStack.pctPerEcho
          );
        }
        effEchoChance = Math.min(100, Math.max(0, effEchoChance));
        if (effEchoChance > 0 && d._weaponRng.next() * 100 < effEchoChance) {
          const fired = autoSet(d, { source: 'weapon:echo-stone', priority: echoMods.echoPriority });
          if (fired) {
            anyEchoFired = true;
            // Chain Reaction follow-up Echo (works identically in live UI and headless!)
            if ((d.stats.chainReactionChance ?? 0) > 0 && d._weaponRng.next() * 100 < d.stats.chainReactionChance) {
              if (autoSet(d, { source: 'weapon:chain-reaction', priority: echoMods.echoPriority })) {
                anyEchoFired = true;
              }
            }
          }
        }
        // Temporal Rift (`onTimeGain → triggerEcho`) bridge
        if (matchEffects?.timeGainTriggered && d.status === 'playing' && d.weapons.some(w => w.specialEffect === 'bridge')) {
          for (const b of rollBridgeEffects('onTimeGain', d.weapons, d._weaponRng.next)) {
            if (b.effect === 'triggerEcho') {
              if (autoSet(d, { source: 'weapon:temporal-rift', priority: echoMods.echoPriority, noRiftRetrigger: true })) {
                anyEchoFired = true;
              }
            }
          }
        }
        if (anyEchoFired) drain(d);
      }

      // Finalize exact Set-turn metrics AFTER synchronous folds, weapon procs, Echoes & burn waves, then evaluate per-weapon evolutions!
      setTel.baseDamage = d._setFold?.baseFlat ?? setTel.baseDamage;
      setTel.totalDamage = Math.max(0, Math.round(d.totalDamage - before));
      setTel.cardsDestroyedInSet = d._turnCardsDestroyed;
      setTel.cardsBurnedInSet = d._turnCardsBurned;
      setTel.tricksPaid = d._turnTricksPaid;
      d.fightMetrics.maxBaseDamage = Math.max(d.fightMetrics.maxBaseDamage, Math.round(setTel.baseDamage));
      d.fightMetrics.maxSingleHit = Math.max(d.fightMetrics.maxSingleHit, setTel.totalDamage);
      d.fightMetrics.maxCardsDestroyedInSet = Math.max(d.fightMetrics.maxCardsDestroyedInSet, setTel.cardsDestroyedInSet);

      evaluateWeaponEvolutionsOnSet(d, setTel);
      if (d._queue.length > 0 || d.board.some(c => c.onFire)) drain(d);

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
      const turnDmg = Math.max(0, Math.round(d.totalDamage - before));
      d.biggestHit = Math.max(d.biggestHit, turnDmg);
      d.fightMetrics.maxSingleHit = Math.max(d.fightMetrics.maxSingleHit, turnDmg);
      break;
    }

    case 'GRACE_SAVE': {
      if (d.status !== 'playing' || d.caged || d.stats.graces <= 0) return state;
      const before = d.totalDamage;
      applyGraceSave(d, action.cards);
      drain(d);
      d.biggestHit = Math.max(d.biggestHit, d.totalDamage - before);
      break;
    }

    case 'SACRIFICE': {
      if (d.status !== 'playing' || d.caged) return state;
      if (d.hearts === null || d.hearts <= 1) return state;
      const isTimed = d.timeLeft !== null;
      if (isTimed ? (d.sacrificeCooldownMs ?? 0) > 0 : Boolean(d.sacrificeUsedThisWave)) return state;

      const before = d.totalDamage;
      const eligible = (c: Card) => !d.replacing.includes(c.id);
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

      hurt(d, 1, { bypassWaveShield: true });

      const sweptCards = chosenIndices.map(i => d.board[i]);
      const shockDmg = dealDamage(d, SACRIFICE_BASE_DAMAGE * foeMultiplier(d));
      emit(d, 'hit', shockDmg, 'Sacrifice!', { slots: chosenIndices, cards: sweptCards });
      bumpSynergy(d, 'destruction', sweptCards.length);
      for (const c of sweptCards) {
        if (c.isDud) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'dud' }); }
        if (c.isFaceDown) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'face_down' }); }
        if (c.hasCountdown || c.hasBomb) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'bomb' }); }
        if (c.snare) { bumpSynergy(d, 'hazards', 1); notifyEvoEvent(d, { on: 'hazard', hazardKind: 'snare' }); }
      }

      const sweptIds = new Set(sweptCards.map(c => c.id));
      if (d.timeBombIds.length) {
        d.timeBombIds = d.timeBombIds.filter(id => !sweptIds.has(id));
      }
      returnToDeck(d, sweptCards);
      refill(d, chosenIndices, { skipFoeDrawEffects: true, quiet: true });
      updateCards(d, chosenIndices, clearCardLocks);
      if (!hasAnySet(d.board, d.attributes)) {
        const fixed = [...d.board];
        ensureBoardHasSet(d, fixed, chosenIndices, { skipFoeDrawEffects: true });
        d.board = fixed;
      }
      syncLiveSynergy(d);

      if (isTimed) d.sacrificeCooldownMs = SACRIFICE_COOLDOWN_MS;
      d.sacrificeUsedThisWave = true;
      drain(d);
      d.biggestHit = Math.max(d.biggestHit, d.totalDamage - before);
      break;
    }

    case 'INVALID': {
      if (d.status !== 'playing' || d.caged) return state;
      d.mistakes += 1;
      d.fightMetrics.mistakes += 1;
      d.purityChain = 0;
      d.lastDiffCount = 0;
      d.cleanStreak = 0;
      d.shapeSetStreak = { diamond: 0, oval: 0, squiggle: 0 };
      syncLiveSynergy(d);
      d.replacing = [...new Set([...d.replacing, ...action.cards.map(c => c.id)])];
      const s = d.roundStats;
      s.invalidMatches += 1;
      s.currentStreak = 0;
      s.consecutiveInvalidMatches += 1;
      if (onMistakePassives(d)) {
        notifyEvoEvent(d, { on: 'resource', action: 'mistake_forgiven' });
      } else if (d.freeMistakesLeft > 0) {
        d.freeMistakesLeft -= 1;
        emit(d, 'free_mistake', d.freeMistakesLeft);
        notifyEvoEvent(d, { on: 'resource', action: 'mistake_forgiven' });
      } else {
        hurt(d, Math.floor(1 * (d.foe.getStatModifiers().damageMultiplier || 1)));
      }
      onMistakeGear(d);
      noteGrowth(d, { on: 'mistake', cards: action.cards });
      notifyEvoEvent(d, { on: 'mistake' });
      emit(d, 'mistake');
      enqueue(d, 'mistake');
      const res = d.foe.onInvalidMatch(action.cards, d.board, d._foeRng.next);
      if (res.cardsToRemove.length) {
        const rm = new Set(res.cardsToRemove);
        const picked = new Set(action.cards.map(c => c.id));
        const keepMask = d.board.map(c => !rm.has(c.id) || picked.has(c.id));
        d.board = d.board.filter((_, i) => keepMask[i]);
        if (d.slotBonus) d.slotBonus = d.slotBonus.filter((_, i) => keepMask[i]);
        pruneConnections(d);
        syncLiveSynergy(d);
        emit(d, 'card_removed');
      }
      emitEnemyEvents(d, res.events);
      drain(d);
      d.mistakeRewardUsedThisSet = true;
      break;
    }

    case 'REPLACE': {
      const ids = new Set(action.ids);
      d.replacing = d.replacing.filter(id => !ids.has(id));
      const indices = replaceCards(d, ids, ended);
      if (ended) {
        return finish(d, state);
      }
      refill(d, indices, { scope: 'matched_slots' });
      syncLiveSynergy(d);
      if (d.growthMemo.plantSet) {
        d.growthMemo = { ...d.growthMemo, plantSet: false };
        plantSet(d, indices);
      }
      drain(d);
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
      const frozenUsed = d.frozenMs > 0 ? Math.min(d.frozenMs, action.ms) : 0;
      if (frozenUsed > 0) d.frozenMs = Math.max(0, d.frozenMs - frozenUsed);
      const activeMs = action.ms - frozenUsed;
      if (activeMs > 0) {
        d.elapsedMs += activeMs;
        if ((d.sacrificeCooldownMs ?? 0) > 0) d.sacrificeCooldownMs = Math.max(0, (d.sacrificeCooldownMs ?? 0) - activeMs);
        decayCombo(d);
        tickClock(d, activeMs);
        checkIdle(d);
        tickPassives(d);
        tickGear(d);
      }
      drain(d);
      if (d._pendingStrikeSpec) {
        const pendingSpec = d._pendingStrikeSpec;
        const dodged = d._pendingStrikeDodged;
        d._pendingStrikeSpec = null;
        d._pendingStrikeDodged = false;
        if (!dodged && d.status === 'playing') {
          applyUnparriedStrike(d, pendingSpec);
          drain(d);
        }
      }
      break;
    }

    case 'USE_HINT': {
      if (d.status !== 'playing' || d.caged) return state;
      if (d.hintUsedThisSet) return state;
      d.hintUsedThisSet = true;
      d.stats = { ...d.stats, hints: Math.max(0, d.stats.hints - 1) };
      d.roundStats.hintsUsed += 1;
      d.fightMetrics.hintsUsed += 1;
      // Stamp `isHint` on a valid Set's cards so Hint Bounties / Oracle's Eye can target them deterministically
      if (!d.board.some(c => c.isHint)) {
        const sets = allSets(d.board.filter(c => !d.replacing.includes(c.id)), d.attributes);
        if (sets.length > 0) {
          const prefer123 = Boolean(mods(d).oraclePrioritize123);
          const oneTwoThree = prefer123
            ? sets.filter(set => {
                const concrete = set.filter(c => !c.isWild);
                return concrete.length === 3 && new Set(concrete.map(c => c.number)).size === 3;
              })
            : [];
          const picked = oneTwoThree.length > 0 ? oneTwoThree[0] : sets[0];
          const pickedIds = new Set(picked.map(c => c.id));
          d.board = d.board.map(c => (pickedIds.has(c.id) ? { ...c, isHint: true } : c));
        }
      }
      bumpSynergy(d, 'hints', 1);
      enqueue(d, 'hintUsed');
      drain(d);
      break;
    }

    case 'PICK': {
      if (d.status !== 'pick') return state;
      const w = action.weaponId ? d.pickOptions.find(x => x.id === action.weaponId) : undefined;
      if (w) acquireWeapon(d, w);
      d.pendingPicks = Math.max(0, d.pendingPicks - 1);
      d.pickOptions = [];
      d.status = 'playing';
      break;
    }

    case 'BUY': {
      if (d.status !== 'intermission') return state;
      const w = d.shopOptions[action.index];
      if (!w || d.coins < shopPrice(w)) return state;
      d.coins -= shopPrice(w);
      d.shopBuys += 1;
      d.fightMetrics.shopBuys += 1;
      acquireWeapon(d, w);
      d.shopOptions = d.shopOptions.filter((_, i) => i !== action.index);
      break;
    }

    case 'REROLL': {
      if (d.status !== 'intermission') return state;
      const cost = rerollCost(d);
      if (d.coins < cost) return state;
      d.coins -= cost;
      d.rerolls += 1;
      d.shopOptions = rollPickOptions(d, 3);
      break;
    }

    case 'NEXT_WAVE': {
      if (d.status !== 'intermission') return state;
      d.foe.onRoundEnd();
      d.wave += 1;
      const def = d.level.foes[d.wave];
      const next = createFoe(def, d._foeRng.next);
      const hp = scaledFoeHp(def.hp, d.relief?.foeHpScale ?? 1);
      d.foe = next.foe;
      d.foeName = next.name;
      d.foeIcon = next.icon;
      d.foeHp = hp;
      d.foeMaxHp = hp;
      d.shopOptions = [];
      d.hintUsedThisSet = false;
      d.mistakeRewardUsedThisSet = false;
      d.sacrificeUsedThisWave = false;
      d.paidPinataIds = [];
      d.burnMults = {};
      if (!(mods(d).keepLinks ?? 0)) d.connections = [];
      d.setsThisWave = 0;
      d.tightropeStreak = 0;
      if (d.shadingOverrideUntilMs !== undefined) {
        d.shadingOverrideUntilMs = undefined;
        if (!d.surge?.active) {
          d.attributes = [...d.level.rules.attributes];
          if (!d.attributes.includes('shading')) {
            d.board = d.board.map(c => (c.shading === 'solid' ? c : { ...c, shading: 'solid' }));
          }
        }
      }
      ensureSlotBonus(d);
      d.parry = initParryState(d.level, def, d.relief?.parryWindupScale ?? 1);
      d.status = 'playing';
      refreshSources(d);
      onWaveStartPassives(d);
      onWaveStartGear(d);
      resetFoeBelowRules(d);
      resetWaveRuleCaps(d);
      emit(d, 'wave', d.wave + 1);
      startFoe(d);
      if (d.stats.startingConnections > 0) addRandomConnections(d, d.stats.startingConnections);
      enqueue(d, 'waveStart');
      drain(d);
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
        igniteWeaponEvolution(d, idx);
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
        d.fighter = action.fighter;
        d.passives = fighterPassives(action.fighter);
        initPassives(d);
      }
      const rebuildWeapons = (ids: string[]) => {
        const nextWeapons: Weapon[] = [];
        let stats = {
          ...DEFAULT_PLAYER_STATS,
          hints: d.stats.hints,
          graces: d.stats.graces,
        };
        for (const id of ids) {
          const raw = getArmoryWeapon(id, d.weaponBuilds);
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
        stats.graces = Math.min(stats.maxGraces, Math.max(0, stats.graces));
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
          [action.weaponId]: { level: lv, tuning: existing?.tuning ?? 0 },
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
      d.mistakes = 0;
      d.cleanStreak = 0;
      d.maxCleanStreak = 0;
      d.combo = 0;
      d.maxCombo = 0;
      d.bonusCombo = 0;
      d.fightBaseDamageBonus = 0;
      d.slotBonus = Array(d.board.length).fill(0);
      d.refillBias = null;
      d.fightScaling = {};
      d.boardWipes = 0;
      d.wipesCancelled = 0;
      d.pendingWipeCancels = 0;
      d.bankedEchoes = 0;
      d.suppressedEchoIgnitionsLeft = 0;
      d.bankedSouls = 0;
      d.nextParryWindowBonusPct = 0;
      d.tightropeStreak = 0;
      d.evoCounters = {};
      d.destroyedLinksHistory = [];
      d.minBoardSizeReached = d.board.length;
      d.coinsEarnedThisFight = 0;
      d.coinsSpentThisFight = 0;
      d.shadingOverrideUntilMs = undefined;
      d.purityChain = 0;
      d.lastDiffCount = 0;
      d.elapsedMs = 0;
      d.lastMatchAtMs = 0;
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
        d.features.has('evolutions')
      );
      d.evolutionsTriggered = 0;
      d.forgedEvolutions = [];
      if (d.hearts !== null && d.maxHearts !== null) d.hearts = d.maxHearts;
      refreshSources(d);
      recordFightStart(d);
      syncStats(d);
      return finish(d, state);
    }

    case 'COOP_SYNC_BOSS': {
      if (!d.isCoop || d.status !== 'playing') return state;
      d._clock = true;
      if (action.foeMaxHp !== undefined && Number.isFinite(action.foeMaxHp) && action.foeMaxHp > 0) {
        d.foeMaxHp = Math.max(1, Math.round(action.foeMaxHp));
      }
      const prevHp = d.foeHp;
      const nextHp = Math.max(0, Math.min(d.foeMaxHp, Math.round(action.foeHp)));
      d.foeHp = nextHp;
      if (action.allyHit && action.allyHit.amount > 0) {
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
        const isNewCrossParry =
          Boolean(sync.crossParry) || (sync.phase === 'staggered' && p.phase !== 'staggered');
        if (isNewCrossParry && sync.phase === 'staggered') {
          const perfect = Boolean(sync.crossParry?.perfect);
          const defaultStagger = perfect
            ? (p.spec.staggerMs ?? PARRY_RULES.perfectStaggerMs)
            : (p.spec.staggerMs ?? PARRY_RULES.counterStaggerMs);
          const staggerMs = Math.max(1000, Math.round(sync.msLeft ?? sync.durationMs ?? defaultStagger));
          const durationMs = Math.max(staggerMs, Math.round(sync.durationMs ?? staggerMs));
          d.parry = {
            ...p,
            phase: 'staggered',
            msLeft: staggerMs,
            durationMs,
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
          const fallbackDur =
            sync.phase === 'windup'
              ? p.spec.windupMs
              : sync.phase === 'staggered'
                ? (p.spec.staggerMs ?? PARRY_RULES.counterStaggerMs)
                : p.spec.cooldownMs;
          const nextDur = Math.max(1000, Math.round(sync.durationMs ?? (phaseChanged ? fallbackDur : p.durationMs)));
          const nextMs = Math.max(0, Math.min(nextDur, Math.round(sync.msLeft ?? (phaseChanged ? nextDur : p.msLeft))));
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
        const targetHearts = Math.max(1, Math.round(action.reviveHearts ?? 2));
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
      d.status = 'lost';
      d.endReason = 'hearts';
      if (action.reason === 'both_caged') {
        d.caged = true;
        if (d.hearts !== null) d.hearts = 0;
      }
      if (action.reason === 'time_up' && d.timeLeft !== null) {
        d.timeLeft = 0;
      }
      emit(
        d,
        action.reason === 'time_up' ? 'time_up' : 'hurt',
        action.reason === 'time_up' ? undefined : 1,
        action.reason === 'both_caged' ? 'BOTH CAGED!' : undefined
      );
      break;
    }
  }

  syncTraps(d);
  syncGear(d);
  resolve(d);
  recordLog(d, state, loggedAction);
  return finish(d, state);
};

/** Everything that runs on the fight clock (paused while frozen). */
const tickClock = (d: Draft, ms: number) => {
  const speed = d.foe.getUIModifiers().timerSpeedMultiplier || 1;
  const slow = 1 - Math.min(CLOCK_SLOW_CAP_PCT, mods(d).clockSlowPct ?? 0) / 100;
  if (d.timeLeft !== null) d.timeLeft = Math.max(0, d.timeLeft - (ms / 1000) * speed * slow);
  tickSurge(d, ms * speed);
  tickEvolutions(d, ms);
  if (d.simplified) {
    const remainingMs = d.simplified.remainingMs - ms;
    d.simplified = remainingMs > 0 ? { ...d.simplified, remainingMs } : null;
    if (!d.simplified) emit(d, 'simplify_end');
  }
  if (d.caged) return;
  tickTimeBombs(d, ms);
  tickParry(d, ms * speed);

  if (d.parry?.phase === 'staggered') return;

  const tick = d.foe.onTick(ms * speed, d.board, d._foeRng.next);
  syncEnemyCounters(d);
  emitEnemyEvents(d, tick.events);
  if (tick.scoreDelta < 0) {
    const healAmt = Math.min(-tick.scoreDelta, d.foeMaxHp - d.foeHp);
    if (healAmt > 0) {
      d.foeHp += healAmt;
      emit(d, 'regen', healAmt);
    }
  }
  if (tick.instantDeath && d.hearts !== null) hurt(d, d.hearts);
  else if (tick.healthDelta < 0) hurt(d, -tick.healthDelta);
  if (tick.cardsToRemove.length) {
    const rm = new Set(tick.cardsToRemove);
    const keepMask = d.board.map(c => !rm.has(c.id));
    d.board = d.board.filter((_, i) => keepMask[i]);
    if (d.slotBonus) d.slotBonus = d.slotBonus.filter((_, i) => keepMask[i]);
    pruneConnections(d);
    syncLiveSynergy(d);
    if (!tick.events.some(e => e.type === 'card_removed')) emit(d, 'card_removed');
  }
  for (const mod of tick.cardModifications) {
    d.board = d.board.map(c => (c.id === mod.cardId ? { ...c, ...mod.changes } : c));
  }
  if (tick.cardsToFlip.length) {
    const flip = new Set(tick.cardsToFlip);
    d.board = d.board.map(c => (flip.has(c.id) ? { ...c, isFaceDown: false } : c));
  }
  if (tick.events.some(e => e.type === 'positions_shuffled')) d.board = d._rng.shuffle(d.board);
  if (!hasAnySet(d.board, d.attributes) && d.board.length >= 3) {
    const recyclable = d.board
      .map((_, i) => i)
      .filter(i => !isCardSticky(d.board[i]) && !d.replacing.includes(d.board[i].id));
    const stuck = d._rng.shuffle(recyclable.filter(i => !isSelectable(d.board[i])));
    const open = d._rng.shuffle(recyclable.filter(i => isSelectable(d.board[i])));
    const count = open.length < 6 ? Math.max(3, stuck.length) : 3;
    recycle(d, [...stuck, ...open].slice(0, count));
  }
};

export const shopPrice = (w: Weapon): number => Math.round(w.price * 2);
export const rerollCost = (s: RunState): number => 5 + s.rerolls * 5;

/** ★ = survived, ★★ = every foe defeated, ★★★ = defeated + challenge (capped by relief.starCap when Tailwind is active). */
export const computeStars = (s: RunState): number => {
  if (s.status !== 'won') return 0;
  const rule = s.level.starRule;
  const raw =
    rule?.kind === 'accuracy'
      ? s.mistakes <= rule.threeStarMax
        ? 3
        : s.mistakes <= rule.twoStarMax
          ? 2
          : 1
      : s.endReason === 'survived'
        ? 1
        : s.challengeMet
          ? 3
          : 2;
  return s.relief?.starCap !== undefined ? Math.min(s.relief.starCap, raw) : raw;
};
