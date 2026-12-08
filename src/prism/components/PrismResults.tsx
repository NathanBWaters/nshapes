/**
 * Prism Deck — Victory (Ante 8), Defeat, & Endless Summary Screen.
 *
 * Single primary CTA hierarchy, zero nested bordered boxes, tabular stats summary,
 * and 1-tap Spoiler-Free Share Card.
 */
import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import {
  PaperRibbon,
  PaperTextureLayer,
  PaperTitle,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  DAILY_MUTATOR_BY_ID,
  STARTER_DECK_BY_ID,
  VICTORY_ANTE,
  VOUCHER_BY_ID,
  formatShareCard,
} from '@/prism';
import type { PrismRun, StarterDeckId } from '@/prism';
import PrismJokerBelt from './PrismJokerBelt';
import { PRISM_THEME, formatScore, playPrismSfx } from './prismTheme';

export interface PrismResultsProps {
  run: PrismRun;
  newlyUnlockedDecks: StarterDeckId[];
  storageWarning?: string | null;
  onDismissStorageWarning?: () => void;
  onContinueEndless?: () => void;
  onReplaySeed: () => void;
  onNewRun: () => void;
  onMainMenu: () => void;
}

const getWebBaseUrl = (): string | undefined => {
  if (Platform.OS === 'web' && typeof window !== 'undefined' && window.location?.origin) {
    const cleanPath = (window.location.pathname ?? '')
      .replace(/\/index\.html$/i, '')
      .replace(/\/+$/, '');
    return `${window.location.origin}${cleanPath}`;
  }
  return undefined;
};

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

