/**
 * Pure-Node Full-Run Deterministic Replay Engine for Summit Peak (`src/lab/runReplay.ts`).
 *
 * Recreates an entire solo Summit Peak climb from scratch starting ONLY from
 * `(hero, seed, difficulty, unlockedItems, isFirstRun)` + the recorded Floor fight actions
 * (`lab_fight_recording.actions`) + the recorded Shop/Chest decisions (`lab_shop_log.actions` /
 * `lab_post_shop_log.actions`):
 *   createLabRunForFighter -> Floor 1 -> Chest/Shop 1 -> Floor 2 (incl. Retries) -> ... -> Endless!
 *
 * Zero React Native / MMKV / DOM imports — safe for Node scripts, Jest, and agent debugging.
 */
import type { CharacterName } from '@/types';
import {
  advanceAfterLabFloorWin,
  buyAndFuseLabShopOffer,
  buyLabShopOffer,
  claimLabTreasureChoice,
  continueLabEndless,
  createLabRunForFighter,
  evolveLabWeapon,
  forgeLabBoardSlot,
  forgeLabStartingLink,
  fuseLabWeapons,
  grantLabShopFreeReroll,
  healLabRun,
  LAB_FINAL_FLOOR,
  prepareRetryLabFloorRun,
  reorderLabWeapon,
  rerollLabShop,
  skipLabTreasureChest,
  startLabFloor,
  toggleLabShopLock,
} from './engine';
import {
  deserializeLabRecording,
  diffLabReplaySummaries,
  executeLabRecordedActions,
  replayLabFight,
  summarizeLabReplayState,
  type LabFightRecording,
  type LabReplayParityDiff,
  type LabReplaySummary,
} from './replay';
import type {
  LabDifficultyId,
  LabFightState,
  LabRunState,
  LabShopActionRecord,
  LabShopVisitLog,
} from './types';

export interface LabRunReplayFloorInput {
  fightId: string;
  floor: number;
  floorAttempt: number;
  outcome: string;
  endReason?: string | null;
  recording: LabFightRecording | null;
  shopLog: LabShopVisitLog | null;
  postShopLog: LabShopVisitLog | null;
}

export interface LabRunReplayInput {
  runId: string;
  hero: CharacterName;
  seed: number;
  difficulty: LabDifficultyId;
  unlockedItems: readonly string[];
  isFirstRun: boolean;
  isCoop?: boolean;
  floors: readonly LabRunReplayFloorInput[];
}

export interface LabRunReplayShopStepResult {
  forFloor: number;
  actionsReplayed: number;
  actionErrors: string[];
  expectedCoinsOut: number;
  actualCoinsOut: number;
  expectedHeartsOut: number;
  actualHeartsOut: number;
  expectedMaxHeartsOut: number;
  actualMaxHeartsOut: number;
  expectedBoughtIds: string[];
  actualBoughtIds: string[];
  shopParity: boolean;
}

export interface LabRunReplayFloorStepResult {
  fightId: string;
  floor: number;
  floorAttempt: number;
  mode: 'from_scratch' | 'floor_snapshot_fallback' | 'no_recording';
  ok: boolean;
  parity: boolean;
  diffs: LabReplayParityDiff[];
  actionsReplayed: number;
  summary: LabReplaySummary | null;
  error?: string;
}

export interface LabRunReplayCapturedFloorState {
  fightId: string;
  floor: number;
  floorAttempt: number;
  run: LabRunState;
  fight: LabFightState;
}

export interface LabRunReplayResult {
  ok: boolean;
  /** True when EVERY floor and EVERY shop replayed continuously from Floor 1 seed with 0 diffs! */
  fullScratchParity: boolean;
  /** True when every floor with a recording achieved 100% parity (even if one used snapshot fallback). */
  allFloorsParity: boolean;
  runId: string;
  seed: number;
  hero: CharacterName;
  floors: LabRunReplayFloorStepResult[];
  shops: LabRunReplayShopStepResult[];
  finalRun: LabRunState | null;
  finalFight: LabFightState | null;
  capturedFloors?: LabRunReplayCapturedFloorState[];
  errors: string[];
}

export interface ReplayLabRunOptions {
  /** Capture each floor's terminal `{ run, fight }` state for interactive debugging. */
  captureStates?: boolean;
}

