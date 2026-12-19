/** Shared UI & Reanimated helpers for Adventure battle results, damage story, replay, and defeat chrome. */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, type SharedValue, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { PaperSurface } from '@/components/papercraft';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { copyToClipboard } from '@/utils/clipboard';
import { PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { EASE, MS, reducedFadeMs, stayTiming } from '@/utils/motion';
import { INK } from './ui';

/** Cancel a batch of Reanimated shared values cleanly (host-thread effect cleanup). */
export const cancelAll = (...vals: SharedValue<number>[]): void => {
  for (const v of vals) cancelAnimation(v);
};

/** Subtle GPU enter transition (`EASE.ui`, `MS.feedback`) for dropdowns and replay move swaps. */
export const BattleReveal: React.FC<{
  children: React.ReactNode;
  revealKey?: string | number | null;
  translateY?: number;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ children, revealKey, translateY = 6, style, testID }) => {
  const reduced = useReducedMotion();
  const o = useSharedValue(SCREEN_INSTANT ? 1 : 0);
  const y = useSharedValue(SCREEN_INSTANT || reduced ? 0 : translateY);

  useEffect(() => {
    if (SCREEN_INSTANT) { o.value = 1; y.value = 0; return; }
    cancelAll(o, y);
    o.value = 0;
    o.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    if (reduced) {
      y.value = 0;
    } else {
      y.value = translateY;
      y.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
    }
    return () => cancelAll(o, y);
  }, [revealKey, reduced, translateY, o, y]);

  const anim = useAnimatedStyle(() => ({ opacity: o.value, transform: [{ translateY: y.value }] }));
  return <Animated.View testID={testID} style={[style, anim]}>{children}</Animated.View>;
};

/** Clipboard copy helper with 1.5s flashed state and leak-proof timer/mount cleanup. */
export function useCopyFlash<K = boolean>(resetMs = 1500, active = true) {
  const [copied, setCopied] = useState<K | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);
  const activeRef = useRef(active);
  activeRef.current = active;

  const clear = useCallback(() => {
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
    setCopied(null);
  }, []);

  useEffect(() => () => {
    mountedRef.current = false;
    if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  useEffect(() => { if (!active) clear(); }, [active, clear]);

  const copy = useCallback(async (text: string, key: K = true as unknown as K): Promise<boolean> => {
    if (!(await copyToClipboard(text))) return false;
    if (!mountedRef.current || !activeRef.current) return false;
    setCopied(key);
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (mountedRef.current) setCopied(null);
    }, resetMs);
    return true;
  }, [resetMs]);

  return { copied, copy, clear };
}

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
