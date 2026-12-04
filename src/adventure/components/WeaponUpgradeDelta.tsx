/**
 * Pure stat-diff preview & celebratory upgrade visualization shared across
 * Shop Armory Wares, Shop Forge, Reward Drafts, Campfire Forge, and WeaponExplainer.
 *
 * Strictly renders stat deltas (not weapon descriptions, roles, or evolutions),
 * preserving `WeaponExplainer.tsx` as the sole canonical weapon description card.
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING, STAYS, reducedMs } from '@/utils/motion';
import { armoryBaseWeapon, getArmoryWeapon } from '../data/armory';
import { MAX_WEAPON_LEVEL } from '../data/weaponStats';
import {
  weaponLevelDiff,
  type WeaponStatDelta,
} from '../ui/weaponUpgradeDiff';
import { INK } from './ui';

const MOTION_INSTANT =
  typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface WeaponUpgradePreviewStripProps {
  weapon: Weapon;
  fromLevel: number;
  toLevel: number;
  tuning?: Record<string, number>;
  compact?: boolean;
  testID?: string;
}

/**
 * Compact before-upgrade stat-diff banner shown inline on upgradeable offers
 * so players know every number that improves (or the next stepping-stone boost)
 * before spending coins or picking a reward.
 */
export const WeaponUpgradePreviewStrip: React.FC<WeaponUpgradePreviewStripProps> = ({
  weapon,
  fromLevel,
  toLevel,
  tuning,
  compact = false,
  testID,
}) => {
  const base = useMemo(() => armoryBaseWeapon(weapon.id) ?? weapon, [weapon]);
  const diff = useMemo(
    () => weaponLevelDiff(base, fromLevel, toLevel, tuning),
    [base, fromLevel, toLevel, tuning]
  );

  if (diff.toLevel <= diff.fromLevel) return null;

  const isSteppingStone = diff.changes.length === 0;
  const nextSummary = diff.nextBreakpoint
    ? diff.nextBreakpoint.changes
        .map(c => `${c.label} ${c.fromText} → ${c.toText} (${c.deltaText})`)
        .join(' · ')
    : null;

  return (
    <View
      testID={testID}
      style={[
        st.previewBox,
        isSteppingStone && st.previewBoxStep,
        compact && st.previewBoxCompact,
      ]}
    >
      <View style={st.previewHead}>
        <Icon
          name="delapouite/upgrade"
          size={12}
          color={isSteppingStone ? '#B45309' : '#0F766E'}
          noShadow
        />
        <Text style={[st.previewEyebrow, isSteppingStone && st.previewEyebrowStep]}>
          {isSteppingStone
            ? `LEVEL ${diff.fromLevel} → ${diff.toLevel} STEPPING STONE`
            : 'UPGRADE REWARDS'}
        </Text>
        <View style={[st.previewLvPill, isSteppingStone && st.previewLvPillStep]}>
          <Text style={[st.previewLvText, isSteppingStone && st.previewLvTextStep]}>
            {`Lv ${diff.fromLevel} → Lv ${diff.toLevel}`}
          </Text>
        </View>
      </View>

      {!isSteppingStone ? (
        <View style={st.previewChips}>
          {diff.changes.map(c => (
            <View key={c.key} style={st.previewChip}>
              <Text style={st.previewChipLabel}>
                {`${c.label}: `}
                <Text style={st.previewChipOld}>{c.fromText}</Text>
                {' → '}
                <Text style={st.previewChipNew}>{c.toText}</Text>
              </Text>
              <View style={st.previewDeltaBadge}>
                <Text style={st.previewDeltaText}>{c.deltaText}</Text>
              </View>
            </View>
          ))}
        </View>
      ) : (
        <Text style={st.stepNote}>
          {diff.nextBreakpoint && nextSummary
            ? `No stat jump on this level — next boost at Lv ${diff.nextBreakpoint.level}: ${nextSummary}.`
            : 'Advances weapon toward Mastered Level 5.'}
        </Text>
      )}
    </View>
  );
};

export interface WeaponUpgradeCelebrationProps {
  weapon: Weapon;
  fromLevel: number;
  toLevel: number;
  tuning?: Record<string, number>;
  sourceLabel?: string;
  onDismiss?: () => void;
  testID?: string;
}

/**
 * Celebratory after-upgrade visualization card displaying the newly trimmed
 * weapon avatar, `Level X → Level Y` jump, exact old → new (+delta) rows,
 * and GPU-only `scaleX` progress bars showing growth toward Lv 5 max.
 */
