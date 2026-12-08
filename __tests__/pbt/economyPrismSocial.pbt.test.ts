/**
 * PBT 4.0 — Layer 3: Economy, Progression, Battle History, Prism Deck & Social Invariant Suite.
 *
 * High-ROI randomized fast-check properties fencing off all 4 Layer 3 domains:
 *  1. Adventure Progression, 188-Bounty DAG, 1:1 Golden Rescue Map Keys, Workshop
 *     Coin Conservation (`fc.commands`), Relief/Cauldron Wager/Retreat Laws, and
 *     Hostile Hydration (`normalizeSkillNodes` / `reconcileUnlocks` / `hydrateAdventureSave`).
 *  2. Battle History retention, `REPLAY_LIMIT`, finite non-negative `damagePerMinute` /
 *     `bestDpmOn` / `summarize`, extreme-input `formatWhen` / `formatDuration` safety,
 *     and `sanitizeBattleRecord` clamping & strict idempotence.
 *  3. Prism Deck no-arbitrage Shop `fc.commands` (Clearance Sale + Coupon Tag + Golden Rush),
 *     `previewSelection === scoreSet === playSelectedSet` parity, Endless `getSmallBlindTarget`
 *     finite monotonic bounds, URL round-trip + prototype-key immunity + calendar date validation,
 *     unsigned Backup Code checksum + malformed payload rejection, unrecorded Endless accounting,
 *     and `NaN`/float index rejection.
 *  4. Social username moderation & `safeDisplayNameForViewer` / `sanitizeDisplayName` strict
 *     idempotence, zero invisible/bidi chars, profanity-bypass immunity & Scunthorpe safety;
 *     Pace Trace monotonicity & `NaN` resilience; Highlight Reel multi-wave chronology, zero
 *     false `"KNOCKOUT BLOW"` on defeats, and `NaN`-safe `resolveClipPickSchedule` / `scoreMatchCoolness`.
 */
import * as fc from 'fast-check';
import type { CharacterName } from '@/types';
import type { AdventureSave, FightLogEntry, LevelDef, RunState } from '@/adventure/types';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon, resolveLegacyWeapon } from '@/adventure/data/armory';
import { LEGACY_WEAPON_IDS } from '@/utils/gameDefinitions';
import {
  BOUNTIES,
  BOUNTY_EXCLUSIVE_L1,
  BOUNTY_EXCLUSIVE_L2,
  BOUNTY_EXCLUSIVE_WEAPON_IDS,
  isBountyExclusiveWeapon,
} from '@/adventure/data/bounties';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { FIGHTERS, STARTING_FIGHTERS } from '@/adventure/data/fighters';
import { LEVELS, PRACTICE_LEVELS } from '@/adventure/data/levels';
import { MAP_KEYS, isMapKeyReached } from '@/adventure/data/mapKeys';
import {
  CAULDRON_WAGERS,
  canAffordCauldronWager,
  computeRetreatCoins,
  isCauldronAvailable,
  type CauldronWagerTier,
} from '@/adventure/data/relief';
import { starRewards } from '@/adventure/data/rewards';
import { ACTIVE_TREE_CAP, SEALED_AT, exclusiveConflictFor, getSkillNode, skillTreeOf } from '@/adventure/data/skillTrees';
import { UPGRADES } from '@/adventure/data/upgrades';
import { MAX_TUNING_TIER, TUNING_COSTS, weaponStatLines } from '@/adventure/data/weaponStats';
import {
  STARTER_EVOLUTION_ID,
  applyLevelResult,
  applyRetreatResult,
  buyTuning,
  buyUpgrade,
  canBuyUpgrade,
  canTune,
  charmSlots,
  claimMapKey,
  createMaxedSave,
  createNewSave,
  equipCharm,
  fighterStarsSpent,
  isNodeSealed,
  reconcileUnlocks,
  refundAllCamp,
  refundTuning,
  refundUpgrade,
  refundableCoins,
  setCauldronWager,
  toggleCharm,
  totalStarsEarned,
  tuningSpent,
  unequipCharm,
} from '@/adventure/progress';
import { hydrateAdventureSave } from '@/adventure/save';
import {
  HISTORY_LIMIT,
  REPLAY_LIMIT,
  bestDpmOn,
  damagePerMinute,
  formatDuration,
  formatWhen,
  isBattleRecord,
  isFightReplayData,
  sanitizeBattleRecord,
  summarize,
  withBattle,
  type BattleOutcome,
  type BattleRecord,
  type FightReplayData,
} from '@/adventure/history';
import {
  BOSS_BLINDS,
  MAX_SMALL_BLIND_TARGET,
  STARTER_DECKS,
  VICTORY_ANTE,
  buildPrismShareUrl,
  buyShopCharm,
  buySpell,
  buyStarChart,
  buyVoucher,
  cashOutToShop,
  castSpell,
  clearPrismStorageError,
  continueEndless,
  createInitialPrismMeta,
  createRun as createPrismRun,
  decodeSaveBackup,
  encodeSaveBackup,
  findAllSetsOnBoard,
  getBlindTarget,
  getCharmSellValue,
  getSmallBlindTarget,
  importPrismBackupCode,
  isValidCalendarDate,
  loadPrismMeta,
  normalizeDailyDate,
  parsePrismUrlParams,
  playSelectedSet,
  previewSelection,
  recordPrismRunEnd,
  reorderCharm,
  rerollShop,
  resetPrismStorage,
  scoreSet,
  selectBlind,
  sellCharm,
  toggleCard,
  type BossBlindId,
  type PrismMeta,
  type PrismRun,
  type StarterDeckId,
  type VoucherId,
} from '@/prism';
import { encodeBase64Url } from '@/utils/codec';
import { hashStringToSeed } from '@/prism/engine/rng';
import {
  DEFAULT_FALLBACK_DISPLAY_NAME,
  isProfaneText,
  safeDisplayNameForViewer,
  validateUsername,
} from '@/social/username';
import {
  SOCIAL_MAX_DISPLAY_NAME_LEN,
  SOCIAL_MAX_PACE_POINTS,
  samplePaceHpPct,
  sanitizeDisplayName,
  sanitizePaceTrace,
  type PaceTracePoint,
} from '@/social/protocol';
import { extractPaceTrace } from '@/social/pace';
import {
  CLIP_PRE_ROLL_MS,
  resolveClipPickSchedule,
  scoreMatchCoolness,
  selectHighlightMoments,
} from '@/social/highlightReel';
import { ALL_FIGHTER_NAMES, pbtParams } from './harness';

const NON_STARTING_FIGHTERS: readonly CharacterName[] = ALL_FIGHTER_NAMES.filter(
  f => !STARTING_FIGHTERS.includes(f)
);

const TUNABLE_WEAPON_STATS: readonly { weaponId: string; statKey: string }[] = ALL_ARMORY_WEAPON_IDS.flatMap(
  weaponId => {
    const w = getArmoryWeapon(weaponId);
    if (!w) return [];
    return weaponStatLines(w, { level: 1, tuning: {} })
      .filter(l => l.tunable)
      .map(l => ({ weaponId, statKey: l.key }));
  }
);

const UPGRADE_IDS: readonly string[] = UPGRADES.map(u => u.id);
const ALL_CAMPAIGN_LEVELS: readonly LevelDef[] = [...LEVELS, ...PRACTICE_LEVELS];
const WORLD2_PLUS_LEVELS: readonly LevelDef[] = LEVELS.filter(
  l => !l.rules.sandbox && !l.rules.noGear && !l.id.startsWith('1-')
);
const WORLD1_LEVELS: readonly LevelDef[] = LEVELS.filter(l => l.id.startsWith('1-'));

