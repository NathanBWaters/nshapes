/**
 * Visual-first hero card for the pre-battle `Brief` tab & `MechanicIntro` ("See details").
 *
 * Show, Don't Tell: traps, card traits, Counter Bars, Manual Hints, Armor, Duds,
 * Face-Down cards, and Evolutions animate LIVE on the REAL 3×3 `GameBoard` + `Card`
 * via `LiveDemoBoard` (zero duplicated mini-card drawing code).
 */
import React, { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Icon from '@/components/Icon';
import { CraftIcon, PaperSurface } from '@/components/papercraft';
import type { AttributeName, Card as CardType, Color, Number as CardNumber, Shape } from '@/types';
import { PAPER } from '@/utils/colors';
import { BODY_FONT, DISPLAY_FONT } from '@/utils/fonts';
import { BTN_PRESS } from '@/utils/motion';
import { scaleText, useTextScale } from '@/utils/textSizeStorage';
import {
  MECHANIC_VISUAL_DEFAULTS,
  getLevelBrief,
  type BriefVisualKind,
  type CounterDebutBriefDef,
} from '../data/levelBriefs';
import type { LevelDef, MechanicDef, ParrySpec } from '../types';
import LiveDemoBoard, { demoCard, type DemoBoardStep } from './LiveDemoBoard';
import { Btn, INK, TactilePressable } from './ui';

export interface BriefVisualCardProps {
  level: LevelDef;
  mech: MechanicDef;
  foeName: string;
  isNew: boolean;
  displayMoves?: number;
  displayTimer?: number;
  displayHearts: number;
  parrySpec?: ParrySpec | null;
  practice?: boolean;
  onMore?: () => void;
  onOpenCamp?: (tab: NonNullable<MechanicDef['camp']>['tab']) => void;
  testID?: string;
}

type Triplet = readonly [Shape, Color, CardNumber];

/** Magic 3×3 Set square: every row, column, and diagonal is a valid 3-trait match. */
const BRIEF_STD: readonly Triplet[] = [
  ['oval', 'red', 1],      ['diamond', 'green', 2],  ['squiggle', 'purple', 3],
  ['diamond', 'red', 2],   ['squiggle', 'green', 3], ['oval', 'purple', 1],
  ['squiggle', 'red', 3],  ['oval', 'green', 1],     ['diamond', 'purple', 2],
];

const BRIEF_2T: readonly Triplet[] = [
  ['diamond', 'red', 1],   ['oval', 'green', 1],     ['squiggle', 'purple', 1],
  ['oval', 'red', 1],      ['squiggle', 'green', 1], ['diamond', 'purple', 1],
  ['squiggle', 'red', 1],  ['diamond', 'green', 1],  ['oval', 'purple', 1],
];

const BRIEF_CIRCLES_ROW: readonly Triplet[] = [
  ['diamond', 'red', 1],   ['squiggle', 'green', 2], ['diamond', 'purple', 3],
  ['oval', 'red', 1],      ['oval', 'green', 2],     ['oval', 'purple', 3],
  ['squiggle', 'red', 2],  ['diamond', 'green', 1],  ['squiggle', 'purple', 2],
];

const BRIEF_SHADING: readonly (readonly [Shape, Color, CardNumber, 'solid' | 'striped' | 'open'])[] = [
  ['diamond', 'red', 1, 'solid'],    ['oval', 'green', 2, 'striped'],   ['squiggle', 'purple', 3, 'open'],
  ['oval', 'purple', 2, 'solid'],    ['oval', 'purple', 2, 'striped'],  ['oval', 'purple', 2, 'open'],
  ['squiggle', 'red', 3, 'open'],    ['diamond', 'green', 1, 'solid'],  ['oval', 'red', 2, 'striped'],
];

const BRIEF_PURITY: readonly Triplet[] = [
  ['diamond', 'red', 1],   ['oval', 'green', 2],     ['squiggle', 'purple', 3],
  ['oval', 'red', 1],      ['oval', 'red', 2],       ['oval', 'red', 3],
  ['squiggle', 'green', 2], ['diamond', 'purple', 1], ['squiggle', 'red', 2],
];

const mkBoard = (
  prefix: string,
  triplets: readonly Triplet[],
  patch?: (slot: number, card: CardType) => CardType
): CardType[] =>
  triplets.map(([shape, color, num], idx) => {
    const base = demoCard(`${prefix}-${idx}`, shape, color, num);
    return patch ? patch(idx, base) : base;
  });

const ids = (cards: readonly CardType[], slots: readonly number[]): string[] =>
  slots.map(s => cards[s]?.id).filter((id): id is string => Boolean(id));

const ALL_NINE = [0, 1, 2, 3, 4, 5, 6, 7, 8] as const;
const ATTRS_2T: AttributeName[] = ['shape', 'color'];
const ATTRS_4T: AttributeName[] = ['shape', 'color', 'number', 'shading'];

const LIVE_BOARD_KINDS = new Set<BriefVisualKind>([
  'trio_unique',
  'trio_number',
  'trio_rainbow',
  'trio_shading',
  'hearts',
  'weapon_belt',
  'gold_card',
  'bomb',
  'armor',
  'timer',
  'evolution',
  'snare',
  'hints',
  'counter',
  'power_cards',
  'dud',
  'flip',
  'overshield',
  'purity',
  'vanish',
  'shift',
  'shuffle',
  'tentacle_lock',
]);

export const isLiveBoardBriefVisual = (kind: BriefVisualKind): boolean => LIVE_BOARD_KINDS.has(kind);

const parseTimerSeconds = (badgeText?: string, fallback = 90): number => {
  const m = badgeText?.match(/(\d+)\s*s/i);
  return m ? Math.max(5, Number(m[1])) : fallback;
};

const parseHintCount = (badgeText?: string): number => {
  const n = Number(badgeText);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 3;
};

/** Declarative 3×3 `LiveDemoBoard` step builder for brief & mechanic demos. */
export const buildBriefDemoSteps = (
  kind: BriefVisualKind,
  opts: { displayHearts?: number; badgeText?: string; counterRuleLabel?: string } = {}
): { steps: DemoBoardStep[]; accent: string; testID: string; staticStepIndex?: number } | null => {
  const { displayHearts = 3, badgeText, counterRuleLabel } = opts;

  switch (kind) {
    case 'bomb': {
      const secs = parseTimerSeconds(badgeText, 20);
      const tickA = mkBoard('bmb', BRIEF_STD, (s, c) => (s === 4 ? { ...c, hasBomb: true, bombTimer: secs } : c));
      const tickB = mkBoard('bmb', BRIEF_STD, (s, c) => (s === 4 ? { ...c, hasBomb: true, bombTimer: Math.max(1, secs - 1) } : c));
      return {
        testID: 'brief-visual-bomb',
        accent: '#DC2626',
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot the ticking Bomb card', cards: tickA,
            spotlightSlot: 4, spotlightTag: `BOMB ${secs}s!`, spotlightColor: '#DC2626',
          },
          {
            durationMs: 700, stepLabel: '2. Match the Bomb to defuse!', cards: tickB,
            selectedIds: ids(tickB, [3, 4, 5]),
          },
          {
            durationMs: 1200, stepLabel: '3. Defuse triggers 3×3 Uno-Reverse!', cards: tickB,
            selectedIds: ids(tickB, [3, 4, 5]), blastSlots: ALL_NINE, blastColor: '#EA580C',
            callouts: [{ text: 'UNO REVERSE! +90', tone: 'orange', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'snare': {
      const snared = mkBoard('snr', BRIEF_STD, (s, c) => (s === 4 ? { ...c, snare: 'right' } : c));
      return {
        testID: 'brief-visual-snare',
        accent: '#DC2626',
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 800, stepLabel: "1. Don't tap red Snare — follow arrow!", cards: snared,
            spotlightSlot: 4, spotlightTag: "DON'T TAP!", spotlightColor: '#DC2626',
            arrow: { fromSlot: 4, toSlot: 5, color: '#0F766E' },
          },
          {
            durationMs: 750, stepLabel: '2. Match green safe neighbor!', cards: snared,
            spotlightSlot: 5, spotlightTag: 'MATCH SAFE ✓', spotlightColor: '#0F766E',
            selectedIds: ids(snared, [2, 5, 8]),
          },
          {
            durationMs: 1200, stepLabel: '3. Defuse triggers 3×3 Uno-Reverse!', cards: snared,
            selectedIds: ids(snared, [2, 5, 8]), blastSlots: ALL_NINE, blastColor: '#0F766E',
            callouts: [{ text: 'UNO REVERSE! +90', tone: 'teal', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'dud': {
      const withDud = mkBoard('dud', BRIEF_CIRCLES_ROW, (s, c) => (s === 1 ? { ...c, isDud: true } : c));
      return {
        testID: 'brief-visual-dud',
        accent: '#78716C',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: "1. Duds can't be matched", cards: withDud,
            spotlightSlot: 1, spotlightTag: 'DUD BLOCKED', spotlightColor: '#57534E',
            selectedIds: ids(withDud, [3, 4, 5]),
          },
          {
            durationMs: 1150, stepLabel: '2. Blasts & fire clear Duds!', cards: withDud,
            selectedIds: ids(withDud, [3, 4, 5]), blastSlots: [1], blastColor: '#EA580C',
            callouts: [{ text: 'BLAST CLEARS DUD!', tone: 'orange', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'flip': {
      const hidden = mkBoard('flp', BRIEF_STD, (s, c) => (s === 4 ? { ...c, isFaceDown: true } : c));
      const open = mkBoard('flp', BRIEF_STD);
      return {
        testID: 'brief-visual-flip',
        accent: '#6D28D9',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Make any match beside hidden cards', cards: hidden,
            spotlightSlot: 4, spotlightTag: 'HIDDEN ?', spotlightColor: '#5B4533',
            selectedIds: ids(hidden, [0, 1, 2]),
          },
          {
            durationMs: 1150, stepLabel: '2. Hidden cards flip face-up!', cards: open,
            spotlightSlot: 4, spotlightTag: 'FLIPPED UP!', spotlightColor: '#0F766E',
            callouts: [{ text: 'FLIPPED FACE-UP!', tone: 'teal' }],
          },
        ],
      };
    }

    case 'armor': {
      const hp3 = mkBoard('arm', BRIEF_STD, (s, c) => (s === 4 ? { ...c, health: 3 } : c));
      const hp2 = mkBoard('arm', BRIEF_STD, (s, c) => (s === 4 ? { ...c, health: 2 } : c));
      const hp1 = mkBoard('arm', BRIEF_STD, (s, c) => (s === 4 ? { ...c, health: 1, wasSticky: true } : c));
      return {
        testID: 'brief-visual-armor',
        accent: '#1E40AF',
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Armored card takes 3 hits', cards: hp3,
            spotlightSlot: 4, spotlightTag: '3 HITS', spotlightColor: '#1E40AF',
          },
          {
            durationMs: 750, stepLabel: '2. Each match cracks 1 plate', cards: hp2,
            selectedIds: ids(hp2, [3, 4, 5]), spotlightSlot: 4, spotlightTag: '2 LEFT!', spotlightColor: '#0284C7',
          },
          {
            durationMs: 1100, stepLabel: '3. Final hit shatters Armor!', cards: hp1,
            selectedIds: ids(hp1, [1, 4, 7]), blastSlots: [4], blastColor: '#0284C7',
            callouts: [{ text: 'ARMOR CRACKED!', tone: 'sky', icon: 'lorc/shield-reflect' }],
          },
        ],
      };
    }

    case 'counter': {
      const ruleText = counterRuleLabel ?? 'ANY MATCH';
      const isCircles = /circle/i.test(ruleText);
      const isOrange = /orange/i.test(ruleText);
      const board = isCircles
        ? mkBoard('cnt', BRIEF_CIRCLES_ROW)
        : mkBoard('cnt', BRIEF_STD);
      const pickSlots = isCircles ? [3, 4, 5] : isOrange ? [0, 3, 6] : [0, 4, 8];
      return {
        testID: 'brief-visual-counter',
        accent: '#B45309',
        staticStepIndex: 2,
        steps: [
          {
            durationMs: 700, stepLabel: '1. Watch the red Counter Bar rise', cards: board,
            hud: { kind: 'counter', fillPct: 48, ruleLabel: ruleText, hitState: 'charging' },
          },
          {
            durationMs: 750, stepLabel: '2. Land match in the Gold ★ zone!', cards: board,
            selectedIds: ids(board, pickSlots),
            hud: { kind: 'counter', fillPct: 80, ruleLabel: ruleText, hitState: 'gold' },
          },
          {
            durationMs: 1150, stepLabel: '3. Shatters attack for huge burst!', cards: board,
            selectedIds: ids(board, pickSlots), blastSlots: pickSlots, blastColor: '#D97706',
            hud: { kind: 'counter', fillPct: 84, ruleLabel: ruleText, hitState: 'perfect' },
            callouts: [{ text: 'PERFECT COUNTER ★', tone: 'gold', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'hints': {
      const count = parseHintCount(badgeText);
      const board = mkBoard('hnt', BRIEF_STD);
      return {
        testID: 'brief-visual-hints',
        accent: '#D97706',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Tap the top-right golden bulb', cards: board,
            hud: { kind: 'hints', count, pressed: false },
          },
          {
            durationMs: 900, stepLabel: '2. Lights up a valid match!', cards: board,
            hintIds: ids(board, [0, 4, 8]),
            hud: { kind: 'hints', count: Math.max(0, count - 1), pressed: true },
          },
          {
            durationMs: 950, stepLabel: '3. Tap the glowing cards!', cards: board,
            selectedIds: ids(board, [0, 4, 8]),
            hud: { kind: 'hints', count: Math.max(0, count - 1), pressed: false },
            callouts: [{ text: 'MATCH FOUND!', tone: 'gold', icon: 'lorc/light-bulb' }],
          },
        ],
      };
    }

    case 'hearts': {
      const maxH = Math.min(5, Math.max(1, displayHearts || 3));
      const board = mkBoard('hrt', BRIEF_2T);
      // [0] Orange Triangle, [3] Orange Circle, [1] Blue Circle -> 2 Orange + 1 Blue = invalid!
      return {
        testID: 'brief-visual-hearts',
        accent: '#DC2626',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Check Shape & Color carefully', cards: board,
            activeAttributes: ATTRS_2T,
            hud: { kind: 'hearts', current: maxH, max: maxH, deltaText: `${maxH}/${maxH} ♥` },
          },
          {
            durationMs: 1150, stepLabel: '2. Wrong pick costs 1 Heart!', cards: board,
            activeAttributes: ATTRS_2T,
            missedIds: ids(board, [0, 3, 1]),
            hud: { kind: 'hearts', current: Math.max(0, maxH - 1), max: maxH, deltaText: 'MISS = −1 ♥' },
            callouts: [{ text: 'WRONG PICK −1 ♥', tone: 'crimson', icon: 'lorc/broken-heart' }],
          },
        ],
      };
    }

    case 'timer': {
      const secs = parseTimerSeconds(badgeText, 100);
      const board = mkBoard('tmr', BRIEF_STD);
      return {
        testID: 'brief-visual-timer',
        accent: '#1E4A7A',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 700, stepLabel: '1. Race the countdown clock', cards: board,
            selectedIds: ids(board, [0, 1, 2]),
            hud: { kind: 'timer', seconds: secs, delta: badgeText && !/^\d+s$/i.test(badgeText) ? badgeText : 'NO MOVE LIMIT' },
          },
          {
            durationMs: 1050, stepLabel: '2. Chain matches as fast as you spot them!', cards: board,
            selectedIds: ids(board, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#0284C7',
            hud: { kind: 'timer', seconds: Math.max(1, secs - 3), delta: 'KEEP MATCHING!' },
          },
        ],
      };
    }

    case 'trio_unique': {
      const board = mkBoard('unq', BRIEF_2T);
      return {
        testID: 'brief-visual-trio-unique',
        accent: '#0F766E',
        staticStepIndex: 1,
        steps: [
          { durationMs: 700, stepLabel: '1. 3 different shapes & 3 different colors', cards: board, activeAttributes: ATTRS_2T, selectedIds: ids(board, [0, 1]) },
          {
            durationMs: 1100, stepLabel: '2. All Unique Match!', cards: board, activeAttributes: ATTRS_2T,
            selectedIds: ids(board, [0, 1, 2]), blastSlots: [0, 1, 2], blastColor: '#0F766E',
            callouts: [{ text: 'ALL UNIQUE!', tone: 'teal' }],
          },
        ],
      };
    }

    case 'trio_number': {
      const board = mkBoard('num', BRIEF_STD);
      return {
        testID: 'brief-visual-trio-number',
        accent: '#0284C7',
        staticStepIndex: 1,
        steps: [
          { durationMs: 700, stepLabel: '1. Check Number too: all same or 1-2-3', cards: board, selectedIds: ids(board, [0, 3]) },
          {
            durationMs: 1100, stepLabel: '2. 1 · 2 · 3 Ascending Match!', cards: board,
            selectedIds: ids(board, [0, 3, 6]), blastSlots: [0, 3, 6], blastColor: '#0284C7',
            callouts: [{ text: '1 · 2 · 3 MATCH!', tone: 'sky' }],
          },
        ],
      };
    }

    case 'trio_rainbow': {
      const board = mkBoard('rnb', BRIEF_CIRCLES_ROW);
      return {
        testID: 'brief-visual-trio-rainbow',
        accent: '#D97706',
        staticStepIndex: 1,
        steps: [
          { durationMs: 700, stepLabel: '1. Orange + Blue + Purple', cards: board, selectedIds: ids(board, [3, 4]) },
          {
            durationMs: 1100, stepLabel: '2. Rainbow Match!', cards: board,
            selectedIds: ids(board, [3, 4, 5]), blastSlots: [3, 4, 5], blastColor: '#D97706',
            callouts: [{ text: 'RAINBOW MATCH!', tone: 'gold', icon: 'lorc/rainbow-star' }],
          },
        ],
      };
    }

    case 'trio_shading': {
      const board = BRIEF_SHADING.map(([sh, col, n, shading], idx) =>
        demoCard(`shd-${idx}`, sh, col, n, { shading })
      );
      return {
        testID: 'brief-visual-trio-shading',
        accent: '#7C3AED',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Solid + Striped + Open fills', cards: board,
            activeAttributes: ATTRS_4T, selectedIds: ids(board, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Trait Surge', value: `4 TRAITS · ${badgeText ?? '×5'}`, accent: '#7C3AED' },
          },
          {
            durationMs: 1150, stepLabel: '2. 4-Trait Surge multiplies ×5!', cards: board,
            activeAttributes: ATTRS_4T, selectedIds: ids(board, [3, 4, 5]),
            blastSlots: [3, 4, 5], blastColor: '#7C3AED',
            callouts: [{ text: `SURGE ${badgeText ?? '×5'}!`, tone: 'purple', icon: 'delapouite/sparkles' }],
          },
        ],
      };
    }

    case 'power_cards': {
      const board = mkBoard('pwr', BRIEF_STD, (s, c) =>
        s === 3 ? { ...c, bonusPoints: 5 } : s === 4 ? { ...c, holo: true } : c
      );
      return {
        testID: 'brief-visual-power',
        accent: '#7C3AED',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot +5 Power & Holo cards', cards: board,
            spotlightSlot: 4, spotlightTag: 'HOLO ×1.2!', spotlightColor: '#7C3AED',
          },
          {
            durationMs: 1100, stepLabel: '2. Match them for huge damage!', cards: board,
            selectedIds: ids(board, [3, 4, 5]), blastSlots: [3, 4], blastColor: '#7C3AED',
            callouts: [{ text: '+5 & HOLO ×1.2!', tone: 'purple', icon: 'delapouite/sparkles' }],
          },
        ],
      };
    }

    case 'gold_card': {
      const board = mkBoard('gld', BRIEF_STD, (s, c) =>
        s === 4 ? { ...c, bonusMoney: 20 } : s === 2 ? { ...c, bonusMoney: 15 } : s === 6 ? { ...c, bonusMoney: 25 } : c
      );
      const badge = badgeText ?? '+15–25';
      return {
        testID: 'brief-visual-gold-card',
        accent: '#D97706',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Spot shimmering Gold coin cards (+15/+20/+25)', cards: board,
            spotlightSlot: 4, spotlightTag: `GOLD ${badge}`, spotlightColor: '#D97706',
          },
          {
            durationMs: 1100, stepLabel: '2. Match to scoop bonus coins!', cards: board,
            selectedIds: ids(board, [3, 4, 5]), blastSlots: [4], blastColor: '#D97706',
            callouts: [{ text: `${badge} BONUS COINS!`, tone: 'gold', icon: 'lorc/crown-coin' }],
          },
        ],
      };
    }

    case 'weapon_belt': {
      const board = mkBoard('blt', BRIEF_CIRCLES_ROW);
      return {
        testID: 'brief-visual-weapon-belt',
        accent: '#0F766E',
        staticStepIndex: 1,
        steps: [
          { durationMs: 700, stepLabel: '1. Just make normal matches', cards: board, selectedIds: ids(board, [3, 4, 5]) },
          {
            durationMs: 1100, stepLabel: '2. Belt weapons fire automatically!', cards: board,
            selectedIds: ids(board, [3, 4, 5]), blastSlots: [0, 1, 2, 6, 7, 8], blastColor: '#EA580C',
            callouts: [{ text: 'AUTO-FIRE!', tone: 'orange', icon: 'lorc/bright-explosion' }],
          },
        ],
      };
    }

    case 'evolution': {
      const board = mkBoard('evo', BRIEF_STD, (s, c) => (s === 4 ? { ...c, marked: true } : c));
      return {
        testID: 'brief-visual-evolution',
        accent: '#7C3AED',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Hit your belt weapon goal mid-fight', cards: board,
            selectedIds: ids(board, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Evolution Goal', value: '3 / 3 READY!', accent: '#7C3AED', icon: 'lorc/crystal-shine' },
          },
          {
            durationMs: 1150, stepLabel: '2. Awakens for the rest of the fight!', cards: board,
            blastSlots: [1, 4, 7], blastColor: '#7C3AED',
            hud: { kind: 'meter', label: 'AWAKENED', value: '∞ PERMANENT', accent: '#D97706', icon: 'lorc/crystal-shine' },
            callouts: [{ text: 'EVOLUTION AWAKENED!', tone: 'purple', icon: 'lorc/crystal-shine' }],
          },
        ],
      };
    }

    case 'overshield': {
      const board = mkBoard('osh', BRIEF_STD);
      return {
        testID: 'brief-visual-overshield',
        accent: '#1D4ED8',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Healing at full ♥ builds a Shield', cards: board,
            selectedIds: ids(board, [3, 4, 5]),
            hud: { kind: 'hearts', current: 3, max: 3, shield: 1, deltaText: '+1 SHIELD' },
          },
          {
            durationMs: 1100, stepLabel: '2. Shield absorbs the next −1 ♥!', cards: board,
            hud: { kind: 'hearts', current: 3, max: 3, shield: 0, deltaText: 'BLOCKED!' },
            callouts: [{ text: 'SHIELD BLOCKED HIT!', tone: 'sky', icon: 'lorc/checked-shield' }],
          },
        ],
      };
    }

    case 'purity': {
      const board = mkBoard('pur', BRIEF_PURITY);
      return {
        testID: 'brief-visual-purity',
        accent: '#0F766E',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Start with 1 trait different', cards: board,
            selectedIds: ids(board, [3, 4, 5]),
            hud: { kind: 'meter', label: 'Purity Chain', value: '1 Diff → Step 1', accent: '#0F766E' },
          },
          {
            durationMs: 1100, stepLabel: '2. Step up to All Unique for big bonus!', cards: board,
            selectedIds: ids(board, [0, 1, 2]), blastSlots: [0, 1, 2], blastColor: '#D97706',
            hud: { kind: 'meter', label: 'PURITY MAX!', value: 'All Unique ★', accent: '#D97706' },
            callouts: [{ text: 'PURITY BONUS ★', tone: 'gold' }],
          },
        ],
      };
    }

    case 'vanish': {
      const full = mkBoard('van', BRIEF_STD);
      const smaller = full.slice(0, 6);
      return {
        testID: 'brief-visual-vanish',
        accent: '#DC2626',
        staticStepIndex: 1,
        steps: [
          { durationMs: 750, stepLabel: '1. Board loses cards as the fight goes', cards: full, spotlightSlot: 8, spotlightTag: badgeText ?? '−1 CARD', spotlightColor: '#DC2626' },
          {
            durationMs: 1050, stepLabel: '2. Fewer cards left — stay sharp!', cards: smaller,
            callouts: [{ text: `SHRINKING (${badgeText ?? '−1'})`, tone: 'crimson' }],
          },
        ],
      };
    }

    case 'shift': {
      const before = mkBoard('shf', BRIEF_STD);
      const after = mkBoard('shf', BRIEF_STD, (s, c) => (s === 4 ? { ...c, color: 'purple', shape: 'oval' } : c));
      return {
        testID: 'brief-visual-shift',
        accent: '#7C3AED',
        staticStepIndex: 1,
        steps: [
          { durationMs: 750, stepLabel: '1. Spot your match quickly', cards: before, spotlightSlot: 4, spotlightTag: 'ABOUT TO SHIFT', spotlightColor: '#7C3AED' },
          {
            durationMs: 1050, stepLabel: '2. Card traits morph every 20s!', cards: after,
            spotlightSlot: 4, spotlightTag: 'SHIFTED!', spotlightColor: '#7C3AED',
            callouts: [{ text: 'TRAITS SHIFTED!', tone: 'purple', icon: 'lorc/cycle' }],
          },
        ],
      };
    }

    case 'shuffle': {
      const before = mkBoard('shu', BRIEF_STD);
      const rotated = [...before.slice(3), ...before.slice(0, 3)];
      return {
        testID: 'brief-visual-shuffle',
        accent: '#1E4A7A',
        staticStepIndex: 1,
        steps: [
          { durationMs: 750, stepLabel: '1. Same cards on the table...', cards: before },
          {
            durationMs: 1050, stepLabel: '2. ...scramble to new spots!', cards: rotated,
            callouts: [{ text: `SHUFFLE (${badgeText ?? '60s'})`, tone: 'sky', icon: 'lorc/cycle' }],
          },
        ],
      };
    }

    case 'tentacle_lock': {
      const locked = mkBoard('tnt', BRIEF_STD, (s, c) => (s === 4 ? { ...c, hasCountdown: true, countdownTimer: 12, marked: true } : c));
      return {
        testID: 'brief-visual-tentacle-lock',
        accent: '#6D28D9',
        staticStepIndex: 1,
        steps: [
          {
            durationMs: 750, stepLabel: '1. Match the locked countdown card', cards: locked,
            spotlightSlot: 4, spotlightTag: 'SNAP TENTACLE!', spotlightColor: '#6D28D9',
          },
          {
            durationMs: 1100, stepLabel: '2. Snaps free for ×1.5 damage!', cards: locked,
            selectedIds: ids(locked, [3, 4, 5]), blastSlots: [4], blastColor: '#6D28D9',
            callouts: [{ text: `SNAPPED ${badgeText ?? '×1.5'}!`, tone: 'purple', icon: 'delapouite/kraken-tentacle' }],
          },
        ],
      };
    }

    default:
      return null;
  }
};

