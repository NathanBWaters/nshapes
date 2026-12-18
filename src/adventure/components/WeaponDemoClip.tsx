/**
 * Looping 3×3 live weapon preview (and crisp static reduced-motion schematic)
 * powered by the REAL `GameBoard` + `Card` via `LiveDemoBoard.tsx`.
 *
 * Covers ALL 69 Armory weapons with accurate, mathematically valid 3×3 boards
 * matching each weapon's true trigger rule, card badges, and payoff visual.
 */
import React, { memo, useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon, { type IconName } from '@/components/Icon';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import type { BoardConnection, Card as CardType, Color, Number as CardNumber, Shape } from '@/types';
import { COLORS, PAPER, PAPER_SHADOW } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import LiveDemoBoard, { demoCard, type DemoBoardStep } from './LiveDemoBoard';

export type WeaponDemoArchetype =
  | 'blast' | 'laser' | 'fire' | 'ricochet' | 'link' | 'echo' | 'rainbow' | 'magnet'
  | 'tightrope' | 'chest' | 'ice' | 'hazard' | 'rhythm' | 'board' | 'sustain' | 'insight';

export interface WeaponDemoSpec {
  archetype: WeaponDemoArchetype;
  accent: string;
  badge: string;
  caption: string;
  schematicNote: string;
  icon: IconName;
  matchSlots: readonly number[];
  effectSlots: readonly number[];
  steps: readonly DemoBoardStep[];
  staticStepIndex?: number;
}

type TripletDef = readonly [Shape, Color, CardNumber];

/**
 * Magic 3×3 Set square: EVERY row ([0,1,2], [3,4,5], [6,7,8]), EVERY column
 * ([0,3,6] All Orange, [1,4,7] All Blue, [2,5,8] All Purple), and BOTH
 * diagonals ([0,4,8] All Unique, [2,4,6] All Bolts) are valid 3-trait matches!
 */
const STD_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['diamond', 'green', 2],  ['squiggle', 'purple', 3],
  ['diamond', 'red', 2],   ['squiggle', 'green', 3], ['oval', 'purple', 1],
  ['squiggle', 'red', 3],  ['oval', 'green', 1],     ['diamond', 'purple', 2],
];

const CIRCLE_ROW_TRIPLETS: readonly TripletDef[] = [
  ['diamond', 'red', 1],   ['squiggle', 'green', 2], ['diamond', 'purple', 3],
  ['oval', 'red', 1],      ['oval', 'green', 2],     ['oval', 'purple', 3],
  ['squiggle', 'red', 2],  ['diamond', 'green', 1],  ['squiggle', 'purple', 2],
];

const ORANGE_ROW_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'green', 1],    ['diamond', 'purple', 2], ['squiggle', 'green', 3],
  ['diamond', 'red', 1],   ['oval', 'red', 2],       ['squiggle', 'red', 3],
  ['squiggle', 'purple', 2], ['oval', 'green', 3],   ['diamond', 'purple', 1],
];

const BOLT_ROW_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['diamond', 'green', 2],  ['oval', 'purple', 3],
  ['squiggle', 'red', 1],  ['squiggle', 'green', 2], ['squiggle', 'purple', 3],
  ['diamond', 'red', 2],   ['oval', 'green', 1],     ['diamond', 'purple', 2],
];

const PURPLE_ROW_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['diamond', 'green', 2],  ['squiggle', 'red', 3],
  ['diamond', 'purple', 1], ['oval', 'purple', 2],   ['squiggle', 'purple', 3],
  ['squiggle', 'green', 2], ['oval', 'red', 1],      ['diamond', 'green', 3],
];

const ODD_ONE_TRIPLETS: readonly TripletDef[] = [
  ['diamond', 'green', 1], ['squiggle', 'purple', 2], ['diamond', 'purple', 3],
  ['oval', 'red', 1],      ['oval', 'red', 2],        ['oval', 'red', 3],
  ['squiggle', 'green', 2], ['diamond', 'red', 3],    ['squiggle', 'purple', 1],
];

const LASSO_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['diamond', 'purple', 1], ['diamond', 'green', 2],
  ['squiggle', 'green', 1], ['oval', 'purple', 2],   ['diamond', 'red', 3],
  ['squiggle', 'red', 2],  ['oval', 'green', 3],     ['squiggle', 'purple', 3],
];

const LONG_SHOT_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['squiggle', 'purple', 1], ['diamond', 'green', 2],
  ['diamond', 'purple', 3], ['oval', 'green', 2],     ['squiggle', 'red', 2],
  ['diamond', 'red', 1],   ['squiggle', 'purple', 3], ['oval', 'purple', 2],
];

const TWIN_TRIPLETS: readonly TripletDef[] = [
  ['oval', 'red', 1],      ['diamond', 'green', 2],  ['squiggle', 'purple', 3],
  ['diamond', 'red', 2],   ['squiggle', 'green', 3], ['oval', 'purple', 1],
  ['squiggle', 'red', 3],  ['oval', 'green', 1],     ['oval', 'red', 1],
];

const EXTRA_ROW_TRIPLETS: readonly TripletDef[] = [
  ['diamond', 'purple', 1], ['oval', 'red', 2], ['squiggle', 'green', 3],
];

const buildCards = (
  prefix: string,
  triplets: readonly TripletDef[],
  patch?: (slot: number, base: CardType) => CardType
): CardType[] =>
  triplets.map(([shape, color, number], slot) => {
    const base = demoCard(`${prefix}-${slot}`, shape, color, number);
    return patch ? patch(slot, base) : base;
  });

const idsOf = (cards: readonly CardType[], slots: readonly number[]): string[] =>
  slots.map(s => cards[s]?.id).filter((id): id is string => Boolean(id));

const link = (id: string, positionA: number, positionB: number): BoardConnection => ({
  id, positionA, positionB, createdAt: 0,
});

/** Explicit mapping for all 69 Armory weapons so none fall through unmapped. */
export const WEAPON_DEMO_ARCHETYPE: Record<string, WeaponDemoArchetype> = {
  'blast-powder': 'blast', 'rainbow-charm': 'rainbow', 'flint-spark': 'fire', 'prismatic-ray': 'laser',
  'chaos-shard': 'ricochet', 'war-drum': 'rhythm', 'rally-horn': 'rhythm', pinata: 'magnet', 'amplifier-coil': 'insight',
  magnet: 'magnet', 'bounty-poster': 'magnet', 'mirror-shard': 'magnet', 'odd-one-out': 'rainbow',
  'collectors-album': 'magnet', snowball: 'rhythm', 'glass-sword': 'rhythm', 'devils-bargain': 'sustain',
  tightrope: 'tightrope', understudy: 'insight',
  'cursed-idol': 'ice', 'chain-gang': 'hazard', 'thorn-bush': 'hazard', rust: 'chest', 'tar-pit': 'hazard',
  decoy: 'hazard', 'long-fuse': 'hazard', 'ice-block': 'ice', 'greedy-chest': 'chest',
  'hot-potato': 'hazard', 'twin-seed': 'hazard', 'fog-lantern': 'ice',
  'field-stone': 'board', 'growth-seed': 'board', 'clarity-lens': 'board', 'wild-card': 'board',
  'mending-charm': 'sustain', 'life-vessel': 'sustain', 'life-link': 'blast', 'soul-harvest': 'sustain', 'revenge-linker': 'link',
  'seeker-lens': 'insight', 'crystal-orb': 'insight', 'fortunes-favor': 'insight', 'fortunes-blessing': 'insight',
  'chrono-shard': 'insight', 'time-drop': 'insight', 'temporal-rift': 'echo', 'catalyst-prism': 'insight', 'encore-mask': 'insight',
  'echo-stone': 'echo', 'chain-reaction': 'echo', 'cascade-core': 'fire',
  connector: 'link', 'web-weaver': 'link', 'neural-network': 'link', 'echo-chamber': 'link',
  'card-lasso': 'blast', 'bowling-ball': 'laser', 'board-pendulum': 'rhythm', 'long-shot': 'tightrope',
  'bingo-card': 'magnet', 'falling-tiles': 'board', 'trash-compactor': 'hazard', 'giant-card': 'board',
  'paint-roller': 'board', 'neat-freak': 'board', 'polar-opposites': 'rainbow', 'keystone-crown': 'insight',
  'golden-goose': 'chest',
};

