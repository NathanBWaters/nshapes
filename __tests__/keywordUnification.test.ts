/**
 * Comprehensive verification suite for the NShapes Keyword Unification overhaul:
 *  1. Unified Marks (all 7 flavors: Generic Mark, Magnet, Piñata, Wanted, Greedy Chest, Hot Potato, Lifted Cursed Idol)
 *  2. Unified Echo Sets (Live-UI vs Headless parity, Big Scoop / Jackpot / Feeding Frenzy / Temporal Rift / Chain Reaction /
 *     Echo Stone full trigger parity, Cascade Core onEcho → fireCard, Echo Banking, Red Rum, Feedback Loop +1 stack,
 *     Damage Story attribution, and worst-case infinite-loop termination safety)
 *  3. Unified Sticky (wasSticky sentinel, stripSticky zero phantom breaks, Tar Pit 2-HP blast chipping, Piñata = Mark + Sticky,
 *     burnPendingCards & wipeBoard cracked-Sticky breaks, Card.tsx unified Mark & Sticky badges)
 *  4. Unified Hazards & Cleanse (cleanseBoard clears all 8+ hazard types, emits trapDefused, preserves Fog Lantern fogFlipAt)
 *  5. Wave-1 Shield HUD (AdventureRun hasShieldBuffer & nine_lives chip recognize waveShieldLeft > 0)
 */
import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Card, { CardBoardProvider } from '@/components/Card';
import AdventureRun from '@/adventure/components/AdventureRun';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import {
  cleanseHazardCard,
  isCardCrackedSticky,
  isCardHazard,
  isCardMarked,
  isCardSticky,
  isCardStickyOrCracked,
  isCardWanted,
  primaryMarkFlavor,
  type BountyState,
} from '@/adventure/engine/cardPredicates';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { cardHasEvoTag } from '@/adventure/engine/evolutions';
import { MAX_ECHOES_PER_ACTION } from '@/adventure/engine/fight';
import { baseCardReward, createRun, runReducer } from '@/adventure/engine/run';
import { hasAnySet } from '@/adventure/engine/sets';
import type { FeatureFlag, FoeDef, LevelRules, RunState } from '@/adventure/types';
import type { Card as CardType, Color, Shape } from '@/types';
import { resolveMatch } from '@/utils/matchResolution';
import {
  ALL_FEATURES,
  eventsOf,
  findSet,
  playSet,
  relic,
  startFight,
  testLevel,
  testSave,
  tick,
  withWeapons,
} from './testUtils/adventureFight';

jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(() => Promise.resolve(null)),
  setItem: jest.fn(() => Promise.resolve()),
  removeItem: jest.fn(() => Promise.resolve()),
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return { sfx: () => undefined, music: band, band, setMusicEnabled: () => undefined, setSfxOverride: () => undefined };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name, size }: { name: string; size?: number }) =>
    ReactActual.createElement(View, {
      testID: `mock-icon-${name}`,
      accessibilityLabel: `icon-${name}`,
      iconSize: size,
    });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({
      testID,
      character,
      hasShield,
      size,
    }: {
      testID?: string;
      character: string;
      hasShield?: boolean;
      size?: number;
    }) =>
      ReactActual.createElement(View, {
        testID,
        hasShield: Boolean(hasShield),
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `fighter-avatar-${character}`,
      }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy, size }: { testID?: string; enemy?: { name?: string }; size?: number }) =>
      ReactActual.createElement(View, {
        testID,
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}`,
      }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon, size }: { testID?: string; weapon?: { name?: string }; size?: number }) =>
      ReactActual.createElement(View, {
        testID,
        style: size ? { width: size, height: size } : undefined,
        accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}`,
      }),
  };
});

jest.mock('react-native-svg', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const makeSvgMock = (name: string) => {
    const Comp = (props: Record<string, unknown>) =>
      ReactActual.createElement(View, props, props?.children as React.ReactNode);
    Comp.displayName = name;
    return Comp;
  };
  const SvgRoot = makeSvgMock('Svg');
  return new Proxy(
    { __esModule: true, default: SvgRoot, Svg: SvgRoot } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (!(prop in target)) target[prop] = makeSvgMock(String(prop));
        return target[prop];
      },
    }
  );
});

const INSETS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

const mkCard = (
  id: string,
  shape: Shape = 'oval',
  color: Color = 'red',
  number: 1 | 2 | 3 = 1,
  extra: Partial<CardType> = {}
): CardType => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  background: 'white',
  selected: false,
  ...extra,
});

/** Deterministic 12-card board with two disjoint clean Sets (slots 0-2 and slots 3-5) and no accidental extra overlaps. */
const cleanBoard = (): CardType[] => [
  // Set A (slots 0,1,2): all purple, oval, 1-2-3
  mkCard('sA0', 'oval', 'purple', 1),
  mkCard('sA1', 'oval', 'purple', 2),
  mkCard('sA2', 'oval', 'purple', 3),
  // Set B (slots 3,4,5): all green, diamond, 1-2-3
  mkCard('sB0', 'diamond', 'green', 1),
  mkCard('sB1', 'diamond', 'green', 2),
  mkCard('sB2', 'diamond', 'green', 3),
  // Set C (slots 6,7,8): all green, squiggle, 1-2-3
  mkCard('sC0', 'squiggle', 'green', 1),
  mkCard('sC1', 'squiggle', 'green', 2),
  mkCard('sC2', 'squiggle', 'green', 3),
  // Filler (slots 9,10,11): non-red cards
  mkCard('f0', 'oval', 'green', 1),
  mkCard('f1', 'diamond', 'purple', 2),
  mkCard('f2', 'squiggle', 'purple', 3),
];

const startEvoFight = (
  charms: string[],
  equippedEvolutions: Record<string, string> = {},
  opts?: {
    fighter?: 'Orange Tabby' | 'Sly Fox' | 'Panda' | 'Emperor Penguin' | 'Corgi' | 'Axolotl';
    skillNodes?: Record<string, string[]>;
    rules?: Partial<LevelRules>;
    foes?: FoeDef[];
    features?: FeatureFlag[];
    seed?: number;
  }
): RunState =>
  startFight({
    seed: opts?.seed ?? 42,
    save: {
      selectedFighter: opts?.fighter ?? 'Axolotl',
      armory: charms,
      charms,
      stars: { '1-10': 3, '2-10': 3, '3-10': 3 },
      unlockedWeaponEvolutions: Object.values(equippedEvolutions),
      equippedEvolutions,
      skillNodes: opts?.skillNodes ?? {},
    },
    level: testLevel({
      foes: opts?.foes ?? [{ name: 'Unification Dummy', hp: 5000 }],
      rules: {
        attributes: ['shape', 'color', 'number'],
        timer: 300,
        boardSize: 12,
        hearts: 5,
        startingHints: 3,
        startingGraces: 2,
        ...opts?.rules,
      },
    }),
    features: opts?.features ?? ALL_FEATURES,
  });

