import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import { copyToClipboard } from '@/utils/clipboard';
import { WEB_POINTER } from '@/utils/webStyle';
import { trackFreePlayFight, type FunRating } from '@/analytics/fightEvent';
import {
  dailySeedFor,
  evaluateFreePlayDaily,
  formatFreePlayDailyShareCard,
  FREE_PLAY_DAILY_DURATION_SEC,
  normalizeDateKey,
  type FreePlayDailyEvaluation,
} from '@/adventure/dailySeed';
import { createRng, type Rng } from '@/adventure/engine/rng';
import { loadAdventureSave } from '@/adventure/save';
import { dealBoardAndDeck, getBoardSize } from '@/game/board';
import { createInitialGameState } from '@/game/gameState';
import type { GameState } from '@/game/types';
import { useAppActive } from '@/hooks/useAppActive';
import { useKeepAwake } from '@/hooks/useKeepAwake';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useFighterConductor } from '@/hooks/useFighterConductor';
import { useParticles } from '@/hooks/useParticles';
import type { AttributeName, Card, CardReward, FreePlayDifficulty, Shape } from '@/types';
import { cardBgPatternMeta, cardColorLabel, useColorblind } from '@/utils/cardColors';
import { formatShapeName } from '@/utils/cardVisuals';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  ScallopedHeader,
  StitchedButton,
  WashiTape,
  type PaperRibbonTone,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { FreePlayRecordsStorage, type FreePlayRecords } from '@/utils/freePlayStorage';
