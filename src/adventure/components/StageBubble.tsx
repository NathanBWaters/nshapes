/**
 * What is said during a fight: a speech bubble on the battle stage. Your
 * fighter's is beside them, with its tail pointing at them: one short line.
 * The foe's (its taunt, as the fight opens) sits on its side and points at it.
 *
 * It is words only (the trait checks have a strip of their own above the
 * board: TraitChecks.tsx) and it lives inside the stage, whose height is
 * fixed, so the board never moves when the words change.
 *
 * Tokenized with `motion.ts` (`EASE.popSoft` / `EASE.ui` / `STAYS`) for crisp
 * entrance and smooth crossfade on taunt → coach swaps, with full `useReducedMotion`
 * and `cancelAnimation` hygiene.
 */
import React, { useEffect } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Path, Polygon, Svg } from 'react-native-svg';
import { PaperTextureLayer, WashiTape } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, STAYS } from '@/utils/motion';
import type { GuidanceKind } from '../coach';
import { INK } from './ui';

const HAS_SVG =
  (typeof Svg === 'function' || (typeof Svg === 'object' && Svg !== null)) &&
  (typeof Polygon === 'function' || (typeof Polygon === 'object' && Polygon !== null)) &&
  (typeof Path === 'function' || (typeof Path === 'object' && Path !== null));

/** How each kind of line looks: [paperBg, kraftEdge, speakerTabBg, speakerText] */
const TONE: Record<GuidanceKind | 'event' | 'foe', [string, string, string, string]> = {
  lesson: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  opening: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  pair: [PAPER.cream, '#B39570', PAPER.teal, '#FFFFFF'],
  cheer: ['#F3FAF5', PAPER.teal, PAPER.teal, '#FFFFFF'],
  rescue: ['#EFF7FD', '#4A7CA5', '#285F8E', '#FFFFFF'],
  mistake: ['#FDF3EE', '#C24E1A', '#C24E1A', '#FFFFFF'],
  event: [PAPER.cream, '#B39570', '#B4691E', '#FFFFFF'],
  foe: [PAPER.cream, '#B39570', PAPER.crimson, '#FFFFFF'],
};

interface Props {
  text: string;
  kind?: GuidanceKind | 'event' | 'foe';
  /** Crisp speaker label (e.g. "Orange Tabby" or foe name) so it is unmistakable who is speaking */
  speaker?: string;
  /** Tap to put the line away (not offered while it is teaching) */
  onPress?: () => void;
  /**
   * Who is talking, and where they stand: your fighter beside the bubble
   * ('left', compact stage) or under it ('down', tall stage); the foe on the
   * other side ('right', 'down-right').
   */
  tail?: 'left' | 'down' | 'right' | 'down-right';
  /** Compact inline style for short battle stages so tips fit cleanly without spilling out */
  compact?: boolean;
  /** Optional line clamp for tight short-landscape stages so bubbles stay strictly inside stage bounds */
  maxTextLines?: number;
  /** Constrain roomy portrait speech bubble width so the paper sun & sky stay unobstructed */
  constrained?: boolean;
  /** Optional entrance delay (ms) so opening taunts cleanly trail creature/banner staging */
  enterDelayMs?: number;
  testID?: string;
}

