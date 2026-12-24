import React, { memo, useMemo } from 'react';
import { StyleSheet, View, type ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, type SharedValue } from 'react-native-reanimated';
import { Nb3Image } from '@/components/papercraft/Nb3Image';
import type { CharacterSockets, CosmeticSlot } from '@/rig/types';
import { DIE_CUT_KRAFT_EDGE } from '@/theme/storybookArtTokens';
import { LIVING, NO_KICK, pieceStyle, type LivingLayer } from './living';
import { ITEM, makePose } from './pose';
import type { HeroPart } from './types';
import { pieceOf, type WornDef, type WornItemId } from './wardrobe';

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

const Piece: React.FC<{ id: WornItemId; dye: number; layer: LivingLayer; look: ItemLook; unit: number; live?: LiveClock; still: readonly number[] }> = ({ id, dye, layer, look, unit, live, still }) => {
  const art = pieceOf(id, layer.art), { w, h } = art;
  const rim = look === 'rim' || look === 'kraft';
  if (rim && (!art.rim || layer.from !== undefined)) return null;
  const pad = rim ? art.rimPad ?? 0 : 0, cut = layer.from ?? 0;
  const box: ViewStyle = { position: 'absolute', left: (layer.at[0] - w / 2) * unit, top: (layer.at[1] - h / 2) * unit, width: w * unit, height: h * unit };
  const picture = (
    <Nb3Image
      source={rim && art.rim ? art.rim : (dye > 0 && art.dyed?.[dye - 1]) || art.src} resizeMode="stretch" silhouette={look === 'dark'} tintColor={look === 'kraft' ? DIE_CUT_KRAFT_EDGE : undefined}
      style={{ position: 'absolute', left: -pad * unit, top: (-pad - cut * h) * unit, width: (w + pad * 2) * unit, height: (h + pad * 2) * unit }}
    />
  );
  const inner = cut ? <View style={{ position: 'absolute', left: 0, top: cut * h * unit, width: w * unit, height: (1 - cut) * h * unit, overflow: 'hidden' }}>{picture}</View> : picture;
  if (live && (layer.move || layer.kick || layer.when)) return <Moving live={live} layer={layer} w={w} h={h} unit={unit} box={box}>{inner}</Moving>;
  return <View pointerEvents="none" style={[box, pieceStyle(still, layer, w, h, unit)]}>{inner}</View>;
};

export type WornPart = 'behind' | 'front' | NonNullable<LivingLayer['on']>;
const partOf = (l: LivingLayer): WornPart => l.on ?? (l.behind ? 'behind' : 'front');
export interface LivingItemProps { id: WornItemId; def: WornDef; /** Which of its colours; 0 is the painted one. */ dye?: number; look: ItemLook; part: WornPart; worn: Worn; unit: number; live?: LiveClock; still: readonly number[]; thumb?: boolean; }

/** The pieces of an item that ride on one part of the hero. Coordinates start at the point where it is worn. */
export const LivingItem: React.FC<LivingItemProps> = memo(function LivingItem({ id, def, dye = 0, look, part, worn, unit, live, still, thumb = false }) {
  if (look === 'back' || look === 'backEdge') return null;
  const layers = (thumb && def.thumb) || def.layers;
  const size = unit * worn.scale * (thumb ? 1 : def.size ?? 1);
  return (
    <View pointerEvents="none" style={FILL}>
      <View style={{ position: 'absolute', left: worn.x * unit, top: worn.y * unit, width: 0, height: 0, transform: [{ rotate: `${worn.turn}deg` }] }}>
        {layers.map((layer, i) => (partOf(layer) === part ? <Piece key={i} id={id} dye={dye} layer={layer} look={look} unit={size} live={live} still={still} /> : null))}
      </View>
    </View>
  );
});

/** A sleeve sits on the top of an arm and points the way the arm does. */
export function sleeveAt(arm: HeroPart): Worn {
  const [, , w, h] = arm.box, dx = arm.tip[0] - arm.joint[0], dy = arm.tip[1] - arm.joint[1];
  const thick = (w - Math.abs(dx) + h - Math.abs(dy)) / 2 + 0.7;
  return { x: arm.joint[0], y: arm.joint[1], scale: (thick * 1.42) / 12, turn: (Math.atan2(-dx, dy) * 180) / Math.PI };
}

const THUMB_LOOKS = ['kraft', 'rim', 'paint'] as const, THUMB_PARTS = ['behind', 'front', 'collar'] as const;

/** The item by itself, caught in the middle of its joke. */
export const LivingItemThumb: React.FC<{ id: WornItemId; def: WornDef; dye?: number; size: number }> = memo(function LivingItemThumb({ id, def, dye = 0, size }) {
  const { still, fit } = useMemo(() => {
    const pose = makePose(), layers = (def.thumb ?? def.layers).filter((l) => l.on === undefined || l.on === 'collar');
    pose[ITEM.time] = id in LIVING ? 0.9 : 0; pose[ITEM.glad] = 1; pose[ITEM.kick] = id === 'birthday_cake' || !(id in LIVING) ? NO_KICK : 0.42;
    let x0 = 99, x1 = -99, y0 = 99, y1 = -99;
    for (const l of layers) {
      const { w, h } = pieceOf(id, l.art), up = l.kick && id in LIVING && (l.kick[0] === 'hop' || l.kick[0] === 'flip') ? l.kick[1] * 0.75 : 0, x = l.at[0] + (l.flip && l.pin ? (2 * l.pin[0] - 1) * w : 0);
      x0 = Math.min(x0, x - w / 2); x1 = Math.max(x1, x + w / 2); y0 = Math.min(y0, l.at[1] - h / 2 - up); y1 = Math.max(y1, l.at[1] + h / 2);
    }
    const scale = 94 / Math.max(x1 - x0, y1 - y0);
    return { still: pose, fit: { x: 50 - ((x0 + x1) / 2) * scale, y: 50 - ((y0 + y1) / 2) * scale, scale, turn: 0 } as Worn };
  }, [id, def]);
  return (
    <View style={{ width: size, height: size }} pointerEvents="none">
      {THUMB_LOOKS.map((look) => THUMB_PARTS.map((part) => <LivingItem key={look + part} id={id} def={def} dye={dye} look={look} part={part} thumb worn={fit} unit={size / 100} still={still} />))}
    </View>
  );
});
