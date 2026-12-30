#!/usr/bin/env npx tsx
/**
 * Summit Peak Shop, Choice & Full-Run PostHog Analyzer (`scripts/analyze-shop.ts`).
 *
 * Designed for both humans and agents to immediately debug what players are offered,
 * what they buy vs. lock vs. skip when affordable, why items get passed over (price / belt cap),
 * Treasure Chest pick rates, abandon-in-shop rates, and recent full runs.
 *
 * Examples:
 *   npm run analytics:shop -- --live
 *   npm run analytics:shop -- --live --era all --hero "Orange Tabby"
 *   npm run analytics:shop -- --file docs/posthog-live-sample.json --min-offers 1
 *   npm run analytics:shop -- --live --json
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { POSTHOG_PROJECT_ID } from '../src/analytics/config';
import {
  LAB_CRIMSON_DARE_MAP,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from '../src/lab/catalog';
import { LAB_SIGNATURE_SET } from '../src/lab/signatures';
import type { LabShopOfferKind, LabShopVisitLog } from '../src/lab/types';
import { parseShopVisitLog } from './lib/fetchGameById';
import {
  fetchBalanceEventsFromPostHog,
  loadLocalEnv,
  mdTable,
  parseCliFlags,
  resolveEraMinVersion,
} from './lib/posthogFetch';

export interface ShopItemPickMetric {
  id: string;
  name: string;
  kind: LabShopOfferKind | 'unknown';
  rarity: number | null;
  isSignature: boolean;
  timesOffered: number;
  timesAffordable: number;
  timesBeltBlocked: number;
  timesBought: number;
  timesLocked: number;
  timesSkippedAffordable: number;
  affordableRate: number | null;
  buyRate: number | null;
  buyWhenAffordableRate: number | null;
  boughtFightsDecided: number;
  boughtWinRate: number | null;
  skippedAffordableFightsDecided: number;
  skippedAffordableWinRate: number | null;
}

export interface ChestItemPickMetric {
  id: string;
  name: string;
  kind: LabShopOfferKind | 'unknown';
  timesOffered: number;
  timesPicked: number;
  chestSkipsWhenSeen: number;
  pickRate: number | null;
}

export interface ShopRunIndexRow {
  runId: string;
  hero: string;
  difficulty: string;
  highestFloor: number;
  finalOutcome: string;
  shopsLogged: number;
  totalBuys: number;
  totalRerolls: number;
  abandonedInShop: boolean;
  lastTimestamp: string;
}

export interface ShopAnalysisReport {
  totalRawEvents: number;
  labEventsKept: number;
  richShopVisits: number;
  legacyShopEventsOnly: number;
  distinctRuns: number;
  abandonedInShopVisits: number;
  economy: {
    avgCoinsIn: number | null;
    avgCoinsOut: number | null;
    avgUnspentPct: number | null;
    avgBuysPerShop: number | null;
    avgRerollsPerShop: number | null;
    freeRerollSharePct: number | null;
    healVisitPct: number | null;
    lockVisitPct: number | null;
    heartPayBuys: number;
    giftClaims: number;
    buyAndFuseCount: number;
    beltFuseCount: number;
    evolveCount: number;
    dareBuys: number;
    chestsSeen: number;
    chestsClaimed: number;
    chestsSkipped: number;
  };
  items: ShopItemPickMetric[];
  mostWanted: ShopItemPickMetric[];
  mostIgnoredWhenAffordable: ShopItemPickMetric[];
  mostPricedOrBeltBlocked: ShopItemPickMetric[];
  chests: ChestItemPickMetric[];
  recentRuns: ShopRunIndexRow[];
}

export interface AnalyzeShopOptions {
  includeDev?: boolean;
  soloOnly?: boolean;
  hero?: string;
  difficulty?: string;
  kind?: LabShopOfferKind;
  minOffers?: number;
}

const r1 = (n: number): number => Math.round(n * 10) / 10;
const r3 = (n: number): number => Math.round(n * 1000) / 1000;
const pctStr = (v: number | null): string => (v === null ? '—' : `${r1(v * 100)}%`);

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

const resolveCatalogMeta = (id: string): { name: string; kind: LabShopOfferKind | 'unknown'; rarity: number | null; isSignature: boolean } => {
  const w = LAB_WEAPON_MAP.get(id);
  if (w) return { name: w.name, kind: 'weapon', rarity: w.rarity, isSignature: false };
  const r = LAB_RELIC_MAP.get(id);
  if (r) return { name: r.name, kind: 'relic', rarity: r.rarity, isSignature: LAB_SIGNATURE_SET.has(id) };
  const c = LAB_SHOP_CRAFT_MAP.get(id);
  if (c) return { name: c.name, kind: 'craft', rarity: c.rarity, isSignature: false };
  const d = LAB_CRIMSON_DARE_MAP.get(id);
  if (d) return { name: d.name, kind: 'dare', rarity: d.rarity, isSignature: false };
  return { name: id, kind: 'unknown', rarity: null, isSignature: false };
};

interface NormalizedShopEvent {
  fightId: string;
  runId: string;
  timestamp: string;
  hero: string;
  difficulty: string;
  floor: number;
  floorAttempt: number;
  outcome: string;
  isCoop: boolean;
  shopLog: LabShopVisitLog | null;
  postShopLog: LabShopVisitLog | null;
  hasLegacyOffers: boolean;
}

/**
 * Pure shop/choice analytics over raw PostHog `fight_ended` events (deduplicated across floor retries
 * and inclusive of abandon-in-shop visits via `lab_post_shop_log`).
 */
