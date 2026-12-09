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
import { Circle, Path, Rect, Svg } from 'react-native-svg';
import { CraftIcon, PaperSurface, PaperTextureLayer } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave } from '../types';
import type { HintSaveContext, WeaponEvolutionVM } from '../ui/evolutionViewModel';
import BountyCard, { BountyProgressBar } from './BountyCard';
import { INK } from './ui';

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_LOCK = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Rect) && isSvgEl(Circle);

/** Quiet warm taupe-stone padlock matching Ref 05 so locked evolutions recede calmly behind active gold. */
const MutedTaupePadlock: React.FC<{ size: number }> = ({ size }) =>
  HAS_SVG_LOCK ? (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path
        d="M 8 10.6 V 7.8 C 8 5.5 9.8 3.8 12 3.8 C 14.2 3.8 16 5.5 16 7.8 V 10.6"
        fill="none"
        stroke="#6B5E50"
        strokeWidth={2.5}
        strokeLinecap="round"
      />
      <Rect
        x={5.2}
        y={10.2}
        width={13.6}
        height={10.4}
        rx={2.6}
        fill="#9B8E7F"
        stroke="#635648"
        strokeWidth={1.6}
      />
      <Path d="M 7.2 12.1 H 16.4" stroke="#BDB1A2" strokeWidth={1.2} strokeLinecap="round" />
      <Circle cx={12} cy={14.9} r={1.45} fill="#564A3E" />
      <Path d="M 12 15.8 V 18.1" stroke="#564A3E" strokeWidth={1.5} strokeLinecap="round" />
    </Svg>
  ) : (
    <CraftIcon name="lock" size={size} />
  );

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
      <PaperTextureLayer tone="cream" opacity={0.48} blendMode="multiply" borderRadius={11} />
      <View pointerEvents="none" style={st.cardInnerStitch} />
      <View style={st.head}>
        <View style={st.lockIconBox} testID={`evo-lock-icon-${option.id}`}>
          <MutedTaupePadlock size={18} />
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
          <MutedTaupePadlock size={12} />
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
        <PaperSurface
          testID={`evo-achievement-${option.id}`}
          tone="cream"
          radius={10}
          elevation="sm"
          borderColor="#D8C6AA"
          contentStyle={st.achBox}
        >
          <View style={st.achTop}>
            <View style={st.achBadge}>
              <CraftIcon name="star" size={13} />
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
        </PaperSurface>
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
      <PaperTextureLayer tone="cream" opacity={0.48} blendMode="multiply" borderRadius={11} />
      <View pointerEvents="none" style={st.cardInnerStitch} />
      <View style={st.head}>
        <View style={st.lockIconBox} testID={`evo-summit-lock-icon-${weaponId}`}>
          <MutedTaupePadlock size={18} />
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
          <MutedTaupePadlock size={12} />
          <Text style={st.lockedPillText}>LOCKED</Text>
        </View>
      </View>

      <PaperSurface
        testID={`evo-summit-unlock-${weaponId}`}
        tone="cream"
        radius={10}
        elevation="sm"
        borderColor="#D8C6AA"
        contentStyle={st.achBox}
      >
        <View style={st.achTop}>
          <View style={st.summitBadge}>
            <CraftIcon name="sparkles" size={13} />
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
      </PaperSurface>
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    position: 'relative',
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#BAA486',
    backgroundColor: PAPER.creamDeep,
    padding: 11,
    gap: 9,
  },
  cardInnerStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 8,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(130, 102, 68, 0.34)',
    zIndex: 2,
  },
  head: {
    position: 'relative',
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockIconBox: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1.25,
    borderColor: '#C6B9A6',
    backgroundColor: '#E5DDD0',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    flexShrink: 1,
  },
  sub: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: PAPER.inkMuted,
    flexShrink: 1,
  },
  lockedPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F3ECE0',
    borderRadius: 7,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#B5A692',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    flexShrink: 0,
  },
  lockedPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: '#78695A',
  },
  achBox: {
    padding: 10,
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
    backgroundColor: '#FCE48B',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
  },
  achBadgeText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.ink,
  },
  summitBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F6A592',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D47B67',
    paddingHorizontal: 7.5,
    paddingVertical: 2.5,
  },
  summitBadgeText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.5,
    color: PAPER.ink,
  },
  achStageTag: {
    fontFamily: BODY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.inkMuted,
    flexShrink: 1,
  },
  achText: {
    fontFamily: BODY_FONT,
    fontWeight: '700',
    color: INK,
  },
});

export default LockedEvolutionCard;
