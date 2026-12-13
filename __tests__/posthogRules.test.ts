import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
  BALANCE_ERAS, CURRENT_BALANCE_ERA, getMinValidVersion, nextPatchVersion, type BalanceEra,
} from '@/analytics/balanceEras';
import { analyzeFights, generateSimulatedCohort, parseAnalyticsImportJson } from '@/analytics/dashboardEngine';
import { __enableAnalyticsForTests, analyticsEnabled } from '@/analytics/posthog';
import { POSTHOG_DASHBOARDS } from '@/analytics/posthogDashboards';
import {
  analyzePostHogForBalance, buildHogqlBalanceHygieneWhere, buildHogqlVersionClause,
  classifyCredibility, filterFightEvents, isLikelyE2eBotFight,
} from '@/analytics/posthogRules';
import { loadLocalEnv } from '../scripts/lib/loadEnv';
import { BALANCE_SELECT_COLUMNS, parseRowToEvent } from '../scripts/lib/posthogFetch';
import { makePosthogEvent, withPatchedProps } from './testUtils/coopSpireTestHarness';

const CURRENT_ADV_MIN = getMinValidVersion('all', undefined, 'adventure');
const NEXT_PATCH_VER = nextPatchVersion(CURRENT_ADV_MIN);

const makeEvent = (overrides: Record<string, unknown> = {}, topOverrides: Record<string, unknown> = {}) =>
  makePosthogEvent({ app_version: CURRENT_ADV_MIN, ...overrides }, topOverrides);

const makeRated = (fightId: string, funRating: 'up' | 'down', funTags: string[], timestamp = '2026-11-21T18:05:00.000Z') => ({
  event: 'fight_rated', distinct_id: 'player-1', timestamp,
  properties: { fight_id: fightId, fun_rating: funRating, fun_tags: funTags },
});

const makeChronoPatchEras = (commit: string, summary: string): BalanceEra[] => [
  ...BALANCE_ERAS,
  { id: `E${BALANCE_ERAS.length}`, minVersion: NEXT_PATCH_VER, date: '2026-11-22', commit, summary, scope: 'item', invalidated: { weapons: ['chrono-shard'] } },
];

