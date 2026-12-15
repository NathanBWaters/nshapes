import React from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Card } from '@/types';
import { getArmoryWeapon } from '@/adventure/data/armory';
import { evolutionsForWeapon } from '@/adventure/data/evolutions';
import { getLevel } from '@/adventure/data/levels';
import { PARRY_RULES, parryCounterMeta, resolveParrySpec } from '@/adventure/data/parry';
import { BASE_RULES, SURGE_RULES } from '@/adventure/data/rules';
import { buildDamageStory } from '@/adventure/engine/damageStory';
import { boardHasCounterSet, isInPerfectWindow, perfectWindowBounds, pickPerfectWindowRange, setMatchesCounter } from '@/adventure/engine/parry';
import { activeEnemyCounters, createRun, runReducer } from '@/adventure/engine/run';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import { hasAnySet, isRainbow } from '@/adventure/engine/sets';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { counterForWeapon, GearBelt } from '@/adventure/fx/GearBelt';
import MultiplierIgnition, { buildBalatroBreakdown, buildIgnitionPlan, computePrimedEquation, heatTierFor } from '@/adventure/fx/MultiplierIgnition';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import LevelPreview from '@/adventure/components/LevelPreview';
import type { LevelDef, ParryRequirement, ParrySpec, RunState } from '@/adventure/types';
import { eventsOf, findSet, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconText());
jest.mock('@/components/enemies', () => {
  const { Text: RNText } = require('react-native');
  return { EnemyAvatar: ({ enemy }: { enemy: { name: string } }) => <RNText>{enemy.name}</RNText> };
});
jest.mock('@/components/fighters', () => {
  const { Text: RNText } = require('react-native');
  return { FighterAvatar: ({ character }: { character: string }) => <RNText>{character}</RNText> };
});
jest.mock('@/components/weapons', () => {
  const { Text: RNText } = require('react-native');
  return { WeaponAvatar: ({ weapon }: { weapon: { name: string } }) => <RNText>{weapon.name}</RNText> };
});

const mkCard = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra: Partial<Card> = {}): Card => ({
  id, shape, color, number, shading: 'solid', selected: false, ...extra,
});
const A3: LevelDef['rules']['attributes'] = ['shape', 'color', 'number'];
const mkSpec = (over: Partial<ParrySpec> = {}): ParrySpec => ({
  attackName: 'Test Slash', icon: 'lorc/sword-clash', counter: { kind: 'any' },
  cooldownMs: 10000, windupMs: 12000, perfectWindowMs: 3500, penalty: 'heart', ...over,
});
const tickIntoPerfect = (s: RunState): RunState => {
  let next = tick(s, 7500, 500);
  for (let g = 0; next.parry?.phase === 'windup' && !isInPerfectWindow(next.parry) && g < 40; g++) next = tick(next, 250, 250);
  return next;
};

describe('Set-Parry counter matching', () => {
  const allRed = [mkCard('a', 'oval', 'red', 1), mkCard('b', 'diamond', 'red', 2), mkCard('c', 'squiggle', 'red', 3)];
  const allOvals = [mkCard('a', 'oval', 'red', 1), mkCard('b', 'oval', 'green', 1), mkCard('c', 'oval', 'purple', 1)];
  const rainbow = [mkCard('a', 'oval', 'red', 1), mkCard('b', 'diamond', 'green', 2), mkCard('c', 'squiggle', 'purple', 3)];
  const twoSame = [mkCard('a', 'oval', 'red', 1), mkCard('b', 'oval', 'red', 2), mkCard('c', 'oval', 'red', 3)];
  const twoDiff = [mkCard('a', 'oval', 'red', 1), mkCard('b', 'diamond', 'green', 1), mkCard('c', 'squiggle', 'purple', 1)];

  it('validates every counter requirement accurately', () => {
    const cases: [Card[], ParryRequirement, boolean][] = [
      [allRed, { kind: 'any' }, true], [allRed, { kind: 'color', color: 'red' }, true], [allRed, { kind: 'color', color: 'green' }, false],
      [allOvals, { kind: 'shape', shape: 'oval' }, true], [allOvals, { kind: 'shape', shape: 'diamond' }, false],
      [rainbow, { kind: 'all_different' }, true], [allRed, { kind: 'all_different' }, false],
      [twoSame, { kind: 'exact_same', count: 2 }, true], [twoDiff, { kind: 'exact_same', count: 2 }, false],
      [twoDiff, { kind: 'exact_diff', count: 2 }, true], [twoSame, { kind: 'exact_diff', count: 2 }, false],
      [allOvals, { kind: 'same_number' }, true], [allRed, { kind: 'diff_number' }, true],
    ];
    for (const [cards, req, ok] of cases) expect(setMatchesCounter(cards, A3, req)).toBe(ok);
  });

  it('respects Wild cards for color, shape, and number counters', () => {
    const withWild = [mkCard('a', 'oval', 'red', 2), mkCard('b', 'oval', 'red', 2), mkCard('c', 'diamond', 'green', 1, { isWild: true })];
    expect(setMatchesCounter(withWild, A3, { kind: 'color', color: 'red' })).toBe(true);
    expect(setMatchesCounter(withWild, A3, { kind: 'shape', shape: 'oval' })).toBe(true);
    expect(setMatchesCounter(withWild, A3, { kind: 'same_number' })).toBe(true);
  });

  it('every counter kind has crisp UI metadata without empty strings', () => {
    const reqs: ParryRequirement[] = [
      { kind: 'any' }, { kind: 'color', color: 'red' }, { kind: 'color', color: 'green' }, { kind: 'color', color: 'purple' },
      { kind: 'shape', shape: 'oval' }, { kind: 'shape', shape: 'diamond' }, { kind: 'shape', shape: 'squiggle' },
      { kind: 'all_different' }, { kind: 'exact_same', count: 2 }, { kind: 'exact_diff', count: 2 }, { kind: 'same_number' }, { kind: 'diff_number' },
    ];
    for (const r of reqs) {
      const m = parryCounterMeta(r);
      expect(m.shortLabel.length).toBeGreaterThan(2);
      expect(m.label.length).toBeGreaterThan(4);
      expect(m.explain.length).toBeGreaterThan(10);
    }
  });
});

