import React, { memo, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Card as CardType, PlayerStats, CardReward, AttributeName, Weapon, BoardConnection } from '@/types';
import Card from './Card';
import CardMotion, { CARD_MOTION, CardLeaving } from './CardMotion';
import RewardReveal from './RewardReveal';
import { recordComponentRender } from '@/utils/perfWatchdog';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { ProcAccumulatorState } from '@/adventure/engine/entropy';
import { isCardSticky, type BountyState } from '@/adventure/engine/cardPredicates';
import { isCardSelectable } from '@/adventure/engine/sets';
import { isValidCombination } from '@/utils/gameUtils';
import { findSet, resolveMatch } from '@/utils/matchResolution';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { STAGGER } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { playSelect, playSound } from '@/utils/sounds';

/** How long a matched card's reward stays on screen before the card is replaced. */
const REWARD_REVEAL_MS = 1500;
/** Inactivity threshold before the fighter nods off (25s gives players plenty of reading room). */
export const BOARD_SLEEPY_IDLE_MS = 25000;

const DEFAULT_ATTRIBUTES: AttributeName[] = ['shape', 'color', 'number', 'shading'];

interface GameBoardProps {
  cards: CardType[];
  /** `info.hinted`: one of the picked cards was being pointed out (a hint, an auto-hint or a glow); `info.pickOffsetsMs`: exact relative ms timestamps `[0, dt1, dt2]` for each card tap in the Set */
  onMatch: (
    cards: CardType[],
    rewards: CardReward[],
    weaponEffects?: WeaponEffectResult,
    info?: { hinted: boolean; pickOffsetsMs?: [number, number, number] },
  ) => void;
  /** Defensive Grace Save: skips offensive resolveMatch rolls and hands the 3 cards to the parent */
  onGraceSave?: (cards: CardType[], info?: { pickOffsetsMs?: [number, number, number] }) => void;
  /** Bandit Raccoon Forgery Stamp: allows 1-trait near-misses to route to `onGraceSave` even when `graces === 0` */
  canForgeNearMiss?: boolean;
  /** Allow selecting clogged cards (dud, locked, face-down) to target them for Sacrifice */
  allowSelectClogged?: boolean;
  onMatchStart?: () => void; // Called immediately when a valid match is detected (before animations)
  onInvalidSelection: (cards: CardType[]) => void;
  playerStats: PlayerStats;
  weapons?: Weapon[]; // For independent laser rolls
  isPlayerTurn: boolean;
  activeAttributes?: AttributeName[];
  onSelectedCountChange?: (count: number) => void;
  onSelectedCardsChange?: (cards: CardType[]) => void;
  onHintStateChange?: (hasHint: boolean) => void;
  onBoardIdleChange?: (isIdle: boolean) => void;
  onUseHint?: () => void;
  triggerHint?: number;
  triggerClearHint?: number;
  onCardBurn?: (card: CardType) => void; // Called when a card finishes burning (individual card lifecycle)
  isPaused?: boolean; // When true, pauses card burn timers and idle tracking (e.g., when menu is open)
  autoPlayer?: boolean; // When true, automatically finds and selects valid SETs (for testing/review)
  disableManualHint?: boolean;
  connections?: BoardConnection[]; // Active connections between board positions
  /** Cards the parent wants lit as gameplay hints (counts as `hinted: true` when matched) */
  glowingCardIds?: string[];
  /** Engine-owned manual hint card IDs (controlled mode: GameBoard highlights these exact cards and delegates `USE_HINT` to parent) */
  manualHintCardIds?: string[];
  /** Strictly cosmetic onboarding/tutorial glow IDs — visually glows cards WITHOUT setting `hinted: true` in `onMatch` */
  tutorialGlowCardIds?: string[];
  /** Optional preferred 3-card Set IDs for autoPlayer (e.g. guided 1-1 tutorial phase coverage) */
  autoPlayerPreferredCardIds?: string[];
  /** True when `Blood Curse` (`matchLockedCursesWithHeart` + >= 2 hearts) allows tapping and matching locked Cursed cards */
  allowLockedCurseMatch?: boolean;
  /** Non-highlighted cards dimmed gently during guided onboarding (still tappable) */
  dimmedCardIds?: string[];
  dimmedOpacity?: number;
  /** A ref callback for the slot at this board index, so the parent can find where each card is on screen */
  slotRef?: (index: number) => (node: View | null) => void;
  /** A slot changed size or position */
  onSlotLayout?: () => void;
  /**
   * The parent shows what a Set paid in its own way (Adventure's effects stage), so a matched
   * slot simply stays empty until its next card is dealt instead of listing the card's rewards.
   */
  quietRewards?: boolean;
  /** Adventure's Effects switch: off, a wrong pick washes and fades its cards without shaking them */
  effects?: boolean;
  /** Optional deterministic RNG stream for match resolution, auto-hints, and board particles */
  rng?: () => number;
  /** Optional Adventure damped-entropy pity-bag accumulator for low-proc (<= 35%) weapon channels */
  procAccum?: ProcAccumulatorState;
  /** Keyboard card-slot hotkey: toggles the card at `index` each time `seq` changes */
  triggerCardSlot?: { index: number; seq: number } | null;
  /** Keyboard Clear Selection (Backspace): deselects every picked card when it increments */
  triggerClearSelection?: number;
  /** Disable drowsy/sleepy board-idle timeout (e.g. Practice Arena or 1-1 onboarding) */
  disableSleepyIdle?: boolean;
  /** When true (Adventure Mode), suppress legacy flat Echo rolls so `run.ts` handles canonical `autoSet` Echoes */
  skipEchoRoll?: boolean;
  /** Active Bounty Poster ("Wanted") target trait so matching cards render the unified Wanted Mark chip */
  bounty?: BountyState | null;
  /** Optional external card IDs currently being replaced (used by AdventureRun replayDriver to empty matched slots synchronously). */
  externalMatchedCardIds?: readonly string[];
  /** When true (highlight replay driver), visibly select/chime all 3 cards without auto-committing via fresh RNG. */
  suppressAutoCommit?: boolean;
}

