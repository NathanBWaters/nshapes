/**
 * Works out everything one successful selection does to the board: weapon
 * effects, linked cards, echo Sets, and the reward each affected card pays.
 */
import type { AttributeName, BoardConnection, Card, CardReward, PlayerStats, Weapon } from '@/types';
import type { ProcAccumulatorState } from '@/adventure/engine/entropy';
import { MATCH_REWARDS } from './gameConfig';
import { getLinkedDestructionPositions } from './connectionUtils';
import { isValidCombination } from './gameUtils';
import { rollBridgeEffects } from './gameDefinitions';
import { processWeaponEffects, type WeaponEffectResult } from './weaponEffects';

type CollateralEffect = 'explosion' | 'laser' | 'ricochet' | 'connected';

/** What a card destroyed by a weapon effect pays, by effect. */
const COLLATERAL_REWARDS: Record<CollateralEffect, { points: number; money: number }> = {
  explosion: { points: 1, money: 1 },
  laser: { points: 2, money: 1 },
  ricochet: { points: 1, money: 1 },
  connected: { points: 1, money: 1 },
};

/** The stat that adds damage per card to an effect (Blast Powder, Prismatic Ray, Chaos Shard levels and tuning). */
const COLLATERAL_BONUS: Partial<Record<CollateralEffect, 'explosionDamage' | 'laserDamage' | 'ricochetDamage'>> = {
  explosion: 'explosionDamage',
  laser: 'laserDamage',
  ricochet: 'ricochetDamage',
};

const collateralReward = (card: Card, effectType: CollateralEffect, stats?: PlayerStats): CardReward => {
  const bonus = COLLATERAL_BONUS[effectType];
  const base = COLLATERAL_REWARDS[effectType];
  return {
    cardId: card.id,
    ...base,
    points: base.points + (bonus && stats ? stats[bonus] ?? 0 : 0),
    effectType,
  };
};

/** The reward for a card the player picked as part of a Set. */
export const selectedCardReward = (card: Card, rng?: () => number): CardReward => {
  const reward: CardReward = {
    cardId: card.id,
    points: MATCH_REWARDS.basePoints + (card.bonusPoints ?? 0),
    money: MATCH_REWARDS.baseMoney + (card.bonusMoney ?? 0),
  };
  if ((rng ? rng() : Math.random()) < MATCH_REWARDS.hintDropChance) reward.hint = 1;
  return reward;
};

/** The first Set among `cards`, or null. */
export const findSet = (cards: Card[], activeAttributes: AttributeName[]): Card[] | null => {
  for (let i = 0; i < cards.length - 2; i++) {
    for (let j = i + 1; j < cards.length - 1; j++) {
      for (let k = j + 1; k < cards.length; k++) {
        const candidate = [cards[i], cards[j], cards[k]];
        if (isValidCombination(candidate, activeAttributes).isValid) return candidate;
      }
    }
  }
  return null;
};

export interface MatchResolution {
  /** The selected cards first, then every other card the match destroys or damages */
  cards: Card[];
  /** One reward per entry of `cards`, in the same order */
  rewards: CardReward[];
  weaponEffects: WeaponEffectResult;
  /** Board cards pulled in through connector links */
  connectedCards: Card[];
}

export interface ResolveMatchParams {
  board: Card[];
  selected: Card[];
  playerStats: PlayerStats;
  weapons?: Weapon[];
  activeAttributes: AttributeName[];
  connections: BoardConnection[];
  timeGainContext?: { triggersThisRound: number; effectiveCap: number };
  /** The selection was one attribute off and a grace turned it into a match */
  graceUsed: boolean;
  /** Optional deterministic RNG stream (falls back to Math.random when omitted) */
  rng?: () => number;
  /** Optional Adventure damped-entropy pity-bag accumulator for low-proc (<= 35%) weapon channels */
  procAccum?: ProcAccumulatorState;
  /** When true (Adventure Mode), suppress legacy flat Echo rolls and Echo/TimeGain bridges so `run.ts` handles canonical `autoSet` Echoes */
  skipEchoRoll?: boolean;
}

