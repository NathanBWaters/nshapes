/**
 * Regression test suite for Adventure Data & Persistence fixes (BUG-DATA-01..BUG-DATA-21).
 *
 * Every test reproduces a concrete failure mode or data-vs-engine contradiction
 * across coach, lessons, progress, save/saveShare, loadoutPresets, history,
 * dailySeed, weaponLevels, armory, parry, relief, weaponGuide, skillTrees, and mechanics.
 */
import type { Card } from '@/types';
import { storage } from '@/utils/storage';
import { getLevel } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { parryCounterMeta, resolveParrySpec } from '@/adventure/data/parry';
import {
  applyTailwindStarCap,
  computeHiddenPurseDeposit,
  settleCauldronWager,
} from '@/adventure/data/relief';
import { ACTIVE_TREE_CAP, getSkillNode, skillTreeOf } from '@/adventure/data/skillTrees';
import { charmWeapons, resolveLegacyWeapon } from '@/adventure/data/armory';
import { hasWeaponGuide, weaponGuide } from '@/adventure/data/weaponGuide';
import { expandFilterGroups, matchWeaponToSynergyFilter } from '@/adventure/data/synergy';
import { TUNING_COSTS } from '@/adventure/data/weaponStats';
import { createRun } from '@/adventure/engine/run';
import { isInPerfectWindow, pickPerfectWindowRange } from '@/adventure/engine/parry';
import {
  computeLiveGuidance,
  diagnoseResultTip,
  parryOnboardingCallout,
  predictThirdCard,
} from '@/adventure/coach';
import { buildAdaptiveEvolutionMechanic, lessonsDueBefore } from '@/adventure/lessons';
import {
  applyLevelResult,
  buyNode,
  canBuyNode,
  COACH_KEYS,
  createMaxedSave,
  createNewSave,
  createSaveBefore,
  fighterStarsSpent,
  hasUnspentStars,
  migrateWeaponIds,
  reconcileUnlocks,
} from '@/adventure/progress';
import {
  ADVENTURE_SAVE_KEY,
  hydrateAdventureSave,
  loadAdventureSave,
  mergeDiscoveredEvolutions,
  recordBattle,
} from '@/adventure/save';
import {
  computeBackupChecksum,
  decodeFullSaveBackup,
  encodeFullSaveBackup,
  SAVE_BACKUP_PREFIX,
} from '@/adventure/saveShare';
import { encodeBase64Url } from '@/utils/codec';
import { createInitialSpireMeta } from '@/spire/save';
import {
  applyLoadoutPreset,
  clearLoadoutPreset,
  loadLoadoutPresets,
  reorderCharmSlots,
  saveLoadoutPreset,
} from '@/adventure/loadoutPresets';
import {
  buildReplayWeapons,
  formatDuration,
  formatWhen,
  sanitizeBattleRecord,
  summarize,
  type BattleRecord,
} from '@/adventure/history';
import {
  computeSummitRating,
  evaluateFreePlayDaily,
  formatAdventureShareCard,
  formatSummitShareCard,
  getSummitDailyMutator,
  getTodayUtcDate,
  parseShareUrlParams,
  SUMMIT_DAILY_MUTATORS,
} from '@/adventure/dailySeed';
import { tuningCost, tuningSpent, weaponLevel } from '@/adventure/weaponLevels';
import type { AdventureSave, ParryState, RunState } from '@/adventure/types';

const card = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: Card['number'],
  extra?: Partial<Card>
): Card => ({
  id,
  shape,
  color,
  number,
  shading: 'solid',
  selected: false,
  ...extra,
});

