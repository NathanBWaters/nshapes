/** Clair-Obscur × Tabletop Storybook Spotlight Coach Overlay, PortalHost & HelpButton. */
import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  Platform, Pressable, ScrollView, StyleSheet, Text, View,
  useWindowDimensions, type StyleProp, type TextStyle, type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withRepeat,
  withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { PopIn, TactilePressable } from '@/adventure/components/ui';
import { FIGHTERS } from '@/adventure/data/fighters';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { CraftIcon, PaperSticker, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { ACCESSIBLE, BTN_PRESS, EASE, MS, OVERLAP, SCALE, SPRING, exitMs, reducedFadeMs, stayDelay, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import PointingHand from './PointingHand';
import { type ActiveSpotlightSession, useSpotlightOptional } from './SpotlightContext';
import {
  DEFAULT_CUTOUT, buildSpotlightSvgPath, computeScrimBands, padTargetRect,
  resolveCutoutRadius, resolveDialogueDock, resolveHandPlacement,
} from './geometry';
import type { TargetRect } from './types';

const COMBAT_SCRIM = 'rgba(28, 22, 16, 0.46)';
const MENU_SCRIM = 'rgba(46, 34, 20, 0.13)';
const SCRIM_TAP_DEBOUNCE_MS = 280;
const GOLD = PAPER.gold;
const TEXT_MAIN = '#FAF4E6';
const SHORT_SPEAKER: Record<string, string> = Object.fromEntries(FIGHTERS.map(f => [f.name, f.shortName]));

const CRAFT_ICON_GROUPS: readonly (readonly [CraftIconName, readonly IconName[]])[] = [
  ['swords', ['lorc/shield-reflect', 'lorc/crossed-swords', 'lorc/sword-clash', 'lorc/wolf-trap']],
  ['trophy', ['lorc/trophy']], ['book', ['lorc/open-book']], ['campfire', ['lorc/campfire']],
  ['target', ['lorc/archery-target']], ['shield', ['lorc/checked-shield', 'lorc/turtle-shell']],
  ['chest', ['lorc/locked-chest', 'skoll/open-treasure-chest']], ['skull', ['lorc/daemon-skull', 'lorc/skull-crack']],
  ['question', ['lorc/uncertainty']], ['star', ['lorc/flat-star']], ['heart', ['skoll/hearts', 'lorc/heart-inside']],
  ['coin', ['lorc/crown-coin']], ['lightbulb', ['lorc/light-bulb']], ['butterfly', ['lorc/clover']],
  ['recycle', ['lorc/recycle']], ['stopwatch', ['lorc/stopwatch']], ['flame', ['lorc/time-bomb']],
  ['gear', ['lorc/gems', 'lorc/gear-hammer', 'lorc/anvil']], ['owl', ['caro-asercion/barn-owl']],
  ['jester', ['delapouite/card-joker']], ['warning-tri', ['lorc/cross-mark']],
  ['sparkles', ['lorc/crystal-shine', 'lorc/crystal-bars', 'lorc/star-swirl', 'lorc/tree-branch', 'delapouite/sparkles', 'delapouite/falling-star', 'delapouite/pinata']],
];
const STEP_CRAFT_ICON_MAP: Partial<Record<IconName, CraftIconName>> = Object.fromEntries(
  CRAFT_ICON_GROUPS.flatMap(([craft, icons]) => icons.map(icon => [icon, craft]))
);

const isSvg = (c: unknown) => typeof c === 'function' || typeof c === 'string' || (typeof c === 'object' && c !== null);
const HAS_PTR_SVG = isSvg(Svg) && isSvg(Path);
const HAS_STAPLE_SVG = isSvg(Svg) && isSvg(Rect) && isSvg(Circle);
const HAS_STAPLE_GRAD = isSvg(Defs) && isSvg(LinearGradient) && isSvg(Stop);

const GoldScoutSwordsIcon: React.FC<{ size?: number }> = ({ size = 18 }) =>
  HAS_PTR_SVG ? (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        <Path d="M 4 4 L 8.5 5.2 L 19.6 16.3 L 16.8 19.1 L 5.7 8 Z" fill="#FFE46B" stroke="#6E4810" strokeWidth={1.3} strokeLinejoin="round" />
        <Path d="M 20 4 L 15.5 5.2 L 4.4 16.3 L 7.2 19.1 L 18.3 8 Z" fill="#F6CA32" stroke="#6E4810" strokeWidth={1.3} strokeLinejoin="round" />
        <Path d="M 3.2 14.8 L 9.2 20.8 M 20.8 14.8 L 14.8 20.8" stroke="#D49C1C" strokeWidth={2.2} strokeLinecap="round" />
        <Path d="M 14.2 12.6 Q 17.8 9.6 21.4 12.6 Q 17.8 15.6 14.2 12.6 Z" fill="#FFF7D6" stroke="#6E4810" strokeWidth={1.1} />
        {isSvg(Circle) && <Circle cx={17.8} cy={12.6} r={1.35} fill="#23303E" />}
      </Svg>
    </View>
  ) : <CraftIcon name="swords" size={size} />;

const BrassCardStaple: React.FC<{ side: 'left' | 'right'; uid: string }> = ({ side, uid }) => {
  const gradId = `sp-brass-${side}-${uid}`;
  return (
    <View pointerEvents="none" style={[st.brassStapleHost, side === 'left' ? st.brassStapleLeft : st.brassStapleRight]}>
      {HAS_STAPLE_SVG ? (
        <Svg width={20} height={10} viewBox="0 0 20 10">
          {HAS_STAPLE_GRAD && (
            <Defs><LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
              {[['0', '#FFF0B0'], ['0.48', '#E6B645'], ['1', '#8F6218']].map(([o, c]) => <Stop key={o} offset={o} stopColor={c} />)}
            </LinearGradient></Defs>
          )}
          {[2.4, 17.6].map(cx => <Circle key={cx} cx={cx} cy={5.1} r={1.4} fill="#0A1018" fillOpacity={0.78} />)}
          <Rect x={2.2} y={4.4} width={15.6} height={3.1} rx={1.3} fill="#090F17" fillOpacity={0.42} />
          <Rect x={1.8} y={3.1} width={16.4} height={3} rx={1.3} fill={HAS_STAPLE_GRAD ? `url(#${gradId})` : '#E2B444'} stroke="#6C4910" strokeWidth={0.7} />
          {isSvg(Line) && <Line x1={3.5} y1={3.9} x2={16.5} y2={3.9} stroke="#FFFBE0" strokeOpacity={0.85} strokeWidth={0.75} strokeLinecap="round" />}
        </Svg>
      ) : <View style={st.brassStapleFallback} />}
    </View>
  );
};

const ARROW_SHAFTS = [
  { stroke: '#2A1B08', strokeOpacity: 0.25, strokeWidth: 4.6, transform: 'translate(1.5, 2.5)' },
  { stroke: '#6E4912', strokeWidth: 4.4 },
  { stroke: '#F8D562', strokeWidth: 2.4 },
];

const SpotlightCurvedArrow: React.FC<{
  hole: TargetRect; screen: { width: number; height: number };
  dockVertical: 'top' | 'bottom'; dockEdgeOffset: number; cardHeight: number;
}> = ({ hole, screen, dockVertical, dockEdgeOffset, cardHeight }) => {
  if (!HAS_PTR_SVG) return null;
  const estCardH = cardHeight > 40 ? cardHeight : 154;
  const isB = dockVertical === 'bottom';
  const sign = isB ? 1 : -1;
  const edgeY = isB ? hole.y + hole.height : hole.y;
  const gap = isB ? screen.height - dockEdgeOffset - estCardH - edgeY : edgeY - (dockEdgeOffset + estCardH);
  const span = Math.min(gap - 10, 96);
  if (gap < 34 || span < 26) return null;

  const [y1, y0] = [edgeY + sign * 5, edgeY + sign * span];
  const x0 = Math.min(screen.width - 42, Math.max(isB ? 132 : 48, hole.x + hole.width * (isB ? 0.85 : 0.8)));
  const x1 = Math.min(screen.width - (isB ? 60 : 54), Math.max(48, hole.x + hole.width * (isB ? 0.77 : 0.72)));
  const [c1x, c1y] = [Math.min(screen.width - (isB ? 28 : 24), x0 + (isB ? 9 : 14)), y0 - sign * span * (isB ? 0.42 : 0.38)];
  const [c2x, c2y] = [Math.min(screen.width - (isB ? 32 : 24), x1 + (isB ? 22 : 20)), y1 + sign * span * 0.36];
  const len = Math.max(0.001, Math.hypot(x1 - c2x, y1 - c2y));
  const [ux, uy] = [(x1 - c2x) / len, (y1 - c2y) / len];
  const f = (n: number) => n.toFixed(1);
  const shaftD = `M ${f(x0)} ${f(y0)} C ${f(c1x)} ${f(c1y)} ${f(c2x)} ${f(c2y)} ${f(x1 - ux * 9)} ${f(y1 - uy * 9)}`;
  const [wbX, wbY] = [x1 - ux * 13, y1 - uy * 13];
  const headD = `M ${f(x1 + ux * 2)} ${f(y1 + uy * 2)} L ${f(wbX - uy * 7.5)} ${f(wbY + ux * 7.5)} L ${f(x1 - ux * 9.5)} ${f(y1 - uy * 9.5)} L ${f(wbX + uy * 7.5)} ${f(wbY - ux * 7.5)} Z`;

  return (
    <View testID="spotlight-pointer-arrow" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={screen.width} height={screen.height} style={StyleSheet.absoluteFill}>
        {ARROW_SHAFTS.map((s, i) => <Path key={i} d={shaftD} fill="none" strokeDasharray="7 6" strokeLinecap="round" {...s} />)}
        <Path d={headD} fill="#2A1B08" fillOpacity={0.25} transform="translate(1.5, 2.5)" />
        <Path d={headD} fill="#F8D562" stroke="#6E4912" strokeWidth={1.6} strokeLinejoin="round" />
      </Svg>
    </View>
  );
};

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

const SpotlightStepDot: React.FC<{ active: boolean; past: boolean; reduced: boolean }> = ({ active, past, reduced }) => {
  const scaleX = useSharedValue(active ? 2.4 : 1);
  useEffect(() => {
    cancelAnimation(scaleX);
    const target = active ? 2.4 : 1;
    scaleX.value = reduced ? target : withTiming(target, { duration: MS.feedback, easing: EASE.ui });
    return () => cancelAnimation(scaleX);
  }, [active, reduced, scaleX]);
  const animStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: scaleX.value }] }));
  return (
    <Animated.View
      style={[
        st.dot,
        active && st.dotActive,
        !active && past && st.dotPast,
        animStyle,
      ]}
    />
  );
};

