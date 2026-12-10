/**
 * Disney-Style Card Exit Shape Morphs across ALL 30 Synergy Graph Nodes (`SYNERGY_ATTR_IDS`).
 *
 * Right as a card leaves the board (inside existing `GHOST_BREAK_MS` — adding 0 ms
 * to `FX_BUDGET`), its geometric shapes squash and briefly morph into an
 * unmistakable comic-ink visual icon explaining *which* mechanic/synergy fired:
 *
 *   burn           → flickering Cartoon Flame
 *   destruction    → sparking Round Bomb (lit fuse!) before detonating
 *   board_wipe     → crimson Shockwave Burst Emblem
 *   board_power    → forged Golden Anvil Slot Crest
 *   sticky         → amber Sticky Honey-Tar Anchor
 *   marks          → Red Bullseye Crosshair
 *   coins          → Spinning Gold Coin
 *   links          → Glowing Linked Chain Rings
 *   holo           → Prismatic Holographic Diamond Sparkle
 *   graces         → Emerald 4-Leaf Lucky Clover
 *   shields        → Radiant Sky-Blue Overshield Crest
 *   hints          → Radiant Glowing Lightbulb
 *   vitality       → Glossy Beating Heart
 *   max_hearts     → Crimson Heart with Golden Plus Crest
 *   streaks        → Surging Electric Lightning Bolt
 *   time           → Gleaming Sand Hourglass
 *   hazards        → Shattering Fuse / Trap Seal
 *   parries        → Golden Reflecting Heraldic Shield
 *   prism          → Refracting Rainbow Star
 *   echoes         → Concentric Reverberating Soundwaves
 *   field_size     → Expanding Sprout / Extra-Card Emblem
 *   color_orange   → Radiant Orange Sun Orb
 *   color_blue     → Glossy Blue Water Drop
 *   color_pink     → Faceted Pink Crystal Gem
 *   shape_circle   → Bold Concentric Circle Ring
 *   shape_triangle → Sharp Indigo Triangle Prism
 *   shape_bolt     → Crackling Golden Bolt Zigzag
 *   number_diff    → Stepped 1-2-3 Die Pips
 *   number_same    → Matched Stacked Cubes
 *   shading        → Layered Hatched Shading Shield
 */
import React from 'react';
import { View } from 'react-native';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { IconName } from '@/components/Icon';
import { WeaponArtwork, hasWeaponArtwork } from '@/components/weapons/WeaponArtwork';
import type { Card, WeaponRarity } from '@/types';
import { getWeaponSynergyProfile, SYNERGY_ATTR_META } from '../data/synergy';
import {
  isCardCrackedSticky,
  isCardHazard,
  isCardMarked,
  isCardSticky,
  type BountyState,
} from '../engine/cardPredicates';
import type { RunEvent, SynergyAttrId } from '../types';

const INK = '#161412';

export interface CardMorphSpec {
  id: SynergyAttrId;
  label: string;
  icon: IconName;
  accent: string;
  bgTint: string;
}

