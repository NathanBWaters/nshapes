/**
 * [GP-23] Lightweight worn-build visual aura & Evolution flair SVG overlay for
 * `FighterAvatar` (Customization Pillar 5: "Make it look cool").
 *
 * Exported standalone so combat (`AdventureRun.tsx`), Camp, and `FighterAvatar`
 * can mount it cleanly without extra SVG gradients or heavy particle systems.
 * Honors `useReducedMotion()`, `useAppActive()`, and `quiet`, animating strictly
 * GPU-composited `transform` and `opacity` with `cancelAnimation` cleanup.
 */
import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Svg, Circle, Polygon } from 'react-native-svg';
import { weaponRole, type WeaponRole } from '@/adventure/data/weaponRoles';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { EASE, IDLE_LOOP } from '@/utils/motion';

export interface BuildAuraTheme {
  dominantRole: WeaponRole;
  evolved: boolean;
  arcanaCount: number;
}

export const ROLE_AURA_STYLE: Record<
  WeaponRole,
  { primary: string; accent: string; label: string }
> = {
  damage: { primary: '#EA580C', accent: '#FDBA74', label: 'Ember Glow' },
  tricks: { primary: '#4F46E5', accent: '#A5B4FC', label: 'Trickster Ring' },
  gambles: { primary: '#BE123C', accent: '#FDE047', label: 'High-Roller Gold' },
  board: { primary: '#15803D', accent: '#86EFAC', label: 'Verdant Aura' },
  survival: { primary: '#0F766E', accent: '#5EEAD4', label: 'Aegis Halo' },
  insight: { primary: '#D97706', accent: '#FEF08A', label: 'Gilded Crest' },
  tempo: { primary: '#0284C7', accent: '#7DD3FC', label: 'Chrono Orbit' },
  chains: { primary: '#7C3AED', accent: '#D8B4FE', label: 'Volt Lattice' },
};

/**
 * Derive a `BuildAuraTheme` from equipped weapon IDs, active evolutions, and
 * equipped Arcana. Returns `null` for bare/early builds (< 3 weapons with no
 * active Evolution or Arcana) so early fighters stay visually uncluttered.
 */
export const deriveBuildTheme = (
  weaponIds: readonly string[],
  activeEvolutionCount = 0,
  arcanaCount = 0
): BuildAuraTheme | null => {
  if (weaponIds.length < 3 && activeEvolutionCount <= 0 && arcanaCount <= 0) {
    return null;
  }
  const counts: Partial<Record<WeaponRole, number>> = {};
  let dominantRole: WeaponRole = 'damage';
  let bestCount = -1;
  for (const id of weaponIds) {
    const role = weaponRole(id);
    const next = (counts[role] ?? 0) + 1;
    counts[role] = next;
    if (next > bestCount) {
      bestCount = next;
      dominantRole = role;
    }
  }
  return {
    dominantRole,
    evolved: activeEvolutionCount > 0,
    arcanaCount: Math.max(0, Math.round(arcanaCount)),
  };
};

export interface FighterBuildAuraProps {
  theme: BuildAuraTheme | null | undefined;
  /** Diameter matching the hosted FighterAvatar size (px) */
  size: number;
  /** Suppresses continuous ambient motion while keeping the crisp static aura ring */
  quiet?: boolean;
  testID?: string;
}

const EVO_GOLD = '#F59E0B';
const EVO_BRIGHT = '#FDE047';
const ARCANA_VIOLET = '#8B5CF6';
const INK = COLORS.slateCharcoal;
/** Tokenized seam-free breath half-period derived from `IDLE_LOOP.primePeriodsMs[0]` (2900ms) */
const AURA_BREATH_HALF_MS = Math.round(IDLE_LOOP.primePeriodsMs[0] / 2);
/** Slow orbital revolution (3x breath period for harmonic phase lock) */
const AURA_ORBIT_MS = IDLE_LOOP.primePeriodsMs[0] * 3;

