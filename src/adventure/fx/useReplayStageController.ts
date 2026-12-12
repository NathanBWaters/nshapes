/**
 * Shared Live-Audio & Creature-Reaction Replay Stage Controller
 * (`useReplayStageController`).
 *
 * Centralizes what was previously duplicated (or missing!) across
 * `HighlightStageModal`, `SpectatorReplayModal`, and `HighlightReelModal`:
 *  1. `useAnchors` + `useFightFx` WITH live combat audio `onSegment`
 *     (`playSounds(soundsFor(...))` + `band.fighterCall(...)`), matching
 *     `AdventureRun.tsx` so gameplay replays and exported videos have full
 *     combat SFX & weapon voices.
 *  2. Unified `onLand(beat)` reaction bus driving real `FighterAvatar`
 *     16-bone skeletal reactions, `EnemyAvatar` hit/crit/attack/taunt
 *     reactions, and viewport-scaled `useCombatShake`.
 *  3. Leak-proof `fxClock.slow` save/restore on close or unmount.
 *  4. Battery-safe `useAppActive()` gating and `registerInterval(...)`
 *     helper for continuous timeline playback.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CharacterName, Weapon } from '@/types';
import type { EnemyAvatarReactionEvent } from '@/components/enemies/EnemyAvatar';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { band } from '@/audio';
import { playSounds, soundsFor } from '@/audio/fightAudio';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { registerInterval } from '@/utils/perfWatchdog';
import type { RunEvent } from '../types';
import { useAnchors } from './anchors';
import { combatShakeKindOf, hitKindOf } from './catalog';
import { fxClock } from './clock';
import { scriptFor } from './script';
import type { Beat } from './types';
import { useFightFx } from './useFightFx';

export interface ReplayStageControllerOptions {
  /** Whether the replay host modal/stage is currently visible/active. */
  active: boolean;
  /** Playback speed multiplier (`0.5` slow-mo, `1` normal, `2` fast). Default `1`. */
  speed?: number;
  /** Enable live combat SFX & weapon voices via `playSounds(soundsFor(...))`. Default `true`. */
  audioEnabled?: boolean;
  /** Active fighter name for scale-locked vocal calls (`band.fighterCall`). */
  fighter?: CharacterName;
  /** Current equipped weapon IDs for accurate weapon voice routing in `soundsFor`. */
  weaponIds?: readonly string[];
  /** Current combo count for ascending streak audio pitch. */
  combo?: number;
  /** Stage width in px for viewport-scaled screen shake. Default `360`. */
  stageWidth?: number;
  /** Explicit reduced-motion override (combined with OS `useReducedMotion()`). */
  reducedMotion?: boolean;
  /** Optional consumer callback fired when each beat lands. */
  onLand?: (beat: Beat) => void;
}

export interface PlayReplayEventsOptions {
  weapons: readonly Weapon[];
  combo?: number;
  fighter?: CharacterName;
  /** Optional speed override applied immediately to `fxClock.slow` before scripting. */
  speed?: number;
  /** Reset prior beats/ghosts before playing this script (default `false`). */
  resetFirst?: boolean;
  /** Total damage dealt across the turn so the lead enemy stamp matches the Damage Bar. */
  turnDamage?: number;
}

