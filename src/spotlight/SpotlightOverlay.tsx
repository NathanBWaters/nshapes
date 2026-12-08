/**
 * Clair-Obscur × Tabletop Storybook Spotlight Coach Overlay.
 *
 * Renders:
 * 1. Dark full-screen SVG `evenodd` cutout scrim illuminating ONLY the area of focus.
 * 2. Pulsing golden highlight rim around the spotlighted region (GPU transform/opacity only).
 * 3. Per-step touch layer:
 *    - `pause`: tap anywhere on the scrim or press Next / Enter / Space to advance.
 *    - `tap-target`: 4-band scrim leaves the spotlight hole 100% interactive for the real
 *      underlying button/card/node + renders `<PointingHand />` beckoning beside it!
 * 4. Fixed-corner character dialogue card:
 *    - Combat (board out): your active Fighter's expressive face stays in the TOP-LEFT.
 *    - Menus: your active Fighter's expressive face appears in the BOTTOM-RIGHT.
 *    - Smart vertical auto-dodge ensures the dialogue never obscures the spotlighted target.
 *    - Always includes a crisp `Skip` button AND a 1-tap `Turn off tips` escape hatch.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Svg, Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { FIGHTERS } from '@/adventure/data/fighters';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER } from '@/utils/colors';
import { PaperTextureLayer } from '@/components/papercraft';
import { ACCESSIBLE, EASE, MS, OVERLAP, SCALE, SPRING, STAYS, exitMs, reducedMs } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import PointingHand from './PointingHand';
import { type ActiveSpotlightSession, useSpotlightOptional } from './SpotlightContext';
import {
  DEFAULT_CUTOUT,
  buildSpotlightSvgPath,
  computeScrimBands,
  padTargetRect,
  resolveCutoutRadius,
  resolveDialogueDock,
  resolveHandPlacement,
} from './geometry';
import type { TargetRect } from './types';

const COMBAT_SCRIM_COLOR = 'rgba(18, 22, 32, 0.76)';
const MENU_SCRIM_COLOR = 'rgba(18, 22, 32, 0.56)';
const SCRIM_TAP_DEBOUNCE_MS = 280;
const CARD_BG = PAPER.navy;
const CARD_BORDER = '#131D2B';
const GOLD = PAPER.gold;
const TEXT_MAIN = '#FFFDF7';
const TEXT_BODY = '#EDE6D6';
const TEXT_MUTED = '#B8C4D4';
const TEXT_EXIT = PAPER.ink;

const SHORT_SPEAKER_NAME: Record<string, string> = Object.fromEntries(
  FIGHTERS.map(f => [f.name, f.shortName])
);

/**
 * Isolated GPU-only pulsing golden rim around the spotlight hole.
 * Keeps `withRepeat(..., -1)` inside a component that ONLY animates `transform` & `opacity`.
 */
const SpotlightFocusRing: React.FC<{
  hole: TargetRect;
  radius: number;
  isInteractive: boolean;
}> = ({ hole, radius, isInteractive }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const running = appActive && !reducedMotion;

  const enterS = useSharedValue(reducedMotion ? 1 : 0.94);
  const pulse = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(enterS);
    if (reducedMotion) {
      enterS.value = 1;
      return;
    }
    enterS.value = 0.94;
    enterS.value = withTiming(1, { duration: MS.quick, easing: EASE.popSoft });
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
      withSequence(
        withTiming(1, { duration: MS.hero, easing: EASE.drift }),
        withTiming(0, { duration: MS.hero, easing: EASE.drift })
      ),
      -1
    );
    return () => cancelAnimation(pulse);
  }, [running, pulse]);

  const innerStyle = useAnimatedStyle(() => ({
    transform: [{ scale: enterS.value }],
  }));

  const outerGlowStyle = useAnimatedStyle(() => ({
    opacity: isInteractive ? 0.52 + pulse.value * 0.42 : 0.32 + pulse.value * 0.3,
    transform: [{ scale: enterS.value }],
  }));

  return (
    <View
      testID="spotlight-focus-ring"
      pointerEvents="none"
      style={[
        st.ringAnchor,
        {
          left: hole.x,
          top: hole.y,
          width: hole.width,
          height: hole.height,
        },
      ]}
    >
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          st.ringOuterGlow,
          { borderRadius: radius + 4 },
          outerGlowStyle,
        ]}
      />
      <Animated.View
        style={[
          StyleSheet.absoluteFill,
          st.ringInner,
          { borderRadius: radius },
          innerStyle,
        ]}
      />
    </View>
  );
};

