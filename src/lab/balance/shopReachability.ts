/**
 * Gate B — Deterministic Monte-Carlo Shop Reachability Auditor (`src/lab/balance/shopReachability.ts`).
 *
 * Pure TypeScript (zero RN / fs dependencies). Drives the REAL `generateLabShop`,
 * `createLabTreasurePreview`, `buyLabShopOffer`, and `rerollLabShop` across Shops 1–5 (Floors 2–6)
 * for all 14 archetypes in `LAB_ARCHETYPE_MANIFEST` (Native Hero + Neutral Pivot cohorts),
 * plus dedicated Full-Belt `Buy & Fuse`, Shop-2 Blackout, T3/T4 Craft, and Coin-Pollution probes.
 */
import type { CharacterName } from '@/types';
import {
  LAB_ENEMIES,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFTS,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from '../catalog';
import {
  buyLabShopOffer,
  claimLabTreasureChoice,
  computeLabHiddenChestChancePct,
  createLabRunForFighter,
  createLabTreasurePreview,
  generateLabShop,
  nextLabRand,
  rerollLabShop,
  skipLabTreasureChest,
  targetLabBoardSize,
} from '../engine';
import { HERO, NEUTRAL_SIM_FIGHTER } from '../heroRules';
import { canBuyAndFuse, normalizeWeaponSlots } from '../unions';
import type { LabRunState } from '../types';
import {
  LAB_ARCHETYPE_MANIFEST,
  type LabArchetypeId,
  type LabArchetypeSpec,
} from './archetypeManifest';

export const SHOP_REACHABILITY_TARGETS = {
  /** P(>=1 non-sig core scaler seen by Shop 3 [Floor 4]) */
  nativeS3Min0rr: 0.70,
  nativeS3Min1rr: 0.85,
  pivotS3Min1rr: 0.72,
  /** P(>=2 distinct core pieces seen across 5 Shops) */
  native2PlusMin0rr: 0.55,
  native2PlusMin1rr: 0.78,
  pivot2PlusMin1rr: 0.65,
  /** Whiff Rate (0 non-sig core scalers seen across 5 Shops) */
  nativeWhiffMax0rr: 0.30,
  nativeWhiffMax1rr: 0.15,
  pivotWhiffMax1rr: 0.22,
  /** Shop-2 non-signature relic average offers per visit (0% blackout!) */
  shop2MinNonSigRelics: 1.0,
  shop2MaxBlackoutRate: 0.05,
  /** T3/T4 craft sight rate across 5 Shops (1 rr/shop) */
  t3t4CraftMinSight1rr: 0.18,
  /** Full-belt Buy & Fuse weapon offer rate when at maxWeapons */
  fullBeltFuseMinRate: 0.30,
  /** Non-coin build coin-relic share of offered relics when holding 60+ coins */
  coinPollutionMaxShare: 0.24,
} as const;

export interface ArchetypeReachabilityRow {
  archetypeId: LabArchetypeId;
  name: string;
  cohort: 'native' | 'pivot';
  heroLabel: string;
  rerollsPerShop: 0 | 1;
  runs: number;
  p1ByShop3: number;
  p2PlusAll5: number;
  whiffRate: number;
  avgDistinctSeen: number;
  shop2AvgNonSigRelics: number;
  shop2BlackoutRate: number;
  passed: boolean;
  notes: string[];
}

export interface CraftSightRow {
  id: string;
  name: string;
  rarity: number;
  sightRate1rr: number;
  avgSeenPerRun1rr: number;
  passed: boolean;
}

export interface ShopReachabilityReport {
  runsPerCell: number;
  rows: ArchetypeReachabilityRow[];
  t3t4Crafts: CraftSightRow[];
  fullBeltFuseRatePanda: number;
  fullBeltFuseRateStd: number;
  nonCoinBuildCoinRelicShare: number;
  shop2OverallBlackoutRate: number;
  shop2OverallAvgNonSigRelics: number;
  passed: boolean;
  hardFailures: string[];
  advisoryNotes: string[];
}

const round3 = (n: number): number => Math.round(n * 1000) / 1000;
const round1 = (n: number): number => Math.round(n * 10) / 10;

const makeNeutralShopRun = (seed: number, coreWeapons: readonly string[]): LabRunState => {
  const base = createLabRunForFighter('Corgi', seed, { difficulty: 'standard' });
  const ws = [...coreWeapons];
  return {
    ...base,
    fighter: NEUTRAL_SIM_FIGHTER,
    maxWeapons: HERO.defaultMaxWeapons,
    freeShopRolls: 0,
    clockSpeedMult: 1,
    clockStartMult: 1,
    bloodShopHearts: false,
    mirrorBoard: false,
    zeroBaseMatchDmg: false,
    cairnSlot: undefined,
    slotPower: new Array<number>(base.slotPower.length).fill(0),
    boardSlotStamps: base.boardSlotStamps?.map(() => 'none'),
    maxHearts: HERO.defaultMaxHearts,
    hearts: HERO.defaultMaxHearts,
    coins: HERO.defaultStarterCoins,
    weapons: ws,
    weaponSlots: ws.map((id, i) => ({ uid: `pivot-${i}-${id}`, id })),
    attrs: { ...base.attrs, startingLinks: 0, luck: 0 },
  };
};

interface SingleClimbReach {
  saw1ByS3: boolean;
  distinctCoreSeen: number;
  shop2NonSigRelics: number;
  t3t4CraftsSeen: Set<string>;
  t3t4CraftHits: Record<string, number>;
  nonCoinRelicsOffered: number;
  coinRelicsOffered: number;
}

const simulateShopClimb = (
  spec: LabArchetypeSpec,
  cohort: 'native' | 'pivot',
  seed: number,
  rerollsPerShop: 0 | 1
): SingleClimbReach => {
  const hero = spec.nativeHeroes[0];
  let run =
    cohort === 'native'
      ? createLabRunForFighter(hero, seed, { difficulty: 'standard' })
      : makeNeutralShopRun(seed, spec.coreWeapons);

  const coreSet = new Set<string>(spec.shopTargets.coreScalers);
  const prefWeaponSet = new Set<string>(spec.shopTargets.preferWeapons);
  const prefCraftSet = new Set<string>(spec.shopTargets.preferCrafts);
  const distinctCore = new Set<string>();
  const t3t4CraftsSeen = new Set<string>();
  const t3t4CraftHits: Record<string, number> = {};

  let saw1ByS3 = false;
  let shop2NonSigRelics = 0;
  let nonCoinRelicsOffered = 0;
  let coinRelicsOffered = 0;

  const chestRngState = { rngState: (seed ^ 0x6c8e9cf5) | 0 };
  const chestRng = () => nextLabRand(chestRngState);

  // Shops 1..5 correspond to entering Shop after beating Floors 1..5 -> `run.floor` = 2..6
  for (let shopIdx = 1; shopIdx <= 5; shopIdx++) {
    const beatenFloor = shopIdx;
    const reward = (LAB_ENEMIES[beatenFloor - 1]?.coinReward ?? 70) + 18;
    run = {
      ...run,
      floor: beatenFloor + 1,
      phase: 'shop',
      coins: run.coins + reward,
      attrs: { ...run.attrs, totalCoinsEarned: run.attrs.totalCoinsEarned + reward },
    };

    // Simulate Hidden Treasure Chest at real drop rate (baseline ~33% + luck/map)
    const chestPct = computeLabHiddenChestChancePct(run.attrs.luck, run);
    if (chestRng() * 100 < chestPct) {
      const chest = createLabTreasurePreview(run, beatenFloor, 4);
      run = { ...run, pendingTreasure: chest };
      let bestChoice = -1;
      for (let ci = 0; ci < chest.choices.length; ci++) {
        const ch = chest.choices[ci];
        if (coreSet.has(ch.itemId)) {
          distinctCore.add(ch.itemId);
          if (shopIdx <= 3) saw1ByS3 = true;
          if (bestChoice < 0) bestChoice = ci;
        } else if (ch.kind === 'weapon' && prefWeaponSet.has(ch.itemId) && bestChoice < 0) {
          bestChoice = ci;
        }
      }
      if (bestChoice >= 0) {
        const claimed = claimLabTreasureChoice(run, bestChoice);
        run = claimed.claimed ? claimed.run : skipLabTreasureChest(run);
      } else {
        run = skipLabTreasureChest(run);
      }
    }

    // Generate initial Shop roll
    const gen = generateLabShop(run, 0, run.lockedShopOffers);
    run = gen.run;

    const inspectAndBuy = (isInitialShop2: boolean) => {
      if (!run.shop) return;
      for (const offer of run.shop.offers) {
        if (offer.sold) continue;
        if (isInitialShop2 && offer.kind === 'relic' && !offer.signature) {
          shop2NonSigRelics += 1;
        }
        if (coreSet.has(offer.itemId)) {
          distinctCore.add(offer.itemId);
          if (shopIdx <= 3) saw1ByS3 = true;
        }
        if (offer.kind === 'craft') {
          const cDef = LAB_SHOP_CRAFT_MAP.get(offer.itemId);
          if (cDef && cDef.rarity >= 3) {
            t3t4CraftsSeen.add(offer.itemId);
            t3t4CraftHits[offer.itemId] = (t3t4CraftHits[offer.itemId] ?? 0) + 1;
          }
        }
        if (offer.kind === 'relic' && !offer.signature) {
          const rDef = LAB_RELIC_MAP.get(offer.itemId);
          if (rDef) {
            nonCoinRelicsOffered += 1;
            if (rDef.from.includes('coins')) coinRelicsOffered += 1;
          }
        }
      }

      // Buy matching archetype items so dynamic build profile evolves realistically across Shops 1–5!
      for (let idx = 0; idx < (run.shop?.offers.length ?? 0); idx++) {
        if (!run.shop) break;
        const offer = run.shop.offers[idx];
        if (!offer || offer.sold || run.coins < offer.price) continue;
        const want =
          offer.signature ||
          coreSet.has(offer.itemId) ||
          (offer.kind === 'weapon' && prefWeaponSet.has(offer.itemId) && run.weapons.length < 4) ||
          (offer.kind === 'craft' && prefCraftSet.has(offer.itemId));
        if (!want) continue;
        const cDef = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
        const targetSlot = cDef?.boardTileStamp ? Math.min(4, targetLabBoardSize(run) - 1) : undefined;
        run = buyLabShopOffer(run, idx, targetSlot !== undefined ? { targetSlot } : undefined);
      }
    };

    inspectAndBuy(shopIdx === 2);

    // Free rerolls + configured paid rerolls (0 or 1 per shop)
    let paidLeft = rerollsPerShop;
    for (let step = 0; step < 3; step++) {
      if (!run.shop) break;
      const hasFree = run.shop.freeRerollsLeft > 0;
      const canPaid = paidLeft > 0 && run.coins >= run.shop.rerollCost + 12;
      if (!hasFree && !canPaid) break;
      if (!hasFree) paidLeft -= 1;
      const before = run.stats.shopRerolls;
      run = rerollLabShop(run);
      if (run.stats.shopRerolls === before) break;
      inspectAndBuy(false);
    }
  }

  return {
    saw1ByS3,
    distinctCoreSeen: distinctCore.size,
    shop2NonSigRelics,
    t3t4CraftsSeen,
    t3t4CraftHits,
    nonCoinRelicsOffered,
    coinRelicsOffered,
  };
};

const probeFullBeltBuyAndFuse = (fighter: CharacterName, weapons: readonly string[], trials: number): number => {
  let offersWithFusable = 0;
  for (let i = 0; i < trials; i++) {
    const base = createLabRunForFighter(fighter, 91000 + i * 37, { difficulty: 'standard' });
    const fullRun: LabRunState = {
      ...base,
      floor: 4,
      phase: 'shop',
      coins: 95,
      weapons: [...weapons],
      weaponSlots: weapons.map((id, idx) => ({ uid: `fb-${idx}-${id}`, id })),
    };
    const { shop } = generateLabShop(fullRun, 0, []);
    const synced: LabRunState = { ...fullRun, weaponSlots: normalizeWeaponSlots(fullRun) };
    const hasFusableWeapon = shop.offers.some(
      o => o.kind === 'weapon' && canBuyAndFuse(synced, o.itemId, 0).matches.length > 0
    );
    if (hasFusableWeapon) offersWithFusable += 1;
  }
  return round3(offersWithFusable / Math.max(1, trials));
};

export const runShopReachabilityAudit = (opts?: {
  runsPerCell?: number;
  seedOffset?: number;
}): ShopReachabilityReport => {
  const runsPerCell = Math.max(50, opts?.runsPerCell ?? 500);
  const seedOffset = opts?.seedOffset ?? 0;
  const rows: ArchetypeReachabilityRow[] = [];
  const hardFailures: string[] = [];
  const advisoryNotes: string[] = [];

  const t3t4CraftDefs = LAB_SHOP_CRAFTS.filter(c => c.rarity >= 3);
  const craftRunSawCounts: Record<string, number> = {};
  const craftTotalHits: Record<string, number> = {};
  let craftDenominatorRuns = 0;

  let shop2TotalVisits = 0;
  let shop2TotalNonSig = 0;
  let shop2TotalBlackouts = 0;

  const NON_COIN_ARCHS = new Set<LabArchetypeId>(['lasers', 'marks', 'bolts', 'explosions']);
  let pollNonCoinDenom = 0;
  let pollCoinNum = 0;

  const evaluateCohort = (spec: LabArchetypeSpec, cohort: 'native' | 'pivot', rerollsPerShop: 0 | 1) => {
    let saw1S3 = 0;
    let saw2Plus = 0;
    let whiffs = 0;
    let sumDistinct = 0;
    let sumS2NonSig = 0;
    let s2Blackouts = 0;

    for (let i = 0; i < runsPerCell; i++) {
      const seed = 70000 + seedOffset + LAB_ARCHETYPE_MANIFEST.indexOf(spec) * 997 + (cohort === 'pivot' ? 50000 : 0) + rerollsPerShop * 25000 + i * 17;
      const res = simulateShopClimb(spec, cohort, seed, rerollsPerShop);
      if (res.saw1ByS3) saw1S3 += 1;
      if (res.distinctCoreSeen >= 2) saw2Plus += 1;
      if (res.distinctCoreSeen === 0) whiffs += 1;
      sumDistinct += res.distinctCoreSeen;
      sumS2NonSig += res.shop2NonSigRelics;
      if (res.shop2NonSigRelics === 0) s2Blackouts += 1;

      if (cohort === 'native' && rerollsPerShop === 1) {
        craftDenominatorRuns += 1;
        for (const cid of res.t3t4CraftsSeen) craftRunSawCounts[cid] = (craftRunSawCounts[cid] ?? 0) + 1;
        for (const [cid, hits] of Object.entries(res.t3t4CraftHits)) craftTotalHits[cid] = (craftTotalHits[cid] ?? 0) + hits;
        shop2TotalVisits += 1;
        shop2TotalNonSig += res.shop2NonSigRelics;
        if (res.shop2NonSigRelics === 0) shop2TotalBlackouts += 1;
        if (NON_COIN_ARCHS.has(spec.id)) {
          pollNonCoinDenom += res.nonCoinRelicsOffered;
          pollCoinNum += res.coinRelicsOffered;
        }
      }
    }

    const p1ByShop3 = round3(saw1S3 / runsPerCell);
    const p2PlusAll5 = round3(saw2Plus / runsPerCell);
    const whiffRate = round3(whiffs / runsPerCell);
    const avgDistinctSeen = round1(sumDistinct / runsPerCell);
    const shop2AvgNonSigRelics = round1(sumS2NonSig / runsPerCell);
    const shop2BlackoutRate = round3(s2Blackouts / runsPerCell);

    const notes: string[] = [];
    if (cohort === 'native' && rerollsPerShop === 0) {
      if (p1ByShop3 < SHOP_REACHABILITY_TARGETS.nativeS3Min0rr) {
        notes.push(`0rr S3 ${Math.round(p1ByShop3 * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.nativeS3Min0rr * 100)}%`);
      }
      if (whiffRate > SHOP_REACHABILITY_TARGETS.nativeWhiffMax0rr) {
        notes.push(`0rr whiff ${Math.round(whiffRate * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.nativeWhiffMax0rr * 100)}%`);
      }
    } else if (cohort === 'native' && rerollsPerShop === 1) {
      if (p1ByShop3 < SHOP_REACHABILITY_TARGETS.nativeS3Min1rr) {
        notes.push(`1rr S3 ${Math.round(p1ByShop3 * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.nativeS3Min1rr * 100)}%`);
      }
      if (p2PlusAll5 < SHOP_REACHABILITY_TARGETS.native2PlusMin1rr) {
        notes.push(`1rr 2+ ${Math.round(p2PlusAll5 * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.native2PlusMin1rr * 100)}%`);
      }
      if (whiffRate > SHOP_REACHABILITY_TARGETS.nativeWhiffMax1rr) {
        notes.push(`1rr whiff ${Math.round(whiffRate * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.nativeWhiffMax1rr * 100)}%`);
      }
      if (shop2BlackoutRate > SHOP_REACHABILITY_TARGETS.shop2MaxBlackoutRate) {
        notes.push(`S2 blackout ${Math.round(shop2BlackoutRate * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.shop2MaxBlackoutRate * 100)}%`);
      }
    } else if (cohort === 'pivot' && rerollsPerShop === 1) {
      if (p1ByShop3 < SHOP_REACHABILITY_TARGETS.pivotS3Min1rr) {
        notes.push(`pivot S3 ${Math.round(p1ByShop3 * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.pivotS3Min1rr * 100)}%`);
      }
      if (whiffRate > SHOP_REACHABILITY_TARGETS.pivotWhiffMax1rr) {
        notes.push(`pivot whiff ${Math.round(whiffRate * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.pivotWhiffMax1rr * 100)}%`);
      }
    }

    const passed = notes.length === 0;
    if (!passed) {
      if (cohort === 'native' && rerollsPerShop === 1 && whiffRate > SHOP_REACHABILITY_TARGETS.nativeWhiffMax1rr) {
        hardFailures.push(`[Gate B] ${spec.id} (native 1rr): ${notes.join('; ')}`);
      } else if (cohort === 'pivot' && rerollsPerShop === 1 && whiffRate > SHOP_REACHABILITY_TARGETS.pivotWhiffMax1rr) {
        hardFailures.push(`[Gate B] ${spec.id} (pivot 1rr): ${notes.join('; ')}`);
      } else {
        advisoryNotes.push(`[Gate B] ${spec.id} (${cohort} ${rerollsPerShop}rr): ${notes.join('; ')}`);
      }
    }

    rows.push({
      archetypeId: spec.id,
      name: spec.name,
      cohort,
      heroLabel: cohort === 'native' ? spec.nativeHeroes[0] : 'Neutral Pivot',
      rerollsPerShop,
      runs: runsPerCell,
      p1ByShop3,
      p2PlusAll5,
      whiffRate,
      avgDistinctSeen,
      shop2AvgNonSigRelics,
      shop2BlackoutRate,
      passed,
      notes,
    });
  };

  for (const spec of LAB_ARCHETYPE_MANIFEST) {
    evaluateCohort(spec, 'native', 0);
    evaluateCohort(spec, 'native', 1);
    evaluateCohort(spec, 'pivot', 1);
  }

  const t3t4Crafts: CraftSightRow[] = t3t4CraftDefs.map(c => {
    const sightRate1rr = round3((craftRunSawCounts[c.id] ?? 0) / Math.max(1, craftDenominatorRuns));
    const avgSeenPerRun1rr = round3((craftTotalHits[c.id] ?? 0) / Math.max(1, craftDenominatorRuns));
    const passed = sightRate1rr >= SHOP_REACHABILITY_TARGETS.t3t4CraftMinSight1rr;
    if (!passed) {
      advisoryNotes.push(
        `[Gate B] T${c.rarity} craft '${c.id}' 1rr sight rate ${Math.round(sightRate1rr * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.t3t4CraftMinSight1rr * 100)}%`
      );
    }
    return { id: c.id, name: c.name, rarity: c.rarity, sightRate1rr, avgSeenPerRun1rr, passed };
  });

  const fullBeltFuseRatePanda = probeFullBeltBuyAndFuse('Panda', ['trash-compactor', 'blast-powder', 'proximity-mine'], 200);
  const fullBeltFuseRateStd = probeFullBeltBuyAndFuse(
    'Emperor Penguin',
    ['prismatic-ray', 'prism-compass', 'mirror-splitter', 'blast-powder', 'echo-stone', 'keen-dagger'],
    200
  );
  if (fullBeltFuseRatePanda < SHOP_REACHABILITY_TARGETS.fullBeltFuseMinRate) {
    hardFailures.push(
      `[Gate B] Full-belt Buy & Fuse (Panda 3/3) offer rate ${Math.round(fullBeltFuseRatePanda * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.fullBeltFuseMinRate * 100)}%`
    );
  }
  if (fullBeltFuseRateStd < SHOP_REACHABILITY_TARGETS.fullBeltFuseMinRate) {
    hardFailures.push(
      `[Gate B] Full-belt Buy & Fuse (6/6) offer rate ${Math.round(fullBeltFuseRateStd * 100)}% < ${Math.round(SHOP_REACHABILITY_TARGETS.fullBeltFuseMinRate * 100)}%`
    );
  }

  const shop2OverallBlackoutRate = round3(shop2TotalBlackouts / Math.max(1, shop2TotalVisits));
  const shop2OverallAvgNonSigRelics = round1(shop2TotalNonSig / Math.max(1, shop2TotalVisits));
  if (shop2OverallBlackoutRate > SHOP_REACHABILITY_TARGETS.shop2MaxBlackoutRate) {
    hardFailures.push(
      `[Gate B] Shop-2 non-signature relic blackout rate ${Math.round(shop2OverallBlackoutRate * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.shop2MaxBlackoutRate * 100)}%`
    );
  }

  const nonCoinBuildCoinRelicShare = round3(pollCoinNum / Math.max(1, pollNonCoinDenom));
  if (nonCoinBuildCoinRelicShare > SHOP_REACHABILITY_TARGETS.coinPollutionMaxShare) {
    advisoryNotes.push(
      `[Gate B] Non-coin build coin-relic share ${Math.round(nonCoinBuildCoinRelicShare * 100)}% > ${Math.round(SHOP_REACHABILITY_TARGETS.coinPollutionMaxShare * 100)}%`
    );
  }

  void LAB_WEAPON_MAP;

  return {
    runsPerCell,
    rows,
    t3t4Crafts,
    fullBeltFuseRatePanda,
    fullBeltFuseRateStd,
    nonCoinBuildCoinRelicShare,
    shop2OverallBlackoutRate,
    shop2OverallAvgNonSigRelics,
    passed: hardFailures.length === 0,
    hardFailures,
    advisoryNotes,
  };
};

export const formatShopReachabilityMarkdown = (report: ShopReachabilityReport): string => {
  const lines: string[] = [
    `## Gate B — Monte-Carlo Shop Reachability (${report.runsPerCell} climbs/cell · Verdict: **${report.passed ? 'PASS' : 'FAIL'}**)`,
    '',
    `Shop-2 Blackout: **${Math.round(report.shop2OverallBlackoutRate * 100)}%** (avg **${report.shop2OverallAvgNonSigRelics}** non-sig relics) · ` +
      `Full-Belt Buy & Fuse: Panda **${Math.round(report.fullBeltFuseRatePanda * 100)}%**, 6-Slot **${Math.round(report.fullBeltFuseRateStd * 100)}%** · ` +
      `Non-Coin Coin-Relic Share: **${Math.round(report.nonCoinBuildCoinRelicShare * 100)}%**`,
    '',
    '| Archetype | Cohort | RR | P(>=1 by S3) | P(>=2 in 5S) | Whiff % | Avg Seen | S2 Non-Sig | Verdict |',
    '|---|---|---:|---:|---:|---:|---:|---:|---|',
    ...report.rows
      .filter(r => r.rerollsPerShop === 1)
      .map(
        r =>
          `| ${r.name} | ${r.heroLabel} | ${r.rerollsPerShop} | ${Math.round(r.p1ByShop3 * 100)}% | ${Math.round(r.p2PlusAll5 * 100)}% | **${Math.round(r.whiffRate * 100)}%** | ${r.avgDistinctSeen} | ${r.shop2AvgNonSigRelics} (${Math.round(r.shop2BlackoutRate * 100)}% bo) | ${r.passed ? 'PASS' : 'TUNE'} |`
      ),
    '',
    '### T3/T4 Craft Sight Rates (5 Shops, 1 rr/shop)',
    '',
    '| Craft | Tier | Sight % (1rr) | Avg Seen/Run | Verdict |',
    '|---|---:|---:|---:|---|',
    ...report.t3t4Crafts.map(
      c => `| ${c.name} (\`${c.id}\`) | T${c.rarity} | **${Math.round(c.sightRate1rr * 100)}%** | ${c.avgSeenPerRun1rr.toFixed(2)} | ${c.passed ? 'PASS' : 'TUNE'} |`
    ),
    '',
  ];
  return lines.join('\n');
};
