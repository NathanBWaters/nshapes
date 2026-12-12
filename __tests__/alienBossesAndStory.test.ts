/**
 * Comprehensive verification suite for the Alien Invasion overhaul:
 *  - 78-Alien Roster & `docs/alien-roster-manifest.json` 1:1 parity
 *  - Backward-compatible `LEGACY_ENEMY_ALIASES` & slug resolution in `enemyFactory.ts` / `foes.ts`
 *  - Finale Overlord 1: All the Brains (Hive-Mind Synapse Chains, Brain-Melt Overload, Brainwave Audit, Cerebral Override)
 *  - Finale Overlord 2: Nebula Tri-Hydra (3-Head phases, `The Hydra` legacy alias, Adventure 3-wave encounter)
 *  - Finale Overlord 3: Chrono-Architect Zero (HYPER-ERA ↔ STASIS-ERA clock freeze, safe Temporal Ice, Time-Shatter, +8s Perfect Parry steal)
 *  - Adventure `5-5` Mothership Throne-Deck Overlord selector & `defeatedFinaleBosses` persistence
 *  - Starfall Summit 3-Boss deterministic roll, Act 1–3 non-repeat rotation, Floor-1 UI telegraphing & bot climb smoke check
 *  - Alien Invasion 3-beat `StoryIntro` cold-open & `StoryEndingModal` ceremony
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import type { Card } from '@/types';
import type { FinaleBossSlug } from '@/adventure/types';
import {
  ALIEN_ROSTER,
  FINALE_BOSS_PROFILES,
  FINALE_BOSS_SLUGS,
  resolveAlienSlug,
  resolveCanonicalEnemyName,
} from '@/utils/alienRoster';
import {
  LEGACY_ENEMY_ALIASES,
  createEnemy,
  getEnemyNames,
  getRandomEnemies,
  isEnemyRegistered,
  resolveEnemyRegistryName,
} from '@/utils/enemyFactory';
import {
  ALL_THE_BRAINS_CONFIG,
  classifyBrainwavePattern,
  createAllTheBrains,
} from '@/utils/enemies/tier4/allTheBrains';
import {
  createHydraHead,
  createNebulaTriHydra,
  createTheHydra,
} from '@/utils/enemies/tier4/theHydra';
import {
  CHRONO_ZERO_CONFIG,
  createChronoArchitectZero,
} from '@/utils/enemies/tier4/chronoArchitectZero';
import { createFoe, foeDisplay } from '@/adventure/data/foes';
import {
  ADVENTURE_FINALE_BOSS_SLUGS,
  FINALE_LEVEL_IDS,
  LEVELS,
  PRACTICE_LEVELS,
  getFinaleBossLevel,
  getLevel,
  resolveAdventureFinaleLevel,
} from '@/adventure/data/levels';
import { FINALE_BOSS_DIMENSIONS, HYDRA_HEAD_DIMENSIONS } from '@/adventure/data/dimensions';
import { FINALE_BOSS_PARRIES } from '@/adventure/data/parry';
import {
  STORY,
  STORY_CAPTIVE_FRIENDS,
  STORY_ENDING_BEATS,
  getStoryIntroBackdrop,
  registerStoryIntroBackdrop,
} from '@/adventure/data/story';
import { createRun, runReducer } from '@/adventure/engine/run';
import { perfectWindowBounds } from '@/adventure/engine/parry';
import { allSets, isSelectable } from '@/adventure/engine/sets';
import { BOTS } from '@/adventure/engine/bot';
import {
  applyLevelResult,
  createMaxedSave,
  createSaveBefore,
  getLockReason,
  hasClearedAnyFinaleBoss,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import LevelPreview from '@/adventure/components/LevelPreview';
import StoryIntro from '@/adventure/components/StoryIntro';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import {
  SUMMIT_FINALE_BOSS_SLUGS,
  generateSpireEncounter,
} from '@/spire/data/encounters';
import { createRng } from '@/adventure/engine/rng';
import { generateActMap } from '@/spire/engine/mapGen';
import { advanceToNextAct, createSpireRun } from '@/spire/engine/runState';
import { simulateSpireClimb } from '@/spire/engine/bot';
import SpireMap from '@/spire/components/SpireMap';
import SpireHeader from '@/spire/components/SpireHeader';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import { plainRewards } from './testUtils/adventureFight';

jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `fighter-avatar-${character}` }),
  };
});

jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string; alienSlug?: string } }) =>
      ReactActual.createElement(View, {
        testID,
        accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}-${enemy?.alienSlug ?? ''}`,
      }),
  };
});

jest.mock('@/components/weapons', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    WeaponAvatar: ({ testID, weapon }: { testID?: string; weapon?: { name?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `weapon-avatar-${weapon?.name ?? 'weapon'}` }),
  };
});

jest.mock('@/components/Icon', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  const MockIcon = ({ name }: { name: string }) =>
    ReactActual.createElement(View, { accessibilityLabel: `icon-${name}` });
  return { __esModule: true, default: MockIcon, Icon: MockIcon };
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
  frame: { x: 0, y: 0, width: 430, height: 844 },
  insets: { top: 44, bottom: 34, left: 0, right: 0 },
};
const wrap = (node: React.ReactElement) =>
  React.createElement(SafeAreaProvider, { initialMetrics: INSETS }, node);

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

/** Deterministic 12-card board containing multiple distinct Set patterns (All-Unique, Same-Color, Same-Shape). */
const makeRichBoard = (): Card[] => [
  // All-Unique Set (0, 1, 2)
  mkCard('c0', 'oval', 'red', 1),
  mkCard('c1', 'diamond', 'green', 2),
  mkCard('c2', 'squiggle', 'purple', 3),
  // Same-Color (red) Set (3, 4, 5)
  mkCard('c3', 'oval', 'red', 2),
  mkCard('c4', 'diamond', 'red', 1),
  mkCard('c5', 'squiggle', 'red', 3),
  // Same-Color (green) Set (6, 7, 8)
  mkCard('c6', 'oval', 'green', 1),
  mkCard('c7', 'diamond', 'green', 2),
  mkCard('c8', 'squiggle', 'green', 3),
  // Same-Shape (oval) Set (9, 10, 11)
  mkCard('c9', 'oval', 'red', 3),
  mkCard('c10', 'oval', 'green', 2),
  mkCard('c11', 'oval', 'purple', 1),
];