export function useReplayStageController(options: ReplayStageControllerOptions) {
  const {
    active,
    speed = 1,
    audioEnabled = true,
    fighter,
    weaponIds,
    combo = 0,
    stageWidth = 360,
    reducedMotion: reducedOverride,
    onLand: consumerOnLand,
  } = options;

  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const reducedMotion = Boolean(reducedOverride ?? osReduced);
  const anchors = useAnchors();

  const [fighterReaction, setFighterReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [enemyReaction, setEnemyReaction] = useState<EnemyAvatarReactionEvent | null>(null);
  const reactionSeqRef = useRef(0);
  const savedSlowRef = useRef<number | null>(null);

  const fighterRef = useRef<CharacterName | undefined>(fighter);
  fighterRef.current = fighter;
  const weaponIdsRef = useRef<readonly string[]>(weaponIds ?? []);
  weaponIdsRef.current = weaponIds ?? [];
  const comboRef = useRef<number>(combo);
  comboRef.current = combo;
  const audioEnabledRef = useRef<boolean>(audioEnabled);
  audioEnabledRef.current = audioEnabled;
  const stageWidthRef = useRef<number>(stageWidth);
  stageWidthRef.current = stageWidth;
  const consumerOnLandRef = useRef(consumerOnLand);
  consumerOnLandRef.current = consumerOnLand;
  const reducedRef = useRef<boolean>(reducedMotion);
  reducedRef.current = reducedMotion;

  const { shakeStyle, triggerCombatShake, cancelCombatShake } = useCombatShake({
    enabled: active && !reducedMotion,
    reduced: reducedMotion,
    stageW: stageWidth,
  });
  const triggerShakeRef = useRef(triggerCombatShake);
  triggerShakeRef.current = triggerCombatShake;

  const pushFighterReaction = useCallback(
    (
      type: FighterAvatarReactionEvent['type'],
      extra?: Omit<FighterAvatarReactionEvent, 'type' | 'id'>,
    ) => {
      reactionSeqRef.current += 1;
      setFighterReaction({ type, id: reactionSeqRef.current, ...extra });
    },
    [],
  );

  const pushEnemyReaction = useCallback(
    (
      type: EnemyAvatarReactionEvent['type'],
      extra?: Omit<EnemyAvatarReactionEvent, 'type' | 'id'>,
    ) => {
      reactionSeqRef.current += 1;
      setEnemyReaction({ type, id: reactionSeqRef.current, ...extra });
    },
    [],
  );

  const handleLand = useCallback(
    (beat: Beat) => {
      const { row, tier } = beat;
      const evType = beat.event.type;

      const shakeKind = evType === 'board_wipe' ? 'large' : combatShakeKindOf(evType, tier);
      if (!beat.quiet && shakeKind) {
        triggerShakeRef.current(shakeKind, stageWidthRef.current);
      }

      // Mirror AdventureRun's unified fighter reaction mapping
      if (evType === 'parry' || evType === 'perfect_parry') {
        pushFighterReaction(evType);
      } else if (evType === 'thick_hide' || evType === 'free_mistake' || evType === 'shield_blocked') {
        pushFighterReaction('block');
      } else if (evType === 'hurt' || evType === 'foe_strike') {
        pushFighterReaction('pain', { emotion: 'pain_wince' });
      } else if (
        evType === 'slot_empower' ||
        evType === 'shading_on' ||
        evType === 'shading_quenched' ||
        evType === 'board_wipe'
      ) {
        pushFighterReaction('powerup');
      } else {
        switch (row.fighter) {
          case 'ecstatic':
            pushFighterReaction('ecstatic');
            break;
          case 'parry':
            pushFighterReaction('parry');
            break;
          case 'perfect_parry':
            pushFighterReaction('perfect_parry');
            break;
          case 'pain':
            pushFighterReaction('pain', { emotion: 'pain_wince' });
            break;
          case 'heal':
            pushFighterReaction('heal');
            break;
          case 'powerup':
            pushFighterReaction('powerup');
            break;
          case 'entrance':
            pushFighterReaction('entrance');
            break;
        }
      }

      // Mirror AdventureRun's unified enemy reaction mapping
      const hitDamage = beat.displayDamage ?? beat.damage;
      switch (row.enemy) {
        case 'criticalHit':
          pushEnemyReaction('crit_pain', {
            hitTier: tier,
            hitKind: hitKindOf(evType),
            moveKind: evType,
            damage: hitDamage,
            isLeadBeat: beat.lead,
          });
          break;
        case 'hit':
          pushEnemyReaction('pain', {
            hitTier: tier,
            hitKind: hitKindOf(evType),
            moveKind: evType,
            damage: hitDamage,
            isLeadBeat: beat.lead,
          });
          break;
        case 'gloat':
          pushEnemyReaction('taunt');
          break;
        case 'attack':
          pushEnemyReaction('attack');
          break;
        case 'regen':
          pushEnemyReaction('regen');
          break;
        case 'entrance':
          pushEnemyReaction('entrance');
          break;
      }

      // Short scale-locked fighter vocal calls synced to landed beats
      if (audioEnabledRef.current && fighterRef.current && typeof band?.fighterCall === 'function') {
        if (evType === 'parry' || evType === 'perfect_parry') {
          band.fighterCall(fighterRef.current, 'signature');
        } else if (evType === 'hurt' || evType === 'foe_strike' || row.fighter === 'pain') {
          band.fighterCall(fighterRef.current, 'hurt');
        } else if (row.fighter === 'ecstatic' || tier >= 2) {
          band.fighterCall(fighterRef.current, 'cheer');
        }
      }

      consumerOnLandRef.current?.(beat);
    },
    [pushFighterReaction, pushEnemyReaction],
  );

  const fx = useFightFx({
    anchors,
    reduced: reducedMotion,
    onSegment: segment => {
      if (!audioEnabledRef.current) return 0;
      const slip = playSounds(
        soundsFor(segment.events, {
          weapons: weaponIdsRef.current,
          combo: comboRef.current,
        }),
        segment.stride,
      );
      return typeof slip === 'number' && Number.isFinite(slip)
        ? Math.max(0, Math.min(32, slip))
        : 0;
    },
    onLand: handleLand,
  });

  const { play: playFx, reset: resetFx } = fx;
  const anchorsMeasureRef = useRef(anchors.measure);
  anchorsMeasureRef.current = anchors.measure;

  const applyClockSpeed = useCallback((nextSpeed: number) => {
    const safeSpeed = Math.max(0.25, Math.min(4, nextSpeed || 1));
    fxClock.slow = reducedRef.current ? 1 : 1 / safeSpeed;
  }, []);

  // Sync fxClock.slow while active and guarantee exact restoration on close/unmount
  useEffect(() => {
    if (!active) {
      resetFx?.();
      cancelCombatShake();
      setFighterReaction(null);
      setEnemyReaction(null);
      if (savedSlowRef.current !== null) {
        fxClock.slow = savedSlowRef.current;
        savedSlowRef.current = null;
      }
      return;
    }
    if (savedSlowRef.current === null) {
      savedSlowRef.current = fxClock.slow;
    }
    applyClockSpeed(speed);
    return () => {
      if (savedSlowRef.current !== null) {
        fxClock.slow = savedSlowRef.current;
        savedSlowRef.current = null;
      }
    };
  }, [active, speed, reducedMotion, resetFx, cancelCombatShake, applyClockSpeed]);

  const reset = useCallback(() => {
    resetFx?.();
    cancelCombatShake();
    setFighterReaction(null);
    setEnemyReaction(null);
  }, [resetFx, cancelCombatShake]);

  const playEvents = useCallback(
    (events: readonly RunEvent[], playOpts: PlayReplayEventsOptions) => {
      if (playOpts.resetFirst) {
        resetFx?.();
      }
      if (playOpts.fighter) {
        fighterRef.current = playOpts.fighter;
      }
      weaponIdsRef.current = playOpts.weapons.map(w => w.id);
      if (playOpts.combo !== undefined) {
        comboRef.current = playOpts.combo;
      }
      if (playOpts.speed !== undefined) {
        applyClockSpeed(playOpts.speed);
      }
      if (events.length === 0) return;
      anchorsMeasureRef.current();
      const script = scriptFor(events, {
        weapons: [...playOpts.weapons],
        reduced: reducedRef.current,
        turnDamage: playOpts.turnDamage,
      });
      playFx(script);
    },
    [playFx, resetFx, applyClockSpeed],
  );

  return useMemo(
    () => ({
      anchors,
      fx,
      fighterReaction,
      enemyReaction,
      shakeStyle,
      playEvents,
      reset,
      setPlaybackSpeed: applyClockSpeed,
      appActive,
      reducedMotion,
    }),
    [
      anchors,
      fx,
      fighterReaction,
      enemyReaction,
      shakeStyle,
      playEvents,
      reset,
      applyClockSpeed,
      appActive,
      reducedMotion,
    ],
  );
}

/**
 * Battery-compliant playback ticker hook strictly gated on `enabled && useAppActive()`
 * and registered via `registerInterval(...)` (zero background wakeups).
 */
export function useReplayPlaybackInterval(
  label: string,
  enabled: boolean,
  intervalMs: number,
  onTick: () => void,
) {
  const appActive = useAppActive();
  const tickRef = useRef(onTick);
  tickRef.current = onTick;

  useEffect(() => {
    if (!enabled || !appActive) return;
    const unregister = registerInterval(label);
    const id = setInterval(() => {
      tickRef.current();
    }, intervalMs);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [label, enabled, appActive, intervalMs]);
}
