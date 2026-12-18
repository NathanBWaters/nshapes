/** Just-in-time Clair Obscur combat spotlight hook for `AdventureRun` (Adventure & Starfall Summit). */
import { useCallback, useEffect, useMemo, useRef } from 'react';
import type { View } from 'react-native';
import type { Card } from '@/types';
import type { Anchors } from '@/adventure/fx/anchors';
import type { AnchorName } from '@/adventure/fx/types';
import type { LevelDef, RunState } from '@/adventure/types';
import { isCardMarked, type BountyState } from '@/adventure/engine/cardPredicates';
import { MAIN_LEVELS } from '@/adventure/data/levels';
import { swapsForWeapon } from '@/adventure/swaps/resolve';
import { measureViewWindowRect, useSpotlightOptional } from './SpotlightContext';
import { useSpotlightTarget } from './SpotlightTarget';
import { SpotlightStorage } from './storage';
import type { TargetRect } from './types';

type AnchorsWithLive = Anchors & { measureLive?: (name: AnchorName) => Promise<TargetRect | null> };

export type BoardHazardKind = 'face_down' | 'bomb' | 'armor' | 'dud';
export type SpecialBonusCardKind = 'gold' | 'power_holo' | 'wild';

const HAZARD_TOUR: Record<BoardHazardKind, string> = {
  face_down: 'combat_hazard_face_down', bomb: 'combat_hazard_bomb',
  armor: 'combat_hazard_armor', dud: 'combat_hazard_dud',
};
const SPECIAL_TOUR: Record<SpecialBonusCardKind, string> = {
  gold: 'combat_gold_card', power_holo: 'combat_power_holo_card', wild: 'combat_wild_card',
};
const SPECIAL_ORDER: readonly SpecialBonusCardKind[] = ['wild', 'power_holo', 'gold'];
const MAX_HUD_INTROS_PER_FIGHT = 2;

/**
 * Combat tours allowed in Co-Op as sleek, non-blocking floating tooltips.
 * They teach Counters, Marked/Piñata cards, Bombs, Snares, Weapons, and Evolutions
 * without ever freezing the shared Co-Op clock or blocking board taps.
 */
export const COOP_COMBAT_TOOLTIP_TOURS: ReadonlySet<string> = new Set([
  'combat_counter_bar',
  'combat_counter_specific',
  'combat_marked_cards',
  'combat_pinata_card',
  'combat_hazard_bomb',
  'combat_snare_card',
  'combat_weapon_belt',
  'combat_evolution_ignited',
]);

export const isSnareCard = (c: Card) => Boolean(c.snare);
const isEnemyDud = (c: Card) => Boolean(c.isDud && c.ashSetsLeft === undefined && c.ashUntil === undefined);
const isEnemyArmor = (c: Card) => Boolean(c.health !== undefined && c.health > 1 && c.cairnTier === undefined);
export const isPinataMarkedCard = (c: Card) => Boolean((c.bounty ?? 0) > 0 && (c.health ?? 1) > 1);
export const hazardTourIdForKind = (kind: BoardHazardKind) => HAZARD_TOUR[kind];
export const specialBonusTourIdForKind = (kind: SpecialBonusCardKind) => SPECIAL_TOUR[kind];

export const hazardKindOfCard = (c: Card): BoardHazardKind | null => {
  if (c.snare || (c.bounty !== undefined && c.bounty > 0) || c.tar !== undefined) return null;
  if (c.hasBomb || c.hasCountdown) return 'bomb';
  if (isEnemyDud(c)) return 'dud';
  if (c.isFaceDown && c.fogFlipAt === undefined) return 'face_down';
  return isEnemyArmor(c) ? 'armor' : null;
};
export const isHazardCard = (c: Card): boolean => hazardKindOfCard(c) !== null;

export const specialBonusKindOfCard = (c: Card, bounty?: BountyState | null): SpecialBonusCardKind | null => {
  if (isCardMarked(c, bounty) || isSnareCard(c) || isHazardCard(c)) return null;
  if (c.isWild) return 'wild';
  if (c.holo || (c.bonusPoints ?? 0) > 0) return 'power_holo';
  return (c.bonusMoney ?? 0) > 0 ? 'gold' : null;
};
export const isSpecialBonusCard = (c: Card, bounty?: BountyState | null): boolean =>
  specialBonusKindOfCard(c, bounty) !== null;

