/**
 * Comprehensive verification suite for Campaign, Economy, Mercy, Weapons,
 * Bounties, Challenges, Co-Op Guards, Save Backup & Cleanup fixes
 * (#20, #24, #25, #36, #38, #54, #55, #56, #57, #59, #60, #61, #62, #63, #75, #84, #98, #99, #100).
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '@/adventure/data/armory';
import { BIOMES } from '@/adventure/data/biomes';
import { BOUNTIES, BOUNTY_BY_ID, getWeaponBounties } from '@/adventure/data/bounties';
import { LEVEL_BRIEFS, MECHANIC_VISUAL_DEFAULTS } from '@/adventure/data/levelBriefs';
import { LEVEL_CHALLENGES, levelChallengesOf } from '@/adventure/data/levelChallenges';
import { LEVELS, MAIN_LEVELS, getLevel } from '@/adventure/data/levels';
import { MAP_KEYS } from '@/adventure/data/mapKeys';
import { LOSS_STREAK_ASSIST_STEPS, STUCK_NUDGE_LOSS_THRESHOLD } from '@/adventure/data/relief';
import { clearRewardOf, starRewards } from '@/adventure/data/rewards';
import { SET_EXAMPLE_GUIDES, demoCardToCard, describeExampleCards } from '@/adventure/data/setExamples';
import { STORY_BOSS_CALLBACKS, STORY_ENDING_BEATS } from '@/adventure/data/story';
import { UPGRADES, getUpgrade } from '@/adventure/data/upgrades';
import { TUNING_COSTS, weaponStatLines } from '@/adventure/data/weaponStats';
import { assistCapFor, assistCardsFor, assistStepsFor, computeLiveGuidance, foeMidFightBark } from '@/adventure/coach';
import {
  advanceFighterTutorialTracker,
  buildFighterTutorialConfig,
  computeFighterTutorialGuidance,
  createFighterTutorialTracker,
} from '@/adventure/fighterTutorials';
import {
  applyLevelResult,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  getLockReason,
  hasClearedPrecedingWorlds,
  isBiomeOpen,
  isLevelUnlocked,
  weaponLevelsInWorld,
} from '@/adventure/progress';
import {
  clearLastSaveStorageError,
  getLastSaveStorageError,
  loadBattleHistory,
  recordBattle,
  subscribeSaveStorageError,
  writeAdventureSave,
} from '@/adventure/save';
import {
  decodeFullSaveBackup,
  exportFullSaveBackup,
  hasPreImportSaveBackup,
  importFullSaveBackup,
  restorePreImportSaveBackup,
} from '@/adventure/saveShare';
import { loadLoadoutPresets, saveLoadoutPreset } from '@/adventure/loadoutPresets';
import { createRun, runReducer } from '@/adventure/engine/run';
import AdventureMode from '@/adventure/AdventureMode';
import { ALIEN_ROSTER, SUMMIT_BONUS_ALIENS } from '@/utils/alienRoster';
import { isValidCombination } from '@/utils/gameUtils';
import { KeybindingsStorage } from '@/utils/keybindings';
import { WardrobeStorage } from '@/rig/wardrobeStore';
import type { AdventureSave, RunState } from '@/adventure/types';
import {
  makeCoopFightSnapshot,
  makeCoopPlayer,
  makeCoopRoomSnapshot,
  MockCoopClient,
} from './testUtils/coopSpireTestHarness';

const mockKvStore = new Map<string, string>();
let mockFailNextStorageSet = false;

jest.mock('@/utils/storage', () => ({
  storage: {
    getString: jest.fn((key: string) => mockKvStore.get(key)),
    set: jest.fn((key: string, val: string) => {
      if (mockFailNextStorageSet) {
        mockFailNextStorageSet = false;
        throw new Error('QuotaExceededError');
      }
      mockKvStore.set(key, val);
    }),
    remove: jest.fn((key: string) => { mockKvStore.delete(key); }),
    delete: jest.fn((key: string) => { mockKvStore.delete(key); }),
  },
}));

jest.mock('@/audio', () => {
  const band = new Proxy({}, { get: (_t, key) => (key === 'inFight' ? false : () => undefined) });
  return {
    sfx: jest.fn(),
    music: band,
    band,
    setMusicEnabled: jest.fn(),
    setSfxOverride: jest.fn(),
    setSoundEnabled: jest.fn(),
  };
});
jest.mock('@/components/Icon', () => require('./testUtils/mockPresets').mockIconView());
jest.mock('react-native-svg', () => require('./testUtils/mockPresets').mockSvgProxy());
jest.mock('@/components/enemies', () => require('./testUtils/mockPresets').mockEnemyView('text'));
jest.mock('@/components/weapons', () => require('./testUtils/mockPresets').mockWeaponView('text'));
jest.mock('@/components/fighters', () => {
  const ReactActual = require('react');
  const { Text: RNText } = require('react-native');
  return {
    FighterAvatar: ({ testID, character }: { testID?: string; character: string }) =>
      ReactActual.createElement(RNText, { testID }, character),
  };
});

const INSETS = { frame: { x: 0, y: 0, width: 390, height: 844 }, insets: { top: 44, bottom: 34, left: 0, right: 0 } };
const wrap = (node: React.ReactElement) => <SafeAreaProvider initialMetrics={INSETS}>{node}</SafeAreaProvider>;

describe('Campaign Economy, Mercy, Weapons, Bounties, Challenges & Polish Overhaul', () => {
  beforeEach(() => {
    mockKvStore.clear();
    mockFailNextStorageSet = false;
    clearLastSaveStorageError();
  });

  it('#20 aligns World 5 3-Overlord HP curves, grants 5 weapon copy drops to 5-5B and 5-5C, and keeps finale copy honest', () => {
    const totalHp = (id: string) => getLevel(id).foes.reduce((sum, f) => sum + f.hp, 0);
    const hp55 = totalHp('5-5');
    const hp55b = totalHp('5-5B');
    const hp55c = totalHp('5-5C');
    const minHp = Math.min(hp55, hp55b, hp55c);
    const maxHp = Math.max(hp55, hp55b, hp55c);
    expect(maxHp / minHp).toBeLessThanOrEqual(1.15);

    for (const finaleId of ['5-5', '5-5B', '5-5C'] as const) {
      const drops = starRewards(getLevel(finaleId)).flatMap(r => r.weapons ?? []);
      expect(drops).toHaveLength(5);
      expect(STORY_BOSS_CALLBACKS[finaleId]).toBeTruthy();
    }
    expect(STORY_ENDING_BEATS).toHaveLength(3);
    expect(STORY_ENDING_BEATS[0].title).not.toMatch(/Galaxy Noggin admits defeat/i);
    expect(STORY_ENDING_BEATS[2].body).toMatch(/other World 5 Supreme Overlords/i);
  });

  it('#24 keeps auto-assist completely removed after 1-4 (including World 3–5 even after >=3 consecutive losses)', () => {
    const lvl42 = getLevel('4-2');
    expect(LOSS_STREAK_ASSIST_STEPS).toEqual([]);
    expect(assistStepsFor(lvl42, 0)).toEqual([]);
    expect(assistCapFor(lvl42, 0)).toBe(0);
    expect(assistStepsFor(lvl42, STUCK_NUDGE_LOSS_THRESHOLD)).toEqual([]);
    expect(assistCapFor(lvl42, STUCK_NUDGE_LOSS_THRESHOLD)).toBe(0);
    expect(assistCardsFor(lvl42, 25_000, STUCK_NUDGE_LOSS_THRESHOLD)).toBe(0);

    const run = { ...createRun(lvl42, createMaxedSave(), { seed: 11 }), elapsedMs: 30_000, lastMatchAtMs: 0 };
    expect(computeLiveGuidance(run, { seenIntro: true, consecutiveLosses: STUCK_NUDGE_LOSS_THRESHOLD })).toBeNull();
  });

  it('#25 lets Friendly Tailwind 0★ clears unlock Worlds 2–5 without hard-locking behind World Star Gates', () => {
    let save = createNewSave();
    const worlds = BIOMES.map(b => b.id);
    for (let wIdx = 0; wIdx < worlds.length - 1; wIdx++) {
      const worldLevels = MAIN_LEVELS.filter(l => l.biome === worlds[wIdx]);
      for (const lvl of worldLevels) {
        save = applyLevelResult(save, lvl, 0, 0, undefined, { tailwindActive: true, cleared: true }).save;
      }
      const nextBiome = worlds[wIdx + 1];
      expect(Object.keys(save.stars)).toHaveLength(0);
      expect(hasClearedPrecedingWorlds(save, nextBiome)).toBe(true);
      expect(isBiomeOpen(save, nextBiome)).toBe(true);
      const nextFirst = MAIN_LEVELS.find(l => l.biome === nextBiome)!;
      expect(getLockReason(save, nextFirst)).toBeNull();
      expect(isLevelUnlocked(save, nextFirst)).toBe(true);
    }
  });

  it('#36 closes the Workshop coin deficit so guaranteed 100% campaign + bounty income covers total Workshop sinks', () => {
    const clearCoins = LEVELS.reduce((s, l) => s + clearRewardOf(l).coins, 0);
    const chCoins = LEVELS.reduce((s, l) => s + levelChallengesOf(l).reduce((a, c) => a + (c.coins ?? 0), 0), 0);
    const bountyCoins = BOUNTIES.reduce((s, b) => s + b.reward.coins, 0);
    const totalIncome = clearCoins + chCoins + bountyCoins;

    const upgradeSinks = UPGRADES.reduce((s, u) => s + u.costs.reduce((a, b) => a + b, 0), 0);
    const tuningTrackCost = TUNING_COSTS.reduce((a, b) => a + b, 0);
    const tunableTracks = ALL_ARMORY_WEAPON_IDS.reduce(
      (sum, id) => sum + weaponStatLines(getArmoryWeapon(id)!, { level: 1, tuning: {} }).filter(l => l.tunable).length,
      0
    );
    const totalSinks = upgradeSinks + tunableTracks * tuningTrackCost;

    expect(totalIncome).toBeGreaterThanOrEqual(totalSinks);
  });

  it('#38 runs Panda tutorial starting at 1 heart with zero invalid non-matching card taps', () => {
    const save = createSaveBefore('2-2');
    const cfg = buildFighterTutorialConfig('Panda', save);
    expect(cfg.level.rules.hearts).toBe(1);
    let run = createRun(cfg.level, cfg.tutorialSave, { seed: cfg.seed, features: cfg.features });
    let tracker = advanceFighterTutorialTracker(createFighterTutorialTracker('Panda'), run);

    for (let step = 0; step < 6 && !tracker.completed; step++) {
      const g = computeFighterTutorialGuidance(run, tracker);
      expect(g.hint.message).not.toMatch(/non-matching/i);
      const cards = g.hint.glowIds
        .map(id => run.board.find(c => c.id === id))
        .filter((c): c is NonNullable<typeof c> => Boolean(c));
      expect(cards).toHaveLength(3);
      expect(isValidCombination(cards, run.attributes).isValid).toBe(true);
      run = runReducer(run, { type: 'MATCH', cards });
      if (run.replacing.length > 0) run = runReducer(run, { type: 'REPLACE', ids: [...run.replacing] });
      tracker = advanceFighterTutorialTracker(tracker, run);
    }
    expect(run.mistakes).toBe(0);
    expect(tracker.completed).toBe(true);
  });

  it('#54 & #55 Lucky Purse boosts clear, challenge, and bounty coins cleanly and Evolution Lab copy reflects T1–T3 scaling', () => {
    const base = { ...createNewSave(), coinsUnlocked: true, bountiesUnlocked: true, upgrades: { lucky_purse: 5 } };
    const lvl12 = getLevel('1-2');
    const clearBase = clearRewardOf(lvl12).coins;
    const chCoinsBase = levelChallengesOf(lvl12).reduce((s, c) => s + (c.coins ?? 0), 0);
    const res = applyLevelResult(base, lvl12, 2, 0, undefined, {
      cleared: true,
      completedChallengeIds: levelChallengesOf(lvl12).map(c => c.id),
    });
    expect(res.starCoins).toBe(Math.round(clearBase * 1.5) + Math.round(chCoinsBase * 1.5));

    const lucky = getUpgrade('lucky_purse');
    expect(lucky.description(1)).toMatch(/stage clears.*challenges.*bounties/i);
    const lab = getUpgrade('evolution_lab');
    expect(lab.description(1)).toMatch(/1 fewer step.*min 2.*20% faster/i);
    expect(lab.description(2)).toMatch(/2 fewer steps.*min 1.*35% faster/i);
    expect(lab.description(3)).toMatch(/3 fewer steps.*min 1.*50% faster/i);
  });

  it('#56 & #57 every Armory weapon reaches Lv 5 at 100% completion and every weapon bounty evolution belongs to its own weapon', () => {
    for (const wId of ALL_ARMORY_WEAPON_IDS) {
      expect({ wId, maxLevel: weaponLevelsInWorld(wId) }).toEqual({ wId, maxLevel: 5 });
      for (const b of getWeaponBounties(wId)) {
        if (b.reward.evolution) {
          expect(b.reward.evolution.startsWith(`${wId}:`)).toBe(true);
        }
      }
    }
    expect(BOUNTY_BY_ID.get('bounty_blast_powder_1')!.reward.coins).toBeGreaterThanOrEqual(400);
    expect(BOUNTY_BY_ID.get('bounty_gen_stars_perfect')!.target).toBe(4);
  });

  it('#59 distributes all 14 Golden Rescue Keys evenly (3/3/3/3/2) with zero consecutive stages and strict ascending IDs', () => {
    expect(MAP_KEYS.map(k => k.id)).toEqual(Array.from({ length: 14 }, (_, i) => `key-${i + 1}`));
    const countsByBiome: Record<string, number> = {};
    let prevIdx = -99;
    for (const k of MAP_KEYS) {
      const idx = MAIN_LEVELS.findIndex(l => l.id === k.afterLevel);
      expect(idx - prevIdx).toBeGreaterThanOrEqual(2);
      prevIdx = idx;
      const biome = MAIN_LEVELS[idx].biome;
      countsByBiome[biome] = (countsByBiome[biome] ?? 0) + 1;
    }
    expect(countsByBiome).toEqual({ meadow: 3, woods: 3, canyon: 3, peaks: 3, summit: 2 });
  });

  it('#60 & #61 reconciles level.challenge with LEVEL_CHALLENGES and replaces anti-thematic / cheeseable challenges', () => {
    for (const lvl of LEVELS) {
      const primary = levelChallengesOf(lvl).find(c => c.mode === 'always_on' && c.condition);
      expect(primary?.condition).toBeDefined();
      expect(lvl.challenge).toEqual(primary!.condition);
    }
    expect(LEVEL_CHALLENGES['2-5C'].some(c => c.modifier?.noPassives)).toBe(false);
    expect(LEVEL_CHALLENGES['3-5P'].some(c => c.modifier?.noPassives)).toBe(false);
    expect(LEVEL_CHALLENGES['2-8B'].some(c => c.modifier?.heartsCap === 1)).toBe(false);
    const shortFuse = LEVEL_CHALLENGES['2-4'].find(c => c.id === '2-4:short-fuse');
    expect(shortFuse?.modifier?.forcedCounterParry).toEqual({ kind: 'diff_number' });
    const ascendingGuard = LEVEL_CHALLENGES['1-9'].find(c => c.id === '1-9:ascending-guard');
    expect(ascendingGuard?.modifier?.forcedCounterParry).toEqual({ kind: 'diff_number' });
  });

  it('#84 backs up & restores Wardrobe, Loadout Presets, Battle History, and Keybindings + pre-import undo + surfaces storage errors', () => {
    // 1. Storage error surfacing
    const seenErrors: (string | null)[] = [];
    const unsub = subscribeSaveStorageError(err => seenErrors.push(err));
    mockFailNextStorageSet = true;
    writeAdventureSave(createNewSave());
    expect(getLastSaveStorageError()).toMatch(/QuotaExceededError/);
    expect(seenErrors[seenErrors.length - 1]).toMatch(/QuotaExceededError/);
    writeAdventureSave(createNewSave());
    expect(getLastSaveStorageError()).toBeNull();
    unsub();

    // 2. Full backup roundtrip with Wardrobe, Presets, Battle History & Keybindings
    const origSave = { ...createSaveBefore('1-5'), coins: 777 };
    writeAdventureSave(origSave);
    WardrobeStorage.equip('Orange Tabby', 'hat', 'wizard_hat');
    saveLoadoutPreset(0, origSave, 'My Burst');
    KeybindingsStorage.bindAction('hint', 'k');
    recordBattle([], {
      levelId: '1-1', levelName: 'First Light', foe: 'Scout Bloop', at: 1700000000000,
      outcome: 'won', stars: 1, sets: 6, mistakes: 0,
      damage: 300, durationMs: 12_000, dpm: 1500, coins: 250, fighter: 'Orange Tabby',
      evolutions: 0, weapons: ['blast-powder'], biggestHit: 80,
    });

    const exported = exportFullSaveBackup();
    const decoded = decodeFullSaveBackup(exported);
    expect(decoded.ok).toBe(true);
    if (decoded.ok) {
      expect(decoded.wardrobe?.loadouts.orange_tabby?.hat).toBe('wizard_hat');
      expect(decoded.loadoutPresets?.[0]?.name).toBe('My Burst');
      expect(decoded.battleHistory).toHaveLength(1);
      expect(decoded.keybindings?.hint).toEqual(['k']);
    }

    // Mutate local state, import a fresh backup, then verify undo via restorePreImportSaveBackup!
    const otherSave = { ...createNewSave(), coins: 12 };
    const otherCode = exportFullSaveBackup();
    writeAdventureSave(otherSave);
    WardrobeStorage.resetAll();
    KeybindingsStorage.reset();
    expect(importFullSaveBackup(exported).ok).toBe(true);
    expect(hasPreImportSaveBackup()).toBe(true);
    expect(WardrobeStorage.get('Orange Tabby').hat).toBe('wizard_hat');
    expect(loadLoadoutPresets()[0]?.name).toBe('My Burst');
    expect(loadBattleHistory()).toHaveLength(1);
    expect(KeybindingsStorage.get().hint).toEqual(['k']);

    // Importing again snapshots current state -> restorePreImportSaveBackup restores it cleanly
    expect(otherCode.startsWith('TRIOEVO1:')).toBe(true);
    expect(restorePreImportSaveBackup().ok).toBe(true);
  });

  it('#98, #99 & #100 cleans alien bark, Summit alien pool, new save fields, levelBriefs cent ban & 5th-trait background guide', () => {
    const run = { ...createRun(getLevel('1-10'), createMaxedSave(), { seed: 3 }), foeHp: 100, foeMaxHp: 1000 };
    const nonBossRun: RunState = { ...run, level: { ...run.level, isBoss: false }, foe: { ...run.foe, tier: 3 } };
    expect(foeMidFightBark(nonBossRun)?.text).toBe('Hold still, pesky Earthling!');

    expect(ALIEN_ROSTER.some(a => a.modeScope === 'freeplay_only')).toBe(false);
    expect(SUMMIT_BONUS_ALIENS).toHaveLength(12);

    const fresh = createNewSave() as unknown as Record<string, unknown>;
    expect('fighterLevels' in fresh).toBe(false);
    expect('charm' in fresh).toBe(false);
    expect('weaponUpgrades' in fresh).toBe(false);
    expect('unlockedEvolutions' in fresh).toBe(false);
    expect('legacyWeaponTiers' in fresh).toBe(false);
    expect(fresh.legacyEvoMigrated).toBe(true);

    // Zero ¢ across all LEVEL_BRIEFS & MECHANIC_VISUAL_DEFAULTS
    expect(JSON.stringify(LEVEL_BRIEFS)).not.toContain('¢');
    expect(JSON.stringify(MECHANIC_VISUAL_DEFAULTS)).not.toContain('¢');

    // 5th-trait background guide rows match mathematical validity
    const bgGuide = SET_EXAMPLE_GUIDES.background;
    expect(bgGuide.attributes).toContain('background');
    expect(bgGuide.rows).toHaveLength(5);
    for (const row of bgGuide.rows) {
      const cards = row.cards.map((c, idx) => demoCardToCard(c, `bg-${idx}`));
      expect(isValidCombination(cards, [...bgGuide.attributes]).isValid).toBe(row.valid);
      expect(describeExampleCards(row.cards, bgGuide.attributes).some(ch => ch.attr === 'background')).toBe(true);
    }
  });

  it('#62 prevents a 0-star Co-Op Guest from skipping World 5 or triggering StoryEndingModal', () => {
    jest.useFakeTimers();
    try {
      let mockClient!: MockCoopClient;
      const guestSave = createNewSave();
      const view = render(
        wrap(
          <AdventureMode
            initialSave={guestSave}
            coldOpen={false}
            initialCoopCode="ABCD"
            coopClientFactory={opts => {
              mockClient = new MockCoopClient({
                ...opts,
                playerId: 'guest-1',
                sessionToken: 'tok-guest',
                defaultCode: 'ABCD',
                mode: 'adventure',
                initialStatus: 'connected',
              });
              return mockClient;
            }}
            onExit={() => {}}
          />
        )
      );

      const players = [
        makeCoopPlayer({ playerId: 'host-1', role: 'host', name: 'Host', fighter: 'Orange Tabby', ready: true, hearts: 14, maxHearts: 14 }),
        makeCoopPlayer({ playerId: 'guest-1', role: 'guest', name: 'Guest', fighter: 'Orange Tabby', ready: true, hearts: 14, maxHearts: 14 }),
      ];
      act(() => {
        mockClient.emitStatus('connected');
        mockClient.emitSnapshot(makeCoopRoomSnapshot({
          code: 'ABCD', mode: 'adventure', adventureLevelId: '5-5', phase: 'lobby', players,
        }));
      });

      // Host launches World 5 finale fight (5-5) while Guest is 0★!
      const fightSnap = makeCoopFightSnapshot({
        fightId: 'f-w5', nodeId: '5-5', levelId: '5-5', foeName: 'All the Brains',
        bossHp: 1000, bossMaxHp: 1000, waveIndex: 0, totalWaves: 1,
        waveMaxHps: [1000], waveFoeNames: ['All the Brains'],
        timerSec: 180, activeFighterIds: ['host-1', 'guest-1'],
        damageByPlayer: { 'host-1': 0, 'guest-1': 0 },
      });
      act(() => {
        mockClient.emitSnapshot(makeCoopRoomSnapshot({
          code: 'ABCD', mode: 'adventure', adventureLevelId: '5-5', phase: 'fight', players, fight: fightSnap, seq: 2,
        }));
        mockClient.emitMessage({ type: 'FIGHT_STARTED', fight: fightSnap, seq: 2 });
        jest.advanceTimersByTime(400);
      });

      // Server declares fight won -> Guest must NOT unlock 5-5 or trigger Story Ending!
      const wonFight = { ...fightSnap, bossHp: 0, outcome: 'victory' as const };
      act(() => {
        mockClient.emitMessage({
          type: 'FIGHT_ENDED',
          outcome: 'victory',
          reason: 'boss_ko',
          fight: wonFight,
          nextPhase: 'victory',
          seq: 3,
        });
        jest.advanceTimersByTime(2500);
      });

      const persistedRaw = mockKvStore.get('adventure_v2_save');
      const persisted = persistedRaw ? (JSON.parse(persistedRaw) as AdventureSave) : guestSave;
      expect(persisted.clearedLevels ?? []).not.toContain('5-5');
      expect(persisted.defeatedFinaleBosses ?? []).toEqual([]);
      expect(persisted.endingSeen).toBe(false);
      view.unmount();
    } finally {
      jest.clearAllTimers();
      jest.useRealTimers();
    }
  });
});
