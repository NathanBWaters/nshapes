/**
 * What a win pays, one prize under another on the summit screen: styles to keep, the friend who joins, and the item made
 * for the hero you just won as. Styles come first, because the hero trying them on stands right above. They come in rows
 * of three: a tap tries one on, Keep makes it yours and opens the next row.
 */
import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { CosmeticThumb } from '@/components/wardrobe/CosmeticThumb';
import { EyeFaceThumb } from '@/components/wardrobe/wardrobeShared';
import { FighterAvatar } from '@/components/fighters';
import { StitchedButton } from '@/components/papercraft';
import { AnimatedDisclosure, INK, TactilePressable } from '@/adventure/components/ui';
import { sfx } from '@/audio';
import { useWardrobe } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { resolveRigCharacterId } from '@/rig';
import { CHARACTERS_BY_ID } from '@/rig/characters';
import { describeWardrobeAsset, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { CharacterName } from '@/types';
import { DISPLAY_FONT } from '@/utils/fonts';
import { EASE, MS, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { LabItemCard, labItemInfo } from './LabItemCard';
import { keepStyle, type SummitRewards } from './progress';

/** Each prize springs in after the one above it. */
const Prize: React.FC<{ index: number; children: React.ReactNode; testID: string }> = ({ index, children, testID }) => {
  const reduced = useReducedMotion();
  const up = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) up.value = withDelay(MS.feedback + index * STAGGER.word * 2, withSpring(1, SPRING.lively)); }, [index, reduced, up]);
  const pop = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - up.value) * 34 }, { scale: 0.86 + up.value * 0.14 }], opacity: Math.min(1, up.value * 2) }));
  return <Animated.View style={pop} testID={testID}>{children}</Animated.View>;
};

/** A card whose height glides when what is in it changes, so the prizes below slide instead of jumping. */
const Glide: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const reduced = useReducedMotion();
  const height = useSharedValue(-1);
  useEffect(() => () => cancelAnimation(height), [height]);
  const box = useAnimatedStyle(() => (height.value < 0 ? {} : { height: height.value }));
  return (
    <Animated.View style={[s.glide, box]}>
      <View style={s.glideIn} onLayout={e => {
        const h = e.nativeEvent.layout.height;
        height.value = height.value < 0 || reduced ? h : withTiming(h, { duration: MS.move, easing: EASE.state });
      }}>{children}</View>
    </Animated.View>
  );
};

const Heading: React.FC<{ text: string; note?: string }> = ({ text, note }) => {
  const textScale = useTextScale();
  return (
    <View style={s.heading}>
      <Text style={[s.title, { fontSize: scaleText(19, textScale) }]}>{text}</Text>
      {note ? <Text style={[s.note, { fontSize: scaleText(13.5, textScale) }]}>{note}</Text> : null}
    </View>
  );
};

