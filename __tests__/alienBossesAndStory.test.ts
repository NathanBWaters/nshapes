/**
 * Verification suite for the Alien Invasion overhaul: 78-Alien Roster parity,
 * 3 Slay-the-Spire Finale Overlords, World 5 3-way fork, Starfall Summit rotation, and Story intro/ending.
 */
import fs from 'fs';
import path from 'path';
import React from 'react';
import { act, fireEvent, render } from '@testing-library/react-native';
import type { Card } from '@/types';
import type { FinaleBossSlug } from '@/adventure/types';
import { ALIEN_ROSTER, FINALE_BOSS_PROFILES, FINALE_BOSS_SLUGS, resolveAlienSlug, resolveCanonicalEnemyName } from '@/utils/alienRoster';
import { LEGACY_ENEMY_ALIASES, createEnemy, getEnemyNames, getRandomEnemies, isEnemyRegistered, resolveEnemyRegistryName } from '@/utils/enemyFactory';
import { ALL_THE_BRAINS_CONFIG, classifyBrainwavePattern, createAllTheBrains } from '@/utils/enemies/tier4/allTheBrains';
import { createHydraHead, createNebulaTriHydra, createTheHydra } from '@/utils/enemies/tier4/theHydra';
import { CHRONO_ZERO_CONFIG, createChronoArchitectZero } from '@/utils/enemies/tier4/chronoArchitectZero';
import { createFoe, foeDisplay } from '@/adventure/data/foes';
import { ADVENTURE_FINALE_BOSS_SLUGS, FINALE_LEVEL_IDS, LEVELS, PRACTICE_LEVELS, getFinaleBossLevel, getLevel, resolveAdventureFinaleLevel } from '@/adventure/data/levels';
import { FINALE_BOSS_DIMENSIONS, HYDRA_HEAD_DIMENSIONS } from '@/adventure/data/dimensions';
import { FINALE_BOSS_PARRIES } from '@/adventure/data/parry';
import { STORY, STORY_CAPTIVE_FRIENDS, STORY_ENDING_BEATS, getStoryIntroBackdrop, registerStoryIntroBackdrop } from '@/adventure/data/story';
import { createRun, runReducer } from '@/adventure/engine/run';
import { perfectWindowBounds } from '@/adventure/engine/parry';
import { allSets, isSelectable } from '@/adventure/engine/sets';
import { BOTS } from '@/adventure/engine/bot';
import { applyLevelResult, createMaxedSave, createSaveBefore, getLockReason, hasClearedAnyFinaleBoss } from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import LevelPreview from '@/adventure/components/LevelPreview';
import StoryIntro from '@/adventure/components/StoryIntro';
import StoryEndingModal from '@/adventure/components/StoryEndingModal';
import { SUMMIT_FINALE_BOSS_SLUGS, generateSpireEncounter } from '@/spire/data/encounters';
import { createRng } from '@/adventure/engine/rng';
import { generateActMap } from '@/spire/engine/mapGen';
import { advanceToNextAct, createSpireRun } from '@/spire/engine/runState';
import { simulateSpireClimb } from '@/spire/engine/bot';
import SpireMap from '@/spire/components/SpireMap';
import SpireHeader from '@/spire/components/SpireHeader';
import SpireEncounterPreview from '@/spire/components/SpireEncounterPreview';
import { plainRewards } from './testUtils/adventureFight';
import { mkCard } from './testUtils/audioFxTestHarness';
import { wrapSafeArea } from './testUtils/mockPresets';

jest.mock('@/components/fighters', () => require('./testUtils/mockPresets').mockFighterView());
jest.mock('@/components/enemies', () => {
  const ReactActual = require('react');
  const { View } = require('react-native');
  return {
    EnemyAvatar: ({ testID, enemy }: { testID?: string; enemy?: { name?: string; alienSlug?: string } }) =>
      ReactActual.createElement(View, { testID, accessibilityLabel: `enemy-avatar-${enemy?.name ?? 'foe'}-${enemy?.alienSlug ?? ''}` }),
  };
});
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView());
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());

const card = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra: Partial<Card> = {}): Card =>
  mkCard(id, shape, color, number, { background: undefined, ...extra });