export function analyzeShopEvents(
  rawEvents: readonly Record<string, unknown>[],
  opts: AnalyzeShopOptions = {}
): ShopAnalysisReport {
  const includeDev = Boolean(opts.includeDev);
  const soloOnly = opts.soloOnly !== false;
  const heroFilter = opts.hero?.trim().toLowerCase() || null;
  const diffFilter = opts.difficulty?.trim().toLowerCase() || null;
  const kindFilter = opts.kind ?? null;
  const minOffers = Math.max(1, opts.minOffers ?? 1);

  const dedup = new Map<string, NormalizedShopEvent>();
  for (const raw of rawEvents) {
    const p = (raw.properties && typeof raw.properties === 'object'
      ? raw.properties
      : raw) as Record<string, unknown>;
    const mode = asStr(p.mode) || 'adventure';
    if (mode !== 'lab') continue;
    if (asBool(p.practice) || asStr(p.outcome) === 'practice') continue;
    const env = asStr(p.env).toLowerCase();
    if (!includeDev && env && env !== 'prod') continue;
    const isCoop = asBool(p.lab_is_coop);
    if (soloOnly && isCoop) continue;
    const funTags = asStrArray(p.fun_tags);
    if (funTags.includes('bug_in_game')) continue;

    const hero = asStr(p.fighter) || 'Unknown';
    if (heroFilter && hero.toLowerCase() !== heroFilter) continue;
    const difficulty = asStr(p.lab_difficulty) || 'standard';
    if (diffFilter && difficulty.toLowerCase() !== diffFilter) continue;

    const fightId = asStr(p.fight_id) || asStr(raw.uuid) || `ev-${dedup.size}`;
    const runId = asStr(p.lab_run_id) || fightId;
    const shopLog = parseShopVisitLog(p.lab_shop_log);
    const postShopLog = parseShopVisitLog(p.lab_post_shop_log);
    const legacyObj = p.lab_shop_offers && typeof p.lab_shop_offers === 'object'
      ? (p.lab_shop_offers as Record<string, unknown>)
      : null;
    const hasLegacyOffers = Boolean(
      legacyObj && (asStrArray(legacyObj.lastShop).length > 0 || asStrArray(legacyObj.lastChest).length > 0)
    );

    const prev = dedup.get(fightId);
    const cur: NormalizedShopEvent = {
      fightId,
      runId,
      timestamp: asStr(raw.timestamp),
      hero,
      difficulty,
      floor: Math.max(1, Math.round(asNum(p.lab_floor) ?? asNum(p.level_order) ?? 1)),
      floorAttempt: Math.max(1, Math.round(asNum(p.lab_floor_attempt) ?? 1)),
      outcome: asStr(p.outcome) || 'unknown',
      isCoop,
      shopLog,
      postShopLog,
      hasLegacyOffers,
    };
    if (!prev || (!prev.shopLog && cur.shopLog) || (!prev.postShopLog && cur.postShopLog)) {
      dedup.set(fightId, cur);
    }
  }

  const events = [...dedup.values()];
  const byRun = new Map<string, NormalizedShopEvent[]>();
  for (const e of events) {
    const arr = byRun.get(e.runId) ?? [];
    arr.push(e);
    byRun.set(e.runId, arr);
  }

  // Extract unique Shop visits across runs (pre-floor `shopLog` on attempt 1 + unplayed `postShopLog`!)
  interface VisitWithOutcome {
    log: LabShopVisitLog;
    nextFloorOutcome: string | null;
    abandoned: boolean;
  }
  const visits: VisitWithOutcome[] = [];
  let legacyShopEventsOnly = 0;
  const recentRuns: ShopRunIndexRow[] = [];

  for (const [runId, runEvents] of byRun.entries()) {
    runEvents.sort((a, b) => a.floor - b.floor || a.floorAttempt - b.floorAttempt || a.timestamp.localeCompare(b.timestamp));
    const seenForFloor = new Set<number>();
    let runShops = 0;
    let runBuys = 0;
    let runRerolls = 0;
    let runAbandoned = false;

    for (const ev of runEvents) {
      if (ev.shopLog && ev.floorAttempt <= 1 && !seenForFloor.has(ev.shopLog.forFloor)) {
        seenForFloor.add(ev.shopLog.forFloor);
        visits.push({ log: ev.shopLog, nextFloorOutcome: ev.outcome, abandoned: false });
        runShops += 1;
        runBuys += ev.shopLog.boughtIds.length;
        runRerolls += ev.shopLog.actions.filter(a => a.type === 'reroll').length;
      } else if (!ev.shopLog && ev.hasLegacyOffers && ev.floor >= 2 && ev.floorAttempt <= 1) {
        legacyShopEventsOnly += 1;
      }
    }
    for (const ev of runEvents) {
      if (ev.postShopLog && !seenForFloor.has(ev.postShopLog.forFloor)) {
        seenForFloor.add(ev.postShopLog.forFloor);
        const abandoned = Boolean(ev.postShopLog.leftInShop);
        visits.push({ log: ev.postShopLog, nextFloorOutcome: null, abandoned });
        runShops += 1;
        runBuys += ev.postShopLog.boughtIds.length;
        runRerolls += ev.postShopLog.actions.filter(a => a.type === 'reroll').length;
        if (abandoned) runAbandoned = true;
      }
    }

    const last = runEvents[runEvents.length - 1];
    recentRuns.push({
      runId,
      hero: runEvents[0].hero,
      difficulty: runEvents[0].difficulty,
      highestFloor: runEvents.reduce((m, e) => Math.max(m, e.floor), 1),
      finalOutcome: runAbandoned ? `left_in_shop` : last.outcome,
      shopsLogged: runShops,
      totalBuys: runBuys,
      totalRerolls: runRerolls,
      abandonedInShop: runAbandoned,
      lastTimestamp: last.timestamp,
    });
  }
  recentRuns.sort((a, b) => b.lastTimestamp.localeCompare(a.lastTimestamp));

  // Aggregate economy & per-item pick metrics
  let sumCoinsIn = 0;
  let sumCoinsOut = 0;
  let sumUnspentRatio = 0;
  let unspentDenom = 0;
  let totalBuys = 0;
  let totalRerolls = 0;
  let totalFreeRerolls = 0;
  let healVisits = 0;
  let lockVisits = 0;
  let heartPayBuys = 0;
  let giftClaims = 0;
  let buyAndFuseCount = 0;
  let beltFuseCount = 0;
  let evolveCount = 0;
  let dareBuys = 0;
  let chestsSeen = 0;
  let chestsClaimed = 0;
  let chestsSkipped = 0;
  let abandonedInShopVisits = 0;

  type ItemAcc = {
    offered: number;
    affordable: number;
    beltBlocked: number;
    bought: number;
    locked: number;
    skippedAff: number;
    boughtDecided: number;
    boughtWins: number;
    skipAffDecided: number;
    skipAffWins: number;
  };
  const itemMap = new Map<string, ItemAcc>();
  const getItem = (id: string): ItemAcc => {
    let a = itemMap.get(id);
    if (!a) {
      a = {
        offered: 0, affordable: 0, beltBlocked: 0, bought: 0, locked: 0, skippedAff: 0,
        boughtDecided: 0, boughtWins: 0, skipAffDecided: 0, skipAffWins: 0,
      };
      itemMap.set(id, a);
    }
    return a;
  };

  type ChestAcc = { offered: number; picked: number; skippedWhenSeen: number };
  const chestMap = new Map<string, ChestAcc>();
  const getChest = (id: string): ChestAcc => {
    let a = chestMap.get(id);
    if (!a) { a = { offered: 0, picked: 0, skippedWhenSeen: 0 }; chestMap.set(id, a); }
    return a;
  };

  for (const { log, nextFloorOutcome, abandoned } of visits) {
    if (abandoned) abandonedInShopVisits += 1;
    sumCoinsIn += log.coinsIn;
    sumCoinsOut += log.coinsOut;
    if (log.coinsIn > 0) {
      sumUnspentRatio += log.coinsOut / log.coinsIn;
      unspentDenom += 1;
    }
    if (log.healed) healVisits += 1;
    if (log.lockedOutIds.length > 0 || log.actions.some(a => a.type === 'lock')) lockVisits += 1;

    for (const act of log.actions) {
      if (act.type === 'buy') {
        totalBuys += 1;
        if (act.pay === 'heart') heartPayBuys += 1;
        if (act.pay === 'gift') giftClaims += 1;
        if (act.kind === 'dare') dareBuys += 1;
      } else if (act.type === 'buy_fuse') {
        totalBuys += 1;
        buyAndFuseCount += 1;
        if (act.pay === 'heart') heartPayBuys += 1;
        if (act.pay === 'gift') giftClaims += 1;
      } else if (act.type === 'fuse') {
        beltFuseCount += 1;
      } else if (act.type === 'evolve') {
        evolveCount += 1;
      } else if (act.type === 'reroll') {
        totalRerolls += 1;
        if (act.free) totalFreeRerolls += 1;
      }
    }

    if (log.chest && log.chest.choices.length > 0) {
      chestsSeen += 1;
      const isSkip = log.chest.pickedId === null && log.chest.skippedCoins !== undefined;
      if (log.chest.pickedId) chestsClaimed += 1;
      else if (isSkip) chestsSkipped += 1;
      for (const ch of log.chest.choices) {
        const ca = getChest(ch.id);
        ca.offered += 1;
        if (log.chest.pickedId === ch.id) ca.picked += 1;
        if (isSkip) ca.skippedWhenSeen += 1;
      }
    }

    const beltBlockedIds = new Set<string>();
    for (const r of log.rolls) {
      for (const o of r.offers) {
        if (o.beltBlocked) beltBlockedIds.add(o.id);
      }
    }
    const offeredSet = new Set(log.offeredIds);
    const affordableSet = new Set(log.affordableIds);
    const boughtSet = new Set(log.boughtIds);
    const lockedSet = new Set(log.lockedOutIds);
    const skipAffSet = new Set(log.skippedAffordableIds);
    const decided = nextFloorOutcome === 'won' || nextFloorOutcome === 'lost';
    const won = nextFloorOutcome === 'won';

    for (const id of offeredSet) {
      const a = getItem(id);
      a.offered += 1;
      if (affordableSet.has(id)) a.affordable += 1;
      else if (beltBlockedIds.has(id)) a.beltBlocked += 1;
      if (boughtSet.has(id)) {
        a.bought += 1;
        if (decided) { a.boughtDecided += 1; if (won) a.boughtWins += 1; }
      }
      if (lockedSet.has(id)) a.locked += 1;
      if (skipAffSet.has(id)) {
        a.skippedAff += 1;
        if (decided) { a.skipAffDecided += 1; if (won) a.skipAffWins += 1; }
      }
    }
  }

  const items: ShopItemPickMetric[] = [...itemMap.entries()]
    .map(([id, a]): ShopItemPickMetric => {
      const meta = resolveCatalogMeta(id);
      return {
        id,
        name: meta.name,
        kind: meta.kind,
        rarity: meta.rarity,
        isSignature: meta.isSignature,
        timesOffered: a.offered,
        timesAffordable: a.affordable,
        timesBeltBlocked: a.beltBlocked,
        timesBought: a.bought,
        timesLocked: a.locked,
        timesSkippedAffordable: a.skippedAff,
        affordableRate: a.offered > 0 ? r3(a.affordable / a.offered) : null,
        buyRate: a.offered > 0 ? r3(a.bought / a.offered) : null,
        buyWhenAffordableRate: a.affordable > 0 ? r3(a.bought / a.affordable) : null,
        boughtFightsDecided: a.boughtDecided,
        boughtWinRate: a.boughtDecided > 0 ? r3(a.boughtWins / a.boughtDecided) : null,
        skippedAffordableFightsDecided: a.skipAffDecided,
        skippedAffordableWinRate: a.skipAffDecided > 0 ? r3(a.skipAffWins / a.skipAffDecided) : null,
      };
    })
    .filter(m => m.timesOffered >= minOffers && (!kindFilter || m.kind === kindFilter))
    .sort((a, b) => (b.buyWhenAffordableRate ?? -1) - (a.buyWhenAffordableRate ?? -1) || b.timesOffered - a.timesOffered);

  const mostWanted = items
    .filter(m => m.timesAffordable >= minOffers && m.buyWhenAffordableRate !== null)
    .slice(0, 12);

  const mostIgnoredWhenAffordable = [...items]
    .filter(m => m.timesAffordable >= minOffers && m.buyWhenAffordableRate !== null)
    .sort((a, b) => (a.buyWhenAffordableRate ?? 2) - (b.buyWhenAffordableRate ?? 2) || b.timesSkippedAffordable - a.timesSkippedAffordable)
    .slice(0, 12);

  const mostPricedOrBeltBlocked = [...items]
    .filter(m => m.timesOffered >= minOffers && (m.affordableRate ?? 1) < 0.75)
    .sort((a, b) => (a.affordableRate ?? 1) - (b.affordableRate ?? 1) || b.timesOffered - a.timesOffered)
    .slice(0, 10);

  const chests: ChestItemPickMetric[] = [...chestMap.entries()]
    .map(([id, a]): ChestItemPickMetric => {
      const meta = resolveCatalogMeta(id);
      return {
        id,
        name: meta.name,
        kind: meta.kind,
        timesOffered: a.offered,
        timesPicked: a.picked,
        chestSkipsWhenSeen: a.skippedWhenSeen,
        pickRate: a.offered > 0 ? r3(a.picked / a.offered) : null,
      };
    })
    .filter(m => m.timesOffered >= minOffers && (!kindFilter || m.kind === kindFilter))
    .sort((a, b) => (b.pickRate ?? -1) - (a.pickRate ?? -1) || b.timesOffered - a.timesOffered);

  const vCount = visits.length;
  return {
    totalRawEvents: rawEvents.length,
    labEventsKept: events.length,
    richShopVisits: vCount,
    legacyShopEventsOnly,
    distinctRuns: byRun.size,
    abandonedInShopVisits,
    economy: {
      avgCoinsIn: vCount > 0 ? r1(sumCoinsIn / vCount) : null,
      avgCoinsOut: vCount > 0 ? r1(sumCoinsOut / vCount) : null,
      avgUnspentPct: unspentDenom > 0 ? r1((sumUnspentRatio / unspentDenom) * 100) : null,
      avgBuysPerShop: vCount > 0 ? r1(totalBuys / vCount) : null,
      avgRerollsPerShop: vCount > 0 ? r1(totalRerolls / vCount) : null,
      freeRerollSharePct: totalRerolls > 0 ? r1((totalFreeRerolls / totalRerolls) * 100) : null,
      healVisitPct: vCount > 0 ? r1((healVisits / vCount) * 100) : null,
      lockVisitPct: vCount > 0 ? r1((lockVisits / vCount) * 100) : null,
      heartPayBuys,
      giftClaims,
      buyAndFuseCount,
      beltFuseCount,
      evolveCount,
      dareBuys,
      chestsSeen,
      chestsClaimed,
      chestsSkipped,
    },
    items,
    mostWanted,
    mostIgnoredWhenAffordable,
    mostPricedOrBeltBlocked,
    chests,
    recentRuns: recentRuns.slice(0, 20),
  };
}

