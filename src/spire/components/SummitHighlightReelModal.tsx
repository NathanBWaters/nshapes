/**
 * Starfall Summit — Animated Motion-Graphic Highlight Reel Modal.
 * 3-act 9:16 broadcast stage with live Mashimaro rigs, whip-wipe transitions,
 * GPU accent crossfades, kinetic typography, arsenal showcase, soundtrack, video/PNG export.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Platform, Pressable, StyleSheet, Text, useWindowDimensions, View,
} from 'react-native';
import Animated, {
  cancelAnimation, useAnimatedStyle, useSharedValue,
  withDelay, withRepeat, withSequence, withSpring, withTiming, type SharedValue,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, G, Line, Polygon, Rect } from 'react-native-svg';
import { band, sfx } from '@/audio';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { MotionModal } from '@/components/MotionModal';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { useModalMotion } from '@/components/ScreenTransition';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { getEmoteById } from '@/rig/emotes';
import { shareImageBlob } from '@/social/share';
import {
  captureElementPngBlob, deliverVideoBlob, getVideoCaptureCapability,
  isOnDeviceVideoCaptureSupported, startLiveElementVideoRecording,
  type LiveElementRecordingHandle, type VideoCaptureCapability,
} from '@/social/videoCapture';
import { COOP_MAX_PLAYERS } from '@/coop/protocol';
import { formatBigNumber } from '@/utils/bigNumber';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import {
  EASE, IDLE_LOOP, MS, OVERLAP, PHASE, SCALE, SPRING, SQUASH_TIER, STAGGER,
  reducedFadeMs, staggerDelay, stayDelay, stayTiming, volumeScale,
} from '@/utils/motion';
import {
  createReelSoundtrackSession, type ReelSoundtrackBeatInput,
  type ReelSoundtrackSession, type ReelSoundtrackWeapon,
} from '../engine/reelSoundtrack';
import type {
  SummitCrewMemberRecap, SummitGreatestHitMoment, SummitRecapBundle, SummitWeaponBadge,
} from '../engine/summitRecap';
import { SpireTactilePressable } from './SpireMotion';
import { splitCrewRows } from './spireUi';

export interface SummitHighlightReelModalProps {
  visible: boolean;
  recap: SummitRecapBundle;
  onClose: () => void;
  onOpenGroupPhoto?: () => void;
}

export type SummitReelBeatKind = 'cold_open' | 'member_spotlight' | 'greatest_hit_spotlight' | 'finale';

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
const STARBURST_RAYS = [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330] as const;

const INK = PAPER.ink;
const STAGE_BG = PAPER.navy;
const CARD_DARK = PAPER.navySurface;
const CARD_LIGHT = PAPER.cream;

const cancelAll = (...svs: SharedValue<number>[]) => { for (const sv of svs) cancelAnimation(sv); };
const safeSfx = (name: Parameters<typeof sfx>[0]) => { try { sfx(name); } catch { /* ignore */ } };
const safeBandHalt = () => { try { if (typeof band.halt === 'function') band.halt(); } catch { /* ignore */ } };

export function buildSummitReelBeats(recap: SummitRecapBundle): SummitReelBeat[] {
  const lead = recap.crew[0];
  const total = recap.crew.length;
  const beats: SummitReelBeat[] = [
    { id: 'cold-open', kind: 'cold_open', actNumber: 1, label: 'COLD OPEN', durationMs: COLD_OPEN_MS, accentColor: recap.won ? '#F5B800' : COLORS.impactRed, member: lead },
    ...recap.crew.map((member, idx): SummitReelBeat => ({
      id: `spotlight-${member.id}-${idx}`, kind: 'member_spotlight', actNumber: 2,
      label: recap.isCoop ? `SPOTLIGHT ${idx + 1}/${total}` : 'HERO SPOTLIGHT',
      durationMs: SPOTLIGHT_MS, accentColor: member.color || COLORS.logicTeal,
      member, spotlightIndex: idx, spotlightTotal: total,
    })),
  ];
  if (!recap.isCoop && recap.greatestHitsTimeline.length > 0) {
    const m = recap.greatestHitsTimeline[0];
    beats.push({
      id: `greatest-hit-${m.id}`, kind: 'greatest_hit_spotlight', actNumber: 2, label: 'GREATEST HIT',
      durationMs: SPOTLIGHT_MS, accentColor: m.color || '#F5B800',
      member: recap.crew.find(c => c.id === m.memberId) ?? lead, moment: m,
    });
  }
  beats.push({
    id: 'crew-finale', kind: 'finale', actNumber: 3,
    label: recap.isCoop ? 'ALL-STAR CREW' : 'SUMMIT FINALE', durationMs: 0,
    accentColor: COLORS.logicTeal, member: lead,
  });
  return beats;
}

const toSoundtrackWeapons = (weapons?: readonly SummitWeaponBadge[]): ReelSoundtrackWeapon[] =>
  (weapons ?? []).map(w => (w.evolutionId ? { id: w.id, level: w.level, evolutionId: w.evolutionId } : { id: w.id, level: w.level }));

function countUniqueSoundtrackWeapons(primary: readonly ReelSoundtrackWeapon[], fallback: readonly ReelSoundtrackWeapon[]): number {
  const source = primary.length > 0 ? primary : fallback;
  const seen = new Set<string>();
  for (let i = 0; i < source.length && seen.size < 6; i++) {
    const id = source[i]?.id?.trim();
    if (id) seen.add(id);
  }
  return seen.size;
}

function buildBeatSoundtrackInput(
  beat: SummitReelBeat, recap: SummitRecapBundle,
  ensembleWeapons: readonly ReelSoundtrackWeapon[], spotlightTotal: number, paused: boolean,
): ReelSoundtrackBeatInput {
  if (beat.kind === 'cold_open') return { kind: 'cold_open', won: recap.won, weapons: ensembleWeapons, ensembleWeapons, paused };
  if (beat.kind === 'member_spotlight') {
    return {
      kind: 'member_spotlight', won: recap.won, fighter: beat.member?.fighter,
      weapons: toSoundtrackWeapons(beat.member?.weapons), ensembleWeapons,
      spotlightIndex: beat.spotlightIndex ?? 0, spotlightTotal: beat.spotlightTotal ?? spotlightTotal, paused,
    };
  }
  if (beat.kind === 'greatest_hit_spotlight') {
    const mw = toSoundtrackWeapons(beat.member?.weapons);
    return {
      kind: 'greatest_hit', won: recap.won, fighter: beat.member?.fighter ?? beat.moment?.fighter,
      weapons: mw.length > 0 ? mw : ensembleWeapons, ensembleWeapons, paused,
    };
  }
  return { kind: 'crew_finale', won: recap.won, weapons: ensembleWeapons, ensembleWeapons, paused };
}

const StorySegment: React.FC<{
  index: number; activeIndex: number; epoch: number; durationMs: number;
  playing: boolean; appActive: boolean; reduced: boolean; segWidth: number;
  onSelect: (index: number) => void;
}> = ({ index, activeIndex, epoch, durationMs, playing, appActive, reduced, segWidth, onSelect }) => {
  const fillProgress = useSharedValue(index < activeIndex ? 1 : 0);

  useEffect(() => {
    cancelAnimation(fillProgress);
    if (index < activeIndex || (index === activeIndex && (durationMs <= 0 || (playing && appActive && reduced)))) {
      fillProgress.value = 1;
      return;
    }
    if (index > activeIndex) { fillProgress.value = 0; return; }
    if (!playing || !appActive) return;
    fillProgress.value = 0;
    fillProgress.value = stayTiming(1, { duration: durationMs, easing: EASE.linear });
    return () => cancelAnimation(fillProgress);
  }, [index, activeIndex, epoch, durationMs, playing, appActive, reduced, fillProgress]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ translateX: (fillProgress.value - 1) * segWidth }] }));
  return (
    <SpireTactilePressable
      testID={`summit-reel-seg-${index}`}
      small
      onPress={() => onSelect(index)}
      hitSlop={{ top: 10, bottom: 10, left: 2, right: 2 }}
      style={[st.segTrack, { width: segWidth }]}
      accessibilityRole="button"
      accessibilityLabel={`Jump to beat ${index + 1}`}
    >
      <Animated.View style={[st.segFill, { width: segWidth }, fillStyle]} />
    </SpireTactilePressable>
  );
};

const BentoStatChip: React.FC<{
  label: string; value: string; accent?: string; index: number; total: number; beatKey: string; reduced: boolean;
}> = ({ label, value, accent = COLORS.actionYellow, index, total, beatKey, reduced }) => {
  const ty = useSharedValue(reduced ? 0 : 16);
  const sc = useSharedValue(reduced ? 1 : 0.92);
  const op = useSharedValue(0);

  useEffect(() => {
    cancelAll(ty, sc, op);
    if (reduced) {
      ty.value = 0; sc.value = 1; op.value = 0;
      op.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return () => cancelAll(ty, sc, op);
    }
    const d = MS.feedback + staggerDelay(index, total, STAGGER.item);
    ty.value = 16; sc.value = 0.92; op.value = 0;
    ty.value = withDelay(d, withSpring(0, SPRING.lively));
    sc.value = withDelay(d, withSpring(1, SPRING.lively));
    op.value = stayDelay(d, stayTiming(1, { duration: MS.quick, easing: EASE.ui }));
    return () => cancelAll(ty, sc, op);
  }, [beatKey, index, total, reduced, ty, sc, op]);

  const animStyle = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ translateY: ty.value }, { scale: sc.value }] }));
  return (
    <Animated.View style={[st.bentoChip, animStyle]}>
      <View style={[st.bentoAccentRail, { backgroundColor: accent }]} />
      <Text style={st.bentoLabel} numberOfLines={1}>{label}</Text>
      <Text style={st.bentoValue} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.8}>{value}</Text>
    </Animated.View>
  );
};

