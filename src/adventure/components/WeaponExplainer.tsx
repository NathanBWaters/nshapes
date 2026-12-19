/**
 * One weapon, explained. THE SOLE weapon description card across TrioEvo.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { StyleSheet, Text, View, type ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import Icon, { type IconName } from '@/components/Icon';
import { CraftIcon, PaperRibbon, PaperSurface, PaperTextureLayer } from '@/components/papercraft';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { band, sfx } from '@/audio';
import { INSTRUMENT_NAMES } from '@/audio/instruments';
import { weaponVoice } from '@/audio/voices';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import type { Weapon } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type {
  AppliedWeaponSwap,
  SummitBlueprint,
  SynergyAttrId,
  SynergyEdgeRole,
  WeaponGrowthDef,
} from '../types';
import {
  appliedSwapFromLens,
  buildWeaponSwapDiff,
  getSwapLens,
  listEligibleLensesForWeapon,
  type WeaponSwapDiffVM,
} from '../swaps';
import { SYNERGY_ATTR_META, SYNERGY_EDGE_ROLE_META } from '../ui/synergyMeta';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { armoryBaseWeapon, getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { weaponGuide } from '../data/weaponGuide';
import { WEAPON_GROWTH, growthKey, growthText, type GrowthState } from '../data/weaponGrowth';
import { WEAPON_ROLES, weaponRole } from '../data/weaponRoles';
import { BASE_BUILD, formatStat, weaponStatDefs, weaponStatLines, type WeaponBuild, type WeaponStatDef } from '../data/weaponStats';
import { weaponSummary } from '../data/weaponSummaries';
import { bracketParam } from '../data/weapons/schema';
import type { ActiveWeaponCounter } from '../engine/fight';
import {
  buildWeaponEvolutionsForWeapon, buildWeaponSynergyTags,
  type EvolutionLiveStateVM, type HintSaveContext, type WeaponEvolutionVM,
} from '../ui/evolutionViewModel';
import { weaponLevelDiff, type WeaponStatDelta } from '../ui/weaponUpgradeDiff';
import {
  CENTER, FILL_LEFT, FLEX_MIN, HIT_SLOP_4, PressOrView, ROW, RotatingCaret, TABULAR,
  paperBox, paperPill, paperShadowBox, resolveLiveEvoDisplay,
  scaledLine, solidSynergyBorder, solidSynergyFill, useRisingScalePop,
} from './armoryHudShared';
import { useEvoCounterExplainer } from './EvoCounterExplainer';
import { EvoRichText } from './EvoRichText';
import LockedEvolutionCard, { SummitLockedEvolutionsCard } from './LockedEvolutionCard';
import { AnimatedDisclosure, INK, TactilePressable } from './ui';
import WeaponDemoClip from './WeaponDemoClip';
import { WeaponSwapDiff } from './WeaponSwapDiff';
import { WeaponUpgradePreviewStrip } from './WeaponUpgradeDelta';

export interface WeaponExplainerSwapLensConfig {
  unlockedLensIds: readonly string[];
  equippedLensId: string | null;
  usedSlots: number;
  maxSlots: number;
  lensOwners: Readonly<Record<string, string>>;
  onEquipLens: (lensId: string, weaponId: string) => void;
  onUnequipLens: (lensId: string) => void;
}

export interface WeaponExplainerSummitBlueprintConfig {
  blueprint: SummitBlueprint | null;
  isActive: boolean;
  otherActiveWeaponName?: string | null;
  onToggleBlueprint: (blueprintId: string) => void;
}

export type WeaponExplainerEvoMode = 'select' | 'live' | 'preview' | 'none';
export type EvolutionUnlockContext = 'adventure' | 'summit';

const EDGE_ROLE_COLORS: Readonly<Record<SynergyEdgeRole, { text: string; bg: string; border: string }>> = {
  enabler: { text: '#0F766E', bg: '#CCFBF1', border: '#0F766E' },
  payoff: { text: '#4338CA', bg: '#E0E7FF', border: '#4F46E5' },
  anti: { text: '#B45309', bg: '#FEF3C7', border: '#D97706' },
};

export interface WeaponExplainerProps {
  weapon: Weapon; build?: WeaponBuild; badge?: string;
  result?: { text: string; share?: number; label?: string };
  growth?: GrowthState; growthScopeLabel?: string; counter?: ActiveWeaponCounter;
  defaultOpen?: boolean; evolutionMode?: WeaponExplainerEvoMode; equippedEvolutionId?: string | null;
  unlockedEvolutionIds?: readonly string[]; allEvolutionsUnlocked?: boolean;
  evolutionUnlockContext?: EvolutionUnlockContext; liveEvolution?: EvolutionLiveStateVM | null;
  evoCounter?: number; onSelectEvolution?: (weaponId: string, evolutionId: string) => void;
  onJumpToBounty?: (bountyId: string) => void; onPressSynergyTag?: (attr: SynergyAttrId) => void;
  highlightBaseMatch?: boolean; highlightedEvolutionIds?: ReadonlySet<string>;
  highlightedTriggerEvolutionIds?: ReadonlySet<string>;
  activeFilterAttrs?: ReadonlySet<SynergyAttrId>; beltSynergyIds?: ReadonlySet<SynergyAttrId>;
  mirroredWeapon?: Weapon | null; showEvolutionsWhenClosed?: boolean; evolutionLabTier?: number;
  saveContext?: HintSaveContext; evolutionSpotlightId?: string;
  evolutionScrollRef?: React.RefObject<ScrollView | null>; upgradeToLevel?: number;
  disableFeedbackLongPress?: boolean;
  /** Active Weapon Swap(s) on this weapon (Swap Lens, Summit Forge swap, or Summit Blueprint) */
  activeSwap?: AppliedWeaponSwap | readonly AppliedWeaponSwap[] | null;
  /** Optional Adventure Swap Lens equipping bar & inline compatible-Lens drawer */
  swapLensConfig?: WeaponExplainerSwapLensConfig;
  /** Optional Starfall Summit Trophy Blueprint ON/OFF toggle row */
  summitBlueprintConfig?: WeaponExplainerSummitBlueprintConfig;
  /** Enable tutorial spotlight target registration on the active swap diff (`weapon-swap-diff`) */
  swapSpotlightEnabled?: boolean;
  hideAutoNote?: boolean; flat?: boolean;
  tornBottom?: boolean; style?: StyleProp<ViewStyle>; testID?: string;
}

const roleLabel = (id: string) => WEAPON_ROLES.find(r => r.id === weaponRole(id))?.label ?? '';
const evoLifecycleShortLabel = (evo: Pick<WeaponEvolutionVM, 'permanent' | 'oneShot' | 'durationSec'>): string =>
  evo.permanent ? 'Permanent' : evo.oneShot ? 'One-Shot' : evo.durationSec ? `${evo.durationSec}s` : 'Permanent';
const fmtGrowthNum = (n: number): string => String(Math.round(n * 100) / 100);

const growthCompoundingMult = (def: WeaponGrowthDef, stacks: number): number | null => {
  if (!def.compoundingMult || def.compoundingMult <= 1 || stacks <= 0) return null;
  let mult = 1;
  for (let s = 1; s <= stacks; s++) mult *= def.softCap && s > def.softCap.at ? 1 + (def.compoundingMult - 1) * def.softCap.slope : def.compoundingMult;
  return mult;
};

const formatGrowthActiveSummary = (def: WeaponGrowthDef, stacks: number, statDefs: Record<string, WeaponStatDef> | null, scopeLabel: string): string | null => {
  if (stacks <= 0) return null;
  const parts: string[] = [];
  if (def.stat) {
    for (const [key, perStack] of Object.entries(def.stat)) {
      const total = perStack * stacks;
      if (!total) continue;
      const meta = statDefs?.[key];
      const rawLabel = meta?.label ?? key;
      if (meta?.unit === 's') {
        const clean = rawLabel.replace(/^seconds\s*/i, '');
        parts.push(clean ? `+${fmtGrowthNum(total)}s ${clean}` : `+${fmtGrowthNum(total)}s`);
      } else parts.push(`+${fmtGrowthNum(total)}${meta?.unit === '%' ? '%' : ''} ${rawLabel}`);
    }
  }
  const mult = growthCompoundingMult(def, stacks);
  if (mult !== null && mult > 1.005) parts.push(`Matches hit ${(Math.round(mult * 100) / 100).toFixed(2)}× harder`);
  const countStr = `${def.max ? `${stacks}/${def.max}` : stacks} ${stacks === 1 ? 'time' : 'times'}`;
  return parts.length > 0 ? `${scopeLabel}: ${countStr} (${parts.join(' · ')})` : `${scopeLabel}: ${countStr}`;
};

