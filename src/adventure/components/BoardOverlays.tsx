import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { isDeadlyCard } from '@/components/Card';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName, Card } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, SCALE, SPRING, exitMs, stayDelay, staySequence, stayTiming } from '@/utils/motion';
import { fxMs } from '../fx/clock';
import { SURGE_RULES } from '../data/rules';
import { isCardSticky } from '../engine/cardPredicates';
import { TRAIT_DISPLAY_NAME } from '../engine/dimensions';
import type { RunState } from '../types';
import { CENTER, FILL_LEFT, FLEX_MIN, ROW, TABULAR, useRisingScalePop } from './armoryHudShared';
import { INK, TONE } from './ui';

const SlotPowerBadge: React.FC<{ slotIndex: number; bonus: number; effects: boolean; reduced: boolean }> = ({
  slotIndex, bonus, effects, reduced,
}) => {
  const animStyle = useRisingScalePop(bonus, effects && !reduced, { peak: SCALE.reward, duration: MS.feedback, easing: EASE.enter, spring: SPRING.snappy });
  return (
    <Animated.View testID={`slot-power-badge-${slotIndex}`} pointerEvents="none" accessibilityLabel={`Permanent slot power plus ${Math.round(bonus)}`} style={[st.slotPowerBadge, animStyle]}>
      <Icon name="lorc/anvil-impact" size={9.5} color="#78350F" noShadow />
      <Text style={st.slotPowerBadgeText}>+{Math.round(bonus)}</Text>
    </Animated.View>
  );
};

export interface TurtleSpotOverlayState {
  slot: number;
  damage: number;
  misses: number;
  maxMisses: number;
}

const TurtleSpotBadge: React.FC<{
  damage: number; misses: number; maxMisses: number; effects: boolean; reduced: boolean;
}> = ({ damage, misses, maxMisses, effects, reduced }) => {
  const animStyle = useRisingScalePop(damage, effects && !reduced, { peak: SCALE.reward, duration: MS.feedback, easing: EASE.enter, spring: SPRING.snappy });
  const remaining = Math.max(0, maxMisses - misses);
  const danger = remaining <= 1;
  const warned = !danger && misses > 0;
  return (
    <Animated.View
      testID="turtle-spot-badge"
      pointerEvents="none"
      accessibilityLabel={`Turtle spot plus ${Math.round(damage)} damage, ${remaining} of ${maxMisses} skips left before shatter`}
      style={[st.turtleSpotBadge, warned && st.turtleSpotBadgeWarn, danger && st.turtleSpotBadgeDanger, animStyle]}
    >
      <Icon name="lorc/turtle" size={12} color={danger ? '#FEF2F2' : '#064E3B'} noShadow />
      <Text style={[st.turtleSpotBadgeText, danger && st.turtleSpotBadgeTextDanger]}>+{Math.round(damage)}</Text>
      <View style={st.turtlePips} testID="turtle-spot-pips">
        {Array.from({ length: Math.min(5, maxMisses) }, (_, i) => {
          const lit = i < remaining;
          return (
            <View
              key={i}
              style={[
                st.turtlePip,
                !lit && st.turtlePipSpent,
                lit && warned && st.turtlePipWarn,
                lit && danger && st.turtlePipDanger,
              ]}
            />
          );
        })}
      </View>
    </Animated.View>
  );
};

