/** /dev/living-items: every living item on a hero. Tap one to set it off. `?kick=1` sets them all off at once; `?thumbs=1` shows the store pictures; `?only=a,b` shows just those; `?coats=1` shows every hero in every coat. */
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { CHARACTERS_BY_ID, SkeletalRigRenderer, type RigCharacterId, type RigReactionEvent } from '@/rig';
import { coatsFor } from '@/heroes/coats';
import { LIVING_ITEMS } from '@/rig/cosmetics';
import type { CosmeticItemDef } from '@/rig/types';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';

const CAST = Object.keys(CHARACTERS_BY_ID) as RigCharacterId[];

const Model: React.FC<{ item: CosmeticItemDef; hero: RigCharacterId; size: number; kick: boolean }> = ({ item, hero, size, kick }) => {
  const [reaction, setReaction] = useState<RigReactionEvent | null>(null);
  const go = () => setReaction((r) => ({ type: 'joy', id: (r?.id ?? 0) + 1 }));
  useEffect(() => { if (kick) go(); }, [kick]);
  return (
    <Pressable onPress={go} style={[st.card, { width: size + 16 }]} testID={`living-${item.id}`}>
      <View style={{ height: size * 0.26 }} />
      <SkeletalRigRenderer character={CHARACTERS_BY_ID[hero]} equipped={{ [item.slot]: item }} size={size} reaction={reaction} paperRim showShadow animate />
      <Text style={st.name}>{item.name}</Text>
      <Text style={st.line}>{item.tagline}</Text>
    </Pressable>
  );
};

export default function LivingItemsPage() {
  const q = useLocalSearchParams<{ kick?: string; thumbs?: string; hero?: string; size?: string; only?: string; coats?: string }>();
  const [kick, setKick] = useState(false);
  useEffect(() => { if (q.kick) { const id = setTimeout(() => setKick(true), 600); return () => clearTimeout(id); } }, [q.kick]);
  return (
    <ScrollView style={st.page} contentContainerStyle={st.grid} testID="living-items">
      {q.coats && CAST.flatMap((id) => [null, ...coatsFor(id)].map((c) => <View key={`${id}-${c?.id}`} style={st.card}><SkeletalRigRenderer character={CHARACTERS_BY_ID[id]} coat={c?.id} size={Number(q.size ?? 110)} animate={false} paperRim /><Text style={st.name}>{c?.name ?? 'Natural'}</Text></View>))}
      {!q.coats && LIVING_ITEMS.filter((i) => !q.only || q.only.split(',').includes(i.id)).map((item, i) => q.thumbs
        ? <View key={item.id} style={st.card}><CosmeticThumb item={item} size={110} /><Text style={st.name}>{item.name}</Text></View>
        : <Model key={item.id} item={item} hero={(q.hero as RigCharacterId) ?? CAST[i % CAST.length]} size={Number(q.size ?? 150)} kick={kick} />)}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F2E8D5' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', padding: 8 },
  card: { alignItems: 'center', padding: 8 },
  name: { fontFamily: DISPLAY_FONT, fontSize: 14, color: '#342119', marginTop: 6 },
  line: { fontFamily: BODY_FONT, fontSize: 11, color: '#6A5444', textAlign: 'center', minHeight: 28 },
});