const StageBubble: React.FC<Props> = ({
  text,
  kind = 'lesson',
  speaker,
  onPress,
  tail = 'left',
  compact = false,
  maxTextLines,
  constrained = false,
  enterDelayMs = 0,
  testID,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const [bg, edge, tabBg, tabText] = TONE[kind];
  const foeSide = tail === 'right' || tail === 'down-right';

  const opacity = useSharedValue(appActive ? 0 : 1);
  const scale = useSharedValue(!appActive || reducedMotion ? 1 : 0.92);
  const shiftX = useSharedValue(0);
  const shiftY = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(opacity);
    cancelAnimation(scale);
    cancelAnimation(shiftX);
    cancelAnimation(shiftY);

    if (!appActive) {
      opacity.value = 1;
      scale.value = 1;
      shiftX.value = 0;
      shiftY.value = 0;
      return;
    }

    const delay = enterDelayMs > 0 ? enterDelayMs : 0;

    if (reducedMotion) {
      scale.value = 1;
      shiftX.value = 0;
      shiftY.value = 0;
      opacity.value = 0.25;
      opacity.value = withDelay(
        delay,
        withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS }),
        STAYS.reduceMotion
      );
      return () => cancelAnimation(opacity);
    }

    opacity.value = 0;
    scale.value = 0.92;
    shiftX.value = tail === 'right' ? 6 : tail === 'left' ? -6 : 0;
    shiftY.value = tail === 'down' || tail === 'down-right' ? 5 : 2;

    opacity.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui }));
    scale.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    shiftX.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
    shiftY.value = withDelay(delay, withTiming(0, { duration: MS.quick, easing: EASE.enter }));

    return () => {
      cancelAnimation(opacity);
      cancelAnimation(scale);
      cancelAnimation(shiftX);
      cancelAnimation(shiftY);
    };
  }, [text, kind, tail, enterDelayMs, appActive, reducedMotion, opacity, scale, shiftX, shiftY]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [
      { translateX: shiftX.value },
      { translateY: shiftY.value },
      { scale: scale.value },
    ],
  }));

  const renderPointedTail = () => {
    const isVertical = tail === 'down' || tail === 'down-right';
    const w = compact ? (isVertical ? 12 : 8) : (isVertical ? 16 : 10);
    const h = compact ? (isVertical ? 9 : 11) : (isVertical ? 12 : 14);
    if (!HAS_SVG) {
      return (
        <View
          testID="stage-bubble-tail"
          style={[
            st.tailFallback,
            compact && st.tailCompact,
            compact ? TAIL_COMPACT_STYLE[tail] : TAIL_STYLE[tail],
            { backgroundColor: bg, borderColor: edge },
          ]}
        />
      );
    }
    const pts =
      tail === 'down-right'
        ? `1,0 ${w - 1},0 ${Math.round(w * 0.78)},${h - 1}`
        : tail === 'down'
          ? `1,0 ${w - 1},0 ${Math.round(w * 0.22)},${h - 1}`
          : tail === 'right'
            ? `0,1 ${w - 1},${Math.round(h * 0.5)} 0,${h - 1}`
            : `${w},1 1,${Math.round(h * 0.5)} ${w},${h - 1}`;
    // Stroke ONLY the two outer cut-paper edges so the tail fuses seamlessly into the balloon with zero seam line
    const edgePath =
      tail === 'down-right'
        ? `M 1.2 1 L ${Math.round(w * 0.78)} ${h - 1} L ${w - 1.2} 1`
        : tail === 'down'
          ? `M 1.2 1 L ${Math.round(w * 0.22)} ${h - 1} L ${w - 1.2} 1`
          : tail === 'right'
            ? `M 1 1.2 L ${w - 1} ${Math.round(h * 0.5)} L 1 ${h - 1.2}`
            : `M ${w - 1} 1.2 L 1 ${Math.round(h * 0.5)} L ${w - 1} ${h - 1.2}`;
    const shadowPts =
      tail === 'down-right'
        ? `2.2,1.5 ${w},1.5 ${Math.round(w * 0.82)},${h}`
        : tail === 'down'
          ? `2.2,1.5 ${w},1.5 ${Math.round(w * 0.28)},${h}`
          : tail === 'right'
            ? `1,2.2 ${w},${Math.round(h * 0.54)} 1,${h}`
            : `${w},2.2 2,${Math.round(h * 0.54)} ${w},${h}`;
    return (
      <View
        testID="stage-bubble-tail"
        pointerEvents="none"
        style={[
          st.tailSvgWrap,
          compact ? TAIL_SVG_COMPACT_POS[tail] : TAIL_SVG_POS[tail],
          { width: w, height: h },
        ]}
      >
        <Svg width={w} height={h} viewBox={`0 0 ${w} ${h}`}>
          <Polygon points={shadowPts} fill="rgba(54, 41, 32, 0.20)" />
          <Polygon points={pts} fill={bg} />
          <Path d={edgePath} fill="none" stroke={edge} strokeWidth={1.65} strokeLinejoin="round" strokeLinecap="round" />
        </Svg>
      </View>
    );
  };

  const body = (
    <>
      {/* Chamfered octagonal cut-paper comic speech balloon with warm paper shadow & sunlit top bevel (Ref 07) */}
      {HAS_SVG && (
        <View pointerEvents="none" style={st.octagonBacking}>
          <Svg width="100%" height="100%" viewBox="0 0 200 60" preserveAspectRatio="none">
            <Polygon
              points="10,4.5 194,4.5 200,11 200,54.5 194,60 10,60 4,54.5 4,11"
              fill="rgba(54, 38, 22, 0.20)"
            />
            <Polygon
              points="7,1.5 192,1.5 198,8 198,50.5 192,57 7,57 1.5,50.5 1.5,8"
              fill={bg}
              stroke={edge}
              strokeWidth={1.75}
              strokeLinejoin="round"
            />
            <Polygon
              points="9,3.2 190,3.2 195.8,9 195.8,11 190,5.2 9,5.2 3.2,11 3.2,9"
              fill="rgba(255, 253, 245, 0.72)"
            />
            <Polygon
              points="9,54.8 190,54.8 195.4,49.4 195.4,51.2 190,56 9,56 3.6,51.2 3.6,49.4"
              fill="rgba(164, 134, 96, 0.22)"
            />
          </Svg>
          <View style={st.paperGrainInset}>
            <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={6} />
          </View>
        </View>
      )}
      {renderPointedTail()}
      {/* Subtle translucent cream/kraft washi tape pinning roomy speech placards cleanly away from speaker tab */}
      {!compact && (
        <WashiTape
          variant={foeSide ? 'cream' : 'kraft'}
          width={26}
          height={8}
          angle={foeSide ? -24 : 22}
          opacity={0.68}
          style={foeSide ? st.tapeTopLeft : st.tapeTopRight}
        />
      )}
      {speaker ? (
        <View
          style={[
            st.speakerTab,
            compact && st.speakerTabCompact,
            foeSide ? st.speakerTabRight : st.speakerTabLeft,
            { backgroundColor: tabBg },
          ]}
        >
          <Text
            testID="stage-bubble-speaker"
            style={[st.speaker, compact && st.speakerCompact, { color: tabText }]}
            numberOfLines={1}
          >
            {speaker}
          </Text>
        </View>
      ) : null}
      <Text style={[st.text, compact && st.textCompact, speaker && !compact && st.textWithTab]} numberOfLines={maxTextLines}>
        {text}
      </Text>
    </>
  );

  const spokenA11y = speaker ? `${speaker} says: ${text}` : text;
  const bubbleSurfaceStyle = HAS_SVG
    ? st.bubbleOctagon
    : { backgroundColor: bg, borderColor: edge };

  const bubbleStyleList = [
    st.bubble,
    compact && st.bubbleCompact,
    constrained && !compact && (foeSide ? st.bubbleConstrainedFoe : st.bubbleConstrainedHero),
    foeSide && st.bubbleRight,
    bubbleSurfaceStyle,
  ];

  return (
    <Animated.View style={[st.wrap, animStyle]}>
      {onPress ? (
        <TouchableOpacity
          testID={testID}
          onPress={onPress}
          activeOpacity={0.85}
          style={bubbleStyleList}
          accessibilityRole="button"
          accessibilityLabel={`${spokenA11y} Tap to dismiss`}
        >
          {body}
        </TouchableOpacity>
      ) : (
        <View
          testID={testID}
          style={bubbleStyleList}
          accessibilityLabel={spokenA11y}
        >
          {body}
        </View>
      )}
    </Animated.View>
  );
};