const formatWeaponTier = (w: SummitWeaponBadge, compact = false) =>
  w.starforge && w.starforge > 0
    ? (compact ? `L${w.level}+${w.starforge}★` : `Lv${w.level} ★+${w.starforge}`)
    : (compact ? `Lv${w.level}` : `Lv ${w.level}`);

const WeaponArsenalShowcase: React.FC<{
  weapons: readonly SummitWeaponBadge[]; accentColor: string; beatKey: string; reduced: boolean;
}> = ({ weapons, accentColor, beatKey, reduced }) => {
  const list = weapons.slice(0, 6);
  const count = list.length;
  const ty = useSharedValue(reduced ? 0 : 12);
  const op = useSharedValue(0);

  useEffect(() => {
    cancelAll(ty, op);
    if (reduced) {
      ty.value = 0; op.value = 0;
      op.value = stayTiming(1, { duration: reducedFadeMs(MS.quick), easing: EASE.ui });
      return () => cancelAll(ty, op);
    }
    ty.value = 12; op.value = 0;
    ty.value = withDelay(MS.quick, withSpring(0, SPRING.lively));
    op.value = stayDelay(MS.quick, stayTiming(1, { duration: MS.quick, easing: EASE.ui }));
    return () => cancelAll(ty, op);
  }, [beatKey, reduced, ty, op]);

  const animStyle = useAnimatedStyle(() => ({ opacity: op.value, transform: [{ translateY: ty.value }] }));
  if (count === 0) return null;

  const evoCount = list.filter(w => Boolean(w.evolutionId)).length;
  const splitIndex = count === 4 ? 2 : 3;
  const renderCell = (w: SummitWeaponBadge, idx: number, compactGrid: boolean) => {
    const evolved = Boolean(w.evolutionId);
    const tint = evolved ? (w.evolutionAccent ?? COLORS.actionYellow) : '#E2E8F0';
    return (
      <View key={`${w.id}-${idx}`} testID={`summit-reel-weapon-${idx}`} style={[compactGrid ? st.weaponGridCell : st.weaponRowCard, evolved && { borderColor: tint, backgroundColor: 'rgba(245, 184, 0, 0.12)' }]}>
        {evolved && <View style={[st.weaponEvoTopGlow, { backgroundColor: tint }]} />}
        <View style={st.weaponCellTop}>
          <Icon name={w.evolutionIcon ?? w.icon} size={compactGrid ? 13 : 15} color={tint} noShadow />
          <View style={[st.weaponMiniLvPill, evolved && { backgroundColor: tint }]}>
            <Text style={[st.weaponMiniLvText, evolved && st.inkText]} numberOfLines={1}>{formatWeaponTier(w, compactGrid)}</Text>
          </View>
        </View>
        <Text style={compactGrid ? st.weaponGridName : st.weaponRowName} numberOfLines={1}>{w.name}</Text>
        {!compactGrid && w.evolutionName ? <Text style={[st.weaponRowEvo, { color: tint }]} numberOfLines={1}>✦ {w.evolutionName}</Text> : null}
      </View>
    );
  };

  return (
    <Animated.View style={[st.weaponShowcase, animStyle]} testID="summit-reel-weapons">
      <View style={st.weaponShowcaseHeader}>
        <Text style={st.weaponShowcaseLabel} numberOfLines={1}>{count === 1 ? 'SIGNATURE WEAPON' : `ARSENAL · ${count} WEAPONS`}</Text>
        {evoCount > 0 && <Text style={st.weaponEvoCountText} numberOfLines={1}>✦ {evoCount} EVOLVED</Text>}
      </View>
      {count === 1 ? (() => {
        const w = list[0];
        const evolved = Boolean(w.evolutionId);
        const tint = evolved ? (w.evolutionAccent ?? COLORS.actionYellow) : accentColor;
        return (
          <View testID="summit-reel-weapon-0" style={[st.weaponSoloPill, evolved && { borderColor: tint, backgroundColor: 'rgba(245, 184, 0, 0.14)' }]}>
            <View style={[st.weaponSoloIconBox, { borderColor: tint }]}><Icon name={w.evolutionIcon ?? w.icon} size={18} color={tint} noShadow /></View>
            <View style={st.flexMinZero}>
              <Text style={st.weaponSoloName} numberOfLines={1}>{w.name}</Text>
              {w.evolutionName ? <Text style={[st.weaponSoloEvo, { color: tint }]} numberOfLines={1}>✦ {w.evolutionName}</Text> : null}
            </View>
            <View style={[st.weaponLvPill, evolved && { backgroundColor: tint, borderColor: INK }]}>
              <Text style={[st.weaponLvText, evolved && st.inkText]} numberOfLines={1}>{formatWeaponTier(w)}</Text>
            </View>
          </View>
        );
      })() : count <= 3 ? (
        <View style={st.weaponStripRow}>{list.map((w, idx) => renderCell(w, idx, false))}</View>
      ) : (
        <View style={st.weaponGridWrap}>
          <View style={st.weaponStripRow}>{list.slice(0, splitIndex).map((w, idx) => renderCell(w, idx, true))}</View>
          <View style={st.weaponStripRow}>{list.slice(splitIndex).map((w, idx) => renderCell(w, splitIndex + idx, true))}</View>
        </View>
      )}
    </Animated.View>
  );
};

const KineticTitleSlam: React.FC<{
  title: string; badgeIcon: SummitCrewMemberRecap['titleBadgeIcon']; accentColor: string; beatKey: string; reduced: boolean;
}> = ({ title, badgeIcon, accentColor, beatKey, reduced }) => {
  const scale = useSharedValue(reduced ? 1 : SCALE.slam);
  const opacity = useSharedValue(0);
  const rot = useSharedValue(reduced ? -1.2 : -5.0);

  useEffect(() => {
    cancelAll(scale, opacity, rot);
    if (reduced) {
      scale.value = 1; rot.value = -1.2; opacity.value = 0;
      opacity.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
      return () => cancelAll(scale, opacity, rot);
    }
    scale.value = SCALE.slam; opacity.value = 0; rot.value = -5.0;
    scale.value = withDelay(OVERLAP.secondaryMs, withSpring(1, SPRING.lively));
    rot.value = withDelay(OVERLAP.secondaryMs, withSpring(-1.2, SPRING.lively));
    opacity.value = stayDelay(OVERLAP.secondaryMs, stayTiming(1, { duration: MS.feedback, easing: EASE.enter }));
    return () => cancelAll(scale, opacity, rot);
  }, [beatKey, reduced, scale, opacity, rot]);

  const slamStyle = useAnimatedStyle(() => ({ opacity: opacity.value, transform: [{ scale: scale.value }, { rotate: `${rot.value}deg` }] }));
  return (
    <Animated.View style={[st.titleSlamSticker, { backgroundColor: accentColor }, slamStyle]}>
      <View style={st.titleSlamIconWrap}><Icon name={badgeIcon} size={16} color={INK} /></View>
      <Text style={st.titleSlamText} numberOfLines={1}>{title}</Text>
    </Animated.View>
  );
};

const AnticipationRigBounce: React.FC<{ beatKey: string; reduced: boolean; children: React.ReactNode }> = ({ beatKey, reduced, children }) => {
  const sx = useSharedValue(1);
  const sy = useSharedValue(1);
  const ty = useSharedValue(0);

  useEffect(() => {
    cancelAll(sx, sy, ty);
    if (reduced) { sx.value = 1; sy.value = 1; ty.value = 0; return; }
    const sq = SQUASH_TIER.lively;
    const gather = volumeScale(sq.squashY, sq.conserve);
    const launch = volumeScale(sq.stretchY, sq.conserve);
    const bounce = (a: number, b: number, rest: number) =>
      withSequence(
        withTiming(a, { duration: PHASE.uiGatherMs, easing: EASE.anticipate }),
        withTiming(b, { duration: MS.feedback, easing: EASE.enter }),
        withSpring(rest, SPRING.playful),
      );
    sx.value = bounce(gather.scaleX, launch.scaleX, 1);
    sy.value = bounce(gather.scaleY, launch.scaleY, 1);
    ty.value = bounce(6, -12, 0);
    return () => cancelAll(sx, sy, ty);
  }, [beatKey, reduced, sx, sy, ty]);

  const style = useAnimatedStyle(() => ({ transform: [{ translateY: ty.value }, { scaleX: sx.value }, { scaleY: sy.value }] }));
  return <Animated.View style={style}>{children}</Animated.View>;
};

const STARBURST_SPIN_MS = IDLE_LOOP.primePeriodsMs[4] + IDLE_LOOP.primePeriodsMs[3];

const GoldenStarburst: React.FC<{ active: boolean; appActive: boolean; reduced: boolean }> = ({ active, appActive, reduced }) => {
  const spin = useSharedValue(0);
  const bloomScale = useSharedValue(reduced ? 1 : 0.35);
  const bloomOp = useSharedValue(0);

  useEffect(() => {
    cancelAll(spin, bloomScale, bloomOp);
    if (!active) { bloomScale.value = 0; bloomOp.value = 0; return; }
    if (reduced) {
      bloomScale.value = 1; spin.value = 0; bloomOp.value = 0;
      bloomOp.value = stayTiming(0.65, { duration: reducedFadeMs(MS.move), easing: EASE.ui });
      return () => cancelAll(spin, bloomScale, bloomOp);
    }
    // Decouple opacity from spring scale so opacity settles smoothly without bouncing (Disney #6).
    bloomScale.value = 0.35;
    bloomOp.value = 0;
    bloomScale.value = withSpring(1, SPRING.playful);
    bloomOp.value = stayTiming(0.65, { duration: MS.move, easing: EASE.ui });
    if (appActive) {
      spin.value = 0;
      spin.value = withRepeat(withTiming(360, { duration: STARBURST_SPIN_MS, easing: EASE.linear }), -1, false);
    }
    return () => { cancelAnimation(spin); cancelAnimation(bloomScale); cancelAnimation(bloomOp); };
  }, [active, appActive, reduced, spin, bloomScale, bloomOp]);

  const burstStyle = useAnimatedStyle(() => ({ opacity: bloomOp.value, transform: [{ scale: bloomScale.value }, { rotate: `${spin.value}deg` }] }));
  return (
    <Animated.View pointerEvents="none" style={[st.starburstWrap, burstStyle]}>
      <Svg width={290} height={290} viewBox="-145 -145 290 290">
        {STARBURST_RAYS.map(deg => <G key={deg} rotation={deg}><Polygon points="0,0 -13,-140 13,-140" fill="#FFE033" fillOpacity={0.18} /></G>)}
        <Circle cx={0} cy={0} r={86} fill="#F5B800" fillOpacity={0.18} />
        <Circle cx={0} cy={0} r={54} fill="#FFE033" fillOpacity={0.22} />
      </Svg>
    </Animated.View>
  );
};

