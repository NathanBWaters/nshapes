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
import { Defs, LinearGradient, Rect, Stop, Svg } from 'react-native-svg';
import { CorrugatedStrip } from '@/components/papercraft';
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
  const lipHeight = compact ? 7 : 10;

  return (
    <View
      testID="run-stage-backdrop"
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { backgroundColor: skyColor }]}
    >
      <Image
        testID={`stage-backdrop-image-${biomeId}`}
        source={source}
        resizeMode="cover"
        accessibilityIgnoresInvertColors
        style={st.image}
      />

      {/* Light warm sunlight sheen + shadowbox top/side inner rim shadow (keeps wood floor crisp) */}
      <Svg
        width="100%"
        height="100%"
        viewBox="0 0 400 100"
        preserveAspectRatio="none"
        style={StyleSheet.absoluteFill}
      >
        <Defs>
          <LinearGradient id={gradSunId} x1="0" y1="0" x2="0.75" y2="0.75">
            <Stop offset="0" stopColor="#FFFDF5" stopOpacity={String(sunKiss)} />
            <Stop offset="0.55" stopColor="#FFFDF7" stopOpacity="0.01" />
            <Stop offset="1" stopColor={inkColor} stopOpacity="0.03" />
          </LinearGradient>
          <LinearGradient id={gradRimId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={PAPER.corrugatedDark} stopOpacity={String(tune.topRim)} />
            <Stop offset="0.16" stopColor={PAPER.corrugatedDark} stopOpacity="0.04" />
            <Stop offset="0.88" stopColor={PAPER.corrugatedDark} stopOpacity="0" />
            <Stop offset="1" stopColor={PAPER.corrugatedDark} stopOpacity="0.12" />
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
      </Svg>

      {/* Crisp thick corrugated-cardboard diorama stage lip separating planks from theater apron */}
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
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  corrugatedEdge: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    overflow: 'hidden',
    borderTopWidth: 1.5,
    borderTopColor: 'rgba(66, 42, 20, 0.72)',
    borderBottomWidth: 1.5,
    borderBottomColor: 'rgba(46, 28, 12, 0.65)',
  },
  corrugatedCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    backgroundColor: 'rgba(255, 244, 218, 0.34)',
  },
});

export default StageBackdrop;
