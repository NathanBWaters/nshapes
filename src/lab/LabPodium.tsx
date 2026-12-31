/**
 * The three weapons and items that dealt the most on this floor, on a podium. Third place lands, then second, then the
 * light goes on over an empty first place, and the best one is slammed onto it. What each of them dealt is written on its
 * step and counts up as it lands (who gets what: `credit.ts`).
 */
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { RollingNumber } from '@/components/RollingNumber';
import { CraftIcon } from '@/components/papercraft';
import { INK } from '@/components/ui';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ScreenFlashStorage, ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import { EASE, geometricShakeKeyframes, MS, SHAKE, SPRING, volumeScale, WIN_SCREEN as W, YOU_WIN } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import type { Credit } from './credit';
import { LabBigBurst } from './LabBigBurst';
import { BurstMote, type BurstMoteSpec } from './LabBurstMote';
import { labOwnedInfo, LabItemPicture, type LabItemInfo } from './LabItemCard';
import type { LabRunState } from './types';
import type { WinShow } from './winShow';

/** By the room the screen has. `steps` is how much higher each place stands than the last one. */
export type PodiumSize = 'tight' | 'snug' | 'roomy' | 'grand';
const SIZE = {
  tight: { art: [38, 38, 38], steps: [9, 4, 0], amount: [18, 15.5, 15.5], name: 11.5, top: 8, burst: 78, crown: 22 },
  snug: { art: [48, 44, 44], steps: [22, 10, 0], amount: [20, 16, 16], name: 12, top: 14, burst: 88, crown: 25 },
  roomy: { art: [56, 48, 48], steps: [28, 13, 0], amount: [23, 18, 18], name: 12.5, top: 18, burst: 106, crown: 30 },
  grand: { art: [84, 56, 56], steps: [36, 17, 0], amount: [27, 20, 20], name: 13.5, top: 24, burst: 146, crown: 38 },
} as const satisfies Record<PodiumSize, { art: readonly (84 | 56 | 48 | 44 | 38)[]; steps: readonly number[]; amount: readonly number[]; name: number; top: number; burst: number; crown: number }>;

const STEP = [
  { fill: '#FFCB3D', lip: '#C98A12', light: '#FFE38A' },
  { fill: '#DDE4EB', lip: '#97A5B4', light: '#F4F8FB' },
  { fill: '#EBB98B', lip: '#B4733F', light: '#F8D9BB' },
] as const;
const PLACE = ['Best', 'Second', 'Third'] as const;

/** Stars and gems, no coins: those belong to the purse. */
const MOTES: readonly BurstMoteSpec[] = [
  { id: 0, dx: -142, dy: 34, arcLift: 92, spinDeg: -240, delayMs: 0, size: 20, kind: 'star', color: '#FACC15' },
  { id: 1, dx: -108, dy: -34, arcLift: 84, spinDeg: 180, delayMs: 12, size: 17, kind: 'gem', color: '#38BDF8' },
  { id: 2, dx: -76, dy: -78, arcLift: 70, spinDeg: -200, delayMs: 0, size: 19, kind: 'star', color: '#FEF08A' },
  { id: 3, dx: -34, dy: -104, arcLift: 64, spinDeg: 220, delayMs: 16, size: 17, kind: 'gem', color: '#FB7185' },
  { id: 4, dx: 12, dy: -122, arcLift: 58, spinDeg: -160, delayMs: 0, size: 22, kind: 'star', color: '#FACC15' },
  { id: 5, dx: 46, dy: -96, arcLift: 66, spinDeg: 240, delayMs: 20, size: 17, kind: 'gem', color: '#C084FC' },
  { id: 6, dx: 84, dy: -70, arcLift: 72, spinDeg: -210, delayMs: 0, size: 19, kind: 'star', color: '#FEF08A' },
  { id: 7, dx: 114, dy: -26, arcLift: 86, spinDeg: 190, delayMs: 12, size: 17, kind: 'gem', color: '#4ADE80' },
  { id: 8, dx: 146, dy: 30, arcLift: 94, spinDeg: -250, delayMs: 0, size: 20, kind: 'star', color: '#FACC15' },
  { id: 9, dx: -90, dy: 60, arcLift: 104, spinDeg: 160, delayMs: 28, size: 15, kind: 'star', color: '#FFFFFF' },
  { id: 10, dx: 92, dy: 58, arcLift: 102, spinDeg: -170, delayMs: 28, size: 15, kind: 'star', color: '#FFFFFF' },
];

