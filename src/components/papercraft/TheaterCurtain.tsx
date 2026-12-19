import React, { memo, useEffect, useRef } from 'react';
import { StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withRepeat, withSequence, withTiming,
} from 'react-native-reanimated';
import { Defs, Polygon, Svg } from 'react-native-svg';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { EASE, IDLE_LOOP, MS, OVERLAP, stayDelay, stayTiming } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { LinearGrad, SVG_CAPS, craftBaseStyles, useSafeSvgId } from './craftHelpers';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_METRICS } from './nb3BattleUiAssets';
import { Nb3Image } from './Nb3Image';

const HAS_THEATER_SVG = SVG_CAPS.svg && SVG_CAPS.gradient && SVG_CAPS.polygon;
const BEAM_STOPS = [['0', '#FFF4CC', '0.28'], ['0.42', '#FBE29D', '0.16'], ['0.72', '#F6D17A', '0.06'], ['1', '#F6D17A', '0']] as const;

export interface TheaterCurtainProps {
  children?: React.ReactNode; stageContent?: React.ReactNode;
  showPedestal?: boolean; pedestalWidth?: number; showSpotlight?: boolean; showStars?: boolean;
  curtainIntensity?: 'full' | 'compact'; textured?: boolean; textureOverlay?: React.ReactNode;
  isLive?: boolean; animateReveal?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}

export interface TheaterPedestalProps {
  width?: number; children?: React.ReactNode; style?: StyleProp<ViewStyle>; testID?: string;
}

export const TheaterPedestal: React.FC<TheaterPedestalProps> = memo(function TheaterPedestal({
  width = 230, children, style, testID,
}) {
  const h = Math.round(width / NB3_BATTLE_UI_METRICS.theaterPedestalAspect);
  return (
    <View testID={testID} style={[styles.pedestalHost, { width, minHeight: h }, style]}>
      <View pointerEvents="none" style={{ width, height: h }}>
        <Nb3Image source={NB3_BATTLE_UI_ASSETS.theaterPedestal} resizeMode="contain" accessibilityIgnoresInvertColors style={craftBaseStyles.fullImg} />
      </View>
      {children ? <View style={[styles.pedestalContent, { bottom: Math.round(h * 0.62) }]}>{children}</View> : null}
    </View>
  );
});