const SynergyTagPill: React.FC<{
  id: SynergyAttrId; icon: IconName; label: string; roleLabel: string; edgeRole: SynergyEdgeRole;
  color: string; paleBg?: string; beltMatch?: boolean; swapAdded?: boolean; usePastel?: boolean; compact?: boolean;
  isFilterMatch: boolean; testID: string; onPress?: () => void; accessibilityHint?: string;
}> = ({
  id, icon, label, roleLabel: rLabel, edgeRole, color, paleBg, beltMatch = false, swapAdded = false,
  usePastel = false, compact = false, isFilterMatch, testID, onPress, accessibilityHint,
}) => {
  const roleStyle = EDGE_ROLE_COLORS[edgeRole];
  const isAnti = edgeRole === 'anti';
  const pastel = usePastel && !isFilterMatch && !isAnti && Boolean(paleBg);
  const bg = swapAdded
    ? (isFilterMatch ? COLORS.tealSurface : beltMatch ? '#CCFBF1' : '#F0FDFA')
    : isAnti
      ? (isFilterMatch ? '#CCFBF1' : roleStyle.bg)
      : isFilterMatch
        ? COLORS.tealSurface
        : pastel
          ? paleBg!
          : solidSynergyFill(id, color);
  const border = isFilterMatch
    ? COLORS.tealSurface
    : beltMatch || swapAdded
      ? COLORS.logicTeal
      : pastel
        ? '#D8C2A2'
        : isAnti
          ? roleStyle.border
          : solidSynergyBorder(id, color);
  const fg = swapAdded
    ? (isFilterMatch ? '#FFFFFF' : PAPER.ink)
    : isAnti
      ? (isFilterMatch ? COLORS.tealSurface : '#78350F')
      : pastel
        ? PAPER.ink
        : '#FFFFFF';
  const chipStyle = compact
    ? [st.evoSynPill, { backgroundColor: bg, borderColor: border }, isAnti && !isFilterMatch && st.dashedBorder, isFilterMatch && st.borderW2, onPress && st.borderB2]
    : [st.synergyChip, { backgroundColor: bg, borderColor: border }, isAnti && !beltMatch && !isFilterMatch && st.dashedBorder, (beltMatch || swapAdded) && st.borderW175, isFilterMatch && st.borderW2, onPress && st.borderB25];

  return (
    <PressOrView
      testID={testID}
      onPress={onPress}
      activeOpacity={0.8}
      accessibilityRole={onPress ? 'button' : undefined}
      accessibilityLabel={`${rLabel} ${label}${swapAdded ? ', added by swap' : ''}${isFilterMatch ? ', matches filter' : ''}${beltMatch ? ', matches your belt' : ''}`}
      accessibilityHint={onPress ? accessibilityHint : undefined}
      style={chipStyle}
    >
      {swapAdded && <Text style={[st.synergySwapPlus, { color: isFilterMatch ? '#FFFFFF' : '#0F766E' }]}>+</Text>}
      <Icon name={icon} size={compact ? 11 : 12} color={swapAdded ? (isFilterMatch ? '#FFFFFF' : color) : pastel ? color : fg} noShadow />
      <Text style={[compact ? st.evoSynText : st.synergyChipLabel, { color: fg }]} numberOfLines={1}>{label}</Text>
      {isAnti && <Text style={st.synergyRoleMicro}>Tradeoff</Text>}
      {isFilterMatch && <CraftIcon name="chain-link" size={11} />}
      {swapAdded && !beltMatch && !isFilterMatch && <Icon name="delapouite/card-exchange" size={10} color="#0F766E" noShadow />}
      {beltMatch && !isFilterMatch && <CraftIcon name="sparkles" size={12} />}
    </PressOrView>
  );
};

