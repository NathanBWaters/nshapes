/**
 * Inter-World Papercraft Transit Machines for AdventureMap:
 * Boost Launchpad, Boarding UFO Saucer, Hyper-Teleporter, and Citadel Warp-Cannon.
 */
import React, { memo, useEffect, useRef, useState } from 'react';
import { Image, StyleSheet, Text, TouchableOpacity, View, type ImageSourcePropType } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { NB3_ASSETS } from '@/components/papercraft/nb3Assets';
import { NB3_ENV_ASSETS } from '@/components/papercraft/nb3EnvAssets';
import type { CharacterName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ARC, EASE, SPRING, sampleJumpArcY } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { BiomeId } from '../types';
import { formatBattleShort } from '../battleLabels';
import { MAP_TRANSIT_HEIGHT, MAP_TRANSIT_WIDTH } from './mapLayoutGeometry';
import { cancelAll } from './storybookChrome';

export type TransitFlavor = 'spring_launch' | 'saucer_beam' | 'stargate_warp' | 'citadel_cannon';

export interface TransitSpec {
  id: string;
  fromBiome: BiomeId;
  toBiome: BiomeId;
  afterLevel: string;
  toLevel: string;
  flavor: TransitFlavor;
  title: string;
  subtitle: string;
  accentColor: string;
  beamColor: string;
  image: ImageSourcePropType;
  durationMs: number;
}

export const WORLD_TRANSIT_SPECS: readonly TransitSpec[] = [
  { id: 'meadow-to-woods', fromBiome: 'meadow', toBiome: 'woods', afterLevel: '1-10', toLevel: '2-1', flavor: 'spring_launch', title: 'BOOST LAUNCHPAD', subtitle: 'Jump to Crash-Site Woods', accentColor: '#F5B82E', beamColor: 'rgba(255, 224, 102, 0.52)', image: NB3_ENV_ASSETS.mapTransitLaunchpad, durationMs: 920 },
  { id: 'woods-to-canyon', fromBiome: 'woods', toBiome: 'canyon', afterLevel: '2-10', toLevel: '3-1', flavor: 'saucer_beam', title: 'BOARD UFO SAUCER', subtitle: 'Fly to S.S. Galaxy Noggin', accentColor: '#38BDF8', beamColor: 'rgba(125, 249, 214, 0.56)', image: NB3_ENV_ASSETS.mapTransitSaucer, durationMs: 1180 },
  { id: 'canyon-to-peaks', fromBiome: 'canyon', toBiome: 'peaks', afterLevel: '3-10', toLevel: '4-1', flavor: 'stargate_warp', title: 'HYPER-TELEPORTER', subtitle: 'Warp to Planet Noggin-9', accentColor: '#A855F7', beamColor: 'rgba(134, 239, 255, 0.6)', image: NB3_ENV_ASSETS.mapTransitTeleporter, durationMs: 1080 },
  { id: 'peaks-to-summit', fromBiome: 'peaks', toBiome: 'summit', afterLevel: '4-11', toLevel: '5-1', flavor: 'citadel_cannon', title: 'CITADEL WARP-CANNON', subtitle: 'Breach Overlord’s Citadel', accentColor: '#F472B6', beamColor: 'rgba(255, 196, 120, 0.6)', image: NB3_ENV_ASSETS.mapTransitCitadelGate, durationMs: 1080 },
] as const;

export const getTransitSpecAfterLevel = (afterLevelId: string): TransitSpec | undefined =>
  WORLD_TRANSIT_SPECS.find(t => t.afterLevel === afterLevelId);

export const getTransitSpecBetween = (fromBiome: BiomeId, toBiome: BiomeId): TransitSpec | undefined =>
  WORLD_TRANSIT_SPECS.find(t => t.fromBiome === fromBiome && t.toBiome === toBiome);

export interface TransitPos {
  spec: TransitSpec;
  x: number;
  y: number;
  from: { x: number; y: number };
  to: { x: number; y: number };
}

