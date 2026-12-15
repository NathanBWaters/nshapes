import {
  adventureSaveProgressScore,
  mergeAdventureSaveJson,
  mergeSpireMetaJson,
  mergeSpotlightJson,
  mergeWardrobeJson,
  runLegacyStorageMigration,
  type MigratableMMKV,
  type WebLocalStorageLike,
} from '@/utils/storageMigration';

/**
 * Quota-enforcing browser localStorage + react-native-mmkv web backend simulator.
 * Enforces exact per-origin character limits (5,000,000 for Chrome, 2,500,000 for Safari UTF-16)
 * and optionally returns keys in adversarial order (giant history/analytics keys FIRST).
 */
function createQuotaWebStorageEnv(maxChars: number, keyOrder?: (keys: string[]) => string[]) {
  const backing = new Map<string, string>();
  const usedChars = (): number => {
    let total = 0;
    for (const [k, v] of backing.entries()) total += k.length + v.length;
    return total;
  };
  const throwQuota = (key: string): never => {
    const err = new Error(`QuotaExceededError: Setting the value of '${key}' exceeded the quota.`);
    err.name = 'QuotaExceededError';
    throw err;
  };

  const localStorage: WebLocalStorageLike = {
    getItem: (key: string) => backing.get(key) ?? null,
    setItem: (key: string, value: string) => {
      const prev = backing.get(key);
      const prevLen = prev === undefined ? 0 : key.length + prev.length;
      const nextTotal = usedChars() - prevLen + key.length + value.length;
      if (nextTotal > maxChars) throwQuota(key);
      backing.set(key, value);
    },
    removeItem: (key: string) => {
      backing.delete(key);
    },
  };

  const makeMmkv = (id: string): MigratableMMKV => {
    const prefix = `${id}\\`;
    return {
      getAllKeys: () => {
        const raw = Array.from(backing.keys())
          .filter(k => k.startsWith(prefix))
          .map(k => k.slice(prefix.length));
        return keyOrder ? keyOrder(raw) : raw;
      },
      contains: key => backing.has(`${prefix}${key}`),
      getString: key => backing.get(`${prefix}${key}`),
      getBoolean: key => {
        const v = backing.get(`${prefix}${key}`);
        return v === undefined ? undefined : v === 'true';
      },
      getNumber: key => {
        const v = backing.get(`${prefix}${key}`);
        return v === undefined ? undefined : Number(v);
      },
      set: (key, value) => {
        localStorage.setItem(`${prefix}${key}`, String(value));
      },
      remove: key => backing.delete(`${prefix}${key}`),
    };
  };

  return {
    backing,
    usedChars,
    localStorage,
    legacy: makeMmkv('nshapes-storage'),
    dest: makeMmkv('trioevo-storage'),
  };
}

function makeFakeHistory(count: number, replayPadChars: number): string {
  const pad = 'x'.repeat(replayPadChars);
  const items = Array.from({ length: count }, (_, i) => ({
    at: 1_700_000_000_000 + i * 60_000,
    fightId: `fight-${i}`,
    levelId: `4-${(i % 6) + 1}`,
    levelName: `Stage ${i}`,
    foe: 'Alien',
    fighter: 'Orange Tabby',
    outcome: 'won',
    stars: 3,
    damage: 1000,
    dpm: 500,
    biggestHit: 300,
    sets: 15,
    mistakes: 0,
    durationMs: 45_000,
    coins: 50,
    evolutions: 2,
    weapons: ['blast-powder'],
    replay: { levelId: `4-${(i % 6) + 1}`, log: [{ t: 1, label: pad }] },
  }));
  return JSON.stringify(items);
}