const WeaponExplainer: React.FC<WeaponExplainerProps> = ({
  weapon, build: buildProp, badge, result, growth, growthScopeLabel = 'Now', counter,
  defaultOpen = false, evolutionMode = 'preview', equippedEvolutionId, unlockedEvolutionIds,
  allEvolutionsUnlocked = false, evolutionUnlockContext = 'adventure', liveEvolution, evoCounter,
  onSelectEvolution, onJumpToBounty, onPressSynergyTag, highlightBaseMatch = false,
  highlightedEvolutionIds, highlightedTriggerEvolutionIds, activeFilterAttrs, beltSynergyIds, mirroredWeapon,
  showEvolutionsWhenClosed = false, evolutionLabTier = 0, saveContext,
  evolutionSpotlightId, evolutionScrollRef, upgradeToLevel, disableFeedbackLongPress = false,
  activeSwap, swapLensConfig, summitBlueprintConfig, swapSpotlightEnabled = true,
  hideAutoNote = false, flat = false, tornBottom, style, testID,
}) => {
  const { openItemFeedback } = useItemFeedback();
  const { openEvoExplainer } = useEvoCounterExplainer();
  const [open, setOpen] = useState(defaultOpen);
  const [lensDrawerOpen, setLensDrawerOpen] = useState(false);
  const [taps, setTaps] = useState(0);
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const reducedMotion = useReducedMotion();

  const build = buildProp ?? BASE_BUILD;
  const guide = weaponGuide(weapon.id);
  const base = armoryBaseWeapon(weapon.id);
  const statDefs = useMemo(() => (base ? weaponStatDefs(base) : null), [base]);
  const stats = base ? weaponStatLines(base, build) : [];
  const baseBuilt = useMemo(
    () => (base && weapon.id !== UNDERSTUDY_ID && (growth !== undefined || buildProp !== undefined) ? getArmoryWeapon(weapon.id, { [weapon.id]: build }) : undefined),
    [base, weapon.id, growth, buildProp, build]
  );
  const upgradeChangeByKey = useMemo(() => {
    if (!base || upgradeToLevel === undefined || upgradeToLevel <= build.level) return null;
    return new Map<string, WeaponStatDelta>(weaponLevelDiff(base, build.level, upgradeToLevel, build.tuning).changes.map(c => [c.key, c]));
  }, [base, upgradeToLevel, build.level, build.tuning]);
  const voice = weaponVoice(weapon.id);
  const grows = useMemo(() => WEAPON_GROWTH[weapon.id] ?? [], [weapon.id]);

  const mirrorTarget = weapon.id === UNDERSTUDY_ID && mirroredWeapon && mirroredWeapon.id !== UNDERSTUDY_ID ? mirroredWeapon : null;
  const isUnlinkedUnderstudy = weapon.id === UNDERSTUDY_ID && mirroredWeapon === null;
  const synergySourceId = mirrorTarget ? mirrorTarget.id : weapon.id;

  const activeSwapsForWeapon = useMemo<readonly AppliedWeaponSwap[]>(() => {
    if (!activeSwap) return [];
    const list = Array.isArray(activeSwap) ? activeSwap : [activeSwap];
    return list.filter(s => s && s.weaponId === weapon.id);
  }, [activeSwap, weapon.id]);

  const evoSummary = useMemo(
    () => (evolutionMode === 'none' ? null : buildWeaponEvolutionsForWeapon(weapon.id, {
      equippedEvolutionId, unlockedEvolutionIds, allUnlocked: allEvolutionsUnlocked, colorblind, save: saveContext, labTier: evolutionLabTier,
      weaponSwaps: activeSwapsForWeapon.length > 0 ? activeSwapsForWeapon : undefined,
    })),
    [evolutionMode, weapon.id, equippedEvolutionId, unlockedEvolutionIds, allEvolutionsUnlocked, colorblind, saveContext, evolutionLabTier, activeSwapsForWeapon]
  );

  const effectiveEvoId = evoSummary?.equippedId ?? equippedEvolutionId ?? undefined;

  const swapDiffBundle = useMemo(() => {
    if (activeSwapsForWeapon.length === 0) {
      return {
        weaponDiff: null as WeaponSwapDiffVM | null,
        evoDiffByEvoId: new Map<string, WeaponSwapDiffVM>(),
        equippedEvoDiff: null as WeaponSwapDiffVM | null,
        addedSynergies: new Set<SynergyAttrId>(),
        removedSynergies: new Set<SynergyAttrId>(),
      };
    }
    const buildsMap = { [weapon.id]: build };
    let weaponDiff: WeaponSwapDiffVM | null = null;
    const evoDiffByEvoId = new Map<string, WeaponSwapDiffVM>();
    let firstEvoDiff: WeaponSwapDiffVM | null = null;
    const addedSynergies = new Set<SynergyAttrId>();
    const removedSynergies = new Set<SynergyAttrId>();

    for (const swap of activeSwapsForWeapon) {
      const targetEvoId =
        swap.evoId ??
        (swap.payload.slot === 'evo_rule'
          ? swap.payload.patch.evoId
          : swap.payload.slot === 'evo_condition'
            ? swap.payload.evoId
            : undefined) ??
        effectiveEvoId;
      const diff = buildWeaponSwapDiff(weapon.id, swap, {
        evoId: targetEvoId,
        builds: buildsMap,
        colorblind,
      });
      for (const a of diff.addedSynergies) addedSynergies.add(a);
      for (const r of diff.removedSynergies) removedSynergies.add(r);
      if (diff.targetScope === 'weapon') {
        weaponDiff = diff;
      } else {
        if (targetEvoId) evoDiffByEvoId.set(targetEvoId, diff);
        if (!firstEvoDiff) firstEvoDiff = diff;
      }
    }

    const equippedEvoDiff =
      (effectiveEvoId ? evoDiffByEvoId.get(effectiveEvoId) : undefined) ?? firstEvoDiff;

    return {
      weaponDiff,
      evoDiffByEvoId,
      equippedEvoDiff,
      addedSynergies,
      removedSynergies,
    };
  }, [activeSwapsForWeapon, weapon.id, build, effectiveEvoId, colorblind]);

  const { weaponDiff, evoDiffByEvoId, equippedEvoDiff } = swapDiffBundle;

  const synergyTags = useMemo(() => {
    if (isUnlinkedUnderstudy) return [];
    const baseTags = buildWeaponSynergyTags(synergySourceId, build.level, beltSynergyIds);
    if (swapDiffBundle.addedSynergies.size === 0 && swapDiffBundle.removedSynergies.size === 0) {
      return baseTags.map(t => ({ ...t, swapAdded: false }));
    }
    const filtered = baseTags
      .filter(
        t =>
          !swapDiffBundle.removedSynergies.has(t.id) ||
          swapDiffBundle.addedSynergies.has(t.id)
      )
      .map(t => ({
        ...t,
        swapAdded: swapDiffBundle.addedSynergies.has(t.id),
      }));
    const present = new Set<SynergyAttrId>(filtered.map(t => t.id));
    for (const attr of swapDiffBundle.addedSynergies) {
      if (present.has(attr)) continue;
      const meta = SYNERGY_ATTR_META[attr];
      if (!meta) continue;
      const edgeMeta = SYNERGY_EDGE_ROLE_META.payoff;
      filtered.push({
        id: attr,
        label: meta.label,
        icon: meta.icon,
        color: meta.color,
        paleBg: meta.paleBg,
        role: 'consumer',
        edgeRole: 'payoff',
        glyph: edgeMeta.glyph,
        roleLabel: edgeMeta.label,
        shortRoleLabel: edgeMeta.shortLabel,
        hookText: meta.description,
        beltMatch: Boolean(beltSynergyIds?.has(attr)),
        swapAdded: true,
      });
      present.add(attr);
    }
    return filtered;
  }, [
    isUnlinkedUnderstudy,
    synergySourceId,
    build.level,
    beltSynergyIds,
    swapDiffBundle.addedSynergies,
    swapDiffBundle.removedSynergies,
  ]);

  const compatibleLenses = useMemo(() => {
    if (!swapLensConfig) return [];
    return listEligibleLensesForWeapon(weapon.id, {
      evoId: effectiveEvoId,
      builds: { [weapon.id]: build },
      unlockedLensIds: swapLensConfig.unlockedLensIds,
    });
  }, [swapLensConfig, weapon.id, effectiveEvoId, build]);

  const equippedLensDef = swapLensConfig?.equippedLensId
    ? getSwapLens(swapLensConfig.equippedLensId) ?? null
    : null;

  const unlockedOptions = useMemo(() => (evoSummary ? evoSummary.options.filter(o => evoSummary.unlockedSet.has(o.id)) : []), [evoSummary]);
  const lockedOptions = useMemo(() => (evoSummary ? evoSummary.options.filter(o => !evoSummary.unlockedSet.has(o.id)) : []), [evoSummary]);
  const orderedOptions = useMemo(() => [...unlockedOptions, ...lockedOptions], [unlockedOptions, lockedOptions]);
  const visibleHighlightedEvoIds = useMemo(() => {
    if (!highlightedEvolutionIds || unlockedOptions.length === 0) return undefined;
    const next = new Set(unlockedOptions.filter(o => highlightedEvolutionIds.has(o.id)).map(o => o.id));
    return next.size > 0 ? next : undefined;
  }, [highlightedEvolutionIds, unlockedOptions]);
  const visibleTriggerHighlightedEvoIds = useMemo(() => {
    if (!highlightedTriggerEvolutionIds || unlockedOptions.length === 0) return undefined;
    const next = new Set(unlockedOptions.filter(o => highlightedTriggerEvolutionIds.has(o.id)).map(o => o.id));
    return next.size > 0 ? next : undefined;
  }, [highlightedTriggerEvolutionIds, unlockedOptions]);

  const hasEvolutions = orderedOptions.length > 0;
  const hasUnlockedEvos = unlockedOptions.length > 0;
  const playerHasAnyEvo = Boolean((saveContext?.unlockedWeaponEvolutions?.length ?? 0) > 0);
  const armoryCount = saveContext?.armory?.length;
  const synergyUnlocked = armoryCount === undefined || armoryCount >= 6;
  const hasActiveFilter = Boolean(activeFilterAttrs && activeFilterAttrs.size > 0);
  const hasSwapAddedSynergies = swapDiffBundle.addedSynergies.size > 0;
  const showSynergyChips = synergyUnlocked && synergyTags.length > 0 && (open || hasActiveFilter || hasSwapAddedSynergies);
  const hasActiveGrowth = useMemo(
    () => grows.some((_, i) => (growth?.[growthKey(weapon.id, i)]?.stacks ?? 0) > 0),
    [grows, growth, weapon.id]
  );
  const showGrowthClosed = grows.length > 0 && hasActiveGrowth;
  const evoSectionTitle = lockedOptions.length > 0 ? `EVOLUTIONS (${unlockedOptions.length}/${orderedOptions.length})` : orderedOptions.length === 1 ? 'EVOLUTION' : `EVOLUTIONS (${orderedOptions.length})`;
  const showFullSelect = evolutionMode === 'select' && hasEvolutions && (open || (showEvolutionsWhenClosed && hasUnlockedEvos));
  const showFullPreview = evolutionMode === 'preview' && hasEvolutions && !open && showEvolutionsWhenClosed && hasUnlockedEvos;
  const showLivePanel = evolutionMode === 'live' && Boolean(liveEvolution);
  const showClosedEvoBar = evolutionMode !== 'none' && hasEvolutions && !showFullSelect && !showFullPreview && !showLivePanel && (hasUnlockedEvos || open || (showEvolutionsWhenClosed && playerHasAnyEvo));

  const handleEquipEvolution = (evo: WeaponEvolutionVM) => {
    sfx('confirm');
    if (typeof band?.auditionEvolution === 'function') band.auditionEvolution(evo.id);
    onSelectEvolution?.(weapon.id, evo.id);
  };
  const openFeedback = (targetType: 'weapon' | 'evolution', targetId: string) => {
    sfx('confirm');
    openItemFeedback({ targetType, targetId, equippedEvolutionId: evoSummary?.equippedId ?? equippedEvolutionId ?? null });
  };
  const allowFeedback = __DEV__ && !disableFeedbackLongPress;
  const handleWeaponFeedback = allowFeedback ? () => openFeedback('weapon', weapon.id) : undefined;
  const handleEvoFeedback = allowFeedback ? (evoId: string) => openFeedback('evolution', evoId) : undefined;
  const useTornBottom = tornBottom ?? evolutionUnlockContext === 'summit';

  const summaryText = useMemo(() => weaponSummary(weapon, mirrorTarget), [weapon, mirrorTarget]);
  const exactDescription = baseBuilt?.description ?? weapon.description;

  const hideAutoBecauseSwapped =
    weaponDiff?.slot === 'base_trigger' || weaponDiff?.slot === 'cross_weapon';

  const descriptionBlock = (
    <>
      {weaponDiff ? (
        <SpotlightTarget
          id="weapon-swap-diff"
          enabled={swapSpotlightEnabled}
          scrollRef={evolutionScrollRef}
        >
          <WeaponSwapDiff
            diff={weaponDiff}
            variant="sentence"
            showEyebrow
            showPowerBadge
            style={highlightBaseMatch ? st.swapDiffInMatchBox : st.swapDiffBody}
            testID="weapon-swap-diff"
          />
        </SpotlightTarget>
      ) : (
        <Text style={[st.what, highlightBaseMatch && st.whatInMatchBox, scaledLine(13, textScale, 1.35)]} testID={`weapon-explainer-what-${weapon.id}`}>
          {summaryText}
        </Text>
      )}
      {guide.kind !== 'always' && !hideAutoNote && !hideAutoBecauseSwapped && (
        <Text style={st.autoNote} testID={`weapon-explainer-auto-${weapon.id}`}>Triggers automatically when you match</Text>
      )}
    </>
  );

  const renderEvoList = (interactive: boolean, sectionTestID: string, withSpotlight: boolean) => {
    if (!evoSummary) return null;
    const primaryEvoSwapId =
      interactive && !weaponDiff && equippedEvoDiff
        ? (effectiveEvoId && evoDiffByEvoId.has(effectiveEvoId)
            ? effectiveEvoId
            : [...evoDiffByEvoId.keys()][0])
        : undefined;
    const renderOpt = (opt: WeaponEvolutionVM) => !evoSummary.unlockedSet.has(opt.id) ? (
      <LockedEvolutionCard key={opt.id} option={opt} saveContext={saveContext} onJumpToBounty={onJumpToBounty} />
    ) : (() => {
      const optSwapDiff = evoDiffByEvoId.get(opt.id) ?? null;
      return (
        <EvoOptionCard
          key={opt.id} option={opt} equipped={evoSummary.equippedId === opt.id}
          highlighted={Boolean(visibleHighlightedEvoIds?.has(opt.id))}
          triggerHighlighted={Boolean(visibleTriggerHighlightedEvoIds?.has(opt.id))}
          activeFilterAttrs={activeFilterAttrs}
          interactive={interactive && Boolean(onSelectEvolution)} reduced={reducedMotion} textScale={textScale}
          evoCounter={interactive ? evoCounter : undefined}
          swapDiff={optSwapDiff}
          isPrimarySwapTarget={Boolean(optSwapDiff && opt.id === primaryEvoSwapId)}
          swapSpotlightEnabled={swapSpotlightEnabled}
          evolutionScrollRef={evolutionScrollRef}
          onSelect={interactive ? () => handleEquipEvolution(opt) : undefined}
          onLongPressFeedback={handleEvoFeedback ? () => handleEvoFeedback(opt.id) : undefined} onPressSynergyTag={onPressSynergyTag}
        />
      );
    })();
    const isSummitLocked = evolutionUnlockContext === 'summit';
    const displayOpts = isSummitLocked ? unlockedOptions : orderedOptions;
    const showSummitLocked = isSummitLocked && lockedOptions.length > 0;
    const ribbon = <View style={st.evoSectionHead}><PaperRibbon tone="lavender" notches="right" size="xs" craftIcon="sparkles" label={evoSectionTitle} textStyle={st.evoSectionTitle} /></View>;
    if (!withSpotlight) {
      return (
        <View style={[st.evoSection, useTornBottom && !flat && st.evoSectionTorn]} testID={sectionTestID}>
          {ribbon}
          <View style={st.evoOptionList}>
            {displayOpts.map(renderOpt)}
            {showSummitLocked && <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} />}
          </View>
        </View>
      );
    }
    const [firstOpt, ...restOpts] = displayOpts;
    const head = (
      <View style={st.evoSpotlightGroup}>
        {ribbon}
        {firstOpt ? renderOpt(firstOpt) : showSummitLocked ? <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} /> : null}
      </View>
    );
    return (
      <View style={[st.evoSection, useTornBottom && !flat && st.evoSectionTorn]} testID={sectionTestID}>
        {evolutionSpotlightId ? <SpotlightTarget id={evolutionSpotlightId} scrollRef={evolutionScrollRef}>{head}</SpotlightTarget> : head}
        {(restOpts.length > 0 || (firstOpt && showSummitLocked)) && (
          <View style={st.evoOptionList}>
            {restOpts.map(renderOpt)}
            {firstOpt && showSummitLocked && <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} />}
          </View>
        )}
      </View>
    );
  };

  const growthBox = grows.length > 0 ? (
    <View style={st.scalingBox} testID={`weapon-explainer-scaling-${weapon.id}`}>
      <View style={st.scalingHead}>
        <Icon name="lorc/tree-branch" size={13} color="#0F766E" noShadow />
        <Text style={st.scalingTitle} numberOfLines={1}>IN-FIGHT GROWTH</Text>
        <View style={st.growthTierDots} pointerEvents="none">
          <View style={[st.growthTierPip, st.growthTierBronze]} /><View style={[st.growthTierPip, st.growthTierSilver]} /><View style={[st.growthTierPip, st.growthTierGold]} />
        </View>
      </View>
      {grows.map((def, i) => {
        const activeSummary = formatGrowthActiveSummary(def, growth?.[growthKey(weapon.id, i)]?.stacks ?? 0, statDefs, growthScopeLabel);
        return (
          <View key={i} style={st.growthEntry}>
            <Text style={[st.growthText, scaledLine(11.5, textScale, 1.34)]}>{growthText(def)}</Text>
            {activeSummary && <Text style={[st.growthActiveText, scaledLine(11.5, textScale, 1.32)]} testID={`weapon-explainer-growth-active-${weapon.id}`}>{activeSummary}</Text>}
          </View>
        );
      })}
    </View>
  ) : null;

  const synergyChipsStrip = showSynergyChips ? (
    <View style={st.synergyStrip} testID={`weapon-explainer-synergy-${weapon.id}`}>
      {synergyTags.map(tag => (
        <SynergyTagPill
          key={tag.id} id={tag.id} icon={tag.icon} label={tag.label} roleLabel={tag.roleLabel} edgeRole={tag.edgeRole}
          color={tag.color} paleBg={tag.paleBg} beltMatch={tag.beltMatch} swapAdded={tag.swapAdded} usePastel={!useTornBottom}
          isFilterMatch={Boolean(activeFilterAttrs?.has(tag.id))} testID={`weapon-synergy-chip-${weapon.id}-${tag.id}`}
          accessibilityHint={tag.id === 'evolutions' ? 'Learn about the EVO Counter' : 'Filter Armory by this Synergy'}
          onPress={tag.id === 'evolutions' ? () => { sfx('click'); openEvoExplainer(evoCounter !== undefined ? { evoCounter } : undefined); } : onPressSynergyTag ? () => { sfx('click'); onPressSynergyTag(tag.id); } : undefined}
        />
      ))}
    </View>
  ) : null;

  const primaryBody = (
    <>
      <TactilePressable onPress={() => setOpen(o => !o)} onLongPress={handleWeaponFeedback} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} hitSlop={HIT_SLOP_4} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${weapon.name}: ${open ? 'hide' : 'show'} more`} testID={`weapon-explainer-toggle-${weapon.id}`}>
        <View style={st.head}>
          <WeaponArtIcon weaponId={weapon.id} fallbackIcon={weapon.icon} size={50} testID={`weapon-explainer-art-${weapon.id}`} />
          <View style={[FLEX_MIN, { gap: 2 }]}>
            <View style={st.nameRow}>
              <Text style={[st.name, { fontSize: scaleText(15.5, textScale) }]} numberOfLines={1}>{weapon.name}{weaponLevelSuffix(build.level)}</Text>
              {badge && <Text style={st.badge}>{badge}</Text>}
            </View>
            <View style={st.tags}><Text style={[st.role, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={1}>{roleLabel(weapon.id)}</Text></View>
          </View>
          <View pointerEvents="none" style={[st.caretBtn, st.caretBtnRow]}>
            <Text style={st.caret}>{open ? 'Hide' : 'Stats'}</Text>
            <RotatingCaret open={open} size={11.5} color={PAPER.teal} />
          </View>
        </View>

        {highlightBaseMatch ? (
          <View style={st.baseMatchBox} testID={`weapon-explainer-base-match-${weapon.id}`}>
            <View style={st.baseMatchHead}>
              <View style={st.baseFilterMatchPill} testID={`weapon-base-filter-match-${weapon.id}`}><CraftIcon name="chain-link" size={11} /><Text style={st.baseFilterMatchText}>FILTER MATCH</Text></View>
              <Text style={st.baseMatchLabel} numberOfLines={1}>Base weapon</Text>
            </View>
            {descriptionBlock}
          </View>
        ) : descriptionBlock}

        {counter && (
          <View style={st.counterAlert} testID={`weapon-explainer-counter-${weapon.id}`}>
            <Icon name="lorc/broken-shield" size={14} color="#B91C1C" />
            <Text style={[st.counterAlertText, { fontSize: scaleText(12, textScale) }]}>Foe counter (⅓): {counter.label} cut from {counter.baseChance}% to {counter.effectiveChance}%.</Text>
          </View>
        )}

        {showGrowthClosed && growthBox}

        {result && (
          <View style={st.result} testID={`weapon-explainer-result-${weapon.id}`}>
            <Text style={st.resultLabel}>{result.label ?? 'THIS FIGHT'}</Text>
            <Text style={[st.resultText, { fontSize: scaleText(14, textScale) }]}>{result.text}</Text>
            {result.share !== undefined && result.share > 0 && <View style={st.track}><View style={[st.bar, { transform: [{ scaleX: Math.max(0.03, Math.min(1, result.share)) }] }]} /></View>}
          </View>
        )}
      </TactilePressable>

      {base && upgradeToLevel !== undefined && upgradeToLevel > build.level && (
        <WeaponUpgradePreviewStrip weapon={base} fromLevel={build.level} toLevel={upgradeToLevel} tuning={build.tuning} compact testID={`weapon-explainer-upgrade-${weapon.id}`} />
      )}

      {(mirrorTarget || isUnlinkedUnderstudy) && (
        <View style={st.synergyStrip}>
          {mirrorTarget && <View style={st.mirrorSourceChip} testID="weapon-understudy-mirror-chip"><CraftIcon name="people" size={13} /><Text style={st.mirrorSourceText} numberOfLines={1}>Mirrors {mirrorTarget.name}</Text></View>}
          {isUnlinkedUnderstudy && <View style={st.mirrorWarnChip} testID="weapon-understudy-unlinked-chip"><CraftIcon name="people" size={13} /><Text style={st.mirrorWarnText} numberOfLines={1}>Slot 1 · Move right to copy a partner</Text></View>}
        </View>
      )}

      {!open && (hasActiveFilter || hasSwapAddedSynergies) && synergyChipsStrip}

      {showClosedEvoBar && evoSummary && (() => {
        const equippedEvo = evoSummary.equipped;
        const matchedClosedEvo = visibleHighlightedEvoIds ? unlockedOptions.find(o => visibleHighlightedEvoIds.has(o.id)) : undefined;
        const closedBar = equippedEvo ? (
          <TactilePressable onPress={() => setOpen(o => !o)} onLongPress={handleEvoFeedback ? () => handleEvoFeedback(equippedEvo.id) : undefined} delayLongPress={900} translateY={BTN_PRESS.smallTranslateY} style={[st.closedEvoBar, st.closedEvoBarArmed, matchedClosedEvo && st.closedEvoBarFilterMatch]} testID={`weapon-explainer-evo-summary-${weapon.id}`}>
            <CraftIcon name="sparkles" size={15} />
            <Text style={st.closedEvoText} numberOfLines={2}>
              <Text style={st.closedEvoName}>Evolution: {equippedEvo.name}</Text>
              {` · ${equippedEvo.conditionShort} · ${evoLifecycleShortLabel(equippedEvo)}`}
              {matchedClosedEvo && matchedClosedEvo.id !== equippedEvo.id ? ` · Match: ${matchedClosedEvo.name}` : ''}
            </Text>
            {matchedClosedEvo && <View style={st.filterMatchMini} testID={`weapon-evo-summary-filter-match-${weapon.id}`}><Text style={st.filterMatchMiniText}>FILTER MATCH</Text></View>}
            {evolutionMode === 'select' && unlockedOptions.length > 1 ? <Text style={st.closedEvoSwitch}>Switch ({unlockedOptions.length})</Text>
              : lockedOptions.length > 0 ? <Text style={st.closedEvoSwitch}>{unlockedOptions.length}/{orderedOptions.length}</Text> : null}
          </TactilePressable>
        ) : (
          <TactilePressable onPress={() => setOpen(o => !o)} translateY={BTN_PRESS.smallTranslateY} style={[st.closedEvoBar, st.closedEvoBarLocked]} testID={`weapon-explainer-evo-summary-${weapon.id}`}>
            <CraftIcon name="lock" size={15} />
            <Text style={st.closedEvoLockedText} numberOfLines={2}>
              {evolutionUnlockContext === 'summit' ? `Evolutions: 0/${orderedOptions.length} unlocked · Defeat Elites to unlock` : `Evolutions: 0/${orderedOptions.length} unlocked · Tap to view unlock requirements`}
            </Text>
          </TactilePressable>
        );
        const wrappedClosedBar = evolutionSpotlightId && equippedEvo ? <SpotlightTarget id={evolutionSpotlightId} scrollRef={evolutionScrollRef}>{closedBar}</SpotlightTarget> : closedBar;
        if (!equippedEvoDiff) return wrappedClosedBar;
        const inlineClosedDiff = (
          <WeaponSwapDiff
            diff={equippedEvoDiff}
            variant="compact"
            showEyebrow
            showPowerBadge
            testID={weaponDiff ? `weapon-swap-evo-diff-${weapon.id}` : 'weapon-swap-diff'}
          />
        );
        return (
          <View style={st.closedEvoSwapGroup}>
            {wrappedClosedBar}
            {!weaponDiff ? (
              <SpotlightTarget
                id="weapon-swap-diff"
                enabled={swapSpotlightEnabled}
                scrollRef={evolutionScrollRef}
              >
                {inlineClosedDiff}
              </SpotlightTarget>
            ) : (
              inlineClosedDiff
            )}
          </View>
        );
      })()}

      {showLivePanel && liveEvolution && (
        <LiveEvolutionCard
          live={liveEvolution}
          evoCounter={evoCounter}
          swapDiff={evoDiffByEvoId.get(liveEvolution.evolutionId) ?? equippedEvoDiff}
          textScale={textScale}
          onLongPressFeedback={handleEvoFeedback ? () => handleEvoFeedback(liveEvolution.evolutionId) : undefined}
        />
      )}

      {/* Compact 1-line Adventure Swap Lens bar + inline compatible-Lens drawer */}
      {swapLensConfig && (swapLensConfig.maxSlots > 0 || swapLensConfig.unlockedLensIds.length > 0) && (
        <View style={st.swapLensSection} testID={`weapon-swap-lens-section-${weapon.id}`}>
          <View style={st.swapLensBarRow}>
            <TactilePressable
              testID={`weapon-swap-lens-bar-${weapon.id}`}
              disabled={compatibleLenses.length === 0 && !equippedLensDef}
              onPress={() => {
                sfx('click');
                setLensDrawerOpen(v => !v);
              }}
              translateY={BTN_PRESS.smallTranslateY}
              accessibilityRole="button"
              accessibilityState={{ expanded: lensDrawerOpen }}
              accessibilityLabel={
                equippedLensDef
                  ? `Swap Lens ${equippedLensDef.name} equipped. Tap to change.`
                  : compatibleLenses.length > 0
                    ? `${compatibleLenses.length} compatible Swap Lenses. Tap to choose.`
                    : 'No compatible Swap Lenses owned yet.'
              }
              style={[
                st.swapLensBar,
                equippedLensDef && st.swapLensBarEquipped,
                compatibleLenses.length === 0 && !equippedLensDef && st.swapLensBarMuted,
              ]}
            >
              <Icon
                name={equippedLensDef?.icon ?? 'lorc/spectacle-lenses'}
                size={13}
                color={equippedLensDef || compatibleLenses.length > 0 ? '#0F766E' : '#78716C'}
                noShadow
              />
              <Text
                style={[
                  st.swapLensBarText,
                  compatibleLenses.length === 0 && !equippedLensDef && st.swapLensBarTextMuted,
                  { fontSize: scaleText(11.5, textScale) },
                ]}
              >
                {equippedLensDef ? (
                  <>
                    <Text style={st.swapLensBarStrong}>Swap Lens: {equippedLensDef.name}</Text>
                    {` · ${equippedLensDef.summary}`}
                  </>
                ) : compatibleLenses.length > 0 ? (
                  <>
                    <Text style={st.swapLensBarStrong}>Swap Lens:</Text>
                    {` ${compatibleLenses.length} compatible`}
                  </>
                ) : (
                  'Swap Lens: No compatible Lens owned yet'
                )}
              </Text>
              <View style={st.swapLensSlotPill}>
                <Text style={st.swapLensSlotPillText}>
                  {`${swapLensConfig.usedSlots}/${swapLensConfig.maxSlots}`}
                </Text>
              </View>
              {(compatibleLenses.length > 0 || equippedLensDef) && (
                <View style={st.caretBtnRow}>
                  {!lensDrawerOpen && (
                    <Text style={st.swapLensCaret}>
                      {equippedLensDef ? 'Change' : 'Pick'}
                    </Text>
                  )}
                  <RotatingCaret open={lensDrawerOpen} size={11} color="#0F766E" />
                </View>
              )}
            </TactilePressable>

            {equippedLensDef && (
              <TactilePressable
                testID={`weapon-swap-lens-remove-${weapon.id}`}
                onPress={() => {
                  sfx('back');
                  swapLensConfig.onUnequipLens(equippedLensDef.id);
                }}
                translateY={BTN_PRESS.smallTranslateY}
                accessibilityRole="button"
                accessibilityLabel={`Remove ${equippedLensDef.name} from ${weapon.name}`}
                style={st.swapLensQuickRemoveBtn}
              >
                <Text style={st.swapLensQuickRemoveText}>Remove</Text>
              </TactilePressable>
            )}
          </View>

          <AnimatedDisclosure visible={lensDrawerOpen && compatibleLenses.length > 0} travelY={6}>
            <View style={st.lensDrawer} testID={`weapon-swap-lens-drawer-${weapon.id}`}>
              <View style={st.lensDrawerHead}>
                <Text style={st.lensDrawerTitle} numberOfLines={1}>
                  {`COMPATIBLE LENSES · ${swapLensConfig.usedSlots}/${swapLensConfig.maxSlots} SLOTS`}
                </Text>
                <Text style={st.lensDrawerFree}>100% Free to Move</Text>
              </View>
              {compatibleLenses.map(lens => {
                const isEquippedHere = swapLensConfig.equippedLensId === lens.id;
                const ownerWeaponId = swapLensConfig.lensOwners[lens.id];
                const isMovingFromOther = Boolean(ownerWeaponId && ownerWeaponId !== weapon.id);
                const ownerWeaponName = isMovingFromOther
                  ? (armoryBaseWeapon(ownerWeaponId)?.name ?? ownerWeaponId)
                  : null;
                const isReplacingSameWeapon = Boolean(
                  swapLensConfig.equippedLensId && swapLensConfig.equippedLensId !== lens.id
                );
                const slotsFull =
                  !isEquippedHere &&
                  !isMovingFromOther &&
                  !isReplacingSameWeapon &&
                  swapLensConfig.usedSlots >= swapLensConfig.maxSlots;

                const previewSwap = appliedSwapFromLens(lens, weapon.id, effectiveEvoId);
                const previewDiff = buildWeaponSwapDiff(weapon.id, previewSwap, {
                  evoId: effectiveEvoId,
                  builds: { [weapon.id]: build },
                  colorblind,
                });

                const actionLabel = isEquippedHere
                  ? 'Remove'
                  : isMovingFromOther
                    ? 'Move Here'
                    : slotsFull
                      ? 'Slots Full'
                      : 'Equip';

                return (
                  <View
                    key={lens.id}
                    style={[st.lensOptionCard, isEquippedHere && st.lensOptionCardEquipped]}
                    testID={`weapon-lens-option-${weapon.id}-${lens.id}`}
                  >
                    <View style={st.lensOptionTop}>
                      <View style={[st.lensOptionIcon, { borderColor: lens.accent }]}>
                        <Icon name={lens.icon} size={14} color={lens.accent} noShadow />
                      </View>
                      <View style={st.lensOptionTitleCol}>
                        <Text
                          style={[st.lensOptionName, { fontSize: scaleText(13, textScale) }]}
                          numberOfLines={1}
                        >
                          {lens.name}
                        </Text>
                        <Text
                          style={[st.lensOptionMeta, { fontSize: scaleText(11, textScale) }]}
                          numberOfLines={1}
                        >
                          {isEquippedHere
                            ? 'Socketed on this weapon'
                            : ownerWeaponName
                              ? `Currently on ${ownerWeaponName} · tap to move`
                              : slotsFull
                                ? `All ${swapLensConfig.maxSlots} Lens slots in use`
                                : lens.summary}
                        </Text>
                      </View>
                      <TactilePressable
                        testID={`weapon-lens-action-${weapon.id}-${lens.id}`}
                        disabled={slotsFull}
                        onPress={() => {
                          if (isEquippedHere) {
                            sfx('back');
                            swapLensConfig.onUnequipLens(lens.id);
                          } else {
                            sfx('confirm');
                            if (typeof band?.cue === 'function') band.cue('charged');
                            swapLensConfig.onEquipLens(lens.id, weapon.id);
                            setLensDrawerOpen(false);
                          }
                        }}
                        translateY={BTN_PRESS.smallTranslateY}
                        accessibilityRole="button"
                        accessibilityState={{ disabled: slotsFull }}
                        accessibilityLabel={`${actionLabel} ${lens.name} on ${weapon.name}`}
                        style={[
                          st.lensActionBtn,
                          isEquippedHere && st.lensActionBtnRemove,
                          slotsFull && st.lensActionBtnDisabled,
                        ]}
                      >
                        <Text
                          style={[
                            st.lensActionBtnText,
                            isEquippedHere && st.lensActionBtnTextRemove,
                            slotsFull && st.lensActionBtnTextDisabled,
                          ]}
                        >
                          {actionLabel}
                        </Text>
                      </TactilePressable>
                    </View>
                    <WeaponSwapDiff
                      diff={previewDiff}
                      variant="compact"
                      showEyebrow={false}
                      showPowerBadge
                    />
                  </View>
                );
              })}
            </View>
          </AnimatedDisclosure>
        </View>
      )}

      {/* Gold 1-line Starfall Summit Trophy Blueprint ON/OFF toggle row */}
      {summitBlueprintConfig?.blueprint && (() => {
        const bp = summitBlueprintConfig.blueprint;
        const active = summitBlueprintConfig.isActive;
        const otherName = summitBlueprintConfig.otherActiveWeaponName;
        return (
          <TactilePressable
            testID={`weapon-blueprint-toggle-${weapon.id}`}
            onPress={() => {
              if (active) {
                sfx('back');
              } else {
                sfx('confirm');
                if (typeof band?.cue === 'function') band.cue('charged');
              }
              summitBlueprintConfig.onToggleBlueprint(bp.id);
            }}
            translateY={BTN_PRESS.smallTranslateY}
            accessibilityRole="switch"
            accessibilityState={{ checked: active }}
            accessibilityLabel={`Summit Blueprint ${bp.name}: ${active ? 'ON' : 'OFF'}`}
            style={[st.blueprintRow, active && st.blueprintRowActive]}
          >
            <Icon name="lorc/trophy" size={14} color={active ? '#B45309' : '#92400E'} noShadow />
            <View style={st.blueprintTextCol}>
              <Text
                style={[st.blueprintTitle, { fontSize: scaleText(12, textScale) }]}
                numberOfLines={1}
              >
                {`Summit Blueprint: ${bp.name}`}
              </Text>
              <Text
                style={[st.blueprintSub, { fontSize: scaleText(11, textScale) }]}
                numberOfLines={1}
              >
                {active
                  ? 'Active Trophy Swap · Free bonus slot'
                  : otherName
                    ? `Switches off Blueprint on ${otherName} (1 active per fight)`
                    : 'Trophy Swap · Does not use a Lens slot'}
              </Text>
            </View>
            <View style={[st.blueprintTogglePill, active && st.blueprintTogglePillOn]}>
              <Text style={[st.blueprintToggleText, active && st.blueprintToggleTextOn]}>
                {active ? 'ON' : 'OFF'}
              </Text>
            </View>
          </TactilePressable>
        );
      })()}
    </>
  );

  const rowTextStyle = [st.rowText, scaledLine(14, textScale, 1.42)];
  const belowFoldBody = (
    <>
      <AnimatedDisclosure visible={open} travelY={6}>
        <View style={[st.more, useTornBottom && !flat && st.moreTorn]} testID={`weapon-explainer-more-${weapon.id}`}>
          <WeaponDemoClip weaponId={weapon.id} hideCaption />
          {stats.length > 0 && (
            <View style={st.numbers} testID={`weapon-explainer-stats-${weapon.id}`}>
              {stats.map(line => {
                const upChange = upgradeChangeByKey?.get(line.key);
                return (
                  <View key={line.key} style={st.number} accessibilityLabel={`${bracketParam(line.label)} ${formatStat(line.unit, line.value)}`}>
                    <View style={st.numberHead}>
                      <Text style={[st.numberValue, { fontSize: scaleText(16, textScale) }]}>{formatStat(line.unit, line.value)}</Text>
                      {upChange && <Text style={st.upgradeNextTag}>{`→ ${upChange.toText}`}</Text>}
                      {line.tier > 0 && <Text style={st.tierTag}>{`T${line.tier}`}</Text>}
                    </View>
                    <Text style={[st.numberLabel, { fontSize: scaleText(11, textScale) }]}>{line.label}</Text>
                  </View>
                );
              })}
            </View>
          )}
          <View style={st.exactDescBox} testID={`weapon-explainer-exact-desc-box-${weapon.id}`}>
            <Text style={st.exactDescLabel}>EXACT RULE</Text>
            <Text style={[st.exactDescText, scaledLine(12.5, textScale, 1.4)]} testID={`weapon-explainer-exact-desc-${weapon.id}`}>
              {exactDescription}
            </Text>
          </View>
          {!showGrowthClosed && growthBox}
          {synergyChipsStrip}
          <TactilePressable onPress={() => { setTaps(t => t + 1); band.audition(weapon.id); }} translateY={BTN_PRESS.smallTranslateY} style={st.sound} hitSlop={HIT_SLOP_4} accessibilityRole="button" accessibilityLabel={`Hear ${weapon.name}`} testID={`weapon-explainer-sound-${weapon.id}`}>
            <PaperTextureLayer tone="cream" opacity={0.34} blendMode="multiply" borderRadius={8} />
            <CraftIcon name="speaker" size={18} />
            <Text style={rowTextStyle}><Text style={st.rowTitle}>{taps > 0 ? 'Playing: ' : 'Hear it: '}</Text>{INSTRUMENT_NAMES[voice.inst]}. {voice.why}</Text>
          </TactilePressable>
          {evolutionMode === 'preview' && orderedOptions.length > 0 && renderEvoList(false, `weapon-explainer-evo-preview-${weapon.id}`, false)}
        </View>
      </AnimatedDisclosure>
      {showFullSelect && renderEvoList(true, `weapon-explainer-evo-selector-${weapon.id}`, true)}
      {showFullPreview && renderEvoList(false, `weapon-explainer-evo-preview-${weapon.id}`, false)}
    </>
  );

  const rootTestId = testID ?? `weapon-explainer-${weapon.id}`;
  if (flat) return <View style={[st.cardFlat, style]} testID={rootTestId}>{primaryBody}{belowFoldBody}</View>;
  if (useTornBottom) {
    return (
      <View style={[st.tornHost, style]} testID={rootTestId}>
        <PaperSurface tone="cream" stitched stitchInset={4} stitchColor="rgba(184, 158, 122, 0.44)" foldCrease tornBottom elevation="lg" radius={14} borderColor="#CCB797" contentStyle={st.cardInnerTorn}>{primaryBody}</PaperSurface>
        {belowFoldBody}
      </View>
    );
  }
  return (
    <PaperSurface testID={rootTestId} tone="cream" stitched stitchInset={4} stitchColor="rgba(184, 158, 122, 0.36)" foldCrease curledCorner="br" elevation="md" radius={14} borderColor="#CBB592" style={style} contentStyle={st.cardInner}>
      {primaryBody}{belowFoldBody}
    </PaperSurface>
  );
};

const EvoOptionCard: React.FC<{
  option: WeaponEvolutionVM; equipped: boolean; highlighted?: boolean; triggerHighlighted?: boolean;
  activeFilterAttrs?: ReadonlySet<SynergyAttrId>; interactive: boolean; reduced: boolean;
  textScale: number; evoCounter?: number;
  swapDiff?: WeaponSwapDiffVM | null; isPrimarySwapTarget?: boolean;
  swapSpotlightEnabled?: boolean; evolutionScrollRef?: React.RefObject<ScrollView | null>;
  onSelect?: () => void; onLongPressFeedback?: () => void;
  onPressSynergyTag?: (attr: SynergyAttrId) => void;
}> = ({
  option, equipped, highlighted = false, triggerHighlighted = false, activeFilterAttrs, interactive, reduced,
  textScale, evoCounter, swapDiff, isPrimarySwapTarget = false, swapSpotlightEnabled = true, evolutionScrollRef,
  onSelect, onLongPressFeedback, onPressSynergyTag,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const animStyle = useRisingScalePop(equipped ? 1 : 0, !reduced, { peak: SCALE.pop, duration: MS.feedback, easing: EASE.enter, spring: SPRING.snappy });
  const isInteractiveRadio = interactive && Boolean(onSelect);
  const hasFilter = Boolean(activeFilterAttrs && activeFilterAttrs.size > 0);
  const showSynergyStrip = option.synergyEdges.length > 0 && (detailsOpen || hasFilter);
  const synergyStrip = showSynergyStrip ? (
    <View style={st.evoSynergyRow}>
      {option.synergyEdges.map(edge => (
        <SynergyTagPill
          key={`${edge.edgeRole}-${edge.id}`} id={edge.id} icon={edge.icon} label={edge.label} roleLabel={edge.roleLabel} edgeRole={edge.edgeRole}
          color={edge.color} compact isFilterMatch={Boolean(activeFilterAttrs?.has(edge.id))} testID={`evo-synergy-chip-${option.id}-${edge.id}`}
          accessibilityHint="Filter Armory by this Synergy" onPress={onPressSynergyTag ? () => { sfx('click'); onPressSynergyTag(edge.id); } : undefined}
        />
      ))}
    </View>
  ) : null;

  return (
    <Animated.View style={[st.evoCard, equipped && st.evoCardActive, highlighted && !triggerHighlighted && st.evoCardHighlighted, triggerHighlighted && st.evoCardTriggerHighlighted, animStyle]}>
      <PressOrView
        testID={`evo-option-${option.id}`} onPress={isInteractiveRadio ? onSelect : undefined} onLongPress={onLongPressFeedback} delayLongPress={900}
        accessibilityRole={isInteractiveRadio ? 'radio' : undefined} accessibilityState={isInteractiveRadio ? { checked: equipped } : undefined}
        accessibilityLabel={isInteractiveRadio ? `${option.name} evolution: ${option.summary} Trigger: ${option.conditionFull}. ${equipped ? 'Active' : 'Tap to equip'}` : undefined}
      >
        <View style={st.evoMainContent}>
          <View style={st.evoCardTop}>
            <View style={[st.evoIconBox, equipped && { backgroundColor: PAPER.gold, borderColor: PAPER.goldEdge }]}>
              <Icon name={option.icon} size={16} color={INK} noShadow />
            </View>
            <View style={[FLEX_MIN, { gap: 2 }]}>
              <View style={st.evoTitleRow}>
                <Text style={[st.evoName, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>{option.name}</Text>
                {(highlighted || triggerHighlighted) && (
                  <View style={[st.evoFilterMatchPill, triggerHighlighted && st.evoTriggerMatchPill]} testID={`evo-filter-match-${option.id}`}>
                    <CraftIcon name={triggerHighlighted ? 'target' : 'chain-link'} size={11} />
                    <Text style={st.evoFilterMatchText}>{triggerHighlighted ? 'TRIGGER' : 'FILTER MATCH'}</Text>
                  </View>
                )}
              </View>
              {swapDiff && swapDiff.targetScope === 'evo_condition' ? (
                isPrimarySwapTarget ? (
                  <SpotlightTarget
                    id="weapon-swap-diff"
                    enabled={swapSpotlightEnabled}
                    scrollRef={evolutionScrollRef}
                  >
                    <WeaponSwapDiff
                      diff={swapDiff}
                      variant="compact"
                      showEyebrow={false}
                      showPowerBadge
                      testID="weapon-swap-diff"
                    />
                  </SpotlightTarget>
                ) : (
                  <WeaponSwapDiff
                    diff={swapDiff}
                    variant="compact"
                    showEyebrow={false}
                    showPowerBadge
                    testID={`evo-swap-diff-${option.id}`}
                  />
                )
              ) : (
                <View style={[st.evoMetaRow, triggerHighlighted && st.evoMetaRowHighlighted]} testID={triggerHighlighted ? `evo-trigger-match-${option.id}` : undefined}>
                  <CraftIcon name="target" size={13} />
                  <Text style={[st.evoCond, triggerHighlighted && st.evoCondHighlighted, scaledLine(12, textScale, 1.35)]} numberOfLines={2}>{option.conditionFull}</Text>
                </View>
              )}
            </View>
            <View style={st.evoRightCol}>
              {equipped ? <View style={st.evoActiveBadge} testID={`evo-active-${option.id}`}><Text style={st.evoActiveText}>ACTIVE</Text></View>
                : isInteractiveRadio ? <View style={st.evoSelectPill}><Text style={st.evoSelectText}>EQUIP</Text></View> : null}
              {option.oneShot ? <View style={st.evoLifecyclePill} testID={`evo-oneshot-${option.id}`}><CraftIcon name="flame" size={12} /><Text style={st.evoOneShotText}>One-Shot</Text></View>
                : option.permanent ? <View style={st.evoLifecyclePill} testID={`evo-permanent-${option.id}`}><Icon name="various-artists/infinity" size={11} color="#5B21B6" noShadow /><Text style={st.evoPermText}>Permanent</Text></View>
                : option.durationSec !== null ? <View style={st.evoDurRow}><CraftIcon name="stopwatch" size={12} /><Text style={st.evoDurText}>{option.durationSec}s</Text></View> : null}
            </View>
          </View>
          {swapDiff && swapDiff.targetScope === 'evo_rule' ? (
            isPrimarySwapTarget ? (
              <SpotlightTarget
                id="weapon-swap-diff"
                enabled={swapSpotlightEnabled}
                scrollRef={evolutionScrollRef}
              >
                <WeaponSwapDiff
                  diff={swapDiff}
                  variant="compact"
                  showEyebrow={false}
                  showPowerBadge
                  testID="weapon-swap-diff"
                />
              </SpotlightTarget>
            ) : (
              <WeaponSwapDiff
                diff={swapDiff}
                variant="compact"
                showEyebrow={false}
                showPowerBadge
                testID={`evo-swap-diff-${option.id}`}
              />
            )
          ) : (
            <Text testID={`evo-summary-${option.id}`} style={[st.evoEffect, scaledLine(13, textScale, 1.4)]}>
              {option.summary}
            </Text>
          )}
        </View>
      </PressOrView>
      <View style={st.evoFooterRow}>
        <View style={FLEX_MIN}>{!detailsOpen && synergyStrip}</View>
        <TactilePressable
          testID={`evo-details-toggle-${option.id}`}
          onPress={() => { sfx('click'); setDetailsOpen(v => !v); }}
          translateY={BTN_PRESS.smallTranslateY}
          hitSlop={HIT_SLOP_4}
          accessibilityRole="button"
          accessibilityState={{ expanded: detailsOpen }}
          accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} details for ${option.name}`}
          style={[st.evoDetailsBtn, st.caretBtnRow]}
        >
          <Text style={st.evoDetailsBtnText}>{detailsOpen ? 'Hide details' : 'Details'}</Text>
          <RotatingCaret open={detailsOpen} size={11} color={PAPER.teal} />
        </TactilePressable>
      </View>
      <AnimatedDisclosure visible={detailsOpen} travelY={6}>
        <View style={st.evoDetailsBox} testID={`evo-details-${option.id}`}>
          <Text style={st.exactDescLabel}>EXACT DETAILS</Text>
          <EvoRichText text={option.effectText} evoCounter={evoCounter} evoScaling={option.evoScaling} style={[st.exactDescText, scaledLine(12.5, textScale, 1.42)]} />
          {synergyStrip}
        </View>
      </AnimatedDisclosure>
    </Animated.View>
  );
};

