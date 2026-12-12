/**
 * Comprehensive verification for Pillar 1 (Set-Parrying: default timing + specific
 * counters + Perfect Parry Stagger + Pre-Battle UI) and Pillar 2 (Live Multiplier
 * Ignition math & heat tiers + Lethal Kill-Cam snapshot).
 */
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
import {
  boardHasCounterSet,
  isInPerfectWindow,
  perfectWindowBounds,
  pickPerfectWindowRange,
  setMatchesCounter,
} from '@/adventure/engine/parry';
import { activeEnemyCounters, createRun, runReducer } from '@/adventure/engine/run';
import { EVOLUTION_CHASSIS } from '@/adventure/engine/sources';
import { isRainbow } from '@/adventure/engine/sets';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { AnchorsProvider, useAnchors } from '@/adventure/fx/anchors';
import { counterForWeapon, GearBelt } from '@/adventure/fx/GearBelt';
import MultiplierIgnition, { buildBalatroBreakdown, buildIgnitionPlan, computePrimedEquation, heatTierFor } from '@/adventure/fx/MultiplierIgnition';
import ParryIntentBar from '@/adventure/components/ParryIntentBar';
import ParryPreviewCard from '@/adventure/components/ParryPreviewCard';
import LevelPreview from '@/adventure/components/LevelPreview';
import type { LevelDef, ParryRequirement, ParrySpec } from '@/adventure/types';
import { eventsOf, findSet, plainRewards, playSet, relic, startFight, testLevel, tick, withWeapons } from './testUtils/adventureFight';

jest.mock('@/components/Icon', () => {
  const { Text: RNText } = require('react-native');
  return function MockIcon({ name }: { name: string }) {
    return <RNText>{name}</RNText>;
  };
});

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

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
  extra: Partial<Card> = {}
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

const A3: LevelDef['rules']['attributes'] = ['shape', 'color', 'number'];

describe('Set-Parry counter matching', () => {
  const allRed: Card[] = [
    mkCard('a', 'oval', 'red', 1),
    mkCard('b', 'diamond', 'red', 2),
    mkCard('c', 'squiggle', 'red', 3),
  ];
  const allOvals: Card[] = [
    mkCard('a', 'oval', 'red', 1),
    mkCard('b', 'oval', 'green', 1),
    mkCard('c', 'oval', 'purple', 1),
  ];
  const rainbow: Card[] = [
    mkCard('a', 'oval', 'red', 1),
    mkCard('b', 'diamond', 'green', 2),
    mkCard('c', 'squiggle', 'purple', 3),
  ];
  const twoSame: Card[] = [
    mkCard('a', 'oval', 'red', 1),
    mkCard('b', 'oval', 'red', 2),
    mkCard('c', 'oval', 'red', 3),
  ];
  const twoDiff: Card[] = [
    mkCard('a', 'oval', 'red', 1),
    mkCard('b', 'diamond', 'green', 1),
    mkCard('c', 'squiggle', 'purple', 1),
  ];

  it('validates every counter requirement accurately', () => {
    expect(setMatchesCounter(allRed, A3, { kind: 'any' })).toBe(true);
    expect(setMatchesCounter(allRed, A3, { kind: 'color', color: 'red' })).toBe(true);
    expect(setMatchesCounter(allRed, A3, { kind: 'color', color: 'green' })).toBe(false);
    expect(setMatchesCounter(allOvals, A3, { kind: 'shape', shape: 'oval' })).toBe(true);
    expect(setMatchesCounter(allOvals, A3, { kind: 'shape', shape: 'diamond' })).toBe(false);
    expect(setMatchesCounter(rainbow, A3, { kind: 'all_different' })).toBe(true);
    expect(setMatchesCounter(allRed, A3, { kind: 'all_different' })).toBe(false);
    expect(setMatchesCounter(twoSame, A3, { kind: 'exact_same', count: 2 })).toBe(true);
    expect(setMatchesCounter(twoDiff, A3, { kind: 'exact_same', count: 2 })).toBe(false);
    expect(setMatchesCounter(twoDiff, A3, { kind: 'exact_diff', count: 2 })).toBe(true);
    expect(setMatchesCounter(twoSame, A3, { kind: 'exact_diff', count: 2 })).toBe(false);
    expect(setMatchesCounter(allOvals, A3, { kind: 'same_number' })).toBe(true);
    expect(setMatchesCounter(allRed, A3, { kind: 'diff_number' })).toBe(true);
  });

  it('respects Wild cards for color, shape, and number counters', () => {
    const withWild = [
      mkCard('a', 'oval', 'red', 2),
      mkCard('b', 'oval', 'red', 2),
      mkCard('c', 'diamond', 'green', 1, { isWild: true }),
    ];
    expect(setMatchesCounter(withWild, A3, { kind: 'color', color: 'red' })).toBe(true);
    expect(setMatchesCounter(withWild, A3, { kind: 'shape', shape: 'oval' })).toBe(true);
    expect(setMatchesCounter(withWild, A3, { kind: 'same_number' })).toBe(true);
  });

  it('every counter kind has crisp UI metadata without empty strings', () => {
    const reqs: ParryRequirement[] = [
      { kind: 'any' },
      { kind: 'color', color: 'red' },
      { kind: 'color', color: 'green' },
      { kind: 'color', color: 'purple' },
      { kind: 'shape', shape: 'oval' },
      { kind: 'shape', shape: 'diamond' },
      { kind: 'shape', shape: 'squiggle' },
      { kind: 'all_different' },
      { kind: 'exact_same', count: 2 },
      { kind: 'exact_diff', count: 2 },
      { kind: 'same_number' },
      { kind: 'diff_number' },
    ];
    for (const r of reqs) {
      const m = parryCounterMeta(r);
      expect(m.shortLabel.length).toBeGreaterThan(2);
      expect(m.label.length).toBeGreaterThan(4);
      expect(m.explain.length).toBeGreaterThan(10);
    }
  });
});

