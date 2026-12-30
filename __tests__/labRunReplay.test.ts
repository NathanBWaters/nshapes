/**
 * End-to-End Deterministic Full-Run From-Scratch Replay Tests (`__tests__/labRunReplay.test.ts`).
 *
 * Proves an agent can recreate an entire solo Summit Peak climb from PostHog `fight_ended`
 * events starting ONLY from `(hero, seed, difficulty, unlockedItems, isFirstRun)` across:
 *  - Multi-floor fights (`TICK`, `MATCH`, `MISTAKE`, `HINT`)
 *  - Spotlight free reroll gift, Treasure Chests, Blood Shop hearts, locks, rerolls, heals, belt reorders
 *  - Floor Defeat + Retry (`floorAttempt = 2`)
 *  - Abandon-in-shop post-fight visit (`lab_post_shop_log`)
 *  - Recording bloat regression guard (no `stats.lastShopLog`/`shopOffers`/`shopFunnel` inside `lab_fight_recording`)
 */
import { buildLabFightEventProps, buildStagedLabPostShopSnapshot } from '@/lab/analytics';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buyLabShopOffer,
  claimLabTreasureChoice,
  createLabRunForFighter,
  findValidLabSets,
  grantLabShopFreeReroll,
  healLabRun,
  prepareRetryLabFloorRun,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
  tickLabFightEnemy,
  toggleLabShopLock,
} from '@/lab/engine';
import {
  createLabFightRecorder,
  finalizeLabRecording,
  MAX_LAB_RECORDING_BYTES,
  recordLabAction,
  serializeLabRecording,
} from '@/lab/replay';
import { buildLabRunReplayInputFromEvents, replayLabRun } from '@/lab/runReplay';
import type { LabFightState, LabRunState } from '@/lab/types';
import { inspectLabRunEvents } from '../scripts/lib/fetchGameById';

const playFloorToOutcome = (
  preRun: LabRunState,
  opts: {
    fightId: string;
    startOpts?: { preserveEntrySnapshot?: boolean; forceHiddenChestSlot?: number };
    wantLoss?: boolean;
    doMistakeAndHint?: boolean;
  }
) => {
  const started = startLabFloor(preRun, opts.startOpts);
  let rec = createLabFightRecorder(preRun, opts.startOpts, { fightId: opts.fightId });
  let curRun = started.run;
  let curFight: LabFightState = started.fight;

  if (opts.wantLoss) {
    // Tick timer down to timeout loss
    for (let t = 0; t < 400 && curFight.status === 'playing'; t++) {
      const ticked = tickLabFightEnemy(curFight, curRun, 500);
      rec = recordLabAction(rec, { type: 'TICK', ms: 500 }, { fight: ticked.fight });
      curRun = ticked.run;
      curFight = ticked.fight;
    }
  } else {
    if (opts.doMistakeAndHint && curFight.status === 'playing') {
      const mis = applyLabMistake(curRun, curFight);
      rec = recordLabAction(rec, { type: 'MISTAKE', atMs: curFight.elapsedMs }, { fight: mis.fight });
      curRun = mis.run;
      curFight = mis.fight;
      if (curRun.hints > 0 && curFight.status === 'playing') {
        curRun = { ...curRun, hints: curRun.hints - 1 };
        curFight = { ...curFight, hintsUsed: curFight.hintsUsed + 1 };
        rec = recordLabAction(rec, { type: 'HINT', atMs: curFight.elapsedMs }, { fight: curFight });
      }
    }
    let guard = 0;
    while (curFight.status === 'playing' && guard < 80) {
      guard += 1;
      const ticked = tickLabFightEnemy(curFight, curRun, 250);
      rec = recordLabAction(rec, { type: 'TICK', ms: 250 }, { fight: ticked.fight });
      curRun = ticked.run;
      curFight = ticked.fight;
      if (curFight.status !== 'playing') break;

      const sets = findValidLabSets(curFight.board, curFight.activeAttributes);
      if (sets.length === 0) break;
      const chosen = sets[0];
      const slots = chosen.map(c => curFight.board.findIndex(b => b.id === c.id)) as [number, number, number];
      const res = resolveLabMatch(curRun, curFight, chosen);
      rec = recordLabAction(rec, { type: 'MATCH', slots, atMs: curFight.elapsedMs }, { fight: curFight });
      curRun = res.run;
      curFight = res.fight;
    }
  }

  const finalized = finalizeLabRecording(rec, curRun, curFight);
  const json = serializeLabRecording(finalized);
  const eventProps = buildLabFightEventProps(curRun, curFight, {
    fightId: opts.fightId,
    outcome: curFight.status === 'won' ? 'won' : 'lost',
    endReason: curFight.status === 'won' ? 'ko' : 'timeout',
    recording: finalized,
  });

  return { run: curRun, fight: curFight, recording: finalized, json, eventProps };
};