const placeAndMatchSet = (
  s: RunState,
  cards: [CardType, CardType, CardType],
  opts?: { slots?: [number, number, number]; resolveWeapons?: boolean }
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) board[slots[i]] = cards[i];
  const rewards = cards.map(baseCardReward);
  let next = runReducer(
    { ...s, board },
    { type: 'MATCH', cards, rewards, resolveWeapons: opts?.resolveWeapons }
  );
  next = runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
  return next;
};

interface MarkCase {
  label: string;
  patch: Partial<CardType>;
  bounty?: BountyState;
  weaponId?: string;
  expectedFlavor: ReturnType<typeof primaryMarkFlavor>;
}

const ALL_SEVEN_MARK_CASES: MarkCase[] = [
  { label: 'Generic Mark', patch: { marked: true }, expectedFlavor: 'mark' },
  { label: 'Magnet', patch: { magnet: true }, weaponId: 'magnet', expectedFlavor: 'magnet' },
  { label: 'Piñata', patch: { bounty: 18, health: 2 }, weaponId: 'pinata', expectedFlavor: 'pinata' },
  {
    label: 'Wanted (Bounty Poster)',
    patch: { color: 'red' },
    bounty: { attribute: 'color', value: 'red', left: 4 },
    weaponId: 'bounty-poster',
    expectedFlavor: 'wanted',
  },
  { label: 'Greedy Chest', patch: { chest: 12 }, weaponId: 'greedy-chest', expectedFlavor: 'chest' },
  { label: 'Hot Potato', patch: { hot: true }, weaponId: 'hot-potato', expectedFlavor: 'hot' },
  { label: 'Lifted Cursed Idol', patch: { doubler: true }, weaponId: 'cursed-idol', expectedFlavor: 'doubler' },
];

// ─── 1. Unified Marks ────────────────────────────────────────────────────────