const resolveBriefVisual = (
  p: BriefVisualCardProps
): {
  kind: BriefVisualKind;
  headline: string;
  sentence: string;
  badgeText?: string;
  counterRuleLabel?: string;
} => {
  const { level, mech, displayMoves, displayTimer, displayHearts, practice } = p;

  if (practice) {
    const practiceBrief = getLevelBrief(level.id);
    return {
      kind: 'practice',
      headline: practiceBrief?.headline ?? 'Practice Arena',
      sentence:
        practiceBrief?.sentence ??
        'No clock, no move limit, and endless hearts — test any fighter or belt.',
    };
  }

  const bespoke = getLevelBrief(level.id);
  if (bespoke) {
    const heartCount = Math.max(1, displayHearts || 3);
    const headline =
      level.introduces === 'hearts' && heartCount !== 3 ? `${heartCount} Hearts` : bespoke.headline;
    const sentence =
      level.introduces === 'hearts' && heartCount !== 3
        ? `You have ${heartCount} hearts — wrong matches cost 1!`
        : bespoke.sentence;
    const badgeText =
      level.introduces === 'timer' && displayTimer ? `${displayTimer}s` : bespoke.badgeText;
    return {
      kind: bespoke.visual,
      headline,
      sentence,
      badgeText,
      counterRuleLabel: bespoke.counterRuleLabel,
    };
  }

  const mechVisual = MECHANIC_VISUAL_DEFAULTS[mech.id];
  if (mechVisual) {
    return {
      kind: mechVisual.visual,
      headline: mech.title,
      sentence: mech.tagline,
      badgeText:
        mechVisual.visual === 'timer' && displayTimer
          ? `${displayTimer}s`
          : mechVisual.visual === 'bomb' && level.rules.hazards?.timeBombs?.seconds
            ? `${level.rules.hazards.timeBombs.seconds}s`
            : mechVisual.badgeText,
      counterRuleLabel: mechVisual.counterRuleLabel,
    };
  }

  if (displayMoves) {
    return {
      kind: 'moves',
      headline: mech.title,
      sentence: mech.tagline,
      badgeText: `${displayMoves}`,
    };
  }

  return {
    kind: 'mechanic',
    headline: mech.title,
    sentence: mech.tagline,
  };
};

