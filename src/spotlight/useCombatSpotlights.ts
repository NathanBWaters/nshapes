/**
 * Just-in-time Clair Obscur combat spotlight hook for `AdventureRun`.
 *
 * Works identically across BOTH Adventure Mode and Starfall Summit because both
 * share `AdventureRun`!
 *
 * Responsibilities:
 * - Registers anchor-backed dynamic combat targets (`combat:board`, `combat:hearts`,
 *   `combat:hint-btn`, `combat:passives-strip`, `combat:weapon-first`,
 *   `combat:weapon-evolving`, `combat:weapon-evolved`, and live board card targets
 *   `combat:card-marked`, `combat:card-special`, `combat:card-hazard`).
 * - Watches live `RunState` and freezes the fight the moment an unseen mechanic hits
 *   (after any in-flight attack cascade settles so the board is visually legible).
 * - Automatically stays silent during `autoPlayer`, `isCoop`, `practice`, `opening`,
 *   and `ended`.
 */
import { useCallback, useEffect, useMemo } from 'react';
import { Platform, type View } from 'react-native';
import type { Card } from '@/types';
import type { Anchors } from '@/adventure/fx/anchors';
import type { AnchorName } from '@/adventure/fx/types';
import type { LevelDef, RunState } from '@/adventure/types';
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { useSpotlightOptional } from './SpotlightContext';
import { useSpotlightTarget } from './SpotlightTarget';
import type { TargetRect } from './types';

type MeasurableView = View & {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
};

const isMarkedCard = (c: Card): boolean =>
  Boolean(c.marked || c.magnet || c.doubler || c.hot || c.chest !== undefined);

const isHazardCard = (c: Card): boolean =>
  Boolean(
    c.onFire ||
      c.snare ||
      c.isDud ||
      c.hasBomb ||
      c.hasCountdown ||
      (c.health !== undefined && c.health > 1)
  );

const isSpecialBonusCard = (c: Card): boolean =>
  Boolean(
    !isMarkedCard(c) &&
      !isHazardCard(c) &&
      (c.holo ||
        c.isWild ||
        (c.bonusPoints ?? 0) > 0 ||
        (c.bonusMoney ?? 0) > 0)
  );

function readWindowOrigin(node: MeasurableView | null): Promise<{ x: number; y: number } | null> {
  if (!node) return Promise.resolve(null);
  if (Platform.OS === 'web' && typeof node.getBoundingClientRect === 'function') {
    const b = node.getBoundingClientRect();
    if (Number.isFinite(b.left) && Number.isFinite(b.top)) {
      return Promise.resolve({ x: b.left, y: b.top });
    }
  }
  if (typeof node.measureInWindow === 'function') {
    return new Promise(resolve => {
      try {
        node.measureInWindow!((x, y) => {
          resolve(Number.isFinite(x) && Number.isFinite(y) ? { x, y } : null);
        });
      } catch {
        resolve(null);
      }
    });
  }
  return Promise.resolve(null);
}

export interface UseCombatSpotlightsParams {
  run: RunState;
  level: LevelDef;
  anchors: Anchors;
  stageOriginRef: React.RefObject<View | null>;
  autoPlayer?: boolean;
  isCoop: boolean;
  practice: boolean;
  ended: boolean;
  opening: boolean;
  fxBusy: boolean;
  blockedByModal: boolean;
  showPassivesHud: boolean;
}