const renderWrapped = <P extends object>(Comp: React.ComponentType<P>, props: P) => render(wrapSafeArea(React.createElement(Comp, props)));
const expectCosmetics = (owned: readonly string[] | undefined, has: readonly string[], lacks: readonly string[]) => {
  for (const k of has) expect(owned).toContain(k);
  for (const k of lacks) expect(owned ?? []).not.toContain(k);
};

const makeRichBoard = (): Card[] => [
  card('c0', 'oval', 'red', 1), card('c1', 'diamond', 'green', 2), card('c2', 'squiggle', 'purple', 3),
  card('c3', 'oval', 'red', 2), card('c4', 'diamond', 'red', 1), card('c5', 'squiggle', 'red', 3),
  card('c6', 'oval', 'green', 1), card('c7', 'diamond', 'green', 2), card('c8', 'squiggle', 'green', 3),
  card('c9', 'oval', 'red', 3), card('c10', 'oval', 'green', 2), card('c11', 'oval', 'purple', 1),
];

describe('78-Alien Roster Parity & Legacy Alias Resolution', () => {
  it('matches docs/alien-roster-manifest.json 1:1 across all 78 aliens and 3 Finale Overlords', () => {
    const manifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'docs/alien-roster-manifest.json'), 'utf8')) as {
      enemies: { slug: string; alienName: string; legacyKey: string; taunt: string; isFinaleBoss: boolean }[];
    };
    expect([manifest.enemies.length, ALIEN_ROSTER.length]).toEqual([78, 78]);
    const runtimeBySlug = new Map(ALIEN_ROSTER.map(e => [e.slug, e]));
    for (const m of manifest.enemies) {
      expect(runtimeBySlug.get(m.slug)).toMatchObject({ alienName: m.alienName, legacyKey: m.legacyKey, taunt: m.taunt, isFinaleBoss: Boolean(m.isFinaleBoss) });
    }
    expect(manifest.enemies.filter(e => e.isFinaleBoss).map(e => e.slug).sort()).toEqual([...FINALE_BOSS_SLUGS].sort());

    const validSlugs = new Set(ALIEN_ROSTER.map(e => e.slug));
    for (const level of [...LEVELS, ...PRACTICE_LEVELS]) {
      for (const foe of level.foes) {
        if (foe.enemy === 'Dummy' || foe.name === 'Training Dummy') continue;
        expect([Boolean(foe.alienSlug && validSlugs.has(foe.alienSlug)), foe.name ?? foe.enemy]).toEqual([true, runtimeBySlug.get(foe.alienSlug!)!.alienName]);
      }
    }
  });

  it('resolves legacy animal names and alien slugs cleanly via LEGACY_ENEMY_ALIASES, enemyFactory, and createFoe', () => {
    const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
    expect(LEGACY_ENEMY_ALIASES).toMatchObject({
      'Dozy Bunny': 'Scout Bloop', 'Iron Shell': 'Commander Clank-Dome', 'The Hydra': 'Nebula Tri-Hydra',
      'Masked Bandit': 'Inspector Shush-Lens', 'Trap Weaver': 'Dr. Web-Plunger',
      'Ancient Dragon': 'Arch-Psychic Draconis', "Kraken's Grasp": 'Admiral Tentacortex',
    });

    const legacyLookups: [string, string, string][] = [
      ['Iron Shell', 'Commander Clank-Dome', 'commander-clank-dome'], ['The Hydra', 'Nebula Tri-Hydra', 'nebula-tri-hydra'],
      ['Greedy Squirrel', 'Hoard-Bot', 'hoard-bot'], ['Junk Rat', 'Junk-Worm', 'junk-worm'], ['Sunny Gecko', 'Flip-Blink', 'flip-blink'],
      ['Golden Mole', 'Bling-Digger', 'bling-digger'], ['Masked Bandit', 'Inspector Shush-Lens', 'inspector-shush-lens'],
      ['Trap Weaver', 'Dr. Web-Plunger', 'dr-web-plunger'], ['Ancient Dragon', 'Arch-Psychic Draconis', 'arch-psychic-draconis'],
      ["Kraken's Grasp", 'Admiral Tentacortex', 'admiral-tentacortex'], ['all-the-brains', 'All the Brains', 'all-the-brains'],
      ['nebula-tri-hydra', 'Nebula Tri-Hydra', 'nebula-tri-hydra'], ['chrono-architect-zero', 'Chrono-Architect Zero', 'chrono-architect-zero'],
    ];
    for (const [lookup, name, slug] of legacyLookups) {
      expect([isEnemyRegistered(lookup), resolveEnemyRegistryName(lookup)]).toEqual([true, name]);
      expect(createEnemy(lookup)).toMatchObject({ name, alienSlug: slug });
    }

    for (const [phase, label] of [[1, 'Head I'], [2, 'Head II'], [3, 'Head III']] as const) {
      const spec = { enemy: `The Hydra#${phase}`, name: 'The Hydra', hp: 1000 };
      const f = createFoe(spec);
      expect([f.foe.name, f.foe.alienSlug, foeDisplay(spec).alienSlug, f.foe.description.includes(label)]).toEqual(['Nebula Tri-Hydra', 'nebula-tri-hydra', 'nebula-tri-hydra', true]);
    }

    expect([resolveCanonicalEnemyName('Dozy Bunny'), resolveAlienSlug('Dozy Bunny')]).toEqual(['Scout Bloop', 'scout-bloop']);
    const tier4Excluded = getRandomEnemies(4, 10, ['The Hydra', 'Ancient Dragon']).map(e => e.name);
    expect([tier4Excluded.includes('Nebula Tri-Hydra'), tier4Excluded.includes('Arch-Psychic Draconis')]).toEqual([false, false]);
    expect(getEnemyNames()).toEqual(expect.arrayContaining(['All the Brains', 'Nebula Tri-Hydra', 'Chrono-Architect Zero']));
    expect(warnSpy).not.toHaveBeenCalled();
    warnSpy.mockRestore();
  });
});

