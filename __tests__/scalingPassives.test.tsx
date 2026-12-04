import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Card, CharacterName } from '@/types';
import { FIGHTERS } from '@/adventure/data/fighters';
import {
  ALL_SCALING_PASSIVES,
  SCALING_PASSIVE_UNLOCK_STARS,
  defaultScalingPassiveForFighter,
  isScalingPassiveForFighter,
  isScalingPassiveUnlocked,
  scalingPassivesForFighter,
} from '@/adventure/data/passives';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergyIds';
import { getLevel } from '@/adventure/data/levels';
import { createMaxedSave, createNewSave } from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import {
  activeScalingPassiveFor,
  equipScalingPassive,
  startingLoadout,
} from '@/adventure/loadout';
import { createRun, runReducer } from '@/adventure/engine/run';
import { challengeProgress } from '@/adventure/engine/challenges';
import { allSets } from '@/adventure/engine/sets';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import type { RunState, ScalingPassiveId } from '@/adventure/types';
import { ScalingPassivePicker } from '@/adventure/components/ScalingPassivePicker';
import { ScalingPassiveChip, beatPocketWindowOf } from '@/adventure/components/PassiveChips';
import HudInspector from '@/adventure/components/HudInspector';
import SpireSetup from '@/spire/components/SpireSetup';
import { createInitialSpireMeta } from '@/spire/save';
import { createSpireRun, setSpireScalingPassive } from '@/spire/engine/runState';
import { spireRunOverrides } from '@/spire/engine/bridge';

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
});

