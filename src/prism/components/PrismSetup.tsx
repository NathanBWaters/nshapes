/**
 * Prism Deck — Setup & Daily Challenge Hub.
 *
 * Features:
 * - Compact single-row 5 Starter Deck picker + active-deck detail summary
 * - Sticky bottom dock with single Action Yellow Start Run CTA always above the fold
 * - Active Run Resume strip with 2-tap confirmed Abandon
 * - Daily Challenge tab: today's deterministic seed, Daily Mutator spotlight, streak & clears
 * - Portable Save Backup Code export/import modal
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { copyToClipboard } from '@/utils/clipboard';
import { MotionModal } from '@/components/MotionModal';
import {
  CorrugatedFrame,
  ManilaTabs,
  PaperRibbon,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  TornBanner,
  WashiTape,
  type ManilaTabItem,
} from '@/components/papercraft';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  DAILY_MUTATOR_BY_ID,
  STARTER_DECKS,
  STARTER_DECK_BY_ID,
  exportPrismBackupCode,
  generateRandomSeed,
  getDailyMutatorForDate,
  getDailySeed,
  getTodayDateString,
  importPrismBackupCode,
  isDeckUnlocked,
  normalizeSeed,
} from '@/prism';
import type { PrismMeta, PrismRun, StarterDeckId } from '@/prism';
import { PRISM_THEME, formatScore, playPrismSfx } from './prismTheme';

export interface PrismSetupProps {
  meta: PrismMeta;
  activeRun: PrismRun | null;
  initialTab?: 'standard' | 'daily';
  initialSeed?: string;
  initialDeckId?: StarterDeckId;
  initialDailyDate?: string;
  sharedBannerText?: string | null;
  storageWarning?: string | null;
  onDismissStorageWarning?: () => void;
  onStartStandard: (options: { deckId: StarterDeckId; seed: string }) => void;
  onStartDaily: (dailyDate: string) => void;
  onResumeRun: () => void;
  onAbandonRun: () => void;
  onOpenTutorial: () => void;
  onBackupRestored: (meta: PrismMeta, run: PrismRun | null) => void;
  onExit: () => void;
}

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const DECK_SHORT_LABEL: Record<StarterDeckId, string> = {
  classic_prism: 'Prism',
  gilded_ledger: 'Gilded',
  alchemist_grimoire: 'Spells',
  vast_table: 'Horizon',
  glass_mirage: 'Mirage',
};

/** Non-duplicated 1-line deck perks (base Hands/Discards/Board/Gold are already in the stat strip). */
const DECK_PERK_LINE: Record<StarterDeckId, string> = {
  classic_prism: 'Balanced 27-card deck · 5 Charm slots · 2 Spell slots.',
  gilded_ledger: 'Starts with 2 Gold cards and +$2 per unused Hand at Blind clear.',
  alchemist_grimoire: 'Starts with Alchemist’s Flask, Repaint + Glass Stamp, and 3 Spell slots.',
  vast_table: 'Spacious 4×3 table built for crafting Rainbows and Prismatic Crowns.',
  glass_mirage: 'Starts with 4 Glass cards, 1 Wild card, and 6 Charm slots.',
};

