/**
 * Historical Progression, Save/Migration, Codec, Storage, Copy & Wardrobe Bug Property Tests
 * ==========================================================================================
 * Turns uncovered historical data, persistence, save migration, codec, formatting, storage,
 * and wardrobe bug fixes mined from `git log origin/main` into generalized `fast-check` properties.
 *
 * See `docs/verification/historical-bugs-pbt-ledger.md` for the complete 1:1 audit trail.
 */
import * as fc from 'fast-check';
import {
  computeSummitRating,
  formatAdventureShareCard,
  formatSummitShareCard,
  getSummitDailyMutator,
  getTodayUtcDate,
  parseShareUrlParams,
  SUMMIT_DAILY_MUTATORS,
} from '@/adventure/dailySeed';
import { charmWeapons, resolveLegacyWeapon } from '@/adventure/data/armory';
import { LEVELS, SIDE_PATHS, getLevel } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { parryCounterMeta } from '@/adventure/data/parry';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import {
  applyTailwindStarCap,
  computeHiddenPurseDeposit,
  settleCauldronWager,
} from '@/adventure/data/relief';
import { expandFilterGroups, matchWeaponToSynergyFilter } from '@/adventure/data/synergy';
import { hasWeaponGuide, weaponGuide } from '@/adventure/data/weaponGuide';
import { TUNING_COSTS } from '@/adventure/data/weaponStats';
import {
  buildReplayWeapons,
  formatDuration,
  formatWhen,
  sanitizeBattleRecord,
  summarize,
  type BattleRecord,
} from '@/adventure/history';
import { buildAdaptiveEvolutionMechanic, lessonsDueBefore } from '@/adventure/lessons';
import {
  applyLoadoutPreset,
  clearLoadoutPreset,
  loadLoadoutPresets,
  reorderCharmSlots,
  saveLoadoutPreset,
} from '@/adventure/loadoutPresets';
import {
  applyLevelResult,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  migrateWeaponIds,
  reconcileUnlocks,
} from '@/adventure/progress';
import {
  ADVENTURE_SAVE_KEY,
  hydrateAdventureSave,
  mergeDiscoveredEvolutions,
  recordBattle,
} from '@/adventure/save';
import {
  computeBackupChecksum,
  decodeFullSaveBackup,
  encodeFullSaveBackup,
  SAVE_BACKUP_PREFIX,
} from '@/adventure/saveShare';
import type { AdventureSave } from '@/adventure/types';
import { tuningCost, tuningSpent, weaponLevel } from '@/adventure/weaponLevels';
import {
  ALL_WARDROBE_ASSET_KEYS,
  formatWardrobeUnlockHint,
  getWardrobeUnlockSource,
} from '@/rig/cosmeticUnlocks';
import { HATS } from '@/rig/cosmetics';
import { EYE_STYLES } from '@/rig/emotions';
import { randomizeLoadoutForCharacter } from '@/rig/wardrobeStore';
import { createInitialSpireMeta } from '@/spire/save';
import { SpotlightStorage } from '@/spotlight/storage';
import { formatBigNumber, formatMultiplier } from '@/utils/bigNumber';
import { decodeBase64Url, encodeBase64Url } from '@/utils/codec';
import {
  isLegacyFighterName,
  migrateCoachMarkKey,
  normalizeFighterName,
} from '@/utils/fighterMigration';
import { normalizeCanonicalFighterName } from '@/utils/fighterRoster';
import { canObtainWeapon, getRandomShopWeapon, WEAPONS } from '@/utils/gameDefinitions';
import { KeybindingsStorage } from '@/utils/keybindings';
import { storage } from '@/utils/storage';
import { createBoolPref } from '@/utils/storageHelpers';
import { TextSizeStorage } from '@/utils/textSizeStorage';
import { ALL_ARMORY_WEAPONS, arbFighterName, arbWeaponId, pbtParams } from './harness';

const PROTO_KEYS = ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty'] as const;

