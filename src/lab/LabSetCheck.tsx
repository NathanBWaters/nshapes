/**
 * The Set check: one line for each trait that counts, three small marks, and the answer (`setCheck.ts` works it out).
 * It is the only picture of the rule in the game. The demo, the quiz, the line under the gear and the reason for a wrong
 * pick all draw it, so a new trait is a new line of something you already know.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Circle, G, Path, Polygon, Rect, Svg, Text as SvgText } from 'react-native-svg';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import { INK } from '@/components/ui';
import { cardColorCode, cardColorHex, cardColorLabel, useColorblind } from '@/utils/cardColors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MS, SCALE, SPRING, STAGGER, reducedStaggerDelay, stayDelay, stayTiming, EASE } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { waysToFix } from './missSheet';
import { inTeachingOrder, sayBroken, TRAIT_NAME, TRAIT_VALUES, type SetLine, type SetTrait } from './setCheck';
import type { AttributeName } from '@/types';

const LINE = { height: 44, gap: 7 }, LINE_TIGHT = { height: 28, gap: 4 };
/** The room that this many lines take, to keep it free for lines that come later. */
export const checkLinesHeight = (count: number, tight: boolean): number => { const l = tight ? LINE_TIGHT : LINE; return count * l.height + (count - 1) * l.gap; };

const GOOD = '#1F7A4D', BAD = '#C2320E';

/** One trait of one card and nothing else of it: a dot of its color, its shape in ink, its number, its shading. */
export const TraitMark: React.FC<{ trait: SetTrait; value: string | null; size: number; faint?: boolean }> = memo(function TraitMark({ trait, value, size, faint = false }) {
  const colorblind = useColorblind();
  if (value === null) return <View style={[s.mark, { width: size, height: size }]}><Text style={[s.number, { fontSize: size * 0.8, lineHeight: size }]}>★</Text></View>;
  if (trait === 'number') {
    return <View style={[s.mark, { width: size, height: size, opacity: faint ? 0.42 : 1 }]}><Text style={[s.number, { fontSize: size * 0.96, lineHeight: size * 1.06 }]}>{value}</Text></View>;
  }
  return (
    <View style={{ opacity: faint ? 0.38 : 1 }}>
      <Svg width={size} height={size} viewBox="0 0 20 20">
        {trait === 'color' ? (
          <G>
            <Circle cx={10} cy={10} r={8.4} fill={cardColorHex(value, undefined, colorblind)} />
            {colorblind && (
              <SvgText
                x={10}
                y={13.5}
                textAnchor="middle"
                fontSize={10}
                fontWeight="900"
                fill="#FFFFFF"
              >
                {cardColorCode(value, true)}
              </SvgText>
            )}
          </G>
        )
          : trait === 'shading' ? (
            <G>
              <Rect x={2.2} y={2.2} width={15.6} height={15.6} rx={4} fill={value === 'solid' ? INK : 'none'} stroke={INK} strokeWidth={2.2} />
              {value === 'striped' && <Path d="M6.4 3 V17 M10 3 V17 M13.6 3 V17" stroke={INK} strokeWidth={1.7} />}
            </G>
          )
          : value === 'oval' ? <Circle cx={10} cy={10} r={8.4} fill={INK} />
          : value === 'diamond' ? <Polygon points="10,1.6 18.8,18 1.2,18" fill={INK} />
          : <Path d="M13.4 1 L3 11.4 L9 12 L6.6 19 L17 8.6 L11 8 Z" fill={INK} />}
      </Svg>
    </View>
  );
});

/** Springs in where it stands. `delayMs` puts the lines one after the other. */
const PopIn: React.FC<{ from: number; delayMs?: number; reduced: boolean; children: React.ReactNode }> = ({ from, delayMs = 0, reduced, children }) => {
  const scale = useSharedValue(reduced ? 1 : from), shown = useSharedValue(0);
  useEffect(() => {
    shown.value = stayDelay(delayMs, stayTiming(1, { duration: Math.round(MS.feedback / 2), easing: EASE.ui }));
    scale.value = reduced ? 1 : withDelay(delayMs, withSpring(1, SPRING.lively));
    return () => { cancelAnimation(shown); cancelAnimation(scale); };
  }, [delayMs, reduced, scale, shown]);
  const pop = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ scale: scale.value }] }));
  return <Animated.View style={pop}>{children}</Animated.View>;
};

