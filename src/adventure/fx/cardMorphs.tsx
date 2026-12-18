/** Disney-Style Card Exit Shape Morphs across ALL 30 Synergy Graph Nodes. */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { IconName } from '@/components/Icon';
import { WeaponArtIcon } from '@/components/papercraft/nb3IconAssets';
import { resolveWeaponArtId } from '@/components/weapons/weaponMeta';
import type { Card, WeaponRarity } from '@/types';
import { getWeaponSynergyProfile, SYNERGY_ATTR_META } from '../data/synergy';
import { isCardCrackedSticky, isCardHazard, isCardMarked, isCardSticky, type BountyState } from '../engine/cardPredicates';
import type { RunEvent, SynergyAttrId } from '../types';

const INK = '#161412';
const CREAM = '#FFFDF5';

export interface CardMorphSpec { id: SynergyAttrId; label: string; icon: IconName; accent: string; bgTint: string }

const MORPH_TABLE: Record<SynergyAttrId, readonly [string, IconName, string, string]> = {
  burn: ['Flame', 'lorc/campfire', '#EA580C', '#FFEDD5'],
  destruction: ['Bomb', 'lorc/bright-explosion', '#DC2626', '#FEE2E2'],
  board_wipe: ['Board Wipe', 'skoll/nuclear-bomb', '#DC2626', '#FEE2E2'],
  board_power: ['Board Power', 'lorc/anvil-impact', '#A16207', '#FEF9C3'],
  sticky: ['Sticky', 'delapouite/sticky-boot', '#854D0E', '#FEF3C7'],
  marks: ['Target', 'lorc/archery-target', '#E11D48', '#FFE4E6'],
  coins: ['Gold Coin', 'lorc/crown-coin', '#D97706', '#FEF3C7'],
  links: ['Chain Link', 'lorc/linked-rings', '#0F766E', '#CCFBF1'],
  holo: ['Holo Prism', 'delapouite/sparkles', '#7C3AED', '#F3E8FF'],
  hints: ['Insight Bulb', 'lorc/light-bulb', '#CA8A04', '#FEF9C3'],
  vitality: ['Heart', 'lorc/shining-heart', '#BE123C', '#FFE4E6'],
  max_hearts: ['Max Heart', 'zeromancer/heart-plus', '#9F1239', '#FFE4E6'],
  evolutions: ['EVO Surge', 'lorc/crystal-shine', '#DF5A00', '#FFEDD5'],
  streaks: ['Surge Bolt', 'lorc/power-lightning', '#2563EB', '#DBEAFE'],
  time: ['Clock & Time', 'lorc/hourglass', '#0284C7', '#E0F2FE'],
  shields: ['Overshield', 'lorc/checked-shield', '#0EA5E9', '#E0F2FE'],
  hazards: ['Trap Break', 'lorc/time-bomb', '#991B1B', '#FEE2E2'],
  parries: ['Parry Shield', 'lorc/shield-reflect', '#0284C7', '#E0F2FE'],
  prism: ['Rainbow Star', 'lorc/rainbow-star', '#9333EA', '#F3E8FF'],
  echoes: ['Echo Wave', 'lorc/echo-ripples', '#6D28D9', '#EDE9FE'],
  field_size: ['Field Sprout', 'lorc/field', '#15803D', '#DCFCE7'],
  color_orange: ['Orange Sun', 'lorc/sun', '#DF5A00', '#FFEDD5'],
  color_blue: ['Blue Drop', 'sbed/water-drop', '#007ED9', '#E0F2FE'],
  color_purple: ['Purple Gem', 'lorc/crystal-shine', '#940E65', '#FCE7F3'],
  shape_circle: ['Circles', 'delapouite/plain-circle', '#0D9488', '#CCFBF1'],
  shape_triangle: ['Triangles', 'delapouite/triangle-target', '#4F46E5', '#E0E7FF'],
  shape_bolt: ['Bolts', 'sbed/electric', '#B45309', '#FEF3C7'],
  number_diff: ['1-2-3 Triad', 'delapouite/dice-six-faces-three', '#0891B2', '#CFFAFE'],
  number_same: ['Same Number', 'lorc/cubes', '#4338CA', '#E0E7FF'],
  shading: ['Shading', 'lorc/layered-armor', '#6D28D9', '#EDE9FE'],
};

export const SYNERGY_CARD_MORPHS = Object.fromEntries(
  (Object.entries(MORPH_TABLE) as [SynergyAttrId, readonly [string, IconName, string, string]][]).map(
    ([id, [label, icon, accent, bgTint]]) => [id, { id, label, icon, accent, bgTint }]
  )
) as Readonly<Record<SynergyAttrId, CardMorphSpec>>;

