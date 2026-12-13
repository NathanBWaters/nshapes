/**
 * Papercraft companion speech note (`CompanionBubble`) and zero-frame-loop GPU-only
 * breathing wrapper (`LivingBreath`) for living Fighter portraits.
 */
import React, { useEffect, useRef } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { NB3_ASSETS, NB3_SLICES, NineSlicePlate, PaperSurface, WashiTape, type PaperSurfaceTone } from '@/components/papercraft';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import {
  EASE, IDLE_LOOP, MS, OVERLAP, SPRING, STAGGER, STAYS, reducedMs, seedFromKey, staggerDelay,
} from '@/utils/motion';
import type { CharacterName } from '@/types';
import type { TraitCheckPill } from '../coach';
import { cancelAll } from './storybookChrome';
import { INK } from './ui';

type CompanionMood = React.ComponentProps<typeof FighterAvatar>['mood'];
type BubbleTone = 'warm' | 'warn' | 'cheer' | 'dark';

const TONE_THEME: Record<BubbleTone, { bg: string; surface: PaperSurfaceTone; border: string; bottom: string }> = {
  warm: { bg: PAPER.cream, surface: 'cream', border: '#CEBC9D', bottom: '#B59B76' },
  warn: { bg: PAPER.roseBanner, surface: 'rose', border: PAPER.terracotta, bottom: '#B44F1E' },
  cheer: { bg: PAPER.sageHeader, surface: 'sage', border: PAPER.teal, bottom: PAPER.tealDark },
  dark: { bg: PAPER.navy, surface: 'navy', border: 'rgba(242, 199, 68, 0.55)', bottom: '#141E28' },
};

/** Zero-frame-loop GPU-only breathing wrapper anchored at foot contact (`size * 0.35`). */
export const LivingBreath: React.FC<{
  children: React.ReactNode;
  seedKey: string;
  size: number;
  active?: boolean;
  amplitude?: number;
  style?: StyleProp<ViewStyle>;
}> = ({ children, seedKey, size, active = true, amplitude = 0.032, style }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const breath = useSharedValue(0);
  const running = active && appActive && !reducedMotion;

  useEffect(() => {
    if (!running) { cancelAnimation(breath); breath.value = 0; return; }
    const seed = seedFromKey(seedKey);
    const periodMs = Math.round(IDLE_LOOP.primePeriodsMs[0] * (0.76 + (seed % 5) * 0.11));
    const halfMs = Math.max(MS.hero, Math.round(periodMs / 2));
    const startPhase = -0.35 + ((seed >>> 8) % 120) / 100;
    const goingUp = ((seed >>> 16) & 1) === 0;
    const firstTarget = goingUp ? 1 : -0.5;
    const firstLegMs = Math.max(MS.feedback, Math.round((Math.abs(firstTarget - startPhase) / 1.5) * halfMs));

    breath.value = startPhase;
    breath.value = withSequence(
      withTiming(firstTarget, { duration: firstLegMs, easing: EASE.drift }),
      withRepeat(withSequence(
        withTiming(goingUp ? -0.5 : 1, { duration: halfMs, easing: EASE.drift }),
        withTiming(firstTarget, { duration: halfMs, easing: EASE.drift })
      ), -1)
    );
    return () => cancelAnimation(breath);
  }, [running, seedKey, breath]);

  const footAnchorY = size * 0.35;
  const clampedAmp = Math.min(IDLE_LOOP.creatureBreathMax, Math.max(0.01, amplitude));
  const chestLiftPx = Math.min(2.2, size * 0.032);

  const animStyle = useAnimatedStyle(() => {
    const b = breath.value;
    const scaleY = 1 + b * clampedAmp;
    return {
      transform: [
        { translateY: footAnchorY - b * chestLiftPx },
        { scaleX: Math.pow(1 / scaleY, 0.85) },
        { scaleY },
        { translateY: -footAnchorY },
      ],
    };
  });

  const webContain = Platform.OS === 'web' ? ({ contain: 'layout style' } as ViewStyle) : undefined;
  const webWillChange = Platform.OS === 'web' ? ({ willChange: 'transform' } as ViewStyle) : undefined;
  return (
    <View style={[webContain, style]}>
      <Animated.View style={[webWillChange, animStyle]}>{children}</Animated.View>
    </View>
  );
};