export const BoardSlotOverlay = React.memo(function BoardSlotOverlay({
  board, slotBonus, rows, columns = 3, effects, reduced, turtleSpot = null,
}: {
  board: readonly Card[]; slotBonus?: readonly number[]; rows: number; columns?: number; effects: boolean; reduced: boolean;
  turtleSpot?: TurtleSpotOverlayState | null;
}) {
  const snareSafeSlots = new Set<number>();
  for (let i = 0; i < board.length; i++) {
    const dir = board[i]?.snare;
    if (!dir) continue;
    const col = i % columns;
    const t =
      dir === 'up'
        ? i - columns
        : dir === 'down'
          ? i + columns
          : dir === 'left'
            ? (col > 0 ? i - 1 : -1)
            : col < columns - 1
              ? i + 1
              : -1;
    if (t >= 0 && t < board.length && board[t] && !board[t].isDud && !board[t].isFaceDown) {
      snareSafeSlots.add(t);
    }
  }
  return (
  <View pointerEvents="none" style={st.slotOverlayGrid} testID="board-slot-overlay">
    {Array.from({ length: rows }).map((_, rowIdx) => (
      <View key={rowIdx} style={st.slotOverlayRow}>
        {Array.from({ length: columns }).map((_, colIdx) => {
          const slotIdx = rowIdx * columns + colIdx;
          const card = board[slotIdx];
          const bonus = slotBonus?.[slotIdx] ?? 0;
          const isSticky = Boolean(card && !card.isDud && !card.isFaceDown && isCardSticky(card));
          const isDeadly = Boolean(card && isDeadlyCard(card));
          const isSnareSafe = Boolean(card && !card.snare && snareSafeSlots.has(slotIdx));
          const isTurtle = Boolean(turtleSpot && turtleSpot.slot === slotIdx && slotIdx < board.length);
          const turtleRemaining = turtleSpot ? Math.max(0, turtleSpot.maxMisses - turtleSpot.misses) : 0;
          return (
            <View key={slotIdx} style={st.slotOverlayCell}>
              {isDeadly && <View style={st.deadlySlotRim} testID={`slot-danger-glow-${slotIdx}`} />}
              {isSnareSafe && <View style={st.snareSafeSlotRim} testID={`slot-snare-safe-${slotIdx}`} />}
              {isTurtle && turtleSpot && (
                <>
                  <View
                    testID="turtle-spot-frame"
                    style={[
                      st.turtleSpotFrame,
                      turtleSpot.misses > 0 && turtleRemaining > 1 && st.turtleSpotFrameWarn,
                      turtleRemaining <= 1 && st.turtleSpotFrameDanger,
                    ]}
                  />
                  <View testID="turtle-spot-badge-anchor" style={st.turtleSpotBadgeAnchor}>
                    <TurtleSpotBadge
                      damage={turtleSpot.damage}
                      misses={turtleSpot.misses}
                      maxMisses={turtleSpot.maxMisses}
                      effects={effects}
                      reduced={reduced}
                    />
                  </View>
                </>
              )}
              {bonus > 0 && (
                <>
                  <View style={st.slotPowerSocketRim} testID={`slot-power-frame-${slotIdx}`} />
                  <View testID={`slot-power-badge-anchor-${slotIdx}`} style={st.slotPowerBadgeAnchor}>
                    <SlotPowerBadge slotIndex={slotIdx} bonus={bonus} effects={effects} reduced={reduced} />
                  </View>
                </>
              )}
              {isSticky && <View style={st.stickyCardRim} testID={`slot-sticky-frame-${slotIdx}`} />}
            </View>
          );
        })}
      </View>
    ))}
  </View>
  );
});

const BOARD_CUE_PALETTE = {
  board_wipe: { bg: 'rgba(220, 38, 38, 0.24)', border: '#DC2626', pillBg: '#991B1B', icon: 'skoll/nuclear-bomb' as IconName },
  slot_empower: { bg: 'rgba(245, 158, 11, 0.20)', border: '#D97706', pillBg: '#92400E', icon: 'lorc/anvil-impact' as IconName },
  shading_on: { bg: 'rgba(124, 58, 237, 0.22)', border: '#7C3AED', pillBg: '#5B21B6', icon: 'lorc/layered-armor' as IconName },
  shading_quenched: { bg: 'rgba(14, 165, 233, 0.20)', border: '#0284C7', pillBg: '#0369A1', icon: 'delapouite/sparkles' as IconName },
} as const;

export const BOARD_CUE_TOTAL_MS = MS.feedback + 140 + exitMs(MS.feedback);

export const BoardCueFlash: React.FC<{
  kind: keyof typeof BOARD_CUE_PALETTE; label: string; effects: boolean; reduced: boolean;
}> = ({ kind, label, effects, reduced }) => {
  const sysReduced = useReducedMotion();
  const isQuiet = !effects || reduced || sysReduced;
  const palette = BOARD_CUE_PALETTE[kind];
  const opacity = useSharedValue(0);
  const scale = useSharedValue(isQuiet ? 1 : 0.94);

  useEffect(() => {
    const enterDur = fxMs(isQuiet ? ACCESSIBLE.fadeMs : MS.feedback);
    const holdDur = fxMs(140);
    const outDur = fxMs(exitMs(isQuiet ? ACCESSIBLE.fadeMs : MS.feedback));
    if (isQuiet) {
      opacity.value = staySequence(
        stayTiming(0.9, { duration: enterDur, easing: EASE.ui }),
        stayDelay(holdDur, stayTiming(0, { duration: outDur, easing: EASE.exitSoft })),
      );
      scale.value = 1;
    } else {
      opacity.value = staySequence(
        stayTiming(1, { duration: enterDur, easing: EASE.ui }),
        stayDelay(holdDur, stayTiming(0, { duration: outDur, easing: EASE.exitSoft })),
      );
      scale.value = withSequence(
        withTiming(1.03, { duration: enterDur, easing: EASE.enter }),
        withTiming(1, { duration: fxMs(MS.quick), easing: EASE.enterSoft }),
      );
    }
    return () => { cancelAnimation(opacity); cancelAnimation(scale); };
  }, [isQuiet, opacity, scale]);

  const animStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }] }));
  return (
    <Animated.View pointerEvents="none" testID={`board-cue-${kind}`} style={[st.boardCueOverlay, { backgroundColor: palette.bg, borderColor: palette.border }, animStyle]}>
      <View style={[st.boardCuePill, { backgroundColor: palette.pillBg }]}>
        <Icon name={palette.icon} size={13} color={COLORS.actionYellow} noShadow />
        <Text style={st.boardCueText}>{label}</Text>
      </View>
    </Animated.View>
  );
};