export const WeaponUpgradeCelebration: React.FC<WeaponUpgradeCelebrationProps> = ({
  weapon,
  fromLevel,
  toLevel,
  tuning,
  sourceLabel = 'WEAPON UPGRADED!',
  onDismiss,
  testID,
}) => {
  const reduced = useReducedMotion();
  const base = useMemo(() => armoryBaseWeapon(weapon.id) ?? weapon, [weapon]);
  const upgradedWeapon = useMemo(
    () =>
      getArmoryWeapon(weapon.id, {
        [weapon.id]: { level: toLevel, tuning: tuning ?? {} },
      }) ?? weapon,
    [weapon, toLevel, tuning]
  );
  const diff = useMemo(
    () => weaponLevelDiff(base, fromLevel, toLevel, tuning),
    [base, fromLevel, toLevel, tuning]
  );

  const instant = MOTION_INSTANT;
  const cardScale = useSharedValue(instant || reduced ? 1 : 0.94);
  const cardOp = useSharedValue(instant ? 1 : 0);
  const avatarScale = useSharedValue(instant || reduced ? 1 : SCALE.pop);

  useEffect(() => {
    if (instant) {
      cardScale.value = 1;
      cardOp.value = 1;
      avatarScale.value = 1;
      return;
    }
    cardOp.value = withTiming(1, {
      duration: reduced ? reducedMs(MS.quick) : MS.quick,
      easing: EASE.enter,
      ...STAYS,
    });
    if (reduced) {
      cardScale.value = 1;
      avatarScale.value = 1;
    } else {
      cardScale.value = withSpring(1, SPRING.playful);
      avatarScale.value = withSequence(
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.playful)
      );
    }
    return () => {
      cancelAnimation(cardScale);
      cancelAnimation(cardOp);
      cancelAnimation(avatarScale);
    };
  }, [instant, reduced, fromLevel, toLevel, weapon.id, cardScale, cardOp, avatarScale]);

  const cardAnim = useAnimatedStyle(() => ({
    opacity: cardOp.value,
    transform: [{ scale: cardScale.value }],
  }));
  const avatarAnim = useAnimatedStyle(() => ({
    transform: [{ scale: avatarScale.value }],
  }));

  const isMaxed = diff.toLevel >= MAX_WEAPON_LEVEL;
  const nextSummary = diff.nextBreakpoint
    ? diff.nextBreakpoint.changes
        .map(c => `${c.label} ${c.fromText} → ${c.toText} (${c.deltaText})`)
        .join(' · ')
    : null;

  return (
    <Animated.View style={[st.celebCard, cardAnim]} testID={testID}>
      <View style={st.celebHeader}>
        <Animated.View style={avatarAnim}>
          <WeaponAvatar weapon={upgradedWeapon} size={44} />
        </Animated.View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <View style={st.celebEyebrowRow}>
            <Icon name="delapouite/sparkles" size={13} color="#0F766E" noShadow />
            <Text style={st.celebEyebrow}>{sourceLabel}</Text>
          </View>
          <View style={st.celebTitleRow}>
            <Text style={st.celebName} numberOfLines={1}>
              {upgradedWeapon.name}
            </Text>
            <View style={st.celebLevelPill}>
              <Text style={st.celebLevelText}>
                {`Level ${diff.fromLevel} → Level ${diff.toLevel}`}
              </Text>
            </View>
            {isMaxed && (
              <View style={st.celebMaxPill}>
                <Text style={st.celebMaxText}>MAX</Text>
              </View>
            )}
          </View>
        </View>
        {onDismiss && (
          <TouchableOpacity
            testID={testID ? `${testID}-dismiss` : undefined}
            accessibilityRole="button"
            accessibilityLabel="Dismiss upgrade summary"
            onPress={onDismiss}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            style={st.dismissBtn}
          >
            <Text style={st.dismissText}>✕</Text>
          </TouchableOpacity>
        )}
      </View>

      {diff.changes.length > 0 ? (
        <View style={st.celebRows}>
          {diff.changes.map(c => (
            <AnimatedDeltaStatRow
              key={`${weapon.id}-${c.key}-${diff.fromLevel}-${diff.toLevel}`}
              stat={c}
              instant={instant}
              reduced={reduced}
            />
          ))}
        </View>
      ) : (
        <View style={st.celebStepBox}>
          <Text style={st.stepNote}>
            {diff.nextBreakpoint && nextSummary
              ? `Foundation level locked in! Next stat jump at Lv ${diff.nextBreakpoint.level}: ${nextSummary}.`
              : `${upgradedWeapon.name} reached Level ${diff.toLevel}!`}
          </Text>
        </View>
      )}
    </Animated.View>
  );
};

