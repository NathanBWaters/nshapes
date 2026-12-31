/**
 * Depth-layered papercraft standee huddle for multi-foe Endless waves (2 foes at F7+, 3 at F18+, scaling up!).
 *
 *  - Single foe: renders plain `EnemyAvatar` (zero extra overhead for Floors 1–6).
 *  - Multi-foe: shows surviving characters together so you instantly see the full remaining team. The active
 *    speaker / current fight target stands in front on the left; partners peek over its shoulder in staggered depth.
 *  - Mid-wave KO tumble (`koMemberIndex`): when a front enemy's HP hits 0 mid-wave, it flips to its
 *    `defeated` KO pose (`hp = 0`), recoils right with a crisp papercraft tilt (`+16 deg`) and fades out
 *    (`MS.move`, `EASE.exit`), and then the next enemy hops forward into the front spot (`SPRING.lively`)!
 *  - Battery & perf safe: GPU-composited `transform`/`opacity` only; in Shop/End all standees run
 *    static lightweight mode (0 frame loops); in Fight back-row partners run `quiet` while idle.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { EnemyAvatar } from '@/components/enemies';
import { INK, TactilePressable } from '@/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING, stayTiming } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { LabEnemyMember } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
const MAX_VISIBLE_STANDEES = 4;

interface SlotPose {
  x: number;
  y: number;
  scale: number;
  opacity: number;
  zIndex: number;
}

/** Staggered papercraft standee positions by rank relative to the front speaker / target (`rank 0`). */
function poseForRank(rank: number, visibleCount: number, standeeSize: number, stageWidth?: number): SlotPose {
  if (rank <= 0) {
    if (visibleCount === 1 && stageWidth && stageWidth > standeeSize) {
      return {
        x: Math.round((stageWidth - standeeSize) * 0.42),
        y: 0,
        scale: 1.1,
        opacity: 1,
        zIndex: 20,
      };
    }
    return { x: 0, y: 0, scale: 1, opacity: 1, zIndex: 20 };
  }
  if (visibleCount === 2) {
    return {
      x: Math.round(standeeSize * 0.44),
      y: -Math.round(standeeSize * 0.18),
      scale: 0.8,
      opacity: 0.92,
      zIndex: 10,
    };
  }
  if (visibleCount === 3) {
    if (rank === 1) {
      return {
        x: Math.round(standeeSize * 0.34),
        y: -Math.round(standeeSize * 0.24),
        scale: 0.78,
        opacity: 0.92,
        zIndex: 12,
      };
    }
    return {
      x: Math.round(standeeSize * 0.54),
      y: -Math.round(standeeSize * 0.05),
      scale: 0.72,
      opacity: 0.86,
      zIndex: 8,
    };
  }
  // 4+ foes: tidy layered fan behind the front speaker
  if (rank === 1) {
    return {
      x: Math.round(standeeSize * 0.28),
      y: -Math.round(standeeSize * 0.25),
      scale: 0.75,
      opacity: 0.92,
      zIndex: 14,
    };
  }
  if (rank === 2) {
    return {
      x: Math.round(standeeSize * 0.5),
      y: -Math.round(standeeSize * 0.15),
      scale: 0.7,
      opacity: 0.86,
      zIndex: 10,
    };
  }
  return {
    x: Math.round(standeeSize * 0.6),
    y: Math.round(standeeSize * 0.02),
    scale: 0.66,
    opacity: 0.8,
    zIndex: 6,
  };
}

interface MemberStandeeProps {
  member: LabEnemyMember;
  memberIdx: number;
  rank: number;
  visibleCount: number;
  standeeSize: number;
  stageWidth: number;
  mode: 'shop' | 'fight' | 'end';
  hp?: number;
  maxHp?: number;
  hitReactionNonce?: number;
  lastHitDamage?: number | null;
  isKnockingOut?: boolean;
  reduced: boolean;
  onPress?: () => void;
  testID?: string;
}

