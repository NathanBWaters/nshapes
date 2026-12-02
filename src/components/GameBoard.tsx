import React, { memo, useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { View, StyleSheet } from 'react-native';
import { Card as CardType, PlayerStats, CardReward, AttributeName, Weapon, Shape, Color, BoardConnection } from '@/types';
import type { EnemyInstance, RoundStats } from '@/types/enemy';
import Card from './Card';
import CardMotion, { CARD_MOTION, CardLeaving } from './CardMotion';
import RewardReveal from './RewardReveal';
import { COLORS } from '@/utils/colors';
import { recordComponentRender } from '@/utils/perfWatchdog';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import type { ProcAccumulatorState } from '@/adventure/engine/entropy';
import { isCardSticky, type BountyState } from '@/adventure/engine/cardPredicates';
import { isValidCombination } from '@/utils/gameUtils';
import { findSet, resolveMatch } from '@/utils/matchResolution';
import { shuffleWithRng } from '@/utils/enemyEffects';
import { useAutoHint } from '@/hooks/useAutoHint';
import { useAutoPlayer } from '@/hooks/useAutoPlayer';
import { STAGGER } from '@/utils/motion';
import { triggerHaptic } from '@/utils/haptics';
import { playSelect, playSound } from '@/utils/sounds';
import {
  InactivityBar,
  ScoreDecayIndicator,
  TimerSpeedBadge,
  WeaponCounterBadge,
  EnemyPortrait,
  DefeatProgress,
} from './enemy-ui';
import type { EnemyReactionEvent } from '@/utils/enemyAnimations';

/** How long a matched card's reward stays on screen before the card is replaced. */
const REWARD_REVEAL_MS = 1500;
/** How long an auto-hint (Oracle Eye / Mystic Sight) stays lit on the board. */
const AUTO_HINT_DISPLAY_MS = 4000;
/** How long a pointed-out auto-hint card still counts as a hinted Set after it flashes. */
const AUTO_HINT_CREDIT_MS = 12000;
/** Inactivity threshold before the fighter nods off (25s gives players plenty of reading room). */
export const BOARD_SLEEPY_IDLE_MS = 25000;

const DEFAULT_ATTRIBUTES: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const EMPTY_SHAPES_SET = new Set<Shape>();
const EMPTY_COLORS_SET = new Set<Color>();
const EMPTY_COLOR_COUNTS = new Map<Color, number>();
const EMPTY_WEAPONS_TRIGGERED = new Set<string>();
const EMPTY_MATCH_TIMES: number[] = [];

interface GameBoardProps {
  cards: CardType[];
  /** `info.hinted`: one of the picked cards was being pointed out (a hint, an auto-hint or a glow) */
  onMatch: (cards: CardType[], rewards: CardReward[], weaponEffects?: WeaponEffectResult, info?: { hinted: boolean }) => void;
  /** Defensive Grace Save ([GP-04]): skips offensive resolveMatch rolls and hands the 3 cards to the parent */
  onGraceSave?: (cards: CardType[]) => void;
  /** Allow selecting clogged cards (dud, locked, face-down) to target them for Sacrifice ([GP-05]) */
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
  isPaused?: boolean; // When true, pauses auto-hint timer and card burn timers (e.g., when menu is open)
  lastMatchTime?: number; // Timestamp of last successful match - auto-hint only triggers 15s after this
  autoPlayer?: boolean; // When true, automatically finds and selects valid SETs (for testing/review)
  enemy?: EnemyInstance | null; // Active enemy for current round
  roundStats?: React.MutableRefObject<RoundStats>; // Mutable ref to round stats (from useRoundStats)
  // Time gain trigger cap system
  timeGainContext?: {
    triggersThisRound: number;
    effectiveCap: number;
  };
  onTimeGainTriggered?: () => void; // Called when time gain triggers (for tracking)
  connections?: BoardConnection[]; // Active connections between board positions
  hideEnemyOverlay?: boolean; // Adventure mode renders its own foe HUD
  /** Cards the parent wants lit as hints (e.g. a free hint from a fighter passive or guided match) */
  glowingCardIds?: string[];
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
  /** [UI-23] Keyboard card-slot hotkey: toggles the card at `index` each time `seq` changes */
  triggerCardSlot?: { index: number; seq: number } | null;
  /** [UI-23] Keyboard Clear Selection (Backspace): deselects every picked card when it increments */
  triggerClearSelection?: number;
  /** Disable drowsy/sleepy board-idle timeout (e.g. Practice Arena or 1-1 onboarding) */
  disableSleepyIdle?: boolean;
  /** When true (Adventure Mode), suppress legacy flat Echo rolls so `run.ts` handles canonical `autoSet` Echoes */
  skipEchoRoll?: boolean;
  /** Active Bounty Poster ("Wanted") target trait so matching cards render the unified Wanted Mark chip */
  bounty?: BountyState | null;
}

const GameBoard: React.FC<GameBoardProps> = ({
  cards,
  onMatch,
  onGraceSave,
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
  lastMatchTime,
  autoPlayer = false,
  enemy,
  roundStats,
  timeGainContext,
  onTimeGainTriggered,
  connections = [],
  hideEnemyOverlay = false,
  glowingCardIds,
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
  const autoHintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const recentAutoHintRef = useRef<{ ids: string[]; shownAt: number }>({ ids: [], shownAt: 0 });

  // Get enemy UI modifiers early for hint disable checks
  const enemyUIModifiers = useMemo(() => {
    return enemy?.getUIModifiers() ?? {};
  }, [enemy]);

  const [enemyReaction, setEnemyReaction] = useState<EnemyReactionEvent | null>(null);
  const enemyReactionSeq = useRef(0);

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

  // [FX-22] Track the 3rd (forgiven) card on a Grace save so CardMotion renders the emerald clover badge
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

  // [FX-21] Pending 80 ms Set-confirmation timer handle so a rapid 4th tap flushes cleanly instead of colliding
  const pendingConfirmRef = useRef<{ timer: ReturnType<typeof setTimeout>; cards: CardType[] } | null>(null);
  const invalidDeselectTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);
  const rewardTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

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

  const rewardsByCardId = new Map<string, CardReward>();
  revealingRewards.forEach(reward => {
    rewardsByCardId.set(reward.cardId, reward);
  });

  // Split cards into rows of 3 for flex layout
  const COLUMNS = 3;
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

  // When the board changes, clear matched state and hints, but preserve valid selections
  useEffect(() => {
    const cardIds = new Set(cards.map(c => c.id));
    if (pendingConfirmRef.current && !pendingConfirmRef.current.cards.every(c => cardIds.has(c.id))) {
      clearTimeout(pendingConfirmRef.current.timer);
      pendingConfirmRef.current = null;
    }
    setSelectedCards(prev => {
      const next = prev.filter(c => cardIds.has(c.id));
      return next.length === prev.length ? prev : next;
    });
    setMatchedCardIds([]); // Always clear - matched cards get replaced
    if (graceCardId && !cardIds.has(graceCardId)) {
      setGraceCardId(null);
    }
    // Preserve active hints across in-place board ticks (e.g. bomb timers); clear only once a hinted card leaves the board
    if (hintCardsRef.current.length > 0 && !hintCardsRef.current.every(id => cardIds.has(id))) {
      hintCardsRef.current = [];
      setHintCards([]);
      if (autoHintTimerRef.current) {
        clearTimeout(autoHintTimerRef.current);
        autoHintTimerRef.current = null;
      }
    }
    if (recentAutoHintRef.current.ids.length > 0 && !recentAutoHintRef.current.ids.every(id => cardIds.has(id))) {
      recentAutoHintRef.current = { ids: [], shownAt: 0 };
    }
  }, [cards]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    return () => {
      if (autoHintTimerRef.current) {
        clearTimeout(autoHintTimerRef.current);
        autoHintTimerRef.current = null;
      }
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
      invalidDeselectTimersRef.current.forEach(clearTimeout);
      invalidDeselectTimersRef.current = [];
      rewardTimersRef.current.forEach(clearTimeout);
      rewardTimersRef.current = [];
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
    onHintStateChange?.(hintCards.length > 0);
  }, [hintCards.length, onHintStateChange]);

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
    setMatchedCardIds(prev => [...prev, card.id]);
    setRevealingRewards(prev => [...prev, burnReward]);

    // Notify parent immediately (non-blocking) so card gets replaced and fire can spread
    onCardBurnRef.current?.(card);

    // Clear this card's reward after 1.5s (independent of other cards)
    setTimeout(() => {
      setRevealingRewards(prev => prev.filter(r => r.matchId !== burnMatchId));
    }, REWARD_REVEAL_MS);
  }, []);

  // Find a hint (a valid set on the board)
  // Excludes dud cards and face-down cards from hint calculation
  const findHint = useCallback(() => {
    // Check if manual hints are disabled by enemy (e.g., Creeping Shadow)
    if (enemyUIModifiers.disableManualHint === true) return;

    // Block clicking Hint while a hint is already highlighted on the board (closes off-board Hint-spam exploit)
    if (hintCardsRef.current.length > 0) return;

    // Use ref to get current hints value without causing re-renders
    const hintsAvailable = hintsRef.current !== undefined && hintsRef.current > 0;
    if (!hintsAvailable) return;

    // Exclude matched, dud, and face-down cards from hint calculation
    const availableCards = cards.filter(card =>
      !matchedCardIds.includes(card.id) &&
      !card.isDud &&
      !card.isFaceDown &&
      !card.locked
    );

    const set = findSet(availableCards, activeAttributes);
    if (!set) return;
    const ids = set.map(c => c.id);
    hintCardsRef.current = ids;
    setHintCards(ids);
    onUseHint?.();
  }, [cards, matchedCardIds, onUseHint, enemyUIModifiers.disableManualHint, activeAttributes]);

  const clearHint = useCallback(() => {
    hintCardsRef.current = [];
    setHintCards([]);
    if (autoHintTimerRef.current) {
      clearTimeout(autoHintTimerRef.current);
      autoHintTimerRef.current = null;
    }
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

  // Auto-hint function - shows hint without consuming player hints
  // By default shows only 1 card from a valid set; with Mystic Sight weapon, has a chance to show 2
  // Excludes dud cards and face-down cards from hint calculation
  const showAutoHint = useCallback(() => {
    const availableCards = cards.filter(card =>
      !matchedCardIds.includes(card.id) &&
      !card.isDud &&
      !card.isFaceDown &&
      !card.locked
    );

    const set = findSet(availableCards, activeAttributes);
    if (!set) return false;

    // 1 card by default; Mystic Sight's enhancedHintChance can reveal 2
    const enhancedHintChance = playerStats.enhancedHintChance || 0;
    const showTwoCards = enhancedHintChance > 0 && nextRand() * 100 < enhancedHintChance;
    const shuffled = shuffleWithRng(set, nextRand);
    const ids = shuffled.slice(0, showTwoCards ? 2 : 1).map(c => c.id);
    hintCardsRef.current = ids;
    setHintCards(ids);
    recentAutoHintRef.current = { ids, shownAt: Date.now() };
    if (autoHintTimerRef.current) clearTimeout(autoHintTimerRef.current);
    autoHintTimerRef.current = setTimeout(() => {
      autoHintTimerRef.current = null;
      hintCardsRef.current = [];
      setHintCards([]);
    }, AUTO_HINT_DISPLAY_MS);
    return true;
  }, [cards, matchedCardIds, playerStats.enhancedHintChance, activeAttributes, nextRand]);

  // Auto-hint - triggers after period of inactivity
  // Auto-hint disabled by enemy (e.g., Masked Bandit)
  const autoHintDisabled = enemyUIModifiers.disableAutoHint === true;

  useAutoHint({
    autoHintChance: autoHintDisabled ? 0 : (playerStats.autoHintChance || 0),
    autoHintInterval: autoHintDisabled ? 0 : (playerStats.autoHintInterval || 0),
    isPaused,
    hasActiveHint: hintCards.length > 0,
    lastMatchTime,
    onTrigger: showAutoHint,
  });

  /**
   * [FX-21] Commits a pending 3-card selection synchronously (used both by the
   * `CARD_MOTION.confirmMs` timer AND immediately when a fast 4th tap arrives
   * inside the 80 ms confirmation window). Returns the set of card IDs consumed
   * by the match/grace so a 4th tap never selects a card destroyed by collateral.
   */
  const commitThreeCards = (trio: CardType[]): Set<string> => {
    const trioIds = new Set(trio.map(c => c.id));
    // A selection that is exactly one attribute off still counts if a grace can cover it
    const validation = isValidCombination(trio, activeAttributes);
    const graceUsed = !validation.isValid && validation.invalidAttributes.length === 1 && playerStats.graces > 0;

    if (validation.isValid || graceUsed) {
      if (graceUsed && trio[2]) {
        // [FX-22] Pop emerald clover shimmer directly on the forgiven 3rd card
        markGraceSaved(trio[2].id);
      }
      if (graceUsed && onGraceSave) {
        onMatchStart?.();
        triggerHaptic('warning');
        playSound('graceUsed');
        const removedIds = trio.filter(c => !isCardSticky(c)).map(c => c.id);
        setMatchedCardIds(prev => [...prev, ...removedIds]);
        setSelectedCards(prev => prev.filter(c => !trioIds.has(c.id)));
        recentAutoHintRef.current = { ids: [], shownAt: 0 };
        onGraceSave(trio);
        return new Set(removedIds);
      }
      onMatchStart?.();
      // No board flash: the Set's cards themselves are the answer (thrown in Adventure, revealed elsewhere)
      // [AU-21]: In Adventure/Summit (`quietRewards`), impact haptics fire on `onLand(beat)` instead of 80ms early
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
        timeGainContext,
        graceUsed,
        rng: nextRand,
        procAccum,
        skipEchoRoll,
      });

      if (weaponEffects.timeGainTriggered) onTimeGainTriggered?.();

      // [FX-16]: Explosions and combat screen shake are rendered by FxStage and AdventureRun on beat land.
      // A grace save is announced by its own sound, so the weapon sounds stay quiet
      if (!graceUsed) {
        if (weaponEffects.explosiveCards.length > 0) playSound('explosion');
        if (weaponEffects.laserCount > 0) playSound('laser');
        if (weaponEffects.ricochetCards.length > 0) playSound('ricochet');
      }
      if (connectedCards.length > 0) playSound('ricochet');

      // Sticky cards (health > 1 or stay) remain on the board instead of prematurely animating out
      const removedIds = affectedCards.filter(c => !isCardSticky(c)).map(c => c.id);
      setMatchedCardIds(prev => [...prev, ...removedIds]);
      setSelectedCards(prev => prev.filter(c => !trioIds.has(c.id)));
      setRevealingRewards(prev => [...prev, ...rewards.map(r => ({ ...r, matchId }))]);

      const weaponsFired =
        weaponEffects.explosiveCards.length > 0 || weaponEffects.laserCount > 0 || weaponEffects.ricochetCards.length > 0;
      enemyReactionSeq.current += 1;
      setEnemyReaction({ type: weaponsFired ? 'crit_pain' : 'pain', id: enemyReactionSeq.current });

      // Tell the parent straight away, so the score counts even if the timer runs out mid-animation
      const recentAuto =
        Date.now() - recentAutoHintRef.current.shownAt <= AUTO_HINT_CREDIT_MS
          ? recentAutoHintRef.current.ids
          : [];
      const hinted = trio.some(
        c =>
          hintCardsRef.current.includes(c.id) ||
          recentAuto.includes(c.id) ||
          (glowingCardIds?.includes(c.id) ?? false)
      );
      recentAutoHintRef.current = { ids: [], shownAt: 0 };
      onMatch(affectedCards, rewards, weaponEffects, { hinted });

      const rewardTimer = setTimeout(() => {
        setRevealingRewards(prev => prev.filter(r => r.matchId !== matchId));
      }, REWARD_REVEAL_MS);
      rewardTimersRef.current.push(rewardTimer);
      return new Set(removedIds);
    }

    // Shown on the three cards that were wrong, not on the whole board
    markMissed(trio.map(c => c.id));
    triggerHaptic('error');
    playSound('matchInvalid');

    enemyReactionSeq.current += 1;
    setEnemyReaction({ type: 'taunt', id: enemyReactionSeq.current });
    onInvalidSelection(trio);

    const deselectTimer = setTimeout(() => {
      setSelectedCards(prev => prev.filter(c => !trioIds.has(c.id)));
    }, 380);
    invalidDeselectTimersRef.current.push(deselectTimer);
    return new Set();
  };

  const handleCardClick = (card: CardType) => {
    const isClogged = Boolean(card.isDud || card.isFaceDown || card.locked);
    if (!isPlayerTurn || (isClogged && !allowSelectClogged)) return;

    // Don't allow clicking on cards that are currently being revealed as rewards
    if (revealingRewards.some(r => r.cardId === card.id)) return;

    markBoardInteraction();

    // [FX-21] Fast tap while a 3-card Set is awaiting its 80 ms confirmMs peak:
    if (pendingConfirmRef.current) {
      const pending = pendingConfirmRef.current;
      clearTimeout(pending.timer);
      pendingConfirmRef.current = null;

      // Tapping one of the 3 pending cards cancels confirmation and deselects it cleanly
      if (pending.cards.some(c => c.id === card.id)) {
        setSelectedCards(pending.cards.filter(c => c.id !== card.id));
        playSelect(0);
        return;
      }

      // Tapping a 4th card immediately commits the pending 3-card Set and starts the next Set on card 4!
      const consumedIds = commitThreeCards(pending.cards);
      if (consumedIds.has(card.id)) {
        setSelectedCards([]);
        return;
      }
      playSelect(1);
      setSelectedCards([card]);
      return;
    }

    // If card is already selected, deselect it (finger-down haptic already fired in Card.onPressIn [FX-20])
    if (selectedCards.some(c => c.id === card.id)) {
      setSelectedCards(selectedCards.filter(c => c.id !== card.id));
      playSelect(0);
      return;
    }

    playSelect(Math.min(3, selectedCards.length + 1));

    // If already have 3 cards selected (e.g. clogged cards held for Sacrifice), replace the first one
    let newSelectedCards: CardType[];
    if (selectedCards.length === 3) {
      newSelectedCards = [...selectedCards.slice(1), card];
    } else {
      newSelectedCards = [...selectedCards, card];
    }

    setSelectedCards(newSelectedCards);

    // If any selected card is clogged (dud/locked/face-down), keep them selected for tactical Sacrifice instead of auto-judging
    if (newSelectedCards.some(c => c.isDud || c.isFaceDown || c.locked)) return;

    // If we have 3 cards selected, schedule confirmation at pop peak (stored in pendingConfirmRef for 4th-tap flush)
    if (newSelectedCards.length === 3) {
      const trio = newSelectedCards;
      const timer = setTimeout(() => {
        if (pendingConfirmRef.current?.timer === timer) {
          pendingConfirmRef.current = null;
        }
        commitThreeCards(trio);
      }, CARD_MOTION.confirmMs);
      pendingConfirmRef.current = { timer, cards: trio };
    }
  };

  const handleCardClickRef = useRef(handleCardClick);
  handleCardClickRef.current = handleCardClick;
  const stableHandleCardClick = useCallback((card: CardType) => {
    handleCardClickRef.current(card);
  }, []);

  // [UI-23] Keyboard card-slot hotkeys run through the exact same tap path (all guards included)
  useEffect(() => {
    if (!triggerCardSlot) return;
    const card = cards[triggerCardSlot.index];
    if (card) handleCardClickRef.current(card);
  }, [triggerCardSlot]); // eslint-disable-line react-hooks/exhaustive-deps

  // [UI-23] Backspace clears the current pick (and cancels a not-yet-confirmed 3-card Set)
  useEffect(() => {
    if (!triggerClearSelection) return;
    if (pendingConfirmRef.current) {
      clearTimeout(pendingConfirmRef.current.timer);
      pendingConfirmRef.current = null;
    }
    setSelectedCards(prev => (prev.length === 0 ? prev : []));
  }, [triggerClearSelection]);

  // Auto-player - automatically finds and selects valid SETs (for testing/review)
  useAutoPlayer({
    isActive: autoPlayer && isPlayerTurn,
    isPaused,
    cards,
    activeAttributes,
    matchedCardIds,
    graces: playerStats.graces ?? 0,
    onSelectCard: stableHandleCardClick,
  });

  // Get current round stats for defeat progress display
  const currentRoundStats: RoundStats = roundStats?.current ?? {
    totalMatches: 0,
    currentStreak: 0,
    maxStreak: 0,
    invalidMatches: 0,
    matchTimes: EMPTY_MATCH_TIMES,
    timeRemaining: 0,
    cardsRemaining: cards.length,
    tripleCardsCleared: 0,
    faceDownCardsMatched: 0,
    bombsDefused: 0,
    countdownCardsMatched: 0,
    shapesMatched: EMPTY_SHAPES_SET,
    colorsMatched: EMPTY_COLORS_SET,
    colorMatchCounts: EMPTY_COLOR_COUNTS,
    allDifferentMatches: 0,
    allSameColorMatches: 0,
    squiggleMatches: 0,
    gracesUsed: 0,
    hintsUsed: 0,
    hintsRemaining: playerStats.hints ?? 0,
    gracesRemaining: playerStats.graces ?? 0,
    damageReceived: 0,
    weaponEffectsTriggered: EMPTY_WEAPONS_TRIGGERED,
    currentScore: 0,
    targetScore: 0,
    timeGainTriggersThisRound: 0,
    timeGainTriggerCapBonus: 0,
    consecutiveInvalidMatches: 0,
    prismaticPerfectionTriggered: false,
    tabulaRasaTriggered: false,
  };

  return (
    <View testID="game-board" nativeID="gameboard-container" style={styles.container}>

      {/* Enemy UI Overlay - Shows enemy info and status effects */}
      {enemy && enemy.name !== 'Dummy' && !hideEnemyOverlay && (
        <View style={styles.enemyOverlay} pointerEvents="box-none">
          {/* Top row: Enemy portrait and defeat progress */}
          <View style={styles.enemyTopRow}>
            {(() => {
              const stretchDefeated =
                currentRoundStats && typeof enemy.checkDefeatCondition === 'function'
                  ? enemy.checkDefeatCondition(currentRoundStats)
                  : false;
              const matchWear = Math.min(3, Math.floor((currentRoundStats?.totalMatches ?? 0) / 2));
              return (
                <EnemyPortrait
                  enemy={enemy}
                  hp={stretchDefeated ? 0 : Math.max(1, 4 - matchWear)}
                  maxHp={4}
                  mood={enemy.tier >= 4 ? 'enraged' : 'menacing'}
                  reaction={enemyReaction}
                />
              );
            })()}
            <DefeatProgress enemy={enemy} stats={currentRoundStats} />
          </View>

          {/* Status effects row: Inactivity bar, score decay, timer speed, weapon counters */}
          <View style={styles.enemyStatusRow}>
            {enemyUIModifiers.showInactivityBar && (
              <InactivityBar
                current={enemyUIModifiers.showInactivityBar.current}
                max={enemyUIModifiers.showInactivityBar.max}
                penalty={enemyUIModifiers.showInactivityBar.penalty}
              />
            )}

            {enemyUIModifiers.showScoreDecay && (
              <ScoreDecayIndicator rate={enemyUIModifiers.showScoreDecay.rate} />
            )}

            {enemyUIModifiers.timerSpeedMultiplier && enemyUIModifiers.timerSpeedMultiplier !== 1 && (
              <TimerSpeedBadge multiplier={enemyUIModifiers.timerSpeedMultiplier} />
            )}

            {enemyUIModifiers.weaponCounters?.map((counter, index) => (
              <WeaponCounterBadge
                key={`${counter.type}-${index}`}
                type={counter.type}
                reduction={counter.reduction}
              />
            ))}
          </View>
        </View>
      )}

      <View nativeID="gameboard-grid" style={styles.board}>
        {rows.map((row, rowIndex) => {
          // Calculate how many empty slots we need to fill out the row
          const emptySlots = COLUMNS - row.length;

          return (
            <View key={rowIndex} nativeID={`card-row-${rowIndex}`} style={styles.row}>
              {row.map((card, colIndex) => {
                const isSelected = selectedCards.some(c => c.id === card.id);
                const isMatched = matchedCardIds.includes(card.id);
                const isHint = hintCards.includes(card.id) || (glowingCardIds?.includes(card.id) ?? false);
                const isDimmed = !isSelected && !isHint && (dimmedCardIds?.includes(card.id) ?? false);
                const reward = rewardsByCardId.get(card.id);

                // Calculate board index for connection checking
                const boardIndex = rowIndex * COLUMNS + colIndex;
                const isConnected = connections.some(
                  conn => conn.positionA === boardIndex || conn.positionB === boardIndex
                );

                const cardWithState =
                  Boolean(card.selected) === isSelected && Boolean(card.isHint) === isHint
                    ? card
                    : {
                        ...card,
                        selected: isSelected,
                        isHint: isHint,
                      };

                return (
                  <View
                    key={`${rowIndex}-${colIndex}-${card.id}`}
                    ref={slotRef?.(boardIndex)}
                    collapsable={false}
                    onLayout={onSlotLayout}
                    nativeID={`card-slot-${rowIndex}-${colIndex}`}
                    testID={`card-slot-${rowIndex}-${colIndex}`}
                    style={[styles.cardWrapper, isDimmed && { opacity: dimmedOpacity }]}
                  >
                    {/* Show reward instead of card when revealing */}
                    {reward ? (
                      quietRewards ? (
                        // The stage throws a copy of this card at the foe; the card itself steps out from under it
                        <View testID="card-slot-emptied" style={styles.emptiedSlot}>
                          <CardLeaving graceSaved={card.id === graceCardId} effects={effects}>
                            <Card card={cardWithState} onClick={stableHandleCardClick} disabled isPaused bounty={bounty} effects={effects} />
                          </CardLeaving>
                        </View>
                      ) : (
                        <RewardReveal reward={reward} />
                      )
                    ) : (
                      <CardMotion
                        selected={isSelected}
                        pointedOut={isHint}
                        dealDelayMs={dealDelays.get(card.id) ?? 0}
                        missed={missedCardIds.includes(card.id)}
                        graceSaved={card.id === graceCardId}
                        effects={effects}
                      >
                        <Card
                          card={cardWithState}
                          onClick={stableHandleCardClick}
                          disabled={isMatched || !isPlayerTurn}
                          onBurnComplete={handleCardBurnComplete}
                          isPaused={isPaused}
                          isConnected={isConnected}
                          bounty={bounty}
                          effects={effects}
                        />
                      </CardMotion>
                    )}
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'column',
    minHeight: 0,
  },
  board: {
    flex: 1,
    flexDirection: 'column',
    padding: 5,
    gap: 5,
    backgroundColor: COLORS.paperBeige,
    minHeight: 0,
  },
  row: {
    flex: 1,
    flexDirection: 'row',
    gap: 5,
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
  // Where a matched card was, until the next one is dealt (quietRewards)
  emptiedSlot: {
    flex: 1,
    borderRadius: 12,
    backgroundColor: 'rgba(56, 56, 56, 0.05)',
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
