/**
 * Level preview sheet — 4-tab folder switcher (`Brief` | `Enemy` | `Objectives` | `Weapon Belt`) above sticky Start Fight footer.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image, View, Text, StyleSheet, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming, type AnimatedStyle } from 'react-native-reanimated';
import type { ViewStyle } from 'react-native';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { band, sfx } from '@/audio';
import { BTN_PRESS, EASE, MS, OVERLAP, SCREEN_SHIFT, exitMs, reducedFadeMs, stayDelay, stayTiming } from '@/utils/motion';
import { Circle, Path, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, NB3_ASSETS, PaperRibbon, PaperSurface, PassiveArtIcon, StitchedButton, TornBanner, WeaponArtIcon } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import type { AdventureSave, AppliedWeaponSwap, LevelChallengeDef, LevelDef, MechanicDef, PassiveId, SummitBlueprint, SynergyAttrId, WeaponEvolutionDef } from '../types';
import { FINALE_BOSS_PROFILES } from '@/utils/alienRoster';
import { prefetchAlienEnemyAssets } from '@/components/enemies/alienEnemyRegistry';
import { prefetchBiomeBackdrop } from './StageBackdrop';
import { getBiome } from '../data/biomes';
import { foeDisplay, levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { getFighter, FIGHTERS } from '../data/fighters';
import { getPassive } from '../data/passives';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { armoryBaseWeapon, getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { isMapKeyClaimed, mapKeyOnLevel } from '../data/mapKeys';
import WeaponExplainer, { type WeaponExplainerSummitBlueprintConfig, type WeaponExplainerSwapLensConfig } from './WeaponExplainer';
import SwapLensTray, { countUsedSwapLensSlots, isWeaponEligibleForLens, swapLensOwnersMap } from './SwapLensTray';
import { STARTER_SWAP_LENS_ID, appliedSwapFromLens, getSwapLens, swapsForWeapon } from '../swaps';
import { getWeaponEvolution } from '../data/evolutions';
import { resolveEffectiveParrySpec } from '../engine/parry';
import { EXTRA_TRAIT_HP_SCALE, applyChallengeModifiersToLevel } from '../engine/dimensions';
import { FRIENDLY_TAILWIND, consecutiveLossesFor, isTailwindOffered, shouldEnableLossStreakNudge } from '../data/relief';
import { challengeBonusRewardOf, clearRewardOf, isFighterTrial } from '../data/rewards';
import { TOGGLE_CHALLENGES_DEBUT_LEVEL, composeChallengeModifiers, describeMainObjective, describeModifierEffect, levelChallengesOf, levelMaxStars } from '../data/levelChallenges';
import ParryPreviewCard from './ParryPreviewCard';
import { DimensionLadderCard, type WaveDimensionSummary } from './DimensionLadderCard';
import { FighterPassivesList, HazardNotices, SynergySummaryChips, WeaponEvolutionChip } from './SharedCards';
import { getCounterDebutBrief } from '../data/levelBriefs';
import { BriefVisualCard, CounterDebutCard } from './BriefVisualCard';
import { activeChallengeTogglesFor, charmSlots, completedChallengesFor, defeatedFinaleBossesOf, equipSwapLens, equipWeaponEvolution, equippedCharms, equippedEvolutionOf, equippedLensForWeapon, getLockReason, isLevelCleared, isMapAndCampUnlocked, levelStarsEarned, markCoachMarkSeen, swapLensSlotsOf, toggleActiveBlueprint, unequipSwapLens, weaponBuilds } from '../progress';
import type { WeaponBuilds } from '../data/weaponStats';
import {
  filterAndSortArmoryDetailed, isSynergyGroupActive, reorderCharmSlots,
  selectEvolutionTriggerGroupAll, selectSynergyGroupAll, toggleEvolutionTriggerGroup,
  toggleEvolutionTriggerSub, toggleSynergyFilterGroup, toggleSynergySubAttr,
  type EvolutionTriggerFilterToken, type EvolutionTriggerGroupId, type EvolutionTriggerId,
  type EvolutionTriggerMatchMode, type SynergyFilterToken, type SynergyMatchMode,
} from '../loadoutPresets';
import { beltSynergyAttrSetWithOrder, getFeaturesForLevel, isBareTutorialRun, resolveAdventureWeaponSwaps, summarizeBeltSynergiesWithOrder } from '../loadout';
import { useColorblind } from '@/utils/cardColors';
import { SYNERGY_ATTR_META, SYNERGY_FILTER_GROUPS, expandFilterGroups, type SynergyFilterGroupId } from '../ui/synergyMeta';
import { buildBeltSlotDescriptors, type BeltSlotDescriptor, type HintSaveContext } from '../ui/evolutionViewModel';
import { assistStepsFor, companionVoice, resolvePracticeLevel, shouldShowPassiveHud } from '../coach';
import CompanionBubble from './CompanionBubble';
import { RotatingCaret } from './armoryHudShared';
import { AnimatedDisclosure, Btn, INK, TONE, TactilePressable } from './ui';
import { BATTLE_BRIEFING_STYLES, BattleBriefingFooter, BattleBriefingHeader, BattleBriefingTabs, BattleGoalCard, BattleGoalsHeader, BattleRulesStrip, type BriefingTabItem } from './BattleBriefingChrome';
import { UnlockableAvatar, describeRewardUnlocks } from './rewards';
import { formatBattleShort, formatVsFoe } from '../battleLabels';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { PLAYER_SWAPPED_BELT_COACH_KEY } from '@/spotlight/catalog';
import { FocusedWeaponBar } from './armory/FocusedWeaponBar';
import { SynergyFilterBar, type ArmoryFilterTab } from './armory/SynergyFilterBar';
import { WeaponBeltBanners } from './armory/WeaponBeltStrip';
import { DraggableBeltSlot, resolveUnderstudyDragPreview, useDeclarativeBeltDrag } from './armory/DeclarativeBeltReorder';
import { adventureLeaderboardScope, type SocialAudience, type SocialLeaderboardEntry, type SocialMetric } from '@/social/protocol';
import { AdventureCoopPreviewBar, type AdventureCoopPreviewBarProps } from './AdventureCoopPreviewBar';

export { PLAYER_SWAPPED_BELT_COACH_KEY };

/** True when opening 1-6 Rainbow Hunt should coach the player to swap Rainbow Charm onto their belt. */
export const shouldShowRainbowSwapCoach = (
  level: Pick<LevelDef, 'id' | 'rules'>,
  save: AdventureSave
): boolean => {
  if (level.id !== '1-6' || level.rules.sandbox) return false;
  if (isLevelCleared(save, level.id)) return false;
  if (!save.armory.includes('rainbow-charm')) return false;
  if (equippedCharms(save).includes('rainbow-charm')) return false;
  if (save.seenCoachMarks.includes(PLAYER_SWAPPED_BELT_COACH_KEY)) return false;
  return true;
};

type PreviewTab = 'briefing' | 'enemy' | 'objectives' | 'loadout';

const plainCoopHealthTag = (mult: number): string =>
  mult === 2 ? 'Double Health' : mult === 3 ? 'Triple Health' : `${mult}-Player Health`;

const formatPlainEnemyAbility = (raw: string): string =>
  raw
    .replace(/\b2×\s*damage\b/gi, 'Double Damage')
    .replace(/\b3×\s*damage\b/gi, 'Triple Damage')
    .replace(/\bheals\s+1\s+HP\b/gi, 'heals 1 Health')
    .replace(/\binactivity\b/gi, 'without a match')
    .replace(/\bon invalid match\b/gi, 'on a wrong match')
    .replace(/\bon invalid\b/gi, 'on a wrong match');

interface Props {
  level: LevelDef | null;
  save: AdventureSave;
  onClose: () => void;
  onPlay: (level: LevelDef) => void;
  onSelectFighter: (f: CharacterName) => void;
  onSelectCharm: (id: string) => void;
  onSelectEvolution?: (weaponId: string, evolutionId: string) => void;
  onJumpToBounty?: (bountyId: string) => void;
  onShowMechanic: (id: string) => void;
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  onToggleChallenge?: (levelId: string, challengeId: string) => void;
  onToggleTailwind?: (active: boolean) => void;
  onApplyLoadout?: (nextSave: AdventureSave) => void;
  onReorderCharm?: (fromIndex: number, toIndex: number) => void;
  /** Optional explicit Swap Lens & Trophy Blueprint handlers (fall back to `onApplyLoadout` when omitted) */
  onEquipSwapLens?: (lensId: string, weaponId: string) => void;
  onUnequipSwapLens?: (lensId: string) => void;
  onToggleBlueprint?: (blueprintId: string) => void;
  onTestLoadout?: () => void;
  localBestDpm?: number | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: (scope: string, view?: SocialAudience, metric?: SocialMetric, options?: { lockScope?: boolean }) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  initialTab?: PreviewTab;
  coopBar?: AdventureCoopPreviewBarProps | null;
  exit?: 'slide' | 'screen' | 'cut';
}

const SHEET_RISE = 96;
const DOUBLE_TAP_MS = 400;
const TAB_ORDER: Record<PreviewTab, number> = { briefing: 0, enemy: 1, objectives: 2, loadout: 3 };
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const EMPTY_STRINGS: string[] = [];
const EMPTY_TRIGGERS: EvolutionTriggerFilterToken[] = [];
const EMPTY_RECOMMENDED_SET: ReadonlySet<CharacterName> = new Set();
const IS_JEST_ENV = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const MemoBattleBriefingHeader = React.memo(BattleBriefingHeader);
const MemoBattleBriefingTabs = React.memo(BattleBriefingTabs) as typeof BattleBriefingTabs;
const MemoSynergyFilterBar = React.memo(SynergyFilterBar);

type ArmedWeaponEvo = { weapon: Weapon; evolution: NonNullable<ReturnType<typeof getWeaponEvolution>> };

function useStableCallback<Args extends unknown[], R>(fn: ((...args: Args) => R) | undefined): (...args: Args) => R | undefined {
  const fnRef = useRef(fn);
  useIsomorphicLayoutEffect(() => { fnRef.current = fn; }, [fn]);
  return useCallback((...args: Args) => fnRef.current?.(...args), []);
}

function useProgressiveCount(total: number, initialCount: number, stepCount: number, minVisible = initialCount): [number, () => void] {
  const floor = Math.min(total, Math.max(initialCount, minVisible));
  const [count, setCount] = useState<number>(() => (IS_JEST_ENV ? total : floor));
  useEffect(() => {
    if (IS_JEST_ENV || total <= floor) { setCount(total); return; }
    setCount(prev => (prev < floor ? floor : prev > total ? total : prev));
  }, [total, floor]);
  useEffect(() => {
    if (IS_JEST_ENV || count >= total) return;
    let rafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const step = () => { timerId = setTimeout(() => setCount(prev => Math.min(total, prev + stepCount)), 0); };
    if (typeof requestAnimationFrame === 'function') rafId = requestAnimationFrame(step);
    else timerId = setTimeout(() => setCount(prev => Math.min(total, prev + stepCount)), 16);
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [count, total, stepCount]);
  const flushAll = useCallback(() => setCount(total), [total]);
  return [IS_JEST_ENV ? total : Math.min(total, Math.max(floor, count)), flushAll];
}

const FighterPickerTile: React.FC<{
  name: CharacterName; passives: readonly PassiveId[]; selected: boolean; recommended: boolean; onSelect: (name: CharacterName) => void;
}> = React.memo(function FighterPickerTile({ name, passives, selected, recommended, onSelect }) {
  const textScale = useTextScale();
  const handlePress = useCallback(() => onSelect(name), [name, onSelect]);
  return (
    <TactilePressable testID={`preview-fighter-${name}`} onPress={handlePress} translateY={BTN_PRESS.smallTranslateY} style={[st.fighter, selected && st.fighterSel]} accessibilityRole="button" accessibilityState={{ selected }}>
      <FighterAvatar character={name} size={42} mood="idle" reaction={null} animate={false} lightweight />
      <Text style={[st.fighterName, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{name}</Text>
      <View style={st.passiveIcons}>
        {passives.map(id => <PassiveArtIcon key={id} passiveId={id} fallbackIcon={getPassive(id).icon} size={16} color={INK} />)}
      </View>
      {recommended && <View style={st.rec}><Text style={[st.recText, { fontSize: scaleText(11, textScale) }]}>STRONG</Text></View>}
    </TactilePressable>
  );
});

const LoadoutFighterStrip: React.FC<{
  unlockedFighters: readonly (typeof FIGHTERS)[number][]; selectedFighter: CharacterName; recommendedSet: ReadonlySet<CharacterName>; onSelectFighter: (name: CharacterName) => void;
}> = React.memo(function LoadoutFighterStrip({ unlockedFighters, selectedFighter, recommendedSet, onSelectFighter }) {
  const textScale = useTextScale();
  const selectedIdx = useMemo(() => unlockedFighters.findIndex(f => f.name === selectedFighter), [unlockedFighters, selectedFighter]);
  const [visibleCount, flushAll] = useProgressiveCount(unlockedFighters.length, 6, 4, selectedIdx >= 6 ? selectedIdx + 2 : 6);
  return (
    <>
      <Text style={[st.section, { fontSize: scaleText(12, textScale) }]}>FIGHTER</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} onScrollBeginDrag={flushAll} contentContainerStyle={{ gap: 8, paddingBottom: 2, paddingTop: 4 }}>
        {unlockedFighters.slice(0, visibleCount).map(f => (
          <FighterPickerTile key={f.name} name={f.name} passives={f.passives} selected={f.name === selectedFighter} recommended={recommendedSet.has(f.name)} onSelect={onSelectFighter} />
        ))}
      </ScrollView>
    </>
  );
});

const LoadoutPassivesCard: React.FC<{ levelId: string; fighterName: CharacterName }> = React.memo(function LoadoutPassivesCard({ levelId, fighterName }) {
  const textScale = useTextScale();
  const [expanded, setExpanded] = useState(false);
  useEffect(() => { setExpanded(false); }, [levelId]);
  const fighter = getFighter(fighterName);
  return (
    <View style={st.abilitiesWrap} testID="preview-passives">
      <TactilePressable testID="preview-passives-toggle" onPress={() => { sfx('click'); setExpanded(v => !v); }} translateY={BTN_PRESS.smallTranslateY}
        accessibilityRole="button" accessibilityState={{ expanded }} accessibilityLabel={`${fighter.name}: ${fighter.summary}`} style={st.abilitiesSummaryRow}>
        <View style={st.abilitiesSummaryLeft}>
          {fighter.passives.map(id => <PassiveArtIcon key={id} passiveId={id} fallbackIcon={getPassive(id).icon} size={17} color={INK} />)}
          <Text style={[st.abilitiesSummaryText, { fontSize: scaleText(12, textScale) }]} numberOfLines={2}>{fighter.summary}</Text>
        </View>
        <View style={st.abilitiesCaretRow}>
          <Text style={[st.abilitiesSummaryCaret, { fontSize: scaleText(11.5, textScale) }]}>{expanded ? 'Hide' : 'Details'}</Text>
          <RotatingCaret open={expanded} size={11.5} color={PAPER.teal} />
        </View>
      </TactilePressable>
      <AnimatedDisclosure visible={expanded} travelY={6}>
        <FighterPassivesList fighter={fighter.name} compact />
      </AnimatedDisclosure>
    </View>
  );
});

const ArmoryCarouselTile: React.FC<{
  weapon: Weapon; isEquipped: boolean; isViewing: boolean; wLevel: number; evoUnlockedCount: number; matchedEvoCount: number; matchedTriggerEvoCount: number; evolutionsOn: boolean; swapBadgeKind?: 'active_bp' | 'lens' | null; onPressWeapon: (id: string) => void;
}> = React.memo(function ArmoryCarouselTile({ weapon, isEquipped, isViewing, wLevel, evoUnlockedCount, matchedEvoCount, matchedTriggerEvoCount, evolutionsOn, swapBadgeKind, onPressWeapon }) {
  const textScale = useTextScale();
  const id = weapon.id;
  const handlePress = useCallback(() => onPressWeapon(id), [id, onPressWeapon]);
  const plateCfg = isViewing ? NB3_BATTLE_UI_SLICES.briefingWeaponCardSelected : NB3_BATTLE_UI_SLICES.briefingWeaponCard;
  const isTriggerBadge = matchedTriggerEvoCount > 0;
  return (
    <TactilePressable testID={`charm-${id}`} onPress={handlePress} translateY={BTN_PRESS.smallTranslateY} style={[st.charm, isEquipped && st.charmEquipped, isViewing && st.charmViewing]}
      accessibilityRole="button" accessibilityState={{ selected: isEquipped }}
      accessibilityLabel={`${weapon.name}${isEquipped ? ', equipped' : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${isEquipped ? 'unequip' : 'equip'}`}>
      <NineSlicePlate source={isViewing ? NB3_BATTLE_UI_ASSETS.briefingWeaponCardSelected : NB3_BATTLE_UI_ASSETS.briefingWeaponCard} slice={plateCfg.slice} edgeWidth={plateCfg.edgeWidth} style={st.charmNb3Plate} />
      {isViewing && (<><View pointerEvents="none" style={st.viewingMarkerHidden} testID={`charm-viewing-${id}`} /><View pointerEvents="none" style={st.viewingEmeraldBar} /></>)}
      {isEquipped && <View style={st.equippedBadge} testID={`charm-equipped-${id}`}><CraftIcon name="check-badge" size={21} sticker /></View>}
      {swapBadgeKind === 'active_bp' ? (
        <View style={[st.charmSwapPip, st.slotBlueprintPip]} testID={`charm-bp-pip-${id}`} pointerEvents="none">
          <Icon name="lorc/trophy" size={9} color="#D97706" noShadow />
        </View>
      ) : swapBadgeKind === 'lens' ? (
        <View style={st.charmSwapPip} testID={`charm-swap-pip-${id}`} pointerEvents="none">
          <Icon name="delapouite/card-exchange" size={9} color="#0F766E" noShadow />
        </View>
      ) : null}
      <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={46} />
      <Text style={[st.fighterName, { textAlign: 'center', fontSize: scaleText(11.5, textScale) }]} numberOfLines={2}>{weapon.name}{weaponLevelSuffix(wLevel)}</Text>
      {evolutionsOn && evoUnlockedCount > 0 && (
        <View style={st.evoPips}>{Array.from({ length: evoUnlockedCount }, (_, pip) => <View key={pip} style={[st.evoPipDot, st.evoPipDotOn]} />)}</View>
      )}
      {evolutionsOn && matchedEvoCount > 0 ? (
        <View style={[st.evoMatchCarouselTag, isTriggerBadge && st.evoTriggerMatchCarouselTag]} testID={`preview-evo-match-${id}`}>
          <CraftIcon name={isTriggerBadge ? 'target' : 'sparkles'} size={11} />
          <Text style={[st.evoMatchCarouselText, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
            {isTriggerBadge
              ? matchedTriggerEvoCount === 1 ? 'Trigger' : `${matchedTriggerEvoCount} Triggers`
              : matchedEvoCount === 1 ? 'Evolve' : `${matchedEvoCount} Evolve`}
          </Text>
        </View>
      ) : null}
    </TactilePressable>
  );
});

const LoadoutArmoryCarousel: React.FC<{
  weapons: readonly Weapon[]; equippedSet: ReadonlySet<string>; singleFocusedId: string | null; builds: WeaponBuilds;
  evoIdsByWeapon: ReadonlyMap<string, string[]>; filterMatchByWeapon: ReadonlyMap<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string>; matchingTriggerEvoIds: ReadonlySet<string> }>;
  evolutionsOn: boolean; swapBadgeByWeapon?: ReadonlyMap<string, 'active_bp' | 'lens'>; onPressWeapon: (id: string) => void;
}> = React.memo(function LoadoutArmoryCarousel({ weapons, equippedSet, singleFocusedId, builds, evoIdsByWeapon, filterMatchByWeapon, evolutionsOn, swapBadgeByWeapon, onPressWeapon }) {
  const [visibleCount, flushAll] = useProgressiveCount(weapons.length, 8, 8, 8);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} onScrollBeginDrag={flushAll} contentContainerStyle={{ gap: 7, paddingTop: 5, paddingBottom: 3, paddingRight: 6 }}>
      {weapons.slice(0, visibleCount).map(w => (
        <ArmoryCarouselTile
          key={w.id} weapon={w} isEquipped={equippedSet.has(w.id)} isViewing={singleFocusedId === w.id}
          wLevel={builds[w.id]?.level ?? 1} evoUnlockedCount={evoIdsByWeapon.get(w.id)?.length ?? 0}
          matchedEvoCount={filterMatchByWeapon.get(w.id)?.matchingEvoIds.size ?? 0}
          matchedTriggerEvoCount={filterMatchByWeapon.get(w.id)?.matchingTriggerEvoIds.size ?? 0}
          evolutionsOn={evolutionsOn} swapBadgeKind={swapBadgeByWeapon?.get(w.id) ?? null} onPressWeapon={onPressWeapon}
        />
      ))}
    </ScrollView>
  );
});

const LoadoutBeltSection: React.FC<{
  charms: readonly string[]; slots: number; activeSlotCap?: number; beltSlots: readonly BeltSlotDescriptor[]; builds: WeaponBuilds;
  evolutionsOn: boolean; equippedEvoByWeapon: ReadonlyMap<string, string | null>; singleFocusedId: string | null; selectedSlot: number | null;
  swapBadgeByWeapon?: ReadonlyMap<string, 'active_bp' | 'lens'>; swapEligibleWeaponIds?: ReadonlySet<string>;
  firstSwapEligibleSlotIdx?: number; selectedLensActive?: boolean; previewScrollRef?: React.RefObject<ScrollView | null>;
  canDragReorder: boolean; beltDrag: ReturnType<typeof useDeclarativeBeltDrag>; lockedSlotTip: BeltSlotDescriptor | null;
  workshopUnlocked: boolean; understudyIdx: number; understudyTargetName?: string; previewUnderstudyText: string | null;
  onToggleLockedTip: (desc: BeltSlotDescriptor) => void; onSelectBeltSlot: (weaponId: string, slotIndex: number) => void; onOpenWorkshop?: () => void;
}> = React.memo(function LoadoutBeltSection({
  charms, slots, activeSlotCap, beltSlots, builds, evolutionsOn, equippedEvoByWeapon, singleFocusedId, selectedSlot,
  swapBadgeByWeapon, swapEligibleWeaponIds, firstSwapEligibleSlotIdx = -1, selectedLensActive = false, previewScrollRef,
  canDragReorder, beltDrag, lockedSlotTip, workshopUnlocked, understudyIdx, understudyTargetName, previewUnderstudyText,
  onToggleLockedTip, onSelectBeltSlot, onOpenWorkshop,
}) {
  const textScale = useTextScale();
  return (
    <>
      <View style={st.beltHeaderRow}>
        <Text style={[st.section, { marginTop: 0, fontSize: scaleText(12, textScale) }]}>
          WEAPON BELT{' '}
          <Text style={[st.sectionHint, { fontSize: scaleText(11.5, textScale) }]}>
            {activeSlotCap !== undefined && activeSlotCap < slots ? `${Math.min(charms.length, activeSlotCap)}/${activeSlotCap} active` : `${charms.length}/${slots}`}
          </Text>
        </Text>
      </View>
      <View style={st.slotRow} testID="preview-charm-slots">
        {beltSlots.map(desc => {
          if (!desc.unlocked) {
            return (
              <TactilePressable key={`locked-${desc.slotNumber}`} testID={`preview-slot-locked-${desc.slotNumber}`} onPress={() => onToggleLockedTip(desc)}
                translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityLabel={`Locked weapon slot: ${desc.tooltip}`}
                style={[st.slot, st.slotLockedGhost, lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive]}>
                <CraftIcon name="lock" size={16} />
                <Text style={st.slotLockedLabel} numberOfLines={1}>{desc.badgeLabel}</Text>
              </TactilePressable>
            );
          }
          const i = desc.index;
          const id = charms[i];
          const w = id ? getArmoryWeapon(id, builds) : undefined;
          const hasEvo = Boolean(id && evolutionsOn && equippedEvoByWeapon.get(id));
          const badgeKind = id ? swapBadgeByWeapon?.get(id) : undefined;
          const isSwapEligible = Boolean(id && selectedLensActive && swapEligibleWeaponIds?.has(id));
          const isSwapIneligible = Boolean(id && selectedLensActive && !isSwapEligible);
          const isFirstSwapSpotlightSlot = i === firstSwapEligibleSlotIdx;
          const isInspected = Boolean(id && (singleFocusedId === id || selectedSlot === i));
          const isBenched = activeSlotCap !== undefined && i >= activeSlotCap;
          const slotNode = w ? (
            <TactilePressable testID={`preview-slot-${i}`} hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }} onPress={() => onSelectBeltSlot(id, i)}
              translateY={BTN_PRESS.smallTranslateY} accessibilityRole="button" accessibilityState={{ selected: isInspected }}
              style={[st.slot, st.slotEquippedBase, isInspected && st.slotSelected, isSwapEligible && st.slotSwapEligible, isSwapIneligible && st.slotSwapIneligible, isBenched && st.slotBenched]}
              accessibilityLabel={
                isSwapEligible
                  ? `${w.name}, compatible. Tap to socket selected Swap Lens`
                  : isSwapIneligible
                    ? `${w.name}, doesn't fit selected Swap Lens. Tap to see why`
                    : `${w.name}, equipped${isBenched ? ', paused by Compact Belt challenge' : ''}. Tap to inspect${canDragReorder ? ', or drag sideways to reorder' : ''}`
              }>
              <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingWeaponCard} slice={NB3_BATTLE_UI_SLICES.briefingWeaponCard.slice} edgeWidth={{ top: 10, right: 10, bottom: 11, left: 10 }} style={st.slotNb3Plate} />
              <WeaponArtIcon weaponId={w.id} fallbackIcon={w.icon} size={36} />
              {hasEvo && !isBenched && <View style={st.slotEvoDot}><CraftIcon name="sparkles" size={11} /></View>}
              {!isBenched && badgeKind === 'active_bp' ? (
                <View style={[st.slotSwapPip, st.slotBlueprintPip]} testID={`preview-slot-bp-pip-${i}`} pointerEvents="none">
                  <Icon name="lorc/trophy" size={9} color="#D97706" noShadow />
                </View>
              ) : !isBenched && badgeKind === 'lens' ? (
                <View style={st.slotSwapPip} testID={`preview-slot-swap-pip-${i}`} pointerEvents="none">
                  <Icon name="delapouite/card-exchange" size={9} color="#0F766E" noShadow />
                </View>
              ) : null}
              {isBenched && <View style={st.slotBenchedBadge} pointerEvents="none"><Text style={st.slotBenchedBadgeText}>OFF</Text></View>}
            </TactilePressable>
          ) : (
            <View testID={`preview-slot-${i}`} style={[st.slot, isBenched && st.slotBenched]}>
              <Text style={st.slotEmpty}>{isBenched ? '—' : '+'}</Text>
            </View>
          );
          return (
            <DraggableBeltSlot key={i} index={i} hasWeapon={Boolean(w)} enabled={canDragReorder && !selectedLensActive} unlockedCount={charms.length} dragController={beltDrag} dropRingTestID={`preview-slot-drop-ring-${i}`}>
              {isFirstSwapSpotlightSlot ? (
                <SpotlightTarget id="belt-slot:first-swap-eligible" scrollRef={previewScrollRef}>
                  {slotNode}
                </SpotlightTarget>
              ) : (
                slotNode
              )}
            </DraggableBeltSlot>
          );
        })}
      </View>
      <WeaponBeltBanners
        testIdPrefix="preview" lockedSlotTip={lockedSlotTip} workshopUnlocked={workshopUnlocked} onOpenWorkshop={onOpenWorkshop}
        understudyIdx={understudyIdx} understudyTargetName={understudyTargetName}
        understudyWarningText="Understudy is first on your belt — tap it and press ▶ below to move right and copy!"
        understudyLinkText={understudyTargetName ? `Understudy ← copies ${understudyTargetName}` : undefined}
        previewUnderstudyText={previewUnderstudyText}
      />
    </>
  );
});

