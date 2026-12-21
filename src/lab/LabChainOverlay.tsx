/**
 * Contraption Lab Visual Causation Components:
 *  1. `LabBoardOverlay` — Persistent tiered Socket Power gems (Copper -> Gold -> Starlight)
 *     + per-beat colored burst rings over affected board slots during causal chain playback.
 *  2. `LabChainTicker` — Balatro-style step-by-step causal ribbon showing every weapon &
 *     Converter Relic firing left-to-right (`Match -> Gilded Tethers -> Heavy Purse -> Double Blast!`).
 *
 * Strictly GPU-composited finite animations (zero infinite loops, full reduced-motion support).
 */
import React, { memo, useEffect, useRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { TactilePressable, INK } from '@/adventure/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import type { ChainStep } from './types';

// ─── 1. Persistent Board Socket Tiers + Active Beat Burst Rings ──────────────

const socketTierVisual = (power: number) => {
  if (power >= 12) {
    return {
      rim: '#7C3AED',
      pillBg: '#EDE9FE',
      pillBorder: '#6D28D9',
      text: '#4C1D95',
      iconColor: '#6D28D9',
      glowBg: 'rgba(124, 58, 237, 0.10)',
    };
  }
  if (power >= 5) {
    return {
      rim: '#CA8A04',
      pillBg: '#FEF08A',
      pillBorder: '#A16207',
      text: '#713F12',
      iconColor: '#A16207',
      glowBg: 'rgba(234, 179, 8, 0.11)',
    };
  }
  return {
    rim: '#D97706',
    pillBg: '#FEF3C7',
    pillBorder: '#B45309',
    text: '#78350F',
    iconColor: '#92400E',
    glowBg: 'rgba(217, 119, 6, 0.06)',
  };
};

const BeatCellFlash: React.FC<{ accent: string; beatKey: string; reduced: boolean }> = memo(
  function BeatCellFlash({ accent, beatKey, reduced }) {
    const scale = useSharedValue(reduced ? 1 : 0.86);
    const opacity = useSharedValue(0);

    useEffect(() => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      if (reduced) {
        opacity.value = withSequence(
          withTiming(0.85, { duration: 60, easing: EASE.ui }),
          withTiming(0.35, { duration: 180, easing: EASE.exitSoft })
        );
        return () => { cancelAnimation(opacity); };
      }
      scale.value = 0.84;
      opacity.value = 0.96;
      scale.value = withSpring(1.04, SPRING.snappy);
      opacity.value = withSequence(
        withTiming(0.92, { duration: 75, easing: EASE.enter }),
        withTiming(0.28, { duration: 220, easing: EASE.exitSoft })
      );
      return () => { cancelAnimation(scale); cancelAnimation(opacity); };
    }, [beatKey, reduced, scale, opacity]);

    const animStyle = useAnimatedStyle(() => ({
      opacity: opacity.value,
      transform: [{ scale: scale.value }],
    }));

    return (
      <Animated.View
        pointerEvents="none"
        style={[
          st.beatFlashFrame,
          { borderColor: accent, backgroundColor: `${accent}24` },
          animStyle,
        ]}
      />
    );
  }
);

export interface LabBoardOverlayProps {
  boardLength: number;
  slotPower: readonly number[];
  columns?: number;
  activeStep: ChainStep | null;
}

export const LabBoardOverlay: React.FC<LabBoardOverlayProps> = memo(function LabBoardOverlay({
  boardLength,
  slotPower,
  columns = 3,
  activeStep,
}) {
  const reduced = useReducedMotion();
  const rows = Math.max(1, Math.ceil(boardLength / columns));
  const hitSlots = activeStep ? new Set(activeStep.affectedSlots) : null;

  return (
    <View pointerEvents="none" style={st.gridOverlay} testID="lab-board-overlay">
      {Array.from({ length: rows }).map((_, r) => (
        <View key={r} style={st.gridRow}>
          {Array.from({ length: columns }).map((__, c) => {
            const idx = r * columns + c;
            if (idx >= boardLength) return <View key={idx} style={st.gridCell} />;
            const power = Math.round(slotPower[idx] ?? 0);
            const tier = power > 0 ? socketTierVisual(power) : null;
            const isHit = Boolean(hitSlots && hitSlots.has(idx));
            return (
              <View key={idx} style={st.gridCell}>
                {tier && (
                  <>
                    <View
                      testID={`lab-slot-frame-${idx}`}
                      style={[
                        st.socketRim,
                        { borderColor: tier.rim, backgroundColor: tier.glowBg },
                        power >= 5 && st.socketRimGold,
                      ]}
                    />
                    <View
                      testID={`lab-slot-badge-${idx}`}
                      style={[
                        st.socketBadge,
                        { backgroundColor: tier.pillBg, borderColor: tier.pillBorder },
                      ]}
                    >
                      <Icon name="lorc/anvil" size={9.5} color={tier.iconColor} noShadow />
                      <Text style={[st.socketBadgeText, { color: tier.text }]}>+{power}</Text>
                    </View>
                  </>
                )}
                {isHit && activeStep && (
                  <BeatCellFlash accent={activeStep.accent} beatKey={activeStep.id} reduced={reduced} />
                )}
              </View>
            );
          })}
        </View>
      ))}
    </View>
  );
});

