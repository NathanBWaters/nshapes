import React, { memo, useEffect, useId } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Defs, LinearGradient, Polygon, Stop, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, IDLE_LOOP, MS, OVERLAP, STAYS } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_METRICS,
} from './nb3BattleUiAssets';
import { Nb3Image } from './Nb3Image';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_THEATER_SVG =
  isSvgEl(Svg) && isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop) && isSvgEl(Polygon);

export interface TheaterCurtainProps {
  /** Main content rendered inside the matte slate-navy spotlight theater. */
  children?: React.ReactNode;
  /** Optional hero standee or prize perched centered on top of the 2-tier corrugated golden pedestal. */
  stageContent?: React.ReactNode;
  /** Render the 2-tier corrugated scalloped golden cardstock pedestal beneath `stageContent`. Defaults to `true`. */
  showPedestal?: boolean;
  /** Pedestal width in px. Defaults to `230`. */
  pedestalWidth?: number;
  /** Render the warm golden volumetric theater spotlight cone & wooden stage floor. Defaults to `true`. */
  showSpotlight?: boolean;
  /** Render hanging cut-paper gold stars on strings, falling gold foil ribbons & 4-point sparkles. Defaults to `true`. */
  showStars?: boolean;
  /** Curtain drape thickness (`'full'` for full-screen reveals, `'compact'` for modals). Defaults to `'full'`. */
  curtainIntensity?: 'full' | 'compact';
  /** Render seamless matte slate-navy paper grain fallback when spotlight is disabled. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom seamless navy texture overlay. */
  textureOverlay?: React.ReactNode;
  /** False when theater is covered/offscreen so gentle spotlight breathe & star glints pause immediately. */
  isLive?: boolean;
  /** Play the grand pleated-curtain parting reveal on mount (automatically skipped under reduced motion). Defaults to `true`. */
  animateReveal?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export interface TheaterPedestalProps {
  width?: number;
  children?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

/**
 * 2-tier tiered corrugated-cardboard golden podium powered by genuine Nano Banana 3
 * extracted RGBA papercraft (`theater-pedestal.webp`), preserving embossed golden stars,
 * wavy corrugated kraft flute rim, scalloped golden apron, and warm studio contact shadow.
 */
export const TheaterPedestal: React.FC<TheaterPedestalProps> = memo(function TheaterPedestal({
  width = 230,
  children,
  style,
  testID,
}) {
  const h = Math.round(width / NB3_BATTLE_UI_METRICS.theaterPedestalAspect);

  return (
    <View testID={testID} style={[styles.pedestalHost, { width, minHeight: h }, style]}>
      <View pointerEvents="none" style={{ width, height: h }}>
        <Nb3Image
          source={NB3_BATTLE_UI_ASSETS.theaterPedestal}
          resizeMode="contain"
          accessibilityIgnoresInvertColors
          style={styles.fullImg}
        />
      </View>

      {children ? (
        <View style={[styles.pedestalContent, { bottom: Math.round(h * 0.62) }]}>
          {children}
        </View>
      ) : null}
    </View>
  );
});

/**
 * Deep matte slate-navy papercraft puppet-theater backdrop (`#1E2631`) powered by
 * registered Nano Banana 3 extracted RGBA layers (`08-reward-theater`):
 * - Layer 0 (`theater-bg.webp`): matte slate-navy paper backdrop, silky golden volumetric
 *   spotlight shaft, and curved warm wood-grain puppet-theater stage floor with gold rim
 * - Layer 1 (`theater-curtains.webp`): split left/right matte slate-navy pleated paper curtains
 *   that part smoothly open on mount (`scaleX` + `translateX`, `EASE.enterSoft` over `MS.panel`)
 * - Layer 2 (`theater-stars.webp`): hanging cut-paper gold stars on strings & foil ribbons
 *   entering with `OVERLAP.secondaryMs` lag and gentle GPU-only float/glint
 *
 * Reduced motion skips straight to the crisp settled pose with zero infinite loops.
 * All ambient loops are GPU-only (`transform`/`opacity`), gated on `isLive && useAppActive() && !useReducedMotion()`,
 * and cleaned up with `cancelAnimation`.
 */
export const TheaterCurtain: React.FC<TheaterCurtainProps> = memo(function TheaterCurtain({
  children,
  stageContent,
  showPedestal = true,
  pedestalWidth = 230,
  showSpotlight = true,
  showStars = true,
  curtainIntensity = 'full',
  textured = true,
  textureOverlay,
  isLive = true,
  animateReveal = true,
  style,
  testID,
}) {
  const { height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');

  const isCompact = curtainIntensity === 'compact';
  const shiftTallPortrait = !isCompact && winH >= 680;
  const shouldPlayReveal = animateReveal && !reducedMotion && appActive;
  const running = isLive && appActive && !reducedMotion;

  // 1 -> 0: curtains start slightly drawn across the proscenium and glide open symmetrically
  const curtainOpen = useSharedValue(shouldPlayReveal ? 1 : 0);
  // 0 -> 1: volumetric spotlight shaft swells as curtains part
  const spotReveal = useSharedValue(shouldPlayReveal ? 0.35 : 1);
  // 0 -> 1: hanging paper stars settle gently behind curtains
  const starsReveal = useSharedValue(shouldPlayReveal ? 0 : 1);
  // Ambient GPU-only breathe/glint phases (incommensurate prime periods -> zero lockstep)
  const spotBreath = useSharedValue(0);
  const starFloat = useSharedValue(0);

  // One-shot grand curtain parting & staged spotlight/star reveal on mount
  useEffect(() => {
    cancelAnimation(curtainOpen);
    cancelAnimation(spotReveal);
    cancelAnimation(starsReveal);
    if (!shouldPlayReveal) {
      curtainOpen.value = 0;
      spotReveal.value = 1;
      starsReveal.value = 1;
      return;
    }
    curtainOpen.value = 1;
    spotReveal.value = 0.35;
    starsReveal.value = 0;

    curtainOpen.value = withTiming(0, { duration: MS.panel, easing: EASE.enterSoft });
    spotReveal.value = withDelay(
      OVERLAP.primaryMs,
      withTiming(1, { duration: MS.move, easing: EASE.enterSoft, ...STAYS }),
      STAYS.reduceMotion
    );
    starsReveal.value = withDelay(
      OVERLAP.secondaryMs,
      withTiming(1, { duration: MS.move, easing: EASE.enterSoft, ...STAYS }),
      STAYS.reduceMotion
    );

    return () => {
      cancelAnimation(curtainOpen);
      cancelAnimation(spotReveal);
      cancelAnimation(starsReveal);
    };
  }, [shouldPlayReveal, curtainOpen, spotReveal, starsReveal]);

  // Gentle ambient volumetric spotlight breathe & hanging gold star/foil glints (<= 2 GPU loops)
  useEffect(() => {
    if (!running) {
      cancelAnimation(spotBreath);
      cancelAnimation(starFloat);
      spotBreath.value = 0;
      starFloat.value = 0;
      return;
    }

    const spotHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[2] / 2); // 5300ms full cycle
    const starHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[1] / 2); // 3700ms full cycle

    if (showSpotlight) {
      spotBreath.value = -1;
      spotBreath.value = withDelay(
        MS.panel,
        withRepeat(
          withSequence(
            withTiming(1, { duration: spotHalfMs, easing: EASE.drift }),
            withTiming(-1, { duration: spotHalfMs, easing: EASE.drift })
          ),
          -1
        )
      );
    }

    if (showStars) {
      starFloat.value = -1;
      starFloat.value = withDelay(
        MS.panel + OVERLAP.secondaryMs,
        withRepeat(
          withSequence(
            withTiming(1, { duration: starHalfMs, easing: EASE.drift }),
            withTiming(-1, { duration: starHalfMs, easing: EASE.drift })
          ),
          -1
        )
      );
    }

    return () => {
      cancelAnimation(spotBreath);
      cancelAnimation(starFloat);
    };
  }, [running, showSpotlight, showStars, spotBreath, starFloat]);

  const leftCurtainStyle = useAnimatedStyle(() => {
    const p = curtainOpen.value;
    return {
      transform: [
        { translateX: p * 24 },
        { translateY: -p * 6 },
        { scaleX: 1 + p * 0.42 },
      ],
    };
  });

  const rightCurtainStyle = useAnimatedStyle(() => {
    const p = curtainOpen.value;
    return {
      transform: [
        { translateX: -p * 24 },
        { translateY: -p * 6 },
        { scaleX: 1 + p * 0.42 },
      ],
    };
  });

  const spotlightVeilStyle = useAnimatedStyle(() => ({
    opacity: spotReveal.value * (0.68 + spotBreath.value * 0.26),
    transform: [{ scaleX: (0.94 + spotReveal.value * 0.06) * (1 + spotBreath.value * IDLE_LOOP.uiAmbientScaleMax) }],
  }));

  const starsLayerStyle = useAnimatedStyle(() => ({
    opacity: starsReveal.value * (0.88 + starFloat.value * 0.12),
    transform: [
      { translateY: (1 - starsReveal.value) * -10 + starFloat.value * 2 },
      { scale: 1 + starFloat.value * (IDLE_LOOP.uiAmbientScaleMax * 0.6) },
    ],
  }));

  return (
    <View testID={testID} style={[styles.backdrop, style]}>
      {/* Base deep slate-navy paper backdrop + volumetric golden spotlight & curved wood stage deck */}
      {showSpotlight ? (
        <View pointerEvents="none" style={shiftTallPortrait ? styles.bgStageShift : StyleSheet.absoluteFillObject}>
          <Nb3Image
            source={NB3_BATTLE_UI_ASSETS.theaterBg}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.fullImg}
          />
          {/* Subtle GPU-only volumetric spotlight beam breathe matched to the NB3 cone */}
          {HAS_THEATER_SVG && (
            <Animated.View
              pointerEvents="none"
              style={[StyleSheet.absoluteFillObject, spotlightVeilStyle]}
            >
              <Svg width="100%" height="100%" viewBox="0 0 400 640" preserveAspectRatio="none">
                <Defs>
                  <LinearGradient id={`theaterBeam-${safeId}`} x1="0.5" y1="0" x2="0.5" y2="1">
                    <Stop offset="0" stopColor="#FFF4CC" stopOpacity="0.28" />
                    <Stop offset="0.42" stopColor="#FBE29D" stopOpacity="0.16" />
                    <Stop offset="0.72" stopColor="#F6D17A" stopOpacity="0.06" />
                    <Stop offset="1" stopColor="#F6D17A" stopOpacity="0" />
                  </LinearGradient>
                </Defs>
                <Polygon
                  points="174,0 226,0 326,410 74,410"
                  fill={`url(#theaterBeam-${safeId})`}
                />
              </Svg>
            </Animated.View>
          )}
        </View>
      ) : (
        textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.78} /> : null)
      )}