describe('Full-run deterministic replay from scratch (seed -> multi-floor + shops + retries)', () => {
  it('recreates a full solo climb bit-for-bit from Floor 1 seed across fights, shops, chests, reorders, retries & abandon-in-shop', () => {
    const seed = 54321;
    const unlockedItems = ['black-market', 'lucky-bunny'];
    const fresh = createLabRunForFighter('Orange Tabby', seed, {
      difficulty: 'standard',
      unlockedItems,
      isFirstRun: true,
    });

    // 1. Floor 1: win with a mistake, hint, ticks, matches, and a forced hidden chest
    const f1 = playFloorToOutcome(fresh, {
      fightId: `${fresh.runId}-f1-1`,
      startOpts: { forceHiddenChestSlot: 0 },
      doMistakeAndHint: true,
    });
    expect(f1.fight.status).toBe('won');
    expect(f1.eventProps.lab_is_first_run).toBe(true);
    expect(f1.eventProps.lab_unlocked_item_ids).toEqual(unlockedItems);
    expect(f1.eventProps.lab_fight_recording).toBeDefined();

    // 2. Post-Floor-1 Shop: claim chest (if found), Spotlight free reroll gift, buy with heart, reorder belt, lock, reroll, heal
    let shop1 = advanceAfterLabFloorWin(f1.run, f1.fight);
    if (shop1.pendingTreasure) {
      shop1 = claimLabTreasureChoice(shop1, 0).run;
    }
    shop1 = grantLabShopFreeReroll(shop1);
    const heartIdx = shop1.shop!.offers.findIndex(o => !o.sold && o.bloodShopEligible && o.kind !== 'craft');
    if (heartIdx >= 0) {
      shop1 = buyLabShopOffer(shop1, heartIdx, { payWithHeart: true });
    }
    if (shop1.weapons.length >= 2) {
      shop1 = reorderLabWeapon(shop1, 0, 1);
    }
    const lockIdx = shop1.shop!.offers.findIndex(o => !o.sold);
    if (lockIdx >= 0) {
      shop1 = toggleLabShopLock(shop1, lockIdx);
    }
    shop1 = rerollLabShop(shop1); // uses Spotlight free reroll!
    const coinIdx = shop1.shop!.offers.findIndex(
      o => !o.sold && o.kind !== 'craft' && o.kind !== 'dare' && o.price <= shop1.coins
    );
    if (coinIdx >= 0) {
      shop1 = buyLabShopOffer(shop1, coinIdx);
    }
    shop1 = healLabRun(shop1);

    // 3. Floor 2 Attempt 1: DEFEAT (timeout)
    const f2Lose = playFloorToOutcome(shop1, {
      fightId: `${fresh.runId}-f2-1`,
      wantLoss: true,
    });
    expect(f2Lose.fight.status).toBe('lost');
    // Verify recording compaction stripped non-combat stats telemetry (zero shopLog bloat inside recording!)
    const f2RecStr = f2Lose.eventProps.lab_fight_recording!;
    expect(f2RecStr).toBeDefined();
    expect(Buffer.byteLength(f2RecStr, 'utf8')).toBeLessThanOrEqual(MAX_LAB_RECORDING_BYTES);
    expect(f2RecStr).not.toContain('lastShopLog');
    expect(f2RecStr).not.toContain('activeShopLog');
    expect(f2RecStr).not.toContain('shopOffers');
    expect(f2RecStr).not.toContain('shopFunnel');

    // 4. Floor 2 Attempt 2 (RETRY): WIN!
    const retryPre = prepareRetryLabFloorRun({ ...f2Lose.run, phase: 'defeat' })!;
    expect(retryPre).not.toBeNull();
    const f2Win = playFloorToOutcome(retryPre, {
      fightId: `${fresh.runId}-f2-2`,
      startOpts: { preserveEntrySnapshot: true },
    });
    expect(f2Win.fight.status).toBe('won');
    expect(f2Win.eventProps.lab_floor_attempt).toBe(2);

    // 5. Post-Floor-2 Shop: browse, buy if affordable, then ABANDON IN SHOP!
    let shop2 = advanceAfterLabFloorWin(f2Win.run, f2Win.fight);
    if (shop2.pendingTreasure) {
      shop2 = claimLabTreasureChoice(shop2, 0).run;
    }
    const shop2BuyIdx = shop2.shop!.offers.findIndex(
      o => !o.sold && o.kind !== 'craft' && o.kind !== 'dare' && o.price <= shop2.coins
    );
    if (shop2BuyIdx >= 0) {
      shop2 = buyLabShopOffer(shop2, shop2BuyIdx);
    }
    const postShop2Snapshot = buildStagedLabPostShopSnapshot(shop2, { leftInShop: true });
    expect(postShop2Snapshot).not.toBeNull();

    // Assemble raw PostHog events ONLY (zero live memory state passed!)
    const rawEvents = [
      { uuid: 'u-f1', timestamp: '2026-12-30T12:00:00Z', properties: { ...f1.eventProps } },
      { uuid: 'u-f2a', timestamp: '2026-12-30T12:02:00Z', properties: { ...f2Lose.eventProps } },
      {
        uuid: 'u-f2b',
        timestamp: '2026-12-30T12:04:00Z',
        properties: { ...f2Win.eventProps, lab_post_shop_log: postShop2Snapshot },
      },
    ];

    // Reconstruct & replay the ENTIRE run continuously from Floor 1 seed!
    const input = buildLabRunReplayInputFromEvents(rawEvents);
    expect(input).not.toBeNull();
    expect(input!.isFirstRun).toBe(true);
    expect(input!.unlockedItems).toEqual(unlockedItems);

    const replayed = replayLabRun(input!, { captureStates: true });
    expect(replayed.errors).toEqual([]);
    expect(replayed.ok).toBe(true);
    expect(replayed.allFloorsParity).toBe(true);
    expect(replayed.fullScratchParity).toBe(true);
    expect(replayed.floors).toHaveLength(3);
    expect(replayed.floors.every(f => f.mode === 'from_scratch' && f.parity)).toBe(true);
    expect(replayed.shops).toHaveLength(2);
    expect(replayed.shops.every(s => s.shopParity)).toBe(true);
    expect(replayed.capturedFloors).toHaveLength(3);

    // Final reconstructed run state matches live end-of-Shop-2 state bit-for-bit!
    expect(replayed.finalRun!.coins).toBe(shop2.coins);
    expect(replayed.finalRun!.hearts).toBe(shop2.hearts);
    expect(replayed.finalRun!.maxHearts).toBe(shop2.maxHearts);
    expect(replayed.finalRun!.weapons).toEqual(shop2.weapons);
    expect(replayed.finalRun!.relics).toEqual(shop2.relics);
    expect(replayed.finalRun!.rngState).toBe(shop2.rngState);

    // CLI dossier inspector (`inspectLabRunEvents(..., { replayFromScratch: true })`) agrees 100%!
    const dossier = inspectLabRunEvents(rawEvents, { replayFromScratch: true });
    expect(dossier.abandonedInShop).toBe(true);
    expect(dossier.runReplay?.fullScratchParity).toBe(true);
    expect(dossier.unlockedItemIds).toEqual(unlockedItems);
    expect(dossier.isFirstRun).toBe(true);
  });

  it('falls back cleanly to per-floor snapshot replay when a middle floor has no recording', () => {
    const fresh = createLabRunForFighter('Corgi', 12345);
    const f1 = playFloorToOutcome(fresh, { fightId: `${fresh.runId}-f1-1` });
    const shop1 = advanceAfterLabFloorWin(f1.run, f1.fight);
    const f2 = playFloorToOutcome(shop1, { fightId: `${fresh.runId}-f2-1` });

    const rawEvents = [
      // Floor 1 missing recording -> triggers graceful fallback for Floor 2
      { uuid: 'u1', timestamp: '2026-12-30T12:00:00Z', properties: { ...f1.eventProps, lab_fight_recording: undefined } },
      { uuid: 'u2', timestamp: '2026-12-30T12:02:00Z', properties: { ...f2.eventProps } },
    ];
    const input = buildLabRunReplayInputFromEvents(rawEvents)!;
    const replayed = replayLabRun(input);
    expect(replayed.fullScratchParity).toBe(false);
    expect(replayed.floors[0].mode).toBe('no_recording');
    expect(replayed.floors[1].mode).toBe('floor_snapshot_fallback');
    expect(replayed.floors[1].parity).toBe(true);
  });
});
