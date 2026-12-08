/**
 * Starfall Summit — Adventure-Style Pre-Fight Briefing Screen (`Briefing` | `Weapon Belt`).
 *
 * Reuses `BattleBriefingChrome` so Adventure Mode (`LevelPreview`) and Starfall Summit
 * share the exact same header, gliding folder tabs, rule pills, goal cards, loadout
 * summary, and sticky footer chrome.
 */
import React, { useMemo, useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { G, Path, Svg } from 'react-native-svg';
import Icon from '@/components/Icon';
import {
  CorrugatedStrip,
  PaperRibbon,
  PaperSurface,
  PaperTextureLayer,
  StitchedButton,
  WashiTape,
} from '@/components/papercraft';
import { sfx } from '@/audio';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { formatRemainingTime } from '@/utils/timeFormat';
import { formatVsFoe } from '@/adventure/battleLabels';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import { BIOME_BACKDROP_ASSETS } from '@/adventure/components/StageBackdrop';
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
import { Skulls, TONE } from '@/adventure/components/ui';
import { SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty, spireEncounterLoadout, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS, shouldOfferScalingPassiveDraft } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';

const SUMMIT_ATTRIBUTES = ['shape', 'color', 'number'] as const;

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

  const biomeBackdrop = BIOME_BACKDROP_ASSETS[encounter.biome] ?? BIOME_BACKDROP_ASSETS.woods;

  return (
    <View style={[st.root, { backgroundColor: biome.colors.sky }]} testID="spire-encounter-preview">
      {/* Cut-paper biome forest/peak backdrop behind header + outer margins */}
      <View pointerEvents="none" style={st.biomeBackdropWrap}>
        <Image
          source={biomeBackdrop}
          resizeMode="cover"
          accessibilityIgnoresInvertColors
          style={st.biomeBackdropImg}
        />
        <View style={[st.biomeBackdropVeil, { backgroundColor: biome.colors.sky }]} />
        {/* Crisp cut-paper corner foliage accents */}
        <Svg width="100%" height="100%" viewBox="0 0 380 200" preserveAspectRatio="none" style={StyleSheet.absoluteFill}>
          <G fill={biome.colors.ink} fillOpacity={0.14}>
            <Path d="M 0 0 L 96 0 Q 52 54 0 88 Z" />
            <Path d="M 380 0 L 284 0 Q 326 62 380 102 Z" />
          </G>
        </Svg>
      </View>

      <View style={[st.sheet, wideFrame && st.sheetFramed, isShortLandscape && st.sheetCompactLandscape]}>
        {/* Top Biome Header over Cut-Paper Backdrop */}
        <View style={st.headerShell}>
          <BattleBriefingHeader
            biomeSky="rgba(251, 246, 234, 0.86)"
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
        </View>

        {/* Corrugated Kraft Folder Backing holding Manila Tabs + Cream Stitched Sheet */}
        <View style={st.folderBacking}>
          <PaperTextureLayer tone="kraft" opacity={0.82} />
          <View pointerEvents="none" style={st.folderTopCatchlight} />

          {/* Manila Tabs with Plaid Washi Tape pinning the active tab */}
          <View style={st.tabsRowHost}>
            <WashiTape
              variant="plaid"
              angle={tab === 'briefing' ? -3 : 3}
              width={56}
              height={14}
              opacity={0.92}
              style={tab === 'briefing' ? st.activeTabTapeLeft : st.activeTabTapeRight}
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
          </View>

          {/* Cream Stitched Paper Dossier Sheet */}
          <View style={st.folderSheetOuter}>
            <PaperTextureLayer tone="cream" opacity={0.55} />
            <View pointerEvents="none" style={st.folderSheetStitch} />

            <ScrollView
              ref={scrollRef}
              style={st.bodyScroll}
              contentContainerStyle={[
                BATTLE_BRIEFING_STYLES.body,
                st.folderBodyPad,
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
                    <View style={st.parryGlowFrame}>
                      <ParryPreviewCard
                        spec={encounter.parry}
                        isNew={isFirstSpecificCounter}
                        testID="spire-preview-parry"
                      />
                    </View>
                  </SpotlightTarget>

                  {encounter.hazards && (
                    <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />
                  )}
                  {encounter.shadingSurge && <ShadingSurgeNotice />}

                  {/* Victory Spoils — Warm Cream Ribbon + Cardstock Spoil Pills */}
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
                      <View style={st.lootPill}>
                        <Icon name="lorc/crown-coin" size={14} color={TONE.coinBright} noShadow />
                        <Text style={st.lootCoinText}>{encounter.coinReward}¢</Text>
                      </View>
                      {isFinalCampaignBoss ? (
                        <View style={st.lootPill}>
                          <Text style={st.lootText}>Summit Victory</Text>
                        </View>
                      ) : (
                        <>
                          <View style={st.lootPill}>
                            <Text style={st.lootText}>Weapon Draft</Text>
                          </View>
                          {offersPassiveDraft && (
                            <View style={st.lootPill}>
                              <Text style={st.lootText}>Skill Draft</Text>
                            </View>
                          )}
                        </>
                      )}
                      {encounter.kind === 'elite' && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-elite-evo">
                          <Icon name="lorc/crystal-shine" size={12} color="#6D28D9" noShadow />
                          <Text style={st.evoLootText}>Evolution (1 of 3)</Text>
                        </View>
                      )}
                      {shouldOfferScalingPassiveDraft(run, encounter) && (
                        <View style={[st.lootPill, st.lootPillEvo]} testID="spire-preview-scaling-passive">
                          <Icon name="lorc/crown" size={12} color="#6D28D9" noShadow />
                          <Text style={st.evoLootText}>Scaling Passive (1 of 3)</Text>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Bonus Challenges with Teal Swallowtail Ribbons */}
                  {challenges.length > 0 && (
                    <View style={st.challengesBox} testID="spire-preview-challenges">
                      <BattleGoalsHeader title="BONUS CHALLENGES" />
                      {challenges.map(ch => (
                        <BattleGoalCard
                          key={ch.id}
                          leading={<Icon name="lorc/trophy" size={16} color={PAPER.kraftRim} noShadow />}
                          text={ch.text}
                          subtext={ch.inspiredBy}
                          trailing={
                            <PaperRibbon
                              label={ch.rewardLabel}
                              tone="teal"
                              notches="left"
                              size="xs"
                              style={st.challengeRibbon}
                              textStyle={st.challengeRewardText}
                            />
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
                <View style={st.gearStack}>
                  <SpireBeltBar
                    run={run}
                    unlockedEvolutionIds={run.unlockedEvolutions}
                    onReorder={onReorderWeapon}
                    onSelectEvolution={onSelectEvolution}
                    title={hasUnderstudy ? 'MY BELT · REORDER' : 'MY BELT'}
                    defaultInspectFirst
                    testIDPrefix="spire-preview-belt"
                  />

                  <PaperSurface
                    tone="creamDeep"
                    stitched
                    stitchInset={3.5}
                    radius={12}
                    elevation="none"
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
                    icon="lorc/gems"
                    label="Full Build & Evolutions"
                    onPress={() => {
                      sfx('click');
                      onInspectBuild();
                    }}
                  />
                </View>
              )}
            </ScrollView>
          </View>
          <CorrugatedStrip height={6} style={st.folderCorrugatedLip} />
        </View>

        <BattleBriefingFooter
          compactLandscape={isShortLandscape}
          style={st.footerPaper}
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
                  color={PAPER.teal}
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
            <StitchedButton
              testID="spire-preview-back"
              size={isShortLandscape ? 'sm' : 'md'}
              variant="cream"
              label="Back"
              fullWidth
              onPress={() => {
                sfx('click');
                onBack();
              }}
              style={st.backBtnFlex}
            />
          )}
          <SpotlightTarget id="spire:preview-fight" style={onBack && !coopReady ? st.fightBtnFlex : st.flexOne}>
            <StitchedButton
              testID="spire-enter-fight"
              size={isShortLandscape ? 'sm' : 'md'}
              variant="gold"
              notched
              fullWidth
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
            />
          </SpotlightTarget>
        </BattleBriefingFooter>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', position: 'relative', overflow: 'hidden' },
  biomeBackdropWrap: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 190,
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
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 4,
  },
  folderBacking: {
    flex: 1,
    minHeight: 0,
    backgroundColor: PAPER.kraft,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    borderTopWidth: 2,
    borderLeftWidth: 2,
    borderRightWidth: 2,
    borderColor: PAPER.kraftRim,
    paddingTop: 8,
    paddingHorizontal: 6,
    paddingBottom: 4,
    overflow: 'hidden',
    ...PAPER_SHADOW.md,
  },
  folderTopCatchlight: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: 'rgba(255, 253, 245, 0.65)',
    zIndex: 2,
  },
  tabsRowHost: {
    position: 'relative',
    zIndex: 5,
    overflow: 'visible',
  },
  activeTabTapeLeft: {
    position: 'absolute',
    top: -6,
    left: '16%',
    zIndex: 10,
  },
  activeTabTapeRight: {
    position: 'absolute',
    top: -6,
    right: '14%',
    zIndex: 10,
  },
  folderSheetOuter: {
    flex: 1,
    minHeight: 0,
    position: 'relative',
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: '#CBB89A',
    overflow: 'hidden',
    zIndex: 3,
  },
  folderCorrugatedLip: {
    marginTop: 4,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  folderSheetStitch: {
    position: 'absolute',
    top: 4,
    right: 4,
    bottom: 4,
    left: 4,
    borderRadius: 8,
    borderWidth: 1.2,
    borderStyle: 'dashed',
    borderColor: 'rgba(138, 108, 72, 0.24)',
    zIndex: 6,
  },
  bodyScroll: {
    flex: 1,
    minHeight: 0,
    zIndex: 2,
  },
  folderBodyPad: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 14,
  },
  parryGlowFrame: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: 'rgba(232, 180, 48, 0.55)',
    backgroundColor: 'rgba(254, 243, 199, 0.28)',
    padding: 2,
  },
  spoilsSection: { gap: 5 },
  spoilsRibbon: { alignSelf: 'flex-start' },
  spoilsRibbonText: { fontSize: 10.5, letterSpacing: 0.9, color: PAPER.ink },
  lootStrip: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#E9DCC3',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#D2C0A0',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  lootPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1,
    borderColor: '#D2C0A0',
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    ...PAPER_SHADOW.sm,
  },
  lootPillEvo: {
    backgroundColor: PAPER.lavenderBanner,
    borderColor: '#C3B0DF',
  },
  lootCoinText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 12,
    fontWeight: '900',
    color: PAPER.ink,
    fontVariant: ['tabular-nums'],
  },
  lootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '800',
    color: PAPER.ink,
  },
  evoLootText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 11.5,
    fontWeight: '900',
    color: '#4C1D95',
  },
  challengesBox: { gap: 6 },
  challengeRibbon: {
    flexShrink: 1,
    maxWidth: '52%',
  },
  challengeRewardText: {
    fontSize: 10.5,
    fontWeight: '900',
    color: '#FFFFFF',
    letterSpacing: 0.2,
  },
  gearStack: { gap: 10 },
  passivesSectionInner: {
    padding: 10,
    gap: 6,
  },
  skillGroup: { gap: 6 },
  footerPaper: {
    backgroundColor: PAPER.creamDeep,
    borderTopColor: '#CBB692',
  },
  backBtnFlex: { flex: 3.2 },
  fightBtnFlex: { flex: 6.8 },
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