export function useCombatSpotlights({
  run,
  level,
  anchors,
  stageOriginRef,
  autoPlayer,
  isCoop,
  practice,
  ended,
  opening,
  fxBusy,
  blockedByModal,
  showPassivesHud,
}: UseCombatSpotlightsParams) {
  const spotlight = useSpotlightOptional();
  const setSpeaker = spotlight?.setSpeaker;
  const dismissTransient = spotlight?.dismissTransient;

  // Keep active speaker portrait matched to the live fighter
  useEffect(() => {
    setSpeaker?.(run.fighter);
  }, [setSpeaker, run.fighter]);

  // Clean up any active combat spotlight if the fight ends or unmounts
  useEffect(() => {
    if (ended) {
      dismissTransient?.();
    }
  }, [ended, dismissTransient]);

  useEffect(() => () => {
    dismissTransient?.();
  }, [dismissTransient]);

  const measureAnchor = useCallback(
    async (name: AnchorName): Promise<TargetRect | null> => {
      const local = anchors.rect(name);
      if (!local || local.w <= 0 || local.h <= 0) {
        anchors.measure();
        return null;
      }
      const origin = await readWindowOrigin(stageOriginRef.current as MeasurableView | null);
      if (!origin) return null;
      return {
        x: origin.x + local.x,
        y: origin.y + local.y,
        width: local.w,
        height: local.h,
      };
    },
    [anchors, stageOriginRef]
  );

  // Locate live dynamic board slots & weapon slots
  const markedSlotIdx = useMemo(
    () => run.board.findIndex(c => isMarkedCard(c)),
    [run.board]
  );
  const hazardSlotIdx = useMemo(
    () => run.board.findIndex(c => isHazardCard(c)),
    [run.board]
  );
  const specialSlotIdx = useMemo(
    () => run.board.findIndex(c => isSpecialBonusCard(c)),
    [run.board]
  );

  const firstWeaponId = run.weapons[0]?.id ?? null;
  const evolvingWeaponId = useMemo(
    () =>
      run.weaponEvolutions.find(t => t.phase === 'charging' && (t.progress > 0 || t.almostReady))
        ?.weaponId ??
      run.weaponEvolutions.find(t => t.phase === 'charging')?.weaponId ??
      null,
    [run.weaponEvolutions]
  );
  const evolvedWeaponId = useMemo(
    () => run.weaponEvolutions.find(t => t.phase === 'active')?.weaponId ?? null,
    [run.weaponEvolutions]
  );
  const firstPassiveId = showPassivesHud ? (run.passives[0] ?? null) : null;

  // Register anchor-backed dynamic targets (zero extra wrapper Views!)
  useSpotlightTarget('combat:board', {
    enabled: true,
    measure: () => measureAnchor('board'),
  });
  useSpotlightTarget('combat:hearts', {
    enabled: run.hearts !== null && run.maxHearts !== null,
    measure: () => measureAnchor('hearts'),
  });
  useSpotlightTarget('combat:hint-btn', {
    enabled: run.features.has('hints'),
    measure: () => measureAnchor('hint'),
  });
  useSpotlightTarget('combat:weapon-first', {
    enabled: Boolean(firstWeaponId),
    measure: () => (firstWeaponId ? measureAnchor(`weapon:${firstWeaponId}`) : Promise.resolve(null)),
  });
  useSpotlightTarget('combat:weapon-evolving', {
    enabled: Boolean(evolvingWeaponId),
    measure: () =>
      evolvingWeaponId ? measureAnchor(`weapon:${evolvingWeaponId}`) : Promise.resolve(null),
  });
  useSpotlightTarget('combat:weapon-evolved', {
    enabled: Boolean(evolvedWeaponId),
    measure: () =>
      evolvedWeaponId ? measureAnchor(`weapon:${evolvedWeaponId}`) : Promise.resolve(null),
  });
  useSpotlightTarget('combat:passives-strip', {
    enabled: Boolean(firstPassiveId),
    measure: () =>
      firstPassiveId ? measureAnchor(`passive:${firstPassiveId}`) : Promise.resolve(null),
  });
  useSpotlightTarget('combat:card-marked', {
    enabled: markedSlotIdx >= 0,
    measure: () =>
      markedSlotIdx >= 0 ? measureAnchor(`slot:${markedSlotIdx}`) : Promise.resolve(null),
  });
  useSpotlightTarget('combat:card-hazard', {
    enabled: hazardSlotIdx >= 0,
    measure: () =>
      hazardSlotIdx >= 0 ? measureAnchor(`slot:${hazardSlotIdx}`) : Promise.resolve(null),
  });
  useSpotlightTarget('combat:card-special', {
    enabled: specialSlotIdx >= 0,
    measure: () =>
      specialSlotIdx >= 0 ? measureAnchor(`slot:${specialSlotIdx}`) : Promise.resolve(null),
  });

  // Just-in-time Clair Obscur combat triggers (priority ordered)
  const canTrigger =
    Boolean(spotlight) &&
    !autoPlayer &&
    !isCoop &&
    !practice &&
    !ended &&
    !opening &&
    !fxBusy &&
    !blockedByModal &&
    run.status === 'playing' &&
    !spotlight?.isActive;

  useEffect(() => {
    if (!canTrigger || !spotlight) return;
    const isFirstLevel = level.id === MAIN_LEVELS[0].id;
    const seen = (id: string) => spotlight.persisted.seenIds.includes(id);

    // 1. Incoming Counter / Parry windup (HIGHEST urgency — freezes right when enemy winds up!)
    if (run.parry && run.parry.phase === 'windup') {
      if (!seen('combat_counter_bar')) {
        if (spotlight.triggerTour('combat_counter_bar', { speaker: run.fighter })) return;
      } else if (run.parry.spec.counter.kind !== 'any' && !seen('combat_counter_specific')) {
        if (spotlight.triggerTour('combat_counter_specific', { speaker: run.fighter })) return;
      }
    }

    // 2. Weapon Evolution just awakened!
    if (evolvedWeaponId && !seen('combat_evolution_ignited')) {
      if (spotlight.triggerTour('combat_evolution_ignited', { speaker: run.fighter })) return;
    }

    // 3. Marked card just appeared on the board!
    if (markedSlotIdx >= 0 && !seen('combat_marked_cards')) {
      if (spotlight.triggerTour('combat_marked_cards', { speaker: run.fighter })) return;
    }

    // 4. Shading Surge activated!
    if (run.surge?.active && !seen('combat_shading_surge')) {
      if (spotlight.triggerTour('combat_shading_surge', { speaker: run.fighter })) return;
    }

    // 5. Hazard card (Bomb / Fire / Snare / Armored) landed on the board!
    if (hazardSlotIdx >= 0 && !seen('combat_hazards_board')) {
      if (spotlight.triggerTour('combat_hazards_board', { speaker: run.fighter })) return;
    }

    // 6. Very first battle basics (1-1 after FIGHT! banner clears)
    if (isFirstLevel && !seen('combat_first_battle')) {
      if (spotlight.triggerTour('combat_first_battle', { speaker: run.fighter })) return;
    }

    // 7. First battle with Hearts & Star Goals (e.g. 1-2)
    if (!isFirstLevel && run.hearts !== null && !seen('combat_hearts_and_goals')) {
      if (spotlight.triggerTour('combat_hearts_and_goals', { speaker: run.fighter })) return;
    }

    // 8. First battle with Weapons equipped on belt
    if (run.weapons.length > 0 && !seen('combat_weapon_belt')) {
      if (spotlight.triggerTour('combat_weapon_belt', { speaker: run.fighter })) return;
    }

    // 9. First battle with an Evolution charging on the belt
    if (evolvingWeaponId && !seen('combat_evolution_charging')) {
      if (spotlight.triggerTour('combat_evolution_charging', { speaker: run.fighter })) return;
    }

    // 10. Special bonus card (Holo / Gold / Wild / Power) appeared
    if (specialSlotIdx >= 0 && !seen('combat_special_cards')) {
      if (spotlight.triggerTour('combat_special_cards', { speaker: run.fighter })) return;
    }

    // 11. Hints & Grace shields available
    if (run.features.has('hints') && run.stats.hints > 0 && !seen('combat_hints_and_graces')) {
      if (spotlight.triggerTour('combat_hints_and_graces', { speaker: run.fighter })) return;
    }

    // 12. Active Arcana wildcard equipped
    if (run.arcana.length > 0 && !seen('combat_arcana_active')) {
      if (spotlight.triggerTour('combat_arcana_active', { speaker: run.fighter })) return;
    }

    // 13. Fighter passives chips shown on HUD
    if (firstPassiveId && !seen('combat_passives_hud')) {
      if (spotlight.triggerTour('combat_passives_hud', { speaker: run.fighter })) return;
    }
  }, [
    canTrigger,
    spotlight,
    level.id,
    run.fighter,
    run.parry,
    run.surge?.active,
    run.hearts,
    run.weapons.length,
    run.features,
    run.stats.hints,
    run.arcana.length,
    evolvedWeaponId,
    evolvingWeaponId,
    markedSlotIdx,
    hazardSlotIdx,
    specialSlotIdx,
    firstPassiveId,
  ]);

  const replayRelevantCombatGuide = useCallback(() => {
    if (!spotlight) return;
    if (run.parry) {
      spotlight.triggerTour('combat_counter_bar', { force: true, speaker: run.fighter });
      return;
    }
    if (markedSlotIdx >= 0) {
      spotlight.triggerTour('combat_marked_cards', { force: true, speaker: run.fighter });
      return;
    }
    if (run.weapons.length > 0) {
      spotlight.triggerTour('combat_weapon_belt', { force: true, speaker: run.fighter });
      return;
    }
    spotlight.triggerTour('combat_first_battle', { force: true, speaker: run.fighter });
  }, [spotlight, run.parry, run.fighter, run.weapons.length, markedSlotIdx]);

  return {
    spotlightFrozen: Boolean(spotlight?.isActive),
    replayRelevantCombatGuide,
  };
}
