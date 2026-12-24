/**
 * The Set's total, in the middle of the board, as big paper numerals that grow with every hit of the chain.
 *
 *   a hit     the number rolls up, is thrown bigger by what the hit was worth, rattles, and gets hotter
 *   the end   it slams down flat, rattles once more and stays just long enough to read
 *   after     it flies up to the "last Set" chip and leaves the board clear; a touch on the board sends it off at once
 *
 * One hero: nothing else in the fight tells the running total. It never takes a touch.
 */
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withDelay, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import { G, Svg, Text as SvgText } from 'react-native-svg';
import { CraftIcon } from '@/components/papercraft';
import { LayeredStarSvg } from '@/fx/fxShared';
import type { Rect } from '@/fx/types';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { ScreenShakeStorage } from '@/utils/fxSettingsStorage';
import { BIG_NUMBER, EASE, MS, SPRING, STAYS, exitMs, geometricShakeKeyframes } from '@/utils/motion';
import { bigHeat, bigKick, HEAT_PAPER, layoutNumerals, NUMERAL_MAX, numeralSize, rollValues, WHITE_HOT, type BigHeat, type BigNumberState } from './bigNumber';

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

/** A sunburst of cut paper behind the number: without it the numerals drown among the scraps flying over the board. */
const Burst: React.FC<{ size: number; heat: BigHeat }> = memo(function Burst({ size, heat }) {
  const r = size / 2 - 6;
  const spikes = 12 + heat;
  return (
    <LayeredStarSvg width={size} tiers={[
      { spikes, outer: r, inner: r * 0.74, fill: PAPER.stickerWhite, stroke: INK, strokeWidth: 1.6, shadow: [4, 6, CAST] },
      { spikes, outer: r * 0.9, inner: r * 0.66, fill: heat >= 4 ? PAPER.goldLight : heat === 3 ? PAPER.lavenderBanner : heat === 2 ? '#FFD9A8' : heat === 1 ? '#FFE7B8' : PAPER.cream },
    ]} />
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
  /** Something else has the screen (the treasure chest). */
  covered: boolean;
  reduced: boolean;
}

export const LabBigNumber: React.FC<LabBigNumberProps> = memo(function LabBigNumber({ state, board, homeOf, onSlam, onLand, onGone, covered, reduced }) {
  const { id, beat, total, coins, share, final, best, ko, holdMs, leaving } = state;
  const heat = bigHeat(share);
  const wide = layoutNumerals(total).width * NUMERAL_MAX + PAD;
  const roomy = Math.max(1, Math.min(1.4, Math.min(board.w, board.h) / 420));
  const rest = Math.min((board.w * 0.8) / wide, (roomy * numeralSize(share)) / NUMERAL_MAX);
  /** However hard it is thrown, all of it stays on the board. */
  const mostKick = Math.max(1.08, board.w / (wide * rest));

  const [shown, setShown] = useState(() => (reduced ? total : 0));
  const shownRef = useRef(shown);
  const lastTotal = useRef(0);
  const goneRef = useRef(false);

  const size = useSharedValue(rest);
  const kick = useSharedValue(reduced ? 1 : BIG_NUMBER.enterFrom);
  const flat = useSharedValue(0);
  const turn = useSharedValue(0);
  const rattle = useSharedValue(0);
  const spin = useSharedValue(0);
  const opacity = useSharedValue(reduced ? 0 : 1);
  const awayX = useSharedValue(0);
  const awayY = useSharedValue(0);
  const away = useSharedValue(1);

  // A hit.
  useEffect(() => {
    const added = Math.max(0, total - lastTotal.current);
    const addedShare = total > 0 ? (share * added) / total : 0;
    lastTotal.current = total;

    if (reduced) {
      shownRef.current = total;
      setShown(total);
      size.value = rest;
      opacity.value = withTiming(1, { duration: MS.feedback, easing: EASE.ui, ...STAYS });
      return;
    }

    const values = added > 0 ? rollValues(shownRef.current, total, BIG_NUMBER.ticks) : [];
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
      spin.value = withDelay(downAt, withSpring(beat * BIG_NUMBER.spinDeg + 14, SPRING.playful));
      if (ko) away.value = withDelay(downAt + MS.quick, withTiming(BIG_NUMBER.koDrift, { duration: holdMs, easing: EASE.linear }));
      else timers.push(setTimeout(() => onSlam(heat), downAt));
    } else {
      kick.value = withSequence(withTiming(throwTo, { duration: BIG_NUMBER.liftMs, easing: EASE.enter }), withSpring(1, SPRING.lively));
      if (added > 0) {
        const side = beat % 2 === 0 ? 1 : -1;
        rattle.value = shake(BIG_NUMBER.rattlePx[heat] * 0.6 * side);
        turn.value = shake(BIG_NUMBER.rattleDeg[heat] * side);
        spin.value = withSpring(beat * BIG_NUMBER.spinDeg, SPRING.playful);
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
    if (leaving || covered) { leaveRef.current(); return; }
    if (!final) return;
    const t = setTimeout(() => leaveRef.current(), holdMs);
    return () => clearTimeout(t);
  }, [covered, final, holdMs, leaving]);

  useEffect(() => () => {
    if (goneTimer.current) clearTimeout(goneTimer.current);
    [size, kick, flat, turn, rattle, spin, opacity, awayX, awayY, away].forEach(cancelAnimation);
  }, [size, kick, flat, turn, rattle, spin, opacity, awayX, awayY, away]);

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
  const spun = useAnimatedStyle(() => ({ transform: [{ rotate: `${spin.value}deg` }, { scale: 0.5 + kick.value * 0.5 }] }));

  const burst = Math.max(NUMERAL_MAX * 2.1, layoutNumerals(total).width * NUMERAL_MAX * 1.12);
  return (
    <View pointerEvents="none" style={[s.board, { left: board.x, top: board.y, width: board.w, height: board.h }]}>
      <Animated.View style={[s.center, whole]} testID="lab-chain-total" accessibilityLabel={`${total} damage${final ? '' : ' so far'}${best ? '. Your best Set' : ''}`}>
        <Animated.View style={[s.behind, { width: burst, height: burst, marginLeft: -burst / 2, marginTop: -burst / 2 }, spun]}><Burst size={burst} heat={heat} /></Animated.View>
        <Animated.View style={[s.center, thrown]}>
          {best && <View style={[s.tag, s.best]} testID="lab-chain-best"><Text style={s.tagText}>BEST SET!</Text></View>}
          <Numerals value={shown} heat={heat} />
          {coins > 0 && <View style={[s.tag, s.coins]}><CraftIcon name="coin" size={24} /><Text style={s.tagText}>+{coins}</Text></View>}
        </Animated.View>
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
  behind: { position: 'absolute', left: '50%', top: '50%' },
  tag: { position: 'absolute', flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 13, paddingVertical: 3, borderRadius: 12, borderWidth: 2.5, borderColor: INK, borderBottomWidth: 5, backgroundColor: PAPER.stickerWhite, zIndex: 2 },
  tagText: { fontFamily: DISPLAY_FONT, fontWeight: '900', fontSize: 22, lineHeight: 28, color: INK, fontVariant: ['tabular-nums'] },
  best: { top: -14, backgroundColor: PAPER.goldLight, transform: [{ rotate: '-4deg' }] },
  coins: { bottom: -14, transform: [{ rotate: '3deg' }] },
});
