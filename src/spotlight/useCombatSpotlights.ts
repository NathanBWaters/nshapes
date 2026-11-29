/**
 * Just-in-time Clair Obscur combat spotlight hook for `AdventureRun`.
 *
 * Works identically across BOTH Adventure Mode and Starfall Summit because both
 * share `AdventureRun`!
 *
 * Responsibilities:
 * - Registers anchor-backed dynamic combat targets (`combat:board`, `combat:hearts`,
 *   `combat:hint-btn`, `combat:grace-badge`, `combat:passives-strip`, `combat:weapon-first`,
 *   `combat:weapon-evolving`, `combat:weapon-evolved`, and live board card targets
 *   `combat:card-marked`, `combat:card-snare`, `combat:card-special`, `combat:card-hazard`).
 * - Watches live `RunState` and freezes the fight the moment an unseen mechanic hits
 *   (after any in-flight attack cascade settles so the board is visually legible).
 * - Paces non-urgent HUD introductions to at most 1 per Set (`lastHudIntroMatchRef`)
 *   so battles never back-to-back freeze the player before they make a move, while
 *   urgent Clair Obscur interrupts (Counter Bar, Snares, Marked/Piñata, Hazards,
 *   Shading Surge, Evolution Awakened, Inactivity Bar) always fire immediately.
 * - Automatically stays silent during `autoPlayer`, `isCoop`, `practice`, `opening`,
 *   and `ended`.
 */
import { useCallback, useEffect, useMemo, useRef } from 'react';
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

/** Friendly marked / bonus-trigger board cards (including Piñata `bounty > 0`). */
export const isMarkedCard = (c: Card): boolean =>
  Boolean(
    c.marked ||
      c.magnet ||
      c.doubler ||
      c.hot ||
      c.chest !== undefined ||
      (c.bounty !== undefined && c.bounty > 0)
  );

/** Snare trap cards — NEVER match directly; match the neighbor the arrow points at! */
export const isSnareCard = (c: Card): boolean => Boolean(c.snare);

/**
 * Enemy hazard cards (Bombs, Countdowns, Thorns, Duds, Face-Down, Enemy Armor).
 * Excludes friendly Piñata (`bounty > 0`), friendly Flint Spark `onFire`, and Snares
 * (which have their own dedicated `combat_snare_card` tour).
 */
export const isHazardCard = (c: Card): boolean =>
  Boolean(
    !c.snare &&
      !(c.bounty !== undefined && c.bounty > 0) &&
      (c.isDud ||
        c.hasBomb ||
        c.hasCountdown ||
        c.isFaceDown ||
        c.thornAt !== undefined ||
        (c.health !== undefined && c.health > 1))
  );

export const isSpecialBonusCard = (c: Card): boolean =>
  Boolean(
    !isMarkedCard(c) &&
      !isSnareCard(c) &&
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
  isSpire?: boolean;
  practice: boolean;
  ended: boolean;
  opening: boolean;
  fxBusy: boolean;
  blockedByModal: boolean;
  showPassivesHud: boolean;
  showDamageHud?: boolean;
  sacrificeUnlocked?: boolean;
  showInactivityBar?: boolean;
}

