/** Live Balatro-Style Score Equation Bar (`MultiplierIgnition`). */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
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
import { Polygon, Svg } from 'react-native-svg';
import { band } from '@/audio';
import { PaperTextureLayer } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { BTN_PRESS, cascadeDelay, EASE, MS, SCALE, SPRING, SQUASH_TIER, STAGGER, volumeScale } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { TactilePressable } from '../components/ui';
import type { RunState, SetIgnition } from '../types';
import { INK } from '../ui/theme';
import { fxMs } from './clock';
import { cancelAll, useScaleStyle } from './fxShared';
import {
  buildBalatroBreakdown,
  computePrimedEquation,
  fmtIgnition as fmt,
  primedRunSignature,
  type HeatTier,
} from './ignitionEquation';
import { FX_TIMING } from './script';

export {
  buildBalatroBreakdown,
  buildIgnitionPlan,
  computePrimedEquation,
  evalPrimedConditions,
  evalPrimedScaleCount,
  FOLLOW_UP_DAMAGE_LINE_TYPES,
  heatTierFor,
  ignitionFromLogEntry,
  type BalatroBreakdown,
  type HeatTier,
  type IgnitionPlan,
  type IgnitionStep,
  type PrimedEquation,
  type PrimedEquationItem,
  type TallyStep,
} from './ignitionEquation';

const HAS_SVG =
  (typeof Svg === 'function' || (typeof Svg === 'object' && Svg !== null)) &&
  (typeof Polygon === 'function' || (typeof Polygon === 'object' && Polygon !== null));

interface Props {
  ignition: SetIgnition | null; run?: RunState; enabled: boolean; wide?: boolean; compact?: boolean;
  landSeq?: number; impactMs?: number; guardPress?: boolean; onPress?: () => void;
}

const FlameTongue = memo(function FlameTongue({
  color, offset, delay, active, triggerId = 0,
}: { color: string; offset: number; delay: number; active: boolean; triggerId?: number }) {
  const appActive = useAppActive();
  const running = active && appActive;
  const bob = useSharedValue(0);
  useEffect(() => {
    if (!running) { cancelAnimation(bob); bob.value = 0; return; }
    // Crisp 4-flicker blazing burst per big hit via UI-thread delay, then rests warm at 0 idle RAFs
    bob.value = 0;
    bob.value = withDelay(
      fxMs(delay),
      withRepeat(
        withSequence(
          withTiming(1, { duration: fxMs(MS.quick), easing: EASE.drift }),
          withTiming(0, { duration: fxMs(MS.quick + 20), easing: EASE.drift }),
        ),
        4,
      ),
    );
    return () => cancelAnimation(bob);
  }, [running, delay, triggerId, bob]);
  const anim = useAnimatedStyle(() => {
    const vs = volumeScale(0.85 + bob.value * 0.3, SQUASH_TIER.lively.conserve);
    return {
      opacity: 0.72 + bob.value * 0.28,
      transform: [{ translateY: -bob.value * 2.5 }, { scaleX: vs.scaleX }, { scaleY: vs.scaleY }, { rotate: `${offset > 0 ? 8 : -8}deg` }],
    };
  });
  return <Animated.View pointerEvents="none" style={[st.flame, { backgroundColor: color, left: `${50 + offset}%` as unknown as number }, anim]} />;
});

