/**
 * Starfall Summit — Adventure-Style Pre-Fight Briefing Screen (`Briefing` | `Weapon Belt`).
 *
 * Reuses `BattleBriefingChrome` so Adventure Mode (`LevelPreview`) and Starfall Summit
 * share the exact same header, gliding folder tabs, rule pills, goal cards, loadout
 * summary, and sticky footer chrome.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from 'react-native';
import { Polygon, Svg } from 'react-native-svg';
import type { IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import {
  CraftIcon,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  type CraftIconName,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import {
  NB3_SUMMIT_ASSETS,
  NB3_SUMMIT_METRICS,
  NB3_SUMMIT_SLICES,
} from '@/components/papercraft/nb3SummitAssets';
import { WEB_POINTER, WEB_TAP_CLEAN } from '@/utils/webStyle';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTime } from '@/utils/timeFormat';
import { formatVsFoe } from '@/adventure/battleLabels';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay, type FoeDisplay } from '@/adventure/data/foes';
import { PARRY_RULES, parryPenaltyText } from '@/adventure/data/parry';
import { beltSynergyAttrSet, summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  formatBattleAttributes,
  type LoadoutSummarySlot,
} from '@/adventure/components/BattleBriefingChrome';
import {
  FighterPassivesList,
  HazardNotices,
  SkillNodeRow,
  WeaponChip,
} from '@/adventure/components/SharedCards';
import { DimensionLadderCard, type WaveDimensionSummary } from '@/adventure/components/DimensionLadderCard';
import { PopIn, Skulls } from '@/adventure/components/ui';
import type { BiomeId, DimensionProfile, ParrySpec } from '@/adventure/types';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import {
  buildSpireWeaponBuilds,
  scaleFoeHpForParty,
  spireEncounterLoadout,
  spireEquippedEvolutions,
  spireHeldWeapons,
} from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, shouldOfferScalingPassiveDraft } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import { SpireStatPop, SpireTactilePressable } from './SpireMotion';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;

function isSvgEl(comp: unknown): boolean {
  return (
    typeof comp === 'function' ||
    typeof comp === 'string' ||
    (typeof comp === 'object' && comp !== null)
  );
}

const HAS_SVG_SPARK = isSvgEl(Svg) && isSvgEl(Polygon);

interface HeaderFoliagePalette {
  mid: string;
  tintColor?: string;
  tintOpacity?: number;
}

const HEADER_FOLIAGE_PALETTES: Record<BiomeId, HeaderFoliagePalette> = {
  woods: { mid: '#5D8755' },
  meadow: { mid: '#72A362', tintColor: '#A9C878', tintOpacity: 0.18 },
  canyon: { mid: '#A86B49', tintColor: '#9C4D27', tintOpacity: 0.54 },
  peaks: { mid: '#63839C', tintColor: '#2D5278', tintOpacity: 0.52 },
  summit: { mid: '#4D447B', tintColor: '#251D52', tintOpacity: 0.62 },
};

/** Maps enemy parry attack icon keys to cel-shaded CraftIcons so Counter-Parry cards always glow vividly. */
function resolveParryCraftIcon(icon: IconName): CraftIconName {
  if (icon.includes('shield') || icon.includes('shell')) return 'shield';
  if (icon.includes('skull') || icon.includes('death') || icon.includes('poison')) return 'skull';
  if (icon.includes('sword') || icon.includes('blade') || icon.includes('claw') || icon.includes('axe')) return 'swords';
  if (icon.includes('hourglass') || icon.includes('clock') || icon.includes('stopwatch') || icon.includes('time')) return 'stopwatch';
  if (icon.includes('star') || icon.includes('sparkle') || icon.includes('crystal') || icon.includes('lightning')) return 'sparkles';
  return 'flame';
}

/** Genuine Nano Banana 3 taped crimson-bordered enemy trick strip (`09-summit-briefing`). */
const SummitFoeTrickStrip: React.FC<{ foe: FoeDisplay }> = ({ foe }) => {
  if (!foe.ability) return null;
  return (
    <View style={st.trickStripHost}>
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.trickStrip}
        slice={NB3_SUMMIT_SLICES.trickStrip.slice}
        edgeWidth={NB3_SUMMIT_SLICES.trickStrip.edgeWidth}
        style={st.plateFill}
      />
      <View style={st.trickStripRow}>
        <EnemyAvatar enemy={foe} size={28} mood="menacing" showStandeeBase={false} lightweight />
        <Text style={st.trickStripText}>
          <Text style={st.trickStripLabel}>{foe.name}&apos;s Trick: </Text>
          {foe.ability}
        </Text>
      </View>
    </View>
  );
};

/** Genuine Nano Banana 3 folded cerulean-teal stitched swallowtail ribbon (`09-summit-briefing`). */
const DenimChallengeRibbon: React.FC<{ label: string }> = ({ label }) => (
  <View style={st.denimRibbonHost}>
    <NineSlicePlate
      source={NB3_SUMMIT_ASSETS.ribbonTeal}
      slice={NB3_SUMMIT_SLICES.ribbonTeal.slice}
      edgeWidth={NB3_SUMMIT_SLICES.ribbonTeal.edgeWidth}
      style={st.plateFill}
    />
    <Text style={st.challengeRewardText} numberOfLines={1}>
      {label}
    </Text>
  </View>
);

const shortParryPenaltyLabel = (spec: ParrySpec): string => {
  const full = parryPenaltyText(spec.penalty, spec.penaltyAmount);
  if (spec.penalty === 'heart') return `−${spec.penaltyAmount ?? 1}♥`;
  if (spec.penalty === 'time') return `−${spec.penaltyAmount ?? 8}s`;
  if (spec.penalty === 'glancing') return 'glancing';
  return full.replace(/^Unparried:\s*/i, '').replace('non-lethal', "won't KO");
};

const formatParryCounterAction = (label: string): string => {
  const trimmed = label.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return /match$/i.test(trimmed)
    ? `Make ${article} ${trimmed}`
    : `Make ${article} ${trimmed} match`;
};