const buildWeaponDemoSpec = (weaponId: string): WeaponDemoSpec => {
  const std = buildCards(weaponId, STD_TRIPLETS);

  switch (weaponId) {
    // ── Damage & Elemental ─────────────────────────────────────────────────
    case 'blast-powder': {
      const base = buildCards('bp', CIRCLE_ROW_TRIPLETS);
      return {
        archetype: 'blast', accent: '#EA580C', badge: '3 CIRCLES → BLAST', icon: 'lorc/bright-explosion',
        caption: 'Match 3 Circles to explode every touching card around them.',
        schematicNote: '3 Circles match → touching neighbors explode',
        matchSlots: [3, 4, 5], effectSlots: [0, 1, 2, 6, 7, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Match 3 Circles', cards: base, selectedIds: idsOf(base, [3, 4]) },
          { durationMs: 650, stepLabel: '1. Match 3 Circles', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1150, stepLabel: '2. Touching neighbors explode!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), matchedIds: idsOf(base, [3, 4, 5]),
            blastSlots: [0, 1, 2, 6, 7, 8], blastColor: '#EA580C',
            callouts: [{ text: 'BOOM! NEIGHBORS!', tone: 'orange', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'flint-spark': {
      const base = buildCards('fs', ORANGE_ROW_TRIPLETS);
      const ignited = buildCards('fs-b', ORANGE_ROW_TRIPLETS, (slot, c) =>
        [0, 1, 2, 6, 7, 8].includes(slot) ? { ...c, onFire: true }
          : [3, 4, 5].includes(slot) ? { ...c, bonusPoints: 2 } : c
      );
      return {
        archetype: 'fire', accent: '#DC2626', badge: '3 ORANGE → FIRE', icon: 'lorc/campfire',
        caption: 'Match 3 Orange cards to ignite touching neighbors and power matched spots.',
        schematicNote: '3 Orange match → ignites neighbors + Board-Slot Power',
        matchSlots: [3, 4, 5], effectSlots: [0, 1, 2, 6, 7, 8],
        steps: [
          { durationMs: 600, stepLabel: '1. Match 3 Orange cards', cards: base, selectedIds: idsOf(base, [3, 4]) },
          { durationMs: 650, stepLabel: '1. Match 3 Orange cards', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1150, stepLabel: '2. Neighbors burn + spots gain +2!', cards: ignited,
            blastSlots: [0, 1, 2, 6, 7, 8], blastColor: '#DC2626',
            callouts: [{ text: 'WILDFIRE + SLOT POWER!', tone: 'crimson', icon: 'lorc/campfire' }],
          },
        ],
      };
    }

    case 'rainbow-charm': {
      const base = buildCards('rc', CIRCLE_ROW_TRIPLETS);
      return {
        archetype: 'rainbow', accent: '#D97706', badge: 'RAINBOW MATCH', icon: 'lorc/rainbow-star',
        caption: 'Match Orange + Blue + Purple for big Rainbow bonus damage.',
        schematicNote: 'Orange + Blue + Purple = Rainbow burst',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 700, stepLabel: '1. Orange + Blue + Purple', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1100, stepLabel: '2. Rainbow bonus multiplier!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#D97706',
            callouts: [{ text: 'RAINBOW BONUS!', tone: 'gold', icon: 'lorc/rainbow-star' }],
          },
        ],
      };
    }

    case 'catalyst-prism': {
      const base = buildCards('cp', CIRCLE_ROW_TRIPLETS);
      const after = buildCards('cp', CIRCLE_ROW_TRIPLETS, (slot, c) => (slot === 1 ? { ...c, holo: true } : c));
      return {
        archetype: 'insight', accent: '#7C3AED', badge: 'RAINBOW → HOLO', icon: 'delapouite/prism',
        caption: 'Rainbow matches forge a shimmering Holo card and charge evolutions.',
        schematicNote: 'Orange + Blue + Purple → new Holo card + Evolution charge',
        matchSlots: [3, 4, 5], effectSlots: [1],
        steps: [
          { durationMs: 700, stepLabel: '1. Rainbow Match (3 colors)', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1150, stepLabel: '2. Forges Holo + charges Evos!', cards: after,
            spotlightSlot: 1, spotlightTag: 'NEW HOLO!', spotlightColor: '#7C3AED',
            callouts: [{ text: 'HOLO + EVO CHARGE!', tone: 'purple', icon: 'delapouite/sparkles' }],
          },
        ],
      };
    }

    case 'prismatic-ray':
      return {
        archetype: 'laser', accent: '#0284C7', badge: 'ROW LASER', icon: 'lorc/laser-blast',
        caption: 'Your matches can fire a laser straight across a full row or column.',
        schematicNote: 'Match triggers a laser sweeping across an entire row',
        matchSlots: [0, 4, 8], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 650, stepLabel: '1. Land any match', cards: std, selectedIds: idsOf(std, [0, 4, 8]) },
          {
            durationMs: 1150, stepLabel: '2. Laser sweeps the whole row!', cards: std,
            selectedIds: idsOf(std, [0, 4, 8]), laserRow: 1, laserColor: '#0284C7',
            blastSlots: [3, 4, 5], blastColor: '#0284C7',
            callouts: [{ text: 'ROW LASER!', tone: 'sky', icon: 'lorc/laser-blast' }],
          },
        ],
      };

    case 'chaos-shard':
      return {
        archetype: 'ricochet', accent: '#9333EA', badge: 'CHAIN BOUNCE', icon: 'lorc/lightning-branches',
        caption: 'Matches bounce lightning across extra random cards on the board.',
        schematicNote: 'Match triggers ricocheting bolts across extra slots',
        matchSlots: [0, 3, 6], effectSlots: [1, 5, 7],
        steps: [
          { durationMs: 650, stepLabel: '1. Land a match', cards: std, selectedIds: idsOf(std, [0, 3, 6]) },
          {
            durationMs: 1150, stepLabel: '2. Bolts ricochet to extra cards!', cards: std,
            selectedIds: idsOf(std, [0, 3, 6]), ricochetSlots: [3, 1, 5, 7],
            blastSlots: [1, 5, 7], blastColor: '#9333EA',
            callouts: [{ text: 'CHAIN RICOCHET!', tone: 'purple', icon: 'lorc/lightning-branches' }],
          },
        ],
      };

    case 'war-drum': {
      const powered = buildCards('wd', STD_TRIPLETS, (slot, c) =>
        [0, 1, 2].includes(slot) ? c : { ...c, bonusPoints: 2 }
      );
      return {
        archetype: 'rhythm', accent: '#1D4ED8', badge: '3 QUICK → SLAM', icon: 'delapouite/drum',
        caption: 'Make 3 quick matches to slam the foe and power up the whole board.',
        schematicNote: '3 quick matches → slam + Card Power on every card',
        matchSlots: [0, 1, 2], effectSlots: [3, 4, 5, 6, 7, 8],
        steps: [
          {
            durationMs: 650, stepLabel: '1. Chain 3 quick matches', cards: std, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'War Drum Beat', value: '2 / 3', accent: '#1D4ED8', icon: 'delapouite/drum' },
          },
          {
            durationMs: 1150, stepLabel: '2. Slam + every card gains +2!', cards: powered,
            selectedIds: idsOf(powered, [0, 1, 2]), blastSlots: [4], blastColor: '#EA580C',
            hud: { kind: 'meter', label: 'WAR DRUM!', value: '3 / 3 SLAM!', accent: '#EA580C', icon: 'delapouite/drum' },
            callouts: [{ text: 'SLAM + BOARD POWER!', tone: 'orange', icon: 'delapouite/drum' }],
          },
        ],
      };
    }

    case 'rally-horn': {
      const base = buildCards('rh', BOLT_ROW_TRIPLETS);
      return {
        archetype: 'rhythm', accent: '#D97706', badge: 'EVERY 4th · BOLTS', icon: 'lorc/hunting-horn',
        caption: 'Fires on wave start & every 4th match — use all Bolts to power it up!',
        schematicNote: '4th match with all Bolts boosts Rally permanently',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Match 3 Bolts on Rally beat', cards: base, selectedIds: idsOf(base, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Rally Horn', value: '4 / 4 READY!', accent: '#D97706', icon: 'lorc/hunting-horn' },
          },
          {
            durationMs: 1150, stepLabel: '2. Permanent Bolt Rally boost!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#D97706',
            hud: { kind: 'meter', label: 'BOLT RALLY!', value: '+10 PERM DMG', accent: '#EA580C', icon: 'lorc/hunting-horn' },
            callouts: [{ text: 'BOLT RALLY!', tone: 'gold', icon: 'lorc/hunting-horn' }],
          },
        ],
      };
    }

    case 'amplifier-coil':
      return {
        archetype: 'insight', accent: '#7C3AED', badge: 'NEXT WEAPON ×2', icon: 'lorc/tesla-coil',
        caption: 'Shocks the foe and doubles your very next weapon trigger.',
        schematicNote: 'Match shocks foe & primes ×2 on next weapon fire',
        matchSlots: [0, 1, 2], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 650, stepLabel: '1. Coil shocks & arms ×2', cards: std, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'Amplifier Coil', value: '×2 PRIMED', accent: '#7C3AED', icon: 'lorc/tesla-coil' },
          },
          {
            durationMs: 1100, stepLabel: '2. Next weapon fires twice!', cards: std,
            blastSlots: [3, 4, 5], blastColor: '#7C3AED',
            hud: { kind: 'meter', label: 'DOUBLED!', value: '2× TRIGGER!', accent: '#D97706', icon: 'lorc/tesla-coil' },
            callouts: [{ text: 'WEAPON FIRES ×2!', tone: 'purple', icon: 'lorc/tesla-coil' }],
          },
        ],
      };

    // ── Mark & Hunt Weapons (Zoom/Spotlight Real Badges!) ──────────────────
    case 'pinata': {
      const fresh = buildCards('pn', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, health: 2, bounty: 15, marked: true } : c));
      const cracked = buildCards('pn', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, health: 1, wasSticky: true, bounty: 15, marked: true } : c));
      return {
        archetype: 'magnet', accent: '#DC2626', badge: 'MATCH 2× → POP!', icon: 'delapouite/pinata',
        caption: 'Spot the Piñata badge — match it once to crack, twice to burst open!',
        schematicNote: 'Match the Sticky Piñata twice to burst it for big damage',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the Piñata badge', cards: fresh,
            spotlightSlot: 4, spotlightTag: 'PIÑATA ×2!', spotlightColor: '#DC2626',
          },
          {
            durationMs: 800, stepLabel: '2. First match cracks it (1 left)', cards: cracked,
            selectedIds: idsOf(cracked, [3, 4, 5]), spotlightSlot: 4, spotlightTag: 'CRACKED! 1 MORE', spotlightColor: '#D97706',
          },
          {
            durationMs: 1100, stepLabel: '3. Second match bursts it open!', cards: cracked,
            selectedIds: idsOf(cracked, [1, 4, 7]), blastSlots: [4], blastColor: '#EA580C',
            callouts: [{ text: 'PIÑATA POP!', tone: 'orange', icon: 'delapouite/pinata' }],
          },
        ],
      };
    }

    case 'magnet': {
      const marked = buildCards('mg', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, marked: true, marks: 1 } : c));
      return {
        archetype: 'magnet', accent: '#DC2626', badge: 'SPOT THE MARK', icon: 'lorc/archery-target',
        caption: 'Spot the red Mark badge and include it in your match for bonus damage.',
        schematicNote: 'Spotlight on Marked card → match with 2 partners for bonus',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the red Mark badge', cards: marked,
            spotlightSlot: 4, spotlightTag: 'MARKED!', spotlightColor: '#DC2626',
          },
          { durationMs: 650, stepLabel: '2. Match with 2 partners', cards: marked, selectedIds: idsOf(marked, [3, 4, 5]) },
          {
            durationMs: 1050, stepLabel: '3. Bonus Marked damage!', cards: marked,
            selectedIds: idsOf(marked, [3, 4, 5]), blastSlots: [4], blastColor: '#DC2626',
            callouts: [{ text: 'MARK PAYOUT!', tone: 'crimson', icon: 'lorc/archery-target' }],
          },
        ],
      };
    }

    case 'bounty-poster': {
      const bounty = { attribute: 'color' as const, value: 'purple' as const, left: 3 };
      return {
        archetype: 'magnet', accent: '#DC2626', badge: 'WANTED CARDS', icon: 'delapouite/wanted-reward',
        caption: 'Marks every card with the Wanted trait — match Wanted cards to cash in!',
        schematicNote: 'Wanted badge marks target cards → match them for bounty bonus',
        matchSlots: [2, 5, 8], effectSlots: [2, 5, 8],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot crimson Wanted badges', cards: std,
            boardOverlay: { bounty }, spotlightSlot: 5, spotlightTag: 'WANTED: PURPLE', spotlightColor: '#DC2626',
          },
          { durationMs: 650, stepLabel: '2. Match Wanted cards together', cards: std, boardOverlay: { bounty }, selectedIds: idsOf(std, [2, 5, 8]) },
          {
            durationMs: 1050, stepLabel: '3. Triple Bounty payout!', cards: std,
            boardOverlay: { bounty }, selectedIds: idsOf(std, [2, 5, 8]), blastSlots: [2, 5, 8], blastColor: '#DC2626',
            callouts: [{ text: '3× WANTED PAYOUT!', tone: 'crimson', icon: 'delapouite/wanted-reward' }],
          },
        ],
      };
    }

    case 'greedy-chest': {
      const small = buildCards('gc', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, chest: 10, marked: true } : c));
      const fat = buildCards('gc', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, chest: 26, marked: true } : c));
      return {
        archetype: 'chest', accent: '#B45309', badge: '+10 → +18 → +26', icon: 'delapouite/mimic-chest',
        caption: 'Skip the Chest card to fatten it, then match it to burst open!',
        schematicNote: 'Leave Chest untouched to grow, then match to cash out',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Match around the Chest to grow it', cards: small,
            selectedIds: idsOf(small, [0, 1, 2]), spotlightSlot: 4, spotlightTag: 'GROWING!', spotlightColor: '#B45309',
          },
          {
            durationMs: 750, stepLabel: '2. Chest fattens up!', cards: fat,
            spotlightSlot: 4, spotlightTag: '+26! MATCH NOW!', spotlightColor: '#DC2626',
          },
          {
            durationMs: 1050, stepLabel: '3. Match to burst it open!', cards: fat,
            selectedIds: idsOf(fat, [3, 4, 5]), blastSlots: [4], blastColor: '#D97706',
            callouts: [{ text: 'CHEST BURST!', tone: 'gold', icon: 'delapouite/mimic-chest' }],
          },
        ],
      };
    }

    case 'hot-potato': {
      const atTop = buildCards('hp', STD_TRIPLETS, (slot, c) => (slot === 1 ? { ...c, hot: true, marked: true } : c));
      const atMid = buildCards('hp', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, hot: true, marked: true } : c));
      return {
        archetype: 'hazard', accent: '#DC2626', badge: 'HOT POTATO', icon: 'delapouite/potato',
        caption: 'Spot the jumping Hot Potato badge — match it for fire & bonus damage!',
        schematicNote: 'Hot Potato jumps across cards → match cleanly for fire bonus',
        matchSlots: [3, 4, 5], effectSlots: [4, 7],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 700, stepLabel: '1. Spot the Hot Potato badge', cards: atTop,
            boardOverlay: { potatoAtMs: 12000 }, clockMs: 5000,
            spotlightSlot: 1, spotlightTag: 'HOT POTATO!', spotlightColor: '#DC2626',
          },
          {
            durationMs: 700, stepLabel: '2. Jumps — match it cleanly!', cards: atMid,
            boardOverlay: { potatoAtMs: 12000 }, clockMs: 8000,
            arrow: { fromSlot: 1, toSlot: 4, color: '#DC2626' }, selectedIds: idsOf(atMid, [3, 4, 5]),
          },
          {
            durationMs: 1050, stepLabel: '3. Fiery bonus damage!', cards: atMid,
            selectedIds: idsOf(atMid, [3, 4, 5]), blastSlots: [4, 7], blastColor: '#DC2626',
            callouts: [{ text: 'HOT POTATO + FIRE!', tone: 'crimson', icon: 'delapouite/potato' }],
          },
        ],
      };
    }

    // ── Coins & Hints ──────────────────────────────────────────────────────
    case 'fortunes-favor': {
      const gold = buildCards('ff', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, bonusMoney: 3 } : c));
      return {
        archetype: 'insight', accent: '#D97706', badge: 'GOLD CARDS +¢', icon: 'lorc/crown-coin',
        caption: 'Drops bonus coins and turns a card Gold every 3rd match.',
        schematicNote: 'Every 3rd match turns a card Gold for extra coins',
        matchSlots: [0, 1, 2], effectSlots: [4],
        steps: [
          { durationMs: 650, stepLabel: '1. Match to earn coins', cards: std, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1150, stepLabel: '2. Turns a card Gold (+3 coins)!', cards: gold,
            spotlightSlot: 4, spotlightTag: 'GOLD CARD!', spotlightColor: '#D97706',
            callouts: [{ text: '+COINS & GOLD CARD!', tone: 'gold', icon: 'lorc/crown-coin' }],
          },
        ],
      };
    }

    case 'fortunes-blessing': {
      const gold = buildCards('fb', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, bonusMoney: 3 } : c));
      return {
        archetype: 'insight', accent: '#D97706', badge: 'COINS → HINTS', icon: 'caro-asercion/tarot-10-wheel-of-fortune',
        caption: 'Gold & Holo cards pay extra coins — and earned coins can grant Hints!',
        schematicNote: 'Match Gold cards for bonus coins + chance for a free Hint',
        matchSlots: [3, 4, 5], effectSlots: [4],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Match a Gold card', cards: gold,
            spotlightSlot: 4, spotlightTag: 'GOLD +3', spotlightColor: '#D97706',
            hud: { kind: 'hints', count: 1 },
          },
          {
            durationMs: 1100, stepLabel: '2. Extra coins → +1 Hint!', cards: gold,
            selectedIds: idsOf(gold, [3, 4, 5]), blastSlots: [4], blastColor: '#D97706',
            hud: { kind: 'hints', count: 2 },
            callouts: [{ text: '+COINS → +1 HINT!', tone: 'gold', icon: 'lorc/light-bulb' }],
          },
        ],
      };
    }

    case 'crystal-orb':
      return {
        archetype: 'insight', accent: '#0284C7', badge: 'HINT → FREEZE', icon: 'lorc/floating-crystal',
        caption: 'Starts with extra Hints — tapping a Hint freezes the clock & foe!',
        schematicNote: 'Tap Hint to light up a match and freeze the clock',
        matchSlots: [0, 4, 8], effectSlots: [0, 4, 8],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Tap Hint to light a match', cards: std,
            hintIds: idsOf(std, [0, 4, 8]), hud: { kind: 'hints', count: 3, pressed: true },
          },
          {
            durationMs: 1100, stepLabel: '2. Clock & foe freeze!', cards: std,
            selectedIds: idsOf(std, [0, 4, 8]),
            hud: { kind: 'timer', seconds: 42, frozen: true, delta: 'FROZEN!' },
            callouts: [{ text: 'TIME FROZEN!', tone: 'sky', icon: 'lorc/snowflake-1' }],
          },
        ],
      };

    case 'seeker-lens':
      return {
        archetype: 'insight', accent: '#7C3AED', badge: 'HOLD HINTS → +DMG', icon: 'lorc/light-bulb',
        caption: 'Earns Hints on matches — every unspent Hint boosts match damage.',
        schematicNote: 'Unspent Hints add bonus damage to every match',
        matchSlots: [0, 4, 8], effectSlots: [0, 4, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Match to earn & save Hints', cards: std, selectedIds: idsOf(std, [0, 4, 8]), hud: { kind: 'hints', count: 2 } },
          {
            durationMs: 1100, stepLabel: '2. Held Hints boost damage!', cards: std,
            selectedIds: idsOf(std, [0, 4, 8]), blastSlots: [4], blastColor: '#7C3AED',
            hud: { kind: 'hints', count: 3 },
            callouts: [{ text: '+1 HINT · +DMG!', tone: 'purple', icon: 'lorc/light-bulb' }],
          },
        ],
      };

    // ── Links & Connections ────────────────────────────────────────────────
    case 'connector': {
      const conns = [link('cn-1', 4, 8)];
      return {
        archetype: 'link', accent: '#0F766E', badge: 'LINKED PAIR', icon: 'lorc/linked-rings',
        caption: 'Links two spots — clearing one snaps its linked partner too.',
        schematicNote: 'Matching a linked card automatically clears its partner',
        matchSlots: [3, 4, 5], effectSlots: [8],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 700, stepLabel: '1. Colored cord links two cards', cards: std, connections: conns,
            spotlightSlot: 4, spotlightTag: 'LINKED!', spotlightColor: '#0D9488',
          },
          { durationMs: 650, stepLabel: '2. Match either linked card', cards: std, connections: conns, selectedIds: idsOf(std, [3, 4, 5]) },
          {
            durationMs: 1050, stepLabel: '3. Linked partner snaps too!', cards: std, connections: conns,
            selectedIds: idsOf(std, [3, 4, 5]), blastSlots: [8], blastColor: '#0D9488',
            callouts: [{ text: 'LINK SNAPPED!', tone: 'teal', icon: 'lorc/linked-rings' }],
          },
        ],
      };
    }

    case 'web-weaver': {
      const conns = [link('ww-1', 0, 4), link('ww-2', 2, 6)];
      return {
        archetype: 'link', accent: '#0F766E', badge: 'WAVE WEB', icon: 'lorc/cobweb',
        caption: 'Starts every wave with Links and strikes the foe whenever one snaps.',
        schematicNote: 'Pre-wired links snap together for bonus strike damage',
        matchSlots: [0, 1, 2], effectSlots: [4, 6],
        steps: [
          { durationMs: 700, stepLabel: '1. Pre-wired wave links', cards: std, connections: conns, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1100, stepLabel: '2. Both linked partners snap!', cards: std, connections: conns,
            selectedIds: idsOf(std, [0, 1, 2]), blastSlots: [4, 6], blastColor: '#0F766E',
            callouts: [{ text: 'WEB SNAP +DMG!', tone: 'teal', icon: 'lorc/cobweb' }],
          },
        ],
      };
    }

    case 'echo-chamber': {
      const conns = [link('ec-1', 1, 7)];
      return {
        archetype: 'link', accent: '#0284C7', badge: 'SNAP → +TIME', icon: 'lorc/resonance',
        caption: 'Snapping linked cards adds extra seconds right onto your clock.',
        schematicNote: 'Break a linked pair to gain bonus clock seconds',
        matchSlots: [0, 1, 2], effectSlots: [7],
        steps: [
          { durationMs: 650, stepLabel: '1. Match a linked card', cards: std, connections: conns, selectedIds: idsOf(std, [0, 1, 2]), hud: { kind: 'timer', seconds: 45 } },
          {
            durationMs: 1100, stepLabel: '2. Snap adds bonus clock time!', cards: std, connections: conns,
            selectedIds: idsOf(std, [0, 1, 2]), blastSlots: [7], blastColor: '#0284C7',
            hud: { kind: 'timer', seconds: 48, delta: '+3s!' },
            callouts: [{ text: 'SNAP → +TIME!', tone: 'sky', icon: 'lorc/stopwatch' }],
          },
        ],
      };
    }

    case 'neural-network': {
      const conns = [link('nn-1', 0, 4), link('nn-2', 4, 8)];
      return {
        archetype: 'link', accent: '#7C3AED', badge: '3-CARD BRANCH', icon: 'lorc/brainstorm',
        caption: 'Links can branch into a 3rd card for huge chain clears.',
        schematicNote: 'Clearing 1 card snaps the whole 3-card branch',
        matchSlots: [0, 1, 2], effectSlots: [4, 8],
        steps: [
          { durationMs: 700, stepLabel: '1. Links branch to a 3rd card', cards: std, connections: conns, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1100, stepLabel: '2. Whole branch clears at once!', cards: std, connections: conns,
            selectedIds: idsOf(std, [0, 1, 2]), blastSlots: [4, 8], blastColor: '#7C3AED',
            callouts: [{ text: 'BRANCH SNAP!', tone: 'purple', icon: 'lorc/brainstorm' }],
          },
        ],
      };
    }

    case 'revenge-linker': {
      const conns = [link('rl-1', 1, 7)];
      return {
        archetype: 'link', accent: '#DC2626', badge: 'LINK + PAYBACK', icon: 'lorc/linked-rings',
        caption: 'Links cards regularly and blasts back if you ever lose a heart.',
        schematicNote: 'Every 4th match or hurt triggers Link + blast payback',
        matchSlots: [0, 1, 2], effectSlots: [1, 7],
        steps: [
          { durationMs: 650, stepLabel: '1. Links & guards against hits', cards: std, connections: conns, hud: { kind: 'hearts', current: 2, max: 3, deltaText: 'Payback ready!' } },
          {
            durationMs: 1100, stepLabel: '2. Blasts & snaps linked cards!', cards: std, connections: conns,
            blastSlots: [1, 7], blastColor: '#DC2626',
            callouts: [{ text: 'REVENGE BLAST!', tone: 'crimson', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    // ── Echoes ─────────────────────────────────────────────────────────────
    case 'echo-stone':
      return {
        archetype: 'echo', accent: '#2563EB', badge: 'AUTO ECHO', icon: 'lorc/echo-ripples',
        caption: 'Automatically fires a free bonus Echo Match right after yours!',
        schematicNote: 'Your match triggers a second automatic Echo Match',
        matchSlots: [0, 1, 2], effectSlots: [6, 7, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. You land a match', cards: std, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1150, stepLabel: '2. Free Echo Match fires automatically!', cards: std,
            matchedIds: idsOf(std, [0, 1, 2]), hintIds: idsOf(std, [6, 7, 8]),
            blastSlots: [6, 7, 8], blastColor: '#2563EB',
            callouts: [{ text: 'ECHO MATCH!', tone: 'sky', icon: 'lorc/echo-ripples' }],
          },
        ],
      };

    case 'chain-reaction':
      return {
        archetype: 'echo', accent: '#7C3AED', badge: 'DOUBLE ECHO', icon: 'lorc/lightning-branches',
        caption: 'Your Echo Match can chain straight into a second Echo Match!',
        schematicNote: 'Your match → Echo #1 → Echo #2 chain',
        matchSlots: [0, 1, 2], effectSlots: [3, 4, 5, 6, 7, 8],
        staticStepIndex: 2,
        steps: [
          { durationMs: 550, stepLabel: '1. Your match', cards: std, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 650, stepLabel: '2. Echo #1 fires!', cards: std,
            matchedIds: idsOf(std, [0, 1, 2]), hintIds: idsOf(std, [3, 4, 5]),
            blastSlots: [3, 4, 5], blastColor: '#2563EB',
            callouts: [{ text: 'ECHO #1!', tone: 'sky' }],
          },
          {
            durationMs: 1050, stepLabel: '3. Chains into Echo #2!', cards: std,
            matchedIds: idsOf(std, [0, 1, 2, 3, 4, 5]), hintIds: idsOf(std, [6, 7, 8]),
            blastSlots: [6, 7, 8], blastColor: '#7C3AED',
            callouts: [{ text: 'DOUBLE ECHO!', tone: 'purple', icon: 'lorc/lightning-branches' }],
          },
        ],
      };

    case 'temporal-rift':
      return {
        archetype: 'echo', accent: '#0284C7', badge: '+TIME → ECHO', icon: 'lorc/time-trap',
        caption: 'Adds extra time — and every time gain can trigger an Echo Match.',
        schematicNote: 'Gaining time triggers a bonus automatic Echo Match',
        matchSlots: [0, 1, 2], effectSlots: [6, 7, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Match gains clock time', cards: std, selectedIds: idsOf(std, [0, 1, 2]), hud: { kind: 'timer', seconds: 40, delta: '+5s!' } },
          {
            durationMs: 1100, stepLabel: '2. Time gain triggers Echo!', cards: std,
            hintIds: idsOf(std, [6, 7, 8]), blastSlots: [6, 7, 8], blastColor: '#0284C7',
            hud: { kind: 'timer', seconds: 45, delta: 'ECHO!' },
            callouts: [{ text: '+TIME → ECHO!', tone: 'sky', icon: 'lorc/echo-ripples' }],
          },
        ],
      };

    case 'cascade-core': {
      const burned = buildCards('cc', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, onFire: true } : c));
      return {
        archetype: 'fire', accent: '#EA580C', badge: 'ECHO → FIRE', icon: 'lorc/fire-ring',
        caption: 'Bonus Echo Matches can light another card on fire!',
        schematicNote: 'Echo Match sparks a blazing fire on the board',
        matchSlots: [0, 1, 2], effectSlots: [4, 6, 7, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Echo Match fires', cards: std, selectedIds: idsOf(std, [0, 1, 2]), hintIds: idsOf(std, [6, 7, 8]) },
          {
            durationMs: 1100, stepLabel: '2. Ignites a burning card!', cards: burned,
            hintIds: idsOf(burned, [6, 7, 8]), blastSlots: [4], blastColor: '#DC2626',
            callouts: [{ text: 'ECHO → IGNITE!', tone: 'crimson', icon: 'lorc/campfire' }],
          },
        ],
      };
    }

    // ── Board Shapers & Spatial Tactics ────────────────────────────────────
    case 'field-stone': {
      const big = buildCards('fst', [...STD_TRIPLETS, ...EXTRA_ROW_TRIPLETS]);
      return {
        archetype: 'board', accent: '#15803D', badge: '+3 BOARD CARDS', icon: 'lorc/field',
        caption: 'Starts every fight with extra cards on the board for easier matches.',
        schematicNote: 'Expands the board from 9 → 12 cards right from the start',
        matchSlots: [0, 4, 8], effectSlots: [9, 10, 11],
        steps: [
          { durationMs: 700, stepLabel: '1. Standard board (9 cards)', cards: std, hud: { kind: 'meter', label: 'Board Size', value: '9 cards' } },
          {
            durationMs: 1200, stepLabel: '2. Starts with +3 extra cards!', cards: big,
            spotlightSlot: 10, spotlightTag: '+3 CARDS!', spotlightColor: '#15803D',
            hud: { kind: 'meter', label: 'Field Stone', value: '12 cards (+3)', accent: '#15803D', icon: 'lorc/field' },
            callouts: [{ text: 'BIGGER BOARD!', tone: 'teal', icon: 'lorc/field' }],
          },
        ],
      };
    }

    case 'growth-seed': {
      const grown = buildCards('gs', [...STD_TRIPLETS, EXTRA_ROW_TRIPLETS[0]], (slot, c) =>
        slot < 9 ? { ...c, bonusPoints: 4 } : c
      );
      return {
        archetype: 'board', accent: '#15803D', badge: 'GROW + POWER', icon: 'delapouite/card-exchange',
        caption: 'Matches can grow the board and add +4 power to every current card.',
        schematicNote: 'Adds a new card and powers up every card on the board',
        matchSlots: [0, 1, 2], effectSlots: [9],
        steps: [
          { durationMs: 650, stepLabel: '1. Land a match', cards: std, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1150, stepLabel: '2. Board grows + all cards +4!', cards: grown,
            spotlightSlot: 9, spotlightTag: 'NEW CARD!', spotlightColor: '#15803D',
            callouts: [{ text: 'GROW +4 POWER!', tone: 'teal' }],
          },
        ],
      };
    }

    case 'clarity-lens': {
      const clear = buildCards('cl', STD_TRIPLETS.map(([sh, , n]) => [sh, 'red', n] as const), (_s, c) => ({ ...c, bonusPoints: 4 }));
      return {
        archetype: 'board', accent: '#0F766E', badge: 'SIMPLIFY BOARD', icon: 'lorc/magnifying-glass',
        caption: 'Periodically makes one trait match across the whole board + boosts cards.',
        schematicNote: 'Board turns all one color + gains bonus Card Power',
        matchSlots: [0, 4, 8], effectSlots: [0, 1, 2, 3, 4, 5, 6, 7, 8],
        steps: [
          { durationMs: 700, stepLabel: '1. Mixed colors on board', cards: std },
          {
            durationMs: 1150, stepLabel: '2. All Orange + bonus power!', cards: clear,
            selectedIds: idsOf(clear, [0, 4, 8]),
            callouts: [{ text: 'CLARITY + POWER!', tone: 'teal', icon: 'lorc/magnifying-glass' }],
          },
        ],
      };
    }

    case 'wild-card': {
      const wild = buildCards('wc', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, isWild: true, holo: true } : c));
      const wildAfter = buildCards('wc', STD_TRIPLETS, (slot, c) =>
        slot === 4 ? { ...c, isWild: true, holo: true } : { ...c, bonusPoints: 2 }
      );
      return {
        archetype: 'board', accent: '#7C3AED', badge: 'WILD JOKER', icon: 'delapouite/card-joker',
        caption: 'Deals a Holo Wild Card that completes ANY match and powers the board!',
        schematicNote: 'Wild Joker pairs with any 2 cards + powers whole board',
        matchSlots: [0, 4, 5], effectSlots: [4],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the Holo Wild Joker', cards: wild,
            spotlightSlot: 4, spotlightTag: 'WILD JOKER!', spotlightColor: '#7C3AED',
          },
          {
            durationMs: 1100, stepLabel: '2. Matches ANY 2 cards +2 power!', cards: wildAfter,
            selectedIds: idsOf(wildAfter, [0, 4, 5]), blastSlots: [4], blastColor: '#7C3AED',
            callouts: [{ text: 'ANY MATCH +2 POWER!', tone: 'purple', icon: 'delapouite/card-joker' }],
          },
        ],
      };
    }

    case 'giant-card': {
      const giant = buildCards('gc', LONG_SHOT_TRIPLETS, (slot, c) => {
        if (slot === 0) return { ...c, isGiant: true, giantFootprint: [0, 1, 3, 4] };
        if (slot === 1 || slot === 3 || slot === 4) return { ...c, giantHostId: 'gc-0' };
        return c;
      });
      return {
        archetype: 'board', accent: '#CA8A04', badge: '2×2 → ×3 HIT', icon: 'delapouite/giant-card',
        caption: 'Fuses 4 spots into a Giant 2×2 Card that triples your match damage!',
        schematicNote: 'Include the 2×2 Giant Card in a match for ×3 damage',
        matchSlots: [0, 2, 7], effectSlots: [0],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. 4 spots fuse into a Giant Card', cards: giant,
            spotlightSlot: 0, spotlightTag: 'GIANT ×3!', spotlightColor: '#CA8A04',
          },
          {
            durationMs: 1100, stepLabel: '2. Match it for triple damage!', cards: giant,
            selectedIds: idsOf(giant, [0, 2, 7]), blastSlots: [0], blastColor: '#CA8A04',
            callouts: [{ text: 'GIANT ×3 HIT!', tone: 'gold', icon: 'delapouite/giant-card' }],
          },
        ],
      };
    }

    case 'paint-roller': {
      const base = buildCards('pr', PURPLE_ROW_TRIPLETS);
      const painted = buildCards('pr', PURPLE_ROW_TRIPLETS, (slot, c) =>
        [0, 1, 2, 6, 7, 8].includes(slot) ? { ...c, color: 'purple', bonusPoints: 2 } : c
      );
      return {
        archetype: 'board', accent: '#7C3AED', badge: 'COLOR SPLASH', icon: 'delapouite/paint-roller',
        caption: 'Same-color matches splash that color and power onto touching neighbors.',
        schematicNote: 'Match 3 Purple cards → touching cards repaint Purple +2',
        matchSlots: [3, 4, 5], effectSlots: [0, 1, 2, 6, 7, 8],
        steps: [
          { durationMs: 700, stepLabel: '1. Match 3 Purple cards', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1150, stepLabel: '2. Neighbors repaint Purple +2!', cards: painted,
            blastSlots: [0, 1, 2, 6, 7, 8], blastColor: '#7C3AED',
            callouts: [{ text: 'PAINTED PURPLE +2!', tone: 'purple', icon: 'delapouite/paint-roller' }],
          },
        ],
      };
    }

    case 'falling-tiles': {
      const fallen = buildCards('ft', STD_TRIPLETS, (slot, c) =>
        slot >= 6 ? { ...c, bonusPoints: 4 } : c
      );
      return {
        archetype: 'board', accent: '#0284C7', badge: 'GRAVITY DROP', icon: 'delapouite/falling-blocks',
        caption: 'Cards fall downward into cleared spots and gain power per row dropped.',
        schematicNote: 'Clear bottom cards → upper cards fall and gain Card Power',
        matchSlots: [6, 7, 8], effectSlots: [6, 7, 8],
        steps: [
          { durationMs: 700, stepLabel: '1. Clear cards near the bottom', cards: std, selectedIds: idsOf(std, [6, 7, 8]) },
          {
            durationMs: 1150, stepLabel: '2. Fallen cards gain +4 power!', cards: fallen,
            arrow: { fromSlot: 1, toSlot: 7, color: '#0284C7' },
            spotlightSlot: 7, spotlightTag: 'DROPPED +4!', spotlightColor: '#0284C7',
            callouts: [{ text: 'GRAVITY +4 POWER!', tone: 'sky', icon: 'delapouite/falling-blocks' }],
          },
        ],
      };
    }

    case 'neat-freak':
      return {
        archetype: 'board', accent: '#0F766E', badge: 'SORT + CLUSTER', icon: 'delapouite/feather-duster',
        caption: 'Sorts the board neatly by color and shape — touching clusters hit huge!',
        schematicNote: 'Sorted board → match 3 touching cards for cluster bonus',
        matchSlots: [0, 1, 2], effectSlots: [0, 1, 2],
        steps: [
          { durationMs: 700, stepLabel: '1. Auto-sorts by color & shape', cards: std, selectedIds: idsOf(std, [0, 1, 2]) },
          {
            durationMs: 1100, stepLabel: '2. Touching cluster deals +60%!', cards: std,
            selectedIds: idsOf(std, [0, 1, 2]), blastSlots: [0, 1, 2], blastColor: '#0F766E',
            callouts: [{ text: 'NEAT CLUSTER +60%!', tone: 'teal', icon: 'delapouite/feather-duster' }],
          },
        ],
      };

    case 'card-lasso': {
      const base = buildCards('cl', LASSO_TRIPLETS);
      const boxed = buildCards('cl', LASSO_TRIPLETS, (slot, c) =>
        [1, 3, 4, 5, 6, 7].includes(slot) ? { ...c, bonusPoints: 1 } : c
      );
      return {
        archetype: 'blast', accent: '#D97706', badge: 'BOX BONUS', icon: 'delapouite/lasso',
        caption: 'Stretch your match across corners to trap untouched cards in a box!',
        schematicNote: 'Opposite corners box interior cards for bonus damage & power',
        matchSlots: [0, 2, 8], effectSlots: [1, 3, 4, 5, 6, 7],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Stretch 3 cards into corners', cards: base,
            selectedIds: idsOf(base, [0, 2, 8]), lassoBox: { r0: 0, c0: 0, r1: 2, c1: 2 },
          },
          {
            durationMs: 1150, stepLabel: '2. Every boxed card pays & powers!', cards: boxed,
            selectedIds: idsOf(boxed, [0, 2, 8]), lassoBox: { r0: 0, c0: 0, r1: 2, c1: 2 },
            callouts: [{ text: 'LASSO BOX BONUS!', tone: 'gold', icon: 'delapouite/lasso' }],
          },
        ],
      };
    }

    case 'bowling-ball':
      return {
        archetype: 'laser', accent: '#EA580C', badge: '3 IN LINE = 5×', icon: 'delapouite/bowling-strike',
        caption: 'Line up cards in a row or column — all 3 in one line scores a 5× STRIKE!',
        schematicNote: '3 matched cards in one row bowl straight through for a Strike',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 700, stepLabel: '1. Align 3 cards in one line', cards: std, selectedIds: idsOf(std, [3, 4, 5]) },
          {
            durationMs: 1150, stepLabel: '2. 5× Pin-Damage STRIKE!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), laserRow: 1, laserColor: '#EA580C',
            blastSlots: [3, 4, 5], blastColor: '#EA580C',
            callouts: [{ text: 'STRIKE! 5× LINE!', tone: 'orange', icon: 'delapouite/bowling-strike' }],
          },
        ],
      };

    case 'board-pendulum': {
      const topOverlay = { pendulumTargetCardIds: new Set(idsOf(std, [0, 1, 2])) };
      const botOverlay = { pendulumTargetCardIds: new Set(idsOf(std, [6, 7, 8])) };
      return {
        archetype: 'rhythm', accent: '#D97706', badge: 'TOP ↔ BOTTOM', icon: 'delapouite/pendulum-swing',
        caption: 'Alternate matches in the top half and bottom half for growing hits!',
        schematicNote: 'Swing top → bottom → stacks damage & blasts the middle',
        matchSlots: [0, 1, 2], effectSlots: [4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Match inside top half', cards: std,
            boardOverlay: topOverlay, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'Pendulum', value: 'TOP ✓', accent: '#D97706', icon: 'delapouite/pendulum-swing' },
          },
          {
            durationMs: 1150, stepLabel: '2. Swing to bottom → blasts middle!', cards: std,
            boardOverlay: botOverlay, selectedIds: idsOf(std, [6, 7, 8]),
            blastSlots: [4], blastColor: '#D97706',
            hud: { kind: 'meter', label: 'SWING ×2!', value: 'BOTTOM ✓', accent: '#EA580C', icon: 'delapouite/pendulum-swing' },
            callouts: [{ text: 'SWING + MIDDLE BLAST!', tone: 'gold', icon: 'delapouite/pendulum-swing' }],
          },
        ],
      };
    }

    case 'long-shot': {
      const base = buildCards('ls', LONG_SHOT_TRIPLETS);
      return {
        archetype: 'tightrope', accent: '#0F766E', badge: 'NO TOUCHING', icon: 'delapouite/spyglass',
        caption: 'Pick 3 cards that never touch each other — farther apart hits harder!',
        schematicNote: 'Non-touching spread earns a distance damage multiplier',
        matchSlots: [0, 2, 7], effectSlots: [0, 2, 7],
        steps: [
          { durationMs: 700, stepLabel: '1. Pick 3 non-touching cards', cards: base, selectedIds: idsOf(base, [0, 2, 7]) },
          {
            durationMs: 1100, stepLabel: '2. Wide gap multiplies damage!', cards: base,
            selectedIds: idsOf(base, [0, 2, 7]), blastSlots: [0, 2, 7], blastColor: '#0F766E',
            callouts: [{ text: 'LONG SHOT BONUS!', tone: 'teal', icon: 'delapouite/spyglass' }],
          },
        ],
      };
    }

    case 'bingo-card': {
      const preStamp = { bingoStampedCardIds: new Set(idsOf(std, [3, 4])) };
      const fullStamp = { bingoStampedCardIds: new Set(idsOf(std, [3, 4, 5])) };
      return {
        archetype: 'magnet', accent: '#DC2626', badge: 'DAUB A LINE!', icon: 'delapouite/bingo',
        caption: 'Stamps every matched spot — complete a row, column, or diagonal for BINGO!',
        schematicNote: 'Complete 3 stamped spots in a line to blast that whole line',
        matchSlots: [2, 5, 8], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Stamp the final spot in a line', cards: std,
            boardOverlay: preStamp, selectedIds: idsOf(std, [2, 5, 8]),
            spotlightSlot: 5, spotlightTag: 'FINISH LINE!', spotlightColor: '#DC2626',
          },
          {
            durationMs: 1150, stepLabel: '2. BINGO blasts the full line!', cards: std,
            boardOverlay: fullStamp, laserRow: 1, laserColor: '#DC2626',
            blastSlots: [3, 4, 5], blastColor: '#DC2626',
            callouts: [{ text: 'BINGO! LINE BLAST!', tone: 'crimson', icon: 'delapouite/bingo' }],
          },
        ],
      };
    }

    case 'polar-opposites':
      return {
        archetype: 'rainbow', accent: '#0284C7', badge: 'NO SHARED TRAIT', icon: 'delapouite/polar-star',
        caption: 'Share no colors or no shapes with your last match for Double Damage!',
        schematicNote: 'All Orange → All Blue (zero overlap) = ×2 damage',
        matchSlots: [1, 4, 7], effectSlots: [1, 4, 7],
        steps: [
          {
            durationMs: 700, stepLabel: '1. First: All Orange match', cards: std, selectedIds: idsOf(std, [0, 3, 6]),
            hud: { kind: 'meter', label: 'Last Match', value: 'ALL ORANGE', accent: '#EA580C' },
          },
          {
            durationMs: 1150, stepLabel: '2. Next: All Blue → Double Damage!', cards: std,
            selectedIds: idsOf(std, [1, 4, 7]), blastSlots: [1, 4, 7], blastColor: '#0284C7',
            hud: { kind: 'meter', label: 'OPPOSITES!', value: 'ALL BLUE · ×2!', accent: '#0284C7' },
            callouts: [{ text: 'OPPOSITES ×2!', tone: 'sky', icon: 'delapouite/polar-star' }],
          },
        ],
      };

    case 'keystone-crown': {
      const crowned = buildCards('kc', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, keystoneCount: 5 } : c));
      return {
        archetype: 'insight', accent: '#2563EB', badge: 'TOP HUB CARD', icon: 'delapouite/keystone-crown',
        caption: 'Crowns the card inside the most live matches so you spot matches fast.',
        schematicNote: 'Blue crown marks the #1 hub card on the board',
        matchSlots: [3, 4, 5], effectSlots: [4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Follow the blue Crown badge', cards: crowned,
            spotlightSlot: 4, spotlightTag: 'HUB: 5 MATCHES', spotlightColor: '#2563EB',
          },
          {
            durationMs: 1050, stepLabel: '2. Build fast matches through it!', cards: crowned,
            selectedIds: idsOf(crowned, [3, 4, 5]),
            callouts: [{ text: 'FAST HUB SCAN!', tone: 'sky', icon: 'delapouite/keystone-crown' }],
          },
        ],
      };
    }

    case 'golden-goose': {
      const egg = buildCards('gg', STD_TRIPLETS, (slot, c) => (slot === 0 ? { ...c, goldenEgg: true } : c));
      const hatched = buildCards('gg', STD_TRIPLETS, (slot, c) =>
        slot === 0 ? { ...c, goldenEgg: true } : slot === 4 ? { ...c, holo: true, bonusMoney: 3 } : c
      );
      return {
        archetype: 'chest', accent: '#CA8A04', badge: 'PROTECT EGG', icon: 'delapouite/golden-egg',
        caption: 'Leave the Golden Egg untouched — every other match hatches Holo or Gold!',
        schematicNote: 'Avoid matching the Egg to hatch Holo & Gold cards',
        matchSlots: [6, 7, 8], effectSlots: [4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Avoid the Golden Egg!', cards: egg,
            spotlightSlot: 0, spotlightTag: 'PROTECT EGG!', spotlightColor: '#CA8A04',
            selectedIds: idsOf(egg, [6, 7, 8]),
          },
          {
            durationMs: 1150, stepLabel: '2. Safe match hatches Holo + Gold!', cards: hatched,
            spotlightSlot: 4, spotlightTag: 'HATCHED!', spotlightColor: '#7C3AED',
            callouts: [{ text: 'HATCHED HOLO + GOLD!', tone: 'gold', icon: 'delapouite/golden-egg' }],
          },
        ],
      };
    }

    // ── Sustain & Time ─────────────────────────────────────────────────────
    case 'life-vessel':
      return {
        archetype: 'sustain', accent: '#0F766E', badge: '+MAX ♥ & HEAL', icon: 'lorc/heart-inside',
        caption: 'Starts with an extra Max Heart and gives matches a chance to heal.',
        schematicNote: '+1 Max Heart at start + heal chance on every match',
        matchSlots: [3, 4, 5], effectSlots: [4],
        steps: [
          { durationMs: 650, stepLabel: '1. Extra Max Heart at start', cards: std, selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'hearts', current: 3, max: 4, deltaText: '+1 Max ♥' } },
          {
            durationMs: 1100, stepLabel: '2. Matches can heal +1 Heart!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'hearts', current: 4, max: 4, deltaText: '+1 ♥ HEALED!' },
            callouts: [{ text: '+1 HEART HEALED!', tone: 'teal', icon: 'lorc/shining-heart' }],
          },
        ],
      };

    case 'mending-charm':
      return {
        archetype: 'sustain', accent: '#0F766E', badge: 'HEAL / SHIELD', icon: 'lorc/shining-heart',
        caption: 'Heals a heart on match — or grants a protective Shield at full hearts!',
        schematicNote: 'Heals lost ♥ or adds a blue Overshield at full hearts',
        matchSlots: [3, 4, 5], effectSlots: [4],
        steps: [
          { durationMs: 650, stepLabel: '1. Match at full hearts', cards: std, selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'hearts', current: 3, max: 3, deltaText: 'Full ♥' } },
          {
            durationMs: 1100, stepLabel: '2. Grants protective Shield!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'hearts', current: 3, max: 3, shield: 1, deltaText: '+1 SHIELD!' },
            callouts: [{ text: '+1 OVERSHIELD!', tone: 'sky', icon: 'lorc/checked-shield' }],
          },
        ],
      };

    case 'life-link': {
      const conns = [link('ll-1', 3, 5)];
      return {
        archetype: 'blast', accent: '#0F766E', badge: 'SHIELD + BLAST', icon: 'lorc/broken-heart',
        caption: 'Grants extra heart & wave Shield — blasts & links at full hearts!',
        schematicNote: 'Full hearts blast + link; getting hurt blasts back',
        matchSlots: [0, 1, 2], effectSlots: [4, 7],
        steps: [
          { durationMs: 650, stepLabel: '1. Extra heart & wave Shield', cards: std, selectedIds: idsOf(std, [0, 1, 2]), hud: { kind: 'hearts', current: 4, max: 4, shield: 1, deltaText: 'Full ♥' } },
          {
            durationMs: 1100, stepLabel: '2. Blasts cards & links a pair!', cards: std, connections: conns,
            blastSlots: [4, 7], blastColor: '#0F766E',
            hud: { kind: 'hearts', current: 4, max: 4, shield: 1, deltaText: 'BLAST + LINK!' },
            callouts: [{ text: 'FULL ♥ BLAST + LINK!', tone: 'teal' }],
          },
        ],
      };
    }

    case 'soul-harvest':
      return {
        archetype: 'sustain', accent: '#0F766E', badge: 'CLEAR → HEAL', icon: 'lorc/death-note',
        caption: 'Ricochets extra cards — extra clears can heal you and strike back!',
        schematicNote: 'Extra destroyed cards heal you & hit the enemy',
        matchSlots: [0, 3, 6], effectSlots: [5, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Ricochet destroys extra cards', cards: std, selectedIds: idsOf(std, [0, 3, 6]), hud: { kind: 'hearts', current: 2, max: 3 } },
          {
            durationMs: 1100, stepLabel: '2. Extra clears heal & strike!', cards: std,
            ricochetSlots: [3, 5, 8], blastSlots: [5, 8], blastColor: '#0F766E',
            hud: { kind: 'hearts', current: 3, max: 3, deltaText: '+1 ♥ & STRIKE!' },
            callouts: [{ text: 'HEAL + STRIKE!', tone: 'teal', icon: 'lorc/shining-heart' }],
          },
        ],
      };

    case 'chrono-shard':
      return {
        archetype: 'insight', accent: '#0284C7', badge: '+TIME & SLOW', icon: 'lorc/hourglass',
        caption: 'Adds extra seconds and slows the clock (or boosts untimed damage).',
        schematicNote: 'Extra starting seconds + slower fight clock',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 650, stepLabel: '1. Starts with extra clock time', cards: std, selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'timer', seconds: 60 } },
          {
            durationMs: 1100, stepLabel: '2. Longer, slower clock!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'timer', seconds: 75, delta: '+15s · SLOWER' },
            callouts: [{ text: '+15s & SLOWER CLOCK!', tone: 'sky', icon: 'lorc/hourglass' }],
          },
        ],
      };

    case 'time-drop':
      return {
        archetype: 'insight', accent: '#0284C7', badge: 'MATCH → +TIME', icon: 'lorc/stopwatch',
        caption: 'Matches can add bonus seconds straight back onto your clock.',
        schematicNote: 'Valid matches restore extra seconds to the timer',
        matchSlots: [0, 4, 8], effectSlots: [4],
        steps: [
          { durationMs: 650, stepLabel: '1. Land a match', cards: std, selectedIds: idsOf(std, [0, 4, 8]), hud: { kind: 'timer', seconds: 32 } },
          {
            durationMs: 1100, stepLabel: '2. Adds +10s to the clock!', cards: std,
            selectedIds: idsOf(std, [0, 4, 8]), hud: { kind: 'timer', seconds: 42, delta: '+10s!' },
            callouts: [{ text: '+10 SECONDS!', tone: 'sky', icon: 'lorc/stopwatch' }],
          },
        ],
      };

    // ── Rhythm, Trick & Gamble Weapons ─────────────────────────────────────
    case 'mirror-shard': {
      const mirrorOverlay = { mirrorCardIds: new Set(idsOf(std, [3, 4, 5])) };
      const after = buildCards('ms', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, bonusPoints: 1 } : c));
      return {
        archetype: 'magnet', accent: '#0284C7', badge: 'REUSE SPOT', icon: 'lorc/mirror-mirror',
        caption: 'Reuse a blue Mirror spot from your last match for bonus damage & slot power.',
        schematicNote: 'Blue corner tab marks last-match spots → reuse to power up',
        matchSlots: [1, 4, 7], effectSlots: [4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot blue Mirror tabs', cards: std,
            boardOverlay: mirrorOverlay, spotlightSlot: 4, spotlightTag: 'MIRROR SPOT', spotlightColor: '#0284C7',
          },
          {
            durationMs: 1100, stepLabel: '2. Reuse spot → +1 Slot Power!', cards: after,
            boardOverlay: mirrorOverlay, selectedIds: idsOf(after, [1, 4, 7]),
            blastSlots: [4], blastColor: '#0284C7',
            callouts: [{ text: 'MIRROR + SLOT POWER!', tone: 'sky', icon: 'lorc/mirror-mirror' }],
          },
        ],
      };
    }

    case 'odd-one-out': {
      const base = buildCards('oo', ODD_ONE_TRIPLETS);
      return {
        archetype: 'rainbow', accent: '#7C3AED', badge: 'ONLY 1 DIFF!', icon: 'delapouite/puzzle',
        caption: 'Rewards matches where almost everything matches and just 1 trait differs.',
        schematicNote: 'Same shape & color, only 1-2-3 count differs → big bonus',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 700, stepLabel: '1. Same shape & color, 1-2-3 only', cards: base, selectedIds: idsOf(base, [3, 4, 5]) },
          {
            durationMs: 1100, stepLabel: '2. Odd-One-Out bonus!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#7C3AED',
            callouts: [{ text: '1 DIFF BONUS!', tone: 'purple', icon: 'delapouite/puzzle' }],
          },
        ],
      };
    }

    case 'collectors-album': {
      const base = buildCards('ca', ODD_ONE_TRIPLETS);
      return {
        archetype: 'magnet', accent: '#7C3AED', badge: 'STAMP PAGES', icon: 'delapouite/post-stamp',
        caption: 'Stamp a 1-difference match for each trait to finish the Album for big damage!',
        schematicNote: 'Complete all trait pages for a massive Album finish',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Stamp final trait page (Number)', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Album', value: 'Color ✓ · Shape ✓', accent: '#7C3AED', icon: 'delapouite/post-stamp' },
          },
          {
            durationMs: 1100, stepLabel: '2. Full Album big finish!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#D97706',
            hud: { kind: 'meter', label: 'ALBUM COMPLETE!', value: '3 / 3 ★', accent: '#D97706', icon: 'delapouite/post-stamp' },
            callouts: [{ text: 'ALBUM FINISH!', tone: 'gold', icon: 'delapouite/post-stamp' }],
          },
        ],
      };
    }

    case 'snowball':
      return {
        archetype: 'rhythm', accent: '#0284C7', badge: 'CLEAN STREAK', icon: 'lorc/snowman',
        caption: 'Every clean match in a row adds growing damage with no cap!',
        schematicNote: 'Chain clean matches to roll Snowball damage higher',
        matchSlots: [0, 1, 2], effectSlots: [6, 7, 8],
        steps: [
          {
            durationMs: 650, stepLabel: '1. Clean match #3 (+3 dmg)', cards: std, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'Snowball', value: 'Streak 3 (+3)', accent: '#0284C7', icon: 'lorc/snowman' },
          },
          {
            durationMs: 1100, stepLabel: '2. Clean match #4 (+4 dmg!)', cards: std, selectedIds: idsOf(std, [6, 7, 8]),
            hud: { kind: 'meter', label: 'Snowball', value: 'Streak 4 (+4!)', accent: '#0F766E', icon: 'lorc/snowman' },
            callouts: [{ text: 'STREAK GROWS!', tone: 'sky', icon: 'lorc/snowman' }],
          },
        ],
      };

    case 'glass-sword':
      return {
        archetype: 'rhythm', accent: '#0284C7', badge: 'FAST & CLEAN', icon: 'lorc/shard-sword',
        caption: 'Strong bonus on every match — stay fast & clean so it never shatters!',
        schematicNote: 'Fast clean matches keep Glass Sword razor-sharp',
        matchSlots: [3, 4, 5], effectSlots: [3, 4, 5],
        steps: [
          { durationMs: 650, stepLabel: '1. Match before timer runs out', cards: std, selectedIds: idsOf(std, [3, 4, 5]), hud: { kind: 'timer', seconds: 6, delta: 'SHARP!' } },
          {
            durationMs: 1100, stepLabel: '2. Clean hit adds big sword damage!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#0284C7',
            callouts: [{ text: 'GLASS SWORD HIT!', tone: 'sky', icon: 'lorc/shard-sword' }],
          },
        ],
      };

    case 'devils-bargain':
      return {
        archetype: 'sustain', accent: '#BE123C', badge: 'LOW ♥ = +DMG', icon: 'delapouite/devil-mask',
        caption: 'Starts down 1 heart — every missing heart powers up all your matches!',
        schematicNote: 'Missing hearts convert directly into big match damage',
        matchSlots: [0, 4, 8], effectSlots: [0, 4, 8],
        steps: [
          { durationMs: 650, stepLabel: '1. Start 1 heart down', cards: std, selectedIds: idsOf(std, [0, 4, 8]), hud: { kind: 'hearts', current: 2, max: 3, deltaText: '−1 ♥ = +DMG' } },
          {
            durationMs: 1100, stepLabel: '2. Missing hearts boost every hit!', cards: std,
            selectedIds: idsOf(std, [0, 4, 8]), blastSlots: [0, 4, 8], blastColor: '#BE123C',
            callouts: [{ text: 'BARGAIN BONUS!', tone: 'crimson', icon: 'delapouite/devil-mask' }],
          },
        ],
      };

    case 'tightrope': {
      const ropeOverlay = { tightropeCardIds: new Set(idsOf(std, [1, 3, 4, 5, 7])) };
      return {
        archetype: 'tightrope', accent: '#B45309', badge: 'STAY ON ROPE', icon: 'delapouite/tightrope',
        caption: 'Match on or next to amber Tightrope spots from your last match!',
        schematicNote: 'Amber corner tabs show safe spots touching your last match',
        matchSlots: [3, 4, 5], effectSlots: [1, 3, 4, 5, 7],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot amber Tightrope tabs', cards: std,
            boardOverlay: ropeOverlay, spotlightSlot: 4, spotlightTag: 'ON THE ROPE', spotlightColor: '#D97706',
          },
          {
            durationMs: 1100, stepLabel: '2. Stay on the rope for bonus!', cards: std,
            boardOverlay: ropeOverlay, selectedIds: idsOf(std, [3, 4, 5]),
            blastSlots: [3, 4, 5], blastColor: '#D97706',
            callouts: [{ text: 'ON THE ROPE!', tone: 'gold', icon: 'delapouite/tightrope' }],
          },
        ],
      };
    }

    case 'understudy': {
      const base = buildCards('us', CIRCLE_ROW_TRIPLETS);
      return {
        archetype: 'insight', accent: '#7C3AED', badge: '← COPIES LEFT', icon: 'lorc/two-shadows',
        caption: 'Copies whatever weapon sits directly to its left on your belt.',
        schematicNote: 'Place right of your strongest weapon to fire it twice',
        matchSlots: [3, 4, 5], effectSlots: [0, 1, 2, 6, 7, 8],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Copies left belt weapon', cards: base, selectedIds: idsOf(base, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Belt', value: '[Blast] ← [Understudy]', accent: '#7C3AED', icon: 'lorc/two-shadows' },
          },
          {
            durationMs: 1100, stepLabel: '2. Fires copied weapon too!', cards: base,
            blastSlots: [0, 1, 2, 6, 7, 8], blastColor: '#7C3AED',
            callouts: [{ text: 'COPIED BLAST!', tone: 'purple', icon: 'lorc/two-shadows' }],
          },
        ],
      };
    }

    case 'encore-mask':
      return {
        archetype: 'insight', accent: '#7C3AED', badge: 'EVO FINALE', icon: 'delapouite/theater-curtains',
        caption: 'Blasts the foe and powers your next match whenever an Evolution peaks!',
        schematicNote: 'Evolution power-up or finish fires Encore blast + ×1.3 next match',
        matchSlots: [0, 1, 2], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Any Evolution powers up', cards: std, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'Evolution', value: 'AWAKENED!', accent: '#D97706', icon: 'delapouite/theater-curtains' },
          },
          {
            durationMs: 1100, stepLabel: '2. Encore blast + ×1.3 next hit!', cards: std,
            blastSlots: [3, 4, 5], blastColor: '#7C3AED',
            callouts: [{ text: 'ENCORE + ×1.3!', tone: 'purple', icon: 'delapouite/theater-curtains' }],
          },
        ],
      };

    case 'cursed-idol': {
      const locked = buildCards('ci', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, locked: true, cursedUntil: 8000 } : c));
      const lifted = buildCards('ci', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, doubler: true, marked: true } : c));
      return {
        archetype: 'ice', accent: '#7E22CE', badge: 'WAIT → ×2 MARK', icon: 'lorc/totem-head',
        caption: 'Locked cursed card counts down, then lifts into a huge Marked reward!',
        schematicNote: 'Wait for curse timer → unlocks into a ×2 Marked card',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Cursed card ticks down', cards: locked, clockMs: 6000,
            spotlightSlot: 4, spotlightTag: 'WAIT 2s...', spotlightColor: '#7E22CE',
          },
          {
            durationMs: 1150, stepLabel: '2. Lifts into ×2 Marked reward!', cards: lifted,
            selectedIds: idsOf(lifted, [3, 4, 5]), blastSlots: [4], blastColor: '#7E22CE',
            callouts: [{ text: 'CURSE LIFTED ×2!', tone: 'purple', icon: 'lorc/cursed-star' }],
          },
        ],
      };
    }

    case 'chain-gang': {
      const chained = buildCards('cg', STD_TRIPLETS, (slot, c) =>
        slot === 3 ? { ...c, shackle: 'cg-5' } : slot === 5 ? { ...c, shackle: 'cg-3' } : c
      );
      const conns = [link('cg-l', 3, 5)];
      return {
        archetype: 'hazard', accent: '#334155', badge: 'MATCH BOTH!', icon: 'lorc/crossed-chains',
        caption: 'Chains two cards together — match BOTH in one match for big damage!',
        schematicNote: 'Iron chain links 2 cards → match both together to break',
        matchSlots: [3, 4, 5], effectSlots: [3, 5],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the iron-chained pair', cards: chained, connections: conns,
            spotlightSlot: 3, spotlightTag: 'MATCH BOTH!', spotlightColor: '#334155',
          },
          {
            durationMs: 1100, stepLabel: '2. Match both together for bonus!', cards: chained, connections: conns,
            selectedIds: idsOf(chained, [3, 4, 5]), blastSlots: [3, 5], blastColor: '#D97706',
            callouts: [{ text: 'CHAIN BROKEN!', tone: 'gold', icon: 'lorc/crossed-chains' }],
          },
        ],
      };
    }

    case 'thorn-bush': {
      const thorn = buildCards('tb', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, thornAt: 12000 } : c));
      return {
        archetype: 'hazard', accent: '#15803D', badge: 'CLEAR IN TIME!', icon: 'lorc/thorny-vine',
        caption: 'Grows timed thorns on a card — clear it before 0s for big damage!',
        schematicNote: 'Spot green vine timer → match before 0s for bonus',
        matchSlots: [3, 4, 5], effectSlots: [4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the timed Thorn vine', cards: thorn, clockMs: 8000,
            spotlightSlot: 4, spotlightTag: 'CLEAR IN 4s!', spotlightColor: '#15803D',
          },
          {
            durationMs: 1100, stepLabel: '2. Cleared in time for big hit!', cards: thorn, clockMs: 9000,
            selectedIds: idsOf(thorn, [3, 4, 5]), blastSlots: [4], blastColor: '#15803D',
            callouts: [{ text: 'THORN CLEARED!', tone: 'teal', icon: 'lorc/thorny-vine' }],
          },
        ],
      };
    }

    case 'rust': {
      const rusty = buildCards('rs', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, rust: 3 } : c));
      const golden = buildCards('rs', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, rusted: true, bonusPoints: 30, bonusMoney: 4 } : c));
      return {
        archetype: 'chest', accent: '#B45309', badge: 'RUST → GOLD', icon: 'delapouite/rusty-sword',
        caption: 'Unused cards rust down until the oldest turns Golden for huge damage & coins!',
        schematicNote: 'Let one card age → turns Golden for +30 & bonus coins',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Leave the rusty card alone', cards: rusty,
            spotlightSlot: 4, spotlightTag: 'AGE IT...', spotlightColor: '#92400E',
          },
          {
            durationMs: 1150, stepLabel: '2. Turns Golden for huge loot!', cards: golden,
            selectedIds: idsOf(golden, [3, 4, 5]), blastSlots: [4], blastColor: '#D97706',
            callouts: [{ text: 'GOLDEN RUST +30!', tone: 'gold', icon: 'lorc/crown-coin' }],
          },
        ],
      };
    }

    case 'tar-pit': {
      const sticky = buildCards('tp', STD_TRIPLETS, (slot, c) =>
        [3, 4, 5].includes(slot) ? { ...c, health: 2, tar: 1 } : c
      );
      return {
        archetype: 'hazard', accent: '#92400E', badge: 'STICKY ROW', icon: 'delapouite/sticky-boot',
        caption: 'Turns one row Sticky (2 hits) and pays bonus damage every match inside it.',
        schematicNote: 'Match inside the Sticky row repeatedly for bonus damage',
        matchSlots: [1, 4, 7], effectSlots: [3, 4, 5],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Middle row is Sticky (2 hits)', cards: sticky,
            spotlightSlot: 4, spotlightTag: 'STICKY ROW', spotlightColor: '#92400E',
          },
          {
            durationMs: 1100, stepLabel: '2. Matching in it pays bonus!', cards: sticky,
            selectedIds: idsOf(sticky, [1, 4, 7]), blastSlots: [4], blastColor: '#D97706',
            callouts: [{ text: 'TAR PIT BONUS!', tone: 'gold', icon: 'delapouite/sticky-boot' }],
          },
        ],
      };
    }

    case 'decoy': {
      const base = buildCards('dc', ODD_ONE_TRIPLETS);
      return {
        archetype: 'hazard', accent: '#D97706', badge: 'NEAR-TWIN PAIR', icon: 'delapouite/plastic-duck',
        caption: 'Hides a near-twin differing by 1 trait — match the pair together for huge damage!',
        schematicNote: 'Spot the 1-trait near-twin pair and match them together',
        matchSlots: [3, 4, 5], effectSlots: [3, 4],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the near-twin pair', cards: base,
            arrow: { fromSlot: 3, toSlot: 4, color: '#D97706' },
            spotlightSlot: 4, spotlightTag: 'NEAR-TWIN!', spotlightColor: '#D97706',
          },
          {
            durationMs: 1100, stepLabel: '2. Match the pair to catch Decoy!', cards: base,
            selectedIds: idsOf(base, [3, 4, 5]), blastSlots: [3, 4], blastColor: '#D97706',
            callouts: [{ text: 'DECOY CAUGHT!', tone: 'gold', icon: 'delapouite/plastic-duck' }],
          },
        ],
      };
    }

    case 'long-fuse': {
      const cool = buildCards('lf', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, fuseAt: 16000, fuseHot: false } : c));
      const hot = buildCards('lf', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, fuseAt: 16000, fuseHot: true } : c));
      return {
        archetype: 'hazard', accent: '#DC2626', badge: 'WAIT FOR RED!', icon: 'delapouite/time-dynamite',
        caption: 'Wait for the grey fuse to turn RED, then match it for big damage & fires!',
        schematicNote: 'Wait until fuse glows red → match for big damage + 2 fires',
        matchSlots: [3, 4, 5], effectSlots: [1, 7],
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 700, stepLabel: '1. Grey fuse — hold back!', cards: cool, clockMs: 6000,
            spotlightSlot: 4, spotlightTag: 'WAIT FOR RED', spotlightColor: '#4B5563',
          },
          {
            durationMs: 700, stepLabel: '2. Fuse turns RED — match now!', cards: hot, clockMs: 12000,
            spotlightSlot: 4, spotlightTag: 'RED! MATCH!', spotlightColor: '#DC2626',
          },
          {
            durationMs: 1050, stepLabel: '3. Big damage + 2 fires!', cards: hot, clockMs: 13000,
            selectedIds: idsOf(hot, [3, 4, 5]), blastSlots: [1, 7], blastColor: '#DC2626',
            callouts: [{ text: 'SHORT FUSE + FIRE!', tone: 'crimson', icon: 'delapouite/time-dynamite' }],
          },
        ],
      };
    }

    case 'ice-block': {
      const frozen = buildCards('ib', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, locked: true, frozen: 1 } : c));
      const thawed = buildCards('ib', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, holo: true, bonusPoints: 64, thawed: true } : c));
      return {
        archetype: 'ice', accent: '#0284C7', badge: '3 MATCHES → THAW', icon: 'lorc/frozen-block',
        caption: 'Freezes 1 card for 3 matches, then thaws it into a massive Holo card!',
        schematicNote: 'Ice counts down 3 → 2 → 1 → thaws as a supercharged Holo',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Frozen card counts down', cards: frozen,
            spotlightSlot: 4, spotlightTag: '1 MATCH LEFT', spotlightColor: '#0284C7',
          },
          {
            durationMs: 1150, stepLabel: '2. Thaws into supercharged Holo!', cards: thawed,
            selectedIds: idsOf(thawed, [3, 4, 5]), blastSlots: [4], blastColor: '#0284C7',
            callouts: [{ text: 'THAWED HOLO!', tone: 'sky', icon: 'lorc/ice-cube' }],
          },
        ],
      };
    }

    case 'twin-seed': {
      const twins = buildCards('ts', TWIN_TRIPLETS, (slot, c) =>
        slot === 0 ? { ...c, twinOf: 'ts-8' } : slot === 8 ? { ...c, twinOf: 'ts-0' } : c
      );
      return {
        archetype: 'hazard', accent: '#7C3AED', badge: 'EXACT TWIN', icon: 'delapouite/gemini',
        caption: 'Deals an exact Twin card — matching one pops its twin for free damage!',
        schematicNote: 'Match either twin → the identical partner pops for free',
        matchSlots: [0, 1, 2], effectSlots: [8],
        steps: [
          {
            durationMs: 750, stepLabel: '1. Two identical Twin cards', cards: twins,
            arrow: { fromSlot: 0, toSlot: 8, color: '#7C3AED' },
            spotlightSlot: 8, spotlightTag: 'TWIN PARTNER', spotlightColor: '#7C3AED',
          },
          {
            durationMs: 1100, stepLabel: '2. Match one → twin pops free!', cards: twins,
            selectedIds: idsOf(twins, [0, 1, 2]), blastSlots: [8], blastColor: '#7C3AED',
            callouts: [{ text: 'TWIN POPS FREE!', tone: 'purple', icon: 'delapouite/gemini' }],
          },
        ],
      };
    }

    case 'fog-lantern': {
      const hidden = buildCards('fl', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, isFaceDown: true, fogFlipAt: 8000 } : c));
      const revealed = buildCards('fl', STD_TRIPLETS, (slot, c) => (slot === 4 ? { ...c, isFaceDown: false, bonusPoints: 18 } : c));
      return {
        archetype: 'ice', accent: '#B45309', badge: '8s → POWER', icon: 'lorc/lantern-flame',
        caption: 'Deals a face-down Lantern card that soon flips up with huge power!',
        schematicNote: 'Face-down Lantern counts down → flips up powered',
        matchSlots: [3, 4, 5], effectSlots: [4],
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Lantern card counts down', cards: hidden, clockMs: 5000,
            spotlightSlot: 4, spotlightTag: 'FLIPS IN 3s', spotlightColor: '#B45309',
          },
          {
            durationMs: 1150, stepLabel: '2. Flips up with +18 damage!', cards: revealed,
            selectedIds: idsOf(revealed, [3, 4, 5]), blastSlots: [4], blastColor: '#D97706',
            callouts: [{ text: 'FOG LIFTS +18!', tone: 'gold', icon: 'lorc/lantern-flame' }],
          },
        ],
      };
    }

    case 'trash-compactor': {
      const compact6 = std.slice(0, 6);
      return {
        archetype: 'hazard', accent: '#BE123C', badge: '6 CARDS → WIPE', icon: 'delapouite/crusher',
        caption: 'Shrinks the board by 1 each match until 6 cards trigger a Board Wipe!',
        schematicNote: 'Shrinks to 6 cards → Compactor Slam wipes & reopens board',
        matchSlots: [0, 1, 2], effectSlots: [0, 1, 2, 3, 4, 5],
        steps: [
          {
            durationMs: 700, stepLabel: '1. Board shrinks toward 6 cards', cards: std, selectedIds: idsOf(std, [0, 1, 2]),
            hud: { kind: 'meter', label: 'Compactor', value: '7 → 6 CARDS!', accent: '#BE123C', icon: 'delapouite/crusher' },
          },
          {
            durationMs: 1150, stepLabel: '2. Walls slam for a Board Wipe!', cards: compact6,
            blastSlots: [0, 1, 2, 3, 4, 5], blastColor: '#BE123C',
            hud: { kind: 'meter', label: 'COMPACTOR SLAM!', value: 'BOARD WIPE!', accent: '#DC2626', icon: 'delapouite/crusher' },
            callouts: [{ text: 'COMPACTOR WIPE!', tone: 'crimson', icon: 'delapouite/crusher' }],
          },
        ],
      };
    }

    default: {
      // Safe fallback for any unknown synthetic test ID
      return {
        archetype: WEAPON_DEMO_ARCHETYPE[weaponId] ?? 'blast',
        accent: '#EA580C', badge: 'LIVE DEMO', icon: 'lorc/bright-explosion',
        caption: 'Triggers automatically whenever you land a match.',
        schematicNote: 'Match triggers weapon effect on the board',
        matchSlots: [3, 4, 5], effectSlots: [1, 7],
        steps: [
          { durationMs: 650, stepLabel: '1. Land a match', cards: std, selectedIds: idsOf(std, [3, 4, 5]) },
          {
            durationMs: 1100, stepLabel: '2. Weapon fires automatically!', cards: std,
            selectedIds: idsOf(std, [3, 4, 5]), blastSlots: [1, 7], blastColor: '#EA580C',
            callouts: [{ text: 'WEAPON TRIGGER!', tone: 'orange' }],
          },
        ],
      };
    }
  }
};