const renderStepIcon = (icon?: IconName) => {
  const craft = icon ? STEP_CRAFT_ICON_MAP[icon] : 'swords';
  if (craft === 'swords') return <GoldScoutSwordsIcon size={18} />;
  if (craft) return <CraftIcon name={craft} size={17} />;
  return icon ? <Icon name={icon} size={14} color={GOLD} noShadow /> : <GoldScoutSwordsIcon size={18} />;
};

const slop = (x: number) => ({ top: 8, bottom: 8, left: x, right: x });
const cancelValues = (...vals: SharedValue<number>[]) => vals.forEach(cancelAnimation);
const fadeTo = (to: number, duration: number, easing = EASE.ui, delay = 0, cb?: (finished?: boolean) => void) => {
  const anim = stayTiming(to, { duration, easing }, cb);
  return delay > 0 ? stayDelay(delay, anim) : anim;
};

export const SpotlightOverlay: React.FC = () => {
  const spotlight = useSpotlightOptional();
  const stapleUid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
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
        cardY.value = reducedMotion ? 0 : (session.speakerPosition === 'combat-top-left' ? -12 : 12);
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

    const slideOut = (renderedSession?.speakerPosition ?? 'menu-bottom-right') === 'combat-top-left' ? -10 : 10;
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
      cardY.value = withTiming(slideOut, { duration: contentOut, easing: ease });
      cardS.value = withTiming(0.95, { duration: contentOut, easing: ease });
    }
    if (!exitSettled) {
      timersRef.current.exit = setTimeout(finishExitOnce, lead + scrimOut + OVERLAP.uiContentMs);
    }
  }, [liveVisible, session, renderedSession?.speakerPosition, reducedMotion, clearTimer, finishExit, scrimO, ringO, cardO, cardY, cardS, textO, textY, nodY]);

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
          if (dir === 'left' && !session?.isFirst) spotlight?.back();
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
    const dock = resolveDialogueDock(activeSession.speakerPosition, hole, screen, insets, {
      cardHeight: dialogueHeight > 40 ? dialogueHeight : undefined,
    });
    const isTapTarget = activeSession.step.interaction === 'tap-target' && Boolean(hole);
    return {
      hole, dock, isTapTarget,
      svgPath: buildSpotlightSvgPath(screen, hole),
      hand: isTapTarget && hole ? resolveHandPlacement(hole, screen, dock, activeSession.step.handDirection) : null,
      scrimBands: isTapTarget && hole ? computeScrimBands(hole, screen) : null,
    };
  }, [activeSession, screen, insets, dialogueHeight]);

  if (!spotlight || !activeSession || !layout) return null;
  const { hole: resolvedHole, dock, isTapTarget, svgPath, hand, scrimBands } = layout;

  const { step, stepIndex, totalSteps, isFirst, isLast } = activeSession;
  const isNonBlocking = Boolean(activeSession.nonBlocking);
  const scrimFill = activeSession.tour.category === 'combat' ? COMBAT_SCRIM : MENU_SCRIM;
  const ctaLabel = isLast && (!step.ctaLabel || step.ctaLabel === 'Next') ? 'Got it!' : (step.ctaLabel ?? 'Next');
  const speakerShort = SHORT_SPEAKER[activeSession.speaker] ?? activeSession.speaker;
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

  const isShort = screen.width > screen.height && screen.height < 500;
  const compactPhone = screen.width < 390;
  const compactFooter = screen.width < 400 || isShort || Boolean(dock.maxWidth && dock.maxWidth < 340);
  const avatarSize = isShort ? 54 : compactPhone ? 76 : 104;
  const titleFontSize = scaleText(isShort ? 13.5 : 15, textScale);
  const bodyFontSize = scaleText(isShort ? 11.5 : 12.5, textScale);
  const maxCardHeight = Math.max(110, screen.height - insets.top - insets.bottom - 16);
  const prefBottom = Math.max(10, insets.bottom + 10) + (dock.vertical === 'bottom' && !isShort && activeSession.tour.category !== 'combat' ? 60 : 0);
  const maxSafeBottom = dock.vertical === 'bottom' && resolvedHole
    ? Math.max(10, screen.height - (resolvedHole.y + resolvedHole.height + 28) - (dialogueHeight > 40 ? dialogueHeight : 156))
    : prefBottom;
  const dockEdgeOffset = dock.vertical === 'bottom' ? Math.min(prefBottom, maxSafeBottom) : dock.edgeOffset;
  const dockStyle: ViewStyle = {
    left: Math.max(10, insets.left + 8), right: Math.max(10, insets.right + 8),
    alignItems: dock.horizontal === 'left' ? 'flex-start' : dock.horizontal === 'right' ? 'flex-end' : 'center',
    [dock.vertical]: dockEdgeOffset,
  };
  const coachEmotion = !step.mood || step.mood === 'curious' ? 'aha_hint' : undefined;

  const avatarNode = (
    <Animated.View testID={`spotlight-speaker-${dock.avatarSide}`} style={[st.avatarWrap, dock.avatarSide === 'right' ? { marginLeft: -8 } : { marginRight: -8 }, nodAnim]}>
      <View testID="spotlight-avatar-circle" style={[st.avatarFrame, { width: avatarSize, height: Math.round(avatarSize * 0.92) }]}>
        <LivingBreath seedKey={`spotlight-${activeSession.speaker}`} size={avatarSize} amplitude={0.022}>
          <PaperSticker borderPx={2.6} showShadow>
            <FighterAvatar
              character={activeSession.speaker} size={avatarSize} mood={coachEmotion ? 'idle' : step.mood} emotion={coachEmotion}
              animate={false} lightweight closeup="face" paperCutout={false} showStandeeBase={false}
            />
          </PaperSticker>
        </LivingBreath>
      </View>
      <View style={[st.speakerTag, { transform: [{ rotate: dock.avatarSide === 'right' ? '-3.5deg' : '3.5deg' }] }, isShort && { minWidth: 48, paddingHorizontal: 7, paddingVertical: 2.5 }]}>
        <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={4} />
        <View pointerEvents="none" style={st.speakerTagStitch} />
        <Text style={st.speakerTagText} numberOfLines={1}>{speakerShort}</Text>
      </View>
    </Animated.View>
  );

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
                    {renderStepIcon(step.icon)}
                    <Text style={st.coopTipEyebrow} numberOfLines={1}>{step.badge ?? 'CO-OP TIP'}</Text>
                    {totalSteps > 1 && <Text style={st.stepCounter}>{stepIndex + 1}/{totalSteps}</Text>}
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
    <View testID={exiting ? 'spotlight-overlay-exiting' : 'spotlight-overlay'} pointerEvents={exiting ? 'none' : 'box-none'} style={[StyleSheet.absoluteFill, st.root]}>
      <Animated.View testID="spotlight-cutout" pointerEvents="none" style={[StyleSheet.absoluteFill, scrimAnim]}>
        <Svg width={screen.width} height={screen.height} style={StyleSheet.absoluteFill}>
          <Path d={svgPath} fill={scrimFill} fillRule="evenodd" />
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
        {hand
          ? <PointingHand x={hand.x} y={hand.y} direction={hand.direction} active={!exiting} />
          : resolvedHole && <SpotlightCurvedArrow hole={resolvedHole} screen={screen} dockVertical={dock.vertical} dockEdgeOffset={dockEdgeOffset} cardHeight={dialogueHeight} />}
      </Animated.View>

      <Animated.View testID="spotlight-dialogue" accessibilityRole="alert" pointerEvents="box-none" style={[st.dockWrap, dockStyle, cardAnim]}>
        <View
          onLayout={e => setDialogueHeight(prev => {
            const h = Math.ceil(e.nativeEvent.layout.height);
            return h > 40 && Math.abs(h - prev) > 2 ? h : prev;
          })}
          style={[st.dialogueRow, dock.maxWidth ? { maxWidth: dock.maxWidth } : null, dock.vertical === 'top' && { alignItems: 'flex-start' }, dock.avatarSide === 'right' && { justifyContent: 'flex-end' }]}
        >
          {dock.avatarSide === 'left' && avatarNode}
          <View style={[st.cardOuter, { maxHeight: maxCardHeight }]}>
            {(['left', 'right'] as const).map(side => <BrassCardStaple key={side} side={side} uid={stapleUid} />)}
            <View style={[st.card, { maxHeight: maxCardHeight }]}>
              <PaperTextureLayer tone="navy" opacity={0.88} />
              <View pointerEvents="none" style={st.cardTopRim} />
              <View pointerEvents="none" style={st.cardStitch} />
              <View style={[st.cardInner, (isShort || compactPhone) && { paddingHorizontal: 11, paddingVertical: isShort ? 8 : 9, gap: isShort ? 4 : 5 }]}>
                <View style={st.headerRow}>
                  <View style={st.badgeGroup}>
                    {renderStepIcon(step.icon)}
                    <Text style={[st.eyebrow, compactPhone && { fontSize: 11, letterSpacing: 0.6 }]} numberOfLines={1}>{step.badge ?? (isTapTarget ? 'YOUR TURN' : 'GUIDE')}</Text>
                    {totalSteps > 1 && <Text style={st.stepCounter}>{stepIndex + 1}/{totalSteps}</Text>}
                  </View>
                  <TactilePressable
                    testID="spotlight-skip" onPress={spotlight.skip} hitSlop={slop(10)}
                    pressScale={BTN_PRESS.scale} translateY={BTN_PRESS.smallTranslateY}
                    style={[st.skipPillTouch, compactPhone && { minWidth: 44 }]} accessibilityRole="button" accessibilityLabel="Skip this guide"
                  >
                    <View style={[st.creamPill, { minHeight: 28, paddingHorizontal: compactPhone ? 9 : 11, paddingVertical: 3 }]}>
                      <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={999} />
                      <Text style={st.skipPillText}>Skip</Text>
                    </View>
                  </TactilePressable>
                </View>

                <ScrollView style={st.copyScroll} bounces={false}>
                  <Animated.View style={[st.copyWrap, textAnim]}>
                    <Text style={[st.title, { fontSize: titleFontSize, lineHeight: Math.round(titleFontSize * 1.25) }]}>{step.title}</Text>
                    <Text style={[st.body, { fontSize: bodyFontSize, lineHeight: Math.round(bodyFontSize * 1.35) }]}>{step.body}</Text>
                  </Animated.View>
                </ScrollView>

                {totalSteps > 1 && (
                  <View style={st.dotsRow}>
                    {Array.from({ length: totalSteps }).map((_, i) => (
                      <SpotlightStepDot key={i} active={i === stepIndex} past={i < stepIndex} reduced={reducedMotion} />
                    ))}
                  </View>
                )}

                <View style={[st.footerRow, compactFooter && { gap: 4 }]}>
                  <PaperBtn
                    testID="spotlight-exit-all" onPress={spotlight.exitAllTutorials} label="Turn off tips"
                    accessibilityLabel="Turn off all tips — re-enable anytime in Settings"
                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} activeOpacity={0.78} tone="cream"
                    style={[st.creamPill, st.exitAllBtn, compactFooter && { flexShrink: 0, minHeight: 30, paddingHorizontal: 8, paddingVertical: 3 }]}
                    textStyle={[st.exitAllText, compactFooter && { fontSize: 11 }]}
                  />
                  <View style={[st.ctaGroup, compactFooter && { gap: 4 }]}>
                    {!isFirst && (
                      <PopIn delay={0}>
                        <PaperBtn
                          testID="spotlight-back" onPress={() => { if (!busy) spotlight.back(); }}
                          label="Back" accessibilityLabel="Previous step"
                          hitSlop={{ top: 7, bottom: 7, left: 6, right: 6 }}
                          style={[st.backBtn, compactFooter && { minHeight: 32, paddingHorizontal: 8, paddingVertical: 4 }]}
                          textStyle={[st.backBtnText, compactFooter && { fontSize: 11 }]}
                        />
                      </PopIn>
                    )}
                    {isTapTarget ? (
                      <Animated.View testID="spotlight-tap-prompt" style={[st.tapPromptPill, compactFooter && { paddingHorizontal: 7, paddingVertical: 4 }, nudgeTap && st.tapPromptNudge, nudgeAnim]}>
                        <CraftIcon name="target" size={14} />
                        <Text style={st.tapPromptText} numberOfLines={1}>{nudgeTap ? 'Tap lit spot!' : 'Tap it!'}</Text>
                      </Animated.View>
                    ) : (
                      <PaperBtn
                        testID="spotlight-next" onPress={() => { if (!busy) spotlight.next(); }}
                        label={ctaLabel} accessibilityLabel={ctaLabel} activeOpacity={0.85}
                        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                        tone="cream" textureOpacity={0.28} blendMode="multiply" textureRadius={9}
                        stitchStyle={st.nextBtnStitch} style={[st.nextBtn, compactFooter && { paddingHorizontal: 10 }]}
                        textStyle={[st.nextBtnText, compactFooter && { fontSize: 12 }]}
                      />
                    )}
                  </View>
                </View>
              </View>
            </View>
          </View>
          {dock.avatarSide === 'right' && avatarNode}
        </View>
      </Animated.View>
    </View>
  );
};

