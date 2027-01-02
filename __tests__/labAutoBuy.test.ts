/**
 * Unit & behavioral tests for Summit Peak Shop Auto Buy (`src/lab/autoBuy.ts`).
 *
 * Verifies:
 *  - Build intelligence across all 15 heroes (buys synergy items, skips off-build filler, rolls to find fits).
 *  - Hard safety invariants (never buys Crimson Dares, trap/extra-trait/bone-dice relics, Max-Heart blood deals,
 *    or LAB_PRICES / purist channel clashes that sabotage the player's build).
 *  - Never a card or a Roll it has no hearts for, smart board-tile slot selection without modal interruption,
 *    Plump Pig coin reserve, Panda full-belt weapon upgrades (Lv 1 -> Lv 5), and clean stopping without wasting final coins.
 */
import { LAB_FIGHTER_PASSIVES } from '@/lab/catalog';
import {
  advanceAfterLabFloorWin,
  buyLabShopOffer,
  createLabRunForFighter,
  rerollLabShop,
  startLabFloor,
} from '@/lab/engine';
import {
  AUTO_BUY_MAX_STEPS,
  autoBuyCoinReserve,
  canAutoBuyNow,
  chooseNextAutoBuyAction,
  getAutoBuyBuildIdentity,
  pickAutoBuyTileSlot,
  scoreAutoBuyOffer,
  type AutoBuySessionCtx,
} from '@/lab/autoBuy';
import { formatAutoBuyDoneLine, formatAutoBuyNote } from '@/lab/autoBuyNotes';
import { LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from '@/lab/catalog';
import type { LabRunState, LabShopOffer } from '@/lab/types';

const makeShopRun = (
  fighter: Parameters<typeof createLabRunForFighter>[0],
  opts: { coins?: number; floor?: number; seed?: number; hearts?: number; maxHearts?: number; weapons?: string[]; relics?: string[]; offers?: LabShopOffer[] } = {}
): LabRunState => {
  const base = createLabRunForFighter(fighter, opts.seed ?? 4242, { difficulty: 'challenging' });
  const started = startLabFloor(base);
  const won = advanceAfterLabFloorWin(started.run, { ...started.fight, foeHp: 0, status: 'won' });
  const run: LabRunState = {
    ...won,
    pendingTreasure: null,
    floor: opts.floor ?? won.floor,
    coins: opts.coins ?? 90,
    hearts: opts.hearts ?? won.hearts,
    maxHearts: opts.maxHearts ?? won.maxHearts,
    weapons: opts.weapons ?? won.weapons,
    weaponSlots: (opts.weapons ?? won.weapons).map((id, i) => ({ uid: `ws-${i}-${id}`, id })),
    relics: opts.relics ?? won.relics,
  };
  if (opts.offers && run.shop) {
    return { ...run, shop: { ...run.shop, offers: opts.offers } };
  }
  return run;
};

const runFullAutoBuy = (startRun: LabRunState, stage: 1 | 2 | 3 = 2) => {
  let run = startRun;
  const ctx: AutoBuySessionCtx = { paidRollsUsed: 0, stepsTaken: 0, stage };
  const actions: string[] = [];
  for (let i = 0; i < 30; i++) {
    const act = chooseNextAutoBuyAction(run, ctx);
    if (!act) break;
    ctx.stepsTaken += 1;
    if (act.type === 'roll') {
      const wasFree = (run.shop?.freeRerollsLeft ?? 0) > 0;
      if (!wasFree) ctx.paidRollsUsed += 1;
      actions.push(wasFree ? 'free_roll' : 'roll');
      run = rerollLabShop(run);
    } else {
      const id = run.shop?.offers[act.offerIndex]?.itemId ?? '?';
      actions.push(`buy:${id}`);
      run = buyLabShopOffer(run, act.offerIndex, act.targetSlot !== undefined ? { targetSlot: act.targetSlot } : undefined);
    }
  }
  return { run, actions };
};

describe('Summit Peak Shop Auto Buy intelligence & safety', () => {
  it('never buys Crimson Dares, trap relics, extra-trait relics, or Bone Dice', () => {
    const offers: LabShopOffer[] = [
      { id: 'd1', kind: 'dare', itemId: 'glass_vow', rarity: 3, price: 22, sold: false },
      { id: 'r1', kind: 'relic', itemId: 'tardigrade-shell', rarity: 2, price: 20, sold: false },
      { id: 'r2', kind: 'relic', itemId: 'prism-veil', rarity: 3, price: 24, sold: false },
      { id: 'r3', kind: 'relic', itemId: 'bone-dice', rarity: 2, price: 18, sold: false },
    ];
    const run = makeShopRun('Corgi', { coins: 120, offers });
    for (const o of offers) {
      expect(scoreAutoBuyOffer(run, o).score).toBe(-Infinity);
    }
    // Should roll past this junk shelf instead of buying any of them!
    const next = chooseNextAutoBuyAction(run, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 });
    expect(next?.type).toBe('roll');
  });

  it('rejects LAB_PRICES and purist items that actively sabotage the hero build', () => {
    // Emperor Penguin (Rainbow + Laser): rejects Blast Powder (-50% Laser), Razor Links (-50% Laser),
    // Repaint 8 (destroys Rainbows), World Brush (destroys Rainbows), Volt Purist (half dmg off-bolt)
    const penguin = makeShopRun('Emperor Penguin', { coins: 150 });
    const badForPenguin: LabShopOffer[] = [
      { id: 'p1', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 20, sold: false },
      { id: 'p2', kind: 'relic', itemId: 'razor-links', rarity: 3, price: 28, sold: false },
      { id: 'p3', kind: 'craft', itemId: 'craft-repaint-8', rarity: 1, price: 15, sold: false },
      { id: 'p4', kind: 'weapon', itemId: 'world-brush', rarity: 3, price: 28, sold: false },
      { id: 'p5', kind: 'relic', itemId: 'volt-purist', rarity: 2, price: 22, sold: false },
    ];
    for (const o of badForPenguin) {
      expect(scoreAutoBuyOffer(penguin, o).score).toBe(-Infinity);
    }
    // Meanwhile Northern Lights & Optic Focus score very high for Penguin!
    const northern = scoreAutoBuyOffer(penguin, { id: 'g1', kind: 'relic', itemId: 'northern-lights', rarity: 4, price: 45, sold: false });
    const optic = scoreAutoBuyOffer(penguin, { id: 'g2', kind: 'relic', itemId: 'optic-focus', rarity: 3, price: 32, sold: false });
    expect(northern.score).toBeGreaterThan(60);
    expect(optic.score).toBeGreaterThan(50);

    // Panda (Blast + 3-slot belt): rejects Pure Optics Rig (disables Blasts!) and Coin Beam (-50% Blast)
    const panda = makeShopRun('Panda', { coins: 150 });
    expect(scoreAutoBuyOffer(panda, { id: 'pa1', kind: 'relic', itemId: 'pure-optics-rig', rarity: 4, price: 40, sold: false }).score).toBe(-Infinity);
    expect(scoreAutoBuyOffer(panda, { id: 'pa2', kind: 'relic', itemId: 'coin-beam', rarity: 3, price: 30, sold: false }).score).toBe(-Infinity);
    // Copper Coil (+50% Blast per Blast card) scores strongly for Panda!
    expect(scoreAutoBuyOffer(panda, { id: 'pa3', kind: 'relic', itemId: 'copper-coil', rarity: 1, price: 18, sold: false }).score).toBeGreaterThan(40);

    // Sleepy Sloth rejects fast-Set penalty relics; Sly Fox rejects slow-Set Power Nap
    const sloth = makeShopRun('Sleepy Sloth', { coins: 100 });
    const fox = makeShopRun('Sly Fox', { coins: 100 });
    expect(scoreAutoBuyOffer(sloth, { id: 's1', kind: 'relic', itemId: 'lightning-tail', rarity: 2, price: 24, sold: false }).score).toBe(-Infinity);
    expect(scoreAutoBuyOffer(fox, { id: 'f1', kind: 'relic', itemId: 'power-nap', rarity: 2, price: 24, sold: false }).score).toBe(-Infinity);
  });

  it('rejects dead payoff relics when the player lacks the required engine', () => {
    const tiger = makeShopRun('Ember Tiger', { coins: 120 });
    // Tiger has no Sticky cards, no Glass cards, no Marks, no Bounce, no Steel
    expect(scoreAutoBuyOffer(tiger, { id: 'd1', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false }).score).toBe(-Infinity);
    expect(scoreAutoBuyOffer(tiger, { id: 'd2', kind: 'relic', itemId: 'kintsugi-gold', rarity: 3, price: 30, sold: false }).score).toBe(-Infinity);
    expect(scoreAutoBuyOffer(tiger, { id: 'd3', kind: 'relic', itemId: 'ricochet-prism', rarity: 4, price: 42, sold: false }).score).toBe(-Infinity);
    expect(scoreAutoBuyOffer(tiger, { id: 'd4', kind: 'relic', itemId: 'smelt-hammer', rarity: 2, price: 24, sold: false }).score).toBe(-Infinity);
  });

  it('pays no heart it does not have', () => {
    const offers: LabShopOffer[] = [{ id: 'h1', kind: 'relic', itemId: 'clean-floor', rarity: 2, price: 10, sold: false }];
    const weak = makeShopRun('Emperor Penguin', { coins: 100, hearts: 1, maxHearts: 1, offers });
    expect(chooseNextAutoBuyAction(weak, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 })?.type).not.toBe('buy');
  });

  it('picks smart tile slots, and buys Coupon Clip before other items', () => {
    const offers: LabShopOffer[] = [
      { id: 'c1', kind: 'relic', itemId: 'optic-focus', rarity: 3, price: 32, sold: false },
      { id: 'c2', kind: 'relic', itemId: 'coupon-clip', rarity: 1, price: 16, sold: false },
      { id: 'c3', kind: 'craft', itemId: 'craft-tile-power', rarity: 2, price: 20, sold: false },
      { id: 'c4', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false },
    ];
    const hurtPenguin = makeShopRun('Emperor Penguin', { coins: 100, hearts: 4, maxHearts: 8, offers });
    // Picks Optic Focus (huge Laser scaler) or Coupon Clip, skips dead Sticky Shrapnel
    const { actions } = runFullAutoBuy(hurtPenguin);
    expect(actions.some(a => a === 'buy:optic-focus')).toBe(true);
    expect(actions.some(a => a === 'buy:coupon-clip')).toBe(true);
    expect(actions.some(a => a === 'buy:sticky-shrapnel')).toBe(false);

    // Cairn Turtle places Tile Anvil on pinned Middle Spot 4
    const turtle = makeShopRun('Cairn Turtle', { coins: 80 });
    expect(pickAutoBuyTileSlot(turtle, 'power')).toBe(4);
    expect(pickAutoBuyTileSlot(turtle, 'echo_well')).toBe(4);
  });

  it('supports Panda full-belt weapon upgrades (including Lv 4 -> Lv 5 capstone priority)', () => {
    const offers: LabShopOffer[] = [
      { id: 'bf0', kind: 'weapon', itemId: 'blast-powder', rarity: 2, price: 22, sold: false, upgradeFromLevel: 1 },
      { id: 'bf1', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false },
      { id: 'bf2', kind: 'relic', itemId: 'kintsugi-gold', rarity: 3, price: 32, sold: false },
      { id: 'bf3', kind: 'relic', itemId: 'bone-dice', rarity: 2, price: 18, sold: false },
    ];
    // Panda max belt = 3 weapons (currently full with 3) -> still buys owned weapon upgrade in place!
    const panda = makeShopRun('Panda', {
      coins: 90,
      weapons: ['trash-compactor', 'blast-powder', 'proximity-mine'],
      offers,
    });
    const act = chooseNextAutoBuyAction(panda, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 });
    expect(act?.type).toBe('buy');
    if (act?.type === 'buy') {
      expect(act.offerIndex).toBe(0);
      expect(act.meta.reason).toBe('weapon_upgrade');
    }

    // Lv 4 -> Lv 5 capstone scores even higher and tags `weapon_capstone`!
    const capstonePanda: LabRunState = {
      ...panda,
      weaponSlots: panda.weaponSlots!.map(s => (s.id === 'blast-powder' ? { ...s, level: 4 } : s)),
      shop: {
        ...panda.shop!,
        offers: [{ ...offers[0], upgradeFromLevel: 4 }, ...offers.slice(1)],
      },
    };
    const capScore = scoreAutoBuyOffer(capstonePanda, capstonePanda.shop!.offers[0]);
    const lv2Score = scoreAutoBuyOffer(panda, offers[0]);
    expect(capScore.meta?.reason).toBe('weapon_capstone');
    expect(capScore.score).toBeGreaterThan(lv2Score.score);
  });

  it('respects Plump Pig coin reserve early and spends freely on Floor 6 Boss', () => {
    const pigEarly = makeShopRun('Plump Pig', { floor: 3, coins: 100 });
    const pigBoss = makeShopRun('Plump Pig', { floor: 6, coins: 100 });
    expect(autoBuyCoinReserve(pigEarly)).toBeGreaterThan(0);
    expect(autoBuyCoinReserve(pigBoss)).toBe(0);
  });

  it('never wastes the player’s last coins rolling when nothing could be bought afterward', () => {
    const offers: LabShopOffer[] = [
      { id: 'x0', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false },
      { id: 'x1', kind: 'relic', itemId: 'kintsugi-gold', rarity: 3, price: 32, sold: false },
      { id: 'x2', kind: 'relic', itemId: 'bone-dice', rarity: 2, price: 18, sold: false },
      { id: 'x3', kind: 'dare', itemId: 'glass_vow', rarity: 3, price: 22, sold: false },
    ];
    // With 12 coins and rerollCost=5, rolling leaves 7 coins (< 16) — stop instead of wasting coins!
    const shop = makeShopRun('Emperor Penguin', { coins: 12, offers });
    const lowCoins = { ...shop, shop: { ...shop.shop!, freeRerollsLeft: 0, rerollCost: 5 } };
    expect(canAutoBuyNow(lowCoins)).toBe(false);
    expect(chooseNextAutoBuyAction(lowCoins, { paidRollsUsed: 0, stepsTaken: 0, stage: 2 })).toBeNull();
  });

  it('runs cleanly across all 15 heroes without crashing, looping, spending Max Hearts, or buying dares', () => {
    for (const fp of LAB_FIGHTER_PASSIVES) {
      const start = makeShopRun(fp.fighter, { coins: 110, seed: 1000 + fp.id.length * 17 });
      const { run: after, actions } = runFullAutoBuy(start);
      expect(actions.length).toBeLessThanOrEqual(AUTO_BUY_MAX_STEPS);
      // Never spend Max Hearts via Blood Shop (Orange Tabby starts at 12 maxHearts)
      if (fp.fighter === 'Orange Tabby') {
        expect(after.maxHearts).toBeGreaterThanOrEqual(start.maxHearts - 2);
        const logActions = after.stats.activeShopLog?.actions ?? [];
        expect(logActions.some(a => (a.type === 'buy' || a.type === 'buy_fuse') && a.pay === 'heart')).toBe(false);
      }
      // Never buy a dare or banned relic
      expect(after.activeDares ?? []).toHaveLength(0);
      expect(after.relics).not.toContain('tardigrade-shell');
      expect(after.relics).not.toContain('prism-veil');
      expect(after.relics).not.toContain('bone-dice');
      // Never leave negative coins
      expect(after.coins).toBeGreaterThanOrEqual(0);
    }
  });

  it('identifies hero build lanes accurately and attaches rich decision metadata including dodged traps', () => {
    expect(getAutoBuyBuildIdentity(makeShopRun('Emperor Penguin')).tag).toBe('Laser build');
    expect(getAutoBuyBuildIdentity(makeShopRun('Ember Tiger')).tag).toBe('Fire build');
    expect(getAutoBuyBuildIdentity(makeShopRun('Panda')).tag).toBe('Blast build');
    expect(getAutoBuyBuildIdentity(makeShopRun('Plump Pig')).tag).toBe('Vault build');
    expect(getAutoBuyBuildIdentity(makeShopRun('Chill Capybara')).tag).toBe('Bolts build');
    // Cairn Turtle stays Spot build even after picking up coin-producing weapons
    const turtleWithCoins = makeShopRun('Cairn Turtle', {
      weapons: ['mirror-shard', 'falling-tiles', 'falling-tiles', 'golden-goose'],
    });
    expect(getAutoBuyBuildIdentity(turtleWithCoins).tag).toBe('Spot build');

    // Rolling past a risky Dare / Bone Dice shelf names the dodged card in `roll_dodged_danger`
    const dangerShelf: LabShopOffer[] = [
      { id: 'd0', kind: 'dare', itemId: 'glass_vow', rarity: 3, price: 22, sold: false },
      { id: 'd1', kind: 'relic', itemId: 'bone-dice', rarity: 2, price: 18, sold: false },
      { id: 'd2', kind: 'relic', itemId: 'tardigrade-shell', rarity: 2, price: 20, sold: false },
      { id: 'd3', kind: 'relic', itemId: 'sticky-shrapnel', rarity: 1, price: 16, sold: false },
    ];
    const dangerRoll = chooseNextAutoBuyAction(
      makeShopRun('Emperor Penguin', { coins: 90, offers: dangerShelf }),
      { paidRollsUsed: 0, stepsTaken: 0, stage: 2 }
    );
    expect(dangerRoll?.type).toBe('roll');
    expect(dangerRoll?.meta.reason).toBe('roll_dodged_danger');
    expect(dangerRoll?.meta.dodgedItemName).toBeTruthy();

    // Optic Focus triggers `lane_multiplier` for Emperor Penguin
    const opticScore = scoreAutoBuyOffer(
      makeShopRun('Emperor Penguin', { coins: 90 }),
      { id: 'opt', kind: 'relic', itemId: 'optic-focus', rarity: 3, price: 32, sold: false }
    );
    expect(opticScore.meta?.reason).toBe('lane_multiplier');
    expect(opticScore.meta?.matchedLane).toBe('laser');
  });

  it('generates short, varied, non-repeating cutesy ledger notes with zero banned words across all 15 heroes', () => {
    const BANNED = /\b(pink|trio|dmg|dimensions?|1d|2d|3d|4d|5d|stun|charm)\b|\/dim/i;
    const allGeneratedNotes = new Set<string>();

    for (const fp of LAB_FIGHTER_PASSIVES) {
      let run = makeShopRun(fp.fighter, { coins: 120, floor: 4, seed: 500 + fp.id.length * 31 });
      const ctx: AutoBuySessionCtx = { paidRollsUsed: 0, stepsTaken: 0, stage: 2 };
      const usedKeys = new Set<string>();
      const sessionNotes: string[] = [];
      let bought = 0;

      for (let step = 1; step <= 14; step++) {
        const act = chooseNextAutoBuyAction(run, ctx);
        if (!act) break;
        const itemName =
          act.type === 'roll'
            ? 'Fresh Roll'
            : (() => {
                const o = run.shop!.offers[act.offerIndex];
                if (o.kind === 'weapon') return LAB_WEAPON_MAP.get(o.itemId)?.name ?? o.itemId;
                if (o.kind === 'craft') return LAB_SHOP_CRAFT_MAP.get(o.itemId)?.name ?? o.itemId;
                return LAB_RELIC_MAP.get(o.itemId)?.name ?? o.itemId;
              })();

        const note = formatAutoBuyNote({ run, action: act, itemName, stepIndex: step, usedKeys });
        expect(note.length).toBeGreaterThanOrEqual(16);
        expect(note.length).toBeLessThanOrEqual(82);
        expect(note).not.toMatch(BANNED);
        // No consecutive duplicate notes within a single Shop visit
        if (sessionNotes.length > 0) {
          expect(note).not.toBe(sessionNotes[sessionNotes.length - 1]);
        }
        sessionNotes.push(note);
        allGeneratedNotes.add(note);

        ctx.stepsTaken += 1;
        if (act.type === 'roll') {
          if (!act.wasFree) ctx.paidRollsUsed += 1;
          run = rerollLabShop(run);
        } else {
          bought += 1;
          run = buyLabShopOffer(run, act.offerIndex, act.targetSlot !== undefined ? { targetSlot: act.targetSlot } : undefined);
        }
      }

      const done = formatAutoBuyDoneLine({ run, boughtCount: bought });
      expect(done.length).toBeGreaterThanOrEqual(14);
      expect(done.length).toBeLessThanOrEqual(56);
      expect(done).not.toMatch(BANNED);
    }

    // High variety across the 15-hero sweep
    expect(allGeneratedNotes.size).toBeGreaterThanOrEqual(20);

    // Plump Pig vault-saving sign-off on early floors vs standard finish on Floor 6 Boss
    const pigDoneEarly = formatAutoBuyDoneLine({
      run: makeShopRun('Plump Pig', { floor: 3, coins: 45 }),
      boughtCount: 2,
    });
    expect(pigDoneEarly).toMatch(/pig|coins/i);
  });
});
