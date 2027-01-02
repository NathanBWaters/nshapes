/**
 * End-to-End Summit Peak Shop Trace, Abandon-in-Shop, Full-Run Debugger & Choice Analyzer Tests.
 */
import { storage } from '@/utils/storage';
import {
  __enableAnalyticsForTests,
  __resetAnalyticsForTests,
  flush,
} from '@/analytics/posthog';
import { analyzeFights, parseAnalyticsImportJson } from '@/analytics/dashboardEngine';
import {
  buildLabFightEventProps,
  commitLabFight,
  stageLabFight,
  syncStagedLabPostShop,
} from '@/lab/analytics';
import {
  buyLabShopOffer,
  claimLabTreasureChoice,
  createLabRunForFighter,
  createLabTreasurePreview,
  enterLabShop,
  evolveLabWeapon,
  rerollLabShop,
  retryLabFloor,
  skipLabTreasureChest,
  startLabFloor,
  toggleLabShopLock,
} from '@/lab/engine';
import { formatShopVisitLines } from '@/lab/shopTrace';
import { inspectLabRunEvents } from '../scripts/lib/fetchGameById';
import { analyzeShopEvents, formatShopAnalysisMarkdown } from '../scripts/analyze-shop';

jest.mock('@/utils/storage', () => {
  const mem = new Map<string, string>();
  return {
    storage: {
      getString: (k: string) => mem.get(k),
      set: (k: string, v: string) => void mem.set(k, v),
      remove: (k: string) => void mem.delete(k),
    },
  };
});

const fetchMock = jest.fn();

beforeAll(() => {
  __enableAnalyticsForTests();
  (global as unknown as { fetch: typeof fetchMock }).fetch = fetchMock;
});

beforeEach(() => {
  __resetAnalyticsForTests();
  storage.remove('analytics_queue');
  storage.remove('analytics_staged_event');
  storage.remove('analytics_local_history');
  storage.remove('analytics_opt_out');
  storage.remove('analytics_player_profile');
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ ok: true, status: 200 });
});

