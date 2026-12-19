/**
 * Constant-height trait rule & live Set check strip above the board.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import {
  ACCESSIBLE, EASE, MS, OVERLAP, SHAKE, STAGGER,
  geometricShakeKeyframes, reducedStaggerDelay, stayDelay, stayTiming,
} from '@/utils/motion';
import type { TraitCheckPill } from '../coach';
import { CENTER, FLEX_MIN, PressOrView, ROW } from './armoryHudShared';
import { INK } from './ui';

export const TRAIT_CHECKS_HEIGHT = 38;

const TITLE: Record<AttributeName, string> = {
  color: 'COLORS', shape: 'SHAPES', number: 'NUMBERS', shading: 'SHADING', background: 'CARD COLORS',
};
const MARK = { pass: '✓', fail: '✗', hint: '→', info: '•' } as const;
const FAIL_SHAKE_PX = geometricShakeKeyframes(4, 2, SHAKE.decay, -1);
const MATCH_TAG_FOR_DIFF_ATTR: Partial<Record<AttributeName, string>> = {
  color: 'RAINBOW', shape: 'GEO', number: 'ASCENDING',
};

const inReadingOrder = (attributes: readonly AttributeName[]): AttributeName[] => [
  ...(attributes.includes('color') ? (['color'] as const) : []),
  ...(attributes.includes('shape') ? (['shape'] as const) : []),
  ...attributes.filter(a => a !== 'color' && a !== 'shape'),
];

const isTraitDiffPass = (c: TraitCheckPill): boolean =>
  c.status === 'pass' && (c.detail.toLowerCase().includes('different') || (c.attr === 'number' && c.detail.includes('1') && c.detail.includes('2') && c.detail.includes('3')));

const RibbonWing: React.FC<{ side: 'left' | 'right' }> = ({ side }) => (
  <View pointerEvents="none" style={side === 'left' ? st.ribbonWingLeft : st.ribbonWingRight}>
    <Svg width={16} height={TRAIT_CHECKS_HEIGHT} viewBox="0 0 16 38" preserveAspectRatio="none">
      <Polygon points={side === 'left' ? '1.8,3 16,3 16,38 1.8,38 9,20.5' : '0,3 14.2,3 7,20.5 14.2,38 0,38'} fill="rgba(54, 38, 22, 0.20)" />
      <Polygon points={side === 'left' ? '0.6,0.8 16,0.8 16,36 0.6,36 8,18.4' : '0,0.8 15.4,0.8 8,18.4 15.4,36 0,36'} fill={PAPER.cream} stroke="#C2AA88" strokeWidth={1.35} strokeLinejoin="round" />
      <Polygon points={side === 'left' ? '12.5,1.5 16,1.5 16,35.3 12.5,35.3' : '0,1.5 3.5,1.5 3.5,35.3 0,35.3'} fill={PAPER.cream} />
    </Svg>
  </View>
);

const TraitCell: React.FC<{
  check: TraitCheckPill; index: number; total: number; added?: AttributeName | null;
  narrow: boolean; revealKey: string; allPassed?: boolean; singleTrait?: boolean;
}> = ({ check, index, total, added, narrow, revealKey, allPassed, singleTrait }) => {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0.35);
  const scale = useSharedValue(reducedMotion ? 1 : 0.9);
  const ty = useSharedValue(reducedMotion ? 0 : 4);
  const tx = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(opacity); cancelAnimation(scale); cancelAnimation(ty); cancelAnimation(tx);
    const delay = reducedStaggerDelay(index, total, STAGGER.card, reducedMotion);
    if (reducedMotion) {
      scale.value = 1; ty.value = 0; tx.value = 0; opacity.value = 0.45;
      opacity.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
      return () => cancelAnimation(opacity);
    }
    opacity.value = 0.22; scale.value = 0.86; ty.value = 6; tx.value = 0;
    opacity.value = stayDelay(delay, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    scale.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    ty.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    if (check.status === 'fail') {
      tx.value = withDelay(delay + OVERLAP.uiContentMs, withSequence(
        ...FAIL_SHAKE_PX.map((px, i) => withTiming(px, {
          duration: i === 0 ? SHAKE.firstLegMs : i === FAIL_SHAKE_PX.length - 1 ? SHAKE.settleMs : SHAKE.legMs,
          easing: i === FAIL_SHAKE_PX.length - 1 ? EASE.ui : EASE.enter,
        }))
      ));
    }
    return () => { cancelAnimation(opacity); cancelAnimation(scale); cancelAnimation(ty); cancelAnimation(tx); };
  }, [revealKey, check.status, index, total, reducedMotion, opacity, scale, ty, tx]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: scale.value }],
  }));
  const matchTag = allPassed && isTraitDiffPass(check) && !singleTrait ? MATCH_TAG_FOR_DIFF_ATTR[check.attr] : undefined;

  return (
    <Animated.View testID={`coach-trait-${check.attr}`} style={[st.cell, CELL[check.status], animStyle]}>
      <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
      <View pointerEvents="none" style={st.cellCatchlight} />
      <Text style={[st.title, added === check.attr && st.titleNew]} numberOfLines={1}>
        {TITLE[check.attr]}{added === check.attr ? ' · NEW' : matchTag ? ` · ${matchTag}` : ''}
      </Text>
      <Text style={[st.value, VALUE[check.status]]} numberOfLines={1}>
        {MARK[check.status]} {narrow ? check.brief : check.detail}
      </Text>
    </Animated.View>
  );
};

const AllUniqueCell: React.FC<{ revealKey: string }> = ({ revealKey }) => {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0.35);
  const scale = useSharedValue(reducedMotion ? 1 : 0.9);
  const ty = useSharedValue(reducedMotion ? 0 : 4);

  useEffect(() => {
    cancelAnimation(opacity); cancelAnimation(scale); cancelAnimation(ty);
    if (reducedMotion) {
      scale.value = 1; ty.value = 0; opacity.value = 0.45;
      opacity.value = stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
      return () => cancelAnimation(opacity);
    }
    opacity.value = 0.22; scale.value = 0.86; ty.value = 6;
    opacity.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
    scale.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
    ty.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
    return () => { cancelAnimation(opacity); cancelAnimation(scale); cancelAnimation(ty); };
  }, [revealKey, reducedMotion, opacity, scale, ty]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateY: ty.value }, { scale: scale.value }],
  }));

  return (
    <Animated.View testID="coach-trait-all-different" style={[st.cell, st.cellPass, animStyle]}>
      <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
      <View pointerEvents="none" style={st.cellCatchlight} />
      <Text style={st.title} numberOfLines={1}>ALL UNIQUE MATCH · BOTH PASS</Text>
      <Text style={[st.value, st.valuePass]} numberOfLines={1}>✓ ALL DIFFERENT COLORS &amp; SHAPES</Text>
    </Animated.View>
  );
};

interface Props {
  attributes: readonly AttributeName[];
  checks?: readonly TraitCheckPill[] | null;
  added?: AttributeName | null;
  onPress?: () => void;
}

const TraitChecks: React.FC<Props> = ({ attributes, checks, added, onPress }) => {
  const reducedMotion = useReducedMotion();
  const traits = inReadingOrder(attributes);
  const live = checks && checks.length > 0 ? checks : null;
  const isLive = Boolean(live);
  const narrow = traits.length >= 3;
  const said = live ? live.map(c => `${c.attr}:${c.status}:${c.detail}`).join('|') : '';

  const modeOpacity = useSharedValue(1);
  const prevLiveRef = useRef(isLive);
  useEffect(() => {
    if (prevLiveRef.current === isLive) return;
    prevLiveRef.current = isLive;
    cancelAnimation(modeOpacity);
    if (SCREEN_INSTANT) { modeOpacity.value = 1; return; }
    modeOpacity.value = 0.35;
    modeOpacity.value = stayTiming(1, { duration: reducedMotion ? ACCESSIBLE.fadeMs : MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(modeOpacity);
  }, [isLive, reducedMotion, modeOpacity]);
  const modeStyle = useAnimatedStyle(() => ({ opacity: modeOpacity.value }));

  if (!live) {
    const names = traits.map(a => TITLE[a].toLowerCase()).join(', ');
    return (
      <PressOrView
        testID="run-trait-checks"
        onPress={onPress}
        activeOpacity={0.82}
        style={[st.strip, st.ribbonHost]}
        accessibilityRole={onPress ? 'button' : undefined}
        accessibilityLabel={`Match rule for ${names}: each one all the same or all different${onPress ? '. Tap to view examples' : ''}`}
      >
        <Animated.View style={[st.ribbonRow, modeStyle]}>
          <RibbonWing side="left" />
          <View style={st.ribbonCenter}>
            <PaperTextureLayer tone="cream" opacity={0.44} />
            <View pointerEvents="none" style={st.ribbonCatchlight} />
            <View style={st.names}>
              {traits.map((attr, i) => (
                <React.Fragment key={attr}>
                  {i > 0 && added !== attr && <Text style={st.title}>·</Text>}
                  <Text style={[st.title, added === attr && st.titleNew]} numberOfLines={1}>
                    {added === attr ? `+ ${TITLE[attr]} · NEW` : TITLE[attr]}
                  </Text>
                </React.Fragment>
              ))}
            </View>
            <Text testID="coach-trait-rule" style={st.ruleText} numberOfLines={1}>
              {traits.length === 1 ? 'ALL THE SAME or ALL DIFFERENT' : 'Each one: ALL THE SAME or ALL DIFFERENT'}
            </Text>
            {onPress ? <View pointerEvents="none" style={st.helpBadge}><Text style={st.helpBadgeText}>?</Text></View> : null}
          </View>
          <RibbonWing side="right" />
        </Animated.View>
      </PressOrView>
    );
  }

  const allPassed = live.every(c => c.status === 'pass');
  const diffAttrs = allPassed ? live.filter(isTraitDiffPass).map(c => c.attr) : [];
  const isTwoFeatureAllDifferent = live.length === 2 && allPassed && live.every(c => (c.attr === 'color' || c.attr === 'shape') && isTraitDiffPass(c));

  if (isTwoFeatureAllDifferent) {
    return (
      <View testID="run-trait-checks" style={st.strip} accessibilityLabel="Live rule check: All Unique Match — all different colors and shapes">
        <Animated.View style={[st.cellRow, modeStyle]} testID="coach-trait-pills">
          <AllUniqueCell revealKey={said} />
        </Animated.View>
        <WashiTape variant="cream" width={34} height={10} angle={-1.5} opacity={0.72} style={st.centerTapeTop} />
      </View>
    );
  }

  const canonicalLabel = !allPassed ? null
    : diffAttrs.length === live.length && live.length >= 2 ? 'All Unique Match'
    : diffAttrs.includes('color') ? 'Rainbow Match'
    : diffAttrs.includes('shape') ? 'Geo Match'
    : diffAttrs.includes('number') ? 'Ascending Match' : null;

  return (
    <View
      testID="run-trait-checks"
      style={st.strip}
      accessibilityLabel={`Live rule check${canonicalLabel ? ` (${canonicalLabel})` : ''}. ${live.map(c => `${c.label}${c.status === 'pass' ? ', passes' : c.status === 'fail' ? ', breaks the match' : ''}`).join('. ')}`}
    >
      <Animated.View style={[st.cellRow, modeStyle]} testID="coach-trait-pills">
        {live.map((check, index) => (
          <TraitCell key={check.attr} check={check} index={index} total={live.length} added={added} narrow={narrow} revealKey={said} allPassed={allPassed} singleTrait={live.length === 1} />
        ))}
      </Animated.View>
      <WashiTape variant="cream" width={live.length === 2 ? 26 : 34} height={10} angle={0} opacity={0.72} style={live.length === 2 ? st.centerTapeSeam : st.centerTapeTop} />
    </View>
  );
};

const st = StyleSheet.create({
  strip: { height: TRAIT_CHECKS_HEIGHT, position: 'relative', overflow: 'visible' },
  ribbonHost: { flexDirection: 'row', alignItems: 'stretch', ...PAPER_SHADOW.md },
  ribbonRow: { flex: 1, flexDirection: 'row', alignItems: 'stretch' },
  ribbonWingLeft: { width: 16, height: TRAIT_CHECKS_HEIGHT, marginRight: -1.5 },
  ribbonWingRight: { width: 16, height: TRAIT_CHECKS_HEIGHT, marginLeft: -1.5 },
  ribbonCenter: { ...CENTER, ...FLEX_MIN, position: 'relative', backgroundColor: PAPER.cream, borderTopWidth: 1.35, borderBottomWidth: 2.2, borderTopColor: '#C2AA88', borderBottomColor: '#A98E6B', marginTop: 0.4, marginBottom: 1.4, paddingHorizontal: 6, overflow: 'hidden' },
  ribbonCatchlight: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.2, backgroundColor: 'rgba(255, 253, 245, 0.85)', zIndex: 1 },
  cellCatchlight: { position: 'absolute', top: 0, left: 2, right: 2, height: 1, backgroundColor: 'rgba(255, 253, 245, 0.72)', zIndex: 1 },
  names: { ...ROW, position: 'relative', zIndex: 2, gap: 5 },
  ruleText: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 11.5, lineHeight: 15.5, fontWeight: '900', color: INK },
  helpBadge: { ...CENTER, position: 'absolute', right: 4, top: '50%', marginTop: -9, width: 18, height: 18, borderRadius: 9, backgroundColor: PAPER.gold, borderWidth: 1.2, borderColor: '#9C7016', zIndex: 4 },
  helpBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900', color: INK },
  cellRow: { flex: 1, flexDirection: 'row', gap: 6 },
  cell: { ...CENTER, ...FLEX_MIN, position: 'relative', borderRadius: 7, borderWidth: 1.3, borderBottomWidth: 2.4, paddingHorizontal: 10, overflow: 'hidden', ...PAPER_SHADOW.sm },
  centerTapeSeam: { position: 'absolute', top: Math.round((TRAIT_CHECKS_HEIGHT - 10) / 2), alignSelf: 'center', zIndex: 10 },
  centerTapeTop: { position: 'absolute', top: -5, alignSelf: 'center', zIndex: 10 },
  title: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 9, lineHeight: 11.5, fontWeight: '900', letterSpacing: 0.9, color: INK, opacity: 0.72 },
  titleNew: { opacity: 1, color: COLORS.orangeSurface },
  value: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 12, lineHeight: 15.5, fontWeight: '900' },
  cellPass: { backgroundColor: '#D9ECF4', borderColor: '#98BFD4', borderBottomColor: '#76A2BD' },
  cellFail: { backgroundColor: '#FAE0DC', borderColor: '#D98B84', borderBottomColor: '#BC665E' },
  cellHint: { backgroundColor: '#FAF0CA', borderColor: '#D5B05A', borderBottomColor: '#B58D35' },
  cellInfo: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftDark, borderBottomColor: PAPER.kraftRim },
  valuePass: { color: PAPER.tealDark },
  valueFail: { color: PAPER.crimsonDark },
  valueHint: { color: '#7D4E10' },
  valueInfo: { color: INK },
});

const CELL = { pass: st.cellPass, fail: st.cellFail, hint: st.cellHint, info: st.cellInfo } as const;
const VALUE = { pass: st.valuePass, fail: st.valueFail, hint: st.valueHint, info: st.valueInfo } as const;

export default TraitChecks;
