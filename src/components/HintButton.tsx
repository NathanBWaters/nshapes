/**
 * Shared Hint trigger button for Adventure Mode, Starfall Summit, and Free Play.
 */
import React, { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type Insets } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withTiming } from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, SCALE, STAGGER, exitMs, stayDelay, stayTiming } from '@/utils/motion';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import Icon from './Icon';

export const DEFAULT_HINT_COOLDOWN_MS = 8000;
const INK = COLORS.slateCharcoal;
const HINT_INSTANT = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface HintButtonProps {
  hints: number; disabled: boolean; cooldownMs: number; cooldownTotalMs?: number;
  activeHideLabel?: boolean; variant?: 'adventure' | 'freeplay'; animated?: boolean;
  /** Steady golden ring + floating callout when player is stuck during a drought (never pulses/strobes). */
  droughtCallout?: boolean;
  droughtLabel?: string;
  hitSlop?: Insets; onPress: () => void; testID: string; cooldownTestID?: string; accessibilityLabel?: string;
}

const HintButton: React.FC<HintButtonProps> = ({
  hints, disabled, cooldownMs, cooldownTotalMs = DEFAULT_HINT_COOLDOWN_MS, activeHideLabel = false,
  variant = 'adventure', animated = true, droughtCallout = false, droughtLabel = 'Stuck?',
  hitSlop, onPress, testID, cooldownTestID, accessibilityLabel,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const motionOn = animated && !reducedMotion;
  const cooldownSec = cooldownMs > 0 ? Math.ceil(cooldownMs / 1000) : 0;
  const showCooldown = !activeHideLabel && cooldownSec > 0 && hints > 0;
  const isReady = !disabled && !activeHideLabel;
  const showDroughtCallout = Boolean(droughtCallout && isReady && !showCooldown && hints > 0);
  const isFreePlay = variant === 'freeplay';
  const ratio = showCooldown && cooldownTotalMs > 0 ? Math.max(0, Math.min(1, cooldownMs / cooldownTotalMs)) : 0;

  const [cooldownRendered, setCooldownRendered] = useState(showCooldown);
  const lastCooldownSecRef = useRef(cooldownSec);
  if (cooldownSec > 0) lastCooldownSecRef.current = cooldownSec;
  const badgeExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [droughtRendered, setDroughtRendered] = useState(showDroughtCallout);
  const droughtExitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const btnScale = useSharedValue(1);
  const pressScale = useSharedValue(1);
  const pressY = useSharedValue(0);
  const pressOp = useSharedValue(1);
  const badgeScale = useSharedValue(showCooldown ? 1 : 0.72);
  const badgeOp = useSharedValue(showCooldown ? 1 : 0);
  const droughtOp = useSharedValue(showDroughtCallout ? 1 : 0);
  const droughtY = useSharedValue(showDroughtCallout || !motionOn ? 0 : -4);
  const veilScaleX = useSharedValue(ratio);
  const prevCooldownRef = useRef(showCooldown);
  const prevReadyRef = useRef(isReady);

  useEffect(() => () => {
    if (badgeExitTimerRef.current) { clearTimeout(badgeExitTimerRef.current); badgeExitTimerRef.current = null; }
    if (droughtExitTimerRef.current) { clearTimeout(droughtExitTimerRef.current); droughtExitTimerRef.current = null; }
    cancelAnimation(pressScale);
    cancelAnimation(pressY);
    cancelAnimation(pressOp);
    cancelAnimation(droughtOp);
    cancelAnimation(droughtY);
  }, [pressScale, pressY, pressOp, droughtOp, droughtY]);

  useEffect(() => {
    const wasCooling = prevCooldownRef.current;
    const wasReady = prevReadyRef.current;
    prevCooldownRef.current = showCooldown;
    prevReadyRef.current = isReady;
    if (!motionOn) { cancelAnimation(btnScale); btnScale.value = 1; return; }
    if (showCooldown && !wasCooling) {
      cancelAnimation(btnScale);
      btnScale.value = SCALE.press;
      btnScale.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
      return () => cancelAnimation(btnScale);
    }
    if (wasCooling && !showCooldown && isReady && !wasReady) {
      cancelAnimation(btnScale);
      const half = Math.round(MS.quick * 0.5);
      btnScale.value = withSequence(
        withTiming(SCALE.pop, { duration: half, easing: EASE.enter }),
        withTiming(1, { duration: half, easing: EASE.ui })
      );
      return () => cancelAnimation(btnScale);
    }
    return undefined;
  }, [showCooldown, isReady, motionOn, btnScale]);

  useEffect(() => {
    if (badgeExitTimerRef.current) { clearTimeout(badgeExitTimerRef.current); badgeExitTimerRef.current = null; }
    cancelAnimation(badgeScale); cancelAnimation(badgeOp);
    if (showCooldown) {
      setCooldownRendered(true);
      if (!motionOn) {
        badgeScale.value = 1;
        badgeOp.value = HINT_INSTANT || !appActive ? 1 : stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui });
        return () => { cancelAnimation(badgeScale); cancelAnimation(badgeOp); };
      }
      badgeScale.value = 0.65; badgeOp.value = 0;
      badgeScale.value = withDelay(STAGGER.item, withTiming(1, { duration: MS.feedback, easing: EASE.popSoft }));
      badgeOp.value = stayDelay(STAGGER.item, stayTiming(1, { duration: MS.feedback, easing: EASE.ui }));
      return () => { cancelAnimation(badgeScale); cancelAnimation(badgeOp); };
    }
    if (!cooldownRendered) return;
    if (HINT_INSTANT || !appActive) {
      badgeScale.value = 0.72; badgeOp.value = 0;
      setCooldownRendered(false);
      return;
    }
    const outDur = motionOn ? exitMs(MS.feedback) : exitMs(ACCESSIBLE.fadeMs);
    badgeOp.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
    if (motionOn) badgeScale.value = withTiming(0.76, { duration: outDur, easing: EASE.exitSoft });
    badgeExitTimerRef.current = setTimeout(() => {
      badgeExitTimerRef.current = null;
      setCooldownRendered(false);
    }, outDur + 20);
    return () => { cancelAnimation(badgeScale); cancelAnimation(badgeOp); };
  }, [showCooldown, cooldownRendered, motionOn, appActive, badgeScale, badgeOp]);

  useEffect(() => {
    if (droughtExitTimerRef.current) { clearTimeout(droughtExitTimerRef.current); droughtExitTimerRef.current = null; }
    cancelAnimation(droughtOp); cancelAnimation(droughtY);
    if (showDroughtCallout) {
      setDroughtRendered(true);
      if (HINT_INSTANT || !appActive) { droughtOp.value = 1; droughtY.value = 0; return; }
      droughtOp.value = stayTiming(1, { duration: motionOn ? MS.feedback : ACCESSIBLE.fadeMs, easing: EASE.ui });
      droughtY.value = motionOn ? withTiming(0, { duration: MS.feedback, easing: EASE.enterSoft }) : 0;
      return;
    }
    if (!droughtRendered) return;
    if (HINT_INSTANT || !appActive) { droughtOp.value = 0; droughtY.value = 0; setDroughtRendered(false); return; }
    const outDur = motionOn ? exitMs(MS.feedback) : exitMs(ACCESSIBLE.fadeMs);
    droughtOp.value = stayTiming(0, { duration: outDur, easing: EASE.exitSoft });
    if (motionOn) droughtY.value = withTiming(-3, { duration: outDur, easing: EASE.exitSoft });
    droughtExitTimerRef.current = setTimeout(() => {
      droughtExitTimerRef.current = null;
      setDroughtRendered(false);
    }, outDur + 20);
  }, [showDroughtCallout, droughtRendered, motionOn, appActive, droughtOp, droughtY]);

  useEffect(() => {
    if (!showCooldown) { cancelAnimation(veilScaleX); veilScaleX.value = 0; return; }
    if (!motionOn || ratio >= 0.96) { cancelAnimation(veilScaleX); veilScaleX.value = ratio; return; }
    veilScaleX.value = withTiming(ratio, { duration: MS.screen, easing: EASE.linear });
    return () => cancelAnimation(veilScaleX);
  }, [showCooldown, ratio, motionOn, veilScaleX]);

  const handlePressIn = () => {
    if (disabled) return;
    if (motionOn) {
      pressScale.value = withTiming(BTN_PRESS.scale, { duration: BTN_PRESS.downMs, easing: EASE.enter });
      pressY.value = withTiming(BTN_PRESS.smallTranslateY, { duration: BTN_PRESS.downMs, easing: EASE.enter });
    } else {
      pressOp.value = stayTiming(BTN_PRESS.reducedOpacity, { duration: BTN_PRESS.downMs, easing: EASE.ui });
    }
  };
  const handlePressOut = () => {
    if (motionOn) {
      pressScale.value = withTiming(1, { duration: BTN_PRESS.upMs, easing: EASE.ui });
      pressY.value = withTiming(0, { duration: BTN_PRESS.upMs, easing: EASE.ui });
    } else {
      pressOp.value = stayTiming(1, { duration: BTN_PRESS.upMs, easing: EASE.ui });
    }
  };

  const btnAnimStyle = useAnimatedStyle(() => ({
    opacity: pressOp.value,
    transform: [{ translateY: pressY.value }, { scale: btnScale.value * pressScale.value }],
  }));
  const badgeAnimStyle = useAnimatedStyle(() => ({ opacity: badgeOp.value, transform: [{ scale: badgeScale.value }] }));
  const droughtAnimStyle = useAnimatedStyle(() => ({ opacity: droughtOp.value, transform: [{ translateY: droughtY.value }] }));
  const veilAnimStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: veilScaleX.value }] }));

  const iconColor = activeHideLabel ? '#FFFFFF' : isReady ? INK : showCooldown ? '#3F3F46' : '#6B7280';
  const resolvedA11yLabel = accessibilityLabel ?? (activeHideLabel ? 'Hide hint'
    : showCooldown ? `Hint cooling down, ${cooldownSec} seconds left, ${hints} hints remaining`
    : hints <= 0 ? 'No hints left' : `Use hint, ${hints} left`);
  const displayedCooldownSec = cooldownSec > 0 ? cooldownSec : lastCooldownSecRef.current;

  return (
    <Animated.View style={[styles.wrap, btnAnimStyle]}>
      <Pressable testID={testID} disabled={disabled} onPress={onPress} onPressIn={handlePressIn} onPressOut={handlePressOut} hitSlop={hitSlop}
        style={[
          !disabled && WEB_POINTER, WEB_TAP_CLEAN,
          styles.btn, isFreePlay ? styles.btnFreePlay : styles.btnAdventure,
          activeHideLabel ? styles.btnActiveHide : showCooldown ? styles.btnCooldown : disabled ? styles.btnDisabled
            : isFreePlay ? styles.btnReadyFreePlay : styles.btnReadyAdventure,
          showDroughtCallout && styles.btnDroughtRing,
        ]}
        accessibilityRole="button" accessibilityState={{ disabled }} accessibilityLabel={resolvedA11yLabel}>
        {showCooldown && (
          <View pointerEvents="none" style={[styles.veilClip, isFreePlay ? styles.veilClipFreePlay : styles.veilClipAdventure]}>
            <Animated.View style={[styles.cooldownVeil, veilAnimStyle]} />
          </View>
        )}
        {!showCooldown && !disabled && <View pointerEvents="none" style={styles.stitchRim} />}
        <View style={[styles.contentRow, showCooldown && styles.contentRowCooldown]}>
          <Icon name="lorc/light-bulb" size={14} color={iconColor} noShadow />
          <Text style={[styles.countText, isFreePlay ? styles.countFreePlay : styles.countAdventure,
            activeHideLabel ? styles.countActiveHide : showCooldown ? styles.countCooldown : disabled ? styles.countDisabled : null]}>
            {activeHideLabel ? 'Hide' : `${hints}`}
          </Text>
        </View>
      </Pressable>

      {cooldownRendered && (
        <Animated.View pointerEvents="none" testID={cooldownTestID ?? `${testID}-cooldown`} style={[styles.timerBadge, badgeAnimStyle]}>
          <Text style={styles.timerText} numberOfLines={1}>{`${displayedCooldownSec}s`}</Text>
        </Animated.View>
      )}

      {droughtRendered && (
        <Animated.View pointerEvents="none" testID={`${testID}-drought-callout`} style={[styles.droughtCallout, droughtAnimStyle]}>
          <Icon name="lorc/light-bulb" size={11} color="#FEF3C7" noShadow />
          <Text style={styles.droughtCalloutText} numberOfLines={1}>{droughtLabel}</Text>
        </Animated.View>
      )}
    </Animated.View>
  );
};

