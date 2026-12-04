/**
 * Starfall Summit — Pre-Battle Encounter Briefing.
 *
 * Reuses `ParryPreviewCard` (showing the foe's Counter-Set UP FRONT before the
 * fight begins!), `FoeAbilityCard`, `HazardNotices`, `ShadingSurgeNotice`,
 * `spireEncounterLoadout` (via Adventure's `startingLoadout`), `EnemyAvatar`,
 * `Skulls`, `Heart`, and shared `ui.tsx`.
 */
import React, { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { EnemyAvatar } from '@/components/enemies';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COLORS } from '@/utils/colors';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { useColorblind } from '@/utils/cardColors';
import { formatParryCounterMeta } from '@/utils/cardVisuals';
import { getBiome } from '@/adventure/data/biomes';
import { foeDisplay } from '@/adventure/data/foes';
import { summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import { FoeAbilityCard, HazardNotices, ShadingSurgeNotice, SynergySummaryChips } from '@/adventure/components/SharedCards';
import { Btn, CoinPill, Eyebrow, Heart, INK, Skulls, TONE } from '@/adventure/components/ui';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { scaleFoeHpForParty, spireEncounterLoadout } from '../engine/bridge';
import type { SpireCoopReadyBarrier, SpireEncounter, SpireRun } from '../types';
import SpireBeltBar from './SpireBeltBar';
import { SPIRE_MOTION_INSTANT, SpireStaggerItem } from './SpireMotion';

const formatCounterSetPhrase = (shortLabel: string): string => {
  if (shortLabel === 'ALL DIFFERENT') return 'an ALL-DIFFERENT (Rainbow) Set';
  const article = /^[AEIOU]/i.test(shortLabel) ? 'an' : 'a';
  return `${article} ${shortLabel} Set`;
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
  const reducedMotion = useReducedMotion();
  const [foeReactionId, setFoeReactionId] = useState(0);
  const previewScrollRef = useRef<ScrollView | null>(null);
  const spotlight = useAutoSpotlight({
    tourId: 'spire_encounter_preview',
    speaker: run.fighter,
    enabled: run.floor <= 1,
    requireSeenTourId: 'spire_map_intro',
    delayMs: 380,
    dismissOnUnmount: true,
  });
  const biome = getBiome(encounter.biome);
  const foeDef = encounter.foes[0];
  const foe = foeDisplay(foeDef);
  const loadout = spireEncounterLoadout(run, encounter);
  const armed = Object.keys(loadout.equippedEvolutions).length;
  const beltSynergies = summarizeBeltSynergies(run.weapons);
  const totalClock = loadout.timer ?? encounter.timer;
  const isBoss = encounter.kind === 'boss';
  const isElite = encounter.kind === 'elite';
  const isFirstSpecificCounter =
    encounter.parry.counter.kind !== 'any' && !run.seenSpecificCounter;
  const counterMeta = isFirstSpecificCounter
    ? formatParryCounterMeta(encounter.parry.counter, colorblind)
    : null;

  // Stage foe entrance slightly behind card settle so card arrival and foe roar don't compete (Disney #3 Staging)
  useEffect(() => {
    if (reducedMotion || SPIRE_MOTION_INSTANT) return;
    const t = setTimeout(() => setFoeReactionId(1), OVERLAP.tertiaryMs);
    return () => clearTimeout(t);
  }, [encounter.id, reducedMotion]);

  return (
    <View style={[st.root, { backgroundColor: biome.colors.sky }]} testID="spire-encounter-preview">
      <ScrollView ref={previewScrollRef} contentContainerStyle={st.body}>
        <SpireStaggerItem index={0} count={1} distance={16} hero style={st.card}>
          <View style={[st.header, { backgroundColor: isBoss ? '#FEF3C7' : isElite ? '#FEE2E2' : COLORS.paperBeige }]}>
            <View style={st.headerTop}>
              <Eyebrow
                text={isBoss ? `ACT ${run.act} BOSS` : isElite ? 'ELITE ENCOUNTER' : `FLOOR ${run.floor} BATTLE`}
                color={isBoss ? COLORS.actionYellow : isElite ? '#FCA5A5' : '#D4F4EE'}
              />
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Skulls n={encounter.difficulty} />
                <SpotlightHelpButton tourId="spire_encounter_preview" compact testID="spire-preview-help-btn" />
              </View>
            </View>
            <View style={st.foeRow}>
              <View style={[st.portrait, isBoss && st.portraitBoss, isElite && st.portraitElite]}>
                <EnemyAvatar
                  enemy={foe}
                  size={isBoss ? 78 : 66}
                  mood={isBoss ? 'enraged' : 'menacing'}
                  reaction={foeReactionId > 0 ? { type: 'entrance', id: foeReactionId } : null}
                  interactive
                />
              </View>
              <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
                <Text style={st.foeName}>{foe.name}</Text>
                <Text style={st.hpLine}>
                  {scaleFoeHpForParty(foeDef.hp, run.coopPartySize).toLocaleString()} HP · {totalClock}s clock
                </Text>
                <View style={st.metaChips}>
                  <View style={st.metaChip}>
                    <Heart size={13} />
                    <Text style={st.metaChipText}>{run.hearts}/{run.maxHearts}</Text>
                  </View>
                  <View style={st.metaChip}>
                    <Icon name="lorc/gems" size={13} color={TONE.evoReady} />
                    <Text style={st.metaChipText}>{armed} Evolution{armed === 1 ? '' : 's'} ready</Text>
                  </View>
                </View>
              </View>
            </View>
            {foeDef.taunt && (
              <View style={st.tauntBox}>
                <Text style={st.tauntText}>“{foeDef.taunt}”</Text>
              </View>
            )}
          </View>

          <View style={st.content}>
            <SpireStaggerItem index={0} count={4} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
              <SpotlightTarget id="spire:preview-parry" scrollRef={previewScrollRef}>
                <View style={{ gap: 10 }}>
                  <FoeAbilityCard foe={foe} showAvatar={false} />
                  {/* Shared Set-Parry Pre-Battle Briefing */}
                  <ParryPreviewCard spec={encounter.parry} testID="spire-preview-parry" />
                </View>
              </SpotlightTarget>
            </SpireStaggerItem>

            {/* First-time Specific Counter-Parry 1-Line Callout */}
            {counterMeta && (
              <SpireStaggerItem index={1} count={4} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
                <View style={st.firstCounterCallout} testID="spire-first-counter-callout">
                  <Icon name="lorc/shield-reflect" size={15} color="#92400E" />
                  <Text style={st.firstCounterText}>
                    FIRST COUNTER-PARRY: Match {formatCounterSetPhrase(counterMeta.shortLabel)} while {foe.name} winds up to break their strike and Stagger them (×1.35 damage)!
                  </Text>
                </View>
              </SpireStaggerItem>
            )}

            {encounter.shadingSurge && <ShadingSurgeNotice />}

            {encounter.hazards && <HazardNotices hazards={encounter.hazards} testID="spire-preview-hazards" />}

            {beltSynergies.length > 0 && (
              <View style={st.synergyStrip} testID="spire-preview-synergy">
                <Text style={st.lootLabel}>BELT SYNERGY</Text>
                <SynergySummaryChips links={beltSynergies} />
              </View>
            )}

            {onReorderWeapon && run.weapons.includes('understudy') && run.weapons.length > 1 && (
              <SpireBeltBar
                run={run}
                onReorder={onReorderWeapon}
                onSelectEvolution={onSelectEvolution}
                title="PRE-FIGHT BELT ORDER"
                compact
                testIDPrefix="spire-preview-belt"
              />
            )}

            {/* Loot Preview */}
            <SpireStaggerItem index={2} count={4} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
              <View style={st.lootRow}>
                <Text style={st.lootLabel}>VICTORY LOOT</Text>
                <View style={st.lootPills}>
                  <CoinPill coins={encounter.coinReward} />
                  <View style={st.lootPill}>
                    <Icon name="lorc/gems" size={13} color={INK} />
                    <Text style={st.lootPillText}>{isBoss ? 'Level 2 Weapon Draft' : 'Weapon Draft'}</Text>
                  </View>
                  {(isElite || isBoss) && (
                    <View style={[st.lootPill, { backgroundColor: TONE.coinPale, borderColor: INK }]}>
                      <Icon name="lorc/crystal-wand" size={13} color={TONE.upside} />
                      <Text style={[st.lootPillText, { color: INK }]}>Skill Node</Text>
                    </View>
                  )}
                </View>
              </View>
            </SpireStaggerItem>

            <SpireStaggerItem index={3} count={4} baseDelayMs={OVERLAP.secondaryMs} gapMs={STAGGER.item}>
              <View style={st.actions}>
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
                <SpotlightTarget id="spire:preview-fight" scrollRef={previewScrollRef}>
                  <Btn
                    testID="spire-enter-fight"
                    disabled={Boolean(coopReady && coopReady.localReady && !coopReady.allyReady)}
                    label={
                      coopReady
                        ? coopReady.localReady && !coopReady.allyReady
                          ? `Waiting for ${coopReady.allyName}…`
                          : coopReady.allyReady
                            ? 'Ready — Fight Together!'
                            : 'Ready to Fight!'
                        : 'FIGHT!'
                    }
                    icon={
                      coopReady && coopReady.localReady && !coopReady.allyReady
                        ? 'lorc/hourglass'
                        : 'lorc/crossed-swords'
                    }
                    onPress={() => {
                      spotlight?.notifyTargetActivated('spire:preview-fight');
                      onFight();
                    }}
                  />
                </SpotlightTarget>
                <Btn small variant="secondary" label="Inspect My Gear" icon="lorc/gems" onPress={onInspectBuild} />
                {onBack && (
                  <Btn testID="spire-preview-back" small variant="ghost" label="Back to Map" onPress={onBack} />
                )}
              </View>
            </SpireStaggerItem>
          </View>
        </SpireStaggerItem>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  body: { padding: 14, alignItems: 'center', paddingBottom: 28 },
  card: { width: '100%', maxWidth: 480, backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 3, borderBottomWidth: 6, borderColor: INK, overflow: 'hidden' },
  header: { padding: 12, gap: 8, borderBottomWidth: 2, borderBottomColor: INK },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  foeRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  portrait: { width: 78, height: 78, borderRadius: 12, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  portraitBoss: { width: 88, height: 88, backgroundColor: '#FFFBEB', borderColor: '#B45309', borderWidth: 3 },
  portraitElite: { backgroundColor: '#FEF2F2', borderColor: '#991B1B', borderWidth: 2.5 },
  foeName: { fontSize: 20, fontWeight: '900', color: INK },
  hpLine: { fontSize: 13, fontWeight: '800', color: '#991B1B', fontVariant: ['tabular-nums'] },
  metaChips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  metaChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 2 },
  metaChipText: { fontSize: 11, fontWeight: '800', color: INK },
  tauntBox: { backgroundColor: COLORS.canvasWhite, borderRadius: 8, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 10, paddingVertical: 6 },
  tauntText: { fontSize: 12, fontStyle: 'italic', fontWeight: '700', color: INK },
  content: { padding: 12, gap: 10 },
  firstCounterCallout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FFFBEB',
    borderRadius: 9,
    borderWidth: 2,
    borderColor: '#D97706',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  firstCounterText: {
    flex: 1,
    fontSize: 11.5,
    fontWeight: '800',
    color: '#92400E',
    lineHeight: 16,
  },
  lootRow: { backgroundColor: COLORS.paperBeige, borderRadius: 10, borderWidth: 1.5, borderColor: '#D6CFC4', padding: 10, gap: 6 },
  synergyStrip: { backgroundColor: '#F0FDFA', borderRadius: 10, borderWidth: 1.5, borderColor: '#99F6E4', padding: 9, gap: 5 },
  lootLabel: { fontSize: 10, fontWeight: '900', letterSpacing: 1.2, color: TONE.spent },
  lootPills: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 },
  lootPill: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: COLORS.canvasWhite, borderRadius: 999, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  lootPillText: { fontSize: 11, fontWeight: '800', color: INK },
  actions: { gap: 8, marginTop: 4 },
  coopReadyStrip: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: '#CCFBF1', borderRadius: 8, borderWidth: 1.5, borderColor: '#0F766E', paddingHorizontal: 10, paddingVertical: 6 },
  coopReadyText: { fontSize: 11.5, fontWeight: '900', color: '#115E59' },
});

export default SpireEncounterPreview;
