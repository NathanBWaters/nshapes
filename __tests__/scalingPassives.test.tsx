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
  scalingPassivesForFighter,
} from '@/adventure/data/passives';
import { SYNERGY_ATTR_IDS } from '@/adventure/data/synergyIds';
import { exclusiveConflictFor, exclusivePeersOf, skillTreeOf } from '@/adventure/data/skillTrees';
import { getLevel } from '@/adventure/data/levels';
import { buyNode, createMaxedSave, createNewSave, nodeStatus, refundNode } from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import {
  activeScalingPassiveFor,
  startingLoadout,
} from '@/adventure/loadout';
import { createRun, runReducer } from '@/adventure/engine/run';
import { challengeProgress } from '@/adventure/engine/challenges';
import { allSets } from '@/adventure/engine/sets';
import { BOTS, simulateRun } from '@/adventure/engine/bot';
import type { RunState, ScalingPassiveId } from '@/adventure/types';
import { ScalingPassiveChip, beatPocketWindowOf } from '@/adventure/components/PassiveChips';
import HudInspector from '@/adventure/components/HudInspector';
import SpireSetup from '@/spire/components/SpireSetup';
import SpireRewardScreen from '@/spire/components/SpireRewardScreen';
import { createInitialSpireMeta } from '@/spire/save';
import {
  claimRewardPassive,
  completeSpireBattle,
  createSpireRun,
  rollSkillNodeOptions,
  skipRewardPassive,
} from '@/spire/engine/runState';
import { spireRunOverrides } from '@/spire/engine/bridge';
import { generateSpireEncounter } from '@/spire/data/encounters';
import { createRng } from '@/adventure/engine/rng';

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

