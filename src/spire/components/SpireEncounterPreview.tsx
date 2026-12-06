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
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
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
import { Btn, INK, Skulls, TONE } from '@/adventure/components/ui';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty, spireEncounterLoadout, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, shouldOfferScalingPassiveDraft } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;

const formatCounterSetPhrase = (shortLabel: string): string => {
  const trimmed = shortLabel.trim();
  const article = /^[aeiou]/i.test(trimmed) ? 'an' : 'a';
  return `${article} ${trimmed} match`;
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
          hpBadgeText={`${displayFoeHp.toLocaleString()} HP`}
          hpTestID="spire-preview-hp"
          metaExtra={<Skulls n={encounter.difficulty} />}
          taunt={isShortLandscape ? null : foeTaunt}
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
                primaryText={formatRemainingTime(loadout.timer ?? encounter.timer)}
                heartsText={`${run.hearts}/${run.maxHearts} carry over`}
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

              <View style={st.spoilsSection}>
                <BattleGoalsHeader title="VICTORY SPOILS" />
                <View style={st.lootStrip}>
                  <View style={st.lootItem}>
                    <Icon name="lorc/crown-coin" size={14} color={TONE.coinBright} noShadow />
                    <Text style={st.lootCoinText}>{encounter.coinReward}¢</Text>
                  </View>
                  {isFinalCampaignBoss ? (
                    <>
                      <Text style={st.lootDot}>·</Text>
                      <Text style={st.lootText}>Summit Victory</Text>
                    </>
                  ) : (
                    <>
                      <Text style={st.lootDot}>·</Text>
                      <Text style={st.lootText}>Weapon Draft</Text>
                      {offersPassiveDraft && (
                        <>
                          <Text style={st.lootDot}>·</Text>
                          <Text style={st.lootText}>Skill Draft</Text>
                        </>
                      )}
                    </>
                  )}
                  {encounter.kind === 'elite' && (
                    <>
                      <Text style={st.lootDot}>·</Text>
                      <View style={st.evoLootInline} testID="spire-preview-elite-evo">
                        <Icon name="lorc/crystal-shine" size={12} color="#6D28D9" noShadow />
                        <Text style={st.evoLootText}>Evolution (1 of 3)</Text>
                      </View>
                    </>
                  )}
                  {shouldOfferScalingPassiveDraft(run, encounter) && (
                    <>
                      <Text style={st.lootDot}>·</Text>
                      <View style={st.evoLootInline} testID="spire-preview-scaling-passive">
                        <Icon name="lorc/crown" size={12} color="#6D28D9" noShadow />
                        <Text style={st.evoLootText}>Scaling Passive (1 of 3)</Text>
                      </View>
                    </>
                  )}
                </View>
              </View>

              {challenges.length > 0 && (
                <View style={st.challengesBox} testID="spire-preview-challenges">
                  <BattleGoalsHeader title="BONUS CHALLENGES" />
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
            <View style={{ gap: 10 }}>
              <Text style={BATTLE_BRIEFING_STYLES.section}>
                {run.fighter.toUpperCase()} PASSIVES
              </Text>
              <FighterPassivesList
                fighter={run.fighter}
                scalingPassive={run.scalingPassive}
                style={st.passivesFlat}
              />

              <SpireBeltBar
                run={run}
                unlockedEvolutionIds={run.unlockedEvolutions}
                onReorder={onReorderWeapon}
                onSelectEvolution={onSelectEvolution}
                title={hasUnderstudy ? 'MY BELT · REORDER' : 'MY BELT'}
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
                label="Full Build & Evolutions"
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
          {/* Lock exiting Before Battle in Co-Op once the party has agreed to enter */}
          {onBack && !coopReady && (
            <Btn
              testID="spire-preview-back"
              small={isShortLandscape}
              variant="secondary"
              label="Back"
              onPress={() => {
                sfx('click');
                onBack();
              }}
              style={{ flex: 3 }}
            />
          )}
          <SpotlightTarget id="spire:preview-fight" style={{ flex: onBack && !coopReady ? 7 : 1 }}>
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
          </SpotlightTarget>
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
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: INK,
  },
  sheetCompactLandscape: { maxWidth: 640 },
  firstCounterCallout: {
    backgroundColor: '#FFFBEB',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  firstCounterText: { fontSize: 12, fontWeight: '800', color: '#92400E', lineHeight: 16 },
  spoilsSection: { gap: 6 },
  lootStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  lootItem: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  lootCoinText: { fontSize: 12.5, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
  lootDot: { fontSize: 12, fontWeight: '900', color: '#B8AEA2' },
  lootText: { fontSize: 12, fontWeight: '800', color: INK },
  evoLootInline: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  evoLootText: { fontSize: 12, fontWeight: '900', color: '#5B21B6' },
  challengesBox: { gap: 6 },
  challengeRewardPill: {
    flexShrink: 1,
    backgroundColor: '#CCFBF1',
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  challengeRewardText: { fontSize: 11, fontWeight: '900', color: '#115E59' },
  passivesFlat: {
    backgroundColor: COLORS.paperBeige,
    borderWidth: 0,
    borderRadius: 10,
  },
  coopReadyStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#CCFBF1',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
});

export default SpireEncounterPreview;
