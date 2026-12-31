/**
 * Depth-layered papercraft standee huddle for multi-foe Endless waves (2 foes at F7+, 3 at F18+, scaling up!).
 *
 *  - Single foe: renders plain `EnemyAvatar` (zero extra overhead for Floors 1–6).
 *  - Multi-foe: shows ALL characters together so you instantly see the full team. The active speaker
 *    stands in front on the left (closest to the Shop speech bubble or Battle HP bar); partners peek
 *    over its shoulder in staggered depth. When the spotlight shifts, the incoming foe hops forward
 *    on a crisp arc (`SPRING.lively`) while the outgoing foe tucks smoothly back (`MS.move`, `EASE.move`).
 *  - Battery & perf safe: GPU-composited `transform`/`opacity` only; in Shop/End all standees run
 *    static lightweight mode (0 frame loops); in Fight back-row partners run `quiet` while idle and
 *    recoil together on `hitReactionNonce`!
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

/** Staggered papercraft standee positions by rank relative to the front speaker (`rank 0`). */
function poseForRank(rank: number, visibleCount: number, standeeSize: number): SlotPose {
  if (rank <= 0) {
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
  mode: 'shop' | 'fight' | 'end';
  hp?: number;
  maxHp?: number;
  hitReactionNonce?: number;
  lastHitDamage?: number | null;
  reduced: boolean;
  onPress?: () => void;
  testID?: string;
}

const SquadMemberStandee: React.FC<MemberStandeeProps> = memo(function SquadMemberStandee({
  member,
  rank,
  visibleCount,
  standeeSize,
  mode,
  hp,
  maxHp,
  hitReactionNonce,
  lastHitDamage,
  reduced,
  onPress,
  testID,
}) {
  const pose = poseForRank(rank, visibleCount, standeeSize);
  const tx = useSharedValue(pose.x);
  const ty = useSharedValue(pose.y);
  const sc = useSharedValue(pose.scale);
  const op = useSharedValue(pose.opacity);
  const firstMountRef = React.useRef(true);

  useEffect(() => {
    if (firstMountRef.current || IS_TEST) {
      firstMountRef.current = false;
      tx.value = pose.x;
      ty.value = pose.y;
      sc.value = pose.scale;
      op.value = pose.opacity;
      return;
    }
    if (reduced) {
      tx.value = pose.x;
      ty.value = pose.y;
      sc.value = pose.scale;
      op.value = stayTiming(pose.opacity, { duration: MS.feedback, easing: EASE.ui });
      return () => cancelAnimation(op);
    }
    if (rank === 0) {
      // Hero beat: incoming speaker hops forward on a crisp papercraft arc and settles with spring!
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
      cancelAnimation(sc);
      cancelAnimation(op);
    };
  }, [pose.x, pose.y, pose.scale, pose.opacity, rank, reduced, standeeSize, tx, ty, sc, op]);

  const animStyle = useAnimatedStyle(() => ({
    opacity: op.value,
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: sc.value },
    ],
  }));

  const isFight = mode === 'fight';
  const avatar = (
    <EnemyAvatar
      enemy={{ name: member.name, icon: member.icon, tier: member.tier, alienSlug: member.alienSlug }}
      size={standeeSize}
      hp={hp}
      maxHp={maxHp}
      mood="idle"
      animate={isFight}
      quiet={isFight && rank > 0 && !(hitReactionNonce && hitReactionNonce > 0)}
      hitReactionNonce={isFight ? hitReactionNonce : undefined}
      lastHitDamage={isFight ? (lastHitDamage ?? undefined) : undefined}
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
          zIndex: pose.zIndex,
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
  const count = squad.length;

  if (count <= 1) {
    const only = squad[0];
    if (!only) return null;
    const isFight = mode === 'fight';
    return (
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
        testID={testID}
      />
    );
  }

  const safeActive = ((activeIndex % count) + count) % count;
  const visibleCount = Math.min(MAX_VISIBLE_STANDEES, count);
  const standeeSize = Math.round(size * (count === 2 ? 0.86 : 0.8));
  const widthRatio = count === 2 ? 1.44 : count === 3 ? 1.56 : 1.62;
  const stageWidth = Math.round(standeeSize * widthRatio);
  const stageHeight = standeeSize + Math.round(standeeSize * 0.22);
  const hiddenCount = Math.max(0, count - visibleCount);

  // Build visible entries (when count <= 4, all members stay mounted with stable keys so Reanimated smoothly animates their hop!)
  const entries: { member: LabEnemyMember; memberIdx: number; rank: number }[] = [];
  if (count <= MAX_VISIBLE_STANDEES) {
    for (let i = 0; i < count; i++) {
      entries.push({ member: squad[i], memberIdx: i, rank: (i - safeActive + count) % count });
    }
  } else {
    for (let r = 0; r < visibleCount; r++) {
      const idx = (safeActive + r) % count;
      entries.push({ member: squad[idx], memberIdx: idx, rank: r });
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
          mode={mode}
          hp={hp}
          maxHp={maxHp}
          hitReactionNonce={hitReactionNonce}
          lastHitDamage={lastHitDamage}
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
