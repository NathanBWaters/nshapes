import * as fs from 'fs';
import * as path from 'path';
import {
  CATEGORY_LENSES,
  compareItems,
  computePowerRankings,
  EMPIRICAL_BAYES_PRIOR_K,
  evolutionShortSlug,
  findItemInReport,
  renderPowerRankCompact,
  renderPowerRankMarkdown,
  SOLO_TESTER_MIN_BLEND_FIGHTS,
  SOLO_TESTER_PRIOR_K,
  type EvolutionEntryMeta,
  type LiveItemSignalLike,
  type PostHogSignalsInput,
  type PowerCategory,
  type WeaponEntryMeta,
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
const ANALYTICS: FullBalanceAtlasData = JSON.parse(
  fs.readFileSync(path.join(DOCS, 'balance-analytics.json'), 'utf8')
);

const makeSignal = (
  category: PowerCategory,
  id: string,
  overrides: Partial<LiveItemSignalLike> = {}
): LiveItemSignalLike => ({
  id,
  category,
  validSince: '0.1.164',
  fights: 40,
  effectiveN: 30,
  uniquePlayers: 12,
  winRate: 0.65,
  expectedWinRate: 0.55,
  adjustedWinDelta: 0.1,
  liveLogLift: 0.35,
  liveLogLiftSE: 0.12,
  pickRate: 0.25,
  funRate: 0.78,
  funCount: 15,
  credibility: 'emerging',
  ...overrides,
});

describe('powerRank engine (1.00x weakest-anchored power rankings)', () => {
  it('enforces the 1.00x weakest floor, finite positive multipliers, and descending rank order across every category and sub-lens', () => {
    const categories: PowerCategory[] = ['weapons', 'evolutions', 'fighters'];
    for (const cat of categories) {
      for (const lens of CATEGORY_LENSES[cat]) {
        const report = computePowerRankings({
          snapshot: SNAPSHOT,
          analytics: ANALYTICS,
          lenses: { [cat]: lens },
        });
        const cr = report.categories[cat];
        expect(cr.entries.length).toBeGreaterThan(0);

        const weakest = cr.entries[cr.entries.length - 1];
        const strongest = cr.entries[0];
        expect(weakest.powerMult).toBeCloseTo(1.0, 4);
        expect(strongest.powerMult).toBeGreaterThanOrEqual(1.0);
        expect(cr.weakestId).toBe(weakest.id);
        expect(cr.strongestId).toBe(strongest.id);

        for (let i = 0; i < cr.entries.length; i++) {
          const e = cr.entries[i];
          expect(e.rank).toBe(i + 1);
          expect(Number.isFinite(e.powerMult)).toBe(true);
          expect(e.powerMult).toBeGreaterThanOrEqual(1.0);
          expect(Number.isFinite(e.simMult)).toBe(true);
          expect(e.simMult).toBeGreaterThanOrEqual(1.0);
          if (i > 0) {
            expect(e.powerMult).toBeLessThanOrEqual(cr.entries[i - 1].powerMult + 1e-9);
          }
          if (cr.minRawBlended >= 1.05) {
            expect(e.addedMult).not.toBeNull();
            expect(e.addedMult!).toBeGreaterThanOrEqual(1.0);
          } else {
            expect(e.addedMult).toBeNull();
          }
        }
        if (cr.minRawBlended >= 1.05) {
          expect(weakest.addedMult).toBeCloseTo(1.0, 4);
        }
      }
    }
  });

  it('scores all Armory weapons, evolutions, and canonical fighters with expected sanity anchors', () => {
    const report = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    const nWeapons = ALL_ARMORY_WEAPON_IDS.length;
    expect(report.categories.weapons.count).toBe(nWeapons);
    expect(report.categories.evolutions.count).toBe(WEAPON_EVOLUTIONS.length);
    expect(report.categories.fighters.count).toBe(FIGHTERS.length);

    // Weapon role rollups cover all 8 shelves and sum to total Armory weapons
    const rollups = report.categories.weapons.roleRollups ?? [];
    expect(rollups.length).toBe(8);
    expect(rollups.reduce((s, r) => s + r.count, 0)).toBe(nWeapons);

    // Real-data sanity: all canonical fighters present and strictly ordered
    const fighterIds = new Set(report.categories.fighters.entries.map(e => e.id));
    expect(fighterIds).toEqual(new Set(FIGHTERS.map(f => f.name)));
    expect(report.categories.weapons.maxMult).toBeGreaterThan(1.1);
    expect(report.categories.fighters.maxMult).toBeGreaterThan(1.0);
    // Shapley lens has minRaw < 1.05, so addedMult must safely be null
    const shapReport = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: ANALYTICS,
      lenses: { weapons: 'shapley', fighters: 'fullBuild' },
    });
    expect(shapReport.categories.weapons.entries[0].addedMult).toBeNull();
    expect(shapReport.categories.fighters.entries[0].addedMult).toBeNull();
    expect(shapReport.categories.fighters.strongestId).toBeTruthy();
  });

  it('treats partner-only weapons (understudy, encore-mask) fairly in composite while keeping raw solo honest', () => {
    const comp = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    const understudy = comp.categories.weapons.entries.find(e => e.id === 'understudy')!;
    const encoreMask = comp.categories.weapons.entries.find(e => e.id === 'encore-mask')!;

    expect((understudy.meta as WeaponEntryMeta).partner).toBe(true);
    expect((encoreMask.meta as WeaponEntryMeta).partner).toBe(true);
    // Neither should be artificially pinned at 1.00x / last rank due to solo=1.00
    expect(understudy.powerMult).toBeGreaterThan(1.0);
    expect(encoreMask.powerMult).toBeGreaterThan(1.0);
    expect(understudy.rank).toBeLessThan(ALL_ARMORY_WEAPON_IDS.length);
    expect(encoreMask.rank).toBeLessThan(ALL_ARMORY_WEAPON_IDS.length);

    // Raw solo lens remains honest (1.00x)
    const solo = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: ANALYTICS,
      lenses: { weapons: 'solo' },
    });
    expect(solo.categories.weapons.entries.find(e => e.id === 'understudy')!.powerMult).toBeCloseTo(1.0, 4);
    expect(solo.categories.weapons.entries.find(e => e.id === 'encore-mask')!.powerMult).toBeCloseTo(1.0, 4);
  });

  it('scores redesigned per-weapon evolutions (weaponOutput lens, withinWeaponRank, and partner-safe Encore Mask lifts)', () => {
    const sampleEvos = WEAPON_EVOLUTIONS.filter(e =>
      ['blast-powder', 'encore-mask', 'understudy'].includes(e.weaponId)
    );
    expect(sampleEvos).toHaveLength(9);

    const syntheticAtlas: FullBalanceAtlasData = {
      ...ANALYTICS,
      pairSuite: {
        ...ANALYTICS.pairSuite,
        evolutions: sampleEvos.map((e, i) => ({
          id: e.id,
          name: e.name,
          weaponId: e.weaponId,
          variantIndex: e.slotIndex,
          conditionType: e.condition.kind,
          ratio: 1.18 + (i % 3) * 0.12 + (e.weaponId === 'blast-powder' ? 0.08 : 0),
          dead: 0,
          swing: 0.12,
          events: 14,
          survival: 1,
          ruleLift: 1.12 + (i % 3) * 0.07,
          ruleFirings: 5 + i,
          deadRules: [],
          baseDamageShare: 0.72,
          triggersPerFight: 1.8 + (i % 3) * 0.5,
          weaponOutputLift: 1.25 + i * 0.03,
          withinWeaponRank: ((3 - (i % 3)) as 1 | 2 | 3),
        })),
      },
    };

    const comp = computePowerRankings({ snapshot: SNAPSHOT, analytics: syntheticAtlas });
    const evos = comp.categories.evolutions.entries;
    expect(evos).toHaveLength(9);
    expect(evos[evos.length - 1].powerMult).toBeCloseTo(1.0, 4);

    const cluster = findItemInReport(comp, 'blast-powder:cluster-charge')!;
    expect(cluster).not.toBeNull();
    const cm = cluster.meta as EvolutionEntryMeta;
    expect(cm.weaponId).toBe('blast-powder');
    expect(cm.variantIndex).toBe(0);
    expect(cm.withinWeaponRank).toBeGreaterThanOrEqual(1);
    expect(cm.withinWeaponRank).toBeLessThanOrEqual(3);
    expect(cm.triggersPerFight).toBeGreaterThan(0);

    // weaponOutput lens and backwards-compatible pairOutput alias produce identical rankings
    const byWeaponOutput = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: syntheticAtlas,
      lenses: { evolutions: 'weaponOutput' },
    });
    const byLegacyAlias = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: syntheticAtlas,
      lenses: { evolutions: 'pairOutput' },
    });
    expect(byWeaponOutput.categories.evolutions.lens).toBe('weaponOutput');
    expect(byLegacyAlias.categories.evolutions.lens).toBe('weaponOutput');
    expect(byWeaponOutput.categories.evolutions.entries.map(e => e.id)).toEqual(
      byLegacyAlias.categories.evolutions.entries.map(e => e.id)
    );

    const md = renderPowerRankMarkdown(comp, { includeAllEvolutions: true });
    expect(md).toContain('## Evolutions (9');
    expect(md).toContain('Complete All 9 Evolutions Ranked');
    expect(md).toContain('`blast-powder` (A)');
  });

  it('blends PostHog telemetry via Empirical Bayes shrinkage monotonically and preserves 1.00x anchoring', () => {
    const simOnly = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    const targetId = simOnly.categories.weapons.weakestId; // weakest weapon in sim (1.00x)
    const simEntry = simOnly.categories.weapons.entries.find(e => e.id === targetId)!;

    // n = 0 => exact identity with simulation prior
    const zeroReport = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: ANALYTICS,
      posthog: {
        weapons: [makeSignal('weapons', targetId, { fights: 0, effectiveN: 0, liveLogLift: 0.9, credibility: 'sim_only' })],
      },
    });
    const zeroEntry = zeroReport.categories.weapons.entries.find(e => e.id === targetId)!;
    expect(zeroEntry.liveWeight).toBe(0);
    expect(zeroEntry.rawBlendedIndex).toBeCloseTo(simEntry.rawSimIndex, 4);
    expect(zeroEntry.powerMult).toBeCloseTo(simEntry.powerMult, 4);
    expect(zeroEntry.ciLow).toBeNull();

    // Monotonicity as effectiveN grows: 10 -> 30 (exact 0.5 weight) -> 120 (0.8 weight)
    const samples = [10, EMPIRICAL_BAYES_PRIOR_K, 120].map(n => {
      const rep = computePowerRankings({
        snapshot: SNAPSHOT,
        analytics: ANALYTICS,
        posthog: {
          weapons: [makeSignal('weapons', targetId, { fights: n, effectiveN: n, liveLogLift: 0.5 })],
        },
      });
      // Weakest item after re-anchoring is still exactly 1.00x
      const last = rep.categories.weapons.entries[rep.categories.weapons.entries.length - 1];
      expect(last.powerMult).toBeCloseTo(1.0, 4);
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
    const simOnly = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    const weakWeaponId = simOnly.categories.weapons.weakestId;
    const strongWeaponId = simOnly.categories.weapons.strongestId;

    const posthog: PostHogSignalsInput = {
      ledger: {
        totalRaw: 100,
        deduped: 0,
        ratedFolds: 0,
        kept: 0,
        droppedByVersion: 100,
        droppedByEnv: 0,
        droppedByE2eBot: 0,
        droppedByMode: 0,
        droppedByPractice: 0,
        droppedByBug: 0,
        droppedByShort: 0,
        droppedByCoached: 0,
        activeMinVersion: '0.1.164',
        currentEraId: 'E8',
      },
      weapons: [
        // Weak in sim, strong in live -> BOT_BLIND_SLEEPER + crowd pleaser FUN_POWER_GAP
        makeSignal('weapons', weakWeaponId, {
          effectiveN: 25,
          liveLogLift: 0.45,
          funRate: 0.92,
          funCount: 20,
        }),
        // Strong in sim, weak in live -> BOT_FAVORED_TRAP + high-power low-fun FUN_POWER_GAP
        makeSignal('weapons', strongWeaponId, {
          effectiveN: 30,
          liveLogLift: -0.35,
          funRate: 0.35,
          funCount: 20,
        }),
      ],
    };

    const report = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS, posthog });
    const weakAlerts = report.categories.weapons.entries.find(e => e.id === weakWeaponId)!.alerts;
    const strongAlerts = report.categories.weapons.entries.find(e => e.id === strongWeaponId)!.alerts;

    expect(weakAlerts.some(a => a.kind === 'BOT_BLIND_SLEEPER')).toBe(true);
    expect(strongAlerts.some(a => a.kind === 'BOT_FAVORED_TRAP')).toBe(true);
    expect(strongAlerts.some(a => a.kind === 'FUN_POWER_GAP')).toBe(true);
    expect(report.alerts.some(a => a.kind === 'STALE_DATA' && a.severity === 'warn')).toBe(true);
  });

  it('supports fuzzy item lookup, head-to-head comparison, and markdown/compact rendering', () => {
    const report = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    expect(findItemInReport(report, 'Blast Powder')?.id).toBe('blast-powder');
    expect(findItemInReport(report, 'orange tabby')?.id).toBe('Orange Tabby');

    const cmp = compareItems(report, report.categories.weapons.strongestId, report.categories.weapons.weakestId);
    expect(cmp).not.toBeNull();
    expect(cmp!.ratioAOverB).toBeGreaterThan(1.2);
    expect(cmp!.rankDelta).toBe(ALL_ARMORY_WEAPON_IDS.length - 1);

    const md = renderPowerRankMarkdown(report, { includeAllEvolutions: true });
    expect(md).toContain('# NShapes Power Rankings');
    expect(md).toContain('## Weapons');
    expect(md).toContain('## Evolutions');
    expect(md).toContain('## Fighters');
    expect(md).toContain('Blast Powder');
    expect(md).toContain(`Complete All ${report.categories.evolutions.count} Evolutions Ranked`);

    const compact = renderPowerRankCompact(report, { top: 5, bottom: 3 });
    expect(compact).toContain('[WEAPONS');
    expect(compact).toContain('[EVOLUTIONS');
    expect(compact).toContain('[FIGHTERS');
  });

  it('integrates end-to-end with analyzePostHogForBalance, excluding stale-era fights while blending valid current-era fights', () => {
    const curVer = BALANCE_ERA_MANIFEST.currentAppVersion;
    const rawEvents: Record<string, unknown>[] = [];

    // 10 stale pre-E8 fights that must be excluded by version-era rules
    for (let i = 0; i < 10; i++) {
      rawEvents.push({
        event: 'fight_ended',
        distinct_id: `old-${i}`,
        timestamp: '2026-11-18T12:00:00Z',
        properties: {
          fight_id: `old-${i}`,
          app_version: '0.1.158',
          env: 'prod',
          mode: 'adventure',
          level_id: '2-3',
          fighter: 'Orange Tabby',
          outcome: 'won',
          sets: 12,
          duration_ms: 80_000,
          dpm: 900,
          weapons: ['fortunes-favor'],
        },
      });
    }

    // 40 valid current-era fights across 10 players with varied weapons/fighters
    for (let i = 0; i < 40; i++) {
      const won = i % 2 === 0;
      rawEvents.push({
        event: 'fight_ended',
        distinct_id: `p-${i % 10}`,
        timestamp: `2026-11-21T18:${String(i).padStart(2, '0')}:00Z`,
        properties: {
          fight_id: `cur-${i}`,
          app_version: curVer,
          env: 'prod',
          mode: 'adventure',
          level_id: '2-3',
          fighter: won ? 'Pelican' : 'Orange Tabby',
          outcome: won ? 'won' : 'lost',
          sets: 14,
          duration_ms: 90_000,
          dpm: won ? 600 : 240,
          weapons: won ? ['blast-powder', 'chrono-shard'] : ['fortunes-favor', 'life-vessel'],
          evolutions: won ? 1 : 0,
          evolutions_forged: won ? ['phoenix-pyre'] : [],
          fun_rating: won ? 'up' : 'down',
        },
      });
    }

    const signals = analyzePostHogForBalance(rawEvents, { mode: 'adventure' });
    expect(signals.audit.droppedByVersion).toBe(10);
    expect(signals.audit.kept).toBe(40);

    const blended = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS, posthog: signals });
    expect(blended.hasLiveData).toBe(true);
    expect(blended.auditLedger?.kept).toBe(40);
    expect(blended.auditLedger?.droppedByVersion).toBe(10);

    // Axolotl (including historical Pelican telemetry) won all 20 fights vs Orange Tabby losing 20 -> Axolotl liveMult beats Orange Tabby
    const axolotl = blended.categories.fighters.entries.find(e => e.id === 'Axolotl')!;
    const tabby = blended.categories.fighters.entries.find(e => e.id === 'Orange Tabby')!;
    expect(axolotl.fights).toBe(20);
    expect(tabby.fights).toBe(20);
    expect(axolotl.liveMult!).toBeGreaterThan(tabby.liveMult!);
    // Weakest fighter remains strictly anchored at 1.00x
    expect(blended.categories.fighters.entries[blended.categories.fighters.entries.length - 1].powerMult).toBeCloseTo(
      1.0,
      4
    );
  });

  it('supports --solo-tester mode (priorK=12, minBlendFights=3, low-N lift clamp, lower alert thresholds, and [SOLO-TESTER] banner)', () => {
    const simOnly = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS });
    const lowWeaponId = simOnly.categories.weapons.weakestId;
    const sleeperWeaponId =
      simOnly.categories.weapons.entries[simOnly.categories.weapons.entries.length - 2]?.id ?? 'echo-stone';

    const posthog: PostHogSignalsInput = {
      soloTester: true,
      weapons: [
        // 2 fights (< minBlendFights=3): live diagnostics shown, but liveWeight === 0 so 2-fight flukes do not warp ranks
        makeSignal('weapons', lowWeaponId, {
          fights: 2,
          effectiveN: 2,
          uniquePlayers: 1,
          liveLogLift: 0.9,
          credibility: 'exploratory',
        }),
        // 6 fights (< 10): priorK=12 => w = 6/18 = 1/3, liveLogLift clamped to ±0.50, triggers BOT_BLIND_SLEEPER at n>=5
        makeSignal('weapons', sleeperWeaponId, {
          fights: 6,
          effectiveN: 6,
          uniquePlayers: 1,
          liveLogLift: 0.95, // should be clamped to 0.50
          funRate: 0.95,
          funCount: 3, // triggers FUN_POWER_GAP in soloTester (minFunCount=3) if in bottom quartile
          credibility: 'emerging',
        }),
      ],
    };

    const solo = computePowerRankings({ snapshot: SNAPSHOT, analytics: ANALYTICS, posthog, soloTester: true });

    expect(solo.soloTester).toBe(true);
    expect(solo.priorK).toBe(SOLO_TESTER_PRIOR_K);
    expect(SOLO_TESTER_MIN_BLEND_FIGHTS).toBe(3);

    const ff = solo.categories.weapons.entries.find(e => e.id === lowWeaponId)!;
    const ffSim = simOnly.categories.weapons.entries.find(e => e.id === lowWeaponId)!;
    expect(ff.fights).toBe(2);
    expect(ff.liveWeight).toBe(0);
    expect(ff.rawBlendedIndex).toBeCloseTo(ffSim.rawSimIndex, 4);

    const es = solo.categories.weapons.entries.find(e => e.id === sleeperWeaponId)!;
    const esSim = simOnly.categories.weapons.entries.find(e => e.id === sleeperWeaponId)!;
    expect(es.liveWeight).toBeCloseTo(6 / (6 + 12), 4);
    // Clamped to +0.50 instead of +0.95
    expect(es.rawBlendedIndex).toBeCloseTo(esSim.rawSimIndex * Math.exp((6 / 18) * 0.5), 3);
    expect(es.alerts.some(a => a.kind === 'BOT_BLIND_SLEEPER')).toBe(true);

    const md = renderPowerRankMarkdown(solo);
    const compact = renderPowerRankCompact(solo);
    expect(md).toContain('[SOLO-TESTER]');
    expect(compact).toContain('[SOLO-TESTER]');
  });

  it('consumes the full 180-evolution schema across snapshot, analytics, and gauntlet with full-ID, short-slug, and display-name lookup', () => {
    expect(WEAPON_EVOLUTIONS).toHaveLength(180);

    const freshSnapshot: Snapshot = {};
    for (const [k, v] of Object.entries(SNAPSHOT)) {
      if (k.startsWith('weapon:')) freshSnapshot[k] = v;
    }
    for (let i = 0; i < WEAPON_EVOLUTIONS.length; i++) {
      const e = WEAPON_EVOLUTIONS[i];
      const tot = 1.12 + (i % 7) * 0.06;
      const rule = 1.04 + (i % 5) * 0.04;
      freshSnapshot[`evo:${e.id}`] = tot;
      freshSnapshot[`evo:${e.id}:ruleLift`] = rule;
    }

    const freshAnalytics: FullBalanceAtlasData = {
      ...ANALYTICS,
      version: BALANCE_ERA_MANIFEST.currentAppVersion,
      generatedAt: '2026-12-01T18:00:00.000Z',
      pairSuite: {
        ...ANALYTICS.pairSuite,
        evolutions: WEAPON_EVOLUTIONS.map((e, i) => ({
          id: e.id,
          name: e.name,
          weaponId: e.weaponId,
          variantIndex: e.slotIndex,
          conditionType: e.condition.kind,
          ratio: 1.12 + (i % 7) * 0.06,
          dead: 0,
          swing: 0.1,
          events: 12,
          survival: 1,
          ruleLift: 1.04 + (i % 5) * 0.04,
          ruleFirings: 4 + (i % 6),
          deadRules: [],
          baseDamageShare: 0.72,
          triggersPerFight: 1.5 + (i % 4) * 0.4,
          weaponOutputLift: 1.2 + (i % 9) * 0.05,
          withinWeaponRank: ((3 - (i % 3)) as 1 | 2 | 3),
        })),
      },
    };

    const existingGauntlet: GauntletReport = JSON.parse(
      fs.readFileSync(path.join(DOCS, 'balance-gauntlet.json'), 'utf8')
    );
    const templateEvo = existingGauntlet.evolutions[0];
    const freshGauntlet: GauntletReport = {
      ...existingGauntlet,
      evolutions: WEAPON_EVOLUTIONS.map((e, i) => ({
        ...templateEvo,
        id: e.id,
        name: e.name,
        weaponId: e.weaponId,
        variantIndex: e.slotIndex,
        conditionType: e.condition.kind,
        avgBotLift: 1.05 + (i % 10) * 0.04,
        humanBotLift: 1.06 + ((i + 3) % 10) * 0.04,
        spireAvgLift: 1.04 + (i % 8) * 0.04,
        spireHumanLift: 1.05 + ((i + 2) % 8) * 0.04,
        spireLift: 1.045 + (i % 8) * 0.04,
        avgMult: 1 + (i % 10) * 0.04,
        humanMult: 1 + ((i + 3) % 10) * 0.04,
        spireMult: 1 + (i % 8) * 0.04,
        humanVsAvgRatio: 1.0,
        avgTriggersPerFight: 1.4,
        humanTriggersPerFight: 1.2,
        avgWinDelta: 0.05,
        humanWinDelta: 0.05,
        byTier: {},
      })),
    };

    const report = computePowerRankings({
      snapshot: freshSnapshot,
      analytics: freshAnalytics,
      gauntlet: freshGauntlet,
    });

    expect(report.categories.evolutions.count).toBe(180);
    expect(report.hasGauntletData).toBe(true);
    expect(report.alerts.filter(a => a.kind === 'STALE_DATA')).toEqual([]);

    // Full evolution ID, short slug, display name, and snapshot-prefix lookup
    expect(evolutionShortSlug('field-stone:fertile-expanse')).toBe('fertile-expanse');
    expect(evolutionShortSlug('blast-powder')).toBeNull();
    expect(findItemInReport(report, 'field-stone:fertile-expanse')?.id).toBe('field-stone:fertile-expanse');
    expect(findItemInReport(report, 'fertile-expanse')?.id).toBe('field-stone:fertile-expanse');
    expect(findItemInReport(report, 'Fertile Expanse')?.id).toBe('field-stone:fertile-expanse');
    expect(findItemInReport(report, 'fertile expanse')?.id).toBe('field-stone:fertile-expanse');
    expect(findItemInReport(report, 'evo:field-stone:fertile-expanse')?.id).toBe('field-stone:fertile-expanse');

    // Diacritic and punctuation edge cases across the 192 evolutions
    expect(findItemInReport(report, 'deja-vu')?.id).toBe('temporal-rift:deja-vu');
    expect(findItemInReport(report, 'Déjà Vu')?.id).toBe('temporal-rift:deja-vu');
    expect(findItemInReport(report, 'Deja Vu')?.id).toBe('temporal-rift:deja-vu');
    expect(findItemInReport(report, 'doppelganger-cast')?.id).toBe('understudy:doppelganger-cast');
    expect(findItemInReport(report, 'Doppelgänger Cast')?.id).toBe('understudy:doppelganger-cast');
    expect(findItemInReport(report, 'stitch-and-mend')?.id).toBe('connector:stitch-and-mend');
    expect(findItemInReport(report, 'Stitch & Mend')?.id).toBe('connector:stitch-and-mend');
    expect(findItemInReport(report, '   ')).toBeUndefined();

    // Head-to-head comparison works with short slugs and full IDs
    const cmp = compareItems(report, 'fertile-expanse', 'blast-powder:cluster-charge');
    expect(cmp).not.toBeNull();
    expect(cmp!.category).toBe('evolutions');
    expect(cmp!.a.id).toBe('field-stone:fertile-expanse');
    expect(cmp!.b.id).toBe('blast-powder:cluster-charge');

    // Live PostHog signals match both full ID and short slug cleanly
    const liveBlended = computePowerRankings({
      snapshot: freshSnapshot,
      analytics: freshAnalytics,
      gauntlet: freshGauntlet,
      posthog: {
        evolutions: [
          makeSignal('evolutions', 'fertile-expanse', { fights: 25, effectiveN: 20, liveLogLift: 0.3 }),
          makeSignal('evolutions', 'blast-powder:cluster-charge', { fights: 30, effectiveN: 25, liveLogLift: 0.2 }),
        ],
      },
    });
    expect(findItemInReport(liveBlended, 'fertile-expanse')?.fights).toBe(25);
    expect(findItemInReport(liveBlended, 'cluster-charge')?.fights).toBe(30);

    // Gauntlet lenses anchor cleanly to 1.00x across all 192 evolutions
    for (const lens of ['gauntlet', 'gauntletHuman', 'gauntletSpire'] as const) {
      const gr = computePowerRankings({
        snapshot: freshSnapshot,
        analytics: freshAnalytics,
        gauntlet: freshGauntlet,
        lenses: { evolutions: lens },
      });
      expect(gr.categories.evolutions.count).toBe(180);
      expect(gr.categories.evolutions.entries[179].powerMult).toBeCloseTo(1.0, 4);
      expect(gr.categories.evolutions.entries[0].powerMult).toBeGreaterThan(1.0);
    }
  });

  it('accurately surfaces STALE_DATA when simAnalyticsVersion lags the current Balance Era or artifacts mix legacy/192-evo schemas', () => {
    const freshEvos = WEAPON_EVOLUTIONS.slice(0, 6).map((e, i) => ({
      id: e.id,
      name: e.name,
      weaponId: e.weaponId,
      variantIndex: e.slotIndex,
      conditionType: e.condition.kind,
      ratio: 1.15 + i * 0.05,
      dead: 0,
      swing: 0.1,
      events: 10,
      survival: 1,
      ruleLift: 1.06 + i * 0.02,
      ruleFirings: 5,
      deadRules: [],
      baseDamageShare: 0.7,
      triggersPerFight: 2,
      weaponOutputLift: 1.3,
      withinWeaponRank: ((i % 3) + 1) as 1 | 2 | 3,
    }));
    const freshSnap: Snapshot = Object.fromEntries([
      ...Object.entries(SNAPSHOT).filter(([k]) => k.startsWith('weapon:')),
      ...freshEvos.flatMap(e => [
        [`evo:${e.id}`, e.ratio],
        [`evo:${e.id}:ruleLift`, e.ruleLift],
      ]),
    ]);

    // 1. Version lagging CURRENT_BALANCE_ERA (e.g. 0.1.214 < E23 0.1.215)
    const laggingAnalytics: FullBalanceAtlasData = {
      ...ANALYTICS,
      version: '0.1.214',
      pairSuite: { ...ANALYTICS.pairSuite, evolutions: freshEvos },
    };
    const laggingReport = computePowerRankings({ snapshot: freshSnap, analytics: laggingAnalytics });
    const verAlert = laggingReport.alerts.find(a => a.kind === 'STALE_DATA' && a.category === 'global');
    expect(verAlert).toBeDefined();
    expect(verAlert!.severity).toBe('warn');
    expect(verAlert!.detail).toContain(CURRENT_BALANCE_ERA.id);
    expect(verAlert!.detail).toContain(CURRENT_BALANCE_ERA.minVersion);
    expect(renderPowerRankCompact(laggingReport)).toContain('WARN [STALE_DATA]');
    expect(renderPowerRankMarkdown(laggingReport)).toContain('sim v0.1.214');

    // 2. Fresh version but stale legacy snapshot (`recipe:*` only, 0 `evo:*`)
    const freshVersionAnalytics: FullBalanceAtlasData = {
      ...laggingAnalytics,
      version: CURRENT_BALANCE_ERA.minVersion,
    };
    const legacySnap: Snapshot = {
      ...Object.fromEntries(Object.entries(SNAPSHOT).filter(([k]) => k.startsWith('weapon:'))),
      'recipe:old-powder': 1.3,
    };
    const staleSnapReport = computePowerRankings({ snapshot: legacySnap, analytics: freshVersionAnalytics });
    expect(
      staleSnapReport.alerts.some(a => a.kind === 'STALE_DATA' && a.detail.includes('balance-snapshot.json'))
    ).toBe(true);

    // 3. Fresh version & fresh snapshot, but mismatched legacy gauntlet evolution IDs
    const existingGauntlet: GauntletReport = JSON.parse(
      fs.readFileSync(path.join(DOCS, 'balance-gauntlet.json'), 'utf8')
    );
    const legacyGauntlet: GauntletReport = {
      ...existingGauntlet,
      evolutions: [{ ...existingGauntlet.evolutions[0], id: 'old-powder' }],
    };
    const staleGauntletReport = computePowerRankings({
      snapshot: freshSnap,
      analytics: freshVersionAnalytics,
      gauntlet: legacyGauntlet,
    });
    expect(
      staleGauntletReport.alerts.some(a => a.kind === 'STALE_DATA' && a.detail.includes('balance-gauntlet.json'))
    ).toBe(true);

    // 4. All current-era & schema-aligned -> zero STALE_DATA alerts
    const cleanReport = computePowerRankings({ snapshot: freshSnap, analytics: freshVersionAnalytics });
    expect(cleanReport.alerts.filter(a => a.kind === 'STALE_DATA')).toEqual([]);
  });

  it('loads docs/balance-gauntlet.json and exposes gauntlet, gauntletHuman, and gauntletSpire 1.00x lenses plus HUMAN_DROUGHT_GAP highlights', () => {
    const gauntletPath = path.join(DOCS, 'balance-gauntlet.json');
    expect(fs.existsSync(gauntletPath)).toBe(true);
    const gauntlet: GauntletReport = JSON.parse(fs.readFileSync(gauntletPath, 'utf8'));

    for (const lens of ['gauntlet', 'gauntletHuman', 'gauntletSpire'] as const) {
      const report = computePowerRankings({
        snapshot: SNAPSHOT,
        analytics: ANALYTICS,
        gauntlet,
        lenses: { weapons: lens, evolutions: lens, fighters: lens },
      });
      expect(report.hasGauntletData).toBe(true);
      for (const cat of ['weapons', 'evolutions', 'fighters'] as const) {
        const cr = report.categories[cat];
        expect(cr.lens).toBe(lens);
        expect(cr.entries[cr.entries.length - 1].powerMult).toBeCloseTo(1.0, 4);
        expect(cr.entries[0].powerMult).toBeGreaterThan(1.0);
      }
    }

    const humanReport = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: ANALYTICS,
      gauntlet,
      lenses: { weapons: 'gauntletHuman', fighters: 'gauntletHuman' },
    });
    expect(humanReport.alerts.some(a => a.kind === 'HUMAN_DROUGHT_GAP')).toBe(true);
    const md = renderPowerRankMarkdown(humanReport, { top: 5, bottom: 3 });
    expect(md).toContain('Bot-vs-Human Gauntlet Delta Highlights');
    expect(md).toContain('Gauntlet (Hum)');
  });

  it('surfaces Raw Floor & Raw Median alongside 1.00x multipliers and emits ABSOLUTE_COLLAPSE warnings when raw lift collapses', () => {
    const collapsedEvos = WEAPON_EVOLUTIONS.slice(0, 9).map((e, i) => ({
      id: e.id,
      name: e.name,
      weaponId: e.weaponId,
      variantIndex: e.slotIndex,
      conditionType: e.condition.kind,
      // Weakest hurts player (0.70x), median is dead (1.00x) -> anchored 1.00x median looks like 1.43x!
      ratio: i === 0 ? 0.7 : 1.0 + (i % 3) * 0.01,
      dead: 0,
      swing: 0.1,
      events: 10,
      survival: 1,
      ruleLift: i === 0 ? 0.7 : 1.0,
      ruleFirings: 3,
      deadRules: [],
      baseDamageShare: 0.7,
      triggersPerFight: 1.5,
      weaponOutputLift: 1.2,
      withinWeaponRank: ((i % 3) + 1) as 1 | 2 | 3,
    }));
    const collapsedSnap: Snapshot = Object.fromEntries([
      ...Object.entries(SNAPSHOT).filter(([k]) => k.startsWith('weapon:')),
      ...collapsedEvos.flatMap(e => [
        [`evo:${e.id}`, e.ratio],
        [`evo:${e.id}:ruleLift`, e.ruleLift],
      ]),
    ]);
    const collapsedAtlas: FullBalanceAtlasData = {
      ...ANALYTICS,
      version: CURRENT_BALANCE_ERA.minVersion,
      pairSuite: { ...ANALYTICS.pairSuite, evolutions: collapsedEvos },
    };

    const collapsedReport = computePowerRankings({ snapshot: collapsedSnap, analytics: collapsedAtlas });
    const evoCat = collapsedReport.categories.evolutions;
    expect(evoCat.rawMinIndex).toBeLessThan(0.95);
    expect(evoCat.rawMedianIndex).toBeLessThan(1.05);
    expect(evoCat.rawP90Index).toBeGreaterThanOrEqual(evoCat.rawMedianIndex);
    expect(evoCat.rawMaxIndex).toBeGreaterThanOrEqual(evoCat.rawP90Index);

    const collapseAlerts = collapsedReport.alerts.filter(
      a => a.kind === 'ABSOLUTE_COLLAPSE' && a.category === 'evolutions'
    );
    expect(collapseAlerts.length).toBeGreaterThanOrEqual(2); // both floor < 0.95 AND median < 1.05!
    expect(collapseAlerts.every(a => a.severity === 'warn')).toBe(true);

    const md = renderPowerRankMarkdown(collapsedReport);
    expect(md).toContain('Raw Floor');
    expect(md).toContain('Raw Median');
    expect(md).toContain('ABSOLUTE_COLLAPSE');
    const compact = renderPowerRankCompact(collapsedReport, { top: 3, bottom: 2 });
    expect(compact).toContain('WARN [ABSOLUTE_COLLAPSE]');
    expect(compact).toContain('raw floor ×');

    // Healthy evolutions (all >= 1.15x raw) must emit ZERO evolution ABSOLUTE_COLLAPSE alerts
    const healthyEvos = collapsedEvos.map((e, i) => ({ ...e, ratio: 1.18 + i * 0.04, ruleLift: 1.12 + i * 0.03 }));
    const healthySnap: Snapshot = Object.fromEntries([
      ...Object.entries(SNAPSHOT).filter(([k]) => k.startsWith('weapon:')),
      ...healthyEvos.flatMap(e => [
        [`evo:${e.id}`, e.ratio],
        [`evo:${e.id}:ruleLift`, e.ruleLift],
      ]),
    ]);
    const healthyReport = computePowerRankings({
      snapshot: healthySnap,
      analytics: { ...collapsedAtlas, pairSuite: { ...collapsedAtlas.pairSuite, evolutions: healthyEvos } },
    });
    expect(healthyReport.categories.evolutions.rawMinIndex).toBeGreaterThanOrEqual(1.1);
    expect(healthyReport.categories.evolutions.rawMedianIndex).toBeGreaterThanOrEqual(1.2);
    expect(
      healthyReport.alerts.filter(a => a.kind === 'ABSOLUTE_COLLAPSE' && a.category === 'evolutions')
    ).toEqual([]);
  });

  it('never triggers false BOT_BLIND_SLEEPER alerts on 5 consecutive 1★ timeout ("survived") runs in solo-tester mode', () => {
    const curVer = BALANCE_ERA_MANIFEST.currentAppVersion;
    const timeoutEvents = Array.from({ length: 5 }, (_, i) => ({
      event: 'fight_ended',
      distinct_id: 'solo-player',
      timestamp: `2026-12-01T12:0${i}:00Z`,
      properties: {
        fight_id: `to-e24-${i}`,
        app_version: curVer,
        env: 'prod',
        mode: 'adventure',
        level_id: i < 3 ? '3-2' : '3-3',
        world: 3,
        fighter: 'Orange Tabby',
        outcome: 'survived',
        sets: 15,
        duration_ms: 105_000,
        dpm: 450,
        weapons: ['mending-charm', 'blast-powder', 'flint-spark'],
      },
    }));
    const sig = analyzePostHogForBalance(timeoutEvents, { mode: 'adventure', soloTester: true });
    expect(sig.weapons['mending-charm'].koRate).toBe(0);
    expect(sig.weapons['mending-charm'].timeoutRate).toBe(1);
    const report = computePowerRankings({
      snapshot: SNAPSHOT,
      analytics: ANALYTICS,
      posthog: sig,
      soloTester: true,
    });
    expect(report.alerts.filter(a => a.kind === 'BOT_BLIND_SLEEPER')).toEqual([]);
  });
});
