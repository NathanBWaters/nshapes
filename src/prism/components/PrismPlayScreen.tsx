import React, { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { PaperTextureLayer, PaperTitle, StitchedButton } from '@/components/papercraft';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BOSS_BLIND_BY_ID } from '../data/blinds';
import { isCardWild } from '../data/cards';
import { SPELL_BY_ID } from '../data/spells';
import {
  castSpell,
  clearSelection,
  discardSelected,
  playSelectedSet,
  previewSelection,
  reorderCharm,
  sellCharm,
  toggleCard,
} from '../engine/run';
import type { PrismColor, PrismNumber, PrismRun, PrismShape } from '../types';
import PrismCardTile from './PrismCardTile';
import PrismDeckModal from './PrismDeckModal';
import PrismJokerBelt from './PrismJokerBelt';
import PrismScoreBanner from './PrismScoreBanner';
import PrismSpellPocket from './PrismSpellPocket';
import { PRISM_THEME, formatScore, playPrismSfx } from './prismTheme';

export interface PrismPlayScreenProps {
  run: PrismRun;
  blueprintAssist: boolean;
  colorblind: boolean;
  audioState: 'all' | 'sfx' | 'music' | 'muted';
  onToggleBlueprint: () => void;
  onToggleColorblind: () => void;
  onCycleAudio: () => void;
  onDispatch: (nextRun: PrismRun) => void;
  onOpenPauseMenu: () => void;
  /** Disable board keyboard shortcuts (e.g. while Pause Modal is open). */
  shortcutsDisabled?: boolean;
  /** Called when pressing Escape while Pause Modal is open. */
  onClosePauseMenu?: () => void;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const DESKTOP_HOTKEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0', '-', '='] as const;

const KEY_TO_BOARD_INDEX: Record<string, number> = {
  '1': 0,
  '2': 1,
  '3': 2,
  '4': 3,
  '5': 4,
  '6': 5,
  '7': 6,
  '8': 7,
  '9': 8,
  '0': 9,
  '-': 10,
  '=': 11,
};

const AUDIO_LABELS: Record<'all' | 'sfx' | 'music' | 'muted', string> = {
  all: 'All',
  sfx: 'SFX',
  music: 'Music',
  muted: 'Off',
};

const PrismPlayScreen: React.FC<PrismPlayScreenProps> = ({
  run,
  blueprintAssist,
  colorblind,
  audioState,
  onToggleBlueprint,
  onToggleColorblind,
  onCycleAudio,
  onDispatch,
  onOpenPauseMenu,
  shortcutsDisabled = false,
  onClosePauseMenu,
}) => {
  const { width, height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const isLandscape = width > height;
  const isSplitLayout = width >= 900 || (isLandscape && width >= 560);
  const isShortLandscape = isSplitLayout && height < 560;
  const isTallDesktop = width >= 900 && height >= 560;
  const usableWidth = Math.max(320, width - insets.left - insets.right);
  const leftRailWidth = isTallDesktop
    ? 320
    : Math.min(288, Math.max(216, Math.round(usableWidth * 0.39)));

  const [deckModalTab, setDeckModalTab] = useState<'deck' | 'hands' | null>(null);
  const [activeSpellIndex, setActiveSpellIndex] = useState<number | null>(null);
  const [pendingSpellCardId, setPendingSpellCardId] = useState<string | null>(null);
  const [dismissedToastRun, setDismissedToastRun] = useState<PrismRun | null>(null);

  // Clear spell targeting if spell slot vanished or board changed out from under it
  const safeSpellIndex =
    activeSpellIndex !== null && activeSpellIndex >= 0 && activeSpellIndex < run.spells.length
      ? activeSpellIndex
      : null;

  const activeOwnedSpell = safeSpellIndex !== null ? run.spells[safeSpellIndex] : null;
  const activeSpellDef = activeOwnedSpell ? SPELL_BY_ID[activeOwnedSpell.spellId] : null;

  const pendingTargetCard = useMemo(() => {
    if (!pendingSpellCardId || !activeSpellDef?.supportsValueChoice) return null;
    return run.board.find(c => c.id === pendingSpellCardId) ?? null;
  }, [pendingSpellCardId, activeSpellDef, run.board]);

  const preview = useMemo(() => previewSelection(run), [run]);

  const bossDef = run.activeBossId ? BOSS_BLIND_BY_ID[run.activeBossId] : null;
  const debuffedColor = bossDef?.debuffedColor ?? null;
  const disabledCharmIndex = run.activeBossId === 'the_eclipse' ? 0 : null;

  const magnetMarkedIds = useMemo(() => {
    const ids = new Set<string>();
    run.charms.forEach((c, idx) => {
      if (disabledCharmIndex === idx) return;
      if (c.charmId === 'magnet' && c.state.magnetCardId) {
        ids.add(c.state.magnetCardId);
      }
    });
    return ids;
  }, [run.charms, disabledCharmIndex]);

  const hasActiveMirrorShard = useMemo(
    () =>
      run.charms.some(
        (c, idx) => c.charmId === 'mirror-shard' && disabledCharmIndex !== idx
      ),
    [run.charms, disabledCharmIndex]
  );

  const mirrorSlotSet = useMemo(
    () => new Set(hasActiveMirrorShard ? run.lastSetIndices : []),
    [hasActiveMirrorShard, run.lastSetIndices]
  );

  const blueprintMatchSet = useMemo(() => {
    if (!blueprintAssist || preview.selectedCount !== 2 || !preview.blueprintNeed) {
      return new Set<number>();
    }
    return new Set(preview.blueprintNeed.matchingBoardIndices);
  }, [blueprintAssist, preview]);

  const selectedSet = useMemo(() => new Set(run.selectedIndices), [run.selectedIndices]);

  const triggeredCharmIds = useMemo(() => {
    if (preview.isValidSet) return preview.triggeredCharmIds;
    if (run.selectedIndices.length === 0 && run.lastScoreBreakdown) {
      return run.lastScoreBreakdown.triggeredCharmIds;
    }
    return [];
  }, [preview.isValidSet, preview.triggeredCharmIds, run.selectedIndices.length, run.lastScoreBreakdown]);

  const cancelSpellMode = useCallback(() => {
    setActiveSpellIndex(null);
    setPendingSpellCardId(null);
  }, []);

  const handleSelectSpell = useCallback((spellIdx: number) => {
    setActiveSpellIndex(spellIdx);
    setPendingSpellCardId(null);
  }, []);

  const handleChooseSpellValue = useCallback(
    (value: PrismColor | PrismShape | PrismNumber) => {
      if (safeSpellIndex === null || !pendingSpellCardId) return;
      const next = castSpell(run, safeSpellIndex, pendingSpellCardId, value);
      const succeeded = next.stats.spellsUsed > run.stats.spellsUsed;
      playPrismSfx(succeeded ? 'spell' : 'invalid');
      if (succeeded) {
        setActiveSpellIndex(null);
        setPendingSpellCardId(null);
      }
      onDispatch(next);
    },
    [run, safeSpellIndex, pendingSpellCardId, onDispatch]
  );

  const runRef = useRef(run);
  runRef.current = run;
  const safeSpellIndexRef = useRef(safeSpellIndex);
  safeSpellIndexRef.current = safeSpellIndex;
  const activeSpellDefRef = useRef(activeSpellDef);
  activeSpellDefRef.current = activeSpellDef;

  const handleCardPress = useCallback(
    (boardIdx: number) => {
      const curRun = runRef.current;
      const curSpellIdx = safeSpellIndexRef.current;
      const curSpellDef = activeSpellDefRef.current;
      const card = curRun.board[boardIdx];
      if (!card) return;

      // Spell targeting mode intercepts board card clicks cleanly
      if (curSpellIdx !== null && curSpellDef) {
        if (curSpellDef.supportsValueChoice) {
          playPrismSfx('select');
          setPendingSpellCardId(card.id);
          return;
        }
        const next = castSpell(curRun, curSpellIdx, card.id);
        const succeeded = next.stats.spellsUsed > curRun.stats.spellsUsed;
        playPrismSfx(succeeded ? 'spell' : 'invalid');
        if (succeeded) {
          setActiveSpellIndex(null);
          setPendingSpellCardId(null);
        }
        onDispatch(next);
        return;
      }

      const alreadySelected = curRun.selectedIndices.includes(boardIdx);
      if (!alreadySelected && curRun.selectedIndices.length >= 3) {
        playPrismSfx('invalid');
        return;
      }

      const next = toggleCard(curRun, boardIdx);
      playPrismSfx(alreadySelected ? 'deselect' : 'select');
      onDispatch(next);
    },
    [onDispatch]
  );

  const handlePlaySet = useCallback(() => {
    if (run.selectedIndices.length !== 3) {
      playPrismSfx('invalid');
      return;
    }
    if (!preview.isValidSet) {
      playPrismSfx('invalid');
      const next = playSelectedSet(run);
      onDispatch(next);
      return;
    }
    cancelSpellMode();
    const big = preview.wouldClearBlind || preview.estimatedTotal >= 1000;
    playPrismSfx(big ? 'big_hit' : 'play');
    const next = playSelectedSet(run);
    onDispatch(next);
  }, [run, preview, cancelSpellMode, onDispatch]);

  const handleDiscard = useCallback(() => {
    if (run.discardsLeft <= 0 || run.selectedIndices.length === 0 || run.selectedIndices.length > 3) {
      playPrismSfx('invalid');
      return;
    }
    cancelSpellMode();
    playPrismSfx('discard');
    const next = discardSelected(run);
    onDispatch(next);
  }, [run, cancelSpellMode, onDispatch]);

  const handleClear = useCallback(() => {
    if (safeSpellIndex !== null) {
      cancelSpellMode();
      playPrismSfx('click');
      return;
    }
    if (run.selectedIndices.length === 0) return;
    playPrismSfx('deselect');
    onDispatch(clearSelection(run));
  }, [run, safeSpellIndex, cancelSpellMode, onDispatch]);

  const handleReorderCharm = useCallback(
    (fromIndex: number, toIndex: number) => {
      onDispatch(reorderCharm(run, fromIndex, toIndex));
    },
    [run, onDispatch]
  );

  const handleSellCharm = useCallback(
    (index: number) => {
      onDispatch(sellCharm(run, index));
    },
    [run, onDispatch]
  );

  // Desktop web keyboard controls (cleaned up on unmount)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return undefined;

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      if (e.key === 'Escape') {
        e.preventDefault();
        if (shortcutsDisabled) {
          onClosePauseMenu?.();
        } else if (safeSpellIndex !== null) {
          cancelSpellMode();
        } else if (deckModalTab !== null) {
          setDeckModalTab(null);
        } else {
          onOpenPauseMenu();
        }
        return;
      }

      // Ignore all board shortcuts while Pause Modal or Deck/Hands Modal is open
      if (shortcutsDisabled || deckModalTab !== null) return;

      const boardIdx = KEY_TO_BOARD_INDEX[e.key];
      if (boardIdx !== undefined && boardIdx < run.board.length) {
        e.preventDefault();
        handleCardPress(boardIdx);
        return;
      }

      if (e.key === 'Enter' || e.key === ' ') {
        if (safeSpellIndex === null && preview.isValidSet) {
          e.preventDefault();
          handlePlaySet();
        }
        return;
      }

      if (e.key === 'd' || e.key === 'D') {
        if (run.discardsLeft > 0 && run.selectedIndices.length > 0) {
          e.preventDefault();
          handleDiscard();
        }
        return;
      }

      if (e.key === 'c' || e.key === 'C') {
        e.preventDefault();
        handleClear();
        return;
      }

      if (e.key === 'h' || e.key === 'H') {
        e.preventDefault();
        onToggleBlueprint();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    shortcutsDisabled,
    onClosePauseMenu,
    safeSpellIndex,
    deckModalTab,
    run.board.length,
    run.discardsLeft,
    run.selectedIndices.length,
    preview.isValidSet,
    cancelSpellMode,
    handleCardPress,
    handlePlaySet,
    handleDiscard,
    handleClear,
    onToggleBlueprint,
    onOpenPauseMenu,
  ]);

  const isInteractive = run.phase === 'playing';
  const canPlay = isInteractive && preview.isValidSet;
  const canDiscard =
    isInteractive &&
    run.discardsLeft > 0 &&
    run.selectedIndices.length > 0 &&
    run.selectedIndices.length <= 3;
  const canClear = isInteractive && (run.selectedIndices.length > 0 || safeSpellIndex !== null);

  const visibleToast =
    run.lastToast && dismissedToastRun !== run ? run.lastToast : null;

  const cols = Math.max(1, run.boardCols || 3);
  const rows: number[][] = [];
  for (let i = 0; i < run.board.length; i += cols) {
    const row: number[] = [];
    for (let c = 0; c < cols && i + c < run.board.length; c++) {
      row.push(i + c);
    }
    rows.push(row);
  }

  const webCursor = Platform.OS === 'web' ? ({ cursor: 'pointer' } as const) : undefined;
  const showDesktopHotkeys = Platform.OS === 'web' && width >= 900;
  const cardCompact = isShortLandscape && (height < 405 || rows.length >= 4);
  const cardDense = !cardCompact && (isShortLandscape || (!isTallDesktop && rows.length >= 4 && height < 760));

  // Generously size 3×3 portrait cards so the board owns >= 60% of the evening felt canvas
  // without clipping on 375×667 or 320×568.
  const isTallPortrait = !isSplitLayout && height >= 760;
  const isMediumPortrait = !isSplitLayout && height >= 640 && height < 760;
  const portraitCardMinHeight = !isSplitLayout
    ? rows.length <= 3
      ? isTallPortrait
        ? 132
        : isMediumPortrait
          ? 100
          : undefined
      : isTallPortrait
        ? 92
        : undefined
    : undefined;
  const spaciousShapes = isTallPortrait && rows.length <= 3 && width >= 360;

  const renderHeaderToggles = (compactHeader: boolean, spreadRow = false) => (
    <View
      style={[
        styles.togglesRow,
        compactHeader && !spreadRow && styles.togglesRowCompact,
        spreadRow && styles.togglesRowSpread,
      ]}
    >
      <TouchableOpacity
        testID="prism-toggle-blueprint"
        accessibilityRole="button"
        accessibilityLabel={`Match Helper ${blueprintAssist ? 'on' : 'off'}`}
        hitSlop={4}
        onPress={onToggleBlueprint}
        style={[
          styles.headerToggleBtn,
          compactHeader && styles.headerToggleBtnMobile,
          spreadRow && styles.headerToggleBtnSpread,
          blueprintAssist && styles.headerToggleBtnActive,
          webCursor,
        ]}
      >
        <Icon
          name="lorc/light-bulb"
          size={compactHeader ? 12 : 14}
          color={blueprintAssist ? PRISM_THEME.gold : PRISM_THEME.textMuted}
          noShadow
        />
        <Text
          style={[
            styles.headerToggleText,
            compactHeader && styles.headerToggleTextCompact,
            blueprintAssist && styles.headerToggleTextActive,
          ]}
          numberOfLines={1}
        >
          Helper
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        testID="prism-toggle-colorblind"
        accessibilityRole="button"
        accessibilityLabel={`Colorblind mode ${colorblind ? 'on' : 'off'}`}
        hitSlop={4}
        onPress={onToggleColorblind}
        style={[
          styles.headerToggleBtn,
          compactHeader && styles.headerToggleBtnMobile,
          spreadRow && styles.headerToggleBtnSpread,
          colorblind && styles.headerToggleBtnActive,
          webCursor,
        ]}
      >
        <Icon
          name="lorc/third-eye"
          size={compactHeader ? 12 : 14}
          color={colorblind ? PRISM_THEME.gold : PRISM_THEME.textMuted}
          noShadow
        />
        <Text
          style={[
            styles.headerToggleText,
            compactHeader && styles.headerToggleTextCompact,
            colorblind && styles.headerToggleTextActive,
          ]}
          numberOfLines={1}
        >
          Color
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        testID="prism-toggle-audio"
        accessibilityRole="button"
        accessibilityLabel={`Audio ${audioState}`}
        hitSlop={4}
        onPress={onCycleAudio}
        style={[
          styles.headerToggleBtn,
          compactHeader && styles.headerToggleBtnMobile,
          spreadRow && styles.headerToggleBtnSpread,
          webCursor,
        ]}
      >
        <Icon
          name="delapouite/sound-on"
          size={compactHeader ? 12 : 14}
          color={audioState === 'muted' ? PRISM_THEME.textMuted : PRISM_THEME.gold}
          noShadow
        />
        <Text
          style={[
            styles.headerToggleText,
            audioState !== 'muted' && styles.headerToggleTextWarm,
          ]}
          numberOfLines={1}
        >
          {AUDIO_LABELS[audioState]}
        </Text>
      </TouchableOpacity>

      <TouchableOpacity
        testID="prism-pause"
        accessibilityRole="button"
        accessibilityLabel="Pause menu"
        hitSlop={4}
        onPress={() => {
          playPrismSfx('click');
          onOpenPauseMenu();
        }}
        style={[
          styles.headerToggleBtn,
          compactHeader && styles.headerToggleBtnMobile,
          spreadRow && styles.headerToggleBtnSpread,
          webCursor,
        ]}
      >
        <Icon
          name="lorc/gear-hammer"
          size={compactHeader ? 12 : 14}
          color={PRISM_THEME.textPrimary}
          noShadow
        />
        <Text style={styles.headerToggleText} numberOfLines={1}>
          Menu
        </Text>
      </TouchableOpacity>
    </View>
  );

  const renderBoardGrid = () => (
    <View
      style={[
        styles.boardGrid,
        !isTallDesktop && !isTallPortrait && styles.boardGridMobile,
        isTallPortrait && styles.boardGridTallPortrait,
        isShortLandscape && styles.boardGridShortLandscape,
      ]}
    >
      {rows.map((rowIndices, rIdx) => (
        <View
          key={rIdx}
          style={[
            styles.boardRow,
            !isTallDesktop && !isTallPortrait && styles.boardRowMobile,
            isTallPortrait && styles.boardRowTallPortrait,
            isShortLandscape && styles.boardRowShortLandscape,
          ]}
        >
          {rowIndices.map(boardIdx => {
            const card = run.board[boardIdx];
            if (!card) return null;
            const isDebuffed =
              debuffedColor !== null && !isCardWild(card) && card.color === debuffedColor;
            const isSelected = selectedSet.has(boardIdx);
            const isSpellTarget = safeSpellIndex !== null;
            const hotkey =
              showDesktopHotkeys && boardIdx < DESKTOP_HOTKEYS.length
                ? DESKTOP_HOTKEYS[boardIdx]
                : undefined;

            return (
              <View key={card.id} style={styles.boardCell}>
                <PrismCardTile
                  testID={`prism-card-${boardIdx}`}
                  card={card}
                  selected={isSelected || pendingSpellCardId === card.id}
                  disabled={!isInteractive}
                  debuffed={isDebuffed}
                  hotkeyLabel={hotkey}
                  highlightTarget={isSpellTarget}
                  compact={cardCompact}
                  dense={cardDense}
                  minHeightOverride={portraitCardMinHeight}
                  spaciousShapes={spaciousShapes}
                  animateDeal={run.handsPlayedThisBlind > 0 || run.discardsUsedThisBlind > 0}
                  isMagnetMarked={magnetMarkedIds.has(card.id)}
                  isMirrorSlot={mirrorSlotSet.has(boardIdx)}
                  isBlueprintMatch={blueprintMatchSet.has(boardIdx)}
                  colorblindOverride={colorblind}
                  boardIndex={boardIdx}
                  onPressIndex={isInteractive ? handleCardPress : undefined}
                />
              </View>
            );
          })}
          {/* Keep partial last row aligned cleanly to the grid */}
          {rowIndices.length < cols &&
            Array.from({ length: cols - rowIndices.length }).map((_, fillerIdx) => (
              <View key={`filler-${fillerIdx}`} style={styles.boardCell} />
            ))}
        </View>
      ))}
    </View>
  );

  const renderActionBar = () => {
    const btnSize = isShortLandscape ? 'sm' : 'md';
    return (
      <View
        style={[
          styles.actionBar,
          !isTallDesktop && styles.actionBarMobile,
          isShortLandscape && styles.actionBarShortLandscape,
        ]}
      >
        <View style={styles.playBtnWrap}>
          <StitchedButton
            testID="prism-play-set"
            accessibilityLabel={
              canPlay
                ? `Play Match for ${formatScore(preview.estimatedTotal)} points`
                : 'Play Match'
            }
            disabled={!canPlay}
            onPress={handlePlaySet}
            variant={canPlay ? 'gold' : 'dark'}
            size={btnSize}
            fullWidth
            staples={canPlay && isTallDesktop}
          >
            <View style={styles.actionBtnInner}>
              <Icon
                name="lorc/bright-explosion"
                size={isShortLandscape ? 13 : isTallDesktop ? 16 : 14}
                color={canPlay ? PAPER.ink : PRISM_THEME.textMuted}
                noShadow
              />
              <Text
                style={[
                  styles.playBtnText,
                  !isTallDesktop && styles.playBtnTextMobile,
                  isShortLandscape && styles.playBtnTextShortLandscape,
                  !canPlay && styles.playBtnTextDisabled,
                ]}
                numberOfLines={1}
              >
                {canPlay
                  ? `PLAY MATCH (+${formatScore(preview.estimatedTotal)})`
                  : `PLAY MATCH (${run.selectedIndices.length}/3)`}
              </Text>
            </View>
          </StitchedButton>
        </View>

        <View style={styles.discardBtnWrap}>
          <StitchedButton
            testID="prism-discard"
            accessibilityLabel={`Discard selected cards, ${run.discardsLeft} discards remaining`}
            disabled={!canDiscard}
            onPress={handleDiscard}
            variant={canDiscard ? 'crimson' : 'dark'}
            size={btnSize}
            fullWidth
          >
            <View style={styles.actionBtnInner}>
              <Icon
                name="lorc/recycle"
                size={isShortLandscape ? 12 : isTallDesktop ? 15 : 12}
                color={canDiscard ? '#FFFFFF' : PRISM_THEME.textMuted}
                noShadow
              />
              <Text
                style={[
                  styles.discardBtnText,
                  !isTallDesktop && styles.discardBtnTextMobile,
                  isShortLandscape && styles.discardBtnTextShortLandscape,
                  !canDiscard && styles.btnTextDisabled,
                ]}
                numberOfLines={1}
              >
                {run.selectedIndices.length > 0
                  ? `DISCARD (${run.selectedIndices.length})`
                  : 'DISCARD'}
              </Text>
            </View>
          </StitchedButton>
        </View>

        <View style={[styles.clearBtnWrap, isShortLandscape && styles.clearBtnWrapShort]}>
          <StitchedButton
            testID="prism-clear"
            accessibilityLabel="Clear selection"
            disabled={!canClear}
            onPress={handleClear}
            variant="kraft"
            size={btnSize}
            fullWidth
            stitched={false}
          >
            <Text
              style={[
                styles.clearBtnText,
                !canClear && styles.clearBtnTextDisabled,
              ]}
              numberOfLines={1}
            >
              Clear
            </Text>
          </StitchedButton>
        </View>
      </View>
    );
  };

  const renderToastBanner = () =>
    visibleToast ? (
      <TouchableOpacity
        testID="prism-toast"
        activeOpacity={0.9}
        onPress={() => setDismissedToastRun(run)}
        style={styles.toastBanner}
      >
        <Icon name="delapouite/sparkles" size={14} color={PRISM_THEME.gold} noShadow />
        <Text style={styles.toastText} numberOfLines={2}>
          {visibleToast}
        </Text>
        <Text style={styles.toastDismiss}>✕</Text>
      </TouchableOpacity>
    ) : null;

  return (
    <View
      style={[
        styles.root,
        {
          paddingTop: insets.top,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {/* Full-bleed dark forest-felt construction-paper tabletop backdrop */}
      <PaperTextureLayer tone="felt" opacity={0.85} />
      <View style={styles.tableTrimStitch} pointerEvents="none" />

      {/* Unified responsive layout tree: switches column (portrait) <-> row (landscape/desktop)
          without unmounting PrismScoreBanner, PrismJokerBelt, board cards, or PrismSpellPocket. */}
      <View
        style={[
          styles.layoutShell,
          isSplitLayout && styles.layoutShellSplit,
          isTallDesktop && [styles.layoutShellDesktop, { paddingBottom: Math.max(14, insets.bottom) }],
          isShortLandscape && [
            styles.layoutShellShortLandscape,
            { paddingBottom: Math.max(5, insets.bottom) },
          ],
        ]}
      >
        {/* Pane 1: Control & Score Rail (top header + scoreboard in portrait; left rail in split) */}
        <ScrollView
          style={[
            styles.controlPane,
            isSplitLayout && [styles.leftRail, { width: leftRailWidth }],
          ]}
          contentContainerStyle={[
            styles.controlPaneContent,
            isTallDesktop && styles.leftRailContent,
            isShortLandscape && styles.leftRailContentCompact,
          ]}
          scrollEnabled={isSplitLayout}
          showsVerticalScrollIndicator={false}
        >
          {/* Brand + Seed Strip (tall desktop rail) */}
          {isTallDesktop && (
            <View style={styles.railBrandBar}>
              <View style={styles.brandTitleWrap}>
                <Icon name="delapouite/prism" size={18} color={PRISM_THEME.gold} noShadow />
                <PaperTitle
                  text="PRISM DECK"
                  size={17}
                  color={PAPER.gold}
                  outlineColor={PAPER.ink}
                  extrudeColor="#091916"
                  outlineWidth={2}
                  extrudeDepth={2}
                  align="left"
                />
              </View>
              <View style={styles.seedBadge}>
                <Text style={styles.seedBadgeText}>
                  {run.isDaily ? 'DAILY' : run.seed}
                </Text>
              </View>
            </View>
          )}

          {/* Utility Header Row(s): Quiet borderless translucent perimeter chips */}
          <View
            style={[
              styles.utilityBar,
              !isSplitLayout && styles.mobileHeader,
              isShortLandscape && styles.shortLandscapeUtilityBar,
            ]}
          >
            {!isTallDesktop && (
              <View
                style={[
                  styles.mobileHeaderLeft,
                  isShortLandscape && styles.shortLandscapeDeckRow,
                ]}
              >
                <TouchableOpacity
                  testID="prism-open-deck"
                  accessibilityRole="button"
                  accessibilityLabel={`Open Deck viewer, ${run.drawPile.length} cards in draw pile`}
                  hitSlop={4}
                  onPress={() => {
                    playPrismSfx('click');
                    setDeckModalTab('deck');
                  }}
                  style={[
                    styles.mobileDeckBtn,
                    isShortLandscape && styles.shortLandscapeDeckBtn,
                    webCursor,
                  ]}
                >
                  <Icon name="delapouite/stack" size={12} color={PRISM_THEME.gold} noShadow />
                  <Text style={styles.mobileDeckBtnText} numberOfLines={1}>
                    {isShortLandscape ? `Deck (${run.drawPile.length}/${run.deck.length})` : 'Deck'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="prism-open-hands"
                  accessibilityRole="button"
                  accessibilityLabel="Open Pattern Hands reference"
                  hitSlop={4}
                  onPress={() => {
                    playPrismSfx('click');
                    setDeckModalTab('hands');
                  }}
                  style={[
                    styles.mobileDeckBtn,
                    isShortLandscape && styles.shortLandscapeDeckBtn,
                    webCursor,
                  ]}
                >
                  <Icon name="lorc/poker-hand" size={12} color={PRISM_THEME.chipsBlue} noShadow />
                  <Text style={styles.mobileDeckBtnText} numberOfLines={1}>
                    Hands
                  </Text>
                </TouchableOpacity>
              </View>
            )}

            {renderHeaderToggles(!isTallDesktop, isShortLandscape)}
          </View>

          {/* Main Balatro Scoreboard + Blind Target + Hands/Discards/Gold */}
          <View style={!isSplitLayout ? styles.mobileScoreBannerWrap : undefined}>
            <PrismScoreBanner
              run={run}
              preview={preview}
              blueprintAssist={blueprintAssist}
              compact={!isTallDesktop}
              vertical={isTallDesktop}
            />
          </View>

          {/* Deck & Pattern Hands Modal Buttons (tall desktop rail) */}
          {isTallDesktop && (
            <View style={styles.modalBtnRow}>
              <View style={styles.modalBtnHalf}>
                <StitchedButton
                  testID="prism-open-deck"
                  accessibilityLabel="Open Deck viewer"
                  variant="teal"
                  size="sm"
                  fullWidth
                  icon="delapouite/stack"
                  label={`Deck (${run.drawPile.length}/${run.deck.length})`}
                  onPress={() => {
                    playPrismSfx('click');
                    setDeckModalTab('deck');
                  }}
                />
              </View>

              <View style={styles.modalBtnHalf}>
                <StitchedButton
                  testID="prism-open-hands"
                  accessibilityLabel="Open Pattern Hands reference"
                  variant="dark"
                  size="sm"
                  fullWidth
                  icon="lorc/poker-hand"
                  label="Hands"
                  onPress={() => {
                    playPrismSfx('click');
                    setDeckModalTab('hands');
                  }}
                />
              </View>
            </View>
          )}

          {/* Subtle Desktop Keyboard Hint */}
          {Platform.OS === 'web' && isTallDesktop && (
            <View style={styles.hotkeyLegend}>
              <Text style={styles.hotkeyLegendTitle}>SHORTCUTS</Text>
              <Text style={styles.hotkeyLegendText}>
                {run.board.length <= 9 ? '1–9' : '1–9, 0, -, ='} Select • Space/Enter Play • D Discard • C Clear • H Helper • Esc Menu
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Pane 2: Main Felt Stage (JokerBelt + Toast + Centered Board + SpellPocket + pinned ActionBar) */}
        <View style={styles.stagePane}>
          <ScrollView
            style={styles.stageScroll}
            contentContainerStyle={[
              styles.stageScrollContent,
              !isSplitLayout && styles.stageScrollContentPortrait,
              isTallDesktop && styles.stageScrollContentDesktop,
              isShortLandscape && styles.stageScrollContentCompact,
            ]}
            showsVerticalScrollIndicator={false}
          >
            <PrismJokerBelt
              run={run}
              triggeredCharmIds={triggeredCharmIds}
              disabledCharmIndex={disabledCharmIndex}
              canReorder
              canSell
              onReorder={handleReorderCharm}
              onSell={handleSellCharm}
              compact={!isTallDesktop}
            />

            {renderToastBanner()}

            <View
              style={[
                styles.boardStage,
                !isSplitLayout && styles.boardStagePortraitCenter,
                isSplitLayout && styles.boardStageCenter,
              ]}
            >
              {renderBoardGrid()}
            </View>

            <PrismSpellPocket
              run={run}
              activeSpellIndex={safeSpellIndex}
              pendingTargetCard={pendingTargetCard}
              colorblind={colorblind}
              compact={!isTallDesktop}
              onSelectSpell={handleSelectSpell}
              onChooseValue={handleChooseSpellValue}
              onCancel={cancelSpellMode}
            />
          </ScrollView>

          <View
            style={[
              styles.actionFooter,
              !isSplitLayout && [
                styles.mobileActionFooter,
                { paddingBottom: Math.max(10, insets.bottom) },
              ],
              isShortLandscape && styles.shortLandscapeActionFooter,
              isTallDesktop && styles.desktopActionFooter,
            ]}
          >
            {renderActionBar()}
          </View>
        </View>
      </View>

      {/* Deck & Pattern Hands Inspector Modal */}
      <PrismDeckModal
        visible={deckModalTab !== null}
        run={run}
        initialTab={deckModalTab ?? 'deck'}
        onClose={() => setDeckModalTab(null)}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PRISM_THEME.feltBg,
    position: 'relative',
  },
  tableTrimStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(215, 190, 150, 0.16)',
  },
  layoutShell: {
    flex: 1,
    flexDirection: 'column',
    minHeight: 0,
  },
  layoutShellSplit: {
    flexDirection: 'row',
  },
  layoutShellDesktop: {
    padding: 14,
    gap: 14,
  },
  layoutShellShortLandscape: {
    paddingHorizontal: 8,
    paddingTop: 5,
    gap: 8,
  },
  controlPane: {
    flexGrow: 0,
    flexShrink: 0,
  },
  controlPaneContent: {
    flexGrow: 0,
  },
  leftRail: {
    width: 320,
    flexGrow: 0,
    flexShrink: 0,
    alignSelf: 'stretch',
    minHeight: 0,
  },
  leftRailContent: {
    gap: 10,
    paddingBottom: 12,
  },
  leftRailContentCompact: {
    gap: 5,
    paddingBottom: 4,
  },
  utilityBar: {
    width: '100%',
  },
  shortLandscapeUtilityBar: {
    flexDirection: 'column',
    gap: 4,
  },
  shortLandscapeDeckRow: {
    width: '100%',
    flexShrink: 0,
    gap: 4,
  },
  shortLandscapeDeckBtn: {
    flex: 1,
    justifyContent: 'center',
    minHeight: 28,
  },
  mobileScoreBannerWrap: {
    paddingHorizontal: 10,
    paddingTop: 2,
  },
  railBrandBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 12,
    paddingVertical: 7,
    ...PAPER_SHADOW.sm,
  },
  brandTitleWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  seedBadge: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  seedBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.kraftLight,
    letterSpacing: 0.6,
  },
  togglesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  togglesRowCompact: {
    flex: 1,
    justifyContent: 'flex-end',
    gap: 3,
  },
  togglesRowSpread: {
    width: '100%',
    flexShrink: 0,
    justifyContent: 'space-between',
    gap: 4,
  },
  headerToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minWidth: 30,
    minHeight: 34,
    paddingHorizontal: 8,
    borderRadius: 8,
    backgroundColor: 'rgba(23, 57, 52, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.25)',
    borderBottomWidth: 2,
    borderBottomColor: PRISM_THEME.feltDeep,
  },
  headerToggleBtnMobile: {
    minWidth: 28,
    minHeight: 30,
    paddingHorizontal: 5,
    gap: 2,
    borderRadius: 7,
    flexShrink: 1,
  },
  headerToggleBtnSpread: {
    flex: 1,
    minHeight: 28,
    paddingHorizontal: 4,
  },
  headerToggleBtnActive: {
    backgroundColor: 'rgba(242, 199, 68, 0.2)',
    borderColor: PRISM_THEME.goldDark,
  },
  headerToggleText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
    flexShrink: 1,
  },
  headerToggleTextCompact: {
    fontSize: 10.5,
  },
  headerToggleTextActive: {
    color: PRISM_THEME.gold,
    fontWeight: '900',
  },
  headerToggleTextWarm: {
    color: PRISM_THEME.textPrimary,
  },
  modalBtnRow: {
    flexDirection: 'row',
    gap: 8,
  },
  modalBtnHalf: {
    flex: 1,
  },
  hotkeyLegend: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 3,
  },
  hotkeyLegendTitle: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    letterSpacing: 0.9,
  },
  hotkeyLegendText: {
    fontSize: 11,
    color: PRISM_THEME.textMuted,
    lineHeight: 16,
  },
  stagePane: {
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  stageScroll: {
    flex: 1,
    minHeight: 0,
  },
  stageScrollContent: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    gap: 6,
  },
  stageScrollContentPortrait: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  stageScrollContentDesktop: {
    flexGrow: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    gap: 10,
    justifyContent: 'space-between',
    paddingBottom: 6,
  },
  stageScrollContentCompact: {
    flexGrow: 1,
    paddingHorizontal: 0,
    paddingVertical: 0,
    gap: 4,
    justifyContent: 'space-between',
    paddingBottom: 2,
  },
  boardStage: {
    width: '100%',
  },
  boardStagePortraitCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  boardStageCenter: {
    maxWidth: 740,
    alignSelf: 'center',
    justifyContent: 'center',
  },
  boardGrid: {
    width: '100%',
    gap: 10,
  },
  boardGridMobile: {
    gap: 7,
  },
  boardGridTallPortrait: {
    gap: 10,
  },
  boardGridShortLandscape: {
    gap: 4,
  },
  boardRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 10,
  },
  boardRowMobile: {
    gap: 7,
  },
  boardRowTallPortrait: {
    gap: 10,
  },
  boardRowShortLandscape: {
    gap: 5,
  },
  boardCell: {
    flex: 1,
  },
  toastBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PRISM_THEME.feltElevated,
    borderRadius: 10,
    borderWidth: 1.25,
    borderColor: PRISM_THEME.goldDark,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  toastText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.brassLight,
  },
  toastDismiss: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.textMuted,
  },
  actionFooter: {
    flexShrink: 0,
  },
  desktopActionFooter: {
    paddingTop: 8,
  },
  shortLandscapeActionFooter: {
    paddingTop: 4,
  },
  actionBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    width: '100%',
    maxWidth: 740,
    alignSelf: 'center',
  },
  actionBarMobile: {
    gap: 5,
  },
  actionBarShortLandscape: {
    gap: 5,
  },
  playBtnWrap: {
    flex: 1.65,
    minWidth: 0,
  },
  discardBtnWrap: {
    flex: 1.18,
    minWidth: 0,
  },
  clearBtnWrap: {
    width: 72,
    flexShrink: 0,
  },
  clearBtnWrapShort: {
    width: 62,
  },
  actionBtnInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  playBtnText: {
    fontSize: 13.5,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
    letterSpacing: 0.4,
    flexShrink: 1,
  },
  playBtnTextMobile: {
    fontSize: 11.5,
    letterSpacing: 0.1,
  },
  playBtnTextShortLandscape: {
    fontSize: 11,
    letterSpacing: 0.1,
  },
  playBtnTextDisabled: {
    color: PRISM_THEME.textMuted,
  },
  discardBtnText: {
    fontSize: 12.5,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: '#FFFFFF',
    flexShrink: 1,
  },
  discardBtnTextMobile: {
    fontSize: 10.5,
    letterSpacing: 0.1,
  },
  discardBtnTextShortLandscape: {
    fontSize: 10.5,
  },
  clearBtnText: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PAPER.ink,
  },
  clearBtnTextDisabled: {
    color: PAPER.inkMuted,
  },
  btnTextDisabled: {
    color: PRISM_THEME.textMuted,
  },
  mobileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'nowrap',
    gap: 3,
    paddingHorizontal: 8,
    paddingTop: 4,
    paddingBottom: 4,
  },
  mobileHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    flexShrink: 1,
  },
  mobileDeckBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    minWidth: 28,
    minHeight: 30,
    paddingHorizontal: 6,
    borderRadius: 7,
    backgroundColor: 'rgba(23, 57, 52, 0.82)',
    borderWidth: 1,
    borderColor: 'rgba(215, 190, 150, 0.25)',
    borderBottomWidth: 2,
    borderBottomColor: PRISM_THEME.feltDeep,
    flexShrink: 1,
  },
  mobileDeckBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  mobileActionFooter: {
    paddingHorizontal: 8,
    paddingTop: 7,
    backgroundColor: PRISM_THEME.feltDeep,
    borderTopWidth: 1.5,
    borderTopColor: PRISM_THEME.stitchFelt,
  },
});

export default PrismPlayScreen;
