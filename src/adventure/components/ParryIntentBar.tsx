/**
 * Live in-fight Set-Parry telegraph & Stagger bar (60fps GPU scaleX interpolation).
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CraftIcon, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { ACCESSIBLE, EASE, MS, SPRING, STAYS, exitMs } from '@/utils/motion';
import type { ParryRequirement, ParryState } from '../types';
import { PARRY_RULES } from '../data/parry';
import { isInPerfectWindow, perfectWindowBounds } from '../engine/parry';
import { CENTER, FILL_LEFT, FLEX_MIN, ROW, TABULAR } from './armoryHudShared';
import { INK } from './ui';

const PARRY_TICK_MS = 250;
type VisualPhase = 'calm' | 'windup' | 'perfect' | 'staggered';

interface Props {
  parry: ParryState; active: boolean; counterOverride?: ParryRequirement;
  counterAvailable?: boolean; compact?: boolean; effects?: boolean; onPress?: () => void;
}

const ParryIntentBar: React.FC<Props> = ({
  parry, active, counterOverride, counterAvailable = true, compact = false, effects = true, onPress,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const colorblind = useColorblind();
  const effectiveCounter = counterOverride ?? parry.spec.counter;
  const meta = formatParryCounterMeta(effectiveCounter, colorblind);
  const perfect = isInPerfectWindow(parry);
  const staggered = parry.phase === 'staggered';
  const windup = parry.phase === 'windup';
  const visualPhase: VisualPhase = staggered ? 'staggered' : perfect ? 'perfect' : windup ? 'windup' : 'calm';
  const secs = Math.max(0.1, parry.msLeft / 1000);
  const secsText = secs < 4 ? `${secs.toFixed(1)}s` : `${Math.ceil(secs)}s`;

  const progress = parry.durationMs > 0
    ? Math.max(0, Math.min(1, windup ? 1 - parry.msLeft / parry.durationMs : parry.msLeft / parry.durationMs))
    : 0;
  const perfectBounds = windup && parry.durationMs > 0 ? perfectWindowBounds(parry) : null;
  const perfectLeftPct = perfectBounds ? Math.max(0, Math.min(96, perfectBounds.startPct * 100)) : null;
  const perfectWidthPct = perfectBounds ? Math.max(8, Math.min(100 - (perfectLeftPct ?? 0), (perfectBounds.endPct - perfectBounds.startPct) * 100)) : null;

  const fillSv = useSharedValue(progress);
  const deflectWipe = useSharedValue(0);
  const prevPhaseRef = useRef(parry.phase);
  const prevWipePhaseRef = useRef(parry.phase);
  const glideActive = active && appActive && effects && !reducedMotion && (windup || staggered) && parry.durationMs > 0;

  useEffect(() => {
    const prevPhase = prevWipePhaseRef.current;
    prevWipePhaseRef.current = parry.phase;
    if (!glideActive || parry.phase !== 'staggered') { cancelAnimation(deflectWipe); deflectWipe.value = 0; return; }
    if (prevPhase === 'windup' && parry.phase === 'staggered') {
      cancelAnimation(deflectWipe);
      deflectWipe.value = 0.01;
      deflectWipe.value = withSequence(withTiming(1, { duration: MS.feedback, easing: EASE.enter }), withTiming(0, { duration: 40, easing: EASE.exitSoft }));
    }
    return () => { cancelAnimation(deflectWipe); deflectWipe.value = 0; };
  }, [parry.phase, glideActive, deflectWipe]);

  useEffect(() => {
    const prevPhase = prevPhaseRef.current;
    const phaseChanged = prevPhase !== parry.phase;
    prevPhaseRef.current = parry.phase;
    if (!glideActive) { cancelAnimation(fillSv); fillSv.value = progress; return; }

    const delta = PARRY_TICK_MS / parry.durationMs;
    const nextProgress = windup ? Math.min(1, progress + delta) : Math.max(0, progress - delta);
    if (phaseChanged) {
      cancelAnimation(fillSv);
      const snapMs = prevPhase === 'windup' && parry.phase === 'staggered' ? 70 : 80;
      fillSv.value = withSequence(
        withTiming(progress, { duration: snapMs, easing: EASE.enter }),
        withTiming(nextProgress, { duration: Math.max(40, PARRY_TICK_MS - snapMs), easing: EASE.linear })
      );
      return () => cancelAnimation(fillSv);
    }
    if (Math.abs(fillSv.value - progress) > 0.14) { cancelAnimation(fillSv); fillSv.value = progress; }
    fillSv.value = withTiming(nextProgress, { duration: PARRY_TICK_MS, easing: EASE.linear });
    return () => cancelAnimation(fillSv);
  }, [progress, parry.phase, parry.durationMs, windup, glideActive, fillSv]);

  const fillStyle = useAnimatedStyle(() => ({ opacity: fillSv.value <= 0.001 ? 0 : 1, transform: [{ scaleX: Math.max(0.0001, fillSv.value) }] }));
  const deflectWipeStyle = useAnimatedStyle(() => ({
    opacity: deflectWipe.value <= 0.001 ? 0 : Math.min(0.92, 1 - deflectWipe.value * 0.45),
    transform: [{ scaleX: Math.max(0.0001, deflectWipe.value) }],
  }));

  const rimPulse = useSharedValue(0);
  const shouldPulse = active && appActive && effects && !reducedMotion && (perfect || staggered);
  useEffect(() => {
    if (!shouldPulse) { cancelAnimation(rimPulse); rimPulse.value = perfect || staggered ? 0.45 : 0; return; }
    rimPulse.value = 0.2;
    rimPulse.value = withRepeat(withTiming(1, { duration: MS.move, easing: EASE.drift }), -1, true);
    return () => cancelAnimation(rimPulse);
  }, [shouldPulse, perfect, staggered, rimPulse]);
  const rimStyle = useAnimatedStyle(() => ({ opacity: rimPulse.value }));

  const prevVisualPhaseRef = useRef<VisualPhase>(visualPhase);
  const iconScale = useSharedValue(1);
  const iconOp = useSharedValue(1);
  const phaseFlash = useSharedValue(0);
  useEffect(() => {
    const changed = prevVisualPhaseRef.current !== visualPhase;
    prevVisualPhaseRef.current = visualPhase;
    if (!changed) return;
    cancelAnimation(iconScale); cancelAnimation(iconOp); cancelAnimation(phaseFlash);
    if (!effects || reducedMotion) {
      iconScale.value = 1; iconOp.value = 1; phaseFlash.value = 0.24;
      phaseFlash.value = withTiming(0, { duration: ACCESSIBLE.fadeMs, easing: EASE.exitSoft, ...STAYS });
      return;
    }
    const big = visualPhase === 'perfect' || visualPhase === 'staggered';
    iconOp.value = 0.4;
    iconOp.value = withTiming(1, { duration: 64, easing: EASE.ui });
    iconScale.value = 0.84;
    iconScale.value = withSequence(withTiming(big ? 1.28 : 1.18, { duration: 72, easing: EASE.enter }), withSpring(1, SPRING.snappy));
    phaseFlash.value = big ? 0.44 : 0.28;
    phaseFlash.value = withTiming(0, { duration: MS.quick, easing: EASE.exitSoft });
    return () => { cancelAnimation(iconScale); cancelAnimation(iconOp); cancelAnimation(phaseFlash); };
  }, [visualPhase, effects, reducedMotion, iconScale, iconOp, phaseFlash]);

  const iconAnimStyle = useAnimatedStyle(() => ({ opacity: iconOp.value, transform: [{ scale: iconScale.value }] }));
  const flashAnimStyle = useAnimatedStyle(() => ({ opacity: phaseFlash.value }));

  const showStall = windup && effectiveCounter.kind !== 'any' && !counterAvailable;
  const stallProg = useSharedValue(showStall ? 1 : 0);
  useEffect(() => {
    cancelAnimation(stallProg);
    stallProg.value = !effects || reducedMotion
      ? withTiming(showStall ? 1 : 0, { duration: ACCESSIBLE.fadeMs, easing: showStall ? EASE.ui : EASE.exitSoft, ...STAYS })
      : withTiming(showStall ? 1 : 0, { duration: showStall ? MS.quick : exitMs(MS.quick), easing: showStall ? EASE.popSoft : EASE.exitSoft });
    return () => cancelAnimation(stallProg);
  }, [showStall, effects, reducedMotion, stallProg]);

  const stallStyle = useAnimatedStyle(() => ({
    opacity: Math.max(0, Math.min(1, stallProg.value)),
    transform: [{ translateX: reducedMotion ? 0 : (1 - Math.min(1, stallProg.value)) * 6 }, { scale: reducedMotion ? 1 : 0.88 + 0.12 * stallProg.value }],
  }));

  const fullLabel = staggered
    ? `BLOCKED! STAGGERED: +${PARRY_RULES.staggerFlatBonus} & ×${PARRY_RULES.staggerDamageMult} DMG · ${secsText}`
    : perfect ? `★ PERFECT PARRY! ${meta.shortLabel} · ${secsText}`
    : windup ? `${parry.spec.attackName.toUpperCase()} · ${meta.shortLabel} · ${secsText}`
    : `Parry: ${meta.shortLabel} · next in ${secsText}`;
  const label = compact
    ? staggered ? `STAGGER ×${PARRY_RULES.staggerDamageMult} · ${secsText}` : perfect ? `★ PERFECT · ${secsText}` : `${meta.shortLabel} · ${secsText}`
    : fullLabel;

  const iconName = staggered ? 'lorc/shield-reflect' : perfect ? 'lorc/sword-clash' : parry.spec.icon;
  const craftIconName: CraftIconName | null = staggered ? 'shield'
    : perfect ? 'swords'
    : /fire|flame|ember|inferno/i.test(parry.spec.icon) ? 'flame'
    : /sword|blade|claw|slash|swipe/i.test(parry.spec.icon) ? 'swords'
    : /skull/i.test(parry.spec.icon) ? 'skull' : null;
  const iconColor = staggered ? '#0F766E' : perfect ? INK : windup ? '#991B1B' : meta.color;
  const flashColor = staggered ? '#5EEAD4' : perfect ? '#FFF6C2' : windup ? '#FCA5A5' : '#FFFFFF';

  return (
    <TouchableOpacity testID="run-parry-bar" onPress={onPress} disabled={!onPress} activeOpacity={0.8} accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={fullLabel} style={FLEX_MIN}>
      <View style={[st.bar, compact && st.barCompact, windup && st.barWindup, perfect && st.barPerfect, staggered && st.barStaggered]}>
        <PaperTextureLayer tone="cream" opacity={0.28} borderRadius={compact ? 7 : 999} />
        {(windup || staggered) && (
          <Animated.View testID="parry-bar-fill" pointerEvents="none" style={[st.fill, windup && st.fillWindup, perfect && st.fillPerfect, staggered && st.fillStaggered, fillStyle]} />
        )}
        {perfectLeftPct !== null && perfectWidthPct !== null && (
          <View testID="parry-perfect-zone" pointerEvents="none" style={[st.perfectZone, perfect && st.perfectZoneActive, { left: `${perfectLeftPct}%`, width: `${perfectWidthPct}%` }]}>
            <Text style={[st.perfectStar, perfect && st.perfectStarActive]} numberOfLines={1}>★</Text>
          </View>
        )}
        <Animated.View pointerEvents="none" testID="parry-deflect-wipe" style={[st.deflectWipe, deflectWipeStyle]} />
        <Animated.View pointerEvents="none" testID="parry-bar-phase-flash" style={[st.phaseFlash, compact && st.radiusCompact, { backgroundColor: flashColor }, flashAnimStyle]} />
        <View pointerEvents="none" style={[st.stitchInset, compact && st.stitchInsetCompact, windup && st.stitchWindup, perfect && st.stitchPerfect, staggered && st.stitchStaggered]} />
        {(perfect || staggered) && (
          <Animated.View pointerEvents="none" testID="parry-bar-pulse-ring" style={[st.pulseRing, compact && st.radiusCompact, perfect ? st.pulseRingPerfect : st.pulseRingStaggered, rimStyle]} />
        )}
        <Animated.View style={iconAnimStyle}>
          {craftIconName ? <CraftIcon name={craftIconName} size={compact ? 13 : 14} /> : <Icon name={iconName} size={compact ? 12 : 13} color={iconColor} noShadow />}
        </Animated.View>
        <Text style={[st.text, windup && !perfect && st.textWindup, perfect && st.textPerfect, staggered && st.textStaggered]} numberOfLines={1}>
          {label}
        </Text>
        {showStall && (
          <Animated.View pointerEvents="none" testID="parry-stall-badge" style={[st.stallBadge, stallStyle]}>
            <Text style={st.stallText}>{compact ? '+3s' : 'EXTRA TIME +3s'}</Text>
          </Animated.View>
        )}
      </View>
    </TouchableOpacity>
  );
};

const st = StyleSheet.create({
  bar: { ...ROW, justifyContent: 'center', height: 26, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftDark, borderBottomColor: PAPER.kraftRim, backgroundColor: PAPER.creamDeep, overflow: 'hidden', paddingHorizontal: 8, gap: 4, ...PAPER_SHADOW.sm },
  barCompact: { height: 29, borderRadius: 8, paddingHorizontal: 6 },
  radiusCompact: { borderRadius: 8 },
  barWindup: { borderColor: PAPER.crimson, borderBottomColor: PAPER.crimsonDark, backgroundColor: '#FAE2DF' },
  barPerfect: { borderColor: PAPER.goldEdge, borderBottomColor: INK, backgroundColor: PAPER.gold },
  barStaggered: { borderColor: PAPER.teal, borderBottomColor: PAPER.tealDark, backgroundColor: '#D6EFE9' },
  stitchInset: { position: 'absolute', top: 2, bottom: 2, left: 3, right: 3, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(140, 108, 68, 0.35)' },
  stitchInsetCompact: { borderRadius: 5 },
  stitchWindup: { borderColor: 'rgba(153, 41, 37, 0.45)' },
  stitchPerfect: { borderColor: 'rgba(116, 79, 14, 0.55)' },
  stitchStaggered: { borderColor: 'rgba(25, 77, 70, 0.45)' },
  fill: FILL_LEFT,
  fillWindup: { backgroundColor: '#E89B96' },
  fillPerfect: { backgroundColor: '#E5AA22' },
  fillStaggered: { backgroundColor: '#76C7B7' },
  phaseFlash: { ...StyleSheet.absoluteFillObject, borderRadius: 999 },
  pulseRing: { ...StyleSheet.absoluteFillObject, borderRadius: 999, borderWidth: 2 },
  pulseRingPerfect: { borderColor: '#FFFDF5' },
  pulseRingStaggered: { borderColor: '#0F766E' },
  perfectZone: { ...CENTER, position: 'absolute', top: 0, bottom: 0, backgroundColor: 'rgba(250, 204, 21, 0.56)', borderLeftWidth: 2, borderRightWidth: 2, borderColor: '#B45309' },
  perfectZoneActive: { backgroundColor: 'rgba(253, 224, 71, 0.88)', borderColor: INK },
  perfectStar: { flexShrink: 1, fontSize: 9, fontWeight: '900', color: '#92400E', opacity: 0.72 },
  perfectStarActive: { color: INK, opacity: 0.95 },
  deflectWipe: { ...FILL_LEFT, backgroundColor: '#99F6E4' },
  text: { ...TABULAR, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#57534E' },
  textWindup: { fontWeight: '900', color: '#7F1D1D' },
  textPerfect: { fontWeight: '900', color: INK, letterSpacing: 0.3 },
  textStaggered: { fontWeight: '900', color: '#115E59', letterSpacing: 0.3 },
  stallBadge: { position: 'absolute', right: 3, backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1, borderColor: '#B91C1C', paddingHorizontal: 5, paddingVertical: 1 },
  stallText: { ...TABULAR, fontSize: 8, fontWeight: '900', color: '#B91C1C' },
});

export default ParryIntentBar;