const MultiplierIgnition: React.FC<Props> = memo(function MultiplierIgnition({
  ignition, run, enabled, wide = false, compact = false, landSeq, impactMs = FX_TIMING.flightMs, guardPress = false, onPress,
}) {
  const appActive = useAppActive();
  const sysReduced = useReducedMotion();
  const textScale = useTextScale();
  const animate = enabled && !sysReduced;

  const breakdown = useMemo(() => (ignition ? buildBalatroBreakdown(ignition) : null), [ignition]);
  const hasIgnition = Boolean(ignition);
  const primedSig = !hasIgnition ? primedRunSignature(run) : '';
  const primed = useMemo(
    () => (run && !hasIgnition ? computePrimedEquation(run) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [hasIgnition, primedSig, run?.weapons, run?.weaponEvolutions, run?.growth, run?.fightScaling, run?.summitScaling, run?.passives]
  );

  const [stepIdx, setStepIdx] = useState(() => (ignition ? 0 : -1));
  const [phase, setPhase] = useState<'primed' | 'tally' | 'settled'>(() => (ignition ? (animate ? 'tally' : 'settled') : 'primed'));
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  const slamFnRef = useRef<(() => void) | null>(null);
  const prevLandSeqRef = useRef<number | undefined>(landSeq);
  const impactMsRef = useRef(impactMs);
  impactMsRef.current = impactMs;

  const baseScale = useSharedValue(1), multScale = useSharedValue(1), bonusScale = useSharedValue(1), totalScale = useSharedValue(1);

  useEffect(() => {
    timers.current.forEach(clearTimeout); timers.current = []; slamFnRef.current = null;
    if (!ignition || !breakdown || !animate) {
      setPhase(!ignition || !breakdown ? 'primed' : 'settled');
      setStepIdx(!ignition || !breakdown ? -1 : breakdown.steps.length - 1);
      baseScale.value = 1; multScale.value = 1; bonusScale.value = 1; totalScale.value = 1;
      return;
    }
    const lastIdx = breakdown.steps.length - 1;
    const popValue = (sv: { value: number }) => {
      sv.value = withSequence(
        withTiming(SCALE.pop, { duration: fxMs(Math.round(MS.feedback * 0.55)), easing: EASE.enter }),
        withTiming(1, { duration: fxMs(Math.round(MS.feedback * 0.8)), easing: EASE.ui })
      );
    };
    setPhase('tally'); setStepIdx(0); popValue(baseScale);

    const plannedImpact = Math.max(80, impactMsRef.current), windowMs = Math.max(40, plannedImpact - 32), extraCount = breakdown.steps.length - 1;
    let lastStepDelay = 0;
    for (let i = 1; i < breakdown.steps.length; i++) {
      const step = breakdown.steps[i];
      const rawDelay = Math.min(cascadeDelay(i, STAGGER.item), Math.round((i / extraCount) * windowMs));
      lastStepDelay = Math.max(lastStepDelay, rawDelay);
      timers.current.push(setTimeout(() => {
        setStepIdx(i);
        popValue(step.kind === 'base' ? baseScale : step.kind === 'mult' ? multScale : bonusScale);
        band.cue('multStep', { slot: 0, amount: i });
      }, fxMs(rawDelay)));
    }

    let slammed = false;
    const fireSlam = () => {
      if (slammed) return;
      slammed = true; slamFnRef.current = null; timers.current.forEach(clearTimeout); timers.current = [];
      setStepIdx(lastIdx); setPhase('settled');
      totalScale.value = 0.86;
      totalScale.value = withSequence(withTiming(SCALE.reward, { duration: fxMs(Math.round(MS.feedback * 0.7)), easing: EASE.enter }), withSpring(1, SPRING.lively));
      band.cue('multSlam', { slot: 0, amount: breakdown.heatTier });
    };
    slamFnRef.current = fireSlam;
    timers.current.push(setTimeout(fireSlam, fxMs(landSeq !== undefined ? Math.max(lastStepDelay + 55, plannedImpact + 120) : Math.max(lastStepDelay + 32, plannedImpact))));

    return () => { slamFnRef.current = null; timers.current.forEach(clearTimeout); timers.current = []; cancelAll(baseScale, multScale, bonusScale, totalScale); };
  }, [ignition?.id, breakdown, animate, baseScale, multScale, bonusScale, totalScale]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (landSeq === undefined) { prevLandSeqRef.current = undefined; return; }
    if (prevLandSeqRef.current !== undefined && landSeq !== prevLandSeqRef.current) slamFnRef.current?.();
    prevLandSeqRef.current = landSeq;
  }, [landSeq]);

  const baseAnim = useScaleStyle(baseScale), multAnim = useScaleStyle(multScale), bonusAnim = useScaleStyle(bonusScale), totalAnim = useScaleStyle(totalScale);
  const [eqRowBox, setEqRowBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null);

  if (!breakdown && !primed) return null;

  const showingSet = Boolean(breakdown && (phase !== 'primed' || !primed));
  const activeStep = showingSet && breakdown ? breakdown.steps[Math.max(0, Math.min(stepIdx, breakdown.steps.length - 1))] : null;
  const shownBase = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.baseAfter : breakdown.finalBase) : primed!.base;
  const shownMult = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.multAfter : breakdown.finalMult) : primed!.mult;
  const shownBonus = showingSet && breakdown ? (phase === 'tally' && activeStep ? activeStep.bonusAfter : breakdown.finalBonus) : 0;
  const shownTotal = showingSet && breakdown ? (phase === 'tally' ? Math.round(shownBase * shownMult + shownBonus) : breakdown.finalTotal) : primed!.total;
  const heatTier: HeatTier = showingSet && breakdown ? breakdown.heatTier : 0;
  const isBlazing = animate && phase === 'settled' && heatTier >= 2, isNuclear = animate && phase === 'settled' && heatTier >= 3;
  const isCompactBar = compact || (eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 376);
  const isUltraCompactBar = eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 268;
  const isTinyBar = eqRowBox !== null && eqRowBox.w > 0 && eqRowBox.w < 210;
  const hasFinalBonus = showingSet && !!breakdown && breakdown.finalBonus > 0;
  const isCompactBonus = isCompactBar && hasFinalBonus;
  const tagText = isCompactBar ? (!showingSet ? 'NEXT' : phase === 'tally' ? 'HIT' : 'LAST') : (!showingSet ? 'NEXT HIT' : phase === 'tally' ? 'HIT' : 'LAST HIT');
  const pillValFont = { fontSize: scaleText(isTinyBar ? 10 : isCompactBonus ? 11 : 11.5, textScale) };
  const totalFont = { fontSize: scaleText(isTinyBar ? 11 : isCompactBonus ? 11.5 : 12.5, textScale) };
  const baseA11y = `${showingSet ? (ignition?.math.matchType ? `Last hit (${ignition.math.matchType})` : 'Last hit') : 'Next hit'}: ${fmt(shownTotal)} damage (Base ${fmt(shownBase)} times ${fmt(shownMult)}).`;
  const opStyle = [st.op, !showingSet && st.opPrimed, (isCompactBonus || isTinyBar) && st.opCompactBonus];
  const flames = isNuclear ? [['#38BDF8', -24, 0], ['#FDE047', 0, 70], ['#22D3EE', 22, 130]] as const : [['#FB923C', -24, 0], ['#FACC15', 0, 70], ['#F97316', 22, 130]] as const;
  const heatBarStyle = showingSet && (heatTier === 1 ? st.barHot : heatTier === 2 ? st.barBlazing : heatTier === 3 ? st.barNuclear : null);
  const heatTotalStyle = showingSet && (heatTier === 1 ? st.totalHot : heatTier === 2 ? st.totalBlazing : heatTier === 3 ? st.totalNuclear : null);

  const inner = (
    <View style={[st.bar, !showingSet && st.barPrimed, isCompactBar && st.barCompact, isCompactBonus && st.barCompactBonus, heatBarStyle]}>
      <PaperTextureLayer tone="kraft" opacity={showingSet && heatTier >= 2 ? 0.22 : 0.35} />
      <View pointerEvents="none" style={st.barTopRim} />
      {!showingSet && <View pointerEvents="none" style={st.barPrimedStitch} />}
      <View
        style={[st.eqRow, isCompactBar && st.eqRowCompact, isCompactBonus && st.eqRowCompactBonus]}
        onLayout={e => {
          const { x, y, width: w, height: h } = e.nativeEvent.layout;
          setEqRowBox(prev => (prev && prev.x === x && prev.y === y && prev.w === w && prev.h === h ? prev : { x, y, w, h }));
        }}
      >
        <View style={[st.tagPill, HAS_SVG && st.tagPillChevron, isCompactBar && st.tagPillCompact, (isCompactBonus || isTinyBar) && st.tagPillCompactBonus, !HAS_SVG && phase === 'tally' && st.tagPillLive]}>
          {HAS_SVG && (
            <View pointerEvents="none" style={StyleSheet.absoluteFill}>
              <Svg width="100%" height="100%" viewBox="0 0 64 24" preserveAspectRatio="none">
                <Polygon points="2,2 55,2 63,12 55,23 2,23" fill="rgba(54, 41, 32, 0.16)" />
                <Polygon points="1,1 54,1 62,12 54,22 1,22" fill={phase === 'tally' ? PAPER.gold : PAPER.cream} stroke={phase === 'tally' ? PAPER.goldEdge : '#BFA377'} strokeWidth={1.6} strokeLinejoin="round" />
              </Svg>
            </View>
          )}
          <Text style={[st.tagText, isTinyBar && st.tagTextTiny]} numberOfLines={1}>{tagText}</Text>
        </View>

        <View style={[st.eqMath, isCompactBar && st.eqMathCompact, (isCompactBonus || isTinyBar) && st.eqMathCompactBonus]}>
          <Animated.View style={[st.eqPill, st.basePill, !showingSet && st.primedEqPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, baseAnim]} testID="score-base-pill">
            {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>BASE</Text>}
            <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownBase)}</Text>
          </Animated.View>
          <Text style={opStyle}>×</Text>
          <Animated.View style={[st.eqPill, st.multPill, !showingSet && st.primedEqPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, showingSet && shownMult > 1.01 && st.multPillHot, multAnim]} testID="score-mult-pill">
            {!isUltraCompactBar && <Text style={[st.pillCap, !showingSet && st.primedEqCap]}>MULT</Text>}
            <Text style={[st.pillVal, !showingSet && st.primedEqVal, pillValFont]} numberOfLines={1}>{fmt(shownMult)}×</Text>
          </Animated.View>
          {hasFinalBonus && (
            <>
              <Text style={[...opStyle, shownBonus <= 0 && { opacity: 0.3 }]}>+</Text>
              <Animated.View style={[st.eqPill, st.bonusPill, isCompactBar && st.pillCompact, isCompactBonus && st.pillCompactBonus, shownBonus <= 0 && { opacity: 0.3 }, bonusAnim]} testID="score-bonus-pill">
                <Text style={[st.pillVal, pillValFont]} numberOfLines={1}>{fmt(shownBonus)}</Text>
              </Animated.View>
            </>
          )}
          <Text style={opStyle}>=</Text>
          <Animated.View style={[st.totalWrap, totalAnim]}>
            {isBlazing && flames.map(([c, off, d], i) => <FlameTongue key={i} color={c} offset={off} delay={d} active={isBlazing && appActive} triggerId={ignition?.id} />)}
            <View style={[st.totalBadge, !showingSet && st.totalBadgePrimed, isCompactBar && st.totalBadgeCompact, (isCompactBonus || isTinyBar) && st.totalBadgeCompactBonus, heatTotalStyle]}>
              <Text testID="multiplier-ignition-total" style={[st.totalText, totalFont, showingSet && heatTier >= 2 && { color: '#FFFFFF' }]} numberOfLines={1}>{fmt(shownTotal)}</Text>
              {!isTinyBar && <Text style={[st.totalUnit, { fontSize: scaleText(11, textScale) }, showingSet && heatTier >= 2 && { color: 'rgba(255,255,255,0.92)' }]} numberOfLines={1}>{isCompactBar ? 'dmg' : 'damage'}</Text>}
            </View>
          </Animated.View>
        </View>
        {onPress && <View style={[st.infoSpacer, isCompactBonus && st.infoSpacerCompactBonus]} />}
      </View>
    </View>
  );

  return (
    <View style={st.outerWrap}>
      {onPress ? (
        <>
          <TactilePressable
            testID="multiplier-ignition"
            onPress={guardPress ? NOOP_PRESS : onPress}
            onLongPress={guardPress ? onPress : undefined}
            delayLongPress={250}
            hitSlop={wide ? { top: 8, bottom: 8, left: 4, right: 4 } : { top: 16, bottom: 0, left: 4, right: 4 }}
            pressScale={guardPress ? 1 : 0.985}
            translateY={guardPress ? 0 : BTN_PRESS.smallTranslateY}
            accessibilityRole="button"
            accessibilityLabel={`${baseA11y} ${guardPress ? 'Hold or tap question mark for full damage breakdown.' : 'Tap for full damage breakdown.'}`}
            style={st.wrap}
          >
            {inner}
          </TactilePressable>
          <TactilePressable
            testID="score-info-dot"
            onPress={onPress}
            hitSlop={wide ? { top: 12, bottom: 12, left: 12, right: 12 } : { top: 20, bottom: 0, left: 12, right: 12 }}
            translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="button"
            accessibilityLabel="Inspect damage breakdown"
            style={[st.infoDot, isCompactBonus && st.infoDotCompactBonus, { top: (eqRowBox?.y ?? 3.5) + ((eqRowBox?.h ?? 23) - (isCompactBonus ? 21 : 23)) / 2, right: eqRowBox?.x ?? 7.5 }]}
          >
            <View pointerEvents="none" style={st.infoDotStitch} />
            <Text style={st.infoText}>?</Text>
          </TactilePressable>
        </>
      ) : (
        <View testID="multiplier-ignition" accessibilityLabel={baseA11y} style={st.wrap}>{inner}</View>
      )}
    </View>
  );
}, (prev, next) => {
  if (prev.ignition !== next.ignition || prev.enabled !== next.enabled || prev.wide !== next.wide || prev.compact !== next.compact || prev.landSeq !== next.landSeq || prev.impactMs !== next.impactMs || prev.guardPress !== next.guardPress || prev.onPress !== next.onPress) return false;
  if (next.ignition !== null && prev.ignition !== null) return true;
  if (prev.run === next.run) return true;
  if (!prev.run || !next.run) return false;
  return (
    prev.run.weapons === next.run.weapons && prev.run.weaponEvolutions === next.run.weaponEvolutions &&
    prev.run.growth === next.run.growth && prev.run.fightScaling === next.run.fightScaling &&
    prev.run.summitScaling === next.run.summitScaling && prev.run.passives === next.run.passives &&
    primedRunSignature(prev.run) === primedRunSignature(next.run)
  );
});