describe('1. Unified Marks across all 7 Mark flavors', () => {
  it('predicates, primaryMarkFlavor, and cardHasEvoTag("marked") recognize all 7 Mark flavors uniformly', () => {
    const plain = mkCard('plain', 'oval', 'purple', 1);
    const bounty: BountyState = { attribute: 'color', value: 'red', left: 4 };
    expect(isCardMarked(plain, bounty)).toBe(false);
    expect(primaryMarkFlavor(plain, bounty)).toBeNull();
    expect(cardHasEvoTag(plain, 0, 'marked', new Set(), undefined, bounty)).toBe(false);
    // Wild cards never match Wanted
    const wildRed = mkCard('wild', 'oval', 'red', 1, { isWild: true });
    expect(isCardWanted(wildRed, bounty)).toBe(false);
    expect(isCardMarked(wildRed, bounty)).toBe(false);

    for (const mc of ALL_SEVEN_MARK_CASES) {
      const card = mkCard(`m-${mc.label}`, 'oval', mc.patch.color ?? 'purple', 1, mc.patch);
      expect(isCardMarked(card, mc.bounty)).toBe(true);
      expect(primaryMarkFlavor(card, mc.bounty)).toBe(mc.expectedFlavor);
      expect(cardHasEvoTag(card, 0, 'marked', new Set(), undefined, mc.bounty)).toBe(true);
    }
  });

  it.each(ALL_SEVEN_MARK_CASES)(
    '$label triggers Marked Column, blocks Repel Field, pays Bounty Atlas +5¢, and bumps synergy.marks ONCE without double-counting',
    mc => {
      // 1a. Marked Column (`blast-powder:cluster-charge`) + Bounty Atlas (`fortunes-blessing:gilded-oracle`)
      //     + Repel Field (`magnet:shrapnel-magnet`) + the flavor's own trick weapon (to catch double-counting!)
      const charms = ['blast-powder', 'fortunes-blessing', 'magnet'];
      if (mc.weaponId && !charms.includes(mc.weaponId)) charms.push(mc.weaponId);

      let s = startEvoFight(charms, {
        'blast-powder': 'blast-powder:cluster-charge',
        'fortunes-blessing': 'fortunes-blessing:gilded-oracle',
        magnet: 'magnet:shrapnel-magnet',
      });
      // Activate Marked Column & Bounty Atlas; leave Repel Field charging so we can verify `non_marked_set`
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'fortunes-blessing' });

      // Build clean board with zero stray marks; place ONLY our single Mark flavor on slot 0
      const baseBoard: CardType[] = cleanBoard().map(c => ({
        ...c,
        marked: false,
        magnet: false,
        bounty: undefined,
        chest: undefined,
        hot: false,
        doubler: false,
        health: undefined,
        bonusMoney: 0,
      }));
      // Ensure slot 0 has the flavor under test; for Wanted, all 3 cards in the matched Set must be valid,
      // so use red/green/purple all-different colors where ONLY slot 0 is red (Wanted)!
      const matchedTriple: [CardType, CardType, CardType] =
        mc.bounty
          ? [
              mkCard('t0', 'oval', 'red', 1, mc.patch),
              mkCard('t1', 'oval', 'green', 2),
              mkCard('t2', 'oval', 'purple', 3),
            ]
          : [
              mkCard('t0', 'oval', 'purple', 1, mc.patch),
              mkCard('t1', 'oval', 'purple', 2),
              mkCard('t2', 'oval', 'purple', 3),
            ];
      baseBoard[0] = matchedTriple[0];
      baseBoard[1] = matchedTriple[1];
      baseBoard[2] = matchedTriple[2];

      s = {
        ...s,
        board: baseBoard,
        gear: { ...s.gear, bounty: mc.bounty ?? null },
        synergy: { ...s.synergy, marks: 0 },
      };
      const coinsBefore = s.coins;
      const repelBefore = s.weaponEvolutions.find(t => t.weaponId === 'magnet')!.progress;

      const after = placeAndMatchSet(s, matchedTriple, { slots: [0, 1, 2] });

      // 1) Triggers `markedMatched` → Marked Column blasts the matched column
      expect(after.events.some(e => e.text === 'Marked Column!')).toBe(true);
      expect(after.fightMetrics.blasts).toBeGreaterThanOrEqual(1);

      // 2) Excludes from Repel Field `non_marked_set` unlock progress
      const repelAfter = after.weaponEvolutions.find(t => t.weaponId === 'magnet')!.progress;
      expect(repelAfter).toBe(repelBefore);

      // 3) Dynamic Bounty Atlas pays +5¢ (total coins gained >= 5 above base 0 reward)
      expect(after.coins - coinsBefore).toBeGreaterThanOrEqual(5);

      // 4) `synergy.marks` bumped ONCE for the single matched Mark — NEVER double-counted!
      //    (Note: Marked Column's blast doesn't place marks; only check match-time bump = 1,
      //    allowing at most +0 extra match-time bumps.)
      expect(after.synergy.marks).toBe(1);

      // 5) Active Repel Field (`cardInSet('marked', true)`) MUST NOT fire Repel Beam on this Marked Set,
      //    and MUST fire Repel Beam on a truly unmarked Set!
      let sRepel = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'magnet' });
      // Put a magnet card on row 1 (slot 4) so magnetRow laser has a valid target row, while matching slots 0-2
      sRepel = {
        ...sRepel,
        board: baseBoard.map((c, idx) => (idx === 4 ? { ...c, magnet: true } : c)),
        gear: { ...sRepel.gear, bounty: mc.bounty ?? null },
      };
      const afterMarkedRepel = placeAndMatchSet(sRepel, matchedTriple, { slots: [0, 1, 2] });
      expect(afterMarkedRepel.events.some(e => e.text === 'Repel Beam!')).toBe(false);

      const unmarkedTriple: [CardType, CardType, CardType] = [
        mkCard('u0', 'oval', 'purple', 1),
        mkCard('u1', 'oval', 'purple', 2),
        mkCard('u2', 'oval', 'purple', 3),
      ];
      const afterUnmarkedRepel = placeAndMatchSet(sRepel, unmarkedTriple, { slots: [0, 1, 2] });
      expect(afterUnmarkedRepel.events.some(e => e.text === 'Repel Beam!')).toBe(true);
    }
  );

  it('Seraph Halo shields all 7 Mark flavors from blasts and adds +1 permanent slotBonus', () => {
    for (const mc of ALL_SEVEN_MARK_CASES) {
      let s = startEvoFight(['grace-conduit'], { 'grace-conduit': 'grace-conduit:seraph-halo' });
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'grace-conduit' });
      s = withWeapons(
        s,
        relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'matched_column' } }] }], undefined, 'col-blast')
      );

      // Match slots [0, 1, 2] (row 0); matched_column blast hits slots 3, 6, 9 (col 0).
      // Place our Marked flavor on slot 3, and ensure card ID survives!
      const board = cleanBoard();
      const shieldedCard = mkCard(`shield-${mc.label}`, 'diamond', mc.patch.color ?? 'green', 1, mc.patch);
      board[3] = shieldedCard;

      s = {
        ...s,
        board,
        gear: { ...s.gear, bounty: mc.bounty ?? null },
      };

      const after = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });
      expect(after.board[3].id).toBe(shieldedCard.id);
      expect(after.slotBonus?.[3] ?? 0).toBeGreaterThanOrEqual(1);
    }
  });

  it('Resonance Wave prioritizes all 7 Mark flavors in Echo targeting over unmarked Sets', () => {
    for (const mc of ALL_SEVEN_MARK_CASES) {
      let s = startEvoFight(['echo-stone'], { 'echo-stone': 'echo-stone:resonance-wave' });
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' });
      // Trigger a guaranteed autoSet on first Set via relic so we observe Resonance Wave selection cleanly
      s = withWeapons(
        s,
        relic([{ trigger: { on: 'set' }, effects: [{ do: 'autoSet' }] }], undefined, 'force-echo')
      );
      s = {
        ...s,
        stats: { ...s.stats, echoChance: 0 },
      };

      // Board has:
      //  - slots 0,1,2: manual Set we match
      //  - slots 3,4,5: unmarked Set B (all green diamonds 1-2-3)
      //  - slots 6,7,8: Set C containing our Marked flavor on slot 6!
      const board = cleanBoard();
      if (mc.bounty) {
        // Wanted color is 'red': make Set C red/green/purple squiggles 1-2-3 so slot 6 is Wanted
        board[6] = mkCard('res-mark', 'squiggle', 'red', 1, mc.patch);
        board[7] = mkCard('res-c1', 'squiggle', 'green', 2);
        board[8] = mkCard('res-c2', 'squiggle', 'purple', 3);
      } else {
        board[6] = mkCard('res-mark', 'squiggle', 'green', 1, mc.patch);
      }
      // Make filler cards non-forming with B/C so only Set B and Set C exist as Echo candidates
      board[9] = mkCard('x0', 'oval', 'purple', 1, { isDud: true });
      board[10] = mkCard('x1', 'oval', 'purple', 2, { isDud: true });
      board[11] = mkCard('x2', 'oval', 'purple', 3, { isDud: true });

      s = { ...s, board, gear: { ...s.gear, bounty: mc.bounty ?? null } };
      const after = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });

      expect(after.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
      // Echo MUST have chosen Set C (slots 6,7,8) instead of unmarked Set B (slots 3,4,5)
      const echoEvent = eventsOf(after, 'echo')[0];
      expect(echoEvent?.slots).toEqual(expect.arrayContaining([6, 7, 8]));
    }
  });

  it('purgeMarks deals damage across all 7 Mark flavors and clears marked & magnet cleanly', () => {
    let s = startEvoFight([]);
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'purgeMarks', damageEach: 10 }] }], undefined, 'purge-relic')
    );

    const bounty: BountyState = { attribute: 'color', value: 'red', left: 4 };
    const board = cleanBoard();
    // Put all 7 flavors on slots 3..9 (outside matched slots 0..2)
    board[3] = mkCard('p-mark', 'diamond', 'green', 1, { marked: true });
    board[4] = mkCard('p-mag', 'diamond', 'green', 2, { magnet: true });
    board[5] = mkCard('p-pin', 'diamond', 'green', 3, { bounty: 15, health: 2 });
    board[6] = mkCard('p-want', 'squiggle', 'red', 1);
    board[7] = mkCard('p-chest', 'squiggle', 'green', 2, { chest: 10 });
    board[8] = mkCard('p-hot', 'squiggle', 'green', 3, { hot: true });
    board[9] = mkCard('p-dbl', 'oval', 'green', 1, { doubler: true });

    s = { ...s, board, gear: { ...s.gear, bounty } };
    const after = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });

    // Purge Marks hit all 7 marked cards (7 × 10 = 70 damage)
    const purgeHit = after.events.find(e => e.type === 'hit' && e.text === 'Purge Marks!');
    expect(purgeHit).toBeDefined();
    expect(purgeHit!.slots).toHaveLength(7);
    expect(purgeHit!.amount).toBe(70);
    // Generic `marked` and `magnet` flags cleared cleanly
    expect(after.board[3].marked).toBe(false);
    expect(after.board[4].magnet).toBe(false);
  });
});

