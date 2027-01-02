/**
 * A free Evolution (`run.freeEvoTokens`): earned from the Elites of floors 3 and 5, in Endless, and with Master's Anvil.
 *
 * Your weapons are a row of pictures; the one you tap shows the two things it can become. One question at a time, and
 * all of it fits on the smallest phone. Every copy of a weapon evolves together.
 */
import React, { useEffect, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { StitchedButton } from '@/components/papercraft';
import { ModeDock } from '@/components/ModeChrome';
import { INK, TactilePressable } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { SpotlightTarget } from '@/spotlight';
import { sfx } from '@/audio';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabWeaponLevel, PURE_OPTICS_BLOCKED_WEAPONS } from './engine';
import { cardTabs, LabCardTab } from './LabCardTab';
import { useItemExplain } from './LabItemExplain';
import { LabItemArt, LabItemCard, labItemInfo } from './LabItemCard';
import { LabPlace, LabSign } from './LabPlace';
import { useFitDensity } from './useFitDensity';
import { isWeaponBlastPartlyPausedByPureOptics } from './weaponUpgrades';
import type { LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

export interface LabEvoModalProps {
  run: LabRunState;
  onPickBranch: (weaponId: string, branch: 'A' | 'B') => void;
  onDismiss: () => void;
  topInset?: number;
  bottomInset?: number;
}

/** The two cards of the weapon you tapped come up into place. */
const Rises: React.FC<{ tight?: boolean; children: React.ReactNode }> = ({ tight = false, children }) => {
  const reduced = useReducedMotion();
  const at = useSharedValue(IS_TEST || reduced ? 1 : 0);
  useEffect(() => {
    if (IS_TEST || reduced) return;
    at.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
    return () => cancelAnimation(at);
  }, [at, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: at.value, transform: [{ translateY: (1 - at.value) * 14 }] }));
  return <Animated.View style={[st.cards, tight && st.cardsTight, style]}>{children}</Animated.View>;
};

