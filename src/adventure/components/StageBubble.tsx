/**
 * Battle stage speech bubble for fighter coaching & foe taunts.
 */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Path, Polygon, Svg } from 'react-native-svg';
import { PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, STAYS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { GuidanceKind } from '../coach';
import { cancelAll } from './storybookChrome';
import { INK } from './ui';

type TailDir = 'left' | 'down' | 'right' | 'down-right';

const HAS_SVG = [Svg, Polygon, Path].every(c => typeof c === 'function' || (typeof c === 'object' && c !== null));

const TONE: Record<GuidanceKind | 'event' | 'foe', readonly [string, string, string, string]> = {
  lesson: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  opening: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  pair: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  cheer: ['#F3FAF5', PAPER.teal, PAPER.teal, '#FFFFFF'],
  rescue: ['#EFF7FD', '#4A7CA5', '#285F8E', '#FFFFFF'],
  mistake: ['#FDF3EE', '#C24E1A', '#C24E1A', '#FFFFFF'],
  event: [PAPER.cream, '#B39570', '#B4691E', '#FFFFFF'],
  foe: [PAPER.cream, '#B39570', PAPER.crimson, '#FFFFFF'],
};

const TAIL_POS: Record<TailDir, { fb: ViewStyle; fbC: ViewStyle; svg: ViewStyle; svgC: ViewStyle }> = {
  left: {
    fb: { left: -6, top: 12, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
    fbC: { left: -4.5, top: 9, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
    svg: { left: -7, top: 10 },
    svgC: { left: -5, top: 7 },
  },
  down: {
    fb: { left: 22, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
    fbC: { left: 14, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
    svg: { left: 22, bottom: -8 },
    svgC: { left: 14, bottom: -6 },
  },
  right: {
    fb: { right: -6, top: 12, borderRightWidth: 1.5, borderTopWidth: 1.5 },
    fbC: { right: -4.5, top: 9, borderRightWidth: 1.5, borderTopWidth: 1.5 },
    svg: { right: -7, top: 10 },
    svgC: { right: -5, top: 7 },
  },
  'down-right': {
    fb: { right: 26, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
    fbC: { right: 16, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
    svg: { right: 24, bottom: -8 },
    svgC: { right: 16, bottom: -6 },
  },
};

const tailGeometry = (tail: TailDir, w: number, h: number) => {
  if (tail === 'down-right') {
    const tip = Math.round(w * 0.78);
    return { pts: `1,0 ${w - 1},0 ${tip},${h - 1}`, edge: `M 1.2 1 L ${tip} ${h - 1} L ${w - 1.2} 1`, shadow: `2.2,1.5 ${w},1.5 ${Math.round(w * 0.82)},${h}` };
  }
  if (tail === 'down') {
    const tip = Math.round(w * 0.22);
    return { pts: `1,0 ${w - 1},0 ${tip},${h - 1}`, edge: `M 1.2 1 L ${tip} ${h - 1} L ${w - 1.2} 1`, shadow: `2.2,1.5 ${w},1.5 ${Math.round(w * 0.28)},${h}` };
  }
  const mid = Math.round(h * 0.5);
  const sm = Math.round(h * 0.54);
  if (tail === 'right') {
    return { pts: `0,1 ${w - 1},${mid} 0,${h - 1}`, edge: `M 1 1.2 L ${w - 1} ${mid} L 1 ${h - 1.2}`, shadow: `1,2.2 ${w},${sm} 1,${h}` };
  }
  return { pts: `${w},1 1,${mid} ${w},${h - 1}`, edge: `M ${w - 1} 1.2 L 1 ${mid} L ${w - 1} ${h - 1.2}`, shadow: `${w},2.2 2,${sm} ${w},${h}` };
};

interface Props {
  text: string;
  kind?: GuidanceKind | 'event' | 'foe';
  speaker?: string;
  onPress?: () => void;
  tail?: TailDir;
  compact?: boolean;
  maxTextLines?: number;
  constrained?: boolean;
  enterDelayMs?: number;
  testID?: string;
}

const StageBubble: React.FC<Props> = ({
  text, kind = 'lesson', speaker, onPress, tail = 'left', compact = false, maxTextLines, constrained = false, enterDelayMs = 0, testID,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const [bg, edge, tabBg, tabText] = TONE[kind];
  const foeSide = tail === 'right' || tail === 'down-right';

  const opacity = useSharedValue(appActive ? 0 : 1);
  const scale = useSharedValue(!appActive || reducedMotion ? 1 : 0.92);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);

  useEffect(() => {
    cancelAll(opacity, scale, shiftX, shiftY);
    if (!appActive) { opacity.value = 1; scale.value = 1; shiftX.value = 0; shiftY.value = 0; return; }
    const delay = enterDelayMs > 0 ? enterDelayMs : 0;
    if (reducedMotion) {
      scale.value = 1; shiftX.value = 0; shiftY.value = 0; opacity.value = 0.25;
      opacity.value = withDelay(delay, withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
      return () => cancelAll(opacity);
    }
    opacity.value = 0;
    scale.value = 0.92;
    shiftX.value = tail === 'right' ? 6 : tail === 'left' ? -6 : 0;
    shiftY.value = tail === 'down' || tail === 'down-right' ? 5 : 2;
    opacity.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    scale.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    shiftX.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    shiftY.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    return () => cancelAll(opacity, scale, shiftX, shiftY);
  }, [text, kind, tail, enterDelayMs, appActive, reducedMotion, opacity, scale, shiftX, shiftY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: shiftX.value }, { translateY: shiftY.value }, { scale: scale.value }],
  }));

  const isVertical = tail === 'down' || tail === 'down-right';
  const tw = compact ? (isVertical ? 12 : 8) : (isVertical ? 16 : 10);
  const th = compact ? (isVertical ? 9 : 11) : (isVertical ? 12 : 14);
  const tg = HAS_SVG ? tailGeometry(tail, tw, th) : null;

  const body = (
    <>
      {HAS_SVG && (
        <View pointerEvents="none" style={st.octagonBacking}>
          <Svg width="100%" height="100%" viewBox="0 0 200 60" preserveAspectRatio="none">
            <Polygon points="10,4.5 194,4.5 200,11 200,54.5 194,60 10,60 4,54.5 4,11" fill="rgba(54, 38, 22, 0.20)" />
            <Polygon points="7,1.5 192,1.5 198,8 198,50.5 192,57 7,57 1.5,50.5 1.5,8" fill={bg} stroke={edge} strokeWidth={1.75} strokeLinejoin="round" />
            <Polygon points="9,3.2 190,3.2 195.8,9 195.8,11 190,5.2 9,5.2 3.2,11 3.2,9" fill="rgba(255, 253, 245, 0.72)" />
            <Polygon points="9,54.8 190,54.8 195.4,49.4 195.4,51.2 190,56 9,56 3.6,51.2 3.6,49.4" fill="rgba(164, 134, 96, 0.22)" />
          </Svg>
          <View style={st.paperGrainInset}><PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} /></View>
        </View>
      )}
      {tg ? (
        <View testID="stage-bubble-tail" pointerEvents="none" style={[st.tailSvgWrap, compact ? TAIL_POS[tail].svgC : TAIL_POS[tail].svg, { width: tw, height: th }]}>
          <Svg width={tw} height={th} viewBox={`0 0 ${tw} ${th}`}>
            <Polygon points={tg.shadow} fill="rgba(54, 41, 32, 0.20)" />
            <Polygon points={tg.pts} fill={bg} />
            <Path d={tg.edge} fill="none" stroke={edge} strokeWidth={1.65} strokeLinejoin="round" strokeLinecap="round" />
          </Svg>
        </View>
      ) : (
        <View testID="stage-bubble-tail" style={[st.tailFallback, compact && st.tailCompact, compact ? TAIL_POS[tail].fbC : TAIL_POS[tail].fb, { backgroundColor: bg, borderColor: edge }]} />
      )}
      {!compact && <WashiTape variant={foeSide ? 'cream' : 'kraft'} width={26} height={8} angle={foeSide ? -24 : 22} opacity={0.68} style={foeSide ? st.tapeTopLeft : st.tapeTopRight} />}
      {speaker ? (
        <View style={[st.speakerTab, compact && st.speakerTabCompact, foeSide && st.speakerTabRight, { backgroundColor: tabBg }]}>
          <Text testID="stage-bubble-speaker" style={[st.speaker, compact && st.speakerCompact, { color: tabText, fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{speaker}</Text>
        </View>
      ) : null}
      <Text style={[st.text, compact && st.textCompact, speaker && !compact && st.textWithTab, { fontSize: scaleText(compact ? 11 : 12.5, textScale), lineHeight: Math.round(scaleText(compact ? 11 : 12.5, textScale) * 1.24) }]} numberOfLines={maxTextLines}>{text}</Text>
    </>
  );

  const spokenA11y = speaker ? `${speaker} says: ${text}` : text;
  const bubbleStyleList = [
    st.bubble,
    compact && st.bubbleCompact,
    constrained && !compact && st.bubbleConstrained,
    foeSide && st.bubbleRight,
    HAS_SVG ? st.bubbleOctagon : { backgroundColor: bg, borderColor: edge },
  ];

  return (
    <Animated.View style={[st.wrap, animStyle]}>
      {onPress ? (
        <TouchableOpacity testID={testID} onPress={onPress} activeOpacity={0.85} style={bubbleStyleList} accessibilityRole="button" accessibilityLabel={`${spokenA11y} Tap to dismiss`}>
          {body}
        </TouchableOpacity>
      ) : (
        <View testID={testID} style={bubbleStyleList} accessibilityLabel={spokenA11y}>{body}</View>
      )}
    </Animated.View>
  );
};

const st = StyleSheet.create({
  wrap: { alignSelf: 'stretch', flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  bubble: { position: 'relative', alignSelf: 'flex-start', flexShrink: 1, minWidth: 0, maxWidth: '100%', borderWidth: 1.5, borderBottomWidth: 3, borderRadius: 10, paddingHorizontal: 13, paddingVertical: 6.5, gap: 2, overflow: 'visible', ...PAPER_SHADOW.sm },
  bubbleOctagon: { backgroundColor: 'transparent', borderWidth: 0, borderBottomWidth: 0, borderRadius: 0, shadowOpacity: 0, elevation: 0 },
  bubbleCompact: { alignSelf: 'flex-start', borderWidth: 1.5, borderBottomWidth: 2, borderRadius: 8, paddingHorizontal: 9, paddingVertical: 3.5, marginLeft: 4, gap: 1 },
  bubbleConstrained: { maxWidth: '58%' },
  bubbleRight: { alignSelf: 'flex-end', marginLeft: 0, marginRight: 4 },
  octagonBacking: { ...StyleSheet.absoluteFillObject, zIndex: 0 },
  paperGrainInset: { position: 'absolute', top: 3, right: 4, bottom: 5, left: 4, overflow: 'hidden', borderRadius: 6 },
  tailSvgWrap: { position: 'absolute', zIndex: 2 },
  tailFallback: { position: 'absolute', width: 10, height: 10, transform: [{ rotate: '45deg' }] },
  tailCompact: { width: 7, height: 7 },
  tapeTopLeft: { position: 'absolute', top: -4, left: -5, zIndex: 4 },
  tapeTopRight: { position: 'absolute', top: -4, right: -5, zIndex: 4 },
  speakerTab: { position: 'relative', zIndex: 3, alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 2, marginTop: -12, marginBottom: 1.5, borderWidth: 1, borderTopColor: 'rgba(255, 253, 245, 0.36)', borderLeftColor: 'rgba(54, 41, 32, 0.22)', borderRightColor: 'rgba(54, 41, 32, 0.22)', borderBottomWidth: 2.2, borderBottomColor: 'rgba(42, 24, 14, 0.38)', ...PAPER_SHADOW.sm },
  speakerTabCompact: { marginTop: 0, marginBottom: 0.5, paddingHorizontal: 5, paddingVertical: 0.5, borderRadius: 4 },
  speakerTabRight: { alignSelf: 'flex-end' },
  speaker: { flexShrink: 1, fontSize: 11, lineHeight: 13, fontWeight: '900', letterSpacing: 0.5, textTransform: 'uppercase' },
  speakerCompact: { fontSize: 11, lineHeight: 12, letterSpacing: 0.35 },
  text: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 12.5, lineHeight: 15.5, fontWeight: '800', color: INK },
  textWithTab: { paddingTop: 0.5 },
  textCompact: { fontSize: 11, lineHeight: 13, fontWeight: '800' },
});

export default StageBubble;