describe('Finale Overlord 1: All the Brains', () => {
  it('spawns 3-card Synapse Chains, triggers Brain-Melt Overload (×2.5 + 6s Stagger) when all 3 clear, and jolts -1♥ on expiry', () => {
    const boss = createAllTheBrains();
    const board = makeRichBoard();
    expect(boss).toMatchObject({ name: 'All the Brains', alienSlug: 'all-the-brains', tier: 4 });
    expect(boss.onRoundStart(board).events.some(e => e.type === 'synapse_linked')).toBe(true);

    const mods = boss.getUIModifiers();
    expect(mods.synapseCardIds).toHaveLength(ALL_THE_BRAINS_CONFIG.synapseCount);
    expect(mods.bossPhaseBadge?.label).toMatch(/SYNAPSE/i);

    const synCards = board.filter(c => mods.synapseCardIds!.includes(c.id));
    expect(synCards).toHaveLength(3);
    const overload = boss.onValidMatch(synCards, board);
    expect([
      overload.pointsMultiplier >= ALL_THE_BRAINS_CONFIG.overloadMultiplier,
      overload.staggerMs, overload.events.some(e => e.type === 'synapse_overload'),
      (boss.getUIModifiers().synapseCardIds ?? []).length,
    ]).toEqual([true, ALL_THE_BRAINS_CONFIG.overloadStaggerMs, true, 0]);

    expect(boss.onTick(ALL_THE_BRAINS_CONFIG.synapseIntervalMs, board).events.some(e => e.type === 'synapse_linked')).toBe(true);
    expect(boss.getUIModifiers().synapseCardIds).toHaveLength(3);
    const expireTick = boss.onTick(ALL_THE_BRAINS_CONFIG.synapseDurationMs, board);
    expect([expireTick.healthDelta, expireTick.instantDeath, (boss.getUIModifiers().synapseCardIds ?? []).length]).toEqual([-1, false, 0]);
  });

  it('enforces Brainwave Audit (×0.75 + trait shift on repeated pattern vs ×1.25 Outsmart on fresh pattern)', () => {
    const boss = createAllTheBrains();
    const board = makeRichBoard();
    boss.onRoundStart(board);
    boss.onTick(ALL_THE_BRAINS_CONFIG.synapseDurationMs, board);

    const [sameColor1, sameColor2, allDiff] = [board.slice(3, 6), board.slice(6, 9), board.slice(0, 3)];
    expect([sameColor1, sameColor2, allDiff].map(classifyBrainwavePattern)).toEqual(['same_color', 'same_color', 'all_different']);
    expect(boss.onValidMatch(sameColor1, board).pointsMultiplier).toBe(1);
    const m2 = boss.onValidMatch(sameColor2, board);
    expect(m2.pointsMultiplier).toBeCloseTo(ALL_THE_BRAINS_CONFIG.auditDampenMultiplier, 4);
    expect((m2.cardModifications ?? []).length).toBeGreaterThanOrEqual(1);
    expect(boss.onValidMatch(allDiff, board).pointsMultiplier).toBeCloseTo(ALL_THE_BRAINS_CONFIG.outsmartMultiplier, 4);
  });

  it('wires Brain-Melt Overload Stagger & alternating Cerebral Override parry cleanly in live runReducer', () => {
    let state = createRun(getFinaleBossLevel('all-the-brains'), createMaxedSave(), { seed: 505 });
    expect(state.foe.alienSlug).toBe('all-the-brains');
    expect(state.parry?.spec).toMatchObject({ attackName: 'Cerebral Override', counter: { kind: 'all_different' }, alternateCounter: { kind: 'exact_same', count: 2 } });
    const synIds = state.foe.getUIModifiers().synapseCardIds ?? [];
    expect(synIds).toHaveLength(3);
    const synCards = state.board.filter(c => synIds.includes(c.id));
    state = runReducer(state, { type: 'MATCH', cards: synCards, rewards: plainRewards(synCards) });
    expect([state.parry?.phase, (state.parry?.msLeft ?? 0) >= ALL_THE_BRAINS_CONFIG.overloadStaggerMs]).toEqual(['staggered', true]);
  });
});