const findShopOfferIndex = (run: LabRunState, preferredIndex: number | undefined, itemId: string): number => {
  const offers = run.shop?.offers ?? [];
  if (
    typeof preferredIndex === 'number' &&
    preferredIndex >= 0 &&
    preferredIndex < offers.length &&
    offers[preferredIndex].itemId === itemId &&
    !offers[preferredIndex].sold
  ) {
    return preferredIndex;
  }
  return offers.findIndex(o => !o.sold && o.itemId === itemId);
};

const findShopOfferIndexAllowLocked = (
  run: LabRunState,
  preferredIndex: number | undefined,
  itemId: string
): number => {
  const offers = run.shop?.offers ?? [];
  if (
    typeof preferredIndex === 'number' &&
    preferredIndex >= 0 &&
    preferredIndex < offers.length &&
    offers[preferredIndex].itemId === itemId &&
    !offers[preferredIndex].sold
  ) {
    return preferredIndex;
  }
  return offers.findIndex(o => !o.sold && o.itemId === itemId);
};

const resolveBeltUid = (
  run: LabRunState,
  preferredIndex: number | undefined,
  weaponId: string,
  excludeUid?: string
): string | null => {
  const slots = run.weaponSlots ?? [];
  if (
    typeof preferredIndex === 'number' &&
    preferredIndex >= 0 &&
    preferredIndex < slots.length &&
    slots[preferredIndex].id === weaponId &&
    slots[preferredIndex].uid !== excludeUid
  ) {
    return slots[preferredIndex].uid;
  }
  const hit = slots.find(s => s.id === weaponId && s.uid !== excludeUid && !s.unionId);
  if (hit) return hit.uid;
  const anyHit = slots.find(s => s.id === weaponId && s.uid !== excludeUid);
  return anyHit?.uid ?? null;
};

/**
 * Deterministically replays all chronological player decisions inside one Shop / Treasure Chest visit
 * against the live engine and compares terminal coins, hearts, and bought items against `shopLog`.
 */