export const unionTargetRects = (rects: readonly (TargetRect | null | undefined)[]): TargetRect | null => {
  const valid = rects.filter((r): r is TargetRect => Boolean(r && r.width > 0 && r.height > 0));
  if (!valid.length) return null;
  const x = Math.min(...valid.map(r => r.x));
  const y = Math.min(...valid.map(r => r.y));
  return { x, y, width: Math.max(...valid.map(r => r.x + r.width)) - x, height: Math.max(...valid.map(r => r.y + r.height)) - y };
};

export interface RelevantCombatTourContext {
  parryPhase?: 'calm' | 'windup' | null; parryCounterKind?: string | null;
  surgeActive?: boolean; hasEvolvedWeapon?: boolean; hasChargingEvolution?: boolean;
  hasSnare?: boolean; hasHazard?: boolean; hazardKind?: BoardHazardKind | null;
  hasInactivityBar?: boolean; hasPinata?: boolean; hasMarked?: boolean;
  hasSwappedWeapon?: boolean;
  hasSpecial?: boolean; specialKind?: SpecialBonusCardKind | null;
  hasWeapons?: boolean; showDamageHud?: boolean; canInspectScoreBar?: boolean;
  hasHearts?: boolean; isFirstLevel?: boolean;
}

export const pickRelevantCombatTour = (ctx: RelevantCombatTourContext): string => {
  const hit = [
    ctx.parryPhase === 'windup' &&
      (ctx.parryCounterKind && ctx.parryCounterKind !== 'any' ? 'combat_counter_specific' : 'combat_counter_bar'),
    ctx.surgeActive && 'combat_shading_surge',
    ctx.hasEvolvedWeapon && 'combat_evolution_ignited',
    ctx.hasSnare && 'combat_snare_card',
    ctx.hasHazard && ctx.hazardKind && hazardTourIdForKind(ctx.hazardKind),
    ctx.hasInactivityBar && 'combat_inactivity_bar',
    ctx.hasPinata && 'combat_pinata_card',
    ctx.hasMarked && 'combat_marked_cards',
    ctx.hasSwappedWeapon && 'combat_swap_triggered',
    ctx.hasChargingEvolution && 'combat_evolution_charging',
    ctx.hasSpecial && ctx.specialKind && specialBonusTourIdForKind(ctx.specialKind),
    ctx.hasWeapons && 'combat_weapon_belt',
  ].find(Boolean);
  if (hit) return hit;
  if (ctx.isFirstLevel !== false) return 'combat_first_battle';
  if (ctx.showDamageHud) return ctx.canInspectScoreBar ? 'combat_score_modal' : 'combat_score_equation';
  return ctx.hasHearts ? 'combat_hearts_and_goals' : 'combat_score_equation';
};

export interface UseCombatSpotlightsParams {
  run: RunState; level: LevelDef; anchors: Anchors; stageOriginRef: React.RefObject<View | null>;
  autoPlayer?: boolean; isCoop: boolean; isSpire?: boolean; practice: boolean; ended: boolean;
  opening: boolean; fxBusy: boolean; blockedByModal: boolean;
  evolutionCutInActive?: boolean; evoCutInShown?: boolean; suppressEvoIgnitedSpotlight?: boolean; showPassivesHud: boolean;
  showDamageHud?: boolean; canInspectScoreBar?: boolean; sacrificeUnlocked?: boolean; showInactivityBar?: boolean;
  /** Weapon ID of the swapped weapon that just fired a swapped trigger/rule in this fight. */
  swappedTriggerWeaponId?: string | null;
  /** Persisted save flag (`COACH_KEYS.swapFirstTrigger`) so first-swap spotlight fires once ever. */
  swapFirstTriggerSeen?: boolean;
  /** Callback invoked when `combat_swap_triggered` opens so the caller persists `COACH_KEYS.swapFirstTrigger`. */
  onSwapFirstTriggerShown?: () => void;
  /** Quiet duration since last match (ms) — triggers interactive Hint spotlight at 10s on Hints debut (`2-3`). */
  quietMs?: number;
}

