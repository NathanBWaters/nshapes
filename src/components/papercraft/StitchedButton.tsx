import React, { useCallback, useEffect, useId } from 'react';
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
import { Circle, Defs, LinearGradient, Polygon, Stop, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_RIM, PAPER_SHADOW, RADIUS } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, SPRING, STAYS } from '@/utils/motion';
import { PaperTextureLayer } from '@/utils/paperTextures';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';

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
  /** Leading registered icon. */
  icon?: IconName;
  /** Trailing registered icon. */
  rightIcon?: IconName;
  /** Render fine 1px inset dashed saddle-stitching. Defaults to `true`. */
  stitched?: boolean;
  /** Pin left & right inner margins with dimensional shaded antique-brass craft brads/pins. */
  staples?: boolean;
  /** Add double-layered warm kraft/cream paper backing frame behind hero CTAs (like Briefing FIGHT!). */
  notched?: boolean;
  /** Render as a sculpted notched hexagonal golden ribbon plaque with antique-brass brads (`t1_out_05.jpg`). Defaults to `false`. */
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
  isDark?: boolean;
}

const BUTTON_SPECS: Record<StitchedButtonVariant, ButtonSpec> = {
  gold: {
    bg: '#E8B84A',
    topSheen: 'rgba(255, 232, 162, 0.34)',
    bottomShade: 'rgba(180, 122, 20, 0.24)',
    border: '#B8831E',
    ledge: '#9E6C16',
    text: PAPER.ink,
    stitch: '#9D6E22',
    rim: 'rgba(255, 249, 230, 0.72)',
  },
  teal: {
    bg: PAPER.teal,
    topSheen: 'rgba(180, 238, 228, 0.14)',
    bottomShade: 'rgba(12, 42, 38, 0.22)',
    border: PAPER.tealDark,
    ledge: '#0F3630',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(196, 240, 232, 0.24)',
    isDark: true,
  },
  cream: {
    bg: PAPER.cream,
    topSheen: 'rgba(255, 253, 246, 0.35)',
    bottomShade: 'rgba(140, 108, 68, 0.1)',
    border: '#BCA584',
    ledge: '#9E825B',
    text: PAPER.ink,
    stitch: '#B59E7D',
    rim: PAPER_RIM.light,
  },
  kraft: {
    bg: PAPER.kraft,
    topSheen: 'rgba(255, 246, 224, 0.24)',
    bottomShade: 'rgba(104, 74, 42, 0.14)',
    border: PAPER.kraftRim,
    ledge: PAPER.corrugated,
    text: PAPER.ink,
    stitch: PAPER.stitchDark,
    rim: PAPER_RIM.light,
  },
  dark: {
    bg: PAPER.walnut,
    topSheen: 'rgba(255, 244, 224, 0.08)',
    bottomShade: 'rgba(0, 0, 0, 0.24)',
    border: PAPER.ink,
    ledge: '#201812',
    text: PAPER.cream,
    stitch: PAPER.stitchLight,
    rim: PAPER_RIM.dark,
    isDark: true,
  },
  crimson: {
    bg: PAPER.crimson,
    topSheen: 'rgba(255, 210, 204, 0.18)',
    bottomShade: 'rgba(92, 18, 14, 0.22)',
    border: PAPER.crimsonDark,
    ledge: '#701916',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(255, 220, 215, 0.28)',
    isDark: true,
  },
  terracotta: {
    bg: '#C24E1A',
    topSheen: 'rgba(255, 218, 190, 0.18)',
    bottomShade: 'rgba(90, 28, 6, 0.22)',
    border: '#8E350E',
    ledge: '#662307',
    text: '#FFFFFF',
    stitch: PAPER.stitchLight,
    rim: 'rgba(255, 225, 200, 0.28)',
    isDark: true,
  },
};

const SIZE_SPECS: Record<
  StitchedButtonSize,
  { minH: number; padV: number; padH: number; fontSize: number; iconSize: number; ledge: number; hitSlop: number }
> = {
  sm: { minH: 34, padV: 6, padH: 12, fontSize: 12.5, iconSize: 14, ledge: 2.5, hitSlop: 6 },
  md: { minH: 44, padV: 10, padH: 18, fontSize: 15, iconSize: 17, ledge: 3, hitSlop: 4 },
  lg: { minH: 52, padV: 13, padH: 24, fontSize: 18, iconSize: 20, ledge: 3.5, hitSlop: 4 },
};

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

/**
 * Tactile stitched papercraft button with matte honey-gold shading, clean 3px
 * bottom thickness lip, fine 1px dashed saddle-stitching, interruptible spring
 * rebound, dimensional shaded brass brads, and optional sculpted hexagonal
 * `notchedPlaque` silhouette for hero `FIGHT!` ribbons.
 */
