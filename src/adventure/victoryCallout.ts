import type { RunState } from './types';

export interface VictoryCalloutInput {
  stars: number | null; won?: boolean; allChallengesMastered?: boolean;
  endReason: RunState['endReason']; damageReceived: number; mistakes: number;
  hasHearts: boolean; heartsLeft: number | null;
  isBoss?: boolean; isElite?: boolean; isPerfectParryKo?: boolean;
  finalBlowDmg?: number; practice?: boolean; newBest?: boolean;
}

export interface VictoryCallout {
  headline: string;
  eyebrow: string;
  rankSeal: { label: string; accent: 'gold' | 'teal' | 'coral' } | null;
}

export const resolveVictoryCallout = ({
  stars, won, allChallengesMastered = false, endReason, damageReceived, mistakes,
  hasHearts, heartsLeft, isBoss = false, isElite = false, isPerfectParryKo = false,
  finalBlowDmg = 0, practice = false, newBest = false,
}: VictoryCalloutInput): VictoryCallout => {
  if (practice) return { headline: 'PRACTICE OVER', eyebrow: 'PRACTICE COMPLETE', rankSeal: null };

  const knockedOut = endReason === 'defeated';
  const noHealthLost = damageReceived <= 0;
  const downToOneHeart = !noHealthLost && hasHearts && heartsLeft === 1;
  const dmg = Math.round(finalBlowDmg);
  const blowEyebrow = dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : 'FOE DEFEATED';

  if (endReason === 'hearts' || won === false || (won === undefined && stars === 0)) {
    return { headline: 'DEFEATED', eyebrow: 'BATTLE OVER', rankSeal: null };
  }

  if (stars !== null) {
    const starTag = stars > 0 ? `+${stars} ★` : 'CLEAR';
    const seal = (fallback: NonNullable<VictoryCallout['rankSeal']>): NonNullable<VictoryCallout['rankSeal']> =>
      isBoss && knockedOut ? { label: 'BOSS DEFEATED', accent: 'gold' }
        : newBest ? { label: 'NEW RECORD', accent: 'coral' }
          : fallback;

    if (allChallengesMastered || stars >= 3) {
      if (noHealthLost) {
        const eyebrow = isPerfectParryKo && knockedOut ? `${starTag} · UNTOUCHED BLOCK KNOCK OUT`
          : isBoss && knockedOut ? `${starTag} · UNTOUCHED BOSS VICTORY`
            : hasHearts && mistakes === 0 ? `${starTag} · NO HEARTS LOST · ZERO MISTAKES`
              : hasHearts ? `${starTag} · NOT A SCRATCH`
                : allChallengesMastered ? `${starTag} · STAGE MASTERED`
                  : `${starTag} · ${blowEyebrow}`;
        return {
          headline: 'FLAWLESS VICTORY!',
          eyebrow,
          rankSeal: seal(
            allChallengesMastered ? { label: 'MASTERED', accent: 'gold' }
              : hasHearts ? { label: 'NO HEARTS LOST', accent: 'teal' }
                : { label: 'FLAWLESS', accent: 'gold' }
          ),
        };
      }
      if (downToOneHeart) {
        const eyebrow = isBoss && knockedOut ? `${starTag} · BOSS DEFEATED · 1 HEART LEFT`
          : isPerfectParryKo && knockedOut ? `${starTag} · LAST-HEART BLOCK KNOCK OUT`
            : `${starTag} · LAST HEART STANDING`;
        return { headline: 'CLUTCH VICTORY!', eyebrow, rankSeal: seal({ label: 'CLUTCH WIN', accent: 'coral' }) };
      }
      const eyebrow = isPerfectParryKo && knockedOut ? `${starTag} · BLOCK KNOCK OUT`
        : isBoss && knockedOut ? `${starTag} · BOSS DEFEATED`
          : allChallengesMastered ? `${starTag} · ALL CHALLENGES COMPLETE`
            : `${starTag} · ${blowEyebrow}`;
      return {
        headline: 'HEROIC VICTORY!',
        eyebrow,
        rankSeal: seal(allChallengesMastered ? { label: 'MASTERED', accent: 'gold' } : { label: 'CHALLENGE WIN', accent: 'gold' }),
      };
    }

    if (stars >= 1) {
      const eyebrow = isPerfectParryKo && knockedOut ? `${starTag} · PERFECT BLOCK KNOCK OUT`
        : isBoss && knockedOut ? `${starTag} · BOSS DEFEATED`
          : knockedOut ? `${starTag} · ${blowEyebrow}`
            : `${starTag} · BATTLE CLEAR`;
      return stars >= 2
        ? { headline: 'GREAT WORK!', eyebrow, rankSeal: seal(noHealthLost && hasHearts ? { label: 'NO HEARTS LOST', accent: 'teal' } : { label: 'GREAT WORK', accent: 'teal' }) }
        : { headline: 'NICE JOB!', eyebrow, rankSeal: seal({ label: 'NICE JOB', accent: 'teal' }) };
    }

    return {
      headline: isBoss ? 'BOSS DEFEATED!' : 'STAGE CLEARED!',
      eyebrow: knockedOut ? `OBJECTIVE COMPLETE · ${blowEyebrow}` : 'OBJECTIVE COMPLETE',
      rankSeal: seal({ label: 'CLEARED', accent: 'gold' }),
    };
  }

  // Starfall Summit (Starless Knockout Mode)
  const hitEyebrow = (fallback: string) => (dmg > 0 ? `FINAL HIT · ${dmg} DAMAGE` : fallback);
  if (isPerfectParryKo && knockedOut) {
    return { headline: 'PERFECT BLOCK KNOCK OUT!', eyebrow: noHealthLost ? 'UNTOUCHED COUNTER' : hitEyebrow('COUNTER FINISH'), rankSeal: null };
  }
  if (isBoss) {
    return { headline: noHealthLost ? 'FLAWLESS BOSS KNOCK OUT!' : 'BOSS DEFEATED!', eyebrow: noHealthLost ? 'NOT A SCRATCH' : hitEyebrow('ACT BOSS DEFEATED'), rankSeal: null };
  }
  if (isElite) {
    return { headline: noHealthLost ? 'FLAWLESS ELITE KNOCK OUT!' : 'ELITE DEFEATED!', eyebrow: noHealthLost ? 'NOT A SCRATCH' : hitEyebrow('ELITE DEFEATED'), rankSeal: null };
  }
  if (noHealthLost && mistakes === 0) return { headline: 'FLAWLESS VICTORY!', eyebrow: 'UNTOUCHED · FLOOR CLEARED', rankSeal: null };
  if (noHealthLost) return { headline: 'CLEAN VICTORY!', eyebrow: dmg > 0 ? `NOT A SCRATCH · ${dmg} DAMAGE` : 'NOT A SCRATCH', rankSeal: null };
  if (downToOneHeart) return { headline: 'CLUTCH VICTORY!', eyebrow: 'LAST HEART STANDING', rankSeal: null };
  return { headline: 'GREAT WORK!', eyebrow: hitEyebrow('FLOOR CLEARED'), rankSeal: null };
};