      {/* Layered matte slate-navy & antique-gold paper curtains — split left/right halves for tactile parting reveal */}
      <View
        pointerEvents="none"
        style={[
          styles.curtainLayer,
          shiftTallPortrait && styles.curtainLayerTallShift,
          isCompact && styles.curtainLayerCompact,
        ]}
      >
        <Animated.View style={[styles.curtainHalf, styles.curtainHalfLeft, leftCurtainStyle]}>
          <Nb3Image
            source={NB3_BATTLE_UI_ASSETS.theaterCurtains}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.curtainHalfImgLeft}
          />
        </Animated.View>
        <Animated.View style={[styles.curtainHalf, styles.curtainHalfRight, rightCurtainStyle]}>
          <Nb3Image
            source={NB3_BATTLE_UI_ASSETS.theaterCurtains}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.curtainHalfImgRight}
          />
        </Animated.View>
      </View>

      {/* Hanging cut-paper gold stars on thin strings + gold foil confetti ribbons & 4-point sparkles */}
      {showStars && (
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFillObject, styles.starsLayer, starsLayerStyle]}
        >
          <Nb3Image
            source={NB3_BATTLE_UI_ASSETS.theaterStars}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.fullImg}
          />
        </Animated.View>
      )}

      {/* Foreground interactive content */}
      <View style={styles.foreground}>
        {children}
        {showPedestal && stageContent !== undefined ? (
          <View style={styles.pedestalSlot}>
            <TheaterPedestal width={pedestalWidth}>{stageContent}</TheaterPedestal>
          </View>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  backdrop: {
    position: 'relative',
    backgroundColor: '#1E2631',
    overflow: 'hidden',
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  bgStageShift: {
    position: 'absolute',
    top: '-7%',
    left: 0,
    right: 0,
    bottom: '7%',
  },
  curtainLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: `${NB3_BATTLE_UI_METRICS.theaterCurtainsHeightPct}%`,
    zIndex: 1,
    overflow: 'hidden',
  },
  curtainLayerTallShift: {
    height: '51%',
  },
  curtainLayerCompact: {
    left: -16,
    right: -16,
    height: '52%',
  },
  curtainHalf: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: '50%',
    overflow: 'hidden',
  },
  curtainHalfLeft: {
    left: 0,
  },
  curtainHalfRight: {
    right: 0,
  },
  curtainHalfImgLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '200%',
    height: '100%',
  },
  curtainHalfImgRight: {
    position: 'absolute',
    top: 0,
    left: '-100%',
    width: '200%',
    height: '100%',
  },
  starsLayer: {
    zIndex: 1,
  },
  foreground: {
    position: 'relative',
    zIndex: 2,
    flex: 1,
  },
  pedestalSlot: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 8,
  },
  pedestalHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'flex-end',
    overflow: 'visible',
  },
  pedestalContent: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-end',
    zIndex: 4,
  },
});

export default TheaterCurtain;
