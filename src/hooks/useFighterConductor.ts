import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  FighterAmbientMood,
  getFighterHealthState,
  resolveFighterAmbientMood,
} from '@/utils/fighterAnimations';
import { resolveRigEmotion } from '@/rig/emotions';
import type { RigEmotionId, RigReactionType } from '@/rig/types';

interface UseFighterConductorOptions {
  health: number;
  maxHealth: number;
  remainingTime?: number;
  score?: number;
  targetScore?: number;
  isActiveRound?: boolean;
  /** True while the enemy is winding up an attack that can be counter-parried */
  isParryWindow?: boolean;
  /** True when the fighter currently has a Grace / shield protection active */
  hasShield?: boolean;
}

export type FighterConductorReactionType = RigReactionType;

export interface FighterConductorReactionEvent {
  type: FighterConductorReactionType;
  id: number;
  releaseMs?: number;
  /** Optional fine-grained gameplay emotion override (e.g. `mistake_oops` on invalid Set) */
  emotion?: RigEmotionId;
}

interface TriggerMatchOptions {
  /** Match used a Grace to forgive 1 mismatched attribute */
  isGraceMatch?: boolean;
  /** Match triggered explosion, laser, ricochet, echo, or big multi-card clear */
  isMegaMatch?: boolean;
  /** Match also healed the fighter */
  didHeal?: boolean;
  /** Fire dedicated Set-launch `'throw'` lunge on normal Sets (`[FX-09]`) */
  useThrow?: boolean;
  /** Dynamic cheer release delay (ms) synced to Set flight time (`[FX-23]`) */
  releaseMs?: number;
  /** Match landed a Counter-Parry or Golden Perfect Parry */
  isParry?: boolean;
  isPerfectParry?: boolean;
}

interface TriggerMistakeOptions {
  /** Mistake damage was prevented by a Grace / Second Chance */
  savedByGrace?: boolean;
  /** True when triggered by an invalid Set tap (shows `mistake_oops` while keeping `'pain'` FX) */
  isInvalidSet?: boolean;
}

/**
 * Coordinates the live fighter's ambient mood, rich 23-state gameplay emotion, streak counter,
 * automatic HP-delta reactions (e.g. bomb/enemy tick damage or passive healing), and discrete
 * match/mistake/parry/block events.
 */
