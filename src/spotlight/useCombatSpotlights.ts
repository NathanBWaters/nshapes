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
 *   (after any in-flight attack cascade or Evolution cut-in settles so the board is legible).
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
import { isCardMarked, type BountyState } from '@/adventure/engine/cardPredicates';
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { useSpotlightOptional } from './SpotlightContext';
import { useSpotlightTarget } from './SpotlightTarget';
import { SpotlightStorage } from './storage';
import type { TargetRect } from './types';

type MeasurableView = View & {
  getBoundingClientRect?: () => { left: number; top: number; width: number; height: number };
  measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
};

type AnchorsWithLive = Anchors & {
  measureLive?: (name: AnchorName) => Promise<TargetRect | null>;
};

/** Snare trap cards — NEVER match directly; match the neighbor the arrow points at! */
export const isSnareCard = (c: Card): boolean => Boolean(c.snare);

/**
 * Enemy hazard cards (Bombs, Countdowns, Duds, Enemy Face-Down, Enemy Armor).
 * Excludes friendly Piñata (`bounty > 0`), friendly Tar Pit (`tar`), friendly Cairn Turtle statues
 * (`cairnTier`), friendly Ember Tiger Ash Duds (`ashSetsLeft`/`ashUntil`), friendly Flint Spark `onFire`,
 * friendly Fog Lantern (`isFaceDown` with `fogFlipAt !== undefined`),
 * friendly Thorn Bush (`thornAt !== undefined`), and Snares (which have
 * their own dedicated `combat_snare_card` tour).
 */
const isEnemyDud = (c: Card): boolean =>
  Boolean(c.isDud && c.ashSetsLeft === undefined && c.ashUntil === undefined);

const isEnemyArmor = (c: Card): boolean =>
  Boolean(c.health !== undefined && c.health > 1 && c.cairnTier === undefined);

export const isHazardCard = (c: Card): boolean =>
  Boolean(
    !c.snare &&
      !(c.bounty !== undefined && c.bounty > 0) &&
      c.tar === undefined &&
      (isEnemyDud(c) ||
        c.hasBomb ||
        c.hasCountdown ||
        (c.isFaceDown && c.fogFlipAt === undefined) ||
        isEnemyArmor(c))
  );

export type BoardHazardKind = 'face_down' | 'bomb' | 'armor' | 'dud';

/** Classify which specific enemy hazard is on a board card (so spotlights only describe what's actually on screen). */
export const hazardKindOfCard = (c: Card): BoardHazardKind | null => {
  if (!isHazardCard(c)) return null;
  if (c.hasBomb || c.hasCountdown) return 'bomb';
  if (isEnemyDud(c)) return 'dud';
  if (c.isFaceDown && c.fogFlipAt === undefined) return 'face_down';
  if (isEnemyArmor(c)) return 'armor';
  return null;
};

/** Map a live board hazard kind to its dedicated single-hazard spotlight tour ID. */
export const hazardTourIdForKind = (kind: BoardHazardKind): string => {
  switch (kind) {
    case 'face_down':
      return 'combat_hazard_face_down';
    case 'bomb':
      return 'combat_hazard_bomb';
    case 'armor':
      return 'combat_hazard_armor';
    case 'dud':
      return 'combat_hazard_dud';
  }
};

export const isSpecialBonusCard = (c: Card, bounty?: BountyState | null): boolean =>
  Boolean(
    !isCardMarked(c, bounty) &&
      !isSnareCard(c) &&
      !isHazardCard(c) &&
      (c.holo ||
        c.isWild ||
        (c.bonusPoints ?? 0) > 0 ||
        (c.bonusMoney ?? 0) > 0)
  );

export type SpecialBonusCardKind = 'gold' | 'power_holo' | 'wild';

/** Classify which specific special bonus card is on a board slot so spotlights never spoil later card types. */
export const specialBonusKindOfCard = (c: Card, bounty?: BountyState | null): SpecialBonusCardKind | null => {
  if (!isSpecialBonusCard(c, bounty)) return null;
  if (c.isWild) return 'wild';
  if (c.holo || (c.bonusPoints ?? 0) > 0) return 'power_holo';
  if ((c.bonusMoney ?? 0) > 0) return 'gold';
  return null;
};

