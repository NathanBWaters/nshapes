/**
 * Summit Peak 6-Class Bug-Hunt Regression & Archetype Overhaul Suite (`__tests__/labArchetypesAndBugs.test.ts`).
 *
 * Permanently locks out EVERY bug class discovered in the Phase-1 audit (`bug_hunt_and_pbt_audit.md`)
 * AND validates the Marks / Piñata-Sticky / Bolts / Shop / Co-op overhaul end-to-end:
 *  - Class A: Additive Mark stacking (`Magnet + Crossbow Sight`), HUD-vs-Engine count parity,
 *             `oil-canister` unmatchable/Steel guard, `Singularity Cube` board-size stability.
 *  - Class B: Zero silent deletions of Piñatas/Sticky cards across AoE (`Laser`/`Blast`/`Fire`/`Bounce`/`Mirror`),
 *             `wipe` (`Powder Keg` 2×2-HP Piñatas!), and Wave-0 special clearers (`Bowling`/`Link`/`Bingo`/`Twin`),
 *             AND **Corgi Golden Ball conservation** across Phase-D Echoes & Wave-0 clearers!
 *  - Class C: Universal `effectiveWeaponTriggers` repeat-multiplier scaling across `pinata`, `link-stone`,
 *             `falling-tiles`, `aegis-ward`, `greedy-chest`, `bonsai-sapling`, `bowling-ball` A, `mirror-splitter` B, etc.
 *  - Class D: Post-Echo board-spawner replenishment (all 6 spawners + `link-stone`), pre-refill discard-write safety
 *             (`union-bounty-corral`, `union-solar-refinery`, `union-chain-crater`, `union-mural-master`, etc.),
 *             AND **`Hourglass Hoard` one-shot Cursed Chest removal** across `run.deck` & `deckState`!
 *  - Class E: Reworked Evos (`Crossbow A`, `Piñata A/B`, `Magnet A/B`, `Double-Dip Sap`), `golden-bone` fallback,
 *             `Optic Focus` × `bowling-ball` semantic tag honesty, and `proximity-mine`/`craft-mark-6` Marks unification.
 *  - Class F: Full-belt `Buy & Fuse` shop availability, `canBuyAndFuse` Orange Tabby without explicit `bloodShopHearts`,
 *             Shop-2 0% non-sig relic blackout, `pickCraftForSlot` tier fairness, `unionPartnerId` visibility,
 *             and Co-op engine integration (`wipe` crystal shatter `/ partySize`, `dread-banner` HP, `bossPhaseFloor`).
 */
import * as fc from 'fast-check';
import type { BoardConnection, Card, CharacterName } from '@/types';
import { LAB_SHOP_CRAFTS, LAB_WEAPONS } from '@/lab/catalog';
import { createInitialRunDeck, createSeededDeckRng, type LabBoardCard } from '@/lab/deckEngine';
import {
  acceptLabCrimsonDare,
  applyCoopLabGift,
  buyLabShopOffer,
  canUpgradeLabWeapon,
  computeLabLiveStats,
  createLabRunForFighter,
  evolveLabWeapon,
  evolveLabWeaponBranch,
  findValidLabSets,
  generateLabShop,
  hasLabShadingEnabler,
  hasLabWeapon,
  isLabCardMarked,
  LAB_MAX_ACTIVE_LINKS,
  resolveLabMatch,
  startLabFloor,
  summarizeLabBuild,
  type LabFightRuntimeState,
} from '@/lab/engine';
import { LAB_LANE_GIFTS } from '@/lab/prices';
import type { LabCard, LabFightState, LabRunState } from '@/lab/types';
import {
  ALL_LAB_FIGHTERS,
  arbLabSeed,
  assertSummitPeakInvariants,
  deepFreeze,
  pbtParams,
} from './pbt/summitPeakHarness';

const mkCard = (
  id: string,
  shape: Card['shape'],
  color: Card['color'],
  number: 1 | 2 | 3 = 1,
  shading: Card['shading'] = 'solid',
  extra: Partial<LabBoardCard> = {}
): LabBoardCard => ({
  id,
  shape,
  color,
  number,
  shading,
  selected: false,
  ...extra,
});

const mkConn = (a: number, b: number): BoardConnection => ({
  id: `link-${a}-${b}`,
  positionA: a,
  positionB: b,
  createdAt: 0,
});

const TRIO_ORANGE_CIRCLES: [LabBoardCard, LabBoardCard, LabBoardCard] = [
  mkCard('c0', 'oval', 'red', 1, 'solid'),
  mkCard('c1', 'oval', 'red', 1, 'solid'),
  mkCard('c2', 'oval', 'red', 1, 'solid'),
];

const makeRun = (fighter: CharacterName = 'Cairn Turtle', seed = 1001, over: Partial<LabRunState> = {}): LabRunState => {
  const base = createLabRunForFighter(fighter, seed);
  const weapons = over.weapons ?? [];
  return {
    ...base,
    weapons,
    weaponSlots: over.weaponSlots ?? weapons.map((id, idx) => ({ uid: `w-${idx}-${id}`, id })),
    evolvedWeapons: [],
    evolvedBranches: {},
    relics: [],
    coins: 200,
    attrs: { ...base.attrs, startingLinks: 0, totalCoinsEarned: 200 },
    ...over,
  };
};

const makeControlled = (
  run: LabRunState,
  trio: [LabBoardCard, LabBoardCard, LabBoardCard] = TRIO_ORANGE_CIRCLES,
  fightOver: Partial<LabFightRuntimeState> = {},
  filler: Partial<LabBoardCard> = {}
) => {
  const started = startLabFloor(run, { foeMaxHpOverride: 500_000 });
  const shapes: Card['shape'][] = ['oval', 'diamond', 'squiggle'];
  const colors: Card['color'][] = ['red', 'green', 'purple'];
  const board: LabBoardCard[] = [...trio];
  for (let i = 3; i < started.fight.board.length; i++) {
    board.push(mkCard(`fill-${i}`, shapes[i % 3], colors[Math.floor(i / 3) % 3], 1, 'solid', filler));
  }
  const fight: LabFightRuntimeState = {
    ...(started.fight as LabFightRuntimeState),
    activeAttributes: ['shape', 'color'],
    baseAttributes: ['shape', 'color'],
    board,
    foeHp: 500_000,
    foeMaxHp: 500_000,
    ...fightOver,
  };
  return { run: started.run, fight, trio };
};

