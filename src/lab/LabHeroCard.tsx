/** Everything about one hero, on a card over the dimmed screen: what they do, and the two weapons they start with. */
import React, { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import type { CharacterName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive } from './catalog';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { cardTabs, LabCardTab } from './LabCardTab';
import { LabItemCard, labItemInfo } from './LabItemCard';
import { explainHero, useItemExplain } from './LabItemExplain';

export const LabHeroCard: React.FC<{ fighter: CharacterName; visible: boolean; onClose: () => void }> = ({ fighter, visible, onClose }) => {
  const textScale = useTextScale();
  const insets = usePWASafeAreaInsets();
  const modal = useModalMotion(visible);
  const { explain, isOpen: explainOpen, forget: forgetExplain, page: explainPage } = useItemExplain({
    topInset: insets.top,
    bottomInset: insets.bottom,
  });

  useEffect(() => {
    if (!visible) forgetExplain();
  }, [visible, forgetExplain]);
  useAndroidBackHandler(() => { onClose(); return true; }, visible && !explainOpen);

  if (!modal.rendered) return null;
  const hero = getLabFighterPassive(fighter);
  const weapons = hero.starterWeapons.map(id => labItemInfo('weapon', id)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={() => { if (!explainOpen) onClose(); }} accessibilityLabel={`About ${fighter}`}>
      <View style={[s.over, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={() => { if (!explainOpen && !modal.closing) onClose(); }} accessibilityLabel="Close" />
        <Animated.View testID="lab-hero-card" style={[s.card, PAPER_SHADOW.lg, modal.panelStyle]}>
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>
          <ScrollView style={s.scroll} contentContainerStyle={s.content} bounces={false} showsVerticalScrollIndicator={false}>
            <View style={s.headRow}>
              <Text style={[s.name, { fontSize: scaleText(21, textScale) }]}>{fighter}</Text>
              <TactilePressable
                testID="lab-hero-passive-why"
                translateY={BTN_PRESS.smallTranslateY}
                hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
                style={s.whyPill}
                onPress={() => explain(explainHero(fighter))}
                accessibilityRole="button"
                accessibilityLabel={`How ${fighter} works`}
              >
                <Text style={[s.whyPillText, { fontSize: scaleText(12.5, textScale) }]}>? Info</Text>
              </TactilePressable>
            </View>
            <LabBullets bullets={labHeroBullets(fighter)} size={15.5} testID="lab-hero-bullets" />
            <Text style={[s.lead, { fontSize: scaleText(14.5, textScale) }]}>Starts with. They work by themselves!</Text>
            {weapons.map(w => (
              <View key={w.id} style={cardTabs.row}>
                <View style={cardTabs.card}>
                  <LabItemCard item={w} layout="row" density="snug" testID={`lab-starter-weapon-${w.id}`} />
                </View>
                <View style={[cardTabs.column, cardTabs.slim]}>
                  <LabCardTab
                    testID={`lab-hero-starter-why-${w.id}`}
                    icon="why"
                    word="Info"
                    tone="why"
                    small
                    onPress={() => explain({ item: w })}
                    accessibilityLabel={`How ${w.name} works`}
                  />
                </View>
              </View>
            ))}
          </ScrollView>
          <StitchedButton testID="lab-hero-card-close" variant="gold" size="md" fullWidth label="Got it!" onPress={() => { if (!explainOpen && !modal.closing) onClose(); }} />
        </Animated.View>
      </View>
      {explainPage}
    </MotionModal>
  );
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  dark: { backgroundColor: 'rgba(24, 17, 10, 0.74)' },
  card: { width: '100%', maxWidth: 420, maxHeight: '100%', padding: 14, gap: 12, borderRadius: 22, backgroundColor: PAPER.cream, borderWidth: 2, borderBottomWidth: 5, borderColor: '#B98B58' },
  texture: { ...StyleSheet.absoluteFillObject, borderRadius: 20, overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 10 },
  headRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', flexShrink: 1 },
  whyPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 11, backgroundColor: '#CFE6EE', borderWidth: 1.5, borderBottomWidth: 3, borderColor: '#5F98AC' },
  whyPillText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#14485A' },
  lead: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
});
