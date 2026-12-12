import { useCallback, useMemo, useRef, useState } from 'react';
import {
  EnemyAmbientMood,
  EnemyReactionEvent,
  EnemyReactionType,
  resolveEnemyAmbientMood,
} from '@/utils/enemyAnimations';
import { isNaturallySleepyEnemy } from '@/components/enemies/enemyRegistry';
import type { HitKind, HitTier } from '@/utils/motion';

export interface EnemyConductorReactionMeta {
  hitTier?: HitTier;
  hitKind?: HitKind;
  moveKind?: string;
  /** Actual numeric player damage dealt on this hit (drives 1–50 / 51–199 / 200+ alien hit poses). */
  damage?: number;
  /** True on the primary lead beat of a match cascade (false on smaller after-effect follow-ups). */
  isLeadBeat?: boolean;
}

export interface EnemyConductorReactionEvent extends EnemyReactionEvent, EnemyConductorReactionMeta {}

interface UseEnemyConductorOptions {
  enemyName?: string | null;
  hp?: number;
  maxHp?: number;
  isBoss?: boolean;
  inactivityRatio?: number;
  isActiveCombat?: boolean;
}

interface EnemyConductorState {
  mood: EnemyAmbientMood;
  reaction: EnemyConductorReactionEvent | null;
  /** Numeric damage dealt on the latest `pain` / `crit_pain` reaction (or `null` before first hit). */
  lastHitDamage: number | null;
  /** Monotonic counter incremented on every `pain` / `crit_pain` reaction for reliable hit re-triggers. */
  hitReactionNonce: number;
  triggerReaction: (type: EnemyReactionType, meta?: EnemyConductorReactionMeta) => void;
}

/**
 * Orchestrates live enemy moods, progressive low-HP battle wear, and combat reactions
 * (hit recoil on player match, wicked gloat on player mistake, fierce lunge on enemy ability).
 */
export function useEnemyConductor(options: UseEnemyConductorOptions): EnemyConductorState {
  const {
    enemyName,
    hp,
    maxHp = 100,
    isBoss = false,
    inactivityRatio = 0,
    isActiveCombat = true,
  } = options;

  const [reaction, setReaction] = useState<EnemyConductorReactionEvent | null>(null);
  const [lastHitDamage, setLastHitDamage] = useState<number | null>(null);
  const [hitReactionNonce, setHitReactionNonce] = useState(0);
  const reactionCounterRef = useRef(0);
  const hitNonceRef = useRef(0);

  const naturallySleepy = isNaturallySleepyEnemy(enemyName);

  const emitReaction = useCallback((type: EnemyReactionType, meta?: EnemyConductorReactionMeta) => {
    reactionCounterRef.current += 1;
    setReaction(meta ? { type, id: reactionCounterRef.current, ...meta } : { type, id: reactionCounterRef.current });
    if (type === 'pain' || type === 'crit_pain') {
      hitNonceRef.current += 1;
      setHitReactionNonce(hitNonceRef.current);
      if (typeof meta?.damage === 'number' && Number.isFinite(meta.damage) && meta.damage > 0) {
        setLastHitDamage(meta.damage);
      } else {
        setLastHitDamage(null);
      }
    }
  }, []);

  const mood = useMemo(
    () =>
      resolveEnemyAmbientMood({
        hp,
        maxHp,
        isBoss,
        inactivityRatio,
        isActiveCombat,
        naturallySleepy,
      }),
    [hp, maxHp, isBoss, inactivityRatio, isActiveCombat, naturallySleepy]
  );

  return useMemo(
    () => ({
      mood,
      reaction,
      lastHitDamage,
      hitReactionNonce,
      triggerReaction: emitReaction,
    }),
    [mood, reaction, lastHitDamage, hitReactionNonce, emitReaction]
  );
}
