/**
 * Level preview sheet — "what am I up against?"
 *
 * Clean 2-tab segmented switcher (`Briefing` | `Loadout`) above the
 * persistent sticky `Fight!` / `Test Loadout` footer:
 *   - Briefing (default): Foe header, Lesson, Rules, Foe Ability + Parry + Hazards,
 *     Rewards, Friendly Tailwind / Starfall Cauldron, plus a compact 1-row Loadout
 *     summary bar ("Tap Loadout to swap").
 *   - Loadout: Fighter picker + Passives, reorderable Weapon Belt (`Understudy`
 *     helper), Filter/Sort (`Fuses First` default) + 1-tap `Auto-Equip for Foe`
 *     + 3 saved Loadout Presets, single focused `WeaponExplainer`, and Evolutions.
 */
import React, { useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Image, View, Text, StyleSheet, ScrollView, TouchableOpacity, useWindowDimensions } from 'react-native';
import Animated, { ReduceMotion, cancelAnimation, runOnJS, useAnimatedStyle, useSharedValue, withDelay, withTiming } from 'react-native-reanimated';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SCREEN_INSTANT } from '@/components/ScreenTransition';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';
import { band, sfx } from '@/audio';
import { BTN_PRESS, EASE, MS, STAYS, exitMs } from '@/utils/motion';
import { Circle, Path, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { WeaponAvatar, WeaponArtwork } from '@/components/weapons';
import {
  CraftIcon,
  NB3_ASSETS,
  PaperRibbon,
  PaperSurface,
  PassiveArtIcon,
  StitchedButton,
  TornBanner,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import {
  NB3_BATTLE_UI_ASSETS,
  NB3_BATTLE_UI_SLICES,
} from '@/components/papercraft/nb3BattleUiAssets';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { AttributeName, CharacterName, Weapon } from '@/types';
import type { AdventureSave, FinaleBossSlug, LevelDef, MechanicDef, PassiveId, SynergyAttrId } from '../types';
import { FINALE_BOSS_PROFILES } from '@/utils/alienRoster';
import { ADVENTURE_FINALE_BOSS_SLUGS, DEFAULT_FINALE_BOSS_SLUG, resolveAdventureFinaleLevel } from '../data/levels';
import { prefetchAlienEnemyAssets } from '@/components/enemies/alienEnemyRegistry';
import { prefetchBiomeBackdrop } from './StageBackdrop';
import { getBiome } from '../data/biomes';
import { foeDisplay, levelFoe } from '../data/foes';
import { getMechanic } from '../data/mechanics';
import { getFighter, FIGHTERS } from '../data/fighters';
import { getPassive } from '../data/passives';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { isMapKeyClaimed, mapKeyOnLevel } from '../data/mapKeys';
import WeaponExplainer from './WeaponExplainer';
import { getWeaponEvolution } from '../data/evolutions';
import { resolveParrySpec } from '../data/parry';
import {
  CAULDRON_WAGERS,
  FRIENDLY_TAILWIND,
  TAILWIND_STAR_CAP,
  canAffordCauldronWager,
  consecutiveLossesFor,
  getCauldronWager,
  isCauldronAvailable,
  isTailwindOffered,
  shouldEnableLossStreakNudge,
  type CauldronWagerTier,
} from '../data/relief';
import { isFighterTrial, starRewards } from '../data/rewards';
import ParryPreviewCard from './ParryPreviewCard';
import { DimensionLadderCard, type WaveDimensionSummary } from './DimensionLadderCard';
import {
  FighterPassivesList,
  HazardNotices,
  PassiveCraftIcon,
  SynergySummaryChips,
  WeaponEvolutionChip,
} from './SharedCards';
import { starGoals } from '../engine/challenges';
import {
  equipWeaponEvolution,
  charmSlots,
  equippedCharms,
  equippedEvolutionOf,
  getLockReason,
  isMapAndCampUnlocked,
  weaponBuilds,
} from '../progress';
import type { WeaponBuilds } from '../data/weaponStats';
import {
  filterAndSortArmoryDetailed,
  isSynergyGroupActive,
  reorderCharmSlots,
  selectSynergyGroupAll,
  toggleSynergyFilterGroup,
  toggleSynergySubAttr,
  type SynergyFilterToken,
  type SynergyMatchMode,
} from '../loadoutPresets';
import {
  beltSynergyAttrSetWithOrder,
  getFeaturesForLevel,
  isBareTutorialRun,
  summarizeBeltSynergiesWithOrder,
} from '../loadout';
import { useColorblind } from '@/utils/cardColors';
import {
  SYNERGY_FILTER_GROUPS,
  expandFilterGroups,
  type SynergyFilterGroupId,
} from '../ui/synergyMeta';
import {
  buildBeltSlotDescriptors,
  type BeltSlotDescriptor,
  type HintSaveContext,
} from '../ui/evolutionViewModel';
import { assistStepsFor, companionVoice, resolvePracticeLevel, shouldShowPassiveHud } from '../coach';
import CompanionBubble from './CompanionBubble';
import { Btn, INK, TONE } from './ui';
import {
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleBriefingHeader,
  BattleBriefingTabs,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  BattleRulesStrip,
} from './BattleBriefingChrome';
import { UnlockableAvatar, describeRewardUnlocks } from './rewards';
import { formatBattleShort, formatVsFoe } from '../battleLabels';
import { SpotlightTarget, useSpotlightOptional } from '@/spotlight';
import { FocusedWeaponBar } from './armory/FocusedWeaponBar';
import { SynergyFilterBar } from './armory/SynergyFilterBar';
import { TactileSpringPressable, WeaponBeltBanners } from './armory/WeaponBeltStrip';
import {
  DraggableBeltSlot,
  resolveUnderstudyDragPreview,
  useDeclarativeBeltDrag,
} from './armory/DeclarativeBeltReorder';
import {
  adventureLeaderboardScope,
  type SocialAudience,
  type SocialLeaderboardEntry,
  type SocialMetric,
} from '@/social/protocol';
import {
  AdventureCoopPreviewBar,
  type AdventureCoopPreviewBarProps,
} from './AdventureCoopPreviewBar';

type PreviewTab = 'briefing' | 'loadout';

interface Props {
  level: LevelDef | null;
  save: AdventureSave;
  onClose: () => void;
  onPlay: (level: LevelDef) => void;
  onSelectFighter: (f: CharacterName) => void;
  /** Equip the charm if a slot is free, take it off if worn */
  onSelectCharm: (id: string) => void;
  /** Equip 1 of 3 unlocked evolutions for a weapon */
  onSelectEvolution?: (weaponId: string, evolutionId: string) => void;
  /** Jump directly to a locked evolution's Bounty on Camp's Bounty Board */
  onJumpToBounty?: (bountyId: string) => void;
  onShowMechanic: (id: string) => void;
  /** Leave for Camp (a lesson that is used there, like skill trees, offers it) */
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  /** Toggle Friendly Tailwind loss-streak relief on/off */
  onToggleTailwind?: (active: boolean) => void;
  /** Choose a Starfall Cauldron upward coin wager tier (0 | 1 | 2) */
  onSelectWager?: (tier: CauldronWagerTier) => void;
  /** Optional full-save updater for Auto-Equip, Presets, and belt slot reorder */
  onApplyLoadout?: (nextSave: AdventureSave) => void;
  /** Optional dedicated slot reorder callback */
  onReorderCharm?: (fromIndex: number, toIndex: number) => void;
  /** 1-tap launch into 1-4D Training Lab sandbox alongside FIGHT */
  onTestLoadout?: () => void;
  /** Optional player's local best DPM on this level */
  localBestDpm?: number | null;
  socialServerBaseUrl?: string | null;
  onOpenLeaderboard?: (
    scope: string,
    view?: SocialAudience,
    metric?: SocialMetric,
    options?: { lockScope?: boolean },
  ) => void;
  onWatchReplayId?: (replayId: string) => void;
  onChallengeEntry?: (entry: SocialLeaderboardEntry) => void;
  /** Initial tab when opened (defaults to 'briefing') */
  initialTab?: PreviewTab;
  /** Optional Adventure Mode 2–8P Co-Op ready & linear N× HP bar */
  coopBar?: AdventureCoopPreviewBarProps | null;
  /**
   * How the sheet goes when `level` turns null: 'slide' (put away with ✕, the
   * backdrop or the back button: it goes down the way it came), 'screen' (it
   * leaves with the screen under it, Fight! or a trip to Camp: it fades out in
   * the time the screen takes to leave) or 'cut'.
   */
  exit?: 'slide' | 'screen' | 'cut';
}

const SHEET_RISE = 96;
const DOUBLE_TAP_MS = 400;
const KEEP = { reduceMotion: ReduceMotion.Never } as const;
const NO_INSETS = { top: 0, bottom: 0, left: 0, right: 0 };
const EMPTY_STRINGS: string[] = [];
const EMPTY_RECOMMENDED_SET: ReadonlySet<CharacterName> = new Set();
const IS_JEST_ENV = typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID);
const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

const MemoBattleBriefingHeader = React.memo(BattleBriefingHeader);
const MemoBattleBriefingTabs = React.memo(BattleBriefingTabs) as typeof BattleBriefingTabs;
const MemoSynergyFilterBar = React.memo(SynergyFilterBar);

type ArmedWeaponEvo = {
  weapon: Weapon;
  evolution: NonNullable<ReturnType<typeof getWeaponEvolution>>;
};

/** Stable callback identity across parent re-renders (syncs ref cleanly in layout effect). */
function useStableCallback<Args extends unknown[], R>(
  fn: ((...args: Args) => R) | undefined
): (...args: Args) => R | undefined {
  const fnRef = useRef(fn);
  useIsomorphicLayoutEffect(() => {
    fnRef.current = fn;
  }, [fn]);
  return useCallback((...args: Args) => fnRef.current?.(...args), []);
}

/**
 * Progressively mounts long horizontal lists after first paint in sub-16ms chunks on runtime
 * (zero Long Tasks > 50ms when opening Loadout on a maxed 60-weapon / 15-fighter save),
 * while rendering synchronously under Jest so tests find any offscreen testID immediately.
 */
function useProgressiveCount(
  total: number,
  initialCount: number,
  stepCount: number,
  minVisible = initialCount
): [number, () => void] {
  const floor = Math.min(total, Math.max(initialCount, minVisible));
  const [count, setCount] = useState<number>(() => (IS_JEST_ENV ? total : floor));

  useEffect(() => {
    if (IS_JEST_ENV || total <= floor) {
      setCount(total);
      return;
    }
    setCount(prev => (prev < floor ? floor : prev > total ? total : prev));
  }, [total, floor]);

  useEffect(() => {
    if (IS_JEST_ENV || count >= total) return;
    let rafId: number | null = null;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      // Wait for browser paint (RAF) then yield one macrotask so Chunk 2 never blocks Frame 1 INP
      timerId = setTimeout(() => {
        setCount(prev => Math.min(total, prev + stepCount));
      }, 0);
    };
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(scheduleNext);
    } else {
      timerId = setTimeout(() => {
        setCount(prev => Math.min(total, prev + stepCount));
      }, 16);
    }
    return () => {
      if (rafId !== null && typeof cancelAnimationFrame === 'function') {
        cancelAnimationFrame(rafId);
      }
      if (timerId !== null) clearTimeout(timerId);
    };
  }, [count, total, stepCount]);

  const flushAll = useCallback(() => {
    setCount(total);
  }, [total]);

  return [IS_JEST_ENV ? total : Math.min(total, Math.max(floor, count)), flushAll];
}

/**
 * Zero-hook static weapon artwork tile for the 60-weapon carousel & belt slots:
 * avoids mounting 9 Reanimated shared values + 2 hidden burst SVGs per idle weapon card,
 * falling back cleanly to `WeaponAvatar` when Jest tests mock `@/components/weapons` without `WeaponArtwork`.
 */
const StaticWeaponEmblem: React.FC<{ weapon: Weapon; size: number }> = React.memo(
  function StaticWeaponEmblem({ weapon, size }) {
    if (typeof WeaponArtwork !== 'function') {
      return <WeaponAvatar weapon={weapon} size={size} />;
    }
    return (
      <View
        style={[st.staticWeaponWrap, { width: size, height: size }]}
        accessibilityRole="image"
        accessibilityLabel={`${weapon.name} (${weapon.rarity})`}
      >
        <WeaponArtwork name={weapon.name} rarity={weapon.rarity} />
      </View>
    );
  }
);

const FighterPickerTile: React.FC<{
  name: CharacterName;
  passives: readonly PassiveId[];
  selected: boolean;
  recommended: boolean;
  onSelect: (name: CharacterName) => void;
}> = React.memo(function FighterPickerTile({
  name,
  passives,
  selected,
  recommended,
  onSelect,
}) {
  const handlePress = useCallback(() => onSelect(name), [name, onSelect]);
  return (
    <TouchableOpacity
      testID={`preview-fighter-${name}`}
      onPress={handlePress}
      activeOpacity={0.82}
      style={[st.fighter, selected && st.fighterSel]}
      accessibilityRole="button"
      accessibilityState={{ selected }}
    >
      <FighterAvatar
        character={name}
        size={42}
        mood="idle"
        reaction={null}
        animate={false}
        lightweight
      />
      <Text style={st.fighterName} numberOfLines={1}>{name}</Text>
      <View style={st.passiveIcons}>
        {passives.map(id => (
          <PassiveArtIcon key={id} passiveId={id} fallbackIcon={getPassive(id).icon} size={16} color={INK} />
        ))}
      </View>
      {recommended && <View style={st.rec}><Text style={st.recText}>STRONG</Text></View>}
    </TouchableOpacity>
  );
});

const LoadoutFighterStrip: React.FC<{
  unlockedFighters: readonly (typeof FIGHTERS)[number][];
  selectedFighter: CharacterName;
  recommendedSet: ReadonlySet<CharacterName>;
  onSelectFighter: (name: CharacterName) => void;
}> = React.memo(function LoadoutFighterStrip({
  unlockedFighters,
  selectedFighter,
  recommendedSet,
  onSelectFighter,
}) {
  const selectedIdx = useMemo(
    () => unlockedFighters.findIndex(f => f.name === selectedFighter),
    [unlockedFighters, selectedFighter]
  );
  const minVisible = selectedIdx >= 6 ? selectedIdx + 2 : 6;
  const [visibleCount, flushAll] = useProgressiveCount(unlockedFighters.length, 6, 4, minVisible);

  return (
    <>
      <Text style={st.section}>FIGHTER</Text>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        onScrollBeginDrag={flushAll}
        contentContainerStyle={{ gap: 8, paddingBottom: 2, paddingTop: 4 }}
      >
        {unlockedFighters.slice(0, visibleCount).map(f => (
          <FighterPickerTile
            key={f.name}
            name={f.name}
            passives={f.passives}
            selected={f.name === selectedFighter}
            recommended={recommendedSet.has(f.name)}
            onSelect={onSelectFighter}
          />
        ))}
      </ScrollView>
    </>
  );
});