describe('Set-Parry live combat loop (Timing, Perfect Parry, Stagger ×1.35 + +8 flat, Unparried Strike)', () => {
  const makeParryLevel = (parry: ParrySpec, hp = 200_000): LevelDef => ({
    id: 'parry-test',
    biome: 'woods',
    name: 'Parry Dojo',
    introduces: 'timer',
    rules: { attributes: A3, boardSize: 12, timer: 90, hearts: 5 },
    foes: [{ name: 'Dojo Knight', icon: 'lorc/sword-clash', hp, parry }],
    challenge: { kind: 'noMistakes' },
    coinMultiplier: 1,
    difficulty: 2,
    rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
  });

  const baseSave = () => ({ ...createMaxedSave(), charms: [], skillNodes: {}, upgrades: {} });

  it('uses compressed Parry/Stagger multipliers (1.15/1.25/1.35) + elevated flats and Perfect Parry triggers Stagger ×1.35 + +8', () => {
    expect(PARRY_RULES.anyParryMult).toBe(1.15);
    expect(PARRY_RULES.counterParryMult).toBe(1.25);
    expect(PARRY_RULES.perfectParryMult).toBe(1.35);
    expect(PARRY_RULES.staggerDamageMult).toBe(1.35);
    expect(PARRY_RULES.anyParryFlat).toBe(5);
    expect(PARRY_RULES.counterParryFlat).toBe(10);
    expect(PARRY_RULES.perfectParryFlat).toBe(16);
    expect(PARRY_RULES.staggerFlatBonus).toBe(8);

    const level = makeParryLevel({
      attackName: 'Test Slash',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 10000,
      windupMs: 12000,
      perfectWindowMs: 3500,
      penalty: 'heart',
    });
    let s = createRun(level, baseSave(), { seed: 77 });
    expect(s.parry?.phase).toBe('calm');

    // Advance into windup, then tick into this attack's variable mid-bar golden Perfect Parry window!
    s = tick(s, 7500, 500);
    expect(s.parry?.phase).toBe('windup');
    const bounds = perfectWindowBounds(s.parry!);
    // Sweet spot sits closer to the middle, NOT pinned at the far end of the bar
    expect(bounds.endPct).toBeLessThan(0.95);
    expect(bounds.startPct).toBeGreaterThanOrEqual(0.14);
    let guard = 0;
    while (s.parry?.phase === 'windup' && !isInPerfectWindow(s.parry) && guard++ < 40) {
      s = tick(s, 250, 250);
    }
    expect(s.parry?.phase).toBe('windup');
    expect(isInPerfectWindow(s.parry)).toBe(true);
    expect(eventsOf(s, 'parry_warn').length).toBe(1);

    // Match any valid Set → PERFECT PARRY + Stagger!
    const set = findSet(s)!;
    expect(set).toBeDefined();
    const coinsBefore = s.coins;
    s = runReducer(s, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(s.parriesLanded).toBe(1);
    expect(s.perfectParriesLanded).toBe(1);
    expect(s.parry?.phase).toBe('staggered');
    expect(s.parry?.msLeft).toBe(PARRY_RULES.perfectStaggerMs);
    expect(s.coins).toBeGreaterThanOrEqual(coinsBefore + PARRY_RULES.perfectParryCoins);
    expect(eventsOf(s, 'perfect_parry').length).toBe(1);
    expect(s.lastSetIgnition?.parryKind).toBe('perfect');

    // Next Set during Stagger deals +8 flat & ×1.35 Stagger multiplier!
    s = runReducer(s, { type: 'REPLACE', ids: set.map(c => c.id) });
    const nextSet = findSet(s)!;
    expect(nextSet).toBeDefined();
    s = runReducer(s, { type: 'MATCH', cards: nextSet, rewards: plainRewards(nextSet) });
    expect(s.lastSetIgnition?.staggered).toBe(true);
    expect(
      s.lastSetIgnition?.math.multItems?.some(
        m => m.label === 'Staggered!' && m.amount === PARRY_RULES.staggerDamageMult
      )
    ).toBe(true);
    expect(
      s.lastSetIgnition?.math.flatItems?.some(
        f => f.label === 'Staggered!' && f.amount === PARRY_RULES.staggerFlatBonus
      )
    ).toBe(true);
  });

  it('2-9P Frost Gust requires exact_same(2) Counter-Parry and Perfect Parry never externally charges unrelated evolutions', () => {
    const spec29P = resolveParrySpec(getLevel('2-9P'))!;
    expect(spec29P.attackName).toBe('Frost Gust');
    expect(spec29P.counter).toEqual({ kind: 'exact_same', count: 2 });

    // Perfect Parry against a parrying foe must NOT externally advance unrelated weapon evolutions (e.g. color_set red)
    const level = makeParryLevel({
      attackName: 'Test Slash',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 10000,
      windupMs: 12000,
      perfectWindowMs: 3500,
      penalty: 'heart',
    });
    const bpEvo = 'blast-powder:napalm-payload'; // requires 3 consecutive Red Sets
    let s = createRun(
      level,
      {
        ...baseSave(),
        armory: ['blast-powder'],
        charms: ['blast-powder'],
        unlockedWeaponEvolutions: [bpEvo],
        equippedEvolutions: { 'blast-powder': bpEvo },
      },
      { seed: 77, features: new Set(['hearts', 'gear', 'evolutions']) }
    );
    // Advance into windup and into the variable golden Perfect Parry window
    s = tick(s, 7500, 500);
    let guard = 0;
    while (s.parry?.phase === 'windup' && !isInPerfectWindow(s.parry) && guard++ < 40) {
      s = tick(s, 250, 250);
    }
    expect(s.parry?.phase).toBe('windup');
    expect(isInPerfectWindow(s.parry)).toBe(true);

    // Match a Green Set (not Red!) inside the Perfect Parry window
    const greenSet: [Card, Card, Card] = [
      { id: 'pp-g1', shape: 'oval', color: 'green', number: 1, shading: 'solid', background: 'white', selected: false },
      { id: 'pp-g2', shape: 'oval', color: 'green', number: 2, shading: 'solid', background: 'white', selected: false },
      { id: 'pp-g3', shape: 'oval', color: 'green', number: 3, shading: 'solid', background: 'white', selected: false },
    ];
    s = { ...s, board: [greenSet[0], greenSet[1], greenSet[2], ...s.board.slice(3)] };
    s = runReducer(s, { type: 'MATCH', cards: greenSet, rewards: plainRewards(greenSet) });
    expect(s.perfectParriesLanded).toBe(1);
    const bpAfter = s.weaponEvolutions.find(t => t.weaponId === 'blast-powder')!;
    expect(bpAfter.phase).toBe('charging');
    expect(bpAfter.progress).toBe(0);
  });

  it('unparried telegraphed strike hits for 1 heart and resets to calm', () => {
    const level = makeParryLevel({
      attackName: 'Heavy Slam',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 8000,
      windupMs: 10000,
      perfectWindowMs: 3500,
      penalty: 'heart',
    });
    let s = createRun(level, { ...baseSave(), selectedFighter: 'Corgi' }, {
      seed: 88,
      features: new Set(['hearts', 'gear', 'coins', 'hints', 'graces']),
    });
    const heartsBefore = s.hearts!;
    expect(heartsBefore).toBeGreaterThan(0);
    // Tick through initial calm (5600ms) + full 10000ms windup
    s = tick(s, 16500, 500);
    expect(s.hearts).toBe(heartsBefore - 1);
    expect(s.parry?.phase).toBe('calm');
    expect(eventsOf(s, 'foe_strike').length).toBe(1);
  });

  it('fairness stall buys +3s when a specific counter is not currently on the board', () => {
    const level = makeParryLevel({
      attackName: 'Crimson Cleave',
      icon: 'lorc/sword-clash',
      counter: { kind: 'color', color: 'red' },
      cooldownMs: 8000,
      windupMs: 12000,
      perfectWindowMs: 3500,
      penalty: 'heart',
    });
    let s = createRun(level, baseSave(), { seed: 99 });
    // Enter wind-up and advance partway
    s = tick(s, 10000, 500);
    expect(s.parry?.phase).toBe('windup');
    // Force a board with zero red cards (all green Set) so no all-red counter exists
    const greenBoard = s.board.map((c, idx) =>
      idx < 3
        ? mkCard(c.id, (['oval', 'diamond', 'squiggle'] as const)[idx], 'green', 1)
        : { ...c, color: 'green' as const }
    );
    s = { ...s, board: greenBoard };
    expect(boardHasCounterSet(s.board, s.attributes, { kind: 'color', color: 'red' })).toBe(false);

    const beforeLeft = s.parry!.msLeft;
    const set = s.board.slice(0, 3);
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

    // Matching inside [startPct, endPct] scores Perfect Parry; matching earlier scores normal Parry
    const level = makeParryLevel({
      attackName: 'Mid Swing',
      icon: 'lorc/sword-clash',
      counter: { kind: 'any' },
      cooldownMs: 8000,
      windupMs: 12000,
      perfectWindowMs: 3000,
      penalty: 'heart',
    });
    let s = createRun(level, baseSave(), { seed: 123 });
    // Tick into windup (progress ~ 0.04, well before startPct)
    while (s.parry?.phase !== 'windup') s = tick(s, 250, 250);
    const bounds = perfectWindowBounds(s.parry!);
    expect(bounds.startPct).toBeGreaterThanOrEqual(0.18);
    expect(bounds.endPct).toBeLessThan(0.95);
    expect(isInPerfectWindow(s.parry)).toBe(false);

    // Early parry before sweet-spot = normal Parry (not Perfect)
    const earlySet = findSet(s)!;
    const afterEarly = runReducer(s, { type: 'MATCH', cards: earlySet, rewards: plainRewards(earlySet) });
    expect(afterEarly.parriesLanded).toBe(1);
    expect(afterEarly.perfectParriesLanded).toBe(0);
  });
});

describe('Live Multiplier Ignition & Pre-Battle Parry UI', () => {
  it('buildIgnitionPlan builds exact sequential steps with Holo & Active Evolution and zero legacy Power step', () => {
    const plan = buildIgnitionPlan({
      id: 42,
      math: {
        cards: 10,
        baseCards: 6,
        cardBonus: 4,
        surgeMultiplier: 1.8,
        collateral: {},
        flatBonus: 20,
        multiplier: 5.04,
        multItems: [
          { label: 'Holo (×1.2)', amount: 1.2 },
          { label: 'Active Evolution', amount: 1.4 },
          { label: 'Shading Surge', amount: 1.8 },
          { label: 'Perfect Parry', amount: 1.25 },
          { label: 'Staggered!', amount: 1.35 },
        ],
        holoMultiplier: 1.2,
        activeEvoMultiplier: 1.4,
        rainbow: false,
        extra: 18,
        hit: 210,
        diffTraits: 3,
        graceUsed: false,
        sinceLastMs: 2500,
        combo: 3,
      },
      parryKind: 'perfect',
      staggered: true,
      lethal: true,
      isBossOrElite: true,
      foeName: 'Ancient Dragon',
    });

    expect(plan.show).toBe(true);
    expect(plan.heatTier).toBe(3);
    expect(plan.total).toBe(210);
    expect(plan.steps.some(st => st.label === 'HOLO')).toBe(true);
    expect(plan.steps.some(st => st.label === 'EVOLVED')).toBe(true);
    expect(plan.steps.some(st => st.label === 'SURGE')).toBe(true);
    expect(plan.steps.some(st => st.label === 'PERFECT PARRY')).toBe(true);
    expect(plan.steps.some(st => st.label === 'POWER')).toBe(false);
    expect(heatTierFor(12)).toBe(0);
    expect(heatTierFor(35)).toBe(1);
    expect(heatTierFor(120)).toBe(2);
    expect(heatTierFor(250)).toBe(3);
  });

  it('shows the enemy Counter requirement UP FRONT in Adventure LevelPreview', () => {
    // [OB-10] 1-10 Iron Shell uses clean Timing Parry (ANY SET); 2-4 Masked Bandit debuts specific Counter-Parry (ALL ORANGE); 2-6 uses 2 TRAITS SAME.
    const bossLevel = getLevel('1-10');
    expect(resolveParrySpec(bossLevel, bossLevel.foes[0])?.counter).toEqual({ kind: 'any' });

    const counterLevel = getLevel('2-6'); // Junk Rat → Counter: 2 TRAITS SAME
    const spec = resolveParrySpec(counterLevel, counterLevel.foes[0]);
    expect(spec?.counter).toEqual({ kind: 'exact_same', count: 2 });

    const { getByTestId, getByText } = render(
      <LevelPreview
        level={counterLevel}
        save={createMaxedSave()}
        onClose={() => {}}
        onPlay={() => {}}
        onSelectFighter={() => {}}
        onSelectCharm={() => {}}
        onShowMechanic={() => {}}
      />
    );
    fireEvent.press(getByTestId('preview-tab-enemy'));
    expect(getByTestId('preview-parry')).toBeTruthy();
    expect(getByText(/COUNTER: 2 TRAITS SAME/)).toBeTruthy();
  });

  it('ParryPreviewCard renders cleanly for default timing parry', () => {
    const { getByText } = render(
      <ParryPreviewCard
        spec={{
          attackName: 'Acorn Toss',
          icon: 'lorc/sword-clash',
          counter: { kind: 'any' },
          cooldownMs: 13000,
          windupMs: 16000,
          perfectWindowMs: 3500,
          penalty: 'glancing',
        }}
      />
    );
    expect(getByText(/COUNTER: ANY MATCH/)).toBeTruthy();
  });

  it('buildBalatroBreakdown itemizes Cards, Synergy, Holo, Active Evolution, and follow-ups without Power', () => {
    const bd = buildBalatroBreakdown({
      id: 7,
      math: {
        cards: 10,
        baseCards: 6,
        cardBonus: 4,
        cardBonusNote: '1 Holo card (+4)',
        collateral: { explosion: 4 },
        flatBonus: 15,
        flatItems: [
          { label: 'Heavy Hitter', amount: 3, note: 'Workshop upgrade' },
          { label: 'Synergy', amount: 4, note: 'Burn synergy' },
          { label: 'Active Evolution', amount: 8, note: '+8 per active Evolution' },
        ],
        multiplier: 1.44,
        multItems: [
          { label: 'Holo', amount: 1.2, note: '1 Holo card' },
          { label: 'Active Evolution', amount: 1.2, note: '+0.2× additive' },
        ],
        holoMultiplier: 1.2,
        activeEvoMultiplier: 1.2,
        rainbow: false,
        extra: 0,
        hit: 42,
        diffTraits: 2,
        graceUsed: false,
        sinceLastMs: 1200,
        combo: 2,
      },
      followUps: [{ label: 'Ignition Burst', amount: 18, sourceRef: 'weapon:blast-powder' }],
      turnDamage: 60,
      lethal: false,
      isBossOrElite: false,
      foeName: 'Masked Bandit',
    });

    expect(bd.finalBase).toBe(29); // 10 cards + 4 blast + 3 Heavy Hitter + 4 Synergy + 8 Active Evo
    expect(bd.finalMult).toBe(1.44); // 1.2 Holo × 1.2 Active Evo (zero Power mult!)
    expect(bd.finalBonus).toBe(18); // +18 Ignition Burst
    expect(bd.finalTotal).toBe(60);
    expect(bd.heatTier).toBe(2);
    expect(bd.receiptLine).toContain('Cards 6 (+4)');
    expect(bd.receiptLine).toContain('+4 Synergy');
    expect(bd.receiptLine).toContain('×1.2 Holo');
    expect(bd.receiptLine).toContain('×1.2 Evolved');
    expect(bd.receiptLine).not.toContain('Power');
  });

  it('computePrimedEquation and finalizeTurnIgnition expose live primed math, Holo/Active Evo previews, and GearBelt badges', () => {
    const maxed = createMaxedSave();
    const save = { ...maxed, charms: ['blast-powder', 'rally-horn', 'snowball', 'magnet', 'field-stone', 'rainbow-charm'] };
    const run = createRun(getLevel('2-4'), save, { seed: 42 });
    const primed = computePrimedEquation(run);
    expect(primed.base).toBeGreaterThanOrEqual(3 * BASE_RULES.cardBasePoints + run.bonusDamagePerMatch);
    expect(primed.mult).toBeGreaterThanOrEqual(1);
    expect(primed.summaryLine).toContain('Heavy Hitter');
    expect(primed.items.some(i => i.label === 'Power')).toBe(false);

    // Selecting a Holo card + having 1 Active Evolution immediately previews +4 base / ×1.2 Holo and +8 base / +0.2× Evo
    const evoDef = evolutionsForWeapon('blast-powder')[0];
    const runWithHoloAndEvo = {
      ...run,
      board: run.board.map((c, idx) => (idx === 0 ? { ...c, holo: true, selected: true } : { ...c, selected: false })),
      weaponEvolutions: [
        {
          weaponId: 'blast-powder',
          evoId: evoDef.id,
          phase: 'active' as const,
          progress: 3,
          target: 3,
          almostReady: false,
          activeRemainingMs: 12_000,
          durationMs: 18_000,
          cooldownRemainingMs: 0,
          triggersCount: 1,
        },
      ],
    };
    // Selecting a Holo card immediately previews +4 base / ×1.2 Holo; active Evolution emits ZERO universal +0/+0× stat-stick pills
    const boosted = computePrimedEquation(runWithHoloAndEvo);
    expect(boosted.items).toContainEqual(expect.objectContaining({ label: 'Holo card', value: '+4', kind: 'base' }));
    expect(boosted.items).toContainEqual(expect.objectContaining({ label: 'Holo', value: '×1.2', kind: 'mult' }));
    expect('setFlatDamage' in EVOLUTION_CHASSIS).toBe(false);
    expect('setAdditiveMult' in EVOLUTION_CHASSIS).toBe(false);
    expect(boosted.items.some(i => i.label === evoDef.name)).toBe(false);
    expect(boosted.items.some(i => i.value === '+0')).toBe(false);

    const set = findSet(run)!;
    expect(set).toBeDefined();
    const after = runReducer(run, { type: 'MATCH', cards: set, rewards: plainRewards(set) });
    expect(after.lastSetIgnition?.turnDamage).toBe(after.totalDamage);
    expect(after.lastSetIgnition?.beltBadges).toBeDefined();
  });

  it('never duplicates Trait Surge (+1D ×4 via 4D Surge) in unified add-then-multiply math (plan, breakdown, and primed equation)', () => {
    const unifiedIgnition = {
      id: 99,
      math: {
        cards: 6,
        cardCount: 3,
        baseCards: 6,
        surgeMultiplier: SURGE_RULES.multiplier,
        collateral: {},
        flatBonus: 13,
        flatItems: [
          { label: 'Piñata', amount: 6, note: 'piñata broken in this Set', sourceRef: 'weapon:pinata' },
          { label: 'Purity chain', amount: 3, note: '3-Set Purity streak' },
          { label: 'Traps cleared', amount: 4, note: 'cleared hazard cards in this Set' },
        ],
        multiplier: 102.4,
        multItems: [
          { label: '4D Surge', amount: 64, note: 'Trait Surge +1 dimension (×4/dim)', sourceRef: 'bonus:dimension' },
          { label: 'Rainbow Strike', amount: 1.6, note: 'all traits different' },
        ],
        rainbow: true,
        extra: 0,
        hit: 1946,
        diffTraits: 4,
        graceUsed: false,
        sinceLastMs: 1800,
        combo: 2,
      },
      turnDamage: 1946,
      lethal: false,
      isBossOrElite: false,
      foeName: 'Shadow Beast',
    };

    const plan = buildIgnitionPlan(unifiedIgnition);
    const surgeSteps = plan.steps.filter(st => st.label === '4D SURGE');
    expect(surgeSteps).toHaveLength(1);
    expect(plan.steps[0].value).toBe('19'); // 6 cards + 6 Piñata + 3 Purity + 4 Traps added FIRST
    expect(plan.total).toBe(1946);

    const bd = buildBalatroBreakdown(unifiedIgnition);
    expect(bd.finalBase).toBe(19);
    expect(bd.finalMult).toBe(102.4); // 64 (4D Surge) × 1.6 Rainbow
    expect(bd.finalTotal).toBe(1946);
    expect(bd.receiptLine).toContain('+6 Piñata');
    expect(bd.receiptLine).toContain('×64 4D Surge');
    expect(bd.receiptLine).toContain('×1.6 Rainbow');

    // Primed equation during active Trait Surge delivers pure +1D (4D Surge ×64) in MULT with zero double-dip
    const surgeLevel: LevelDef = {
      id: 'surge-primed-test',
      biome: 'canyon',
      name: 'Surge Test',
      introduces: 'shading_surge',
      rules: { attributes: ['shape', 'color', 'number'], boardSize: 12, timer: 120, hearts: 5, shadingSurge: true },
      foes: [{ name: 'Dummy', icon: 'lorc/uncertainty', hp: 500_000 }],
      challenge: { kind: 'noMistakes' },
      coinMultiplier: 1,
      difficulty: 3,
      rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
    };
    const save = { ...createNewSave(), selectedFighter: 'Corgi' as const, charms: [], upgrades: { heavy_hitter: 2 } };
    let run = createRun(surgeLevel, save, { seed: 12, features: new Set(['hearts', 'gear']) });
    run = tick(run, SURGE_RULES.calmMs, 500);
    expect(run.surge?.active).toBe(true);
    const primed = computePrimedEquation(run);
    const expectedBase = 3 * BASE_RULES.cardBasePoints + run.bonusDamagePerMatch;
    expect(primed.base).toBe(expectedBase);
    expect(primed.mult).toBe(64);
    expect(primed.total).toBe(Math.round(expectedBase * 64));
    expect(primed.items.filter(it => it.sourceRef === 'bonus:dimension' && it.kind === 'mult')).toHaveLength(1);
    expect(primed.items.find(it => it.sourceRef === 'bonus:dimension')?.label).toBe('4 Traits Surge');
  });

  it('surfaces active enemy weapon counters cleanly on affected GearBelt charms only', () => {
    const flint = getArmoryWeapon('flint-spark')!;
    const blast = getArmoryWeapon('blast-powder')!;
    const ray = getArmoryWeapon('prismatic-ray')!;
    const magnet = getArmoryWeapon('magnet')!;

    // Wet Crab counters fire (-15%)
    const crabLevel: LevelDef = {
      id: 'crab-test',
      biome: 'canyon',
      name: 'Wet Crab Test',
      introduces: 'timer',
      rules: { attributes: A3, boardSize: 12, timer: 90, hearts: 5 },
      foes: [{ enemy: 'Wet Crab', hp: 200 }],
      challenge: { kind: 'noMistakes' },
      coinMultiplier: 1,
      difficulty: 2,
      rewards: { star1: { coins: 10 }, star2: { coins: 20 }, star3: { coins: 30 } },
    };
    const save = { ...createNewSave(), armory: [flint.id, blast.id, ray.id, magnet.id], charms: [flint.id, blast.id, magnet.id] };
    const run = createRun(crabLevel, save, { seed: 5, features: new Set(['hearts', 'gear']) });
    const counters = activeEnemyCounters(run);
    expect(counters.some(c => c.type === 'fire')).toBe(true);
    expect(counterForWeapon(flint, counters)?.type).toBe('fire');
    expect(counterForWeapon(blast, counters)).toBeUndefined();
    expect(counterForWeapon(magnet, counters)).toBeUndefined();

    const BeltHarness: React.FC = () => {
      const anchors = useAnchors();
      return (
        <AnchorsProvider value={anchors}>
          <GearBelt weapons={[flint, blast, magnet]} counters={counters} width={360} onInspect={() => {}} />
        </AnchorsProvider>
      );
    };
    const view = render(<BeltHarness />);
    expect(view.getByTestId('belt-counter-flint-spark')).toBeTruthy();
    expect(view.getByText(`−${counters.find(c => c.type === 'fire')!.reduction}%`)).toBeTruthy();
    expect(view.queryByTestId('belt-counter-blast-powder')).toBeNull();
    expect(view.queryByTestId('belt-counter-magnet')).toBeNull();

    // Polar Guardian counters laser (-40%)
    const polarLevel: LevelDef = { ...crabLevel, id: 'polar-test', foes: [{ enemy: 'Polar Guardian', hp: 200 }] };
    const polarRun = createRun(polarLevel, { ...save, charms: [ray.id, magnet.id] }, { seed: 6, features: new Set(['hearts', 'gear']) });
    const polarCounters = activeEnemyCounters(polarRun);
    expect(counterForWeapon(ray, polarCounters)?.type).toBe('laser');
    expect(counterForWeapon(ray, polarCounters)?.reduction).toBe(40);
    expect(counterForWeapon(magnet, polarCounters)).toBeUndefined();
  });

  it('folds Rally Horn, War Drum, and Rainbow Charm cleanly into unified BASE × MULT without Power and previews primed Rally Horn in NEXT', () => {
    const dummyLevel = testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }], rules: { timer: 120, boardSize: 12 } });
    let run = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['rally-horn', 'rainbow-charm', 'war-drum'],
        charms: ['rally-horn', 'rainbow-charm', 'war-drum'],
      },
      features: ['hearts', 'gear'],
    });

    // Wave opener: NEXT primed preview includes Rally Horn right in BASE (above plain 6-base 3-card Set)
    const primedOpen = computePrimedEquation(run);
    const rallyItem = primedOpen.items.find(i => i.label === 'Rally Horn' && i.kind === 'base');
    expect(rallyItem).toBeDefined();
    expect(primedOpen.base).toBeGreaterThan(3 * BASE_RULES.cardBasePoints);

    // Force a Rainbow Set on Set #1 so Rally Horn folds into BASE before Rainbow multiplier!
    const rainbowSet = findSet(run, cards => isRainbow(cards, run.attributes));
    expect(rainbowSet).toBeDefined();
    run = playSet(run, rainbowSet!);
    const bd1 = buildBalatroBreakdown(run.lastSetIgnition!);
    expect(bd1.finalBase).toBeGreaterThan(3 * BASE_RULES.cardBasePoints);
    expect(bd1.finalMult).toBeGreaterThan(1); // Rainbow Charm multiplier
    expect(bd1.finalBonus).toBe(0); // ZERO post-multiplier bonus pill!
    expect(bd1.finalTotal).toBe(Math.round(bd1.finalBase * bd1.finalMult));
    expect(run.totalDamage).toBe(bd1.finalTotal);
    expect(run.lastSetIgnition?.followUps).toBeUndefined();
    expect(run.lastSetIgnition?.beltBadges?.['rally-horn']?.kind).toBe('flat');
    expect(bd1.receiptLine).toContain('Rally Horn');
    expect(bd1.receiptLine).toContain('Rainbow');

    // DamageStory credits Rally Horn cleanly with exact total sum
    const story = buildDamageStory(run);
    expect(story.totalDamage).toBe(bd1.finalTotal);
    expect(story.sources.some(s => s.weaponId === 'rally-horn' && s.totalDamage > 0)).toBe(true);

    // Set #2 & #3: Rally Horn is NOT primed in NEXT
    expect(computePrimedEquation(run).items.some(i => i.label === 'Rally Horn')).toBe(false);
    run = playSet(run);
    run = playSet(run);

    // Set #4: Rally Horn IS primed again in NEXT
    const primed4 = computePrimedEquation(run);
    expect(primed4.items.some(i => i.label === 'Rally Horn' && i.kind === 'base')).toBe(true);

    // War Drum (3 fast Sets) on Set #3 and Clarity Lens (every 5th Set) on Set #5
    let rhythmRun = startFight({
      level: dummyLevel,
      save: {
        selectedFighter: 'Axolotl',
        armory: ['clarity-lens', 'war-drum'],
        charms: ['clarity-lens', 'war-drum'],
      },
      features: ['hearts', 'gear'],
    });
    rhythmRun = playSet(rhythmRun);
    rhythmRun = playSet(rhythmRun);
    // Before Set #3 (within window), War Drum (3 fast Sets) is primed in NEXT
    const primed3 = computePrimedEquation(rhythmRun);
    expect(primed3.items.some(i => i.label === 'War Drum')).toBe(true);
    rhythmRun = playSet(rhythmRun);
    const bd3 = buildBalatroBreakdown(rhythmRun.lastSetIgnition!);
    expect(bd3.finalBonus).toBe(0);
    expect(bd3.receiptLine).toContain('War Drum');
    expect(bd3.finalTotal).toBe(Math.round(bd3.finalBase * bd3.finalMult));

    // Advance to Set #5: Clarity Lens simplifies cleanly as pure board utility (no pruned passive damage hook) without bonus drift
    rhythmRun = playSet(rhythmRun);
    const primed5 = computePrimedEquation(rhythmRun);
    expect(primed5.items.some(i => i.label === 'Clarity Lens' && i.kind === 'base')).toBe(false);
    rhythmRun = playSet(rhythmRun);
    const bd5 = buildBalatroBreakdown(rhythmRun.lastSetIgnition!);
    expect(bd5.finalBonus).toBe(0);
    expect(bd5.finalTotal).toBe(Math.round(bd5.finalBase * bd5.finalMult));
    expect(rhythmRun.simplified).not.toBeNull();
  });

  it('keeps nested autoSet (Free Set) separate from primary BASE and never double-counts Hot Streak or Grudge in followUps', () => {
    // Nested autoSet triggered on Set #1 must stay in followUps, NOT leak into primary BASE
    const dummyLevel = testLevel({ foes: [{ name: 'Dummy', hp: 500_000 }], rules: { timer: 120, boardSize: 12 } });
    let s = withWeapons(
      startFight({ level: dummyLevel, save: { selectedFighter: 'Axolotl' }, features: ['hearts', 'gear'] }),
      relic([
        { trigger: { on: 'firstSetOfWave' }, effects: [{ do: 'autoSet' }, { do: 'damage', amount: 5 }], callout: 'Rally!' },
        // Under V2 Echo contract, everyNthSet counts manual Sets only (so it does NOT fire on the Echo);
        // echoSet folds its bonus directly into the Echo Set followUp!
        { trigger: { on: 'everyNthSet', n: 2 }, effects: [{ do: 'damage', amount: 11 }], callout: 'ManualSecond!' },
        { trigger: { on: 'echoSet' }, effects: [{ do: 'damage', amount: 7 }], callout: 'Second!' },
      ])
    );
    s = playSet(s);
    const bd = buildBalatroBreakdown(s.lastSetIgnition!);
    const plain3 = 3 * BASE_RULES.cardBasePoints;
    const dimMult = 16; // 3D board ×16
    // Primary Set #1 gets plain3 + 5 Rally! BASE (×16); Free Set (Echo: (plain3 + 7 Second!) × 16) stays in followUps (ManualSecond! did NOT fire)!
    expect(bd.finalBase).toBe(plain3 + 5);
    expect(bd.finalMult).toBe(dimMult);
    expect(bd.finalBonus).toBe((plain3 + 7) * dimMult);
    expect(bd.finalTotal).toBe((plain3 * 2 + 12) * dimMult);
    expect(s.totalDamage).toBe((plain3 * 2 + 12) * dimMult);

    // Sly Fox Hot Streak multiplier must NEVER create a bogus bonus pill
    let fox = startFight({
      level: dummyLevel,
      save: { selectedFighter: 'Sly Fox' },
      features: ['hearts', 'gear'],
    });
    fox = { ...fox, passive: { ...fox.passive, hotStreak: true } };
    fox = playSet(fox);
    const foxBd = buildBalatroBreakdown(fox.lastSetIgnition!);
    expect(foxBd.finalBonus).toBe(0);
    expect(fox.lastSetIgnition?.followUps).toBeUndefined();
    expect(foxBd.finalTotal).toBe(Math.round(foxBd.finalBase * foxBd.finalMult));
  });

  it('[FX-24] ParryIntentBar renders a 60fps GPU scaleX fill with zero layout width percentage', () => {
    const view = render(
      <ParryIntentBar
        active
        effects
        parry={{
          phase: 'windup',
          msLeft: 4000,
          durationMs: 12000,
          warned: false,
          stallsUsed: 0,
          parries: 0,
          perfectParries: 0,
          spec: {
            attackName: 'Test Cleave',
            icon: 'lorc/sword-clash',
            counter: { kind: 'any' },
            cooldownMs: 12000,
            windupMs: 12000,
            perfectWindowMs: 3500,
            penalty: 'heart',
          },
        }}
      />
    );
    const fill = view.getByTestId('parry-bar-fill');
    const flat = StyleSheet.flatten(fill.props.style);
    expect(flat.width).toBeUndefined();
    expect(flat.left).toBe(0);
    expect(flat.right).toBe(0);
    expect(flat.transformOrigin).toBe('left center');
  });

  it('ParryIntentBar pulses border rim instead of scaling text and anchors STALL +3s without text reflow', () => {
    const spec = {
      attackName: 'Test Cleave',
      icon: 'lorc/sword-clash' as const,
      counter: { kind: 'color' as const, color: 'red' as const },
      cooldownMs: 12000,
      windupMs: 12000,
      perfectWindowMs: 3500,
      penalty: 'heart' as const,
    };

    const view = render(
      <ParryIntentBar
        active
        effects
        counterAvailable={false}
        parry={{
          phase: 'windup',
          msLeft: 2200, // inside perfect window
          durationMs: 12000,
          warned: true,
          stallsUsed: 0,
          parries: 0,
          perfectParries: 0,
          spec,
        }}
      />
    );

    // Border pulse overlay exists; main bar container has NO scale transform that would jitter text
    expect(view.getByTestId('parry-bar-pulse-ring')).toBeTruthy();
    expect(view.getByTestId('parry-bar-phase-flash')).toBeTruthy();
    const stallBadge = view.getByTestId('parry-stall-badge');
    const stallFlat = StyleSheet.flatten(stallBadge.props.style);
    expect(stallFlat.position).toBe('absolute');

    // Transition to staggered cleanly mounts pulse ring and updates label
    view.rerender(
      <ParryIntentBar
        active
        effects
        counterAvailable
        parry={{
          phase: 'staggered',
          msLeft: 5000,
          durationMs: 6000,
          warned: false,
          stallsUsed: 0,
          parries: 1,
          perfectParries: 1,
          spec,
        }}
      />
    );
    expect(view.getByTestId('parry-bar-pulse-ring')).toBeTruthy();
    expect(view.queryByTestId('parry-stall-badge')).toBeNull();
  });

  it('[FX-23] MultiplierIgnition holds LIVE tally until lead Beat.onLand (landSeq) instead of spoiling at 70ms', () => {
    jest.useFakeTimers();
    try {
      const ignition = {
        id: 101,
        math: {
          cards: 3,
          baseCards: 3,
          collateral: {},
          flatBonus: 0,
          multiplier: 1,
          multItems: [],
          rainbow: false,
          extra: 0,
          hit: 3,
          diffTraits: 2,
          graceUsed: false,
          sinceLastMs: 1500,
          combo: 1,
        },
        turnDamage: 3,
        lethal: false,
        isBossOrElite: false,
        foeName: 'Dozy Bunny',
      };

      const view = render(<MultiplierIgnition ignition={ignition} enabled landSeq={0} impactMs={240} />);
      // At 120 ms (past the old 70 ms early spoil!), tag MUST still be HIT awaiting card impact
      act(() => {
        jest.advanceTimersByTime(120);
      });
      expect(view.getByText('HIT')).toBeTruthy();
      expect(view.queryByText('LAST HIT')).toBeNull();

      // Exact frame lead beat lands (landSeq increments) -> immediately slams to LAST HIT!
      view.rerender(<MultiplierIgnition ignition={ignition} enabled landSeq={1} impactMs={240} />);
      expect(view.getByText('LAST HIT')).toBeTruthy();
      expect(view.getByTestId('multiplier-ignition-total').props.children).toBe('3');
    } finally {
      jest.useRealTimers();
    }
  });
});