describe('posthogRules filtering, hygiene & audit ledger', () => {
  it('enforces version, env, mode, practice, bug_in_game, short, coached, dedup & fight_rated folding', () => {
    const events: Record<string, unknown>[] = [
      makeEvent({ fight_id: 'f-valid-1', weapons: ['blast-powder-rare', 'flint-spark'], fun_rating: null, fun_tags: [] }),
      makeEvent({ fight_id: 'f-valid-1', weapons: ['blast-powder-rare', 'flint-spark'], fun_rating: null }, { timestamp: '2026-11-21T18:00:05.000Z' }),
      makeRated('f-valid-1', 'up', ['great_build']),
      makeEvent({ fight_id: 'f-stale', app_version: '0.1.163' }),
      makeEvent({ fight_id: 'f-lex-stale', app_version: '0.1.99' }),
      makeEvent({ fight_id: 'f-dev', env: 'dev' }),
      makeEvent({ fight_id: 'f-spire', mode: 'spire', level_id: 'spire-1-1' }),
      makeEvent({ fight_id: 'f-practice', practice: true, outcome: 'practice' }),
      makeEvent({ fight_id: 'f-bug', fun_tags: [] }),
      makeRated('f-bug', 'down', ['bug_in_game'], '2026-11-21T18:06:00.000Z'),
      makeEvent({ fight_id: 'f-short-sets', outcome: 'left', sets: 2, duration_ms: 40_000 }),
      makeEvent({ fight_id: 'f-short-dur', outcome: 'lost', sets: 5, duration_ms: 8_000 }),
      makeEvent({ fight_id: 'f-tut', level_id: '1-1', world: 1 }),
      makeEvent({ fight_id: 'f-coached', level_id: '1-3', sets: 8, helped_sets: 5 }),
      makeEvent({ fight_id: 'f-tailwind', tailwindActive: true }),
    ];

    const { fights, audit } = filterFightEvents(events, { mode: 'adventure', eraId: 'current' });
    expect(fights).toHaveLength(1);
    expect(fights[0]).toMatchObject({ fightId: 'f-valid-1', weapons: ['blast-powder', 'flint-spark'], funRating: 'up', funTags: ['great_build'] });
    expect(audit).toMatchObject({
      deduped: 1, ratedFolds: 2, kept: 1, droppedByVersion: 2, droppedByEnv: 1, droppedByMode: 1,
      droppedByPractice: 1, droppedByTailwind: 1, droppedByE2eBot: 0, droppedByBug: 1, droppedByShort: 2,
      droppedByCoached: 2, activeMinVersion: CURRENT_ADV_MIN,
    });
  });

  it('keeps short outcome="won" blowouts while dropping short non-wins and excludes tailwindActive runs', () => {
    const events: Record<string, unknown>[] = [
      makeEvent({ fight_id: 'f-blowout-win', level_id: '2-9P', outcome: 'won', sets: 2, duration_ms: 9_750, damage: 3311, dpm: 20_375, cauldronWager: 2, tailwindActive: false }),
      makeEvent({ fight_id: 'f-fast-win-snake', level_id: '1-3', outcome: 'won', sets: 3, duration_ms: 6_000, cauldron_wager: '1' }),
      makeEvent({ fight_id: 'f-short-left', outcome: 'left', sets: 2, duration_ms: 9_750 }),
      makeEvent({ fight_id: 'f-short-lost', outcome: 'lost', sets: 2, duration_ms: 8_000 }),
      makeEvent({ fight_id: 'f-tw-camel', outcome: 'won', tailwindActive: true }),
      makeEvent({ fight_id: 'f-tw-snake', outcome: 'won', tailwind_active: 'true' }),
    ];

    const { fights, audit } = filterFightEvents(events, { mode: 'adventure', eraId: 'current' });
    expect(fights.map(f => f.fightId)).toEqual(['f-blowout-win', 'f-fast-win-snake']);
    expect(fights[0]).toMatchObject({ cauldronWager: 2, tailwindActive: false });
    expect(fights[1].cauldronWager).toBe(1);
    expect(audit).toMatchObject({ droppedByShort: 2, droppedByTailwind: 2 });

    const imported = parseAnalyticsImportJson(JSON.stringify(events));
    expect(imported.error).toBeUndefined();
    expect(imported.rows).toHaveLength(6);
    expect(imported.rows.find(r => r.fightId === 'f-blowout-win')?.cauldronWager).toBe(2);
    expect(imported.rows.find(r => r.fightId === 'f-fast-win-snake')?.cauldronWager).toBe(1);
    expect(imported.rows.find(r => r.fightId === 'f-tw-snake')?.tailwindActive).toBe(true);

    const report = analyzeFights(imported.rows, { eraScope: 'current', modeFilter: 'adventure', hygiene: 'prod_clean' });
    expect(report.totalFights).toBe(2);
    expect(report.filterAudit).toMatchObject({ droppedByShort: 2, droppedByTailwind: 2 });
  });

  it('applies per-item minValidVersion so only updated items discard pre-patch data', () => {
    const customEras = makeChronoPatchEras('abc1234', 'Tweak chrono-shard only');
    const events = Array.from({ length: 6 }, (_, i) => [
      makeEvent({ fight_id: `vpre-${i}`, app_version: CURRENT_ADV_MIN, weapons: ['blast-powder', 'chrono-shard'], outcome: 'lost' }, { distinct_id: `p-${i}` }),
      makeEvent({ fight_id: `vpost-${i}`, app_version: NEXT_PATCH_VER, weapons: ['blast-powder', 'chrono-shard'], outcome: 'won' }, { distinct_id: `p-${i + 10}` }),
    ]).flat();

    const signals = analyzePostHogForBalance(events, { mode: 'adventure', eraId: 'current', eras: customEras, usePerItemMinVersion: true });
    expect(signals.weapons['blast-powder']).toMatchObject({ validSince: CURRENT_ADV_MIN, fights: 12 });
    expect(signals.weapons['chrono-shard']).toMatchObject({ validSince: NEXT_PATCH_VER, fights: 6, winRate: 1 });
  });

  it('caps single-player dominance, controls evolution survivorship, and debiases co-occurrence via Ridge', () => {
    const spamEvents = Array.from({ length: 60 }, (_, i) => makeEvent({ fight_id: `spam-${i}`, weapons: ['war-drum'] }, { distinct_id: 'one-grinder' }));
    expect(analyzePostHogForBalance(spamEvents, { mode: 'adventure' }).weapons['war-drum']).toMatchObject({ uniquePlayers: 1, credibility: 'exploratory' });
    expect([classifyCredibility(60, 12), classifyCredibility(20, 6), classifyCredibility(0, 0)]).toEqual(['credible', 'emerging', 'sim_only']);

    const events = Array.from({ length: 120 }, (_, i) => {
      const hasCarry = i % 2 === 0;
      const hasPassenger = (hasCarry && i % 4 !== 0) || (!hasCarry && i % 8 === 1);
      const weapons = hasPassenger ? [hasCarry ? 'carry-sword' : 'weak-twig', 'passenger-charm'] : [hasCarry ? 'carry-sword' : 'weak-twig'];
      const won = hasCarry ? i % 10 !== 0 : i % 5 === 0;
      const forged = i < 60;
      const isStrongEvo = forged && i % 2 === 0;
      const outcome = forged ? (isStrongEvo ? (i % 20 !== 0 ? 'won' : 'lost') : i % 4 === 0 ? 'won' : 'lost') : won ? 'won' : 'lost';
      return makeEvent({
        fight_id: `ridge-${i}`, level_id: i % 3 === 0 ? '3-2' : '2-4', weapons, outcome,
        dpm: forged ? (isStrongEvo ? 260 : 120) : hasCarry ? 220 : 80,
        evolutions: forged ? 1 : 0, evolutions_forged: forged ? [isStrongEvo ? 'strong-evo' : 'weak-evo'] : [],
        fighter: i % 2 === 0 ? 'Corgi' : 'Badger',
      }, { distinct_id: `player-${i % 24}` });
    });

    const sig = analyzePostHogForBalance(events, { mode: 'adventure' });
    expect(sig).toMatchObject({ ridgeUsed: true, decidedFights: 120, evolutionCohortFights: 60 });
    const { 'carry-sword': carry, 'passenger-charm': passenger, 'weak-twig': weak } = sig.weapons;
    expect(carry.ridgeWinDelta).not.toBeNull();
    expect(carry.liveLogLift).toBeGreaterThan(passenger.liveLogLift);
    expect(carry.liveLogLift).toBeGreaterThan(weak.liveLogLift);
    expect(Math.abs(passenger.ridgeWinDelta ?? 1)).toBeLessThan(Math.abs(carry.ridgeWinDelta ?? 0));
    expect(sig.evolutions['strong-evo'].adjustedWinDelta!).toBeGreaterThan(0);
    expect(sig.evolutions['weak-evo'].adjustedWinDelta!).toBeLessThan(0);
  });

  it('tracks equipped_evolutions, peak_base_damage, synergy_score_total, and per-weapon evolution triggerRate', () => {
    const events = Array.from({ length: 10 }, (_, i) => {
      const triggered = i < 6;
      return makeEvent({
        fight_id: `evo-rate-${i}`, weapons: ['blast-powder', 'flint-spark'],
        equipped_evolutions: ['blast-powder:cluster-charge', 'flint-spark:cinder-trail'],
        evolutions: triggered ? 1 : 0, weapon_evos_triggered: triggered ? 1 : 0,
        evolutions_forged: triggered ? ['blast-powder:cluster-charge'] : [],
        peak_base_damage: 42 + i * 3, synergy_score_total: 120 + i * 10, outcome: triggered ? 'won' : 'lost',
      }, { distinct_id: `evo-p-${i}` });
    });

    const { fights } = filterFightEvents(events, { mode: 'adventure', eraId: 'current' });
    expect(fights).toHaveLength(10);
    expect(fights[0]).toMatchObject({
      equippedEvolutions: { 'blast-powder': 'blast-powder:cluster-charge', 'flint-spark': 'flint-spark:cinder-trail' },
      peakBaseDamage: 42, synergyScoreTotal: 120,
    });
    const sig = analyzePostHogForBalance(events, { mode: 'adventure', eraId: 'current' });
    expect(sig.evolutions['blast-powder:cluster-charge']?.fights).toBe(6);
    expect(sig.evolutions['blast-powder:cluster-charge']?.triggerRate).toBeCloseTo(0.6, 2);
  });

  it('builds safe HogQL numeric semver and balance hygiene SQL clauses', () => {
    const verSql = buildHogqlVersionClause('0.1.164');
    for (const s of ['>= 1164', 'splitByChar', 'arrayElement']) expect(verSql).toContain(s);

    const whereSql = buildHogqlBalanceHygieneWhere({ mode: 'adventure', minVersion: '0.1.164', decidedOnly: true });
    expect(whereSql).not.toContain('toBool(');
    for (const s of [
      "event = 'fight_ended'", "= 'prod'", "= 'adventure'", 'tailwindActive', 'tailwind_active',
      "= 'won' OR (", 'bug_in_game', "!= '1-1'", 'helped_sets', "IN ('won', 'survived', 'lost')",
    ]) expect(whereSql).toContain(s);

    expect(BALANCE_SELECT_COLUMNS).not.toContain('toBool(');
    for (const col of [
      'equipped_evolutions', 'weapon_evos_triggered', 'peak_base_damage', 'synergy_score_total',
      'biggest_hit', 'triggered_damage', 'cauldronWager', 'tailwindActive',
    ]) expect(BALANCE_SELECT_COLUMNS).toContain(`AS ${col}`);

    const parsedFetched = parseRowToEvent(
      ['uuid', 'event', 'distinct_id', 'timestamp', 'fight_id', 'app_version', 'env', 'mode', 'level_id', 'outcome', 'sets', 'duration_ms', 'weapons', 'evolutions', 'evolutions_forged', 'equipped_evolutions', 'weapon_evos_triggered', 'peak_base_damage', 'synergy_score_total', 'biggest_hit', 'triggered_damage', 'cauldronWager', 'tailwindActive'],
      ['u-1', 'fight_ended', 'p-fetch', '2026-12-01T10:00:00.000Z', 'f-fetch-1', CURRENT_ADV_MIN, 'prod', 'adventure', '2-8', 'won', 6, 30_000, '["blast-powder"]', 1, '["blast-powder:cluster-charge"]', '{"blast-powder":"blast-powder:cluster-charge"}', '{"blast-powder":1}', 180, 45, 920, 600, 2, 0],
    );
    expect(parsedFetched.properties).toMatchObject({
      equipped_evolutions: { 'blast-powder': 'blast-powder:cluster-charge' }, weapon_evos_triggered: { 'blast-powder': 1 },
      peak_base_damage: 180, synergy_score_total: 45, biggest_hit: 920, triggered_damage: 600, cauldronWager: 2, tailwindActive: false,
    });
    expect(analyzePostHogForBalance([parsedFetched], { mode: 'adventure', eraId: 'current' }).evolutions['blast-powder:cluster-charge']?.triggerRate).toBe(1);

    for (const tile of POSTHOG_DASHBOARDS.flatMap(d => d.tiles)) {
      for (const bad of ['toBool(', 'toInt32OrZero(', 'toInt32OrNull(']) expect(tile.hogql).not.toContain(bad);
      expect(tile.hogql).not.toMatch(/\bOFFSET\b/i);
      expect(tile.hogql).not.toMatch(/avgIf\(log\(toFloat64/);
      const arrayJoinIdx = tile.hogql.lastIndexOf('ARRAY JOIN');
      const leftJoinIdx = tile.hogql.lastIndexOf('LEFT JOIN');
      if (arrayJoinIdx >= 0 && leftJoinIdx >= 0 && !tile.hogql.includes('WITH offers')) expect(leftJoinIdx).toBeLessThan(arrayJoinIdx);
      expect(tile.hogql).not.toMatch(/trim\(BOTH '"' FROM (\w+)\) AS \1\b/);
    }

    const rootDir = path.resolve(__dirname, '..');
    for (const rel of ['src/analytics/posthogDashboards.ts', 'src/analytics/posthogRules.ts', 'scripts/lib/posthogFetch.ts']) {
      const src = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      expect(src).not.toContain('toInt32OrZero(');
      expect(src).not.toContain('toInt32OrNull(');
      if (rel === 'scripts/lib/posthogFetch.ts') expect(src).not.toMatch(/^\s*OFFSET\s+/m);
    }
  });

  it('enforces exact <=25% maxPlayerWeightShare via iterative water-filling', () => {
    const events = [
      ...Array.from({ length: 100 }, (_, i) => makeEvent({ fight_id: `grinder-${i}`, weapons: ['war-drum'], outcome: 'won', dpm: 200 }, { distinct_id: 'grinder' })),
      ...Array.from({ length: 4 }, (_, i) => makeEvent({ fight_id: `casual-${i}`, weapons: ['war-drum'], outcome: 'lost', dpm: 100 }, { distinct_id: `casual-${i}` })),
    ];
    const drum = analyzePostHogForBalance(events, { mode: 'adventure', maxPlayerWeightShare: 0.25 }).weapons['war-drum'];
    expect(drum).toMatchObject({ uniquePlayers: 5, fights: 104 });
    expect(drum.winRate).toBeCloseTo(0.25, 3);
  });

  it('preserves historical items under --era all / explicit eraId and isolates pre-patch Ridge features', () => {
    const e5Events = Array.from({ length: 10 }, (_, i) => makeEvent({
      fight_id: `e5-${i}`, app_version: '0.1.154', weapons: ['blast-powder', 'flint-spark'], fighter: 'Badger',
      evolutions: 1, evolutions_forged: ['phoenix-pyre'], outcome: i < 7 ? 'won' : 'lost',
    }, { distinct_id: `hist-p-${i}` }));

    const allEraSig = analyzePostHogForBalance(e5Events, { mode: 'adventure', eraId: 'all' });
    expect([allEraSig.audit.kept, allEraSig.weapons['blast-powder']?.fights, allEraSig.fighters.Panda?.fights, allEraSig.evolutions['phoenix-pyre']?.fights]).toEqual([10, 10, 10, 10]);

    const e5Sig = analyzePostHogForBalance(e5Events, { mode: 'adventure', eraId: 'E5' });
    expect([e5Sig.audit.kept, e5Sig.weapons['blast-powder']?.fights]).toEqual([10, 10]);

    const customEras = makeChronoPatchEras('testridge', 'Huge buff to chrono-shard');
    const mixed = [
      ...Array.from({ length: 60 }, (_, i) => {
        const c = i < 30;
        return makeEvent({ fight_id: `pre-${i}`, app_version: CURRENT_ADV_MIN, weapons: c ? ['chrono-shard', 'blast-powder'] : ['blast-powder', 'flint-spark'], outcome: c ? 'lost' : 'won', dpm: c ? 60 : 180 }, { distinct_id: `p-${i % 20}` });
      }),
      ...Array.from({ length: 40 }, (_, i) => {
        const c = i < 20;
        return makeEvent({ fight_id: `post-${i}`, app_version: NEXT_PATCH_VER, weapons: c ? ['chrono-shard', 'blast-powder'] : ['blast-powder', 'flint-spark'], outcome: c ? 'won' : 'lost', dpm: c ? 240 : 100 }, { distinct_id: `p-${i % 20}` });
      }),
    ];
    const ridgeSig = analyzePostHogForBalance(mixed, { mode: 'adventure', eraId: 'current', eras: customEras });
    expect(ridgeSig.ridgeUsed).toBe(true);
    expect(ridgeSig.weapons['chrono-shard']).toMatchObject({ fights: 20, winRate: 1 });
    expect(ridgeSig.weapons['chrono-shard'].ridgeWinDelta!).toBeGreaterThan(0.15);
  });

  it('splits outcome="won" (koRate) from outcome="survived" (1★ timeoutRate) so 1★ timeouts NEVER inflate live lift or trigger false BOT_BLIND_SLEEPER', () => {
    const timeoutEvents = Array.from({ length: 5 }, (_, i) => makeEvent(
      { fight_id: `to-${i}`, level_id: '3-2', world: 3, outcome: 'survived', dpm: 500, weapons: ['blast-powder', 'flint-spark'] }, { distinct_id: 'solo-user' },
    ));
    const bp = analyzePostHogForBalance(timeoutEvents, { mode: 'adventure', soloTester: true }).weapons['blast-powder'];
    expect(bp).toMatchObject({ fights: 5, koRate: 0, winRate: 0, clearRate: 1, timeoutRate: 1, adjustedKoDelta: 0, adjustedWinDelta: 0 });
    expect(bp.liveLogLift).toBeCloseTo(0, 3);

    const mixed = Array.from({ length: 12 }, (_, i) => [
      makeEvent({ fight_id: `mix-ko-${i}`, level_id: '3-3', world: 3, outcome: 'won', dpm: 900, weapons: ['blast-powder'] }, { distinct_id: `p-${i % 6}` }),
      makeEvent({ fight_id: `mix-surv-${i}`, level_id: '3-3', world: 3, outcome: 'survived', dpm: 450, weapons: ['mending-charm'] }, { distinct_id: `p-${(i + 3) % 6}` }),
    ]).flat();
    const mixSig = analyzePostHogForBalance(mixed, { mode: 'adventure' });
    expect(mixSig.weapons['blast-powder']).toMatchObject({ koRate: 1, timeoutRate: 0 });
    expect(mixSig.weapons['blast-powder'].adjustedKoDelta!).toBeGreaterThan(0.4);
    expect(mixSig.weapons['mending-charm']).toMatchObject({ koRate: 0, clearRate: 1, timeoutRate: 1 });
    expect(mixSig.weapons['mending-charm'].adjustedKoDelta!).toBeLessThan(-0.4);
    expect(mixSig.weapons['mending-charm'].liveLogLift).toBeLessThan(0);

    const balanceDash = POSTHOG_DASHBOARDS.find(d => d.id === 'nshapes-meta-balance')!;
    for (const tileId of ['balance-weapon-simpson', 'balance-fighter-parity', 'balance-evolutions']) {
      const tile = balanceDash.tiles.find(t => t.id === tileId)!;
      for (const s of ["properties.outcome = 'won'", "properties.outcome = 'survived'", 'timeout_1star_pct', 'adj_ko_delta_pct']) expect(tile.hogql).toContain(s);
      expect(tile.hogql).not.toContain('lvl_win_rate');
    }
  });
});

describe('dashboardEngine parser & filter upgrades', () => {
  it('parses NDJSON and PostHog HogQL { columns, results } tabular payloads with dedup & fight_rated folding', () => {
    const ndjson = [
      JSON.stringify({ event: 'fight_ended', distinct_id: 'u1', timestamp: '2026-11-21T18:00:00.000Z', properties: { fight_id: 'nd-1', app_version: '0.1.164', env: 'prod', mode: 'adventure', level_id: '2-1', outcome: 'won', sets: 10, duration_ms: 45_000, weapons: ['blast-powder-rare'] } }),
      JSON.stringify(makeRated('nd-1', 'up', ['close_call'], '2026-11-21T18:02:00.000Z')),
    ].join('\n');

    const parsedNd = parseAnalyticsImportJson(ndjson);
    expect(parsedNd.error).toBeUndefined();
    expect(parsedNd.rows).toHaveLength(1);
    expect(parsedNd.rows[0]).toMatchObject({ appVersion: '0.1.164', env: 'prod', weapons: ['blast-powder'], funRating: 'up', funTags: ['close_call'] });

    const parsedHq = parseAnalyticsImportJson(JSON.stringify({
      columns: ['event', 'distinct_id', 'timestamp', 'fight_id', 'app_version', 'env', 'mode', 'level_id', 'outcome', 'sets', 'duration_ms', 'weapons'],
      results: [['fight_ended', 'u2', '2026-11-21T19:00:00.000Z', 'hq-1', '0.1.164', 'prod', 'spire', 'spire-1-2', 'won', 9, 60000, '["flint-spark"]']],
    }));
    expect(parsedHq.error).toBeUndefined();
    expect(parsedHq.rows).toHaveLength(1);
    expect(parsedHq.rows[0]).toMatchObject({ fightId: 'hq-1', mode: 'spire', weapons: ['flint-spark'] });
  });

  it('produces valid current-era prod rows in generateSimulatedCohort and audits filters accurately', () => {
    const simRows = generateSimulatedCohort(20261115, 30);
    expect(simRows.every(r => r.appVersion === CURRENT_BALANCE_ERA.minVersion && r.env === 'prod')).toBe(true);

    const reportClean = analyzeFights(simRows, { eraScope: 'current', modeFilter: 'adventure', hygiene: 'prod_clean' });
    expect(reportClean.filterAudit).toMatchObject({ activeMinVersion: CURRENT_ADV_MIN, droppedByVersion: 0 });
    expect(reportClean.filterAudit.droppedByCoached).toBeGreaterThan(0);
    expect(reportClean.totalFights).toBe(reportClean.filterAudit.keptCount);

    const liveSignals = analyzePostHogForBalance(simRows as unknown as Record<string, unknown>[], { mode: 'adventure', eraId: 'current' });
    expect(liveSignals.audit.kept).toBeGreaterThan(50);
    expect(Object.keys(liveSignals.weapons).length).toBeGreaterThan(0);
  });
});

describe('soloTester mode, E2E bot suppression & loadLocalEnv', () => {
  it('enforces uniform weights, player-count-free credibility tiers, low-N lift clamp, and E2E bot filtering', () => {
    for (const [n, p, tier] of [[0, 0, 'sim_only'], [1, 1, 'exploratory'], [2, 1, 'exploratory'], [3, 1, 'emerging'], [9, 1, 'emerging'], [10, 1, 'credible']] as const) {
      expect(classifyCredibility(n, p, true)).toBe(tier);
    }
    expect([
      isLikelyE2eBotFight({ env: 'dev', medianFindMs: 1250, maxDroughtMs: 1250, mistakes: 0 }),
      isLikelyE2eBotFight({ env: 'dev', medianFindMs: 3500, maxDroughtMs: 12000, mistakes: 0 }),
      isLikelyE2eBotFight({ env: 'prod', medianFindMs: 1250, maxDroughtMs: 1250, mistakes: 0 }),
    ]).toEqual([true, false, false]);

    const mixedEnv = [
      makeEvent({ fight_id: 'prod-1', env: 'prod', median_find_ms: 3500, max_drought_ms: 11000 }),
      makeEvent({ fight_id: 'dev-bot', env: 'dev', median_find_ms: 1250, max_drought_ms: 1250, mistakes: 0 }),
      makeEvent({ fight_id: 'dev-human', env: 'dev', median_find_ms: 3600, max_drought_ms: 12500, mistakes: 1 }),
    ];
    expect(filterFightEvents(mixedEnv, { mode: 'adventure', soloTester: true }).audit).toMatchObject({ kept: 1, droppedByEnv: 2, droppedByE2eBot: 0 });
    const withDev = filterFightEvents(mixedEnv, { mode: 'adventure', soloTester: true, includeDev: true });
    expect(withDev.audit).toMatchObject({ kept: 2, droppedByE2eBot: 1 });
    expect(withDev.fights.map(f => f.fightId).sort()).toEqual(['dev-human', 'prod-1']);

    const soloEvents = [
      ...Array.from({ length: 20 }, (_, i) => makeEvent({ fight_id: `base-${i}`, weapons: ['field-stone'], outcome: 'lost', dpm: 80 }, { distinct_id: 'nathan-desktop' })),
      ...Array.from({ length: 4 }, (_, i) => makeEvent({ fight_id: `low-${i}`, weapons: ['clarity-lens'], outcome: 'won', dpm: 600 }, { distinct_id: i < 3 ? 'nathan-desktop' : 'nathan-mobile' })),
      ...Array.from({ length: 12 }, (_, i) => makeEvent({ fight_id: `high-${i}`, weapons: ['blast-powder'], outcome: 'won', dpm: 600 }, { distinct_id: i < 10 ? 'nathan-desktop' : 'nathan-mobile' })),
    ];
    const soloSig = analyzePostHogForBalance(soloEvents, { mode: 'adventure', soloTester: true });
    expect(soloSig.soloTester).toBe(true);
    expect(soloSig.weapons['clarity-lens']).toMatchObject({ effectiveN: 4, credibility: 'emerging' });
    expect(soloSig.weapons['clarity-lens'].liveLogLift).toBeLessThanOrEqual(0.5);
    expect(soloSig.weapons['blast-powder']).toMatchObject({ effectiveN: 12, credibility: 'credible' });
    expect(soloSig.weapons['blast-powder'].liveLogLift).toBeGreaterThan(0.5);
    expect(soloSig.weapons['blast-powder'].liveLogLift).toBeLessThanOrEqual(0.8);
  });

  it('loads .env.local before .env without overriding existing process.env vars', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nshapes-env-test-'));
    const keys = ['NSHAPES_TEST_A', 'NSHAPES_TEST_B', 'NSHAPES_TEST_C', 'NSHAPES_TEST_D'];
    const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
    try {
      process.env.NSHAPES_TEST_A = 'from-shell';
      fs.writeFileSync(path.join(tmpDir, '.env.local'), ['# comment line', 'NSHAPES_TEST_A=from-local', 'export NSHAPES_TEST_B="quoted value" # trailing comment', "NSHAPES_TEST_C='single-quoted'"].join('\n'), 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.env'), ['NSHAPES_TEST_B=from-env', 'NSHAPES_TEST_D=fallback-val # inline note'].join('\n'), 'utf8');
      loadLocalEnv(tmpDir);
      expect(keys.map(k => process.env[k])).toEqual(['from-shell', 'quoted value', 'single-quoted', 'fallback-val']);
    } finally {
      for (const k of keys) { if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; }
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });

  it('suppresses PostHog capture when navigator.webdriver is true (Playwright E2E guard)', async () => {
    __enableAnalyticsForTests();
    await withPatchedProps(globalThis, { navigator: { webdriver: true } }, () => { expect(analyticsEnabled()).toBe(false); });
    await withPatchedProps(globalThis, { navigator: { webdriver: false } }, () => { expect(analyticsEnabled()).toBe(true); });
  });
});
