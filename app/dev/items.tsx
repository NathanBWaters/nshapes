/**
 * Visual-QA Workbench for EVERY Summit Peak item, evolution, relic (including promoted union relics), craft, crimson
 * dare, and hero, with the exact page behind its "?" (`LabItemExplain`).
 *
 * URL params:
 *   `?ref=relic:hot-spot` (or `weapon:snowball:B`, `relic:union-nova-cannon`, `dare:glass_vow`, `hero:Corgi`) opens one immediately
 *   `?only=all|weapon|base|evo|evoA|evoB|relic|craft|dare|hero` filters to one category
 *   `?none=true` shows only items without a live board demo (words-only)
 *   `?q=blast` filters by name or ref
 */
import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { FighterAvatar } from '@/components/fighters';
import { LAB_CRIMSON_DARES, LAB_FIGHTER_PASSIVES, LAB_RELICS, LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import { LabBullets } from '@/lab/LabBullets';
import { cardTabs, LabCardTab } from '@/lab/LabCardTab';
import { LabItemCard, labItemInfo } from '@/lab/LabItemCard';
import { explainHero, hasDemoScene, sceneRefOf, useItemExplain, type ExplainedItem } from '@/lab/LabItemExplain';
import type { CharacterName } from '@/types';

type CategoryKey = 'all' | 'base' | 'evoA' | 'evoB' | 'relic' | 'craft' | 'dare' | 'hero';

interface DevEntry {
  category: Exclude<CategoryKey, 'all'>;
  ref: string;
  about: ExplainedItem;
  hasDemo: boolean;
}

const buildCatalog = (): DevEntry[] => {
  const wrap = (category: Exclude<CategoryKey, 'all'>, about: ExplainedItem): DevEntry => {
    const ref = sceneRefOf(about);
    return { category, ref, about, hasDemo: hasDemoScene(ref) };
  };
  return [
    ...LAB_WEAPONS.map(w => wrap('base', { item: labItemInfo('weapon', w.id)! })),
    ...LAB_WEAPONS.map(w => wrap('evoA', { item: labItemInfo('weapon', w.id, true, 'A')!, branch: 'A' })),
    ...LAB_WEAPONS.map(w => wrap('evoB', { item: labItemInfo('weapon', w.id, true, 'B')!, branch: 'B' })),
    ...LAB_RELICS.map(r => wrap('relic', { item: labItemInfo('relic', r.id)! })),
    ...LAB_SHOP_CRAFTS.map(c => wrap('craft', { item: labItemInfo('craft', c.id)! })),
    ...LAB_CRIMSON_DARES.map(d => wrap('dare', { item: labItemInfo('dare', d.id)! })),
    ...LAB_FIGHTER_PASSIVES.map(fp => wrap('hero', explainHero(fp.fighter))),
  ];
};

const FILTERS: readonly { key: CategoryKey; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'base', label: 'Weapons' },
  { key: 'evoA', label: 'Evo A' },
  { key: 'evoB', label: 'Evo B' },
  { key: 'relic', label: 'Relics' },
  { key: 'craft', label: 'Crafts' },
  { key: 'dare', label: 'Dares' },
  { key: 'hero', label: 'Heroes' },
];

const parseInitialCategory = (only?: string): CategoryKey => {
  if (!only) return 'all';
  if (only === 'weapon') return 'base';
  if (only === 'evo') return 'evoA';
  const match = FILTERS.find(f => f.key === only);
  return match ? match.key : 'all';
};

