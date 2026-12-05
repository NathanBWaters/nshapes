/**
 * Spoiler-free Locked Evolution Card — shared between `WeaponExplainer`
 * (Camp Armory / Level Preview / History) and `FieldGuide` (Evolutions tab).
 *
 * Shows a padlock icon, `LOCKED` badge, and ONLY what is required to unlock
 * the evolution (reusing the canonical `BountyCard` when a Bounty is required,
 * or an Achievement milestone box when a campaign star/achievement unlocks it).
 * Never reveals the locked evolution's name, trigger, duration, effect, or synergies.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Icon from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave } from '../types';
import type { HintSaveContext, WeaponEvolutionVM } from '../ui/evolutionViewModel';
import BountyCard, { BountyProgressBar } from './BountyCard';
import { INK } from './ui';

export interface LockedEvolutionCardProps {
  option: WeaponEvolutionVM;
  /** Optional Adventure save context for live bounty/achievement progress */
  saveContext?: AdventureSave | HintSaveContext | null;
  /** Optional jump-to-Bounty-Board action when unlocked via a Bounty */
  onJumpToBounty?: (bountyId: string) => void;
  /** Optional outer card testID (defaults to `evo-option-${option.id}`) */
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const LockedEvolutionCard: React.FC<LockedEvolutionCardProps> = ({
  option,
  saveContext,
  onJumpToBounty,
  testID,
  style,
}) => {
  const textScale = useTextScale();
  const reduced = useReducedMotion();

  const bounty = option.unlockBounty;
  const source = option.unlockSource;
  const starSource = source && source.via !== 'bounty' ? source : null;
  const reqStars = starSource ? (starSource.via === 'star' ? starSource.star : 1) : 1;
  const earnedStars = starSource ? Math.min(reqStars, saveContext?.stars?.[starSource.level.id] ?? 0) : 0;
  const requirementLabel = bounty
    ? 'Complete this Bounty to unlock'
    : 'Reach this Achievement to unlock';

  return (
    <View
      testID={testID ?? `evo-option-${option.id}`}
      style={[st.card, style]}
      accessibilityLabel={`Locked evolution. ${bounty ? `Bounty required: ${bounty.name}. ${bounty.description}` : option.unlockHintText ?? requirementLabel}`}
    >
      <View style={st.head}>
        <View style={st.lockIconBox} testID={`evo-lock-icon-${option.id}`}>
          <Icon name="lorc/padlock" size={16} color="#57534E" noShadow />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={[st.title, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>
            Locked Evolution
          </Text>
          <Text style={[st.sub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
            {requirementLabel}
          </Text>
        </View>
        <View style={st.lockedPill} testID={`evo-locked-${option.id}`}>
          <Icon name="lorc/padlock" size={10} color="#57534E" noShadow />
          <Text style={st.lockedPillText}>LOCKED</Text>
        </View>
      </View>

      {bounty ? (
        <BountyCard
          bounty={bounty}
          save={saveContext}
          embedded
          hideEvolutionReward
          onJumpToBounty={onJumpToBounty ? () => onJumpToBounty(bounty.id) : undefined}
          testID={`evo-bounty-card-${option.id}`}
          jumpTestID={`evo-bounty-jump-${option.id}`}
        />
      ) : (
        <View style={st.achBox} testID={`evo-achievement-${option.id}`}>
          <View style={st.achTop}>
            <View style={st.achBadge}>
              <Icon name="lorc/flat-star" size={11} color="#92400E" noShadow />
              <Text style={st.achBadgeText}>ACHIEVEMENT</Text>
            </View>
            {starSource && (
              <Text style={st.achStageTag} numberOfLines={1}>
                Stage {starSource.level.id}
              </Text>
            )}
          </View>
          <Text
            style={[
              st.achText,
              {
                fontSize: scaleText(12.5, textScale),
                lineHeight: Math.round(scaleText(12.5, textScale) * 1.38),
              },
            ]}
          >
            {option.unlockHintText ?? 'Unlock in Adventure Mode'}
          </Text>
          {starSource && (
            <BountyProgressBar
              ratio={reqStars > 0 ? earnedStars / reqStars : 0}
              color={earnedStars >= reqStars ? COLORS.logicTeal : COLORS.actionYellow}
              label={`${earnedStars} / ${reqStars} ★`}
              reduced={reduced}
            />
          )}
        </View>
      )}
    </View>
  );
};

export interface SummitLockedEvolutionsCardProps {
  weaponId: string;
  lockedCount: number;
  style?: StyleProp<ViewStyle>;
}

/**
 * Spoiler-free Starfall Summit locked-evolutions card — replaces Adventure
 * Mode Bounty/Achievement cards during Summit climbs, where Evolutions are
 * drafted from Elites (plus Act Bosses and Shop Evolution Tomes).
 */
export const SummitLockedEvolutionsCard: React.FC<SummitLockedEvolutionsCardProps> = ({
  weaponId,
  lockedCount,
  style,
}) => {
  const textScale = useTextScale();
  const title =
    lockedCount === 1 ? '1 Locked Evolution' : `${lockedCount} Locked Evolutions`;

  return (
    <View
      testID={`evo-summit-locked-${weaponId}`}
      style={[st.card, style]}
      accessibilityLabel={`${title}. Defeat Elites during this Starfall Summit climb to draft and unlock Evolutions.`}
    >
      <View style={st.head}>
        <View style={st.lockIconBox} testID={`evo-summit-lock-icon-${weaponId}`}>
          <Icon name="lorc/padlock" size={16} color="#57534E" noShadow />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <Text style={[st.title, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>
            {title}
          </Text>
          <Text style={[st.sub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>
            Defeat Elites to unlock
          </Text>
        </View>
        <View style={st.lockedPill} testID={`evo-summit-locked-pill-${weaponId}`}>
          <Icon name="lorc/padlock" size={10} color="#57534E" noShadow />
          <Text style={st.lockedPillText}>LOCKED</Text>
        </View>
      </View>

      <View style={st.achBox} testID={`evo-summit-unlock-${weaponId}`}>
        <View style={st.achTop}>
          <View style={st.summitBadge}>
            <Icon name="lorc/daemon-skull" size={11} color="#991B1B" noShadow />
            <Text style={st.summitBadgeText}>ELITE REWARD</Text>
          </View>
          <Text style={st.achStageTag} numberOfLines={1}>
            Starfall Summit
          </Text>
        </View>
        <Text
          style={[
            st.achText,
            {
              fontSize: scaleText(12.5, textScale),
              lineHeight: Math.round(scaleText(12.5, textScale) * 1.38),
            },
          ]}
        >
          Defeat Elites (or Act Bosses &amp; Shop Tomes) on this climb to draft and unlock Evolutions.
        </Text>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#B8B0A4',
    backgroundColor: '#F5F2EC',
    padding: 9,
    gap: 8,
  },
  head: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#A8A29E',
    backgroundColor: '#EAE4DA',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontWeight: '900',
    color: '#44403C',
    flexShrink: 1,
  },
  sub: {
    fontWeight: '700',
    color: '#78716C',
    flexShrink: 1,
  },
  lockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#E7E2D8',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#A8A29E',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    flexShrink: 0,
  },
  lockedPillText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#57534E',
  },
  achBox: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B8B0A4',
    padding: 9,
    gap: 7,
  },
  achTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  achBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#D97706',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  achBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#92400E',
  },
  summitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEE2E2',
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#991B1B',
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  summitBadgeText: {
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#991B1B',
  },
  achStageTag: {
    fontSize: 10,
    fontWeight: '900',
    color: '#78716C',
    flexShrink: 1,
  },
  achText: {
    fontWeight: '800',
    color: INK,
  },
});

export default LockedEvolutionCard;
