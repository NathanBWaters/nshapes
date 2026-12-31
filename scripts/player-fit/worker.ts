/**
 * Runs inside an unpacked older version of the game (`../fit-player.ts` starts it there), so that every recorded fight
 * and Shop is replayed by the rules it was played with. Everything from the game is loaded from the working folder.
 */
import { readFileSync, writeFileSync } from 'fs';
import { join } from 'path';

const from = (path: string): any => require(join(process.cwd(), 'src/lab', path));
const [job, recordingsFile, version, outFile, optsJson] = process.argv.slice(2);
const opts = JSON.parse(optsJson || '{}');
const engine = from('engine');
const replay = from('replay');
const unions = from('unions');
const shop = from('balance/playerShop');
const model = from('balance/playerModel');
const bot = from('balance/simBot');

interface Row { id: string; p: any }
const rows: Row[] = JSON.parse(readFileSync(recordingsFile, 'utf8')).filter(
  (r: Row) => r.p.app_version === version && r.p.lab_fight_recording && !r.p.lab_is_coop && r.p.lab_floor <= 6
);
const climbs = new Map<string, Row[]>();
for (const r of rows) {
  const key = `${r.p.player_code}|${r.p.lab_run_id}`;
  climbs.set(key, [...(climbs.get(key) ?? []), r]);
}

export const seeded = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const powerOf = (f: any): number => {
  const left = Math.max(0, f.timeLeftMs / Math.max(1, f.timerTotalMs));
  return f.status === 'won' ? Math.min(50, 1 / Math.max(0.02, 1 - left)) : Math.max(0.02, Math.min(0.99, 1 - f.foeHp / f.foeMaxHp));
};
const centerOf = engine.centerSlotForBoard ?? from('deckEngine').centerSlotForBoard;

/** How quick and how careful each person is, next to the simulated player, and how they shop (`fit-player.ts` measures it). */
interface Person { pace: number; uneven?: number; slips: number; habits?: { buy: number; roll: number } }
const AVERAGE: Person = { pace: 1, slips: 1 };
const personOf = (player: string): Person => opts.people?.[player] ?? AVERAGE;

/** One fight by the simulated player, from a state a real player really had. */
const playFight = (startRun: any, startFight: any, rng: () => number, who = AVERAGE): { run: any; fight: any } => {
  let run = { ...startRun, rngState: Math.floor(rng() * 2 ** 31) };
  let fight = startFight;
  if (!fight) ({ run, fight } = engine.startLabFloor(run));
  for (let guard = 0; guard < 200 && fight.status === 'playing'; guard++) {
    const sets = engine.findValidLabSets(fight.board, fight.activeAttributes, { limit: 400 });
    if (sets.length === 0) break;
    const ms = model.samplePlayerFindMs(run, fight, sets.length, rng, { timeLeftMs: fight.timeLeftMs, clockSpeedMult: run.clockSpeedMult ?? 1, paceMult: who.pace, uneven: who.uneven });
    const hint = model.playerTakesHint(run, ms, rng);
    const tick = engine.tickLabFightEnemy(fight, run, ms, { isChainPlaying: false });
    ({ run, fight } = tick);
    if (tick.timedOut || tick.defeated || fight.status !== 'playing' || run.hearts <= 0) break;
    if (model.playerMakesMistake(fight.activeAttributes.length, rng, who.slips)) {
      const slip = engine.applyLabMistake(run, fight);
      ({ run, fight } = slip);
      if (slip.defeated || fight.status !== 'playing' || run.hearts <= 0) break;
    }
    if (hint) {
      run = { ...run, hints: run.hints - 1 };
      fight = { ...fight, hintsUsed: fight.hintsUsed + 1 };
    }
    const live = engine.findValidLabSets(fight.board, fight.activeAttributes, { limit: 400 });
    if (live.length === 0) break;
    const middle = fight.cairnSlot ?? run.cairnSlot ?? centerOf(fight.board.length);
    const pick = hint ? engine.pickLabHintSet(fight, run, live) ?? live[0] : model.pickPlayerSet(run, fight, live, middle, rng) ?? live[0];
    const hit = engine.resolveLabMatch(run, fight, [...pick], { hinted: hint, usedFullWild: pick.some((c: any) => Boolean(c.isWild)) });
    if (!hit.valid) break;
    ({ run, fight } = hit);
  }
  return { run, fight };
};

