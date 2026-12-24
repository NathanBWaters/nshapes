/** Shared UI & Reanimated helpers for the damage story and the defeat screen. */
import React,{ useEffect } from 'react';
import { StyleSheet,Text,View,type StyleProp,type ViewStyle } from 'react-native';
import Animated,{ cancelAnimation,type SharedValue,useAnimatedStyle,useSharedValue,withTiming } from 'react-native-reanimated';
import { PaperSurface } from '@/components/papercraft';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER,PAPER_SHADOW,RADIUS } from '@/utils/colors';
import { EASE,MS } from '@/utils/motion';
import { INK } from '@/components/ui';

/** Cancel a batch of Reanimated shared values cleanly (host-thread effect cleanup). */
export const cancelAll = (...vals: SharedValue<number>[]): void => {
  for (const v of vals) cancelAnimation(v);
};

/** Standard cream stitched module surface shared across FightReplay and BattleDamageStory. */
export const CreamPanel: React.FC<{
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  borderColor?: string;
  stitched?: boolean;
  elevation?: 'none' | 'sm' | 'md';
  testID?: string;
}> = ({ children, style, contentStyle, borderColor = '#D4C3A8', stitched = true, elevation = 'sm', testID }) => (
  <PaperSurface
    tone="cream"
    stitched={stitched}
    stitchInset={4}
    radius={RADIUS.module}
    elevation={elevation}
    borderColor={borderColor}
    style={style}
    contentStyle={contentStyle}
    testID={testID}
  >
    {children}
  </PaperSurface>
);

/** Reusable GPU-rotated expand caret pill (`0deg` → `180deg`) for collapsible breakdown rows. */
export const ExpandCaret: React.FC<{ open: boolean; size?: 'sm' | 'md' }> = ({ open, size = 'md' }) => {
  const reduced = useReducedMotion();
  const rot = useSharedValue(open ? 180 : 0);

  useEffect(() => {
    cancelAnimation(rot);
    const target = open ? 180 : 0;
    if (SCREEN_INSTANT || reduced) {
      rot.value = target;
      return;
    }
    rot.value = withTiming(target, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(rot);
  }, [open, reduced, rot]);

  const glyphStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rot.value}deg` }],
  }));

  return (
    <View style={[bs.caret, size === 'sm' && bs.caretSm, open && bs.caretOpen]}>
      <Animated.View style={glyphStyle}>
        <Text style={[bs.caretText, size === 'sm' && bs.caretTextSm, open && bs.caretTextOpen]}>▼</Text>
      </Animated.View>
    </View>
  );
};

export const bs = StyleSheet.create({
  center: { alignItems: 'center', justifyContent: 'center' },
  flex1: { flex: 1, minWidth: 0 },
  rowCenter: { flexDirection: 'row', alignItems: 'center' },
  dashedBox: { backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.kraftRim, padding: 9, gap: 4 },
  caret: { width: 22, height: 22, borderRadius: 6, backgroundColor: PAPER.creamMuted, borderWidth: 1, borderColor: '#D4C3A8', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  caretSm: { width: 19, height: 19, borderRadius: 5 },
  caretOpen: { backgroundColor: PAPER.walnut, borderColor: PAPER.ink },
  caretText: { fontSize: 9, fontWeight: '900', color: INK, opacity: 0.78 },
  caretTextSm: { fontSize: 8.5, opacity: 0.75 },
  caretTextOpen: { color: PAPER.cream, opacity: 1 },
  creamBtn: { borderRadius: 8, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, borderBottomColor: PAPER.kraftDark, backgroundColor: PAPER.cream, ...PAPER_SHADOW.sm },
});
