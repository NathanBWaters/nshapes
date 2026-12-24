import React, { memo, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, StyleSheet, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { Card as CardType, PlayerStats, CardReward, AttributeName, Weapon, BoardConnection } from '@/types';
import Card from './Card';
import { CardCellProvider } from './cardCell';
import CardMotion, { CARD_MOTION, CardLeaving } from './CardMotion';
import { BoardLinkTethers } from './BoardLinkTethers';
import RewardReveal from './RewardReveal';
import { recordComponentRender } from '@/utils/perfWatchdog';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { ProcAccumulatorState } from '@/adventure/engine/entropy';
import { isCardSticky, type BountyState } from '@/adventure/engine/cardPredicates';
import { isCardSelectable } from '@/adventure/engine/sets';
import { isValidCombination } from '@/utils/gameUtils';
import { findSet, resolveMatch } from '@/utils/matchResolution';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, MS, STAGGER, reducedFadeMs, stayTiming } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { band } from '@/audio';
import { playLinkBurst, playSelect, playSound } from '@/utils/sounds';

/** Standalone RewardReveal display hold (Adventure/Summit runs with `quietRewards` and `FX_BUDGET.maxBoardSettleMs`). */
export const REWARD_REVEAL_MS = 1500;
export const BOARD_SLEEPY_IDLE_MS = 25000;
const DEFAULT_ATTRIBUTES: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const DEFAULT_COLUMNS = 3;

/**
 * Resolve responsive board column count: 3 columns on portrait/tall screens (and on boards with
 * 3-column-indexed geometry such as a 2x2 Giant card or directional Snares), switching cleanly to
 * 4–5 columns on short wide landscape viewports (`winW > winH && winH < 540`) so 12–18 card boards
 * stay legible.
 */
export const resolveBoardColumns = (
  cardCount: number,
  isShortLandscape: boolean,
  lockThreeColumns = false
): number => {
  if (!isShortLandscape || lockThreeColumns || cardCount <= 9) return DEFAULT_COLUMNS;
  if (cardCount <= 12 || cardCount === 16) return 4;
  return 5;
};

const nowTapMs = () =>
  typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now();

function useSyncedState<T>(initial: T) {
  const [value, setValue] = useState<T>(initial);
  const ref = useRef<T>(value);
  const setSync = useCallback((updater: T | ((prev: T) => T)) => {
    const next = typeof updater === 'function' ? (updater as (p: T) => T)(ref.current) : updater;
    ref.current = next;
    setValue(next);
  }, []);
  return [value, ref, setSync] as const;
}

interface GameBoardProps {
  cards: CardType[];
  onMatch: (
    cards: CardType[],
    rewards: CardReward[],
    weaponEffects?: WeaponEffectResult,
    info?: { hinted: boolean; pickOffsetsMs?: [number, number, number] },
  ) => void;
  onContrabandMatch?: (cards: CardType[], info?: { pickOffsetsMs?: [number, number, number] }) => void;
  canForgeNearMiss?: boolean;
  allowSelectClogged?: boolean;
  onMatchStart?: () => void;
  onInvalidSelection: (cards: CardType[]) => void;
  playerStats: PlayerStats;
  weapons?: Weapon[];
  isPlayerTurn: boolean;
  activeAttributes?: AttributeName[];
  onSelectedCountChange?: (count: number) => void;
  onSelectedCardsChange?: (cards: CardType[]) => void;
  onHintStateChange?: (hasHint: boolean) => void;
  onBoardIdleChange?: (isIdle: boolean) => void;
  onUseHint?: () => void;
  triggerHint?: number;
  triggerClearHint?: number;
  onCardBurn?: (card: CardType) => void;
  isPaused?: boolean;
  autoPlayer?: boolean;
  disableManualHint?: boolean;
  connections?: BoardConnection[];
  glowingCardIds?: string[];
  manualHintCardIds?: string[];
  tutorialGlowCardIds?: string[];
  autoPlayerPreferredCardIds?: string[];
  allowLockedCurseMatch?: boolean;
  dimmedCardIds?: string[];
  dimmedOpacity?: number;
  slotRef?: (index: number) => (node: View | null) => void;
  onSlotLayout?: () => void;
  quietRewards?: boolean;
  effects?: boolean;
  rng?: () => number;
  procAccum?: ProcAccumulatorState;
  triggerCardSlot?: { index: number; seq: number } | null;
  triggerClearSelection?: number;
  disableSleepyIdle?: boolean;
  skipEchoRoll?: boolean;
  bounty?: BountyState | null;
  externalMatchedCardIds?: readonly string[];
  /** Authoritative card IDs currently queued for replacement by the parent engine (e.g. `run.replacing`). Cards kept on the board outside this list (like Cairn Turtle's stone card) stay visible and immediately clickable. */
  replacingCardIds?: readonly string[];
  suppressAutoCommit?: boolean;
  /** Optional explicit grid column count override (defaults to responsive 3 / 4–5 in short wide landscape). */
  columns?: number;
  /** Fires when the player taps a snared card as pick #1 or #2 (before committing pick #3), alongside a muted warning bonk. */
  onSnareTapWarning?: (card: CardType, safeTarget: CardType | null) => void;
  /** When true, Time Bomb / Countdown cards display a crisp "MATCH TO DEFUSE" onboarding cue. */
  showBombDefuseHint?: boolean;
  /** Optional controlled selection IDs for LiveDemoBoard (overrides internal selectedCards). */
  demoSelectedIds?: readonly string[];
  /** Optional controlled missed-card IDs for LiveDemoBoard (overrides internal missedCardIds). */
  demoMissedIds?: readonly string[];
  /** Optional slot index spotlighted forward (`scale: 1.12`, `zIndex: 25`) for LiveDemoBoard. */
  demoSpotlightSlot?: number | null;
  /** Non-interactive demo presentation mode (`pointerEvents="none"`, no sleepy idle, no disabled dimming). */
  demoQuiet?: boolean;
}