export interface BriefHeroGraphicProps {
  kind: BriefVisualKind;
  mech?: Pick<MechanicDef, 'icon' | 'title'>;
  displayHearts?: number;
  badgeText?: string;
  counterRuleLabel?: string;
  /** Larger showcase mode reused inside `MechanicIntro` ("See details"). */
  size?: 'compact' | 'showcase';
}

/**
 * Unified visual graphic for both `BriefVisualCard` and `MechanicIntro` ("See details").
 * Board/card/trap/counter/hint mechanics render LIVE on the real 3×3 `LiveDemoBoard`;
 * HUD-only encounters render crisp papercraft emblems.
 */
export const BriefHeroGraphic: React.FC<BriefHeroGraphicProps> = ({
  kind,
  mech,
  displayHearts = 3,
  badgeText,
  counterRuleLabel,
  size = 'compact',
}) => {
  const wide = size === 'showcase';
  const liveDemo = useMemo(
    () => buildBriefDemoSteps(kind, { displayHearts, badgeText, counterRuleLabel }),
    [kind, displayHearts, badgeText, counterRuleLabel]
  );

  if (liveDemo) {
    return (
      <View testID={liveDemo.testID} style={st.liveDemoHost}>
        <LiveDemoBoard
          steps={liveDemo.steps}
          staticStepIndex={liveDemo.staticStepIndex}
          maxWidth={wide ? 300 : 284}
          compact={!wide}
          accent={liveDemo.accent}
        />
      </View>
    );
  }

  const stageBase = wide ? st.graphicStageShowcase : st.graphicStage;

  switch (kind) {
    case 'big_hits':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-big-hits">
          <CraftIcon name="fist" size={wide ? 32 : 26} />
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '300+'}</Text>
          </View>
        </View>
      );

    case 'sabotage':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-sabotage">
          <View style={st.beltSlotRow}>
            {[0, 1, 2].map(idx => (
              <View key={idx} style={[st.beltMiniSlot, idx < 2 && st.beltMiniSlotJammed]}>
                <CraftIcon name={idx < 2 ? 'warning-tri' : 'swords'} size={13} />
              </View>
            ))}
          </View>
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '⅓'}</Text>
          </View>
        </View>
      );

    case 'waves':
      return (
        <View style={[stageBase, st.stageLavender]} testID="brief-visual-waves">
          <View style={st.wavesRow}>
            {[1, 2, 3].map(n => (
              <View key={n} style={[st.wavePip, n === 3 && st.wavePipBoss]}>
                <Text style={[st.wavePipText, n === 3 && st.wavePipTextBoss]}>{n}</Text>
              </View>
            ))}
          </View>
          <View style={st.stagePillDark}>
            <Text style={st.stagePillLightText}>{badgeText ?? '3 WAVES'}</Text>
          </View>
        </View>
      );

    case 'coin_rush':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-coin-rush">
          <CraftIcon name="coin-stack" size={wide ? 32 : 26} />
          <View style={st.stagePillGold}>
            <Text style={st.stagePillInkText}>{badgeText ?? 'COINS'}</Text>
          </View>
        </View>
      );

    case 'double_damage':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-double-damage">
          <View style={st.pairRow}>
            <View style={st.doubleChipGold}>
              <CraftIcon name="swords" size={13} />
              <Text style={st.doubleChipGoldText}>2×</Text>
            </View>
            <View style={st.doubleChipRed}>
              <Icon name="lorc/broken-heart" size={13} color="#FFFFFF" noShadow />
              <Text style={st.doubleChipRedText}>2×</Text>
            </View>
          </View>
          {badgeText && badgeText !== '2×' ? (
            <View style={st.stagePillDark}>
              <Text style={st.stagePillLightText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'inactivity':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-inactivity">
          <CraftIcon name="stopwatch" size={wide ? 30 : 24} />
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? '35s'}</Text>
          </View>
        </View>
      );

    case 'heal_foe':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-heal-foe">
          <View style={st.miniHpBar}>
            <View style={st.miniHpFill} />
            <View style={st.miniHpHealGain} />
          </View>
          <View style={st.stagePillMint}>
            <Text style={st.stagePillLightText}>{badgeText ?? '+1/10s'}</Text>
          </View>
        </View>
      );

    case 'boss':
      return (
        <View style={[stageBase, st.stageCrimson]} testID="brief-visual-boss">
          <View style={st.pairRow}>
            <CraftIcon name="crown" size={wide ? 30 : 24} />
            {mech?.icon ? <Icon name={mech.icon} size={wide ? 26 : 20} color="#7F1D1D" noShadow /> : null}
          </View>
          <View style={st.stagePillCrimson}>
            <Text style={st.stagePillLightText}>{badgeText ?? 'BOSS'}</Text>
          </View>
        </View>
      );

    case 'fighter_trial':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-fighter-trial">
          {mech?.icon ? (
            <Icon name={mech.icon} size={wide ? 34 : 28} color={INK} noShadow />
          ) : (
            <CraftIcon name="star" size={wide ? 30 : 24} />
          )}
          {badgeText ? (
            <View style={st.stagePillGold}>
              <Text style={st.stagePillInkText}>{badgeText}</Text>
            </View>
          ) : null}
        </View>
      );

    case 'moves':
      return (
        <View style={[stageBase, st.stageMint]} testID="brief-visual-moves">
          <Text style={st.bigMetricNumber}>{badgeText}</Text>
          <Text style={st.bigMetricSub}>MOVES</Text>
        </View>
      );

    case 'practice':
      return (
        <View style={[stageBase, st.stageGold]} testID="brief-visual-practice">
          <CraftIcon name="target" size={wide ? 32 : 28} />
          <View style={st.stagePillGold}>
            <Text style={st.stagePillInkText}>SANDBOX</Text>
          </View>
        </View>
      );

    default:
      return (
        <View style={[stageBase, st.stageWarm]} testID="brief-visual-mechanic">
          {mech?.icon ? (
            <Icon name={mech.icon} size={wide ? 34 : 28} color={INK} noShadow />
          ) : (
            <CraftIcon name="sparkles" size={wide ? 30 : 24} />
          )}
        </View>
      );
  }
};

