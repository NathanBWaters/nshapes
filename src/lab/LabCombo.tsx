/**
 * Around the big number: above it the items that made it, below it what they raised.
 *
 *   an item goes off   it flies out from behind the numerals to its own seat, big, with what it did; then it stays, small
 *   it goes off again  it jumps in its seat, and its sum goes up
 *   a stat goes up     a tag bubbles up under the number; if it goes up again the tag swells and counts on
 *
 * Seats are filled in order, left to right, so when the chain ends the Set can be read back as a sentence.
 */
import React, { memo, useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSequence, withSpring, withTiming } from 'react-native-reanimated';
import Icon from '@/components/Icon';
import { FighterAvatar } from '@/components/fighters';
import { CraftIcon, ItemArtIcon, PassiveArtIcon, WeaponArtIcon } from '@/components/papercraft';
import type { CharacterName } from '@/types';
import { PAPER } from '@/utils/colors';
import { DISPLAY_FONT } from '@/utils/fonts';
import { COMBO, EASE, MS, SPRING } from '@/utils/motion';
import { LAB_RELIC_MAP } from './catalog';
import { resolveLabItemArt } from './itemArt';
import type { ComboSeat, ComboState, Seat } from './combo';
import { growthLook } from './growth';
import type { LabGain } from './types';

const INK = '#2A1810';
const PRICE = '#B42318';

const ItemArt: React.FC<{ seat: ComboSeat; size: number }> = memo(function ItemArt({ seat, size }) {
  const [kind, id = ''] = seat.ref.split(':');
  if (kind === 'fighter') return <FighterAvatar character={id as CharacterName} size={Math.round(size * 1.12)} mood="idle" lightweight />;
  if (kind === 'weapon' || kind === 'relic' || kind === 'craft' || kind === 'dare' || kind === 'union') {
    const signatureArtId = kind === 'relic' ? LAB_RELIC_MAP.get(id)?.artId : undefined;
    const resolved = resolveLabItemArt(kind, id, seat.icon, signatureArtId);
    if (resolved.kind === 'weapon') return <WeaponArtIcon weaponId={resolved.id} fallbackIcon={seat.icon} size={size} color={seat.accent} />;
    if (resolved.kind === 'item') return <ItemArtIcon itemId={resolved.id} fallbackIcon={seat.icon} size={size} color={seat.accent} />;
    if (resolved.kind === 'passive') return <PassiveArtIcon passiveId={resolved.id} fallbackIcon={seat.icon} size={size} color={seat.accent} />;
    return <Icon name={resolved.name} size={Math.round(size * 0.9)} color={seat.accent} noShadow />;
  }
  return <Icon name={seat.icon} size={Math.round(size * 0.9)} color={seat.accent} noShadow />;
});

const SeatView: React.FC<{ seat: ComboSeat; at: Seat; now: boolean; say: string; bad: boolean; halfW: number; reduced: boolean }> = memo(function SeatView({ seat, at, now, say, bad, halfW, reduced }) {
  const out = useSharedValue(reduced ? 1 : 0);
  const scale = useSharedValue(reduced ? 1 : COMBO.from);
  useEffect(() => {
    if (!reduced) out.value = withTiming(1, { duration: COMBO.flyMs, easing: EASE.enter });
    return () => { cancelAnimation(out); cancelAnimation(scale); };
  }, [out, reduced, scale]);
  useEffect(() => {
    if (reduced) return;
    scale.value = now
      ? withSequence(withTiming(COMBO.popTo, { duration: COMBO.popMs, easing: EASE.enter }), withSpring(COMBO.nowScale, SPRING.lively))
      : withTiming(1, { duration: MS.feedback, easing: EASE.ui });
  }, [now, reduced, scale, seat.hits]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateX: at.x * out.value }, { translateY: at.y * out.value }, { scale: scale.value }] }));
  const { size } = at;
  const { did } = seat;
  /** A long word at the end of a row slides in, so all of it stays on the board. */
  const sayPx = Math.max(13, size * 0.29);
  const over = Math.abs(at.x) + ((say.length * sayPx * 0.62 + 22) / 2) * COMBO.nowScale - halfW;
  const inward = over > 0 ? (-Math.sign(at.x) * over) / COMBO.nowScale : 0;
  return (
    <Animated.View testID={`lab-combo-${seat.ref}`} accessible accessibilityLabel={`${seat.name}${seat.damage > 0 ? `, ${seat.damage} damage` : did ? `, ${did}` : ''}${seat.coins > 0 ? `, ${seat.coins} coins` : ''}`}
      style={[s.seat, { width: size, height: size, marginLeft: -size / 2, marginTop: -size / 2, zIndex: now ? 9 : 1 }, style]}>
      <View style={[s.tile, { borderRadius: size * 0.28, borderColor: now ? seat.accent : INK, borderWidth: now ? 3 : 2, borderBottomWidth: now ? 5 : 4 }]}>
        <ItemArt seat={seat} size={Math.round(size * 0.68)} />
      </View>
      {now && !!say
        ? <View style={[s.say, { backgroundColor: bad ? PRICE : seat.accent, top: -size * 0.3, transform: [{ translateX: inward }] }]}><Text style={[s.sayText, { fontSize: sayPx }]} numberOfLines={1}>{say}</Text></View>
        : !!did && <View style={[s.sum, { bottom: -size * 0.16 }]}><Text style={[s.sumText, { fontSize: Math.max(11.5, size * 0.24) }]} numberOfLines={1}>{did}</Text></View>}
    </Animated.View>
  );
});