/** A line takes its place under the one before it. */
const LineIn: React.FC<{ delayMs?: number; reduced: boolean; style: StyleProp<ViewStyle>; children: React.ReactNode }> = ({ delayMs, reduced, style, children }) => {
  const enters = delayMs !== undefined;
  const rise = useSharedValue(enters && !reduced ? 1 : 0), shown = useSharedValue(enters ? 0 : 1);
  useEffect(() => {
    if (delayMs === undefined) return;
    shown.value = stayDelay(delayMs, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    if (!reduced) rise.value = withDelay(delayMs, withTiming(0, { duration: MS.move, easing: EASE.enter }));
    return () => { cancelAnimation(shown); cancelAnimation(rise); };
  }, [delayMs, reduced, rise, shown]);
  const come = useAnimatedStyle(() => ({ opacity: shown.value, transform: [{ translateY: rise.value * 12 }] }));
  return <Animated.View style={[style, come]}>{children}</Animated.View>;
};

export const SetVerdictIcon: React.FC<{ good: boolean; size: number }> = memo(function SetVerdictIcon({ good, size }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 20 20">
      <Circle cx={10} cy={10} r={9.6} fill={good ? GOOD : BAD} />
      <Path d={good ? 'M5.4 10.4 L8.7 13.7 L14.8 6.8' : 'M6.4 6.4 L13.6 13.6 M13.6 6.4 L6.4 13.6'} stroke="#FFFDF7" strokeWidth={2.7} strokeLinecap="round" strokeLinejoin="round" fill="none" />
    </Svg>
  );
});

/** The three places of a line: what was picked, what the next card needs, or an empty place. */
const Marks: React.FC<{ line: SetLine; size: number; gap: number; needs: boolean; answers: boolean; reduced: boolean }> = ({ line, size, gap, needs, answers, reduced }) => (
  <View style={[s.marks, { gap }]}>
    {[0, 1, 2].map(i => {
      const has = i < line.values.length;
      const wants = !has && needs && line.needs !== null;
      return (
        <View key={i} style={[s.place, { width: size + 5, height: size + 5, borderRadius: size * 0.36 }, !has && s.placeEmpty, answers && line.odd === i && s.placeOdd]}>
          {has ? <PopIn key={`${i}-${line.values[i]}`} from={SCALE.windup / SCALE.slam} reduced={reduced}><TraitMark trait={line.trait} value={line.values[i]} size={size} /></PopIn>
            : wants ? <TraitMark trait={line.trait} value={line.needs} size={size} faint /> : null}
        </View>
      );
    })}
  </View>
);

const ANSWER = { same: 'all the same', different: 'all different', broken: '2 and 1', open: '' } as const;
const SHORT = { same: 'Same', different: 'Different', broken: '2 and 1', open: '' } as const;
/** For a screen reader. The answer is only read out once it is on screen too. */
const saysLine = (l: SetLine, answers: boolean): string => `${TRAIT_NAME[l.trait]}: ${!answers || l.verdict === 'open' ? l.values.map(v => (v === null ? 'any' : l.trait === 'color' ? cardColorLabel(v) : NAMES[v] ?? v)).join(', ') : l.verdict === 'broken' ? `${sayBroken(l)}, not a Match` : ANSWER[l.verdict]}`;
const NAMES: Readonly<Record<string, string>> = { oval: 'circle', diamond: 'triangle', squiggle: 'bolt', open: 'empty' };

export interface LabSetCheckProps {
  lines: readonly SetLine[];
  /** `strip`: every trait on one narrow line. `lines`: one under the other, with words. */
  look: 'strip' | 'lines';
  /** Stamp the answers. Without it a finished line waits for you to work it out. */
  answers?: boolean;
  /** Show what the third card has to have. */
  needs?: boolean;
  reduced: boolean;
  narrow?: boolean;
  /** Strip: the answer in words beside its marks, when there are few enough traits. */
  words?: boolean;
  /** Lines: lower ones, for three or four traits on a small screen. */
  tight?: boolean;
  /** Lines: they come in one after the other, after this long. */
  enterAfterMs?: number;
  /** Lines: the trait that is new to the player. */
  fresh?: SetTrait;
  testID?: string;
}

