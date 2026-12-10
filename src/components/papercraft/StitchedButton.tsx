import React, { memo, useCallback, useEffect, useId } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
  type GestureResponderEvent,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Circle, Defs, Line, LinearGradient, Path, Polygon, Rect, Stop, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SPRING, STAYS } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { CraftIcon, type CraftIconName } from './CraftIcons';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export type StitchedButtonVariant =
  | 'gold'
  | 'teal'
  | 'cream'
  | 'kraft'
  | 'dark'
  | 'crimson'
  | 'terracotta';

export type StitchedButtonSize = 'sm' | 'md' | 'lg';

export interface StitchedButtonProps {
  /** Button display text. */
  label?: string;
  /** Optional custom child content instead of `label`. */
  children?: React.ReactNode;
  onPress: (e: GestureResponderEvent) => void;
  /** Construction-paper button palette (all WCAG-AA >= 4.5:1 text contrast). Defaults to `'gold'`. */
  variant?: StitchedButtonVariant;
  /** Size preset (`'sm'` adds generous `hitSlop` to keep >= 44px touch targets). Defaults to `'md'`. */
  size?: StitchedButtonSize;
  /** Leading cel-shaded CraftIcon (preferred over monochrome `icon`). */
  craftIcon?: CraftIconName;
  /** Size override for `craftIcon` / `rightCraftIcon`. */
  craftIconSize?: number;
  /** Trailing cel-shaded CraftIcon (preferred over `rightIcon`). */
  rightCraftIcon?: CraftIconName;
  /** Alias for `rightCraftIcon`. */
  craftIconRight?: CraftIconName;
  /** Leading registered monochrome icon (100% backward-compatible). */
  icon?: IconName;
  /** Trailing registered monochrome icon (100% backward-compatible). */
  rightIcon?: IconName;
  /** Render fine 1px inset dashed saddle-stitching. Defaults to `true`. */
  stitched?: boolean;
  /** Pin left & right edges with authentic angled metallic silver wire staples & tiny paper puncture shadows. */
  staples?: boolean;
  /** Render a folded bottom-right dog-ear corner tab (like `Unequip` in Weapon Belt). */
  dogEar?: boolean;
  /** Add double-layered warm kraft/cream paper backing frame behind hero CTAs (like Briefing FIGHT!). */
  notched?: boolean;
  /** Render as a sculpted notched hexagonal Sunny Yellow ribbon plaque. Defaults to `false`. */
  notchedPlaque?: boolean;
  /** Stretch horizontally to fill parent width. */
  fullWidth?: boolean;
  disabled?: boolean;
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
}

interface ButtonSpec {
  bg: string;
  topSheen: string;
  bottomShade: string;
  border: string;
  ledge: string;
  text: string;
  stitch: string;
  rim: string;
  dogEarBack: string;
  isDark?: boolean;
}

const BUTTON_SPECS: Record<StitchedButtonVariant, ButtonSpec> = {
  gold: {
    bg: PAPER.gold,
    topSheen: 'rgba(255, 250, 214, 0.42)',
    bottomShade: 'rgba(196, 134, 14, 0.22)',
    border: PAPER.goldDark,
    ledge: PAPER.goldEdge,
    text: PAPER.ink,
    stitch: '#9A6914',
    rim: 'rgba(255, 253, 240, 0.85)',
    dogEarBack: '#DFB022',
  },
  teal: {
    bg: PAPER.teal,
    topSheen: 'rgba(190, 242, 236, 0.14)',
    bottomShade: 'rgba(10, 38, 38, 0.24)',
    border: PAPER.tealDark,
    ledge: '#113839',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(204, 244, 238, 0.28)',
    dogEarBack: '#1D5455',
    isDark: true,
  },
  cream: {
    bg: PAPER.cream,
    topSheen: 'rgba(255, 254, 248, 0.42)',
    bottomShade: 'rgba(140, 108, 68, 0.11)',
    border: '#BCA380',
    ledge: '#9B7F58',
    text: PAPER.ink,
    stitch: '#B29976',
    rim: 'rgba(255, 253, 245, 0.85)',
    dogEarBack: '#E4D4B8',
  },
  kraft: {
    bg: PAPER.kraft,
    topSheen: 'rgba(255, 246, 224, 0.26)',
    bottomShade: 'rgba(104, 74, 42, 0.16)',
    border: PAPER.kraftRim,
    ledge: PAPER.corrugated,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
    rim: PAPER_RIM.light,
    dogEarBack: '#BF9E70',
  },
  dark: {
    bg: PAPER.walnut,
    topSheen: 'rgba(255, 244, 224, 0.09)',
    bottomShade: 'rgba(0, 0, 0, 0.26)',
    border: PAPER.ink,
    ledge: '#1F1711',
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
    dogEarBack: '#31251D',
    isDark: true,
  },
  crimson: {
    bg: PAPER.crimson,
    topSheen: 'rgba(255, 214, 208, 0.2)',
    bottomShade: 'rgba(92, 18, 14, 0.22)',
    border: PAPER.crimsonDark,
    ledge: '#721B17',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(255, 224, 220, 0.3)',
    dogEarBack: '#A2312B',
    isDark: true,
  },
  terracotta: {
    bg: '#C24E1A',
    topSheen: 'rgba(255, 218, 190, 0.2)',
    bottomShade: 'rgba(90, 28, 6, 0.22)',
    border: '#8E350E',
    ledge: '#662307',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(255, 225, 200, 0.3)',
    dogEarBack: '#9E3C12',
    isDark: true,
  },
};

