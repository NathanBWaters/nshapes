import React from 'react';
import { Image, StyleSheet, View, useWindowDimensions, type StyleProp, type ViewStyle } from 'react-native';
import { PaperTextureLayer } from '@/utils/paperTextures';
import {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_METRICS,
} from './nb3BattleUiAssets';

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
export const TheaterPedestal: React.FC<TheaterPedestalProps> = ({
  width = 230,
  children,
  style,
  testID,
}) => {
  const h = Math.round(width / NB3_BATTLE_UI_METRICS.theaterPedestalAspect);

  return (
    <View testID={testID} style={[styles.pedestalHost, { width, minHeight: h }, style]}>
      <View pointerEvents="none" style={{ width, height: h }}>
        <Image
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
};

/**
 * Deep matte slate-navy papercraft puppet-theater backdrop (`#1E2631`) powered by
 * registered Nano Banana 3 extracted RGBA layers (`08-reward-theater`):
 * - Layer 0 (`theater-bg.webp`): matte slate-navy paper backdrop, silky golden volumetric
 *   spotlight shaft, and curved warm wood-grain puppet-theater stage floor with gold rim
 * - Layer 1 (`theater-curtains.webp`): layered matte slate-navy pleated paper curtains
 *   with warm antique-gold inner trim, tiebacks, fringe hems, and scalloped top valance
 * - Layer 2 (`theater-stars.webp`): hanging cut-paper gold stars on strings, curling gold
 *   foil confetti ribbons, and 4-point paper sparkles (100% static, zero frame loops)
 */
export const TheaterCurtain: React.FC<TheaterCurtainProps> = ({
  children,
  stageContent,
  showPedestal = true,
  pedestalWidth = 230,
  showSpotlight = true,
  showStars = true,
  curtainIntensity = 'full',
  textured = true,
  textureOverlay,
  style,
  testID,
}) => {
  const { height: winH } = useWindowDimensions();
  const isCompact = curtainIntensity === 'compact';
  const shiftTallPortrait = !isCompact && winH >= 680;

  return (
    <View testID={testID} style={[styles.backdrop, style]}>
      {/* Base deep slate-navy paper backdrop + volumetric golden spotlight & curved wood stage deck */}
      {showSpotlight ? (
        <View pointerEvents="none" style={shiftTallPortrait ? styles.bgStageShift : StyleSheet.absoluteFillObject}>
          <Image
            source={NB3_BATTLE_UI_ASSETS.theaterBg}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.fullImg}
          />
        </View>
      ) : (
        textureOverlay ?? (textured ? <PaperTextureLayer tone="navy" opacity={0.78} /> : null)
      )}

      {/* Layered matte slate-navy & antique-gold paper curtains + scalloped proscenium valance */}
      <View
        pointerEvents="none"
        style={[
          styles.curtainLayer,
          shiftTallPortrait && styles.curtainLayerTallShift,
          isCompact && styles.curtainLayerCompact,
        ]}
      >
        <Image
          source={NB3_BATTLE_UI_ASSETS.theaterCurtains}
          resizeMode="stretch"
          accessibilityIgnoresInvertColors
          style={styles.fullImg}
        />
      </View>

      {/* Hanging cut-paper gold stars on thin strings + gold foil confetti ribbons & 4-point sparkles */}
      {showStars && (
        <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
          <Image
            source={NB3_BATTLE_UI_ASSETS.theaterStars}
            resizeMode="stretch"
            accessibilityIgnoresInvertColors
            style={styles.fullImg}
          />
        </View>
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
};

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
  },
  curtainLayerTallShift: {
    height: '51%',
  },
  curtainLayerCompact: {
    left: -16,
    right: -16,
    height: '52%',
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