const LoadoutFocusedWeaponSection: React.FC<{
  weapon: Weapon; charms: readonly string[]; slots: number; builds: WeaponBuilds; focusedSlotIdx: number; focusedIsEquipped: boolean;
  evolutionsOn: boolean; showEvolutionsWhenClosed?: boolean; equippedEvolutionId: string | null; unlockedEvolutionIds: string[]; beltSynergyIds: ReadonlySet<SynergyAttrId>;
  mirroredWeapon?: Weapon; highlightBaseMatch: boolean; highlightedEvolutionIds?: ReadonlySet<string>; highlightedTriggerEvolutionIds?: ReadonlySet<string>; activeFilterAttrs?: ReadonlySet<SynergyAttrId>;
  evolutionLabTier: number; evolutionScrollRef?: React.RefObject<ScrollView | null>; saveContext: HintSaveContext; reduced: boolean;
  activeSwap?: readonly AppliedWeaponSwap[] | null; swapLensConfig?: WeaponExplainerSwapLensConfig; summitBlueprintConfig?: WeaponExplainerSummitBlueprintConfig;
  onToggleEquip: (id: string) => void;
  onSwapIntoSlot: (slotIdx: number, newWeaponId: string) => void; onReorderSlot?: (from: number, to: number) => void;
  onPressSynergyTag?: (attr: SynergyAttrId) => void; onSelectEvolution: (weaponId: string, evoId: string) => void; onJumpToBounty?: (bountyId: string) => void;
}> = React.memo(function LoadoutFocusedWeaponSection(p) {
  const explainerOpacity = useSharedValue(1);
  const explainerLift = useSharedValue(0);
  const prevIdRef = useRef<string | null>(p.weapon.id);
  useEffect(() => {
    if (prevIdRef.current !== null && prevIdRef.current !== p.weapon.id) {
      if (p.reduced) {
        explainerOpacity.value = 0.72;
        explainerOpacity.value = stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui });
        explainerLift.value = 0;
      } else {
        explainerOpacity.value = 0.25;
        explainerLift.value = 4;
        explainerOpacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
        explainerLift.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
      }
    }
    prevIdRef.current = p.weapon.id;
  }, [p.weapon.id, p.reduced, explainerOpacity, explainerLift]);
  useEffect(() => () => { cancelAnimation(explainerOpacity); cancelAnimation(explainerLift); }, [explainerOpacity, explainerLift]);
  const explainerAnimStyle = useAnimatedStyle(() => ({ opacity: explainerOpacity.value, transform: [{ translateY: explainerLift.value }] }));
  return (
    <View style={st.focusedWeaponShell} testID="preview-charm-guide">
      <FocusedWeaponBar testIdPrefix="preview" weapon={p.weapon} charms={p.charms} slots={p.slots} builds={p.builds} focusedSlotIdx={p.focusedSlotIdx}
        focusedIsEquipped={p.focusedIsEquipped} onToggleEquip={p.onToggleEquip} onSwapIntoSlot={p.onSwapIntoSlot} onReorderSlot={p.onReorderSlot} beltFullNoteTestId="preview-belt-full-note" />
      <Animated.View style={explainerAnimStyle}>
        <WeaponExplainer key={p.weapon.id} weapon={p.weapon} build={p.builds[p.weapon.id]} evolutionMode={p.evolutionsOn ? 'select' : 'none'}
          showEvolutionsWhenClosed={p.showEvolutionsWhenClosed ?? true}
          equippedEvolutionId={p.equippedEvolutionId} unlockedEvolutionIds={p.unlockedEvolutionIds} beltSynergyIds={p.beltSynergyIds} mirroredWeapon={p.mirroredWeapon}
          highlightBaseMatch={p.highlightBaseMatch} highlightedEvolutionIds={p.highlightedEvolutionIds} highlightedTriggerEvolutionIds={p.highlightedTriggerEvolutionIds} activeFilterAttrs={p.activeFilterAttrs}
          onPressSynergyTag={p.onPressSynergyTag} evolutionLabTier={p.evolutionLabTier} evolutionScrollRef={p.evolutionScrollRef} saveContext={p.saveContext}
          activeSwap={p.activeSwap} swapLensConfig={p.swapLensConfig} summitBlueprintConfig={p.summitBlueprintConfig}
          onSelectEvolution={p.onSelectEvolution} onJumpToBounty={p.onJumpToBounty} defaultOpen={false} />
      </Animated.View>
    </View>
  );
});

const LoadoutEvolutionsSection: React.FC<{
  beltSynergyLinks: ReturnType<typeof summarizeBeltSynergiesWithOrder>; evolutionsOn: boolean; hasUnlockedEvos: boolean;
  armedWeaponEvos: readonly ArmedWeaponEvo[]; evolutionLabTier: number; colorblind: boolean; textScale: number; onFocusWeapon: (weaponId: string) => void;
}> = React.memo(function LoadoutEvolutionsSection({ beltSynergyLinks, evolutionsOn, hasUnlockedEvos, armedWeaponEvos, evolutionLabTier, colorblind, textScale, onFocusWeapon }) {
  if (beltSynergyLinks.length === 0 && !(evolutionsOn && hasUnlockedEvos)) return null;
  return (
    <View style={st.evoBoxWrap} testID="preview-evolutions">
      {beltSynergyLinks.length > 0 && (
        <View style={st.evoRibbonHeader}>
          <PaperRibbon tone="purple" notches="right" size="xs" craftIcon="chain-link" label="BELT SYNERGY LINKS" textStyle={st.evoRibbonText} />
        </View>
      )}
      <PaperSurface tone="lavender" stitched stitchInset={3.5} stitchColor="rgba(142, 98, 184, 0.36)" radius={11} borderColor="#AB8FD4" elevation="none" contentStyle={st.evoBox}>
        {beltSynergyLinks.length > 0 && <SynergySummaryChips links={beltSynergyLinks} />}
        {evolutionsOn && hasUnlockedEvos && (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CraftIcon name="sparkles" size={16} />
              <Text style={st.evoHintTitle}>
                {armedWeaponEvos.length > 0 ? `${armedWeaponEvos.length} armed evolution${armedWeaponEvos.length === 1 ? '' : 's'} (tap to switch)` : 'No evolution armed on current belt'}
              </Text>
            </View>
            {armedWeaponEvos.length > 0 ? (
              <View style={st.armedEvoStrip}>
                {armedWeaponEvos.map(({ weapon, evolution }) => (
                  <WeaponEvolutionChip key={evolution.id} weapon={weapon} evolution={evolution} labTier={evolutionLabTier} colorblind={colorblind} onPress={() => onFocusWeapon(weapon.id)} testID={`preview-evo-${evolution.id}`} />
                ))}
              </View>
            ) : (
              <Text style={[st.evoHintSub, { fontSize: scaleText(11, textScale) }]}>
                Equip a weapon with an unlocked Evolution, or complete Weapon Bounties at Camp.
              </Text>
            )}
          </View>
        )}
      </PaperSurface>
    </View>
  );
});

const isSvgEl = (comp: unknown): boolean => typeof comp === 'function' || typeof comp === 'string' || (typeof comp === 'object' && comp !== null);
const HAS_SVG_PATH = isSvgEl(Svg) && isSvgEl(Path);

const LevelPreview: React.FC<Props> = props => {
  const { level, onClose, exit = 'slide' } = props;
  const reduced = useReducedMotion();
  const { height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const [shown, setShown] = useState<LevelDef | null>(level);
  const [closing, setClosing] = useState(false);
  const [foeCue, setFoeCue] = useState(0);
  const dim = useSharedValue(level ? 1 : 0);
  const rise = useSharedValue(level ? 0 : SHEET_RISE);
  const fade = useSharedValue(level ? 1 : 0);
  const contentO = useSharedValue(level ? 1 : 0);
  const contentY = useSharedValue(level ? 0 : 8);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitSafetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpen = useRef(!!level);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const clearExitSafetyTimer = useCallback(() => {
    if (exitSafetyTimer.current !== null) { clearTimeout(exitSafetyTimer.current); exitSafetyTimer.current = null; }
  }, []);
  const finishExit = useCallback(() => {
    clearExitSafetyTimer();
    if (wasOpen.current) return;
    setShown(null); setClosing(false);
  }, [clearExitSafetyTimer]);

  useEffect(() => {
    if (!level) return;
    void prefetchBiomeBackdrop(level.biome);
    void prefetchAlienEnemyAssets(levelFoe(level).name);
  }, [level]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    clearExitSafetyTimer();
    if (level) {
      const midExit = !wasOpen.current && shownRef.current !== null;
      setShown(level); setClosing(false);
      if (!wasOpen.current) {
        const enter = reduced ? reducedFadeMs(MS.feedback) : MS.panel;
        dim.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.quick) : MS.quick, easing: EASE.ui });
        rise.value = reduced ? 0 : withTiming(0, { duration: enter, easing: EASE.enterSoft });
        fade.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
        contentO.value = reduced
          ? stayTiming(1, { duration: reducedFadeMs(MS.feedback), easing: EASE.ui })
          : withDelay(OVERLAP.primaryMs, withTiming(1, { duration: MS.quick, easing: EASE.ui }));
        contentY.value = reduced
          ? 0
          : withDelay(OVERLAP.primaryMs, withTiming(0, { duration: MS.quick, easing: EASE.enterSoft }));
        if (!midExit) timer.current = setTimeout(() => setFoeCue(c => c + 1), reduced ? 0 : MS.feedback);
      }
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    let exitSettled = false;
    const finishExitOnce = () => {
      if (exitSettled) return;
      exitSettled = true;
      finishExit();
    };
    const onGone = (finished?: boolean) => { 'worklet'; if (finished) runOnJS(finishExitOnce)(); };
    if (exit === 'screen' && !SCREEN_INSTANT) {
      const out = exitMs(reduced ? reducedFadeMs(MS.screen) : MS.screen);
      const lead = reduced ? 0 : OVERLAP.exitContentLeadMs;
      setClosing(true);
      contentO.value = stayTiming(0, { duration: Math.max(60, out - lead), easing: EASE.exitSoft });
      dim.value = stayDelay(lead, stayTiming(0, { duration: Math.max(60, out - lead), easing: EASE.exitSoft }));
      fade.value = stayTiming(0, { duration: out, easing: EASE.exitSoft }, onGone);
      if (!exitSettled) exitSafetyTimer.current = setTimeout(finishExitOnce, out + 80);
      return;
    }
    if (exit !== 'slide') {
      dim.value = 0; rise.value = SHEET_RISE; fade.value = 0; contentO.value = 0; contentY.value = 0; setShown(null);
      return;
    }
    const out = exitMs(reduced ? reducedFadeMs(MS.panel) : MS.panel);
    const lead = reduced ? 0 : OVERLAP.exitContentLeadMs;
    const shellOut = Math.max(60, out - lead);
    setClosing(true);
    contentO.value = stayTiming(0, { duration: shellOut, easing: EASE.exitSoft });
    contentY.value = reduced ? 0 : withTiming(8, { duration: shellOut, easing: EASE.exitSoft });
    dim.value = stayDelay(lead, stayTiming(0, { duration: shellOut, easing: EASE.exitSoft }));
    rise.value = reduced ? rise.value : withDelay(lead, withTiming(SHEET_RISE, { duration: shellOut, easing: EASE.exitSoft }));
    fade.value = reduced
      ? stayTiming(0, { duration: out, easing: EASE.exitSoft }, onGone)
      : stayDelay(lead, stayTiming(0, { duration: shellOut, easing: EASE.exitSoft }, onGone));
    if (!exitSettled) exitSafetyTimer.current = setTimeout(finishExitOnce, out + 80);
  }, [level, exit, reduced, dim, rise, fade, contentO, contentY, finishExit, clearExitSafetyTimer]);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    clearExitSafetyTimer();
    cancelAnimation(dim); cancelAnimation(rise); cancelAnimation(fade); cancelAnimation(contentO); cancelAnimation(contentY);
  }, [clearExitSafetyTimer, dim, rise, fade, contentO, contentY]);

  useAndroidBackHandler(() => { onClose(); return true; }, Boolean(level));
  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const backdropStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const sheetStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: rise.value }] }));
  const contentAnimStyle = useAnimatedStyle(() => ({ opacity: contentO.value, transform: [{ translateY: contentY.value }] }));
  if (!shown) return null;

  return (
    <View style={[StyleSheet.absoluteFill, st.layer]} pointerEvents={closing ? 'none' : 'box-none'} testID="preview-sheet-root"
      role={closing ? undefined : 'dialog'} aria-modal={!closing} accessibilityViewIsModal={!closing}
      accessibilityElementsHidden={closing} importantForAccessibility={closing ? 'no-hide-descendants' : 'auto'}>
      <Animated.View style={[st.backdrop, StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none" />
      <View
        style={[st.overlay, {
          paddingTop: Math.max(isShortLandscape ? 8 : 18, insets.top + (isShortLandscape ? 6 : 14)),
          paddingBottom: Math.max(isShortLandscape ? 8 : 20, insets.bottom + (isShortLandscape ? 6 : 16)),
          paddingLeft: Math.max(14, insets.left), paddingRight: Math.max(14, insets.right),
        }]}
        pointerEvents={closing ? 'none' : 'box-none'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheetWrap, isShortLandscape && st.sheetCompactLandscape, sheetStyle]}>
          <SheetContent {...props} level={shown} foeCue={foeCue} closing={closing} isShortLandscape={isShortLandscape} winH={winH} contentStyle={contentAnimStyle} />
        </Animated.View>
      </View>
    </View>
  );
};