export const SYNERGY_CARD_MORPHS: Readonly<Record<SynergyAttrId, CardMorphSpec>> = {
  burn: { id: 'burn', label: 'Flame', icon: 'lorc/campfire', accent: '#EA580C', bgTint: '#FFEDD5' },
  destruction: { id: 'destruction', label: 'Bomb', icon: 'lorc/bright-explosion', accent: '#DC2626', bgTint: '#FEE2E2' },
  board_wipe: { id: 'board_wipe', label: 'Board Wipe', icon: 'skoll/nuclear-bomb', accent: '#DC2626', bgTint: '#FEE2E2' },
  board_power: { id: 'board_power', label: 'Board Power', icon: 'lorc/anvil-impact', accent: '#A16207', bgTint: '#FEF9C3' },
  sticky: { id: 'sticky', label: 'Sticky', icon: 'delapouite/sticky-boot', accent: '#854D0E', bgTint: '#FEF3C7' },
  marks: { id: 'marks', label: 'Target', icon: 'lorc/archery-target', accent: '#E11D48', bgTint: '#FFE4E6' },
  coins: { id: 'coins', label: 'Gold Coin', icon: 'lorc/crown-coin', accent: '#D97706', bgTint: '#FEF3C7' },
  links: { id: 'links', label: 'Chain Link', icon: 'lorc/linked-rings', accent: '#0F766E', bgTint: '#CCFBF1' },
  holo: { id: 'holo', label: 'Holo Prism', icon: 'delapouite/sparkles', accent: '#7C3AED', bgTint: '#F3E8FF' },
  graces: { id: 'graces', label: 'Lucky Clover', icon: 'lorc/clover', accent: '#059669', bgTint: '#D1FAE5' },
  hints: { id: 'hints', label: 'Insight Bulb', icon: 'lorc/light-bulb', accent: '#CA8A04', bgTint: '#FEF9C3' },
  vitality: { id: 'vitality', label: 'Heart', icon: 'lorc/shining-heart', accent: '#BE123C', bgTint: '#FFE4E6' },
  max_hearts: { id: 'max_hearts', label: 'Max Heart', icon: 'zeromancer/heart-plus', accent: '#9F1239', bgTint: '#FFE4E6' },
  evolutions: { id: 'evolutions', label: 'EVO Surge', icon: 'lorc/crystal-shine', accent: '#DF5A00', bgTint: '#FFEDD5' },
  streaks: { id: 'streaks', label: 'Surge Bolt', icon: 'lorc/power-lightning', accent: '#2563EB', bgTint: '#DBEAFE' },
  time: { id: 'time', label: 'Clock & Time', icon: 'lorc/hourglass', accent: '#0284C7', bgTint: '#E0F2FE' },
  shields: { id: 'shields', label: 'Overshield', icon: 'lorc/checked-shield', accent: '#0EA5E9', bgTint: '#E0F2FE' },
  hazards: { id: 'hazards', label: 'Trap Break', icon: 'lorc/time-bomb', accent: '#991B1B', bgTint: '#FEE2E2' },
  parries: { id: 'parries', label: 'Parry Shield', icon: 'lorc/shield-reflect', accent: '#0284C7', bgTint: '#E0F2FE' },
  prism: { id: 'prism', label: 'Rainbow Star', icon: 'lorc/rainbow-star', accent: '#9333EA', bgTint: '#F3E8FF' },
  echoes: { id: 'echoes', label: 'Echo Wave', icon: 'lorc/echo-ripples', accent: '#6D28D9', bgTint: '#EDE9FE' },
  field_size: { id: 'field_size', label: 'Field Sprout', icon: 'lorc/field', accent: '#15803D', bgTint: '#DCFCE7' },
  color_orange: { id: 'color_orange', label: 'Orange Sun', icon: 'lorc/sun', accent: '#DF5A00', bgTint: '#FFEDD5' },
  color_blue: { id: 'color_blue', label: 'Blue Drop', icon: 'sbed/water-drop', accent: '#007ED9', bgTint: '#E0F2FE' },
  color_pink: { id: 'color_pink', label: 'Pink Gem', icon: 'lorc/crystal-shine', accent: '#940E65', bgTint: '#FCE7F3' },
  shape_circle: { id: 'shape_circle', label: 'Circles', icon: 'delapouite/plain-circle', accent: '#0D9488', bgTint: '#CCFBF1' },
  shape_triangle: { id: 'shape_triangle', label: 'Triangles', icon: 'delapouite/triangle-target', accent: '#4F46E5', bgTint: '#E0E7FF' },
  shape_bolt: { id: 'shape_bolt', label: 'Bolts', icon: 'sbed/electric', accent: '#B45309', bgTint: '#FEF3C7' },
  number_diff: { id: 'number_diff', label: '1-2-3 Triad', icon: 'delapouite/dice-six-faces-three', accent: '#0891B2', bgTint: '#CFFAFE' },
  number_same: { id: 'number_same', label: 'Same Number', icon: 'lorc/cubes', accent: '#4338CA', bgTint: '#E0E7FF' },
  shading: { id: 'shading', label: 'Shading', icon: 'lorc/layered-armor', accent: '#6D28D9', bgTint: '#EDE9FE' },
};