export const LabComboSeats: React.FC<{ combo: ComboState; seats: readonly Seat[]; boardW: number; reduced: boolean }> = memo(function LabComboSeats({ combo, seats, boardW, reduced }) {
  return <>{combo.seats.map((seat, i) => seats[i] && <SeatView key={seat.ref} seat={seat} at={seats[i]} now={i === combo.now} say={combo.say} bad={combo.bad} halfW={boardW / 2} reduced={reduced} />)}</>;
});

const GainTag: React.FC<{ look: { label: string; unit: string; color: string }; amount: number; icon: React.ReactNode; size: number; tilt: number; tight: boolean; reduced: boolean; testID: string }> = memo(function GainTag({ look, amount, icon, size, tilt, tight, reduced, testID }) {
  const rise = useSharedValue(reduced ? 0 : COMBO.riseFrom);
  const scale = useSharedValue(reduced ? 1 : COMBO.gainFrom);
  useEffect(() => {
    if (!reduced) rise.value = withSpring(0, SPRING.lively);
    return () => { cancelAnimation(rise); cancelAnimation(scale); };
  }, [reduced, rise, scale]);
  useEffect(() => {
    if (!reduced) scale.value = withSequence(withTiming(COMBO.gainPop, { duration: COMBO.popMs, easing: EASE.enter }), withSpring(1, SPRING.playful));
  }, [amount, reduced, scale]);
  const style = useAnimatedStyle(() => ({ transform: [{ translateY: rise.value }, { scale: scale.value }, { rotate: `${tilt}deg` }] }));
  return (
    <Animated.View testID={testID} style={[s.gain, tight && s.tight, style]} accessible accessibilityLabel={`${look.label} up ${amount}${look.unit}`}>
      {icon}
      {!!look.label && <Text style={[s.gainText, { fontSize: size }]}>{look.label}</Text>}
      <Text style={[s.gainText, { fontSize: size + 2, color: look.color }]}>+{amount.toLocaleString('en-US')}{look.unit}</Text>
    </Animated.View>
  );
});

const COIN = { label: '', unit: '', color: '#8A4B0F' };
const TILTS = [-2, 1.5, -1, 2.5, -1.5, 1];

export const LabComboGains: React.FC<{ coins: number; gains: readonly LabGain[]; roomy: number; narrow: boolean; reduced: boolean }> = memo(function LabComboGains({ coins, gains, roomy, narrow, reduced }) {
  const size = (coins > 0 ? 1 : 0) + gains.length > 4 ? (narrow ? 12 : 14 * roomy) : 17 * roomy;
  return (
    <>
      {coins > 0 && <GainTag testID="lab-combo-coins" look={COIN} amount={coins} icon={<CraftIcon name="coin" size={size * 1.35} />} size={size} tilt={TILTS[0]} tight={narrow} reduced={reduced} />}
      {gains.map((g, i) => {
        const look = growthLook(g.id);
        return <GainTag key={g.id} testID={`lab-combo-gain-${g.id}`} look={look} amount={g.amount} icon={<Icon name={look.icon} size={size * 1.2} color={look.color} noShadow />} size={size} tilt={TILTS[(i + 1) % TILTS.length]} tight={narrow} reduced={reduced} />;
      })}
    </>
  );
});

const s = StyleSheet.create({
  seat: { position: 'absolute', left: '50%', top: '50%', alignItems: 'center', justifyContent: 'center' },
  tile: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: PAPER.stickerWhite },
  say: { position: 'absolute', paddingHorizontal: 8, borderRadius: 9, borderWidth: 2, borderColor: PAPER.stickerWhite },
  sayText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  sum: { position: 'absolute', paddingHorizontal: 5, borderRadius: 7, backgroundColor: INK },
  sumText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: '#FFFDF7', fontVariant: ['tabular-nums'] },
  gain: { zIndex: 1, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 9, paddingVertical: 2, borderRadius: 11, borderWidth: 2, borderBottomWidth: 4, borderColor: INK, backgroundColor: PAPER.stickerWhite },
  tight: { gap: 3, paddingHorizontal: 5, paddingVertical: 1 },
  gainText: { fontFamily: DISPLAY_FONT, fontWeight: '900', color: INK, fontVariant: ['tabular-nums'] },
});