const renderUnlockChip = (unlock: ReturnType<typeof describeRewardUnlocks>[number], revealed: boolean, key: number, avatarSize: number, iconSize: number) =>
  revealed ? (
    <View key={key} style={[st.unlockChip, st.chipDone]}>
      <UnlockableAvatar display={unlock} size={avatarSize} fighterMood="idle" iconSize={iconSize} iconColor={TONE.spent} interactive />
      <Text style={[st.unlockText, { color: TONE.spent }]} numberOfLines={1}>{unlock.revealed}</Text>
    </View>
  ) : (
    <View key={key} style={st.unlockChip}>
      <MysteryQuestionBadge />
      <Text style={st.unlockText}>{unlock.secret}</Text>
    </View>
  );

const SheetContent: React.FC<Props & { level: LevelDef; foeCue: number; closing: boolean; isShortLandscape: boolean; winH: number; contentStyle: AnimatedStyle<ViewStyle> }> = ({
  level, save, onClose, onPlay, onSelectFighter, onSelectCharm, onSelectEvolution, onJumpToBounty, onShowMechanic,
  onOpenCamp, onToggleChallenge, onToggleTailwind, onApplyLoadout, onReorderCharm, onEquipSwapLens, onUnequipSwapLens, onToggleBlueprint, onTestLoadout,
  localBestDpm = null, onOpenLeaderboard, initialTab = 'briefing', coopBar = null, foeCue, closing, isShortLandscape, winH, contentStyle,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const reduced = useReducedMotion();
  const spotlight = useSpotlightOptional();
  const finaleProfile = level.finaleBossSlug ? FINALE_BOSS_PROFILES[level.finaleBossSlug] : null;
  const defeatedFinaleBosses = useMemo(() => defeatedFinaleBossesOf(save), [save]);
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  const [focusCharm, setFocusCharm] = useState<string | null>(null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [localTailwind, setLocalTailwind] = useState<boolean>(Boolean(save.tailwindActive));
  const [localToggles, setLocalToggles] = useState<string[]>(() => activeChallengeTogglesFor(save, level.id));
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedLensId, setSelectedLensId] = useState<string | null>(null);
  const [ineligibleLensWeaponId, setIneligibleLensWeaponId] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<ArmoryFilterTab>('effects');
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const [selectedEvoTriggers, setSelectedEvoTriggers] = useState<EvolutionTriggerFilterToken[]>([]);
  const [evoTriggerMatchMode, setEvoTriggerMatchMode] = useState<EvolutionTriggerMatchMode>('any');
  const lastCharmTapRef = useRef<{ id: string; at: number } | null>(null);
  const previewScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    setActiveTab(initialTab); setSelectedSlot(null); setSelectedLensId(null); setIneligibleLensWeaponId(null); setLockedSlotTip(null);
    setFilterTab('effects'); setSelectedSynergies([]); setSynergyMatchMode('all');
    setSelectedEvoTriggers([]); setEvoTriggerMatchMode('any'); lastCharmTapRef.current = null;
  }, [level.id, initialTab]);
  useEffect(() => { setLocalTailwind(Boolean(save.tailwindActive)); }, [save.tailwindActive, level.id]);
  const savedTogglesForLevel = save.activeChallengeToggles?.[level.id];
  useEffect(() => { setLocalToggles(savedTogglesForLevel ? [...savedTogglesForLevel] : []); }, [savedTogglesForLevel, level.id]);

  const tailwindOffered = isTailwindOffered(level, save);
  const tailwindOn = tailwindOffered && localTailwind;
  const lossStreak = consecutiveLossesFor(save, level.id);
  const stuckNudgeActive = shouldEnableLossStreakNudge(level, save) && (assistStepsFor(level, lossStreak)?.length ?? 0) > 0;

  const handleToggleTailwind = () => {
    const next = !tailwindOn;
    setLocalTailwind(next);
    onToggleTailwind?.(next);
  };
  const handleToggleChallenge = useCallback((challengeId: string) => {
    sfx('click');
    const turningOn = !localToggles.includes(challengeId);
    setLocalToggles(prev => (prev.includes(challengeId) ? prev.filter(id => id !== challengeId) : [...prev, challengeId]));
    if (turningOn && localTailwind) { setLocalTailwind(false); onToggleTailwind?.(false); }
    onToggleChallenge?.(level.id, challengeId);
  }, [level.id, localToggles, localTailwind, onToggleChallenge, onToggleTailwind]);

  const biome = getBiome(level.biome);
  const foe = useMemo(() => levelFoe(level), [level]);
  const mech = getMechanic(level.introduces);
  const lock = getLockReason(save, level);
  const effectiveLock = coopBar && !coopBar.isHost ? null : lock;
  const cleared = isLevelCleared(save, level.id);
  const earnedStars = levelStarsEarned(save, level);
  const maxStars = levelMaxStars(level);
  const levelChallenges = useMemo(() => levelChallengesOf(level), [level]);
  const alwaysOnChallenges = useMemo(() => levelChallenges.filter(c => c.mode === 'always_on'), [levelChallenges]);
  const toggleChallenges = useMemo(() => levelChallenges.filter(c => c.mode === 'toggle'), [levelChallenges]);
  const completedChallengeSet = useMemo(() => new Set(completedChallengesFor(save, level.id)), [save, level.id]);
  const effectiveActiveToggles = tailwindOn ? EMPTY_STRINGS : localToggles;
  const activeToggleSet = useMemo(() => new Set(effectiveActiveToggles), [effectiveActiveToggles]);
  const activeToggleChallenges = useMemo(() => toggleChallenges.filter(c => activeToggleSet.has(c.id)), [toggleChallenges, activeToggleSet]);
  const activeToggleStars = useMemo(() => activeToggleChallenges.reduce((sum, c) => sum + c.stars, 0), [activeToggleChallenges]);
  const activeChallengeModifier = useMemo(() => composeChallengeModifiers(levelChallenges, effectiveActiveToggles), [levelChallenges, effectiveActiveToggles]);
  const clearReward = useMemo(() => clearRewardOf(level), [level]);
  const bonusReward = useMemo(() => challengeBonusRewardOf(level), [level]);
  const timed = !!level.rules.timer;
  const accuracy = level.starRule?.kind === 'accuracy';
  const activeModifierTags = useMemo(() => describeModifierEffect(activeChallengeModifier, timed, false), [activeChallengeModifier, timed]);
  const activeModifierDetailTags = useMemo(() => describeModifierEffect(activeChallengeModifier, timed, true), [activeChallengeModifier, timed]);
  const deferCharmLesson = level.introduces === 'charm' && save.armory.length < 4;
  const isNew = !deferCharmLesson && !save.seenMechanics.includes(level.introduces);
  const mapAndCampOpen = isMapAndCampUnlocked(save);
  const effectiveLevel = useMemo(
    () => (level.rules.sandbox ? level : applyChallengeModifiersToLevel(level, activeChallengeModifier)),
    [level, activeChallengeModifier]
  );
  const baseParrySpec = resolveEffectiveParrySpec(
    effectiveLevel,
    effectiveLevel.foes[effectiveLevel.foes.length - 1],
    activeChallengeModifier.forcedCounterParry
  );
  const parryWindupScale = (tailwindOn ? FRIENDLY_TAILWIND.parryWindupScale : 1) * Math.max(0.6, 1 - (activeChallengeModifier.parrySpeedBonusPct ?? 0));
  const parrySpec = useMemo(() => (baseParrySpec ? { ...baseParrySpec, windupMs: Math.round(baseParrySpec.windupMs * parryWindupScale) } : null), [baseParrySpec, parryWindupScale]);
  const gearOn = !isBareTutorialRun(level, save);
  const battleKey = mapKeyOnLevel(level.id);
  const battleKeyUnclaimed = Boolean(battleKey && !isMapKeyClaimed(save, battleKey));
  const coopHpScale = coopBar ? Math.max(1, coopBar.hpMultiplier) : 1;
  const challengeHpScale = (1 + (activeChallengeModifier.foeHpBonusPct ?? 0)) * (activeChallengeModifier.extraTraits ? EXTRA_TRAIT_HP_SCALE : 1);
  const baseTotalHp = level.foes.reduce((a, f) => a + f.hp, 0);
  const totalHp = Math.round(baseTotalHp * challengeHpScale * coopHpScale);
  const displayHearts = level.rules.hearts === 0 ? 0 : Math.max(1, Math.min(activeChallengeModifier.heartsCap ?? 99, level.rules.hearts + (tailwindOn ? FRIENDLY_TAILWIND.extraHearts : 0) - (activeChallengeModifier.heartsPenalty ?? 0)));
  const timerScale = (tailwindOn ? FRIENDLY_TAILWIND.timerScale : 1) * (1 - (activeChallengeModifier.clockPenaltyPct ?? 0));
  const displayTimer = level.rules.timer ? Math.max(20, Math.round(level.rules.timer * timerScale)) : undefined;
  const moveScale = (tailwindOn ? FRIENDLY_TAILWIND.moveScale : 1) * (1 - (activeChallengeModifier.clockPenaltyPct ?? 0));
  const displayMoves = level.rules.moves ? Math.max(4, Math.round(level.rules.moves * moveScale) - (activeChallengeModifier.movesPenalty ?? 0)) : undefined;
  const compactBeltCap = activeChallengeModifier.maxWeapons;
  const mainObjectiveText = describeMainObjective(level, foe.name);

  const slots = useMemo(() => charmSlots({ stars: save.stars, clearedLevels: save.clearedLevels, upgrades: save.upgrades } as AdventureSave), [save.stars, save.clearedLevels, save.upgrades]);
  const charms = useMemo(() => equippedCharms({ charms: save.charms, armory: save.armory, stars: save.stars, clearedLevels: save.clearedLevels, upgrades: save.upgrades } as AdventureSave), [save.charms, save.armory, save.stars, save.clearedLevels, save.upgrades]);
  const equippedCharmSet = useMemo(() => new Set(charms), [charms]);
  const builds = useMemo(() => weaponBuilds({ armory: save.armory, stars: save.stars, clearedLevels: save.clearedLevels, completedBounties: save.completedBounties, legacyWeaponTiers: save.legacyWeaponTiers, weaponTuning: save.weaponTuning } as AdventureSave), [save.armory, save.stars, save.clearedLevels, save.completedBounties, save.legacyWeaponTiers, save.weaponTuning]);
  const beltSlots = useMemo(() => buildBeltSlotDescriptors({ stars: save.stars, clearedLevels: save.clearedLevels, upgrades: save.upgrades, workshopUnlocked: save.workshopUnlocked, armory: save.armory }), [save.stars, save.clearedLevels, save.upgrades, save.workshopUnlocked, save.armory]);
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergiesWithOrder(charms), [charms]);
  const levelFeatures = useMemo(
    () => getFeaturesForLevel(level, {
      seenMechanics: save.seenMechanics, stars: save.stars, clearedLevels: save.clearedLevels,
      coinsUnlocked: save.coinsUnlocked, unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
      swapsUnlocked: save.swapsUnlocked, unlockedSwapLenses: save.unlockedSwapLenses,
      activeBlueprintId: save.activeBlueprintId,
    } as AdventureSave),
    [level, save.seenMechanics, save.stars, save.clearedLevels, save.coinsUnlocked, save.unlockedWeaponEvolutions, save.swapsUnlocked, save.unlockedSwapLenses, save.activeBlueprintId]
  );
  const evolutionsOn = gearOn && levelFeatures.has('evolutions');
  const swapsOn = gearOn && levelFeatures.has('swaps');
  const hasSwapLensesPanel = swapsOn && Boolean(save.swapsUnlocked || (save.unlockedSwapLenses?.length ?? 0) > 0);
  const unlockedLensCount = save.unlockedSwapLenses?.length ?? 0;
  const starterLensOwned = (save.unlockedSwapLenses ?? []).includes(STARTER_SWAP_LENS_ID);
  const starterLensSocketed = Boolean(save.equippedSwapLenses?.[STARTER_SWAP_LENS_ID]?.weaponId);
  const show32SwapNudge = level.id === '3-2' && swapsOn && starterLensOwned && !starterLensSocketed;

  const blueprints = useMemo(() => save.summitBlueprints ?? [], [save.summitBlueprints]);
  const blueprintByWeaponId = useMemo(() => {
    const map = new Map<string, SummitBlueprint>();
    for (const bp of blueprints) map.set(bp.weaponId, bp);
    return map;
  }, [blueprints]);
  const activeBlueprint = useMemo(
    () => (save.activeBlueprintId ? blueprints.find(b => b.id === save.activeBlueprintId) ?? null : null),
    [blueprints, save.activeBlueprintId]
  );
  const adventureSwaps = useMemo(
    () => (swapsOn ? resolveAdventureWeaponSwaps(save, charms, builds) : []),
    [swapsOn, save, charms, builds]
  );
  const lensOwners = useMemo(() => swapLensOwnersMap(save), [save]);
  const usedLensSlots = useMemo(() => countUsedSwapLensSlots(save), [save]);
  const maxLensSlots = swapLensSlotsOf(save);
  const firstSwapEligibleSlotIdx = useMemo(() => {
    if (!hasSwapLensesPanel) return -1;
    const candidateLens = selectedLensId ?? save.unlockedSwapLenses?.[0] ?? null;
    if (!candidateLens) return -1;
    return charms.findIndex(wId => isWeaponEligibleForLens(save, wId, candidateLens));
  }, [hasSwapLensesPanel, selectedLensId, save, charms]);

  const swapBadgeByWeapon = useMemo(() => {
    const map = new Map<string, 'active_bp' | 'lens'>();
    if (!swapsOn) return map;
    for (const id of save.armory) {
      if (activeBlueprint && activeBlueprint.weaponId === id) map.set(id, 'active_bp');
      else if (equippedLensForWeapon(save, id)) map.set(id, 'lens');
    }
    return map;
  }, [swapsOn, save, activeBlueprint]);

  const swapEligibleWeaponIds = useMemo(() => {
    const set = new Set<string>();
    if (!selectedLensId) return set;
    for (const id of charms) {
      if (isWeaponEligibleForLens(save, id, selectedLensId)) set.add(id);
    }
    return set;
  }, [selectedLensId, charms, save]);

  const activeSwapsForWeapon = useCallback(
    (weaponId: string): readonly AppliedWeaponSwap[] | null => {
      if (!swapsOn) return null;
      const resolved = swapsForWeapon(adventureSwaps, weaponId);
      if (resolved.length > 0) return resolved;
      if (activeBlueprint && activeBlueprint.weaponId === weaponId) {
        return activeBlueprint.swaps;
      }
      const equippedLens = equippedLensForWeapon(save, weaponId);
      if (equippedLens) {
        const lens = getSwapLens(equippedLens.lensId);
        if (lens) {
          const evoId = equippedLens.evoId ?? equippedEvolutionOf(save, weaponId) ?? undefined;
          return [appliedSwapFromLens(lens, weaponId, evoId)];
        }
      }
      return null;
    },
    [swapsOn, adventureSwaps, activeBlueprint, save]
  );

  const handleEquipSwapLens = useStableCallback((lensId: string, weaponId: string) => {
    if (onEquipSwapLens) onEquipSwapLens(lensId, weaponId);
    else onApplyLoadout?.(equipSwapLens(save, lensId, weaponId));
  });
  const handleUnequipSwapLens = useStableCallback((lensId: string) => {
    if (onUnequipSwapLens) onUnequipSwapLens(lensId);
    else onApplyLoadout?.(unequipSwapLens(save, lensId));
  });
  const handleToggleBlueprint = useStableCallback((blueprintId: string) => {
    if (onToggleBlueprint) onToggleBlueprint(blueprintId);
    else onApplyLoadout?.(toggleActiveBlueprint(save, blueprintId));
  });
  const evolutionLabTier = save.upgrades.evolution_lab ?? 0;

  const evoIdsByWeapon = useMemo(() => {
    const map = new Map<string, string[]>();
    for (const evoId of save.unlockedWeaponEvolutions ?? EMPTY_STRINGS) {
      const def = getWeaponEvolution(evoId);
      const wId = def?.weaponId ?? (evoId.indexOf(':') > 0 ? evoId.slice(0, evoId.indexOf(':')) : undefined);
      if (!wId) continue;
      const list = map.get(wId);
      if (list) list.push(evoId); else map.set(wId, [evoId]);
    }
    return map;
  }, [save.unlockedWeaponEvolutions]);

  const unlockedOwnedEvos = useMemo<WeaponEvolutionDef[]>(() => {
    const owned = new Set(save.armory);
    const list: WeaponEvolutionDef[] = [];
    for (const evoId of save.unlockedWeaponEvolutions ?? EMPTY_STRINGS) {
      const def = getWeaponEvolution(evoId);
      if (def && owned.has(def.weaponId)) list.push(def);
    }
    return list;
  }, [save.armory, save.unlockedWeaponEvolutions]);
  const showEvolutionTriggers = evolutionsOn && unlockedOwnedEvos.length > 0;
  const activeEvoTriggers = showEvolutionTriggers ? selectedEvoTriggers : EMPTY_TRIGGERS;

  useEffect(() => {
    if (!showEvolutionTriggers) {
      setFilterTab('effects');
      setSelectedEvoTriggers([]);
    }
  }, [showEvolutionTriggers]);

  const equippedEvoByWeapon = useMemo(() => {
    const map = new Map<string, string | null>();
    const evoSlice = { equippedEvolutions: save.equippedEvolutions, unlockedWeaponEvolutions: save.unlockedWeaponEvolutions };
    for (const wId of charms) map.set(wId, equippedEvolutionOf(evoSlice, wId));
    return map;
  }, [charms, save.equippedEvolutions, save.unlockedWeaponEvolutions]);

  const armedWeaponEvos = useMemo<ArmedWeaponEvo[]>(
    () => charms.map(wId => {
      const evoId = equippedEvoByWeapon.get(wId) ?? null;
      const def = evoId ? getWeaponEvolution(evoId) : undefined;
      const weapon = getArmoryWeapon(wId, builds);
      return def && weapon ? { weapon, evolution: def } : null;
    }).filter((x): x is ArmedWeaponEvo => Boolean(x)),
    [charms, equippedEvoByWeapon, builds]
  );

  const explainerSaveContext = useMemo<HintSaveContext>(() => ({
    stars: save.stars, armory: save.armory, completedBounties: save.completedBounties, bountyProgress: save.bountyProgress,
    bountiesUnlocked: save.bountiesUnlocked, claimedMapKeys: save.claimedMapKeys, unlockedFighters: save.unlockedFighters,
    unlockedWeaponEvolutions: save.unlockedWeaponEvolutions, equippedEvolutions: save.equippedEvolutions, upgrades: save.upgrades,
  }), [save.stars, save.armory, save.completedBounties, save.bountyProgress, save.bountiesUnlocked, save.claimedMapKeys, save.unlockedFighters, save.unlockedWeaponEvolutions, save.equippedEvolutions, save.upgrades]);

  const unlockedFightersList = useMemo(() => FIGHTERS.filter(f => save.unlockedFighters.includes(f.name)), [save.unlockedFighters]);
  const recommendedFighterSet = useMemo<ReadonlySet<CharacterName>>(() => (level.recommended?.length ? new Set(level.recommended) : EMPTY_RECOMMENDED_SET), [level.recommended]);

  const stableSelectFighter = useStableCallback(onSelectFighter);
  const stableClose = useStableCallback(onClose);
  const stableOpenLeaderboard = useStableCallback(onOpenLeaderboard);
  const stableJumpToBounty = useStableCallback(onJumpToBounty);
  const stableOpenWorkshop = useStableCallback(onOpenCamp ? () => onOpenCamp('workshop') : undefined);
  const hasJumpToBounty = Boolean(save.bountiesUnlocked && onJumpToBounty);
  const hasOpenCamp = Boolean(onOpenCamp);
  const hasReorderCallback = Boolean(onApplyLoadout || onReorderCharm);
  const handleSelectEvolution = useStableCallback((weaponId: string, evoId: string) => {
    if (onSelectEvolution) onSelectEvolution(weaponId, evoId);
    else if (onApplyLoadout) onApplyLoadout(equipWeaponEvolution(save, weaponId, evoId));
  });

  const fighter = getFighter(save.selectedFighter);
  const charmsFull = charms.length >= slots;
  const practice = !!level.rules.sandbox;
  const effectiveAttributes: readonly AttributeName[] = practice
    ? resolvePracticeLevel(level, save).rules.attributes
    : effectiveLevel.rules.attributes;
  const totalEarnedStars = useMemo(() => Object.values(save.stars).reduce((a, b) => a + b, 0), [save.stars]);

  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  const seenIds = spotlight?.persisted.seenIds;
  const spotlightActive = Boolean(spotlight?.isActive);
  useEffect(() => { if (closing) dismissTransient?.(); }, [closing, dismissTransient]);

  const trialFighter = isFighterTrial(level) ? FIGHTERS.find(f => f.signature === level.introduces) : undefined;
  const showPassives = gearOn && shouldShowPassiveHud(level, save);
  const hasEnemyTab = !practice;
  const hasObjectivesTab = !practice;
  const hasLoadoutTab = gearOn && (save.armory.length > 0 || save.unlockedFighters.length > 1 || swapsOn);
  const show16RainbowSwapCoach = !lock && gearOn && hasLoadoutTab && shouldShowRainbowSwapCoach(level, save);
  const effectiveTab: PreviewTab =
    activeTab === 'loadout' && !hasLoadoutTab ? 'briefing'
    : activeTab === 'enemy' && !hasEnemyTab ? 'briefing'
    : activeTab === 'objectives' && !hasObjectivesTab ? 'briefing'
    : activeTab;
  const hasTabs = hasEnemyTab || hasObjectivesTab || hasLoadoutTab;
  const prevTabRef = useRef<PreviewTab>(effectiveTab);
  const tabO = useSharedValue(1);
  const tabX = useSharedValue(0);
  useEffect(() => {
    if (prevTabRef.current === effectiveTab) return;
    const dir = TAB_ORDER[effectiveTab] >= TAB_ORDER[prevTabRef.current] ? 1 : -1;
    prevTabRef.current = effectiveTab;
    if (SCREEN_INSTANT) { tabO.value = 1; tabX.value = 0; return; }
    cancelAnimation(tabO);
    cancelAnimation(tabX);
    tabO.value = reduced ? 0.35 : 0.25;
    tabO.value = stayTiming(1, { duration: reduced ? reducedFadeMs(MS.feedback) : MS.feedback, easing: EASE.ui });
    if (reduced) {
      tabX.value = 0;
    } else {
      tabX.value = dir * SCREEN_SHIFT.compactPx;
      tabX.value = withTiming(0, { duration: MS.feedback, easing: EASE.enterSoft });
    }
    return () => { cancelAnimation(tabO); cancelAnimation(tabX); };
  }, [effectiveTab, reduced, tabO, tabX]);
  const tabPaneStyle = useAnimatedStyle(() => ({
    opacity: tabO.value,
    transform: [{ translateX: tabX.value }],
  }));

  useEffect(() => {
    if (!triggerTour || !seenIds || spotlightActive || closing || lock || practice) return;
    if (
      show16RainbowSwapCoach &&
      (effectiveTab === 'briefing' || effectiveTab === 'loadout') &&
      !seenIds.includes('adv_preview_rainbow_swap')
    ) {
      const t = setTimeout(() => triggerTour('adv_preview_rainbow_swap', { speaker: save.selectedFighter }), 340);
      return () => clearTimeout(t);
    }
    if (totalEarnedStars < 1) return;
    const tourId = !deferCharmLesson && !seenIds.includes('adv_level_preview') ? 'adv_level_preview' : null;
    if (!tourId) return;
    const t = setTimeout(() => triggerTour(tourId, { speaker: save.selectedFighter }), 360);
    return () => clearTimeout(t);
  }, [triggerTour, seenIds, spotlightActive, closing, lock, practice, show16RainbowSwapCoach, effectiveTab, totalEarnedStars, deferCharmLesson, save.selectedFighter]);

  useEffect(() => {
    if (!triggerTour || !seenIds || spotlightActive || closing || lock) return;
    if (
      level.id === '3-2' &&
      effectiveTab === 'loadout' &&
      hasSwapLensesPanel &&
      unlockedLensCount > 0 &&
      !seenIds.includes('adv_swap_lenses_intro')
    ) {
      const t = setTimeout(() => triggerTour('adv_swap_lenses_intro', { speaker: save.selectedFighter }), 320);
      return () => clearTimeout(t);
    }
    if (effectiveTab !== 'loadout' || save.armory.length < 6 || !showEvolutionTriggers) return;
    if (seenIds.includes('adv_weapon_filters')) return;
    const t = setTimeout(() => triggerTour('adv_weapon_filters', { speaker: save.selectedFighter }), 320);
    return () => clearTimeout(t);
  }, [triggerTour, seenIds, spotlightActive, closing, lock, level.id, effectiveTab, hasSwapLensesPanel, unlockedLensCount, save.armory.length, showEvolutionTriggers, save.selectedFighter]);

  const armoryWeapons = useMemo(() => save.armory.map(id => getArmoryWeapon(id, builds)).filter((w): w is NonNullable<typeof w> => Boolean(w)), [save.armory, builds]);
  const hasAnyWeaponFilter = selectedSynergies.length > 0 || activeEvoTriggers.length > 0;
  const filteredArmoryMatches = useMemo(() => {
    if (!hasAnyWeaponFilter) return armoryWeapons.map(weapon => ({ weapon, baseMatches: true, matchingEvoIds: [] as string[], matchingTriggerEvoIds: [] as string[] }));
    return filterAndSortArmoryDetailed(
      { armory: save.armory, stars: save.stars, completedBounties: save.completedBounties, legacyWeaponTiers: save.legacyWeaponTiers, weaponTuning: save.weaponTuning, charms: save.charms, upgrades: save.upgrades, unlockedWeaponEvolutions: save.unlockedWeaponEvolutions } as AdventureSave,
      { quick: 'all', synergyFilters: selectedSynergies, synergyMatchMode, evolutionTriggerFilters: activeEvoTriggers, evolutionTriggerMatchMode: evoTriggerMatchMode, query: '', sort: 'shelves' }
    );
  }, [hasAnyWeaponFilter, armoryWeapons, save.armory, save.stars, save.completedBounties, save.legacyWeaponTiers, save.weaponTuning, save.charms, save.upgrades, save.unlockedWeaponEvolutions, selectedSynergies, synergyMatchMode, activeEvoTriggers, evoTriggerMatchMode]);
  const filteredCarouselWeapons = useMemo(() => filteredArmoryMatches.map(m => m.weapon), [filteredArmoryMatches]);
  const activeFilterAttrs = useMemo<ReadonlySet<SynergyAttrId> | undefined>(() => (selectedSynergies.length > 0 ? new Set(expandFilterGroups(selectedSynergies)) : undefined), [selectedSynergies]);
  const filterMatchByWeapon = useMemo(() => {
    const map = new Map<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string>; matchingTriggerEvoIds: ReadonlySet<string> }>();
    if (!hasAnyWeaponFilter) return map;
    for (const m of filteredArmoryMatches) {
      map.set(m.weapon.id, {
        baseMatches: m.baseMatches,
        matchingEvoIds: new Set(m.matchingEvoIds),
        matchingTriggerEvoIds: new Set(m.matchingTriggerEvoIds),
      });
    }
    return map;
  }, [filteredArmoryMatches, hasAnyWeaponFilter]);
  const expandedTraitGroups = useMemo(() => SYNERGY_FILTER_GROUPS.filter(g => g.expandable && isSynergyGroupActive(selectedSynergies, g.id)), [selectedSynergies]);

  const handlePressSynergyTag = useCallback((attr: SynergyAttrId) => { setFilterTab('effects'); setSelectedSynergies([attr]); }, []);
  const handleToggleSynergyGroup = useCallback((groupId: SynergyFilterGroupId) => setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, groupId)), []);
  const handleSelectSynergyGroupAll = useCallback((groupId: SynergyFilterGroupId) => setSelectedSynergies(prev => selectSynergyGroupAll(prev, groupId)), []);
  const handleToggleSynergySubAttr = useCallback((attr: SynergyAttrId) => setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr)), []);
  const handleClearSynergies = useCallback(() => setSelectedSynergies([]), []);
  const handleToggleTriggerGroup = useCallback((groupId: EvolutionTriggerGroupId) => setSelectedEvoTriggers(prev => toggleEvolutionTriggerGroup(prev, groupId)), []);
  const handleSelectTriggerGroupAll = useCallback((groupId: EvolutionTriggerGroupId) => setSelectedEvoTriggers(prev => selectEvolutionTriggerGroupAll(prev, groupId)), []);
  const handleToggleTriggerSub = useCallback((triggerId: EvolutionTriggerId) => setSelectedEvoTriggers(prev => toggleEvolutionTriggerSub(prev, triggerId)), []);
  const handleClearTriggers = useCallback(() => setSelectedEvoTriggers([]), []);
  const handleClearAllFilters = useCallback(() => { setSelectedSynergies([]); setSelectedEvoTriggers([]); }, []);
  const handleToggleLockedTip = useCallback((desc: BeltSlotDescriptor) => setLockedSlotTip(prev => (prev?.slotNumber === desc.slotNumber ? null : desc)), []);
  const handleSelectLens = useCallback((lensId: string | null) => {
    setSelectedLensId(lensId);
    setIneligibleLensWeaponId(null);
  }, []);

  const handleSelectBeltSlot = useStableCallback((weaponId: string, slotIndex: number) => {
    if (selectedLensId) {
      if (isWeaponEligibleForLens(save, weaponId, selectedLensId)) {
        sfx('confirm');
        if (typeof band?.cue === 'function') band.cue('charged');
        handleEquipSwapLens(selectedLensId, weaponId);
        setFocusCharm(weaponId);
        setSelectedSlot(slotIndex);
        setSelectedLensId(null);
        setIneligibleLensWeaponId(null);
        if (slotIndex === firstSwapEligibleSlotIdx) {
          spotlight?.notifyTargetActivated('belt-slot:first-swap-eligible');
        }
        return;
      }
      sfx('back');
      setLockedSlotTip(null);
      setIneligibleLensWeaponId(weaponId);
      return;
    }
    sfx('click');
    setLockedSlotTip(null);
    setFocusCharm(weaponId);
    setSelectedSlot(slotIndex);
  });

  const understudyIdx = charms.indexOf(UNDERSTUDY_ID);
  const understudyTarget = useMemo(() => (understudyIdx > 0 ? getArmoryWeapon(charms[understudyIdx - 1], builds) ?? null : null), [understudyIdx, charms, builds]);

  const auditionWeapon = (id: string) => {
    if (typeof band?.previewWeaponJoin === 'function') band.previewWeaponJoin(id, builds[id]?.level ?? 1);
    else if (typeof band?.audition === 'function') band.audition(id);
  };
  const applySaveFallback = (nextSave: AdventureSave) => {
    if (onApplyLoadout) { onApplyLoadout(nextSave); return; }
    if (nextSave.selectedFighter !== save.selectedFighter) onSelectFighter(nextSave.selectedFighter);
    for (const oldId of charms) if (!nextSave.charms.includes(oldId)) onSelectCharm(oldId);
    for (const newId of nextSave.charms) if (!charms.includes(newId)) onSelectCharm(newId);
  };

  const handleReorder = useStableCallback((from: number, to: number) => {
    if (to < 0 || to >= charms.length || from === to) return;
    sfx('click');
    if (onReorderCharm) onReorderCharm(from, to);
    else if (onApplyLoadout) onApplyLoadout(reorderCharmSlots(save, from, to));
    setSelectedSlot(to);
  });
  const canDragReorder = charms.length > 1 && hasReorderCallback;
  const beltDrag = useDeclarativeBeltDrag({ unlockedCount: charms.length, enabled: canDragReorder, onReorder: handleReorder });
  const previewUnderstudyText = useMemo(() => resolveUnderstudyDragPreview(charms, beltDrag.dragState, id => getArmoryWeapon(id, builds)?.name), [charms, beltDrag.dragState, builds]);

  const handleToggleEquipFocused = useStableCallback((id: string) => {
    const isEq = charms.includes(id);
    if (!isEq && charmsFull) { sfx('back'); return; }
    if (!isEq) auditionWeapon(id); else sfx('back');
    onSelectCharm(id);
    if (isEq) setSelectedSlot(null);
  });
  const handleSwapIntoSlot = useStableCallback((slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    auditionWeapon(newWeaponId);
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    applySaveFallback(markCoachMarkSeen({ ...save, charms: nextCharms }, PLAYER_SWAPPED_BELT_COACH_KEY));
    setFocusCharm(newWeaponId); setSelectedSlot(slotIdx);
  });
  const rainbowSwapSlotIdx = charms.length < slots ? charms.length : Math.max(0, slots - 1);
  const rainbowReplacedWeapon = useMemo(
    () => (charms.length >= slots && charms[rainbowSwapSlotIdx] ? getArmoryWeapon(charms[rainbowSwapSlotIdx], builds) ?? null : null),
    [charms, slots, rainbowSwapSlotIdx, builds]
  );
  const handleEquipRainbowCharm = useStableCallback(() => {
    if (!save.armory.includes('rainbow-charm') || charms.includes('rainbow-charm')) return;
    auditionWeapon('rainbow-charm');
    sfx('confirm');
    const nextCharms =
      charms.length < slots
        ? [...charms, 'rainbow-charm']
        : charms.map((id, idx) => (idx === rainbowSwapSlotIdx ? 'rainbow-charm' : id));
    applySaveFallback(markCoachMarkSeen({ ...save, charms: nextCharms }, PLAYER_SWAPPED_BELT_COACH_KEY));
    spotlight?.notifyTargetActivated('preview:rainbow-swap');
    spotlight?.markSeen('adv_preview_rainbow_swap');
    setFocusCharm('rainbow-charm');
    setSelectedSlot(rainbowSwapSlotIdx);
    setActiveTab('loadout');
  });
  const handleOpenBeltForRainbow = useStableCallback(() => {
    sfx('click');
    spotlight?.notifyTargetActivated('preview:rainbow-swap');
    spotlight?.markSeen('adv_preview_rainbow_swap');
    setFocusCharm('rainbow-charm');
    setSelectedSlot(null);
    setActiveTab('loadout');
  });
  const handleCarouselPress = useStableCallback((id: string) => {
    const now = Date.now();
    const isDoubleTap = lastCharmTapRef.current !== null && lastCharmTapRef.current.id === id && now - lastCharmTapRef.current.at <= DOUBLE_TAP_MS;
    setLockedSlotTip(null); setFocusCharm(id);
    const eqIdx = charms.indexOf(id);
    setSelectedSlot(eqIdx >= 0 ? eqIdx : null);
    if (isDoubleTap) { lastCharmTapRef.current = null; handleToggleEquipFocused(id); }
    else { lastCharmTapRef.current = { id, at: now }; sfx('click'); }
  });

  const rawFocusedId = focusCharm ?? charms[0] ?? armoryWeapons[0]?.id ?? null;
  const singleFocusedId =
    hasAnyWeaponFilter && filteredCarouselWeapons.length > 0 && (!rawFocusedId || !filteredCarouselWeapons.some(w => w.id === rawFocusedId))
      ? filteredCarouselWeapons[0].id
      : rawFocusedId;
  const singleFocusedWeapon = useMemo(() => (singleFocusedId ? getArmoryWeapon(singleFocusedId, builds) : undefined), [singleFocusedId, builds]);
  const focusedSlotIdx = singleFocusedWeapon ? charms.indexOf(singleFocusedWeapon.id) : -1;
  const focusedIsEquipped = focusedSlotIdx >= 0;
  const focusedEquippedEvoId = useMemo(
    () => (singleFocusedWeapon ? equippedEvolutionOf({ equippedEvolutions: save.equippedEvolutions, unlockedWeaponEvolutions: save.unlockedWeaponEvolutions }, singleFocusedWeapon.id) : null),
    [singleFocusedWeapon, save.equippedEvolutions, save.unlockedWeaponEvolutions]
  );
  const focusedUnlockedEvoIds = singleFocusedWeapon ? evoIdsByWeapon.get(singleFocusedWeapon.id) ?? EMPTY_STRINGS : EMPTY_STRINGS;
  const focusedBeltSynergyIds = useMemo(() => (singleFocusedWeapon ? beltSynergyAttrSetWithOrder(charms, singleFocusedWeapon.id) : new Set<SynergyAttrId>()), [charms, singleFocusedWeapon]);

  const isCompactHeaderTab = effectiveTab === 'loadout' || effectiveTab === 'enemy' || effectiveTab === 'objectives';
  const foeTaunt = level.foes[level.foes.length - 1].taunt;
  const useCompactScoresMedal = isCompactHeaderTab || isShortLandscape;
  const hasLeaderboardBtn = Boolean(!practice && mapAndCampOpen && onOpenLeaderboard);

  const headerRight = useMemo(() => (
    <>
      {hasLeaderboardBtn ? (
        <TactilePressable
          testID="preview-leaderboard-btn"
          onPress={() => { sfx('click'); stableOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true }); }}
          translateY={BTN_PRESS.smallTranslateY}
          style={[useCompactScoresMedal ? st.scoresMedal : st.scoresPennant, isShortLandscape && st.scoresBtnCompact]}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button"
          accessibilityLabel={typeof localBestDpm === 'number' && localBestDpm > 0 ? `View high scores for ${level.id}, your best ${localBestDpm.toLocaleString('en-US')} Damage / Min` : `View high scores for ${level.id}`}
        >
          <View pointerEvents="none" style={useCompactScoresMedal ? st.nb3MedalWrap : st.nb3PennantWrap}>
            <Image source={useCompactScoresMedal ? NB3_BATTLE_UI_ASSETS.briefingTrophyMedal : NB3_BATTLE_UI_ASSETS.briefingTrophyPennant} resizeMode="contain" accessibilityIgnoresInvertColors style={st.nb3FullImg} />
          </View>
        </TactilePressable>
      ) : null}
      <TactilePressable testID="preview-close" onPress={stableClose} translateY={BTN_PRESS.smallTranslateY} style={[st.close, isShortLandscape && st.closeCompact]}
        hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }} accessibilityRole="button" accessibilityLabel="Close battle preview">
        <Image source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn} resizeMode="contain" accessibilityIgnoresInvertColors style={st.nb3FullImg} />
      </TactilePressable>
    </>
  ), [hasLeaderboardBtn, isShortLandscape, level.id, localBestDpm, stableClose, stableOpenLeaderboard, useCompactScoresMedal]);

  const previewTabs = useMemo<BriefingTabItem<PreviewTab>[]>(() => {
    const list: BriefingTabItem<PreviewTab>[] = [
      { id: 'briefing', label: 'Brief', craftIcon: 'book', accessibilityLabel: 'Battle Brief', testID: 'preview-tab-briefing' },
    ];
    if (hasEnemyTab) {
      list.push({
        id: 'enemy',
        label: 'Enemy',
        craftIcon: 'skull',
        accessibilityLabel: level.foes.length > 1 ? `Enemy, ${level.foes.length} waves` : 'Enemy details',
        testID: 'preview-tab-enemy',
      });
    }
    if (hasObjectivesTab) {
      list.push({
        id: 'objectives',
        label: 'Goals',
        craftIcon: 'star',
        badge: activeToggleChallenges.length > 0 ? `+${activeToggleChallenges.length}` : undefined,
        accessibilityLabel: activeToggleChallenges.length > 0
          ? `Goals, ${activeToggleChallenges.length} active challenges`
          : `Goals, ${earnedStars} of ${maxStars} stars`,
        testID: 'preview-tab-objectives',
      });
    }
    if (hasLoadoutTab) {
      const effectiveBeltCap = compactBeltCap !== undefined && compactBeltCap < slots ? compactBeltCap : slots;
      const effectiveEquipped = Math.min(charms.length, effectiveBeltCap);
      list.push({
        id: 'loadout',
        label: 'Belt',
        badge: compactBeltCap !== undefined && compactBeltCap < slots ? `${effectiveEquipped}/${effectiveBeltCap}` : undefined,
        craftIcon: 'briefcase',
        accessibilityLabel: `Weapon Belt, ${effectiveEquipped} of ${effectiveBeltCap} slots equipped`,
        testID: 'preview-tab-loadout',
      });
    }
    return list;
  }, [hasEnemyTab, hasObjectivesTab, hasLoadoutTab, level.foes.length, activeToggleChallenges.length, earnedStars, maxStars, compactBeltCap, charms.length, slots]);

  const allFoePassives = useMemo(() => level.foes.map((f, i) => ({ key: i, fd: foeDisplay(f) })).filter(({ fd }) => Boolean(fd.ability)), [level.foes]);
  const effectiveHazards = useMemo(() => {
    const raw = level.rules.hazards;
    const tb = activeChallengeModifier.timeBombs
      ? raw?.timeBombs ? { every: Math.min(raw.timeBombs.every, activeChallengeModifier.timeBombs.every), seconds: Math.min(raw.timeBombs.seconds, activeChallengeModifier.timeBombs.seconds) } : activeChallengeModifier.timeBombs
      : raw?.timeBombs;
    const sn = activeChallengeModifier.snares
      ? raw?.snares ? { every: Math.min(raw.snares.every, activeChallengeModifier.snares.every) } : activeChallengeModifier.snares
      : raw?.snares;
    return !tb && !sn ? undefined : { ...(tb ? { timeBombs: tb } : {}), ...(sn ? { snares: sn } : {}) };
  }, [level.rules.hazards, activeChallengeModifier.timeBombs, activeChallengeModifier.snares]);

  const effectiveShadingSurge = Boolean(effectiveLevel.rules.shadingSurge || activeChallengeModifier.shadingSurge);
  const levelDimensionProfile = effectiveLevel.foes[0]?.dimensions ?? effectiveLevel.rules.dimensions ?? null;
  const hasPerWaveDimensions = effectiveLevel.foes.length > 1 && effectiveLevel.foes.some(f => Boolean(f.dimensions));
  const waveDimensionSummaries: WaveDimensionSummary[] | undefined = hasPerWaveDimensions
    ? effectiveLevel.foes.map(f => { const p = f.dimensions ?? effectiveLevel.rules.dimensions; return p ? { foeName: foeDisplay(f).name, profile: p } : null; }).filter((x): x is WaveDimensionSummary => Boolean(x))
    : undefined;
  const buildChallengeTip = useMemo(() => alwaysOnChallenges.find(c => Boolean(c.synergyHint) && !completedChallengeSet.has(c.id)) ?? null, [alwaysOnChallenges, completedChallengeSet]);
  const handleJumpToSynergyBelt = useCallback((attr: SynergyAttrId) => { sfx('click'); setFilterTab('effects'); setSelectedSynergies([attr]); if (hasLoadoutTab) setActiveTab('loadout'); }, [hasLoadoutTab]);

  const hasSeenAnyParry =
    save.seenMechanics.includes('set_parry') ||
    save.seenCoachMarks.includes('parry_first_windup') ||
    (save.plays['1-8'] ?? 0) > 0 ||
    isLevelCleared(save, '1-8');
  const hasSeenSpecificParry =
    save.seenMechanics.includes('counter_parry') ||
    save.seenCoachMarks.includes('counter_parry_first') ||
    (save.plays['2-6'] ?? 0) > 0 ||
    isLevelCleared(save, '2-6');
  const isParryNew = parrySpec
    ? parrySpec.counter.kind === 'any'
      ? !hasSeenAnyParry && (Boolean(coopBar) || level.id === '1-8' || totalEarnedStars < 12)
      : !hasSeenSpecificParry && (Boolean(coopBar) || level.id === '2-6' || totalEarnedStars < 30)
    : false;

  const floatCompactHeader = isCompactHeaderTab && !isShortLandscape;
  const showToggleDebutBanner = level.id === TOGGLE_CHALLENGES_DEBUT_LEVEL && toggleChallenges.length > 0 && !toggleChallenges.some(c => completedChallengeSet.has(c.id));
  const clearUnlocks = useMemo(() => describeRewardUnlocks(clearReward, save), [clearReward, save]);
  const bonusUnlocks = useMemo(() => (bonusReward ? describeRewardUnlocks(bonusReward, save) : []), [bonusReward, save]);
  const hasAnyChallengeWon = completedChallengeSet.size > 0 || earnedStars > 0;
  const bossSlotMilestoneLabel = level.id === '1-10' && !cleared ? '+1 Weapon Slot (4th!)' : level.id === '2-10' && !cleared ? '+1 Weapon Slot (5th!)' : null;

  const headerEl = (
    <MemoBattleBriefingHeader
      biomeSky={biome.colors.sky} biomeInk={biome.colors.ink} eyebrow={`${level.id}${level.isBoss ? ' · BOSS' : ''}`}
      title={level.foes.length > 1 ? `vs ${level.foes.length} Waves` : formatVsFoe(foe.name, practice)}
      foe={foe} foeTone={level.isBoss ? 'boss' : level.branchOf && !practice ? 'elite' : practice ? 'practice' : 'normal'}
      foeMood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'} foeCue={foeCue} foeLightweight={isCompactHeaderTab}
      hpBadgeText={!practice && !accuracy ? `${totalHp.toLocaleString('en-US')} Health${coopBar && coopBar.hpMultiplier >= 2 ? ` · ${plainCoopHealthTag(coopBar.hpMultiplier)}` : ''}` : null}
      metaExtra={!practice && activeModifierTags.length > 0 ? (<View style={st.headerModPill} testID="preview-hp-modifier-pill"><CraftIcon name="flame" size={12} /><Text style={st.headerModPillText}>{activeModifierTags[0]}</Text></View>) : undefined}
      subtitleTag={practice ? 'NO STARS · NO CLOCK · NO PRESSURE' : accuracy ? biome.name : null}
      subtitleStyle={practice ? 'practice' : 'muted'} taunt={isShortLandscape || isCompactHeaderTab ? null : foeTaunt}
      headerRight={headerRight} compact={isCompactHeaderTab} floating={floatCompactHeader} compactLandscape={isShortLandscape}
    />
  );

  const tabsEl = hasTabs ? (
    <MemoBattleBriefingTabs tabs={previewTabs} activeTab={effectiveTab} onSelectTab={setActiveTab} resetKey={`${level.id}-${initialTab}`} compactLandscape={isShortLandscape} />
  ) : null;

  const renderChallengeCard = (ch: LevelChallengeDef) => {
    const done = completedChallengeSet.has(ch.id);
    const isToggle = ch.mode === 'toggle';
    const isOn = isToggle && activeToggleSet.has(ch.id);
    const modTags = isToggle ? describeModifierEffect(ch.modifier, timed) : EMPTY_STRINGS;
    const synergyMeta = ch.synergyHint ? SYNERGY_ATTR_META[ch.synergyHint] : undefined;
    const dimmed = done && !isOn;
    const inner = (
      <>
        <View style={st.challengeTopRow}>
          <View style={[st.starValuePill, isOn && st.starValuePillHot, dimmed && st.starValuePillDone]}>
            <CraftIcon name="star" size={14} style={dimmed ? st.craftIconDim : undefined} />
            <Text style={[st.starValueText, isOn && st.starValueTextHot]}>+{ch.stars}</Text>
          </View>
          <View style={st.challengeBody}>
            <View style={st.challengeTitleRow}>
              <Text style={[st.challengeTitle, dimmed && st.challengeTitleDone, { fontSize: scaleText(13, textScale) }]} numberOfLines={1}>{ch.title}</Text>
              {isToggle ? (done && <View style={st.wonChip}><Text style={[st.wonChipText, { fontSize: scaleText(11, textScale) }]}>✓ WON</Text></View>) : (<View style={st.autoPill}><Text style={[st.autoPillText, { fontSize: scaleText(11, textScale) }]}>AUTO</Text></View>)}
            </View>
            <Text style={[st.challengeDesc, !isToggle && done && st.challengeDescDone, { fontSize: scaleText(11.5, textScale), lineHeight: Math.round(scaleText(11.5, textScale) * 1.38) }]}>{ch.description}</Text>
          </View>
          {isToggle ? (
            <View style={[st.toggleSwitchPill, isOn && st.toggleSwitchPillOn]}>
              {isOn && <CraftIcon name="flame" size={13} />}
              <Text style={[st.toggleSwitchText, isOn && st.toggleSwitchTextOn, { fontSize: scaleText(11, textScale) }]}>{isOn ? 'ON' : 'OFF'}</Text>
            </View>
          ) : done ? (
            <Text style={st.doneMark} accessibilityLabel="Completed">✓</Text>
          ) : save.coinsUnlocked && (ch.coins ?? 0) > 0 ? (
            <View style={st.coinChip}><CraftIcon name="coin" size={14} /><Text style={st.coinChipText}>+{ch.coins}</Text></View>
          ) : null}
        </View>
        {isToggle ? (
          (modTags.length > 0 || (save.coinsUnlocked && (ch.coins ?? 0) > 0)) && (
            <View style={st.challengeMetaRow}>
              {modTags.map(tag => <View key={tag} style={[st.modifierTag, isOn && st.modifierTagOn]}><Text style={[st.modifierTagText, isOn && st.modifierTagTextOn]}>{tag}</Text></View>)}
              {save.coinsUnlocked && (ch.coins ?? 0) > 0 && (
                <View style={[st.coinChip, done && st.chipDone]}>
                  <CraftIcon name="coin" size={14} style={done ? st.craftIconDim : undefined} />
                  <Text style={[st.coinChipText, done && { color: TONE.spent }]}>+{ch.coins}</Text>
                </View>
              )}
            </View>
          )
        ) : !done && synergyMeta && hasLoadoutTab && save.armory.length >= 6 && ch.synergyHint ? (
          <View style={st.challengeMetaRow}>
            <TactilePressable testID={`preview-challenge-synergy-${ch.id}`} onPress={() => handleJumpToSynergyBelt(ch.synergyHint!)} translateY={BTN_PRESS.smallTranslateY}
              style={[st.synergyTipChip, { backgroundColor: synergyMeta.paleBg, borderColor: synergyMeta.color }]} accessibilityRole="button"
              accessibilityLabel={`Filter Weapon Belt for ${synergyMeta.label} synergy`}>
              <Icon name={synergyMeta.icon} size={12} color={synergyMeta.color} noShadow />
              <Text style={[st.synergyTipText, { color: synergyMeta.color }]}>{synergyMeta.label} Build · Open Belt ›</Text>
            </TactilePressable>
          </View>
        ) : null}
      </>
    );
    if (isToggle) {
      return (
        <TactilePressable key={ch.id} testID={`preview-challenge-toggle-${ch.id}`} onPress={() => handleToggleChallenge(ch.id)} translateY={BTN_PRESS.smallTranslateY}
          accessibilityRole="switch" accessibilityState={{ checked: isOn }}
          accessibilityLabel={`${ch.title}, ${ch.stars} ${ch.stars === 1 ? 'star' : 'stars'} difficulty challenge, ${isOn ? 'on' : 'off'}. ${ch.description}`}
          style={[st.challengeCard, st.toggleCard, isOn && st.toggleCardOn, dimmed && st.challengeCardDone]}>
          {inner}
        </TactilePressable>
      );
    }
    return <View key={ch.id} testID={`preview-challenge-${ch.id}`} style={[st.challengeCard, done && st.challengeCardDone]}>{inner}</View>;
  };

  const footerStatusBanner = !effectiveLock && !practice && activeToggleChallenges.length > 0 ? (
    <View style={st.footerModBanner} testID="preview-active-challenges-banner">
      <CraftIcon name="flame" size={15} />
      <Text style={st.footerModBannerText} numberOfLines={1}>
        {activeToggleChallenges.length === 1 ? `${activeToggleChallenges[0].title} ON (+${activeToggleStars} ★)` : `${activeToggleChallenges.length} Challenges ON (+${activeToggleStars} ★)`}
        {activeModifierTags.length > 0 ? ` · ${activeModifierTags.slice(0, 2).join(', ')}` : ''}
      </Text>
    </View>
  ) : undefined;

  const fightLabel = practice ? 'Practice' : coopBar ? 'Start Fight' : cleared ? 'Play again' : 'Start Fight';
  const hostFightDisabled = Boolean(coopBar && coopBar.isHost && coopBar.canStartFight === false);
  const guestReady = Boolean(coopBar?.localPlayer && (coopBar.isPreviewPhase ? coopBar.localPlayer.phaseReady : coopBar.localPlayer.ready));
  const handlePlayPress = () => {
    spotlight?.notifyTargetActivated('preview:play-btn');
    if (coopBar?.isHost && coopBar.onStartPartyFight) coopBar.onStartPartyFight();
    else onPlay(level);
  };

  const bodyAndFooterEl = (
    <View style={[st.sheetBodyCard, !hasTabs && st.sheetBodyCardSolo]}>
      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingSheetCream} slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice} edgeWidth={NB3_BATTLE_UI_SLICES.briefingSheetCream.edgeWidth} style={st.sheetBodyNb3Plate} />
      <ScrollView ref={previewScrollRef} style={BATTLE_BRIEFING_STYLES.bodyScroll} contentContainerStyle={[BATTLE_BRIEFING_STYLES.body, isShortLandscape && BATTLE_BRIEFING_STYLES.bodyCompactLandscape]} bounces={false}>
        <Animated.View style={tabPaneStyle}>
        {effectiveTab === 'briefing' && (
          <View style={{ gap: 6 }} testID="preview-brief-pane">
            {coopBar && <AdventureCoopPreviewBar {...coopBar} />}
            {isShortLandscape && foeTaunt && (
              <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, { fontSize: scaleText(12.5, textScale) }]}>“{foeTaunt}”</Text>
              </View>
            )}
            {level.id === '1-1' && !cleared && (
              <CompanionBubble testID="preview-coach" character={fighter.name} mood="victory" text={`${companionVoice(fighter.name).hello} Let’s defeat ${foe.name} — I’ll show you how to match!`} />
            )}
            {practice ? (
              <BriefVisualCard
                testID="preview-practice"
                level={level}
                mech={mech}
                foeName={foe.name}
                isNew={false}
                displayHearts={displayHearts}
                practice
              />
            ) : level.id !== '1-1' ? (
              deferCharmLesson ? (
                <BriefVisualCard
                  level={level}
                  mech={mech}
                  foeName={foe.name}
                  isNew={false}
                  displayMoves={displayMoves}
                  displayTimer={displayTimer}
                  displayHearts={displayHearts}
                  parrySpec={parrySpec}
                  onMore={() => onShowMechanic(level.introduces)}
                  onOpenCamp={onOpenCamp}
                />
              ) : (
                <SpotlightTarget id="preview:lesson" scrollRef={previewScrollRef}>
                  <BriefVisualCard
                    level={level}
                    mech={mech}
                    foeName={foe.name}
                    isNew={isNew}
                    displayMoves={displayMoves}
                    displayTimer={displayTimer}
                    displayHearts={displayHearts}
                    parrySpec={parrySpec}
                    onMore={() => onShowMechanic(level.introduces)}
                    onOpenCamp={onOpenCamp}
                  />
                </SpotlightTarget>
              )
            ) : (
              <BriefVisualCard
                level={level}
                mech={mech}
                foeName={foe.name}
                isNew={false}
                displayMoves={displayMoves}
                displayTimer={displayTimer}
                displayHearts={displayHearts}
                parrySpec={parrySpec}
                onMore={() => onShowMechanic(level.introduces)}
                onOpenCamp={onOpenCamp}
              />
            )}

            {!practice && (() => {
              const counterDebut = getCounterDebutBrief(level.id);
              if (!counterDebut) return null;
              const debutNew = counterDebut.mechanicId === 'set_parry' ? !hasSeenAnyParry : !hasSeenSpecificParry;
              return (
                <CounterDebutCard
                  brief={counterDebut}
                  isNew={debutNew}
                  onMore={() => onShowMechanic(counterDebut.mechanicId)}
                />
              );
            })()}

            {trialFighter && save.unlockedFighters.includes(trialFighter.name) && save.selectedFighter !== trialFighter.name && (
              <View testID="preview-trial-fighter-nudge" style={st.trialNudge}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.evoName}>Built for {trialFighter.name}</Text>
                  <Text style={st.evoHintSub}>This bonus battle showcases {trialFighter.name}’s {trialFighter.passives.length === 1 ? 'signature ability' : 'two abilities'}.</Text>
                </View>
                <Btn small testID="preview-switch-trial-fighter" label={`Switch to ${trialFighter.name}`} onPress={() => onSelectFighter(trialFighter.name)} />
              </View>
            )}

            <BattleRulesStrip
              primaryIcon={practice || timed ? 'lorc/stopwatch' : 'lorc/archery-target'}
              primaryText={practice ? 'No clock' : accuracy ? '5 Matches' : timed ? `${displayTimer}s` : `${displayMoves} Moves`}
              heartsText={practice ? 'Hearts refill automatically' : displayHearts === 0 ? "Your Hearts: Can't lose" : `Your Hearts: ${displayHearts} (refill each battle)`}
              attributes={effectiveAttributes}
            />

            {/* Pre-1-6 Rainbow Charm Weapon Belt swap coach (skipped once player swaps on their own) */}
            {show16RainbowSwapCoach && (
              <SpotlightTarget id="preview:rainbow-swap" scrollRef={previewScrollRef}>
                <View testID="preview-rainbow-swap-coach" style={st.rainbowCoachCard}>
                  <View style={st.rainbowCoachTop}>
                    <View style={st.rainbowCoachIconWrap}>
                      <WeaponArtIcon weaponId="rainbow-charm" fallbackIcon="lorc/rainbow-star" size={38} />
                    </View>
                    <View style={st.swapNudgeBody}>
                      <Text style={[st.rainbowCoachEyebrow, { fontSize: scaleText(11, textScale) }]}>WEAPON BELT TIP</Text>
                      <Text style={[st.swapNudgeText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.38) }]}>
                        Prism-Wing Zyl loves Rainbow matches — try swapping Rainbow Charm onto your belt!
                      </Text>
                      <Text style={[st.rainbowCoachSub, { fontSize: scaleText(11, textScale) }]}>
                        {rainbowReplacedWeapon
                          ? `Swaps into Slot ${rainbowSwapSlotIdx + 1} (${rainbowReplacedWeapon.name}) — free to swap back anytime.`
                          : 'Fits right into your open Weapon Belt slot!'}
                      </Text>
                    </View>
                  </View>
                  <View style={st.rainbowCoachActions}>
                    <StitchedButton
                      testID="preview-equip-rainbow-charm"
                      variant="gold"
                      size="sm"
                      label="Equip Rainbow Charm"
                      accessibilityLabel={rainbowReplacedWeapon ? `Equip Rainbow Charm replacing ${rainbowReplacedWeapon.name}` : 'Equip Rainbow Charm'}
                      onPress={handleEquipRainbowCharm}
                    />
                    <TactilePressable
                      testID="preview-open-belt-rainbow"
                      onPress={handleOpenBeltForRainbow}
                      translateY={BTN_PRESS.smallTranslateY}
                      accessibilityRole="button"
                      accessibilityLabel="Open Weapon Belt to choose a slot"
                      style={st.rainbowCoachSecondaryBtn}
                    >
                      <Text style={[st.rainbowCoachSecondaryText, { fontSize: scaleText(11.5, textScale) }]}>Open Belt ›</Text>
                    </TactilePressable>
                  </View>
                </View>
              </SpotlightTarget>
            )}

            {/* Warm World 3-2 companion nudge when starter Cadence Lens is owned & not yet socketed */}
            {show32SwapNudge && (
              <TactilePressable
                testID="preview-swap-nudge-briefing"
                onPress={() => {
                  sfx('click');
                  setSelectedLensId(STARTER_SWAP_LENS_ID);
                  setActiveTab('loadout');
                }}
                translateY={BTN_PRESS.smallTranslateY}
                accessibilityRole="button"
                accessibilityLabel="Try your Cadence Lens on your Weapon Belt"
                style={st.swapNudgeBanner}
              >
                <FighterAvatar character={fighter.name} size={34} mood="anticipation" />
                <View style={st.swapNudgeBody}>
                  <Text style={st.swapNudgeEyebrow}>NEW SWAP LENS READY</Text>
                  <Text style={st.swapNudgeText}>
                    Your Cadence Lens turns random luck into guaranteed every-3rd-match power — tap to socket it for Sabotage!
                  </Text>
                </View>
                <View style={st.swapNudgeCta}>
                  <Text style={st.swapNudgeCtaText}>Try It</Text>
                </View>
              </TactilePressable>
            )}

            {battleKeyUnclaimed && (
              <TornBanner tone="gold" testID="preview-key-stakes" contentStyle={st.keyStakesContent}>
                <CraftIcon name="key" tone="gold" size={32} sticker />
                <Text style={[st.keyStakesText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.38) }]}>Clear this battle to claim a Golden Key and free a new friend!</Text>
              </TornBanner>
            )}

            {tailwindOffered && (
              <View style={[st.reliefCard, tailwindOn && st.reliefCardOn]} testID="preview-tailwind-card">
                <View style={st.reliefHeader}>
                  <View style={st.reliefIcon}><Icon name="lorc/feather" size={18} color={INK} /></View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[st.reliefEyebrow, { fontSize: scaleText(11, textScale) }]}>FRIENDLY TAILWIND · {lossStreak} TRIES</Text>
                    <Text style={[st.reliefTitle, { fontSize: scaleText(13.5, textScale) }]}>Take a gentle breeze to push past</Text>
                  </View>
                  <TactilePressable testID="preview-tailwind-toggle" onPress={handleToggleTailwind} translateY={BTN_PRESS.smallTranslateY} style={[st.tailwindPill, tailwindOn && st.tailwindPillOn]}
                    accessibilityRole="switch" accessibilityState={{ checked: tailwindOn }} accessibilityLabel={`Friendly Tailwind ${tailwindOn ? 'on' : 'off'}`}>
                    <Text style={[st.tailwindPillText, tailwindOn && st.tailwindPillTextOn, { fontSize: scaleText(12, textScale) }]}>{tailwindOn ? 'ON' : 'OFF'}</Text>
                  </TactilePressable>
                </View>
                <Text style={[st.reliefDesc, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.42) }]}>
                  +{FRIENDLY_TAILWIND.extraHearts} extra Hearts, extra {timed ? 'time' : 'moves'}{baseParrySpec ? ', and slower enemy attacks' : ''}.{' '}
                  Clears the Main Objective & opens the road ahead (Optional Challenge ★ stay full strength).
                </Text>
                {stuckNudgeActive && <Text style={[st.reliefNudge, { fontSize: scaleText(11, textScale) }]} testID="preview-stuck-nudge">Stuck nudge ready: 1 card softly glows after 25s quiet.</Text>}
              </View>
            )}
          </View>
        )}

        {effectiveTab === 'objectives' && hasObjectivesTab && (
          <View style={{ gap: 6 }} testID="preview-objectives-pane">
            <View style={{ gap: 4 }} testID="preview-main-objective">
              <View style={st.objectiveHeaderRow}>
                <Text style={BATTLE_BRIEFING_STYLES.section}>MAIN OBJECTIVE</Text>
                <View style={[st.objectiveStatusPill, cleared && st.objectiveStatusPillDone]}>
                  <Text style={[st.objectiveStatusText, cleared && st.objectiveStatusTextDone]}>{cleared ? 'CLEARED ✓' : 'TO ADVANCE'}</Text>
                </View>
              </View>
              <BattleGoalCard
                done={cleared}
                leading={<CraftIcon name={cleared ? 'check-badge' : 'target'} size={22} />}
                text={mainObjectiveText}
                subtext={cleared ? 'Stage cleared — replay anytime for extra Stars!' : 'Complete to unlock the next battle & claim the Clear Reward'}
                trailing={cleared ? <Text style={st.doneMark}>✓</Text> : undefined}
                footer={battleKeyUnclaimed || bossSlotMilestoneLabel || (save.coinsUnlocked && clearReward.coins > 0) || clearUnlocks.length > 0 ? (
                  <>
                    {battleKeyUnclaimed && (
                      <View style={st.keyRewardPill} testID="preview-key-reward-pill">
                        <CraftIcon name="key" tone="gold" size={16} />
                        <Text style={st.keyRewardPillText}>Golden Key (Free a Friend!)</Text>
                      </View>
                    )}
                    {bossSlotMilestoneLabel && (
                      <View style={st.slotMilestonePill}>
                        <CraftIcon name="briefcase" size={14} />
                        <Text style={st.slotMilestonePillText}>{bossSlotMilestoneLabel}</Text>
                      </View>
                    )}
                    {save.coinsUnlocked && clearReward.coins > 0 && (
                      <View style={[st.coinChip, cleared && st.chipDone]}>
                        <CraftIcon name="coin" size={15} style={cleared ? st.craftIconDim : undefined} />
                        <Text style={[st.coinChipText, cleared && { color: TONE.spent }]}>{clearReward.coins}</Text>
                      </View>
                    )}
                    {clearUnlocks.map((u, k) => renderUnlockChip(u, cleared, k, 20, 16))}
                  </>
                ) : undefined}
              />
            </View>

            {levelChallenges.length > 0 && (
              <View style={{ gap: 5, marginTop: 2 }} testID="preview-challenges">
                <BattleGoalsHeader title="OPTIONAL CHALLENGES" hint={`★ ${earnedStars}/${maxStars}`} />
                {bonusUnlocks.length > 0 && (
                  <View style={[st.bonusUnlockStrip, hasAnyChallengeWon && st.bonusUnlockStripDone]} testID="preview-challenge-bonus">
                    <CraftIcon name="sparkles" size={15} />
                    <Text style={st.bonusUnlockLabel}>{hasAnyChallengeWon ? 'Challenge Bonus:' : 'Any Challenge unlocks:'}</Text>
                    <View style={st.bonusUnlockChips}>{bonusUnlocks.map((u, idx) => renderUnlockChip(u, hasAnyChallengeWon, idx, 18, 14))}</View>
                  </View>
                )}
                {alwaysOnChallenges.map(renderChallengeCard)}
                {showToggleDebutBanner && (
                  <TornBanner tone="gold" tape="stripe" testID="preview-toggle-intro" contentStyle={st.toggleIntroContent}>
                    <CraftIcon name="flame" size={26} sticker />
                    <Text style={st.toggleIntroText}>NEW: Challenge Toggles! Switch one ON below to spice up the fight and earn extra Stars.</Text>
                  </TornBanner>
                )}
                {toggleChallenges.length > 0 && (
                  <View style={{ gap: 4 }}>
                    <Text style={st.toggleSubheader}>TURN ON FOR EXTRA STARS (MAKES BATTLE HARDER)</Text>
                    {toggleChallenges.map(renderChallengeCard)}
                  </View>
                )}
              </View>
            )}
          </View>
        )}

        {effectiveTab === 'enemy' && hasEnemyTab && (
          <View style={{ gap: 7 }} testID="preview-enemy-pane">
            <PaperSurface tone="cream" stitched stitchInset={3.5} radius={12} elevation="sm" borderColor="#CEBC9E" contentStyle={st.enemyHeroCard}>
              <View style={st.enemyHeroTop}>
                <View style={st.enemyHeroAvatarWrap}>
                  <EnemyAvatar enemy={foe} size={82} mood={level.isBoss ? 'enraged' : 'menacing'} variant="closeup" showStandeeBase={false} interactive />
                </View>
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={st.enemyBadgeRow}>
                    <PaperRibbon tone={level.isBoss ? 'crimson' : level.branchOf ? 'purple' : 'sage'} notches="right" size="xs"
                      label={level.isBoss ? 'BOSS' : level.branchOf ? (isFighterTrial(level) ? 'TRIAL FOE' : 'ELITE') : biome.name.toUpperCase()} />
                    {level.foes.length > 1 && <View style={st.waveCountPill}><Text style={st.waveCountPillText}>{level.foes.length} WAVES</Text></View>}
                  </View>
                  <Text style={[st.enemyHeroName, { fontSize: scaleText(17, textScale) }]} numberOfLines={2}>{foe.name}</Text>
                  {!accuracy && (
                    <View style={st.enemyHpRow}>
                      <CraftIcon name="swords" size={14} />
                      <Text style={[st.enemyHpValue, { fontSize: scaleText(13.5, textScale) }]}>{totalHp.toLocaleString('en-US')} Health</Text>
                      {totalHp !== baseTotalHp && <Text style={[st.enemyHpDelta, { fontSize: scaleText(11, textScale) }]}>(Base {baseTotalHp.toLocaleString('en-US')})</Text>}
                    </View>
                  )}
                  {foeTaunt ? <Text style={[st.enemyHeroTaunt, { fontSize: scaleText(11.5, textScale) }]}>“{foeTaunt}”</Text> : null}
                </View>
              </View>
            </PaperSurface>

            {finaleProfile && (
              <PaperSurface testID="finale-overlord-banner" tone="cream" stitched elevation="sm" radius={14} style={st.finaleSelectorCard} contentStyle={st.finaleSelectorContent}>
                <View style={st.finaleSelectorHeader}>
                  <Text style={st.finaleSelectorEyebrow}>MOTHERSHIP OVERLORD · {finaleProfile.title.toUpperCase()}</Text>
                  <Text testID="finale-overlords-progress" style={st.finaleSelectorCount}>Overlords Defeated: {defeatedFinaleBosses.length}/3</Text>
                </View>
                <Text style={st.finaleBossPrepHint}>{finaleProfile.prepHint}</Text>
                <Text style={st.finaleBossForkNote}>
                  {defeatedFinaleBosses.includes(finaleProfile.slug)
                    ? defeatedFinaleBosses.length >= 3
                      ? '★ All 3 Mothership Overlords defeated — full Citadel Mastery achieved!'
                      : '★ Overlord defeated — topple all 3 forked World 5 Overlords for full Mastery!'
                    : 'One of 3 forked World 5 Finale Overlords — defeat any Overlord to free your crew, or conquer all 3!'}
                </Text>
              </PaperSurface>
            )}

            {level.foes.length > 1 && (
              <View style={{ gap: 4 }} testID="preview-enemy-waves">
                <Text style={BATTLE_BRIEFING_STYLES.section}>WAVE ROSTER</Text>
                {level.foes.map((waveFoe, idx) => {
                  const fd = foeDisplay(waveFoe);
                  const waveHp = Math.round(waveFoe.hp * challengeHpScale * coopHpScale);
                  return (
                    <View key={idx} style={st.waveRow}>
                      <View style={st.waveIndexBadge}><Text style={st.waveIndexText}>{idx + 1}</Text></View>
                      <EnemyAvatar enemy={fd} size={36} mood={idx === level.foes.length - 1 && level.isBoss ? 'enraged' : 'idle'} variant="closeup" lightweight showStandeeBase={false} />
                      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                        <Text style={st.waveName} numberOfLines={1}>{fd.name}</Text>
                        {fd.ability ? <Text style={st.waveAbility} numberOfLines={2}>{formatPlainEnemyAbility(fd.ability)}</Text> : <Text style={st.waveAbilityMuted}>No board tricks</Text>}
                      </View>
                      <Text style={st.waveHp}>{waveHp.toLocaleString('en-US')} Health</Text>
                    </View>
                  );
                })}
              </View>
            )}

            <View style={{ gap: 5 }} testID="preview-enemy-abilities">
              <Text style={BATTLE_BRIEFING_STYLES.section}>ENEMY ABILITIES & TRICKS</Text>
              {level.id === '1-4' ? (
                <TornBanner tone="sky" tape="stripe" testID="preview-gecko-callout" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                  <View style={st.geckoCalloutInner}>
                    <CraftIcon name="owl" size={44} sticker style={st.owlStickerWrap} />
                    <Text style={[st.geckoCalloutText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.38) }]}>Watch out! Flip-Blink flips 1 card face-down every 3 matches — make any match to flip it back!</Text>
                  </View>
                </TornBanner>
              ) : allFoePassives.length > 0 ? (
                allFoePassives.map(({ key, fd }) => (
                  <TornBanner key={key} tone="sky" tape="stripe" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                    <CraftIcon name="owl" size={40} sticker style={st.owlStickerWrap} />
                    <Text style={[st.foePassiveText, { fontSize: scaleText(12.5, textScale), lineHeight: Math.round(scaleText(12.5, textScale) * 1.38) }]}><Text style={st.foePassiveLabel}>{fd.name}: </Text>{formatPlainEnemyAbility(fd.ability!)}</Text>
                  </TornBanner>
                ))
              ) : (
                <View style={st.enemyCalmNote}>
                  <CraftIcon name="shield" size={16} />
                  <Text style={[st.enemyCalmNoteText, { fontSize: scaleText(12, textScale) }]}>Straight-up fight — no special board tricks from this enemy.</Text>
                </View>
              )}
            </View>

            {parrySpec ? <ParryPreviewCard spec={parrySpec} isNew={isParryNew} testID="preview-parry" /> : null}
            {effectiveHazards && <HazardNotices hazards={effectiveHazards} />}
            {level.id !== '1-1' && (levelDimensionProfile || effectiveShadingSurge) && (
              <DimensionLadderCard profile={levelDimensionProfile} waveProfiles={waveDimensionSummaries} hasShadingSurge={effectiveShadingSurge} testID="preview-dimensions" surgeTestID="preview-shading-surge" />
            )}

            {activeModifierDetailTags.length > 0 && (
              <View style={st.enemyActiveModsCard} testID="preview-enemy-modifiers">
                <View style={st.enemyActiveModsHeader}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                    <CraftIcon name="flame" size={15} />
                    <Text style={st.enemyActiveModsTitle}>ACTIVE CHALLENGE EFFECTS</Text>
                  </View>
                  <TactilePressable onPress={() => { sfx('click'); setActiveTab('objectives'); }} translateY={BTN_PRESS.smallTranslateY}>
                    <Text style={st.enemyActiveModsEdit}>Edit in Goals ›</Text>
                  </TactilePressable>
                </View>
                <View style={st.challengeMetaRow}>
                  {activeModifierDetailTags.map(tag => <View key={tag} style={[st.modifierTag, st.modifierTagOn]}><Text style={[st.modifierTagText, st.modifierTagTextOn]}>{tag}</Text></View>)}
                </View>
              </View>
            )}

            {level.recommended && level.recommended.length > 0 && hasLoadoutTab && (
              <View style={{ gap: 4 }}>
                <Text style={BATTLE_BRIEFING_STYLES.section}>STRONG MATCHUPS</Text>
                <View style={st.recommendedRow}>
                  {level.recommended.filter(name => save.unlockedFighters.includes(name)).map(name => {
                    const isPicked = save.selectedFighter === name;
                    return (
                      <TactilePressable key={name} onPress={() => { sfx('click'); stableSelectFighter(name); setActiveTab('loadout'); }} translateY={BTN_PRESS.smallTranslateY} style={[st.recommendedChip, isPicked && st.recommendedChipActive]}>
                        <FighterAvatar character={name} size={28} mood="idle" animate={false} lightweight />
                        <Text style={st.recommendedChipText}>{name}</Text>
                        {isPicked && <Text style={st.recommendedPickedTag}>ACTIVE</Text>}
                      </TactilePressable>
                    );
                  })}
                </View>
              </View>
            )}
          </View>
        )}

        {effectiveTab === 'loadout' && gearOn && (
          <View style={{ gap: 6 }} testID="preview-loadout-pane">
            {compactBeltCap !== undefined && compactBeltCap < slots && (
              <View style={st.compactBeltNotice} testID="preview-compact-belt-notice">
                <CraftIcon name="flame" size={16} />
                <Text style={st.compactBeltNoticeText}>
                  {compactBeltCap === 0
                    ? 'Barehanded Challenge ON — all Weapon Belt slots are paused this fight! Win with your Fighter & pure matching skill.'
                    : `Compact Belt ON — only your first ${compactBeltCap} weapon slot${compactBeltCap === 1 ? '' : 's'} will fire this fight! Drag your best weapons left.`}
                </Text>
              </View>
            )}

            {buildChallengeTip?.synergyHint && save.armory.length >= 6 && (() => {
              const meta = SYNERGY_ATTR_META[buildChallengeTip.synergyHint!];
              if (!meta) return null;
              const isFiltering = selectedSynergies.includes(buildChallengeTip.synergyHint!);
              return (
                <TactilePressable testID="preview-belt-challenge-tip" onPress={() => { sfx('click'); setSelectedSynergies(isFiltering ? [] : [buildChallengeTip.synergyHint!]); }}
                  translateY={BTN_PRESS.smallTranslateY} style={[st.beltChallengeTip, isFiltering && st.beltChallengeTipActive]}>
                  <CraftIcon name="star" size={15} />
                  <Text style={st.beltChallengeTipText} numberOfLines={2}>
                    <Text style={st.beltChallengeTipTitle}>{buildChallengeTip.title} (+{buildChallengeTip.stars}★): </Text>
                    {buildChallengeTip.description}
                  </Text>
                  <View style={[st.beltChallengeTipPill, { backgroundColor: isFiltering ? PAPER.teal : meta.color }]}>
                    <Text style={st.beltChallengeTipPillText}>{isFiltering ? 'Showing ✓' : `Filter ${meta.label}`}</Text>
                  </View>
                </TactilePressable>
              );
            })()}

            {save.unlockedFighters.length > 1 && <LoadoutFighterStrip unlockedFighters={unlockedFightersList} selectedFighter={save.selectedFighter} recommendedSet={recommendedFighterSet} onSelectFighter={stableSelectFighter} />}
            {showPassives && <LoadoutPassivesCard levelId={level.id} fighterName={fighter.name} />}

            {save.armory.length > 0 && (
              <>
                {show16RainbowSwapCoach && (
                  <SpotlightTarget id="preview:rainbow-swap" scrollRef={previewScrollRef}>
                    <View testID="preview-rainbow-swap-coach" style={st.rainbowCoachCard}>
                      <View style={st.rainbowCoachTop}>
                        <View style={st.rainbowCoachIconWrap}>
                          <WeaponArtIcon weaponId="rainbow-charm" fallbackIcon="lorc/rainbow-star" size={38} />
                        </View>
                        <View style={st.swapNudgeBody}>
                          <Text style={[st.rainbowCoachEyebrow, { fontSize: scaleText(11, textScale) }]}>WEAPON BELT TIP</Text>
                          <Text style={[st.swapNudgeText, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.38) }]}>
                            Prism-Wing Zyl loves Rainbow matches — try swapping Rainbow Charm onto your belt!
                          </Text>
                          <Text style={[st.rainbowCoachSub, { fontSize: scaleText(11, textScale) }]}>
                            {rainbowReplacedWeapon
                              ? `Swaps into Slot ${rainbowSwapSlotIdx + 1} (${rainbowReplacedWeapon.name}) — free to swap back anytime.`
                              : 'Fits right into your open Weapon Belt slot!'}
                          </Text>
                        </View>
                      </View>
                      <View style={st.rainbowCoachActions}>
                        <StitchedButton
                          testID="preview-equip-rainbow-charm"
                          variant="gold"
                          size="sm"
                          label="Equip Rainbow Charm"
                          accessibilityLabel={rainbowReplacedWeapon ? `Equip Rainbow Charm replacing ${rainbowReplacedWeapon.name}` : 'Equip Rainbow Charm'}
                          onPress={handleEquipRainbowCharm}
                        />
                      </View>
                    </View>
                  </SpotlightTarget>
                )}
                <LoadoutBeltSection
                  charms={charms} slots={slots} activeSlotCap={compactBeltCap} beltSlots={beltSlots} builds={builds} evolutionsOn={evolutionsOn}
                  equippedEvoByWeapon={equippedEvoByWeapon} singleFocusedId={singleFocusedId} selectedSlot={selectedSlot}
                  swapBadgeByWeapon={swapBadgeByWeapon} swapEligibleWeaponIds={swapEligibleWeaponIds}
                  firstSwapEligibleSlotIdx={firstSwapEligibleSlotIdx} selectedLensActive={Boolean(selectedLensId)} previewScrollRef={previewScrollRef}
                  canDragReorder={canDragReorder} beltDrag={beltDrag} lockedSlotTip={lockedSlotTip} workshopUnlocked={Boolean(save.workshopUnlocked)} understudyIdx={understudyIdx}
                  understudyTargetName={understudyTarget?.name} previewUnderstudyText={previewUnderstudyText} onToggleLockedTip={handleToggleLockedTip}
                  onSelectBeltSlot={handleSelectBeltSlot} onOpenWorkshop={hasOpenCamp ? stableOpenWorkshop : undefined}
                />
                {show32SwapNudge && (
                  <TactilePressable
                    testID="preview-swap-nudge"
                    onPress={() => {
                      sfx('click');
                      handleSelectLens(STARTER_SWAP_LENS_ID);
                    }}
                    translateY={BTN_PRESS.smallTranslateY}
                    accessibilityRole="button"
                    accessibilityLabel="Select Cadence Lens to highlight compatible weapons"
                    style={st.swapNudgeBanner}
                  >
                    <FighterAvatar character={fighter.name} size={32} mood="anticipation" />
                    <View style={st.swapNudgeBody}>
                      <Text style={st.swapNudgeEyebrow}>TRY YOUR CADENCE LENS</Text>
                      <Text style={st.swapNudgeText}>
                        Tap here to select your starter Cadence Lens and light up compatible weapons on your belt!
                      </Text>
                    </View>
                    <View style={st.swapNudgeCta}>
                      <Text style={st.swapNudgeCtaText}>Select</Text>
                    </View>
                  </TactilePressable>
                )}
                {hasSwapLensesPanel && (
                  <SwapLensTray
                    save={save}
                    beltWeaponIds={charms}
                    selectedLensId={selectedLensId}
                    onSelectLens={handleSelectLens}
                    onEquipLens={(lensId, weaponId) => {
                      setIneligibleLensWeaponId(null);
                      handleEquipSwapLens(lensId, weaponId);
                    }}
                    onUnequipLens={lensId => {
                      setIneligibleLensWeaponId(null);
                      handleUnequipSwapLens(lensId);
                    }}
                    onFocusWeapon={weaponId => setFocusCharm(weaponId)}
                    ineligibleWeaponId={ineligibleLensWeaponId}
                    onDismissIneligibleNote={() => setIneligibleLensWeaponId(null)}
                    context="preview"
                    scrollRef={previewScrollRef}
                  />
                )}
                <View style={st.carouselMetaRow}>
                  <Text style={st.carouselCount}>
                    {hasAnyWeaponFilter ? `${filteredCarouselWeapons.length} of ${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} match` : `${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} unlocked`}
                  </Text>
                  <Text style={st.carouselHint} numberOfLines={1}>Tap to view · Double-tap to equip</Text>
                </View>
                {save.armory.length >= 6 && (
                  <View style={st.synergyFilterWrap} testID="preview-synergy-filters">
                    <MemoSynergyFilterBar
                      testIdPrefix="preview"
                      selectedSynergies={selectedSynergies}
                      expandedTraitGroups={expandedTraitGroups}
                      synergyMatchMode={synergyMatchMode}
                      onToggleGroup={handleToggleSynergyGroup}
                      onSelectGroupAll={handleSelectSynergyGroupAll}
                      onToggleSubAttr={handleToggleSynergySubAttr}
                      onChangeMatchMode={setSynergyMatchMode}
                      onClear={handleClearSynergies}
                      showEvolutionTriggers={showEvolutionTriggers}
                      availableTriggerEvos={unlockedOwnedEvos}
                      selectedTriggers={activeEvoTriggers}
                      triggerMatchMode={evoTriggerMatchMode}
                      activeTab={filterTab}
                      onChangeActiveTab={setFilterTab}
                      onToggleTriggerGroup={handleToggleTriggerGroup}
                      onSelectTriggerGroupAll={handleSelectTriggerGroupAll}
                      onToggleTriggerSub={handleToggleTriggerSub}
                      onChangeTriggerMatchMode={setEvoTriggerMatchMode}
                      onClearTriggers={handleClearTriggers}
                      onClearAll={handleClearAllFilters}
                      spotlightTargetId={showEvolutionTriggers ? 'loadout:weapon-filters' : undefined}
                      spotlightScrollRef={previewScrollRef}
                    />
                  </View>
                )}
                {filteredCarouselWeapons.length === 0 ? (
                  <View style={st.emptyCarouselBox} testID="preview-synergy-empty">
                    <Text style={st.emptyCarouselText}>
                      {selectedSynergies.length > 0 && activeEvoTriggers.length > 0
                        ? 'No owned weapons match these Effects and Evolution Triggers yet.'
                        : activeEvoTriggers.length > 0
                          ? 'No owned weapons have an unlocked evolution matching those triggers yet.'
                          : 'No owned weapons match all selected Effects yet.'}
                    </Text>
                    <TactilePressable onPress={() => { sfx('click'); handleClearAllFilters(); }} translateY={BTN_PRESS.smallTranslateY} style={st.synergyClearChip}><Text style={st.synergyClearText}>Clear Filters</Text></TactilePressable>
                  </View>
                ) : (
                  <LoadoutArmoryCarousel weapons={filteredCarouselWeapons} equippedSet={equippedCharmSet} singleFocusedId={singleFocusedId} builds={builds}
                    evoIdsByWeapon={evoIdsByWeapon} filterMatchByWeapon={filterMatchByWeapon} evolutionsOn={evolutionsOn} swapBadgeByWeapon={swapBadgeByWeapon} onPressWeapon={handleCarouselPress} />
                )}
                {singleFocusedWeapon && (() => {
                  const focusSwaps = activeSwapsForWeapon(singleFocusedWeapon.id);
                  const focusLens = swapsOn ? equippedLensForWeapon(save, singleFocusedWeapon.id) : null;
                  const focusBlueprint = gearOn ? (blueprintByWeaponId.get(singleFocusedWeapon.id) ?? null) : null;
                  const focusBlueprintActive = Boolean(focusBlueprint && save.activeBlueprintId === focusBlueprint.id);
                  const otherActiveBpName =
                    activeBlueprint && activeBlueprint.weaponId !== singleFocusedWeapon.id
                      ? (armoryBaseWeapon(activeBlueprint.weaponId)?.name ?? activeBlueprint.weaponId)
                      : null;
                  return (
                    <LoadoutFocusedWeaponSection
                      weapon={singleFocusedWeapon} charms={charms} slots={slots} builds={builds} focusedSlotIdx={focusedSlotIdx} focusedIsEquipped={focusedIsEquipped}
                      evolutionsOn={evolutionsOn} showEvolutionsWhenClosed={evolutionsOn} equippedEvolutionId={focusedEquippedEvoId} unlockedEvolutionIds={focusedUnlockedEvoIds} beltSynergyIds={focusedBeltSynergyIds}
                      mirroredWeapon={singleFocusedWeapon.id === UNDERSTUDY_ID && focusedIsEquipped ? understudyTarget ?? undefined : undefined}
                      highlightBaseMatch={Boolean(filterMatchByWeapon.get(singleFocusedWeapon.id)?.baseMatches)}
                      highlightedEvolutionIds={filterMatchByWeapon.get(singleFocusedWeapon.id)?.matchingEvoIds}
                      highlightedTriggerEvolutionIds={filterMatchByWeapon.get(singleFocusedWeapon.id)?.matchingTriggerEvoIds}
                      activeFilterAttrs={activeFilterAttrs} evolutionLabTier={evolutionLabTier} evolutionScrollRef={previewScrollRef} saveContext={explainerSaveContext} reduced={reduced}
                      activeSwap={focusSwaps}
                      swapLensConfig={
                        hasSwapLensesPanel
                          ? {
                              unlockedLensIds: save.unlockedSwapLenses ?? [],
                              equippedLensId: focusLens?.lensId ?? null,
                              usedSlots: usedLensSlots,
                              maxSlots: maxLensSlots,
                              lensOwners,
                              onEquipLens: handleEquipSwapLens,
                              onUnequipLens: handleUnequipSwapLens,
                            }
                          : undefined
                      }
                      summitBlueprintConfig={
                        focusBlueprint
                          ? {
                              blueprint: focusBlueprint,
                              isActive: focusBlueprintActive,
                              otherActiveWeaponName: otherActiveBpName,
                              onToggleBlueprint: handleToggleBlueprint,
                            }
                          : undefined
                      }
                      onToggleEquip={handleToggleEquipFocused} onSwapIntoSlot={handleSwapIntoSlot} onReorderSlot={hasReorderCallback ? handleReorder : undefined}
                      onPressSynergyTag={save.armory.length >= 6 ? handlePressSynergyTag : undefined} onSelectEvolution={handleSelectEvolution}
                      onJumpToBounty={hasJumpToBounty ? stableJumpToBounty : undefined}
                    />
                  );
                })()}
              </>
            )}

            <LoadoutEvolutionsSection beltSynergyLinks={beltSynergyLinks} evolutionsOn={evolutionsOn} hasUnlockedEvos={(save.unlockedWeaponEvolutions?.length ?? 0) > 0}
              armedWeaponEvos={armedWeaponEvos} evolutionLabTier={evolutionLabTier} colorblind={colorblind} textScale={textScale} onFocusWeapon={setFocusCharm} />
          </View>
        )}
        </Animated.View>
      </ScrollView>

      <BattleBriefingFooter statusBanner={footerStatusBanner} compactLandscape={isShortLandscape}>
        {effectiveLock ? (
          <View style={[st.locked, { flex: 1 }]}>
            <CraftIcon name="lock" size={18} />
            <Text style={st.lockedText}>
              {effectiveLock.kind === 'previous'
                ? 'Clear the previous battle to unlock.'
                : effectiveLock.kind === 'branch'
                  ? `${isFighterTrial(level) ? 'Bonus battle' : 'Secret path'}. Clear ${formatBattleShort(effectiveLock.parentId)}${effectiveLock.challengeTitle ? ` & complete “${effectiveLock.challengeTitle}” there` : effectiveLock.need > 0 ? ` & earn ${effectiveLock.need} ★ there` : ''} to open it.`
                  : `Need ${effectiveLock.need} ★ total to enter ${biome.name} (you have ${effectiveLock.have}).`}
            </Text>
          </View>
        ) : coopBar && !coopBar.isHost ? (
          <StitchedButton
            testID="preview-play" size={isShortLandscape ? 'sm' : 'md'}
            variant={coopBar.spectatingFight || guestReady ? 'cream' : 'gold'} fullWidth disabled={coopBar.spectatingFight}
            icon={coopBar.spectatingFight ? 'lorc/eyeball' : guestReady ? 'lorc/checked-shield' : 'lorc/crossed-swords'}
            label={coopBar.spectatingFight ? 'Watching Active Fight…' : guestReady ? 'Ready ✓ · Waiting for Host' : 'Ready'}
            onPress={() => { sfx('click'); coopBar.onToggleReady(); }}
          />
        ) : (
          <>
            {onTestLoadout && !practice && (
              <StitchedButton testID="preview-test-loadout" size={isShortLandscape ? 'sm' : 'md'} variant="cream" label="Practice" craftIcon="target" onPress={onTestLoadout} style={{ flexShrink: 0, minWidth: 112 }} />
            )}
            <SpotlightTarget id="preview:play-btn" style={{ flex: 1, minWidth: 0 }}>
              {!isCompactHeaderTab && !onTestLoadout && !isShortLandscape ? (
                <View style={[st.fightCtaWrap, st.fightCtaBriefingWrap]}>
                  <FightCtaButton variant="plaque" testID="preview-play" disabled={hostFightDisabled} iconName={practice ? 'target' : 'swords'} label={fightLabel} onPress={handlePlayPress} />
                </View>
              ) : (
                <View style={st.fightCtaWrap}>
                  <View style={st.fightCtaBtnWrap}>
                    <FightCtaButton variant="stapled" compact={isShortLandscape} testID="preview-play" disabled={hostFightDisabled} iconName={practice ? 'target' : 'swords'} label={fightLabel} onPress={handlePlayPress} />
                  </View>
                </View>
              )}
            </SpotlightTarget>
          </>
        )}
      </BattleBriefingFooter>
    </View>
  );

  const shellMaxH = winH > 0 ? Math.max(floatCompactHeader ? 300 : 320, Math.round(winH * (floatCompactHeader ? 0.775 : isShortLandscape ? 0.9 : 0.875)) - 16) : null;
  const clipboardShell = (
    <View style={st.clipboardNb3Shell}>
      <NineSlicePlate source={NB3_BATTLE_UI_ASSETS.briefingClipboardShell} slice={NB3_BATTLE_UI_SLICES.briefingClipboardShell.slice} edgeWidth={NB3_BATTLE_UI_SLICES.briefingClipboardShell.edgeWidth} style={st.clipboardNb3Plate} />
      <Animated.View style={[st.clipboardInner, shellMaxH ? { maxHeight: shellMaxH } : null, contentStyle]}>
        {!floatCompactHeader && headerEl}
        {tabsEl}
        {bodyAndFooterEl}
      </Animated.View>
    </View>
  );
  return floatCompactHeader ? <View style={st.floatingLoadoutWrap}><Animated.View style={contentStyle}>{headerEl}</Animated.View>{clipboardShell}</View> : clipboardShell;
};