const EVENT_TYPE_MORPH: Partial<Record<RunEvent['type'], SynergyAttrId>> = {
  fire: 'burn',
  blast: 'destruction',
  laser: 'destruction',
  ricochet: 'destruction',
  board_wipe: 'board_wipe',
  wipe_cancelled: 'board_wipe',
  slot_empower: 'board_power',
  slot_drain: 'board_power',
  sticky_applied: 'sticky',
  sticky_stripped: 'sticky',
  pinata_break: 'marks',
  coins: 'coins',
  coins_spent: 'coins',
  overkill: 'coins',
  link: 'links',
  link_burst: 'links',
  links_snapped: 'links',
  holo_drained: 'holo',
  grace: 'graces',
  shield_gained: 'shields',
  shield_blocked: 'shields',
  hint: 'hints',
  heal: 'vitality',
  hot_streak_hit: 'streaks',
  time_gain: 'time',
  freeze: 'time',
  patience: 'time',
  trap_sprung: 'hazards',
  trap_defused: 'hazards',
  parry: 'parries',
  perfect_parry: 'parries',
  parry_skipped: 'parries',
  rainbow: 'prism',
  purity: 'prism',
  purity_max: 'prism',
  surge_hit: 'shading',
  shading_on: 'shading',
  shading_quenched: 'shading',
  echo: 'echoes',
  grow: 'field_size',
  shrink: 'field_size',
};

/** Resolve which of the 30 Synergy Graph morphs a departing card should briefly transform into. */
export function resolveCardExitMorph(
  event: Pick<RunEvent, 'type' | 'text' | 'source'>,
  card?: Card | null,
  sourceWeaponId?: string | null,
  bounty?: BountyState | null,
): SynergyAttrId | null {
  // 1. Explicit event type wins (e.g. fire -> Flame, blast -> Bomb, board_wipe -> Board Wipe)
  const byEvent = EVENT_TYPE_MORPH[event.type];
  if (byEvent) return byEvent;

  // 2. Card state modifiers (burning, holographic, marked, sticky, gold/coin, linked, hazards)
  if (card) {
    if (card.onFire || card.hot) return 'burn';
    if (card.holo) return 'holo';
    if (isCardMarked(card, bounty)) return 'marks';
    if (isCardSticky(card) || isCardCrackedSticky(card)) return 'sticky';
    if ((card.bonusMoney ?? 0) > 0 || card.rusted) return 'coins';
    if (card.shackle) return 'links';
    if (isCardHazard(card)) return 'hazards';
  }

  // 3. Weapon Synergy Graph primary attribute for weapon-triggered rules/hits
  const weaponId =
    sourceWeaponId ??
    (event.source?.startsWith('weapon:')
      ? event.source.slice('weapon:'.length)
      : event.source?.includes(':')
        ? event.source.split(':')[1]?.split('#')[0]
        : null);
  if (weaponId) {
    const profile = getWeaponSynergyProfile(weaponId);
    const primary =
      profile.enables[0] ??
      profile.payoffs[0] ??
      profile.anti[0] ??
      profile.produces[0] ??
      profile.consumes[0] ??
      profile.amplifies?.[0];
    if (primary) return primary;
  }

  // 4. Keyword hint fallback on rule event callouts
  const text = (event.text ?? '').toLowerCase();
  if (text.includes('wipe')) return 'board_wipe';
  if (text.includes('slot') || text.includes('empower')) return 'board_power';
  if (text.includes('sticky') || text.includes('tar')) return 'sticky';
  if (text.includes('shading') || text.includes('quench')) return 'shading';
  if (text.includes('max heart')) return 'max_hearts';
  if (text.includes('shrink') || text.includes('compact') || text.includes('grow')) return 'field_size';
  if (text.includes('burn') || text.includes('fire') || text.includes('ember')) return 'burn';
  if (text.includes('bomb') || text.includes('blast') || text.includes('boom')) return 'destruction';
  if (text.includes('coin') || text.includes('gold')) return 'coins';
  if (text.includes('link') || text.includes('chain')) return 'links';
  if (text.includes('holo')) return 'holo';
  if (text.includes('grace')) return 'graces';
  if (text.includes('shield') || text.includes('overshield')) return 'shields';
  if (text.includes('time') || text.includes('clock') || text.includes('freeze') || text.includes('patience')) return 'time';
  if (text.includes('hint')) return 'hints';
  if (text.includes('heal')) return 'vitality';
  if (text.includes('parry')) return 'parries';
  if (text.includes('echo')) return 'echoes';
  if (text.includes('prism') || text.includes('rainbow')) return 'prism';
  if (text.includes('mark') || text.includes('target')) return 'marks';

  return null;
}