// ─── 2. Unified Echo Sets ────────────────────────────────────────────────────

describe('2. Unified Echo Sets (live/headless parity, triggers, attribution & anti-loop)', () => {
  it('Live-UI MATCH (with rewards + skipEchoRoll) and Headless MATCH produce identical full-trigger-parity Echoes', () => {
    const setup = () => {
      let s = startEvoFight(['echo-stone'], { 'echo-stone': 'echo-stone:echo-bomb-chorus' }, { seed: 77 });
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' }); // Red Rum active
      s = withWeapons(
        s,
        relic(
          [
            { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 7 }], callout: 'OnSet!' },
            { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 11 }], callout: 'OnEchoSet!' },
            { trigger: { on: 'weapon', kind: 'echo' }, effects: [{ do: 'damage', amount: 13 }], callout: 'OnEchoWeapon!' },
          ],
          undefined,
          'echo-probe'
        )
      );
      return {
        ...s,
        board: cleanBoard(),
        baseChances: { ...s.baseChances, echoChance: 100 },
        stats: { ...s.stats, echoChance: 100 },
      };
    };

    const baseA = setup();
    const baseB = setup();
    const setA = [baseA.board[0], baseA.board[1], baseA.board[2]];
    const setB = [baseB.board[0], baseB.board[1], baseB.board[2]];

    // Path A: Live-UI path (GameBoard runs resolveMatch with echoChance: 0 & skipEchoRoll: true, passes rewards & effects)
    const uiResolved = resolveMatch({
      board: baseA.board,
      selected: setA,
      playerStats: { ...baseA.stats, echoChance: 0 },
      weapons: baseA.weapons,
      activeAttributes: baseA.attributes,
      connections: baseA.connections,
      graceUsed: false,
      rng: () => 0.5,
      procAccum: baseA.procAccum ?? {},
      skipEchoRoll: true,
    });
    expect(uiResolved.weaponEffects.autoMatchedSets).toHaveLength(0);
    let live = runReducer(baseA, {
      type: 'MATCH',
      cards: uiResolved.cards,
      rewards: uiResolved.rewards,
      effects: uiResolved.weaponEffects,
    });
    live = runReducer(live, { type: 'REPLACE', ids: uiResolved.cards.map(c => c.id) });

    // Path B: Headless path (omits rewards so runReducer resolves weapons internally)
    let headless = runReducer(baseB, { type: 'MATCH', cards: setB });
    headless = runReducer(headless, { type: 'REPLACE', ids: setB.map(c => c.id) });

    // Exact parity across HP, damage, matches, echoes, synergy, triggers & Red Rum refill!
    expect(live.fightMetrics.echoes).toBe(1);
    expect(headless.fightMetrics.echoes).toBe(1);
    expect(live.synergy.echoes).toBe(headless.synergy.echoes);
    expect(live.matches).toBe(headless.matches);
    expect(live.foeHp).toBe(headless.foeHp);
    expect(live.totalDamage).toBe(headless.totalDamage);
    expect(live.board.map(c => `${c.color}:${c.shape}:${c.number}`)).toEqual(
      headless.board.map(c => `${c.color}:${c.shape}:${c.number}`)
    );

    // Full trigger parity on the Echo Set
    expect(live.events.filter(e => e.text === 'OnSet!').length).toBeGreaterThanOrEqual(2);
    expect(live.events.some(e => e.text === 'OnEchoSet!')).toBe(true);
    expect(live.events.some(e => e.text === 'OnEchoWeapon!')).toBe(true);

    // Red Rum refilled the Echo-cleared slots with Orange ('red') cards in BOTH paths!
    const echoSlots = eventsOf(live, 'echo')[0]!.slots!;
    expect(echoSlots.every(slot => live.board[slot].color === 'red')).toBe(true);
    expect(echoSlots.every(slot => headless.board[slot].color === 'red')).toBe(true);
  });

  it('Axolotl Big Scoop, Panda Jackpot, Feeding Frenzy, Temporal Rift, Chain Reaction & Echo Stone ALL trigger full Echo parity + Cascade Core + Echo Banking', () => {
    const probeRelic = () =>
      relic(
        [
          { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 5 }], callout: 'ProbeSet!' },
          { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 7 }], callout: 'ProbeEchoSet!' },
          { trigger: { on: 'weapon', kind: 'echo' }, effects: [{ do: 'damage', amount: 9 }], callout: 'ProbeEchoWeapon!' },
        ],
        undefined,
        'echo-parity-probe'
      );

    // 2a. Axolotl Big Scoop: triggers on:set, echoSet, weapon('echo'), Red Rum refill, Cascade Core onEcho → fireCard
    let sScoop = startEvoFight(
      ['echo-stone', 'cascade-core'],
      { 'echo-stone': 'echo-stone:echo-bomb-chorus' },
      { fighter: 'Axolotl', seed: 11 }
    );
    sScoop = runReducer(sScoop, { type: 'DEV_TRIGGER_EVO', weaponId: 'echo-stone' }); // Red Rum
    // Guarantee Cascade Core onEcho bridge (100% chance) & disable Echo Stone base echoChance so ONLY Big Scoop fires
    sScoop = {
      ...sScoop,
      board: cleanBoard(),
      baseChances: { ...sScoop.baseChances, echoChance: 0 },
      stats: { ...sScoop.stats, echoChance: 0 },
      passive: { ...sScoop.passive, scoopIn: 1 },
      weapons: sScoop.weapons.map(w =>
        w.id === 'cascade-core'
          ? {
              ...w,
              bridgeEffect: { trigger: 'onEcho' as const, effect: 'fireCard' as const, chance: 100, amount: 1 },
            }
          : w
      ),
    };
    sScoop = withWeapons(sScoop, probeRelic());
    const afterScoop = placeAndMatchSet(sScoop, [sScoop.board[0], sScoop.board[1], sScoop.board[2]], { slots: [0, 1, 2] });
    expect(afterScoop.fightMetrics.echoes).toBe(1);
    expect(afterScoop.synergy.echoes).toBe(1);
    expect(afterScoop.events.some(e => e.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterScoop.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(true);
    expect(eventsOf(afterScoop, 'fire').length).toBeGreaterThanOrEqual(1); // Cascade Core fired on Big Scoop!
    const scoopEchoSlots = eventsOf(afterScoop, 'echo')[0]!.slots!;
    expect(scoopEchoSlots.every(slot => afterScoop.board[slot].color === 'red')).toBe(true); // Red Rum worked!
    // Attribution: Big Scoop Echo logs 'Echo Set' with source 'Big Scoop' / 'passive:big_scoop'
    const scoopEchoLine = afterScoop.log.flatMap(e => e.lines).find(l => l.text === 'Echo Set');
    expect(scoopEchoLine?.sourceRef).toBe('passive:big_scoop');

    // 2b. Echo Banking intercepts Axolotl Big Scoop (does NOT bump fightMetrics.echoes until released)
    let sBank = startEvoFight([], {}, { fighter: 'Axolotl', seed: 12 });
    sBank = withWeapons(sBank, relic([], { suppressEchoBankCount: 1 }, 'bank-relic'), probeRelic());
    sBank = { ...sBank, board: cleanBoard(), passive: { ...sBank.passive, scoopIn: 1 } };
    const afterBank = placeAndMatchSet(sBank, [sBank.board[0], sBank.board[1], sBank.board[2]], { slots: [0, 1, 2] });
    expect(afterBank.bankedEchoes).toBe(1);
    expect(afterBank.fightMetrics.echoes).toBe(0);
    expect(afterBank.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(false);

    // 2c. Panda Jackpot (`panda-1-10`: releasing Grudge triggers Echo Set)
    let sJackpot = startEvoFight([], {}, { fighter: 'Panda', skillNodes: { Panda: ['panda-1-10'] }, seed: 13 });
    sJackpot = withWeapons(sJackpot, probeRelic());
    sJackpot = { ...sJackpot, board: cleanBoard(), passive: { ...sJackpot.passive, grudge: 2 } };
    const afterJackpot = placeAndMatchSet(sJackpot, [sJackpot.board[0], sJackpot.board[1], sJackpot.board[2]], { slots: [0, 1, 2] });
    expect(afterJackpot.fightMetrics.echoes).toBe(1);
    expect(afterJackpot.events.some(e => e.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterJackpot.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(true);
    // Damage Story MUST NOT misattribute Panda Jackpot to Axolotl Big Scoop!
    const jackpotStory = buildDamageStory(afterJackpot);
    expect(jackpotStory.sources.some(src => src.id === 'passive:big_scoop')).toBe(false);

    // 2d. Axolotl Feeding Frenzy (`axolotl-0-8`: evoStart triggers Echo Set)
    let sFrenzy = startEvoFight(
      ['blast-powder'],
      { 'blast-powder': 'blast-powder:cluster-charge' },
      { fighter: 'Axolotl', skillNodes: { Axolotl: ['axolotl-0-8'] }, seed: 14 }
    );
    sFrenzy = withWeapons(sFrenzy, probeRelic());
    sFrenzy = { ...sFrenzy, board: cleanBoard() };
    const afterFrenzy = runReducer(sFrenzy, { type: 'DEV_TRIGGER_EVO', weaponId: 'blast-powder' });
    expect(afterFrenzy.fightMetrics.echoes).toBe(1);
    expect(afterFrenzy.events.some(e => e.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterFrenzy.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(true);

    // 2e. Chain Reaction (`chainReactionChance: 100`) triggers double-Echo in headless mode!
    let sChain = startEvoFight(['echo-stone', 'chain-reaction'], {}, { fighter: 'Sly Fox', seed: 15 });
    sChain = withWeapons(sChain, probeRelic());
    sChain = {
      ...sChain,
      board: cleanBoard(),
      baseChances: { ...sChain.baseChances, echoChance: 100, chainReactionChance: 100 },
      stats: { ...sChain.stats, echoChance: 100, chainReactionChance: 100 },
    };
    const afterChain = runReducer(sChain, {
      type: 'MATCH',
      cards: [sChain.board[0], sChain.board[1], sChain.board[2]],
    });
    expect(afterChain.fightMetrics.echoes).toBe(2);
    expect(afterChain.fightMetrics.doubleEchoes).toBe(1);
    expect(afterChain.events.filter(e => e.type === 'rule' && e.text === 'ProbeEchoWeapon!').length).toBe(2);
    const chainEchoLines = afterChain.log.flatMap(e => e.lines).filter(l => l.text === 'Echo Set');
    expect(chainEchoLines.map(l => l.sourceRef)).toEqual(
      expect.arrayContaining(['weapon:echo-stone', 'weapon:chain-reaction'])
    );
    // Damage Story credits Echo Stone / Chain Reaction — NEVER passive:big_scoop!
    const chainStory = buildDamageStory(afterChain);
    expect(chainStory.sources.some(src => src.id === 'passive:big_scoop')).toBe(false);
    expect(chainStory.sources.some(src => src.id === 'weapon:echo-stone' || src.id === 'weapon:chain-reaction')).toBe(true);

    // 2f. Temporal Rift (`onTimeGain → triggerEcho`) funnels through canonical autoSet!
    let sRift = startEvoFight(['time-drop', 'temporal-rift'], {}, { fighter: 'Sly Fox', seed: 16 });
    sRift = withWeapons(sRift, probeRelic());
    sRift = {
      ...sRift,
      board: cleanBoard(),
      baseChances: { ...sRift.baseChances, echoChance: 0, timeGainChance: 100 },
      stats: { ...sRift.stats, echoChance: 0, timeGainChance: 100 },
      weapons: sRift.weapons.map(w =>
        w.id === 'temporal-rift'
          ? { ...w, bridgeEffect: { trigger: 'onTimeGain' as const, effect: 'triggerEcho' as const, chance: 100 } }
          : w
      ),
    };
    // Time gain chance is capped below 100% by effectCaps, so match sets until a time gain fires (deterministic within <=6 turns)
    let afterRift = sRift;
    for (let t = 0; t < 10 && afterRift.fightMetrics.echoes === 0; t++) {
      const set = findSet(afterRift)!;
      afterRift = runReducer(afterRift, { type: 'MATCH', cards: set });
      afterRift = runReducer(afterRift, { type: 'REPLACE', ids: set.map(c => c.id) });
    }
    expect(afterRift.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    expect(afterRift.log.flatMap(e => e.lines).some(l => l.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterRift.log.flatMap(e => e.lines).some(l => l.text === 'ProbeEchoWeapon!')).toBe(true);
    const riftLine = afterRift.log.flatMap(e => e.lines).find(l => l.text === 'Echo Set');
    expect(riftLine?.sourceRef).toBe('weapon:temporal-rift');
    expect(buildDamageStory(afterRift).sources.some(src => src.id === 'passive:big_scoop')).toBe(false);
  });

  it('Feedback Loop increments feedbackEchoes by exactly +1 per Echo (NOT +2)', () => {
    let s = startEvoFight(
      ['echo-stone', 'chain-reaction'],
      { 'chain-reaction': 'chain-reaction:feedback-loop' },
      { fighter: 'Sly Fox', seed: 21 }
    );
    s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: 'chain-reaction' });
    s = {
      ...s,
      board: cleanBoard(),
      baseChances: { ...s.baseChances, echoChance: 100, chainReactionChance: 0 },
      stats: { ...s.stats, echoChance: 100, chainReactionChance: 0 },
    };

    const after1 = placeAndMatchSet(s, [s.board[0], s.board[1], s.board[2]], { slots: [0, 1, 2] });
    expect(after1.fightMetrics.echoes).toBe(1);
    expect(after1.evoCounters?.feedbackEchoes).toBe(1);

    const set2 = findSet(after1)!;
    const after2 = playSet(after1, set2);
    expect(after2.fightMetrics.echoes).toBe(2);
    expect(after2.evoCounters?.feedbackEchoes).toBe(2);
  });

  it('infinite-loop safety: worst-case Axolotl + Echo Stone + Chain Reaction + Cascade Core + Temporal Rift + Bounty Poster terminates within MAX_ECHOES_PER_ACTION', () => {
    let s = startEvoFight(
      ['echo-stone', 'chain-reaction', 'cascade-core', 'temporal-rift', 'bounty-poster'],
      {
        'echo-stone': 'echo-stone:resonance-wave',
        'chain-reaction': 'chain-reaction:feedback-loop',
        'cascade-core': 'cascade-core:solar-flare-loop',
        'temporal-rift': 'temporal-rift:deja-vu',
        'bounty-poster': 'bounty-poster:dead-or-alive',
      },
      {
        fighter: 'Axolotl',
        skillNodes: {
          Axolotl: ['axolotl-0-3', 'axolotl-0-4', 'axolotl-0-8', 'axolotl-0-9', 'axolotl-0-10'],
        },
        foes: [{ name: 'Mega Boss', hp: 50000 }],
        seed: 99,
      }
    );
    // Activate every single evolution simultaneously & max out chances + coins
    for (const wid of ['echo-stone', 'chain-reaction', 'cascade-core', 'temporal-rift', 'bounty-poster']) {
      s = runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId: wid });
    }
    s = {
      ...s,
      coins: 200,
      passive: { ...s.passive, scoopIn: 1 },
      baseChances: { ...s.baseChances, echoChance: 100, chainReactionChance: 100, timeGainChance: 100 },
      stats: { ...s.stats, echoChance: 100, chainReactionChance: 100, timeGainChance: 100 },
      weapons: s.weapons.map(w =>
        w.id === 'temporal-rift'
          ? { ...w, bridgeEffect: { trigger: 'onTimeGain' as const, effect: 'triggerEcho' as const, chance: 100 } }
          : w.id === 'cascade-core'
            ? { ...w, bridgeEffect: { trigger: 'onEcho' as const, effect: 'fireCard' as const, chance: 100, amount: 1 } }
            : w
      ),
    };

    for (let turn = 0; turn < 4; turn++) {
      const echoesBefore = s.fightMetrics.echoes;
      const set = findSet(s)!;
      expect(set).toBeDefined();
      s = runReducer(s, { type: 'MATCH', cards: set });
      s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
      const echoesThisTurn = s.fightMetrics.echoes - echoesBefore;
      expect(echoesThisTurn).toBeGreaterThanOrEqual(1);
      expect(echoesThisTurn).toBeLessThanOrEqual(MAX_ECHOES_PER_ACTION);
      // Synchronous burn invariant: zero cards ever left burning after MATCH
      expect(s.board.some(c => c.onFire)).toBe(false);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
    }
  });
});

// ─── 3. Unified Sticky ───────────────────────────────────────────────────────

describe('3. Unified Sticky (wasSticky, stripSticky, Tar Pit, Piñata, burn/wipe & Card UI)', () => {
  it('stripSticky clears health/tar/stay/wasSticky completely so stripped cards never fire phantom stickyBroken', () => {
    let s = startEvoFight([]);
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'stripSticky', target: 'all' }] }], undefined, 'strip-relic')
    );

    const board = cleanBoard();
    // Place all 4 Sticky states on slots 3..6
    board[3] = mkCard('st-hp', 'diamond', 'green', 1, { health: 2 });
    board[4] = mkCard('st-tar', 'diamond', 'green', 2, { health: 2, tar: 1 });
    board[5] = mkCard('st-stay', 'diamond', 'green', 3, { stay: true });
    board[6] = mkCard('st-cracked', 'squiggle', 'green', 1, { wasSticky: true, tar: 2 });
    s = { ...s, board };

    // Match slots 0..2 → stripSticky strips slots 3..6
    const afterStrip = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });
    for (const idx of [3, 4, 5, 6]) {
      const c = afterStrip.board[idx];
      expect(c.health).toBeUndefined();
      expect(c.tar).toBeUndefined();
      expect(c.stay).toBe(false);
      expect(c.wasSticky).toBe(false);
      expect(isCardSticky(c)).toBe(false);
      expect(isCardCrackedSticky(c)).toBe(false);
      expect(isCardStickyOrCracked(c)).toBe(false);
    }

    // Now remove strip-relic and match slots 3,4,5 (formerly Sticky) → must leave board in 1 hit with 0 phantom stickyBroken!
    const strippedSet = [afterStrip.board[3], afterStrip.board[4], afterStrip.board[5]] as [CardType, CardType, CardType];
    const cleanRun: RunState = { ...afterStrip, weapons: [] };
    const afterMatchStripped = placeAndMatchSet(cleanRun, strippedSet, { slots: [3, 4, 5] });
    expect(afterMatchStripped.fightMetrics.stickyBroken).toBe(0);
    expect(afterMatchStripped.board[3].id).not.toBe('st-hp');
    expect(afterMatchStripped.board[4].id).not.toBe('st-tar');
    expect(afterMatchStripped.board[5].id).not.toBe('st-stay');
  });

  it('Tar Pit stamps health: 2 so blasts/lasers chip Tar Pit cards instead of 1-shotting them', () => {
    const tarPit = getArmoryWeapon('tar-pit')!;
    let s = startEvoFight(['tar-pit']);
    expect(s.weapons.some(w => w.id === tarPit.id)).toBe(true);
    // Tarred row cards must start with health >= 2 AND tar === 1
    const tarCards = s.board.filter(c => c.tar === 1);
    expect(tarCards.length).toBe(3);
    expect(tarCards.every(c => (c.health ?? 1) >= 2 && isCardSticky(c))).toBe(true);

    // Blast a Tar Pit card on row 1 (slots 3,4,5) via matched_column explosion from slot 0
    s = withWeapons(
      s,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'matched_column' } }] }], undefined, 'tar-blast')
    );
    const board = cleanBoard();
    board[3] = mkCard('tar-card', 'diamond', 'green', 1, { health: 2, tar: 1 });
    board[4] = mkCard('tar-card-2', 'diamond', 'green', 2, { health: 2, tar: 1 });
    board[5] = mkCard('tar-card-3', 'diamond', 'green', 3, { health: 2, tar: 1 });
    s = { ...s, board, gear: { ...s.gear, tarRow: 1 } };

    // 1st blast chips slot 3 (tar-card survives with health: undefined, wasSticky: true, tar: 2; 0 stickyBroken)
    const afterChip = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });
    const chipped = afterChip.board[3];
    expect(chipped.id).toBe('tar-card');
    expect(chipped.health).toBeUndefined();
    expect(chipped.wasSticky).toBe(true);
    expect(chipped.tar).toBe(2);
    expect(isCardCrackedSticky(chipped)).toBe(true);
    expect(afterChip.fightMetrics.stickyBroken).toBe(0);

    // 2nd blast shatters cracked slot 3 and increments stickyBroken!
    const nextTriple: [CardType, CardType, CardType] = [
      mkCard('b2-0', 'oval', 'purple', 1),
      mkCard('b2-1', 'oval', 'purple', 2),
      mkCard('b2-2', 'oval', 'purple', 3),
    ];
    const afterBreak = placeAndMatchSet(afterChip, nextTriple, { slots: [0, 1, 2] });
    expect(afterBreak.board[3].id).not.toBe('tar-card');
    expect(afterBreak.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(1);
  });

  it('Piñata is BOTH isCardMarked and isCardSticky, and burnPendingCards + wipeBoard fire stickyBroken on cracked Sticky cards', () => {
    const pinata = mkCard('pin-1', 'oval', 'red', 1, { health: 2, bounty: 20 });
    expect(isCardMarked(pinata)).toBe(true);
    expect(isCardSticky(pinata)).toBe(true);

    // burnPendingCards on a cracked Sticky card (`wasSticky: true, health: undefined`) fires stickyBroken + pays bounty!
    let sBurn = startEvoFight([]);
    sBurn = withWeapons(
      sBurn,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'ignite', count: 9 }] }], undefined, 'ignite-all')
    );
    const burnBoard = cleanBoard();
    burnBoard[3] = mkCard('cracked-burn', 'diamond', 'green', 1, { wasSticky: true, health: undefined, bounty: 18 });
    sBurn = { ...sBurn, board: burnBoard };
    const afterBurn = placeAndMatchSet(sBurn, [burnBoard[0], burnBoard[1], burnBoard[2]], { slots: [0, 1, 2] });
    expect(afterBurn.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(1);
    expect(afterBurn.fightMetrics.pinatasBroken).toBeGreaterThanOrEqual(1);
    expect(afterBurn.synergy.sticky).toBeGreaterThanOrEqual(1);

    // wipeBoard on a cracked Sticky card (`wasSticky: true, health: undefined`) fires stickyBroken + pays bounty!
    let sWipe = startEvoFight([]);
    sWipe = withWeapons(
      sWipe,
      relic([{ trigger: { on: 'set' }, effects: [{ do: 'wipeBoard' }] }], undefined, 'wipe-all')
    );
    const wipeBoard = cleanBoard();
    wipeBoard[4] = mkCard('cracked-wipe', 'diamond', 'green', 2, { wasSticky: true, health: undefined, bounty: 22 });
    sWipe = { ...sWipe, board: wipeBoard };
    const afterWipe = placeAndMatchSet(sWipe, [wipeBoard[0], wipeBoard[1], wipeBoard[2]], { slots: [0, 1, 2] });
    expect(afterWipe.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(1);
    expect(afterWipe.fightMetrics.pinatasBroken).toBeGreaterThanOrEqual(1);
    expect(afterWipe.synergy.sticky).toBeGreaterThanOrEqual(1);
  });

  it('Card.tsx renders unified crimson card-marked-badge + amber card-sticky-badge for Piñata and crimson card-marked-badge for Wanted', () => {
    // Piñata = crimson Mark chip (+18 + pinata icon) + amber Sticky chip (×2 + sticky-boot icon), zero legacy card-health-badge
    const pinataCard = mkCard('ui-pinata', 'oval', 'red', 2, { health: 2, bounty: 18 });
    const pinataView = render(React.createElement(Card, { card: pinataCard, onClick: () => {} }));
    expect(pinataView.queryByTestId('card-health-badge')).toBeNull();
    const markBadge = pinataView.getByTestId('card-marked-badge');
    const stickyBadge = pinataView.getByTestId('card-sticky-badge');
    expect(markBadge).toHaveTextContent('+18');
    expect(stickyBadge).toHaveTextContent('×2');
    expect(StyleSheet.flatten(markBadge.props.style).backgroundColor).toBe('#DC2626');
    expect(StyleSheet.flatten(stickyBadge.props.style).backgroundColor).toBe('#FEF3C7');
    expect(pinataView.getByTestId('mock-icon-delapouite/pinata')).toBeTruthy();
    expect(pinataView.getByTestId('mock-icon-delapouite/sticky-boot')).toBeTruthy();
    pinataView.unmount();

    // Wanted card via CardBoardProvider bounty renders crimson card-marked-badge with wanted-reward icon
    const wantedCard = mkCard('ui-wanted', 'diamond', 'red', 3);
    const bounty: BountyState = { attribute: 'color', value: 'red', left: 3 };
    const wantedView = render(
      React.createElement(
        CardBoardProvider,
        { overlay: { bounty }, clockMs: 0 },
        React.createElement(Card, { card: wantedCard, onClick: () => {} })
      )
    );
    const wantedMark = wantedView.getByTestId('card-marked-badge');
    expect(StyleSheet.flatten(wantedMark.props.style).backgroundColor).toBe('#DC2626');
    expect(wantedView.getByTestId('mock-icon-delapouite/wanted-reward')).toBeTruthy();
    wantedView.unmount();

    // Tar Pit card (`health: 2, tar: 1`) renders unified amber card-sticky-badge with ×2
    const tarView = render(
      React.createElement(Card, { card: mkCard('ui-tar', 'squiggle', 'green', 1, { health: 2, tar: 1 }), onClick: () => {} })
    );
    expect(tarView.getByTestId('card-sticky-badge')).toHaveTextContent('×2');
    tarView.unmount();
  });
});

