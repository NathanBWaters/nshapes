import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import {
BALANCE_ERAS,getMinValidVersion,nextPatchVersion,type BalanceEra
} from '@/analytics/balanceEras';
import { WATCHED_ENGINE_FILES } from '@/analytics/balanceFingerprints';
import { parseAnalyticsImportJson } from '@/analytics/dashboardEngine';
import { __enableAnalyticsForTests,analyticsEnabled } from '@/analytics/posthog';
import { POSTHOG_DASHBOARDS } from '@/analytics/posthogDashboards';
import { buildHogqlBalanceHygieneWhere } from '@/analytics/posthogRules';
import { loadLocalEnv } from '../scripts/lib/loadEnv';
import { BALANCE_SELECT_COLUMNS, parseRowToEvent } from '../scripts/lib/posthogFetch';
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

describe('Gate D PostHog fetch deserialization, HogQL guardrails, solo/coop stratification & fingerprints', () => {
  it('deserializes all Gate D OBJECT_PROPS and ARRAY_PROPS cleanly on both populated and legacy rows', () => {
    const objectCols = [
      'lab_shop_offers',
      'lab_shop_funnel',
      'lab_shop_log',
      'lab_post_shop_log',
      'lab_evolved_branches',
      'lab_source_damage',
      'lab_archetype_shares',
      'lab_deck_mods',
      'lab_coop_context',
    ];
    const arrayCols = [
      'weapons',
      'evolutions',
      'lab_relics',
      'lab_evolved_weapons',
      'lab_evolved_branch_list',
      'lab_unions_forged',
      'lab_active_dares',
      'lab_unlocked_item_ids',
      'lab_shop_offered_items',
      'lab_shop_offered_affordable',
      'lab_shop_bought_items',
      'lab_shop_skipped_items',
      'lab_shop_skipped_affordable',
      'lab_shop_locked_items',
      'lab_chest_offered_items',
      'lab_top_chain_sources',
      'fun_tags',
    ];

    for (const col of [
      ...objectCols, ...arrayCols,
      'lab_primary_archetype', 'lab_shop_whiff_shops', 'lab_retries_used', 'lab_floor_attempt',
      'lab_shop_arch_offer_rate', 'lab_coop_dmg_share', 'lab_chest_picked_item', 'lab_chest_skipped',
      'lab_is_first_run',
    ]) {
      expect(BALANCE_SELECT_COLUMNS).toContain(`AS ${col}`);
    }
    expect(BALANCE_SELECT_COLUMNS).not.toMatch(/toInt32OrZero|toInt32OrNull|\bOFFSET\b|toBool\(/i);

    const columns = [
      'uuid', 'event', 'distinct_id', 'timestamp', 'session_id', 'mode',
      'lab_primary_archetype', 'lab_shop_whiff_shops', 'lab_retries_used', 'lab_floor_attempt',
      'lab_shop_arch_offer_rate', 'lab_coop_dmg_share', 'lab_is_coop', 'lab_is_first_run', 'lab_chest_picked_item', 'lab_chest_skipped',
      ...arrayCols,
      ...objectCols,
    ];

    const populatedRow = [
      'u-1', 'fight_ended', 'player-1', '2026-12-28T20:00:00Z', 'sess-1', 'lab',
      'marks', 1, 0, 1, 0.42, 0.53, 'true', 'true', 'pinata', 'false',
      '["magnet","crossbow-sight"]', '["magnet"]', '["mark-dominion"]', '["magnet"]',
      '["magnet:A"]', '["union-bounty-corral"]', '["tight_box_vow"]', '["nine-lives","black-market"]',
      '["mark-dominion","coupon-clip"]', '["mark-dominion","coupon-clip"]', '["mark-dominion"]',
      '["coupon-clip"]', '["coupon-clip"]', '[]', '["pinata","magnet"]',
      '["weapon:magnet×5"]', '["great_build"]',
      '{"lastShop":["mark-dominion"],"lastChest":["pinata"],"offeredRunItems":["mark-dominion"]}',
      '{"visits":2,"offersSeen":8,"archOffersSeen":3,"nonSigRelicsSeen":4,"craftsSeen":2,"buys":3,"archBuys":2,"rerolls":1,"freeRerolls":0,"whiffShops":0,"chestsOpened":1}',
      '{"forFloor":2,"coinsIn":40,"coinsOut":20,"rolls":[],"actions":[]}',
      '{"forFloor":3,"coinsIn":50,"coinsOut":50,"rolls":[],"actions":[],"leftInShop":true}',
      '{"magnet":"A"}',
      '{"weapon:magnet":420,"board":180}',
      '{"marks":0.7,"base":0.3}',
      '{"size":76,"trimmed":5,"glass":3,"gold":2,"holo":4,"steel":0,"sticky":1,"wilds":1,"retriggers":1,"popOffs":2,"bolts":27,"orange":27,"echoWells":1,"peakBoardMarks":4}',
      '{"isCoop":true,"partySize":2,"personalDmgShare":0.53,"partnerHeroes":["Chill Capybara"],"retriesUsed":0}',
    ];

    const parsedPop = parseRowToEvent(columns, populatedRow);
    const props = parsedPop.properties as Record<string, unknown>;
    expect(props.lab_is_coop).toBe(true);
    expect(props.lab_is_first_run).toBe(true);
    expect(props.lab_unlocked_item_ids).toEqual(['nine-lives', 'black-market']);
    expect(props.lab_floor_attempt).toBe(1);
    expect(props.lab_chest_picked_item).toBe('pinata');
    expect(props.lab_chest_skipped).toBe(false);
    expect(props.lab_active_dares).toEqual(['tight_box_vow']);
    expect(props.lab_shop_offered_items).toEqual(['mark-dominion', 'coupon-clip']);
    expect(props.lab_shop_bought_items).toEqual(['mark-dominion']);
    expect(props.lab_shop_skipped_affordable).toEqual(['coupon-clip']);
    expect((props.lab_shop_log as Record<string, unknown>).forFloor).toBe(2);
    expect((props.lab_post_shop_log as Record<string, unknown>).leftInShop).toBe(true);
    expect(props.lab_primary_archetype).toBe('marks');
    expect(props.lab_evolved_branch_list).toEqual(['magnet:A']);
    expect(props.lab_unions_forged).toEqual(['union-bounty-corral']);
    expect(props.lab_evolved_branches).toEqual({ magnet: 'A' });
    expect(props.lab_source_damage).toEqual({ 'weapon:magnet': 420, board: 180 });
    expect(props.lab_archetype_shares).toEqual({ marks: 0.7, base: 0.3 });
    expect((props.lab_shop_offers as Record<string, unknown>).lastShop).toEqual(['mark-dominion']);
    expect((props.lab_deck_mods as Record<string, unknown>).peakBoardMarks).toBe(4);
    expect((props.lab_coop_context as Record<string, unknown>).partnerHeroes).toEqual(['Chill Capybara']);

    // Legacy rows with '', 'null', null, or malformed JSON never crash and fall back to [] / {} / null
    const legacyRow = [
      'u-legacy', 'fight_ended', 'player-old', '2026-11-01T00:00:00Z', '', 'lab',
      '', 0, 0, 0, null, null, 'false', 'false', '', 'false',
      '', 'null', null, undefined, 'not-json', 'null', '[]', '',
      '', '', '', '', '', '', '',
      '[]', '',
      '', 'null', '{}', 'null', null, undefined, '{broken', '[]', 'null',
    ];
    const parsedLegacy = parseRowToEvent(columns, legacyRow);
    const legacyProps = parsedLegacy.properties as Record<string, unknown>;
    expect(legacyProps.lab_is_coop).toBe(false);
    expect(legacyProps.lab_chest_picked_item).toBeNull();
    expect(legacyProps.lab_chest_skipped).toBe(false);
    for (const col of arrayCols) {
      expect(legacyProps[col]).toEqual([]);
    }
    for (const col of objectCols) {
      expect(legacyProps[col]).toEqual({});
    }
  });

  it('stratifies HogQL hygiene clauses by coopMode (all / solo / coop) without banned HogQL syntax', () => {
    const allWhere = buildHogqlBalanceHygieneWhere({ minVersion: '0.1.400', decidedOnly: true });
    const soloWhere = buildHogqlBalanceHygieneWhere({ minVersion: '0.1.400', decidedOnly: true, coopMode: 'solo' });
    const coopWhere = buildHogqlBalanceHygieneWhere({ minVersion: '0.1.400', decidedOnly: true, coopMode: 'coop' });

    expect(allWhere).not.toContain('lab_is_coop');
    expect(soloWhere).toContain(`lower(coalesce(toString(properties.lab_is_coop), 'false')) NOT IN ('true', '1')`);
    expect(coopWhere).toContain(`lower(coalesce(toString(properties.lab_is_coop), 'false')) IN ('true', '1')`);
    for (const sql of [allWhere, soloWhere, coopWhere]) {
      expect(sql).not.toMatch(/toInt32OrZero|toInt32OrNull|\bOFFSET\b|toBool\(/i);
    }
  });

  it('enforces all live PostHog HogQL guardrails and solo/coop stratification across all 21 dashboard tiles', () => {
    const allTiles = POSTHOG_DASHBOARDS.flatMap(d => d.tiles);
    expect(allTiles).toHaveLength(21);

    const byId = new Map(allTiles.map(t => [t.id, t]));
    for (const requiredId of [
      'balance-weapons',
      'balance-items',
      'balance-evolutions',
      'balance-fighter-parity',
      'balance-archetypes',
      'balance-evo-branches',
      'balance-shop-reachability',
      'balance-shop-item-picks',
      'balance-chest-picks',
      'balance-coop-parity',
    ]) {
      expect(byId.has(requiredId)).toBe(true);
    }

    for (const soloId of [
      'balance-weapons',
      'balance-items',
      'balance-evolutions',
      'balance-fighter-parity',
      'balance-archetypes',
      'balance-evo-branches',
      'balance-shop-reachability',
      'balance-shop-item-picks',
      'balance-chest-picks',
    ]) {
      expect(byId.get(soloId)!.hogql).toContain(`properties.lab_is_coop), 'false')) NOT IN ('true', '1')`);
    }
    expect(byId.get('balance-coop-parity')!.hogql).toContain(`properties.lab_is_coop), 'false')) IN ('true', '1')`);

    for (const t of allTiles) {
      const q = t.hogql;
      expect(q).not.toMatch(/toInt32OrZero|toInt32OrNull/i);
      expect(q).not.toMatch(/\bOFFSET\b/i);
      expect(q).not.toMatch(/\btoBool\s*\(/i);
      // Whenever a CTE/SELECT combines LEFT JOIN and ARRAY JOIN, LEFT JOIN must appear before ARRAY JOIN
      const leftJoinIdx = q.indexOf('LEFT JOIN base');
      const arrayJoinIdx = q.indexOf('ARRAY JOIN');
      if (leftJoinIdx >= 0 && arrayJoinIdx >= 0) {
        expect(leftJoinIdx).toBeLessThan(arrayJoinIdx);
      }
      // Every log(...) call must be guarded with greatest(..., 1)
      const logMatches = q.match(/\blog\s*\([^)]+\)/g) ?? [];
      for (const m of logMatches) {
        expect(m).toContain('greatest(');
      }
    }
  });

  it('watches all core Summit Peak combat & manifest engine files in WATCHED_ENGINE_FILES', () => {
    for (const file of [
      'src/lab/engine.ts',
      'src/lab/signatures.ts',
      'src/lab/heroRules.ts',
      'src/lab/difficulty.ts',
      'src/lab/deckEngine.ts',
      'src/lab/enemyEngine.ts',
      'src/lab/balance/archetypeManifest.ts',
    ]) {
      expect(WATCHED_ENGINE_FILES).toContain(file);
    }
  });
});
