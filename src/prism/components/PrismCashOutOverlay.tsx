/**
 * Prism Deck — Balatro-Style "Blind Cleared / Cash Out" Overlay.
 *
 * Keeps the victorious felt table visible underneath so players feel the
 * final Set smash past the Blind target, inspect their itemized gold payout
 * (Blind Reward + Unused Hands + Interest + Charms/Tags), and deliberately
 * cash out into the Shop instead of teleporting instantaneously.
 */
import React, { useContext, useEffect } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import {
  CorrugatedFrame,
  PaperRibbon,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { SPRING } from '@/utils/motion';
import { BOSS_BLIND_BY_ID } from '../data/blinds';
import type { PrismRun } from '../types';
import { PRISM_THEME, formatMult, formatScore, playPrismSfx } from './prismTheme';

const NO_INSETS = { top: 0, right: 0, bottom: 0, left: 0 };

export interface PrismCashOutOverlayProps {
  run: PrismRun;
  disabled?: boolean;
  onCashOut: () => void;
}

const PrismCashOutOverlay: React.FC<PrismCashOutOverlayProps> = ({
  run,
  disabled = false,
  onCashOut,
}) => {
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const { height } = useWindowDimensions();
  const isCompactHeight = height < 520;
  const offer = run.anteBlinds[run.blindIndex];
  const bossDef = offer?.bossId ? BOSS_BLIND_BY_ID[offer.bossId] : null;
  const blindName = bossDef ? bossDef.name : (offer?.name ?? 'Blind');
  const payout = run.lastBlindPayout;
  const lastResult = run.lastScoreBreakdown;

  // Finite spring entrance (GPU-only transform + opacity, zero infinite loops)
  const cardScale = useSharedValue(0.92);
  const cardY = useSharedValue(16);

  useEffect(() => {
    cardScale.value = withSpring(1, SPRING.playful);
    cardY.value = withSpring(0, SPRING.playful);
    return () => {
      cancelAnimation(cardScale);
      cancelAnimation(cardY);
    };
  }, [cardScale, cardY]);

  // Allow Enter / Space on desktop web to cash out cleanly (unless Pause modal is open)
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || disabled) return undefined;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        playPrismSfx('buy');
        onCashOut();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [disabled, onCashOut]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: cardY.value }, { scale: cardScale.value }],
  }));

  const handsUsed = Math.max(1, run.handsPlayedThisBlind);
  const handsUnused = Math.max(0, run.handsLeft);
  const totalGold = payout?.totalGold ?? 0;
  const maxCardHeight = Math.max(260, height - insets.top - insets.bottom - (isCompactHeight ? 42 : 68));

  return (
    <View
      testID="prism-cash-out-overlay"
      style={[
        styles.backdrop,
        {
          paddingTop: Math.max(isCompactHeight ? 10 : 16, insets.top + 8),
          paddingBottom: Math.max(isCompactHeight ? 10 : 16, insets.bottom + 8),
          paddingLeft: Math.max(14, insets.left + 12),
          paddingRight: Math.max(14, insets.right + 12),
        },
      ]}
    >
      <Animated.View style={[styles.frameWrap, cardAnimStyle]}>
        <WashiTape
          variant="gold"
          angle={-3}
          width={72}
          height={15}
          style={styles.topTape}
        />
        <CorrugatedFrame
          innerTone="none"
          radius={18}
          framePadding={isCompactHeight ? 5 : 7}
          corrugatedDepth={6}
          showStackedPages={!isCompactHeight}
        >
          <View style={[styles.card, isCompactHeight && styles.cardCompact, { maxHeight: maxCardHeight }]}>
            <PaperTextureLayer tone="felt" opacity={0.72} />
            <View style={styles.cardTopRim} pointerEvents="none" />
            <View style={styles.cardStitch} pointerEvents="none" />

            {/* Pinned Trophy Header */}
            <View style={styles.header}>
              <View style={[styles.trophyBadge, isCompactHeight && styles.trophyBadgeCompact]}>
                <Icon name="lorc/trophy" size={isCompactHeight ? 19 : 23} color={PAPER.ink} noShadow />
              </View>
              <View style={styles.headerText}>
                <PaperRibbon
                  tone="gold"
                  size="xs"
                  notches="right"
                  stitched
                  label="BLIND CLEARED!"
                  textStyle={styles.kickerRibbonText}
                />
                <Text style={[styles.title, isCompactHeight && styles.titleCompact]} numberOfLines={1}>
                  {blindName}
                </Text>
              </View>
              <View style={styles.scoreChip}>
                <Text style={styles.scoreChipValue}>{formatScore(run.blindScore)}</Text>
                <Text style={styles.scoreChipSub}>/ {formatScore(run.blindTarget)}</Text>
              </View>
            </View>

            {/* Scrollable Summary + Itemized Payout Ledger */}
            <ScrollView
              style={styles.bodyScroll}
              contentContainerStyle={[
                styles.bodyScrollContent,
                isCompactHeight && styles.bodyScrollContentCompact,
              ]}
              showsVerticalScrollIndicator={false}
            >
              {/* Winning Set & Hands Summary */}
              <View style={[styles.summaryCol, isCompactHeight && styles.summaryColCompact]}>
                <View style={styles.summaryPill}>
                  <Icon name="lorc/poker-hand" size={13} color={PRISM_THEME.chipsBlue} noShadow />
                  <Text style={styles.summaryPillText}>
                    Cleared in {handsUsed} Hand{handsUsed === 1 ? '' : 's'}
                  </Text>
                </View>
                {lastResult && (
                  <View style={[styles.summaryPill, styles.winningSetPill]}>
                    <Text style={styles.winningSetName} numberOfLines={1}>
                      {lastResult.patternHandName}
                    </Text>
                    <Text style={styles.winningSetMath} numberOfLines={1}>
                      {formatScore(lastResult.finalChips)} × {formatMult(lastResult.finalMult)} = +
                      {formatScore(lastResult.finalScore)}
                    </Text>
                  </View>
                )}
              </View>

              {/* Itemized Warm Cream Cardstock Payout Receipt Slip */}
              {payout && (
                <View style={[styles.ledger, isCompactHeight && styles.ledgerCompact]}>
                  <PaperTextureLayer tone="cream" opacity={0.42} blendMode="multiply" />
                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerLabel}>Blind Reward</Text>
                    <Text style={styles.ledgerValue}>+${payout.blindReward}</Text>
                  </View>

                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerLabel}>
                      Unused Hands ({handsUnused} left)
                    </Text>
                    <Text
                      style={[
                        styles.ledgerValue,
                        payout.unusedHandsGold === 0 && styles.ledgerValueMuted,
                      ]}
                    >
                      +${payout.unusedHandsGold}
                    </Text>
                  </View>

                  <View style={styles.ledgerRow}>
                    <Text style={styles.ledgerLabel}>Interest ($1 per $5 banked)</Text>
                    <Text
                      style={[
                        styles.ledgerValue,
                        payout.interestGold === 0 && styles.ledgerValueMuted,
                      ]}
                    >
                      +${payout.interestGold}
                    </Text>
                  </View>

                  {payout.charmBonusGold > 0 && (
                    <View style={styles.ledgerRow}>
                      <Text style={styles.ledgerLabel}>Charm Gold Bonus</Text>
                      <Text style={styles.ledgerValue}>+${payout.charmBonusGold}</Text>
                    </View>
                  )}

                  {payout.investmentTagGold > 0 && (
                    <View style={styles.ledgerRow}>
                      <Text style={styles.ledgerLabel}>Investment Tag Payout</Text>
                      <Text style={styles.ledgerValue}>+${payout.investmentTagGold}</Text>
                    </View>
                  )}

                  <View style={styles.ledgerDivider} />

                  <View style={styles.ledgerRow}>
                    <View>
                      <Text style={styles.totalLabel}>TOTAL PAYOUT</Text>
                      <Text style={styles.bankSubtext}>Bank now: ${run.gold}</Text>
                    </View>
                    <Text style={[styles.totalValue, isCompactHeight && styles.totalValueCompact]}>
                      +${totalGold}
                    </Text>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Pinned Primary Cash Out CTA */}
            <StitchedButton
              testID="prism-cash-out-btn"
              accessibilityLabel={`Cash Out plus ${totalGold} dollars to Shop`}
              variant="gold"
              size={isCompactHeight ? 'sm' : 'md'}
              fullWidth
              staples={!isCompactHeight}
              icon="lorc/crown-coin"
              label={`Cash Out (+$${totalGold}) → Shop`}
              onPress={() => {
                playPrismSfx('buy');
                onCashOut();
              }}
            />
          </View>
        </CorrugatedFrame>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 18, 15, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 40,
  },
  frameWrap: {
    width: '100%',
    maxWidth: 432,
    maxHeight: '92%',
    position: 'relative',
  },
  topTape: {
    position: 'absolute',
    top: -8,
    alignSelf: 'center',
    zIndex: 12,
  },
  card: {
    position: 'relative',
    backgroundColor: PRISM_THEME.feltSurface,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: PRISM_THEME.goldDark,
    padding: 16,
    gap: 12,
    overflow: 'hidden',
  },
  cardCompact: {
    padding: 11,
    gap: 8,
    borderRadius: 10,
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
  cardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PRISM_THEME.stitchFelt,
    zIndex: 1,
  },
  bodyScroll: {
    flexShrink: 1,
    minHeight: 0,
    zIndex: 2,
  },
  bodyScrollContent: {
    gap: 10,
  },
  bodyScrollContentCompact: {
    gap: 7,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 2,
  },
  trophyBadge: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: PRISM_THEME.gold,
    borderWidth: 1.5,
    borderColor: PAPER.stickerWhite,
    borderBottomWidth: 3,
    borderBottomColor: PRISM_THEME.goldEdge,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  trophyBadgeCompact: {
    width: 36,
    height: 36,
    borderRadius: 10,
  },
  headerText: {
    flex: 1,
    minWidth: 0,
    gap: 3,
  },
  kickerRibbonText: {
    fontSize: 10.5,
    letterSpacing: 1,
    fontWeight: '900',
  },
  title: {
    fontSize: 19,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.textPrimary,
  },
  titleCompact: {
    fontSize: 16,
  },
  scoreChip: {
    alignItems: 'flex-end',
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: PRISM_THEME.stitchFelt,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  scoreChipValue: {
    fontSize: 15,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.econGreen,
    fontVariant: ['tabular-nums'],
  },
  scoreChipSub: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textMuted,
    fontVariant: ['tabular-nums'],
  },
  summaryCol: {
    gap: 7,
  },
  summaryColCompact: {
    gap: 5,
  },
  summaryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: PRISM_THEME.feltDeep,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: PRISM_THEME.feltBorder,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  summaryPillText: {
    fontSize: 12,
    fontWeight: '700',
    color: PRISM_THEME.textPrimary,
  },
  winningSetPill: {
    justifyContent: 'space-between',
    borderColor: PRISM_THEME.stitchGold,
  },
  winningSetName: {
    fontSize: 12,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    color: PRISM_THEME.gold,
    flexShrink: 1,
  },
  winningSetMath: {
    fontSize: 12,
    fontWeight: '800',
    fontFamily: MONO_FONT,
    color: PRISM_THEME.textPrimary,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
  },
  ledger: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: PAPER.kraftDark,
    borderBottomWidth: 3.5,
    borderBottomColor: PAPER.kraftRim,
    padding: 13,
    gap: 8,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  ledgerCompact: {
    padding: 10,
    gap: 6,
  },
  ledgerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    zIndex: 2,
  },
  ledgerLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: PAPER.inkMuted,
    flexShrink: 1,
  },
  ledgerValue: {
    fontSize: 14,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: '#9A6B10',
    fontVariant: ['tabular-nums'],
  },
  ledgerValueMuted: {
    color: PAPER.inkSoft,
    opacity: 0.72,
  },
  ledgerDivider: {
    height: 0,
    borderTopWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    marginVertical: 2,
    zIndex: 2,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '900',
    fontFamily: DISPLAY_FONT,
    letterSpacing: 1,
    color: PAPER.ink,
  },
  bankSubtext: {
    fontSize: 11,
    fontWeight: '700',
    fontFamily: MONO_FONT,
    color: PAPER.inkMuted,
    marginTop: 1,
  },
  totalValue: {
    fontSize: 22,
    fontWeight: '900',
    fontFamily: MONO_FONT,
    color: '#8E620C',
    fontVariant: ['tabular-nums'],
  },
  totalValueCompact: {
    fontSize: 19,
  },
});

export default PrismCashOutOverlay;
