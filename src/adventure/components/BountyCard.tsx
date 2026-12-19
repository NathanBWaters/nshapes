/**
 * Reusable canonical Bounty Card — shared between `BountyBoard.tsx` and `LockedEvolutionCard.tsx`.
 */
import React, { useEffect, useMemo } from 'react';
import { Image, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { PaperSticker, PaperSurface, StitchedButton, WashiTape, type PaperSurfaceTone } from '@/components/papercraft';
import { NB3_HUB_ASSETS } from '@/components/papercraft/nb3HubAssets';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';
import { sfx } from '@/audio';
import type { AdventureSave, BountyDef } from '../types';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import type { WeaponBuild } from '../data/weaponStats';
import { equippedCharms, weaponBuilds } from '../progress';
import type { HintSaveContext } from '../ui/evolutionViewModel';
import { HubPlate } from './storybookChrome';
import { AnimatedDisclosure, INK, TONE, TactilePressable } from './ui';

export interface BountyCardProps {
  bounty: BountyDef;
  save?: AdventureSave | HintSaveContext | null;
  builds?: Record<string, WeaponBuild>;
  isHero?: boolean;
  isFocused?: boolean;
  isSwapping?: boolean;
  onEquipPress?: () => void;
  onSwapWeapon?: (replaceId: string, withId: string) => void;
  onCloseSwap?: () => void;
  embedded?: boolean;
  hideEvolutionReward?: boolean;
  barDelayMs?: number;
  animateBar?: boolean;
  onJumpToBounty?: () => void;
  testID?: string;
  jumpTestID?: string;
  style?: StyleProp<ViewStyle>;
}

const isFullAdventureSave = (save?: AdventureSave | HintSaveContext | null): save is AdventureSave =>
  Boolean(save && Array.isArray((save as Partial<AdventureSave>).completedBounties));

const BountyCard: React.FC<BountyCardProps> = ({
  bounty: b, save, builds: buildsProp, isHero = false, isFocused = false, isSwapping = false,
  onEquipPress, onSwapWeapon, onCloseSwap, embedded = false, hideEvolutionReward = false,
  barDelayMs = 0, animateBar = true, onJumpToBounty, testID, jumpTestID, style,
}) => {
  const reduced = useReducedMotion();
  const fullSave = isFullAdventureSave(save) ? save : null;
  const builds = useMemo(() => buildsProp ?? (fullSave ? weaponBuilds(fullSave) : undefined), [buildsProp, fullSave]);
  const belt = useMemo(() => (fullSave ? equippedCharms(fullSave) : []), [fullSave]);
  const beltSet = useMemo(() => new Set(belt), [belt]);

  const done = Boolean(fullSave?.completedBounties.includes(b.id));
  const cur = done ? b.target : Math.min(b.target, fullSave ? b.progress(fullSave) : 0);
  const pct = b.target > 0 ? Math.min(1, cur / b.target) : 0;

  const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon, builds) : undefined;
  const isOnBelt = Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon));
  const reqWeaponOwned = !b.requiresWeapon || !Array.isArray(save?.armory) || Boolean(save?.armory?.includes(b.requiresWeapon));

  const rewardW = b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId) : undefined;
  const rewardEvo = !hideEvolutionReward && b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
  const rewardEvoParent = rewardEvo ? getArmoryWeapon(rewardEvo.weaponId) : undefined;
  const canEquipCta = Boolean(!done && b.requiresWeapon && reqWeaponOwned && !isOnBelt && onEquipPress);
  const barLabel = b.scope === 'single_fight' && !done && cur > 0 ? `Best ${cur} / ${b.target}` : `${cur} / ${b.target}`;
  const evoRewardLabel = rewardEvo
    ? done
      ? rewardEvoParent && rewardEvo.weaponId !== b.requiresWeapon ? `${rewardEvoParent.name}: ${rewardEvo.name}` : rewardEvo.name
      : 'Mystery Evolution'
    : null;
  const hasPrimaryReward = Boolean((rewardW && !embedded) || evoRewardLabel);

  const cardTone: PaperSurfaceTone = done ? 'creamMuted' : embedded ? 'creamDeep' : 'cream';
  const cardBorderColor = isFocused ? PAPER.goldDark : isHero ? PAPER.goldEdge : done ? PAPER.kraftDark : embedded ? '#D6C4A6' : PAPER.kraftRim;

  const innerContent = (
    <>
      <View style={st.head}>
        {reqW && reqWeaponOwned ? (
          <View style={[st.slotBox, embedded && st.slotBoxEmbedded, done && st.avatarWrapDone]}>
            <WeaponArtIcon weaponId={reqW.id} fallbackIcon={reqW.icon} size={embedded ? 28 : 36} testID={`bounty-weapon-art-${b.id}`} />
          </View>
        ) : reqW ? (
          <View style={[st.slotBox, embedded && st.slotBoxEmbedded, done && st.iconBoxDone]}>
            <Icon name="lorc/uncertainty" size={embedded ? 16 : 20} color={PAPER.inkSoft} noShadow />
          </View>
        ) : (
          <View style={[st.slotBox, embedded && st.slotBoxEmbedded, done && st.iconBoxDone]}>
            <PaperSticker borderPx={1.5} showShadow={false}><Icon name={b.icon} size={embedded ? 16 : 20} color={INK} noShadow /></PaperSticker>
          </View>
        )}

        <View style={st.mainCol}>
          <View style={st.nameRow}>
            <Text style={[st.name, embedded && st.nameEmbedded]} numberOfLines={1}>{b.name}</Text>
            {done && <View style={st.claimedPill}><Text style={st.claimedText}>CLAIMED ✓</Text></View>}
          </View>
          <Text style={st.desc}>{b.description}</Text>
        </View>

        <View style={st.actionCol}>
          {canEquipCta && b.requiresWeapon && onEquipPress && (
            <StitchedButton testID={`bounty-equip-${b.id}`} onPress={onEquipPress} variant={isSwapping ? 'cream' : 'gold'} size="sm" label={isSwapping ? 'Cancel' : 'Equip'} accessibilityLabel={`Equip ${reqW?.name ?? b.requiresWeapon}`} />
          )}
          {!done && b.requiresWeapon && isOnBelt && (
            <View testID={`bounty-equipped-${b.id}`} style={st.onBeltMark} accessibilityLabel={`${reqW?.name ?? 'Weapon'} equipped on belt`}><Text style={st.onBeltText}>Equipped</Text></View>
          )}
          {!done && b.requiresWeapon && !reqWeaponOwned && (
            <View style={st.lockedMark} accessibilityLabel="Unlock Mystery Weapon first"><Icon name="lorc/padlock" size={14} color={TONE.tradeoff} noShadow /></View>
          )}
        </View>
      </View>

      {!done && !reqWeaponOwned && reqW && (
        <View style={st.prereqBox} testID={`bounty-prereq-${b.id}`}>
          <Icon name="lorc/locked-chest" size={12} color={TONE.tradeoff} noShadow />
          <Text style={st.prereqText}>Unlock a Mystery Weapon by playing to open this bounty.</Text>
        </View>
      )}

      <AnimatedDisclosure visible={Boolean(isSwapping && b.requiresWeapon && onSwapWeapon)} travelY={6}>
        {b.requiresWeapon && onSwapWeapon ? (
          <View style={st.swapStrip} testID={`bounty-swap-${b.id}`}>
            <Text style={st.swapPrompt}>Belt full — swap out:</Text>
            <View style={st.swapBtns}>
              {belt.map(eqId => {
                const eqW = getArmoryWeapon(eqId, builds);
                if (!eqW) return null;
                return (
                  <TactilePressable key={eqId} onPress={() => { sfx('confirm'); onSwapWeapon(eqId, b.requiresWeapon!); onCloseSwap?.(); }} translateY={BTN_PRESS.smallTranslateY} style={st.swapChip} accessibilityRole="button">
                    <WeaponArtIcon weaponId={eqW.id} fallbackIcon={eqW.icon} size={20} />
                    <Text style={st.swapChipText} numberOfLines={1}>{eqW.name}</Text>
                  </TactilePressable>
                );
              })}
            </View>
          </View>
        ) : null}
      </AnimatedDisclosure>

      <View style={st.ticketPerforation} pointerEvents="none" />

      <View style={st.rowTwo}>
        <BountyProgressBar ratio={pct} color={done ? PAPER.teal : PAPER.gold} label={barLabel} done={done} reduced={reduced} delayMs={barDelayMs} animate={animateBar} />
        <View style={st.rewardsRow}>
          {rewardW && !embedded && (
            <View style={[st.rewardBadge, st.rewardBadgeWeapon, done && st.rewardBadgeDone]}>
              {done ? (
                <WeaponArtIcon weaponId={rewardW.id} fallbackIcon={rewardW.icon} size={16} />
              ) : (
                <Icon name="lorc/uncertainty" size={12} color={TONE.tradeoff} noShadow />
              )}
              <Text style={[st.rewardInlineWeapon, done && st.rewardInlineDone]} numberOfLines={1}>{done ? rewardW.name : 'Mystery Weapon'}</Text>
            </View>
          )}
          {evoRewardLabel && (
            <View style={[st.rewardBadge, st.rewardBadgeEvo, done && st.rewardBadgeDone]}>
              <Icon name={done ? 'lorc/crystal-shine' : 'lorc/uncertainty'} size={11} color={done ? TONE.spent : '#6D28D9'} noShadow />
              <Text style={[st.rewardInlineEvo, done && st.rewardInlineDone]} numberOfLines={1}>{evoRewardLabel}</Text>
            </View>
          )}
          {hasPrimaryReward && <Text style={st.rewardDot}>·</Text>}
          <View style={[st.rewardBadge, st.rewardBadgeCoin, done && st.rewardBadgeDone]}>
            <Icon name="lorc/crown-coin" size={11} color={done ? TONE.spent : TONE.coin} noShadow />
            <Text style={[st.coinText, done && st.rewardInlineDone]}>+{b.reward.coins}</Text>
          </View>
          {embedded && save?.bountiesUnlocked === false && !done && <Text style={st.boardLockedNote} numberOfLines={1}>· Unlocks as you play</Text>}
          {onJumpToBounty && (
            <TactilePressable
              testID={jumpTestID ?? `bounty-jump-${b.id}`}
              onPress={() => { sfx('click'); onJumpToBounty(); }}
              translateY={BTN_PRESS.smallTranslateY}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button" accessibilityLabel={`View ${b.name} on Bounty Board`} style={st.jumpLink}
            >
              <Text style={st.jumpLinkText} numberOfLines={1}>Bounty Board ›</Text>
            </TactilePressable>
          )}
        </View>
      </View>
    </>
  );

  return (
    <View testID={testID ?? `bounty-card-${b.id}`} style={[st.ticketHost, !embedded && st.pinnedTicketHost, style]}>
      {embedded ? (
        <PaperSurface tone={cardTone} stitched={false} elevation="none" radius={10} borderWidth={1.25} borderColor={cardBorderColor} contentStyle={[st.cardContent, st.cardContentEmbedded]}>
          {innerContent}
        </PaperSurface>
      ) : (
        <View style={[st.nb3TicketPlate, isFocused && st.nb3TicketFocused]}>
          <HubPlate kind={done ? 'cardLocked' : 'cardCream'} />
          <View pointerEvents="none" style={st.brassPinAnchor}>
            <Image source={NB3_HUB_ASSETS.brassPin} resizeMode="contain" accessibilityIgnoresInvertColors style={st.fullImg} />
          </View>
          <View style={st.nb3CardContent}>{innerContent}</View>
        </View>
      )}
      {!embedded && (isHero || isFocused) && (
        <WashiTape variant={isFocused ? 'gold' : 'cream'} angle={14} width={42} height={12} opacity={0.84} style={st.cornerTape} />
      )}
    </View>
  );
};

