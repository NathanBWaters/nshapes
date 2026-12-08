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
import { WashiTape } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { ACCESSIBLE, EASE, MS, STAYS } from '@/utils/motion';
import type { GuidanceKind } from '../coach';
import { INK } from './ui';

/** How each kind of line looks: [paperBg, kraftEdge, speakerTabBg, speakerText] */
const TONE: Record<GuidanceKind | 'event' | 'foe', [string, string, string, string]> = {
  lesson: [PAPER.cream, PAPER.kraftRim, PAPER.teal, '#FFFFFF'],
  opening: [PAPER.cream, PAPER.kraftRim, PAPER.teal, '#FFFFFF'],
  pair: [PAPER.cream, PAPER.kraftRim, PAPER.teal, '#FFFFFF'],
  cheer: ['#F3FAF5', PAPER.teal, PAPER.teal, '#FFFFFF'],
  rescue: ['#EFF7FD', '#4A7CA5', '#285F8E', '#FFFFFF'],
  mistake: ['#FDF3EE', '#C24E1A', '#C24E1A', '#FFFFFF'],
  event: [PAPER.cream, PAPER.kraftRim, '#B4691E', '#FFFFFF'],
  foe: [PAPER.cream, PAPER.kraftRim, PAPER.crimson, '#FFFFFF'],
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

  const body = (
    <>
      <View
        testID="stage-bubble-tail"
        style={[
          st.tail,
          compact && st.tailCompact,
          compact ? TAIL_COMPACT_STYLE[tail] : TAIL_STYLE[tail],
          { backgroundColor: bg, borderColor: edge },
        ]}
      />
      {/* Translucent kraft/cream washi tape pinning roomy speech placards (matching t1_out_04.jpg) */}
      {!compact && (
        <WashiTape
          variant={foeSide ? 'cream' : 'kraft'}
          width={32}
          height={10}
          angle={foeSide ? -28 : 26}
          opacity={0.78}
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

  return (
    <Animated.View style={[st.wrap, animStyle]}>
      {onPress ? (
        <TouchableOpacity
          testID={testID}
          onPress={onPress}
          activeOpacity={0.85}
          style={[st.bubble, compact && st.bubbleCompact, foeSide && st.bubbleRight, { backgroundColor: bg, borderColor: edge }]}
          accessibilityRole="button"
          accessibilityLabel={`${spokenA11y} Tap to dismiss`}
        >
          {body}
        </TouchableOpacity>
      ) : (
        <View
          testID={testID}
          style={[st.bubble, compact && st.bubbleCompact, foeSide && st.bubbleRight, { backgroundColor: bg, borderColor: edge }]}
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
    alignSelf: 'flex-start',
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 5,
    gap: 2,
    overflow: 'visible',
    ...PAPER_SHADOW.sm,
  },
  bubbleCompact: {
    alignSelf: 'flex-start',
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderRadius: 8,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    marginLeft: 4,
    gap: 1,
  },
  bubbleRight: { alignSelf: 'flex-end', marginLeft: 0, marginRight: 4 },
  tail: { position: 'absolute', width: 10, height: 10, transform: [{ rotate: '45deg' }] },
  tailCompact: { width: 7, height: 7 },
  tailLeft: { left: -6, top: 12, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  tailDown: { left: 22, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
  tailRight: { right: -6, top: 12, borderRightWidth: 1.5, borderTopWidth: 1.5 },
  tailDownRight: { right: 26, bottom: -6.5, borderRightWidth: 1.5, borderBottomWidth: 3 },
  tailCompactLeft: { left: -4.5, top: 9, borderLeftWidth: 1.5, borderBottomWidth: 1.5 },
  tailCompactDown: { left: 14, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
  tailCompactRight: { right: -4.5, top: 9, borderRightWidth: 1.5, borderTopWidth: 1.5 },
  tailCompactDownRight: { right: 16, bottom: -5, borderRightWidth: 1.5, borderBottomWidth: 2 },
  tapeTopLeft: { position: 'absolute', top: -5, left: -8, zIndex: 4 },
  tapeTopRight: { position: 'absolute', top: -5, right: -8, zIndex: 4 },
  speakerTab: {
    alignSelf: 'flex-start',
    borderRadius: 5,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    marginTop: -11,
    marginBottom: 1,
    borderWidth: 1,
    borderColor: 'rgba(54, 41, 32, 0.25)',
    ...PAPER_SHADOW.sm,
  },
  speakerTabCompact: {
    marginTop: 0,
    marginBottom: 0.5,
    paddingHorizontal: 4.5,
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
  text: { flexShrink: 1, fontSize: 12.5, lineHeight: 15.5, fontWeight: '800', color: INK },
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

export default StageBubble;