export function useCombatSpotlights({
  run, level, anchors, stageOriginRef, autoPlayer, isCoop, isSpire = false, practice, ended,
  opening, fxBusy, blockedByModal, evolutionCutInActive = false, evoCutInShown = false, suppressEvoIgnitedSpotlight = false,
  showPassivesHud, showDamageHud = false, canInspectScoreBar = false,
  sacrificeUnlocked = false, showInactivityBar = false,
  swappedTriggerWeaponId = null, swapFirstTriggerSeen = false, onSwapFirstTriggerShown, quietMs = 0,
}: UseCombatSpotlightsParams) {
  const spotlight = useSpotlightOptional();
  const setSpeaker = spotlight?.setSpeaker;
  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  const paceRef = useRef({ lastHudMatch: -999, lastUrgentMatch: -999, hudCount: 0, cutInPlayed: new Set<string>() });
  const coopTipShownAtMatchesRef = useRef<number | null>(null);

  useEffect(() => {
    paceRef.current = { lastHudMatch: -999, lastUrgentMatch: -999, hudCount: 0, cutInPlayed: new Set() };
    coopTipShownAtMatchesRef.current = null;
  }, [level.id]);
  useEffect(() => setSpeaker?.(run.fighter), [setSpeaker, run.fighter]);
  useEffect(() => { if (ended) dismissTransient?.(); }, [ended, dismissTransient]);
  useEffect(() => () => dismissTransient?.(), [dismissTransient]);

  const activeNonBlockingTourId = spotlight?.session?.nonBlocking ? spotlight.session.tour.id : null;
  useEffect(() => {
    if (!isCoop || !activeNonBlockingTourId || !dismissTransient) {
      coopTipShownAtMatchesRef.current = null;
      return;
    }
    if (coopTipShownAtMatchesRef.current === null) {
      coopTipShownAtMatchesRef.current = run.matches;
      return;
    }
    if (run.matches > coopTipShownAtMatchesRef.current) {
      coopTipShownAtMatchesRef.current = null;
      paceRef.current.lastHudMatch = run.matches;
      dismissTransient(activeNonBlockingTourId);
    }
  }, [isCoop, activeNonBlockingTourId, run.matches, dismissTransient]);

  useEffect(() => {
    if (!isCoop || !dismissTransient) return;
    if ((activeNonBlockingTourId === 'combat_counter_bar' || activeNonBlockingTourId === 'combat_counter_specific') && run.parry?.phase !== 'windup') {
      coopTipShownAtMatchesRef.current = null;
      dismissTransient(activeNonBlockingTourId);
    }
  }, [isCoop, activeNonBlockingTourId, run.parry?.phase, dismissTransient]);

  const measureAnchor = useCallback(async (name: AnchorName): Promise<TargetRect | null> => {
    const live = (anchors as AnchorsWithLive).measureLive;
    if (typeof live === 'function') {
      const rect = await live(name);
      if (rect && rect.width > 0 && rect.height > 0) return rect;
    }
    const local = anchors.rect(name);
    if (!local || local.w <= 0 || local.h <= 0) {
      anchors.measure();
      return null;
    }
    const origin = await measureViewWindowRect(stageOriginRef.current, 0, false);
    return origin ? { x: origin.x + local.x, y: origin.y + local.y, width: local.w, height: local.h } : null;
  }, [anchors, stageOriginRef]);

  const bounty = run.gear.bounty;
  const replacingSet = useMemo(() => new Set(run.replacing), [run.replacing]);
  const liveBoardRef = useRef({ board: run.board, bounty, replacing: replacingSet });
  liveBoardRef.current = { board: run.board, bounty, replacing: replacingSet };

  const slots = useMemo(() => {
    const find = (pred: (c: Card) => boolean) => run.board.findIndex(c => !replacingSet.has(c.id) && pred(c));
    const hazard = find(isHazardCard);
    const special = Object.fromEntries(SPECIAL_ORDER.map(k => [k, find(c => specialBonusKindOfCard(c, bounty) === k)])) as Record<SpecialBonusCardKind, number>;
    return {
      pinata: find(isPinataMarkedCard), marked: find(c => isCardMarked(c, bounty)), snare: find(isSnareCard),
      hazard, hazardKind: hazard >= 0 ? hazardKindOfCard(run.board[hazard]) : null, special,
    };
  }, [run.board, bounty, replacingSet]);

  const seenIds = spotlight?.persisted.seenIds;
  const activeTourId = spotlight?.session?.tour.id ?? null;
  const specialPick =
    SPECIAL_ORDER.find(k => activeTourId === SPECIAL_TOUR[k] && slots.special[k] >= 0) ??
    SPECIAL_ORDER.find(k => slots.special[k] >= 0 && !seenIds?.includes(SPECIAL_TOUR[k])) ??
    SPECIAL_ORDER.find(k => slots.special[k] >= 0) ?? null;
  const specialSlotIdx = specialPick ? slots.special[specialPick] : -1;

  const firstWeaponId = run.weapons[0]?.id ?? null;
  const evolvingWeaponId =
    run.weaponEvolutions.find(t => t.phase === 'charging' && (t.progress > 0 || t.almostReady))?.weaponId ??
    run.weaponEvolutions.find(t => t.phase === 'charging')?.weaponId ?? null;
  const evolvedWeaponId = run.weaponEvolutions.find(t => t.phase === 'active')?.weaponId ?? null;
  const swappedWeaponId =
    (swappedTriggerWeaponId && run.weapons.some(w => w.id === swappedTriggerWeaponId) ? swappedTriggerWeaponId : null) ??
    run.weapons.find(w => swapsForWeapon(run.weaponSwaps, w.id).length > 0)?.id ?? null;
  useEffect(() => { if (evolutionCutInActive && evolvedWeaponId) paceRef.current.cutInPlayed.add(evolvedWeaponId); }, [evolutionCutInActive, evolvedWeaponId]);

  const passiveIds = showPassivesHud ? run.passives : [];
  const measureWeapon = (id: string | null) => (id ? measureAnchor(`weapon:${id}`) : Promise.resolve(null));
  const measureLiveSlot = (cachedIdx: number, match: (c: Card, b?: BountyState | null) => boolean) => {
    const live = liveBoardRef.current;
    const ok = (c: Card | undefined) => Boolean(c && !live.replacing.has(c.id) && match(c, live.bounty));
    const idx = cachedIdx >= 0 && ok(live.board[cachedIdx]) ? cachedIdx : live.board.findIndex(ok);
    return idx >= 0 ? measureAnchor(`slot:${idx}`) : Promise.resolve(null);
  };

  useSpotlightTarget('combat:board', { enabled: true, measure: () => measureAnchor('board') });
  useSpotlightTarget('combat:hearts', { enabled: run.hearts !== null && run.maxHearts !== null, measure: () => measureAnchor('hearts') });
  useSpotlightTarget('combat:hint-btn', { enabled: run.features.has('hints'), measure: () => measureAnchor('hint') });
  useSpotlightTarget('combat:weapon-first', { enabled: Boolean(firstWeaponId), measure: () => measureWeapon(firstWeaponId) });
  useSpotlightTarget('combat:weapon-evolving', { enabled: Boolean(evolvingWeaponId), measure: () => measureWeapon(evolvingWeaponId) });
  useSpotlightTarget('combat:weapon-evolved', { enabled: Boolean(evolvedWeaponId), measure: () => measureWeapon(evolvedWeaponId) });
  useSpotlightTarget('combat:weapon-swapped', { enabled: Boolean(swappedWeaponId), measure: () => measureWeapon(swappedWeaponId) });
  useSpotlightTarget('combat:passives-strip', {
    enabled: passiveIds.length > 0,
    measure: async () => (passiveIds.length ? unionTargetRects(await Promise.all(passiveIds.map(id => measureAnchor(`passive:${id}`)))) : null),
  });
  const preferPinataMark =
    slots.pinata >= 0 &&
    (activeTourId === 'combat_pinata_card' ||
      (!seenIds?.includes('combat_pinata_card') && !run.weapons.some(w => w.id === 'magnet')));
  useSpotlightTarget('combat:card-marked', {
    enabled: slots.marked >= 0,
    measure: () =>
      preferPinataMark
        ? measureLiveSlot(slots.pinata, isPinataMarkedCard)
        : measureLiveSlot(slots.marked, isCardMarked),
  });
  useSpotlightTarget('combat:card-snare', { enabled: slots.snare >= 0, measure: () => measureLiveSlot(slots.snare, isSnareCard) });
  useSpotlightTarget('combat:card-hazard', { enabled: slots.hazard >= 0, measure: () => measureLiveSlot(slots.hazard, isHazardCard) });
  useSpotlightTarget('combat:card-special', { enabled: specialSlotIdx >= 0, measure: () => measureLiveSlot(specialSlotIdx, isSpecialBonusCard) });

  const canTrigger = Boolean(spotlight) && !autoPlayer && !practice && !ended && !opening &&
    !fxBusy && !blockedByModal && !evolutionCutInActive && !spotlight?.isActive && run.status === 'playing';
  const isFirstLevel = !isSpire && level.id === MAIN_LEVELS[0].id;

  useEffect(() => {
    if (!canTrigger || !spotlight || !triggerTour) return;
    const isSecondLevel = !isSpire && level.id === MAIN_LEVELS[1]?.id;
    const spireFloor = isSpire ? /^spire-(\d+)-(\d+)-/.exec(level.id) : null;
    const isSpireFirstFloor = isSpire && (!spireFloor || (Number(spireFloor[1]) <= 1 && Number(spireFloor[2]) <= 1));
    const seen = (id: string) => spotlight.persisted.seenIds.includes(id) || SpotlightStorage.hasSeen(id);
    const tryFire = (list: readonly (string | false | null | undefined)[], isHud: boolean) => {
      for (const id of list) {
        if (!id || seen(id)) continue;
        if (isCoop && !COOP_COMBAT_TOOLTIP_TOURS.has(id)) continue;
        if (triggerTour(id, { speaker: run.fighter, nonBlocking: isCoop })) {
          paceRef.current.lastHudMatch = run.matches;
          if (!isHud) paceRef.current.lastUrgentMatch = run.matches;
          if (isCoop) coopTipShownAtMatchesRef.current = run.matches;
          if (isHud) paceRef.current.hudCount += 1;
          if (id === 'combat_swap_triggered') onSwapFirstTriggerShown?.();
          return true;
        }
      }
      return false;
    };

    const skipEvo =
      Boolean(evoCutInShown) ||
      Boolean(suppressEvoIgnitedSpotlight) ||
      Boolean(evolvedWeaponId && paceRef.current.cutInPlayed.has(evolvedWeaponId));
    const tut = run.openingTutorial;
    const isHintsDebutStage = !isSpire && (level.id === '2-3' || level.introduces === 'hints');
    const hintDebutQuietDue =
      isHintsDebutStage &&
      run.features.has('hints') &&
      run.stats.hints > 0 &&
      quietMs >= 10_000 &&
      !seen('combat_hints');
    // Never chain multiple blocking urgent tours back-to-back on the same match/windup beat.
    const canFireUrgent = isCoop || run.matches > paceRef.current.lastUrgentMatch || hintDebutQuietDue;
    if (canFireUrgent && tryFire([
      run.parry?.phase === 'windup' && (!seen('combat_counter_bar') ? 'combat_counter_bar' : run.parry.spec.counter.kind !== 'any' && 'combat_counter_specific'),
      evolvedWeaponId && !evolutionCutInActive && !skipEvo && 'combat_evolution_ignited',
      slots.snare >= 0 && 'combat_snare_card',
      slots.marked >= 0 && (slots.pinata >= 0 && !run.weapons.some(w => w.id === 'magnet') ? 'combat_pinata_card' : 'combat_marked_cards'),
      run.surge?.active && 'combat_shading_surge',
      swappedTriggerWeaponId && !swapFirstTriggerSeen && 'combat_swap_triggered',
      slots.hazard >= 0 && slots.hazardKind && hazardTourIdForKind(slots.hazardKind),
      showInactivityBar && 'combat_inactivity_bar',
      hintDebutQuietDue && 'combat_hints',
      isFirstLevel && run.matches >= 1 && 'combat_first_battle',
      tut?.phase === 'weapon' && tut.weaponGiven && !tut.firstBlastLanded && run.weapons.length > 0 && 'combat_weapon_belt',
      tut?.phase === 'weapon' && tut.firstBlastLanded && showDamageHud && Boolean(run.lastSetIgnition) && 'combat_score_equation',
    ], false)) return;

    if (paceRef.current.hudCount >= MAX_HUD_INTROS_PER_FIGHT || run.matches <= paceRef.current.lastHudMatch) return;
    const skipEarly = isFirstLevel || !run.features.has('gear');
    const hasDamage = showDamageHud && run.matches >= 1 && Boolean(run.lastSetIgnition);
    tryFire([
      !isSpire && !isFirstLevel && run.hearts !== null && 'combat_hearts_and_goals',
      run.weapons.length > 0 && 'combat_weapon_belt',
      canInspectScoreBar && hasDamage && 'combat_score_modal',
      !canInspectScoreBar && !seen('combat_score_modal') && !skipEarly && !isSecondLevel && hasDamage && 'combat_score_equation',
      evolvingWeaponId && 'combat_evolution_charging',
      !skipEarly && specialSlotIdx >= 0 && specialPick && specialBonusTourIdForKind(specialPick),
      !isSpireFirstFloor && run.features.has('hints') && run.stats.hints > 0 && 'combat_hints',
      sacrificeUnlocked && (run.hearts ?? 0) > 1 && 'combat_sacrifice_redraw',
      !isSpireFirstFloor && passiveIds.length > 0 && 'combat_passives_hud',
    ], true);
  }, [
    canTrigger, isCoop, spotlight, triggerTour, evolutionCutInActive, evoCutInShown, suppressEvoIgnitedSpotlight, isSpire, isFirstLevel, level.id, level.introduces,
    run.fighter, run.matches, run.parry, run.surge?.active, run.hearts, run.weapons, run.features,
    run.stats.hints, run.lastSetIgnition, run.openingTutorial, showDamageHud, canInspectScoreBar,
    sacrificeUnlocked, showInactivityBar, evolvedWeaponId, evolvingWeaponId, swappedTriggerWeaponId, swapFirstTriggerSeen, onSwapFirstTriggerShown, quietMs,
    slots, specialSlotIdx, specialPick, passiveIds.length,
  ]);

  const replayRef = useRef<{ ctx: RelevantCombatTourContext; fighter: RunState['fighter']; isCoop: boolean } | null>(null);
  replayRef.current = {
    fighter: run.fighter,
    isCoop,
    ctx: {
      parryPhase: run.parry?.phase ?? null, parryCounterKind: run.parry?.spec.counter.kind ?? null,
      surgeActive: Boolean(run.surge?.active), hasEvolvedWeapon: Boolean(evolvedWeaponId), hasChargingEvolution: Boolean(evolvingWeaponId),
      hasSnare: slots.snare >= 0, hasHazard: slots.hazard >= 0, hazardKind: slots.hazardKind, hasInactivityBar: showInactivityBar,
      hasPinata: slots.pinata >= 0, hasMarked: slots.marked >= 0, hasSwappedWeapon: Boolean(swappedWeaponId),
      hasSpecial: specialSlotIdx >= 0, specialKind: specialPick,
      hasWeapons: run.weapons.length > 0, showDamageHud, canInspectScoreBar, hasHearts: run.hearts !== null, isFirstLevel,
    },
  };
  const replayRelevantCombatGuide = useCallback(() => {
    if (replayRef.current) {
      triggerTour?.(pickRelevantCombatTour(replayRef.current.ctx), {
        force: true,
        speaker: replayRef.current.fighter,
        nonBlocking: replayRef.current.isCoop,
      });
    }
  }, [triggerTour]);

  return { spotlightFrozen: Boolean(spotlight?.isBlockingActive), replayRelevantCombatGuide };
}