const INVISIBLE_OR_CONTROL_RE =
  /[\u0000-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;

const INVISIBLE_CHARS = [
  '\u0000',
  '\u0007',
  '\u001B',
  '\u007F',
  '\u0085',
  '\u200B',
  '\u200C',
  '\u200D',
  '\u200E',
  '\u200F',
  '\u202A',
  '\u202D',
  '\u202E',
  '\u2060',
  '\u2066',
  '\u2069',
  '\uFEFF',
] as const;

const isConnectedToRoots = (fighter: CharacterName, ids: readonly string[]): boolean => {
  const owned = new Set(ids);
  const seen = new Set<string>();
  const queue = ids.filter(id => (getSkillNode(id)?.roots.length ?? 0) > 0);
  for (const id of queue) seen.add(id);
  while (queue.length > 0) {
    const cur = getSkillNode(queue.shift()!);
    for (const next of cur?.links ?? []) {
      if (owned.has(next) && !seen.has(next)) {
        seen.add(next);
        queue.push(next);
      }
    }
  }
  return seen.size === owned.size && ids.every(id => getSkillNode(id)?.fighter === fighter);
};

// =============================================================================
// MODULE 1: Adventure Progression, Bounties, Map Keys, Workshop & Relief/Wager
// =============================================================================

describe('PBT 4.0 Layer 3 — Module 1: Adventure Progression, Bounties, Map Keys, Workshop & Relief', () => {
  it('guarantees 1:1 Golden Rescue Map Keys reachability for all 13 non-starting fighters under any claim permutation and dirty-save reconciliation', () => {
    expect(MAP_KEYS).toHaveLength(NON_STARTING_FIGHTERS.length);

    const allStars = Object.fromEntries(LEVELS.map(l => [l.id, 3]));
    fc.assert(
      fc.property(
        fc.shuffledSubarray([...NON_STARTING_FIGHTERS], {
          minLength: NON_STARTING_FIGHTERS.length,
          maxLength: NON_STARTING_FIGHTERS.length,
        }),
        fc.shuffledSubarray(
          MAP_KEYS.map(k => k.id),
          { minLength: MAP_KEYS.length, maxLength: MAP_KEYS.length }
        ),
        (fighterOrder, keyOrder) => {
          let save: AdventureSave = { ...createNewSave(), stars: allStars };
          // Claiming a starting fighter or unknown key is always a no-op
          expect(claimMapKey(save, keyOrder[0], STARTING_FIGHTERS[0])).toBe(save);
          expect(claimMapKey(save, 'not-a-key', fighterOrder[0])).toBe(save);

          for (let i = 0; i < keyOrder.length; i++) {
            const keyId = keyOrder[i];
            const fighter = fighterOrder[i];
            const keyDef = MAP_KEYS.find(k => k.id === keyId)!;
            expect(isMapKeyReached(save, keyDef)).toBe(true);
            save = claimMapKey(save, keyId, fighter);
            // Re-claiming same key or same fighter is a strict no-op
            expect(claimMapKey(save, keyId, fighter)).toBe(save);
          }

          expect(save.unlockedFighters).toHaveLength(FIGHTERS.length);
          expect(Object.keys(save.claimedMapKeys ?? {})).toHaveLength(MAP_KEYS.length);
          expect(new Set(Object.values(save.claimedMapKeys ?? {})).size).toBe(NON_STARTING_FIGHTERS.length);
          for (const starter of STARTING_FIGHTERS) {
            expect(Object.values(save.claimedMapKeys ?? {})).not.toContain(starter);
          }
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  it('proves the 188-bounty DAG reaches 60/60 weapons, 180/180 evolutions & 188/188 bounties regardless of evaluation order', () => {
    const campaignWeapons = new Set<string>(
      LEVELS.flatMap(l => starRewards(l).flatMap(r => r.weapons ?? []))
    );
    fc.assert(
      fc.property(
        fc.shuffledSubarray([...BOUNTIES], { minLength: BOUNTIES.length, maxLength: BOUNTIES.length }),
        shuffledBounties => {
          const ownedWeapons = new Set<string>(campaignWeapons);
          const ownedEvos = new Set<string>([STARTER_EVOLUTION_ID]);
          const completed = new Set<string>();
          let rounds = 0;
          let progressed = true;
          while (progressed) {
            progressed = false;
            rounds += 1;
            for (const b of shuffledBounties) {
              if (completed.has(b.id)) continue;
              if (b.requiresWeapon && !ownedWeapons.has(b.requiresWeapon)) continue;
              completed.add(b.id);
              progressed = true;
              if (b.reward.evolution) ownedEvos.add(b.reward.evolution);
              for (const w of b.reward.weapons ?? []) ownedWeapons.add(w);
            }
            expect(rounds).toBeLessThanOrEqual(6);
          }
          expect(ownedWeapons.size).toBe(ALL_ARMORY_WEAPON_IDS.length);
          expect(ownedEvos.size).toBe(WEAPON_EVOLUTIONS.length);
          expect(completed.size).toBe(BOUNTIES.length);
          expect(BOUNTY_EXCLUSIVE_L1.length + BOUNTY_EXCLUSIVE_L2.length).toBe(
            BOUNTY_EXCLUSIVE_WEAPON_IDS.length
          );
          for (const id of BOUNTY_EXCLUSIVE_WEAPON_IDS) {
            expect(isBountyExclusiveWeapon(id)).toBe(true);
            expect(campaignWeapons.has(id)).toBe(false);
          }
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('enforces exact Workshop coin conservation (coins + refundableCoins === const) via stateful fc.commands and fixes negative-tier buyTuning', () => {
    interface WorkshopModel {
      initialWealth: number;
      initialLifetime: number;
    }
    interface WorkshopReal {
      save: AdventureSave;
    }

    const assertWorkshopInvariants = (m: WorkshopModel, r: WorkshopReal) => {
      const s = r.save;
      expect(Number.isInteger(s.coins)).toBe(true);
      expect(s.coins).toBeGreaterThanOrEqual(0);
      expect(s.coins + refundableCoins(s)).toBe(m.initialWealth);
      expect(s.lifetimeCoins).toBe(m.initialLifetime);
      expect(s.charms.length).toBeLessThanOrEqual(charmSlots(s));
      expect(new Set(s.charms).size).toBe(s.charms.length);
      for (const c of s.charms) {
        expect(s.armory).toContain(c);
      }
      for (const [wId, statMap] of Object.entries(s.weaponTuning ?? {})) {
        expect(s.armory).toContain(wId);
        for (const tier of Object.values(statMap)) {
          expect(Number.isInteger(tier)).toBe(true);
          expect(tier).toBeGreaterThanOrEqual(1);
          expect(tier).toBeLessThanOrEqual(MAX_TUNING_TIER);
        }
      }
    };

    const buyUpgradeCmd = (id: string): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        const before = r.save;
        const can = canBuyUpgrade(before, id);
        r.save = buyUpgrade(before, id);
        if (!can) expect(r.save).toBe(before);
        assertWorkshopInvariants(m, r);
      },
      toString: () => `buyUpgrade(${id})`,
    });

    const refundUpgradeCmd = (id: string): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        r.save = refundUpgrade(r.save, id);
        assertWorkshopInvariants(m, r);
      },
      toString: () => `refundUpgrade(${id})`,
    });

    const buyTuningCmd = (weaponId: string, statKey: string): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        const before = r.save;
        const can = canTune(before, weaponId, statKey);
        r.save = buyTuning(before, weaponId, statKey);
        if (!can) expect(r.save).toBe(before);
        assertWorkshopInvariants(m, r);
      },
      toString: () => `buyTuning(${weaponId},${statKey})`,
    });

    const refundTuningCmd = (weaponId: string): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        r.save = refundTuning(r.save, weaponId);
        assertWorkshopInvariants(m, r);
      },
      toString: () => `refundTuning(${weaponId})`,
    });

    const refundAllCmd = (): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        r.save = refundAllCamp(r.save);
        expect(r.save.coins).toBe(m.initialWealth);
        expect(refundableCoins(r.save)).toBe(0);
        assertWorkshopInvariants(m, r);
      },
      toString: () => 'refundAllCamp()',
    });

    const charmCmd = (op: 'equip' | 'unequip' | 'toggle', wId: string): fc.Command<WorkshopModel, WorkshopReal> => ({
      check: () => true,
      run(m, r) {
        r.save =
          op === 'equip'
            ? equipCharm(r.save, wId)
            : op === 'unequip'
              ? unequipCharm(r.save, wId)
              : toggleCharm(r.save, wId);
        assertWorkshopInvariants(m, r);
      },
      toString: () => `${op}Charm(${wId})`,
    });

    const sampleTunable = TUNABLE_WEAPON_STATS.slice(0, 24);
    const sampleArmory = [...new Set(sampleTunable.map(t => t.weaponId))];

    const cmdArb = fc.commands(
      [
        fc.constantFrom(...UPGRADE_IDS).map(buyUpgradeCmd),
        fc.constantFrom(...UPGRADE_IDS).map(refundUpgradeCmd),
        fc.constantFrom(...sampleTunable).map(t => buyTuningCmd(t.weaponId, t.statKey)),
        fc.constantFrom(...sampleArmory).map(refundTuningCmd),
        fc.constant(refundAllCmd()),
        fc
          .tuple(
            fc.constantFrom<'equip' | 'unequip' | 'toggle'>('equip', 'unequip', 'toggle'),
            fc.constantFrom(...sampleArmory, 'not-owned-weapon')
          )
          .map(([op, wId]) => charmCmd(op, wId)),
      ],
      { maxCommands: 35 }
    );

    fc.assert(
      fc.property(fc.integer({ min: 0, max: 60000 }), cmdArb, (startCoins, cmds) => {
        const base: AdventureSave = {
          ...createMaxedSave(),
          coins: startCoins,
          lifetimeCoins: startCoins,
          upgrades: {},
          weaponTuning: {},
          armory: sampleArmory,
          charms: sampleArmory.slice(0, 3),
        };
        fc.modelRun(
          () => ({
            model: { initialWealth: startCoins, initialLifetime: startCoins },
            real: { save: base },
          }),
          cmds
        );
      }),
      pbtParams({ numRuns: 45 })
    );

    // Explicit negative/NaN tier guard in buyTuning (Bug #5)
    fc.assert(
      fc.property(
        fc.constantFrom(...sampleTunable),
        fc.oneof(fc.integer({ min: -50, max: -1 }), fc.constant(Number.NaN), fc.constant(-0.5)),
        ({ weaponId, statKey }, badTier) => {
          const startCoins = 5000;
          const dirty: AdventureSave = {
            ...createNewSave(),
            workshopUnlocked: true,
            coins: startCoins,
            armory: [weaponId],
            weaponTuning: { [weaponId]: { [statKey]: badTier } },
          };
          const after = buyTuning(dirty, weaponId, statKey);
          expect(after.weaponTuning[weaponId]?.[statKey]).toBe(1);
          expect(after.coins).toBe(startCoins - TUNING_COSTS[0]);
          expect(tuningSpent(after, weaponId)).toBe(TUNING_COSTS[0]);
          const refunded = refundTuning(after, weaponId);
          expect(refunded.coins).toBe(startCoins);
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  it('enforces Cauldron Wager tier/eligibility/affordability gates and Retreat stake forfeiture laws', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...ALL_CAMPAIGN_LEVELS),
        fc.integer({ min: 0, max: 500 }),
        fc.boolean(),
        fc.constantFrom<number>(-2, -1, 0, 1, 2, 3, 99, Number.NaN),
        fc.integer({ min: 0, max: 3 }),
        fc.integer({ min: 0, max: 200 }),
        (level, startCoins, coinsUnlocked, rawTier, stars, runCoins) => {
          const base: AdventureSave = {
            ...createNewSave(),
            coins: startCoins,
            lifetimeCoins: startCoins,
            coinsUnlocked,
          };

          // setCauldronWager must reject all invalid tiers and unaffordable tiers
          const afterSet = setCauldronWager(base, rawTier as CauldronWagerTier);
          const isValidTier = rawTier === 0 || rawTier === 1 || rawTier === 2;
          if (!isValidTier || (rawTier > 0 && !canAffordCauldronWager(base, rawTier as CauldronWagerTier))) {
            expect(afterSet).toBe(base);
          } else {
            expect(afterSet.cauldronWager).toBe(rawTier);
          }

          // applyLevelResult must NEVER settle an ineligible/unaffordable/invalid wager even via explicit opts
          const res = applyLevelResult(base, level, stars, runCoins, undefined, {
            cauldronWager: rawTier as CauldronWagerTier,
          });
          expect(res.save.coins).toBeGreaterThanOrEqual(0);
          expect([0, 1, 2]).toContain(res.save.cauldronWager);

          const eligible =
            !level.rules.sandbox &&
            (rawTier === 1 || rawTier === 2) &&
            isCauldronAvailable(level, base) &&
            canAffordCauldronWager(base, rawTier as CauldronWagerTier);
          if (!eligible) {
            expect(res.cauldronWager ?? 0).toBe(0);
            expect(res.wagerStakeDelta ?? 0).toBe(0);
          } else {
            const stake = CAULDRON_WAGERS[rawTier as 1 | 2].stakeCoins;
            expect(res.cauldronWager).toBe(rawTier);
            if (stars >= 2) expect(res.wagerStakeDelta).toBe(stake);
            else if (stars === 1) expect(res.wagerStakeDelta).toBe(0);
            else expect(res.wagerStakeDelta).toBe(-stake);
          }
        }
      ),
      pbtParams({ numRuns: 100 })
    );

    // Retreat stake-dodge prevention (Bug #2) + non-wagered retreat parity
    fc.assert(
      fc.property(
        fc.constantFrom(...WORLD2_PLUS_LEVELS),
        fc.constantFrom<1 | 2>(1, 2),
        fc.integer({ min: 0, max: 12 }),
        fc.integer({ min: 0, max: 120 }),
        fc.integer({ min: 150, max: 600 }),
        (level, wagerTier, matches, runCoins, startCoins) => {
          const stake = CAULDRON_WAGERS[wagerTier].stakeCoins;
          const wageredSave: AdventureSave = {
            ...createNewSave(),
            coinsUnlocked: true,
            coins: startCoins,
            lifetimeCoins: startCoins,
            cauldronWager: wagerTier,
          };
          const ret = applyRetreatResult(wageredSave, level, {
            matches,
            coins: runCoins,
            cauldronWager: wagerTier,
          });
          const expectedRetained = computeRetreatCoins(matches, runCoins, true);
          expect(ret.coinsRetained).toBe(expectedRetained);
          expect(ret.wagerStakeDelta).toBe(-stake);
          expect(ret.save.coins).toBe(Math.max(0, startCoins + expectedRetained - stake));
          // Cannot dodge wager loss by retreating with < 5 matches
          if (matches < 5) {
            expect(ret.save.coins).toBe(startCoins - stake);
          }

          // World 1 level: wager is NOT eligible, so retreat never forfeits stake
          const w1Level = WORLD1_LEVELS[0];
          const w1Ret = applyRetreatResult(wageredSave, w1Level, {
            matches,
            coins: runCoins,
            cauldronWager: wagerTier,
          });
          expect(w1Ret.wagerStakeDelta ?? 0).toBe(0);
          expect(w1Ret.save.coins).toBe(startCoins + expectedRetained);
        }
      ),
      pbtParams({ numRuns: 60 })
    );
  });

  it('sanitizes hostile saves through hydrateAdventureSave & reconcileUnlocks with strict idempotence and zero free-coin printing', () => {
    const sampleWeapons = ALL_ARMORY_WEAPON_IDS.slice(0, 12);
    const tabbyNodes = skillTreeOf('Orange Tabby').map(n => n.id);
    const foxNodes = skillTreeOf('Sly Fox').map(n => n.id);
    const pandaNodes = skillTreeOf('Panda').map(n => n.id);

    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 40 }),
        fc.subarray(sampleWeapons, { minLength: 0, maxLength: 6 }),
        fc.subarray(tabbyNodes, { minLength: 0, maxLength: tabbyNodes.length }),
        fc.subarray(foxNodes, { minLength: 0, maxLength: 8 }),
        fc.boolean(),
        fc.integer({ min: -50, max: 100 }),
        fc.constantFrom<number>(-3, -0.5, 0, 0.5, 1, 2, 7, Number.NaN),
        (clearedCount, ownedArmory, dirtyTabbyNodes, dirtyFoxNodes, foxUnlocked, rawCoins, rawTier) => {
          const stars: Record<string, number> = {};
          for (let i = 0; i < clearedCount && i < LEVELS.length; i++) {
            stars[LEVELS[i].id] = 3;
          }
          const unownedWeapon = sampleWeapons.find(w => !ownedArmory.includes(w)) ?? 'echo-stone';
          const unownedStat = TUNABLE_WEAPON_STATS.find(t => t.weaponId === unownedWeapon)?.statKey ?? 'echoChance';

          const hostile = {
            ...createNewSave(),
            version: 1,
            coins: rawCoins,
            lifetimeCoins: rawCoins,
            stars,
            unlockedFighters: foxUnlocked ? ['Orange Tabby', 'Sly Fox'] : ['Orange Tabby'],
            armory: [...ownedArmory],
            weaponTuning: {
              [unownedWeapon]: { [unownedStat]: 4 },
              ...(ownedArmory[0]
                ? {
                    [ownedArmory[0]]: {
                      [TUNABLE_WEAPON_STATS.find(t => t.weaponId === ownedArmory[0])?.statKey ?? 'explosionChance']:
                        rawTier,
                    },
                  }
                : {}),
            },
            skillNodes: {
              'Orange Tabby': dirtyTabbyNodes,
              'Sly Fox': dirtyFoxNodes,
              Panda: pandaNodes.slice(0, 5), // Panda is NEVER unlocked here
            },
            claimedMapKeys: {
              'key-1': 'Orange Tabby', // starting fighter!
              'key-2': 'Sly Fox',
              'key-3': 'Sly Fox', // duplicate!
              'bogus-key': 'Panda', // invalid key!
            },
            cauldronWager: 99,
          };

          const hydrated = hydrateAdventureSave(hostile);
          expect(hydrated).not.toBeNull();
          const h = hydrated!;

          // 1. Skill tree invariants: unlocked fighters only, root-connected, unsealed, conflict-free, <= min(stars, ACTIVE_TREE_CAP)
          const earned = totalStarsEarned(h);
          const budget = Math.min(earned, ACTIVE_TREE_CAP);
          for (const [fighter, nodes] of Object.entries(h.skillNodes)) {
            expect(h.unlockedFighters).toContain(fighter);
            expect(isConnectedToRoots(fighter as CharacterName, nodes)).toBe(true);
            for (const id of nodes) {
              const def = getSkillNode(id)!;
              expect(def).toBeDefined();
              expect(isNodeSealed(h, def)).toBe(false);
              if (def.requires) expect(earned).toBeGreaterThanOrEqual(SEALED_AT);
            }
            for (let i = 0; i < nodes.length; i++) {
              expect(exclusiveConflictFor(nodes.slice(0, i), nodes[i])).toBeUndefined();
            }
            expect(fighterStarsSpent(h, fighter as CharacterName)).toBeLessThanOrEqual(budget);
          }

          // 2. weaponTuning pruned strictly to owned armory & integer 1..MAX_TUNING_TIER
          for (const [wId, statMap] of Object.entries(h.weaponTuning)) {
            expect(h.armory).toContain(wId);
            for (const tier of Object.values(statMap)) {
              expect(Number.isInteger(tier)).toBe(true);
              expect(tier).toBeGreaterThanOrEqual(1);
              expect(tier).toBeLessThanOrEqual(MAX_TUNING_TIER);
            }
          }
          // If unownedWeapon wasn't granted by earned stars, it must NEVER appear in weaponTuning or print coins!
          if (!h.armory.includes(unownedWeapon)) {
            expect(h.weaponTuning[unownedWeapon]).toBeUndefined();
          }
          expect(refundableCoins({ ...h, weaponTuning: { [unownedWeapon]: { [unownedStat]: 4 } }, armory: [] })).toBe(
            0
          );

          // 3. claimedMapKeys has zero starting fighters, zero duplicates, all valid keys
          const claimedVals = Object.values(h.claimedMapKeys ?? {});
          expect(new Set(claimedVals).size).toBe(claimedVals.length);
          for (const starter of STARTING_FIGHTERS) {
            expect(claimedVals).not.toContain(starter);
          }
          for (const keyId of Object.keys(h.claimedMapKeys ?? {})) {
            expect(MAP_KEYS.some(k => k.id === keyId)).toBe(true);
          }

          // 4. Relief fields & idempotence
          expect([0, 1, 2]).toContain(h.cauldronWager);
          expect(h.coins).toBeGreaterThanOrEqual(0);
          expect(reconcileUnlocks(h)).toEqual(h);
          expect(hydrateAdventureSave(h)).toEqual(h);
        }
      ),
      pbtParams({ numRuns: 60 })
    );

    // Explicit >ACTIVE_TREE_CAP (110★) connected non-exclusive tree hydration check:
    // even when a player has >110★ earned stars, normalizeSkillNodes must enforce ACTIVE_TREE_CAP!
    const allStars: Record<string, number> = {};
    for (const lvl of LEVELS) allStars[lvl.id] = 3;
    const tabbyAllNodes = skillTreeOf('Orange Tabby');
    const overCapTree: string[] = [];
    for (const node of tabbyAllNodes) {
      if (!exclusiveConflictFor(overCapTree, node.id)) overCapTree.push(node.id);
    }
    const overCapSpent = overCapTree.reduce((s, id) => s + (getSkillNode(id)?.cost ?? 0), 0);
    expect(overCapSpent).toBeGreaterThan(ACTIVE_TREE_CAP);
    const hydratedOverCap = hydrateAdventureSave({
      ...createNewSave(),
      stars: allStars,
      unlockedFighters: ['Orange Tabby'],
      skillNodes: { 'Orange Tabby': overCapTree },
    });
    expect(hydratedOverCap).not.toBeNull();
    expect(fighterStarsSpent(hydratedOverCap!, 'Orange Tabby')).toBeLessThanOrEqual(ACTIVE_TREE_CAP);

    // Every canonical Armory weapon (including `snowball`, previously shadowed by LEGACY_WEAPON_IDS)
    // must NEVER be shadowed in LEGACY_WEAPON_IDS and must survive reconcileUnlocks & hydrateAdventureSave!
    for (const weaponId of ALL_ARMORY_WEAPON_IDS) {
      expect(Object.prototype.hasOwnProperty.call(LEGACY_WEAPON_IDS, weaponId)).toBe(false);
      expect(resolveLegacyWeapon(weaponId)).toEqual({ id: weaponId, tier: 0 });
      const stat = TUNABLE_WEAPON_STATS.find(t => t.weaponId === weaponId);
      const save: AdventureSave = {
        ...createNewSave(),
        coins: 500,
        armory: [weaponId],
        charms: [weaponId],
        ...(stat ? { weaponTuning: { [weaponId]: { [stat.statKey]: 1 } } } : {}),
      };
      const reconciled = reconcileUnlocks(save);
      expect(reconciled.armory).toContain(weaponId);
      expect(reconciled.charms).toContain(weaponId);
      expect(reconciled.coins).toBe(500);
      if (stat) {
        expect(reconciled.weaponTuning[weaponId]?.[stat.statKey]).toBe(1);
      }
      const hydrated = hydrateAdventureSave(save);
      expect(hydrated).not.toBeNull();
      expect(hydrated!.armory).toContain(weaponId);
      expect(hydrated!.charms).toContain(weaponId);
      expect(hydrated!.coins).toBe(500);
    }
  });
});