// ─── 4. Unified Hazards & Cleanse ────────────────────────────────────────────

describe('4. Unified Hazards & Cleanse', () => {
  it('cleanseBoard clears all enemy hazard types, emits trapDefused for bombs/snares, and preserves Fog Lantern fogFlipAt', () => {
    const friendlyFog = mkCard('fog-card', 'oval', 'green', 1, { isFaceDown: true, fogFlipAt: 9000, fogBonus: 8 });
    expect(isCardHazard(friendlyFog)).toBe(false);
    expect(cleanseHazardCard(friendlyFog).isFaceDown).toBe(true);
    expect(cleanseHazardCard(friendlyFog).fogFlipAt).toBe(9000);

    let s = startEvoFight([]);
    s = withWeapons(
      s,
      relic(
        [
          { trigger: { on: 'set' }, effects: [{ do: 'cleanse' }] },
          { trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 4 }], callout: 'CleanseDefuse!' },
        ],
        undefined,
        'cleanse-probe'
      )
    );

    const board = cleanBoard();
    board[3] = mkCard('h-dud', 'diamond', 'green', 1, { isDud: true });
    board[4] = mkCard('h-bomb', 'diamond', 'green', 2, { hasBomb: true, bombTimer: 8 });
    board[5] = mkCard('h-lock', 'diamond', 'green', 3, { locked: true });
    board[6] = mkCard('h-frozen', 'squiggle', 'green', 1, { frozen: 2 });
    board[7] = mkCard('h-curse', 'squiggle', 'green', 2, { cursedUntil: 15000 });
    board[8] = mkCard('h-thorn-fuse', 'squiggle', 'green', 3, { thornAt: 12000, fuseAt: 14000 });
    board[9] = mkCard('h-snare', 'oval', 'green', 1, { snare: 'right' });
    board[10] = mkCard('h-enemy-fd', 'diamond', 'purple', 2, { isFaceDown: true });
    board[11] = friendlyFog;

    for (const idx of [3, 4, 5, 6, 7, 8, 9, 10]) {
      expect(isCardHazard(board[idx])).toBe(true);
    }

    s = { ...s, board, timeBombIds: ['h-bomb'] };
    const after = placeAndMatchSet(s, [board[0], board[1], board[2]], { slots: [0, 1, 2] });

    // Every enemy hazard on slots 3..10 is cleanly stripped
    expect(after.board[3].isDud).toBe(false);
    expect(after.board[4].hasBomb).toBe(false);
    expect(after.board[5].locked).toBe(false);
    expect(after.board[6].frozen).toBeUndefined();
    expect(after.board[7].cursedUntil).toBeUndefined();
    expect(after.board[8].thornAt).toBeUndefined();
    expect(after.board[8].fuseAt).toBeUndefined();
    expect(after.board[9].snare).toBeUndefined();
    expect(after.board[10].isFaceDown).toBe(false);
    expect(after.timeBombIds).toEqual([]);

    // Cleansed bomb + snare emitted `trapDefused` (2 defusals)
    expect(after.trapsDefused).toBe(2);
    expect(after.events.filter(e => e.type === 'rule' && e.text === 'CleanseDefuse!').length).toBe(2);

    // Friendly Fog Lantern card on slot 11 preserved UNTOUCHED!
    const keptFog = after.board[11];
    expect(keptFog.id).toBe('fog-card');
    expect(keptFog.isFaceDown).toBe(true);
    expect(keptFog.fogFlipAt).toBe(9000);
    expect(keptFog.fogBonus).toBe(8);

    // Advancing clock past fogFlipAt still awards its +8 Power!
    const afterTick = tick(after, 9500, 500);
    const flipped = afterTick.board.find(c => c.id === 'fog-card')!;
    expect(flipped.isFaceDown).toBe(false);
    expect(flipped.bonusPoints).toBeGreaterThanOrEqual(8);
  });
});