export function replayLabShopActions(
  startRun: LabRunState,
  shopLog: LabShopVisitLog
): { run: LabRunState; step: LabRunReplayShopStepResult } {
  let run = startRun;
  const actionErrors: string[] = [];
  const actualBoughtIds: string[] = [];
  let actionsReplayed = 0;

  const applyOne = (action: LabShopActionRecord): void => {
    switch (action.type) {
      case 'free_reroll_gift': {
        const next = grantLabShopFreeReroll(run);
        if (next === run) actionErrors.push('free_reroll_gift was a no-op');
        run = next;
        return;
      }
      case 'chest_claim': {
        const choices = run.pendingTreasure?.choices ?? [];
        const idx =
          typeof action.choiceIndex === 'number' &&
          action.choiceIndex >= 0 &&
          action.choiceIndex < choices.length &&
          choices[action.choiceIndex].itemId === action.itemId
            ? action.choiceIndex
            : choices.findIndex(c => c.itemId === action.itemId);
        if (idx < 0) {
          actionErrors.push(`chest_claim "${action.itemId}" not found in pendingTreasure`);
          return;
        }
        const res = claimLabTreasureChoice(run, idx);
        if (!res.claimed) {
          actionErrors.push(`chest_claim "${action.itemId}" rejected`);
          return;
        }
        run = res.run;
        return;
      }
      case 'chest_skip': {
        if (!run.pendingTreasure) {
          actionErrors.push('chest_skip with no pendingTreasure');
          return;
        }
        run = skipLabTreasureChest(run);
        return;
      }
      case 'buy': {
        const idx = findShopOfferIndex(run, action.offerIndex, action.itemId);
        if (idx < 0) {
          actionErrors.push(`buy "${action.itemId}" (roll ${action.roll}) not found in shop offers`);
          return;
        }
        const next = buyLabShopOffer(run, idx, {
          payWithHeart: action.pay === 'heart',
          targetSlot: action.targetSlot,
        });
        if (next === run) {
          actionErrors.push(`buy "${action.itemId}" (roll ${action.roll}, pay=${action.pay}) rejected`);
          return;
        }
        run = next;
        actualBoughtIds.push(action.itemId);
        return;
      }
      case 'buy_fuse': {
        const idx = findShopOfferIndex(run, action.offerIndex, action.itemId);
        if (idx < 0) {
          actionErrors.push(`buy_fuse "${action.itemId}" not found in shop offers`);
          return;
        }
        const partnerUid = resolveBeltUid(run, action.partnerSlotIndex, action.partnerId);
        if (!partnerUid) {
          actionErrors.push(`buy_fuse partner "${action.partnerId}" not found on belt`);
          return;
        }
        const next = buyAndFuseLabShopOffer(run, idx, partnerUid, {
          payWithHeart: action.pay === 'heart',
        });
        if (next === run) {
          actionErrors.push(`buy_fuse "${action.itemId}" + "${action.partnerId}" rejected`);
          return;
        }
        run = next;
        actualBoughtIds.push(action.itemId);
        return;
      }
      case 'fuse': {
        const uidA = resolveBeltUid(run, action.slotIndexA, action.weaponA);
        const uidB = resolveBeltUid(run, action.slotIndexB, action.weaponB, uidA ?? undefined);
        if (!uidA || !uidB) {
          actionErrors.push(`fuse "${action.weaponA}" + "${action.weaponB}" slots not found`);
          return;
        }
        const next = fuseLabWeapons(run, uidA, uidB);
        if (next === run) {
          actionErrors.push(`fuse "${action.weaponA}" + "${action.weaponB}" rejected`);
          return;
        }
        run = next;
        return;
      }
      case 'evolve': {
        const next = evolveLabWeapon(run, action.weaponId, action.branch);
        if (next === run) {
          actionErrors.push(`evolve "${action.weaponId}:${action.branch}" rejected`);
          return;
        }
        run = next;
        return;
      }
      case 'lock':
      case 'unlock': {
        const idx = findShopOfferIndexAllowLocked(run, action.offerIndex, action.itemId);
        if (idx < 0) {
          actionErrors.push(`${action.type} "${action.itemId}" not found in shop offers`);
          return;
        }
        const next = toggleLabShopLock(run, idx);
        if (next === run) {
          actionErrors.push(`${action.type} "${action.itemId}" rejected`);
          return;
        }
        run = next;
        return;
      }
      case 'reroll': {
        const next = rerollLabShop(run);
        if (next === run) {
          actionErrors.push(`reroll (roll ${action.roll}) rejected (coins=${run.coins})`);
          return;
        }
        run = next;
        return;
      }
      case 'heal': {
        const next = healLabRun(run);
        if (next === run) {
          actionErrors.push(`heal rejected (coins=${run.coins}, hearts=${run.hearts}/${run.maxHearts})`);
          return;
        }
        run = next;
        return;
      }
      case 'reorder': {
        const next = reorderLabWeapon(run, action.from, action.to);
        if (next === run) {
          actionErrors.push(`reorder ${action.from}->${action.to} rejected`);
          return;
        }
        run = next;
        return;
      }
      case 'forge_slot': {
        const next = forgeLabBoardSlot(run, action.slot);
        if (next === run) {
          actionErrors.push(`forge_slot #${action.slot} rejected`);
          return;
        }
        run = next;
        return;
      }
      case 'forge_link': {
        const next = forgeLabStartingLink(run);
        if (next === run) {
          actionErrors.push('forge_link rejected');
          return;
        }
        run = next;
        return;
      }
    }
  };

  for (const act of shopLog.actions) {
    applyOne(act);
    actionsReplayed += 1;
  }

  const boughtMatch =
    actualBoughtIds.length === shopLog.boughtIds.length &&
    actualBoughtIds.every((id, i) => id === shopLog.boughtIds[i]);
  const shopParity =
    actionErrors.length === 0 &&
    !shopLog.truncatedActions &&
    run.coins === shopLog.coinsOut &&
    run.hearts === shopLog.heartsOut &&
    run.maxHearts === shopLog.maxHeartsOut &&
    boughtMatch;

  return {
    run,
    step: {
      forFloor: shopLog.forFloor,
      actionsReplayed,
      actionErrors,
      expectedCoinsOut: shopLog.coinsOut,
      actualCoinsOut: run.coins,
      expectedHeartsOut: shopLog.heartsOut,
      actualHeartsOut: run.hearts,
      expectedMaxHeartsOut: shopLog.maxHeartsOut,
      actualMaxHeartsOut: run.maxHearts,
      expectedBoughtIds: [...shopLog.boughtIds],
      actualBoughtIds,
      shopParity,
    },
  };
}

