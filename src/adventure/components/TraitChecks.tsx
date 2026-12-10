/**
 * The rule, kept in sight while it is new: a strip right above the board with
 * a cell for each trait in play.
 *
 * With nothing to check it says the rule: the traits, and "each one: all the
 * same, or all different". When three cards are in question (a Set the
 * companion has lit, the Set just made, a wrong pick) each cell says how its
 * trait did, and with two cards held, what the third card needs. A Set is never
 * "three red cards": it is every cell passing.
 *
 * It is always the same height, whatever it says, so the board never moves.
 * (coach.ts decides what is checked and when: `showsTraitChecks`, `pills`.)
 *
 * Lane 3 polish:
 * - Each trait cell reveals independently with `STAGGER.card` (40 ms) cascade,
 *   crisp `EASE.popSoft` scale & `EASE.enter` lift (never scaling the whole bar as one slab).
 * - Failing trait cells perform a subtle deterministic 2-leg `geometricShakeKeyframes` shake.
 * - Full `useReducedMotion()` (`STAYS` opacity confirmation) & `cancelAnimation` cleanup.
 */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Polygon, Svg } from 'react-native-svg';
import { PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import {
  ACCESSIBLE,
  EASE,
  MS,
  SHAKE,
  STAGGER,
  STAYS,
  geometricShakeKeyframes,
} from '@/utils/motion';
import type { TraitCheckPill } from '../coach';
import { INK } from './ui';

/** The strip's height, borders included (the fight screen budgets for it) */
export const TRAIT_CHECKS_HEIGHT = 38;

const TITLE: Record<AttributeName, string> = {
  color: 'COLORS',
  shape: 'SHAPES',
  number: 'NUMBERS',
  shading: 'SHADING',
  background: 'CARD COLORS',
};

const MARK = { pass: '✓', fail: '✗', hint: '→', info: '•' } as const;

const FAIL_SHAKE_PX = geometricShakeKeyframes(4, 2, SHAKE.decay, -1);

/** Colour and shape first: they are what the eye sees first (the same order the checks come in). */
const inReadingOrder = (attributes: readonly AttributeName[]): AttributeName[] => [
  ...(attributes.includes('color') ? (['color'] as const) : []),
  ...(attributes.includes('shape') ? (['shape'] as const) : []),
  ...attributes.filter(a => a !== 'color' && a !== 'shape'),
];

interface CellProps {
  check: TraitCheckPill;
  index: number;
  added?: AttributeName | null;
  narrow: boolean;
  revealKey: string;
  allPassed?: boolean;
  singleTrait?: boolean;
}

const MATCH_TAG_FOR_DIFF_ATTR: Partial<Record<AttributeName, string>> = {
  color: 'RAINBOW',
  shape: 'GEO',
  number: 'ASCENDING',
};

const isTraitDiffPass = (c: TraitCheckPill): boolean =>
  c.status === 'pass' &&
  (c.detail.toLowerCase().includes('different') ||
    (c.attr === 'number' && c.detail.includes('1') && c.detail.includes('2') && c.detail.includes('3')));

const TraitCell: React.FC<CellProps> = ({ check, index, added, narrow, revealKey, allPassed, singleTrait }) => {
  const reducedMotion = useReducedMotion();
  const opacity = useSharedValue(reducedMotion ? 1 : 0.35);
  const scale = useSharedValue(reducedMotion ? 1 : 0.9);
  const ty = useSharedValue(reducedMotion ? 0 : 4);
  const tx = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(scale);
    cancelAnimation(ty);
    cancelAnimation(tx);

    const delay = index * STAGGER.item;

    if (reducedMotion) {
      scale.value = 1;
      ty.value = 0;
      tx.value = 0;
      opacity.value = 0.45;
      opacity.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
      return () => cancelAnimation(opacity);
    }

    opacity.value = 0.22;
    scale.value = 0.86;
    ty.value = 6;
    tx.value = 0;

    opacity.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    scale.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    ty.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));

    if (check.status === 'fail') {
      tx.value = withDelay(
        delay + 48,
        withSequence(
          ...FAIL_SHAKE_PX.map((px, i) =>
            withTiming(px, {
              duration: i === 0 ? SHAKE.firstLegMs : i === FAIL_SHAKE_PX.length - 1 ? SHAKE.settleMs : SHAKE.legMs,
              easing: i === FAIL_SHAKE_PX.length - 1 ? EASE.ui : EASE.enter,
            })
          )
        )
      );
    }

    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      cancelAnimation(ty);
      cancelAnimation(tx);
    };
  }, [revealKey, check.status, index, reducedMotion, opacity, scale, ty, tx]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  const isDiffPass = allPassed && isTraitDiffPass(check);
  const matchTag = isDiffPass && !singleTrait ? MATCH_TAG_FOR_DIFF_ATTR[check.attr] : undefined;

  return (
    <Animated.View
      testID={`coach-trait-${check.attr}`}
      style={[st.cell, CELL[check.status], animStyle]}
    >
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

interface Props {
  attributes: readonly AttributeName[];
  /** The checks of the cards in question, one per trait; none = the rule is shown */
  checks?: readonly TraitCheckPill[] | null;
  /** The trait this level adds: its name is tagged NEW */
  added?: AttributeName | null;
  /** Optional tap handler on the idle rule strip to re-open the visual Match Examples modal */
  onPress?: () => void;
}

const TraitChecks: React.FC<Props> = ({ attributes, checks, added, onPress }) => {
  const traits = inReadingOrder(attributes);
  const live = checks && checks.length > 0 ? checks : null;
  // Three cells in a row are narrow: they get the short wording
  const narrow = traits.length >= 3;
  const said = live ? live.map(c => `${c.attr}:${c.status}:${c.detail}`).join('|') : '';

  const title = (attr: AttributeName) => (
    <Text style={[st.title, added === attr && st.titleNew]} numberOfLines={1}>
      {added === attr ? `+ ${TITLE[attr]} · NEW` : TITLE[attr]}
    </Text>
  );

  if (!live) {
    const names = traits.map(a => TITLE[a].toLowerCase()).join(', ');
    const ruleStrip = (
      <>
        {/* Left swallowtail V-notch paper ribbon wing with warm cast shadow (Ref 07) */}
        <View pointerEvents="none" style={st.ribbonWingLeft}>
          <Svg width={16} height={TRAIT_CHECKS_HEIGHT} viewBox="0 0 16 38" preserveAspectRatio="none">
            <Polygon
              points="1.8,3 16,3 16,38 1.8,38 9,20.5"
              fill="rgba(54, 38, 22, 0.20)"
            />
            <Polygon
              points="0.6,0.8 16,0.8 16,36 0.6,36 8,18.4"
              fill={PAPER.cream}
              stroke="#C2AA88"
              strokeWidth={1.35}
              strokeLinejoin="round"
            />
            <Polygon points="12.5,1.5 16,1.5 16,35.3 12.5,35.3" fill={PAPER.cream} />
          </Svg>
        </View>
        <View style={st.ribbonCenter}>
          <PaperTextureLayer tone="cream" opacity={0.44} />
          <View pointerEvents="none" style={st.ribbonCatchlight} />
          <View style={st.names}>
            {traits.map((attr, i) => (
              <React.Fragment key={attr}>
                {i > 0 && added !== attr && <Text style={st.title}>·</Text>}
                {title(attr)}
              </React.Fragment>
            ))}
          </View>
          <Text testID="coach-trait-rule" style={st.ruleText} numberOfLines={1}>
            {traits.length === 1 ? 'ALL THE SAME or ALL DIFFERENT' : 'Each one: ALL THE SAME or ALL DIFFERENT'}
          </Text>
          {onPress ? (
            <View pointerEvents="none" style={st.helpBadge}>
              <Text style={st.helpBadgeText}>?</Text>
            </View>
          ) : null}
        </View>
        {/* Right swallowtail V-notch paper ribbon wing with warm cast shadow */}
        <View pointerEvents="none" style={st.ribbonWingRight}>
          <Svg width={16} height={TRAIT_CHECKS_HEIGHT} viewBox="0 0 16 38" preserveAspectRatio="none">
            <Polygon
              points="0,3 14.2,3 7,20.5 14.2,38 0,38"
              fill="rgba(54, 38, 22, 0.20)"
            />
            <Polygon
              points="0,0.8 15.4,0.8 8,18.4 15.4,36 0,36"
              fill={PAPER.cream}
              stroke="#C2AA88"
              strokeWidth={1.35}
              strokeLinejoin="round"
            />
            <Polygon points="0,1.5 3.5,1.5 3.5,35.3 0,35.3" fill={PAPER.cream} />
          </Svg>
        </View>
      </>
    );

    if (onPress) {
      return (
        <TouchableOpacity
          testID="run-trait-checks"
          onPress={onPress}
          activeOpacity={0.82}
          style={[st.strip, st.ribbonHost]}
          accessibilityRole="button"
          accessibilityLabel={`Match rule for ${names}: each one all the same or all different. Tap to view examples`}
        >
          {ruleStrip}
        </TouchableOpacity>
      );
    }

    return (
      <View
        testID="run-trait-checks"
        style={[st.strip, st.ribbonHost]}
        accessibilityLabel={`Match rule for ${names}: each one all the same or all different`}
      >
        {ruleStrip}
      </View>
    );
  }

  const allPassed = live.every(c => c.status === 'pass');
  const diffAttrs = allPassed
    ? live.filter(isTraitDiffPass).map(c => c.attr)
    : [];
  const isTwoFeatureAllDifferent =
    live.length === 2 &&
    allPassed &&
    live.every(
      c =>
        (c.attr === 'color' || c.attr === 'shape') &&
        isTraitDiffPass(c)
    );

  if (isTwoFeatureAllDifferent) {
    return (
      <View
        testID="run-trait-checks"
        style={[st.strip, st.cells]}
        accessibilityLabel="Live rule check: All Unique Match — all different colors and shapes"
      >
        <View style={st.cellRow} testID="coach-trait-pills">
          <View testID="coach-trait-all-different" style={[st.cell, st.cellPass]}>
            <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
            <View pointerEvents="none" style={st.cellCatchlight} />
            <Text style={st.title} numberOfLines={1}>
              ALL UNIQUE MATCH · BOTH PASS
            </Text>
            <Text style={[st.value, st.valuePass]} numberOfLines={1}>
              ✓ ALL DIFFERENT COLORS &amp; SHAPES
            </Text>
          </View>
        </View>
        <WashiTape variant="cream" width={34} height={10} angle={-1.5} opacity={0.72} style={st.centerTapeTop} />
      </View>
    );
  }

  const canonicalLabel = !allPassed
    ? null
    : diffAttrs.length === live.length && live.length >= 2
      ? 'All Unique Match'
      : diffAttrs.includes('color')
        ? 'Rainbow Match'
        : diffAttrs.includes('shape')
          ? 'Geo Match'
          : diffAttrs.includes('number')
            ? 'Ascending Match'
            : null;

  return (
    <View
      testID="run-trait-checks"
      style={[st.strip, st.cells]}
      accessibilityLabel={`Live rule check${canonicalLabel ? ` (${canonicalLabel})` : ''}. ${live.map(c => `${c.label}${c.status === 'pass' ? ', passes' : c.status === 'fail' ? ', breaks the match' : ''}`).join('. ')}`}
    >
      <View style={st.cellRow} testID="coach-trait-pills">
        {live.map((check, index) => (
          <TraitCell
            key={check.attr}
            check={check}
            index={index}
            added={added}
            narrow={narrow}
            revealKey={said}
            allPassed={allPassed}
            singleTrait={live.length === 1}
          />
        ))}
      </View>
      {/* Horizontal translucent cream washi tape bridging the center seam of the 2 pastel sky strips (t1_out_04.jpg) */}
      <WashiTape
        variant="cream"
        width={live.length === 2 ? 26 : 34}
        height={10}
        angle={0}
        opacity={0.72}
        style={live.length === 2 ? st.centerTapeSeam : st.centerTapeTop}
      />
    </View>
  );
};

const st = StyleSheet.create({
  strip: { height: TRAIT_CHECKS_HEIGHT, position: 'relative', overflow: 'visible' },
  ribbonHost: {
    flexDirection: 'row',
    alignItems: 'stretch',
    ...PAPER_SHADOW.md,
  },
  ribbonWingLeft: { width: 16, height: TRAIT_CHECKS_HEIGHT, marginRight: -1.5 },
  ribbonWingRight: { width: 16, height: TRAIT_CHECKS_HEIGHT, marginLeft: -1.5 },
  ribbonCenter: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.35,
    borderBottomWidth: 2.2,
    borderTopColor: '#C2AA88',
    borderBottomColor: '#A98E6B',
    marginTop: 0.4,
    marginBottom: 1.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    overflow: 'hidden',
  },
  ribbonCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.2,
    backgroundColor: 'rgba(255, 253, 245, 0.85)',
    zIndex: 1,
  },
  cellCatchlight: {
    position: 'absolute',
    top: 0,
    left: 2,
    right: 2,
    height: 1,
    backgroundColor: 'rgba(255, 253, 245, 0.72)',
    zIndex: 1,
  },
  names: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', gap: 5 },
  ruleText: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 11.5, lineHeight: 15.5, fontWeight: '900', color: INK },
  helpBadge: {
    position: 'absolute',
    right: 4,
    top: '50%',
    marginTop: -9,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: PAPER.gold,
    borderWidth: 1.2,
    borderColor: '#9C7016',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  helpBadgeText: { fontSize: 11, lineHeight: 13, fontWeight: '900', color: INK },
  cells: {},
  cellRow: { flex: 1, flexDirection: 'row', gap: 6 },
  cell: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    borderRadius: 7,
    borderWidth: 1.3,
    borderBottomWidth: 2.4,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  centerTapeSeam: {
    position: 'absolute',
    top: Math.round((TRAIT_CHECKS_HEIGHT - 10) / 2),
    alignSelf: 'center',
    zIndex: 10,
  },
  centerTapeTop: {
    position: 'absolute',
    top: -5,
    alignSelf: 'center',
    zIndex: 10,
  },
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