const AnimatedDeltaStatRow: React.FC<{
  stat: WeaponStatDelta;
  instant: boolean;
  reduced: boolean;
}> = ({ stat, instant, reduced }) => {
  const maxVal = stat.maxValue > 0 ? stat.maxValue : Math.max(stat.to, 1);
  const fromFrac = Math.max(0.04, Math.min(1, stat.from / maxVal));
  const toFrac = Math.max(fromFrac, Math.min(1, stat.to / maxVal));

  const fillScale = useSharedValue(instant || reduced ? toFrac : fromFrac);

  useEffect(() => {
    if (instant || reduced) {
      fillScale.value = toFrac;
      return;
    }
    fillScale.value = fromFrac;
    fillScale.value = withTiming(toFrac, {
      duration: MS.move,
      easing: EASE.enter,
    });
    return () => cancelAnimation(fillScale);
  }, [instant, reduced, fromFrac, toFrac, fillScale]);

  const fillAnim = useAnimatedStyle(() => ({
    transform: [{ scaleX: fillScale.value }],
  }));

  return (
    <View style={st.deltaRow}>
      <View style={st.deltaTop}>
        <Text style={st.deltaLabel} numberOfLines={1}>
          {stat.label}
        </Text>
        <View style={st.deltaValues}>
          <Text style={st.deltaOld}>{stat.fromText}</Text>
          <Text style={st.deltaArrow}>→</Text>
          <Text style={st.deltaNew}>{stat.toText}</Text>
          <View style={st.deltaPill}>
            <Text style={st.deltaPillText}>{stat.deltaText}</Text>
          </View>
        </View>
      </View>
      <View style={st.barTrack}>
        <Animated.View style={[st.barGainFill, fillAnim]} />
        <View style={[st.barOldFill, { transform: [{ scaleX: fromFrac }] }]} />
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  previewBox: {
    backgroundColor: '#ECFDF5',
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 9,
    paddingVertical: 7,
    gap: 5,
  },
  previewBoxCompact: {
    paddingHorizontal: 8,
    paddingVertical: 6,
    gap: 4,
  },
  previewBoxStep: {
    backgroundColor: '#FFFBEB',
    borderColor: '#D97706',
  },
  previewHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    flexWrap: 'wrap',
  },
  previewEyebrow: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#0F766E',
  },
  previewEyebrowStep: {
    color: '#92400E',
  },
  previewLvPill: {
    marginLeft: 'auto',
    backgroundColor: '#CCFBF1',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  previewLvPillStep: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
  },
  previewLvText: {
    fontFamily: MONO_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    color: '#0F766E',
    fontVariant: ['tabular-nums'],
  },
  previewLvTextStep: {
    color: '#92400E',
  },
  previewChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 5,
  },
  previewChip: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 5,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#99F6E4',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  previewChipLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: INK,
  },
  previewChipOld: {
    color: '#64748B',
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  previewChipNew: {
    color: '#0F766E',
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
  },
  previewDeltaBadge: {
    backgroundColor: '#10B981',
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  previewDeltaText: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  stepNote: {
    fontSize: 11,
    fontWeight: '700',
    color: '#92400E',
    lineHeight: 15.5,
  },

  // Celebratory Upgrade Card
  celebCard: {
    backgroundColor: '#ECFDF5',
    borderRadius: 12,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: '#0F766E',
    padding: 12,
    gap: 10,
  },
  celebHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  celebEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  celebEyebrow: {
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1,
    color: '#0F766E',
  },
  celebTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  celebName: {
    flexShrink: 1,
    fontSize: 16,
    fontWeight: '900',
    color: INK,
  },
  celebLevelPill: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  celebLevelText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  celebMaxPill: {
    backgroundColor: '#7C3AED',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  celebMaxText: {
    fontSize: 10,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    letterSpacing: 0.6,
  },
  dismissBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: COLORS.canvasWhite,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dismissText: {
    fontSize: 13,
    fontWeight: '900',
    color: '#0F766E',
    lineHeight: 15,
  },
  celebRows: {
    gap: 8,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#99F6E4',
    padding: 9,
  },
  celebStepBox: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D97706',
    padding: 8,
  },
  deltaRow: {
    gap: 4,
  },
  deltaTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  deltaLabel: {
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '800',
    color: INK,
  },
  deltaValues: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  deltaOld: {
    fontFamily: MONO_FONT,
    fontSize: 12.5,
    fontWeight: '700',
    color: '#64748B',
    fontVariant: ['tabular-nums'],
  },
  deltaArrow: {
    fontSize: 12,
    fontWeight: '900',
    color: '#0F766E',
  },
  deltaNew: {
    fontFamily: MONO_FONT,
    fontSize: 13.5,
    fontWeight: '900',
    color: '#0F766E',
    fontVariant: ['tabular-nums'],
  },
  deltaPill: {
    backgroundColor: '#10B981',
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  deltaPillText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: COLORS.canvasWhite,
    fontVariant: ['tabular-nums'],
  },
  barTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#E2E8F0',
    overflow: 'hidden',
  },
  barGainFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#10B981',
    borderRadius: 4,
    transformOrigin: 'left center',
  },
  barOldFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    backgroundColor: '#94A3B8',
    borderRadius: 4,
    transformOrigin: 'left center',
  },
});
