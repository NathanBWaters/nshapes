/**
 * Spoiler-free Locked Evolution Card — shared between `WeaponExplainer` and `FieldGuide`.
 */
import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Circle, Path, Rect, Svg } from 'react-native-svg';
import { CraftIcon, PaperSurface, PaperTextureLayer, type CraftIconName } from '@/components/papercraft';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS, PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AdventureSave } from '../types';
import type { HintSaveContext, WeaponEvolutionVM } from '../ui/evolutionViewModel';
import { CENTER, FLEX_MIN, ROW, ROW_BETWEEN, dashedInset, isSvgEl, paperBox, scaledLine } from './armoryHudShared';
import BountyCard, { BountyProgressBar } from './BountyCard';
import { INK } from './ui';

const HAS_SVG_LOCK = isSvgEl(Svg) && isSvgEl(Path) && isSvgEl(Rect) && isSvgEl(Circle);

const MutedTaupePadlock: React.FC<{ size: number }> = ({ size }) => HAS_SVG_LOCK ? (
  <Svg width={size} height={size} viewBox="0 0 24 24">
    <Path d="M 8 10.6 V 7.8 C 8 5.5 9.8 3.8 12 3.8 C 14.2 3.8 16 5.5 16 7.8 V 10.6" fill="none" stroke="#6B5E50" strokeWidth={2.5} strokeLinecap="round" />
    <Rect x={5.2} y={10.2} width={13.6} height={10.4} rx={2.6} fill="#9B8E7F" stroke="#635648" strokeWidth={1.6} />
    <Path d="M 7.2 12.1 H 16.4" stroke="#BDB1A2" strokeWidth={1.2} strokeLinecap="round" />
    <Circle cx={12} cy={14.9} r={1.45} fill="#564A3E" />
    <Path d="M 12 15.8 V 18.1" stroke="#564A3E" strokeWidth={1.5} strokeLinecap="round" />
  </Svg>
) : <CraftIcon name="lock" size={size} />;