export function useCombatSpotlights({
  run,
  level,
  anchors,
  stageOriginRef,
  autoPlayer,
  isCoop,
  isSpire = false,
  practice,
  ended,
  opening,
  fxBusy,
  blockedByModal,
  showPassivesHud,
  showDamageHud = false,
  sacrificeUnlocked = false,
  showInactivityBar = false,
}: UseCombatSpotlightsParams) {
  const spotlight = useSpotlightOptional();
  const setSpeaker = spotlight?.setSpeaker;
  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  // Pace non-urgent HUD introductions to at most 1 per completed Set so battles
  // never back-to-back freeze the player before they can make a single move.
  const lastHudIntroMatchRef = useRef<number>(-999);

  useEffect(() => {
    lastHudIntroMatchRef.current = -999;
  }, [level.id]);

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
  const snareSlotIdx = useMemo(
    () => run.board.findIndex(c => isSnareCard(c)),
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
  useSpotlightTarget('combat:grace-badge', {
    enabled: run.features.has('graces') && run.stats.graces > 0,
    measure: () => measureAnchor('graces'),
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
  useSpotlightTarget('combat:card-snare', {
    enabled: snareSlotIdx >= 0,
    measure: () =>
      snareSlotIdx >= 0 ? measureAnchor(`slot:${snareSlotIdx}`) : Promise.resolve(null),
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

  // Mid-fight Modal spotlights (XP Level-Up weapon draft & Between-Wave Shop)
  const canTriggerModalOverlay =
    Boolean(spotlight) &&
    !autoPlayer &&
    !isCoop &&
    !practice &&
    !ended &&
    !opening &&
    !fxBusy &&
    !blockedByModal &&
    !spotlight?.isActive;

  useEffect(() => {
    if (!canTriggerModalOverlay || !spotlight || !triggerTour) return;
    const seen = (id: string) => spotlight.persisted.seenIds.includes(id);

    if (run.status === 'pick' && !seen('combat_midfight_levelup')) {
      const t = setTimeout(() => {
        triggerTour('combat_midfight_levelup', { speaker: run.fighter });
      }, 280);
      return () => clearTimeout(t);
    }

    if (run.status === 'intermission' && run.features.has('shop') && !seen('combat_midfight_shop')) {
      const t = setTimeout(() => {
        triggerTour('combat_midfight_shop', { speaker: run.fighter });
      }, 280);
      return () => clearTimeout(t);
    }
  }, [canTriggerModalOverlay, spotlight, triggerTour, run.status, run.features, run.fighter]);

  // Just-in-time Clair Obscur combat triggers (priority ordered)
  const canTrigger = canTriggerModalOverlay && run.status === 'playing';

  useEffect(() => {
    if (!canTrigger || !spotlight || !triggerTour) return;
    const isFirstLevel = !isSpire && level.id === MAIN_LEVELS[0].id;
    const seen = (id: string) => spotlight.persisted.seenIds.includes(id);

    // ── URGENT CLAIR OBSCUR INTERRUPTS (freeze immediately whenever encountered!) ──

    // 1. Incoming Counter / Parry windup (HIGHEST urgency — freezes right when enemy winds up!)
    if (run.parry && run.parry.phase === 'windup') {
      if (!seen('combat_counter_bar')) {
        if (triggerTour('combat_counter_bar', { speaker: run.fighter })) return;
      } else if (run.parry.spec.counter.kind !== 'any' && !seen('combat_counter_specific')) {
        if (triggerTour('combat_counter_specific', { speaker: run.fighter })) return;
      }
    }

    // 2. Weapon Evolution just awakened!
    if (evolvedWeaponId && !seen('combat_evolution_ignited')) {
      if (triggerTour('combat_evolution_ignited', { speaker: run.fighter })) return;
    }

    // 3. Snare Trap card appeared (MUST warn NOT to match it directly!)
    if (snareSlotIdx >= 0 && !seen('combat_snare_card')) {
      if (triggerTour('combat_snare_card', { speaker: run.fighter })) return;
    }

    // 4. Marked / Piñata / Magnet / Hot / Chest card appeared on the board!
    if (markedSlotIdx >= 0 && !seen('combat_marked_cards')) {
      if (triggerTour('combat_marked_cards', { speaker: run.fighter })) return;
    }

    // 5. Shading Surge activated!
    if (run.surge?.active && !seen('combat_shading_surge')) {
      if (triggerTour('combat_shading_surge', { speaker: run.fighter })) return;
    }

    // 6. Enemy Hazard card (Bomb / Countdown / Thorn / Armored / Dud / Face-Down) landed!
    if (hazardSlotIdx >= 0 && !seen('combat_hazards_board')) {
      if (triggerTour('combat_hazards_board', { speaker: run.fighter })) return;
    }

    // 7. Enemy Impatience / Rush bar active on restless foes (Boar, Bear, World Eater, Porcupine)
    if (showInactivityBar && !seen('combat_inactivity_bar')) {
      if (triggerTour('combat_inactivity_bar', { speaker: run.fighter })) return;
    }

    // 8. Very first battle basics (1-1 after FIGHT! banner clears)
    if (isFirstLevel && !seen('combat_first_battle')) {
      if (triggerTour('combat_first_battle', { speaker: run.fighter })) {
        lastHudIntroMatchRef.current = run.matches;
        return;
      }
    }

    // ── NON-URGENT HUD INTRODUCTIONS (paced to at most 1 per completed Set!) ──
    if (run.matches <= lastHudIntroMatchRef.current) return;

    const fireHudIntro = (tourId: string): boolean => {
      if (triggerTour(tourId, { speaker: run.fighter })) {
        lastHudIntroMatchRef.current = run.matches;
        return true;
      }
      return false;
    };

    // 9. First Adventure battle with Hearts & Star Goals (e.g. 1-2; never fires in Starfall Summit!)
    if (!isSpire && !isFirstLevel && run.hearts !== null && !seen('combat_hearts_and_goals')) {
      if (fireHudIntro('combat_hearts_and_goals')) return;
    }

    // 10. First battle with Weapons equipped on belt
    if (run.weapons.length > 0 && !seen('combat_weapon_belt')) {
      if (fireHudIntro('combat_weapon_belt')) return;
    }

    // 11. Score Equation Bar (once at least 1 Set has populated BASE × MULT = TOTAL!)
    if (showDamageHud && run.matches >= 1 && Boolean(run.lastSetIgnition) && !seen('combat_score_equation')) {
      if (fireHudIntro('combat_score_equation')) return;
    }

    // 12. First battle with an Evolution charging on the belt
    if (evolvingWeaponId && !seen('combat_evolution_charging')) {
      if (fireHudIntro('combat_evolution_charging')) return;
    }

    // 13. Special bonus card (Holo / Gold / Wild / Power) appeared
    if (specialSlotIdx >= 0 && !seen('combat_special_cards')) {
      if (fireHudIntro('combat_special_cards')) return;
    }

    // 14. Hints available (separate from Graces so Graces aren't spoiled 4 levels early!)
    if (run.features.has('hints') && run.stats.hints > 0 && !seen('combat_hints')) {
      if (fireHudIntro('combat_hints')) return;
    }

    // 15. Grace Shields available (2-8+)
    if (run.features.has('graces') && run.stats.graces > 0 && !seen('combat_graces')) {
      if (fireHudIntro('combat_graces')) return;
    }

    // 16. Tactical Sacrifice / Redraw button unlocked (2-6+)
    if (sacrificeUnlocked && (run.hearts ?? 0) > 1 && !seen('combat_sacrifice_redraw')) {
      if (fireHudIntro('combat_sacrifice_redraw')) return;
    }

    // 17. Active Arcana wildcard equipped
    if (run.arcana.length > 0 && !seen('combat_arcana_active')) {
      if (fireHudIntro('combat_arcana_active')) return;
    }

    // 18. Fighter passives chips shown on HUD
    if (firstPassiveId && !seen('combat_passives_hud')) {
      if (fireHudIntro('combat_passives_hud')) return;
    }
  }, [
    canTrigger,
    spotlight,
    triggerTour,
    isSpire,
    level.id,
    run.fighter,
    run.matches,
    run.parry,
    run.surge?.active,
    run.hearts,
    run.weapons.length,
    run.features,
    run.stats.hints,
    run.stats.graces,
    run.arcana.length,
    run.lastSetIgnition,
    showDamageHud,
    sacrificeUnlocked,
    showInactivityBar,
    evolvedWeaponId,
    evolvingWeaponId,
    snareSlotIdx,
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
    if (snareSlotIdx >= 0) {
      spotlight.triggerTour('combat_snare_card', { force: true, speaker: run.fighter });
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
  }, [spotlight, run.parry, run.fighter, run.weapons.length, snareSlotIdx, markedSlotIdx]);

  return {
    spotlightFrozen: Boolean(spotlight?.isActive),
    replayRelevantCombatGuide,
  };
}