describe('Quota-safe, recovery-aware legacy storage migration', () => {
  it('recovers a full Adventure save, Summit meta, tutorials, wardrobe, and 50-replay history under 5 MB Chrome quota even after Summit created hollow trioevo-storage stubs', () => {
    // Adversarial Chromium hash order: huge analytics & history keys come BEFORE save & spotlight
    const env = createQuotaWebStorageEnv(5_000_000, keys => {
      const rank = (k: string) =>
        k === 'analytics_local_history' ? 0
          : k === 'adventure_v2_history' ? 1
            : k === 'spotlight_guides_v1' ? 8
              : k === 'adventure_v2_save' ? 9
                : 4;
      return [...keys].sort((a, b) => rank(a) - rank(b));
    });

    const realAdventureSave = {
      version: 1,
      clearedLevels: Array.from({ length: 52 }, (_, i) => `lvl-${i}`),
      stars: Object.fromEntries(Array.from({ length: 52 }, (_, i) => [`lvl-${i}`, 3])),
      plays: Object.fromEntries(Array.from({ length: 52 }, (_, i) => [`lvl-${i}`, 2])),
      coins: 4200,
      lifetimeCoins: 18_500,
      armory: ['blast-powder', 'ice-cube', 'prism-beam', 'mirror-twin'],
      unlockedFighters: ['Orange Tabby', 'Cunning Fox', 'Chill Capybara'],
      completedBounties: ['b1', 'b2', 'b3'],
      seenMechanics: ['first_set', 'hearts', 'set_parry', 'evolutions'],
      seenCoachMarks: ['first_mismatch', 'hud_inspect'],
      discoveredEvolutions: ['blast-powder:nova'],
      unlockedCosmetics: ['cosmetic:scepter_of_nshapes', 'cosmetic:star_crown'],
    };

    // Pre-rebrand veteran data (~4.1 MB history + 450 KB analytics + real saves)
    env.legacy.set('adventure_v2_history', makeFakeHistory(50, 81_000)); // ~4.1 MB (>80% of 5 MB quota!)
    env.legacy.set('analytics_local_history', 'a'.repeat(450_000));
    env.legacy.set('adventure_v2_save', JSON.stringify(realAdventureSave));
    env.legacy.set(
      'spotlight_guides_v1',
      JSON.stringify({ version: 1, seenIds: ['combat_first_battle', 'spire_setup_intro', 'spire_map_intro', 'combat_counter_bar'], disabledAll: false }),
    );
    env.legacy.set(
      'spire_v1_meta',
      JSON.stringify({
        version: 1, totalRuns: 14, victories: 6, highestAscensionUnlocked: 5, highestAscensionCleared: 4,
        bestFloor: 27, bestEndlessFloor: 31, bestBiggestHit: 99_000, bestDpm: 12_000,
        fighterWins: { 'Orange Tabby': 4, 'Cunning Fox': 2 }, bestSummitRating: 880,
        dailyStreak: 3, bestDailyStreak: 5, lastDailyDate: '2026-12-14',
        completedDailyDates: ['2026-12-13', '2026-12-14'], dailyBestRatings: { '2026-12-14': 820 },
      }),
    );
    env.legacy.set('spire_v1_recorded_runs', JSON.stringify(['old-run-1:win']));
    env.legacy.set(
      'nshapes_wardrobe_v1',
      JSON.stringify({
        version: 3,
        loadouts: { 'orange-tabby': { hat: 'wizard_hat', prop: 'scepter_of_nshapes', eyeStyle: 'starry' } },
        unlockedAssets: ['cosmetic:wizard_hat', 'cosmetic:scepter_of_nshapes'],
        unseenUnlockedAssets: ['cosmetic:scepter_of_nshapes'],
      }),
    );
    env.legacy.set(
      'nshapes_social_profile_v1',
      JSON.stringify({
        playerId: 'orig-p1', token: 'tok1', friendCode: 'ORIG-1234', displayName: 'Nathan',
        hasCustomName: true, fighter: 'Orange Tabby', createdAt: 1000, updatedAt: 2000,
      }),
    );
    env.legacy.set('sound_enabled', false);
    env.legacy.set('finisher_slowmo_hold_ms', 2400);

    // Simulate what happened when user played Summit on broken v0.1.402:
    // Small writes fit in remaining ~400 KB headroom, creating hollow trioevo-storage stubs!
    env.dest.set(
      'adventure_v2_save',
      JSON.stringify({
        version: 1, clearedLevels: [], stars: {}, plays: {}, coins: 0, lifetimeCoins: 0,
        armory: [], unlockedFighters: ['Orange Tabby'], seenMechanics: [],
        seenCoachMarks: ['spire_new_tip'], discoveredEvolutions: ['ice-cube:glacier'], unlockedCosmetics: ['cosmetic:summit_badge'],
      }),
    );
    env.dest.set(
      'spotlight_guides_v1',
      JSON.stringify({ version: 1, seenIds: ['spire_setup_intro', 'spire_reward_draft'], disabledAll: false }),
    );
    env.dest.set(
      'spire_v1_meta',
      JSON.stringify({
        version: 1, totalRuns: 1, victories: 1, highestAscensionUnlocked: 1, highestAscensionCleared: 0,
        bestFloor: 27, bestEndlessFloor: 0, bestBiggestHit: 40_000, bestDpm: 15_000,
        fighterWins: { 'Orange Tabby': 1 }, bestSummitRating: 910,
        dailyStreak: 1, bestDailyStreak: 1, lastDailyDate: '2026-12-15',
        completedDailyDates: ['2026-12-15'], dailyBestRatings: { '2026-12-15': 910 },
      }),
    );
    env.dest.set('spire_v1_recorded_runs', JSON.stringify(['today-run:win']));
    env.dest.set(
      'trioevo_wardrobe_v1',
      JSON.stringify({
        version: 3,
        loadouts: { 'orange-tabby': { hat: null, prop: null, eyeStyle: 'default', favoriteEmoteId: null } },
        unlockedAssets: ['cosmetic:summit_badge'],
        unseenUnlockedAssets: ['cosmetic:summit_badge'],
      }),
    );
    env.dest.set(
      'trioevo_social_profile_v1',
      JSON.stringify({
        playerId: 'fresh-anon', token: 'tok2', friendCode: 'ANON-9999', displayName: 'Sunny Tabby',
        hasCustomName: false, fighter: 'Orange Tabby', createdAt: 9999, updatedAt: 9999,
      }),
    );

    // Run recovery-aware migration!
    runLegacyStorageMigration(env.legacy, env.dest, env.localStorage);

    // 1. Full Adventure Mode save restored + Summit discoveries preserved!
    const recoveredAdv = JSON.parse(env.dest.getString('adventure_v2_save')!);
    expect(recoveredAdv.clearedLevels).toHaveLength(52);
    expect(recoveredAdv.coins).toBe(4200);
    expect(recoveredAdv.armory).toEqual(realAdventureSave.armory);
    expect(recoveredAdv.discoveredEvolutions).toEqual(['blast-powder:nova', 'ice-cube:glacier']);
    expect(recoveredAdv.seenCoachMarks).toEqual(['first_mismatch', 'hud_inspect', 'spire_new_tip']);
    expect(recoveredAdv.unlockedCosmetics).toEqual([
      'cosmetic:scepter_of_trioevo',
      'cosmetic:star_crown',
      'cosmetic:summit_badge',
    ]);

    // 2. Spotlight tutorials unioned (no re-taught tips!)
    const recoveredSpotlight = JSON.parse(env.dest.getString('spotlight_guides_v1')!);
    expect(recoveredSpotlight.seenIds).toEqual([
      'combat_first_battle',
      'spire_setup_intro',
      'spire_map_intro',
      'combat_counter_bar',
      'spire_reward_draft',
    ]);

    // 3. Summit meta merged (all prior ascensions + today's run!)
    const recoveredMeta = JSON.parse(env.dest.getString('spire_v1_meta')!);
    expect(recoveredMeta.totalRuns).toBe(15);
    expect(recoveredMeta.victories).toBe(7);
    expect(recoveredMeta.highestAscensionUnlocked).toBe(5);
    expect(recoveredMeta.highestAscensionCleared).toBe(4);
    expect(recoveredMeta.bestBiggestHit).toBe(99_000);
    expect(recoveredMeta.bestDpm).toBe(15_000);
    expect(recoveredMeta.bestSummitRating).toBe(910);
    expect(recoveredMeta.fighterWins).toEqual({ 'Orange Tabby': 5, 'Cunning Fox': 2 });
    expect(recoveredMeta.completedDailyDates).toEqual(['2026-12-13', '2026-12-14', '2026-12-15']);
    expect(recoveredMeta.lastDailyDate).toBe('2026-12-15');
    expect(recoveredMeta.bestDailyStreak).toBe(5);
    expect(JSON.parse(env.dest.getString('spire_v1_recorded_runs')!)).toEqual(['old-run-1:win', 'today-run:win']);

    // 4. Wardrobe loadouts & unlocked cosmetics recovered (with scepter rename)
    const recoveredWardrobe = JSON.parse(env.dest.getString('trioevo_wardrobe_v1')!);
    expect(recoveredWardrobe.loadouts['orange-tabby']).toEqual({
      hat: 'wizard_hat',
      prop: 'scepter_of_trioevo',
      eyeStyle: 'starry',
    });
    expect(recoveredWardrobe.unlockedAssets).toEqual(
      expect.arrayContaining(['cosmetic:wizard_hat', 'cosmetic:scepter_of_trioevo', 'cosmetic:summit_badge']),
    );

    // 5. Original custom-named social profile recovered over fresh anonymous profile
    const recoveredProfile = JSON.parse(env.dest.getString('trioevo_social_profile_v1')!);
    expect(recoveredProfile.playerId).toBe('orig-p1');
    expect(recoveredProfile.displayName).toBe('Nathan');

    // 6. Battle history moved intact (all 50 replays survived via in-memory move!)
    const recoveredHistory = JSON.parse(env.dest.getString('adventure_v2_history')!);
    expect(recoveredHistory).toHaveLength(50);
    expect(recoveredHistory.filter((r: { replay?: unknown }) => Boolean(r.replay))).toHaveLength(50);

    // 7. Typed prefs preserved and legacy namespace completely retired (no resurrection after reset)
    expect(env.dest.getBoolean('sound_enabled')).toBe(false);
    expect(env.dest.getNumber('finisher_slowmo_hold_ms')).toBe(2400);
    expect(env.legacy.getAllKeys()).toEqual([]);
  });

  it('recovers saves under extreme 99.8% full localStorage (only 10 KB free) by shrinking history replays when needed', () => {
    // Safari-like 2.5M char cap, packed to 2,490,000 chars (~10 KB free!)
    const env = createQuotaWebStorageEnv(2_500_000);
    const largeSave = JSON.stringify({
      version: 1,
      clearedLevels: Array.from({ length: 40 }, (_, i) => `lvl-${i}`),
      stars: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`lvl-${i}`, 3])),
      plays: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`lvl-${i}`, 1])),
      paddingNote: 'z'.repeat(18_000), // > 10 KB free headroom!
    });
    env.legacy.set('adventure_v2_save', largeSave);
    env.legacy.set('spotlight_guides_v1', JSON.stringify({ version: 1, seenIds: ['tour_a'], disabledAll: false }));
    env.legacy.set('adventure_v2_history', makeFakeHistory(50, 48_500)); // ~2.44 MB -> almost 0 free space!

    expect(env.usedChars()).toBeGreaterThan(2_460_000);

    runLegacyStorageMigration(env.legacy, env.dest, env.localStorage);

    expect(env.dest.getString('adventure_v2_save')).toBe(largeSave);
    expect(JSON.parse(env.dest.getString('spotlight_guides_v1')!).seenIds).toEqual(['tour_a']);
    // All 50 battle records preserved even if replays had to trim to fit Safari's cap
    const hist = JSON.parse(env.dest.getString('adventure_v2_history')!);
    expect(hist).toHaveLength(50);
    expect(env.legacy.getAllKeys()).toEqual([]);
  });

  it('never deletes legacy saves if destination storage throws on every write (e.g. read-only / locked storage)', () => {
    const legacyMap = new Map<string, string | number | boolean>([
      ['adventure_v2_save', '{"version":1,"clearedLevels":["1-1","1-2"]}'],
      ['spotlight_guides_v1', '{"version":1,"seenIds":["combat_first_battle"]}'],
    ]);
    const legacy: MigratableMMKV = {
      getAllKeys: () => Array.from(legacyMap.keys()),
      contains: k => legacyMap.has(k),
      getString: k => (typeof legacyMap.get(k) === 'string' ? (legacyMap.get(k) as string) : undefined),
      getBoolean: k => (typeof legacyMap.get(k) === 'boolean' ? (legacyMap.get(k) as boolean) : undefined),
      getNumber: k => (typeof legacyMap.get(k) === 'number' ? (legacyMap.get(k) as number) : undefined),
      set: (k, v) => { legacyMap.set(k, v); },
      remove: k => legacyMap.delete(k),
    };
    const brokenDest: MigratableMMKV = {
      getAllKeys: () => [],
      contains: () => false,
      getString: () => undefined,
      getBoolean: () => undefined,
      getNumber: () => undefined,
      set: () => { throw new Error('QuotaExceededError'); },
      remove: () => false,
    };

    runLegacyStorageMigration(legacy, brokenDest, null);

    expect(legacyMap.get('adventure_v2_save')).toBe('{"version":1,"clearedLevels":["1-1","1-2"]}');
    expect(legacyMap.get('spotlight_guides_v1')).toBe('{"version":1,"seenIds":["combat_first_battle"]}');
  });

  it('reads native boolean and number prefs with typed getters first so native MMKV false (0x00) never corrupts to empty string', () => {
    const legacyVals = new Map<string, string | number | boolean>([
      ['sound_enabled', false],
      ['music_enabled', true],
      ['screen_shake_enabled', false],
      ['haptics_enabled', false],
      ['finisher_slowmo_hold_ms', 2200],
      ['finisher_bullet_speed', 0.25],
    ]);
    // Simulate native C++ MMKV where getString on `false` returns `""`
    const nativeLegacy: MigratableMMKV = {
      getAllKeys: () => Array.from(legacyVals.keys()),
      contains: k => legacyVals.has(k),
      getString: k => {
        const v = legacyVals.get(k);
        if (typeof v === 'string') return v;
        if (v === false) return '';
        return undefined;
      },
      getBoolean: k => (typeof legacyVals.get(k) === 'boolean' ? (legacyVals.get(k) as boolean) : undefined),
      getNumber: k => (typeof legacyVals.get(k) === 'number' ? (legacyVals.get(k) as number) : undefined),
      set: (k, v) => { legacyVals.set(k, v); },
      remove: k => legacyVals.delete(k),
    };
    const destVals = new Map<string, string | number | boolean>();
    const nativeDest: MigratableMMKV = {
      getAllKeys: () => Array.from(destVals.keys()),
      contains: k => destVals.has(k),
      getString: k => (typeof destVals.get(k) === 'string' ? (destVals.get(k) as string) : undefined),
      getBoolean: k => (typeof destVals.get(k) === 'boolean' ? (destVals.get(k) as boolean) : undefined),
      getNumber: k => (typeof destVals.get(k) === 'number' ? (destVals.get(k) as number) : undefined),
      set: (k, v) => { destVals.set(k, v); },
      remove: k => destVals.delete(k),
    };

    runLegacyStorageMigration(nativeLegacy, nativeDest, null);

    expect(destVals.get('sound_enabled')).toBe(false);
    expect(destVals.get('music_enabled')).toBe(true);
    expect(destVals.get('screen_shake_enabled')).toBe(false);
    expect(destVals.get('haptics_enabled')).toBe(false);
    expect(destVals.get('finisher_slowmo_hold_ms')).toBe(2200);
    expect(destVals.get('finisher_bullet_speed')).toBe(0.25);
    expect(legacyVals.size).toBe(0);
  });

  it('keeps destination save as primary if destination already has more progress, while unioning additive sets', () => {
    const legacy = JSON.stringify({
      version: 1, clearedLevels: ['1-1'], stars: { '1-1': 2 }, plays: { '1-1': 1 },
      discoveredEvolutions: ['old-evo'], seenCoachMarks: ['old-mark'], unlockedCosmetics: ['cosmetic:old'],
    });
    const dest = JSON.stringify({
      version: 1, clearedLevels: ['1-1', '1-2', '1-3'], stars: { '1-1': 3, '1-2': 3, '1-3': 3 }, plays: { '1-1': 2, '1-2': 1, '1-3': 1 },
      discoveredEvolutions: ['new-evo'], seenCoachMarks: ['new-mark'], unlockedCosmetics: ['cosmetic:new'],
    });
    expect(adventureSaveProgressScore(JSON.parse(dest))).toBeGreaterThan(adventureSaveProgressScore(JSON.parse(legacy)));
    const merged = JSON.parse(mergeAdventureSaveJson(legacy, dest));
    expect(merged.clearedLevels).toEqual(['1-1', '1-2', '1-3']);
    expect(merged.discoveredEvolutions).toEqual(['new-evo', 'old-evo']);
    expect(merged.seenCoachMarks).toEqual(['new-mark', 'old-mark']);
    expect(merged.unlockedCosmetics).toEqual(['cosmetic:new', 'cosmetic:old']);
  });

  it('merges direct localStorage wardrobe into both direct localStorage and MMKV trioevo_wardrobe_v1', () => {
    const env = createQuotaWebStorageEnv(5_000_000);
    env.localStorage.setItem(
      'nshapes_wardrobe_v1',
      JSON.stringify({
        version: 3,
        loadouts: { 'orange-tabby': { hat: 'crown', prop: 'scepter_of_nshapes', eyeStyle: 'default' } },
        unlockedAssets: ['cosmetic:crown', 'cosmetic:scepter_of_nshapes'],
      }),
    );
    env.localStorage.setItem(
      'trioevo_wardrobe_v1',
      JSON.stringify({
        version: 3,
        loadouts: { 'orange-tabby': { hat: null, prop: null, eyeStyle: 'default' } },
        unlockedAssets: ['cosmetic:starter'],
      }),
    );

    runLegacyStorageMigration(env.legacy, env.dest, env.localStorage);

    expect(env.localStorage.getItem('nshapes_wardrobe_v1')).toBeNull();
    const directMerged = JSON.parse(env.localStorage.getItem('trioevo_wardrobe_v1')!);
    expect(directMerged.loadouts['orange-tabby'].hat).toBe('crown');
    expect(directMerged.loadouts['orange-tabby'].prop).toBe('scepter_of_trioevo');
    expect(directMerged.unlockedAssets).toEqual(
      expect.arrayContaining(['cosmetic:crown', 'cosmetic:scepter_of_trioevo', 'cosmetic:starter']),
    );
    const mmkvMerged = JSON.parse(env.dest.getString('trioevo_wardrobe_v1')!);
    expect(mmkvMerged.loadouts['orange-tabby'].hat).toBe('crown');
  });

  it('merge helpers handle identical payloads idempotently without double-counting', () => {
    const meta = JSON.stringify({ version: 1, totalRuns: 10, victories: 4, highestAscensionUnlocked: 3, highestAscensionCleared: 2 });
    expect(mergeSpireMetaJson(meta, meta)).toBe(meta);

    const spot = JSON.stringify({ version: 1, seenIds: ['a', 'b'], disabledAll: false });
    expect(mergeSpotlightJson(spot, spot)).toBe(spot);

    const ward = JSON.stringify({ version: 3, loadouts: {}, unlockedAssets: ['cosmetic:a'] });
    expect(mergeWardrobeJson(ward, ward)).toBe(ward);
  });
});