describe('Finale Overlord 2: Nebula Tri-Hydra', () => {
  it('upgrades The Hydra to Nebula Tri-Hydra while preserving 3-Head phases and legacy alias', () => {
    expect(createTheHydra()).toMatchObject({ name: 'Nebula Tri-Hydra', alienSlug: 'nebula-tri-hydra', legacyName: 'The Hydra' });
    expect(createNebulaTriHydra().name).toBe('Nebula Tri-Hydra');
    const heads = ([1, 2, 3] as const).map(n => createHydraHead(n));
    expect([heads[0].alienSlug, ...heads.map((h, i) => h.description.includes(['Head I', 'Head II', 'Head III'][i]))]).toEqual(['nebula-tri-hydra', true, true, true]);
    const advHydra = getFinaleBossLevel('nebula-tri-hydra');
    expect([advHydra.foes.map(f => f.hydraPhase), advHydra.foes.map(f => f.dimensions)]).toEqual([[1, 2, 3], [HYDRA_HEAD_DIMENSIONS[1], HYDRA_HEAD_DIMENSIONS[2], HYDRA_HEAD_DIMENSIONS[3]]]);
  });
});

describe('Finale Overlord 3: Chrono-Architect Zero', () => {
  it('swings HYPER-ERA ↔ STASIS-ERA, applies safe Temporal Ice (>=6 unlocked + valid Set), and releases Time-Shatter bursts', () => {
    const zero = createChronoArchitectZero();
    expect(zero).toMatchObject({ name: 'Chrono-Architect Zero', alienSlug: 'chrono-architect-zero', tier: 4 });

    let board = makeRichBoard();
    zero.onRoundStart(board);
    expect(zero.getUIModifiers()).toMatchObject({ timerSpeedMultiplier: CHRONO_ZERO_CONFIG.hyperClockMult, stasisClockFreeze: false, bossPhaseBadge: { label: 'HYPER-ERA' } });
    expect(zero.onValidMatch(board.slice(0, 3), board).pointsMultiplier).toBeCloseTo(CHRONO_ZERO_CONFIG.hyperDamageMult, 4);

    const toStasis = zero.onTick(CHRONO_ZERO_CONFIG.hyperDurationMs, board);
    const lockedMods = toStasis.cardModifications.filter(m => m.changes.locked === true);
    expect([toStasis.events.some(e => e.type === 'boss_phase_shift'), lockedMods.length >= 1 && lockedMods.length <= CHRONO_ZERO_CONFIG.maxTemporalIceCards]).toEqual([true, true]);

    const lockedIds = new Set(lockedMods.map(m => m.cardId));
    board = board.map(c => (lockedIds.has(c.id) ? { ...c, locked: true } : c));
    const unlocked = board.filter(isSelectable);
    const availableSets = allSets(unlocked, ['shape', 'color', 'number']);
    expect([unlocked.length >= CHRONO_ZERO_CONFIG.minUnlockedCards, availableSets.length >= 1]).toEqual([true, true]);
    expect(zero.getUIModifiers()).toMatchObject({ timerSpeedMultiplier: 0, stasisClockFreeze: true, bossPhaseBadge: { label: 'STASIS-ERA' } });
    expect([zero.onValidMatch(availableSets[0], board).cardModifications?.some(m => m.changes.locked === false), zero.onValidMatch(availableSets[0], board).pointsMultiplier]).toEqual([true, 1]);

    const toHyper = zero.onTick(CHRONO_ZERO_CONFIG.stasisDurationMs, board);
    expect(toHyper.events.some(e => e.type === 'boss_phase_shift')).toBe(true);
    expect(zero.getUIModifiers().bossPhaseBadge?.label).toMatch(/SHATTER/i);

    const detonate = zero.onValidMatch(availableSets[0], board);
    expect(detonate.pointsMultiplier).toBeCloseTo(2.5, 4);
    expect(detonate.timeDelta).toBeCloseTo(3, 4);
    expect(detonate.events.some(e => e.type === 'time_shatter')).toBe(true);
  });

  it('freezes fight clock in live runReducer during STASIS-ERA and steals +8s on Chrono-Paradox Perfect Parry', () => {
    let state = createRun(getFinaleBossLevel('chrono-architect-zero'), createMaxedSave(), { seed: 909 });
    expect(state.foe.alienSlug).toBe('chrono-architect-zero');
    expect(state.parry?.spec).toMatchObject({ attackName: 'Chrono-Paradox', perfectParryTimeStealSec: CHRONO_ZERO_CONFIG.perfectParryTimeStealSec });

    for (let i = 0; i < 15; i++) state = runReducer(state, { type: 'TICK', ms: 1000 });
    expect(state.foe.getUIModifiers().stasisClockFreeze).toBe(true);

    const [frozenTime, savedParry] = [state.timeLeft, state.parry];
    const afterFreeze = runReducer({ ...state, parry: null }, { type: 'TICK', ms: 3000 });
    expect(afterFreeze.timeLeft).toBe(frozenTime);
    state = { ...afterFreeze, parry: savedParry };

    const diff2Set: [Card, Card, Card] = [card('p0', 'oval', 'red', 1), card('p1', 'diamond', 'green', 1), card('p2', 'squiggle', 'purple', 1)];
    const windup = { ...state.parry!, phase: 'windup' as const, durationMs: state.parry!.spec.windupMs, msLeft: 0 };
    const bounds = perfectWindowBounds(windup);
    const primed = { ...state, board: [...diff2Set, ...state.board.slice(3)], timeLeft: 80, parry: { ...windup, msLeft: Math.round(windup.durationMs * (1 - (bounds.startPct + bounds.endPct) / 2)) } };
    const afterParry = runReducer(primed, { type: 'MATCH', cards: diff2Set, rewards: plainRewards(diff2Set) });
    expect([afterParry.parry?.phase, afterParry.parry?.perfectParries, afterParry.timeLeft! >= 80 + CHRONO_ZERO_CONFIG.perfectParryTimeStealSec]).toEqual(['staggered', 1, true]);

    const afterStagger = runReducer(afterParry, { type: 'TICK', ms: (afterParry.parry?.msLeft ?? 5000) + 100 });
    expect([afterStagger.parry?.phase, afterStagger.parry?.spec.counter]).toEqual(['calm', { kind: 'same_number' }]);
  });
});

