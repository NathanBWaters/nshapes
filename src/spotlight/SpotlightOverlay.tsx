/**
 * A guide: everything goes dark but the one thing it is about, and beside that stands one card with a hero's face, a few
 * big words and one button. Nothing else asks for attention (tips are turned off in Settings). A step that wants a tap
 * has no button at all: a hand points at the thing. In a party nothing may stop the fight, so there it is a small tip.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat,
  withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { Path, Svg } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FighterAvatar } from '@/components/fighters';
import { INK, TactilePressable } from '@/components/ui';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { PaperSticker, PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, exitMs, reducedFadeMs, stayDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import PointingHand from './PointingHand';
import { type ActiveSpotlightSession, useSpotlightOptional } from './SpotlightContext';
import {
  DEFAULT_CUTOUT, buildSpotlightSvgPath, computeScrimBands, padTargetRect,
  placeGuideCard, resolveCutoutRadius, resolveHandPlacement,
} from './geometry';
import type { TargetRect } from './types';

/** Dark enough that only one thing is left to look at. */
const SCRIM = 'rgba(24, 17, 10, 0.76)';
/** Before the card has been measured. */
const CARD_GUESS = 190;
const SCRIM_TAP_DEBOUNCE_MS = 280;
const GOLD = PAPER.gold;
const TEXT_MAIN = '#FAF4E6';

const SpotlightFocusRing: React.FC<{ hole: TargetRect; radius: number; isInteractive: boolean }> = ({
  hole, radius, isInteractive,
}) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = appActive && !reducedMotion;
  const enterS = useSharedValue(reducedMotion ? 1 : 0.94);
  const pulse = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(enterS);
    enterS.value = reducedMotion ? 1 : 0.94;
    if (!reducedMotion) enterS.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
    return () => cancelAnimation(enterS);
  }, [hole.x, hole.y, hole.width, hole.height, reducedMotion, enterS]);

  useEffect(() => {
    if (!running) {
      cancelAnimation(pulse);
      pulse.value = 0;
      return;
    }
    pulse.value = 0;
    pulse.value = withRepeat(
      withSequence(withTiming(1, { duration: MS.hero, easing: EASE.drift }), withTiming(0, { duration: MS.hero, easing: EASE.drift })),
      -1
    );
    return () => cancelAnimation(pulse);
  }, [running, pulse]);

  const innerStyle = useAnimatedStyle(() => ({ transform: [{ scale: enterS.value }] }));
  const outerGlowStyle = useAnimatedStyle(() => ({
    opacity: isInteractive ? 0.52 + pulse.value * 0.42 : 0.32 + pulse.value * 0.3,
    transform: [{ scale: enterS.value }],
  }));

  return (
    <View testID="spotlight-focus-ring" pointerEvents="none" style={[st.ringAnchor, { left: hole.x, top: hole.y, width: hole.width, height: hole.height }]}>
      <Animated.View style={[StyleSheet.absoluteFill, st.ringOuterGlow, { borderRadius: radius + 4 }, outerGlowStyle]} />
      <Animated.View style={[StyleSheet.absoluteFill, st.ringInner, { borderRadius: radius }, innerStyle]} />
    </View>
  );
};

const PaperBtn: React.FC<{
  testID: string; onPress: () => void; label?: string; accessibilityLabel: string;
  style: StyleProp<ViewStyle>; textStyle?: StyleProp<TextStyle>; activeOpacity?: number;
  hitSlop?: { top: number; bottom: number; left: number; right: number };
  tone?: 'cream' | 'navy'; textureOpacity?: number; blendMode?: 'multiply';
  textureRadius?: number; stitchStyle?: StyleProp<ViewStyle>; icon?: React.ReactNode;
}> = ({
  testID, onPress, label, accessibilityLabel, style, textStyle,
  hitSlop, tone, textureOpacity = 0.44, blendMode, textureRadius = 999, stitchStyle, icon,
}) => (
  <TactilePressable
    testID={testID} onPress={onPress} hitSlop={hitSlop}
    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
    accessibilityRole="button" accessibilityLabel={accessibilityLabel} style={style}
  >
    {tone && <PaperTextureLayer tone={tone} opacity={textureOpacity} blendMode={blendMode} borderRadius={textureRadius} />}
    {stitchStyle && <View pointerEvents="none" style={stitchStyle} />}
    {icon}
    {label ? <Text style={textStyle} numberOfLines={1}>{label}</Text> : null}
  </TactilePressable>
);