describe('Set-Parry live combat loop (Timing, Perfect Counter Explosion, Unparried Strike)', () => {
  const makeParryLevel = (parry: ParrySpec, hp = 200_000): LevelDef => ({
    id: 'parry-test', biome: 'woods', name: 'Parry Dojo', introduces: 'timer',
    rules: { attributes: A3, boardSize: 12, timer: 90, hearts: 5 },
    foes: [{ name: 'Dojo Knight', icon: 'lorc/sword-clash', hp, parry }],
    challenge: { kind: 'noMistakes' }, coinMultiplier: 1, difficulty: 2,
    rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
  });
  const baseSave = () => ({ ...createMaxedSave(), charms: [], skillNodes: {}, upgrades: {} });

  it('concentrates Counter Explosion damage (+10/×1.35, +20/×1.65, +30/×2) and transitions directly windup -> calm with zero stagger', () => {
    expect(PARRY_RULES).toMatchObject({
      anyParryMult: 1.35, counterParryMult: 1.65, perfectParryMult: 2.0,
      anyParryFlat: 10, counterParryFlat: 20, perfectParryFlat: 30,
    });
    let s = createRun(makeParryLevel(mkSpec()), baseSave(), { seed: 77 });
    expect(s.parry?.phase).toBe('calm');
    s = tickIntoPerfect(s);
    const bounds = perfectWindowBounds(s.parry!);
    expect(bounds.endPct).toBeLessThan(0.95);
    expect(bounds.startPct).toBeGreaterThanOrEqual(0.14);
    expect(s.parry?.phase).toBe('windup');
    expect(isInPerfectWindow(s.parry)).toBe(true);
    expect(eventsOf(s, 'parry_warn')).toHaveLength(1);

    const set = findSet(s)!, coinsBefore = s.coins;
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(s.parriesLanded).toBe(1);
    expect(s.perfectParriesLanded).toBe(1);
    expect(s.parry).toMatchObject({ phase: 'calm', parries: 1, perfectParries: 1 });
    expect(s.coins).toBeGreaterThanOrEqual(coinsBefore + PARRY_RULES.perfectParryCoins);
    expect(eventsOf(s, 'perfect_parry')).toHaveLength(1);
    expect(s.lastSetIgnition?.parryKind).toBe('perfect');
    expect(s.lastSetIgnition?.math.multItems?.some(m => m.label === 'Perfect Parry' && m.amount === PARRY_RULES.perfectParryMult)).toBe(true);
    expect(s.lastSetIgnition?.math.flatItems?.some(f => f.label === 'Perfect Parry' && f.amount === PARRY_RULES.perfectParryFlat)).toBe(true);

    s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
    const nextSet = findSet(s)!;
    s = runReducer(s, { type: 'MATCH', cards: nextSet, rewards: plainRewards(nextSet) });
    expect(s.parry?.phase).toBe('calm');
    expect(s.lastSetIgnition?.math.multItems?.some(m => m.label.toLowerCase().includes('stagger'))).toBe(false);
  });

  it('2-9P Frost Gust requires exact_same(2) Counter-Parry and Perfect Parry never externally charges unrelated evolutions', () => {
    expect(resolveParrySpec(getLevel('2-9P'))).toMatchObject({ attackName: 'Frost Gust', counter: { kind: 'exact_same', count: 2 } });
    const bpEvo = 'blast-powder:napalm-payload';
    let s = tickIntoPerfect(createRun(
      makeParryLevel(mkSpec()),
      { ...baseSave(), armory: ['blast-powder'], charms: ['blast-powder'], unlockedWeaponEvolutions: [bpEvo], equippedEvolutions: { 'blast-powder': bpEvo } },
      { seed: 77, features: new Set(['hearts', 'gear', 'evolutions']) },
    ));
    expect(s.parry?.phase).toBe('windup');
    expect(isInPerfectWindow(s.parry)).toBe(true);

    const greenSet: [Card, Card, Card] = [
      mkCard('pp-g1', 'oval', 'green', 1, { background: 'white' }),
      mkCard('pp-g2', 'oval', 'green', 2, { background: 'white' }),
      mkCard('pp-g3', 'oval', 'green', 3, { background: 'white' }),
    ];
    s = runReducer({ ...s, board: [...greenSet, ...s.board.slice(3)] }, { type: 'MATCH', cards: greenSet, rewards: plainRewards(greenSet) });
    expect(s.perfectParriesLanded).toBe(1);
    expect(s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')).toMatchObject({ phase: 'charging', progress: 0 });
  });

  it('unparried telegraphed strike hits for 1 heart and resets to calm', () => {
    let s = createRun(makeParryLevel(mkSpec({ attackName: 'Heavy Slam', cooldownMs: 8000, windupMs: 10000 })), { ...baseSave(), selectedFighter: 'Corgi' }, { seed: 88, features: new Set(['hearts', 'gear', 'coins', 'hints']) });
    const heartsBefore = s.hearts!;
    expect(heartsBefore).toBeGreaterThan(0);
    s = tick(s, 16500, 500);
    expect(s.hearts).toBe(heartsBefore - 1);
    expect(s.parry?.phase).toBe('calm');
    expect(eventsOf(s, 'foe_strike')).toHaveLength(1);
  });

  it('fairness stall buys +3s when a specific counter is not currently on the board', () => {
    let s = tick(createRun(makeParryLevel(mkSpec({ attackName: 'Crimson Cleave', counter: { kind: 'color', color: 'red' }, cooldownMs: 8000 })), baseSave(), { seed: 99 }), 10000, 500);
    expect(s.parry?.phase).toBe('windup');
    s = { ...s, board: s.board.map((c, idx) => (idx < 3 ? mkCard(c.id, (['oval', 'diamond', 'squiggle'] as const)[idx], 'green', 1) : { ...c, color: 'green' as const })) };
    expect(boardHasCounterSet(s.board, s.attributes, { kind: 'color', color: 'red' })).toBe(false);
    const beforeLeft = s.parry!.msLeft, set = s.board.slice(0, 3);
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(s.parry!.msLeft).toBeGreaterThan(beforeLeft);
    expect(s.parry!.stallsUsed).toBe(1);
  });

  it('places the Perfect Parry sweet-spot closer to the middle (~38%–72%) and varies it across consecutive attacks', () => {
    const centers = new Set<number>();
    for (let attackIdx = 0; attackIdx < 6; attackIdx++) {
      const range = pickPerfectWindowRange(12000, 3500, 4242, attackIdx);
      const center = (range.startPct + range.endPct) / 2;
      expect(center).toBeGreaterThanOrEqual(0.37);
      expect(center).toBeLessThanOrEqual(0.73);
      expect(range.endPct).toBeLessThan(0.95);
      centers.add(Math.round(center * 100));
    }
    expect(centers.size).toBeGreaterThanOrEqual(4);

    let s = createRun(makeParryLevel(mkSpec({ attackName: 'Mid Swing', cooldownMs: 8000, perfectWindowMs: 3000 })), baseSave(), { seed: 123 });
    while (s.parry?.phase !== 'windup') s = tick(s, 250, 250);
    const bounds = perfectWindowBounds(s.parry!);
    expect(bounds.startPct).toBeGreaterThanOrEqual(0.18);
    expect(bounds.endPct).toBeLessThan(0.95);
    expect(isInPerfectWindow(s.parry)).toBe(false);

    const earlySet = findSet(s)!;
    const afterEarly = runReducer(s, { type: 'MATCH', cards: earlySet, rewards: plainRewards(earlySet) });
    expect(afterEarly.parriesLanded).toBe(1);
    expect(afterEarly.perfectParriesLanded).toBe(0);
  });

  it('suppresses counters made impossible by Clarity Lens or trait banishment, and cancels active wind-ups cleanly', () => {
    const feat = new Set<'hearts' | 'gear' | 'coins' | 'hints'>(['hearts', 'gear', 'coins', 'hints']);
    // 1. Clarity Lens simplifies color -> red while enemy wants ALL PINK (purple): must NOT trigger!
    const pinkLevel = makeParryLevel(mkSpec({ attackName: 'Nebula Lash', counter: { kind: 'color', color: 'purple' }, cooldownMs: 6000, windupMs: 10000 }));
    let s = createRun(pinkLevel, baseSave(), { seed: 404, features: feat });
    const heartsInit = s.hearts!;
    s = {
      ...s,
      simplified: { attribute: 'color', value: 'red', remainingMs: 12000 },
      board: s.board.map(c => ({ ...c, color: 'red' as const, isWild: false })),
    };
    s = tick(s, 10000, 500);
    expect(s.parry?.phase).toBe('calm');
    expect(s.hearts).toBe(heartsInit);
    expect(s.fightMetrics.parriesSkipped).toBe(0);

    // Once Clarity Lens expires, ALL PINK triggers cleanly!
    s = tick(s, 3000, 500);
    expect(s.simplified).toBeNull();
    expect(s.parry?.phase).toBe('windup');
    expect(s.parry?.spec.counter).toEqual({ kind: 'color', color: 'purple' });

    // 2. If Clarity Lens activates mid-windup of ALL DIFFERENT, windup immediately stands down to calm with zero penalty
    const diffLevel = makeParryLevel(mkSpec({ attackName: 'Arcane Flare', counter: { kind: 'all_different' }, cooldownMs: 6000, windupMs: 10000 }));
    let s2 = tick(createRun(diffLevel, baseSave(), { seed: 505, features: feat }), 6000, 500);
    expect(s2.parry?.phase).toBe('windup');
    const heartsBefore = s2.hearts!;
    s2 = {
      ...s2,
      simplified: { attribute: 'color', value: 'red', remainingMs: 10000 },
      board: s2.board.map(c => ({ ...c, color: 'red' as const, isWild: false })),
    };
    s2 = tick(s2, 500, 500);
    expect(s2.parry?.phase).toBe('calm');
    expect(s2.hearts).toBe(heartsBefore);
    expect(s2.fightMetrics.parriesSkipped).toBe(0);

    // 3. Trait banishment (Bramble Patch: banishColors: ['purple']) suppresses ALL PINK counters
    const banished = withWeapons(
      createRun(pinkLevel, baseSave(), { seed: 606, features: feat }),
      relic([], { refillBias: { banishColors: ['purple'] } }),
    );
    const banishedHearts = banished.hearts!;
    const afterBanishedTick = tick(banished, 14000, 500);
    expect(afterBanishedTick.parry?.phase).toBe('calm');
    expect(afterBanishedTick.hearts).toBe(banishedHearts);

    // 4. Alternating boss whose primary counter lacks 'number' falls back to its possible alternate counter
    const altLevel: LevelDef = {
      ...makeParryLevel(mkSpec({
        attackName: 'Chrono-Paradox',
        counter: { kind: 'same_number' },
        alternateCounter: { kind: 'exact_diff', count: 2 },
        cooldownMs: 6000,
        windupMs: 10000,
      })),
      rules: { attributes: ['shape', 'color', 'shading'], boardSize: 12, timer: 90, hearts: 5 },
    };
    const sAlt = tick(createRun(altLevel, baseSave(), { seed: 707, features: feat }), 7000, 500);
    expect(sAlt.parry?.phase).toBe('windup');
    expect(sAlt.parry?.spec.counter).toEqual({ kind: 'exact_diff', count: 2 });
  });

  it('subtly replaces cards after a non-counter match to complete ALL PINK using existing Pinks on board', () => {
    const pinkSpec = mkSpec({ attackName: 'Shadow Swoop', counter: { kind: 'color', color: 'purple' }, cooldownMs: 6000, windupMs: 14000 });
    const pinkLevel = makeParryLevel(pinkSpec);
    let sawSubtleSinglePinkPlacement = false;

    for (let seed = 1; seed <= 12; seed++) {
      let s = tick(createRun(pinkLevel, baseSave(), { seed }), 6000, 500);
      expect(s.parry?.phase).toBe('windup');

      // Build Nathan's exact scenario: 3 Pink cards on board that CANNOT form an All-Pink Set,
      // plus 3 non-Pink cards at slots 0..2 that form a valid match, and non-Pink fillers elsewhere.
      const board: Card[] = s.board.map((c, idx) => {
        if (idx === 0) return mkCard(c.id, 'oval', 'green', 1);
        if (idx === 1) return mkCard(c.id, 'diamond', 'green', 2);
        if (idx === 2) return mkCard(c.id, 'squiggle', 'green', 3);
        if (idx === 3) return mkCard(c.id, 'oval', 'purple', 1);
        if (idx === 4) return mkCard(c.id, 'diamond', 'purple', 1);
        if (idx === 5) return mkCard(c.id, 'oval', 'purple', 2);
        return mkCard(c.id, (['oval', 'diamond', 'squiggle'] as const)[idx % 3], idx % 2 === 0 ? 'red' : 'green', ((idx % 3) + 1) as 1 | 2 | 3);
      });
      s = { ...s, board };
      expect(boardHasCounterSet(s.board, s.attributes, { kind: 'color', color: 'purple' })).toBe(false);

      const nonCounter = s.board.slice(0, 3);
      s = runReducer(s, { type: 'MATCH', cards: nonCounter, rewards: plainRewards(nonCounter) });
      s = runReducer(s, { type: 'REPLACE', ids: nonCounter.map(c => c.id) });

      expect(hasAnySet(s.board, s.attributes)).toBe(true);
      expect(boardHasCounterSet(s.board, s.attributes, { kind: 'color', color: 'purple' })).toBe(true);

      // Check subtlety: newly replaced slots 0..2 shouldn't all be forced Pink when 3 staying Pinks already exist
      const newPinksInMatchedSlots = s.board.slice(0, 3).filter(c => c.color === 'purple').length;
      if (newPinksInMatchedSlots <= 2) sawSubtleSinglePinkPlacement = true;
    }
    expect(sawSubtleSinglePinkPlacement).toBe(true);
  });

  it('ignores cards still in d.replacing when guaranteeing a Counter-Set and gently seeds Sticky partial refills without deadlocking', () => {
    const pinkSpec = mkSpec({ attackName: 'Shadow Swoop', counter: { kind: 'color', color: 'purple' }, cooldownMs: 6000, windupMs: 14000 });
    const pinkLevel = makeParryLevel(pinkSpec);

    // 1. Collateral cards still in `d.replacing` must NOT fool refill into skipping counter creation
    let s = tick(createRun(pinkLevel, baseSave(), { seed: 901 }), 6000, 500);
    const board: Card[] = s.board.map((c, idx) => {
      if (idx === 0) return mkCard(c.id, 'oval', 'green', 1);
      if (idx === 1) return mkCard(c.id, 'diamond', 'green', 2);
      if (idx === 2) return mkCard(c.id, 'squiggle', 'green', 3);
      // Slots 3..5 form a Pink set, EXCEPT slot 5 is already leaving in `d.replacing`!
      if (idx === 3) return mkCard(c.id, 'oval', 'purple', 1);
      if (idx === 4) return mkCard(c.id, 'diamond', 'purple', 2);
      if (idx === 5) return mkCard(c.id, 'squiggle', 'purple', 3);
      return mkCard(c.id, 'oval', 'red', ((idx % 3) + 1) as 1 | 2 | 3);
    });
    const leavingPinkId = board[5].id;
    s = { ...s, board, replacing: [leavingPinkId] };
    const matched = s.board.slice(0, 3);
    s = runReducer(s, { type: 'MATCH', cards: matched, rewards: plainRewards(matched) });
    s = runReducer(s, { type: 'REPLACE', ids: matched.map(c => c.id) });
    const liveAfterFirstReplace = s.board.filter(c => !s.replacing.includes(c.id));
    expect(boardHasCounterSet(liveAfterFirstReplace, s.attributes, { kind: 'color', color: 'purple' })).toBe(true);

    // 2. Partial Sticky refill (only 1 slot actually replaced) with 0 staying Pinks gently seeds a Pink card & keeps >= 1 Set
    let sSticky = tick(createRun(pinkLevel, baseSave(), { seed: 902 }), 6000, 500);
    const stickyBoard: Card[] = sSticky.board.map((c, idx) => {
      if (idx === 0) return mkCard(c.id, 'oval', 'green', 1, { health: 2 });
      if (idx === 1) return mkCard(c.id, 'diamond', 'green', 2, { health: 2 });
      if (idx === 2) return mkCard(c.id, 'squiggle', 'green', 3);
      return mkCard(c.id, (['oval', 'diamond', 'squiggle'] as const)[idx % 3], idx % 2 === 0 ? 'red' : 'green', ((idx % 3) + 1) as 1 | 2 | 3);
    });
    sSticky = { ...sSticky, board: stickyBoard };
    const stickyMatched = sSticky.board.slice(0, 3);
    sSticky = runReducer(sSticky, { type: 'MATCH', cards: stickyMatched, rewards: plainRewards(stickyMatched) });
    sSticky = runReducer(sSticky, { type: 'REPLACE', ids: stickyMatched.map(c => c.id) });
    expect(hasAnySet(sSticky.board, sSticky.attributes)).toBe(true);
    expect(sSticky.board[2].color).toBe('purple');

    // 3. Banishment-respecting counter refill: orange banished during exact_diff(2) never spawns orange
    const diff2Level = makeParryLevel(mkSpec({ attackName: 'Void Rift', counter: { kind: 'exact_diff', count: 2 }, cooldownMs: 6000, windupMs: 14000 }));
    let sBan = withWeapons(
      createRun(diff2Level, baseSave(), { seed: 903 }),
      relic([], { refillBias: { banishColors: ['red'] } }),
    );
    sBan = tick(sBan, 6000, 500);
    expect(sBan.parry?.phase).toBe('windup');
    const banBoard: Card[] = sBan.board.map((c, idx) => {
      if (idx === 0) return mkCard(c.id, 'oval', 'green', 1);
      if (idx === 1) return mkCard(c.id, 'oval', 'green', 2);
      if (idx === 2) return mkCard(c.id, 'oval', 'green', 3);
      return mkCard(c.id, 'oval', 'green', 1, { isDud: true });
    });
    sBan = { ...sBan, board: banBoard };
    expect(boardHasCounterSet(sBan.board, sBan.attributes, { kind: 'exact_diff', count: 2 })).toBe(false);
    const banMatched = sBan.board.slice(0, 3);
    sBan = runReducer(sBan, { type: 'MATCH', cards: banMatched, rewards: plainRewards(banMatched) });
    sBan = runReducer(sBan, { type: 'REPLACE', ids: banMatched.map(c => c.id) });
    expect(boardHasCounterSet(sBan.board, sBan.attributes, { kind: 'exact_diff', count: 2 })).toBe(true);
    expect(sBan.board.slice(0, 3).some(c => c.color === 'red')).toBe(false);
  });
});

describe('Live Multiplier Ignition & Pre-Battle Parry UI', () => {
  it('buildIgnitionPlan builds exact sequential steps with Holo & Active Evolution and zero legacy Power step', () => {
    const plan = buildIgnitionPlan({
      id: 42,
      math: {
        cards: 10, baseCards: 6, cardBonus: 4, surgeMultiplier: 1.8, collateral: {}, flatBonus: 20, multiplier: 5.04,
        multItems: [
          { label: 'Holo (×1.2)', amount: 1.2 }, { label: 'Active Evolution', amount: 1.4 },
          { label: 'Shading Surge', amount: 1.8 }, { label: 'Perfect Parry', amount: 2.0 },
        ],
        holoMultiplier: 1.2, activeEvoMultiplier: 1.4, rainbow: false, extra: 18, hit: 210, diffTraits: 3, sinceLastMs: 2500, combo: 3,
      },
      parryKind: 'perfect', lethal: true, isBossOrElite: true, foeName: 'Ancient Dragon',
    });
    expect(plan).toMatchObject({ show: true, heatTier: 3, total: 210 });
    for (const label of ['HOLO', 'EVOLVED', 'SURGE', 'PERFECT COUNTER']) expect(plan.steps.some(st => st.label === label)).toBe(true);
    expect(plan.steps.some(st => st.label === 'POWER')).toBe(false);
    expect([12, 35, 120, 250].map(heatTierFor)).toEqual([0, 1, 2, 3]);
  });

  it('shows the enemy Counter requirement UP FRONT in Adventure LevelPreview', () => {
    const bossLevel = getLevel('1-10');
    expect(resolveParrySpec(bossLevel, bossLevel.foes[0])?.counter).toEqual({ kind: 'any' });
    const counterLevel = getLevel('2-6');
    expect(resolveParrySpec(counterLevel, counterLevel.foes[0])?.counter).toEqual({ kind: 'exact_same', count: 2 });

    const { getByTestId, getByText } = render(
      <LevelPreview level={counterLevel} save={createMaxedSave()} onClose={() => {}} onPlay={() => {}} onSelectFighter={() => {}} onSelectCharm={() => {}} onShowMechanic={() => {}} />,
    );
    fireEvent.press(getByTestId('preview-tab-enemy'));
    expect(getByTestId('preview-parry')).toBeTruthy();
    expect(getByText(/COUNTER: 2 TRAITS SAME/)).toBeTruthy();
  });

  it('ParryPreviewCard renders cleanly for default timing parry', () => {
    const { getByText } = render(<ParryPreviewCard spec={mkSpec({ attackName: 'Acorn Toss', cooldownMs: 13000, windupMs: 16000, penalty: 'glancing' })} />);
    expect(getByText(/COUNTER: ANY MATCH/)).toBeTruthy();
  });

  it('buildBalatroBreakdown itemizes Cards, Synergy, Holo, Active Evolution, and follow-ups without Power', () => {
    const bd = buildBalatroBreakdown({
      id: 7,
      math: {
        cards: 10, baseCards: 6, cardBonus: 4, cardBonusNote: '1 Holo card (+4)', collateral: { explosion: 4 }, flatBonus: 15,
        flatItems: [{ label: 'Heavy Hitter', amount: 3, note: 'Workshop upgrade' }, { label: 'Synergy', amount: 4, note: 'Burn synergy' }, { label: 'Active Evolution', amount: 8, note: '+8 per active Evolution' }],
        multiplier: 1.44,
        multItems: [{ label: 'Holo', amount: 1.2, note: '1 Holo card' }, { label: 'Active Evolution', amount: 1.2, note: '+0.2× additive' }],
        holoMultiplier: 1.2, activeEvoMultiplier: 1.2, rainbow: false, extra: 0, hit: 42, diffTraits: 2, sinceLastMs: 1200, combo: 2,
      },
      followUps: [{ label: 'Ignition Burst', amount: 18, sourceRef: 'weapon:blast-powder' }],
      turnDamage: 60, lethal: false, isBossOrElite: false, foeName: 'Masked Bandit',
    });
    expect(bd).toMatchObject({ finalBase: 29, finalMult: 1.44, finalBonus: 18, finalTotal: 60, heatTier: 2 });
    for (const part of ['Cards 6 (+4)', '+4 Synergy', '×1.2 Holo', '×1.2 Evolved']) expect(bd.receiptLine).toContain(part);
    expect(bd.receiptLine).not.toContain('Power');
  });

  it('computePrimedEquation and finalizeTurnIgnition expose live primed math, Holo/Active Evo previews, and GearBelt badges', () => {
    const save = { ...createMaxedSave(), charms: ['blast-powder', 'rally-horn', 'snowball', 'magnet', 'field-stone', 'rainbow-charm'] };
    const run = createRun(getLevel('2-4'), save, { seed: 42 });
    const primed = computePrimedEquation(run);
    expect(primed.base).toBeGreaterThanOrEqual(3 * BASE_RULES.cardBasePoints + run.bonusDamagePerMatch);
    expect(primed.mult).toBeGreaterThanOrEqual(1);
    expect(primed.summaryLine).toContain('Heavy Hitter');
    expect(primed.items.some(i => i.label === 'Power')).toBe(false);

    const evoDef = evolutionsForWeapon('blast-powder')[0];
    const boosted = computePrimedEquation({
      ...run,
      board: run.board.map((c, idx) => (idx === 0 ? { ...c, holo: true, selected: true } : { ...c, selected: false })),
      weaponEvolutions: [{ weaponId: 'blast-powder', evoId: evoDef.id, phase: 'active', progress: 3, target: 3, almostReady: false, activeRemainingMs: 12_000, durationMs: 18_000, cooldownRemainingMs: 0, triggersCount: 1 }],
    });
    expect(boosted.items).toContainEqual(expect.objectContaining({ label: 'Holo card', value: '+4', kind: 'base' }));
    expect(boosted.items).toContainEqual(expect.objectContaining({ label: 'Holo', value: '×1.2', kind: 'mult' }));
    expect('setFlatDamage' in EVOLUTION_CHASSIS).toBe(false);
    expect('setAdditiveMult' in EVOLUTION_CHASSIS).toBe(false);
    expect(boosted.items.some(i => i.label === evoDef.name)).toBe(false);
    expect(boosted.items.some(i => i.value === '+0')).toBe(false);

    const set = findSet(run)!;
    const after = runReducer(run, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(after.lastSetIgnition?.turnDamage).toBe(after.totalDamage);
    expect(after.lastSetIgnition?.beltBadges).toBeDefined();
  });

  it('never duplicates Trait Surge (+1D ×4 via 4D Surge) in unified add-then-multiply math (plan, breakdown, and primed equation)', () => {
    const unifiedIgnition = {
      id: 99,
      math: {
        cards: 6, cardCount: 3, baseCards: 6, surgeMultiplier: SURGE_RULES.multiplier, collateral: {}, flatBonus: 13,
        flatItems: [{ label: 'Piñata', amount: 6, note: 'piñata broken in this Set', sourceRef: 'weapon:pinata' }, { label: 'Purity chain', amount: 3, note: '3-Set Purity streak' }, { label: 'Traps cleared', amount: 4, note: 'cleared hazard cards in this Set' }],
        multiplier: 102.4,
        multItems: [{ label: '4D Surge', amount: 64, note: 'Trait Surge +1 dimension (×4/dim)', sourceRef: 'bonus:dimension' }, { label: 'Rainbow Strike', amount: 1.6, note: 'all traits different' }],
        rainbow: true, extra: 0, hit: 1946, diffTraits: 4, sinceLastMs: 1800, combo: 2,
      },
      turnDamage: 1946, lethal: false, isBossOrElite: false, foeName: 'Shadow Beast',
    };
    const plan = buildIgnitionPlan(unifiedIgnition);
    expect(plan.steps.filter(st => st.label === '4D SURGE')).toHaveLength(1);
    expect(plan.steps[0].value).toBe('19');
    expect(plan.total).toBe(1946);

    const bd = buildBalatroBreakdown(unifiedIgnition);
    expect(bd).toMatchObject({ finalBase: 19, finalMult: 102.4, finalTotal: 1946 });
    for (const part of ['+6 Piñata', '×64 4D Surge', '×1.6 Rainbow']) expect(bd.receiptLine).toContain(part);

    const surgeLevel: LevelDef = {
      id: 'surge-primed-test', biome: 'canyon', name: 'Surge Test', introduces: 'shading_surge',
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 120, hearts: 5, shadingSurge: true },
      foes: [{ name: 'Dummy', icon: 'lorc/uncertainty', hp: 500_000 }],
      challenge: { kind: 'noMistakes' }, coinMultiplier: 1, difficulty: 3,
      rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
    };
    const run = tick(createRun(surgeLevel, { ...createNewSave(), selectedFighter: 'Corgi', charms: [], upgrades: { heavy_hitter: 2 } }, { seed: 12, features: new Set(['hearts', 'gear']) }), SURGE_RULES.calmMs, 500);
    expect(run.surge?.active).toBe(true);
    const primed = computePrimedEquation(run);
    const expectedBase = 3 * BASE_RULES.cardBasePoints + run.bonusDamagePerMatch;
    expect(primed).toMatchObject({ base: expectedBase, mult: 64, total: Math.round(expectedBase * 64) });
    expect(primed.items.filter(it => it.sourceRef === 'bonus:dimension' && it.kind === 'mult')).toHaveLength(1);
    expect(primed.items.find(it => it.sourceRef === 'bonus:dimension')?.label).toBe('4 Traits Surge');
  });

  it('surfaces active enemy weapon counters cleanly on affected GearBelt charms only', () => {
    const [flint, blast, ray, magnet] = ['flint-spark', 'blast-powder', 'prismatic-ray', 'magnet'].map(id => getArmoryWeapon(id)!);
    const crabLevel: LevelDef = {
      id: 'crab-test', biome: 'canyon', name: 'Wet Crab Test', introduces: 'timer',
      rules: { attributes: A3, boardSize: 12, timer: 90, hearts: 5 }, foes: [{ enemy: 'Wet Crab', hp: 200 }],
      challenge: { kind: 'noMistakes' }, coinMultiplier: 1, difficulty: 2,
      rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
    };
    const save = { ...createNewSave(), armory: [flint.id, blast.id, ray.id, magnet.id], charms: [flint.id, blast.id, magnet.id] };
    const counters = activeEnemyCounters(createRun(crabLevel, save, { seed: 5, features: new Set(['hearts', 'gear']) }));
    expect(counters.some(c => c.type === 'fire')).toBe(true);
    expect(counterForWeapon(flint, counters)?.type).toBe('fire');
    expect(counterForWeapon(blast, counters)).toBeUndefined();
    expect(counterForWeapon(magnet, counters)).toBeUndefined();

    const BeltHarness: React.FC = () => {
      const anchors = useAnchors();
      return <AnchorsProvider value={anchors}><GearBelt weapons={[flint, blast, magnet]} counters={counters} width={360} onInspect={() => {}} /></AnchorsProvider>;
    };
    const view = render(<BeltHarness />);
    expect(view.getByTestId('belt-counter-flint-spark')).toBeTruthy();
    expect(view.getByText(`−${counters.find(c => c.type === 'fire')!.reduction}%`)).toBeTruthy();
    expect(view.queryByTestId('belt-counter-blast-powder')).toBeNull();
    expect(view.queryByTestId('belt-counter-magnet')).toBeNull();

    const polarCounters = activeEnemyCounters(createRun({ ...crabLevel, id: 'polar-test', foes: [{ enemy: 'Polar Guardian', hp: 200 }] }, { ...save, charms: [ray.id, magnet.id] }, { seed: 6, features: new Set(['hearts', 'gear']) }));
    expect(counterForWeapon(ray, polarCounters)).toMatchObject({ type: 'laser', reduction: 40 });
    expect(counterForWeapon(magnet, polarCounters)).toBeUndefined();
  });

  it('folds Rally Horn, War Drum, and Rainbow Charm cleanly into unified BASE × MULT without Power and previews primed Rally Horn in NEXT', () => {
    const dummyLevel = testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }], rules: { timer: 120, boardSize: 12 } });
    let run = startFight({ level: dummyLevel, save: { selectedFighter: 'Axolotl', armory: ['rally-horn', 'rainbow-charm', 'war-drum'], charms: ['rally-horn', 'rainbow-charm', 'war-drum'] }, features: ['hearts', 'gear'] });
    const primedOpen = computePrimedEquation(run);
    expect(primedOpen.items.find(i => i.label === 'Rally Horn' && i.kind === 'base')).toBeDefined();
    expect(primedOpen.base).toBeGreaterThan(3 * BASE_RULES.cardBasePoints);

    run = playSet(run, findSet(run, cards => isRainbow(cards, run.attributes))!);
    const bd1 = buildBalatroBreakdown(run.lastSetIgnition!);
    expect(bd1.finalBase).toBeGreaterThan(3 * BASE_RULES.cardBasePoints);
    expect(bd1.finalMult).toBeGreaterThan(1);
    expect(bd1.finalBonus).toBe(0);
    expect(bd1.finalTotal).toBe(Math.round(bd1.finalBase * bd1.finalMult));
    expect(run.totalDamage).toBe(bd1.finalTotal);
    expect(run.lastSetIgnition?.followUps).toBeUndefined();
    expect(run.lastSetIgnition?.beltBadges?.['rally-horn']?.kind).toBe('flat');
    expect(bd1.receiptLine).toContain('Rally Horn');
    expect(bd1.receiptLine).toContain('Rainbow');

    const story = buildDamageStory(run);
    expect(story.totalDamage).toBe(bd1.finalTotal);
    expect(story.sources.some(s => s.weaponId === 'rally-horn' && s.totalDamage > 0)).toBe(true);

    expect(computePrimedEquation(run).items.some(i => i.label === 'Rally Horn')).toBe(false);
    run = playSet(playSet(run));
    expect(computePrimedEquation(run).items.some(i => i.label === 'Rally Horn' && i.kind === 'base')).toBe(true);

    let rhythmRun = startFight({ level: dummyLevel, save: { selectedFighter: 'Axolotl', armory: ['clarity-lens', 'war-drum'], charms: ['clarity-lens', 'war-drum'] }, features: ['hearts', 'gear'] });
    rhythmRun = playSet(playSet(rhythmRun));
    expect(computePrimedEquation(rhythmRun).items.some(i => i.label === 'War Drum')).toBe(true);
    rhythmRun = playSet(rhythmRun);
    const bd3 = buildBalatroBreakdown(rhythmRun.lastSetIgnition!);
    expect(bd3.finalBonus).toBe(0);
    expect(bd3.receiptLine).toContain('War Drum');
    expect(bd3.finalTotal).toBe(Math.round(bd3.finalBase * bd3.finalMult));

    rhythmRun = playSet(rhythmRun);
    expect(computePrimedEquation(rhythmRun).items.some(i => i.label === 'Clarity Lens' && i.kind === 'base')).toBe(false);
    rhythmRun = playSet(rhythmRun);
    const bd5 = buildBalatroBreakdown(rhythmRun.lastSetIgnition!);
    expect(bd5.finalBonus).toBe(0);
    expect(bd5.finalTotal).toBe(Math.round(bd5.finalBase * bd5.finalMult));
    expect(rhythmRun.simplified).not.toBeNull();
  });

  it('keeps nested autoSet (Free Set) separate from primary BASE and never double-counts Hot Streak or Grudge in followUps', () => {
    const dummyLevel = testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }], rules: { timer: 120, boardSize: 12 } });
    const s = playSet(withWeapons(startFight({ level: dummyLevel, save: { selectedFighter: 'Axolotl' }, features: ['hearts', 'gear'] }), relic([
      { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }, { do: 'damage', amount: 5 }], callout: 'Rally!' },
      { trigger: { on: 'everyNthSet', n: 2 }, effects: [{ do: 'damage', amount: 11 }], callout: 'ManualSecond!' },
      { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 7 }], callout: 'Second!' },
    ])));
    const bd = buildBalatroBreakdown(s.lastSetIgnition!), plain3 = 3 * BASE_RULES.cardBasePoints, dimMult = 16;
    expect(bd).toMatchObject({ finalBase: plain3 + 5, finalMult: dimMult, finalBonus: (plain3 + 7) * dimMult, finalTotal: (plain3 * 2 + 12) * dimMult });
    expect(s.totalDamage).toBe((plain3 * 2 + 12) * dimMult);

    let fox = startFight({ level: dummyLevel, save: { selectedFighter: 'Sly Fox' }, features: ['hearts', 'gear'] });
    fox = playSet({ ...fox, passive: { ...fox.passive, hotStreak: true } });
    const foxBd = buildBalatroBreakdown(fox.lastSetIgnition!);
    expect(foxBd.finalBonus).toBe(0);
    expect(fox.lastSetIgnition?.followUps).toBeUndefined();
    expect(foxBd.finalTotal).toBe(Math.round(foxBd.finalBase * foxBd.finalMult));

    // Panda Last Stand: primed equation lights up ×2 strictly at 1 heart, and match receipt matches exact 2× total
    const pandaSafe = startFight({ level: dummyLevel, save: { selectedFighter: 'Panda' }, features: ['hearts', 'gear'] });
    const primedSafe = computePrimedEquation({ ...pandaSafe, hearts: 3, maxHearts: 3 });
    expect(primedSafe.items.some(i => i.sourceRef === 'passive:last_stand')).toBe(false);
    const pandaOne = { ...pandaSafe, hearts: 1, maxHearts: 3 };
    const primedOne = computePrimedEquation(pandaOne);
    expect(primedOne.items.some(i => i.sourceRef === 'passive:last_stand' && i.value === '×2')).toBe(true);
    expect(primedOne.mult).toBeCloseTo(primedSafe.mult * 2, 4);
    const afterPandaOne = playSet(pandaOne);
    const pandaBd = buildBalatroBreakdown(afterPandaOne.lastSetIgnition!);
    expect(pandaBd.finalTotal).toBe(Math.round(pandaBd.finalBase * pandaBd.finalMult));
    expect(pandaBd.steps.some(st => st.sourceRef === 'passive:last_stand')).toBe(true);
  });

  it('[FX-24] ParryIntentBar renders a 60fps GPU scaleX fill with zero layout width percentage', () => {
    const view = render(<ParryIntentBar active effects parry={{ phase: 'windup', msLeft: 4000, durationMs: 12000, warned: false, stallsUsed: 0, parries: 0, perfectParries: 0, spec: mkSpec({ attackName: 'Test Cleave', cooldownMs: 12000 }) }} />);
    const flat = StyleSheet.flatten(view.getByTestId('parry-bar-fill').props.style);
    expect(flat.width).toBeUndefined();
    expect(flat).toMatchObject({ left: 0, right: 0, transformOrigin: 'left center' });
  });

  it('ParryIntentBar pulses border rim in Perfect zone, anchors STALL +3s without text reflow, and triggers shatter explosion on Counter', () => {
    jest.useFakeTimers();
    try {
      const spec = mkSpec({ attackName: 'Test Cleave', counter: { kind: 'color', color: 'red' }, cooldownMs: 12000 });
      const view = render(<ParryIntentBar active effects counterAvailable={false} parry={{ phase: 'windup', msLeft: 5000, durationMs: 12000, warned: true, stallsUsed: 0, parries: 0, perfectParries: 0, spec, perfectStartPct: 0.4, perfectEndPct: 0.7 }} />);
      expect(view.getByTestId('parry-bar-pulse-ring')).toBeTruthy();
      expect(view.getByTestId('parry-bar-phase-flash')).toBeTruthy();
      expect(StyleSheet.flatten(view.getByTestId('parry-stall-badge').props.style).position).toBe('absolute');

      view.rerender(<ParryIntentBar active effects counterAvailable parry={{ phase: 'calm', msLeft: 12000, durationMs: 12000, warned: false, stallsUsed: 0, parries: 1, perfectParries: 1, spec }} />);
      expect(view.getByTestId('parry-shatter-cracks')).toBeTruthy();
      expect(view.getByTestId('parry-shatter-shards')).toBeTruthy();
      expect(view.queryByTestId('parry-stall-badge')).toBeNull();

      act(() => { jest.advanceTimersByTime(400); });
      expect(view.queryByTestId('parry-shatter-cracks')).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it('[FX-23] MultiplierIgnition holds LIVE tally until lead Beat.onLand (landSeq) instead of spoiling at 70ms', () => {
    jest.useFakeTimers();
    try {
      const ignition = {
        id: 101,
        math: { cards: 3, baseCards: 3, collateral: {}, flatBonus: 0, multiplier: 1, multItems: [], rainbow: false, extra: 0, hit: 3, diffTraits: 2, sinceLastMs: 1500, combo: 1 },
        turnDamage: 3, lethal: false, isBossOrElite: false, foeName: 'Dozy Bunny',
      };
      const view = render(<MultiplierIgnition ignition={ignition} enabled landSeq={0} impactMs={240} />);
      act(() => { jest.advanceTimersByTime(120); });
      expect(view.getByText('HIT')).toBeTruthy();
      expect(view.queryByText('LAST HIT')).toBeNull();

      view.rerender(<MultiplierIgnition ignition={ignition} enabled landSeq={1} impactMs={240} />);
      expect(view.getByText('LAST HIT')).toBeTruthy();
      expect(view.getByTestId('multiplier-ignition-total').props.children).toBe('3');
    } finally {
      jest.useRealTimers();
    }
  });
});
