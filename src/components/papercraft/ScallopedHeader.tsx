import React, { memo } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Line, Path, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { PAPER, PAPER_RIM, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { PaperTextureLayer, type PaperTextureTone } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { CraftIcon, type CraftIconName } from './CraftIcons';
import { PaperTitle } from './PaperTitle';

export type ScallopedHeaderTone = 'teal' | 'gold' | 'crimson' | 'walnut' | 'navy' | 'sage';

export interface ScallopedHeaderProps {
  /** Primary modal title (e.g. `'SETTINGS'`, `'Leaderboards'`). */
  title: string;
  /** Optional small eyebrow caption above `title` (e.g. `'ALL MODES & LEVELS'`). */
  eyebrow?: string;
  /** Construction-paper header tone. Defaults to `'teal'`. */
  tone?: ScallopedHeaderTone;
  /** Optional leading cel-shaded CraftIcon sticker (preferred over `icon`). */
  craftIcon?: CraftIconName;
  /** Size for `craftIcon`. Defaults to `26`. */
  craftIconSize?: number;
  /** Optional leading registered monochrome icon badge (100% backward-compatible). */
  icon?: IconName;
  /** Optional custom left artwork/sticker replacing `craftIcon` / `icon`. */
  leftSlot?: React.ReactNode;
  /** Optional right-side control rendered before the close button (e.g. `Friends (0)`). */
  rightSlot?: React.ReactNode;
  /** Close button handler; renders a tactile stitched round `X` button when supplied. */
  onClose?: () => void;
  closeTestID?: string;
  /** Render title with die-cut extruded `PaperTitle` styling. Defaults to `true` on dark tones (`teal`, `crimson`, `walnut`, `navy`). */
  usePaperTitle?: boolean;
  /** Render subtle seamless paper grain texture inside the scalloped bar. Defaults to `true`. */
  textured?: boolean;
  /** Optional custom seamless paper texture overlay inside the header bar. */
  textureOverlay?: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

interface HeaderToneSpec {
  bg: string;
  border: string;
  stitch: string;
  isDark: boolean;
  titleColor: string;
  extrudeColor: string;
  eyebrowColor: string;
  closeBg: string;
  closeBorder: string;
  closeIcon: string;
}

const HEADER_TONES: Record<ScallopedHeaderTone, HeaderToneSpec> = {
  teal: {
    bg: PAPER.teal,
    border: PAPER.tealDark,
    stitch: PAPER.stitchLight,
    isDark: true,
    titleColor: '#14453E',
    extrudeColor: '#0E312C',
    eyebrowColor: '#DDF2EE',
    closeBg: PAPER.walnut,
    closeBorder: PAPER.cream,
    closeIcon: PAPER.cream,
  },
  gold: {
    bg: PAPER.gold,
    border: PAPER.goldDark,
    stitch: 'rgba(132, 86, 12, 0.48)',
    isDark: false,
    titleColor: PAPER.ink,
    extrudeColor: PAPER.goldEdge,
    eyebrowColor: '#6E4C0E',
    closeBg: PAPER.cream,
    closeBorder: PAPER.goldEdge,
    closeIcon: PAPER.ink,
  },
  crimson: {
    bg: PAPER.crimson,
    border: PAPER.crimsonDark,
    stitch: PAPER.stitchLight,
    isDark: true,
    titleColor: '#8B1E1A',
    extrudeColor: '#631310',
    eyebrowColor: '#FFE5E4',
    closeBg: PAPER.walnut,
    closeBorder: PAPER.cream,
    closeIcon: PAPER.cream,
  },
  walnut: {
    bg: PAPER.walnut,
    border: PAPER.ink,
    stitch: PAPER.stitchLight,
    isDark: true,
    titleColor: PAPER.goldLight,
    extrudeColor: PAPER.ink,
    eyebrowColor: PAPER.kraftLight,
    closeBg: PAPER.walnutSurface,
    closeBorder: PAPER.kraft,
    closeIcon: PAPER.cream,
  },
  navy: {
    bg: PAPER.navy,
    border: PAPER.navyBorder,
    stitch: PAPER.stitchLight,
    isDark: true,
    titleColor: PAPER.goldLight,
    extrudeColor: '#0E1721',
    eyebrowColor: PAPER.skyBanner,
    closeBg: PAPER.navySurface,
    closeBorder: PAPER.kraft,
    closeIcon: PAPER.cream,
  },
  sage: {
    bg: PAPER.sageHeader,
    border: '#A7C29D',
    stitch: PAPER.stitchDark,
    isDark: false,
    titleColor: PAPER.ink,
    extrudeColor: '#84A37A',
    eyebrowColor: PAPER.tealDark,
    closeBg: PAPER.cream,
    closeBorder: PAPER.kraftRim,
    closeIcon: PAPER.ink,
  },
};

const CLOSE_HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

// Lush repeating semi-circle scalloped bottom edge across 320×19 viewBox (ample clearance for cast shadow!)
const SCALLOP_COUNT = 16;
const SCALLOP_STEP = 320 / SCALLOP_COUNT;
const SCALLOP_FILL_PATH = (() => {
  const parts = ['M 0 0', 'L 320 0', 'L 320 2.5'];
  for (let i = SCALLOP_COUNT - 1; i >= 0; i--) {
    const xEnd = i * SCALLOP_STEP;
    const xMid = xEnd + SCALLOP_STEP / 2;
    parts.push(`Q ${xMid.toFixed(1)} 16.5 ${xEnd.toFixed(1)} 2.5`);
  }
  parts.push('Z');
  return parts.join(' ');
})();

const SCALLOP_STROKE_PATH = (() => {
  const parts = ['M 0 2.5'];
  for (let i = 0; i < SCALLOP_COUNT; i++) {
    const xEnd = (i + 1) * SCALLOP_STEP;
    const xMid = xEnd - SCALLOP_STEP / 2;
    parts.push(`Q ${xMid.toFixed(1)} 16.5 ${xEnd.toFixed(1)} 2.5`);
  }
  return parts.join(' ');
})();

const SCALLOP_STITCH_PATH = (() => {
  const parts = ['M 2 1.2'];
  for (let i = 0; i < SCALLOP_COUNT; i++) {
    const xEnd = Math.min(318, (i + 1) * SCALLOP_STEP);
    const xMid = i * SCALLOP_STEP + SCALLOP_STEP / 2;
    parts.push(`Q ${xMid.toFixed(1)} 11.8 ${xEnd.toFixed(1)} 1.2`);
  }
  return parts.join(' ');
})();

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Scalloped-bottom stitched construction-paper modal header (`teal` for Settings,
 * sunlit `#F6CA32` `gold` for Leaderboards/Style) with textured paper grain,
 * fine dashed stitching tracing above each scallop arch, unclipped overhanging
 * scalloped drop shadow, optional `craftIcon`, and stitched round close button.
 */
export const ScallopedHeader: React.FC<ScallopedHeaderProps> = memo(function ScallopedHeader({
  title,
  eyebrow,
  tone = 'teal',
  craftIcon,
  craftIconSize = 26,
  icon,
  leftSlot,
  rightSlot,
  onClose,
  closeTestID,
  usePaperTitle,
  textured = true,
  textureOverlay,
  style,
  testID,
}) {
  const spec = HEADER_TONES[tone];
  const renderExtruded = usePaperTitle ?? spec.isDark;
  const textureTone: PaperTextureTone =
    tone === 'teal'
      ? 'felt'
      : tone === 'walnut'
        ? 'walnut'
        : tone === 'navy'
          ? 'navy'
          : 'cream';
  const textureOpacity =
    tone === 'teal'
      ? 0.42
      : tone === 'walnut' || tone === 'navy'
        ? 0.68
        : Platform.OS === 'web'
          ? 0.34
          : 0.18;

  const hasSvg = isSvgEl(Svg) && isSvgEl(Path);
  const hasLine = isSvgEl(Line);

  return (
    <View testID={testID} style={[styles.host, style]}>
      <View
        style={[
          styles.bar,
          {
            backgroundColor: spec.bg,
            borderTopColor: spec.border,
            borderLeftColor: spec.border,
            borderRightColor: spec.border,
          },
        ]}
      >
        {textureOverlay ??
          (textured ? (
            <PaperTextureLayer
              tone={textureTone}
              opacity={textureOpacity}
              blendMode={textureTone === 'cream' ? 'multiply' : 'normal'}
            />
          ) : null)}

        {/* Sunlit upper-left warm paper catchlight */}
        <View
          pointerEvents="none"
          style={[
            styles.catchlight,
            { backgroundColor: spec.isDark ? PAPER_RIM.dark : 'rgba(255, 253, 245, 0.85)' },
          ]}
        />

        {/* Inset saddle-stitched border (top + sides; bottom continues cleanly above scallop arches) */}
        <View
          pointerEvents="none"
          style={[
            styles.stitchBox,
            { borderColor: spec.stitch },
          ]}
        />

        {/* Header content row */}
        <View style={styles.row}>
          {leftSlot ? (
            <View style={styles.leftSlot}>{leftSlot}</View>
          ) : craftIcon ? (
            <View style={styles.leftSlot}>
              <CraftIcon name={craftIcon} size={craftIconSize} sticker />
            </View>
          ) : icon ? (
            <View
              style={[
                styles.iconBadge,
                {
                  backgroundColor: spec.isDark ? PAPER.cream : PAPER.stickerWhite,
                  borderColor: spec.border,
                },
              ]}
            >
              <Icon name={icon} size={20} color={PAPER.ink} noShadow />
            </View>
          ) : null}

          <View style={styles.titleBlock}>
            {eyebrow ? (
              <Text numberOfLines={1} style={[styles.eyebrow, { color: spec.eyebrowColor }]}>
                {eyebrow}
              </Text>
            ) : null}

            {renderExtruded ? (
              <PaperTitle
                text={title}
                size={22}
                align="left"
                color={spec.titleColor}
                outlineColor={PAPER.stickerWhite}
                extrudeColor={spec.extrudeColor}
                outlineWidth={2.5}
                extrudeDepth={2}
                style={styles.paperTitleTrim}
              />
            ) : (
              <Text
                accessibilityRole="header"
                numberOfLines={1}
                style={[styles.flatTitle, { color: spec.titleColor }]}
              >
                {title}
              </Text>
            )}
          </View>

          {rightSlot ? <View style={styles.rightSlot}>{rightSlot}</View> : null}

          {onClose ? (
            <Pressable
              testID={closeTestID ?? (testID ? `${testID}-close` : undefined)}
              accessibilityRole="button"
              accessibilityLabel="Close"
              hitSlop={CLOSE_HIT_SLOP}
              onPress={onClose}
              style={({ pressed }) => [
                WEB_POINTER,
                WEB_TAP_CLEAN,
                styles.closeBtn,
                PAPER_SHADOW.sm,
                {
                  backgroundColor: spec.closeBg,
                  borderColor: spec.closeBorder,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <View
                pointerEvents="none"
                style={[
                  styles.closeStitch,
                  { borderColor: spec.isDark ? PAPER.stitchLight : PAPER.stitchDark },
                ]}
              />
              {/* Crisp geometric SVG close cross (zero feathered icon or raw emoji) */}
              {hasSvg && hasLine ? (
                <Svg width={14} height={14} viewBox="0 0 14 14">
                  <Line
                    x1="2.5"
                    y1="2.5"
                    x2="11.5"
                    y2="11.5"
                    stroke={spec.closeIcon}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                  <Line
                    x1="11.5"
                    y1="2.5"
                    x2="2.5"
                    y2="11.5"
                    stroke={spec.closeIcon}
                    strokeWidth={2.4}
                    strokeLinecap="round"
                  />
                </Svg>
              ) : (
                <View style={styles.crossWrap}>
                  <View style={[styles.crossBar, styles.crossA, { backgroundColor: spec.closeIcon }]} />
                  <View style={[styles.crossBar, styles.crossB, { backgroundColor: spec.closeIcon }]} />
                </View>
              )}
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Overhanging scalloped bottom edge + rich unclipped 2-layer warm cast shadow & delicate stitch */}
      {hasSvg && (
        <View pointerEvents="none" style={styles.scallopWrap}>
          <Svg width="100%" height={18} viewBox="0 0 320 20" preserveAspectRatio="none">
            {/* Soft diffused + crisp contact cast shadows under every scallop arch (+15% depth for crisp pop) */}
            <Path d={SCALLOP_FILL_PATH} fill={PAPER.ink} fillOpacity={0.14} transform="translate(0, 3.6)" />
            <Path d={SCALLOP_FILL_PATH} fill={PAPER.ink} fillOpacity={0.27} transform="translate(0, 1.7)" />
            {/* Main sunlit scalloped paper fill */}
            <Path d={SCALLOP_FILL_PATH} fill={spec.bg} />
            {/* Subtle top-to-bottom warm tint matching multiply grain seamlessly */}
            {textured && !spec.isDark && (
              <Path d={SCALLOP_FILL_PATH} fill="#8C6A28" fillOpacity={0.05} />
            )}
            {/* Delicate dashed stitch tracing right above every scallop arch */}
            <Path
              d={SCALLOP_STITCH_PATH}
              fill="none"
              stroke={spec.stitch}
              strokeWidth={1.05}
              strokeDasharray="3.5 3"
            />
            {/* Crisp outer scallop border */}
            <Path d={SCALLOP_STROKE_PATH} fill="none" stroke={spec.border} strokeWidth={1.3} />
          </Svg>
        </View>
      )}
    </View>
  );
});

const styles = StyleSheet.create({
  host: {
    position: 'relative',
    zIndex: 6,
    overflow: 'visible',
  },
  bar: {
    position: 'relative',
    paddingTop: 12,
    paddingBottom: 10,
    paddingHorizontal: 14,
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderRightWidth: 1.5,
    overflow: 'hidden',
  },
  catchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 2,
  },
  stitchBox: {
    position: 'absolute',
    top: 4,
    left: 4,
    right: 4,
    bottom: 0,
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    borderTopWidth: 1.25,
    borderLeftWidth: 1.25,
    borderRightWidth: 1.25,
    borderBottomWidth: 0,
    borderStyle: 'dashed',
    zIndex: 3,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    zIndex: 4,
  },
  leftSlot: {
    flexShrink: 0,
  },
  iconBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  titleBlock: {
    flex: 1,
    minWidth: 0,
  },
  eyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 1,
  },
  paperTitleTrim: {
    paddingVertical: 0,
    paddingHorizontal: 0,
  },
  flatTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: 0.4,
  },
  rightSlot: {
    flexShrink: 0,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    flexShrink: 0,
  },
  closeStitch: {
    position: 'absolute',
    top: 2.5,
    right: 2.5,
    bottom: 2.5,
    left: 2.5,
    borderRadius: 14,
    borderWidth: 1,
    borderStyle: 'dashed',
  },
  crossWrap: {
    width: 14,
    height: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  crossBar: {
    position: 'absolute',
    width: 14,
    height: 2.4,
    borderRadius: 1.2,
  },
  crossA: {
    transform: [{ rotate: '45deg' }],
  },
  crossB: {
    transform: [{ rotate: '-45deg' }],
  },
  scallopWrap: {
    width: '100%',
    height: 11,
    marginTop: -1,
    overflow: 'visible',
  },
});

export default ScallopedHeader;
