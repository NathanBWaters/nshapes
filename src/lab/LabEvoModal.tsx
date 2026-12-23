/**
 * Summit Peak — Dedicated Permanent Weapon Evolution Window (`src/lab/LabEvoModal.tsx`).
 *
 * Gives Free Evolutions (earned on Elite Floors 3 & 5) and paid Weapon Morphs their own
 * focused, visual-first decision screen — keeping the main Shop razor-clean and clutter-free.
 */
import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { PaperTextureLayer, WeaponArtIcon } from '@/components/papercraft';
import { INK, TactilePressable } from '@/adventure/components/ui';
import { SpotlightTarget } from '@/spotlight';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT, MONO_FONT } from '@/utils/fonts';
import { LAB_RARITY_MAP, LAB_WEAPON_MAP } from './catalog';
import { LAB_EVOLVE_SHOP_COST, LAB_VOICE_MAP } from './engine';
import { getLabWeaponStatLines } from './itemStats';
import type { LabItemStatLine, LabRunState } from './types';

export interface LabEvoModalProps {
  run: LabRunState;
  onEvolveWeapon: (weaponId: string) => void;
  onDismiss: () => void;
}

const statToneColor = (tone: LabItemStatLine['tone']): string => {
  switch (tone) {
    case 'pos': return '#15803D';
    case 'neg': return '#B91C1C';
    case 'synergy': return '#6D28D9';
    default: return '#334155';
  }
};