export const WorldTransitStation: React.FC<{
  transit: TransitPos;
  unlocked: boolean;
  riding: boolean;
  rideKey: number;
  inWindow: boolean;
  still?: boolean;
  onPress: (transit: TransitPos) => void;
}> = memo(function WorldTransitStation({ transit, unlocked, riding, rideKey, inWindow, still, onPress }) {
  const { spec, x, y } = transit;
  const textScale = useTextScale();
  const [lockedToastVisible, setLockedToastVisible] = useState(false);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const tilt = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (unlocked) {
      setLockedToastVisible(false);
      if (toastTimerRef.current) { clearTimeout(toastTimerRef.current); toastTimerRef.current = null; }
    }
  }, [unlocked]);

  useEffect(() => () => {
    if (toastTimerRef.current) { clearTimeout(toastTimerRef.current); toastTimerRef.current = null; }
  }, []);

  useEffect(() => {
    if (!riding || still) {
      cancelAll(scaleX, scaleY, tilt, pulse);
      scaleX.value = 1; scaleY.value = 1; tilt.value = 0; pulse.value = 0;
      return;
    }
    if (spec.flavor === 'spring_launch' || spec.flavor === 'citadel_cannon') {
      scaleY.value = withSequence(withTiming(0.72, { duration: 240, easing: EASE.ui }), withTiming(1.22, { duration: 140, easing: EASE.enter }), withSpring(1, SPRING.playful));
      scaleX.value = withSequence(withTiming(1.22, { duration: 240, easing: EASE.ui }), withTiming(0.84, { duration: 140, easing: EASE.enter }), withSpring(1, SPRING.playful));
      pulse.value = withSequence(withDelay(210, withTiming(1, { duration: 340, easing: EASE.enterSoft })), withTiming(0, { duration: 220, easing: EASE.exitSoft }));
    } else if (spec.flavor === 'saucer_beam') {
      scaleX.value = withSequence(withTiming(1.1, { duration: 220, easing: EASE.ui }), withTiming(0.92, { duration: 220, easing: EASE.enter }), withSpring(1, SPRING.lively));
      scaleY.value = withSequence(withTiming(0.92, { duration: 220, easing: EASE.ui }), withTiming(1.08, { duration: 220, easing: EASE.enter }), withSpring(1, SPRING.lively));
      pulse.value = withSequence(withTiming(1, { duration: 360, easing: EASE.enterSoft }), withDelay(320, withTiming(0, { duration: 260, easing: EASE.exitSoft })));
    } else {
      scaleX.value = withSequence(withTiming(1.14, { duration: 260, easing: EASE.enter }), withDelay(260, withSpring(1, SPRING.playful)));
      scaleY.value = withSequence(withTiming(1.14, { duration: 260, easing: EASE.enter }), withDelay(260, withSpring(1, SPRING.playful)));
      tilt.value = withSequence(withTiming(-4, { duration: 90 }), withTiming(4, { duration: 90 }), withTiming(-3, { duration: 90 }), withSpring(0, SPRING.snappy));
      pulse.value = withSequence(withTiming(1, { duration: 280, easing: EASE.enter }), withDelay(300, withTiming(0, { duration: 260, easing: EASE.exitSoft })));
    }
    return () => cancelAll(scaleX, scaleY, tilt, pulse);
  }, [riding, rideKey, still, spec.flavor, scaleX, scaleY, tilt, pulse]);

  const machineStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${tilt.value}deg` }, { scaleX: scaleX.value }, { scaleY: scaleY.value }],
  }));
  const auraStyle = useAnimatedStyle(() => ({ opacity: pulse.value * 0.85, transform: [{ scale: 0.72 + pulse.value * 0.78 }] }));

  const handlePress = () => {
    if (!unlocked) {
      if (!still) {
        tilt.value = withSequence(withTiming(-7, { duration: 60 }), withTiming(7, { duration: 70 }), withTiming(-4, { duration: 60 }), withSpring(0, SPRING.snappy));
      }
      setLockedToastVisible(true);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      toastTimerRef.current = setTimeout(() => {
        setLockedToastVisible(false);
        toastTimerRef.current = null;
      }, 2600);
    }
    onPress(transit);
  };

  const posStyle = { left: x - MAP_TRANSIT_WIDTH / 2, top: y - MAP_TRANSIT_HEIGHT / 2, width: MAP_TRANSIT_WIDTH };
  if (!inWindow && !riding) {
    return <View testID={`map-transit-${spec.id}`} pointerEvents="none" style={[styles.stationWrap, posStyle, { height: MAP_TRANSIT_HEIGHT }]} />;
  }

  return (
    <View style={[styles.stationWrap, posStyle]} pointerEvents="box-none">
      {!unlocked && lockedToastVisible && (
        <View testID={`map-transit-locked-toast-${spec.id}`} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[styles.lockedToast, PAPER_SHADOW.sm]}>
          <Text style={[styles.lockedToastText, { fontSize: scaleText(11, textScale) }]} numberOfLines={2}>
            Beat {formatBattleShort(spec.afterLevel)} to unlock
          </Text>
        </View>
      )}
      <TouchableOpacity
        testID={`map-transit-${spec.id}`}
        onPress={handlePress}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={`${spec.title} — ${unlocked ? spec.subtitle : `Locked. Beat ${formatBattleShort(spec.afterLevel)} to unlock`}`}
        accessibilityHint={unlocked ? `Travel to ${spec.subtitle}` : `Tap to see how to unlock ${spec.title}`}
        accessibilityState={{ disabled: false }}
        style={styles.stationBtn}
      >
        <Animated.View pointerEvents="none" style={[styles.stationAura, { backgroundColor: spec.beamColor }, auraStyle]} />
        <Animated.View pointerEvents="none" style={[styles.stationArtWrap, riding && spec.flavor === 'saucer_beam' && !still && { opacity: 0.25 }, !unlocked && { opacity: 0.72 }, machineStyle]}>
          <Image source={spec.image} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.stationImg} />
          {!unlocked && (
            <View style={styles.lockOverlay}>
              <Image source={NB3_ASSETS.mapIconLock} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.lockImg} />
            </View>
          )}
        </Animated.View>
        <View pointerEvents="none" style={[styles.stationBadge, PAPER_SHADOW.sm, { borderColor: unlocked ? spec.accentColor : '#B49E7E' }, !unlocked && styles.stationBadgeLocked]}>
          <Text style={[styles.stationBadgeText, !unlocked && styles.stationBadgeTextLocked, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            {unlocked ? spec.title : `LOCKED · ${spec.afterLevel}`}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
});

export const ActiveTransitRider: React.FC<{
  transit: TransitPos;
  fighterName: CharacterName;
  still?: boolean;
  onArrived: () => void;
}> = memo(function ActiveTransitRider({ transit, fighterName, still, onArrived }) {
  const { spec, from, to, x: dockX, y: dockY } = transit;
  const onArrivedRef = useRef(onArrived);
  onArrivedRef.current = onArrived;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) { onArrivedRef.current(); return; }
    progress.value = 0;
    progress.value = withTiming(1, { duration: spec.durationMs, easing: EASE.linear });
    const t = setTimeout(() => onArrivedRef.current(), spec.durationMs + 32);
    return () => { clearTimeout(t); cancelAnimation(progress); };
  }, [spec.durationMs, still, progress]);

  const fromDx = from.x - to.x;
  const fromDy = from.y - to.y;
  const dockDx = dockX - to.x;
  const dockDy = dockY - to.y;
  const beamHeight = Math.max(120, Math.abs(to.y - dockY) + 40);

  const fighterStyle = useAnimatedStyle(() => {
    const t = progress.value;
    if (spec.flavor === 'saucer_beam') {
      if (t < 0.28) {
        const u = t / 0.28;
        const ease = u * u * (3 - 2 * u);
        const stretch = 1 + u * 0.32;
        return {
          opacity: u < 0.72 ? 1 : Math.max(0, 1 - (u - 0.72) / 0.28),
          transform: [{ translateX: fromDx + (dockDx - fromDx) * ease }, { translateY: fromDy + (dockDy - fromDy) * ease - Math.sin(u * Math.PI) * 32 }, { scaleX: Math.max(0.45, 1 / stretch) }, { scaleY: stretch }],
        };
      }
      if (t < 0.8) return { opacity: 0, transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 0.5 }, { scaleY: 0.5 }] };
      const u = (t - 0.8) / 0.2;
      const sx = u > 0.75 ? 1 + Math.sin(((u - 0.75) / 0.25) * Math.PI) * 0.22 : 1;
      return {
        opacity: Math.min(1, u * 3),
        transform: [{ translateX: 0 }, { translateY: sampleJumpArcY(u, 36, ARC.jumpApexT) - (1 - u) * 24 }, { scaleX: sx }, { scaleY: 1 / sx }],
      };
    }

    if (spec.flavor === 'stargate_warp') {
      if (t < 0.28) {
        const u = t / 0.28;
        const ease = u * u * (3 - 2 * u);
        return {
          opacity: 1,
          transform: [{ translateX: fromDx + (dockDx - fromDx) * ease }, { translateY: fromDy + (dockDy - fromDy) * ease + sampleJumpArcY(u, 30, 0.45) }, { scaleX: 1 - u * 0.22 }, { scaleY: 1 + u * 0.28 }],
        };
      }
      if (t < 0.76) {
        const u = (t - 0.28) / 0.48;
        const ease = u * u * (3 - 2 * u);
        return {
          opacity: 0.92,
          transform: [{ translateX: dockDx * (1 - ease) }, { translateY: dockDy * (1 - ease) }, { scaleX: 0.28 + Math.abs(u - 0.5) * 0.4 }, { scaleY: 1.95 - Math.abs(u - 0.5) * 0.6 }],
        };
      }
      const u = (t - 0.76) / 0.24;
      const landSquash = Math.sin(u * Math.PI);
      return { opacity: 1, transform: [{ translateX: 0 }, { translateY: -(1 - u) * 14 }, { scaleX: 1 + landSquash * 0.22 }, { scaleY: 1 - landSquash * 0.18 }] };
    }

    if (t < 0.28) {
      const u = t / 0.28;
      const ease = u * u * (3 - 2 * u);
      const shrink = spec.flavor === 'citadel_cannon' && u > 0.65 ? 1 - (u - 0.65) * 1.4 : 1;
      return {
        opacity: 1,
        transform: [{ translateX: fromDx + (dockDx - fromDx) * ease }, { translateY: fromDy + (dockDy - fromDy) * ease + sampleJumpArcY(u, 28, 0.45) }, { scaleX: shrink * (1 + u * 0.14) }, { scaleY: shrink * (1 - u * 0.14) }],
      };
    }
    const u = (t - 0.28) / 0.72;
    const ease = 1 - Math.pow(1 - u, 3);
    const sideBow = Math.sin(u * Math.PI) * (spec.flavor === 'citadel_cannon' ? 54 : -48);
    const stretch = u < 0.8 ? 1 + Math.sin(u * Math.PI) * 0.22 : 1 - Math.sin(((u - 0.8) / 0.2) * Math.PI) * 0.18;
    return {
      opacity: 1,
      transform: [{ translateX: dockDx * (1 - ease) + sideBow }, { translateY: dockDy * (1 - ease) + sampleJumpArcY(u, 52, 0.42) }, { scaleX: 1 / Math.sqrt(Math.max(0.6, stretch)) }, { scaleY: stretch }],
    };
  });

  const flyingSaucerStyle = useAnimatedStyle(() => {
    const t = progress.value;
    if (spec.flavor !== 'saucer_beam' || t < 0.22 || t > 0.96) {
      return { opacity: 0, transform: [{ translateX: dockDx }, { translateY: dockDy }, { rotate: '0deg' }, { scale: 0.9 }] };
    }
    if (t < 0.84) {
      const u = (t - 0.22) / 0.62;
      const dip = u < 0.14 ? Math.sin((u / 0.14) * Math.PI) * 14 : 0;
      const flyU = Math.max(0, (u - 0.1) / 0.9);
      const ease = flyU < 0.5 ? 4 * flyU * flyU * flyU : 1 - Math.pow(-2 * flyU + 2, 3) / 2;
      return {
        opacity: 1,
        transform: [
          { translateX: dockDx * (1 - ease) + Math.sin(flyU * Math.PI * 1.5) * 38 },
          { translateY: dockDy * (1 - ease) + dip - 22 },
          { rotate: `${Math.cos(flyU * Math.PI * 1.5) * -14 * Math.sin(flyU * Math.PI)}deg` },
          { scale: 0.96 + Math.sin(flyU * Math.PI) * 0.24 },
        ],
      };
    }
    const outU = (t - 0.84) / 0.12;
    return { opacity: Math.max(0, 1 - outU), transform: [{ translateX: 0 }, { translateY: -22 - outU * 34 }, { rotate: '8deg' }, { scale: 1 - outU * 0.2 }] };
  });

  const beamStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const [lo, span] = spec.flavor === 'stargate_warp' ? [0.22, 0.6] : spec.flavor === 'saucer_beam' ? [0.06, 0.28] : [0.26, 0.3];
    if (t < lo || t > lo + span) return { opacity: 0, transform: [{ scaleX: 0.4 }] };
    const env = Math.sin(((t - lo) / span) * Math.PI);
    return { opacity: env * 0.88, transform: [{ scaleX: 0.65 + env * 0.55 }] };
  });

  const arrivalBurstStyle = useAnimatedStyle(() => {
    const t = progress.value;
    if (t < 0.74) return { opacity: 0, transform: [{ scale: 0.2 }] };
    const eased = 1 - Math.pow(1 - Math.min(1, (t - 0.74) / 0.26), 3);
    return { opacity: Math.max(0, (1 - eased) * 0.92), transform: [{ scale: 0.3 + eased * 2.1 }] };
  });

  if (still) return null;
  const isSaucer = spec.flavor === 'saucer_beam';

  return (
    <View testID="map-transit-rider" pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View
        style={[
          styles.warpBeam,
          { left: (isSaucer ? dockX : (dockX + to.x) / 2) - 28, top: isSaucer ? dockY - 12 : Math.min(dockY, to.y) - 16, height: isSaucer ? 86 : beamHeight, backgroundColor: spec.beamColor, borderColor: spec.accentColor },
          beamStyle,
        ]}
      />
      <Animated.View style={[styles.arrivalRing, { left: to.x - 42, top: to.y - 42, borderColor: spec.accentColor }, arrivalBurstStyle]} />
      {isSaucer && (
        <Animated.View testID="map-transit-flying-saucer" style={[styles.flyingSaucerWrap, { left: to.x - 56, top: to.y - 56 }, flyingSaucerStyle]}>
          <Image source={NB3_ENV_ASSETS.mapTransitSaucer} resizeMode="contain" accessibilityIgnoresInvertColors style={styles.flyingSaucerImg} />
        </Animated.View>
      )}
      <Animated.View style={[styles.riderFighterWrap, { left: to.x - 42, top: to.y - 62 }, fighterStyle]}>
        <FighterAvatar character={fighterName} size={84} mood="victory" animate={false} lightweight paperCutout showStandeeBase />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  stationWrap: { position: 'absolute', alignItems: 'center', zIndex: 5 },
  stationBtn: { alignItems: 'center', justifyContent: 'center', width: MAP_TRANSIT_WIDTH, minHeight: MAP_TRANSIT_HEIGHT },
  stationAura: { position: 'absolute', width: 112, height: 112, borderRadius: 56 },
  stationArtWrap: { width: 108, height: 98, alignItems: 'center', justifyContent: 'center' },
  stationImg: { width: 106, height: 96 },
  lockOverlay: { position: 'absolute', bottom: 6, right: 8, width: 28, height: 32, alignItems: 'center', justifyContent: 'center' },
  lockImg: { width: 24, height: 28 },
  stationBadge: { marginTop: -6, backgroundColor: PAPER.cream, borderRadius: 9, borderWidth: 1.8, borderBottomWidth: 3, paddingHorizontal: 9, paddingVertical: 2.5 },
  stationBadgeLocked: { backgroundColor: PAPER.creamMuted },
  stationBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.5, color: PAPER.ink },
  stationBadgeTextLocked: { color: PAPER.inkSoft },
  lockedToast: { position: 'absolute', top: -30, zIndex: 14, backgroundColor: PAPER.walnut, borderRadius: 9, borderWidth: 1.5, borderColor: PAPER.gold, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 210 },
  lockedToastText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.cream, textAlign: 'center' },
  warpBeam: { position: 'absolute', width: 56, borderRadius: 28, borderWidth: 2, zIndex: 9 },
  arrivalRing: { position: 'absolute', width: 84, height: 84, borderRadius: 42, borderWidth: 5, backgroundColor: 'rgba(255, 250, 224, 0.24)', zIndex: 10 },
  flyingSaucerWrap: { position: 'absolute', width: 112, height: 112, alignItems: 'center', justifyContent: 'center', zIndex: 11 },
  flyingSaucerImg: { width: 112, height: 112 },
  riderFighterWrap: { position: 'absolute', width: 84, height: 84, alignItems: 'center', justifyContent: 'center', zIndex: 12 },
});
