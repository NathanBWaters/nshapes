/**
 * Badass Inter-World Papercraft Transit Machines for AdventureMap:
 *   1. `meadow → woods`  : Boost Launchpad (Earth Meadow → Crash-Site Woods)
 *   2. `woods  → canyon` : Boarding UFO Saucer (Earth → S.S. Galaxy Noggin Spaceship!)
 *   3. `canyon → peaks`  : Hyper-Teleport Stargate (Spaceship → Planet Noggin-9 Motherworld!)
 *   4. `peaks  → summit` : Royal Citadel Warp-Cannon (Motherworld → Overlord's Boss Castle!)
 *
 * Plays automatically whenever your progress crosses a world border (during catch-up
 * ceremonies) AND can be tapped anytime once unlocked to replay the ride!
 *
 * All motion uses finite one-shot GPU transforms & opacities (`cancelAnimation` on
 * unmount) with zero idle infinite loops so the 60-node map stays well within the
 * `<= 6` active frame-loop battery guardrail.
 */
import React, { memo, useEffect, useRef } from 'react';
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
import type { BiomeId } from '../types';
import { MAP_TRANSIT_HEIGHT, MAP_TRANSIT_WIDTH } from './mapLayoutGeometry';

export type TransitFlavor = 'spring_launch' | 'saucer_beam' | 'stargate_warp' | 'citadel_cannon';