interface Placed { place: number; ref: string; damage: number; item: LabItemInfo }

const Column: React.FC<{ of: Placed; size: PodiumSize; show: WinShow; play: boolean; alone: boolean; lines: 1 | 2 }> = memo(function Column({ of, size, show, play, alone, lines }) {
  const { place, item, damage } = of;
  const best = place === 0;
  const look = SIZE[size];
  const textScale = useTextScale();
  const landsAt = show.places[place];
  const amountPx = scaleText(look.amount[place], textScale), namePx = scaleText(look.name, textScale);
  const height = Math.round(amountPx * 1.18 + namePx * 1.16 * lines + (size === 'tight' ? 11 : 14) + (alone ? 0 : look.steps[place]));

  const art = look.art[place];

  /** 0: under the floor, 1: standing. */
  const step = useSharedValue(play ? 0 : 1);
  const shown = useSharedValue(play ? 0 : 1);
  const y = useSharedValue(0);
  const big = useSharedValue(1);
  /** 1 is upright, less is flatter and wider. */
  const squash = useSharedValue(1);
  const crown = useSharedValue(play ? 0 : 1);
  const hop = useSharedValue(0);
  const [count, setCount] = useState(play ? 0 : damage);
  /** Lit a moment before the slam, and it hits with it. */
  const [light, setLight] = useState<0 | 1 | 2>(play ? 0 : 2);
  const [thrown, setThrown] = useState(false);
  const landed = useRef(!play);

  useEffect(() => {
    const values = [step, shown, y, big, squash, crown, hop];
    values.forEach(cancelAnimation);
    if (landed.current) return;
    /** Somebody tapped: everybody stands at once, and the best one still gets its slam, now. */
    const hurry = !play;
    const at = hurry ? (best ? W.dropMs : 0) : landsAt;
    const land = () => { landed.current = true; setCount(damage); if (best) setThrown(true); };
    if (hurry && !best) { step.value = 1; shown.value = 1; y.value = 0; squash.value = 1; hop.value = 0; land(); return; }
    const drop = at - W.dropMs;
    const timers = [setTimeout(land, at)];
    step.value = hurry ? 1 : withDelay(best ? show.hush : Math.max(0, landsAt - W.dropMs - W.riseMs), withTiming(1, { duration: best ? W.hushMs - W.dropMs : W.riseMs, easing: best ? EASE.move : EASE.enter }));
    shown.value = withDelay(drop, withTiming(1, { duration: YOU_WIN.showMs, easing: EASE.ui }));
    squash.value = withDelay(at, withSequence(withTiming(best ? W.bestSquash : W.squash, { duration: SHAKE.firstLegMs, easing: EASE.enter }), withSpring(1, SPRING.playful)));
    if (best) {
      big.value = W.bestFrom;
      big.value = withDelay(drop, withSequence(withTiming(W.bestHit, { duration: W.dropMs, easing: EASE.impact }), withDelay(W.bestHoldMs, withSpring(1, SPRING.lively))));
      crown.value = withDelay(at + W.crownAfterMs, withSpring(1, SPRING.lively));
      if (hurry) setLight(2);
      else timers.push(setTimeout(() => setLight(1), show.hush), setTimeout(() => setLight(2), at - YOU_WIN.burstLeadMs));
    } else {
      y.value = W.dropPx;
      y.value = withDelay(drop, withTiming(0, { duration: W.dropMs, easing: EASE.impact }));
      hop.value = withDelay(show.places[0], withSequence(withTiming(-W.neighbourHop, { duration: MS.feedback, easing: EASE.enter }), withSpring(0, SPRING.lively)));
    }
    return () => { timers.forEach(clearTimeout); values.forEach(cancelAnimation); };
    // It plays once, and again only when somebody taps to be done with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [play]);

  const stepStyle = useAnimatedStyle(() => ({ transform: [{ translateY: (1 - step.value) * (height + 8) }] }));
  const artStyle = useAnimatedStyle(() => {
    const v = volumeScale(squash.value);
    return { opacity: shown.value, transform: [{ translateY: y.value + hop.value + (1 - squash.value) * 16 - (big.value - 1) * art * 0.5 }, { scaleX: v.scaleX * big.value }, { scaleY: v.scaleY * big.value }] };
  });
  const wordsStyle = useAnimatedStyle(() => ({ opacity: shown.value }));
  const crownStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, crown.value * 3), transform: [{ translateY: (1 - crown.value) * W.crownFromPx }, { rotate: `${-10 - (1 - crown.value) * 26}deg` }] }));
  return (
    <View style={[s.column, best && s.columnBest]} testID={`lab-best-${place + 1}`} accessible accessibilityLabel={`${PLACE[place]}: ${item.name}, ${damage.toLocaleString('en-US')} damage`}>
      {/* Behind the step, so that what is written there stays readable. */}
      {best && light > 0 && <View pointerEvents="none" style={[s.light, { height: art + 6 }]}><LabBigBurst size={look.burst} heat={0} beat={light} final={light === 2} color={item.accent} added={0.2} reduced={!play && !thrown} /></View>}
      <View style={[s.on, { height: art + 6 }]}>
        <Animated.View style={artStyle}><LabItemPicture item={item} size={art} /></Animated.View>
        {best && <Animated.View pointerEvents="none" style={[s.crown, { top: -look.crown * 0.62 }, crownStyle]}><CraftIcon name="crown" size={look.crown} /></Animated.View>}
        {best && thrown && <View pointerEvents="none" style={s.motes}>{MOTES.map(m => <BurstMote key={m.id} spec={m} active reduced={false} />)}</View>}
      </View>
      <View style={[s.clip, { height }]}>
        <Animated.View style={[s.step, { height: height + 8, backgroundColor: STEP[place].fill, borderColor: STEP[place].lip }, stepStyle]}>
          <View style={[s.edge, { backgroundColor: STEP[place].light }]} />
          {/* Whose step it is stays a secret until they stand on it. */}
          <Animated.View style={wordsStyle}>
            <RollingNumber testID={`lab-best-${place + 1}-damage`} value={count} format={n => Math.round(n).toLocaleString('en-US')} durationMs={best ? W.bestCountMs : W.countMs} popOnChange={best}
              style={StyleSheet.flatten([s.amount, { fontSize: amountPx, lineHeight: amountPx * 1.18 }])} />
            <Text style={[s.name, { fontSize: namePx, lineHeight: namePx * 1.16 }]} numberOfLines={lines}>{item.name}</Text>
          </Animated.View>
        </Animated.View>
      </View>
    </View>
  );
});