export default function ItemsPage() {
  const { ref, only, none, q } = useLocalSearchParams<{ ref?: string; only?: string; none?: string; q?: string }>();
  const { explain, page } = useItemExplain();
  const entries = useMemo(buildCatalog, []);
  const [category, setCategory] = useState<CategoryKey>(() => parseInitialCategory(only));
  const [wordsOnly, setWordsOnly] = useState(none === 'true');
  const [query, setQuery] = useState(q ?? '');

  useEffect(() => {
    setCategory(parseInitialCategory(only));
  }, [only]);
  useEffect(() => {
    setWordsOnly(none === 'true');
  }, [none]);
  useEffect(() => {
    if (q !== undefined) setQuery(q);
  }, [q]);

  useEffect(() => {
    const one = ref ? entries.find(e => e.ref === ref) : undefined;
    if (one) explain(one.about);
  }, [ref, entries, explain]);

  const counts = useMemo(() => {
    const map: Record<CategoryKey, number> = {
      all: entries.length,
      base: 0,
      evoA: 0,
      evoB: 0,
      relic: 0,
      craft: 0,
      dare: 0,
      hero: 0,
    };
    for (const e of entries) map[e.category] += 1;
    return map;
  }, [entries]);

  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return entries.filter(e => {
      if (only === 'weapon' && category === 'base') {
        if (e.category !== 'base' && e.category !== 'evoA' && e.category !== 'evoB') return false;
      } else if (only === 'evo' && category === 'evoA') {
        if (e.category !== 'evoA' && e.category !== 'evoB') return false;
      } else if (category !== 'all' && e.category !== category) {
        return false;
      }
      if (wordsOnly && e.hasDemo) return false;
      if (needle && !e.ref.toLowerCase().includes(needle) && !e.about.item.name.toLowerCase().includes(needle)) {
        return false;
      }
      return true;
    });
  }, [entries, only, category, wordsOnly, query]);

  return (
    <>
      <ScrollView contentContainerStyle={s.page} testID="dev-items">
        <View style={s.toolbar}>
          <Text style={s.head} testID="dev-items-count">{shown.length} of {entries.length} items</Text>
          <TextInput
            testID="dev-items-search"
            value={query}
            onChangeText={setQuery}
            placeholder="Search name or ref (e.g. hot-spot, snowball:B, Corgi)…"
            placeholderTextColor="#8B7356"
            style={s.search}
          />
          <View style={s.chips}>
            {FILTERS.map(f => {
              const active = category === f.key;
              return (
                <Pressable
                  key={f.key}
                  testID={`dev-filter-${f.key}`}
                  onPress={() => setCategory(f.key)}
                  style={[s.chip, active && s.chipOn]}
                >
                  <Text style={[s.chipText, active && s.chipTextOn]}>
                    {f.label} ({counts[f.key]})
                  </Text>
                </Pressable>
              );
            })}
            <Pressable
              testID="dev-filter-words-only"
              onPress={() => setWordsOnly(v => !v)}
              style={[s.chip, wordsOnly && s.chipWarn]}
            >
              <Text style={[s.chipText, wordsOnly && s.chipTextOn]}>
                Words only ({entries.filter(e => !e.hasDemo).length})
              </Text>
            </Pressable>
          </View>
        </View>

        {shown.map(entry => {
          const i = entry.about;
          const isHero = i.item.kind === 'hero';
          return (
            <View key={entry.ref} style={s.oneWrap}>
              <View style={s.metaRow}>
                <Text style={s.metaRef} numberOfLines={1}>{entry.ref}</Text>
                <View style={[s.metaPill, entry.hasDemo ? s.metaDemo : s.metaWords]}>
                  <Text style={s.metaPillText}>{entry.hasDemo ? 'Demo' : 'Words only'}</Text>
                </View>
              </View>
              <View style={cardTabs.row}>
                <View style={cardTabs.card}>
                  {isHero ? (
                    <View style={s.heroCard}>
                      <FighterAvatar character={i.item.id as CharacterName} size={58} mood="idle" lightweight paperCutout showStandeeBase />
                      <View style={s.heroBody}>
                        <Text style={s.heroName}>{i.item.name}</Text>
                        <LabBullets bullets={i.item.bullets} size={13} tight />
                      </View>
                    </View>
                  ) : (
                    <LabItemCard item={i.item} layout="row" density="compact" evolved={Boolean(i.branch)} />
                  )}
                </View>
                <View style={cardTabs.column}>
                  <LabCardTab testID={`dev-why-${entry.ref}`} icon="why" word="Info" tone="why" onPress={() => explain(i)} accessibilityLabel={`How ${i.item.name} works`} />
                </View>
              </View>
            </View>
          );
        })}
      </ScrollView>
      {page}
    </>
  );
}

const s = StyleSheet.create({
  page: { flexDirection: 'row', flexWrap: 'wrap', gap: 12, padding: 16, paddingTop: 32, justifyContent: 'center', backgroundColor: '#EFE3CB' },
  toolbar: { width: '100%', maxWidth: 1120, gap: 8, marginBottom: 4 },
  head: { fontSize: 18, fontWeight: '900', color: '#3A2A18' },
  search: { height: 40, paddingHorizontal: 12, borderRadius: 12, backgroundColor: '#FFFDF7', borderWidth: 1.5, borderColor: '#C4A678', color: '#2A1C10', fontSize: 14, fontWeight: '700' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 10, backgroundColor: '#FFF9EC', borderWidth: 1.5, borderColor: '#C4A678' },
  chipOn: { backgroundColor: '#5B3E20', borderColor: '#3A2612' },
  chipWarn: { backgroundColor: '#9A3412', borderColor: '#6C220A' },
  chipText: { fontSize: 12.5, fontWeight: '800', color: '#3A2A18' },
  chipTextOn: { color: '#FFFDF7' },
  oneWrap: { width: 360, gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 4 },
  metaRef: { fontSize: 11.5, fontWeight: '800', color: '#6B5744', flexShrink: 1 },
  metaPill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8 },
  metaDemo: { backgroundColor: '#DCFCE7' },
  metaWords: { backgroundColor: '#FEF3C7' },
  metaPillText: { fontSize: 10.5, fontWeight: '900', color: '#3A2A18' },
  heroCard: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, borderRadius: 15, backgroundColor: '#FFFBF1', borderWidth: 2, borderBottomWidth: 4, borderColor: '#C9A877' },
  heroBody: { flex: 1, minWidth: 0, gap: 4 },
  heroName: { fontSize: 16, fontWeight: '900', color: '#2A1C10' },
});
