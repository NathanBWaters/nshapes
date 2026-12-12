/**
 * Chrono-Architect Zero — Tier 4 Finale Overlord III (Time-Bending Relic Titan)
 *
 * Signature "Temporal Pendulum" Mechanics (from `docs/alien-invasion-bible.md`):
 *   - Swings cleanly between **HYPER-ERA** (15s) and **STASIS-ERA** (8s):
 *     * **HYPER-ERA**: Fight clock accelerates to `1.6×` speed, while every player match
 *       hits **`+50%` harder** (`×1.5`). Any Time-Shatter charges banked during Stasis-Era
 *       detonate on your next Hyper-Era match for massive burst damage (`+0.5×` per charge,
 *       up to `×3.5` total + `+1.5s` clock recovery per charge)!
 *     * **STASIS-ERA**: Fight clock **freezes** (`timerSpeedMultiplier: 0`, `stasisClockFreeze: true`)
 *       for 8 seconds while Temporal Ice locks up to 4 safe cards (strictly guaranteeing
 *       `>= 6` unlocked cards AND at least 1 valid Set remain on the board!). Every match
 *       landed during Stasis-Era charges **Time-Shatter** (`+1` charge, max 5) and thaws 1
 *       iced card early. When Stasis snaps back to Hyper-Era, all remaining Temporal Ice thaws!
 *   - **Parry Cadence (Chrono-Paradox)**: Alternates `2 Traits Different` (`exact_diff: 2`)
 *     and `Same Number` (`same_number`); landing a **Perfect Parry** steals **`+8s`** right
 *     out of Zero's hourglass!
 */
import type { Card } from '@/types';
import type {
  EffectBehavior,
  EnemyInstance,
  EnemyMatchResult,
  EnemyStartResult,
  EnemyTickResult,
  EnemyUIModifiers,
  RoundStats,
} from '@/types/enemy';
import { composeEffects, shuffleWithRng } from '../../enemyEffects';

export const CHRONO_ZERO_CONFIG = {
  hyperDurationMs: 15000,
  stasisDurationMs: 8000,
  hyperClockMult: 1.6,
  hyperDamageMult: 1.5,
  maxShatterCharges: 5,
  shatterBonusPerCharge: 0.5,
  shatterMaxTotalMult: 3.5,
  shatterTimeSecPerCharge: 1.5,
  maxTemporalIceCards: 4,
  minUnlockedCards: 6,
  perfectParryTimeStealSec: 8,
} as const;

export type ChronoEra = 'hyper' | 'stasis';

interface ChronoPendulumState {
  era: ChronoEra;
  eraMsLeft: number;
  stasisCharges: number;
  shatterPrimedCharges: number;
  stasisLockedIds: string[];
  shattersReleased: number;
}

const getChronoState = (internalState: Record<string, unknown>): ChronoPendulumState => {
  if (!internalState.chronoPendulum) {
    internalState.chronoPendulum = {
      era: 'hyper',
      eraMsLeft: CHRONO_ZERO_CONFIG.hyperDurationMs,
      stasisCharges: 0,
      shatterPrimedCharges: 0,
      stasisLockedIds: [],
      shattersReleased: 0,
    } satisfies ChronoPendulumState;
  }
  return internalState.chronoPendulum as ChronoPendulumState;
};

const isTriadAttrValid = (a: string | number, b: string | number, c: string | number): boolean =>
  (a === b && b === c) || (a !== b && b !== c && a !== c);

/** True if `cards` contains at least one valid 3-card Set (shape/color/number). */
function hasValidSelectableSet(cards: readonly Card[]): boolean {
  if (cards.length < 3) return false;
  for (let i = 0; i < cards.length - 2; i++) {
    for (let j = i + 1; j < cards.length - 1; j++) {
      for (let k = j + 1; k < cards.length; k++) {
        const a = cards[i];
        const b = cards[j];
        const c = cards[k];
        if (
          isTriadAttrValid(a.shape, b.shape, c.shape) &&
          isTriadAttrValid(a.color, b.color, c.color) &&
          isTriadAttrValid(a.number, b.number, c.number)
        ) {
          return true;
        }
      }
    }
  }
  return false;
}