describe('Historical Progression, Save, Migration, Codec, Storage & Wardrobe Bug Properties', () => {
  beforeEach(() => {
    storage.clearAll();
  });

  // ── BUG-DATA-06 (485b042f): Colliding legacy weaponTuning merge + refund ──
  it('[485b042f BUG-DATA-06] migrateWeaponIds keeps max tier and refunds exact spent coins of the lower colliding legacy weaponTuning tier', () => {
    const spentForTier = (t: number): number =>
      TUNING_COSTS.slice(0, Math.max(0, Math.min(TUNING_COSTS.length, t))).reduce((a, b) => a + b, 0);

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 500 }),
        (tierA, tierB, startCoins) => {
          const save: AdventureSave = {
            ...createNewSave(),
            coins: startCoins,
            armory: ['blast-powder-rare', 'inferno-charge'],
            weaponTuning: {
              'inferno-charge': tierA > 0 ? { explosionChance: tierA } : {},
              'blast-powder-rare': tierB > 0 ? { explosionChance: tierB } : {},
              'blast-powder': null as unknown as Record<string, number>,
            },
          };
          const migrated = migrateWeaponIds(save);
          const maxTier = Math.max(tierA, tierB);
          const minTier = Math.min(tierA, tierB);
          expect(migrated.weaponTuning['blast-powder']?.explosionChance ?? 0).toBe(maxTier);
          expect(migrated.coins).toBe(startCoins + spentForTier(minTier));
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-DATA-07 (485b042f): Clamping NaN/negative/fractional stars & coins ─
  it('[485b042f BUG-DATA-07] applyLevelResult and relief helpers clamp arbitrary NaN/Infinity/negative/out-of-range stars & coins cleanly', () => {
    const arbHostileNum = fc.oneof(
      fc.double({ min: -1000, max: 1000, noNaN: false }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );
    fc.assert(
      fc.property(
        fc.constantFrom(...LEVELS.slice(0, 12)),
        arbHostileNum,
        arbHostileNum,
        fc.boolean(),
        (lvl, rawStars, rawCoins, tailwind) => {
          const save = createNewSave();
          const res = applyLevelResult(save, lvl, rawStars, rawCoins);
          const recordedStars = res.save.stars[lvl.id] ?? 0;
          expect(Number.isInteger(recordedStars)).toBe(true);
          expect(recordedStars).toBeGreaterThanOrEqual(0);
          expect(recordedStars).toBeLessThanOrEqual(3);
          expect(Number.isFinite(res.save.coins)).toBe(true);
          expect(res.save.coins).toBeGreaterThanOrEqual(0);
          expect(Number.isFinite(res.save.lifetimeCoins)).toBe(true);

          const capped = applyTailwindStarCap(rawStars, tailwind);
          expect(Number.isFinite(capped)).toBe(true);
          expect(capped).toBeGreaterThanOrEqual(0);

          const purse = computeHiddenPurseDeposit(rawCoins, rawStars);
          expect(Number.isFinite(purse)).toBe(true);
          expect(purse).toBeGreaterThanOrEqual(0);

          const wager = settleCauldronWager(1, rawCoins, rawStars, rawCoins);
          expect(Number.isFinite(wager.adjustedRunCoins)).toBe(true);
          expect(Number.isFinite(wager.stakeDelta)).toBe(true);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  // ── BUG-DATA-08 (485b042f, 6fbe7fdc, 8f85e81a): reconcileUnlocks laws ─────
  it('[485b042f/6fbe7fdc/8f85e81a BUG-DATA-08] reconcileUnlocks bursts trapped hiddenPurse without double-paying, clamps locked fighter, prunes invalid map keys, grants cleared-level unlocks, and is idempotent', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 1, max: 200 }),
        arbFighterName,
        fc.string({ minLength: 1, maxLength: 16 }),
        (baseCoins, hiddenPurse, selectedFighter, badKey) => {
          const save: AdventureSave = {
            ...createNewSave(),
            stars: { '1-1': 1, '1-2': 1, '1-3': 1 },
            coinsUnlocked: false,
            coins: baseCoins,
            lifetimeCoins: baseCoins,
            hiddenPurse,
            selectedFighter,
            unlockedFighters: ['Orange Tabby'],
            claimedMapKeys: { [`bogus-${badKey}`]: 'Sly Fox' },
          };
          const once = reconcileUnlocks(save);
          expect(once.coinsUnlocked).toBe(true);
          expect(once.hiddenPurse).toBe(0);
          expect(once.coins).toBeGreaterThanOrEqual(baseCoins + hiddenPurse);
          expect(once.unlockedFighters).toContain(once.selectedFighter);
          expect(once.claimedMapKeys[`bogus-${badKey}`]).toBeUndefined();

          // 6fbe7fdc: Calling reconcileUnlocks a second time NEVER double-pays coins or mutates state
          const twice = reconcileUnlocks(once);
          expect(twice.coins).toBe(once.coins);
          expect(twice.lifetimeCoins).toBe(once.lifetimeCoins);
          expect(twice.armory).toEqual(once.armory);
          expect(twice.unlockedFighters).toEqual(once.unlockedFighters);

          // 8f85e81a: Legacy 1-1 save auto-equips snowball if missing from charms
          const legacy11: AdventureSave = {
            ...createNewSave(),
            stars: { '1-1': 1 },
            armory: ['blast-powder'],
            charms: ['blast-powder'],
          };
          const rec11 = reconcileUnlocks(legacy11);
          expect(rec11.armory).toContain('snowball');
          expect(rec11.charms).toContain('snowball');
        }
      ),
      pbtParams({ numRuns: 45 })
    );
  });

  // ── BUG-DATA-09 (485b042f): Save hydration, v>1 merge & quota trim ────────
  it('[485b042f BUG-DATA-09] hydrateAdventureSave sanitizes fractional/NaN tuning & retired coach marks, mergeDiscoveredEvolutions validates v>1, and recordBattle quota trim returns trimmed list', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 0.99, noNaN: true }),
        fc.integer({ min: -50, max: -1 }),
        fc.integer({ min: 5, max: 99 }),
        fc.constantFrom(
          ['passives_Cinder Drake', 'passives_Ember Tiger'],
          ['passives_Prism Frog', 'passives_Plump Pig'],
          ['passives_Mimic Octopus', 'passives_Crafty Platypus'],
          ['passives_Storm Jellyfish', 'passives_Chill Capybara'],
          ['passives_Snap Viper', 'passives_Sleepy Sloth'],
          ['passives_Badger', 'passives_Panda'],
          ['passives_Pelican', 'passives_Axolotl']
        ),
        (fracTier, negVal, hugeVal, [legacyCoach, canonicalCoach]) => {
          const corrupted = {
            version: 1,
            coins: '50',
            lifetimeCoins: Number.NaN,
            bountiesUnlocked: 'false',
            selectedFighter: 123,
            stars: { '1-1': hugeVal, '1-2': Number.NaN, '1-3': negVal },
            plays: { '1-1': negVal, '1-2': 3.9 },
            upgrades: { heavy_hitter: hugeVal, bogus_upgrade: 2 },
            legacyWeaponTiers: { 'blast-powder': Number.NaN, 'rainbow-charm': hugeVal },
            weaponTuning: { 'blast-powder': { explosionChance: fracTier } },
            bountyStats: { totalSets: Number.NaN, biggestHit: negVal, fighterWins: { 'Orange Tabby': Number.NaN } },
            seenCoachMarks: [legacyCoach, 42],
          };
          const hydrated = hydrateAdventureSave(corrupted);
          expect(hydrated).not.toBeNull();
          expect(hydrated!.coins).toBe(0);
          expect(hydrated!.bountiesUnlocked).toBe(false);
          expect(hydrated!.selectedFighter).toBe('Orange Tabby');
          expect(hydrated!.stars['1-1']).toBeLessThanOrEqual(3);
          expect(hydrated!.stars['1-2']).toBeUndefined();
          expect(hydrated!.stars['1-3']).toBeUndefined();
          // Fractional tier < 1 floors to 0 and must NOT be stored as 0
          expect(hydrated!.weaponTuning['blast-powder']).toBeUndefined();
          expect(hydrated!.seenCoachMarks).toContain(canonicalCoach);
          expect(hydrated!.seenCoachMarks).not.toContain(legacyCoach);

          // mergeDiscoveredEvolutions normalizes legacy IDs and strips bogus/prototype entries on version > 1
          storage.set(ADVENTURE_SAVE_KEY, JSON.stringify({ ...createNewSave(), version: 2, discoveredEvolutions: [] }));
          mergeDiscoveredEvolutions(['ice-block:glacial-refill', 'not-real', ...PROTO_KEYS]);
          const rawV2 = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
          expect(rawV2.version).toBe(2);
          expect(rawV2.discoveredEvolutions).toEqual(['ice-block:glacier-clock']);
        }
      ),
      pbtParams({ numRuns: 35 })
    );

    // QuotaExceededError fallback trims replays to <=10 and returns that exact trimmed list
    const fakeReplay = {
      levelId: '1-1',
      foeName: 'Foe',
      fighter: 'Orange Tabby' as const,
      status: 'won' as const,
      endReason: 'defeated' as const,
      maxHearts: 3,
      totalDamage: 50,
      elapsedMs: 10000,
      matches: 5,
      mistakes: 0,
      weapons: [],
      weaponBuilds: {},
      log: [],
    };
    const mkRec = (i: number): BattleRecord => ({
      at: 1000 + i,
      levelId: '1-1',
      levelName: 'Meadow',
      foe: 'Foe',
      fighter: 'Orange Tabby',
      outcome: 'won',
      stars: 3,
      damage: 50,
      dpm: 300,
      biggestHit: 15,
      sets: 5,
      mistakes: 0,
      durationMs: 10000,
      coins: 5,
      evolutions: 0,
      weapons: [],
      replay: fakeReplay,
    });
    const hist = Array.from({ length: 12 }, (_, i) => mkRec(i));
    const origSet = storage.set.bind(storage);
    let calls = 0;
    const spy = jest.spyOn(storage, 'set').mockImplementation((k, v) => {
      calls++;
      if (calls === 1) throw new Error('QuotaExceededError');
      return origSet(k, v);
    });
    try {
      const returned = recordBattle(hist, mkRec(99));
      expect(returned.filter(r => r.replay !== undefined)).toHaveLength(10);
    } finally {
      spy.mockRestore();
    }
  });

  // ── BUG-DATA-10 (485b042f): Full save backup round-trip & corruption guard ─
  it('[485b042f BUG-DATA-10] encodeFullSaveBackup/decodeFullSaveBackup round-trips arbitrary saves and strictly rejects corrupted non-null spireRun', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 9999 }),
        fc.oneof(fc.record({ corrupted: fc.constant(true) }), fc.string(), fc.integer()),
        (coins, badSpireRun) => {
          const save = { ...createNewSave(), coins, lifetimeCoins: coins };
          const meta = createInitialSpireMeta();
          const okCode = encodeFullSaveBackup(save, meta, null);
          const okRes = decodeFullSaveBackup(okCode);
          expect(okRes.ok).toBe(true);
          if (okRes.ok) {
            expect(okRes.adventure.coins).toBe(coins);
            expect(okRes.spireRun).toBeNull();
          }

          const badPayload = { v: 1, adventure: save, spireMeta: meta, spireRun: badSpireRun };
          const b64 = encodeBase64Url(JSON.stringify(badPayload));
          const badCode = `${SAVE_BACKUP_PREFIX}:${computeBackupChecksum(b64)}:${b64}`;
          expect(decodeFullSaveBackup(badCode).ok).toBe(false);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-DATA-11 (485b042f): Loadout presets & reorderCharmSlots bounds ────
  it('[485b042f BUG-DATA-11] loadoutPresets resolves legacy IDs, reorderCharmSlots guards NaN/fractional/out-of-bounds indices preserving multiset, and preset array stays length 3', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(Number.NaN), fc.constant(0.5), fc.constant(-3), fc.constant(99)),
        fc.integer({ min: -10, max: 20 }),
        (badIdx, slotNum) => {
          const save: AdventureSave = {
            ...createMaxedSave(),
            charms: ['blast-powder', 'ice-block', 'war-drum'],
            unlockedWeaponEvolutions: ['ice-block:glacier-clock'],
            equippedEvolutions: {},
          };
          expect(reorderCharmSlots(save, badIdx, 1)).toBe(save);
          expect(reorderCharmSlots(save, 0, badIdx)).toBe(save);

          const applied = applyLoadoutPreset(save, {
            slot: 0,
            name: 'Legacy',
            fighter: 'Orange Tabby',
            charms: ['blast-powder-rare', 'ice-block'],
            equippedEvolutions: { 'ice-block': 'ice-block:glacial-refill' },
            savedAt: 1,
          });
          expect(applied.charms).toEqual(['blast-powder', 'ice-block']);
          expect(applied.equippedEvolutions['ice-block']).toBe('ice-block:glacier-clock');

          const afterSave = saveLoadoutPreset(slotNum as 0, save, 'Test');
          expect(afterSave).toHaveLength(3);
          expect(loadLoadoutPresets()).toHaveLength(3);
          const afterClear = clearLoadoutPreset(slotNum as 0);
          expect(afterClear).toHaveLength(3);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-DATA-12 & BUG-DATA-13 & BUG-CORE-25: History, Understudy & Proto ──
  it('[485b042f BUG-DATA-12/13] Prototype keys never poison lookups/hydration, history stays NaN-free, and Understudy resolves left neighbor past invalid IDs', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...PROTO_KEYS),
        arbWeaponId,
        fc.oneof(fc.constant(Number.NaN), fc.integer({ min: -10000, max: -1 })),
        (protoKey, validWid, badTime) => {
          // Prototype key safety across all registries
          expect(resolveLegacyWeapon(protoKey)).toEqual({ id: protoKey, tier: 0 });
          expect(hasWeaponGuide(protoKey)).toBe(false);
          expect(weaponGuide(protoKey)).toEqual({ kind: 'always', tip: '' });
          expect(getSummitDailyMutator(protoKey as 'catalyst_surge')).toEqual(SUMMIT_DAILY_MUTATORS[0]);
          expect(expandFilterGroups([protoKey as 'burn'])).toEqual([]);
          expect(matchWeaponToSynergyFilter(validWid, [protoKey as 'burn'], []).matches).toBe(false);
          expect(normalizeFighterName(protoKey)).toBe(protoKey);
          expect(isLegacyFighterName(protoKey)).toBe(false);
          expect(normalizeCanonicalFighterName(protoKey)).toBeUndefined();
          expect(migrateCoachMarkKey(`passives_${protoKey}`)).toBe(`passives_${protoKey}`);
          expect(parseShareUrlParams(`?mode=adventure&fighter=${protoKey}`).fighter).toBeUndefined();

          // Hydration strips prototype keys from arrays
          const hydrated = hydrateAdventureSave({
            ...createNewSave(),
            armory: [protoKey, validWid],
            completedBounties: [protoKey],
            unlockedWeaponEvolutions: [protoKey],
          });
          expect(hydrated).not.toBeNull();
          expect(hydrated!.armory).toContain(validWid);
          expect(hydrated!.armory).not.toContain(protoKey);

          // Understudy resolves left neighbor past arbitrary invalid IDs in both charmWeapons & buildReplayWeapons
          if (validWid !== 'understudy') {
            const cw = charmWeapons([validWid, 'removed-ghost-id', 'understudy']);
            expect(cw.map(w => w.id)).toEqual([validWid, 'understudy']);
            expect(cw[1].description).toContain('Copying ');

            const rw = buildReplayWeapons([validWid, 'removed-ghost-id', 'understudy']);
            expect(rw.map(w => w.id)).toEqual([validWid, 'understudy']);
            expect(rw[1].description).toContain('Copying ');
          }

          // History formatters & summarize stay finite under NaN/negative values
          expect(formatDuration(badTime)).toBe('0:00');
          expect(formatWhen(Number.NaN, Date.now())).toBe('—');
          const partial = sanitizeBattleRecord({
            at: Date.now(),
            levelId: '1-1',
            levelName: 'Meadow',
            fighter: 'Orange Tabby',
            outcome: 'won',
            damage: 120,
            dpm: 240,
            durationMs: 30000,
            weapons: [validWid, 999, null],
          });
          expect(partial).not.toBeNull();
          expect(Number.isFinite(summarize([partial!]).biggestHit)).toBe(true);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  // ── BUG-DATA-14 (485b042f): dailySeed NaN/Invalid Date & ?daily flags ─────
  it('[485b042f BUG-DATA-14] dailySeed guards Invalid Date & NaN inputs and parses valueless ?daily vs falsy flags cleanly', () => {
    fc.assert(
      fc.property(
        fc.oneof(fc.constant(Number.NaN), fc.constant(Number.POSITIVE_INFINITY), fc.integer({ min: -5, max: 100 })),
        fc.constantFrom('?mode=summit&daily', '?mode=summit&daily=1', '?mode=summit&daily=true'),
        fc.constantFrom('?mode=summit&daily=0', '?mode=summit&daily=false', '?mode=summit&daily='),
        (n, truthyQs, falsyQs) => {
          expect(getTodayUtcDate(new Date(Number.NaN))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          const sr = computeSummitRating({
            floorsCleared: n,
            victory: false,
            peakDpm: n,
            parries: n,
            perfectParries: n,
            evolutionsForged: n,
            ascension: n,
            act: n,
          });
          expect(Number.isFinite(sr.rating)).toBe(true);
          expect(Number.isFinite(sr.percentile)).toBe(true);

          const advCard = formatAdventureShareCard({
            levelId: '1-1',
            levelName: 'Meadow',
            stars: n,
            biggestHit: n,
            dpm: n,
            seed: 42,
          });
          expect(advCard).not.toContain('NaN');
          expect(advCard).not.toContain('Infinity');

          const sumCard = formatSummitShareCard({
            seed: 42,
            fighter: 'Orange Tabby',
            ascension: 0,
            act: n,
            floor: n,
            floorsCleared: n,
            victory: false,
            peakDpm: n,
            biggestHit: n,
            parries: 0,
            perfectParries: 0,
            evolutionsForged: 0,
          });
          expect(sumCard).not.toContain('NaN');
          expect(sumCard).not.toContain('Infinity');

          expect(parseShareUrlParams(truthyQs).daily).toBe(true);
          expect(parseShareUrlParams(falsyQs).daily).toBeUndefined();
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  // ── BUG-DATA-15/16/17/19/20 & ee183623 & 8f85e81a: Copy & Graph Integrity ─
  it('[485b042f/ee183623/8f85e81a BUG-DATA-15..20] Mechanics, weaponGuide, parryCounterMeta, alien cosmetic unlock labels & campaign branch graph stay honest & cycle-free', () => {
    // BUG-DATA-15/16: Permanent evolution copy & legacy seenMechanics key
    const save22 = {
      ...createSaveBefore('2-2'),
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
    };
    const mech = buildAdaptiveEvolutionMechanic(save22);
    const mechText = [mech.tagline, ...mech.body, JSON.stringify(mech.demo)].join(' ');
    expect(mechText).not.toMatch(/\+18 base damage|\(\d+s\)|for \d+s/);
    const migratedSeen = { ...save22, seenMechanics: [...save22.seenMechanics, 'weapon_evolutions'] };
    expect(lessonsDueBefore(getLevel('2-2'), migratedSeen).some(p => p.mechanic.id === 'evolutions')).toBe(false);

    // BUG-DATA-17: Zero diffCount jargon across ALL MECHANICS & synced PASSIVE_TUNING
    const allMechBlob = JSON.stringify(MECHANICS);
    expect(allMechBlob).not.toContain('diffCount');
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain(`${PASSIVE_TUNING.combo['combo.windowMs'] / 1000} seconds`);

    // BUG-DATA-19/20: cursed-idol ×1.35 & parryCounterMeta exact_same
    expect(weaponGuide('cursed-idol').look?.text).toContain('×1.35');
    expect(parryCounterMeta({ kind: 'exact_same', count: 2 }).explain).not.toContain('only 1 trait differs');

    // ee183623: Zero stale "3-1" dimension labels across ALL alien cosmetic unlock hints
    for (const key of ALL_WARDROBE_ASSET_KEYS) {
      const hint = formatWardrobeUnlockHint(getWardrobeUnlockSource(key));
      expect(hint).not.toMatch(/\b3D\b|\b4D\b|\b5D\b|Dimension/i);
    }

    // 8f85e81a / 1fc45434: Every campaign branchOf chain is acyclic and terminates on a real level
    const idSet = new Set(LEVELS.map(l => l.id));
    for (const side of SIDE_PATHS) {
      let cur = side;
      const visited = new Set<string>([cur.id]);
      while (cur.branchOf) {
        expect(idSet.has(cur.branchOf)).toBe(true);
        expect(visited.has(cur.branchOf)).toBe(false);
        visited.add(cur.branchOf);
        cur = getLevel(cur.branchOf);
      }
    }
    // World 5 Overlord trio (5-5, 5-5B, 5-5C) all exist in campaign
    expect(idSet.has('5-5')).toBe(true);
    expect(idSet.has('5-5B')).toBe(true);
    expect(idSet.has('5-5C')).toBe(true);
  });

  // ── BUG-DATA-21 (485b042f, 6db537a2): weaponLevel / tuningCost / tuningSpent ─
  it('[485b042f/6db537a2 BUG-DATA-21] weaponLevel, tuningCost & tuningSpent guard NaN/Infinity/negative tiers across ALL 56 Armory weapons', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_ARMORY_WEAPONS),
        fc.oneof(fc.constant(Number.NaN), fc.constant(Number.NEGATIVE_INFINITY), fc.integer({ min: -10, max: 0 })),
        (w, badTier) => {
          const save: AdventureSave = {
            ...createNewSave(),
            armory: [w.id],
            legacyWeaponTiers: { [w.id]: badTier },
            weaponTuning: { [w.id]: { explosionChance: badTier } },
          };
          const lv = weaponLevel(save, w.id);
          expect(Number.isInteger(lv)).toBe(true);
          expect(lv).toBeGreaterThanOrEqual(1);
          expect(lv).toBeLessThanOrEqual(5);

          const cost = tuningCost(save, w.id, 'explosionChance');
          expect(cost === null || (Number.isInteger(cost) && cost >= 0)).toBe(true);

          const spent = tuningSpent(save, w.id);
          expect(Number.isInteger(spent)).toBe(true);
          expect(spent).toBe(0);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  // ── BUG-CORE-18 (485b042f): Storage QuotaExceeded / SecurityError resilience ─
  it('[485b042f BUG-CORE-18] createBoolPref, TextSizeStorage, KeybindingsStorage & SpotlightStorage survive throwing MMKV writes and preserve in-memory state', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.constantFrom<'normal' | 'large'>('normal', 'large'),
        fc.constantFrom('k', 'h', 'j', 'z'),
        fc.stringMatching(/^[a-z_]{4,14}$/),
        (flag, textSize, keyChar, spotId) => {
          const throwingStore = {
            getBoolean: () => {
              throw new Error('SecurityError');
            },
            set: () => {
              throw new Error('QuotaExceededError');
            },
          };
          const pref = createBoolPref(throwingStore, 'k', !flag);
          expect(pref.get()).toBe(!flag);
          expect(() => pref.set(flag)).not.toThrow();
          expect(pref.get()).toBe(flag);

          const setSpy = jest.spyOn(storage, 'set').mockImplementation(() => {
            throw new Error('QuotaExceededError');
          });
          const getSpy = jest.spyOn(storage, 'getString').mockImplementation(() => {
            throw new Error('SecurityError');
          });
          try {
            expect(() => TextSizeStorage.set(textSize)).not.toThrow();
            expect(TextSizeStorage.get()).toBe(textSize);
            expect(() => KeybindingsStorage.bindAction('hint', keyChar)).not.toThrow();
            expect(KeybindingsStorage.get().hint).toEqual([keyChar]);
            expect(() => SpotlightStorage.markSeen(spotId)).not.toThrow();
            expect(SpotlightStorage.hasSeen(spotId)).toBe(true);
          } finally {
            setSpy.mockRestore();
            getSpy.mockRestore();
          }
        }
      ),
      pbtParams({ numRuns: 30 })
    );
  });

  // ── BUG-CORE-20 (485b042f): Base64URL Unicode round-trip & UTF-8 rejection ─
  it('[485b042f BUG-CORE-20] encodeBase64Url/decodeBase64Url round-trips ALL valid Unicode strings and rejects malformed/truncated/surrogate UTF-8', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 0, maxLength: 120 }), (str) => {
        // Skip lone surrogates which JS strings can contain only synthetically
        const wellFormed = str.replace(/[\uD800-\uDFFF]/g, '');
        expect(decodeBase64Url(encodeBase64Url(wellFormed))).toBe(wellFormed);
      }),
      pbtParams({ numRuns: 100 })
    );

    // Malformed UTF-8 byte sequences MUST return null
    for (const bad of ['gA', '_w', '4oI', '7aCA', '77-9_w', '===invalid===']) {
      expect(decodeBase64Url(bad)).toBeNull();
    }
  });

  // ── BUG-CORE-25 (485b042f): formatBigNumber, formatMultiplier & shop pool ─
  it('[485b042f BUG-CORE-25] formatBigNumber & formatMultiplier never emit -0, -×0, NaN, Infinity, ×1000, or unpromoted 1000K/M/B/T across suffix boundaries, and getRandomShopWeapon falls back when rolled rarity is maxed', () => {
    fc.assert(
      fc.property(
        fc.oneof(
          fc.double({ min: -1e12, max: 1e12, noNaN: false }),
          fc.double({ min: -0.05, max: 0.05, noNaN: true }),
          fc.double({ min: 999.0, max: 1001.0, noNaN: true }),
          // Explicit suffix promotion boundaries (K->M, M->B, B->T, T->1.0e15) + negative mirrors
          fc.double({ min: 999_500, max: 1_000_500, noNaN: true }),
          fc.double({ min: -1_000_500, max: -999_500, noNaN: true }),
          fc.double({ min: 999_500_000, max: 1_000_500_000, noNaN: true }),
          fc.double({ min: -1_000_500_000, max: -999_500_000, noNaN: true }),
          fc.double({ min: 999_500_000_000, max: 1_000_500_000_000, noNaN: true }),
          fc.double({ min: 999_500_000_000_000, max: 1_000_500_000_000_000, noNaN: true }),
          fc.constant(-0),
          fc.constant(Number.NaN),
          fc.constant(Number.POSITIVE_INFINITY),
          fc.constant(Number.NEGATIVE_INFINITY)
        ),
        (n) => {
          const big = formatBigNumber(n);
          expect(big).not.toBe('-0');
          expect(big).not.toContain('NaN');
          expect(big).not.toContain('Infinity');
          // Suffix promotion: 999.95K -> 1M, 999.95M -> 1B, 999.95B -> 1T, 999.95T -> 1.0e15 (NEVER 1000K/M/B/T)
          expect(big).not.toMatch(/1000[KMBT]/);

          const mult = formatMultiplier(n);
          expect(mult).not.toBe('-×0');
          expect(mult).not.toBe('×-0');
          expect(mult).not.toBe('×1000');
          expect(mult).not.toMatch(/1000[KMBT]/);
          expect(mult).not.toContain('NaN');
          expect(mult).not.toContain('Infinity');
        }
      ),
      pbtParams({ numRuns: 200 })
    );

    // Shop pool fallback when rolled rarity (legendary) is completely maxed out
    const legendaries = WEAPONS.filter(w => w.rarity === 'legendary');
    const maxedLegendaries = legendaries.flatMap(w =>
      Array.from({ length: w.maxCount ?? 1 }, (_, i) => ({ ...w, id: `${w.id}-${i}` }))
    );
    const spy = jest.spyOn(Math, 'random').mockReturnValue(0.0001);
    try {
      const picked = getRandomShopWeapon(maxedLegendaries, 10, 5);
      expect(picked.rarity).not.toBe('legendary');
      expect(canObtainWeapon(picked, maxedLegendaries)).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });

  // ── BUG-AR-27 (485b042f): Wardrobe randomizer never leaks locked eyeStyles ─
  it('[485b042f BUG-AR-27] randomizeLoadoutForCharacter never leaks locked eyeStyles or locked cosmetics across arbitrary unlock subsets (including empty [])', () => {
    const emptyBySlot = {
      hat: [],
      eyewear: [],
      neck: [],
      outfit: [],
      cape: [],
      prop: [],
    };
    const hatPool = HATS.slice(0, 6);

    fc.assert(
      fc.property(
        fc.subarray([...EYE_STYLES], { minLength: 0, maxLength: 4 }),
        fc.subarray(hatPool, { minLength: 0, maxLength: 4 }),
        fc.double({ min: 0, max: 0.999999, noNaN: true }),
        (unlockedEyes, unlockedHats, seedVal) => {
          let x = seedVal;
          const rng = () => {
            x = (x * 9301 + 0.49297) % 1;
            return x;
          };
          const loadout = randomizeLoadoutForCharacter(
            {
              bySlot: { ...emptyBySlot, hat: unlockedHats },
              eyeStyles: unlockedEyes,
              emotes: [],
            },
            rng
          );
          if (unlockedEyes.length === 0) {
            expect(loadout.eyeStyle === undefined || loadout.eyeStyle === 'default').toBe(true);
          } else if (loadout.eyeStyle && loadout.eyeStyle !== 'default') {
            expect(unlockedEyes.some(e => e.id === loadout.eyeStyle)).toBe(true);
          }
          if (loadout.hat) {
            expect(unlockedHats.some(h => h.id === loadout.hat)).toBe(true);
          }
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });
});