describe('Adventure Mode World 5 Three-Way Finale Fork (5-5 / 5-5B / 5-5C)', () => {
  it('unlocks all 3 forked Finale Overlord nodes simultaneously after 5-4, renders dedicated briefings, and persists/migrates defeatedFinaleBosses', () => {
    const [before54, save55] = [createSaveBefore('5-4'), createSaveBefore('5-5')];
    for (const id of FINALE_LEVEL_IDS) expect([getLockReason(before54, getLevel(id)) !== null, getLockReason(save55, getLevel(id))]).toEqual([true, null]);
    expect(hasClearedAnyFinaleBoss(save55)).toBe(false);

    for (const [levelId, slug, enemyName] of [['5-5', 'all-the-brains', 'All the Brains'], ['5-5B', 'nebula-tri-hydra', 'Nebula Tri-Hydra'], ['5-5C', 'chrono-architect-zero', 'Chrono-Architect Zero']] as [string, FinaleBossSlug, string][]) {
      const onPlay = jest.fn();
      const screen = renderWrapped(LevelPreview, { level: getLevel(levelId), save: save55, onClose: jest.fn(), onPlay, onSelectFighter: jest.fn(), onSelectCharm: jest.fn(), onShowMechanic: jest.fn() });
      expect(screen.queryByTestId('finale-boss-selector')).toBeNull();
      fireEvent.press(screen.getByTestId('preview-tab-enemy'));
      expect([Boolean(screen.getByTestId('finale-overlord-banner')), Boolean(screen.getByTestId('finale-overlords-progress'))]).toEqual([true, true]);
      fireEvent.press(screen.getByTestId('preview-play'));
      expect(onPlay).toHaveBeenCalledTimes(1);
      expect(onPlay.mock.calls[0][0]).toMatchObject({ id: levelId, finaleBossSlug: slug });
      expect(onPlay.mock.calls[0][0].foes[0].enemy).toBe(enemyName);
      screen.unmount();
    }

    const afterChrono = applyLevelResult(save55, getLevel('5-5C'), 3, 250).save;
    expect([hasClearedAnyFinaleBoss(afterChrono), afterChrono.stars['5-5C'], afterChrono.stars['5-5'], afterChrono.defeatedFinaleBosses]).toEqual([true, 3, undefined, ['chrono-architect-zero']]);

    let prog = save55;
    for (const slug of ADVENTURE_FINALE_BOSS_SLUGS) prog = applyLevelResult(prog, resolveAdventureFinaleLevel(getLevel('5-5'), slug), 3, 250).save;
    expect([prog.defeatedFinaleBosses, prog.stars['5-5'], prog.stars['5-5B'], prog.stars['5-5C']]).toEqual([[...FINALE_BOSS_SLUGS], 3, 3, 3]);

    const { cosmeticsForAdventureStar } = jest.requireActual('@/rig/cosmeticUnlocks') as typeof import('@/rig/cosmeticUnlocks');
    const chronoStar3 = cosmeticsForAdventureStar('5-5C', 3);
    const legacySave = {
      ...save55, stars: { ...save55.stars, '5-5': 3 },
      defeatedFinaleBosses: ['all-the-brains', 'bogus-slug' as unknown as 'all-the-brains', 'chrono-architect-zero', 'all-the-brains'] as FinaleBossSlug[],
    };
    const hydrated = hydrateAdventureSave(legacySave);
    expect([hydrated?.defeatedFinaleBosses, (hydrated?.stars['5-5'] ?? 0) >= 3, hydrated?.clearedLevels?.includes('5-5C'), hydrated?.stars['5-5B']]).toEqual([['all-the-brains', 'chrono-architect-zero'], true, true, undefined]);
    expectCosmetics(hydrated?.unlockedCosmetics, [], chronoStar3);
    expect(hydrateAdventureSave({ ...legacySave, unlockedCosmetics: [...(legacySave.unlockedCosmetics ?? []), ...chronoStar3] })?.stars['5-5C']).toBeGreaterThanOrEqual(3);
  });

  it('awards each forked Finale Overlord node (5-5 / 5-5B / 5-5C) its exact 3 signature cosmetics 1:1', () => {
    const { cosmeticsForAdventureLevel, cosmeticsForFinaleBoss } = jest.requireActual('@/rig/cosmeticUnlocks') as typeof import('@/rig/cosmeticUnlocks');
    const [brainsKeys, hydraKeys, chronoKeys] = FINALE_BOSS_SLUGS.map(s => cosmeticsForFinaleBoss(s));
    expect([brainsKeys.length, cosmeticsForAdventureLevel('5-5'), cosmeticsForAdventureLevel('5-5B'), cosmeticsForAdventureLevel('5-5C')]).toEqual([3, brainsKeys, hydraKeys, chronoKeys]);

    let prog = applyLevelResult(createSaveBefore('5-5'), getLevel('5-5'), 3, 250).save;
    expectCosmetics(prog.unlockedCosmetics, brainsKeys, [...hydraKeys, ...chronoKeys]);

    const res = applyLevelResult(prog, getLevel('5-5B'), 0, 250, undefined, { cleared: true });
    prog = res.save;
    const hydraClear = [...cosmeticsForFinaleBoss('nebula-tri-hydra', 1), ...cosmeticsForFinaleBoss('nebula-tri-hydra', 2)];
    const hydraStar3 = cosmeticsForFinaleBoss('nebula-tri-hydra', 3);
    expect(hydraClear.length).toBeGreaterThan(0);
    expectCosmetics(prog.unlockedCosmetics, hydraClear, [...hydraStar3, ...chronoKeys]);
    expect(res.unlocks.filter(u => u.kind === 'cosmetic').map(u => (u as { id: string }).id).sort()).toEqual([...hydraClear].sort());
    expectCosmetics(applyLevelResult(prog, getLevel('5-5B'), 2, 250).save.unlockedCosmetics, hydraStar3, []);
  });

  it('wires the 3 generated NB3 intro diorama plates into StoryIntro backdrops', () => {
    for (const beat of STORY.welcome) expect([beat.nb3SceneKey !== undefined, Boolean(getStoryIntroBackdrop(beat.nb3SceneKey))]).toEqual([true, true]);
  });
});

