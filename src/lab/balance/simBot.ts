/**
 * Summit Peak Headless Simulation Bot (`src/lab/balance/simBot.ts`).
 *
 * Pure TypeScript (zero RN / fs dependencies) so CLI balance analyzers,
 * Jest tests, and PBT suites share the exact same deterministic bot engine.
 */
import type { Card, CharacterName } from '@/types';
import { allSets } from '@/utils/setMath';
import {
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from '../catalog';
import {
  advanceAfterLabFloorWin,
  buyLabShopOffer,
  claimLabTreasureChoice,
  skipLabTreasureChest,
  classifyLabMatch,
  centerSlotForBoard,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  evolveLabWeapon,
  healLabRun,
  isLabCardMarked,
  LAB_EVOLVE_SHOP_COST,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_HEAL_COST,
  LAB_MAX_WEAPONS,
  nextLabRand,
  relicCount,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  startLabFloor,
  toggleLabShopLock,
} from '../engine';
import { HERO, heroSetWorth } from '../heroRules';
import type { LabAttrId, LabDifficultyId, LabFightState, LabRunState } from '../types';

export interface SimBotConfig {
  maxFloor?: number;
  /** Pacing multiplier (1.0 = average player, 0.72 = fast tempo player, 1.35 = patient sniper). */
  paceMult?: number;
  /** Optional weapon injected on Floor 1 (for isolated weapon counterfactual evaluation). */
  injectWeaponId?: string;
  injectWeaponEvolved?: boolean;
  /** Optional relic injected on Floor 1 (for isolated relic counterfactual evaluation). */
  injectRelicId?: string;
  /** Optional extra relics for red-team combo testing. */
  extraRelicIds?: readonly string[];
  /** Disable shop drafting (used for pure starter / weapon solo benchmarks). */
  disableShopBuys?: boolean;
  difficulty?: LabDifficultyId;
  /** Signature items the shops and chests may offer. */
  unlockedItems?: readonly string[];
}

export interface SimFloorMetric {
  floor: number;
  won: boolean;
  matches: number;
  damageDealt: number;
  foeMaxHp: number;
  durationMs: number;
  timeLeftShare: number;
  heartsLeft: number;
  biggestChainDamage: number;
  longestChainSteps: number;
  crits: number;
  superCrits: number;
  heals: number;
  overheals: number;
  sourceTriggers: Record<string, number>;
  sourceDamage: Record<string, number>;
}

export interface SimRunResult {
  fighter: CharacterName;
  seed: number;
  clearedMainClimb: boolean;
  floorsCleared: number;
  maxFloorReached: number;
  totalDamage: number;
  totalMatches: number;
  totalDurationMs: number;
  avgDpm: number;
  biggestChainDamage: number;
  longestChainSteps: number;
  totalCrits: number;
  totalHeals: number;
  finalHearts: number;
  finalMaxHearts: number;
  finalWeapons: string[];
  finalRelics: string[];
  sourceTriggers: Record<string, number>;
  sourceDamage: Record<string, number>;
  floors: SimFloorMetric[];
  stats: LabRunState['stats'];
  coinsEarned: number;
}

const buildAttrAffinity = (run: LabRunState): Set<LabAttrId> => {
  const attrs = new Set<LabAttrId>();
  const fp = LAB_FIGHTER_PASSIVES.find(p => p.fighter === run.fighter);
  fp?.synergies.forEach(s => attrs.add(s));
  for (const wid of run.weapons) {
    LAB_WEAPON_MAP.get(wid)?.produces.forEach(a => attrs.add(a));
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    r?.from.forEach(a => attrs.add(a));
    r?.to.forEach(a => attrs.add(a));
  }
  return attrs;
};

/** Optimize Understudy belt positioning so it ALWAYS sits directly to the right of its strongest weapon! */
const optimizeUnderstudyBelt = (run: LabRunState): LabRunState => {
  const uIdx = run.weapons.indexOf('understudy');
  if (uIdx < 0 || run.weapons.length < 2) return run;
  const rank = (wid: string): number => {
    if (wid === 'understudy') return -1;
    const w = LAB_WEAPON_MAP.get(wid);
    return (w?.rarity ?? 1) * 10 + (run.evolvedWeapons.includes(wid) ? 15 : 0);
  };
  let cur = run;
  // Move strongest non-understudy weapon to slot 0, then put understudy in slot 1!
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < cur.weapons.length; i++) {
    const sc = rank(cur.weapons[i]);
    if (sc > bestScore) { bestScore = sc; bestIdx = i; }
  }
  if (bestIdx > 0) cur = reorderLabWeapon(cur, bestIdx, 0);
  const newUIdx = cur.weapons.indexOf('understudy');
  if (newUIdx !== 1) cur = reorderLabWeapon(cur, newUIdx, 1);
  return cur;
};

