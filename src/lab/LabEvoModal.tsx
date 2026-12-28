/**
 * Summit Peak: 2-way branching weapon evolution (`LabEvoModal.tsx` — Master Plan v3 §5.1–§5.2).
 *
 * Earned ONLY via Free Evolution Spark (`run.freeEvoTokens > 0`) or Species-Wide Mastery (`isLabWeaponMastered`) —
 * zero 32¢ coin charge! Shows crisp side-by-side Branch A (Board/Deck Engine) vs. Branch B (Explosive Payoff)
 * cards rendered through the single canonical `LabItemCard` with pure Green `+` / Red `−` bullets.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, StitchedButton } from '@/components/papercraft';
import { ModeDock } from '@/components/ModeChrome';
import { INK } from '@/components/ui';
import { SpotlightTarget } from '@/spotlight';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_WEAPON_MAP } from './catalog';
import { isLabWeaponMastered, labWeaponCount } from './engine';
import { LabItemArt, LabItemCard, labItemInfo, LabPriceTag } from './LabItemCard';
import { LabPlace, LabTag } from './LabPlace';
import type { LabRunState } from './types';

export interface LabEvoModalProps {
  run: LabRunState;
  /** Legacy evolution callback (defaults to Branch A when `onPickBranch` is omitted). */
  onEvolveWeapon?: (weaponId: string) => void;
  /** Alias for legacy callers. */
  onPick?: (weaponId: string) => void;
  /** v3 2-way branching evolution callback ('A' = Board/Deck Engine, 'B' = Explosive Payoff). */
  onPickBranch?: (weaponId: string, branch: 'A' | 'B') => void;
  onDismiss: () => void;
  topInset?: number;
  bottomInset?: number;
}