export const SpotlightPortalHost: React.FC<{ active?: boolean }> = ({ active = true }) => {
  const spotlight = useSpotlightOptional();
  const register = spotlight?.registerPortalHost;
  const unregister = spotlight?.unregisterPortalHost;
  const hostId = useId();
  useEffect(() => {
    if (!register || !unregister || !active) return;
    register(hostId);
    return () => unregister(hostId);
  }, [register, unregister, active, hostId]);
  return spotlight && active && spotlight.activePortalHostId === hostId ? <SpotlightOverlay /> : null;
};

export const SpotlightHelpButton: React.FC<{
  tourId: string; label?: string; compact?: boolean; dark?: boolean; testID?: string;
}> = ({ tourId, label, compact = false, dark = false, testID = `spotlight-help-${tourId}` }) => {
  const spotlight = useSpotlightOptional();
  if (!spotlight) return null;
  return (
    <PaperBtn
      testID={testID}
      onPress={() => {
        sfx('click');
        spotlight.triggerTour(tourId, { force: true });
      }}
      label={!compact ? label : undefined}
      accessibilityLabel={label ? `Guide: ${label}` : 'Show walkthrough guide'}
      hitSlop={slop(8)} tone={dark ? 'navy' : 'cream'} textureOpacity={0.46}
      stitchStyle={[st.helpBtnStitch, dark && { borderColor: 'rgba(246, 208, 108, 0.55)' }]}
      icon={<CraftIcon name="question" size={compact ? 17 : 18} />}
      style={[st.helpBtn, compact && { width: 34, height: 34, paddingHorizontal: 0, paddingVertical: 0 }, dark && st.helpBtnDark, Platform.OS === 'web' && ({ cursor: 'pointer' } as object)]}
      textStyle={[st.helpBtnText, dark && { color: GOLD }]}
    />
  );
};

