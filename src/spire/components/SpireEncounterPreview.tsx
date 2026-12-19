/**
 * Starfall Summit — Adventure-Style 4-Tab Pre-Fight Briefing Screen
 * (`Brief` | `Enemy` | `Goals` | `Belt`).
 * Reuses `BattleBriefingChrome`, `SpireFolderTabs`, and `SpireBeltBar` (`variant="seam"`).
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { Polygon, Svg } from 'react-native-svg';
import Icon, { type IconName } from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { CraftIcon, PaperRibbon, PaperSurface, PaperTextureLayer, StitchedButton, type CraftIconName } from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_SUMMIT_ASSETS, NB3_SUMMIT_SLICES } from '@/components/papercraft/nb3SummitAssets';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTime } from '@/utils/timeFormat';
import { formatCoins } from '@/utils/currency';
import { formatVsFoe } from '@/adventure/battleLabels';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay, type FoeDisplay } from '@/adventure/data/foes';
import { PARRY_RULES, parryPenaltyText } from '@/adventure/data/parry';
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import {
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  formatBattleAttributes,
  type LoadoutSummarySlot,
} from '@/adventure/components/BattleBriefingChrome';
import { FighterPassivesList, HazardNotices } from '@/adventure/components/SharedCards';
import { DimensionLadderCard, type WaveDimensionSummary } from '@/adventure/components/DimensionLadderCard';
import { AnimatedDisclosure, Skulls } from '@/adventure/components/ui';
import type { BiomeId, DimensionProfile, ParrySpec } from '@/adventure/types';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty, spireEncounterLoadout, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import { SpireCrossfadeSwap, SpireTactilePressable } from './SpireMotion';
import { SpireFolderTabs, formatCoopWaitText, isSvgEl, spireUiStyles, type SpireFolderTabItem } from './spireUi';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;
const HAS_SVG_SPARK = isSvgEl(Svg) && isSvgEl(Polygon);

const HEADER_FOLIAGE_PALETTES: Record<BiomeId, { mid: string; tintColor?: string; tintOpacity?: number }> = {
  woods: { mid: '#5D8755' },
  meadow: { mid: '#72A362', tintColor: '#A9C878', tintOpacity: 0.18 },
  canyon: { mid: '#A86B49', tintColor: '#9C4D27', tintOpacity: 0.54 },
  peaks: { mid: '#63839C', tintColor: '#2D5278', tintOpacity: 0.52 },
  summit: { mid: '#4D447B', tintColor: '#251D52', tintOpacity: 0.62 },
};

function resolveParryCraftIcon(icon: IconName): CraftIconName {
  if (/shield|shell/.test(icon)) return 'shield';
  if (/skull|death|poison/.test(icon)) return 'skull';
  if (/sword|blade|claw|axe/.test(icon)) return 'swords';
  if (/hourglass|clock|stopwatch|time/.test(icon)) return 'stopwatch';
  if (/star|sparkle|crystal|lightning/.test(icon)) return 'sparkles';
  return 'flame';
}

const shortParryPenaltyLabel = (spec: ParrySpec): string => {
  if (spec.penalty === 'heart') return `−${spec.penaltyAmount ?? 1}♥`;
  if (spec.penalty === 'time') return `−${spec.penaltyAmount ?? 8}s`;
  if (spec.penalty === 'glancing') return 'glancing';
  return parryPenaltyText(spec.penalty, spec.penaltyAmount)
    .replace(/^Unparried:\s*/i, '')
    .replace('non-lethal', "won't KO");
};

const formatParryCounterAction = (label: string): string => {
  const trimmed = label.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return /match$/i.test(trimmed) ? `Make ${article} ${trimmed}` : `Make ${article} ${trimmed} match`;
};

const SummitFoeTrickStrip: React.FC<{ foe: FoeDisplay }> = ({ foe }) => {
  if (!foe.ability) return null;
  return (
    <View style={st.trickStripHost}>
      <NineSlicePlate
        source={NB3_SUMMIT_ASSETS.trickStrip}
        slice={NB3_SUMMIT_SLICES.trickStrip.slice}
        edgeWidth={NB3_SUMMIT_SLICES.trickStrip.edgeWidth}
        style={spireUiStyles.plateFill}
      />
      <View style={st.trickStripRow}>
        <EnemyAvatar enemy={foe} size={28} mood="menacing" variant="closeup" showStandeeBase={false} lightweight />
        <Text style={st.trickStripText}>
          <Text style={st.trickStripLabel}>{foe.name}&apos;s Trick: </Text>
          {foe.ability}
        </Text>
      </View>
    </View>
  );
};

