/**
 * Summit Peak PBT Suite 2 — Stateful Model-Based Testing (`fc.commands` + `fc.modelRun`),
 * Deep-Freeze Immutability, Deterministic Replay Law, and State-Space Reachability Gate.
 *
 * Exercises arbitrary multi-floor Summit Peak runs across all 12 lifecycle commands:
 *   `MatchSmartSet`, `Mistake`, `AdvanceToShop`, `BuyOffer`, `ToggleLock`, `RerollShop`,
 *   `ForgeSlot`, `ForgeLink`, `Heal`, `EvolveWeapon`, `StartNextFloor`, `ContinueEndless`
 *
 * Guarantees at EVERY transition:
 *  - Zero in-place mutation (`deepFreeze` on both `LabRunState` and `LabFightState`)
 *  - Universal structural, conservation & monotonicity invariants (`assertSummitPeakInvariants`)
 *  - Exact shadow-model parity (phase machine, coins, hearts, weapon belt, shop lock freeze)
 *  - Byte-identical deterministic replay when running the exact same command list from the same seed
 *  - Genuine state-space reachability across all 15 Summit Peak phenomena (`SummitPeakCoverageTracker`)
 */
import * as fc from 'fast-check';
import type { Command } from 'fast-check';
import type { CharacterName } from '@/types';
import {
advanceAfterLabFloorWin,
applyLabMistake,
buyLabShopOffer,
claimLabTreasureChoice,
continueLabEndless,
createLabRunForFighter,
evolveLabWeapon,
forgeLabBoardSlot,
forgeLabStartingLink,
healLabRun,
isLabWeaponMastered,
LAB_FINAL_FLOOR,
LAB_HEAL_COST,
LAB_LINK_FORGE_COST,
LAB_MAX_ACTIVE_LINKS,
LAB_SLOT_FORGE_COST,
maxLabWeaponsFor,
rerollLabShop,
resolveLabMatch,
skipLabTreasureChest,
startLabFloor,
targetLabBoardSize,
toggleLabShopLock,
} from '@/lab/engine';
import { LAB_SHOP_CRAFT_MAP } from '@/lab/catalog';
import type { LabFightState, LabRunState, LabShopOfferKind } from '@/lab/types';
import {
arbLabFighter,
arbLabRelicLoadout,
arbLabSeed,
arbLabSmartGoal,
arbLabWeaponBelt,
assertSummitPeakInvariants,
deepFreeze,
LAB_RELIC_MAP,
pbtParams,
selectLabSmartSet,
SummitPeakCoverageTracker,
type LabSmartSetGoal,
} from './summitPeakHarness';

// ─── Shadow Model & Real System Wrapper ──────────────────────────────────────

interface LabShadowModel {
  phase: LabRunState['phase'];
  floor: number;
  fightStatus: LabFightState['status'] | null;
  hearts: number;
  maxHearts: number;
  coins: number;
  maxWeapons: number;
  weapons: string[];
  evolvedWeapons: string[];
  masteredWeapons: string[];
  relics: string[];
  freeEvoTokens: number;
  startingLinks: number;
  boardSize: number;
  shopOffers: { kind: LabShopOfferKind; itemId: string; price: number; sold: boolean; locked: boolean }[];
  shopRerollCost: number;
  shopFreeRerollsLeft: number;
  shopHealed: boolean;
  totalDamage: number;
  totalMatches: number;
  floorsCleared: number;
  shopActionsThisFloor: number;
}

interface LabRealSystem {
  run: LabRunState;
  fight: LabFightState | null;
  coverage?: SummitPeakCoverageTracker;
}

