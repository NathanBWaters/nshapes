/**
 * /dev/living-items: the living items, each on a hero. Tap one to set it off.
 * `?slot=hat|eyewear|neck|outfit|cape|prop` shows the whole wardrobe of one slot instead, `?only=a,b` just those items, `?hero=` on one hero, `?dye=1` in their second colour (2, 3: the next),
 * `?cast=1` each item on every hero, `?still=1` small and unmoving, `?kick=1` sets them all off at once, `?thumbs=1` the store pictures, `?coats=1` every hero in every coat.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { CHARACTERS_BY_ID, SkeletalRigRenderer, type RigCharacterId, type RigReactionEvent } from '@/rig';
import { coatsFor } from '@/heroes/coats';
import { COSMETICS, LIVING_ITEMS } from '@/rig/cosmetics';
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
  const q = useLocalSearchParams<{ kick?: string; thumbs?: string; hero?: string; size?: string; only?: string; coats?: string; slot?: string; dye?: string; cast?: string; still?: string }>();
  const [kick, setKick] = useState(false);
  useEffect(() => { if (q.kick) { const id = setTimeout(() => setKick(true), 600); return () => clearTimeout(id); } }, [q.kick]);
  const only = q.only?.split(','), size = Number(q.size ?? (q.still ? 130 : 150));
  const items = only ? COSMETICS.filter((i) => only.includes(i.id)) : q.slot ? COSMETICS.filter((i) => i.slot === q.slot && !i.living) : LIVING_ITEMS;
  const heroFor = (i: number) => (q.hero as RigCharacterId) ?? CAST[i % CAST.length], colors = (item: CosmeticItemDef) => (q.dye ? item.swatches?.[Number(q.dye)]?.colors : undefined);
  return (
    <ScrollView style={st.page} contentContainerStyle={st.grid} testID="living-items">
      {q.coats && CAST.flatMap((id) => [null, ...coatsFor(id)].map((c) => <View key={`${id}-${c?.id}`} style={st.card}><SkeletalRigRenderer character={CHARACTERS_BY_ID[id]} coat={c?.id} size={Number(q.size ?? 110)} animate={false} paperRim /><Text style={st.name}>{c?.name ?? 'Natural'}</Text></View>))}
      {!q.coats && items.flatMap((item, i) => {
        if (q.thumbs) return [<View key={item.id} style={st.card}><CosmeticThumb item={item} colors={colors(item)} size={110} /><Text style={st.name}>{item.name}</Text></View>];
        if (!q.still && !q.cast) return [<Model key={item.id} item={item} hero={heroFor(i)} size={size} kick={kick} />];
        return (q.cast ? CAST : [heroFor(i)]).map((hero) => (
          <View key={item.id + hero} style={[st.tight, { paddingTop: size * 0.24 }]}>
            <SkeletalRigRenderer character={CHARACTERS_BY_ID[hero]} equipped={{ [item.slot]: item }} colorOverrides={{ [item.slot]: colors(item) }} size={size} animate={false} paperRim />
          </View>
        ));
      })}
    </ScrollView>
  );
}

const st = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#F2E8D5' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', padding: 8 },
  card: { alignItems: 'center', padding: 8 },
  tight: { paddingHorizontal: 2 },
  name: { fontFamily: DISPLAY_FONT, fontSize: 14, color: '#342119', marginTop: 6 },
  line: { fontFamily: BODY_FONT, fontSize: 11, color: '#6A5444', textAlign: 'center', minHeight: 28 },
});
