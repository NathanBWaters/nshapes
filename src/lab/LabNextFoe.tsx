/**
 * Who you climb to next, at the top of the Shop: your hero on the left, the foe (or multi-foe Endless squad!)
 * on the right, and between them only what changes how you shop.
 *
 *  - Floors 1–6 (1 foe): the foe stands on the right and says its rule in a speech bubble pointing at it.
 *  - Endless Floor 7+ (2 foes at F7–17, 3 at F18–28, scaling up!): ALL characters in the squad stand
 *    together in a depth-layered papercraft huddle. The speaker stands in front and states its challenge,
 *    then every ~3.4s (or immediately on tap!) the next partner hops forward into the front spot saying
 *    "Also: …" / "And also: …". Compact challenge pills below the bubble keep every active challenge
 *    visible at a glance and 1-tap inspectable.
 *  - What you will match, as a picture: three cards with everything that counts all different, and what does not
 *    count the same on all three. When the traits change in the fight, an arrow leads to the cards it ends with.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';
import { sfx } from '@/audio';
import { EnemyAvatar } from '@/components/enemies';
import { FighterAvatar } from '@/components/fighters';
import Icon from '@/components/Icon';
import { INK, TactilePressable } from '@/components/ui';
import { useAppActive } from '@/hooks/useAppActive';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { AttributeName } from '@/types';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS, EASE, MS, SPRING, stayTiming } from '@/utils/motion';
import { registerInterval } from '@/utils/perfWatchdog';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import { getLabEnemySquad } from './catalog';
import { resolveFloorBaseAttributes } from './engine';
import { labAbilityShortName, labFoeAlso, labFoePartnerLead, labFoeSays } from './foeSays';
import { LabMiniCards, type MiniCard } from './LabBullets';
import { LabEnemySquadStage } from './LabEnemySquadStage';
import { SCENE_CREAM } from './LabPlace';
import { inTeachingOrder, TRAIT_NAME } from './setCheck';
import type { LabEnemyDef, LabRunState } from './types';

const IS_TEST = typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
/** Calm reading cadence between tag-team speakers in the Shop preview. */
const SQUAD_CYCLE_MS = 3400;
/** Extra hold after a manual tap so the player can read without being interrupted. */
const MANUAL_HOLD_MS = 6000;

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