// =============================================================================
// MODULE 2: Battle History Retention, Aggregators & Sanitizer Idempotence
// =============================================================================

describe('PBT 4.0 Layer 3 — Module 2: Battle History Retention, Finite Laws & Sanitizer Idempotence', () => {
  const makeCleanReplay = (overrides: Partial<FightReplayData> = {}): FightReplayData => ({
    levelId: '1-2',
    foeName: 'Bramble',
    fighter: 'Orange Tabby',
    status: 'won',
    endReason: 'defeated',
    maxHearts: 5,
    totalDamage: 60,
    elapsedMs: 25_000,
    matches: 5,
    mistakes: 0,
    weapons: ['blast-powder'],
    weaponBuilds: { 'blast-powder': { level: 1, tuning: {} } },
    skillNodes: ['tabby-0-1'],
    log: [
      {
        t: 0,
        wave: 0,
        kind: 'wave',
        damage: 0,
        setDamage: 0,
        coins: 0,
        hearts: 5,
        heartsDelta: 0,
        foeHp: 60,
        foeMaxHp: 60,
        lines: [],
      },
      {
        t: 5000,
        wave: 0,
        kind: 'set',
        damage: 60,
        setDamage: 40,
        coins: 5,
        hearts: 5,
        heartsDelta: 0,
        foeHp: 0,
        foeMaxHp: 60,
        lines: [],
      },
    ],
    ...overrides,
  });

  const makeRecord = (overrides: Partial<BattleRecord> = {}): BattleRecord => ({
    at: 1_700_000_000_000,
    levelId: '1-2',
    levelName: 'Ouch!',
    foe: 'Prickle',
    fighter: 'Orange Tabby',
    outcome: 'won',
    stars: 2,
    damage: 60,
    dpm: 144,
    biggestHit: 24,
    sets: 5,
    mistakes: 0,
    durationMs: 25_000,
    coins: 20,
    evolutions: 0,
    weapons: ['blast-powder'],
    ...overrides,
  });

  it('caps history at HISTORY_LIMIT and stored replays at REPLAY_LIMIT on newest entries', () => {
    const replay = makeCleanReplay();
    fc.assert(
      fc.property(
        fc.integer({ min: REPLAY_LIMIT + 1, max: REPLAY_LIMIT + 35 }),
        count => {
          let hist: BattleRecord[] = [];
          for (let i = 0; i < count; i++) {
            hist = withBattle(hist, makeRecord({ at: i + 1, replay }));
          }
          expect(hist.length).toBeLessThanOrEqual(HISTORY_LIMIT);
          expect(hist.length).toBe(Math.min(count, HISTORY_LIMIT));
          const withReplays = hist.filter(r => r.replay !== undefined);
          expect(withReplays.length).toBe(REPLAY_LIMIT);
          // Replays are strictly on the newest REPLAY_LIMIT entries
          for (let i = 0; i < hist.length - REPLAY_LIMIT; i++) {
            expect(hist[i].replay).toBeUndefined();
          }
          for (let i = hist.length - REPLAY_LIMIT; i < hist.length; i++) {
            expect(hist[i].replay).toBeDefined();
          }
        }
      ),
      pbtParams({ numRuns: 15 })
    );
  });

  it('keeps damagePerMinute, bestDpmOn, summarize, formatWhen & formatDuration safe under NaN/Infinity/extreme numbers', () => {
    const hostileNumArb = fc.oneof(
      fc.double({ min: -1e18, max: 1e18 }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY),
      fc.constant(0),
      fc.constant(-1),
      fc.constant(8.64e15 + 1000),
      fc.constant(-8.64e15 - 1000)
    );

    fc.assert(
      fc.property(hostileNumArb, hostileNumArb, (a, b) => {
        const dpm = damagePerMinute({ totalDamage: a, elapsedMs: b });
        expect(Number.isFinite(dpm)).toBe(true);
        expect(Number.isInteger(dpm)).toBe(true);
        expect(dpm).toBeGreaterThanOrEqual(0);

        const when = formatWhen(a, b);
        expect(when).not.toContain('NaN');
        expect(when).not.toContain('undefined');
        expect(when.length).toBeGreaterThan(0);

        const dur = formatDuration(a);
        expect(dur).toMatch(/^\d+:\d{2}$/);
      }),
      pbtParams({ numRuns: 150 })
    );

    const outcomeArb = fc.constantFrom<BattleOutcome>('won', 'survived', 'lost', 'practice', 'left');
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            levelId: fc.constantFrom('1-1', '1-2', '2-3'),
            outcome: outcomeArb,
            dpm: hostileNumArb,
            damage: hostileNumArb,
            biggestHit: hostileNumArb,
          }),
          { maxLength: 20 }
        ),
        entries => {
          const history = entries.map((e, i) =>
            makeRecord({
              at: i + 1,
              levelId: e.levelId,
              outcome: e.outcome,
              dpm: e.dpm,
              damage: e.damage,
              biggestHit: e.biggestHit,
            })
          );
          for (const lvl of ['1-1', '1-2', '2-3', '9-9']) {
            const best = bestDpmOn(history, lvl);
            const hasEligible = history.some(r => r.levelId === lvl && r.outcome !== 'left');
            if (!hasEligible) {
              expect(best).toBeNull();
            } else {
              expect(best).not.toBeNull();
              expect(Number.isFinite(best!)).toBe(true);
              expect(best!).toBeGreaterThanOrEqual(0);
            }
          }
          const sum = summarize(history);
          expect(Number.isFinite(sum.bestDpm) && sum.bestDpm >= 0).toBe(true);
          expect(Number.isFinite(sum.biggestHit) && sum.biggestHit >= 0).toBe(true);
          expect(Number.isFinite(sum.totalDamage) && sum.totalDamage >= 0).toBe(true);
          expect(sum.battles).toBe(history.length);
        }
      ),
      pbtParams({ numRuns: 80 })
    );
  });

  it('clamps evosTriggered, peakBaseDamage & replay numeric fields and enforces strict sanitizeBattleRecord idempotence', () => {
    const numOrBad = fc.oneof(
      fc.integer({ min: -100, max: 500 }),
      fc.double({ min: -50, max: 500, noNaN: false }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY)
    );

    fc.assert(
      fc.property(
        numOrBad,
        numOrBad,
        fc.integer({ min: -50, max: 500 }),
        fc.integer({ min: -50, max: 500 }),
        fc.integer({ min: -20, max: 20 }),
        fc.integer({ min: -20, max: 20 }),
        numOrBad,
        fc.array(fc.oneof(fc.constant('tabby-0-1'), fc.constant(''), fc.integer(), fc.constant(null)), {
          maxLength: 5,
        }),
        (evosTrig, peakBase, rDmg, rElapsed, rMatches, rMistakes, rBiggest, rawSkillNodes) => {
          const dirty = {
            ...makeRecord({
              evosTriggered: evosTrig,
              peakBaseDamage: peakBase,
            }),
            replay: {
              ...makeCleanReplay({
                totalDamage: rDmg,
                elapsedMs: rElapsed,
                matches: rMatches,
                mistakes: rMistakes,
                biggestHit: rBiggest,
                evosTriggered: evosTrig,
                peakBaseDamage: peakBase,
              }),
              skillNodes: rawSkillNodes,
            },
          };

          const clean = sanitizeBattleRecord(dirty);
          expect(clean).not.toBeNull();
          const c = clean!;
          expect(isBattleRecord(c)).toBe(true);
          if (c.evosTriggered !== undefined) {
            expect(Number.isFinite(c.evosTriggered) && c.evosTriggered >= 0).toBe(true);
          }
          if (c.peakBaseDamage !== undefined) {
            expect(Number.isFinite(c.peakBaseDamage) && c.peakBaseDamage >= 0).toBe(true);
          }
          if (c.replay) {
            expect(isFightReplayData(c.replay)).toBe(true);
            expect(c.replay.totalDamage).toBeGreaterThanOrEqual(0);
            expect(c.replay.elapsedMs).toBeGreaterThanOrEqual(0);
            expect(c.replay.matches).toBeGreaterThanOrEqual(0);
            expect(c.replay.mistakes).toBeGreaterThanOrEqual(0);
            if (c.replay.biggestHit !== undefined) {
              expect(Number.isFinite(c.replay.biggestHit) && c.replay.biggestHit >= 0).toBe(true);
            }
            if (c.replay.evosTriggered !== undefined) {
              expect(Number.isFinite(c.replay.evosTriggered) && c.replay.evosTriggered >= 0).toBe(true);
            }
            if (c.replay.peakBaseDamage !== undefined) {
              expect(Number.isFinite(c.replay.peakBaseDamage) && c.replay.peakBaseDamage >= 0).toBe(true);
            }
            expect(c.replay.skillNodes.every(s => typeof s === 'string')).toBe(true);
          }
          // Strict idempotence
          expect(sanitizeBattleRecord(c)).toEqual(c);
        }
      ),
      pbtParams({ numRuns: 80 })
    );
  });
});