const SPEC_CACHE = new Map<string, WeaponDemoSpec>();
export const getWeaponDemoSpec = (weaponId: string): WeaponDemoSpec => {
  const cached = SPEC_CACHE.get(weaponId);
  if (cached) return cached;
  const spec = buildWeaponDemoSpec(weaponId);
  SPEC_CACHE.set(weaponId, spec);
  return spec;
};

interface Props {
  weaponId: string;
  compact?: boolean;
  /** Hide the bottom caption line when the parent already shows `weaponSummary(w)` right above. */
  hideCaption?: boolean;
  testID?: string;
}

const WeaponDemoClip: React.FC<Props> = ({ weaponId, compact = false, hideCaption = false, testID }) => {
  const reducedMotion = useReducedMotion();
  const spec = useMemo(() => getWeaponDemoSpec(weaponId), [weaponId]);
  const showSchematic = reducedMotion;

  return (
    <View
      style={[st.wrap, compact && st.wrapCompact]}
      testID={testID ?? `weapon-demo-clip-${weaponId}`}
      accessibilityLabel={`Visual preview: ${spec.caption}`}
    >
      <View style={st.headerRow}>
        <View style={[st.badgePill, { backgroundColor: spec.accent }]}>
          <Icon name={spec.icon} size={12} color={COLORS.canvasWhite} noShadow />
          <Text style={st.badgeText} numberOfLines={1}>{spec.badge}</Text>
        </View>
        <Text style={st.modeTag} numberOfLines={1}>
          {showSchematic ? 'SCHEMATIC' : 'LIVE 3×3 DEMO'}
        </Text>
      </View>

      <LiveDemoBoard
        steps={spec.steps}
        staticStepIndex={spec.staticStepIndex}
        maxWidth={compact ? 240 : 292}
        compact={compact}
        accent={spec.accent}
        stageTestID={showSchematic ? `weapon-demo-schematic-${weaponId}` : `weapon-demo-loop-${weaponId}`}
        accessibilityLabel={spec.schematicNote}
      />

      {!hideCaption && (
        <Text style={st.caption}>{showSchematic ? spec.schematicNote : spec.caption}</Text>
      )}
    </View>
  );
};

const st = StyleSheet.create({
  wrap: {
    width: '100%',
    backgroundColor: PAPER.cream,
    borderRadius: 11,
    borderWidth: 1.5,
    borderBottomWidth: 2.5,
    borderColor: '#D6C4A8',
    borderBottomColor: '#C2AE8E',
    padding: 8,
    gap: 6,
    ...PAPER_SHADOW.sm,
  },
  wrapCompact: {
    padding: 6,
    gap: 5,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    flexShrink: 1,
  },
  badgeText: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 0.4,
    color: COLORS.canvasWhite,
  },
  modeTag: {
    flexShrink: 1,
    fontFamily: DISPLAY_FONT,
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.6,
    color: PAPER.inkMuted,
  },
  caption: {
    fontFamily: BODY_FONT,
    fontSize: 12,
    lineHeight: 16.5,
    fontWeight: '700',
    color: PAPER.inkMuted,
  },
});

export default memo(WeaponDemoClip);