describe('Starfall Summit 3-Boss Finale & Floor-1 Telegraphing', () => {
  it('deterministically rolls all 3 Finale Overlords across seeds and rotates Acts 1→2→3 without repeat', () => {
    expect(SUMMIT_FINALE_BOSS_SLUGS).toEqual([...FINALE_BOSS_SLUGS]);
    const rolled = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const [m1, m2] = [generateActMap(1, seed * 1337, 0), generateActMap(1, seed * 1337, 0)];
      const slug = m1.bossSlug as FinaleBossSlug;
      expect([m1.bossSlug, FINALE_BOSS_SLUGS.includes(slug), m1.bossArchetype, m1.bossPrepHint]).toEqual([m2.bossSlug, true, FINALE_BOSS_PROFILES[slug].archetype, FINALE_BOSS_PROFILES[slug].prepHint]);
      rolled.add(slug);
    }
    expect(rolled.size).toBe(3);

    const run1 = createSpireRun('Orange Tabby', 0, 7777);
    const run2 = advanceToNextAct(run1);
    const run3 = advanceToNextAct(run2);
    expect(new Set([run1.map.bossSlug!, run2.map.bossSlug!, run3.map.bossSlug!]).size).toBe(3);
    for (const slug of FINALE_BOSS_SLUGS) expect(Boolean(FINALE_BOSS_PARRIES[slug] && FINALE_BOSS_DIMENSIONS[slug])).toBe(true);
    const bossEnc = generateSpireEncounter({ act: 1, row: 8, kind: 'boss', ascension: 0, rng: createRng(42), id: 'test-boss-enc' });
    expect(Boolean(bossEnc.finaleBossSlug && bossEnc.prepHint && bossEnc.bossArchetype)).toBe(true);
  });

  it('telegraphs the Summit Finale Overlord from Floor 1 on SpireMap, SpireHeader, and SpireEncounterPreview', () => {
    const run = createSpireRun('Corgi', 0, 4242);
    const bossNode = run.map.nodes.find(n => n.kind === 'boss')!;
    expect(bossNode.encounter?.finaleBossSlug).toBe(run.map.bossSlug);

    const mapView = renderWrapped(SpireMap, { run, onSelectNode: jest.fn() });
    expect([Boolean(mapView.getByTestId('spire-map-boss-forecast')), mapView.getAllByText(run.map.bossName).length >= 1]).toEqual([true, true]);
    fireEvent.press(mapView.getByTestId('spire-map-boss-forecast'));
    expect(mapView.getByTestId('spire-map-boss-prep-card')).toBeTruthy();
    mapView.unmount();

    const headerView = renderWrapped(SpireHeader, { run, onOpenBuild: jest.fn() });
    expect(headerView.getByTestId('spire-header-boss-crest')).toBeTruthy();
    headerView.unmount();

    const previewView = renderWrapped(SpireEncounterPreview, { run, encounter: bossNode.encounter!, onFight: jest.fn(), onInspectBuild: jest.fn() });
    expect(previewView.getByTestId('spire-preview-overlord-prep')).toBeTruthy();
    previewView.unmount();
  });

  it('completes headless simulateSpireClimb cleanly against all 3 Summit Finale Overlords', () => {
    const seen = new Set<string>();
    for (let seed = 10; seed < 50 && seen.size < 3; seed++) {
      const m = generateActMap(1, seed, 0);
      if (seen.has(m.bossName)) continue;
      seen.add(m.bossName);
      const sim = simulateSpireClimb({ fighter: 'Orange Tabby', ascension: 0, seed, bot: BOTS.expert, maxAct: 1 });
      expect([sim.battles.length > 0, ['victory', 'defeat'].includes(sim.run.phase)]).toEqual([true, true]);
    }
    expect(seen.size).toBe(3);
  }, 30_000);
});

