/**
 * All the Brains — Tier 4 Finale Overlord I (Supreme Hive-Mind Mastermind)
 *
 * Signature "Battle of Wits" Mechanics (from `docs/alien-invasion-bible.md`):
 *   1. **Hive-Mind Synapse Chains**: Every 20s links 3 board cards with glowing Synapse
 *      Chains (prioritizing a real 3-card Set when present). Matching all 3 Synapse cards
 *      before the 18s link expires triggers **Brain-Melt Overload** (`×2.5` burst + `6s` Stagger)!
 *      Letting the 18s link expire fires a `-1 ♥` neural jolt.
 *   2. **Brainwave Audit**: Tracks the dominant pattern of your last valid match
 *      (`all_different`, `same_color`, `same_shape`, `same_number`, or `mixed`).
 *      Repeating the exact same pattern dampens damage (`×0.75`) and shifts 1 unlinked card's
 *      trait; switching to a fresh pattern **Outsmarts the Audit** for `×1.25` damage!
 *   3. **Parry Cadence (Cerebral Override)**: Alternates All-Unique (`all_different`) and
 *      2-Traits-Same (`exact_same: 2`) counters (`−2 ♥` Heavy Slam if unparried).
 */
import type { AttributeName, Card } from '@/types';
import type {
  EffectBehavior,
  EnemyInstance,
  EnemyMatchResult,
  EnemyStartResult,
  EnemyTickResult,
  EnemyUIModifiers,
  RoundStats,
} from '@/types/enemy';
import { ATTRIBUTE_VALUES } from '../../gameUtils';
import { composeEffects, shuffleWithRng } from '../../enemyEffects';

export const ALL_THE_BRAINS_CONFIG = {
  synapseIntervalMs: 20000,
  synapseDurationMs: 18000,
  synapseCount: 3,
  overloadMultiplier: 2.5,
  overloadStaggerMs: 6000,
  outsmartMultiplier: 1.25,
  auditDampenMultiplier: 0.75,
} as const;

export type BrainwavePattern =
  | 'all_different'
  | 'same_color'
  | 'same_shape'
  | 'same_number'
  | 'mixed';

const PATTERN_LABELS: Record<BrainwavePattern, string> = {
  all_different: 'All Unique',
  same_color: 'Same Color',
  same_shape: 'Same Shape',
  same_number: 'Same Number',
  mixed: 'Mixed Pattern',
};

const nextRandom = (rng?: () => number): number => (rng ? rng() : Math.random());

/** Classify a 3-card Set's dominant pattern for All the Brains' Brainwave Audit. */
export function classifyBrainwavePattern(cards: readonly Card[]): BrainwavePattern {
  const trio = cards.slice(0, 3);
  if (trio.length < 3) return 'mixed';
  const shapes = new Set(trio.map(c => c.shape)).size;
  const colors = new Set(trio.map(c => c.color)).size;
  const numbers = new Set(trio.map(c => c.number)).size;
  if (shapes === 3 && colors === 3 && numbers === 3) return 'all_different';
  if (colors === 1) return 'same_color';
  if (shapes === 1) return 'same_shape';
  if (numbers === 1) return 'same_number';
  return 'mixed';
}

const isTriadAttrValid = (a: string | number, b: string | number, c: string | number): boolean =>
  (a === b && b === c) || (a !== b && b !== c && a !== c);

/** Find a valid 3-card Set among selectable cards so Synapse Chains can always be cleared cleanly. */
function findSelectableSynapseTrio(board: readonly Card[], rng?: () => number): Card[] {
  const selectable = board.filter(
    c => !c.isDud && !c.isFaceDown && !c.locked && !c.hasCountdown
  );
  if (selectable.length < 3) return selectable;
  const ordered = shuffleWithRng(selectable, rng);
  for (let i = 0; i < ordered.length - 2; i++) {
    for (let j = i + 1; j < ordered.length - 1; j++) {
      for (let k = j + 1; k < ordered.length; k++) {
        const a = ordered[i];
        const b = ordered[j];
        const c = ordered[k];
        if (
          isTriadAttrValid(a.shape, b.shape, c.shape) &&
          isTriadAttrValid(a.color, b.color, c.color) &&
          isTriadAttrValid(a.number, b.number, c.number)
        ) {
          return [a, b, c];
        }
      }
    }
  }
  return ordered.slice(0, ALL_THE_BRAINS_CONFIG.synapseCount);
}

interface HiveMindState {
  synapseCardIds: string[];
  synapseClearedCount: number;
  synapseTimerMs: number;
  synapseCooldownMs: number;
  lastPattern: BrainwavePattern | null;
  overloadsTriggered: number;
}

