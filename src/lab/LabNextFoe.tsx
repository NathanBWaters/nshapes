/**
 * Who you climb to next, at the top of the Shop: your hero on the left, the foe on the right, and between them only what
 * changes how you shop.
 *
 *  - What the foe does, said by the foe: a speech bubble that points at it (`foeSays.ts`).
 *  - What you will match, as a picture: three cards with everything that counts all different, and what does not count
 *    the same on all three. That is how the coming board really looks, because a trait that is off is dealt as one plain
 *    look. When the traits change in the fight, an arrow leads to the cards it ends with.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import { INK } from '@/components/ui';
import type { AttributeName } from '@/types';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { resolveFloorBaseAttributes } from './engine';
import { labFoeAlso, labFoeSays } from './foeSays';
import { LabMiniCards, type MiniCard } from './LabBullets';
import { SCENE_CREAM } from './LabPlace';
import { inTeachingOrder, TRAIT_NAME } from './setCheck';
import type { LabEnemyDef, LabRunState } from './types';

/** Three cards that differ in every trait that counts, and in nothing else. The plain looks are the ones the engine deals. */
export const allDifferent = (traits: readonly AttributeName[]): readonly MiniCard[] =>
  ([['oval', 'red', 1, 'solid'], ['diamond', 'green', 2, 'striped'], ['squiggle', 'purple', 3, 'open']] as const).map(([shape, color, count, shading]) => [
    traits.includes('shape') ? shape : 'oval',
    traits.includes('color') ? color : 'red',
    traits.includes('number') ? count : 1,
    traits.includes('shading') ? shading : 'solid',
  ] as const);

const names = (traits: readonly AttributeName[]): string => inTeachingOrder(traits).map(t => TRAIT_NAME[t]).join(', ');

const NUMBER = /([+−]?\d+%?)/g;

/** "1 heart" never breaks between the number and its word. */
const keepTogether = (text: string): string => text.replace(/(\d%?) (?=[a-z])/g, '$1\u00A0');

/** The foe's own words, with a tail that points right, at the foe. */
const FoeBubble: React.FC<{ text: string }> = ({ text }) => {
  const textScale = useTextScale();
  const px = scaleText(13, textScale);
  return (
    <View style={s.bubble} testID="lab-shop-enemy-rule">
      <Text style={[s.says, { fontSize: px, lineHeight: Math.round(px * 1.25) }]}>
        {keepTogether(text).split(NUMBER).map((part, i) => (i % 2 === 1 ? <Text key={i} style={[s.number, part.startsWith('+') && s.numberGood]}>{part}</Text> : part))}
      </Text>
      <Svg width={15} height={14} viewBox="0 0 15 14" style={s.tail}>
        <Path d="M 0 1 L 13.5 10 L 0 12 Z" fill="#FFFDF7" />
        <Path d="M 0.5 1.2 L 13.5 10 L 0.5 12" fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      </Svg>
    </View>
  );
};

/** What counts in the coming fight, as cards. */
export const LabFoeSets: React.FC<{ first: readonly AttributeName[]; then?: readonly AttributeName[]; extraTraits?: number; height?: number }> = memo(function LabFoeSets({ first, then, extraTraits = 0, height = 32 }) {
  const textScale = useTextScale();
  const says = `You match ${names(first)}${extraTraits > 0 ? ` (+${extraTraits} extra trait)` : ''}${then ? `. Later in the fight: ${names(then)}` : ''}`;
  return (
    <View style={s.sets} testID="lab-shop-foe-sets" accessible accessibilityLabel={says}>
      <LabMiniCards cards={allDifferent(first)} height={height} />
      {then && (
        <>
          <Svg width={15} height={14} viewBox="0 0 15 14">
            <Path d="M 1.5 7 H 12 M 7.5 2 L 12.8 7 L 7.5 12" fill="none" stroke={INK} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
          <LabMiniCards cards={allDifferent(then)} height={height} />
        </>
      )}
      {extraTraits > 0 && (
        <View style={s.extraBadge} testID="lab-shop-extra-trait">
          <Text style={[s.extraText, { fontSize: scaleText(10.5, textScale) }]}>{`+${extraTraits} trait`}</Text>
        </View>
      )}
    </View>
  );
});

export const LabNextFoe: React.FC<{ run: LabRunState; foe: LabEnemyDef; short: boolean; narrow: boolean; coop?: boolean }> = ({ run, foe, short, narrow, coop }) => {
  const also = labFoeAlso(foe, run.difficulty);
  const textScale = useTextScale();
  const first = useMemo(() => resolveFloorBaseAttributes(run, foe.startTraits, foe.floor), [run, foe.startTraits, foe.floor]);
  const then = useMemo(() => {
    if (!foe.shiftTraits) return undefined;
    const later = resolveFloorBaseAttributes(run, foe.shiftTraits, foe.floor);
    return names(later) === names(first) ? undefined : later;
  }, [run, foe.shiftTraits, foe.floor, first]);
  // The longest names ("Admiral Tentacortex") get smaller letters, so they stay whole and on one line.
  const nameSize = scaleText(foe.name.length > 17 ? 13.5 : short || foe.name.length > 14 ? 15 : 16.5, textScale);
  return (
    <View style={s.stall} testID="lab-shop-next-foe">
      <FighterAvatar character={run.fighter} size={short || narrow ? 62 : 76} mood="idle" lightweight paperCutout showStandeeBase />
      <View style={s.middle}>
        <View style={s.sign}>
          <Text style={[s.next, { fontSize: scaleText(11.5, textScale) }]}>Next foe</Text>
          <Text style={[s.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 1.2) }]} numberOfLines={2}>{foe.name}</Text>
        </View>
        {foe.abilityId && <FoeBubble text={[labFoeSays(foe.abilityId, { traits: first, difficulty: run.difficulty, fighter: run.fighter, foe, coop }), also].filter(Boolean).join(' ')} />}
        <LabFoeSets first={first} then={then} extraTraits={Math.max(0, first.length - foe.startTraits.length)} height={!then ? 38 : narrow ? 27 : 32} />
      </View>
      <EnemyAvatar enemy={foe.enemy} size={short || narrow ? 74 : 92} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
    </View>
  );
};

const s = StyleSheet.create({
  stall: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 12, paddingBottom: 6, width: '100%', maxWidth: 440, alignSelf: 'center' },
  middle: { flex: 1, minWidth: 0, alignItems: 'center', alignSelf: 'center', gap: 6 },
  sign: { alignItems: 'center', maxWidth: '100%', paddingHorizontal: 11, paddingTop: 2, paddingBottom: 3, borderRadius: 11, backgroundColor: SCENE_CREAM },
  next: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', marginTop: -1 },
  bubble: { alignSelf: 'stretch', backgroundColor: '#FFFDF7', borderRadius: 11, borderWidth: 2, borderColor: INK, paddingHorizontal: 9, paddingVertical: 5 },
  says: { fontFamily: BODY_FONT, fontWeight: '800', color: INK, textAlign: 'center' },
  number: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
  numberGood: { color: '#1C6B43' },
  tail: { position: 'absolute', right: -14.5, top: '50%', marginTop: -6 },
  sets: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 5, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 11, backgroundColor: SCENE_CREAM },
  extraBadge: { backgroundColor: '#FEE4E2', borderColor: '#B42318', borderWidth: 1.5, borderRadius: 7, paddingHorizontal: 5, paddingVertical: 1 },
  extraText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
});