const MysteryQuestionBadge: React.FC = () =>
  HAS_SVG_PATH && isSvgEl(Circle) ? (
    <View pointerEvents="none" style={st.mysteryBadgeWrap}>
      <Svg width={17} height={17} viewBox="0 0 18 18">
        <Circle cx={9} cy={9} r={8} fill="#6E5A49" stroke="#8C7561" strokeWidth={1} />
        <Path d="M 6.9 7.1 C 6.9 5.7 7.8 4.9 9.1 4.9 C 10.4 4.9 11.3 5.6 11.3 6.7 C 11.3 7.6 10.7 8.1 9.9 8.6 C 9.3 9 9.05 9.35 9.05 10.1" fill="none" stroke="#FAF5E8" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" />
        <Circle cx={9.05} cy={12.65} r={1.05} fill="#FAF5E8" />
      </Svg>
    </View>
  ) : (
    <View pointerEvents="none" style={st.mysteryBadgeFallback}><Text style={st.mysteryBadgeFallbackText}>?</Text></View>
  );

const FightCtaButton: React.FC<{ variant: 'plaque' | 'stapled'; testID?: string; compact?: boolean; disabled?: boolean; iconName: 'swords' | 'target'; label: string; onPress: () => void }> = ({
  variant, testID, compact = false, disabled = false, iconName, label, onPress,
}) => {
  const textScale = useTextScale();
  const isPlaque = variant === 'plaque';
  const cfg = isPlaque ? NB3_BATTLE_UI_SLICES.briefingFightPlaque : NB3_BATTLE_UI_SLICES.briefingFightStapled;
  return (
    <TactilePressable testID={testID} onPress={onPress} disabled={disabled} translateY={BTN_PRESS.translateY}
      hitSlop={{ top: 4, bottom: 4, left: isPlaque ? 6 : 4, right: isPlaque ? 6 : 4 }} accessibilityRole="button" accessibilityLabel={label}
      style={[isPlaque ? st.briefingPlaqueBtn : [st.stapledFightBtn, compact && st.stapledFightBtnCompact], disabled && st.fightCtaDisabled]}>
      <NineSlicePlate source={isPlaque ? NB3_BATTLE_UI_ASSETS.briefingFightPlaque : NB3_BATTLE_UI_ASSETS.briefingFightStapled} slice={cfg.slice} edgeWidth={cfg.edgeWidth} style={isPlaque ? st.briefingPlaquePlate : st.stapledFightPlate} />
      <View style={st.briefingPlaqueRow}>
        {iconName === 'swords' ? (
          <View style={!isPlaque && compact ? st.fightSwordsIconWrapCompact : st.fightSwordsIconWrap}>
            <Image source={NB3_ASSETS.homeIconSwords} resizeMode="contain" accessibilityIgnoresInvertColors style={st.nb3FullImg} />
          </View>
        ) : (
          <CraftIcon name={iconName} size={isPlaque ? 23 : compact ? 18 : 22} />
        )}
        <Text numberOfLines={1} style={[st.fightCtaLabel, !isPlaque && compact && st.fightCtaLabelCompact, { fontSize: scaleText(!isPlaque && compact ? 14 : 18, textScale) }]}>{label}</Text>
      </View>
    </TactilePressable>
  );
};