const GLOW_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

const BoardPulseGlow = React.memo(function BoardPulseGlow({
  visible = true, active, effects = true, testID, restOp, minOp, maxOp, periodMs, bg,
}: {
  visible?: boolean; active: boolean; effects?: boolean; testID: string; restOp: number; minOp: number; maxOp: number; periodMs: number; bg?: string;
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const [rendered, setRendered] = useState(visible);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const shouldPulse = visible && active && appActive && effects && !reducedMotion;
  const o = useSharedValue(0);

  useEffect(() => () => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(o);
  }, [o]);

  useEffect(() => {
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAnimation(o);
    if (!visible) {
      if (!rendered) return;
      if (GLOW_INSTANT || !appActive) {
        o.value = 0;
        setRendered(false);
        return;
      }
      const outDur = fxMs(reducedMotion || !effects ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.quick));
      o.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        setRendered(false);
      }, outDur + 20);
      return;
    }
    setRendered(true);
    if (!shouldPulse) {
      o.value = appActive ? stayTiming(restOp, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui }) : restOp;
      return () => cancelAnimation(o);
    }
    o.value = withSequence(
      withTiming(minOp, { duration: fxMs(MS.quick), easing: EASE.ui }),
      withRepeat(withTiming(maxOp, { duration: fxMs(periodMs), easing: EASE.drift }), 3, true),
      withTiming(restOp, { duration: fxMs(MS.move), easing: EASE.drift }),
    );
    return () => cancelAnimation(o);
  }, [visible, rendered, shouldPulse, appActive, effects, reducedMotion, restOp, minOp, maxOp, periodMs, o]);

  const style = useAnimatedStyle(() => ({ opacity: o.value }));
  if (!rendered) return null;
  return <Animated.View testID={testID} pointerEvents="none" style={[st.glow, bg ? { backgroundColor: bg } : null, style]} />;
});

export const EvolutionGlow = React.memo(function EvolutionGlow({ visible = true, active, effects = true }: { visible?: boolean; active: boolean; effects?: boolean }) {
  return <BoardPulseGlow visible={visible} active={active} effects={effects} testID="evolution-glow" restOp={0.34} minOp={0.24} maxOp={0.54} periodMs={680} />;
});

export const SurgeGlow = React.memo(function SurgeGlow({ visible = true, active, effects = true }: { visible?: boolean; active: boolean; effects?: boolean }) {
  return <BoardPulseGlow visible={visible} active={active} effects={effects} testID="surge-glow" restOp={0.3} minOp={0.2} maxOp={0.48} periodMs={540} bg={TONE.surge} />;
});