const gapsOf = (fight: any): number[] => {
  const at = (fight.matchHistory ?? []).filter((m: any) => !m.isEcho).map((m: any) => m.elapsedMs ?? m.atMs).filter((x: any) => typeof x === 'number');
  return at.map((x: number, i: number) => (x - (at[i - 1] ?? 0)) / 1000);
};
const facts = (fight: any) => ({
  won: fight.status === 'won', power: powerOf(fight), sets: fight.matches, damage: fight.damageDealt,
  seconds: fight.elapsedMs / 1000, slips: fight.mistakes, hints: fight.hintsUsed,
  /** Seconds from each Set to the next: heroes and items ask whether one was quick. */
  gaps: gapsOf(fight),
});

// ─── The Shop, rebuilt ───────────────────────────────────────────────────────

const countOf = (list: string[]) => list.reduce((m: Record<string, number>, x) => ((m[x] = (m[x] ?? 0) + 1), m), {});
const lacking = (want: string[], have: string[]) => {
  const m = countOf(want);
  for (const x of have) m[x] = (m[x] ?? 0) - 1;
  return m;
};
const sameBag = (a: string[], b: string[]) => Object.values(lacking(a, b)).every(n => n === 0);
const fusedCount = (run: any) => (run.weaponSlots ?? []).filter((s: any) => s.unionPartnerId || s.unionId).length;

interface Look {
  run: { weapons: string[]; relics: string[] };
  coins: number;
  offers: any[];
  /** Coins each offer would cost, the fee for a fusion on a full belt included. Missing: cannot be bought. */
  costs: (number | null)[];
  /** What makes each offer attractive, by `buyFeatures`. */
  rows?: number[][];
  state?: any;
  belt: number;
  bought: number[];
  hearts: number[];
  coinsAfter: number;
  rollCost: number;
  rollFree: boolean;
  rolled: boolean;
}
interface Visit {
  id: string; climb: string; player: string; hero: string; floor: number;
  looks: Look[]; chest: { offered: any[]; taken: number } | null; carried: string[]; locked: any[];
  evolved: { from: string[]; took: string; branch: string }[]; fused: number; couldFuse: boolean; healed: boolean; couldHeal: boolean;
  end: any[]; left: number;
}

const lookAt = (run: any): Omit<Look, 'bought' | 'hearts' | 'coinsAfter' | 'rolled'> => {
  const belt = engine.maxLabWeaponsFor(run) - run.weapons.length;
  const slots = { ...run, weaponSlots: unions.normalizeWeaponSlots(run) };
  const costs = run.shop.offers.map((o: any) => {
    if (o.sold) return null;
    if (o.kind !== 'weapon' || belt > 0) return o.price;
    const fuse = unions.canBuyAndFuse(slots, o.itemId, o.price).matches;
    return fuse.length > 0 ? Math.min(...fuse.map((m: any) => m.totalCost)) : null;
  });
  return {
    state: run,
    run: { weapons: [...run.weapons], relics: [...run.relics] }, coins: run.coins, belt, offers: run.shop.offers.map((o: any) => ({ ...o })), costs,
    rollCost: run.shop.rerollCost, rollFree: run.shop.freeRerollsLeft > 0,
  };
};

/** The same features the simulated player goes by, for a Shop as it really stood. */
const rowsOf = (look: Look): number[][] => {
  const { strengthGains } = from('balance/strengthNow');
  const withIt = look.offers.map((_: any, i: number) => (look.costs[i] === null && !look.bought.includes(i) ? null : bot.ownedAfter(look.state, i)));
  const gains = strengthGains(look.state, withIt, shop.SHOP_TRIES);
  return look.offers.map((o: any, i: number) => shop.buyFeatures(look.run, o, gains[i]));
};