/** Which of them can be shown: something that is in no list any more has no picture. */
export const podiumOf = (run: LabRunState, best: readonly Credit[]): Placed[] => best
  .flatMap(({ ref, damage }) => { const own = labOwnedInfo(run, ref); return own ? [{ ref, damage, item: own.item }] : []; })
  .slice(0, 3).map((x, place) => ({ ...x, place }));

export const LabPodium: React.FC<{ placed: readonly Placed[]; size: PodiumSize; show: WinShow; play: boolean }> = memo(function LabPodium({ placed, size, show, play }) {
  const textScale = useTextScale();
  const screenW = useWindowDimensions().width;
  const shake = useSharedValue(0);
  const [w, setW] = useState(0);
  /** A name that is too long for its step gives all three a second line, so the steps keep their order. */
  const step = Math.min(148, ((w || Math.min(440, screenW) - 28) - 5 * (placed.length - 1)) / placed.length) - 14;
  const lines = placed.some(x => x.item.name.length * scaleText(SIZE[size].name, textScale) * 0.62 > step) ? 2 : 1;
  const order = useMemo(() => (placed.length === 3 ? [placed[1], placed[0], placed[2]] : placed.length === 2 ? [placed[1], placed[0]] : [...placed]), [placed]);
  useEffect(() => {
    if (!play || !ScreenShakeStorage.get()) return;
    const legs = geometricShakeKeyframes(W.shakePx, 5);
    shake.value = withDelay(show.places[0], withSequence(...legs.map((x, i) => withTiming(x, { duration: i === 0 ? SHAKE.firstLegMs : SHAKE.legMs, easing: EASE.ui }))));
    return () => { cancelAnimation(shake); shake.value = 0; };
  }, [play, shake, show]);
  /** The ground is laid out from the middle when the purse is full: nothing waits on an empty floor. */
  const ground = useSharedValue(play ? 0 : 1);
  useEffect(() => {
    if (!play) { ground.value = 1; return; }
    ground.value = withDelay(show.purse, withTiming(1, { duration: MS.quick, easing: EASE.enter }));
    return () => cancelAnimation(ground);
  }, [play, ground, show.purse]);
  /** The breath before the best one: the lights go out, one empty place stays lit, and the hit brings them back. */
  const night = useSharedValue(0);
  useEffect(() => {
    if (!play || !ScreenFlashStorage.get()) return;
    night.value = withDelay(show.hush, withSequence(
      withTiming(W.night, { duration: W.nightMs, easing: EASE.ui }),
      withDelay(show.places[0] - show.hush - W.nightMs, withTiming(0, { duration: W.dawnMs, easing: EASE.enter })),
    ));
    return () => { cancelAnimation(night); night.value = 0; };
  }, [play, night, show]);
  const nightStyle = useAnimatedStyle(() => ({ opacity: night.value }));
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: shake.value }] }));
  const groundStyle = useAnimatedStyle(() => ({ opacity: Math.min(1, ground.value * 4), transform: [{ scaleX: 0.3 + ground.value * 0.7 }] }));
  const titleStyle = useAnimatedStyle(() => ({ opacity: ground.value }));
  return (
    <View testID="lab-win-best" style={{ paddingTop: SIZE[size].top }} onLayout={e => setW(e.nativeEvent.layout.width)}>
      <Animated.Text style={[s.title, { fontSize: scaleText(14.5, textScale) }, titleStyle]} accessibilityRole="header">Damage by item</Animated.Text>
      <Animated.View style={style}>
        <View style={s.columns}>
          {play && <Animated.View pointerEvents="none" style={[s.night, nightStyle]} />}
          {order.map(x => <Column key={x.ref} of={x} size={size} show={show} play={play} alone={placed.length === 1} lines={lines} />)}
        </View>
        <Animated.View style={[s.floor, groundStyle]} />
      </Animated.View>
    </View>
  );
});

