import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName, Card } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, SPRING, STAYS } from '@/utils/motion';
import { SURGE_RULES } from '../data/rules';
import { isCardSticky } from '../engine/cardPredicates';
import { DIMENSION_MULTIPLIER_BASE, TRAIT_DISPLAY_NAME } from '../engine/dimensions';
import type { RunState } from '../types';
import { INK, TONE } from './ui';

const TICK_MS = 250;

/** Riveted warm gold/amber Permanent Board-Slot Power badge that pops cleanly when empowered. */
const SlotPowerBadge: React.FC<{
  slotIndex: number;
  bonus: number;
  effects: boolean;
  reduced: boolean;
}> = ({ slotIndex, bonus, effects, reduced }) => {
  const prevBonus = useRef(bonus);
  const pop = useSharedValue(1);

  useEffect(() => {
    if (bonus > prevBonus.current && effects && !reduced) {
      cancelAnimation(pop);
      pop.value = withSequence(
        withTiming(1.24, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.snappy)
      );
    }
    prevBonus.current = bonus;
  }, [bonus, effects, reduced, pop]);

  useEffect(() => () => cancelAnimation(pop), [pop]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pop.value }],
  }));

  return (
    <Animated.View
      testID={`slot-power-badge-${slotIndex}`}
      pointerEvents="none"
      accessibilityLabel={`Permanent slot power plus ${Math.round(bonus)}`}
      style={[st.slotPowerBadge, animStyle]}
    >
      <Icon name="lorc/anvil-impact" size={9.5} color="#78350F" noShadow />
      <Text style={st.slotPowerBadgeText}>+{Math.round(bonus)}</Text>
    </Animated.View>
  );
};

/**
 * Pixel-aligned non-interactive grid layered inside `boardInner` to render
 * Permanent Board-Slot Power sockets (`slotBonus[idx] > 0`) and unified Sticky Card rims.
 */
export const BoardSlotOverlay: React.FC<{
  board: readonly Card[];
  slotBonus?: readonly number[];
  rows: number;
  effects: boolean;
  reduced: boolean;
}> = ({ board, slotBonus, rows, effects, reduced }) => (
  <View pointerEvents="none" style={st.slotOverlayGrid} testID="board-slot-overlay">
    {Array.from({ length: rows }).map((_, rowIdx) => (
      <View key={rowIdx} style={st.slotOverlayRow}>
        {[0, 1, 2].map(colIdx => {
          const slotIdx = rowIdx * 3 + colIdx;
          const card = board[slotIdx];
          const bonus = slotBonus?.[slotIdx] ?? 0;
          const isSticky = Boolean(card && !card.isDud && !card.isFaceDown && isCardSticky(card));
          return (
            <View key={slotIdx} style={st.slotOverlayCell}>
              {bonus > 0 && (
                <>
                  <View style={st.slotPowerSocketRim} testID={`slot-power-frame-${slotIdx}`} />
                  <View style={st.slotPowerBadgeAnchor}>
                    <SlotPowerBadge slotIndex={slotIdx} bonus={bonus} effects={effects} reduced={reduced} />
                  </View>
                </>
              )}
              {isSticky && (
                <View style={st.stickyCardRim} testID={`slot-sticky-frame-${slotIdx}`} />
              )}
            </View>
          );
        })}
      </View>
    ))}
  </View>
);

const BOARD_CUE_PALETTE = {
  board_wipe: { bg: 'rgba(220, 38, 38, 0.24)', border: '#DC2626', pillBg: '#991B1B', icon: 'skoll/nuclear-bomb' as IconName },
  slot_empower: { bg: 'rgba(245, 158, 11, 0.20)', border: '#D97706', pillBg: '#92400E', icon: 'lorc/anvil-impact' as IconName },
  shading_on: { bg: 'rgba(124, 58, 237, 0.22)', border: '#7C3AED', pillBg: '#5B21B6', icon: 'lorc/layered-armor' as IconName },
  shading_quenched: { bg: 'rgba(14, 165, 233, 0.20)', border: '#0284C7', pillBg: '#0369A1', icon: 'delapouite/sparkles' as IconName },
} as const;

/** Crisp <= 300 ms GPU-only one-shot overlay for Board Wipe, Slot Empower, and Shading transitions. */
export const BoardCueFlash: React.FC<{
  kind: 'board_wipe' | 'slot_empower' | 'shading_on' | 'shading_quenched';
  label: string;
  effects: boolean;
  reduced: boolean;
}> = ({ kind, label, effects, reduced }) => {
  const palette = BOARD_CUE_PALETTE[kind];
  const opacity = useSharedValue(effects && !reduced ? 0 : 0.9);
  const scale = useSharedValue(effects && !reduced ? 0.92 : 1);

  useEffect(() => {
    if (!effects || reduced) {
      opacity.value = withSequence(
        withTiming(0.85, { duration: 40, easing: EASE.ui }),
        withDelay(180, withTiming(0, { duration: 80, easing: EASE.exitSoft }))
      );
      scale.value = 1;
      return () => {
        cancelAnimation(opacity);
        cancelAnimation(scale);
      };
    }
    opacity.value = withSequence(
      withTiming(1, { duration: 70, easing: EASE.enter }),
      withDelay(110, withTiming(0, { duration: 120, easing: EASE.exitSoft }))
    );
    scale.value = withSequence(
      withTiming(1.03, { duration: 90, easing: EASE.pop }),
      withTiming(1, { duration: 190, easing: EASE.exitSoft })
    );
    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
    };
  }, [effects, reduced, opacity, scale]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      testID={`board-cue-${kind}`}
      style={[
        st.boardCueOverlay,
        { backgroundColor: palette.bg, borderColor: palette.border },
        animStyle,
      ]}
    >
      <View style={[st.boardCuePill, { backgroundColor: palette.pillBg }]}>
        <Icon name={palette.icon} size={13} color={COLORS.actionYellow} noShadow />
        <Text style={st.boardCueText}>{label}</Text>
      </View>
    </Animated.View>
  );
};