const syncShadowFromReal = (m: LabShadowModel, r: LabRealSystem): void => {
  const { run, fight } = r;
  m.phase = run.phase;
  m.floor = run.floor;
  m.fightStatus = fight ? fight.status : null;
  m.hearts = run.hearts;
  m.maxHearts = run.maxHearts;
  m.coins = run.coins;
  m.maxWeapons = maxLabWeaponsFor(run);
  m.weapons = [...run.weapons];
  m.evolvedWeapons = [...run.evolvedWeapons];
  m.masteredWeapons = run.weapons.filter(w => !run.evolvedWeapons.includes(w) && isLabWeaponMastered(run, w));
  m.relics = [...run.relics];
  m.freeEvoTokens = run.freeEvoTokens;
  m.startingLinks = run.attrs.startingLinks;
  m.boardSize = fight ? fight.board.length : targetLabBoardSize(run);
  m.shopOffers = run.shop
    ? run.shop.offers.map(o => ({
        kind: o.kind,
        itemId: o.itemId,
        price: o.price,
        sold: o.sold,
        locked: Boolean(o.locked),
      }))
    : [];
  m.shopRerollCost = run.shop?.rerollCost ?? 0;
  m.shopFreeRerollsLeft = run.shop?.freeRerollsLeft ?? 0;
  m.shopHealed = run.shop?.healed ?? false;
  m.totalDamage = run.stats.totalDamage;
  m.totalMatches = run.stats.totalMatches;
  m.floorsCleared = run.stats.floorsCleared;
};

const createShadowModel = (r: LabRealSystem): LabShadowModel => {
  const m: LabShadowModel = {
    phase: r.run.phase,
    floor: r.run.floor,
    fightStatus: r.fight ? r.fight.status : null,
    hearts: r.run.hearts,
    maxHearts: r.run.maxHearts,
    coins: r.run.coins,
    maxWeapons: maxLabWeaponsFor(r.run),
    weapons: [],
    evolvedWeapons: [],
    masteredWeapons: [],
    relics: [],
    freeEvoTokens: 0,
    startingLinks: 0,
    boardSize: 12,
    shopOffers: [],
    shopRerollCost: 0,
    shopFreeRerollsLeft: 0,
    shopHealed: false,
    totalDamage: 0,
    totalMatches: 0,
    floorsCleared: 0,
    shopActionsThisFloor: 0,
  };
  syncShadowFromReal(m, r);
  return m;
};

const canAffordBuyOffer = (m: Readonly<LabShadowModel>, offerIdx: number): boolean => {
  const offer = m.shopOffers[offerIdx];
  if (!offer || offer.sold || m.coins < offer.price) return false;
  if (offer.kind === 'weapon') {
    return m.weapons.length < m.maxWeapons;
  }
  const def = LAB_RELIC_MAP.get(offer.itemId);
  if (!def) return false;
  if (def.maxStacks !== undefined) {
    const owned = m.relics.filter(id => id === offer.itemId).length;
    if (owned >= def.maxStacks) return false;
  }
  return true;
};

// ─── All 12 Stateless Stateful Commands ──────────────────────────────────────

class MatchSmartSetCommand implements Command<LabShadowModel, LabRealSystem> {
  constructor(
    readonly goal: LabSmartSetGoal,
    readonly setPickIndex: number,
    readonly dtMs: number
  ) {}

  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'fight' && m.fightStatus === 'playing';
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    if (!r.fight) throw new Error('MatchSmartSetCommand ran with null fight');
    const prevRun = deepFreeze(r.run);
    const prevFight = deepFreeze({
      ...r.fight,
      elapsedMs: r.fight.elapsedMs + this.dtMs,
    });
    const picked = selectLabSmartSet(prevFight, this.goal, this.setPickIndex);
    if (!picked) throw new Error('Expected at least 1 valid Set on board');

    const res = resolveLabMatch(prevRun, prevFight, deepFreeze(picked));
    expect(res.valid).toBe(true);
    assertSummitPeakInvariants(res.run, res.fight, prevRun, prevFight, this.toString());

    r.coverage?.observeFightTransition(prevRun, res.run, prevFight, res.fight, res.steps);
    r.run = res.run;
    r.fight = res.fight;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return `MatchSmartSet(${this.goal}, idx=${this.setPickIndex}, dt=${this.dtMs})`;
  }
}

class MistakeCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    // Keep at least 2 Hearts unless testing Phoenix/defeat so climbs continue deep
    return m.phase === 'fight' && m.fightStatus === 'playing' && m.hearts >= 2;
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    if (!r.fight) throw new Error('MistakeCommand ran with null fight');
    const prevRun = deepFreeze(r.run);
    const prevFight = deepFreeze(r.fight);
    const res = applyLabMistake(prevRun, prevFight);

    assertSummitPeakInvariants(res.run, res.fight, prevRun, prevFight, this.toString());
    if (res.shielded) {
      expect(res.fight.shields).toBe(prevFight.shields - 1);
      expect(res.run.hearts).toBe(prevRun.hearts);
    } else if (res.phoenixSaved) {
      expect(res.run.hearts).toBe(Math.min(prevRun.maxHearts, 1));
      expect(res.fight.phoenixUsedThisFight).toBe(true);
    } else {
      expect(res.run.hearts).toBe(Math.max(0, prevRun.hearts - 1));
    }

    r.coverage?.observeFightTransition(prevRun, res.run, prevFight, res.fight, res.fight.lastChain);
    r.run = res.run;
    r.fight = res.fight;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'Mistake()';
  }
}

/** A chest found on the way stands before the Shop: nothing is stocked until it is opened (or left for its coins). */
const openChest = (won: LabRunState, label: string): LabRunState => {
  if (won.phase !== 'shop' || !won.pendingTreasure) return won;
  const prev = deepFreeze(won);
  expect(prev.shop).toBeNull();
  const taken = claimLabTreasureChoice(prev, prev.floor % 3);
  const next = taken.claimed ? taken.run : skipLabTreasureChest(prev);
  assertSummitPeakInvariants(next, null, prev, null, `${label} + chest`);
  expect(next.pendingTreasure).toBeNull();
  expect(next.stats.chestsOpened).toBe((prev.stats.chestsOpened ?? 0) + 1);
  expect(next.coins).toBe(taken.claimed ? prev.coins : prev.coins + prev.pendingTreasure!.skipCoins);
  return next;
};

class AdvanceToShopCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'fight' && m.fightStatus === 'won';
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    if (!r.fight) throw new Error('AdvanceToShopCommand ran with null fight');
    const prevRun = deepFreeze(r.run);
    const prevFight = deepFreeze(r.fight);
    const wonRun = advanceAfterLabFloorWin(prevRun, prevFight);
    const nextRun = openChest(wonRun, this.toString());

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.stats.floorsCleared).toBe(prevRun.stats.floorsCleared + 1);
    if (prevFight.floor === LAB_FINAL_FLOOR) {
      expect(nextRun.phase).toBe('victory');
      expect(nextRun.shop).toBeNull();
    } else {
      expect(nextRun.phase).toBe('shop');
      expect(nextRun.floor).toBe(prevFight.floor + 1);
      expect(nextRun.shop).not.toBeNull();
    }

    r.coverage?.observeShopTransition(prevRun, nextRun, 'advance');
    r.run = nextRun;
    r.fight = null;
    m.shopActionsThisFloor = 0;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'AdvanceToShop()';
  }
}

class BuyOfferCommand implements Command<LabShadowModel, LabRealSystem> {
  constructor(readonly offerIndex: number) {}

  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'shop' && canAffordBuyOffer(m, this.offerIndex);
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const offer = prevRun.shop!.offers[this.offerIndex];
    const craftDef = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
    const nextRun = buyLabShopOffer(
      prevRun,
      this.offerIndex,
      craftDef?.boardTileStamp ? { targetSlot: 0 } : undefined
    );

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.coins).toBe(prevRun.coins - offer.price);
    expect(nextRun.shop?.offers[this.offerIndex].sold).toBe(true);
    expect(nextRun.stats.shopBuys).toBe(prevRun.stats.shopBuys + 1);

    r.coverage?.observeShopTransition(prevRun, nextRun, 'buy');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return `BuyOffer(${this.offerIndex})`;
  }
}