/**
 * Pick up to `maxTemporalIceCards` cards across 2 rows to enter Temporal Ice without EVER
 * dropping unlocked playable cards below `minUnlockedCards` or eliminating the last valid Set.
 */
function pickSafeTemporalIceTargets(board: readonly Card[], rng?: () => number): string[] {
  const playable = board.filter(c => !c.isDud && !c.isFaceDown && !c.locked);
  if (playable.length <= CHRONO_ZERO_CONFIG.minUnlockedCards) return [];
  // Prefer cards in the first & last rows (2-row Temporal Ice band)
  const cols = board.length >= 15 ? 5 : 3;
  const twoRowCandidates = playable.filter(c => {
    const idx = board.findIndex(b => b.id === c.id);
    const row = Math.floor(idx / cols);
    return row === 0 || row === Math.floor((board.length - 1) / cols);
  });
  const pool = shuffleWithRng(
    twoRowCandidates.length > 0 ? twoRowCandidates : playable,
    rng
  );
  const chosen: string[] = [];
  let remaining = [...playable];

  for (const cand of pool) {
    if (chosen.length >= CHRONO_ZERO_CONFIG.maxTemporalIceCards) break;
    if (remaining.length - 1 < CHRONO_ZERO_CONFIG.minUnlockedCards) break;
    const nextRemaining = remaining.filter(c => c.id !== cand.id);
    if (hasValidSelectableSet(nextRemaining)) {
      chosen.push(cand.id);
      remaining = nextRemaining;
    }
  }
  return chosen;
}

