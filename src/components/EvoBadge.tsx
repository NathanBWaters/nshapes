/**
 * Unified `TRIOEVO` Evolution Counter Iconography (`EvoBadge.tsx`).
 *
 * Mirrors the exact sculpted die-cut sticker aesthetic of the `EVO` half of
 * `assets/papercraft/home-title-logo.webp`:
 *   - Warm cream die-cut cardstock rim (`#FAF6EA`) with kraft paper border (`#B89F7D`)
 *   - Bold ember-orange `EVO` lettering (`#DF5A00` / `#E56217`)
 *   - Signature golden 4-point paper-cut sparkle (`#F5BE38`)
 *
 * Reused across:
 *  - Inline tappable `{evo}` tokens inside evolution descriptions (`EvoRichText.tsx`)
 *  - Live top-HUD battle counter pill (`EvoHudPill` in `BattleHudShared.tsx` / `AdventureRun.tsx`)
 *  - Fighter Buddy EVO Counter explainer (`EvoCounterExplainer.tsx`)
 */
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import { Path, Svg } from 'react-native-svg';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { formatBigNumber } from '@/utils/bigNumber';

export const EVO_ACCENT = '#DF5A00';
export const EVO_ACCENT_DARK = '#9A3412';
export const EVO_CREAM = '#FAF6EA';
export const EVO_KRAFT_EDGE = '#B89F7D';
export const EVO_GOLD = '#F5BE38';
export const EVO_GOLD_DEEP = '#D99B16';

/**
 * Golden 4-point paper-cut sparkle matching the `TRIOEVO` title logo (`home-title-logo.webp`).
 * Bold silhouette engineered to stay razor-sharp down to 9px.
 */
export const EvoGlyph: React.FC<{
  size?: number;
  color?: string;
  strokeColor?: string;
}> = ({ size = 14, color = EVO_GOLD, strokeColor = EVO_GOLD_DEEP }) => (
  <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden importantForAccessibility="no">
    <Path
      d="M12 1.2L14.9 9.1L22.8 12L14.9 14.9L12 22.8L9.1 14.9L1.2 12L9.1 9.1Z"
      fill={color}
      stroke={strokeColor}
      strokeWidth={1.3}
      strokeLinejoin="round"
    />
  </Svg>
);

/**
 * Compact tappable die-cut `[EVO ✦]` sticker pill rendered wherever `{evo}` appears in descriptions.
 * Matches the ember-orange `EVO` + cream cardstock rim + golden sparkle of the `TRIOEVO` title logo.
 */
export const EvoInlinePill: React.FC<{
  onPress?: () => void;
  liveCount?: number;
  compact?: boolean;
  testID?: string;
}> = ({ onPress, liveCount, compact = false, testID }) => {
  const showCount = liveCount !== undefined;
  const pill = (
    <View
      style={[
        st.inlinePill,
        compact && st.inlinePillCompact,
        Platform.OS === 'web' && (st.inlineWeb as ViewStyle),
      ]}
    >
      <Text style={[st.inlineText, compact && st.inlineTextCompact]} allowFontScaling={false}>
        {showCount ? `EVO ${liveCount}` : 'EVO'}
      </Text>
      <EvoGlyph size={compact ? 9 : 10.5} />
    </View>
  );
  if (!onPress) return pill;
  return (
    <TouchableOpacity
      testID={testID ?? 'evo-inline-pill'}
      onPress={onPress}
      activeOpacity={0.78}
      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
      accessibilityRole="button"
      accessibilityLabel={
        showCount
          ? `EVO Counter, currently ${liveCount}. Tap to learn how it works.`
          : 'EVO Counter. Tap to learn how it works.'
      }
      style={Platform.OS === 'web' ? (st.inlineWebWrap as ViewStyle) : undefined}
    >
      {pill}
    </TouchableOpacity>
  );
};

/**
 * Live top-HUD battle counter sticker (`[✦ EVO 4]`) matching the `TRIOEVO` title-logo
 * cream die-cut + ember-orange `EVO` + golden sparkle, with GPU-composited spring pop
 * and floating `+1` / `-N` spark on every Evolution Counter change.
 */