/** Spacious Summit Briefing top metadata strip + right-aligned stitched swallowtail dimension/traits tag (Ref 09). */
const SummitMetaRibbon: React.FC<{
  timerText: string;
  heartsText: string;
  dimensions?: DimensionProfile | null;
  narrow?: boolean;
}> = ({ timerText, heartsText, dimensions, narrow = false }) => {
  const startDim = dimensions?.start?.length ?? SUMMIT_ATTRIBUTES.length;
  const peakDim = dimensions ? Math.min(5, startDim + dimensions.steps.length) : SUMMIT_ATTRIBUTES.length;
  const tagText = dimensions
    ? peakDim > startDim
      ? `${startDim}D → ${peakDim}D`
      : `${startDim}D board`
    : `${SUMMIT_ATTRIBUTES.length} traits`;
  return (
  <View
    style={[st.metaStripWrap, narrow && st.metaStripWrapNarrow]}
    accessibilityLabel={`${timerText}, ${heartsText}, ${dimensions ? tagText : formatBattleAttributes(SUMMIT_ATTRIBUTES)}`}
  >
    <PaperTextureLayer tone="cream" opacity={0.34} borderRadius={8} />
    <View style={[st.metaLeftGroup, narrow && st.metaLeftGroupNarrow]}>
      <View style={[st.metaItem, narrow && st.metaItemNarrow]}>
        <CraftIcon name="stopwatch" size={narrow ? 13 : 16} />
        <Text style={[st.metaItemText, narrow && st.metaItemTextNarrow]} numberOfLines={1}>
          {timerText}
        </Text>
      </View>
      <Text style={st.metaDot}>•</Text>
      <View style={[st.metaItem, narrow && st.metaItemNarrow]}>
        <CraftIcon name="heart" size={narrow ? 12 : 15} />
        <Text style={[st.metaItemText, narrow && st.metaItemTextNarrow]} numberOfLines={1}>
          {heartsText}
        </Text>
      </View>
      {!narrow && <Text style={st.metaDot}>•</Text>}
    </View>

    <View style={st.traitsRibbonHost}>
      {HAS_SVG_SPARK && (
        <View pointerEvents="none" style={st.traitsRibbonNotch}>
          <Svg width={9} height={narrow ? 22 : 25} viewBox="0 0 9 25" preserveAspectRatio="none">
            <Polygon
              points="0,0 9,0 9,25 0,25 4.8,12.5"
              fill={PAPER.cream}
              stroke="#C9B38F"
              strokeWidth={1.1}
              strokeLinejoin="round"
            />
            <Polygon points="7,1 9,1 9,24 7,24" fill={PAPER.cream} />
          </Svg>
        </View>
      )}
      <View style={[st.traitsRibbonBody, narrow && st.traitsRibbonBodyNarrow]}>
        <PaperTextureLayer tone="cream" opacity={0.44} />
        <View pointerEvents="none" style={st.traitsRibbonStitch} />
        <CraftIcon name="shapes-trio" size={narrow ? 13 : 16} />
        <Text style={[st.traitsRibbonText, narrow && st.traitsRibbonTextNarrow]} numberOfLines={1}>
          {tagText}
        </Text>
      </View>
    </View>
  </View>
  );
};

/** Sculpted layered golden-cream cardstock Parry Showcase Card with directional `→ COUNTER: ... ←` pill (`t4_out_03.jpg`). */
const SummitParryCard: React.FC<{
  spec: ParrySpec;
  isNew: boolean;
  testID?: string;
}> = ({ spec, isNew, testID = 'spire-preview-parry' }) => {
  const colorblind = useColorblind();
  const [expanded, setExpanded] = useState<boolean>(isNew);

  useEffect(() => {
    setExpanded(isNew);
  }, [isNew, spec.attackName]);

  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortParryPenaltyLabel(spec);
  const staggerBonusPct = Math.round((PARRY_RULES.staggerDamageMult - 1) * 100);
  const helperCopy = isSpecific
    ? `${formatParryCounterAction(meta.label)} during wind-up to Parry — Gold Zone stuns (+${staggerBonusPct}% & +${PARRY_RULES.staggerFlatBonus} bonus damage)!`
    : `Match inside the Gold Zone for a PERFECT Parry — stuns the enemy so your next hits deal +${staggerBonusPct}% and +${PARRY_RULES.staggerFlatBonus} bonus damage!`;

  return (
    <View style={st.parryCardHost}>
      <TouchableOpacity
        testID={testID}
        onPress={() => {
          sfx('click');
          setExpanded(v => !v);
        }}
        activeOpacity={0.86}
        hitSlop={{ top: 4, bottom: 4, left: 0, right: 0 }}
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={`${spec.attackName}, ${windupSec} seconds, ${penaltyShort}, Counter: ${meta.shortLabel}. Tap to ${expanded ? 'hide' : 'show'} parry details`}
        style={st.parryCardPlaque}
      >
        <NineSlicePlate
          source={NB3_SUMMIT_ASSETS.parryCard}
          slice={NB3_SUMMIT_SLICES.parryCard.slice}
          edgeWidth={NB3_SUMMIT_SLICES.parryCard.edgeWidth}
          style={st.plateFill}
        />
        <View style={st.parryCardFace}>
          <View style={st.parryHeaderRow}>
            <View style={st.parryLeftCol}>
              <View style={st.parryTitleLine}>
                <CraftIcon name={resolveParryCraftIcon(spec.icon)} size={18} />
                {isNew && (
                  <View testID="parry-new-badge" style={st.parryNewPill}>
                    <Text style={st.parryNewPillText}>NEW</Text>
                  </View>
                )}
                <Text style={st.parryTitle} numberOfLines={1}>
                  {spec.attackName}
                </Text>
              </View>
              <Text style={st.parryMetaSub} numberOfLines={1}>
                {windupSec}s · {penaltyShort}
              </Text>
            </View>

            <View
              style={[
                st.parryCounterPill,
                isSpecific && { borderWidth: 1.4, borderColor: meta.color, backgroundColor: PAPER.cream, borderRadius: 7 },
              ]}
            >
              {!isSpecific && (
                <NineSlicePlate
                  source={NB3_SUMMIT_ASSETS.ranksGold}
                  slice={NB3_SUMMIT_SLICES.ranksGold.slice}
                  edgeWidth={{ top: 8, right: 12, bottom: 9, left: 12 }}
                  style={st.plateFill}
                />
              )}
              <Text
                style={[
                  st.parryCounterText,
                  isSpecific && { color: meta.color },
                ]}
                numberOfLines={1}
              >
                {`→ COUNTER: ${meta.shortLabel} ←`}
              </Text>
            </View>
          </View>

          {expanded && (
            <View style={st.parryDetailWrap}>
              <Text style={st.parryHelperText}>{helperCopy}</Text>
            </View>
          )}
        </View>
      </TouchableOpacity>
    </View>
  );
};

