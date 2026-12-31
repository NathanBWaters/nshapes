/** Everything about one hero, on a card over the dimmed screen: what they do, and the two weapons they start with. */
import React from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { MotionModal } from '@/components/MotionModal';
import { useModalMotion } from '@/components/ScreenTransition';
import { PaperTextureLayer, StitchedButton } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { useAndroidBackHandler } from '@/hooks/useAndroidBackHandler';
import { usePWASafeAreaInsets } from '@/hooks/usePWASafeAreaInsets';
import type { CharacterName } from '@/types';
import { PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabFighterPassive } from './catalog';
import { labHeroBullets } from './itemBullets';
import { LabBullets } from './LabBullets';
import { LabItemCard, labItemInfo } from './LabItemCard';

export const LabHeroCard: React.FC<{ fighter: CharacterName; visible: boolean; onClose: () => void }> = ({ fighter, visible, onClose }) => {
  const textScale = useTextScale();
  const insets = usePWASafeAreaInsets();
  const modal = useModalMotion(visible);
  useAndroidBackHandler(() => { onClose(); return true; }, visible);
  if (!modal.rendered) return null;
  const hero = getLabFighterPassive(fighter);
  const weapons = hero.starterWeapons.map(id => labItemInfo('weapon', id)).filter((w): w is NonNullable<typeof w> => Boolean(w));
  return (
    <MotionModal visible={modal.rendered} interactive={!modal.closing} onRequestClose={onClose} accessibilityLabel={`About ${fighter}`}>
      <View style={[s.over, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }]} pointerEvents={modal.closing ? 'none' : 'auto'}>
        <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, s.dark, modal.backdropStyle]} />
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <Animated.View testID="lab-hero-card" style={[s.card, PAPER_SHADOW.lg, modal.panelStyle]}>
          <View pointerEvents="none" style={s.texture}><PaperTextureLayer tone="cream" opacity={0.45} /></View>
          <ScrollView style={s.scroll} contentContainerStyle={s.content} bounces={false} showsVerticalScrollIndicator={false}>
            <Text style={[s.name, { fontSize: scaleText(21, textScale) }]}>{fighter}</Text>
            <LabBullets bullets={labHeroBullets(fighter)} size={15.5} testID="lab-hero-bullets" />
            <Text style={[s.lead, { fontSize: scaleText(14.5, textScale) }]}>Starts with. They work by themselves!</Text>
            {weapons.map(w => <LabItemCard key={w.id} item={w} layout="row" density="snug" testID={`lab-starter-weapon-${w.id}`} />)}
          </ScrollView>
          <StitchedButton testID="lab-hero-card-close" variant="gold" size="md" fullWidth label="Got it!" onPress={onClose} />
        </Animated.View>
      </View>
    </MotionModal>
  );
};

const s = StyleSheet.create({
  over: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  dark: { backgroundColor: 'rgba(24, 17, 10, 0.74)' },
  card: { width: '100%', maxWidth: 400, maxHeight: '100%', padding: 14, gap: 12, borderRadius: 22, backgroundColor: PAPER.cream, borderWidth: 2, borderBottomWidth: 5, borderColor: '#B98B58' },
  texture: { ...StyleSheet.absoluteFillObject, borderRadius: 20, overflow: 'hidden' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  content: { gap: 10 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  lead: { fontFamily: BODY_FONT, fontWeight: '800', color: '#6B5744' },
});
