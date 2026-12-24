import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
BALANCE_ERAS,getMinValidVersion,nextPatchVersion,type BalanceEra
} from '@/analytics/balanceEras';
import { parseAnalyticsImportJson } from '@/analytics/dashboardEngine';
import { __enableAnalyticsForTests,analyticsEnabled } from '@/analytics/posthog';
import { loadLocalEnv } from '../scripts/lib/loadEnv';
import { makePosthogEvent,withPatchedProps } from './testUtils/coopSpireTestHarness';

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

describe('dashboardEngine parser & filter upgrades', () => {
  it('parses NDJSON and PostHog HogQL { columns, results } tabular payloads with dedup & fight_rated folding', () => {
    const ndjson = [
      JSON.stringify({ event: 'fight_ended', distinct_id: 'u1', timestamp: '2026-11-21T18:00:00.000Z', properties: { fight_id: 'nd-1', app_version: '0.1.164', env: 'prod', mode: 'adventure', level_id: '2-1', outcome: 'won', sets: 10, duration_ms: 45_000, weapons: ['blast-powder'] } }),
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
});

describe('soloTester mode, E2E bot suppression & loadLocalEnv', () => {

  it('loads .env.local before .env without overriding existing process.env vars', () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'trioevo-env-test-'));
    const keys = ['TRIOEVO_TEST_A', 'TRIOEVO_TEST_B', 'TRIOEVO_TEST_C', 'TRIOEVO_TEST_D'];
    const saved = Object.fromEntries(keys.map(k => [k, process.env[k]]));
    for (const k of keys) delete process.env[k];
    try {
      process.env.TRIOEVO_TEST_A = 'from-shell';
      fs.writeFileSync(path.join(tmpDir, '.env.local'), ['# comment line', 'TRIOEVO_TEST_A=from-local', 'export TRIOEVO_TEST_B="quoted value" # trailing comment', "TRIOEVO_TEST_C='single-quoted'"].join('\n'), 'utf8');
      fs.writeFileSync(path.join(tmpDir, '.env'), ['TRIOEVO_TEST_B=from-env', 'TRIOEVO_TEST_D=fallback-val # inline note'].join('\n'), 'utf8');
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