export interface TransitSpec {
  id: string;
  fromBiome: BiomeId;
  toBiome: BiomeId;
  /** Boss level cleared to unlock this transit machine */
  afterLevel: string;
  /** Opening stage of the destination world */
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
  {
    id: 'meadow-to-woods',
    fromBiome: 'meadow',
    toBiome: 'woods',
    afterLevel: '1-10',
    toLevel: '2-1',
    flavor: 'spring_launch',
    title: 'BOOST LAUNCHPAD',
    subtitle: 'Jump to Crash-Site Woods',
    accentColor: '#F5B82E',
    beamColor: 'rgba(255, 224, 102, 0.52)',
    image: NB3_ENV_ASSETS.mapTransitLaunchpad,
    durationMs: 920,
  },
  {
    id: 'woods-to-canyon',
    fromBiome: 'woods',
    toBiome: 'canyon',
    afterLevel: '2-10',
    toLevel: '3-1',
    flavor: 'saucer_beam',
    title: 'BOARD UFO SAUCER',
    subtitle: 'Fly to S.S. Galaxy Noggin',
    accentColor: '#38BDF8',
    beamColor: 'rgba(125, 249, 214, 0.56)',
    image: NB3_ENV_ASSETS.mapTransitSaucer,
    durationMs: 1180,
  },
  {
    id: 'canyon-to-peaks',
    fromBiome: 'canyon',
    toBiome: 'peaks',
    afterLevel: '3-10',
    toLevel: '4-1',
    flavor: 'stargate_warp',
    title: 'HYPER-TELEPORTER',
    subtitle: 'Warp to Planet Noggin-9',
    accentColor: '#A855F7',
    beamColor: 'rgba(134, 239, 255, 0.6)',
    image: NB3_ENV_ASSETS.mapTransitTeleporter,
    durationMs: 1080,
  },
  {
    id: 'peaks-to-summit',
    fromBiome: 'peaks',
    toBiome: 'summit',
    afterLevel: '4-11',
    toLevel: '5-1',
    flavor: 'citadel_cannon',
    title: 'CITADEL WARP-CANNON',
    subtitle: 'Breach Overlord’s Citadel',
    accentColor: '#F472B6',
    beamColor: 'rgba(255, 196, 120, 0.6)',
    image: NB3_ENV_ASSETS.mapTransitCitadelGate,
    durationMs: 1080,
  },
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

/**
 * Interactive papercraft Transit Station parked between two worlds.
 * Mounts zero Reanimated hooks when off-screen or locked+idle; runs crisp one-shot
 * Disney squash/stretch/anticipation recoil whenever `activeRideKey` triggers or when tapped locked!
 */
export const WorldTransitStation: React.FC<{
  transit: TransitPos;
  unlocked: boolean;
  riding: boolean;
  rideKey: number;
  inWindow: boolean;
  still?: boolean;
  onPress: (transit: TransitPos) => void;
}> = memo(function WorldTransitStation({
  transit,
  unlocked,
  riding,
  rideKey,
  inWindow,
  still,
  onPress,
}) {
  const { spec, x, y } = transit;
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const tilt = useSharedValue(0);
  const pulse = useSharedValue(0);

  useEffect(() => {
    if (!riding || still) {
      cancelAnimation(scaleX);
      cancelAnimation(scaleY);
      cancelAnimation(tilt);
      cancelAnimation(pulse);
      scaleX.value = 1;
      scaleY.value = 1;
      tilt.value = 0;
      pulse.value = 0;
      return;
    }

    // Distinct Disney squash-and-stretch anticipation per machine type!
    if (spec.flavor === 'spring_launch' || spec.flavor === 'citadel_cannon') {
      // Compress/recoil down (anticipation), then snap explosively tall with spring follow-through
      scaleY.value = withSequence(
        withTiming(0.72, { duration: 240, easing: EASE.ui }),
        withTiming(1.22, { duration: 140, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      );
      scaleX.value = withSequence(
        withTiming(1.22, { duration: 240, easing: EASE.ui }),
        withTiming(0.84, { duration: 140, easing: EASE.enter }),
        withSpring(1, SPRING.playful)
      );
      pulse.value = withSequence(
        withDelay(210, withTiming(1, { duration: 340, easing: EASE.enterSoft })),
        withTiming(0, { duration: 220, easing: EASE.exitSoft })
      );
    } else if (spec.flavor === 'saucer_beam') {
      // Saucer pad pulses tractor glow while saucer lifts off (handled by ActiveTransitRider)
      scaleX.value = withSequence(
        withTiming(1.1, { duration: 220, easing: EASE.ui }),
        withTiming(0.92, { duration: 220, easing: EASE.enter }),
        withSpring(1, SPRING.lively)
      );
      scaleY.value = withSequence(
        withTiming(0.92, { duration: 220, easing: EASE.ui }),
        withTiming(1.08, { duration: 220, easing: EASE.enter }),
        withSpring(1, SPRING.lively)
      );
      pulse.value = withSequence(
        withTiming(1, { duration: 360, easing: EASE.enterSoft }),
        withDelay(320, withTiming(0, { duration: 260, easing: EASE.exitSoft }))
      );
    } else {
      // Hyper-Teleporter Stargate swells & trembles with energy surge
      scaleX.value = withSequence(
        withTiming(1.14, { duration: 260, easing: EASE.enter }),
        withDelay(260, withSpring(1, SPRING.playful))
      );
      scaleY.value = withSequence(
        withTiming(1.14, { duration: 260, easing: EASE.enter }),
        withDelay(260, withSpring(1, SPRING.playful))
      );
      tilt.value = withSequence(
        withTiming(-4, { duration: 90 }),
        withTiming(4, { duration: 90 }),
        withTiming(-3, { duration: 90 }),
        withSpring(0, SPRING.snappy)
      );
      pulse.value = withSequence(
        withTiming(1, { duration: 280, easing: EASE.enter }),
        withDelay(300, withTiming(0, { duration: 260, easing: EASE.exitSoft }))
      );
    }

    return () => {
      cancelAnimation(scaleX);
      cancelAnimation(scaleY);
      cancelAnimation(tilt);
      cancelAnimation(pulse);
    };
  }, [riding, rideKey, still, spec.flavor, scaleX, scaleY, tilt, pulse]);

  const machineStyle = useAnimatedStyle(() => ({
    transform: [
      { rotate: `${tilt.value}deg` },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  const auraStyle = useAnimatedStyle(() => ({
    opacity: pulse.value * 0.85,
    transform: [{ scale: 0.72 + pulse.value * 0.78 }],
  }));

  const handlePress = () => {
    if (!unlocked && !still) {
      tilt.value = withSequence(
        withTiming(-7, { duration: 60 }),
        withTiming(7, { duration: 70 }),
        withTiming(-4, { duration: 60 }),
        withSpring(0, SPRING.snappy)
      );
    }
    onPress(transit);
  };

  if (!inWindow && !riding) {
    return (
      <View
        testID={`map-transit-${spec.id}`}
        pointerEvents="none"
        style={[
          styles.stationWrap,
          {
            left: x - MAP_TRANSIT_WIDTH / 2,
            top: y - MAP_TRANSIT_HEIGHT / 2,
            width: MAP_TRANSIT_WIDTH,
            height: MAP_TRANSIT_HEIGHT,
          },
        ]}
      />
    );
  }

  return (
    <View
      style={[
        styles.stationWrap,
        {
          left: x - MAP_TRANSIT_WIDTH / 2,
          top: y - MAP_TRANSIT_HEIGHT / 2,
          width: MAP_TRANSIT_WIDTH,
        },
      ]}
      pointerEvents="box-none"
    >
      <TouchableOpacity
        testID={`map-transit-${spec.id}`}
        onPress={handlePress}
        activeOpacity={0.86}
        accessibilityRole="button"
        accessibilityLabel={`${spec.title} — ${unlocked ? spec.subtitle : `Clear ${spec.afterLevel} to unlock`}`}
        accessibilityState={{ disabled: !unlocked }}
        style={styles.stationBtn}
      >
        <Animated.View
          pointerEvents="none"
          style={[styles.stationAura, { backgroundColor: spec.beamColor }, auraStyle]}
        />
        <Animated.View
          pointerEvents="none"
          style={[
            styles.stationArtWrap,
            // Hide parked saucer briefly while the saucer itself flies up during `saucer_beam`!
            riding && spec.flavor === 'saucer_beam' && !still && { opacity: 0.25 },
            !unlocked && { opacity: 0.72 },
            machineStyle,
          ]}
        >
          <Image
            source={spec.image}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={styles.stationImg}
          />
          {!unlocked && (
            <View style={styles.lockOverlay}>
              <Image
                source={NB3_ASSETS.mapIconLock}
                resizeMode="contain"
                accessibilityIgnoresInvertColors
                style={styles.lockImg}
              />
            </View>
          )}
        </Animated.View>
        <View
          pointerEvents="none"
          style={[
            styles.stationBadge,
            PAPER_SHADOW.sm,
            { borderColor: unlocked ? spec.accentColor : '#B49E7E' },
            !unlocked && styles.stationBadgeLocked,
          ]}
        >
          <Text style={[styles.stationBadgeText, !unlocked && styles.stationBadgeTextLocked]} numberOfLines={1}>
            {unlocked ? spec.title : `LOCKED · ${spec.afterLevel}`}
          </Text>
        </View>
      </TouchableOpacity>
    </View>
  );
});

/**
 * Full badass inter-world ride choreography overlay (`testID="map-transit-rider"`):
 * animates your Fighter boarding and riding the Boost Launchpad, UFO Saucer,
 * Hyper-Teleporter Beam, or Royal Citadel Warp-Cannon straight into the next world!
 */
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
    if (still) {
      onArrivedRef.current();
      return;
    }
    progress.value = 0;
    progress.value = withTiming(1, { duration: spec.durationMs, easing: EASE.linear });
    const t = setTimeout(() => onArrivedRef.current(), spec.durationMs + 32);
    return () => {
      clearTimeout(t);
      cancelAnimation(progress);
    };
  }, [spec.durationMs, still, progress]);

  // Coordinates relative to destination `to` so transforms are pure GPU offsets
  const fromDx = from.x - to.x;
  const fromDy = from.y - to.y;
  const dockDx = dockX - to.x;
  const dockDy = dockY - to.y;
  const beamHeight = Math.max(120, Math.abs(to.y - dockY) + 40);

  // Fighter rider transform tailored to each of the 4 transit devices!
  const fighterStyle = useAnimatedStyle(() => {
    const t = progress.value;

    if (spec.flavor === 'saucer_beam') {
      // 0..0.28: Fighter hops to dock & beams up into saucer dome; 0.28..0.82: hidden inside flying saucer; 0.82..1: pops out at destination!
      if (t < 0.28) {
        const u = t / 0.28;
        const ease = u * u * (3 - 2 * u);
        const tx = fromDx + (dockDx - fromDx) * ease;
        const ty = fromDy + (dockDy - fromDy) * ease - Math.sin(u * Math.PI) * 32;
        const stretch = 1 + u * 0.32;
        return {
          opacity: u < 0.72 ? 1 : Math.max(0, 1 - (u - 0.72) / 0.28),
          transform: [
            { translateX: tx },
            { translateY: ty },
            { scaleX: Math.max(0.45, 1 / stretch) },
            { scaleY: stretch },
          ],
        };
      }
      if (t < 0.8) {
        return {
          opacity: 0,
          transform: [{ translateX: 0 }, { translateY: 0 }, { scaleX: 0.5 }, { scaleY: 0.5 }],
        };
      }
      const u = (t - 0.8) / 0.2;
      const arc = sampleJumpArcY(u, 36, ARC.jumpApexT);
      const squashX = u > 0.75 ? 1 + Math.sin(((u - 0.75) / 0.25) * Math.PI) * 0.22 : 1;
      const squashY = 1 / squashX;
      return {
        opacity: Math.min(1, u * 3),
        transform: [
          { translateX: 0 },
          { translateY: arc - (1 - u) * 24 },
          { scaleX: squashX },
          { scaleY: squashY },
        ],
      };
    }

    if (spec.flavor === 'stargate_warp') {
      // 0..0.28: hop into stargate; 0.28..0.76: hyper-stretch light-beam rocket straight up; 0.76..1: heroic landing squash
      if (t < 0.28) {
        const u = t / 0.28;
        const ease = u * u * (3 - 2 * u);
        return {
          opacity: 1,
          transform: [
            { translateX: fromDx + (dockDx - fromDx) * ease },
            { translateY: fromDy + (dockDy - fromDy) * ease + sampleJumpArcY(u, 30, 0.45) },
            { scaleX: 1 - u * 0.22 },
            { scaleY: 1 + u * 0.28 },
          ],
        };
      }
      if (t < 0.76) {
        const u = (t - 0.28) / 0.48;
        const ease = u * u * (3 - 2 * u);
        return {
          opacity: 0.92,
          transform: [
            { translateX: dockDx * (1 - ease) },
            { translateY: dockDy * (1 - ease) },
            { scaleX: 0.28 + Math.abs(u - 0.5) * 0.4 },
            { scaleY: 1.95 - Math.abs(u - 0.5) * 0.6 },
          ],
        };
      }
      const u = (t - 0.76) / 0.24;
      const landSquash = Math.sin(u * Math.PI);
      return {
        opacity: 1,
        transform: [
          { translateX: 0 },
          { translateY: -(1 - u) * 14 },
          { scaleX: 1 + landSquash * 0.22 },
          { scaleY: 1 - landSquash * 0.18 },
        ],
      };
    }

    // `spring_launch` & `citadel_cannon`: Anticipation load into device → soaring curved high-energy arc → landing squash!
    if (t < 0.28) {
      const u = t / 0.28;
      const ease = u * u * (3 - 2 * u);
      const shrink = spec.flavor === 'citadel_cannon' && u > 0.65 ? 1 - (u - 0.65) * 1.4 : 1;
      return {
        opacity: 1,
        transform: [
          { translateX: fromDx + (dockDx - fromDx) * ease },
          { translateY: fromDy + (dockDy - fromDy) * ease + sampleJumpArcY(u, 28, 0.45) },
          { scaleX: shrink * (1 + u * 0.14) },
          { scaleY: shrink * (1 - u * 0.14) },
        ],
      };
    }
    const u = (t - 0.28) / 0.72;
    const ease = 1 - Math.pow(1 - u, 3);
    const sideBow = Math.sin(u * Math.PI) * (spec.flavor === 'citadel_cannon' ? 54 : -48);
    const jumpArc = sampleJumpArcY(u, 52, 0.42);
    const stretch = u < 0.8 ? 1 + Math.sin(u * Math.PI) * 0.22 : 1 - Math.sin(((u - 0.8) / 0.2) * Math.PI) * 0.18;
    return {
      opacity: 1,
      transform: [
        { translateX: dockDx * (1 - ease) + sideBow },
        { translateY: dockDy * (1 - ease) + jumpArc },
        { scaleX: 1 / Math.sqrt(Math.max(0.6, stretch)) },
        { scaleY: stretch },
      ],
    };
  });

  // Flying UFO Saucer layer (active ONLY for `saucer_beam` World 2 → World 3!)
  const flyingSaucerStyle = useAnimatedStyle(() => {
    const t = progress.value;
    if (spec.flavor !== 'saucer_beam' || t < 0.22 || t > 0.96) {
      return {
        opacity: 0,
        transform: [{ translateX: dockDx }, { translateY: dockDy }, { rotate: '0deg' }, { scale: 0.9 }],
      };
    }
    if (t < 0.84) {
      const u = (t - 0.22) / 0.62;
      // Anticipation dip (0..0.14), then badass banked S-arc liftoff up onto the spaceship!
      const dip = u < 0.14 ? Math.sin((u / 0.14) * Math.PI) * 14 : 0;
      const flyU = Math.max(0, (u - 0.1) / 0.9);
      const ease = flyU < 0.5 ? 4 * flyU * flyU * flyU : 1 - Math.pow(-2 * flyU + 2, 3) / 2;
      const swayX = Math.sin(flyU * Math.PI * 1.5) * 38;
      const bankDeg = Math.cos(flyU * Math.PI * 1.5) * -14 * Math.sin(flyU * Math.PI);
      const scale = 0.96 + Math.sin(flyU * Math.PI) * 0.24;
      return {
        opacity: 1,
        transform: [
          { translateX: dockDx * (1 - ease) + swayX },
          { translateY: dockDy * (1 - ease) + dip - 22 },
          { rotate: `${bankDeg}deg` },
          { scale },
        ],
      };
    }
    const outU = (t - 0.84) / 0.12;
    return {
      opacity: Math.max(0, 1 - outU),
      transform: [
        { translateX: 0 },
        { translateY: -22 - outU * 34 },
        { rotate: '8deg' },
        { scale: 1 - outU * 0.2 },
      ],
    };
  });

  // Luminous beam / warp column + destination impact ring
  const beamStyle = useAnimatedStyle(() => {
    const t = progress.value;
    const active =
      spec.flavor === 'stargate_warp'
        ? t >= 0.22 && t <= 0.82
        : spec.flavor === 'saucer_beam'
          ? t >= 0.06 && t <= 0.34
          : t >= 0.26 && t <= 0.56;
    if (!active) {
      return { opacity: 0, transform: [{ scaleX: 0.4 }] };
    }
    const local =
      spec.flavor === 'stargate_warp'
        ? (t - 0.22) / 0.6
        : spec.flavor === 'saucer_beam'
          ? (t - 0.06) / 0.28
          : (t - 0.26) / 0.3;
    const env = Math.sin(local * Math.PI);
    return {
      opacity: env * 0.88,
      transform: [{ scaleX: 0.65 + env * 0.55 }],
    };
  });

  const arrivalBurstStyle = useAnimatedStyle(() => {
    const t = progress.value;
    if (t < 0.74) return { opacity: 0, transform: [{ scale: 0.2 }] };
    const u = Math.min(1, (t - 0.74) / 0.26);
    const eased = 1 - Math.pow(1 - u, 3);
    return {
      opacity: Math.max(0, (1 - eased) * 0.92),
      transform: [{ scale: 0.3 + eased * 2.1 }],
    };
  });

  if (still) return null;

  const isShortTractorBeam = spec.flavor === 'saucer_beam';
  const beamLeft = isShortTractorBeam ? dockX - 28 : (dockX + to.x) / 2 - 28;
  const beamTop = isShortTractorBeam ? dockY - 12 : Math.min(dockY, to.y) - 16;
  const effectiveBeamHeight = isShortTractorBeam ? 86 : beamHeight;

  return (
    <View testID="map-transit-rider" pointerEvents="none" style={StyleSheet.absoluteFill}>
      {/* Prismatic warp conduit / tractor beam / launch flare */}
      <Animated.View
        style={[
          styles.warpBeam,
          {
            left: beamLeft,
            top: beamTop,
            height: effectiveBeamHeight,
            backgroundColor: spec.beamColor,
            borderColor: spec.accentColor,
          },
          beamStyle,
        ]}
      />

      {/* Arrival shockwave ring at the opening stage of the new world */}
      <Animated.View
        style={[
          styles.arrivalRing,
          {
            left: to.x - 42,
            top: to.y - 42,
            borderColor: spec.accentColor,
          },
          arrivalBurstStyle,
        ]}
      />

      {/* Flying UFO Saucer hero vehicle (World 2 → World 3) */}
      {spec.flavor === 'saucer_beam' && (
        <Animated.View
          testID="map-transit-flying-saucer"
          style={[
            styles.flyingSaucerWrap,
            { left: to.x - 56, top: to.y - 56 },
            flyingSaucerStyle,
          ]}
        >
          <Image
            source={NB3_ENV_ASSETS.mapTransitSaucer}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={styles.flyingSaucerImg}
          />
        </Animated.View>
      )}

      {/* Riding Fighter standee */}
      <Animated.View
        style={[
          styles.riderFighterWrap,
          { left: to.x - 42, top: to.y - 62 },
          fighterStyle,
        ]}
      >
        <FighterAvatar
          character={fighterName}
          size={84}
          mood="victory"
          animate={false}
          lightweight
          paperCutout
          showStandeeBase
        />
      </Animated.View>
    </View>
  );
});

const styles = StyleSheet.create({
  stationWrap: {
    position: 'absolute',
    alignItems: 'center',
    zIndex: 5,
  },
  stationBtn: {
    alignItems: 'center',
    justifyContent: 'center',
    width: MAP_TRANSIT_WIDTH,
    minHeight: MAP_TRANSIT_HEIGHT,
  },
  stationAura: {
    position: 'absolute',
    width: 112,
    height: 112,
    borderRadius: 56,
  },
  stationArtWrap: {
    width: 108,
    height: 98,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stationImg: {
    width: 106,
    height: 96,
  },
  lockOverlay: {
    position: 'absolute',
    bottom: 6,
    right: 8,
    width: 28,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  lockImg: {
    width: 24,
    height: 28,
  },
  stationBadge: {
    marginTop: -6,
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.8,
    borderBottomWidth: 3,
    paddingHorizontal: 9,
    paddingVertical: 2.5,
  },
  stationBadgeLocked: {
    backgroundColor: PAPER.creamMuted,
  },
  stationBadgeText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: PAPER.ink,
  },
  stationBadgeTextLocked: {
    color: PAPER.inkSoft,
  },
  warpBeam: {
    position: 'absolute',
    width: 56,
    borderRadius: 28,
    borderWidth: 2,
    zIndex: 9,
  },
  arrivalRing: {
    position: 'absolute',
    width: 84,
    height: 84,
    borderRadius: 42,
    borderWidth: 5,
    backgroundColor: 'rgba(255, 250, 224, 0.24)',
    zIndex: 10,
  },
  flyingSaucerWrap: {
    position: 'absolute',
    width: 112,
    height: 112,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 11,
  },
  flyingSaucerImg: {
    width: 112,
    height: 112,
  },
  riderFighterWrap: {
    position: 'absolute',
    width: 84,
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 12,
  },
});
