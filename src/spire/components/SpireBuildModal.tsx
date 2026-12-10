/**
 * Starfall Summit Build Inspector Modal.
 *
 * Reuses `WeaponExplainer.tsx` (single weapon explainer guardrail!) plus shared
 * domain cards (`FighterPassivesList`, `WeaponChip`, `WeaponEvolutionChip`,
 * `SynergySummaryChips`, `SkillNodeRow`) and Adventure's
 * `UPGRADES` table.
 */
import React, { useRef, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import {
  CorrugatedStrip,
  PaperRibbon,
  PaperSticker,
  StitchedButton,
} from '@/components/papercraft';
import { NineSlicePlate } from '@/components/papercraft/NineSlicePlate';
import { NB3_BATTLE_UI_ASSETS, NB3_BATTLE_UI_SLICES } from '@/components/papercraft/nb3BattleUiAssets';
import { NB3_HUB_ASSETS, NB3_HUB_SLICES } from '@/components/papercraft/nb3HubAssets';
import { useColorblind } from '@/utils/cardColors';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { OVERLAP, STAGGER } from '@/utils/motion';
import { getWeaponEvolution } from '@/adventure/data/evolutions';
import { getUpgrade } from '@/adventure/data/upgrades';
import { beltSynergyAttrSet, summarizeBeltSynergies } from '@/adventure/ui/synergyMeta';
import WeaponExplainer from '@/adventure/components/WeaponExplainer';
import {
  FighterPassivesList,
  SkillNodeRow,
  SynergySummaryChips,
  WeaponChip,
  WeaponEvolutionChip,
} from '@/adventure/components/SharedCards';
import { Eyebrow } from '@/adventure/components/ui';
import Icon from '@/components/Icon';
import { sfx } from '@/audio';
import { SpotlightHelpButton, SpotlightTarget } from '@/spotlight';
import { useAutoSpotlight } from '../hooks/useAutoSpotlight';
import { formatAscensionDescription } from '../data/displayCopy';
import { getSummitDailyMutator } from '../data/dailyModifiers';
import { buildSpireWeaponBuilds, isCoopPartySize, spireEquippedEvolutions, spireHeldWeapons } from '../engine/bridge';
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
  onClose: () => void;
}

