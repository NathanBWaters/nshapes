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
import { cardTabs, LabCardTab } from './LabCardTab';
import { useItemExplain } from './LabItemExplain';
import { LabItemArt, LabItemCard, labItemInfo } from './LabItemCard';
import { LabPlace, LabSign } from './LabPlace';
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
const Rises: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reduced = useReducedMotion();
  const at = useSharedValue(IS_TEST || reduced ? 1 : 0);
  useEffect(() => {
    if (IS_TEST || reduced) return;
    at.value = withTiming(1, { duration: MS.quick, easing: EASE.enter });
    return () => cancelAnimation(at);
  }, [at, reduced]);
  const style = useAnimatedStyle(() => ({ opacity: at.value, transform: [{ translateY: (1 - at.value) * 14 }] }));
  return <Animated.View style={[st.cards, style]}>{children}</Animated.View>;
};

export const LabEvoModal: React.FC<LabEvoModalProps> = ({ run, onPickBranch, onDismiss, topInset = 0, bottomInset = 0 }) => {
  const { width: winW, height: winH } = useWindowDimensions();
  const textScale = useTextScale();
  const short = winH - topInset - bottomInset < 700;
  const weapons = useMemo(() => [...new Set(run.weapons)].filter(id => !run.evolvedWeapons.includes(id)), [run.weapons, run.evolvedWeapons]);
  const [picked, setPicked] = useState<string | null>(null);
  const weapon = picked && weapons.includes(picked) ? picked : weapons[0];
  const { explain, page: explainPage } = useItemExplain({ topInset, bottomInset });
  const plain = weapon ? labItemInfo('weapon', weapon, false) : null;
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

      <ScrollView style={st.root} bounces={false} contentContainerStyle={[st.content, short && st.contentShort]} showsVerticalScrollIndicator={false}>
        <SpotlightTarget id="lab:evo-choices" style={st.choices}>
          {weapons.length > 1 && (
            <View style={st.belt} accessibilityRole="tablist">
              {weapons.map(id => {
                const item = labItemInfo('weapon', id, false);
                if (!item) return null;
                const on = id === weapon;
                return (
                  <TactilePressable key={id} testID={`lab-evo-weapon-${id}`} translateY={BTN_PRESS.smallTranslateY} onPress={() => { sfx('click'); setPicked(id); }}
                    style={[st.picture, on && st.pictureOn]} accessibilityRole="tab" accessibilityState={{ selected: on }} accessibilityLabel={item.name}>
                    <LabItemArt item={item} size={picture} />
                  </TactilePressable>
                );
              })}
            </View>
          )}
          {plain && weapon && (
            <>
              <Text style={[st.name, { fontSize: scaleText(short ? 16 : 18, textScale) }]}>{plain.name} becomes…</Text>
              <Rises key={weapon}>
                {(['A', 'B'] as const).map(branch => {
                  const item = labItemInfo('weapon', weapon, true, branch);
                  return item ? (
                    <View key={branch} style={cardTabs.row}>
                      <View style={cardTabs.card}>
                        <LabItemCard testID={`lab-evolve-${weapon}${branch === 'B' ? '-B' : ''}`} item={item} layout="row" density={short ? 'snug' : 'roomy'} evolved
                          onPress={() => onPickBranch(weapon, branch)} accessibilityLabel={`Make ${plain.name} into ${item.name}, for free`} />
                      </View>
                      <View style={cardTabs.column}>
                        <LabCardTab testID={`lab-evo-why-${branch}`} icon="why" word="Info" tone="why" small={short} onPress={() => explain({ item, branch })} accessibilityLabel={`How ${item.name} works`} />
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
  choices: { gap: 14 },
  belt: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 },
  picture: { padding: 3, borderRadius: 15, backgroundColor: PAPER.creamDeep },
  pictureOn: { backgroundColor: '#FFC93C' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  cards: { gap: 14 },
  later: { maxWidth: 420 },
});
