import React, { memo, useCallback, useEffect, useMemo, useRef } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation, interpolate, useAnimatedStyle, useSharedValue,
  withDelay, withSequence, withSpring, withTiming,
} from 'react-native-reanimated';
import { renderSvg100, type SvgNode } from '@/components/illustration/primitives';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { Weapon, WeaponRarity } from '@/types';
import { COLORS } from '@/utils/colors';
import {
  ACCESSIBLE, EASE, SPRING, SQUASH_TIER, WEAPON_FX, exitMs, stayDelay, staySequence, stayTiming, volumeScale,
} from '@/utils/motion';
import { getRarityTrimPalette, RarityTrimPalette, WeaponTapStyle } from './types';
import { getWeaponTapStyle, resolveWeaponArtId } from './weaponMeta';

const INK = '#161412';
const Y = COLORS.actionYellow;

export const WEAPON_FLOURISH_CATEGORIES: readonly WeaponTapStyle[] = [
  'explosive', 'chrono', 'vitality', 'laser', 'tome', 'coin', 'connector', 'arcane',
] as const;

interface WeaponAvatarProps {
  weapon?: Weapon | string | null;
  rarity?: WeaponRarity;
  size?: number;
  interactive?: boolean;
  triggerKey?: number;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const CHRONO_TICKS: SvgNode[] = Array.from({ length: 12 }, (_, idx) => {
  const deg = idx * 30;
  const rad = (deg * Math.PI) / 180;
  const major = deg % 90 === 0;
  const r1 = major ? 34 : 38;
  return [
    'ol', 50 + Math.cos(rad) * r1, 50 + Math.sin(rad) * r1,
    50 + Math.cos(rad) * 44, 50 + Math.sin(rad) * 44,
    major ? Y : '#E0F2FE', major ? 4.2 : 2.6, major ? 2.2 : 1.3,
  ];
});

const BURST_PRIMARY: Record<Exclude<WeaponTapStyle, 'arcane'>, readonly SvgNode[]> = {
  explosive: [
    ['opg', '50,3 56,22 76,10 66,29 94,30 73,44 91,64 68,58 70,88 53,68 36,92 38,65 11,72 28,52 7,34 32,34 22,12 43,23', '#FF7A1A', 4.5, 2.4],
    ['pg', '84,18 90,22 83,27 79,21', '#FFE84D', 1.6], ['pg', '15,24 21,20 22,27 15,29', '#FF9538', 1.6],
  ],
  chrono: [['oc', 50, 50, 43, '#38BDF8', 4, 2], ...CHRONO_TICKS],
  vitality: [
    ['p', 'M 18 44 Q 10 24 28 18 Q 34 36 18 44 Z', '#4ADE80', 2.2],
    ['p', 'M 19 42 L 26 24', 'none', 1.6, { stroke: '#0F766E' }],
    ['p', 'M 82 38 Q 92 18 72 12 Q 66 30 82 38 Z', '#16AA98', 2.2],
    ['p', 'M 81 36 L 74 18', 'none', 1.6, { stroke: '#CCFBF1' }],
    ['op', 'M 50 4 L 50 16 M 44 10 L 56 10', '#4ADE80', 4.4, 2.2],
  ],
  laser: [
    ['op', 'M 8 88 L 92 12', '#19C2E6', 8.5, 5],
    ['p', 'M 14 82 L 86 18', 'none', 2, { stroke: '#FFFDF5' }],
    ['sp', 84, 16, 10, '#FFFDF5', 1.8],
  ],
  tome: [
    ['oc', 50, 50, 43, '#A855F7', 3.8, 2],
    ['c', 50, 50, 37, 'none', 1.4, { stroke: '#F5B800', strokeDasharray: '4 6' }],
    ['pg', '50,3 54,11 50,15 46,11', Y, 1.6], ['pg', '97,50 89,54 85,50 89,46', Y, 1.6],
    ['pg', '50,97 46,89 50,85 54,89', Y, 1.6], ['pg', '3,50 11,46 15,50 11,54', Y, 1.6],
  ],
  coin: [['op', 'M 18 22 A 40 40 0 0 1 82 22', Y, 5.2, 2.8], ['sp', 82, 18, 11, Y, 1.8], ['sp', 20, 78, 7, '#FFFDF5', 1.6]],
  connector: [
    ['op', 'M 14 58 C 12 20, 44 8, 72 16', '#7B68EE', 5.4, 2.8],
    ['op', 'M 86 42 C 88 80, 56 92, 28 84', COLORS.logicTeal, 5.4, 2.8],
    ['c', 74, 17, 5.2, Y, 2], ['c', 26, 83, 5.2, Y, 2],
  ],
};

const BURST_SECONDARY: Record<Exclude<WeaponTapStyle, 'tome'>, readonly SvgNode[]> = {
  explosive: [
    ['c', 16, 18, 6, '#3B3632', 2], ['c', 85, 78, 5.5, '#44403C', 2],
    ['pg', '84,48 92,45 89,53', '#FFE84D', 1.5], ['pg', '14,76 20,70 22,78', '#FF7A1A', 1.5],
  ],
  chrono: [['op', 'M 50 9 A 41 41 0 0 1 88 35', Y, 4.5, 2.2], ['pg', '90,36 81,34 87,27', Y, 1.6]],
  vitality: [['sp', 24, 14, 6.5, '#CCFBF1', 1.5], ['sp', 78, 18, 7.5, '#4ADE80', 1.5], ['c', 50, 88, 4, '#4ADE80', 1.6]],
  laser: [['ol', 12, 24, 34, 42, '#7CE4FF', 4.2, 2.1], ['ol', 66, 58, 88, 76, '#7CE4FF', 4.2, 2.1]],
  coin: [
    ['op', 'M 82 78 A 40 40 0 0 1 18 78', '#F59E0B', 4.4, 2.2],
    ['pg', '14,34 19,29 24,34 19,39', Y, 1.5], ['pg', '80,62 85,57 90,62 85,67', '#FFFDF5', 1.5],
  ],
  connector: [['ol', 18, 24, 26, 30, '#5EEAD4', 3.8, 1.9], ['ol', 74, 70, 82, 76, '#C084FC', 3.8, 1.9]],
  arcane: [
    ['pg', '20,16 25,21 20,26 15,21', '#C084FC', 1.6], ['pg', '80,16 85,21 80,26 75,21', Y, 1.6],
    ['pg', '80,74 85,79 80,84 75,79', '#C084FC', 1.6], ['pg', '20,74 25,79 20,84 15,79', Y, 1.6],
  ],
};

const getBurstPrimary = (tapStyle: WeaponTapStyle, trim: RarityTrimPalette): readonly SvgNode[] =>
  tapStyle === 'arcane'
    ? [
        ['opg', '50,4 58,34 86,14 66,42 96,50 66,58 86,86 58,66 50,96 42,66 14,86 34,58 4,50 34,42 14,14 42,34', trim.gem, 4, 2.1],
        ['sp', 50, 8, 7.5, Y, 1.6],
      ]
    : BURST_PRIMARY[tapStyle];

const getBurstSecondary = (tapStyle: WeaponTapStyle, trim: RarityTrimPalette): readonly SvgNode[] =>
  tapStyle === 'tome'
    ? [
        ['op', 'M 14 26 L 22 18 L 28 24', '#FFFDF5', 3.6, 1.8],
        ['op', 'M 72 24 L 78 18 L 86 26', '#FFFDF5', 3.6, 1.8],
        ['sp', 50, 14, 7, trim.glow, 1.5],
      ]
    : BURST_SECONDARY[tapStyle];

export const WeaponAvatar: React.FC<WeaponAvatarProps> = memo(function WeaponAvatar({
  weapon, rarity: rarityOverride, size = 32, interactive = false,
  triggerKey, onPress, style, testID,
}) {
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();

  const weaponName = typeof weapon === 'string' ? weapon : weapon?.name ?? 'Field Stone';
  const weaponId = resolveWeaponArtId(weapon) ?? (typeof weapon === 'object' && weapon ? weapon.id : 'field-stone');
  const fallbackIcon = typeof weapon === 'object' && weapon ? weapon.icon : undefined;
  const resolvedRarity: WeaponRarity =
    rarityOverride ?? (typeof weapon === 'object' && weapon ? weapon.rarity : 'common');
  const tapStyle: WeaponTapStyle = useMemo(() => getWeaponTapStyle(weapon ?? weaponName), [weapon, weaponName]);
  const trim = useMemo(() => getRarityTrimPalette(resolvedRarity), [resolvedRarity]);

  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const rot = useSharedValue(0);
  const rotY = useSharedValue(0);
  const burstPrimary = useSharedValue(0);
  const burstSecondary = useSharedValue(0);
  const reducedGlint = useSharedValue(0);

  const cancelAll = useCallback(() => {
    for (const sv of [tx, ty, scaleX, scaleY, rot, rotY, burstPrimary, burstSecondary, reducedGlint]) {
      cancelAnimation(sv);
    }
  }, [tx, ty, scaleX, scaleY, rot, rotY, burstPrimary, burstSecondary, reducedGlint]);

  useEffect(() => cancelAll, [cancelAll]);

  useEffect(() => {
    if (appActive) return;
    cancelAll();
    tx.value = 0; ty.value = 0; scaleX.value = 1; scaleY.value = 1;
    rot.value = 0; rotY.value = 0; burstPrimary.value = 0; burstSecondary.value = 0; reducedGlint.value = 0;
  }, [appActive, cancelAll, tx, ty, scaleX, scaleY, rot, rotY, burstPrimary, burstSecondary, reducedGlint]);

  const playTapAnimation = useCallback(() => {
    if (!appActive) return;
    cancelAll();

    if (reducedMotion) {
      reducedGlint.value = 0;
      reducedGlint.value = staySequence(
        stayTiming(1, { duration: ACCESSIBLE.fadeMs, easing: EASE.ui }),
        stayDelay(WEAPON_FX.holdMs, stayTiming(0, { duration: exitMs(ACCESSIBLE.fadeMs), easing: EASE.exitSoft }))
      );
      return;
    }

    const hop = Math.max(3, size * 0.16);
    const sway = Math.max(2, size * 0.1);
    const { windMs: wind, strikeMs: strike, holdMs: hold, recoilDeg: rec } = WEAPON_FX;
    const t = (v: number, duration: number, easing = EASE.ui) => withTiming(v, { duration, easing });
    const runSquash = (sqY: number, stY: number, spring: (typeof SPRING)[keyof typeof SPRING], e1 = EASE.ui, e2 = EASE.enter) => {
      const sq = volumeScale(sqY);
      const st = volumeScale(stY);
      scaleY.value = withSequence(t(sq.scaleY, wind, e1), t(st.scaleY, strike, e2), withSpring(1, spring));
      scaleX.value = withSequence(t(sq.scaleX, wind, e1), t(st.scaleX, strike, e2), withSpring(1, spring));
    };

    burstPrimary.value = 0;
    burstPrimary.value = withDelay(wind, t(1, WEAPON_FX.burstMs - wind, EASE.enter));
    burstSecondary.value = 0;
    burstSecondary.value = withDelay(
      wind + WEAPON_FX.particleStaggerMs,
      t(1, Math.max(strike, WEAPON_FX.burstMs - wind - WEAPON_FX.particleStaggerMs), EASE.enterSoft)
    );

    switch (tapStyle) {
      case 'explosive':
        runSquash(SQUASH_TIER.playful.squashY, SQUASH_TIER.playful.stretchY, SPRING.playful);
        ty.value = withSequence(t(size * 0.08, wind), t(-hop * 1.12, strike, EASE.enter), withSpring(0, SPRING.playful));
        rot.value = withSequence(t(-rec * 0.85, wind), t(rec * 0.78, hold, EASE.pop), t(-rec * 0.35, hold), withSpring(0, SPRING.lively));
        break;
      case 'chrono':
        runSquash(SQUASH_TIER.lively.squashY, WEAPON_FX.flourishScale, SPRING.snappy);
        rot.value = withSequence(t(-rec * 1.15, wind, EASE.state), t(rec * 1.25, hold, EASE.pop), t(-rec * 0.7, hold), t(rec * 0.35, wind), withSpring(0, SPRING.snappy));
        ty.value = withSequence(t(size * 0.05, wind, EASE.state), t(-hop * 0.76, strike, EASE.enter), withSpring(0, SPRING.snappy));
        break;
      case 'vitality': {
        const gath = volumeScale(SQUASH_TIER.lively.squashY);
        const beat1 = volumeScale(WEAPON_FX.flourishScale * 1.03);
        const dip = volumeScale(SQUASH_TIER.ui.squashY);
        const beat2 = volumeScale(WEAPON_FX.flourishScale * 0.99);
        scaleX.value = withSequence(t(gath.scaleX, wind, EASE.state), t(beat1.scaleX, hold, EASE.popSoft), t(dip.scaleX, wind, EASE.drift), t(beat2.scaleX, hold, EASE.popSoft), withSpring(1, SPRING.lively));
        scaleY.value = withSequence(t(gath.scaleY, wind, EASE.state), t(beat1.scaleY, hold, EASE.popSoft), t(dip.scaleY, wind, EASE.drift), t(beat2.scaleY, hold, EASE.popSoft), withSpring(1, SPRING.lively));
        ty.value = withSequence(t(size * 0.04, wind, EASE.state), t(-hop * 0.85, strike, EASE.enterSoft), withSpring(0, SPRING.lively));
        break;
      }
      case 'laser':
        runSquash(SQUASH_TIER.lively.squashY, WEAPON_FX.flourishScale, SPRING.snappy);
        tx.value = withSequence(t(-sway, wind), t(sway * 1.35, strike, EASE.enter), withSpring(0, SPRING.snappy));
        ty.value = withSequence(t(size * 0.04, wind), t(-hop * 0.75, strike, EASE.enter), withSpring(0, SPRING.snappy));
        rot.value = withSequence(t(-rec * 0.8, wind), t(rec, strike, EASE.enter), withSpring(0, SPRING.snappy));
        break;
      case 'tome': {
        const gath = volumeScale(SQUASH_TIER.lively.squashY);
        const open = volumeScale(SQUASH_TIER.lively.stretchY);
        scaleX.value = withSequence(t(gath.scaleX, wind, EASE.state), t(open.scaleX, strike, EASE.pop), withSpring(1, SPRING.lively));
        scaleY.value = withSequence(t(gath.scaleY, wind, EASE.state), t(open.scaleY, strike, EASE.pop), withSpring(1, SPRING.lively));
        ty.value = withSequence(t(size * 0.04, wind, EASE.state), t(-hop * 0.95, strike, EASE.enterSoft), withSpring(0, SPRING.settle));
        rot.value = withSequence(t(-rec * 0.45, hold, EASE.drift), t(rec * 0.45, hold, EASE.drift), withSpring(0, SPRING.settle));
        break;
      }
      case 'coin':
        runSquash(SQUASH_TIER.lively.squashY, WEAPON_FX.flourishScale, SPRING.playful);
        ty.value = withSequence(t(size * 0.06, wind), t(-hop * 1.22, strike + hold * 0.5, EASE.enter), withSpring(0, SPRING.playful));
        rotY.value = 0;
        rotY.value = withDelay(wind, t(360, strike + hold * 1.5, EASE.enterSoft));
        break;
      case 'connector': {
        const gath = volumeScale(SQUASH_TIER.lively.squashY);
        const snap = volumeScale(SQUASH_TIER.playful.stretchY * 0.96);
        const settlePop = volumeScale(WEAPON_FX.flourishScale * 0.96);
        scaleX.value = withSequence(t(gath.scaleX, wind, EASE.state), t(snap.scaleX, strike, EASE.pop), t(settlePop.scaleX, hold, EASE.popSoft), withSpring(1, SPRING.lively));
        scaleY.value = withSequence(t(gath.scaleY, wind, EASE.state), t(snap.scaleY, strike, EASE.pop), t(settlePop.scaleY, hold, EASE.popSoft), withSpring(1, SPRING.lively));
        rot.value = withSequence(t(rec * 0.85, hold, EASE.enter), t(-rec * 0.55, hold), withSpring(0, SPRING.lively));
        break;
      }
      case 'arcane':
      default:
        runSquash(SQUASH_TIER.lively.squashY, WEAPON_FX.flourishScale, SPRING.settle, EASE.state, EASE.enterSoft);
        ty.value = withSequence(t(size * 0.05, wind, EASE.state), t(-hop * 1.08, strike + wind * 0.5, EASE.enterSoft), withSpring(0, SPRING.settle));
        rot.value = withSequence(t(rec * 0.65, strike, EASE.drift), t(-rec * 0.42, strike, EASE.drift), withSpring(0, SPRING.settle));
        break;
    }
  }, [appActive, reducedMotion, size, tapStyle, cancelAll, tx, ty, scaleX, scaleY, rot, rotY, burstPrimary, burstSecondary, reducedGlint]);

  const prevTriggerKeyRef = useRef<number | undefined>(triggerKey);
  useEffect(() => {
    if (triggerKey !== undefined && triggerKey !== prevTriggerKeyRef.current) {
      prevTriggerKeyRef.current = triggerKey;
      if (triggerKey > 0) playTapAnimation();
    }
  }, [triggerKey, playTapAnimation]);

  const handlePress = useCallback(() => {
    playTapAnimation();
    onPress?.();
  }, [playTapAnimation, onPress]);

  const artworkAnimatedStyle = useAnimatedStyle(() => ({
    transform: [
      { perspective: 420 }, { translateX: tx.value }, { translateY: ty.value },
      { rotateY: `${rotY.value}deg` }, { rotate: `${rot.value}deg` },
      { scaleX: scaleX.value }, { scaleY: scaleY.value },
    ],
  }));

  const primaryBurstStyle = useAnimatedStyle(() => {
    if (reducedMotion) return { opacity: reducedGlint.value * 0.9, transform: [{ scale: 1.08 }] };
    const p = burstPrimary.value;
    if (p <= 0.001 || p >= 0.999) return { opacity: 0, transform: [{ scale: 0.65 }] };
    const spinDeg = tapStyle === 'chrono' ? interpolate(p, [0, 1], [-18, 24])
      : tapStyle === 'arcane' || tapStyle === 'tome' ? interpolate(p, [0, 1], [-12, 18])
      : tapStyle === 'connector' ? interpolate(p, [0, 1], [-16, 12]) : 0;
    const riseY = tapStyle === 'vitality' ? interpolate(p, [0, 1], [4, -10]) : 0;
    return {
      opacity: interpolate(p, [0, 0.16, 0.72, 1], [0, 1, 0.88, 0]),
      transform: [{ translateY: riseY }, { rotate: `${spinDeg}deg` }, { scale: interpolate(p, [0, 0.34, 1], [0.68, 1.26, 1.38]) }],
    };
  });

  const secondaryBurstStyle = useAnimatedStyle(() => {
    const p = burstSecondary.value;
    if (reducedMotion || p <= 0.001 || p >= 0.999) return { opacity: 0, transform: [{ scale: 0.7 }] };
    const spinDeg = tapStyle === 'arcane' ? interpolate(p, [0, 1], [16, -24])
      : tapStyle === 'chrono' ? interpolate(p, [0, 1], [0, 42])
      : tapStyle === 'coin' ? interpolate(p, [0, 1], [-10, 14]) : 0;
    const riseY = tapStyle === 'vitality' || tapStyle === 'tome' ? interpolate(p, [0, 1], [2, -12]) : 0;
    return {
      opacity: interpolate(p, [0, 0.22, 0.68, 1], [0, 0.95, 0.75, 0]),
      transform: [{ translateY: riseY }, { rotate: `${spinDeg}deg` }, { scale: interpolate(p, [0, 0.4, 1], [0.74, 1.24, 1.4]) }],
    };
  });

  const primaryInFront = tapStyle === 'laser';
  const primaryBurstNode = (
    <Animated.View pointerEvents="none" testID="weapon-tap-burst" style={[StyleSheet.absoluteFill, primaryBurstStyle]}>
      <View style={StyleSheet.absoluteFill} testID={`weapon-burst-${tapStyle}`}>
        {renderSvg100(getBurstPrimary(tapStyle, trim), INK)}
      </View>
    </Animated.View>
  );

  const stage = (
    <View
      style={[styles.stage, { width: size, height: size }, style]}
      testID={testID ?? 'weapon-avatar'}
      accessibilityRole={interactive ? 'button' : 'image'}
      accessibilityLabel={`${weaponName} (${resolvedRarity})`}
    >
      {!primaryInFront && primaryBurstNode}
      <Animated.View style={[StyleSheet.absoluteFill, artworkAnimatedStyle]}>
        <WeaponArtIcon weaponId={weaponId} fallbackIcon={fallbackIcon} size={size} />
      </Animated.View>
      {primaryInFront && primaryBurstNode}
      <Animated.View pointerEvents="none" testID={`weapon-burst-secondary-${tapStyle}`} style={[StyleSheet.absoluteFill, secondaryBurstStyle]}>
        {renderSvg100(getBurstSecondary(tapStyle, trim), INK)}
      </Animated.View>
    </View>
  );

  return interactive ? (
    <Pressable onPress={handlePress} hitSlop={4} testID={testID ? `${testID}-pressable` : 'weapon-avatar-pressable'}>
      {stage}
    </Pressable>
  ) : stage;
});

const styles = StyleSheet.create({
  stage: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
});