const fusesOf = (run: any): any[] => {
  const slots = run.weaponSlots ?? [];
  const out: any[] = [];
  for (let i = 0; i < slots.length; i++)
    for (let j = i + 1; j < slots.length; j++) {
      const next = engine.fuseLabWeapons(run, slots[i].uid, slots[j].uid);
      if (next !== run && fusedCount(next) > fusedCount(run)) out.push(next);
    }
  return out;
};

const rebuild = (before: Row, after: Row, lastOffers: any[]): { visit: Visit; pre: any; post: any } | { pre: any; post: any } | null => {
  const end = replay.replayLabFight(before.p.lab_fight_recording);
  const post = replay.restoreRunFromInitial(replay.deserializeLabRecording(after.p.lab_fight_recording).initial);
  if (!end.parity || !post) return null;

  const open = lastOffers.filter(o => !o.sold && !o.gift);
  let lockSets: any[][] = [[]];
  for (const o of open) lockSets = [...lockSets, ...lockSets.map(l => [...l, o])];
  lockSets.sort((a, b) => a.length - b.length);
  let pre: any = null;

  for (const locked of lockSets) {
    const start = engine.advanceAfterLabFloorWin({ ...end.run, lockedShopOffers: locked.map(o => ({ ...o, locked: true })) }, end.fight);
    pre ??= start;
    const newEvos: string[] = post.evolvedWeapons.filter((w: string) => !start.evolvedWeapons.includes(w));
    const evolve = (run: any) => newEvos.reduce((r: any, w) => engine.evolveLabWeaponBranch(r, w, post.evolvedBranches?.[w] ?? 'A'), run);
    const spots = (post.slotPower ?? []).map((_: unknown, i: number) => i).filter(
      (i: number) => (post.slotPower[i] ?? 0) !== (start.slotPower?.[i] ?? 0) || post.boardSlotStamps?.[i] !== start.boardSlotStamps?.[i]
    );
    const toFuse = fusedCount(post) - fusedCount(start);
    const known = new Set([...post.weapons, ...(post.weaponSlots ?? []).flatMap((s: any) => [s.id, s.unionPartnerId])]);
    const isPost = (r: any) =>
      r.rngState === post.rngState && r.coins === post.coins && r.stats.shopBuys === post.stats.shopBuys &&
      sameBag(r.weapons, post.weapons) && sameBag(r.relics, post.relics) && fusedCount(r) === fusedCount(post);
    let found: { looks: Look[]; end: any; healed: boolean } | null = null;
    let budget = 0;
    let withLocks = false;

    /** Hearts were for sale until v0.1.513. */
    const heal = (r: any) => (engine.healLabRun ? engine.healLabRun(r) : r);
    const fused = (r: any) => (fusedCount(r) < fusedCount(post) ? fusesOf(r) : []);
    const finish = (r: any): any => {
      for (const a of [r, ...fused(r)]) for (const b of newEvos.length > 0 ? [a, evolve(a)] : [a]) for (const c of [b, heal(b)]) if (isPost(c)) return c;
      return null;
    };
    const visitRoll = (run: any, looks: Look[]): boolean => {
      if (budget-- < 0 || !run.shop) return false;
      const look = lookAt(run);
      const buyFrom = (cur: any, i: number, bought: number[], hearts: number[]): boolean => {
        if (budget-- < 0) return false;
        if (i >= look.offers.length) {
          const seen: Look = { ...look, bought, hearts, coinsAfter: cur.coins, rolled: true };
          if (cur.stats.shopRerolls === post.stats.shopRerolls) {
            const done = finish(cur);
            if (done) found = { looks: [...looks, { ...seen, coinsAfter: done.coins, rolled: false }], end: done.shop.offers, healed: Boolean(done.shop.healed) };
            return Boolean(done);
          }
          const ready = [cur, ...fused(cur)]
            .flatMap(r => (newEvos.length > 0 && r.freeEvoTokens > 0 ? [r, evolve(r)] : [r]))
            .flatMap(r => { const h = heal(r); return h === r ? [r] : [r, h]; });
          const free = cur.shop.offers.map((o: any, k: number) => (o.sold || o.gift ? -1 : k)).filter((k: number) => k >= 0);
          const holds: number[][] = [[], ...(withLocks ? [...free.map((k: number) => [k]), ...free.flatMap((k: number, a: number) => free.slice(a + 1).map((m: number) => [k, m]))] : [])];
          for (const hold of holds) for (const r of ready) {
            const held = hold.reduce((x: any, k) => (x.shop.offers[k].locked ? x : engine.toggleLabShopLock(x, k)), r);
            const next = engine.rerollLabShop(held);
            if (next !== held && visitRoll(next, [...looks, { ...seen, coinsAfter: r.coins }])) return true;
          }
          return false;
        }
        const o = cur.shop.offers[i];
        if (!o.sold && cur.stats.shopBuys < post.stats.shopBuys) {
          const wanted =
            o.kind === 'weapon' ? (lacking(post.weapons, cur.weapons)[o.itemId] ?? 0) > 0 || (toFuse > 0 && known.has(o.itemId))
            : o.kind === 'relic' ? (lacking(post.relics, cur.relics)[o.itemId] ?? 0) > 0
            : true;
          if (wanted) for (const payWithHeart of cur.maxHearts > post.maxHearts ? [false, true] : [false]) {
            const ways = (o.kind === 'craft' && spots.length > 0 ? [undefined, ...spots] : [undefined]).map((targetSlot: number | undefined) => engine.buyLabShopOffer(cur, i, { payWithHeart, targetSlot }));
            if (o.kind === 'weapon' && toFuse > 0) for (const s of cur.weaponSlots ?? []) ways.push(engine.buyAndFuseLabShopOffer(cur, i, s.uid, { payWithHeart }));
            for (const next of ways) if (next !== cur && buyFrom(next, i + 1, [...bought, i], payWithHeart ? [...hearts, i] : hearts)) return true;
          }
        }
        return buyFrom(cur, i + 1, bought, hearts);
      };
      return buyFrom(run, 0, [], []);
    };

    const chest = start.pendingTreasure;
    const doors: [any, number][] = chest
      ? [...chest.choices.map((_: unknown, c: number) => [engine.claimLabTreasureChoice(start, c), c]).filter(([x]: any) => x.claimed).map(([x, c]: any) => [x.run, c]), [engine.skipLabTreasureChest(start), -1]]
      : [[start, -1]];
    for (withLocks of [false, true]) for (const [door, taken] of doors) for (const first of newEvos.length > 0 ? [evolve(door), door] : [door]) {
      if (found) break;
      budget = withLocks ? 60_000 : 30_000;
      if (!visitRoll(first, [])) continue;
      const got = found as unknown as { looks: Look[]; end: any[]; healed: boolean };
      for (const look of got.looks) {
        look.rows = rowsOf(look);
        delete look.state;
      }
      const owned = [...new Set<string>([...start.weapons, ...post.weapons])].filter(w => !start.evolvedWeapons.includes(w));
      return {
        pre: start, post,
        visit: {
          id: after.id, climb: `${after.p.player_code}|${after.p.lab_run_id}`, player: after.p.player_code, hero: before.p.fighter, floor: before.p.lab_floor,
          looks: got.looks, chest: chest ? { offered: chest.choices.map((c: any) => ({ ...c, open: c.kind !== 'weapon' || start.weapons.length < engine.maxLabWeaponsFor(start) })), taken } : null,
          carried: locked.map(o => o.itemId), locked, evolved: newEvos.map(w => ({ from: owned, took: w, branch: post.evolvedBranches?.[w] ?? 'A' })),
          fused: toFuse, couldFuse: fusesOf({ ...post, coins: post.coins + (toFuse > 0 ? 999 : 0) }).length > 0 || toFuse > 0, healed: got.healed, couldHeal: start.hearts < start.maxHearts,
          end: got.end, left: post.coins,
        },
      };
    }
  }
  return { pre, post };
};