export const SurgeBar = React.memo(function SurgeBar({
  surge, active, nextTrait, stepMultiplier = 5, compact = false, effects = true,
}: {
  surge: NonNullable<RunState['surge']>; active: boolean; nextTrait?: AttributeName | null; stepMultiplier?: number; compact?: boolean; effects?: boolean;
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const secs = Math.max(1, Math.ceil(surge.msLeft / 1000));
  const surgeMs = surge.surgeMs ?? SURGE_RULES.surgeMs;
  const calmMs = surge.calmMs ?? SURGE_RULES.calmMs;
  const durationMs = surge.active ? surgeMs : calmMs;
  const fill = Math.max(0, Math.min(1, surge.active ? surge.msLeft / Math.max(1, surgeMs) : 1 - surge.msLeft / Math.max(1, calmMs)));
  const imminent = !surge.active && surge.msLeft <= SURGE_RULES.warnMs;

  const fillSv = useSharedValue(fill);
  const msLeftRef = useRef(surge.msLeft);
  msLeftRef.current = surge.msLeft;
  const fillRef = useRef(fill);
  fillRef.current = fill;
  const glideActive = active && appActive && effects && !reducedMotion && durationMs > 0;
  // Single-flight GPU sweep over remaining phase duration (zero 250ms restart churn)
  useEffect(() => {
    cancelAnimation(fillSv);
    fillSv.value = fillRef.current;
    if (!glideActive || msLeftRef.current <= 0) return;
    fillSv.value = withTiming(surge.active ? 0 : 1, { duration: msLeftRef.current, easing: EASE.linear });
    return () => cancelAnimation(fillSv);
  }, [surge.active, durationMs, glideActive, fillSv]);
  // Drift-only sync for pause snaps or timer speed multipliers
  useEffect(() => {
    if (!glideActive) { fillSv.value = fill; return; }
    if (Math.abs(fillSv.value - fill) > 0.14) {
      cancelAnimation(fillSv);
      fillSv.value = fill;
      if (surge.msLeft > 0) fillSv.value = withTiming(surge.active ? 0 : 1, { duration: surge.msLeft, easing: EASE.linear });
    }
  }, [fill, surge.active, surge.msLeft, glideActive, fillSv]);
  const fillStyle = useAnimatedStyle(() => ({ opacity: fillSv.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, fillSv.value) }] }));

  const rimPulse = useSharedValue(0);
  const shouldPulse = active && appActive && effects && !reducedMotion && (imminent || surge.active);
  useEffect(() => {
    if (!shouldPulse) { cancelAnimation(rimPulse); rimPulse.value = imminent || surge.active ? 0.55 : 0; return; }
    rimPulse.value = 0.22;
    rimPulse.value = withSequence(
      withRepeat(withTiming(0.95, { duration: MS.move, easing: EASE.drift }), 5, true),
      withTiming(0.76, { duration: MS.quick, easing: EASE.drift }),
    );
    return () => cancelAnimation(rimPulse);
  }, [shouldPulse, imminent, surge.active, rimPulse]);
  const rimStyle = useAnimatedStyle(() => ({ opacity: rimPulse.value }));

  const traitName = TRAIT_DISPLAY_NAME[surge.surgeTrait ?? nextTrait ?? 'shading'];
  const fullLabel = surge.active
    ? `TRAIT SURGE · +${traitName.toUpperCase()} (+1 TRAIT · ×${stepMultiplier}) · ${secs}s`
    : imminent ? `SURGE +${traitName.toUpperCase()} IN ${secs}s · GET READY` : `Trait Surge (+${traitName}) in ${secs}s`;
  const label = compact ? (surge.active ? `+${traitName} ×${stepMultiplier} · ${secs}s` : imminent ? `+${traitName} ${secs}s!` : `Surge ${secs}s`) : fullLabel;

  return (
    <View testID="run-surge-bar" accessibilityLabel={fullLabel} style={[st.surgeBar, compact && st.surgeBarCompact, surge.active && st.surgeBarLive, imminent && st.surgeBarSoon]}>
      <Animated.View testID="surge-bar-fill" pointerEvents="none" style={[st.surgeFill, surge.active && st.surgeFillLive, fillStyle]} />
      {(imminent || surge.active) && <Animated.View pointerEvents="none" testID="surge-bar-pulse-ring" style={[st.surgePulseRing, surge.active && st.surgePulseRingLive, rimStyle]} />}
      <Icon name="delapouite/sparkles" size={compact ? 11 : 13} color={surge.active ? '#FFFFFF' : TONE.surge} />
      <Text style={[st.surgeText, compact && st.surgeTextCompact, surge.active && { color: '#FFFFFF' }]} numberOfLines={1}>{label}</Text>
    </View>
  );
});