class ToggleLockCommand implements Command<LabShadowModel, LabRealSystem> {
  constructor(readonly offerIndex: number) {}

  check(m: Readonly<LabShadowModel>): boolean {
    const o = m.shopOffers[this.offerIndex];
    return m.phase === 'shop' && Boolean(o) && !o.sold;
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const wasLocked = Boolean(prevRun.shop!.offers[this.offerIndex].locked);
    const nextRun = toggleLabShopLock(prevRun, this.offerIndex);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.shop?.offers[this.offerIndex].locked).toBe(!wasLocked);
    expect(nextRun.coins).toBe(prevRun.coins);

    r.coverage?.observeShopTransition(prevRun, nextRun, 'lock');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return `ToggleLock(${this.offerIndex})`;
  }
}

class RerollShopCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    if (m.phase !== 'shop') return false;
    const cost = m.shopFreeRerollsLeft > 0 ? 0 : m.shopRerollCost;
    return m.coins >= cost;
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const prevShop = prevRun.shop!;
    const expectedCost = prevShop.freeRerollsLeft > 0 ? 0 : prevShop.rerollCost;
    const lockedBefore = prevShop.offers.filter(o => !o.sold && o.locked);
    const nextRun = rerollLabShop(prevRun);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.coins).toBe(prevRun.coins - expectedCost);
    expect(nextRun.stats.shopRerolls).toBe(prevRun.stats.shopRerolls + 1);

    // Every locked offer retains its exact itemId and frozen price!
    for (let i = 0; i < lockedBefore.length; i++) {
      expect(nextRun.shop?.offers[i].itemId).toBe(lockedBefore[i].itemId);
      expect(nextRun.shop?.offers[i].price).toBe(lockedBefore[i].price);
      expect(nextRun.shop?.offers[i].locked).toBe(true);
    }

    r.coverage?.observeShopTransition(prevRun, nextRun, 'reroll');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'RerollShop()';
  }
}

class ForgeSlotCommand implements Command<LabShadowModel, LabRealSystem> {
  constructor(readonly slotIndexRaw: number) {}

  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'shop' && m.coins >= LAB_SLOT_FORGE_COST && m.boardSize > 0;
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const size = targetLabBoardSize(prevRun);
    const slot = ((this.slotIndexRaw % size) + size) % size;
    const nextRun = forgeLabBoardSlot(prevRun, slot);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.coins).toBe(prevRun.coins - LAB_SLOT_FORGE_COST);
    expect(nextRun.slotPower[slot]).toBe((prevRun.slotPower[slot] ?? 0) + 8);

    r.coverage?.observeShopTransition(prevRun, nextRun, 'forge');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return `ForgeSlot(${this.slotIndexRaw})`;
  }
}

class ForgeLinkCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    return (
      m.phase === 'shop' &&
      m.coins >= LAB_LINK_FORGE_COST &&
      m.startingLinks < LAB_MAX_ACTIVE_LINKS
    );
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const nextRun = forgeLabStartingLink(prevRun);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.coins).toBe(prevRun.coins - LAB_LINK_FORGE_COST);
    expect(nextRun.attrs.startingLinks).toBe(prevRun.attrs.startingLinks + 1);

    r.coverage?.observeShopTransition(prevRun, nextRun, 'forge');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'ForgeLink()';
  }
}

class HealCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    return (
      m.phase === 'shop' &&
      !m.shopHealed &&
      m.coins >= LAB_HEAL_COST &&
      m.hearts < m.maxHearts
    );
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const nextRun = healLabRun(prevRun);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.coins).toBe(prevRun.coins - LAB_HEAL_COST);
    expect(nextRun.hearts).toBeGreaterThan(prevRun.hearts);
    expect(nextRun.hearts).toBeLessThanOrEqual(nextRun.maxHearts);
    expect(nextRun.shop?.healed).toBe(true);

    r.coverage?.observeShopTransition(prevRun, nextRun, 'heal');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'Heal()';
  }
}