const stitch = (inset: number, borderRadius: number, borderWidth: number, borderColor: string): ViewStyle => ({
  position: 'absolute', top: inset, right: inset, bottom: inset, left: inset,
  borderRadius, borderWidth, borderStyle: 'dashed', borderColor,
});
const ROW: ViewStyle = { flexDirection: 'row', alignItems: 'center' };
const CENTER: ViewStyle = { alignItems: 'center', justifyContent: 'center' };
const REL_HIDDEN: ViewStyle = { position: 'relative', overflow: 'hidden' };
const PILL_BORDER: ViewStyle = { borderWidth: 1.5, borderBottomWidth: 2.5 };

const st = StyleSheet.create({
  root: { zIndex: 9990, elevation: 9990 },
  ringAnchor: { position: 'absolute', zIndex: 9992 },
  ringOuterGlow: {
    margin: -5, borderWidth: 2, borderColor: 'rgba(248, 212, 84, 0.42)',
    ...(Platform.OS === 'web' ? ({ boxShadow: '0 0 18px rgba(248, 208, 68, 0.44), 0 0 6px rgba(255, 240, 168, 0.62)' } as object) : {}),
  },
  ringInner: { borderWidth: 1.75, borderColor: 'rgba(244, 198, 52, 0.88)' },
  dockWrap: { position: 'absolute', left: 10, right: 10, zIndex: 9996, alignItems: 'center' },
  dialogueRow: { width: '100%', maxWidth: 460, flexDirection: 'row', alignItems: 'flex-end', gap: 6 },
  avatarWrap: { alignItems: 'center', flexShrink: 0, paddingBottom: 2, zIndex: 6 },
  avatarFrame: { ...CENTER, overflow: 'visible' },
  speakerTag: {
    ...REL_HIDDEN, minWidth: 60, marginTop: -12, paddingHorizontal: 11, paddingVertical: 3.5, borderRadius: 4,
    backgroundColor: PAPER.cream, borderWidth: 1.25, borderBottomWidth: 2.5, borderColor: '#C9B490', borderBottomColor: '#A88E66',
    shadowColor: '#1B140F', shadowOpacity: 0.28, shadowRadius: 5, shadowOffset: { width: 0, height: 2.5 }, elevation: 5,
  },
  speakerTagStitch: stitch(2, 2.5, 0.9, 'rgba(122, 92, 54, 0.34)'),
  speakerTagText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, textAlign: 'center', letterSpacing: 0.3 },
  cardOuter: { flex: 1, minWidth: 0, position: 'relative', overflow: 'visible' },
  brassStapleHost: { ...CENTER, position: 'absolute', width: 20, height: 10, zIndex: 12 },
  brassStapleLeft: { top: 46, left: -6, transform: [{ rotate: '-18deg' }] },
  brassStapleRight: { bottom: 20, right: -6, transform: [{ rotate: '14deg' }] },
  brassStapleFallback: { width: 14, height: 3.5, borderRadius: 1.5, backgroundColor: '#E2B444', borderWidth: 0.75, borderColor: '#6C4910' },
  card: { ...REL_HIDDEN, flexShrink: 1, minWidth: 0, backgroundColor: '#1F2E42', borderRadius: 15, borderWidth: 2, borderBottomWidth: 4, borderColor: '#131D2B', ...PAPER_SHADOW.lg },
  cardTopRim: { position: 'absolute', top: 0, left: 0, right: 0, height: 1.5, backgroundColor: 'rgba(255, 248, 225, 0.16)', zIndex: 2 },
  cardStitch: stitch(4, 11, 1.35, 'rgba(246, 208, 108, 0.76)'),
  cardInner: { flexShrink: 1, minHeight: 0, paddingHorizontal: 13, paddingVertical: 10, gap: 5 },
  copyScroll: { flexShrink: 1, minHeight: 0 },
  headerRow: { ...ROW, justifyContent: 'space-between', gap: 8 },
  badgeGroup: { ...ROW, flex: 1, minWidth: 0, gap: 5 },
  eyebrow: { flexShrink: 1, fontSize: 11, fontWeight: '900', letterSpacing: 1.0, color: GOLD, textTransform: 'uppercase' },
  stepCounter: { fontSize: 11, fontWeight: '800', color: '#B8C4D4', fontVariant: ['tabular-nums'] },
  creamPill: { ...PILL_BORDER, ...REL_HIDDEN, justifyContent: 'center', borderRadius: 999, borderColor: PAPER.kraftDark, backgroundColor: PAPER.cream },
  skipPillTouch: { ...CENTER, minHeight: 44, minWidth: 52, marginVertical: -9 },
  skipPillText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
  copyWrap: { gap: 3 },
  title: { fontWeight: '900', color: TEXT_MAIN, lineHeight: 20 },
  body: { fontWeight: '600', color: '#EDE6D6' },
  dotsRow: { ...ROW, gap: 9, marginTop: 1, paddingHorizontal: 3 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: 'rgba(247, 240, 225, 0.24)' },
  dotActive: { backgroundColor: GOLD },
  dotPast: { backgroundColor: 'rgba(242, 199, 68, 0.55)' },
  footerRow: { ...ROW, justifyContent: 'space-between', gap: 6, marginTop: 2 },
  exitAllBtn: { flexShrink: 1, minWidth: 44, minHeight: 30, paddingVertical: 4, paddingHorizontal: 10 },
  exitAllText: { fontSize: 11, fontWeight: '900', color: PAPER.ink },
  ctaGroup: { ...ROW, gap: 6, flexShrink: 0 },
  backBtn: { ...PILL_BORDER, minWidth: 44, minHeight: 32, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 10, paddingVertical: 5, borderRadius: 10, borderColor: 'rgba(247, 240, 225, 0.36)', backgroundColor: 'rgba(247, 240, 225, 0.12)' },
  backBtnText: { fontSize: 11, fontWeight: '800', color: TEXT_MAIN },
  nextBtn: { ...REL_HIDDEN, minWidth: 48, minHeight: 34, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 5, borderRadius: 10, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.goldDark, backgroundColor: GOLD },
  nextBtnStitch: stitch(2.5, 8, 1, 'rgba(92, 61, 20, 0.45)'),
  nextBtnText: { fontSize: 12.5, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.25 },
  tapPromptPill: { ...ROW, gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: 'rgba(242, 199, 68, 0.16)', borderWidth: 1.5, borderStyle: 'dashed', borderColor: 'rgba(242, 199, 68, 0.8)' },
  tapPromptNudge: { backgroundColor: 'rgba(242, 199, 68, 0.28)', borderColor: GOLD },
  tapPromptText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: GOLD },
  helpBtn: { ...ROW, ...CENTER, ...REL_HIDDEN, gap: 4, minWidth: 34, minHeight: 34, paddingHorizontal: 9, paddingVertical: 5, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.8, borderColor: '#C5AF8E', borderBottomColor: '#987E5C', backgroundColor: PAPER.creamDeep, ...PAPER_SHADOW.sm },
  helpBtnDark: { backgroundColor: PAPER.navy, borderColor: GOLD, borderBottomColor: PAPER.goldEdge },
  helpBtnStitch: stitch(2.5, 999, 1, 'rgba(116, 86, 52, 0.42)'),
  helpBtnText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: PAPER.ink },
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