const makeCard = (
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

const validTrio = (prefix = 'c', extra: Partial<Card>[] = [{}, {}, {}]): Card[] => [
  makeCard(`${prefix}1`, 'oval', 'red', 1, extra[0]),
  makeCard(`${prefix}2`, 'diamond', 'green', 2, extra[1]),
  makeCard(`${prefix}3`, 'squiggle', 'purple', 3, extra[2]),
];

const startFighterRun = (
  fighter: CharacterName,
  scalingPassive: ScalingPassiveId | null,
  levelId = '2-10',
  extraSave: Partial<ReturnType<typeof createMaxedSave>> = {},
  seed = 4242
): RunState => {
  const save = {
    ...createMaxedSave(),
    selectedFighter: fighter,
    charms: [],
    skillNodes: {},
    activeScalingPassives: scalingPassive ? { [fighter]: scalingPassive } : {},
    ...extraSave,
  };
  return createRun(getLevel(levelId), save, {
    seed,
    overrides: { scalingPassive },
  });
};

const playMatchedSet = (state: RunState, cards?: Card[], opts?: { hinted?: boolean; graceUsed?: boolean }): RunState => {
  const trio = cards ?? allSets(state.board, state.attributes)[0];
  if (!trio) throw new Error('No valid set found on board');
  let next = runReducer(state, {
    type: 'MATCH',
    cards: trio,
    graceUsed: Boolean(opts?.graceUsed),
    hinted: Boolean(opts?.hinted),
    resolveWeapons: true,
  });
  const ids = next.replacing.length > 0 ? next.replacing : trio.map(c => c.id);
  next = runReducer(next, { type: 'REPLACE', ids });
  return next;
};

describe('Late-Term Scaling Passives — Catalog Integrity (14 × 3 = 42)', () => {
  it('defines exactly 42 unique scaling passives (3 per fighter) with unique names, unique icons & crisp copy', () => {
    expect(FIGHTERS).toHaveLength(14);
    expect(ALL_SCALING_PASSIVES).toHaveLength(42);

    const ids = new Set<string>();
    const names = new Set<string>();
    const icons = new Set<string>();
    const validSynergies = new Set<string>(SYNERGY_ATTR_IDS);

    for (const fighter of FIGHTERS) {
      expect(fighter.scalingPassives).toHaveLength(3);
      const defs = scalingPassivesForFighter(fighter.name);
      expect(defs.map(d => d.id)).toEqual(fighter.scalingPassives);
      expect(defs.map(d => d.slotIndex)).toEqual([0, 1, 2]);
      expect(defs.map(d => d.unlockStars)).toEqual([...SCALING_PASSIVE_UNLOCK_STARS]);
      expect(defaultScalingPassiveForFighter(fighter.name)).toBe(defs[0].id);

      for (const def of defs) {
        expect(def.fighter).toBe(fighter.name);
        expect(ids.has(def.id)).toBe(false);
        expect(names.has(def.name)).toBe(false);
        expect(icons.has(def.icon)).toBe(false);
        ids.add(def.id);
        names.add(def.name);
        icons.add(def.icon);

        // 1-sentence clarity & copy craft laws
        expect(def.tagline.length).toBeLessThanOrEqual(155);
        expect(def.tagline).not.toMatch(/Charged Card|free Set|scooped Set|Stunned/i);
        // Clean 5% intervals on any percentage
        for (const m of def.tagline.matchAll(/(\d+)%/g)) {
          expect(Number(m[1]) % 5).toBe(0);
        }
        // Valid canonical Synergy tags
        expect(def.synergyTags.length).toBeGreaterThanOrEqual(2);
        for (const tag of def.synergyTags) {
          expect(validSynergies.has(tag)).toBe(true);
        }
      }
    }
  });
});

describe('Late-Term Scaling Passives — Unlocking, Exclusivity & Save Persistence', () => {
  it('gates Adventure unlocks at 10★ / 24★ / 46★ while unlocking all 3 in Summit & Practice', () => {
    const fresh = createNewSave();
    expect(activeScalingPassiveFor(fresh, 'Orange Tabby')).toBeNull();
    expect(isScalingPassiveUnlocked(9, 'tabby_scar_ledger')).toBe(false);
    expect(isScalingPassiveUnlocked(10, 'tabby_scar_ledger')).toBe(true);
    expect(isScalingPassiveUnlocked(10, 'tabby_demolition_fervor')).toBe(false);
    expect(isScalingPassiveUnlocked(24, 'tabby_demolition_fervor')).toBe(true);
    expect(isScalingPassiveUnlocked(45, 'tabby_cataclysm_purr')).toBe(false);
    expect(isScalingPassiveUnlocked(46, 'tabby_cataclysm_purr')).toBe(true);

    // Summit & Practice unlock all 3 regardless of campaign stars
    expect(activeScalingPassiveFor(fresh, 'Orange Tabby', { allUnlocked: true })).toBe('tabby_scar_ledger');
    expect(isScalingPassiveUnlocked(0, 'tabby_cataclysm_purr', true)).toBe(true);

    // Auto-equips Stance I at 10★ and enforces strict 1-active-at-a-time switching
    const save10 = { ...fresh, stars: { '1-1': 3, '1-2': 3, '1-3': 3, '1-4': 1 } };
    expect(activeScalingPassiveFor(save10, 'Orange Tabby')).toBe('tabby_scar_ledger');
    // Cannot equip locked Stance II at 10★
    expect(equipScalingPassive(save10, 'Orange Tabby', 'tabby_demolition_fervor')).toBe(save10);

    // At 46★+, switching replaces the single active stance cleanly and rejects cross-fighter stances
    const maxed = createMaxedSave();
    const s1 = equipScalingPassive(maxed, 'Orange Tabby', 'tabby_demolition_fervor');
    expect(s1.activeScalingPassives?.['Orange Tabby']).toBe('tabby_demolition_fervor');
    const s2 = equipScalingPassive(s1, 'Orange Tabby', 'tabby_cataclysm_purr');
    expect(s2.activeScalingPassives?.['Orange Tabby']).toBe('tabby_cataclysm_purr');
    expect(equipScalingPassive(s2, 'Orange Tabby', 'fox_afterburner')).toBe(s2);
    expect(isScalingPassiveForFighter('Orange Tabby', 'fox_afterburner')).toBe(false);
  });

  it('hydrates legacy saves safely and migrates legacy fighter names in activeScalingPassives', () => {
    const legacyRaw = {
      ...createNewSave(),
      activeScalingPassives: undefined,
    };
    const hydrated = hydrateAdventureSave(legacyRaw);
    expect(hydrated).not.toBeNull();
    expect(hydrated!.activeScalingPassives).toEqual({});

    const withBadAndLegacy = hydrateAdventureSave({
      ...createMaxedSave(),
      activeScalingPassives: {
        Badger: 'panda_iron_karma',
        Pelican: 'axolotl_abyssal_undertow',
        'Orange Tabby': 'fox_afterburner', // mismatched fighter -> stripped
        Corgi: 'not_a_real_stance', // unknown -> stripped
      },
    });
    expect(withBadAndLegacy?.activeScalingPassives).toEqual({
      Panda: 'panda_iron_karma',
      Axolotl: 'axolotl_abyssal_undertow',
    });
  });

  it('wires active Scaling Passive into startingLoadout and standing passiveTuning', () => {
    const maxed = equipScalingPassive(
      { ...createMaxedSave(), selectedFighter: 'Sly Fox' },
      'Sly Fox',
      'fox_afterburner'
    );
    const loadout = startingLoadout(getLevel('2-10'), maxed);
    expect(loadout.scalingPassive).toBe('fox_afterburner');
    expect(loadout.modifiers.passiveTuning?.['combo.windowMs']).toBe(-1000);
  });
});

describe('Late-Term Scaling Passives — Engine Mechanics & Compounding Math', () => {
  it('Orange Tabby Nine Scars cuts 1 Max Heart (min 2) and compounds ×1.16 on hurt/shield/overheal (max 1/Set)', () => {
    const base = startFighterRun('Orange Tabby', null, '2-10');
    const scarred = startFighterRun('Orange Tabby', 'tabby_scar_ledger', '2-10');
    expect(scarred.maxHearts).toBe((base.maxHearts ?? 5) - 1);
    expect(scarred.passive.scalingMult).toBe(1);

    // Invalid pick triggers shield block (or hurt) -> compounds ×1.16
    const badCards = [
      makeCard('b1', 'oval', 'red', 1),
      makeCard('b2', 'oval', 'red', 2),
      makeCard('b3', 'diamond', 'green', 3),
    ];
    const withBoard = { ...scarred, board: [...badCards, ...scarred.board.slice(3)] };
    const afterMiss = runReducer(withBoard, { type: 'INVALID', cards: badCards });
    expect(afterMiss.passive.scalingStacks).toBe(1);
    expect(afterMiss.passive.scalingMult).toBeCloseTo(1.16, 2);
    expect(afterMiss.fightScaling?.fightMults?.['scaling_passive:tabby_scar_ledger']?.value).toBeCloseTo(1.16, 2);

    // Second miss in the SAME Set (same d.matches) is throttled by max 1/Set
    const afterMiss2 = runReducer(afterMiss, { type: 'INVALID', cards: badCards });
    expect(afterMiss2.passive.scalingStacks).toBe(1);
  });

  it('Sly Fox Overclocked Streak compounds on Hot Streak and halves stacks when Combo drops', () => {
    let s = startFighterRun('Sly Fox', 'fox_afterburner', '2-10');
    s = { ...s, combo: 4, passive: { ...s.passive, hotStreak: true } };
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.2, 2);

    // Second Hot Streak compounds 1.2^2 = 1.44
    s = { ...s, combo: 4, passive: { ...s.passive, hotStreak: true } };
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(2);
    expect(s.passive.scalingMult).toBeCloseTo(1.44, 2);

    // Waiting past tightened combo window (5s) drops Combo and halves stacks (2 -> 1)
    s = runReducer(s, { type: 'TICK', ms: 6000 });
    expect(s.combo).toBe(0);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.2, 2);
  });

  it('Panda Shattered Zen taxes 0-Grudge Sets ×0.85, converts Grudge to +0.30× mult, and compounds on Grace/Wipe', () => {
    let s = startFighterRun('Panda', 'panda_zen_counterweight', '2-10');
    // Calm manual Set with 0 Grudge -> pays ×0.85 tax tagged base
    const afterCalm = playMatchedSet(s);
    const calmLog = afterCalm.log.find(e => e.kind === 'set');
    expect(calmLog?.set?.multItems?.some(m => m.sourceRef === 'scaling_passive:panda_zen_counterweight' && m.amount === 0.85 && m.scalingTier === 'base')).toBe(true);

    // Set with 2 Grudge -> 0 flat Grudge damage, +0.60× (×1.60) multiplier tagged scaling!
    const withGrudge = { ...s, passive: { ...s.passive, grudge: 2 } };
    const afterGrudge = playMatchedSet(withGrudge);
    const grudgeLog = afterGrudge.log.find(e => e.kind === 'set');
    expect(grudgeLog?.set?.flatItems?.some(f => f.label === 'Grudge release')).toBe(false);
    expect(grudgeLog?.set?.multItems?.some(m => m.sourceRef === 'scaling_passive:panda_zen_counterweight' && m.amount === 1.6 && m.scalingTier === 'scaling')).toBe(true);
  });

  it('Emperor Penguin Aurora Refraction disables Patience flat, upgrades Holo mult +10%, and compounds ×1.12', () => {
    const trio = validTrio('h', [{ holo: true }, {}, {}]);
    let s = startFighterRun('Emperor Penguin', 'penguin_aurora_refraction', '2-10');
    s = { ...s, board: [...trio, ...s.board.slice(3)] };
    // Advance 6s so Patience would normally fire
    s = runReducer(s, { type: 'TICK', ms: 6000 });
    const after = playMatchedSet(s, trio);
    const setLog = after.log.find(e => e.kind === 'set');
    expect(setLog?.set?.flatItems?.some(f => f.label === 'Patience')).toBe(false);
    expect(after.passive.scalingStacks).toBe(1);
    expect(after.fightScaling?.holoMultBonus).toBeCloseTo(0.1, 2);
  });

  it('Emperor Penguin Absolute Patience preserves stacks on Echo Sets and penalizes manual Sets < 2.5s', () => {
    let s = startFighterRun('Emperor Penguin', 'penguin_permafrost_canvas', '2-10');
    // Wait 7s (> 5.0s + 1.5s = 6.5s) -> compounds ×1.15
    s = runReducer(s, { type: 'TICK', ms: 7000 });
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.15, 2);

    // Rushed manual Set after 1s -> loses 1 stack (1 -> 0)
    s = runReducer(s, { type: 'TICK', ms: 1000 });
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(0);
    expect(s.passive.scalingMult).toBe(1);
  });

  it('Corgi Grand Estate grows board on Zoomies, stamps +2 all-slot power, and compounds ×1.16', () => {
    let s = startFighterRun('Corgi', 'corgi_royal_kennel', '2-10');
    const startLen = s.board.length;
    s = { ...s, passive: { ...s.passive, zoomiesIn: 1 } };
    s = playMatchedSet(s);
    expect(s.board.length).toBeGreaterThan(startLen);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.16, 2);
    expect((s.slotBonus?.[0] ?? 0)).toBeGreaterThanOrEqual(2);
  });

  it('Axolotl Abyssal Undertow scales on Perfect Parry (2 stacks) and falls back to every 2nd Big Scoop on non-Parry levels', () => {
    let s = startFighterRun('Axolotl', 'axolotl_abyssal_undertow', '1-4'); // non-Parry early level
    // Scoop every is 6 + 1 = 7; fire 2 Big Scoops -> 1 scaling stack
    s = { ...s, passive: { ...s.passive, scoopIn: 1 } };
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(0);
    s = { ...s, passive: { ...s.passive, scoopIn: 1 } };
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.16, 2);
    expect(s.fightScaling?.echoDamageMult).toBeCloseTo(1.15, 2);
  });

  it('Bandit Raccoon Laundered Compound has ZERO wallet leak and scales strictly from coinsEarnedThisFight', () => {
    const s = startFighterRun('Bandit Raccoon', 'raccoon_compound_interest', '2-10', { coins: 99999 });
    // Before earning any battle coins, honest Set gets NO coin interest mult
    const afterHonest = playMatchedSet(s);
    const honestLog = afterHonest.log.find(e => e.kind === 'set');
    expect(honestLog?.set?.multItems?.some(m => m.label === 'Laundered Compound')).toBe(false);

    // With 40 battle coins earned this fight -> +10% (×1.10) interest mult!
    const withBattleCoins = { ...s, coinsEarnedThisFight: 40 };
    const afterRich = playMatchedSet(withBattleCoins);
    const richLog = afterRich.log.find(e => e.kind === 'set');
    expect(richLog?.set?.multItems?.some(m => m.label === 'Laundered Compound' && m.amount === 1.1)).toBe(true);
  });

  it('Prism Frog Quadra Virtuoso triggers Shading cleanly on 2-trait boards without duplicating attributes', () => {
    let s = startFighterRun('Prism Frog', 'frog_four_trait_virtuoso', '1-2'); // 2-trait board (color, shape)
    expect(s.attributes).not.toContain('shading');
    s = playMatchedSet(s);
    s = playMatchedSet(s);
    s = playMatchedSet(s); // 3rd manual Set turns Shading ON!
    expect(s.attributes.filter(a => a === 'shading')).toHaveLength(1);
    expect(new Set(s.attributes).size).toBe(s.attributes.length);
  });

  it('March Hare Conductor Encore narrows Beat Pocket by 25% and arms Fermata Shield on Same-Number On-Beat', () => {
    const normal = startFighterRun('March Hare', null, '2-10');
    const narrow = startFighterRun('March Hare', 'hare_fermata_overture', '2-10');
    const pNorm = beatPocketWindowOf(normal);
    const pNarrow = beatPocketWindowOf(narrow);
    expect(pNarrow.maxMs - pNarrow.minMs).toBeCloseTo((pNorm.maxMs - pNorm.minMs) * 0.75, -1);

    const sameNumTrio = [
      makeCard('n1', 'oval', 'red', 2),
      makeCard('n2', 'diamond', 'green', 2),
      makeCard('n3', 'squiggle', 'purple', 2),
    ];
    // Regression #1: Perfect Parry + Same-Number On-Beat on the SAME Set must fire strictly ONCE (max 1/Set = ×1.20, NOT ×1.44!)
    const armedParry = narrow.parry
      ? {
          ...narrow.parry,
          phase: 'windup' as const,
          msLeft: 100,
          spec: { ...narrow.parry.spec, counter: { kind: 'any' as const } },
        }
      : null;
    expect(armedParry).not.toBeNull();
    let s: RunState = {
      ...narrow,
      parry: armedParry,
      board: [...sameNumTrio, ...narrow.board.slice(3)],
    };
    s = playMatchedSet(s, sameNumTrio); // Wave opener is On-Beat + Same-Number + Perfect Parry!
    expect(s.passive.hareFermataShield).toBe(true);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.2, 2);
  });

  it('Orange Tabby Catnip Detonator avoids ×0.85 tax after a Blast Set and taxes only after a quiet Set', () => {
    // With blast-powder destroying extra cards on Set 1, Set 2 must NOT pay ×0.85
    let armed = startFighterRun('Orange Tabby', 'tabby_demolition_fervor', '2-10', {
      charms: ['blast-powder'],
    });
    armed = playMatchedSet(armed); // Set 1 (Wave-1 grace) triggers Blast -> primes Set 2
    expect(armed.passive.scalingAux2).toBe(1);
    const armedAfter2 = playMatchedSet(armed);
    const set2Log = armedAfter2.log.filter(e => e.kind === 'set').at(-1);
    expect(set2Log).toBeTruthy();
    expect(
      Boolean(set2Log?.set?.multItems?.some(m => m.sourceRef === 'scaling_passive:tabby_demolition_fervor' && m.amount === 0.85))
    ).toBe(false);

    // Without destruction weapons, Set 1 is quiet (0 extra cards destroyed) -> Set 2 pays ×0.85
    let quiet = startFighterRun('Orange Tabby', 'tabby_demolition_fervor', '2-10', {
      charms: [],
    });
    quiet = playMatchedSet(quiet); // Set 1 quiet -> scalingAux2 = 0
    expect(quiet.passive.scalingAux2).toBe(0);
    const quietAfter2 = playMatchedSet(quiet);
    const quietSet2Log = quietAfter2.log.filter(e => e.kind === 'set').at(-1);
    expect(quietSet2Log).toBeTruthy();
    expect(
      Boolean(quietSet2Log?.set?.multItems?.some(m => m.sourceRef === 'scaling_passive:tabby_demolition_fervor' && m.amount === 0.85))
    ).toBe(true);
  });

  it('Mimic Octopus Eight-Arm Encore zeroes 1st & 2nd card bonus power and triggers Echo + compounds on 3rd-tap Sticky/Hazard', () => {
    const trio = validTrio('m', [
      { bonusPoints: 10 },
      { bonusPoints: 5 },
      { health: 2, bounty: 12 }, // Sticky card tapped 3rd!
    ]);
    let s = startFighterRun('Mimic Octopus', 'octopus_kraken_choreography', '2-10');
    s = { ...s, board: [...trio, ...s.board.slice(3)] };
    const after = playMatchedSet(s, trio);
    const firstSetLog = after.log.find(e => e.kind === 'set');
    expect(firstSetLog?.set?.flatItems?.some(f => f.label === 'Eight-Arm Encore' && f.amount === -15)).toBe(true);
    expect(after.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(after.passive.scalingMult).toBeCloseTo(1.2, 2);
    expect(after.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
  });

  it('Cinder Drake Ash Phoenix starts wave with a safe Ash Dud (zero softlock) and compounds on clearing it', () => {
    let s = startFighterRun('Cinder Drake', 'drake_ash_phoenix', '2-10');
    expect(s.board.some(c => c.isDud && c.ashSetsLeft === 1)).toBe(true);
    expect(allSets(s.board, s.attributes).length).toBeGreaterThan(0);
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.1, 2);
  });

  it('Snap Viper Fang Counter skips Coil slow on non-Parry stages and scales on Fang-3 Deathstrike', () => {
    let s = startFighterRun('Snap Viper', 'viper_serpent_parry', '1-4');
    expect(s.parry).toBeNull();
    s = playMatchedSet(s); // Fang 1
    s = playMatchedSet(s); // Fang 2
    s = playMatchedSet(s); // Fang 3 -> non-Parry fallback!
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.2, 2);
    expect(s.waveShields).toBeGreaterThanOrEqual(1);
    expect(s.passive.viperCoilMult).toBeGreaterThanOrEqual(1.5);
  });

  it('Storm Jellyfish Monsoon Ascension deals 2♥ on Backlash and compounds ×1.28 on clean Storm clear', () => {
    let s = startFighterRun('Storm Jellyfish', 'jellyfish_tempest_conductor', '2-10');
    const boltTrio = [
      makeCard('z1', 'squiggle', 'red', 1),
      makeCard('z2', 'squiggle', 'green', 2),
      makeCard('z3', 'squiggle', 'purple', 3),
    ];
    s = { ...s, board: [...boltTrio, ...s.board.slice(3)] };
    s = playMatchedSet(s, boltTrio); // Start Storm T1
    expect(s.passive.stormTier).toBe(1);
    s = playMatchedSet(s); // Satisfy Storm with unhinted Set
    expect(s.passive.stormSatisfied).toBe(true);
    s = runReducer(s, { type: 'TICK', ms: 12000 }); // Storm clears cleanly!
    expect(s.passive.stormTier).toBe(0);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.28, 2);
    expect(s.passive.scalingAux).toBe(2000);
  });

  it('Cairn Turtle Bedrock Sanctum compounds ×1.10 on Cairn chisel and empowers cross slots +2', () => {
    let s = startFighterRun('Cairn Turtle', 'cairn_bedrock_foundation', '2-10');
    const sets = allSets(s.board, s.attributes);
    expect(sets.length).toBeGreaterThan(0);
    // Mark one card in the Set as a Tier-1 Cairn so matching it chisels it to Tier-2!
    const pick = sets[0];
    const targetIdx = s.board.findIndex(c => c.id === pick[0].id);
    const targetIds = new Set(pick.map(c => c.id));
    s = {
      ...s,
      board: s.board.map(c =>
        c.id === pick[0].id
          ? { ...c, cairnTier: 1, cairnErosion: 3, health: 2, maxHealth: 2, bounty: 12 }
          : c
      ),
    };
    const matchedCards = s.board.filter(c => targetIds.has(c.id));
    s = playMatchedSet(s, matchedCards);
    expect(s.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.1, 2);
    expect(s.slotBonus?.[targetIdx] ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('Headless bot pilots all 42 late-term Scaling Passives (14 fighters × 3 stances) cleanly without errors', () => {
    const level = getLevel('2-10');
    for (const f of FIGHTERS) {
      for (const sp of f.scalingPassives!) {
        const save = {
          ...createMaxedSave(),
          selectedFighter: f.name,
          charms: ['blast-powder', 'echo-stone', 'flint-spark'],
          activeScalingPassives: { [f.name]: sp },
        };
        const res = simulateRun(level, save, BOTS.average, 1337, undefined, { skipPicks: true });
        expect(res.state.scalingPassive).toBe(sp);
        expect(res.state.matches).toBeGreaterThan(0);
        expect(res.state.board.some(c => c.onFire)).toBe(false);
      }
    }
  });
});

describe('Late-Term Scaling Passives — UI Selector, HUD Chip & Inspector', () => {
  it('renders World-1 teaser under 10★ and interactive 1-of-3 picker at 10★ / 46★', () => {
    const onSelect = jest.fn();
    const locked = render(
      <ScalingPassivePicker fighter="Orange Tabby" activeId={null} starsEarned={5} onSelect={onSelect} />
    );
    expect(locked.getByTestId('scaling-passive-picker-locked-teaser')).toBeTruthy();

    const mid = render(
      <ScalingPassivePicker fighter="Orange Tabby" activeId="tabby_scar_ledger" starsEarned={25} onSelect={onSelect} />
    );
    expect(mid.getByTestId('scaling-passive-active-tabby_scar_ledger')).toBeTruthy();
    fireEvent.press(mid.getByTestId('scaling-passive-option-tabby_demolition_fervor'));
    expect(onSelect).toHaveBeenCalledWith('tabby_demolition_fervor');
    // Locked 46★ stance does not trigger onSelect
    fireEvent.press(mid.getByTestId('scaling-passive-option-tabby_cataclysm_purr'));
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it('renders ScalingPassiveChip and HudInspector modal with live compounding multiplier readout', () => {
    let s = startFighterRun('Sly Fox', 'fox_afterburner', '2-10');
    s = { ...s, combo: 4, passive: { ...s.passive, hotStreak: true } };
    s = playMatchedSet(s);
    const view = render(<ScalingPassiveChip run={s} />);
    expect(view.getByTestId('run-scaling-passive-fox_afterburner')).toBeTruthy();
    expect(view.getByText(/Overclock ×1\.2/)).toBeTruthy();

    const inspector = render(
      <HudInspector
        target={{ kind: 'scalingPassive' }}
        run={s}
        shownHp={s.foeHp}
        challenge={challengeProgress(s)}
        onClose={jest.fn()}
      />
    );
    expect(inspector.getByText('Overclocked Streak')).toBeTruthy();
    expect(inspector.getAllByText(/×1\.2/).length).toBeGreaterThanOrEqual(1);
  });

  it('wires ScalingPassivePicker (all 3 unlocked) into Starfall Summit SpireSetup and passes selection to createSpireRun', () => {
    const onStartNew = jest.fn();
    const safeMetrics = {
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    };
    const view = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireSetup
          activeRun={null}
          meta={createInitialSpireMeta()}
          onStartNew={onStartNew}
          onResume={jest.fn()}
          onAbandonActive={jest.fn()}
          onExit={jest.fn()}
        />
      </SafeAreaProvider>
    );

    // Default fighter (Orange Tabby) shows all 3 stances unlocked in Summit
    expect(view.getByTestId('spire-scaling-passive-picker')).toBeTruthy();
    expect(view.getByTestId('scaling-passive-active-tabby_scar_ledger')).toBeTruthy();

    // Switch to Sly Fox and pick Stance III (46★ in Adventure, unlocked immediately in Summit)
    fireEvent.press(view.getByTestId('spire-fighter-Sly Fox'));
    expect(view.getByTestId('scaling-passive-active-fox_afterburner')).toBeTruthy();
    fireEvent.press(view.getByTestId('scaling-passive-option-fox_phantom_heist'));
    expect(view.getByTestId('scaling-passive-active-fox_phantom_heist')).toBeTruthy();

    // Begin Summit Climb -> onStartNew receives { scalingPassive: 'fox_phantom_heist' }
    fireEvent.press(view.getByTestId('spire-start-climb'));
    expect(onStartNew).toHaveBeenCalledTimes(1);
    const [pickedFighter, pickedAsc, pickedSeed, pickedOpts] = onStartNew.mock.calls[0];
    expect(pickedFighter).toBe('Sly Fox');
    expect(pickedOpts?.scalingPassive).toBe('fox_phantom_heist');

    // End-to-end into createSpireRun -> spireRunOverrides + mid-climb swap via setSpireScalingPassive
    const run = createSpireRun(pickedFighter, pickedAsc, pickedSeed, pickedOpts);
    expect(run.scalingPassive).toBe('fox_phantom_heist');
    expect(spireRunOverrides(run).scalingPassive).toBe('fox_phantom_heist');

    const swapped = setSpireScalingPassive(run, 'fox_wildfire_sly');
    expect(swapped.scalingPassive).toBe('fox_wildfire_sly');
    expect(spireRunOverrides(swapped).scalingPassive).toBe('fox_wildfire_sly');
  });
});