describe('Late-Term Scaling Passives — Catalog Integrity (15 × 3 = 45)', () => {
  it('defines exactly 45 unique scaling passives (3 per fighter) with unique names, unique icons & crisp copy', () => {
    expect(FIGHTERS).toHaveLength(15);
    expect(ALL_SCALING_PASSIVES).toHaveLength(45);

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

        // 1-sentence clarity & copy craft laws (zero jargon or math-speak — Mom First-Read Test)
        expect(def.tagline.length).toBeLessThanOrEqual(155);
        expect(def.tagline).not.toMatch(/Charged Card|free Set|scooped Set|Stunned|Scaling Stance|compounds?/i);
        expect(def.tagline).not.toMatch(
          /\(stacks\)|\(max 1\/Set\)|\b(dmg|mults?|perm|evos?|overheal(?:s|ing|ed)?|diffCount|diff-shape|Same-#|flat|traits?)\b|[♥¢≤≥→]/i
        );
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

describe('Late-Game Exclusive Passives — Adventure Skill Tree Integration & Save Persistence', () => {
  it('places all 3 mutually-exclusive passives inside every fighter Skill Tree and enforces 1-of-3 ownership', () => {
    const fresh = createNewSave();
    expect(activeScalingPassiveFor(fresh, 'Orange Tabby')).toBeNull();
    expect(isScalingPassiveForFighter('Orange Tabby', 'fox_afterburner')).toBe(false);

    for (const f of FIGHTERS) {
      const tree = skillTreeOf(f.name);
      const scaleNodes = tree.filter(n => n.scalingPassiveId);
      expect(scaleNodes).toHaveLength(3);
      expect(scaleNodes.map(n => n.scalingPassiveId)).toEqual(f.scalingPassives);
      // All 3 share a 3-way exclusiveGroup and branch off the fighter's sealed capstone
      const group = scaleNodes[0].exclusiveGroup;
      expect(group).toBeTruthy();
      const sealedCap = tree.find(n => n.requires)!;
      for (const sn of scaleNodes) {
        expect(sn.exclusiveGroup).toBe(group);
        expect(sn.links).toEqual([sealedCap.id]);
        expect(exclusivePeersOf(sn.id)).toHaveLength(2);
      }
      expect(exclusiveConflictFor([scaleNodes[0].id], scaleNodes[1].id)?.id).toBe(scaleNodes[0].id);
      expect(exclusiveConflictFor([scaleNodes[0].id], scaleNodes[2].id)?.id).toBe(scaleNodes[0].id);
    }

    // Buying a scale node in Adventure activates it, locks its 2 peers as 'exclusive', and refunding frees them
    const maxed = createMaxedSave();
    const tabbyTree = skillTreeOf('Orange Tabby');
    const sealedCap = tabbyTree.find(n => n.requires)!;
    // Own a valid connected path from root up to the sealed capstone so scale-1..3 are linked
    const seededSave = {
      ...maxed,
      skillNodes: {
        'Orange Tabby': ['tabby-0-2', 'tabby-1-5', 'tabby-1-6', sealedCap.id],
      },
    };
    expect(activeScalingPassiveFor(seededSave, 'Orange Tabby')).toBeNull();
    expect(nodeStatus(seededSave, 'tabby-scale-1')).toBe('buyable');
    expect(nodeStatus(seededSave, 'tabby-scale-2')).toBe('buyable');
    expect(nodeStatus(seededSave, 'tabby-scale-3')).toBe('buyable');

    const withOne = buyNode(seededSave, 'tabby-scale-2');
    expect(activeScalingPassiveFor(withOne, 'Orange Tabby')).toBe('tabby_demolition_fervor');
    expect(nodeStatus(withOne, 'tabby-scale-1')).toBe('exclusive');
    expect(nodeStatus(withOne, 'tabby-scale-3')).toBe('exclusive');
    // Programmatic buyNode refuses to stack a second mutually-exclusive passive
    expect(buyNode(withOne, 'tabby-scale-1')).toBe(withOne);

    // Refunding frees both peers so the player can freely swap in the tree
    const refunded = refundNode(withOne, 'tabby-scale-2');
    expect(activeScalingPassiveFor(refunded, 'Orange Tabby')).toBeNull();
    expect(nodeStatus(refunded, 'tabby-scale-3')).toBe('buyable');
    const swapped = buyNode(refunded, 'tabby-scale-3');
    expect(activeScalingPassiveFor(swapped, 'Orange Tabby')).toBe('tabby_cataclysm_purr');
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

  it('wires owned Skill Tree passive into startingLoadout and standing passiveTuning', () => {
    const maxed = {
      ...createMaxedSave(),
      selectedFighter: 'Sly Fox' as CharacterName,
      skillNodes: {
        'Sly Fox': ['fox-scale-1'],
      },
    };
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

  it('Plump Pig Quadra Virtuoso triggers Shading cleanly on 2-trait boards without duplicating attributes', () => {
    let s = startFighterRun('Plump Pig', 'frog_four_trait_virtuoso', '1-2'); // 2-trait board (color, shape)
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

  it('Crafty Platypus Triple Sweep flips 2 veiled refills per match and triggers Echo + ×1.25 compound on 2+ veiled sweep', () => {
    const trio = validTrio('m', [{ veiled: true }, { veiled: true }, {}]);
    let s = startFighterRun('Crafty Platypus', 'octopus_kraken_choreography', '2-10');
    s = { ...s, board: [...trio, ...s.board.slice(3)] };
    const after = playMatchedSet(s, trio);
    expect(after.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(after.passive.scalingMult).toBeCloseTo(1.25, 2);
    expect(after.fightMetrics.echoes).toBeGreaterThanOrEqual(1);
    // Refill flips 2 newly refilled cards into 2.5s preview shells instead of 1!
    const flashingCount = after.board.filter(c => c.veiledFlashUntilMs !== undefined && !c.veiled).length;
    expect(flashingCount).toBeGreaterThanOrEqual(2);
  });

  it('Monkey Golden Finale zeroes 1st & 2nd card bonus power and compounds ×1.20 on a Power, Holo, or Gold 3rd card', () => {
    const trio = validTrio('mg', [
      { bonusPoints: 10 },
      { bonusPoints: 6 },
      { bonusPoints: 4 }, // Power card tapped 3rd!
    ]);
    let s = startFighterRun('Monkey', 'monkey_golden_finale', '2-10');
    s = { ...s, board: [...trio, ...s.board.slice(3)] };
    const after = playMatchedSet(s, trio);
    const setLog = after.log.find(e => e.kind === 'set');
    // 1st & 2nd: base 2 halved (-1 each = -2) plus full bonusPoints zeroed (-10 - 6 = -16) => -18 total early delta!
    expect(
      setLog?.set?.flatItems?.some(f => f.label === '1st & 2nd Card (×0.5)' && f.amount === -18)
    ).toBe(true);
    expect(after.passive.scalingStacks).toBe(1);
    expect(after.passive.scalingMult).toBeCloseTo(1.2, 2);
  });

  it('Monkey Showstopper Mark compounds ×1.25 + paints +2 Slot Power on Marked/Sticky/Hazard 3rd and decays 1 stack when skipped', () => {
    const markedTrio = validTrio('mb', [{}, {}, { health: 2 }]);
    let s = startFighterRun('Monkey', 'monkey_bounty_king', '2-10');
    s = { ...s, board: [...markedTrio, ...s.board.slice(3)] };
    s = playMatchedSet(s, markedTrio);
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.25, 2);
    expect(s.slotBonus?.[2] ?? 0).toBeGreaterThanOrEqual(2);

    // Skipping a Marked/Sticky/Hazard 3rd card drops 1 stack (1 -> 0)
    const plainTrio = validTrio('mp', [{}, {}, {}]);
    s = { ...s, board: [...plainTrio, ...s.board.slice(3)] };
    s = playMatchedSet(s, plainTrio);
    expect(s.passive.scalingStacks).toBe(0);
    expect(s.passive.scalingMult).toBe(1);
  });

  it('Monkey Triple Jackpot taxes ordinary 3rd cards ×0.80 and compounds ×1.15 + 2 coins when 3rd card beats both earlier cards', () => {
    // 1) Ordinary 3rd card pays ×0.80 tax and does NOT compound when tied
    const plainTrio = validTrio('mj', [{}, {}, {}]);
    let s = startFighterRun('Monkey', 'monkey_trickster_hoard', '2-10');
    s = { ...s, board: [...plainTrio, ...s.board.slice(3)] };
    const afterPlain = playMatchedSet(s, plainTrio);
    const plainLog = afterPlain.log.find(e => e.kind === 'set');
    expect(
      plainLog?.set?.multItems?.some(
        m => m.sourceRef === 'scaling_passive:monkey_trickster_hoard' && m.amount === 0.8 && m.scalingTier === 'base'
      )
    ).toBe(true);
    expect(afterPlain.passive.scalingStacks).toBe(0);

    // 2) 3rd card strictly beating both earlier cards compounds ×1.15 and grants +2 bonus coins!
    const jackpotTrio = validTrio('mjw', [{}, {}, { bonusPoints: 5 }]);
    let s2 = startFighterRun('Monkey', 'monkey_trickster_hoard', '2-10');
    s2 = { ...s2, board: [...jackpotTrio, ...s2.board.slice(3)] };
    const coinsBefore = s2.coins;
    const afterWin = playMatchedSet(s2, jackpotTrio);
    expect(afterWin.passive.scalingStacks).toBe(1);
    expect(afterWin.passive.scalingMult).toBeCloseTo(1.15, 2);
    expect(afterWin.coins - coinsBefore).toBeGreaterThanOrEqual(2);
  });

  it('Ember Tiger Ash Phoenix starts wave with a safe Ash Dud (zero softlock) and compounds on clearing it', () => {
    let s = startFighterRun('Ember Tiger', 'drake_ash_phoenix', '2-10');
    expect(s.board.some(c => c.isDud && c.ashSetsLeft === 1)).toBe(true);
    expect(allSets(s.board, s.attributes).length).toBeGreaterThan(0);
    s = playMatchedSet(s);
    expect(s.passive.scalingStacks).toBeGreaterThanOrEqual(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.1, 2);
  });

  it('Sleepy Sloth Fang Counter skips Coil slow on non-Parry stages and scales on Fang-3 Deathstrike', () => {
    let s = startFighterRun('Sleepy Sloth', 'viper_serpent_parry', '1-4');
    expect(s.parry).toBeNull();
    s = playMatchedSet(s); // Fang 1
    s = playMatchedSet(s); // Fang 2
    s = playMatchedSet(s); // Fang 3 -> non-Parry fallback!
    expect(s.passive.scalingStacks).toBe(1);
    expect(s.passive.scalingMult).toBeCloseTo(1.2, 2);
    expect(s.waveShields).toBeGreaterThanOrEqual(1);
    expect(s.passive.viperCoilMult).toBeGreaterThanOrEqual(1.5);
  });

  it('Chill Capybara Monsoon Ascension deals 2♥ on Backlash and compounds ×1.28 on clean Storm clear', () => {
    let s = startFighterRun('Chill Capybara', 'jellyfish_tempest_conductor', '2-10');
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

  it('Headless bot pilots all 45 late-game exclusive passives (15 fighters × 3) cleanly without errors', () => {
    const level = getLevel('2-10');
    for (const f of FIGHTERS) {
      const scaleNodes = skillTreeOf(f.name).filter(n => n.scalingPassiveId);
      for (const sn of scaleNodes) {
        const save = {
          ...createMaxedSave(),
          selectedFighter: f.name,
          charms: ['blast-powder', 'echo-stone', 'flint-spark'],
          skillNodes: { [f.name]: [sn.id] },
        };
        const res = simulateRun(level, save, BOTS.average, 1337, undefined, { skipPicks: true });
        expect(res.state.scalingPassive).toBe(sn.scalingPassiveId);
        expect(res.state.matches).toBeGreaterThan(0);
        expect(res.state.board.some(c => c.onFire)).toBe(false);
      }
    }
  });
});

describe('Late-Game Exclusive Passives — Summit Act 2 Boss Discovery, HUD Chip & Inspector', () => {
  it('starts Summit runs clean with no upfront passive picker and never leaks Act 2 Boss passives into normal skill drafts', () => {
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

    expect(view.queryByTestId('spire-scaling-passive-picker')).toBeNull();
    expect(view.queryByText(/Scaling Stance/i)).toBeNull();

    fireEvent.press(view.getByTestId('spire-fighter-Sly Fox'));
    fireEvent.press(view.getByTestId('spire-start-climb'));
    expect(onStartNew).toHaveBeenCalledTimes(1);
    const [pickedFighter, pickedAsc, pickedSeed, pickedOpts] = onStartNew.mock.calls[0];
    expect(pickedFighter).toBe('Sly Fox');
    expect(pickedOpts?.scalingPassive).toBeUndefined();

    const run = createSpireRun(pickedFighter, pickedAsc, pickedSeed, pickedOpts);
    expect(run.scalingPassive).toBeUndefined();
    expect(spireRunOverrides(run).scalingPassive).toBeNull();

    // Even if every non-scale skill node is nearly exhausted, rollSkillNodeOptions never leaks scale-1..3
    const rolled = rollSkillNodeOptions(run, createRng(7), 50);
    expect(rolled.some(id => id.includes('-scale-'))).toBe(false);
  });

  it('offers all 3 exclusive passives as an Act 2 Boss Reward in Summit (not Act 1) and equips the chosen one for Act 3+', () => {
    const run = createSpireRun('Corgi', 0, 12345);
    const act1BossEnc = generateSpireEncounter({
      act: 1,
      row: 4,
      kind: 'boss',
      ascension: 0,
      rng: createRng(11),
      id: 'act1-boss',
    });
    const act2BossEnc = generateSpireEncounter({
      act: 2,
      row: 4,
      kind: 'boss',
      ascension: 0,
      rng: createRng(22),
      id: 'act2-boss',
    });
    const dummyWonFight: RunState = {
      ...startFighterRun('Corgi', null, '2-10'),
      status: 'won',
      endReason: 'defeated',
      foeHp: 0,
    };

    // Act 1 Boss does NOT offer the late-game passive reward
    const afterAct1Boss = completeSpireBattle(
      { ...run, act: 1, floor: 5, phase: 'fight', activeEncounter: act1BossEnc },
      dummyWonFight
    );
    expect(afterAct1Boss.reward?.passiveOptions).toBeUndefined();

    // Act 2 Boss offers all 3 of Corgi's exclusive passives
    const afterAct2Boss = completeSpireBattle(
      { ...run, act: 2, floor: 10, phase: 'fight', activeEncounter: act2BossEnc },
      dummyWonFight
    );
    expect(afterAct2Boss.reward?.passiveOptions).toEqual([
      'corgi_royal_kennel',
      'corgi_golden_retriever',
      'corgi_zoomies_overdrive',
    ]);
    expect(afterAct2Boss.reward?.passiveClaimed).toBe(false);

    // Render SpireRewardScreen -> open Boss Passive stage -> pick Golden Retriever
    const onClaimPassive = jest.fn();
    const safeMetrics = {
      frame: { x: 0, y: 0, width: 390, height: 844 },
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
    };
    const rewardView = render(
      <SafeAreaProvider initialMetrics={safeMetrics}>
        <SpireRewardScreen
          run={afterAct2Boss}
          reward={afterAct2Boss.reward!}
          lastFight={null}
          onClaimWeapon={jest.fn()}
          onRerollWeapons={jest.fn()}
          onSkipWeapon={jest.fn()}
          onClaimSkill={jest.fn()}
          onSkipSkill={jest.fn()}
          onClaimEvolution={jest.fn()}
          onSkipEvolution={jest.fn()}
          onClaimPassive={onClaimPassive}
          onSkipPassive={jest.fn()}
          onContinue={jest.fn()}
        />
      </SafeAreaProvider>
    );
    expect(rewardView.queryByText(/Scaling Stance/i)).toBeNull();
    fireEvent.press(rewardView.getByTestId('spire-reward-stage-pill-passive'));
    expect(rewardView.getByTestId('spire-boss-passive-draft')).toBeTruthy();
    fireEvent.press(rewardView.getByTestId('spire-boss-passive-pick-1'));
    expect(onClaimPassive).toHaveBeenCalledWith('corgi_golden_retriever');

    // Pure reducer equips it cleanly for Act 3 & Endless
    const claimed = claimRewardPassive(afterAct2Boss, 'corgi_golden_retriever');
    expect(claimed.scalingPassive).toBe('corgi_golden_retriever');
    expect(claimed.reward?.passiveClaimed).toBe(true);
    expect(spireRunOverrides(claimed).scalingPassive).toBe('corgi_golden_retriever');

    // Skip path leaves scalingPassive unset and resolves stage cleanly
    const skipped = skipRewardPassive(afterAct2Boss);
    expect(skipped.scalingPassive).toBeUndefined();
    expect(skipped.reward?.passiveClaimed).toBe(true);
  });

  it('renders ScalingPassiveChip and HudInspector modal with live multiplier readout and zero Scaling Stance jargon', () => {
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
    expect(inspector.queryByText(/Scaling Stance/i)).toBeNull();
  });
});