const GameBoard: React.FC<GameBoardProps> = ({
  cards, onMatch, onContrabandMatch, canForgeNearMiss = false, allowSelectClogged = false,
  onMatchStart, onInvalidSelection, playerStats, weapons, isPlayerTurn,
  activeAttributes = DEFAULT_ATTRIBUTES, onSelectedCountChange, onSelectedCardsChange,
  onHintStateChange, onBoardIdleChange, onUseHint, triggerHint, triggerClearHint,
  onCardBurn, isPaused = false, autoPlayer = false, disableManualHint = false,
  connections = [], glowingCardIds, manualHintCardIds, tutorialGlowCardIds,
  autoPlayerPreferredCardIds, allowLockedCurseMatch = false, dimmedCardIds,
  dimmedOpacity = 0.4, slotRef, onSlotLayout, quietRewards = false, effects = true,
  rng, procAccum, triggerCardSlot, triggerClearSelection, disableSleepyIdle = false,
  skipEchoRoll = false, bounty = null, externalMatchedCardIds, replacingCardIds, suppressAutoCommit = false,
  columns: columnsProp, onSnareTapWarning, showBombDefuseHint = false,
  demoSelectedIds, demoMissedIds, demoSpotlightSlot, demoQuiet = false,
}) => {
  recordComponentRender('GameBoard');
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winW > winH && winH > 0 && winH < 540;
  const lockThreeColumns = useMemo(() => cards.some(c => Boolean(c.isGiant || c.giantHostId || c.snare)), [cards]);
  const cols = columnsProp ?? resolveBoardColumns(cards.length, isShortLandscape, lockThreeColumns);
  const rngRef = useRef(rng);
  rngRef.current = rng;
  const nextRand = useCallback(() => (rngRef.current ? rngRef.current() : Math.random()), []);

  const [selectedCards, selectedCardsRef, setSelectedCardsSync] = useSyncedState<CardType[]>([]);
  const [matchedCardIds, matchedCardIdsRef, setMatchedCardIdsSync] = useSyncedState<string[]>([]);
  const [revealingRewards, revealingRewardsRef, setRevealingRewardsSync] = useSyncedState<(CardReward & { matchId: number })[]>([]);
  const [hintCards, setHintCards] = useState<string[]>([]);
  const hintCardsRef = useRef<string[]>([]);
  hintCardsRef.current = hintCards;
  const isControlledHint = manualHintCardIds !== undefined;
  const effectiveManualHintIds = isControlledHint ? manualHintCardIds : hintCards;
  const effectiveManualHintIdsRef = useRef<string[]>(effectiveManualHintIds);
  effectiveManualHintIdsRef.current = effectiveManualHintIds;

  // Idle detection for the fighter's sleepy state
  const [isSleepyIdle, setIsSleepyIdle] = useState(false);
  const lastInteractionTimeRef = useRef(Date.now());
  const pausedAtRef = useRef<number | null>(isPaused ? Date.now() : null);
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isPaused) { if (pausedAtRef.current === null) pausedAtRef.current = Date.now(); }
    else if (pausedAtRef.current !== null) {
      lastInteractionTimeRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
  }, [isPaused]);

  const effectiveDisableSleepyIdle = disableSleepyIdle || demoQuiet;
  const scheduleIdleTimer = useCallback(() => {
    if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; }
    if (effectiveDisableSleepyIdle) { setIsSleepyIdle(prev => (prev ? false : prev)); return; }
    if (isPaused || isSleepyIdle) return;
    const remaining = Math.max(0, BOARD_SLEEPY_IDLE_MS - (Date.now() - lastInteractionTimeRef.current));
    idleTimerRef.current = setTimeout(() => { idleTimerRef.current = null; setIsSleepyIdle(true); }, remaining);
  }, [effectiveDisableSleepyIdle, isPaused, isSleepyIdle]);

  useEffect(() => {
    scheduleIdleTimer();
    return () => { if (idleTimerRef.current) { clearTimeout(idleTimerRef.current); idleTimerRef.current = null; } };
  }, [scheduleIdleTimer]);

  const markBoardInteraction = useCallback(() => {
    lastInteractionTimeRef.current = Date.now();
    setIsSleepyIdle(prev => (prev ? false : prev));
    scheduleIdleTimer();
  }, [scheduleIdleTimer]);

  useEffect(() => { if (selectedCards.length > 0) markBoardInteraction(); }, [selectedCards, markBoardInteraction]);
  useEffect(() => { onBoardIdleChange?.(isSleepyIdle); }, [isSleepyIdle, onBoardIdleChange]);

  const [missedCardIds, setMissedCardIds] = useState<string[]>([]);
  const missTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markMissed = useCallback((ids: string[]) => {
    setMissedCardIds(ids);
    if (missTimerRef.current) clearTimeout(missTimerRef.current);
    missTimerRef.current = setTimeout(() => {
      missTimerRef.current = null;
      setMissedCardIds(prev => (prev === ids ? [] : prev));
    }, CARD_MOTION.missHoldMs);
  }, []);

  const pendingConfirmRef = useRef<{ timer: ReturnType<typeof setTimeout>; cards: CardType[] } | null>(null);
  const invalidDeselectTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const invalidTrioIdsRef = useRef<Set<string> | null>(null);
  const rewardTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const selectedAtMsRef = useRef<Map<string, number>>(new Map());
  const matchCounterRef = useRef(0);

  const isPlayerTurnRef = useRef(isPlayerTurn); isPlayerTurnRef.current = isPlayerTurn;
  const cardsRef = useRef(cards); cardsRef.current = cards;
  const replacingCardIdsRef = useRef(replacingCardIds); replacingCardIdsRef.current = replacingCardIds;
  const replacingSet = useMemo(
    () => (replacingCardIds !== undefined ? new Set(replacingCardIds) : null),
    [replacingCardIds]
  );
  const allowLockedCurseMatchRef = useRef(allowLockedCurseMatch); allowLockedCurseMatchRef.current = allowLockedCurseMatch;
  const allowSelectCloggedRef = useRef(allowSelectClogged); allowSelectCloggedRef.current = allowSelectClogged;
  const hintsRef = useRef(playerStats.hints); hintsRef.current = playerStats.hints;
  const onCardBurnRef = useRef(onCardBurn); onCardBurnRef.current = onCardBurn;

  const computePickOffsetsMs = (trio: readonly CardType[]): [number, number, number] => {
    const fb = nowTapMs();
    const r0 = selectedAtMsRef.current.get(trio[0]?.id ?? '') ?? fb;
    const r1 = Math.max(r0, selectedAtMsRef.current.get(trio[1]?.id ?? '') ?? r0);
    const r2 = Math.max(r1, selectedAtMsRef.current.get(trio[2]?.id ?? '') ?? r1);
    return [0, Math.round(r1 - r0), Math.round(r2 - r0)];
  };

  const rewardsByCardId = new Map<string, CardReward>();
  revealingRewards.forEach(r => rewardsByCardId.set(r.cardId, r));

  const spaciousSingleBoard = !activeAttributes.includes('number');
  const rows: CardType[][] = [];
  for (let i = 0; i < cards.length; i += cols) rows.push(cards.slice(i, i + cols));

  const seenCardIdsRef = useRef<Set<string> | null>(null);
  const dealDelays = useMemo(() => {
    const seen = seenCardIdsRef.current;
    const fresh = cards.map((c, i) => ({ id: c.id, d: Math.floor(i / cols) + (i % cols) })).filter(c => !seen || !seen.has(c.id));
    const diags = [...new Set(fresh.map(c => c.d))].sort((a, b) => a - b);
    const gap = diags.length > 1 ? Math.min(STAGGER.card, CARD_MOTION.dealSweepMs / (diags.length - 1)) : 0;
    return new Map(fresh.map(c => [c.id, Math.round(diags.indexOf(c.d) * gap)]));
  }, [cards, cols]);
  useEffect(() => { seenCardIdsRef.current = new Set(cards.map(c => c.id)); }, [cards]);

  useEffect(() => {
    const liveById = new Map(cards.map(c => [c.id, c]));
    const canKeep = (c: CardType) => allowSelectClogged || isCardSelectable(c, allowLockedCurseMatch);
    const canConfirmCard = (id: string) => { const l = liveById.get(id); return Boolean(l && isCardSelectable(l, allowLockedCurseMatch)); };

    if (pendingConfirmRef.current) {
      const refreshed = pendingConfirmRef.current.cards.map(c => liveById.get(c.id))
        .filter((c): c is CardType => c !== undefined && isCardSelectable(c, allowLockedCurseMatch));
      if (refreshed.length !== 3) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
      else pendingConfirmRef.current = { ...pendingConfirmRef.current, cards: refreshed };
    }
    setSelectedCardsSync(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next: CardType[] = [];
      for (const oldCard of prev) {
        const live = liveById.get(oldCard.id);
        if (!live || !canKeep(live)) { changed = true; continue; }
        if (live !== oldCard) changed = true;
        next.push(live);
      }
      return changed ? next : prev;
    });
    setMatchedCardIdsSync(prev => {
      if (prev.length === 0) return prev;
      const next = prev.filter(id => {
        const live = liveById.get(id);
        if (!live) return false;
        if (replacingSet !== null) return replacingSet.has(id);
        return !isCardSticky(live) && !(live.cairnTier && live.cairnTier > 0);
      });
      return next.length === prev.length ? prev : next;
    });
    setRevealingRewardsSync(prev => {
      if (prev.length === 0) return prev;
      const next = prev.filter(r => {
        const live = liveById.get(r.cardId);
        if (!live) return false;
        if (replacingSet !== null) return replacingSet.has(r.cardId) && !isCardSticky(live);
        if (quietRewards && (isCardSticky(live) || (live.cairnTier ?? 0) > 0)) return false;
        return true;
      });
      return next.length === prev.length ? prev : next;
    });
    if (hintCardsRef.current.length > 0 && !hintCardsRef.current.every(canConfirmCard)) {
      hintCardsRef.current = [];
      setHintCards([]);
    }
  }, [cards, replacingSet, quietRewards, allowLockedCurseMatch, allowSelectClogged]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    isPlayerTurnRef.current = isPlayerTurn;
    if (isPlayerTurn) return;
    let clearIds: Set<string> | null = null;
    if (pendingConfirmRef.current) {
      clearTimeout(pendingConfirmRef.current.timer);
      clearIds = new Set(pendingConfirmRef.current.cards.map(c => c.id));
      pendingConfirmRef.current = null;
    }
    if (invalidTrioIdsRef.current) {
      const inv = invalidTrioIdsRef.current;
      invalidTrioIdsRef.current = null;
      clearIds = clearIds ? new Set([...clearIds, ...inv]) : inv;
    }
    invalidDeselectTimersRef.current.forEach(clearTimeout);
    invalidDeselectTimersRef.current.clear();
    if (clearIds && clearIds.size > 0) {
      const idsToDrop = clearIds;
      setSelectedCardsSync(prev => {
        const next = prev.filter(c => !idsToDrop.has(c.id));
        return next.length === prev.length ? prev : next;
      });
    }
  }, [isPlayerTurn, setSelectedCardsSync]);

  useEffect(() => {
    const inv = invalidDeselectTimersRef.current;
    const rew = rewardTimersRef.current;
    return () => {
      if (pendingConfirmRef.current) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
      if (missTimerRef.current) { clearTimeout(missTimerRef.current); missTimerRef.current = null; }
      inv.forEach(clearTimeout); inv.clear();
      rew.forEach(clearTimeout); rew.clear();
    };
  }, []);

  useEffect(() => { onSelectedCountChange?.(selectedCards.length); }, [selectedCards.length, onSelectedCountChange]);
  useEffect(() => { onSelectedCardsChange?.(selectedCards); }, [selectedCards, onSelectedCardsChange]);
  useEffect(() => { onHintStateChange?.(effectiveManualHintIds.length > 0); }, [effectiveManualHintIds.length, onHintStateChange]);

  const scheduleRewardClear = useCallback((matchId: number) => {
    const t = setTimeout(() => {
      rewardTimersRef.current.delete(t);
      setRevealingRewardsSync(prev => prev.filter(r => r.matchId !== matchId));
    }, REWARD_REVEAL_MS);
    rewardTimersRef.current.add(t);
  }, [setRevealingRewardsSync]);

  const handleCardBurnComplete = useCallback((card: CardType) => {
    const burnMatchId = ++matchCounterRef.current;
    setMatchedCardIdsSync(prev => [...prev, card.id]);
    setRevealingRewardsSync(prev => [...prev, { cardId: card.id, points: 1, money: 1, effectType: 'fire' as const, matchId: burnMatchId }]);
    onCardBurnRef.current?.(card);
    scheduleRewardClear(burnMatchId);
  }, [setMatchedCardIdsSync, setRevealingRewardsSync, scheduleRewardClear]);

  const findHint = useCallback(() => {
    if (disableManualHint || effectiveManualHintIdsRef.current.length > 0) return;
    if (!(hintsRef.current !== undefined && hintsRef.current > 0)) return;
    if (isControlledHint) { onUseHint?.(); return; }
    const avail = cards.filter(c => !matchedCardIds.includes(c.id) && isCardSelectable(c, allowLockedCurseMatch));
    const set = findSet(avail, activeAttributes);
    if (!set) return;
    const ids = set.map(c => c.id);
    hintCardsRef.current = ids;
    effectiveManualHintIdsRef.current = ids;
    setHintCards(ids);
    onUseHint?.();
  }, [cards, matchedCardIds, onUseHint, disableManualHint, activeAttributes, isControlledHint, allowLockedCurseMatch]);

  const clearHint = useCallback(() => { hintCardsRef.current = []; setHintCards([]); }, []);
  useEffect(() => { if (triggerHint && triggerHint > 0) findHint(); }, [triggerHint]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (triggerClearHint && triggerClearHint > 0) clearHint(); }, [triggerClearHint]); // eslint-disable-line react-hooks/exhaustive-deps

  const commitThreeCards = (rawTrio: CardType[]): { valid: boolean; consumedIds: Set<string> } => {
    if (!isPlayerTurnRef.current) return { valid: false, consumedIds: new Set() };
    const liveById = new Map(cardsRef.current.map(c => [c.id, c]));
    const trio = rawTrio.map(c => liveById.get(c.id))
      .filter((c): c is CardType => c !== undefined && isCardSelectable(c, allowLockedCurseMatchRef.current));
    if (trio.length !== 3) {
      setSelectedCardsSync(prev => prev.map(c => liveById.get(c.id))
        .filter((c): c is CardType => c !== undefined && (allowSelectCloggedRef.current || isCardSelectable(c, allowLockedCurseMatchRef.current))));
      return { valid: false, consumedIds: new Set() };
    }
    const trioIds = new Set(trio.map(c => c.id));
    const pickOffsetsMs = computePickOffsetsMs(trio);
    trio.forEach(c => selectedAtMsRef.current.delete(c.id));
    const validation = isValidCombination(trio, activeAttributes);
    const contrabandUsed = !validation.isValid && validation.invalidAttributes.length === 1 && Boolean(canForgeNearMiss) && Boolean(onContrabandMatch);

    if (contrabandUsed && onContrabandMatch) {
      onMatchStart?.();
      if (!quietRewards) triggerHaptic('success');
      playSound('matchValid');
      const removedIds = trio.filter(c => !isCardSticky(c)).map(c => c.id);
      setMatchedCardIdsSync(prev => [...prev, ...removedIds]);
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
      onContrabandMatch(trio, { pickOffsetsMs });
      return { valid: true, consumedIds: new Set(removedIds) };
    }

    if (validation.isValid) {
      onMatchStart?.();
      if (!quietRewards) triggerHaptic('success');
      playSound('matchValid');
      const matchId = ++matchCounterRef.current;
      const { cards: affectedCards, rewards, weaponEffects, connectedCards } = resolveMatch({
        board: cards, selected: trio, playerStats, weapons, activeAttributes, connections,
        rng: nextRand, procAccum, skipEchoRoll,
      });
      if (weaponEffects.explosiveCards.length > 0) playSound('explosion');
      if (weaponEffects.laserCount > 0) playSound('laser');
      if (weaponEffects.ricochetCards.length > 0) playSound('ricochet');
      if (connectedCards.length > 0) playLinkBurst(connectedCards.length);

      const removedIds = affectedCards.filter(c => !isCardSticky(c)).map(c => c.id);
      const removedIdSet = new Set(removedIds);
      setMatchedCardIdsSync(prev => [...prev, ...removedIds]);
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
      const shownRewards =
        quietRewards && replacingCardIdsRef.current === undefined
          ? rewards.filter(r => removedIdSet.has(r.cardId))
          : rewards;
      if (shownRewards.length > 0) {
        setRevealingRewardsSync(prev => [...prev, ...shownRewards.map(r => ({ ...r, matchId }))]);
      }

      const hinted = trio.some(c => {
        const rawCard = cards.find(rc => rc.id === c.id);
        return (
          effectiveManualHintIdsRef.current.includes(c.id) ||
          Boolean(rawCard?.isHint) ||
          (glowingCardIds?.includes(c.id) ?? false) ||
          (tutorialGlowCardIds?.includes(c.id) ?? false)
        );
      });
      onMatch(affectedCards, rewards, weaponEffects, { hinted, pickOffsetsMs });
      if (shownRewards.length > 0) scheduleRewardClear(matchId);
      return { valid: true, consumedIds: new Set(removedIds) };
    }

    markMissed(trio.map(c => c.id));
    invalidTrioIdsRef.current = trioIds;
    triggerHaptic('error');
    playSound('matchInvalid');
    onInvalidSelection(trio);
    const deselectTimer = setTimeout(() => {
      invalidDeselectTimersRef.current.delete(deselectTimer);
      if (invalidTrioIdsRef.current === trioIds) invalidTrioIdsRef.current = null;
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
    }, CARD_MOTION.missHoldMs);
    invalidDeselectTimersRef.current.add(deselectTimer);
    return { valid: false, consumedIds: new Set() };
  };
  const commitThreeCardsRef = useRef(commitThreeCards);
  commitThreeCardsRef.current = commitThreeCards;

  const warnIfSnaredEarlyTap = (card: CardType, nextCount: number): boolean => {
    if (!card.snare || nextCount >= 3) return false;
    const idx = cardsRef.current.findIndex(c => c.id === card.id);
    let safeTarget: CardType | null = null;
    if (idx >= 0) {
      const col = idx % cols;
      const t =
        card.snare === 'up'
          ? idx - cols
          : card.snare === 'down'
            ? idx + cols
            : card.snare === 'left'
              ? (col > 0 ? idx - 1 : -1)
              : col < cols - 1
                ? idx + 1
                : -1;
      if (t >= 0 && t < cardsRef.current.length) safeTarget = cardsRef.current[t] ?? null;
    }
    if (typeof band?.playSnareTapWarning === 'function') band.playSnareTapWarning();
    onSnareTapWarning?.(card, safeTarget);
    return true;
  };

  const handleCardClick = (clickedCard: CardType) => {
    const card = cards.find(c => c.id === clickedCard.id) ?? clickedCard;
    if (!isPlayerTurn || (!isCardSelectable(card, allowLockedCurseMatch) && !allowSelectClogged)) return;
    if (
      matchedCardIdsRef.current.includes(card.id) ||
      revealingRewardsRef.current.some(r => r.cardId === card.id) ||
      Boolean(replacingCardIdsRef.current?.includes(card.id))
    ) return;
    markBoardInteraction();

    if (pendingConfirmRef.current) {
      const pending = pendingConfirmRef.current;
      clearTimeout(pending.timer);
      pendingConfirmRef.current = null;
      if (pending.cards.some(c => c.id === card.id)) {
        selectedAtMsRef.current.delete(card.id);
        setSelectedCardsSync(pending.cards.filter(c => c.id !== card.id));
        playSelect(0);
        return;
      }
      const { valid, consumedIds } = commitThreeCards(pending.cards);
      if (!valid) return;
      if (consumedIds.has(card.id)) { setSelectedCardsSync([]); return; }
      if (!warnIfSnaredEarlyTap(card, 1)) playSelect(1);
      selectedAtMsRef.current.set(card.id, nowTapMs());
      setSelectedCardsSync([card]);
      return;
    }

    if (invalidTrioIdsRef.current) {
      invalidTrioIdsRef.current = null;
      invalidDeselectTimersRef.current.forEach(clearTimeout);
      invalidDeselectTimersRef.current.clear();
      if (missTimerRef.current) { clearTimeout(missTimerRef.current); missTimerRef.current = null; }
      setMissedCardIds([]);
      if (!warnIfSnaredEarlyTap(card, 1)) playSelect(1);
      selectedAtMsRef.current.clear();
      selectedAtMsRef.current.set(card.id, nowTapMs());
      setSelectedCardsSync([card]);
      return;
    }

    const currentSelected = selectedCardsRef.current;
    if (currentSelected.some(c => c.id === card.id)) {
      selectedAtMsRef.current.delete(card.id);
      setSelectedCardsSync(currentSelected.filter(c => c.id !== card.id));
      playSelect(0);
      return;
    }

    const nextCount = Math.min(3, currentSelected.length + 1);
    if (!warnIfSnaredEarlyTap(card, nextCount)) playSelect(nextCount);
    selectedAtMsRef.current.set(card.id, nowTapMs());
    let newSelectedCards: CardType[];
    if (currentSelected.length === 3) {
      selectedAtMsRef.current.delete(currentSelected[0].id);
      newSelectedCards = [...currentSelected.slice(1), card];
    } else {
      newSelectedCards = [...currentSelected, card];
    }
    setSelectedCardsSync(newSelectedCards);

    if (suppressAutoCommit || newSelectedCards.some(c => !isCardSelectable(c, allowLockedCurseMatch))) return;
    if (newSelectedCards.length === 3) {
      const trio = newSelectedCards;
      const timer = setTimeout(() => {
        if (pendingConfirmRef.current?.timer === timer) pendingConfirmRef.current = null;
        commitThreeCardsRef.current(trio);
      }, CARD_MOTION.confirmMs);
      pendingConfirmRef.current = { timer, cards: trio };
    }
  };

  const handleCardClickRef = useRef(handleCardClick);
  handleCardClickRef.current = handleCardClick;
  const stableHandleCardClick = useCallback((card: CardType) => { handleCardClickRef.current(card); }, []);

  useEffect(() => {
    if (!triggerCardSlot) return;
    const card = cards[triggerCardSlot.index];
    if (card) handleCardClickRef.current(card);
  }, [triggerCardSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!triggerClearSelection) return;
    if (pendingConfirmRef.current) { clearTimeout(pendingConfirmRef.current.timer); pendingConfirmRef.current = null; }
    invalidTrioIdsRef.current = null;
    selectedAtMsRef.current.clear();
    setSelectedCardsSync(prev => (prev.length === 0 ? prev : []));
  }, [triggerClearSelection, setSelectedCardsSync]);

  useAutoPlayer({
    isActive: autoPlayer && isPlayerTurn, isPaused, cards, activeAttributes,
    matchedCardIds: replacingCardIds ?? matchedCardIds,
    preferredCardIds: autoPlayerPreferredCardIds, onSelectCard: stableHandleCardClick,
  });

  const [gridDims, setGridDims] = useState<{ w: number; h: number }>({ w: 0, h: 0 });
  const handleGridLayout = useCallback((e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const { width, height } = e.nativeEvent.layout;
    setGridDims(prev => (Math.abs(prev.w - width) < 0.5 && Math.abs(prev.h - height) < 0.5 ? prev : { w: width, h: height }));
  }, []);
  const rowCount = Math.max(1, rows.length);
  const hasMeasuredGrid = gridDims.w > 24 && gridDims.h > 24;
  const cellW = hasMeasuredGrid ? (gridDims.w - 18 - (cols - 1) * 9) / cols : 0;
  const cellH = hasMeasuredGrid ? (gridDims.h - 16 - (rowCount - 1) * 9) / rowCount : 0;
  const giantOverlayItems: { card: CardType; boardIndex: number; rowIndex: number; colIndex: number }[] = [];

  const snareSafeTargetIds = useMemo(() => {
    const targets = new Set<string>();
    for (let i = 0; i < cards.length; i++) {
      const dir = cards[i].snare;
      if (!dir) continue;
      const col = i % cols;
      const t =
        dir === 'up'
          ? i - cols
          : dir === 'down'
            ? i + cols
            : dir === 'left'
              ? (col > 0 ? i - 1 : -1)
              : col < cols - 1
                ? i + 1
                : -1;
      if (t >= 0 && t < cards.length && cards[t] && !cards[t].isDud && !cards[t].isFaceDown) {
        targets.add(cards[t].id);
      }
    }
    return targets;
  }, [cards, cols]);

  const { selectedSlots, connectedSlots } = useMemo(() => {
    const sel = new Set<number>();
    if (demoSelectedIds !== undefined) {
      for (const id of demoSelectedIds) {
        const idx = cards.findIndex(c => c.id === id);
        if (idx >= 0) sel.add(idx);
      }
    } else {
      for (const sc of selectedCards) {
        const idx = cards.findIndex(c => c.id === sc.id);
        if (idx >= 0) sel.add(idx);
      }
    }
    const conn = new Set<number>();
    for (const c of connections) {
      conn.add(c.positionA);
      conn.add(c.positionB);
    }
    return { selectedSlots: sel, connectedSlots: conn };
  }, [connections, cards, selectedCards, demoSelectedIds]);

  return (
    <CardCellProvider w={cellW} h={cellH}>
    <View testID="game-board" nativeID="gameboard-container" pointerEvents={demoQuiet ? 'none' : undefined} style={styles.container}>
      <View nativeID="gameboard-grid" style={styles.board} onLayout={handleGridLayout}>
        {connections.length > 0 && hasMeasuredGrid && (
          <BoardLinkTethers
            connections={connections}
            cards={cards}
            selectedSlots={selectedSlots}
            gridW={gridDims.w}
            gridH={gridDims.h}
            rowCount={rowCount}
            columns={cols}
          />
        )}
        {rows.map((row, rowIndex) => (
          <View key={rowIndex} nativeID={`card-row-${rowIndex}`} testID={`card-row-${rowIndex}`} style={styles.row}>
            {row.map((card, colIndex) => {
              const boardIndex = rowIndex * cols + colIndex;
              if (card.giantHostId) {
                return (
                  <View
                    key={`${rowIndex}-${colIndex}`}
                    ref={slotRef?.(boardIndex)}
                    collapsable={false}
                    onLayout={onSlotLayout}
                    nativeID={`card-slot-${rowIndex}-${colIndex}`}
                    testID={`card-slot-${rowIndex}-${colIndex}`}
                    pointerEvents="none"
                    style={[styles.cardWrapper, styles.giantShadowSpacer]}
                  />
                );
              }
              if (card.isGiant && hasMeasuredGrid) {
                giantOverlayItems.push({ card, boardIndex, rowIndex, colIndex });
                return (
                  <View
                    key={`${rowIndex}-${colIndex}`}
                    ref={slotRef?.(boardIndex)}
                    collapsable={false}
                    onLayout={onSlotLayout}
                    nativeID={`card-slot-${rowIndex}-${colIndex}`}
                    testID={`card-slot-${rowIndex}-${colIndex}`}
                    pointerEvents="none"
                    style={[styles.cardWrapper, styles.giantShadowSpacer]}
                  />
                );
              }
              const selectedIdx = demoSelectedIds !== undefined
                ? demoSelectedIds.indexOf(card.id)
                : selectedCards.findIndex(c => c.id === card.id);
              const isSelected = selectedIdx >= 0;
              const isMissed = demoMissedIds !== undefined ? demoMissedIds.includes(card.id) : missedCardIds.includes(card.id);
              const isSpotlight = demoSpotlightSlot != null && demoSpotlightSlot === boardIndex;
              const isMatched = replacingSet !== null
                ? replacingSet.has(card.id) && !isCardSticky(card)
                : matchedCardIds.includes(card.id) || Boolean(externalMatchedCardIds?.includes(card.id));
              const rawReward = rewardsByCardId.get(card.id);
              const activeReward = rawReward && (
                replacingSet !== null
                  ? replacingSet.has(card.id) && !isCardSticky(card)
                  : !(quietRewards && (isCardSticky(card) || (card.cairnTier ?? 0) > 0))
              ) ? rawReward : undefined;
              const isHint = effectiveManualHintIds.includes(card.id) || Boolean(card.isHint)
                || (glowingCardIds?.includes(card.id) ?? false) || (tutorialGlowCardIds?.includes(card.id) ?? false);
              const isDimmed = !isSelected && !isHint && (dimmedCardIds?.includes(card.id) ?? false);
              const isConnected = connectedSlots.has(boardIndex);

              return (
                <DimmedSlotView key={`${rowIndex}-${colIndex}`} slotRef={slotRef?.(boardIndex)} onLayout={onSlotLayout}
                  nativeID={`card-slot-${rowIndex}-${colIndex}`} testID={`card-slot-${rowIndex}-${colIndex}`}
                  dimmed={isDimmed} dimmedOpacity={dimmedOpacity}
                  style={[styles.cardWrapper, isSpotlight && styles.demoSpotlightSlot]}>
                  <BoardSlotContent
                    card={card} isSelected={isSelected} selectionOrder={isSelected ? selectedIdx + 1 : undefined}
                    isMatched={isMatched} isHint={isHint} isMissed={isMissed}
                    isConnected={isConnected} isSnareSafeTarget={snareSafeTargetIds.has(card.id)}
                    showBombDefuseHint={showBombDefuseHint} demoQuiet={demoQuiet}
                    reward={activeReward} quietRewards={quietRewards}
                    dealDelayMs={dealDelays.get(card.id) ?? 0} isPlayerTurn={isPlayerTurn} isPaused={isPaused}
                    bounty={bounty} effects={effects} allowLockedCurseMatch={allowLockedCurseMatch}
                    spaciousSingle={spaciousSingleBoard} onClick={stableHandleCardClick} onBurnComplete={handleCardBurnComplete}
                  />
                </DimmedSlotView>
              );
            })}
            {Array.from({ length: Math.max(0, cols - row.length) }).map((_, i) => (
              <View key={`empty-${rowIndex}-${i}`} style={styles.cardWrapper} />
            ))}
          </View>
        ))}
        {giantOverlayItems.map(({ card, boardIndex, rowIndex, colIndex }) => {
          const selectedIdx = demoSelectedIds !== undefined
            ? demoSelectedIds.indexOf(card.id)
            : selectedCards.findIndex(c => c.id === card.id);
          const isSelected = selectedIdx >= 0;
          const isMissed = demoMissedIds !== undefined ? demoMissedIds.includes(card.id) : missedCardIds.includes(card.id);
          const isSpotlight = demoSpotlightSlot != null && demoSpotlightSlot === boardIndex;
          const isMatched = replacingSet !== null
            ? replacingSet.has(card.id) && !isCardSticky(card)
            : matchedCardIds.includes(card.id) || Boolean(externalMatchedCardIds?.includes(card.id));
          const rawReward = rewardsByCardId.get(card.id);
          const activeReward = rawReward && (
            replacingSet !== null
              ? replacingSet.has(card.id) && !isCardSticky(card)
              : !(quietRewards && (isCardSticky(card) || (card.cairnTier ?? 0) > 0))
          ) ? rawReward : undefined;
          const isHint = effectiveManualHintIds.includes(card.id) || Boolean(card.isHint)
            || (glowingCardIds?.includes(card.id) ?? false) || (tutorialGlowCardIds?.includes(card.id) ?? false);
          const isDimmed = !isSelected && !isHint && (dimmedCardIds?.includes(card.id) ?? false);
          const isConnected = connectedSlots.has(boardIndex);
          return (
            <DimmedSlotView
              key={`giant-${card.id}`}
              testID={`giant-card-overlay-${boardIndex}`}
              dimmed={isDimmed}
              dimmedOpacity={dimmedOpacity}
              style={[
                styles.giantOverlayBox,
                {
                  left: 9 + colIndex * (cellW + 9),
                  top: 7 + rowIndex * (cellH + 9),
                  width: cellW * 2 + 9,
                  height: cellH * 2 + 9,
                },
                isSpotlight && styles.demoSpotlightSlot,
              ]}
            >
              <BoardSlotContent
                card={card} isSelected={isSelected} selectionOrder={isSelected ? selectedIdx + 1 : undefined}
                isMatched={isMatched} isHint={isHint} isMissed={isMissed}
                isConnected={isConnected} isSnareSafeTarget={snareSafeTargetIds.has(card.id)}
                showBombDefuseHint={showBombDefuseHint} demoQuiet={demoQuiet}
                reward={activeReward} quietRewards={quietRewards}
                dealDelayMs={dealDelays.get(card.id) ?? 0} isPlayerTurn={isPlayerTurn} isPaused={isPaused}
                bounty={bounty} effects={effects} allowLockedCurseMatch={allowLockedCurseMatch}
                spaciousSingle={spaciousSingleBoard} onClick={stableHandleCardClick} onBurnComplete={handleCardBurnComplete}
              />
            </DimmedSlotView>
          );
        })}
      </View>
    </View>
    </CardCellProvider>
  );
};

