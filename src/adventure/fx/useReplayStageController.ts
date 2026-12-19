/**
 * Shared Live-Audio & Creature-Reaction Replay Stage Controller (`useReplayStageController`).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { band } from '@/audio';
import { playSounds, soundsFor } from '@/audio/fightAudio';
import type { EnemyAvatarReactionEvent } from '@/components/enemies/EnemyAvatar';
import type { FighterAvatarReactionEvent } from '@/components/fighters/FighterAvatar';
import { useAppActive } from '@/hooks/useAppActive';
import { useCombatShake } from '@/hooks/useCombatShake';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { CharacterName, Weapon } from '@/types';
import { registerInterval } from '@/utils/perfWatchdog';
import type { RunEvent, RunEventType } from '../types';
import { useAnchors } from './anchors';
import { combatShakeKindOf, hitKindOf } from './catalog';
import { fxClock } from './clock';
import { scriptFor } from './script';
import type { Beat, EnemyReaction } from './types';
import { useFightFx } from './useFightFx';

export interface ReplayStageControllerOptions {
  active: boolean;
  speed?: number;
  audioEnabled?: boolean;
  fighter?: CharacterName;
  weaponIds?: readonly string[];
  combo?: number;
  stageWidth?: number;
  reducedMotion?: boolean;
  onLand?: (beat: Beat) => void;
}

export interface PlayReplayEventsOptions {
  weapons: readonly Weapon[];
  combo?: number;
  fighter?: CharacterName;
  speed?: number;
  resetFirst?: boolean;
  turnDamage?: number;
}

const EVENT_FIGHTER_OVERRIDE: Partial<Record<RunEventType, FighterAvatarReactionEvent['type']>> = {
  parry: 'parry', perfect_parry: 'perfect_parry',
  thick_hide: 'block', free_mistake: 'block', shield_blocked: 'block',
  hurt: 'pain', foe_strike: 'pain',
  slot_empower: 'powerup', shading_on: 'powerup', shading_quenched: 'powerup', board_wipe: 'powerup',
};

const ENEMY_SIMPLE_REACTION: Partial<Record<EnemyReaction, EnemyAvatarReactionEvent['type']>> = {
  gloat: 'taunt', attack: 'attack', regen: 'regen', entrance: 'entrance',
};

export function useReplayStageController(options: ReplayStageControllerOptions) {
  const {
    active, speed = 1, audioEnabled = true, fighter, weaponIds, combo = 0,
    stageWidth = 360, reducedMotion: reducedOverride, onLand: consumerOnLand,
  } = options;

  const appActive = useAppActive();
  const osReduced = useReducedMotion();
  const reducedMotion = Boolean(reducedOverride ?? osReduced);
  const anchors = useAnchors();

  const [fighterReaction, setFighterReaction] = useState<FighterAvatarReactionEvent | null>(null);
  const [enemyReaction, setEnemyReaction] = useState<EnemyAvatarReactionEvent | null>(null);
  const reactionSeqRef = useRef(0);
  const savedSlowRef = useRef<number | null>(null);

  const { shakeStyle, triggerCombatShake, cancelCombatShake } = useCombatShake({
    enabled: active && !reducedMotion,
    reduced: reducedMotion,
    stageW: stageWidth,
  });

  const liveRef = useRef({ fighter, weaponIds: weaponIds ?? [], combo, speed, audioEnabled, stageWidth, consumerOnLand, reducedMotion, triggerCombatShake, measure: anchors.measure });
  liveRef.current = { fighter, weaponIds: weaponIds ?? [], combo, speed: liveRef.current.speed, audioEnabled, stageWidth, consumerOnLand, reducedMotion, triggerCombatShake, measure: anchors.measure };

  const pushFighterReaction = useCallback(
    (type: FighterAvatarReactionEvent['type'], extra?: Omit<FighterAvatarReactionEvent, 'type' | 'id'>) => {
      setFighterReaction({ type, id: ++reactionSeqRef.current, ...extra });
    }, []
  );

  const pushEnemyReaction = useCallback(
    (type: EnemyAvatarReactionEvent['type'], extra?: Omit<EnemyAvatarReactionEvent, 'type' | 'id'>) => {
      setEnemyReaction({ type, id: ++reactionSeqRef.current, ...extra });
    }, []
  );

  const handleLand = useCallback((beat: Beat) => {
    const { row, tier } = beat;
    const evType = beat.event.type;
    const live = liveRef.current;

    const shakeKind = evType === 'board_wipe' ? 'large' : combatShakeKindOf(evType, tier);
    if (!beat.quiet && shakeKind) live.triggerCombatShake(shakeKind, live.stageWidth);

    const fighterType = EVENT_FIGHTER_OVERRIDE[evType] ?? row.fighter;
    if (fighterType) {
      pushFighterReaction(fighterType, fighterType === 'pain' ? { emotion: 'pain_wince' } : undefined);
    }

    if (row.enemy === 'criticalHit' || row.enemy === 'hit') {
      pushEnemyReaction(row.enemy === 'criticalHit' ? 'crit_pain' : 'pain', {
        hitTier: tier, hitKind: hitKindOf(evType), moveKind: evType,
        damage: beat.displayDamage ?? beat.damage, isLeadBeat: beat.lead,
      });
    } else if (row.enemy && ENEMY_SIMPLE_REACTION[row.enemy]) {
      pushEnemyReaction(ENEMY_SIMPLE_REACTION[row.enemy]!);
    }

    if (live.audioEnabled && live.fighter && typeof band?.fighterCall === 'function') {
      if (evType === 'parry' || evType === 'perfect_parry') band.fighterCall(live.fighter, 'signature');
      else if (evType === 'hurt' || evType === 'foe_strike' || row.fighter === 'pain') band.fighterCall(live.fighter, 'hurt');
      else if (row.fighter === 'ecstatic' || tier >= 2) band.fighterCall(live.fighter, 'cheer');
    }

    live.consumerOnLand?.(beat);
  }, [pushFighterReaction, pushEnemyReaction]);

  const fx = useFightFx({
    anchors,
    reduced: reducedMotion,
    onSegment: segment => {
      const live = liveRef.current;
      if (!live.audioEnabled) return 0;
      const pace = live.reducedMotion ? 1 : live.speed;
      const slip = playSounds(soundsFor(segment.events, { weapons: live.weaponIds, combo: live.combo }), segment.stride, pace);
      return typeof slip === 'number' && Number.isFinite(slip) ? Math.max(0, Math.min(32, slip)) : 0;
    },
    onLand: handleLand,
  });

  const { play: playFx, reset: resetFx } = fx;

  const applyClockSpeed = useCallback((nextSpeed: number) => {
    const safeSpeed = Math.max(0.25, Math.min(4, nextSpeed || 1));
    liveRef.current.speed = safeSpeed;
    const effectivePace = liveRef.current.reducedMotion ? 1 : safeSpeed;
    fxClock.slow = 1 / effectivePace;
    band?.setSfxPace?.(effectivePace);
  }, []);

  const reset = useCallback(() => {
    resetFx?.(); cancelCombatShake(); setFighterReaction(null); setEnemyReaction(null);
  }, [resetFx, cancelCombatShake]);

  useEffect(() => {
    const restoreSlow = () => {
      if (savedSlowRef.current !== null) {
        fxClock.slow = savedSlowRef.current;
        savedSlowRef.current = null;
        band?.setSfxPace?.(1);
      }
    };
    if (!active) { reset(); restoreSlow(); return; }
    if (savedSlowRef.current === null) savedSlowRef.current = fxClock.slow;
    applyClockSpeed(speed);
    return restoreSlow;
  }, [active, speed, reducedMotion, reset, applyClockSpeed]);

  const playEvents = useCallback((events: readonly RunEvent[], playOpts: PlayReplayEventsOptions) => {
    if (playOpts.resetFirst) resetFx?.();
    if (playOpts.fighter) liveRef.current.fighter = playOpts.fighter;
    liveRef.current.weaponIds = playOpts.weapons.map(w => w.id);
    if (playOpts.combo !== undefined) liveRef.current.combo = playOpts.combo;
    if (playOpts.speed !== undefined) applyClockSpeed(playOpts.speed);
    if (events.length === 0) return;
    liveRef.current.measure();
    playFx(scriptFor(events, { weapons: [...playOpts.weapons], reduced: liveRef.current.reducedMotion, turnDamage: playOpts.turnDamage }));
  }, [playFx, resetFx, applyClockSpeed]);

  return useMemo(
    () => ({ anchors, fx, fighterReaction, enemyReaction, shakeStyle, playEvents, reset, setPlaybackSpeed: applyClockSpeed, appActive, reducedMotion }),
    [anchors, fx, fighterReaction, enemyReaction, shakeStyle, playEvents, reset, applyClockSpeed, appActive, reducedMotion]
  );
}

export function useReplayPlaybackInterval(label: string, enabled: boolean, intervalMs: number, onTick: () => void) {
  const appActive = useAppActive();
  const tickRef = useRef(onTick);
  tickRef.current = onTick;
  useEffect(() => {
    if (!enabled || !appActive) return;
    const unregister = registerInterval(label);
    const id = setInterval(() => tickRef.current(), intervalMs);
    return () => { clearInterval(id); unregister(); };
  }, [label, enabled, appActive, intervalMs]);
}