// ─── 2. Balatro-Style Left-to-Right Causal Chain Ticker ──────────────────────

const ChainPill: React.FC<{
  step: ChainStep;
  isCurrent: boolean;
  isPast: boolean;
  reduced: boolean;
}> = memo(function ChainPill({ step, isCurrent, isPast, reduced }) {
  const pop = useSharedValue(1);

  useEffect(() => {
    if (!isCurrent || reduced) {
      cancelAnimation(pop);
      pop.value = 1;
      return;
    }
    pop.value = 0.86;
    pop.value = withSequence(
      withTiming(SCALE.reward, { duration: Math.round(MS.feedback * 0.65), easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    return () => cancelAnimation(pop);
  }, [isCurrent, reduced, pop]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.value }],
  }));

  return (
    <Animated.View
      testID={`lab-chain-pill-${step.id}`}
      style={[
        st.chainPill,
        { borderColor: isCurrent ? step.accent : `${step.accent}88` },
        isCurrent && { backgroundColor: `${step.accent}20`, borderWidth: 2 },
        !isCurrent && isPast && st.chainPillPast,
        animStyle,
      ]}
    >
      <Icon name={step.icon} size={13} color={step.accent} noShadow />
      <View style={st.chainPillCol}>
        <Text style={st.chainPillName} numberOfLines={1}>{step.sourceName}</Text>
        <Text style={[st.chainPillBadge, { color: step.accent }]} numberOfLines={1}>{step.badge}</Text>
      </View>
    </Animated.View>
  );
});

export interface LabChainTickerProps {
  steps: readonly ChainStep[];
  visibleIndex: number;
  isPlaying: boolean;
  runningDamage: number;
  runningCoins: number;
  fastMode: boolean;
  onToggleFast: () => void;
  onSkip: () => void;
}

