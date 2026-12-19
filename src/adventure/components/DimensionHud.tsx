/**
 * Live In-Fight Dynamic Board Traits HUD (`DimensionHud`).
 * Memoized on narrow primitive signature; GPU-only badge pop; flat cardstock styling.
 */
import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { PaperTextureLayer } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName } from '@/types';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { ACCESSIBLE, EASE, MS, SCALE, SPRING, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import {
  activeSimplifiedTraits, currentDimensionStep, dimensionMultiplier, dimensionStepMultiplier,
  effectiveDimensions, pickSurgeTrait, TRAIT_DISPLAY_NAME, traitCountLabel,
} from '../engine/dimensions';
import type { RunState } from '../types';
import { INK, TONE } from './ui';

export interface DimensionHudProps {
  run: RunState;
  compact?: boolean;
  effects?: boolean;
  testID?: string;
}

const TRAIT_ORDER: readonly AttributeName[] = ['shape', 'color', 'number', 'shading', 'background'];
const TRAIT_ICON: Readonly<Record<AttributeName, IconName>> = {
  shape: 'delapouite/triangle-target',
  color: 'delapouite/palette',
  number: 'delapouite/dice-six-faces-three',
  shading: 'lorc/layered-armor',
  background: 'lorc/cubes',
};
const DIM_BADGE_PALETTE: Readonly<Record<number, { bg: string; border: string; fg: string }>> = {
  1: { bg: PAPER.cream, border: PAPER.kraftDark, fg: INK },
  2: { bg: '#E0F2FE', border: '#0284C7', fg: '#075985' },
  3: { bg: '#FEF3C7', border: '#D97706', fg: '#92400E' },
  4: { bg: '#FCE7F3', border: TONE.surge, fg: '#831843' },
  5: { bg: '#EDE9FE', border: '#6D28D9', fg: '#4C1D95' },
};

const formatMultiplier = (mult: number): string => `×${mult.toLocaleString()}`;
const formatMoves = (n: number): string => (n === 1 ? '1 move' : `${n} moves`);
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));

const SmoothDimFill: React.FC<{
  pct: number;
  animate: boolean;
  style: object;
  testID?: string;
}> = ({ pct, animate, style, testID }) => {
  const clamped = Math.max(0.001, pct);
  const scaleX = useSharedValue(clamped);

  useEffect(() => {
    cancelAnimation(scaleX);
    if (!animate) {
      scaleX.value = clamped;
      return;
    }
    scaleX.value = withTiming(clamped, { duration: MS.quick, easing: EASE.ui });
    return () => cancelAnimation(scaleX);
  }, [clamped, animate, scaleX]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: scaleX.value }],
  }));

  return <Animated.View pointerEvents="none" testID={testID} style={[style, animStyle]} />;
};