// ─── 1. 78-Alien Roster & Manifest Parity ────────────────────────────────────

describe('78-Alien Roster Parity & Legacy Alias Resolution', () => {
  it('matches docs/alien-roster-manifest.json 1:1 across all 78 aliens and 3 Finale Overlords', () => {
    const manifestPath = path.join(process.cwd(), 'docs/alien-roster-manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
      enemies: {
        slug: string;
        alienName: string;
        legacyKey: string;
        taunt: string;
        isFinaleBoss: boolean;
      }[];
    };

    expect(manifest.enemies).toHaveLength(78);
    expect(ALIEN_ROSTER).toHaveLength(78);

    const runtimeBySlug = new Map(ALIEN_ROSTER.map(e => [e.slug, e]));
    for (const m of manifest.enemies) {
      const entry = runtimeBySlug.get(m.slug);
      expect(entry).toBeDefined();
      expect(entry!.alienName).toBe(m.alienName);
      expect(entry!.legacyKey).toBe(m.legacyKey);
      expect(entry!.taunt).toBe(m.taunt);
      expect(entry!.isFinaleBoss).toBe(Boolean(m.isFinaleBoss));
    }

    const finaleSlugs = manifest.enemies.filter(e => e.isFinaleBoss).map(e => e.slug);
    expect(finaleSlugs.sort()).toEqual([...FINALE_BOSS_SLUGS].sort());

    // Every campaign level & practice level foe maps to a real manifest alienSlug & canonical name
    const validSlugs = new Set(ALIEN_ROSTER.map(e => e.slug));
    for (const level of [...LEVELS, ...PRACTICE_LEVELS]) {
      for (const foe of level.foes) {
        if (foe.enemy === 'Dummy' || foe.name === 'Training Dummy') continue;
        expect(foe.alienSlug).toBeDefined();
        expect(validSlugs.has(foe.alienSlug!)).toBe(true);
        const rosterEntry = runtimeBySlug.get(foe.alienSlug!)!;
        expect(foe.name ?? foe.enemy).toBe(rosterEntry.alienName);
      }
    }
  });

  it('resolves legacy animal names and alien slugs cleanly via LEGACY_ENEMY_ALIASES, enemyFactory, and createFoe', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    expect(LEGACY_ENEMY_ALIASES['Dozy Bunny']).toBe('Scout Bloop');
    expect(LEGACY_ENEMY_ALIASES['Iron Shell']).toBe('Commander Clank-Dome');
    expect(LEGACY_ENEMY_ALIASES['The Hydra']).toBe('Nebula Tri-Hydra');
    expect(LEGACY_ENEMY_ALIASES['Masked Bandit']).toBe('Inspector Shush-Lens');
    expect(LEGACY_ENEMY_ALIASES['Trap Weaver']).toBe('Dr. Web-Plunger');
    expect(LEGACY_ENEMY_ALIASES['Ancient Dragon']).toBe('Arch-Psychic Draconis');
    expect(LEGACY_ENEMY_ALIASES["Kraken's Grasp"]).toBe('Admiral Tentacortex');

    const legacyLookups: [string, string, string][] = [
      ['Iron Shell', 'Commander Clank-Dome', 'commander-clank-dome'],
      ['The Hydra', 'Nebula Tri-Hydra', 'nebula-tri-hydra'],
      ['Greedy Squirrel', 'Hoard-Bot', 'hoard-bot'],
      ['Junk Rat', 'Junk-Worm', 'junk-worm'],
      ['Sunny Gecko', 'Flip-Blink', 'flip-blink'],
      ['Golden Mole', 'Bling-Digger', 'bling-digger'],
      ['Masked Bandit', 'Inspector Shush-Lens', 'inspector-shush-lens'],
      ['Trap Weaver', 'Dr. Web-Plunger', 'dr-web-plunger'],
      ['Ancient Dragon', 'Arch-Psychic Draconis', 'arch-psychic-draconis'],
      ["Kraken's Grasp", 'Admiral Tentacortex', 'admiral-tentacortex'],
      ['all-the-brains', 'All the Brains', 'all-the-brains'],
      ['nebula-tri-hydra', 'Nebula Tri-Hydra', 'nebula-tri-hydra'],
      ['chrono-architect-zero', 'Chrono-Architect Zero', 'chrono-architect-zero'],
    ];

    for (const [lookup, expectedName, expectedSlug] of legacyLookups) {
      expect(isEnemyRegistered(lookup)).toBe(true);
      expect(resolveEnemyRegistryName(lookup)).toBe(expectedName);
      const inst = createEnemy(lookup);
      expect(inst.name).toBe(expectedName);
      expect(inst.alienSlug).toBe(expectedSlug);
    }

    // Legacy Hydra#1..3 keys resolve cleanly in createFoe & foeDisplay
    for (const phase of [1, 2, 3] as const) {
      const f = createFoe({ enemy: `The Hydra#${phase}`, name: 'The Hydra', hp: 1000 });
      expect(f.foe.name).toBe('Nebula Tri-Hydra');
      expect(f.foe.alienSlug).toBe('nebula-tri-hydra');
      expect(f.foe.description).toContain(phase === 1 ? 'Head I' : phase === 2 ? 'Head II' : 'Head III');
      expect(foeDisplay({ enemy: `The Hydra#${phase}`, name: 'The Hydra', hp: 1000 }).alienSlug).toBe(
        'nebula-tri-hydra'
      );
    }

    // Dozy Bunny (manifest-only non-mechanic critter) resolves canonical name & slug cleanly
    expect(resolveCanonicalEnemyName('Dozy Bunny')).toBe('Scout Bloop');
    expect(resolveAlienSlug('Dozy Bunny')).toBe('scout-bloop');

    // getRandomEnemies honors legacy exclude names
    const tier4Excluded = getRandomEnemies(4, 10, ['The Hydra', 'Ancient Dragon']).map(e => e.name);
    expect(tier4Excluded).not.toContain('Nebula Tri-Hydra');
    expect(tier4Excluded).not.toContain('Arch-Psychic Draconis');

    // All 3 Finale Overlords are registered in ENEMY_CREATORS
    const registeredNames = getEnemyNames();
    expect(registeredNames).toContain('All the Brains');
    expect(registeredNames).toContain('Nebula Tri-Hydra');
    expect(registeredNames).toContain('Chrono-Architect Zero');

    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

// ─── 2. Three Slay-the-Spire Finale Overlords ────────────────────────────────

describe('Finale Overlord 1: All the Brains', () => {
  it('spawns 3-card Synapse Chains, triggers Brain-Melt Overload (×2.5 + 6s Stagger) when all 3 clear, and jolts -1♥ on expiry', () => {
    const boss = createAllTheBrains();
    expect(boss.name).toBe('All the Brains');
    expect(boss.alienSlug).toBe('all-the-brains');
    expect(boss.tier).toBe(4);

    const board = makeRichBoard();
    const start = boss.onRoundStart(board);
    expect(start.events.some(e => e.type === 'synapse_linked')).toBe(true);

    const mods = boss.getUIModifiers();
    expect(mods.synapseCardIds).toHaveLength(ALL_THE_BRAINS_CONFIG.synapseCount);
    expect(mods.bossPhaseBadge?.label).toMatch(/SYNAPSE/i);

    // Matching all 3 Synapse cards triggers Brain-Melt Overload!
    const synapseCards = board.filter(c => mods.synapseCardIds!.includes(c.id));
    expect(synapseCards).toHaveLength(3);
    const overload = boss.onValidMatch(synapseCards, board);
    expect(overload.pointsMultiplier).toBeGreaterThanOrEqual(ALL_THE_BRAINS_CONFIG.overloadMultiplier);
    expect(overload.staggerMs).toBe(ALL_THE_BRAINS_CONFIG.overloadStaggerMs);
    expect(overload.events.some(e => e.type === 'synapse_overload')).toBe(true);
    expect(boss.getUIModifiers().synapseCardIds ?? []).toHaveLength(0);

    // Wait 20s for next Synapse Chain spawn, then let the 18s link expire -> -1 ♥ neural jolt
    const respawnTick = boss.onTick(ALL_THE_BRAINS_CONFIG.synapseIntervalMs, board);
    expect(respawnTick.events.some(e => e.type === 'synapse_linked')).toBe(true);
    expect(boss.getUIModifiers().synapseCardIds).toHaveLength(3);

    const expireTick = boss.onTick(ALL_THE_BRAINS_CONFIG.synapseDurationMs, board);
    expect(expireTick.healthDelta).toBe(-1);
    expect(expireTick.instantDeath).toBe(false);
    expect(boss.getUIModifiers().synapseCardIds ?? []).toHaveLength(0);
  });

  it('enforces Brainwave Audit (×0.75 + trait shift on repeated pattern vs ×1.25 Outsmart on fresh pattern)', () => {
    const boss = createAllTheBrains();
    const board = makeRichBoard();
    // Skip Synapse overlap by matching non-synapse sets directly after clearing synapses
    boss.onRoundStart(board);
    boss.onTick(ALL_THE_BRAINS_CONFIG.synapseDurationMs, board); // expire initial link

    const sameColor1 = [board[3], board[4], board[5]]; // red
    const sameColor2 = [board[6], board[7], board[8]]; // green
    const allDiff = [board[0], board[1], board[2]]; // all_different

    expect(classifyBrainwavePattern(sameColor1)).toBe('same_color');
    expect(classifyBrainwavePattern(sameColor2)).toBe('same_color');
    expect(classifyBrainwavePattern(allDiff)).toBe('all_different');

    const m1 = boss.onValidMatch(sameColor1, board);
    expect(m1.pointsMultiplier).toBe(1);

    // Repeating same_color triggers Audit dampen (×0.75) + 1 unlinked card trait shift
    const m2 = boss.onValidMatch(sameColor2, board);
    expect(m2.pointsMultiplier).toBeCloseTo(ALL_THE_BRAINS_CONFIG.auditDampenMultiplier, 4);
    expect((m2.cardModifications ?? []).length).toBeGreaterThanOrEqual(1);

    // Switching to all_different Outsmarts the Audit (×1.25)!
    const m3 = boss.onValidMatch(allDiff, board);
    expect(m3.pointsMultiplier).toBeCloseTo(ALL_THE_BRAINS_CONFIG.outsmartMultiplier, 4);
  });

  it('wires Brain-Melt Overload Stagger & alternating Cerebral Override parry cleanly in live runReducer', () => {
    const lvl = getFinaleBossLevel('all-the-brains');
    let state = createRun(lvl, createMaxedSave(), { seed: 505 });
    expect(state.foe.alienSlug).toBe('all-the-brains');
    expect(state.parry?.spec.attackName).toBe('Cerebral Override');
    expect(state.parry?.spec.counter).toEqual({ kind: 'all_different' });
    expect(state.parry?.spec.alternateCounter).toEqual({ kind: 'exact_same', count: 2 });

    // Clear the 3 active Synapse cards in a single match -> boss enters Staggered!
    const synIds = state.foe.getUIModifiers().synapseCardIds ?? [];
    expect(synIds).toHaveLength(3);
    const synCards = state.board.filter(c => synIds.includes(c.id));
    state = runReducer(state, {
      type: 'MATCH',
      cards: synCards,
      rewards: plainRewards(synCards),
    });
    expect(state.parry?.phase).toBe('staggered');
    expect(state.parry?.msLeft).toBeGreaterThanOrEqual(ALL_THE_BRAINS_CONFIG.overloadStaggerMs);
  });
});

describe('Finale Overlord 2: Nebula Tri-Hydra', () => {
  it('upgrades The Hydra to Nebula Tri-Hydra while preserving 3-Head phases and legacy alias', () => {
    const base = createTheHydra();
    const alias = createNebulaTriHydra();
    expect(base.name).toBe('Nebula Tri-Hydra');
    expect(alias.name).toBe('Nebula Tri-Hydra');
    expect(base.alienSlug).toBe('nebula-tri-hydra');
    expect(base.legacyName).toBe('The Hydra');

    const [h1, h2, h3] = [createHydraHead(1), createHydraHead(2), createHydraHead(3)];
    expect(h1.description).toContain('Head I');
    expect(h2.description).toContain('Head II');
    expect(h3.description).toContain('Head III');
    expect(h1.alienSlug).toBe('nebula-tri-hydra');

    const advHydra = getFinaleBossLevel('nebula-tri-hydra');
    expect(advHydra.foes).toHaveLength(3);
    expect(advHydra.foes.map(f => f.hydraPhase)).toEqual([1, 2, 3]);
    expect(advHydra.foes[0].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[1]);
    expect(advHydra.foes[1].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[2]);
    expect(advHydra.foes[2].dimensions).toEqual(HYDRA_HEAD_DIMENSIONS[3]);
  });
});

describe('Finale Overlord 3: Chrono-Architect Zero', () => {
  it('swings HYPER-ERA ↔ STASIS-ERA, applies safe Temporal Ice (>=6 unlocked + valid Set), and releases Time-Shatter bursts', () => {
    const zero = createChronoArchitectZero();
    expect(zero.name).toBe('Chrono-Architect Zero');
    expect(zero.alienSlug).toBe('chrono-architect-zero');
    expect(zero.tier).toBe(4);

    let board = makeRichBoard();
    zero.onRoundStart(board);

    // Starts in HYPER-ERA: 1.6x clock, 1.5x match damage
    const hyperMods = zero.getUIModifiers();
    expect(hyperMods.timerSpeedMultiplier).toBe(CHRONO_ZERO_CONFIG.hyperClockMult);
    expect(hyperMods.stasisClockFreeze).toBe(false);
    expect(hyperMods.bossPhaseBadge?.label).toBe('HYPER-ERA');
    const hyperMatch = zero.onValidMatch([board[0], board[1], board[2]], board);
    expect(hyperMatch.pointsMultiplier).toBeCloseTo(CHRONO_ZERO_CONFIG.hyperDamageMult, 4);

    // Tick 15s -> flips to STASIS-ERA: clock freezes, safe Temporal Ice locks <= 4 cards
    const toStasis = zero.onTick(CHRONO_ZERO_CONFIG.hyperDurationMs, board);
    expect(toStasis.events.some(e => e.type === 'boss_phase_shift')).toBe(true);
    const lockedMods = toStasis.cardModifications.filter(m => m.changes.locked === true);
    expect(lockedMods.length).toBeGreaterThanOrEqual(1);
    expect(lockedMods.length).toBeLessThanOrEqual(CHRONO_ZERO_CONFIG.maxTemporalIceCards);

    // Apply Temporal Ice locks and verify safety invariants (>= 6 unlocked cards AND >= 1 valid Set)
    const lockedIdSet = new Set(lockedMods.map(m => m.cardId));
    board = board.map(c => (lockedIdSet.has(c.id) ? { ...c, locked: true } : c));
    const unlocked = board.filter(isSelectable);
    expect(unlocked.length).toBeGreaterThanOrEqual(CHRONO_ZERO_CONFIG.minUnlockedCards);
    const availableSets = allSets(unlocked, ['shape', 'color', 'number']);
    expect(availableSets.length).toBeGreaterThanOrEqual(1);

    const stasisMods = zero.getUIModifiers();
    expect(stasisMods.timerSpeedMultiplier).toBe(0);
    expect(stasisMods.stasisClockFreeze).toBe(true);
    expect(stasisMods.bossPhaseBadge?.label).toBe('STASIS-ERA');

    // Match twice during Stasis-Era -> charges Time-Shatter (2 stacks) + thaws 1 iced card early per match
    const sMatch1 = zero.onValidMatch(availableSets[0], board);
    expect(sMatch1.cardModifications?.some(m => m.changes.locked === false)).toBe(true);
    const sMatch2 = zero.onValidMatch(availableSets[0], board);
    expect(sMatch2.pointsMultiplier).toBe(1);

    // Tick 8s -> snaps back to HYPER-ERA, thaws remaining ice, and primes Time-Shatter
    const toHyper = zero.onTick(CHRONO_ZERO_CONFIG.stasisDurationMs, board);
    expect(toHyper.events.some(e => e.type === 'boss_phase_shift')).toBe(true);
    expect(zero.getUIModifiers().bossPhaseBadge?.label).toMatch(/SHATTER/i);

    // Next Hyper-Era match detonates Time-Shatter (1.5 + 2 * 0.5 = 2.5x + +3s clock recovery)!
    const detonate = zero.onValidMatch(availableSets[0], board);
    expect(detonate.pointsMultiplier).toBeCloseTo(2.5, 4);
    expect(detonate.timeDelta).toBeCloseTo(3, 4);
    expect(detonate.events.some(e => e.type === 'time_shatter')).toBe(true);
  });

  it('freezes fight clock in live runReducer during STASIS-ERA and steals +8s on Chrono-Paradox Perfect Parry', () => {
    const lvl = getFinaleBossLevel('chrono-architect-zero');
    let state = createRun(lvl, createMaxedSave(), { seed: 909 });
    expect(state.foe.alienSlug).toBe('chrono-architect-zero');
    expect(state.parry?.spec.attackName).toBe('Chrono-Paradox');
    expect(state.parry?.spec.perfectParryTimeStealSec).toBe(CHRONO_ZERO_CONFIG.perfectParryTimeStealSec);

    // Advance 15s into STASIS-ERA
    for (let i = 0; i < 15; i++) {
      state = runReducer(state, { type: 'TICK', ms: 1000 });
    }
    expect(state.foe.getUIModifiers().stasisClockFreeze).toBe(true);

    // Tick 3s inside STASIS-ERA (with parry isolated) -> fight timer MUST remain frozen!
    const frozenTime = state.timeLeft;
    const savedParry = state.parry;
    const afterFreeze = runReducer({ ...state, parry: null }, { type: 'TICK', ms: 3000 });
    expect(afterFreeze.timeLeft).toBe(frozenTime);
    state = { ...afterFreeze, parry: savedParry };

    // Set up a Perfect Parry wind-up inside the golden window with a matching `exact_diff: 2` Set
    const diff2Set: [Card, Card, Card] = [
      mkCard('p0', 'oval', 'red', 1),
      mkCard('p1', 'diamond', 'green', 1),
      mkCard('p2', 'squiggle', 'purple', 1),
    ];
    const primedBoard = [...state.board];
    primedBoard[0] = diff2Set[0];
    primedBoard[1] = diff2Set[1];
    primedBoard[2] = diff2Set[2];
    const beforeParryTime = 80;
    const windupParry = {
      ...state.parry!,
      phase: 'windup' as const,
      durationMs: state.parry!.spec.windupMs,
      msLeft: 0,
    };
    const bounds = perfectWindowBounds(windupParry);
    const midPct = (bounds.startPct + bounds.endPct) / 2;
    const primed: typeof state = {
      ...state,
      board: primedBoard,
      timeLeft: beforeParryTime,
      parry: {
        ...windupParry,
        msLeft: Math.round(windupParry.durationMs * (1 - midPct)),
      },
    };
    const afterParry = runReducer(primed, {
      type: 'MATCH',
      cards: diff2Set,
      rewards: plainRewards(diff2Set),
    });
    expect(afterParry.parry?.phase).toBe('staggered');
    expect(afterParry.parry?.perfectParries).toBe(1);
    expect(afterParry.timeLeft!).toBeGreaterThanOrEqual(
      beforeParryTime + CHRONO_ZERO_CONFIG.perfectParryTimeStealSec
    );
    // Once Stagger finishes, alternating counter swaps to `same_number` for the next wind-up!
    const afterStagger = runReducer(afterParry, {
      type: 'TICK',
      ms: (afterParry.parry?.msLeft ?? 5000) + 100,
    });
    expect(afterStagger.parry?.phase).toBe('calm');
    expect(afterStagger.parry?.spec.counter).toEqual({ kind: 'same_number' });
  });
});

// ─── 3. Adventure World 5 Three-Way Finale Fork (5-5 / 5-5B / 5-5C) ──────────

describe('Adventure Mode World 5 Three-Way Finale Fork (5-5 / 5-5B / 5-5C)', () => {
  it('unlocks all 3 forked Finale Overlord nodes simultaneously after 5-4, renders dedicated briefings, and persists/migrates defeatedFinaleBosses', () => {
    // Locked before 5-4 is cleared
    const before54 = createSaveBefore('5-4');
    for (const id of FINALE_LEVEL_IDS) {
      expect(getLockReason(before54, getLevel(id))).not.toBeNull();
    }

    // All 3 forked Overlord nodes unlock simultaneously once 5-4 is cleared
    const save55 = createSaveBefore('5-5');
    for (const id of FINALE_LEVEL_IDS) {
      expect(getLockReason(save55, getLevel(id))).toBeNull();
    }
    expect(hasClearedAnyFinaleBoss(save55)).toBe(false);

    // Each forked node opens its own dedicated Overlord briefing (no legacy single-node 3-boss switcher)
    const expectedByNode: [string, FinaleBossSlug, string][] = [
      ['5-5', 'all-the-brains', 'All the Brains'],
      ['5-5B', 'nebula-tri-hydra', 'Nebula Tri-Hydra'],
      ['5-5C', 'chrono-architect-zero', 'Chrono-Architect Zero'],
    ];
    for (const [levelId, slug, enemyName] of expectedByNode) {
      const onPlay = jest.fn();
      const screen = render(
        wrap(
          React.createElement(LevelPreview, {
            level: getLevel(levelId),
            save: save55,
            onClose: jest.fn(),
            onPlay,
            onSelectFighter: jest.fn(),
            onSelectCharm: jest.fn(),
            onShowMechanic: jest.fn(),
          })
        )
      );

      expect(screen.queryByTestId('finale-boss-selector')).toBeNull();
      fireEvent.press(screen.getByTestId('preview-tab-enemy'));
      expect(screen.getByTestId('finale-overlord-banner')).toBeTruthy();
      expect(screen.getByTestId('finale-overlords-progress')).toBeTruthy();

      fireEvent.press(screen.getByTestId('preview-play'));
      expect(onPlay).toHaveBeenCalledTimes(1);
      const launchedLevel = onPlay.mock.calls[0][0];
      expect(launchedLevel.id).toBe(levelId);
      expect(launchedLevel.finaleBossSlug).toBe(slug);
      expect(launchedLevel.foes[0].enemy).toBe(enemyName);
      screen.unmount();
    }

    // Defeating ANY forked Overlord first (e.g. 5-5C Chrono-Architect Zero) counts as clearing a finale boss
    const afterChrono = applyLevelResult(save55, getLevel('5-5C'), 3, 250).save;
    expect(hasClearedAnyFinaleBoss(afterChrono)).toBe(true);
    expect(afterChrono.stars['5-5C']).toBe(3);
    expect(afterChrono.stars['5-5']).toBeUndefined();
    expect(afterChrono.defeatedFinaleBosses).toEqual(['chrono-architect-zero']);

    // Clearing all 3 Overlords tracks all 3 slugs & all 3 node star counts
    let prog = save55;
    for (const slug of ADVENTURE_FINALE_BOSS_SLUGS) {
      const bossLvl = resolveAdventureFinaleLevel(getLevel('5-5'), slug);
      const res = applyLevelResult(prog, bossLvl, 3, 250);
      prog = res.save;
    }
    expect(prog.defeatedFinaleBosses).toEqual([...FINALE_BOSS_SLUGS]);
    expect(prog.stars['5-5']).toBe(3);
    expect(prog.stars['5-5B']).toBe(3);
    expect(prog.stars['5-5C']).toBe(3);

    // Pre-fork save migration: legacy save with 5-5 cleared + chrono-architect-zero in defeatedFinaleBosses
    // strips bogus slugs, deduplicates, and backfills stars['5-5C'] = 1 without leaking star-3 cosmetics
    const { cosmeticsForAdventureStar } = jest.requireActual('@/rig/cosmeticUnlocks') as typeof import('@/rig/cosmeticUnlocks');
    const chronoStar3 = cosmeticsForAdventureStar('5-5C', 3);
    const legacySave = {
      ...save55,
      stars: { ...save55.stars, '5-5': 3 },
      defeatedFinaleBosses: [
        'all-the-brains',
        'bogus-slug' as unknown as 'all-the-brains',
        'chrono-architect-zero',
        'all-the-brains',
      ],
    };
    const hydrated = hydrateAdventureSave(legacySave);
    expect(hydrated?.defeatedFinaleBosses).toEqual(['all-the-brains', 'chrono-architect-zero']);
    expect(hydrated?.stars['5-5']).toBeGreaterThanOrEqual(3);
    expect(hydrated?.clearedLevels).toContain('5-5C');
    expect(hydrated?.stars['5-5B']).toBeUndefined();
    for (const k of chronoStar3) {
      expect(hydrated?.unlockedCosmetics ?? []).not.toContain(k);
    }

    // Legacy save that ALREADY owned Chrono's star-3 cosmetic migrates cleanly to full always-on challenges on 5-5C
    const hydrated3Star = hydrateAdventureSave({
      ...legacySave,
      unlockedCosmetics: [...(legacySave.unlockedCosmetics ?? []), ...chronoStar3],
    });
    expect(hydrated3Star?.stars['5-5C']).toBeGreaterThanOrEqual(3);
  });

  it('awards each forked Finale Overlord node (5-5 / 5-5B / 5-5C) its exact 3 signature cosmetics 1:1', () => {
    const { cosmeticsForAdventureLevel, cosmeticsForFinaleBoss } = jest.requireActual(
      '@/rig/cosmeticUnlocks'
    ) as typeof import('@/rig/cosmeticUnlocks');
    const brainsKeys = cosmeticsForFinaleBoss('all-the-brains');
    const hydraKeys = cosmeticsForFinaleBoss('nebula-tri-hydra');
    const chronoKeys = cosmeticsForFinaleBoss('chrono-architect-zero');
    expect(brainsKeys).toHaveLength(3);
    expect(cosmeticsForAdventureLevel('5-5')).toEqual(brainsKeys);
    expect(cosmeticsForAdventureLevel('5-5B')).toEqual(hydraKeys);
    expect(cosmeticsForAdventureLevel('5-5C')).toEqual(chronoKeys);

    // 1. Beat All the Brains (5-5) with 3★ -> only All the Brains' cosmetics are unlocked
    let prog = createSaveBefore('5-5');
    prog = applyLevelResult(prog, getLevel('5-5'), 3, 250).save;
    for (const k of brainsKeys) expect(prog.unlockedCosmetics).toContain(k);
    for (const k of [...hydraKeys, ...chronoKeys]) expect(prog.unlockedCosmetics ?? []).not.toContain(k);

    // 2. Beat Nebula Tri-Hydra (5-5B) Main Objective only (0 challenge stars) -> only its clear cosmetics (star 1+2) unlock; bonus star-3 cosmetic stays locked until a Challenge is cleared
    const res = applyLevelResult(prog, getLevel('5-5B'), 0, 250, undefined, { cleared: true });
    prog = res.save;
    const hydraClear = [
      ...cosmeticsForFinaleBoss('nebula-tri-hydra', 1),
      ...cosmeticsForFinaleBoss('nebula-tri-hydra', 2),
    ];
    const hydraStar3 = cosmeticsForFinaleBoss('nebula-tri-hydra', 3);
    expect(hydraClear.length).toBeGreaterThan(0);
    for (const k of hydraClear) expect(prog.unlockedCosmetics).toContain(k);
    for (const k of hydraStar3) expect(prog.unlockedCosmetics ?? []).not.toContain(k);
    expect(res.unlocks.filter(u => u.kind === 'cosmetic').map(u => (u as { id: string }).id).sort()).toEqual(
      [...hydraClear].sort()
    );
    for (const k of chronoKeys) expect(prog.unlockedCosmetics ?? []).not.toContain(k);
    // Completing an Optional Challenge on 5-5B then grants its star-3 signature cosmetic
    const resBonus = applyLevelResult(prog, getLevel('5-5B'), 2, 250);
    for (const k of hydraStar3) expect(resBonus.save.unlockedCosmetics).toContain(k);
  });

  it('wires the 3 generated NB3 intro diorama plates into StoryIntro backdrops', () => {
    for (const beat of STORY.welcome) {
      expect(beat.nb3SceneKey).toBeDefined();
      expect(getStoryIntroBackdrop(beat.nb3SceneKey)).toBeTruthy();
    }
  });
});

// ─── 4. Starfall Summit 3-Boss Finale & Floor-1 Telegraphing ─────────────────

describe('Starfall Summit 3-Boss Finale & Floor-1 Telegraphing', () => {
  it('deterministically rolls all 3 Finale Overlords across seeds and rotates Acts 1→2→3 without repeat', () => {
    expect(SUMMIT_FINALE_BOSS_SLUGS).toEqual([...FINALE_BOSS_SLUGS]);

    const rolledAcrossSeeds = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const m1 = generateActMap(1, seed * 1337, 0);
      const m2 = generateActMap(1, seed * 1337, 0);
      expect(m1.bossSlug).toBe(m2.bossSlug);
      expect(m1.bossSlug).toBeDefined();
      const slug = m1.bossSlug as FinaleBossSlug;
      expect(FINALE_BOSS_SLUGS).toContain(slug);
      expect(m1.bossArchetype).toBe(FINALE_BOSS_PROFILES[slug].archetype);
      expect(m1.bossPrepHint).toBe(FINALE_BOSS_PROFILES[slug].prepHint);
      rolledAcrossSeeds.add(slug);
    }
    expect(rolledAcrossSeeds.size).toBe(3);

    // Acts 1 -> 2 -> 3 rotation visits all 3 Overlords with zero duplicates
    let run = createSpireRun('Orange Tabby', 0, 7777);
    const act1Boss = run.map.bossSlug!;
    run = advanceToNextAct(run);
    const act2Boss = run.map.bossSlug!;
    run = advanceToNextAct(run);
    const act3Boss = run.map.bossSlug!;
    expect(new Set([act1Boss, act2Boss, act3Boss]).size).toBe(3);

    // Every Summit Overlord carries scaled parry + dimensions + prepHint
    for (const slug of FINALE_BOSS_SLUGS) {
      expect(FINALE_BOSS_PARRIES[slug]).toBeDefined();
      expect(FINALE_BOSS_DIMENSIONS[slug]).toBeDefined();
    }
    const bossEnc = generateSpireEncounter({
      act: 1,
      row: 8,
      kind: 'boss',
      ascension: 0,
      rng: createRng(42),
      id: 'test-boss-enc',
    });
    expect(bossEnc.finaleBossSlug).toBeDefined();
    expect(bossEnc.prepHint).toBeTruthy();
    expect(bossEnc.bossArchetype).toBeTruthy();
  });

  it('telegraphs the Summit Finale Overlord from Floor 1 on SpireMap, SpireHeader, and SpireEncounterPreview', () => {
    const run = createSpireRun('Corgi', 0, 4242);
    const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
    expect(bossNode.encounter?.finaleBossSlug).toBe(run.map.bossSlug);

    // SpireMap renders Floor-1 Peak Overlord forecast banner & prep hint inside Boss Modal
    const mapView = render(
      wrap(
        React.createElement(SpireMap, {
          run,
          onSelectNode: jest.fn(),
        })
      )
    );
    expect(mapView.getByTestId('spire-map-boss-forecast')).toBeTruthy();
    expect(mapView.getAllByText(run.map.bossName).length).toBeGreaterThanOrEqual(1);
    fireEvent.press(mapView.getByTestId('spire-map-boss-forecast'));
    expect(mapView.getByTestId('spire-map-boss-prep-card')).toBeTruthy();
    mapView.unmount();

    // SpireHeader renders persistent Peak Overlord Crest
    const headerView = render(
      wrap(
        React.createElement(SpireHeader, {
          run,
          onOpenBuild: jest.fn(),
        })
      )
    );
    expect(headerView.getByTestId('spire-header-boss-crest')).toBeTruthy();
    headerView.unmount();

    // SpireEncounterPreview renders Overlord Strategy prep card for Finale Bosses
    const previewView = render(
      wrap(
        React.createElement(SpireEncounterPreview, {
          run,
          encounter: bossNode.encounter!,
          onFight: jest.fn(),
          onInspectBuild: jest.fn(),
        })
      )
    );
    expect(previewView.getByTestId('spire-preview-overlord-prep')).toBeTruthy();
    previewView.unmount();
  });

  it('completes headless simulateSpireClimb cleanly against all 3 Summit Finale Overlords', () => {
    const seenBossNames = new Set<string>();
    for (let seed = 10; seed < 50 && seenBossNames.size < 3; seed++) {
      const m = generateActMap(1, seed, 0);
      if (seenBossNames.has(m.bossName)) continue;
      seenBossNames.add(m.bossName);
      const sim = simulateSpireClimb({
        fighter: 'Orange Tabby',
        ascension: 0,
        seed,
        bot: BOTS.expert,
        maxAct: 1,
      });
      expect(sim.battles.length).toBeGreaterThan(0);
      expect(['victory', 'defeat']).toContain(sim.run.phase);
    }
    expect(seenBossNames.size).toBe(3);
  }, 30_000);
});

// ─── 5. Alien Invasion StoryIntro & Campaign Ending ──────────────────────────

describe('Alien Invasion Cold-Open (StoryIntro) & Campaign Ending (StoryEndingModal)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });
  afterEach(() => {
    act(() => {
      jest.clearAllTimers();
    });
    jest.useRealTimers();
  });

  it('plays all 3 UFO Alien Invasion beats, supports Pause/Skip & NB3 backdrop registry, and renders All the Brains ending', () => {
    expect(STORY.welcome).toHaveLength(3);
    expect(STORY_ENDING_BEATS).toHaveLength(3);

    // Optional NB3 diorama plate registry hooks cleanly (the 3 generated plates ship by default)
    const plateKeys = ['intro-abduction', 'intro-keys', 'intro-hero'] as const;
    const shippedPlates = plateKeys.map(k => getStoryIntroBackdrop(k));
    for (const plate of shippedPlates) expect(plate).toBeTruthy();
    const mockPlate = { uri: 'intro-abduction.webp' };
    registerStoryIntroBackdrop('intro-abduction', mockPlate);
    expect(getStoryIntroBackdrop('intro-abduction')).toBe(mockPlate);

    // With plates: each beat plays its plate alone — zero duplicated saucers, pods, aliens or heroes on top
    const plated = render(
      wrap(React.createElement(StoryIntro, { fighter: 'Orange Tabby', onDone: jest.fn() }))
    );
    const avatarCount = () =>
      plated.queryAllByLabelText(/^(enemy|fighter)-avatar-/).length;
    expect(plated.getByTestId('story-plate-abduction')).toBeTruthy();
    expect(plated.queryByTestId('story-ufo-0')).toBeNull();
    expect(plated.queryByTestId(`story-captive-${STORY_CAPTIVE_FRIENDS[0]}`)).toBeNull();
    expect(avatarCount()).toBe(0);
    fireEvent.press(plated.getByTestId('story-next'));
    expect(plated.getByTestId('story-plate-keys')).toBeTruthy();
    expect(plated.queryByTestId('story-brain-melt-cards')).toBeNull();
    expect(avatarCount()).toBe(0);
    fireEvent.press(plated.getByTestId('story-next'));
    expect(plated.getByTestId('story-plate-hero')).toBeTruthy();
    expect(plated.queryByTestId('story-scout-bloop')).toBeNull();
    expect(avatarCount()).toBe(0);
    plated.unmount();

    // Without plates: the hand-built fallback actor scenes play instead
    for (const k of plateKeys) registerStoryIntroBackdrop(k, null);
    const onDone = jest.fn();
    const intro = render(
      wrap(React.createElement(StoryIntro, { fighter: 'Orange Tabby', onDone }))
    );

    // Beat 1: UFO saucers + shocked hero + 5 Claw-Pod captives
    expect(intro.getByTestId('story-ufo-0')).toBeTruthy();
    expect(intro.getByTestId('story-ufo-1')).toBeTruthy();
    expect(intro.getByTestId('story-hero-shock')).toBeTruthy();
    for (const friend of STORY_CAPTIVE_FRIENDS) {
      expect(intro.getByTestId(`story-captive-${friend}`)).toBeTruthy();
    }

    // Beat 2: 3-card Brain-Melt Discovery
    fireEvent.press(intro.getByTestId('story-next'));
    expect(intro.getByTestId('story-brain-melt-cards')).toBeTruthy();
    expect(intro.getByText(STORY.welcome[1].title)).toBeTruthy();

    // Beat 3: Hero Rally vs Scout Bloop -> Let's go!
    fireEvent.press(intro.getByTestId('story-next'));
    expect(intro.getByTestId('story-scout-bloop')).toBeTruthy();
    expect(intro.getByText('Let’s go!')).toBeTruthy();

    fireEvent.press(intro.getByTestId('story-next'));
    expect(onDone).toHaveBeenCalledTimes(1);
    intro.unmount();
    plateKeys.forEach((k, i) => registerStoryIntroBackdrop(k, shippedPlates[i]));

    // Campaign Ending Modal features All the Brains & alien victory celebration
    const ending = render(
      wrap(
        React.createElement(StoryEndingModal, {
          visible: true,
          save: createMaxedSave(),
          onDone: jest.fn(),
          onOpenSummit: jest.fn(),
        })
      )
    );
    expect(ending.getByTestId('story-ending-modal')).toBeTruthy();
    expect(ending.getByLabelText('enemy-avatar-All the Brains-all-the-brains')).toBeTruthy();
    expect(ending.getByText(STORY_ENDING_BEATS[0].title)).toBeTruthy();
    ending.unmount();
  });
});
