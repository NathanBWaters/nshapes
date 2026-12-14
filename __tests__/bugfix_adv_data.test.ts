import type { Card } from '@/types';
import { storage } from '@/utils/storage';
import { getLevel } from '@/adventure/data/levels';
import { MECHANICS } from '@/adventure/data/mechanics';
import { PASSIVE_TUNING } from '@/adventure/data/passives';
import { parryCounterMeta, resolveParrySpec } from '@/adventure/data/parry';
import { applyTailwindStarCap, computeHiddenPurseDeposit, settleCauldronWager } from '@/adventure/data/relief';
import { charmWeapons, resolveLegacyWeapon } from '@/adventure/data/armory';
import { hasWeaponGuide, weaponGuide } from '@/adventure/data/weaponGuide';
import { expandFilterGroups, matchWeaponToSynergyFilter } from '@/adventure/data/synergy';
import { TUNING_COSTS } from '@/adventure/data/weaponStats';
import { createRun } from '@/adventure/engine/run';
import { isInPerfectWindow, pickPerfectWindowRange } from '@/adventure/engine/parry';
import { computeLiveGuidance, diagnoseResultTip, parryOnboardingCallout, predictThirdCard } from '@/adventure/coach';
import { buildAdaptiveEvolutionMechanic, lessonsDueBefore } from '@/adventure/lessons';
import { applyLevelResult, COACH_KEYS, createMaxedSave, createNewSave, createSaveBefore, migrateWeaponIds, reconcileUnlocks } from '@/adventure/progress';
import { ADVENTURE_SAVE_KEY, hydrateAdventureSave, loadAdventureSave, mergeDiscoveredEvolutions, recordBattle } from '@/adventure/save';
import { computeBackupChecksum, decodeFullSaveBackup, encodeFullSaveBackup, SAVE_BACKUP_PREFIX } from '@/adventure/saveShare';
import { encodeBase64Url } from '@/utils/codec';
import { createInitialSpireMeta } from '@/spire/save';
import { applyLoadoutPreset, clearLoadoutPreset, loadLoadoutPresets, reorderCharmSlots, saveLoadoutPreset } from '@/adventure/loadoutPresets';
import { buildReplayWeapons, formatDuration, formatWhen, sanitizeBattleRecord, summarize, type BattleRecord } from '@/adventure/history';
import { computeSummitRating, formatAdventureShareCard, formatSummitShareCard, getSummitDailyMutator, getTodayUtcDate, parseShareUrlParams, SUMMIT_DAILY_MUTATORS } from '@/adventure/dailySeed';
import { tuningCost, tuningSpent, weaponLevel } from '@/adventure/weaponLevels';
import type { AdventureSave, ParryState } from '@/adventure/types';

const card = (id: string, shape: Card['shape'], color: Card['color'], number: Card['number'], extra?: Partial<Card>): Card =>
  ({ id, shape, color, number, shading: 'solid', selected: false, ...extra });

