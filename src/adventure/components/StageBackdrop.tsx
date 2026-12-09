/**
 * Painted paper-cut tabletop diorama battle stage backdrop (Lane 3).
 *
 * Renders the biome's Pillar-3 compliant (35–45% desaturated) painted paper-cut
 * diorama via a static `require(...)` asset map with `resizeMode="cover"`, paired
 * with a gentle warm storybook sunlight & ground-horizon readability veil so
 * `#383838` inked fighters, foes, grounding shadows, and floating damage numbers
 * pop effortlessly at every viewport size.
 *
 * Zero frame loops, zero runtime image allocations, 100% Web + iOS + Android + Jest safe.
 */
import React from 'react';
import { Image, StyleSheet, View, type ImageSourcePropType } from 'react-native';
import { Circle, Defs, Ellipse, Line, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import { CorrugatedStrip, PaperTextureLayer } from '@/components/papercraft';
import { PAPER } from '@/utils/colors';
import type { BiomeId } from '../types';

export const BIOME_BACKDROP_ASSETS: Readonly<Record<BiomeId, ImageSourcePropType>> = {
  meadow: require('../../../assets/backdrops/meadow.png'),
  woods: require('../../../assets/backdrops/woods.png'),
  canyon: require('../../../assets/backdrops/canyon.png'),
  peaks: require('../../../assets/backdrops/peaks.png'),
  summit: require('../../../assets/backdrops/summit.png'),
};

export interface StageBackdropProps {
  biomeId: BiomeId;
  skyColor: string;
  groundColor: string;
  inkColor?: string;
  compact?: boolean;
  /** Hide the inner bottom corrugated lip when the adjacent `stageApron` renders the shared corrugated seam behind overlapping weapon tiles. */
  hideBottomLip?: boolean;
}

/**
 * Per-biome ultra-light readability touch tuned so the new 960×420 papercraft-diorama
 * plates (wood-plank stage floor, folded paper hills, corrugated lip) shine vibrantly
 * without washing out, while keeping top shadowbox depth and actor readability crisp.
 */
const BIOME_VEIL_TUNE: Readonly<Record<BiomeId, { sunKiss: number; topRim: number }>> = {
  meadow: { sunKiss: 0.06, topRim: 0.18 },
  woods: { sunKiss: 0.08, topRim: 0.22 },
  canyon: { sunKiss: 0.07, topRim: 0.18 },
  peaks: { sunKiss: 0.05, topRim: 0.16 },
  summit: { sunKiss: 0.06, topRim: 0.24 },
};

const StageBackdrop: React.FC<StageBackdropProps> = ({
  biomeId,
  skyColor,
  inkColor = PAPER.ink,
  compact = false,
  hideBottomLip = false,
}) => {
  const source = BIOME_BACKDROP_ASSETS[biomeId] ?? BIOME_BACKDROP_ASSETS.meadow;
  const tune = BIOME_VEIL_TUNE[biomeId] ?? BIOME_VEIL_TUNE.meadow;
  const gradRimId = `stageDioramaRim-${biomeId}`;
  const gradSunId = `stageDioramaSun-${biomeId}`;
  const gradSideId = `stageDioramaSide-${biomeId}`;
  const sunKiss = compact ? tune.sunKiss + 0.02 : tune.sunKiss;
  const lipHeight = compact ? 8 : 10;
  // All 5 960×420 diorama plates bake a dark-ink corrugated lip into their bottom ~7% strip.
  // Keeping explicit `width: '100%'` + `height: '108%'` anchored at `top: 0` preserves proper
  // `resizeMode="cover"` framing on RN-Web (upper-left sun, layered hills, full honey-oak plank floor)
  // while sliding ONLY the baked-in bottom corrugated lip cleanly beneath the container clip.
  const coverHeight = compact ? '109%' : '108%';
  const showMeadowForeground = biomeId === 'meadow' && !compact;

  return (
    <View
      testID="run-stage-backdrop"
      pointerEvents="none"
      style={[st.root, { backgroundColor: skyColor }]}
    >
      <Image
        testID={`stage-backdrop-image-${biomeId}`}
        source={source}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={[st.image, { height: coverHeight }]}
      />
      <PaperTextureLayer tone="cream" opacity={0.14} blendMode="soft-light" />

      {/* Warm sunlit diorama sheen + subtle recessed shadowbox top/side rim shadow + crisp honey-oak plank depth */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradSunId} x1="0" y1="0" x2="0.78" y2="0.82">
            <Stop offset="0" stopColor="#FFFBF0" stopOpacity={String(sunKiss + 0.04)} />
            <Stop offset="0.48" stopColor="#FFFDF7" stopOpacity="0.02" />
            <Stop offset="1" stopColor={inkColor} stopOpacity="0.04" />
          </LinearGradient>
          <LinearGradient id={gradRimId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity={String(tune.topRim)} />
            <Stop offset="0.14" stopColor={PAPER.corrugatedDark} stopOpacity="0.03" />
            <Stop offset="0.72" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="0.74" stopColor="#6D4C29" stopOpacity="0.14" />
            <Stop offset="0.84" stopColor="#D89E56" stopOpacity="0.08" />
            <Stop offset="1" stopColor={PAPER.corrugatedDark} stopOpacity="0.16" />
          </LinearGradient>
          <LinearGradient id={gradSideId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity="0.14" />
            <Stop offset="0.05" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="0.95" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="1" stopColor={PAPER.corrugatedDark} stopOpacity="0.14" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradSunId})`} />
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradRimId})`} />
        <Rect x="0" y="0" width="400" height="100" fill={`url(#${gradSideId})`} />
        {/* Subtle converging honey-oak wooden plank groove accents along lower stage deck */}
        {!compact && (
          <>
            <Line x1="76" y1="73" x2="48" y2="100" stroke="#7A542D" strokeOpacity="0.22" strokeWidth="0.9" />
            <Line x1="128" y1="73" x2="112" y2="100" stroke="#7A542D" strokeOpacity="0.2" strokeWidth="0.85" />
            <Line x1="176" y1="73" x2="170" y2="100" stroke="#7A542D" strokeOpacity="0.18" strokeWidth="0.85" />
            <Line x1="224" y1="73" x2="230" y2="100" stroke="#7A542D" strokeOpacity="0.18" strokeWidth="0.85" />
            <Line x1="272" y1="73" x2="288" y2="100" stroke="#7A542D" strokeOpacity="0.2" strokeWidth="0.85" />
            <Line x1="324" y1="73" x2="352" y2="100" stroke="#7A542D" strokeOpacity="0.22" strokeWidth="0.9" />
          </>
        )}
      </Svg>

      {/* Cut-paper meadow foreground grass tufts & crisp white daisies framing left & right stage corners (Ref 07) */}
      {showMeadowForeground && (
        <>
          <View pointerEvents="none" style={st.cornerClusterLeft}>
            <Svg width={44} height={42} viewBox="0 0 44 42">
              <Path d="M-2,42 C2,30 12,26 19,32 C24,25 32,27 36,42 Z" fill="#46733A" />
              <Path d="M1,42 L4,28 L9,37 L15,24 L19,37 L25,30 L27,42 Z" fill="#5D8F47" stroke="#365A2B" strokeWidth="0.7" strokeLinejoin="round" />
              {/* Paper daisy */}
              <Ellipse cx="12" cy="18" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" />
              <Ellipse cx="12" cy="18" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" transform="rotate(60 12 18)" />
              <Ellipse cx="12" cy="18" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" transform="rotate(120 12 18)" />
              <Circle cx="12" cy="18" r="2.3" fill="#F4C132" stroke="#B68018" strokeWidth="0.5" />
              {/* Mini companion daisy */}
              <Ellipse cx="24" cy="24" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" />
              <Ellipse cx="24" cy="24" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" transform="rotate(60 24 24)" />
              <Ellipse cx="24" cy="24" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" transform="rotate(120 24 24)" />
              <Circle cx="24" cy="24" r="1.7" fill="#F4C132" stroke="#B68018" strokeWidth="0.45" />
            </Svg>
          </View>
          <View pointerEvents="none" style={st.cornerClusterRight}>
            <Svg width={46} height={44} viewBox="0 0 46 44">
              <Path d="M8,44 C12,28 22,24 29,31 C34,24 43,27 48,44 Z" fill="#46733A" />
              <Path d="M16,44 L20,30 L26,38 L32,24 L37,37 L42,29 L45,44 Z" fill="#5D8F47" stroke="#365A2B" strokeWidth="0.7" strokeLinejoin="round" />
              {/* Paper daisy */}
              <Ellipse cx="32" cy="19" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" />
              <Ellipse cx="32" cy="19" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" transform="rotate(60 32 19)" />
              <Ellipse cx="32" cy="19" rx="2.4" ry="5.2" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.45" transform="rotate(120 32 19)" />
              <Circle cx="32" cy="19" r="2.3" fill="#F4C132" stroke="#B68018" strokeWidth="0.5" />
              {/* Mini companion daisy */}
              <Ellipse cx="20" cy="26" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" />
              <Ellipse cx="20" cy="26" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" transform="rotate(60 20 26)" />
              <Ellipse cx="20" cy="26" rx="1.8" ry="3.8" fill="#FFFDF6" stroke="#C9BCA4" strokeWidth="0.4" transform="rotate(120 20 26)" />
              <Circle cx="20" cy="26" r="1.7" fill="#F4C132" stroke="#B68018" strokeWidth="0.45" />
            </Svg>
          </View>
        </>
      )}

      {/* Warm toasted-kraft corrugated cardboard stage lip separating wooden planks from theater apron */}
      {!hideBottomLip && (
        <View style={[st.corrugatedEdge, { height: lipHeight }]}>
          <CorrugatedStrip height={lipHeight} />
          <View pointerEvents="none" style={st.corrugatedCatchlight} />
        </View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  root: {
    ...StyleSheet.absoluteFillObject,
    overflow: 'hidden',
  },
  image: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: '100%',
    height: '108%',
  },
  cornerClusterLeft: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    width: 44,
    height: 42,
  },
  cornerClusterRight: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 46,
    height: 44,
  },
  corrugatedEdge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopWidth: 1.25,
    borderTopColor: 'rgba(84, 56, 28, 0.48)',
    borderBottomWidth: 1.25,
    borderBottomColor: 'rgba(56, 36, 16, 0.52)',
  },
  corrugatedCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 246, 224, 0.42)',
  },
});

export default StageBackdrop;