export const LabEvoModal: React.FC<LabEvoModalProps> = ({
  run,
  onEvolveWeapon,
  onPick,
  onPickBranch,
  onDismiss,
  topInset = 0,
  bottomInset = 0,
}) => {
  const { width: winW } = useWindowDimensions();
  const textScale = useTextScale();
  const hasFreeSpark = run.freeEvoTokens > 0;
  const sideBySide = winW >= 360;

  // Deduplicate stacked copies: evolving a weapon evolves every copy of that species together!
  const unevolved = useMemo(() => {
    const unique = [...new Set(run.weapons)].filter(id => !run.evolvedWeapons.includes(id));
    // Put mastered weapons first so earned evolutions sit immediately under the eye.
    return unique.sort((a, b) => Number(isLabWeaponMastered(run, b)) - Number(isLabWeaponMastered(run, a)));
  }, [run]);

  const masteredCount = useMemo(
    () => unevolved.filter(id => isLabWeaponMastered(run, id)).length,
    [run, unevolved]
  );

  const pickBranch = (weaponId: string, branch: 'A' | 'B') => {
    if (onPickBranch) {
      onPickBranch(weaponId, branch);
      return;
    }
    (onEvolveWeapon ?? onPick)?.(weaponId);
  };

  return (
    <View style={st.root} testID="lab-evo-window">
      <LabPlace
        place="cave"
        topInset={topInset}
        onBack={onDismiss}
        backLabel="Back to the Shop"
        backTestID="lab-evo-back"
        floor={run.floor}
        right={<LabTag icon="coin" value={run.coins} label={`${run.coins} coins`} />}
      >
        <View style={st.hero}>
          <FighterAvatar character={run.fighter} size={88} mood="victory" lightweight paperCutout showStandeeBase />
          <View style={st.heroText}>
            <Text style={[st.title, { fontSize: scaleText(22, textScale), lineHeight: Math.round(scaleText(22, textScale) * 1.1) }]}>
              EVOLVE A WEAPON
            </Text>
            {hasFreeSpark ? (
              <View style={st.ribbon}>
                <PaperRibbon label={`${run.freeEvoTokens} FREE EVOLUTION`} tone="gold" />
              </View>
            ) : masteredCount > 0 ? (
              <View style={st.ribbon}>
                <PaperRibbon label={`${masteredCount} MASTERED READY`} tone="gold" />
              </View>
            ) : null}
            <View style={st.subtitlePill}>
              <Text style={[st.subtitle, { fontSize: scaleText(12.5, textScale) }]}>
                Pick Branch A or B
              </Text>
            </View>
          </View>
        </View>
      </LabPlace>

      <ScrollView style={st.root} contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
        <SpotlightTarget id="lab:evo-choices" style={st.list}>
          {unevolved.map(wid => {
            const def = LAB_WEAPON_MAP.get(wid);
            const baseItem = labItemInfo('weapon', wid, false);
            const branchA = labItemInfo('weapon', wid, true, 'A');
            const branchB = labItemInfo('weapon', wid, true, 'B');
            if (!def || !baseItem || !branchA || !branchB) return null;

            const mastered = isLabWeaponMastered(run, wid);
            const canEvolve = mastered || hasFreeSpark;
            const copies = labWeaponCount(run, wid);
            const goal = def.masteryGoal ?? 8;
            const progress = Math.min(goal, run.weaponMastery?.[wid] ?? 0);

            return (
              <View key={wid} style={st.group} testID={`lab-evolve-group-${wid}`}>
                <View style={st.groupHead}>
                  <LabItemArt item={baseItem} size={38} />
                  <View style={st.groupTitleCol}>
                    <Text style={[st.groupName, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>
                      {def.name}
                    </Text>
                    {copies > 1 ? (
                      <Text style={[st.copiesNote, { fontSize: scaleText(11.5, textScale) }]}>
                        Evolves all {copies} copies together
                      </Text>
                    ) : null}
                  </View>
                  <LabPriceTag
                    word={mastered ? 'Mastered' : hasFreeSpark ? 'Free' : `${progress}/${goal}`}
                    tone={canEvolve ? 'free' : 'quiet'}
                  />
                </View>

                <View style={[st.branches, sideBySide && st.branchesRow]}>
                  <LabItemCard
                    testID={`lab-evolve-${wid}`}
                    item={branchA}
                    layout="tile"
                    evolved
                    style={sideBySide ? st.branchHalf : st.branchFull}
                    dimmed={!canEvolve}
                    disabled={!canEvolve}
                    tab={{ text: 'A · Engine', craftIcon: 'gear', color: '#0F6B62', testID: `lab-evolve-tab-a-${wid}` }}
                    corner={<LabPriceTag word={canEvolve ? 'Pick A' : 'Locked'} tone={canEvolve ? 'free' : 'quiet'} />}
                    onPress={() => pickBranch(wid, 'A')}
                    accessibilityLabel={`Evolve ${def.name} into Branch A Engine: ${branchA.name}`}
                  />
                  <LabItemCard
                    testID={`lab-evolve-${wid}-B`}
                    item={branchB}
                    layout="tile"
                    evolved
                    style={sideBySide ? st.branchHalf : st.branchFull}
                    dimmed={!canEvolve}
                    disabled={!canEvolve}
                    tab={{ text: 'B · Payoff', craftIcon: 'flame', color: '#C2410C', testID: `lab-evolve-tab-b-${wid}` }}
                    corner={<LabPriceTag word={canEvolve ? 'Pick B' : 'Locked'} tone={canEvolve ? 'gold' : 'quiet'} />}
                    onPress={() => pickBranch(wid, 'B')}
                    accessibilityLabel={`Evolve ${def.name} into Branch B Payoff: ${branchB.name}`}
                  />
                </View>
              </View>
            );
          })}
        </SpotlightTarget>
      </ScrollView>

      <ModeDock bottomInset={bottomInset} centered>
        <StitchedButton
          testID="lab-evo-dismiss"
          variant="cream"
          size="md"
          fullWidth
          style={st.dismiss}
          onPress={onDismiss}
          label={hasFreeSpark ? 'Save it for later' : 'Back to the Shop'}
        />
      </ModeDock>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  content: { padding: 12, paddingBottom: 22, gap: 14, maxWidth: 620, width: '100%', alignSelf: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 6 },
  heroText: { flex: 1, minWidth: 0, gap: 5 },
  ribbon: { alignSelf: 'flex-start' },
  title: {
    fontFamily: DISPLAY_FONT,
    fontWeight: '900',
    color: '#FFFDF7',
    textShadowColor: '#3B1F6B',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 2,
  },
  subtitlePill: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(34, 18, 58, 0.78)',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 253, 247, 0.28)',
    paddingHorizontal: 10,
    paddingVertical: 3.5,
  },
  subtitle: {
    fontFamily: BODY_FONT,
    fontWeight: '800',
    color: '#FFFDF7',
  },
  list: { gap: 16 },
  group: {
    backgroundColor: PAPER.creamDeep,
    borderRadius: 18,
    borderWidth: 1.5,
    borderColor: '#CDB993',
    padding: 10,
    gap: 14,
  },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  groupTitleCol: { flex: 1, minWidth: 0, gap: 1 },
  groupName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  copiesNote: { fontFamily: MONO_FONT, fontWeight: '800', color: '#1C6B43' },
  branches: { gap: 14 },
  branchesRow: { flexDirection: 'row', alignItems: 'stretch', gap: 8 },
  branchHalf: { flex: 1, minWidth: 0 },
  branchFull: { width: '100%' },
  dismiss: { maxWidth: 420 },
});

export default LabEvoModal;
