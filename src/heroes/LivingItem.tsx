import React, { memo, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import type { CharacterSockets, CosmeticSlot } from '@/rig/types';
import { DIE_CUT_KRAFT_EDGE } from '@/theme/storybookArtTokens';
import { LIVING, artOf, pieceStyle, type LivingItemId, type LivingLayer } from './living';
import { ITEM, makePose } from './pose';

const FILL = StyleSheet.absoluteFill;
export type ItemLook = 'paint' | 'rim' | 'kraft' | 'dark' | 'back' | 'backEdge';
interface LiveClock { pose: SharedValue<number[]>; tick: SharedValue<number>; }

export interface Worn { x: number; y: number; scale: number; turn: number; }
/** Where an item is worn on this hero, and how much bigger or smaller than on the pattern. */
export function wornAt(slot: CosmeticSlot, s: CharacterSockets, torsoWidth: number): Worn {
  switch (slot) {
    case 'hat': return { x: s.hat.x, y: s.hat.y, scale: s.hat.bandWidth / 38, turn: 0 };
    case 'eyewear': return { x: s.eyes.x, y: s.eyes.y, scale: s.eyes.eyeSpan / 20, turn: s.eyes.angle ?? 0 };
    case 'neck': return { x: s.neck.x, y: s.neck.y, scale: s.neck.width / 40, turn: 0 };
    case 'outfit': return { x: 50, y: 74, scale: torsoWidth / 62, turn: 0 };
    case 'cape': return { x: 50, y: 57, scale: 1, turn: 0 };
    default: return { x: s.handR.x, y: s.handR.y, scale: 1, turn: 0 };
  }
}

const Moving: React.FC<{ live: LiveClock; layer: LivingLayer; w: number; h: number; unit: number; box: ViewStyle; children: React.ReactNode }> = ({ live, layer, w, h, unit, box, children }) => {
  const { pose, tick } = live;
  const style = useAnimatedStyle(() => (tick.value < 0 ? {} : pieceStyle(pose.value, layer, w, h, unit)), [layer, w, h, unit, pose, tick]);
  return <Animated.View pointerEvents="none" style={[box, style]}>{children}</Animated.View>;
};

const Piece: React.FC<{ id: LivingItemId; layer: LivingLayer; look: ItemLook; unit: number; live?: LiveClock; still: readonly number[] }> = ({ id, layer, look, unit, live, still }) => {
  const art = artOf(id, layer.art), { w, h } = art;
  const rim = look === 'rim' || look === 'kraft';
  if (rim && (!art.rim || layer.from !== undefined)) return null;
  const pad = rim ? art.rimPad ?? 0 : 0, cut = layer.from ?? 0;
  const box: ViewStyle = { position: 'absolute', left: (layer.at[0] - w / 2) * unit, top: (layer.at[1] - h / 2) * unit, width: w * unit, height: h * unit };
  const picture = (
    <Nb3Image
      source={rim && art.rim ? art.rim : art.src} resizeMode="stretch" silhouette={look === 'dark'} tintColor={look === 'kraft' ? DIE_CUT_KRAFT_EDGE : undefined}
      style={{ position: 'absolute', left: -pad * unit, top: (-pad - cut * h) * unit, width: (w + pad * 2) * unit, height: (h + pad * 2) * unit }}
    />
  );
  const inner = cut ? <View style={{ position: 'absolute', left: 0, top: cut * h * unit, width: w * unit, height: (1 - cut) * h * unit, overflow: 'hidden' }}>{picture}</View> : picture;
  if (live && (layer.move || layer.kick || layer.when)) return <Moving live={live} layer={layer} w={w} h={h} unit={unit} box={box}>{inner}</Moving>;
  return <View pointerEvents="none" style={[box, pieceStyle(still, layer, w, h, unit)]}>{inner}</View>;
};

export interface LivingItemProps { id: LivingItemId; look: ItemLook; part: 'behind' | 'front'; worn: Worn; unit: number; live?: LiveClock; still: readonly number[]; thumb?: boolean; }

/** One side of a living item, in front of the hero or behind. Coordinates start at the point where it is worn. */
export const LivingItem: React.FC<LivingItemProps> = memo(function LivingItem({ id, look, part, worn, unit, live, still, thumb = false }) {
  if (look === 'back' || look === 'backEdge') return null;
  const def = LIVING[id], layers = (thumb && def.thumb) || def.layers;
  const size = unit * worn.scale * (thumb ? 1 : def.size ?? 1);
  return (
    <View pointerEvents="none" style={FILL}>
      <View style={{ position: 'absolute', left: worn.x * unit, top: worn.y * unit, width: 0, height: 0, transform: [{ rotate: `${worn.turn}deg` }] }}>
        {layers.map((layer, i) => (Boolean(layer.behind) === (part === 'behind') ? <Piece key={i} id={id} layer={layer} look={look} unit={size} live={live} still={still} /> : null))}
      </View>
    </View>
  );
});

/** The item by itself, caught in the middle of its joke. */
export const LivingItemThumb: React.FC<{ id: LivingItemId; size: number }> = memo(function LivingItemThumb({ id, size }) {
  const { still, fit } = useMemo(() => {
    const pose = makePose(), layers = LIVING[id].thumb ?? LIVING[id].layers;
    pose[ITEM.time] = 0.9; pose[ITEM.glad] = 1; pose[ITEM.kick] = id === 'birthday_cake' ? 99 : 0.42;
    let x0 = 99, x1 = -99, y0 = 99, y1 = -99;
    for (const l of layers) {
      const { w, h } = artOf(id, l.art), up = l.kick && (l.kick[0] === 'hop' || l.kick[0] === 'flip') ? l.kick[1] * 0.75 : 0;
      x0 = Math.min(x0, l.at[0] - w / 2); x1 = Math.max(x1, l.at[0] + w / 2); y0 = Math.min(y0, l.at[1] - h / 2 - up); y1 = Math.max(y1, l.at[1] + h / 2);
    }
    const scale = 94 / Math.max(x1 - x0, y1 - y0);
    return { still: pose, fit: { x: 50 - ((x0 + x1) / 2) * scale, y: 50 - ((y0 + y1) / 2) * scale, scale, turn: 0 } as Worn };
  }, [id]);
  const unit = size / 100, common = { id, thumb: true, worn: fit, unit, still };
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      <LivingItem {...common} look="kraft" part="behind" /><LivingItem {...common} look="kraft" part="front" />
      <LivingItem {...common} look="rim" part="behind" /><LivingItem {...common} look="rim" part="front" />
      <LivingItem {...common} look="paint" part="behind" /><LivingItem {...common} look="paint" part="front" />
    </View>
  );
});