export const EvoHudPill: React.FC<{
  count: number;
  onPress?: () => void;
  compact?: boolean;
  highlightPulse?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}> = ({ count, onPress, compact = false, highlightPulse = false, style, testID = 'hud-evo-counter' }) => {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const prevCountRef = useRef(count);
  const [deltaLabel, setDeltaLabel] = useState<string | null>(null);
  const deltaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const popScale = useSharedValue(1);
  const deltaY = useSharedValue(0);
  const deltaOpacity = useSharedValue(0);

  useEffect(() => {
    const prev = prevCountRef.current;
    prevCountRef.current = count;
    if (count === prev) return;
    const diff = count - prev;
    const label = diff > 0 ? `+${diff}` : `${diff}`;
    setDeltaLabel(label);

    if (deltaTimerRef.current) {
      clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = null;
    }

    if (appActive && !reducedMotion) {
      popScale.value = withSequence(
        withTiming(SCALE.pop * 1.12, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.snappy)
      );
      deltaOpacity.value = 1;
      deltaY.value = 2;
      deltaY.value = withTiming(-14, { duration: MS.hero, easing: EASE.exit });
      deltaOpacity.value = withSequence(
        withTiming(1, { duration: MS.feedback }),
        withTiming(0, { duration: MS.move, easing: EASE.exit })
      );
    }

    deltaTimerRef.current = setTimeout(() => {
      deltaTimerRef.current = null;
      setDeltaLabel(null);
    }, MS.hero + 80);
  }, [count, appActive, reducedMotion, popScale, deltaY, deltaOpacity]);

  useEffect(() => () => {
    if (deltaTimerRef.current) {
      clearTimeout(deltaTimerRef.current);
      deltaTimerRef.current = null;
    }
    cancelAnimation(popScale);
    cancelAnimation(deltaY);
    cancelAnimation(deltaOpacity);
  }, [popScale, deltaY, deltaOpacity]);

  const pillAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
  }));

  const deltaAnimStyle = useAnimatedStyle(() => ({
    opacity: deltaOpacity.value,
    transform: [{ translateY: deltaY.value }],
  }));

  const countText = formatBigNumber(count, { compactFrom: 1000, decimals: 0 });
  const isHot = count > 0;

  return (
    <View style={[st.hudWrap, style]}>
      <Animated.View style={pillAnimStyle}>
        <TouchableOpacity
          testID={testID}
          onPress={onPress}
          activeOpacity={0.82}
          hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel={`EVO Counter ${count}. Tap for explanation.`}
          style={[
            st.hudPill,
            compact && st.hudPillCompact,
            !isHot && st.hudPillIdle,
            highlightPulse && st.hudPillHighlight,
          ]}
        >
          <EvoGlyph size={compact ? 11 : 13} color={isHot ? EVO_GOLD : '#E8C988'} />
          <Text style={[st.hudLabel, compact && st.hudLabelCompact, !isHot && st.hudLabelIdle]} allowFontScaling={false}>
            EVO
          </Text>
          <View style={[st.hudNumChip, !isHot && st.hudNumChipIdle]}>
            <Text style={[st.hudNumText, compact && st.hudNumTextCompact, !isHot && st.hudNumTextIdle]} allowFontScaling={false}>
              {countText}
            </Text>
          </View>
        </TouchableOpacity>
      </Animated.View>
      {deltaLabel !== null && (
        <Animated.View pointerEvents="none" style={[st.deltaFloat, deltaAnimStyle]}>
          <Text
            style={[
              st.deltaText,
              deltaLabel.startsWith('-') && st.deltaTextSpend,
            ]}
            allowFontScaling={false}
          >
            {deltaLabel}
          </Text>
        </Animated.View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  inlineWebWrap: {
    display: 'inline-flex' as unknown as 'flex',
    verticalAlign: 'middle',
    marginHorizontal: 2,
  } as ViewStyle,
  inlineWeb: {
    display: 'inline-flex' as unknown as 'flex',
    verticalAlign: 'middle',
  } as ViewStyle,
  inlinePill: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2.5,
    backgroundColor: EVO_CREAM,
    borderWidth: 1.5,
    borderColor: EVO_KRAFT_EDGE,
    borderBottomWidth: 2.5,
    borderBottomColor: '#9C8360',
    borderRadius: 7,
    paddingHorizontal: 5,
    height: 20,
    minWidth: 42,
    marginHorizontal: 1.5,
  },
  inlinePillCompact: {
    height: 19,
    minWidth: 38,
    paddingHorizontal: 4,
    borderRadius: 6,
    borderBottomWidth: 2,
  },
  inlineText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '900',
    color: EVO_ACCENT,
    letterSpacing: 0.5,
  },
  inlineTextCompact: {
    fontSize: 11,
    lineHeight: 12.5,
    letterSpacing: 0.3,
  },
  hudWrap: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: EVO_CREAM,
    borderWidth: 1.5,
    borderColor: EVO_KRAFT_EDGE,
    borderBottomWidth: 2.5,
    borderBottomColor: '#9C8360',
    borderRadius: 999,
    paddingLeft: 6,
    paddingRight: 3.5,
    paddingVertical: 2,
    ...PAPER_SHADOW.sm,
  },
  hudPillCompact: {
    paddingLeft: 5.5,
    paddingRight: 3,
    paddingVertical: 1.5,
    gap: 3,
  },
  hudPillIdle: {
    backgroundColor: '#F3EBDC',
    borderColor: '#C4B194',
  },
  hudPillHighlight: {
    borderColor: EVO_ACCENT,
  },
  hudLabel: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: EVO_ACCENT,
    letterSpacing: 0.6,
  },
  hudLabelCompact: {
    fontSize: 11,
    letterSpacing: 0.4,
  },
  hudLabelIdle: {
    color: '#B45309',
    opacity: 0.85,
  },
  hudNumChip: {
    backgroundColor: EVO_ACCENT,
    borderRadius: 999,
    minWidth: 18,
    paddingHorizontal: 5,
    paddingVertical: 0.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hudNumChipIdle: {
    backgroundColor: '#D6C4A8',
  },
  hudNumText: {
    fontFamily: MONO_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFDF7',
  },
  hudNumTextCompact: {
    fontSize: 11,
  },
  hudNumTextIdle: {
    color: '#57534E',
  },
  deltaFloat: {
    position: 'absolute',
    top: -13,
    alignSelf: 'center',
    backgroundColor: EVO_GOLD,
    borderWidth: 1.2,
    borderColor: COLORS.deepOnyx,
    borderRadius: 999,
    paddingHorizontal: 5,
    paddingVertical: 0.5,
  },
  deltaText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.deepOnyx,
  },
  deltaTextSpend: {
    color: '#B91C1C',
  },
});