const DimensionHudInner: React.FC<DimensionHudProps> = ({
  run, compact = false, effects = true, testID = 'dimension-hud',
}) => {
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const effDim = effectiveDimensions(run);
  const multText = formatMultiplier(dimensionMultiplier(run));
  const simplified = activeSimplifiedTraits(run);
  const simplifiedCount = simplified.length;
  const stormAdded = run.passive?.stormAddedAttrs ?? [];
  const stormCount = (run.passive?.stormTier ?? 0) > 0 ? stormAdded.length : 0;

  const surgeActive = Boolean(run.surge?.active);
  const surgeTraitAttr = run.surge?.surgeTrait ?? run.dimension?.surgeTrait ?? null;
  const surgeTraitName = surgeTraitAttr ? TRAIT_DISPLAY_NAME[surgeTraitAttr] : null;
  const nextSurgeAttr = run.surge && !surgeActive ? pickSurgeTrait(run) : null;
  const nextSurgeName = nextSurgeAttr ? TRAIT_DISPLAY_NAME[nextSurgeAttr] : null;
  const surgeSecs = run.surge ? Math.max(1, Math.ceil(run.surge.msLeft / 1000)) : 0;

  const activeTraits = TRAIT_ORDER.filter(a => run.attributes.includes(a));
  const nextStep = currentDimensionStep(run);
  const dimState = run.dimension ?? null;

  const prevDimRef = useRef(effDim);
  const badgeScale = useSharedValue(1);
  const badgeOpacity = useSharedValue(1);

  useEffect(() => {
    const prev = prevDimRef.current;
    prevDimRef.current = effDim;
    if (prev === effDim) return;
    cancelAnimation(badgeScale);
    cancelAnimation(badgeOpacity);
    if (!effects || reducedMotion) {
      badgeScale.value = 1;
      badgeOpacity.value = 0.72;
      badgeOpacity.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
      return;
    }
    badgeScale.value = withSequence(
      withTiming(effDim > prev ? SCALE.reward : 0.92, { duration: MS.feedback, easing: EASE.enter }),
      withSpring(1, SPRING.snappy)
    );
    badgeOpacity.value = 1;
    return () => { cancelAnimation(badgeScale); cancelAnimation(badgeOpacity); };
  }, [effDim, effects, reducedMotion, badgeScale, badgeOpacity]);

  useEffect(() => () => { cancelAnimation(badgeScale); cancelAnimation(badgeOpacity); }, [badgeScale, badgeOpacity]);

  const badgeAnimStyle = useAnimatedStyle(() => ({
    opacity: badgeOpacity.value,
    transform: [{ scale: badgeScale.value }],
  }));

  let escalationKind: 'gate' | 'ladder' | 'surge' | 'max' = 'max';
  let escalationText = `MAX ${traitCountLabel(effDim).toUpperCase()} · ${multText}`;
  let escalationPct = 1;
  let gateFallbackText: string | null = null;
  let concurrentSurgeTimerText: string | null = null;
  let concurrentSurgePct = 0;

  if (nextStep && dimState) {
    const targetLabel = traitCountLabel(Math.min(5, dimState.unlockedTraits.length + 1));
    const nextTraitLabel = TRAIT_DISPLAY_NAME[nextStep.addTrait];
    const prevStep = dimState.nextStepIndex > 0 ? dimState.profile.steps[dimState.nextStepIndex - 1] : null;

    if (nextStep.gate) {
      escalationKind = 'gate';
      const curProg = Math.min(nextStep.gate.target, Math.max(0, dimState.gateProgress));
      escalationPct = nextStep.gate.target > 0 ? clamp01(curProg / nextStep.gate.target) : 0;
      if (nextStep.gate.fallbackSec !== undefined) {
        gateFallbackText = `or ${Math.max(1, Math.ceil(nextStep.gate.fallbackSec - dimState.waveElapsedMs / 1000))}s`;
      } else if (nextStep.gate.fallbackMoves !== undefined) {
        gateFallbackText = `or ${formatMoves(Math.max(1, nextStep.gate.fallbackMoves - dimState.waveMatches))}`;
      }
      escalationText = `${nextStep.gate.label} (${curProg}/${nextStep.gate.target}) → ${targetLabel}`;
    } else if (nextStep.atSec !== undefined) {
      escalationKind = 'ladder';
      const startSec = prevStep?.atSec ?? prevStep?.gate?.fallbackSec ?? 0;
      const elapsedSec = dimState.waveElapsedMs / 1000;
      escalationPct = clamp01((elapsedSec - startSec) / Math.max(1, nextStep.atSec - startSec));
      escalationText = `+${nextTraitLabel} (${targetLabel}) in ${Math.max(1, Math.ceil(nextStep.atSec - elapsedSec))}s`;
    } else if (nextStep.atMoves !== undefined) {
      escalationKind = 'ladder';
      const startMoves = prevStep?.atMoves ?? prevStep?.gate?.fallbackMoves ?? 0;
      escalationPct = clamp01((dimState.waveMatches - startMoves) / Math.max(1, nextStep.atMoves - startMoves));
      escalationText = `+${nextTraitLabel} (${targetLabel}) in ${formatMoves(Math.max(1, nextStep.atMoves - dimState.waveMatches))}`;
    }

    // Never hide an active Trait Surge timer while a dimension ladder/gate step is pending.
    if (run.surge && surgeActive) {
      concurrentSurgeTimerText = `SURGE +${surgeTraitName ?? 'Trait'} · ${surgeSecs}s`;
      concurrentSurgePct = clamp01(run.surge.msLeft / Math.max(1, run.surge.surgeMs ?? 15_000));
    }
  } else if (run.surge) {
    escalationKind = 'surge';
    escalationText = surgeActive
      ? `SURGE +${surgeTraitName ?? 'Trait'} · ${surgeSecs}s`
      : nextSurgeName ? `SURGE READY (+${nextSurgeName}) · ${surgeSecs}s` : `SURGE READY · ${surgeSecs}s`;
    escalationPct = surgeActive
      ? clamp01(run.surge.msLeft / Math.max(1, run.surge.surgeMs ?? 15_000))
      : clamp01(1 - run.surge.msLeft / Math.max(1, run.surge.calmMs ?? 45_000));
  }

  const palette = DIM_BADGE_PALETTE[Math.min(5, Math.max(1, effDim))] ?? DIM_BADGE_PALETTE[1];
  const hasModifiers = simplifiedCount > 0 || stormCount > 0 || (surgeActive && Boolean(surgeTraitName)) || Boolean(concurrentSurgeTimerText);
  const clarityDivisor = dimensionStepMultiplier(effDim, Math.max(1, run.attributes.length));
  const nonStormDim = effectiveDimensions({
    attributes: run.attributes.filter(a => !stormAdded.includes(a)),
    simplified: run.simplified,
  });
  const stormMult = stormCount > 0 ? dimensionStepMultiplier(nonStormDim, effDim) : 1;
  const nonSurgeDim = surgeActive && surgeTraitAttr
    ? effectiveDimensions({ attributes: run.attributes.filter(a => a !== surgeTraitAttr), simplified: run.simplified })
    : effDim;
  const surgeStepMult = surgeActive && surgeTraitAttr
    ? dimensionStepMultiplier(nonSurgeDim, effDim)
    : dimensionStepMultiplier(effDim, effDim + 1);
  const scaled11 = scaleText(11, textScale);

  const a11yParts = [
    `${traitCountLabel(effDim)} board, ${multText} damage`,
    `Active traits: ${activeTraits.map(t => TRAIT_DISPLAY_NAME[t]).join(', ')}`,
    ...(simplifiedCount > 0
      ? [
          clarityDivisor > 1
            ? `Clarity Lens minus ${traitCountLabel(simplifiedCount).toLowerCase()}, divided by ${clarityDivisor}`
            : `Clarity Lens simplified ${traitCountLabel(simplifiedCount).toLowerCase()}, keeping full multiplier`,
        ]
      : []),
    ...(stormCount > 0 ? [`Voltaic Storm plus ${traitCountLabel(stormCount).toLowerCase()}, times ${stormMult}`] : []),
    ...(surgeActive && surgeTraitName ? [`Trait Surge plus ${surgeTraitName}, times ${surgeStepMult}`] : []),
    ...(concurrentSurgeTimerText ? [concurrentSurgeTimerText] : []),
    gateFallbackText ? `${escalationText} ${gateFallbackText}` : escalationText,
  ];

  return (
    <View testID={testID} accessibilityLabel={a11yParts.join('. ')} style={[st.card, compact && st.cardCompact]}>
      <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={8} />

      <View style={st.topRow}>
        <Animated.View
          testID="dimension-hud-badge"
          style={[st.dimBadge, compact && st.dimBadgeCompact, { backgroundColor: palette.bg, borderColor: palette.border }, badgeAnimStyle]}
        >
          <Icon name="lorc/cubes" size={compact ? 11 : 12} color={palette.fg} noShadow />
          <Text testID="dimension-hud-mult" style={[st.dimBadgeText, { color: palette.fg, fontSize: scaled11 }]} numberOfLines={1}>
            {`${traitCountLabel(effDim)} · ${multText}`}
          </Text>
        </Animated.View>

        <View style={st.traitsWrap} testID="dimension-hud-traits">
          {activeTraits.map(attr => {
            const isSimp = simplified.includes(attr);
            const isSurgeAttr = surgeActive && surgeTraitAttr === attr;
            const isStormAttr = stormCount > 0 && stormAdded.includes(attr);
            return (
              <View
                key={attr}
                testID={`dimension-trait-${attr}`}
                style={[st.traitPill, isSimp && st.traitPillDimmed, isSurgeAttr && st.traitPillSurge, isStormAttr && st.traitPillStorm]}
              >
                <Icon
                  name={TRAIT_ICON[attr]}
                  size={10.5}
                  color={isSimp ? PAPER.inkSoft : isSurgeAttr ? TONE.surge : isStormAttr ? '#5B21B6' : INK}
                  noShadow
                />
                <Text
                  style={[st.traitPillText, isSimp && st.traitPillTextDimmed, isSurgeAttr && st.traitPillTextSurge, isStormAttr && st.traitPillTextStorm, { fontSize: scaled11 }]}
                  numberOfLines={1}
                >
                  {TRAIT_DISPLAY_NAME[attr]}
                </Text>
              </View>
            );
          })}
        </View>

        {escalationKind !== 'gate' && (
          <View
            testID="dimension-hud-next"
            style={[st.nextWrap, escalationKind === 'surge' && st.nextWrapSurge, escalationKind === 'max' && st.nextWrapMax]}
          >
            {(escalationKind === 'ladder' || escalationKind === 'surge') && (
              <SmoothDimFill
                pct={escalationPct}
                animate={effects && !reducedMotion}
                testID="dimension-hud-progress-fill"
                style={[st.progressFill, escalationKind === 'surge' && st.progressFillSurge]}
              />
            )}
            <Icon
              name={escalationKind === 'max' ? 'lorc/crown' : escalationKind === 'surge' ? 'delapouite/sparkles' : 'delapouite/upgrade'}
              size={11}
              color={escalationKind === 'surge' ? TONE.surge : escalationKind === 'max' ? '#92400E' : '#0369A1'}
              noShadow
            />
            <Text style={[st.nextText, escalationKind === 'surge' && st.nextTextSurge, escalationKind === 'max' && st.nextTextMax, { fontSize: scaled11 }]} numberOfLines={1}>
              {escalationText}
            </Text>
          </View>
        )}
      </View>

      {hasModifiers && (
        <View style={st.modifiersRow} testID="dimension-hud-modifiers">
          {simplifiedCount > 0 && (
            <View testID="dimension-mod-clarity" style={[st.modBadge, st.modClarity]}>
              <Icon name="lorc/spectacle-lenses" size={11} color="#475569" noShadow />
              <Text style={[st.modText, st.modClarityText, { fontSize: scaled11 }]} numberOfLines={1}>
                {clarityDivisor > 1
                  ? `CLARITY −${traitCountLabel(simplifiedCount).toUpperCase()} · ÷${clarityDivisor}`
                  : `CLARITY −${traitCountLabel(simplifiedCount).toUpperCase()} · FULL MULT`}
              </Text>
            </View>
          )}
          {stormCount > 0 && (
            <View testID="dimension-mod-storm" style={[st.modBadge, st.modStorm]}>
              <Icon name="lorc/power-lightning" size={11} color="#5B21B6" noShadow />
              <Text style={[st.modText, st.modStormText, { fontSize: scaled11 }]} numberOfLines={1}>
                {`STORM +${traitCountLabel(stormCount).toUpperCase()} · ${formatMultiplier(stormMult)}`}
              </Text>
            </View>
          )}
          {surgeActive && surgeTraitName && (
            <View testID="dimension-mod-surge" style={[st.modBadge, st.modSurge]}>
              <Icon name="delapouite/sparkles" size={11} color={TONE.surge} noShadow />
              <Text style={[st.modText, st.modSurgeText, { fontSize: scaled11 }]} numberOfLines={1}>
                {`SURGE +${surgeTraitName} · ×${surgeStepMult}`}
              </Text>
            </View>
          )}
          {concurrentSurgeTimerText && (
            <View testID="dimension-hud-surge-timer" style={[st.nextWrap, st.nextWrapSurge, st.concurrentSurgePill]}>
              <SmoothDimFill
                pct={concurrentSurgePct}
                animate={effects && !reducedMotion}
                testID="dimension-hud-surge-fill"
                style={[st.progressFill, st.progressFillSurge]}
              />
              <Icon name="delapouite/sparkles" size={11} color={TONE.surge} noShadow />
              <Text style={[st.nextText, st.nextTextSurge, { fontSize: scaled11 }]} numberOfLines={1}>
                {concurrentSurgeTimerText}
              </Text>
            </View>
          )}
        </View>
      )}

      {escalationKind === 'gate' && (
        <View testID="dimension-hud-gate" style={st.gateRow}>
          <SmoothDimFill pct={escalationPct} animate={effects && !reducedMotion} testID="dimension-hud-gate-fill" style={st.gateFill} />
          <Icon name="lorc/power-lightning" size={12} color="#B45309" noShadow />
          <Text style={[st.gateText, { fontSize: scaled11 }]} numberOfLines={1}>
            {gateFallbackText ? `${escalationText} · ${gateFallbackText}` : escalationText}
          </Text>
        </View>
      )}
    </View>
  );
};

