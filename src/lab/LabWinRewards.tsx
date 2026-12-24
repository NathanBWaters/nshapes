/**
 * What a win pays, one prize under another on the summit screen: the looks it brought, the friend who joins, the item
 * made for the hero you just won as, and what this hero can win next. Looks come first, because the hero who can put
 * them on stands right above: one button wears all of it, a tap on a piece wears only that.
 */
import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withDelay, withSpring } from 'react-native-reanimated';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, StitchedButton } from '@/components/papercraft';
import { INK, TactilePressable } from '@/components/ui';
import { sfx } from '@/audio';
import { useWardrobe } from '@/context/WardrobeContext';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { resolveRigCharacterId } from '@/rig';
import { describeWardrobeAsset, type WardrobeAssetKey } from '@/rig/cosmeticUnlocks';
import type { WardrobeLoadout } from '@/rig/types';
import type { CharacterName } from '@/types';
import { DISPLAY_FONT } from '@/utils/fonts';
import { MS, SPRING, STAGGER } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { labDifficulty } from './difficulty';
import { LabItemCard, labItemInfo } from './LabItemCard';
import { dressedIn, LookPiece, wears, withPiece } from './LabLookPieces';
import { labLook, type LabLook } from './looks';
import { nextLook, type SummitProgress, type SummitRewards } from './progress';

/** Each prize springs in after the one above it. */
const Prize: React.FC<{ index: number; children: React.ReactNode; testID: string }> = ({ index, children, testID }) => {
  const reduced = useReducedMotion();
  const up = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) up.value = withDelay(MS.feedback + index * STAGGER.word * 2, withSpring(1, SPRING.lively)); }, [index, reduced, up]);
  const pop = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - up.value) * 34 }, { scale: 0.86 + up.value * 0.14 }], opacity: Math.min(1, up.value * 2) }));
  return <Animated.View style={pop} testID={testID}>{children}</Animated.View>;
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

const LookCard: React.FC<{ look: LabLook; loadout: WardrobeLoadout; onWear: (next: WardrobeLoadout, on: boolean) => void }> = ({ look, loadout, onWear }) => {
  const textScale = useTextScale();
  /** What the hero had on before, so taking the look off gives it back. */
  const before = useRef<WardrobeLoadout | null>(null);
  const [told, setTold] = useState<WardrobeAssetKey | null>(null);
  const said = told ? describeWardrobeAsset(told) : null;
  const all = dressedIn(look, loadout);
  const dressed = look.pieces.every(piece => wears(loadout, piece) || !wears(all, piece));

  const wearAll = () => {
    if (dressed) { onWear(before.current ?? look.pieces.reduce((acc, piece) => withPiece(acc, piece, false), loadout), false); return; }
    before.current = loadout;
    onWear(all, true);
  };
  return (
    <View style={s.card}>
      <View style={[s.lookTop, { minHeight: scaleText(60, textScale) }]}>
        <CraftIcon name={labDifficulty(look.difficulty).icon} size={30} />
        <View style={s.words}><Heading text={look.name} note={said ? `${said.name}${said.kind === 'cosmetic' ? `. ${said.tagline}` : said.kind === 'eye' ? ' eyes' : ', a dance'}` : 'New look! Tap a piece, or wear it all'} /></View>
      </View>
      <View style={s.row}>
        {look.pieces.map(piece => {
          const on = wears(loadout, piece), d = describeWardrobeAsset(piece);
          return (
            <TactilePressable key={piece} testID={`lab-look-piece-${piece.replace(':', '-')}`} style={[s.piece, on && s.pieceOn]}
              onPress={() => { setTold(piece); onWear(withPiece(loadout, piece, !on), !on); }}
              accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={`${on ? 'Take off' : 'Wear'} ${d?.name ?? ''}`}>
              <LookPiece piece={piece} hero={look.hero} size={60} />
            </TactilePressable>
          );
        })}
      </View>
      <StitchedButton testID={`lab-look-wear-${look.difficulty}`} variant={dressed ? 'cream' : 'teal'} size="lg" fullWidth onPress={wearAll} label={dressed ? 'Take it off' : 'Wear it all'} />
    </View>
  );
};

/** What to climb for next: the hero's next look, still in the shade. */
const NextLook: React.FC<{ look: LabLook }> = ({ look }) => (
  <View style={[s.card, s.next]}>
    <View style={s.lookTop}>
      <CraftIcon name="lock" size={28} />
      <View style={s.words}><Heading text={`Next: ${look.name}`} note={`Win as ${look.hero} on ${labDifficulty(look.difficulty).name}`} /></View>
    </View>
    <View style={s.row}>
      {look.pieces.map(piece => <View key={piece} style={[s.piece, s.pieceNext]}><LookPiece piece={piece} hero={look.hero} size={48} /></View>)}
    </View>
  </View>
);

export const LabWinRewards: React.FC<{
  rewards: SummitRewards; progress: SummitProgress; hero: CharacterName;
  /** The hero above has something new on. */
  onWorn: () => void;
}> = ({ rewards, progress, hero, onWorn }) => {
  const textScale = useTextScale();
  const { getLoadout, setLoadout } = useWardrobe();
  const rig = resolveRigCharacterId(hero);
  const item = rewards.item ? labItemInfo('relic', rewards.item) : null;
  // The hardest one is the news.
  const looks = [...rewards.looks].reverse().flatMap(id => labLook(hero, id) ?? []);
  const next = nextLook(progress, hero);
  const wear = (loadout: WardrobeLoadout, on: boolean) => {
    if (!rig) return;
    sfx(on ? 'confirm' : 'deselect');
    setLoadout(rig, loadout);
    if (on) onWorn();
  };

  let place = 0;
  return (
    <View style={s.list} testID="lab-win-rewards">
      {looks.map(look => (
        <Prize key={look.id} index={place++} testID={`lab-reward-look-${look.difficulty}`}>
          <LookCard look={look} loadout={getLoadout(hero)} onWear={wear} />
        </Prize>
      ))}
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
      {next && <Prize index={place++} testID="lab-next-look"><NextLook look={next} /></Prize>}
    </View>
  );
};

const s = StyleSheet.create({
  list: { gap: 12 },
  card: { gap: 10, padding: 13, borderRadius: 20, backgroundColor: '#FFF8E7' },
  next: { backgroundColor: '#EBDFC6' },
  friend: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: '#FFE9A8' },
  words: { flex: 1, minWidth: 0, gap: 1 },
  lookTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  heading: { gap: 1 },
  title: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  note: { fontFamily: DISPLAY_FONT, fontWeight: '700', color: '#6B5744' },
  eyebrow: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#9A3412' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  row: { flexDirection: 'row', gap: 7 },
  piece: { flex: 1, minWidth: 0, height: 74, alignItems: 'center', justifyContent: 'center', borderRadius: 16, backgroundColor: '#F6EBD2' },
  pieceOn: { backgroundColor: '#BFE8DF' },
  pieceNext: { height: 58, backgroundColor: 'rgba(255, 250, 238, 0.55)' },
});