const st = StyleSheet.create({
  layer: { zIndex: 100, elevation: 100 },
  backdrop: { position: 'absolute', backgroundColor: 'rgba(36, 26, 16, 0.52)' },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheetWrap: { width: '100%', maxWidth: 520 },
  sheetCompactLandscape: { maxWidth: 640 },
  floatingLoadoutWrap: { width: '100%' },
  nb3FullImg: { width: '100%', height: '100%' },
  clipboardNb3Shell: { position: 'relative', width: '100%', padding: 10, overflow: 'visible' },
  clipboardNb3Plate: { top: -6, left: -6, right: -6, bottom: -8, zIndex: 0 },
  clipboardInner: { position: 'relative', zIndex: 2, flexShrink: 1, minHeight: 0 },
  sheetBodyCard: { position: 'relative', flexShrink: 1, minHeight: 0, backgroundColor: '#FAF3E4', borderRadius: 12, overflow: 'hidden', zIndex: 6 },
  sheetBodyNb3Plate: { top: -2, left: -2, right: -2, bottom: -3, zIndex: 0 },
  sheetBodyCardSolo: { marginTop: 4 },
  scoresPennant: { position: 'relative', width: 46, height: 58, marginTop: -17, alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  nb3PennantWrap: { width: 46, height: 58 },
  scoresMedal: { position: 'relative', width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  nb3MedalWrap: { width: 44, height: 44 },
  scoresBtnCompact: { width: 34, height: 34 },
  close: { position: 'relative', width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  closeCompact: { width: 30, height: 30 },
  foePassiveText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: PAPER.ink },
  foePassiveLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.crimsonDark },
  abilitiesWrap: { gap: 6 },
  abilitiesSummaryRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 9, borderWidth: 1.25, borderColor: '#D6C4A8', paddingHorizontal: 10, paddingVertical: 7, minHeight: 36 },
  abilitiesSummaryLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  abilitiesSummaryText: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '700', lineHeight: 16, color: PAPER.ink },
  abilitiesCaretRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 0 },
  abilitiesSummaryCaret: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal, flexShrink: 0 },
  keyStakesContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  keyStakesText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  keyRewardPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5DA7C', borderRadius: 999, borderWidth: 1.25, borderStyle: 'dashed', borderColor: PAPER.goldDark, paddingHorizontal: 8, paddingVertical: 2 },
  keyRewardPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  owlBannerTight: { marginTop: 4 },
  owlStickerWrap: { marginVertical: -4, flexShrink: 0 },
  geckoCalloutContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  geckoCalloutInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  geckoCalloutText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  craftIconDim: { opacity: 0.48 },
  beltHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotEquippedBase: { borderColor: 'transparent', borderWidth: 0, backgroundColor: 'transparent' },
  slotNb3Plate: { top: -2, left: -2, right: -2, bottom: -3, zIndex: 0 },
  slotSelected: { borderColor: '#2D8652', borderBottomColor: '#226940', borderStyle: 'solid', borderWidth: 2.5, borderBottomWidth: 3, backgroundColor: '#E5F4E8' },
  slotSwapEligible: { borderColor: '#0F766E', borderStyle: 'solid', borderWidth: 3, backgroundColor: '#CCFBF1' },
  slotSwapIneligible: { opacity: 0.48 },
  slotSwapPip: { position: 'absolute', bottom: -4, left: -4, width: 15, height: 15, borderRadius: 7.5, backgroundColor: '#CCFBF1', borderWidth: 1.5, borderColor: '#0F766E', alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  slotBlueprintPip: { backgroundColor: '#FEF3C7', borderColor: '#D97706' },
  charmSwapPip: { position: 'absolute', bottom: 4, left: 4, width: 16, height: 16, borderRadius: 8, backgroundColor: '#CCFBF1', borderWidth: 1.5, borderColor: '#0F766E', alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  swapNudgeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderRadius: 11,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 8,
    minWidth: 0,
  },
  swapNudgeBody: { flex: 1, minWidth: 0, gap: 2 },
  swapNudgeEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#0F766E' },
  swapNudgeText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '700', color: INK, flexShrink: 1 },
  swapNudgeCta: {
    backgroundColor: COLORS.actionYellow,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
    flexShrink: 0,
  },
  swapNudgeCtaText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  rainbowCoachCard: {
    gap: 8,
    backgroundColor: '#FFF9E6',
    borderRadius: 12,
    borderWidth: 2,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 10,
    paddingVertical: 9,
    minWidth: 0,
    ...PAPER_SHADOW.sm,
  },
  rainbowCoachTop: { flexDirection: 'row', alignItems: 'center', gap: 9, minWidth: 0 },
  rainbowCoachIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: PAPER.cream,
    borderWidth: 1.5,
    borderColor: '#D6B668',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  rainbowCoachEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#8A5B0A' },
  rainbowCoachSub: { fontFamily: BODY_FONT, fontSize: 11, lineHeight: 15, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  rainbowCoachActions: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  rainbowCoachSecondaryBtn: {
    backgroundColor: PAPER.cream,
    borderRadius: 9,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 11,
    paddingVertical: 6.5,
    minHeight: 34,
    justifyContent: 'center',
  },
  rainbowCoachSecondaryText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: INK },
  carouselMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  carouselCount: { fontSize: 11, fontWeight: '800', color: PAPER.ink, backgroundColor: PAPER.creamDeep, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2, overflow: 'hidden', fontVariant: ['tabular-nums'] },
  carouselHint: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  synergyFilterWrap: { gap: 6 },
  synergyClearChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999, borderWidth: 1.5, borderColor: PAPER.crimsonDark, backgroundColor: PAPER.roseBanner },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  emptyCarouselBox: { alignItems: 'center', gap: 6, backgroundColor: PAPER.creamDeep, borderRadius: 11, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#CBB89A', padding: 12 },
  emptyCarouselText: { fontSize: 12, fontWeight: '700', color: PAPER.ink, textAlign: 'center' },
  evoMatchCarouselTag: { flexDirection: 'row', alignItems: 'center', gap: 3, borderRadius: 999, borderWidth: 1, borderColor: PAPER.tealDark, backgroundColor: PAPER.teal, paddingHorizontal: 5, paddingVertical: 1, marginHorizontal: -3, maxWidth: 92 },
  evoTriggerMatchCarouselTag: { borderColor: '#4C1D95', backgroundColor: '#6D28D9' },
  evoMatchCarouselText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  doneMark: { color: PAPER.teal, fontWeight: '900', fontSize: 16 },
  coinChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#F5E7C4', borderRadius: 999, borderWidth: 1.25, borderColor: '#D6B668', paddingHorizontal: 8, paddingVertical: 2 },
  coinChipText: { fontWeight: '900', color: PAPER.ink, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  unlockChip: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0, backgroundColor: '#433326', borderRadius: 999, borderWidth: 1, borderColor: '#67503E', paddingLeft: 4, paddingRight: 9, paddingVertical: 2.5, maxWidth: '100%' },
  mysteryBadgeWrap: { width: 17, height: 17, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mysteryBadgeFallback: { width: 17, height: 17, borderRadius: 8.5, backgroundColor: '#6E5A49', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  mysteryBadgeFallbackText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FAF5E8', lineHeight: 13 },
  unlockText: { flexShrink: 1, fontWeight: '800', color: '#FAF5E8', fontSize: 11 },
  chipDone: { backgroundColor: '#E7DEC9', borderColor: '#C5B59B', paddingLeft: 8 },
  section: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.2, fontSize: 12, color: PAPER.ink, marginTop: 4 },
  sectionHint: { fontWeight: '700', letterSpacing: 0, fontSize: 11.5, color: PAPER.inkMuted },
  fighter: { width: 104, alignItems: 'center', paddingHorizontal: 5, paddingVertical: 7, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D4C3A8', backgroundColor: PAPER.cream, gap: 2, ...PAPER_SHADOW.sm },
  fighterSel: { borderColor: PAPER.goldEdge, borderWidth: 2, backgroundColor: '#FFF3C7', borderBottomWidth: 3.5 },
  fighterName: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  rec: { position: 'absolute', top: -6, right: -4, backgroundColor: PAPER.teal, borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, borderWidth: 1, borderColor: PAPER.tealDark },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  charm: { width: 96, alignItems: 'center', paddingHorizontal: 8, paddingVertical: 9, borderRadius: 12, backgroundColor: 'transparent', gap: 3.5, position: 'relative', overflow: 'visible' },
  charmNb3Plate: { top: -3, left: -3, right: -3, bottom: -4, zIndex: 0 },
  charmEquipped: { backgroundColor: 'transparent' },
  charmViewing: { backgroundColor: 'transparent' },
  viewingMarkerHidden: { position: 'absolute', top: 0, left: 0, width: 1, height: 1 },
  viewingEmeraldBar: { position: 'absolute', bottom: 6, left: 20, right: 20, height: 3, borderRadius: 2, backgroundColor: '#2E854E', zIndex: 2 },
  equippedBadge: { position: 'absolute', top: -6, right: -6, width: 22, height: 22, alignItems: 'center', justifyContent: 'center', zIndex: 3 },
  focusedWeaponShell: { gap: 6, backgroundColor: PAPER.kraftTray, borderRadius: 13, borderWidth: 1, borderColor: '#D5C09E', padding: 6 },
  trialNudge: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, padding: 10, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 3, borderColor: PAPER.goldEdge, backgroundColor: PAPER.goldLight },
  evoBoxWrap: { position: 'relative', paddingTop: 10 },
  evoRibbonHeader: { position: 'absolute', top: 0, left: 4, zIndex: 5, flexDirection: 'row', alignItems: 'center', transform: [{ rotate: '-1.2deg' }] },
  evoRibbonText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.7 },
  evoBox: { gap: 5, paddingHorizontal: 10, paddingTop: 15, paddingBottom: 8 },
  evoName: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  passiveIcons: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: { width: 48, height: 48, borderRadius: 11, borderWidth: 1.75, borderStyle: 'dashed', borderColor: PAPER.kraftDark, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.kraftLight, position: 'relative', overflow: 'visible' },
  slotLockedGhost: { backgroundColor: PAPER.creamDeep, borderColor: '#BFA98A', gap: 1 },
  slotLockedGhostActive: { borderColor: PAPER.goldDark, backgroundColor: '#FFF7DD' },
  slotLockedLabel: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft, letterSpacing: 0.2 },
  slotEvoDot: { position: 'absolute', top: -4, right: -4, width: 15, height: 15, borderRadius: 8, backgroundColor: PAPER.lavenderBanner, borderWidth: 1.5, borderColor: '#7C3AED', alignItems: 'center', justifyContent: 'center' },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  evoPipDot: { width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: '#DDD0BA', borderWidth: 1, borderColor: '#B5A184' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: '#5B21B6' },
  armedEvoStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  slotEmpty: { color: PAPER.kraftRim, fontWeight: '900', fontSize: 18 },
  evoHintTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  evoHintSub: { fontSize: 11, color: PAPER.inkMuted },
  reliefCard: { gap: 6, padding: 11, borderRadius: 12, borderWidth: 1.5, borderStyle: 'dashed', borderColor: PAPER.teal, backgroundColor: '#E9F5F1' },
  reliefCardOn: { backgroundColor: '#D6EFE7', borderStyle: 'solid', borderBottomWidth: 3 },
  reliefHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reliefIcon: { width: 32, height: 32, borderRadius: 8, borderWidth: 1.5, borderColor: PAPER.teal, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center' },
  reliefEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  reliefTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  reliefDesc: { fontSize: 12, lineHeight: 17, color: PAPER.ink },
  reliefNudge: { fontSize: 11, fontWeight: '800', color: PAPER.teal },
  tailwindPill: { minWidth: 58, minHeight: 44, paddingHorizontal: 12, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: PAPER.kraftRim, backgroundColor: PAPER.cream, alignItems: 'center', justifyContent: 'center' },
  tailwindPillOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  tailwindPillText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.7 },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: PAPER.ink, fontWeight: '700', flexShrink: 1 },
  fightCtaWrap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
  fightCtaBriefingWrap: { paddingHorizontal: 8, gap: 0 },
  briefingPlaqueBtn: { position: 'relative', flexGrow: 0, flexShrink: 1, width: '82%', minWidth: 224, maxWidth: 268, height: 58, alignItems: 'center', justifyContent: 'center' },
  briefingPlaquePlate: { top: -4, left: -4, right: -4, bottom: -5, zIndex: 0 },
  stapledFightBtn: { position: 'relative', width: '100%', minHeight: 50, alignItems: 'center', justifyContent: 'center' },
  stapledFightBtnCompact: { minHeight: 40 },
  stapledFightPlate: { top: -3, left: -4, right: -4, bottom: -5, zIndex: 0 },
  fightSwordsIconWrap: { width: 26, height: 26, flexShrink: 0 },
  fightSwordsIconWrapCompact: { width: 20, height: 20, flexShrink: 0 },
  briefingPlaqueRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingHorizontal: 38, zIndex: 2 },
  fightCtaBtnWrap: { flex: 1, minWidth: 0 },
  fightCtaDisabled: { opacity: 0.55 },
  fightCtaLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', letterSpacing: 0.9, color: PAPER.ink },
  fightCtaLabelCompact: { fontSize: 14 },
  finaleSelectorCard: { marginBottom: 8 },
  finaleSelectorContent: { padding: 10, gap: 8 },
  finaleSelectorHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  finaleSelectorEyebrow: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: PAPER.inkMuted },
  finaleSelectorCount: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.goldDark, letterSpacing: 0.4 },
  finaleBossPrepHint: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15.5, color: PAPER.ink },
  finaleBossForkNote: { fontFamily: BODY_FONT, fontSize: 11, lineHeight: 15, fontWeight: '700', color: PAPER.inkMuted },
  headerModPill: { flexDirection: 'row', alignItems: 'center', gap: 2, backgroundColor: '#FFF0D6', borderRadius: 999, borderWidth: 1.25, borderColor: '#C2410C', paddingHorizontal: 6, paddingVertical: 1.5 },
  headerModPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#9A3412', fontVariant: ['tabular-nums'] },
  objectiveHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  objectiveStatusPill: { backgroundColor: '#FDE8B0', borderRadius: 999, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 8, paddingVertical: 1.5 },
  objectiveStatusPillDone: { backgroundColor: '#D6EFE7', borderColor: PAPER.teal },
  objectiveStatusText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.4, color: '#7C4B08' },
  objectiveStatusTextDone: { color: PAPER.tealDark },
  slotMilestonePill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: '#E5F4E8', borderRadius: 999, borderWidth: 1.25, borderColor: '#2E854E', paddingHorizontal: 8, paddingVertical: 2 },
  slotMilestonePillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: '#1E5A35' },
  bonusUnlockStrip: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, backgroundColor: '#F7EFE0', borderRadius: 10, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#C9B18A', paddingHorizontal: 9, paddingVertical: 6 },
  bonusUnlockStripDone: { backgroundColor: '#EFE6D5', borderColor: '#C5B59B', borderStyle: 'solid' },
  bonusUnlockLabel: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  bonusUnlockChips: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  toggleIntroContent: { paddingVertical: 3, paddingHorizontal: 10, gap: 8 },
  toggleIntroText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink, lineHeight: 15.5 },
  toggleSubheader: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.crimsonDark, marginTop: 2 },
  challengeCard: { backgroundColor: PAPER.cream, borderRadius: 11, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D4C2A5', paddingHorizontal: 10, paddingVertical: 8, gap: 6, ...PAPER_SHADOW.sm },
  challengeCardDone: { backgroundColor: PAPER.creamDeep, borderColor: '#D8CAB4', borderBottomWidth: 1.5, shadowOpacity: 0, elevation: 0 },
  toggleCard: { borderStyle: 'dashed', borderColor: '#C98A7A', backgroundColor: '#FDF6EC' },
  toggleCardOn: { borderStyle: 'solid', borderColor: '#C2410C', borderBottomColor: '#9A3412', borderWidth: 1.75, borderBottomWidth: 3, backgroundColor: '#FFF1DE' },
  challengeTopRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  starValuePill: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: '#FCE8A6', borderRadius: 9, borderWidth: 1.25, borderColor: PAPER.goldEdge, paddingHorizontal: 7, paddingVertical: 4, minWidth: 46, justifyContent: 'center', flexShrink: 0 },
  starValuePillHot: { backgroundColor: '#FDE047', borderColor: '#B45309' },
  starValuePillDone: { backgroundColor: '#E7DEC9', borderColor: '#C5B59B' },
  starValueText: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  starValueTextHot: { color: '#7C2D12' },
  challengeBody: { flex: 1, minWidth: 0, gap: 1.5 },
  challengeTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  challengeTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  challengeTitleDone: { opacity: 0.62 },
  challengeDesc: { fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15.5, fontWeight: '600', color: PAPER.inkMuted },
  challengeDescDone: { opacity: 0.68 },
  autoPill: { backgroundColor: '#E7F3EE', borderRadius: 5, borderWidth: 1, borderColor: '#8FBFAF', paddingHorizontal: 5, paddingVertical: 0.5 },
  autoPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.3, color: PAPER.tealDark },
  wonChip: { backgroundColor: '#D6EFE7', borderRadius: 5, borderWidth: 1, borderColor: PAPER.teal, paddingHorizontal: 5, paddingVertical: 0.5 },
  wonChipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark },
  toggleSwitchPill: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3, minWidth: 52, minHeight: 34, paddingHorizontal: 10, borderRadius: 999, borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#C5B096', backgroundColor: PAPER.cream, flexShrink: 0 },
  toggleSwitchPillOn: { backgroundColor: '#DC2626', borderColor: '#991B1B' },
  toggleSwitchText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: PAPER.inkMuted },
  toggleSwitchTextOn: { color: '#FFFFFF' },
  challengeMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  modifierTag: { backgroundColor: '#F3E6D8', borderRadius: 6, borderWidth: 1, borderColor: '#D4B6A2', paddingHorizontal: 6.5, paddingVertical: 2 },
  modifierTagOn: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  modifierTagText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: '#6B3D2A' },
  modifierTagTextOn: { color: '#991B1B' },
  synergyTipChip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, borderWidth: 1, paddingHorizontal: 8, paddingVertical: 2.5 },
  synergyTipText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800' },
  enemyHeroCard: { padding: 11, gap: 8 },
  enemyHeroTop: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  enemyHeroAvatarWrap: { width: 86, height: 86, borderRadius: 14, backgroundColor: PAPER.creamDeep, borderWidth: 1.5, borderColor: '#D6C4A8', alignItems: 'center', justifyContent: 'center', overflow: 'visible', flexShrink: 0 },
  enemyBadgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  waveCountPill: { backgroundColor: '#EDE1CE', borderRadius: 6, borderWidth: 1, borderColor: '#C9B493', paddingHorizontal: 6, paddingVertical: 1.5 },
  waveCountPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.3 },
  enemyHeroName: { fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: PAPER.ink },
  enemyHpRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 5 },
  enemyHpValue: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.crimsonDark, fontVariant: ['tabular-nums'] },
  enemyHpDelta: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  enemyHeroTaunt: { fontFamily: BODY_FONT, fontStyle: 'italic', fontSize: 11.5, lineHeight: 15.5, color: PAPER.inkMuted },
  waveRow: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.cream, borderRadius: 10, borderWidth: 1.25, borderColor: '#D6C4A8', paddingHorizontal: 9, paddingVertical: 6 },
  waveIndexBadge: { width: 22, height: 22, borderRadius: 11, backgroundColor: PAPER.creamDeep, borderWidth: 1.25, borderColor: '#C5B090', alignItems: 'center', justifyContent: 'center' },
  waveIndexText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  waveName: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  waveAbility: { fontFamily: BODY_FONT, fontSize: 11, lineHeight: 14.5, color: PAPER.inkMuted },
  waveAbilityMuted: { fontFamily: BODY_FONT, fontSize: 11, fontStyle: 'italic', color: PAPER.inkMuted, opacity: 0.72 },
  waveHp: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.crimsonDark, fontVariant: ['tabular-nums'], flexShrink: 0 },
  enemyCalmNote: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.creamDeep, borderRadius: 10, borderWidth: 1.25, borderColor: '#D8CAB4', paddingHorizontal: 10, paddingVertical: 8 },
  enemyCalmNoteText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  enemyActiveModsCard: { backgroundColor: '#FFF1DE', borderRadius: 11, borderWidth: 1.5, borderColor: '#C2410C', paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
  enemyActiveModsHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  enemyActiveModsTitle: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: '#9A3412' },
  enemyActiveModsEdit: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal },
  recommendedRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  recommendedChip: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: PAPER.cream, borderRadius: 999, borderWidth: 1.25, borderColor: '#CEBC9E', paddingLeft: 5, paddingRight: 10, paddingVertical: 3.5 },
  recommendedChipActive: { backgroundColor: '#FFF3C7', borderColor: PAPER.goldEdge },
  recommendedChipText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  recommendedPickedTag: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.tealDark },
  compactBeltNotice: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#FFF1DE', borderRadius: 10, borderWidth: 1.5, borderColor: '#C2410C', paddingHorizontal: 10, paddingVertical: 7 },
  compactBeltNoticeText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: '#9A3412', lineHeight: 15.5 },
  slotBenched: { opacity: 0.48, borderColor: '#C2410C', borderStyle: 'dashed' },
  slotBenchedBadge: { position: 'absolute', bottom: -4, paddingHorizontal: 4, paddingVertical: 0.5, borderRadius: 4, backgroundColor: '#9A3412', zIndex: 4 },
  slotBenchedBadgeText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 },
  beltChallengeTip: { flexDirection: 'row', alignItems: 'center', gap: 7, backgroundColor: '#FCF3D6', borderRadius: 10, borderWidth: 1.25, borderColor: PAPER.goldEdge, paddingHorizontal: 9, paddingVertical: 6.5 },
  beltChallengeTipActive: { backgroundColor: '#E7F5EF', borderColor: PAPER.teal },
  beltChallengeTipTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  beltChallengeTipText: { flex: 1, fontFamily: BODY_FONT, fontSize: 11.5, lineHeight: 15, color: PAPER.ink },
  beltChallengeTipPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3.5, flexShrink: 0 },
  beltChallengeTipPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  footerModBanner: { position: 'relative', zIndex: 3, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, backgroundColor: '#FFF1DE', borderRadius: 8, borderWidth: 1.25, borderColor: '#C2410C', paddingHorizontal: 9, paddingVertical: 4 },
  footerModBannerText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: '#9A3412' },
});

export default LevelPreview;