/**
 * Deterministically recreate an entire Summit Peak run from scratch (`seed` -> Floor 1 -> Shops ->
 * Retries -> Floor 6 -> Endless) and verify bit-for-bit parity on every shop and floor!
 */
export function replayLabRun(
  input: LabRunReplayInput,
  opts: ReplayLabRunOptions = {}
): LabRunReplayResult {
  const errors: string[] = [];
  const floorResults: LabRunReplayFloorStepResult[] = [];
  const shopResults: LabRunReplayShopStepResult[] = [];
  const capturedFloors: LabRunReplayCapturedFloorState[] = [];

  if (!input.floors || input.floors.length === 0) {
    return {
      ok: false,
      fullScratchParity: false,
      allFloorsParity: false,
      runId: input.runId,
      seed: input.seed,
      hero: input.hero,
      floors: [],
      shops: [],
      finalRun: null,
      finalFight: null,
      errors: ['No floor events supplied to replayLabRun.'],
    };
  }

  const sortedFloors = [...input.floors].sort(
    (a, b) => a.floor - b.floor || a.floorAttempt - b.floorAttempt
  );

  let run: LabRunState = createLabRunForFighter(input.hero, input.seed, {
    difficulty: input.difficulty,
    unlockedItems: input.unlockedItems,
    isFirstRun: input.isFirstRun,
  });
  let lastFight: LabFightState | null = null;
  let scratchAlive = !input.isCoop;
  if (input.isCoop) {
    errors.push('Co-Op run detected: ally server damage cannot be replayed from local seed alone; using per-floor snapshots.');
  }

  for (let i = 0; i < sortedFloors.length; i++) {
    const fe = sortedFloors[i];
    const rec = fe.recording;
    const prevFe = i > 0 ? sortedFloors[i - 1] : null;

    if (!rec) {
      scratchAlive = false;
      errors.push(`Floor ${fe.floor} (attempt ${fe.floorAttempt}) has no lab_fight_recording attached.`);
      floorResults.push({
        fightId: fe.fightId,
        floor: fe.floor,
        floorAttempt: fe.floorAttempt,
        mode: 'no_recording',
        ok: false,
        parity: false,
        diffs: [],
        actionsReplayed: 0,
        summary: null,
        error: 'Missing lab_fight_recording',
      });
      continue;
    }

    let usedScratch = false;
    if (scratchAlive) {
      try {
        let started: { run: LabRunState; fight: LabFightState } | null = null;
        const startOpts = rec.initial.startOpts;

        if (fe.floorAttempt > 1) {
          // Floor retry (including optional CrazyGames rewarded +1 retry if retriesLeft === 0)
          const preRetrySource = run.retriesLeft <= 0 ? { ...run, retriesLeft: 1 } : run;
          const retryPre = prepareRetryLabFloorRun(preRetrySource);
          if (!retryPre) {
            throw new Error(`prepareRetryLabFloorRun returned null on Floor ${fe.floor} attempt ${fe.floorAttempt}`);
          }
          started = startLabFloor(retryPre, { ...startOpts, preserveEntrySnapshot: true });
        } else if (fe.floor === 1 && !prevFe) {
          started = startLabFloor(run, startOpts);
        } else {
          // Advancing from previous won floor into Shop -> this floor
          if (run.phase === 'victory' && fe.floor > LAB_FINAL_FLOOR) {
            run = continueLabEndless(run);
          }
          if (run.phase !== 'shop') {
            throw new Error(`Expected phase='shop' before Floor ${fe.floor}, got '${run.phase}'`);
          }
          if (fe.shopLog) {
            const shopReplayed = replayLabShopActions(run, fe.shopLog);
            run = shopReplayed.run;
            shopResults.push(shopReplayed.step);
            if (!shopReplayed.step.shopParity) {
              errors.push(
                `Shop before Floor ${fe.floor} parity drift: coins ${shopReplayed.step.actualCoinsOut} vs ${shopReplayed.step.expectedCoinsOut}` +
                  (shopReplayed.step.actionErrors.length ? ` (${shopReplayed.step.actionErrors.join('; ')})` : '')
              );
            }
          }
          started = startLabFloor(run, startOpts);
        }

        const exec = executeLabRecordedActions(started.run, started.fight, rec.actions);
        const actual = summarizeLabReplayState(exec.run, exec.fight);
        const diffs = diffLabReplaySummaries(rec.summary, actual);

        if (diffs.length === 0) {
          usedScratch = true;
          run = exec.run;
          lastFight = exec.fight;
          if (opts.captureStates) {
            capturedFloors.push({ fightId: fe.fightId, floor: fe.floor, floorAttempt: fe.floorAttempt, run, fight: lastFight });
          }
          floorResults.push({
            fightId: fe.fightId,
            floor: fe.floor,
            floorAttempt: fe.floorAttempt,
            mode: 'from_scratch',
            ok: true,
            parity: true,
            diffs: [],
            actionsReplayed: exec.actionsReplayed,
            summary: actual,
          });
          if (fe.outcome === 'won' && exec.fight.status === 'won') {
            run = advanceAfterLabFloorWin(run, exec.fight);
          } else if (fe.outcome === 'lost') {
            run = { ...run, phase: 'defeat' };
          }
        } else {
          scratchAlive = false;
          errors.push(
            `From-scratch Floor ${fe.floor} (attempt ${fe.floorAttempt}) diverged: ${diffs.map(d => `${d.field} ${d.actual}!=${d.expected}`).join(', ')}`
          );
        }
      } catch (err) {
        scratchAlive = false;
        errors.push(`From-scratch Floor ${fe.floor} error: ${err instanceof Error ? err.message : String(err)}`);
      }
    }

    if (!usedScratch) {
      // Fallback: replay this floor independently from its own pre-floor recording snapshot
      const single = replayLabFight(rec);
      if (single.run) run = single.run;
      if (single.fight) lastFight = single.fight;
      if (opts.captureStates && single.run && single.fight) {
        capturedFloors.push({ fightId: fe.fightId, floor: fe.floor, floorAttempt: fe.floorAttempt, run: single.run, fight: single.fight });
      }
      floorResults.push({
        fightId: fe.fightId,
        floor: fe.floor,
        floorAttempt: fe.floorAttempt,
        mode: 'floor_snapshot_fallback',
        ok: single.ok,
        parity: single.parity,
        diffs: single.diffs,
        actionsReplayed: single.actionsReplayed,
        summary: single.summary,
        error: single.error,
      });
      if (single.ok && single.run && single.fight && fe.outcome === 'won' && single.fight.status === 'won') {
        run = advanceAfterLabFloorWin(single.run, single.fight);
      } else if (single.run && fe.outcome === 'lost') {
        run = { ...single.run, phase: 'defeat' };
      }
    }
  }

  // If the final won floor has a postShopLog (e.g., player abandoned in Shop), replay that final shop too!
  const lastFloor = sortedFloors[sortedFloors.length - 1];
  if (
    scratchAlive &&
    lastFloor?.postShopLog &&
    !shopResults.some(s => s.forFloor === lastFloor.postShopLog!.forFloor)
  ) {
    if (run.phase === 'victory' && lastFloor.postShopLog.forFloor > LAB_FINAL_FLOOR) {
      run = continueLabEndless(run);
    }
    if (run.phase === 'shop') {
      const postRes = replayLabShopActions(run, lastFloor.postShopLog);
      run = postRes.run;
      shopResults.push(postRes.step);
      if (!postRes.step.shopParity) {
        errors.push(`Post-fight Shop before Floor ${lastFloor.postShopLog.forFloor} parity drift.`);
      }
    }
  }

  const allFloorsParity =
    floorResults.length > 0 && floorResults.every(f => f.ok && f.parity);
  const allShopsParity = shopResults.every(s => s.shopParity);
  const fullScratchParity =
    allFloorsParity &&
    allShopsParity &&
    floorResults.every(f => f.mode === 'from_scratch');

  return {
    ok: allFloorsParity,
    fullScratchParity,
    allFloorsParity,
    runId: input.runId,
    seed: input.seed,
    hero: input.hero,
    floors: floorResults,
    shops: shopResults,
    finalRun: run,
    finalFight: lastFight,
    ...(opts.captureStates ? { capturedFloors } : {}),
    errors,
  };
}