const SpireBuildModal: React.FC<Props> = ({
  visible,
  run,
  onReorderWeapon,
  onSelectEvolution,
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
  const hasUnderstudy = run.weapons.includes('understudy');

  const heavyTier = run.upgrades?.heavy_hitter ?? 0;
  const bonusDmg = heavyTier > 0 ? (getUpgrade('heavy_hitter').bonusDamage?.(heavyTier) ?? heavyTier) : 0;
  const bonusClock = (run.upgrades?.hourglass ?? 0) * 8;
  const buildScrollRef = useRef<ScrollView | null>(null);
  const hasMeaningfulBuildIntro =
    run.weapons.length > 1 || (run.unlockedEvolutions?.length ?? 0) > 0;
  useAutoSpotlight({
    tourId: 'spire_build_evolutions',
    speaker: run.fighter,
    enabled: visible && !isCoopPartySize(run.coopPartySize) && hasMeaningfulBuildIntro,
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
          <NineSlicePlate
            source={NB3_HUB_ASSETS.workbenchHeader}
            slice={NB3_HUB_SLICES.workbenchHeader.slice}
            edgeWidth={{ top: 14, right: 16, bottom: 14, left: 16 }}
          />
          <SpireLightweightBreath keySeed={`build-${run.fighter}`} size={44} active={visible}>
            <PaperSticker borderPx={2.2}>
              <FighterAvatar
                character={run.fighter}
                size={44}
                health={run.hearts}
                maxHealth={run.maxHearts}
                animate={false}
                framed
              />
            </PaperSticker>
          </SpireLightweightBreath>
          <View style={st.headerMeta}>
            <Eyebrow text={`YOUR GEAR · Seed ${run.seed}`} color="#EBD6B3" />
            <Text style={st.title} numberOfLines={1}>{run.fighter}</Text>
            <Text style={st.sub}>
              ♥ {run.hearts}/{run.maxHearts} · {run.coins}¢ · +{bonusDmg} dmg · +{bonusClock}s clock
            </Text>
          </View>
          <SpotlightHelpButton tourId="spire_build_evolutions" compact dark testID="spire-build-help-btn" />
          <SpireTactilePressable
            small
            onPress={onClose}
            style={st.closeBtn}
            accessibilityLabel="Close"
            accessibilityRole="button"
          >
            <Image
              source={NB3_BATTLE_UI_ASSETS.briefingCloseBtn}
              resizeMode="contain"
              accessibilityIgnoresInvertColors
              style={st.closeImg}
            />
          </SpireTactilePressable>
        </View>
      }
      footer={
        <View style={st.footer}>
          <StitchedButton
            variant="gold"
            size="md"
            fullWidth
            label="Close"
            accessibilityLabel="Close gear inspector"
            onPress={onClose}
          />
          <CorrugatedStrip height={6} style={st.footerCorrugated} />
        </View>
      }
    >
      <View style={st.bodyHost}>
        <NineSlicePlate
          source={NB3_BATTLE_UI_ASSETS.briefingSheetCream}
          slice={NB3_BATTLE_UI_SLICES.briefingSheetCream.slice}
          edgeWidth={{ top: 18, right: 18, bottom: 18, left: 18 }}
        />
        <ScrollView ref={buildScrollRef} contentContainerStyle={st.body}>
          {/* Passives */}
          <SpireStaggerItem index={0} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10} style={st.secBlock}>
            <PaperRibbon label="PASSIVES" tone="cream" notches="right" stitched size="xs" />
            <FighterPassivesList
              fighter={run.fighter}
              scalingPassive={run.scalingPassive}
            />
          </SpireStaggerItem>

          {/* Held Weapons (tap to inspect with WeaponExplainer) */}
          <SpireStaggerItem index={1} count={4} baseDelayMs={OVERLAP.uiContentMs} gapMs={STAGGER.item} distance={10} style={st.secBlock}>
            <View style={st.sectionRow}>
              <PaperRibbon
                label={`WEAPONS (${weapons.length}/${MAX_SUMMIT_WEAPONS})`}
                tone="cream"
                notches="right"
                stitched
                size="xs"
              />
              {weapons.length >= MAX_SUMMIT_WEAPONS && (
                <View style={st.fullPill} testID="spire-build-full-badge">
                  <Text style={st.fullPillText}>FULL</Text>
                </View>
              )}
            </View>
            <SpotlightTarget id="spire:build-belt" scrollRef={buildScrollRef}>
              <View style={st.beltStack}>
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
                {hasUnderstudy && onReorderWeapon && focusedWeapon && focusedIdx >= 0 && weapons.length > 1 && (
                  <View style={st.reorderRow} testID="spire-build-reorder-row">
                    <Text style={st.reorderLabel}>
                      Slot {focusedIdx + 1}/{weapons.length} · {focusedWeapon.name}
                    </Text>
                    <View style={st.reorderBtns}>
                      <SpireTactilePressable
                        testID="spire-build-move-left"
                        small
                        disabled={focusedIdx === 0}
                        onPress={() => onReorderWeapon(focusedIdx, focusedIdx - 1)}
                        style={[st.moveBtn, focusedIdx === 0 && st.moveBtnDisabled]}
                      >
                        <Text style={st.moveBtnText}>◀ Left</Text>
                      </SpireTactilePressable>
                      <SpireTactilePressable
                        testID="spire-build-move-right"
                        small
                        disabled={focusedIdx === weapons.length - 1}
                        onPress={() => onReorderWeapon(focusedIdx, focusedIdx + 1)}
                        style={[st.moveBtn, focusedIdx === weapons.length - 1 && st.moveBtnDisabled]}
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
                  evolutionUnlockContext="summit"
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
            <PaperRibbon
              label={`BELT SYNERGY GRAPH (${beltSynergyLinks.length})`}
              tone="teal"
              notches="right"
              size="xs"
            />
            <SynergySummaryChips
              links={beltSynergyLinks}
              emptyText="Draft matching-tag weapons to link Synergy Graph scaling across your belt."
              testID="spire-build-synergy"
            />

            <PaperRibbon
              label={`EQUIPPED WEAPON EVOLUTIONS (${armedWeaponEvos.length})`}
              tone="lavender"
              notches="right"
              stitched
              size="xs"
            />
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
            <View style={st.secBlock}>
              <PaperRibbon
                label={`MASTERED SKILL NODES (${run.skillNodes.length})`}
                tone="sage"
                notches="right"
                size="xs"
              />
              <View style={st.cardGroup}>
                {run.skillNodes.map(id => (
                  <SkillNodeRow key={id} nodeId={id} />
                ))}
              </View>
            </View>
          )}

          {/* Active Daily Mutator */}
          {run.isDaily && run.dailyMutatorId && (
            <View style={st.secBlock}>
              <PaperRibbon
                label={`DAILY CLIMB MUTATOR (${run.dailyDate})`}
                tone="gold"
                notches="right"
                size="xs"
              />
              {(() => {
                const mut = getSummitDailyMutator(run.dailyMutatorId);
                return (
                  <View style={[st.dailyMutatorCard, { borderColor: mut.accentColor }]}>
                    <Icon name={mut.icon} size={18} color={mut.accentColor} />
                    <View style={st.flexMinZero}>
                      <Text style={st.dailyMutatorTitle}>{mut.name}</Text>
                      <Text style={st.dailyMutatorDesc}>{mut.description}</Text>
                    </View>
                  </View>
                );
              })()}
            </View>
          )}

          {/* Active Ascensions */}
          {run.ascension > 0 && (
            <View style={st.secBlock}>
              <PaperRibbon
                label={`ASCENSION ${run.ascension} ACTIVE RULES`}
                tone="crimson"
                notches="right"
                size="xs"
              />
              <View style={st.cardGroup}>
                {Array.from({ length: run.ascension }, (_, idx) => (
                  <Text key={idx} style={st.ascLine}>
                    • A{idx + 1}: {formatAscensionDescription(idx + 1)}
                  </Text>
                ))}
              </View>
            </View>
          )}
        </ScrollView>
      </View>
    </SpireModalShell>
  );
};