/** Rebuilding takes a minute and never changes, so its results are kept: what was locked before is all the other jobs need. */
const known: Record<string, any[]> | null = opts.locks ?? null;

const eachVisit = (onVisit: (v: { before: Row; after: Row; pre: any; post: any; visit?: Visit }) => void): void => {
  for (const fights of climbs.values()) {
    let last: any[] = [];
    for (let i = 0; i + 1 < fights.length; i++) {
      const [before, after] = [fights[i], fights[i + 1]];
      if (after.p.lab_floor !== before.p.lab_floor + 1 || before.p.outcome !== 'won') continue;
      if (known) {
        const end = replay.replayLabFight(before.p.lab_fight_recording);
        const post = replay.restoreRunFromInitial(replay.deserializeLabRecording(after.p.lab_fight_recording).initial);
        if (end.parity && post) onVisit({ before, after, post, pre: engine.advanceAfterLabFloorWin({ ...end.run, lockedShopOffers: (known[after.id] ?? []).map(o => ({ ...o, locked: true })) }, end.fight) });
        continue;
      }
      const got = rebuild(before, after, last);
      if (!got) { last = []; continue; }
      const visit = 'visit' in got ? got.visit : undefined;
      last = visit?.end ?? [];
      onVisit({ before, after, pre: got.pre, post: got.post, visit });
    }
  }
};