/** Map a live bonus card kind to its dedicated non-spoiling spotlight tour ID. */
export const specialBonusTourIdForKind = (kind: SpecialBonusCardKind): string => {
  switch (kind) {
    case 'gold':
      return 'combat_gold_card';
    case 'power_holo':
      return 'combat_power_holo_card';
    case 'wild':
      return 'combat_wild_card';
  }
};

/** True when a marked card is a Sticky Piñata card (so 1-2 explains 2-hit crack cleanly without spoiling Magnet). */
export const isPinataMarkedCard = (c: Card): boolean =>
  Boolean((c.bounty ?? 0) > 0 && (c.health ?? 1) > 1);

/** Bounding-box union of one or more measured TargetRects (e.g. both passive chips). */
export const unionTargetRects = (
  rects: readonly (TargetRect | null | undefined)[]
): TargetRect | null => {
  const valid = rects.filter(
    (r): r is TargetRect => Boolean(r && r.width > 0 && r.height > 0)
  );
  if (valid.length === 0) return null;
  let minX = valid[0].x;
  let minY = valid[0].y;
  let maxX = valid[0].x + valid[0].width;
  let maxY = valid[0].y + valid[0].height;
  for (let i = 1; i < valid.length; i++) {
    const r = valid[i];
    if (r.x < minX) minX = r.x;
    if (r.y < minY) minY = r.y;
    if (r.x + r.width > maxX) maxX = r.x + r.width;
    if (r.y + r.height > maxY) maxY = r.y + r.height;
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
};

export interface RelevantCombatTourContext {
  parryPhase?: 'calm' | 'windup' | 'staggered' | null;
  parryCounterKind?: string | null;
  surgeActive?: boolean;
  hasEvolvedWeapon?: boolean;
  hasChargingEvolution?: boolean;
  hasSnare?: boolean;
  hasHazard?: boolean;
  /** Specific hazard kind currently on screen (if known), so the guide explains only that hazard */
  hazardKind?: BoardHazardKind | null;
  hasInactivityBar?: boolean;
  hasPinata?: boolean;
  hasMarked?: boolean;
  hasSpecial?: boolean;
  specialKind?: SpecialBonusCardKind | null;
  hasWeapons?: boolean;
  showDamageHud?: boolean;
  /** True from 1-5 onward (and Summit/Sandbox) once tapping the Damage Bar opens the breakdown modal. */
  canInspectScoreBar?: boolean;
  hasHearts?: boolean;
  /** True only on Adventure 1-1; non-1-1 fights never fall back to `combat_first_battle`. */
  isFirstLevel?: boolean;
}

/** Pick the highest-priority on-screen tour for Pause -> "Explain what's on screen". */
export const pickRelevantCombatTour = (ctx: RelevantCombatTourContext): string => {
  if (ctx.parryPhase === 'windup') {
    return ctx.parryCounterKind && ctx.parryCounterKind !== 'any'
      ? 'combat_counter_specific'
      : 'combat_counter_bar';
  }
  if (ctx.surgeActive) return 'combat_shading_surge';
  if (ctx.hasEvolvedWeapon) return 'combat_evolution_ignited';
  if (ctx.hasSnare) return 'combat_snare_card';
  if (ctx.hasHazard && ctx.hazardKind) {
    return hazardTourIdForKind(ctx.hazardKind);
  }
  if (ctx.hasInactivityBar) return 'combat_inactivity_bar';
  if (ctx.hasPinata) return 'combat_pinata_card';
  if (ctx.hasMarked) return 'combat_marked_cards';
  if (ctx.hasChargingEvolution) return 'combat_evolution_charging';
  if (ctx.hasSpecial && ctx.specialKind) {
    return specialBonusTourIdForKind(ctx.specialKind);
  }
  if (ctx.hasWeapons) return 'combat_weapon_belt';
  if (ctx.isFirstLevel === false) {
    if (ctx.showDamageHud) return ctx.canInspectScoreBar ? 'combat_score_modal' : 'combat_score_equation';
    if (ctx.hasHearts) return 'combat_hearts_and_goals';
    return 'combat_score_equation';
  }
  return 'combat_first_battle';
};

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
  /** True while the full-screen EvolutionCutIn banner is visible so combat_evolution_ignited waits for it. */
  evolutionCutInActive?: boolean;
  /** Optional explicit flag indicating the full-screen EvolutionCutIn already played for this awakening. */
  evoCutInShown?: boolean;
  showPassivesHud: boolean;
  showDamageHud?: boolean;
  /** True starting at 1-5 (and Summit/Sandbox) when tapping the Damage Bar opens the detail modal. */
  canInspectScoreBar?: boolean;
  sacrificeUnlocked?: boolean;
  showInactivityBar?: boolean;
}