import { ATTRIBUTE_SCALING } from '@/utils/gameConfig';
import { calculatePlayerTotalStats, initializePlayer } from '@/utils/gameDefinitions';
import {
  createDeck,
  findAllCombinations,
  isValidCombination,
  sameCardAttributes,
} from '@/utils/gameUtils';
import { triggerHaptic } from '@/utils/haptics';
import { band } from '@/audio';
import { registerInterval } from '@/utils/perfWatchdog';
import { playCardDealing, playSound } from '@/utils/sounds';
import type { WeaponEffectResult } from '@/utils/weaponEffects';
import DifficultySelection from './DifficultySelection';
import FreePlayHeader from './FreePlayHeader';
import GameBoard from './GameBoard';
import { DEFAULT_HINT_COOLDOWN_MS } from './HintButton';
import Icon from './Icon';
import Notification from './Notification';
import { WardrobeUnlockModal } from './wardrobe/WardrobeUnlockModal';
import { evaluateFreePlayWardrobeUnlocks, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import { WardrobeStorage } from '@/rig/wardrobeStore';

export type FreePlaySubMode = 'zen' | 'daily';

export interface FreePlayModeProps {
  onExit: () => void;
  autoPlayer?: boolean;
  /** Optional deep-link launch directly into Daily 3-Min Score Attack (`?mode=freeplay&daily=YYYY-MM-DD`). */
  initialSubMode?: FreePlaySubMode;
  initialDailyDate?: string;
}

const ZEN_MILESTONES = new Set([10, 25, 50]);

const FP_ATTR_LABELS: Record<AttributeName, string> = {
  color: 'Colors',
  shape: 'Shapes',
  number: 'Numbers',
  shading: 'Shading',
  background: 'Card Colors',
};

const explainFreePlayInvalid = (
  cards: Card[],
  activeAttributes: AttributeName[],
  colorblind: boolean
): string => {
  const validation = isValidCombination(cards, activeAttributes);
  const bad = validation.invalidAttributes as AttributeName[];
  if (cards.length !== 3 || bad.length === 0) {
    return 'Not a match — each trait must be all the same or all different';
  }
  if (bad.length >= 2) {
    const names = bad.map(a => FP_ATTR_LABELS[a]).join(' & ');
    return `${names}: 2 alike + 1 odd — must be all the same or all different`;
  }
  const attr = bad[0];
  const counts = new Map<string | number, number>();
  for (const c of cards) {
    const v = attr === 'background' ? (c.background ?? 'white') : c[attr];
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let pairVal: string | number = '';
  let oddVal: string | number = '';
  for (const [v, n] of counts.entries()) {
    if (n === 2) pairVal = v;
    else oddVal = v;
  }
  let breakdown = '2 alike + 1 odd';
  if (attr === 'color') {
    breakdown = `2 ${cardColorLabel(String(pairVal), colorblind)} + 1 ${cardColorLabel(String(oddVal), colorblind)}`;
  } else if (attr === 'shape') {
    breakdown = `2 ${formatShapeName(pairVal as Shape, true).toLowerCase()} + 1 ${formatShapeName(oddVal as Shape, false).toLowerCase()}`;
  } else if (attr === 'number') {
    breakdown = `two ${pairVal}s + one ${oddVal}`;
  } else if (attr === 'shading') {
    const p = pairVal === 'open' ? 'outlined' : String(pairVal);
    const o = oddVal === 'open' ? 'outlined' : String(oddVal);
    breakdown = `2 ${p} + 1 ${o}`;
  } else if (attr === 'background') {
    breakdown = `2 ${cardBgPatternMeta(String(pairVal), colorblind).word} + 1 ${cardBgPatternMeta(String(oddVal), colorblind).word}`;
  }
  return `${FP_ATTR_LABELS[attr]}: ${breakdown} — must be all the same or all different`;
};

const formatClock = (seconds: number): string => {
  const clamped = Math.max(0, Math.floor(seconds));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
};

export const formatSprintTime = (ms: number | null): string => {
  if (ms === null || !Number.isFinite(ms) || ms <= 0) return '—';
  const secs = ms / 1000;
  // Guard rounding boundary so 59.99s displays as "1:00" instead of "60.0s"
  if (Math.round(secs * 10) < 600) return `${secs.toFixed(1)}s`;
  const totalSec = Math.round(secs);
  const m = Math.floor(totalSec / 60);
  const rem = String(totalSec % 60).padStart(2, '0');
  return `${m}:${rem}`;
};

/**
 * Ensure `board` contains at least one valid Set by swapping its last slot with
 * a completing card from `deck` if needed (deterministic, zero Math.random()).
 */
const ensureSolvableBoard = (
  board: Card[],
  deck: Card[],
  activeAttributes: AttributeName[]
): { board: Card[]; deck: Card[] } => {
  if (board.length < 3 || deck.length === 0) return { board, deck };
  if (findAllCombinations(board, activeAttributes).length > 0) return { board, deck };
  const nextBoard = [...board];
  const nextDeck = [...deck];
  for (let i = 0; i < nextBoard.length - 1; i++) {
    for (let j = i + 1; j < nextBoard.length - 1; j++) {
      const idx = nextDeck.findIndex(
        c => isValidCombination([nextBoard[i], nextBoard[j], c], activeAttributes).isValid
      );
      if (idx >= 0) {
        const swappedOut = nextBoard[nextBoard.length - 1];
        nextBoard[nextBoard.length - 1] = { ...nextDeck[idx], selected: false };
        nextDeck[idx] = { ...swappedOut, selected: false };
        return { board: nextBoard, deck: nextDeck };
      }
    }
  }
  return { board: nextBoard, deck: nextDeck };
};

/**
 * Deterministic Daily Free Play deal: identical deck order for every player on
 * the same UTC calendar date (`YYYY-MM-DD`) via Mulberry32 PRNG.
 */
export const dealDeterministicFreePlayBoard = (
  activeAttributes: AttributeName[],
  fieldSize: number,
  seed: number
): { board: Card[]; deck: Card[]; rng: Rng } => {
  const rng = createRng(seed);
  const size = getBoardSize(activeAttributes, fieldSize);
  const shuffled = rng.shuffle(createDeck(activeAttributes));
  const rawBoard = shuffled.slice(0, size).map(c => ({ ...c, selected: false }));
  const rawDeck = shuffled.slice(size).map(c => ({ ...c, selected: false }));
  const ensured = ensureSolvableBoard(rawBoard, rawDeck, activeAttributes);
  return { ...ensured, rng };
};

const createEmptyFreePlayState = (characterName: string): GameState => {
  const activeAttributes: AttributeName[] = [...ATTRIBUTE_SCALING.difficultyPresets.easy];
  return createInitialGameState({
    player: initializePlayer('player1', 'Player 1', characterName),
    activeAttributes,
  });
};

/**
 * Goal-driven Free Play mode:
 *  1. Zen Endless — 1-tap launch from DifficultySelection, persists Personal Best
 *     Streak, Fastest 10-Set Sprint & Total Sets Found with milestone chimes at
 *     10 / 25 / 50 Sets.
 *  2. Daily 3-Minute Score Attack — deterministic UTC date seed (`YYYY-MM-DD`),
 *     Bronze / Silver / Gold / Starfall medals, GSP-style Pattern Power percentile
 *     framing, and spoiler-free Share Card.
 */
const FreePlayMode: React.FC<FreePlayModeProps> = ({
  onExit,
  autoPlayer = false,
  initialSubMode,
  initialDailyDate,
}) => {
  const insets = usePWASafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const colorblind = useColorblind();
  const defaultCharacter = useMemo(() => {
    try {
      return loadAdventureSave().selectedFighter || 'Orange Tabby';
    } catch {
      return 'Orange Tabby';
    }
  }, []);

  const dailyDateKey = useMemo(() => normalizeDateKey(initialDailyDate), [initialDailyDate]);
  const [pendingWardrobeUnlocks, setPendingWardrobeUnlocks] = useState<{
    assetKeys: WardrobeAssetKey[];
    eyebrow: string;
  } | null>(null);

  const [records, setRecords] = useState<FreePlayRecords>(() => FreePlayRecordsStorage.load());
  const [subMode, setSubMode] = useState<FreePlaySubMode | null>(null);
  const [difficulty, setDifficulty] = useState<FreePlayDifficulty | null>(null);
  const [state, setState] = useState<GameState>(() => createEmptyFreePlayState(defaultCharacter));
  const [mistakes, setMistakes] = useState(0);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [sessionBestStreak, setSessionBestStreak] = useState(0);
  const [dailySecondsLeft, setDailySecondsLeft] = useState(FREE_PLAY_DAILY_DURATION_SEC);
  const [dailyResults, setDailyResults] = useState<{
    evaluation: FreePlayDailyEvaluation;
    shareCard: string;
    isNewBest: boolean;
  } | null>(null);
  useKeepAwake(subMode !== null && difficulty !== null && !dailyResults, 'nshapes-freeplay');
  const [copiedShare, setCopiedShare] = useState(false);

  const [hasActiveHint, setHasActiveHint] = useState(false);
  const [hintTrigger, setHintTrigger] = useState(0);
  const [clearHintTrigger, setClearHintTrigger] = useState(0);
  const [hintCooldownMs, setHintCooldownMs] = useState(0);
  const hintCoolingDown = hintCooldownMs > 0;
  const [funRating, setFunRating] = useState<FunRating | null>(null);
  const [notification, setNotification] = useState<{
    message: string;
    type: 'success' | 'error' | 'info' | 'warning';
    duration?: number;
  } | null>(null);

  const sessionRef = useRef<{
    fightId: string;
    startedAt: number;
    difficulty: FreePlayDifficulty;
    subMode: FreePlaySubMode;
  } | null>(null);
  const sprintStartRef = useRef<number>(Date.now());
  const dailyRngRef = useRef<Rng | null>(null);
  const replaceTimersRef = useRef<Set<ReturnType<typeof setTimeout>>>(new Set());
  const dailyFinishedRef = useRef(false);
  const boardDeckRef = useRef<{ board: Card[]; deck: Card[]; activeAttributes: AttributeName[] }>({
    board: state.board,
    deck: state.deck,
    activeAttributes: state.activeAttributes,
  });

  useEffect(() => {
    boardDeckRef.current = {
      board: state.board,
      deck: state.deck,
      activeAttributes: state.activeAttributes,
    };
  }, [state.board, state.deck, state.activeAttributes]);

  const clearPendingTimers = useCallback(() => {
    replaceTimersRef.current.forEach(clearTimeout);
    replaceTimersRef.current.clear();
  }, []);

  useEffect(() => clearPendingTimers, [clearPendingTimers]);

  // Gentle lounge continuation of title theme in Free Play
  useEffect(() => {
    if (typeof band?.playScreenMusic === 'function') {
      band.playScreenMusic('freeplay');
    }
    return () => {
      if (typeof band?.releaseScreenMusic === 'function') {
        band.releaseScreenMusic('title');
      } else if (typeof band?.stop === 'function' && band.current === 'title') {
        band.stop();
      }
    };
  }, []);

  const appActive = useAppActive();
  const { spawnParticles, Particles } = useParticles();
  const totalStats = useMemo(() => calculatePlayerTotalStats(state.player), [state.player]);
  const isPlayingBoard = difficulty !== null && dailyResults === null;

  const fighter = useFighterConductor({
    health: totalStats.health,
    maxHealth: totalStats.maxHealth,
    score: state.score,
    targetScore: state.targetScore,
    isActiveRound: isPlayingBoard,
  });

  useEffect(() => {
    if (isPlayingBoard) {
      fighter.triggerEntrance();
    }
  }, [isPlayingBoard]); // eslint-disable-line react-hooks/exhaustive-deps

  // Web keyboard shortcuts on the shared z-priority stack (any SettingsSheet/modal preempts them):
  // H toggles a hint, card-slot keys pick cards, Backspace clears the pick
  const [keyCardSlot, setKeyCardSlot] = useState<{ index: number; seq: number } | null>(null);
  const [clearSelectionTrigger, setClearSelectionTrigger] = useState(0);
  useKeyboardNav({
    enabled: isPlayingBoard,
    priority: KEY_PRIORITY.SCREEN,
    onHint: () => {
      if (hasActiveHint) {
        setClearHintTrigger(t => t + 1);
      } else if ((totalStats.hints ?? 0) > 0 && hintCooldownMs <= 0) {
        setHintTrigger(t => t + 1);
      }
    },
    onClear: () => setClearSelectionTrigger(t => t + 1),
    onCardSlot: index => {
      if (index >= state.board.length) return;
      setKeyCardSlot(prev => ({ index, seq: (prev?.seq ?? 0) + 1 }));
    },
  });

  const startZenEndless = useCallback(
    (chosen: FreePlayDifficulty) => {
      clearPendingTimers();
      dailyRngRef.current = null;
      dailyFinishedRef.current = false;
      const activeAttributes: AttributeName[] = [...ATTRIBUTE_SCALING.difficultyPresets[chosen]];
      const player = initializePlayer('player1', 'Player 1', defaultCharacter);
      const stats = calculatePlayerTotalStats(player);
      const rawDeal = dealBoardAndDeck(activeAttributes, stats.fieldSize, 1);
      const { board, deck } = ensureSolvableBoard(rawDeal.board, rawDeal.deck, activeAttributes);
      boardDeckRef.current = { board, deck, activeAttributes };

      setState(
        createInitialGameState({
          player,
          activeAttributes,
          board,
          deck,
          started: true,
        })
      );
      setSubMode('zen');
      setDifficulty(chosen);
      setDailyResults(null);
      setCopiedShare(false);
      setMistakes(0);
      setSessionStreak(0);
      setSessionBestStreak(0);
      setHasActiveHint(false);
      setHintTrigger(0);
      setClearHintTrigger(0);
      setHintCooldownMs(0);
      const now = Date.now();
      sprintStartRef.current = now;
      setFunRating(null);
      setNotification(null);
      sessionRef.current = {
        fightId: `fp-zen-${now}`,
        startedAt: now,
        difficulty: chosen,
        subMode: 'zen',
      };
    },
    [clearPendingTimers, defaultCharacter]
  );

  const startDailyScoreAttack = useCallback(
    (dateOverride?: string) => {
      clearPendingTimers();
      dailyFinishedRef.current = false;
      const dayKey = normalizeDateKey(dateOverride ?? dailyDateKey);
      const seed = dailySeedFor('freeplay', dayKey);
      const activeAttributes: AttributeName[] = [...ATTRIBUTE_SCALING.difficultyPresets.medium];
      const player = initializePlayer('player1', 'Player 1', defaultCharacter);
      const stats = calculatePlayerTotalStats(player);
      const { board, deck, rng } = dealDeterministicFreePlayBoard(
        activeAttributes,
        stats.fieldSize,
        seed
      );
      dailyRngRef.current = rng;
      boardDeckRef.current = { board, deck, activeAttributes };

      setState(
        createInitialGameState({
          player,
          activeAttributes,
          board,
          deck,
          started: true,
        })
      );
      setSubMode('daily');
      setDifficulty('medium');
      setDailySecondsLeft(FREE_PLAY_DAILY_DURATION_SEC);
      setDailyResults(null);
      setCopiedShare(false);
      setMistakes(0);
      setSessionStreak(0);
      setSessionBestStreak(0);
      setHasActiveHint(false);
      setHintTrigger(0);
      setClearHintTrigger(0);
      setHintCooldownMs(0);
      const now = Date.now();
      sprintStartRef.current = now;
      setFunRating(null);
      setNotification({
        message: `Daily Meadow · ${dayKey} — 3:00 on the clock!`,
        type: 'info',
      });
      sessionRef.current = {
        fightId: `fp-daily-${dayKey}-${now}`,
        startedAt: now,
        difficulty: 'medium',
        subMode: 'daily',
      };
    },
    [clearPendingTimers, dailyDateKey, defaultCharacter]
  );

  // Deep-link launch directly into Daily 3-Min Score Attack (`?mode=freeplay&daily=YYYY-MM-DD`)
  useEffect(() => {
    if (initialSubMode === 'daily') {
      startDailyScoreAttack(dailyDateKey);
    }
    // Only auto-start on initial mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const finalizeDailyRun = useCallback(() => {
    if (dailyFinishedRef.current) return;
    dailyFinishedRef.current = true;
    clearPendingTimers();

    const sets = state.foundCombinations.length;
    const elapsedSec = Math.max(1, FREE_PLAY_DAILY_DURATION_SEC - dailySecondsLeft);
    const evaluation = evaluateFreePlayDaily({
      sets,
      mistakes,
      elapsedSec,
      bestStreak: sessionBestStreak,
    });
    const { records: nextRecords, isNewBest } = FreePlayRecordsStorage.recordDailyRun({
      dateKey: dailyDateKey,
      sets: evaluation.sets,
      setsPerMin: evaluation.setsPerMin,
      mistakes: evaluation.mistakes,
      patternPower: evaluation.patternPower,
      medal: evaluation.medal,
    });
    setRecords(nextRecords);

    const shareCard = formatFreePlayDailyShareCard({
      dateKey: dailyDateKey,
      evaluation,
    });

    if (sessionRef.current) {
      trackFreePlayFight({
        fightId: sessionRef.current.fightId,
        difficulty: 'medium',
        fighter: state.player.character.name,
        weapons: state.player.weapons.map(w => w.id),
        sets,
        mistakes,
        score: evaluation.patternPower,
        durationMs: elapsedSec * 1000,
        funRating,
      });
      sessionRef.current = null;
    }

    playSound('confirm');
    const newly =
      evaluation.sets > 0
        ? WardrobeStorage.unlockAssets(
            evaluateFreePlayWardrobeUnlocks({
              setsMatched: Math.max(evaluation.sets, nextRecords.zen.totalSets),
              completedDaily: true,
            })
          )
        : [];
    if (newly.length > 0) {
      setPendingWardrobeUnlocks({
        assetKeys: newly,
        eyebrow: 'FREE PLAY DAILY REWARD',
      });
    }
    setDailyResults({ evaluation, shareCard, isNewBest });
  }, [
    clearPendingTimers,
    dailyDateKey,
    dailySecondsLeft,
    funRating,
    mistakes,
    sessionBestStreak,
    state.foundCombinations.length,
    state.player.character.name,
    state.player.weapons,
  ]);

  // Battery-guarded 1s countdown clock for Daily 3-Minute Score Attack (also pauses during unlock celebration modal)
  useEffect(() => {
    if (subMode !== 'daily' || dailyResults !== null || !appActive || Boolean(pendingWardrobeUnlocks)) return;
    const unregister = registerInterval('freeplay-daily-clock');
    const id = setInterval(() => {
      setDailySecondsLeft(prev => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [subMode, dailyResults, appActive, pendingWardrobeUnlocks]);

  // Battery-guarded 250ms tick for Free Play's 8s manual hint cooldown (only active while cooling down)
  useEffect(() => {
    if (!hintCoolingDown || !isPlayingBoard || !appActive || Boolean(pendingWardrobeUnlocks)) return;
    const unregister = registerInterval('freeplay-hint-cooldown');
    const id = setInterval(() => {
      setHintCooldownMs(prev => (prev <= 250 ? 0 : prev - 250));
    }, 250);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [hintCoolingDown, isPlayingBoard, appActive, pendingWardrobeUnlocks]);

  useEffect(() => {
    if (subMode === 'daily' && dailyResults === null && dailySecondsLeft <= 0) {
      finalizeDailyRun();
    }
  }, [subMode, dailyResults, dailySecondsLeft, finalizeDailyRun]);

  const handleExit = useCallback(() => {
    clearPendingTimers();
    if (sessionRef.current) {
      const sets = state.foundCombinations.length;
      if (sets + mistakes > 0 || funRating !== null) {
        trackFreePlayFight({
          fightId: sessionRef.current.fightId,
          difficulty: sessionRef.current.difficulty,
          fighter: state.player.character.name,
          weapons: state.player.weapons.map(w => w.id),
          sets,
          mistakes,
          score: state.score,
          durationMs: Math.max(0, Date.now() - sessionRef.current.startedAt),
          funRating,
        });
      }
      sessionRef.current = null;
    }
    onExit();
  }, [
    clearPendingTimers,
    funRating,
    mistakes,
    onExit,
    state.foundCombinations.length,
    state.player.character.name,
    state.player.weapons,
    state.score,
  ]);

  const returnToHub = useCallback(() => {
    clearPendingTimers();
    sessionRef.current = null;
    setDailyResults(null);
    setDifficulty(null);
    setSubMode(null);
    setHintCooldownMs(0);
    setNotification(null);
  }, [clearPendingTimers]);

  useAndroidBackHandler(() => {
    if (pendingWardrobeUnlocks) {
      setPendingWardrobeUnlocks(null);
    } else if (dailyResults) {
      returnToHub();
    } else if (difficulty !== null) {
      handleExit();
    } else {
      onExit();
    }
    return true;
  });

  const replaceMatchedCards = useCallback((cardsToReplace: Card[]) => {
    const activeRng = dailyRngRef.current;
    const { board: currentBoard, deck: currentDeck, activeAttributes } = boardDeckRef.current;
    const remainingDeck = [...currentDeck];
    const replaceIds = new Set(cardsToReplace.map(c => c.id));
    const remainingBoardCards = currentBoard.filter(c => !replaceIds.has(c.id));
    const newCards: Card[] = [];

    for (let i = 0; i < cardsToReplace.length; i++) {
      if (remainingDeck.length === 0) {
        const freshDeck = createDeck(activeAttributes);
        const orderedRefill = activeRng ? activeRng.shuffle(freshDeck) : freshDeck;
        for (const card of orderedRefill) {
          if (
            !remainingDeck.some(c => sameCardAttributes(c, card)) &&
            !remainingBoardCards.some(c => sameCardAttributes(c, card)) &&
            !newCards.some(c => sameCardAttributes(c, card))
          ) {
            remainingDeck.push(card);
          }
        }
      }
      if (remainingDeck.length > 0) {
        if (activeRng) {
          // Deterministic FIFO draw from pre-shuffled Daily deck (outside React updater so StrictMode never double-draws)
          const drawn = remainingDeck.shift()!;
          newCards.push({ ...drawn, selected: false });
        } else {
          const randomIndex = Math.floor(Math.random() * remainingDeck.length);
          newCards.push({ ...remainingDeck[randomIndex], selected: false });
          remainingDeck.splice(randomIndex, 1);
        }
      }
    }

    const dealtCount = newCards.length;
    const updatedBoard = [...currentBoard];
    let nextIdx = 0;
    for (let idx = 0; idx < updatedBoard.length; idx++) {
      if (replaceIds.has(updatedBoard[idx].id) && nextIdx < newCards.length) {
        updatedBoard[idx] = newCards[nextIdx++];
      }
    }

    const ensured = ensureSolvableBoard(updatedBoard, remainingDeck, activeAttributes);
    boardDeckRef.current = { board: ensured.board, deck: ensured.deck, activeAttributes };
    setState(prevState => ({
      ...prevState,
      board: ensured.board,
      deck: ensured.deck,
    }));

    if (dealtCount > 0) {
      playCardDealing(dealtCount, 30);
    }
  }, []);

  const handleMatchStart = useCallback(() => {
    spawnParticles(50, { x: windowWidth / 2, y: 40 }, 'sparkle');
  }, [spawnParticles, windowWidth]);

  const handleValidMatch = useCallback(
    (cards: Card[], rewards: CardReward[], weaponEffects?: WeaponEffectResult) => {
      const now = Date.now();
      const isGraceMatch = rewards.length > 0 && rewards[0].effectType === 'grace';

      let totalPoints = 0;
      let totalHints = 0;
      rewards.forEach(r => {
        totalPoints += r.points || 0;
        totalHints += r.hint || 0;
      });
      if (weaponEffects) {
        totalHints += weaponEffects.bonusHints;
        if (weaponEffects.bonusHints > 0) playSound('gainHint');
      }

      fighter.triggerMatch({ isGraceMatch, isMegaMatch: false, didHeal: false });

      const nextStreak = sessionStreak + 1;
      const nextSessionSets = state.foundCombinations.length + 1;
      setSessionStreak(nextStreak);
      setSessionBestStreak(prev => Math.max(prev, nextStreak));

      if (subMode === 'zen') {
        let tenSetElapsedMs: number | null = null;
        if (nextSessionSets % 10 === 0) {
          tenSetElapsedMs = Math.max(500, now - sprintStartRef.current);
          sprintStartRef.current = now;
        }
        const { records: nextRecords, newFastestTen } = FreePlayRecordsStorage.recordZenSet({
          streak: nextStreak,
          tenSetElapsedMs,
        });
        setRecords(nextRecords);

        const newly = WardrobeStorage.unlockAssets(
          evaluateFreePlayWardrobeUnlocks({
            setsMatched: Math.max(nextSessionSets, nextRecords.zen.totalSets),
            completedDaily: Object.keys(nextRecords.dailyHistory).length > 0,
          })
        );
        if (newly.length > 0) {
          setPendingWardrobeUnlocks({
            assetKeys: newly,
            eyebrow: 'FREE PLAY MILESTONE',
          });
        }

        if (ZEN_MILESTONES.has(nextSessionSets) || (nextSessionSets > 50 && nextSessionSets % 50 === 0)) {
          playSound('confirm');
          const sprintSuffix =
            tenSetElapsedMs !== null
              ? ` · 10-Match Sprint ${formatSprintTime(tenSetElapsedMs)}${newFastestTen ? ' (NEW BEST!)' : ''}`
              : '';
          setNotification({
            message: `${nextSessionSets} Matches Found!${sprintSuffix}`,
            type: 'success',
          });
        } else if (newFastestTen && tenSetElapsedMs !== null) {
          playSound('confirm');
          setNotification({
            message: `New Fastest 10-Match Sprint: ${formatSprintTime(tenSetElapsedMs)}!`,
            type: 'success',
          });
        }
      }

      setState(prevState => {
        const playerTotalStats = calculatePlayerTotalStats(prevState.player);
        return {
          ...prevState,
          score: prevState.score + totalPoints,
          foundCombinations: [...prevState.foundCombinations, cards],
          player: {
            ...prevState.player,
            stats: {
              ...prevState.player.stats,
              hints: Math.min(prevState.player.stats.hints + totalHints, playerTotalStats.maxHints),
            },
          },
        };
      });

      const timer = setTimeout(() => {
        replaceTimersRef.current.delete(timer);
        replaceMatchedCards(cards);
      }, subMode === 'daily' ? 450 : 1500);
      replaceTimersRef.current.add(timer);
    },
    [fighter, replaceMatchedCards, sessionStreak, state.foundCombinations.length, subMode]
  );

  const handleInvalidMatch = useCallback(
    (cardsToReplace: Card[]) => {
      setMistakes(m => m + 1);
      setSessionStreak(0);
      fighter.triggerMistake({ savedByGrace: false });
      setNotification({
        message: explainFreePlayInvalid(cardsToReplace, state.activeAttributes, colorblind),
        type: 'info',
        duration: 3200,
      });
      if (cardsToReplace.length === 3) {
        replaceMatchedCards(cardsToReplace);
      }
    },
    [colorblind, fighter, replaceMatchedCards, state.activeAttributes]
  );

  const handleUseHint = useCallback(() => {
    fighter.triggerHint();
    setHintCooldownMs(DEFAULT_HINT_COOLDOWN_MS);
    setState(prevState => ({
      ...prevState,
      player: {
        ...prevState.player,
        stats: {
          ...prevState.player.stats,
          hints: Math.max(0, prevState.player.stats.hints - 1),
        },
      },
    }));
  }, [fighter]);

  const handleCopyDailyShare = useCallback(async () => {
    if (!dailyResults) return;
    const copied = await copyToClipboard(dailyResults.shareCard);
    if (copied) {
      triggerHaptic('light');
      playSound('click');
      setCopiedShare(true);
    } else {
      setCopiedShare(false);
      setNotification({ message: 'Unable to copy share card on this device.', type: 'warning' });
    }
  }, [dailyResults]);

  // ── 1. Launch Hub (1-Tap Zen DifficultySelection + Daily 3-Min Score Attack Dock) ──
  if (difficulty === null) {
    const todayEntry = records.dailyHistory[dailyDateKey];
    const hasZenStats = records.zen.totalSets > 0;

    return (
      <View
        style={[
          styles.container,
          { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
        ]}
      >
        <View style={styles.hubFlex}>
          <DifficultySelection onStart={startZenEndless} onExitGame={onExit} />
        </View>

        <View
          style={[styles.dailyDock, { paddingBottom: Math.max(12, insets.bottom + 8) }]}
          testID="freeplay-mode-dock"
        >
          <PaperTextureLayer tone="cream" opacity={0.55} />
          <View pointerEvents="none" style={styles.dailyDockStitch} />
          {hasZenStats && (
            <View style={styles.zenBestsRow} testID="freeplay-zen-bests">
              <Text style={styles.zenBestText} numberOfLines={1}>
                Best Streak {records.zen.bestStreak}
                {records.zen.totalSets >= 10 && records.zen.fastestTenSetMs !== null
                  ? ` · 10-Match ${formatSprintTime(records.zen.fastestTenSetMs)}`
                  : ''}
                {' · '}
                {records.zen.totalSets} Total
              </Text>
            </View>
          )}

          <Pressable
            testID="freeplay-daily-launch"
            accessibilityRole="button"
            accessibilityLabel={`Start Daily 3-Minute Score Attack for ${dailyDateKey}`}
            onPress={() => {
              triggerHaptic('light');
              playSound('click');
              startDailyScoreAttack(dailyDateKey);
            }}
            style={({ pressed }) => [
              styles.dailyPressable,
              pressed && styles.pressed,
              WEB_POINTER,
            ]}
          >
            <View style={[styles.dailySurface, styles.nb3DailyPlate]}>
              <NineSlicePlate
                source={NB3_HUB_ASSETS.pillTeal}
                slice={NB3_HUB_SLICES.pillTeal.slice}
                edgeWidth={{ top: 10, right: 14, bottom: 12, left: 14 }}
              />
              <View style={styles.dailyCardContent}>
                <View style={styles.dailyIconBox}>
                  <Icon name="lorc/stopwatch" size={20} color={PAPER.cream} noShadow />
                </View>
                <View style={styles.dailyTextWrap}>
                  <Text style={styles.dailyTitle} numberOfLines={1}>
                    Daily 3-Min
                  </Text>
                  <Text style={styles.dailySub} numberOfLines={1}>
                    {todayEntry
                      ? `Best ${todayEntry.bestSets} (${todayEntry.bestSetsPerMin}/m) · ${records.dailyStreak}d streak`
                      : `${dailyDateKey} · Same deck daily`}
                  </Text>
                </View>
                <View style={styles.dailyPlayBtn}>
                  <NineSlicePlate
                    source={NB3_HUB_ASSETS.pillGold}
                    slice={NB3_HUB_SLICES.pillGold.slice}
                    edgeWidth={{ top: 7, right: 11, bottom: 8, left: 11 }}
                  />
                  <Text style={styles.dailyPlayBtnText}>3:00 ▶</Text>
                </View>
              </View>
            </View>
          </Pressable>
        </View>
      </View>
    );
  }

  // ── 2. Daily 3-Minute Score Attack Results Screen ──
  if (subMode === 'daily' && dailyResults) {
    const { evaluation, shareCard, isNewBest } = dailyResults;
    const medalRibbonTone: PaperRibbonTone =
      evaluation.medal === 'starfall'
        ? 'purple'
        : evaluation.medal === 'gold'
          ? 'gold'
          : evaluation.medal === 'silver'
            ? 'navy'
            : evaluation.medal === 'bronze'
              ? 'terracotta'
              : 'teal';
    return (
      <View
        style={[
          styles.container,
          { paddingTop: insets.top, paddingLeft: insets.left, paddingRight: insets.right },
        ]}
        testID="freeplay-daily-results"
      >
        <PaperTextureLayer tone="cream" opacity={0.78} />
        {notification && (
          <Notification
            message={notification.message}
            type={notification.type}
            duration={notification.duration}
            onClose={() => setNotification(null)}
          />
        )}
        <ScallopedHeader
          tone="teal"
          eyebrow={`DAILY MEADOW · ${dailyDateKey}`}
          title="Daily Results"
          style={styles.resultsHeader}
          leftSlot={
            <TouchableOpacity
              testID="freeplay-daily-back"
              onPress={returnToHub}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
              style={styles.resultsBackBtn}
              accessibilityRole="button"
              accessibilityLabel="Back to Free Play hub"
            >
              <View pointerEvents="none" accessibilityLabel="icon-ui/back-arrow" style={{ width: 20, height: 20 }}>
                <Image
                  source={NB3_ASSETS.mapIconBack}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={{ width: '100%', height: '100%' }}
                />
              </View>
              <Text style={styles.resultsBackText}>Hub</Text>
            </TouchableOpacity>
          }
        />

        <ScrollView
          style={styles.resultsScroll}
          contentContainerStyle={[
            styles.resultsBody,
            { paddingBottom: Math.max(24, insets.bottom + 16) },
          ]}
        >
          <View style={styles.medalHeroHost}>
            <WashiTape variant="gold" angle={-3} width={66} height={15} style={styles.medalTape} />
            <View style={[styles.medalHeroSurface, styles.nb3ResultPlate]}>
              <NineSlicePlate
                source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
                slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
                edgeWidth={{ top: 18, right: 18, bottom: 20, left: 18 }}
              />
              <View style={styles.medalHeroContent}>
                <Text style={styles.medalEmoji}>{evaluation.medalEmoji}</Text>
                <PaperRibbon
                  tone={medalRibbonTone}
                  size="sm"
                  stitched
                  label={`${evaluation.medalLabel.toUpperCase()} MEDAL${isNewBest ? ' · NEW BEST!' : ''}`}
                  style={styles.medalRibbon}
                  textStyle={styles.medalPillText}
                />
                <Text style={styles.resultsBigSets}>
                  {evaluation.sets} {evaluation.sets === 1 ? 'Match' : 'Matches'} Found
                </Text>
                <Text style={styles.resultsPace}>
                  {evaluation.setsPerMin} Matches/min · {evaluation.mistakes}{' '}
                  {evaluation.mistakes === 1 ? 'Mistake' : 'Mistakes'} · Best Streak {evaluation.bestStreak}
                </Text>
                <Text testID="freeplay-daily-time-left" style={styles.resultsTimeLeft}>
                  Timer: {formatRemainingTimeLeft(dailySecondsLeft)}
                </Text>
                {evaluation.nextMedalLabel && (
                  <Text style={styles.nextMedalHint}>
                    {evaluation.setsToNextMedal} more {evaluation.setsToNextMedal === 1 ? 'Match' : 'Matches'} to reach{' '}
                    {evaluation.nextMedalLabel}!
                  </Text>
                )}
              </View>
            </View>
          </View>

          {/* GSP-Style Positive Percentile Framing Card */}
          <PaperSurface
            testID="freeplay-daily-power"
            tone="navy"
            stitched
            elevation="md"
            radius={14}
            style={styles.powerCardSurface}
            contentStyle={styles.powerCardContent}
          >
            <Text style={styles.powerEyebrow}>{evaluation.tierName.toUpperCase()}</Text>
            <Text style={styles.powerValue}>
              Pattern Power {evaluation.patternPower.toLocaleString('en-US')}
            </Text>
            <Text style={styles.powerPercentile}>
              Sharper than {evaluation.percentile}% of challengers
            </Text>
            <View style={styles.percentileTrack}>
              <View style={[styles.percentileFill, { width: `${evaluation.percentile}%` }]} />
            </View>
          </PaperSurface>

          {/* Spoiler-Free Share Card */}
          <PaperSurface
            testID="freeplay-daily-share-card"
            tone="cream"
            centerCrease
            stitched
            elevation="sm"
            radius={14}
            style={styles.shareBoxSurface}
            contentStyle={styles.shareBoxContent}
          >
            <Text style={styles.shareLabel}>SPOILER-FREE SHARE CARD</Text>
            <Text style={styles.sharePreview}>{shareCard}</Text>
            <StitchedButton
              testID="freeplay-daily-copy-share"
              onPress={handleCopyDailyShare}
              variant={copiedShare ? 'teal' : 'gold'}
              size="md"
              fullWidth
              icon="lorc/scroll-unfurled"
              label={copiedShare ? 'Copied Share Card ✓' : 'Copy Share Card'}
              accessibilityLabel="Copy Daily Meadow share card"
            />
          </PaperSurface>

          <View style={styles.resultsActions}>
            <StitchedButton
              testID="freeplay-daily-replay"
              onPress={() => startDailyScoreAttack(dailyDateKey)}
              variant="gold"
              size="md"
              fullWidth
              label="Replay Today's Cards"
              textStyle={styles.primaryActionText}
            />
            <StitchedButton
              testID="freeplay-daily-to-zen"
              onPress={returnToHub}
              variant="cream"
              size="md"
              fullWidth
              label="Switch to Relaxed Free Play"
              textStyle={styles.secondaryActionText}
            />
            <TouchableOpacity
              testID="freeplay-daily-exit-menu"
              onPress={onExit}
              style={styles.ghostActionBtn}
              accessibilityRole="button"
            >
              <Text style={styles.ghostActionText}>Return to Main Menu</Text>
            </TouchableOpacity>
          </View>
        </ScrollView>
        <WardrobeUnlockModal
          visible={Boolean(pendingWardrobeUnlocks)}
          assetKeys={pendingWardrobeUnlocks?.assetKeys ?? []}
          character={defaultCharacter}
          eyebrow={pendingWardrobeUnlocks?.eyebrow}
          onClose={() => setPendingWardrobeUnlocks(null)}
        />
      </View>
    );
  }

  // ── 3. Live Board (Zen Endless or Daily 3-Min Score Attack) ──
  const liveDailyEval =
    subMode === 'daily'
      ? evaluateFreePlayDaily({
          sets: state.foundCombinations.length,
          mistakes,
          elapsedSec: Math.max(1, FREE_PLAY_DAILY_DURATION_SEC - dailySecondsLeft),
          bestStreak: sessionBestStreak,
        })
      : null;

  return (
    <View
      nativeID="free-play-screen"
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
          paddingBottom: insets.bottom,
        },
      ]}
      testID="free-play-screen"
    >
      <PaperTextureLayer tone="cream" opacity={0.72} />
      {notification && (
        <Notification
          message={notification.message}
          type={notification.type}
          duration={notification.duration}
          onClose={() => setNotification(null)}
        />
      )}

      <FreePlayHeader
        character={state.player.character}
        playerStats={totalStats}
        fighterMood={fighter.mood}
        fighterReaction={fighter.reaction}
        fighterStreak={fighter.streak}
        hasActiveHint={hasActiveHint}
        hintCooldownMs={hintCooldownMs}
        onHintPress={() => {
          if (hintCooldownMs <= 0) setHintTrigger(t => t + 1);
        }}
        onClearHint={() => setClearHintTrigger(t => t + 1)}
        matchCount={state.foundCombinations.length}
        streak={subMode === 'zen' ? sessionStreak : undefined}
        statsTestID={subMode === 'zen' ? 'freeplay-zen-strip' : undefined}
        onExit={handleExit}
        funRating={funRating}
        onRateFun={setFunRating}
      />

      {subMode === 'daily' && liveDailyEval && (
        <View style={styles.dailyHudBar} testID="freeplay-daily-hud">
          <View pointerEvents="none" style={styles.dailyHudStitch} />
          <View
            style={[
              styles.timerPill,
              dailySecondsLeft <= 30 && styles.timerPillWarn,
              dailySecondsLeft <= 10 && styles.timerPillUrgent,
            ]}
          >
            <Icon name="lorc/stopwatch" size={14} color={PAPER.cream} noShadow />
            <Text style={styles.timerText} testID="freeplay-daily-timer">
              {formatClock(dailySecondsLeft)}
            </Text>
          </View>
          <Text style={styles.hudChip} numberOfLines={1}>
            {liveDailyEval.medalEmoji} {liveDailyEval.medalLabel}
          </Text>
          <Text style={styles.hudChip} numberOfLines={1}>{liveDailyEval.setsPerMin}/min</Text>
          <TouchableOpacity
            testID="freeplay-daily-finish-now"
            onPress={finalizeDailyRun}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={styles.finishNowBtn}
            accessibilityRole="button"
            accessibilityLabel="Finish Daily Score Attack early"
          >
            <Text style={styles.finishNowText}>Finish</Text>
          </TouchableOpacity>
        </View>
      )}

      <View style={styles.boardContainer}>
        <GameBoard
          cards={state.board}
          onMatch={handleValidMatch}
          onMatchStart={handleMatchStart}
          onInvalidSelection={handleInvalidMatch}
          playerStats={totalStats}
          weapons={state.player.weapons}
          isPlayerTurn={true}
          activeAttributes={state.activeAttributes}
          onSelectedCountChange={fighter.setSelectedCount}
          onBoardIdleChange={fighter.setIsBoardIdle}
          onHintStateChange={setHasActiveHint}
          onUseHint={handleUseHint}
          triggerHint={hintTrigger > 0 ? hintTrigger : undefined}
          triggerClearHint={clearHintTrigger > 0 ? clearHintTrigger : undefined}
          isPaused={!appActive || Boolean(pendingWardrobeUnlocks)}
          autoPlayer={autoPlayer}
          connections={state.connections}
          triggerCardSlot={keyCardSlot}
          triggerClearSelection={clearSelectionTrigger}
        />
      </View>

      <Particles />
      <WardrobeUnlockModal
        visible={Boolean(pendingWardrobeUnlocks)}
        assetKeys={pendingWardrobeUnlocks?.assetKeys ?? []}
        character={defaultCharacter}
        eyebrow={pendingWardrobeUnlocks?.eyebrow}
        onClose={() => setPendingWardrobeUnlocks(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  nb3DailyPlate: {
    position: 'relative',
    borderRadius: 14,
    backgroundColor: 'transparent',
    borderBottomWidth: 0,
    ...PAPER_SHADOW.md,
  },
  nb3ResultPlate: {
    position: 'relative',
    borderRadius: 16,
    ...PAPER_SHADOW.md,
  },
  container: {
    flex: 1,
    position: 'relative',
    backgroundColor: PAPER.creamDeep,
  },
  hubFlex: {
    flex: 1,
    minHeight: 0,
  },
  dailyDock: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.5,
    borderTopColor: PAPER.kraftDark,
    paddingHorizontal: 16,
    paddingTop: 11,
    gap: 8,
    alignItems: 'center',
    overflow: 'hidden',
  },
  dailyDockStitch: {
    position: 'absolute',
    top: 3,
    left: 6,
    right: 6,
    height: 0,
    borderTopWidth: 1.1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  zenBestsRow: {
    width: '100%',
    maxWidth: 540,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: PAPER.creamDeep,
    borderWidth: 1,
    borderColor: PAPER.kraft,
    zIndex: 2,
  },
  zenBestText: {
    fontSize: 11,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  dailyPressable: {
    width: '100%',
    maxWidth: 540,
    zIndex: 2,
  },
  dailySurface: {
    width: '100%',
  },
  dailyCardContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  pressed: {
    transform: [{ scale: 0.98 }],
    opacity: 0.92,
  },
  dailyIconBox: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(251, 246, 234, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 246, 234, 0.34)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  dailyTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  dailyTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: '#FFFFFF',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  dailySub: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: '#E4F4F0',
  },
  dailyPlayBtn: {
    position: 'relative',
    backgroundColor: 'transparent',
    paddingHorizontal: 13,
    paddingVertical: 8,
    flexShrink: 0,
  },
  dailyPlayBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 79, 14, 0.48)',
  },
  dailyPlayBtnText: {
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  dailyHudBar: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 8,
    backgroundColor: '#FAF1D6',
    borderBottomWidth: 1.5,
    borderBottomColor: PAPER.kraftDark,
    paddingHorizontal: 10,
    paddingVertical: 6,
    zIndex: 2,
  },
  dailyHudStitch: {
    position: 'absolute',
    left: 6,
    right: 6,
    bottom: 2,
    height: 0,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  timerPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.teal,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    flexShrink: 0,
  },
  timerPillWarn: {
    backgroundColor: PAPER.terracotta,
    borderColor: '#8E350E',
  },
  timerPillUrgent: {
    backgroundColor: PAPER.crimson,
    borderColor: PAPER.crimsonDark,
  },
  timerText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  hudChip: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  finishNowBtn: {
    marginLeft: 'auto',
    backgroundColor: PAPER.cream,
    borderRadius: 8,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 4,
    flexShrink: 0,
  },
  finishNowText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  boardContainer: {
    flex: 1,
    minHeight: 0,
    zIndex: 1,
  },
  resultsHeader: {
    zIndex: 6,
  },
  resultsBackBtn: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    paddingHorizontal: 10,
    paddingVertical: 6,
    ...PAPER_SHADOW.sm,
  },
  resultsBackStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.stitchDark,
  },
  resultsBackText: {
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    fontSize: 11.5,
    fontWeight: '800',
    textTransform: 'uppercase',
  },
  resultsScroll: {
    flex: 1,
    zIndex: 1,
  },
  resultsBody: {
    padding: 16,
    gap: 14,
    maxWidth: 500,
    width: '100%',
    alignSelf: 'center',
  },
  medalHeroHost: {
    position: 'relative',
    paddingTop: 7,
  },
  medalTape: {
    position: 'absolute',
    top: 0,
    alignSelf: 'center',
    zIndex: 12,
  },
  medalHeroSurface: {
    width: '100%',
  },
  medalHeroContent: {
    padding: 18,
    paddingTop: 20,
    alignItems: 'center',
    gap: 7,
  },
  medalEmoji: {
    fontSize: 42,
  },
  medalRibbon: {
    alignSelf: 'center',
    maxWidth: '100%',
  },
  medalPillText: {
    fontSize: 11,
    letterSpacing: 0.9,
  },
  resultsBigSets: {
    fontFamily: DISPLAY_FONT,
    fontSize: 28,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
  },
  resultsPace: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
    flexShrink: 1,
  },
  resultsTimeLeft: {
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.teal,
    fontFamily: MONO_FONT,
    marginTop: 2,
  },
  nextMedalHint: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.teal,
    marginTop: 2,
    textAlign: 'center',
  },
  powerCardSurface: {
    width: '100%',
  },
  powerCardContent: {
    padding: 15,
    gap: 5,
    alignItems: 'center',
  },
  powerEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.6,
    color: PAPER.goldLight,
  },
  powerValue: {
    fontSize: 21,
    fontWeight: '900',
    color: PAPER.cream,
    fontFamily: MONO_FONT,
    textAlign: 'center',
  },
  powerPercentile: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: '#A7E8DC',
    textAlign: 'center',
  },
  percentileTrack: {
    width: '100%',
    height: 9,
    borderRadius: 999,
    backgroundColor: 'rgba(251, 246, 234, 0.16)',
    borderWidth: 1,
    borderColor: 'rgba(251, 246, 234, 0.2)',
    overflow: 'hidden',
    marginTop: 4,
  },
  percentileFill: {
    height: '100%',
    backgroundColor: PAPER.gold,
    borderRadius: 999,
  },
  shareBoxSurface: {
    width: '100%',
  },
  shareBoxContent: {
    padding: 13,
    gap: 9,
  },
  shareLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: PAPER.inkMuted,
  },
  sharePreview: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    padding: 10,
    fontSize: 11.5,
    lineHeight: 17,
    color: PAPER.ink,
    fontFamily: MONO_FONT,
  },
  resultsActions: {
    gap: 9,
  },
  primaryActionText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 14.5,
    fontWeight: '900',
    color: PAPER.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.7,
  },
  secondaryActionText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 13.5,
    fontWeight: '800',
    color: PAPER.ink,
    letterSpacing: 0.4,
  },
  ghostActionBtn: {
    minHeight: 44,
    paddingVertical: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ghostActionText: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
});

export default FreePlayMode;