const slop = (x: number) => ({ top: 8, bottom: 8, left: x, right: x });
const cancelValues = (...vals: SharedValue<number>[]) => vals.forEach(cancelAnimation);
const fadeTo = (to: number, duration: number, easing = EASE.ui, delay = 0, cb?: (finished?: boolean) => void) => {
  const anim = stayTiming(to, { duration, easing }, cb);
  return delay > 0 ? stayDelay(delay, anim) : anim;
};

/** What a tap really did (a card bought) cannot be taken back, so there is no way back past such a step. And a step that asks for a tap shows only that. */
const canGoBack = (session: ActiveSpotlightSession | null | undefined): boolean =>
  Boolean(session && !session.isFirst && session.step.interaction !== 'tap-target' && !session.tour.steps.slice(0, session.tour.steps.findIndex(x => x.stepId === session.step.stepId)).some(x => x.interaction === 'tap-target'));

export const SpotlightOverlay: React.FC = () => {
  const spotlight = useSpotlightOptional();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const [nudgeTap, setNudgeTap] = useState(false);
  const [dialogueHeight, setDialogueHeight] = useState(0);
  const [rendered, setRendered] = useState<{ session: ActiveSpotlightSession | null; exiting: boolean }>({ session: null, exiting: false });
  const timersRef = useRef<{ nudge: ReturnType<typeof setTimeout> | null; exit: ReturnType<typeof setTimeout> | null }>({ nudge: null, exit: null });
  const exitSeqRef = useRef(0);
  const prevStepKey = useRef('');
  const openedAtRef = useRef(0);

  const session = spotlight?.session ?? null;
  const liveVisible = Boolean(session && !session.measuring);
  const { session: renderedSession, exiting } = rendered;

  const scrimO = useSharedValue(0);
  const ringO = useSharedValue(0);
  const cardO = useSharedValue(0);
  const cardY = useSharedValue(0);
  const cardS = useSharedValue(1);
  const textO = useSharedValue(1);
  const textY = useSharedValue(0);
  const nodY = useSharedValue(0);
  const nudgeS = useSharedValue(1);

  const clearTimer = useCallback((key: 'nudge' | 'exit') => {
    const id = timersRef.current[key];
    if (!id) return;
    clearTimeout(id);
    timersRef.current[key] = null;
  }, []);

  const finishExit = useCallback((seq: number) => {
    if (seq !== exitSeqRef.current) return;
    clearTimer('exit');
    setRendered({ session: null, exiting: false });
  }, [clearTimer]);

  useEffect(() => () => {
    exitSeqRef.current += 1;
    clearTimer('nudge');
    clearTimer('exit');
    cancelValues(scrimO, ringO, cardO, cardY, cardS, textO, textY, nodY, nudgeS);
  }, [clearTimer, scrimO, ringO, cardO, cardY, cardS, textO, textY, nodY, nudgeS]);

  useEffect(() => setNudgeTap(false), [session?.tour.id, session?.stepIndex]);

  useEffect(() => {
    cancelAnimation(nudgeS);
    if (reducedMotion) { nudgeS.value = 1; return; }
    nudgeS.value = nudgeTap ? withSpring(SCALE.pop, SPRING.snappy) : withSpring(1, SPRING.snappy);
  }, [nudgeTap, reducedMotion, nudgeS]);

  useEffect(() => {
    if (liveVisible && session) {
      exitSeqRef.current += 1;
      clearTimer('exit');
      setRendered({ session, exiting: false });
      const stepKey = `${session.tour.id}::${session.step.stepId}`;
      const isFresh = prevStepKey.current === '' || !prevStepKey.current.startsWith(`${session.tour.id}::`);
      if (prevStepKey.current !== stepKey) openedAtRef.current = Date.now();
      prevStepKey.current = stepKey;

      if (isFresh) {
        cancelValues(scrimO, ringO, cardO, cardY, cardS, textY);
        const delays = reducedMotion ? [0, 0, 0] : [0, OVERLAP.primaryMs, OVERLAP.uiContentMs];
        const dur = reducedMotion ? ACCESSIBLE.fadeMs : MS.feedback;
        [scrimO, ringO, cardO].forEach((sv, i) => {
          sv.value = 0;
          sv.value = fadeTo(1, dur, EASE.ui, delays[i]);
        });
        cardY.value = reducedMotion ? 0 : 12;
        cardS.value = reducedMotion ? 1 : 0.94;
        textY.value = 0;
        if (!reducedMotion) {
          cardY.value = withDelay(OVERLAP.uiContentMs, withTiming(0, { duration: MS.quick, easing: EASE.enter }));
          cardS.value = withDelay(OVERLAP.uiContentMs, withTiming(1, { duration: MS.quick, easing: EASE.popSoft }));
        }
        return;
      }

      cancelValues(textO, textY, nodY);
      textO.value = 0;
      textO.value = fadeTo(1, reducedMotion ? reducedFadeMs(MS.feedback) : MS.feedback);
      if (reducedMotion) {
        textY.value = 0;
      } else {
        textY.value = 6;
        textY.value = withTiming(0, { duration: MS.quick, easing: EASE.enter });
        nodY.value = withDelay(OVERLAP.primaryMs, withSequence(withTiming(-4, { duration: OVERLAP.secondaryMs, easing: EASE.enter }), withSpring(0, SPRING.snappy)));
      }
      return;
    }

    if (session || prevStepKey.current === '') return;

    prevStepKey.current = '';
    setRendered(r => ({ ...r, exiting: true }));
    clearTimer('exit');
    cancelValues(scrimO, ringO, cardO, cardY, cardS);
    const seq = ++exitSeqRef.current;
    let exitSettled = false;
    const finishExitOnce = () => {
      if (exitSettled) return;
      exitSettled = true;
      finishExit(seq);
    };

    const contentOut = reducedMotion ? ACCESSIBLE.fadeMs : exitMs(MS.quick);
    const scrimOut = reducedMotion ? ACCESSIBLE.fadeMs : exitMs(MS.feedback);
    const lead = reducedMotion ? 0 : OVERLAP.exitContentLeadMs;
    const ease = reducedMotion ? EASE.ui : EASE.exitSoft;
    cardO.value = fadeTo(0, contentOut, ease);
    ringO.value = fadeTo(0, contentOut, ease);
    scrimO.value = fadeTo(0, scrimOut, ease, lead, finished => {
      'worklet';
      if (finished) runOnJS(finishExitOnce)();
    });
    if (!reducedMotion) {
      cardY.value = withTiming(10, { duration: contentOut, easing: ease });
      cardS.value = withTiming(0.95, { duration: contentOut, easing: ease });
    }
    if (!exitSettled) {
      timersRef.current.exit = setTimeout(finishExitOnce, lead + scrimOut + OVERLAP.uiContentMs);
    }
  }, [liveVisible, session, reducedMotion, clearTimer, finishExit, scrimO, ringO, cardO, cardY, cardS, textO, textY, nodY]);

  const navEnabled = liveVisible && Boolean(session && spotlight && !exiting && !session.nonBlocking);
  const canKeyAdvance = navEnabled && session?.step.interaction === 'pause';
  useKeyboardNav({
    enabled: navEnabled,
    priority: KEY_PRIORITY.OVERLAY + 10,
    onCancel: () => {
      if (!exiting && !session?.measuring) spotlight?.skip();
    },
    onConfirm: canKeyAdvance
      ? () => {
          if (!exiting && !session?.measuring) spotlight?.next();
        }
      : navEnabled
        ? () => {
            setNudgeTap(true);
            clearTimer('nudge');
            timersRef.current.nudge = setTimeout(() => setNudgeTap(false), 1600);
          }
        : undefined,
    onNavigate: navEnabled
      ? dir => {
          if (exiting || session?.measuring) return;
          if (dir === 'left' && canGoBack(session)) spotlight?.back();
          else if (dir === 'right' && session?.step.interaction === 'pause') spotlight?.next();
        }
      : undefined,
  });
  useAndroidBackHandler(() => {
    if (!navEnabled || !spotlight) return false;
    spotlight.skip();
    return true;
  }, navEnabled);

  const scrimAnim = useAnimatedStyle(() => ({ opacity: scrimO.value }));
  const ringAnim = useAnimatedStyle(() => ({ opacity: ringO.value }));
  const cardAnim = useAnimatedStyle(() => ({ opacity: cardO.value, transform: [{ translateY: cardY.value }, { scale: cardS.value }] }));
  const textAnim = useAnimatedStyle(() => ({ opacity: textO.value, transform: [{ translateY: textY.value }] }));
  const nodAnim = useAnimatedStyle(() => ({ transform: [{ translateY: nodY.value }] }));
  const nudgeAnim = useAnimatedStyle(() => ({ transform: [{ scale: nudgeS.value }] }));

  const activeSession = liveVisible && session ? session : renderedSession;
  const screen = useMemo(() => ({ width: Math.max(1, width), height: Math.max(1, height) }), [width, height]);
  const layout = useMemo(() => {
    if (!activeSession) return null;
    const cut = { ...DEFAULT_CUTOUT, ...activeSession.step.cutout };
    const padded = activeSession.rect ? padTargetRect(activeSession.rect, cut.padding, screen) : null;
    const hole = padded ? { ...padded, radius: resolveCutoutRadius(cut.shape, padded.width, padded.height, cut.radius) } : null;
    const card = placeGuideCard(hole, screen, insets, dialogueHeight > 40 ? dialogueHeight : CARD_GUESS);
    const isTapTarget = activeSession.step.interaction === 'tap-target' && Boolean(hole);
    return {
      hole, card, isTapTarget,
      svgPath: buildSpotlightSvgPath(screen, hole),
      hand: isTapTarget && hole ? resolveHandPlacement(hole, screen, card.side, activeSession.step.handDirection) : null,
      scrimBands: isTapTarget && hole ? computeScrimBands(hole, screen) : null,
    };
  }, [activeSession, screen, insets, dialogueHeight]);

  if (!spotlight || !activeSession || !layout) return null;
  const { hole: resolvedHole, card, isTapTarget, svgPath, hand, scrimBands } = layout;

  const { step, totalSteps, isLast } = activeSession;
  const isNonBlocking = Boolean(activeSession.nonBlocking);
  const ctaLabel = isLast && (!step.ctaLabel || step.ctaLabel === 'Next') ? 'Got it!' : (step.ctaLabel ?? 'Next');
  const busy = exiting || Boolean(session?.measuring);

  const handleScrimPress = () => {
    if (busy || Date.now() - openedAtRef.current < SCRIM_TAP_DEBOUNCE_MS) return;
    if (isTapTarget) {
      setNudgeTap(true);
      clearTimer('nudge');
      timersRef.current.nudge = setTimeout(() => setNudgeTap(false), 1600);
      return;
    }
    spotlight.next();
  };

  const small = screen.height < 620;
  const coachEmotion = !step.mood || step.mood === 'curious' ? 'aha_hint' : undefined;

  if (isNonBlocking) {
    const holeNearTop = Boolean(resolvedHole && resolvedHole.y < Math.min(165, screen.height * 0.28));
    const nonBlockingDock: ViewStyle = {
      left: Math.max(10, insets.left + 10),
      right: Math.max(10, insets.right + 10),
      alignItems: 'center',
      ...(holeNearTop
        ? { bottom: Math.max(12, insets.bottom + 12) }
        : { top: Math.max(10, insets.top + 8) }),
    };
    return (
      <View
        testID={exiting ? 'spotlight-overlay-exiting' : 'spotlight-overlay'}
        pointerEvents={exiting ? 'none' : 'box-none'}
        style={[StyleSheet.absoluteFill, st.root]}
      >
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringAnim]}>
          {resolvedHole && <SpotlightFocusRing hole={resolvedHole} radius={resolvedHole.radius} isInteractive={false} />}
        </Animated.View>

        <Animated.View
          testID="spotlight-dialogue"
          accessibilityRole="alert"
          pointerEvents="box-none"
          style={[st.dockWrap, nonBlockingDock, cardAnim]}
        >
          <View testID={exiting ? 'spotlight-coop-tip-exiting' : 'spotlight-coop-tip'} style={st.coopTipCard}>
            <PaperTextureLayer tone="navy" opacity={0.92} />
            <View pointerEvents="none" style={st.cardTopRim} />
            <View pointerEvents="none" style={st.coopTipStitch} />
            <View style={st.coopTipInner}>
              <Pressable
                testID={exiting ? undefined : 'spotlight-coop-tip-body'}
                onPress={() => { if (!busy) spotlight.skip(); }}
                accessibilityRole="button"
                accessibilityLabel={`${step.title}. ${step.body}. Tap to dismiss`}
                style={st.coopTipMain}
              >
                <View style={st.coopTipAvatarWrap}>
                  <PaperSticker borderPx={1.8} showShadow={false}>
                    <FighterAvatar
                      character={activeSession.speaker}
                      size={36}
                      mood={coachEmotion ? 'idle' : step.mood}
                      emotion={coachEmotion}
                      animate={false}
                      lightweight
                      closeup="face"
                      paperCutout={false}
                      showStandeeBase={false}
                    />
                  </PaperSticker>
                </View>
                <View style={st.coopTipTextCol}>
                  <View style={st.coopTipBadgeRow}>
                    <Text style={st.coopTipEyebrow} numberOfLines={1}>{step.badge ?? 'TIP'}</Text>
                  </View>
                  <Text style={[st.coopTipTitle, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{step.title}</Text>
                  <Text style={[st.coopTipBody, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={3}>{step.body}</Text>
                </View>
              </Pressable>
              <PaperBtn
                testID="spotlight-next"
                onPress={() => { if (!busy) spotlight.next(); }}
                label={isLast ? 'Got it' : 'Next'}
                accessibilityLabel={isLast ? 'Dismiss tip' : 'Next tip'}
                hitSlop={slop(8)}
                activeOpacity={0.85}
                tone="cream"
                textureOpacity={0.28}
                blendMode="multiply"
                textureRadius={8}
                style={st.coopTipDismissBtn}
                textStyle={st.coopTipDismissText}
              />
            </View>
          </View>
        </Animated.View>
      </View>
    );
  }

  return (
    <View testID={exiting ? 'spotlight-overlay-exiting' : 'spotlight-overlay'} pointerEvents={exiting ? (isTapTarget ? 'none' : 'box-only') : 'box-none'} style={[StyleSheet.absoluteFill, st.root]}>
      <Animated.View testID="spotlight-cutout" pointerEvents="none" style={[StyleSheet.absoluteFill, scrimAnim]}>
        <Svg width={screen.width} height={screen.height} style={StyleSheet.absoluteFill}>
          <Path d={svgPath} fill={SCRIM} fillRule="evenodd" />
        </Svg>
      </Animated.View>

      {!exiting && (isTapTarget && scrimBands ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {[scrimBands.top, scrimBands.bottom, scrimBands.left, scrimBands.right].map((b, i) => b.width > 0 && b.height > 0 ? (
            <Pressable
              key={i} testID={`spotlight-scrim-band-${i}`} onPress={handleScrimPress}
              accessibilityRole="button" accessibilityLabel="Tap the highlighted item"
              style={{ position: 'absolute', left: b.x, top: b.y, width: b.width, height: b.height }}
            />
          ) : null)}
        </View>
      ) : (
        <Pressable
          testID="spotlight-scrim" onPress={handleScrimPress}
          accessibilityRole="button" accessibilityLabel={isLast ? 'Finish guide' : 'Next tip'} style={StyleSheet.absoluteFill}
        />
      ))}

      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringAnim]}>
        {resolvedHole && <SpotlightFocusRing hole={resolvedHole} radius={resolvedHole.radius} isInteractive={isTapTarget} />}
        {hand && <PointingHand x={hand.x} y={hand.y} direction={hand.direction} active={!exiting} />}
      </Animated.View>

      <Animated.View
        testID="spotlight-dialogue" accessibilityRole="alert" accessibilityViewIsModal pointerEvents={exiting ? 'none' : 'auto'}
        onLayout={e => {
          const h = Math.ceil(e.nativeEvent.layout.height);
          setDialogueHeight(prev => (h > 40 && Math.abs(h - prev) > 2 ? h : prev));
        }}
        style={[st.card, PAPER_SHADOW.lg, { left: card.left, top: card.top, width: card.width, maxHeight: screen.height - insets.top - insets.bottom - 20 }, cardAnim]}
      >
        <PaperTextureLayer tone="cream" opacity={0.4} borderRadius={20} />
        <ScrollView style={st.copyScroll} bounces={false} contentContainerStyle={st.copyRow}>
          <Animated.View testID="spotlight-speaker" style={nodAnim}>
            <FighterAvatar
              character={activeSession.speaker} size={small ? 56 : 72} mood={coachEmotion ? 'idle' : step.mood} emotion={coachEmotion}
              animate={false} lightweight closeup="face" paperCutout={false} showStandeeBase={false}
            />
          </Animated.View>
          <Animated.View style={[st.copyWrap, textAnim]}>
            <Animated.View testID={isTapTarget ? 'spotlight-tap-prompt' : undefined} style={nudgeAnim}>
              <Text style={[st.title, { fontSize: scaleText(small ? 18 : 21, textScale) }]}>{step.title}</Text>
            </Animated.View>
            <Text style={[st.body, { fontSize: scaleText(small ? 14.5 : 16, textScale) }]}>{step.body}</Text>
          </Animated.View>
        </ScrollView>
        {!isTapTarget && (
          <StitchedButton testID="spotlight-next" variant="gold" size={small ? 'md' : 'lg'} fullWidth label={ctaLabel} onPress={() => { if (!busy) spotlight.next(); }} accessibilityLabel={ctaLabel} />
        )}
        {totalSteps > 1 && !isLast && (
          <TactilePressable testID="spotlight-skip" onPress={spotlight.skip} translateY={BTN_PRESS.smallTranslateY} hitSlop={slop(16)} style={st.skip} accessibilityRole="button" accessibilityLabel="Skip this guide">
            <Text style={[st.skipText, { fontSize: scaleText(13.5, textScale) }]}>Skip</Text>
          </TactilePressable>
        )}
      </Animated.View>
    </View>
  );
};