export const StitchedButton: React.FC<StitchedButtonProps> = ({
  label,
  children,
  onPress,
  variant = 'gold',
  size = 'md',
  icon,
  rightIcon,
  stitched = true,
  staples = false,
  notched = false,
  notchedPlaque = false,
  fullWidth = false,
  disabled = false,
  accessibilityLabel,
  style,
  textStyle,
  testID,
}) => {
  const rawId = useId();
  const safeId = rawId.replace(/[^a-zA-Z0-9_-]/g, '');
  const reducedMotion = useReducedMotion();
  const pressed = useSharedValue(0);
  const spec = BUTTON_SPECS[variant];
  const sz = SIZE_SPECS[size];
  const pushY = size === 'sm' ? BTN_PRESS.smallTranslateY : BTN_PRESS.translateY;
  const hasSvg = isSvgEl(Svg);
  const hasCircle = isSvgEl(Circle);
  const hasPolygon = isSvgEl(Polygon);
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

  const hitSlopObj = {
    top: sz.hitSlop,
    bottom: sz.hitSlop,
    left: sz.hitSlop,
    right: sz.hitSlop,
  };

  const renderBrassBrad = (side: 'left' | 'right', inset = 8) => (
    <View
      pointerEvents="none"
      style={[styles.brad, side === 'left' ? { left: inset } : { right: inset }]}
    >
      {hasSvg && hasCircle ? (
        <Svg width={12} height={12} viewBox="0 0 12 12">
          <Circle cx={6.3} cy={7.1} r={4.1} fill={PAPER.ink} fillOpacity={0.32} />
          <Circle cx={6} cy={6} r={4.1} fill="#7B5416" />
          <Circle cx={5.8} cy={5.8} r={3.2} fill="#D8A234" />
          <Circle cx={5.1} cy={5.0} r={1.85} fill="#F7D87A" />
          <Circle cx={4.6} cy={4.5} r={0.75} fill="#FFFDF4" />
        </Svg>
      ) : (
        <View style={styles.bradFallback} />
      )}
    </View>
  );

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
          {/* Layered hexagonal paper mat + sculpted honey-gold ribbon face */}
          <View pointerEvents="none" style={StyleSheet.absoluteFillObject}>
            <Svg width="100%" height="100%" viewBox="0 0 240 56" preserveAspectRatio="none">
              {hasGradient && (
                <Defs>
                  <LinearGradient id={`sb-plaque-${safeId}`} x1="0" y1="0" x2="0" y2="1">
                    <Stop offset="0" stopColor={variant === 'gold' ? '#F5CE62' : spec.bg} />
                    <Stop offset="0.55" stopColor={spec.bg} />
                    <Stop offset="1" stopColor={variant === 'gold' ? '#D69A26' : spec.border} />
                  </LinearGradient>
                </Defs>
              )}

              {/* Grounded tabletop drop shadow */}
              <Polygon
                points="18,6 222,6 238,29 222,52 18,52 2,29"
                fill={PAPER.ink}
                fillOpacity={0.22}
                transform="translate(0, 2.5)"
              />
              {/* Outer cream-kraft notched cardstock mat */}
              <Polygon
                points="17,3 223,3 238,26.5 223,50 17,50 2,26.5"
                fill={PAPER.cream}
                stroke="#C5AF8E"
                strokeWidth={1.3}
                strokeLinejoin="round"
              />
              {/* Sculpted bottom thickness ledge */}
              <Polygon
                points="21,11 219,11 232,29.5 219,48 21,48 8,29.5"
                fill={spec.ledge}
                stroke={spec.ledge}
                strokeWidth={1}
                strokeLinejoin="round"
              />
              {/* Main hexagonal honey-gold face */}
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

          {renderBrassBrad('left', 14)}
          {renderBrassBrad('right', 14)}

          <View style={styles.contentRow}>
            {icon ? <Icon name={icon} size={sz.iconSize} color={spec.text} /> : null}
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
            {rightIcon ? <Icon name={rightIcon} size={sz.iconSize} color={spec.text} /> : null}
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
      {/* Optional double-layered warm kraft backing mat behind notched buttons (zero white halo) */}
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
            paddingHorizontal: staples ? Math.max(sz.padH, 26) : sz.padH,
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
          opacity={Platform.OS === 'web' ? (spec.isDark ? 0.18 : 0.3) : 0.14}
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

        {staples && (
          <>
            {renderBrassBrad('left', 8)}
            {renderBrassBrad('right', 8)}
          </>
        )}

        <View style={styles.contentRow}>
          {icon ? <Icon name={icon} size={sz.iconSize} color={spec.text} /> : null}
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
          {rightIcon ? <Icon name={rightIcon} size={sz.iconSize} color={spec.text} /> : null}
        </View>
      </View>
    </AnimatedPressable>
  );
};

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
    alignSelf: 'flex-start',
  },
  fullWidth: {
    alignSelf: 'stretch',
    width: '100%',
  },
  plaqueHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notchedMat: {
    position: 'absolute',
    top: -3.5,
    bottom: -3.5,
    left: -4.5,
    right: -4.5,
    backgroundColor: PAPER.kraftTray,
    borderWidth: 1.25,
    borderColor: '#B89C74',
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
    height: '38%',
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
  brad: {
    position: 'absolute',
    top: '50%',
    marginTop: -6,
    width: 12,
    height: 12,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 7,
  },
  bradFallback: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#D8A234',
    borderWidth: 1,
    borderColor: '#7B5416',
  },
});

export default StitchedButton;