const EVENT_TYPE_MORPH: Partial<Record<RunEvent['type'], SynergyAttrId>> = {
  fire: 'burn', blast: 'destruction', laser: 'destruction', ricochet: 'destruction',
  board_wipe: 'board_wipe', wipe_cancelled: 'board_wipe', slot_empower: 'board_power', slot_drain: 'board_power',
  sticky_applied: 'sticky', sticky_stripped: 'sticky', pinata_break: 'marks',
  coins: 'coins', coins_spent: 'coins', overkill: 'coins', link: 'links', link_burst: 'links', links_snapped: 'links',
  holo_drained: 'holo', shield_gained: 'shields', shield_blocked: 'shields', hint: 'hints', heal: 'vitality',
  hot_streak_hit: 'streaks', time_gain: 'time', freeze: 'time', patience: 'time', trap_sprung: 'hazards', trap_defused: 'hazards',
  parry: 'parries', perfect_parry: 'parries', parry_skipped: 'parries', rainbow: 'prism', purity: 'prism', purity_max: 'prism',
  surge_hit: 'shading', shading_on: 'shading', shading_quenched: 'shading', echo: 'echoes', grow: 'field_size', shrink: 'field_size',
};

const TEXT_MORPH_RULES: readonly [readonly string[], SynergyAttrId][] = [
  [['wipe'], 'board_wipe'], [['slot', 'empower'], 'board_power'], [['sticky', 'tar'], 'sticky'],
  [['shading', 'quench'], 'shading'], [['max heart'], 'max_hearts'], [['shrink', 'compact', 'grow'], 'field_size'],
  [['burn', 'fire', 'ember'], 'burn'], [['bomb', 'blast', 'boom'], 'destruction'], [['coin', 'gold'], 'coins'],
  [['link', 'chain'], 'links'], [['holo'], 'holo'], [['shield', 'overshield'], 'shields'],
  [['time', 'clock', 'freeze', 'patience'], 'time'], [['hint'], 'hints'], [['heal'], 'vitality'],
  [['parry'], 'parries'], [['echo'], 'echoes'], [['prism', 'rainbow'], 'prism'], [['mark', 'target'], 'marks'],
];

export function resolveCardExitMorph(
  event: Pick<RunEvent, 'type' | 'text' | 'source'>, card?: Card | null, sourceWeaponId?: string | null, bounty?: BountyState | null
): SynergyAttrId | null {
  if (EVENT_TYPE_MORPH[event.type]) return EVENT_TYPE_MORPH[event.type]!;
  if (card) {
    if (card.onFire || card.hot) return 'burn';
    if (card.holo) return 'holo';
    if (isCardMarked(card, bounty)) return 'marks';
    if (isCardSticky(card) || isCardCrackedSticky(card)) return 'sticky';
    if ((card.bonusMoney ?? 0) > 0 || card.rusted) return 'coins';
    if (card.shackle) return 'links';
    if (card.isGiant) return 'field_size';
    if (card.goldenEgg) return 'holo';
    if ((card.keystoneCount ?? 0) > 0) return 'hints';
    if (isCardHazard(card)) return 'hazards';
  }
  const weaponId = sourceWeaponId ?? (event.source?.startsWith('weapon:') ? event.source.slice(7) : event.source?.includes(':') ? event.source.split(':')[1]?.split('#')[0] : null);
  if (weaponId) {
    const p = getWeaponSynergyProfile(weaponId);
    const primary = p.enables[0] ?? p.payoffs[0] ?? p.anti[0] ?? p.produces[0] ?? p.consumes[0] ?? p.amplifies?.[0];
    if (primary) return primary;
  }
  const text = (event.text ?? '').toLowerCase();
  return TEXT_MORPH_RULES.find(([words]) => words.some(w => text.includes(w)))?.[1] ?? null;
}

type ShapeDesc =
  | ['p', string, string, number?, string?, number?, 'round'?]
  | ['c', number, number, number, string, number?, string?, number?]
  | ['r', number, number, number, number, number, string, number?, string?]
  | ['g', string, string, number?, string?, number?]
  | ['l', number, number, number, number, string, number]
  | ['rot', string, readonly ShapeDesc[]];

const HEART_D = 'M40 69 C20 55 10 42 10 29 C10 18 18 11 28 11 C34 11 38 15 40 20 C42 15 46 11 52 11 C62 11 70 18 70 29 C70 42 60 55 40 69 Z';
const SHIELD_D = 'M40 8 L66 18 L63 45 C61 59 51 67 40 73 C29 67 19 59 17 45 L14 18 Z';

