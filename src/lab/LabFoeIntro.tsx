/**
 * Who you are about to meet, on a screen of its own between the Shop and the fight: the foe, what it does in its own
 * words (`foeSays.ts`, the only place they are written), and what you will match, as three cards. In an Endless squad
 * every foe has its row. The Shop opens the same screen when you want to know before you buy.
 */
import React, { memo, useEffect, useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSpring, withTiming } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { EnemyAvatar } from '@/components/enemies';
import { GoldPlayPlate, ModeDock } from '@/components/ModeChrome';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName } from '@/types';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { EASE, FOE_SCREEN, MS, SPRING } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabEnemySquad } from './catalog';
import { labDifficulty, labEnemyFor } from './difficulty';
import { resolveFloorBaseAttributes } from './engine';
import { labFoeAlso, labFoeSays } from './foeSays';
import { LabMiniCards, type MiniCard } from './LabBullets';
import { LabPlaceArt, LabTopRow, SCENE_CREAM } from './LabPlace';
import { TRAIT_NAME, inTeachingOrder } from './setCheck';
import type { LabEnemyDef, LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';

/** Three cards that differ in every trait that counts, and in nothing else. The plain looks are the ones the engine deals. */
export const allDifferent = (traits: readonly AttributeName[]): readonly MiniCard[] =>
  ([['oval', 'red', 1, 'solid'], ['diamond', 'green', 2, 'striped'], ['squiggle', 'purple', 3, 'open']] as const).map(([shape, color, count, shading]) => [
    traits.includes('shape') ? shape : 'oval',
    traits.includes('color') ? color : 'red',
    traits.includes('number') ? count : 1,
    traits.includes('shading') ? shading : 'solid',
  ] as const);

const names = (traits: readonly AttributeName[]): string => inTeachingOrder(traits).map(t => TRAIT_NAME[t]).join(', ');
const NUMBER = /([+−]?\d+(?:\.\d+)?[KMB%]?)/g;
/** "1 heart" never breaks between the number and its word. */
const keepTogether = (text: string): string => text.replace(/(\d%?) (?=[a-z])/g, '$1\u00A0');

/** The foe of the floor this Shop leads to. */
export const nextLabFoe = (run: LabRunState): LabEnemyDef =>
  labEnemyFor(run.floor, run.difficulty, {
    seed: run.seed,
    slug: run.floorEnemySlugs?.[run.floor] ?? (run.floor === 6 ? run.selectedBossSlug : undefined),
    traitPlan: run.floorTraitPlan,
  });

/** A foe with nothing up its sleeve (Relaxed, before the boss) needs no screen: the way to the fight stays short. */
export const foeHasSomethingToSay = (run: LabRunState): boolean =>
  run.floor > 1 && !(labDifficulty(run.difficulty).gentleFoes && run.floor < 6);

/** The words, with their numbers standing out. */
const Says: React.FC<{ text: string; size: number }> = ({ text, size }) => (
  <Text style={[s.says, { fontSize: size, lineHeight: Math.round(size * 1.28) }]}>
    {keepTogether(text).split(NUMBER).map((part, i) => (i % 2 === 1 ? <Text key={i} style={[s.number, part.startsWith('+') && s.numberGood]}>{part}</Text> : part))}
  </Text>
);

/** What counts in the coming fight, as cards. An arrow leads to the cards it ends with when the traits change. */
export const LabFoeSets: React.FC<{ first: readonly AttributeName[]; then?: readonly AttributeName[]; extraTraits?: number; height?: number }> = memo(function LabFoeSets({ first, then, extraTraits = 0, height = 56 }) {
  const textScale = useTextScale();
  const says = `You match ${names(first)}${extraTraits > 0 ? ` (+${extraTraits} extra trait)` : ''}${then ? `. Later in the fight: ${names(then)}` : ''}`;
  return (
    <View style={s.sets} testID="lab-foe-sets" accessible accessibilityLabel={says}>
      <View style={s.setsRow}>
        <LabMiniCards cards={allDifferent(first)} height={height} />
        {then && (
          <>
            <Svg width={20} height={18} viewBox="0 0 15 14">
              <Path d="M 1.5 7 H 12 M 7.5 2 L 12.8 7 L 7.5 12" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
            </Svg>
            <LabMiniCards cards={allDifferent(then)} height={height} />
          </>
        )}
      </View>
      <Text style={[s.traits, { fontSize: scaleText(14.5, textScale) }]}>{names(then ?? first)}</Text>
    </View>
  );
});

export const LabFoeIntro: React.FC<{
  run: LabRunState;
  coop?: boolean;
  /** Opened from the Shop: the button leads back there. */
  peek?: boolean;
  /** What the way on is called in a party. */
  goLabel?: string;
  onGo: () => void;
  onBack: () => void;
  topInset: number;
  bottomInset: number;
}> = ({ run, coop, peek = false, goLabel, onGo, onBack, topInset, bottomInset }) => {
  const { width, height: windowH } = useWindowDimensions();
  /** The room between the notch and the home bar. */
  const height = windowH - topInset - bottomInset;
  const textScale = useTextScale();
  const reduced = useReducedMotion();
  const plays = !IS_TEST && !reduced;
  const foe = useMemo(() => nextLabFoe(run), [run]);
  const squad = useMemo(() => getLabEnemySquad(foe), [foe]);
  const first = useMemo(() => resolveFloorBaseAttributes(run, foe.startTraits, foe.floor), [run, foe]);
  const then = useMemo(() => {
    if (!foe.shiftTraits) return undefined;
    const later = resolveFloorBaseAttributes(run, foe.shiftTraits, foe.floor);
    return names(later) === names(first) ? undefined : later;
  }, [run, foe, first]);
  const gentle = !foe.abilityId && squad.length <= 1;
  const line = (id: Parameters<typeof labFoeSays>[0]) => labFoeSays(id, { traits: first, difficulty: run.difficulty, fighter: run.fighter, foe, coop });
  const also = squad.length > 1 ? null : labFoeAlso(foe, run.difficulty);
  const short = height < 700;
  const narrow = width < 380;
  const many = squad.length > 1;

  const drop = useSharedValue(plays ? FOE_SCREEN.dropPx : 0);
  const size = useSharedValue(plays ? FOE_SCREEN.foeFrom : 1);
  const words = useSharedValue(plays ? 0 : 1);
  useEffect(() => {
    if (!plays) return;
    drop.value = withTiming(0, { duration: MS.move, easing: EASE.enter });
    size.value = withSpring(1, SPRING.playful);
    words.value = withDelay(FOE_SCREEN.wordsAtMs, withTiming(1, { duration: MS.quick, easing: EASE.enter }));
    return () => { cancelAnimation(drop); cancelAnimation(size); cancelAnimation(words); };
    // Once, when the foe steps in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const foeStyle = useAnimatedStyle(() => ({ transform: [{ translateY: drop.value }, { scale: size.value }] }));
  const wordStyle = useAnimatedStyle(() => ({ opacity: words.value, transform: [{ translateY: (1 - words.value) * FOE_SCREEN.wordsRisePx }] }));

  return (
    <View style={s.root} testID="lab-foe-intro">
      <LabPlaceArt place="cave" />
      <View style={{ paddingTop: topInset + 6, paddingHorizontal: 8 }}>
        <LabTopRow onBack={onBack} backLabel="Back to the Shop" backTestID="lab-foe-back" floor={run.floor} />
      </View>
      <ScrollView style={s.root} bounces={false} contentContainerStyle={[s.body, short && s.bodyShort]} showsVerticalScrollIndicator={false}>
        {many ? (
          <View style={s.squad} testID="lab-foe-squad">
            {squad.map(m => (
              <View key={m.alienSlug} style={s.member}>
                <EnemyAvatar enemy={{ name: m.name, icon: m.icon, tier: m.tier, alienSlug: m.alienSlug }} size={short ? 56 : 74} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
                <View style={s.memberWords}>
                  <Text style={[s.memberName, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>{m.name}</Text>
                  <Says text={line(m.abilityId)} size={scaleText(14, textScale)} />
                </View>
              </View>
            ))}
          </View>
        ) : (
          <>
            <Animated.View style={foeStyle}>
              <EnemyAvatar enemy={foe.enemy} size={short ? 128 : height < 800 ? 180 : 220} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
            </Animated.View>
            <Animated.View style={[s.card, short && s.cardShort, wordStyle]}>
              <Text style={[s.name, { fontSize: scaleText(short ? 20 : 25, textScale) }]} numberOfLines={2}>{foe.name}</Text>
              {gentle
                ? <Says text="Nothing up my sleeve!" size={scaleText(short ? 16 : 18.5, textScale)} />
                : <View testID="lab-foe-rule"><Says text={[line(foe.abilityId!), also].filter(Boolean).join(' ')} size={scaleText(short ? 16 : 18.5, textScale)} /></View>}
            </Animated.View>
          </>
        )}
        <Animated.View style={wordStyle}>
          <LabFoeSets first={first} then={then} extraTraits={Math.max(0, first.length - foe.startTraits.length)} height={then ? (narrow ? 36 : 44) : short ? 46 : 58} />
        </Animated.View>
      </ScrollView>
      <ModeDock bottomInset={bottomInset} narrow={narrow} centered>
        <View style={s.plate}>
          <GoldPlayPlate testID="lab-foe-go" label={peek ? 'Back to the Shop' : goLabel ?? 'Fight!'} narrow={narrow} onPress={onGo} leading={peek ? undefined : <CraftIcon name="swords" size={narrow ? 28 : 38} />} />
        </View>
      </ModeDock>
    </View>
  );
};

const s = StyleSheet.create({
  root: { flex: 1, minHeight: 0 },
  body: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 14, maxWidth: 520, width: '100%', alignSelf: 'center' },
  bodyShort: { gap: 9, padding: 10 },
  card: { alignSelf: 'stretch', alignItems: 'center', gap: 5, paddingHorizontal: 16, paddingVertical: 13, borderRadius: 20, backgroundColor: '#FFFDF7', borderWidth: 2, borderBottomWidth: 5, borderColor: '#CBB28B' },
  cardShort: { paddingVertical: 8 },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  says: { fontFamily: BODY_FONT, fontWeight: '800', color: '#3B2C1E', textAlign: 'center' },
  number: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
  numberGood: { color: '#1C6B43' },
  squad: { alignSelf: 'stretch', gap: 8 },
  member: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 7, borderRadius: 16, backgroundColor: '#FFFDF7', borderWidth: 1.75, borderBottomWidth: 4, borderColor: '#CBB28B' },
  memberWords: { flex: 1, minWidth: 0, alignItems: 'flex-start' },
  memberName: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  sets: { alignItems: 'center', gap: 5, paddingHorizontal: 14, paddingVertical: 9, borderRadius: 16, backgroundColor: SCENE_CREAM },
  setsRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7 },
  traits: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  plate: { flex: 1, minWidth: 0, maxWidth: 360 },
});