export const BountyProgressBar: React.FC<{
  ratio: number; color: string; label: string; done?: boolean; reduced: boolean; delayMs?: number; animate?: boolean;
}> = ({ ratio, color, label, done = false, reduced, delayMs = 0, animate = true }) => {
  const clamped = Math.max(0, Math.min(1, ratio));
  const fill = useSharedValue(reduced || !animate ? clamped : 0);
  useEffect(() => {
    if (reduced || !animate) { fill.value = clamped; return; }
    const anim = withTiming(clamped, { duration: MS.move, easing: EASE.enterSoft });
    fill.value = delayMs > 0 ? withDelay(delayMs, anim) : anim;
    return () => cancelAnimation(fill);
  }, [clamped, reduced, animate, delayMs, fill]);

  const fillStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fill.value }] }));
  return (
    <View style={st.barTrack}>
      <Animated.View style={[st.barFill, { backgroundColor: color }, fillStyle]} />
      <Text style={[st.barText, done && st.barTextDone]}>{label}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  ticketHost: { position: 'relative' },
  pinnedTicketHost: { paddingTop: 5 },
  nb3TicketPlate: { position: 'relative' },
  nb3TicketFocused: { borderRadius: 12, borderWidth: 2, borderColor: PAPER.goldDark },
  brassPinAnchor: { position: 'absolute', top: -6, alignSelf: 'center', width: 18, height: 20, zIndex: 18 },
  fullImg: { width: '100%', height: '100%' },
  nb3CardContent: { paddingHorizontal: 15, paddingTop: 16, paddingBottom: 13, gap: 8 },
  cardContent: { paddingHorizontal: 13, paddingVertical: 11, gap: 8 },
  cardContentEmbedded: { paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  cornerTape: { position: 'absolute', top: -4, right: 12, zIndex: 20 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  slotBox: { width: 40, height: 40, borderRadius: 10, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#D6C4A6', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  slotBoxEmbedded: { width: 32, height: 32, borderRadius: 8 },
  avatarWrapDone: { backgroundColor: PAPER.cream, borderColor: PAPER.kraftDark },
  iconBoxDone: { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge },
  mainCol: { flex: 1, minWidth: 0, gap: 2 },
  actionCol: { alignItems: 'flex-end', justifyContent: 'center', flexShrink: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: INK },
  nameEmbedded: { fontSize: 13 },
  desc: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted, lineHeight: 16, flexShrink: 1 },
  claimedPill: { backgroundColor: PAPER.teal, borderRadius: 999, borderWidth: 1, borderColor: PAPER.tealDark, paddingHorizontal: 7, paddingVertical: 1.5, flexShrink: 0 },
  claimedText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.4 },
  onBeltMark: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, backgroundColor: '#E1F3EE', borderWidth: 1.25, borderColor: PAPER.teal, alignItems: 'center', justifyContent: 'center' },
  onBeltText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.tealDark, letterSpacing: 0.2 },
  lockedMark: { width: 30, height: 30, borderRadius: 15, backgroundColor: '#FBF0C9', borderWidth: 1.25, borderColor: PAPER.goldDark, alignItems: 'center', justifyContent: 'center' },
  prereqBox: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#FBF0C9', borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: PAPER.goldDark, paddingHorizontal: 9, paddingVertical: 5 },
  prereqText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: TONE.tradeoff, lineHeight: 15 },
  swapStrip: { backgroundColor: '#FFF9E4', borderRadius: 9, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.goldDark, padding: 8, gap: 6 },
  swapPrompt: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: TONE.tradeoff },
  swapBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  swapChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream, borderRadius: 7, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, paddingHorizontal: 7, paddingVertical: 3.5, maxWidth: '100%', ...PAPER_SHADOW.sm },
  swapChipText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: INK },
  ticketPerforation: { borderTopWidth: 1, borderStyle: 'dashed', borderColor: '#D6C4A6', marginHorizontal: 2 },
  rowTwo: { gap: 7 },
  barTrack: { height: 18, borderRadius: 9, backgroundColor: PAPER.creamMuted, borderWidth: 1, borderColor: '#CBB89A', overflow: 'hidden', justifyContent: 'center' },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' },
  barText: { textAlign: 'center', fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: INK, fontVariant: ['tabular-nums'] },
  barTextDone: { color: '#FFFFFF' },
  rewardsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  rewardBadge: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 7, borderWidth: 1, paddingHorizontal: 6, paddingVertical: 2, maxWidth: '100%' },
  rewardBadgeWeapon: { backgroundColor: '#FEF6DF', borderColor: '#D9B664' },
  rewardBadgeEvo: { backgroundColor: PAPER.lavenderBanner, borderColor: '#C3B0DF' },
  rewardBadgeCoin: { backgroundColor: '#FBF0C9', borderColor: '#D6B15B' },
  rewardBadgeDone: { backgroundColor: PAPER.creamDeep, borderColor: '#CFC0A8' },
  rewardInlineWeapon: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: TONE.tradeoff },
  rewardInlineEvo: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  rewardInlineDone: { color: TONE.spent },
  rewardDot: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft },
  coinText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '800', color: '#8A6100', fontVariant: ['tabular-nums'] },
  boardLockedNote: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: TONE.spent },
  jumpLink: { marginLeft: 'auto', paddingHorizontal: 7, paddingVertical: 2, borderRadius: 6, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#D6C4A6' },
  jumpLinkText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: TONE.tradeoff },
});

export default BountyCard;