const StaggeredTraitPill: React.FC<{ pill: TraitCheckPill; index: number; total: number; reduced: boolean }> = ({
  pill, index, total, reduced,
}) => {
  const pass = pill.status === 'pass';
  const fail = pill.status === 'fail';
  const delay = staggerDelay(index, total, STAGGER.card);
  const o = useSharedValue(reduced ? 1 : 0);
  const s = useSharedValue(reduced ? 1 : 0.9);

  useEffect(() => {
    if (reduced) { o.value = 1; s.value = 1; return; }
    o.value = withDelay(delay, withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }), STAYS.reduceMotion);
    s.value = withDelay(delay, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
    return () => cancelAll(o, s);
  }, [delay, reduced, o, s]);

  const pillStyle = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ scale: s.value }] }));
  return (
    <Animated.View testID={`coach-trait-${pill.attr}`} style={[st.pill, pass ? st.pillPass : fail ? st.pillFail : st.pillHint, pillStyle]}>
      <Text style={[st.pillText, pass ? st.pillTextPass : fail ? st.pillTextFail : st.pillTextHint]}>
        {pass ? '✓' : fail ? '✗' : '→'} {pill.label}
      </Text>
    </Animated.View>
  );
};

interface Props {
  character: CharacterName;
  text: string;
  title?: string;
  badge?: string;
  mood?: CompanionMood;
  tone?: BubbleTone;
  pills?: TraitCheckPill[];
  avatarSize?: number;
  animate?: boolean;
  nb3Note?: boolean;
  onPress?: () => void;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const CompanionBubble: React.FC<Props> = ({
  character, text, title, badge, mood = 'curious', tone = 'warm', pills,
  avatarSize = 38, animate = true, nb3Note = false, onPress, testID, style,
}) => {
  const reducedMotion = useReducedMotion();
  const isDark = tone === 'dark';
  const theme = TONE_THEME[tone];

  const bubbleO = useSharedValue(0);
  const bubbleS = useSharedValue(reducedMotion ? 1 : 0.93);
  const bubbleX = useSharedValue(reducedMotion ? 0 : -6);
  const nodY = useSharedValue(0);
  const textO = useSharedValue(1);
  const textY = useSharedValue(0);
  const prevMessageKey = useRef(`${character}|${title ?? ''}|${text}`);

  useEffect(() => {
    if (reducedMotion) {
      bubbleS.value = 1;
      bubbleX.value = 0;
      bubbleO.value = withTiming(1, { duration: reducedMs(MS.quick), easing: EASE.ui, ...STAYS });
    } else {
      bubbleO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      bubbleS.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
      bubbleX.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
    }
    return () => cancelAll(bubbleO, bubbleS, bubbleX);
  }, [reducedMotion, bubbleO, bubbleS, bubbleX]);

  useEffect(() => {
    const key = `${character}|${title ?? ''}|${text}`;
    if (key === prevMessageKey.current) return;
    prevMessageKey.current = key;
    if (reducedMotion) {
      textY.value = 0;
      textO.value = 0;
      textO.value = withTiming(1, { duration: reducedMs(MS.feedback), easing: EASE.ui, ...STAYS });
      return () => cancelAnimation(textO);
    }
    textO.value = 0;
    textY.value = 4;
    textO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
    textY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
    nodY.value = withDelay(
      OVERLAP.primaryMs,
      withSequence(withTiming(-3, { duration: OVERLAP.secondaryMs, easing: EASE.enter }), withSpring(0, SPRING.snappy))
    );
    return () => cancelAll(textO, textY, nodY);
  }, [character, title, text, reducedMotion, textO, textY, nodY]);

  const bubbleAnimStyle = useAnimatedStyle(() => ({
    opacity: bubbleO.value,
    transform: [{ translateX: bubbleX.value }, { scale: bubbleS.value }],
  }));
  const nodAnimStyle = useAnimatedStyle(() => ({ transform: [{ translateY: nodY.value }] }));
  const textAnimStyle = useAnimatedStyle(() => ({ opacity: textO.value, transform: [{ translateY: textY.value }] }));

  const useNb3Note = nb3Note && tone === 'warm';
  const noteInnerContent = (
    <>
      <View style={st.speakerRow}>
        <Text style={[st.speaker, isDark && { color: PAPER.goldLight }]} numberOfLines={1}>{character}</Text>
        {badge ? (
          <View style={[st.badgePill, isDark && { backgroundColor: 'rgba(242,199,68,0.2)', borderColor: PAPER.gold }]}>
            <Text style={[st.badgeText, isDark && { color: PAPER.goldLight }]}>{badge}</Text>
          </View>
        ) : null}
      </View>
      <Animated.View style={[st.bodySlot, textAnimStyle]}>
        {title ? <Text style={[st.title, isDark && { color: PAPER.cream }]}>{title}</Text> : null}
        <Text style={[st.text, isDark && { color: PAPER.creamDeep }]}>{text}</Text>
      </Animated.View>
      {pills && pills.length > 0 && (
        <View style={st.pillsRow} testID="coach-trait-pills">
          {pills.map((pill, idx) => (
            <StaggeredTraitPill key={pill.attr} pill={pill} index={idx} total={pills.length} reduced={reducedMotion} />
          ))}
        </View>
      )}
    </>
  );

  const content = (
    <>
      <Animated.View style={[st.avatarWrap, nodAnimStyle]}>
        <FighterAvatar
          character={character} size={Math.max(58, avatarSize + 14)} mood={mood} animate={animate}
          lightweight framed={false} paperCutout showStandeeBase={false}
        />
      </Animated.View>

      <Animated.View
        style={[
          st.bubble,
          useNb3Note ? st.bubbleNb3 : [PAPER_SHADOW.md, { backgroundColor: theme.bg, borderColor: theme.border, borderBottomColor: theme.bottom }],
          bubbleAnimStyle,
        ]}
      >
        {useNb3Note ? (
          <>
            <NineSlicePlate
              source={NB3_ASSETS.mapCoachNote} slice={NB3_SLICES.mapCoachNote.slice}
              edgeWidth={NB3_SLICES.mapCoachNote.edgeWidth} style={st.nb3NotePlate}
            />
            <View style={st.nb3NoteContent}>{noteInnerContent}</View>
          </>
        ) : (
          <>
            <View pointerEvents="none" style={[st.tail, { backgroundColor: theme.bg, borderColor: theme.border }]} />
            <WashiTape variant={isDark ? 'gold' : 'cream'} angle={40} width={42} height={12} opacity={isDark ? 0.66 : 0.84} style={st.cornerTapeTop} />
            <WashiTape variant={isDark ? 'gold' : 'cream'} angle={-42} width={36} height={11} opacity={isDark ? 0.6 : 0.78} style={st.cornerTapeBottom} />
            <PaperSurface tone={theme.surface} foldCrease={!isDark} elevation="none" radius={10.5} borderWidth={0} style={st.paperSurfaceOuter} contentStyle={st.paperSurfaceContent}>
              {noteInnerContent}
            </PaperSurface>
          </>
        )}
      </Animated.View>
    </>
  );

  return onPress ? (
    <TouchableOpacity testID={testID} onPress={onPress} activeOpacity={0.85} style={[st.row, style]}>{content}</TouchableOpacity>
  ) : (
    <View testID={testID} style={[st.row, style]}>{content}</View>
  );
};

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', width: '100%', maxWidth: '100%', flexShrink: 1, minWidth: 0, gap: 8 },
  avatarWrap: { alignSelf: 'center', flexShrink: 0, marginVertical: -4, zIndex: 3 },
  bubble: { flex: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%', borderWidth: 1.4, borderBottomWidth: 3, borderRadius: 12, position: 'relative' },
  bubbleNb3: { borderWidth: 0, borderBottomWidth: 0, backgroundColor: 'transparent' },
  nb3NotePlate: { top: -4, bottom: -6, left: -10, right: -6, zIndex: 0 },
  nb3NoteContent: { paddingLeft: 18, paddingRight: 20, paddingTop: 8, paddingBottom: 10, gap: 2, zIndex: 2 },
  paperSurfaceOuter: { width: '100%' },
  paperSurfaceContent: { paddingLeft: 11, paddingRight: 13, paddingVertical: 6, gap: 2 },
  tail: { position: 'absolute', left: -6.5, top: 20, width: 12, height: 12, borderLeftWidth: 1.4, borderBottomWidth: 1.4, transform: [{ rotate: '45deg' }] },
  cornerTapeTop: { position: 'absolute', top: -4, right: -12, zIndex: 8 },
  cornerTapeBottom: { position: 'absolute', bottom: -4, right: -10, zIndex: 8 },
  speakerRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', minWidth: 0, gap: 6, zIndex: 2 },
  speaker: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.85, textTransform: 'uppercase', color: '#BF621D' },
  badgePill: { flexShrink: 1, maxWidth: '100%', backgroundColor: PAPER.gold, borderRadius: 999, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1 },
  badgeText: { flexShrink: 1, fontSize: 9, fontWeight: '900', letterSpacing: 0.6, color: INK, textTransform: 'uppercase' },
  bodySlot: { zIndex: 2, minWidth: 0 },
  title: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: INK },
  text: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.7, fontWeight: '700', letterSpacing: -0.1, color: INK, lineHeight: 15.5 },
  pillsRow: { flexDirection: 'row', flexWrap: 'wrap', minWidth: 0, gap: 5, marginTop: 3, zIndex: 2 },
  pill: { flexShrink: 1, maxWidth: '100%', borderRadius: 999, borderWidth: 1.5, paddingHorizontal: 7, paddingVertical: 2 },
  pillPass: { backgroundColor: '#D4F0E5', borderColor: PAPER.teal },
  pillFail: { backgroundColor: '#FCE0DE', borderColor: PAPER.crimson },
  pillHint: { backgroundColor: '#FBF0C9', borderColor: PAPER.goldEdge },
  pillText: { flexShrink: 1, fontSize: 11, fontWeight: '900' },
  pillTextPass: { color: PAPER.tealDark },
  pillTextFail: { color: PAPER.crimsonDark },
  pillTextHint: { color: '#805212' },
});

export default CompanionBubble;
