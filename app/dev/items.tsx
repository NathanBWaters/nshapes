/**
 * Every weapon, evolution, fuse, item and craft with the page behind its "?". `?ref=relic:hot-spot` opens one (weapons
 * also `weapon:snowball:B`), `?only=weapon|relic|craft|dare|union` lists one kind, `?none=true` those without a demo.
 */
import React, { useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { LAB_CRIMSON_DARES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS, LAB_WEAPON_UNIONS } from '@/lab/catalog';
import { cardTabs, LabCardTab } from '@/lab/LabCardTab';
import { LabItemCard, labItemInfo, labUnionItemInfo } from '@/lab/LabItemCard';
import { sceneRefOf, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import scenes from '@/lab/itemScenes.json';
import { composeAnyWeaponUnion } from '@/lab/unions';

const all = (): ExplainedItem[] => [
  ...LAB_WEAPONS.flatMap((w): ExplainedItem[] => [{ item: labItemInfo('weapon', w.id)! }, { item: labItemInfo('weapon', w.id, true, 'A')!, branch: 'A' }, { item: labItemInfo('weapon', w.id, true, 'B')!, branch: 'B' }]),
  ...LAB_RELICS.map(r => ({ item: labItemInfo('relic', r.id)! })),
  ...LAB_SHOP_CRAFTS.map(c => ({ item: labItemInfo('craft', c.id)! })),
  ...LAB_CRIMSON_DARES.map(d => ({ item: labItemInfo('dare', d.id)! })),
  ...LAB_WEAPON_UNIONS.flatMap(u => { const made = composeAnyWeaponUnion(u.parentA, u.parentB); return made ? [{ item: labUnionItemInfo(made), parts: [u.parentA, u.parentB] }] : []; }),
];

export default function ItemsPage() {
  const { ref, only, none } = useLocalSearchParams<{ ref?: string; only?: string; none?: string }>();
  const { explain, page } = useItemExplain();
  const items = useMemo(all, []);
  useEffect(() => {
    const one = ref ? items.find(i => sceneRefOf(i) === ref) : undefined;
    if (one) explain(one);
  }, [ref, items, explain]);
  const shown = items.filter(i => (!only || i.item.kind === only) && (none !== 'true' || !(sceneRefOf(i) in scenes)));
  return (
    <>
      <ScrollView contentContainerStyle={s.page} testID="dev-items">
        <Text style={s.head}>{shown.length} items</Text>
        {shown.map(i => (
          <View key={sceneRefOf(i)} style={[cardTabs.row, s.one]}>
            <View style={cardTabs.card}><LabItemCard item={i.item} layout="row" density="compact" evolved={Boolean(i.branch)} /></View>
            <View style={cardTabs.column}><LabCardTab testID={`dev-why-${sceneRefOf(i)}`} icon="why" word="Info" tone="why" onPress={() => explain(i)} accessibilityLabel={`How ${i.item.name} works`} /></View>
          </View>
        ))}
      </ScrollView>
      {page}
    </>
  );
}

const s = StyleSheet.create({
  page: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16, paddingTop: 40, justifyContent: 'center', backgroundColor: '#EFE3CB' },
  head: { width: '100%', fontSize: 17, fontWeight: '900', color: '#3A2A18' },
  one: { width: 350 },
});