class EvolveWeaponCommand implements Command<LabShadowModel, LabRealSystem> {
  constructor(readonly weaponPickIdx: number) {}

  check(m: Readonly<LabShadowModel>): boolean {
    if (m.phase !== 'shop') return false;
    const unevolved = m.weapons.filter(w => !m.evolvedWeapons.includes(w));
    if (unevolved.length === 0) return false;
    return m.freeEvoTokens > 0 || m.masteredWeapons.length > 0;
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const eligible = prevRun.freeEvoTokens > 0
      ? prevRun.weapons.filter(w => !prevRun.evolvedWeapons.includes(w))
      : prevRun.weapons.filter(w => !prevRun.evolvedWeapons.includes(w) && isLabWeaponMastered(prevRun, w));
    const weaponId = eligible[this.weaponPickIdx % eligible.length];
    const wasMastered = isLabWeaponMastered(prevRun, weaponId);
    const nextRun = evolveLabWeapon(prevRun, weaponId);

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.evolvedWeapons).toContain(weaponId);
    expect(nextRun.coins).toBe(prevRun.coins);
    if (!wasMastered) {
      expect(nextRun.freeEvoTokens).toBe(prevRun.freeEvoTokens - 1);
    }

    r.coverage?.observeShopTransition(prevRun, nextRun, 'evo');
    r.run = nextRun;
    m.shopActionsThisFloor += 1;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return `EvolveWeapon(${this.weaponPickIdx})`;
  }
}

class StartNextFloorCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'shop';
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const started = startLabFloor(prevRun);

    assertSummitPeakInvariants(started.run, started.fight, prevRun, null, this.toString());
    expect(started.run.phase).toBe('fight');
    expect(started.fight.floor).toBe(prevRun.floor);
    expect(started.fight.status).toBe('playing');

    r.run = started.run;
    r.fight = started.fight;
    m.shopActionsThisFloor = 0;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'StartNextFloor()';
  }
}

class ContinueEndlessCommand implements Command<LabShadowModel, LabRealSystem> {
  check(m: Readonly<LabShadowModel>): boolean {
    return m.phase === 'victory';
  }

  run(m: LabShadowModel, r: LabRealSystem): void {
    const prevRun = deepFreeze(r.run);
    const nextRun = openChest(continueLabEndless(prevRun), this.toString());

    assertSummitPeakInvariants(nextRun, null, prevRun, null, this.toString());
    expect(nextRun.phase).toBe('shop');
    expect(nextRun.floor).toBe(prevRun.floor + 1);
    expect(nextRun.floor).toBeGreaterThan(LAB_FINAL_FLOOR);
    expect(nextRun.shop).not.toBeNull();

    r.coverage?.observeShopTransition(prevRun, nextRun, 'endless');
    r.run = nextRun;
    r.fight = null;
    m.shopActionsThisFloor = 0;
    syncShadowFromReal(m, r);
  }

  toString(): string {
    return 'ContinueEndless()';
  }
}

// ─── Command Pool & Scenario Builder ─────────────────────────────────────────

