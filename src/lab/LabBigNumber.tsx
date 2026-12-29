/**
 * The Set's total, in the middle of the board, as big paper numerals that grow with every hit of the chain.
 *
 *   a hit     the number rolls up, is thrown bigger by what the hit was worth, rattles, and gets hotter
 *   the end   it slams down flat, rattles once more and stays just long enough to read
 *   after     it flies up to the "last Set" chip and leaves the board clear; a touch on the board sends it off at once
 *
 * One hero: nothing else in the fight tells the running total. It never takes a touch.
 */
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { G, Svg, Text as SvgText } from 'react-native-svg';
import type { Rect } from '@/fx/types';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import { BIG_NUMBER, COMBO, EASE, MS, SPRING, STAYS, exitMs, geometricShakeKeyframes } from '@/utils/motion';
import { bigHeat, bigKick, HEAT_PAPER, layoutNumerals, NUMERAL_MAX, numeralSize, rollValues, WHITE_HOT, type BigHeat, type BigNumberState } from './bigNumber';
import { seatsAbove } from './combo';
import { LabBigBurst } from './LabBigBurst';
import { LabComboGains, LabComboSeats } from './LabCombo';

const INK = '#2A1810';
const CAST = 'rgba(42, 24, 16, 0.34)';
/** Room around the numerals for the paper rim, the shadow and the tilt. */
const PAD = NUMERAL_MAX * 0.2;
const TALL = NUMERAL_MAX * 1.02 + PAD * 2;

/** Bottom to top: shadow, paper rim, ink, the darker paper's edge, the numeral. Whole layers, so a rim never covers its neighbour. */
const Numerals: React.FC<{ value: number; heat: BigHeat }> = memo(function Numerals({ value, heat }) {
  const { glyphs, width } = layoutNumerals(value);
  const w = width * NUMERAL_MAX + PAD * 2;
  const base = PAD + NUMERAL_MAX * 0.86;
  const layer = (key: string, dx: number, dy: number, stroke: number, color: (digit: number) => string) => (
    <G key={key}>
      {glyphs.map((g, i) => {
        const x = PAD + g.x * NUMERAL_MAX;
        const y = base + g.lift * NUMERAL_MAX;
        const paint = color(g.digit);
        return (
          <SvgText key={i} x={x + dx} y={y + dy} fontFamily={DISPLAY_FONT} fontWeight="900" fontSize={NUMERAL_MAX} textAnchor="middle"
            fill={paint} stroke={stroke > 0 ? paint : undefined} strokeWidth={stroke} strokeLinejoin="round"
            transform={`rotate(${g.tilt} ${x} ${y - NUMERAL_MAX * 0.36})`}>{g.char}</SvgText>
        );
      })}
    </G>
  );
  const paper = (digit: number) => (heat === 4 ? WHITE_HOT[digit % WHITE_HOT.length] : HEAT_PAPER[heat]);
  return (
    <Svg width={w} height={TALL}>
      {layer('cast', 5, 10, 25, () => CAST)}
      {layer('rim', 0, 3, 25, () => PAPER.stickerWhite)}
      {layer('ink', 0, 3, 11, () => INK)}
      {layer('under', 0, 5, 1, d => paper(d).under)}
      {layer('fill', 0, 0, 0, d => paper(d).fill)}
    </Svg>
  );
});

export interface LabBigNumberProps {
  state: BigNumberState;
  /** The board, in stage coordinates. */
  board: Rect;
  /** Where the number goes when it leaves. Read when it does, because the chip only appears at the end of the chain. */
  homeOf: () => Rect | null;
  /** The last slam hits the board. Not for a finishing blow: the slow motion shakes for itself. */
  onSlam: (heat: BigHeat) => void;
  /** It is home. */
  onLand: () => void;
  onGone: (id: number) => void;
  reduced: boolean;
}