const LiveEvolutionCard: React.FC<{
  live: EvolutionLiveStateVM; evoCounter?: number; swapDiff?: WeaponSwapDiffVM | null; textScale: number; onLongPressFeedback?: () => void;
}> = ({ live, evoCounter, swapDiff, textScale, onLongPressFeedback }) => {
  const reducedMotion = useReducedMotion();
  const [detailsOpen, setDetailsOpen] = useState(false);
  const vm = resolveLiveEvoDisplay(live, 'card');
  const targetRatio = Math.max(0.02, Math.min(1, vm.ratio));
  const fillScale = useSharedValue(targetRatio);
  useEffect(() => {
    if (reducedMotion) { cancelAnimation(fillScale); fillScale.value = targetRatio; return; }
    fillScale.value = withTiming(targetRatio, { duration: MS.move, easing: EASE.enterSoft });
    return () => cancelAnimation(fillScale);
  }, [targetRatio, reducedMotion, fillScale]);
  const fillAnimStyle = useAnimatedStyle(() => ({ transform: [{ scaleX: fillScale.value }] }));
  return (
    <View style={[st.liveEvoCard, vm.isActive && st.liveEvoActive, vm.isAlmost && st.liveEvoAlmost]} testID={`weapon-explainer-live-evo-${live.weaponId}`}>
      <PressOrView onLongPress={onLongPressFeedback} delayLongPress={900} style={{ gap: 5 }}>
        <View style={st.liveEvoHead}>
          <Icon name={live.icon} size={16} color={INK} noShadow />
          <Text style={[st.evoName, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>{live.evolutionName}</Text>
          <View style={[st.liveEvoPill, vm.isActive && { backgroundColor: COLORS.actionYellow }, vm.isAlmost && { backgroundColor: '#FDE68A' }]}>
            <Text style={st.liveEvoPillText}>{vm.badgeText}</Text>
          </View>
        </View>
        <Text style={[st.evoCond, scaledLine(12, textScale, 1.35)]}>{vm.progressLine}</Text>
        <View style={st.liveTrack}><Animated.View style={[st.liveFill, { backgroundColor: vm.barColor }, fillAnimStyle]} /></View>
        {swapDiff && swapDiff.targetScope === 'evo_condition' && (
          <WeaponSwapDiff diff={swapDiff} variant="compact" showEyebrow={false} showPowerBadge={false} />
        )}
        {swapDiff && swapDiff.targetScope === 'evo_rule' ? (
          <WeaponSwapDiff diff={swapDiff} variant="compact" showEyebrow={false} showPowerBadge={false} />
        ) : (
          <Text testID={`live-evo-summary-${live.weaponId}`} style={[st.evoEffect, scaledLine(13, textScale, 1.4)]}>{live.summary ?? live.effectText}</Text>
        )}
      </PressOrView>
      <View style={st.evoFooterRow}>
        <View style={FLEX_MIN}>
          {vm.isActive && vm.isPermanent ? (
            <View style={st.liveFooterRow}>
              <Icon name="various-artists/infinity" size={11} color="#5B21B6" noShadow />
              <Text style={st.liveCountText}>Permanent · Stays active all fight{vm.tier > 1 ? ` · Boosted ${vm.tier - 1}×` : ''}</Text>
            </View>
          ) : live.triggersThisFight > 0 ? <Text style={st.liveCountText}>Triggered {live.triggersThisFight}× this fight{vm.isOneShot ? ' · One-Shot finisher' : ''}</Text> : null}
        </View>
        <TactilePressable
          testID={`live-evo-details-toggle-${live.weaponId}`}
          onPress={() => { sfx('click'); setDetailsOpen(v => !v); }}
          translateY={BTN_PRESS.smallTranslateY}
          hitSlop={HIT_SLOP_4}
          accessibilityRole="button"
          accessibilityState={{ expanded: detailsOpen }}
          accessibilityLabel={`${detailsOpen ? 'Hide' : 'Show'} exact details for ${live.evolutionName}`}
          style={[st.evoDetailsBtn, st.caretBtnRow]}
        >
          <Text style={st.evoDetailsBtnText}>{detailsOpen ? 'Hide details' : 'Details'}</Text>
          <RotatingCaret open={detailsOpen} size={11} color={PAPER.teal} />
        </TactilePressable>
      </View>
      <AnimatedDisclosure visible={detailsOpen} travelY={6}>
        <View style={st.evoDetailsBox} testID={`live-evo-details-${live.weaponId}`}>
          <Text style={st.exactDescLabel}>EXACT DETAILS</Text>
          <EvoRichText text={live.effectText} evoCounter={evoCounter} evoScaling={live.evoScaling} style={[st.exactDescText, scaledLine(12.5, textScale, 1.42)]} />
        </View>
      </AnimatedDisclosure>
    </View>
  );
};

const st = StyleSheet.create({
  cardInner: { position: 'relative', padding: 11, gap: 6 },
  cardInnerTorn: { position: 'relative', paddingHorizontal: 11, paddingTop: 11, paddingBottom: 9, gap: 6 },
  tornHost: { gap: 6 }, tornBelowFold: { gap: 7, paddingTop: 1 },
  cardFlat: { backgroundColor: 'transparent', borderRadius: 0, borderWidth: 0, borderBottomWidth: 0, padding: 0, gap: 7 },
  head: { ...ROW, gap: 9 },
  autoNote: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal, marginTop: 1 },
  nameRow: { ...ROW, gap: 6 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: PAPER.ink },
  badge: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink, backgroundColor: PAPER.gold, borderRadius: 6, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 6, paddingVertical: 1.5, overflow: 'hidden' },
  tags: { ...ROW, gap: 6 },
  role: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: '#756454' },
  caretBtn: { ...CENTER, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 7, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#D6C4A8', flexShrink: 0 },
  caretBtnRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  caret: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal },
  what: { fontFamily: BODY_FONT, fontSize: 13, lineHeight: 17.5, fontWeight: '600', color: PAPER.ink, marginTop: 4 },
  whatInMatchBox: { marginTop: 0 },
  swapDiffBody: { marginTop: 6 },
  swapDiffInMatchBox: { marginTop: 0 },
  closedEvoSwapGroup: { gap: 5 },
  baseMatchBox: paperBox('#EAF6F2', PAPER.teal, 10, { marginTop: 6, paddingHorizontal: 10, paddingVertical: 8, gap: 4 }),
  baseMatchHead: { ...ROW, gap: 6 },
  baseFilterMatchPill: { ...ROW, gap: 3, backgroundColor: PAPER.teal, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  baseFilterMatchText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  baseMatchLabel: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  synergyStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  synergyChip: { ...ROW, gap: 4, borderRadius: 999, borderWidth: 1.25, paddingHorizontal: 9, paddingVertical: 2.5, ...PAPER_SHADOW.sm },
  dashedBorder: { borderStyle: 'dashed' }, borderW175: { borderWidth: 1.75 }, borderW2: { borderWidth: 2 },
  borderB2: { borderBottomWidth: 2 }, borderB25: { borderBottomWidth: 2.5 },
  synergyChipLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900' },
  synergySwapPlus: { fontSize: 11, fontWeight: '900' },
  synergyRoleMicro: { fontSize: 11, fontWeight: '900', color: '#B45309', letterSpacing: 0.2 },
  mirrorSourceChip: paperPill('#D2EFE6', PAPER.teal, { gap: 4, paddingHorizontal: 8, paddingVertical: 2.5, maxWidth: '100%' }),
  mirrorSourceText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: PAPER.teal },
  mirrorWarnChip: paperPill('#FDE8B0', PAPER.goldDark, { gap: 4, paddingHorizontal: 8, paddingVertical: 2.5, maxWidth: '100%' }),
  mirrorWarnText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#7C4B08' },
  closedEvoBar: { ...ROW, gap: 6, borderRadius: 9, borderWidth: 1.5, paddingHorizontal: 9, paddingVertical: 6, overflow: 'hidden' },
  closedEvoBarArmed: { backgroundColor: '#F3ECF9', borderColor: '#B397D6' },
  closedEvoBarLocked: { backgroundColor: PAPER.creamDeep, borderColor: '#CEBC9E', borderStyle: 'dashed' },
  closedEvoBarFilterMatch: { borderColor: PAPER.teal, borderWidth: 2 },
  closedEvoText: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: PAPER.ink },
  closedEvoName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5B21B6' },
  closedEvoLockedText: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted },
  closedEvoSwitch: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#6D28D9' },
  filterMatchMini: { backgroundColor: PAPER.teal, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  filterMatchMiniText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  evoSection: { gap: 6, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8', paddingTop: 6 },
  evoSectionTorn: { borderTopWidth: 0, paddingTop: 1 },
  evoSpotlightGroup: { gap: 5 }, evoSectionHead: { ...ROW },
  evoSectionTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#4C2A85' },
  evoOptionList: { gap: 8 }, evoMainContent: { gap: 6 },
  evoCard: paperShadowBox(PAPER.cream, '#D6C4A8', 11, { borderBottomColor: '#C2AE8E', padding: 10, gap: 6 }),
  evoCardActive: { backgroundColor: '#FFF6D6', borderColor: PAPER.goldEdge, borderWidth: 2, borderBottomWidth: 3.5 },
  evoCardHighlighted: { borderColor: PAPER.teal, borderWidth: 2, backgroundColor: '#EAF6F2' },
  evoCardTriggerHighlighted: { borderColor: '#7C3AED', borderWidth: 2, backgroundColor: '#F5F0FF' },
  evoCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  evoIconBox: { ...CENTER, width: 30, height: 30, borderRadius: 8, borderWidth: 1.25, borderColor: '#C7B6E0', backgroundColor: PAPER.lavenderBanner },
  evoTitleRow: { ...ROW, gap: 5, flexWrap: 'wrap' },
  evoName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  evoFilterMatchPill: { ...ROW, gap: 2.5, backgroundColor: PAPER.teal, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  evoTriggerMatchPill: { backgroundColor: '#6D28D9' },
  evoFilterMatchText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  evoLifecyclePill: { ...ROW, gap: 3, paddingHorizontal: 2, paddingVertical: 1 },
  evoOneShotText: { fontSize: 11, fontWeight: '800', color: PAPER.crimsonDark, letterSpacing: 0.1 },
  evoPermText: { fontSize: 11, fontWeight: '700', color: '#5B21B6', letterSpacing: 0.1 },
  evoMetaRow: { ...ROW, gap: 4, marginTop: 1 },
  evoMetaRowHighlighted: { alignSelf: 'flex-start', maxWidth: '100%', backgroundColor: '#EDE9FE', borderRadius: 7, borderWidth: 1, borderColor: '#A78BFA', paddingHorizontal: 7, paddingVertical: 2.5, marginTop: 2 },
  evoCond: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '800', color: '#542B8C' },
  evoCondHighlighted: { color: '#4C1D95', fontWeight: '900' },
  evoRightCol: { alignItems: 'flex-end', gap: 4 },
  evoActiveBadge: paperBox(PAPER.gold, PAPER.goldEdge, 6, { paddingHorizontal: 7, paddingVertical: 2 }),
  evoActiveText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  evoSelectPill: paperBox(PAPER.creamDeep, PAPER.kraftRim, 6, { borderBottomWidth: 2, paddingHorizontal: 7, paddingVertical: 2 }),
  evoSelectText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  evoDurRow: { ...ROW, gap: 2 }, evoDurText: { ...TABULAR, fontSize: 11, fontWeight: '800', color: PAPER.inkMuted },
  evoEffect: { fontFamily: BODY_FONT, fontSize: 13, fontWeight: '600', color: PAPER.ink, lineHeight: 18.5 },
  evoFooterRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 2 },
  evoDetailsBtn: { paddingHorizontal: 8, paddingVertical: 3.5, borderRadius: 999, backgroundColor: PAPER.creamDeep, borderWidth: 1, borderColor: '#CEBC9E', flexShrink: 0 },
  evoDetailsBtnText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.teal },
  evoDetailsBox: paperBox(PAPER.creamDeep, '#CEBC9E', 9, { borderWidth: 1.25, borderStyle: 'dashed', paddingHorizontal: 9, paddingVertical: 7, gap: 6 }),
  exactDescBox: paperBox(PAPER.creamDeep, '#CEBC9E', 9, { borderWidth: 1.25, borderStyle: 'dashed', paddingHorizontal: 10, paddingVertical: 7.5, gap: 3 }),
  exactDescLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: PAPER.inkMuted },
  exactDescText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '600', color: PAPER.ink, lineHeight: 18 },
  evoSynergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  evoSynPill: { ...ROW, gap: 3, borderRadius: 999, borderWidth: 1, paddingHorizontal: 7, paddingVertical: 2 },
  evoSynText: { flexShrink: 1, fontSize: 11, fontWeight: '900' },
  liveEvoCard: paperBox('#F3ECF9', '#8E62B8', 11, { borderStyle: 'dashed', padding: 10, gap: 5 }),
  liveEvoActive: { backgroundColor: '#FFF6D6', borderColor: PAPER.goldEdge, borderStyle: 'solid' },
  liveEvoAlmost: { backgroundColor: '#FDE8B0', borderColor: PAPER.goldDark },
  liveEvoHead: { ...ROW, gap: 6 },
  liveEvoPill: paperPill(PAPER.lavenderBanner, '#7C3AED', { marginLeft: 'auto', paddingHorizontal: 8, paddingVertical: 1.5 }),
  liveEvoPillText: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  liveTrack: { height: 7, borderRadius: 4, backgroundColor: '#DFD2BC', overflow: 'hidden' },
  liveFill: FILL_LEFT,
  liveFooterRow: { ...ROW, gap: 4 },
  liveCountText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#5B21B6' },
  scalingBox: paperBox('#EAF4EF', PAPER.teal, 9, { marginTop: 4, borderWidth: 1.25, borderStyle: 'dashed', paddingHorizontal: 8, paddingVertical: 5.5, gap: 2.5 }),
  scalingHead: { ...ROW, gap: 5 },
  scalingTitle: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.9, color: PAPER.teal },
  growthTierDots: { ...ROW, gap: 3, flexShrink: 0 },
  growthTierPip: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1, borderColor: 'rgba(54, 41, 32, 0.32)' },
  growthTierBronze: { backgroundColor: '#CD7F32' }, growthTierSilver: { backgroundColor: '#CBD5E1' }, growthTierGold: { backgroundColor: '#E8B84A' },
  growthEntry: { gap: 2 },
  growthText: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.ink, opacity: 0.92 },
  growthActiveText: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal },
  counterAlert: paperBox(PAPER.roseBanner, PAPER.crimson, 9, { ...ROW, gap: 6, marginTop: 8, paddingHorizontal: 9, paddingVertical: 6 }),
  counterAlertText: { flex: 1, flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: '800', color: PAPER.crimsonDark },
  result: paperBox(PAPER.creamDeep, '#D6C4A8', 9, { marginTop: 8, borderWidth: 1, padding: 9, gap: 3 }),
  resultLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: PAPER.inkMuted },
  resultText: { fontSize: 14, fontWeight: '700', color: PAPER.ink },
  track: { height: 6, borderRadius: 3, backgroundColor: '#DFD2BC', overflow: 'hidden', marginTop: 2 },
  bar: { ...FILL_LEFT, backgroundColor: PAPER.terracotta },
  more: { gap: 10, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8', paddingTop: 10 },
  moreTorn: { borderTopWidth: 0, paddingTop: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  mark: { ...CENTER, width: 28, height: 28, borderRadius: 8, borderWidth: 1.5, backgroundColor: PAPER.cream },
  rowText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, color: PAPER.ink },
  rowTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900' },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  number: paperBox(PAPER.creamDeep, '#CEBC9E', 9, { borderWidth: 1.25, borderStyle: 'dashed', paddingHorizontal: 10, paddingVertical: 6, minWidth: 92 }),
  numberHead: { ...ROW, gap: 4 },
  numberValue: { ...TABULAR, fontFamily: MONO_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink },
  upgradeNextTag: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: '900', color: PAPER.teal, backgroundColor: '#D2EFE6', borderRadius: 4, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' },
  tierTag: { fontSize: 11, fontWeight: '900', color: '#7C4B08', backgroundColor: '#FDE8B0', borderRadius: 4, paddingHorizontal: 4, paddingVertical: 1, overflow: 'hidden' },
  numberLabel: { fontSize: 11, color: PAPER.inkMuted },
  sound: paperShadowBox(PAPER.creamDeep, '#CEBC9E', 9, { ...ROW, position: 'relative', gap: 8, borderWidth: 1.25, padding: 10, minHeight: 44, overflow: 'hidden' }),

  // Swap Lens bar + inline compatible-Lens drawer
  swapLensSection: { gap: 6, minWidth: 0 },
  swapLensBarRow: { flexDirection: 'row', alignItems: 'center', gap: 6, minWidth: 0 },
  swapLensBar: {
    flex: 1,
    minWidth: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#5EEAD4',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 34,
  },
  swapLensBarEquipped: {
    backgroundColor: '#CCFBF1',
    borderColor: '#0F766E',
  },
  swapLensBarMuted: {
    backgroundColor: PAPER.creamDeep,
    borderColor: '#D6C4A8',
  },
  swapLensBarText: { flex: 1, flexShrink: 1, minWidth: 0, fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: INK },
  swapLensBarTextMuted: { color: '#78716C' },
  swapLensBarStrong: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#0F766E' },
  swapLensSlotPill: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 5.5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  swapLensSlotPillText: {
    fontSize: 11,
    fontWeight: '900',
    color: '#0F766E',
    fontVariant: ['tabular-nums'],
  },
  swapLensCaret: { fontSize: 11, fontWeight: '900', color: '#0F766E', flexShrink: 0 },
  swapLensQuickRemoveBtn: {
    backgroundColor: '#FEE2E2',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#DC2626',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 34,
    justifyContent: 'center',
    flexShrink: 0,
  },
  swapLensQuickRemoveText: { fontSize: 11, fontWeight: '900', color: '#991B1B' },
  lensDrawer: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    padding: 8,
    gap: 7,
    minWidth: 0,
  },
  lensDrawerHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 4,
  },
  lensDrawerTitle: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.7,
    color: '#0F766E',
    flexShrink: 1,
  },
  lensDrawerFree: { fontSize: 11, fontWeight: '800', color: '#065F46' },
  lensOptionCard: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: '#D6C4A8',
    padding: 8,
    gap: 6,
    minWidth: 0,
  },
  lensOptionCardEquipped: {
    borderColor: '#0F766E',
    backgroundColor: '#F0FDFA',
  },
  lensOptionTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    minWidth: 0,
  },
  lensOptionIcon: {
    width: 28,
    height: 28,
    borderRadius: 7,
    borderWidth: 1.5,
    backgroundColor: '#F0FDFA',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  lensOptionTitleCol: { flex: 1, minWidth: 0, gap: 1 },
  lensOptionName: { fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: INK, flexShrink: 1 },
  lensOptionMeta: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#57534E', flexShrink: 1 },
  lensActionBtn: {
    backgroundColor: '#0F766E',
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 9,
    paddingVertical: 5,
    minHeight: 30,
    justifyContent: 'center',
    flexShrink: 0,
  },
  lensActionBtnRemove: {
    backgroundColor: '#FEE2E2',
    borderColor: '#DC2626',
  },
  lensActionBtnDisabled: {
    backgroundColor: '#E7E5E4',
    borderColor: '#A8A29E',
  },
  lensActionBtnText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite },
  lensActionBtnTextRemove: { color: '#991B1B' },
  lensActionBtnTextDisabled: { color: '#78716C' },

  // Gold Summit Blueprint ON/OFF row
  blueprintRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
    paddingHorizontal: 8,
    paddingVertical: 6,
    minHeight: 38,
    minWidth: 0,
  },
  blueprintRowActive: {
    backgroundColor: '#FEF3C7',
    borderColor: '#D97706',
    borderWidth: 2,
  },
  blueprintTextCol: { flex: 1, minWidth: 0, gap: 1 },
  blueprintTitle: { fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: '#92400E', flexShrink: 1 },
  blueprintSub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: '#78350F', flexShrink: 1 },
  blueprintTogglePill: {
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#B45309',
    backgroundColor: COLORS.canvasWhite,
    paddingHorizontal: 9,
    paddingVertical: 3,
    flexShrink: 0,
  },
  blueprintTogglePillOn: {
    backgroundColor: '#D97706',
    borderColor: INK,
  },
  blueprintToggleText: { fontSize: 11, fontWeight: '900', color: '#92400E', letterSpacing: 0.4 },
  blueprintToggleTextOn: { color: COLORS.canvasWhite },
});

export default WeaponExplainer;
