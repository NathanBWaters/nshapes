/**
 * 300 ms Defeat Freeze-Frame + Fatal-Source Chiaroscuro Highlight (or Tarantino 0.1× bullet-time).
 * Pure one-shot GPU transform/opacity animations, zero infinite loops, cancelAnimation cleanup.
 */
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { FINISHER_SLOWMO_DEFAULT_HOLD_MS, FinisherSlowMoEaseMsStorage, resolveDefeatBulletTimeMs, useFinisherSlowMoHoldMs } from '@/utils/fxSettingsStorage';
import { ACCESSIBLE, EASE, MS, OVERLAP, exitMs, stayDelay, staySequence, stayTiming, viewportShakeScale } from '@/utils/motion';
import { formatRemainingTimeLeft } from '@/utils/timeFormat';
import type { Anchors, AnchorName } from '../fx';
import { fxMs, releaseBulletTime, setBulletTime } from '../fx/clock';
import { SLOWMO_RELEASE_MS, SLOWMO_SKIP_GUARD_MS, SLOWMO_SKIP_HINT_MS } from '../fx/KillCamOverlay';
import type { RunState } from '../types';
import { cancelAll } from './battleShared';

export const DEFEAT_FREEZE_MS = 300;
export const DEFEAT_BULLET_TIME_MS = resolveDefeatBulletTimeMs(FINISHER_SLOWMO_DEFAULT_HOLD_MS);
export const DEFEAT_FREEZE_REDUCED_MS = 180;

const DEFEAT_LETTERBOX_H = 52;
const WEB_TARANTINO_LOSS_GRADE: ViewStyle | undefined =
  Platform.OS === 'web'
    ? ({ backgroundImage: 'radial-gradient(ellipse at center, rgba(36, 12, 12, 0.08) 42%, rgba(16, 8, 8, 0.44) 100%)' } as unknown as ViewStyle)
    : undefined;

export interface FatalSourceInfo { anchor: AnchorName; tag: string; icon: IconName }