const DenimChallengeRibbon: React.FC<{ label: string }> = ({ label }) => (
  <View style={st.denimRibbonHost}>
    <NineSlicePlate
      source={NB3_SUMMIT_ASSETS.ribbonTeal}
      slice={NB3_SUMMIT_SLICES.ribbonTeal.slice}
      edgeWidth={NB3_SUMMIT_SLICES.ribbonTeal.edgeWidth}
      style={spireUiStyles.plateFill}
    />
    <Text style={st.challengeRewardText} numberOfLines={1}>{label}</Text>
  </View>
);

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
      ? `${startDim} → ${peakDim} traits`
      : `${startDim} ${startDim === 1 ? 'trait' : 'traits'}`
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
          <Text style={[st.metaItemText, narrow && st.metaItemTextNarrow]} numberOfLines={1}>{timerText}</Text>
        </View>
        <Text style={st.metaDot}>•</Text>
        <View style={[st.metaItem, narrow && st.metaItemNarrow]}>
          <CraftIcon name="heart" size={narrow ? 12 : 15} />
          <Text style={[st.metaItemText, narrow && st.metaItemTextNarrow]} numberOfLines={1}>{heartsText}</Text>
        </View>
        {!narrow && <Text style={st.metaDot}>•</Text>}
      </View>

      <View style={st.traitsRibbonHost}>
        {HAS_SVG_SPARK && (
          <View pointerEvents="none" style={st.traitsRibbonNotch}>
            <Svg width={9} height={narrow ? 22 : 25} viewBox="0 0 9 25" preserveAspectRatio="none">
              <Polygon points="0,0 9,0 9,25 0,25 4.8,12.5" fill={PAPER.cream} stroke="#C9B38F" strokeWidth={1.1} strokeLinejoin="round" />
              <Polygon points="7,1 9,1 9,24 7,24" fill={PAPER.cream} />
            </Svg>
          </View>
        )}
        <View style={[st.traitsRibbonBody, narrow && st.traitsRibbonBodyNarrow]}>
          <PaperTextureLayer tone="cream" opacity={0.44} />
          <View pointerEvents="none" style={st.traitsRibbonStitch} />
          <CraftIcon name="shapes-trio" size={narrow ? 13 : 16} />
          <Text style={[st.traitsRibbonText, narrow && st.traitsRibbonTextNarrow]} numberOfLines={1}>{tagText}</Text>
        </View>
      </View>
    </View>
  );
};

const SummitParryCard: React.FC<{ spec: ParrySpec; isNew: boolean; testID?: string }> = ({
  spec,
  isNew,
  testID = 'spire-preview-parry',
}) => {
  const colorblind = useColorblind();
  const [expanded, setExpanded] = useState(isNew);

  useEffect(() => {
    setExpanded(isNew);
  }, [isNew, spec.attackName]);

  const meta = formatParryCounterMeta(spec.counter, colorblind);
  const isSpecific = spec.counter.kind !== 'any';
  const windupSec = Math.round(spec.windupMs / 1000);
  const penaltyShort = shortParryPenaltyLabel(spec);
  const helperCopy = isSpecific
    ? `${formatParryCounterAction(meta.label)} during wind-up to Counter (+${PARRY_RULES.counterParryFlat} & ×${PARRY_RULES.counterParryMult}) — Gold Zone explodes for +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult}!`
    : `Make any match during wind-up to Counter (+${PARRY_RULES.anyParryFlat} & ×${PARRY_RULES.anyParryMult}) — Gold Zone explodes for +${PARRY_RULES.perfectParryFlat} & ×${PARRY_RULES.perfectParryMult}!`;

  return (
    <View style={st.parryCardHost}>
      <SpireTactilePressable
        testID={testID}
        small
        onPress={() => { sfx('click'); setExpanded(v => !v); }}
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
          style={spireUiStyles.plateFill}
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
                <Text style={st.parryTitle} numberOfLines={1}>{spec.attackName}</Text>
              </View>
              <Text style={st.parryMetaSub} numberOfLines={1}>{windupSec}s · {penaltyShort}</Text>
            </View>

            <View style={[st.parryCounterPill, isSpecific && { borderWidth: 1.4, borderColor: meta.color, backgroundColor: PAPER.cream, borderRadius: 7 }]}>
              {!isSpecific && (
                <NineSlicePlate
                  source={NB3_SUMMIT_ASSETS.ranksGold}
                  slice={NB3_SUMMIT_SLICES.ranksGold.slice}
                  edgeWidth={{ top: 8, right: 12, bottom: 9, left: 12 }}
                  style={spireUiStyles.plateFill}
                />
              )}
              <Text style={[st.parryCounterText, isSpecific && { color: meta.color }]} numberOfLines={1}>
                {`→ COUNTER: ${meta.shortLabel} ←`}
              </Text>
            </View>
          </View>

          <AnimatedDisclosure visible={expanded}>
            <View style={st.parryDetailWrap}>
              <Text style={st.parryHelperText}>{helperCopy}</Text>
            </View>
          </AnimatedDisclosure>
        </View>
      </SpireTactilePressable>
    </View>
  );
};

interface Props {
  run: SpireRun;
  encounter: SpireEncounter;
  coopReady?: SpireCoopReadyBarrier;
  hasSeenCounter?: boolean;
  onFight: () => void;
  onInspectBuild: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onBack?: () => void;
}

type PreviewTab = 'briefing' | 'enemy' | 'goals' | 'gear';