describe('Adventure Data & Persistence bugfix regressions', () => {
  beforeEach(() => {
    storage.clearAll();
  });

  // ── BUG-DATA-01: parryOnboardingCallout vs mid-bar golden Perfect Parry zone ──
  it('[BUG-DATA-01] parryOnboardingCallout fires inside the real mid-bar Perfect Parry zone, not after it closes', () => {
    const spec16 = resolveParrySpec(getLevel('1-6'))!;
    const { startPct, endPct } = pickPerfectWindowRange(spec16.windupMs, spec16.perfectWindowMs, 12345, 0);
    // Midpoint of the golden window (progress ~0.55): msLeft is far larger than perfectWindowMs
    const midProgress = (startPct + endPct) / 2;
    const midMsLeft = Math.round(spec16.windupMs * (1 - midProgress));
    expect(midMsLeft).toBeGreaterThan(spec16.perfectWindowMs);

    const midState: ParryState = {
      spec: spec16,
      phase: 'windup',
      msLeft: midMsLeft,
      durationMs: spec16.windupMs,
      perfectStartPct: startPct,
      perfectEndPct: endPct,
      warned: true,
      stallsUsed: 0,
      parries: 0,
      perfectParries: 0,
    };
    expect(isInPerfectWindow(midState)).toBe(true);
    const calloutMid = parryOnboardingCallout(midState, {
      seenWindup: true,
      seenPerfect: false,
      seenCounter: false,
    });
    expect(calloutMid?.key).toBe(COACH_KEYS.parryFirstPerfect);

    // After the golden zone has closed (late in windup, msLeft < perfectWindowMs): MUST NOT fire Perfect callout!
    const lateMsLeft = Math.min(spec16.perfectWindowMs - 500, Math.round(spec16.windupMs * (1 - Math.min(0.98, endPct + 0.05))));
    const lateState: ParryState = { ...midState, msLeft: lateMsLeft };
    expect(isInPerfectWindow(lateState)).toBe(false);
    const calloutLate = parryOnboardingCallout(lateState, {
      seenWindup: true,
      seenPerfect: false,
      seenCounter: false,
    });
    expect(calloutLate).toBeNull();
  });

  // ── BUG-DATA-02: computeLiveGuidance on 1-3 teaches all_different, not Rainbow ──
  it('[BUG-DATA-02] computeLiveGuidance on 1-3 teaches All-Different instead of misdirecting to Rainbow Matches', () => {
    const lvl13 = getLevel('1-3');
    const save13 = createSaveBefore('1-3');
    const run13 = createRun(lvl13, save13, { seed: 13 });
    const guide = computeLiveGuidance(run13, { seenIntro: false });
    expect(guide).not.toBeNull();
    expect(guide!.kind).toBe('opening');
    expect(guide!.message).toContain('All Unique');
    expect(guide!.message).toBe(MECHANICS[lvl13.introduces].coach);
  });

  // ── BUG-DATA-03: predictThirdCard handles Wildcards in selection and on board ──
  it('[BUG-DATA-03] predictThirdCard recognizes Wildcards both in selected pair and on board', () => {
    const c1 = card('c1', 'oval', 'red', 1);
    const wild = card('w1', 'diamond', 'green', 2, { isWild: true });
    const other = card('c3', 'oval', 'red', 1); // does NOT match placeholder traits of wild

    // Wildcard in the selected pair -> ANY remaining board card completes a valid Set
    const predWithWildInPair = predictThirdCard([c1, wild], ['shape', 'color'], [c1, wild, other]);
    expect(predWithWildInPair).not.toBeNull();
    expect(predWithWildInPair!.existsOnBoard).toBe(true);
    expect(predWithWildInPair!.cardId).toBe('c3');
    expect(predWithWildInPair!.identicalPair).toBe(false);
    expect(predWithWildInPair!.neededSummary).toMatch(/any card/i);

    // Non-wild pair with a Wildcard sitting on the board -> board Wildcard satisfies the 3rd card
    const c2 = card('c2', 'diamond', 'green', 2);
    const boardWild = card('bw', 'oval', 'red', 1, { isWild: true });
    const predWithWildOnBoard = predictThirdCard([c1, c2], ['shape', 'color'], [c1, c2, boardWild]);
    expect(predWithWildOnBoard).not.toBeNull();
    expect(predWithWildOnBoard!.existsOnBoard).toBe(true);
    expect(predWithWildOnBoard!.cardId).toBe('bw');
  });

  // ── BUG-DATA-04: ACTIVE_TREE_CAP enforced in canBuyNode/buyNode, hasUnspentStars & diagnoseResultTip ──
  it('[BUG-DATA-04] canBuyNode/buyNode enforce ACTIVE_TREE_CAP and hasUnspentStars/diagnoseResultTip clear when no node is buyable', () => {
    // Build a maxed save with only Orange Tabby unlocked and fill Orange Tabby up to ACTIVE_TREE_CAP
    let save: AdventureSave = {
      ...createMaxedSave(),
      unlockedFighters: ['Orange Tabby'],
      selectedFighter: 'Orange Tabby',
      skillNodes: {},
    };
    const tree = skillTreeOf('Orange Tabby');
    let progress = true;
    while (progress) {
      progress = false;
      for (const n of tree) {
        if (canBuyNode(save, n.id)) {
          save = buyNode(save, n.id);
          progress = true;
        }
      }
    }
    const spent = fighterStarsSpent(save, 'Orange Tabby');
    expect(spent).toBeLessThanOrEqual(ACTIVE_TREE_CAP);
    // Every remaining unowned node cannot be bought (either exclusive, needsLink, or exceeds ACTIVE_TREE_CAP)
    for (const n of tree) {
      expect(canBuyNode(save, n.id)).toBe(false);
    }
    // Camp badge must NOT get stuck true when nothing is buyable!
    expect(hasUnspentStars(save)).toBe(false);

    // Programmatic buyNode must refuse any node that would push spent past ACTIVE_TREE_CAP
    const atCapCandidate = tree.find(
      n => !save.skillNodes['Orange Tabby']?.includes(n.id) && spent + n.cost > ACTIVE_TREE_CAP
    );
    expect(atCapCandidate).toBeDefined();
    expect(buyNode(save, atCapCandidate!.id)).toBe(save);

    // diagnoseResultTip must NOT tell the capped player to spend unspendable stars on Orange Tabby
    const lvl18 = getLevel('1-8');
    const run18: RunState = { ...createRun(lvl18, save, { seed: 18 }), mistakes: 0, evolutionsTriggered: 1 };
    const tip = diagnoseResultTip(lvl18, run18, 0, save);
    expect(tip?.quickAction?.kind).not.toBe('open_tree');
  });

  // ── BUG-DATA-05: normalizeSkillNodes drops nodes orphaned after exclusive-conflict pruning ──
  it('[BUG-DATA-05] reconcileUnlocks prunes skill nodes orphaned after an exclusive conflict is removed', () => {
    const maxed = createMaxedSave();
    // Pick a fighter whose exclusive pair has a downstream node reachable only via one branch (e.g. Sly Fox 0-10 vs 1-10 -> cap-2)
    // Or simpler: construct Orange Tabby with cap-1 -> scale-1 & scale-2 (both scale-1 and scale-2 are exclusive),
    // and check a real chain where a node hangs exclusively off a pruned exclusive peer:
    // On Cairn Turtle: b1-3 and b2-3 are exclusive; cap-1 links to b1-3 & b2-3, and scale-1 links to cap-1.
    // Put ONLY the path through b2-3 (no path to b1-3 except b1-3 is NOT connected) -> wait, both must be connected first!
    // On Sly Fox: roots -> 0-1 -> 0-2 -> ... -> 0-10, and roots -> 1-1 -> ... -> 1-10; cap-2 links ONLY to 0-10 & 1-10?
    // Let's find any node B in any fighter tree that has an exclusive peer A AND a child C whose ONLY owned neighbor is B.
    const foxTree = skillTreeOf('Sly Fox');
    const byId = new Map(foxTree.map(n => [n.id, n]));
    const nA = foxTree.find(n => n.exclusiveWith && n.links.length > 0)!;
    const nB = byId.get(nA.exclusiveWith!)!;
    // Find shortest path from any root to nA and to nB
    const pathTo = (target: string, avoid?: string): string[] => {
      const parent = new Map<string, string | null>();
      const q: string[] = [];
      for (const n of foxTree) {
        if (n.roots.length > 0 && n.id !== avoid) {
          parent.set(n.id, null);
          q.push(n.id);
        }
      }
      while (q.length) {
        const cur = q.shift()!;
        if (cur === target) break;
        for (const nxt of byId.get(cur)?.links ?? []) {
          if (nxt === avoid || parent.has(nxt)) continue;
          parent.set(nxt, cur);
          q.push(nxt);
        }
      }
      const res: string[] = [];
      let cur: string | null | undefined = target;
      while (cur) {
        res.unshift(cur);
        cur = parent.get(cur);
      }
      return res;
    };
    const pathA = pathTo(nA.id, nB.id);
    const pathB = pathTo(nB.id, nA.id);
    // Find a neighbor C of nB that is NOT in pathA, NOT in pathB, NOT root-adjacent, and not adjacent to anything in pathA/pathB except nB
    const baseSet = new Set([...pathA, ...pathB]);
    const orphanChild = nB.links.find(lid => {
      const cand = byId.get(lid);
      if (!cand || cand.roots.length > 0 || baseSet.has(lid)) return false;
      return cand.links.every(l => l === nB.id || !baseSet.has(l));
    });
    expect(orphanChild).toBeDefined();

    const save: AdventureSave = {
      ...maxed,
      skillNodes: {
        'Sly Fox': [...new Set([...pathA, ...pathB, orphanChild!])],
      },
    };
    const reconciled = reconcileUnlocks(save);
    const kept = reconciled.skillNodes['Sly Fox'] ?? [];
    expect(kept).toContain(nA.id);
    expect(kept).not.toContain(nB.id);
    // orphanChild was ONLY reachable through pruned nB -> MUST be pruned too!
    expect(kept).not.toContain(orphanChild!);
  });

  // ── BUG-DATA-06: migrateWeaponIds merges colliding legacy weaponTuning safely & refunds lower tier ──
  it('[BUG-DATA-06] migrateWeaponIds keeps max tier and refunds lower tier on colliding merged weaponTuning (and ignores malformed entries)', () => {
    const base = createNewSave();
    // Both 'blast-powder-rare' and 'inferno-charge' resolve to 'blast-powder'
    const save: AdventureSave = {
      ...base,
      coins: 100,
      armory: ['blast-powder-rare', 'inferno-charge'],
      weaponTuning: {
        'inferno-charge': { explosionChance: 3 },
        'blast-powder-rare': { explosionChance: 1 },
        // Malformed non-object tuning entry must not crash
        'blast-powder': null as unknown as Record<string, number>,
      },
    };
    const migrated = migrateWeaponIds(save);
    expect(migrated.weaponTuning['blast-powder']?.explosionChance).toBe(3);
    // Tier 1 was merged away and must be refunded (TUNING_COSTS[0])
    expect(migrated.coins).toBe(100 + TUNING_COSTS[0]);
  });

  // ── BUG-DATA-07: applyLevelResult & relief helpers clamp NaN / out-of-range stars & coins ──
  it('[BUG-DATA-07] applyLevelResult and relief helpers clamp out-of-range/NaN stars & coins without crashing or poisoning save', () => {
    const save = createNewSave();
    const lvl = getLevel('1-2');

    // stars = 4 previously indexed rewards[3] (undefined) and threw TypeError
    const resOver = applyLevelResult(save, lvl, 4, 25);
    expect(resOver.save.stars['1-2']).toBe(3);
    expect(resOver.granted).toHaveLength(3);

    // stars = NaN and runCoins = NaN must not poison stars or coins with NaN
    const resNaN = applyLevelResult(save, lvl, Number.NaN, Number.NaN);
    expect(resNaN.save.stars['1-2']).toBe(0);
    expect(Number.isFinite(resNaN.save.coins)).toBe(true);
    expect(Number.isFinite(resNaN.save.lifetimeCoins)).toBe(true);

    // Fractional stars must floor cleanly
    const resFrac = applyLevelResult(save, lvl, 2.7, -50);
    expect(resFrac.save.stars['1-2']).toBe(2);
    expect(resFrac.save.coins).toBeGreaterThanOrEqual(0);

    // Direct relief helper guards
    expect(applyTailwindStarCap(4, false)).toBe(3);
    expect(applyTailwindStarCap(Number.NaN, true)).toBe(0);
    expect(Number.isFinite(computeHiddenPurseDeposit(Number.NaN, Number.NaN))).toBe(true);
    const settled = settleCauldronWager(1, Number.NaN, Number.NaN, Number.NaN);
    expect(settled.adjustedRunCoins).toBe(0);
    expect(settled.stakeDelta).toBe(0);
  });

  // ── BUG-DATA-08: reconcileUnlocks bursts trapped hiddenPurse, validates selectedFighter & claimedMapKeys ──
  it('[BUG-DATA-08] reconcileUnlocks bursts trapped hiddenPurse when coinsUnlocked, clamps locked selectedFighter, and prunes invalid map keys', () => {
    const save: AdventureSave = {
      ...createNewSave(),
      stars: { '1-3': 1 }, // unlocks coinsUnlocked
      coinsUnlocked: false,
      coins: 10,
      lifetimeCoins: 10,
      hiddenPurse: 35,
      selectedFighter: 'Ember Tiger', // NOT in unlockedFighters!
      unlockedFighters: ['Orange Tabby'],
      claimedMapKeys: {
        'nonexistent-key': 'Sly Fox',
      },
    };
    const reconciled = reconcileUnlocks(save);
    expect(reconciled.coinsUnlocked).toBe(true);
    expect(reconciled.hiddenPurse).toBe(0);
    expect(reconciled.coins).toBe(45);
    expect(reconciled.lifetimeCoins).toBe(45);
    expect(reconciled.unlockedFighters).toEqual(['Orange Tabby']);
    expect(reconciled.selectedFighter).toBe('Orange Tabby');
    expect(reconciled.claimedMapKeys).toEqual({});
  });

  // ── BUG-DATA-09: save.ts hydration sanitizes malformed primitives/NaN/fractional tiers, v>1 merge, quota trim ──
  it('[BUG-DATA-09] hydrateAdventureSave sanitizes corrupted primitives/NaN/fractional tuning, mergeDiscoveredEvolutions validates v>1, writeHistoryList returns trimmed list', () => {
    const corrupted = {
      version: 1,
      coins: '50',
      lifetimeCoins: Number.NaN,
      bountiesUnlocked: 'false',
      selectedFighter: 123,
      stars: { '1-1': 99, '1-2': Number.NaN, '1-3': -2, '1-4': 2.8 },
      plays: { '1-1': -5, '1-2': 3.9 },
      upgrades: { heavy_hitter: 99, bogus_upgrade: 2 },
      legacyWeaponTiers: { 'blast-powder': Number.NaN, 'rainbow-charm': 99 },
      weaponTuning: { 'blast-powder': { explosionChance: 0.5 } },
      bountyStats: { totalSets: Number.NaN, biggestHit: -10, fighterWins: { 'Orange Tabby': Number.NaN } },
      seenCoachMarks: ['passives_Cinder Drake', 42],
    };
    const hydrated = hydrateAdventureSave(corrupted);
    expect(hydrated).not.toBeNull();
    expect(hydrated!.coins).toBe(0);
    expect(hydrated!.lifetimeCoins).toBe(0);
    expect(hydrated!.bountiesUnlocked).toBe(false);
    expect(hydrated!.selectedFighter).toBe('Orange Tabby');
    expect(hydrated!.stars).toEqual({ '1-1': 3, '1-4': 2 });
    expect(hydrated!.plays).toEqual({ '1-2': 3 });
    expect(hydrated!.upgrades).toEqual({ heavy_hitter: 3 });
    expect(hydrated!.legacyWeaponTiers).toEqual({ 'rainbow-charm': 4 });
    // Fractional 0.5 tier floors to 0 and must NOT be stored as 0!
    expect(hydrated!.weaponTuning['blast-powder']).toBeUndefined();
    expect(hydrated!.bountyStats.totalSets).toBe(0);
    expect(hydrated!.bountyStats.biggestHit).toBe(0);
    // Retired newer fighter coach mark normalized!
    expect(hydrated!.seenCoachMarks).toContain('passives_Ember Tiger');
    expect(hydrated!.seenCoachMarks).not.toContain('passives_Cinder Drake');

    // loadAdventureSave detects legacy weaponTuning key & newer retired fighter coach marks and rewrites storage
    storage.set(
      ADVENTURE_SAVE_KEY,
      JSON.stringify({
        ...createNewSave(),
        armory: ['blast-powder'],
        weaponTuning: { 'blast-powder-rare': { explosionChance: 1 } },
        seenCoachMarks: ['passives_Cinder Drake'],
      })
    );
    const loaded = loadAdventureSave();
    expect(loaded.weaponTuning['blast-powder']?.explosionChance).toBe(1);
    expect(loaded.seenCoachMarks).toContain('passives_Ember Tiger');
    const persisted = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
    expect(persisted.weaponTuning['blast-powder-rare']).toBeUndefined();
    expect(persisted.seenCoachMarks).toContain('passives_Ember Tiger');

    // mergeDiscoveredEvolutions on version > 1 normalizes legacy IDs and drops invalid IDs
    storage.set(ADVENTURE_SAVE_KEY, JSON.stringify({ ...createNewSave(), version: 2, discoveredEvolutions: [] }));
    mergeDiscoveredEvolutions(['ice-block:glacial-refill', 'not-a-real-evo', 'toString']);
    const rawV2 = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
    expect(rawV2.version).toBe(2);
    expect(rawV2.discoveredEvolutions).toEqual(['ice-block:glacier-clock']);

    // writeHistoryList (via recordBattle) returns the trimmed list when quota fallback fires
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
      skillNodes: [],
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
    jest.spyOn(storage, 'set').mockImplementation((k, v) => {
      calls++;
      if (calls === 1) throw new Error('QuotaExceededError');
      return origSet(k, v);
    });
    const returned = recordBattle(hist, mkRec(99));
    jest.restoreAllMocks();
    // First write threw, second write trimmed to keep=10 replays and MUST return that trimmed list!
    expect(returned.filter(r => r.replay !== undefined)).toHaveLength(10);
  });

  // ── BUG-DATA-10: saveShare rejects corrupted non-null spireRun instead of silently wiping it ──
  it('[BUG-DATA-10] decodeFullSaveBackup fails when a non-null spireRun payload is corrupted', () => {
    const validPayload = {
      v: 1,
      adventure: createNewSave(),
      spireMeta: createInitialSpireMeta(),
      spireRun: { corrupted: true },
    };
    const b64 = encodeBase64Url(JSON.stringify(validPayload));
    const code = `${SAVE_BACKUP_PREFIX}:${computeBackupChecksum(b64)}:${b64}`;
    const res = decodeFullSaveBackup(code);
    expect(res.ok).toBe(false);

    // Explicitly null spireRun remains valid
    const nullRunCode = encodeFullSaveBackup(createNewSave(), createInitialSpireMeta(), null);
    const okRes = decodeFullSaveBackup(nullRunCode);
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.spireRun).toBeNull();
  });

  // ── BUG-DATA-11: loadoutPresets legacy resolution, reorderCharmSlots NaN guard, slot bounds ──
  it('[BUG-DATA-11] loadoutPresets resolves legacy weapon/evo IDs, guards reorderCharmSlots against NaN, and bounds preset slots', () => {
    const save: AdventureSave = {
      ...createMaxedSave(),
      charms: ['blast-powder', 'ice-block'],
      unlockedWeaponEvolutions: ['ice-block:glacier-clock'],
      equippedEvolutions: {},
    };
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

    // NaN or fractional indices must be no-ops in reorderCharmSlots
    expect(reorderCharmSlots(save, Number.NaN, 1)).toBe(save);
    expect(reorderCharmSlots(save, 0, Number.NaN)).toBe(save);
    expect(reorderCharmSlots(save, 0.5, 1)).toBe(save);

    // Out-of-bounds slot must not mutate or expand presets array beyond 3 slots
    const afterBadSave = saveLoadoutPreset(99 as 0, save, 'Overflow');
    expect(afterBadSave).toHaveLength(3);
    expect(loadLoadoutPresets()).toHaveLength(3);
    const afterBadClear = clearLoadoutPreset(-1 as 0);
    expect(afterBadClear).toHaveLength(3);
  });

  // ── BUG-DATA-12: history sanitization, summarize NaN immunity, Understudy replay neighbor, formatDuration/When ──
  it('[BUG-DATA-12] history validates finite fields/outcome/weapons, prevents NaN summarize, fixes Understudy replay neighbor & formatters', () => {
    // Missing biggestHit & NaN fields must sanitize cleanly so summarize never produces NaN
    const partial = {
      at: Date.now(),
      levelId: '1-1',
      levelName: 'Meadow',
      fighter: 'Orange Tabby',
      outcome: 'won',
      damage: 120,
      dpm: 240,
      durationMs: 30000,
      weapons: ['blast-powder', 999, null],
      // biggestHit intentionally omitted!
    };
    const sanitized = sanitizeBattleRecord(partial);
    expect(sanitized).not.toBeNull();
    expect(sanitized!.biggestHit).toBe(0);
    expect(sanitized!.weapons).toEqual(['blast-powder']);
    const summary = summarize([sanitized!]);
    expect(Number.isFinite(summary.biggestHit)).toBe(true);
    expect(summary.biggestHit).toBe(0);

    // Invalid outcome or NaN core numbers must be rejected
    expect(sanitizeBattleRecord({ ...partial, outcome: 'bogus' })).toBeNull();
    expect(sanitizeBattleRecord({ ...partial, damage: Number.NaN })).toBeNull();

    // Understudy replay neighbor must look at last resolved weapon, not dropped raw ids[i - 1]
    const replayWeapons = buildReplayWeapons(['blast-powder', 'removed-weapon-id', 'understudy']);
    expect(replayWeapons.map(w => w.id)).toEqual(['blast-powder', 'understudy']);
    expect(replayWeapons[1].description).toContain('Copying Blast Powder');

    // Negative / NaN formatDuration & formatWhen
    expect(formatDuration(-5000)).toBe('0:00');
    expect(formatDuration(Number.NaN)).toBe('0:00');
    expect(formatWhen(Number.NaN, Date.now())).toBe('—');
  });

  // ── BUG-DATA-13: Prototype-key safety & charmWeapons Understudy left neighbor ──
  it('[BUG-DATA-13] prototype keys do not poison legacy/guide/mutator lookups and charmWeapons resolves Understudy left neighbor past invalid IDs', () => {
    expect(resolveLegacyWeapon('toString')).toEqual({ id: 'toString', tier: 0 });
    expect(resolveLegacyWeapon('constructor')).toEqual({ id: 'constructor', tier: 0 });
    expect(hasWeaponGuide('toString')).toBe(false);
    expect(weaponGuide('constructor')).toEqual({ kind: 'always', tip: '' });
    expect(getSummitDailyMutator('toString' as 'catalyst_surge')).toEqual(SUMMIT_DAILY_MUTATORS[0]);
    expect(expandFilterGroups(['toString' as 'burn', 'constructor' as 'burn'])).toEqual([]);
    expect(matchWeaponToSynergyFilter('blast-powder', ['constructor' as 'burn'], []).matches).toBe(false);

    // Prototype key in save arrays must not crash hydration
    const hydrated = hydrateAdventureSave({
      ...createNewSave(),
      armory: ['toString', 'blast-powder'],
      completedBounties: ['constructor'],
      unlockedWeaponEvolutions: ['valueOf'],
    });
    expect(hydrated).not.toBeNull();
    expect(hydrated!.armory).toEqual(['blast-powder']);
    expect(hydrated!.completedBounties).toEqual([]);
    expect(hydrated!.unlockedWeaponEvolutions).toEqual([]);

    // charmWeapons skips unknown ID and Understudy copies actual left neighbor
    const weapons = charmWeapons(['blast-powder', 'nonexistent-id', 'understudy']);
    expect(weapons.map(w => w.id)).toEqual(['blast-powder', 'understudy']);
    expect(weapons[1].description).toContain('Copying Blast Powder');
  });

  // ── BUG-DATA-14: dailySeed NaN/Invalid Date safety, ?daily valueless flag, catalyst_surge copy ──
  it('[BUG-DATA-14] dailySeed guards Invalid Date & NaN inputs, parses valueless ?daily flag, and updates catalyst_surge copy', () => {
    expect(getTodayUtcDate(new Date(Number.NaN))).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    const fp = evaluateFreePlayDaily({
      sets: Number.NaN,
      mistakes: Number.NaN,
      elapsedSec: Number.NaN,
      bestStreak: Number.NaN,
    });
    expect(Number.isFinite(fp.patternPower)).toBe(true);
    expect(Number.isFinite(fp.percentile)).toBe(true);
    expect(Number.isFinite(fp.setsPerMin)).toBe(true);

    const sr = computeSummitRating({
      floorsCleared: Number.NaN,
      victory: false,
      peakDpm: Number.NaN,
      parries: Number.NaN,
      perfectParries: Number.NaN,
      evolutionsForged: Number.NaN,
      ascension: Number.NaN,
      act: Number.NaN,
    });
    expect(Number.isFinite(sr.rating)).toBe(true);
    expect(Number.isFinite(sr.percentile)).toBe(true);

    const advCard = formatAdventureShareCard({
      levelId: '1-1',
      levelName: 'Meadow',
      stars: Number.NaN,
      biggestHit: Number.NaN,
      dpm: Number.NaN,
      seed: 42,
    });
    expect(advCard).toContain('☆☆☆');
    expect(advCard).not.toContain('NaN');

    const summitCard = formatSummitShareCard({
      seed: 42,
      fighter: 'Orange Tabby',
      ascension: 0,
      act: Number.NaN,
      floor: Number.NaN,
      floorsCleared: Number.NaN,
      victory: false,
      peakDpm: Number.NaN,
      biggestHit: Number.NaN,
      parries: 0,
      perfectParries: 0,
      evolutionsForged: 0,
    });
    expect(summitCard).not.toContain('NaN');

    // Valueless ?daily flag sets daily: true, while ?daily=0 and ?daily=false remain unset
    expect(parseShareUrlParams('?mode=freeplay&daily').daily).toBe(true);
    expect(parseShareUrlParams('?mode=freeplay&daily=0').daily).toBeUndefined();
    expect(parseShareUrlParams('?mode=freeplay&daily=false').daily).toBeUndefined();
    expect(parseShareUrlParams('?mode=freeplay&daily=').daily).toBeUndefined();

    // Prototype-key fighter query param (e.g. ?fighter=__proto__/constructor/toString) must not throw
    expect(parseShareUrlParams('?mode=adventure&fighter=__proto__').fighter).toBeUndefined();
    expect(parseShareUrlParams('?mode=adventure&fighter=constructor').fighter).toBeUndefined();
    expect(parseShareUrlParams('?mode=adventure&fighter=toString').fighter).toBeUndefined();

    // catalyst_surge copy matches Evolution Lab tier bonus instead of obsolete +6s duration
    const surge = getSummitDailyMutator('catalyst_surge');
    expect(surge.description).toMatch(/Evolution Lab/i);
    expect(surge.description).not.toMatch(/\+6s duration/i);
  });

  // ── BUG-DATA-15: lessons.ts permanent/1-shot adaptive evolution copy & legacy seen key ──
  it('[BUG-DATA-15] buildAdaptiveEvolutionMechanic reflects permanent/1-shot evolutions (no +18 / timed secs) and lessonsDueBefore honors legacy weapon_evolutions key', () => {
    const save = {
      ...createSaveBefore('2-2'),
      charms: ['blast-powder'],
      unlockedWeaponEvolutions: ['blast-powder:cluster-charge'],
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' },
    };
    const mech = buildAdaptiveEvolutionMechanic(save);
    const fullText = [mech.tagline, ...mech.body, JSON.stringify(mech.demo)].join(' ');
    expect(fullText).not.toMatch(/\+18 base damage/);
    expect(fullText).not.toMatch(/\(\d+s\)|for \d+s/);
    expect(fullText).toContain('Marked Column');

    // Save that already saw pre-rename 'weapon_evolutions' must NOT re-trigger 2-2's evolution lesson
    const migratedSave: AdventureSave = {
      ...save,
      seenMechanics: [...save.seenMechanics, 'weapon_evolutions'],
    };
    const due = lessonsDueBefore(getLevel('2-2'), migratedSave);
    expect(due.some(p => p.mechanic.id === 'evolutions')).toBe(false);
  });

  // ── BUG-DATA-16: Stale timed-evolution & starter-evolution copy in mechanics.ts & coach.ts ──
  it('[BUG-DATA-16] mechanics.ts and coach.ts reflect permanent evolutions, Marked Column starter, and Evolution Lab re-trigger steps', () => {
    const evoBlob = JSON.stringify(MECHANICS.evolutions);
    expect(evoBlob).not.toMatch(/timed Evolutions|\+18 base|15–28s|\+0\.2×|Cluster Charge/);
    expect(evoBlob).toContain('Marked Column');

    const workshopBlob = JSON.stringify(MECHANICS.workshop);
    expect(workshopBlob).not.toMatch(/extend Evolution timers|\+Evo Time/);

    const surgeBlob = JSON.stringify(MECHANICS.surge_stack);
    expect(surgeBlob).not.toMatch(/\+8 base & \+0\.2×/);

    const maxed = { ...createMaxedSave(), charms: [] };
    const lvl22 = getLevel('2-2');
    const run22 = { ...createRun(lvl22, maxed, { seed: 22 }), weaponEvolutions: [], mistakes: 0 };
    const tip = diagnoseResultTip(lvl22, run22, 0, maxed);
    expect(tip?.text).not.toMatch(/timed Evolution/i);
  });

  // ── BUG-DATA-17: 9 Fighter tutorials in mechanics.ts match live PASSIVE_TUNING ──
  it('[BUG-DATA-17] fighter tutorials in mechanics.ts match live PASSIVE_TUNING numbers and avoid diffCount jargon', () => {
    // Sly Fox: 6s, +3 up to +9, every 3 steps
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain(`${PASSIVE_TUNING.combo['combo.windowMs'] / 1000} seconds`);
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain(`+${PASSIVE_TUNING.combo['combo.perStep']}`);
    expect(MECHANICS.fighter_fire.body.join(' ')).toContain('every 3 Combo steps');
    // Corgi: zoomies.empower is 0 -> must not claim "+1 Card Power across the board"
    expect(PASSIVE_TUNING.zoomies['zoomies.empower']).toBe(0);
    expect(MECHANICS.fighter_growth.body.join(' ')).not.toContain('+1 Card Power across the board');
    // Cairn Turtle: +10 base, +30 T3
    expect(MECHANICS.fighter_cairn.body.join(' ')).toContain('+10 bounty');
    expect(MECHANICS.fighter_cairn.body.join(' ')).toContain('+30 bounty');
    // Ember Tiger: 8.5s, +3, ×1.08
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('8.5s');
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('+3 (+14 White-Hot)');
    expect(MECHANICS.fighter_drake.body.join(' ')).toContain('×1.08');
    // Plump Pig: +3/×1.12 -> +6/×1.22 -> +12/×1.40, zero diffCount jargon
    const prismBlob = JSON.stringify(MECHANICS.fighter_prism);
    expect(prismBlob).not.toContain('diffCount');
    expect(prismBlob).toContain('+3/×1.12');
    expect(prismBlob).toContain('+12/×1.40');
    // Bandit Raccoon: every 4, +6 & ×1.15, ×0.80
    expect(MECHANICS.fighter_raccoon.body.join(' ')).toContain('every 4 honest matches');
    expect(MECHANICS.fighter_raccoon.body.join(' ')).toContain('+6 & ×1.15');
    expect(MECHANICS.fighter_raccoon.body.join(' ')).toContain('×0.80');
    // Crafty Platypus (Shell Game): 2.5s preview, ×1.30 blind start, +30% consecutive chain
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('2.5s');
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('×1.30');
    expect(MECHANICS.fighter_octopus.body.join(' ')).toContain('+30%');
    // Monkey (Third-Card Crown): 0.5× early cards, 3× 3rd card
    expect(MECHANICS.fighter_monkey.body.join(' ')).toContain('0.5×');
    expect(MECHANICS.fighter_monkey.body.join(' ')).toContain('3×');
    // Chill Capybara: +7 & ×1.35, +14 & ×1.70, calm ×0.80
    expect(MECHANICS.fighter_storm.body.join(' ')).toContain('+7 & ×1.35');
    expect(MECHANICS.fighter_storm.body.join(' ')).toContain('+14 & ×1.70');
    expect(MECHANICS.fighter_storm.body.join(' ')).toContain('×0.80');
    // March Hare: +2 & +5%, up to +10 & ×1.25
    expect(MECHANICS.fighter_hare.body.join(' ')).toContain('+2 & +5%');
    expect(MECHANICS.fighter_hare.coachMark?.text).toContain('+10 & ×1.25');
  });

  // ── BUG-DATA-18: frog-cap-1 text matches engine/passives.ts (+8 & ×1.25) ──
  it('[BUG-DATA-18] frog-cap-1 (Grand Symphony) copy matches engine (+8 & ×1.25)', () => {
    const node = getSkillNode('frog-cap-1');
    expect(node).toBeDefined();
    expect(node!.text).toContain('+8 & ×1.25');
    expect(node!.text).not.toContain('+12 & ×1.35');
  });

  // ── BUG-DATA-19: weaponGuide cursed-idol reflects TRICK_RULES.curseMultiplier (×1.35) ──
  it('[BUG-DATA-19] weaponGuide cursed-idol describes lifted Mark chip as ×1.35', () => {
    const guide = weaponGuide('cursed-idol');
    expect(guide.look?.text).toContain('×1.35');
    expect(guide.look?.text).not.toContain('×2');
  });

  // ── BUG-DATA-20: parryCounterMeta exact_same does not falsely say "only 1 trait differs" ──
  it('[BUG-DATA-20] parryCounterMeta exact_same is accurate on 4-trait / Shading Surge boards', () => {
    const meta = parryCounterMeta({ kind: 'exact_same', count: 2 });
    expect(meta.explain).not.toContain('only 1 trait differs');
    expect(meta.explain).toContain('exactly 2 active traits are the same');
  });

  // ── BUG-DATA-21: weaponLevels handles NaN/negative legacyWeaponTiers & tuning tiers safely ──
  it('[BUG-DATA-21] weaponLevel, tuningCost, and tuningSpent guard NaN and negative tiers', () => {
    const save: AdventureSave = {
      ...createNewSave(),
      armory: ['blast-powder'],
      legacyWeaponTiers: { 'blast-powder': Number.NaN },
      weaponTuning: { 'blast-powder': { explosionChance: -2 } },
    };
    expect(weaponLevel(save, 'blast-powder')).toBe(1);
    expect(tuningCost(save, 'blast-powder', 'explosionChance')).toBe(TUNING_COSTS[0]);
    expect(tuningSpent(save, 'blast-powder')).toBe(0);

    const nanTuningSave: AdventureSave = {
      ...save,
      weaponTuning: { 'blast-powder': { explosionChance: Number.NaN } },
    };
    expect(tuningSpent(nanTuningSave, 'blast-powder')).toBe(0);
    expect(tuningCost(nanTuningSave, 'blast-powder', 'explosionChance')).toBe(TUNING_COSTS[0]);
  });
});