export const LabEvoModal: React.FC<LabEvoModalProps> = ({ run, onPickBranch, onDismiss, topInset = 0, bottomInset = 0 }) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const roomH = winH - topInset - bottomInset;
  const short = roomH < 700;
  const { density, fit } = useFitDensity(roomH < 600 ? 'tight' : short ? 'snug' : 'roomy', `${winW}x${roomH}`);
  const tight = density === 'tight';
  const opticsOn = run.relics.includes('pure-optics-rig');
  // A weapon Pure Optics Rig has paused never takes a free Evolution: it would do nothing.
  const weapons = useMemo(
    () => [...new Set(run.weapons)].filter(id => !run.evolvedWeapons.includes(id) && !(opticsOn && PURE_OPTICS_BLOCKED_WEAPONS.has(id))),
    [run.weapons, run.evolvedWeapons, opticsOn]
  );
  const [picked, setPicked] = useState<string | null>(null);
  const weapon = picked && weapons.includes(picked) ? picked : weapons[0];
  const { explain, page: explainPage } = useItemExplain({ topInset, bottomInset });
  const weaponLv = weapon ? getLabWeaponLevel(run, weapon) : 1;
  const plain = weapon ? labItemInfo('weapon', weapon, false, 'A', weaponLv) : null;
  // Six in a row on every phone.
  const picture = Math.min(short ? 46 : 58, Math.floor((Math.min(winW, 560) - 24 - 5 * 8) / 6) - 6);

  return (
    <View style={st.root} testID="lab-evo-window">
      <LabPlace place="cave" topInset={topInset} onBack={onDismiss} backLabel="Back to the Shop" backTestID="lab-evo-back" floor={run.floor}>
        <View style={st.head}>
          {winH >= 620 && <FighterAvatar character={run.fighter} size={short ? 60 : 92} mood="victory" lightweight paperCutout showStandeeBase />}
          <LabSign text="Make a weapon better!" size={winW < 360 ? 18 : 21} />
        </View>
      </LabPlace>

      <ScrollView style={st.root} {...fit} bounces={false} contentContainerStyle={[st.content, short && st.contentShort, tight && st.contentTight]} showsVerticalScrollIndicator={false}>
        <SpotlightTarget id="lab:evo-choices" style={[st.choices, tight && st.choicesTight]}>
          {weapons.length > 1 && (
            <View style={st.belt} accessibilityRole="tablist">
              {weapons.map(id => {
                const lv = getLabWeaponLevel(run, id);
                const item = labItemInfo('weapon', id, false, 'A', lv);
                if (!item) return null;
                const on = id === weapon;
                return (
                  <TactilePressable key={id} testID={`lab-evo-weapon-${id}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setPicked(id); }}
                    style={[st.picture, on && st.pictureOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={`${item.name}, level ${lv}`}>
                    <LabItemArt item={item} size={picture} />
                    {lv > 1 && (
                      <View style={[st.tabLv, lv >= 5 && st.tabLvMax]}>
                        <Text style={[st.tabLvText, { fontSize: scaleText(10, textScale) }]}>L{lv}</Text>
                      </View>
                    )}
                  </TactilePressable>
                );
              })}
            </View>
          )}
          {plain && weapon && (
            <>
              <View style={st.nameWrap}>
                <Text style={[st.name, { fontSize: scaleText(short ? 16 : 18, textScale) }]}>
                  {weaponLv > 1 ? `Lv ${weaponLv} ${plain.name} becomes…` : `${plain.name} becomes…`}
                </Text>
                {weaponLv > 1 && (
                  <View style={st.keepsPill} testID="lab-evo-keeps-level">
                    <Text style={[st.keepsText, { fontSize: scaleText(11.5, textScale) }]}>Keeps Lv {weaponLv}!</Text>
                  </View>
                )}
                <TactilePressable
                  testID="lab-evo-why-base"
                  translateY={BTN_PRESS.smallTranslateY}
                  hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                  style={st.baseWhy}
                  onPress={() => explain({ item: plain, level: weaponLv })}
                  accessibilityRole="button"
                  accessibilityLabel={`How ${plain.name} works`}
                >
                  <Text style={[st.baseWhyText, { fontSize: scaleText(12.5, textScale) }]}>? Info</Text>
                </TactilePressable>
              </View>
              <Rises key={weapon} tight={tight}>
                {(['A', 'B'] as const).map(branch => {
                  const item = labItemInfo('weapon', weapon, true, branch, weaponLv);
                  const blastPaused = opticsOn && isWeaponBlastPartlyPausedByPureOptics(weapon, branch);
                  return item ? (
                    <View key={branch} style={cardTabs.row}>
                      <View style={cardTabs.card}>
                        <LabItemCard
                          testID={`lab-evolve-${weapon}${branch === 'B' ? '-B' : ''}`}
                          item={item}
                          layout="row"
                          density={density}
                          evolved
                          level={weaponLv}
                          footer={blastPaused ? (
                            <View testID={`lab-evolve-partial-paused-${weapon}-${branch}`} style={st.pausedPill}>
                              <Text style={[st.pausedPillText, { fontSize: scaleText(11.5, textScale) }]}>Blast paused · Pure Optics Rig</Text>
                            </View>
                          ) : undefined}
                          onPress={() => onPickBranch(weapon, branch)}
                          accessibilityLabel={`Make ${plain.name} into ${item.name} at level ${weaponLv}, for free${blastPaused ? '. Its Blast is paused by Pure Optics Rig' : ''}`}
                        />
                      </View>
                      <View style={[cardTabs.column, short && cardTabs.slim]}>
                        <LabCardTab
                          testID={`lab-evo-why-${branch}`}
                          icon="why"
                          word="Info"
                          tone="why"
                          small={short}
                          onPress={() => explain({ item, branch, level: weaponLv })}
                          accessibilityLabel={`How ${item.name} works`}
                        />
                      </View>
                    </View>
                  ) : null;
                })}
              </Rises>
            </>
          )}
        </SpotlightTarget>
      </ScrollView>

      <ModeDock bottomInset={bottomInset} centered>
        <StitchedButton testID="lab-evo-dismiss" variant="cream" size="md" fullWidth style={st.later} onPress={onDismiss} label="Save it for later" />
      </ModeDock>
      {explainPage}
    </View>
  );
};

const st = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  head: { alignItems: 'center', gap: 6, paddingBottom: 8 },
  content: { flexGrow: 1, padding: 12, paddingTop: 24, maxWidth: 560, width: '100%', alignSelf: 'center' },
  contentShort: { paddingTop: 12, paddingBottom: 8 },
  contentTight: { paddingTop: 8, paddingBottom: 6 },
  choices: { gap: 14 },
  choicesTight: { gap: 8 },
  belt: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  picture: { position: 'relative', padding: 3, borderRadius: 15, backgroundColor: PAPER.creamDeep },
  pictureOn: { backgroundColor: '#FFC93C' },
  tabLv: { position: 'absolute', right: -3, bottom: -3, paddingHorizontal: 5, paddingVertical: 1, borderRadius: 8, backgroundColor: '#15803D', borderWidth: 1.25, borderColor: '#FFFDF7' },
  tabLvMax: { backgroundColor: '#B45309' },
  tabLvText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  nameWrap: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 8 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  keepsPill: { paddingHorizontal: 9, paddingVertical: 2.5, borderRadius: 999, backgroundColor: '#15803D', borderWidth: 1.25, borderColor: '#14532D' },
  keepsText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7' },
  baseWhy: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 11, backgroundColor: '#CFE6EE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#5F98AC' },
  baseWhyText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
  cards: { gap: 14 },
  cardsTight: { gap: 8 },
  pausedPill: { alignSelf: 'flex-start', marginTop: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, backgroundColor: '#F3ECE0', borderWidth: 1, borderColor: '#C9B390' },
  pausedPillText: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  later: { maxWidth: 420 },
});