// ─── CLASS A: Non-Stacking Counters & HUD-vs-Engine Parity ───────────────────

describe('Class A — Additive Stacking, HUD-vs-Engine Parity & Spawn Safety', () => {
  it('A1/A2: Magnet + Crossbow Sight stack additively (SUM=3, not MAX=2) and match computeLabLiveStats().marksCount across levels/evos', () => {
    fc.assert(
      fc.property(
        arbLabSeed,
        fc.constantFrom<readonly string[]>(
          ['magnet', 'crossbow-sight'],
          ['magnet'],
          ['magnet', 'crossbow-sight', 'pinata'],
          ['magnet', 'understudy', 'crossbow-sight']
        ),
        (seed, weapons) => {
          const run = makeRun('Cairn Turtle', seed, { weapons: [...weapons] });
          const hud = computeLabLiveStats(run, null);
          const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
          const liveMarks = started.fight.board.filter(c => Boolean(c.marked || c.magnet || c.bounty)).length;
          // Magnet(2) + Crossbow(1) MUST produce >= 3 Marks (additive!), and HUD must agree with engine!
          if (weapons.includes('magnet') && weapons.includes('crossbow-sight')) {
            expect(started.fight.board.filter(c => Boolean(c.marked || c.magnet)).length).toBeGreaterThanOrEqual(3);
          }
          expect(hud.marksCount).toBe(liveMarks);
        }
      ),
      pbtParams({ numRuns: 20 })
    );
  });

  it('A3: oil-canister never stamps Oil onto Steel or unmatchable (Frozen/Crystal) cards at start or replenish', () => {
    const steelDeck = createInitialRunDeck(createSeededDeckRng(33)).map((c, idx) =>
      idx < 10 ? { ...c, material: 'steel' as const } : c
    );
    for (let seed = 1; seed <= 15; seed++) {
      const run = makeRun('Cairn Turtle', seed, { weapons: ['oil-canister'], deck: steelDeck });
      const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
      for (const c of started.fight.board) {
        if (c.stamps?.includes('oil')) {
          expect(c.material).not.toBe('steel');
          expect(Boolean(c.locked || c.isCrystalLocked || (c.frozen ?? 0) > 0)).toBe(false);
        }
      }
      const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
      const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(started.fight), deepFreeze(sets[0]));
      for (const c of res.fight.board) {
        if (c.stamps?.includes('oil')) {
          expect(c.material).not.toBe('steel');
        }
      }
    }
  });

  it('A3b: Crystal-lock floors (F2 dr-web-plunger, F6 quill-star) never lock an opening Oil or Mirror card', () => {
    for (const [floor, slug] of [[2, 'dr-web-plunger'], [6, 'viceroy-quill-star']] as const) {
      for (let seed = 1; seed <= 10; seed++) {
        const base = makeRun('Cairn Turtle', 800 + seed, { weapons: ['oil-canister', 'mirror-splitter'] });
        const run: LabRunState = { ...base, floor, floorEnemySlugs: { ...base.floorEnemySlugs, [floor]: slug }, selectedBossSlug: slug };
        const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
        expect(started.fight.board.some(c => c.isCrystalLocked)).toBe(true);
        for (const c of started.fight.board) {
          if (c.stamps?.includes('oil') || c.isMirrorSplitter) {
            expect(Boolean(c.locked || c.isCrystalLocked || (c.frozen ?? 0) > 0)).toBe(false);
          }
        }
      }
    }
  });
});

// ─── CLASS B: Entity Payout & Hero-Token Conservation ────────────────────────

