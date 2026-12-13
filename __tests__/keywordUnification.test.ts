import React from 'react';
import { StyleSheet } from 'react-native';
import { render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Card, { CardBoardProvider } from '@/components/Card';
import AdventureRun from '@/adventure/components/AdventureRun';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { getLevel } from '@/adventure/data/levels';
import {
  cleanseHazardCard, isCardCrackedSticky, isCardHazard, isCardMarked,
  isCardSticky, isCardStickyOrCracked, isCardWanted, primaryMarkFlavor, type BountyState,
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
  ALL_FEATURES, eventsOf, findSet, playSet, relic, startFight, testLevel, testSave, withWeapons,
} from './testUtils/adventureFight';

jest.mock('@react-native-async-storage/async-storage', () => require('./testUtils/mockPresets').mockAsyncStorage());
jest.mock('@/audio', () => require('./testUtils/mockPresets').mockAudioProxy());
jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name, size }: { name: string; size?: number }) =>
    ReactActual.createElement(View, { testID: `mock-icon-${name}`, accessibilityLabel: `icon-${name}`, iconSize: size });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});
jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView(true));
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('sized'));
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('sized'));
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 0, left: 0, right: 0, bottom: 0 } };
const mkCard = (id: string, shape: Shape = 'oval', color: Color = 'red', number: 1 | 2 | 3 = 1, extra: Partial<CardType> = {}): CardType => ({
  id, shape, color, number, shading: 'solid', background: 'white', selected: false, ...extra,
});
const triple = (prefix: string, shape: Shape, color: Color): [CardType, CardType, CardType] => [
  mkCard(`${prefix}0`, shape, color, 1), mkCard(`${prefix}1`, shape, color, 2), mkCard(`${prefix}2`, shape, color, 3),
];
const cleanBoard = (): CardType[] => [
  ...triple('sA', 'oval', 'purple'), ...triple('sB', 'diamond', 'green'), ...triple('sC', 'squiggle', 'green'),
  mkCard('f0', 'oval', 'green', 1), mkCard('f1', 'diamond', 'purple', 2), mkCard('f2', 'squiggle', 'purple', 3),
];

const startEvoFight = (
  charms: string[], equippedEvolutions: Record<string, string> = {},
  opts?: { fighter?: 'Orange Tabby' | 'Sly Fox' | 'Panda' | 'Emperor Penguin' | 'Corgi' | 'Axolotl'; rules?: Partial<LevelRules>; foes?: FoeDef[]; features?: FeatureFlag[]; seed?: number },
): RunState =>
  startFight({
    seed: opts?.seed ?? 42,
    save: {
      selectedFighter: opts?.fighter ?? 'Axolotl', armory: charms, charms,
      stars: { '1-10': 3, '2-10': 3, '3-10': 3 },
      unlockedWeaponEvolutions: Object.values(equippedEvolutions), equippedEvolutions,
    },
    level: testLevel({
      foes: opts?.foes ?? [{ name: 'Unification Dummy', hp: 5000 }],
      rules: { attributes: ['shape', 'color', 'number'], timer: 300, boardSize: 12, hearts: 5, startingHints: 3, ...opts?.rules },
    }),
    features: opts?.features ?? ALL_FEATURES,
  });

const placeAndMatchSet = (
  s: RunState, cards: [CardType, CardType, CardType], opts?: { slots?: [number, number, number]; resolveWeapons?: boolean },
): RunState => {
  const slots = opts?.slots ?? [0, 1, 2];
  const board = [...s.board];
  for (let i = 0; i < 3; i++) board[slots[i]] = cards[i];
  const next = runReducer({ ...s, board }, { type: 'MATCH', cards, rewards: cards.map(baseCardReward), resolveWeapons: opts?.resolveWeapons });
  return runReducer(next, { type: 'REPLACE', ids: cards.map(c => c.id) });
};
const triggerEvo = (s: RunState, weaponId: string) => runReducer(s, { type: 'DEV_TRIGGER_EVO', weaponId });
const matchTop3 = (s: RunState) => placeAndMatchSet(s, [s.board[0], s.board[1], s.board[2]], { slots: [0, 1, 2] });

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
  { label: 'Wanted (Bounty Poster)', patch: { color: 'red' }, bounty: { attribute: 'color', value: 'red', left: 4 }, weaponId: 'bounty-poster', expectedFlavor: 'wanted' },
  { label: 'Greedy Chest', patch: { chest: 12 }, weaponId: 'greedy-chest', expectedFlavor: 'chest' },
  { label: 'Hot Potato', patch: { hot: true }, weaponId: 'hot-potato', expectedFlavor: 'hot' },
  { label: 'Lifted Cursed Idol', patch: { doubler: true }, weaponId: 'cursed-idol', expectedFlavor: 'doubler' },
];