const PrismResults: React.FC<PrismResultsProps> = ({
  run,
  newlyUnlockedDecks,
  storageWarning,
  onDismissStorageWarning,
  onContinueEndless,
  onReplaySeed,
  onNewRun,
  onMainMenu,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const isVictory = run.phase === 'victory';
  const isEndlessLegend = run.phase === 'defeat' && run.isEndless;
  const showEndlessPrimary = Boolean(isVictory && onContinueEndless);

  const deckDef = STARTER_DECK_BY_ID[run.deckId] ?? STARTER_DECK_BY_ID.classic_prism;
  const mutatorDef = run.dailyMutatorId ? DAILY_MUTATOR_BY_ID[run.dailyMutatorId] : null;

  const shareText = useMemo(
    () => formatShareCard(run, getWebBaseUrl()),
    [run]
  );

  const hero = isVictory
    ? {
        icon: 'lorc/crown' as const,
        accent: PRISM_THEME.gold,
        title: 'VICTORY!',
        subtitle: `Ante ${VICTORY_ANTE} Boss Defeated · ${deckDef.name}`,
      }
    : isEndlessLegend
      ? {
          icon: 'lorc/star-swirl' as const,
          accent: PRISM_THEME.xMultPurple,
          title: 'ENDLESS LEGEND',
          subtitle: `Reached Endless Ante ${run.ante} · ${deckDef.name}`,
        }
      : {
          icon: 'lorc/skull-crack' as const,
          accent: PRISM_THEME.multRed,
          title: 'RUN ENDED',
          subtitle: run.abandoned
            ? `Abandoned at Ante ${run.ante} · ${deckDef.name}`
            : `Stopped at Ante ${run.ante} · ${deckDef.name}`,
        };

  const handleCopyShare = async () => {
    const ok = await copyToClipboard(shareText);
    playPrismSfx(ok ? 'buy' : 'invalid');
    if (!ok) return;
    setCopied(true);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopied(false), 3200);
  };

  const hasFinalBuild = run.charms.length > 0 || run.vouchers.length > 0;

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
      <PaperTextureLayer tone="felt" opacity={0.85} />
      <View style={styles.tableTrimStitch} pointerEvents="none" />

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.innerWrap}>
          {/* Non-blocking Storage Warning Banner */}
          {storageWarning && (
            <View style={styles.warningBanner} testID="prism-results-storage-warning">
              <Icon name="lorc/laser-warning" size={16} color={PRISM_THEME.gold} noShadow />
              <Text style={styles.warningText}>
                Save storage warning ({storageWarning}). Copy your Share Card or use Backup in Setup.
              </Text>
              {onDismissStorageWarning && (
                <Pressable
                  accessibilityRole="button"
                  onPress={onDismissStorageWarning}
                  style={styles.warningDismissBtn}
                >
                  <Text style={styles.warningDismissText}>OK</Text>
                </Pressable>
              )}
            </View>
          )}

          {/* Outcome Hero Medallion + Die-Cut PaperTitle + Victory/Daily Ribbon */}
          <View style={styles.heroBlock}>
            <View style={[styles.heroIconWrap, { borderColor: hero.accent }]}>
              <Icon name={hero.icon} size={36} color={hero.accent} noShadow />
            </View>
            <PaperTitle
              text={hero.title}
              size="lg"
              color={hero.accent}
              outlineColor={PAPER.ink}
              extrudeColor="#081A16"
              wrap
            />
            {isVictory ? (
              <PaperRibbon
                tone="gold"
                size="sm"
                notches="both"
                foldedTails
                stitched
                label={hero.subtitle}
                textStyle={styles.victoryRibbonText}
              />
            ) : (
              <Text style={styles.heroSubtitle}>{hero.subtitle}</Text>
            )}

            {run.isDaily && run.dailyDate && (
              <PaperRibbon
                tone="cream"
                size="xs"
                notches="both"
                stitched
                icon="lorc/rainbow-star"
                label={`Daily ${run.dailyDate}${mutatorDef ? ` · ${mutatorDef.name}` : ''}`}
                style={styles.dailyRibbon}
              />
            )}
          </View>

          {/* Newly Unlocked Starter Decks */}
          {newlyUnlockedDecks.length > 0 && (
            <View style={styles.unlockOuter}>
              <WashiTape variant="gold" angle={-2} width={60} height={14} style={styles.cardTapeTop} />
              <View style={styles.unlockBanner} testID="prism-results-unlocks">
                <View style={styles.unlockHeader}>
                  <Icon name="lorc/trophy" size={16} color={PRISM_THEME.gold} noShadow />
                  <Text style={styles.unlockTitle}>
                    NEW STARTER DECK{newlyUnlockedDecks.length > 1 ? 'S' : ''} UNLOCKED!
                  </Text>
                </View>
                {newlyUnlockedDecks.map(deckId => {
                  const unlocked = STARTER_DECK_BY_ID[deckId];
                  if (!unlocked) return null;
                  return (
                    <View key={deckId} style={styles.unlockRow}>
                      <Icon name={unlocked.icon} size={18} color={unlocked.accentColor} noShadow />
                      <View style={styles.unlockRowText}>
                        <Text style={styles.unlockDeckName}>{unlocked.name}</Text>
                        <Text style={styles.unlockDeckDesc}>{unlocked.description}</Text>
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Unified 3×2 Tabular Run Stats Plate */}
          <View style={styles.statsPlate}>
            <PaperTextureLayer tone="felt" opacity={0.45} />
            <View style={styles.cardTopRim} pointerEvents="none" />
            <View style={styles.cardStitchInner} pointerEvents="none" />
            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <Text style={styles.statValue}>
                  {run.isEndless ? `E${run.ante}` : `${run.ante}/${VICTORY_ANTE}`}
                </Text>
                <Text style={styles.statLabel}>ANTE</Text>
              </View>
              <View style={styles.statVertDivider} />
              <View style={styles.statCell}>
                <Text style={[styles.statValue, { color: PRISM_THEME.gold }]}>
                  {formatScore(run.stats.bestSingleSet)}
                </Text>
                <Text style={styles.statLabel}>BEST MATCH</Text>
              </View>
              <View style={styles.statVertDivider} />
              <View style={styles.statCell}>
                <Text style={[styles.statValue, { color: PRISM_THEME.econGreen }]}>
                  ${run.stats.totalGoldEarned}
                </Text>
                <Text style={styles.statLabel}>GOLD</Text>
              </View>
            </View>

            <View style={styles.statsHorizDivider} />

            <View style={styles.statsRow}>
              <View style={styles.statCell}>
                <Text style={styles.statValue}>{run.stats.setsPlayed}</Text>
                <Text style={styles.statLabel}>MATCHES</Text>
              </View>
              <View style={styles.statVertDivider} />
              <View style={styles.statCell}>
                <Text style={styles.statValue}>{run.stats.blindsCleared}</Text>
                <Text style={styles.statLabel}>BLINDS</Text>
              </View>
              <View style={styles.statVertDivider} />
              <View style={styles.statCell}>
                <Text style={styles.statValueSeed} numberOfLines={1}>
                  {run.seed}
                </Text>
                <Text style={styles.statLabel}>SEED</Text>
              </View>
            </View>
          </View>

          {/* Final Charm Belt & Vouchers (hidden when empty) */}
          {hasFinalBuild && (
            <View style={styles.beltWrap}>
              <Text style={styles.sectionLabel}>FINAL BUILD</Text>
              {run.charms.length > 0 && <PrismJokerBelt run={run} compact />}
              {run.vouchers.length > 0 && (
                <View style={styles.vouchersRow}>
                  {run.vouchers.map(vId => {
                    const v = VOUCHER_BY_ID[vId];
                    return (
                      <View key={vId} style={styles.voucherChip}>
                        <Icon name={v.icon} size={13} color={v.accentColor} noShadow />
                        <Text style={styles.voucherChipText}>{v.name}</Text>
                      </View>
                    );
                  })}
                </View>
              )}
            </View>
          )}

          {/* 1-Tap Spoiler-Free Share Postcard pinned with Washi Tape */}
          <View style={styles.shareOuter}>
            <WashiTape variant="stripe" angle={2} width={64} height={15} style={styles.cardTapeTop} />
            <View style={styles.shareCard}>
              <PaperTextureLayer tone="felt" opacity={0.45} />
              <View style={styles.cardTopRim} pointerEvents="none" />
              <View style={styles.shareHeaderRow}>
                <Text style={styles.sectionLabel}>SPOILER-FREE SHARE CARD</Text>
                <Text style={styles.shareSubNote}>Includes Seed link</Text>
              </View>
              <View style={styles.sharePreviewBox}>
                <Text style={styles.sharePreviewText}>{shareText}</Text>
              </View>
              <StitchedButton
                testID="prism-share-run"
                variant={copied ? 'teal' : 'kraft'}
                size="md"
                fullWidth
                icon={copied ? 'lorc/checked-shield' : 'delapouite/scroll-quill'}
                label={copied ? 'Copied Share Card!' : 'Copy Share Card'}
                onPress={handleCopyShare}
              />
            </View>
          </View>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Dock — Strictly ONE Stitched Gold Primary CTA */}
      <View
        style={[
          styles.stickyDock,
          { paddingBottom: Math.max(12, insets.bottom) },
        ]}
      >
        <View style={styles.stickyDockInner}>
          {showEndlessPrimary && onContinueEndless ? (
            <StitchedButton
              testID="prism-continue-endless"
              variant="gold"
              size="md"
              fullWidth
              staples
              icon="various-artists/infinity"
              label="Continue Endless (Ante 9+) →"
              onPress={() => {
                playPrismSfx('big_hit');
                onContinueEndless();
              }}
            />
          ) : (
            <StitchedButton
              testID="prism-new-run"
              variant="gold"
              size="md"
              fullWidth
              staples
              label="New Run"
              onPress={() => {
                playPrismSfx('click');
                onNewRun();
              }}
            />
          )}

          <View style={styles.secondaryRow}>
            {showEndlessPrimary && (
              <View style={styles.secondaryWrap}>
                <StitchedButton
                  testID="prism-new-run"
                  variant="dark"
                  size="md"
                  fullWidth
                  label="New Run"
                  textStyle={styles.secondaryBtnText}
                  onPress={() => {
                    playPrismSfx('click');
                    onNewRun();
                  }}
                />
              </View>
            )}

            <View style={styles.secondaryWrap}>
              <StitchedButton
                testID="prism-replay-seed"
                variant="teal"
                size="md"
                fullWidth
                icon="lorc/cycle"
                label="Replay Seed"
                textStyle={styles.secondaryBtnText}
                onPress={() => {
                  playPrismSfx('play');
                  onReplaySeed();
                }}
              />
            </View>

            <View style={styles.secondaryWrap}>
              <StitchedButton
                testID="prism-results-menu"
                variant="dark"
                size="md"
                fullWidth
                label="Main Menu"
                textStyle={styles.secondaryBtnText}
                onPress={() => {
                  playPrismSfx('click');
                  onMainMenu();
                }}
              />
            </View>
          </View>
        </View>
      </View>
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
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  cardTapeTop: {
    position: 'absolute',
    top: -7,
    alignSelf: 'center',
    zIndex: 12,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 22,
    alignItems: 'center',
  },
  innerWrap: {
    width: '100%',
    maxWidth: 640,
    gap: 14,
  },
  warningBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: 10,
    borderRadius: 12,
    backgroundColor: 'rgba(242, 199, 68, 0.14)',
  },
  warningText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  warningDismissBtn: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltElevated,
  },
  warningDismissText: {
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  heroBlock: {
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
  },
  heroIconWrap: {
    width: 66,
    height: 66,
    borderRadius: 33,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 2,
    borderBottomWidth: 4,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  heroSubtitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
  },
  victoryRibbonText: {
    fontSize: 12,
    letterSpacing: 0.3,
  },
  dailyRibbon: {
    alignSelf: 'center',
    marginTop: 2,
  },
  unlockOuter: {
    position: 'relative',
    marginTop: 5,
  },
  unlockBanner: {
    backgroundColor: 'rgba(242, 199, 68, 0.14)',
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.gold,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.goldEdge,
    padding: 12,
    paddingTop: 15,
    gap: 8,
  },
  unlockHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  unlockTitle: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    letterSpacing: 1,
    color: PRISM_THEME.gold,
  },
  unlockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    padding: 9,
  },
  unlockRowText: {
    flex: 1,
    minWidth: 0,
  },
  unlockDeckName: {
    fontSize: 14,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  unlockDeckDesc: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    marginTop: 2,
  },
  statsPlate: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    paddingVertical: 11,
    paddingHorizontal: 8,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    zIndex: 2,
  },
  statCell: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  statVertDivider: {
    width: 1,
    height: 28,
    backgroundColor: PRISM_THEME.stitchFelt,
  },
  statsHorizDivider: {
    height: 0,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    marginVertical: 6,
    marginHorizontal: 8,
    zIndex: 2,
  },
  statValue: {
    fontSize: 17,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
    fontVariant: ['tabular-nums'],
  },
  statValueSeed: {
    fontSize: 12,
    fontWeight: '900',
    color: PRISM_THEME.chipsBlue,
    fontFamily: MONO_FONT,
    letterSpacing: 0.4,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    marginTop: 2,
  },
  beltWrap: {
    gap: 7,
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    letterSpacing: 1,
    color: PRISM_THEME.textMuted,
  },
  vouchersRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  voucherChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 8,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
  },
  voucherChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  shareOuter: {
    position: 'relative',
    marginTop: 5,
  },
  shareCard: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.feltBorder,
    borderBottomWidth: 3.5,
    borderBottomColor: PRISM_THEME.feltDeep,
    padding: 12,
    paddingTop: 15,
    gap: 10,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  shareHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    zIndex: 2,
  },
  shareSubNote: {
    fontSize: 11,
    color: PRISM_THEME.chipsBlue,
    fontWeight: '700',
  },
  sharePreviewBox: {
    backgroundColor: PAPER.cream,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    padding: 11,
    zIndex: 2,
  },
  sharePreviewText: {
    fontSize: 12,
    lineHeight: 18,
    color: PAPER.ink,
    fontFamily: MONO_FONT,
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
    gap: 8,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryWrap: {
    flex: 1,
    minWidth: 0,
  },
  secondaryBtnText: {
    fontSize: 12.5,
    letterSpacing: 0.2,
  },
});

export default PrismResults;
