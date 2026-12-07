/**
 * Starfall Summit — Animated Motion-Graphic Highlight Reel Modal.
 *
 * Choreographed 3-act equal-badass broadcast stage (9:16 portrait, responsive
 * on 375×667 mobile through desktop web) featuring live animated Mashimaro
 * 16-bone rigs in their real equipped outfits, diagonal whip-wipe transitions,
 * GPU-only accent color crossfades, kinetic editorial typography slams,
 * personalized badass compliments, responsive 1–6 Weapons Arsenal showcase,
 * spring-settled bento stat tiles, non-halting procedural audio cues, live
 * DOM+Audio video export, 1-tap PNG Share Card, and seamless handoff to the
 * Summit Group Photo Studio.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Polygon, Rect } from 'react-native-svg';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import { shareImageBlob } from '@/social/share';
import {
  captureElementPngBlob,
  deliverVideoBlob,
  getVideoCaptureCapability,
  isOnDeviceVideoCaptureSupported,
  startLiveElementVideoRecording,
  type LiveElementRecordingHandle,
  type VideoCaptureCapability,
} from '@/social/videoCapture';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, STAGGER, STAYS, staggerDelay } from '@/utils/motion';
import {
  createReelSoundtrackSession,
  type ReelSoundtrackBeatInput,
  type ReelSoundtrackSession,
  type ReelSoundtrackWeapon,
} from '../engine/reelSoundtrack';
import type {
  SummitCrewMemberRecap,
  SummitGreatestHitMoment,
  SummitRecapBundle,
  SummitWeaponBadge,
} from '../engine/summitRecap';

// ---------------------------------------------------------------------------
// Exported Contract & Pure Beat Builder
// ---------------------------------------------------------------------------

export interface SummitHighlightReelModalProps {
  visible: boolean;
  recap: SummitRecapBundle;
  onClose: () => void;
  onOpenGroupPhoto?: () => void;
}

export type SummitReelBeatKind =
  | 'cold_open'
  | 'member_spotlight'
  | 'greatest_hit_spotlight'
  | 'finale';

export interface SummitReelBeat {
  id: string;
  kind: SummitReelBeatKind;
  actNumber: 1 | 2 | 3;
  label: string;
  durationMs: number;
  accentColor: string;
  member?: SummitCrewMemberRecap;
  moment?: SummitGreatestHitMoment;
  spotlightIndex?: number;
  spotlightTotal?: number;
}

const STAGE_W = 360;
const STAGE_H = 640;
const COLD_OPEN_MS = 2000;
const SPOTLIGHT_MS = 3200;
const FINALE_RECORD_HOLD_MS = 1500;
const HIT_SLOP = { top: 8, bottom: 8, left: 8, right: 8 } as const;

const INK = COLORS.deepOnyx;
const STAGE_BG = '#0B1020';
const CARD_DARK = '#151B2E';
const CARD_LIGHT = COLORS.ivoryCard;

/** Build the ordered 3-act equal-badass broadcast beat sequence from a `SummitRecapBundle`. */
export function buildSummitReelBeats(recap: SummitRecapBundle): SummitReelBeat[] {
  const leadMember = recap.crew[0];
  const beats: SummitReelBeat[] = [
    {
      id: 'cold-open',
      kind: 'cold_open',
      actNumber: 1,
      label: 'COLD OPEN',
      durationMs: COLD_OPEN_MS,
      accentColor: recap.won ? '#F5B800' : COLORS.impactRed,
      member: leadMember,
    },
  ];

  // Act 2: Spotlight every crew member equally with their title, compliment & 1–6 weapons
  const spotlightTotal = recap.crew.length;
  recap.crew.forEach((member, idx) => {
    beats.push({
      id: `spotlight-${member.id}-${idx}`,
      kind: 'member_spotlight',
      actNumber: 2,
      label: recap.isCoop ? `SPOTLIGHT ${idx + 1}/${spotlightTotal}` : 'HERO SPOTLIGHT',
      durationMs: SPOTLIGHT_MS,
      accentColor: member.color || COLORS.logicTeal,
      member,
      spotlightIndex: idx,
      spotlightTotal,
    });
  });

  // Solo runs also get a dedicated top Greatest Hit spotlight beat from greatestHitsTimeline
  if (!recap.isCoop && recap.greatestHitsTimeline.length > 0) {
    const topMoment = recap.greatestHitsTimeline[0];
    const momentMember = recap.crew.find(m => m.id === topMoment.memberId) ?? leadMember;
    beats.push({
      id: `greatest-hit-${topMoment.id}`,
      kind: 'greatest_hit_spotlight',
      actNumber: 2,
      label: 'GREATEST HIT',
      durationMs: SPOTLIGHT_MS,
      accentColor: topMoment.color || '#F5B800',
      member: momentMember,
      moment: topMoment,
    });
  }

  // Act 3: All-Star Crew Finale & Viral Handoff
  beats.push({
    id: 'crew-finale',
    kind: 'finale',
    actNumber: 3,
    label: recap.isCoop ? 'ALL-STAR CREW' : 'SUMMIT FINALE',
    durationMs: 0,
    accentColor: COLORS.logicTeal,
    member: leadMember,
  });

  return beats;
}

// ---------------------------------------------------------------------------
// Safe Audio & Soundtrack Mapping Helpers (never throw in Jest / SSR / muted contexts)
// ---------------------------------------------------------------------------

function safeSfx(name: Parameters<typeof sfx>[0]): void {
  try {
    sfx(name);
  } catch {
    // ignore audio unavailability in Jest / SSR
  }
}

function safeBandHalt(): void {
  try {
    if (typeof band.halt === 'function') {
      band.halt();
    }
  } catch {
    // ignore audio unavailability in Jest / SSR
  }
}

function toSoundtrackWeapons(
  weapons: readonly SummitWeaponBadge[] | undefined,
): ReelSoundtrackWeapon[] {
  if (!weapons || weapons.length === 0) return [];
  return weapons.map(w =>
    w.evolutionId
      ? { id: w.id, level: w.level, evolutionId: w.evolutionId }
      : { id: w.id, level: w.level },
  );
}

function countUniqueSoundtrackWeapons(
  primary: readonly ReelSoundtrackWeapon[],
  fallback: readonly ReelSoundtrackWeapon[],
): number {
  const source = primary.length > 0 ? primary : fallback;
  const seen = new Set<string>();
  for (let i = 0; i < source.length && seen.size < 6; i++) {
    const id = source[i]?.id?.trim();
    if (id) seen.add(id);
  }
  return seen.size;
}

function buildBeatSoundtrackInput(
  beat: SummitReelBeat,
  recap: SummitRecapBundle,
  ensembleWeapons: readonly ReelSoundtrackWeapon[],
  spotlightTotal: number,
  paused: boolean,
): ReelSoundtrackBeatInput {
  if (beat.kind === 'cold_open') {
    return {
      kind: 'cold_open',
      won: recap.won,
      weapons: ensembleWeapons,
      ensembleWeapons,
      paused,
    };
  }
  if (beat.kind === 'member_spotlight') {
    const memberWeapons = toSoundtrackWeapons(beat.member?.weapons);
    return {
      kind: 'member_spotlight',
      won: recap.won,
      fighter: beat.member?.fighter,
      weapons: memberWeapons,
      ensembleWeapons,
      spotlightIndex: beat.spotlightIndex ?? 0,
      spotlightTotal: beat.spotlightTotal ?? spotlightTotal,
      paused,
    };
  }
  if (beat.kind === 'greatest_hit_spotlight') {
    const memberWeapons = toSoundtrackWeapons(beat.member?.weapons);
    return {
      kind: 'greatest_hit',
      won: recap.won,
      fighter: beat.member?.fighter ?? beat.moment?.fighter,
      weapons: memberWeapons.length > 0 ? memberWeapons : ensembleWeapons,
      ensembleWeapons,
      paused,
    };
  }
  return {
    kind: 'crew_finale',
    won: recap.won,
    weapons: ensembleWeapons,
    ensembleWeapons,
    paused,
  };
}

// ---------------------------------------------------------------------------
// Sub-components: Progress Bar, Bento Stat Chip, 1–6 Weapons Showcase & FX
// ---------------------------------------------------------------------------

interface StorySegmentProps {
  index: number;
  total: number;
  activeIndex: number;
  epoch: number;
  durationMs: number;
  playing: boolean;
  appActive: boolean;
  reduced: boolean;
  segWidth: number;
  onSelect: (index: number) => void;
}

const StorySegment: React.FC<StorySegmentProps> = ({
  index,
  activeIndex,
  epoch,
  durationMs,
  playing,
  appActive,
  reduced,
  segWidth,
  onSelect,
}) => {
  const fillProgress = useSharedValue(index < activeIndex ? 1 : 0);

  useEffect(() => {
    cancelAnimation(fillProgress);
    if (index < activeIndex) {
      fillProgress.value = 1;
      return;
    }
    if (index > activeIndex) {
      fillProgress.value = 0;
      return;
    }
    if (durationMs <= 0) {
      fillProgress.value = 1;
      return;
    }
    if (!playing || !appActive) {
      return;
    }
    if (reduced) {
      fillProgress.value = 1;
      return;
    }
    fillProgress.value = 0;
    fillProgress.value = withTiming(1, {
      duration: durationMs,
      easing: EASE.linear,
      ...STAYS,
    });
    return () => cancelAnimation(fillProgress);
  }, [index, activeIndex, epoch, durationMs, playing, appActive, reduced, fillProgress]);

  const fillStyle = useAnimatedStyle(() => {
    const shift = (fillProgress.value - 1) * segWidth;
    return {
      transform: [{ translateX: shift }],
    };
  });

  return (
    <TouchableOpacity
      testID={`summit-reel-seg-${index}`}
      onPress={() => onSelect(index)}
      activeOpacity={0.85}
      hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
      style={[st.segTrack, { width: segWidth }]}
      accessibilityRole="button"
      accessibilityLabel={`Jump to beat ${index + 1}`}
    >
      <Animated.View style={[st.segFill, { width: segWidth }, fillStyle]} />
    </TouchableOpacity>
  );
};

interface BentoStatChipProps {
  label: string;
  value: string;
  accent?: string;
  index: number;
  total: number;
  beatKey: string;
  reduced: boolean;
}

const BentoStatChip: React.FC<BentoStatChipProps> = ({
  label,
  value,
  accent = COLORS.actionYellow,
  index,
  total,
  beatKey,
  reduced,
}) => {
  const ty = useSharedValue(reduced ? 0 : 16);
  const sc = useSharedValue(reduced ? 1 : 0.92);
  const op = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    cancelAnimation(ty);
    cancelAnimation(sc);
    cancelAnimation(op);
    if (reduced) {
      ty.value = 0;
      sc.value = 1;
      op.value = 1;
      return;
    }
    const delayMs = 130 + staggerDelay(index, total, STAGGER.item);
    ty.value = 16;
    sc.value = 0.92;
    op.value = 0;
    ty.value = withDelay(delayMs, withSpring(0, SPRING.lively));
    sc.value = withDelay(delayMs, withSpring(1, SPRING.lively));
    op.value = withDelay(delayMs, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }));
    return () => {
      cancelAnimation(ty);
      cancelAnimation(sc);
      cancelAnimation(op);
    };
  }, [beatKey, index, total, reduced, ty, sc, op]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: ty.value }, { scale: sc.value }],
  }));

  return (
    <Animated.View style={[st.bentoChip, animStyle]}>
      <View style={[st.bentoAccentRail, { backgroundColor: accent }]} />
      <Text style={st.bentoLabel} numberOfLines={1}>
        {label}
      </Text>
      <Text style={st.bentoValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>
        {value}
      </Text>
    </Animated.View>
  );
};