const TemporalPendulumEffect: EffectBehavior = {
  onRoundStart: (_board, internalState): Partial<EnemyStartResult> => {
    internalState.chronoPendulum = {
      era: 'hyper',
      eraMsLeft: CHRONO_ZERO_CONFIG.hyperDurationMs,
      stasisCharges: 0,
      shatterPrimedCharges: 0,
      stasisLockedIds: [],
      shattersReleased: 0,
    } satisfies ChronoPendulumState;
    return {};
  },

  onTick: (deltaMs, board, internalState, _config, rng): Partial<EnemyTickResult> => {
    const state = getChronoState(internalState);
    state.eraMsLeft -= deltaMs;

    if (state.era === 'hyper') {
      if (state.eraMsLeft <= 0) {
        state.era = 'stasis';
        state.eraMsLeft = CHRONO_ZERO_CONFIG.stasisDurationMs;
        state.stasisCharges = 0;
        const iceIds = pickSafeTemporalIceTargets(board, rng);
        state.stasisLockedIds = iceIds;
        return {
          cardModifications: iceIds.map(cardId => ({
            cardId,
            changes: { locked: true, frozen: 1 },
          })),
          events: [
            {
              type: 'boss_phase_shift',
              phase: 'stasis',
              detail: 'STASIS-ERA · Clock frozen 8s — charge Time-Shatter!',
            },
          ],
        };
      }
      return {};
    }

    // STASIS-ERA active: prune any locked IDs no longer on board
    const boardIds = new Set(board.map(c => c.id));
    state.stasisLockedIds = state.stasisLockedIds.filter(id => boardIds.has(id));

    if (state.eraMsLeft <= 0) {
      const thawIds = [...state.stasisLockedIds];
      state.stasisLockedIds = [];
      state.era = 'hyper';
      state.eraMsLeft = CHRONO_ZERO_CONFIG.hyperDurationMs;
      state.shatterPrimedCharges = Math.min(
        CHRONO_ZERO_CONFIG.maxShatterCharges,
        state.shatterPrimedCharges + state.stasisCharges
      );
      state.stasisCharges = 0;
      return {
        cardModifications: thawIds.map(cardId => ({
          cardId,
          changes: { locked: false, frozen: undefined },
        })),
        events: [
          {
            type: 'boss_phase_shift',
            phase: 'hyper',
            detail:
              state.shatterPrimedCharges > 0
                ? `HYPER-ERA · Time-Shatter ×${state.shatterPrimedCharges} primed!`
                : 'HYPER-ERA · 1.6× clock, +50% damage!',
          },
        ],
      };
    }

    return {};
  },

  onValidMatch: (_matchedCards, board, internalState): Partial<EnemyMatchResult> => {
    const state = getChronoState(internalState);

    if (state.era === 'stasis') {
      state.stasisCharges = Math.min(
        CHRONO_ZERO_CONFIG.maxShatterCharges,
        state.stasisCharges + 1
      );
      // Matching during Stasis thaws 1 Temporal Ice card early so active play opens the board
      const boardIds = new Set(board.map(c => c.id));
      state.stasisLockedIds = state.stasisLockedIds.filter(id => boardIds.has(id));
      const thawId = state.stasisLockedIds.shift();
      return {
        pointsMultiplier: 1,
        ...(thawId
          ? {
              cardModifications: [
                { cardId: thawId, changes: { locked: false, frozen: undefined } },
              ],
            }
          : {}),
      };
    }

    // HYPER-ERA: base +50% damage + detonate any primed Time-Shatter Burst!
    if (state.shatterPrimedCharges > 0) {
      const charges = state.shatterPrimedCharges;
      state.shatterPrimedCharges = 0;
      state.shattersReleased += 1;
      const mult = Math.min(
        CHRONO_ZERO_CONFIG.shatterMaxTotalMult,
        Math.round(
          (CHRONO_ZERO_CONFIG.hyperDamageMult +
            charges * CHRONO_ZERO_CONFIG.shatterBonusPerCharge) *
            100
        ) / 100
      );
      const timeBonus = Math.min(
        8,
        Math.round(charges * CHRONO_ZERO_CONFIG.shatterTimeSecPerCharge)
      );
      return {
        pointsMultiplier: mult,
        timeDelta: timeBonus,
        events: [{ type: 'time_shatter', charges, multiplier: mult }],
      };
    }

    return {
      pointsMultiplier: CHRONO_ZERO_CONFIG.hyperDamageMult,
    };
  },

  getUIModifiers: (internalState): Partial<EnemyUIModifiers> => {
    const state = getChronoState(internalState);
    const secLeft = Math.max(1, Math.ceil(state.eraMsLeft / 1000));
    if (state.era === 'stasis') {
      return {
        timerSpeedMultiplier: 0,
        stasisClockFreeze: true,
        bossPhaseBadge: {
          label: 'STASIS-ERA',
          tone: 'stasis',
          progress: `${secLeft}s · ⚡${state.stasisCharges}`,
          detail: 'Clock Frozen · Matches charge Time-Shatter',
        },
      };
    }
    const primed = state.shatterPrimedCharges;
    const primedMult = Math.min(
      CHRONO_ZERO_CONFIG.shatterMaxTotalMult,
      CHRONO_ZERO_CONFIG.hyperDamageMult + primed * CHRONO_ZERO_CONFIG.shatterBonusPerCharge
    );
    return {
      timerSpeedMultiplier: CHRONO_ZERO_CONFIG.hyperClockMult,
      stasisClockFreeze: false,
      bossPhaseBadge: {
        label: primed > 0 ? 'TIME-SHATTER READY' : 'HYPER-ERA',
        tone: 'hyper',
        progress: `${secLeft}s`,
        detail:
          primed > 0
            ? `Next match ×${primedMult.toFixed(1)}!`
            : '1.6× Clock · +50% Match DMG',
      },
    };
  },
};

export function createChronoArchitectZero(): EnemyInstance {
  return composeEffects(
    {
      name: 'Chrono-Architect Zero',
      alienSlug: 'chrono-architect-zero',
      legacyName: 'Chrono-Architect Zero',
      icon: 'lorc/hourglass',
      tier: 4,
      description:
        'Swings between HYPER-ERA (15s: 1.6× clock, +50% DMG) and STASIS-ERA (8s: clock frozen, Temporal Ice & Time-Shatter burst charge!).',
      defeatConditionText: 'Match 10 times with 15s+ left on the clock and zero mistakes',
    },
    [{ behavior: TemporalPendulumEffect, config: {} }],
    (stats: RoundStats): boolean =>
      stats.totalMatches >= 10 && stats.timeRemaining >= 15 && stats.invalidMatches === 0
  );
}