const PrismSetup: React.FC<PrismSetupProps> = ({
  meta,
  activeRun,
  initialTab = 'standard',
  initialSeed = '',
  initialDeckId = 'classic_prism',
  initialDailyDate,
  sharedBannerText,
  storageWarning,
  onDismissStorageWarning,
  onStartStandard,
  onStartDaily,
  onResumeRun,
  onAbandonRun,
  onOpenTutorial,
  onBackupRestored,
  onExit,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { width, height } = useWindowDimensions();
  const isCompactModalHeight = height < 520;
  const isNarrowPhone = width < 360;
  const maxModalHeight = Math.max(260, height - insets.top - insets.bottom - (isCompactModalHeight ? 38 : 64));

  const [tab, setTab] = useState<'standard' | 'daily'>(initialTab);
  const canUseLabUnlock = typeof __DEV__ !== 'undefined' && __DEV__;
  const [unlockAllLab, setUnlockAllLab] = useState(false);
  const effectiveUnlockAll = canUseLabUnlock && unlockAllLab;
  const [selectedDeck, setSelectedDeck] = useState<StarterDeckId>(() =>
    initialDeckId && (isDeckUnlocked(initialDeckId, meta) || initialDeckId === 'classic_prism')
      ? initialDeckId
      : 'classic_prism'
  );
  const [seedInput, setSeedInput] = useState(() => normalizeSeed(initialSeed));
  const [confirmingAbandon, setConfirmingAbandon] = useState(false);
  const abandonTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [confirmStartKind, setConfirmStartKind] = useState<'standard' | 'daily' | null>(null);
  const startTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Backup drawer/modal state
  const [backupOpen, setBackupOpen] = useState(false);
  const [exportedCode, setExportedCode] = useState('');
  const [copiedBackup, setCopiedBackup] = useState(false);
  const [restoreInput, setRestoreInput] = useState('');
  const [restoreStatus, setRestoreStatus] = useState<{ ok: boolean; message: string } | null>(null);

  useEffect(() => {
    return () => {
      if (abandonTimerRef.current) clearTimeout(abandonTimerRef.current);
      if (startTimerRef.current) clearTimeout(startTimerRef.current);
    };
  }, []);

  const hasResumableRun = Boolean(
    activeRun && activeRun.phase !== 'victory' && activeRun.phase !== 'defeat'
  );

  const todayDate = initialDailyDate || getTodayDateString();
  const dailySeed = getDailySeed(todayDate);
  const dailyMutatorId = getDailyMutatorForDate(todayDate);
  const dailyMutator = DAILY_MUTATOR_BY_ID[dailyMutatorId];
  const todayCleared = meta.completedDailyDates.includes(todayDate);
  const todayBestScore = meta.dailyBestScores[todayDate] ?? 0;

  const activeDeck = STARTER_DECK_BY_ID[selectedDeck] ?? STARTER_DECKS[0];
  const activeDeckWins = meta.deckWins[activeDeck.id] ?? 0;
  const activeDeckNaturallyUnlocked = isDeckUnlocked(activeDeck.id, meta);
  const nextLockedDeck = STARTER_DECKS.find(
    d => !isDeckUnlocked(d.id, meta) && !effectiveUnlockAll
  );

  const handleFirstAbandonTap = () => {
    playPrismSfx('click');
    setConfirmingAbandon(true);
    if (abandonTimerRef.current) clearTimeout(abandonTimerRef.current);
    abandonTimerRef.current = setTimeout(() => {
      setConfirmingAbandon(false);
    }, 4500);
  };

  const handleConfirmAbandon = () => {
    if (abandonTimerRef.current) clearTimeout(abandonTimerRef.current);
    setConfirmingAbandon(false);
    playPrismSfx('lose');
    onAbandonRun();
  };

  const handleCancelAbandon = () => {
    if (abandonTimerRef.current) clearTimeout(abandonTimerRef.current);
    setConfirmingAbandon(false);
    playPrismSfx('click');
  };

  const clearConfirmStart = () => {
    if (startTimerRef.current) clearTimeout(startTimerRef.current);
    setConfirmStartKind(null);
  };

  const armConfirmStart = (kind: 'standard' | 'daily') => {
    playPrismSfx('click');
    setConfirmStartKind(kind);
    if (startTimerRef.current) clearTimeout(startTimerRef.current);
    startTimerRef.current = setTimeout(() => {
      setConfirmStartKind(null);
    }, 4500);
  };

  const handleStartStandard = () => {
    if (hasResumableRun && confirmStartKind !== 'standard') {
      armConfirmStart('standard');
      return;
    }
    clearConfirmStart();
    playPrismSfx('play');
    const cleanSeed = normalizeSeed(seedInput);
    onStartStandard({ deckId: selectedDeck, seed: cleanSeed });
  };

  const handleStartDaily = () => {
    if (hasResumableRun && confirmStartKind !== 'daily') {
      armConfirmStart('daily');
      return;
    }
    clearConfirmStart();
    playPrismSfx('play');
    onStartDaily(todayDate);
  };

  const handleOpenBackup = () => {
    playPrismSfx('click');
    setExportedCode(exportPrismBackupCode(true));
    setCopiedBackup(false);
    setRestoreStatus(null);
    setBackupOpen(true);
  };

  const handleCopyBackup = async () => {
    const code = exportedCode || exportPrismBackupCode(true);
    setExportedCode(code);
    const copied = await copyToClipboard(code);
    playPrismSfx(copied ? 'buy' : 'invalid');
    if (copied) {
      setCopiedBackup(true);
    }
  };

  const handleRestoreBackup = () => {
    const res = importPrismBackupCode(restoreInput);
    if (!res.ok) {
      playPrismSfx('invalid');
      setRestoreStatus({ ok: false, message: res.error });
      return;
    }
    if (res.storageError) {
      playPrismSfx('invalid');
      setRestoreStatus({
        ok: false,
        message: `Backup parsed, but browser storage failed: ${res.storageError}`,
      });
      return;
    }
    playPrismSfx('win');
    setRestoreStatus({
      ok: true,
      message: `Restored! ${res.meta.victories} wins, Best Ante ${res.meta.bestAnte}, ${res.meta.unlockedDecks.length}/5 decks${res.run ? ' + active run' : ''}.`,
    });
    setRestoreInput('');
    setExportedCode(exportPrismBackupCode(true));
    setCopiedBackup(false);
    if (!effectiveUnlockAll && !isDeckUnlocked(selectedDeck, res.meta)) {
      setSelectedDeck('classic_prism');
    }
    onBackupRestored(res.meta, res.run);
  };

  const webPointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as never) : undefined;
  const setupTabs = useMemo<readonly ManilaTabItem[]>(
    () => [
      {
        key: 'standard',
        label: 'Standard Run',
        icon: 'delapouite/prism',
        testID: 'prism-tab-standard',
      },
      {
        key: 'daily',
        label: 'Daily Challenge',
        icon: 'lorc/rainbow-star',
        badge: todayCleared ? '✓' : undefined,
        testID: 'prism-tab-daily',
      },
    ],
    [todayCleared]
  );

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
      {/* Full-bleed dark forest-felt construction-paper backdrop */}
      <PaperTextureLayer tone="felt" opacity={0.85} />
      <View style={styles.tableTrimStitch} pointerEvents="none" />

      {/* Sleek Perimeter Header Bar */}
      <View style={styles.headerBar}>
        <Pressable
          testID="prism-exit-menu"
          accessibilityRole="button"
          accessibilityLabel="Back to Main Menu"
          hitSlop={6}
          onPress={() => {
            playPrismSfx('click');
            onExit();
          }}
          style={({ pressed }) => [styles.headerBackBtn, pressed && styles.pressed, webPointer]}
        >
          <Icon name="ui/back-arrow" size={18} color={PRISM_THEME.textPrimary} noShadow />
          <Text style={styles.headerBackText}>Menu</Text>
        </Pressable>

        <View style={styles.headerCenter}>
          <View style={styles.brandRow}>
            <Icon name="lorc/crystal-shine" size={18} color={PRISM_THEME.gold} noShadow />
            <PaperTitle
              text="PRISM DECK"
              size={isNarrowPhone ? 17 : 20}
              color={PAPER.gold}
              outlineColor={PAPER.ink}
              extrudeColor="#081A16"
              outlineWidth={2}
              extrudeDepth={2}
            />
          </View>
        </View>

        <Pressable
          testID="prism-backup-open"
          accessibilityRole="button"
          accessibilityLabel="Save Backup"
          hitSlop={6}
          onPress={handleOpenBackup}
          style={({ pressed }) => [styles.headerIconBtn, pressed && styles.pressed, webPointer]}
        >
          <Icon name="lorc/scroll-unfurled" size={18} color={PRISM_THEME.gold} noShadow />
        </Pressable>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* Storage Warning Banner */}
          {storageWarning && (
            <View style={styles.warningBanner}>
              <Icon name="lorc/laser-warning" size={16} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.warningText}>
                Save storage warning ({storageWarning}). Use Backup to copy your code.
              </Text>
              {onDismissStorageWarning && (
                <Pressable
                  accessibilityRole="button"
                  onPress={onDismissStorageWarning}
                  style={styles.dismissBtn}
                >
                  <Text style={styles.dismissText}>OK</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Shared Link Banner */}
          {sharedBannerText && (
            <TornBanner
              tone="sky"
              tape="cream"
              icon="delapouite/sparkles"
              text={sharedBannerText}
            />
          )}

          {/* Active Run Resume Strip */}
          {hasResumableRun && activeRun && (
            <View style={styles.resumeCard}>
              <WashiTape variant="mint" angle={-2} width={54} height={13} style={styles.cardTapeTop} />
              <View style={styles.cardTopRim} pointerEvents="none" />
              <View style={styles.resumeTopRow}>
                <View style={styles.resumeMetaWrap}>
                  <View style={styles.liveTagRow}>
                    <Text style={styles.liveTagLabel}>
                      {activeRun.isDaily ? 'LIVE DAILY' : 'ACTIVE RUN'}
                    </Text>
                    <Text style={styles.resumeDeckName} numberOfLines={1}>
                      {STARTER_DECK_BY_ID[activeRun.deckId]?.name ?? 'Prism Standard'}
                    </Text>
                  </View>
                  <Text style={styles.resumeSub} numberOfLines={1}>
                    {activeRun.isEndless ? `Endless A${activeRun.ante}` : `Ante ${activeRun.ante}/8`} ·{' '}
                    ${activeRun.gold} · {activeRun.charms.length}/{activeRun.maxCharms} Charms
                  </Text>
                </View>
              </View>

              <View style={styles.resumeActions}>
                <View style={styles.resumePrimaryWrap}>
                  <StitchedButton
                    testID="prism-resume-run"
                    variant="teal"
                    size="md"
                    fullWidth
                    label={`Resume Ante ${activeRun.ante} · $${activeRun.gold}`}
                    onPress={() => {
                      playPrismSfx('play');
                      onResumeRun();
                    }}
                  />
                </View>

                {!confirmingAbandon ? (
                  <StitchedButton
                    testID="prism-abandon-run"
                    variant="crimson"
                    size="md"
                    label="Abandon"
                    onPress={handleFirstAbandonTap}
                  />
                ) : (
                  <View style={styles.confirmAbandonRow}>
                    <StitchedButton
                      variant="dark"
                      size="md"
                      label="Keep"
                      onPress={handleCancelAbandon}
                    />
                    <StitchedButton
                      testID="prism-confirm-abandon"
                      variant="crimson"
                      size="md"
                      label="Confirm?"
                      onPress={handleConfirmAbandon}
                    />
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Mode Manila Folder Tabs */}
          <ManilaTabs
            tabs={setupTabs}
            activeKey={tab}
            variant="dark"
            compact={isNarrowPhone}
            onSelect={key => {
              playPrismSfx('click');
              clearConfirmStart();
              setTab(key === 'daily' ? 'daily' : 'standard');
            }}
          />

          {tab === 'standard' ? (
            <View style={styles.sectionStack}>
              {/* Starter Deck Section Header + Dev-only Lab Toggle */}
              <View style={styles.sectionHeaderRow}>
                <Text style={styles.sectionLabel}>STARTER DECK</Text>
                {canUseLabUnlock && (
                  <Pressable
                    testID="prism-unlock-all"
                    accessibilityRole="button"
                    onPress={() => {
                      playPrismSfx('click');
                      setUnlockAllLab(prev => !prev);
                    }}
                    style={({ pressed }) => [
                      styles.labToggle,
                      effectiveUnlockAll && styles.labToggleActive,
                      pressed && styles.pressed,
                      webPointer,
                    ]}
                  >
                    <Icon
                      name="lorc/fizzing-flask"
                      size={13}
                      color={effectiveUnlockAll ? PRISM_THEME.feltBg : PRISM_THEME.gold}
                      noShadow
                    />
                    <Text
                      style={[
                        styles.labToggleText,
                        effectiveUnlockAll && styles.labToggleTextActive,
                      ]}
                    >
                      Lab: Unlock All {effectiveUnlockAll ? 'ON' : 'OFF'}
                    </Text>
                  </Pressable>
                )}
              </View>

              {/* 1-Row Compact 5-Deck Selector Strip (all 5 prism-deck-* immediately visible & tappable) */}
              <View style={styles.deckStrip}>
                {STARTER_DECKS.map(deck => {
                  const naturallyUnlocked = isDeckUnlocked(deck.id, meta);
                  const unlocked = naturallyUnlocked || effectiveUnlockAll;
                  const active = selectedDeck === deck.id;
                  const wins = meta.deckWins[deck.id] ?? 0;

                  return (
                    <Pressable
                      key={deck.id}
                      testID={`prism-deck-${deck.id}`}
                      accessibilityRole="button"
                      accessibilityLabel={`${deck.name}${!unlocked ? `, locked: ${deck.unlockRequirement}` : ''}`}
                      accessibilityState={{ disabled: !unlocked, selected: active }}
                      disabled={!unlocked}
                      onPress={() => {
                        if (!unlocked) return;
                        playPrismSfx('select');
                        setSelectedDeck(deck.id);
                      }}
                      style={({ pressed }) => [
                        styles.deckChip,
                        active && styles.deckChipActive,
                        !unlocked && styles.deckChipLocked,
                        pressed && unlocked && styles.pressed,
                        unlocked && webPointer,
                      ]}
                    >
                      <View
                        style={[
                          styles.deckChipIconWrap,
                          {
                            backgroundColor: active
                              ? 'rgba(255, 222, 0, 0.14)'
                              : 'rgba(11, 31, 28, 0.55)',
                          },
                        ]}
                      >
                        <Icon
                          name={unlocked ? deck.icon : 'lorc/padlock'}
                          size={20}
                          color={unlocked ? deck.accentColor : PRISM_THEME.textMuted}
                          noShadow
                        />
                        {wins > 0 && (
                          <View style={styles.deckChipStarDot}>
                            <Text style={styles.deckChipStarText}>★</Text>
                          </View>
                        )}
                      </View>
                      <Text
                        style={[
                          styles.deckChipLabel,
                          active && styles.deckChipLabelActive,
                          !unlocked && styles.deckChipLabelLocked,
                        ]}
                        numberOfLines={1}
                        ellipsizeMode="tail"
                      >
                        {DECK_SHORT_LABEL[deck.id]}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              {/* Active Deck Detail Card (stitched forest-felt construction-paper card) */}
              <View style={styles.activeDeckCard}>
                <PaperTextureLayer tone="felt" opacity={0.45} />
                <View style={styles.cardTopRim} pointerEvents="none" />
                <View style={styles.cardStitchInner} pointerEvents="none" />
                <View style={styles.activeDeckTop}>
                  <View
                    style={[
                      styles.activeDeckEmblem,
                      { backgroundColor: PRISM_THEME.feltDeep },
                    ]}
                  >
                    <Icon name={activeDeck.icon} size={24} color={activeDeck.accentColor} noShadow />
                  </View>
                  <View style={styles.activeDeckTitleBlock}>
                    <View style={styles.activeDeckNameRow}>
                      <Text style={styles.activeDeckName} numberOfLines={1}>
                        {activeDeck.name}
                      </Text>
                      {activeDeckWins > 0 && (
                        <Text style={styles.winInlineText}>★ {activeDeckWins}</Text>
                      )}
                      {!activeDeckNaturallyUnlocked && effectiveUnlockAll && (
                        <View style={styles.labPill}>
                          <Text style={styles.labPillText}>LAB</Text>
                        </View>
                      )}
                    </View>
                    <Text style={styles.activeDeckPerk}>{DECK_PERK_LINE[activeDeck.id]}</Text>
                  </View>
                </View>

                {/* Crisp Non-Duplicated Stat Strip */}
                <View style={styles.deckStatsStrip}>
                  <Text style={styles.deckStatText}>
                    <Text style={styles.deckStatNum}>{activeDeck.baseHands}</Text> Hands
                  </Text>
                  <Text style={styles.deckStatSep}>·</Text>
                  <Text style={styles.deckStatText}>
                    <Text style={styles.deckStatNum}>{activeDeck.baseDiscards}</Text> Discards
                  </Text>
                  <Text style={styles.deckStatSep}>·</Text>
                  <Text style={styles.deckStatText}>
                    <Text style={styles.deckStatNum}>{activeDeck.baseBoardSize}</Text> Cards
                  </Text>
                  <Text style={styles.deckStatSep}>·</Text>
                  <Text style={[styles.deckStatText, styles.deckStatGold]}>
                    ${activeDeck.startingGold}
                  </Text>
                </View>
              </View>

              {/* Subtle Next-Unlock Line (keeps unlock goals clear without 5 stacked cards) */}
              {nextLockedDeck && (
                <View style={styles.unlockHintRow}>
                  <Icon name="lorc/padlock" size={12} color={PRISM_THEME.chipsBlue} noShadow />
                  <Text style={styles.unlockHintText} numberOfLines={2}>
                    Next deck ({nextLockedDeck.name}): {nextLockedDeck.unlockRequirement}
                  </Text>
                </View>
              )}

              {/* Compact Single-Line Seed Row */}
              <View style={styles.seedRow}>
                <TextInput
                  testID="prism-seed-input"
                  value={seedInput}
                  onChangeText={t => setSeedInput(normalizeSeed(t))}
                  placeholder="Optional seed (e.g. PRISM7)"
                  placeholderTextColor={PRISM_THEME.textMuted}
                  autoCapitalize="characters"
                  autoCorrect={false}
                  maxLength={24}
                  style={styles.seedInput}
                />
                <StitchedButton
                  testID="prism-seed-random"
                  accessibilityLabel="Randomize Seed"
                  variant="kraft"
                  size="md"
                  icon="delapouite/rolling-dices"
                  label="Roll"
                  onPress={() => {
                    playPrismSfx('reroll');
                    setSeedInput(generateRandomSeed());
                  }}
                />
              </View>

              {/* Flat Career Snapshot (no outer borders) */}
              {meta.totalRuns > 0 && (
                <View style={styles.careerStrip}>
                  <View style={styles.careerCell}>
                    <Text style={styles.careerVal}>{meta.victories}</Text>
                    <Text style={styles.careerKey}>WINS</Text>
                  </View>
                  <View style={styles.careerDivider} />
                  <View style={styles.careerCell}>
                    <Text style={styles.careerVal}>A{meta.bestAnte}</Text>
                    <Text style={styles.careerKey}>BEST</Text>
                  </View>
                  <View style={styles.careerDivider} />
                  <View style={styles.careerCell}>
                    <Text style={styles.careerVal}>{formatScore(meta.bestSingleSet)}</Text>
                    <Text style={styles.careerKey}>TOP MATCH</Text>
                  </View>
                  <View style={styles.careerDivider} />
                  <View style={styles.careerCell}>
                    <Text style={styles.careerVal}>{meta.totalRuns}</Text>
                    <Text style={styles.careerKey}>RUNS</Text>
                  </View>
                </View>
              )}

              {/* Quiet Secondary Intro Link */}
              <Pressable
                testID="prism-open-tutorial"
                accessibilityRole="button"
                onPress={() => {
                  playPrismSfx('click');
                  onOpenTutorial();
                }}
                style={({ pressed }) => [styles.tutorialLinkBtn, pressed && styles.pressed, webPointer]}
              >
                <Icon name="lorc/open-book" size={16} color={PRISM_THEME.textMuted} noShadow />
                <Text style={styles.tutorialLinkText}>45s Interactive Intro</Text>
              </Pressable>
            </View>
          ) : (
            /* Daily Challenge Tab (stitched forest-felt dossier pinned with washi tape) */
            <View style={styles.sectionStack}>
              <View style={styles.dailyHeroCard}>
                <WashiTape variant="stripe" angle={-2} width={64} height={15} style={styles.cardTapeTop} />
                <View style={styles.dailyHeroBody}>
                  <PaperTextureLayer tone="felt" opacity={0.5} />
                  <View style={styles.cardTopRim} pointerEvents="none" />
                  <View style={styles.cardStitchInner} pointerEvents="none" />

                  <View style={styles.dailyTopRow}>
                    <Text style={styles.dailyDateText}>{todayDate}</Text>
                    <Text
                      style={[
                        styles.dailyStatusText,
                        todayCleared && styles.dailyStatusTextDone,
                      ]}
                    >
                      {todayCleared ? 'CLEARED TODAY ✓' : `SEED ${dailySeed}`}
                    </Text>
                  </View>

                  <Text style={styles.dailyHeadline}>Everyone Plays Today&apos;s Seed</Text>

                  {/* Mutator Spotlight */}
                  <View style={styles.mutatorSpotlight}>
                    <View style={styles.mutatorIconBox}>
                      <Icon name={dailyMutator.icon} size={26} color={dailyMutator.accentColor} noShadow />
                    </View>
                    <View style={styles.mutatorTextWrap}>
                      <PaperRibbon
                        tone="gold"
                        size="xs"
                        notches="right"
                        stitched
                        label="TODAY'S DAILY MUTATOR"
                        textStyle={styles.mutatorRibbonText}
                      />
                      <Text style={styles.mutatorName}>{dailyMutator.name}</Text>
                      <Text style={styles.mutatorDesc}>{dailyMutator.description}</Text>
                    </View>
                  </View>

                  {/* Daily Stats Row */}
                  <View style={styles.dailyStatsRow}>
                    <View style={styles.careerCell}>
                      <Text style={styles.careerVal}>{meta.dailyStreak}</Text>
                      <Text style={styles.careerKey}>STREAK</Text>
                    </View>
                    <View style={styles.careerDivider} />
                    <View style={styles.careerCell}>
                      <Text style={styles.careerVal}>{meta.bestDailyStreak}</Text>
                      <Text style={styles.careerKey}>BEST</Text>
                    </View>
                    <View style={styles.careerDivider} />
                    <View style={styles.careerCell}>
                      <Text style={styles.careerVal}>{meta.completedDailyDates.length}</Text>
                      <Text style={styles.careerKey}>CLEARS</Text>
                    </View>
                    {todayBestScore > 0 && (
                      <>
                        <View style={styles.careerDivider} />
                        <View style={styles.careerCell}>
                          <Text style={[styles.careerVal, styles.deckStatGold]}>
                            {formatScore(todayBestScore)}
                          </Text>
                          <Text style={styles.careerKey}>TODAY</Text>
                        </View>
                      </>
                    )}
                  </View>
                </View>
              </View>
            </View>
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom Dock — Single Primary Stitched Gold CTA ALWAYS Above the Fold */}
      <View
        style={[
          styles.stickyDock,
          { paddingBottom: Math.max(12, insets.bottom) },
        ]}
      >
        <View style={styles.stickyDockInner}>
          {tab === 'standard' ? (
            hasResumableRun && confirmStartKind === 'standard' ? (
              <View style={styles.replaceConfirmBox}>
                <Text style={styles.replaceConfirmText}>
                  Replace your active Ante {activeRun?.ante} run?
                </Text>
                <View style={styles.replaceConfirmRow}>
                  <View style={styles.replaceCancelWrap}>
                    <StitchedButton
                      testID="prism-cancel-start-run"
                      variant="dark"
                      size="md"
                      fullWidth
                      label="Cancel"
                      onPress={() => {
                        playPrismSfx('click');
                        clearConfirmStart();
                      }}
                    />
                  </View>
                  <View style={styles.replaceConfirmWrap}>
                    <StitchedButton
                      testID="prism-start-run"
                      variant="crimson"
                      size="md"
                      fullWidth
                      label="Replace Live Run?"
                      onPress={handleStartStandard}
                    />
                  </View>
                </View>
              </View>
            ) : (
              <StitchedButton
                testID="prism-start-run"
                variant="gold"
                size="md"
                fullWidth
                staples
                icon="lorc/crystal-shine"
                label={`Start Run · ${activeDeck.name}`}
                onPress={handleStartStandard}
              />
            )
          ) : hasResumableRun && confirmStartKind === 'daily' ? (
            <View style={styles.replaceConfirmBox}>
              <Text style={styles.replaceConfirmText}>
                Replace your active Ante {activeRun?.ante} run with Today&apos;s Daily?
              </Text>
              <View style={styles.replaceConfirmRow}>
                <View style={styles.replaceCancelWrap}>
                  <StitchedButton
                    testID="prism-cancel-start-daily"
                    variant="dark"
                    size="md"
                    fullWidth
                    label="Cancel"
                    onPress={() => {
                      playPrismSfx('click');
                      clearConfirmStart();
                    }}
                  />
                </View>
                <View style={styles.replaceConfirmWrap}>
                  <StitchedButton
                    testID="prism-start-daily"
                    variant="crimson"
                    size="md"
                    fullWidth
                    label="Replace Live Run?"
                    onPress={handleStartDaily}
                  />
                </View>
              </View>
            </View>
          ) : (
            <StitchedButton
              testID="prism-start-daily"
              variant="gold"
              size="md"
              fullWidth
              staples
              icon="lorc/rainbow-star"
              label={todayCleared ? "Replay Today's Daily" : "Play Today's Daily"}
              onPress={handleStartDaily}
            />
          )}
        </View>
      </View>

      {/* Portable Save Backup Modal — Corrugated Cardboard Clipboard */}
      <MotionModal
        visible={backupOpen}
        interactive={backupOpen}
        transparent
        onRequestClose={() => setBackupOpen(false)}
      >
        <View
          style={[
            styles.modalBackdrop,
            {
              paddingTop: Math.max(isCompactModalHeight ? 10 : 16, insets.top + 8),
              paddingBottom: Math.max(isCompactModalHeight ? 10 : 16, insets.bottom + 8),
              paddingLeft: Math.max(14, insets.left + 12),
              paddingRight: Math.max(14, insets.right + 12),
            },
          ]}
        >
          <View style={styles.modalFrameWrap}>
            <WashiTape variant="cream" angle={-2} width={66} height={14} style={styles.modalTapeTop} />
            <CorrugatedFrame
              innerTone="none"
              radius={18}
              framePadding={isCompactModalHeight ? 5 : 7}
              corrugatedDepth={6}
              showStackedPages={!isCompactModalHeight}
            >
              <View
                style={[
                  styles.modalCard,
                  isCompactModalHeight && styles.modalCardCompact,
                  { maxHeight: maxModalHeight },
                ]}
              >
                <PaperTextureLayer tone="felt" opacity={0.74} />
                <View style={styles.cardTopRim} pointerEvents="none" />

                <View style={styles.modalHeader}>
                  <View style={styles.modalTitleRow}>
                    <Icon name="lorc/scroll-unfurled" size={20} color={PRISM_THEME.gold} noShadow />
                    <Text style={styles.modalTitle}>Save Backup Code</Text>
                  </View>
                  <Pressable
                    testID="prism-backup-close"
                    accessibilityRole="button"
                    accessibilityLabel="Close Save Backup"
                    hitSlop={6}
                    onPress={() => setBackupOpen(false)}
                    style={styles.modalCloseBtn}
                  >
                    <Text style={styles.modalCloseText}>✕</Text>
                  </Pressable>
                </View>

                <ScrollView
                  style={styles.modalBodyScroll}
                  contentContainerStyle={[
                    styles.modalBodyContent,
                    isCompactModalHeight && styles.modalBodyContentCompact,
                  ]}
                  keyboardShouldPersistTaps="handled"
                  showsVerticalScrollIndicator={false}
                >
                  <Text style={styles.modalDesc}>
                    Move your career stats, unlocked decks, Daily streak, and active run between devices.
                  </Text>

                  <StitchedButton
                    testID="prism-backup-copy"
                    variant="gold"
                    size={isCompactModalHeight ? 'sm' : 'md'}
                    fullWidth
                    label={copiedBackup ? 'Copied Backup Code ✓' : 'Copy Backup Code'}
                    onPress={handleCopyBackup}
                  />

                  {exportedCode.length > 0 && (
                    <Text style={styles.codePreview} numberOfLines={2} ellipsizeMode="middle">
                      {exportedCode}
                    </Text>
                  )}

                  <View style={styles.modalDivider} />

                  <Text style={styles.sectionLabel}>PASTE &amp; RESTORE CODE</Text>
                  <TextInput
                    testID="prism-backup-input"
                    value={restoreInput}
                    onChangeText={setRestoreInput}
                    placeholder="Paste PRISM1:... backup code"
                    placeholderTextColor={PRISM_THEME.textMuted}
                    multiline
                    numberOfLines={3}
                    autoCapitalize="none"
                    autoCorrect={false}
                    style={[styles.restoreInput, isCompactModalHeight && styles.restoreInputCompact]}
                  />

                  <StitchedButton
                    testID="prism-backup-restore"
                    variant="teal"
                    size={isCompactModalHeight ? 'sm' : 'md'}
                    fullWidth
                    disabled={restoreInput.trim().length === 0}
                    label="Restore Backup"
                    onPress={handleRestoreBackup}
                  />

                  {restoreStatus && (
                    <View
                      style={[
                        styles.restoreStatusBox,
                        restoreStatus.ok ? styles.restoreOk : styles.restoreErr,
                      ]}
                    >
                      <Text style={styles.restoreStatusText}>{restoreStatus.message}</Text>
                    </View>
                  )}
                </ScrollView>
              </View>
            </CorrugatedFrame>
          </View>
        </View>
      </MotionModal>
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
  cardTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: PAPER_RIM.dark,
    zIndex: 5,
  },
  cardStitchInner: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  cardTapeTop: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 10,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 52,
    gap: 8,
    backgroundColor: 'rgba(11, 32, 28, 0.72)',
    borderBottomWidth: 1.5,
    borderBottomColor: PRISM_THEME.stitchFelt,
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.feltDeep,
  },
  headerBackText: {
    fontSize: 13,
    fontWeight: '800',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 2.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 6,
    paddingBottom: 20,
    alignItems: 'center',
  },
  innerWrap: {
    width: '100%',
    maxWidth: 640,
    gap: 12,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(242, 201, 76, 0.14)',
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    color: PRISM_THEME.textPrimary,
  },
  dismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  dismissText: {
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  resumeCard: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.econGreen,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 12,
    paddingTop: 14,
    gap: 10,
    marginTop: 4,
    ...PAPER_SHADOW.sm,
  },
  resumeTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  resumeMetaWrap: {
    flex: 1,
    gap: 2,
  },
  liveTagRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  liveTagLabel: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.econGreen,
    letterSpacing: 0.7,
  },
  resumeDeckName: {
    fontSize: 14,
    fontWeight: '800',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  resumeSub: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  resumeActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  resumePrimaryWrap: {
    flex: 1,
    minWidth: 0,
  },
  confirmAbandonRow: {
    flexDirection: 'row',
    gap: 6,
  },
  sectionStack: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: PRISM_THEME.textMuted,
  },
  labToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 32,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PRISM_THEME.goldDark,
    backgroundColor: PRISM_THEME.feltSurface,
  },
  labToggleActive: {
    backgroundColor: PRISM_THEME.gold,
    borderColor: '#FFF3C4',
  },
  labToggleText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  labToggleTextActive: {
    color: PRISM_THEME.feltBg,
  },
  deckStrip: {
    flexDirection: 'row',
    gap: 6,
  },
  deckChip: {
    flex: 1,
    minHeight: 68,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingVertical: 7,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    ...PAPER_SHADOW.sm,
  },
  deckChipActive: {
    backgroundColor: PRISM_THEME.feltElevated,
    borderColor: PRISM_THEME.gold,
    borderBottomColor: PRISM_THEME.goldEdge,
  },
  deckChipLocked: {
    opacity: 0.48,
    borderBottomWidth: 1.5,
  },
  deckChipIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  deckChipStarDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1,
    borderColor: PAPER.stickerWhite,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckChipStarText: {
    fontSize: 9,
    fontWeight: '900',
    color: PAPER.ink,
  },
  deckChipLabel: {
    fontSize: 11,
    fontWeight: '800',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
  },
  deckChipLabelActive: {
    color: PRISM_THEME.textPrimary,
  },
  deckChipLabelLocked: {
    color: PRISM_THEME.textMuted,
  },
  activeDeckCard: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 4,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 14,
    gap: 12,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  activeDeckTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    zIndex: 2,
  },
  activeDeckEmblem: {
    width: 44,
    height: 44,
    borderRadius: 11,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeDeckTitleBlock: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  activeDeckNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  activeDeckName: {
    fontSize: 16,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
    flexShrink: 1,
  },
  winInlineText: {
    fontSize: 12,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  labPill: {
    backgroundColor: 'rgba(76, 195, 247, 0.2)',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  labPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.chipsBlue,
  },
  activeDeckPerk: {
    fontSize: 13,
    lineHeight: 18,
    color: PRISM_THEME.textMuted,
  },
  deckStatsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexWrap: 'wrap',
    gap: 6,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
    zIndex: 2,
  },
  deckStatText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  deckStatNum: {
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  deckStatSep: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
  },
  deckStatGold: {
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
    fontWeight: '900',
  },
  unlockHintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 4,
  },
  unlockHintText: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.chipsBlue,
  },
  seedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  seedInput: {
    flex: 1,
    minWidth: 0,
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textPrimary,
    letterSpacing: 0.8,
  },
  careerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  careerCell: {
    flex: 1,
    alignItems: 'center',
  },
  careerDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(56, 94, 86, 0.5)',
  },
  careerVal: {
    fontSize: 15,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  careerKey: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    marginTop: 1,
  },
  tutorialLinkBtn: {
    alignSelf: 'center',
    minHeight: 40,
    paddingHorizontal: 14,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  tutorialLinkText: {
    fontSize: 13,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
  },
  stickyDock: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: PRISM_THEME.feltDeep,
    borderTopWidth: 1.5,
    borderTopColor: PRISM_THEME.stitchFelt,
    alignItems: 'center',
  },
  stickyDockInner: {
    width: '100%',
    maxWidth: 640,
  },
  dailyHeroCard: {
    position: 'relative',
    marginTop: 6,
  },
  dailyHeroBody: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.goldDark,
    borderBottomWidth: 4,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 16,
    paddingTop: 18,
    gap: 14,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  dailyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    zIndex: 2,
  },
  dailyDateText: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.gold,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  dailyStatusText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.chipsBlue,
    fontFamily: MONO_FONT,
  },
  dailyStatusTextDone: {
    color: PRISM_THEME.econGreen,
  },
  dailyHeadline: {
    fontSize: 19,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
    zIndex: 2,
  },
  mutatorSpotlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 2,
  },
  mutatorIconBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutatorTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 4,
  },
  mutatorRibbonText: {
    fontSize: 10,
    letterSpacing: 0.7,
    fontWeight: '900',
  },
  mutatorName: {
    fontSize: 16,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  mutatorDesc: {
    fontSize: 12,
    lineHeight: 17,
    color: PRISM_THEME.textMuted,
  },
  dailyStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
    zIndex: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 18, 15, 0.8)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalFrameWrap: {
    width: '100%',
    maxWidth: 468,
    position: 'relative',
  },
  modalTapeTop: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    zIndex: 12,
  },
  modalCard: {
    position: 'relative',
    width: '100%',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.goldDark,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
  },
  modalCardCompact: {
    padding: 12,
    gap: 8,
  },
  modalBodyScroll: {
    flexShrink: 1,
    minHeight: 0,
    zIndex: 2,
  },
  modalBodyContent: {
    gap: 12,
  },
  modalBodyContentCompact: {
    gap: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 9,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
    borderBottomWidth: 3,
    borderBottomColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: '900',
    color: PAPER.ink,
  },
  modalDesc: {
    fontSize: 12,
    lineHeight: 18,
    color: PRISM_THEME.textMuted,
  },
  codePreview: {
    fontSize: 11,
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textMuted,
    backgroundColor: PRISM_THEME.feltDeep,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    borderRadius: 8,
    padding: 10,
  },
  modalDivider: {
    height: 0,
    borderTopWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    marginVertical: 2,
  },
  restoreInput: {
    minHeight: 72,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltDeep,
    padding: 10,
    fontSize: 12,
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textPrimary,
    textAlignVertical: 'top',
  },
  restoreInputCompact: {
    minHeight: 54,
    padding: 8,
  },
  restoreStatusBox: {
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
  },
  restoreOk: {
    backgroundColor: 'rgba(56, 217, 155, 0.16)',
  },
  restoreErr: {
    backgroundColor: 'rgba(201, 59, 54, 0.2)',
  },
  restoreStatusText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  replaceConfirmBox: {
    gap: 8,
  },
  replaceConfirmText: {
    fontSize: 13,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
    textAlign: 'center',
  },
  replaceConfirmRow: {
    flexDirection: 'row',
    gap: 10,
  },
  replaceCancelWrap: {
    flex: 1,
  },
  replaceConfirmWrap: {
    flex: 1.4,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});

export default PrismSetup;
