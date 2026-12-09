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
import { Circle, Defs, Line, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Icon, { type IconName } from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { LivingBreath } from '@/adventure/components/CompanionBubble';
import { FIGHTERS } from '@/adventure/data/fighters';
import { sfx } from '@/audio';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useAppActive } from '@/hooks/useAppActive';
import { KEY_PRIORITY, useKeyboardNav } from '@/hooks/useKeyboardNav';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { CraftIcon, PaperSticker, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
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

const COMBAT_SCRIM_COLOR = 'rgba(28, 22, 16, 0.46)';
const MENU_SCRIM_COLOR = 'rgba(46, 34, 20, 0.13)';
const SCRIM_TAP_DEBOUNCE_MS = 280;
const CARD_BG = '#1F2E42';
const CARD_BORDER = '#131D2B';
const GOLD = PAPER.gold;
const TEXT_MAIN = '#FAF4E6';
const TEXT_BODY = '#EDE6D6';
const TEXT_MUTED = '#B8C4D4';
const TEXT_EXIT = PAPER.ink;

const SHORT_SPEAKER_NAME: Record<string, string> = Object.fromEntries(
  FIGHTERS.map(f => [f.name, f.shortName])
);

const STEP_CRAFT_ICON_MAP: Partial<Record<IconName, CraftIconName>> = {
  'lorc/shield-reflect': 'swords',
  'lorc/crossed-swords': 'swords',
  'lorc/sword-clash': 'swords',
  'lorc/wolf-trap': 'swords',
  'lorc/trophy': 'trophy',
  'lorc/open-book': 'book',
  'lorc/campfire': 'campfire',
  'lorc/archery-target': 'target',
  'lorc/checked-shield': 'shield',
  'lorc/turtle-shell': 'shield',
  'lorc/locked-chest': 'chest',
  'skoll/open-treasure-chest': 'chest',
  'lorc/daemon-skull': 'skull',
  'lorc/skull-crack': 'skull',
  'lorc/uncertainty': 'question',
  'lorc/flat-star': 'star',
  'skoll/hearts': 'heart',
  'lorc/heart-inside': 'heart',
  'lorc/crown-coin': 'coin',
  'lorc/light-bulb': 'lightbulb',
  'lorc/clover': 'butterfly',
  'lorc/recycle': 'recycle',
  'lorc/stopwatch': 'stopwatch',
  'lorc/time-bomb': 'flame',
  'lorc/gems': 'gear',
  'lorc/gear-hammer': 'gear',
  'lorc/anvil': 'gear',
  'lorc/crystal-shine': 'sparkles',
  'lorc/crystal-bars': 'sparkles',
  'lorc/star-swirl': 'sparkles',
  'lorc/tree-branch': 'sparkles',
  'delapouite/sparkles': 'sparkles',
  'delapouite/falling-star': 'sparkles',
  'delapouite/pinata': 'sparkles',
  'caro-asercion/barn-owl': 'owl',
  'delapouite/card-joker': 'jester',
  'lorc/cross-mark': 'warning-tri',
};

function isSvgComp(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_POINTER_SVG = isSvgComp(Svg) && isSvgComp(Path);
const HAS_STAPLE_SVG = isSvgComp(Svg) && isSvgComp(Rect) && isSvgComp(Circle);
const HAS_STAPLE_GRAD = isSvgComp(Defs) && isSvgComp(LinearGradient) && isSvgComp(Stop);
const HAS_STAPLE_LINE = isSvgComp(Line);

/** Gleaming golden crossed-swords-with-eye emblem matching the golden SCOUT THE FOE eyebrow on dark navy cardstock (Ref 09). */
const GoldScoutSwordsIcon: React.FC<{ size?: number }> = ({ size = 18 }) =>
  HAS_POINTER_SVG ? (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} viewBox="0 0 24 24">
        {/* Crossed sunlit golden blades */}
        <Path
          d="M 4 4 L 8.5 5.2 L 19.6 16.3 L 16.8 19.1 L 5.7 8 Z"
          fill="#FFE46B"
          stroke="#6E4810"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        <Path
          d="M 20 4 L 15.5 5.2 L 4.4 16.3 L 7.2 19.1 L 18.3 8 Z"
          fill="#F6CA32"
          stroke="#6E4810"
          strokeWidth={1.3}
          strokeLinejoin="round"
        />
        {/* Golden crossguards & hilts */}
        <Path d="M 3.2 14.8 L 9.2 20.8 M 20.8 14.8 L 14.8 20.8" stroke="#D49C1C" strokeWidth={2.2} strokeLinecap="round" />
        {/* Scout eye gleam tucked on right */}
        <Path
          d="M 14.2 12.6 Q 17.8 9.6 21.4 12.6 Q 17.8 15.6 14.2 12.6 Z"
          fill="#FFF7D6"
          stroke="#6E4810"
          strokeWidth={1.1}
        />
        {isSvgComp(Circle) && <Circle cx={17.8} cy={12.6} r={1.35} fill="#23303E" />}
      </Svg>
    </View>
  ) : (
    <CraftIcon name="swords" size={size} />
  );

/** Realistic angled brass/gold wire pin piercing the navy Coach card edge (Ref 09). */
const BrassCardStaple: React.FC<{ side: 'left' | 'right'; uid: string }> = ({ side, uid }) => {
  const gradId = `sp-brass-${side}-${uid}`;
  return (
    <View
      pointerEvents="none"
      style={[
        st.brassStapleHost,
        side === 'left' ? st.brassStapleLeft : st.brassStapleRight,
      ]}
    >
      {HAS_STAPLE_SVG ? (
        <Svg width={20} height={10} viewBox="0 0 20 10">
          {HAS_STAPLE_GRAD && (
            <Defs>
              <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor="#FFF0B0" />
                <Stop offset="0.48" stopColor="#E6B645" />
                <Stop offset="1" stopColor="#8F6218" />
              </LinearGradient>
            </Defs>
          )}
          <Circle cx={2.4} cy={5.1} r={1.4} fill="#0A1018" fillOpacity={0.78} />
          <Circle cx={17.6} cy={5.1} r={1.4} fill="#0A1018" fillOpacity={0.78} />
          <Rect x={2.2} y={4.4} width={15.6} height={3.1} rx={1.3} fill="#090F17" fillOpacity={0.42} />
          <Rect
            x={1.8}
            y={3.1}
            width={16.4}
            height={3.0}
            rx={1.3}
            fill={HAS_STAPLE_GRAD ? `url(#${gradId})` : '#E2B444'}
            stroke="#6C4910"
            strokeWidth={0.7}
          />
          {HAS_STAPLE_LINE && (
            <Line
              x1={3.5}
              y1={3.9}
              x2={16.5}
              y2={3.9}
              stroke="#FFFBE0"
              strokeOpacity={0.85}
              strokeWidth={0.75}
              strokeLinecap="round"
            />
          )}
        </Svg>
      ) : (
        <View style={st.brassStapleFallback} />
      )}
    </View>
  );
};

/**
 * Hand-drawn curved dashed golden paper pointer arrow arcing cleanly through the
 * open right/mid gutter toward the spotlighted element (never slicing across
 * intermediate Bonus Challenge ribbons, matching Ref 09!).
 */
const SpotlightCurvedArrow: React.FC<{
  hole: TargetRect;
  screen: { width: number; height: number };
  dockVertical: 'top' | 'bottom';
  dockEdgeOffset: number;
  cardHeight: number;
}> = ({ hole, screen, dockVertical, dockEdgeOffset, cardHeight }) => {
  if (!HAS_POINTER_SVG) return null;

  const estCardH = cardHeight > 40 ? cardHeight : 154;
  let x0: number;
  let y0: number;
  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;
  let x1: number;
  let y1: number;

  if (dockVertical === 'bottom') {
    const cardTopY = screen.height - dockEdgeOffset - estCardH;
    const holeBottomY = hole.y + hole.height;
    const gap = cardTopY - holeBottomY;
    if (gap < 34) return null;
    // Cap the upward sweep cleanly inside the open upper-right gutter beneath the spotlight
    // (above Challenge ribbons on 09-summit-briefing, and anchored cleanly near the coach card
    // when the gap is tight) so the dashed golden shaft NEVER cuts through reward text!
    const arrowSpan = Math.min(gap - 10, 96);
    if (arrowSpan < 26) return null;
    y1 = holeBottomY + 5;
    y0 = holeBottomY + arrowSpan;
    x0 = Math.min(screen.width - 42, Math.max(132, hole.x + hole.width * 0.85));
    x1 = Math.min(screen.width - 60, Math.max(48, hole.x + hole.width * 0.77));
    c1x = Math.min(screen.width - 28, x0 + 9);
    c1y = y0 - arrowSpan * 0.42;
    c2x = Math.min(screen.width - 32, x1 + 22);
    c2y = y1 + arrowSpan * 0.36;
  } else {
    const cardBottomY = dockEdgeOffset + estCardH;
    const gap = hole.y - cardBottomY;
    if (gap < 34) return null;
    const arrowSpan = Math.min(gap - 10, 96);
    if (arrowSpan < 26) return null;
    y1 = hole.y - 5;
    y0 = hole.y - arrowSpan;
    x0 = Math.min(screen.width - 42, Math.max(48, hole.x + hole.width * 0.8));
    x1 = Math.min(screen.width - 54, Math.max(48, hole.x + hole.width * 0.72));
    c1x = Math.min(screen.width - 24, x0 + 14);
    c1y = y0 + arrowSpan * 0.38;
    c2x = Math.min(screen.width - 24, x1 + 20);
    c2y = y1 - arrowSpan * 0.36;
  }

  // Exact tangent angle at end of cubic Bezier (t = 1 -> direction from c2 to p3)
  const dx = x1 - c2x;
  const dy = y1 - c2y;
  const len = Math.max(0.001, Math.hypot(dx, dy));
  const ux = dx / len;
  const uy = dy / len;
  const px = -uy;
  const py = ux;

  // Back the dashed shaft off slightly so the arrowhead tip sits cleanly at (x1, y1)
  const shaftEndX = x1 - ux * 9;
  const shaftEndY = y1 - uy * 9;
  const shaftD = `M ${x0.toFixed(1)} ${y0.toFixed(1)} C ${c1x.toFixed(1)} ${c1y.toFixed(1)} ${c2x.toFixed(1)} ${c2y.toFixed(1)} ${shaftEndX.toFixed(1)} ${shaftEndY.toFixed(1)}`;

  const tipX = x1 + ux * 2;
  const tipY = y1 + uy * 2;
  const wingBaseX = x1 - ux * 13;
  const wingBaseY = y1 - uy * 13;
  const notchX = x1 - ux * 9.5;
  const notchY = y1 - uy * 9.5;
  const leftX = wingBaseX + px * 7.5;
  const leftY = wingBaseY + py * 7.5;
  const rightX = wingBaseX - px * 7.5;
  const rightY = wingBaseY - py * 7.5;
  const headD = `M ${tipX.toFixed(1)} ${tipY.toFixed(1)} L ${leftX.toFixed(1)} ${leftY.toFixed(1)} L ${notchX.toFixed(1)} ${notchY.toFixed(1)} L ${rightX.toFixed(1)} ${rightY.toFixed(1)} Z`;

  return (
    <View testID="spotlight-pointer-arrow" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Svg width={screen.width} height={screen.height} style={StyleSheet.absoluteFill}>
        {/* Soft warm cast shadow */}
        <Path
          d={shaftD}
          fill="none"
          stroke="#2A1B08"
          strokeOpacity={0.25}
          strokeWidth={4.6}
          strokeDasharray="7 6"
          strokeLinecap="round"
          transform="translate(1.5, 2.5)"
        />
        <Path
          d={headD}
          fill="#2A1B08"
          fillOpacity={0.25}
          transform="translate(1.5, 2.5)"
        />
        {/* Crisp warm sepia-gold hand-inked border */}
        <Path
          d={shaftD}
          fill="none"
          stroke="#6E4912"
          strokeWidth={4.4}
          strokeDasharray="7 6"
          strokeLinecap="round"
        />
        {/* Luminous honey-gold inner dashed stroke */}
        <Path
          d={shaftD}
          fill="none"
          stroke="#F8D562"
          strokeWidth={2.4}
          strokeDasharray="7 6"
          strokeLinecap="round"
        />
        {/* Sculpted paper arrowhead */}
        <Path
          d={headD}
          fill="#F8D562"
          stroke="#6E4912"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
};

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
  const rawOverlayId = useId();
  const stapleUid = rawOverlayId.replace(/[^a-zA-Z0-9_-]/g, '');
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
  const titleFontSize = scaleText(isShortLandscape ? 13.5 : 15, textScale);
  const bodyFontSize = scaleText(isShortLandscape ? 11.5 : 12.5, textScale);
  const compactPhone = screen.width < 350;
  const compactFooter = compactPhone || isShortLandscape || Boolean(dock.maxWidth && dock.maxWidth < 340);
  const avatarSize = isShortLandscape ? 54 : compactPhone ? 74 : 104;
  const avatarFrameWidth = avatarSize;
  const avatarFrameHeight = Math.round(avatarSize * 0.92);
  const maxCardHeight = Math.max(110, screen.height - insets.top - insets.bottom - 16);
  const estDialogueH = dialogueHeight > 40 ? dialogueHeight : 156;
  // Lift menu bottom coach cleanly ABOVE the ~66px bottom BACK/FIGHT footer bar
  // while never colliding into the spotlighted hole above it.
  const preferredBottomOffset =
    dock.vertical === 'bottom' && !isShortLandscape && activeSession.tour.category !== 'combat'
      ? Math.max(70, insets.bottom + 70)
      : Math.max(10, insets.bottom + 10);
  const maxSafeBottomOffset =
    dock.vertical === 'bottom' && resolvedHole
      ? Math.max(10, screen.height - (resolvedHole.y + resolvedHole.height + 28) - estDialogueH)
      : preferredBottomOffset;
  const dockEdgeOffset =
    dock.vertical === 'bottom'
      ? Math.min(preferredBottomOffset, maxSafeBottomOffset)
      : dock.edgeOffset;
  const dockStyle =
    dock.vertical === 'top'
      ? { ...dockHorizontalInsets, top: dockEdgeOffset, alignItems: dockAlign as 'flex-start' | 'center' | 'flex-end' }
      : { ...dockHorizontalInsets, bottom: dockEdgeOffset, alignItems: dockAlign as 'flex-start' | 'center' | 'flex-end' };
  // Friendly wide-eyed smiling coach face (NEVER angry furrowed `focused` brows on `'curious'` steps!)
  const coachEmotion = !step.mood || step.mood === 'curious' ? 'aha_hint' : undefined;

  const avatarNode = (
    <Animated.View
      testID={`spotlight-speaker-${dock.avatarSide}`}
      style={[
        st.avatarWrap,
        dock.avatarSide === 'right' ? st.avatarWrapRight : st.avatarWrapLeft,
        nodAnim,
      ]}
    >
      <View
        testID="spotlight-avatar-circle"
        style={[st.avatarFrame, { width: avatarFrameWidth, height: avatarFrameHeight }]}
      >
        <LivingBreath
          seedKey={`spotlight-${activeSession.speaker}`}
          size={avatarSize}
          amplitude={0.022}
        >
          <PaperSticker borderPx={2.6} showShadow>
            <FighterAvatar
              character={activeSession.speaker}
              size={avatarSize}
              mood={coachEmotion ? 'idle' : step.mood}
              emotion={coachEmotion}
              animate={false}
              lightweight
              closeup="face"
              paperCutout={false}
              showStandeeBase={false}
            />
          </PaperSticker>
        </LivingBreath>
      </View>
      <View
        style={[
          st.speakerTag,
          dock.avatarSide === 'right' ? st.speakerTagTiltLeft : st.speakerTagTiltRight,
          isShortLandscape && st.speakerTagCompact,
        ]}
      >
        <PaperTextureLayer tone="cream" opacity={0.5} borderRadius={4} />
        <View pointerEvents="none" style={st.speakerTagStitch} />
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
        ) : resolvedHole ? (
          <SpotlightCurvedArrow
            hole={resolvedHole}
            screen={screen}
            dockVertical={dock.vertical}
            dockEdgeOffset={dockEdgeOffset}
            cardHeight={dialogueHeight}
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
            <BrassCardStaple side="left" uid={stapleUid} />
            <BrassCardStaple side="right" uid={stapleUid} />
            <View style={[st.card, { maxHeight: maxCardHeight }]}>
              <PaperTextureLayer tone="navy" opacity={0.88} />
              <View pointerEvents="none" style={st.cardTopRim} />
              <View pointerEvents="none" style={st.cardStitch} />
              <View style={[st.cardInner, isShortLandscape && st.cardInnerCompact]}>
                {/* Header row: badge + step counter + Skip */}
                <View style={st.headerRow}>
                  <View style={st.badgeGroup}>
                    {(() => {
                      const mappedCraft = step.icon ? STEP_CRAFT_ICON_MAP[step.icon] : 'swords';
                      if (mappedCraft === 'swords') {
                        return <GoldScoutSwordsIcon size={18} />;
                      }
                      if (mappedCraft) {
                        return <CraftIcon name={mappedCraft} size={17} />;
                      }
                      return step.icon ? (
                        <Icon name={step.icon} size={14} color={GOLD} noShadow />
                      ) : (
                        <GoldScoutSwordsIcon size={18} />
                      );
                    })()}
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
                      <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={999} />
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
                    <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={999} />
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
                        <CraftIcon name="target" size={14} />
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
                        <PaperTextureLayer tone="cream" opacity={0.28} blendMode="multiply" borderRadius={9} />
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
      <PaperTextureLayer tone={dark ? 'navy' : 'cream'} opacity={0.46} borderRadius={999} />
      <View pointerEvents="none" style={[st.helpBtnStitch, dark && st.helpBtnStitchDark]} />
      <CraftIcon name="question" size={compact ? 17 : 18} />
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
    margin: -5,
    borderWidth: 2,
    borderColor: 'rgba(248, 212, 84, 0.42)',
    ...(Platform.OS === 'web'
      ? ({ boxShadow: '0 0 18px rgba(248, 208, 68, 0.44), 0 0 6px rgba(255, 240, 168, 0.62)' } as object)
      : {}),
  },
  ringInner: {
    borderWidth: 1.75,
    borderColor: 'rgba(244, 198, 52, 0.88)',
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
    gap: 6,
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
    zIndex: 6,
  },
  avatarWrapRight: {
    marginLeft: -8,
    marginRight: 0,
  },
  avatarWrapLeft: {
    marginRight: -8,
    marginLeft: 0,
  },
  avatarFrame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  speakerTag: {
    position: 'relative',
    minWidth: 60,
    marginTop: -12,
    paddingHorizontal: 11,
    paddingVertical: 3.5,
    borderRadius: 4,
    backgroundColor: PAPER.cream,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#C9B490',
    borderBottomColor: '#A88E66',
    shadowColor: '#1B140F',
    shadowOpacity: 0.28,
    shadowRadius: 5,
    shadowOffset: { width: 0, height: 2.5 },
    elevation: 5,
    overflow: 'hidden',
  },
  speakerTagStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderRadius: 2.5,
    borderWidth: 0.9,
    borderStyle: 'dashed',
    borderColor: 'rgba(122, 92, 54, 0.34)',
  },
  speakerTagTiltLeft: {
    transform: [{ rotate: '-3.5deg' }],
  },
  speakerTagTiltRight: {
    transform: [{ rotate: '3.5deg' }],
  },
  speakerTagCompact: {
    minWidth: 48,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
  },
  speakerTagText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
    letterSpacing: 0.3,
  },
  cardOuter: {
    flex: 1,
    minWidth: 0,
    position: 'relative',
    overflow: 'visible',
  },
  brassStapleHost: {
    position: 'absolute',
    width: 20,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
  brassStapleLeft: {
    top: 46,
    left: -6,
    transform: [{ rotate: '-18deg' }],
  },
  brassStapleRight: {
    bottom: 20,
    right: -6,
    transform: [{ rotate: '14deg' }],
  },
  brassStapleFallback: {
    width: 14,
    height: 3.5,
    borderRadius: 1.5,
    backgroundColor: '#E2B444',
    borderWidth: 0.75,
    borderColor: '#6C4910',
  },
  card: {
    position: 'relative',
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: CARD_BG,
    borderRadius: 15,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: CARD_BORDER,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  cardTopRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 248, 225, 0.16)',
    zIndex: 2,
  },
  cardStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 11,
    borderWidth: 1.35,
    borderStyle: 'dashed',
    borderColor: 'rgba(246, 208, 108, 0.76)',
  },
  cardInner: {
    flexShrink: 1,
    minHeight: 0,
    paddingHorizontal: 13,
    paddingVertical: 10,
    gap: 5,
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
    minWidth: 52,
    marginVertical: -9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipPillVisual: {
    position: 'relative',
    minHeight: 25,
    justifyContent: 'center',
    paddingHorizontal: 11,
    paddingVertical: 3,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    overflow: 'hidden',
  },
  skipPillText: {
    fontSize: 11,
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
    position: 'relative',
    flexShrink: 1,
    minHeight: 29,
    justifyContent: 'center',
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftDark,
    backgroundColor: PAPER.cream,
    overflow: 'hidden',
  },
  exitAllBtnCompact: {
    minHeight: 27,
    paddingHorizontal: 8,
    paddingVertical: 3,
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
    minHeight: 30,
    justifyContent: 'center',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: 'rgba(247, 240, 225, 0.36)',
    backgroundColor: 'rgba(247, 240, 225, 0.12)',
  },
  backBtnCompact: {
    minHeight: 28,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  backBtnText: {
    fontSize: 11,
    fontWeight: '800',
    color: TEXT_MAIN,
  },
  nextBtn: {
    position: 'relative',
    minHeight: 32,
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 3,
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
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 34,
    minHeight: 34,
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.8,
    borderColor: '#C5AF8E',
    borderBottomColor: '#987E5C',
    backgroundColor: PAPER.creamDeep,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  helpBtnCompact: {
    width: 34,
    height: 34,
    minWidth: 34,
    minHeight: 34,
    paddingHorizontal: 0,
    paddingVertical: 0,
  },
  helpBtnDark: {
    backgroundColor: PAPER.navy,
    borderColor: GOLD,
    borderBottomColor: PAPER.goldEdge,
  },
  helpBtnStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 999,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(116, 86, 52, 0.42)',
  },
  helpBtnStitchDark: {
    borderColor: 'rgba(246, 208, 108, 0.55)',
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