const st = StyleSheet.create({
  wrap: { alignSelf: 'stretch', flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  bubble: {
    position: 'relative',
    alignSelf: 'flex-start',
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderRadius: 10,
    paddingHorizontal: 13,
    paddingVertical: 6.5,
    gap: 2,
    overflow: 'visible',
    ...PAPER_SHADOW.sm,
  },
  bubbleOctagon: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    borderRadius: 0,
    shadowOpacity: 0,
    elevation: 0,
  },
  bubbleCompact: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 9,
    paddingVertical: 3.5,
    marginLeft: 4,
    gap: 1,
  },
  bubbleConstrainedHero: {
    maxWidth: '58%',
  },
  bubbleConstrainedFoe: {
    maxWidth: '58%',
  },
  bubbleRight: { alignSelf: 'flex-end', marginLeft: 0, marginRight: 4 },
  octagonBacking: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 0,
  },
  paperGrainInset: {
    position: 'absolute',
    top: 3,
    right: 4,
    bottom: 5,
    left: 4,
    overflow: 'hidden',
    borderRadius: 6,
  },
  tailSvgWrap: { position: 'absolute', zIndex: 2 },
  tailFallback: { position: 'absolute', width: 10, height: 10, transform: [{ rotate: '45deg' }] },
  tailCompact: { width: 7, height: 7 },
  tailLeft: { left: -6, top: 12, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  tailDown: { left: 22, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
  tailRight: { right: -6, top: 12, borderRightWidth: 1.5, borderTopWidth: 1.5 },
  tailDownRight: { right: 26, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
  tailCompactLeft: { left: -4.5, top: 9, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  tailCompactDown: { left: 14, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
  tailCompactRight: { right: -4.5, top: 9, borderRightWidth: 1.5, borderTopWidth: 1.5 },
  tailCompactDownRight: { right: 16, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
  tailSvgLeft: { left: -7, top: 10 },
  tailSvgDown: { left: 22, bottom: -8 },
  tailSvgRight: { right: -7, top: 10 },
  tailSvgDownRight: { right: 24, bottom: -8 },
  tailSvgCompactLeft: { left: -5, top: 7 },
  tailSvgCompactDown: { left: 14, bottom: -6 },
  tailSvgCompactRight: { right: -5, top: 7 },
  tailSvgCompactDownRight: { right: 16, bottom: -6 },
  tapeTopLeft: { position: 'absolute', top: -4, left: -5, zIndex: 4 },
  tapeTopRight: { position: 'absolute', top: -4, right: -5, zIndex: 4 },
  speakerTab: {
    position: 'relative',
    zIndex: 3,
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2,
    marginTop: -12,
    marginBottom: 1.5,
    borderWidth: 1,
    borderTopColor: 'rgba(255, 253, 245, 0.36)',
    borderLeftColor: 'rgba(54, 41, 32, 0.22)',
    borderRightColor: 'rgba(54, 41, 32, 0.22)',
    borderBottomWidth: 2.2,
    borderBottomColor: 'rgba(42, 24, 14, 0.38)',
    ...PAPER_SHADOW.sm,
  },
  speakerTabCompact: {
    marginTop: 0,
    marginBottom: 0.5,
    paddingHorizontal: 5,
    paddingVertical: 0.5,
    borderRadius: 4,
  },
  speakerTabLeft: { alignSelf: 'flex-start' },
  speakerTabRight: { alignSelf: 'flex-end' },
  speaker: {
    flexShrink: 1,
    fontSize: 9,
    lineHeight: 11,
    fontWeight: '900',
    letterSpacing: 0.65,
    textTransform: 'uppercase',
  },
  speakerCompact: { fontSize: 8, lineHeight: 9.5, letterSpacing: 0.45 },
  text: { position: 'relative', zIndex: 2, flexShrink: 1, fontSize: 12.5, lineHeight: 15.5, fontWeight: '800', color: INK },
  textWithTab: { paddingTop: 0.5 },
  textCompact: { fontSize: 10, lineHeight: 12, fontWeight: '800' },
});

const TAIL_STYLE = {
  left: st.tailLeft,
  down: st.tailDown,
  right: st.tailRight,
  'down-right': st.tailDownRight,
} as const;

const TAIL_COMPACT_STYLE = {
  left: st.tailCompactLeft,
  down: st.tailCompactDown,
  right: st.tailCompactRight,
  'down-right': st.tailCompactDownRight,
} as const;

const TAIL_SVG_POS = {
  left: st.tailSvgLeft,
  down: st.tailSvgDown,
  right: st.tailSvgRight,
  'down-right': st.tailSvgDownRight,
} as const;

const TAIL_SVG_COMPACT_POS = {
  left: st.tailSvgCompactLeft,
  down: st.tailSvgCompactDown,
  right: st.tailSvgCompactRight,
  'down-right': st.tailSvgCompactDownRight,
} as const;

export default StageBubble;