/**
 * Companion card rendered ONLY on the two Counter-Bar debut levels (`1-8` Timing Counter,
 * `2-6` Specific Counter) so players see the live 3×3 board + Counter Bar right on the Brief tab.
 */
export const CounterDebutCard: React.FC<{
  brief: CounterDebutBriefDef;
  isNew: boolean;
  onMore?: () => void;
  testID?: string;
}> = ({ brief, isNew, onMore, testID = 'preview-counter-intro' }) => {
  const textScale = useTextScale();
  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      elevation="none"
      radius={13}
      borderWidth={1.5}
      borderColor={isNew ? PAPER.goldEdge : '#D8C7AE'}
      contentStyle={[st.card, isNew && st.cardNew]}
    >
      <View style={st.stackCol}>
        <View style={st.headRow}>
          {isNew && (
            <View style={st.newPill}>
              <Text style={st.newPillText}>NEW</Text>
            </View>
          )}
          <Text style={[st.headline, { fontSize: scaleText(14.5, textScale) }]} numberOfLines={1}>
            {brief.headline}
          </Text>
          {onMore ? (
            <TactilePressable
              testID="preview-counter-more"
              onPress={onMore}
              translateY={BTN_PRESS.smallTranslateY}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
              accessibilityRole="button"
              accessibilityLabel={`See details about ${brief.headline}`}
              style={st.moreLink}
            >
              <Text style={st.moreLinkText}>See details ›</Text>
            </TactilePressable>
          ) : null}
        </View>
        <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
          {brief.sentence}
        </Text>
        <BriefHeroGraphic kind="counter" counterRuleLabel={brief.counterRuleLabel} />
      </View>
    </PaperSurface>
  );
};