interface WeaponArsenalShowcaseProps {
  weapons: readonly SummitWeaponBadge[];
  accentColor: string;
  beatKey: string;
  reduced: boolean;
}

function formatWeaponTier(weapon: SummitWeaponBadge): string {
  return weapon.starforge && weapon.starforge > 0
    ? `Lv${weapon.level} ★+${weapon.starforge}`
    : `Lv ${weapon.level}`;
}

function formatWeaponTierCompact(weapon: SummitWeaponBadge): string {
  return weapon.starforge && weapon.starforge > 0
    ? `L${weapon.level}+${weapon.starforge}★`
    : `Lv${weapon.level}`;
}

/**
 * Responsive 1–6 Weapons Showcase for Hero Spotlights:
 * - 1 weapon: sleek featured signature-weapon pill with full name, Lv/Starforge & evolution badge
 * - 2–3 weapons: crisp single horizontal row of equal-width weapon badges
 * - 4–6 weapons: ultra-crisp 2-row × 2–3 column weapon grid showing every equipped weapon
 */
const WeaponArsenalShowcase: React.FC<WeaponArsenalShowcaseProps> = ({
  weapons,
  accentColor,
  beatKey,
  reduced,
}) => {
  const list = weapons.slice(0, 6);
  const count = list.length;
  const ty = useSharedValue(reduced ? 0 : 12);
  const op = useSharedValue(reduced ? 1 : 0);

  useEffect(() => {
    cancelAnimation(ty);
    cancelAnimation(op);
    if (reduced) {
      ty.value = 0;
      op.value = 1;
      return;
    }
    ty.value = 12;
    op.value = 0;
    ty.value = withDelay(180, withSpring(0, SPRING.lively));
    op.value = withDelay(180, withTiming(1, { duration: MS.quick, easing: EASE.ui, ...STAYS }));
    return () => {
      cancelAnimation(ty);
      cancelAnimation(op);
    };
  }, [beatKey, reduced, ty, op]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [{ translateY: ty.value }],
  }));

  if (count === 0) return null;

  const evoCount = list.filter(w => Boolean(w.evolutionId)).length;
  const headerLabel = count === 1 ? 'SIGNATURE WEAPON' : `ARSENAL · ${count} WEAPONS`;

  const renderSingleWeapon = (w: SummitWeaponBadge) => {
    const evolved = Boolean(w.evolutionId);
    const tint = evolved ? (w.evolutionAccent ?? COLORS.actionYellow) : accentColor;
    return (
      <View
        testID="summit-reel-weapon-0"
        style={[
          st.weaponSoloPill,
          evolved && {
            borderColor: tint,
            backgroundColor: 'rgba(245, 184, 0, 0.14)',
          },
        ]}
      >
        <View style={[st.weaponSoloIconBox, { borderColor: tint }]}>
          <Icon name={w.evolutionIcon ?? w.icon} size={18} color={tint} noShadow />
        </View>
        <View style={st.weaponSoloInfo}>
          <Text style={st.weaponSoloName} numberOfLines={1}>
            {w.name}
          </Text>
          {w.evolutionName ? (
            <Text style={[st.weaponSoloEvo, { color: tint }]} numberOfLines={1}>
              ✦ {w.evolutionName}
            </Text>
          ) : null}
        </View>
        <View style={[st.weaponLvPill, evolved && { backgroundColor: tint, borderColor: INK }]}>
          <Text
            style={[st.weaponLvText, evolved && st.weaponLvTextEvolved]}
            numberOfLines={1}
          >
            {formatWeaponTier(w)}
          </Text>
        </View>
      </View>
    );
  };

  const renderRowWeapon = (w: SummitWeaponBadge, idx: number, compactGrid: boolean) => {
    const evolved = Boolean(w.evolutionId);
    const tint = evolved ? (w.evolutionAccent ?? COLORS.actionYellow) : '#E2E8F0';
    return (
      <View
        key={`${w.id}-${idx}`}
        testID={`summit-reel-weapon-${idx}`}
        style={[
          compactGrid ? st.weaponGridCell : st.weaponRowCard,
          evolved && {
            borderColor: tint,
            backgroundColor: 'rgba(245, 184, 0, 0.12)',
          },
        ]}
      >
        {evolved && <View style={[st.weaponEvoTopGlow, { backgroundColor: tint }]} />}
        <View style={st.weaponCellTop}>
          <Icon name={w.evolutionIcon ?? w.icon} size={compactGrid ? 13 : 15} color={tint} noShadow />
          <View
            style={[
              st.weaponMiniLvPill,
              evolved && { backgroundColor: tint },
            ]}
          >
            <Text
              style={[
                st.weaponMiniLvText,
                evolved && st.weaponMiniLvTextEvolved,
              ]}
              numberOfLines={1}
            >
              {compactGrid ? formatWeaponTierCompact(w) : formatWeaponTier(w)}
            </Text>
          </View>
        </View>
        <Text
          style={compactGrid ? st.weaponGridName : st.weaponRowName}
          numberOfLines={1}
        >
          {w.name}
        </Text>
        {!compactGrid && w.evolutionName ? (
          <Text style={[st.weaponRowEvo, { color: tint }]} numberOfLines={1}>
            ✦ {w.evolutionName}
          </Text>
        ) : null}
      </View>
    );
  };

  const splitIndex = count === 4 ? 2 : 3;
  const topRow = count >= 4 ? list.slice(0, splitIndex) : list;
  const bottomRow = count >= 4 ? list.slice(splitIndex) : [];

  return (
    <Animated.View style={[st.weaponShowcase, animStyle]} testID="summit-reel-weapons">
      <View style={st.weaponShowcaseHeader}>
        <Text style={st.weaponShowcaseLabel} numberOfLines={1}>
          {headerLabel}
        </Text>
        {evoCount > 0 && (
          <Text style={st.weaponEvoCountText} numberOfLines={1}>
            ✦ {evoCount} EVOLVED
          </Text>
        )}
      </View>

      {count === 1 ? (
        renderSingleWeapon(list[0])
      ) : count <= 3 ? (
        <View style={st.weaponStripRow}>
          {list.map((w, idx) => renderRowWeapon(w, idx, false))}
        </View>
      ) : (
        <View style={st.weaponGridWrap}>
          <View style={st.weaponStripRow}>
            {topRow.map((w, idx) => renderRowWeapon(w, idx, true))}
          </View>
          <View style={st.weaponStripRow}>
            {bottomRow.map((w, idx) => renderRowWeapon(w, splitIndex + idx, true))}
          </View>
        </View>
      )}
    </Animated.View>
  );
};

interface KineticTitleSlamProps {
  title: string;
  badgeIcon: SummitCrewMemberRecap['titleBadgeIcon'];
  accentColor: string;
  beatKey: string;
  reduced: boolean;
}

const KineticTitleSlam: React.FC<KineticTitleSlamProps> = ({
  title,
  badgeIcon,
  accentColor,
  beatKey,
  reduced,
}) => {
  const scale = useSharedValue(reduced ? 1 : SCALE.slam);
  const opacity = useSharedValue(reduced ? 1 : 0);
  const rot = useSharedValue(reduced ? -1.2 : -5.0);

  useEffect(() => {
    cancelAnimation(scale);
    cancelAnimation(opacity);
    cancelAnimation(rot);
    if (reduced) {
      scale.value = 1;
      opacity.value = 1;
      rot.value = -1.2;
      return;
    }
    scale.value = SCALE.slam;
    opacity.value = 0;
    rot.value = -5.0;
    scale.value = withDelay(70, withSpring(1, SPRING.lively));
    rot.value = withDelay(70, withSpring(-1.2, SPRING.lively));
    opacity.value = withDelay(70, withTiming(1, { duration: MS.feedback, easing: EASE.enter, ...STAYS }));
    return () => {
      cancelAnimation(scale);
      cancelAnimation(opacity);
      cancelAnimation(rot);
    };
  }, [beatKey, reduced, scale, opacity, rot]);

  const slamStyle = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ scale: scale.value }, { rotate: `${rot.value}deg` }],
  }));

  return (
    <Animated.View style={[st.titleSlamSticker, { backgroundColor: accentColor }, slamStyle]}>
      <View style={st.titleSlamIconWrap}>
        <Icon name={badgeIcon} size={16} color={INK} />
      </View>
      <Text style={st.titleSlamText} numberOfLines={1}>
        {title}
      </Text>
    </Animated.View>
  );
};

interface AnticipationRigBounceProps {
  beatKey: string;
  reduced: boolean;
  children: React.ReactNode;
}