export function formatShopAnalysisMarkdown(report: ShopAnalysisReport, title = 'Summit Peak Shop & Choice Report'): string {
  const lines: string[] = [`# ${title}`, ''];
  lines.push(
    `- **Events:** ${report.labEventsKept} Summit Peak fights (${report.distinctRuns} runs) from ${report.totalRawEvents} raw events`,
    `- **Shop Visits Logged:** ${report.richShopVisits} rich traces (${report.abandonedInShopVisits} abandoned in shop)${report.legacyShopEventsOnly > 0 ? ` · ${report.legacyShopEventsOnly} legacy pre-trace shop fights` : ''}`
  );

  const e = report.economy;
  if (report.richShopVisits > 0) {
    lines.push(
      `- **Economy:** avg \`${e.avgCoinsIn ?? '—'}¢ -> ${e.avgCoinsOut ?? '—'}¢\` (${e.avgUnspentPct ?? '—'}% unspent) · \`${e.avgBuysPerShop ?? '—'}\` buys/shop · \`${e.avgRerollsPerShop ?? '—'}\` rerolls/shop (${e.freeRerollSharePct ?? '—'}% free)`,
      `- **Actions:** heal \`${e.healVisitPct ?? '—'}%\` · lock \`${e.lockVisitPct ?? '—'}%\` · Blood Shop heart buys \`${e.heartPayBuys}\` · Black Market gifts \`${e.giftClaims}\` · Buy+Fuse \`${e.buyAndFuseCount}\` · Belt Fuse \`${e.beltFuseCount}\` · Evos \`${e.evolveCount}\` · Dares \`${e.dareBuys}\``,
      `- **Chests:** ${e.chestsSeen} seen -> ${e.chestsClaimed} claimed, ${e.chestsSkipped} skipped for coins`,
      ''
    );
  } else {
    lines.push('', '_No rich `lab_shop_log` visits found yet in this slice. Play or pull events from builds after shop trace telemetry shipped._', '');
  }

  const itemRows = (list: readonly ShopItemPickMetric[]) =>
    list.map(m => [
      `${m.id}${m.isSignature ? ' ★' : ''}`,
      m.kind,
      m.rarity ? `T${m.rarity}` : '—',
      String(m.timesOffered),
      pctStr(m.affordableRate),
      String(m.timesBought),
      pctStr(m.buyWhenAffordableRate),
      String(m.timesLocked),
      String(m.timesSkippedAffordable),
      m.boughtWinRate !== null ? `${pctStr(m.boughtWinRate)} (n=${m.boughtFightsDecided})` : '—',
    ]);
  const headers = ['Item', 'Kind', 'Tier', 'Offered', 'Afford%', 'Bought', 'Buy|Aff%', 'Locked', 'Pass|Aff', 'Buy Win%'];
  const aligns: ('l' | 'r')[] = ['l', 'l', 'l', 'r', 'r', 'r', 'r', 'r', 'r', 'r'];

  if (report.mostWanted.length > 0) {
    lines.push('## Most Picked (When Affordable)', ...mdTable(headers, aligns, itemRows(report.mostWanted)), '');
  }
  if (report.mostIgnoredWhenAffordable.length > 0) {
    lines.push('## Most Ignored (Even When Affordable)', ...mdTable(headers, aligns, itemRows(report.mostIgnoredWhenAffordable)), '');
  }
  if (report.mostPricedOrBeltBlocked.length > 0) {
    lines.push('## Priced Out / Belt Blocked (<75% Affordable)', ...mdTable(headers, aligns, itemRows(report.mostPricedOrBeltBlocked)), '');
  }
  if (report.chests.length > 0) {
    lines.push(
      '## Treasure Chest Offer vs. Pick Rate',
      ...mdTable(
        ['Item', 'Kind', 'Offered', 'Picked', 'Pick%', 'Chest Skips'],
        ['l', 'l', 'r', 'r', 'r', 'r'],
        report.chests.slice(0, 15).map(c => [
          c.id, c.kind, String(c.timesOffered), String(c.timesPicked), pctStr(c.pickRate), String(c.chestSkipsWhenSeen),
        ])
      ),
      ''
    );
  }
  if (report.recentRuns.length > 0) {
    lines.push(
      '## Recent Runs (Drill In With `npm run game:inspect -- <runId> --run`)',
      ...mdTable(
        ['Run ID', 'Hero', 'Diff', 'Floor', 'Outcome', 'Shops', 'Buys', 'Rerolls'],
        ['l', 'l', 'l', 'r', 'l', 'r', 'r', 'r'],
        report.recentRuns.slice(0, 12).map(r => [
          r.runId, r.hero, r.difficulty, String(r.highestFloor), r.finalOutcome,
          String(r.shopsLogged), String(r.totalBuys), String(r.totalRerolls),
        ])
      ),
      ''
    );
  }
  return lines.join('\n');
}