export const BriefVisualCard: React.FC<BriefVisualCardProps> = (props) => {
  const { mech, isNew, displayHearts, onMore, onOpenCamp, practice, testID = 'preview-lesson' } = props;
  const textScale = useTextScale();
  const resolved = resolveBriefVisual(props);
  const usesLiveBoard = isLiveBoardBriefVisual(resolved.kind);

  return (
    <PaperSurface
      testID={testID}
      tone="cream"
      elevation="none"
      radius={13}
      borderWidth={1.5}
      borderColor={isNew ? PAPER.goldEdge : '#D8C7AE'}
      contentStyle={[st.card, isNew && st.cardNew]}
    >
      {usesLiveBoard ? (
        <View style={st.stackCol} testID="preview-brief-visual-card">
          <View style={st.headRow}>
            {isNew && !practice && (
              <View testID="preview-lesson-new-tag" style={st.newPill}>
                <Text style={st.newPillText}>NEW</Text>
              </View>
            )}
            <Text style={[st.headline, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>
              {resolved.headline}
            </Text>
            {!practice && onMore ? (
              <TactilePressable
                testID="preview-lesson-more"
                onPress={onMore}
                translateY={BTN_PRESS.smallTranslateY}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                accessibilityRole="button"
                accessibilityLabel={`See details about ${mech.title}`}
                style={st.moreLink}
              >
                <Text style={st.moreLinkText}>See details ›</Text>
              </TactilePressable>
            ) : null}
          </View>
          <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
            {resolved.sentence}
          </Text>
          <BriefHeroGraphic
            kind={resolved.kind}
            mech={mech}
            displayHearts={displayHearts}
            badgeText={resolved.badgeText}
            counterRuleLabel={resolved.counterRuleLabel}
          />
          {mech.camp && onOpenCamp ? (
            <View style={st.actionsRow}>
              <Btn
                testID="preview-lesson-camp"
                small
                variant="secondary"
                icon="lorc/campfire"
                label={mech.camp.label}
                onPress={() => onOpenCamp(mech.camp!.tab)}
              />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={st.row} testID="preview-brief-visual-card">
          <BriefHeroGraphic
            kind={resolved.kind}
            mech={mech}
            displayHearts={displayHearts}
            badgeText={resolved.badgeText}
            counterRuleLabel={resolved.counterRuleLabel}
          />
          <View style={st.textCol}>
            <View style={st.headRow}>
              {isNew && !practice && (
                <View testID="preview-lesson-new-tag" style={st.newPill}>
                  <Text style={st.newPillText}>NEW</Text>
                </View>
              )}
              <Text style={[st.headline, { fontSize: scaleText(15, textScale) }]} numberOfLines={1}>
                {resolved.headline}
              </Text>
            </View>
            <Text style={[st.sentence, { fontSize: scaleText(12.5, textScale), lineHeight: scaleText(17, textScale) }]}>
              {resolved.sentence}
            </Text>
            {(!practice && onMore) || (mech.camp && onOpenCamp) ? (
              <View style={st.actionsRow}>
                {!practice && onMore && (
                  <TactilePressable
                    testID="preview-lesson-more"
                    onPress={onMore}
                    translateY={BTN_PRESS.smallTranslateY}
                    hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                    accessibilityRole="button"
                    accessibilityLabel={`See details about ${mech.title}`}
                    style={st.moreLink}
                  >
                    <Text style={st.moreLinkText}>See details ›</Text>
                  </TactilePressable>
                )}
                {mech.camp && onOpenCamp && (
                  <Btn
                    testID="preview-lesson-camp"
                    small
                    variant="secondary"
                    icon="lorc/campfire"
                    label={mech.camp.label}
                    onPress={() => onOpenCamp(mech.camp!.tab)}
                  />
                )}
              </View>
            ) : null}
          </View>
        </View>
      )}
    </PaperSurface>
  );
};

const st = StyleSheet.create({
  card: { paddingHorizontal: 11, paddingVertical: 10 },
  cardNew: { backgroundColor: '#FFFBF0' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  stackCol: { gap: 7 },
  liveDemoHost: { width: '100%', alignItems: 'center' },
  graphicStage: {
    width: 96,
    minHeight: 72,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 6,
    paddingVertical: 6,
    gap: 4,
    flexShrink: 0,
  },
  graphicStageShowcase: {
    width: '100%',
    minHeight: 88,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 6,
  },
  stageWarm: { backgroundColor: '#FBF1DA', borderColor: '#DCC49C' },
  stageMint: { backgroundColor: '#E6F5EC', borderColor: '#9BCDB2' },
  stageLavender: { backgroundColor: '#F2ECFB', borderColor: '#C4B1E1' },
  stageGold: { backgroundColor: '#FEF3CC', borderColor: PAPER.goldEdge },
  stageCrimson: { backgroundColor: '#FDE8E8', borderColor: '#E09B9B' },
  pairRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  beltSlotRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 3 },
  beltMiniSlot: {
    width: 24,
    height: 24,
    borderRadius: 6,
    backgroundColor: '#F9F4E8',
    borderWidth: 1.25,
    borderBottomWidth: 2,
    borderColor: '#CBB594',
    alignItems: 'center',
    justifyContent: 'center',
  },
  beltMiniSlotJammed: { backgroundColor: '#FEE2E2', borderColor: '#DC2626' },
  wavesRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  wavePip: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#7C3AED',
    alignItems: 'center',
    justifyContent: 'center',
  },
  wavePipBoss: { backgroundColor: '#7C3AED', borderColor: '#4C1D95' },
  wavePipText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  wavePipTextBoss: { color: '#FFFFFF' },
  doubleChipGold: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: PAPER.gold,
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#92400E',
    paddingHorizontal: 5.5,
    paddingVertical: 3,
  },
  doubleChipGoldText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink },
  doubleChipRed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    backgroundColor: '#B91C1C',
    borderRadius: 7,
    borderWidth: 1.25,
    borderColor: '#7F1D1D',
    paddingHorizontal: 5.5,
    paddingVertical: 3,
  },
  doubleChipRedText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF' },
  miniHpBar: {
    width: 78,
    height: 16,
    borderRadius: 8,
    backgroundColor: '#E5E7EB',
    borderWidth: 1.5,
    borderColor: '#3E2F23',
    overflow: 'hidden',
    flexDirection: 'row',
  },
  miniHpFill: { width: '58%', height: '100%', backgroundColor: '#EF4444' },
  miniHpHealGain: { width: '20%', height: '100%', backgroundColor: '#10B981' },
  stagePillCrimson: { backgroundColor: '#B91C1C', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillDark: { backgroundColor: '#3E2F23', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillMint: { backgroundColor: '#0F766E', borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1.5 },
  stagePillGold: {
    backgroundColor: PAPER.gold,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
  },
  stagePillLightText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: '#FFFFFF', letterSpacing: 0.3 },
  stagePillInkText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.3 },
  bigMetricNumber: { fontFamily: DISPLAY_FONT, fontSize: 26, fontWeight: '900', color: '#1B6640', lineHeight: 28, fontVariant: ['tabular-nums'] },
  bigMetricSub: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', letterSpacing: 1, color: '#276A47' },
  textCol: { flex: 1, minWidth: 0, gap: 4 },
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  newPill: {
    backgroundColor: PAPER.gold,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: PAPER.goldEdge,
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    flexShrink: 0,
  },
  newPillText: { fontFamily: DISPLAY_FONT, fontSize: 11, fontWeight: '900', color: PAPER.ink, letterSpacing: 0.4 },
  headline: { flex: 1, flexShrink: 1, minWidth: 0, fontFamily: DISPLAY_FONT, fontWeight: '900', color: PAPER.ink },
  sentence: { fontFamily: BODY_FONT, fontWeight: '700', color: PAPER.inkMuted },
  actionsRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginTop: 2 },
  moreLink: { paddingVertical: 2, flexShrink: 0 },
  moreLinkText: { fontFamily: BODY_FONT, fontSize: 12, fontWeight: '800', color: PAPER.teal },
});

export default BriefVisualCard;