const stitch = (inset: number, borderRadius: number, borderWidth: number, borderColor: string): ViewStyle => ({
  position: 'absolute', top: inset, right: inset, bottom: inset, left: inset,
  borderRadius, borderWidth, borderStyle: 'dashed', borderColor,
});
const ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
const REL_HIDDEN: ViewStyle = { position: 'relative', overflow: 'hidden' };

const st = StyleSheet.create({
  root: { zIndex: 9990, elevation: 9990 },
  ringAnchor: { position: 'absolute', zIndex: 9992 },
  ringOuterGlow: {
    margin: -5, borderWidth: 2, borderColor: 'rgba(248, 212, 84, 0.42)',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 0 18px rgba(248, 208, 68, 0.44), 0 0 6px rgba(255, 240, 168, 0.62)' } as object) : {}),
  },
  ringInner: { borderWidth: 1.75, borderColor: 'rgba(244, 198, 52, 0.88)' },
  dockWrap: { position: 'absolute', left: 10, right: 10, zIndex: 9996, alignItems: 'center' },
  card: { position: 'absolute', zIndex: 9996, gap: 10, padding: 14, borderRadius: 22, backgroundColor: '#FFFDF7', borderWidth: 2, borderBottomWidth: 6, borderColor: PAPER.kraftDark, overflow: 'hidden' },
  copyScroll: { flexGrow: 0, flexShrink: 1, minHeight: 0 },
  copyRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  copyWrap: { flex: 1, minWidth: 0, gap: 3 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  body: { fontFamily: BODY_FONT, fontWeight: '700', color: '#4A3626' },
  skip: { alignSelf: 'center', paddingHorizontal: 18, paddingVertical: 3 },
  skipText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#7A6248' },
  cardTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.5, backgroundColor: 'rgba(255, 248, 225, 0.16)', zIndex: 2 },
  coopTipCard: {
    ...REL_HIDDEN,
    width: '100%',
    maxWidth: 420,
    backgroundColor: '#1F2E42',
    borderRadius: 13,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    borderColor: '#131D2B',
    ...PAPER_SHADOW.lg,
  },
  coopTipStitch: stitch(3, 10, 1.2, 'rgba(246, 208, 108, 0.72)'),
  coopTipInner: { ...ROW, paddingHorizontal: 10, paddingVertical: 8, gap: 8 },
  coopTipMain: { ...ROW, flex: 1, minWidth: 0, gap: 8 },
  coopTipAvatarWrap: { flexShrink: 0 },
  coopTipTextCol: { flex: 1, minWidth: 0, gap: 2 },
  coopTipBadgeRow: { ...ROW, gap: 4 },
  coopTipEyebrow: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: GOLD, textTransform: 'uppercase' },
  coopTipTitle: { fontWeight: '900', color: TEXT_MAIN, lineHeight: 17 },
  coopTipBody: { fontWeight: '600', color: '#EDE6D6', lineHeight: 15 },
  coopTipDismissBtn: {
    ...REL_HIDDEN,
    flexShrink: 0,
    minWidth: 44,
    minHeight: 32,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldDark,
    backgroundColor: GOLD,
  },
  coopTipDismissText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
});

export default SpotlightOverlay;
