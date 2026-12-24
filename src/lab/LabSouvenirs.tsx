/** What followed you home from this climb. One tap and your hero, standing right above, has it on. */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { INK } from '@/adventure/components/ui';
import { StitchedButton } from '@/components/papercraft';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { useWardrobe } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { COSMETICS_BY_ID, resolveRigCharacterId } from '@/rig';
import { parseWardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { CosmeticItemDef } from '@/rig/types';
import { sfx } from '@/audio';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MS, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { bringHomeSouvenirs } from './souvenirs';
import type { LabRunState } from './types';

const Souvenir: React.FC<{ item: CosmeticItemDef; index: number; worn: boolean; onWear: () => void }> = ({ item, index, worn, onWear }) => {
  const reduced = useReducedMotion(), textScale = useTextScale(), up = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) up.value = withDelay(MS.feedback + index * STAGGER.word, withSpring(1, SPRING.lively)); }, [index, reduced, up]);
  const pop = useAnimatedStyle(() => ({ transform: [{ scale: up.value }, { rotate: `${(1 - up.value) * -14}deg` }] }));
  return (
    <View style={s.card} testID={`lab-souvenir-${item.id}`}>
      <Animated.View style={pop}><CosmeticThumb item={item} colors={item.defaultColors} size={84} paperCutout={false} /></Animated.View>
      <View style={s.words}>
        <Text style={[s.eyebrow, { fontSize: scaleText(12.5, textScale) }]}>Followed you home</Text>
        <Text style={[s.name, { fontSize: scaleText(19, textScale) }]} numberOfLines={2}>{item.name}</Text>
        <Text style={[s.line, { fontSize: scaleText(13.5, textScale) }]}>{item.tagline}</Text>
      </View>
      <View style={s.button}><StitchedButton testID={`lab-souvenir-wear-${item.id}`} variant={worn ? 'cream' : 'teal'} size="sm" label={worn ? 'Take off' : 'Wear it'} onPress={onWear} /></View>
    </View>
  );
};

export const LabSouvenirs: React.FC<{ run: LabRunState; onWear?: () => void }> = ({ run, onWear }) => {
  const [items, setItems] = useState<readonly CosmeticItemDef[]>([]);
  const { loadouts, equipCosmetic } = useWardrobe();
  const { runId, seed, phase, floor } = run;
  useEffect(() => {
    const got = bringHomeSouvenirs({ runId, seed, phase, floor });
    if (got.length) setItems(got.flatMap((k) => COSMETICS_BY_ID[parseWardrobeAssetKey(k)?.id ?? ''] ?? []));
  }, [runId, seed, phase, floor]);
  const hero = resolveRigCharacterId(run.fighter);
  if (!items.length || !hero) return null;
  return (
    <View style={s.list} testID="lab-souvenirs">
      {items.map((item, i) => {
        const worn = loadouts[hero]?.[item.slot] === item.id;
        return <Souvenir key={item.id} item={item} index={i} worn={worn} onWear={() => { sfx(worn ? 'deselect' : 'confirm'); equipCosmetic(hero, item.slot, worn ? null : item.id); if (!worn) onWear?.(); }} />;
      })}
    </View>
  );
};

const s = StyleSheet.create({
  list: { gap: 9 },
  card: { flexDirection: 'row', alignItems: 'center', gap: 11, padding: 11, borderRadius: 18, backgroundColor: '#FFF8E7' },
  words: { flex: 1, minWidth: 0, gap: 1 },
  button: { width: 92, alignItems: 'flex-end' },
  eyebrow: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#2F7F73' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  line: { color: '#6B5744' },
});