const SpireEncounterPreview: React.FC<Props> = ({
  run,
  encounter,
  coopReady,
  hasSeenCounter = true,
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
  useEffect(() => {
    setTab('briefing');
  }, [encounter.id]);
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const foeTaunt = foeDef.taunt;
  const displayFoeHp = scaleFoeHpForParty(foeDef.hp, run.coopPartySize ?? 1);
  const loadout = useMemo(() => spireEncounterLoadout(run, encounter), [run, encounter]);
  const isFinalCampaignBoss = encounter.kind === 'boss' && run.act === 1 && !run.endless;
  const heldWeapons = useMemo(() => spireHeldWeapons(run), [run]);
  const beltSynergies = useMemo(() => summarizeBeltSynergies(run.weapons), [run.weapons]);
  const armedEvoCount = useMemo(() => Object.keys(spireEquippedEvolutions(run)).length, [run]);
  const isFirstAnyCounter = encounter.parry.counter.kind === 'any' && !hasSeenCounter && run.stats.floorsCleared === 0 && run.stats.parries === 0;
  const isFirstSpecificCounter = encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const isNewParry = isFirstSpecificCounter || isFirstAnyCounter;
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
    [heldWeapons],
  );

  const scrollRef = useRef<ScrollView | null>(null);
  const spotlight = useAutoSpotlight({
    tourId: 'spire_encounter_preview',
    speaker: run.fighter,
    enabled: !coopReady && tab === 'briefing' && Boolean(encounter.parry),
    delayMs: 360,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  const isWaitingAlly = Boolean(coopReady && coopReady.localReady && !coopReady.allyReady);
  const fightBtnLabel = coopReady
    ? isWaitingAlly
      ? coopReady.totalPlayers && coopReady.totalPlayers > 2
        ? `Waiting for ${coopReady.allyName} (${coopReady.readyCount ?? 1}/${coopReady.totalPlayers} ready)…`
        : `Waiting for ${coopReady.allyName}…`
      : coopReady.allyReady
        ? 'Fight Together Now!'
        : 'Ready to Fight!'
    : encounter.kind === 'boss'
      ? 'Challenge Boss!'
      : 'Fight!';

  const hasUnderstudy = run.weapons.includes('understudy');
  const eyebrow =
    encounter.kind === 'boss'
      ? run.endless
        ? `ENDLESS ACT ${run.act} BOSS`
        : 'FINAL SUMMIT BOSS'
      : encounter.kind === 'elite'
        ? 'ELITE ENCOUNTER'
        : `FLOOR ${run.floor} · ${biome.name.toUpperCase()}`;
  const foliage = HEADER_FOLIAGE_PALETTES[encounter.biome] ?? HEADER_FOLIAGE_PALETTES.woods;
  const isLightCanopy = encounter.biome === 'woods' || encounter.biome === 'meadow';

  const isCompactHeaderTab = tab !== 'briefing';
  const slimHeader = isShortLandscape || isCompactHeaderTab;

  const folderTabs = useMemo<readonly SpireFolderTabItem<PreviewTab>[]>(
    () => [
      {
        id: 'briefing',
        label: 'Brief',
        icon: 'book',
        accessibilityLabel: 'Battle Brief',
        testID: 'spire-preview-tab-briefing',
      },
      {
        id: 'enemy',
        label: 'Enemy',
        icon: 'skull',
        accessibilityLabel: encounter.foes.length > 1 ? `Enemy, ${encounter.foes.length} waves` : 'Enemy details',
        testID: 'spire-preview-tab-enemy',
      },
      {
        id: 'goals',
        label: 'Goals',
        icon: 'star',
        accessibilityLabel: challenges.length > 0 ? `Goals and ${challenges.length} bonus challenges` : 'Goals and rewards',
        testID: 'spire-preview-tab-goals',
      },
      {
        id: 'gear',
        label: 'Belt',
        icon: 'briefcase',
        accessibilityLabel: `Weapon Belt, ${run.weapons.length} of ${MAX_SUMMIT_WEAPONS} slots equipped`,
        testID: 'spire-preview-tab-gear',
      },
    ],
    [encounter.foes.length, challenges.length, run.weapons.length],
  );

  const spoilsPillsEl = (
    <>
      <View style={st.lootPill}>
        <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
        <CraftIcon name="coin" size={16} />
        <Text style={st.lootCoinText}>{formatCoins(encounter.coinReward)}</Text>
      </View>
      <View style={st.lootPill}>
        <PaperTextureLayer tone="cream" opacity={0.44} borderRadius={6} />
        <Text style={st.lootText}>{isFinalCampaignBoss ? 'Summit Victory' : 'Weapon Draft'}</Text>
      </View>
      {encounter.kind === 'elite' && (
        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-elite-evo">
          <CraftIcon name="sparkles" size={14} />
          <Text style={st.evoLootText}>Evolution (1 of 3)</Text>
        </View>
      )}
    </>
  );

  return (
    <View style={[st.root, { backgroundColor: foliage.mid }]} testID="spire-encounter-preview">
      <View pointerEvents="none" style={st.biomeBackdropWrap}>
        <Image source={NB3_SUMMIT_ASSETS.canopyWoods} resizeMode="cover" accessibilityIgnoresInvertColors style={st.biomeBackdropImg} />
        {foliage.tintColor && (
          <View style={[st.biomeBackdropVeil, { backgroundColor: foliage.tintColor, opacity: foliage.tintOpacity ?? 0.45 }]} />
        )}
      </View>

      <View style={[st.sheet, wideFrame && st.sheetFramed, isShortLandscape && st.sheetCompactLandscape]}>
        <View style={[st.headerShell, slimHeader && st.headerShellCompact]}>
          <View style={[st.forestHeaderRow, slimHeader && st.forestHeaderRowCompact]}>
            <View style={st.forestStandeeHost}>
              {!slimHeader && <View pointerEvents="none" style={st.forestStandeeShadow} />}
              <EnemyAvatar
                testID="preview-enemy-avatar"
                enemy={foe}
                size={slimHeader ? (isNarrow ? 44 : 52) : encounter.kind === 'boss' ? 96 : 92}
                mood={encounter.kind === 'boss' ? 'enraged' : 'menacing'}
                variant="closeup"
                lightweight
                showStandeeBase={false}
                interactive
              />
            </View>
            <View style={[st.forestHeaderCopy, slimHeader && st.forestHeaderCopyCompact]}>
              {!slimHeader && (
                <Text style={[st.forestEyebrow, !isLightCanopy && st.forestEyebrowDark]} numberOfLines={1}>{eyebrow}</Text>
              )}
              <View style={[st.forestTitlePlate, slimHeader && st.forestTitlePlateCompact]}>
                <PaperTextureLayer tone="cream" opacity={0.48} borderRadius={4} />
                <Text style={[st.forestTitle, { fontSize: scaleText(slimHeader ? (isNarrow ? 14.5 : 16) : 19.5, textScale) }]} numberOfLines={1}>
                  {formatVsFoe(foe.name)}
                </Text>
              </View>
              <View style={st.forestMetaRow}>
                <PaperRibbon testID="spire-preview-hp" tone="crimson" notches="right" size="xs">
                  <View style={st.hpRibbonRow}>
                    <CraftIcon name="swords" size={13} />
                    <Text style={st.hpRibbonText} numberOfLines={1}>{`${displayFoeHp.toLocaleString()} HP`}</Text>
                  </View>
                </PaperRibbon>
                <View style={st.difficultyPaperPill}><Skulls n={encounter.difficulty} /></View>
              </View>
              {!slimHeader && foeTaunt ? (
                <Text style={[st.forestTaunt, !isLightCanopy && st.forestTauntDark, { fontSize: scaleText(11.5, textScale) }]} numberOfLines={2}>
                  “{foeTaunt}”
                </Text>
              ) : null}
            </View>
          </View>
        </View>

        <View style={st.folderShell}>
          <SpireFolderTabs
            tabs={folderTabs}
            activeId={tab}
            compact={isShortLandscape || folderTabs.length >= 4}
            layout={isShortLandscape ? 'inline' : 'stacked'}
            testID="preview-tabs"
            containerStyle={[st.tabsRowHost, isNarrow && st.tabsRowHostNarrow]}
            onSelect={nextKey => {
              if (nextKey === tab) return;
              sfx('click');
              setTab(nextKey);
            }}
          />

          <View style={[st.folderSheetOuter, isNarrow && st.folderSheetOuterNarrow]}>
            <NineSlicePlate
              source={NB3_SUMMIT_ASSETS.briefingFrame}
              slice={NB3_SUMMIT_SLICES.briefingFrame.slice}
              edgeWidth={NB3_SUMMIT_SLICES.briefingFrame.edgeWidth}
              style={spireUiStyles.plateFill}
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
              <SpireCrossfadeSwap swapKey={tab} fast>
              {tab === 'briefing' && (
                <View style={st.paneStack} testID="spire-preview-brief-pane">
                  {isShortLandscape && foeTaunt ? (
                    <View style={[BATTLE_BRIEFING_STYLES.bubble, BATTLE_BRIEFING_STYLES.bubbleInline]}>
                      <Text style={[BATTLE_BRIEFING_STYLES.bubbleText, { fontSize: scaleText(12.5, textScale) }]}>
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

                  <SpotlightTarget id="spire:preview-parry" scrollRef={scrollRef}>
                    <SummitParryCard spec={encounter.parry} isNew={isNewParry} testID="spire-preview-parry" />
                  </SpotlightTarget>

                  <SummitFoeTrickStrip foe={foe} />

                  {encounter.prepHint && (
                    <View testID="spire-preview-overlord-prep" style={st.overlordPrepCard}>
                      <Text style={st.overlordPrepEyebrow}>
                        FINALE OVERLORD · {(encounter.bossArchetype ?? 'SUPREME CHALLENGE').toUpperCase()}
                      </Text>
                      <Text style={st.overlordPrepBody}>{encounter.prepHint}</Text>
                    </View>
                  )}

                  <View style={st.spoilsSection}>
                    <PaperRibbon label="VICTORY SPOILS" tone="cream" notches="right" stitched size="xs" style={st.spoilsRibbon} textStyle={st.spoilsRibbonText} />
                    <View style={st.lootStrip}>
                      <PaperTextureLayer tone="kraft" opacity={0.3} blendMode="multiply" borderRadius={8} />
                      {spoilsPillsEl}
                    </View>
                  </View>

                  <BattleLoadoutSummaryCard
                    fighter={run.fighter}
                    subtitle={hasUnderstudy ? 'Tap to inspect or reorder' : 'Tap to inspect gear'}
                    onOpenLoadout={() => setTab('gear')}
                    slots={summarySlots}
                    synergies={beltSynergies}
                    synergiesTestID="spire-preview-synergy"
                    showEvolutionStatus
                    armedEvoCount={armedEvoCount}
                  />
                </View>
              )}

              {tab === 'enemy' && (
                <View style={st.paneStack} testID="spire-preview-enemy-pane">
                  <PaperSurface tone="cream" stitched stitchInset={3.5} radius={12} elevation="sm" borderColor="#CEBC9E" contentStyle={st.enemyHeroCard}>
                    <View style={st.enemyHeroTop}>
                      <View style={st.enemyHeroAvatarWrap}>
                        <EnemyAvatar
                          enemy={foe}
                          size={78}
                          mood={encounter.kind === 'boss' ? 'enraged' : 'menacing'}
                          variant="closeup"
                          showStandeeBase={false}
                          lightweight
                          interactive
                        />
                      </View>
                      <View style={st.enemyHeroMeta}>
                        <View style={st.enemyBadgeRow}>
                          <PaperRibbon
                            tone={encounter.kind === 'boss' ? 'crimson' : encounter.kind === 'elite' ? 'purple' : 'sage'}
                            notches="right"
                            size="xs"
                            label={encounter.kind === 'boss' ? 'BOSS' : encounter.kind === 'elite' ? 'ELITE' : biome.name.toUpperCase()}
                          />
                          <View style={st.difficultyPaperPill}><Skulls n={encounter.difficulty} /></View>
                        </View>
                        <Text style={st.enemyHeroName} numberOfLines={2}>{foe.name}</Text>
                        <View style={st.enemyHpRow}>
                          <CraftIcon name="swords" size={14} />
                          <Text style={st.enemyHpValue}>{displayFoeHp.toLocaleString()} Health</Text>
                        </View>
                        {foeTaunt ? <Text style={st.enemyHeroTaunt}>“{foeTaunt}”</Text> : null}
                      </View>
                    </View>
                  </PaperSurface>

                  {encounter.prepHint && (
                    <View testID="spire-preview-overlord-prep" style={st.overlordPrepCard}>
                      <Text style={st.overlordPrepEyebrow}>
                        FINALE OVERLORD · {(encounter.bossArchetype ?? 'SUPREME CHALLENGE').toUpperCase()}
                      </Text>
                      <Text style={st.overlordPrepBody}>{encounter.prepHint}</Text>
                    </View>
                  )}

                  <View style={st.enemySectionBlock} testID="spire-preview-enemy-abilities">
                    <Text style={BATTLE_BRIEFING_STYLES.section}>ENEMY ABILITIES &amp; TRICKS</Text>
                    {foe.ability ? (
                      <SummitFoeTrickStrip foe={foe} />
                    ) : (
                      <View style={st.enemyCalmNote}>
                        <CraftIcon name="shield" size={16} />
                        <Text style={st.enemyCalmNoteText}>Straight-up fight — no special board tricks from this enemy.</Text>
                      </View>
                    )}
                  </View>

                  <SummitParryCard spec={encounter.parry} isNew={isNewParry} testID="spire-enemy-parry" />

                  {encounter.hazards && <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />}
                  {(encounterDimensions || encounter.shadingSurge) && (
                    <DimensionLadderCard
                      profile={encounterDimensions}
                      waveProfiles={waveDimensionSummaries}
                      hasShadingSurge={encounter.shadingSurge}
                      testID="spire-preview-dimensions"
                    />
                  )}
                </View>
              )}

              {tab === 'goals' && (
                <View style={st.paneStack} testID="spire-preview-goals-pane">
                  <View style={st.objectiveSection} testID="spire-preview-main-objective">
                    <View style={st.objectiveHeaderRow}>
                      <Text style={BATTLE_BRIEFING_STYLES.section}>MAIN OBJECTIVE</Text>
                      <View style={st.objectiveStatusPill}>
                        <Text style={st.objectiveStatusText}>TO ADVANCE</Text>
                      </View>
                    </View>
                    <BattleGoalCard
                      leading={<CraftIcon name="target" size={22} />}
                      text={`Defeat ${foe.name}`}
                      subtext={
                        isFinalCampaignBoss
                          ? 'Conquer the Summit Boss to claim victory!'
                          : 'Win to climb higher & claim your Victory Spoils'
                      }
                      footer={spoilsPillsEl}
                    />
                  </View>

                  {challenges.length > 0 ? (
                    <View style={st.challengesBox} testID="spire-preview-challenges">
                      <BattleGoalsHeader title="BONUS CHALLENGES" />
                      {challenges.map(ch => {
                        const isSwapForge = ch.rewardKind === 'swap_forge';
                        return (
                          <BattleGoalCard
                            key={ch.id}
                            leading={
                              isSwapForge ? (
                                <Icon name="lorc/anvil-impact" size={18} color="#B45309" noShadow />
                              ) : (
                                <CraftIcon name="trophy" size={20} />
                              )
                            }
                            text={ch.text}
                            subtext={ch.inspiredBy}
                            trailing={
                              isSwapForge ? (
                                <View
                                  testID="spire-preview-challenge-swap-forge"
                                  style={st.challengeSwapPill}
                                >
                                  <Icon name="lorc/anvil-impact" size={11} color="#B45309" noShadow />
                                  <Text style={st.challengeSwapText} numberOfLines={1}>
                                    {ch.rewardLabel}
                                  </Text>
                                </View>
                              ) : (
                                <DenimChallengeRibbon label={ch.rewardLabel} />
                              )
                            }
                          />
                        );
                      })}
                    </View>
                  ) : (
                    <View style={st.enemyCalmNote}>
                      <CraftIcon name="star" size={16} />
                      <Text style={st.enemyCalmNoteText}>Defeat this foe to advance up the Summit and draft your next upgrade.</Text>
                    </View>
                  )}
                </View>
              )}

              {tab === 'gear' && (
                <View style={st.gearStack} testID="spire-preview-belt-pane">
                  <SpireBeltBar
                    run={run}
                    variant="seam"
                    defaultInspectFirst
                    title="MY BELT · REORDER"
                    allEvolutionsUnlockedOverride={false}
                    testIDPrefix="spire-preview-belt"
                    onReorder={onReorderWeapon}
                    onSelectEvolution={onSelectEvolution}
                  />

                  <PaperSurface tone="creamDeep" stitched tornBottom stitchInset={3.5} radius={12} elevation="sm" borderColor="#CEBC9E" contentStyle={st.passivesSectionInner}>
                    <Text style={BATTLE_BRIEFING_STYLES.section}>{run.fighter.toUpperCase()} PASSIVES</Text>
                    <FighterPassivesList fighter={run.fighter} frameless />
                  </PaperSurface>

                  <StitchedButton
                    testID="spire-preview-inspect-build"
                    size="sm"
                    variant="cream"
                    fullWidth
                    accessibilityLabel="Full Build & Evolutions"
                    onPress={() => { sfx('click'); onInspectBuild(); }}
                  >
                    <View style={st.ctaIconRow}>
                      <CraftIcon name="gear" size={16} />
                      <Text style={st.inspectBtnText} numberOfLines={1}>Full Build &amp; Evolutions</Text>
                    </View>
                  </StitchedButton>
                </View>
              )}
              </SpireCrossfadeSwap>
            </ScrollView>
          </View>
        </View>

        <BattleBriefingFooter
          compactLandscape={isShortLandscape}
          style={st.footerPaper}
          statusBanner={
            coopReady && !isWaitingAlly && coopReady.allyReady ? (
              <View style={st.coopReadyStrip} testID="spire-preview-coop-status">
                <CraftIcon name="check-badge" size={15} />
                <Text style={spireUiStyles.coopReadyText}>{formatCoopWaitText(coopReady)}</Text>
              </View>
            ) : undefined
          }
        >
          {onBack && !coopReady && (
            <SpireTactilePressable
              testID="spire-preview-back"
              accessibilityRole="button"
              accessibilityLabel="Back"
              onPress={() => { sfx('click'); onBack(); }}
              style={[st.nb3BackBtn, isShortLandscape && st.nb3FooterBtnCompact]}
            >
              <NineSlicePlate
                source={NB3_SUMMIT_ASSETS.ascCard}
                slice={NB3_SUMMIT_SLICES.ascCard.slice}
                edgeWidth={NB3_SUMMIT_SLICES.ascCard.edgeWidth}
                style={spireUiStyles.plateFill}
              />
              <Text style={st.backCtaText} numberOfLines={1}>Back</Text>
            </SpireTactilePressable>
          )}
          <SpotlightTarget id="spire:preview-fight" style={onBack && !coopReady ? st.fightBtnFlex : spireUiStyles.flexOne}>
            <View style={st.fightBtnHost}>
              <SpireTactilePressable
                testID="spire-enter-fight"
                accessibilityRole="button"
                accessibilityLabel={fightBtnLabel}
                disabled={isWaitingAlly}
                onPress={() => {
                  sfx('confirm');
                  spotlight?.notifyTargetActivated('spire:preview-fight');
                  onFight();
                }}
                style={[st.nb3FightBtn, isShortLandscape && st.nb3FooterBtnCompact, isWaitingAlly && { opacity: 0.5 }]}
              >
                <NineSlicePlate
                  source={NB3_SUMMIT_ASSETS.hubCtaGold}
                  slice={NB3_SUMMIT_SLICES.hubCtaGold.slice}
                  edgeWidth={NB3_SUMMIT_SLICES.hubCtaGold.edgeWidth}
                  style={spireUiStyles.plateFill}
                />
                <View style={st.ctaIconRow}>
                  <CraftIcon name={isWaitingAlly ? 'stopwatch' : 'swords'} size={isWaitingAlly ? 17 : 20} />
                  <Text style={st.fightCtaText} numberOfLines={1}>{fightBtnLabel}</Text>
                </View>
              </SpireTactilePressable>
              {!isWaitingAlly && HAS_SVG_SPARK && (
                <View pointerEvents="none" style={st.fightSparkBadge}>
                  <Svg width={22} height={22} viewBox="0 0 24 24">
                    <Polygon points="10,1 12.2,7.6 18.8,9.8 12.2,12 10,18.6 7.8,12 1.2,9.8 7.8,7.6" fill={PAPER.goldLight} stroke={PAPER.ink} strokeWidth={1.3} strokeLinejoin="round" />
                    <Polygon points="19.2,13 20.3,16.2 23.4,17.3 20.3,18.4 19.2,21.6 18.1,18.4 15,17.3 18.1,16.2" fill={PAPER.gold} stroke={PAPER.ink} strokeWidth={1.1} strokeLinejoin="round" />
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
  biomeBackdropWrap: { position: 'absolute', top: 0, left: 0, right: 0, height: 196, overflow: 'hidden' },
  biomeBackdropImg: { ...StyleSheet.absoluteFillObject, width: '100%', height: '100%' },
  biomeBackdropVeil: { ...StyleSheet.absoluteFillObject, opacity: 0.24 },
  sheet: { flex: 1, width: '100%', maxWidth: 520, overflow: 'hidden', zIndex: 2 },
  sheetFramed: { borderLeftWidth: 2, borderRightWidth: 2, borderColor: PAPER.kraftRim },
  sheetCompactLandscape: { maxWidth: 640 },
  headerShell: { paddingHorizontal: 12, paddingTop: 6, paddingBottom: 5 },
  headerShellCompact: { paddingVertical: 4 },
  forestHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  forestHeaderRowCompact: { gap: 8 },
  forestStandeeHost: { position: 'relative', alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  forestStandeeShadow: { position: 'absolute', bottom: 2, width: 68, height: 11, borderRadius: 999, backgroundColor: 'rgba(26, 38, 22, 0.28)' },
  forestHeaderCopy: { flex: 1, minWidth: 0, gap: 3.5 },
  forestHeaderCopyCompact: { gap: 2.5 },
  forestEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.9, color: '#223621' },
  forestEyebrowDark: { color: PAPER.cream },
  forestTitlePlate: {
    position: 'relative', alignSelf: 'flex-start', backgroundColor: PAPER.cream, borderRadius: 4,
    borderWidth: 1, borderBottomWidth: 2, borderColor: '#D6C4A4', borderBottomColor: '#BDA782',
    paddingHorizontal: 9, paddingVertical: 2, overflow: 'hidden', ...PAPER_SHADOW.sm,
  },
  forestTitlePlateCompact: { paddingHorizontal: 7, paddingVertical: 1.5 },
  forestTitle: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink, letterSpacing: -0.2 },
  forestMetaRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  hpRibbonRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  hpRibbonText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: '#FFFFFF', fontVariant: ['tabular-nums'] },
  difficultyPaperPill: { backgroundColor: 'rgba(250, 245, 232, 0.88)', borderRadius: 6, borderWidth: 1, borderColor: '#CEBA99', paddingHorizontal: 6.5, paddingVertical: 2 },
  forestTaunt: { fontFamily: BODY_FONT, fontStyle: 'italic', fontWeight: '700', color: '#243723' },
  forestTauntDark: { color: PAPER.cream },
  folderShell: { flex: 1, minHeight: 0, position: 'relative', paddingTop: 2, overflow: 'visible' },
  tabsRowHost: { position: 'relative', zIndex: 6, paddingHorizontal: 14, marginBottom: -13, overflow: 'visible' },
  tabsRowHostNarrow: { paddingHorizontal: 10 },
  paneStack: { gap: 6.5 },
  enemyHeroCard: { padding: 10 },
  enemyHeroTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  enemyHeroAvatarWrap: { width: 80, height: 80, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  enemyHeroMeta: { flex: 1, minWidth: 0, gap: 3.5 },
  enemyBadgeRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  enemyHeroName: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 17, fontWeight: '900', color: PAPER.ink },
  enemyHpRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  enemyHpValue: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: '#A12B25', fontVariant: ['tabular-nums'] },
  enemyHeroTaunt: { fontFamily: BODY_FONT, fontStyle: 'italic', fontSize: 12, lineHeight: 16, color: PAPER.inkMuted },
  enemySectionBlock: { gap: 4.5 },
  enemyCalmNote: {
    flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: PAPER.creamDeep,
    borderRadius: 10, borderWidth: 1.25, borderStyle: 'dashed', borderColor: '#CFC0A4',
    paddingHorizontal: 10, paddingVertical: 8,
  },
  enemyCalmNoteText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 16 },
  objectiveSection: { gap: 4.5 },
  objectiveHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6 },
  objectiveStatusPill: {
    backgroundColor: '#FFF3C7', borderRadius: 999, borderWidth: 1.25, borderColor: PAPER.goldEdge,
    paddingHorizontal: 8, paddingVertical: 2,
  },
  objectiveStatusText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 0.6, color: '#784E10' },
  folderSheetOuter: { flex: 1, minHeight: 0, position: 'relative', paddingHorizontal: 15, paddingTop: 15, paddingBottom: 12, zIndex: 3 },
  folderSheetOuterNarrow: { paddingHorizontal: 11 },
  bodyScroll: { flex: 1, minHeight: 0, zIndex: 2 },
  folderBodyPad: { paddingHorizontal: 9, paddingTop: 6, paddingBottom: 10, gap: 6 },
  folderBodyPadNarrow: { paddingHorizontal: 5 },
  folderBodyPadGear: { paddingHorizontal: 7, paddingTop: 8, paddingBottom: 10, gap: 7 },
  metaStripWrap: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 6,
    backgroundColor: '#EFE4CE', borderRadius: 8, borderWidth: 1, borderColor: '#D6C4A4',
    paddingHorizontal: 8, paddingVertical: 4, overflow: 'visible',
  },
  metaStripWrapNarrow: { gap: 3, paddingHorizontal: 5, paddingVertical: 3 },
  metaLeftGroup: { flexDirection: 'row', alignItems: 'center', gap: 6, flexShrink: 1, minWidth: 0 },
  metaLeftGroupNarrow: { gap: 3 },
  metaItem: { flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1, minWidth: 0 },
  metaItemNarrow: { gap: 2.5 },
  metaItemText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  metaItemTextNarrow: { fontSize: 10.2, letterSpacing: -0.25 },
  metaDot: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#B59F7E' },
  traitsRibbonHost: { flexDirection: 'row', alignItems: 'center', flexShrink: 0, ...PAPER_SHADOW.sm },
  traitsRibbonNotch: { width: 9, height: 25, marginRight: -1 },
  traitsRibbonBody: {
    position: 'relative', minHeight: 25, flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: PAPER.cream, borderTopWidth: 1.1, borderBottomWidth: 1.3, borderRightWidth: 1.1,
    borderColor: '#C9B38F', borderTopRightRadius: 3, borderBottomRightRadius: 3, paddingHorizontal: 8, overflow: 'hidden',
  },
  traitsRibbonBodyNarrow: { minHeight: 22, gap: 3, paddingHorizontal: 5 },
  traitsRibbonStitch: {
    position: 'absolute', top: 2, right: 2, bottom: 2, left: 2,
    borderTopWidth: 1, borderBottomWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(165, 138, 99, 0.48)',
  },
  traitsRibbonText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  traitsRibbonTextNarrow: { fontSize: 10 },
  trickStripHost: { position: 'relative', marginVertical: 2, paddingHorizontal: 16, paddingVertical: 10 },
  trickStripRow: { position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 7, zIndex: 2 },
  trickStripLabel: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#A12B25' },
  trickStripText: { flex: 1, fontFamily: BODY_FONT, fontSize: 12, fontWeight: '700', color: PAPER.ink, lineHeight: 16 },
  parryCardHost: { position: 'relative', marginHorizontal: -4, overflow: 'visible' },
  parryCardPlaque: { position: 'relative', paddingHorizontal: 20, paddingVertical: 12, minHeight: 58, justifyContent: 'center' },
  parryCardFace: { position: 'relative', zIndex: 2, justifyContent: 'center' },
  parryHeaderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 6 },
  parryLeftCol: { flexGrow: 1, flexShrink: 1, minWidth: 102, gap: 1.5 },
  parryTitleLine: { flexDirection: 'row', alignItems: 'center', gap: 5, minWidth: 0 },
  parryNewPill: { backgroundColor: PAPER.gold, borderRadius: 4, borderWidth: 1, borderColor: PAPER.goldEdge, paddingHorizontal: 4.5, paddingVertical: 1, flexShrink: 0 },
  parryNewPillText: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  parryTitle: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 13, fontWeight: '900', color: PAPER.ink },
  parryMetaSub: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted, fontVariant: ['tabular-nums'], paddingLeft: 20 },
  parryCounterPill: { position: 'relative', flexDirection: 'row', alignItems: 'center', paddingHorizontal: 11, paddingVertical: 6, flexShrink: 0, maxWidth: '100%' },
  parryCounterText: { position: 'relative', zIndex: 2, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', letterSpacing: 0.15, color: PAPER.ink },
  parryDetailWrap: { marginTop: 7, paddingTop: 7, borderTopWidth: 1, borderStyle: 'dashed', borderTopColor: '#DFC58A' },
  parryHelperText: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '600', color: PAPER.inkMuted },
  spoilsSection: { gap: 3.5 },
  spoilsRibbon: { alignSelf: 'flex-start' },
  spoilsRibbonText: { fontSize: 10, letterSpacing: 0.85, color: PAPER.ink },
  lootStrip: {
    position: 'relative', flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 5.5,
    backgroundColor: PAPER.kraftTray, borderRadius: 9, borderWidth: 1, borderColor: '#CEB692',
    paddingHorizontal: 8, paddingVertical: 5.5, overflow: 'hidden',
  },
  lootPill: {
    position: 'relative', flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: PAPER.cream,
    borderRadius: 7, borderWidth: 1, borderColor: '#D2C0A0', paddingHorizontal: 7.5, paddingVertical: 3.5,
    overflow: 'hidden', ...PAPER_SHADOW.sm,
  },
  lootPillEvo: { backgroundColor: PAPER.lavenderBanner, borderColor: '#C3B0DF' },
  lootCoinText: { fontFamily: DISPLAY_FONT, fontSize: 11.5, fontWeight: '900', color: PAPER.ink, fontVariant: ['tabular-nums'] },
  lootText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  evoLootText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#4C1D95' },
  challengesBox: { gap: 4.5 },
  denimRibbonHost: {
    position: 'relative', minHeight: 28, paddingLeft: 18, paddingRight: 13, paddingTop: 3.5, paddingBottom: 6.5,
    justifyContent: 'center', alignItems: 'center', flexShrink: 1, maxWidth: '58%', marginRight: -11,
  },
  challengeSwapPill: {
    flexDirection: 'row', alignItems: 'center', gap: 4, flexShrink: 1,
    backgroundColor: '#FEF3C7', borderRadius: 6, borderWidth: 1, borderColor: '#D97706',
    paddingHorizontal: 7, paddingVertical: 3,
  },
  challengeSwapText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: '#92400E' },
  challengeRewardText: { position: 'relative', zIndex: 2, flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.2 },
  gearStack: { gap: 7 },
  passivesSectionInner: { padding: 9, gap: 5 },
  footerPaper: { backgroundColor: PAPER.creamDeep, borderTopColor: '#CBB692', paddingVertical: 8 },
  nb3BackBtn: { flex: 3.2, position: 'relative', minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 8 },
  nb3FightBtn: { position: 'relative', width: '100%', minHeight: 46, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, paddingVertical: 8 },
  nb3FooterBtnCompact: { minHeight: 38, paddingVertical: 5 },
  backCtaText: { position: 'relative', zIndex: 2, fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: PAPER.ink, textTransform: 'uppercase', letterSpacing: 0.9 },
  fightBtnFlex: { flex: 6.8 },
  fightBtnHost: { position: 'relative', width: '100%', overflow: 'visible' },
  fightSparkBadge: { position: 'absolute', top: -9, right: 8, zIndex: 12 },
  ctaIconRow: { position: 'relative', zIndex: 2, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, maxWidth: '100%' },
  fightCtaText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 15.5, fontWeight: '900', letterSpacing: 0.9, textTransform: 'uppercase', color: PAPER.ink },
  inspectBtnText: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', letterSpacing: 0.6, color: PAPER.ink },
  coopReadyStrip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    backgroundColor: '#D6EFEA', borderWidth: 1, borderColor: PAPER.teal, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5,
  },
  overlordPrepCard: { backgroundColor: '#FFF7E2', borderWidth: 1.5, borderBottomWidth: 2.5, borderColor: '#D6B15C', borderRadius: 11, paddingHorizontal: 11, paddingVertical: 8, gap: 3 },
  overlordPrepEyebrow: { fontFamily: DISPLAY_FONT, fontSize: 10, fontWeight: '900', letterSpacing: 0.7, color: PAPER.goldDark },
  overlordPrepBody: { fontFamily: BODY_FONT, fontSize: 12, lineHeight: 16.5, fontWeight: '700', color: PAPER.ink },
});

export default SpireEncounterPreview;