describe('Alien Invasion Cold-Open (StoryIntro) & Campaign Ending (StoryEndingModal)', () => {
  beforeEach(() => { jest.useFakeTimers(); });
  afterEach(() => { act(() => { jest.clearAllTimers(); }); jest.useRealTimers(); });

  it('plays all 3 UFO Alien Invasion beats, supports Pause/Skip & NB3 backdrop registry, and renders All the Brains ending', () => {
    expect([STORY.welcome.length, STORY_ENDING_BEATS.length]).toEqual([3, 3]);
    const plateKeys = ['intro-abduction', 'intro-keys', 'intro-hero'] as const;
    const shippedPlates = plateKeys.map(k => getStoryIntroBackdrop(k));
    for (const plate of shippedPlates) expect(plate).toBeTruthy();

    const mockPlate = { uri: 'intro-abduction.webp' };
    registerStoryIntroBackdrop('intro-abduction', mockPlate);
    expect(getStoryIntroBackdrop('intro-abduction')).toBe(mockPlate);

    const plated = renderWrapped(StoryIntro, { fighter: 'Orange Tabby', onDone: jest.fn() });
    const avatarCount = () => plated.queryAllByLabelText(/^(enemy|fighter)-avatar-/).length;
    for (const [plateId, absentId] of [['story-plate-abduction', 'story-ufo-0'], ['story-plate-keys', 'story-brain-melt-cards'], ['story-plate-hero', 'story-scout-bloop']] as const) {
      expect([Boolean(plated.getByTestId(plateId)), plated.queryByTestId(absentId), avatarCount()]).toEqual([true, null, 0]);
      if (plateId === 'story-plate-abduction') expect(plated.queryByTestId(`story-captive-${STORY_CAPTIVE_FRIENDS[0]}`)).toBeNull();
      if (plateId !== 'story-plate-hero') fireEvent.press(plated.getByTestId('story-next'));
    }
    plated.unmount();

    for (const k of plateKeys) registerStoryIntroBackdrop(k, null);
    const onDone = jest.fn();
    const intro = renderWrapped(StoryIntro, { fighter: 'Orange Tabby', onDone });
    expect([Boolean(intro.getByTestId('story-ufo-0')), Boolean(intro.getByTestId('story-ufo-1')), Boolean(intro.getByTestId('story-hero-shock'))]).toEqual([true, true, true]);
    for (const friend of STORY_CAPTIVE_FRIENDS) expect(intro.getByTestId(`story-captive-${friend}`)).toBeTruthy();
    fireEvent.press(intro.getByTestId('story-next'));
    expect([Boolean(intro.getByTestId('story-brain-melt-cards')), Boolean(intro.getByText(STORY.welcome[1].title))]).toEqual([true, true]);
    fireEvent.press(intro.getByTestId('story-next'));
    expect([Boolean(intro.getByTestId('story-scout-bloop')), Boolean(intro.getByText('Let’s go!'))]).toEqual([true, true]);
    fireEvent.press(intro.getByTestId('story-next'));
    expect(onDone).toHaveBeenCalledTimes(1);
    intro.unmount();
    plateKeys.forEach((k, i) => registerStoryIntroBackdrop(k, shippedPlates[i]));

    const ending = renderWrapped(StoryEndingModal, { visible: true, save: createMaxedSave(), onDone: jest.fn(), onOpenSummit: jest.fn() });
    expect([Boolean(ending.getByTestId('story-ending-modal')), Boolean(ending.getByLabelText('enemy-avatar-All the Brains-all-the-brains')), Boolean(ending.getByText(STORY_ENDING_BEATS[0].title))]).toEqual([true, true, true]);
    ending.unmount();
  });
});