/** Pick the highest-value valid Set on the board given the player's current build synergies! */
export const pickSmartLabSet = (
  run: LabRunState,
  fight: LabFightState,
  sets: readonly Card[][]
): Card[] => {
  if (sets.length <= 1) return sets[0] ?? [];
  const aff = buildAttrAffinity(run);
  const wantBolts = aff.has('bolts') || run.fighter === 'Chill Capybara';
  const wantRainbow = aff.has('rainbow') || run.fighter === 'Plump Pig' || run.fighter === 'Emperor Penguin';
  const wantUnique = aff.has('prism') || run.weapons.includes('prism-compass');
  const wantMarks = aff.has('marks') || run.weapons.includes('crossbow-sight') || run.weapons.includes('magnet');
  const wantCritShape = run.weapons.includes('keen-dagger');
  const wantReuse = run.weapons.includes('mirror-shard');
  const wantClones = aff.has('clones') || run.weapons.includes('clone-mirror');
  const hasPolar = run.weapons.includes('polar-opposites');
  const hasBowling = run.weapons.includes('bowling-ball');
  const hasGoose = run.weapons.includes('golden-goose');
  const ownedRelics = new Set(run.relics);

  let best = sets[0];
  let bestScore = -1e9;
  const lastSet = new Set(fight.lastMatchedSlots);

  for (const trio of sets) {
    const slots = trio.map(c => fight.board.findIndex(bc => bc.id === c.id));
    if (slots.some(s => s < 0)) continue;
    const liveCards = slots.map(s => fight.board[s]);
    let score = 0;

    for (let k = 0; k < 3; k++) {
      const s = slots[k];
      const c = liveCards[k];
      score += (fight.slotPower[s] ?? 0) * 1.4;
      score += (c.bonusPoints ?? 0) * 0.9;
      score += (c.bonusMoney ?? 0) * 0.6;
      if (fight.hiddenChestSlot === s) score += 34;
      if (c.holo) score += 16;
      if (isLabCardMarked(c)) score += wantMarks ? 28 : 10;
      if (wantReuse && lastSet.has(s)) score += 12;
      if (fight.connections.some(cn => cn.positionA === s || cn.positionB === s)) score += 11;
      if (hasGoose && fight.goldenEggSlot === s) score -= 45;
    }

    const t = classifyLabMatch(liveCards, fight.activeAttributes, fight.simplifiedTrait);
    // The hero's own habit: a player goes for the Set their hero is good at.
    const worth = heroSetWorth(run.fighter, {
      isEcho: false, nth: fight.matches + 1, waitedMs: fight.elapsedMs - fight.lastMatchAtMs, rainbow: t.isRainbow, bolts: t.allBolts,
      bonusCard: liveCards.some(c => c.holo || (c.bonusPoints ?? 0) > 0), middle: slots.includes(centerSlotForBoard(fight.board.length)),
    });
    score += (worth.mult - 1) * 70;

    // Core & Trait-Hunt Pattern Growth Scoring
    if (t.allOrange && (ownedRelics.has('amber-hearth') || ownedRelics.has('solar-wash') || run.weapons.includes('flint-spark'))) score += 24;
    if (t.allBlue && (ownedRelics.has('cobalt-prism') || ownedRelics.has('cobalt-tide'))) score += 24;
    if (t.allPurple && (ownedRelics.has('amethyst-ledger') || ownedRelics.has('amethyst-mist'))) score += 24;
    if (t.allCircles && (ownedRelics.has('orbit-mortar') || ownedRelics.has('circle-lathe') || run.weapons.includes('blast-powder'))) score += 24;
    if (t.allTriangles && (ownedRelics.has('apex-pyramid') || ownedRelics.has('pyramid-chisel'))) score += 24;
    if (t.allBolts) score += (wantBolts || ownedRelics.has('storm-capacitor') || ownedRelics.has('storm-rod')) ? 36 : 4;
    if (t.allSameShape && wantCritShape) score += 18;
    if (t.all1s && ownedRelics.has('lone-star-seal')) score += 26;
    if (t.all2s && ownedRelics.has('twin-mint-die')) score += 26;
    if (t.all3s && ownedRelics.has('trinity-anvil')) score += 26;
    if (t.allSameNumber && ownedRelics.has('steady-metronome')) score += 24;
    if (t.isAllDiffNumbers && ownedRelics.has('ascending-ladder')) score += 28;
    if (t.allSolid && ownedRelics.has('obsidian-seal')) score += 36;
    if (t.allStriped && ownedRelics.has('stripe-loom')) score += 36;
    if (t.allOutline && ownedRelics.has('chalk-etcher')) score += 36;
    if (t.isAllDiffShading && ownedRelics.has('ink-spectrum')) score += 44;
    if (t.isAllDiffShapes && ownedRelics.has('geo-compass')) score += 28;
    if (t.isRainbow) score += (wantRainbow || ownedRelics.has('rainbow-chronicle')) ? 32 : 8;
    if (t.isAllUnique) score += (wantUnique || ownedRelics.has('prism-obelisk')) ? 48 : 12;
    if (t.isAllOrangeCircles && ownedRelics.has('solar-orb-emblem')) score += 48;
    if (t.isAllBlueBolts && ownedRelics.has('azure-storm-crest')) score += 48;
    if (t.isAllPurpleTriangles && ownedRelics.has('violet-apex-seal')) score += 48;
    if (t.isAllSameEverything) {
      score += (wantClones || ownedRelics.has('doppel-sigil') || ownedRelics.has('hall-of-mirrors') || ownedRelics.has('singularity-crown')) ? 65 : 14;
    }

    // Spatial / Contrast Weapon Scoring
    if (hasBowling) {
      const r0 = Math.floor(slots[0] / LAB_GRID_COLS);
      const r1 = Math.floor(slots[1] / LAB_GRID_COLS);
      const r2 = Math.floor(slots[2] / LAB_GRID_COLS);
      const c0 = slots[0] % LAB_GRID_COLS;
      const c1 = slots[1] % LAB_GRID_COLS;
      const c2 = slots[2] % LAB_GRID_COLS;
      if ((r0 === r1 && r1 === r2) || (c0 === c1 && c1 === c2)) score += 26;
    }
    if (hasPolar) {
      const prevC = fight.prevMatchColors ?? [];
      const prevS = fight.prevMatchShapes ?? [];
      const nonWilds = liveCards.filter(c => !c.isWild);
      if (
        (t.colorActive && prevC.length > 0 && nonWilds.every(c => !prevC.includes(c.color))) ||
        (t.shapeActive && prevS.length > 0 && nonWilds.every(c => !prevS.includes(c.shape)))
      ) {
        score += 24;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = trio;
    }
  }
  if (run.fighter !== 'Monkey') return best;
  // The monkey taps the card with the most on it last.
  const carries = (c: Card) => { const s = fight.board.findIndex(bc => bc.id === c.id); return (fight.slotPower[s] ?? 0) + (fight.board[s]?.bonusPoints ?? 0) + (fight.board[s]?.bonusMoney ?? 0); };
  return [...best].sort((a, b) => carries(a) - carries(b));
};

/** Estimate realistic human find time (ms) for the current board & fighter pacing style. */
const estimateFindTimeMs = (
  run: LabRunState,
  fight: LabFightState,
  paceMult: number,
  randVal: number
): number => {
  const traits = fight.activeAttributes.length;
  const baseMs = traits <= 2 ? 2300 : traits === 3 ? 4100 : 6400;
  const sizeAdj = 1 + (fight.board.length - 12) * 0.03;
  // Fighters that explicitly reward patience/rhythm pace into their sweet spots naturally
  let fighterPace = 1.0;
  if (run.fighter === 'Sly Fox' || run.weapons.includes('war-drum')) fighterPace = 0.82;
  const jitter = 0.8 + randVal * 0.4;
  const foundMs = Math.max(1200, Math.round(baseMs * sizeAdj * fighterPace * paceMult * jitter));
  // The sloth sees the Set and waits for the ring to fill.
  return run.fighter === 'Sleepy Sloth' ? Math.max(HERO.slothWaitMs + 200, foundMs) : foundMs;
};

/** The chest comes before the Shop: take the item that fits the build best. */
const openChestSmartly = (run: LabRunState, coinsOnly: boolean): LabRunState => {
  if (!run.pendingTreasure) return run;
  if (coinsOnly) return skipLabTreasureChest(run);
  const aff = buildAttrAffinity(run);
  let bestIdx = 0;
  let bestScore = -1e9;
  run.pendingTreasure.choices.forEach((ch, idx) => {
    let sc = ch.rarity * 14 + (ch.synergyCallout ? 24 : 0);
    if (ch.kind === 'weapon') {
      if (run.weapons.length >= LAB_MAX_WEAPONS || run.weapons.includes(ch.itemId)) sc = -999;
      else if (LAB_WEAPON_MAP.get(ch.itemId)?.produces.some(a => aff.has(a))) sc += 16;
    } else {
      const r = LAB_RELIC_MAP.get(ch.itemId);
      if (r?.from.some(a => aff.has(a))) sc += 18;
      if (r?.tradeoffLabel?.includes('Max ♥') && run.maxHearts <= 5) sc -= 25;
    }
    if (sc > bestScore) { bestScore = sc; bestIdx = idx; }
  });
  const { run: next, claimed } = claimLabTreasureChoice(run, bestIdx);
  return claimed ? next : skipLabTreasureChest(run);
};

/** Smart Shop drafter: prioritizes synergy matches, fills weapons, evolves key gear, heals when needed! */
const runSmartShopPhase = (run: LabRunState, disableShopBuys: boolean): LabRunState => {
  let cur = run;
  if (!cur.shop || disableShopBuys) return cur;

  // 1. Spend any free Evolution token first on our highest-rarity unevolved weapon!
  while (cur.freeEvoTokens > 0) {
    const unevolved = cur.weapons
      .filter(id => !cur.evolvedWeapons.includes(id))
      .sort((a, b) => (LAB_WEAPON_MAP.get(b)?.rarity ?? 1) - (LAB_WEAPON_MAP.get(a)?.rarity ?? 1));
    if (unevolved.length === 0) break;
    cur = evolveLabWeapon(cur, unevolved[0]);
  }

  // 2. Heal if down >= 2 Hearts
  if (cur.shop && cur.hearts <= cur.maxHearts - 2 && cur.coins >= LAB_HEAL_COST && !cur.shop.healed) {
    cur = healLabRun(cur);
  }

  // 3. Score & buy offers (3–4 early buys + smart tactical rerolls!)
  let rerollBudget = 2;
  for (let pass = 0; pass < 4; pass++) {
    if (!cur.shop) break;
    const aff = buildAttrAffinity(cur);
    let boughtAny = false;

    const scored = cur.shop.offers
      .map((offer, idx) => {
        if (offer.sold) return { idx, score: -999, offer };
        let score = offer.rarity * 12;
        if (offer.synergyCallout) score += 26;
        if (offer.kind === 'weapon') {
          if (cur.weapons.length >= LAB_MAX_WEAPONS || cur.weapons.includes(offer.itemId)) {
            return { idx, score: -999, offer };
          }
          const w = LAB_WEAPON_MAP.get(offer.itemId);
          if (cur.weapons.length < 4) score += 18;
          if (w?.produces.some(a => aff.has(a))) score += 16;
          // Respect fragile Max Heart pool
          if (w?.id === 'glass-lance' && cur.maxHearts <= 5) score -= 22;
        } else {
          const r = LAB_RELIC_MAP.get(offer.itemId);
          if (r?.from.some(a => aff.has(a))) score += 18;
          if (r?.to.some(a => aff.has(a))) score += 12;
          if (r?.tradeoffLabel?.includes('Max ♥') && cur.maxHearts <= 5) score -= 25;
        }
        return { idx, score, offer };
      })
      .sort((a, b) => b.score - a.score);

    for (const item of scored) {
      if (!cur.shop || item.score < 12) continue;
      const liveOffer = cur.shop.offers[item.idx];
      if (!liveOffer || liveOffer.sold) continue;
      if (cur.coins >= liveOffer.price) {
        const before = cur.stats.shopBuys;
        cur = buyLabShopOffer(cur, item.idx);
        if (cur.stats.shopBuys > before) boughtAny = true;
      } else if (item.score >= 42 && !liveOffer.locked && liveOffer.rarity >= 3) {
        cur = toggleLabShopLock(cur, item.idx);
      }
    }

    if (!cur.shop) break;
    const hasFreeReroll = cur.shop.freeRerollsLeft > 0;
    if (hasFreeReroll || (rerollBudget > 0 && cur.coins >= cur.shop.rerollCost + 16 && (!boughtAny || cur.shop.offers.every(o => o.sold)))) {
      if (!hasFreeReroll) rerollBudget -= 1;
      cur = rerollLabShop(cur);
    } else {
      break;
    }
  }

  // 4. Paid Evolution if rich and weapons remain unevolved
  if (cur.coins >= LAB_EVOLVE_SHOP_COST + 12) {
    const unevolved = cur.weapons.filter(id => !cur.evolvedWeapons.includes(id));
    if (unevolved.length > 0) {
      cur = evolveLabWeapon(cur, unevolved[0]);
    }
  }

  return optimizeUnderstudyBelt(cur);
};

/** Simulate a complete Summit Peak run from Floor 1 up to `config.maxFloor` (default 6)! */
export const simulateSummitPeakRun = (
  fighter: CharacterName,
  seed: number,
  config: SimBotConfig = {}
): SimRunResult => {
  const maxFloor = Math.max(1, config.maxFloor ?? LAB_FINAL_FLOOR);
  const paceMult = config.paceMult ?? 1.0;

  let run = createLabRunForFighter(fighter, seed, { difficulty: config.difficulty, unlockedItems: config.unlockedItems });

  // Inject test weapon / relics cleanly for counterfactual evaluation
  if (config.injectWeaponId && !run.weapons.includes(config.injectWeaponId)) {
    const nextWeapons = run.weapons.length >= LAB_MAX_WEAPONS
      ? [...run.weapons.slice(0, LAB_MAX_WEAPONS - 1), config.injectWeaponId]
      : [...run.weapons, config.injectWeaponId];
    run = { ...run, weapons: nextWeapons };
    if (config.injectWeaponId === 'glass-lance') {
      const mh = Math.max(3, run.maxHearts - 1);
      run = { ...run, maxHearts: mh, hearts: Math.min(run.hearts, mh) };
    }
  }
  if (config.injectWeaponEvolved && config.injectWeaponId && !run.evolvedWeapons.includes(config.injectWeaponId)) {
    run = { ...run, evolvedWeapons: [...run.evolvedWeapons, config.injectWeaponId] };
  }
  run = optimizeUnderstudyBelt(run);

  const allInjectedRelics = [
    ...(config.injectRelicId ? [config.injectRelicId] : []),
    ...(config.extraRelicIds ?? []),
  ];
  for (const rid of allInjectedRelics) {
    const def = LAB_RELIC_MAP.get(rid);
    if (!def) continue;
    if (def.maxStacks !== undefined && relicCount(run, rid) >= def.maxStacks) continue;
    let mh = run.maxHearts;
    let h = run.hearts;
    if (rid === 'glass-furnace' || rid === 'jackpot-crown' || rid === 'executioners-crown') {
      mh = Math.max(3, mh - 2);
      h = Math.min(h, mh);
    } else if (rid === 'loaded-dice' || rid === 'devils-bargain') {
      mh = Math.max(3, mh - 1);
      h = Math.min(h, mh);
    } else if (rid === 'titans-heart') {
      mh += 2;
      h += 2;
    } else if (rid === 'immortal-bloom') {
      mh += 1;
      h += 1;
    }
    run = { ...run, maxHearts: mh, hearts: h, relics: [...run.relics, rid] };
  }

  const botRng = { rngState: (seed ^ 0x5f3759df) | 0 };
  const floors: SimFloorMetric[] = [];
  const aggTriggers: Record<string, number> = {};
  const aggDamage: Record<string, number> = {};
  let totalDurationMs = 0;
  let clearedMainClimb = false;

  for (let floorIdx = 1; floorIdx <= maxFloor; floorIdx++) {
    const started = startLabFloor(run);
    run = started.run;
    let fight: LabFightState = started.fight;

    let guard = 0;
    while (fight.status === 'playing' && fight.timeLeftMs > 0 && guard < 180) {
      guard += 1;
      const sets = allSets(fight.board, fight.activeAttributes);
      if (sets.length === 0) break;

      const findMs = estimateFindTimeMs(run, fight, paceMult, nextLabRand(botRng));
      const nextElapsed = fight.elapsedMs + findMs;
      const nextTimeLeft = fight.timeLeftMs - findMs;
      if (nextTimeLeft <= 0) {
        fight = { ...fight, elapsedMs: fight.timerTotalMs, timeLeftMs: 0, status: 'lost' };
        break;
      }
      fight = { ...fight, elapsedMs: nextElapsed, timeLeftMs: nextTimeLeft };

      const chosen = pickSmartLabSet(run, fight, sets);
      const res = resolveLabMatch(run, fight, chosen);
      if (!res.valid) break;
      run = res.run;
      fight = res.fight;
    }

    const won = fight.status === 'won';
    const durMs = Math.max(1000, fight.elapsedMs);
    totalDurationMs += durMs;

    for (const [k, v] of Object.entries(fight.sourceTriggers)) {
      aggTriggers[k] = (aggTriggers[k] ?? 0) + v;
    }
    for (const [k, v] of Object.entries(fight.sourceDamage)) {
      aggDamage[k] = (aggDamage[k] ?? 0) + v;
    }

    floors.push({
      floor: fight.floor,
      won,
      matches: fight.matches,
      damageDealt: fight.damageDealt,
      foeMaxHp: fight.foeMaxHp,
      durationMs: durMs,
      timeLeftShare: fight.timerTotalMs > 0 ? Math.max(0, fight.timeLeftMs / fight.timerTotalMs) : 0,
      heartsLeft: run.hearts,
      biggestChainDamage: fight.biggestChainDamage,
      longestChainSteps: fight.longestChainSteps,
      crits: fight.critsThisFight,
      superCrits: fight.superCritsThisFight,
      heals: fight.healsThisFight,
      overheals: fight.overhealsThisFight,
      sourceTriggers: { ...fight.sourceTriggers },
      sourceDamage: { ...fight.sourceDamage },
    });

    if (!won) {
      run = { ...run, phase: 'defeat' };
      break;
    }

    if (fight.floor === LAB_FINAL_FLOOR) {
      clearedMainClimb = true;
    }

    run = advanceAfterLabFloorWin(run, fight);
    if (run.phase === 'victory' && floorIdx < maxFloor) {
      run = continueLabEndless(run);
    }
    if (run.phase === 'shop' && floorIdx < maxFloor) {
      run = openChestSmartly(run, Boolean(config.disableShopBuys));
      run = runSmartShopPhase(run, Boolean(config.disableShopBuys));
    }
  }

  const live = computeLabLiveStats(run, null);
  void live;

  return {
    fighter,
    seed,
    clearedMainClimb,
    floorsCleared: run.stats.floorsCleared,
    maxFloorReached: floors[floors.length - 1]?.floor ?? 1,
    totalDamage: run.stats.totalDamage,
    totalMatches: run.stats.totalMatches,
    totalDurationMs,
    avgDpm: totalDurationMs > 0 ? Math.round((run.stats.totalDamage / totalDurationMs) * 60_000) : 0,
    biggestChainDamage: run.stats.biggestChainDamage,
    longestChainSteps: run.stats.longestChainSteps,
    totalCrits: run.stats.totalCrits ?? 0,
    totalHeals: run.stats.totalHeals ?? 0,
    finalHearts: run.hearts,
    finalMaxHearts: run.maxHearts,
    finalWeapons: [...run.weapons],
    finalRelics: [...run.relics],
    sourceTriggers: aggTriggers,
    sourceDamage: aggDamage,
    floors,
    stats: run.stats,
    coinsEarned: run.attrs.totalCoinsEarned,
  };
};