export const FighterBuildAura: React.FC<FighterBuildAuraProps> = ({
  theme,
  size,
  quiet = false,
  testID = 'fighter-build-aura',
}) => {
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const shouldAnimate = Boolean(theme) && !reducedMotion && !quiet && appActive;

  const pulse = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) {
      cancelAnimation(pulse);
      cancelAnimation(spin);
      pulse.value = 0;
      spin.value = 0;
      return;
    }
    // Symmetric `EASE.drift` ping-pong guarantees C0+C1 zero-slope continuity at both ends
    pulse.value = withRepeat(
      withTiming(1, { duration: AURA_BREATH_HALF_MS, easing: EASE.drift }),
      -1,
      true
    );
    spin.value = withRepeat(
      withTiming(360, { duration: AURA_ORBIT_MS, easing: EASE.linear }),
      -1,
      false
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(spin);
    };
  }, [shouldAnimate, pulse, spin]);

  // Organic storybook halo breath: gentle luminance & subtle scale strictly within fighter bounds
  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.72 + pulse.value * 0.24,
    transform: [
      { scale: 0.96 + pulse.value * 0.04 },
      { rotate: `${(pulse.value - 0.5) * -5}deg` },
    ],
  }));

  const orbitStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${spin.value}deg` }],
  }));

  if (!theme) return null;

  const palette = ROLE_AURA_STYLE[theme.dominantRole] ?? ROLE_AURA_STYLE.damage;
  // Strictly contained inside `size` (offset = 0) so the aura never bleeds or clips past stage padding
  const ringSize = size;
  const cx = ringSize / 2;
  const rGlow = ringSize * 0.43;
  const rOuter = ringSize * 0.44;
  const rOrbit = ringSize * 0.42;
  const rInner = ringSize * 0.38;
  const arcanaNodes = Math.min(3, theme.arcanaCount);

  return (
    <View
      pointerEvents="none"
      testID={testID}
      accessibilityLabel={`${palette.label}${theme.evolved ? ', Evolved halo' : ''}${arcanaNodes > 0 ? `, ${arcanaNodes} Arcana` : ''}`}
      style={[
        st.box,
        {
          width: ringSize,
          height: ringSize,
          left: 0,
          top: 0,
        },
      ]}
    >
      {/* Soft luminous role glow + golden halo when Evolved (no harsh dashed red ring!) */}
      <Animated.View style={[StyleSheet.absoluteFill, shouldAnimate ? pulseStyle : st.staticOpacity]}>
        <Svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
          <Circle
            cx={cx}
            cy={cx}
            r={rGlow}
            fill={palette.accent}
            opacity={0.16}
          />
          <Circle
            cx={cx}
            cy={cx}
            r={rOuter}
            fill="none"
            stroke={palette.accent}
            strokeWidth={theme.evolved ? 2.2 : 1.6}
            opacity={theme.evolved ? 0.78 : 0.58}
          />
          {theme.evolved && (
            <>
              <Circle
                cx={cx}
                cy={cx}
                r={rInner}
                fill="none"
                stroke={EVO_GOLD}
                strokeWidth={1.8}
                opacity={0.9}
              />
              <Circle
                cx={cx}
                cy={cx}
                r={rOuter + 1.4}
                fill="none"
                stroke={EVO_BRIGHT}
                strokeWidth={1.2}
                opacity={0.85}
              />
            </>
          )}
          {arcanaNodes > 0 && (
            <Circle
              cx={cx}
              cy={cx}
              r={rOrbit - 1.5}
              fill="none"
              stroke={ARCANA_VIOLET}
              strokeWidth={1.4}
              strokeDasharray="3 4"
              opacity={0.78}
            />
          )}
        </Svg>
      </Animated.View>

      {/* Storybook ink-outlined orbiting glints for Arcana & Evolution flair */}
      {(arcanaNodes > 0 || theme.evolved) && (
        <Animated.View style={[StyleSheet.absoluteFill, shouldAnimate ? orbitStyle : undefined]}>
          <Svg width={ringSize} height={ringSize} viewBox={`0 0 ${ringSize} ${ringSize}`}>
            {theme.evolved &&
              [0, 90, 180, 270].map(deg => {
                const rad = (deg * Math.PI) / 180;
                const gx = cx + Math.cos(rad) * rOuter;
                const gy = cx + Math.sin(rad) * rOuter;
                return (
                  <Polygon
                    key={`evo-${deg}`}
                    points={`${gx},${gy - 3.2} ${gx + 2.2},${gy} ${gx},${gy + 3.2} ${gx - 2.2},${gy}`}
                    fill={EVO_BRIGHT}
                    stroke={INK}
                    strokeWidth={1}
                    strokeLinejoin="round"
                  />
                );
              })}
            {Array.from({ length: arcanaNodes }).map((_, i) => {
              const deg = 45 + i * 120;
              const rad = (deg * Math.PI) / 180;
              const ax = cx + Math.cos(rad) * rOrbit;
              const ay = cx + Math.sin(rad) * rOrbit;
              return (
                <Circle
                  key={`arc-${i}`}
                  cx={ax}
                  cy={ay}
                  r={2.6}
                  fill={ARCANA_VIOLET}
                  stroke={INK}
                  strokeWidth={1.1}
                />
              );
            })}
          </Svg>
        </Animated.View>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  box: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  staticOpacity: {
    opacity: 0.88,
  },
});

export default FighterBuildAura;