// ─── Jobs ────────────────────────────────────────────────────────────────────

const jobs: Record<string, () => unknown> = {
  /** Does a recording replay to the same end? And how was every Set of it found? */
  fights: () => rows.map((r, at) => {
    const real = replay.replayLabFight(r.p.lab_fight_recording);
    if (!real.parity) return null;
    const start = replay.replayLabFight({ ...replay.deserializeLabRecording(r.p.lab_fight_recording), actions: [] });
    const sims = Array.from({ length: opts.times ?? 60 }, (_, k) => facts(playFight(start.run, start.fight, seeded(at * 104_729 + k * 7919 + 17), personOf(r.p.player_code)).fight));
    return { id: r.id, player: r.p.player_code, climb: r.p.lab_run_id, hero: r.p.fighter, floor: r.p.lab_floor, difficulty: r.p.lab_difficulty ?? 'standard', traits: start.fight.activeAttributes.length, real: facts(real.fight), sims };
  }).filter(Boolean),

  /**
   * Every look at a board, straight from the replays: how long until the next Set or slip, next to what the simulated
   * player usually needs on that very board. `open` is a look the end of the fight cut short: it took at least this long.
   */
  looks: () => rows.flatMap(r => {
    const rec = replay.deserializeLabRecording(r.p.lab_fight_recording);
    const real = replay.replayLabFight(rec);
    // Sloth is paid for waiting, so his times say nothing about looking.
    if (!real.parity || r.p.fighter === 'Sleepy Sloth') return [];
    const at = (n: number) => replay.replayLabFight({ ...rec, actions: rec.actions.slice(0, n) });
    const out: any[] = [];
    let start = at(0), hinted = false;
    const close = (end: any, how: 'set' | 'slip' | 'open') => {
      const seconds = (end.fight.elapsedMs - start.fight.elapsedMs) / 1000;
      const sets = engine.findValidLabSets(start.fight.board, start.fight.activeAttributes, { limit: 400 }).length;
      if (sets > 0 && !(how === 'open' && seconds < 0.5)) {
        const t = start.fight.activeAttributes.length;
        out.push({ player: r.p.player_code, fight: r.id, how, hinted, sets, x: Math.log(Math.max(0.5, seconds)) - model.usualFindLn(start.run, start.fight, sets), slip: t >= 4 ? model.REAL_PLAYER.mistakeChance.from4Traits : model.REAL_PLAYER.mistakeChance.upTo3Traits });
      }
    };
    rec.actions.forEach((a: any, i: number) => {
      if (a.type === 'HINT') hinted = true;
      if (a.type !== 'MATCH' && a.type !== 'MISTAKE') return;
      // The state just before the tap ends the look, the one after it begins the next.
      close(at(i), a.type === 'MATCH' ? 'set' : 'slip');
      start = at(i + 1);
      hinted = false;
    });
    if (start.fight.status === 'playing' && real.fight.status !== 'won') close(real, 'open');
    return out;
  }),

  visits: () => {
    const out: (Visit | null)[] = [];
    eachVisit(({ visit }) => out.push(visit ?? null));
    return out;
  },

  /** In every real Shop, with the same coins: what does the simulated shopper leave with, and how strong is that on the next floor? */
  shops: () => {
    const out: unknown[] = [];
    /** What every card has been measured to be worth, for the shopper who buys for the build. */
    const { configForStyle, playStyle } = from('balance/styles');
    const worth = opts.lab ? from('balance/shopExperiment').worthTable(JSON.parse(readFileSync(opts.lab, 'utf8')).items) : undefined;
    const strength = (run: any, who: Person) => {
      const f = Array.from({ length: opts.times ?? 30 }, (_, k) => facts(playFight(run, null, seeded(k * 7919 + 13), who).fight));
      return { lnPower: mean(f.map(x => Math.log(x.power))), won: mean(f.map(x => +x.won)) };
    };
    const summary = (r: any, start: any) => ({
      coins: r.coins, weapons: r.weapons.length, items: r.relics.length, evolved: r.evolvedWeapons.length, fused: fusedCount(r),
      buys: r.stats.shopBuys - start.stats.shopBuys, rolls: r.stats.shopRerolls - start.stats.shopRerolls,
    });
    eachVisit(({ before, after, pre, post }) => {
      if ((after.p.lab_difficulty ?? 'standard') !== 'standard') return;
      const sims: Record<string, unknown[]> = {};
      const who = personOf(after.p.player_code);
      for (const [name, cfg] of Object.entries(opts.shoppers as Record<string, any>)) {
        sims[name] = Array.from({ length: opts.tries ?? 9 }, (_, k) => {
          const run = bot.shopLike(pre, { habits: who.habits, ...(cfg.style ? configForStyle(playStyle(cfg.style), k, worth) : cfg) }, seeded(out.length * 1009 + k * 9176 + 5), k);
          return { ...summary(run, pre), ...strength(run, who) };
        });
      }
      out.push({ player: after.p.player_code, climb: after.p.lab_run_id, hero: before.p.fighter, floor: before.p.lab_floor, coinsIn: pre.coins, real: { ...summary(post, pre), ...strength(post, who) }, sims });
    });
    return out;
  },

  /** Every evolution they could have picked, and how strong the next fight would have been with it. */
  evolutions: () => {
    const out: unknown[] = [];
    const { LAB_WEAPON_MAP: weapons } = from('catalog');
    const { strengthGains } = from('balance/strengthNow');
    eachVisit(({ before, after, pre, post }) => {
      const took: string[] = post.evolvedWeapons.filter((w: string) => !pre.evolvedWeapons.includes(w));
      if (took.length !== 1) return;
      const options = [...new Set<string>(post.weapons)].filter(w => w === took[0] || !post.evolvedWeapons.includes(w)).flatMap(w => ['A', 'B'].map(b => {
        const branches = { ...post.evolvedBranches };
        delete branches[took[0]];
        const run = { ...post, evolvedWeapons: [...pre.evolvedWeapons, w], evolvedBranches: { ...branches, [w]: b } };
        const f = Array.from({ length: opts.times ?? 60 }, (_, k) => facts(playFight(run, null, seeded(k * 7919 + 13)).fight));
        const weapon = weapons.get(w);
        return {
          w, b, stronger: strengthGains(post, [run])[0], chosen: w === took[0] && b === (post.evolvedBranches[w] ?? 'A'), lnPower: mean(f.map(x => Math.log(x.power))),
          copies: post.weapons.filter((x: string) => x === w).length, rarity: weapon?.rarity ?? 1,
          fused: (post.weaponSlots ?? []).some((s: any) => s.unionPartnerId && (s.id === w || s.unionPartnerId === w)),
          signature: weapon?.signatureOf === post.fighter, age: post.weapons.indexOf(w), harm: weapon?.kind ?? weapon?.trigger ?? '',
        };
      }));
      out.push({ player: after.p.player_code, climb: after.p.lab_run_id, hero: before.p.fighter, floor: before.p.lab_floor, options });
    });
    return out;
  },

  /** What real and simulated players carry into every floor of a climb, and how strong it is. */
  builds: () => {
    const { configForStyle, playStyle } = from('balance/styles');
    const { strengthNow } = from('balance/strengthNow');
    const sum = (o: Record<string, number>) => Object.values(o).reduce((a, b) => a + b, 0);
    const carried = (run: any, who: object) => ({
      ...who, floor: run.currentFloor ?? run.floor, coins: run.coins, weapons: run.weapons.length, kinds: new Set(run.weapons).size, items: run.relics.length,
      evolved: run.evolvedWeapons.length, tokens: run.freeEvoTokens ?? 0, fused: fusedCount(run), buys: run.stats.shopBuys, rolls: run.stats.shopRerolls,
      earned: run.attrs.totalCoinsEarned, spots: sum(run.slotPower ?? {}), deck: (run.deck ?? []).length, hearts: run.maxHearts, traits: (run.activeAttributes ?? []).length,
      list: opts.list ? [...run.weapons, ...run.relics] : undefined,
      strength: mean([1_000_003, 2_000_006, 3_000_009, 4_000_012].map(luck => strengthNow(run, luck))),
    });
    const out: unknown[] = [];
    const seen = new Set<string>();
    for (const r of rows) {
      const key = `${r.p.player_code}|${r.p.lab_run_id}|${r.p.lab_floor}`;
      if ((r.p.lab_difficulty ?? 'standard') !== 'standard' || seen.has(key)) continue;
      seen.add(key);
      const run = replay.restoreRunFromInitial(replay.deserializeLabRecording(r.p.lab_fight_recording).initial);
      if (run) out.push({ ...carried(run, { real: true, hero: r.p.fighter, climb: `${r.p.player_code}|${r.p.lab_run_id}` }), floor: r.p.lab_floor });
    }
    const heroes = [...climbs.values()].map(c => c[0]).filter(r => (r.p.lab_difficulty ?? 'standard') === 'standard').map(r => r.p.fighter);
    heroes.forEach((hero, h) => {
      for (let k = 0; k < (opts.times ?? 12); k++) {
        let floor = 0;
        bot.simulateSummitPeakRun(hero, 9000 + h * 101 + k * 7919, {
          difficulty: 'standard', ...configForStyle(playStyle('typical'), k),
          onFloorStart: (run: any) => { floor += 1; out.push({ ...carried(run, { real: false, hero, climb: `${version}|${h}|${k}` }), floor }); },
        });
      }
    });
    return out;
  },

  /** Whole climbs, alone on Standard, by the same heroes in the same numbers. */
  climbs: () => {
    const { configForStyle, playStyle } = from('balance/styles');
    const starts = [...climbs.values()].map(c => c[0]).filter(r => (r.p.lab_difficulty ?? 'standard') === 'standard');
    const out: unknown[] = [];
    starts.forEach((start, h) => {
      const hero = start.p.fighter, who = personOf(start.p.player_code);
      for (let k = 0; k < (opts.times ?? 20); k++) {
        const r = bot.simulateSummitPeakRun(hero, 9000 + h * 101 + k * 7919, {
          difficulty: 'standard', ...configForStyle(playStyle(opts.style ?? 'typical'), k), paceMult: who.pace, uneven: who.uneven, slipMult: who.slips, habits: who.habits,
        });
        const seen = new Set<number>();
        for (const f of r.floors) {
          out.push({ hero, player: start.p.player_code, floor: f.floor, first: !seen.has(f.floor), won: f.won, power: f.power, sets: f.matches, damage: f.damageDealt, seconds: f.durationMs / 1000 });
          seen.add(f.floor);
        }
      }
    });
    return out;
  },
};

writeFileSync(outFile, JSON.stringify(jobs[job]()));