describe('1. Unified Marks across all 7 Mark flavors', () => {
  it('predicates, primaryMarkFlavor, and cardHasEvoTag("marked") recognize all 7 Mark flavors uniformly', () => {
    const plain = mkCard('plain', 'oval', 'purple', 1);
    const bounty: BountyState = { attribute: 'color', value: 'red', left: 4 };
    expect(isCardMarked(plain, bounty)).toBe(false);
    expect(primaryMarkFlavor(plain, bounty)).toBeNull();
    expect(cardHasEvoTag(plain, 0, 'marked', new Set(), undefined, bounty)).toBe(false);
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
      const charms = ['blast-powder', 'fortunes-blessing', 'magnet'];
      if (mc.weaponId && !charms.includes(mc.weaponId)) charms.push(mc.weaponId);
      let s: RunState = startEvoFight(charms, {
        'blast-powder': 'blast-powder:cluster-charge',
        'fortunes-blessing': 'fortunes-blessing:gilded-oracle',
        magnet: 'magnet:shrapnel-magnet',
      });
      s = triggerEvo(triggerEvo(s, 'blast-powder'), 'fortunes-blessing');

      const baseBoard: CardType[] = cleanBoard().map(c => ({
        ...c, marked: false, magnet: false, bounty: undefined, chest: undefined, hot: false, doubler: false, health: undefined, bonusMoney: 0,
      }));
      const matchedTriple: [CardType, CardType, CardType] = mc.bounty
        ? [mkCard('t0', 'oval', 'red', 1, mc.patch), mkCard('t1', 'oval', 'green', 2), mkCard('t2', 'oval', 'purple', 3)]
        : [mkCard('t0', 'oval', 'purple', 1, mc.patch), mkCard('t1', 'oval', 'purple', 2), mkCard('t2', 'oval', 'purple', 3)];
      baseBoard.splice(0, 3, ...matchedTriple);
      s = { ...s, board: baseBoard, gear: { ...s.gear, bounty: mc.bounty ?? null }, synergy: { ...s.synergy, marks: 0 }, events: [] };
      const coinsBefore = s.coins;
      const repelBefore = s.weaponEvolutions.find(t => t.weaponId === 'magnet')!.progress;

      const after = placeAndMatchSet(s, matchedTriple, { slots: [0, 1, 2] });
      expect(after.events.some(e => e.text === 'Marked Column!')).toBe(true);
      expect(after.fightMetrics.blasts).toBeGreaterThanOrEqual(1);
      expect(after.weaponEvolutions.find(t => t.weaponId === 'magnet')!.progress).toBe(repelBefore);
      expect(after.coins - coinsBefore).toBeGreaterThanOrEqual(5);
      const marksPlacedByRules = eventsOf(after, 'marked').reduce((sum, e) => sum + (e.amount ?? 0), 0);
      expect(after.synergy.marks - marksPlacedByRules).toBe(1);

      let sRepel: RunState = triggerEvo(s, 'magnet');
      sRepel = { ...sRepel, board: baseBoard.map((c, idx) => (idx === 4 ? { ...c, magnet: true } : c)), gear: { ...sRepel.gear, bounty: mc.bounty ?? null } };
      expect(placeAndMatchSet(sRepel, matchedTriple, { slots: [0, 1, 2] }).events.some(e => e.text === 'Repel Beam!')).toBe(false);
      const afterUnmarkedRepel = placeAndMatchSet(placeAndMatchSet(sRepel, triple('u', 'oval', 'purple'), { slots: [0, 1, 2] }), triple('v', 'oval', 'purple'), { slots: [0, 1, 2] });
      expect(afterUnmarkedRepel.events.some(e => e.text === 'Repel Beam!')).toBe(true);
    },
  );

  it('blastShieldSpec (marked_and_holo) shields all 7 Mark flavors from blasts and adds +1 permanent slotBonus', () => {
    for (const mc of ALL_SEVEN_MARK_CASES) {
      let s: RunState = withWeapons(
        startEvoFight([], {}),
        relic([], { blastShieldSpec: { protect: 'marked_and_holo', slotBonus: 1 } }, 'marked-blast-shield'),
        relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'matched_column' } }] }], undefined, 'col-blast'),
      );
      const board = cleanBoard();
      const shieldedCard = mkCard(`shield-${mc.label}`, 'diamond', mc.patch.color ?? 'green', 1, mc.patch);
      board[3] = shieldedCard;
      const after = matchTop3({ ...s, board, gear: { ...s.gear, bounty: mc.bounty ?? null } });
      expect(after.board[3].id).toBe(shieldedCard.id);
      expect(after.slotBonus?.[3] ?? 0).toBeGreaterThanOrEqual(1);
    }
  });

  it('Resonance Wave prioritizes all 7 Mark flavors in Echo targeting over unmarked Sets', () => {
    for (const mc of ALL_SEVEN_MARK_CASES) {
      let s: RunState = withWeapons(triggerEvo(startEvoFight(['echo-stone'], { 'echo-stone': 'echo-stone:resonance-wave' }), 'echo-stone'),
        relic([{ trigger: { on: 'set' }, effects: [{ do: 'autoSet' }] }], undefined, 'force-echo'));
      const board = cleanBoard();
      if (mc.bounty) {
        board[6] = mkCard('res-mark', 'squiggle', 'red', 1, mc.patch);
        board[7] = mkCard('res-c1', 'squiggle', 'green', 2);
        board[8] = mkCard('res-c2', 'squiggle', 'purple', 3);
      } else {
        board[6] = mkCard('res-mark', 'squiggle', 'green', 1, mc.patch);
      }
      board[9] = mkCard('x0', 'oval', 'purple', 1, { isDud: true });
      board[10] = mkCard('x1', 'oval', 'purple', 2, { isDud: true });
      board[11] = mkCard('x2', 'oval', 'purple', 3, { isDud: true });

      const after = matchTop3({ ...s, stats: { ...s.stats, echoChance: 0 }, board, gear: { ...s.gear, bounty: mc.bounty ?? null } });
      expect(after.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
      expect(eventsOf(after, 'echo')[0]?.slots).toEqual(expect.arrayContaining([6, 7, 8]));
    }
  });

  it('purgeMarks deals damage across all 7 Mark flavors and clears marked & magnet cleanly', () => {
    const s = withWeapons(startEvoFight([]), relic([{ trigger: { on: 'set' }, effects: [{ do: 'purgeMarks', damageEach: 10 }] }], undefined, 'purge-relic'));
    const bounty: BountyState = { attribute: 'color', value: 'red', left: 4 };
    const board = cleanBoard();
    board[3] = mkCard('p-mark', 'diamond', 'green', 1, { marked: true });
    board[4] = mkCard('p-mag', 'diamond', 'green', 2, { magnet: true });
    board[5] = mkCard('p-pin', 'diamond', 'green', 3, { bounty: 15, health: 2 });
    board[6] = mkCard('p-want', 'squiggle', 'red', 1);
    board[7] = mkCard('p-chest', 'squiggle', 'green', 2, { chest: 10 });
    board[8] = mkCard('p-hot', 'squiggle', 'green', 3, { hot: true });
    board[9] = mkCard('p-dbl', 'oval', 'green', 1, { doubler: true });

    const after = matchTop3({ ...s, board, gear: { ...s.gear, bounty } });
    const purgeHit = after.events.find(e => e.type === 'hit' && e.text === 'Purge Marks!');
    expect(purgeHit).toBeDefined();
    expect(purgeHit!.slots).toHaveLength(7);
    expect(purgeHit!.amount).toBe(95 * 16);
    expect(after.board[3].marked).toBe(false);
    expect(after.board[4].magnet).toBe(false);
    expect(after.board[5].bounty).toBeUndefined();
    expect(after.board[7].chest).toBeUndefined();
    expect(after.board[8].hot).toBe(false);
    expect(after.board[9].doubler).toBe(false);
    expect(after.gear.bounty).not.toEqual(bounty);
  });
});

