import * as fs from 'fs';
import * as path from 'path';
import {
  CATEGORY_LENSES, compareItems, computePowerRankings, EMPIRICAL_BAYES_PRIOR_K, evolutionShortSlug,
  findItemInReport, renderPowerRankCompact, renderPowerRankMarkdown, SOLO_TESTER_MIN_BLEND_FIGHTS,
  SOLO_TESTER_PRIOR_K, type EvolutionEntryMeta, type LiveItemSignalLike, type PostHogSignalsInput,
  type PowerCategory, type WeaponEntryMeta,
} from '@/adventure/balance/powerRank';
import type { FullBalanceAtlasData } from '@/adventure/balance/analytics';
import type { GauntletReport } from '@/adventure/balance/gauntlet';
import type { Snapshot } from '@/adventure/balance/report';
import { ALL_ARMORY_WEAPON_IDS } from '@/adventure/data/armory';
import { WEAPON_EVOLUTIONS } from '@/adventure/data/evolutions';
import { FIGHTERS } from '@/adventure/data/fighters';
import { BALANCE_ERA_MANIFEST, CURRENT_BALANCE_ERA } from '@/analytics/balanceEras';
import { analyzePostHogForBalance } from '@/analytics/posthogRules';

const DOCS = path.join(__dirname, '..', 'docs');
const SNAPSHOT: Snapshot = JSON.parse(fs.readFileSync(path.join(DOCS, 'balance-snapshot.json'), 'utf8'));
const ANALYTICS: FullBalanceAtlasData = JSON.parse(fs.readFileSync(path.join(DOCS, 'balance-analytics.json'), 'utf8'));
const GAUNTLET_PATH = path.join(DOCS, 'balance-gauntlet.json');
const EXISTING_GAUNTLET: GauntletReport = JSON.parse(fs.readFileSync(GAUNTLET_PATH, 'utf8'));
const WEAPON_SNAP_ENTRIES = Object.entries(SNAPSHOT).filter(([k]) => k.startsWith('weapon:'));

type EvoDef = (typeof WEAPON_EVOLUTIONS)[number];
type AtlasEvo = FullBalanceAtlasData['pairSuite']['evolutions'][number];
type RankInput = Parameters<typeof computePowerRankings>[0];

const rank = (over: Partial<RankInput> = {}) => computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS, ...over });

const makeSignal = (category: PowerCategory, id: string, overrides: Partial<LiveItemSignalLike> = {}): LiveItemSignalLike => ({
  id, category, validSince: '0.1.164', fights: 40, effectiveN: 30, uniquePlayers: 12,
  winRate: 0.65, expectedWinRate: 0.55, adjustedWinDelta: 0.1, liveLogLift: 0.35, liveLogLiftSE: 0.12,
  pickRate: 0.25, funRate: 0.78, funCount: 15, credibility: 'emerging', ...overrides,
});

const makeEvoEntry = (e: EvoDef, i: number, over: Partial<AtlasEvo> = {}): AtlasEvo => ({
  id: e.id, name: e.name, weaponId: e.weaponId, variantIndex: e.slotIndex, conditionType: e.condition.kind,
  ratio: 1.15 + i * 0.05, dead: 0, swing: 0.1, events: 10, survival: 1, ruleLift: 1.06 + i * 0.02,
  ruleFirings: 5, deadRules: [], baseDamageShare: 0.7, triggersPerFight: 2, weaponOutputLift: 1.3,
  withinWeaponRank: ((i % 3) + 1) as 1 | 2 | 3, ...over,
});

const makeEvoSnap = (evos: AtlasEvo[]): Snapshot =>
  Object.fromEntries([...WEAPON_SNAP_ENTRIES, ...evos.flatMap(e => [[`evo:${e.id}`, e.ratio], [`evo:${e.id}:ruleLift`, e.ruleLift]])]);

const makeEvoAtlas = (evos: AtlasEvo[], over: Partial<FullBalanceAtlasData> = {}): FullBalanceAtlasData => ({
  ...ANALYTICS, pairSuite: { ...ANALYTICS.pairSuite, evolutions: evos }, ...over,
});