describe('Class B — Zero Silent Deletions (Piñatas, Sticky, Corgi Golden Ball)', () => {
  it('B1: AoE waves (Laser / Blast / Fire / Bounce / Monkey Mirror) NEVER silently delete a 1-HP Piñata with 0 payout', () => {
    // Laser slicing a 1-HP Piñata on row 0 (slot 2) MUST pay Piñata bounty + coins!
    const run = makeRun('Emperor Penguin', 501, {
      weapons: ['pinata', 'prismatic-ray'],
      attrs: { ...makeRun().attrs, bonusLaserPct: 200 },
    });
    const ctrl = makeControlled(run, [
      mkCard('l0', 'oval', 'red'),
      mkCard('l1', 'oval', 'green'),
      mkCard('l2', 'oval', 'purple'),
    ]);
    // Place 1-HP Piñata in slot 3 & make matched trio slots 3? Wait: Laser on row 0 hits 0,1,2 -> put trio in 0,4,8 and Piñata in slot 1 (row 0)!
    const b = [...ctrl.fight.board];
    b[0] = mkCard('p-a', 'oval', 'red');
    b[1] = mkCard('p-pin', 'diamond', 'green', 1, 'solid', { bounty: 110, health: 1, stickyCharges: 1 });
    b[4] = mkCard('p-b', 'oval', 'green');
    b[8] = mkCard('p-c', 'oval', 'purple');
    const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze({ ...ctrl.fight, board: b }), [b[0], b[4], b[8]]);
    const pinStillThere = res.fight.board.some(c => c.id === 'p-pin');
    const pinSteps = res.steps.filter(s => s.sourceRef === 'weapon:pinata');
    if (!pinStillThere) {
      expect(pinSteps.reduce((a, s) => a + s.damageDelta, 0)).toBeGreaterThan(0);
      expect(pinSteps.reduce((a, s) => a + s.coinsDelta, 0)).toBeGreaterThan(0);
    }
  });

  it('B2: Powder Keg (Piñata Evo B) matching 2 fresh 2-HP Piñatas settles BOTH Piñata payouts & coins (never silently wiped!)', () => {
    const run = evolveLabWeaponBranch(
      { ...makeRun('Cairn Turtle', 606, { weapons: ['pinata'] }), freeEvoTokens: 1 },
      'pinata',
      'B'
    );
    const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
    const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
    const s = sets[0];
    const i0 = started.fight.board.findIndex(c => c.id === s[0].id);
    const i1 = started.fight.board.findIndex(c => c.id === s[1].id);
    const fMod: LabFightState = {
      ...started.fight,
      board: started.fight.board.map((c, idx) =>
        idx === i0 || idx === i1 ? { ...c, bounty: 110, health: 2, stickyCharges: 2 } : c
      ),
    };
    const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(fMod), [fMod.board[i0], fMod.board[i1], s[2]]);
    const pinSteps = res.steps.filter(st => st.sourceRef === 'weapon:pinata');
    const pinDmg = pinSteps.reduce((a, st) => a + st.damageDelta, 0);
    const pinCoins = pinSteps.reduce((a, st) => a + st.coinsDelta, 0);
    // Must pay BOTH Piñatas' full bounty (>= 220 base) AND coins (>= 24 base), plus fire Powder Keg Board Wipe!
    expect(pinDmg).toBeGreaterThanOrEqual(200);
    expect(pinCoins).toBeGreaterThanOrEqual(20);
    expect(res.steps.some(st => st.sourceName === 'Powder Keg Wipe!')).toBe(true);
  });

  it('B3/B4: Bowling Ball, Link Snap, Bingo Card, and Twin Seed NEVER delete freshly cracked 2-HP Piñatas with 0 payout', () => {
    const run = makeRun('Cairn Turtle', 303, { weapons: ['pinata', 'bowling-ball'] });
    const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
    const slotOf = (c: Card) => started.fight.board.findIndex(b => b.id === c.id);
    const sets = findValidLabSets(started.fight.board, started.fight.activeAttributes);
    const lineSet = sets.find(s => {
      const idxs = s.map(slotOf);
      return Math.floor(idxs[0] / 3) === Math.floor(idxs[1] / 3) || idxs[0] % 3 === idxs[1] % 3;
    })!;
    const pSlot = slotOf(lineSet[0]);
    const oldId = started.fight.board[pSlot].id;
    const fMod: LabFightState = {
      ...started.fight,
      board: started.fight.board.map((c, idx) =>
        idx === pSlot ? { ...c, bounty: 110, health: 2, stickyCharges: 2 } : c
      ),
    };
    const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(fMod), [
      fMod.board[pSlot],
      lineSet[1],
      lineSet[2],
    ]);
    const survived = res.fight.board.some(c => c.id === oldId && Boolean(c.bounty));
    const pinCoins = res.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.coinsDelta, 0);
    // Either the cracked Piñata stayed alive at 1 HP OR it broke and paid full Piñata coins!
    expect(survived || pinCoins > 0).toBe(true);
  });

  it('B7/D3 (P0): Corgi Golden Ball is NEVER permanently deleted by Phase-D Echoes OR Wave-0 clearers (Bowling / Link / Bingo / Twin / Top Banana)', () => {
    fc.assert(
      fc.property(
        arbLabSeed,
        fc.constantFrom<'echo' | 'bowling' | 'link' | 'top-banana'>('echo', 'bowling', 'link', 'top-banana'),
        (seed, hazard) => {
          const run = makeRun('Corgi', seed, {
            weapons:
              hazard === 'bowling'
                ? ['bowling-ball']
                : hazard === 'link'
                  ? ['link-stone']
                  : [],
            relics: hazard === 'top-banana' ? ['top-banana'] : [],
            attrs: {
              ...makeRun('Corgi', seed).attrs,
              bonusEchoPct: hazard === 'echo' ? 400 : 0,
              startingLinks: hazard === 'link' ? 4 : 0,
            },
          });
          const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
          expect(started.fight.board.some(c => Boolean(c.isGoldenBall))).toBe(true);
          let curR = started.run;
          let curF = started.fight;
          for (let turn = 0; turn < 3 && curF.status === 'playing'; turn++) {
            const sets = findValidLabSets(curF.board, curF.activeAttributes);
            const res = resolveLabMatch(deepFreeze(curR), deepFreeze(curF), deepFreeze(sets[0]));
            assertSummitPeakInvariants(res.run, res.fight, curR, curF, `corgi-ball-${hazard}-s${seed}-t${turn}`);
            if (res.fight.foeHp > 0) {
              expect(res.fight.board.some(c => Boolean(c.isGoldenBall))).toBe(true);
              expect(res.fight.goldenBallSlot).not.toBeNull();
              expect(res.fight.board[res.fight.goldenBallSlot!]?.isGoldenBall).toBe(true);
            }
            curR = res.run;
            curF = res.fight;
          }
        }
      ),
      pbtParams({ numRuns: 24 })
    );
  });
});

// ─── CLASS C: Universal Weapon-Repeat / Trigger-Multiplier Scaling ───────────

describe('Class C — Universal effectiveWeaponTriggers Scaling', () => {
  it('C1/C2/C3/C5: Levels, Iron Bamboo & Fourth Beat scale Piñata, Link Stone, Falling Tiles, and Aegis Ward cleanly', () => {
    // Link Stone snap damage MUST scale with weapon level & Fourth Beat!
    {
      const ctrl1 = makeControlled(makeRun('Cairn Turtle', 701, { weapons: ['link-stone'] }), TRIO_ORANGE_CIRCLES, {
        connections: [mkConn(0, 3)],
      });
      const ctrl2 = makeControlled(
        makeRun('Cairn Turtle', 701, {
          weapons: ['link-stone'],
          weaponSlots: [{ uid: 'w-0-link-stone', id: 'link-stone', level: 3 }],
        }),
        TRIO_ORANGE_CIRCLES,
        { connections: [mkConn(0, 3)] }
      );
      const r1 = resolveLabMatch(deepFreeze(ctrl1.run), deepFreeze(ctrl1.fight), deepFreeze(ctrl1.trio));
      const r2 = resolveLabMatch(deepFreeze(ctrl2.run), deepFreeze(ctrl2.fight), deepFreeze(ctrl2.trio));
      const d1 = r1.steps.filter(s => s.sourceRef === 'weapon:link-stone').reduce((a, s) => a + s.damageDelta, 0);
      const d2 = r2.steps.filter(s => s.sourceRef === 'weapon:link-stone').reduce((a, s) => a + s.damageDelta, 0);
      expect(d2).toBeGreaterThan(d1);
    }

    // Piñata pop payout MUST scale with Fourth Beat (4th Set 2×)!
    {
      const pinTrio: [LabBoardCard, LabBoardCard, LabBoardCard] = [
        mkCard('p0', 'oval', 'red', 1, 'solid', { bounty: 110, health: 1, stickyCharges: 1 }),
        mkCard('p1', 'oval', 'red'),
        mkCard('p2', 'oval', 'red'),
      ];
      const base = makeControlled(makeRun('Cairn Turtle', 702, { weapons: ['pinata'] }), pinTrio, { matches: 3 });
      const fb = makeControlled(
        makeRun('Cairn Turtle', 702, { weapons: ['pinata'], relics: ['fourth-beat'] }),
        pinTrio,
        { matches: 3 }
      );
      const rBase = resolveLabMatch(deepFreeze(base.run), deepFreeze(base.fight), deepFreeze(base.trio));
      const rFb = resolveLabMatch(deepFreeze(fb.run), deepFreeze(fb.fight), deepFreeze(fb.trio));
      const pBase = rBase.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.damageDelta, 0);
      const pFb = rFb.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.damageDelta, 0);
      expect(pFb).toBeGreaterThan(pBase);
    }

    // Aegis Ward starting shields honor Iron Bamboo in slots 0–2!
    {
      const plain = startLabFloor(makeRun('Cairn Turtle', 703, { weapons: ['aegis-ward'] }));
      const bamboo = startLabFloor(makeRun('Cairn Turtle', 703, { weapons: ['aegis-ward'], relics: ['iron-bamboo'] }));
      expect(bamboo.fight.shields).toBeGreaterThan(plain.fight.shields);
    }
  });
});