const LockedCardShell: React.FC<{
  testID: string; lockIconTestID: string; pillTestID: string; title: string; sub: string;
  accessibilityLabel: string; textScale: number; style?: StyleProp<ViewStyle>; children: React.ReactNode;
}> = ({ testID, lockIconTestID, pillTestID, title, sub, accessibilityLabel, textScale, style, children }) => (
  <View testID={testID} style={[st.card, style]} accessibilityLabel={accessibilityLabel}>
    <PaperTextureLayer tone="cream" opacity={0.48} blendMode="multiply" borderRadius={11} />
    <View pointerEvents="none" style={st.cardInnerStitch} />
    <View style={st.head}>
      <View style={st.lockIconBox} testID={lockIconTestID}><MutedTaupePadlock size={18} /></View>
      <View style={[FLEX_MIN, { gap: 1 }]}>
        <Text style={[st.title, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{title}</Text>
        <Text style={[st.sub, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{sub}</Text>
      </View>
      <View style={st.lockedPill} testID={pillTestID}><MutedTaupePadlock size={12} /><Text style={[st.lockedPillText, { fontSize: scaleText(11, textScale) }]}>LOCKED</Text></View>
    </View>
    {children}
  </View>
);

const UnlockNoticeSurface: React.FC<{
  testID: string; badgeIcon: CraftIconName; badgeLabel: string; badgeStyle: ViewStyle;
  stageTag?: string; body: string; textScale: number; children?: React.ReactNode;
}> = ({ testID, badgeIcon, badgeLabel, badgeStyle, stageTag, body, textScale, children }) => (
  <PaperSurface testID={testID} tone="cream" radius={10} elevation="sm" borderColor="#D8C6AA" contentStyle={st.achBox}>
    <View style={st.achTop}>
      <View style={badgeStyle}><CraftIcon name={badgeIcon} size={13} /><Text style={[st.badgeText, { fontSize: scaleText(11, textScale) }]}>{badgeLabel}</Text></View>
      {stageTag && <Text style={[st.achStageTag, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>{stageTag}</Text>}
    </View>
    <Text style={[st.achText, scaledLine(12.5, textScale, 1.38)]}>{body}</Text>
    {children}
  </PaperSurface>
);

export interface LockedEvolutionCardProps {
  option: WeaponEvolutionVM; saveContext?: AdventureSave | HintSaveContext | null;
  onJumpToBounty?: (bountyId: string) => void; testID?: string; style?: StyleProp<ViewStyle>;
}

const LockedEvolutionCard: React.FC<LockedEvolutionCardProps> = ({ option, saveContext, onJumpToBounty, testID, style }) => {
  const textScale = useTextScale();
  const reduced = useReducedMotion();
  const bounty = option.unlockBounty;
  const starSource = option.unlockSource && option.unlockSource.via !== 'bounty' ? option.unlockSource : null;
  const isClearUnlock = starSource?.via === 'clear';
  const reqStars = starSource ? (starSource.via === 'star' ? starSource.star : 1) : 1;
  const isClearedUnlockDone = Boolean(
    isClearUnlock && starSource && (
      (saveContext && 'clearedLevels' in saveContext && Array.isArray(saveContext.clearedLevels) && saveContext.clearedLevels.includes(starSource.level.id)) ||
      (saveContext?.stars?.[starSource.level.id] ?? 0) >= 1
    )
  );
  const earnedStars = starSource
    ? isClearUnlock
      ? (isClearedUnlockDone ? 1 : 0)
      : Math.min(reqStars, saveContext?.stars?.[starSource.level.id] ?? 0)
    : 0;
  const requirementLabel = bounty ? 'Complete this Bounty to unlock' : 'Reach this Achievement to unlock';

  return (
    <LockedCardShell
      testID={testID ?? `evo-option-${option.id}`} lockIconTestID={`evo-lock-icon-${option.id}`} pillTestID={`evo-locked-${option.id}`}
      title="Locked Evolution" sub={requirementLabel} textScale={textScale} style={style}
      accessibilityLabel={`Locked evolution. ${bounty ? `Bounty required: ${bounty.name}. ${bounty.description}` : option.unlockHintText ?? requirementLabel}`}
    >
      {bounty ? (
        <BountyCard bounty={bounty} save={saveContext} embedded hideEvolutionReward onJumpToBounty={onJumpToBounty ? () => onJumpToBounty(bounty.id) : undefined} testID={`evo-bounty-card-${option.id}`} jumpTestID={`evo-bounty-jump-${option.id}`} />
      ) : (
        <UnlockNoticeSurface testID={`evo-achievement-${option.id}`} badgeIcon="star" badgeLabel="ACHIEVEMENT" badgeStyle={st.achBadge} stageTag={starSource ? `Stage ${starSource.level.id}` : undefined} body={option.unlockHintText ?? 'Unlock in Adventure Mode'} textScale={textScale}>
          {starSource && <BountyProgressBar ratio={reqStars > 0 ? earnedStars / reqStars : 0} color={earnedStars >= reqStars ? COLORS.logicTeal : COLORS.actionYellow} label={isClearUnlock ? (earnedStars >= 1 ? 'Cleared ✓' : 'Clear stage') : `${earnedStars} / ${reqStars} ★`} reduced={reduced} />}
        </UnlockNoticeSurface>
      )}
    </LockedCardShell>
  );
};

export interface SummitLockedEvolutionsCardProps { weaponId: string; lockedCount: number; style?: StyleProp<ViewStyle>; }

export const SummitLockedEvolutionsCard: React.FC<SummitLockedEvolutionsCardProps> = ({ weaponId, lockedCount, style }) => {
  const textScale = useTextScale();
  const title = lockedCount === 1 ? '1 Locked Evolution' : `${lockedCount} Locked Evolutions`;
  return (
    <LockedCardShell
      testID={`evo-summit-locked-${weaponId}`} lockIconTestID={`evo-summit-lock-icon-${weaponId}`} pillTestID={`evo-summit-locked-pill-${weaponId}`}
      title={title} sub="Defeat Elites to unlock" textScale={textScale} style={style}
      accessibilityLabel={`${title}. Defeat Elites during this Starfall Summit climb to draft and unlock Evolutions.`}
    >
      <UnlockNoticeSurface testID={`evo-summit-unlock-${weaponId}`} badgeIcon="sparkles" badgeLabel="ELITE REWARD" badgeStyle={st.summitBadge} stageTag="Starfall Summit" body="Defeat Elites or Act Bosses on this climb to draft and unlock Evolutions." textScale={textScale} />
    </LockedCardShell>
  );
};

const st = StyleSheet.create({
  card: paperBox(PAPER.creamDeep, '#BAA486', 12, { position: 'relative', borderStyle: 'dashed', padding: 11, gap: 9 }),
  cardInnerStitch: dashedInset(4, 8, 'rgba(130, 102, 68, 0.34)', 2),
  head: { ...ROW, position: 'relative', zIndex: 3, gap: 8 },
  lockIconBox: { ...CENTER, width: 34, height: 34, borderRadius: 9, borderWidth: 1.25, borderColor: '#C6B9A6', backgroundColor: '#E5DDD0', flexShrink: 0 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, flexShrink: 1 },
  sub: { fontFamily: BODY_FONT, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  lockedPill: { ...ROW, gap: 4, backgroundColor: '#F3ECE0', borderRadius: 7, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#B5A692', paddingHorizontal: 8, paddingVertical: 3.5, flexShrink: 0 },
  lockedPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: '#78695A' },
  achBox: { padding: 10, gap: 7 },
  achTop: { ...ROW_BETWEEN, gap: 6 },
  achBadge: { ...ROW, gap: 4, backgroundColor: '#FCE48B', borderRadius: 6, borderWidth: 1, borderColor: PAPER.goldDark, paddingHorizontal: 7.5, paddingVertical: 2.5 },
  summitBadge: { ...ROW, gap: 4, backgroundColor: '#F6A592', borderRadius: 6, borderWidth: 1, borderColor: '#D47B67', paddingHorizontal: 7.5, paddingVertical: 2.5 },
  badgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.5, color: PAPER.ink },
  achStageTag: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted, flexShrink: 1 },
  achText: { fontFamily: BODY_FONT, fontWeight: '700', color: INK },
});

export default LockedEvolutionCard;