const GameBoard: React.FC<GameBoardProps> = ({
  cards,
  onMatch,
  onGraceSave,
  canForgeNearMiss = false,
  allowSelectClogged = false,
  onMatchStart,
  onInvalidSelection,
  playerStats,
  weapons,
  isPlayerTurn,
  activeAttributes = DEFAULT_ATTRIBUTES,
  onSelectedCountChange,
  onSelectedCardsChange,
  onHintStateChange,
  onBoardIdleChange,
  onUseHint,
  triggerHint,
  triggerClearHint,
  onCardBurn,
  isPaused = false,
  autoPlayer = false,
  disableManualHint = false,
  connections = [],
  glowingCardIds,
  manualHintCardIds,
  tutorialGlowCardIds,
  autoPlayerPreferredCardIds,
  allowLockedCurseMatch = false,
  dimmedCardIds,
  dimmedOpacity = 0.4,
  slotRef,
  onSlotLayout,
  quietRewards = false,
  effects = true,
  rng,
  procAccum,
  triggerCardSlot,
  triggerClearSelection,
  disableSleepyIdle = false,
  skipEchoRoll = false,
  bounty = null,
  externalMatchedCardIds,
  suppressAutoCommit = false,
}) => {
  recordComponentRender('GameBoard');
  const rngRef = useRef<(() => number) | undefined>(rng);
  rngRef.current = rng;
  const nextRand = useCallback(() => (rngRef.current ? rngRef.current() : Math.random()), []);
  const [selectedCards, setSelectedCards] = useState<CardType[]>([]);
  const [matchedCardIds, setMatchedCardIds] = useState<string[]>([]);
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
    if (isPaused) {
      if (pausedAtRef.current === null) pausedAtRef.current = Date.now();
    } else if (pausedAtRef.current !== null) {
      lastInteractionTimeRef.current += Date.now() - pausedAtRef.current;
      pausedAtRef.current = null;
    }
  }, [isPaused]);

  const scheduleIdleTimer = useCallback(() => {
    if (idleTimerRef.current) {
      clearTimeout(idleTimerRef.current);
      idleTimerRef.current = null;
    }
    if (disableSleepyIdle) {
      setIsSleepyIdle(prev => (prev ? false : prev));
      return;
    }
    if (isPaused || isSleepyIdle) return;
    const remaining = Math.max(0, BOARD_SLEEPY_IDLE_MS - (Date.now() - lastInteractionTimeRef.current));
    idleTimerRef.current = setTimeout(() => {
      idleTimerRef.current = null;
      setIsSleepyIdle(true);
    }, remaining);
  }, [disableSleepyIdle, isPaused, isSleepyIdle]);

  // One-shot 25s idle timer (disabled in sandbox/tutorial; stopped when paused, already sleepy, or unmounted)
  useEffect(() => {
    scheduleIdleTimer();
    return () => {
      if (idleTimerRef.current) {
        clearTimeout(idleTimerRef.current);
        idleTimerRef.current = null;
      }
    };
  }, [scheduleIdleTimer]);

  const markBoardInteraction = useCallback(() => {
    lastInteractionTimeRef.current = Date.now();
    setIsSleepyIdle(prev => (prev ? false : prev));
    scheduleIdleTimer();
  }, [scheduleIdleTimer]);

  // Reset idle timer on any card selection
  useEffect(() => {
    if (selectedCards.length > 0) {
      markBoardInteraction();
    }
  }, [selectedCards, markBoardInteraction]);

  // Report sleepy board-idle state to parent (for fighter drowsy animation)
  useEffect(() => {
    onBoardIdleChange?.(isSleepyIdle);
  }, [isSleepyIdle, onBoardIdleChange]);

  // The three cards of the last wrong pick, while they show it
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

  // Track the 3rd (forgiven) card on a Grace save so CardMotion renders the emerald clover badge
  const [graceCardId, setGraceCardId] = useState<string | null>(null);
  const graceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markGraceSaved = useCallback((cardId: string) => {
    setGraceCardId(cardId);
    if (graceTimerRef.current) clearTimeout(graceTimerRef.current);
    graceTimerRef.current = setTimeout(() => {
      graceTimerRef.current = null;
      setGraceCardId(cur => (cur === cardId ? null : cur));
    }, CARD_MOTION.graceHoldMs);
  }, []);

  // Pending 80 ms Set-confirmation timer handle so a rapid 4th tap flushes cleanly instead of colliding
  const pendingConfirmRef = useRef<{ timer: ReturnType<typeof setTimeout>; cards: CardType[] } | null>(null);
  const invalidDeselectTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const invalidTrioIdsRef = useRef<Set<string> | null>(null);
  const rewardTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());

  // Synchronous mirror refs so rapid sequential / two-thumb taps within the same React batch
  // never read stale closure state and overwrite/drop earlier taps.
  const selectedCardsRef = useRef<CardType[]>(selectedCards);
  // Monotonic timestamp (ms) when each currently-selected card was tapped (for authentic replay pacing)
  const selectedAtMsRef = useRef<Map<string, number>>(new Map());
  const nowTapMs = () =>
    typeof performance !== 'undefined' && typeof performance.now === 'function'
      ? performance.now()
      : Date.now();
  const computePickOffsetsMs = (trio: readonly CardType[]): [number, number, number] => {
    const fallbackNow = nowTapMs();
    const raw0 = selectedAtMsRef.current.get(trio[0]?.id ?? '') ?? fallbackNow;
    const raw1 = Math.max(raw0, selectedAtMsRef.current.get(trio[1]?.id ?? '') ?? raw0);
    const raw2 = Math.max(raw1, selectedAtMsRef.current.get(trio[2]?.id ?? '') ?? raw1);
    return [0, Math.round(raw1 - raw0), Math.round(raw2 - raw0)];
  };
  const matchedCardIdsRef = useRef<string[]>(matchedCardIds);
  const isPlayerTurnRef = useRef(isPlayerTurn);
  isPlayerTurnRef.current = isPlayerTurn;
  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const allowLockedCurseMatchRef = useRef(allowLockedCurseMatch);
  allowLockedCurseMatchRef.current = allowLockedCurseMatch;
  const allowSelectCloggedRef = useRef(allowSelectClogged);
  allowSelectCloggedRef.current = allowSelectClogged;

  // Use ref for hints to avoid stale closure issues
  const hintsRef = useRef(playerStats.hints);
  hintsRef.current = playerStats.hints;

  // Use ref for burn callback to avoid stale closures
  const onCardBurnRef = useRef(onCardBurn);
  onCardBurnRef.current = onCardBurn;

  // Match counter for tracking independent matches
  const matchCounterRef = useRef(0);

  // Reward reveal state - managed internally, supports multiple concurrent matches
  const [revealingRewards, setRevealingRewards] = useState<(CardReward & { matchId: number })[]>([]);
  const revealingRewardsRef = useRef<(CardReward & { matchId: number })[]>(revealingRewards);

  const setSelectedCardsSync = useCallback((updater: CardType[] | ((prev: CardType[]) => CardType[])) => {
    const next = typeof updater === 'function' ? updater(selectedCardsRef.current) : updater;
    selectedCardsRef.current = next;
    setSelectedCards(next);
  }, []);

  const setMatchedCardIdsSync = useCallback((updater: string[] | ((prev: string[]) => string[])) => {
    const next = typeof updater === 'function' ? updater(matchedCardIdsRef.current) : updater;
    matchedCardIdsRef.current = next;
    setMatchedCardIds(next);
  }, []);

  const setRevealingRewardsSync = useCallback(
    (
      updater:
        | (CardReward & { matchId: number })[]
        | ((prev: (CardReward & { matchId: number })[]) => (CardReward & { matchId: number })[])
    ) => {
      const next = typeof updater === 'function' ? updater(revealingRewardsRef.current) : updater;
      revealingRewardsRef.current = next;
      setRevealingRewards(next);
    },
    []
  );

  const rewardsByCardId = new Map<string, CardReward>();
  revealingRewards.forEach(reward => {
    rewardsByCardId.set(reward.cardId, reward);
  });

  // Split cards into rows of 3 for flex layout
  const COLUMNS = 3;
  const spaciousSingleBoard = !activeAttributes.includes('number');
  const rows: CardType[][] = [];
  for (let i = 0; i < cards.length; i += COLUMNS) {
    rows.push(cards.slice(i, i + COLUMNS));
  }

  // Cards that arrive together are dealt as one sweep from the top left: each diagonal (row + column)
  // of the new cards starts STAGGER.card after the one before, the whole sweep within
  // CARD_MOTION.dealSweepMs (a full board at the start of a fight) (cards already on the board: no delay)
  const seenCardIdsRef = useRef<Set<string> | null>(null);
  const dealDelays = useMemo(() => {
    const seen = seenCardIdsRef.current;
    const fresh = cards.map((c, i) => ({ id: c.id, diagonal: Math.floor(i / COLUMNS) + (i % COLUMNS) })).filter(c => !seen || !seen.has(c.id));
    const diagonals = [...new Set(fresh.map(c => c.diagonal))].sort((a, b) => a - b);
    const gap = diagonals.length > 1 ? Math.min(STAGGER.card, CARD_MOTION.dealSweepMs / (diagonals.length - 1)) : 0;
    return new Map(fresh.map(c => [c.id, Math.round(diagonals.indexOf(c.diagonal) * gap)]));
  }, [cards]);
  useEffect(() => {
    seenCardIdsRef.current = new Set(cards.map(c => c.id));
  }, [cards]);

  // When the board changes, refresh selected card snapshots from live `cards`, prune departed or newly
  // unselectable (face-down/locked/dud) cards, and keep pending confirmation & hints aligned with live state.
  useEffect(() => {
    const liveById = new Map(cards.map(c => [c.id, c]));
    const canKeep = (c: CardType): boolean => allowSelectClogged || isCardSelectable(c, allowLockedCurseMatch);
    const canConfirmCard = (id: string): boolean => {
      const live = liveById.get(id);
      return Boolean(live && isCardSelectable(live, allowLockedCurseMatch));
    };

    if (pendingConfirmRef.current) {
      const refreshedPending = pendingConfirmRef.current.cards
        .map(c => liveById.get(c.id))
        .filter((c): c is CardType => c !== undefined && isCardSelectable(c, allowLockedCurseMatch));
      if (refreshedPending.length !== 3) {
        clearTimeout(pendingConfirmRef.current.timer);
        pendingConfirmRef.current = null;
      } else {
        pendingConfirmRef.current = { ...pendingConfirmRef.current, cards: refreshedPending };
      }
    }
    setSelectedCardsSync(prev => {
      if (prev.length === 0) return prev;
      let changed = false;
      const next: CardType[] = [];
      for (const oldCard of prev) {
        const live = liveById.get(oldCard.id);
        if (!live || !canKeep(live)) {
          changed = true;
          continue;
        }
        if (live !== oldCard) changed = true;
        next.push(live);
      }
      return changed ? next : prev;
    });
    setMatchedCardIdsSync(prev => {
      if (prev.length === 0) return prev;
      const next = prev.filter(id => liveById.has(id));
      return next.length === prev.length ? prev : next;
    });
    if (graceCardId && !liveById.has(graceCardId)) {
      setGraceCardId(null);
    }
    // Preserve active hints across in-place board ticks (e.g. bomb timers); clear once any hinted card leaves or becomes unselectable
    if (hintCardsRef.current.length > 0 && !hintCardsRef.current.every(id => canConfirmCard(id))) {
      hintCardsRef.current = [];
      setHintCards([]);
    }
  }, [cards, allowLockedCurseMatch, allowSelectClogged]); // eslint-disable-line react-hooks/exhaustive-deps

  // Cancel any pending 80ms match commit or lingering invalid-trio state whenever player input locks
  // (fight ended, clock expired, caged, halted, cut-in, or modal opened).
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
      const invalidIds = invalidTrioIdsRef.current;
      invalidTrioIdsRef.current = null;
      clearIds = clearIds ? new Set([...clearIds, ...invalidIds]) : invalidIds;
    }
    if (invalidDeselectTimersRef.current.size > 0) {
      invalidDeselectTimersRef.current.forEach(clearTimeout);
      invalidDeselectTimersRef.current.clear();
    }
    if (clearIds && clearIds.size > 0) {
      const idsToDrop = clearIds;
      setSelectedCardsSync(prev => {
        const next = prev.filter(c => !idsToDrop.has(c.id));
        return next.length === prev.length ? prev : next;
      });
    }
  }, [isPlayerTurn, setSelectedCardsSync]);

  useEffect(() => {
    const invalidTimers = invalidDeselectTimersRef.current;
    const rewardTimers = rewardTimersRef.current;
    return () => {
      if (pendingConfirmRef.current) {
        clearTimeout(pendingConfirmRef.current.timer);
        pendingConfirmRef.current = null;
      }
      if (missTimerRef.current) {
        clearTimeout(missTimerRef.current);
        missTimerRef.current = null;
      }
      if (graceTimerRef.current) {
        clearTimeout(graceTimerRef.current);
        graceTimerRef.current = null;
      }
      invalidTimers.forEach(clearTimeout);
      invalidTimers.clear();
      rewardTimers.forEach(clearTimeout);
      rewardTimers.clear();
    };
  }, []);

  // Report selected count & selected cards changes to parent
  useEffect(() => {
    onSelectedCountChange?.(selectedCards.length);
  }, [selectedCards.length, onSelectedCountChange]);

  useEffect(() => {
    onSelectedCardsChange?.(selectedCards);
  }, [selectedCards, onSelectedCardsChange]);

  // Report hint state changes to parent
  useEffect(() => {
    onHintStateChange?.(effectiveManualHintIds.length > 0);
  }, [effectiveManualHintIds.length, onHintStateChange]);

  // Handle card burn completion - called by individual Card components when they finish burning
  const handleCardBurnComplete = useCallback((card: CardType) => {
    // Generate unique ID for this burn reward
    const burnMatchId = ++matchCounterRef.current;

    // Create burn reward for this single card
    const burnReward: CardReward & { matchId: number } = {
      cardId: card.id,
      points: 1,
      money: 1,
      effectType: 'fire' as const,
      matchId: burnMatchId,
    };

    // Mark this card as matched and show its reward
    setMatchedCardIdsSync(prev => [...prev, card.id]);
    setRevealingRewardsSync(prev => [...prev, burnReward]);

    // Notify parent immediately (non-blocking) so card gets replaced and fire can spread
    onCardBurnRef.current?.(card);

    // Clear this card's reward after 1.5s (independent of other cards)
    const burnRewardTimer = setTimeout(() => {
      rewardTimersRef.current.delete(burnRewardTimer);
      setRevealingRewardsSync(prev => prev.filter(r => r.matchId !== burnMatchId));
    }, REWARD_REVEAL_MS);
    rewardTimersRef.current.add(burnRewardTimer);
  }, [setMatchedCardIdsSync, setRevealingRewardsSync]);

  // Find a hint (a valid set on the board)
  // Excludes dud cards and face-down cards from hint calculation
  const findHint = useCallback(() => {
    if (disableManualHint) return;

    // Block clicking Hint while a hint is already highlighted on the board (closes off-board Hint-spam exploit)
    if (effectiveManualHintIdsRef.current.length > 0) return;

    // Use ref to get current hints value without causing re-renders
    const hintsAvailable = hintsRef.current !== undefined && hintsRef.current > 0;
    if (!hintsAvailable) return;

    // Controlled mode: engine owns `manualHintCardIds` (eliminates UI-vs-engine Set desync)
    if (isControlledHint) {
      onUseHint?.();
      return;
    }

    // Exclude matched and unselectable cards from standalone hint calculation
    const availableCards = cards.filter(
      card => !matchedCardIds.includes(card.id) && isCardSelectable(card, allowLockedCurseMatch)
    );

    const set = findSet(availableCards, activeAttributes);
    if (!set) return;
    const ids = set.map(c => c.id);
    hintCardsRef.current = ids;
    effectiveManualHintIdsRef.current = ids;
    setHintCards(ids);
    onUseHint?.();
  }, [cards, matchedCardIds, onUseHint, disableManualHint, activeAttributes, isControlledHint, allowLockedCurseMatch]);

  const clearHint = useCallback(() => {
    hintCardsRef.current = [];
    setHintCards([]);
  }, []);

  // Handle external hint trigger (fires when triggerHint increments)
  useEffect(() => {
    if (triggerHint && triggerHint > 0) {
      findHint();
    }
  }, [triggerHint]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle external clear hint trigger (fires when triggerClearHint increments)
  useEffect(() => {
    if (triggerClearHint && triggerClearHint > 0) {
      clearHint();
    }
  }, [triggerClearHint]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Commits a pending 3-card selection synchronously (used both by the
   * `CARD_MOTION.confirmMs` timer AND immediately when a fast 4th tap arrives
   * inside the 80 ms confirmation window). Returns `{ valid, consumedIds }` so
   * a 4th tap on an invalid trio never pre-selects behind a mismatch shake/modal
   * and a 4th tap on a valid match never selects a card destroyed by collateral.
   */
  const commitThreeCards = (rawTrio: CardType[]): { valid: boolean; consumedIds: Set<string> } => {
    if (!isPlayerTurnRef.current) return { valid: false, consumedIds: new Set() };
    // Always re-resolve against live `cards` so in-place mutations (e.g. Shifting Chameleon trait change,
    // newly locked/dud/face-down cards) are never judged against stale snapshots.
    const liveById = new Map(cardsRef.current.map(c => [c.id, c]));
    const trio = rawTrio
      .map(c => liveById.get(c.id))
      .filter((c): c is CardType => c !== undefined && isCardSelectable(c, allowLockedCurseMatchRef.current));
    if (trio.length !== 3) {
      setSelectedCardsSync(prev =>
        prev
          .map(c => liveById.get(c.id))
          .filter(
            (c): c is CardType =>
              c !== undefined && (allowSelectCloggedRef.current || isCardSelectable(c, allowLockedCurseMatchRef.current))
          )
      );
      return { valid: false, consumedIds: new Set() };
    }
    const trioIds = new Set(trio.map(c => c.id));
    const pickOffsetsMs = computePickOffsetsMs(trio);
    trio.forEach(c => selectedAtMsRef.current.delete(c.id));
    // A selection that is exactly one attribute off still counts if a grace (or Bandit Raccoon's Forgery Stamp) can cover it
    const validation = isValidCombination(trio, activeAttributes);
    const graceUsed =
      !validation.isValid &&
      validation.invalidAttributes.length === 1 &&
      (playerStats.graces > 0 || Boolean(canForgeNearMiss));

    if (validation.isValid || graceUsed) {
      if (graceUsed && trio[2]) {
        // Pop emerald clover shimmer directly on the forgiven 3rd card
        markGraceSaved(trio[2].id);
      }
      if (graceUsed && onGraceSave) {
        onMatchStart?.();
        triggerHaptic('warning');
        playSound('graceUsed');
        const removedIds = trio.filter(c => !isCardSticky(c)).map(c => c.id);
        setMatchedCardIdsSync(prev => [...prev, ...removedIds]);
        setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
        onGraceSave(trio, { pickOffsetsMs });
        return { valid: true, consumedIds: new Set(removedIds) };
      }
      onMatchStart?.();
      // No board flash: the Set's cards themselves are the answer (thrown in Adventure, revealed elsewhere)
      // In Adventure/Summit (`quietRewards`), impact haptics fire on `onLand(beat)` instead of 80ms early
      if (!quietRewards || graceUsed) {
        triggerHaptic(graceUsed ? 'warning' : 'success');
      }
      playSound(graceUsed ? 'graceUsed' : 'matchValid');

      const matchId = ++matchCounterRef.current;
      const { cards: affectedCards, rewards, weaponEffects, connectedCards } = resolveMatch({
        board: cards,
        selected: trio,
        playerStats,
        weapons,
        activeAttributes,
        connections,
        graceUsed,
        rng: nextRand,
        procAccum,
        skipEchoRoll,
      });

      // A grace save is announced by its own sound, so the weapon sounds stay quiet
      if (!graceUsed) {
        if (weaponEffects.explosiveCards.length > 0) playSound('explosion');
        if (weaponEffects.laserCount > 0) playSound('laser');
        if (weaponEffects.ricochetCards.length > 0) playSound('ricochet');
      }
      if (connectedCards.length > 0) playSound('ricochet');

      // Sticky cards (health > 1 or stay) remain on the board instead of prematurely animating out
      const removedIds = affectedCards.filter(c => !isCardSticky(c)).map(c => c.id);
      setMatchedCardIdsSync(prev => [...prev, ...removedIds]);
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
      setRevealingRewardsSync(prev => [...prev, ...rewards.map(r => ({ ...r, matchId }))]);

      // Tell the parent straight away, so the score counts even if the timer runs out mid-animation.
      // Strictly cosmetic `tutorialGlowCardIds` are deliberately excluded so onboarding never marks `hinted: true`.
      const hinted = trio.some(c => {
        const rawCard = cards.find(rc => rc.id === c.id);
        return (
          effectiveManualHintIdsRef.current.includes(c.id) ||
          Boolean(rawCard?.isHint) ||
          (glowingCardIds?.includes(c.id) ?? false)
        );
      });
      onMatch(affectedCards, rewards, weaponEffects, { hinted, pickOffsetsMs });

      const rewardTimer = setTimeout(() => {
        rewardTimersRef.current.delete(rewardTimer);
        setRevealingRewardsSync(prev => prev.filter(r => r.matchId !== matchId));
      }, REWARD_REVEAL_MS);
      rewardTimersRef.current.add(rewardTimer);
      return { valid: true, consumedIds: new Set(removedIds) };
    }

    // Shown on the three cards that were wrong, not on the whole board
    markMissed(trio.map(c => c.id));
    invalidTrioIdsRef.current = trioIds;
    triggerHaptic('error');
    playSound('matchInvalid');

    onInvalidSelection(trio);

    const deselectTimer = setTimeout(() => {
      invalidDeselectTimersRef.current.delete(deselectTimer);
      if (invalidTrioIdsRef.current === trioIds) {
        invalidTrioIdsRef.current = null;
      }
      setSelectedCardsSync(prev => prev.filter(c => !trioIds.has(c.id)));
    }, 380);
    invalidDeselectTimersRef.current.add(deselectTimer);
    return { valid: false, consumedIds: new Set() };
  };
  const commitThreeCardsRef = useRef(commitThreeCards);
  commitThreeCardsRef.current = commitThreeCards;

  const clearInvalidTrioState = () => {
    invalidTrioIdsRef.current = null;
    invalidDeselectTimersRef.current.forEach(clearTimeout);
    invalidDeselectTimersRef.current.clear();
    if (missTimerRef.current) {
      clearTimeout(missTimerRef.current);
      missTimerRef.current = null;
    }
    setMissedCardIds([]);
  };

  const handleCardClick = (clickedCard: CardType) => {
    // Always resolve against raw `cards` prop so cosmetic UI decorations (e.g. `tutorialGlowCardIds` visual glow)
    // never leak `isHint: true` back into `selectedCards`, `affectedCards`, or `onMatch`.
    const card = cards.find(c => c.id === clickedCard.id) ?? clickedCard;
    const isUnselectable = !isCardSelectable(card, allowLockedCurseMatch);
    if (!isPlayerTurn || (isUnselectable && !allowSelectClogged)) return;

    // Don't allow clicking cards that were just matched or are currently revealing rewards
    if (matchedCardIdsRef.current.includes(card.id)) return;
    if (revealingRewardsRef.current.some(r => r.cardId === card.id)) return;

    markBoardInteraction();

    // Fast tap while a 3-card match is awaiting its 80 ms confirmMs peak:
    if (pendingConfirmRef.current) {
      const pending = pendingConfirmRef.current;
      clearTimeout(pending.timer);
      pendingConfirmRef.current = null;

      // Tapping one of the 3 pending cards cancels confirmation and deselects it cleanly
      if (pending.cards.some(c => c.id === card.id)) {
        selectedAtMsRef.current.delete(card.id);
        setSelectedCardsSync(pending.cards.filter(c => c.id !== card.id));
        playSelect(0);
        return;
      }

      // Tapping a 4th card immediately commits the pending 3-card match.
      // Only carry the 4th card into the next selection when the pending trio was VALID;
      // on an invalid trio, leave invalid-trio handling clean so card 4 is never pre-selected
      // behind a mismatch modal or silently wiped by tap 5.
      const { valid, consumedIds } = commitThreeCards(pending.cards);
      if (!valid) {
        return;
      }
      if (consumedIds.has(card.id)) {
        setSelectedCardsSync([]);
        return;
      }
      playSelect(1);
      selectedAtMsRef.current.set(card.id, nowTapMs());
      setSelectedCardsSync([card]);
      return;
    }

    // Fast tap during a lingering invalid trio's 380 ms shake: clear the wrong trio immediately and start fresh!
    if (invalidTrioIdsRef.current) {
      clearInvalidTrioState();
      playSelect(1);
      selectedAtMsRef.current.clear();
      selectedAtMsRef.current.set(card.id, nowTapMs());
      setSelectedCardsSync([card]);
      return;
    }

    const currentSelected = selectedCardsRef.current;

    // If card is already selected, deselect it (finger-down haptic already fired in Card.onPressIn)
    if (currentSelected.some(c => c.id === card.id)) {
      selectedAtMsRef.current.delete(card.id);
      setSelectedCardsSync(currentSelected.filter(c => c.id !== card.id));
      playSelect(0);
      return;
    }

    playSelect(Math.min(3, currentSelected.length + 1));
    selectedAtMsRef.current.set(card.id, nowTapMs());

    // If already have 3 cards selected (e.g. clogged cards held for Sacrifice), replace the first one
    let newSelectedCards: CardType[];
    if (currentSelected.length === 3) {
      selectedAtMsRef.current.delete(currentSelected[0].id);
      newSelectedCards = [...currentSelected.slice(1), card];
    } else {
      newSelectedCards = [...currentSelected, card];
    }

    setSelectedCardsSync(newSelectedCards);

    // Highlight replay mode visibly pops all 3 cards with ascending chimes, then commits the exact recorded action
    if (suppressAutoCommit) return;

    // If any selected card is clogged (not normally selectable), keep them selected for tactical Sacrifice instead of auto-judging
    if (newSelectedCards.some(c => !isCardSelectable(c, allowLockedCurseMatch))) return;

    // If we have 3 cards selected, schedule confirmation at pop peak (stored in pendingConfirmRef for 4th-tap flush)
    if (newSelectedCards.length === 3) {
      const trio = newSelectedCards;
      const timer = setTimeout(() => {
        if (pendingConfirmRef.current?.timer === timer) {
          pendingConfirmRef.current = null;
        }
        commitThreeCardsRef.current(trio);
      }, CARD_MOTION.confirmMs);
      pendingConfirmRef.current = { timer, cards: trio };
    }
  };

  const handleCardClickRef = useRef(handleCardClick);
  handleCardClickRef.current = handleCardClick;
  const stableHandleCardClick = useCallback((card: CardType) => {
    handleCardClickRef.current(card);
  }, []);

  // Keyboard card-slot hotkeys run through the exact same tap path (all guards included)
  useEffect(() => {
    if (!triggerCardSlot) return;
    const card = cards[triggerCardSlot.index];
    if (card) handleCardClickRef.current(card);
  }, [triggerCardSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  // Backspace clears the current pick (and cancels a not-yet-confirmed 3-card match)
  useEffect(() => {
    if (!triggerClearSelection) return;
    if (pendingConfirmRef.current) {
      clearTimeout(pendingConfirmRef.current.timer);
      pendingConfirmRef.current = null;
    }
    invalidTrioIdsRef.current = null;
    selectedAtMsRef.current.clear();
    setSelectedCardsSync(prev => (prev.length === 0 ? prev : []));
  }, [triggerClearSelection, setSelectedCardsSync]);

  // Auto-player - automatically finds and selects valid SETs (for testing/review)
  useAutoPlayer({
    isActive: autoPlayer && isPlayerTurn,
    isPaused,
    cards,
    activeAttributes,
    matchedCardIds,
    graces: playerStats.graces ?? 0,
    preferredCardIds: autoPlayerPreferredCardIds,
    onSelectCard: stableHandleCardClick,
  });

  return (
    <View testID="game-board" nativeID="gameboard-container" style={styles.container}>
      <View nativeID="gameboard-grid" style={styles.board}>
        {rows.map((row, rowIndex) => {
          // Calculate how many empty slots we need to fill out the row
          const emptySlots = COLUMNS - row.length;

          return (
            <View key={rowIndex} nativeID={`card-row-${rowIndex}`} style={styles.row}>
              {row.map((card, colIndex) => {
                const selectedIdx = selectedCards.findIndex(c => c.id === card.id);
                const isSelected = selectedIdx >= 0;
                const selectionOrder = isSelected ? selectedIdx + 1 : undefined;
                const isMatched =
                  matchedCardIds.includes(card.id) ||
                  Boolean(externalMatchedCardIds?.includes(card.id));
                const isHint =
                  effectiveManualHintIds.includes(card.id) ||
                  Boolean(card.isHint) ||
                  (glowingCardIds?.includes(card.id) ?? false) ||
                  (tutorialGlowCardIds?.includes(card.id) ?? false);
                const isDimmed = !isSelected && !isHint && (dimmedCardIds?.includes(card.id) ?? false);
                const reward = rewardsByCardId.get(card.id);

                // Calculate board index for connection checking
                const boardIndex = rowIndex * COLUMNS + colIndex;
                const isConnected = connections.some(
                  conn => conn.positionA === boardIndex || conn.positionB === boardIndex
                );

                const isMissed = missedCardIds.includes(card.id);
                const isGraceSaved = card.id === graceCardId;

                return (
                  <View
                    key={`${rowIndex}-${colIndex}`}
                    ref={slotRef?.(boardIndex)}
                    collapsable={false}
                    onLayout={onSlotLayout}
                    nativeID={`card-slot-${rowIndex}-${colIndex}`}
                    testID={`card-slot-${rowIndex}-${colIndex}`}
                    style={[styles.cardWrapper, isDimmed && { opacity: dimmedOpacity }]}
                  >
                    <BoardSlotContent
                      card={card}
                      isSelected={isSelected}
                      selectionOrder={selectionOrder}
                      isMatched={isMatched}
                      isHint={isHint}
                      isMissed={isMissed}
                      isGraceSaved={isGraceSaved}
                      isConnected={isConnected}
                      reward={reward}
                      quietRewards={quietRewards}
                      dealDelayMs={dealDelays.get(card.id) ?? 0}
                      isPlayerTurn={isPlayerTurn}
                      isPaused={isPaused}
                      bounty={bounty}
                      effects={effects}
                      allowLockedCurseMatch={allowLockedCurseMatch}
                      spaciousSingle={spaciousSingleBoard}
                      onClick={stableHandleCardClick}
                      onBurnComplete={handleCardBurnComplete}
                    />
                  </View>
                );
              })}
              {/* Add empty placeholder slots for incomplete rows */}
              {Array.from({ length: emptySlots }).map((_, i) => (
                <View key={`empty-${rowIndex}-${i}`} style={styles.cardWrapper} />
              ))}
            </View>
          );
        })}
      </View>
    </View>
  );
};

interface BoardSlotContentProps {
  card: CardType;
  isSelected: boolean;
  selectionOrder?: number;
  isMatched: boolean;
  isHint: boolean;
  isMissed: boolean;
  isGraceSaved: boolean;
  isConnected: boolean;
  reward?: CardReward;
  quietRewards: boolean;
  dealDelayMs: number;
  isPlayerTurn: boolean;
  isPaused: boolean;
  bounty?: BountyState | null;
  effects: boolean;
  allowLockedCurseMatch: boolean;
  spaciousSingle: boolean;
  onClick: (card: CardType) => void;
  onBurnComplete: (card: CardType) => void;
}

/** Memoized per-slot body so tapping 1 card re-renders ONLY that 1 CardMotion + Card (0 renders on the other 11–17!). */
const BoardSlotContent: React.FC<BoardSlotContentProps> = memo(function BoardSlotContent({
  card,
  isSelected,
  selectionOrder,
  isMatched,
  isHint,
  isMissed,
  isGraceSaved,
  isConnected,
  reward,
  quietRewards,
  dealDelayMs,
  isPlayerTurn,
  isPaused,
  bounty,
  effects,
  allowLockedCurseMatch,
  spaciousSingle,
  onClick,
  onBurnComplete,
}) {
  if (reward) {
    if (quietRewards) {
      return (
        <View key={card.id} testID="card-slot-emptied" style={styles.emptiedSlot}>
          <CardLeaving graceSaved={isGraceSaved} effects={effects}>
            <Card
              card={card}
              selected={isSelected}
              isHint={isHint}
              onClick={onClick}
              disabled
              isPaused
              bounty={bounty}
              effects={effects}
              spaciousSingle={spaciousSingle}
            />
          </CardLeaving>
        </View>
      );
    }
    return <RewardReveal key={card.id} reward={reward} />;
  }
  return (
    <CardMotion
      key={card.id}
      selected={isSelected}
      pointedOut={isHint}
      dealDelayMs={dealDelayMs}
      missed={isMissed}
      graceSaved={isGraceSaved}
      effects={effects}
    >
      <Card
        card={card}
        selected={isSelected}
        isHint={isHint}
        onClick={onClick}
        disabled={isMatched || !isPlayerTurn}
        onBurnComplete={onBurnComplete}
        isPaused={isPaused}
        isConnected={isConnected}
        bounty={bounty}
        effects={effects}
        allowLockedCurseMatch={allowLockedCurseMatch}
        hideSelectionCheck={isMissed}
        selectionOrder={selectionOrder}
        spaciousSingle={spaciousSingle}
      />
    </CardMotion>
  );
});

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'column',
    minHeight: 0,
  },
  board: {
    flex: 1,
    flexDirection: 'column',
    paddingHorizontal: 9,
    paddingTop: 7,
    paddingBottom: 9,
    gap: 9,
    backgroundColor: 'transparent',
    minHeight: 0,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: 9,
    minHeight: 0,
  },
  cardWrapper: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
    height: '100%',
    maxHeight: '100%',
    position: 'relative',
  },
  // Recessed kraft-paper card outline shown while a matched card is mid-flight
  emptiedSlot: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(181, 148, 102, 0.14)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(140, 108, 68, 0.28)',
  },
  enemyOverlay: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    zIndex: 50,
    gap: 4,
  },
  enemyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  enemyStatusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 4,
  },
  // Note: Connection state is now shown via small icon on card, not border glow
  // Borders/outlines are EXCLUSIVELY reserved for selection state
});

export default memo(GameBoard);