const s = StyleSheet.create({
  /** In the free corner over the second place, so it costs no room. */
  title: { position: 'absolute', left: 2, top: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK },
  columns: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'center', gap: 5 },
  column: { flex: 1, maxWidth: 148, minWidth: 0 },
  columnBest: { zIndex: 2 },
  /** Far past the edges of the screen: the stage above and the button below lie over it. */
  night: { position: 'absolute', zIndex: 1, left: -700, right: -700, top: -300, bottom: -1200, backgroundColor: '#1E1130' },
  on: { alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  light: { position: 'absolute', left: 0, right: 0, top: 0 },
  crown: { position: 'absolute' },
  motes: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  clip: { overflow: 'hidden' },
  step: { alignItems: 'center', paddingTop: 7, paddingHorizontal: 5, borderTopLeftRadius: 12, borderTopRightRadius: 12, borderWidth: 2, borderBottomWidth: 0 },
  edge: { position: 'absolute', left: 8, right: 8, top: 2, height: 3, borderRadius: 2 },
  amount: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, textAlign: 'center' },
  name: { fontFamily: DISPLAY_FONT, fontWeight: '800', color: '#4A3626', textAlign: 'center' },
  floor: { height: 6, borderRadius: 4, backgroundColor: '#8A6239', marginHorizontal: -4 },
});