const st = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(30, 22, 16, 0.68)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  sheet: {
    width: '100%',
    maxWidth: 460,
    maxHeight: '90%',
    backgroundColor: PAPER.cream,
    borderRadius: 16,
    borderWidth: 3,
    borderBottomWidth: 5,
    borderColor: PAPER.kraftRim,
    borderBottomColor: PAPER.corrugated,
    overflow: 'hidden',
    ...PAPER_SHADOW.lg,
  },
  header: {
    position: 'relative',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: PAPER.walnut,
    overflow: 'hidden',
  },
  headerMeta: { flex: 1, minWidth: 0, gap: 2, zIndex: 2 },
  flexMinZero: { flex: 1, minWidth: 0 },
  title: { fontFamily: DISPLAY_FONT, fontSize: 18, fontWeight: '900', color: PAPER.cream },
  sub: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: '#F2E5CF' },
  closeBtn: {
    position: 'relative',
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  closeImg: {
    width: 38,
    height: 38,
  },
  bodyHost: { flex: 1, minHeight: 0, position: 'relative' },
  body: { padding: 12, gap: 11, zIndex: 2 },
  secBlock: { gap: 8 },
  beltStack: { gap: 8 },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  fullPill: {
    backgroundColor: PAPER.goldLight,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  fullPillText: {
    fontFamily: DISPLAY_FONT,
    fontSize: 9.5,
    fontWeight: '900',
    letterSpacing: 0.6,
    color: PAPER.ink,
  },
  cardGroup: { gap: 6 },
  evoGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  muted: { fontFamily: BODY_FONT, fontSize: 12, color: PAPER.inkMuted },
  weaponGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  reorderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: '#EFE4CE',
    borderRadius: 9,
    borderWidth: 1.25,
    borderStyle: 'dashed',
    borderColor: '#C5B091',
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  reorderLabel: { flex: 1, fontFamily: BODY_FONT, fontSize: 11, fontWeight: '800', color: PAPER.ink },
  reorderBtns: { flexDirection: 'row', gap: 6 },
  moveBtn: {
    backgroundColor: PAPER.cream,
    borderRadius: 7,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: PAPER.kraftRim,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  moveBtnDisabled: { opacity: 0.35 },
  moveBtnText: { fontFamily: DISPLAY_FONT, fontSize: 10.5, fontWeight: '900', color: PAPER.ink },
  dailyMutatorCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#FAF1D6',
    borderRadius: 10,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  dailyMutatorTitle: { fontFamily: DISPLAY_FONT, fontSize: 12.5, fontWeight: '900', color: PAPER.ink },
  dailyMutatorDesc: { fontFamily: BODY_FONT, fontSize: 11, fontWeight: '700', color: PAPER.inkMuted, lineHeight: 15 },
  ascLine: { fontFamily: BODY_FONT, fontSize: 11.5, color: PAPER.ink, lineHeight: 16 },
  footer: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    gap: 8,
    borderTopWidth: 1.5,
    borderTopColor: '#D4C2A3',
    backgroundColor: PAPER.creamDeep,
  },
  footerCorrugated: {
    marginHorizontal: -12,
    marginBottom: -6,
  },
});

export default SpireBuildModal;