/**
 * Bold, comic-inked morph visual rendered directly over the squashed departing
 * card center (`viewBox="0 0 80 80"`). When `weaponName` is provided, renders
 * the weapon's own colorful `<WeaponArtwork>` SVG directly; otherwise renders
 * the synergy glyph for non-weapon card state morphs (burn, holo, traps, etc.).
 */
export const CardMorphGlyph: React.FC<{
  synergy: SynergyAttrId;
  size: number;
  weaponName?: string | null;
  weaponRarity?: WeaponRarity;
}> = ({ synergy, size, weaponName, weaponRarity }) => {
  if (hasWeaponArtwork(weaponName)) {
    return (
      <View pointerEvents="none" style={{ width: size, height: size }}>
        <WeaponArtwork name={weaponName} rarity={weaponRarity} />
      </View>
    );
  }
  const accent = SYNERGY_CARD_MORPHS[synergy]?.accent ?? SYNERGY_ATTR_META[synergy].color;

  switch (synergy) {
    case 'burn':
      // Flickering Disney-style 3-layer Cartoon Flame
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 6 C54 20 66 34 62 52 C59 66 50 74 40 74 C27 74 16 64 17 48 C18 35 28 28 28 18 C34 22 36 14 40 6 Z"
            fill="#F97316"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Path
            d="M41 24 C50 34 55 44 52 56 C49 65 44 69 39 69 C31 69 25 62 26 51 C27 42 35 35 41 24 Z"
            fill="#FACC15"
            stroke={INK}
            strokeWidth="2.5"
            strokeLinejoin="round"
          />
          <Path
            d="M40 44 C45 50 47 56 44 63 C42 66 38 66 35 63 C32 58 34 51 40 44 Z"
            fill="#FFFDF5"
          />
        </Svg>
      );

    case 'destruction':
      // Sparking Cartoon Round Bomb with curved lit fuse right before explosion!
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          {/* Fuse cord */}
          <Path d="M46 22 C52 12 60 11 66 16" fill="none" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <Path d="M46 22 C52 12 60 11 66 16" fill="none" stroke="#F59E0B" strokeWidth="2.2" strokeLinecap="round" />
          {/* Lit fuse spark star */}
          <Polygon
            points="66,6 69,13 76,12 71,17 75,24 67,20 62,25 63,18 57,15 64,13"
            fill="#FFE033"
            stroke="#EA580C"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          {/* Fuse collar */}
          <Rect x="34" y="19" width="14" height="9" rx="3" fill="#57534E" stroke={INK} strokeWidth="3.5" />
          {/* Bomb body */}
          <Circle cx="38" cy="49" r="24" fill="#292524" stroke={INK} strokeWidth="4.5" />
          {/* Specular comic highlight */}
          <Path d="M25 38 C28 32 34 30 39 30" fill="none" stroke="#FFFDF5" strokeWidth="4.5" strokeLinecap="round" opacity={0.9} />
          <Circle cx="23" cy="46" r="2.5" fill="#FFFDF5" opacity={0.85} />
        </Svg>
      );

    case 'marks':
      // Snapping Red Bullseye Crosshair
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="28" fill="#FFFDF5" stroke={INK} strokeWidth="4.5" />
          <Circle cx="40" cy="40" r="21" fill="#EF4444" stroke={INK} strokeWidth="3" />
          <Circle cx="40" cy="40" r="12" fill="#FFFDF5" stroke={INK} strokeWidth="2.8" />
          <Circle cx="40" cy="40" r="5" fill="#DC2626" />
          <Line x1="40" y1="6" x2="40" y2="20" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <Line x1="40" y1="60" x2="40" y2="74" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <Line x1="6" y1="40" x2="20" y2="40" stroke={INK} strokeWidth="4" strokeLinecap="round" />
          <Line x1="60" y1="40" x2="74" y2="40" stroke={INK} strokeWidth="4" strokeLinecap="round" />
        </Svg>
      );

    case 'coins':
      // Gleaming Cartoon Gold Coin
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="30" fill="#F5B800" stroke={INK} strokeWidth="4.5" />
          <Circle cx="40" cy="40" r="21" fill="#FFE033" stroke="#B45309" strokeWidth="3" />
          <Path d="M32 30 L48 30 M40 24 L40 56" stroke="#B45309" strokeWidth="4.5" strokeLinecap="round" />
          <Path d="M24 25 L30 19" stroke="#FFFDF5" strokeWidth="4.5" strokeLinecap="round" />
        </Svg>
      );

    case 'links':
      // Interlocked Glowing Teal Chain Rings
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <G transform="rotate(-32 40 40)">
            <Rect x="10" y="27" width="34" height="22" rx="11" fill="none" stroke={INK} strokeWidth="9.5" />
            <Rect x="10" y="27" width="34" height="22" rx="11" fill="none" stroke="#14B8A6" strokeWidth="4.5" />
            <Rect x="36" y="31" width="34" height="22" rx="11" fill="none" stroke={INK} strokeWidth="9.5" />
            <Rect x="36" y="31" width="34" height="22" rx="11" fill="none" stroke="#2DD4BF" strokeWidth="4.5" />
          </G>
        </Svg>
      );

    case 'holo':
      // Prismatic 4-Point Holographic Diamond Sparkle
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,6 50,30 74,40 50,50 40,74 30,50 6,40 30,30"
            fill="#A855F7"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="40,16 46,34 64,40 46,46 40,64 34,46 16,40 34,34" fill="#38BDF8" opacity={0.85} />
          <Circle cx="40" cy="40" r="7" fill="#FFFDF5" />
        </Svg>
      );

    case 'graces':
      // Emerald 4-Leaf Lucky Clover
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="30" cy="28" r="14" fill="#10B981" stroke={INK} strokeWidth="4" />
          <Circle cx="50" cy="28" r="14" fill="#34D399" stroke={INK} strokeWidth="4" />
          <Circle cx="30" cy="48" r="14" fill="#34D399" stroke={INK} strokeWidth="4" />
          <Circle cx="50" cy="48" r="14" fill="#10B981" stroke={INK} strokeWidth="4" />
          <Path d="M40 52 C40 62 46 68 52 72" fill="none" stroke={INK} strokeWidth="5.5" strokeLinecap="round" />
          <Circle cx="40" cy="38" r="6" fill="#D1FAE5" />
        </Svg>
      );

    case 'hints':
      // Radiant Glowing Lightbulb
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="34" r="21" fill="#FDE047" stroke={INK} strokeWidth="4.5" />
          <Rect x="30" y="53" width="20" height="14" rx="4" fill="#94A3B8" stroke={INK} strokeWidth="4" />
          <Path d="M33 34 L40 24 L47 34" fill="none" stroke="#B45309" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
          <Line x1="40" y1="5" x2="40" y2="10" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
          <Line x1="14" y1="20" x2="19" y2="23" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
          <Line x1="66" y1="20" x2="61" y2="23" stroke="#FACC15" strokeWidth="4" strokeLinecap="round" />
        </Svg>
      );

    case 'vitality':
      // Glossy Beating Crimson Heart
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 69 C20 55 10 42 10 29 C10 18 18 11 28 11 C34 11 38 15 40 20 C42 15 46 11 52 11 C62 11 70 18 70 29 C70 42 60 55 40 69 Z"
            fill="#F43F5E"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Path d="M22 26 C22 21 26 19 30 19" fill="none" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" />
        </Svg>
      );

    case 'streaks':
      // Surging Electric Lightning Bolt
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="46,6 16,44 37,44 31,74 64,34 43,34"
            fill="#38BDF8"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="44,15 26,40 40,40 36,61 54,38 41,38" fill="#FFE033" />
        </Svg>
      );

    case 'time':
      // Gleaming Comic-Inked Sand Hourglass
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x="16" y="8" width="48" height="8" rx="4" fill="#0284C7" stroke={INK} strokeWidth="4" />
          <Rect x="16" y="64" width="48" height="8" rx="4" fill="#0284C7" stroke={INK} strokeWidth="4" />
          <Path
            d="M22 16 L58 16 C58 30 46 36 44 40 C46 44 58 50 58 64 L22 64 C22 50 34 44 36 40 C34 36 22 30 22 16 Z"
            fill="#E0F2FE"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="28,22 52,22 40,35" fill="#FACC15" />
          <Polygon points="28,59 52,59 40,47" fill="#F59E0B" />
          <Line x1="40" y1="36" x2="40" y2="48" stroke="#F59E0B" strokeWidth="3" strokeLinecap="round" />
        </Svg>
      );

    case 'shields':
      // Radiant Sky-Blue Overshield Crest with Checkmark
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 8 L66 18 L63 45 C61 59 51 67 40 73 C29 67 19 59 17 45 L14 18 Z"
            fill="#38BDF8"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Path d="M40 16 L58 23 L56 44 C54 53 47 60 40 65 C33 60 26 53 24 44 L22 23 Z" fill="#0284C7" />
          <Path d="M28 40 L36 48 L53 31" fill="none" stroke="#FFFDF5" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
      );

    case 'hazards':
      // Cracking Hazard Seal (Shattered Trap / Frost / Curse)
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,8 70,64 10,64"
            fill="#EF4444"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Line x1="40" y1="27" x2="40" y2="45" stroke="#FFFDF5" strokeWidth="5.5" strokeLinecap="round" />
          <Circle cx="40" cy="54" r="3.5" fill="#FFFDF5" />
          <Path d="M26 32 L40 42 L56 30" fill="none" stroke={INK} strokeWidth="3.5" strokeLinecap="round" />
        </Svg>
      );

    case 'parries':
      // Golden Reflecting Heraldic Shield
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 8 L66 18 L63 45 C61 59 51 67 40 73 C29 67 19 59 17 45 L14 18 Z"
            fill="#F5B800"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Path d="M40 16 L58 23 L56 44 C54 53 47 60 40 65 Z" fill="#FFE033" />
          <Path d="M26 28 L50 20" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" opacity={0.9} />
        </Svg>
      );

    case 'prism':
      // Multi-Faceted Refracting Rainbow Star
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,6 49,29 74,31 54,47 60,72 40,58 20,72 26,47 6,31 31,29"
            fill="#C084FC"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="40,14 46,32 64,34 40,42" fill="#F97316" />
          <Polygon points="40,42 64,34 51,48 55,64" fill="#38BDF8" />
          <Polygon points="40,42 25,64 29,48 16,34" fill="#F472B6" />
          <Circle cx="40" cy="40" r="6" fill="#FFFDF5" />
        </Svg>
      );

    case 'echoes':
      // Concentric Reverberating Echo Soundwaves
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="28" fill="none" stroke={INK} strokeWidth="7" opacity={0.55} />
          <Circle cx="40" cy="40" r="28" fill="none" stroke="#A78BFA" strokeWidth="3.5" />
          <Circle cx="40" cy="40" r="18" fill="none" stroke={INK} strokeWidth="7" />
          <Circle cx="40" cy="40" r="18" fill="none" stroke="#8B5CF6" strokeWidth="3.8" />
          <Circle cx="40" cy="40" r="8" fill="#EDE9FE" stroke={INK} strokeWidth="3.5" />
        </Svg>
      );

    case 'board_wipe':
      // Crimson Board-Wipe Shockwave Sunburst
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,5 48,22 67,13 58,31 75,40 58,49 67,67 48,58 40,75 32,58 13,67 22,49 5,40 22,31 13,13 32,22"
            fill="#DC2626"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <Circle cx="40" cy="40" r="15" fill="#FFE033" stroke={INK} strokeWidth="3.5" />
          <Circle cx="40" cy="40" r="6" fill="#FFFDF5" />
        </Svg>
      );

    case 'board_power':
      // Forged Golden Anvil / Permanent Slot Socket Crest
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M12 28 L66 28 C66 40 56 45 48 47 L54 64 L22 64 L28 47 C18 45 12 38 12 28 Z"
            fill="#F59E0B"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Rect x="18" y="61" width="40" height="8" rx="3" fill="#B45309" stroke={INK} strokeWidth="3.5" />
          <Line x1="40" y1="10" x2="40" y2="22" stroke="#FFE033" strokeWidth="4.5" strokeLinecap="round" />
          <Line x1="34" y1="16" x2="46" y2="16" stroke="#FFE033" strokeWidth="4.5" strokeLinecap="round" />
        </Svg>
      );

    case 'sticky':
      // Amber Sticky Honey-Tar Multi-Hit Seal
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 9 C54 24 65 36 65 50 C65 64 54 73 40 73 C26 73 15 64 15 50 C15 36 26 24 40 9 Z"
            fill="#D97706"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Circle cx="33" cy="51" r="6" fill="#FEF3C7" stroke={INK} strokeWidth="2.8" />
          <Circle cx="47" cy="51" r="6" fill="#FEF3C7" stroke={INK} strokeWidth="2.8" />
          <Path d="M27 36 C29 30 33 26 36 23" fill="none" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" />
        </Svg>
      );

    case 'max_hearts':
      // Crimson Heart with Golden Plus Crest
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 69 C20 55 10 42 10 29 C10 18 18 11 28 11 C34 11 38 15 40 20 C42 15 46 11 52 11 C62 11 70 18 70 29 C70 42 60 55 40 69 Z"
            fill="#BE123C"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Line x1="40" y1="28" x2="40" y2="52" stroke="#FFE033" strokeWidth="7" strokeLinecap="round" />
          <Line x1="28" y1="40" x2="52" y2="40" stroke="#FFE033" strokeWidth="7" strokeLinecap="round" />
        </Svg>
      );

    case 'color_orange':
      // CVD-Safe Radiant Orange Sun Orb (#DF5A00)
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="21" fill="#DF5A00" stroke={INK} strokeWidth="4.5" />
          <Circle cx="40" cy="40" r="11" fill="#FDBA74" />
          <Line x1="40" y1="6" x2="40" y2="14" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <Line x1="40" y1="66" x2="40" y2="74" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <Line x1="6" y1="40" x2="14" y2="40" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <Line x1="66" y1="40" x2="74" y2="40" stroke={INK} strokeWidth="5" strokeLinecap="round" />
          <Line x1="16" y1="16" x2="22" y2="22" stroke="#DF5A00" strokeWidth="4.5" strokeLinecap="round" />
          <Line x1="58" y1="58" x2="64" y2="64" stroke="#DF5A00" strokeWidth="4.5" strokeLinecap="round" />
          <Line x1="64" y1="16" x2="58" y2="22" stroke="#DF5A00" strokeWidth="4.5" strokeLinecap="round" />
          <Line x1="22" y1="58" x2="16" y2="64" stroke="#DF5A00" strokeWidth="4.5" strokeLinecap="round" />
        </Svg>
      );

    case 'color_blue':
      // CVD-Safe Glossy Blue Water Drop (#007ED9)
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path
            d="M40 8 C54 27 64 38 64 51 C64 64 53 73 40 73 C27 73 16 64 16 51 C16 38 26 27 40 8 Z"
            fill="#007ED9"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Path d="M27 47 C27 38 32 31 37 25" fill="none" stroke="#E0F2FE" strokeWidth="4.5" strokeLinecap="round" />
          <Circle cx="30" cy="56" r="3.5" fill="#E0F2FE" />
        </Svg>
      );

    case 'color_pink':
      // CVD-Safe Faceted Pink Crystal Gem (#940E65)
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,7 66,30 56,70 24,70 14,30"
            fill="#DB2777"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="40,7 66,30 40,36 14,30" fill="#F472B6" stroke={INK} strokeWidth="2.5" strokeLinejoin="round" />
          <Polygon points="40,36 56,70 24,70" fill="#940E65" opacity={0.85} />
          <Line x1="28" y1="24" x2="36" y2="17" stroke="#FFFDF5" strokeWidth="3.5" strokeLinecap="round" />
        </Svg>
      );

    case 'shape_circle':
      // Bold Comic-Inked Concentric Circle Emblem
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Circle cx="40" cy="40" r="28" fill="#14B8A6" stroke={INK} strokeWidth="4.5" />
          <Circle cx="40" cy="40" r="15" fill="#CCFBF1" stroke={INK} strokeWidth="3.5" />
          <Path d="M24 27 C28 21 34 19 40 19" fill="none" stroke="#FFFDF5" strokeWidth="4" strokeLinecap="round" />
        </Svg>
      );

    case 'shape_triangle':
      // Sharp Comic-Inked Indigo Triangle Prism
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="40,9 71,66 9,66"
            fill="#6366F1"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="40,24 58,58 22,58" fill="#C7D2FE" stroke={INK} strokeWidth="3" strokeLinejoin="round" />
        </Svg>
      );

    case 'shape_bolt':
      // Crackling Golden Bolt Zigzag
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Polygon
            points="48,7 17,44 37,44 30,73 63,34 43,34"
            fill="#F59E0B"
            stroke={INK}
            strokeWidth="4.5"
            strokeLinejoin="round"
          />
          <Polygon points="45,17 27,39 40,39 36,59 53,38 41,38" fill="#FEF08A" />
        </Svg>
      );

    case 'number_diff':
      // Stepped 1-2-3 Ascending Die Pips
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x="10" y="10" width="60" height="60" rx="14" fill="#06B6D4" stroke={INK} strokeWidth="4.5" />
          <Circle cx="25" cy="25" r="6.5" fill="#FFFDF5" stroke={INK} strokeWidth="3" />
          <Circle cx="40" cy="40" r="6.5" fill="#FFFDF5" stroke={INK} strokeWidth="3" />
          <Circle cx="55" cy="55" r="6.5" fill="#FFFDF5" stroke={INK} strokeWidth="3" />
        </Svg>
      );

    case 'number_same':
      // Matched Identical Stacked Cubes
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x="10" y="34" width="26" height="26" rx="5" fill="#6366F1" stroke={INK} strokeWidth="4" />
          <Rect x="44" y="34" width="26" height="26" rx="5" fill="#6366F1" stroke={INK} strokeWidth="4" />
          <Rect x="27" y="14" width="26" height="26" rx="5" fill="#A5B4FC" stroke={INK} strokeWidth="4" />
          <Circle cx="40" cy="27" r="4" fill="#FFFDF5" />
        </Svg>
      );

    case 'shading':
      // Layered Hatched / Striped Shading Shield
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Rect x="12" y="12" width="56" height="56" rx="14" fill="#EDE9FE" stroke={INK} strokeWidth="4.5" />
          <Path d="M16 26 L64 26 M16 40 L64 40 M16 54 L64 54" stroke="#7C3AED" strokeWidth="6" strokeLinecap="round" />
          <Rect x="12" y="12" width="56" height="56" rx="14" fill="none" stroke={INK} strokeWidth="4.5" />
        </Svg>
      );

    case 'field_size':
    default:
      // Expanding Emerald Field Sprout
      return (
        <Svg width={size} height={size} viewBox="0 0 80 80">
          <Path d="M40 68 L40 36" stroke={INK} strokeWidth="6" strokeLinecap="round" />
          <Path
            d="M40 42 C20 42 12 28 16 14 C30 14 40 24 40 42 Z"
            fill="#22C55E"
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
          <Path
            d="M40 46 C60 46 68 32 64 18 C50 18 40 28 40 46 Z"
            fill={accent}
            stroke={INK}
            strokeWidth="4"
            strokeLinejoin="round"
          />
        </Svg>
      );
  }
};