async function main(): Promise<void> {
  loadLocalEnv();
  const flags = parseCliFlags(process.argv.slice(2));
  if (flags.help || flags.h) {
    console.log([
      'Usage:',
      '  npm run analytics:shop -- --live [--era current|all|<id>] [--min-version X.Y.Z] [--include-dev] [--all-modes]',
      '  npm run analytics:shop -- --file <path.json> [--hero "<Name>"] [--difficulty standard|challenging|hard]',
      '                           [--kind weapon|relic|craft|dare] [--min-offers 1] [--json] [--out <file>]',
    ].join('\n'));
    return;
  }

  let rawEvents: Record<string, unknown>[] = [];
  let label = 'Summit Peak Shop & Choice Report';

  if (flags.live) {
    const apiKey = process.env.POSTHOG_PERSONAL_API_KEY?.trim();
    if (!apiKey) {
      console.error('Missing POSTHOG_PERSONAL_API_KEY in environment / .env.local.');
      process.exit(1);
    }
    const eraArg = typeof flags.era === 'string' ? flags.era.trim() : 'current';
    const minVersion = typeof flags['min-version'] === 'string'
      ? flags['min-version']
      : resolveEraMinVersion(eraArg, 'lab');
    const maxRows = typeof flags['max-rows'] === 'string' && Number.isFinite(Number(flags['max-rows']))
      ? Math.max(1, Number(flags['max-rows'])) : 10_000;
    rawEvents = await fetchBalanceEventsFromPostHog({
      apiKey,
      apiHost: process.env.POSTHOG_API_HOST || 'https://us.posthog.com',
      projectId: POSTHOG_PROJECT_ID,
      minVersion,
      includeDev: Boolean(flags['include-dev']),
      mode: 'lab',
      maxRows,
    });
    label = `Summit Peak Shop & Choice Report (Live PostHog v${minVersion}+)`;
  } else {
    const filePath = typeof flags.file === 'string'
      ? path.resolve(flags.file)
      : path.resolve(__dirname, '../docs/posthog-live-sample.json');
    if (!fs.existsSync(filePath)) {
      console.error(`File not found: ${filePath}. Pass --live to query PostHog or --file <path.json>.`);
      process.exit(1);
    }
    const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as unknown;
    if (Array.isArray(parsed)) rawEvents = parsed as Record<string, unknown>[];
    else if (parsed && typeof parsed === 'object') {
      const obj = parsed as Record<string, unknown>;
      const list = obj.events ?? obj.results ?? obj.batch ?? obj.fights;
      if (Array.isArray(list)) rawEvents = list as Record<string, unknown>[];
    }
    label = `Summit Peak Shop & Choice Report (${path.basename(filePath)})`;
  }

  const rawKind = typeof flags.kind === 'string' ? flags.kind.trim().toLowerCase() : '';
  const kind = (['weapon', 'relic', 'craft', 'dare'].includes(rawKind) ? rawKind : undefined) as LabShopOfferKind | undefined;
  const minOffers = typeof flags['min-offers'] === 'string' && Number.isFinite(Number(flags['min-offers']))
    ? Math.max(1, Number(flags['min-offers']))
    : 1;

  const report = analyzeShopEvents(rawEvents, {
    includeDev: Boolean(flags['include-dev']),
    soloOnly: !flags['all-modes'],
    hero: typeof flags.hero === 'string' ? flags.hero : undefined,
    difficulty: typeof flags.difficulty === 'string' ? flags.difficulty : undefined,
    kind,
    minOffers,
  });

  const output = flags.json
    ? JSON.stringify(report, null, 2)
    : formatShopAnalysisMarkdown(report, label);

  if (typeof flags.out === 'string') {
    const abs = path.resolve(flags.out);
    fs.mkdirSync(path.dirname(abs), { recursive: true });
    fs.writeFileSync(abs, `${output}\n`, 'utf8');
    console.log(`Wrote shop analysis report -> ${abs}`);
  } else {
    console.log(output);
  }
}

if (require.main === module) {
  main().catch(err => {
    console.error(err instanceof Error ? err.message : String(err));
    process.exit(1);
  });
}