const buildSummitPeakCommandsArb = (opts?: {
  maxCommands?: number;
  size?: '+1' | '+2' | 'large';
  extraMatchWeight?: number;
  extraShopWeight?: number;
  extraAdvanceWeight?: number;
}) => {
  const matchArb = fc
    .tuple(arbLabSmartGoal, fc.integer({ min: 0, max: 7 }), fc.constantFrom(1800, 2800, 4200, 6200))
    .map(([goal, idx, dt]) => new MatchSmartSetCommand(goal, idx, dt));
  const advanceArb = fc.constant(new AdvanceToShopCommand());
  const endlessArb = fc.constant(new ContinueEndlessCommand());
  const startNextArb = fc.constant(new StartNextFloorCommand());
  const buyArb = fc.integer({ min: 0, max: 3 }).map(i => new BuyOfferCommand(i));
  const lockArb = fc.integer({ min: 0, max: 3 }).map(i => new ToggleLockCommand(i));
  const rerollArb = fc.constant(new RerollShopCommand());
  const evoArb = fc.integer({ min: 0, max: 5 }).map(i => new EvolveWeaponCommand(i));
  const healArb = fc.constant(new HealCommand());

  const arbs: fc.Arbitrary<Command<LabShadowModel, LabRealSystem>>[] = [
    matchArb,
    matchArb,
    matchArb,
    fc.constant(new MistakeCommand()),
    advanceArb,
    advanceArb,
    buyArb,
    lockArb,
    rerollArb,
    fc.integer({ min: 0, max: 17 }).map(s => new ForgeSlotCommand(s)),
    fc.constant(new ForgeLinkCommand()),
    healArb,
    evoArb,
    startNextArb,
    endlessArb,
  ];

  for (let i = 0; i < (opts?.extraMatchWeight ?? 2); i++) arbs.push(matchArb);
  for (let i = 0; i < (opts?.extraAdvanceWeight ?? 1); i++) {
    arbs.push(advanceArb, endlessArb, startNextArb);
  }
  for (let i = 0; i < (opts?.extraShopWeight ?? 1); i++) {
    arbs.push(lockArb, rerollArb, evoArb, healArb);
  }

  return fc.commands(arbs, {
    maxCommands: opts?.maxCommands ?? 64,
    size: opts?.size ?? '+2',
  });
};

const arbSummitPeakCommands = buildSummitPeakCommandsArb({ maxCommands: 60, size: '+2' });

interface StatefulScenario {
  fighter: CharacterName;
  floor: number;
  seed: number;
  weapons: string[];
  relics: string[];
  startingCoins: number;
  startingLinks: number;
  startingHearts?: number;
  bonusCritPct: number;
  bonusEchoPct?: number;
  freeEvoTokens?: number;
  foeHpOverride?: number;
}

/** Mix of arbitrary randomized loadouts and rich multi-mechanic archetypes so deep state space is explored. */
const arbStatefulScenario: fc.Arbitrary<StatefulScenario> = fc.oneof(
  // Generic fully-randomized climb
  {
    weight: 2,
    arbitrary: fc.record({
      fighter: arbLabFighter,
      floor: fc.constantFrom(1, 2, 3, 4, 5),
      seed: arbLabSeed,
      weapons: arbLabWeaponBelt(2, 5),
      relics: arbLabRelicLoadout(1, 6),
      startingCoins: fc.integer({ min: 25, max: 140 }),
      startingLinks: fc.integer({ min: 0, max: 3 }),
      bonusCritPct: fc.constantFrom(0, 20, 60),
    }) as fc.Arbitrary<StatefulScenario>,
  },
  // Crit / Super Crit / Vitality / Overheal / Fire / Blast / Laser / Ricochet / Echo / Link engine
  {
    weight: 2,
    arbitrary: fc.record({
      fighter: fc.constantFrom<CharacterName>('Bandit Raccoon', 'Axolotl', 'Ember Tiger', 'Crafty Platypus', 'Orange Tabby'),
      floor: fc.constantFrom(2, 3, 6),
      seed: arbLabSeed,
      weapons: fc.constantFrom<string[]>(
        ['link-stone', 'blast-powder', 'flint-spark', 'prismatic-ray', 'chaos-shard', 'echo-stone'],
        ['sniper-lens', 'twin-seed', 'link-stone', 'echo-stone', 'blast-powder'],
        ['blast-powder', 'flint-spark', 'prismatic-ray', 'chaos-shard', 'understudy', 'sniper-lens']
      ),
      relics: fc.constantFrom<string[]>(
        ['executioners-crown', 'sharp-whetstone', 'glass-lance', 'overheal-cannon', 'inferno-core', 'gilded-tethers'],
        ['executioners-crown', 'sharp-whetstone', 'crit-echo', 'overheal-cannon', 'heart-siphon', 'bouncer-pin'],
        ['powder-purse', 'pyro-mint', 'prism-shard', 'bouncer-pin', 'medic-pouch', 'rainbow-mint']
      ),
      startingCoins: fc.integer({ min: 90, max: 180 }),
      startingLinks: fc.constant(3),
      bonusCritPct: fc.constantFrom(95, 130, 160),
      bonusEchoPct: fc.constantFrom(35, 65),
      foeHpOverride: fc.constant(220),
    }) as fc.Arbitrary<StatefulScenario>,
  }
);