const READY_GOLD = { backgroundColor: PAPER.gold, borderWidth: 1.5, borderColor: PAPER.goldEdge, borderBottomColor: '#8B6210', ...PAPER_SHADOW.sm } as const;
const styles = StyleSheet.create({
  wrap: { position: 'relative', flexShrink: 0 },
  btn: { position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  btnAdventure: { minWidth: 46, minHeight: 30, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 8 },
  btnFreePlay: { height: 34, minWidth: 48, paddingHorizontal: 10, borderRadius: RADIUS.button },
  btnReadyAdventure: { ...READY_GOLD, borderBottomWidth: 3 },
  btnReadyFreePlay: { ...READY_GOLD, borderBottomWidth: 3.5 },
  btnActiveHide: { backgroundColor: COLORS.orangeSurface, borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#8B3510', ...PAPER_SHADOW.sm },
  btnCooldown: { backgroundColor: PAPER.creamMuted, borderWidth: 1.5, borderBottomWidth: 1.5, borderColor: PAPER.kraftRim },
  btnDisabled: { backgroundColor: PAPER.creamMuted, borderWidth: 1.5, borderBottomWidth: 1.5, borderColor: '#C2B39B', opacity: 0.72 },
  stitchRim: { position: 'absolute', top: 2.5, right: 2.5, bottom: 2.5, left: 2.5, borderRadius: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(116, 79, 14, 0.45)' },
  veilClip: { ...StyleSheet.absoluteFillObject, overflow: 'hidden' },
  veilClipAdventure: { borderRadius: 4.5 },
  veilClipFreePlay: { borderRadius: Math.max(0, RADIUS.button - 1.5) },
  cooldownVeil: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(24, 24, 27, 0.30)', transformOrigin: 'left center' },
  contentRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  contentRowCooldown: { opacity: 0.74 },
  countText: { fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  countAdventure: { fontSize: 11 },
  countFreePlay: { fontFamily: MONO_FONT, fontSize: 12.5 },
  countActiveHide: { color: '#FFFFFF' },
  countCooldown: { color: '#27272A' },
  countDisabled: { color: '#6B7280' },
  timerBadge: { position: 'absolute', top: -9, right: -1, minWidth: 22, paddingHorizontal: 4, paddingVertical: 0.5, borderRadius: 6, backgroundColor: PAPER.walnut, borderWidth: 1.5, borderColor: PAPER.stickerWhite, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  timerText: { flexShrink: 1, fontSize: 10.5, lineHeight: 12, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  btnDroughtRing: {
    borderWidth: 2.5,
    borderColor: '#D97706',
    borderBottomColor: '#92400E',
    shadowColor: '#F59E0B',
    shadowOpacity: 0.75,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 0 },
    elevation: 6,
  },
  droughtCallout: {
    position: 'absolute',
    top: '100%',
    right: 0,
    marginTop: 4,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#78350F',
    borderWidth: 1.5,
    borderColor: PAPER.gold,
    zIndex: 24,
    ...PAPER_SHADOW.sm,
  },
  droughtCalloutText: { flexShrink: 1, fontSize: 11, lineHeight: 13, fontWeight: '900', color: '#FFFBEB' },
});

export default HintButton;
