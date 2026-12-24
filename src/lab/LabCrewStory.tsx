/** Who was who: each climber with their title and the one thing they did most of (`crewStory.ts`), and the camera. */
import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { StitchedButton } from '@/components/papercraft';
import { INK } from '@/adventure/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { CrewStory } from './crewStory';

export const LabCrewStory: React.FC<{ stories: readonly CrewStory[]; won: boolean; onPhoto: () => void }> = ({ stories, won, onPhoto }) => {
  const textScale = useTextScale();
  const team = stories.length > 1;
  return (
    <View style={s.box} testID="lab-crew-story">
      {team && <Text style={[s.heading, { fontSize: scaleText(19, textScale) }]}>Who did what</Text>}
      {stories.map(m => (
        <View key={m.id} style={s.member} testID={`lab-crew-${m.titleId}`} accessible accessibilityLabel={`${m.name}: ${m.title}. ${m.line}`}>
          <View style={s.face}><FighterAvatar character={m.hero} size={62} mood={won ? 'victory' : 'idle'} loadoutOverride={m.wardrobe} lightweight /></View>
          <View style={s.words}>
            {team && (
              <View style={s.nameRow}>
                <View style={[s.dot, { backgroundColor: m.color }]} />
                <Text style={[s.name, { fontSize: scaleText(13.5, textScale) }]} numberOfLines={1}>{m.isLocal ? `${m.name} (you)` : m.name}</Text>
              </View>
            )}
            <Text style={[s.title, { fontSize: scaleText(20, textScale) }]} numberOfLines={1}>{m.title}</Text>
            <Text style={[s.line, { fontSize: scaleText(14, textScale) }]}>{m.line}</Text>
          </View>
          <View style={[s.badge, { backgroundColor: `${m.accent}22` }]}><Icon name={m.icon} size={26} color={m.accent} noShadow /></View>
        </View>
      ))}
      <StitchedButton testID="lab-take-photo" variant="teal" size="lg" fullWidth label={team ? 'Take a team photo' : 'Take a photo'} onPress={onPhoto} />
    </View>
  );
};

const s = StyleSheet.create({
  box: { gap: 10, padding: 13, borderRadius: 20, backgroundColor: '#FFF8E7' },
  heading: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  member: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  face: { width: 62, height: 62, alignItems: 'center', justifyContent: 'center' },
  words: { flex: 1, minWidth: 0, gap: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  name: { flexShrink: 1, fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: '#5C4A3A' },
  badge: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
});