const LiveSoundtrackPill: React.FC<{
  instrumentCount: number; accentColor: string; playing: boolean; appActive: boolean; reduced: boolean;
}> = ({ instrumentCount, accentColor, playing, appActive, reduced }) => {
  const pulse = useSharedValue(1);
  const glow = useSharedValue(0.92);

  useEffect(() => {
    cancelAll(pulse, glow);
    if (!playing || !appActive || reduced) { pulse.value = 1; glow.value = playing ? 0.92 : 0.68; return; }
    // Smooth C1 autoreversed drift within safe ambient bounds (zero ease-out turnaround kink).
    pulse.value = 1;
    glow.value = 0.82;
    pulse.value = withRepeat(withTiming(1 + IDLE_LOOP.uiAmbientScaleMax * 2, { duration: MS.hero, easing: EASE.drift }), -1, true);
    glow.value = withRepeat(withTiming(1, { duration: MS.hero, easing: EASE.drift }), -1, true);
    return () => { cancelAnimation(pulse); cancelAnimation(glow); };
  }, [playing, appActive, reduced, pulse, glow]);

  const iconStyle = useAnimatedStyle(() => ({ opacity: glow.value, transform: [{ scale: pulse.value }] }));
  const count = Math.max(0, Math.min(6, instrumentCount));
  const label = count <= 0 ? '♫ SOUNDTRACK LIVE' : count === 1 ? '♫ 1 INSTRUMENT LIVE' : `♫ ${count} INSTRUMENTS LIVE`;
  return (
    <View testID="summit-reel-soundtrack-pill" pointerEvents="none" style={[st.soundtrackPill, { borderColor: accentColor }, !playing && st.soundtrackPillPaused]}>
      <Animated.View style={[st.soundtrackIconWrap, iconStyle]}><Icon name="skoll/sound-waves" size={11} color={COLORS.actionYellow} noShadow /></Animated.View>
      <Text style={st.soundtrackPillText} numberOfLines={1}>{label}</Text>
    </View>
  );
};