/** Purely derives the fatal anchor & crisp 2-word tag from `run.events` and `run.endReason`. */
export const resolveFatalSource = (run: RunState): FatalSourceInfo => {
  for (let i = run.events.length - 1; i >= 0; i--) {
    const e = run.events[i];
    const slot = e.slots && e.slots.length > 0 ? (`slot:${e.slots[0]}` as AnchorName) : null;
    if (e.type === 'bomb' && slot) return { anchor: slot, tag: 'BOMB!', icon: 'lorc/time-bomb' };
    if (e.type === 'trap_sprung' && slot) return { anchor: slot, tag: 'TRAPPED!', icon: 'lorc/wolf-trap' };
    if (e.type === 'foe_strike' || e.type === 'inactivity') return { anchor: 'foe', tag: 'FOE STRIKE!', icon: 'lorc/sword-clash' };
    if (e.type === 'hurt') {
      if (slot) {
        const lower = (e.text ?? '').toLowerCase();
        if (lower.includes('bomb')) return { anchor: slot, tag: 'BOMB!', icon: 'lorc/time-bomb' };
        if (lower.includes('trap') || lower.includes('snare')) return { anchor: slot, tag: 'TRAPPED!', icon: 'lorc/wolf-trap' };
        return { anchor: slot, tag: 'FATAL HIT!', icon: 'lorc/broken-heart' };
      }
      return { anchor: 'foe', tag: 'FOE STRIKE!', icon: 'lorc/sword-clash' };
    }
    if (e.type === 'time_up') return { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' };
    if (e.type === 'moves_out') return { anchor: 'clock', tag: 'NO MOVES!', icon: 'lorc/archery-target' };
  }
  if (run.timeLeft !== null && run.timeLeft <= 0) return { anchor: 'clock', tag: "TIME'S UP!", icon: 'lorc/stopwatch' };
  if (run.movesLeft !== null && run.movesLeft <= 0) return { anchor: 'clock', tag: 'NO MOVES!', icon: 'lorc/archery-target' };
  return { anchor: 'hearts', tag: 'NO HEARTS!', icon: 'lorc/broken-heart' };
};

interface Props {
  active: boolean;
  fatal: FatalSourceInfo | null;
  anchors: Anchors;
  stageSize: { w: number; h: number };
  enabled: boolean;
  reduced?: boolean;
  timeLeft?: number | null;
  durationMs?: number;
  bulletTime?: boolean;
  onComplete?: () => void;
}

const DefeatFreezeOverlay: React.FC<Props> = ({
  active, fatal, anchors, stageSize, enabled, reduced = false, timeLeft, durationMs: durationOverrideMs, bulletTime = false, onComplete,
}) => {
  const sysReduced = useReducedMotion();
  const configuredWinHoldMs = useFinisherSlowMoHoldMs();
  const isQuiet = !enabled || reduced || sysReduced;
  const isTarantinoLoss = bulletTime && !isQuiet;
  const durationMs = isQuiet
    ? DEFEAT_FREEZE_REDUCED_MS
    : (durationOverrideMs ?? (bulletTime ? resolveDefeatBulletTimeMs(configuredWinHoldMs) : DEFEAT_FREEZE_MS));

  const [canSkip, setCanSkip] = useState(false);
  const [showSkipHint, setShowSkipHint] = useState(false);
  const completedRef = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;
  const timersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const backdropOp = useSharedValue(0);
  const barIn = useSharedValue(0);
  const slashScale = useSharedValue(0);
  const slashOp = useSharedValue(0);
  const ringScale = useSharedValue(isQuiet ? 1 : 1.35);
  const ringOp = useSharedValue(0);
  const tagOp = useSharedValue(0);
  const tagY = useSharedValue(isQuiet ? 0 : 8);
  const skipHintOp = useSharedValue(0);

  const fatalAnchor = fatal?.anchor;
  const fatalTag = fatal?.tag;
  const fatalIcon = fatal?.icon;

  const clearTimers = useCallback(() => {
    timersRef.current.forEach(clearTimeout);
    timersRef.current = [];
  }, []);

  const finishNow = useCallback(() => {
    if (completedRef.current) return;
    completedRef.current = true;
    clearTimers();
    if (isTarantinoLoss) setBulletTime(false);
    setCanSkip(false);
    setShowSkipHint(false);
    onCompleteRef.current?.();
  }, [clearTimers, isTarantinoLoss]);

  useEffect(() => {
    if (!active || !fatalAnchor) {
      clearTimers();
      if (isTarantinoLoss) setBulletTime(false);
      completedRef.current = false;
      setCanSkip(false);
      setShowSkipHint(false);
      cancelAll(backdropOp, barIn, slashScale, slashOp, ringScale, ringOp, tagOp, tagY, skipHintOp);
      backdropOp.value = 0; barIn.value = 0; slashOp.value = 0; slashScale.value = 0; ringOp.value = 0; tagOp.value = 0; skipHintOp.value = 0;
      ringScale.value = isQuiet ? 1 : 1.35;
      tagY.value = isQuiet ? 0 : 8;
      return;
    }

    completedRef.current = false;
    setCanSkip(false);
    setShowSkipHint(false);
    skipHintOp.value = 0;
    if (isTarantinoLoss) setBulletTime(true, FinisherSlowMoEaseMsStorage.get());

    const totalMs = fxMs(durationMs);
    const stayHoldFade = (inMs: number, outMs: number, delayStartMs = 0) => {
      const enterDur = fxMs(inMs);
      const exitDur = fxMs(outMs);
      const holdDur = Math.max(24, totalMs - fxMs(delayStartMs) - enterDur - exitDur);
      const seq = staySequence(
        stayTiming(1, { duration: enterDur, easing: EASE.ui }),
        stayDelay(holdDur, stayTiming(0, { duration: exitDur, easing: EASE.exitSoft })),
      );
      return delayStartMs > 0 ? stayDelay(fxMs(delayStartMs), seq) : seq;
    };

    if (isQuiet) {
      const qOut = Math.min(exitMs(ACCESSIBLE.fadeMs), Math.round(DEFEAT_FREEZE_REDUCED_MS * 0.35));
      backdropOp.value = stayHoldFade(64, qOut);
      ringOp.value = stayHoldFade(48, qOut);
      tagOp.value = stayHoldFade(48, qOut);
      ringScale.value = 1; tagY.value = 0; barIn.value = 0; slashOp.value = 0;
    } else {
      ringScale.value = 1.35;
      ringScale.value = withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.enterSoft });
      tagY.value = 8;
      tagY.value = withDelay(fxMs(OVERLAP.primaryMs), withTiming(0, { duration: fxMs(MS.feedback), easing: EASE.enterSoft }));
      if (isTarantinoLoss) {
        const outMs = exitMs(MS.quick);
        backdropOp.value = stayHoldFade(64, outMs);
        ringOp.value = stayHoldFade(48, outMs);
        tagOp.value = stayHoldFade(64, outMs, OVERLAP.primaryMs);
        barIn.value = withSequence(
          withTiming(1, { duration: fxMs(MS.move), easing: EASE.enterSoft }),
          withDelay(Math.max(80, totalMs - fxMs(MS.move) - fxMs(outMs)), withTiming(0, { duration: fxMs(outMs), easing: EASE.exitSoft })),
        );
        slashScale.value = 0.08;
        slashScale.value = withTiming(1, { duration: fxMs(MS.feedback), easing: EASE.enter });
        slashOp.value = withSequence(
          withTiming(1, { duration: fxMs(44), easing: EASE.ui }),
          withDelay(fxMs(200), withTiming(0, { duration: fxMs(exitMs(MS.feedback)), easing: EASE.exitSoft })),
        );
        timersRef.current.push(
          setTimeout(() => setCanSkip(true), fxMs(SLOWMO_SKIP_GUARD_MS)),
          setTimeout(() => {
            setShowSkipHint(true);
            skipHintOp.value = stayTiming(1, { duration: fxMs(MS.quick), easing: EASE.ui });
          }, fxMs(SLOWMO_SKIP_HINT_MS)),
        );
      } else {
        const stdOut = exitMs(MS.feedback);
        backdropOp.value = stayHoldFade(64, stdOut);
        ringOp.value = stayHoldFade(48, stdOut);
        tagOp.value = stayHoldFade(64, stdOut, OVERLAP.primaryMs);
      }
    }

    if (isTarantinoLoss) {
      const relMs = Math.min(fxMs(SLOWMO_RELEASE_MS), totalMs * 0.5);
      timersRef.current.push(setTimeout(() => releaseBulletTime(relMs), totalMs - relMs));
    }
    timersRef.current.push(setTimeout(finishNow, totalMs));
    return () => {
      clearTimers();
      if (isTarantinoLoss) setBulletTime(false);
      cancelAll(backdropOp, barIn, slashScale, slashOp, ringScale, ringOp, tagOp, tagY, skipHintOp);
    };
  }, [active, fatalAnchor, fatalTag, fatalIcon, isQuiet, isTarantinoLoss, durationMs, backdropOp, barIn, slashScale, slashOp, ringScale, ringOp, tagOp, tagY, skipHintOp, clearTimers, finishNow]);

  useKeyboardNav({
    enabled: Boolean(active && isTarantinoLoss && canSkip),
    priority: KEY_PRIORITY.OVERLAY,
    onConfirm: finishNow,
    onCancel: finishNow,
  });

  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdropOp.value }));
  const topBarStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, barIn.value * 4), transform: [{ translateY: -(1 - barIn.value) * (DEFEAT_LETTERBOX_H + 4) }] }));
  const botBarStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, barIn.value * 4), transform: [{ translateY: (1 - barIn.value) * (DEFEAT_LETTERBOX_H + 4) }] }));
  const slashStyle = useAnimatedStyle(() => ({ opacity: slashOp.value, transform: [{ rotate: '16deg' }, { scaleX: slashScale.value }] }));
  const ringStyle = useAnimatedStyle(() => ({ opacity: ringOp.value, transform: [{ scale: ringScale.value }] }));
  const tagStyle = useAnimatedStyle(() => ({ opacity: tagOp.value, transform: [{ translateY: tagY.value }] }));
  const skipHintStyle = useAnimatedStyle(() => ({ opacity: skipHintOp.value }));

  if (!active || !fatal) return null;

  const rect = anchors.rect(fatal.anchor);
  const w = stageSize.w > 0 ? stageSize.w : 375;
  const h = stageSize.h > 0 ? stageSize.h : 720;
  let cx = w * 0.5;
  let cy = h * 0.42;
  let ringSize = 84;
  if (rect) {
    cx = rect.x + rect.w / 2;
    cy = rect.y + rect.h / 2;
    ringSize = Math.max(58, Math.min(132, Math.max(rect.w, rect.h) + 18));
  } else if (fatal.anchor === 'foe') { cx = w * 0.78; cy = Math.min(130, h * 0.18); }
  else if (fatal.anchor === 'clock') { cx = w * 0.25; cy = Math.min(165, h * 0.24); }
  else if (fatal.anchor === 'hearts') { cx = w * 0.2; cy = Math.min(145, h * 0.2); }

  const tagTop = cy + ringSize / 2 + 8 > h - 42 ? Math.max(12, cy - ringSize / 2 - 34) : cy + ringSize / 2 + 6;
  const slashLen = Math.round(230 * viewportShakeScale(w));
  const slashCoreLen = Math.round(196 * viewportShakeScale(w));
  const skippable = isTarantinoLoss && canSkip;

  return (
    <Pressable
      testID="defeat-freeze-overlay"
      pointerEvents={skippable ? 'auto' : 'none'}
      onPress={skippable ? finishNow : undefined}
      accessibilityRole={skippable ? 'button' : undefined}
      accessibilityLabel={skippable ? 'Tap to continue to defeat summary' : undefined}
      style={st.root}
    >
      <Animated.View style={[st.spotlight, isTarantinoLoss && st.spotlightTarantino, isTarantinoLoss && WEB_TARANTINO_LOSS_GRADE, backdropStyle]} />

      {isTarantinoLoss && (
        <>
          <Animated.View testID="defeat-freeze-letterbox-top" style={[st.letterbox, st.letterboxTop, topBarStyle]} />
          <Animated.View testID="defeat-freeze-letterbox-bottom" style={[st.letterbox, st.letterboxBottom, botBarStyle]} />
          <Animated.View testID="defeat-freeze-slash" pointerEvents="none" style={[st.slashWrap, { width: slashLen, left: cx - slashLen / 2, top: cy - 4 }, slashStyle]}>
            <View style={[st.slashOuter, { width: slashLen }]}>
              <View style={[st.slashCore, { width: slashCoreLen }]} />
            </View>
          </Animated.View>
        </>
      )}

      <Animated.View testID="defeat-freeze-ring" style={[st.ringOuter, { width: ringSize, height: ringSize, borderRadius: ringSize / 2, left: cx - ringSize / 2, top: cy - ringSize / 2 }, ringStyle]}>
        <View style={[st.ringInner, { borderRadius: ringSize / 2 }]} />
      </Animated.View>

      <Animated.View testID="defeat-freeze-tag" style={[st.tagWrap, { top: tagTop }, tagStyle]}>
        <View style={st.tagPill}>
          <Icon name={fatal.icon} size={14} color={COLORS.canvasWhite} noShadow />
          <Text style={st.tagText} numberOfLines={1}>{fatal.tag}</Text>
        </View>
        {typeof timeLeft === 'number' && (
          <View testID="defeat-freeze-time-left" style={st.timeSubPill}>
            <Text style={st.timeSubText}>{timeLeft <= 0 ? '0:00 left' : formatRemainingTimeLeft(timeLeft)}</Text>
          </View>
        )}
      </Animated.View>

      {skippable && showSkipHint && (
        <Animated.View testID="defeat-freeze-skip-hint" pointerEvents="none" style={[st.skipHint, skipHintStyle]}>
          <Text style={st.skipHintText}>Tap to continue</Text>
        </Animated.View>
      )}
    </Pressable>
  );
};