const GLYPH_SHAPES: Partial<Record<SynergyAttrId, readonly ShapeDesc[]>> = {
  burn: [
    ['p', 'M40 6 C54 20 66 34 62 52 C59 66 50 74 40 74 C27 74 16 64 17 48 C18 35 28 28 28 18 C34 22 36 14 40 6 Z', '#F97316', 4.5, INK],
    ['p', 'M41 24 C50 34 55 44 52 56 C49 65 44 69 39 69 C31 69 25 62 26 51 C27 42 35 35 41 24 Z', '#FACC15', 2.5, INK],
    ['p', 'M40 44 C45 50 47 56 44 63 C42 66 38 66 35 63 C32 58 34 51 40 44 Z', CREAM],
  ],
  destruction: [
    ['p', 'M46 22 C52 12 60 11 66 16', 'none', 5, INK, undefined, 'round'],
    ['p', 'M46 22 C52 12 60 11 66 16', 'none', 2.2, '#F59E0B', undefined, 'round'],
    ['g', '66,6 69,13 76,12 71,17 75,24 67,20 62,25 63,18 57,15 64,13', '#FFE033', 2, '#EA580C'],
    ['r', 34, 19, 14, 9, 3, '#57534E', 3.5, INK], ['c', 38, 49, 24, '#292524', 4.5, INK],
    ['p', 'M25 38 C28 32 34 30 39 30', 'none', 4.5, CREAM, 0.9, 'round'], ['c', 23, 46, 2.5, CREAM, undefined, undefined, 0.85],
  ],
  marks: [
    ['c', 40, 40, 28, CREAM, 4.5, INK], ['c', 40, 40, 21, '#EF4444', 3, INK], ['c', 40, 40, 12, CREAM, 2.8, INK], ['c', 40, 40, 5, '#DC2626'],
    ['l', 40, 6, 40, 20, INK, 4], ['l', 40, 60, 40, 74, INK, 4], ['l', 6, 40, 20, 40, INK, 4], ['l', 60, 40, 74, 40, INK, 4],
  ],
  coins: [['c', 40, 40, 30, '#F5B800', 4.5, INK], ['c', 40, 40, 21, '#FFE033', 3, '#B45309'], ['p', 'M32 30 L48 30 M40 24 L40 56', 'none', 4.5, '#B45309', undefined, 'round'], ['p', 'M24 25 L30 19', 'none', 4.5, CREAM, undefined, 'round']],
  links: [['rot', 'rotate(-32 40 40)', [['r', 10, 27, 34, 22, 11, 'none', 9.5, INK], ['r', 10, 27, 34, 22, 11, 'none', 4.5, '#14B8A6'], ['r', 36, 31, 34, 22, 11, 'none', 9.5, INK], ['r', 36, 31, 34, 22, 11, 'none', 4.5, '#2DD4BF']]]],
  holo: [['g', '40,6 50,30 74,40 50,50 40,74 30,50 6,40 30,30', '#A855F7', 4.5, INK], ['g', '40,16 46,34 64,40 46,46 40,64 34,46 16,40 34,34', '#38BDF8', undefined, undefined, 0.85], ['c', 40, 40, 7, CREAM]],
  hints: [['c', 40, 34, 21, '#FDE047', 4.5, INK], ['r', 30, 53, 20, 14, 4, '#94A3B8', 4, INK], ['p', 'M33 34 L40 24 L47 34', 'none', 3.5, '#B45309', undefined, 'round'], ['l', 40, 5, 40, 10, '#FACC15', 4], ['l', 14, 20, 19, 23, '#FACC15', 4], ['l', 66, 20, 61, 23, '#FACC15', 4]],
  vitality: [['p', HEART_D, '#F43F5E', 4.5, INK], ['p', 'M22 26 C22 21 26 19 30 19', 'none', 4, CREAM, undefined, 'round']],
  streaks: [['g', '46,6 16,44 37,44 31,74 64,34 43,34', '#38BDF8', 4.5, INK], ['g', '44,15 26,40 40,40 36,61 54,38 41,38', '#FFE033']],
  time: [['r', 16, 8, 48, 8, 4, '#0284C7', 4, INK], ['r', 16, 64, 48, 8, 4, '#0284C7', 4, INK], ['p', 'M22 16 L58 16 C58 30 46 36 44 40 C46 44 58 50 58 64 L22 64 C22 50 34 44 36 40 C34 36 22 30 22 16 Z', '#E0F2FE', 4.5, INK], ['g', '28,22 52,22 40,35', '#FACC15'], ['g', '28,59 52,59 40,47', '#F59E0B'], ['l', 40, 36, 40, 48, '#F59E0B', 3]],
  shields: [['p', SHIELD_D, '#38BDF8', 4.5, INK], ['p', 'M40 16 L58 23 L56 44 C54 53 47 60 40 65 C33 60 26 53 24 44 L22 23 Z', '#0284C7'], ['p', 'M28 40 L36 48 L53 31', 'none', 6, CREAM, undefined, 'round']],
  hazards: [['g', '40,8 70,64 10,64', '#EF4444', 4.5, INK], ['l', 40, 27, 40, 45, CREAM, 5.5], ['c', 40, 54, 3.5, CREAM], ['p', 'M26 32 L40 42 L56 30', 'none', 3.5, INK, undefined, 'round']],
  parries: [['p', SHIELD_D, '#F5B800', 4.5, INK], ['p', 'M40 16 L58 23 L56 44 C54 53 47 60 40 65 Z', '#FFE033'], ['p', 'M26 28 L50 20', 'none', 4, CREAM, 0.9, 'round']],
  prism: [['g', '40,6 49,29 74,31 54,47 60,72 40,58 20,72 26,47 6,31 31,29', '#C084FC', 4.5, INK], ['g', '40,14 46,32 64,34 40,42', '#F97316'], ['g', '40,42 64,34 51,48 55,64', '#38BDF8'], ['g', '40,42 25,64 29,48 16,34', '#F472B6'], ['c', 40, 40, 6, CREAM]],
  echoes: [['c', 40, 40, 28, 'none', 7, INK, 0.55], ['c', 40, 40, 28, 'none', 3.5, '#A78BFA'], ['c', 40, 40, 18, 'none', 7, INK], ['c', 40, 40, 18, 'none', 3.8, '#8B5CF6'], ['c', 40, 40, 8, '#EDE9FE', 3.5, INK]],
  board_wipe: [['g', '40,5 48,22 67,13 58,31 75,40 58,49 67,67 48,58 40,75 32,58 13,67 22,49 5,40 22,31 13,13 32,22', '#DC2626', 4, INK], ['c', 40, 40, 15, '#FFE033', 3.5, INK], ['c', 40, 40, 6, CREAM]],
  board_power: [['p', 'M12 28 L66 28 C66 40 56 45 48 47 L54 64 L22 64 L28 47 C18 45 12 38 12 28 Z', '#F59E0B', 4.5, INK], ['r', 18, 61, 40, 8, 3, '#B45309', 3.5, INK], ['l', 40, 10, 40, 22, '#FFE033', 4.5], ['l', 34, 16, 46, 16, '#FFE033', 4.5]],
  sticky: [['p', 'M40 9 C54 24 65 36 65 50 C65 64 54 73 40 73 C26 73 15 64 15 50 C15 36 26 24 40 9 Z', '#D97706', 4.5, INK], ['c', 33, 51, 6, '#FEF3C7', 2.8, INK], ['c', 47, 51, 6, '#FEF3C7', 2.8, INK], ['p', 'M27 36 C29 30 33 26 36 23', 'none', 4, CREAM, undefined, 'round']],
  max_hearts: [['p', HEART_D, '#BE123C', 4.5, INK], ['l', 40, 28, 40, 52, '#FFE033', 7], ['l', 28, 40, 52, 40, '#FFE033', 7]],
  color_orange: [['c', 40, 40, 21, '#DF5A00', 4.5, INK], ['c', 40, 40, 11, '#FDBA74'], ['l', 40, 6, 40, 14, INK, 5], ['l', 40, 66, 40, 74, INK, 5], ['l', 6, 40, 14, 40, INK, 5], ['l', 66, 40, 74, 40, INK, 5], ['l', 16, 16, 22, 22, '#DF5A00', 4.5], ['l', 58, 58, 64, 64, '#DF5A00', 4.5], ['l', 64, 16, 58, 22, '#DF5A00', 4.5], ['l', 22, 58, 16, 64, '#DF5A00', 4.5]],
  color_blue: [['p', 'M40 8 C54 27 64 38 64 51 C64 64 53 73 40 73 C27 73 16 64 16 51 C16 38 26 27 40 8 Z', '#007ED9', 4.5, INK], ['p', 'M27 47 C27 38 32 31 37 25', 'none', 4.5, '#E0F2FE', undefined, 'round'], ['c', 30, 56, 3.5, '#E0F2FE']],
  color_purple: [['g', '40,7 66,30 56,70 24,70 14,30', '#DB2777', 4.5, INK], ['g', '40,7 66,30 40,36 14,30', '#F472B6', 2.5, INK], ['g', '40,36 56,70 24,70', '#940E65', undefined, undefined, 0.85], ['l', 28, 24, 36, 17, CREAM, 3.5]],
  shape_circle: [['c', 40, 40, 28, '#14B8A6', 4.5, INK], ['c', 40, 40, 15, '#CCFBF1', 3.5, INK], ['p', 'M24 27 C28 21 34 19 40 19', 'none', 4, CREAM, undefined, 'round']],
  shape_triangle: [['g', '40,9 71,66 9,66', '#6366F1', 4.5, INK], ['g', '40,24 58,58 22,58', '#C7D2FE', 3, INK]],
  shape_bolt: [['g', '48,7 17,44 37,44 30,73 63,34 43,34', '#F59E0B', 4.5, INK], ['g', '45,17 27,39 40,39 36,59 53,38 41,38', '#FEF08A']],
  number_diff: [['r', 10, 10, 60, 60, 14, '#06B6D4', 4.5, INK], ['c', 25, 25, 6.5, CREAM, 3, INK], ['c', 40, 40, 6.5, CREAM, 3, INK], ['c', 55, 55, 6.5, CREAM, 3, INK]],
  number_same: [['r', 10, 34, 26, 26, 5, '#6366F1', 4, INK], ['r', 44, 34, 26, 26, 5, '#6366F1', 4, INK], ['r', 27, 14, 26, 26, 5, '#A5B4FC', 4, INK], ['c', 40, 27, 4, CREAM]],
  shading: [['r', 12, 12, 56, 56, 14, '#EDE9FE', 4.5, INK], ['p', 'M16 26 L64 26 M16 40 L64 40 M16 54 L64 54', 'none', 6, '#7C3AED', undefined, 'round'], ['r', 12, 12, 56, 56, 14, 'none', 4.5, INK]],
};