/** Disney anticipation crouch -> energetic upward hop -> playful settle wrapper for hero Mashimaro rigs. */
const AnticipationRigBounce: React.FC<AnticipationRigBounceProps> = ({
  beatKey,
  reduced,
  children,
}) => {
  const scaleX = useSharedValue(1);
  const scaleY = useSharedValue(1);
  const translateY = useSharedValue(0);

  useEffect(() => {
    cancelAnimation(scaleX);
    cancelAnimation(scaleY);
    cancelAnimation(translateY);
    if (reduced) {
      scaleX.value = 1;
      scaleY.value = 1;
      translateY.value = 0;
      return;
    }
    scaleX.value = withSequence(
      withTiming(1.1, { duration: 70, easing: EASE.exitSoft }),
      withTiming(0.92, { duration: 120, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    scaleY.value = withSequence(
      withTiming(0.9, { duration: 70, easing: EASE.exitSoft }),
      withTiming(1.09, { duration: 120, easing: EASE.enter }),
      withSpring(1, SPRING.playful),
    );
    translateY.value = withSequence(
      withTiming(6, { duration: 70, easing: EASE.exitSoft }),
      withTiming(-12, { duration: 120, easing: EASE.enter }),
      withSpring(0, SPRING.playful),
    );
    return () => {
      cancelAnimation(scaleX);
      cancelAnimation(scaleY);
      cancelAnimation(translateY);
    };
  }, [beatKey, reduced, scaleX, scaleY, translateY]);

  const bounceStyle = useAnimatedStyle(() => ({
    transform: [
      { translateY: translateY.value },
      { scaleX: scaleX.value },
      { scaleY: scaleY.value },
    ],
  }));

  return <Animated.View style={bounceStyle}>{children}</Animated.View>;
};

const STARBURST_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

interface GoldenStarburstProps {
  active: boolean;
  appActive: boolean;
  reduced: boolean;
}

const GoldenStarburst: React.FC<GoldenStarburstProps> = ({ active, appActive, reduced }) => {
  const spin = useSharedValue(0);
  const bloom = useSharedValue(reduced ? 1 : 0.35);

  useEffect(() => {
    cancelAnimation(spin);
    cancelAnimation(bloom);
    if (!active) {
      bloom.value = 0;
      return;
    }
    if (reduced) {
      bloom.value = 1;
      spin.value = 0;
      return;
    }
    bloom.value = 0.35;
    bloom.value = withSpring(1, SPRING.playful);
    if (!appActive) {
      return () => {
        cancelAnimation(spin);
        cancelAnimation(bloom);
      };
    }
    spin.value = 0;
    spin.value = withRepeat(withTiming(360, { duration: 18000, easing: EASE.linear }), -1, false);
    return () => {
      cancelAnimation(spin);
      cancelAnimation(bloom);
    };
  }, [active, appActive, reduced, spin, bloom]);

  const burstStyle = useAnimatedStyle(() => ({
    opacity: bloom.value * 0.65,
    transform: [{ scale: bloom.value }, { rotate: `${spin.value}deg` }],
  }));

  return (
    <Animated.View pointerEvents="none" style={[st.starburstWrap, burstStyle]}>
      <Svg width={290} height={290} viewBox="-145 -145 290 290">
        {STARBURST_RAYS.map(deg => (
          <G key={deg} rotation={deg}>
            <Polygon points="0,0 -13,-140 13,-140" fill="#FFE033" fillOpacity={0.18} />
          </G>
        ))}
        <Circle cx={0} cy={0} r={86} fill="#F5B800" fillOpacity={0.18} />
        <Circle cx={0} cy={0} r={54} fill="#FFE033" fillOpacity={0.22} />
      </Svg>
    </Animated.View>
  );
};

interface LiveSoundtrackPillProps {
  instrumentCount: number;
  accentColor: string;
  playing: boolean;
  appActive: boolean;
  reduced: boolean;
}

/** Crisp GPU-only animated stage badge indicating live weapon-driven soundtrack voices. */
const LiveSoundtrackPill: React.FC<LiveSoundtrackPillProps> = ({
  instrumentCount,
  accentColor,
  playing,
  appActive,
  reduced,
}) => {
  const pulse = useSharedValue(1);
  const glow = useSharedValue(0.92);

  useEffect(() => {
    cancelAnimation(pulse);
    cancelAnimation(glow);
    if (!playing || !appActive || reduced) {
      pulse.value = 1;
      glow.value = playing ? 0.92 : 0.68;
      return;
    }
    pulse.value = 1;
    glow.value = 0.82;
    pulse.value = withRepeat(
      withSequence(
        withTiming(1.16, { duration: 420, easing: EASE.ui }),
        withTiming(0.94, { duration: 420, easing: EASE.ui }),
      ),
      -1,
      false,
    );
    glow.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 420, easing: EASE.ui }),
        withTiming(0.76, { duration: 420, easing: EASE.ui }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(pulse);
      cancelAnimation(glow);
    };
  }, [playing, appActive, reduced, pulse, glow]);

  const iconStyle = useAnimatedStyle(() => ({
    opacity: glow.value,
    transform: [{ scale: pulse.value }],
  }));

  const count = Math.max(0, Math.min(6, instrumentCount));
  const label =
    count <= 0
      ? '♫ SOUNDTRACK LIVE'
      : count === 1
        ? '♫ 1 INSTRUMENT LIVE'
        : `♫ ${count} INSTRUMENTS LIVE`;

  return (
    <View
      testID="summit-reel-soundtrack-pill"
      pointerEvents="none"
      style={[
        st.soundtrackPill,
        { borderColor: accentColor },
        !playing && st.soundtrackPillPaused,
      ]}
    >
      <Animated.View style={[st.soundtrackIconWrap, iconStyle]}>
        <Icon name="skoll/sound-waves" size={11} color={COLORS.actionYellow} noShadow />
      </Animated.View>
      <Text style={st.soundtrackPillText} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
};

// ---------------------------------------------------------------------------
// Main Component: SummitHighlightReelModal
// ---------------------------------------------------------------------------

export function SummitHighlightReelModal({
  visible,
  recap,
  onClose,
  onOpenGroupPhoto,
}: SummitHighlightReelModalProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible);

  const beats = useMemo(() => buildSummitReelBeats(recap), [recap]);
  const finaleBeatIndex = useMemo(() => beats.findIndex(b => b.kind === 'finale'), [beats]);
  const spotlightTotal = useMemo(
    () => beats.filter(b => b.kind === 'member_spotlight').length,
    [beats],
  );
  const ensembleSoundtrackWeapons = useMemo(
    () => toSoundtrackWeapons(recap.ensembleWeapons),
    [recap.ensembleWeapons],
  );

  const [beatIndex, setBeatIndex] = useState(0);
  const [direction, setDirection] = useState<1 | -1>(1);
  const [playing, setPlaying] = useState(true);
  const [soundMuted, setSoundMuted] = useState(false);
  const [playbackEpoch, setPlaybackEpoch] = useState(0);
  const [emoteNonce, setEmoteNonce] = useState(1);
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const [sharingPng, setSharingPng] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingFrames, setRecordingFrames] = useState(0);
  const [prevAccent, setPrevAccent] = useState<string>(beats[0]?.accentColor ?? '#F5B800');
  const [capability, setCapability] = useState<VideoCaptureCapability>(() => ({
    canRecordVideo: isOnDeviceVideoCaptureSupported(),
    canCaptureDomPng: Platform.OS === 'web',
    mimeType: null,
  }));

  const stageRef = useRef<View | null>(null);
  const recorderRef = useRef<LiveElementRecordingHandle | null>(null);
  const recordingRef = useRef(false);
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAccentRef = useRef<string>(beats[0]?.accentColor ?? '#F5B800');
  const soundtrackRef = useRef<ReelSoundtrackSession | null>(null);
  const lastSoundtrackPausedRef = useRef<boolean | null>(null);
  const prevVisibleRef = useRef(false);
  const skipStaleBeatSyncRef = useRef(false);
  const latestFlagsRef = useRef({ playing, appActive, soundMuted, beatIndex });

  // Shared values for kinetic broadcast transitions
  const wipeProgress = useSharedValue(1);
  const slideX = useSharedValue(0);
  const slideOp = useSharedValue(1);
  const parallaxX = useSharedValue(0);
  const accentMorph = useSharedValue(1);
  const coldHeadlineScale = useSharedValue(1);

  const activeBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))] ?? beats[0];
  const soundtrackPaused = !playing || !appActive || soundMuted;

  // Keep latest playback/mute/visibility flags readable inside beat-sync & handlers without extra deps
  useEffect(() => {
    latestFlagsRef.current = { playing, appActive, soundMuted, beatIndex };
  });

  // Probe browser video capture capability once when modal opens on web
  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    let alive = true;
    void getVideoCaptureCapability().then(cap => {
      if (alive) setCapability(cap);
    });
    return () => {
      alive = false;
    };
  }, [visible]);

  const clearScheduledTimers = useCallback(() => {
    if (beatTimerRef.current !== null) {
      clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (finalizeTimerRef.current !== null) {
      clearTimeout(finalizeTimerRef.current);
      finalizeTimerRef.current = null;
    }
  }, []);

  const stopActiveRecorder = useCallback((cancelOnly: boolean) => {
    const handle = recorderRef.current;
    recorderRef.current = null;
    recordingRef.current = false;
    setRecording(false);
    if (!handle) return null;
    if (cancelOnly) {
      handle.cancel();
      return null;
    }
    return handle.stopAndExport();
  }, []);

  const disposeSoundtrack = useCallback(() => {
    const session = soundtrackRef.current;
    soundtrackRef.current = null;
    lastSoundtrackPausedRef.current = null;
    session?.dispose();
  }, []);

  // Reset state whenever modal opens or recap switches
  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (!visible) {
      clearScheduledTimers();
      stopActiveRecorder(true);
      skipStaleBeatSyncRef.current = false;
      return;
    }
    const {
      beatIndex: curBeat,
      playing: curPlaying,
      soundMuted: curMuted,
    } = latestFlagsRef.current;
    if ((!wasVisible && (curBeat !== 0 || !curPlaying || curMuted)) || (wasVisible && curBeat !== 0)) {
      skipStaleBeatSyncRef.current = true;
    }
    setBeatIndex(0);
    setDirection(1);
    setPlaying(true);
    setSoundMuted(false);
    setEmoteNonce(n => n + 1);
    setStatusNote(null);
    setRecordingFrames(0);
    const firstAccent = beats[0]?.accentColor ?? '#F5B800';
    setPrevAccent(firstAccent);
    lastAccentRef.current = firstAccent;
  }, [visible, recap, beats, clearScheduledTimers, stopActiveRecorder]);

  // Live weapon-driven soundtrack session lifecycle (create on open, dispose cleanly on close/unmount)
  useEffect(() => {
    if (!visible) {
      disposeSoundtrack();
      return;
    }
    if (!soundtrackRef.current) {
      soundtrackRef.current = createReelSoundtrackSession();
    }
    return () => {
      disposeSoundtrack();
    };
  }, [visible, disposeSoundtrack]);

  // Cleanup animations & timers on unmount
  useEffect(() => {
    return () => {
      clearScheduledTimers();
      stopActiveRecorder(true);
      cancelAnimation(wipeProgress);
      cancelAnimation(slideX);
      cancelAnimation(slideOp);
      cancelAnimation(parallaxX);
      cancelAnimation(accentMorph);
      cancelAnimation(coldHeadlineScale);
    };
  }, [
    clearScheduledTimers,
    stopActiveRecorder,
    wipeProgress,
    slideX,
    slideOp,
    parallaxX,
    accentMorph,
    coldHeadlineScale,
  ]);

  // Beat transition choreography + backdrop accent morph
  useEffect(() => {
    if (!visible || !activeBeat) return;

    // 1. Backdrop GPU accent color crossfade
    const incomingAccent = activeBeat.accentColor;
    if (incomingAccent !== lastAccentRef.current) {
      setPrevAccent(lastAccentRef.current);
      lastAccentRef.current = incomingAccent;
    }
    cancelAnimation(accentMorph);
    if (reduced) {
      accentMorph.value = 1;
    } else {
      accentMorph.value = 0;
      accentMorph.value = withTiming(1, { duration: MS.panel, easing: EASE.enter, ...STAYS });
    }

    // 2. Diagonal whip-wipe slash bar + horizontal camera slide / parallax push
    cancelAnimation(wipeProgress);
    cancelAnimation(slideX);
    cancelAnimation(slideOp);
    cancelAnimation(parallaxX);
    cancelAnimation(coldHeadlineScale);

    if (reduced) {
      wipeProgress.value = 1;
      slideX.value = 0;
      slideOp.value = 1;
      parallaxX.value = 0;
      coldHeadlineScale.value = 1;
    } else {
      wipeProgress.value = 0;
      wipeProgress.value = withTiming(1, { duration: MS.move, easing: EASE.enter });

      slideX.value = direction * 46;
      slideX.value = withSpring(0, SPRING.settle);

      parallaxX.value = direction * 22;
      parallaxX.value = withSpring(0, SPRING.heavy);

      slideOp.value = 0.08;
      slideOp.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });

      if (activeBeat.kind === 'cold_open') {
        coldHeadlineScale.value = 1.24;
        coldHeadlineScale.value = withSpring(1, SPRING.lively);
      } else {
        coldHeadlineScale.value = 1;
      }
    }

    // 3. Re-warm video capture raster cache if recording
    if (recordingRef.current) {
      recorderRef.current?.refreshAssets();
      setStatusNote(`Recording ${beatIndex + 1}/${beats.length} · ${activeBeat.label}…`);
    }
  }, [
    visible,
    beatIndex,
    playbackEpoch,
    activeBeat,
    beats.length,
    direction,
    reduced,
    accentMorph,
    wipeProgress,
    slideX,
    slideOp,
    parallaxX,
    coldHeadlineScale,
  ]);

  // Sync live weapon-driven celebration soundtrack whenever active beat or replay epoch changes
  useEffect(() => {
    if (!visible || !activeBeat) return;
    if (skipStaleBeatSyncRef.current) {
      skipStaleBeatSyncRef.current = false;
      return;
    }
    const session = soundtrackRef.current;
    if (!session) return;

    const {
      playing: isPlaying,
      appActive: isAppActive,
      soundMuted: isMuted,
    } = latestFlagsRef.current;
    const isPaused = !isPlaying || !isAppActive || isMuted;
    const beatInput = buildBeatSoundtrackInput(
      activeBeat,
      recap,
      ensembleSoundtrackWeapons,
      spotlightTotal,
      isPaused,
    );
    lastSoundtrackPausedRef.current = isPaused;
    session.syncBeat(beatInput, { triggerStings: !isMuted });

    // Light non-halting UI whip-swoosh on opening & spotlight sweeps (never sfx('victory')!)
    if (isAppActive && !isMuted && activeBeat.kind !== 'finale') {
      safeSfx('whoosh');
    }
  }, [
    visible,
    beatIndex,
    playbackEpoch,
    activeBeat,
    recap,
    ensembleSoundtrackWeapons,
    spotlightTotal,
  ]);

  // Sync pause, app backgrounding, and in-reel sound mute without interrupting visual playback
  useEffect(() => {
    if (!visible) {
      lastSoundtrackPausedRef.current = null;
      return;
    }
    const session = soundtrackRef.current;
    if (!session || lastSoundtrackPausedRef.current === null) return;

    if (lastSoundtrackPausedRef.current !== soundtrackPaused) {
      lastSoundtrackPausedRef.current = soundtrackPaused;
      session.setPaused(soundtrackPaused);
    }
    if (soundMuted) {
      safeBandHalt();
    }
  }, [visible, soundtrackPaused, soundMuted]);

  // Auto-advance timer (pauses cleanly when paused, backgrounded, or at Finale)
  useEffect(() => {
    if (beatTimerRef.current !== null) {
      clearTimeout(beatTimerRef.current);
      beatTimerRef.current = null;
    }
    if (!visible || !playing || !appActive || !activeBeat) return;

    if (activeBeat.kind === 'finale') {
      if (recordingRef.current && finalizeTimerRef.current === null) {
        setStatusNote('Capturing Finale squad shot…');
        finalizeTimerRef.current = setTimeout(() => {
          finalizeTimerRef.current = null;
          void (async () => {
            const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
            const fileBaseName = `nshapes-summit-reel-${safeSeed}`;
            setStatusNote('Finalizing highlight video…');
            const exportRes = await stopActiveRecorder(false);
            if (!exportRes) return;
            if (exportRes.ok && exportRes.blob && exportRes.mimeType) {
              const delivered = await deliverVideoBlob(
                exportRes.blob,
                exportRes.mimeType,
                fileBaseName,
                exportRes.framesCaptured ?? 0,
              );
              setStatusNote(delivered.message);
            } else {
              setStatusNote(exportRes.message);
            }
          })();
        }, FINALE_RECORD_HOLD_MS);
      }
      return;
    }

    const delayMs = Math.max(800, activeBeat.durationMs);
    beatTimerRef.current = setTimeout(() => {
      beatTimerRef.current = null;
      setDirection(1);
      setBeatIndex(prev => Math.min(beats.length - 1, prev + 1));
      setEmoteNonce(n => n + 1);
    }, delayMs);

    return () => {
      if (beatTimerRef.current !== null) {
        clearTimeout(beatTimerRef.current);
        beatTimerRef.current = null;
      }
    };
  }, [
    visible,
    playing,
    playbackEpoch,
    appActive,
    activeBeat,
    beats.length,
    recap.seed,
    stopActiveRecorder,
  ]);

  // Navigation handlers
  const goToBeat = useCallback(
    (targetIdx: number) => {
      if (recordingRef.current) return;
      const clamped = Math.max(0, Math.min(beats.length - 1, targetIdx));
      setDirection(clamped >= beatIndex ? 1 : -1);
      setBeatIndex(clamped);
      setEmoteNonce(n => n + 1);
      if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    },
    [beats.length, beatIndex],
  );

  const handlePrev = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex <= 0) {
      setDirection(-1);
      setBeatIndex(0);
      setEmoteNonce(n => n + 1);
      if (!latestFlagsRef.current.soundMuted) safeSfx('click');
      return;
    }
    setDirection(-1);
    setBeatIndex(prev => Math.max(0, prev - 1));
    setEmoteNonce(n => n + 1);
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
  }, [beatIndex]);

  const handleNext = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex >= beats.length - 1) {
      setDirection(1);
      setBeatIndex(0);
      setPlaying(true);
      setPlaybackEpoch(e => e + 1);
      setEmoteNonce(n => n + 1);
      if (!latestFlagsRef.current.soundMuted) safeSfx('click');
      return;
    }
    setDirection(1);
    setBeatIndex(prev => Math.min(beats.length - 1, prev + 1));
    setEmoteNonce(n => n + 1);
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
  }, [beatIndex, beats.length]);

  const handleTogglePlay = useCallback(() => {
    if (recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    if (beatIndex >= beats.length - 1) {
      setDirection(1);
      setBeatIndex(0);
      setPlaying(true);
      setPlaybackEpoch(e => e + 1);
      setEmoteNonce(n => n + 1);
      return;
    }
    setPlaying(p => !p);
  }, [beatIndex, beats.length]);

  const handleToggleSoundMute = useCallback(() => {
    setSoundMuted(prev => {
      const next = !prev;
      if (!next) {
        safeSfx('click');
      }
      return next;
    });
  }, []);

  const handleReplay = useCallback(() => {
    if (recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    setDirection(1);
    setBeatIndex(0);
    setPlaying(true);
    setPlaybackEpoch(e => e + 1);
    setEmoteNonce(n => n + 1);
  }, []);

  const handleClose = useCallback(() => {
    if (!latestFlagsRef.current.soundMuted) safeSfx('back');
    clearScheduledTimers();
    stopActiveRecorder(true);
    disposeSoundtrack();
    onClose();
  }, [clearScheduledTimers, stopActiveRecorder, disposeSoundtrack, onClose]);

  const handleOpenPhoto = useCallback(() => {
    if (!latestFlagsRef.current.soundMuted) safeSfx('confirm');
    clearScheduledTimers();
    stopActiveRecorder(true);
    disposeSoundtrack();
    onOpenGroupPhoto?.();
  }, [clearScheduledTimers, stopActiveRecorder, disposeSoundtrack, onOpenGroupPhoto]);

  // Share Card PNG (1080×1920 crisp portrait capture of active stage)
  const handleShareCard = useCallback(async () => {
    if (sharingPng || recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    const stageEl = stageRef.current as unknown as HTMLElement | null;
    if (!stageEl) {
      setStatusNote('Stage is still loading — try again in a moment.');
      return;
    }
    setSharingPng(true);
    setStatusNote('Capturing 9:16 Share Card…');
    try {
      const blob = await captureElementPngBlob(stageEl, 1080, 1920);
      if (!blob) {
        setStatusNote('PNG capture unavailable on this browser.');
        return;
      }
      const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
      const crewSummary = recap.crew.map(m => `${m.playerName} (${m.title})`).join(' · ');
      const outcome = await shareImageBlob(blob, {
        title: `NShapes Starfall Summit · ${recap.headline}`,
        text: `${recap.headline} · ${recap.crewTagline} · ${crewSummary} (Ascent ${recap.ascent})`,
        fileName: `nshapes-summit-card-${safeSeed}.png`,
      });
      setStatusNote(outcome.message);
    } catch {
      setStatusNote('Could not share highlight card right now.');
    } finally {
      setSharingPng(false);
    }
  }, [sharingPng, recap]);

  // Save Video (live DOM + Web Audio recording from Beat 0 through Finale)
  const handleSaveVideo = useCallback(async () => {
    if (recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    // Unlock & prime Web Audio synchronously in the click gesture BEFORE any await
    // and BEFORE startLiveElementVideoRecording taps chip.tapAudioStream().
    soundtrackRef.current?.prepareForVideoCapture();
    if (Platform.OS !== 'web') {
      setStatusNote('Video export is supported on Chrome & Edge Web — try Share Card PNG!');
      return;
    }
    const cap = await getVideoCaptureCapability();
    setCapability(cap);
    if (!cap.canRecordVideo) {
      setStatusNote(
        cap.reason ?? 'Video export unavailable on this browser — try Share Card PNG!',
      );
      return;
    }
    const domEl = stageRef.current as unknown as HTMLElement | null;
    if (!domEl) {
      setStatusNote('Stage unavailable for video capture.');
      return;
    }

    clearScheduledTimers();
    const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
    let lastFrameUiAt = 0;
    const handle = startLiveElementVideoRecording({
      element: domEl,
      fileBaseName: `nshapes-summit-reel-${safeSeed}`,
      width: 720,
      height: 1280,
      fps: 30,
      skipDelivery: true,
      onFrame: count => {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (count <= 1 || now - lastFrameUiAt >= 450) {
          lastFrameUiAt = now;
          setRecordingFrames(count);
        }
      },
    });

    if (!handle) {
      setStatusNote('Video recorder unavailable on this browser — try Share Card PNG!');
      return;
    }

    recorderRef.current = handle;
    recordingRef.current = true;
    setRecording(true);
    setRecordingFrames(0);
    setDirection(1);
    setBeatIndex(0);
    setPlaying(true);
    setPlaybackEpoch(e => e + 1);
    setEmoteNonce(n => n + 1);
    setStatusNote(`Recording 1/${beats.length} · ${beats[0]?.label ?? 'REEL'}…`);
  }, [beats, clearScheduledTimers, recap.seed]);

  // Responsive 9:16 stage scaling (fits 375×667 mobile AND desktop web without clipping!)
  const chromeHeight = 204;
  const availW = Math.max(220, winW - Math.max(insets.left, insets.right) * 2 - 24);
  const availH = Math.max(300, winH - insets.top - insets.bottom - chromeHeight);
  const stageScale = Math.min(1, availW / STAGE_W, availH / STAGE_H);
  const scaledW = Math.round(STAGE_W * stageScale);
  const scaledH = Math.round(STAGE_H * stageScale);

  const segGap = 4;
  const segTotalW = STAGE_W - 28;
  const segWidth = Math.max(
    18,
    Math.floor((segTotalW - segGap * Math.max(0, beats.length - 1)) / Math.max(1, beats.length)),
  );

  // Animated styles (strictly GPU transform + opacity only)
  const prevGlowStyle = useAnimatedStyle(() => ({
    opacity: (1 - accentMorph.value) * 0.42,
  }));

  const nextGlowStyle = useAnimatedStyle(() => ({
    opacity: accentMorph.value * 0.42,
  }));

  const wipeSlashStyle = useAnimatedStyle(() => {
    const travel = direction === 1 ? -460 + wipeProgress.value * 920 : 460 - wipeProgress.value * 920;
    const vis = wipeProgress.value > 0.01 && wipeProgress.value < 0.99 ? 0.92 : 0;
    return {
      opacity: vis,
      transform: [{ translateX: travel }, { rotate: '-14deg' }],
    };
  });

  const sceneSlideStyle = useAnimatedStyle(() => ({
    opacity: slideOp.value,
    transform: [{ translateX: slideX.value }],
  }));

  const parallaxStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: parallaxX.value }],
  }));

  const coldHeadlineStyle = useAnimatedStyle(() => ({
    transform: [{ scale: coldHeadlineScale.value }, { rotate: '-1.2deg' }],
  }));

  if (!rendered) return null;

  const activeBeatKey = `${activeBeat?.id ?? 'beat'}-${beatIndex}`;
  const displayCrew = recap.crew.slice(0, COOP_MAX_PLAYERS);
  const isLargeCrew = displayCrew.length >= 5;
  const crewRows =
    displayCrew.length <= 4
      ? [displayCrew]
      : [
          displayCrew.slice(0, Math.ceil(displayCrew.length / 2)),
          displayCrew.slice(Math.ceil(displayCrew.length / 2)),
        ];
  const activeInstrumentCount =
    activeBeat.kind === 'member_spotlight' || activeBeat.kind === 'greatest_hit_spotlight'
      ? countUniqueSoundtrackWeapons(
          toSoundtrackWeapons(activeBeat.member?.weapons),
          ensembleSoundtrackWeapons,
        )
      : countUniqueSoundtrackWeapons(ensembleSoundtrackWeapons, ensembleSoundtrackWeapons);
  const coldRigSize =
    displayCrew.length <= 1
      ? 112
      : displayCrew.length === 2
        ? 86
        : displayCrew.length === 3
          ? 72
          : displayCrew.length === 4
            ? 60
            : displayCrew.length <= 6
              ? 48
              : 40;
  const finaleRigSize =
    displayCrew.length <= 1
      ? 118
      : displayCrew.length === 2
        ? 90
        : displayCrew.length === 3
          ? 74
          : displayCrew.length === 4
            ? 62
            : displayCrew.length <= 6
              ? 44
              : 38;

  return (
    <MotionModal
      visible={rendered}
      interactive={!closing}
      transparent
      onRequestClose={handleClose}
      testID="summit-highlight-reel-modal"
    >
      <View
        style={[
          st.backdrop,
          {
            paddingTop: insets.top + 6,
            paddingBottom: insets.bottom + 8,
            paddingLeft: Math.max(8, insets.left),
            paddingRight: Math.max(8, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'auto'}
      >
        <Animated.View
          pointerEvents="none"
          style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]}
        />

        <Animated.View style={[st.modalShell, panelStyle]}>
          {/* Top Modal Header */}
          <View style={st.topHeader}>
            <View style={st.topHeaderLeft}>
              <View style={st.liveDotBadge}>
                <Icon
                  name={recording ? 'delapouite/sparkles' : 'delapouite/theater'}
                  size={14}
                  color={INK}
                />
              </View>
              <Text style={st.topHeaderTitle} numberOfLines={1}>
                {recording
                  ? `RECORDING REEL (${recordingFrames}f)`
                  : recap.isCoop
                    ? 'SUMMIT CREW HIGHLIGHT REEL'
                    : 'SUMMIT HIGHLIGHT REEL'}
              </Text>
            </View>
            <View style={st.topHeaderActions}>
              <TouchableOpacity
                testID="summit-reel-sound-toggle"
                onPress={handleToggleSoundMute}
                style={[st.soundBtn, soundMuted && st.soundBtnMuted]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel={
                  soundMuted ? 'Unmute highlight reel music' : 'Mute highlight reel music'
                }
                accessibilityState={{ selected: !soundMuted }}
              >
                <Icon
                  name="delapouite/sound-on"
                  size={14}
                  color={soundMuted ? '#94A3B8' : INK}
                  noShadow
                />
                {soundMuted && <View pointerEvents="none" style={st.soundMuteSlash} />}
              </TouchableOpacity>
              <TouchableOpacity
                testID="summit-reel-close"
                onPress={handleClose}
                style={st.closeBtn}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Close highlight reel"
              >
                <Icon name="lorc/cross-mark" size={14} color={INK} />
              </TouchableOpacity>
            </View>
          </View>

          <Animated.View style={[st.bodyCenter, contentStyle]}>
            {/* Responsive 9:16 Portrait Broadcast Stage */}
            <View style={[st.stageViewport, { width: scaledW, height: scaledH }]}>
              <View
                style={[
                  st.stageScaleHost,
                  {
                    transform: [{ scale: stageScale }],
                  },
                ]}
              >
                <View
                  ref={stageRef}
                  collapsable={false}
                  testID="summit-reel-stage"
                  style={st.stageCanvas}
                >
                  {/* Continuous GPU Accent Color-Morph Glows */}
                  <Animated.View
                    pointerEvents="none"
                    style={[st.accentGlowTop, { backgroundColor: prevAccent }, prevGlowStyle]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.accentGlowTop,
                      { backgroundColor: activeBeat.accentColor },
                      nextGlowStyle,
                    ]}
                  />
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.accentGlowBottom,
                      { backgroundColor: activeBeat.accentColor },
                      nextGlowStyle,
                    ]}
                  />

                  {/* Parallax Broadcast Grid & Anidoodle Architectural Frame */}
                  <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, parallaxStyle]}>
                    <Svg width={STAGE_W} height={STAGE_H} viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}>
                      <Line x1={0} y1={116} x2={STAGE_W} y2={116} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={0} y1={520} x2={STAGE_W} y2={520} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={-30} y1={430} x2={390} y2={210} stroke={activeBeat.accentColor} strokeOpacity={0.14} strokeWidth={2} />
                      <Line x1={-30} y1={448} x2={390} y2={228} stroke="#FFDE00" strokeOpacity={0.08} strokeWidth={1.5} />
                      <Rect
                        x={10}
                        y={10}
                        width={STAGE_W - 20}
                        height={STAGE_H - 20}
                        rx={18}
                        fill="none"
                        stroke="#FFFFFF"
                        strokeOpacity={0.12}
                        strokeWidth={1.5}
                      />
                    </Svg>
                  </Animated.View>

                  {/* Top Instagram-Stories Segmented Progress Bars */}
                  <View style={st.storiesBar} testID="summit-reel-progress-bar">
                    {beats.map((b, idx) => (
                      <StorySegment
                        key={b.id}
                        index={idx}
                        total={beats.length}
                        activeIndex={beatIndex}
                        epoch={playbackEpoch}
                        durationMs={b.durationMs}
                        playing={playing}
                        appActive={appActive}
                        reduced={reduced}
                        segWidth={segWidth}
                        onSelect={goToBeat}
                      />
                    ))}
                  </View>

                  {/* Broadcast Bug Header */}
                  <View style={st.stageTopBug}>
                    <View style={[st.actPill, { borderColor: activeBeat.accentColor }]}>
                      <Text style={st.actPillText} numberOfLines={1}>
                        ACT 0{activeBeat.actNumber} · {activeBeat.label}
                      </Text>
                    </View>
                    {!soundMuted ? (
                      <LiveSoundtrackPill
                        instrumentCount={activeInstrumentCount}
                        accentColor={activeBeat.accentColor}
                        playing={playing}
                        appActive={appActive}
                        reduced={reduced}
                      />
                    ) : (
                      <Text style={st.seedBugText} numberOfLines={1}>
                        A{recap.ascent} · {recap.seed}
                      </Text>
                    )}
                  </View>

                  {/* Tap-Left / Tap-Right Story Scrubbing Zones */}
                  <View style={st.tapZonesOverlay} pointerEvents="box-none">
                    <Pressable
                      testID="summit-reel-tap-prev"
                      onPress={handlePrev}
                      style={st.tapZoneLeft}
                      accessibilityRole="button"
                      accessibilityLabel="Previous highlight beat"
                    />
                    <Pressable
                      testID="summit-reel-tap-next"
                      onPress={handleNext}
                      style={st.tapZoneRight}
                      accessibilityRole="button"
                      accessibilityLabel="Next highlight beat"
                    />
                  </View>

                  {/* Active Scene Content */}
                  <Animated.View style={[st.sceneBody, sceneSlideStyle]} pointerEvents="none">
                    {/* ── ACT 1: COLD OPEN TITLE SLAM ── */}
                    {activeBeat.kind === 'cold_open' && (
                      <View style={st.actCenter} testID="summit-reel-act-cold-open">
                        <View style={st.coldEyebrowRow}>
                          <Icon
                            name={recap.won ? 'delapouite/falling-star' : 'lorc/mountaintop'}
                            size={15}
                            color={COLORS.actionYellow}
                          />
                          <Text style={st.coldEyebrowText} numberOfLines={1}>
                            {recap.isCoop ? 'STARFALL SUMMIT · CREW BROADCAST' : 'STARFALL SUMMIT · SOLO BROADCAST'}
                          </Text>
                        </View>

                        <Animated.View style={[st.coldHeadlinePlate, coldHeadlineStyle]}>
                          <Text style={st.coldHeadlineText}>{recap.headline}</Text>
                        </Animated.View>

                        <Text style={st.coldSubheadline} numberOfLines={2}>
                          {recap.crewTagline}
                        </Text>

                        {/* Equal-Stature Crew Crest (1–8 heroes in 1–2 balanced rows with equipped outfits) */}
                        <View style={st.coldCrestWrap} testID="summit-reel-cold-crest">
                          {displayCrew.length <= 1 && displayCrew[0] ? (
                            <View style={[st.coldCrestRing, { borderColor: activeBeat.accentColor }]}>
                              <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                                <FighterAvatar
                                  character={displayCrew[0].fighter}
                                  size={coldRigSize}
                                  closeup="full"
                                  loadoutOverride={displayCrew[0].wardrobe}
                                  emote={getEmoteById('hero_bow')}
                                  emotePlayId={emoteNonce}
                                  emotion="confident"
                                  animate={!reduced}
                                />
                              </AnticipationRigBounce>
                            </View>
                          ) : (
                            <View style={isLargeCrew ? st.coldCrewGrid : st.coldCrewRowWrap}>
                              {crewRows.map((row, rowIdx) => (
                                <View
                                  key={`cold-row-${rowIdx}`}
                                  style={[st.coldCrewRow, isLargeCrew && st.coldCrewRowCompact]}
                                >
                                  {row.map(member => (
                                    <View
                                      key={member.id}
                                      style={[st.coldCrewMember, isLargeCrew && st.coldCrewMemberCompact]}
                                    >
                                      <View
                                        style={[
                                          st.coldCrewHalo,
                                          isLargeCrew && st.coldCrewHaloCompact,
                                          { borderColor: member.color },
                                        ]}
                                      >
                                        <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                                          <FighterAvatar
                                            character={member.fighter}
                                            size={coldRigSize}
                                            closeup="full"
                                            loadoutOverride={member.wardrobe}
                                            emote={getEmoteById(member.suggestedEmoteId)}
                                            emotePlayId={emoteNonce}
                                            emotion={member.suggestedEmotion}
                                            animate={!reduced}
                                          />
                                        </AnticipationRigBounce>
                                      </View>
                                      <View
                                        style={[
                                          st.crewTeasePill,
                                          isLargeCrew && st.crewTeasePillCompact,
                                        ]}
                                      >
                                        <View style={[st.crewDot, { backgroundColor: member.color }]} />
                                        <Text
                                          style={[
                                            st.crewTeaseName,
                                            isLargeCrew && st.crewTeaseNameCompact,
                                          ]}
                                          numberOfLines={1}
                                        >
                                          {member.playerName}
                                        </Text>
                                      </View>
                                    </View>
                                  ))}
                                </View>
                              ))}
                            </View>
                          )}
                        </View>

                        {/* Run Metadata Strip */}
                        <View style={st.metaBadgeRow}>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>ASCENT</Text>
                            <Text style={st.metaBadgeVal}>A{recap.ascent}</Text>
                          </View>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>FLOORS</Text>
                            <Text style={st.metaBadgeVal}>
                              {recap.floorsCleared}/{recap.totalFloors}
                            </Text>
                          </View>
                          <View style={st.metaBadge}>
                            <Text style={st.metaBadgeLabel}>TIME</Text>
                            <Text style={st.metaBadgeVal}>{recap.totalDurationLabel}</Text>
                          </View>
                        </View>
                      </View>
                    )}

                    {/* ── ACT 2A: HERO SPOTLIGHT (Title + Personalized Compliment + Stats + 1–6 Weapons!) ── */}
                    {activeBeat.kind === 'member_spotlight' && activeBeat.member && (
                      <View style={st.actSpotlight} testID="summit-reel-act-spotlight">
                        <View style={st.spotlightIdentityRow}>
                          <View
                            style={[
                              st.spotlightColorBar,
                              { backgroundColor: activeBeat.member.color },
                            ]}
                          />
                          <View style={st.spotlightNameCol}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>
                              {activeBeat.member.playerName}
                            </Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>
                              {activeBeat.member.fighter}
                              {recap.isCoop ? ` · ${activeBeat.member.damageSharePct}% Crew DMG` : ''}
                            </Text>
                          </View>
                        </View>

                        {/* Animated Mashimaro Rig in Real Equipped Outfit */}
                        <View
                          style={[
                            st.heroRigStage,
                            activeBeat.member.weapons.length >= 4 && st.heroRigStageCompact,
                          ]}
                        >
                          <View
                            style={[
                              st.heroRigHalo,
                              activeBeat.member.weapons.length >= 4 && st.heroRigHaloCompact,
                              { borderColor: activeBeat.member.color },
                            ]}
                          />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar
                              character={activeBeat.member.fighter}
                              size={activeBeat.member.weapons.length >= 4 ? 110 : 126}
                              closeup="full"
                              loadoutOverride={activeBeat.member.wardrobe}
                              emote={getEmoteById(activeBeat.member.suggestedEmoteId)}
                              emotePlayId={emoteNonce}
                              emotion={activeBeat.member.suggestedEmotion}
                              animate={!reduced}
                            />
                          </AnticipationRigBounce>
                        </View>

                        {/* Kinetic Badass Title Slam + Personalized Hype Compliment */}
                        <KineticTitleSlam
                          title={activeBeat.member.title}
                          badgeIcon={activeBeat.member.titleBadgeIcon}
                          accentColor={activeBeat.member.color}
                          beatKey={activeBeatKey}
                          reduced={reduced}
                        />
                        <Text
                          style={st.spotlightCompliment}
                          testID="summit-reel-compliment"
                          numberOfLines={2}
                        >
                          {activeBeat.member.compliment}
                        </Text>

                        {/* Greatest Hit Banner */}
                        <View
                          style={[
                            st.greatestHitCard,
                            { borderLeftColor: activeBeat.member.color },
                          ]}
                        >
                          <View style={st.greatestHitTopRow}>
                            <Text style={st.greatestHitLabel} numberOfLines={1}>
                              {activeBeat.member.greatestHitLabel}
                            </Text>
                            <Text style={st.greatestHitValue} numberOfLines={1}>
                              {activeBeat.member.greatestHitValue}
                            </Text>
                          </View>
                          <Text style={st.greatestHitDetail} numberOfLines={1}>
                            {activeBeat.member.greatestHitDetail}
                          </Text>
                        </View>

                        {/* 3 Crisp Stat Bento Chips */}
                        <View style={st.bentoRow}>
                          {activeBeat.member.keyStats.slice(0, 3).map((stat, idx) => (
                            <BentoStatChip
                              key={`${stat.label}-${idx}`}
                              label={stat.label}
                              value={stat.value}
                              accent={stat.accent ?? activeBeat.member?.color}
                              index={idx}
                              total={Math.min(3, activeBeat.member?.keyStats.length ?? 3)}
                              beatKey={activeBeatKey}
                              reduced={reduced}
                            />
                          ))}
                        </View>

                        {/* Responsive 1–6 Weapons Arsenal Showcase */}
                        <WeaponArsenalShowcase
                          weapons={activeBeat.member.weapons}
                          accentColor={activeBeat.member.color}
                          beatKey={activeBeatKey}
                          reduced={reduced}
                        />
                      </View>
                    )}

                    {/* ── ACT 2B: SOLO DEDICATED GREATEST HIT SPOTLIGHT ── */}
                    {activeBeat.kind === 'greatest_hit_spotlight' && activeBeat.moment && (
                      <View style={st.actSpotlight} testID="summit-reel-act-greatest-hit">
                        <View style={st.spotlightIdentityRow}>
                          <View
                            style={[
                              st.spotlightColorBar,
                              { backgroundColor: activeBeat.moment.color },
                            ]}
                          />
                          <View style={st.spotlightNameCol}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>
                              SIGNATURE MOMENT
                            </Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>
                              {activeBeat.moment.playerName} · {activeBeat.moment.fighter}
                            </Text>
                          </View>
                        </View>

                        {/* Live Hero Rig in Power Flex */}
                        <View style={st.heroRigStage}>
                          <View
                            style={[
                              st.heroRigHalo,
                              { borderColor: activeBeat.moment.color },
                            ]}
                          />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar
                              character={activeBeat.moment.fighter}
                              size={126}
                              closeup="full"
                              loadoutOverride={activeBeat.member?.wardrobe}
                              emote={getEmoteById('muscle_flex')}
                              emotePlayId={emoteNonce}
                              emotion="fired_up"
                              animate={!reduced}
                            />
                          </AnticipationRigBounce>
                        </View>

                        <KineticTitleSlam
                          title={activeBeat.moment.headline}
                          badgeIcon={activeBeat.moment.badgeIcon}
                          accentColor={activeBeat.moment.color}
                          beatKey={activeBeatKey}
                          reduced={reduced}
                        />

                        {/* Hero Metric Readout */}
                        <View
                          style={[
                            st.soloMetricHero,
                            { borderColor: activeBeat.moment.color },
                          ]}
                        >
                          <Text style={st.soloMetricValue} numberOfLines={1}>
                            {activeBeat.moment.metricValue}
                          </Text>
                          <Text style={st.soloMetricDetail} numberOfLines={2}>
                            {activeBeat.moment.detail}
                          </Text>
                        </View>

                        {/* Secondary Timeline Moments */}
                        {recap.greatestHitsTimeline.length > 1 && (
                          <View style={st.bentoRow}>
                            {recap.greatestHitsTimeline.slice(1, 3).map((m, idx) => (
                              <BentoStatChip
                                key={m.id}
                                label={m.headline}
                                value={m.metricValue}
                                accent={m.color}
                                index={idx}
                                total={Math.min(2, recap.greatestHitsTimeline.length - 1)}
                                beatKey={activeBeatKey}
                                reduced={reduced}
                              />
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {/* ── ACT 3: ALL-STAR CREW FINALE (Equal Badass Stature + Collective Damage Bar) ── */}
                    {activeBeat.kind === 'finale' && (
                      <View style={st.actFinale} testID="summit-reel-act-finale">
                        <GoldenStarburst active appActive={appActive} reduced={reduced} />

                        <View style={st.finaleHeader}>
                          <Text style={st.finaleEyebrow} numberOfLines={1}>
                            {recap.isCoop ? 'ALL-STAR CREW' : 'STARFALL CHAMPION'}
                          </Text>
                          <Text style={st.finaleHeadline} numberOfLines={1}>
                            {recap.headline}
                          </Text>
                          <Text style={st.finaleTagline} numberOfLines={1}>
                            {recap.crewTagline}
                          </Text>
                        </View>

                        {/* Equal-Badass Crew Lineup: 1–8 live animated Mashimaro rigs with title tags underneath */}
                        <View
                          style={isLargeCrew ? st.finalePodiumGrid : st.finalePodium}
                          testID="summit-reel-finale-lineup"
                        >
                          {crewRows.map((row, rowIdx) => (
                            <View
                              key={`finale-row-${rowIdx}`}
                              style={isLargeCrew ? st.finalePodiumRowCompact : st.finalePodiumSingleRow}
                            >
                              {row.map(member => (
                                <View
                                  key={member.id}
                                  style={[
                                    st.finaleMemberSlot,
                                    isLargeCrew && st.finaleMemberSlotCompact,
                                  ]}
                                >
                                  <View
                                    style={[
                                      st.finaleAvatarHalo,
                                      isLargeCrew && st.finaleAvatarHaloCompact,
                                      { borderColor: member.color },
                                    ]}
                                  >
                                    <FighterAvatar
                                      character={member.fighter}
                                      size={finaleRigSize}
                                      closeup="full"
                                      loadoutOverride={member.wardrobe}
                                      emote={getEmoteById(member.suggestedEmoteId)}
                                      emotePlayId={emoteNonce}
                                      emotion={member.suggestedEmotion}
                                      animate={!reduced}
                                    />
                                  </View>
                                  <View
                                    style={[
                                      st.finaleMemberPlate,
                                      isLargeCrew && st.finaleMemberPlateCompact,
                                      { borderColor: member.color },
                                    ]}
                                  >
                                    <View style={st.finalePlateNameRow}>
                                      <View style={[st.crewDot, { backgroundColor: member.color }]} />
                                      <Text
                                        style={[
                                          st.finaleMemberName,
                                          isLargeCrew && st.finaleMemberNameCompact,
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {member.playerName}
                                      </Text>
                                    </View>
                                    <View style={st.finalePlateTitleRow}>
                                      <Icon
                                        name={member.titleBadgeIcon}
                                        size={isLargeCrew ? 8 : 10}
                                        color={member.color}
                                        noShadow
                                      />
                                      <Text
                                        style={[
                                          st.finaleTitleTagText,
                                          isLargeCrew && st.finaleTitleTagTextCompact,
                                        ]}
                                        numberOfLines={1}
                                      >
                                        {member.title}
                                      </Text>
                                    </View>
                                  </View>
                                </View>
                              ))}
                            </View>
                          ))}
                        </View>

                        {/* Collective Crew Damage Share Bar (transparent stats, zero MVP labels) */}
                        <View
                          style={[st.damageBarCard, isLargeCrew && st.damageBarCardCompact]}
                          testID="summit-reel-damage-share"
                        >
                          <View style={st.damageBarHeader}>
                            <Text style={st.damageBarLabel} numberOfLines={1}>
                              {recap.isCoop ? 'CREW DAMAGE SHARE' : 'TOTAL SUMMIT OUTPUT'}
                            </Text>
                            <Text style={st.damageBarTotal} numberOfLines={1}>
                              {formatBigNumber(recap.totalCrewDamage)}
                            </Text>
                          </View>
                          <View style={st.damageBarTrack}>
                            {recap.crew.map(member => (
                              <View
                                key={member.id}
                                style={[
                                  st.damageBarSeg,
                                  {
                                    flex: Math.max(isLargeCrew ? 4 : 8, member.damageSharePct),
                                    backgroundColor: member.color,
                                  },
                                ]}
                              />
                            ))}
                          </View>
                          <View style={[st.damageLegendRow, isLargeCrew && st.damageLegendRowCompact]}>
                            {recap.crew.map(member => (
                              <View key={member.id} style={st.damageLegendItem}>
                                <View
                                  style={[st.legendDot, { backgroundColor: member.color }]}
                                />
                                <Text
                                  style={[
                                    st.damageLegendText,
                                    isLargeCrew && st.damageLegendTextCompact,
                                  ]}
                                  numberOfLines={1}
                                >
                                  {recap.isCoop
                                    ? `${member.playerName} ${member.damageSharePct}%`
                                    : `${member.playerName} · ${formatBigNumber(member.totalDamage)}`}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>

                        {/* Run Stats Bar */}
                        <View style={st.finaleStatsBar}>
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>DAMAGE</Text>
                            <Text style={st.finaleStatVal}>
                              {formatBigNumber(recap.totalCrewDamage)}
                            </Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>SETS</Text>
                            <Text style={st.finaleStatVal}>{recap.totalCrewSets}</Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>FLOORS</Text>
                            <Text style={st.finaleStatVal}>
                              {recap.floorsCleared}/{recap.totalFloors}
                            </Text>
                          </View>
                          <View style={st.finaleStatDivider} />
                          <View style={st.finaleStatCell}>
                            <Text style={st.finaleStatLabel}>ASCENT</Text>
                            <Text style={st.finaleStatVal}>A{recap.ascent}</Text>
                          </View>
                        </View>
                      </View>
                    )}
                  </Animated.View>

                  {/* Crisp Broadcast Watermark Footer (always crisp in PNG & Video exports) */}
                  <View style={st.stageWatermark} pointerEvents="none">
                    <Text style={st.watermarkText} numberOfLines={1}>
                      NSHAPES • STARFALL SUMMIT
                    </Text>
                    <Text style={st.watermarkSeed} numberOfLines={1}>
                      A{recap.ascent} · {recap.seed}
                    </Text>
                  </View>

                  {/* Diagonal Kinetic Whip-Wipe Slash Bar Overlay */}
                  <Animated.View
                    pointerEvents="none"
                    style={[
                      st.whipSlashOuter,
                      { backgroundColor: activeBeat.accentColor },
                      wipeSlashStyle,
                    ]}
                  >
                    <View style={st.whipSlashEdge} />
                  </Animated.View>
                </View>
              </View>
            </View>

            {/* Playback Scrub & Quick-Jump Controls */}
            <View style={st.playbackRow}>
              <TouchableOpacity
                testID="summit-reel-prev"
                disabled={recording}
                onPress={handlePrev}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Previous beat"
              >
                <Text style={st.ctrlBtnText}>◀</Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="summit-reel-play-pause"
                disabled={recording}
                onPress={handleTogglePlay}
                style={[st.ctrlBtnWide, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel={playing ? 'Pause highlight reel' : 'Play highlight reel'}
              >
                <Text style={st.ctrlBtnText} numberOfLines={1}>
                  {beatIndex >= beats.length - 1
                    ? '↺ Replay'
                    : playing
                      ? '❚❚ Pause'
                      : '▶ Play'}
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                testID="summit-reel-next"
                disabled={recording}
                onPress={handleNext}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Next beat"
              >
                <Text style={st.ctrlBtnText}>▶</Text>
              </TouchableOpacity>

              {finaleBeatIndex >= 0 && (
                <TouchableOpacity
                  testID="summit-reel-jump-finale"
                  disabled={recording}
                  onPress={() => goToBeat(finaleBeatIndex)}
                  style={[
                    st.jumpPill,
                    beatIndex === finaleBeatIndex && st.jumpPillActive,
                    recording && st.disabledBtn,
                  ]}
                  hitSlop={HIT_SLOP}
                  accessibilityRole="button"
                  accessibilityLabel="Jump to All-Star Crew Finale"
                >
                  <Icon
                    name="delapouite/falling-star"
                    size={12}
                    color={beatIndex === finaleBeatIndex ? INK : COLORS.actionYellow}
                  />
                  <Text
                    style={[
                      st.jumpPillText,
                      beatIndex === finaleBeatIndex && st.jumpPillTextActive,
                    ]}
                    numberOfLines={1}
                  >
                    Finale
                  </Text>
                </TouchableOpacity>
              )}

              <TouchableOpacity
                testID="summit-reel-replay"
                disabled={recording}
                onPress={handleReplay}
                style={[st.ctrlBtn, recording && st.disabledBtn]}
                hitSlop={HIT_SLOP}
                accessibilityRole="button"
                accessibilityLabel="Replay from beginning"
              >
                <Icon name="lorc/return-arrow" size={13} color={COLORS.canvasWhite} />
              </TouchableOpacity>
            </View>

            {/* Optional Export / Recording Status Note */}
            {statusNote ? (
              <Text style={st.statusNote} testID="summit-reel-status-note" numberOfLines={2}>
                {statusNote}
              </Text>
            ) : null}

            {/* Viral Action Bar */}
            <View style={st.actionBar}>
              <TouchableOpacity
                testID="summit-reel-open-photo"
                onPress={handleOpenPhoto}
                style={st.primaryPhotoBtn}
                activeOpacity={0.86}
                accessibilityRole="button"
                accessibilityLabel="Take Crew Photo"
              >
                <Icon name="delapouite/sparkles" size={16} color={INK} />
                <Text style={st.primaryPhotoBtnText} numberOfLines={1}>
                  Take Crew Photo
                </Text>
              </TouchableOpacity>

              <View style={st.secondaryBtnRow}>
                <TouchableOpacity
                  testID="summit-reel-save-video"
                  disabled={recording}
                  onPress={() => void handleSaveVideo()}
                  style={[
                    st.secondaryBtn,
                    st.videoBtn,
                    (!capability.canRecordVideo && Platform.OS === 'web') && st.mutedSecondaryBtn,
                    recording && st.disabledBtn,
                  ]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Save Video"
                >
                  <Icon name="delapouite/theater" size={14} color={COLORS.canvasWhite} />
                  <Text style={st.secondaryBtnTextLight} numberOfLines={1}>
                    {recording ? `Recording ${beatIndex + 1}/${beats.length}…` : 'Save Video'}
                  </Text>
                </TouchableOpacity>

                <TouchableOpacity
                  testID="summit-reel-share-card"
                  disabled={sharingPng || recording}
                  onPress={() => void handleShareCard()}
                  style={[st.secondaryBtn, st.shareCardBtn, (sharingPng || recording) && st.disabledBtn]}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityLabel="Share Card"
                >
                  <Icon name="delapouite/post-stamp" size={14} color={INK} />
                  <Text style={st.secondaryBtnTextDark} numberOfLines={1}>
                    {sharingPng ? 'Capturing…' : 'Share Card'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
}

export default SummitHighlightReelModal;

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const st = StyleSheet.create({
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backdropScrim: {
    backgroundColor: 'rgba(8, 10, 18, 0.95)',
  },
  modalShell: {
    width: '100%',
    maxWidth: 420,
    alignItems: 'center',
  },
  topHeader: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
    paddingHorizontal: 4,
    gap: 8,
  },
  topHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
    minWidth: 0,
    gap: 8,
  },
  topHeaderActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 0,
  },
  liveDotBadge: {
    width: 26,
    height: 26,
    borderRadius: 8,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topHeaderTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    letterSpacing: 1,
    color: COLORS.canvasWhite,
  },
  soundBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  soundBtnMuted: {
    backgroundColor: '#1E2538',
    borderColor: '#475569',
  },
  soundMuteSlash: {
    position: 'absolute',
    width: 18,
    height: 2.5,
    borderRadius: 2,
    backgroundColor: COLORS.impactRed,
    transform: [{ rotate: '-45deg' }],
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: 9,
    backgroundColor: CARD_LIGHT,
    borderWidth: 2,
    borderColor: INK,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bodyCenter: {
    width: '100%',
    alignItems: 'center',
  },

  // 9:16 Stage Scaling Host
  stageViewport: {
    overflow: 'hidden',
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2.5,
    borderColor: '#2E3650',
    backgroundColor: STAGE_BG,
  },
  stageScaleHost: {
    width: STAGE_W,
    height: STAGE_H,
  },
  stageCanvas: {
    width: STAGE_W,
    height: STAGE_H,
    backgroundColor: STAGE_BG,
    overflow: 'hidden',
    position: 'relative',
  },

  // GPU-Only Backdrop Accent Glows
  accentGlowTop: {
    position: 'absolute',
    top: -110,
    left: -60,
    width: 340,
    height: 340,
    borderRadius: 170,
  },
  accentGlowBottom: {
    position: 'absolute',
    bottom: -150,
    right: -70,
    width: 310,
    height: 310,
    borderRadius: 155,
  },

  // Diagonal Kinetic Whip-Wipe Slash Bar
  whipSlashOuter: {
    position: 'absolute',
    top: -80,
    left: 110,
    width: 110,
    height: STAGE_H + 160,
    zIndex: 40,
    borderLeftWidth: 4,
    borderRightWidth: 4,
    borderColor: INK,
  },
  whipSlashEdge: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    right: 6,
    width: 14,
    backgroundColor: COLORS.actionYellow,
  },

  // Stories Progress Bar
  storiesBar: {
    position: 'absolute',
    top: 12,
    left: 14,
    right: 14,
    flexDirection: 'row',
    gap: 4,
    zIndex: 30,
  },
  segTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  segFill: {
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.actionYellow,
  },

  stageTopBug: {
    position: 'absolute',
    top: 24,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    zIndex: 25,
  },
  actPill: {
    backgroundColor: 'rgba(11, 16, 32, 0.85)',
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 1,
  },
  actPillText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.7,
    color: COLORS.canvasWhite,
  },
  soundtrackPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(11, 16, 32, 0.88)',
    borderWidth: 1.5,
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 3,
    flexShrink: 1,
    maxWidth: 164,
  },
  soundtrackPillPaused: {
    opacity: 0.72,
  },
  soundtrackIconWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  soundtrackPillText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.45,
    color: COLORS.actionYellow,
  },
  seedBugText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.72)',
  },

  // Tap-left / Tap-right scrub zones
  tapZonesOverlay: {
    position: 'absolute',
    top: 44,
    bottom: 34,
    left: 0,
    right: 0,
    flexDirection: 'row',
    zIndex: 20,
  },
  tapZoneLeft: {
    width: '32%',
    height: '100%',
  },
  tapZoneRight: {
    width: '68%',
    height: '100%',
  },

  // Scene Body
  sceneBody: {
    flex: 1,
    paddingTop: 52,
    paddingBottom: 32,
    paddingHorizontal: 16,
    justifyContent: 'center',
  },

  // ── Act 1: Cold Open ──
  actCenter: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
  },
  coldEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.1)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderWidth: 1,
    borderColor: 'rgba(255, 222, 0, 0.35)',
  },
  coldEyebrowText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.1,
    color: COLORS.actionYellow,
  },
  coldHeadlinePlate: {
    backgroundColor: COLORS.actionYellow,
    borderWidth: 3,
    borderColor: INK,
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
    alignItems: 'center',
  },
  coldHeadlineText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 28,
    fontWeight: '900',
    lineHeight: 32,
    letterSpacing: 1,
    color: INK,
    textAlign: 'center',
  },
  coldSubheadline: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
    color: '#E2E8F0',
    textAlign: 'center',
    paddingHorizontal: 6,
  },
  coldCrestWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  coldCrestRing: {
    width: 148,
    height: 148,
    borderRadius: 74,
    borderWidth: 3,
    backgroundColor: 'rgba(21, 27, 46, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coldCrewRowWrap: {
    width: '100%',
  },
  coldCrewGrid: {
    width: '100%',
    gap: 8,
  },
  coldCrewRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 6,
  },
  coldCrewRowCompact: {
    gap: 4,
  },
  coldCrewMember: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    gap: 5,
  },
  coldCrewMemberCompact: {
    gap: 3,
  },
  coldCrewHalo: {
    borderRadius: 999,
    borderWidth: 2,
    padding: 4,
    backgroundColor: 'rgba(21, 27, 46, 0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  coldCrewHaloCompact: {
    padding: 2.5,
  },
  metaBadgeRow: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  metaBadge: {
    flex: 1,
    backgroundColor: CARD_DARK,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingVertical: 8,
    paddingHorizontal: 6,
    alignItems: 'center',
  },
  metaBadgeLabel: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '700',
    color: '#94A3B8',
    letterSpacing: 0.8,
  },
  metaBadgeVal: {
    fontFamily: MONO_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 2,
  },
  crewTeasePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  crewTeasePillCompact: {
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  crewDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    flexShrink: 0,
  },
  crewTeaseName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  crewTeaseNameCompact: {
    fontSize: 8.5,
  },

  // ── Act 2: Hero Spotlight ──
  actSpotlight: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
    gap: 4,
  },
  spotlightIdentityRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  spotlightColorBar: {
    width: 5,
    height: 32,
    borderRadius: 3,
  },
  spotlightNameCol: {
    flex: 1,
    minWidth: 0,
  },
  spotlightPlayerName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 20,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.4,
  },
  spotlightFighterSub: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#CBD5E1',
  },
  heroRigStage: {
    width: 146,
    height: 136,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  heroRigStageCompact: {
    width: 130,
    height: 118,
  },
  heroRigHalo: {
    position: 'absolute',
    width: 132,
    height: 132,
    borderRadius: 66,
    borderWidth: 2.5,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
  },
  heroRigHaloCompact: {
    width: 116,
    height: 116,
    borderRadius: 58,
  },
  titleSlamSticker: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    borderWidth: 2.5,
    borderColor: INK,
    borderRadius: 11,
    paddingHorizontal: 13,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  titleSlamIconWrap: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.78)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleSlamText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: INK,
  },
  spotlightCompliment: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#FEF3C7',
    textAlign: 'center',
    lineHeight: 15,
    paddingHorizontal: 4,
  },
  greatestHitCard: {
    width: '100%',
    backgroundColor: CARD_LIGHT,
    borderRadius: 12,
    borderWidth: 2,
    borderColor: INK,
    borderLeftWidth: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  greatestHitTopRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: 8,
  },
  greatestHitLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.8,
    color: '#57534E',
  },
  greatestHitValue: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 20,
    fontWeight: '900',
    color: INK,
  },
  greatestHitDetail: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '700',
    color: '#292524',
    marginTop: 1,
  },

  // Solo Greatest Hit Hero Metric
  soloMetricHero: {
    width: '100%',
    backgroundColor: CARD_LIGHT,
    borderRadius: 16,
    borderWidth: 3,
    paddingVertical: 14,
    paddingHorizontal: 14,
    alignItems: 'center',
  },
  soloMetricValue: {
    fontFamily: MONO_FONT,
    fontSize: 34,
    fontWeight: '900',
    color: INK,
    letterSpacing: 0.5,
  },
  soloMetricDetail: {
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '700',
    color: '#292524',
    textAlign: 'center',
    marginTop: 4,
  },

  // Spring-Settled Bento Chips
  bentoRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 6,
  },
  bentoChip: {
    flex: 1,
    backgroundColor: CARD_DARK,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 7,
    paddingVertical: 5,
    overflow: 'hidden',
  },
  bentoAccentRail: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 3,
  },
  bentoLabel: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '800',
    letterSpacing: 0.5,
    color: '#94A3B8',
    marginTop: 2,
  },
  bentoValue: {
    fontFamily: MONO_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 1,
  },

  // ── Responsive 1–6 Weapons Arsenal Showcase ──
  weaponShowcase: {
    width: '100%',
    gap: 4,
  },
  weaponShowcaseHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  weaponShowcaseLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#94A3B8',
  },
  weaponEvoCountText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#FFE033',
  },
  weaponSoloPill: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    backgroundColor: CARD_DARK,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  weaponSoloIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.5,
    backgroundColor: 'rgba(11, 16, 32, 0.85)',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  weaponSoloInfo: {
    flex: 1,
    minWidth: 0,
  },
  weaponSoloName: {
    fontFamily: BODY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  weaponSoloEvo: {
    fontFamily: MONO_FONT,
    fontSize: 9,
    fontWeight: '800',
    marginTop: 1,
  },
  weaponLvPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    flexShrink: 0,
  },
  weaponLvText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  weaponLvTextEvolved: {
    color: INK,
  },
  weaponGridWrap: {
    width: '100%',
    gap: 5,
  },
  weaponStripRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 5,
  },
  weaponRowCard: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: CARD_DARK,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 7,
    paddingVertical: 6,
    gap: 3,
    overflow: 'hidden',
  },
  weaponGridCell: {
    flex: 1,
    flexShrink: 1,
    minWidth: 0,
    backgroundColor: CARD_DARK,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingHorizontal: 6,
    paddingVertical: 5,
    gap: 2,
    overflow: 'hidden',
  },
  weaponEvoTopGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 2.5,
  },
  weaponCellTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 4,
  },
  weaponMiniLvPill: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderRadius: 5,
    paddingHorizontal: 4,
    paddingVertical: 1,
    flexShrink: 0,
  },
  weaponMiniLvText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '900',
    color: '#E2E8F0',
  },
  weaponMiniLvTextEvolved: {
    color: INK,
  },
  weaponRowName: {
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  weaponGridName: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  weaponRowEvo: {
    fontFamily: MONO_FONT,
    fontSize: 8,
    fontWeight: '800',
  },

  // ── Act 3: All-Star Crew Finale ──
  actFinale: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
    position: 'relative',
  },
  starburstWrap: {
    position: 'absolute',
    top: 28,
    width: 290,
    height: 290,
    alignItems: 'center',
    justifyContent: 'center',
  },
  finaleHeader: {
    alignItems: 'center',
    gap: 2,
  },
  finaleEyebrow: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.4,
    color: COLORS.actionYellow,
  },
  finaleHeadline: {
    fontFamily: DISPLAY_FONT,
    fontSize: 22,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    textAlign: 'center',
  },
  finaleTagline: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#CBD5E1',
    textAlign: 'center',
  },
  finalePodium: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
    paddingTop: 4,
  },
  finalePodiumGrid: {
    width: '100%',
    gap: 6,
    paddingTop: 2,
  },
  finalePodiumSingleRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 5,
  },
  finalePodiumRowCompact: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 4,
  },
  finaleMemberSlot: {
    flex: 1,
    minWidth: 0,
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 5,
  },
  finaleMemberSlotCompact: {
    gap: 3,
  },
  finaleAvatarHalo: {
    borderRadius: 999,
    borderWidth: 2,
    padding: 3,
    backgroundColor: 'rgba(15, 23, 42, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  finaleAvatarHaloCompact: {
    padding: 2,
  },
  finaleMemberPlate: {
    width: '100%',
    backgroundColor: CARD_DARK,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 5,
    paddingVertical: 4,
    alignItems: 'center',
    gap: 2,
  },
  finaleMemberPlateCompact: {
    borderRadius: 7,
    paddingHorizontal: 3,
    paddingVertical: 2,
    gap: 1,
  },
  finalePlateNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    maxWidth: '100%',
  },
  finaleMemberName: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: COLORS.canvasWhite,
  },
  finaleMemberNameCompact: {
    fontSize: 8.5,
  },
  finalePlateTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    maxWidth: '100%',
  },
  finaleTitleTagText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 7.5,
    fontWeight: '900',
    color: '#FDE68A',
    letterSpacing: 0.2,
  },
  finaleTitleTagTextCompact: {
    fontSize: 6.5,
    letterSpacing: 0.1,
  },
  damageBarCard: {
    width: '100%',
    backgroundColor: 'rgba(21, 27, 46, 0.92)',
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.2)',
    padding: 10,
    gap: 6,
  },
  damageBarCardCompact: {
    padding: 7,
    gap: 4,
  },
  damageBarHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  damageBarLabel: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: '#CBD5E1',
  },
  damageBarTotal: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.actionYellow,
  },
  damageBarTrack: {
    width: '100%',
    height: 10,
    borderRadius: 5,
    overflow: 'hidden',
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    gap: 2,
  },
  damageBarSeg: {
    height: '100%',
    borderRadius: 3,
  },
  damageLegendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  damageLegendRowCompact: {
    gap: 5,
  },
  damageLegendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  legendDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  damageLegendText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '700',
    color: '#E2E8F0',
  },
  damageLegendTextCompact: {
    fontSize: 8,
  },
  finaleStatsBar: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.16)',
    paddingVertical: 8,
    paddingHorizontal: 6,
  },
  finaleStatCell: {
    flex: 1,
    alignItems: 'center',
  },
  finaleStatDivider: {
    width: 1,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
  },
  finaleStatLabel: {
    fontFamily: MONO_FONT,
    fontSize: 8.5,
    fontWeight: '700',
    color: '#94A3B8',
  },
  finaleStatVal: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    marginTop: 1,
  },

  // Broadcast Watermark Footer
  stageWatermark: {
    position: 'absolute',
    bottom: 10,
    left: 16,
    right: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  watermarkText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 1.2,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  watermarkSeed: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '700',
    color: 'rgba(255, 222, 0, 0.72)',
  },

  // Playback Controls Strip
  playbackRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: 8,
  },
  ctrlBtn: {
    height: 32,
    minWidth: 34,
    paddingHorizontal: 8,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnWide: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
    alignItems: 'center',
    justifyContent: 'center',
  },
  ctrlBtnText: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  jumpPill: {
    height: 32,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    borderRadius: 9,
    backgroundColor: '#1E2538',
    borderWidth: 1.5,
    borderColor: '#394362',
  },
  jumpPillActive: {
    backgroundColor: COLORS.actionYellow,
    borderColor: INK,
  },
  jumpPillText: {
    flexShrink: 1,
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: '#E2E8F0',
  },
  jumpPillTextActive: {
    color: INK,
  },

  statusNote: {
    marginTop: 5,
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: '#FDE68A',
    textAlign: 'center',
    paddingHorizontal: 8,
  },

  // Viral Action Bar
  actionBar: {
    width: '100%',
    gap: 7,
    marginTop: 8,
  },
  primaryPhotoBtn: {
    width: '100%',
    height: 44,
    borderRadius: 12,
    backgroundColor: COLORS.actionYellow,
    borderWidth: 2.5,
    borderColor: INK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  primaryPhotoBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: INK,
  },
  secondaryBtnRow: {
    width: '100%',
    flexDirection: 'row',
    gap: 8,
  },
  secondaryBtn: {
    flex: 1,
    height: 38,
    borderRadius: 11,
    borderWidth: 2,
    borderColor: INK,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 10,
  },
  videoBtn: {
    backgroundColor: COLORS.tealSurface,
  },
  mutedSecondaryBtn: {
    backgroundColor: '#334155',
  },
  shareCardBtn: {
    backgroundColor: CARD_LIGHT,
  },
  secondaryBtnTextLight: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.canvasWhite,
  },
  secondaryBtnTextDark: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 13,
    fontWeight: '800',
    color: INK,
  },
  disabledBtn: {
    opacity: 0.55,
  },
});
