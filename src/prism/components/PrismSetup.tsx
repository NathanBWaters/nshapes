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
import React, { useContext, useEffect, useRef, useState } from 'react';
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
import { MONO_FONT } from '@/utils/fonts';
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
  const { height } = useWindowDimensions();
  const isCompactModalHeight = height < 520;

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
            <Icon name="lorc/crystal-shine" size={19} color={PRISM_THEME.gold} noShadow />
            <Text style={styles.brandTitle}>PRISM DECK</Text>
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
          <Icon name="lorc/scroll-unfurled" size={18} color={PRISM_THEME.textMuted} noShadow />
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
            <View style={styles.sharedBanner}>
              <Icon name="delapouite/sparkles" size={15} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.sharedBannerText}>{sharedBannerText}</Text>
            </View>
          )}

          {/* Active Run Resume Strip */}
          {hasResumableRun && activeRun && (
            <View style={styles.resumeCard}>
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
                <Pressable
                  testID="prism-resume-run"
                  accessibilityRole="button"
                  onPress={() => {
                    playPrismSfx('play');
                    onResumeRun();
                  }}
                  style={({ pressed }) => [styles.resumePrimaryBtn, pressed && styles.pressed, webPointer]}
                >
                  <Text style={styles.resumePrimaryText}>
                    Resume Ante {activeRun.ante} · ${activeRun.gold}
                  </Text>
                </Pressable>

                {!confirmingAbandon ? (
                  <Pressable
                    testID="prism-abandon-run"
                    accessibilityRole="button"
                    onPress={handleFirstAbandonTap}
                    style={({ pressed }) => [styles.abandonBtn, pressed && styles.pressed, webPointer]}
                  >
                    <Text style={styles.abandonBtnText}>Abandon</Text>
                  </Pressable>
                ) : (
                  <View style={styles.confirmAbandonRow}>
                    <Pressable
                      accessibilityRole="button"
                      onPress={handleCancelAbandon}
                      style={({ pressed }) => [styles.cancelSmallBtn, pressed && styles.pressed, webPointer]}
                    >
                      <Text style={styles.cancelSmallText}>Keep</Text>
                    </Pressable>
                    <Pressable
                      testID="prism-confirm-abandon"
                      accessibilityRole="button"
                      onPress={handleConfirmAbandon}
                      style={({ pressed }) => [styles.confirmAbandonBtn, pressed && styles.pressed, webPointer]}
                    >
                      <Text style={styles.confirmAbandonText}>Confirm?</Text>
                    </Pressable>
                  </View>
                )}
              </View>
            </View>
          )}

          {/* Mode Segmented Switcher (quiet emerald-gold active pill so Start Run is the ONLY bright yellow CTA) */}
          <View style={styles.tabBar}>
            <Pressable
              testID="prism-tab-standard"
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'standard' }}
              onPress={() => {
                playPrismSfx('click');
                clearConfirmStart();
                setTab('standard');
              }}
              style={[styles.tabBtn, tab === 'standard' && styles.tabBtnActive, webPointer]}
            >
              <Icon
                name="delapouite/prism"
                size={16}
                color={tab === 'standard' ? PRISM_THEME.gold : PRISM_THEME.textMuted}
                noShadow
              />
              <Text style={[styles.tabText, tab === 'standard' && styles.tabTextActive]}>
                Standard Run
              </Text>
            </Pressable>

            <Pressable
              testID="prism-tab-daily"
              accessibilityRole="button"
              accessibilityState={{ selected: tab === 'daily' }}
              onPress={() => {
                playPrismSfx('click');
                clearConfirmStart();
                setTab('daily');
              }}
              style={[styles.tabBtn, tab === 'daily' && styles.tabBtnActive, webPointer]}
            >
              <Icon
                name="lorc/rainbow-star"
                size={16}
                color={tab === 'daily' ? PRISM_THEME.gold : PRISM_THEME.textMuted}
                noShadow
              />
              <Text style={[styles.tabText, tab === 'daily' && styles.tabTextActive]}>
                Daily Challenge
              </Text>
              {todayCleared && (
                <View style={styles.clearedDot}>
                  <Text style={styles.clearedDotText}>✓</Text>
                </View>
              )}
            </Pressable>
          </View>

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

              {/* Active Deck Detail Card (single flat container, zero duplicated stats) */}
              <View style={styles.activeDeckCard}>
                <View style={styles.activeDeckTop}>
                  <View
                    style={[
                      styles.activeDeckEmblem,
                      { backgroundColor: 'rgba(11, 31, 28, 0.65)' },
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

                {/* Crisp Non-Duplicated Stat Strip (flat recessed tint, zero inner borders) */}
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
                <Pressable
                  testID="prism-seed-random"
                  accessibilityRole="button"
                  accessibilityLabel="Randomize Seed"
                  onPress={() => {
                    playPrismSfx('reroll');
                    setSeedInput(generateRandomSeed());
                  }}
                  style={({ pressed }) => [styles.randomBtn, pressed && styles.pressed, webPointer]}
                >
                  <Icon name="delapouite/rolling-dices" size={18} color={PRISM_THEME.gold} noShadow />
                  <Text style={styles.randomBtnText}>Roll</Text>
                </Pressable>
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
            /* Daily Challenge Tab (depth-1 flattened card, zero nested boxes) */
            <View style={styles.sectionStack}>
              <View style={styles.dailyHeroCard}>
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

                {/* Mutator Spotlight (recessed tint, zero inner border) */}
                <View style={styles.mutatorSpotlight}>
                  <View style={styles.mutatorIconBox}>
                    <Icon name={dailyMutator.icon} size={26} color={dailyMutator.accentColor} noShadow />
                  </View>
                  <View style={styles.mutatorTextWrap}>
                    <Text style={styles.mutatorEyebrow}>TODAY&apos;S DAILY MUTATOR</Text>
                    <Text style={styles.mutatorName}>{dailyMutator.name}</Text>
                    <Text style={styles.mutatorDesc}>{dailyMutator.description}</Text>
                  </View>
                </View>

                {/* Daily Stats Row (flat inline columns) */}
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
          )}
        </View>
      </ScrollView>

      {/* Sticky Bottom Dock — Single Primary Action Yellow CTA ALWAYS Above the Fold */}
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
                  <Pressable
                    testID="prism-cancel-start-run"
                    accessibilityRole="button"
                    onPress={() => {
                      playPrismSfx('click');
                      clearConfirmStart();
                    }}
                    style={({ pressed }) => [styles.replaceCancelBtn, pressed && styles.pressed, webPointer]}
                  >
                    <Text style={styles.replaceCancelText}>Cancel</Text>
                  </Pressable>
                  <Pressable
                    testID="prism-start-run"
                    accessibilityRole="button"
                    onPress={handleStartStandard}
                    style={({ pressed }) => [styles.replaceConfirmBtn, pressed && styles.pressed, webPointer]}
                  >
                    <Text style={styles.replaceConfirmBtnText}>Replace Live Run?</Text>
                  </Pressable>
                </View>
              </View>
            ) : (
              <Pressable
                testID="prism-start-run"
                accessibilityRole="button"
                onPress={handleStartStandard}
                style={({ pressed }) => [styles.primaryBrassBtn, pressed && styles.pressed, webPointer]}
              >
                <Icon name="lorc/crystal-shine" size={20} color={PRISM_THEME.feltBg} noShadow />
                <Text style={styles.primaryBrassText} numberOfLines={1}>
                  Start Run · {activeDeck.name}
                </Text>
              </Pressable>
            )
          ) : hasResumableRun && confirmStartKind === 'daily' ? (
            <View style={styles.replaceConfirmBox}>
              <Text style={styles.replaceConfirmText}>
                Replace your active Ante {activeRun?.ante} run with Today&apos;s Daily?
              </Text>
              <View style={styles.replaceConfirmRow}>
                <Pressable
                  testID="prism-cancel-start-daily"
                  accessibilityRole="button"
                  onPress={() => {
                    playPrismSfx('click');
                    clearConfirmStart();
                  }}
                  style={({ pressed }) => [styles.replaceCancelBtn, pressed && styles.pressed, webPointer]}
                >
                  <Text style={styles.replaceCancelText}>Cancel</Text>
                </Pressable>
                <Pressable
                  testID="prism-start-daily"
                  accessibilityRole="button"
                  onPress={handleStartDaily}
                  style={({ pressed }) => [styles.replaceConfirmBtn, pressed && styles.pressed, webPointer]}
                >
                  <Text style={styles.replaceConfirmBtnText}>Replace Live Run?</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <Pressable
              testID="prism-start-daily"
              accessibilityRole="button"
              onPress={handleStartDaily}
              style={({ pressed }) => [styles.primaryBrassBtn, pressed && styles.pressed, webPointer]}
            >
              <Icon name="lorc/rainbow-star" size={20} color={PRISM_THEME.feltBg} noShadow />
              <Text style={styles.primaryBrassText} numberOfLines={1}>
                {todayCleared ? "Replay Today's Daily" : "Play Today's Daily"}
              </Text>
            </Pressable>
          )}
        </View>
      </View>

      {/* Portable Save Backup Modal */}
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
          <View style={[styles.modalCard, isCompactModalHeight && styles.modalCardCompact]}>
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

              <Pressable
                testID="prism-backup-copy"
                accessibilityRole="button"
                onPress={handleCopyBackup}
                style={({ pressed }) => [
                  styles.primaryBrassBtn,
                  isCompactModalHeight && styles.modalActionBtnCompact,
                  pressed && styles.pressed,
                  webPointer,
                ]}
              >
                <Text style={styles.primaryBrassText}>
                  {copiedBackup ? 'Copied Backup Code ✓' : 'Copy Backup Code'}
                </Text>
              </Pressable>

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

              <Pressable
                testID="prism-backup-restore"
                accessibilityRole="button"
                disabled={restoreInput.trim().length === 0}
                onPress={handleRestoreBackup}
                style={({ pressed }) => [
                  styles.restoreBtn,
                  isCompactModalHeight && styles.modalActionBtnCompact,
                  restoreInput.trim().length === 0 && styles.btnDisabled,
                  pressed && restoreInput.trim().length > 0 && styles.pressed,
                  restoreInput.trim().length > 0 && webPointer,
                ]}
              >
                <Text style={styles.restoreBtnText}>Restore Backup</Text>
              </Pressable>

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
        </View>
      </MotionModal>
    </View>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: PRISM_THEME.feltBg,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 52,
    gap: 8,
  },
  headerBackBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 38,
    paddingHorizontal: 10,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 253, 247, 0.06)',
  },
  headerBackText: {
    fontSize: 13,
    fontWeight: '700',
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
    gap: 6,
  },
  brandTitle: {
    fontSize: 17,
    fontWeight: '900',
    letterSpacing: 1.5,
    color: PRISM_THEME.gold,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 253, 247, 0.06)',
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
  sharedBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: 'rgba(56, 189, 248, 0.14)',
  },
  sharedBannerText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  resumeCard: {
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.econGreen,
    padding: 12,
    gap: 10,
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
    color: PRISM_THEME.econGreen,
    letterSpacing: 0.7,
  },
  resumeDeckName: {
    fontSize: 14,
    fontWeight: '800',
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
    gap: 8,
  },
  resumePrimaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.econGreen,
    borderBottomWidth: 3,
    borderBottomColor: '#059669',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  resumePrimaryText: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
  },
  abandonBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 10,
    backgroundColor: 'rgba(220, 38, 38, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  abandonBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: '#FCA5A5',
  },
  confirmAbandonRow: {
    flexDirection: 'row',
    gap: 6,
  },
  cancelSmallBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelSmallText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  confirmAbandonBtn: {
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.danger,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmAbandonText: {
    fontSize: 12,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 12,
    padding: 4,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 8,
  },
  tabBtnActive: {
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1,
    borderColor: 'rgba(255, 222, 0, 0.42)',
  },
  tabText: {
    fontSize: 13,
    fontWeight: '800',
    color: PRISM_THEME.textMuted,
  },
  tabTextActive: {
    color: PRISM_THEME.textPrimary,
  },
  clearedDot: {
    width: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: PRISM_THEME.econGreen,
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearedDotText: {
    fontSize: 11,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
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
    borderColor: 'rgba(56, 94, 86, 0.65)',
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingVertical: 7,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  deckChipActive: {
    backgroundColor: PRISM_THEME.feltElevated,
    borderColor: PRISM_THEME.gold,
    borderBottomColor: PRISM_THEME.goldDark,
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
    alignItems: 'center',
    justifyContent: 'center',
  },
  deckChipStarText: {
    fontSize: 9,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
  },
  deckChipLabel: {
    fontSize: 11,
    fontWeight: '800',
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
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(56, 94, 86, 0.7)',
    padding: 14,
    gap: 12,
  },
  activeDeckTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  activeDeckEmblem: {
    width: 44,
    height: 44,
    borderRadius: 11,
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
    backgroundColor: 'rgba(56, 189, 248, 0.2)',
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
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 10,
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
    borderRadius: 12,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    backgroundColor: PRISM_THEME.feltDeep,
    paddingHorizontal: 12,
    fontSize: 13,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textPrimary,
    letterSpacing: 0.8,
  },
  randomBtn: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  randomBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  careerStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(11, 31, 28, 0.5)',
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
    borderTopWidth: 1,
    borderTopColor: 'rgba(56, 94, 86, 0.55)',
    alignItems: 'center',
  },
  stickyDockInner: {
    width: '100%',
    maxWidth: 640,
  },
  primaryBrassBtn: {
    minHeight: 52,
    borderRadius: 14,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 2,
    borderColor: '#FFF3C4',
    borderBottomWidth: 4,
    borderBottomColor: PRISM_THEME.goldDark,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 16,
  },
  primaryBrassText: {
    fontSize: 16,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
    letterSpacing: 0.3,
    flexShrink: 1,
  },
  dailyHeroCard: {
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: 'rgba(200, 155, 30, 0.45)',
    padding: 16,
    gap: 14,
  },
  dailyTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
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
    color: PRISM_THEME.textPrimary,
  },
  mutatorSpotlight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltDeep,
  },
  mutatorIconBox: {
    width: 46,
    height: 46,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mutatorTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  mutatorEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: PRISM_THEME.gold,
  },
  mutatorName: {
    fontSize: 16,
    fontWeight: '900',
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
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 6,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(4, 12, 10, 0.78)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '92%',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.goldDark,
    padding: 18,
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
  },
  modalBodyContent: {
    gap: 12,
  },
  modalBodyContentCompact: {
    gap: 8,
  },
  modalActionBtnCompact: {
    minHeight: 42,
    paddingVertical: 8,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
  },
  modalCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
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
    borderRadius: 8,
    padding: 10,
  },
  modalDivider: {
    height: 1,
    backgroundColor: 'rgba(56, 94, 86, 0.6)',
    marginVertical: 2,
  },
  restoreInput: {
    minHeight: 72,
    borderRadius: 10,
    borderWidth: 1,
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
  restoreBtn: {
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltElevated,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.chipsBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreBtnText: {
    fontSize: 14,
    fontWeight: '800',
    color: PRISM_THEME.chipsBlue,
  },
  restoreStatusBox: {
    padding: 10,
    borderRadius: 10,
  },
  restoreOk: {
    backgroundColor: 'rgba(52, 211, 153, 0.16)',
  },
  restoreErr: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
  },
  restoreStatusText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  btnDisabled: {
    opacity: 0.45,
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
  replaceCancelBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.feltElevated,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replaceCancelText: {
    fontSize: 14,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  replaceConfirmBtn: {
    flex: 1.4,
    minHeight: 46,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.danger,
    borderBottomWidth: 3,
    borderBottomColor: '#991B1B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  replaceConfirmBtnText: {
    fontSize: 14,
    fontWeight: '900',
    color: '#FFFFFF',
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});

export default PrismSetup;