/** The foe's own words, with a tail that points right, at the foe. */
const FoeBubble: React.FC<{
  text: string;
  lead?: string | null;
  leadColor?: string;
  stableMulti?: boolean;
  speakerKey?: string;
  reduced?: boolean;
  onPress?: () => void;
}> = ({ text, lead, leadColor, stableMulti = false, speakerKey, reduced = false, onPress }) => {
  const textScale = useTextScale();
  const px = scaleText(13, textScale);
  const lineH = Math.round(px * 1.25);
  const popScale = useSharedValue(1);
  const popOp = useSharedValue(1);
  const mountedRef = useRef(false);

  useEffect(() => {
    if (!mountedRef.current || !speakerKey || IS_TEST) {
      mountedRef.current = true;
      popScale.value = 1;
      popOp.value = 1;
      return;
    }
    if (reduced) {
      popScale.value = 1;
      popOp.value = 0.65;
      popOp.value = stayTiming(1, { duration: MS.feedback, easing: EASE.ui });
      return () => cancelAnimation(popOp);
    }
    // Support beat trails the front speaker's hop by 2 frames (32 ms) with a crisp spring pop — zero dim stall!
    popScale.value = 0.94;
    popOp.value = 0.78;
    popScale.value = withDelay(
      32,
      withSpring(1, SPRING.snappy)
    );
    popOp.value = withDelay(
      32,
      stayTiming(1, { duration: MS.feedback, easing: EASE.ui })
    );
    return () => {
      cancelAnimation(popScale);
      cancelAnimation(popOp);
    };
  }, [speakerKey, reduced, popScale, popOp]);

  const bubbleAnim = useAnimatedStyle(() => ({
    opacity: popOp.value,
    transform: [{ scale: popScale.value }],
  }));

  const inner = (
    <Animated.View
      style={[
        s.bubble,
        stableMulti && { minHeight: lineH * 3 + 12, justifyContent: 'center' },
        bubbleAnim,
      ]}
      testID="lab-shop-enemy-rule"
    >
      <Text style={[s.says, { fontSize: px, lineHeight: lineH }]}>
        {lead ? <Text style={[s.lead, leadColor ? { color: leadColor } : null]}>{`${lead} `}</Text> : null}
        {keepTogether(text).split(NUMBER).map((part, i) => (
          i % 2 === 1
            ? <Text key={i} style={[s.number, part.startsWith('+') && s.numberGood]}>{part}</Text>
            : part
        ))}
      </Text>
      <Svg width={15} height={14} viewBox="0 0 15 14" style={s.tail}>
        <Path d="M 0 1 L 13.5 10 L 0 12 Z" fill="#FFFDF7" />
        <Path d="M 0.5 1.2 L 13.5 10 L 0.5 12" fill="none" stroke={INK} strokeWidth={2} strokeLinejoin="round" />
      </Svg>
    </Animated.View>
  );

  if (!onPress) return inner;
  return (
    <TactilePressable
      onPress={onPress}
      translateY={0}
      style={s.bubbleTouch}
      accessibilityRole="button"
      accessibilityLabel={`${lead ? `${lead} ` : ''}${text}. Tap to see the next foe`}
    >
      {inner}
    </TactilePressable>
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
  const appActive = useAppActive();
  const reducedMotion = useReducedMotion();
  const textScale = useTextScale();
  const squad = useMemo(() => getLabEnemySquad(foe), [foe]);
  const isMulti = squad.length > 1;
  const [activeIdx, setActiveIdx] = useState(0);
  const holdUntilRef = useRef(0);

  // Reset to lead foe whenever moving to a new floor/wave
  useEffect(() => {
    setActiveIdx(0);
    holdUntilRef.current = 0;
  }, [foe.floor, foe.name]);

  // Smoothly cycle spotlight across squad members while the Shop is active (zero timers on single-foe or reduced motion!)
  useEffect(() => {
    if (!isMulti || !appActive || reducedMotion || IS_TEST) return;
    const unregister = registerInterval('lab-next-foe-cycle');
    const id = setInterval(() => {
      if (Date.now() < holdUntilRef.current) return;
      setActiveIdx(prev => (prev + 1) % squad.length);
    }, SQUAD_CYCLE_MS);
    return () => {
      clearInterval(id);
      unregister();
    };
  }, [isMulti, appActive, reducedMotion, squad.length]);

  const selectMember = useCallback((idx: number, playTap = true) => {
    if (!isMulti) return;
    holdUntilRef.current = Date.now() + MANUAL_HOLD_MS;
    if (playTap) {
      try { sfx('click'); } catch { /* audio optional */ }
    }
    setActiveIdx(prev => (idx === prev ? (prev + 1) % squad.length : idx % squad.length));
  }, [isMulti, squad.length]);

  const cycleNext = useCallback(() => {
    if (!isMulti) return;
    holdUntilRef.current = Date.now() + MANUAL_HOLD_MS;
    try { sfx('click'); } catch { /* audio optional */ }
    setActiveIdx(prev => (prev + 1) % squad.length);
  }, [isMulti, squad.length]);

  const safeIdx = isMulti ? activeIdx % squad.length : 0;
  const speaker = squad[safeIdx] ?? squad[0];
  const also = isMulti ? null : labFoeAlso(foe, run.difficulty);
  const first = useMemo(() => resolveFloorBaseAttributes(run, foe.startTraits, foe.floor), [run, foe.startTraits, foe.floor]);
  const then = useMemo(() => {
    if (!foe.shiftTraits) return undefined;
    const later = resolveFloorBaseAttributes(run, foe.shiftTraits, foe.floor);
    return names(later) === names(first) ? undefined : later;
  }, [run, foe.shiftTraits, foe.floor, first]);

  const displayName = isMulti ? speaker.name : foe.name;
  // The longest names ("Admiral Tentacortex") get smaller letters, so they stay whole and on one line.
  const nameSize = scaleText(displayName.length > 17 ? 13.5 : short || displayName.length > 14 ? 15 : 16.5, textScale);
  const speakerLine = speaker?.abilityId
    ? [labFoeSays(speaker.abilityId, { traits: first, difficulty: run.difficulty, fighter: run.fighter, foe, coop }), also].filter(Boolean).join(' ')
    : '';
  const leadWord = isMulti ? labFoePartnerLead(safeIdx) : null;
  const foeSize = short || narrow ? 74 : 92;

  const fullSquadAccessibility = useMemo(() => {
    if (!isMulti) return undefined;
    return `${squad.length} foes next: ` + squad.map((m, i) => {
      const line = labFoeSays(m.abilityId, { traits: first, difficulty: run.difficulty, fighter: run.fighter, foe, coop });
      return `${i + 1}. ${m.name}: ${line}`;
    }).join(' ');
  }, [isMulti, squad, first, run.difficulty, run.fighter, foe, coop]);

  return (
    <View style={s.stall} testID="lab-shop-next-foe" accessibilityLabel={fullSquadAccessibility}>
      <FighterAvatar character={run.fighter} size={short || narrow ? 62 : 76} mood="idle" lightweight paperCutout showStandeeBase />
      <View style={s.middle}>
        <View style={s.sign}>
          <View style={s.eyebrowRow}>
            <Text style={[s.next, foe.isBoss && isMulti && s.nextBoss, { fontSize: scaleText(11.5, textScale) }]}>
              {isMulti ? (foe.isBoss ? `${squad.length} Foes · Boss` : `Next foes · ${squad.length}`) : 'Next foe'}
            </Text>
            {isMulti && (
              <Text style={[s.counter, { fontSize: scaleText(10.5, textScale) }]}>
                {`${safeIdx + 1}/${squad.length}`}
              </Text>
            )}
          </View>
          <Text style={[s.name, { fontSize: nameSize, lineHeight: Math.round(nameSize * 1.2) }]} numberOfLines={2}>
            {displayName}
          </Text>
        </View>

        {speakerLine.length > 0 && (
          <FoeBubble
            text={speakerLine}
            lead={leadWord}
            leadColor={speaker.ability.accent}
            stableMulti={isMulti}
            speakerKey={isMulti ? `${foe.floor}:${safeIdx}:${speaker.alienSlug}` : undefined}
            reduced={Boolean(reducedMotion)}
            onPress={isMulti ? cycleNext : undefined}
          />
        )}

        {isMulti && (
          <View style={s.squadTabs} testID="lab-shop-squad-tabs">
            {squad.map((m, idx) => {
              const active = idx === safeIdx;
              const pillBg = active ? m.ability.accent : SCENE_CREAM;
              return (
                <TactilePressable
                  key={m.alienSlug}
                  testID={`lab-shop-squad-tab-${idx}`}
                  onPress={() => selectMember(idx)}
                  translateY={BTN_PRESS.smallTranslateY}
                  hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                  style={[
                    s.squadTab,
                    squad.length >= 3 && s.squadTabTight,
                    { backgroundColor: pillBg, borderColor: active ? INK : `${m.ability.accent}88` },
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  accessibilityLabel={`${m.name}: ${m.ability.name}`}
                >
                  <Icon
                    name={m.ability.icon}
                    size={squad.length >= 3 ? 11 : 12}
                    color={active ? '#FFFDF7' : m.ability.accent}
                    noShadow
                  />
                  <Text
                    style={[
                      s.squadTabText,
                      active && s.squadTabTextActive,
                      { fontSize: scaleText(squad.length >= 3 ? 9.5 : 10.5, textScale) },
                    ]}
                    numberOfLines={1}
                  >
                    {labAbilityShortName(m.abilityId)}
                  </Text>
                </TactilePressable>
              );
            })}
          </View>
        )}

        <LabFoeSets
          first={first}
          then={then}
          extraTraits={Math.max(0, first.length - foe.startTraits.length)}
          height={!then ? 36 : narrow ? 27 : 32}
        />
      </View>

      {isMulti ? (
        <LabEnemySquadStage
          squad={squad}
          activeIndex={safeIdx}
          size={foeSize}
          mode="shop"
          reduced={Boolean(reducedMotion)}
          onPressMember={idx => selectMember(idx)}
          testID="lab-shop-enemy-squad"
        />
      ) : (
        <EnemyAvatar enemy={foe.enemy} size={foeSize} mood="idle" animate={false} lightweight paperCutout showStandeeBase />
      )}
    </View>
  );
};

const s = StyleSheet.create({
  stall: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingTop: 12, paddingBottom: 6, width: '100%', maxWidth: 440, alignSelf: 'center' },
  middle: { flex: 1, minWidth: 0, alignItems: 'center', alignSelf: 'center', gap: 5 },
  sign: { alignItems: 'center', maxWidth: '100%', paddingHorizontal: 11, paddingTop: 2, paddingBottom: 3, borderRadius: 11, backgroundColor: SCENE_CREAM },
  eyebrowRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  next: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#6B5744' },
  nextBoss: { color: '#5B21B6' },
  counter: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#8C7355', fontVariant: ['tabular-nums'] },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center', marginTop: -1 },
  bubbleTouch: { alignSelf: 'stretch' },
  bubble: { alignSelf: 'stretch', backgroundColor: '#FFFDF7', borderRadius: 11, borderWidth: 2, borderColor: INK, paddingHorizontal: 9, paddingVertical: 5 },
  says: { fontFamily: BODY_FONT, fontWeight: '800', color: INK, textAlign: 'center' },
  lead: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
  number: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
  numberGood: { color: '#1C6B43' },
  tail: { position: 'absolute', right: -14.5, top: '50%', marginTop: -6 },
  squadTabs: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 3, maxWidth: '100%' },
  squadTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 22,
    paddingHorizontal: 7,
    borderRadius: 11,
    borderWidth: 1.5,
  },
  squadTabTight: {
    gap: 2,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
  },
  squadTabText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, flexShrink: 1 },
  squadTabTextActive: { color: '#FFFDF7' },
  sets: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap', gap: 5, paddingHorizontal: 7, paddingVertical: 4, borderRadius: 11, backgroundColor: SCENE_CREAM },
  extraBadge: { backgroundColor: '#FEE4E2', borderColor: '#B42318', borderWidth: 1.5, borderRadius: 7, paddingHorizontal: 5, paddingVertical: 1 },
  extraText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#B42318' },
});