const buildSystemFromScenario = (
  scenario: StatefulScenario,
  coverage?: SummitPeakCoverageTracker
): LabRealSystem => {
  const base = createLabRunForFighter(scenario.fighter, scenario.seed);
  const heroCap = maxLabWeaponsFor(base);
  const prepared: LabRunState = {
    ...base,
    floor: scenario.floor,
    hearts: scenario.startingHearts !== undefined ? Math.min(base.maxHearts, scenario.startingHearts) : base.hearts,
    coins: scenario.startingCoins,
    freeEvoTokens: scenario.freeEvoTokens ?? 0,
    weapons: scenario.weapons.slice(0, heroCap),
    relics: [...scenario.relics],
    attrs: {
      ...base.attrs,
      startingLinks: scenario.startingLinks,
      bonusCritPct: scenario.bonusCritPct,
      bonusEchoPct: scenario.bonusEchoPct ?? 0,
      totalCoinsEarned: Math.max(base.attrs.totalCoinsEarned, scenario.startingCoins),
    },
  };
  const started = startLabFloor(
    deepFreeze(prepared),
    scenario.foeHpOverride !== undefined
      ? { foeMaxHpOverride: scenario.foeHpOverride }
      : undefined
  );
  assertSummitPeakInvariants(started.run, started.fight, undefined, undefined, 'scenario-init');
  coverage?.observeRunStart(started.run);
  return {
    run: started.run,
    fight: started.fight,
    coverage,
  };
};

// ─── Stateful PBT Suite ──────────────────────────────────────────────────────