export const SpotlightOverlay: React.FC = () => {
  const spotlight = useSpotlightOptional();
  const { width, height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const [nudgeTap, setNudgeTap] = useState(false);
  const [dialogueHeight, setDialogueHeight] = useState(0);
  const nudgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const session = spotlight?.session ?? null;
  const liveVisible = Boolean(session && !session.measuring);

  // Retain the last visible session briefly while playing content-leads-scrim exit
  // (eliminates POP-OUT unmounts while immediately yielding pointerEvents on frame 0).
  const [renderedSession, setRenderedSession] = useState<ActiveSpotlightSession | null>(null);
  const [exiting, setExiting] = useState(false);
  const exitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Entrance, step-swap & exit animation values (GPU opacity + transform only)
  const scrimO = useSharedValue(0);
  const ringO = useSharedValue(0);
  const cardO = useSharedValue(0);
  const cardY = useSharedValue(0);
  const cardS = useSharedValue(1);
  const textO = useSharedValue(1);
  const nodY = useSharedValue(0);
  const prevStepKey = useRef<string>('');
  const openedAtRef = useRef<number>(0);

  const clearExitTimer = () => {
    if (exitTimerRef.current) {
      clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
  };

  useEffect(() => {
    return () => {
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
      clearExitTimer();
      cancelAnimation(scrimO);
      cancelAnimation(ringO);
      cancelAnimation(cardO);
      cancelAnimation(cardY);
      cancelAnimation(cardS);
      cancelAnimation(textO);
      cancelAnimation(nodY);
    };
  }, [scrimO, ringO, cardO, cardY, cardS, textO, nodY]);

  useEffect(() => {
    setNudgeTap(false);
  }, [session?.tour.id, session?.stepIndex]);

  useEffect(() => {
    if (liveVisible && session) {
      clearExitTimer();
      setRenderedSession(session);
      setExiting(false);

      const stepKey = `${session.tour.id}::${session.step.stepId}`;
      const isFreshOpen = prevStepKey.current === '' || !prevStepKey.current.startsWith(`${session.tour.id}::`);
      if (prevStepKey.current !== stepKey) {
        openedAtRef.current = Date.now();
      }
      prevStepKey.current = stepKey;

      if (isFreshOpen) {
        cancelAnimation(scrimO);
        cancelAnimation(ringO);
        cancelAnimation(cardO);
        cancelAnimation(cardY);
        cancelAnimation(cardS);
        const slideFrom = session.speakerPosition === 'combat-top-left' ? -12 : 12;

        if (reducedMotion) {
          scrimO.value = 0;
          ringO.value = 0;
          cardO.value = 0;
          cardY.value = 0;
          cardS.value = 1;
          scrimO.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
          ringO.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
          cardO.value = withTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui, ...STAYS });
        } else {
          scrimO.value = 0;
          ringO.value = 0;
          cardO.value = 0;
          cardY.value = slideFrom;
          cardS.value = 0.94;
          scrimO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
          ringO.value = withDelay(
            OVERLAP.primaryMs,
            withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
            STAYS.reduceMotion
          );
          cardO.value = withDelay(
            OVERLAP.uiContentMs,
            withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS }),
            STAYS.reduceMotion
          );
          cardY.value = withDelay(
            OVERLAP.uiContentMs,
            withTiming(0, { duration: MS.quick, easing: EASE.enter })
          );
          cardS.value = withDelay(
            OVERLAP.uiContentMs,
            withTiming(1, { duration: MS.quick, easing: EASE.popSoft })
          );
        }
        return;
      }

      // Step-to-step text crossfade + cheerful 1-beat fighter micro-nod
      cancelAnimation(textO);
      cancelAnimation(nodY);
      if (reducedMotion) {
        textO.value = 0;
        textO.value = withTiming(1, { duration: reducedMs(MS.feedback), easing: EASE.ui, ...STAYS });
        return;
      }
      textO.value = 0;
      textO.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      nodY.value = withDelay(
        OVERLAP.primaryMs,
        withSequence(
          withTiming(-4, { duration: OVERLAP.secondaryMs, easing: EASE.enter }),
          withSpring(0, SPRING.snappy)
        )
      );
      return;
    }

    // While an active tour is briefly measuring its next step, hold the current view without exiting.
    if (session) return;

    // Smooth content-leads-scrim exit when closing/completing an active spotlight
    if (prevStepKey.current !== '') {
      const closingPos = renderedSession?.speakerPosition ?? 'menu-bottom-right';
      const slideOut = closingPos === 'combat-top-left' ? -10 : 10;
      prevStepKey.current = '';
      setExiting(true);
      clearExitTimer();

      cancelAnimation(scrimO);
      cancelAnimation(ringO);
      cancelAnimation(cardO);
      cancelAnimation(cardY);
      cancelAnimation(cardS);

      if (reducedMotion) {
        const dur = ACCESSIBLE.fadeMs;
        cardO.value = withTiming(0, { duration: dur, easing: EASE.ui, ...STAYS });
        ringO.value = withTiming(0, { duration: dur, easing: EASE.ui, ...STAYS });
        scrimO.value = withTiming(0, { duration: dur, easing: EASE.ui, ...STAYS });
        exitTimerRef.current = setTimeout(() => {
          setRenderedSession(null);
          setExiting(false);
        }, dur + 48);
      } else {
        const contentOut = exitMs(MS.quick);
        const scrimOut = exitMs(MS.feedback);
        const lead = OVERLAP.exitContentLeadMs;
        cardO.value = withTiming(0, { duration: contentOut, easing: EASE.exitSoft, ...STAYS });
        cardY.value = withTiming(slideOut, { duration: contentOut, easing: EASE.exitSoft });
        cardS.value = withTiming(0.95, { duration: contentOut, easing: EASE.exitSoft });
        ringO.value = withTiming(0, { duration: contentOut, easing: EASE.exitSoft, ...STAYS });
        scrimO.value = withDelay(
          lead,
          withTiming(0, { duration: scrimOut, easing: EASE.exitSoft, ...STAYS }),
          STAYS.reduceMotion
        );
        exitTimerRef.current = setTimeout(() => {
          setRenderedSession(null);
          setExiting(false);
        }, lead + scrimOut + 64);
      }
    }
  }, [
    liveVisible,
    session,
    renderedSession?.speakerPosition,
    reducedMotion,
    scrimO,
    ringO,
    cardO,
    cardY,
    cardS,
    textO,
    nodY,
  ]);

  // Unified Web keyboard nav (honors custom keybinds & blocks leaks to lower screens)
  const canConfirmStep =
    liveVisible &&
    Boolean(session && spotlight && !exiting && !session.measuring && session.step.interaction === 'pause');

  useKeyboardNav({
    enabled: liveVisible && Boolean(session && spotlight && !exiting),
    priority: KEY_PRIORITY.OVERLAY + 10,
    onCancel: () => {
      if (!spotlight || exiting) return;
      spotlight.skip();
    },
    onConfirm: canConfirmStep
      ? () => {
          if (!spotlight || exiting || Boolean(session?.measuring)) return;
          spotlight.next();
        }
      : undefined,
  });

  // Android hardware back button dismisses the active spotlight cleanly
  useAndroidBackHandler(() => {
    if (!liveVisible || !spotlight || exiting) return false;
    spotlight.skip();
    return true;
  }, liveVisible && Boolean(spotlight && !exiting));

  const scrimAnim = useAnimatedStyle(() => ({
    opacity: scrimO.value,
  }));

  const ringAnim = useAnimatedStyle(() => ({
    opacity: ringO.value,
  }));

  const cardAnim = useAnimatedStyle(() => ({
    opacity: cardO.value,
    transform: [{ translateY: cardY.value }, { scale: cardS.value }],
  }));

  const textAnim = useAnimatedStyle(() => ({
    opacity: textO.value,
  }));

  const nodAnim = useAnimatedStyle(() => ({
    transform: [{ translateY: nodY.value }],
  }));

  const activeSession = liveVisible && session ? session : renderedSession;
  const screen = useMemo(() => ({ width: Math.max(1, width), height: Math.max(1, height) }), [width, height]);

  const resolvedHole = useMemo(() => {
    if (!activeSession?.rect) return null;
    const cut = { ...DEFAULT_CUTOUT, ...activeSession.step.cutout };
    const padded = padTargetRect(activeSession.rect, cut.padding, screen);
    const radius = resolveCutoutRadius(cut.shape, padded.width, padded.height, cut.radius);
    return { ...padded, radius };
  }, [activeSession?.rect, activeSession?.step.cutout, screen]);

  const svgPath = useMemo(
    () => buildSpotlightSvgPath(screen, resolvedHole),
    [screen, resolvedHole]
  );

  const dock = useMemo(
    () =>
      activeSession
        ? resolveDialogueDock(activeSession.speakerPosition, resolvedHole, screen, insets, {
            cardHeight: dialogueHeight > 40 ? dialogueHeight : undefined,
          })
        : null,
    [activeSession, resolvedHole, screen, insets, dialogueHeight]
  );

  const isTapTarget = activeSession?.step.interaction === 'tap-target' && Boolean(resolvedHole);

  const hand = useMemo(() => {
    if (!isTapTarget || !resolvedHole || !dock || !activeSession) return null;
    return resolveHandPlacement(resolvedHole, screen, dock, activeSession.step.handDirection);
  }, [isTapTarget, resolvedHole, dock, activeSession, screen]);

  const scrimBands = useMemo(
    () => (isTapTarget && resolvedHole ? computeScrimBands(resolvedHole, screen) : null),
    [isTapTarget, resolvedHole, screen]
  );

  if (!spotlight || !activeSession || !dock) return null;

  const { step, stepIndex, totalSteps, isFirst, isLast } = activeSession;
  const scrimFill = activeSession.tour.category === 'combat' ? COMBAT_SCRIM_COLOR : MENU_SCRIM_COLOR;
  const ctaLabel =
    isLast && (!step.ctaLabel || step.ctaLabel === 'Next')
      ? 'Got it!'
      : (step.ctaLabel ?? 'Next');
  const speakerShort = SHORT_SPEAKER_NAME[activeSession.speaker] ?? activeSession.speaker;

  const handleScrimPress = () => {
    if (exiting || Boolean(session?.measuring)) return;
    if (Date.now() - openedAtRef.current < SCRIM_TAP_DEBOUNCE_MS) return;
    if (isTapTarget) {
      setNudgeTap(true);
      if (nudgeTimerRef.current) clearTimeout(nudgeTimerRef.current);
      nudgeTimerRef.current = setTimeout(() => setNudgeTap(false), 1600);
      return;
    }
    spotlight.next();
  };

  const handleNext = () => {
    if (exiting || Boolean(session?.measuring)) return;
    spotlight.next();
  };

  const handleBack = () => {
    if (exiting || Boolean(session?.measuring)) return;
    spotlight.back();
  };

  const isShortLandscape = screen.width > screen.height && screen.height < 500;
  const dockAlign =
    dock.horizontal === 'left'
      ? 'flex-start'
      : dock.horizontal === 'right'
        ? 'flex-end'
        : 'center';
  const dockHorizontalInsets = {
    left: Math.max(10, insets.left + 8),
    right: Math.max(10, insets.right + 8),
  };
  const dockStyle =
    dock.vertical === 'top'
      ? { ...dockHorizontalInsets, top: dock.edgeOffset, alignItems: dockAlign as 'flex-start' | 'center' | 'flex-end' }
      : { ...dockHorizontalInsets, bottom: dock.edgeOffset, alignItems: dockAlign as 'flex-start' | 'center' | 'flex-end' };

  const titleFontSize = scaleText(isShortLandscape ? 14 : 16, textScale);
  const bodyFontSize = scaleText(isShortLandscape ? 12 : 13.5, textScale);
  const compactPhone = screen.width < 350;
  const compactFooter = compactPhone || isShortLandscape || Boolean(dock.maxWidth && dock.maxWidth < 340);
  const avatarSize = isShortLandscape ? 44 : compactPhone ? 52 : 64;
  const avatarFrameSize = avatarSize + 6;
  const maxCardHeight = Math.max(110, screen.height - insets.top - insets.bottom - 16);

  const avatarNode = (
    <Animated.View
      testID={`spotlight-speaker-${dock.avatarSide}`}
      style={[st.avatarWrap, nodAnim]}
    >
      <View
        testID="spotlight-avatar-circle"
        style={[st.avatarFrame, { width: avatarFrameSize, height: avatarFrameSize }]}
      >
        <LivingBreath
          seedKey={`spotlight-${activeSession.speaker}`}
          size={avatarSize}
          amplitude={0.022}
        >
          <FighterAvatar
            character={activeSession.speaker}
            size={avatarSize}
            mood={step.mood ?? 'curious'}
            animate={false}
            lightweight
            closeup="face"
            paperCutout
            showStandeeBase={false}
          />
        </LivingBreath>
      </View>
      <View
        style={[
          st.speakerTag,
          dock.avatarSide === 'right' ? st.speakerTagTiltLeft : st.speakerTagTiltRight,
          isShortLandscape && st.speakerTagCompact,
        ]}
      >
        <Text style={st.speakerTagText} numberOfLines={1}>
          {speakerShort}
        </Text>
      </View>
    </Animated.View>
  );

  return (
    <View
      testID={exiting ? 'spotlight-overlay-exiting' : 'spotlight-overlay'}
      pointerEvents={exiting ? 'none' : 'box-none'}
      style={[StyleSheet.absoluteFill, st.root]}
    >
      {/* 1. Darkened backdrop with rounded spotlight hole punched via evenodd */}
      <Animated.View
        testID="spotlight-cutout"
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, scrimAnim]}
      >
        <Svg width={screen.width} height={screen.height} style={StyleSheet.absoluteFill}>
          <Path d={svgPath} fill={scrimFill} fillRule="evenodd" />
        </Svg>
      </Animated.View>

      {/* 2. Touch interception: full-screen on pause, 4-band click-through hole on tap-target */}
      {!exiting && (isTapTarget && scrimBands ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
          {[scrimBands.top, scrimBands.bottom, scrimBands.left, scrimBands.right].map((band, idx) =>
            band.width > 0 && band.height > 0 ? (
              <Pressable
                key={idx}
                testID={`spotlight-scrim-band-${idx}`}
                onPress={handleScrimPress}
                accessibilityRole="button"
                accessibilityLabel="Tap the highlighted item"
                style={{
                  position: 'absolute',
                  left: band.x,
                  top: band.y,
                  width: band.width,
                  height: band.height,
                }}
              />
            ) : null
          )}
        </View>
      ) : (
        <Pressable
          testID="spotlight-scrim"
          onPress={handleScrimPress}
          accessibilityRole="button"
          accessibilityLabel={isLast ? 'Finish guide' : 'Next tip'}
          style={StyleSheet.absoluteFill}
        />
      ))}

      {/* 3 & 4. Golden focus halo + animated pointing hand synced to scrim entrance & exit */}
      <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, ringAnim]}>
        {resolvedHole ? (
          <SpotlightFocusRing
            hole={resolvedHole}
            radius={resolvedHole.radius}
            isInteractive={isTapTarget}
          />
        ) : null}

        {hand ? (
          <PointingHand
            x={hand.x}
            y={hand.y}
            direction={hand.direction}
            active={!exiting}
          />
        ) : null}
      </Animated.View>

      {/* 5. Character Portrait + Chat Card (Top-Left in Combat / Bottom-Right in Menus) */}
      <Animated.View
        testID="spotlight-dialogue"
        accessibilityRole="alert"
        pointerEvents="box-none"
        style={[st.dockWrap, dockStyle, cardAnim]}
      >
        <View
          onLayout={e => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            if (h > 40 && Math.abs(h - dialogueHeight) > 2) {
              setDialogueHeight(h);
            }
          }}
          style={[
            st.dialogueRow,
            dock.maxWidth ? { maxWidth: dock.maxWidth } : null,
            dock.vertical === 'top' && st.dialogueRowTop,
            dock.avatarSide === 'right' && st.dialogueRowRight,
          ]}
        >
          {dock.avatarSide === 'left' ? avatarNode : null}

          <View style={[st.cardOuter, { maxHeight: maxCardHeight }]}>
            {/* Tiny brass paper pins / staples accenting the navy placard */}
            <View pointerEvents="none" style={st.brassPinTopLeft} />
            <View pointerEvents="none" style={st.brassPinBottomRight} />

            <View style={[st.card, { maxHeight: maxCardHeight }]}>
              <PaperTextureLayer tone="navy" opacity={0.85} />
              <View pointerEvents="none" style={st.cardStitch} />
              <View style={[st.cardInner, isShortLandscape && st.cardInnerCompact]}>
                {/* Header row: badge + step counter + Skip */}
                <View style={st.headerRow}>
                  <View style={st.badgeGroup}>
                    {step.icon ? (
                      <Icon name={step.icon} size={14} color={GOLD} noShadow />
                    ) : null}
                    <Text style={st.eyebrow} numberOfLines={1}>
                      {step.badge ?? (isTapTarget ? 'YOUR TURN' : 'GUIDE')}
                    </Text>
                    {totalSteps > 1 ? (
                      <Text style={st.stepCounter}>
                        {stepIndex + 1}/{totalSteps}
                      </Text>
                    ) : null}
                  </View>

                  <TouchableOpacity
                    testID="spotlight-skip"
                    onPress={spotlight.skip}
                    hitSlop={{ top: 8, bottom: 8, left: 10, right: 10 }}
                    style={st.skipPillTouch}
                    activeOpacity={0.8}
                    accessibilityRole="button"
                    accessibilityLabel="Skip this guide"
                  >
                    <View style={st.skipPillVisual}>
                      <Text style={st.skipPillText}>Skip</Text>
                    </View>
                  </TouchableOpacity>
                </View>

                {/* Title + Character-voiced explanation */}
                <ScrollView style={st.copyScroll} bounces={false}>
                  <Animated.View style={[st.copyWrap, textAnim]}>
                    <Text style={[st.title, { fontSize: titleFontSize, lineHeight: Math.round(titleFontSize * 1.25) }]}>
                      {step.title}
                    </Text>
                    <Text
                      style={[
                        st.body,
                        { fontSize: bodyFontSize, lineHeight: Math.round(bodyFontSize * 1.35) },
                      ]}
                    >
                      {step.body}
                    </Text>
                  </Animated.View>
                </ScrollView>

                {/* Step progress dots (multi-step guides) */}
                {totalSteps > 1 ? (
                  <View style={st.dotsRow}>
                    {Array.from({ length: totalSteps }).map((_, idx) => (
                      <View
                        key={idx}
                        style={[
                          st.dot,
                          idx === stepIndex && st.dotActive,
                          idx < stepIndex && st.dotDone,
                        ]}
                      />
                    ))}
                  </View>
                ) : null}

                {/* Footer controls */}
                <View style={[st.footerRow, compactFooter && st.footerRowCompact]}>
                  <TouchableOpacity
                    testID="spotlight-exit-all"
                    onPress={spotlight.exitAllTutorials}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    style={[st.exitAllBtn, compactFooter && st.exitAllBtnCompact]}
                    activeOpacity={0.78}
                    accessibilityRole="button"
                    accessibilityLabel="Turn off all tips — re-enable anytime in Settings"
                  >
                    <Text style={[st.exitAllText, compactFooter && st.exitAllTextCompact]} numberOfLines={1}>
                      Turn off tips
                    </Text>
                  </TouchableOpacity>

                  <View style={st.ctaGroup}>
                    {!isFirst ? (
                      <TouchableOpacity
                        testID="spotlight-back"
                        onPress={handleBack}
                        style={[st.backBtn, compactFooter && st.backBtnCompact]}
                        activeOpacity={0.8}
                        accessibilityRole="button"
                        accessibilityLabel="Previous step"
                      >
                        <Text style={st.backBtnText} numberOfLines={1}>
                          Back
                        </Text>
                      </TouchableOpacity>
                    ) : null}

                    {isTapTarget ? (
                      <View
                        testID="spotlight-tap-prompt"
                        style={[
                          st.tapPromptPill,
                          compactFooter && st.tapPromptPillCompact,
                          nudgeTap && st.tapPromptNudge,
                        ]}
                      >
                        <Icon name="lorc/archery-target" size={12} color={GOLD} noShadow />
                        <Text style={st.tapPromptText} numberOfLines={1}>
                          {nudgeTap ? 'Tap lit spot!' : 'Tap it!'}
                        </Text>
                      </View>
                    ) : (
                      <TouchableOpacity
                        testID="spotlight-next"
                        onPress={handleNext}
                        style={[st.nextBtn, compactFooter && st.nextBtnCompact]}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityLabel={ctaLabel}
                      >
                        <View pointerEvents="none" style={st.nextBtnStitch} />
                        <Text style={st.nextBtnText} numberOfLines={1}>
                          {ctaLabel}
                        </Text>
                      </TouchableOpacity>
                    )}
                  </View>
                </View>
              </View>
            </View>
          </View>

          {dock.avatarSide === 'right' ? avatarNode : null}
        </View>
      </Animated.View>
    </View>
  );
};