export const resolveMatch = (input: ResolveMatchParams): MatchResolution => {
  const { board, selected, playerStats, weapons, activeAttributes, connections, rng, procAccum, skipEchoRoll } = input;

  const selectedRewards = selected.map(c => selectedCardReward(c, rng));
  const weaponEffects = processWeaponEffects(
    board, selected, playerStats, weapons, activeAttributes, false, input.timeGainContext, input.graceUsed, rng, procAccum, Boolean(skipEchoRoll)
  );
  let curProcAccum = weaponEffects.nextProcAccum;

  const cards = [...selected];
  const rewards = [...selectedRewards];
  const seenCardIds = new Set<string>(selected.map(c => c.id));
  const add = (card: Card, effectType: CollateralEffect) => {
    if (seenCardIds.has(card.id)) return;
    seenCardIds.add(card.id);
    cards.push(card);
    rewards.push(collateralReward(card, effectType, playerStats));
  };
  weaponEffects.explosiveCards.forEach(c => add(c, 'explosion'));
  weaponEffects.laserCards.forEach(c => add(c, 'laser'));
  weaponEffects.ricochetCards.forEach(c => add(c, 'ricochet'));

  const connectedCards: Card[] = [];
  const reservedEchoIds = new Set(weaponEffects.autoMatchedSets.flat().map(c => c.id));
  const selectedIds = new Set(selected.map(c => c.id));
  const collectLinks = (
    sourceCards: readonly Card[],
    excludeIds: Set<string>,
    matchedGroupIds: ReadonlySet<string>
  ) => {
    if (connections.length === 0) return;
    const destroyed = new Set<number>();
    for (const card of sourceCards) {
      // A Chained card matched alone stays on board (Sticky); do not pull its shackled partner as destroyed
      if (card.shackle && !matchedGroupIds.has(card.shackle)) continue;
      const idx = board.findIndex(c => c.id === card.id);
      if (idx !== -1) destroyed.add(idx);
    }
    const visited = new Set<number>();
    const linked: number[] = [];
    for (const pos of destroyed) {
      if (!visited.has(pos)) linked.push(...getLinkedDestructionPositions(connections, pos, visited));
    }
    for (const pos of linked) {
      if (pos < 0 || pos >= board.length || destroyed.has(pos)) continue;
      const card = board[pos];
      if (card && !excludeIds.has(card.id) && !connectedCards.some(c => c.id === card.id)) {
        connectedCards.push(card);
        excludeIds.add(card.id);
        add(card, 'connected');
      }
    }
  };
  const primaryExclude = new Set<string>([...cards.map(c => c.id), ...reservedEchoIds]);
  collectLinks(cards, primaryExclude, selectedIds);

  // Echo: each auto-matched Set scores like a picked Set, rolls its own weapon effects (never another echo),
  // preserves fireCards/bonusCoins, respects per-round timeGainTriggerCap, and breaks linked partners!
  const alreadyHitIds = new Set<string>(cards.map(c => c.id));
  let timeGainTriggersSoFar =
    (input.timeGainContext?.triggersThisRound ?? 0) + (weaponEffects.timeGainTriggered ? 1 : 0);
  for (let ei = 0; ei < weaponEffects.autoMatchedSets.length; ei++) {
    const echoSet = weaponEffects.autoMatchedSets[ei];
    const echoSetIds = new Set(echoSet.map(c => c.id));
    const futureEchoIds = new Set(weaponEffects.autoMatchedSets.slice(ei + 1).flat().map(c => c.id));
    const echoAdded: Card[] = [];
    for (const c of echoSet) {
      if (alreadyHitIds.has(c.id) || seenCardIds.has(c.id)) continue;
      alreadyHitIds.add(c.id);
      seenCardIds.add(c.id);
      echoAdded.push(c);
      cards.push(c);
      rewards.push({
        cardId: c.id,
        points: MATCH_REWARDS.basePoints + (c.bonusPoints ?? 0),
        money: MATCH_REWARDS.baseMoney + (c.bonusMoney ?? 0),
      });
    }
    const echoTimeGainContext = input.timeGainContext
      ? { triggersThisRound: timeGainTriggersSoFar, effectiveCap: input.timeGainContext.effectiveCap }
      : undefined;
    const echoEffects = processWeaponEffects(
      board,
      echoSet,
      playerStats,
      weapons,
      activeAttributes,
      true,
      echoTimeGainContext,
      false,
      rng,
      curProcAccum,
      Boolean(skipEchoRoll)
    );
    if (echoEffects.timeGainTriggered) {
      timeGainTriggersSoFar += 1;
      weaponEffects.timeGainTriggered = true;
    }
    if (echoEffects.nextProcAccum !== undefined) curProcAccum = echoEffects.nextProcAccum;
    const addEcho = (c: Card, effectType: CollateralEffect) => {
      if (alreadyHitIds.has(c.id) || futureEchoIds.has(c.id)) return;
      add(c, effectType);
      alreadyHitIds.add(c.id);
      echoAdded.push(c);
    };
    echoEffects.explosiveCards.forEach(c => addEcho(c, 'explosion'));
    echoEffects.laserCards.forEach(c => addEcho(c, 'laser'));
    echoEffects.ricochetCards.forEach(c => addEcho(c, 'ricochet'));
    for (const fc of echoEffects.fireCards) {
      if (!alreadyHitIds.has(fc.id) && !weaponEffects.fireCards.some(existing => existing.id === fc.id)) {
        weaponEffects.fireCards.push(fc);
      }
    }

    // Break linked partners of echoed Sets & their collateral too!
    const linkExclude = new Set<string>([...alreadyHitIds, ...futureEchoIds]);
    collectLinks(echoAdded, linkExclude, echoSetIds);
    for (const cc of connectedCards) alreadyHitIds.add(cc.id);

    weaponEffects.bonusHealing += echoEffects.bonusHealing;
    weaponEffects.bonusHints += echoEffects.bonusHints;
    weaponEffects.bonusTime += echoEffects.bonusTime;
    weaponEffects.bonusGraces += echoEffects.bonusGraces;
    weaponEffects.bonusPoints += echoEffects.bonusPoints;
    weaponEffects.bonusMoney += echoEffects.bonusMoney;
    weaponEffects.bonusCoins += echoEffects.bonusCoins;
    weaponEffects.boardGrowth += echoEffects.boardGrowth;
    weaponEffects.notifications.push(...echoEffects.notifications);
  }

  // Soul Harvest (onDestruction): in Free Play (`!skipEchoRoll`), also roll once per destroyed linked card!
  // In Adventure Mode (`skipEchoRoll`), `run.ts` + `fight.ts:destroyCards` own all `onDestruction` rolls so nothing double-rolls.
  if (!skipEchoRoll && connectedCards.length > 0 && weapons && weapons.some(w => w.specialEffect === 'bridge')) {
    let linkHeal = 0;
    let lastName = '';
    for (let i = 0; i < connectedCards.length; i++) {
      for (const b of rollBridgeEffects('onDestruction', weapons, rng)) {
        if (b.effect === 'heal') {
          linkHeal += b.amount ?? 1;
          lastName = b.weaponName;
        }
      }
    }
    if (linkHeal > 0) {
      weaponEffects.bonusHealing += linkHeal;
      weaponEffects.notifications.push(`${lastName}: +${linkHeal} HP`);
    }
  }

  if (procAccum !== undefined && curProcAccum !== undefined) {
    weaponEffects.nextProcAccum = curProcAccum;
  }

  // Game and the adventure engine read this marker to spend the grace
  if (input.graceUsed && selectedRewards.length > 0) rewards[0] = { ...rewards[0], effectType: 'grace' };

  return { cards, rewards, weaponEffects, connectedCards };
};