const getHiveState = (internalState: Record<string, unknown>): HiveMindState => {
  if (!internalState.hiveMind) {
    internalState.hiveMind = {
      synapseCardIds: [],
      synapseClearedCount: 0,
      synapseTimerMs: 0,
      synapseCooldownMs: 0,
      lastPattern: null,
      overloadsTriggered: 0,
    } satisfies HiveMindState;
  }
  return internalState.hiveMind as HiveMindState;
};

const spawnSynapseLink = (
  board: Card[],
  state: HiveMindState,
  rng?: () => number
): {
  cardModifications: { cardId: string; changes: Partial<Card> }[];
  events: EnemyStartResult['events'];
} => {
  const trio = findSelectableSynapseTrio(board, rng);
  if (trio.length === 0) return { cardModifications: [], events: [] };
  const ids = trio.map(c => c.id);
  state.synapseCardIds = ids;
  state.synapseClearedCount = 0;
  state.synapseTimerMs = ALL_THE_BRAINS_CONFIG.synapseDurationMs;
  state.synapseCooldownMs = 0;
  return {
    cardModifications: ids.map(cardId => ({
      cardId,
      changes: {
        marked: true,
        markedBy: 'boss:synapse',
        hasCountdown: true,
        countdownTimer: ALL_THE_BRAINS_CONFIG.synapseDurationMs,
      },
    })),
    events: [{ type: 'synapse_linked', cardIds: ids }],
  };
};