/** Calm Summit Gear Belt inline panel: understated cream selector bar + seam-embedded `MY BELT` label + torn-edge `WeaponExplainer` hero (`t4_out_04.jpg`). */
const SummitGearBelt: React.FC<{
  run: SpireRun;
  onReorder?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
}> = ({ run, onReorder, onSelectEvolution }) => {
  const [inspectId, setInspectId] = useState<string | null>(() => run.weapons[0] ?? null);
  const held = useMemo(() => spireHeldWeapons(run), [run]);
  const builds = useMemo(() => buildSpireWeaponBuilds(run), [run]);
  const equippedEvos = useMemo(() => spireEquippedEvolutions(run), [run]);
  const labTier = run.upgrades?.evolution_lab ?? 0;

  useEffect(() => {
    if (inspectId && !run.weapons.includes(inspectId)) {
      setInspectId(run.weapons[0] ?? null);
    }
  }, [inspectId, run.weapons]);

  if (held.length === 0) return null;

  const understudyIdx = run.weapons.indexOf('understudy');
  const hasUnderstudy = understudyIdx >= 0;
  const showReorder = Boolean(onReorder) && hasUnderstudy && held.length > 1;
  const understudyTarget = understudyIdx > 0 ? held[understudyIdx - 1] : null;
  const inspected = held.find(w => w.id === inspectId) ?? null;
  const isFull = held.length >= MAX_SUMMIT_WEAPONS;
  const testIDPrefix = 'spire-preview-belt';
  const beltLabel = hasUnderstudy
    ? `MY BELT · REORDER (${held.length}/${MAX_SUMMIT_WEAPONS})`
    : `MY BELT (${held.length}/${MAX_SUMMIT_WEAPONS})`;

  return (
    <View style={st.beltSectionWrap} testID={testIDPrefix}>
      {/* Embedded cream section tag straddling the top dashed seam line (`t4_out_04.jpg`) */}
      <View style={st.beltSeamHeaderRow}>
        <View style={st.beltSeamTag}>
          <Text style={st.beltSeamTitle} numberOfLines={1}>
            {beltLabel}
          </Text>
          {isFull && (
            <View style={st.beltFullPill} testID={`${testIDPrefix}-full-badge`}>
              <Text style={st.beltFullPillText}>FULL</Text>
            </View>
          )}
        </View>
        {showReorder && (
          <Text style={st.beltOrderHint} numberOfLines={1}>
            Order matters for Understudy
          </Text>
        )}
      </View>

      {hasUnderstudy && (
        <View style={st.beltUnderstudyBanner} testID={`${testIDPrefix}-understudy-note`}>
          <Text style={st.beltUnderstudyText}>
            {understudyTarget
              ? `Understudy is copying ${understudyTarget.name} (to its left).`
              : 'Understudy is first in belt — move it right ▶ to copy a weapon!'}
          </Text>
        </View>
      )}

      {/* Calm cream-tan weapon selector bar(s) so expanded WeaponExplainer below stays the clear visual hero */}
      <View style={st.beltList}>
        {held.map((w, i) => {
          const lv = run.weaponLevels[w.id] ?? 1;
          const isInspected = inspected?.id === w.id;
          const isCopiedTarget = understudyIdx > 0 && i === understudyIdx - 1;
          return (
            <SpireStatPop key={`${w.id}-${i}`} value={`${w.id}-${i}`}>
              <View
                style={[
                  st.calmBeltRow,
                  isInspected && st.calmBeltRowSelected,
                  isCopiedTarget && st.calmBeltRowCopied,
                ]}
              >
                {showReorder && <Text style={st.beltSlotNum}>{i + 1}</Text>}
                <View style={st.beltChipFlex}>
                  <WeaponChip
                    testID={`${testIDPrefix}-weapon-${w.id}`}
                    weapon={w}
                    level={lv}
                    active={false}
                    style={[st.calmBeltChip, isInspected && st.calmBeltChipInspected]}
                    onPress={() => {
                      sfx('click');
                      setInspectId(prev => (prev === w.id ? null : w.id));
                    }}
                  />
                </View>

                {isCopiedTarget && (
                  <View style={st.beltCopiedPill} testID={`${testIDPrefix}-copied-target`}>
                    <Text style={st.beltCopiedPillText}>COPIED</Text>
                  </View>
                )}

                {showReorder && onReorder && (
                  <View style={st.beltMoveGroup}>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-left-${i}`}
                      small
                      disabled={i === 0}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i - 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} left`}
                      style={[st.beltMoveBtn, i === 0 && st.beltBtnDisabled]}
                    >
                      <Text style={st.beltMoveText}>◀</Text>
                    </SpireTactilePressable>
                    <SpireTactilePressable
                      testID={`${testIDPrefix}-right-${i}`}
                      small
                      disabled={i === held.length - 1}
                      hitSlop={{ top: 6, bottom: 6, left: 4, right: 4 }}
                      onPress={() => {
                        sfx('click');
                        onReorder(i, i + 1);
                      }}
                      accessibilityRole="button"
                      accessibilityLabel={`Move ${w.name} right`}
                      style={[st.beltMoveBtn, i === held.length - 1 && st.beltBtnDisabled]}
                    >
                      <Text style={st.beltMoveText}>▶</Text>
                    </SpireTactilePressable>
                  </View>
                )}
              </View>
            </SpireStatPop>
          );
        })}
      </View>

      {/* Single WeaponExplainer Hero Card (strictly reuses WeaponExplainer.tsx!) */}
      {inspected && (
        <PopIn key={inspected.id}>
          <WeaponExplainer
            weapon={inspected}
            build={builds[inspected.id]}
            defaultOpen
            evolutionMode={onSelectEvolution ? 'select' : 'preview'}
            unlockedEvolutionIds={run.unlockedEvolutions}
            allEvolutionsUnlocked={false}
            evolutionUnlockContext="summit"
            showEvolutionsWhenClosed
            equippedEvolutionId={equippedEvos[inspected.id]}
            beltSynergyIds={beltSynergyAttrSet(run.weapons, inspected.id)}
            evolutionLabTier={labTier}
            onSelectEvolution={onSelectEvolution}
          />
        </PopIn>
      )}
    </View>
  );
};

interface Props {
  run: SpireRun;
  encounter: SpireEncounter;
  coopReady?: SpireCoopReadyBarrier;
  onFight: () => void;
  onInspectBuild: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onBack?: () => void;
}

type PreviewTab = 'briefing' | 'gear';