// =============================================================================
// MODULE 3: Prism Deck Economy, Scoring Parity, Endless Bounds & Persistence
// =============================================================================

describe('PBT 4.0 Layer 3 — Module 3: Prism Deck No-Arbitrage, Parity, Endless Bounds & Save Laws', () => {
  beforeEach(() => {
    resetPrismStorage();
    clearPrismStorageError();
  });

  it('prevents positive-gold Shop buy/sell arbitrage under Clearance Sale + Coupon Tag + Golden Rush via stateful fc.commands', () => {
    const netWorth = (run: PrismRun): number =>
      run.gold + run.charms.reduce((sum, c) => sum + getCharmSellValue(c.charmId), 0);

    interface ShopModel {
      maxNetWorth: number;
    }
    interface ShopReal {
      run: PrismRun;
    }

    const assertShopInvariants = (m: ShopModel, r: ShopReal) => {
      const run = r.run;
      expect(run.gold).toBeGreaterThanOrEqual(0);
      expect(Number.isInteger(run.gold)).toBe(true);
      expect(run.charms.length).toBeLessThanOrEqual(run.maxCharms);
      expect(run.spells.length).toBeLessThanOrEqual(run.maxSpells);
      const nw = netWorth(run);
      expect(nw).toBeLessThanOrEqual(m.maxNetWorth);
      m.maxNetWorth = Math.min(m.maxNetWorth, nw);
      if (run.shop) {
        for (const offer of run.shop.charms) {
          if (!offer.freeFromTag) {
            expect(offer.price).toBeGreaterThanOrEqual(getCharmSellValue(offer.charmId));
          }
        }
      }
    };

    const buyCharmCmd = (idx: number): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = buyShopCharm(r.run, idx);
        assertShopInvariants(m, r);
      },
      toString: () => `buyShopCharm(${idx})`,
    });

    const sellCharmCmd = (idx: number): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = sellCharm(r.run, idx);
        assertShopInvariants(m, r);
      },
      toString: () => `sellCharm(${idx})`,
    });

    const buyChartCmd = (idx: number): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = buyStarChart(r.run, idx);
        assertShopInvariants(m, r);
      },
      toString: () => `buyStarChart(${idx})`,
    });

    const buySpellCmd = (idx: number): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = buySpell(r.run, idx);
        assertShopInvariants(m, r);
      },
      toString: () => `buySpell(${idx})`,
    });

    const buyVoucherCmd = (): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = buyVoucher(r.run);
        assertShopInvariants(m, r);
      },
      toString: () => 'buyVoucher()',
    });

    const rerollCmd = (): fc.Command<ShopModel, ShopReal> => ({
      check: () => true,
      run(m, r) {
        r.run = rerollShop(r.run);
        assertShopInvariants(m, r);
      },
      toString: () => 'rerollShop()',
    });

    const cmdArb = fc.commands(
      [
        fc.integer({ min: 0, max: 2 }).map(buyCharmCmd),
        fc.integer({ min: 0, max: 5 }).map(sellCharmCmd),
        fc.integer({ min: 0, max: 1 }).map(buyChartCmd),
        fc.integer({ min: 0, max: 2 }).map(buySpellCmd),
        fc.constant(buyVoucherCmd()),
        fc.constant(rerollCmd()),
      ],
      { maxCommands: 30 }
    );

    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z0-9]{4,10}$/),
        fc.integer({ min: 6, max: 80 }),
        fc.boolean(),
        cmdArb,
        (seed, gold, preOwnClearance, cmds) => {
          // Build a shop with Golden Rush + Coupon Tag + Clearance Sale (either pre-owned or buyable in-shop!)
          const base = selectBlind(
            createPrismRun({
              seed,
              deckId: 'classic_prism',
              startedAt: 1_700_000_000_000,
            })
          );
          const readyToClear: PrismRun = {
            ...base,
            dailyMutatorId: 'golden_rush',
            gold,
            vouchers: preOwnClearance ? (['clearance_sale'] as VoucherId[]) : [],
            anteVoucherId: preOwnClearance ? 'extra_hand' : 'clearance_sale',
            pendingTags: {
              investmentCount: 0,
              freeRareCharmNextShop: false,
              couponHalfOffNextShop: true,
              bonusHandsNextBlind: 0,
            },
            blindTarget: 1,
          };
          const sets = findAllSetsOnBoard(readyToClear.board, readyToClear.boardCols);
          expect(sets.length).toBeGreaterThan(0);
          const cleared = playSelectedSet({ ...readyToClear, selectedIndices: [...sets[0].indices] });
          const shopRun = cashOutToShop(cleared);
          expect(shopRun.phase).toBe('shop');

          fc.modelRun(
            () => ({
              model: { maxNetWorth: netWorth(shopRun) },
              real: { run: shopRun },
            }),
            cmds
          );
        }
      ),
      pbtParams({ numRuns: 40 })
    );
  });

  it('maintains exact previewSelection === scoreSet === playSelectedSet parity across random decks and Boss Blinds', () => {
    const deckIds = STARTER_DECKS.map(d => d.id);
    const bossIds: (BossBlindId | null)[] = [null, ...BOSS_BLINDS.map(b => b.id)];

    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z0-9]{4,10}$/),
        fc.constantFrom(...deckIds),
        fc.constantFrom(...bossIds),
        (seed, deckId, bossId) => {
          const started = selectBlind(createPrismRun({ seed, deckId, startedAt: 1_700_000_000_000 }));
          const run: PrismRun = {
            ...started,
            activeBossId: bossId,
            blindTarget: 999_999_999,
          };
          const sets = findAllSetsOnBoard(run.board, run.boardCols);
          expect(sets.length).toBeGreaterThan(0);
          const chosen = [...sets[0].indices];
          const withSel = { ...run, selectedIndices: chosen };
          const prev = previewSelection(withSel);
          const scored = scoreSet(withSel, chosen, { preview: true });
          const played = playSelectedSet(withSel);

          expect(prev.isValidSet).toBe(true);
          expect(scored).not.toBeNull();
          expect(played.lastScoreBreakdown).not.toBeNull();

          expect(prev.patternHand).toBe(scored!.patternHand);
          expect(prev.estimatedChips).toBe(scored!.finalChips);
          expect(prev.estimatedMult).toBe(scored!.finalMult);
          expect(prev.estimatedTotal).toBe(scored!.finalScore);
          expect(prev.estimatedGold).toBe(scored!.goldDelta);

          expect(played.lastScoreBreakdown!.patternHand).toBe(prev.patternHand);
          expect(played.lastScoreBreakdown!.finalChips).toBe(prev.estimatedChips);
          expect(played.lastScoreBreakdown!.finalMult).toBe(prev.estimatedMult);
          expect(played.lastScoreBreakdown!.finalScore).toBe(prev.estimatedTotal);
          expect(played.lastScoreBreakdown!.goldDelta).toBe(prev.estimatedGold);
        }
      ),
      pbtParams({ numRuns: 50 })
    );
  });

  it('keeps Endless getSmallBlindTarget & getBlindTarget finite, positive, safe-integer, and monotonically non-decreasing across Ante -10..200 & NaN', () => {
    const anteArb = fc.oneof(
      fc.integer({ min: -10, max: 200 }),
      fc.double({ min: -10, max: 200, noNaN: false }),
      fc.constant(Number.NaN),
      fc.constant(Number.NEGATIVE_INFINITY),
      fc.constant(Number.POSITIVE_INFINITY)
    );
    const kindArb = fc.constantFrom<'small' | 'big' | 'boss'>('small', 'big', 'boss');
    const bossArb = fc.constantFrom<BossBlindId>(...BOSS_BLINDS.map(b => b.id));

    fc.assert(
      fc.property(anteArb, anteArb, kindArb, bossArb, (a, b, kind, bossId) => {
        const ta = getSmallBlindTarget(a);
        const tb = getSmallBlindTarget(b);
        expect(Number.isFinite(ta) && ta > 0 && ta <= MAX_SMALL_BLIND_TARGET).toBe(true);
        expect(Number.isFinite(tb) && tb > 0 && tb <= MAX_SMALL_BLIND_TARGET).toBe(true);
        if (!Number.isNaN(a) && !Number.isNaN(b) && a <= b) {
          expect(ta).toBeLessThanOrEqual(tb);
        }

        const full = getBlindTarget(a, kind, bossId, 1.15);
        expect(Number.isFinite(full)).toBe(true);
        expect(full).toBeGreaterThan(0);
        expect(full).toBeLessThanOrEqual(Number.MAX_SAFE_INTEGER);
      }),
      pbtParams({ numRuns: 150 })
    );
  });

  it('round-trips Prism URLs, rejects prototype-key decks, and validates real calendar dates', () => {
    const deckIds = STARTER_DECKS.map(d => d.id);
    const validDateArb = fc
      .integer({ min: Date.UTC(2024, 0, 1), max: Date.UTC(2030, 11, 31) })
      .map(ms => new Date(ms).toISOString().slice(0, 10));

    fc.assert(
      fc.property(
        fc.stringMatching(/^[A-Z0-9]{4,12}$/),
        fc.constantFrom(...deckIds),
        fc.option(validDateArb, { nil: undefined }),
        (seed, deckId, dailyDate) => {
          const url = buildPrismShareUrl(seed, {
            baseUrl: 'https://nshapes.app',
            deckId,
            dailyDate,
          });
          const parsed = parsePrismUrlParams(url);
          expect(parsed).not.toBeNull();
          expect(parsed!.isPrism).toBe(true);
          expect(parsed!.seed).toBe(seed);
          expect(parsed!.dailyDate).toBe(dailyDate);
          expect(parsed!.deckId).toBe(deckId === 'classic_prism' ? undefined : deckId);
        }
      ),
      pbtParams({ numRuns: 60 })
    );

    // Prototype-key immunity (Bug #12)
    for (const protoKey of ['constructor', 'toString', 'valueOf', '__proto__', 'hasOwnProperty', 'prototype']) {
      const parsed = parsePrismUrlParams(`https://nshapes.app/?mode=prism&seed=TEST1&deck=${protoKey}`);
      expect(parsed?.deckId).toBeUndefined();
      const run = createPrismRun({ seed: 'TEST1', deckId: protoKey as StarterDeckId });
      expect(run.deckId).toBe('classic_prism');
      expect(run.gold).toBe(STARTER_DECKS[0].startingGold);
    }

    // Calendar date validation (Bug #17b)
    for (const badDate of ['2026-99-99', '2026-02-30', '2026-02-29', '2026-04-31', '2026-00-10', '2026-13-01']) {
      expect(isValidCalendarDate(badDate)).toBe(false);
      expect(normalizeDailyDate(badDate)).not.toBe(badDate);
      expect(isValidCalendarDate(normalizeDailyDate(badDate))).toBe(true);
      expect(parsePrismUrlParams(`?mode=prism&daily=${badDate}`)?.dailyDate).toBeUndefined();
    }
    expect(isValidCalendarDate('2024-02-29')).toBe(true);
    expect(normalizeDailyDate('2024-02-29')).toBe('2024-02-29');
  });

  it('emits unsigned backup checksums, rejects checksum-valid malformed payloads, and counts unrecorded Endless runs accurately', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 100 }),
        fc.integer({ min: 0, max: 20 }),
        fc.stringMatching(/^[A-Z0-9]{4,10}$/),
        fc.boolean(),
        (totalRuns, victories, bestAnte, seed, includeRun) => {
          const meta: PrismMeta = {
            ...createInitialPrismMeta(),
            totalRuns,
            victories,
            bestAnte,
            bestEndlessAnte: bestAnte > 8 ? bestAnte : 0,
          };
          const run = includeRun ? selectBlind(createPrismRun({ seed, startedAt: 1_700_000_000_000 })) : null;
          const code = encodeSaveBackup(meta, run);
          const parts = code.split(':');
          expect(parts).toHaveLength(3);
          expect(parts[0]).toBe('PRISM1');
          // Strictly unsigned 6-char base36 (never negative '-'!)
          expect(parts[1]).toMatch(/^[0-9A-Z]{6}$/);

          const decoded = decodeSaveBackup(code);
          expect(decoded.ok).toBe(true);
          if (decoded.ok) {
            expect(decoded.meta).toEqual(meta);
            expect(decoded.run?.seed ?? null).toBe(run?.seed ?? null);
          }
        }
      ),
      pbtParams({ numRuns: 80 })
    );

    // Checksum-valid malformed payloads must return { ok: false } instead of crashing writePrismMeta (Bug #15)
    const malformedPayloads = [
      { v: 1, meta: { version: 1, unlockedDecks: 'not-array', completedDailyDates: null }, run: null },
      { v: 1, meta: { ...createInitialPrismMeta(), unlockedDecks: ['constructor'] }, run: null },
      { v: 1, meta: { ...createInitialPrismMeta(), completedDailyDates: ['2026-99-99'] }, run: null },
      { v: 1, meta: { ...createInitialPrismMeta(), totalRuns: -5 }, run: null },
      { v: 1, meta: { ...createInitialPrismMeta(), deckWins: [] }, run: null },
      { v: 1, meta: createInitialPrismMeta(), run: { version: 1, deckId: 'constructor', anteBlinds: [] } },
    ];
    for (const bad of malformedPayloads) {
      const b64 = encodeBase64Url(JSON.stringify(bad));
      const csum = (hashStringToSeed(b64) >>> 0).toString(36).toUpperCase().padStart(6, '0').slice(0, 6);
      const code = `PRISM1:${csum}:${b64}`;
      expect(decodeSaveBackup(code).ok).toBe(false);
      expect(importPrismBackupCode(code).ok).toBe(false);
    }

    // Unrecorded victory -> continueEndless -> defeat counts run + victory once (Bug #17a)
    resetPrismStorage();
    const base = createPrismRun({ seed: 'UNRECEND', startedAt: 1_700_000_000_000 });
    const victoryRun: PrismRun = {
      ...base,
      ante: VICTORY_ANTE,
      phase: 'victory',
      stats: { ...base.stats, setsPlayed: 16, spellsUsed: 3, totalScore: 400_000 },
    };
    const endlessRun = continueEndless(victoryRun);
    const endlessDefeat: PrismRun = {
      ...endlessRun,
      ante: 10,
      phase: 'defeat',
      stats: { ...endlessRun.stats, setsPlayed: 22, spellsUsed: 5, totalScore: 1_200_000 },
    };
    const m1 = recordPrismRunEnd(endlessDefeat);
    expect(m1.totalRuns).toBe(1);
    expect(m1.victories).toBe(1);
    expect(m1.deckWins[endlessDefeat.deckId]).toBe(1);
    expect(m1.bestEndlessAnte).toBe(10);
    expect(m1.totalSetsPlayed).toBe(22);
    // Repeat call is idempotent
    const m2 = recordPrismRunEnd(endlessDefeat);
    expect(m2.totalRuns).toBe(1);
    expect(m2.victories).toBe(1);
    expect(m2.totalSetsPlayed).toBe(22);
    expect(loadPrismMeta().victories).toBe(1);
  });

  it('rejects NaN, Infinity, fractional, and OOB indices cleanly in toggleCard, castSpell, reorderCharm & shop actions', () => {
    const badIndexArb = fc.constantFrom<number>(
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      -1,
      -0.5,
      0.5,
      1.5,
      99
    );

    const base = selectBlind(createPrismRun({ seed: 'IDXGUARD', deckId: 'alchemist_grimoire', startedAt: 1000 }));
    const playWithCharms: PrismRun = {
      ...base,
      charms: [
        ...base.charms,
        { instanceId: 'c-extra', charmId: 'rainbow-charm', state: { counter: 0 } },
      ],
    };

    fc.assert(
      fc.property(badIndexArb, badIndexArb, (idxA, idxB) => {
        expect(toggleCard(playWithCharms, idxA)).toBe(playWithCharms);
        expect(reorderCharm(playWithCharms, idxA, idxB)).toBe(playWithCharms);
        expect(reorderCharm(playWithCharms, 0, idxA)).toBe(playWithCharms);
        expect(reorderCharm(playWithCharms, idxA, 0)).toBe(playWithCharms);
        expect(sellCharm(playWithCharms, idxA)).toBe(playWithCharms);
        const castRes = castSpell(playWithCharms, idxA);
        expect(castRes).toBe(playWithCharms);
        // Also when selectedIndices is manually poisoned with a float/NaN
        const poisoned = { ...playWithCharms, selectedIndices: [idxA] };
        const castPoisoned = castSpell(poisoned, 0);
        expect(castPoisoned.spells).toHaveLength(playWithCharms.spells.length);
        expect(castPoisoned.stats.spellsUsed).toBe(0);
      }),
      pbtParams({ numRuns: 50 })
    );
  });
});