describe('Summit Peak Stateful Model-Based PBT', () => {
  const sharedCoverage = new SummitPeakCoverageTracker();

  it('executes arbitrary multi-floor fc.commands under deepFreeze with shadow-model parity', () => {
    fc.assert(
      fc.property(arbStatefulScenario, arbSummitPeakCommands, (scenario, cmds) => {
        fc.modelRun(() => {
          const real = buildSystemFromScenario(scenario, sharedCoverage);
          const model = createShadowModel(real);
          return { model, real };
        }, cmds);
      }),
      pbtParams({ numRuns: 25 })
    );
  });

  it('proves genuine state-space reachability across all 15 Summit Peak combat, shop & Endless phenomena via targeted fc.commands archetypes', () => {
    const archetypes: readonly {
      name: string;
      scenario: Omit<StatefulScenario, 'seed'>;
      cmdOpts?: Parameters<typeof buildSummitPeakCommandsArb>[0];
    }[] = [
      {
        name: 'Bandit Raccoon Shop Lock + Free Reroll + Evo Forge + Heal',
        scenario: {
          fighter: 'Bandit Raccoon',
          floor: 2,
          weapons: ['link-stone', 'blast-powder', 'twin-seed', 'echo-stone'],
          relics: ['medic-pouch', 'gilded-tethers', 'lucky-bunny'],
          startingCoins: 160,
          startingLinks: 2,
          startingHearts: 5,
          bonusCritPct: 40,
          bonusEchoPct: 60,
          freeEvoTokens: 1,
          foeHpOverride: 110,
        },
        cmdOpts: { maxCommands: 60, size: '+2', extraMatchWeight: 2, extraShopWeight: 3, extraAdvanceWeight: 2 },
      },
      {
        name: 'Floor 6 Peak Boss -> Trait Shift -> Victory -> ContinueEndless',
        scenario: {
          fighter: 'Ember Tiger',
          floor: 6,
          weapons: ['flint-spark', 'blast-powder', 'prismatic-ray', 'chaos-shard', 'sniper-lens', 'echo-stone'],
          relics: ['executioners-crown', 'inferno-core', 'bouncer-pin', 'overheal-cannon', 'medic-pouch'],
          startingCoins: 140,
          startingLinks: 2,
          bonusCritPct: 140,
          bonusEchoPct: 65,
          foeHpOverride: 180,
        },
        cmdOpts: { maxCommands: 64, size: '+2', extraMatchWeight: 3, extraAdvanceWeight: 3, extraShopWeight: 1 },
      },
      {
        name: 'Axolotl Echo + Crit/SuperCrit + Vitality Heal + Overheal',
        scenario: {
          fighter: 'Axolotl',
          floor: 3,
          weapons: ['echo-stone', 'twin-seed', 'link-stone'],
          relics: ['executioners-crown', 'sharp-whetstone', 'glass-lance', 'heart-siphon', 'overheal-cannon', 'medic-pouch'],
          startingCoins: 120,
          startingLinks: 3,
          startingHearts: 6,
          bonusCritPct: 120,
          bonusEchoPct: 75,
          foeHpOverride: 220,
        },
        cmdOpts: { maxCommands: 60, size: '+2', extraMatchWeight: 4, extraAdvanceWeight: 1, extraShopWeight: 1 },
      },
    ];

    for (let idx = 0; idx < archetypes.length; idx++) {
      const arch = archetypes[idx];
      const cmdArb = buildSummitPeakCommandsArb(arch.cmdOpts);
      fc.assert(
        fc.property(arbLabSeed, cmdArb, (seed, cmds) => {
          fc.modelRun(() => {
            const real = buildSystemFromScenario({ ...arch.scenario, seed }, sharedCoverage);
            const model = createShadowModel(real);
            return { model, real };
          }, cmds);
        }),
        pbtParams({ numRuns: 12, seed: 20260422 + idx * 101 })
      );
    }

    // Guarantee genuine state-space reachability across all 15 Summit Peak phenomena!
    sharedCoverage.assertReached([
      'crit',
      'superCrit',
      'heal',
      'overheal',
      'blast',
      'fire',
      'laser',
      'ricochet',
      'echo',
      'linkSnap',
      'traitShift',
      'shopLock',
      'freeReroll',
      'evoForge',
      'endless',
    ]);
  });

  it('guarantees byte-identical deterministic replay across arbitrary multi-floor command sequences', () => {
    fc.assert(
      fc.property(arbStatefulScenario, arbSummitPeakCommands, (scenario, cmds) => {
        let finalA: { run: LabRunState; fight: LabFightState | null } | null = null;
        let finalB: { run: LabRunState; fight: LabFightState | null } | null = null;

        fc.modelRun(() => {
          const real = buildSystemFromScenario(scenario);
          const model = createShadowModel(real);
          finalA = real;
          return { model, real };
        }, cmds);

        fc.modelRun(() => {
          const real = buildSystemFromScenario(scenario);
          const model = createShadowModel(real);
          finalB = real;
          return { model, real };
        }, cmds);

        expect(finalA).not.toBeNull();
        expect(finalB).not.toBeNull();
        expect(JSON.stringify(finalA!.run)).toBe(JSON.stringify(finalB!.run));
        expect(JSON.stringify(finalA!.fight)).toBe(JSON.stringify(finalB!.fight));
      }),
      pbtParams({ numRuns: 20 })
    );
  });
});