export function useFighterConductor({
  health,
  maxHealth,
  remainingTime,
  score = 0,
  targetScore = 0,
  isActiveRound = true,
  isParryWindow = false,
  hasShield = false,
}: UseFighterConductorOptions) {
  const [reaction, setReaction] = useState<FighterConductorReactionEvent | null>(null);
  const [selectedCount, setSelectedCount] = useState<number>(0);
  const [isBoardIdle, setIsBoardIdle] = useState<boolean>(false);
  const [streak, setStreak] = useState<number>(0);

  const reactionCounterRef = useRef<number>(0);
  const prevHealthRef = useRef<number>(health);
  const lastManualReactionAtRef = useRef<number>(0);
  const streakRef = useRef<number>(0);

  const fireReaction = useCallback(
    (
      type: FighterConductorReactionType,
      meta?: { releaseMs?: number; emotion?: RigEmotionId }
    ) => {
      reactionCounterRef.current += 1;
      lastManualReactionAtRef.current = Date.now();
      const event: FighterConductorReactionEvent = {
        type,
        id: reactionCounterRef.current,
      };
      if (meta?.releaseMs !== undefined) event.releaseMs = meta.releaseMs;
      if (meta?.emotion !== undefined) event.emotion = meta.emotion;
      setReaction(event);
    },
    []
  );

  // Automatically react to external HP changes (bomb/enemy tick damage or passive heal)
  useEffect(() => {
    const prev = prevHealthRef.current;
    prevHealthRef.current = health;

    if (!isActiveRound || health === prev) {
      return;
    }

    const elapsedSinceManual = Date.now() - lastManualReactionAtRef.current;
    if (health < prev) {
      streakRef.current = 0;
      setStreak(0);
      if (elapsedSinceManual > 120) {
        fireReaction('pain', { emotion: 'pain_wince' });
      }
    } else if (health > prev) {
      if (elapsedSinceManual > 120) {
        fireReaction('heal', { emotion: 'heal_bliss' });
      }
    }
  }, [health, isActiveRound, fireReaction]);

  const triggerMatch = useCallback(
    (opts: TriggerMatchOptions = {}) => {
      const nextStreak = streakRef.current + 1;
      streakRef.current = nextStreak;
      setStreak(nextStreak);
      setIsBoardIdle(false);

      // Every Set gets the same cheer (a hop released when the Set lands); a streak only
      // makes it higher (the avatar reads `streak`), and what a big Set sets off celebrates
      // on its own when it lands. The full spin is kept for the 5-pets easter egg.
      if (opts.isPerfectParry) {
        fireReaction('perfect_parry', { emotion: 'counter_parry', releaseMs: opts.releaseMs });
      } else if (opts.isParry) {
        fireReaction('parry', { emotion: 'counter_parry', releaseMs: opts.releaseMs });
      } else if (opts.didHeal) {
        fireReaction('heal', { emotion: 'heal_bliss' });
      } else if (opts.isGraceMatch) {
        // Near-miss saved by Grace!
        fireReaction('relief', { emotion: 'grace_relief' });
      } else if (opts.useThrow && !opts.isMegaMatch && nextStreak < 3) {
        // [FX-09]: Dedicated directional Set-launch throw lunge on normal Sets;
        // streaks >= 3 & mega-matches celebrate with an impact-synced cheer hop ([FX-23]).
        fireReaction('throw', { emotion: 'attack_fierce' });
      } else {
        fireReaction(
          'joy',
          opts.releaseMs !== undefined
            ? { releaseMs: opts.releaseMs, emotion: nextStreak >= 3 ? 'fired_up' : 'ecstatic_joy' }
            : { emotion: nextStreak >= 3 ? 'fired_up' : 'ecstatic_joy' }
        );
      }
    },
    [fireReaction]
  );

  const triggerMistake = useCallback(
    (opts: TriggerMistakeOptions = {}) => {
      streakRef.current = 0;
      setStreak(0);
      setIsBoardIdle(false);

      if (opts.savedByGrace) {
        fireReaction('relief', { emotion: 'grace_relief' });
      } else if (opts.isInvalidSet === false) {
        fireReaction('pain', { emotion: 'pain_wince' });
      } else {
        // Preserve `'pain'` reaction type & FX overlay for backward compatibility while
        // giving SkeletalRigRenderer the distinct wide-eyed `mistake_oops` expression!
        fireReaction('pain', { emotion: 'mistake_oops' });
      }
    },
    [fireReaction]
  );

  const triggerParry = useCallback(
    (perfect = false) => {
      setIsBoardIdle(false);
      fireReaction(perfect ? 'perfect_parry' : 'parry', { emotion: 'counter_parry' });
    },
    [fireReaction]
  );

  const triggerBlock = useCallback(() => {
    setIsBoardIdle(false);
    fireReaction('block', { emotion: 'shield_block' });
  }, [fireReaction]);

  const triggerConfident = useCallback(() => {
    setIsBoardIdle(false);
    fireReaction('confident', { emotion: 'confident' });
  }, [fireReaction]);

  const triggerPowerup = useCallback(() => {
    fireReaction('powerup', { emotion: 'powerup_hype' });
  }, [fireReaction]);

  const triggerHint = useCallback(() => {
    setIsBoardIdle(false);
    fireReaction('hint', { emotion: 'aha_hint' });
  }, [fireReaction]);

  const triggerHeal = useCallback(() => {
    fireReaction('heal', { emotion: 'heal_bliss' });
  }, [fireReaction]);

  const triggerEntrance = useCallback(() => {
    streakRef.current = 0;
    setStreak(0);
    setSelectedCount(0);
    setIsBoardIdle(false);
    fireReaction('entrance', { emotion: 'confident' });
  }, [fireReaction]);

  const handleSelectedCountChange = useCallback((count: number) => {
    setSelectedCount(count);
    if (count > 0) {
      setIsBoardIdle(false);
    }
  }, []);

  const mood: FighterAmbientMood = useMemo(
    () =>
      resolveFighterAmbientMood({
        health,
        remainingTime,
        score,
        targetScore,
        selectedCount,
        streak,
        isBoardIdle,
      }),
    [health, remainingTime, score, targetScore, selectedCount, streak, isBoardIdle]
  );

  const healthState = useMemo(
    () => getFighterHealthState(health, maxHealth),
    [health, maxHealth]
  );

  const emotion: RigEmotionId = useMemo(
    () =>
      resolveRigEmotion({
        healthState,
        mood,
        streak,
        isParryWindow,
        hasShield,
      }),
    [healthState, mood, streak, isParryWindow, hasShield]
  );

  return useMemo(
    () => ({
      reaction,
      mood,
      emotion,
      streak,
      setSelectedCount: handleSelectedCountChange,
      setIsBoardIdle,
      triggerReaction: fireReaction,
      triggerMatch,
      triggerMistake,
      triggerParry,
      triggerBlock,
      triggerConfident,
      triggerPowerup,
      triggerHint,
      triggerHeal,
      triggerEntrance,
    }),
    [
      reaction,
      mood,
      emotion,
      streak,
      handleSelectedCountChange,
      fireReaction,
      triggerMatch,
      triggerMistake,
      triggerParry,
      triggerBlock,
      triggerConfident,
      triggerPowerup,
      triggerHint,
      triggerHeal,
      triggerEntrance,
    ]
  );
}