const renderShape = (s: ShapeDesc, key: number): React.ReactNode => {
  switch (s[0]) {
    case 'p': return <Path key={key} d={s[1]} fill={s[2]} stroke={s[4]} strokeWidth={s[3]} opacity={s[5]} strokeLinecap={s[6]} strokeLinejoin={s[4] ? 'round' : undefined} />;
    case 'c': return <Circle key={key} cx={s[1]} cy={s[2]} r={s[3]} fill={s[4]} stroke={s[6]} strokeWidth={s[5]} opacity={s[7]} />;
    case 'r': return <Rect key={key} x={s[1]} y={s[2]} width={s[3]} height={s[4]} rx={s[5]} fill={s[6]} stroke={s[8]} strokeWidth={s[7]} />;
    case 'g': return <Polygon key={key} points={s[1]} fill={s[2]} stroke={s[4]} strokeWidth={s[3]} opacity={s[5]} strokeLinejoin={s[4] ? 'round' : undefined} />;
    case 'l': return <Line key={key} x1={s[1]} y1={s[2]} x2={s[3]} y2={s[4]} stroke={s[5]} strokeWidth={s[6]} strokeLinecap="round" />;
    case 'rot': return <G key={key} transform={s[1]}>{s[2].map((c, i) => renderShape(c, i))}</G>;
  }
};