/** Isolated collapsible fighter passives card so toggling Details never re-renders the Loadout tab. */
const LoadoutPassivesCard: React.FC<{
  levelId: string;
  fighterName: CharacterName;
}> = React.memo(function LoadoutPassivesCard({ levelId, fighterName }) {
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    setExpanded(false);
  }, [levelId]);

  const fighter = getFighter(fighterName);

  return (
    <View style={st.abilitiesWrap} testID="preview-passives">
      <TouchableOpacity
        testID="preview-passives-toggle"
        onPress={() => {
          sfx('click');
          setExpanded(v => !v);
        }}
        activeOpacity={0.75}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${fighter.name}: ${fighter.summary}`}
        style={st.abilitiesSummaryRow}
      >
        <View style={st.abilitiesSummaryLeft}>
          {fighter.passives.map(id => (
            <PassiveArtIcon key={id} passiveId={id} fallbackIcon={getPassive(id).icon} size={17} color={INK} />
          ))}
          <Text style={st.abilitiesSummaryText} numberOfLines={2}>
            {fighter.summary}
          </Text>
        </View>
        <Text style={st.abilitiesSummaryCaret}>
          {expanded ? 'Hide ▴' : 'Details ▾'}
        </Text>
      </TouchableOpacity>
      {expanded && (
        <FighterPassivesList
          fighter={fighter.name}
          compact
        />
      )}
    </View>
  );
});

const ArmoryCarouselTile: React.FC<{
  weapon: Weapon;
  isEquipped: boolean;
  isViewing: boolean;
  wLevel: number;
  evoUnlockedCount: number;
  matchedEvoCount: number;
  evolutionsOn: boolean;
  onPressWeapon: (id: string) => void;
}> = React.memo(function ArmoryCarouselTile({
  weapon,
  isEquipped,
  isViewing,
  wLevel,
  evoUnlockedCount,
  matchedEvoCount,
  evolutionsOn,
  onPressWeapon,
}) {
  const id = weapon.id;
  const handlePress = useCallback(() => onPressWeapon(id), [id, onPressWeapon]);
  return (
    <TouchableOpacity
      testID={`charm-${id}`}
      onPress={handlePress}
      activeOpacity={0.8}
      style={[
        st.charm,
        isEquipped && st.charmEquipped,
        isViewing && st.charmViewing,
      ]}
      accessibilityRole="button"
      accessibilityState={{ selected: isEquipped }}
      accessibilityLabel={`${weapon.name}${isEquipped ? ', equipped' : ''}${isViewing ? ', viewing details' : ''}. Tap to inspect, double-tap to ${isEquipped ? 'unequip' : 'equip'}`}
    >
      <NineSlicePlate
        source={
          isViewing
            ? NB3_BATTLE_UI_ASSETS.briefingWeaponCardSelected
            : NB3_BATTLE_UI_ASSETS.briefingWeaponCard
        }
        slice={
          isViewing
            ? NB3_BATTLE_UI_SLICES.briefingWeaponCardSelected.slice
            : NB3_BATTLE_UI_SLICES.briefingWeaponCard.slice
        }
        edgeWidth={
          isViewing
            ? NB3_BATTLE_UI_SLICES.briefingWeaponCardSelected.edgeWidth
            : NB3_BATTLE_UI_SLICES.briefingWeaponCard.edgeWidth
        }
        style={st.charmNb3Plate}
      />
      {isViewing && (
        <>
          <View
            pointerEvents="none"
            style={st.viewingMarkerHidden}
            testID={`charm-viewing-${id}`}
          />
          <View pointerEvents="none" style={st.viewingEmeraldBar} />
        </>
      )}
      {isEquipped && (
        <View style={st.equippedBadge} testID={`charm-equipped-${id}`}>
          <CraftIcon name="check-badge" size={21} sticker />
        </View>
      )}
      <StaticWeaponEmblem weapon={weapon} size={46} />
      <Text style={[st.fighterName, { textAlign: 'center' }]} numberOfLines={2}>
        {weapon.name}{weaponLevelSuffix(wLevel)}
      </Text>
      {evolutionsOn && evoUnlockedCount > 0 && (
        <View style={st.evoPips}>
          {Array.from({ length: evoUnlockedCount }, (_, pip) => (
            <View key={pip} style={[st.evoPipDot, st.evoPipDotOn]} />
          ))}
        </View>
      )}
      {evolutionsOn && matchedEvoCount > 0 ? (
        <View style={st.evoMatchCarouselTag} testID={`preview-evo-match-${id}`}>
          <CraftIcon name="sparkles" size={11} />
          <Text style={st.evoMatchCarouselText} numberOfLines={1}>
            {matchedEvoCount === 1 ? 'Evo Match' : `${matchedEvoCount} Evos`}
          </Text>
        </View>
      ) : null}
    </TouchableOpacity>
  );
});

const LoadoutArmoryCarousel: React.FC<{
  weapons: readonly Weapon[];
  equippedSet: ReadonlySet<string>;
  singleFocusedId: string | null;
  builds: WeaponBuilds;
  evoIdsByWeapon: ReadonlyMap<string, string[]>;
  filterMatchByWeapon: ReadonlyMap<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string> }>;
  evolutionsOn: boolean;
  onPressWeapon: (id: string) => void;
}> = React.memo(function LoadoutArmoryCarousel({
  weapons,
  equippedSet,
  singleFocusedId,
  builds,
  evoIdsByWeapon,
  filterMatchByWeapon,
  evolutionsOn,
  onPressWeapon,
}) {
  const [visibleCount, flushAll] = useProgressiveCount(weapons.length, 8, 8, 8);

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      onScrollBeginDrag={flushAll}
      contentContainerStyle={{ gap: 7, paddingTop: 5, paddingBottom: 3, paddingRight: 6 }}
    >
      {weapons.slice(0, visibleCount).map(w => {
        const id = w.id;
        return (
          <ArmoryCarouselTile
            key={id}
            weapon={w}
            isEquipped={equippedSet.has(id)}
            isViewing={singleFocusedId === id}
            wLevel={builds[id]?.level ?? 1}
            evoUnlockedCount={evoIdsByWeapon.get(id)?.length ?? 0}
            matchedEvoCount={filterMatchByWeapon.get(id)?.matchingEvoIds.size ?? 0}
            evolutionsOn={evolutionsOn}
            onPressWeapon={onPressWeapon}
          />
        );
      })}
    </ScrollView>
  );
});

const LoadoutBeltSection: React.FC<{
  charms: readonly string[];
  slots: number;
  beltSlots: readonly BeltSlotDescriptor[];
  builds: WeaponBuilds;
  evolutionsOn: boolean;
  equippedEvoByWeapon: ReadonlyMap<string, string | null>;
  singleFocusedId: string | null;
  selectedSlot: number | null;
  canDragReorder: boolean;
  beltDrag: ReturnType<typeof useDeclarativeBeltDrag>;
  lockedSlotTip: BeltSlotDescriptor | null;
  workshopUnlocked: boolean;
  understudyIdx: number;
  understudyTargetName?: string;
  previewUnderstudyText: string | null;
  onToggleLockedTip: (desc: BeltSlotDescriptor) => void;
  onSelectBeltSlot: (weaponId: string, slotIndex: number) => void;
  onOpenWorkshop?: () => void;
}> = React.memo(function LoadoutBeltSection({
  charms,
  slots,
  beltSlots,
  builds,
  evolutionsOn,
  equippedEvoByWeapon,
  singleFocusedId,
  selectedSlot,
  canDragReorder,
  beltDrag,
  lockedSlotTip,
  workshopUnlocked,
  understudyIdx,
  understudyTargetName,
  previewUnderstudyText,
  onToggleLockedTip,
  onSelectBeltSlot,
  onOpenWorkshop,
}) {
  return (
    <>
      <View style={st.beltHeaderRow}>
        <Text style={[st.section, { marginTop: 0 }]}>
          WEAPON BELT <Text style={st.sectionHint}>{charms.length}/{slots}</Text>
        </Text>
      </View>

      {/* Weapon Belt slots (locked future milestones hidden until relevant) */}
      <View style={st.slotRow} testID="preview-charm-slots">
        {beltSlots.map(desc => {
          if (!desc.unlocked) {
            return (
              <TouchableOpacity
                key={`locked-${desc.slotNumber}`}
                testID={`preview-slot-locked-${desc.slotNumber}`}
                onPress={() => onToggleLockedTip(desc)}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel={`Locked weapon slot: ${desc.tooltip}`}
                style={[
                  st.slot,
                  st.slotLockedGhost,
                  lockedSlotTip?.slotNumber === desc.slotNumber && st.slotLockedGhostActive,
                ]}
              >
                <CraftIcon name="lock" size={16} />
                <Text style={st.slotLockedLabel} numberOfLines={1}>{desc.badgeLabel}</Text>
              </TouchableOpacity>
            );
          }
          const i = desc.index;
          const id = charms[i];
          const w = id ? getArmoryWeapon(id, builds) : undefined;
          const hasEvo = Boolean(id && evolutionsOn && equippedEvoByWeapon.get(id));
          const isInspected = Boolean(id && (singleFocusedId === id || selectedSlot === i));
          return (
            <DraggableBeltSlot
              key={i}
              index={i}
              hasWeapon={Boolean(w)}
              enabled={canDragReorder}
              unlockedCount={charms.length}
              dragController={beltDrag}
              dropRingTestID={`preview-slot-drop-ring-${i}`}
            >
              {w ? (
                <TouchableOpacity
                  testID={`preview-slot-${i}`}
                  hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                  onPress={() => onSelectBeltSlot(id, i)}
                  activeOpacity={0.85}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isInspected }}
                  style={[
                    st.slot,
                    st.slotEquippedBase,
                    isInspected && st.slotSelected,
                  ]}
                  accessibilityLabel={`${w.name}, equipped. Tap to inspect${canDragReorder ? ', or drag sideways to reorder' : ''}`}
                >
                  <NineSlicePlate
                    source={NB3_BATTLE_UI_ASSETS.briefingWeaponCard}
                    slice={NB3_BATTLE_UI_SLICES.briefingWeaponCard.slice}
                    edgeWidth={{ top: 10, right: 10, bottom: 11, left: 10 }}
                    style={st.slotNb3Plate}
                  />
                  <StaticWeaponEmblem weapon={w} size={36} />
                  {hasEvo && (
                    <View style={st.slotEvoDot}>
                      <CraftIcon name="sparkles" size={11} />
                    </View>
                  )}
                </TouchableOpacity>
              ) : (
                <View testID={`preview-slot-${i}`} style={st.slot}><Text style={st.slotEmpty}>+</Text></View>
              )}
            </DraggableBeltSlot>
          );
        })}
      </View>

      <WeaponBeltBanners
        testIdPrefix="preview"
        lockedSlotTip={lockedSlotTip}
        workshopUnlocked={workshopUnlocked}
        onOpenWorkshop={onOpenWorkshop}
        understudyIdx={understudyIdx}
        understudyTargetName={understudyTargetName}
        understudyWarningText="Understudy is first on your belt — tap it and press ▶ below to move right and copy!"
        understudyLinkText={understudyTargetName ? `Understudy ← copies ${understudyTargetName}` : undefined}
        previewUnderstudyText={previewUnderstudyText}
      />
    </>
  );
});

const LoadoutFocusedWeaponSection: React.FC<{
  weapon: Weapon;
  charms: readonly string[];
  slots: number;
  builds: WeaponBuilds;
  focusedSlotIdx: number;
  focusedIsEquipped: boolean;
  evolutionsOn: boolean;
  equippedEvolutionId: string | null;
  unlockedEvolutionIds: string[];
  beltSynergyIds: ReadonlySet<SynergyAttrId>;
  mirroredWeapon?: Weapon;
  highlightBaseMatch: boolean;
  highlightedEvolutionIds?: ReadonlySet<string>;
  activeFilterAttrs?: ReadonlySet<SynergyAttrId>;
  evolutionLabTier: number;
  saveContext: HintSaveContext;
  reduced: boolean;
  onToggleEquip: (id: string) => void;
  onSwapIntoSlot: (slotIdx: number, newWeaponId: string) => void;
  onReorderSlot?: (from: number, to: number) => void;
  onPressSynergyTag?: (attr: SynergyAttrId) => void;
  onSelectEvolution: (weaponId: string, evoId: string) => void;
  onJumpToBounty?: (bountyId: string) => void;
}> = React.memo(function LoadoutFocusedWeaponSection({
  weapon,
  charms,
  slots,
  builds,
  focusedSlotIdx,
  focusedIsEquipped,
  evolutionsOn,
  equippedEvolutionId,
  unlockedEvolutionIds,
  beltSynergyIds,
  mirroredWeapon,
  highlightBaseMatch,
  highlightedEvolutionIds,
  activeFilterAttrs,
  evolutionLabTier,
  saveContext,
  reduced,
  onToggleEquip,
  onSwapIntoSlot,
  onReorderSlot,
  onPressSynergyTag,
  onSelectEvolution,
  onJumpToBounty,
}) {
  const explainerOpacity = useSharedValue(1);
  const explainerLift = useSharedValue(0);
  const prevExplainerIdRef = useRef<string | null>(weapon.id);

  useEffect(() => {
    if (prevExplainerIdRef.current !== null && prevExplainerIdRef.current !== weapon.id) {
      if (reduced) {
        explainerOpacity.value = 0.72;
        explainerOpacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
        explainerLift.value = 0;
      } else {
        explainerOpacity.value = 0.25;
        explainerLift.value = 4;
        explainerOpacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui });
        explainerLift.value = withTiming(0, { duration: MS.feedback, easing: EASE.ui });
      }
    }
    prevExplainerIdRef.current = weapon.id;
  }, [weapon.id, reduced, explainerOpacity, explainerLift]);

  useEffect(
    () => () => {
      cancelAnimation(explainerOpacity);
      cancelAnimation(explainerLift);
    },
    [explainerOpacity, explainerLift]
  );

  const explainerAnimStyle = useAnimatedStyle(() => ({
    opacity: explainerOpacity.value,
    transform: [{ translateY: explainerLift.value }],
  }));

  return (
    <View style={st.focusedWeaponShell} testID="preview-charm-guide">
      <FocusedWeaponBar
        testIdPrefix="preview"
        weapon={weapon}
        charms={charms}
        slots={slots}
        builds={builds}
        focusedSlotIdx={focusedSlotIdx}
        focusedIsEquipped={focusedIsEquipped}
        onToggleEquip={onToggleEquip}
        onSwapIntoSlot={onSwapIntoSlot}
        onReorderSlot={onReorderSlot}
        beltFullNoteTestId="preview-belt-full-note"
      />
      <Animated.View style={explainerAnimStyle}>
        <WeaponExplainer
          key={weapon.id}
          weapon={weapon}
          build={builds[weapon.id]}
          evolutionMode={evolutionsOn ? 'select' : 'none'}
          showEvolutionsWhenClosed
          equippedEvolutionId={equippedEvolutionId}
          unlockedEvolutionIds={unlockedEvolutionIds}
          beltSynergyIds={beltSynergyIds}
          mirroredWeapon={mirroredWeapon}
          highlightBaseMatch={highlightBaseMatch}
          highlightedEvolutionIds={highlightedEvolutionIds}
          activeFilterAttrs={activeFilterAttrs}
          onPressSynergyTag={onPressSynergyTag}
          evolutionLabTier={evolutionLabTier}
          saveContext={saveContext}
          onSelectEvolution={onSelectEvolution}
          onJumpToBounty={onJumpToBounty}
          defaultOpen={false}
        />
      </Animated.View>
    </View>
  );
});

const LoadoutEvolutionsSection: React.FC<{
  beltSynergyLinks: ReturnType<typeof summarizeBeltSynergiesWithOrder>;
  evolutionsOn: boolean;
  hasUnlockedEvos: boolean;
  armedWeaponEvos: readonly ArmedWeaponEvo[];
  evolutionLabTier: number;
  colorblind: boolean;
  textScale: number;
  onFocusWeapon: (weaponId: string) => void;
}> = React.memo(function LoadoutEvolutionsSection({
  beltSynergyLinks,
  evolutionsOn,
  hasUnlockedEvos,
  armedWeaponEvos,
  evolutionLabTier,
  colorblind,
  textScale,
  onFocusWeapon,
}) {
  if (beltSynergyLinks.length === 0 && !(evolutionsOn && hasUnlockedEvos)) {
    return null;
  }
  return (
    <View style={st.evoBoxWrap} testID="preview-evolutions">
      {beltSynergyLinks.length > 0 && (
        <View style={st.evoRibbonHeader}>
          <PaperRibbon
            tone="purple"
            notches="right"
            size="xs"
            craftIcon="chain-link"
            label="BELT SYNERGY LINKS"
            textStyle={st.evoRibbonText}
          />
        </View>
      )}
      <PaperSurface
        tone="lavender"
        stitched
        stitchInset={3.5}
        stitchColor="rgba(142, 98, 184, 0.36)"
        radius={11}
        borderColor="#AB8FD4"
        elevation="none"
        contentStyle={st.evoBox}
      >
        {beltSynergyLinks.length > 0 && (
          <SynergySummaryChips links={beltSynergyLinks} />
        )}
        {evolutionsOn && hasUnlockedEvos && (
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <CraftIcon name="sparkles" size={16} />
              <Text style={st.evoHintTitle}>
                {armedWeaponEvos.length > 0
                  ? `${armedWeaponEvos.length} armed evolution${armedWeaponEvos.length === 1 ? '' : 's'} (tap to switch)`
                  : 'No evolution armed on current belt'}
              </Text>
            </View>
            {armedWeaponEvos.length > 0 ? (
              <View style={st.armedEvoStrip}>
                {armedWeaponEvos.map(({ weapon, evolution }) => (
                  <WeaponEvolutionChip
                    key={evolution.id}
                    weapon={weapon}
                    evolution={evolution}
                    labTier={evolutionLabTier}
                    colorblind={colorblind}
                    onPress={() => onFocusWeapon(weapon.id)}
                    testID={`preview-evo-${evolution.id}`}
                  />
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

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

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
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const exitSafetyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wasOpen = useRef(!!level);
  const shownRef = useRef(shown);
  shownRef.current = shown;

  const clearExitSafetyTimer = useCallback(() => {
    if (exitSafetyTimer.current !== null) {
      clearTimeout(exitSafetyTimer.current);
      exitSafetyTimer.current = null;
    }
  }, []);

  const finishExit = useCallback(() => {
    clearExitSafetyTimer();
    if (wasOpen.current) return;
    setShown(null);
    setClosing(false);
  }, [clearExitSafetyTimer]);

  // Pre-warm the selected battle's NB3 stage backdrop + alien standee assets before Fight!
  useEffect(() => {
    if (!level) return;
    const foe = levelFoe(level);
    void prefetchBiomeBackdrop(level.biome);
    void prefetchAlienEnemyAssets(foe.name);
  }, [level]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    clearExitSafetyTimer();
    if (level) {
      const midExit = !wasOpen.current && shownRef.current !== null;
      setShown(level);
      setClosing(false);
      if (!wasOpen.current) {
        const enter = reduced ? MS.feedback : MS.panel;
        dim.value = withTiming(1, { duration: reduced ? MS.feedback : MS.quick, easing: EASE.ui, ...KEEP });
        rise.value = reduced ? 0 : withTiming(0, { duration: enter, easing: EASE.enterSoft });
        fade.value = withTiming(1, { duration: reduced ? MS.feedback : MS.feedback / 2, easing: EASE.ui, ...KEEP });
        if (!midExit) timer.current = setTimeout(() => setFoeCue(c => c + 1), reduced ? 0 : MS.feedback);
      }
      wasOpen.current = true;
      return;
    }
    if (!wasOpen.current) return;
    wasOpen.current = false;
    const onGone = (finished?: boolean) => {
      'worklet';
      if (finished) runOnJS(finishExit)();
    };
    if (exit === 'screen' && !SCREEN_INSTANT) {
      const out = exitMs(reduced ? MS.feedback : MS.screen);
      setClosing(true);
      dim.value = withTiming(0, { duration: out, easing: EASE.exitSoft, ...KEEP });
      fade.value = withTiming(0, { duration: out, easing: EASE.exitSoft, ...KEEP }, onGone);
      // Idempotent safety timer so interrupted animations (e.g. rotation / backgrounding) never strand the sheet
      exitSafetyTimer.current = setTimeout(finishExit, out + 80);
      return;
    }
    if (exit !== 'slide') {
      dim.value = 0;
      rise.value = SHEET_RISE;
      fade.value = 0;
      setShown(null);
      return;
    }
    const out = exitMs(reduced ? MS.feedback : MS.panel);
    setClosing(true);
    const vanish = MS.feedback / 2;
    dim.value = withTiming(0, { duration: out, easing: EASE.ui, ...KEEP });
    rise.value = reduced ? rise.value : withTiming(SHEET_RISE, { duration: out, easing: EASE.exitSoft });
    fade.value = reduced
      ? withTiming(0, { duration: out, easing: EASE.ui, ...KEEP }, onGone)
      : withDelay(out - vanish, withTiming(0, { duration: vanish, easing: EASE.exitSoft }, onGone));
    exitSafetyTimer.current = setTimeout(finishExit, out + 80);
  }, [level, exit, reduced, dim, rise, fade, finishExit, clearExitSafetyTimer]);
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      clearExitSafetyTimer();
      cancelAnimation(dim);
      cancelAnimation(rise);
      cancelAnimation(fade);
    },
    [clearExitSafetyTimer, dim, rise, fade]
  );

  useAndroidBackHandler(() => {
    onClose();
    return true;
  }, Boolean(level));

  const insets = useContext(SafeAreaInsetsContext) ?? NO_INSETS;
  const backdropStyle = useAnimatedStyle(() => ({ opacity: dim.value }));
  const sheetStyle = useAnimatedStyle(() => ({ opacity: fade.value, transform: [{ translateY: rise.value }] }));

  if (!shown) return null;
  return (
    <View
      style={[StyleSheet.absoluteFill, st.layer]}
      pointerEvents={closing ? 'none' : 'box-none'}
      testID="preview-sheet-root"
      role={closing ? undefined : 'dialog'}
      aria-modal={!closing}
      accessibilityViewIsModal={!closing}
      accessibilityElementsHidden={closing}
      importantForAccessibility={closing ? 'no-hide-descendants' : 'auto'}
    >
      <Animated.View style={[st.backdrop, StyleSheet.absoluteFill, backdropStyle]} pointerEvents="none" />
      <View
        style={[
          st.overlay,
          {
            paddingTop: Math.max(isShortLandscape ? 8 : 18, insets.top + (isShortLandscape ? 6 : 14)),
            paddingBottom: Math.max(isShortLandscape ? 8 : 20, insets.bottom + (isShortLandscape ? 6 : 16)),
            paddingLeft: Math.max(14, insets.left),
            paddingRight: Math.max(14, insets.right),
          },
        ]}
        pointerEvents={closing ? 'none' : 'box-none'}
      >
        <TouchableOpacity style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View style={[st.sheetWrap, isShortLandscape && st.sheetCompactLandscape, sheetStyle]}>
          <SheetContent
            {...props}
            level={shown}
            foeCue={foeCue}
            closing={closing}
            isShortLandscape={isShortLandscape}
            winH={winH}
          />
        </Animated.View>
      </View>
    </View>
  );
};

const SheetContent: React.FC<
  Props & { level: LevelDef; foeCue: number; closing: boolean; isShortLandscape: boolean; winH: number }
> = ({
  level: rawLevel,
  save,
  onClose,
  onPlay,
  onSelectFighter,
  onSelectCharm,
  onSelectEvolution,
  onJumpToBounty,
  onShowMechanic,
  onOpenCamp,
  onToggleTailwind,
  onSelectWager,
  onApplyLoadout,
  onReorderCharm,
  onTestLoadout,
  localBestDpm = null,
  onOpenLeaderboard,
  initialTab = 'briefing',
  coopBar = null,
  foeCue,
  closing,
  isShortLandscape,
  winH,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const reduced = useReducedMotion();
  const spotlight = useSpotlightOptional();
  const [finaleBossSlug, setFinaleBossSlug] = useState<FinaleBossSlug>(
    () => rawLevel.finaleBossSlug ?? DEFAULT_FINALE_BOSS_SLUG
  );
  const level = useMemo(
    () => (rawLevel.id === '5-5' ? resolveAdventureFinaleLevel(rawLevel, finaleBossSlug) : rawLevel),
    [rawLevel, finaleBossSlug]
  );
  const [activeTab, setActiveTab] = useState<PreviewTab>(initialTab);
  /** Single focused weapon explained below the shelf (never stacks 6 open explainers) */
  const [focusCharm, setFocusCharm] = useState<string | null>(null);
  const [lockedSlotTip, setLockedSlotTip] = useState<BeltSlotDescriptor | null>(null);
  const [localTailwind, setLocalTailwind] = useState<boolean>(Boolean(save.tailwindActive));
  const [localWager, setLocalWager] = useState<CauldronWagerTier>(save.cauldronWager ?? 0);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(null);
  const [selectedSynergies, setSelectedSynergies] = useState<SynergyFilterToken[]>([]);
  const [synergyMatchMode, setSynergyMatchMode] = useState<SynergyMatchMode>('all');
  const lastCharmTapRef = useRef<{ id: string; at: number } | null>(null);
  const previewScrollRef = useRef<ScrollView | null>(null);

  useEffect(() => {
    setFinaleBossSlug(rawLevel.finaleBossSlug ?? DEFAULT_FINALE_BOSS_SLUG);
    setActiveTab(initialTab);
    setSelectedSlot(null);
    setLockedSlotTip(null);
    setSelectedSynergies([]);
    setSynergyMatchMode('all');
    lastCharmTapRef.current = null;
  }, [rawLevel.id, rawLevel.finaleBossSlug, initialTab]);

  useEffect(() => {
    setLocalTailwind(Boolean(save.tailwindActive));
  }, [save.tailwindActive, level.id]);
  useEffect(() => {
    setLocalWager(save.cauldronWager ?? 0);
  }, [save.cauldronWager, level.id]);

  const tailwindOffered = isTailwindOffered(level, save);
  const tailwindOn = tailwindOffered && localTailwind;
  const cauldronAvailable = isCauldronAvailable(level, save);
  const activeWagerTier: CauldronWagerTier =
    !tailwindOn && cauldronAvailable && canAffordCauldronWager(save, localWager) ? localWager : 0;
  const activeWager = getCauldronWager(activeWagerTier);
  const lossStreak = consecutiveLossesFor(save, level.id);
  const stuckNudgeActive = shouldEnableLossStreakNudge(level, save) && (assistStepsFor(level)?.length ?? 0) > 0;

  const handleToggleTailwind = () => {
    const next = !tailwindOn;
    setLocalTailwind(next);
    if (next && localWager !== 0) {
      setLocalWager(0);
      onSelectWager?.(0);
    }
    onToggleTailwind?.(next);
  };

  const handleSelectWager = (tier: CauldronWagerTier) => {
    if (tier !== 0 && !canAffordCauldronWager(save, tier)) return;
    setLocalWager(tier);
    if (tier > 0 && localTailwind) {
      setLocalTailwind(false);
      onToggleTailwind?.(false);
    }
    onSelectWager?.(tier);
  };

  const biome = getBiome(level.biome);
  const foe = useMemo(() => levelFoe(level), [level]);
  const mech = getMechanic(level.introduces);
  const lock = getLockReason(save, level);
  // Guests in a Co-Op party can preview & fight any Host-chosen level (even ahead of their solo frontier).
  const effectiveLock = coopBar && !coopBar.isHost ? null : lock;
  const best = save.stars[level.id] ?? 0;
  const timed = !!level.rules.timer;
  const accuracy = level.starRule?.kind === 'accuracy';
  const deferCharmLesson = level.introduces === 'charm' && save.armory.length < 4;
  const isNew = !deferCharmLesson && !save.seenMechanics.includes(level.introduces);
  const mapAndCampOpen = isMapAndCampUnlocked(save);
  const parrySpec = resolveParrySpec(level, level.foes[level.foes.length - 1]);
  const gearOn = !isBareTutorialRun(level, save);
  const battleKey = mapKeyOnLevel(level.id);
  const battleKeyUnclaimed = Boolean(battleKey && !isMapKeyClaimed(save, battleKey));
  const coopHpScale = coopBar ? Math.max(1, coopBar.hpMultiplier) : 1;
  const baseTotalHp = level.foes.reduce((a, f) => a + f.hp, 0);
  const totalHp = Math.round(baseTotalHp * activeWager.foeHpScale * coopHpScale);
  const displayHearts =
    level.rules.hearts === 0 ? 0 : level.rules.hearts + (tailwindOn ? FRIENDLY_TAILWIND.extraHearts : 0);
  const displayTimer = level.rules.timer
    ? Math.round(level.rules.timer * (tailwindOn ? FRIENDLY_TAILWIND.timerScale : 1))
    : undefined;
  const displayMoves = level.rules.moves
    ? Math.round(level.rules.moves * (tailwindOn ? FRIENDLY_TAILWIND.moveScale : 1))
    : undefined;
  const displayLevel = tailwindOn
    ? { ...level, rules: { ...level.rules, timer: displayTimer, moves: displayMoves } }
    : level;
  const texts = starGoals(displayLevel, foe.name);
  const goals = starRewards(level).map((reward, i) => ({ star: i + 1, text: texts[i], reward }));

  // Memoize armory, belt, builds, and evolution selectors strictly on their own `save.*`
  // slices so switching `save.selectedFighter` does ZERO weapon/belt/explainer recomputation.
  const slots = useMemo(
    () => charmSlots({ stars: save.stars, upgrades: save.upgrades } as AdventureSave),
    [save.stars, save.upgrades]
  );
  const charms = useMemo(
    () =>
      equippedCharms({
        charms: save.charms,
        armory: save.armory,
        stars: save.stars,
        upgrades: save.upgrades,
      } as AdventureSave),
    [save.charms, save.armory, save.stars, save.upgrades]
  );
  const equippedCharmSet = useMemo(() => new Set(charms), [charms]);
  const builds = useMemo(
    () =>
      weaponBuilds({
        armory: save.armory,
        stars: save.stars,
        completedBounties: save.completedBounties,
        legacyWeaponTiers: save.legacyWeaponTiers,
        weaponTuning: save.weaponTuning,
      } as AdventureSave),
    [save.armory, save.stars, save.completedBounties, save.legacyWeaponTiers, save.weaponTuning]
  );
  const beltSlots = useMemo(
    () =>
      buildBeltSlotDescriptors({
        stars: save.stars,
        upgrades: save.upgrades,
        workshopUnlocked: save.workshopUnlocked,
        armory: save.armory,
      }),
    [save.stars, save.upgrades, save.workshopUnlocked, save.armory]
  );
  const beltSynergyLinks = useMemo(() => summarizeBeltSynergiesWithOrder(charms), [charms]);
  const evolutionsOn = useMemo(
    () =>
      gearOn &&
      getFeaturesForLevel(level, {
        seenMechanics: save.seenMechanics,
        stars: save.stars,
        coinsUnlocked: save.coinsUnlocked,
        unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
      } as AdventureSave).has('evolutions'),
    [gearOn, level, save.seenMechanics, save.stars, save.coinsUnlocked, save.unlockedWeaponEvolutions]
  );
  const evolutionLabTier = save.upgrades.evolution_lab ?? 0;

  // Single O(E) index of unlocked evolutions by weaponId (replaces 60× O(E) scans per render)
  const evoIdsByWeapon = useMemo(() => {
    const map = new Map<string, string[]>();
    const unlocked = save.unlockedWeaponEvolutions ?? EMPTY_STRINGS;
    for (let i = 0; i < unlocked.length; i++) {
      const evoId = unlocked[i];
      const def = getWeaponEvolution(evoId);
      const wId = def?.weaponId ?? (evoId.indexOf(':') > 0 ? evoId.slice(0, evoId.indexOf(':')) : undefined);
      if (!wId) continue;
      const list = map.get(wId);
      if (list) list.push(evoId);
      else map.set(wId, [evoId]);
    }
    return map;
  }, [save.unlockedWeaponEvolutions]);

  const equippedEvoByWeapon = useMemo(() => {
    const map = new Map<string, string | null>();
    const evoSlice = {
      equippedEvolutions: save.equippedEvolutions,
      unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
    };
    for (let i = 0; i < charms.length; i++) {
      const wId = charms[i];
      map.set(wId, equippedEvolutionOf(evoSlice, wId));
    }
    return map;
  }, [charms, save.equippedEvolutions, save.unlockedWeaponEvolutions]);

  const armedWeaponEvos = useMemo<ArmedWeaponEvo[]>(
    () =>
      charms
        .map(wId => {
          const evoId = equippedEvoByWeapon.get(wId) ?? null;
          const def = evoId ? getWeaponEvolution(evoId) : undefined;
          const weapon = getArmoryWeapon(wId, builds);
          return def && weapon ? { weapon, evolution: def } : null;
        })
        .filter((x): x is ArmedWeaponEvo => Boolean(x)),
    [charms, equippedEvoByWeapon, builds]
  );

  const explainerSaveContext = useMemo<HintSaveContext>(
    () => ({
      stars: save.stars,
      armory: save.armory,
      completedBounties: save.completedBounties,
      bountyProgress: save.bountyProgress,
      bountiesUnlocked: save.bountiesUnlocked,
      claimedMapKeys: save.claimedMapKeys,
      unlockedFighters: save.unlockedFighters,
      unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
      equippedEvolutions: save.equippedEvolutions,
      upgrades: save.upgrades,
    }),
    [
      save.stars,
      save.armory,
      save.completedBounties,
      save.bountyProgress,
      save.bountiesUnlocked,
      save.claimedMapKeys,
      save.unlockedFighters,
      save.unlockedWeaponEvolutions,
      save.equippedEvolutions,
      save.upgrades,
    ]
  );

  const unlockedFightersList = useMemo(
    () => FIGHTERS.filter(f => save.unlockedFighters.includes(f.name)),
    [save.unlockedFighters]
  );
  const recommendedFighterSet = useMemo<ReadonlySet<CharacterName>>(
    () => (level.recommended && level.recommended.length > 0 ? new Set(level.recommended) : EMPTY_RECOMMENDED_SET),
    [level.recommended]
  );

  const stableSelectFighter = useStableCallback(onSelectFighter);
  const stableClose = useStableCallback(onClose);
  const stableOpenLeaderboard = useStableCallback(onOpenLeaderboard);
  const stableJumpToBounty = useStableCallback(onJumpToBounty);
  const stableOpenWorkshop = useStableCallback(onOpenCamp ? () => onOpenCamp('workshop') : undefined);
  const hasJumpToBounty = Boolean(save.bountiesUnlocked && onJumpToBounty);
  const hasOpenCamp = Boolean(onOpenCamp);
  const hasReorderCallback = Boolean(onApplyLoadout || onReorderCharm);

  const handleSelectEvolution = useStableCallback((weaponId: string, evoId: string) => {
    if (onSelectEvolution) {
      onSelectEvolution(weaponId, evoId);
    } else if (onApplyLoadout) {
      onApplyLoadout(equipWeaponEvolution(save, weaponId, evoId));
    }
  });
  const fighter = getFighter(save.selectedFighter);
  const charmsFull = charms.length >= slots;
  const practice = !!level.rules.sandbox;
  const effectiveAttributes: readonly AttributeName[] = practice
    ? resolvePracticeLevel(level, save).rules.attributes
    : level.rules.attributes;
  const totalEarnedStars = useMemo(
    () => Object.values(save.stars).reduce((a, b) => a + b, 0),
    [save.stars]
  );

  const dismissTransient = spotlight?.dismissTransient;
  const triggerTour = spotlight?.triggerTour;
  const seenIds = spotlight?.persisted.seenIds;

  // Dismiss any preview spotlight cleanly if the sheet begins closing (Fight!, ✕, backdrop, Camp)
  useEffect(() => {
    if (closing) {
      dismissTransient?.();
    }
  }, [closing, dismissTransient]);

  // Smart-gated Level Preview & Starfall Cauldron spotlights
  useEffect(() => {
    if (!triggerTour || !seenIds || closing || lock || practice || totalEarnedStars < 1) return;
    if (!deferCharmLesson && !seenIds.includes('adv_level_preview')) {
      const t = setTimeout(() => {
        triggerTour('adv_level_preview', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
    if (cauldronAvailable && !tailwindOn && save.coins >= 50 && !seenIds.includes('adv_cauldron_wager')) {
      const t = setTimeout(() => {
        triggerTour('adv_cauldron_wager', { speaker: save.selectedFighter });
      }, 360);
      return () => clearTimeout(t);
    }
  }, [triggerTour, seenIds, closing, lock, practice, totalEarnedStars, deferCharmLesson, cauldronAvailable, tailwindOn, save.coins, save.selectedFighter]);
  const trialFighter = isFighterTrial(level) ? FIGHTERS.find(f => f.signature === level.introduces) : undefined;
  const hasWeaponChoices =
    save.armory.length > slots ||
    (save.armory.length > charms.length && charms.length < slots);
  const showPassives = gearOn && shouldShowPassiveHud(level, save);
  // Progressive disclosure: hide Weapon Belt tab completely until player actually has choices to make (or an unequipped weapon with a free slot)
  const hasLoadoutTab =
    gearOn &&
    (hasWeaponChoices || save.unlockedFighters.length > 1);
  const effectiveTab: PreviewTab = hasLoadoutTab ? activeTab : 'briefing';

  const armoryWeapons = useMemo(
    () =>
      save.armory
        .map(id => getArmoryWeapon(id, builds))
        .filter((w): w is NonNullable<typeof w> => Boolean(w)),
    [save.armory, builds]
  );

  const filteredArmoryMatches = useMemo(() => {
    if (selectedSynergies.length === 0) {
      return armoryWeapons.map(weapon => ({ weapon, baseMatches: true, matchingEvoIds: [] as string[] }));
    }
    return filterAndSortArmoryDetailed(
      {
        armory: save.armory,
        stars: save.stars,
        completedBounties: save.completedBounties,
        legacyWeaponTiers: save.legacyWeaponTiers,
        weaponTuning: save.weaponTuning,
        charms: save.charms,
        upgrades: save.upgrades,
        unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
      } as AdventureSave,
      {
        quick: 'all',
        synergyFilters: selectedSynergies,
        synergyMatchMode,
        query: '',
        sort: 'shelves',
      }
    );
  }, [
    armoryWeapons,
    save.armory,
    save.stars,
    save.completedBounties,
    save.legacyWeaponTiers,
    save.weaponTuning,
    save.charms,
    save.upgrades,
    save.unlockedWeaponEvolutions,
    selectedSynergies,
    synergyMatchMode,
  ]);

  const filteredCarouselWeapons = useMemo(
    () => filteredArmoryMatches.map(m => m.weapon),
    [filteredArmoryMatches]
  );

  const activeFilterAttrs = useMemo<ReadonlySet<SynergyAttrId> | undefined>(
    () => (selectedSynergies.length > 0 ? new Set(expandFilterGroups(selectedSynergies)) : undefined),
    [selectedSynergies]
  );

  const filterMatchByWeapon = useMemo(() => {
    const map = new Map<string, { baseMatches: boolean; matchingEvoIds: ReadonlySet<string> }>();
    if (selectedSynergies.length === 0) return map;
    for (const m of filteredArmoryMatches) {
      map.set(m.weapon.id, {
        baseMatches: m.baseMatches,
        matchingEvoIds: new Set(m.matchingEvoIds),
      });
    }
    return map;
  }, [filteredArmoryMatches, selectedSynergies.length]);

  const expandedTraitGroups = useMemo(
    () => SYNERGY_FILTER_GROUPS.filter(g => g.expandable && isSynergyGroupActive(selectedSynergies, g.id)),
    [selectedSynergies]
  );

  const handlePressSynergyTag = useCallback((attr: SynergyAttrId) => {
    setSelectedSynergies([attr]);
  }, []);
  const handleToggleSynergyGroup = useCallback((groupId: SynergyFilterGroupId) => {
    setSelectedSynergies(prev => toggleSynergyFilterGroup(prev, groupId));
  }, []);
  const handleSelectSynergyGroupAll = useCallback((groupId: SynergyFilterGroupId) => {
    setSelectedSynergies(prev => selectSynergyGroupAll(prev, groupId));
  }, []);
  const handleToggleSynergySubAttr = useCallback((attr: SynergyAttrId) => {
    setSelectedSynergies(prev => toggleSynergySubAttr(prev, attr));
  }, []);
  const handleClearSynergies = useCallback(() => {
    setSelectedSynergies([]);
  }, []);
  const handleToggleLockedTip = useCallback((desc: BeltSlotDescriptor) => {
    setLockedSlotTip(prev => (prev?.slotNumber === desc.slotNumber ? null : desc));
  }, []);
  const handleSelectBeltSlot = useCallback((weaponId: string, slotIndex: number) => {
    sfx('click');
    setLockedSlotTip(null);
    setFocusCharm(weaponId);
    setSelectedSlot(slotIndex);
  }, []);

  const understudyIdx = charms.indexOf(UNDERSTUDY_ID);
  const understudyTarget = useMemo(
    () => (understudyIdx > 0 ? getArmoryWeapon(charms[understudyIdx - 1], builds) ?? null : null),
    [understudyIdx, charms, builds]
  );

  const applySaveFallback = (nextSave: AdventureSave) => {
    if (onApplyLoadout) {
      onApplyLoadout(nextSave);
      return;
    }
    if (nextSave.selectedFighter !== save.selectedFighter) {
      onSelectFighter(nextSave.selectedFighter);
    }
    const desired = nextSave.charms;
    // Remove charms not in desired, then equip desired in order
    for (const oldId of charms) {
      if (!desired.includes(oldId)) onSelectCharm(oldId);
    }
    for (const newId of desired) {
      if (!charms.includes(newId)) onSelectCharm(newId);
    }
  };

  const handleReorder = useStableCallback((from: number, to: number) => {
    if (to < 0 || to >= charms.length || from === to) return;
    sfx('click');
    if (onReorderCharm) {
      onReorderCharm(from, to);
    } else if (onApplyLoadout) {
      onApplyLoadout(reorderCharmSlots(save, from, to));
    }
    setSelectedSlot(to);
  });

  const canDragReorder = charms.length > 1 && hasReorderCallback;
  const beltDrag = useDeclarativeBeltDrag({
    unlockedCount: charms.length,
    enabled: canDragReorder,
    onReorder: handleReorder,
  });

  const previewUnderstudyText = useMemo(
    () =>
      resolveUnderstudyDragPreview(
        charms,
        beltDrag.dragState,
        id => getArmoryWeapon(id, builds)?.name
      ),
    [charms, beltDrag.dragState, builds]
  );

  const handleToggleEquipFocused = useStableCallback((id: string) => {
    const isEq = charms.includes(id);
    if (!isEq && charmsFull) {
      sfx('back');
      return;
    }
    if (!isEq) {
      if (typeof band?.previewWeaponJoin === 'function') {
        band.previewWeaponJoin(id, builds[id]?.level ?? 1);
      } else if (typeof band?.audition === 'function') {
        band.audition(id);
      }
    } else if (isEq) {
      sfx('back');
    }
    onSelectCharm(id);
    if (isEq) {
      setSelectedSlot(null);
    }
  });

  const handleSwapIntoSlot = useStableCallback((slotIdx: number, newWeaponId: string) => {
    const oldId = charms[slotIdx];
    if (!oldId || oldId === newWeaponId || charms.includes(newWeaponId)) return;
    if (typeof band?.previewWeaponJoin === 'function') {
      band.previewWeaponJoin(newWeaponId, builds[newWeaponId]?.level ?? 1);
    } else if (typeof band?.audition === 'function') {
      band.audition(newWeaponId);
    }
    const nextCharms = [...charms];
    nextCharms[slotIdx] = newWeaponId;
    applySaveFallback({ ...save, charms: nextCharms });
    setFocusCharm(newWeaponId);
    setSelectedSlot(slotIdx);
  });

  const handleCarouselPress = useStableCallback((id: string) => {
    const now = Date.now();
    const isDoubleTap =
      lastCharmTapRef.current !== null &&
      lastCharmTapRef.current.id === id &&
      now - lastCharmTapRef.current.at <= DOUBLE_TAP_MS;

    setLockedSlotTip(null);
    setFocusCharm(id);
    const eqIdx = charms.indexOf(id);
    setSelectedSlot(eqIdx >= 0 ? eqIdx : null);

    if (isDoubleTap) {
      lastCharmTapRef.current = null;
      handleToggleEquipFocused(id);
    } else {
      lastCharmTapRef.current = { id, at: now };
      sfx('click');
    }
  });

  /** Single focused weapon for Weapon Belt's canonical WeaponExplainer (never stacks 6!) */
  const singleFocusedId = focusCharm ?? charms[0] ?? armoryWeapons[0]?.id ?? null;
  const singleFocusedWeapon = useMemo(
    () => (singleFocusedId ? getArmoryWeapon(singleFocusedId, builds) : undefined),
    [singleFocusedId, builds]
  );
  const focusedSlotIdx = singleFocusedWeapon ? charms.indexOf(singleFocusedWeapon.id) : -1;
  const focusedIsEquipped = focusedSlotIdx >= 0;
  const focusedEquippedEvoId = useMemo(
    () =>
      singleFocusedWeapon
        ? equippedEvolutionOf(
            {
              equippedEvolutions: save.equippedEvolutions,
              unlockedWeaponEvolutions: save.unlockedWeaponEvolutions,
            },
            singleFocusedWeapon.id
          )
        : null,
    [singleFocusedWeapon, save.equippedEvolutions, save.unlockedWeaponEvolutions]
  );
  const focusedUnlockedEvoIds = singleFocusedWeapon
    ? evoIdsByWeapon.get(singleFocusedWeapon.id) ?? EMPTY_STRINGS
    : EMPTY_STRINGS;
  const focusedBeltSynergyIds = useMemo(
    () => (singleFocusedWeapon ? beltSynergyAttrSetWithOrder(charms, singleFocusedWeapon.id) : new Set<SynergyAttrId>()),
    [charms, singleFocusedWeapon]
  );

  const isLoadoutTab = effectiveTab === 'loadout';

  const foeTaunt = level.foes[level.foes.length - 1].taunt;
  const useCompactScoresMedal = isLoadoutTab || isShortLandscape;
  const hasLeaderboardBtn = Boolean(!practice && mapAndCampOpen && onOpenLeaderboard);
  const headerRight = useMemo(
    () => (
      <>
        {hasLeaderboardBtn ? (
          <TouchableOpacity
            testID="preview-leaderboard-btn"
            onPress={() => {
              sfx('click');
              stableOpenLeaderboard(adventureLeaderboardScope(level.id), undefined, undefined, { lockScope: true });
            }}
            style={[
              useCompactScoresMedal ? st.scoresMedal : st.scoresPennant,
              isShortLandscape && st.scoresBtnCompact,
            ]}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={
              typeof localBestDpm === 'number' && localBestDpm > 0
                ? `View high scores for ${level.id}, your best ${localBestDpm.toLocaleString('en-US')} DPM`
                : `View high scores for ${level.id}`
            }
          >
            {useCompactScoresMedal ? (
              <View pointerEvents="none" style={st.nb3MedalWrap}>
                <Image
                  source={NB3_BATTLE_UI_ASSETS.briefingTrophyMedal}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={st.nb3FullImg}
                />
              </View>
            ) : (
              <View pointerEvents="none" style={st.nb3PennantWrap}>
                <Image
                  source={NB3_BATTLE_UI_ASSETS.briefingTrophyPennant}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={st.nb3FullImg}
                />
              </View>
            )}
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          testID="preview-close"
          onPress={stableClose}
          style={[st.close, isShortLandscape && st.closeCompact]}
          hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
          accessibilityRole="button"
          accessibilityLabel="Close battle preview"
        >
          <Image
            source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={st.nb3FullImg}
          />
        </TouchableOpacity>
      </>
    ),
    [hasLeaderboardBtn, isShortLandscape, level.id, localBestDpm, stableClose, stableOpenLeaderboard, useCompactScoresMedal]
  );

  const previewTabs = useMemo(
    () => [
      { id: 'briefing' as const, label: 'Briefing', craftIcon: 'book' as const, testID: 'preview-tab-briefing' },
      { id: 'loadout' as const, label: `Weapon Belt (${charms.length}/${slots})`, craftIcon: 'briefcase' as const, testID: 'preview-tab-loadout' },
    ],
    [charms.length, slots]
  );

  // Deduplication: when LessonCard explains the battle's signature threat, hazard, or Shading Surge,
  // suppress redundant copies below so the player reads each rule strictly once.
  const showsLessonCard = level.id !== '1-1' && !practice && !deferCharmLesson;
  const visibleFoePassives =
    level.id === '1-4'
      ? []
      : level.foes
          .map((f, i) => ({ key: i, fd: foeDisplay(f) }))
          .filter(({ fd }) => {
            if (!fd.ability) return false;
            if (showsLessonCard && mech.kind === 'threat') {
              if (level.foes.length === 1) return false;
              if (fd.name === foe.name || fd.name === mech.title) return false;
            }
            return true;
          });

  const rawHazards = level.rules.hazards;
  const visibleHazards = rawHazards
    ? {
        ...(rawHazards.timeBombs && !(showsLessonCard && level.introduces === 'time_bombs')
          ? { timeBombs: rawHazards.timeBombs }
          : {}),
        ...(rawHazards.snares && !(showsLessonCard && level.introduces === 'snares')
          ? { snares: rawHazards.snares }
          : {}),
      }
    : undefined;
  const hasVisibleHazards = Boolean(visibleHazards?.timeBombs || visibleHazards?.snares);
  const hazardsMergedIntoLesson = Boolean(
    rawHazards && (rawHazards.timeBombs || rawHazards.snares) && !hasVisibleHazards
  );
  const mergedHazardBadge = hazardsMergedIntoLesson
    ? rawHazards?.timeBombs
      ? `${rawHazards.timeBombs.seconds}s fuse · −1♥`
      : null
    : null;
  const suppressShadingSurgeNotice = showsLessonCard && level.introduces === 'attr_shading';
  const levelDimensionProfile = level.foes[0]?.dimensions ?? level.rules.dimensions ?? null;
  const hasPerWaveDimensions = level.foes.length > 1 && level.foes.some(f => Boolean(f.dimensions));
  const waveDimensionSummaries: WaveDimensionSummary[] | undefined = hasPerWaveDimensions
    ? level.foes
        .map(f => {
          const p = f.dimensions ?? level.rules.dimensions;
          return p ? { foeName: foeDisplay(f).name, profile: p } : null;
        })
        .filter((x): x is WaveDimensionSummary => Boolean(x))
    : undefined;

  // Veteran-aware Parry NEW badge: debuts cleanly on 1-6 (Timing) and 2-4 (Counter-Parry),
  // and immediately recognizes veteran saves so World 3–5 bosses never stick on NEW.
  const isParryNew = parrySpec
    ? parrySpec.counter.kind === 'any'
      ? !save.seenMechanics.includes('set_parry') &&
        !save.seenCoachMarks.includes('parry_first_windup') &&
        (save.plays['1-6'] ?? 0) === 0 &&
        (save.stars['1-6'] ?? 0) === 0 &&
        (level.id === '1-6' || totalEarnedStars < 18)
      : !save.seenMechanics.includes('counter_parry') &&
        !save.seenCoachMarks.includes('counter_parry_first') &&
        (save.plays['2-4'] ?? 0) === 0 &&
        (save.stars['2-4'] ?? 0) === 0 &&
        (level.id === '2-4' || totalEarnedStars < 45)
    : false;

  const floatCompactHeader = isLoadoutTab && !isShortLandscape;

  const headerEl = (
    <MemoBattleBriefingHeader
      biomeSky={biome.colors.sky}
      biomeInk={biome.colors.ink}
      eyebrow={`${level.id}${level.isBoss ? ' · BOSS' : ''}`}
      title={level.foes.length > 1 ? `vs ${level.foes.length} Waves` : formatVsFoe(foe.name, practice)}
      foe={foe}
      foeTone={level.isBoss ? 'boss' : level.branchOf && !practice ? 'elite' : practice ? 'practice' : 'normal'}
      foeMood={level.isBoss ? 'enraged' : practice ? 'idle' : 'menacing'}
      foeCue={foeCue}
      foeLightweight={isLoadoutTab}
      hpBadgeText={
        !practice && !accuracy
          ? `${totalHp.toLocaleString('en-US')} HP${coopBar && coopBar.hpMultiplier >= 2 ? ` (${coopBar.hpMultiplier}×)` : ''}`
          : null
      }
      subtitleTag={practice ? 'NO STARS · NO CLOCK · NO PRESSURE' : accuracy ? biome.name : null}
      subtitleStyle={practice ? 'practice' : 'muted'}
      taunt={isShortLandscape || isLoadoutTab ? null : foeTaunt}
      headerRight={headerRight}
      compact={isLoadoutTab}
      floating={floatCompactHeader}
      compactLandscape={isShortLandscape}
    />
  );

  const tabsEl = hasLoadoutTab ? (
    <MemoBattleBriefingTabs
      tabs={previewTabs}
      activeTab={effectiveTab}
      onSelectTab={setActiveTab}
      resetKey={`${level.id}-${initialTab}`}
      compactLandscape={isShortLandscape}
    />
  ) : null;

  const bodyAndFooterEl = (
      <View style={[st.sheetBodyCard, !hasLoadoutTab && st.sheetBodyCardSolo]}>
        <NineSlicePlate
          source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
          slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
          edgeWidth={NB3_BATTLE_UI_SLICES.briefingSheetCream.edgeWidth}
          style={st.sheetBodyNb3Plate}
        />
      <ScrollView
        ref={previewScrollRef}
        style={BATTLE_BRIEFING_STYLES.bodyScroll}
        contentContainerStyle={[
          BATTLE_BRIEFING_STYLES.body,
          isShortLandscape && BATTLE_BRIEFING_STYLES.bodyCompactLandscape,
        ]}
        bounces={false}
      >
        {/* ═══════════════════════ BRIEFING TAB ═══════════════════════ */}
        {effectiveTab === 'briefing' && (
          <>
            {coopBar && <AdventureCoopPreviewBar {...coopBar} />}
            {level.id === '5-5' && (
              <PaperSurface
                testID="finale-boss-selector"
                tone="cream"
                stitched
                elevation="sm"
                radius={14}
                style={st.finaleSelectorCard}
                contentStyle={st.finaleSelectorContent}
              >
                <View style={st.finaleSelectorHeader}>
                  <Text style={st.finaleSelectorEyebrow}>MOTHERSHIP THRONE-DECK · CHOOSE OVERLORD</Text>
                  <Text style={st.finaleSelectorCount}>
                    {(save.defeatedFinaleBosses ?? []).length}/3 CLEARED
                  </Text>
                </View>
                <View style={st.finaleBossRow}>
                  {ADVENTURE_FINALE_BOSS_SLUGS.map(slug => {
                    const prof = FINALE_BOSS_PROFILES[slug];
                    const selected = finaleBossSlug === slug;
                    const cleared = (save.defeatedFinaleBosses ?? []).includes(slug);
                    return (
                      <TouchableOpacity
                        key={slug}
                        testID={`finale-boss-option-${slug}`}
                        activeOpacity={0.86}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        accessibilityLabel={`Select Finale Overlord ${prof.alienName}: ${prof.archetype}`}
                        onPress={() => {
                          sfx('click');
                          setFinaleBossSlug(slug);
                        }}
                        style={[
                          st.finaleBossChip,
                          selected && [st.finaleBossChipSelected, { borderColor: prof.accentColor }],
                        ]}
                      >
                        <EnemyAvatar
                          enemy={{ name: prof.alienName, icon: prof.icon, tier: 4, alienSlug: prof.slug }}
                          size={38}
                          mood="enraged"
                          variant="closeup"
                          animate={false}
                          lightweight
                        />
                        <Text style={[st.finaleBossName, selected && st.finaleBossNameSelected]} numberOfLines={2}>
                          {prof.alienName}
                        </Text>
                        <Text style={st.finaleBossArchetype} numberOfLines={1}>
                          {cleared ? '★ CLEARED' : prof.archetype}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={st.finaleBossPrepHint}>
                  {FINALE_BOSS_PROFILES[finaleBossSlug].prepHint}
                </Text>
              </PaperSurface>
            )}
            {isShortLandscape && foeTaunt && (
              <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, { fontSize: scaleText(12.5, textScale) }]}>“{foeTaunt}”</Text>
              </View>
            )}
            {level.id === '1-1' ? (
              best === 0 ? (
                <CompanionBubble
                  testID="preview-coach"
                  character={fighter.name}
                  mood="victory"
                  text={`${companionVoice(fighter.name).hello} ${foe.name} has a Star. I’ll show you how to win it back!`}
                />
              ) : null
            ) : practice ? null : deferCharmLesson ? (
              level.id === '1-4' ? (
                <SpotlightTarget id="preview:lesson" enabled={!deferCharmLesson} scrollRef={previewScrollRef}>
                  <TornBanner tone="sky" tape="stripe" testID="preview-lesson" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                    <View style={st.geckoCalloutInner} testID="preview-gecko-callout">
                      <CraftIcon name="owl" size={44} sticker style={st.owlStickerWrap} />
                      <Text style={st.geckoCalloutText}>
                        Watch out! Flip-Blink flips 1 card face-down every 3 matches — make any match to flip it back!
                      </Text>
                    </View>
                  </TornBanner>
                </SpotlightTarget>
              ) : null
            ) : (
              <>
                <SpotlightTarget id="preview:lesson" scrollRef={previewScrollRef}>
                  <LessonCard
                    mech={mech}
                    isNew={isNew}
                    onMore={() => onShowMechanic(level.introduces)}
                    onOpenCamp={onOpenCamp}
                    mergedHazardBadge={mergedHazardBadge}
                    hazardsMergedTestID={hazardsMergedIntoLesson ? 'preview-hazards' : undefined}
                  />
                </SpotlightTarget>
                {level.id === '1-4' && (
                  <TornBanner tone="sky" tape="stripe" testID="preview-gecko-callout" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                    <CraftIcon name="owl" size={44} sticker style={st.owlStickerWrap} />
                    <Text style={st.geckoCalloutText}>
                      Watch out! Flip-Blink flips 1 card face-down every 3 matches — make any match to flip it back!
                    </Text>
                  </TornBanner>
                )}
              </>
            )}

            {trialFighter && save.unlockedFighters.includes(trialFighter.name) && save.selectedFighter !== trialFighter.name && (
              <View testID="preview-trial-fighter-nudge" style={st.trialNudge}>
                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                  <Text style={st.evoName}>Built for {trialFighter.name}</Text>
                  <Text style={st.evoHintSub}>This bonus battle showcases {trialFighter.name}’s two abilities.</Text>
                </View>
                <Btn small testID="preview-switch-trial-fighter" label={`Switch to ${trialFighter.name}`} onPress={() => onSelectFighter(trialFighter.name)} />
              </View>
            )}

            <BattleRulesStrip
              primaryIcon={practice ? 'lorc/stopwatch' : timed ? 'lorc/stopwatch' : 'lorc/archery-target'}
              primaryText={
                practice
                  ? 'No clock'
                  : accuracy
                    ? '5 Matches'
                    : timed
                      ? `${displayTimer}s`
                      : `${displayMoves} Matches`
              }
              heartsText={
                practice
                  ? 'Hearts refill automatically'
                  : displayHearts === 0
                    ? "Your Hearts: Can't lose"
                    : `Your Hearts: ${displayHearts} (refill each battle)`
              }
              attributes={effectiveAttributes}
            />

            {visibleFoePassives.map(({ key, fd }) => (
              <TornBanner key={key} tone="sky" tape="stripe" style={st.owlBannerTight} contentStyle={st.geckoCalloutContent}>
                <CraftIcon name="owl" size={44} sticker style={st.owlStickerWrap} />
                <Text style={st.foePassiveText}>
                  <Text style={st.foePassiveLabel}>
                    {level.foes.length > 1 ? `${fd.name}: ` : 'Foe Trick: '}
                  </Text>
                  {fd.ability}
                </Text>
              </TornBanner>
            ))}

            {parrySpec ? (
              <ParryPreviewCard spec={parrySpec} isNew={isParryNew} testID="preview-parry" />
            ) : null}

            {hasVisibleHazards && visibleHazards && <HazardNotices hazards={visibleHazards} />}
            {level.id !== '1-1' &&
              (levelDimensionProfile || (level.rules.shadingSurge && !suppressShadingSurgeNotice)) && (
                <DimensionLadderCard
                  profile={levelDimensionProfile}
                  waveProfiles={waveDimensionSummaries}
                  hasShadingSurge={Boolean(level.rules.shadingSurge)}
                  suppressSurgeBadge={suppressShadingSurgeNotice}
                  testID="preview-dimensions"
                  surgeTestID="preview-shading-surge"
                />
              )}

            {battleKeyUnclaimed && (
              <TornBanner tone="gold" testID="preview-key-stakes" contentStyle={st.keyStakesContent}>
                <CraftIcon name="key" tone="gold" size={32} sticker />
                <Text style={st.keyStakesText}>Win this battle to claim a Golden Key and free a new friend!</Text>
              </TornBanner>
            )}

            {practice && (
              <View style={st.practiceBox} testID="preview-practice">
                <Text style={st.practiceTitle}>Practice Arena — No pressure</Text>
                <Text style={st.abilityText}>
                  No clock, no losing, and nothing at stake. Try out your weapons and practice making matches as long as you like.
                </Text>
              </View>
            )}

            {/* Star goals: clear, scannable checklist with zero filler hints */}
            {!practice && <BattleGoalsHeader title="STAR GOALS" />}
            <View style={{ gap: 4 }}>
              {!practice && goals.map(g => {
                const done = best >= g.star;
                const unlocks = describeRewardUnlocks(g.reward, save);
                const showKeyPill = battleKeyUnclaimed && g.star === 1;
                const showBonusRow = save.coinsUnlocked || unlocks.length > 0 || showKeyPill;
                return (
                  <BattleGoalCard
                    key={g.star}
                    done={done}
                    leading={
                      <View
                        style={st.goalStarRow}
                        accessibilityLabel={`${g.star} ${g.star === 1 ? 'star' : 'stars'}`}
                      >
                        {Array.from({ length: g.star }, (_, idx) => (
                          <CraftIcon key={idx} name="star" size={18} />
                        ))}
                      </View>
                    }
                    text={g.text}
                    trailing={done ? <Text style={st.doneMark}>✓</Text> : undefined}
                    footer={
                      showBonusRow ? (
                        <>
                          {showKeyPill && (
                            <View style={st.keyRewardPill} testID="preview-key-reward-pill">
                              <CraftIcon name="key" tone="gold" size={16} />
                              <Text style={st.keyRewardPillText}>Golden Key (Free a Friend!)</Text>
                            </View>
                          )}
                          {save.coinsUnlocked && (
                            <View style={[st.coinChip, done && st.chipDone]}>
                              <CraftIcon name="coin" size={16} style={done ? st.craftIconDim : undefined} />
                              <Text style={[st.coinChipText, done && { color: TONE.spent }]}>{g.reward.coins}</Text>
                            </View>
                          )}
                          {unlocks.map((unlock, k) =>
                            done ? (
                              <View key={k} style={[st.unlockChip, st.chipDone]}>
                                <UnlockableAvatar display={unlock} size={20} fighterMood="idle" iconSize={16} iconColor={TONE.spent} interactive />
                                <Text style={[st.unlockText, { color: TONE.spent }]} numberOfLines={1}>{unlock.revealed}</Text>
                              </View>
                            ) : (
                              <View key={k} style={st.unlockChip}>
                                <MysteryQuestionBadge />
                                <Text style={st.unlockText}>{unlock.secret}</Text>
                              </View>
                            )
                          )}
                        </>
                      ) : undefined
                    }
                  />
                );
              })}
            </View>

            {/* Friendly Tailwind — warm, zero-shame relief after 2+ consecutive losses */}
            {tailwindOffered && (
              <View style={[st.reliefCard, tailwindOn && st.reliefCardOn]} testID="preview-tailwind-card">
                <View style={st.reliefHeader}>
                  <View style={st.reliefIcon}>
                    <Icon name="lorc/feather" size={18} color={INK} />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.reliefEyebrow}>FRIENDLY TAILWIND · {lossStreak} TRIES</Text>
                    <Text style={st.reliefTitle}>Take a gentle breeze to push past</Text>
                  </View>
                  <TouchableOpacity
                    testID="preview-tailwind-toggle"
                    onPress={handleToggleTailwind}
                    style={[st.tailwindPill, tailwindOn && st.tailwindPillOn]}
                    activeOpacity={0.85}
                    accessibilityRole="switch"
                    accessibilityState={{ checked: tailwindOn }}
                    accessibilityLabel={`Friendly Tailwind ${tailwindOn ? 'on' : 'off'}`}
                  >
                    <Text style={[st.tailwindPillText, tailwindOn && st.tailwindPillTextOn]}>
                      {tailwindOn ? 'ON' : 'OFF'}
                    </Text>
                  </TouchableOpacity>
                </View>
                <Text style={st.reliefDesc}>
                  +{FRIENDLY_TAILWIND.extraHearts} ♥ · +20% {timed ? 'clock' : 'matches'}
                  {parrySpec ? ' · 25% slower Parries' : ''}.{' '}
                  {TAILWIND_STAR_CAP === 1
                    ? 'Earns ★ to open the road ahead (★★ & ★★★ stay full strength).'
                    : 'Full stars eligible.'}
                </Text>
                {stuckNudgeActive && (
                  <Text style={st.reliefNudge} testID="preview-stuck-nudge">
                    Stuck nudge ready: 1 card softly glows after 25s quiet.
                  </Text>
                )}
              </View>
            )}

            {/* Starfall Cauldron — optional World 2+ upward coin wager */}
            {cauldronAvailable && !tailwindOn && (
              <SpotlightTarget id="preview:cauldron" scrollRef={previewScrollRef}>
              <View style={st.cauldronBox} testID="preview-cauldron">
                <View style={st.cauldronHead}>
                  <CraftIcon name="campfire" size={18} />
                  <Text style={st.cauldronTitle}>STARFALL CAULDRON</Text>
                  <Text style={st.cauldronPurse}>{save.coins}¢</Text>
                </View>
                <View style={st.wagerRow}>
                  {CAULDRON_WAGERS.map(w => {
                    const selected = activeWagerTier === w.tier;
                    const affordable = w.tier === 0 || canAffordCauldronWager(save, w.tier);
                    return (
                      <TouchableOpacity
                        key={w.tier}
                        testID={`preview-wager-${w.tier}`}
                        onPress={() => handleSelectWager(w.tier)}
                        disabled={!affordable}
                        style={[
                          st.wagerBtn,
                          selected && st.wagerBtnSel,
                          !affordable && st.wagerBtnDisabled,
                        ]}
                        activeOpacity={0.85}
                        accessibilityRole="button"
                        accessibilityState={{ selected, disabled: !affordable }}
                        accessibilityLabel={`${w.label}${w.stakeCoins > 0 ? ` (${w.stakeCoins} coins)` : ''}`}
                      >
                        <Text style={[st.wagerBtnTitle, selected && st.wagerBtnTitleSel]}>
                          {w.tier === 0 ? '0' : `+${w.tier}`} · {w.label.replace(' Wager', '')}
                        </Text>
                        <Text style={st.wagerBtnSub}>
                          {w.stakeCoins === 0 ? '1.0× coins' : affordable ? `${w.stakeCoins}¢ → ${w.coinMultiplier}×` : `Need ${w.stakeCoins}¢`}
                        </Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <Text style={st.cauldronSummary} testID="preview-wager-summary">{activeWager.summary}</Text>
              </View>
              </SpotlightTarget>
            )}

            {/* While player has <=3 weapons (no swap choices yet): calm static auto-equipped weapons strip */}
            {gearOn && save.armory.length > 0 && !hasLoadoutTab && (
              <View style={st.bringingCard} testID="preview-bringing">
                <Text style={st.bringingLabel}>YOUR WEAPONS (AUTO-EQUIPPED)</Text>
                <View style={st.bringing}>
                  {charms.map(id => {
                    const w = getArmoryWeapon(id, builds);
                    return w ? (
                      <View key={id} style={st.bringingItem}>
                        <StaticWeaponEmblem weapon={w} size={24} />
                        <Text style={st.bringingName} numberOfLines={1}>{w.name}</Text>
                      </View>
                    ) : null;
                  })}
                </View>
                <Text style={st.bringingHint}>Weapons trigger automatically when you match.</Text>
              </View>
            )}

            {/* Compact 1-row Weapon Belt summary card on Briefing (sits cleanly below the fold when Star Goals fill the sheet) */}
            {hasLoadoutTab && (
              <View style={st.belowFoldSummaryWrap}>
                <BattleLoadoutSummaryCard
                  fighter={fighter.name}
                  showPassives={showPassives}
                  onOpenLoadout={() => setActiveTab('loadout')}
                  slots={
                    save.armory.length > 0
                      ? beltSlots
                          .filter(desc => desc.unlocked)
                          .map(desc => {
                            const i = desc.index;
                            const id = charms[i];
                            const w = id ? getArmoryWeapon(id, builds) : undefined;
                            return {
                              key: i,
                              testID: `preview-slot-${i}`,
                              weapon: w,
                              onPress: w
                                ? () => {
                                    sfx('click');
                                    setFocusCharm(id);
                                    setSelectedSlot(i);
                                    setActiveTab('loadout');
                                  }
                                : () => setActiveTab('loadout'),
                            };
                          })
                      : []
                  }
                  synergies={beltSynergyLinks}
                  showEvolutionStatus={evolutionsOn && (beltSynergyLinks.length > 0 || armedWeaponEvos.length > 0)}
                  armedEvoCount={armedWeaponEvos.length}
                />
              </View>
            )}
          </>
        )}

        {/* ═══════════════════════ WEAPON BELT TAB ═══════════════════════ */}
        {effectiveTab === 'loadout' && gearOn && (
          <View style={{ gap: 6 }} testID="preview-loadout-pane">
            {save.unlockedFighters.length > 1 && (
              <LoadoutFighterStrip
                unlockedFighters={unlockedFightersList}
                selectedFighter={save.selectedFighter}
                recommendedSet={recommendedFighterSet}
                onSelectFighter={stableSelectFighter}
              />
            )}

            {showPassives && (
              <LoadoutPassivesCard
                levelId={level.id}
                fighterName={fighter.name}
              />
            )}

            {save.armory.length > 0 && (
              <>
                <LoadoutBeltSection
                  charms={charms}
                  slots={slots}
                  beltSlots={beltSlots}
                  builds={builds}
                  evolutionsOn={evolutionsOn}
                  equippedEvoByWeapon={equippedEvoByWeapon}
                  singleFocusedId={singleFocusedId}
                  selectedSlot={selectedSlot}
                  canDragReorder={canDragReorder}
                  beltDrag={beltDrag}
                  lockedSlotTip={lockedSlotTip}
                  workshopUnlocked={Boolean(save.workshopUnlocked)}
                  understudyIdx={understudyIdx}
                  understudyTargetName={understudyTarget?.name}
                  previewUnderstudyText={previewUnderstudyText}
                  onToggleLockedTip={handleToggleLockedTip}
                  onSelectBeltSlot={handleSelectBeltSlot}
                  onOpenWorkshop={hasOpenCamp ? stableOpenWorkshop : undefined}
                />

                <View style={st.carouselMetaRow}>
                  <Text style={st.carouselCount}>
                    {selectedSynergies.length > 0
                      ? `${filteredCarouselWeapons.length} of ${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} match`
                      : `${armoryWeapons.length} weapon${armoryWeapons.length === 1 ? '' : 's'} unlocked`}
                  </Text>
                  <Text style={st.carouselHint} numberOfLines={1}>Tap to view · 2× tap to equip</Text>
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
                    />
                  </View>
                )}

                {filteredCarouselWeapons.length === 0 ? (
                  <View style={st.emptyCarouselBox} testID="preview-synergy-empty">
                    <Text style={st.emptyCarouselText}>
                      No owned weapons match all selected Synergies yet.
                    </Text>
                    <TouchableOpacity
                      onPress={() => {
                        sfx('click');
                        setSelectedSynergies([]);
                      }}
                      style={st.synergyClearChip}
                    >
                      <Text style={st.synergyClearText}>Clear Filters</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <LoadoutArmoryCarousel
                    weapons={filteredCarouselWeapons}
                    equippedSet={equippedCharmSet}
                    singleFocusedId={singleFocusedId}
                    builds={builds}
                    evoIdsByWeapon={evoIdsByWeapon}
                    filterMatchByWeapon={filterMatchByWeapon}
                    evolutionsOn={evolutionsOn}
                    onPressWeapon={handleCarouselPress}
                  />
                )}

                {/* Single focused weapon Action Bar + canonical WeaponExplainer */}
                {singleFocusedWeapon && (
                  <LoadoutFocusedWeaponSection
                    weapon={singleFocusedWeapon}
                    charms={charms}
                    slots={slots}
                    builds={builds}
                    focusedSlotIdx={focusedSlotIdx}
                    focusedIsEquipped={focusedIsEquipped}
                    evolutionsOn={evolutionsOn}
                    equippedEvolutionId={focusedEquippedEvoId}
                    unlockedEvolutionIds={focusedUnlockedEvoIds}
                    beltSynergyIds={focusedBeltSynergyIds}
                    mirroredWeapon={singleFocusedWeapon.id === UNDERSTUDY_ID && focusedIsEquipped ? understudyTarget ?? undefined : undefined}
                    highlightBaseMatch={Boolean(filterMatchByWeapon.get(singleFocusedWeapon.id)?.baseMatches)}
                    highlightedEvolutionIds={filterMatchByWeapon.get(singleFocusedWeapon.id)?.matchingEvoIds}
                    activeFilterAttrs={activeFilterAttrs}
                    evolutionLabTier={evolutionLabTier}
                    saveContext={explainerSaveContext}
                    reduced={reduced}
                    onToggleEquip={handleToggleEquipFocused}
                    onSwapIntoSlot={handleSwapIntoSlot}
                    onReorderSlot={hasReorderCallback ? handleReorder : undefined}
                    onPressSynergyTag={save.armory.length >= 6 ? handlePressSynergyTag : undefined}
                    onSelectEvolution={handleSelectEvolution}
                    onJumpToBounty={hasJumpToBounty ? stableJumpToBounty : undefined}
                  />
                )}
              </>
            )}

            {/* Belt Synergy & Equipped Per-Weapon Evolutions summary strip */}
            <LoadoutEvolutionsSection
              beltSynergyLinks={beltSynergyLinks}
              evolutionsOn={evolutionsOn}
              hasUnlockedEvos={(save.unlockedWeaponEvolutions?.length ?? 0) > 0}
              armedWeaponEvos={armedWeaponEvos}
              evolutionLabTier={evolutionLabTier}
              colorblind={colorblind}
              textScale={textScale}
              onFocusWeapon={setFocusCharm}
            />
          </View>
        )}
      </ScrollView>

      <BattleBriefingFooter compactLandscape={isShortLandscape}>
        {effectiveLock ? (
          <View style={[st.locked, { flex: 1 }]}>
            <CraftIcon name="lock" size={18} />
            <Text style={st.lockedText}>
              {effectiveLock.kind === 'previous'
                ? 'Earn a Star on the previous battle to unlock.'
                : effectiveLock.kind === 'branch'
                  ? `${isFighterTrial(level) ? 'Bonus battle' : 'Secret path'}. Earn ${'★'.repeat(effectiveLock.need)} on ${formatBattleShort(effectiveLock.parentId)} to open it.`
                  : `Need ${effectiveLock.need} ★ total to enter ${biome.name} (you have ${effectiveLock.have}).`}
            </Text>
          </View>
        ) : coopBar && !coopBar.isHost ? (
          <StitchedButton
            testID="preview-play"
            size={isShortLandscape ? 'sm' : 'md'}
            variant={
              coopBar.spectatingFight
                ? 'cream'
                : coopBar.localPlayer && (coopBar.isPreviewPhase ? coopBar.localPlayer.phaseReady : coopBar.localPlayer.ready)
                  ? 'cream'
                  : 'gold'
            }
            fullWidth
            disabled={coopBar.spectatingFight}
            icon={
              coopBar.spectatingFight
                ? 'lorc/eyeball'
                : coopBar.localPlayer && (coopBar.isPreviewPhase ? coopBar.localPlayer.phaseReady : coopBar.localPlayer.ready)
                  ? 'lorc/checked-shield'
                  : 'lorc/crossed-swords'
            }
            label={
              coopBar.spectatingFight
                ? 'Watching Active Party Fight…'
                : coopBar.localPlayer && (coopBar.isPreviewPhase ? coopBar.localPlayer.phaseReady : coopBar.localPlayer.ready)
                  ? 'Ready ✓ · Waiting for Host…'
                  : 'Ready for Party Fight!'
            }
            onPress={() => {
              sfx('click');
              coopBar.onToggleReady();
            }}
          />
        ) : (
          <>
            {onTestLoadout && !practice && (
              <StitchedButton
                testID="preview-test-loadout"
                size={isShortLandscape ? 'sm' : 'md'}
                variant="cream"
                label="Practice"
                craftIcon="target"
                onPress={onTestLoadout}
                fullWidth
                style={{ flex: 1 }}
              />
            )}
            <SpotlightTarget id="preview:play-btn" style={{ flex: 2.3 }}>
              {!isLoadoutTab && !onTestLoadout && !isShortLandscape ? (
                <View style={[st.fightCtaWrap, st.fightCtaBriefingWrap]}>
                  <BriefingFightPlaque
                    testID="preview-play"
                    iconName={practice ? 'target' : 'swords'}
                    label={
                      coopBar && coopBar.partySize >= 2
                        ? 'PARTY FIGHT!'
                        : practice
                          ? 'Practice'
                          : best > 0
                            ? 'Play again'
                            : 'FIGHT!'
                    }
                    onPress={() => {
                      spotlight?.notifyTargetActivated('preview:play-btn');
                      onPlay(level);
                    }}
                  />
                </View>
              ) : (
                <View style={st.fightCtaWrap}>
                  <View style={st.fightCtaBtnWrap}>
                    <StapledFightButton
                      testID="preview-play"
                      compact={isShortLandscape}
                      iconName={practice ? 'target' : 'swords'}
                      label={
                        coopBar && coopBar.partySize >= 2
                          ? 'PARTY FIGHT!'
                          : practice
                            ? 'Practice'
                            : best > 0
                              ? 'Play again'
                              : 'FIGHT!'
                      }
                      onPress={() => {
                        spotlight?.notifyTargetActivated('preview:play-btn');
                        onPlay(level);
                      }}
                    />
                  </View>
                </View>
              )}
            </SpotlightTarget>
          </>
        )}
      </BattleBriefingFooter>
      </View>
  );

  if (floatCompactHeader) {
    return (
      <View style={st.floatingLoadoutWrap}>
        {headerEl}
        <View style={st.clipboardNb3Shell}>
          <NineSlicePlate
            source={NB3_BATTLE_UI_ASSETS.briefingClipboardShell}
            slice={NB3_BATTLE_UI_SLICES.briefingClipboardShell.slice}
            edgeWidth={NB3_BATTLE_UI_SLICES.briefingClipboardShell.edgeWidth}
            style={st.clipboardNb3Plate}
          />
          <View
            style={[
              st.clipboardInner,
              winH > 0 ? { maxHeight: Math.max(300, Math.round(winH * 0.775) - 16) } : null,
            ]}
          >
            {tabsEl}
            {bodyAndFooterEl}
          </View>
        </View>
      </View>
    );
  }

  return (
    <View style={st.clipboardNb3Shell}>
      <NineSlicePlate
        source={NB3_BATTLE_UI_ASSETS.briefingClipboardShell}
        slice={NB3_BATTLE_UI_SLICES.briefingClipboardShell.slice}
        edgeWidth={NB3_BATTLE_UI_SLICES.briefingClipboardShell.edgeWidth}
        style={st.clipboardNb3Plate}
      />
      <View
        style={[
          st.clipboardInner,
          winH > 0
            ? { maxHeight: Math.max(320, Math.round(winH * (isShortLandscape ? 0.9 : 0.875)) - 16) }
            : null,
        ]}
      >
        {headerEl}
        {tabsEl}
        {bodyAndFooterEl}
      </View>
    </View>
  );
};

/** Crisp circular warm-taupe `?` badge for dark sepia mystery reward pills (`02-level-briefing`). */
const MysteryQuestionBadge: React.FC = () =>
  HAS_SVG_PATH && isSvgEl(Circle) ? (
    <View pointerEvents="none" style={st.mysteryBadgeWrap}>
      <Svg width={17} height={17} viewBox="0 0 18 18">
        <Circle cx={9} cy={9} r={8} fill="#6E5A49" stroke="#8C7561" strokeWidth={1} />
        <Path
          d="M 6.9 7.1 C 6.9 5.7 7.8 4.9 9.1 4.9 C 10.4 4.9 11.3 5.6 11.3 6.7 C 11.3 7.6 10.7 8.1 9.9 8.6 C 9.3 9 9.05 9.35 9.05 10.1"
          fill="none"
          stroke="#FAF5E8"
          strokeWidth={1.75}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <Circle cx={9.05} cy={12.65} r={1.05} fill="#FAF5E8" />
      </Svg>
    </View>
  ) : (
    <View pointerEvents="none" style={st.mysteryBadgeFallback}>
      <Text style={st.mysteryBadgeFallbackText}>?</Text>
    </View>
  );

/** Sculpted double-bevel chamfered hexagonal sunlit Sunny Yellow plaque with NB3 sparkles (`02-level-briefing`). */
const BriefingFightPlaque: React.FC<{
  testID?: string;
  iconName: 'swords' | 'target';
  label: string;
  onPress: () => void;
}> = ({ testID, iconName, label, onPress }) => (
  <TactileSpringPressable
    testID={testID}
    onPress={onPress}
    pressScale={BTN_PRESS.scale}
    pressTranslateY={BTN_PRESS.translateY}
    hitSlop={{ top: 4, bottom: 4, left: 6, right: 6 }}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={st.briefingPlaqueBtn}
  >
    <NineSlicePlate
      source={NB3_BATTLE_UI_ASSETS.briefingFightPlaque}
      slice={NB3_BATTLE_UI_SLICES.briefingFightPlaque.slice}
      edgeWidth={NB3_BATTLE_UI_SLICES.briefingFightPlaque.edgeWidth}
      style={st.briefingPlaquePlate}
    />
    <View style={st.briefingPlaqueRow}>
      {iconName === 'swords' ? (
        <View style={st.fightSwordsIconWrap}>
          <Image
            source={NB3_ASSETS.homeIconSwords}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={st.nb3FullImg}
          />
        </View>
      ) : (
        <CraftIcon name={iconName} size={23} />
      )}
      <Text numberOfLines={1} style={st.fightCtaLabel}>
        {label}
      </Text>
    </View>
  </TactileSpringPressable>
);

/** Wide beveled sunlit gold paper ribbon pinned with metallic silver staples on kraft backing (`03-weapon-belt`). */
const StapledFightButton: React.FC<{
  testID?: string;
  compact?: boolean;
  iconName: 'swords' | 'target';
  label: string;
  onPress: () => void;
}> = ({ testID, compact = false, iconName, label, onPress }) => (
  <TactileSpringPressable
    testID={testID}
    onPress={onPress}
    pressScale={BTN_PRESS.scale}
    pressTranslateY={BTN_PRESS.translateY}
    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
    accessibilityRole="button"
    accessibilityLabel={label}
    style={[st.stapledFightBtn, compact && st.stapledFightBtnCompact]}
  >
    <NineSlicePlate
      source={NB3_BATTLE_UI_ASSETS.briefingFightStapled}
      slice={NB3_BATTLE_UI_SLICES.briefingFightStapled.slice}
      edgeWidth={NB3_BATTLE_UI_SLICES.briefingFightStapled.edgeWidth}
      style={st.stapledFightPlate}
    />
    <View style={st.briefingPlaqueRow}>
      {iconName === 'swords' ? (
        <View style={compact ? st.fightSwordsIconWrapCompact : st.fightSwordsIconWrap}>
          <Image
            source={NB3_ASSETS.homeIconSwords}
            resizeMode="contain"
            accessibilityIgnoresInvertColors
            style={st.nb3FullImg}
          />
        </View>
      ) : (
        <CraftIcon name={iconName} size={compact ? 18 : 22} />
      )}
      <Text numberOfLines={1} style={[st.fightCtaLabel, compact && st.fightCtaLabelCompact]}>
        {label}
      </Text>
    </View>
  </TactileSpringPressable>
);

const WHITE_FILL_ICONS = new Set<string>([
  'darkzaitzev/chameleon-glyph',
  'sparker/bear-face',
]);

const LessonIconGlyph: React.FC<{ name: MechanicDef['icon']; size: number; color?: string }> = ({
  name,
  size,
  color = '#1C1917',
}) => {
  if (WHITE_FILL_ICONS.has(name)) {
    return (
      <View
        style={{
          width: size + 4,
          height: size + 4,
          borderRadius: 4,
          backgroundColor: INK,
          alignItems: 'center',
          justifyContent: 'center',
          flexShrink: 0,
        }}
      >
        <Icon name={name} size={size} color={COLORS.canvasWhite} noShadow />
      </View>
    );
  }
  return <PassiveCraftIcon icon={name} size={size} color={color} />;
};

const quietLessonSummary = (mech: MechanicDef, mergedHazardBadge?: string | null): string => {
  if (mergedHazardBadge) return `${mergedHazardBadge} · ${mech.tagline}`;
  if (mech.demo?.type === 'icons' && mech.demo.items.length > 0) {
    return mech.demo.items.map(it => it.label).join(' · ');
  }
  return mech.tagline;
};

const LessonCard: React.FC<{
  mech: MechanicDef;
  isNew: boolean;
  onMore: () => void;
  onOpenCamp?: Props['onOpenCamp'];
  mergedHazardBadge?: string | null;
  hazardsMergedTestID?: string;
}> = ({ mech, isNew, onMore, onOpenCamp, mergedHazardBadge, hazardsMergedTestID }) => {
  const iconDemoItems = mech.demo?.type === 'icons' ? mech.demo.items : null;
  const isSetDemo = mech.demo?.type === 'set';

  // Returning player: whisper-quiet flat strip (zero border, zero alert chrome)
  if (!isNew) {
    const reminder = quietLessonSummary(mech, mergedHazardBadge);
    return (
      <View testID="preview-lesson" style={st.lessonQuiet}>
        <View style={st.lessonQuietRow}>
          <LessonIconGlyph name={mech.icon} size={14} color="#1C1917" />
          <View style={st.lessonQuietBody} testID={hazardsMergedTestID}>
            <Text style={st.lessonQuietText}>
              <Text style={st.lessonQuietTitle}>{mech.title}</Text>
              {reminder ? ` — ${reminder}` : ''}
            </Text>
          </View>
          <TouchableOpacity
            testID="preview-lesson-more"
            onPress={onMore}
            activeOpacity={0.75}
            hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel={`Read full guide for ${mech.title}`}
            style={st.lessonQuietMoreBtn}
          >
            <Text style={st.lessonMore}>Guide ›</Text>
          </TouchableOpacity>
        </View>
        {mech.camp && onOpenCamp && (
          <View style={st.lessonFooter}>
            <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
          </View>
        )}
      </View>
    );
  }

  // First encounter: warm storybook spotlight with visual icon chips or inviting "See example ›"
  const showVisualChipsOnly = Boolean(iconDemoItems && iconDemoItems.length >= 2);
  const moreLabel = isSetDemo ? 'See example ›' : 'How it works ›';

  return (
    <View testID="preview-lesson" style={st.lessonNb3Host}>
      <NineSlicePlate
        source={NB3_BATTLE_UI_ASSETS.briefingGoalCard}
        slice={NB3_BATTLE_UI_SLICES.briefingGoalCard.slice}
        edgeWidth={NB3_BATTLE_UI_SLICES.briefingGoalCard.edgeWidth}
        style={st.lessonNb3Plate}
      />
      <View style={st.lessonSpotlight}>
        <View
          accessibilityLabel={`New mechanic: ${mech.title}. ${mech.tagline}`}
          style={{ gap: 5 }}
        >
          <View style={st.lessonTopRow}>
            <View style={st.lessonTitleWrap}>
              <View testID="preview-lesson-new-tag" style={st.lessonNewPill}>
                <Text style={st.lessonNewPillText}>NEW</Text>
              </View>
              <Text style={st.lessonTitle}>{mech.title}</Text>
            </View>
            <TouchableOpacity
              testID="preview-lesson-more"
              onPress={onMore}
              activeOpacity={0.75}
              hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Read full guide for ${mech.title}`}
              style={st.lessonMoreChip}
            >
              <Text style={st.lessonMore}>{moreLabel}</Text>
            </TouchableOpacity>
          </View>

          {showVisualChipsOnly && iconDemoItems ? (
            <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
              {iconDemoItems.map((it, idx) => (
                <View key={idx} style={st.lessonChip}>
                  <LessonIconGlyph name={it.icon} size={13} color={it.color ?? PAPER.ink} />
                  <Text style={st.lessonChipText} numberOfLines={1}>{it.label}</Text>
                </View>
              ))}
            </View>
          ) : (
            <View style={st.lessonBodyStack}>
              <Text style={st.lessonText}>{mech.tagline}</Text>
              {iconDemoItems && iconDemoItems.length === 1 && (
                <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
                  <View style={st.lessonChip}>
                    <LessonIconGlyph name={iconDemoItems[0].icon} size={12} color={iconDemoItems[0].color ?? PAPER.ink} />
                    <Text style={st.lessonChipText}>{iconDemoItems[0].label}</Text>
                  </View>
                </View>
              )}
              {mergedHazardBadge && (
                <View style={st.lessonChipRow} testID={hazardsMergedTestID}>
                  <View style={st.lessonHazardChip}>
                    <Icon name={mech.icon} size={12} color="#92400E" noShadow />
                    <Text style={st.lessonHazardChipText}>{mergedHazardBadge}</Text>
                  </View>
                </View>
              )}
            </View>
          )}

          {mech.camp && onOpenCamp && (
            <View style={st.lessonFooter}>
              <Btn testID="preview-lesson-camp" small variant="secondary" icon="lorc/campfire" label={mech.camp.label} onPress={() => onOpenCamp(mech.camp!.tab)} />
            </View>
          )}
        </View>
      </View>
    </View>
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
  clipboardNb3Shell: {
    position: 'relative',
    width: '100%',
    padding: 10,
    overflow: 'visible',
  },
  clipboardNb3Plate: {
    top: -6,
    left: -6,
    right: -6,
    bottom: -8,
    zIndex: 0,
  },
  clipboardInner: { position: 'relative', zIndex: 2, flexShrink: 1, minHeight: 0 },
  sheetBodyCard: {
    position: 'relative',
    flexShrink: 1,
    minHeight: 0,
    backgroundColor: '#FAF3E4',
    borderRadius: 12,
    overflow: 'hidden',
    zIndex: 6,
  },
  sheetBodyNb3Plate: {
    top: -2,
    left: -2,
    right: -2,
    bottom: -3,
    zIndex: 0,
  },
  sheetBodyCardSolo: {
    marginTop: 4,
  },
  scoresPennant: {
    position: 'relative',
    width: 46,
    height: 58,
    marginTop: -17,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 10,
  },
  nb3PennantWrap: {
    width: 46,
    height: 58,
  },
  scoresMedal: {
    position: 'relative',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nb3MedalWrap: {
    width: 44,
    height: 44,
  },
  scoresBtnCompact: { width: 34, height: 34 },
  close: {
    position: 'relative',
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeCompact: { width: 30, height: 30 },
  foePassiveText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12.5, lineHeight: 17, fontWeight: '700', color: PAPER.ink },
  foePassiveLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.crimsonDark },
  abilitiesWrap: { gap: 6 },
  abilitiesSummaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderColor: '#D6C4A8',
    paddingHorizontal: 10,
    paddingVertical: 7,
    minHeight: 36,
  },
  abilitiesSummaryLeft: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 6 },
  abilitiesSummaryText: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '700', lineHeight: 16, color: PAPER.ink },
  abilitiesSummaryCaret: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal, flexShrink: 0 },
  keyStakesContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  keyStakesText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  keyRewardPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5DA7C',
    borderRadius: 999,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  keyRewardPillText: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  owlBannerTight: { marginTop: 4 },
  owlStickerWrap: {
    marginVertical: -4,
    flexShrink: 0,
  },
  geckoCalloutContent: { paddingVertical: 2, paddingHorizontal: 10, gap: 9 },
  geckoCalloutInner: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9 },
  geckoCalloutText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.ink, lineHeight: 16 },
  belowFoldSummaryWrap: { marginTop: 24 },
  goalStarRow: { flexDirection: 'row', alignItems: 'center', gap: 1.5, flexShrink: 0 },
  craftIconDim: { opacity: 0.48 },
  practiceBox: {
    gap: 4,
    backgroundColor: '#FBF0CC',
    borderRadius: 10,
    padding: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
  },
  practiceTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 14, color: PAPER.ink },
  bringingCard: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 10,
    gap: 6,
  },
  bringingHint: { fontSize: 12, fontWeight: '700', color: PAPER.inkMuted },
  beltHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  slotEquippedBase: {
    borderColor: 'transparent',
    borderWidth: 0,
    backgroundColor: 'transparent',
  },
  slotNb3Plate: {
    top: -2,
    left: -2,
    right: -2,
    bottom: -3,
    zIndex: 0,
  },
  slotSelected: {
    borderColor: '#2D8652',
    borderBottomColor: '#226940',
    borderStyle: 'solid',
    borderWidth: 2.5,
    borderBottomWidth: 3,
    backgroundColor: '#E5F4E8',
  },
  carouselMetaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' },
  carouselCount: {
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    overflow: 'hidden',
    fontVariant: ['tabular-nums'],
  },
  carouselHint: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, flexShrink: 1 },
  synergyFilterWrap: { gap: 6 },
  synergyClearChip: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.crimsonDark,
    backgroundColor: PAPER.roseBanner,
  },
  synergyClearText: { fontSize: 11, fontWeight: '900', color: PAPER.crimsonDark },
  emptyCarouselBox: {
    alignItems: 'center',
    gap: 6,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#CBB89A',
    padding: 12,
  },
  emptyCarouselText: { fontSize: 12, fontWeight: '700', color: PAPER.ink, textAlign: 'center' },
  evoMatchCarouselTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
    backgroundColor: PAPER.teal,
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    maxWidth: '100%',
  },
  evoMatchCarouselText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  lessonNb3Host: {
    position: 'relative',
    overflow: 'visible',
  },
  lessonNb3Plate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -4,
    zIndex: 0,
  },
  lessonSpotlight: {
    position: 'relative',
    zIndex: 2,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  lessonTopRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  lessonTitleWrap: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    gap: 6,
  },
  lessonNewPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  lessonNewPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  lessonTitle: { flex: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  lessonMoreChip: {
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    flexShrink: 0,
  },
  lessonMore: { fontSize: 12, fontWeight: '800', color: PAPER.teal },
  lessonBodyStack: { gap: 5 },
  lessonText: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: PAPER.inkMuted },
  lessonChipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  lessonChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 7,
    borderWidth: 1,
    borderBottomWidth: 1.75,
    borderColor: '#D4BE9C',
    paddingHorizontal: 6.5,
    paddingVertical: 3,
  },
  lessonChipText: { flexShrink: 1, fontSize: 11, fontWeight: '800', letterSpacing: -0.2, color: PAPER.ink },
  lessonHazardChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#FDE8B0',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldDark,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  lessonHazardChipText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#7C4B08', fontVariant: ['tabular-nums'] },
  lessonQuiet: {
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#DFD2BC',
    backgroundColor: PAPER.creamDeep,
    minHeight: 34,
    justifyContent: 'center',
  },
  lessonQuietRow: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  lessonQuietBody: { flex: 1, minWidth: 0 },
  lessonQuietTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  lessonQuietText: { flexShrink: 1, fontSize: 12, lineHeight: 16, fontWeight: '600', color: PAPER.inkMuted },
  lessonQuietMoreBtn: { paddingVertical: 2, paddingLeft: 4, flexShrink: 0 },
  lessonFooter: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  bringing: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  bringingLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.4, fontSize: 11, color: PAPER.inkMuted },
  bringingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 0,
    maxWidth: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#CEBC9E',
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 2.5,
    ...PAPER_SHADOW.sm,
  },
  bringingName: { flexShrink: 1, fontSize: 12, fontWeight: '800', color: PAPER.ink },
  abilityText: { flex: 1, color: PAPER.ink, fontSize: 13 },
  doneMark: { color: PAPER.teal, fontWeight: '900', fontSize: 16 },
  coinChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5E7C4',
    borderRadius: 999,
    borderWidth: 1.25,
    borderColor: '#D6B668',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  coinChipText: { fontWeight: '900', color: PAPER.ink, fontSize: 11.5, fontVariant: ['tabular-nums'] },
  unlockChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
    backgroundColor: '#433326',
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#67503E',
    paddingLeft: 4,
    paddingRight: 9,
    paddingVertical: 2.5,
    maxWidth: '100%',
  },
  mysteryBadgeWrap: {
    width: 17,
    height: 17,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mysteryBadgeFallback: {
    width: 17,
    height: 17,
    borderRadius: 8.5,
    backgroundColor: '#6E5A49',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  mysteryBadgeFallbackText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#FAF5E8',
    lineHeight: 13,
  },
  unlockText: { flexShrink: 1, fontWeight: '800', color: '#FAF5E8', fontSize: 11 },
  chipDone: { backgroundColor: '#E7DEC9', borderColor: '#C5B59B', paddingLeft: 8 },
  section: { fontFamily: DISPLAY_FONT, fontWeight: '900', letterSpacing: 1.2, fontSize: 12, color: PAPER.ink, marginTop: 4 },
  sectionHint: { fontWeight: '700', letterSpacing: 0, fontSize: 11.5, color: PAPER.inkMuted },
  fighter: {
    width: 104,
    alignItems: 'center',
    paddingHorizontal: 5,
    paddingVertical: 7,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D4C3A8',
    backgroundColor: PAPER.cream,
    gap: 2,
    ...PAPER_SHADOW.sm,
  },
  fighterSel: {
    borderColor: PAPER.goldEdge,
    borderWidth: 2,
    backgroundColor: '#FFF3C7',
    borderBottomWidth: 3.5,
  },
  fighterName: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.ink },
  rec: {
    position: 'absolute',
    top: -6,
    right: -4,
    backgroundColor: PAPER.teal,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderWidth: 1,
    borderColor: PAPER.tealDark,
  },
  recText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  staticWeaponWrap: { position: 'relative', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  charm: {
    width: 96,
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 9,
    paddingBottom: 9,
    borderRadius: 12,
    backgroundColor: 'transparent',
    gap: 3.5,
    position: 'relative',
    overflow: 'visible',
  },
  charmNb3Plate: {
    top: -3,
    left: -3,
    right: -3,
    bottom: -4,
    zIndex: 0,
  },
  charmEquipped: {
    backgroundColor: 'transparent',
  },
  charmViewing: {
    backgroundColor: 'transparent',
  },
  viewingMarkerHidden: {
    position: 'absolute',
    top: 0,
    left: 0,
    width: 1,
    height: 1,
  },
  viewingEmeraldBar: {
    position: 'absolute',
    bottom: 6,
    left: 20,
    right: 20,
    height: 3,
    borderRadius: 2,
    backgroundColor: '#2E854E',
    zIndex: 2,
  },
  equippedBadge: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 3,
  },
  focusedWeaponShell: {
    gap: 6,
    backgroundColor: PAPER.kraftTray,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: '#D5C09E',
    padding: 6,
  },
  trialNudge: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    padding: 10,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.goldEdge,
    backgroundColor: PAPER.goldLight,
  },
  evoBoxWrap: {
    position: 'relative',
    paddingTop: 10,
  },
  evoRibbonHeader: {
    position: 'absolute',
    top: 0,
    left: 4,
    zIndex: 5,
    flexDirection: 'row',
    alignItems: 'center',
    transform: [{ rotate: '-1.2deg' }],
  },
  evoRibbonText: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
  },
  evoBox: {
    gap: 5,
    paddingHorizontal: 10,
    paddingTop: 15,
    paddingBottom: 8,
  },
  evoName: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  passiveIcons: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  slotRow: { flexDirection: 'row', gap: 6, flexWrap: 'wrap' },
  slot: {
    width: 48,
    height: 48,
    borderRadius: 11,
    borderWidth: 1.75,
    borderStyle: 'dashed',
    borderColor: PAPER.kraftDark,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.kraftLight,
    position: 'relative',
    overflow: 'visible',
  },
  slotLockedGhost: { backgroundColor: PAPER.creamDeep, borderColor: '#BFA98A', gap: 1 },
  slotLockedGhostActive: { borderColor: PAPER.goldDark, backgroundColor: '#FFF7DD' },
  slotLockedLabel: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft, letterSpacing: 0.2 },
  slotEvoDot: {
    position: 'absolute',
    top: -4,
    right: -4,
    width: 15,
    height: 15,
    borderRadius: 8,
    backgroundColor: PAPER.lavenderBanner,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  evoPips: { flexDirection: 'row', alignItems: 'center', gap: 2.5 },
  evoPipDot: { width: 5.5, height: 5.5, borderRadius: 3, backgroundColor: '#DDD0BA', borderWidth: 1, borderColor: '#B5A184' },
  evoPipDotOn: { backgroundColor: '#7C3AED', borderColor: '#5B21B6' },
  armedEvoStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  slotEmpty: { color: PAPER.kraftRim, fontWeight: '900', fontSize: 18 },
  evoHintTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink },
  evoHintSub: { fontSize: 11, color: PAPER.inkMuted },
  reliefCard: {
    gap: 6,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.teal,
    backgroundColor: '#E9F5F1',
  },
  reliefCardOn: { backgroundColor: '#D6EFE7', borderStyle: 'solid', borderBottomWidth: 3 },
  reliefHeader: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  reliefIcon: {
    width: 32,
    height: 32,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  reliefEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.7, color: PAPER.teal },
  reliefTitle: { fontFamily: DISPLAY_FONT, fontSize: 13.5, fontWeight: '900', color: PAPER.ink },
  reliefDesc: { fontSize: 12, lineHeight: 17, color: PAPER.ink },
  reliefNudge: { fontSize: 11, fontWeight: '800', color: PAPER.teal },
  tailwindPill: {
    minWidth: 58,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 999,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tailwindPillOn: { backgroundColor: PAPER.teal, borderColor: PAPER.tealDark },
  tailwindPillText: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.7 },
  tailwindPillTextOn: { color: COLORS.canvasWhite },
  cauldronBox: {
    gap: 8,
    padding: 11,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: PAPER.goldEdge,
    backgroundColor: '#FCF3D6',
  },
  cauldronHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  cauldronTitle: { flex: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', letterSpacing: 1.2, color: PAPER.ink },
  cauldronPurse: { fontSize: 12, fontWeight: '900', color: '#8A5A0A', fontVariant: ['tabular-nums'] },
  wagerRow: { flexDirection: 'row', gap: 6 },
  wagerBtn: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 6,
    paddingVertical: 6,
    borderRadius: 10,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#CEBC9E',
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  wagerBtnSel: { borderColor: PAPER.goldEdge, borderBottomWidth: 3.5, backgroundColor: PAPER.gold },
  wagerBtnDisabled: { opacity: 0.45 },
  wagerBtnTitle: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, textAlign: 'center' },
  wagerBtnTitleSel: { color: PAPER.ink },
  wagerBtnSub: { fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, textAlign: 'center', fontVariant: ['tabular-nums'] },
  cauldronSummary: { fontSize: 11, fontWeight: '700', color: '#78480C', lineHeight: 16 },
  locked: { flexDirection: 'row', alignItems: 'center', gap: 8, justifyContent: 'center' },
  lockedText: { color: PAPER.ink, fontWeight: '700', flexShrink: 1 },
  fightCtaWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  fightCtaBriefingWrap: {
    paddingHorizontal: 8,
    gap: 0,
  },
  briefingPlaqueBtn: {
    position: 'relative',
    flexGrow: 0,
    flexShrink: 1,
    width: '82%',
    minWidth: 224,
    maxWidth: 268,
    height: 58,
    alignItems: 'center',
    justifyContent: 'center',
  },
  briefingPlaquePlate: {
    top: -4,
    left: -4,
    right: -4,
    bottom: -5,
    zIndex: 0,
  },
  stapledFightBtn: {
    position: 'relative',
    width: '100%',
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stapledFightBtnCompact: {
    minHeight: 40,
  },
  stapledFightPlate: {
    top: -3,
    left: -4,
    right: -4,
    bottom: -5,
    zIndex: 0,
  },
  fightSwordsIconWrap: {
    width: 26,
    height: 26,
    flexShrink: 0,
  },
  fightSwordsIconWrapCompact: {
    width: 20,
    height: 20,
    flexShrink: 0,
  },
  briefingPlaqueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 38,
    zIndex: 2,
  },
  fightCtaBtnWrap: {
    flex: 1,
    minWidth: 0,
  },
  fightCtaLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 18,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: PAPER.ink,
  },
  fightCtaLabelCompact: {
    fontSize: 14,
  },
  finaleSelectorCard: {
    marginBottom: 8,
  },
  finaleSelectorContent: {
    padding: 10,
    gap: 8,
  },
  finaleSelectorHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  finaleSelectorEyebrow: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: PAPER.inkMuted,
  },
  finaleSelectorCount: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.goldDark,
    letterSpacing: 0.4,
  },
  finaleBossRow: {
    flexDirection: 'row',
    gap: 6,
  },
  finaleBossChip: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: 3,
    paddingVertical: 7,
    paddingHorizontal: 5,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: '#D6C6AA',
    backgroundColor: '#FAF3E4',
  },
  finaleBossChipSelected: {
    backgroundColor: '#FFFDF7',
    borderWidth: 2,
    borderBottomWidth: 3.5,
  },
  finaleBossName: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    textAlign: 'center',
    lineHeight: 13,
  },
  finaleBossNameSelected: {
    color: '#1E1B4B',
  },
  finaleBossArchetype: {
    fontFamily: BODY_FONT,
    fontSize: 9.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    textAlign: 'center',
  },
  finaleBossPrepHint: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    lineHeight: 15.5,
    color: PAPER.ink,
  },
});

export default LevelPreview;