interface DimmedSlotViewProps {
  dimmed: boolean; dimmedOpacity: number; style: unknown;
  slotRef?: (node: View | null) => void; onLayout?: () => void;
  nativeID?: string; testID?: string; children: React.ReactNode;
}

const DimmedSlotView: React.FC<DimmedSlotViewProps> = memo(function DimmedSlotView({
  dimmed, dimmedOpacity, style, slotRef, onLayout, nativeID, testID, children,
}) {
  const reduced = useReducedMotion();
  const target = dimmed ? dimmedOpacity : 1;
  const opacity = useSharedValue(target);
  const firstRef = useRef(true);

  useEffect(() => {
    if (firstRef.current) { firstRef.current = false; opacity.value = target; return; }
    cancelAnimation(opacity);
    opacity.value = stayTiming(target, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
  }, [target, reduced, opacity]);

  useEffect(() => () => cancelAnimation(opacity), [opacity]);
  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value }));

  return (
    <Animated.View ref={slotRef as React.Ref<View>} collapsable={false} onLayout={onLayout}
      nativeID={nativeID} testID={testID} style={[style as object, animStyle]}>
      {children}
    </Animated.View>
  );
});

interface BoardSlotContentProps {
  card: CardType; isSelected: boolean; selectionOrder?: number; isMatched: boolean; isHint: boolean;
  isMissed: boolean; isConnected: boolean; isSnareSafeTarget: boolean; showBombDefuseHint: boolean; demoQuiet: boolean;
  reward?: CardReward; quietRewards: boolean; dealDelayMs: number;
  isPlayerTurn: boolean; isPaused: boolean; bounty?: BountyState | null; effects: boolean;
  allowLockedCurseMatch: boolean; spaciousSingle: boolean;
  onClick: (card: CardType) => void; onBurnComplete: (card: CardType) => void;
}