// ─── 5. Wave-1 Shield HUD ────────────────────────────────────────────────────

describe('5. Wave-1 Shield HUD (waveShieldLeft > 0)', () => {
  it('Orange Tabby starts Wave 1 with waveShieldLeft > 0 and AdventureRun passes hasShield=true + renders shield chip', () => {
    const level = getLevel('1-7');
    const tabbySave = testSave({ selectedFighter: 'Orange Tabby', charms: [], armory: [] });
    const tabbyRun = createRun(level, tabbySave, { seed: 5 });
    expect(tabbyRun.waveShieldLeft).toBe(1);
    expect(tabbyRun.stats.graces).toBe(0);
    expect(tabbyRun.freeMistakesLeft).toBe(0);
    expect(tabbyRun.passive.thickHideLeft).toBe(0);

    const view = render(
      React.createElement(
        SafeAreaProvider,
        { initialMetrics: INSETS },
        React.createElement(AdventureRun, {
          level,
          save: tabbySave,
          seed: 5,
          effects: false,
          onFinish: () => {},
          onQuit: () => {},
          onRestart: () => {},
          onCoachMarkSeen: () => {},
        })
      )
    );

    expect(view.getByTestId('adventure-run-fighter').props.hasShield).toBe(true);
    expect(view.getByTestId('run-passive-nine_lives')).toHaveTextContent(/shield/i);
    view.unmount();

    // Contrast: Sly Fox starts with 0 graces, 0 freeMistakes, 0 thickHide, 0 waveShield → hasShield=false
    const foxSave = testSave({ selectedFighter: 'Sly Fox', charms: [], armory: [] });
    const foxRun = createRun(level, foxSave, { seed: 5 });
    expect(foxRun.waveShieldLeft ?? 0).toBe(0);

    const foxView = render(
      React.createElement(
        SafeAreaProvider,
        { initialMetrics: INSETS },
        React.createElement(AdventureRun, {
          level,
          save: foxSave,
          seed: 5,
          effects: false,
          onFinish: () => {},
          onQuit: () => {},
          onRestart: () => {},
          onCoachMarkSeen: () => {},
        })
      )
    );
    expect(foxView.getByTestId('adventure-run-fighter').props.hasShield).toBe(false);
    foxView.unmount();
  });
});