export const LabChainTicker: React.FC<LabChainTickerProps> = memo(function LabChainTicker({
  steps,
  visibleIndex,
  isPlaying,
  runningDamage,
  runningCoins,
  fastMode,
  onToggleFast,
  onSkip,
}) {
  const reduced = useReducedMotion();
  const scrollRef = useRef<ScrollView | null>(null);
  const revealed = steps.slice(0, Math.max(0, visibleIndex + 1));
  const activeStep = revealed.length > 0 ? revealed[revealed.length - 1] : null;

  useEffect(() => {
    if (revealed.length > 0) {
      scrollRef.current?.scrollToEnd({ animated: !reduced });
    }
  }, [revealed.length, reduced]);

  return (
    <View style={[st.tickerWrap, PAPER_SHADOW.sm]} testID="lab-chain-ticker">
      <PaperTextureLayer tone="cream" opacity={0.35} borderRadius={12} />
      <View style={st.tickerTopRow}>
        <View style={st.tickerLeftMeta}>
          <Text style={st.tickerTitle}>
            {revealed.length === 0
              ? 'MATCH A SET TO FIRE YOUR CONTRAPTION'
              : isPlaying
                ? `CHAINING STEP ${revealed.length}/${steps.length}`
                : `LAST CHAIN · ${steps.length} STEP${steps.length === 1 ? '' : 'S'}`}
          </Text>
          {activeStep && (
            <Text style={[st.tickerCause, { color: activeStep.accent }]} numberOfLines={1}>
              {activeStep.sourceName}: {activeStep.causeText}
            </Text>
          )}
        </View>

        <View style={st.tickerRightControls}>
          {runningDamage > 0 && (
            <View style={st.runningTotalPill} testID="lab-chain-total">
              <Text style={st.runningTotalText}>{runningDamage} DMG</Text>
              {runningCoins > 0 && <Text style={st.runningCoinsText}>+{runningCoins}¢</Text>}
            </View>
          )}
          <TactilePressable
            testID="lab-speed-toggle"
            onPress={onToggleFast}
            style={[st.speedBtn, fastMode && st.speedBtnActive]}
            accessibilityRole="button"
            accessibilityLabel={fastMode ? 'Chain speed 2x, tap for 1x' : 'Chain speed 1x, tap for 2x'}
          >
            <Text style={[st.speedBtnText, fastMode && st.speedBtnTextActive]}>
              {fastMode ? '2×' : '1×'}
            </Text>
          </TactilePressable>
          {isPlaying && (
            <TactilePressable
              testID="lab-chain-skip"
              onPress={onSkip}
              style={st.skipBtn}
              accessibilityRole="button"
              accessibilityLabel="Skip remaining chain animation"
            >
              <Text style={st.skipBtnText}>SKIP</Text>
            </TactilePressable>
          )}
        </View>
      </View>

      {revealed.length > 0 ? (
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={st.pillsScroll}
        >
          {revealed.map((step, idx) => (
            <React.Fragment key={step.id}>
              {idx > 0 && <Text style={st.arrowText}>→</Text>}
              <ChainPill
                step={step}
                isCurrent={idx === revealed.length - 1}
                isPast={idx < revealed.length - 1}
                reduced={reduced}
              />
            </React.Fragment>
          ))}
        </ScrollView>
      ) : (
        <Text style={st.idleHint}>
          Watch every weapon &amp; converter fire left-to-right · Tap any card to fast-forward!
        </Text>
      )}
    </View>
  );
});

const st = StyleSheet.create({
  gridOverlay: {
    ...StyleSheet.absoluteFillObject,
    paddingHorizontal: 9,
    paddingTop: 7,
    paddingBottom: 9,
    gap: 9,
    zIndex: 8,
  },
  gridRow: {
    flex: 1,
    flexDirection: 'row',
    gap: 9,
  },
  gridCell: {
    flex: 1,
    position: 'relative',
  },
  socketRim: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 11,
    borderWidth: 2,
    borderStyle: 'dashed',
  },
  socketRimGold: {
    borderWidth: 2.5,
    borderStyle: 'solid',
  },
  socketBadge: {
    position: 'absolute',
    top: -5,
    right: -3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 999,
    borderWidth: 1.5,
    zIndex: 12,
  },
  socketBadgeText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  beatFlashFrame: {
    ...StyleSheet.absoluteFillObject,
    borderRadius: 12,
    borderWidth: 3.5,
    zIndex: 14,
  },
  tickerWrap: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 10,
    paddingVertical: 7,
    gap: 5,
    minHeight: 74,
    justifyContent: 'center',
  },
  tickerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  tickerLeftMeta: {
    flex: 1,
    minWidth: 0,
  },
  tickerTitle: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.inkMuted,
  },
  tickerCause: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
  },
  tickerRightControls: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexShrink: 0,
  },
  runningTotalPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
  },
  runningTotalText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.goldLight,
    fontVariant: ['tabular-nums'],
  },
  runningCoinsText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FDE047',
    fontVariant: ['tabular-nums'],
  },
  speedBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: '#FFFDF7',
    borderWidth: 1.5,
    borderColor: PAPER.kraftRim,
  },
  speedBtnActive: {
    backgroundColor: '#0F766E',
    borderColor: '#115E59',
  },
  speedBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: INK,
  },
  speedBtnTextActive: {
    color: '#FFFFFF',
  },
  skipBtn: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 7,
    backgroundColor: '#FEF3C7',
    borderWidth: 1.5,
    borderColor: '#D97706',
  },
  skipBtnText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: '#78350F',
  },
  pillsScroll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 1,
  },
  arrowText: {
    fontFamily: MONO_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.inkMuted,
  },
  chainPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FFFDF7',
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 7,
    paddingVertical: 3.5,
  },
  chainPillPast: {
    opacity: 0.88,
  },
  chainPillCol: {
    gap: 0,
  },
  chainPillName: {
    fontFamily: BODY_FONT,
    fontSize: 10,
    fontWeight: '800',
    color: INK,
    maxWidth: 96,
  },
  chainPillBadge: {
    fontFamily: MONO_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  idleHint: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
});