export const LabBigNumber: React.FC<LabBigNumberProps> = memo(function LabBigNumber({ state, board, homeOf, onSlam, onLand, onGone, reduced }) {
  const { id, beat, total, coins, combo, share, final, best, ko, holdMs, leaving } = state;
  const heat = bigHeat(share);
  const wide = layoutNumerals(total).width * NUMERAL_MAX + PAD;
  const roomy = Math.max(1, Math.min(1.4, Math.min(board.w, board.h) / 420));
  const rest = Math.min((board.w * 0.8) / wide, (roomy * numeralSize(share)) / NUMERAL_MAX);
  /** However hard it is thrown, all of it stays on the board. */
  const mostKick = Math.max(1.08, board.w / (wide * rest));

  const half = 74 * roomy;
  /** Over the stats line a little, but never off the screen: on a phone on its side the board starts at the top edge. */
  const above = board.h / 2 + Math.min(20, board.y - 16);
  const seats = useMemo(() => seatsAbove(combo.places, board.w, above, half, roomy), [above, board.w, combo.places, half, roomy]);
  const color = combo.bad ? '#B42318' : combo.seats[combo.now]?.accent ?? '#F5B21A';

  const [shown, setShown] = useState(() => (reduced ? total : 0));
  const shownRef = useRef(shown);
  const lastTotal = useRef(0);
  const goneRef = useRef(false);

  const size = useSharedValue(rest);
  const kick = useSharedValue(reduced ? 1 : BIG_NUMBER.enterFrom);
  const flat = useSharedValue(0);
  const turn = useSharedValue(0);
  const rattle = useSharedValue(0);
  /** The items and the stats around it. They go first when it leaves. */
  const around = useSharedValue(reduced ? 0 : 1);
  const opacity = useSharedValue(reduced ? 0 : 1);
  const awayX = useSharedValue(0);
  const awayY = useSharedValue(0);
  const away = useSharedValue(1);

  // A hit.
  useEffect(() => {
    /** Less than nothing when somebody takes a price. */
    const change = total - lastTotal.current;
    const added = Math.max(0, change);
    const addedShare = total > 0 ? (share * added) / total : 0;
    lastTotal.current = total;

    if (reduced) {
      shownRef.current = total;
      setShown(total);
      size.value = rest;
      opacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      around.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      return;
    }

    const values = change !== 0 ? rollValues(shownRef.current, total, BIG_NUMBER.ticks) : [];
    const timers = values.map((v, i) => setTimeout(() => { shownRef.current = v; setShown(v); }, i * BIG_NUMBER.tickMs));

    size.value = withSpring(rest, SPRING.snappy);
    const throwTo = Math.min(mostKick, 1 + bigKick(addedShare));
    if (final) {
      // Thrown up, then slammed flat. The rattle starts on the frame it lands.
      const downAt = BIG_NUMBER.liftMs + BIG_NUMBER.dropMs;
      kick.value = withSequence(
        withTiming(Math.min(mostKick, BIG_NUMBER.slamTo), { duration: BIG_NUMBER.liftMs, easing: EASE.enter }),
        withTiming(0.94, { duration: BIG_NUMBER.dropMs, easing: EASE.impact }),
        withSpring(1, SPRING.lively),
      );
      flat.value = withDelay(downAt - 16, withSequence(withTiming(1, { duration: 32, easing: EASE.impact }), withSpring(0, SPRING.playful)));
      rattle.value = withDelay(downAt, shake(BIG_NUMBER.rattlePx[heat]));
      turn.value = withDelay(downAt, shake(BIG_NUMBER.rattleDeg[heat]));
      if (ko) away.value = withDelay(downAt + MS.quick, withTiming(BIG_NUMBER.koDrift, { duration: holdMs, easing: EASE.linear }));
      else timers.push(setTimeout(() => onSlam(heat), downAt));
    } else {
      kick.value = withSequence(withTiming(change < 0 ? BIG_NUMBER.priceTo : throwTo, { duration: BIG_NUMBER.liftMs, easing: EASE.enter }), withSpring(1, SPRING.lively));
      if (change !== 0) {
        const side = beat % 2 === 0 ? 1 : -1;
        rattle.value = shake(BIG_NUMBER.rattlePx[heat] * 0.6 * side);
        turn.value = shake(BIG_NUMBER.rattleDeg[heat] * side);
      }
    }
    return () => { timers.forEach(clearTimeout); };
    // One hit is one `beat`, and `final` can come later without one (Skip).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [beat, final, total, reduced]);

  const leave = useCallback(() => {
    if (goneRef.current) return;
    goneRef.current = true;
    const home = ko || reduced ? null : homeOf();
    const ms = exitMs(home ? MS.panel : MS.quick);
    around.value = withTiming(0, { duration: exitMs(MS.quick), easing: EASE.exitSoft, ...STAYS });
    if (home) {
      const cx = board.x + board.w / 2;
      const cy = board.y + board.h / 2;
      awayX.value = withTiming(home.x + home.w / 2 - cx, { duration: ms, easing: EASE.exitSoft });
      awayY.value = withTiming(home.y + home.h / 2 - cy, { duration: ms, easing: EASE.exit });
      away.value = withTiming(BIG_NUMBER.homeScale, { duration: ms, easing: EASE.exitSoft });
      opacity.value = withDelay(Math.round(ms * 0.7), withTiming(0, { duration: Math.round(ms * 0.3), easing: EASE.exitSoft }));
    } else {
      if (!reduced) away.value = withTiming(0.7, { duration: ms, easing: EASE.exitSoft });
      opacity.value = withTiming(0, { duration: ms, easing: EASE.exitSoft, ...STAYS });
    }
    goneTimer.current = setTimeout(() => { if (home) onLand(); onGone(id); }, ms);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board, homeOf, id, ko, onGone, onLand, reduced]);
  const goneTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const leaveRef = useRef(leave);
  leaveRef.current = leave;

  useEffect(() => {
    if (leaving) { leaveRef.current(); return; }
    if (!final) return;
    const t = setTimeout(() => leaveRef.current(), holdMs);
    return () => clearTimeout(t);
  }, [final, holdMs, leaving]);

  useEffect(() => () => {
    if (goneTimer.current) clearTimeout(goneTimer.current);
    [size, kick, flat, turn, rattle, around, opacity, awayX, awayY, away].forEach(cancelAnimation);
  }, [size, kick, flat, turn, rattle, around, opacity, awayX, awayY, away]);

  const whole = useAnimatedStyle(() => ({
    opacity: opacity.value,
    transform: [{ translateX: awayX.value }, { translateY: awayY.value }, { scale: away.value * size.value }],
  }));
  const thrown = useAnimatedStyle(() => ({
    transform: [
      { translateX: rattle.value }, { rotate: `${turn.value}deg` },
      { scaleX: kick.value * (1 + flat.value * 0.12) }, { scaleY: kick.value * (1 - flat.value * 0.16) },
    ],
  }));
  const beside = useAnimatedStyle(() => ({ opacity: around.value, transform: [{ translateY: reduced ? 0 : (1 - around.value) * COMBO.clearRise }] }));

  const burst = Math.max(NUMERAL_MAX * 2.1, layoutNumerals(total).width * NUMERAL_MAX * 1.12);
  const did = combo.seats.map(x => x.name).join(', ');
  return (
    <View pointerEvents="none" style={[s.board, { left: board.x, top: board.y, width: board.w, height: board.h }]}>
      <Animated.View style={[s.center, s.at, whole]}><LabBigBurst size={burst} heat={heat} beat={beat} final={final} color={color} added={total > 0 ? (share * combo.hit) / total : 0} reduced={reduced} /></Animated.View>
      <Animated.View style={[s.at, beside]} testID="lab-combo" accessibilityLabel={did ? `In order: ${did}` : undefined}>
        {/* Without movement the "defeated" banner is up at once, right where they sit. */}
        {!(ko && reduced) && <LabComboSeats combo={combo} seats={seats} boardW={board.w} reduced={reduced} />}
      </Animated.View>
      <Animated.View style={[s.center, whole]} testID="lab-chain-total" accessibilityLabel={`${total} damage${final ? '' : ' so far'}${best ? '. Your best Set' : ''}`}>
        <Animated.View style={[s.center, thrown]}><Numerals value={shown} heat={heat} /></Animated.View>
      </Animated.View>
      <Animated.View style={[s.below, { top: board.h / 2 + half * 0.8, width: Math.min(board.w - 8, 400 * roomy) }, beside]}>
        {best && <View style={s.best} testID="lab-chain-best"><Text style={s.bestText}>BEST SET!</Text></View>}
        <View style={s.gains}><LabComboGains coins={coins} gains={combo.gains} roomy={roomy} narrow={board.w < 350} reduced={reduced} /></View>
      </Animated.View>
    </View>
  );
});

const shake = (amp: number) =>
  withSequence(...geometricShakeKeyframes(ScreenShakeStorage.get() ? amp : 0, BIG_NUMBER.rattleLegs, BIG_NUMBER.rattleDecay).map((v, i) =>
    withTiming(v, { duration: i === 0 ? BIG_NUMBER.rattleFirstMs : BIG_NUMBER.rattleLegMs, easing: EASE.move })));

const s = StyleSheet.create({
  board: { position: 'absolute', alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  center: { alignItems: 'center', justifyContent: 'center' },
  at: { position: 'absolute', left: '50%', top: '50%' },
  below: { position: 'absolute', alignSelf: 'center', alignItems: 'center', gap: 5 },
  gains: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 5 },
  best: { paddingHorizontal: 13, paddingVertical: 2, borderRadius: 12, borderWidth: 2.5, borderColor: INK, borderBottomWidth: 5, backgroundColor: PAPER.goldLight, transform: [{ rotate: '-3deg' }] },
  bestText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 20, lineHeight: 25, color: INK },
});