describe('Adventure Data & Persistence bugfix regressions', () => {
  beforeEach(() => { storage.clearAll(); });

  it('[BUG-DATA-01] parryOnboardingCallout fires inside the real mid-bar Perfect Parry zone, not after it closes', () => {
    const spec16 = resolveParrySpec(getLevel('1-6'))!;
    const { startPct, endPct } = pickPerfectWindowRange(spec16.windupMs, spec16.perfectWindowMs, 12345, 0);
    const midMsLeft = Math.round(spec16.windupMs * (1 - (startPct + endPct) / 2));
    expect(midMsLeft).toBeGreaterThan(spec16.perfectWindowMs);

    const midState: ParryState = { spec: spec16, phase: 'windup', msLeft: midMsLeft, durationMs: spec16.windupMs, perfectStartPct: startPct, perfectEndPct: endPct, warned: true, stallsUsed: 0, parries: 0, perfectParries: 0 };
    const flags = { seenWindup: true, seenPerfect: false, seenCounter: false };
    expect(isInPerfectWindow(midState)).toBe(true);
    expect(parryOnboardingCallout(midState, flags)?.key).toBe(COACH_KEYS.parryFirstPerfect);

    const lateState: ParryState = { ...midState, msLeft: Math.min(spec16.perfectWindowMs - 500, Math.round(spec16.windupMs * (1 - Math.min(0.98, endPct + 0.05)))) };
    expect(isInPerfectWindow(lateState)).toBe(false);
    expect(parryOnboardingCallout(lateState, flags)).toBeNull();
  });

  it('[BUG-DATA-02] computeLiveGuidance on 1-3 teaches All-Different instead of misdirecting to Rainbow Matches', () => {
    const lvl13 = getLevel('1-3');
    const guide = computeLiveGuidance(createRun(lvl13, createSaveBefore('1-3'), { seed: 13 }), { seenIntro: false });
    expect(guide).not.toBeNull();
    expect(guide!.kind).toBe('opening');
    expect(guide!.message).toContain('All Unique');
    expect(guide!.message).toBe(MECHANICS[lvl13.introduces].coach);
  });

  it('[BUG-DATA-03] predictThirdCard recognizes Wildcards both in selected pair and on board', () => {
    const c1 = card('c1', 'oval', 'red', 1), wild = card('w1', 'diamond', 'green', 2, { isWild: true }), other = card('c3', 'oval', 'red', 1);
    const pred1 = predictThirdCard([c1, wild], ['shape', 'color'], [c1, wild, other]);
    expect(pred1).not.toBeNull();
    expect([pred1!.existsOnBoard, pred1!.cardId, pred1!.identicalPair]).toEqual([true, 'c3', false]);
    expect(pred1!.neededSummary).toMatch(/any card/i);

    const c2 = card('c2', 'diamond', 'green', 2), boardWild = card('bw', 'oval', 'red', 1, { isWild: true });
    const pred2 = predictThirdCard([c1, c2], ['shape', 'color'], [c1, c2, boardWild]);
    expect(pred2).not.toBeNull();
    expect([pred2!.existsOnBoard, pred2!.cardId]).toEqual([true, 'bw']);
  });

  it('[BUG-DATA-06] migrateWeaponIds keeps max tier and refunds lower tier on colliding merged weaponTuning (and ignores malformed entries)', () => {
    const save: AdventureSave = {
      ...createNewSave(), coins: 100, armory: ['blast-powder-rare', 'inferno-charge'],
      weaponTuning: { 'inferno-charge': { explosionChance: 3 }, 'blast-powder-rare': { explosionChance: 1 }, 'blast-powder': null as unknown as Record<string, number> },
    };
    const migrated = migrateWeaponIds(save);
    expect([migrated.weaponTuning['blast-powder']?.explosionChance, migrated.coins]).toEqual([3, 100 + TUNING_COSTS[0]]);
  });

  it('[BUG-DATA-07] applyLevelResult and relief helpers clamp out-of-range/NaN stars & coins without crashing or poisoning save', () => {
    const save = createNewSave(), lvl = getLevel('1-2');
    const resOver = applyLevelResult(save, lvl, 4, 25);
    expect(resOver.save.stars['1-2']).toBe(2);
    expect(resOver.granted.length).toBeGreaterThanOrEqual(1);

    const resNaN = applyLevelResult(save, lvl, Number.NaN, Number.NaN);
    expect(resNaN.save.stars['1-2'] ?? 0).toBe(0);
    expect([Number.isFinite(resNaN.save.coins), Number.isFinite(resNaN.save.lifetimeCoins)]).toEqual([true, true]);

    const resFrac = applyLevelResult(save, lvl, 2.7, -50);
    expect(resFrac.save.stars['1-2']).toBe(2);
    expect(resFrac.save.coins).toBeGreaterThanOrEqual(0);

    expect([applyTailwindStarCap(4, false), applyTailwindStarCap(Number.NaN, true)]).toEqual([4, 0]);
    expect(Number.isFinite(computeHiddenPurseDeposit(Number.NaN, Number.NaN))).toBe(true);
    const settled = settleCauldronWager(1, Number.NaN, Number.NaN, Number.NaN);
    expect([settled.adjustedRunCoins, settled.stakeDelta]).toEqual([0, 0]);
  });

  it('[BUG-DATA-08] reconcileUnlocks bursts trapped hiddenPurse when coinsUnlocked, clamps locked selectedFighter, and prunes invalid map keys', () => {
    const reconciled = reconcileUnlocks({
      ...createNewSave(), stars: { '1-3': 1 }, coinsUnlocked: false, coins: 10, lifetimeCoins: 10, hiddenPurse: 35,
      selectedFighter: 'Ember Tiger', unlockedFighters: ['Orange Tabby'], claimedMapKeys: { 'nonexistent-key': 'Sly Fox' },
    });
    expect([reconciled.coinsUnlocked, reconciled.hiddenPurse, reconciled.coins, reconciled.lifetimeCoins, reconciled.selectedFighter]).toEqual([true, 0, 45, 45, 'Orange Tabby']);
    expect(reconciled.unlockedFighters).toEqual(['Orange Tabby']);
    expect(reconciled.claimedMapKeys).toEqual({});
  });

  it('[BUG-DATA-09] hydrateAdventureSave sanitizes corrupted primitives/NaN/fractional tuning, mergeDiscoveredEvolutions validates v>1, writeHistoryList returns trimmed list', () => {
    const hydrated = hydrateAdventureSave({
      version: 1, coins: '50', lifetimeCoins: Number.NaN, bountiesUnlocked: 'false', selectedFighter: 123,
      stars: { '1-1': 99, '1-2': Number.NaN, '1-3': -2, '1-4': 2.8 }, plays: { '1-1': -5, '1-2': 3.9 },
      upgrades: { heavy_hitter: 99, bogus_upgrade: 2 }, legacyWeaponTiers: { 'blast-powder': Number.NaN, 'rainbow-charm': 99 },
      weaponTuning: { 'blast-powder': { explosionChance: 0.5 } },
      bountyStats: { totalSets: Number.NaN, biggestHit: -10, fighterWins: { 'Orange Tabby': Number.NaN } },
      seenCoachMarks: ['passives_Cinder Drake', 42],
    });
    expect(hydrated).not.toBeNull();
    expect([hydrated!.coins, hydrated!.lifetimeCoins, hydrated!.bountiesUnlocked, hydrated!.selectedFighter, hydrated!.bountyStats.totalSets, hydrated!.bountyStats.biggestHit]).toEqual([0, 0, false, 'Orange Tabby', 0, 0]);
    expect(hydrated!.stars).toEqual({ '1-1': 1, '1-4': 2 });
    expect(hydrated!.plays).toEqual({ '1-2': 3 });
    expect(hydrated!.upgrades).toEqual({ heavy_hitter: 3 });
    expect(hydrated!.legacyWeaponTiers).toEqual({ 'rainbow-charm': 4 });
    expect(hydrated!.weaponTuning['blast-powder']).toBeUndefined();
    expect(hydrated!.seenCoachMarks).toContain('passives_Ember Tiger');
    expect(hydrated!.seenCoachMarks).not.toContain('passives_Cinder Drake');

    storage.set(ADVENTURE_SAVE_KEY, JSON.stringify({ ...createNewSave(), armory: ['blast-powder'], weaponTuning: { 'blast-powder-rare': { explosionChance: 1 } }, seenCoachMarks: ['passives_Cinder Drake'] }));
    const loaded = loadAdventureSave();
    expect(loaded.weaponTuning['blast-powder']?.explosionChance).toBe(1);
    expect(loaded.seenCoachMarks).toContain('passives_Ember Tiger');
    const persisted = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
    expect(persisted.weaponTuning['blast-powder-rare']).toBeUndefined();
    expect(persisted.seenCoachMarks).toContain('passives_Ember Tiger');

    storage.set(ADVENTURE_SAVE_KEY, JSON.stringify({ ...createNewSave(), version: 2, discoveredEvolutions: [] }));
    mergeDiscoveredEvolutions(['ice-block:glacial-refill', 'not-a-real-evo', 'toString']);
    const rawV2 = JSON.parse(storage.getString(ADVENTURE_SAVE_KEY)!);
    expect([rawV2.version, rawV2.discoveredEvolutions]).toEqual([2, ['ice-block:glacier-clock']]);

    const fakeReplay = { levelId: '1-1', foeName: 'Foe', fighter: 'Orange Tabby' as const, status: 'won' as const, endReason: 'defeated' as const, maxHearts: 3, totalDamage: 50, elapsedMs: 10000, matches: 5, mistakes: 0, weapons: [], weaponBuilds: {}, log: [] };
    const mkRec = (i: number): BattleRecord => ({ at: 1000 + i, levelId: '1-1', levelName: 'Meadow', foe: 'Foe', fighter: 'Orange Tabby', outcome: 'won', stars: 3, damage: 50, dpm: 300, biggestHit: 15, sets: 5, mistakes: 0, durationMs: 10000, coins: 5, evolutions: 0, weapons: [], replay: fakeReplay });
    const origSet = storage.set.bind(storage);
    let calls = 0;
    jest.spyOn(storage, 'set').mockImplementation((k, v) => { if (++calls === 1) throw new Error('QuotaExceededError'); return origSet(k, v); });
    const returned = recordBattle(Array.from({ length: 12 }, (_, i) => mkRec(i)), mkRec(99));
    jest.restoreAllMocks();
    expect(returned.filter(r => r.replay !== undefined)).toHaveLength(10);
  });

  it('[BUG-DATA-10] decodeFullSaveBackup fails when a non-null spireRun payload is corrupted', () => {
    const b64 = encodeBase64Url(JSON.stringify({ v: 1, adventure: createNewSave(), spireMeta: createInitialSpireMeta(), spireRun: { corrupted: true } }));
    expect(decodeFullSaveBackup(`${SAVE_BACKUP_PREFIX}:${computeBackupChecksum(b64)}:${b64}`).ok).toBe(false);

    const okRes = decodeFullSaveBackup(encodeFullSaveBackup(createNewSave(), createInitialSpireMeta(), null));
    expect(okRes.ok).toBe(true);
    if (okRes.ok) expect(okRes.spireRun).toBeNull();
  });

  it('[BUG-DATA-11] loadoutPresets resolves legacy weapon/evo IDs, guards reorderCharmSlots against NaN, and bounds preset slots', () => {
    const save: AdventureSave = { ...createMaxedSave(), charms: ['blast-powder', 'ice-block'], unlockedWeaponEvolutions: ['ice-block:glacier-clock'], equippedEvolutions: {} };
    const applied = applyLoadoutPreset(save, { slot: 0, name: 'Legacy', fighter: 'Orange Tabby', charms: ['blast-powder-rare', 'ice-block'], equippedEvolutions: { 'ice-block': 'ice-block:glacial-refill' }, savedAt: 1 });
    expect(applied.charms).toEqual(['blast-powder', 'ice-block']);
    expect(applied.equippedEvolutions['ice-block']).toBe('ice-block:glacier-clock');

    expect(reorderCharmSlots(save, Number.NaN, 1)).toBe(save);
    expect(reorderCharmSlots(save, 0, Number.NaN)).toBe(save);
    expect(reorderCharmSlots(save, 0.5, 1)).toBe(save);

    expect(saveLoadoutPreset(99 as 0, save, 'Overflow')).toHaveLength(3);
    expect(loadLoadoutPresets()).toHaveLength(3);
    expect(clearLoadoutPreset(-1 as 0)).toHaveLength(3);
  });

  it('[BUG-DATA-12] history validates finite fields/outcome/weapons, prevents NaN summarize, fixes Understudy replay neighbor & formatters', () => {
    const partial = { at: Date.now(), levelId: '1-1', levelName: 'Meadow', fighter: 'Orange Tabby', outcome: 'won', damage: 120, dpm: 240, durationMs: 30000, weapons: ['blast-powder', 999, null] };
    const sanitized = sanitizeBattleRecord(partial);
    expect(sanitized).not.toBeNull();
    expect([sanitized!.biggestHit, sanitized!.weapons]).toEqual([0, ['blast-powder']]);
    const summary = summarize([sanitized!]);
    expect([Number.isFinite(summary.biggestHit), summary.biggestHit]).toEqual([true, 0]);
    expect(sanitizeBattleRecord({ ...partial, outcome: 'bogus' })).toBeNull();
    expect(sanitizeBattleRecord({ ...partial, damage: Number.NaN })).toBeNull();

    const replayWeapons = buildReplayWeapons(['blast-powder', 'removed-weapon-id', 'understudy']);
    expect(replayWeapons.map(w => w.id)).toEqual(['blast-powder', 'understudy']);
    expect(replayWeapons[1].description).toContain('Copying Blast Powder');
    expect([formatDuration(-5000), formatDuration(Number.NaN), formatWhen(Number.NaN, Date.now())]).toEqual(['0:00', '0:00', '—']);
  });

  it('[BUG-DATA-13] prototype keys do not poison legacy/guide/mutator lookups and charmWeapons resolves Understudy left neighbor past invalid IDs', () => {
    expect(resolveLegacyWeapon('toString')).toEqual({ id: 'toString', tier: 0 });
    expect(resolveLegacyWeapon('constructor')).toEqual({ id: 'constructor', tier: 0 });
    expect(hasWeaponGuide('toString')).toBe(false);
    expect(weaponGuide('constructor')).toEqual({ kind: 'always', tip: '' });
    expect(getSummitDailyMutator('toString' as 'catalyst_surge')).toEqual(SUMMIT_DAILY_MUTATORS[0]);
    expect(expandFilterGroups(['toString' as 'burn', 'constructor' as 'burn'])).toEqual([]);
    expect(matchWeaponToSynergyFilter('blast-powder', ['constructor' as 'burn'], []).matches).toBe(false);

    const hydrated = hydrateAdventureSave({ ...createNewSave(), armory: ['toString', 'blast-powder'], completedBounties: ['constructor'], unlockedWeaponEvolutions: ['valueOf'] });
    expect(hydrated).not.toBeNull();
    expect([hydrated!.armory, hydrated!.completedBounties, hydrated!.unlockedWeaponEvolutions]).toEqual([['blast-powder'], [], []]);

    const weapons = charmWeapons(['blast-powder', 'nonexistent-id', 'understudy']);
    expect(weapons.map(w => w.id)).toEqual(['blast-powder', 'understudy']);
    expect(weapons[1].description).toContain('Copying Blast Powder');
  });

  it('[BUG-DATA-14] dailySeed guards Invalid Date & NaN inputs, parses valueless ?daily flag, and updates catalyst_surge copy', () => {
    expect(getTodayUtcDate(new Date(Number.NaN))).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const sr = computeSummitRating({ floorsCleared: Number.NaN, victory: false, peakDpm: Number.NaN, parries: Number.NaN, perfectParries: Number.NaN, evolutionsForged: Number.NaN, ascension: Number.NaN, act: Number.NaN });
    expect([Number.isFinite(sr.rating), Number.isFinite(sr.percentile)]).toEqual([true, true]);

    const advCard = formatAdventureShareCard({ levelId: '1-1', levelName: 'Meadow', stars: Number.NaN, biggestHit: Number.NaN, dpm: Number.NaN, seed: 42 });
    expect(advCard).toContain('☆☆☆');
    expect(advCard).not.toContain('NaN');

    const summitCard = formatSummitShareCard({ seed: 42, fighter: 'Orange Tabby', ascension: 0, act: Number.NaN, floor: Number.NaN, floorsCleared: Number.NaN, victory: false, peakDpm: Number.NaN, biggestHit: Number.NaN, parries: 0, perfectParries: 0, evolutionsForged: 0 });
    expect(summitCard).not.toContain('NaN');

    expect(parseShareUrlParams('?mode=summit&daily').daily).toBe(true);
    for (const q of ['?mode=summit&daily=0', '?mode=summit&daily=false', '?mode=summit&daily=']) expect(parseShareUrlParams(q).daily).toBeUndefined();
    for (const f of ['__proto__', 'constructor', 'toString']) expect(parseShareUrlParams(`?mode=adventure&fighter=${f}`).fighter).toBeUndefined();

    const surge = getSummitDailyMutator('catalyst_surge');
    expect(surge.description).toMatch(/Evolution Lab/i);
    expect(surge.description).not.toMatch(/\+6s duration/i);
  });

  it('[BUG-DATA-15] buildAdaptiveEvolutionMechanic reflects permanent/1-shot evolutions (no +18 / timed secs) and lessonsDueBefore honors legacy weapon_evolutions key', () => {
    const save = { ...createSaveBefore('2-2'), charms: ['blast-powder'], unlockedWeaponEvolutions: ['blast-powder:cluster-charge'], equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge' } };
    const mech = buildAdaptiveEvolutionMechanic(save);
    const fullText = [mech.tagline, ...mech.body, JSON.stringify(mech.demo)].join(' ');
    expect(fullText).not.toMatch(/\+18 base damage/);
    expect(fullText).not.toMatch(/\(\d+s\)|for \d+s/);
    expect(fullText).toContain('Marked Column');

    const migratedSave: AdventureSave = { ...save, seenMechanics: [...save.seenMechanics, 'weapon_evolutions'] };
    expect(lessonsDueBefore(getLevel('2-2'), migratedSave).some(p => p.mechanic.id === 'evolutions')).toBe(false);
  });

  it('[BUG-DATA-16] mechanics.ts and coach.ts reflect permanent evolutions, Marked Column starter, and Evolution Lab re-trigger steps', () => {
    const evoBlob = JSON.stringify(MECHANICS.evolutions);
    expect(evoBlob).not.toMatch(/timed Evolutions|\+18 base|15–28s|\+0\.2×|Cluster Charge/);
    expect(evoBlob).toContain('Marked Column');
    expect(JSON.stringify(MECHANICS.workshop)).not.toMatch(/extend Evolution timers|\+Evo Time/);
    expect(JSON.stringify(MECHANICS.surge_stack)).not.toMatch(/\+8 base & \+0\.2×/);

    const maxed = { ...createMaxedSave(), charms: [] }, lvl22 = getLevel('2-2');
    expect(diagnoseResultTip(lvl22, { ...createRun(lvl22, maxed, { seed: 22 }), weaponEvolutions: [], mistakes: 0 }, 0, maxed)?.text).not.toMatch(/timed Evolution/i);
  });

  it('[BUG-DATA-17] fighter tutorials in mechanics.ts match live PASSIVE_TUNING numbers and avoid diffCount jargon', () => {
    const checks: [keyof typeof MECHANICS, string[]][] = [
      ['fighter_fire', [`${PASSIVE_TUNING.combo['combo.windowMs'] / 1000} seconds`, `+${PASSIVE_TUNING.combo['combo.perStep']}`, 'every 3 Combo steps']],
      ['fighter_cairn', ['+10 damage', 'Double its damage', '20% less damage']],
      ['fighter_drake', ['8.5s', '+3 (+14 White-Hot)', '×1.08']],
      ['fighter_raccoon', ['every 3 honest matches', '+6 & ×1.15', '×0.80']],
      ['fighter_octopus', ['2.5s', '×1.30', '+30%']],
      ['fighter_monkey', ['half', 'Triple Damage']],
      ['fighter_storm', ['+7 & ×1.35', '+14 & ×1.70', '×0.80']],
      ['fighter_hare', ['+2 & +5%']],
    ];
    for (const [id, needles] of checks) for (const n of needles) expect(MECHANICS[id].body.join(' ')).toContain(n);
    expect(PASSIVE_TUNING.zoomies['zoomies.empower']).toBe(0);
    expect(MECHANICS.fighter_growth.body.join(' ')).not.toContain('+1 Card Power across the board');
    const prismBlob = JSON.stringify(MECHANICS.fighter_prism);
    expect(prismBlob).not.toContain('diffCount');
    expect(prismBlob).toContain('1, then 2, then 3+');
    expect(prismBlob).toContain('25% less damage');
    expect(MECHANICS.fighter_hare.coachMark?.text).toContain('+10 & ×1.25');
  });

  it('[BUG-DATA-19] weaponGuide cursed-idol describes lifted Mark chip as ×1.35', () => {
    const guide = weaponGuide('cursed-idol');
    expect(guide.look?.text).toContain('×1.35');
    expect(guide.look?.text).not.toContain('×2');
  });

  it('[BUG-DATA-20] parryCounterMeta exact_same is accurate on 4-trait / Shading Surge boards', () => {
    const meta = parryCounterMeta({ kind: 'exact_same', count: 2 });
    expect(meta.explain).not.toContain('only 1 trait differs');
    expect(meta.explain).toContain('exactly 2 active traits are the same');
  });

  it('[BUG-DATA-21] weaponLevel, tuningCost, and tuningSpent guard NaN and negative tiers', () => {
    const save: AdventureSave = { ...createNewSave(), armory: ['blast-powder'], legacyWeaponTiers: { 'blast-powder': Number.NaN }, weaponTuning: { 'blast-powder': { explosionChance: -2 } } };
    expect([weaponLevel(save, 'blast-powder'), tuningCost(save, 'blast-powder', 'explosionChance'), tuningSpent(save, 'blast-powder')]).toEqual([1, TUNING_COSTS[0], 0]);
    const nanSave: AdventureSave = { ...save, weaponTuning: { 'blast-powder': { explosionChance: Number.NaN } } };
    expect([tuningSpent(nanSave, 'blast-powder'), tuningCost(nanSave, 'blast-powder', 'explosionChance')]).toEqual([0, TUNING_COSTS[0]]);
  });
});