const st = StyleSheet.create({
  root: { ...StyleSheet.absoluteFillObject, zIndex: 470, overflow: 'hidden' },
  spotlight: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(34, 24, 18, 0.56)' },
  spotlightTarantino: { backgroundColor: Platform.OS === 'web' ? 'rgba(42, 14, 14, 0.26)' : 'rgba(36, 12, 12, 0.46)', borderWidth: 6, borderColor: 'rgba(201, 59, 54, 0.42)' },
  letterbox: { position: 'absolute', left: 0, right: 0, height: DEFEAT_LETTERBOX_H, backgroundColor: '#241A15' },
  letterboxTop: { top: 0, borderBottomWidth: 2.5, borderBottomColor: PAPER.crimson },
  letterboxBottom: { bottom: 0, borderTopWidth: 2.5, borderTopColor: PAPER.crimson },
  slashWrap: { position: 'absolute', width: 230, height: 8, alignItems: 'center', justifyContent: 'center' },
  slashOuter: { width: 230, height: 7.5, borderRadius: 999, backgroundColor: PAPER.crimson, borderWidth: 1.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  slashCore: { width: 196, height: 2.5, borderRadius: 999, backgroundColor: PAPER.goldLight },
  skipHint: { position: 'absolute', right: 14, bottom: DEFEAT_LETTERBOX_H + 10, backgroundColor: PAPER.walnut, borderWidth: 1.5, borderColor: PAPER.kraftDark, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, ...PAPER_SHADOW.sm },
  skipHintText: { fontSize: 11, fontWeight: '800', color: PAPER.cream, letterSpacing: 0.4 },
  ringOuter: { position: 'absolute', borderWidth: 4, borderColor: PAPER.stickerWhite, padding: 2, alignItems: 'center', justifyContent: 'center', ...PAPER_SHADOW.md },
  ringInner: { width: '100%', height: '100%', borderWidth: 3.5, borderColor: PAPER.crimson, backgroundColor: 'rgba(201, 59, 54, 0.16)' },
  tagWrap: { position: 'absolute', left: 16, right: 16, alignItems: 'center' },
  tagPill: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PAPER.crimson, borderWidth: 2.5, borderBottomWidth: 3.5, borderColor: PAPER.stickerWhite, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 5, ...PAPER_SHADOW.md },
  tagText: { flexShrink: 1, fontFamily: DISPLAY_FONT, color: '#FFFDF7', fontSize: 13.5, fontWeight: '900', letterSpacing: 1.4, textTransform: 'uppercase' },
  timeSubPill: { marginTop: 4, backgroundColor: PAPER.walnut, borderWidth: 1.5, borderColor: PAPER.goldLight, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 2 },
  timeSubText: { color: PAPER.goldLight, fontSize: 11, fontWeight: '900', fontVariant: ['tabular-nums'] },
});

export default DefeatFreezeOverlay;