const asStr = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const asNum = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};
const asBool = (v: unknown): boolean =>
  v === true || v === 1 || (typeof v === 'string' && /^(?:true|1)$/i.test(v.trim()));
const asStrArray = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string');
  if (typeof v === 'string' && v.trim().startsWith('[')) {
    try {
      const parsed: unknown = JSON.parse(v);
      return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
    } catch { return []; }
  }
  return [];
};
const asShopLog = (v: unknown): LabShopVisitLog | null => {
  let obj: unknown = v;
  if (typeof v === 'string' && v.trim().startsWith('{')) {
    try { obj = JSON.parse(v); } catch { return null; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return null;
  const rec = obj as Record<string, unknown>;
  if (typeof rec.forFloor !== 'number' || !Array.isArray(rec.rolls)) return null;
  return rec as unknown as LabShopVisitLog;
};

/**
 * Convenience adapter: turns raw PostHog `fight_ended` event rows for one `lab_run_id`
 * directly into a `LabRunReplayInput` ready for `replayLabRun(...)`!
 */
export function buildLabRunReplayInputFromEvents(
  rawEvents: readonly { uuid?: unknown; timestamp?: unknown; properties?: Record<string, unknown> }[]
): LabRunReplayInput | null {
  if (!rawEvents || rawEvents.length === 0) return null;

  const dedup = new Map<string, { props: Record<string, unknown>; ts: string; rec: LabFightRecording | null }>();
  for (const ev of rawEvents) {
    const props = (ev.properties && typeof ev.properties === 'object'
      ? ev.properties
      : (ev as unknown as Record<string, unknown>)) ?? {};
    const fightId = asStr(props.fight_id) || asStr(ev.uuid) || `ev-${dedup.size}`;
    const rawRec = props.lab_fight_recording ?? props.recording;
    const rec = rawRec ? deserializeLabRecording(rawRec) : null;
    const prev = dedup.get(fightId);
    if (!prev || (!prev.rec && rec)) {
      dedup.set(fightId, { props, ts: asStr(ev.timestamp), rec });
    }
  }

  const ordered = [...dedup.entries()]
    .map(([fightId, entry]) => ({
      fightId,
      props: entry.props,
      ts: entry.ts,
      rec: entry.rec,
      floor: Math.max(1, Math.round(asNum(entry.props.lab_floor) ?? asNum(entry.props.level_order) ?? 1)),
      floorAttempt: Math.max(1, Math.round(asNum(entry.props.lab_floor_attempt) ?? 1)),
    }))
    .sort((a, b) => a.floor - b.floor || a.floorAttempt - b.floorAttempt || a.ts.localeCompare(b.ts));

  const first = ordered[0];
  if (!first) return null;
  const firstRunInit = (first.rec?.initial.run ?? {}) as Record<string, unknown>;
  const hero = (asStr(first.props.fighter) || asStr(first.rec?.heroId) || 'Orange Tabby') as CharacterName;
  const seed = asNum(first.props.seed) ?? first.rec?.seed ?? 4242;
  const difficulty = (asStr(first.props.lab_difficulty) || asStr(first.rec?.difficulty) || 'standard') as LabDifficultyId;
  const runId = asStr(first.props.lab_run_id) || `lab-${seed}`;
  const isCoop = asBool(first.props.lab_is_coop);

  // Prefer explicit `lab_unlocked_item_ids`, fallback to Floor 1 recording's `initial.run.unlockedItems`
  const topUnlocked = asStrArray(first.props.lab_unlocked_item_ids);
  const recUnlocked = asStrArray(firstRunInit.unlockedItems);
  const unlockedItems = topUnlocked.length > 0 ? topUnlocked : recUnlocked;

  const isFirstRun =
    first.props.lab_is_first_run !== undefined
      ? asBool(first.props.lab_is_first_run)
      : asBool(firstRunInit.isFirstRun);

  return {
    runId,
    hero,
    seed,
    difficulty,
    unlockedItems,
    isFirstRun,
    isCoop,
    floors: ordered.map(o => ({
      fightId: o.fightId,
      floor: o.floor,
      floorAttempt: o.floorAttempt,
      outcome: asStr(o.props.outcome) || 'unknown',
      endReason: asStr(o.props.end_reason) || null,
      recording: o.rec,
      shopLog: asShopLog(o.props.lab_shop_log),
      postShopLog: asShopLog(o.props.lab_post_shop_log),
    })),
  };
}