describe('2. Unified Echo Sets (live/headless parity, triggers, attribution & anti-loop)', () => {
  it('Live-UI MATCH (with rewards + skipEchoRoll) and Headless MATCH produce identical full-trigger-parity Echoes', () => {
    const setup = (): RunState => {
      const s = withWeapons(triggerEvo(startEvoFight(['echo-stone'], { 'echo-stone': 'echo-stone:echo-bomb-chorus' }, { seed: 77 }), 'echo-stone'), relic([
        { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 7 }], callout: 'OnSet!' },
        { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 11 }], callout: 'OnEchoSet!' },
        { trigger: { on: 'weapon', kind: 'echo' }, effects: [{ do: 'damage', amount: 13 }], callout: 'OnEchoWeapon!' },
      ], undefined, 'echo-probe'));
      return { ...s, board: cleanBoard(), baseChances: { ...s.baseChances, echoChance: 100 }, stats: { ...s.stats, echoChance: 100 } };
    };
    const baseA = setup(), baseB = setup();
    const setA = baseA.board.slice(0, 3), setB = baseB.board.slice(0, 3);
    const uiResolved = resolveMatch({
      board: baseA.board, selected: setA, playerStats: { ...baseA.stats, echoChance: 0 },
      weapons: baseA.weapons, activeAttributes: baseA.attributes, connections: baseA.connections,
      rng: () => 0.5, procAccum: baseA.procAccum ?? {}, skipEchoRoll: true,
    });
    expect(uiResolved.weaponEffects.autoMatchedSets).toHaveLength(0);
    let live = runReducer(baseA, { type: 'MATCH', cards: uiResolved.cards, rewards: uiResolved.rewards, effects: uiResolved.weaponEffects });
    live = runReducer(live, { type: 'REPLACE', ids: uiResolved.cards.map(c => c.id) });
    let headless = runReducer(baseB, { type: 'MATCH', cards: setB });
    headless = runReducer(headless, { type: 'REPLACE', ids: setB.map(c => c.id) });

    expect(live.fightMetrics.echoes).toBe(1);
    expect(headless.fightMetrics.echoes).toBe(1);
    expect(live.synergy.echoes).toBe(headless.synergy.echoes);
    expect(live.matches).toBe(headless.matches);
    expect(live.foeHp).toBe(headless.foeHp);
    expect(live.totalDamage).toBe(headless.totalDamage);
    expect(live.board.map(c => `${c.color}:${c.shape}:${c.number}`)).toEqual(headless.board.map(c => `${c.color}:${c.shape}:${c.number}`));
    expect(live.events.filter(e => e.text === 'OnSet!').length).toBeGreaterThanOrEqual(2);
    expect(live.events.some(e => e.text === 'OnEchoSet!')).toBe(true);
    expect(live.events.some(e => e.text === 'OnEchoWeapon!')).toBe(true);
    const echoSlots = eventsOf(live, 'echo')[0]!.slots!;
    expect(echoSlots.every(slot => live.board[slot].color === 'red')).toBe(true);
    expect(echoSlots.every(slot => headless.board[slot].color === 'red')).toBe(true);
  });

  it('Axolotl Big Scoop, Temporal Rift, Chain Reaction & Echo Stone ALL trigger full Echo parity + Cascade Core + Echo Banking', () => {
    const probeRelic = () => relic([
      { trigger: { on: 'set' }, effects: [{ do: 'damage', amount: 5 }], callout: 'ProbeSet!' },
      { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 7 }], callout: 'ProbeEchoSet!' },
      { trigger: { on: 'weapon', kind: 'echo' }, effects: [{ do: 'damage', amount: 9 }], callout: 'ProbeEchoWeapon!' },
    ], undefined, 'echo-parity-probe');

    let sScoop: RunState = triggerEvo(startEvoFight(['echo-stone', 'cascade-core'], { 'echo-stone': 'echo-stone:echo-bomb-chorus' }, { fighter: 'Axolotl', seed: 11 }), 'echo-stone');
    sScoop = withWeapons({
      ...sScoop, board: cleanBoard(),
      baseChances: { ...sScoop.baseChances, echoChance: 0 }, stats: { ...sScoop.stats, echoChance: 0 },
      passive: { ...sScoop.passive, scoopIn: 1 },
      weapons: sScoop.weapons.map(w => w.id === 'cascade-core' ? { ...w, bridgeEffect: { trigger: 'onEcho' as const, effect: 'fireCard' as const, chance: 100, amount: 1 } } : w),
    }, probeRelic());
    const afterScoop = matchTop3(sScoop);
    expect(afterScoop.fightMetrics.echoes).toBe(1);
    expect(afterScoop.synergy.echoes).toBe(1);
    expect(afterScoop.events.some(e => e.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterScoop.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(true);
    expect(eventsOf(afterScoop, 'fire').length).toBeGreaterThanOrEqual(1);
    expect(eventsOf(afterScoop, 'echo')[0]!.slots!.every(slot => afterScoop.board[slot].color === 'red')).toBe(true);
    expect(afterScoop.log.flatMap(e => e.lines).find(l => l.text === 'Echo Match')?.sourceRef).toBe('passive:big_scoop');

    let sBank: RunState = withWeapons(startEvoFight([], {}, { fighter: 'Axolotl', seed: 12 }), relic([], { suppressEchoBankCount: 1 }, 'bank-relic'), probeRelic());
    const afterBank = matchTop3({ ...sBank, board: cleanBoard(), passive: { ...sBank.passive, scoopIn: 1 } });
    expect(afterBank.bankedEchoes).toBe(1);
    expect(afterBank.fightMetrics.echoes).toBe(0);
    expect(afterBank.events.some(e => e.text === 'ProbeEchoWeapon!')).toBe(false);

    let sChain: RunState = withWeapons(startEvoFight(['echo-stone', 'chain-reaction'], {}, { fighter: 'Sly Fox', seed: 15 }), probeRelic());
    sChain = {
      ...sChain, board: cleanBoard(),
      baseChances: { ...sChain.baseChances, echoChance: 100, chainReactionChance: 100 },
      stats: { ...sChain.stats, echoChance: 100, chainReactionChance: 100 },
    };
    const afterChain = runReducer(sChain, { type: 'MATCH', cards: sChain.board.slice(0, 3) });
    expect(afterChain.fightMetrics.echoes).toBe(2);
    expect(afterChain.fightMetrics.doubleEchoes).toBe(1);
    expect(afterChain.events.filter(e => e.type === 'rule' && e.text === 'ProbeEchoWeapon!').length).toBe(2);
    expect(afterChain.log.flatMap(e => e.lines).filter(l => l.text === 'Echo Match').map(l => l.sourceRef)).toEqual(
      expect.arrayContaining(['weapon:echo-stone', 'weapon:chain-reaction']),
    );
    const chainStory = buildDamageStory(afterChain);
    expect(chainStory.sources.some(src => src.id === 'passive:big_scoop')).toBe(false);
    expect(chainStory.sources.some(src => src.id === 'weapon:echo-stone' || src.id === 'weapon:chain-reaction')).toBe(true);

    let sRift: RunState = withWeapons(startEvoFight(['time-drop', 'temporal-rift'], {}, { fighter: 'Sly Fox', seed: 16 }), probeRelic());
    let afterRift: RunState = {
      ...sRift, board: cleanBoard(),
      baseChances: { ...sRift.baseChances, echoChance: 0, timeGainChance: 100 },
      stats: { ...sRift.stats, echoChance: 0, timeGainChance: 100 },
      weapons: sRift.weapons.map(w => w.id === 'temporal-rift' ? { ...w, bridgeEffect: { trigger: 'onTimeGain' as const, effect: 'triggerEcho' as const, chance: 100 } } : w),
    };
    for (let t = 0; t < 10 && afterRift.fightMetrics.echoes === 0; t++) {
      const set = findSet(afterRift)!;
      afterRift = runReducer(runReducer(afterRift, { type: 'MATCH', cards: set }), { type: 'REPLACE', ids: set.map(c => c.id) });
    }
    expect(afterRift.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    expect(afterRift.log.flatMap(e => e.lines).some(l => l.text === 'ProbeEchoSet!')).toBe(true);
    expect(afterRift.log.flatMap(e => e.lines).some(l => l.text === 'ProbeEchoWeapon!')).toBe(true);
    expect(afterRift.log.flatMap(e => e.lines).find(l => l.text === 'Echo Match')?.sourceRef).toBe('weapon:temporal-rift');
    expect(buildDamageStory(afterRift).sources.some(src => src.id === 'passive:big_scoop')).toBe(false);
  });

  it('Feedback Loop increments feedbackEchoes by exactly +1 per Echo (NOT +2)', () => {
    let s: RunState = triggerEvo(startEvoFight(['echo-stone', 'chain-reaction'], { 'chain-reaction': 'chain-reaction:feedback-loop' }, { fighter: 'Sly Fox', seed: 21 }), 'chain-reaction');
    s = { ...s, board: cleanBoard(), baseChances: { ...s.baseChances, echoChance: 100, chainReactionChance: 0 }, stats: { ...s.stats, echoChance: 100, chainReactionChance: 0 } };
    const after1 = matchTop3(s);
    expect(after1.fightMetrics.echoes).toBe(1);
    expect(after1.evoCounters?.feedbackEchoes).toBe(1);
    const after2 = playSet(after1, findSet(after1)!);
    expect(after2.fightMetrics.echoes).toBe(2);
    expect(after2.evoCounters?.feedbackEchoes).toBe(2);
  });

  it('infinite-loop safety: worst-case Axolotl + Echo Stone + Chain Reaction + Cascade Core + Temporal Rift + Bounty Poster terminates within MAX_ECHOES_PER_ACTION', () => {
    const wids = ['echo-stone', 'chain-reaction', 'cascade-core', 'temporal-rift', 'bounty-poster'];
    let s: RunState = startEvoFight(wids, {
      'echo-stone': 'echo-stone:resonance-wave', 'chain-reaction': 'chain-reaction:feedback-loop',
      'cascade-core': 'cascade-core:solar-flare-loop', 'temporal-rift': 'temporal-rift:deja-vu', 'bounty-poster': 'bounty-poster:dead-or-alive',
    }, { fighter: 'Axolotl', foes: [{ name: 'Mega Boss', hp: 50_000_000 }], seed: 99 });
    for (const wid of wids) s = triggerEvo(s, wid);
    s = {
      ...s, coins: 200, passive: { ...s.passive, scoopIn: 1 },
      baseChances: { ...s.baseChances, echoChance: 100, chainReactionChance: 100, timeGainChance: 100 },
      stats: { ...s.stats, echoChance: 100, chainReactionChance: 100, timeGainChance: 100 },
      weapons: s.weapons.map(w =>
        w.id === 'temporal-rift' ? { ...w, bridgeEffect: { trigger: 'onTimeGain' as const, effect: 'triggerEcho' as const, chance: 100 } }
          : w.id === 'cascade-core' ? { ...w, bridgeEffect: { trigger: 'onEcho' as const, effect: 'fireCard' as const, chance: 100, amount: 1 } } : w
      ),
    };
    for (let turn = 0; turn < 4; turn++) {
      const echoesBefore = s.fightMetrics.echoes;
      const set = findSet(s)!;
      expect(set).toBeDefined();
      s = runReducer(runReducer(s, { type: 'MATCH', cards: set }), { type: 'REPLACE', ids: set.map(c => c.id) });
      const echoesThisTurn = s.fightMetrics.echoes - echoesBefore;
      expect(echoesThisTurn).toBeGreaterThanOrEqual(1);
      expect(echoesThisTurn).toBeLessThanOrEqual(MAX_ECHOES_PER_ACTION);
      expect(s.board.some(c => c.onFire)).toBe(false);
      expect(hasAnySet(s.board, s.attributes)).toBe(true);
    }
  });
});