export const CardMorphGlyph: React.FC<{ synergy: SynergyAttrId; size: number; weaponName?: string | null; weaponRarity?: WeaponRarity }> = ({
  synergy, size, weaponName,
}) => {
  const artWeaponId = resolveWeaponArtId(weaponName);
  if (artWeaponId) {
    return (
      <View pointerEvents="none" style={{ width: size, height: size }}>
        <WeaponArtIcon weaponId={artWeaponId} size={size} />
      </View>
    );
  }
  const shapes = GLYPH_SHAPES[synergy];
  if (shapes) return <Svg width={size} height={size} viewBox="0 0 80 80">{shapes.map((s, i) => renderShape(s, i))}</Svg>;
  const accent = SYNERGY_CARD_MORPHS[synergy]?.accent ?? SYNERGY_ATTR_META[synergy].color;
  return (
    <Svg width={size} height={size} viewBox="0 0 80 80">
      <Path d="M40 68 L40 36" stroke={INK} strokeWidth="6" strokeLinecap="round" />
      <Path d="M40 42 C20 42 12 28 16 14 C30 14 40 24 40 42 Z" fill="#22C55E" stroke={INK} strokeWidth="4" strokeLinejoin="round" />
      <Path d="M40 46 C60 46 68 32 64 18 C50 18 40 28 40 46 Z" fill={accent} stroke={INK} strokeWidth="4" strokeLinejoin="round" />
    </Svg>
  );
};