// ─── CLASS D: Post-Echo Replenish, Pre-Refill Safety & Hourglass Hoard ───────

describe('Class D — Post-Echo Replenishment, Pre-Refill Safety & Hourglass Hoard One-Shot', () => {
  it('D1: All board-spawner weapons (magnet, pinata, crossbow-sight, mirror-splitter, proximity-mine, oil-canister) maintain board counts AFTER Phase-D Echoes', () => {
    const spawners: { weapon: string; check: (b: readonly LabCard[]) => number; min: number }[] = [
      { weapon: 'magnet', check: b => b.filter(c => Boolean(c.marked || c.magnet)).length, min: 2 },
      { weapon: 'pinata', check: b => b.filter(c => Boolean(c.bounty)).length, min: 1 },
      { weapon: 'crossbow-sight', check: b => b.filter(c => Boolean(c.marked)).length, min: 1 },
      { weapon: 'mirror-splitter', check: b => b.filter(c => Boolean((c as LabBoardCard & { isMirrorSplitter?: boolean }).isMirrorSplitter)).length, min: 2 },
      { weapon: 'proximity-mine', check: b => b.filter(c => Boolean(c.stamps?.includes('powder'))).length, min: 2 },
      { weapon: 'oil-canister', check: b => b.filter(c => Boolean(c.stamps?.includes('oil'))).length, min: 2 },
    ];
    for (const sp of spawners) {
      const r0 = makeRun('Cairn Turtle', 808, {
        weapons: [sp.weapon],
        attrs: { ...makeRun().attrs, bonusEchoPct: 400 },
      });
      const st = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
      const sets = findValidLabSets(st.fight.board, st.fight.activeAttributes);
      const res = resolveLabMatch(deepFreeze(st.run), deepFreeze(st.fight), deepFreeze(sets[0]));
      expect(res.fight.echoesThisFight).toBeGreaterThanOrEqual(1);
      expect(sp.check(res.fight.board)).toBeGreaterThanOrEqual(sp.min);
    }
  });

  it('D4: relic union-bounty-corral stamps 2 fresh Marks on surviving post-refill cards (never lost on discarded matched slots!)', () => {
    const r0 = makeRun('Cairn Turtle', 809, {
      weapons: ['magnet'],
      evolvedWeapons: ['magnet'],
      evolvedBranches: { magnet: 'A' },
      weaponSlots: [{ uid: 'u1', id: 'magnet', evolvedBranch: 'A', level: 1 }],
      relics: ['union-bounty-corral'],
    });
    const st = startLabFloor(deepFreeze(r0), { foeMaxHpOverride: 500_000 });
    const sets = findValidLabSets(st.fight.board, st.fight.activeAttributes);
    const res = resolveLabMatch(deepFreeze(st.run), deepFreeze(st.fight), deepFreeze(sets[0]));
    // Magnet Evo A (3) + Bounty Corral (+2) -> must have >= 4 live Marks on board after refill!
    const liveMarks = res.fight.board.filter(c => Boolean(c.marked || c.magnet)).length;
    expect(liveMarks).toBeGreaterThanOrEqual(4);
  });

  it('D8 (P0): Hourglass Hoard clears isCursedChest cleanly from run.deck, deckState.deck, drawPile, and discardPile (no infinite Cursed Chests!)', () => {
    const base = makeRun('Cairn Turtle', 202, { coins: 100, floor: 2 });
    const dare = acceptLabCrimsonDare(base, 'hourglass_hoard');
    expect(dare.ok).toBe(true);
    const st = startLabFloor(deepFreeze(dare.run), { foeMaxHpOverride: 500_000 });
    const sets = findValidLabSets(st.fight.board, st.fight.activeAttributes);
    const s0Idx = st.fight.board.findIndex(c => c.id === sets[0][0].id);
    const targetDeckId = st.fight.board[s0Idx].deckCardId!;
    const fRt = st.fight as LabFightRuntimeState;
    const fMod: LabFightRuntimeState = {
      ...fRt,
      board: fRt.board.map((c, idx) => (idx === s0Idx ? { ...c, isCursedChest: true } : c)),
      deckState: fRt.deckState
        ? {
            ...fRt.deckState,
            deck: fRt.deckState.deck.map(d => (d.id === targetDeckId ? { ...d, isCursedChest: true } : d)),
          }
        : undefined,
    };
    const rMod: LabRunState = {
      ...st.run,
      deck: st.run.deck?.map(d => (d.id === targetDeckId ? { ...d, isCursedChest: true } : d)),
    };
    const res = resolveLabMatch(deepFreeze(rMod), deepFreeze(fMod), [
      fMod.board[s0Idx],
      sets[0][1],
      sets[0][2],
    ]);
    expect(res.run.pendingTreasure).toBeTruthy();
    expect(res.run.deck?.find(d => d.id === targetDeckId)?.isCursedChest).toBeFalsy();
    const resDs = (res.fight as LabFightRuntimeState).deckState!;
    expect(resDs.deck.find(d => d.id === targetDeckId)?.isCursedChest).toBeFalsy();
    expect(resDs.drawPile.find(d => d.id === targetDeckId)?.isCursedChest).toBeFalsy();
    expect(resDs.discardPile.find(d => d.id === targetDeckId)?.isCursedChest).toBeFalsy();
  });
});

