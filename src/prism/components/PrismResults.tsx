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
import { copyToClipboard } from '@/utils/clipboard';
import { MONO_FONT } from '@/utils/fonts';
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

  const webPointer = Platform.OS === 'web' ? ({ cursor: 'pointer' } as never) : undefined;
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

          {/* Open-Canvas Outcome Hero (zero heavy outer frame) */}
          <View style={styles.heroBlock}>
            <View style={styles.heroIconWrap}>
              <Icon name={hero.icon} size={38} color={hero.accent} noShadow />
            </View>
            <Text style={[styles.heroTitle, { color: hero.accent }]}>{hero.title}</Text>
            <Text style={styles.heroSubtitle}>{hero.subtitle}</Text>

            {run.isDaily && run.dailyDate && (
              <View style={styles.dailyBadge}>
                <Icon name="lorc/rainbow-star" size={13} color={PRISM_THEME.gold} noShadow />
                <Text style={styles.dailyBadgeText}>
                  Daily {run.dailyDate}
                  {mutatorDef ? ` · ${mutatorDef.name}` : ''}
                </Text>
              </View>
            )}
          </View>

          {/* Newly Unlocked Starter Decks */}
          {newlyUnlockedDecks.length > 0 && (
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
          )}

          {/* Unified 3×2 Tabular Run Stats Plate (zero 6-box grid clutter) */}
          <View style={styles.statsPlate}>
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

          {/* Flattened 1-Tap Spoiler-Free Share Card (zero nested borders) */}
          <View style={styles.shareCard}>
            <View style={styles.shareHeaderRow}>
              <Text style={styles.sectionLabel}>SPOILER-FREE SHARE CARD</Text>
              <Text style={styles.shareSubNote}>Includes Seed link</Text>
            </View>
            <View style={styles.sharePreviewBox}>
              <Text style={styles.sharePreviewText}>{shareText}</Text>
            </View>
            <Pressable
              testID="prism-share-run"
              accessibilityRole="button"
              onPress={handleCopyShare}
              style={({ pressed }) => [
                styles.shareBtn,
                copied && styles.shareBtnCopied,
                pressed && styles.pressed,
                webPointer,
              ]}
            >
              <Icon
                name={copied ? 'lorc/checked-shield' : 'delapouite/scroll-quill'}
                size={16}
                color={copied ? PRISM_THEME.feltBg : PRISM_THEME.gold}
                noShadow
              />
              <Text style={[styles.shareBtnText, copied && styles.shareBtnTextCopied]}>
                {copied ? 'Copied Share Card!' : 'Copy Share Card'}
              </Text>
            </Pressable>
          </View>
        </View>
      </ScrollView>

      {/* Sticky Bottom Action Dock — Strictly ONE Action Yellow Primary CTA */}
      <View
        style={[
          styles.stickyDock,
          { paddingBottom: Math.max(12, insets.bottom) },
        ]}
      >
        <View style={styles.stickyDockInner}>
          {showEndlessPrimary && onContinueEndless ? (
            <Pressable
              testID="prism-continue-endless"
              accessibilityRole="button"
              onPress={() => {
                playPrismSfx('big_hit');
                onContinueEndless();
              }}
              style={({ pressed }) => [styles.primaryCta, pressed && styles.pressed, webPointer]}
            >
              <Icon name="various-artists/infinity" size={20} color={PRISM_THEME.feltBg} noShadow />
              <Text style={styles.primaryCtaText}>Continue Endless (Ante 9+) →</Text>
            </Pressable>
          ) : (
            <Pressable
              testID="prism-new-run"
              accessibilityRole="button"
              onPress={() => {
                playPrismSfx('click');
                onNewRun();
              }}
              style={({ pressed }) => [styles.primaryCta, pressed && styles.pressed, webPointer]}
            >
              <Text style={styles.primaryCtaText}>New Run</Text>
            </Pressable>
          )}

          <View style={styles.secondaryRow}>
            {showEndlessPrimary && (
              <Pressable
                testID="prism-new-run"
                accessibilityRole="button"
                onPress={() => {
                  playPrismSfx('click');
                  onNewRun();
                }}
                style={({ pressed }) => [styles.secondaryCta, pressed && styles.pressed, webPointer]}
              >
                <Text style={styles.secondaryCtaText} numberOfLines={1}>
                  New Run
                </Text>
              </Pressable>
            )}

            <Pressable
              testID="prism-replay-seed"
              accessibilityRole="button"
              onPress={() => {
                playPrismSfx('play');
                onReplaySeed();
              }}
              style={({ pressed }) => [styles.secondaryCta, pressed && styles.pressed, webPointer]}
            >
              <Icon name="lorc/cycle" size={14} color={PRISM_THEME.chipsBlue} noShadow />
              <Text style={styles.secondaryCtaText} numberOfLines={1}>
                Replay Seed
              </Text>
            </Pressable>

            <Pressable
              testID="prism-results-menu"
              accessibilityRole="button"
              onPress={() => {
                playPrismSfx('click');
                onMainMenu();
              }}
              style={({ pressed }) => [styles.secondaryCta, pressed && styles.pressed, webPointer]}
            >
              <Text style={styles.secondaryCtaText} numberOfLines={1}>
                Main Menu
              </Text>
            </Pressable>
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
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 16,
    paddingTop: 18,
    paddingBottom: 20,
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
    backgroundColor: 'rgba(242, 201, 76, 0.14)',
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
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: PRISM_THEME.feltSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitle: {
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 1.4,
  },
  heroSubtitle: {
    fontSize: 14,
    fontWeight: '700',
    color: PRISM_THEME.textMuted,
    textAlign: 'center',
  },
  dailyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: PRISM_THEME.feltSurface,
    marginTop: 2,
  },
  dailyBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    color: PRISM_THEME.gold,
  },
  unlockBanner: {
    backgroundColor: 'rgba(255, 222, 0, 0.12)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(255, 222, 0, 0.45)',
    padding: 12,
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
    letterSpacing: 1,
    color: PRISM_THEME.gold,
  },
  unlockRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 10,
    padding: 9,
  },
  unlockRowText: {
    flex: 1,
    minWidth: 0,
  },
  unlockDeckName: {
    fontSize: 14,
    fontWeight: '900',
    color: PRISM_THEME.textPrimary,
  },
  unlockDeckDesc: {
    fontSize: 12,
    color: PRISM_THEME.textMuted,
    marginTop: 2,
  },
  statsPlate: {
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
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
    backgroundColor: 'rgba(56, 94, 86, 0.45)',
  },
  statsHorizDivider: {
    height: 1,
    backgroundColor: 'rgba(56, 94, 86, 0.45)',
    marginVertical: 6,
    marginHorizontal: 8,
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
  },
  voucherChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  shareCard: {
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 14,
    padding: 12,
    gap: 10,
  },
  shareHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  shareSubNote: {
    fontSize: 11,
    color: PRISM_THEME.chipsBlue,
    fontWeight: '700',
  },
  sharePreviewBox: {
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    padding: 11,
  },
  sharePreviewText: {
    fontSize: 12,
    lineHeight: 18,
    color: PRISM_THEME.textPrimary,
    fontFamily: MONO_FONT,
  },
  shareBtn: {
    minHeight: 44,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(200, 155, 30, 0.6)',
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.feltDeep,
    backgroundColor: PRISM_THEME.feltElevated,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingHorizontal: 14,
  },
  shareBtnCopied: {
    backgroundColor: PRISM_THEME.econGreen,
    borderColor: PRISM_THEME.econGreen,
    borderBottomColor: '#059669',
  },
  shareBtnText: {
    fontSize: 13,
    fontWeight: '900',
    color: PRISM_THEME.gold,
  },
  shareBtnTextCopied: {
    color: PRISM_THEME.feltBg,
  },
  stickyDock: {
    paddingHorizontal: 16,
    paddingTop: 10,
    backgroundColor: PRISM_THEME.feltDeep,
    borderTopWidth: 1,
    borderTopColor: 'rgba(56, 94, 86, 0.5)',
    alignItems: 'center',
  },
  stickyDockInner: {
    width: '100%',
    maxWidth: 640,
    gap: 8,
  },
  primaryCta: {
    minHeight: 50,
    borderRadius: 13,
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
  primaryCtaText: {
    fontSize: 15,
    fontWeight: '900',
    color: PRISM_THEME.feltBg,
  },
  secondaryRow: {
    flexDirection: 'row',
    gap: 8,
  },
  secondaryCta: {
    flex: 1,
    minHeight: 42,
    borderRadius: 10,
    backgroundColor: PRISM_THEME.feltSurface,
    borderWidth: 1,
    borderColor: 'rgba(56, 94, 86, 0.6)',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 10,
  },
  secondaryCtaText: {
    fontSize: 13,
    fontWeight: '800',
    color: PRISM_THEME.textPrimary,
  },
  pressed: {
    opacity: 0.88,
    transform: [{ scale: 0.97 }],
  },
});

export default PrismResults;