const BoardSlotContent: React.FC<BoardSlotContentProps> = memo(function BoardSlotContent({
  card, isSelected, selectionOrder, isMatched, isHint, isMissed, isConnected, isSnareSafeTarget,
  showBombDefuseHint, demoQuiet, reward, quietRewards,
  dealDelayMs, isPlayerTurn, isPaused, bounty, effects, allowLockedCurseMatch, spaciousSingle, onClick, onBurnComplete,
}) {
  if (reward) {
    if (quietRewards) {
      return (
        <View key={card.id} testID="card-slot-emptied" style={styles.emptiedSlot}>
          <CardLeaving effects={effects}>
            <Card card={card} selected={isSelected} isHint={isHint} onClick={onClick} disabled isPaused
              bounty={bounty} effects={effects} spaciousSingle={spaciousSingle} />
          </CardLeaving>
        </View>
      );
    }
    return <RewardReveal key={card.id} reward={reward} holdMs={REWARD_REVEAL_MS} />;
  }
  return (
    <CardMotion key={card.id} selected={isSelected} pointedOut={isHint} dealDelayMs={dealDelayMs} missed={isMissed} effects={effects}>
      <Card card={card} selected={isSelected} isHint={isHint} onClick={onClick} disabled={demoQuiet ? false : (isMatched || !isPlayerTurn)}
        onBurnComplete={onBurnComplete} isPaused={isPaused} isConnected={isConnected}
        isSnareSafeTarget={isSnareSafeTarget} showBombDefuseHint={showBombDefuseHint}
        bounty={bounty} effects={effects} allowLockedCurseMatch={allowLockedCurseMatch} hideSelectionCheck={isMissed}
        selectionOrder={selectionOrder} spaciousSingle={spaciousSingle} />
    </CardMotion>
  );
});

const styles = StyleSheet.create({
  container: { flex: 1, flexDirection: 'column', minHeight: 0 },
  board: { position: 'relative', flex: 1, flexDirection: 'column', paddingHorizontal: 9, paddingTop: 7, paddingBottom: 9, gap: 9, backgroundColor: 'transparent', minHeight: 0 },
  row: { position: 'relative', zIndex: 2, flex: 1, flexDirection: 'row', gap: 9, minHeight: 0 },
  cardWrapper: { flex: 1, minWidth: 0, minHeight: 0, height: '100%', maxHeight: '100%', position: 'relative' },
  demoSpotlightSlot: { zIndex: 25, transform: [{ scale: 1.12 }] },
  giantShadowSpacer: { opacity: 0 },
  giantOverlayBox: { position: 'absolute', zIndex: 10 },
  emptiedSlot: { flex: 1, borderRadius: 12, backgroundColor: 'rgba(181, 148, 102, 0.14)', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(140, 108, 68, 0.28)' },
});

export default memo(GameBoard);
