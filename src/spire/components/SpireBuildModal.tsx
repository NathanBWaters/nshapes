/**
 * Starfall Summit Build Inspector Modal.
 *
 * Reuses `WeaponExplainer.tsx` (single weapon explainer guardrail!) plus shared
 * domain cards (`FighterPassivesList`, `WeaponChip`, `WeaponEvolutionChip`,
 * `SynergySummaryChips`, `SkillNodeRow`) and Adventure's
 * `UPGRADES` table.
 */
import React, { useRef, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { useColorblind } from '@/utils/cardColors';
import { COLORS } from '@/utils/colors';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { defaultScalingPassiveForFighter } from '@/adventure/data/passives';
import { getUpgrade } from '@/adventure/data/upgrades';
import type { ScalingPassiveId } from '@/adventure/types';
import { beltSynergyAttrSet, summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import { ScalingPassivePicker } from '@/adventure/components/ScalingPassivePicker';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  FighterPassivesList,
  SkillNodeRow,
  SynergySummaryChips,
  WeaponChip,
  WeaponEvolutionChip,
} from '@/adventure/components/SharedCards';
import { Btn, Eyebrow, INK, TONE } from '@/adventure/components/ui';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { formatAscensionDescription } from '../data/displayCopy';
import { getSummitDailyMutator } from '../data/dailyModifiers';
import { buildSpireWeaponBuilds, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
import { MAX_SUMMIT_WEAPONS } from '../engine/runState';
import type { SpireRun } from '../types';
import {
  SpireCrossfadeSwap,
  SpireLightweightBreath,
  SpireModalShell,
  SpireStaggerItem,
  SpireTactilePressable,
} from './SpireMotion';

interface Props {
  visible: boolean;
  run: SpireRun;
  onReorderWeapon?: (fromIndex: number, toIndex: number) => void;
  onSelectEvolution?: (weaponId: string, evoId: string) => void;
  onSelectScalingPassive?: (passiveId: ScalingPassiveId) => void;
  onClose: () => void;
}

const SpireBuildModal: React.FC<Props> = ({
  visible,
  run,
  onReorderWeapon,
  onSelectEvolution,
  onSelectScalingPassive,
  onClose,
}) => {
  const colorblind = useColorblind();
  const [selectedWeaponId, setSelectedWeaponId] = useState<string | null>(null);

  const builds = buildSpireWeaponBuilds(run);
  const weapons = spireHeldWeapons(run);
  const equippedEvos = spireEquippedEvolutions(run);
  const beltSynergyLinks = summarizeBeltSynergies(run.weapons);
  const labTier = run.upgrades?.evolution_lab ?? 0;
  const armedWeaponEvos = weapons
    .map(w => ({ weapon: w, evolution: getWeaponEvolution(equippedEvos[w.id] ?? '') }))
    .filter(
      (item): item is { weapon: (typeof weapons)[number]; evolution: NonNullable<ReturnType<typeof getWeaponEvolution>> } =>
        Boolean(item.evolution)
    );
  const focusedWeapon = weapons.find(w => w.id === selectedWeaponId) ?? weapons[0] ?? null;
  const focusedIdx = focusedWeapon ? run.weapons.indexOf(focusedWeapon.id) : -1;

  const heavyTier = run.upgrades?.heavy_hitter ?? 0;
  const bonusDmg = heavyTier > 0 ? (getUpgrade('heavy_hitter').bonusDamage?.(heavyTier) ?? heavyTier) : 0;
  const bonusClock = (run.upgrades?.hourglass ?? 0) * 8;
  const buildScrollRef = useRef<ScrollView | null>(null);
  useAutoSpotlight({
    tourId: 'spire_build_evolutions',
    speaker: run.fighter,
    enabled: visible,
    delayMs: 360,
    dismissWhenDisabled: true,
    dismissOnUnmount: true,
  });

  return (
    <SpireModalShell
      visible={visible}
      onClose={onClose}
      backdropLabel="Close gear inspector"
      overlayStyle={st.overlay}
      sheetStyle={st.sheet}
      sheetTestID="spire-build-modal"
      header={
        <View style={st.header}>
          <SpireLightweightBreath keySeed={`build-${run.fighter}`} size={44} active={visible}>
            <FighterAvatar character={run.fighter} size={44} health={run.hearts} maxHealth={run.maxHearts} animate={false} framed />
          </SpireLightweightBreath>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <Eyebrow text={`YOUR GEAR · Seed ${run.seed}`} />
            <Text style={st.title} numberOfLines={1}>{run.fighter}</Text>
            <Text style={st.sub}>
              ♥ {run.hearts}/{run.maxHearts} · {run.coins}¢ · +{bonusDmg} dmg · +{bonusClock}s clock
            </Text>
          </View>
          <SpotlightHelpButton tourId="spire_build_evolutions" compact testID="spire-build-help-btn" />
          <SpireTactilePressable
            small
            onPress={onClose}
            style={st.closeBtn}
            accessibilityLabel="Close"
            accessibilityRole="button"
          >
            <Text style={st.closeText}>✕</Text>
          </SpireTactilePressable>
        </View>
      }
      footer={
        <View style={st.footer}>
          <Btn label="Close" onPress={onClose} />
        </View>
      }
    >
      <ScrollView ref={buildScrollRef} contentContainerStyle={st.body}>
        {/* Passives */}
        <SpireStaggerItem index={0} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10} style={st.secBlock}>
          <Text style={st.section}>PASSIVES</Text>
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
              testID="spire-build-scaling-passive-picker"
            />
          )}
        </SpireStaggerItem>

        {/* Held Weapons (tap to inspect with WeaponExplainer) */}
        <SpireStaggerItem index={1} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10} style={st.secBlock}>
          <View style={st.sectionRow}>
            <Text style={st.section}>
              {`WEAPONS (${weapons.length}/${MAX_SUMMIT_WEAPONS})`}
            </Text>
            {weapons.length >= MAX_SUMMIT_WEAPONS && (
              <View style={st.fullPill} testID="spire-build-full-badge">
                <Text style={st.fullPillText}>FULL</Text>
              </View>
            )}
          </View>
          <SpotlightTarget id="spire:build-belt" scrollRef={buildScrollRef}>
            <View style={{ gap: 8 }}>
              <View style={st.weaponGrid}>
                {weapons.map((w, i) => (
                  <WeaponChip
                    key={`${w.id}-${i}`}
                    testID={`spire-build-weapon-${w.id}`}
                    weapon={w}
                    level={builds[w.id]?.level ?? 1}
                    active={focusedWeapon?.id === w.id}
                    onPress={() => setSelectedWeaponId(w.id)}
                  />
                ))}
              </View>
              {onReorderWeapon && focusedWeapon && focusedIdx >= 0 && weapons.length > 1 && (
                <View style={st.reorderRow}>
                  <Text style={st.reorderLabel}>
                    Slot {focusedIdx + 1}/{weapons.length} · {focusedWeapon.name}
                  </Text>
                  <View style={st.reorderBtns}>
                    <SpireTactilePressable
                      testID="spire-build-move-left"
                      small
                      disabled={focusedIdx === 0}
                      onPress={() => onReorderWeapon(focusedIdx, focusedIdx - 1)}
                      style={[st.moveBtn, focusedIdx === 0 && { opacity: 0.35 }]}
                    >
                      <Text style={st.moveBtnText}>◀ Left</Text>
                    </SpireTactilePressable>
                    <SpireTactilePressable
                      testID="spire-build-move-right"
                      small
                      disabled={focusedIdx === weapons.length - 1}
                      onPress={() => onReorderWeapon(focusedIdx, focusedIdx + 1)}
                      style={[st.moveBtn, focusedIdx === weapons.length - 1 && { opacity: 0.35 }]}
                    >
                      <Text style={st.moveBtnText}>Right ▶</Text>
                    </SpireTactilePressable>
                  </View>
                </View>
              )}
            </View>
          </SpotlightTarget>
        </SpireStaggerItem>
        {focusedWeapon && (
          <SpireStaggerItem index={2} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10}>
            <SpireCrossfadeSwap swapKey={focusedWeapon.id}>
              <WeaponExplainer
                weapon={focusedWeapon}
                build={builds[focusedWeapon.id]}
                evolutionMode={onSelectEvolution ? 'select' : 'preview'}
                unlockedEvolutionIds={run.unlockedEvolutions}
                allEvolutionsUnlocked={run.unlockedEvolutions === undefined}
                showEvolutionsWhenClosed
                equippedEvolutionId={equippedEvos[focusedWeapon.id]}
                beltSynergyIds={beltSynergyAttrSet(run.weapons, focusedWeapon.id)}
                evolutionLabTier={labTier}
                evolutionSpotlightId="spire:build-evos"
                evolutionScrollRef={buildScrollRef}
                onSelectEvolution={onSelectEvolution}
              />
            </SpireCrossfadeSwap>
          </SpireStaggerItem>
        )}

        {/* Belt Synergy Graph & Equipped Weapon Evolutions */}
        <SpireStaggerItem index={3} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10} style={st.secBlock}>
          <Text style={st.section}>BELT SYNERGY GRAPH ({beltSynergyLinks.length})</Text>
          <SynergySummaryChips
            links={beltSynergyLinks}
            emptyText="Draft matching-tag weapons to link Synergy Graph scaling across your belt."
            testID="spire-build-synergy"
          />

          <Text style={st.section}>EQUIPPED WEAPON EVOLUTIONS ({armedWeaponEvos.length})</Text>
          {armedWeaponEvos.length === 0 ? (
            <Text style={st.muted}>Defeat Elites to draft Weapon Evolutions (choose 1 of 3)!</Text>
          ) : (
            <View style={st.evoGrid}>
              {armedWeaponEvos.map(({ weapon, evolution }) => (
                <WeaponEvolutionChip
                  key={`${weapon.id}-${evolution.id}`}
                  testID={`spire-build-evo-${weapon.id}`}
                  evolution={evolution}
                  weapon={weapon}
                  labTier={labTier}
                  colorblind={colorblind}
                  onPress={() => {
                    sfx('click');
                    setSelectedWeaponId(weapon.id);
                  }}
                />
              ))}
            </View>
          )}
        </SpireStaggerItem>

        {/* Drafted Skill Nodes */}
        {run.skillNodes.length > 0 && (
          <>
            <Text style={st.section}>MASTERED SKILL NODES ({run.skillNodes.length})</Text>
            <View style={st.cardGroup}>
              {run.skillNodes.map(id => (
                <SkillNodeRow key={id} nodeId={id} />
              ))}
            </View>
          </>
        )}

        {/* Active Daily Mutator */}
        {run.isDaily && run.dailyMutatorId && (
          <>
            <Text style={st.section}>DAILY CLIMB MUTATOR ({run.dailyDate})</Text>
            {(() => {
              const mut = getSummitDailyMutator(run.dailyMutatorId);
              return (
                <View style={[st.dailyMutatorCard, { borderColor: mut.accentColor }]}>
                  <Icon name={mut.icon} size={18} color={mut.accentColor} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={st.dailyMutatorTitle}>{mut.name}</Text>
                    <Text style={st.dailyMutatorDesc}>{mut.description}</Text>
                  </View>
                </View>
              );
            })()}
          </>
        )}

        {/* Active Ascensions */}
        {run.ascension > 0 && (
          <>
            <Text style={st.section}>ASCENSION {run.ascension} ACTIVE RULES</Text>
            <View style={st.cardGroup}>
              {Array.from({ length: run.ascension }, (_, idx) => (
                <Text key={idx} style={st.ascLine}>
                  • A{idx + 1}: {formatAscensionDescription(idx + 1)}
                </Text>
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </SpireModalShell>
  );
};

const st = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: 'rgba(18,18,18,0.62)', justifyContent: 'center', alignItems: 'center', padding: 12 },
  sheet: { width: '100%', maxWidth: 460, maxHeight: '90%', backgroundColor: COLORS.canvasWhite, borderRadius: 14, borderWidth: 3, borderBottomWidth: 6, borderColor: INK, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, backgroundColor: COLORS.paperBeige, borderBottomWidth: 2, borderBottomColor: INK },
  title: { fontSize: 18, fontWeight: '900', color: INK },
  sub: { fontSize: 11, fontWeight: '800', color: INK, opacity: 0.78 },
  closeBtn: { width: 30, height: 30, borderRadius: 6, borderWidth: 2, borderColor: INK, backgroundColor: COLORS.canvasWhite, alignItems: 'center', justifyContent: 'center' },
  closeText: { fontWeight: '900', color: INK, fontSize: 14 },
  body: { padding: 12, gap: 10 },
  secBlock: { gap: 8 },
  section: { fontSize: 10, fontWeight: '900', letterSpacing: 1.3, color: TONE.spent, marginTop: 4 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4 },
  fullPill: { backgroundColor: '#FEF3C7', borderRadius: 4, borderWidth: 1, borderColor: '#D97706', paddingHorizontal: 5, paddingVertical: 1 },
  fullPillText: { fontSize: 9, fontWeight: '900', letterSpacing: 0.6, color: '#92400E' },
  cardGroup: { gap: 6 },
  evoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  muted: { fontSize: 12, color: TONE.spent },
  weaponGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reorderRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, backgroundColor: COLORS.paperBeige, borderRadius: 8, borderWidth: 1.5, borderColor: '#D6CFC4', paddingHorizontal: 8, paddingVertical: 6 },
  reorderLabel: { flex: 1, fontSize: 11, fontWeight: '800', color: INK },
  reorderBtns: { flexDirection: 'row', gap: 6 },
  moveBtn: { backgroundColor: COLORS.canvasWhite, borderRadius: 6, borderWidth: 1.5, borderColor: INK, paddingHorizontal: 8, paddingVertical: 4 },
  moveBtnText: { fontSize: 10.5, fontWeight: '900', color: INK },
  dailyMutatorCard: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#FFFBEB', borderRadius: 9, borderWidth: 1.5, paddingHorizontal: 10, paddingVertical: 7 },
  dailyMutatorTitle: { fontSize: 12, fontWeight: '900', color: INK },
  dailyMutatorDesc: { fontSize: 11, fontWeight: '700', color: INK, opacity: 0.85, lineHeight: 15 },
  ascLine: { fontSize: 11, color: INK, opacity: 0.85, lineHeight: 16 },
  footer: { padding: 12, borderTopWidth: 2, borderTopColor: INK, backgroundColor: COLORS.paperBeige },
});

export default SpireBuildModal;
