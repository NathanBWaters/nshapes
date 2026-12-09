/**
 * One weapon, explained. THE SOLE weapon description card across NShapes
 * (Armory, LevelPreview, In-Fight Inspect, FightReplay, BattleHistory,
 * BattleDamageStory, and every Starfall Summit offer/shop/build screen).
 *
 * Closed: avatar, name/level, kind/role, full-sentence description, 1–3
 * color-coded Synergy Graph tag chips (glowing teal when linked to your belt),
 * and a 1-line Equipped Evolution bar.
 * Expanded (or inline when `showEvolutionsWhenClosed`): 1-of-3 Per-Weapon Timed
 * Evolution radio selector (1-tap equip + audio motif + locked Bounty jump),
 * Synergy scaling hooks, 2s animated `WeaponDemoClip`, play tips, numbers, and
 * instrument audition.
 */
import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View, type ScrollView, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Defs, LinearGradient, Path, Rect, Stop, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import { WeaponAvatar } from '@/components/weapons';
import { CraftIcon, PaperRibbon, PaperSurface } from '@/components/papercraft';
import { band, sfx } from '@/audio';
import { INSTRUMENT_NAMES } from '@/audio/instruments';
import { weaponVoice } from '@/audio/voices';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { Weapon } from '@/types';
import { useColorblind } from '@/utils/cardColors';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { EASE, MS, SCALE, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { SynergyAttrId, SynergyEdgeRole, WeaponGrowthDef } from '../types';
import { UNDERSTUDY_ID } from '../data/adventureWeapons';
import { armoryBaseWeapon, getArmoryWeapon, weaponLevelSuffix } from '../data/armory';
import { weaponGuide } from '../data/weaponGuide';
import { WEAPON_GROWTH, growthKey, growthText, type GrowthState } from '../data/weaponGrowth';
import { WEAPON_ROLES, weaponRole } from '../data/weaponRoles';
import {
  BASE_BUILD,
  formatStat,
  weaponStatDefs,
  weaponStatLines,
  type WeaponBuild,
  type WeaponStatDef,
} from '../data/weaponStats';
import {
  weaponLevelDiff,
  type WeaponStatDelta,
} from '../ui/weaponUpgradeDiff';
import { bracketParam } from '../data/weapons/schema';
import type { ActiveWeaponCounter } from '../engine/fight';
import {
  buildWeaponEvolutionsForWeapon,
  buildWeaponSynergyTags,
  isLiveEvoPermanent,
  type EvolutionLiveStateVM,
  type HintSaveContext,
  type WeaponEvolutionVM,
} from '../ui/evolutionViewModel';
import { SpotlightTarget } from '@/spotlight';
import { useItemFeedback } from '@/feedback/FeedbackContext';
import LockedEvolutionCard, { SummitLockedEvolutionsCard } from './LockedEvolutionCard';
import { INK } from './ui';
import WeaponDemoClip from './WeaponDemoClip';
import { WeaponUpgradePreviewStrip } from './WeaponUpgradeDelta';

export type WeaponExplainerEvoMode = 'select' | 'live' | 'preview' | 'none';
export type EvolutionUnlockContext = 'adventure' | 'summit';

const EDGE_ROLE_COLORS: Readonly<Record<SynergyEdgeRole, { text: string; bg: string; border: string }>> = {
  enabler: { text: '#0F766E', bg: '#CCFBF1', border: '#0F766E' },
  payoff: { text: '#4338CA', bg: '#E0E7FF', border: '#4F46E5' },
  anti: { text: '#B45309', bg: '#FEF3C7', border: '#D97706' },
};

const solidSynergyFill = (id: SynergyAttrId, fallbackColor: string): string =>
  id === 'destruction' ? '#E68448' : fallbackColor;

const solidSynergyBorder = (id: SynergyAttrId, fallbackColor: string): string =>
  id === 'destruction' ? '#CA6B34' : fallbackColor;

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_PATH = isSvgEl(Svg) && isSvgEl(Path);
const HAS_SVG_FOLD =
  isSvgEl(Svg) && isSvgEl(Rect) && isSvgEl(Defs) && isSvgEl(LinearGradient) && isSvgEl(Stop);

/** Whisper-soft sunlit vertical paper-fold shading (zero sharp hairline). */
const PaperFoldGradient: React.FC = () => {
  const rawId = useId();
  const foldId = `we-fold-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  if (!HAS_SVG_FOLD) return null;
  return (
    <View pointerEvents="none" style={st.paperFoldWrap}>
      <Svg width="100%" height="100%" viewBox="0 0 44 100" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id={foldId} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor="#9B7D55" stopOpacity="0" />
            <Stop offset="0.34" stopColor="#9B7D55" stopOpacity="0.025" />
            <Stop offset="0.48" stopColor="#8E6F46" stopOpacity="0.06" />
            <Stop offset="0.56" stopColor="#FFFDF5" stopOpacity="0.22" />
            <Stop offset="0.78" stopColor="#FFFDF5" stopOpacity="0.04" />
            <Stop offset="1" stopColor="#9B7D55" stopOpacity="0" />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="44" height="100" fill={`url(#${foldId})`} />
      </Svg>
    </View>
  );
};

export interface WeaponExplainerProps {
  weapon: Weapon;
  /** Level and tuning, for the numbers (defaults to level 1, untuned) */
  build?: WeaponBuild;
  /** A small label on the right of the name: "Equipped", "Preview"… */
  badge?: string;
  /** After a fight or on a match breakdown: what it did, in words, share bar (0..1), and optional section label */
  result?: { text: string; share?: number; label?: string };
  /** In a fight: how far the weapon has grown so far */
  growth?: GrowthState;
  /** Label prefix for active growth stacks (e.g. "Now" during live combat, "End of fight" in replays) */
  growthScopeLabel?: string;
  /** Optional active enemy counter dampening this weapon right now */
  counter?: ActiveWeaponCounter;
  /** Start with "more" open */
  defaultOpen?: boolean;
  /**
   * How per-weapon evolutions render inside this card:
   * - `'select'`: Camp Armory / LevelPreview / SpireBuildModal (1-tap radio equip among 3 evos)
   * - `'live'`: In-fight weapon inspect (live condition progress, Tier + Overcharge bar, trigger count)
   * - `'preview'`: Read-only equipped + 3-evo peek (Spire offers, FightReplay, BattleHistory)
   * - `'none'`: Hide evolution section (e.g., early tutorial before evolutions unlock)
   */
  evolutionMode?: WeaponExplainerEvoMode;
  /** Equipped evolution ID for this weapon */
  equippedEvolutionId?: string | null;
  /** Unlocked evolution IDs for this weapon (Adventure save `unlockedWeaponEvolutions`) */
  unlockedEvolutionIds?: readonly string[];
  /** Treat all 3 evolutions for this weapon as unlocked (e.g., Starfall Summit / sandbox) */
  allEvolutionsUnlocked?: boolean;
  /** How locked evolutions explain their unlock source: Adventure Bounties/Achievements vs Starfall Summit Elites */
  evolutionUnlockContext?: EvolutionUnlockContext;
  /** Live in-fight evolution tracker when `evolutionMode === 'live'` */
  liveEvolution?: EvolutionLiveStateVM | null;
  /** Called immediately on 1-tap selection of an unlocked evolution in `'select'` mode */
  onSelectEvolution?: (weaponId: string, evolutionId: string) => void;
  /** Called when tapping a locked evolution's Bounty unlock pill */
  onJumpToBounty?: (bountyId: string) => void;
  /** Called when tapping any Synergy tag chip (base or evolution) to filter the Armory to that node */
  onPressSynergyTag?: (attr: SynergyAttrId) => void;
  /** True when an active Armory Synergy filter matches this base weapon itself */
  highlightBaseMatch?: boolean;
  /** Evolution IDs matching the active Armory Synergy filter so bridging evolutions pop visually */
  highlightedEvolutionIds?: ReadonlySet<string>;
  /** Expanded set of active Armory Synergy filter nodes so matching base & evolution chips pop visually */
  activeFilterAttrs?: ReadonlySet<SynergyAttrId>;
  /** Synergy attributes active on OTHER belt weapons so matching tags glow teal */
  beltSynergyIds?: ReadonlySet<SynergyAttrId>;
  /** When inspecting an equipped Understudy, its left-neighbor weapon so Synergy tags dynamically mirror it (`null` when in slot 1) */
  mirroredWeapon?: Weapon | null;
  /** Render the 1-of-3 evolution picker immediately even while "more" details are collapsed */
  showEvolutionsWhenClosed?: boolean;
  /** Workshop Evolution Lab tier */
  evolutionLabTier?: number;
  /** Optional Adventure save context for contextual unlock hints */
  saveContext?: HintSaveContext;
  /** Optional Spotlight target id wrapping the Evolutions section header + 1st Evolution card */
  evolutionSpotlightId?: string;
  /** ScrollView ref paired with `evolutionSpotlightId` for auto-scrolling into view */
  evolutionScrollRef?: React.RefObject<ScrollView | null>;
  /** When previewing an upgradeable weapon, highlights the exact stat deltas gained at `upgradeToLevel`. */
  upgradeToLevel?: number;
  /** Suppresses built-in long-press feedback (used inside the Feedback Deck itself). */
  disableFeedbackLongPress?: boolean;
  /** Hide the "Triggers automatically when you match" boilerplate caption (e.g., Camp Armory inspector). */
  hideAutoNote?: boolean;
  /** Strip the outer card frame/border when embedded inside an already-framed bottom sheet or modal. */
  flat?: boolean;
  /** Render an organic hand-torn bottom paper edge with soft cast shadow (defaults true in Summit context). */
  tornBottom?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const roleLabel = (id: string) => WEAPON_ROLES.find(r => r.id === weaponRole(id))?.label ?? '';

const evoLifecycleShortLabel = (
  evo: Pick<WeaponEvolutionVM, 'permanent' | 'oneShot' | 'durationSec'>
): string => {
  if (evo.permanent) return 'Permanent';
  if (evo.oneShot) return 'One-Shot';
  return evo.durationSec ? `${evo.durationSec}s` : 'Permanent';
};

const fmtGrowthNum = (n: number): string => String(Math.round(n * 100) / 100);

const growthCompoundingMult = (def: WeaponGrowthDef, stacks: number): number | null => {
  if (!def.compoundingMult || def.compoundingMult <= 1 || stacks <= 0) return null;
  let mult = 1;
  for (let s = 1; s <= stacks; s++) {
    const delta =
      def.softCap && s > def.softCap.at
        ? 1 + (def.compoundingMult - 1) * def.softCap.slope
        : def.compoundingMult;
    mult *= delta;
  }
  return mult;
};

const formatGrowthActiveSummary = (
  def: WeaponGrowthDef,
  stacks: number,
  statDefs: Record<string, WeaponStatDef> | null,
  scopeLabel: string
): string | null => {
  if (stacks <= 0) return null;
  const parts: string[] = [];
  if (def.stat) {
    for (const [key, perStack] of Object.entries(def.stat)) {
      const total = perStack * stacks;
      if (!total) continue;
      const meta = statDefs?.[key];
      const rawLabel = meta?.label ?? key;
      if (meta?.unit === 's') {
        const cleanLabel = rawLabel.replace(/^seconds\s*/i, '');
        parts.push(cleanLabel ? `+${fmtGrowthNum(total)}s ${cleanLabel}` : `+${fmtGrowthNum(total)}s`);
      } else {
        const unitSuffix = meta?.unit === '%' ? '%' : '';
        parts.push(`+${fmtGrowthNum(total)}${unitSuffix} ${rawLabel}`);
      }
    }
  }
  const mult = growthCompoundingMult(def, stacks);
  if (mult !== null && mult > 1.005) {
    parts.push(`Matches hit ${(Math.round(mult * 100) / 100).toFixed(2)}× harder`);
  }
  const countStr = def.max
    ? `${stacks}/${def.max} ${stacks === 1 ? 'time' : 'times'}`
    : `${stacks} ${stacks === 1 ? 'time' : 'times'}`;
  return parts.length > 0
    ? `${scopeLabel}: ${countStr} (${parts.join(' · ')})`
    : `${scopeLabel}: ${countStr}`;
};

const WeaponExplainer: React.FC<WeaponExplainerProps> = ({
  weapon,
  build: buildProp,
  badge,
  result,
  growth,
  growthScopeLabel = 'Now',
  counter,
  defaultOpen = false,
  evolutionMode = 'preview',
  equippedEvolutionId,
  unlockedEvolutionIds,
  allEvolutionsUnlocked = false,
  evolutionUnlockContext = 'adventure',
  liveEvolution,
  onSelectEvolution,
  onJumpToBounty,
  onPressSynergyTag,
  highlightBaseMatch = false,
  highlightedEvolutionIds,
  activeFilterAttrs,
  beltSynergyIds,
  mirroredWeapon,
  showEvolutionsWhenClosed = false,
  evolutionLabTier = 0,
  saveContext,
  evolutionSpotlightId,
  evolutionScrollRef,
  upgradeToLevel,
  disableFeedbackLongPress = false,
  hideAutoNote = false,
  flat = false,
  tornBottom,
  style,
  testID,
}) => {
  const { openItemFeedback } = useItemFeedback();
  const [open, setOpen] = useState(defaultOpen);
  const [taps, setTaps] = useState(0);
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const reducedMotion = useReducedMotion();

  const build = buildProp ?? BASE_BUILD;
  const guide = weaponGuide(weapon.id);
  const base = armoryBaseWeapon(weapon.id);
  const statDefs = useMemo(() => (base ? weaponStatDefs(base) : null), [base]);
  const stats = base ? weaponStatLines(base, build) : [];
  // Keep the base-rule description strictly aligned with level/tuning (never baking
  // in-fight growth stacks into "base damage"); grown bonuses are shown in IN-FIGHT GROWTH.
  const baseBuilt = useMemo(
    () =>
      base && weapon.id !== UNDERSTUDY_ID && (growth !== undefined || buildProp !== undefined)
        ? getArmoryWeapon(weapon.id, { [weapon.id]: build })
        : undefined,
    [base, weapon.id, growth, buildProp, build]
  );
  const displayDescription = baseBuilt?.description ?? weapon.description;
  const upgradeChangeByKey = useMemo(() => {
    if (!base || upgradeToLevel === undefined || upgradeToLevel <= build.level) {
      return null;
    }
    const diff = weaponLevelDiff(base, build.level, upgradeToLevel, build.tuning);
    const map = new Map<string, WeaponStatDelta>();
    for (const c of diff.changes) map.set(c.key, c);
    return map;
  }, [base, upgradeToLevel, build.level, build.tuning]);
  const voice = weaponVoice(weapon.id);
  const grows = WEAPON_GROWTH[weapon.id] ?? [];

  const mirrorTarget =
    weapon.id === UNDERSTUDY_ID && mirroredWeapon && mirroredWeapon.id !== UNDERSTUDY_ID
      ? mirroredWeapon
      : null;
  const isUnlinkedUnderstudy = weapon.id === UNDERSTUDY_ID && mirroredWeapon === null;
  const synergySourceId = mirrorTarget ? mirrorTarget.id : weapon.id;

  const synergyTags = useMemo(
    () => (isUnlinkedUnderstudy ? [] : buildWeaponSynergyTags(synergySourceId, build.level, beltSynergyIds)),
    [isUnlinkedUnderstudy, synergySourceId, build.level, beltSynergyIds]
  );

  const evoSummary = useMemo(
    () =>
      evolutionMode === 'none'
        ? null
        : buildWeaponEvolutionsForWeapon(weapon.id, {
            equippedEvolutionId,
            unlockedEvolutionIds,
            allUnlocked: allEvolutionsUnlocked,
            colorblind,
            save: saveContext,
            labTier: evolutionLabTier,
          }),
    [
      evolutionMode,
      weapon.id,
      equippedEvolutionId,
      unlockedEvolutionIds,
      allEvolutionsUnlocked,
      colorblind,
      saveContext,
      evolutionLabTier,
    ]
  );

  const unlockedOptions = useMemo(
    () => (evoSummary ? evoSummary.options.filter(o => evoSummary.unlockedSet.has(o.id)) : []),
    [evoSummary]
  );

  const lockedOptions = useMemo(
    () => (evoSummary ? evoSummary.options.filter(o => !evoSummary.unlockedSet.has(o.id)) : []),
    [evoSummary]
  );

  const orderedOptions = useMemo(
    () => [...unlockedOptions, ...lockedOptions],
    [unlockedOptions, lockedOptions]
  );

  const visibleHighlightedEvoIds = useMemo(() => {
    if (!highlightedEvolutionIds || unlockedOptions.length === 0) return undefined;
    const next = new Set<string>();
    for (const opt of unlockedOptions) {
      if (highlightedEvolutionIds.has(opt.id)) next.add(opt.id);
    }
    return next.size > 0 ? next : undefined;
  }, [highlightedEvolutionIds, unlockedOptions]);

  const hasEvolutions = orderedOptions.length > 0;
  const evoSectionTitle =
    lockedOptions.length > 0
      ? `EVOLUTIONS (${unlockedOptions.length}/${orderedOptions.length})`
      : orderedOptions.length === 1
        ? 'EVOLUTION'
        : `EVOLUTIONS (${orderedOptions.length})`;
  const showFullSelect = evolutionMode === 'select' && hasEvolutions && (open || showEvolutionsWhenClosed);
  const showLivePanel = evolutionMode === 'live' && Boolean(liveEvolution);
  const showClosedEvoBar =
    evolutionMode !== 'none' &&
    hasEvolutions &&
    !showFullSelect &&
    !showLivePanel;

  const handleEquipEvolution = (evo: WeaponEvolutionVM) => {
    sfx('confirm');
    if (typeof band?.auditionEvolution === 'function') {
      band.auditionEvolution(evo.id);
    }
    onSelectEvolution?.(weapon.id, evo.id);
  };

  const handleWeaponFeedback = disableFeedbackLongPress
    ? undefined
    : () => {
        sfx('confirm');
        openItemFeedback({
          targetType: 'weapon',
          targetId: weapon.id,
          equippedEvolutionId: evoSummary?.equippedId ?? equippedEvolutionId ?? null,
        });
      };

  const handleEvoFeedback = disableFeedbackLongPress
    ? undefined
    : (evoId: string) => {
        sfx('confirm');
        openItemFeedback({
          targetType: 'evolution',
          targetId: evoId,
          equippedEvolutionId: evoSummary?.equippedId ?? equippedEvolutionId ?? null,
        });
      };

  const useTornBottom = tornBottom ?? evolutionUnlockContext === 'summit';
  const hasBelowFold = Boolean((showFullSelect && evoSummary) || open);

  const primaryBody = (
    <>
      <TouchableOpacity
        onPress={() => setOpen(o => !o)}
        onLongPress={handleWeaponFeedback}
        delayLongPress={900}
        activeOpacity={0.85}
        hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${weapon.name}: ${open ? 'hide' : 'show'} more`}
        testID={`weapon-explainer-toggle-${weapon.id}`}
      >
        <View style={st.head}>
          <WeaponAvatar weapon={weapon} size={40} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <View style={st.nameRow}>
              <Text style={[st.name, { fontSize: scaleText(15.5, textScale) }]} numberOfLines={1}>
                {weapon.name}{weaponLevelSuffix(build.level)}
              </Text>
              {badge && <Text style={st.badge}>{badge}</Text>}
            </View>
            <View style={st.tags}>
              <View style={st.rolePill}>
                <Text style={[st.role, { fontSize: scaleText(11, textScale) }]} numberOfLines={1}>
                  {roleLabel(weapon.id)}
                </Text>
              </View>
            </View>
          </View>
          <View pointerEvents="none" style={st.caretBtn}>
            {HAS_SVG_PATH ? (
              <Svg width={14} height={14} viewBox="0 0 16 16">
                <Path
                  d={open ? 'M 3.5 10.2 L 8 5.6 L 12.5 10.2' : 'M 3.5 5.8 L 8 10.4 L 12.5 5.8'}
                  stroke="#4A382B"
                  strokeWidth={2.2}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  fill="none"
                />
              </Svg>
            ) : (
              <Text style={st.caret}>{open ? '▲' : '▼'}</Text>
            )}
          </View>
        </View>

        {highlightBaseMatch ? (
          <View style={st.baseMatchBox} testID={`weapon-explainer-base-match-${weapon.id}`}>
            <View style={st.baseMatchHead}>
              <View style={st.baseFilterMatchPill} testID={`weapon-base-filter-match-${weapon.id}`}>
                <Icon name="lorc/linked-rings" size={9} color={COLORS.canvasWhite} noShadow />
                <Text style={st.baseFilterMatchText}>FILTER MATCH</Text>
              </View>
              <Text style={st.baseMatchLabel} numberOfLines={1}>Base weapon</Text>
            </View>
            <Text
              style={[
                st.what,
                st.whatInMatchBox,
                {
                  fontSize: scaleText(13, textScale),
                  lineHeight: Math.round(scaleText(13, textScale) * 1.35),
                },
              ]}
              testID={`weapon-explainer-what-${weapon.id}`}
            >
              {displayDescription}
            </Text>
            {guide.kind !== 'always' && !hideAutoNote && (
              <Text style={st.autoNote} testID={`weapon-explainer-auto-${weapon.id}`}>
                Triggers automatically when you match
              </Text>
            )}
          </View>
        ) : (
          <>
            <Text
              style={[
                st.what,
                {
                  fontSize: scaleText(13, textScale),
                  lineHeight: Math.round(scaleText(13, textScale) * 1.35),
                },
              ]}
              testID={`weapon-explainer-what-${weapon.id}`}
            >
              {displayDescription}
            </Text>
            {guide.kind !== 'always' && !hideAutoNote && (
              <Text style={st.autoNote} testID={`weapon-explainer-auto-${weapon.id}`}>
                Triggers automatically when you match
              </Text>
            )}
          </>
        )}

        {counter && (
          <View style={st.counterAlert} testID={`weapon-explainer-counter-${weapon.id}`}>
            <Icon name="lorc/broken-shield" size={14} color="#B91C1C" />
            <Text style={[st.counterAlertText, { fontSize: scaleText(12, textScale) }]}>
              Foe counter (−{counter.reduction}%): {counter.label} reduced from {counter.baseChance}% to {counter.effectiveChance}%.
            </Text>
          </View>
        )}

        {/* Always-visible In-Fight Growth rules & active stacks (omitted cleanly when a weapon has no growth tracks) */}
        {grows.length > 0 && (
          <View style={st.scalingBox} testID={`weapon-explainer-scaling-${weapon.id}`}>
            <View style={st.scalingHead}>
              <Icon name="lorc/tree-branch" size={13} color="#0F766E" noShadow />
              <Text style={st.scalingTitle} numberOfLines={1}>IN-FIGHT GROWTH</Text>
              <View style={st.growthTierDots} pointerEvents="none">
                <View style={[st.growthTierPip, st.growthTierBronze]} />
                <View style={[st.growthTierPip, st.growthTierSilver]} />
                <View style={[st.growthTierPip, st.growthTierGold]} />
              </View>
            </View>
            {grows.map((def, i) => {
              const stacks = growth?.[growthKey(weapon.id, i)]?.stacks ?? 0;
              const activeSummary = formatGrowthActiveSummary(def, stacks, statDefs, growthScopeLabel);
              return (
                <View key={i} style={st.growthEntry}>
                  <Text
                    style={[
                      st.growthText,
                      {
                        fontSize: scaleText(11.5, textScale),
                        lineHeight: Math.round(scaleText(11.5, textScale) * 1.34),
                      },
                    ]}
                  >
                    {growthText(def)}
                  </Text>
                  {activeSummary && (
                    <Text
                      style={[
                        st.growthActiveText,
                        {
                          fontSize: scaleText(11.5, textScale),
                          lineHeight: Math.round(scaleText(11.5, textScale) * 1.32),
                        },
                      ]}
                      testID={`weapon-explainer-growth-active-${weapon.id}`}
                    >
                      {activeSummary}
                    </Text>
                  )}
                </View>
              );
            })}
          </View>
        )}

        {result && (
          <View style={st.result} testID={`weapon-explainer-result-${weapon.id}`}>
            <Text style={st.resultLabel}>{result.label ?? 'THIS FIGHT'}</Text>
            <Text style={[st.resultText, { fontSize: scaleText(14, textScale) }]}>{result.text}</Text>
            {result.share !== undefined && result.share > 0 && (
              <View style={st.track}>
                <View style={[st.bar, { transform: [{ scaleX: Math.max(0.03, Math.min(1, result.share)) }] }]} />
              </View>
            )}
          </View>
        )}
      </TouchableOpacity>

      {base && upgradeToLevel !== undefined && upgradeToLevel > build.level && (
        <WeaponUpgradePreviewStrip
          weapon={base}
          fromLevel={build.level}
          toLevel={upgradeToLevel}
          tuning={build.tuning}
          compact
          testID={`weapon-explainer-upgrade-${weapon.id}`}
        />
      )}

      {/* Color-Coded 30-Node Synergy Tag Chips (tappable to filter Armory when `onPressSynergyTag` is wired) */}
      {(synergyTags.length > 0 || mirrorTarget || isUnlinkedUnderstudy) && (
        <View style={st.synergyStrip} testID={`weapon-explainer-synergy-${weapon.id}`}>
          {mirrorTarget && (
            <View style={st.mirrorSourceChip} testID="weapon-understudy-mirror-chip">
              <Icon name="lorc/two-shadows" size={11} color="#0F766E" noShadow />
              <Text style={st.mirrorSourceText} numberOfLines={1}>
                Mirrors {mirrorTarget.name}
              </Text>
            </View>
          )}
          {isUnlinkedUnderstudy && (
            <View style={st.mirrorWarnChip} testID="weapon-understudy-unlinked-chip">
              <Icon name="lorc/two-shadows" size={11} color="#92400E" noShadow />
              <Text style={st.mirrorWarnText} numberOfLines={1}>
                Slot 1 · Move right to copy a partner
              </Text>
            </View>
          )}
          {synergyTags.map(tag => {
            const roleStyle = EDGE_ROLE_COLORS[tag.edgeRole];
            const isFilterMatch = Boolean(activeFilterAttrs?.has(tag.id));
            const isAnti = tag.edgeRole === 'anti';
            const fillBg = isAnti
              ? isFilterMatch
                ? '#CCFBF1'
                : roleStyle.bg
              : isFilterMatch
                ? COLORS.tealSurface
                : solidSynergyFill(tag.id, tag.color);
            const chipBorder = isFilterMatch
              ? COLORS.tealSurface
              : tag.beltMatch
                ? COLORS.logicTeal
                : isAnti
                  ? roleStyle.border
                  : solidSynergyBorder(tag.id, tag.color);
            const chipFg = isAnti ? (isFilterMatch ? COLORS.tealSurface : '#78350F') : '#FFFFFF';
            const chipStyle = [
              st.synergyChip,
              {
                backgroundColor: fillBg,
                borderColor: chipBorder,
              },
              isAnti && !tag.beltMatch && !isFilterMatch && st.synergyChipAnti,
              tag.beltMatch && st.synergyChipMatch,
              isFilterMatch && st.synergyChipFilterMatch,
              onPressSynergyTag && st.synergyChipTappable,
            ];
            const inner = (
              <>
                <Icon name={tag.icon} size={12} color={chipFg} noShadow />
                <Text style={[st.synergyChipLabel, { color: chipFg }]} numberOfLines={1}>
                  {tag.label}
                </Text>
                {isAnti && (
                  <Text style={st.synergyRoleMicro}>Tradeoff</Text>
                )}
                {isFilterMatch && (
                  <Icon name="lorc/linked-rings" size={10} color={chipFg} noShadow />
                )}
                {tag.beltMatch && !isFilterMatch && (
                  <Icon name="delapouite/sparkles" size={10} color={isAnti ? COLORS.logicTeal : '#FFF6CC'} noShadow />
                )}
              </>
            );
            const a11yLabel = `${tag.roleLabel} ${tag.label}${isFilterMatch ? ', matches filter' : ''}${tag.beltMatch ? ', matches your belt' : ''}`;
            return onPressSynergyTag ? (
              <TouchableOpacity
                key={tag.id}
                testID={`weapon-synergy-chip-${weapon.id}-${tag.id}`}
                onPress={() => {
                  sfx('click');
                  onPressSynergyTag(tag.id);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={a11yLabel}
                accessibilityHint="Filter Armory by this Synergy"
                style={chipStyle}
              >
                {inner}
              </TouchableOpacity>
            ) : (
              <View
                key={tag.id}
                testID={`weapon-synergy-chip-${weapon.id}-${tag.id}`}
                accessibilityLabel={a11yLabel}
                style={chipStyle}
              >
                {inner}
              </View>
            );
          })}
        </View>
      )}

      {/* Closed 1-line Evolution summary bar (equipped summary or locked unlock teaser) */}
      {showClosedEvoBar && evoSummary && (() => {
        const equippedEvo = evoSummary.equipped;
        const matchedClosedEvo = visibleHighlightedEvoIds
          ? unlockedOptions.find(o => visibleHighlightedEvoIds.has(o.id))
          : undefined;
        const closedBar = equippedEvo ? (
          <TouchableOpacity
            onPress={() => setOpen(o => !o)}
            onLongPress={handleEvoFeedback ? () => handleEvoFeedback(equippedEvo.id) : undefined}
            delayLongPress={900}
            activeOpacity={0.85}
            style={[
              st.closedEvoBar,
              st.closedEvoBarArmed,
              matchedClosedEvo && st.closedEvoBarFilterMatch,
            ]}
            testID={`weapon-explainer-evo-summary-${weapon.id}`}
          >
            <Icon
              name="lorc/crystal-shine"
              size={13}
              color="#7C3AED"
              noShadow
            />
            <Text style={st.closedEvoText} numberOfLines={2}>
              <Text style={st.closedEvoName}>Evolution: {equippedEvo.name}</Text>
              {` · ${equippedEvo.conditionShort} · ${evoLifecycleShortLabel(equippedEvo)}`}
              {matchedClosedEvo && matchedClosedEvo.id !== equippedEvo.id ? ` · Match: ${matchedClosedEvo.name}` : ''}
            </Text>
            {matchedClosedEvo && (
              <View style={st.filterMatchMini} testID={`weapon-evo-summary-filter-match-${weapon.id}`}>
                <Text style={st.filterMatchMiniText}>FILTER MATCH</Text>
              </View>
            )}
            {evolutionMode === 'select' && unlockedOptions.length > 1 ? (
              <Text style={st.closedEvoSwitch}>
                Switch ({unlockedOptions.length})
              </Text>
            ) : lockedOptions.length > 0 ? (
              <Text style={st.closedEvoSwitch}>
                {unlockedOptions.length}/{orderedOptions.length}
              </Text>
            ) : null}
          </TouchableOpacity>
        ) : (
          <TouchableOpacity
            onPress={() => setOpen(o => !o)}
            activeOpacity={0.85}
            style={[st.closedEvoBar, st.closedEvoBarLocked]}
            testID={`weapon-explainer-evo-summary-${weapon.id}`}
          >
            <Icon name="lorc/padlock" size={13} color="#78716C" noShadow />
            <Text style={st.closedEvoLockedText} numberOfLines={2}>
              {evolutionUnlockContext === 'summit'
                ? `Evolutions: 0/${orderedOptions.length} unlocked · Defeat Elites to unlock`
                : `Evolutions: 0/${orderedOptions.length} unlocked · Tap to view unlock requirements`}
            </Text>
          </TouchableOpacity>
        );
        return evolutionSpotlightId && equippedEvo ? (
          <SpotlightTarget id={evolutionSpotlightId} scrollRef={evolutionScrollRef}>
            {closedBar}
          </SpotlightTarget>
        ) : (
          closedBar
        );
      })()}

      {/* In-Fight Live Evolution Status Panel (read-only; zero switcher mid-combat) */}
      {showLivePanel && liveEvolution && (
        <LiveEvolutionCard
          live={liveEvolution}
          textScale={textScale}
          onLongPressFeedback={
            handleEvoFeedback ? () => handleEvoFeedback(liveEvolution.evolutionId) : undefined
          }
        />
      )}
    </>
  );

  const belowFoldBody = (
    <>
      {/* Interactive 1-of-3 Evolution Selector (unlocked radio options + spoiler-free locked requirements) */}
      {showFullSelect && evoSummary && (() => {
        const renderEvoOption = (opt: WeaponEvolutionVM) => {
          const isUnlocked = evoSummary.unlockedSet.has(opt.id);
          if (!isUnlocked) {
            return (
              <LockedEvolutionCard
                key={opt.id}
                option={opt}
                saveContext={saveContext}
                onJumpToBounty={onJumpToBounty}
              />
            );
          }
          const isEquipped = evoSummary.equippedId === opt.id;
          const isHighlighted = Boolean(visibleHighlightedEvoIds?.has(opt.id));
          return (
            <EvoOptionCard
              key={opt.id}
              option={opt}
              unlocked
              equipped={isEquipped}
              highlighted={isHighlighted}
              activeFilterAttrs={activeFilterAttrs}
              interactive={Boolean(onSelectEvolution)}
              reduced={reducedMotion}
              textScale={textScale}
              onSelect={() => handleEquipEvolution(opt)}
              onLongPressFeedback={handleEvoFeedback ? () => handleEvoFeedback(opt.id) : undefined}
              onPressSynergyTag={onPressSynergyTag}
            />
          );
        };
        const isSummitLocked = evolutionUnlockContext === 'summit';
        const displayOpts = isSummitLocked ? unlockedOptions : orderedOptions;
        const firstOpt = displayOpts[0];
        const restOpts = displayOpts.slice(1);
        const showSummitLocked = isSummitLocked && lockedOptions.length > 0;
        const evoSpotlightHead = (
          <View style={st.evoSpotlightGroup}>
            <View style={st.evoSectionHead}>
              <PaperRibbon
                tone="lavender"
                notches="right"
                size="xs"
                icon="lorc/crystal-shine"
                label={evoSectionTitle}
                textStyle={st.evoSectionTitle}
              />
            </View>
            {firstOpt ? renderEvoOption(firstOpt) : showSummitLocked ? (
              <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} />
            ) : null}
          </View>
        );
        return (
          <View
            style={[st.evoSection, useTornBottom && !flat && st.evoSectionTorn]}
            testID={`weapon-explainer-evo-selector-${weapon.id}`}
          >
            {evolutionSpotlightId ? (
              <SpotlightTarget id={evolutionSpotlightId} scrollRef={evolutionScrollRef}>
                {evoSpotlightHead}
              </SpotlightTarget>
            ) : (
              evoSpotlightHead
            )}
            {(restOpts.length > 0 || (firstOpt && showSummitLocked)) && (
              <View style={st.evoOptionList}>
                {restOpts.map(renderEvoOption)}
                {firstOpt && showSummitLocked && (
                  <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} />
                )}
              </View>
            )}
          </View>
        );
      })()}

      {open && (
        <View
          style={[st.more, useTornBottom && !flat && !showFullSelect && st.moreTorn]}
          testID={`weapon-explainer-more-${weapon.id}`}
        >
          {/* Read-only Evolution preview inside expanded details (Spire offers / FightReplay / History) */}
          {evolutionMode === 'preview' && evoSummary && orderedOptions.length > 0 && (
            <View
              style={[st.evoSection, useTornBottom && !flat && st.evoSectionTorn]}
              testID={`weapon-explainer-evo-preview-${weapon.id}`}
            >
              <View style={st.evoSectionHead}>
                <PaperRibbon
                  tone="lavender"
                  notches="right"
                  size="xs"
                  icon="lorc/crystal-shine"
                  label={evoSectionTitle}
                  textStyle={st.evoSectionTitle}
                />
              </View>
              <View style={st.evoOptionList}>
                {evolutionUnlockContext === 'summit' ? (
                  <>
                    {unlockedOptions.map(opt => (
                      <EvoOptionCard
                        key={opt.id}
                        option={opt}
                        unlocked
                        equipped={evoSummary.equippedId === opt.id}
                        highlighted={Boolean(visibleHighlightedEvoIds?.has(opt.id))}
                        activeFilterAttrs={activeFilterAttrs}
                        interactive={false}
                        reduced={reducedMotion}
                        textScale={textScale}
                        onLongPressFeedback={handleEvoFeedback ? () => handleEvoFeedback(opt.id) : undefined}
                        onPressSynergyTag={onPressSynergyTag}
                      />
                    ))}
                    {lockedOptions.length > 0 && (
                      <SummitLockedEvolutionsCard weaponId={weapon.id} lockedCount={lockedOptions.length} />
                    )}
                  </>
                ) : (
                  orderedOptions.map(opt =>
                    evoSummary.unlockedSet.has(opt.id) ? (
                      <EvoOptionCard
                        key={opt.id}
                        option={opt}
                        unlocked
                        equipped={evoSummary.equippedId === opt.id}
                        highlighted={Boolean(visibleHighlightedEvoIds?.has(opt.id))}
                        activeFilterAttrs={activeFilterAttrs}
                        interactive={false}
                        reduced={reducedMotion}
                        textScale={textScale}
                        onLongPressFeedback={handleEvoFeedback ? () => handleEvoFeedback(opt.id) : undefined}
                        onPressSynergyTag={onPressSynergyTag}
                      />
                    ) : (
                      <LockedEvolutionCard
                        key={opt.id}
                        option={opt}
                        saveContext={saveContext}
                        onJumpToBounty={onJumpToBounty}
                      />
                    )
                  )
                )}
              </View>
            </View>
          )}

          <WeaponDemoClip weaponId={weapon.id} />

          {guide.look && (
            <View style={st.row}>
              <View style={[st.mark, { borderColor: guide.look.color ?? INK }]}>
                <Icon name={guide.look.icon ?? 'lorc/magnifying-glass'} size={16} color={guide.look.color ?? INK} />
              </View>
              <Text
                style={[
                  st.rowText,
                  {
                    fontSize: scaleText(14, textScale),
                    lineHeight: Math.round(scaleText(14, textScale) * 1.42),
                  },
                ]}
              >
                <Text style={st.rowTitle}>Look for: </Text>
                {guide.look.text}
              </Text>
            </View>
          )}

          {!!guide.tip && (
            <Row icon="lorc/light-bulb" title="How to play it" color="#B45309" textScale={textScale}>
              {guide.tip}
            </Row>
          )}

          {stats.length > 0 && (
            <View style={st.numbers}>
              {stats.map(line => {
                const upChange = upgradeChangeByKey?.get(line.key);
                return (
                  <View
                    key={line.key}
                    style={st.number}
                    accessibilityLabel={`${bracketParam(line.label)} ${formatStat(line.unit, line.value)}`}
                  >
                    <View style={st.numberHead}>
                      <Text style={[st.numberValue, { fontSize: scaleText(16, textScale) }]}>
                        {formatStat(line.unit, line.value)}
                      </Text>
                      {upChange && (
                        <Text style={st.upgradeNextTag}>
                          {`→ ${upChange.toText}`}
                        </Text>
                      )}
                      {line.tier > 0 && <Text style={st.tierTag}>{`T${line.tier}`}</Text>}
                    </View>
                    <Text style={[st.numberLabel, { fontSize: scaleText(11, textScale) }]}>{line.label}</Text>
                  </View>
                );
              })}
            </View>
          )}

          <TouchableOpacity
            onPress={() => {
              setTaps(t => t + 1);
              band.audition(weapon.id);
            }}
            style={st.sound}
            hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
            accessibilityRole="button"
            accessibilityLabel={`Hear ${weapon.name}`}
            testID={`weapon-explainer-sound-${weapon.id}`}
          >
            <Icon name="delapouite/sound-on" size={16} color={INK} />
            <Text
              style={[
                st.rowText,
                {
                  fontSize: scaleText(14, textScale),
                  lineHeight: Math.round(scaleText(14, textScale) * 1.42),
                },
              ]}
            >
              <Text style={st.rowTitle}>{taps > 0 ? 'Playing: ' : 'Hear it: '}</Text>
              {INSTRUMENT_NAMES[voice.inst]}. {voice.why}
            </Text>
          </TouchableOpacity>
        </View>
      )}
    </>
  );

  if (flat) {
    return (
      <View style={[st.cardFlat, style]} testID={testID ?? `weapon-explainer-${weapon.id}`}>
        {primaryBody}
        {belowFoldBody}
      </View>
    );
  }

  if (useTornBottom) {
    return (
      <View style={[st.tornHost, style]} testID={testID ?? `weapon-explainer-${weapon.id}`}>
        <PaperSurface
          tone="cream"
          stitched
          stitchInset={4}
          stitchColor="#C7B293"
          tornBottom
          elevation="lg"
          radius={14}
          borderColor="#CCB797"
          contentStyle={st.cardInnerTorn}
        >
          <PaperFoldGradient />
          {primaryBody}
        </PaperSurface>
        {hasBelowFold && <View style={st.tornBelowFold}>{belowFoldBody}</View>}
      </View>
    );
  }

  return (
    <PaperSurface
      testID={testID ?? `weapon-explainer-${weapon.id}`}
      tone="cream"
      stitched
      stitchInset={4}
      stitchColor="#C7B293"
      foldedCorner="br"
      elevation="md"
      radius={14}
      borderColor="#CCB797"
      style={style}
      contentStyle={st.cardInner}
    >
      <PaperFoldGradient />
      {primaryBody}
      {belowFoldBody}
    </PaperSurface>
  );
};

/** One radio-selectable Evolution card inside `WeaponExplainer`. */
const EvoOptionCard: React.FC<{
  option: WeaponEvolutionVM;
  unlocked: boolean;
  equipped: boolean;
  highlighted?: boolean;
  activeFilterAttrs?: ReadonlySet<SynergyAttrId>;
  interactive: boolean;
  reduced: boolean;
  textScale: number;
  onSelect?: () => void;
  onLongPressFeedback?: () => void;
  onPressSynergyTag?: (attr: SynergyAttrId) => void;
  onJumpToBounty?: () => void;
}> = ({
  option,
  unlocked,
  equipped,
  highlighted = false,
  activeFilterAttrs,
  interactive,
  reduced,
  textScale,
  onSelect,
  onLongPressFeedback,
  onPressSynergyTag,
  onJumpToBounty,
}) => {
  const prevEquipped = useRef(equipped);
  const popScale = useSharedValue(1);

  useEffect(() => {
    if (equipped && !prevEquipped.current && !reduced) {
      popScale.value = withSequence(
        withTiming(SCALE.pop, { duration: MS.feedback, easing: EASE.pop }),
        withSpring(1, SPRING.snappy)
      );
    }
    prevEquipped.current = equipped;
  }, [equipped, reduced, popScale]);

  useEffect(() => () => cancelAnimation(popScale), [popScale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: popScale.value }],
  }));

  const canEquip = interactive && unlocked && !equipped && Boolean(onSelect);
  const isInteractiveRadio = interactive && unlocked && Boolean(onSelect);

  const mainContent = (
    <View style={st.evoMainContent}>
      <View style={st.evoCardTop}>
        <View
          style={[
            st.evoIconBox,
            equipped && { backgroundColor: COLORS.actionYellow, borderColor: INK },
            !unlocked && { backgroundColor: '#EAE4DA', borderColor: '#A8A29E' },
          ]}
        >
          <Icon
            name={unlocked ? option.icon : 'lorc/padlock'}
            size={16}
            color={unlocked ? INK : '#78716C'}
            noShadow
          />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <View style={st.evoTitleRow}>
            <Text
              style={[st.evoName, !unlocked && st.evoNameLocked, { fontSize: scaleText(14, textScale) }]}
              numberOfLines={1}
            >
              {option.name}
            </Text>
            {highlighted && (
              <View style={st.evoFilterMatchPill} testID={`evo-filter-match-${option.id}`}>
                <Icon name="lorc/linked-rings" size={9} color={COLORS.canvasWhite} noShadow />
                <Text style={st.evoFilterMatchText}>FILTER MATCH</Text>
              </View>
            )}
          </View>
          <View style={st.evoMetaRow}>
            <Icon name="lorc/archery-target" size={11} color={unlocked ? '#6D28D9' : '#78716C'} noShadow />
            <Text
              style={[
                st.evoCond,
                !unlocked && st.evoTextMuted,
                {
                  fontSize: scaleText(12, textScale),
                  lineHeight: Math.round(scaleText(12, textScale) * 1.35),
                },
              ]}
              numberOfLines={2}
            >
              {option.conditionFull}
            </Text>
          </View>
        </View>
        <View style={st.evoRightCol}>
          {equipped ? (
            <View style={st.evoActiveBadge} testID={`evo-active-${option.id}`}>
              <Text style={st.evoActiveText}>ACTIVE</Text>
            </View>
          ) : canEquip ? (
            <View style={st.evoSelectPill}>
              <Text style={st.evoSelectText}>EQUIP</Text>
            </View>
          ) : !unlocked ? (
            <Text style={st.evoLockedTag}>LOCKED</Text>
          ) : null}
          {option.oneShot ? (
            <View style={st.evoOneShotPill} testID={`evo-oneshot-${option.id}`}>
              <Icon name="lorc/power-lightning" size={10} color="#991B1B" noShadow />
              <Text style={st.evoOneShotText}>One-Shot</Text>
            </View>
          ) : option.permanent ? (
            <View style={st.evoPermPill} testID={`evo-permanent-${option.id}`}>
              <Icon name="various-artists/infinity" size={11} color="#5B21B6" noShadow />
              <Text style={st.evoPermText}>Permanent</Text>
            </View>
          ) : option.durationSec !== null ? (
            <View style={st.evoDurRow}>
              <Icon name="lorc/stopwatch" size={10} color={INK} noShadow />
              <Text style={st.evoDurText}>{option.durationSec}s</Text>
            </View>
          ) : null}
        </View>
      </View>

      <Text
        style={[
          st.evoEffect,
          !unlocked && st.evoTextMuted,
          { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.44) },
        ]}
      >
        {option.effectText}
      </Text>
    </View>
  );

  return (
    <Animated.View
      style={[
        st.evoCard,
        equipped && st.evoCardActive,
        highlighted && st.evoCardHighlighted,
        !unlocked && st.evoCardLocked,
        animStyle,
      ]}
    >
      {isInteractiveRadio ? (
        <TouchableOpacity
          testID={`evo-option-${option.id}`}
          onPress={onSelect}
          onLongPress={onLongPressFeedback}
          delayLongPress={900}
          activeOpacity={0.85}
          accessibilityRole="radio"
          accessibilityState={{ checked: equipped }}
          accessibilityLabel={`${option.name} evolution: ${option.conditionFull}. ${equipped ? 'Active' : 'Tap to equip'}`}
        >
          {mainContent}
        </TouchableOpacity>
      ) : onLongPressFeedback ? (
        <TouchableOpacity
          testID={`evo-option-${option.id}`}
          onLongPress={onLongPressFeedback}
          delayLongPress={900}
          activeOpacity={0.92}
        >
          {mainContent}
        </TouchableOpacity>
      ) : (
        <View testID={`evo-option-${option.id}`}>{mainContent}</View>
      )}

      {option.synergyEdges.length > 0 && (
        <View style={st.evoSynergyRow}>
          {option.synergyEdges.map(edge => {
            const roleColors = EDGE_ROLE_COLORS[edge.edgeRole];
            const isFilterMatch = Boolean(activeFilterAttrs?.has(edge.id));
            const isAnti = edge.edgeRole === 'anti';
            const pillBg = isAnti
              ? isFilterMatch
                ? '#CCFBF1'
                : roleColors.bg
              : isFilterMatch
                ? COLORS.tealSurface
                : solidSynergyFill(edge.id, edge.color);
            const pillBorder = isFilterMatch
              ? COLORS.tealSurface
              : isAnti
                ? roleColors.border
                : solidSynergyBorder(edge.id, edge.color);
            const pillFg = isAnti ? (isFilterMatch ? COLORS.tealSurface : '#78350F') : '#FFFFFF';
            const pillStyle = [
              st.evoSynPill,
              {
                backgroundColor: pillBg,
                borderColor: pillBorder,
              },
              isAnti && !isFilterMatch && st.evoSynPillAnti,
              isFilterMatch && st.evoSynPillFilterMatch,
              onPressSynergyTag && st.evoSynPillTappable,
            ];
            const pillInner = (
              <>
                <Icon name={edge.icon} size={11} color={pillFg} noShadow />
                <Text style={[st.evoSynText, { color: pillFg }]} numberOfLines={1}>
                  {edge.label}
                </Text>
                {isAnti && (
                  <Text style={st.evoSynAntiMicro}>Tradeoff</Text>
                )}
                {isFilterMatch && (
                  <Icon name="lorc/linked-rings" size={9} color={pillFg} noShadow />
                )}
              </>
            );
            const edgeA11yLabel = `${edge.roleLabel} ${edge.label}${isFilterMatch ? ', matches filter' : ''}`;
            return onPressSynergyTag ? (
              <TouchableOpacity
                key={`${edge.edgeRole}-${edge.id}`}
                testID={`evo-synergy-chip-${option.id}-${edge.id}`}
                onPress={() => {
                  sfx('click');
                  onPressSynergyTag(edge.id);
                }}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel={edgeA11yLabel}
                accessibilityHint="Filter Armory by this Synergy"
                style={pillStyle}
              >
                {pillInner}
              </TouchableOpacity>
            ) : (
              <View
                key={`${edge.edgeRole}-${edge.id}`}
                testID={`evo-synergy-chip-${option.id}-${edge.id}`}
                accessibilityLabel={edgeA11yLabel}
                style={pillStyle}
              >
                {pillInner}
              </View>
            );
          })}
        </View>
      )}

      {!unlocked && (option.unlockBountyTitle || option.unlockHintText) && (
        onJumpToBounty ? (
          <TouchableOpacity
            testID={`evo-bounty-jump-${option.id}`}
            onPress={onJumpToBounty}
            activeOpacity={0.85}
            accessibilityRole="button"
            accessibilityLabel={`View bounty to unlock ${option.name}`}
            style={st.bountyJumpPill}
          >
            <CraftIcon name="trophy" size={14} />
            <Text style={st.bountyJumpText} numberOfLines={1}>
              {option.unlockBountyTitle
                ? `Unlock via Bounty: ${option.unlockBountyTitle}`
                : option.unlockHintText}
            </Text>
            <Text style={st.bountyJumpArrow}>›</Text>
          </TouchableOpacity>
        ) : (
          <View style={st.bountyHintRow}>
            <CraftIcon name="trophy" size={13} />
            <Text style={st.bountyHintText} numberOfLines={2}>
              {option.unlockHintText ?? `Unlock via Bounty: ${option.unlockBountyTitle}`}
            </Text>
          </View>
        )
      )}
    </Animated.View>
  );
};

/** Read-only in-fight live Evolution status block (`evolutionMode="live"`). */
const LiveEvolutionCard: React.FC<{
  live: EvolutionLiveStateVM;
  textScale: number;
  onLongPressFeedback?: () => void;
}> = ({ live, textScale, onLongPressFeedback }) => {
  const isPermanent = isLiveEvoPermanent(live);
  const isOneShot = Boolean(live.oneShot) && !isPermanent;
  const tier = Math.max(1, live.ascensionTier ?? (live.triggersThisFight > 0 ? live.triggersThisFight : 1));
  const ocProg = Math.max(0, live.overchargeProgress ?? 0);
  const ocTarget = Math.max(1, live.overchargeTarget ?? live.target);

  const ratio =
    live.phase === 'active'
      ? isPermanent
        ? Math.max(0, Math.min(1, ocProg / ocTarget))
        : isOneShot
          ? 1
          : Math.max(0, Math.min(1, live.activeRemainingMs / Math.max(1, live.activeDurationMs)))
      : live.phase === 'cooldown'
        ? Math.max(0, Math.min(1, live.cooldownRemainingMs / 3000))
        : Math.max(0, Math.min(1, live.progress / Math.max(1, live.target)));
  const secsLeft = Math.max(
    0,
    Math.ceil((live.phase === 'active' ? live.activeRemainingMs : live.cooldownRemainingMs) / 1000)
  );

  const badgeText =
    live.phase === 'active'
      ? isPermanent
        ? `ACTIVE · Tier ${tier}`
        : isOneShot
          ? 'ONE-SHOT ARMED'
          : `ACTIVE · ${secsLeft}s`
      : live.phase === 'cooldown'
        ? `COOLING · ${secsLeft}s`
        : live.almostReady
          ? `ALMOST! ${live.progress}/${live.target}`
          : `${live.progress}/${live.target}`;

  const progressLine =
    live.phase === 'active' && isPermanent
      ? `Next boost (Tier ${tier + 1}): ${live.conditionFull} (${ocProg}/${ocTarget})`
      : `Trigger: ${live.conditionFull}`;

  const barColor =
    live.phase === 'active'
      ? isPermanent
        ? live.almostReady
          ? '#D97706'
          : '#7C3AED'
        : isOneShot
          ? '#D97706'
          : live.activeRemainingMs <= 5000
            ? COLORS.impactRed
            : '#7C3AED'
      : live.phase === 'cooldown'
        ? '#94A3B8'
        : live.almostReady
          ? '#D97706'
          : '#7C3AED';

  const cardStyle = [
    st.liveEvoCard,
    live.phase === 'active' && st.liveEvoActive,
    live.phase === 'charging' && live.almostReady && st.liveEvoAlmost,
  ];
  const inner = (
    <>
      <View style={st.liveEvoHead}>
        <Icon name={live.icon} size={16} color={INK} noShadow />
        <Text style={[st.evoName, { fontSize: scaleText(14, textScale) }]} numberOfLines={1}>
          {live.evolutionName}
        </Text>
        <View
          style={[
            st.liveEvoPill,
            live.phase === 'active' && { backgroundColor: COLORS.actionYellow },
            live.phase === 'charging' && live.almostReady && { backgroundColor: '#FDE68A' },
          ]}
        >
          <Text style={st.liveEvoPillText}>{badgeText}</Text>
        </View>
      </View>
      <Text style={[st.evoCond, { fontSize: scaleText(12, textScale), lineHeight: Math.round(scaleText(12, textScale) * 1.35) }]}>
        {progressLine}
      </Text>
      <View style={st.liveTrack}>
        <View
          style={[
            st.liveFill,
            {
              backgroundColor: barColor,
              transform: [{ scaleX: Math.max(0.02, ratio) }],
            },
          ]}
        />
      </View>
      <Text
        style={[
          st.evoEffect,
          { fontSize: scaleText(13.5, textScale), lineHeight: Math.round(scaleText(13.5, textScale) * 1.44) },
        ]}
      >
        {live.effectText}
      </Text>
      {live.phase === 'active' && isPermanent ? (
        <View style={st.liveFooterRow}>
          <Icon name="various-artists/infinity" size={11} color="#5B21B6" noShadow />
          <Text style={st.liveCountText}>
            Permanent · Stays active all fight{tier > 1 ? ` · Boosted ${tier - 1}×` : ''}
          </Text>
        </View>
      ) : live.triggersThisFight > 0 ? (
        <Text style={st.liveCountText}>
          Triggered {live.triggersThisFight}× this fight{isOneShot ? ' · One-Shot finisher' : ''}
        </Text>
      ) : null}
    </>
  );

  if (onLongPressFeedback) {
    return (
      <TouchableOpacity
        testID={`weapon-explainer-live-evo-${live.weaponId}`}
        onLongPress={onLongPressFeedback}
        delayLongPress={900}
        activeOpacity={0.92}
        style={cardStyle}
      >
        {inner}
      </TouchableOpacity>
    );
  }

  return (
    <View testID={`weapon-explainer-live-evo-${live.weaponId}`} style={cardStyle}>
      {inner}
    </View>
  );
};

const Row: React.FC<{
  icon: React.ComponentProps<typeof Icon>['name'];
  title: string;
  color: string;
  textScale: number;
  children: React.ReactNode;
}> = ({ icon, title, color, textScale, children }) => (
  <View style={st.row}>
    <View style={[st.mark, { borderColor: color }]}>
      <Icon name={icon} size={16} color={color} />
    </View>
    <Text
      style={[
        st.rowText,
        {
          fontSize: scaleText(14, textScale),
          lineHeight: Math.round(scaleText(14, textScale) * 1.42),
        },
      ]}
    >
      <Text style={st.rowTitle}>{title}: </Text>
      {children}
    </Text>
  </View>
);

const st = StyleSheet.create({
  cardInner: {
    position: 'relative',
    padding: 10,
    gap: 6,
  },
  cardInnerTorn: {
    position: 'relative',
    paddingHorizontal: 10,
    paddingTop: 10,
    paddingBottom: 8,
    gap: 6,
  },
  paperFoldWrap: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: '50%',
    width: 44,
    marginLeft: -22,
    zIndex: 0,
  },
  tornHost: {
    gap: 6,
  },
  tornBelowFold: {
    gap: 7,
    paddingTop: 1,
  },
  cardFlat: {
    backgroundColor: 'transparent',
    borderRadius: 0,
    borderWidth: 0,
    borderBottomWidth: 0,
    padding: 0,
    gap: 7,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  autoNote: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '800', color: PAPER.teal, marginTop: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', color: PAPER.ink },
  badge: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
    backgroundColor: PAPER.gold,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    overflow: 'hidden',
  },
  tags: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  rolePill: {
    alignSelf: 'flex-start',
    backgroundColor: PAPER.creamDeep,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#D6C4A8',
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  role: { flexShrink: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted },
  caretBtn: {
    width: 24,
    height: 24,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  caret: { fontSize: 12, color: '#4A382B' },
  what: { fontFamily: BODY_FONT, fontSize: 13, lineHeight: 17.5, fontWeight: '600', color: PAPER.ink, marginTop: 4 },
  whatInMatchBox: { marginTop: 0 },
  baseMatchBox: {
    marginTop: 6,
    backgroundColor: '#EAF6F2',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 4,
  },
  baseMatchHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  baseFilterMatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  baseFilterMatchText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  baseMatchLabel: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: PAPER.teal },

  // Synergy tag chips
  synergyStrip: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  synergyChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.25,
    paddingHorizontal: 9,
    paddingVertical: 2.5,
    ...PAPER_SHADOW.sm,
  },
  synergyChipAnti: { borderStyle: 'dashed' },
  synergyChipMatch: { borderWidth: 1.75 },
  synergyChipFilterMatch: { borderWidth: 2 },
  synergyChipTappable: { borderBottomWidth: 2.5 },
  synergyChipLabel: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900' },
  synergyRoleMicro: { fontSize: 11, fontWeight: '900', color: '#B45309', letterSpacing: 0.2 },
  mirrorSourceChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.teal,
    backgroundColor: '#D2EFE6',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    maxWidth: '100%',
  },
  mirrorSourceText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: PAPER.teal },
  mirrorWarnChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: PAPER.goldDark,
    backgroundColor: '#FDE8B0',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    maxWidth: '100%',
  },
  mirrorWarnText: { flexShrink: 1, fontSize: 11, fontWeight: '900', color: '#7C4B08' },

  // Closed 1-line equipped evolution bar
  closedEvoBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 9,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  closedEvoBarArmed: { backgroundColor: '#F3ECF9', borderColor: '#B397D6' },
  closedEvoBarLocked: { backgroundColor: PAPER.creamDeep, borderColor: '#CEBC9E', borderStyle: 'dashed' },
  closedEvoBarFilterMatch: { borderColor: PAPER.teal, borderWidth: 2 },
  closedEvoText: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: PAPER.ink },
  closedEvoName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#5B21B6' },
  closedEvoLockedText: { flex: 1, minWidth: 0, flexShrink: 1, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted },
  closedEvoSwitch: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#6D28D9' },
  filterMatchMini: {
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  filterMatchMiniText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },

  // 1-of-3 Evolution Selector
  evoSection: {
    gap: 6,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#D6C4A8',
    paddingTop: 6,
  },
  evoSectionTorn: {
    borderTopWidth: 0,
    paddingTop: 1,
  },
  evoSpotlightGroup: { gap: 5 },
  evoSectionHead: { flexDirection: 'row', alignItems: 'center' },
  evoSectionTitle: { fontSize: 11, fontWeight: '900', letterSpacing: 0.8, color: '#4C2A85' },
  evoOptionList: { gap: 8 },
  evoMainContent: { gap: 6 },
  evoCard: {
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#C2AE8E',
    padding: 10,
    gap: 6,
    ...PAPER_SHADOW.sm,
  },
  evoCardActive: {
    backgroundColor: '#FFF6D6',
    borderColor: PAPER.goldEdge,
    borderWidth: 2,
    borderBottomWidth: 3.5,
  },
  evoCardHighlighted: {
    borderColor: PAPER.teal,
    borderWidth: 2,
    backgroundColor: '#EAF6F2',
  },
  evoCardLocked: {
    backgroundColor: PAPER.creamDeep,
    borderColor: '#C4B195',
    borderStyle: 'dashed',
    borderBottomWidth: 1.5,
  },
  evoCardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: 7 },
  evoIconBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.25,
    borderColor: '#C7B6E0',
    backgroundColor: PAPER.lavenderBanner,
    alignItems: 'center',
    justifyContent: 'center',
  },
  evoTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  evoName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink },
  evoNameLocked: { color: PAPER.inkMuted },
  evoFilterMatchPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    backgroundColor: PAPER.teal,
    borderRadius: 999,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  evoFilterMatchText: { fontSize: 11, fontWeight: '900', color: COLORS.canvasWhite, letterSpacing: 0.4 },
  evoOneShotPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  evoOneShotText: { fontSize: 11, fontWeight: '800', color: PAPER.crimsonDark, letterSpacing: 0.1 },
  evoPermPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 2,
    paddingVertical: 1,
  },
  evoPermText: { fontSize: 11, fontWeight: '700', color: '#5B21B6', letterSpacing: 0.1 },
  evoMetaRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  evoCond: { flex: 1, flexShrink: 1, fontSize: 12, fontWeight: '800', color: '#542B8C' },
  evoTextMuted: { color: PAPER.inkSoft },
  evoRightCol: { alignItems: 'flex-end', gap: 4 },
  evoActiveBadge: {
    backgroundColor: PAPER.gold,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  evoActiveText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  evoSelectPill: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 6,
    borderWidth: 1.5,
    borderBottomWidth: 2,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  evoSelectText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  evoLockedTag: { fontSize: 11, fontWeight: '900', color: PAPER.inkSoft, letterSpacing: 0.4 },
  evoDurRow: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  evoDurText: { fontSize: 11, fontWeight: '800', color: PAPER.inkMuted, fontVariant: ['tabular-nums'] },
  evoEffect: { fontFamily: BODY_FONT, fontSize: 13.5, fontWeight: '600', color: PAPER.ink, lineHeight: 19.5 },
  evoSynergyRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  evoSynPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: 999,
    borderWidth: 1,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  evoSynPillAnti: { borderStyle: 'dashed' },
  evoSynPillFilterMatch: { borderWidth: 2 },
  evoSynPillTappable: { borderBottomWidth: 2 },
  evoSynText: { flexShrink: 1, fontSize: 11, fontWeight: '900' },
  evoSynAntiMicro: { fontSize: 11, fontWeight: '900', color: '#B45309', letterSpacing: 0.2 },
  bountyJumpPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#FDE8B0',
    borderRadius: 8,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.goldDark,
    paddingHorizontal: 8,
    paddingVertical: 5,
    minHeight: 34,
  },
  bountyJumpText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#7C4B08' },
  bountyJumpArrow: { fontSize: 14, fontWeight: '900', color: '#7C4B08' },
  bountyHintRow: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingTop: 2 },
  bountyHintText: { flex: 1, flexShrink: 1, fontSize: 11, fontWeight: '700', color: PAPER.inkSoft },

  // Live in-fight inspect evolution panel
  liveEvoCard: {
    backgroundColor: '#F3ECF9',
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: '#8E62B8',
    padding: 10,
    gap: 5,
  },
  liveEvoActive: { backgroundColor: '#FFF6D6', borderColor: PAPER.goldEdge, borderStyle: 'solid' },
  liveEvoAlmost: { backgroundColor: '#FDE8B0', borderColor: PAPER.goldDark },
  liveEvoHead: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  liveEvoPill: {
    marginLeft: 'auto',
    backgroundColor: PAPER.lavenderBanner,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    paddingHorizontal: 8,
    paddingVertical: 1.5,
  },
  liveEvoPillText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  liveTrack: {
    height: 7,
    borderRadius: 4,
    backgroundColor: '#DFD2BC',
    overflow: 'hidden',
  },
  liveFill: {
    position: 'absolute',
    left: 0,
    right: 0,
    top: 0,
    bottom: 0,
    transformOrigin: 'left center',
  },
  liveFooterRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  liveCountText: { flexShrink: 1, fontSize: 11, fontWeight: '800', color: '#5B21B6' },

  // In-Fight Growth box (always visible on weapons with growth tracks)
  scalingBox: {
    marginTop: 4,
    backgroundColor: '#EAF4EF',
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: PAPER.teal,
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    gap: 2.5,
  },
  scalingHead: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scalingTitle: { flex: 1, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.9, color: PAPER.teal },
  growthTierDots: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  growthTierPip: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1, borderColor: 'rgba(54, 41, 32, 0.32)' },
  growthTierBronze: { backgroundColor: '#CD7F32' },
  growthTierSilver: { backgroundColor: '#CBD5E1' },
  growthTierGold: { backgroundColor: '#E8B84A' },
  growthEntry: { gap: 2 },
  growthText: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.ink, opacity: 0.92 },
  growthActiveText: { fontSize: 11.5, fontWeight: '800', color: PAPER.teal },

  counterAlert: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 8,
    backgroundColor: PAPER.roseBanner,
    borderRadius: 9,
    borderWidth: 1.5,
    borderColor: PAPER.crimson,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  counterAlertText: { flex: 1, flexShrink: 1, fontSize: 12, lineHeight: 17, fontWeight: '800', color: PAPER.crimsonDark },
  result: {
    marginTop: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#D6C4A8',
    padding: 9,
    gap: 3,
  },
  resultLabel: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1.2, color: PAPER.inkMuted },
  resultText: { fontSize: 14, fontWeight: '700', color: PAPER.ink },
  track: { height: 6, borderRadius: 3, backgroundColor: '#DFD2BC', overflow: 'hidden', marginTop: 2 },
  bar: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, backgroundColor: PAPER.terracotta, transformOrigin: 'left center' },
  more: { gap: 10, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#D6C4A8', paddingTop: 10 },
  moreTorn: { borderTopWidth: 0, paddingTop: 0 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  mark: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: PAPER.cream,
  },
  rowText: { flex: 1, flexShrink: 1, fontFamily: BODY_FONT, fontSize: 14, lineHeight: 20, color: PAPER.ink },
  rowTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900' },
  numbers: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  number: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#CEBC9E',
    paddingHorizontal: 10,
    paddingVertical: 6,
    minWidth: 92,
  },
  numberHead: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  numberValue: { fontFamily: MONO_FONT, fontSize: 16, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  upgradeNextTag: {
    fontFamily: MONO_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.teal,
    backgroundColor: '#D2EFE6',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  tierTag: {
    fontSize: 11,
    fontWeight: '900',
    color: '#7C4B08',
    backgroundColor: '#FDE8B0',
    borderRadius: 4,
    paddingHorizontal: 4,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  numberLabel: { fontSize: 11, color: PAPER.inkMuted },
  sound: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: PAPER.creamDeep,
    borderRadius: 9,
    borderWidth: 1.25,
    borderBottomWidth: 2.5,
    borderColor: '#CEBC9E',
    padding: 10,
    minHeight: 44,
    ...PAPER_SHADOW.sm,
  },
});

export default WeaponExplainer;
