/**
 * Reusable canonical Bounty Card — shared between the Camp Bounty Board
 * (`BountyBoard.tsx`) and locked Evolution requirement cards
 * (`LockedEvolutionCard.tsx` inside `WeaponExplainer` & `FieldGuide`).
 */
import React, { useEffect, useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { EASE, MS } from '@/utils/motion';
import { sfx } from '@/audio';
import type { AdventureSave, BountyDef } from '../types';
import { getArmoryWeapon } from '../data/armory';
import { getWeaponEvolution } from '../data/evolutions';
import { unlockHint } from '../data/rewards';
import type { WeaponBuild } from '../data/weaponStats';
import { equippedCharms, weaponBuilds } from '../progress';
import type { HintSaveContext } from '../ui/evolutionViewModel';
import { INK, TONE } from './ui';

export interface BountyCardProps {
  bounty: BountyDef;
  /** Adventure save (full or partial hint context) for live progress, belt status & weapon ownership */
  save?: AdventureSave | HintSaveContext | null;
  /** Optional precomputed weapon builds map (defaults to weaponBuilds(save) when full save is provided) */
  builds?: Record<string, WeaponBuild>;
  /** Highlight variants used on BountyBoard */
  isHero?: boolean;
  isFocused?: boolean;
  /** Inline belt-swap picker open state (BountyBoard) */
  isSwapping?: boolean;
  /** Called when pressing EQUIP / CANCEL on BountyBoard */
  onEquipPress?: () => void;
  /** Inline 1-tap swap callback when belt is full (BountyBoard) */
  onSwapWeapon?: (replaceId: string, withId: string) => void;
  /** Dismisses inline swap strip after picking a swap chip */
  onCloseSwap?: () => void;
  /** Compact embedded framing when nested inside a locked Evolution card */
  embedded?: boolean;
  /** Suppresses the evolution reward chip so locked evolution cards never spoil what the evolution does */
  hideEvolutionReward?: boolean;
  /** Optional tap action to jump straight to this bounty on the Bounty Board */
  onJumpToBounty?: () => void;
  /** Optional testID for the outer card (defaults to `bounty-card-${bounty.id}`) */
  testID?: string;
  /** Optional testID for the embedded "View on Bounty Board" jump pill */
  jumpTestID?: string;
  style?: StyleProp<ViewStyle>;
}

const isFullAdventureSave = (save?: AdventureSave | HintSaveContext | null): save is AdventureSave =>
  Boolean(save && Array.isArray((save as Partial<AdventureSave>).completedBounties));

const BountyCard: React.FC<BountyCardProps> = ({
  bounty: b,
  save,
  builds: buildsProp,
  isHero = false,
  isFocused = false,
  isSwapping = false,
  onEquipPress,
  onSwapWeapon,
  onCloseSwap,
  embedded = false,
  hideEvolutionReward = false,
  onJumpToBounty,
  testID,
  jumpTestID,
  style,
}) => {
  const reduced = useReducedMotion();
  const fullSave = isFullAdventureSave(save) ? save : null;

  const builds = useMemo(
    () => buildsProp ?? (fullSave ? weaponBuilds(fullSave) : undefined),
    [buildsProp, fullSave]
  );

  const belt = useMemo(() => (fullSave ? equippedCharms(fullSave) : []), [fullSave]);
  const beltSet = useMemo(() => new Set(belt), [belt]);

  const done = Boolean(fullSave?.completedBounties.includes(b.id));
  const raw = fullSave ? b.progress(fullSave) : 0;
  const cur = done ? b.target : Math.min(b.target, raw);
  const pct = b.target > 0 ? Math.min(1, cur / b.target) : 0;

  const reqW = b.requiresWeapon ? getArmoryWeapon(b.requiresWeapon, builds) : undefined;
  const isOnBelt = Boolean(b.requiresWeapon && beltSet.has(b.requiresWeapon));
  const hasArmoryList = Array.isArray(save?.armory);
  const reqWeaponOwned = !b.requiresWeapon || !hasArmoryList || Boolean(save?.armory?.includes(b.requiresWeapon));
  const reqWeaponUnlockHint = useMemo(
    () => (!reqWeaponOwned && b.requiresWeapon ? unlockHint({ kind: 'weapon', id: b.requiresWeapon }, save ?? undefined) : null),
    [reqWeaponOwned, b.requiresWeapon, save]
  );
  const bountiesNotYetOpen = save?.bountiesUnlocked === false;

  const rewardW = b.rewardWeaponId ? getArmoryWeapon(b.rewardWeaponId) : undefined;
  const rewardWOwned = Boolean(b.rewardWeaponId && save?.armory?.includes(b.rewardWeaponId));
  const rewardEvo = !hideEvolutionReward && b.rewardEvolutionId ? getWeaponEvolution(b.rewardEvolutionId) : undefined;
  const rewardEvoParent = rewardEvo ? getArmoryWeapon(rewardEvo.weaponId) : undefined;

  const canEquipCta = Boolean(!done && b.requiresWeapon && reqWeaponOwned && !isOnBelt && onEquipPress);
  const barLabel = b.scope === 'single_fight' && !done && cur > 0 ? `Best ${cur} / ${b.target}` : `${cur} / ${b.target}`;
  const evoRewardLabel = rewardEvo
    ? rewardEvoParent && rewardEvo.weaponId !== b.requiresWeapon
      ? `${rewardEvoParent.name}: ${rewardEvo.name}`
      : rewardEvo.name
    : null;
  const hasPrimaryReward = Boolean((rewardW && !embedded) || evoRewardLabel);

  return (
    <View
      testID={testID ?? `bounty-card-${b.id}`}
      style={[
        st.card,
        embedded && st.cardEmbedded,
        done && st.cardDone,
        isHero && st.cardHero,
        isFocused && st.cardFocused,
        style,
      ]}
    >
      {/* Row 1: Single Weapon/Trophy Avatar + Title & 1-line Goal + Equip / On-Belt Status */}
      <View style={st.head}>
        {reqW ? (
          <View style={[st.avatarWrap, embedded && st.avatarWrapEmbedded]}>
            <WeaponAvatar weapon={reqW} size={embedded ? 28 : 34} />
          </View>
        ) : (
          <View style={[st.iconBox, embedded && st.iconBoxEmbedded, done && st.iconBoxDone]}>
            <Icon name={b.icon} size={embedded ? 16 : 20} color={INK} noShadow />
          </View>
        )}

        <View style={st.mainCol}>
          <View style={st.nameRow}>
            <Text style={[st.name, embedded && st.nameEmbedded]} numberOfLines={1}>{b.name}</Text>
            {done && (
              <Text style={st.claimedText}>CLAIMED ✓</Text>
            )}
          </View>
          <Text style={st.desc}>{b.description}</Text>
        </View>

        <View style={st.actionCol}>
          {canEquipCta && b.requiresWeapon && (
            <TouchableOpacity
              testID={`bounty-equip-${b.id}`}
              onPress={onEquipPress}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              style={[st.equipBtn, isSwapping && st.equipBtnCancel]}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={`Equip ${reqW?.name ?? b.requiresWeapon}`}
            >
              <Text style={st.equipBtnText}>{isSwapping ? 'Cancel' : 'Equip'}</Text>
            </TouchableOpacity>
          )}
          {!done && b.requiresWeapon && isOnBelt && (
            <View
              style={st.onBeltMark}
              accessibilityLabel={`${reqW?.name ?? 'Weapon'} equipped on belt`}
            >
              <Text style={st.onBeltText}>✓</Text>
            </View>
          )}
          {!done && b.requiresWeapon && !reqWeaponOwned && (
            <View style={st.lockedMark} accessibilityLabel={`Unlock ${reqW?.name ?? 'weapon'} first`}>
              <Icon name="lorc/padlock" size={14} color="#92400E" noShadow />
            </View>
          )}
        </View>
      </View>

      {/* Prerequisite note when the bounty requires a weapon the player hasn't unlocked yet */}
      {!done && !reqWeaponOwned && reqW && (
        <View style={st.prereqBox} testID={`bounty-prereq-${b.id}`}>
          <Icon name="lorc/locked-chest" size={12} color="#92400E" noShadow />
          <Text style={st.prereqText}>
            Unlock {reqW.name} first{reqWeaponUnlockHint ? ` · ${reqWeaponUnlockHint}` : '.'}
          </Text>
        </View>
      )}

      {/* Inline 1-tap swap bar when belt is full */}
      {isSwapping && b.requiresWeapon && onSwapWeapon && (
        <View style={st.swapStrip} testID={`bounty-swap-${b.id}`}>
          <Text style={st.swapPrompt}>Belt full — swap out:</Text>
          <View style={st.swapBtns}>
            {belt.map(eqId => {
              const eqW = getArmoryWeapon(eqId, builds);
              if (!eqW) return null;
              return (
                <TouchableOpacity
                  key={eqId}
                  onPress={() => {
                    sfx('confirm');
                    onSwapWeapon(eqId, b.requiresWeapon!);
                    onCloseSwap?.();
                  }}
                  style={st.swapChip}
                  activeOpacity={0.82}
                  accessibilityRole="button"
                >
                  <WeaponAvatar weapon={eqW} size={18} />
                  <Text style={st.swapChipText} numberOfLines={1}>{eqW.name}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* Row 2: Slim borderless progress bar + frameless inline reward summary */}
      <View style={st.rowTwo}>
        <BountyProgressBar
          ratio={pct}
          color={done ? COLORS.logicTeal : COLORS.actionYellow}
          label={barLabel}
          reduced={reduced}
        />

        <View style={st.rewardsRow}>
          {rewardW && !embedded && (
            <View style={st.rewardInline}>
              <WeaponAvatar weapon={rewardW} size={15} />
              <Text style={[st.rewardInlineWeapon, done && st.rewardInlineDone]} numberOfLines={1}>
                {rewardWOwned ? `Lv Up: ${rewardW.name}` : rewardW.name}
              </Text>
            </View>
          )}
          {evoRewardLabel && (
            <View style={st.rewardInline}>
              <Icon name="lorc/crystal-shine" size={11} color={done ? TONE.spent : '#6D28D9'} noShadow />
              <Text style={[st.rewardInlineEvo, done && st.rewardInlineDone]} numberOfLines={1}>
                {evoRewardLabel}
              </Text>
            </View>
          )}
          {hasPrimaryReward && <Text style={st.rewardDot}>·</Text>}
          <View style={st.rewardInline}>
            <Icon name="lorc/crown-coin" size={11} color={done ? TONE.spent : TONE.coin} noShadow />
            <Text style={[st.coinText, done && st.rewardInlineDone]}>+{b.reward.coins}¢</Text>
          </View>
          {embedded && bountiesNotYetOpen && !done && (
            <Text style={st.boardLockedNote} numberOfLines={1}>
              · Unlocks on 1-10
            </Text>
          )}
          {onJumpToBounty && (
            <TouchableOpacity
              testID={jumpTestID ?? `bounty-jump-${b.id}`}
              onPress={() => {
                sfx('click');
                onJumpToBounty();
              }}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={`View ${b.name} on Bounty Board`}
              style={st.jumpLink}
            >
              <Text style={st.jumpLinkText} numberOfLines={1}>Bounty Board ›</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
};

/** GPU-only scaleX bounty progress bar. */
export const BountyProgressBar: React.FC<{ ratio: number; color: string; label: string; reduced: boolean }> = ({
  ratio,
  color,
  label,
  reduced,
}) => {
  const clamped = Math.max(0, Math.min(1, ratio));
  const fill = useSharedValue(reduced ? clamped : 0);
  useEffect(() => {
    if (reduced) {
      fill.value = clamped;
      return;
    }
    fill.value = withTiming(clamped, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(fill);
  }, [clamped, reduced, fill]);

  const fillStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: fill.value }],
  }));

  return (
    <View style={st.barTrack}>
      <Animated.View style={[st.barFill, { backgroundColor: color }, fillStyle]} />
      <Text style={st.barText}>{label}</Text>
    </View>
  );
};

const st = StyleSheet.create({
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  cardEmbedded: {
    borderRadius: 9,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#D6CFC4',
    backgroundColor: COLORS.canvasWhite,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 6,
  },
  cardHero: { backgroundColor: '#FFFDF5', borderColor: '#B45309' },
  cardFocused: { backgroundColor: '#FFFBEB', borderColor: COLORS.actionYellow, borderWidth: 3 },
  cardDone: { backgroundColor: '#F4F1EC', borderColor: '#ABA397' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatarWrap: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  avatarWrapEmbedded: { width: 32, height: 32, borderRadius: 7 },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 9,
    backgroundColor: COLORS.paperBeige,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  iconBoxEmbedded: { width: 32, height: 32, borderRadius: 7 },
  iconBoxDone: { backgroundColor: COLORS.actionYellow },
  mainCol: { flex: 1, minWidth: 0, gap: 2 },
  actionCol: { alignItems: 'flex-end', justifyContent: 'center', flexShrink: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  name: { flexShrink: 1, fontWeight: '900', fontSize: 14, color: INK },
  nameEmbedded: { fontSize: 13 },
  desc: { fontSize: 12, color: INK, opacity: 0.78, lineHeight: 16 },
  claimedText: { fontSize: 11, fontWeight: '900', color: '#0F766E', letterSpacing: 0.4, flexShrink: 0 },
  onBeltMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#E6F8F4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  onBeltText: { fontSize: 14, fontWeight: '900', color: '#0F766E' },
  lockedMark: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#FEF3C7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  equipBtn: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 8,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: INK,
    paddingHorizontal: 10,
    paddingVertical: 5,
    minHeight: 30,
    justifyContent: 'center',
  },
  equipBtnCancel: { backgroundColor: COLORS.paperBeige },
  equipBtnText: { fontSize: 11.5, fontWeight: '900', color: INK },
  prereqBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEF9E7',
    borderRadius: 7,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  prereqText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '700', color: '#92400E', lineHeight: 15 },
  swapStrip: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5B75B',
    padding: 8,
    gap: 6,
  },
  swapPrompt: { fontSize: 11, fontWeight: '900', color: '#92400E' },
  swapBtns: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  swapChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 7,
    paddingVertical: 3,
    maxWidth: '100%',
  },
  swapChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: INK },
  rowTwo: { gap: 6 },
  barTrack: {
    height: 16,
    borderRadius: 8,
    backgroundColor: '#EAE3D7',
    overflow: 'hidden',
    justifyContent: 'center',
  },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' },
  barText: { textAlign: 'center', fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  rewardsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5 },
  rewardInline: { flexDirection: 'row', alignItems: 'center', gap: 4, maxWidth: '100%' },
  rewardInlineWeapon: { flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#92400E' },
  rewardInlineEvo: { flexShrink: 1, fontSize: 11.5, fontWeight: '800', color: '#5B21B6' },
  rewardInlineDone: { color: TONE.spent },
  rewardDot: { fontSize: 11.5, fontWeight: '900', color: '#A8A29E' },
  coinText: { fontSize: 11.5, fontWeight: '800', color: '#8A6100', fontVariant: ['tabular-nums'] },
  boardLockedNote: { flexShrink: 1, fontSize: 11, fontWeight: '700', color: TONE.spent },
  jumpLink: { marginLeft: 'auto', paddingHorizontal: 4, paddingVertical: 2 },
  jumpLinkText: { flexShrink: 1, fontSize: 11.5, fontWeight: '900', color: '#92400E' },
});

export default BountyCard;