const SquadMemberStandee: React.FC<MemberStandeeProps> = memo(function SquadMemberStandee({
  member,
  rank,
  visibleCount,
  standeeSize,
  stageWidth,
  mode,
  hp,
  maxHp,
  hitReactionNonce,
  lastHitDamage,
  isKnockingOut = false,
  reduced,
  onPress,
  testID,
}) {
  const pose = poseForRank(rank, visibleCount, standeeSize, stageWidth);
  const tx = useSharedValue(pose.x);
  const ty = useSharedValue(pose.y);
  const sc = useSharedValue(pose.scale);
  const rot = useSharedValue(0);
  const op = useSharedValue(pose.opacity);
  const firstMountRef = React.useRef(true);

  useEffect(() => {
    if (isKnockingOut) {
      if (IS_TEST || reduced) {
        rot.value = 0;
        op.value = stayTiming(0.25, { duration: MS.feedback, easing: EASE.ui });
        return () => cancelAnimation(op);
      }
      // Crisp papercraft KO tumble-off: quick recoil kick, ease-out arc right, tilt & clean fade to 0 before handoff!
      const kickMs = Math.round(MS.feedback * 0.65);
      const exitDuration = MS.quick + 40;
      tx.value = withSequence(
        withTiming(pose.x + Math.round(standeeSize * 0.14), { duration: kickMs, easing: EASE.enter }),
        withTiming(pose.x + Math.round(standeeSize * 0.38), { duration: exitDuration, easing: EASE.enter })
      );
      ty.value = withSequence(
        withTiming(pose.y - Math.round(standeeSize * 0.14), { duration: kickMs, easing: EASE.enter }),
        withTiming(pose.y + Math.round(standeeSize * 0.08), { duration: exitDuration, easing: EASE.enter })
      );
      rot.value = withTiming(16, { duration: kickMs + exitDuration, easing: EASE.enter });
      sc.value = withSequence(
        withTiming(1.07, { duration: kickMs, easing: EASE.enter }),
        withTiming(0.82, { duration: exitDuration, easing: EASE.enter })
      );
      op.value = stayTiming(0, { duration: kickMs + exitDuration, easing: EASE.enterSoft });
      return () => {
        cancelAnimation(tx);
        cancelAnimation(ty);
        cancelAnimation(rot);
        cancelAnimation(sc);
        cancelAnimation(op);
      };
    }

    if (firstMountRef.current || IS_TEST) {
      firstMountRef.current = false;
      tx.value = pose.x;
      ty.value = pose.y;
      sc.value = pose.scale;
      rot.value = 0;
      op.value = pose.opacity;
      return;
    }
    if (reduced) {
      tx.value = pose.x;
      ty.value = pose.y;
      sc.value = pose.scale;
      rot.value = 0;
      op.value = stayTiming(pose.opacity, { duration: MS.feedback, easing: EASE.ui });
      return () => cancelAnimation(op);
    }
    rot.value = 0;
    if (rank === 0) {
      // Hero beat: incoming speaker / next target hops forward on a crisp papercraft arc and settles with spring!
      const hopPeak = pose.y - Math.max(10, Math.round(standeeSize * 0.17));
      const riseMs = Math.round(MS.quick * 0.52);
      tx.value = withSpring(pose.x, SPRING.lively);
      ty.value = withSequence(
        withTiming(hopPeak, { duration: riseMs, easing: EASE.enter }),
        withSpring(pose.y, SPRING.lively)
      );
      sc.value = withSequence(
        withTiming(1.09, { duration: riseMs, easing: EASE.enter }),
        withSpring(pose.scale, SPRING.snappy)
      );
      op.value = stayTiming(pose.opacity, { duration: MS.feedback, easing: EASE.ui });
    } else {
      // Support beat: outgoing / shifting partners tuck smoothly into the huddle!
      const cfg = { duration: MS.move, easing: EASE.move };
      tx.value = withTiming(pose.x, cfg);
      ty.value = withTiming(pose.y, cfg);
      sc.value = withTiming(pose.scale, cfg);
      op.value = stayTiming(pose.opacity, { duration: MS.quick, easing: EASE.ui });
    }
    return () => {
      cancelAnimation(tx);
      cancelAnimation(ty);
      cancelAnimation(rot);
      cancelAnimation(sc);
      cancelAnimation(op);
    };
  }, [isKnockingOut, pose.x, pose.y, pose.scale, pose.opacity, rank, reduced, standeeSize, tx, ty, rot, sc, op]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { rotate: `${rot.value}deg` },
      { scale: sc.value },
    ],
  }));

  const isFight = mode === 'fight';
  // In sequential combat, ONLY the active front target (rank 0) displays damage wear/flinching;
  // partners standing behind stay pristine until they hop up to take hits!
  const effectiveHp = isKnockingOut ? 0 : isFight && rank > 0 ? (maxHp ?? 100) : hp;
  const effectiveMaxHp = maxHp ?? 100;
  const effectiveHitNonce = isFight && rank === 0 ? hitReactionNonce : undefined;
  const avatar = (
    <EnemyAvatar
      enemy={{ name: member.name, icon: member.icon, tier: member.tier, alienSlug: member.alienSlug }}
      size={standeeSize}
      hp={effectiveHp}
      maxHp={effectiveMaxHp}
      mood="idle"
      animate={isFight}
      quiet={isFight && rank > 0}
      hitReactionNonce={effectiveHitNonce}
      lastHitDamage={isFight && rank === 0 ? (lastHitDamage ?? undefined) : undefined}
      lightweight
      paperCutout
      showStandeeBase={rank === 0 || visibleCount <= 2}
      testID={testID}
    />
  );

  return (
    <Animated.View
      style={[
        s.slot,
        {
          width: standeeSize,
          height: standeeSize,
          zIndex: isKnockingOut ? 30 : pose.zIndex,
        },
        animStyle,
      ]}
    >
      {onPress ? (
        <TactilePressable
          onPress={onPress}
          translateY={0}
          accessibilityRole="button"
          accessibilityLabel={`${member.name}: ${member.ability.name}`}
        >
          {avatar}
        </TactilePressable>
      ) : (
        avatar
      )}
    </Animated.View>
  );
});