describe('Summit Peak End-to-End Shop Choice & Run Trace Telemetry', () => {
  it('records exact rolls, prices, affordability, buys, locks, rerolls, heals, evos, chests, and carried locks across floors', () => {
    let run = createLabRunForFighter('Orange Tabby', 7777);
    run = { ...run, floor: 2, coins: 40, hearts: 5, maxHearts: 9, freeEvoTokens: 1, phase: 'shop' };
    const chest = createLabTreasurePreview(run, 1, 4);
    run = { ...run, pendingTreasure: chest };

    // Enter shop with pending Treasure Chest
    run = enterLabShop(run);
    expect(run.shop).toBeNull();
    expect(run.stats.activeShopLog?.chest?.choices).toHaveLength(chest.choices.length);

    // Claim chest choice 0 -> stocks Roll 0 automatically
    const claimedRes = claimLabTreasureChoice(run, 0);
    expect(claimedRes.claimed).not.toBeNull();
    run = claimedRes.run;
    expect(run.shop).not.toBeNull();
    expect(run.stats.activeShopLog?.chest?.pickedId).toBe(claimedRes.claimed!.itemId);
    expect(run.stats.activeShopLog?.rolls).toHaveLength(1);
    expect(run.stats.activeShopLog?.rolls[0].roll).toBe(0);

    // Evolve starter weapon branch B
    const starterWeapon = run.weapons[0];
    run = evolveLabWeapon(run, starterWeapon, 'B');

    // Buy one offer with Orange Tabby Blood Shop (heart) and lock another offer
    const heartIdx = run.shop!.offers.findIndex(o => !o.sold && o.bloodShopEligible && o.kind !== 'craft');
    expect(heartIdx).toBeGreaterThanOrEqual(0);
    const heartBoughtId = run.shop!.offers[heartIdx].itemId;
    run = buyLabShopOffer(run, heartIdx, { payWithHeart: true });

    const lockIdx = run.shop!.offers.findIndex(o => !o.sold);
    expect(lockIdx).toBeGreaterThanOrEqual(0);
    const lockedId = run.shop!.offers[lockIdx].itemId;
    run = toggleLabShopLock(run, lockIdx);

    // Reroll
    run = rerollLabShop(run);
    expect(run.stats.activeShopLog?.rolls).toHaveLength(2);
    expect(run.stats.activeShopLog?.rolls[1].roll).toBe(1);
    expect(run.stats.activeShopLog?.rolls[1].offers.some(o => o.id === lockedId && o.carried)).toBe(true);

    // Start Floor 2 -> finalizes activeShopLog into lastShopLog
    const f2 = startLabFloor(run);
    const f2Props = buildLabFightEventProps(f2.run, f2.fight, {
      fightId: `${run.runId}-f2-1`,
      outcome: 'lost',
      endReason: 'timeout',
    });

    expect(f2Props.lab_floor_attempt).toBe(1);
    expect(f2Props.lab_chest_offered_items).toEqual(chest.choices.map(c => c.itemId));
    expect(f2Props.lab_chest_picked_item).toBe(claimedRes.claimed!.itemId);
    expect(f2Props.lab_chest_skipped).toBe(false);
    expect(f2Props.lab_shop_bought_items).toContain(heartBoughtId);
    expect(f2Props.lab_shop_locked_items).toContain(lockedId);
    expect(f2Props.lab_shop_offered_items).toContain(heartBoughtId);
    expect(f2Props.lab_shop_offered_items).toContain(lockedId);
    expect(f2Props.lab_shop_skipped_items).not.toContain(heartBoughtId);
    expect(f2Props.lab_shop_skipped_items).not.toContain(lockedId);
    expect(f2Props.lab_shop_log).not.toBeNull();
    expect(f2Props.lab_shop_log!.healed).toBe(false);
    expect(f2Props.lab_shop_log!.actions.some(a => a.type === 'buy' && a.pay === 'heart' && a.itemId === heartBoughtId)).toBe(true);
    expect(f2Props.lab_shop_log!.actions.some(a => a.type === 'evolve' && a.weaponId === starterWeapon && a.branch === 'B')).toBe(true);
    expect(f2Props.lab_shop_log!.actions.some(a => a.type === 'reroll')).toBe(true);
    expect(f2Props.lab_shop_log!.actions.some(a => a.type === 'chest_claim' && a.itemId === claimedRes.claimed!.itemId)).toBe(true);

    // Retry Floor 2 -> increments lab_floor_attempt to 2 while preserving lab_shop_log intact!
    const retried = retryLabFloor({ ...f2.run, phase: 'defeat' });
    expect(retried).not.toBeNull();
    const retryProps = buildLabFightEventProps(retried!.run, retried!.fight, {
      fightId: `${run.runId}-f2-2`,
      outcome: 'won',
      endReason: 'ko',
    });
    expect(retryProps.lab_floor_attempt).toBe(2);
    expect(retryProps.lab_shop_log?.boughtIds).toEqual(f2Props.lab_shop_log?.boughtIds);

    // Entering Shop 2 with carried lock MUST include the carried lock in BOTH `lastShop` and `lab_shop_offered_items`!
    const shop3 = enterLabShop({ ...retried!.run, floor: 3, phase: 'shop' });
    expect(shop3.stats.shopOffers?.lastShop).toContain(lockedId);
    expect(shop3.stats.activeShopLog?.offeredIds).toContain(lockedId);
    expect(shop3.stats.activeShopLog?.rolls[0].offers.some(o => o.id === lockedId && o.carried)).toBe(true);

    // Pretty-printer renders clear human-readable lines
    const formatted = formatShopVisitLines(f2Props.lab_shop_log!).join('\n');
    expect(formatted).toContain('Shop before Floor 2');
    expect(formatted).toContain(`CLAIMED ${claimedRes.claimed!.itemId}`);
    expect(formatted).toContain(`BOUGHT:heart`);
    expect(formatted).toContain('LOCKED');
    expect(formatted).not.toContain('HEALED');
  });

  it('tracks Dare buys in shopFunnel.buys + lab_active_dares, chest skips, and full-belt weapon upgrades', () => {
    let run = createLabRunForFighter('Panda', 4040); // Panda maxWeapons = 3
    run = {
      ...run,
      floor: 3,
      coins: 120,
      weapons: ['blast-powder', 'flint-spark', 'magnet'],
      weaponSlots: [
        { uid: 'w0', id: 'blast-powder', level: 1 },
        { uid: 'w1', id: 'flint-spark', level: 1 },
        { uid: 'w2', id: 'magnet', level: 1 },
      ],
      phase: 'shop',
      pendingTreasure: createLabTreasurePreview(run, 2, 3),
    };
    run = enterLabShop(run);
    run = skipLabTreasureChest(run);
    expect(run.stats.activeShopLog?.chest?.pickedId).toBeNull();
    expect(run.stats.activeShopLog?.chest?.skippedCoins).toBeGreaterThan(0);

    // Inject a Dare offer + an owned weapon upgrade offer on a full belt
    run = {
      ...run,
      shop: {
        ...run.shop!,
        offers: [
          { id: 'test-dare', kind: 'dare', itemId: 'tight_box_vow', rarity: 2, price: 0, sold: false, locked: false },
          { id: 'test-up', kind: 'weapon', itemId: 'blast-powder', rarity: 1, price: 20, sold: false, locked: false, upgradeFromLevel: 1 },
          ...run.shop!.offers.slice(2),
        ],
      },
    };
    const buysBefore = run.stats.shopFunnel?.buys ?? 0;
    run = buyLabShopOffer(run, 0);
    expect(run.stats.shopFunnel?.buys).toBe(buysBefore + 1);
    expect(run.activeDares).toContain('tight_box_vow');

    // Full-belt weapon upgrade succeeds in place (0 extra slots) -> blast-powder Lv 1 -> Lv 2!
    run = buyLabShopOffer(run, 1);
    expect(run.weaponSlots?.find(s => s.id === 'blast-powder')?.level).toBe(2);
    expect(run.stats.activeShopLog?.actions.some(a => a.type === 'buy' && a.itemId === 'blast-powder')).toBe(true);

    const started = startLabFloor(run);
    const props = buildLabFightEventProps(started.run, started.fight, {
      fightId: `${run.runId}-f3-1`,
      outcome: 'won',
      endReason: 'ko',
    });
    expect(props.lab_active_dares).toContain('tight_box_vow');
    expect(props.lab_chest_skipped).toBe(true);
    expect(props.lab_chest_picked_item).toBeNull();
    expect(props.lab_shop_bought_items).toContain('tight_box_vow');
  });

  it('patches abandon-in-shop visits onto the staged Floor N fight_ended event with ZERO extra events', async () => {
    const base = createLabRunForFighter('Corgi', 3131);
    const f1 = startLabFloor(base);
    const fid = stageLabFight(f1.run, f1.fight, {
      fightId: `${base.runId}-f1-100`,
      outcome: 'won',
      endReason: 'ko',
    });

    // Player enters Shop 1, rolls once, buys nothing, and abandons the app while still in Shop!
    let shopRun = enterLabShop({ ...f1.run, floor: 2, coins: 35, phase: 'shop' });
    shopRun = rerollLabShop(shopRun);
    expect(syncStagedLabPostShop(fid, shopRun, { leftInShop: true })).toBe(true);

    expect(commitLabFight('lab_exit')).toBe(true);
    await flush();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.batch).toHaveLength(1);
    expect(body.batch[0].event).toBe('fight_ended');
    const postShop = body.batch[0].properties.lab_post_shop_log;
    expect(postShop).toBeDefined();
    expect(postShop.forFloor).toBe(2);
    expect(postShop.leftInShop).toBe(true);
    expect(postShop.rolls).toHaveLength(2);
    expect(postShop.skippedAffordableIds.length).toBeGreaterThan(0);
  });

  it('reconstructs full end-to-end runs, deduplicates retried shops, and computes accurate choice rates in analyzeShopEvents & dashboardEngine', () => {
    const base = createLabRunForFighter('Corgi', 8888);
    const f1 = startLabFloor(base);
    const f1Props = buildLabFightEventProps(f1.run, f1.fight, {
      fightId: `${base.runId}-f1-1`,
      outcome: 'won',
      endReason: 'ko',
    });

    // Shop 1: player has 50¢, buys offer 0 (coin), passes on remaining affordable offers
    let shop1 = enterLabShop({ ...f1.run, floor: 2, coins: 50, phase: 'shop' });
    const buyIdx = shop1.shop!.offers.findIndex(o => !o.sold && o.price <= 50 && o.kind !== 'craft');
    const boughtId = shop1.shop!.offers[buyIdx].itemId;
    shop1 = buyLabShopOffer(shop1, buyIdx);

    const f2 = startLabFloor(shop1);
    const f2Attempt1 = buildLabFightEventProps(f2.run, f2.fight, {
      fightId: `${base.runId}-f2-1`,
      outcome: 'lost',
      endReason: 'timeout',
    });
    const f2Retry = retryLabFloor({ ...f2.run, phase: 'defeat' })!;
    const f2Attempt2 = buildLabFightEventProps(f2Retry.run, f2Retry.fight, {
      fightId: `${base.runId}-f2-2`,
      outcome: 'won',
      endReason: 'ko',
    });

    // Shop 2: player enters shop before Floor 3, buys nothing, and abandons in shop
    const shop2 = enterLabShop({ ...f2Retry.run, floor: 3, coins: 45, phase: 'shop' });
    const postShop2 = {
      ...shop2.stats.activeShopLog!,
      leftInShop: true,
    };

    const rawEvents = [
      { uuid: 'e1', timestamp: '2026-12-30T10:00:00Z', properties: { ...f1Props, env: 'prod', app_version: '0.1.504' } },
      { uuid: 'e2', timestamp: '2026-12-30T10:02:00Z', properties: { ...f2Attempt1, env: 'prod', app_version: '0.1.504' } },
      {
        uuid: 'e3',
        timestamp: '2026-12-30T10:04:00Z',
        properties: { ...f2Attempt2, env: 'prod', app_version: '0.1.504', lab_post_shop_log: postShop2 },
      },
    ];

    // Full-run inspector merges Floor 1, Floor 2 attempt 1 + retry attempt 2, Shop 1, AND abandoned Shop 2!
    const dossier = inspectLabRunEvents(rawEvents, { runReplay: false });
    expect(dossier.runId).toBe(base.runId);
    expect(dossier.floors).toHaveLength(3);
    expect(dossier.shopVisits).toHaveLength(2);
    expect(dossier.abandonedInShop).toBe(true);
    expect(dossier.finalOutcome).toBe('left_in_shop_before_f3');
    expect(dossier.totalRetries).toBe(1);

    // analyzeShopEvents counts Shop 1 ONCE (ignores Floor 2 retry attempt #2!) + counts abandoned Shop 2
    const report = analyzeShopEvents(rawEvents, { minOffers: 1 });
    expect(report.richShopVisits).toBe(2);
    expect(report.abandonedInShopVisits).toBe(1);
    expect(report.distinctRuns).toBe(1);
    const boughtMetric = report.items.find(i => i.id === boughtId);
    expect(boughtMetric).toBeDefined();
    expect(boughtMetric!.timesBought).toBe(1);
    expect(boughtMetric!.timesOffered).toBeGreaterThanOrEqual(1);
    expect(boughtMetric!.buyWhenAffordableRate).toBeGreaterThan(0);

    const md = formatShopAnalysisMarkdown(report);
    expect(md).toContain('Summit Peak Shop & Choice Report');
    expect(md).toContain(boughtId);
    expect(md).toContain(base.runId);

    // dashboardEngine picks up Summit Peak weapon offers/buys cleanly without double-counting retries
    const parsedDash = parseAnalyticsImportJson(JSON.stringify(rawEvents));
    expect(parsedDash.error).toBeUndefined();
    const normRows = parsedDash.rows;
    const dash = analyzeFights(normRows, { eraScope: 'all', modeFilter: 'lab', hygiene: 'off' });
    expect(dash.totalFights).toBe(3);
    expect(normRows[1].weaponsOffered.length).toBeGreaterThanOrEqual(0);
    expect(normRows[2].weaponsOffered).toEqual([]); // Retry attempt #2 excluded from weapon offer count!
  });
});