const st = StyleSheet.create({
  glow: { ...StyleSheet.absoluteFillObject, borderRadius: 14, backgroundColor: '#FDE68A' },
  slotOverlayGrid: { ...StyleSheet.absoluteFillObject, padding: 5, gap: 5, zIndex: 24 },
  slotOverlayRow: { flex: 1, flexDirection: 'row', gap: 5, minHeight: 0 },
  slotOverlayCell: { ...FLEX_MIN, minHeight: 0, position: 'relative' },
  slotPowerSocketRim: { position: 'absolute', left: 2, right: 2, top: 2, bottom: 2, borderRadius: 10, backgroundColor: 'rgba(242, 199, 68, 0.11)' },
  slotPowerBadgeAnchor: { position: 'absolute', right: 3, bottom: -4, alignItems: 'flex-end' },
  slotPowerBadge: { ...ROW, gap: 2.5, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1, ...PAPER_SHADOW.sm },
  slotPowerBadgeText: { ...TABULAR, fontSize: 11, fontWeight: '900', color: '#78480E' },
  turtleSpotFrame: { position: 'absolute', left: 2, right: 2, top: 2, bottom: 2, borderRadius: 10, backgroundColor: 'rgba(16, 185, 129, 0.11)' },
  turtleSpotFrameWarn: { backgroundColor: 'rgba(245, 158, 11, 0.13)' },
  turtleSpotFrameDanger: { backgroundColor: 'rgba(239, 68, 68, 0.16)' },
  turtleSpotBadgeAnchor: { position: 'absolute', right: 3, top: -4, alignItems: 'flex-end' },
  turtleSpotBadge: { ...ROW, gap: 3, backgroundColor: '#D1FAE5', borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#047857', paddingHorizontal: 6.5, paddingVertical: 1.5, ...PAPER_SHADOW.sm },
  turtleSpotBadgeWarn: { backgroundColor: '#FEF3C7', borderColor: '#B45309' },
  turtleSpotBadgeDanger: { backgroundColor: '#DC2626', borderColor: '#7F1D1D' },
  turtleSpotBadgeText: { ...TABULAR, fontSize: 11, fontWeight: '900', color: '#064E3B' },
  turtleSpotBadgeTextDanger: { color: '#FEF2F2' },
  turtlePips: { ...ROW, gap: 2, marginLeft: 1 },
  turtlePip: { width: 4.5, height: 4.5, borderRadius: 2.5, backgroundColor: '#059669' },
  turtlePipWarn: { backgroundColor: '#D97706' },
  turtlePipDanger: { backgroundColor: '#FEF08A' },
  turtlePipSpent: { backgroundColor: 'rgba(15, 23, 42, 0.22)' },
  stickyCardRim: { position: 'absolute', left: 3, right: 3, top: 3, bottom: 3, borderRadius: 10, backgroundColor: 'rgba(217, 107, 43, 0.09)' },
  // Steady, NON-pulsating slot rims for heart-damaging cards and Snare safe-defuse targets
  deadlySlotRim: { position: 'absolute', left: -1, right: -1, top: -1, bottom: -1, borderRadius: 13, borderWidth: 2, borderColor: 'rgba(220, 38, 38, 0.55)', backgroundColor: 'rgba(185, 28, 28, 0.06)' },
  snareSafeSlotRim: { position: 'absolute', left: -1, right: -1, top: -1, bottom: -1, borderRadius: 13, borderWidth: 2, borderColor: 'rgba(16, 185, 129, 0.65)', backgroundColor: 'rgba(16, 185, 129, 0.06)' },
  boardCueOverlay: { ...CENTER, position: 'absolute', left: 4, right: 4, top: 4, bottom: 4, borderRadius: 12, borderWidth: 2.5, zIndex: 35 },
  boardCuePill: { ...ROW, gap: 5, borderRadius: 10, borderWidth: 2.5, borderBottomWidth: 3.5, borderColor: PAPER.stickerWhite, paddingHorizontal: 13, paddingVertical: 5, ...PAPER_SHADOW.md },
  boardCueText: { fontSize: 12.5, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.8 },
  surgeBar: { ...ROW, ...FLEX_MIN, justifyContent: 'center', minHeight: 22, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.roseBanner, overflow: 'hidden', paddingHorizontal: 8, paddingVertical: 1, gap: 4, ...PAPER_SHADOW.sm },
  surgeBarCompact: { flex: 1, paddingHorizontal: 6 },
  surgeBarSoon: { borderColor: TONE.surge },
  surgeBarLive: { borderColor: PAPER.stickerWhite, backgroundColor: '#982152' },
  surgeFill: { ...FILL_LEFT, backgroundColor: '#FBCFE8' },
  surgeFillLive: { backgroundColor: TONE.surge },
  surgePulseRing: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 2, borderColor: TONE.surge },
  surgePulseRingLive: { borderColor: '#FFFDF5' },
  surgeText: { ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight: '900', color: INK, letterSpacing: 0.2 },
  surgeTextCompact: { fontSize: 11, letterSpacing: 0.1 },
});
