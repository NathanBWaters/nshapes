import React, { memo, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Svg, Circle, Polygon } from 'react-native-svg';
import { weaponRole, type WeaponRole } from '@/adventure/data/weaponRoles';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { EASE } from '@/utils/motion';

export interface BuildAuraTheme { dominantRole: WeaponRole; evolved: boolean }

export const ROLE_AURA_STYLE: Record<WeaponRole, { primary: string; accent: string; label: string }> = {
  damage: { primary: '#EA580C', accent: '#FDBA74', label: 'Ember Glow' },
  tricks: { primary: '#4F46E5', accent: '#A5B4FC', label: 'Trickster Ring' },
  gambles: { primary: '#BE123C', accent: '#FDE047', label: 'High-Roller Gold' },
  board: { primary: '#15803D', accent: '#86EFAC', label: 'Verdant Aura' },
  survival: { primary: '#0F766E', accent: '#5EEAD4', label: 'Aegis Halo' },
  insight: { primary: '#D97706', accent: '#FEF08A', label: 'Gilded Crest' },
  tempo: { primary: '#0284C7', accent: '#7DD3FC', label: 'Chrono Orbit' },
  chains: { primary: '#7C3AED', accent: '#D8B4FE', label: 'Volt Lattice' },
};

export const deriveBuildTheme = (weaponIds: readonly string[], activeEvolutionCount = 0): BuildAuraTheme | null => {
  if (weaponIds.length < 3 && activeEvolutionCount <= 0) return null;
  const counts: Partial<Record<WeaponRole, number>> = {};
  let dominantRole: WeaponRole = 'damage', best = -1;
  for (const id of weaponIds) {
    const role = weaponRole(id);
    const next = (counts[role] ?? 0) + 1;
    counts[role] = next;
    if (next > best) { best = next; dominantRole = role; }
  }
  return { dominantRole, evolved: activeEvolutionCount > 0 };
};

export interface FighterBuildAuraProps {
  theme: BuildAuraTheme | null | undefined;
  size: number;
  quiet?: boolean;
  /** Increment on matches / weapon procs to replay a crisp finite breath & orbit flourish */
  pulseKey?: number;
  testID?: string;
}

const EVO_GOLD = '#F59E0B', EVO_BRIGHT = '#FDE047', INK = COLORS.slateCharcoal;
const AURA_BREATH_HALF_MS = 420;
const AURA_ORBIT_MS = 1150;
const GLINTS = [0, 90, 180, 270] as const;

export const FighterBuildAura: React.FC<FighterBuildAuraProps> = memo(function FighterBuildAura({
  theme, size, quiet = false, pulseKey = 0, testID = 'fighter-build-aura',
}) {
  const reducedMotion = useReducedMotion();
  const appActive = useAppActive();
  const shouldAnimate = Boolean(theme) && !reducedMotion && !quiet && appActive;
  const shouldSpin = shouldAnimate && Boolean(theme?.evolved);
  const dominantRole = theme?.dominantRole;
  const pulse = useSharedValue(1), spin = useSharedValue(0);

  useEffect(() => {
    if (!shouldAnimate) { cancelAnimation(pulse); pulse.value = 1; return; }
    // Crisp finite storybook breath on entry / build change / match, then rests luminous at 0 idle RAFs
    pulse.value = 0;
    pulse.value = withRepeat(withTiming(1, { duration: AURA_BREATH_HALF_MS, easing: EASE.drift }), 3, true);
    return () => cancelAnimation(pulse);
  }, [shouldAnimate, dominantRole, pulseKey, pulse]);

  useEffect(() => {
    if (!shouldSpin) { cancelAnimation(spin); spin.value = 0; return; }
    // Graceful single orbit sweep on Evolution awaken / match instead of pinning ProMotion 24/7
    spin.value = 0;
    spin.value = withRepeat(withTiming(360, { duration: AURA_ORBIT_MS, easing: EASE.enterSoft }), 1, false);
    return () => cancelAnimation(spin);
  }, [shouldSpin, pulseKey, spin]);

  const pulseStyle = useAnimatedStyle(() => ({
    opacity: 0.72 + pulse.value * 0.24,
    transform: [{ scale: 0.96 + pulse.value * 0.04 }, { rotate: `${(pulse.value - 0.5) * -5}deg` }],
  }));
  const orbitStyle = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }] }));

  if (!theme) return null;

  const palette = ROLE_AURA_STYLE[theme.dominantRole] ?? ROLE_AURA_STYLE.damage;
  const cx = size / 2, rOuter = size * 0.44;

  return (
    <View pointerEvents="none" testID={testID} accessibilityLabel={`${palette.label}${theme.evolved ? ', Evolved halo' : ''}`} style={[st.box, { width: size, height: size }]}>
      <Animated.View style={[StyleSheet.absoluteFill, shouldAnimate ? pulseStyle : st.staticOpacity]}>
        <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
          <Circle cx={cx} cy={cx} r={size * 0.43} fill={palette.accent} opacity={0.16} />
          <Circle cx={cx} cy={cx} r={rOuter} fill="none" stroke={palette.accent} strokeWidth={theme.evolved ? 2.2 : 1.6} opacity={theme.evolved ? 0.78 : 0.58} />
          {theme.evolved && (
            <>
              <Circle cx={cx} cy={cx} r={size * 0.38} fill="none" stroke={EVO_GOLD} strokeWidth={1.8} opacity={0.9} />
              <Circle cx={cx} cy={cx} r={rOuter + 1.4} fill="none" stroke={EVO_BRIGHT} strokeWidth={1.2} opacity={0.85} />
            </>
          )}
        </Svg>
      </Animated.View>
      {theme.evolved && (
        <Animated.View style={[StyleSheet.absoluteFill, shouldAnimate ? orbitStyle : undefined]}>
          <Svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
            {GLINTS.map((deg) => {
              const rad = (deg * Math.PI) / 180;
              const gx = cx + Math.cos(rad) * rOuter, gy = cx + Math.sin(rad) * rOuter;
              return <Polygon key={deg} points={`${gx},${gy - 3.2} ${gx + 2.2},${gy} ${gx},${gy + 3.2} ${gx - 2.2},${gy}`} fill={EVO_BRIGHT} stroke={INK} strokeWidth={1} strokeLinejoin="round" />;
            })}
          </Svg>
        </Animated.View>
      )}
    </View>
  );
});

const st = StyleSheet.create({
  box: { position: 'absolute', left: 0, top: 0, alignItems: 'center', justifyContent: 'center' },
  staticOpacity: { opacity: 0.88 },
});

export default FighterBuildAura;
