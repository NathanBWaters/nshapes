/**
 * Starfall Summit — Adventure-Style Pre-Fight Briefing Screen (`Briefing` | `Weapon Belt`).
 *
 * Reuses `BattleBriefingChrome` so Adventure Mode (`LevelPreview`) and Starfall Summit
 * share the exact same header, gliding folder tabs, rule pills, goal cards, loadout
 * summary, and sticky footer chrome.
 */
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { formatRemainingTime } from '@/utils/timeFormat';
import { formatVsFoe } from '@/adventure/battleLabels';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import { defaultScalingPassiveForFighter } from '@/adventure/data/passives';
import type { ScalingPassiveId } from '@/adventure/types';
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import { ScalingPassivePicker } from '@/adventure/components/ScalingPassivePicker';
import {
  BATTLE_BRIEFING_STYLES,
  BattleBriefingFooter,
  BattleBriefingHeader,
  BattleBriefingTabs,
  BattleGoalCard,
  BattleGoalsHeader,
  BattleLoadoutSummaryCard,
  BattleRulesStrip,
  type LoadoutSummarySlot,
} from '@/adventure/components/BattleBriefingChrome';
import {
  FighterPassivesList,
  FoeAbilityCard,
  HazardNotices,
  ShadingSurgeNotice,
  SkillNodeRow,
} from '@/adventure/components/SharedCards';
import { Btn, CoinPill, INK, Skulls } from '@/adventure/components/ui';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;

const formatCounterSetPhrase = (shortLabel: string): string => {
  const trimmed = shortLabel.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return `${article} ${trimmed} Set`;
};

