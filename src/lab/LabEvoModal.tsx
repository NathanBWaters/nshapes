/**
 * Summit Peak: pick one weapon to evolve for the rest of the climb (`LabEvoModal.tsx`).
 * Opens by itself with a free evolution (after an elite floor), or from the Shop's Evolve button.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { FighterAvatar } from '@/components/fighters';
import { PaperRibbon, StitchedButton } from '@/components/papercraft';
import { ModeDock } from '@/adventure/components/ModeChrome';
import { SpotlightTarget } from '@/spotlight';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LAB_WEAPON_MAP } from './catalog';
import { LAB_EVOLVE_SHOP_COST } from './engine';
import { LabItemCard, labItemInfo, LabPriceTag } from './LabItemCard';
import { LabPlace, LabTag } from './LabPlace';
import type { LabRunState } from './types';

export interface LabEvoModalProps {
  run: LabRunState;
  onEvolveWeapon: (weaponId: string) => void;
  onDismiss: () => void;
  topInset?: number;
  bottomInset?: number;
}

export const LabEvoModal: React.FC<LabEvoModalProps> = ({ run, onEvolveWeapon, onDismiss, topInset = 0, bottomInset = 0 }) => {
  const textScale = useTextScale();
  const isFree = run.freeEvoTokens > 0;
  const canEvolve = isFree || run.coins >= LAB_EVOLVE_SHOP_COST;
  const unevolved = useMemo(() => run.weapons.filter(id => !run.evolvedWeapons.includes(id)), [run.weapons, run.evolvedWeapons]);

  return (
    <View style={st.root} testID="lab-evo-window">
      <LabPlace place="cave" topInset={topInset} onBack={onDismiss} backLabel="Back to the Shop" backTestID="lab-evo-back" floor={run.floor}
        right={<LabTag icon="coin" value={run.coins} label={`${run.coins} coins`} />}>
        <View style={st.hero}>
          <FighterAvatar character={run.fighter} size={92} mood="victory" lightweight paperCutout showStandeeBase />
          <View style={st.heroText}>
            <Text style={[st.title, { fontSize: scaleText(23, textScale), lineHeight: Math.round(scaleText(23, textScale) * 1.1) }]}>EVOLVE A WEAPON</Text>
            {isFree && <View style={st.ribbon}><PaperRibbon label={`${run.freeEvoTokens} FREE EVOLUTION`} tone="gold" /></View>}
          </View>
        </View>
      </LabPlace>
      <ScrollView style={st.root} contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
        <SpotlightTarget id="lab:evo-choices" style={st.list}>
          {unevolved.map(wid => {
            const item = labItemInfo('weapon', wid, true);
            const former = LAB_WEAPON_MAP.get(wid)?.name;
            return item ? (
              <LabItemCard
                key={wid} testID={`lab-evolve-${wid}`} item={item} layout="row" evolved formerName={former}
                dimmed={!canEvolve} disabled={!canEvolve} onPress={() => onEvolveWeapon(wid)}
                corner={isFree ? <LabPriceTag word="Free" tone="free" /> : <LabPriceTag coins={LAB_EVOLVE_SHOP_COST} tone={canEvolve ? 'gold' : 'cant'} />}
                accessibilityLabel={`Evolve ${former} into ${item.name}${isFree ? ' for free' : ` for ${LAB_EVOLVE_SHOP_COST} coins`}`}
              />
            ) : null;
          })}
        </SpotlightTarget>
      </ScrollView>
      <ModeDock bottomInset={bottomInset} centered>
        <StitchedButton testID="lab-evo-dismiss" variant="cream" size="md" fullWidth style={st.dismiss} onPress={onDismiss}
          label={isFree ? 'Save it for later' : 'Back to the Shop'} />
      </ModeDock>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  content: { padding: 14, paddingBottom: 22, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 8, paddingBottom: 6 },
  heroText: { flex: 1, minWidth: 0, gap: 7 },
  ribbon: { alignSelf: 'flex-start' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', textShadowColor: '#3B1F6B', textShadowOffset: { width: 0, height: 3 }, textShadowRadius: 2 },
  list: { gap: 11 },
  dismiss: { maxWidth: 420 },
});

export default LabEvoModal;