const CrewRigLineup: React.FC<{
  rows: readonly (readonly SummitCrewMemberRecap[])[];
  mode: 'cold' | 'finale';
  isLargeCrew: boolean;
  rigSize: number;
  emoteNonce: number;
  beatKey: string;
  animate: boolean;
  reduced: boolean;
}> = ({ rows, mode, isLargeCrew, rigSize, emoteNonce, beatKey, animate, reduced }) => (
  <>
    {rows.map((row, rowIdx) => (
      <View key={`${mode}-row-${rowIdx}`} style={[mode === 'cold' ? st.coldCrewRow : st.finalePodiumRow, isLargeCrew && st.gap4]}>
        {row.map(member => {
          const rig = (
            <FighterAvatar
              character={member.fighter}
              size={rigSize}
              closeup="full"
              loadoutOverride={member.wardrobe}
              emote={getEmoteById(member.suggestedEmoteId)}
              emotePlayId={emoteNonce}
              emotion={member.suggestedEmotion}
              animate={animate}
            />
          );
          return (
            <View key={member.id} style={[mode === 'cold' ? st.coldCrewMember : st.finaleMemberSlot, isLargeCrew && st.gap3]}>
              <View style={[mode === 'cold' ? st.coldCrewHalo : st.finaleAvatarHalo, isLargeCrew && (mode === 'cold' ? st.coldCrewHaloCompact : st.finaleAvatarHaloCompact), { borderColor: member.color }]}>
                {mode === 'cold' ? <AnticipationRigBounce beatKey={beatKey} reduced={reduced}>{rig}</AnticipationRigBounce> : rig}
              </View>
              {mode === 'cold' ? (
                <View style={[st.crewTeasePill, isLargeCrew && st.crewTeasePillCompact]}>
                  <View style={[st.crewDot, { backgroundColor: member.color }]} />
                  <Text style={[st.crewTeaseName, isLargeCrew && st.text8_5]} numberOfLines={1}>{member.playerName}</Text>
                </View>
              ) : (
                <View style={[st.finaleMemberPlate, isLargeCrew && st.finaleMemberPlateCompact, { borderColor: member.color }]}>
                  <View style={st.finalePlateRow}>
                    <View style={[st.crewDot, { backgroundColor: member.color }]} />
                    <Text style={[st.finaleMemberName, isLargeCrew && st.text8_5]} numberOfLines={1}>{member.playerName}</Text>
                  </View>
                  <View style={st.finalePlateRow}>
                    <Icon name={member.titleBadgeIcon} size={isLargeCrew ? 8 : 10} color={member.color} noShadow />
                    <Text style={[st.finaleTitleTagText, isLargeCrew && st.finaleTitleTagTextCompact]} numberOfLines={1}>{member.title}</Text>
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </View>
    ))}
  </>
);

export function SummitHighlightReelModal({
  visible, recap, onClose, onOpenGroupPhoto,
}: SummitHighlightReelModalProps): React.ReactElement | null {
  const insets = useSafeAreaInsets();
  const { width: winW, height: winH } = useWindowDimensions();
  const reduced = useReducedMotion();
  const appActive = useAppActive();
  const { rendered, closing, backdropStyle, panelStyle, contentStyle } = useModalMotion(visible);

  const beats = useMemo(() => buildSummitReelBeats(recap), [recap]);
  const finaleBeatIndex = useMemo(() => beats.findIndex(b => b.kind === 'finale'), [beats]);
  const spotlightTotal = useMemo(() => beats.filter(b => b.kind === 'member_spotlight').length, [beats]);
  const ensembleSoundtrackWeapons = useMemo(() => toSoundtrackWeapons(recap.ensembleWeapons), [recap.ensembleWeapons]);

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
  const [prevAccent, setPrevAccent] = useState(beats[0]?.accentColor ?? '#F5B800');
  const [capability, setCapability] = useState<VideoCaptureCapability>(() => ({
    canRecordVideo: isOnDeviceVideoCaptureSupported(), canCaptureDomPng: Platform.OS === 'web', mimeType: null,
  }));

  const stageRef = useRef<View | null>(null);
  const recorderRef = useRef<LiveElementRecordingHandle | null>(null);
  const recordingRef = useRef(false);
  const finalizeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const beatTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastAccentRef = useRef(beats[0]?.accentColor ?? '#F5B800');
  const soundtrackRef = useRef<ReelSoundtrackSession | null>(null);
  const lastSoundtrackPausedRef = useRef<boolean | null>(null);
  const prevVisibleRef = useRef(false);
  const skipStaleBeatSyncRef = useRef(false);
  const latestFlagsRef = useRef({ playing, appActive, soundMuted, beatIndex });
  latestFlagsRef.current = { playing, appActive, soundMuted, beatIndex };

  const wipeProgress = useSharedValue(1);
  const slideX = useSharedValue(0);
  const slideOp = useSharedValue(1);
  const parallaxX = useSharedValue(0);
  const accentMorph = useSharedValue(1);
  const coldHeadlineScale = useSharedValue(1);

  const activeBeat = beats[Math.min(beatIndex, Math.max(0, beats.length - 1))] ?? beats[0];
  const soundtrackPaused = !playing || !appActive || soundMuted;

  useEffect(() => {
    if (!visible || Platform.OS !== 'web') return;
    let alive = true;
    void getVideoCaptureCapability().then(cap => { if (alive) setCapability(cap); });
    return () => { alive = false; };
  }, [visible]);

  const clearScheduledTimers = useCallback(() => {
    if (beatTimerRef.current !== null) { clearTimeout(beatTimerRef.current); beatTimerRef.current = null; }
    if (finalizeTimerRef.current !== null) { clearTimeout(finalizeTimerRef.current); finalizeTimerRef.current = null; }
  }, []);

  const stopActiveRecorder = useCallback((cancelOnly: boolean) => {
    const handle = recorderRef.current;
    recorderRef.current = null;
    recordingRef.current = false;
    setRecording(false);
    if (!handle) return null;
    if (cancelOnly) { handle.cancel(); return null; }
    return handle.stopAndExport();
  }, []);

  const disposeSoundtrack = useCallback(() => {
    const session = soundtrackRef.current;
    soundtrackRef.current = null;
    lastSoundtrackPausedRef.current = null;
    session?.dispose();
  }, []);

  useEffect(() => {
    const wasVisible = prevVisibleRef.current;
    prevVisibleRef.current = visible;
    if (!visible) {
      clearScheduledTimers();
      stopActiveRecorder(true);
      skipStaleBeatSyncRef.current = false;
      return;
    }
    const { beatIndex: curBeat, playing: curPlaying, soundMuted: curMuted } = latestFlagsRef.current;
    if ((!wasVisible && (curBeat !== 0 || !curPlaying || curMuted)) || (wasVisible && curBeat !== 0)) {
      skipStaleBeatSyncRef.current = true;
    }
    setBeatIndex(0); setDirection(1); setPlaying(true); setSoundMuted(false);
    setEmoteNonce(n => n + 1); setStatusNote(null); setRecordingFrames(0);
    const firstAccent = beats[0]?.accentColor ?? '#F5B800';
    setPrevAccent(firstAccent);
    lastAccentRef.current = firstAccent;
  }, [visible, recap, beats, clearScheduledTimers, stopActiveRecorder]);

  useEffect(() => {
    if (!visible) { disposeSoundtrack(); return; }
    if (!soundtrackRef.current) soundtrackRef.current = createReelSoundtrackSession();
    return () => disposeSoundtrack();
  }, [visible, disposeSoundtrack]);

  useEffect(() => () => {
    clearScheduledTimers();
    stopActiveRecorder(true);
    cancelAll(wipeProgress, slideX, slideOp, parallaxX, accentMorph, coldHeadlineScale);
  }, [clearScheduledTimers, stopActiveRecorder, wipeProgress, slideX, slideOp, parallaxX, accentMorph, coldHeadlineScale]);

  useEffect(() => {
    if (!visible || !activeBeat) return;
    if (activeBeat.accentColor !== lastAccentRef.current) {
      setPrevAccent(lastAccentRef.current);
      lastAccentRef.current = activeBeat.accentColor;
    }
    cancelAll(accentMorph, wipeProgress, slideX, slideOp, parallaxX, coldHeadlineScale);
    if (reduced) {
      accentMorph.value = 1; wipeProgress.value = 1; slideX.value = 0; parallaxX.value = 0; coldHeadlineScale.value = 1;
      slideOp.value = 0.25; slideOp.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
    } else {
      accentMorph.value = 0; accentMorph.value = stayTiming(1, { duration: MS.panel, easing: EASE.enter });
      wipeProgress.value = 0; wipeProgress.value = withTiming(1, { duration: MS.move, easing: EASE.enter });
      slideX.value = direction * 46; slideX.value = withSpring(0, SPRING.settle);
      parallaxX.value = direction * 22; parallaxX.value = withSpring(0, SPRING.heavy);
      slideOp.value = 0.08; slideOp.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      coldHeadlineScale.value = activeBeat.kind === 'cold_open' ? SCALE.reward : 1;
      if (activeBeat.kind === 'cold_open') coldHeadlineScale.value = withSpring(1, SPRING.lively);
    }
    if (recordingRef.current) {
      recorderRef.current?.refreshAssets();
      setStatusNote(`Recording ${beatIndex + 1}/${beats.length} · ${activeBeat.label}…`);
    }
  }, [visible, beatIndex, playbackEpoch, activeBeat, beats.length, direction, reduced, accentMorph, wipeProgress, slideX, slideOp, parallaxX, coldHeadlineScale]);

  useEffect(() => {
    if (!visible || !activeBeat) return;
    if (skipStaleBeatSyncRef.current) { skipStaleBeatSyncRef.current = false; return; }
    const session = soundtrackRef.current;
    if (!session) return;
    const { playing: isPlaying, appActive: isAppActive, soundMuted: isMuted } = latestFlagsRef.current;
    const isPaused = !isPlaying || !isAppActive || isMuted;
    lastSoundtrackPausedRef.current = isPaused;
    session.syncBeat(buildBeatSoundtrackInput(activeBeat, recap, ensembleSoundtrackWeapons, spotlightTotal, isPaused), { triggerStings: !isMuted });
    if (isAppActive && !isMuted && activeBeat.kind !== 'finale') safeSfx('whoosh');
  }, [visible, beatIndex, playbackEpoch, activeBeat, recap, ensembleSoundtrackWeapons, spotlightTotal]);

  useEffect(() => {
    if (!visible) { lastSoundtrackPausedRef.current = null; return; }
    const session = soundtrackRef.current;
    if (!session || lastSoundtrackPausedRef.current === null) return;
    if (lastSoundtrackPausedRef.current !== soundtrackPaused) {
      lastSoundtrackPausedRef.current = soundtrackPaused;
      session.setPaused(soundtrackPaused);
    }
    if (soundMuted) safeBandHalt();
  }, [visible, soundtrackPaused, soundMuted]);

  useEffect(() => {
    if (beatTimerRef.current !== null) { clearTimeout(beatTimerRef.current); beatTimerRef.current = null; }
    if (!visible || !playing || !appActive || !activeBeat) return;
    if (activeBeat.kind === 'finale') {
      if (recordingRef.current && finalizeTimerRef.current === null) {
        setStatusNote('Capturing Finale squad shot…');
        finalizeTimerRef.current = setTimeout(() => {
          finalizeTimerRef.current = null;
          void (async () => {
            const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
            setStatusNote('Finalizing highlight video…');
            const res = await stopActiveRecorder(false);
            if (!res) return;
            setStatusNote(res.ok && res.blob && res.mimeType
              ? (await deliverVideoBlob(res.blob, res.mimeType, `trioevo-summit-reel-${safeSeed}`, res.framesCaptured ?? 0)).message
              : res.message);
          })();
        }, FINALE_RECORD_HOLD_MS);
      }
      return;
    }
    beatTimerRef.current = setTimeout(() => {
      beatTimerRef.current = null;
      setDirection(1);
      setBeatIndex(prev => Math.min(beats.length - 1, prev + 1));
      setEmoteNonce(n => n + 1);
    }, Math.max(800, activeBeat.durationMs));
    return () => { if (beatTimerRef.current !== null) { clearTimeout(beatTimerRef.current); beatTimerRef.current = null; } };
  }, [visible, playing, playbackEpoch, appActive, activeBeat, beats.length, recap.seed, stopActiveRecorder]);

  const restartFromStart = useCallback((withClick = true) => {
    setDirection(1); setBeatIndex(0); setPlaying(true);
    setPlaybackEpoch(e => e + 1); setEmoteNonce(n => n + 1);
    if (withClick && !latestFlagsRef.current.soundMuted) safeSfx('click');
  }, []);

  const goToBeat = useCallback((targetIdx: number) => {
    if (recordingRef.current) return;
    const clamped = Math.max(0, Math.min(beats.length - 1, targetIdx));
    setDirection(clamped >= beatIndex ? 1 : -1);
    setBeatIndex(clamped);
    setEmoteNonce(n => n + 1);
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
  }, [beats.length, beatIndex]);

  const handlePrev = useCallback(() => goToBeat(beatIndex - 1), [goToBeat, beatIndex]);
  const handleNext = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex >= beats.length - 1) restartFromStart();
    else goToBeat(beatIndex + 1);
  }, [beatIndex, beats.length, restartFromStart, goToBeat]);

  const handleTogglePlay = useCallback(() => {
    if (recordingRef.current) return;
    if (beatIndex >= beats.length - 1) { restartFromStart(); return; }
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    setPlaying(p => !p);
  }, [beatIndex, beats.length, restartFromStart]);

  const handleToggleSoundMute = useCallback(() => {
    setSoundMuted(prev => { if (prev) safeSfx('click'); return !prev; });
  }, []);
  const handleReplay = useCallback(() => { if (!recordingRef.current) restartFromStart(); }, [restartFromStart]);

  const teardownAndRun = useCallback((cue: 'back' | 'confirm', fn?: () => void) => {
    if (!latestFlagsRef.current.soundMuted) safeSfx(cue);
    clearScheduledTimers(); stopActiveRecorder(true); disposeSoundtrack(); fn?.();
  }, [clearScheduledTimers, stopActiveRecorder, disposeSoundtrack]);
  const handleClose = useCallback(() => teardownAndRun('back', onClose), [teardownAndRun, onClose]);
  const handleOpenPhoto = useCallback(() => teardownAndRun('confirm', onOpenGroupPhoto), [teardownAndRun, onOpenGroupPhoto]);

  const handleShareCard = useCallback(async () => {
    if (sharingPng || recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    const stageEl = stageRef.current as unknown as HTMLElement | null;
    if (!stageEl) { setStatusNote('Stage is still loading — try again in a moment.'); return; }
    setSharingPng(true);
    setStatusNote('Capturing 9:16 Share Card…');
    try {
      const blob = await captureElementPngBlob(stageEl, 1080, 1920);
      if (!blob) { setStatusNote('PNG capture unavailable on this browser.'); return; }
      const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
      const crewSummary = recap.crew.map(m => `${m.playerName} (${m.title})`).join(' · ');
      const outcome = await shareImageBlob(blob, {
        title: `TrioEvo Starfall Summit · ${recap.headline}`,
        text: `${recap.headline} · ${recap.crewTagline} · ${crewSummary} (Ascent ${recap.ascent})`,
        fileName: `trioevo-summit-card-${safeSeed}.png`,
      });
      setStatusNote(outcome.message);
    } catch {
      setStatusNote('Could not share highlight card right now.');
    } finally {
      setSharingPng(false);
    }
  }, [sharingPng, recap]);

  const handleSaveVideo = useCallback(async () => {
    if (recordingRef.current) return;
    if (!latestFlagsRef.current.soundMuted) safeSfx('click');
    soundtrackRef.current?.prepareForVideoCapture();
    if (Platform.OS !== 'web') { setStatusNote('Video export is supported on Chrome & Edge Web — try Share Card PNG!'); return; }
    const cap = await getVideoCaptureCapability();
    setCapability(cap);
    if (!cap.canRecordVideo) { setStatusNote(cap.reason ?? 'Video export unavailable on this browser — try Share Card PNG!'); return; }
    const domEl = stageRef.current as unknown as HTMLElement | null;
    if (!domEl) { setStatusNote('Stage unavailable for video capture.'); return; }

    clearScheduledTimers();
    const safeSeed = recap.seed.replace(/[^a-zA-Z0-9_-]/g, '-');
    let lastFrameUiAt = 0;
    const handle = startLiveElementVideoRecording({
      element: domEl, fileBaseName: `trioevo-summit-reel-${safeSeed}`, width: 720, height: 1280, fps: 30, skipDelivery: true,
      onFrame: count => {
        const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
        if (count <= 1 || now - lastFrameUiAt >= 450) { lastFrameUiAt = now; setRecordingFrames(count); }
      },
    });
    if (!handle) { setStatusNote('Video recorder unavailable on this browser — try Share Card PNG!'); return; }

    recorderRef.current = handle;
    recordingRef.current = true;
    setRecording(true);
    setRecordingFrames(0);
    restartFromStart(false);
    setStatusNote(`Recording 1/${beats.length} · ${beats[0]?.label ?? 'REEL'}…`);
  }, [beats, clearScheduledTimers, recap.seed, restartFromStart]);

  const availW = Math.max(220, winW - Math.max(insets.left, insets.right) * 2 - 24);
  const availH = Math.max(300, winH - insets.top - insets.bottom - 216);
  const stageScale = Math.min(1, availW / STAGE_W, availH / STAGE_H);
  const segWidth = Math.max(18, Math.floor((STAGE_W - 28 - 4 * Math.max(0, beats.length - 1)) / Math.max(1, beats.length)));

  const prevGlowStyle = useAnimatedStyle(() => ({ opacity: (1 - accentMorph.value) * 0.42 }));
  const nextGlowStyle = useAnimatedStyle(() => ({ opacity: accentMorph.value * 0.42 }));
  const wipeSlashStyle = useAnimatedStyle(() => {
    const p = Math.max(0, Math.min(1, wipeProgress.value));
    return {
      opacity: Math.sin(Math.PI * p) * 0.92,
      transform: [{ translateX: direction === 1 ? -460 + p * 920 : 460 - p * 920 }, { rotate: '-14deg' }],
    };
  });
  const sceneSlideStyle = useAnimatedStyle(() => ({ opacity: slideOp.value, transform: [{ translateX: slideX.value }] }));
  const parallaxStyle = useAnimatedStyle(() => ({ transform: [{ translateX: parallaxX.value }] }));
  const coldHeadlineStyle = useAnimatedStyle(() => ({ transform: [{ scale: coldHeadlineScale.value }, { rotate: '-1.2deg' }] }));

  if (!rendered) return null;

  const activeBeatKey = `${activeBeat?.id ?? 'beat'}-${beatIndex}`;
  const rigsAnimate = appActive && !reduced && !closing;
  const displayCrew = recap.crew.slice(0, COOP_MAX_PLAYERS);
  const isLargeCrew = displayCrew.length >= 5;
  const crewRows = splitCrewRows(displayCrew);
  const activeInstrumentCount = activeBeat.kind === 'member_spotlight' || activeBeat.kind === 'greatest_hit_spotlight'
    ? countUniqueSoundtrackWeapons(toSoundtrackWeapons(activeBeat.member?.weapons), ensembleSoundtrackWeapons)
    : countUniqueSoundtrackWeapons(ensembleSoundtrackWeapons, ensembleSoundtrackWeapons);

  const pickRigSize = (s: readonly [number, number, number, number, number, number]) =>
    displayCrew.length <= 1 ? s[0] : displayCrew.length === 2 ? s[1] : displayCrew.length === 3 ? s[2]
      : displayCrew.length === 4 ? s[3] : displayCrew.length <= 6 ? s[4] : s[5];
  const coldRigSize = pickRigSize([112, 86, 72, 60, 48, 40]);
  const finaleRigSize = pickRigSize([118, 90, 74, 62, 44, 38]);

  const coldMetaBadges: readonly [string, string][] = [['ASCENT', `A${recap.ascent}`], ['FLOORS', `${recap.floorsCleared}/${recap.totalFloors}`], ['TIME', recap.totalDurationLabel]];
  const finaleStats: readonly [string, string][] = [['DAMAGE', formatBigNumber(recap.totalCrewDamage)], ['SETS', String(recap.totalCrewSets)], ['FLOORS', `${recap.floorsCleared}/${recap.totalFloors}`], ['ASCENT', `A${recap.ascent}`]];

  return (
    <MotionModal visible={rendered} interactive={!closing} transparent onRequestClose={handleClose} testID="summit-highlight-reel-modal">
      <View style={[st.backdrop, { paddingTop: insets.top + 6, paddingBottom: insets.bottom + 8, paddingLeft: Math.max(8, insets.left), paddingRight: Math.max(8, insets.right) }]} pointerEvents={closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, st.backdropScrim, backdropStyle]}>
          <PaperTextureLayer tone="walnut" opacity={0.35} />
        </Animated.View>

        <Animated.View style={[st.modalShell, panelStyle]}>
          <View style={st.topHeader}>
            <View style={st.topHeaderLeft}>
              <View style={st.liveDotBadge}><Icon name={recording ? 'delapouite/sparkles' : 'delapouite/theater'} size={14} color={INK} /></View>
              <Text style={st.topHeaderTitle} numberOfLines={1}>
                {recording ? `RECORDING REEL (${recordingFrames}f)` : recap.isCoop ? 'SUMMIT CREW HIGHLIGHT REEL' : 'SUMMIT HIGHLIGHT REEL'}
              </Text>
            </View>
            <View style={st.topHeaderActions}>
              <SpireTactilePressable testID="summit-reel-sound-toggle" small onPress={handleToggleSoundMute} style={[st.soundBtn, soundMuted && st.soundBtnMuted]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel={soundMuted ? 'Unmute highlight reel music' : 'Mute highlight reel music'} accessibilityState={{ selected: !soundMuted }}>
                <Icon name="delapouite/sound-on" size={14} color={soundMuted ? '#94A3B8' : INK} noShadow />
                {soundMuted && <View pointerEvents="none" style={st.soundMuteSlash} />}
              </SpireTactilePressable>
              <SpireTactilePressable testID="summit-reel-close" small onPress={handleClose} style={st.closeBtn} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Close highlight reel">
                <Icon name="lorc/cross-mark" size={14} color={INK} />
              </SpireTactilePressable>
            </View>
          </View>

          <Animated.View style={[st.bodyCenter, contentStyle]}>
            <View style={[st.stageViewport, { width: Math.round(STAGE_W * stageScale), height: Math.round(STAGE_H * stageScale) }]}>
              <View style={[st.stageScaleHost, { transform: [{ scale: stageScale }] }]}>
                <View ref={stageRef} collapsable={false} testID="summit-reel-stage" style={st.stageCanvas}>
                  <Animated.View pointerEvents="none" style={[st.accentGlowTop, { backgroundColor: prevAccent }, prevGlowStyle]} />
                  <Animated.View pointerEvents="none" style={[st.accentGlowTop, { backgroundColor: activeBeat.accentColor }, nextGlowStyle]} />
                  <Animated.View pointerEvents="none" style={[st.accentGlowBottom, { backgroundColor: activeBeat.accentColor }, nextGlowStyle]} />

                  <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, parallaxStyle]}>
                    <Svg width={STAGE_W} height={STAGE_H} viewBox={`0 0 ${STAGE_W} ${STAGE_H}`}>
                      <Line x1={0} y1={116} x2={STAGE_W} y2={116} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={0} y1={520} x2={STAGE_W} y2={520} stroke="#FFFFFF" strokeOpacity={0.06} strokeWidth={1} />
                      <Line x1={-30} y1={430} x2={390} y2={210} stroke={activeBeat.accentColor} strokeOpacity={0.14} strokeWidth={2} />
                      <Line x1={-30} y1={448} x2={390} y2={228} stroke="#FFDE00" strokeOpacity={0.08} strokeWidth={1.5} />
                      <Rect x={10} y={10} width={STAGE_W - 20} height={STAGE_H - 20} rx={18} fill="none" stroke="#FFFFFF" strokeOpacity={0.12} strokeWidth={1.5} />
                    </Svg>
                  </Animated.View>

                  <View style={st.storiesBar} testID="summit-reel-progress-bar">
                    {beats.map((b, idx) => (
                      <StorySegment key={b.id} index={idx} activeIndex={beatIndex} epoch={playbackEpoch} durationMs={b.durationMs} playing={playing} appActive={appActive} reduced={reduced} segWidth={segWidth} onSelect={goToBeat} />
                    ))}
                  </View>

                  <View style={st.stageTopBug}>
                    <View style={[st.actPill, { borderColor: activeBeat.accentColor }]}>
                      <Text style={st.actPillText} numberOfLines={1}>ACT 0{activeBeat.actNumber} · {activeBeat.label}</Text>
                    </View>
                    {!soundMuted
                      ? <LiveSoundtrackPill instrumentCount={activeInstrumentCount} accentColor={activeBeat.accentColor} playing={playing} appActive={appActive} reduced={reduced} />
                      : <Text style={st.seedBugText} numberOfLines={1}>A{recap.ascent} · {recap.seed}</Text>}
                  </View>

                  <View style={st.tapZonesOverlay} pointerEvents="box-none">
                    <Pressable testID="summit-reel-tap-prev" onPress={handlePrev} style={st.tapZoneLeft} accessibilityRole="button" accessibilityLabel="Previous highlight beat" />
                    <Pressable testID="summit-reel-tap-next" onPress={handleNext} style={st.tapZoneRight} accessibilityRole="button" accessibilityLabel="Next highlight beat" />
                  </View>

                  <Animated.View style={[st.sceneBody, sceneSlideStyle]} pointerEvents="none">
                    {activeBeat.kind === 'cold_open' && (
                      <View style={st.actCenter} testID="summit-reel-act-cold-open">
                        <View style={st.coldEyebrowRow}>
                          <Icon name={recap.won ? 'delapouite/falling-star' : 'lorc/mountaintop'} size={15} color={COLORS.actionYellow} />
                          <Text style={st.coldEyebrowText} numberOfLines={1}>{recap.isCoop ? 'STARFALL SUMMIT · CREW BROADCAST' : 'STARFALL SUMMIT · SOLO BROADCAST'}</Text>
                        </View>
                        <Animated.View style={[st.coldHeadlinePlate, coldHeadlineStyle]}><Text style={st.coldHeadlineText}>{recap.headline}</Text></Animated.View>
                        <Text style={st.coldSubheadline} numberOfLines={2}>{recap.crewTagline}</Text>

                        <View style={st.coldCrestWrap} testID="summit-reel-cold-crest">
                          {displayCrew.length <= 1 && displayCrew[0] ? (
                            <View style={[st.coldCrestRing, { borderColor: activeBeat.accentColor }]}>
                              <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                                <FighterAvatar character={displayCrew[0].fighter} size={coldRigSize} closeup="full" loadoutOverride={displayCrew[0].wardrobe} emote={getEmoteById('hero_bow')} emotePlayId={emoteNonce} emotion="confident" animate={rigsAnimate} />
                              </AnticipationRigBounce>
                            </View>
                          ) : (
                            <View style={isLargeCrew ? st.coldCrewGrid : st.fullWidth}>
                              <CrewRigLineup rows={crewRows} mode="cold" isLargeCrew={isLargeCrew} rigSize={coldRigSize} emoteNonce={emoteNonce} beatKey={activeBeatKey} animate={rigsAnimate} reduced={reduced} />
                            </View>
                          )}
                        </View>

                        <View style={st.metaBadgeRow}>
                          {coldMetaBadges.map(([label, val]) => (
                            <View key={label} style={st.metaBadge}>
                              <Text style={st.metaBadgeLabel}>{label}</Text>
                              <Text style={st.metaBadgeVal}>{val}</Text>
                            </View>
                          ))}
                        </View>
                      </View>
                    )}

                    {activeBeat.kind === 'member_spotlight' && activeBeat.member && (
                      <View style={st.actSpotlight} testID="summit-reel-act-spotlight">
                        <View style={st.spotlightIdentityRow}>
                          <View style={[st.spotlightColorBar, { backgroundColor: activeBeat.member.color }]} />
                          <View style={st.flexMinZero}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>{activeBeat.member.playerName}</Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>{activeBeat.member.fighter}{recap.isCoop ? ` · ${activeBeat.member.damageSharePct}% Crew DMG` : ''}</Text>
                          </View>
                        </View>
                        <View style={[st.heroRigStage, activeBeat.member.weapons.length >= 4 && st.heroRigStageCompact]}>
                          <View style={[st.heroRigHalo, activeBeat.member.weapons.length >= 4 && st.heroRigHaloCompact, { borderColor: activeBeat.member.color }]} />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar character={activeBeat.member.fighter} size={activeBeat.member.weapons.length >= 4 ? 110 : 126} closeup="full" loadoutOverride={activeBeat.member.wardrobe} emote={getEmoteById(activeBeat.member.suggestedEmoteId)} emotePlayId={emoteNonce} emotion={activeBeat.member.suggestedEmotion} animate={rigsAnimate} />
                          </AnticipationRigBounce>
                        </View>
                        <KineticTitleSlam title={activeBeat.member.title} badgeIcon={activeBeat.member.titleBadgeIcon} accentColor={activeBeat.member.color} beatKey={activeBeatKey} reduced={reduced} />
                        <Text style={st.spotlightCompliment} testID="summit-reel-compliment" numberOfLines={2}>{activeBeat.member.compliment}</Text>
                        <View style={[st.greatestHitCard, { borderLeftColor: activeBeat.member.color }]}>
                          <View style={st.greatestHitTopRow}>
                            <Text style={st.greatestHitLabel} numberOfLines={1}>{activeBeat.member.greatestHitLabel}</Text>
                            <Text style={st.greatestHitValue} numberOfLines={1}>{activeBeat.member.greatestHitValue}</Text>
                          </View>
                          <Text style={st.greatestHitDetail} numberOfLines={1}>{activeBeat.member.greatestHitDetail}</Text>
                        </View>
                        <View style={st.bentoRow}>
                          {activeBeat.member.keyStats.slice(0, 3).map((stat, idx) => (
                            <BentoStatChip key={`${stat.label}-${idx}`} label={stat.label} value={stat.value} accent={stat.accent ?? activeBeat.member?.color} index={idx} total={Math.min(3, activeBeat.member?.keyStats.length ?? 3)} beatKey={activeBeatKey} reduced={reduced} />
                          ))}
                        </View>
                        <WeaponArsenalShowcase weapons={activeBeat.member.weapons} accentColor={activeBeat.member.color} beatKey={activeBeatKey} reduced={reduced} />
                      </View>
                    )}

                    {activeBeat.kind === 'greatest_hit_spotlight' && activeBeat.moment && (
                      <View style={st.actSpotlight} testID="summit-reel-act-greatest-hit">
                        <View style={st.spotlightIdentityRow}>
                          <View style={[st.spotlightColorBar, { backgroundColor: activeBeat.moment.color }]} />
                          <View style={st.flexMinZero}>
                            <Text style={st.spotlightPlayerName} numberOfLines={1}>SIGNATURE MOMENT</Text>
                            <Text style={st.spotlightFighterSub} numberOfLines={1}>{activeBeat.moment.playerName} · {activeBeat.moment.fighter}</Text>
                          </View>
                        </View>
                        <View style={st.heroRigStage}>
                          <View style={[st.heroRigHalo, { borderColor: activeBeat.moment.color }]} />
                          <AnticipationRigBounce beatKey={activeBeatKey} reduced={reduced}>
                            <FighterAvatar character={activeBeat.moment.fighter} size={126} closeup="full" loadoutOverride={activeBeat.member?.wardrobe} emote={getEmoteById('muscle_flex')} emotePlayId={emoteNonce} emotion="fired_up" animate={rigsAnimate} />
                          </AnticipationRigBounce>
                        </View>
                        <KineticTitleSlam title={activeBeat.moment.headline} badgeIcon={activeBeat.moment.badgeIcon} accentColor={activeBeat.moment.color} beatKey={activeBeatKey} reduced={reduced} />
                        <View style={[st.soloMetricHero, { borderColor: activeBeat.moment.color }]}>
                          <Text style={st.soloMetricValue} numberOfLines={1}>{activeBeat.moment.metricValue}</Text>
                          <Text style={st.soloMetricDetail} numberOfLines={2}>{activeBeat.moment.detail}</Text>
                        </View>
                        {recap.greatestHitsTimeline.length > 1 && (
                          <View style={st.bentoRow}>
                            {recap.greatestHitsTimeline.slice(1, 3).map((m, idx) => (
                              <BentoStatChip key={m.id} label={m.headline} value={m.metricValue} accent={m.color} index={idx} total={Math.min(2, recap.greatestHitsTimeline.length - 1)} beatKey={activeBeatKey} reduced={reduced} />
                            ))}
                          </View>
                        )}
                      </View>
                    )}

                    {activeBeat.kind === 'finale' && (
                      <View style={st.actFinale} testID="summit-reel-act-finale">
                        <GoldenStarburst active appActive={appActive} reduced={reduced} />
                        <View style={st.finaleHeader}>
                          <Text style={st.finaleEyebrow} numberOfLines={1}>{recap.isCoop ? 'ALL-STAR CREW' : 'STARFALL CHAMPION'}</Text>
                          <Text style={st.finaleHeadline} numberOfLines={1}>{recap.headline}</Text>
                          <Text style={st.finaleTagline} numberOfLines={1}>{recap.crewTagline}</Text>
                        </View>
                        <View style={isLargeCrew ? st.finalePodiumGrid : st.finalePodium} testID="summit-reel-finale-lineup">
                          <CrewRigLineup rows={crewRows} mode="finale" isLargeCrew={isLargeCrew} rigSize={finaleRigSize} emoteNonce={emoteNonce} beatKey={activeBeatKey} animate={rigsAnimate} reduced={reduced} />
                        </View>
                        <View style={[st.damageBarCard, isLargeCrew && st.damageBarCardCompact]} testID="summit-reel-damage-share">
                          <View style={st.damageBarHeader}>
                            <Text style={st.damageBarLabel} numberOfLines={1}>{recap.isCoop ? 'CREW DAMAGE SHARE' : 'TOTAL SUMMIT OUTPUT'}</Text>
                            <Text style={st.damageBarTotal} numberOfLines={1}>{formatBigNumber(recap.totalCrewDamage)}</Text>
                          </View>
                          <View style={st.damageBarTrack}>
                            {recap.crew.map(m => <View key={m.id} style={[st.damageBarSeg, { flex: Math.max(isLargeCrew ? 4 : 8, m.damageSharePct), backgroundColor: m.color }]} />)}
                          </View>
                          <View style={[st.damageLegendRow, isLargeCrew && st.gap5]}>
                            {recap.crew.map(m => (
                              <View key={m.id} style={st.damageLegendItem}>
                                <View style={[st.crewDot, { backgroundColor: m.color }]} />
                                <Text style={[st.damageLegendText, isLargeCrew && st.text8]} numberOfLines={1}>
                                  {recap.isCoop ? `${m.playerName} ${m.damageSharePct}%` : `${m.playerName} · ${formatBigNumber(m.totalDamage)}`}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </View>
                        <View style={st.finaleStatsBar}>
                          {finaleStats.map(([label, val], idx) => (
                            <React.Fragment key={label}>
                              {idx > 0 && <View style={st.finaleStatDivider} />}
                              <View style={st.finaleStatCell}>
                                <Text style={st.finaleStatLabel}>{label}</Text>
                                <Text style={st.finaleStatVal}>{val}</Text>
                              </View>
                            </React.Fragment>
                          ))}
                        </View>
                      </View>
                    )}
                  </Animated.View>

                  <View style={st.stageWatermark} pointerEvents="none">
                    <Text style={st.watermarkText} numberOfLines={1}>TRIOEVO • STARFALL SUMMIT</Text>
                    <Text style={st.watermarkSeed} numberOfLines={1}>A{recap.ascent} · {recap.seed}</Text>
                  </View>

                  <Animated.View pointerEvents="none" style={[st.whipSlashOuter, { backgroundColor: activeBeat.accentColor }, wipeSlashStyle]}>
                    <View style={st.whipSlashEdge} />
                  </Animated.View>
                </View>
              </View>
            </View>

            <View style={st.playbackRow}>
              <SpireTactilePressable testID="summit-reel-prev" small disabled={recording} onPress={handlePrev} style={[st.ctrlBtn, recording && st.disabledBtn]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Previous beat">
                <Text style={st.ctrlBtnText}>◀</Text>
              </SpireTactilePressable>
              <SpireTactilePressable testID="summit-reel-play-pause" small disabled={recording} onPress={handleTogglePlay} style={[st.ctrlBtn, st.ctrlBtnWide, recording && st.disabledBtn]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel={playing ? 'Pause highlight reel' : 'Play highlight reel'}>
                <Text style={st.ctrlBtnText} numberOfLines={1}>{beatIndex >= beats.length - 1 ? '↺ Replay' : playing ? '❚❚ Pause' : '▶ Play'}</Text>
              </SpireTactilePressable>
              <SpireTactilePressable testID="summit-reel-next" small disabled={recording} onPress={handleNext} style={[st.ctrlBtn, recording && st.disabledBtn]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Next beat">
                <Text style={st.ctrlBtnText}>▶</Text>
              </SpireTactilePressable>
              {finaleBeatIndex >= 0 && (
                <SpireTactilePressable testID="summit-reel-jump-finale" small disabled={recording} onPress={() => goToBeat(finaleBeatIndex)} style={[st.jumpPill, beatIndex === finaleBeatIndex && st.jumpPillActive, recording && st.disabledBtn]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Jump to All-Star Crew Finale">
                  <Icon name="delapouite/falling-star" size={12} color={beatIndex === finaleBeatIndex ? INK : COLORS.actionYellow} />
                  <Text style={[st.jumpPillText, beatIndex === finaleBeatIndex && st.inkText]} numberOfLines={1}>Finale</Text>
                </SpireTactilePressable>
              )}
              <SpireTactilePressable testID="summit-reel-replay" small disabled={recording} onPress={handleReplay} style={[st.ctrlBtn, recording && st.disabledBtn]} hitSlop={HIT_SLOP} accessibilityRole="button" accessibilityLabel="Replay from beginning">
                <Icon name="lorc/return-arrow" size={13} color={COLORS.canvasWhite} />
              </SpireTactilePressable>
            </View>

            {statusNote ? <Text style={st.statusNote} testID="summit-reel-status-note" numberOfLines={2}>{statusNote}</Text> : null}

            <View style={st.actionBar}>
              <StitchedButton testID="summit-reel-open-photo" variant="gold" size="md" fullWidth staples icon="delapouite/sparkles" label="Take Crew Photo" onPress={handleOpenPhoto} accessibilityLabel="Take Crew Photo" />
              <View style={st.secondaryBtnRow}>
                <StitchedButton testID="summit-reel-save-video" variant={!capability.canRecordVideo && Platform.OS === 'web' ? 'dark' : 'teal'} size="sm" fullWidth disabled={recording} icon="delapouite/theater" label={recording ? `Recording ${beatIndex + 1}/${beats.length}…` : 'Save Video'} onPress={() => void handleSaveVideo()} accessibilityLabel="Save Video" style={{ flex: 1 }} />
                <StitchedButton testID="summit-reel-share-card" variant="cream" size="sm" fullWidth disabled={sharingPng || recording} icon="delapouite/post-stamp" label={sharingPng ? 'Capturing…' : 'Share Card'} onPress={() => void handleShareCard()} accessibilityLabel="Share Card" style={{ flex: 1 }} />
              </View>
            </View>
          </Animated.View>
        </Animated.View>
      </View>
    </MotionModal>
  );
}

export default SummitHighlightReelModal;

const st = StyleSheet.create({
  fullWidth: { width: '100%' },
  flexMinZero: { flex: 1, minWidth: 0 },
  inkText: { color: INK },
  gap3: { gap: 3 }, gap4: { gap: 4 }, gap5: { gap: 5 },
  text8: { fontSize: 8 }, text8_5: { fontSize: 8.5 },

  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  backdropScrim: { backgroundColor: 'rgba(26, 20, 15, 0.94)' },
  modalShell: { width: '100%', maxWidth: 420, alignItems: 'center' },
  topHeader: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, paddingHorizontal: 4, gap: 8 },
  topHeaderLeft: { flexDirection: 'row', alignItems: 'center', flex: 1, minWidth: 0, gap: 8 },
  topHeaderActions: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 0 },
  liveDotBadge: { width: 26, height: 26, borderRadius: 8, backgroundColor: PAPER.gold, borderWidth: 1.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center' },
  topHeaderTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', letterSpacing: 1, color: PAPER.cream },
  soundBtn: { width: 30, height: 30, borderRadius: 9, backgroundColor: PAPER.gold, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.goldEdge, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  soundBtnMuted: { backgroundColor: PAPER.walnutSurface, borderColor: PAPER.walnutBorder },
  soundMuteSlash: { position: 'absolute', width: 18, height: 2.5, borderRadius: 2, backgroundColor: PAPER.crimson, transform: [{ rotate: '-45deg' }] },
  closeBtn: { width: 30, height: 30, borderRadius: 9, backgroundColor: PAPER.cream, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, alignItems: 'center', justifyContent: 'center' },
  bodyCenter: { width: '100%', alignItems: 'center' },

  stageViewport: { overflow: 'hidden', borderRadius: 20, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: PAPER.goldDark, backgroundColor: STAGE_BG, ...PAPER_SHADOW.lg },
  stageScaleHost: { width: STAGE_W, height: STAGE_H },
  stageCanvas: { width: STAGE_W, height: STAGE_H, backgroundColor: STAGE_BG, overflow: 'hidden', position: 'relative' },
  accentGlowTop: { position: 'absolute', top: -110, left: -60, width: 340, height: 340, borderRadius: 170 },
  accentGlowBottom: { position: 'absolute', bottom: -150, right: -70, width: 310, height: 310, borderRadius: 155 },
  whipSlashOuter: { position: 'absolute', top: -80, left: 110, width: 110, height: STAGE_H + 160, zIndex: 40, borderLeftWidth: 4, borderRightWidth: 4, borderColor: INK },
  whipSlashEdge: { position: 'absolute', top: 0, bottom: 0, right: 6, width: 14, backgroundColor: COLORS.actionYellow },

  storiesBar: { position: 'absolute', top: 12, left: 14, right: 14, flexDirection: 'row', gap: 4, zIndex: 30 },
  segTrack: { height: 4, borderRadius: 2, backgroundColor: 'rgba(255, 255, 255, 0.24)', overflow: 'hidden' },
  segFill: { height: 4, borderRadius: 2, backgroundColor: COLORS.actionYellow },

  stageTopBug: { position: 'absolute', top: 24, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, zIndex: 25 },
  actPill: { backgroundColor: 'rgba(11, 16, 32, 0.85)', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, flexShrink: 1 },
  actPillText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.7, color: COLORS.canvasWhite },
  soundtrackPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(11, 16, 32, 0.88)', borderWidth: 1.5, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 3, flexShrink: 1, maxWidth: 164 },
  soundtrackPillPaused: { opacity: 0.72 },
  soundtrackIconWrap: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  soundtrackPillText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', letterSpacing: 0.45, color: COLORS.actionYellow },
  seedBugText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 10, fontWeight: '700', color: 'rgba(255, 255, 255, 0.72)' },

  tapZonesOverlay: { position: 'absolute', top: 44, bottom: 34, left: 0, right: 0, flexDirection: 'row', zIndex: 20 },
  tapZoneLeft: { width: '32%', height: '100%' },
  tapZoneRight: { width: '68%', height: '100%' },
  sceneBody: { flex: 1, paddingTop: 52, paddingBottom: 32, paddingHorizontal: 16, justifyContent: 'center' },

  actCenter: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 },
  coldEyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: 'rgba(255, 255, 255, 0.1)', borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5, borderWidth: 1, borderColor: 'rgba(255, 222, 0, 0.35)' },
  coldEyebrowText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 10, fontWeight: '800', letterSpacing: 1.1, color: COLORS.actionYellow },
  coldHeadlinePlate: { backgroundColor: COLORS.actionYellow, borderWidth: 3, borderColor: INK, borderRadius: 14, paddingHorizontal: 16, paddingVertical: 12, width: '100%', alignItems: 'center' },
  coldHeadlineText: { fontFamily: DISPLAY_FONT, fontSize: 28, fontWeight: '900', lineHeight: 32, letterSpacing: 1, color: INK, textAlign: 'center' },
  coldSubheadline: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', lineHeight: 18, color: '#E2E8F0', textAlign: 'center', paddingHorizontal: 6 },
  coldCrestWrap: { width: '100%', alignItems: 'center', justifyContent: 'center', marginVertical: 4 },
  coldCrestRing: { width: 148, height: 148, borderRadius: 74, borderWidth: 3, backgroundColor: 'rgba(21, 27, 46, 0.85)', alignItems: 'center', justifyContent: 'center' },
  coldCrewGrid: { width: '100%', gap: 8 },
  coldCrewRow: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 6 },
  coldCrewMember: { flex: 1, minWidth: 0, alignItems: 'center', gap: 5 },
  coldCrewHalo: { borderRadius: 999, borderWidth: 2, padding: 4, backgroundColor: 'rgba(21, 27, 46, 0.82)', alignItems: 'center', justifyContent: 'center' },
  coldCrewHaloCompact: { padding: 2.5 },
  metaBadgeRow: { flexDirection: 'row', gap: 8, width: '100%' },
  metaBadge: { flex: 1, backgroundColor: CARD_DARK, borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.16)', paddingVertical: 8, paddingHorizontal: 6, alignItems: 'center' },
  metaBadgeLabel: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '700', color: '#94A3B8', letterSpacing: 0.8 },
  metaBadgeVal: { fontFamily: MONO_FONT, fontSize: 14, fontWeight: '900', color: COLORS.canvasWhite, marginTop: 2 },
  crewTeasePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: 'rgba(255, 255, 255, 0.12)', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3, maxWidth: '100%' },
  crewTeasePillCompact: { gap: 3, paddingHorizontal: 5, paddingVertical: 2 },
  crewDot: { width: 7, height: 7, borderRadius: 4, flexShrink: 0 },
  crewTeaseName: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: COLORS.canvasWhite },

  actSpotlight: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 2, gap: 4 },
  spotlightIdentityRow: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9 },
  spotlightColorBar: { width: 5, height: 32, borderRadius: 3 },
  spotlightPlayerName: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  spotlightFighterSub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: '#CBD5E1' },
  heroRigStage: { width: 146, height: 136, alignItems: 'center', justifyContent: 'center', position: 'relative' },
  heroRigStageCompact: { width: 130, height: 118 },
  heroRigHalo: { position: 'absolute', width: 132, height: 132, borderRadius: 66, borderWidth: 2.5, backgroundColor: 'rgba(15, 23, 42, 0.72)' },
  heroRigHaloCompact: { width: 116, height: 116, borderRadius: 58 },
  titleSlamSticker: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderWidth: 2.5, borderColor: INK, borderRadius: 11, paddingHorizontal: 13, paddingVertical: 5, maxWidth: '100%' },
  titleSlamIconWrap: { width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(255, 255, 255, 0.78)', alignItems: 'center', justifyContent: 'center' },
  titleSlamText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', letterSpacing: 0.7, color: INK },
  spotlightCompliment: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#FEF3C7', textAlign: 'center', lineHeight: 15, paddingHorizontal: 4 },
  greatestHitCard: { width: '100%', backgroundColor: CARD_LIGHT, borderRadius: 12, borderWidth: 2, borderColor: INK, borderLeftWidth: 6, paddingHorizontal: 10, paddingVertical: 6 },
  greatestHitTopRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
  greatestHitLabel: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.8, color: '#57534E' },
  greatestHitValue: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 20, fontWeight: '900', color: INK },
  greatestHitDetail: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#292524', marginTop: 1 },
  soloMetricHero: { width: '100%', backgroundColor: CARD_LIGHT, borderRadius: 16, borderWidth: 3, padding: 14, alignItems: 'center' },
  soloMetricValue: { fontFamily: MONO_FONT, fontSize: 34, fontWeight: '900', color: INK, letterSpacing: 0.5 },
  soloMetricDetail: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '700', color: '#292524', textAlign: 'center', marginTop: 4 },

  bentoRow: { width: '100%', flexDirection: 'row', gap: 6 },
  bentoChip: { flex: 1, backgroundColor: CARD_DARK, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.16)', paddingHorizontal: 7, paddingVertical: 5, overflow: 'hidden' },
  bentoAccentRail: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  bentoLabel: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '800', letterSpacing: 0.5, color: '#94A3B8', marginTop: 2 },
  bentoValue: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: '900', color: COLORS.canvasWhite, marginTop: 1 },

  weaponShowcase: { width: '100%', gap: 4 },
  weaponShowcaseHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 2 },
  weaponShowcaseLabel: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', letterSpacing: 0.9, color: '#94A3B8' },
  weaponEvoCountText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '900', letterSpacing: 0.6, color: '#FFE033' },
  weaponSoloPill: { width: '100%', flexDirection: 'row', alignItems: 'center', gap: 9, backgroundColor: CARD_DARK, borderRadius: 11, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.2)', paddingHorizontal: 10, paddingVertical: 7 },
  weaponSoloIconBox: { width: 30, height: 30, borderRadius: 8, borderWidth: 1.5, backgroundColor: 'rgba(11, 16, 32, 0.85)', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  weaponSoloName: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '900', color: COLORS.canvasWhite },
  weaponSoloEvo: { fontFamily: MONO_FONT, fontSize: 9, fontWeight: '800', marginTop: 1 },
  weaponLvPill: { backgroundColor: 'rgba(255, 255, 255, 0.14)', borderRadius: 999, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.24)', paddingHorizontal: 8, paddingVertical: 3, flexShrink: 0 },
  weaponLvText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: COLORS.canvasWhite },
  weaponGridWrap: { width: '100%', gap: 5 },
  weaponStripRow: { width: '100%', flexDirection: 'row', gap: 5 },
  weaponRowCard: { flex: 1, flexShrink: 1, minWidth: 0, backgroundColor: CARD_DARK, borderRadius: 10, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.16)', paddingHorizontal: 7, paddingVertical: 6, gap: 3, overflow: 'hidden' },
  weaponGridCell: { flex: 1, flexShrink: 1, minWidth: 0, backgroundColor: CARD_DARK, borderRadius: 9, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.16)', paddingHorizontal: 6, paddingVertical: 5, gap: 2, overflow: 'hidden' },
  weaponEvoTopGlow: { position: 'absolute', top: 0, left: 0, right: 0, height: 2.5 },
  weaponCellTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 4 },
  weaponMiniLvPill: { backgroundColor: 'rgba(255, 255, 255, 0.14)', borderRadius: 5, paddingHorizontal: 4, paddingVertical: 1, flexShrink: 0 },
  weaponMiniLvText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 8, fontWeight: '900', color: '#E2E8F0' },
  weaponRowName: { fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '800', color: COLORS.canvasWhite },
  weaponGridName: { fontFamily: BODY_FONT, fontSize: 9.5, fontWeight: '800', color: COLORS.canvasWhite },
  weaponRowEvo: { fontFamily: MONO_FONT, fontSize: 8, fontWeight: '800' },

  actFinale: { flex: 1, alignItems: 'center', justifyContent: 'space-between', paddingVertical: 4, position: 'relative' },
  starburstWrap: { position: 'absolute', top: 28, width: 290, height: 290, alignItems: 'center', justifyContent: 'center' },
  finaleHeader: { alignItems: 'center', gap: 2 },
  finaleEyebrow: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 1.4, color: COLORS.actionYellow },
  finaleHeadline: { fontFamily: DISPLAY_FONT, fontSize: 22, fontWeight: '900', color: COLORS.canvasWhite, textAlign: 'center' },
  finaleTagline: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: '#CBD5E1', textAlign: 'center' },
  finalePodium: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 5, paddingTop: 4 },
  finalePodiumGrid: { width: '100%', gap: 6, paddingTop: 2 },
  finalePodiumRow: { width: '100%', flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 5 },
  finaleMemberSlot: { flex: 1, minWidth: 0, alignItems: 'center', justifyContent: 'flex-end', gap: 5 },
  finaleAvatarHalo: { borderRadius: 999, borderWidth: 2, padding: 3, backgroundColor: 'rgba(15, 23, 42, 0.72)', alignItems: 'center', justifyContent: 'center' },
  finaleAvatarHaloCompact: { padding: 2 },
  finaleMemberPlate: { width: '100%', backgroundColor: CARD_DARK, borderRadius: 9, borderWidth: 1.5, paddingHorizontal: 5, paddingVertical: 4, alignItems: 'center', gap: 2 },
  finaleMemberPlateCompact: { borderRadius: 7, paddingHorizontal: 3, paddingVertical: 2, gap: 1 },
  finalePlateRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, maxWidth: '100%' },
  finaleMemberName: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 10.5, fontWeight: '900', color: COLORS.canvasWhite },
  finaleTitleTagText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 7.5, fontWeight: '900', color: '#FDE68A', letterSpacing: 0.2 },
  finaleTitleTagTextCompact: { fontSize: 6.5, letterSpacing: 0.1 },

  damageBarCard: { width: '100%', backgroundColor: 'rgba(21, 27, 46, 0.92)', borderRadius: 12, borderWidth: 1.5, borderColor: 'rgba(255, 255, 255, 0.2)', padding: 10, gap: 6 },
  damageBarCardCompact: { padding: 7, gap: 4 },
  damageBarHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  damageBarLabel: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '800', letterSpacing: 0.8, color: '#CBD5E1' },
  damageBarTotal: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: COLORS.actionYellow },
  damageBarTrack: { width: '100%', height: 10, borderRadius: 5, overflow: 'hidden', flexDirection: 'row', backgroundColor: '#1E293B', gap: 2 },
  damageBarSeg: { height: '100%', borderRadius: 3 },
  damageLegendRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  damageLegendItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  damageLegendText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '700', color: '#E2E8F0' },

  finaleStatsBar: { width: '100%', flexDirection: 'row', alignItems: 'center', backgroundColor: 'rgba(255, 255, 255, 0.08)', borderRadius: 12, borderWidth: 1, borderColor: 'rgba(255, 255, 255, 0.16)', paddingVertical: 8, paddingHorizontal: 6 },
  finaleStatCell: { flex: 1, alignItems: 'center' },
  finaleStatDivider: { width: 1, height: 22, backgroundColor: 'rgba(255, 255, 255, 0.16)' },
  finaleStatLabel: { fontFamily: MONO_FONT, fontSize: 8.5, fontWeight: '700', color: '#94A3B8' },
  finaleStatVal: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: COLORS.canvasWhite, marginTop: 1 },

  stageWatermark: { position: 'absolute', bottom: 10, left: 16, right: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  watermarkText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '900', letterSpacing: 1.2, color: 'rgba(255, 255, 255, 0.65)' },
  watermarkSeed: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 9.5, fontWeight: '700', color: 'rgba(255, 222, 0, 0.72)' },

  playbackRow: { width: '100%', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, marginTop: 8 },
  ctrlBtn: { height: 32, minWidth: 34, paddingHorizontal: 8, borderRadius: 9, backgroundColor: PAPER.walnutSurface, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.walnutBorder, alignItems: 'center', justifyContent: 'center' },
  ctrlBtnWide: { paddingHorizontal: 12 },
  ctrlBtnText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.cream },
  jumpPill: { height: 32, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, borderRadius: 9, backgroundColor: PAPER.walnutSurface, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.walnutBorder },
  jumpPillActive: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  jumpPillText: { flexShrink: 1, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: PAPER.creamDeep },
  statusNote: { marginTop: 5, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.goldLight, textAlign: 'center', paddingHorizontal: 8 },
  actionBar: { width: '100%', gap: 7, marginTop: 8 },
  secondaryBtnRow: { width: '100%', flexDirection: 'row', gap: 8 },
  disabledBtn: { opacity: 0.55 },
});