describe('3. Unified Sticky (wasSticky, stripSticky, Tar Pit, Piñata, burn/wipe & Card UI)', () => {
  it('stripSticky clears health/tar/stay/wasSticky completely so stripped cards never fire phantom stickyBroken', () => {
    const s = withWeapons(startEvoFight([]), relic([{ trigger: { on: 'set' }, effects: [{ do: 'stripSticky', target: 'all' }] }], undefined, 'strip-relic'));
    const board = cleanBoard();
    board[3] = mkCard('st-hp', 'diamond', 'green', 1, { health: 2 });
    board[4] = mkCard('st-tar', 'diamond', 'green', 2, { health: 2, tar: 1 });
    board[5] = mkCard('st-hp3', 'diamond', 'green', 3, { health: 3 });
    board[6] = mkCard('st-cracked', 'squiggle', 'green', 1, { wasSticky: true, tar: 2 });

    const afterStrip = matchTop3({ ...s, board });
    for (const idx of [3, 4, 5, 6]) {
      const c = afterStrip.board[idx];
      expect(c.health).toBeUndefined();
      expect(c.tar).toBeUndefined();
      expect(c.wasSticky).toBe(false);
      expect(isCardSticky(c)).toBe(false);
      expect(isCardCrackedSticky(c)).toBe(false);
      expect(isCardStickyOrCracked(c)).toBe(false);
    }
    const strippedSet = [afterStrip.board[3], afterStrip.board[4], afterStrip.board[5]] as [CardType, CardType, CardType];
    const afterMatchStripped = placeAndMatchSet({ ...afterStrip, weapons: [] }, strippedSet, { slots: [3, 4, 5] });
    expect(afterMatchStripped.fightMetrics.stickyBroken).toBe(0);
    expect(afterMatchStripped.board[3].id).not.toBe('st-hp');
    expect(afterMatchStripped.board[4].id).not.toBe('st-tar');
    expect(afterMatchStripped.board[5].id).not.toBe('st-stay');
  });

  it('Tar Pit stamps health: 2 so blasts/lasers chip Tar Pit cards instead of 1-shotting them', () => {
    const tarPit = getArmoryWeapon('tar-pit')!;
    let s: RunState = startEvoFight(['tar-pit']);
    expect(s.weapons.some(w => w.id === tarPit.id)).toBe(true);
    const tarCards = s.board.filter(c => c.tar === 1);
    expect(tarCards.length).toBe(3);
    expect(tarCards.every(c => (c.health ?? 1) >= 2 && isCardSticky(c))).toBe(true);

    s = withWeapons(s, relic([{ trigger: { on: 'set' }, effects: [{ do: 'explode', area: { shape: 'matched_column' } }] }], undefined, 'tar-blast'));
    const board = cleanBoard();
    board[3] = mkCard('tar-card', 'diamond', 'green', 1, { health: 2, tar: 1 });
    board[4] = mkCard('tar-card-2', 'diamond', 'green', 2, { health: 2, tar: 1 });
    board[5] = mkCard('tar-card-3', 'diamond', 'green', 3, { health: 2, tar: 1 });

    const afterChip = matchTop3({ ...s, board, gear: { ...s.gear, tarRow: 1 } });
    const chipped = afterChip.board[3];
    expect(chipped.id).toBe('tar-card');
    expect(chipped.health).toBeUndefined();
    expect(chipped.wasSticky).toBe(true);
    expect(chipped.tar).toBe(2);
    expect(isCardCrackedSticky(chipped)).toBe(true);
    expect(afterChip.fightMetrics.stickyBroken).toBe(0);

    const afterBreak = placeAndMatchSet(afterChip, triple('b2-', 'oval', 'purple'), { slots: [0, 1, 2] });
    expect(afterBreak.board[3].id).not.toBe('tar-card');
    expect(afterBreak.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(1);
  });

  it('Piñata is BOTH isCardMarked and isCardSticky, and burnPendingCards + wipeBoard fire stickyBroken on cracked Sticky cards', () => {
    const pinata = mkCard('pin-1', 'oval', 'red', 1, { health: 2, bounty: 20 });
    expect(isCardMarked(pinata)).toBe(true);
    expect(isCardSticky(pinata)).toBe(true);

    for (const [id, effect, slot, bounty] of [
      ['ignite-all', { do: 'ignite' as const, count: 9 }, 3, 18],
      ['wipe-all', { do: 'wipeBoard' as const }, 4, 22],
    ] as const) {
      const s = withWeapons(startEvoFight([]), relic([{ trigger: { on: 'set' }, effects: [effect] }], undefined, id));
      const board = cleanBoard();
      board[slot] = mkCard(`cracked-${id}`, 'diamond', 'green', slot === 3 ? 1 : 2, { wasSticky: true, health: undefined, bounty });
      const after = matchTop3({ ...s, board });
      expect(after.fightMetrics.stickyBroken).toBeGreaterThanOrEqual(1);
      expect(after.fightMetrics.pinatasBroken).toBeGreaterThanOrEqual(1);
      expect(after.synergy.sticky).toBeGreaterThanOrEqual(1);
    }
  });

  it('Card.tsx renders unified crimson card-marked-badge + amber card-sticky-badge for Piñata and crimson card-marked-badge for Wanted', () => {
    const renderCard = (card: CardType, bounty?: BountyState) => {
      const el = React.createElement(Card, { card, onClick: () => {} });
      return bounty ? render(React.createElement(CardBoardProvider, { overlay: { bounty }, clockMs: 0 }, el)) : render(el);
    };
    const pinataView = renderCard(mkCard('ui-pinata', 'oval', 'red', 2, { health: 2, bounty: 18 }));
    expect(pinataView.queryByTestId('card-health-badge')).toBeNull();
    const markBadge = pinataView.getByTestId('card-marked-badge');
    const stickyBadge = pinataView.getByTestId('card-sticky-badge');
    expect(markBadge).toHaveTextContent('+18');
    expect(stickyBadge).toHaveTextContent('×2');
    expect(StyleSheet.flatten(markBadge.props.style).backgroundColor).toBe('#C93B36');
    expect(StyleSheet.flatten(stickyBadge.props.style).backgroundColor).toBe('#FEF3C7');
    expect(pinataView.getByTestId('mock-icon-delapouite/pinata')).toBeTruthy();
    expect(pinataView.getByTestId('mock-icon-delapouite/sticky-boot')).toBeTruthy();
    pinataView.unmount();

    const bounty: BountyState = { attribute: 'color', value: 'red', left: 3 };
    const wantedView = renderCard(mkCard('ui-wanted', 'diamond', 'red', 3), bounty);
    expect(StyleSheet.flatten(wantedView.getByTestId('card-marked-badge').props.style).backgroundColor).toBe('#C93B36');
    expect(wantedView.getByTestId('mock-icon-delapouite/wanted-reward')).toBeTruthy();
    wantedView.unmount();

    const tarView = renderCard(mkCard('ui-tar', 'squiggle', 'green', 1, { health: 2, tar: 1 }));
    expect(tarView.getByTestId('card-sticky-badge')).toHaveTextContent('×2');
    tarView.unmount();

    const stackedView = renderCard(mkCard('ui-stacked-mark', 'oval', 'purple', 2, { marked: true, marks: 3 }));
    expect(stackedView.getByTestId('card-marked-badge')).toHaveTextContent('×3');
    stackedView.unmount();

    const stackedWantedView = renderCard(mkCard('ui-stacked-wanted', 'diamond', 'red', 1, { marked: true, marks: 5 }), bounty);
    expect(stackedWantedView.getByTestId('card-marked-badge')).toHaveTextContent('×5');
    stackedWantedView.unmount();
  });
});

describe('4. Unified Hazards & Cleanse', () => {
  it('cleanseHazardCard preserves Fog Lantern fogFlipAt, while cleanseBoard executes a clean full Board Wipe with bomb/snare defusals', () => {
    const friendlyFog = mkCard('fog-card', 'oval', 'green', 1, { isFaceDown: true, fogFlipAt: 9000, fogBonus: 8 });
    expect(isCardHazard(friendlyFog)).toBe(false);
    expect(cleanseHazardCard(friendlyFog).isFaceDown).toBe(true);
    expect(cleanseHazardCard(friendlyFog).fogFlipAt).toBe(9000);

    const s = withWeapons(startEvoFight([]), relic([
      { trigger: { on: 'set' }, effects: [{ do: 'cleanse' }] },
      { trigger: { on: 'trapDefused' }, effects: [{ do: 'damage', amount: 4 }], callout: 'CleanseDefuse!' },
    ], undefined, 'cleanse-probe'));
    const board = cleanBoard();
    const hazards: [number, CardType][] = [
      [3, mkCard('h-dud', 'diamond', 'green', 1, { isDud: true })],
      [4, mkCard('h-bomb', 'diamond', 'green', 2, { hasBomb: true, bombTimer: 8 })],
      [5, mkCard('h-lock', 'diamond', 'green', 3, { locked: true })],
      [6, mkCard('h-frozen', 'squiggle', 'green', 1, { frozen: 2 })],
      [7, mkCard('h-curse', 'squiggle', 'green', 2, { cursedUntil: 15000 })],
      [8, mkCard('h-thorn-fuse', 'squiggle', 'green', 3, { thornAt: 12000, fuseAt: 14000 })],
      [9, mkCard('h-snare', 'oval', 'green', 1, { snare: 'right' })],
      [10, mkCard('h-enemy-fd', 'diamond', 'purple', 2, { isFaceDown: true })],
    ];
    for (const [idx, card] of hazards) { board[idx] = card; expect(isCardHazard(card)).toBe(true); }
    board[11] = friendlyFog;

    const after = matchTop3({ ...s, board, timeBombIds: ['h-bomb'] });
    expect(after.fightMetrics.boardWipes).toBe(1);
    expect(after.synergy.board_wipe).toBeGreaterThanOrEqual(1);
    expect(after.board.every(c => !isCardHazard(c))).toBe(true);
    expect(after.timeBombIds).toEqual([]);
    expect(after.trapsDefused).toBe(2);
    expect(after.events.filter(e => e.type === 'rule' && e.text === 'CleanseDefuse!').length).toBe(2);
  });
});

describe('5. Wave-1 Shield HUD (waveShields > 0)', () => {
  it('Orange Tabby starts Wave 1 with waveShields > 0 and AdventureRun passes hasShield=true + renders shield chip', () => {
    const level = getLevel('1-7');
    const renderRun = (save: ReturnType<typeof testSave>) => render(
      React.createElement(SafeAreaProvider, { initialMetrics: INSETS }, React.createElement(AdventureRun, {
        level, save, seed: 5, effects: false,
        onFinish: () => {}, onQuit: () => {}, onRestart: () => {}, onCoachMarkSeen: () => {},
      })),
    );
    const tabbySave = testSave({ selectedFighter: 'Orange Tabby', charms: [], armory: [] });
    const tabbyRun = createRun(level, tabbySave, { seed: 5 });
    expect(tabbyRun.waveShields).toBe(1);
    expect(tabbyRun.shields).toBe(0);
    const view = renderRun(tabbySave);
    expect(view.getByTestId('adventure-run-fighter').props.hasShield).toBe(true);
    expect(view.getByTestId('run-passive-nine_lives')).toHaveTextContent(/shield/i);
    view.unmount();

    const foxSave = testSave({ selectedFighter: 'Sly Fox', charms: [], armory: [] });
    expect(createRun(level, foxSave, { seed: 5 }).waveShields).toBe(0);
    const foxView = renderRun(foxSave);
    expect(foxView.getByTestId('adventure-run-fighter').props.hasShield).toBe(false);
    foxView.unmount();
  });
});