export const LabSetCheck: React.FC<LabSetCheckProps> = memo(function LabSetCheck({ lines, look, answers = true, needs = false, reduced, narrow = false, words = false, tight = false, enterAfterMs, fresh, testID }) {
  const textScale = useTextScale();
  const strip = look === 'strip';
  const size = strip ? (lines.length >= 4 ? (narrow ? 9 : 12) : lines.length === 3 ? (narrow ? 12 : 16) : 18) : tight ? 16 : narrow ? 20 : 24;
  return (
    <View style={strip ? s.strip : [s.lines, tight && s.linesTight]} testID={testID} accessible accessibilityLabel={lines.map(l => saysLine(l, answers)).join('. ')}>
      {lines.map((line, i) => {
        const done = answers && line.verdict !== 'open', good = line.verdict !== 'broken';
        const icon = done ? (
          <PopIn from={SCALE.slam} delayMs={reducedStaggerDelay(i, lines.length, STAGGER.word, reduced)} reduced={reduced}>
            <SetVerdictIcon good={good} size={strip ? Math.min(20, size + 4) : tight ? 19 : 24} />
          </PopIn>
        ) : null;
        if (strip) {
          return (
            <View key={line.trait} style={[s.chip, narrow && s.chipNarrow, done && (good ? s.good : s.bad)]}>
              <Marks line={line} size={size} gap={0} needs={needs} answers={answers} reduced={reduced} />
              <View style={{ width: Math.min(20, size + 4), alignItems: 'center' }}>{icon}</View>
              {words && done && <Text style={[s.stripWord, { fontSize: scaleText(12.5, textScale), color: good ? '#155C39' : '#96250A' }]}>{SHORT[line.verdict]}</Text>}
            </View>
          );
        }
        return (
          <LineIn key={line.trait} delayMs={enterAfterMs === undefined ? undefined : reduced ? 0 : enterAfterMs + i * STAGGER.item} reduced={reduced} style={[s.line, tight && s.lineTight, done && (good ? s.good : s.bad)]}>
            <Text style={[s.name, narrow && s.nameNarrow, { fontSize: scaleText(narrow ? 14 : 16, textScale) }]} numberOfLines={1}>{TRAIT_NAME[line.trait]}</Text>
            <Marks line={line} size={size} gap={narrow ? 1 : 4} needs={needs} answers={answers} reduced={reduced} />
            <View style={s.answer}>
              {icon}
              {done && <Text style={[s.answerText, { fontSize: scaleText(narrow ? 13 : 15, textScale), color: good ? '#155C39' : '#96250A' }]} numberOfLines={2}>{ANSWER[line.verdict]}</Text>}
              {!done && line.trait === fresh && <View style={s.fresh}><Text style={[s.freshText, { fontSize: scaleText(narrow ? 12 : 13.5, textScale) }]}>New!</Text></View>}
            </View>
          </LineIn>
        );
      })}
    </View>
  );
});

/** What a broken trait has to be: three the same, or three different. Said with the trait alone, in the player's own color or shape. */
export const LabSetFix: React.FC<{ line: SetLine; why: string; reduced: boolean; narrow?: boolean; tight?: boolean; enterAfterMs?: number; testID?: string }> = memo(function LabSetFix({ line, why, reduced, narrow = false, tight = false, enterAfterMs = 0, testID }) {
  const textScale = useTextScale();
  const { same, different } = waysToFix(line), size = tight ? 21 : narrow ? 23 : 27;
  const way = (values: readonly string[], text: string) => (
    <View style={[s.way, s.good]}>
      <View style={s.wayMarks}>{values.map((v, i) => <TraitMark key={i} trait={line.trait} value={v} size={size} />)}</View>
      <Text style={[s.head, { fontSize: scaleText(narrow ? 13 : 14.5, textScale), color: '#155C39' }]} numberOfLines={1}>{text}</Text>
    </View>
  );
  return (
    <LineIn delayMs={reduced ? 0 : enterAfterMs} reduced={reduced} style={[s.fix, tight && s.fixTight]}>
      <View testID={testID} style={[s.fixIn, tight && s.fixTight]} accessible accessibilityLabel={`${why} ${TRAIT_NAME[line.trait]} must be all the same, or all different`}>
        <Text style={[s.fixSays, { fontSize: scaleText(tight ? 15 : 17, textScale) }]}>{why} {TRAIT_NAME[line.trait]} must be:</Text>
        <View style={s.ways}>
          {way(same, 'all the same')}
          <Text style={[s.or, { fontSize: scaleText(15, textScale) }]}>or</Text>
          {way(different, 'all different')}
        </View>
      </View>
    </LineIn>
  );
});