export interface LabEnemySquadStageProps {
  squad: readonly LabEnemyMember[];
  activeIndex?: number;
  /** Number of leading enemies already knocked out (removed from stage in Fight / Defeat). */
  defeatedCount?: number;
  /** Index of an enemy currently playing its mid-wave KO tumble-off animation. */
  koMemberIndex?: number | null;
  size: number;
  mode: 'shop' | 'fight' | 'end';
  hp?: number;
  maxHp?: number;
  hitReactionNonce?: number;
  lastHitDamage?: number | null;
  reduced?: boolean;
  onPressMember?: (index: number) => void;
  testID?: string;
}

export const LabEnemySquadStage: React.FC<LabEnemySquadStageProps> = memo(function LabEnemySquadStage({
  squad,
  activeIndex = 0,
  defeatedCount = 0,
  koMemberIndex = null,
  size,
  mode,
  hp,
  maxHp,
  hitReactionNonce,
  lastHitDamage,
  reduced = false,
  onPressMember,
  testID,
}) {
  const textScale = useTextScale();
  const safeDefeated = Math.max(0, Math.min(Math.max(0, squad.length - 1), defeatedCount));
  const aliveIndices: number[] = [];
  for (let i = safeDefeated; i < squad.length; i++) aliveIndices.push(i);

  // Plain solo standee only for genuine 1-foe floors (Floors 1–6) or non-fight single-survivor end screens.
  // In multi-foe fights, keep SquadMemberStandee mounted even when 1 enemy remains so the last survivor
  // smoothly hops forward (SPRING.lively) with zero remount pop and zero HUD stage-width reflow!
  if (squad.length <= 1 || (mode !== 'fight' && aliveIndices.length <= 1 && (koMemberIndex === null || koMemberIndex < safeDefeated))) {
    const only = squad[aliveIndices[0] ?? 0];
    if (!only) return null;
    const isFight = mode === 'fight';
    return (
      <View testID={testID ?? 'lab-enemy-squad'}>
        <EnemyAvatar
          enemy={{ name: only.name, icon: only.icon, tier: only.tier, alienSlug: only.alienSlug }}
          size={size}
          hp={hp}
          maxHp={maxHp}
          mood="idle"
          animate={isFight}
          hitReactionNonce={isFight ? hitReactionNonce : undefined}
          lastHitDamage={isFight ? (lastHitDamage ?? undefined) : undefined}
          lightweight
          paperCutout
          showStandeeBase
          testID={`lab-squad-member-${aliveIndices[0] ?? 0}`}
        />
      </View>
    );
  }

  const count = aliveIndices.length;
  const layoutCount = mode === 'fight' ? squad.length : count;
  const relativeActive = mode === 'shop'
    ? ((activeIndex % count) + count) % count
    : Math.max(0, aliveIndices.indexOf(activeIndex));
  const visibleCount = Math.min(MAX_VISIBLE_STANDEES, count);
  const standeeSize = Math.round(size * (layoutCount === 2 ? 0.86 : 0.8));
  const widthRatio = layoutCount === 2 ? 1.44 : layoutCount === 3 ? 1.56 : 1.62;
  const stageWidth = Math.round(standeeSize * widthRatio);
  const stageHeight = standeeSize + Math.round(standeeSize * 0.22);
  const hiddenCount = Math.max(0, count - visibleCount);

  const entries: { member: LabEnemyMember; memberIdx: number; rank: number }[] = [];
  if (count <= MAX_VISIBLE_STANDEES) {
    for (let pos = 0; pos < count; pos++) {
      const memberIdx = aliveIndices[pos];
      const rank = (pos - relativeActive + count) % count;
      entries.push({ member: squad[memberIdx], memberIdx, rank });
    }
  } else {
    for (let r = 0; r < visibleCount; r++) {
      const pos = (relativeActive + r) % count;
      const memberIdx = aliveIndices[pos];
      entries.push({ member: squad[memberIdx], memberIdx, rank: r });
    }
  }

  return (
    <View
      style={[s.stage, { width: stageWidth, height: stageHeight }]}
      testID={testID ?? 'lab-enemy-squad'}
    >
      {entries.map(({ member, memberIdx, rank }) => (
        <SquadMemberStandee
          key={member.alienSlug}
          member={member}
          memberIdx={memberIdx}
          rank={rank}
          visibleCount={visibleCount}
          standeeSize={standeeSize}
          stageWidth={stageWidth}
          mode={mode}
          hp={hp}
          maxHp={maxHp}
          hitReactionNonce={hitReactionNonce}
          lastHitDamage={lastHitDamage}
          isKnockingOut={koMemberIndex === memberIdx}
          reduced={reduced}
          onPress={onPressMember ? () => onPressMember(memberIdx) : undefined}
          testID={`lab-squad-member-${memberIdx}`}
        />
      ))}
      {hiddenCount > 0 && (
        <View pointerEvents="none" style={s.moreBadge} testID="lab-squad-overflow-badge">
          <Text style={[s.moreText, { fontSize: scaleText(10, textScale) }]}>+{hiddenCount}</Text>
        </View>
      )}
    </View>
  );
});

const s = StyleSheet.create({
  stage: {
    position: 'relative',
    justifyContent: 'flex-end',
    alignItems: 'flex-start',
    overflow: 'visible',
  },
  slot: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreBadge: {
    position: 'absolute',
    right: -2,
    top: 0,
    zIndex: 25,
    minWidth: 22,
    height: 18,
    paddingHorizontal: 4,
    borderRadius: 9,
    backgroundColor: INK,
    borderWidth: 1.5,
    borderColor: '#FFFDF7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moreText: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#FFFDF7',
  },
});