/** Soft pulsing glow behind the board while an evolution runs. */
export const EvolutionGlow: React.FC<{ active: boolean; effects?: boolean }> = ({ active, effects = true }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldPulse = active && appActive && effects && !reducedMotion;
  const o = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(o);
    if (!shouldPulse) {
      if (!appActive) {
        o.value = 0.32;
      } else {
        o.value = withTiming(0.32, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      }
      return () => cancelAnimation(o);
    }
    o.value = withSequence(
      withTiming(0.24, { duration: MS.quick, easing: EASE.ui }),
      withRepeat(withTiming(0.54, { duration: 680, easing: EASE.drift }), -1, true)
    );
    return () => cancelAnimation(o);
  }, [shouldPulse, appActive, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View testID="evolution-glow" pointerEvents="none" style={[st.glow, style]} />;
};

/** Generalized Trait Surge countdown bar (+1D · ×4) with 60fps GPU `scaleX` fill & border rim pulse. */
export const SurgeBar: React.FC<{
  surge: NonNullable<RunState['surge']>;
  active: boolean;
  /** Surging trait (or upcoming surge trait when calm) for plain-English +Trait copy */
  nextTrait?: AttributeName | null;
  compact?: boolean;
  effects?: boolean;
}> = ({
  surge,
  active,
  nextTrait,
  compact = false,
  effects = true,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const secs = Math.max(1, Math.ceil(surge.msLeft / 1000));
  const surgeMs = surge.surgeMs ?? SURGE_RULES.surgeMs;
  const calmMs = surge.calmMs ?? SURGE_RULES.calmMs;
  const durationMs = surge.active ? surgeMs : calmMs;
  const fill = Math.max(0, Math.min(1, surge.active ? surge.msLeft / Math.max(1, surgeMs) : 1 - surge.msLeft / Math.max(1, calmMs)));
  const imminent = !surge.active && surge.msLeft <= SURGE_RULES.warnMs;

  const fillSv = useSharedValue(fill);
  const prevSurgeActiveRef = useRef(surge.active);
  const glideActive = active && appActive && effects && !reducedMotion && durationMs > 0;

  useEffect(() => {
    const phaseChanged = prevSurgeActiveRef.current !== surge.active;
    prevSurgeActiveRef.current = surge.active;

    if (!glideActive) {
      cancelAnimation(fillSv);
      fillSv.value = fill;
      return;
    }

    if (phaseChanged || Math.abs(fillSv.value - fill) > 0.14) {
      cancelAnimation(fillSv);
      fillSv.value = fill;
    }

    const delta = TICK_MS / durationMs;
    const nextFill = surge.active ? Math.max(0, fill - delta) : Math.min(1, fill + delta);
    fillSv.value = withTiming(nextFill, { duration: TICK_MS, easing: EASE.linear });

    return () => cancelAnimation(fillSv);
  }, [fill, surge.active, durationMs, glideActive, fillSv]);

  const fillStyle = useAnimatedStyle(() => ({
    opacity: fillSv.value <= 0.001 ? 0 : 1,
    transform: [{ scaleX: Math.max(0.0001, fillSv.value) }],
  }));

  const rimPulse = useSharedValue(0);
  const shouldPulse = active && appActive && effects && !reducedMotion && (imminent || surge.active);
  useEffect(() => {
    if (!shouldPulse) {
      cancelAnimation(rimPulse);
      rimPulse.value = imminent || surge.active ? 0.45 : 0;
      return;
    }
    rimPulse.value = 0.2;
    rimPulse.value = withRepeat(withTiming(0.95, { duration: MS.move, easing: EASE.drift }), -1, true);
    return () => cancelAnimation(rimPulse);
  }, [shouldPulse, imminent, surge.active, rimPulse]);
  const rimStyle = useAnimatedStyle(() => ({ opacity: rimPulse.value }));

  const surgeTrait = surge.surgeTrait ?? nextTrait ?? 'shading';
  const traitName = TRAIT_DISPLAY_NAME[surgeTrait];
  const fullLabel = surge.active
    ? `TRAIT SURGE · +${traitName.toUpperCase()} (+1 TRAIT · ×${DIMENSION_MULTIPLIER_BASE}) · ${secs}s`
    : imminent
      ? `SURGE +${traitName.toUpperCase()} IN ${secs}s · GET READY`
      : `Trait Surge (+${traitName}) in ${secs}s`;
  const label = compact
    ? surge.active
      ? `+${traitName} ×${DIMENSION_MULTIPLIER_BASE} · ${secs}s`
      : imminent
        ? `+${traitName} ${secs}s!`
        : `Surge ${secs}s`
    : fullLabel;
  return (
    <View
      testID="run-surge-bar"
      accessibilityLabel={fullLabel}
      style={[
        st.surgeBar,
        compact && st.surgeBarCompact,
        surge.active && st.surgeBarLive,
        imminent && st.surgeBarSoon,
      ]}
    >
      <Animated.View
        testID="surge-bar-fill"
        pointerEvents="none"
        style={[st.surgeFill, surge.active && st.surgeFillLive, fillStyle]}
      />
      {(imminent || surge.active) && (
        <Animated.View
          pointerEvents="none"
          testID="surge-bar-pulse-ring"
          style={[st.surgePulseRing, surge.active && st.surgePulseRingLive, rimStyle]}
        />
      )}
      <Icon name="delapouite/sparkles" size={compact ? 11 : 13} color={surge.active ? '#FFFFFF' : TONE.surge} />
      <Text style={[st.surgeText, compact && st.surgeTextCompact, surge.active && { color: '#FFFFFF' }]} numberOfLines={1}>{label}</Text>
    </View>
  );
};

/** Soft pulsing glow behind the board while Shading Surge is active. */
export const SurgeGlow: React.FC<{ active: boolean; effects?: boolean }> = ({ active, effects = true }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const shouldPulse = active && appActive && effects && !reducedMotion;
  const o = useSharedValue(0);
  useEffect(() => {
    cancelAnimation(o);
    if (!shouldPulse) {
      if (!appActive) {
        o.value = 0.28;
      } else {
        o.value = withTiming(0.28, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      }
      return () => cancelAnimation(o);
    }
    o.value = withSequence(
      withTiming(0.2, { duration: MS.quick, easing: EASE.ui }),
      withRepeat(withTiming(0.48, { duration: 540, easing: EASE.drift }), -1, true)
    );
    return () => cancelAnimation(o);
  }, [shouldPulse, appActive, o]);
  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  return <Animated.View testID="surge-glow" pointerEvents="none" style={[st.glow, { backgroundColor: TONE.surge }, style]} />;
};

const st = StyleSheet.create({
  glow: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 14, backgroundColor: '#FDE68A' },
  slotOverlayGrid: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, padding: 5, gap: 5, zIndex: 24 },
  slotOverlayRow: { flex: 1, flexDirection: 'row', gap: 5, minHeight: 0 },
  slotOverlayCell: { flex: 1, minWidth: 0, minHeight: 0, position: 'relative' },
  slotPowerSocketRim: { position: 'absolute', left: -1, right: -1, top: -1, bottom: -1, borderRadius: 12, borderWidth: 2, borderStyle: 'dashed', borderColor: PAPER.goldDark, backgroundColor: 'rgba(242, 199, 68, 0.10)' },
  slotPowerBadgeAnchor: { position: 'absolute', left: 0, right: 0, bottom: -3, alignItems: 'center' },
  slotPowerBadge: { flexDirection: 'row', alignItems: 'center', gap: 2.5, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1, ...PAPER_SHADOW.sm },
  slotPowerBadgeText: { fontSize: 11, fontWeight: '900', color: '#78480E', fontVariant: ['tabular-nums'] },
  stickyCardRim: { position: 'absolute', left: 2, right: 2, top: 2, bottom: 2, borderRadius: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: PAPER.terracotta },
  boardCueOverlay: { position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderRadius: 12, borderWidth: 2.5, alignItems: 'center', justifyContent: 'center', zIndex: 35 },
  boardCuePill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 10, borderWidth: 2.5, borderBottomWidth: 3.5, borderColor: PAPER.stickerWhite, paddingHorizontal: 13, paddingVertical: 5, ...PAPER_SHADOW.md },
  boardCueText: { fontSize: 12.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.8 },
  surgeBar: { flex: 1, minWidth: 0, minHeight: 22, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.roseBanner, overflow: 'hidden', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8, paddingVertical: 1, gap: 4, ...PAPER_SHADOW.sm },
  surgeBarCompact: { flex: 1, paddingHorizontal: 6 },
  surgeBarSoon: { borderColor: TONE.surge },
  surgeBarLive: { borderColor: PAPER.stickerWhite, backgroundColor: '#982152' },
  surgeFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: '#FBCFE8', transformOrigin: 'left center' },
  surgeFillLive: { backgroundColor: TONE.surge },
  surgePulseRing: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 2, borderColor: TONE.surge },
  surgePulseRingLive: { borderColor: '#FFFDF5' },
  surgeText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.2, fontVariant: ['tabular-nums'] },
  surgeTextCompact: { fontSize: 11, letterSpacing: 0.1 },
});