const SIZE_SPECS: Record<
  StitchedButtonSize,
  {
    minH: number;
    padV: number;
    padH: number;
    fontSize: number;
    iconSize: number;
    ledge: number;
    hitSlop: Readonly<{ top: number; bottom: number; left: number; right: number }>;
  }
> = {
  sm: { minH: 34, padV: 6, padH: 12, fontSize: 12.5, iconSize: 14, ledge: 2.5, hitSlop: { top: 6, bottom: 6, left: 6, right: 6 } },
  md: { minH: 44, padV: 10, padH: 18, fontSize: 15, iconSize: 17, ledge: 3.5, hitSlop: { top: 4, bottom: 4, left: 4, right: 4 } },
  lg: { minH: 52, padV: 13, padH: 24, fontSize: 18, iconSize: 20, ledge: 4, hitSlop: { top: 4, bottom: 4, left: 4, right: 4 } },
};

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Tactile stitched papercraft button with sunlit textured cardstock fill,
 * crisp 3.5px cardboard thickness ledge, tight dashed inner seam, interruptible
 * spring rebound, authentic angled metallic silver wire staples (`staples`),
 * optional folded dog-ear corner (`dogEar`), optional `craftIcon`, and sculpted
 * hexagonal `notchedPlaque` silhouette for hero `FIGHT!` ribbons.
 */