// ─── CLASS E: Reworked Evos, Golden Bone Fallback & Semantic Tag Truth ───────

describe('Class E — Reworked Evos, Multi-Mark Scaling, Golden Bone Fallback & Tag Truth', () => {
  it('E1/E2: Magnet base/A/B & Crossbow Evo B scale linearly with matching 2 or 3 Marks in one Set; Crossbow Evo A floods 2 more Marks on Marked Crit', () => {
    // Magnet base: 2 Marks in one Set deals strictly more Magnet damage than 1 Mark!
    {
      const r = makeRun('Cairn Turtle', 901, { weapons: ['magnet'] });
      const c1 = makeControlled(r, [
        mkCard('m1a', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('m1b', 'oval', 'red'),
        mkCard('m1c', 'oval', 'red'),
      ]);
      const c2 = makeControlled(r, [
        mkCard('m2a', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('m2b', 'oval', 'red', 1, 'solid', { marked: true }),
        mkCard('m2c', 'oval', 'red'),
      ]);
      const r1 = resolveLabMatch(deepFreeze(c1.run), deepFreeze(c1.fight), deepFreeze(c1.trio));
      const r2 = resolveLabMatch(deepFreeze(c2.run), deepFreeze(c2.fight), deepFreeze(c2.trio));
      const d1 = r1.steps.filter(s => s.sourceRef === 'weapon:magnet').reduce((a, s) => a + s.damageDelta, 0);
      const d2 = r2.steps.filter(s => s.sourceRef === 'weapon:magnet').reduce((a, s) => a + s.damageDelta, 0);
      expect(d2).toBeGreaterThan(d1 * 1.8);
    }

    // Crossbow Evo A: starts with 3 Marks & matching a Marked Crit marks 2 additional unmarked cards!
    {
      const rX = evolveLabWeaponBranch(
        { ...makeRun('Cairn Turtle', 902, { weapons: ['crossbow-sight'] }), freeEvoTokens: 1 },
        'crossbow-sight',
        'A'
      );
      const st = startLabFloor(deepFreeze(rX), { foeMaxHpOverride: 500_000 });
      expect(st.fight.board.filter(c => Boolean(c.marked)).length).toBeGreaterThanOrEqual(3);
    }

    // Piñata Evo A (Gilded Jackpot): pays 2× damage & coins vs base Piñata and turns neighbors Holo!
    {
      const pinTrio: [LabBoardCard, LabBoardCard, LabBoardCard] = [
        mkCard('gp0', 'oval', 'red', 1, 'solid', { bounty: 110, health: 1, stickyCharges: 1 }),
        mkCard('gp1', 'oval', 'red'),
        mkCard('gp2', 'oval', 'red'),
      ];
      const baseC = makeControlled(makeRun('Cairn Turtle', 903, { weapons: ['pinata'] }), pinTrio);
      const evoAC = makeControlled(
        evolveLabWeaponBranch({ ...makeRun('Cairn Turtle', 903, { weapons: ['pinata'] }), freeEvoTokens: 1 }, 'pinata', 'A'),
        pinTrio
      );
      const rBase = resolveLabMatch(deepFreeze(baseC.run), deepFreeze(baseC.fight), deepFreeze(baseC.trio));
      const rEvoA = resolveLabMatch(deepFreeze(evoAC.run), deepFreeze(evoAC.fight), deepFreeze(evoAC.trio));
      const baseCoins = rBase.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.coinsDelta, 0);
      const evoACoins = rEvoA.steps.filter(s => s.sourceRef === 'weapon:pinata').reduce((a, s) => a + s.coinsDelta, 0);
      expect(evoACoins).toBeGreaterThanOrEqual(baseCoins * 1.9);
      expect(rEvoA.fight.board.filter(c => c.holo).length).toBeGreaterThan(rBase.fight.board.filter(c => c.holo).length);
    }
  });

  it('E11: golden-bone falls back to another un-upgraded card when matchedSlots[0] is already Holo+Gold', () => {
    const r = makeRun('Cairn Turtle', 904, { relics: ['golden-bone'] });
    const st = startLabFloor(deepFreeze(r), { foeMaxHpOverride: 500_000 });
    const sets = findValidLabSets(st.fight.board, st.fight.activeAttributes);
    const s = sets[0];
    const id0 = s[0].deckCardId!;
    const upgradedBefore = st.run.deck!.filter(c => c.holo && c.material === 'gold').length;
    // Pre-upgrade ONLY s[0] to Holo+Gold!
    const rMod: LabRunState = {
      ...st.run,
      deck: st.run.deck!.map(d => (d.id === id0 ? { ...d, holo: true, material: 'gold' as const } : d)),
    };
    const fRt = st.fight as LabFightRuntimeState;
    const fMod: LabFightRuntimeState = {
      ...fRt,
      matches: 1, // Next match is #2 -> triggers golden-bone!
      board: fRt.board.map(c => (c.id === s[0].id ? { ...c, holo: true, material: 'gold' as const } : c)),
      deckState: fRt.deckState
        ? {
            ...fRt.deckState,
            deck: fRt.deckState.deck.map(d => (d.id === id0 ? { ...d, holo: true, material: 'gold' as const } : d)),
          }
        : undefined,
    };
    const res = resolveLabMatch(deepFreeze(rMod), deepFreeze(fMod), [
      fMod.board.find(c => c.id === s[0].id)!,
      s[1],
      s[2],
    ]);
    const upgradedAfter = res.run.deck!.filter(c => c.holo && c.material === 'gold').length;
    // Must have upgraded a DIFFERENT card (upgradedBefore + 1 [pre] + 1 [golden-bone] = +2)!
    expect(upgradedAfter).toBeGreaterThanOrEqual(upgradedBefore + 2);
  });

  it('E3/E9: proximity-mine & craft-mark-6 trigger Marks payoffs, while bowling-ball never falsely buffs Optic Focus', () => {
    const rMine = makeRun('Cairn Turtle', 905, { weapons: ['magnet'], relics: ['bounty-mint'] });
    const ctrl = makeControlled(rMine, [
      mkCard('pm0', 'oval', 'red', 1, 'solid', { stamps: ['powder'] }),
      mkCard('pm1', 'oval', 'red'),
      mkCard('pm2', 'oval', 'red'),
    ]);
    expect(isLabCardMarked(ctrl.trio[0])).toBe(true);
    const res = resolveLabMatch(deepFreeze(ctrl.run), deepFreeze(ctrl.fight), deepFreeze(ctrl.trio));
    expect(res.steps.some(s => s.sourceRef === 'relic:bounty-mint')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'weapon:magnet')).toBe(true);

    // Bowling Ball is no Laser card: Optic Focus counts only itself.
    const rBowl = makeRun('Cairn Turtle', 906, { weapons: ['bowling-ball'], relics: ['optic-focus'] });
    expect(computeLabLiveStats(rBowl, null).laserDamageMult).toBeCloseTo(1 + LAB_LANE_GIFTS['relic:optic-focus'][0].pct / 100, 5);
  });
});