/** The rule for every trait that counts, with an example of each. Read down a column: the traits change, the rule does not. */
export const LabRuleTable: React.FC<{ traits: readonly AttributeName[]; narrow?: boolean; big?: boolean; testID?: string }> = memo(function LabRuleTable({ traits, narrow = false, big = false, testID }) {
  const textScale = useTextScale();
  const rows = inTeachingOrder(traits), size = narrow ? 15 : big ? 24 : 19;
  const word = (text: string, good: boolean) => (
    <View style={s.col}>
      <SetVerdictIcon good={good} size={18} />
      <Text style={[s.head, { fontSize: scaleText(narrow ? 11.5 : 13, textScale), color: good ? '#155C39' : '#96250A' }]} numberOfLines={2}>{text}</Text>
    </View>
  );
  return (
    <View style={[s.table, big && s.tableBig]} testID={testID} accessible accessibilityLabel={`A Match is three cards. ${rows.map(t => `${TRAIT_NAME[t]}: all the same, or all different`).join('. ')}. Never two alike and one odd`}>
      <View style={s.row}>
        <View style={[s.rowName, narrow && s.nameNarrow]} />
        {word('All the same', true)}{word('All different', true)}{word('2 and 1', false)}
      </View>
      {rows.map(trait => {
        const [a, b, c] = TRAIT_VALUES[trait];
        return (
          <View key={trait} style={s.row}>
            <Text style={[s.name, s.rowName, narrow && s.nameNarrow, { fontSize: scaleText(narrow ? 12.5 : 14.5, textScale) }]} numberOfLines={1}>{TRAIT_NAME[trait]}</Text>
            {[[a, a, a], [a, b, c], [a, a, b]].map((values, k) => (
              <View key={k} style={[s.col, s.cell, big && s.cellBig, k === 2 ? s.bad : s.good]}>{values.map((v, i) => <TraitMark key={i} trait={trait} value={v} size={size} />)}</View>
            ))}
          </View>
        );
      })}
    </View>
  );
});

const s = StyleSheet.create({
  mark: { alignItems: 'center', justifyContent: 'center' },
  number: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  marks: { flexDirection: 'row', alignItems: 'center' },
  place: { alignItems: 'center', justifyContent: 'center' },
  placeEmpty: { backgroundColor: 'rgba(94, 70, 40, 0.1)' },
  placeOdd: { backgroundColor: '#F6A88C' },
  strip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 2, height: 32, paddingLeft: 5, paddingRight: 5, borderRadius: 11, backgroundColor: '#FFFAEE', borderWidth: 1.5, borderColor: '#D9C7A6' },
  stripWord: { fontFamily: DISPLAY_FONT, fontWeight: '900', paddingLeft: 2, paddingRight: 3 },
  chipNarrow: { paddingLeft: 2, paddingRight: 2, gap: 0 },
  good: { backgroundColor: '#E2F5E8', borderColor: '#7DBB98' },
  bad: { backgroundColor: '#FDE3D6', borderColor: '#DD8A6A' },
  lines: { gap: LINE.gap, alignSelf: 'stretch' },
  line: { flexDirection: 'row', alignItems: 'center', minHeight: LINE.height, gap: 8, paddingHorizontal: 11, borderRadius: 14, backgroundColor: '#FFFAEE', borderWidth: 1.75, borderColor: '#D9C7A6' },
  linesTight: { gap: LINE_TIGHT.gap },
  lineTight: { minHeight: LINE_TIGHT.height, borderRadius: 10 },
  fresh: { paddingHorizontal: 9, paddingVertical: 1, borderRadius: 9, backgroundColor: '#FFE08A', borderWidth: 1.5, borderColor: '#A16207' },
  freshText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#6B4A1E' },
  name: { width: 72, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  nameNarrow: { width: 62 },
  answer: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 6, paddingLeft: 4 },
  answerText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900' },
  fix: { alignSelf: 'stretch' },
  fixIn: { gap: 8 },
  fixTight: { gap: 5 },
  fixSays: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  ways: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  way: { flex: 1, minWidth: 0, alignItems: 'center', gap: 3, paddingVertical: 7, paddingHorizontal: 4, borderRadius: 14, borderWidth: 1.75 },
  wayMarks: { flexDirection: 'row', gap: 5 },
  or: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  table: { gap: 5, alignSelf: 'stretch' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  rowName: { width: 62 },
  col: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  cell: { height: 32, borderRadius: 10, borderWidth: 1.5 },
  tableBig: { gap: 10 },
  cellBig: { height: 50, borderRadius: 13 },
  head: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900' },
});