export const TheaterCurtain: React.FC<TheaterCurtainProps> = memo(function TheaterCurtain({
  children, stageContent, showPedestal = true, pedestalWidth = 230,
  showSpotlight = true, showStars = true, curtainIntensity = 'full',
  textured = true, textureOverlay, isLive = true, animateReveal = true, style, testID,
}) {
  const { width: winW, height: winH } = useWindowDimensions();
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const safeId = useSafeSvgId();

  const isCompact = curtainIntensity === 'compact';
  const shiftTallPortrait = !isCompact && winH >= 680 && winH > winW;
  const shouldPlayReveal = animateReveal && !reducedMotion && appActive;
  const running = isLive && appActive && !reducedMotion;
  const hasRevealedRef = useRef(!shouldPlayReveal);

  const curtainOpen = useSharedValue(shouldPlayReveal ? 1 : 0);
  const spotReveal = useSharedValue(shouldPlayReveal ? 0.35 : 1);
  const starsReveal = useSharedValue(shouldPlayReveal ? 0 : 1);
  const spotBreath = useSharedValue(0);
  const starFloat = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(curtainOpen); cancelAnimation(spotReveal); cancelAnimation(starsReveal);
    if (!shouldPlayReveal || hasRevealedRef.current) {
      curtainOpen.value = 0; spotReveal.value = 1; starsReveal.value = 1;
      return;
    }
    hasRevealedRef.current = true;
    curtainOpen.value = 1; spotReveal.value = 0.35; starsReveal.value = 0;
    curtainOpen.value = withTiming(0, { duration: MS.panel, easing: EASE.enterSoft });
    spotReveal.value = stayDelay(OVERLAP.primaryMs, stayTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    starsReveal.value = stayDelay(OVERLAP.secondaryMs, stayTiming(1, { duration: MS.move, easing: EASE.enterSoft }));
    return () => { cancelAnimation(curtainOpen); cancelAnimation(spotReveal); cancelAnimation(starsReveal); };
  }, [shouldPlayReveal, curtainOpen, spotReveal, starsReveal]);

  useEffect(() => {
    if (!running) {
      cancelAnimation(spotBreath); cancelAnimation(starFloat);
      spotBreath.value = 0; starFloat.value = 0;
      return;
    }
    const spotHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[2] / 2);
    const starHalfMs = Math.round(IDLE_LOOP.primePeriodsMs[1] / 2);
    if (showSpotlight) {
      spotBreath.value = 0;
      spotBreath.value = withDelay(
        MS.panel,
        withSequence(
          withTiming(1, { duration: Math.round(spotHalfMs / 2), easing: EASE.drift }),
          withRepeat(withSequence(
            withTiming(-1, { duration: spotHalfMs, easing: EASE.drift }),
            withTiming(1, { duration: spotHalfMs, easing: EASE.drift }),
          ), -1),
        ),
      );
    }
    if (showStars) {
      starFloat.value = 0;
      starFloat.value = withDelay(
        MS.panel + OVERLAP.secondaryMs,
        withSequence(
          withTiming(1, { duration: Math.round(starHalfMs / 2), easing: EASE.drift }),
          withRepeat(withSequence(
            withTiming(-1, { duration: starHalfMs, easing: EASE.drift }),
            withTiming(1, { duration: starHalfMs, easing: EASE.drift }),
          ), -1),
        ),
      );
    }
    return () => { cancelAnimation(spotBreath); cancelAnimation(starFloat); };
  }, [running, showSpotlight, showStars, spotBreath, starFloat]);

  const curtainFrameStyle = useAnimatedStyle(() => {
    const p = curtainOpen.value;
    return { transform: [{ translateY: -p * 16 }, { scale: 1 + p * 0.04 }] };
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
      {showSpotlight ? (
        <View pointerEvents="none" style={shiftTallPortrait ? styles.bgStageShift : StyleSheet.absoluteFillObject}>
          <Nb3Image testID="theater-bg-image" source={NB3_BATTLE_UI_ASSETS.theaterBg} resizeMode="cover" accessibilityIgnoresInvertColors style={craftBaseStyles.fullImg} />
          {HAS_THEATER_SVG && (
            <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, spotlightVeilStyle]}>
              <Svg width="100%" height="100%" viewBox="0 0 400 640" preserveAspectRatio="none">
                <Defs><LinearGrad id={`theaterBeam-${safeId}`} x1={0.5} y1={0} x2={0.5} y2={1} stops={BEAM_STOPS} /></Defs>
                <Polygon points="174,0 226,0 326,410 74,410" fill={`url(#theaterBeam-${safeId})`} />
              </Svg>
            </Animated.View>
          )}
        </View>
      ) : (
        textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.78} /> : null)
      )}

      <View pointerEvents="none" style={[styles.curtainLayer, shiftTallPortrait && styles.curtainLayerTallShift, isCompact && styles.curtainLayerCompact]}>
        <Animated.View style={[craftBaseStyles.fullImg, curtainFrameStyle]} testID="theater-curtain-frame">
          <Nb3Image testID="theater-curtain-image" source={NB3_BATTLE_UI_ASSETS.theaterCurtains} resizeMode="cover" accessibilityIgnoresInvertColors style={craftBaseStyles.fullImg} />
        </Animated.View>
      </View>

      {showStars && (
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFillObject, styles.starsLayer, starsLayerStyle]}>
          <Nb3Image source={NB3_BATTLE_UI_ASSETS.theaterStars} resizeMode="contain" accessibilityIgnoresInvertColors style={craftBaseStyles.fullImg} />
        </Animated.View>
      )}

      <View style={styles.foreground}>
        {children}
        {showPedestal && stageContent !== undefined ? (
          <View style={styles.pedestalSlot}><TheaterPedestal width={pedestalWidth}>{stageContent}</TheaterPedestal></View>
        ) : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  backdrop: { position: 'relative', backgroundColor: '#1E2631', overflow: 'hidden' },
  bgStageShift: { position: 'absolute', top: '-10%', left: 0, right: 0, bottom: 0 },
  curtainLayer: {
    position: 'absolute', top: 0, left: 0, right: 0,
    height: `${NB3_BATTLE_UI_METRICS.theaterCurtainsHeightPct}%`, zIndex: 1, overflow: 'hidden',
  },
  curtainLayerTallShift: { height: '53%' },
  curtainLayerCompact: { left: -16, right: -16, height: '52%' },
  starsLayer: { zIndex: 1 },
  foreground: { position: 'relative', zIndex: 2, flex: 1 },
  pedestalSlot: { alignItems: 'center', justifyContent: 'center', marginVertical: 8 },
  pedestalHost: { position: 'relative', alignItems: 'center', justifyContent: 'flex-end', overflow: 'visible' },
  pedestalContent: { position: 'absolute', alignItems: 'center', justifyContent: 'flex-end', zIndex: 4 },
});

export default TheaterCurtain;