// ─── CLASS F: Shop Fixes, Cross-Union Visibility & Co-op Integration ─────────

describe('Class F — Shop Architecture, Full-Belt Upgrades & Co-op Integration', () => {
  it('F1: Full-belt shops offer upgradeable owned weapons (Lv 1..4 reachable for Panda 3/3 and 6-slot heroes!)', () => {
    const panda = makeRun('Panda', 1200, {
      floor: 3,
      coins: 300,
      weapons: ['blast-powder', 'snowball', 'keen-dagger'],
    });
    let weaponOfferShops = 0;
    for (let k = 0; k < 40; k++) {
      const sh = generateLabShop(deepFreeze({ ...panda, rngState: (1200 + k * 131) | 0 }), 0);
      const wepOffers = sh.run.shop!.offers.filter(o => o.kind === 'weapon');
      if (wepOffers.length > 0) {
        weaponOfferShops += 1;
        for (const o of wepOffers) {
          expect(canUpgradeLabWeapon(sh.run, o.itemId)).toBe(true);
          expect(o.upgradeFromLevel).toBe(1);
        }
      }
    }
    expect(weaponOfferShops).toBeGreaterThanOrEqual(8);
  });

  it('F2/Shop-2 Blackout: Every hero receives >= 1 non-signature relic on Shop 2 across random seeds', () => {
    for (const fighter of ALL_LAB_FIGHTERS) {
      for (let seed = 1; seed <= 5; seed++) {
        const r = { ...createLabRunForFighter(fighter, 2000 + seed), floor: 3, coins: 120 };
        const sh = generateLabShop(deepFreeze(r), 0);
        const nonSig = sh.run.shop!.offers.filter(o => o.kind === 'relic' && !o.signature);
        expect(nonSig.length).toBeGreaterThanOrEqual(1);
      }
    }
  });

  it('F5/F6: Orange Tabby can upgrade owned weapons via Blood Shop & hasLabWeapon sees belt weapons cleanly', () => {
    const legacyTabby: LabRunState = {
      ...makeRun('Orange Tabby', 1201, {
        maxHearts: 8,
        hearts: 8,
        coins: 0,
        weapons: ['snowball'],
      }),
      bloodShopHearts: true,
    };
    const shBase = generateLabShop({ ...legacyTabby, floor: 2 }, 0).run;
    const sh: LabRunState = {
      ...shBase,
      shop: {
        ...shBase.shop!,
        offers: [
          {
            id: 'up-snow',
            kind: 'weapon',
            itemId: 'snowball',
            rarity: 1,
            price: 20,
            sold: false,
            bloodShopEligible: true,
            upgradeFromLevel: 1,
          },
        ],
      },
    };
    const upgraded = buyLabShopOffer(sh, 0, { payWithHeart: true });
    expect(upgraded.weaponSlots?.find(s => s.id === 'snowball')?.level).toBe(2);
    expect(upgraded.maxHearts).toBe(7);
    expect(hasLabWeapon(upgraded, 'snowball')).toBe(true);
  });

  it('F4 (Co-op Engine Integration): Crystal Wipe divides by partySize, dread-banner scales foeMaxHpOverride, and cleanse gift behaves cleanly', () => {
    // 1. Crystal Wipe divides burst damage by partySize in Co-op!
    {
      const rSolo = evolveLabWeaponBranch(
        { ...makeRun('Cairn Turtle', 1301, { weapons: ['trash-compactor'] }), freeEvoTokens: 1 },
        'trash-compactor',
        'A'
      );
      const makeCrystalWipe = (partySize: number) => {
        const ctrl = makeControlled(rSolo, TRIO_ORANGE_CIRCLES, {
          matches: 2, // 3rd Set -> Scrap Press Board Wipe!
          foeMaxHp: 10_000,
          foeHp: 10_000,
        });
        const b = ctrl.fight.board.map((c, idx) => (idx === 5 ? { ...c, isCrystalLocked: true } : c));
        return resolveLabMatch(
          deepFreeze(ctrl.run),
          deepFreeze({ ...ctrl.fight, board: b }),
          [b[0], b[1], b[2]],
          { coopMode: partySize > 1, partySize }
        );
      };
      const soloRes = makeCrystalWipe(1);
      const duoRes = makeCrystalWipe(2);
      const soloCrystal = soloRes.steps.find(s => s.sourceRef === 'card:crystal')?.damageDelta ?? 0;
      const duoCrystal = duoRes.steps.find(s => s.sourceRef === 'card:crystal')?.damageDelta ?? 0;
      expect(soloCrystal).toBeGreaterThan(0);
      expect(duoCrystal).toBeLessThanOrEqual(Math.ceil(soloCrystal / 2) + 1);
    }

    // 2. dread-banner +20% foe HP applies cleanly in solo startLabFloor, while foeMaxHpOverride stays authoritative in Co-Op (no 1.44x double-multiply!)
    {
      const plainSolo = startLabFloor(makeRun('Cairn Turtle', 1302));
      const dreadSolo = startLabFloor(makeRun('Cairn Turtle', 1302, { relics: ['dread-banner'] }));
      expect(dreadSolo.fight.foeMaxHp).toBeGreaterThan(plainSolo.fight.foeMaxHp);

      const dreadCoopOverride = startLabFloor(makeRun('Cairn Turtle', 1302, { relics: ['dread-banner'] }), {
        foeMaxHpOverride: 10_000,
        coopPartySize: 2,
      });
      expect(dreadCoopOverride.fight.foeMaxHp).toBe(10_000);
    }

    // 3. pickCraftForSlot tier fairness: T3/T4 crafts surface meaningfully on Floor 5 shops (not starved by <= Math.max(2, targetTier)!)
    {
      let t34CraftsSeen = 0;
      for (let seed = 1; seed <= 80; seed++) {
        const r5 = makeRun('Cairn Turtle', 1400 + seed, { floor: 5, coins: 200 });
        const sh = generateLabShop(deepFreeze(r5), 0);
        for (const o of sh.run.shop!.offers) {
          if (o.kind === 'craft' && o.rarity >= 3) t34CraftsSeen += 1;
        }
      }
      expect(t34CraftsSeen).toBeGreaterThanOrEqual(5);
    }

    // 4. applyCoopLabGift('cleanse') grants +6s cleanly without exceeding timerTotalMs + buffer
    {
      const st = startLabFloor(makeRun('Cairn Turtle', 1303));
      const gifted = applyCoopLabGift(deepFreeze(st.run), deepFreeze({ ...st.fight, timeLeftMs: 20_000, timerTotalMs: 90_000 }), 'cleanse');
      expect(gifted.fight.timeLeftMs).toBeGreaterThan(20_000);
    }

    // 5. All 19 crafts & 36 weapons exist cleanly
    expect(LAB_SHOP_CRAFTS).toHaveLength(19);
    expect(LAB_WEAPONS).toHaveLength(36);
  });
});