const makeRawEvent = (distinctId: string, timestamp: string, properties: Record<string, unknown>): Record<string, unknown> => ({
  event: 'fight_ended', distinct_id: distinctId, timestamp, properties,
});

describe('powerRank engine (1.00x weakest-anchored power rankings)', () => {
  it('enforces the 1.00x weakest floor, finite positive multipliers, and descending rank order across every category and sub-lens', () => {
    for (const cat of ['weapons', 'evolutions', 'fighters'] as PowerCategory[]) {
      for (const lens of CATEGORY_LENSES[cat]) {
        const cr = rank({ lenses: { [cat]: lens } }).categories[cat];
        expect(cr.entries.length).toBeGreaterThan(0);

        const weakest = cr.entries[cr.entries.length - 1];
        const strongest = cr.entries[0];
        expect(weakest.powerMult).toBeCloseTo(1.0, 4);
        expect(strongest.powerMult).toBeGreaterThanOrEqual(1.0);
        expect([cr.weakestId, cr.strongestId]).toEqual([weakest.id, strongest.id]);

        cr.entries.forEach((e, i) => {
          expect(e.rank).toBe(i + 1);
          expect(Number.isFinite(e.powerMult) && e.powerMult >= 1.0).toBe(true);
          expect(Number.isFinite(e.simMult) && e.simMult >= 1.0).toBe(true);
          if (i > 0) expect(e.powerMult).toBeLessThanOrEqual(cr.entries[i - 1].powerMult + 1e-9);
          if (cr.minRawBlended >= 1.05) { expect(e.addedMult).not.toBeNull(); expect(e.addedMult!).toBeGreaterThanOrEqual(1.0); }
          else expect(e.addedMult).toBeNull();
        });
        if (cr.minRawBlended >= 1.05) expect(weakest.addedMult).toBeCloseTo(1.0, 4);
      }
    }
  });

  it('scores all Armory weapons, evolutions, and canonical fighters with expected sanity anchors', () => {
    const report = rank();
    const nWeapons = ALL_ARMORY_WEAPON_IDS.length;
    expect([report.categories.weapons.count, report.categories.evolutions.count, report.categories.fighters.count]).toEqual([
      nWeapons, WEAPON_EVOLUTIONS.length, FIGHTERS.length,
    ]);

    const rollups = report.categories.weapons.roleRollups ?? [];
    expect(rollups).toHaveLength(8);
    expect(rollups.reduce((s, r) => s + r.count, 0)).toBe(nWeapons);
    expect(new Set(report.categories.fighters.entries.map(e => e.id))).toEqual(new Set(FIGHTERS.map(f => f.name)));
    expect(report.categories.weapons.maxMult).toBeGreaterThan(1.1);
    expect(report.categories.fighters.maxMult).toBeGreaterThan(1.0);

    const shap = rank({ lenses: { weapons: 'shapley', fighters: 'fullBuild' } });
    expect([shap.categories.weapons.entries[0].addedMult, shap.categories.fighters.entries[0].addedMult]).toEqual([null, null]);
    expect(shap.categories.fighters.strongestId).toBeTruthy();
  });

  it('treats partner-only weapons (understudy, encore-mask) fairly in composite while keeping raw solo honest', () => {
    const [comp, solo] = [rank(), rank({ lenses: { weapons: 'solo' } })];
    for (const id of ['understudy', 'encore-mask']) {
      const entry = comp.categories.weapons.entries.find(e => e.id === id)!;
      expect((entry.meta as WeaponEntryMeta).partner).toBe(true);
      expect(entry.powerMult).toBeGreaterThan(1.0);
      expect(entry.rank).toBeLessThan(ALL_ARMORY_WEAPON_IDS.length);
      expect(solo.categories.weapons.entries.find(e => e.id === id)!.powerMult).toBeCloseTo(1.0, 4);
    }
  });

  it('scores redesigned per-weapon evolutions (weaponOutput lens, withinWeaponRank, and partner-safe Encore Mask lifts)', () => {
    const sampleEvos = WEAPON_EVOLUTIONS.filter(e => ['blast-powder', 'encore-mask', 'understudy'].includes(e.weaponId));
    expect(sampleEvos).toHaveLength(9);
    const analytics = makeEvoAtlas(sampleEvos.map((e, i) => makeEvoEntry(e, i, {
      ratio: 1.18 + (i % 3) * 0.12 + (e.weaponId === 'blast-powder' ? 0.08 : 0), swing: 0.12, events: 14,
      ruleLift: 1.12 + (i % 3) * 0.07, ruleFirings: 5 + i, baseDamageShare: 0.72, triggersPerFight: 1.8 + (i % 3) * 0.5,
      weaponOutputLift: 1.25 + i * 0.03, withinWeaponRank: (3 - (i % 3)) as 1 | 2 | 3,
    })));

    const comp = rank({ analytics });
    const evos = comp.categories.evolutions.entries;
    expect(evos).toHaveLength(9);
    expect(evos[evos.length - 1].powerMult).toBeCloseTo(1.0, 4);

    const cluster = findItemInReport(comp, 'blast-powder:cluster-charge')!;
    expect(cluster).not.toBeNull();
    const cm = cluster.meta as EvolutionEntryMeta;
    expect(cm).toMatchObject({ weaponId: 'blast-powder', variantIndex: 0 });
    expect(cm.withinWeaponRank).toBeGreaterThanOrEqual(1);
    expect(cm.withinWeaponRank).toBeLessThanOrEqual(3);
    expect(cm.triggersPerFight).toBeGreaterThan(0);

    const byWeaponOutput = rank({ analytics, lenses: { evolutions: 'weaponOutput' } });
    const byLegacyAlias = rank({ analytics, lenses: { evolutions: 'pairOutput' } });
    expect([byWeaponOutput.categories.evolutions.lens, byLegacyAlias.categories.evolutions.lens]).toEqual(['weaponOutput', 'weaponOutput']);
    expect(byWeaponOutput.categories.evolutions.entries.map(e => e.id)).toEqual(byLegacyAlias.categories.evolutions.entries.map(e => e.id));

    const md = renderPowerRankMarkdown(comp, { includeAllEvolutions: true });
    for (const s of ['## Evolutions (9', 'Complete All 9 Evolutions Ranked', '`blast-powder` (A)']) expect(md).toContain(s);
  });

  it('blends PostHog telemetry via Empirical Bayes shrinkage monotonically and preserves 1.00x anchoring', () => {
    const simOnly = rank();
    const targetId = simOnly.categories.weapons.weakestId;
    const simEntry = simOnly.categories.weapons.entries.find(e => e.id === targetId)!;

    const zeroEntry = rank({
      posthog: { weapons: [makeSignal('weapons', targetId, { fights: 0, effectiveN: 0, liveLogLift: 0.9, credibility: 'sim_only' })] },
    }).categories.weapons.entries.find(e => e.id === targetId)!;
    expect(zeroEntry).toMatchObject({ liveWeight: 0, ciLow: null });
    expect(zeroEntry.rawBlendedIndex).toBeCloseTo(simEntry.rawSimIndex, 4);
    expect(zeroEntry.powerMult).toBeCloseTo(simEntry.powerMult, 4);

    const samples = [10, EMPIRICAL_BAYES_PRIOR_K, 120].map(n => {
      const rep = rank({ posthog: { weapons: [makeSignal('weapons', targetId, { fights: n, effectiveN: n, liveLogLift: 0.5 })] } });
      expect(rep.categories.weapons.entries[rep.categories.weapons.entries.length - 1].powerMult).toBeCloseTo(1.0, 4);
      return rep.categories.weapons.entries.find(e => e.id === targetId)!;
    });
    expect(samples[0].liveWeight).toBeCloseTo(10 / 40, 4);
    expect(samples[1].liveWeight).toBeCloseTo(0.5, 4);
    expect(samples[2].liveWeight).toBeCloseTo(120 / 150, 4);
    expect(samples[0].rawBlendedIndex).toBeGreaterThan(simEntry.rawSimIndex);
    expect(samples[1].rawBlendedIndex).toBeGreaterThan(samples[0].rawBlendedIndex);
    expect(samples[2].rawBlendedIndex).toBeGreaterThan(samples[1].rawBlendedIndex);
    expect(samples[1].ciLow).not.toBeNull();
    expect(samples[1].ciHigh!).toBeGreaterThan(samples[1].powerMult);
    expect(samples[1].ciLow!).toBeLessThan(samples[1].powerMult);
  });

  it('triggers BOT_BLIND_SLEEPER, BOT_FAVORED_TRAP, FUN_POWER_GAP, and STALE_DATA alerts cleanly', () => {
    const { weakestId: weakWeaponId, strongestId: strongWeaponId } = rank().categories.weapons;
    const posthog: PostHogSignalsInput = {
      ledger: {
        totalRaw: 100, deduped: 0, ratedFolds: 0, kept: 0, droppedByVersion: 100, droppedByEnv: 0, droppedByE2eBot: 0,
        droppedByMode: 0, droppedByPractice: 0, droppedByBug: 0, droppedByShort: 0, droppedByCoached: 0,
        activeMinVersion: '0.1.164', currentEraId: 'E8',
      },
      weapons: [
        makeSignal('weapons', weakWeaponId, { effectiveN: 25, liveLogLift: 0.45, funRate: 0.92, funCount: 20 }),
        makeSignal('weapons', strongWeaponId, { effectiveN: 30, liveLogLift: -0.35, funRate: 0.35, funCount: 20 }),
      ],
    };

    const report = rank({ posthog });
    const weakAlerts = report.categories.weapons.entries.find(e => e.id === weakWeaponId)!.alerts;
    const strongAlerts = report.categories.weapons.entries.find(e => e.id === strongWeaponId)!.alerts;
    expect(weakAlerts.some(a => a.kind === 'BOT_BLIND_SLEEPER')).toBe(true);
    expect(strongAlerts.some(a => a.kind === 'BOT_FAVORED_TRAP')).toBe(true);
    expect(strongAlerts.some(a => a.kind === 'FUN_POWER_GAP')).toBe(true);
    expect(report.alerts.some(a => a.kind === 'STALE_DATA' && a.severity === 'warn')).toBe(true);
  });

  it('supports fuzzy item lookup, head-to-head comparison, and markdown/compact rendering', () => {
    const report = rank();
    expect(findItemInReport(report, 'Blast Powder')?.id).toBe('blast-powder');
    expect(findItemInReport(report, 'orange tabby')?.id).toBe('Orange Tabby');

    const cmp = compareItems(report, report.categories.weapons.strongestId, report.categories.weapons.weakestId)!;
    expect(cmp).not.toBeNull();
    expect(cmp.ratioAOverB).toBeGreaterThan(1.2);
    expect(cmp.rankDelta).toBe(ALL_ARMORY_WEAPON_IDS.length - 1);

    const md = renderPowerRankMarkdown(report, { includeAllEvolutions: true });
    for (const s of ['# NShapes Power Rankings', '## Weapons', '## Evolutions', '## Fighters', 'Blast Powder', `Complete All ${report.categories.evolutions.count} Evolutions Ranked`]) {
      expect(md).toContain(s);
    }
    const compact = renderPowerRankCompact(report, { top: 5, bottom: 3 });
    for (const s of ['[WEAPONS', '[EVOLUTIONS', '[FIGHTERS']) expect(compact).toContain(s);
  });

  it('integrates end-to-end with analyzePostHogForBalance, excluding stale-era fights while blending valid current-era fights', () => {
    const curVer = BALANCE_ERA_MANIFEST.currentAppVersion;
    const rawEvents = [
      ...Array.from({ length: 10 }, (_, i) => makeRawEvent(`old-${i}`, '2026-11-18T12:00:00Z', {
        fight_id: `old-${i}`, app_version: '0.1.158', env: 'prod', mode: 'adventure', level_id: '2-3',
        fighter: 'Orange Tabby', outcome: 'won', sets: 12, duration_ms: 80_000, dpm: 900, weapons: ['fortunes-favor'],
      })),
      ...Array.from({ length: 40 }, (_, i) => {
        const won = i % 2 === 0;
        return makeRawEvent(`p-${i % 10}`, `2026-11-21T18:${String(i).padStart(2, '0')}:00Z`, {
          fight_id: `cur-${i}`, app_version: curVer, env: 'prod', mode: 'adventure', level_id: '2-3',
          fighter: won ? 'Pelican' : 'Orange Tabby', outcome: won ? 'won' : 'lost', sets: 14, duration_ms: 90_000,
          dpm: won ? 600 : 240, weapons: won ? ['blast-powder', 'chrono-shard'] : ['fortunes-favor', 'life-vessel'],
          evolutions: won ? 1 : 0, evolutions_forged: won ? ['phoenix-pyre'] : [], fun_rating: won ? 'up' : 'down',
        });
      }),
    ];

    const signals = analyzePostHogForBalance(rawEvents, { mode: 'adventure' });
    expect(signals.audit).toMatchObject({ droppedByVersion: 10, kept: 40 });
    const blended = rank({ posthog: signals });
    expect(blended.hasLiveData).toBe(true);
    expect(blended.auditLedger).toMatchObject({ kept: 40, droppedByVersion: 10 });

    const axolotl = blended.categories.fighters.entries.find(e => e.id === 'Axolotl')!;
    const tabby = blended.categories.fighters.entries.find(e => e.id === 'Orange Tabby')!;
    expect([axolotl.fights, tabby.fights]).toEqual([20, 20]);
    expect(axolotl.liveMult!).toBeGreaterThan(tabby.liveMult!);
    expect(blended.categories.fighters.entries[blended.categories.fighters.entries.length - 1].powerMult).toBeCloseTo(1.0, 4);
  });

  it('supports --solo-tester mode (priorK=12, minBlendFights=3, low-N lift clamp, lower alert thresholds, and [SOLO-TESTER] banner)', () => {
    const simOnly = rank();
    const lowWeaponId = simOnly.categories.weapons.weakestId;
    const sleeperWeaponId = simOnly.categories.weapons.entries[simOnly.categories.weapons.entries.length - 2]?.id ?? 'echo-stone';

    const solo = rank({
      soloTester: true,
      posthog: {
        soloTester: true,
        weapons: [
          makeSignal('weapons', lowWeaponId, { fights: 2, effectiveN: 2, uniquePlayers: 1, liveLogLift: 0.9, credibility: 'exploratory' }),
          makeSignal('weapons', sleeperWeaponId, { fights: 6, effectiveN: 6, uniquePlayers: 1, liveLogLift: 0.95, funRate: 0.95, funCount: 3, credibility: 'emerging' }),
        ],
      },
    });
    expect(solo).toMatchObject({ soloTester: true, priorK: SOLO_TESTER_PRIOR_K });
    expect(SOLO_TESTER_MIN_BLEND_FIGHTS).toBe(3);

    const ff = solo.categories.weapons.entries.find(e => e.id === lowWeaponId)!;
    const ffSim = simOnly.categories.weapons.entries.find(e => e.id === lowWeaponId)!;
    expect(ff).toMatchObject({ fights: 2, liveWeight: 0 });
    expect(ff.rawBlendedIndex).toBeCloseTo(ffSim.rawSimIndex, 4);

    const es = solo.categories.weapons.entries.find(e => e.id === sleeperWeaponId)!;
    const esSim = simOnly.categories.weapons.entries.find(e => e.id === sleeperWeaponId)!;
    expect(es.liveWeight).toBeCloseTo(6 / 18, 4);
    expect(es.rawBlendedIndex).toBeCloseTo(esSim.rawSimIndex * Math.exp((6 / 18) * 0.5), 3);
    expect(es.alerts.some(a => a.kind === 'BOT_BLIND_SLEEPER')).toBe(true);
    expect(renderPowerRankMarkdown(solo)).toContain('[SOLO-TESTER]');
    expect(renderPowerRankCompact(solo)).toContain('[SOLO-TESTER]');
  });

  it('consumes the full 168-evolution schema across snapshot, analytics, and gauntlet with full-ID, short-slug, and display-name lookup', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(168);
    const freshEvos = WEAPON_EVOLUTIONS.map((e, i) => makeEvoEntry(e, i, {
      ratio: 1.12 + (i % 7) * 0.06, events: 12, ruleLift: 1.04 + (i % 5) * 0.04, ruleFirings: 4 + (i % 6),
      baseDamageShare: 0.72, triggersPerFight: 1.5 + (i % 4) * 0.4, weaponOutputLift: 1.2 + (i % 9) * 0.05,
      withinWeaponRank: (3 - (i % 3)) as 1 | 2 | 3,
    }));
    const freshSnap = makeEvoSnap(freshEvos);
    const freshAtlas = makeEvoAtlas(freshEvos, { version: BALANCE_ERA_MANIFEST.currentAppVersion, generatedAt: '2026-12-01T18:00:00.000Z' });
    const tpl = EXISTING_GAUNTLET.evolutions[0];
    const freshGauntlet: GauntletReport = {
      ...EXISTING_GAUNTLET,
      evolutions: WEAPON_EVOLUTIONS.map((e, i) => ({
        ...tpl, id: e.id, name: e.name, weaponId: e.weaponId, variantIndex: e.slotIndex, conditionType: e.condition.kind,
        avgBotLift: 1.05 + (i % 10) * 0.04, humanBotLift: 1.06 + ((i + 3) % 10) * 0.04,
        spireAvgLift: 1.04 + (i % 8) * 0.04, spireHumanLift: 1.05 + ((i + 2) % 8) * 0.04, spireLift: 1.045 + (i % 8) * 0.04,
        avgMult: 1 + (i % 10) * 0.04, humanMult: 1 + ((i + 3) % 10) * 0.04, spireMult: 1 + (i % 8) * 0.04,
        humanVsAvgRatio: 1.0, avgTriggersPerFight: 1.4, humanTriggersPerFight: 1.2, avgWinDelta: 0.05, humanWinDelta: 0.05, byTier: {},
      })),
    };

    const report = rank({ snapshot: freshSnap, analytics: freshAtlas, gauntlet: freshGauntlet });
    expect([report.categories.evolutions.count, report.hasGauntletData]).toEqual([168, true]);
    expect(report.alerts.filter(a => a.kind === 'STALE_DATA')).toEqual([]);

    expect(evolutionShortSlug('field-stone:fertile-expanse')).toBe('fertile-expanse');
    expect(evolutionShortSlug('blast-powder')).toBeNull();
    const lookups: [string, string | undefined][] = [
      ['field-stone:fertile-expanse', 'field-stone:fertile-expanse'], ['fertile-expanse', 'field-stone:fertile-expanse'],
      ['Fertile Expanse', 'field-stone:fertile-expanse'], ['fertile expanse', 'field-stone:fertile-expanse'],
      ['evo:field-stone:fertile-expanse', 'field-stone:fertile-expanse'], ['deja-vu', 'temporal-rift:deja-vu'],
      ['Déjà Vu', 'temporal-rift:deja-vu'], ['Deja Vu', 'temporal-rift:deja-vu'],
      ['doppelganger-cast', 'understudy:doppelganger-cast'], ['Doppelgänger Cast', 'understudy:doppelganger-cast'],
      ['stitch-and-mend', 'connector:stitch-and-mend'], ['Stitch & Mend', 'connector:stitch-and-mend'], ['   ', undefined],
    ];
    for (const [q, exp] of lookups) expect(findItemInReport(report, q)?.id).toBe(exp);

    expect(compareItems(report, 'fertile-expanse', 'blast-powder:cluster-charge')).toMatchObject({
      category: 'evolutions', a: { id: 'field-stone:fertile-expanse' }, b: { id: 'blast-powder:cluster-charge' },
    });

    const liveBlended = rank({
      snapshot: freshSnap, analytics: freshAtlas, gauntlet: freshGauntlet,
      posthog: {
        evolutions: [
          makeSignal('evolutions', 'fertile-expanse', { fights: 25, effectiveN: 20, liveLogLift: 0.3 }),
          makeSignal('evolutions', 'blast-powder:cluster-charge', { fights: 30, effectiveN: 25, liveLogLift: 0.2 }),
        ],
      },
    });
    expect(findItemInReport(liveBlended, 'fertile-expanse')?.fights).toBe(25);
    expect(findItemInReport(liveBlended, 'cluster-charge')?.fights).toBe(30);

    for (const lens of ['gauntlet', 'gauntletHuman', 'gauntletSpire'] as const) {
      const gr = rank({ snapshot: freshSnap, analytics: freshAtlas, gauntlet: freshGauntlet, lenses: { evolutions: lens } });
      expect(gr.categories.evolutions.count).toBe(168);
      expect(gr.categories.evolutions.entries[167].powerMult).toBeCloseTo(1.0, 4);
      expect(gr.categories.evolutions.entries[0].powerMult).toBeGreaterThan(1.0);
    }
  });

  it('accurately surfaces STALE_DATA when simAnalyticsVersion lags the current Balance Era or artifacts mix legacy/192-evo schemas', () => {
    const freshEvos = WEAPON_EVOLUTIONS.slice(0, 6).map((e, i) => makeEvoEntry(e, i));
    const freshSnap = makeEvoSnap(freshEvos);
    const laggingReport = rank({ snapshot: freshSnap, analytics: makeEvoAtlas(freshEvos, { version: '0.1.214' }) });
    const verAlert = laggingReport.alerts.find(a => a.kind === 'STALE_DATA' && a.category === 'global')!;
    expect(verAlert).toBeDefined();
    expect(verAlert.severity).toBe('warn');
    expect(verAlert.detail).toContain(CURRENT_BALANCE_ERA.id);
    expect(verAlert.detail).toContain(CURRENT_BALANCE_ERA.minVersion);
    expect(renderPowerRankCompact(laggingReport)).toContain('WARN [STALE_DATA]');
    expect(renderPowerRankMarkdown(laggingReport)).toContain('sim v0.1.214');

    const freshVersionAtlas = makeEvoAtlas(freshEvos, { version: CURRENT_BALANCE_ERA.minVersion });
    const legacySnap: Snapshot = { ...Object.fromEntries(WEAPON_SNAP_ENTRIES), 'recipe:old-powder': 1.3 };
    expect(rank({ snapshot: legacySnap, analytics: freshVersionAtlas }).alerts.some(a => a.kind === 'STALE_DATA' && a.detail.includes('balance-snapshot.json'))).toBe(true);

    const legacyGauntlet: GauntletReport = { ...EXISTING_GAUNTLET, evolutions: [{ ...EXISTING_GAUNTLET.evolutions[0], id: 'old-powder' }] };
    expect(rank({ snapshot: freshSnap, analytics: freshVersionAtlas, gauntlet: legacyGauntlet }).alerts.some(a => a.kind === 'STALE_DATA' && a.detail.includes('balance-gauntlet.json'))).toBe(true);
    expect(rank({ snapshot: freshSnap, analytics: freshVersionAtlas }).alerts.filter(a => a.kind === 'STALE_DATA')).toEqual([]);
  });

  it('loads docs/balance-gauntlet.json and exposes gauntlet, gauntletHuman, and gauntletSpire 1.00x lenses plus HUMAN_DROUGHT_GAP highlights', () => {
    expect(fs.existsSync(GAUNTLET_PATH)).toBe(true);
    for (const lens of ['gauntlet', 'gauntletHuman', 'gauntletSpire'] as const) {
      const report = rank({ gauntlet: EXISTING_GAUNTLET, lenses: { weapons: lens, evolutions: lens, fighters: lens } });
      expect(report.hasGauntletData).toBe(true);
      for (const cat of ['weapons', 'evolutions', 'fighters'] as const) {
        const cr = report.categories[cat];
        expect(cr.lens).toBe(lens);
        expect(cr.entries[cr.entries.length - 1].powerMult).toBeCloseTo(1.0, 4);
        expect(cr.entries[0].powerMult).toBeGreaterThan(1.0);
      }
    }

    const humanReport = rank({ gauntlet: EXISTING_GAUNTLET, lenses: { weapons: 'gauntletHuman', fighters: 'gauntletHuman' } });
    expect(humanReport.alerts.some(a => a.kind === 'HUMAN_DROUGHT_GAP')).toBe(true);
    const md = renderPowerRankMarkdown(humanReport, { top: 5, bottom: 3 });
    expect(md).toContain('Bot-vs-Human Gauntlet Delta Highlights');
    expect(md).toContain('Gauntlet (Hum)');
  });

  it('surfaces Raw Floor & Raw Median alongside 1.00x multipliers and emits ABSOLUTE_COLLAPSE warnings when raw lift collapses', () => {
    const collapsedEvos = WEAPON_EVOLUTIONS.slice(0, 9).map((e, i) => makeEvoEntry(e, i, {
      ratio: i === 0 ? 0.7 : 1.0 + (i % 3) * 0.01, ruleLift: i === 0 ? 0.7 : 1.0, ruleFirings: 3, triggersPerFight: 1.5, weaponOutputLift: 1.2,
    }));
    const collapsedReport = rank({ snapshot: makeEvoSnap(collapsedEvos), analytics: makeEvoAtlas(collapsedEvos, { version: CURRENT_BALANCE_ERA.minVersion }) });
    const evoCat = collapsedReport.categories.evolutions;
    expect(evoCat.rawMinIndex).toBeLessThan(0.95);
    expect(evoCat.rawMedianIndex).toBeLessThan(1.05);
    expect(evoCat.rawP90Index).toBeGreaterThanOrEqual(evoCat.rawMedianIndex);
    expect(evoCat.rawMaxIndex).toBeGreaterThanOrEqual(evoCat.rawP90Index);

    const collapseAlerts = collapsedReport.alerts.filter(a => a.kind === 'ABSOLUTE_COLLAPSE' && a.category === 'evolutions');
    expect(collapseAlerts.length).toBeGreaterThanOrEqual(2);
    expect(collapseAlerts.every(a => a.severity === 'warn')).toBe(true);

    const md = renderPowerRankMarkdown(collapsedReport);
    for (const s of ['Raw Floor', 'Raw Median', 'ABSOLUTE_COLLAPSE']) expect(md).toContain(s);
    const compact = renderPowerRankCompact(collapsedReport, { top: 3, bottom: 2 });
    expect(compact).toContain('WARN [ABSOLUTE_COLLAPSE]');
    expect(compact).toContain('raw floor ×');

    const healthyEvos = collapsedEvos.map((e, i) => ({ ...e, ratio: 1.18 + i * 0.04, ruleLift: 1.12 + i * 0.03 }));
    const healthyReport = rank({ snapshot: makeEvoSnap(healthyEvos), analytics: makeEvoAtlas(healthyEvos, { version: CURRENT_BALANCE_ERA.minVersion }) });
    expect(healthyReport.categories.evolutions.rawMinIndex).toBeGreaterThanOrEqual(1.1);
    expect(healthyReport.categories.evolutions.rawMedianIndex).toBeGreaterThanOrEqual(1.2);
    expect(healthyReport.alerts.filter(a => a.kind === 'ABSOLUTE_COLLAPSE' && a.category === 'evolutions')).toEqual([]);
  });

  it('never triggers false BOT_BLIND_SLEEPER alerts on 5 consecutive 1★ timeout ("survived") runs in solo-tester mode', () => {
    const curVer = BALANCE_ERA_MANIFEST.currentAppVersion;
    const timeoutEvents = Array.from({ length: 5 }, (_, i) => makeRawEvent('solo-player', `2026-12-01T12:0${i}:00Z`, {
      fight_id: `to-e24-${i}`, app_version: curVer, env: 'prod', mode: 'adventure', level_id: i < 3 ? '3-2' : '3-3',
      world: 3, fighter: 'Orange Tabby', outcome: 'survived', sets: 15, duration_ms: 105_000, dpm: 450,
      weapons: ['mending-charm', 'blast-powder', 'flint-spark'],
    }));
    const sig = analyzePostHogForBalance(timeoutEvents, { mode: 'adventure', soloTester: true });
    expect(sig.weapons['mending-charm']).toMatchObject({ koRate: 0, timeoutRate: 1 });
    expect(rank({ posthog: sig, soloTester: true }).alerts.filter(a => a.kind === 'BOT_BLIND_SLEEPER')).toEqual([]);
  });
});
