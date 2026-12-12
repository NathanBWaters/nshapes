import type { RunState } from './types';

export interface VictoryCalloutInput {
  /** Earned challenge stars in Adventure Mode (0+ on victory, 0 on defeat), or `null` in starless modes (Starfall Summit) */
  stars: number | null;
  /** Explicit cleared flag in Adventure Mode (distinguishes a 0-challenge-star victory from defeat) */
  won?: boolean;
  /** True when all Optional Challenges on the stage have now been mastered */
  allChallengesMastered?: boolean;
  /** How the fight ended */
  endReason: RunState['endReason'];
  /** Total health lost during this fight (`run.roundStats.damageReceived`) */
  damageReceived: number;
  /** Invalid selections made during this fight (`run.mistakes`) */
  mistakes: number;
  /** Whether this fight tracks player hearts (`hearts !== null && maxHearts > 0`) */
  hasHearts: boolean;
  /** Hearts remaining at fight end (`run.hearts`) */
  heartsLeft: number | null;
  /** Boss encounter (`level.isBoss`) */
  isBoss?: boolean;
  /** Elite encounter (Starfall Summit elites) */
  isElite?: boolean;
  /** Final blow landed via a Perfect Parry */
  isPerfectParryKo?: boolean;
  /** Final Set damage (for knockout eyebrows) */
  finalBlowDmg?: number;
  /** Practice / sandbox run */
  practice?: boolean;
  /** Beat prior best DPM on this level (for LevelResults rank seal) */
  newBest?: boolean;
}

export interface VictoryCallout {
  /** Primary victory headline (shared between KillCamOverlay and LevelResults) */
  headline: string;
  /** Secondary context eyebrow shown above the KillCam headline */
  eyebrow: string;
  /** Wax-stamped rank seal on LevelResults (null for practice or defeat) */
  rankSeal: { label: string; accent: 'gold' | 'teal' | 'coral' } | null;
}

/**
 * Resolve honest, star-aware victory copy shared by the end-of-fight KillCam
 * banner and the LevelResults crest so they never contradict each other.
 *
 * Adventure Mode (1–3★):
 * - 1★ → "NICE JOB!" (never "FLAWLESS", never "FOE VANQUISHED" on survival)
 * - 2★ → "GREAT WORK!"
 * - 3★ without losing health → "FLAWLESS VICTORY!"
 * - 3★ after losing health, down to 1♥ → "CLUTCH VICTORY!"
 * - 3★ after losing health (>1♥ left) → "HEROIC VICTORY!"
 *
 * Starless modes (Starfall Summit, `stars === null`):
 * - Distinguishes untouched/flawless clears, 1♥ clutches, bosses, elites, and Perfect Parry K.O.s.
 */