const dimensionHudSignature = (run: RunState): string => {
  const dim = run.dimension;
  const next = currentDimensionStep(run);
  const secBucket = dim && next && (next.atSec !== undefined || next.gate?.fallbackSec !== undefined)
    ? Math.floor(dim.waveElapsedMs / 1000)
    : 0;
  return [
    run.attributes.join(','),
    run.simplified?.attribute ?? '',
    run.simplified?.also?.attribute ?? '',
    run.passive?.stormTier ?? 0,
    (run.passive?.stormAddedAttrs ?? []).join(','),
    run.surge?.active ? 1 : 0,
    run.surge?.surgeTrait ?? '',
    run.surge ? Math.ceil(run.surge.msLeft / 1000) : 0,
    dim?.nextStepIndex ?? -1,
    dim?.waveMatches ?? 0,
    dim?.gateProgress ?? 0,
    dim?.unlockedTraits.length ?? 0,
    secBucket,
  ].join('|');
};

export const DimensionHud = memo(
  DimensionHudInner,
  (prev, next) =>
    prev.compact === next.compact
    && prev.effects === next.effects
    && prev.testID === next.testID
    && dimensionHudSignature(prev.run) === dimensionHudSignature(next.run)
);

const st = StyleSheet.create({
  card: { borderRadius: 8, borderWidth: 1, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream, paddingHorizontal: 7, paddingVertical: 4, gap: 3, overflow: 'hidden' },
  cardCompact: { paddingHorizontal: 5.5, paddingVertical: 2, gap: 2 },
  topRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', rowGap: 2, columnGap: 3.5 },
  dimBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 6, borderWidth: 1.25, paddingHorizontal: 6, paddingVertical: 1.5, flexShrink: 0 },
  dimBadgeCompact: { paddingHorizontal: 4.5, paddingVertical: 0.5 },
  dimBadgeText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'], flexShrink: 1 },
  traitsWrap: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 2.5, flexShrink: 1, minWidth: 0 },
  traitPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: PAPER.creamDeep, borderRadius: 5, borderWidth: 1, borderColor: '#D6C4A6', paddingHorizontal: 4, paddingVertical: 0.5, flexShrink: 1 },
  traitPillDimmed: { backgroundColor: '#EFECE6', borderColor: '#C9C2B6', opacity: 0.72 },
  traitPillSurge: { backgroundColor: PAPER.roseBanner, borderColor: TONE.surge },
  traitPillStorm: { backgroundColor: PAPER.lavenderBanner, borderColor: '#6D28D9' },
  traitPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: INK, flexShrink: 1 },
  traitPillTextDimmed: { color: PAPER.inkSoft, textDecorationLine: 'line-through' },
  traitPillTextSurge: { color: '#831843', fontWeight: '800' },
  traitPillTextStorm: { color: '#4C1D95', fontWeight: '800' },
  nextWrap: { marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 5, borderWidth: 1, borderColor: '#7DD3FC', backgroundColor: '#F0F9FF', paddingHorizontal: 5, paddingVertical: 0.5, overflow: 'hidden', flexShrink: 1, minWidth: 0 },
  concurrentSurgePill: { marginLeft: 0 },
  nextWrapSurge: { borderColor: TONE.surge, backgroundColor: PAPER.roseBanner },
  nextWrapMax: { borderColor: PAPER.goldDark, backgroundColor: '#FEF9E7' },
  progressFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(14, 165, 233, 0.16)', transformOrigin: 'left center' },
  progressFillSurge: { backgroundColor: 'rgba(190, 24, 93, 0.16)' },
  nextText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: '#075985', fontVariant: ['tabular-nums'], flexShrink: 1 },
  nextTextSurge: { color: '#831843' },
  nextTextMax: { color: '#92400E' },
  modifiersRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4 },
  modBadge: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 5, borderWidth: 1, paddingHorizontal: 5.5, paddingVertical: 1, flexShrink: 1 },
  modClarity: { backgroundColor: '#F1F5F9', borderColor: '#94A3B8' },
  modStorm: { backgroundColor: PAPER.lavenderBanner, borderColor: '#7C3AED' },
  modSurge: { backgroundColor: PAPER.roseBanner, borderColor: TONE.surge },
  modText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', fontVariant: ['tabular-nums'], flexShrink: 1 },
  modClarityText: { color: '#334155' },
  modStormText: { color: '#4C1D95' },
  modSurgeText: { color: '#831843' },
  gateRow: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 6, borderWidth: 1.25, borderColor: '#D97706', backgroundColor: '#FEF3C7', paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  gateFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: 'rgba(217, 119, 6, 0.20)', transformOrigin: 'left center' },
  gateText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: '#78350F', fontVariant: ['tabular-nums'], flexShrink: 1 },
});

export default DimensionHud;