// =============================================================================
// MODULE 4: Social Username Moderation, Pace Trace & Highlight Reel Laws
// =============================================================================

describe('PBT 4.0 Layer 3 — Module 4: Social Moderation, Pace Trace & Highlight Reel Laws', () => {
  it('enforces strict idempotence, zero invisible/bidi chars, profanity-bypass immunity & Scunthorpe safety', () => {
    const arbHostileDisplayName = fc
      .array(
        fc.oneof(
          fc.constantFrom('A', 'b', 'C', '9', ' ', '\t', '\n', '.', '_', '-', "'", 'é'),
          fc.constantFrom(...INVISIBLE_CHARS)
        ),
        { minLength: 0, maxLength: 40 }
      )
      .map(arr => arr.join(''));

    fc.assert(
      fc.property(arbHostileDisplayName, raw => {
        const viewer1 = safeDisplayNameForViewer(raw);
        const viewer2 = safeDisplayNameForViewer(viewer1);
        expect(viewer2).toBe(viewer1);
        expect(viewer1.length).toBeGreaterThan(0);
        expect(viewer1.length).toBeLessThanOrEqual(SOCIAL_MAX_DISPLAY_NAME_LEN);
        expect(INVISIBLE_OR_CONTROL_RE.test(viewer1)).toBe(false);
        expect(isProfaneText(viewer1)).toBe(false);
        expect(viewer1).toBe(viewer1.trim());

        const san1 = sanitizeDisplayName(raw);
        const san2 = sanitizeDisplayName(san1);
        expect(san2).toBe(san1);
        expect(san1.length).toBeGreaterThan(0);
        expect(san1.length).toBeLessThanOrEqual(SOCIAL_MAX_DISPLAY_NAME_LEN);
        expect(INVISIBLE_OR_CONTROL_RE.test(san1)).toBe(false);
        expect(san1).toBe(san1.trim());
      }),
      pbtParams({ numRuns: 150 })
    );

    // Profanity-bypass immunity across invisible chars & dot/underscore/hyphen/space separators
    const severeTerms = [
      'cunt',
      'porn',
      'fuck',
      'shit',
      'slut',
      'whore',
      'nigger',
      'faggot',
      'kike',
      'spic',
      'rape',
      'penis',
    ] as const;

    fc.assert(
      fc.property(
        fc.constantFrom(...severeTerms),
        fc.constantFrom('.', '_', '-', ' ', '\u200B', '\u202E', '\uFEFF'),
        (word, sep) => {
          const obfuscated = word.split('').join(sep);
          expect(isProfaneText(obfuscated)).toBe(true);
          expect(safeDisplayNameForViewer(obfuscated)).toBe(DEFAULT_FALLBACK_DISPLAY_NAME);
          const v1 = validateUsername(obfuscated);
          const v2 = validateUsername(obfuscated);
          expect(v1.ok).toBe(false);
          // Stateless validation: repeating produces identical result (no /g lastIndex bug)
          expect(v2).toEqual(v1);
        }
      ),
      pbtParams({ numRuns: 80 })
    );

    // Zero Scunthorpe false positives on normal valid names
    for (const safeName of [
      'Scunthorpe',
      'Assessor',
      'Classic',
      'Classic Bass',
      'Grape Fox',
      'Dr. Fox',
      'Swift Tabby',
      'Therapist',
      'Peninsula',
      'Nathan W.',
      "O'Malley_99",
      'Renée',
    ]) {
      expect(isProfaneText(safeName)).toBe(false);
      expect(validateUsername(safeName).ok).toBe(true);
      expect(safeDisplayNameForViewer(safeName)).toBe(safeName);
    }
  });

  it('keeps extractPaceTrace, sanitizePaceTrace & samplePaceHpPct finite, monotonic & NaN-resilient', () => {
    const maybeNaN = fc.oneof(
      fc.double({ min: -500, max: 120_000, noNaN: false }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );

    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            t: maybeNaN,
            damage: maybeNaN,
            foeHp: maybeNaN,
            foeMaxHp: maybeNaN,
          }),
          { maxLength: 80 }
        ),
        maybeNaN,
        maybeNaN,
        maybeNaN,
        maybeNaN,
        (logRows, runFoeHp, runFoeMaxHp, runElapsedMs, runTotalDamage) => {
          const fakeRun = {
            foeHp: runFoeHp,
            foeMaxHp: runFoeMaxHp,
            elapsedMs: runElapsedMs,
            totalDamage: runTotalDamage,
            log: logRows.map(r => ({
              t: r.t,
              wave: 0,
              kind: 'set' as const,
              damage: r.damage,
              setDamage: r.damage,
              coins: 0,
              hearts: 3,
              heartsDelta: 0,
              foeHp: r.foeHp,
              foeMaxHp: r.foeMaxHp,
              lines: [],
            })),
          } as unknown as RunState;

          const trace = extractPaceTrace(fakeRun);
          expect(trace.length).toBeGreaterThanOrEqual(2);
          expect(trace.length).toBeLessThanOrEqual(SOCIAL_MAX_PACE_POINTS);
          for (let i = 0; i < trace.length; i++) {
            const pt = trace[i];
            expect(Number.isFinite(pt.tMs) && pt.tMs >= 0).toBe(true);
            expect(Number.isFinite(pt.foeHpPct) && pt.foeHpPct >= 0 && pt.foeHpPct <= 1).toBe(true);
            expect(Number.isFinite(pt.dmg) && pt.dmg >= 0).toBe(true);
            if (i > 0) expect(pt.tMs).toBeGreaterThanOrEqual(trace[i - 1].tMs);
          }

          // samplePaceHpPct returns null for non-finite timestamps and finite [0, 1] for finite ones
          expect(samplePaceHpPct(trace, Number.NaN)).toBeNull();
          expect(samplePaceHpPct(trace, Number.POSITIVE_INFINITY)).toBeNull();
          expect(samplePaceHpPct(trace, Number.NEGATIVE_INFINITY)).toBeNull();
          expect(samplePaceHpPct([], 1000)).toBeNull();

          const midT = Math.round((trace[0].tMs + trace[trace.length - 1].tMs) / 2);
          for (const probe of [-100, 0, midT, trace[trace.length - 1].tMs + 5000]) {
            const pct = samplePaceHpPct(trace, probe);
            expect(pct).not.toBeNull();
            expect(Number.isFinite(pct!) && pct! >= 0 && pct! <= 1).toBe(true);
          }

          // sanitizePaceTrace is idempotent
          expect(sanitizePaceTrace(trace as readonly PaceTracePoint[])).toEqual(trace);
        }
      ),
      pbtParams({ numRuns: 70 })
    );
  });

  it('guarantees strict multi-wave highlight chronology, zero false KNOCKOUT BLOW on defeats, and NaN-safe schedules & coolness', () => {
    const makeEntry = (
      idx: number,
      wave: number,
      damage: number,
      foeHp: number,
      kind: FightLogEntry['kind'] = 'set'
    ): FightLogEntry => ({
      t: (idx + 1) * 1500,
      wave,
      kind,
      damage,
      setDamage: Math.round(Math.max(0, Number.isFinite(damage) ? damage : 0) * 0.7),
      coins: 2,
      hearts: 3,
      heartsDelta: 0,
      foeHp,
      foeMaxHp: 200,
      lines: [],
    });

    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 3 }),
        fc.array(fc.integer({ min: 10, max: 200 }), { minLength: 2, maxLength: 6 }),
        fc.array(fc.integer({ min: 10, max: 200 }), { minLength: 0, maxLength: 6 }),
        fc.boolean(),
        fc.integer({ min: 1, max: 6 }),
        (extraWaves, wave0Dmgs, finalWaveDmgs, endsInFinalKo, maxTop) => {
          const log: FightLogEntry[] = [];
          let idx = 0;

          // Wave 0 ends in a KO (foeHp === 0)
          for (let i = 0; i < wave0Dmgs.length; i++) {
            const isLast = i === wave0Dmgs.length - 1;
            log.push(makeEntry(idx++, 0, wave0Dmgs[i], isLast ? 0 : 120 - i * 10));
          }

          // Optional intermediate wave(s)
          for (let w = 1; w < extraWaves; w++) {
            log.push(makeEntry(idx++, w, 0, 200, 'wave'));
            log.push(makeEntry(idx++, w, 80, 0, 'set'));
          }

          // Final wave: starts with wave entry (foeHp = 200)
          const finalWave = extraWaves;
          log.push(makeEntry(idx++, finalWave, 0, 200, 'wave'));
          for (let i = 0; i < finalWaveDmgs.length; i++) {
            const isLast = i === finalWaveDmgs.length - 1;
            const hp = isLast && endsInFinalKo ? 0 : Math.max(15, 200 - (i + 1) * 20);
            log.push(makeEntry(idx++, finalWave, finalWaveDmgs[i], hp, 'set'));
          }

          const selected = selectHighlightMoments(log, { maxTopMatches: maxTop });
          expect(selected.length).toBeGreaterThanOrEqual(1);
          expect(selected.length).toBeLessThanOrEqual(maxTop + 1);

          // Strict ascending chronological moveIndex order
          for (let i = 1; i < selected.length; i++) {
            expect(selected[i].moveIndex).toBeGreaterThan(selected[i - 1].moveIndex);
          }

          const last = selected[selected.length - 1];
          expect(last.role).toBe('clincher');
          const genuineFinalKo = finalWaveDmgs.length > 0 && endsInFinalKo;
          if (!genuineFinalKo) {
            expect(last.badge).toBe('FINAL CLINCHER');
            expect(last.badge).not.toBe('KNOCKOUT BLOW');
            expect(last.badge).not.toBe('PEAK KO FINISHER');
          } else {
            expect(['KNOCKOUT BLOW', 'PEAK KO FINISHER']).toContain(last.badge);
          }
        }
      ),
      pbtParams({ numRuns: 90 })
    );

    // NaN / Infinity safety for scoreMatchCoolness & resolveClipPickSchedule (Bug #20)
    const hostileNum = fc.oneof(
      fc.double({ min: -5000, max: 50000, noNaN: false }),
      fc.constant(Number.NaN),
      fc.constant(Number.POSITIVE_INFINITY),
      fc.constant(Number.NEGATIVE_INFINITY)
    );

    fc.assert(
      fc.property(
        hostileNum,
        hostileNum,
        hostileNum,
        hostileNum,
        fc.array(hostileNum, { minLength: 0, maxLength: 4 }),
        hostileNum,
        fc.constantFrom<'top_cool' | 'peak_hit' | 'clincher'>('top_cool', 'peak_hit', 'clincher'),
        (dmg, setDmg, holdMs, slotCount, pickOffsets, moveGapMs, role) => {
          const entry: FightLogEntry = {
            t: 1000,
            wave: 0,
            kind: 'set',
            damage: dmg,
            setDamage: setDmg,
            coins: 0,
            hearts: 3,
            heartsDelta: 0,
            foeHp: 10,
            foeMaxHp: 100,
            set: {
              cards: 10,
              cardBonus: 0,
              collateral: {},
              flatBonus: 0,
              multiplier: 1,
              rainbow: false,
              extra: 0,
              hit: 10,
              diffTraits: 2,
              graceUsed: false,
              sinceLastMs: 1000,
              combo: dmg,
              surgeMultiplier: setDmg,
            },
            lines: [{ type: 'blast', amount: dmg }],
          };
          const coolness = scoreMatchCoolness(entry);
          expect(Number.isFinite(coolness.score)).toBe(true);
          expect(coolness.score).toBeGreaterThanOrEqual(0);

          const schedule = resolveClipPickSchedule(
            {
              role,
              holdMs,
              snapshot: {
                pickOffsetsMs: pickOffsets.length > 0 ? pickOffsets : undefined,
                moveGapMs,
              } as Parameters<typeof resolveClipPickSchedule>[0]['snapshot'],
            },
            slotCount
          );
          expect(schedule.preRollMs).toBe(CLIP_PRE_ROLL_MS);
          expect(Number.isFinite(schedule.commitAtMs)).toBe(true);
          expect(Number.isFinite(schedule.totalHoldMs)).toBe(true);
          expect(schedule.totalHoldMs).toBeGreaterThan(schedule.commitAtMs);
          for (let i = 0; i < schedule.tapTimesMs.length; i++) {
            expect(Number.isFinite(schedule.tapTimesMs[i])).toBe(true);
            expect(schedule.tapTimesMs[i]).toBeGreaterThanOrEqual(schedule.preRollMs);
            if (i > 0) {
              expect(schedule.tapTimesMs[i]).toBeGreaterThan(schedule.tapTimesMs[i - 1]);
            }
          }
          if (schedule.tapTimesMs.length > 0) {
            expect(schedule.commitAtMs).toBeGreaterThan(schedule.tapTimesMs[schedule.tapTimesMs.length - 1]);
          }
        }
      ),
      pbtParams({ numRuns: 100 })
    );
  });
});
