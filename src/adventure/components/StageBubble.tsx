/**
 * Battle stage speech bubble for fighter coaching & foe taunts.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { Path, Polygon, Svg } from 'react-native-svg';
import { PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, exitMs, stayDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { GuidanceKind } from '../coach';
import { fxMs } from '../fx/clock';
import { cancelAll } from './storybookChrome';
import { INK, TactilePressable } from './ui';

const BUBBLE_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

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
  visible?: boolean;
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
  /** Skip async enter/exit timers (defaults to true in Jest so existing snapshot/perf tests settle synchronously). */
  instant?: boolean;
}

const StageBubble: React.FC<Props> = ({
  visible = true, text, kind = 'lesson', speaker, onPress, tail = 'left', compact = false, maxTextLines, constrained = false, enterDelayMs = 0, testID, instant = BUBBLE_INSTANT,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();

  const [rendered, setRendered] = useState(visible);
  const renderedRef = useRef(visible);
  const hasPress = Boolean(onPress);
  const [shownState, setShown] = useState(() => ({ text, kind, speaker, tail, testID, hasPress }));
  const shown = instant && visible ? { text, kind, speaker, tail, testID, hasPress } : shownState;
  const isRendered = instant ? visible : rendered;
  const swapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(false);

  const [bg, edge, tabBg, tabText] = TONE[shown.kind];
  const foeSide = shown.tail === 'right' || shown.tail === 'down-right';

  const opacity = useSharedValue(instant || !appActive ? (visible ? 1 : 0) : 0);
  const scale = useSharedValue(instant || !appActive || reducedMotion ? 1 : 0.92);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);

  useEffect(() => () => {
    if (swapTimerRef.current) { clearTimeout(swapTimerRef.current); swapTimerRef.current = null; }
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAll(opacity, scale, shiftX, shiftY);
  }, [opacity, scale, shiftX, shiftY]);

  useEffect(() => {
    if (swapTimerRef.current) { clearTimeout(swapTimerRef.current); swapTimerRef.current = null; }
    if (exitTimerRef.current) { clearTimeout(exitTimerRef.current); exitTimerRef.current = null; }
    cancelAll(opacity, scale, shiftX, shiftY);

    if (!visible) {
      if (instant) {
        renderedRef.current = false;
        opacity.value = 0; scale.value = 1; shiftX.value = 0; shiftY.value = 0;
        return;
      }
      if (!renderedRef.current) return;
      if (!appActive) {
        renderedRef.current = false;
        opacity.value = 0; scale.value = 1; shiftX.value = 0; shiftY.value = 0;
        setRendered(false);
        return;
      }
      const outDur = fxMs(reducedMotion ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.feedback));
      opacity.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
      if (!reducedMotion) {
        scale.value = withTiming(0.95, { duration: outDur, easing: EASE.exitSoft });
        shiftY.value = withTiming(2, { duration: outDur, easing: EASE.exitSoft });
      }
      exitTimerRef.current = setTimeout(() => {
        exitTimerRef.current = null;
        renderedRef.current = false;
        setRendered(false);
      }, outDur + 20);
      return;
    }

    const animateIn = (delayMs: number, nextTail: TailDir) => {
      const delay = delayMs > 0 ? fxMs(delayMs) : 0;
      if (instant || !appActive) {
        opacity.value = 1; scale.value = 1; shiftX.value = 0; shiftY.value = 0;
        return;
      }
      if (reducedMotion) {
        scale.value = 1; shiftX.value = 0; shiftY.value = 0; opacity.value = 0;
        opacity.value = stayDelay(delay, stayTiming(1, { duration: fxMs(ACCESSIBLE.fadeMs), easing: EASE.ui }));
        return;
      }
      opacity.value = 0;
      scale.value = 0.92;
      shiftX.value = nextTail === 'right' ? 6 : nextTail === 'left' ? -6 : 0;
      shiftY.value = nextTail === 'down' || nextTail === 'down-right' ? 5 : 2;
      opacity.value = stayDelay(delay, stayTiming(1, { duration: fxMs(MS.feedback), easing: EASE.ui }));
      scale.value = withDelay(delay, withTiming(1, { duration: fxMs(MS.quick), easing: EASE.popSoft }));
      shiftX.value = withDelay(delay, withTiming(0, { duration: fxMs(MS.quick), easing: EASE.enter }));
      shiftY.value = withDelay(delay, withTiming(0, { duration: fxMs(MS.quick), easing: EASE.enter }));
    };

    const copyChanged = mountedRef.current && renderedRef.current && (
      shownState.text !== text || shownState.kind !== kind || shownState.speaker !== speaker
      || shownState.tail !== tail || shownState.testID !== testID
    );
    mountedRef.current = true;
    renderedRef.current = true;
    if (!instant && !rendered) setRendered(true);

    if (copyChanged && !instant && appActive) {
      const swapOutDur = fxMs(reducedMotion ? exitMs(ACCESSIBLE.fadeMs) : exitMs(MS.feedback));
      opacity.value = stayTiming(0, { duration: swapOutDur, easing: EASE.exitSoft });
      swapTimerRef.current = setTimeout(() => {
        swapTimerRef.current = null;
        setShown({ text, kind, speaker, tail, testID, hasPress });
        animateIn(0, tail);
      }, swapOutDur);
      return;
    }

    if (!instant) {
      setShown(prev => (
        prev.text === text && prev.kind === kind && prev.speaker === speaker
        && prev.tail === tail && prev.testID === testID && prev.hasPress === hasPress
          ? prev
          : { text, kind, speaker, tail, testID, hasPress }
      ));
    }
    animateIn(enterDelayMs, tail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, text, kind, speaker, tail, testID, hasPress, enterDelayMs, appActive, reducedMotion, instant]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: shiftX.value }, { translateY: shiftY.value }, { scale: scale.value }],
  }));

  if (!isRendered) return null;

  const isVertical = shown.tail === 'down' || shown.tail === 'down-right';
  const tw = compact ? (isVertical ? 12 : 8) : (isVertical ? 16 : 10);
  const th = compact ? (isVertical ? 9 : 11) : (isVertical ? 12 : 14);
  const tg = HAS_SVG ? tailGeometry(shown.tail, tw, th) : null;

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
        <View testID="stage-bubble-tail" pointerEvents="none" style={[st.tailSvgWrap, compact ? TAIL_POS[shown.tail].svgC : TAIL_POS[shown.tail].svg, { width: tw, height: th }]}>
          <Svg width={tw} height={th} viewBox={`0 0 ${tw} ${th}`}>
            <Polygon points={tg.shadow} fill="rgba(54, 41, 32, 0.20)" />
            <Polygon points={tg.pts} fill={bg} />
            <Path d={tg.edge} fill="none" stroke={edge} strokeWidth={1.65} strokeLinejoin="round" strokeLinecap="round" />
          </Svg>
        </View>
      ) : (
        <View testID="stage-bubble-tail" style={[st.tailFallback, compact && st.tailCompact, compact ? TAIL_POS[shown.tail].fbC : TAIL_POS[shown.tail].fb, { backgroundColor: bg, borderColor: edge }]} />
      )}
      {!compact && <WashiTape variant={foeSide ? 'cream' : 'kraft'} width={26} height={8} angle={foeSide ? -24 : 22} opacity={0.68} style={foeSide ? st.tapeTopLeft : st.tapeTopRight} />}
      {shown.speaker ? (
        <View style={[st.speakerTab, compact && st.speakerTabCompact, foeSide && st.speakerTabRight, { backgroundColor: tabBg }]}>
          <Text testID="stage-bubble-speaker" style={[st.speaker, compact && st.speakerCompact, { color: tabText, fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{shown.speaker}</Text>
        </View>
      ) : null}
      <Text style={[st.text, compact && st.textCompact, shown.speaker && !compact && st.textWithTab, { fontSize: scaleText(compact ? 11 : 12.5, textScale), lineHeight: Math.round(scaleText(compact ? 11 : 12.5, textScale) * 1.24) }]} numberOfLines={maxTextLines}>{shown.text}</Text>
    </>
  );

  const spokenA11y = shown.speaker ? `${shown.speaker} says: ${shown.text}` : shown.text;
  const bubbleStyleList = [
    st.bubble,
    compact && st.bubbleCompact,
    constrained && !compact && st.bubbleConstrained,
    foeSide && st.bubbleRight,
    HAS_SVG ? st.bubbleOctagon : { backgroundColor: bg, borderColor: edge },
  ];

  return (
    <Animated.View pointerEvents={visible ? 'box-none' : 'none'} style={[st.wrap, animStyle]}>
      {shown.hasPress && onPress ? (
        <TactilePressable testID={shown.testID} disabled={!visible} onPress={() => { if (visible) onPress(); }} translateY={BTN_PRESS.smallTranslateY} style={bubbleStyleList} accessibilityRole="button" accessibilityLabel={`${spokenA11y} Tap to dismiss`}>
          {body}
        </TactilePressable>
      ) : (
        <View testID={shown.testID} style={bubbleStyleList} accessibilityLabel={spokenA11y}>{body}</View>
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