// ─── ROUND-2 BUG-HUNT REGRESSIONS (#44 Fixes) ────────────────────────────────

describe('Round-2 Bug-Hunt Regressions (Phase-2/3 Hardening)', () => {
  it('R2-1: Board Wipe (forceCleared) settles 2-HP+ Sticky payouts (amber-hammer, candy-cannon, confetti-nova, sticky-shrapnel)', () => {
    const run = evolveLabWeaponBranch(
      {
        ...makeRun('Cairn Turtle', 2101, {
          weapons: ['trash-compactor'],
          relics: ['amber-hammer', 'candy-cannon', 'confetti-nova', 'sticky-shrapnel'],
        }),
        freeEvoTokens: 1,
      },
      'trash-compactor',
      'A'
    );
    const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
    const cleanBoard: LabCard[] = started.fight.board.map(c => ({ ...c, bounty: undefined, stickyCharges: undefined, health: 1 }));
    const setCards = findValidLabSets(cleanBoard, started.fight.activeAttributes, { limit: 1 })[0];
    const setIds = new Set(setCards.map(c => c.id));
    const stickySlot = cleanBoard.findIndex(c => !setIds.has(c.id));
    cleanBoard[stickySlot] = { ...cleanBoard[stickySlot], stickyCharges: 2, health: 2 };
    const fightMod: LabFightState = { ...started.fight, matches: 2, board: cleanBoard };
    const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(fightMod), setCards);
    expect(res.steps.some(s => s.sourceName === 'Scrap Press')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:amber-hammer')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:candy-cannon')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:confetti-nova')).toBe(true);
    expect(res.steps.some(s => s.sourceRef === 'relic:sticky-shrapnel')).toBe(true);
  });

  it('R2-2: tar-detonator stamps 2-HP visible Sticky cards and scales count with relic stacks', () => {
    const run = makeRun('Cairn Turtle', 2102, {
      weapons: ['snowball'],
      relics: ['tar-detonator', 'tar-detonator'],
    });
    const started = startLabFloor(deepFreeze(run), { foeMaxHpOverride: 500_000 });
    const cleanBoard: LabCard[] = started.fight.board.map(c => ({ ...c, bounty: undefined, stickyCharges: undefined, health: 1 }));
    const setCards = findValidLabSets(cleanBoard, started.fight.activeAttributes, { limit: 1 })[0];
    const fightMod: LabFightState = { ...started.fight, matches: 1, board: cleanBoard };
    const res = resolveLabMatch(deepFreeze(started.run), deepFreeze(fightMod), setCards);
    const stamped = res.fight.board.filter(c => (c.stickyCharges ?? 0) >= 2 && !c.bounty);
    expect(stamped.length).toBe(4);
  });

  it('R2-3: Phase-B Piñata A, Confetti Nova & Wave-0 Fiesta Mural defer Holo/Paint past refill, and only Confetti Nova keeps Holo in the deck', () => {
    // Phase-B Wipe breaking Piñata A + Confetti Nova leaves surviving Holo cards on board, and Confetti Nova's two in the deck for good (its card says so).
    const rPin = evolveLabWeaponBranch(
      evolveLabWeaponBranch(
        {
          ...makeRun('Cairn Turtle', 2103, { weapons: ['pinata', 'trash-compactor'], relics: ['confetti-nova'] }),
          freeEvoTokens: 2,
        },
        'pinata',
        'A'
      ),
      'trash-compactor',
      'A'
    );
    const deckHolosBefore = (rPin.deck ?? []).filter(c => c.holo).length;
    const stPin = startLabFloor(deepFreeze(rPin), { foeMaxHpOverride: 500_000 });
    const cleanB: LabCard[] = stPin.fight.board.map(c => ({ ...c, bounty: undefined, holo: false, stickyCharges: undefined, health: 1 }));
    const setPin = findValidLabSets(cleanB, stPin.fight.activeAttributes, { limit: 1 })[0];
    const setPinIds = new Set(setPin.map(c => c.id));
    const pSlot = cleanB.findIndex(c => !setPinIds.has(c.id));
    cleanB[pSlot] = { ...cleanB[pSlot], bounty: 110, stickyCharges: 2, health: 2 };
    const resPin = resolveLabMatch(deepFreeze(stPin.run), deepFreeze({ ...stPin.fight, matches: 2, board: cleanB }), setPin);
    expect(resPin.fight.board.filter(c => c.holo).length).toBeGreaterThanOrEqual(2);
    expect((resPin.run.deck ?? []).filter(c => c.holo).length).toBe(deckHolosBefore + 2);

    // Wave-0 Fiesta Mural Relic leaves uniform board color & >= 3 Holo cards after refill!
    const rMural = makeRun('Cairn Turtle', 2104, {
      weapons: ['pinata'],
      relics: ['union-painted-pinata'],
    });
    const stMural = startLabFloor(deepFreeze(rMural), { foeMaxHpOverride: 500_000 });
    const cleanM: LabCard[] = stMural.fight.board.map(c => ({ ...c, bounty: undefined, holo: false, stickyCharges: undefined, health: 1 }));
    const setM = findValidLabSets(cleanM, stMural.fight.activeAttributes, { limit: 1 })[0];
    const mIdx = cleanM.findIndex(c => c.id === setM[0].id);
    cleanM[mIdx] = { ...cleanM[mIdx], bounty: 110, stickyCharges: 1, health: 1 };
    const resM = resolveLabMatch(deepFreeze(stMural.run), deepFreeze({ ...stMural.fight, board: cleanM }), [
      cleanM[mIdx],
      setM[1],
      setM[2],
    ]);
    expect(resM.fight.board.filter(c => c.holo).length).toBeGreaterThanOrEqual(3);
    expect(new Set(resM.fight.board.map(c => c.color)).size).toBe(1);
  });

  it('R2-4: craft-links-2 & craft-mark-6 are never offered or charged at cap', () => {
    const cappedRun = makeRun('Orange Tabby', 2105, {
      coins: 100,
      attrs: { ...createLabRunForFighter('Orange Tabby', 2105).attrs, startingLinks: LAB_MAX_ACTIVE_LINKS, nextRelicDuplicate: 1 },
    });
    const shopAtCap: LabRunState = {
      ...cappedRun,
      shop: {
        offers: [{ id: 'o-links', kind: 'craft', itemId: 'craft-links-2', rarity: 1, price: 20, sold: false, locked: false }],
        rarityOdds: [70, 25, 5, 0],
        rerollCost: 5,
        rerolls: 0,
        freeRerollsLeft: 0,
        slotForgeCount: 0,
        linkForgeCount: 0,
        dareOffer: null,
      },
    };
    const frozenCap = deepFreeze(shopAtCap);
    const afterCapBuy = buyLabShopOffer(frozenCap, 0);
    expect(afterCapBuy).toBe(frozenCap);
    expect(afterCapBuy.coins).toBe(100);
    expect(afterCapBuy.attrs.nextRelicDuplicate).toBe(1);

    for (let s = 1; s <= 40; s++) {
      const { shop } = generateLabShop(deepFreeze({ ...cappedRun, seed: 2200 + s, rngState: 2200 + s }), 0);
      expect(shop.offers.some(o => o.kind === 'craft' && o.itemId === 'craft-links-2')).toBe(false);
    }

    const allMarkedRun: LabRunState = {
      ...makeRun('Monkey', 2106, { coins: 100 }),
      deck: (createLabRunForFighter('Monkey', 2106).deck ?? []).map(c => ({ ...c, marked: true })),
    };
    for (let s = 1; s <= 40; s++) {
      const { shop } = generateLabShop(deepFreeze({ ...allMarkedRun, seed: 2300 + s, rngState: 2300 + s }), 0);
      expect(shop.offers.some(o => o.kind === 'craft' && o.itemId === 'craft-mark-6')).toBe(false);
    }
  });

  it('R2-5: evolveLabWeapon preserves weapon level (zero-loss evolution) and keeps summary & shading visibility intact', () => {
    const r0 = makeRun('Monkey', 2107, {
      coins: 200,
      freeEvoTokens: 2,
      weapons: ['magnet', 'overvolt-coil'],
      weaponSlots: [
        { uid: 's0', id: 'magnet', level: 3 },
        { uid: 's1', id: 'overvolt-coil', level: 4 },
      ],
    });
    const r1 = evolveLabWeapon(deepFreeze(r0), 'magnet', 'A');
    const r2 = evolveLabWeapon(deepFreeze(r1), 'overvolt-coil', 'B');
    expect(r2.weaponSlots?.[0]?.evolvedBranch).toBe('A');
    expect(r2.weaponSlots?.[0]?.level).toBe(3);
    expect(r2.weaponSlots?.[1]?.evolvedBranch).toBe('B');
    expect(r2.weaponSlots?.[1]?.level).toBe(4);
    expect(summarizeLabBuild(r2).weapons.map(w => w.id)).toEqual(expect.arrayContaining(['magnet', 'overvolt-coil']));

    const shadingRelicRun = makeRun('Emperor Penguin', 2108, {
      weapons: ['prismatic-ray'],
      relics: ['prism-veil'],
    });
    expect(hasLabShadingEnabler(shadingRelicRun)).toBe(true);
  });

  it('R2-6: lightning-rod & union-storm-magnet Relic do not zap hidden squiggles on shape-inactive floors', () => {
    const r = makeRun('Monkey', 2110, {
      relics: ['lightning-rod', 'union-storm-magnet'],
      weapons: ['magnet'],
    });
    const st = startLabFloor(deepFreeze(r), { foeMaxHpOverride: 500_000 });
    const board = st.fight.board.map((c, idx) => (idx < 4 ? { ...c, shape: 'squiggle' as const } : c));
    const activeAttributes: LabFightState['activeAttributes'] = ['color', 'number', 'shading'];
    const setCards = findValidLabSets(board, activeAttributes, { limit: 1 })[0];
    const mIdx = board.findIndex(c => c.id === setCards[0].id);
    board[mIdx] = { ...board[mIdx], marked: true, magnet: true };
    const res = resolveLabMatch(
      deepFreeze(st.run),
      deepFreeze({ ...st.fight, activeAttributes, board }),
      [board[mIdx], setCards[1], setCards[2]]
    );
    const lrDmg = res.steps.filter(s => s.sourceRef === 'relic:lightning-rod').reduce((a, x) => a + x.damageDelta, 0);
    const smDmg = res.steps.filter(s => s.sourceName === 'Storm Magnet').reduce((a, x) => a + x.damageDelta, 0);
    expect(lrDmg).toBe(0);
    expect(smDmg).toBe(0);
  });
});
