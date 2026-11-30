/**
 * Disney-Style Card Exit Shape Morphs across ALL 15 Synergy Graph Nodes (`SYNERGY_ATTR_IDS`).
 *
 * Right as a card leaves the board (inside existing `GHOST_BREAK_MS` — adding 0 ms
 * to `FX_BUDGET`), its geometric shapes squash and briefly morph into an
 * unmistakable comic-ink visual icon explaining *which* mechanic/synergy fired:
 *
 *   burn        → flickering Cartoon Flame
 *   destruction → sparking Round Bomb (lit fuse!) before detonating
 *   marks       → Red Bullseye Crosshair
 *   coins       → Spinning Gold Coin
 *   links       → Glowing Linked Chain Rings
 *   holo        → Prismatic Holographic Diamond Sparkle
 *   graces      → Emerald 4-Leaf Lucky Clover
 *   hints       → Radiant Glowing Lightbulb
 *   vitality    → Glossy Beating Heart
 *   streaks     → Surging Electric Lightning Bolt
 *   hazards     → Shattering Fuse / Trap Seal
 *   parries     → Golden Reflecting Heraldic Shield
 *   prism       → Refracting Rainbow Star
 *   echoes      → Concentric Reverberating Soundwaves
 *   field_size  → Expanding Sprout / Extra-Card Emblem
 */
import React from 'react';
import Svg, { Circle, G, Line, Path, Polygon, Rect } from 'react-native-svg';
import type { Card } from '@/types';
import { getWeaponSynergyProfile, SYNERGY_ATTR_META } from '../data/synergy';
import type { RunEvent, SynergyAttrId } from '../types';

const INK = '#161412';

export interface CardMorphSpec {
  id: SynergyAttrId;
  label: string;
  accent: string;
  bgTint: string;
}

export const SYNERGY_CARD_MORPHS: Readonly<Record<SynergyAttrId, CardMorphSpec>> = {
  burn: { id: 'burn', label: 'Flame', accent: '#EA580C', bgTint: '#FFEDD5' },
  destruction: { id: 'destruction', label: 'Bomb', accent: '#DC2626', bgTint: '#FEE2E2' },
  marks: { id: 'marks', label: 'Target', accent: '#E11D48', bgTint: '#FFE4E6' },
  coins: { id: 'coins', label: 'Gold Coin', accent: '#D97706', bgTint: '#FEF3C7' },
  links: { id: 'links', label: 'Chain Link', accent: '#0F766E', bgTint: '#CCFBF1' },
  holo: { id: 'holo', label: 'Holo Prism', accent: '#7C3AED', bgTint: '#F3E8FF' },
  graces: { id: 'graces', label: 'Lucky Clover', accent: '#059669', bgTint: '#D1FAE5' },
  hints: { id: 'hints', label: 'Insight Bulb', accent: '#CA8A04', bgTint: '#FEF9C3' },
  vitality: { id: 'vitality', label: 'Heart', accent: '#BE123C', bgTint: '#FFE4E6' },
  streaks: { id: 'streaks', label: 'Surge Bolt', accent: '#2563EB', bgTint: '#DBEAFE' },
  hazards: { id: 'hazards', label: 'Trap Break', accent: '#991B1B', bgTint: '#FEE2E2' },
  parries: { id: 'parries', label: 'Parry Shield', accent: '#0284C7', bgTint: '#E0F2FE' },
  prism: { id: 'prism', label: 'Rainbow Star', accent: '#9333EA', bgTint: '#F3E8FF' },
  echoes: { id: 'echoes', label: 'Echo Wave', accent: '#6D28D9', bgTint: '#EDE9FE' },
  field_size: { id: 'field_size', label: 'Field Sprout', accent: '#15803D', bgTint: '#DCFCE7' },
};

const EVENT_TYPE_MORPH: Partial<Record<RunEvent['type'], SynergyAttrId>> = {
  fire: 'burn',
  blast: 'destruction',
  laser: 'destruction',
  ricochet: 'destruction',
  pinata_break: 'marks',
  coins: 'coins',
  overkill: 'coins',
  link: 'links',
  link_burst: 'links',
  grace: 'graces',
  hint: 'hints',
  heal: 'vitality',
  hot_streak_hit: 'streaks',
  trap_sprung: 'hazards',
  trap_defused: 'hazards',
  parry: 'parries',
  perfect_parry: 'parries',
  rainbow: 'prism',
  purity: 'prism',
  purity_max: 'prism',
  surge_hit: 'prism',
  echo: 'echoes',
  grow: 'field_size',
};

/** Resolve which of the 15 Synergy Graph morphs a departing card should briefly transform into. */
export function resolveCardExitMorph(
  event: Pick<RunEvent, 'type' | 'text' | 'source'>,
  card?: Card | null,
  sourceWeaponId?: string | null,
): SynergyAttrId | null {
  // 1. Explicit event type wins (e.g. fire -> Flame, blast -> Bomb, link_burst -> Chain)
  const byEvent = EVENT_TYPE_MORPH[event.type];
  if (byEvent) return byEvent;

  // 2. Card state modifiers (burning, holographic, marked/piñata, gold/coin, linked, trapped/frozen/cursed)
  if (card) {
    if (card.onFire || card.hot) return 'burn';
    if (card.holo) return 'holo';
    if (card.marked || card.magnet || (card.bounty ?? 0) > 0) return 'marks';
    if ((card.bonusMoney ?? 0) > 0 || (card.chest ?? 0) > 0 || card.rusted) return 'coins';
    if (card.shackle) return 'links';
    if (card.clover) return 'graces';
    if (card.healing) return 'vitality';
    if (
      (card.frozen ?? 0) > 0 ||
      card.locked ||
      card.snare ||
      card.fuseAt ||
      card.thornAt ||
      card.cursedUntil ||
      card.hasBomb ||
      card.bomb
    ) {
      return 'hazards';
    }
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
    const primary = profile.produces[0] ?? profile.consumes[0] ?? profile.amplifies?.[0];
    if (primary) return primary;
  }

  // 4. Keyword hint fallback on rule event callouts
  const text = (event.text ?? '').toLowerCase();
  if (text.includes('burn') || text.includes('fire') || text.includes('ember')) return 'burn';
  if (text.includes('bomb') || text.includes('blast') || text.includes('boom')) return 'destruction';
  if (text.includes('coin') || text.includes('gold')) return 'coins';
  if (text.includes('link') || text.includes('chain')) return 'links';
  if (text.includes('holo')) return 'holo';
  if (text.includes('grace')) return 'graces';
  if (text.includes('hint')) return 'hints';
  if (text.includes('heal') || text.includes('shield')) return 'vitality';
  if (text.includes('parry')) return 'parries';
  if (text.includes('echo')) return 'echoes';
  if (text.includes('prism') || text.includes('rainbow')) return 'prism';
  if (text.includes('mark') || text.includes('target')) return 'marks';

  return null;
}

/**
 * Bold, comic-inked SVG morph glyph rendered directly over the squashed departing
 * card center (`viewBox="0 0 80 80"`). Pure vector geometry, zero bitmap weight.
 */
export const CardMorphGlyph: React.FC<{
  synergy: SynergyAttrId;
  size: number;
}> = ({ synergy, size }) => {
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