interface Props {
  run: SpireRun;
  encounter: SpireEncounter;
  coopReady?: SpireCoopReadyBarrier;
  onFight: () => void;
  onInspectBuild: () => void;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onSelectScalingPassive?: (passiveId: ScalingPassiveId) => void;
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
  onSelectScalingPassive,
  onBack,
}) => {
  const textScale = useTextScale();
  const colorblind = useColorblind();
  const { width: winW, height: winH } = useWindowDimensions();
  const isShortLandscape = winH > 0 && winH < 500;
  const wideFrame = winW > 540;
  const [tab, setTab] = useState<PreviewTab>('briefing');
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const foeTaunt = foeDef.taunt;
  const displayFoeHp = scaleFoeHpForParty(foeDef.hp, run.coopPartySize ?? 1);
  const heldWeapons = useMemo(() => spireHeldWeapons(run), [run]);
  const beltSynergies = useMemo(() => summarizeBeltSynergies(run.weapons), [run.weapons]);
  const armedEvoCount = useMemo(
    () => Object.keys(spireEquippedEvolutions(run)).length,
    [run]
  );
  const isFirstSpecificCounter =
    encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const counterMeta = isFirstSpecificCounter
    ? formatParryCounterMeta(encounter.parry.counter, colorblind)
    : null;
  const challenges = encounter.challenges ?? [];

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
  useAutoSpotlight({
    tourId: 'spire_encounter_preview',
    speaker: run.fighter,
    enabled: !coopReady,
    delayMs: 360,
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

  const eyebrow =
    encounter.kind === 'boss'
      ? `ACT ${run.act} BOSS`
      : encounter.kind === 'elite'
        ? 'ELITE ENCOUNTER'
        : `FLOOR ${run.floor} · ${biome.name.toUpperCase()}`;

  const offersPassiveDraft =
    encounter.kind === 'elite' ||
    encounter.kind === 'boss' ||
    (encounter.kind === 'skirmish' && (run.stats.skirmishesWon + 1) % 2 === 1);

  return (
    <View style={[st.root, { backgroundColor: biome.colors.sky }]} testID="spire-encounter-preview">
      <View style={[st.sheet, wideFrame && st.sheetFramed, isShortLandscape && st.sheetCompactLandscape]}>
        <BattleBriefingHeader
          biomeSky={biome.colors.sky}
          biomeInk={biome.colors.ink}
          eyebrow={eyebrow}
          title={formatVsFoe(foe.name)}
          foe={foe}
          foeTone={
            encounter.kind === 'boss'
              ? 'boss'
              : encounter.kind === 'elite'
                ? 'elite'
                : 'normal'
          }
          foeMood={encounter.kind === 'boss' ? 'enraged' : 'menacing'}
          foeLightweight
          hpBadgeText={`${foe.name}: ${displayFoeHp.toLocaleString()} HP`}
          hpTestID="spire-preview-hp"
          metaExtra={<Skulls n={encounter.difficulty} />}
          taunt={isShortLandscape ? null : foeTaunt}
          headerRight={
            <SpotlightHelpButton
              tourId="spire_encounter_preview"
              compact
              testID="spire-preview-help-btn"
            />
          }
          compactLandscape={isShortLandscape}
        />

        <BattleBriefingTabs
          tabs={[
            {
              id: 'briefing',
              label: 'Briefing',
              icon: 'lorc/open-book',
              testID: 'spire-preview-tab-briefing',
            },
            {
              id: 'gear',
              label: `My Gear (${run.weapons.length}/${MAX_SUMMIT_WEAPONS})`,
              icon: 'lorc/gems',
              testID: 'spire-preview-tab-gear',
            },
          ]}
          activeTab={tab}
          onSelectTab={setTab}
          resetKey={encounter.id}
          compactLandscape={isShortLandscape}
        />

        <ScrollView
          ref={scrollRef}
          style={BATTLE_BRIEFING_STYLES.bodyScroll}
          contentContainerStyle={[
            BATTLE_BRIEFING_STYLES.body,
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

              <BattleRulesStrip
                primaryIcon="lorc/stopwatch"
                primaryText={formatRemainingTime(encounter.timer)}
                heartsText={`Your Hearts: ${run.hearts}/${run.maxHearts} (carry over)`}
                attributes={SUMMIT_ATTRIBUTES}
              />

              <FoeAbilityCard foe={foe} />

              <SpotlightTarget id="spire:preview-parry" scrollRef={scrollRef}>
                <ParryPreviewCard spec={encounter.parry} testID="spire-preview-parry" />
              </SpotlightTarget>

              {counterMeta && (
                <View style={st.firstCounterCallout} testID="spire-first-counter-callout">
                  <Text style={st.firstCounterText}>
                    FIRST COUNTER-PARRY: Match {formatCounterSetPhrase(counterMeta.shortLabel)} while{' '}
                    {foe.name} winds up to break their strike and Stagger them (×1.35 damage)!
                  </Text>
                </View>
              )}

              {encounter.hazards && (
                <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />
              )}
              {encounter.shadingSurge && <ShadingSurgeNotice />}

              <BattleGoalsHeader title="VICTORY SPOILS" />
              <View style={st.lootRow}>
                <CoinPill coins={encounter.coinReward} />
                <View style={st.lootPill}>
                  <Text style={st.lootPillText}>Weapon Draft</Text>
                </View>
                {offersPassiveDraft && (
                  <View style={st.lootPill}>
                    <Text style={st.lootPillText}>Passive Skill Draft</Text>
                  </View>
                )}
                {encounter.kind === 'elite' && (
                  <View style={st.evoLootPill} testID="spire-preview-elite-evo">
                    <Icon name="lorc/crystal-shine" size={12} color="#6D28D9" noShadow />
                    <Text style={st.evoLootText}>Evolution Draft (Pick 1 of 3)</Text>
                  </View>
                )}
              </View>

              {challenges.length > 0 && (
                <View style={st.challengesBox} testID="spire-preview-challenges">
                  <BattleGoalsHeader
                    title="BONUS CHALLENGES"
                    hint="Complete in fight for extra rewards"
                  />
                  {challenges.map(ch => (
                    <BattleGoalCard
                      key={ch.id}
                      leading={<Icon name="lorc/trophy" size={16} color="#0F766E" noShadow />}
                      text={ch.text}
                      subtext={ch.inspiredBy}
                      trailing={
                        <View style={st.challengeRewardPill}>
                          <Text style={st.challengeRewardText}>{ch.rewardLabel}</Text>
                        </View>
                      }
                    />
                  ))}
                </View>
              )}

              <BattleLoadoutSummaryCard
                fighter={run.fighter}
                scalingPassive={run.scalingPassive}
                subtitle="Tap Weapon Belt to inspect or reorder"
                onOpenLoadout={() => setTab('gear')}
                slots={summarySlots}
                synergies={beltSynergies}
                synergiesTestID="spire-preview-synergy"
                showEvolutionStatus
                armedEvoCount={armedEvoCount}
              />
            </>
          ) : (
            <View style={{ gap: 10 }}>
              <Text style={BATTLE_BRIEFING_STYLES.section}>
                {run.fighter.toUpperCase()} PASSIVES
              </Text>
              <FighterPassivesList
                fighter={run.fighter}
                scalingPassive={onSelectScalingPassive ? null : run.scalingPassive}
              />
              {onSelectScalingPassive && (
                <ScalingPassivePicker
                  fighter={run.fighter}
                  activeId={run.scalingPassive ?? defaultScalingPassiveForFighter(run.fighter)}
                  allUnlocked
                  compact
                  onSelect={onSelectScalingPassive}
                  testID="spire-preview-scaling-passive-picker"
                />
              )}

              <SpireBeltBar
                run={run}
                unlockedEvolutionIds={run.unlockedEvolutions}
                onReorder={onReorderWeapon}
                onSelectEvolution={onSelectEvolution}
                title="MY BELT · TAP TO INSPECT OR REORDER"
                testIDPrefix="spire-preview-belt"
              />

              {run.skillNodes.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={BATTLE_BRIEFING_STYLES.section}>
                    MASTERED PASSIVES ({run.skillNodes.length})
                  </Text>
                  {run.skillNodes.map(id => (
                    <SkillNodeRow key={id} nodeId={id} />
                  ))}
                </View>
              )}

              <Btn
                testID="spire-preview-inspect-build"
                small
                variant="secondary"
                label="Open Full Build & Evolution Guide"
                onPress={() => {
                  sfx('click');
                  onInspectBuild();
                }}
              />
            </View>
          )}
        </ScrollView>

        <BattleBriefingFooter
          compactLandscape={isShortLandscape}
          statusBanner={
            coopReady && (coopReady.localReady || coopReady.allyReady) ? (
              <View style={st.coopReadyStrip} testID="spire-preview-coop-status">
                <Icon
                  name={
                    coopReady.localReady && !coopReady.allyReady
                      ? 'lorc/hourglass'
                      : 'lorc/checked-shield'
                  }
                  size={14}
                  color="#0F766E"
                  noShadow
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
          {onBack && (
            <Btn
              testID="spire-preview-back"
              small={isShortLandscape}
              variant="secondary"
              label="Back to Map"
              onPress={() => {
                sfx('click');
                onBack();
              }}
            />
          )}
          <Btn
            testID="spire-enter-fight"
            small={isShortLandscape}
            label={fightBtnLabel}
            icon={
              coopReady && coopReady.localReady && !coopReady.allyReady
                ? 'lorc/hourglass'
                : 'lorc/crossed-swords'
            }
            disabled={fightDisabled}
            onPress={() => {
              sfx('confirm');
              onFight();
            }}
            style={{ flex: 1 }}
          />
        </BattleBriefingFooter>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center' },
  sheet: {
    flex: 1,
    width: '100%',
    maxWidth: 520,
    backgroundColor: COLORS.canvasWhite,
    overflow: 'hidden',
  },
  sheetFramed: {
    borderLeftWidth: 3,
    borderRightWidth: 3,
    borderColor: INK,
  },
  sheetCompactLandscape: { maxWidth: 640 },
  firstCounterCallout: {
    backgroundColor: '#FFFBEB',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#D97706',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  firstCounterText: { fontSize: 11.5, fontWeight: '800', color: '#92400E', lineHeight: 16 },
  lootRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  lootPill: {
    backgroundColor: COLORS.paperBeige,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: INK,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  lootPillText: { fontSize: 11.5, fontWeight: '800', color: INK },
  evoLootPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  evoLootText: { fontSize: 11.5, fontWeight: '900', color: '#5B21B6' },
  challengesBox: { gap: 6 },
  challengeRewardPill: {
    backgroundColor: '#CCFBF1',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  challengeRewardText: { fontSize: 10, fontWeight: '900', color: '#115E59' },
  coopReadyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
});

export default SpireEncounterPreview;