const NOOP_PRESS = () => {};

const st = StyleSheet.create({
  outerWrap: { width: '100%', position: 'relative', zIndex: 30 },
  wrap: { width: '100%' },
  bar: { position: 'relative', backgroundColor: '#AC8B5C', borderRadius: 9, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#8A6A42', borderBottomColor: PAPER.corrugated, paddingHorizontal: 6, paddingVertical: 3, overflow: 'hidden', ...PAPER_SHADOW.sm },
  barPrimed: { backgroundColor: PAPER.gold, borderColor: PAPER.goldDark, borderBottomColor: PAPER.goldEdge },
  barTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.4, backgroundColor: PAPER_RIM.light },
  barPrimedStitch: { position: 'absolute', top: 2, right: 2.5, bottom: 2, left: 2.5, borderRadius: 6.5, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(130, 88, 12, 0.36)' },
  barCompact: { paddingHorizontal: 4 },
  barCompactBonus: { paddingHorizontal: 2.5 },
  barHot: { borderColor: '#B86314', backgroundColor: '#C57B2E' },
  barBlazing: { borderColor: '#15803D', backgroundColor: '#14533C' },
  barNuclear: { borderColor: '#1F6C9C', backgroundColor: '#1E344D' },
  eqRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 3, minHeight: 23 },
  eqRowCompact: { gap: 2 },
  eqRowCompactBonus: { gap: 1.5 },
  eqMath: { flex: 1, flexShrink: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, overflow: 'hidden' },
  eqMathCompact: { gap: 2 },
  eqMathCompactBonus: { gap: 1 },
  tagPill: { position: 'relative', minWidth: 54, flexShrink: 0, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.cream, borderRadius: 5, borderWidth: 1.2, borderColor: PAPER.kraftRim, paddingLeft: 5.5, paddingRight: 10, paddingVertical: 2 },
  tagPillChevron: { backgroundColor: 'transparent', borderWidth: 0, borderRadius: 0 },
  tagPillCompact: { minWidth: 42, paddingLeft: 4.5, paddingRight: 9 },
  tagPillCompactBonus: { minWidth: 35, paddingLeft: 3.5, paddingRight: 7 },
  tagPillLive: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  tagText: { position: 'relative', zIndex: 2, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: INK },
  tagTextTiny: { fontSize: 9.5, letterSpacing: 0.1 },
  eqPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, borderRadius: 5, borderWidth: 1.25, borderBottomWidth: 2, paddingHorizontal: 5.5, paddingVertical: 1 },
  basePill: { backgroundColor: '#1E6F9A', borderColor: '#134C6B', minWidth: 46 },
  multPill: { backgroundColor: '#6D28D9', borderColor: '#4C1D95', minWidth: 44 },
  multPillHot: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  bonusPill: { backgroundColor: PAPER.terracotta, borderColor: '#8E3E12', paddingHorizontal: 5 },
  pillCompact: { minWidth: 0, paddingHorizontal: 4, gap: 2 },
  pillCompactBonus: { minWidth: 0, paddingHorizontal: 2.5, gap: 1.5 },
  primedEqPill: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, paddingHorizontal: 1.5, minWidth: 0 },
  primedEqCap: { color: '#5C3D12' },
  primedEqVal: { color: INK },
  pillCap: { fontSize: 11, fontWeight: '900', color: 'rgba(255,253,247,0.88)', letterSpacing: 0.25 },
  pillVal: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  op: { fontSize: 11.5, fontWeight: '900', color: '#FFFDF7' },
  opCompactBonus: { fontSize: 11 },
  opPrimed: { color: '#5C3D12' },
  totalWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center' },
  flame: { position: 'absolute', top: -2.5, width: 6.5, height: 7, borderTopLeftRadius: 5, borderTopRightRadius: 5, borderBottomLeftRadius: 2, borderBottomRightRadius: 2, marginLeft: -3.25 },
  totalBadge: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: 3, backgroundColor: PAPER.gold, borderRadius: 6, borderWidth: 1.3, borderBottomWidth: 2.2, borderColor: PAPER.goldEdge, paddingHorizontal: 7, paddingVertical: 1, minWidth: 56 },
  totalBadgeCompact: { minWidth: 0, paddingHorizontal: 5, gap: 2 },
  totalBadgeCompactBonus: { minWidth: 0, paddingHorizontal: 3, gap: 1.5 },
  totalBadgePrimed: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, paddingHorizontal: 2, minWidth: 0 },
  totalHot: { backgroundColor: '#F3B42D' },
  totalBlazing: { backgroundColor: '#15803D', borderColor: PAPER.goldLight },
  totalNuclear: { backgroundColor: '#1E73B8', borderColor: '#9CD8F7' },
  totalText: { flexShrink: 1, fontSize: 12.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'], letterSpacing: 0.2 },
  totalUnit: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  infoSpacer: { width: 25, flexShrink: 0 },
  infoSpacerCompactBonus: { width: 22 },
  infoDot: { position: 'absolute', zIndex: 2, width: 23, height: 23, borderRadius: 6.5, backgroundColor: PAPER.cream, borderWidth: 1.35, borderBottomWidth: 2.2, borderColor: '#B89B6E', borderBottomColor: '#8B6B40', alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.sm },
  infoDotCompactBonus: { width: 21, height: 21 },
  infoDotStitch: { position: 'absolute', top: 2, right: 2, bottom: 2, left: 2, borderRadius: 3.5, borderWidth: 0.9, borderStyle: 'dashed', borderColor: 'rgba(136, 102, 64, 0.55)' },
  infoText: { fontSize: 11.5, fontWeight: '900', color: INK },
});

export default MultiplierIgnition;
