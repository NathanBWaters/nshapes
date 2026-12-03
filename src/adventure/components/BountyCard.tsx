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
  const scopeLabel = b.scope === 'single_fight' ? 'IN ONE BATTLE' : 'OVER TIME';
  const barLabel = b.scope === 'single_fight' && !done && cur > 0 ? `Best ${cur} / ${b.target}` : `${cur} / ${b.target}`;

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
      {/* Top Requirement Bridge: WITH <Weapon> + [ON BELT ✓] / [EQUIP] / [LOCKED WEAPON] */}
      <View style={st.bridgeRow}>
        {reqW ? (
          <View style={st.reqLeft}>
            <WeaponAvatar weapon={reqW} size={20} />
            <Text style={st.reqText} numberOfLines={1}>
              WITH: {reqW.name.toUpperCase()}
            </Text>
          </View>
        ) : (
          <View style={st.reqLeft}>
            <Icon name="lorc/trophy" size={14} color="#B45309" />
            <Text style={st.reqText} numberOfLines={1}>
              GENERAL BOUNTY
            </Text>
          </View>
        )}

        <View style={st.bridgeRight}>
          <View style={st.scopePill}>
            <Text style={st.scopeText}>{scopeLabel}</Text>
          </View>
          {!done && b.requiresWeapon && isOnBelt && (
            <View style={st.onBeltPill}>
              <Text style={st.onBeltText}>ON BELT ✓</Text>
            </View>
          )}
          {!done && b.requiresWeapon && !reqWeaponOwned && (
            <View style={st.needWeaponPill}>
              <Icon name="lorc/padlock" size={9} color="#92400E" noShadow />
              <Text style={st.needWeaponText}>NEED WEAPON</Text>
            </View>
          )}
          {canEquipCta && b.requiresWeapon && (
            <TouchableOpacity
              testID={`bounty-equip-${b.id}`}
              onPress={onEquipPress}
              style={st.equipBtn}
              activeOpacity={0.82}
              accessibilityRole="button"
              accessibilityLabel={`Equip ${reqW?.name ?? b.requiresWeapon}`}
            >
              <Text style={st.equipBtnText}>{isSwapping ? 'CANCEL' : 'EQUIP'}</Text>
            </TouchableOpacity>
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

      {/* Objective Head */}
      <View style={st.head}>
        <View style={[st.iconBox, embedded && st.iconBoxEmbedded, done && { backgroundColor: COLORS.actionYellow }]}>
          <Icon name={b.icon} size={embedded ? 18 : 22} color={INK} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={st.nameRow}>
            <Text style={[st.name, embedded && st.nameEmbedded]} numberOfLines={1}>{b.name}</Text>
            {done ? (
              <View style={st.claimedTag}>
                <Text style={st.claimedText}>CLAIMED ✓</Text>
              </View>
            ) : b.tier > 0 ? (
              <View style={st.tierTag}>
                <Text style={st.tierText}>Tier {b.tier}</Text>
              </View>
            ) : null}
          </View>
          <Text style={st.desc}>{b.description}</Text>
        </View>
      </View>

      <BountyProgressBar
        ratio={pct}
        color={done ? COLORS.logicTeal : COLORS.actionYellow}
        label={barLabel}
        reduced={reduced}
      />

      {/* Footer: Rewards + optional Bounty Board jump action */}
      <View style={st.rewardsRow}>
        {rewardW && !embedded && (
          <View style={[st.rewardStrip, st.rewardStripWeapon, done && st.chipDone]}>
            <WeaponAvatar weapon={rewardW} size={20} />
            <Text style={[st.rewardStripText, done && { color: TONE.spent }]} numberOfLines={1}>
              {rewardWOwned ? `Level Up: ${rewardW.name}` : `Unlocks Weapon: ${rewardW.name}`}
            </Text>
          </View>
        )}
        {rewardEvo && (
          <View style={[st.rewardStrip, st.rewardStripEvo, done && st.chipDone]}>
            {rewardEvoParent && <WeaponAvatar weapon={rewardEvoParent} size={20} />}
            <Icon name="lorc/crystal-shine" size={12} color={done ? TONE.spent : '#6D28D9'} />
            <Text style={[st.rewardStripTextEvo, done && { color: TONE.spent }]} numberOfLines={1}>
              {rewardEvoParent ? `${rewardEvoParent.name}: ${rewardEvo.name}` : rewardEvo.name}
            </Text>
          </View>
        )}
        <View style={[st.coinChip, done && st.chipDone]}>
          <Icon name="lorc/crown-coin" size={12} color={done ? TONE.spent : TONE.coin} />
          <Text style={[st.coinText, done && { color: TONE.spent }]}>+{b.reward.coins}¢</Text>
        </View>
        {embedded && bountiesNotYetOpen && !done && (
          <Text style={st.boardLockedNote} numberOfLines={1}>
            Bounty Board unlocks on 1-10
          </Text>
        )}
        {onJumpToBounty && (
          <TouchableOpacity
            testID={jumpTestID ?? `bounty-jump-${b.id}`}
            onPress={() => {
              sfx('click');
              onJumpToBounty();
            }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`View ${b.name} on Bounty Board`}
            style={st.jumpPill}
          >
            <Icon name="lorc/trophy" size={11} color="#92400E" noShadow />
            <Text style={st.jumpPillText} numberOfLines={1}>Bounty Board</Text>
            <Text style={st.jumpArrow}>›</Text>
          </TouchableOpacity>
        )}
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
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: INK,
    padding: 11,
    gap: 8,
  },
  cardEmbedded: {
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#B8B0A4',
    backgroundColor: COLORS.canvasWhite,
    padding: 9,
    gap: 7,
  },
  cardHero: { backgroundColor: '#FFFDF5', borderColor: '#B45309' },
  cardFocused: { backgroundColor: '#FFFBEB', borderColor: COLORS.actionYellow, borderWidth: 3 },
  cardDone: { backgroundColor: '#F4F1EC', borderColor: '#ABA397' },
  bridgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#E6DFD5',
    minWidth: 0,
  },
  reqLeft: { flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1, minWidth: 110 },
  reqText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.7, color: INK },
  bridgeRight: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 4, flexShrink: 1 },
  scopePill: { backgroundColor: COLORS.paperBeige, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2 },
  scopeText: { fontSize: 8.5, fontWeight: '900', color: TONE.spent, letterSpacing: 0.5 },
  onBeltPill: { backgroundColor: '#CCFBF1', borderRadius: 4, borderWidth: 1, borderColor: COLORS.tealSurface, paddingHorizontal: 6, paddingVertical: 2 },
  onBeltText: { fontSize: 9, fontWeight: '900', color: '#0F766E', letterSpacing: 0.5 },
  needWeaponPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF3C7',
    borderRadius: 4,
    borderWidth: 1,
    borderColor: '#D97706',
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  needWeaponText: { fontSize: 8.5, fontWeight: '900', color: '#92400E', letterSpacing: 0.4 },
  equipBtn: { backgroundColor: COLORS.actionYellow, borderRadius: 5, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 7, paddingVertical: 2 },
  equipBtnText: { fontSize: 9.5, fontWeight: '900', color: INK, letterSpacing: 0.5 },
  prereqBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  prereqText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#92400E', lineHeight: 15 },
  swapStrip: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D97706',
    padding: 7,
    gap: 5,
  },
  swapPrompt: { fontSize: 10.5, fontWeight: '900', color: '#92400E' },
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
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  iconBox: { width: 40, height: 40, borderRadius: 9, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.paperBeige, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  iconBoxEmbedded: { width: 34, height: 34, borderRadius: 8, borderWidth: 1.5 },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 },
  name: { flex: 1, flexShrink: 1, fontWeight: '900', fontSize: 14.5, color: INK },
  nameEmbedded: { fontSize: 13.5 },
  desc: { fontSize: 12, color: INK, opacity: 0.82 },
  claimedTag: { backgroundColor: COLORS.logicTeal, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2, flexShrink: 0 },
  claimedText: { fontSize: 9, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.8 },
  tierTag: { backgroundColor: COLORS.deepOnyx, borderRadius: 4, paddingHorizontal: 5, paddingVertical: 2, flexShrink: 0 },
  tierText: { fontSize: 9, fontWeight: '900', color: COLORS.actionYellow, letterSpacing: 0.6 },
  barTrack: { height: 18, borderRadius: 5, borderWidth: 1.5, borderColor: INK, backgroundColor: COLORS.paperBeige, overflow: 'hidden', justifyContent: 'center' },
  barFill: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, transformOrigin: 'left center' },
  barText: { textAlign: 'center', fontSize: 11, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  rewardsRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  rewardStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 999,
    borderWidth: 1.5,
    paddingLeft: 5,
    paddingRight: 9,
    paddingVertical: 2,
    maxWidth: '100%',
  },
  rewardStripWeapon: { backgroundColor: '#FEF9C3', borderColor: '#D97706' },
  rewardStripEvo: { backgroundColor: '#F3E8FF', borderColor: '#7C3AED' },
  rewardStripText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#92400E' },
  rewardStripTextEvo: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#5B21B6' },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: TONE.coinPale, borderRadius: 999, borderWidth: 1.5, borderColor: TONE.coin, paddingHorizontal: 8, paddingVertical: 2 },
  coinText: { fontSize: 11.5, fontWeight: '900', color: '#7A5600', fontVariant: ['tabular-nums'] },
  chipDone: { backgroundColor: '#EAE5DD', borderColor: TONE.spentEdge },
  boardLockedNote: { flexShrink: 1, fontSize: 10.5, fontWeight: '700', color: TONE.spent },
  jumpPill: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FEF3C7',
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  jumpPillText: { flexShrink: 1, fontSize: 10.5, fontWeight: '900', color: '#92400E' },
  jumpArrow: { fontSize: 13, fontWeight: '900', color: '#92400E', lineHeight: 14 },
});

export default BountyCard;