export const resolveVictoryCallout = ({
  stars,
  won,
  allChallengesMastered = false,
  endReason,
  damageReceived,
  mistakes,
  hasHearts,
  heartsLeft,
  isBoss = false,
  isElite = false,
  isPerfectParryKo = false,
  finalBlowDmg = 0,
  practice = false,
  newBest = false,
}: VictoryCalloutInput): VictoryCallout => {
  if (practice) {
    return {
      headline: 'PRACTICE OVER',
      eyebrow: 'PRACTICE COMPLETE',
      rankSeal: null,
    };
  }

  const knockedOut = endReason === 'defeated';
  const noHealthLost = damageReceived <= 0;
  const downToOneHeart = !noHealthLost && hasHearts && heartsLeft === 1;
  const dmg = Math.round(finalBlowDmg);
  const blowEyebrow = dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'FOE DEFEATED';

  const isAdventureDefeat =
    endReason === 'hearts' ||
    (won === false) ||
    (won === undefined && stars === 0);

  // Defeat
  if (isAdventureDefeat) {
    return {
      headline: 'DEFEATED',
      eyebrow: 'BATTLE OVER',
      rankSeal: null,
    };
  }

  // ── Adventure Mode (Main Objective + 1–5★ Optional Challenges) ────────────
  if (stars !== null) {
    const starTag = stars > 0 ? `+${stars} ★` : 'CLEAR';

    if (allChallengesMastered || stars >= 3) {
      if (noHealthLost) {
        const eyebrow = isPerfectParryKo && knockedOut
          ? `${starTag} · UNTOUCHED BLOCK KNOCK OUT`
          : isBoss && knockedOut
            ? `${starTag} · UNTOUCHED BOSS VICTORY`
            : hasHearts && mistakes === 0
              ? `${starTag} · NO HEARTS LOST · ZERO MISTAKES`
              : hasHearts
                ? `${starTag} · NOT A SCRATCH`
                : allChallengesMastered
                  ? `${starTag} · STAGE MASTERED`
                  : `${starTag} · ${blowEyebrow}`;
        const rankSeal: VictoryCallout['rankSeal'] = isBoss && knockedOut
          ? { label: 'BOSS DEFEATED', accent: 'gold' }
          : newBest
            ? { label: 'NEW RECORD', accent: 'coral' }
            : allChallengesMastered
              ? { label: 'MASTERED', accent: 'gold' }
              : hasHearts
                ? { label: 'NO HEARTS LOST', accent: 'teal' }
                : { label: 'FLAWLESS', accent: 'gold' };
        return { headline: 'FLAWLESS VICTORY!', eyebrow, rankSeal };
      }

      if (downToOneHeart) {
        const eyebrow = isBoss && knockedOut
          ? `${starTag} · BOSS DEFEATED · 1 HEART LEFT`
          : isPerfectParryKo && knockedOut
            ? `${starTag} · LAST-HEART BLOCK KNOCK OUT`
            : `${starTag} · LAST HEART STANDING`;
        const rankSeal: VictoryCallout['rankSeal'] = isBoss && knockedOut
          ? { label: 'BOSS DEFEATED', accent: 'gold' }
          : newBest
            ? { label: 'NEW RECORD', accent: 'coral' }
            : { label: 'CLUTCH WIN', accent: 'coral' };
        return { headline: 'CLUTCH VICTORY!', eyebrow, rankSeal };
      }

      const eyebrow = isPerfectParryKo && knockedOut
        ? `${starTag} · BLOCK KNOCK OUT`
        : isBoss && knockedOut
          ? `${starTag} · BOSS DEFEATED`
          : allChallengesMastered
            ? `${starTag} · ALL CHALLENGES COMPLETE`
            : `${starTag} · ${blowEyebrow}`;
      const rankSeal: VictoryCallout['rankSeal'] = isBoss && knockedOut
        ? { label: 'BOSS DEFEATED', accent: 'gold' }
        : newBest
          ? { label: 'NEW RECORD', accent: 'coral' }
          : allChallengesMastered
            ? { label: 'MASTERED', accent: 'gold' }
            : { label: 'CHALLENGE WIN', accent: 'gold' };
      return { headline: 'HEROIC VICTORY!', eyebrow, rankSeal };
    }

    if (stars >= 2) {
      const eyebrow = isPerfectParryKo && knockedOut
        ? `${starTag} · PERFECT BLOCK KNOCK OUT`
        : isBoss && knockedOut
          ? `${starTag} · BOSS DEFEATED`
          : knockedOut
            ? `${starTag} · ${blowEyebrow}`
            : `${starTag} · BATTLE CLEAR`;
      const rankSeal: VictoryCallout['rankSeal'] = isBoss && knockedOut
        ? { label: 'BOSS DEFEATED', accent: 'gold' }
        : newBest
          ? { label: 'NEW RECORD', accent: 'coral' }
          : noHealthLost && hasHearts
            ? { label: 'NO HEARTS LOST', accent: 'teal' }
            : { label: 'GREAT WORK', accent: 'teal' };
      return { headline: 'GREAT WORK!', eyebrow, rankSeal };
    }

    if (stars === 1) {
      const eyebrow = isPerfectParryKo && knockedOut
        ? `${starTag} · PERFECT BLOCK KNOCK OUT`
        : isBoss && knockedOut
          ? `${starTag} · BOSS DEFEATED`
          : knockedOut
            ? `${starTag} · ${blowEyebrow}`
            : `${starTag} · BATTLE CLEAR`;
      const rankSeal: VictoryCallout['rankSeal'] = isBoss && knockedOut
        ? { label: 'BOSS DEFEATED', accent: 'gold' }
        : newBest
          ? { label: 'NEW RECORD', accent: 'coral' }
          : { label: 'NICE JOB', accent: 'teal' };
      return { headline: 'NICE JOB!', eyebrow, rankSeal };
    }

    // Cleared Main Objective (0 new optional challenge stars this run)
    return {
      headline: isBoss ? 'BOSS DEFEATED!' : 'STAGE CLEARED!',
      eyebrow: knockedOut ? `OBJECTIVE COMPLETE · ${blowEyebrow}` : 'OBJECTIVE COMPLETE',
      rankSeal: isBoss && knockedOut
        ? { label: 'BOSS DEFEATED', accent: 'gold' }
        : newBest
          ? { label: 'NEW RECORD', accent: 'coral' }
          : { label: 'CLEARED', accent: 'gold' },
    };
  }

  // ── Starfall Summit (Starless Knockout Mode) ──────────────────────────────
  if (isPerfectParryKo && knockedOut) {
    return {
      headline: 'PERFECT BLOCK KNOCK OUT!',
      eyebrow: noHealthLost ? 'UNTOUCHED COUNTER' : dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'COUNTER FINISH',
      rankSeal: null,
    };
  }

  if (isBoss) {
    return {
      headline: noHealthLost ? 'FLAWLESS BOSS KNOCK OUT!' : 'BOSS DEFEATED!',
      eyebrow: noHealthLost ? 'NOT A SCRATCH' : dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'ACT BOSS DEFEATED',
      rankSeal: null,
    };
  }

  if (isElite) {
    return {
      headline: noHealthLost ? 'FLAWLESS ELITE KNOCK OUT!' : 'ELITE DEFEATED!',
      eyebrow: noHealthLost ? 'NOT A SCRATCH' : dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'ELITE DEFEATED',
      rankSeal: null,
    };
  }

  if (noHealthLost && mistakes === 0) {
    return {
      headline: 'FLAWLESS VICTORY!',
      eyebrow: 'UNTOUCHED · FLOOR CLEARED',
      rankSeal: null,
    };
  }

  if (noHealthLost) {
    return {
      headline: 'CLEAN VICTORY!',
      eyebrow: dmg > 0 ? `NOT A SCRATCH · ${dmg} DAMAGE` : 'NOT A SCRATCH',
      rankSeal: null,
    };
  }

  if (downToOneHeart) {
    return {
      headline: 'CLUTCH VICTORY!',
      eyebrow: 'LAST HEART STANDING',
      rankSeal: null,
    };
  }

  return {
    headline: 'GREAT WORK!',
    eyebrow: dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'FLOOR CLEARED',
    rankSeal: null,
  };
};