export const StitchedButton: React.FC<StitchedButtonProps> = memo(function StitchedButton({
  label,
  children,
  onPress,
  variant = 'gold',
  size = 'md',
  craftIcon,
  craftIconSize,
  rightCraftIcon,
  craftIconRight,
  icon,
  rightIcon,
  stitched = true,
  staples = false,
  dogEar = false,
  notched = false,
  notchedPlaque = false,
  fullWidth = false,
  disabled = false,
  accessibilityLabel,
  style,
  textStyle,
  testID,
}) {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const spec = BUTTON_SPECS[variant];
  const sz = SIZE_SPECS[size];
  const pushY = size === 'sm' ? BTN_PRESS.smallTranslateY : BTN_PRESS.translateY;
  const resolvedRightCraft = rightCraftIcon ?? craftIconRight;
  const resolvedCraftSize = craftIconSize ?? sz.iconSize + 3;

  const hasSvg = isSvgEl(Svg);
  const hasCircle = isSvgEl(Circle);
  const hasPolygon = isSvgEl(Polygon);
  const hasRect = isSvgEl(Rect);
  const hasLine = isSvgEl(Line);
  const hasPath = isSvgEl(Path);
  const hasGradient = isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

  useEffect(() => {
    if (disabled) {
      cancelAnimation(pressed);
      pressed.value = 0;
    }
  }, [disabled, pressed]);

  useEffect(() => () => cancelAnimation(pressed), [pressed]);

  const handlePressIn = useCallback(() => {
    if (disabled) return;
    cancelAnimation(pressed);
    pressed.value = withTiming(1, {
      duration: BTN_PRESS.pressInMs,
      easing: EASE.ui,
      ...(reducedMotion ? STAYS : {}),
    });
  }, [disabled, pressed, reducedMotion]);

  const handlePressOut = useCallback(() => {
    cancelAnimation(pressed);
    if (reducedMotion) {
      pressed.value = withTiming(0, {
        duration: BTN_PRESS.pressInMs,
        easing: EASE.ui,
        ...STAYS,
      });
    } else {
      pressed.value = withSpring(0, SPRING.snappy);
    }
  }, [pressed, reducedMotion]);

  const animStyle = useAnimatedStyle(() => {
    if (reducedMotion) {
      const baseOpacity = disabled ? 0.48 : 1;
      const targetOpacity = disabled ? 0.48 : BTN_PRESS.reducedOpacity;
      return {
        opacity: baseOpacity + (targetOpacity - baseOpacity) * pressed.value,
        transform: [{ translateY: 0 }, { scale: 1 }],
      };
    }
    return {
      transform: [
        { translateY: pressed.value * pushY },
        { scale: 1 - pressed.value * (1 - BTN_PRESS.scale) },
      ],
    };
  });

  const hitSlopObj = sz.hitSlop;

  /** Authentic angled metallic silver wire staple with tiny dark paper puncture pinholes & specular gleam. */
  const renderWireStaple = (side: 'left' | 'right', offset = -4) => {
    const tilt = side === 'left' ? '-18deg' : '-16deg';
    const gradId = `sb-st-${side}-${safeId}`;
    return (
      <View
        pointerEvents="none"
        style={[
          styles.stapleHost,
          side === 'left' ? { left: offset } : { right: offset },
          { transform: [{ rotate: tilt }] },
        ]}
      >
        {hasSvg && hasRect && hasCircle ? (
          <Svg width={20} height={10} viewBox="0 0 20 10">
            {hasGradient && (
              <Defs>
                <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                  <Stop offset="0" stopColor="#F5F8FA" />
                  <Stop offset="0.45" stopColor="#C3CDD4" />
                  <Stop offset="0.82" stopColor="#859099" />
                  <Stop offset="1" stopColor="#606A73" />
                </LinearGradient>
              </Defs>
            )}
            {/* Tiny dark paper puncture pinholes where the staple legs pierce the cardstock */}
            <Circle cx={2.4} cy={5.1} r={1.45} fill="#3F2B16" fillOpacity={0.72} />
            <Circle cx={17.6} cy={5.1} r={1.45} fill="#3F2B16" fillOpacity={0.72} />
            {/* Warm cast drop shadow underneath raised steel wire bar */}
            <Rect
              x={2.1}
              y={4.4}
              width={15.8}
              height={3.2}
              rx={1.4}
              fill={PAPER.ink}
              fillOpacity={0.34}
            />
            {/* Brushed metallic silver wire bar */}
            <Rect
              x={1.8}
              y={3.1}
              width={16.4}
              height={3.1}
              rx={1.35}
              fill={hasGradient ? `url(#${gradId})` : '#C3CDD4'}
              stroke="#535D66"
              strokeWidth={0.7}
            />
            {/* Razor-crisp top steel specular gleam */}
            {hasLine && (
              <Line
                x1={3.4}
                y1={4.0}
                x2={16.6}
                y2={4.0}
                stroke="#FFFFFF"
                strokeOpacity={0.85}
                strokeWidth={0.75}
                strokeLinecap="round"
              />
            )}
          </Svg>
        ) : (
          <View style={styles.stapleFallback} />
        )}
      </View>
    );
  };

  const renderLeadingIcon = () => {
    if (craftIcon) {
      return <CraftIcon name={craftIcon} size={resolvedCraftSize} />;
    }
    if (icon) {
      return <Icon name={icon} size={sz.iconSize} color={spec.text} noShadow />;
    }
    return null;
  };

  const renderTrailingIcon = () => {
    if (resolvedRightCraft) {
      return <CraftIcon name={resolvedRightCraft} size={resolvedCraftSize} />;
    }
    if (rightIcon) {
      return <Icon name={rightIcon} size={sz.iconSize} color={spec.text} noShadow />;
    }
    return null;
  };

  // Sculpted notched hexagonal ribbon plaque mode (100% optional, default false)
  if (notchedPlaque && hasSvg && hasPolygon) {
    return (
      <AnimatedPressable
        testID={testID}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? label}
        accessibilityState={{ disabled: !!disabled }}
        disabled={disabled}
        hitSlop={hitSlopObj}
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          !disabled && WEB_POINTER,
          WEB_TAP_CLEAN,
          styles.wrapper,
          fullWidth && styles.fullWidth,
          style,
          animStyle,
        ]}
      >
        <View
          style={[
            styles.plaqueHost,
            fullWidth && styles.fullWidth,
            {
              minHeight: sz.minH + 4,
              paddingVertical: sz.padV + 1,
              paddingHorizontal: Math.max(sz.padH + 14, 34),
              opacity: disabled ? 0.5 : 1,
            },
          ]}
        >
          {/* Layered hexagonal cream cut-paper mat + sunlit Sunny Yellow ribbon face */}
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 240 56" preserveAspectRatio="none">
              {hasGradient && (
                <Defs>
                  <LinearGradient id={`sb-plaque-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={variant === 'gold' ? '#FFE46B' : spec.bg} />
                    <Stop offset="0.52" stopColor={spec.bg} />
                    <Stop offset="1" stopColor={variant === 'gold' ? '#DFA41C' : spec.border} />
                  </LinearGradient>
                </Defs>
              )}

              {/* Grounded tabletop drop shadow */}
              <Polygon
                points="18,6 222,6 238,29 222,52 18,52 2,29"
                fill={PAPER.ink}
                fillOpacity={0.24}
                transform="translate(0, 2.6)"
              />
              {/* Outer cream-white die-cut notched cardstock mat */}
              <Polygon
                points="17,3 223,3 238,26.5 223,50 17,50 2,26.5"
                fill={PAPER.stickerWhite}
                stroke="#C9B390"
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
              {/* Sculpted 3.5px bottom thickness ledge */}
              <Polygon
                points="21,11.5 219,11.5 232,29.8 219,48.5 21,48.5 8,29.8"
                fill={spec.ledge}
                stroke={spec.ledge}
                strokeWidth={1}
                strokeLinejoin="round"
              />
              {/* Main hexagonal Sunny Yellow face */}
              <Polygon
                points="21,7 219,7 232,26 219,44.5 21,44.5 8,26"
                fill={hasGradient ? `url(#sb-plaque-${safeId})` : spec.bg}
                stroke={spec.border}
                strokeWidth={1.4}
                strokeLinejoin="round"
              />
              {/* Fine 1px dashed saddle-stitch inside hexagonal contour */}
              {stitched && (
                <Polygon
                  points="24,10.5 216,10.5 227,26 216,41 24,41 13,26"
                  fill="none"
                  stroke={spec.stitch}
                  strokeWidth={1.1}
                  strokeDasharray="4 3"
                  strokeLinejoin="round"
                />
              )}
            </Svg>
          </View>

          {staples && (
            <>
              {renderWireStaple('left', 4)}
              {renderWireStaple('right', 4)}
            </>
          )}

          <View style={styles.contentRow}>
            {renderLeadingIcon()}
            {children ?? (
              <Text
                numberOfLines={1}
                style={[
                  styles.label,
                  {
                    color: spec.text,
                    fontSize: sz.fontSize,
                  },
                  textStyle,
                ]}
              >
                {label}
              </Text>
            )}
            {renderTrailingIcon()}
          </View>
        </View>
      </AnimatedPressable>
    );
  }

  return (
    <AnimatedPressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled}
      hitSlop={hitSlopObj}
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={[
        !disabled && WEB_POINTER,
        WEB_TAP_CLEAN,
        styles.wrapper,
        fullWidth && styles.fullWidth,
        style,
        animStyle,
      ]}
    >
      {/* Optional double-layered warm cream/kraft cut-paper backing mat behind notched hero CTAs */}
      {notched && (
        <View
          pointerEvents="none"
          style={[
            styles.notchedMat,
            PAPER_SHADOW.sm,
            { borderRadius: RADIUS.button + 4 },
          ]}
        />
      )}

      <View
        style={[
          styles.buttonFace,
          PAPER_SHADOW.sm,
          fullWidth && styles.fullWidth,
          {
            minHeight: sz.minH,
            paddingVertical: sz.padV,
            paddingHorizontal: staples ? Math.max(sz.padH, 28) : sz.padH,
            backgroundColor: spec.bg,
            borderColor: spec.border,
            borderBottomWidth: sz.ledge,
            borderBottomColor: spec.ledge,
            borderRadius: notched ? 10 : RADIUS.button,
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        <PaperTextureLayer
          tone={variant === 'kraft' ? 'kraft' : 'cream'}
          opacity={Platform.OS === 'web' ? (spec.isDark ? 0.22 : 0.32) : 0.16}
          blendMode="multiply"
        />

        <View pointerEvents="none" style={[styles.topSheenBand, { backgroundColor: spec.topSheen }]} />
        <View pointerEvents="none" style={[styles.bottomShadeBand, { backgroundColor: spec.bottomShade }]} />
        <View pointerEvents="none" style={[styles.topRim, { backgroundColor: spec.rim }]} />

        {stitched && (
          <View
            pointerEvents="none"
            style={[
              styles.stitchBox,
              {
                borderColor: spec.stitch,
                borderRadius: Math.max(4, (notched ? 10 : RADIUS.button) - 4),
              },
            ]}
          />
        )}

        {/* Optional folded bottom-right dog-ear corner (Ref 03 Unequip tab) */}
        {dogEar && hasSvg && hasPath && (
          <View pointerEvents="none" style={styles.dogEarWrap}>
            <Svg width={14} height={14} viewBox="0 0 14 14">
              <Path d="M 3 14 L 14 14 L 14 3 Z" fill={PAPER.kraftTray} />
              <Path d="M 1 14 Q 6 9 14 1 L 14 4 L 4 14 Z" fill={PAPER.ink} fillOpacity={0.18} />
              <Path
                d="M 3 14 Q 4.4 7.5 4.8 4.8 Q 8.5 4.4 14 3 Z"
                fill={spec.dogEarBack}
                stroke={spec.border}
                strokeWidth={0.85}
                strokeLinejoin="round"
              />
            </Svg>
          </View>
        )}

        <View style={styles.contentRow}>
          {renderLeadingIcon()}
          {children ?? (
            <Text
              numberOfLines={1}
              style={[
                styles.label,
                {
                  color: spec.text,
                  fontSize: sz.fontSize,
                },
                textStyle,
              ]}
            >
              {label}
            </Text>
          )}
          {renderTrailingIcon()}
        </View>
      </View>

      {/* Authentic angled metallic silver wire staples piercing left & right button edges */}
      {staples && (
        <>
          {renderWireStaple('left', -4)}
          {renderWireStaple('right', -4)}
        </>
      )}
    </AnimatedPressable>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignSelf: 'flex-start',
    overflow: 'visible',
  },
  fullWidth: {
    alignSelf: 'stretch',
    width: '100%',
  },
  plaqueHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  notchedMat: {
    position: 'absolute',
    top: -3.5,
    bottom: -3.5,
    left: -4.5,
    right: -4.5,
    backgroundColor: PAPER.stickerWhite,
    borderWidth: 1.25,
    borderColor: '#C5AC86',
  },
  buttonFace: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.25,
    overflow: 'hidden',
  },
  topSheenBand: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '46%',
    zIndex: 2,
  },
  bottomShadeBand: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    height: '36%',
    zIndex: 2,
  },
  topRim: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1,
    zIndex: 4,
  },
  stitchBox: {
    position: 'absolute',
    top: 3.5,
    right: 3.5,
    bottom: 3.5,
    left: 3.5,
    borderWidth: 1,
    borderStyle: 'dashed',
    zIndex: 5,
  },
  dogEarWrap: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: 14,
    height: 14,
    zIndex: 7,
  },
  contentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    zIndex: 6,
    maxWidth: '100%',
  },
  label: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    letterSpacing: 0.9,
  },
  stapleHost: {
    position: 'absolute',
    top: '50%',
    marginTop: -5,
    width: 20,
    height: 10,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 9,
  },
  stapleFallback: {
    width: 14,
    height: 3.5,
    borderRadius: 1.5,
    backgroundColor: '#C3CDD4',
    borderWidth: 0.75,
    borderColor: '#535D66',
  },
});

export default StitchedButton;