export const LabWinRewards: React.FC<{
  rewards: SummitRewards; hero: CharacterName;
  /** The style being tried on, so the hero above can wear it. */
  onTry: (key: WardrobeAssetKey | null) => void;
  onKept: () => void;
}> = ({ rewards: first, hero, onTry, onKept }) => {
  const textScale = useTextScale();
  const [rewards, setRewards] = useState(first);
  const [trying, setTrying] = useState<WardrobeAssetKey | null>(null);
  /** What was just kept is saved at once; the row fades out before the next one takes its place. */
  const [kept, setKept] = useState<SummitRewards | null>(null);
  const { equipCosmetic, setEyeStyle, setFavoriteEmote } = useWardrobe();
  const rig = resolveRigCharacterId(hero);
  const item = rewards.item ? labItemInfo('relic', rewards.item) : null;
  const open = rewards.kept.length;
  const row = rewards.rounds[open];

  const tryOn = (key: WardrobeAssetKey) => { sfx('click'); setTrying(key); onTry(key); };
  const keep = () => {
    if (!trying || kept) return;
    const next = keepStyle(rewards.runId, trying), got = describeWardrobeAsset(trying);
    if (!next) return;
    if (rig && got?.slot) equipCosmetic(rig, got.slot, got.id);
    else if (rig && got?.eyeStyle) setEyeStyle(rig, got.eyeStyle.id);
    else if (rig && got?.emote) setFavoriteEmote(rig, got.emote.id);
    sfx('confirm');
    setKept({ ...next });
    onTry(null);
    onKept();
  };
  const turn = () => {
    if (!kept) return;
    setRewards(kept);
    setTrying(null);
    setKept(null);
  };

  let place = 0;
  return (
    <View style={s.list} testID="lab-win-rewards">
      {rewards.rounds.length > 0 && (
        <Prize index={place++} testID="lab-reward-styles">
          <Glide>
            <AnimatedDisclosure key={open} visible={!kept} onExited={turn} style={s.cardIn}>{row ? (
              <>
                <Heading text={open === 0 ? 'Pick a new style' : 'Pick one more'} note={rewards.rounds.length > 1 ? `${open + 1} of ${rewards.rounds.length}` : 'Tap to try it on'} />
                <View style={s.row}>
                  {row.map(key => {
                    const d = describeWardrobeAsset(key);
                    if (!d) return null;
                    const on = trying === key;
                    return (
                      <TactilePressable key={key} testID={`lab-style-${key.replace(':', '-')}`} onPress={() => tryOn(key)} style={[s.style, on && s.styleOn]}
                        accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`Try on ${d.name}`}>
                        <View style={s.thumb}>
                          {d.cosmetic ? <CosmeticThumb item={d.cosmetic} colors={d.cosmetic.defaultColors} size={72} />
                            : d.eyeStyle && rig ? <EyeFaceThumb character={CHARACTERS_BY_ID[rig]} eyeStyle={d.eyeStyle.id} size={62} />
                            : <Icon name={d.icon} size={44} color="#B45309" noShadow />}
                        </View>
                        <Text style={[s.styleName, { fontSize: scaleText(13, textScale) }]} numberOfLines={3}>{d.name}</Text>
                        <Text style={[s.styleKind, { fontSize: scaleText(12, textScale) }]} numberOfLines={1}>{d.kind === 'emote' ? 'Dance' : d.kind === 'eye' ? 'Eyes' : d.categoryLabel}</Text>
                      </TactilePressable>
                    );
                  })}
                </View>
                <StitchedButton testID="lab-style-keep" variant={trying ? 'teal' : 'cream'} size="lg" fullWidth disabled={!trying} onPress={keep}
                  label={trying ? `Keep ${describeWardrobeAsset(trying)?.name ?? 'it'}` : 'Tap one to try it on'} />
              </>
            ) : (
              <View style={s.keptRow} testID="lab-styles-kept">
                {rewards.kept.map(key => {
                  const d = describeWardrobeAsset(key);
                  return d?.cosmetic ? <CosmeticThumb key={key} item={d.cosmetic} colors={d.cosmetic.defaultColors} size={56} /> : null;
                })}
                <View style={s.words}><Heading text="Looking good!" note={`${hero} is wearing it now`} /></View>
              </View>
            )}</AnimatedDisclosure>
          </Glide>
        </Prize>
      )}
      {rewards.hero && (
        <Prize index={place++} testID="lab-reward-hero">
          <View style={[s.card, s.friend]}>
            <FighterAvatar character={rewards.hero} size={92} mood="victory" paperCutout showStandeeBase />
            <View style={s.words}>
              <Text style={[s.eyebrow, { fontSize: scaleText(13, textScale) }]}>New hero!</Text>
              <Text style={[s.name, { fontSize: scaleText(22, textScale) }]} numberOfLines={2}>{rewards.hero}</Text>
              <Text style={[s.note, { fontSize: scaleText(13.5, textScale) }]}>Joins your team. Pick them on your next climb!</Text>
            </View>
          </View>
        </Prize>
      )}
      {item && (
        <Prize index={place++} testID="lab-reward-item">
          <View style={s.card}>
            <Heading text={`Made for ${hero}`} note="It will be in the Shop on your next climbs" />
            <LabItemCard item={item} layout="row" testID={`lab-reward-item-${item.id}`} />
          </View>
        </Prize>
      )}
    </View>
  );
};

const s = StyleSheet.create({
  list: { gap: 12 },
  card: { gap: 11, padding: 13, borderRadius: 20, backgroundColor: '#FFF8E7' },
  glide: { borderRadius: 20, backgroundColor: '#FFF8E7', overflow: 'hidden' },
  glideIn: { width: '100%' },
  cardIn: { gap: 11, padding: 13 },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFE9A8' },
  words: { flex: 1, minWidth: 0, gap: 1 },
  heading: { gap: 1 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  note: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: '#6B5744' },
  eyebrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#9A3412' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  row: { flexDirection: 'row', gap: 8 },
  style: { flex: 1, minWidth: 0, alignItems: 'center', gap: 2, paddingVertical: 9, paddingHorizontal: 2, borderRadius: 16, backgroundColor: '#F6EBD2' },
  styleOn: { backgroundColor: '#BFE8DF' },
  thumb: { height: 76, alignItems: 'center', justifyContent: 'center' },
  styleName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  styleKind: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: '#6B5744' },
  keptRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
});
