/**
 * What a win pays, one prize at a time on the summit screen: the looks it brought, the friend who joins and the item
 * made for the hero you just won as. Looks come first, because the hero who can put them on stands right above: one
 * button wears all of it, a tap on a piece wears only that.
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
import { MS, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { labDifficulty } from './difficulty';
import { cardTabs, LabCardTab } from './LabCardTab';
import { LabItemCard, labItemInfo } from './LabItemCard';
import { explainHero, useItemExplain, type ExplainedItem } from './LabItemExplain';
import { dressedIn, LookPiece, wears, withPiece } from './LabLookPieces';
import { labLook, type LabLook } from './looks';
import { nextLook, type SummitProgress, type SummitRewards } from './progress';

/** A prize springs in under the hero: the first one once they have landed, the others with the tap that asks for them. */
const Prize: React.FC<{ children: React.ReactNode; testID: string; waits: boolean }> = ({ children, testID, waits }) => {
  const reduced = useReducedMotion();
  const up = useSharedValue(reduced ? 1 : 0);
  useEffect(() => { if (!reduced) up.value = withDelay(waits ? MS.feedback : 0, withSpring(1, SPRING.lively)); }, [reduced, up, waits]);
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
        <View style={s.words}><Heading text={look.name} note={said ? `${said.name}${said.kind === 'cosmetic' ? `. ${said.tagline}` : said.kind === 'eye' ? ' eyes' : ', a dance'}` : 'New look!'} /></View>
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

/** What the hero can win next. It stands with the numbers, for those who look for it. */
export const LabNextLook: React.FC<{ progress: SummitProgress; hero: CharacterName }> = ({ progress, hero }) => {
  const next = nextLook(progress, hero);
  return next ? <View testID="lab-next-look"><NextLook look={next} /></View> : null;
};

type WinPrize = { kind: 'look'; look: LabLook } | { kind: 'hero'; hero: CharacterName } | { kind: 'item'; item: NonNullable<ReturnType<typeof labItemInfo>> };
/** The prizes in the order they are handed over. */
export const winPrizes = (rewards: SummitRewards | null, hero: CharacterName): WinPrize[] => {
  if (!rewards) return [];
  const item = rewards.item ? labItemInfo('relic', rewards.item) : null;
  return [
    // The hardest one is the news.
    ...[...rewards.looks].reverse().flatMap((id): WinPrize[] => { const look = labLook(hero, id); return look ? [{ kind: 'look', look }] : []; }),
    ...(rewards.hero ? [{ kind: 'hero' as const, hero: rewards.hero }] : []),
    ...(item ? [{ kind: 'item' as const, item }] : []),
  ];
};

export const LabWinPrize: React.FC<{
  prize: WinPrize; hero: CharacterName;
  /** The hero above has something new on. */
  onWorn: () => void;
  /** Optional parent-owned explain modal callback (falls back to a local one if omitted). */
  onExplain?: (item: ExplainedItem) => void;
  /** The first one, right as the screen opens. */
  waits: boolean;
}> = ({ prize, hero, onWorn, onExplain, waits }) => {
  const textScale = useTextScale();
  const { getLoadout, setLoadout } = useWardrobe();
  const localExplain = useItemExplain();
  const explain = onExplain ?? localExplain.explain;
  const rig = resolveRigCharacterId(hero);
  const wear = (loadout: WardrobeLoadout, on: boolean) => {
    if (!rig) return;
    sfx(on ? 'confirm' : 'deselect');
    setLoadout(rig, loadout);
    if (on) onWorn();
  };
  return (
    <View testID="lab-win-rewards">
      {prize.kind === 'look' && (
        <Prize key={prize.look.id} testID={`lab-reward-look-${prize.look.difficulty}`} waits={waits}>
          <LookCard look={prize.look} loadout={getLoadout(hero)} onWear={wear} />
        </Prize>
      )}
      {prize.kind === 'hero' && (
        <Prize key="hero" testID="lab-reward-hero" waits={waits}>
          <View style={cardTabs.row}>
            <View style={[cardTabs.card, s.card, s.friend]}>
              <FighterAvatar character={prize.hero} size={92} mood="victory" paperCutout showStandeeBase />
              <View style={s.words}>
                <Text style={[s.eyebrow, { fontSize: scaleText(13, textScale) }]}>New hero!</Text>
                <Text style={[s.name, { fontSize: scaleText(22, textScale) }]} numberOfLines={2}>{prize.hero}</Text>
              </View>
            </View>
            <View style={cardTabs.column}>
              <LabCardTab testID="lab-reward-hero-why" icon="why" word="Info" tone="why" onPress={() => explain(explainHero(prize.hero))} accessibilityLabel={`How ${prize.hero} works`} />
            </View>
          </View>
        </Prize>
      )}
      {prize.kind === 'item' && (
        <Prize key="item" testID="lab-reward-item" waits={waits}>
          <View style={s.card}>
            <Heading text="New in the Shop!" />
            <View style={cardTabs.row}>
              <View style={cardTabs.card}>
                <LabItemCard item={prize.item} layout="row" testID={`lab-reward-item-${prize.item.id}`} />
              </View>
              <View style={cardTabs.column}>
                <LabCardTab testID={`lab-reward-item-why-${prize.item.id}`} icon="why" word="Info" tone="why" onPress={() => explain({ item: prize.item })} accessibilityLabel={`How ${prize.item.name} works`} />
              </View>
            </View>
          </View>
        </Prize>
      )}
      {!onExplain && localExplain.page}
    </View>
  );
};

const s = StyleSheet.create({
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
