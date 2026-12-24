/** Every look of Summit Peak, worn by the hero who wins it. `?hero=panda` shows one hero, bigger. */
import React from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FighterAvatar } from '@/components/fighters';
import { labDifficulty } from '@/lab/difficulty';
import { dressedIn, LookPiece } from '@/lab/LabLookPieces';
import { LAB_LOOKS } from '@/lab/looks';
import { resolveRigCharacterId } from '@/rig';

export default function LooksPage() {
  const { hero } = useLocalSearchParams<{ hero?: string }>();
  const only = hero ? resolveRigCharacterId(hero) : null;
  const looks = LAB_LOOKS.filter(l => !only || resolveRigCharacterId(l.hero) === only);
  const size = only ? 260 : 170;
  return (
    <ScrollView contentContainerStyle={s.page} testID="dev-looks">
      {looks.map(look => (
        <View key={look.id} style={[s.card, { width: size + 40 }]}>
          <FighterAvatar character={look.hero} size={size} mood="idle" lightweight paperCutout loadoutOverride={dressedIn(look, {})} />
          <Text style={s.name}>{look.name}</Text>
          <Text style={s.who}>{look.hero} · {labDifficulty(look.difficulty).name}</Text>
          <View style={s.row}>{look.pieces.map(p => <LookPiece key={p} piece={p} hero={look.hero} size={40} />)}</View>
        </View>
      ))}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  page: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16, paddingTop: 40, justifyContent: 'center', backgroundColor: '#EFE3CB' },
  card: { alignItems: 'center', gap: 3, padding: 10, paddingTop: 34, borderRadius: 18, backgroundColor: '#FFF8E7' },
  name: { fontSize: 17, fontWeight: '900', color: '#3A2A18' },
  who: { fontSize: 12, fontWeight: '700', color: '#6B5744' },
  row: { flexDirection: 'row', gap: 4 },
});