const HiveMindEffect: EffectBehavior = {
  onRoundStart: (board, internalState, _config, rng): Partial<EnemyStartResult> => {
    internalState.hiveMind = {
      synapseCardIds: [],
      synapseClearedCount: 0,
      synapseTimerMs: 0,
      synapseCooldownMs: 0,
      lastPattern: null,
      overloadsTriggered: 0,
    } satisfies HiveMindState;
    const state = getHiveState(internalState);
    return spawnSynapseLink(board, state, rng);
  },

  onTick: (deltaMs, board, internalState, _config, rng): Partial<EnemyTickResult> => {
    const state = getHiveState(internalState);

    if (state.synapseCardIds.length > 0) {
      // Prune Synapse cards that already left the board (e.g. collateral blast)
      const boardIds = new Set(board.map(c => c.id));
      const alive = state.synapseCardIds.filter(id => boardIds.has(id));
      if (alive.length === 0) {
        state.synapseCardIds = [];
        state.synapseTimerMs = 0;
        state.synapseCooldownMs = 0;
        return {};
      }
      state.synapseCardIds = alive;
      state.synapseTimerMs -= deltaMs;

      if (state.synapseTimerMs <= 0) {
        const expiredIds = [...state.synapseCardIds];
        state.synapseCardIds = [];
        state.synapseClearedCount = 0;
        state.synapseTimerMs = 0;
        state.synapseCooldownMs = 0;
        return {
          healthDelta: -1,
          cardModifications: expiredIds.map(cardId => ({
            cardId,
            changes: {
              hasCountdown: false,
              countdownTimer: undefined,
            },
          })),
          events: [{ type: 'countdown_expired', cardId: expiredIds[0] }],
        };
      }

      const events: EnemyTickResult['events'] = [];
      const remSec = state.synapseTimerMs / 1000;
      if (remSec <= 5 && remSec > 4) {
        events.push({
          type: 'countdown_warning',
          cardId: alive[0],
          secondsRemaining: Math.ceil(remSec),
        });
      }
      return {
        cardModifications: alive.map(cardId => ({
          cardId,
          changes: { countdownTimer: Math.max(0, state.synapseTimerMs) },
        })),
        events,
      };
    }

    // Cooldown until next Synapse Chain wave
    state.synapseCooldownMs += deltaMs;
    if (state.synapseCooldownMs >= ALL_THE_BRAINS_CONFIG.synapseIntervalMs) {
      const spawned = spawnSynapseLink(board, state, rng);
      return {
        cardModifications: spawned.cardModifications,
        events: spawned.events,
      };
    }
    return {};
  },

  onValidMatch: (matchedCards, board, internalState, _config, rng): Partial<EnemyMatchResult> => {
    const state = getHiveState(internalState);
    const matchedIds = new Set(matchedCards.map(c => c.id));
    const events: EnemyMatchResult['events'] = [];
    const cardModifications: { cardId: string; changes: Partial<Card> }[] = [];

    // 1. Check Synapse Chain clears & Brain-Melt Overload!
    let overloadTriggered = false;
    if (state.synapseCardIds.length > 0) {
      const hitSynapse = state.synapseCardIds.filter(id => matchedIds.has(id));
      if (hitSynapse.length > 0) {
        state.synapseClearedCount += hitSynapse.length;
        state.synapseCardIds = state.synapseCardIds.filter(id => !matchedIds.has(id));
        if (
          state.synapseCardIds.length === 0 &&
          state.synapseClearedCount >= ALL_THE_BRAINS_CONFIG.synapseCount
        ) {
          overloadTriggered = true;
          state.overloadsTriggered += 1;
          state.synapseClearedCount = 0;
          state.synapseTimerMs = 0;
          state.synapseCooldownMs = 0;
          events.push({
            type: 'synapse_overload',
            multiplier: ALL_THE_BRAINS_CONFIG.overloadMultiplier,
            staggerMs: ALL_THE_BRAINS_CONFIG.overloadStaggerMs,
          });
        }
      }
    }

    // 2. Brainwave Audit — rewards switching match patterns, dampens autopilot repeats
    const pattern = classifyBrainwavePattern(matchedCards);
    let pointsMultiplier = 1;
    if (overloadTriggered) {
      pointsMultiplier = ALL_THE_BRAINS_CONFIG.overloadMultiplier;
    } else if (state.lastPattern !== null) {
      if (pattern === state.lastPattern) {
        pointsMultiplier = ALL_THE_BRAINS_CONFIG.auditDampenMultiplier;
        // Shift 1 trait on a random unlinked card to nudge adaptive play
        const synapseSet = new Set(state.synapseCardIds);
        const candidates = board.filter(
          c =>
            !matchedIds.has(c.id) &&
            !synapseSet.has(c.id) &&
            !c.isDud &&
            !c.isFaceDown &&
            !c.locked
        );
        if (candidates.length > 0) {
          const target = candidates[Math.floor(nextRandom(rng) * candidates.length)];
          const mutableAttrs = ['shape', 'color', 'number'] as const;
          const attr = mutableAttrs[Math.floor(nextRandom(rng) * mutableAttrs.length)];
          const options = (ATTRIBUTE_VALUES[attr] as readonly (string | number)[]).filter(
            v => v !== target[attr]
          );
          if (options.length > 0) {
            const nextVal = options[Math.floor(nextRandom(rng) * options.length)];
            cardModifications.push({
              cardId: target.id,
              changes: { [attr]: nextVal } as Partial<Card>,
            });
            events.push({
              type: 'attribute_changed',
              cardIds: [target.id],
              attribute: attr as AttributeName,
            });
          }
        }
      } else {
        pointsMultiplier = ALL_THE_BRAINS_CONFIG.outsmartMultiplier;
      }
    }
    state.lastPattern = pattern;

    return {
      pointsMultiplier,
      ...(overloadTriggered ? { staggerMs: ALL_THE_BRAINS_CONFIG.overloadStaggerMs } : {}),
      ...(cardModifications.length > 0 ? { cardModifications } : {}),
      events,
    };
  },

  getUIModifiers: (internalState): Partial<EnemyUIModifiers> => {
    const state = getHiveState(internalState);
    const auditedText = state.lastPattern
      ? `Avoid repeating ${PATTERN_LABELS[state.lastPattern]}`
      : 'Switch patterns for ×1.25';
    const hasSynapse = state.synapseCardIds.length > 0 && state.synapseTimerMs > 0;
    return {
      ...(hasSynapse
        ? {
            synapseCardIds: [...state.synapseCardIds],
            showCountdownCards: state.synapseCardIds.map(cardId => ({
              cardId,
              timeRemaining: Math.max(0, state.synapseTimerMs),
            })),
          }
        : {}),
      bossPhaseBadge: {
        label: hasSynapse ? 'SYNAPSE LINK' : 'BRAINWAVE AUDIT',
        tone: 'psychic',
        progress: hasSynapse
          ? `${state.synapseClearedCount}/${ALL_THE_BRAINS_CONFIG.synapseCount}`
          : undefined,
        detail: hasSynapse ? `Clear all 3 → ×2.5 + 6s Stagger` : auditedText,
      },
    };
  },
};

export function createAllTheBrains(): EnemyInstance {
  return composeEffects(
    {
      name: 'All the Brains',
      alienSlug: 'all-the-brains',
      legacyName: 'All the Brains',
      icon: 'lorc/brain',
      tier: 4,
      description:
        'Links 3 Synapse cards every 20s (clear all 3 for ×2.5 Overload + 6s Stagger!) & audits repeated match patterns (switch patterns for ×1.25!).',
      defeatConditionText: 'Match 10 times with 2+ All-Unique matches and zero mistakes',
    },
    [{ behavior: HiveMindEffect, config: {} }],
    (stats: RoundStats): boolean =>
      stats.totalMatches >= 10 && stats.allDifferentMatches >= 2 && stats.invalidMatches === 0
  );
}
