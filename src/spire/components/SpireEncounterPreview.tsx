/**
 * Starfall Summit — Adventure-Style Pre-Fight Briefing Screen (`Briefing` | `My Gear`).
 *
 * Shows enemy trick, scaled HP, timer, Counter-Parry telegraph, board hazards,
 * dynamic weapon-inspired Bonus Challenges (with concrete rewards!), Elite
 * Evolution draft preview, and full belt/gear inspection behind a sticky Fight footer.
 */
import React, { useMemo, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { sfx } from '@/audio';
import { COLORS } from '@/utils/colors';
import { MONO_FONT } from '@/utils/fonts';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { formatRemainingTime } from '@/utils/timeFormat';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import {
  FighterPassivesList,
  FoeAbilityCard,
  HazardNotices,
  ShadingSurgeNotice,
  SkillNodeRow,
  SynergySummaryChips,
} from '@/adventure/components/SharedCards';
import { Btn, CoinPill, Eyebrow, INK, Skulls, TONE } from '@/adventure/components/ui';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import { SpireStaggerItem, SpireTactilePressable } from './SpireMotion';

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
  const colorblind = useColorblind();
  const [tab, setTab] = useState<PreviewTab>('briefing');
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const displayFoeHp = scaleFoeHpForParty(foeDef.hp, run.coopPartySize ?? 1);
  const beltSynergies = useMemo(() => summarizeBeltSynergies(run.weapons), [run.weapons]);
  const isFirstSpecificCounter =
    encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const counterMeta = isFirstSpecificCounter
    ? formatParryCounterMeta(encounter.parry.counter, colorblind)
    : null;
  const challenges = encounter.challenges ?? [];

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

  return (
    <View style={[st.root, { backgroundColor: biome.colors.sky }]} testID="spire-encounter-preview">
      <ScrollView ref={scrollRef} contentContainerStyle={st.body}>
        {/* Top segmented tab bar: Briefing vs My Gear */}
        <View style={st.tabBar}>
          <SpireTactilePressable
            testID="spire-preview-tab-briefing"
            small
            onPress={() => {
              sfx('click');
              setTab('briefing');
            }}
            style={[st.tabBtn, tab === 'briefing' && st.tabBtnActive]}
          >
            <Icon
              name="lorc/crossed-swords"
              size={14}
              color={tab === 'briefing' ? COLORS.actionYellow : INK}
              noShadow
            />
            <Text style={[st.tabText, tab === 'briefing' && st.tabTextActive]}>Briefing</Text>
          </SpireTactilePressable>
          <SpireTactilePressable
            testID="spire-preview-tab-gear"
            small
            onPress={() => {
              sfx('click');
              setTab('gear');
            }}
            style={[st.tabBtn, tab === 'gear' && st.tabBtnActive]}
          >
            <Icon
              name="lorc/anvil"
              size={14}
              color={tab === 'gear' ? COLORS.actionYellow : INK}
              noShadow
            />
            <Text style={[st.tabText, tab === 'gear' && st.tabTextActive]}>
              {`My Gear (${run.weapons.length}/${MAX_SUMMIT_WEAPONS})`}
            </Text>
          </SpireTactilePressable>
        </View>

        {tab === 'briefing' ? (
          <View style={{ gap: 10 }}>
            {/* Foe Hero Card */}
            <SpireStaggerItem index={0} count={3} distance={14} hero style={st.card}>
              <View style={st.heroRow}>
                <EnemyAvatar enemy={foe} size={58} mood="menacing" lightweight framed />
                <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                    <Eyebrow
                      text={
                        encounter.kind === 'boss'
                          ? `ACT ${run.act} BOSS`
                          : encounter.kind === 'elite'
                            ? 'ELITE ENCOUNTER'
                            : `FLOOR ${run.floor} · ${biome.name.toUpperCase()}`
                      }
                      color={encounter.kind === 'boss' ? '#DC2626' : biome.colors.ink}
                    />
                    <SpotlightHelpButton
                      tourId="spire_encounter_preview"
                      compact
                      testID="spire-preview-help-btn"
                    />
                  </View>
                  <Text style={st.foeTitle}>{foe.name}</Text>
                  <View style={st.rulePillsRow}>
                    <View style={st.metaPill}>
                      <Text style={st.metaPillText}>{displayFoeHp} HP</Text>
                    </View>
                    <View style={st.metaPill}>
                      <Icon name="lorc/stopwatch" size={12} color={INK} noShadow />
                      <Text style={st.metaPillText}>{formatRemainingTime(encounter.timer)}</Text>
                    </View>
                    <Skulls n={encounter.difficulty} />
                  </View>
                </View>
              </View>

              <FoeAbilityCard foe={foe} showAvatar={false} />
            </SpireStaggerItem>

            {/* Counter-Parry & First-Time Tutorial */}
            <SpireStaggerItem index={1} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
              <SpotlightTarget id="spire:preview-parry" scrollRef={scrollRef}>
                <View style={st.card}>
                  <ParryPreviewCard spec={encounter.parry} testID="spire-preview-parry" />
                  {counterMeta && (
                    <View style={st.firstCounterCallout} testID="spire-first-counter-callout">
                      <Text style={st.firstCounterText}>
                        FIRST COUNTER-PARRY: Match {formatCounterSetPhrase(counterMeta.shortLabel)} while{' '}
                        {foe.name} winds up to break their strike and Stagger them (×1.35 damage)!
                      </Text>
                    </View>
                  )}
                  {encounter.shadingSurge && <ShadingSurgeNotice />}
                  {encounter.hazards && (
                    <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />
                  )}
                </View>
              </SpotlightTarget>
            </SpireStaggerItem>

            {/* Dynamic Weapon-Inspired Challenges & Loot Rewards */}
            <SpireStaggerItem index={2} count={3} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
              <View style={st.card}>
                <Text style={st.secTitle}>VICTORY SPOILS</Text>
                <View style={st.lootRow}>
                  <CoinPill coins={encounter.coinReward} />
                  <View style={st.lootPill}>
                    <Text style={st.lootPillText}>Weapon Draft</Text>
                  </View>
                  {(encounter.kind === 'elite' ||
                    encounter.kind === 'boss' ||
                    (encounter.kind === 'skirmish' && (run.stats.skirmishesWon + 1) % 2 === 1)) && (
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
                    <Text style={st.secTitle}>BONUS CHALLENGES</Text>
                    {challenges.map(ch => (
                      <View key={ch.id} style={st.challengeRow}>
                        <Icon name="lorc/trophy" size={15} color="#0F766E" noShadow />
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text style={st.challengeText}>{ch.text}</Text>
                          {ch.inspiredBy && (
                            <Text style={st.challengeInspired}>{ch.inspiredBy}</Text>
                          )}
                        </View>
                        <View style={st.challengeRewardPill}>
                          <Text style={st.challengeRewardText}>{ch.rewardLabel}</Text>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {beltSynergies.length > 0 && (
                  <View style={st.synergyStrip} testID="spire-preview-synergy">
                    <Text style={st.secTitle}>ACTIVE BELT SYNERGIES</Text>
                    <SynergySummaryChips links={beltSynergies} />
                  </View>
                )}
              </View>
            </SpireStaggerItem>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={st.card}>
              <Text style={st.secTitle}>{run.fighter.toUpperCase()} PASSIVES</Text>
              <FighterPassivesList fighter={run.fighter} />
            </View>

            <SpireBeltBar
              run={run}
              unlockedEvolutionIds={run.unlockedEvolutions}
              onReorder={onReorderWeapon}
              onSelectEvolution={onSelectEvolution}
              title="MY BELT · TAP TO INSPECT OR REORDER"
              testIDPrefix="spire-preview-belt"
            />

            {run.skillNodes.length > 0 && (
              <View style={st.card}>
                <Text style={st.secTitle}>MASTERED PASSIVES ({run.skillNodes.length})</Text>
                <View style={{ gap: 6 }}>
                  {run.skillNodes.map(id => (
                    <SkillNodeRow key={id} nodeId={id} />
                  ))}
                </View>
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

      {/* Persistent Sticky Footer */}
      <View style={st.footer}>
        {coopReady && (coopReady.localReady || coopReady.allyReady) && (
          <View style={st.coopReadyStrip} testID="spire-preview-coop-status">
            <Icon
              name={coopReady.localReady && !coopReady.allyReady ? 'lorc/hourglass' : 'lorc/checked-shield'}
              size={14}
              color="#0F766E"
              noShadow
            />
            <Text style={st.coopReadyText}>
              {coopReady.localReady && !coopReady.allyReady
                ? `Waiting for ${coopReady.allyName}…`
                : `${coopReady.allyName} is ready ✓`}
            </Text>
          </View>
        )}
        <View style={st.footerRow}>
          {onBack && (
            <Btn
              testID="spire-preview-back"
              small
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
        </View>
      </View>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  body: {
    padding: 12,
    gap: 10,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
    paddingBottom: 24,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: 'rgba(22, 20, 18, 0.14)',
    borderRadius: 10,
    borderWidth: 2,
    borderColor: INK,
    padding: 3,
    gap: 4,
  },
  tabBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: 7,
    paddingVertical: 8,
    backgroundColor: COLORS.canvasWhite,
  },
  tabBtnActive: {
    backgroundColor: INK,
  },
  tabText: { fontSize: 12.5, fontWeight: '900', color: INK },
  tabTextActive: { color: COLORS.actionYellow },
  card: {
    backgroundColor: COLORS.canvasWhite,
    borderRadius: 12,
    borderWidth: 2.5,
    borderBottomWidth: 5,
    borderColor: INK,
    padding: 12,
    gap: 9,
  },
  heroRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  foeTitle: { fontSize: 20, fontWeight: '900', color: INK },
  rulePillsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.paperBeige,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: '#D6CFC4',
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  metaPillText: {
    fontFamily: MONO_FONT,
    fontSize: 11,
    fontWeight: '900',
    color: INK,
    fontVariant: ['tabular-nums'],
  },
  secTitle: { fontSize: 10.5, fontWeight: '900', letterSpacing: 1.1, color: TONE.spent },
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
    borderColor: '#D6CFC4',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  lootPillText: { fontSize: 11, fontWeight: '800', color: INK },
  evoLootPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F5F3FF',
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  evoLootText: { fontSize: 11, fontWeight: '900', color: '#5B21B6' },
  challengesBox: { gap: 6, paddingTop: 2 },
  challengeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDFA',
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: '#0F766E',
    paddingHorizontal: 9,
    paddingVertical: 7,
  },
  challengeText: { fontSize: 12, fontWeight: '900', color: INK },
  challengeInspired: { fontSize: 10.5, fontWeight: '700', color: '#0F766E' },
  challengeRewardPill: {
    backgroundColor: '#CCFBF1',
    borderRadius: 6,
    borderWidth: 1,
    borderColor: '#0F766E',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  challengeRewardText: { fontSize: 10, fontWeight: '900', color: '#115E59' },
  synergyStrip: { gap: 4, paddingTop: 2 },
  footer: {
    backgroundColor: COLORS.canvasWhite,
    borderTopWidth: 2.5,
    borderTopColor: INK,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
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
    maxWidth: 520,
    width: '100%',
    alignSelf: 'center',
  },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
});

export default SpireEncounterPreview;