export const LabEvoModal: React.FC<LabEvoModalProps> = ({
  run,
  onEvolveWeapon,
  onDismiss,
}) => {
  const isFree = run.freeEvoTokens > 0;
  const unevolved = useMemo(
    () => run.weapons.filter(id => !run.evolvedWeapons.includes(id)),
    [run.weapons, run.evolvedWeapons]
  );

  return (
    <View style={st.root} testID="lab-evo-window">
      <ScrollView contentContainerStyle={st.content} showsVerticalScrollIndicator={false}>
        <View style={[st.panel, PAPER_SHADOW.lg]}>
          <PaperTextureLayer tone="cream" opacity={0.45} borderRadius={20} />

          {/* Header */}
          <View style={st.header}>
            <View style={st.avatarWrap}>
              <FighterAvatar character={run.fighter} size={52} mood="victory" lightweight paperCutout />
            </View>
            <View style={st.headerCol}>
              <View style={st.badgeRow}>
                <View style={[st.pill, isFree ? st.pillFree : st.pillPaid]}>
                  <Icon name="lorc/crystal-shine" size={12} color="#FFFDF7" noShadow />
                  <Text style={st.pillText}>
                    {isFree ? `${run.freeEvoTokens} FREE EVOLUTION` : `EVOLVE · ${LAB_EVOLVE_SHOP_COST}¢`}
                  </Text>
                </View>
                {!isFree && (
                  <View style={st.coinPill}>
                    <Icon name="lorc/crown-coin" size={12} color="#A16207" noShadow />
                    <Text style={st.coinText}>{run.coins}¢</Text>
                  </View>
                )}
              </View>
              <Text style={st.title}>EVOLVE A WEAPON</Text>
              <Text style={st.sub}>Permanent upgrade for the rest of your climb.</Text>
            </View>
          </View>

          {/* Focused Weapon Evolution Choices */}
          <SpotlightTarget id="lab:evo-choices" style={st.list}>
            {unevolved.map(wid => {
              const w = LAB_WEAPON_MAP.get(wid);
              if (!w) return null;
              const rarity = LAB_RARITY_MAP[w.rarity];
              const canEvolve = isFree || run.coins >= LAB_EVOLVE_SHOP_COST;
              const lines = getLabWeaponStatLines(wid, true);
              return (
                <TactilePressable
                  key={wid}
                  testID={`lab-evolve-${wid}`}
                  onPress={() => onEvolveWeapon(wid)}
                  disabled={!canEvolve}
                  style={[
                    st.card,
                    PAPER_SHADOW.sm,
                    { backgroundColor: rarity.cardBg, borderColor: rarity.border },
                    !canEvolve && st.cardDim,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Evolve ${w.name} into ${w.evoName}`}
                >
                  <View style={[st.iconBox, { backgroundColor: rarity.iconBg, borderColor: rarity.border }]}>
                    <WeaponArtIcon
                      weaponId={LAB_VOICE_MAP[w.id] ?? w.id}
                      fallbackIcon={w.icon}
                      size={28}
                      color={w.accent}
                    />
                  </View>
                  <View style={st.cardBody}>
                    <View style={st.nameRow}>
                      <Text style={st.oldName} numberOfLines={1}>{w.name}</Text>
                      <Text style={st.arrow}>→</Text>
                      <Text style={st.evoName} numberOfLines={1}>{w.evoName}</Text>
                    </View>
                    <View style={st.statList}>
                      {lines.map((line, i) => (
                        <Text
                          key={i}
                          style={[st.statLine, { color: statToneColor(line.tone) }]}
                          numberOfLines={1}
                        >
                          {line.text}
                        </Text>
                      ))}
                    </View>
                  </View>
                  <View style={[st.ctaPill, isFree ? st.ctaFree : canEvolve ? st.ctaPaid : st.ctaNoCoins]}>
                    <Text style={[st.ctaText, !isFree && !canEvolve && st.ctaTextNoCoins]}>
                      {isFree ? 'FREE' : `${LAB_EVOLVE_SHOP_COST}¢`}
                    </Text>
                  </View>
                </TactilePressable>
              );
            })}
          </SpotlightTarget>

          {/* Footer Action */}
          <TactilePressable
            testID="lab-evo-dismiss"
            onPress={onDismiss}
            style={st.skipBtn}
            accessibilityRole="button"
            accessibilityLabel={isFree ? 'Save free evolution for later and open shop' : 'Back to shop'}
          >
            <Text style={st.skipBtnText}>
              {isFree ? 'Save for Later (Open Shop)' : 'Back to Shop'}
            </Text>
          </TactilePressable>
        </View>
      </ScrollView>
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 16,
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  panel: {
    position: 'relative',
    backgroundColor: '#FFFDF7',
    borderRadius: 20,
    borderWidth: 2,
    borderBottomWidth: 4,
    borderColor: '#7C3AED',
    padding: 16,
    gap: 14,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  avatarWrap: {
    width: 60,
    height: 60,
    borderRadius: 15,
    backgroundColor: '#F5F3FF',
    borderWidth: 2,
    borderColor: '#C4B5FD',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerCol: { flex: 1, minWidth: 0, gap: 3 },
  badgeRow: { flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
  },
  pillFree: { backgroundColor: '#7C3AED' },
  pillPaid: { backgroundColor: '#0F766E' },
  pillText: { fontFamily: MONO_FONT, fontSize: 10, fontWeight: '900', color: '#FFFDF7', letterSpacing: 0.4 },
  coinPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: '#FEF9C3',
    borderRadius: 999,
    borderWidth: 1.2,
    borderColor: '#CA8A04',
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  coinText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: '900', color: '#713F12' },
  title: { fontFamily: DISPLAY_FONT, fontSize: 20, fontWeight: '900', color: INK, letterSpacing: 0.4 },
  sub: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '600', color: PAPER.inkMuted },
  list: { gap: 9 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 2,
    borderBottomWidth: 3.5,
    padding: 10,
  },
  cardDim: { opacity: 0.55 },
  iconBox: {
    width: 46,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
  },
  cardBody: { flex: 1, minWidth: 0, gap: 3 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' },
  oldName: { fontFamily: BODY_FONT, fontSize: 11.5, fontWeight: '700', color: PAPER.inkMuted },
  arrow: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#7C3AED' },
  evoName: { fontFamily: DISPLAY_FONT, fontSize: 14, fontWeight: '900', color: '#4C1D95', flexShrink: 1 },
  statList: { gap: 1.5 },
  statLine: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800' },
  ctaPill: {
    borderRadius: 9,
    borderWidth: 1.5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    flexShrink: 0,
  },
  ctaFree: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  ctaPaid: { backgroundColor: '#FEF08A', borderColor: '#CA8A04' },
  ctaNoCoins: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  ctaText: { fontFamily: MONO_FONT, fontSize: 11.5, fontWeight: '900', color: '#FFFDF7' },
  ctaTextNoCoins: { color: '#991B1B' },
  skipBtn: {
    backgroundColor: PAPER.cream,
    borderRadius: 12,
    borderWidth: 1.5,
    borderBottomWidth: 3,
    borderColor: PAPER.kraftRim,
    paddingVertical: 10,
    alignItems: 'center',
  },
  skipBtnText: { fontFamily: BODY_FONT, fontSize: 12.5, fontWeight: '800', color: INK },
});

export default LabEvoModal;