const SpireEncounterPreview: React.FC<Props> = ({
  run,
  encounter,
  coopReady,
  onFight,
  onInspectBuild,
  onReorderWeapon,
  onSelectEvolution,
  onBack,
}) => {
  const textScale = useTextScale();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const isNarrow = winW > 0 && winW < 360;
  const wideFrame = winW > 540;
  const [tab, setTab] = useState<PreviewTab>('briefing');
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const foeTaunt = foeDef.taunt;
  const displayFoeHp = scaleFoeHpForParty(foeDef.hp, run.coopPartySize ?? 1);
  const loadout = useMemo(() => spireEncounterLoadout(run, encounter), [run, encounter]);
  const isFinalCampaignBoss = encounter.kind === 'boss' && run.act === 1 && !run.endless;
  const heldWeapons = useMemo(() => spireHeldWeapons(run), [run]);
  const beltSynergies = useMemo(() => summarizeBeltSynergies(run.weapons), [run.weapons]);
  const armedEvoCount = useMemo(
    () => Object.keys(spireEquippedEvolutions(run)).length,
    [run]
  );
  const isFirstSpecificCounter =
    encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const challenges = encounter.challenges ?? [];
  const encounterDimensions = encounter.dimensions ?? encounter.foes[0]?.dimensions ?? null;
  const hasMultiWaveDim = encounter.foes.length > 1 && encounter.foes.some(f => Boolean(f.dimensions));
  const waveDimensionSummaries: WaveDimensionSummary[] | undefined = hasMultiWaveDim
    ? encounter.foes
        .map(f => {
          const p = f.dimensions ?? encounter.dimensions;
          return p ? { foeName: foeDisplay(f).name, profile: p } : null;
        })
        .filter((x): x is WaveDimensionSummary => Boolean(x))
    : undefined;

  const summarySlots = useMemo<LoadoutSummarySlot[]>(
    () =>
      Array.from({ length: MAX_SUMMIT_WEAPONS }, (_, i) => ({
        key: i,
        testID: `spire-preview-slot-${i}`,
        weapon: heldWeapons[i],
        onPress: () => setTab('gear'),
      })),
    [heldWeapons]
  );

  const scrollRef = useRef<ScrollView | null>(null);
  const hasParryPreview = Boolean(encounter.parry);
  useAutoSpotlight({
    tourId: 'spire_encounter_preview',
    speaker: run.fighter,
    enabled: !coopReady && tab === 'briefing' && hasParryPreview,
    delayMs: 360,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const fightBtnLabel = coopReady
    ? coopReady.localReady && !coopReady.allyReady
      ? `Waiting for ${coopReady.allyName}…`
      : coopReady.allyReady
        ? 'Fight Together Now!'
        : 'Ready to Fight!'
    : encounter.kind === 'boss'
      ? 'Challenge Boss!'
      : 'Fight!';

  const fightDisabled = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);

  const hasUnderstudy = run.weapons.includes('understudy');
  const eyebrow =
    encounter.kind === 'boss'
      ? run.endless
        ? `ENDLESS ACT ${run.act} BOSS`
        : 'FINAL SUMMIT BOSS'
      : encounter.kind === 'elite'
        ? 'ELITE ENCOUNTER'
        : `FLOOR ${run.floor} · ${biome.name.toUpperCase()}`;

  const offersPassiveDraft =
    encounter.kind === 'elite' ||
    encounter.kind === 'boss' ||
    (encounter.kind === 'skirmish' && (run.stats.skirmishesWon + 1) % 2 === 1);

  const foliage = HEADER_FOLIAGE_PALETTES[encounter.biome] ?? HEADER_FOLIAGE_PALETTES.woods;
  const isLightCanopy = encounter.biome === 'woods' || encounter.biome === 'meadow';
  const isWaitingAlly = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);
  const foeMood = encounter.kind === 'boss' ? 'enraged' : 'menacing';

  const folderTabs = useMemo(
    () => [
      {
        key: 'briefing' as const,
        label: 'Briefing',
        craftIcon: 'book' as CraftIconName,
        craftIconSize: 17,
        testID: 'spire-preview-tab-briefing',
      },
      {
        key: 'gear' as const,
        label: `My Gear (${run.weapons.length}/${MAX_SUMMIT_WEAPONS})`,
        craftIcon: 'gear' as CraftIconName,
        craftIconSize: 17,
        testID: 'spire-preview-tab-gear',
      },
    ],
    [run.weapons.length]
  );

  const handleSelectFolderTab = (nextKey: PreviewTab) => {
    if (nextKey === tab) return;
    sfx('click');
    setTab(nextKey);
  };

  return (
    <View style={[st.root, { backgroundColor: foliage.mid }]} testID="spire-encounter-preview">
      {/* Genuine Nano Banana 3 Layered Cut-Paper Forest Canopy Backdrop (`05-summit-gear` & `09-summit-briefing`) */}
      <View pointerEvents="none" style={st.biomeBackdropWrap}>
        <Image
          source={NB3_SUMMIT_ASSETS.canopyWoods}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={st.biomeBackdropImg}
        />
        {foliage.tintColor && (
          <View
            style={[
              st.biomeBackdropVeil,
              { backgroundColor: foliage.tintColor, opacity: foliage.tintOpacity ?? 0.45 },
            ]}
          />
        )}
      </View>

      <View style={[st.sheet, wideFrame && st.sheetFramed, isShortLandscape && st.sheetCompactLandscape]}>
        {/* Clean Forest-Leaf Biome Header — Zero Stark-White Pill Boxes Over Leaves (Ref 05 & Ref 09) */}
        <View style={[st.headerShell, isShortLandscape && st.headerShellCompact]}>
          <View style={st.forestHeaderRow}>
            <View style={st.forestStandeeHost}>
              <View pointerEvents="none" style={st.forestStandeeShadow} />
              <EnemyAvatar
                testID="preview-enemy-avatar"
                enemy={foe}
                size={isShortLandscape ? 56 : encounter.kind === 'boss' ? 96 : 92}
                mood={foeMood}
                lightweight
                showStandeeBase={false}
                interactive
              />
            </View>
            <View style={st.forestHeaderCopy}>
              <Text
                style={[st.forestEyebrow, !isLightCanopy && st.forestEyebrowDark]}
                numberOfLines={1}
              >
                {eyebrow}
              </Text>
              <View style={st.forestTitlePlate}>
                <PaperTextureLayer tone="cream" opacity={0.48} borderRadius={4} />
                <Text
                  style={[st.forestTitle, { fontSize: scaleText(isShortLandscape ? 16 : 19.5, textScale) }]}
                  numberOfLines={1}
                >
                  {formatVsFoe(foe.name)}
                </Text>
              </View>
              <View style={st.forestMetaRow}>
                <PaperRibbon
                  testID="spire-preview-hp"
                  tone="crimson"
                  notches="right"
                  size="xs"
                >
                  <View style={st.hpRibbonRow}>
                    <CraftIcon name="swords" size={13} />
                    <Text style={st.hpRibbonText} numberOfLines={1}>
                      {`${displayFoeHp.toLocaleString()} HP`}
                    </Text>
                  </View>
                </PaperRibbon>
                <View style={st.difficultyPaperPill}>
                  <Skulls n={encounter.difficulty} />
                </View>
              </View>
              {!isShortLandscape && foeTaunt ? (
                <Text
                  style={[
                    st.forestTaunt,
                    !isLightCanopy && st.forestTauntDark,
                    { fontSize: scaleText(11.5, textScale) },
                  ]}
                  numberOfLines={1}
                >
                  “{foeTaunt}”
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        {/* Genuine Nano Banana 3 Corrugated Cardboard Scrapbook Binder & Stitched Manila Folder (`05-summit-gear` & `09-summit-briefing`) */}
        <View style={st.folderShell}>
          {/* Seamless NB3 Stitched Manila Folder Tabs + Genuine Pastel Rainbow Washi Tape on Active `My Gear` Tab */}
          <View style={st.tabsRowHost} testID="preview-tabs" accessibilityRole="tablist">
            <View style={st.nb3FolderTabsRow}>
              {folderTabs.map(item => {
                const isActive = item.key === tab;
                const tabSlice = isActive ? NB3_SUMMIT_SLICES.tabActive : NB3_SUMMIT_SLICES.tabInactive;
                return (
                  <Pressable
                    key={item.key}
                    testID={item.testID}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: isActive }}
                    hitSlop={{ top: 6, bottom: 4, left: 2, right: 2 }}
                    onPress={() => handleSelectFolderTab(item.key)}
                    style={({ pressed }) => [
                      WEB_POINTER,
                      WEB_TAP_CLEAN,
                      st.nb3FolderTabBtn,
                      isShortLandscape && st.nb3FolderTabBtnCompact,
                      isActive ? st.nb3FolderTabActive : st.nb3FolderTabInactive,
                      pressed && { opacity: 0.9 },
                    ]}
                  >
                    <NineSlicePlate
                      source={isActive ? NB3_SUMMIT_ASSETS.tabActive : NB3_SUMMIT_ASSETS.tabInactive}
                      slice={tabSlice.slice}
                      edgeWidth={tabSlice.edgeWidth}
                      style={st.plateFill}
                    />
                    <View style={st.nb3FolderTabLabelRow}>
                      <CraftIcon name={item.craftIcon} size={isShortLandscape ? 15 : item.craftIconSize} />
                      <Text
                        numberOfLines={1}
                        style={[
                          st.nb3FolderTabLabel,
                          isShortLandscape && st.nb3FolderTabLabelCompact,
                          !isActive && st.nb3FolderTabLabelInactive,
                        ]}
                      >
                        {item.label}
                      </Text>
                    </View>
                  </Pressable>
                );
              })}
            </View>
            {tab === 'gear' && !isShortLandscape && (
              <View pointerEvents="none" style={st.gearTabWashiWrap}>
                <Image
                  source={NB3_SUMMIT_ASSETS.washiStripe}
                  resizeMode="contain"
                  accessibilityIgnoresInvertColors
                  style={st.fullImg}
                />
              </View>
            )}
          </View>

          {/* 9-Slice NB3 Corrugated Cardboard + Peeking Pages + Stitched Cream Dossier Sheet */}
          <View style={[st.folderSheetOuter, isNarrow && st.folderSheetOuterNarrow]}>
            <NineSlicePlate
              source={NB3_SUMMIT_ASSETS.briefingFrame}
              slice={NB3_SUMMIT_SLICES.briefingFrame.slice}
              edgeWidth={NB3_SUMMIT_SLICES.briefingFrame.edgeWidth}
              style={st.briefingFramePlate}
            />

            <ScrollView
              ref={scrollRef}
              style={st.bodyScroll}
              contentContainerStyle={[
                st.folderBodyPad,
                isNarrow && st.folderBodyPadNarrow,
                tab === 'gear' && st.folderBodyPadGear,
                isShortLandscape && BATTLE_BRIEFING_STYLES.bodyCompactLandscape,
              ]}
            >
              {tab === 'briefing' ? (
                <>
                  {isShortLandscape && foeTaunt ? (
                    <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                      <Text
                        style={[
                          BATTLE_BRIEFING_STYLES.bubbleText,
                          { fontSize: scaleText(12.5, textScale) },
                        ]}
                      >
                        “{foeTaunt}”
                      </Text>
                    </View>
                  ) : null}

                  <SummitMetaRibbon
                    timerText={formatRemainingTime(loadout.timer ?? encounter.timer)}
                    heartsText={`${run.hearts}/${run.maxHearts} carry over`}
                    dimensions={encounterDimensions}
                    narrow={isNarrow}
                  />

                  <SummitFoeTrickStrip foe={foe} />

                  {/* Sculpted Layered Golden-Cream Cardstock Signature Parry Card (Ref 09) */}
                  <SpotlightTarget id="spire:preview-parry" scrollRef={scrollRef}>
                    <SummitParryCard
                      spec={encounter.parry}
                      isNew={isFirstSpecificCounter}
                      testID="spire-preview-parry"
                    />
                  </SpotlightTarget>

                  {encounter.hazards && (
                    <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />
                  )}
                  {(encounterDimensions || encounter.shadingSurge) && (
                    <DimensionLadderCard
                      profile={encounterDimensions}
                      waveProfiles={waveDimensionSummaries}
                      hasShadingSurge={encounter.shadingSurge}
                      testID="spire-preview-dimensions"
                    />
                  )}

                  {/* Victory Spoils — Warm Cream Ribbon + Textured Kraft Tray & Spoil Pills */}
                  <View style={st.spoilsSection}>
                    <PaperRibbon
                      label="VICTORY SPOILS"
                      tone="cream"
                      notches="right"
                      stitched
                      size="xs"
                      style={st.spoilsRibbon}
                      textStyle={st.spoilsRibbonText}
                    />
                    <View style={st.lootStrip}>
                      <PaperTextureLayer tone="kraft" opacity={0.3} blendMode="multiply" borderRadius={8} />
                      <View style={st.lootPill}>
                        <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
                        <CraftIcon name="coin" size={16} />
                        <Text style={st.lootCoinText}>{encounter.coinReward}¢</Text>
                      </View>
                      {isFinalCampaignBoss ? (
                        <View style={st.lootPill}>
                          <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
                          <Text style={st.lootText}>Summit Victory</Text>
                        </View>
                      ) : (
                        <>
                          <View style={st.lootPill}>
                            <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
                            <Text style={st.lootText}>Weapon Draft</Text>
                          </View>
                          {offersPassiveDraft && (
                            <View style={st.lootPill}>
                              <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
                              <Text style={st.lootText}>Skill Draft</Text>
                            </View>
                          )}
                        </>
                      )}
                      {encounter.kind === 'elite' && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-elite-evo">
                          <CraftIcon name="sparkles" size={14} />
                          <Text style={st.evoLootText}>Evolution (1 of 3)</Text>
                        </View>
                      )}
                      {shouldOfferScalingPassiveDraft(run, encounter) && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-scaling-passive">
                          <CraftIcon name="crown" size={14} />
                          <Text style={st.evoLootText}>Scaling Passive (1 of 3)</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Bonus Challenges with Crisp Folded Teal Swallowtail Paper Ribbons (Ref 09) */}
                  {challenges.length > 0 && (
                    <View style={st.challengesBox} testID="spire-preview-challenges">
                      <BattleGoalsHeader title="BONUS CHALLENGES" />
                      {challenges.map(ch => (
                        <BattleGoalCard
                          key={ch.id}
                          leading={<CraftIcon name="trophy" size={20} />}
                          text={ch.text}
                          subtext={ch.inspiredBy}
                          trailing={<DenimChallengeRibbon label={ch.rewardLabel} />}
                        />
                      ))}
                    </View>
                  )}

                  <BattleLoadoutSummaryCard
                    fighter={run.fighter}
                    scalingPassive={run.scalingPassive}
                    subtitle={hasUnderstudy ? 'Tap to inspect or reorder' : 'Tap to inspect gear'}
                    onOpenLoadout={() => setTab('gear')}
                    slots={summarySlots}
                    synergies={beltSynergies}
                    synergiesTestID="spire-preview-synergy"
                    showEvolutionStatus
                    armedEvoCount={armedEvoCount}
                  />
                </>
              ) : (
                <View style={st.gearStack}>
                  <SummitGearBelt
                    run={run}
                    onReorder={onReorderWeapon}
                    onSelectEvolution={onSelectEvolution}
                  />

                  <PaperSurface
                    tone="creamDeep"
                    stitched
                    tornBottom
                    stitchInset={3.5}
                    radius={12}
                    elevation="sm"
                    borderColor="#CEBC9E"
                    contentStyle={st.passivesSectionInner}
                  >
                    <Text style={BATTLE_BRIEFING_STYLES.section}>
                      {run.fighter.toUpperCase()} PASSIVES
                    </Text>
                    <FighterPassivesList
                      fighter={run.fighter}
                      scalingPassive={run.scalingPassive}
                      frameless
                    />
                  </PaperSurface>

                  {run.skillNodes.length > 0 && (
                    <View style={st.skillGroup}>
                      <PaperRibbon
                        label={`MASTERED PASSIVES (${run.skillNodes.length})`}
                        tone="lavender"
                        notches="right"
                        size="xs"
                      />
                      {run.skillNodes.map(id => (
                        <SkillNodeRow key={id} nodeId={id} />
                      ))}
                    </View>
                  )}

                  <StitchedButton
                    testID="spire-preview-inspect-build"
                    size="sm"
                    variant="cream"
                    fullWidth
                    accessibilityLabel="Full Build & Evolutions"
                    onPress={() => {
                      sfx('click');
                      onInspectBuild();
                    }}
                  >
                    <View style={st.ctaIconRow}>
                      <CraftIcon name="gear" size={16} />
                      <Text style={st.inspectBtnText} numberOfLines={1}>Full Build &amp; Evolutions</Text>
                    </View>
                  </StitchedButton>
                </View>
              )}
            </ScrollView>
          </View>
        </View>

        <BattleBriefingFooter
          compactLandscape={isShortLandscape}
          style={st.footerPaper}
          statusBanner={
            coopReady && (coopReady.localReady || coopReady.allyReady) ? (
              <View style={st.coopReadyStrip} testID="spire-preview-coop-status">
                <CraftIcon
                  name={
                    coopReady.localReady && !coopReady.allyReady
                      ? 'stopwatch'
                      : 'check-badge'
                  }
                  size={15}
                />
                <Text style={st.coopReadyText}>
                  {coopReady.localReady && !coopReady.allyReady
                    ? (coopReady.totalPlayers ?? 2) > 2
                      ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
                      : `Waiting for ${coopReady.allyName}…`
                    : (coopReady.totalPlayers ?? 2) > 2
                      ? 'All allies ready ✓'
                      : `${coopReady.allyName} is ready ✓`}
                </Text>
              </View>
            ) : undefined
          }
        >
          {/* Lock exiting Before Battle in Co-Op once the party has agreed to enter */}
          {onBack && !coopReady && (
            <SpireTactilePressable
              testID="spire-preview-back"
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => {
                sfx('click');
                onBack();
              }}
              style={[st.nb3BackBtn, isShortLandscape && st.nb3FooterBtnCompact]}
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.ascCard}
                slice={NB3_SUMMIT_SLICES.ascCard.slice}
                edgeWidth={NB3_SUMMIT_SLICES.ascCard.edgeWidth}
                style={st.plateFill}
              />
              <Text style={st.backCtaText} numberOfLines={1}>Back</Text>
            </SpireTactilePressable>
          )}
          <SpotlightTarget id="spire:preview-fight" style={onBack && !coopReady ? st.fightBtnFlex : st.flexOne}>
            <View style={st.fightBtnHost}>
              <SpireTactilePressable
                testID="spire-enter-fight"
                accessibilityRole="button"
                accessibilityLabel={fightBtnLabel}
                disabled={fightDisabled}
                onPress={() => {
                  sfx('confirm');
                  onFight();
                }}
                style={[
                  st.nb3FightBtn,
                  isShortLandscape && st.nb3FooterBtnCompact,
                  fightDisabled && { opacity: 0.5 },
                ]}
              >
                <NineSlicePlate
                  source={NB3_SUMMIT_ASSETS.hubCtaGold}
                  slice={NB3_SUMMIT_SLICES.hubCtaGold.slice}
                  edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth}
                  style={st.plateFill}
                />
                <View style={st.ctaIconRow}>
                  {isWaitingAlly ? (
                    <CraftIcon name="stopwatch" size={17} />
                  ) : (
                    <CraftIcon name="swords" size={20} />
                  )}
                  <Text style={st.fightCtaText} numberOfLines={1}>{fightBtnLabel}</Text>
                </View>
              </SpireTactilePressable>
              {!fightDisabled && HAS_SVG_SPARK && (
                <View pointerEvents="none" style={st.fightSparkBadge}>
                  <Svg width={22} height={22} viewBox="0 0 24 24">
                    <Polygon
                      points="10,1 12.2,7.6 18.8,9.8 12.2,12 10,18.6 7.8,12 1.2,9.8 7.8,7.6"
                      fill={PAPER.goldLight}
                      stroke={PAPER.ink}
                      strokeWidth={1.3}
                      strokeLinejoin="round"
                    />
                    <Polygon
                      points="19.2,13 20.3,16.2 23.4,17.3 20.3,18.4 19.2,21.6 18.1,18.4 15,17.3 18.1,16.2"
                      fill={PAPER.gold}
                      stroke={PAPER.ink}
                      strokeWidth={1.1}
                      strokeLinejoin="round"
                    />
                  </Svg>
                </View>
              )}
            </View>
          </SpotlightTarget>
        </BattleBriefingFooter>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', position: 'relative', overflow: 'hidden' },
  plateFill: {
    zIndex: 0,
  },
  fullImg: {
    width: '100%',
    height: '100%',
  },
  biomeBackdropWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 196,
    overflow: 'hidden',
  },
  biomeBackdropImg: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  biomeBackdropVeil: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.24,
  },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    overflow: 'hidden',
    zIndex: 2,
  },
  sheetFramed: {
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: PAPER.kraftRim,
  },
  sheetCompactLandscape: { maxWidth: 640 },
  headerShell: {
    paddingHorizontal: 12,
    paddingTop: 6,
    paddingBottom: 5,
  },
  headerShellCompact: {
    paddingVertical: 3,
  },
  forestHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  forestStandeeHost: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  forestStandeeShadow: {
    position: 'absolute',
    bottom: 2,
    width: 68,
    height: 11,
    borderRadius: 999,
    backgroundColor: 'rgba(26, 38, 22, 0.28)',
  },
  forestHeaderCopy: {
    flex: 1,
    minWidth: 0,
    gap: 3.5,
  },
  forestEyebrow: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    color: '#223621',
  },
  forestEyebrowDark: {
    color: PAPER.cream,
  },
  forestTitlePlate: {
    position: 'relative',
    alignSelf: 'flex-start',
    backgroundColor: PAPER.cream,
    borderRadius: 4,
    borderWidth: 1,
    borderBottomWidth: 2,
    borderColor: '#D6C4A4',
    borderBottomColor: '#BDA782',
    paddingHorizontal: 9,
    paddingVertical: 2,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  forestTitle: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: -0.2,
  },
  forestMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
  },
  hpRibbonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  hpRibbonText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
  },
  difficultyPaperPill: {
    backgroundColor: 'rgba(250, 245, 232, 0.88)',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#CEBA99',
    paddingHorizontal: 6.5,
    paddingVertical: 2,
  },
  forestTaunt: {
    fontFamily: BODY_FONT,
    fontStyle: 'italic',
    fontWeight: '700',
    color: '#243723',
  },
  forestTauntDark: {
    color: PAPER.cream,
  },
  folderShell: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    paddingTop: 2,
    overflow: 'visible',
  },
  tabsRowHost: {
    position: 'relative',
    zIndex: 6,
    paddingHorizontal: 18,
    marginBottom: -13,
    overflow: 'visible',
  },
  nb3FolderTabsRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
  },
  nb3FolderTabBtn: {
    flex: 1,
    position: 'relative',
    minHeight: 38,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nb3FolderTabBtnCompact: {
    minHeight: 32,
    paddingVertical: 5,
    paddingHorizontal: 8,
  },
  nb3FolderTabActive: {
    zIndex: 4,
    paddingBottom: 10,
  },
  nb3FolderTabInactive: {
    zIndex: 1,
    marginTop: 4,
    minHeight: 34,
  },
  nb3FolderTabLabelRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    maxWidth: '100%',
  },
  nb3FolderTabLabel: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.15,
  },
  nb3FolderTabLabelCompact: {
    fontSize: 11.5,
  },
  nb3FolderTabLabelInactive: {
    color: '#4F3E2F',
  },
  gearTabWashiWrap: {
    position: 'absolute',
    top: -8,
    right: 42,
    width: 66,
    aspectRatio: NB3_SUMMIT_METRICS.washiStripeAspect,
    transform: [{ rotate: '-3deg' }],
    zIndex: 12,
  },
  folderSheetOuter: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    paddingHorizontal: 15,
    paddingTop: 15,
    paddingBottom: 12,
    zIndex: 3,
  },
  folderSheetOuterNarrow: {
    paddingHorizontal: 11,
  },
  briefingFramePlate: {
    zIndex: 0,
  },
  bodyScroll: {
    flex: 1,
    minHeight: 0,
    zIndex: 2,
  },
  folderBodyPad: {
    paddingHorizontal: 9,
    paddingTop: 6,
    paddingBottom: 10,
    gap: 6,
  },
  folderBodyPadNarrow: {
    paddingHorizontal: 5,
  },
  folderBodyPadGear: {
    paddingHorizontal: 7,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 7,
  },
  metaStripWrap: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    backgroundColor: '#EFE4CE',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#D6C4A4',
    paddingHorizontal: 8,
    paddingVertical: 4,
    overflow: 'visible',
  },
  metaStripWrapNarrow: {
    gap: 3,
    paddingHorizontal: 5,
    paddingVertical: 3,
  },
  metaLeftGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexShrink: 1,
    minWidth: 0,
  },
  metaLeftGroupNarrow: {
    gap: 3,
  },
  metaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flexShrink: 1,
    minWidth: 0,
  },
  metaItemNarrow: {
    gap: 2.5,
  },
  metaItemText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  metaItemTextNarrow: {
    fontSize: 10.2,
    letterSpacing: -0.25,
  },
  metaDot: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#B59F7E',
  },
  traitsRibbonHost: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    ...PAPER_SHADOW.sm,
  },
  traitsRibbonNotch: {
    width: 9,
    height: 25,
    marginRight: -1,
  },
  traitsRibbonBody: {
    position: 'relative',
    minHeight: 25,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderTopWidth: 1.1,
    borderBottomWidth: 1.3,
    borderRightWidth: 1.1,
    borderColor: '#C9B38F',
    borderTopRightRadius: 3,
    borderBottomRightRadius: 3,
    paddingHorizontal: 8,
    overflow: 'hidden',
  },
  traitsRibbonBodyNarrow: {
    minHeight: 22,
    gap: 3,
    paddingHorizontal: 5,
  },
  traitsRibbonStitch: {
    position: 'absolute',
    top: 2,
    right: 2,
    bottom: 2,
    left: 2,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(165, 138, 99, 0.48)',
  },
  traitsRibbonText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  traitsRibbonTextNarrow: {
    fontSize: 10,
  },
  trickStripHost: {
    position: 'relative',
    marginVertical: 2,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  trickStripRow: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    zIndex: 2,
  },
  trickStripLabel: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#A12B25',
  },
  trickStripText: {
    flex: 1,
    fontFamily: BODY_FONT,
    fontSize: 12,
    fontWeight: '700',
    color: PAPER.ink,
    lineHeight: 16,
  },
  parryCardHost: {
    position: 'relative',
    marginHorizontal: -4,
    overflow: 'visible',
  },
  parryCardPlaque: {
    position: 'relative',
    paddingHorizontal: 20,
    paddingVertical: 12,
    minHeight: 58,
    justifyContent: 'center',
  },
  parryCardFace: {
    position: 'relative',
    zIndex: 2,
    justifyContent: 'center',
  },
  parryHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 6,
  },
  parryLeftCol: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 102,
    gap: 1.5,
  },
  parryTitleLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minWidth: 0,
  },
  parryNewPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 4,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 4.5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  parryNewPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    color: PAPER.ink,
    letterSpacing: 0.4,
  },
  parryTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 13,
    fontWeight: '900',
    color: PAPER.ink,
  },
  parryMetaSub: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
    paddingLeft: 20,
  },
  parryCounterPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 11,
    paddingVertical: 6,
    flexShrink: 0,
    maxWidth: '100%',
  },
  parryCounterText: {
    position: 'relative',
    zIndex: 2,
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    letterSpacing: 0.15,
    color: PAPER.ink,
  },
  parryDetailWrap: {
    marginTop: 7,
    paddingTop: 7,
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderTopColor: '#DFC58A',
  },
  parryHelperText: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '600',
    color: PAPER.inkMuted,
  },
  beltSectionWrap: {
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.25,
    borderColor: '#CDB794',
    paddingHorizontal: 9,
    paddingTop: 12,
    paddingBottom: 9,
    gap: 7,
    marginTop: 5,
    ...PAPER_SHADOW.sm,
  },
  beltSeamHeaderRow: {
    position: 'absolute',
    top: -10,
    left: 8,
    right: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
    zIndex: 6,
  },
  beltSeamTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: PAPER.cream,
    borderWidth: 1,
    borderColor: '#D6C2A0',
    borderRadius: 4,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
    flexShrink: 1,
    minWidth: 0,
  },
  beltSeamTitle: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.85,
    color: PAPER.ink,
  },
  beltFullPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
    flexShrink: 0,
  },
  beltFullPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
  beltOrderHint: {
    flexShrink: 1,
    fontFamily: BODY_FONT,
    fontSize: 10.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
    backgroundColor: PAPER.cream,
    paddingHorizontal: 4,
  },
  beltUnderstudyBanner: {
    backgroundColor: '#FAF1D6',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: PAPER.goldDark,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  beltUnderstudyText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#7C510C',
  },
  beltList: {
    gap: 5,
  },
  calmBeltRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F4E9D6',
    borderWidth: 1,
    borderColor: '#CEBA9B',
    borderRadius: 9,
    paddingHorizontal: 4,
    paddingVertical: 3,
  },
  calmBeltRowSelected: {
    backgroundColor: '#F3E7D2',
    borderColor: '#C1A986',
  },
  calmBeltRowCopied: {
    borderColor: PAPER.goldDark,
    backgroundColor: '#FAF1D6',
  },
  beltSlotNum: {
    width: 16,
    textAlign: 'center',
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.inkMuted,
    fontVariant: ['tabular-nums'],
  },
  beltChipFlex: {
    flex: 1,
    minWidth: 0,
  },
  calmBeltChip: {
    backgroundColor: 'transparent',
    borderWidth: 0,
    borderBottomWidth: 0,
    paddingVertical: 4,
    paddingHorizontal: 6,
    shadowOpacity: 0,
    elevation: 0,
  },
  calmBeltChipInspected: {
    backgroundColor: 'transparent',
  },
  beltCopiedPill: {
    backgroundColor: PAPER.goldLight,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    borderRadius: 5,
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
  beltCopiedPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: PAPER.ink,
  },
  beltMoveGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  beltMoveBtn: {
    width: 28,
    height: 28,
    borderRadius: 6,
    borderWidth: 1.4,
    borderBottomWidth: 2.2,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    backgroundColor: PAPER.cream,
    alignItems: 'center',
    justifyContent: 'center',
    ...PAPER_SHADOW.sm,
  },
  beltMoveText: {
    fontSize: 11,
    fontWeight: '900',
    color: PAPER.ink,
  },
  beltBtnDisabled: {
    opacity: 0.35,
  },
  spoilsSection: { gap: 3.5 },
  spoilsRibbon: { alignSelf: 'flex-start' },
  spoilsRibbonText: { fontSize: 10, letterSpacing: 0.85, color: PAPER.ink },
  lootStrip: {
    position: 'relative',
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 5.5,
    backgroundColor: PAPER.kraftTray,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: '#CEB692',
    paddingHorizontal: 8,
    paddingVertical: 5.5,
    overflow: 'hidden',
  },
  lootPill: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D2C0A0',
    paddingHorizontal: 7.5,
    paddingVertical: 3.5,
    overflow: 'hidden',
    ...PAPER_SHADOW.sm,
  },
  lootPillEvo: {
    backgroundColor: PAPER.lavenderBanner,
    borderColor: '#C3B0DF',
  },
  lootCoinText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  lootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    color: PAPER.ink,
  },
  evoLootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: '#4C1D95',
  },
  challengesBox: { gap: 4.5 },
  denimRibbonHost: {
    position: 'relative',
    minHeight: 28,
    paddingLeft: 18,
    paddingRight: 13,
    paddingTop: 3.5,
    paddingBottom: 6.5,
    justifyContent: 'center',
    alignItems: 'center',
    flexShrink: 1,
    maxWidth: '58%',
    marginRight: -11,
  },
  challengeRewardText: {
    position: 'relative',
    zIndex: 2,
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  gearStack: { gap: 7 },
  passivesSectionInner: {
    padding: 9,
    gap: 5,
  },
  skillGroup: { gap: 5 },
  footerPaper: {
    backgroundColor: PAPER.creamDeep,
    borderTopColor: '#CBB692',
    paddingVertical: 8,
  },
  nb3BackBtn: {
    flex: 3.2,
    position: 'relative',
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  nb3FightBtn: {
    position: 'relative',
    width: '100%',
    minHeight: 46,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 18,
    paddingVertical: 8,
  },
  nb3FooterBtnCompact: {
    minHeight: 38,
    paddingVertical: 5,
  },
  backCtaText: {
    position: 'relative',
    zIndex: 2,
    fontFamily: DISPLAY_FONT,
    fontSize: 14,
    fontWeight: '900',
    color: PAPER.ink,
    textTransform: 'uppercase',
    letterSpacing: 0.9,
  },
  fightBtnFlex: { flex: 6.8 },
  fightBtnHost: {
    position: 'relative',
    width: '100%',
    overflow: 'visible',
  },
  fightSparkBadge: {
    position: 'absolute',
    top: -9,
    right: 8,
    zIndex: 12,
  },
  ctaIconRow: {
    position: 'relative',
    zIndex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    maxWidth: '100%',
  },
  fightCtaText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 15.5,
    fontWeight: '900',
    letterSpacing: 0.9,
    textTransform: 'uppercase',
    color: PAPER.ink,
  },
  inspectBtnText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 12.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.ink,
  },
  flexOne: { flex: 1 },
  coopReadyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#D6EFEA',
    borderWidth: 1,
    borderColor: PAPER.teal,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coopReadyText: {
    fontFamily: BODY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: PAPER.tealDark,
  },
});

export default SpireEncounterPreview;