const MAX_HUD_INTROS_PER_FIGHT = 2;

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
  evolutionCutInActive = false,
  evoCutInShown = false,
  showPassivesHud,
  showDamageHud = false,
  canInspectScoreBar = false,
  sacrificeUnlocked = false,
  showInactivityBar = false,
}: UseCombatSpotlightsParams) {
  const spotlight = useSpotlightOptional();
  const setSpeaker = spotlight?.setSpeaker;
  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  // Pace non-urgent HUD introductions to at most 1 per completed match and at most 2 per fight
  // so battles never pile on back-to-back freezes before the player gets into a flow.
  const lastHudIntroMatchRef = useRef<number>(-999);
  const hudIntrosShownRef = useRef<number>(0);
  // Track weapons whose dramatic EvolutionCutIn already played so we skip redundant spotlight chatter.
  const cutInPlayedWeaponsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    lastHudIntroMatchRef.current = -999;
    hudIntrosShownRef.current = 0;
    cutInPlayedWeaponsRef.current.clear();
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
      const live = (anchors as AnchorsWithLive).measureLive;
      if (typeof live === 'function') {
        const rect = await live(name);
        if (rect && rect.width > 0 && rect.height > 0) {
          return rect;
        }
      }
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

  // Locate live dynamic board slots & weapon slots (strictly excluding cards currently in `run.replacing`
  // so a spotlight NEVER locks onto a slot whose card is being swapped out!)
  const bounty = run.gear.bounty;
  const replacingSet = useMemo(() => new Set(run.replacing), [run.replacing]);
  const liveBoardRef = useRef({ board: run.board, bounty, replacing: replacingSet });
  liveBoardRef.current = { board: run.board, bounty, replacing: replacingSet };

  const pinataSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && isPinataMarkedCard(c)),
    [run.board, replacingSet]
  );
  const markedSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && isCardMarked(c, bounty)),
    [run.board, bounty, replacingSet]
  );
  const snareSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && isSnareCard(c)),
    [run.board, replacingSet]
  );
  const hazardSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && isHazardCard(c)),
    [run.board, replacingSet]
  );
  const activeHazardKind = useMemo(
    () => (hazardSlotIdx >= 0 ? hazardKindOfCard(run.board[hazardSlotIdx]) : null),
    [run.board, hazardSlotIdx]
  );
  const wildSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && specialBonusKindOfCard(c, bounty) === 'wild'),
    [run.board, bounty, replacingSet]
  );
  const powerHoloSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && specialBonusKindOfCard(c, bounty) === 'power_holo'),
    [run.board, bounty, replacingSet]
  );
  const goldSlotIdx = useMemo(
    () => run.board.findIndex(c => !replacingSet.has(c.id) && specialBonusKindOfCard(c, bounty) === 'gold'),
    [run.board, bounty, replacingSet]
  );
  const seenSpotlightIds = spotlight?.persisted.seenIds;
  const activeSpotlightTourId = spotlight?.session?.tour.id ?? null;
  const { specialSlotIdx, activeSpecialKind } = useMemo<{
    specialSlotIdx: number;
    activeSpecialKind: SpecialBonusCardKind | null;
  }>(() => {
    // Keep the highlight locked onto the currently active bonus-card tour once it marks itself seen on display
    if (activeSpotlightTourId === 'combat_wild_card' && wildSlotIdx >= 0) {
      return { specialSlotIdx: wildSlotIdx, activeSpecialKind: 'wild' };
    }
    if (activeSpotlightTourId === 'combat_power_holo_card' && powerHoloSlotIdx >= 0) {
      return { specialSlotIdx: powerHoloSlotIdx, activeSpecialKind: 'power_holo' };
    }
    if (activeSpotlightTourId === 'combat_gold_card' && goldSlotIdx >= 0) {
      return { specialSlotIdx: goldSlotIdx, activeSpecialKind: 'gold' };
    }
    const isSeen = (id: string) => Boolean(seenSpotlightIds?.includes(id));
    if (wildSlotIdx >= 0 && !isSeen('combat_wild_card')) {
      return { specialSlotIdx: wildSlotIdx, activeSpecialKind: 'wild' };
    }
    if (powerHoloSlotIdx >= 0 && !isSeen('combat_power_holo_card')) {
      return { specialSlotIdx: powerHoloSlotIdx, activeSpecialKind: 'power_holo' };
    }
    if (goldSlotIdx >= 0 && !isSeen('combat_gold_card')) {
      return { specialSlotIdx: goldSlotIdx, activeSpecialKind: 'gold' };
    }
    if (wildSlotIdx >= 0) return { specialSlotIdx: wildSlotIdx, activeSpecialKind: 'wild' };
    if (powerHoloSlotIdx >= 0) return { specialSlotIdx: powerHoloSlotIdx, activeSpecialKind: 'power_holo' };
    if (goldSlotIdx >= 0) return { specialSlotIdx: goldSlotIdx, activeSpecialKind: 'gold' };
    return { specialSlotIdx: -1, activeSpecialKind: null };
  }, [wildSlotIdx, powerHoloSlotIdx, goldSlotIdx, seenSpotlightIds, activeSpotlightTourId]);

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
  useEffect(() => {
    if (evolutionCutInActive && evolvedWeaponId) {
      cutInPlayedWeaponsRef.current.add(evolvedWeaponId);
    }
  }, [evolutionCutInActive, evolvedWeaponId]);
  const passiveIds = useMemo(
    () => (showPassivesHud ? run.passives : []),
    [showPassivesHud, run.passives]
  );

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
    enabled: passiveIds.length > 0,
    measure: async () => {
      if (passiveIds.length === 0) return null;
      const rects = await Promise.all(passiveIds.map(id => measureAnchor(`passive:${id}`)));
      return unionTargetRects(rects);
    },
  });
  useSpotlightTarget('combat:card-marked', {
    enabled: markedSlotIdx >= 0,
    measure: () => {
      // Re-verify live board state at measurement time so a cascade-cleared slot is NEVER highlighted empty
      const live = liveBoardRef.current;
      const candidate = markedSlotIdx >= 0 ? live.board[markedSlotIdx] : undefined;
      const liveIdx =
        candidate && !live.replacing.has(candidate.id) && isCardMarked(candidate, live.bounty)
          ? markedSlotIdx
          : live.board.findIndex(c => !live.replacing.has(c.id) && isCardMarked(c, live.bounty));
      return liveIdx >= 0 ? measureAnchor(`slot:${liveIdx}`) : Promise.resolve(null);
    },
  });
  useSpotlightTarget('combat:card-snare', {
    enabled: snareSlotIdx >= 0,
    measure: () => {
      const live = liveBoardRef.current;
      const candidate = snareSlotIdx >= 0 ? live.board[snareSlotIdx] : undefined;
      const liveIdx =
        candidate && !live.replacing.has(candidate.id) && isSnareCard(candidate)
          ? snareSlotIdx
          : live.board.findIndex(c => !live.replacing.has(c.id) && isSnareCard(c));
      return liveIdx >= 0 ? measureAnchor(`slot:${liveIdx}`) : Promise.resolve(null);
    },
  });
  useSpotlightTarget('combat:card-hazard', {
    enabled: hazardSlotIdx >= 0,
    measure: () => {
      const live = liveBoardRef.current;
      const candidate = hazardSlotIdx >= 0 ? live.board[hazardSlotIdx] : undefined;
      const liveIdx =
        candidate && !live.replacing.has(candidate.id) && isHazardCard(candidate)
          ? hazardSlotIdx
          : live.board.findIndex(c => !live.replacing.has(c.id) && isHazardCard(c));
      return liveIdx >= 0 ? measureAnchor(`slot:${liveIdx}`) : Promise.resolve(null);
    },
  });
  useSpotlightTarget('combat:card-special', {
    enabled: specialSlotIdx >= 0,
    measure: () => {
      const live = liveBoardRef.current;
      const candidate = specialSlotIdx >= 0 ? live.board[specialSlotIdx] : undefined;
      const liveIdx =
        candidate && !live.replacing.has(candidate.id) && isSpecialBonusCard(candidate, live.bounty)
          ? specialSlotIdx
          : live.board.findIndex(c => !live.replacing.has(c.id) && isSpecialBonusCard(c, live.bounty));
      return liveIdx >= 0 ? measureAnchor(`slot:${liveIdx}`) : Promise.resolve(null);
    },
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
    !evolutionCutInActive &&
    !spotlight?.isActive &&
    run.status === 'playing';

  useEffect(() => {
    if (!canTrigger || !spotlight || !triggerTour) return;
    const isFirstLevel = !isSpire && level.id === MAIN_LEVELS[0].id;
    const isSecondLevel = !isSpire && level.id === MAIN_LEVELS[1]?.id;
    const spireFloorMatch = isSpire ? /^spire-(\d+)-(\d+)-/.exec(level.id) : null;
    const isSpireFirstFloor =
      isSpire &&
      (!spireFloorMatch || (Number(spireFloorMatch[1]) <= 1 && Number(spireFloorMatch[2]) <= 1));
    const seen = (id: string) =>
      spotlight.persisted.seenIds.includes(id) || SpotlightStorage.hasSeen(id);

    const fireUrgent = (tourId: string): boolean => {
      if (triggerTour(tourId, { speaker: run.fighter })) {
        // Prevent non-urgent HUD tours from chaining back-to-back on the exact same match (e.g. 1-2 Match 0!)
        lastHudIntroMatchRef.current = run.matches;
        return true;
      }
      return false;
    };

    // ── URGENT CLAIR OBSCUR INTERRUPTS (freeze immediately whenever encountered!) ──

    // 1. Incoming Counter / Parry windup (HIGHEST urgency — freezes right when enemy winds up!)
    if (run.parry && run.parry.phase === 'windup') {
      if (!seen('combat_counter_bar')) {
        if (fireUrgent('combat_counter_bar')) return;
      } else if (run.parry.spec.counter.kind !== 'any' && !seen('combat_counter_specific')) {
        if (fireUrgent('combat_counter_specific')) return;
      }
    }

    // 2. Weapon Evolution just awakened! Skip auto-firing if the dramatic EvolutionCutIn already played.
    const skipIgnitedAfterCutIn =
      Boolean(evoCutInShown) ||
      (Boolean(evolvedWeaponId) && cutInPlayedWeaponsRef.current.has(evolvedWeaponId!));
    if (
      evolvedWeaponId &&
      !evolutionCutInActive &&
      !skipIgnitedAfterCutIn &&
      !seen('combat_evolution_ignited')
    ) {
      if (fireUrgent('combat_evolution_ignited')) return;
    }

    // 3. Snare Trap card appeared (MUST warn NOT to match it directly!)
    if (snareSlotIdx >= 0 && !seen('combat_snare_card')) {
      if (fireUrgent('combat_snare_card')) return;
    }

    // 4. Marked / Piñata / Magnet / Hot / Chest card appeared on the board!
    // Always explain Sticky 2-hit Piñata even if the player already saw combat_marked_cards elsewhere.
    const hasMagnetEquipped = run.weapons.some(w => w.id === 'magnet');
    if (markedSlotIdx >= 0) {
      if (pinataSlotIdx >= 0 && !hasMagnetEquipped) {
        if (!seen('combat_pinata_card')) {
          if (fireUrgent('combat_pinata_card')) return;
        }
      } else if (!seen('combat_marked_cards')) {
        if (fireUrgent('combat_marked_cards')) return;
      }
    }

    // 5. Shading Surge activated!
    if (run.surge?.active && !seen('combat_shading_surge')) {
      if (fireUrgent('combat_shading_surge')) return;
    }

    // 6. Enemy Hazard card landed — fire ONLY the tour matching the specific hazard on the board!
    if (hazardSlotIdx >= 0 && activeHazardKind) {
      const hazardTourId = hazardTourIdForKind(activeHazardKind);
      if (!seen(hazardTourId)) {
        if (fireUrgent(hazardTourId)) return;
      }
    }

    // 7. Enemy Impatience / Rush bar active on restless foes (Boar, Bear, World Eater, Porcupine)
    if (showInactivityBar && !seen('combat_inactivity_bar')) {
      if (fireUrgent('combat_inactivity_bar')) return;
    }

    // 8. Very first battle basics (1-1 AFTER landing the first glowing match so play starts immediately!)
    if (isFirstLevel && run.matches >= 1 && !seen('combat_first_battle')) {
      if (fireUrgent('combat_first_battle')) return;
    }

    // 8b. Guided 1-1 Phase 4: Blast Powder arrives mid-fight, then forced explosion explains what the Damage Bar shows (no busy modal!)
    const tut = run.openingTutorial;
    if (tut && tut.phase === 'weapon') {
      if (tut.weaponGiven && !tut.firstBlastLanded && run.weapons.length > 0 && !seen('combat_weapon_belt')) {
        if (fireUrgent('combat_weapon_belt')) return;
      }
      if (
        tut.firstBlastLanded &&
        showDamageHud &&
        Boolean(run.lastSetIgnition) &&
        !seen('combat_score_equation')
      ) {
        if (fireUrgent('combat_score_equation')) return;
      }
    }

    // ── NON-URGENT HUD INTRODUCTIONS (paced to at most 1 per match & 2 per fight!) ──
    if (hudIntrosShownRef.current >= MAX_HUD_INTROS_PER_FIGHT) return;
    if (run.matches <= lastHudIntroMatchRef.current) return;

    const fireHudIntro = (tourId: string): boolean => {
      if (triggerTour(tourId, { speaker: run.fighter })) {
        lastHudIntroMatchRef.current = run.matches;
        hudIntrosShownRef.current += 1;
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

    // 11. Damage Bar explanation (1-3..1-4 display-only fallback) & Damage Breakdown modal tour (1-5+ with more weapons!)
    const skipEarlyBonuses = isFirstLevel || !run.features.has('gear');
    if (
      canInspectScoreBar &&
      showDamageHud &&
      run.matches >= 1 &&
      Boolean(run.lastSetIgnition) &&
      !seen('combat_score_modal')
    ) {
      if (fireHudIntro('combat_score_modal')) return;
    } else if (
      !canInspectScoreBar &&
      !skipEarlyBonuses &&
      !isSecondLevel &&
      showDamageHud &&
      run.matches >= 1 &&
      Boolean(run.lastSetIgnition) &&
      !seen('combat_score_equation')
    ) {
      if (fireHudIntro('combat_score_equation')) return;
    }

    // 12. First battle with an Evolution charging on the belt
    if (evolvingWeaponId && !seen('combat_evolution_charging')) {
      if (fireHudIntro('combat_evolution_charging')) return;
    }

    // 13. Special bonus card (Gold / Power & Holo / Wild) appeared — fire ONLY the specific card kind on board!
    if (!skipEarlyBonuses && specialSlotIdx >= 0 && activeSpecialKind) {
      const specialTourId = specialBonusTourIdForKind(activeSpecialKind);
      if (!seen(specialTourId)) {
        if (fireHudIntro(specialTourId)) return;
      }
    }

    // 14. Hints available (defer off Summit Floor 1 so opening climb fight stays snappy!)
    if (!isSpireFirstFloor && run.features.has('hints') && run.stats.hints > 0 && !seen('combat_hints')) {
      if (fireHudIntro('combat_hints')) return;
    }

    // 15. Grace Shields available (2-8+, deferred off Summit Floor 1)
    if (!isSpireFirstFloor && run.features.has('graces') && run.stats.graces > 0 && !seen('combat_graces')) {
      if (fireHudIntro('combat_graces')) return;
    }

    // 16. Tactical Sacrifice / Redraw button unlocked (2-6+)
    if (sacrificeUnlocked && (run.hearts ?? 0) > 1 && !seen('combat_sacrifice_redraw')) {
      if (fireHudIntro('combat_sacrifice_redraw')) return;
    }

    // 17. Fighter passives chips shown on HUD (deferred off Summit Floor 1)
    if (!isSpireFirstFloor && passiveIds.length > 0 && !seen('combat_passives_hud')) {
      if (fireHudIntro('combat_passives_hud')) return;
    }
  }, [
    canTrigger,
    spotlight,
    triggerTour,
    evolutionCutInActive,
    evoCutInShown,
    isSpire,
    level.id,
    run.fighter,
    run.matches,
    run.parry,
    run.surge?.active,
    run.hearts,
    run.weapons,
    run.features,
    run.stats.hints,
    run.stats.graces,
    run.lastSetIgnition,
    run.openingTutorial,
    showDamageHud,
    canInspectScoreBar,
    sacrificeUnlocked,
    showInactivityBar,
    evolvedWeaponId,
    evolvingWeaponId,
    snareSlotIdx,
    pinataSlotIdx,
    markedSlotIdx,
    hazardSlotIdx,
    activeHazardKind,
    specialSlotIdx,
    activeSpecialKind,
    passiveIds.length,
  ]);

  const replayRelevantCombatGuide = useCallback(() => {
    if (!triggerTour) return;
    const isFirstLevel = !isSpire && level.id === MAIN_LEVELS[0].id;
    const tourId = pickRelevantCombatTour({
      parryPhase: run.parry?.phase ?? null,
      parryCounterKind: run.parry?.spec.counter.kind ?? null,
      surgeActive: Boolean(run.surge?.active),
      hasEvolvedWeapon: Boolean(evolvedWeaponId),
      hasChargingEvolution: Boolean(evolvingWeaponId),
      hasSnare: snareSlotIdx >= 0,
      hasHazard: hazardSlotIdx >= 0,
      hazardKind: activeHazardKind,
      hasInactivityBar: showInactivityBar,
      hasPinata: pinataSlotIdx >= 0,
      hasMarked: markedSlotIdx >= 0,
      hasSpecial: specialSlotIdx >= 0,
      specialKind: activeSpecialKind,
      hasWeapons: run.weapons.length > 0,
      showDamageHud,
      canInspectScoreBar,
      hasHearts: run.hearts !== null,
      isFirstLevel,
    });
    triggerTour(tourId, { force: true, speaker: run.fighter });
  }, [
    triggerTour,
    isSpire,
    level.id,
    run.parry?.phase,
    run.parry?.spec.counter.kind,
    run.surge?.active,
    run.fighter,
    run.hearts,
    run.weapons.length,
    evolvedWeaponId,
    evolvingWeaponId,
    snareSlotIdx,
    hazardSlotIdx,
    activeHazardKind,
    showInactivityBar,
    pinataSlotIdx,
    markedSlotIdx,
    specialSlotIdx,
    activeSpecialKind,
    showDamageHud,
    canInspectScoreBar,
  ]);

  return {
    spotlightFrozen: Boolean(spotlight?.isActive),
    replayRelevantCombatGuide,
  };
}