/**
 * Drop inside any React Native `<Modal>` (like `SpireBuildModal`, `LevelPreview`,
 * or `SkillTree`'s detail sheet) so active spotlights float ABOVE the modal window!
 */
export const SpotlightPortalHost: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const spotlight = useSpotlightOptional();
  const registerPortalHost = spotlight?.registerPortalHost;
  const unregisterPortalHost = spotlight?.unregisterPortalHost;
  const hostId = useId();

  useEffect(() => {
    if (!registerPortalHost || !unregisterPortalHost || !active) return;
    registerPortalHost(hostId);
    return () => {
      unregisterPortalHost(hostId);
    };
  }, [registerPortalHost, unregisterPortalHost, active, hostId]);

  if (!spotlight || !active || spotlight.activePortalHostId !== hostId) return null;
  return <SpotlightOverlay />;
};

/**
 * Compact `?` Help button for menus / pause bars so players can replay a screen's
 * guided spotlight walkthrough on demand anytime.
 */
export const SpotlightHelpButton: React.FC<{
  tourId: string;
  label?: string;
  compact?: boolean;
  dark?: boolean;
  testID?: string;
}> = ({ tourId, label, compact = false, dark = false, testID = `spotlight-help-${tourId}` }) => {
  const spotlight = useSpotlightOptional();
  if (!spotlight) return null;

  return (
    <TouchableOpacity
      testID={testID}
      onPress={() => {
        sfx('click');
        spotlight.triggerTour(tourId, { force: true });
      }}
      activeOpacity={0.8}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      accessibilityRole="button"
      accessibilityLabel={label ? `Guide: ${label}` : 'Show walkthrough guide'}
      style={[
        st.helpBtn,
        compact && st.helpBtnCompact,
        dark && st.helpBtnDark,
        Platform.OS === 'web' && ({ cursor: 'pointer' } as object),
      ]}
    >
      <Icon
        name="lorc/uncertainty"
        size={compact ? 14 : 15}
        color={dark ? GOLD : PAPER.ink}
        noShadow
      />
      {!compact && label ? (
        <Text style={[st.helpBtnText, dark && st.helpBtnTextDark]} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </TouchableOpacity>
  );
};

const st = StyleSheet.create({
  root: {
    zIndex: 9990,
    elevation: 9990,
  },
  ringAnchor: {
    position: 'absolute',
    zIndex: 9992,
  },
  ringOuterGlow: {
    margin: -4,
    borderWidth: 4,
    borderColor: 'rgba(255, 222, 0, 0.55)',
  },
  ringInner: {
    borderWidth: 2.5,
    borderColor: GOLD,
    backgroundColor: 'transparent',
  },
  dockWrap: {
    position: 'absolute',
    left: 10,
    right: 10,
    zIndex: 9996,
    alignItems: 'center',
  },
  dialogueRow: {
    width: '100%',
    maxWidth: 460,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  dialogueRowTop: {
    alignItems: 'flex-start',
  },
  dialogueRowRight: {
    justifyContent: 'flex-end',
  },
  avatarWrap: {
    alignItems: 'center',
    flexShrink: 0,
    gap: 0,
    paddingBottom: 2,
  },
  avatarFrame: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  speakerTag: {
    minWidth: 58,
    marginTop: -4,
    paddingHorizontal: 9,
    paddingVertical: 3,
    borderRadius: 5,
    backgroundColor: PAPER.cream,
    borderWidth: 1.2,
    borderColor: PAPER.kraftDark,
    shadowColor: '#1B140F',
    shadowOpacity: 0.24,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 4,
  },
  speakerTagTiltLeft: {
    transform: [{ rotate: '-2.5deg' }],
  },
  speakerTagTiltRight: {
    transform: [{ rotate: '2.5deg' }],
  },
  speakerTagCompact: {
    minWidth: 46,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  speakerTagText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
  },
  cardOuter: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
  },
  brassPinTopLeft: {
    position: 'absolute',
    left: -3,
    top: 34,
    width: 11,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#D9A74A',
    borderWidth: 0.75,
    borderColor: '#7C5318',
    transform: [{ rotate: '16deg' }],
    zIndex: 4,
  },
  brassPinBottomRight: {
    position: 'absolute',
    right: -3,
    bottom: 24,
    width: 11,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: '#D9A74A',
    borderWidth: 0.75,
    borderColor: '#7C5318',
    transform: [{ rotate: '12deg' }],
    zIndex: 4,
  },
  card: {
    position: 'relative',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: CARD_BG,
    borderRadius: 17,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: CARD_BORDER,
    overflow: 'hidden',
    shadowColor: '#0E1520',
    shadowOpacity: 0.42,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  cardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(242, 199, 68, 0.74)',
  },
  cardInner: {
    flexShrink: 1,
    minHeight: 0,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 7,
  },
  cardInnerCompact: {
    paddingHorizontal: 11,
    paddingVertical: 8,
    gap: 4,
  },
  copyScroll: {
    flexShrink: 1,
    minHeight: 0,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgeGroup: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  eyebrow: {
    flexShrink: 1,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 1.1,
    color: GOLD,
    textTransform: 'uppercase',
  },
  stepCounter: {
    fontSize: 10.5,
    fontWeight: '800',
    color: TEXT_MUTED,
    fontVariant: ['tabular-nums'],
  },
  skipPillTouch: {
    minHeight: 44,
    minWidth: 54,
    marginVertical: -6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipPillVisual: {
    minHeight: 28,
    justifyContent: 'center',
    paddingHorizontal: 13,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  skipPillText: {
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
  },
  copyWrap: {
    gap: 3,
  },
  title: {
    fontWeight: '900',
    color: TEXT_MAIN,
    lineHeight: 20,
  },
  body: {
    fontWeight: '600',
    color: TEXT_BODY,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 1,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(247, 240, 225, 0.24)',
  },
  dotActive: {
    width: 16,
    backgroundColor: GOLD,
  },
  dotDone: {
    backgroundColor: 'rgba(242, 199, 68, 0.55)',
  },
  footerRow: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    marginTop: 2,
  },
  footerRowCompact: {
    gap: 4,
  },
  exitAllBtn: {
    flexShrink: 1,
    minHeight: 32,
    justifyContent: 'center',
    paddingVertical: 5,
    paddingHorizontal: 11,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  exitAllBtnCompact: {
    minHeight: 28,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  exitAllText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: TEXT_EXIT,
  },
  exitAllTextCompact: {
    fontSize: 9.5,
  },
  ctaGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  backBtn: {
    minHeight: 34,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(247, 240, 225, 0.36)',
    backgroundColor: 'rgba(247, 240, 225, 0.12)',
  },
  backBtnCompact: {
    minHeight: 30,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  backBtnText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: TEXT_MAIN,
  },
  nextBtn: {
    position: 'relative',
    minHeight: 36,
    justifyContent: 'center',
    paddingHorizontal: 15,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3.5,
    borderColor: PAPER.goldDark,
    backgroundColor: GOLD,
    overflow: 'hidden',
  },
  nextBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(92, 61, 20, 0.45)',
  },
  nextBtnCompact: {
    minHeight: 32,
    paddingHorizontal: 11,
    paddingVertical: 5,
  },
  nextBtnText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.25,
  },
  tapPromptPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(242, 199, 68, 0.16)',
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(242, 199, 68, 0.8)',
  },
  tapPromptPillCompact: {
    paddingHorizontal: 7,
    paddingVertical: 4,
  },
  tapPromptNudge: {
    backgroundColor: 'rgba(242, 199, 68, 0.28)',
    borderColor: GOLD,
    transform: [{ scale: SCALE.pop }],
  },
  tapPromptText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '800',
    color: GOLD,
  },
  helpBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 32,
    minHeight: 32,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
  },
  helpBtnCompact: {
    minWidth: 28,
    minHeight: 28,
    paddingHorizontal: 5,
    paddingVertical: 4,
  },
  helpBtnDark: {
    backgroundColor: PAPER.navy,
    borderColor: GOLD,
  },
  helpBtnText: {
    flexShrink: 1,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  helpBtnTextDark: {
    color: GOLD,
  },
});

export default SpotlightOverlay;
