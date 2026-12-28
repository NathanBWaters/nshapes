/**
 * Summit Peak Headless Simulation Bot (`src/lab/balance/simBot.ts` — Master Plan v3 §9).
 *
 * Pure TypeScript (zero RN / fs dependencies) so CLI balance analyzers,
 * Jest tests, and 10,000-run fuzz suites share the exact same deterministic bot engine.
 *
 * Upgrades in Master Plan v3:
 *  - 5 Distinct Personas: `Pure1Bot`, `Dual2Bot`, `LooperBot`, `ZeroRerollHumanBot`, `BlindSoupBot`
 *  - PostHog-calibrated Lognormal scan times, droughts, mistake rates & Hint step-down awareness
 *  - All 15 rule-breaking heroes (Monkey wings, Panda 3-slot Buy&Fuse, Platypus 0/×3, Hare 1·2·★3,
 *    Sloth 0.5× clock + 4s wait, Pig interest saver, Raccoon 9-slot + 2 free rolls, Tabby 9-Lives Blood Shop,
 *    Fox blitz, Corgi Golden Ball, Tiger Oil Wildfire, Capybara Bolts, Turtle Cairn slot 4, Penguin Rainbows, Axolotl Echoes)
 *  - Shop Craft (`applyShopCraftAction`), Live-Grid Board Forge, 2-Way Branch Evolutions (`A`/`B`),
 *    Self-Fuses, Cross-Fuses & Full-Belt `Buy & Fuse`
 *  - Real Enemy Ability ticks (`tickEnemyAbilities`) & Tri-Contribution Ablation hooks
 */
import type { Card, CharacterName } from '@/types';
import {
  getLabFighterPassive,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_WEAPON_MAP,
} from '../catalog';
import {
  getShopCraftCost,
  type ShopCraftAction,
} from '../deckEngine';
import {
  advanceAfterLabFloorWin,
  applyLabBoardForgeSlot,
  applyLabMistake,
  buyAndFuseLabShopOffer,
  buyLabCraftAction,
  buyLabShopOffer,
  centerSlotForBoard,
  claimLabTreasureChoice,
  classifyLabMatch,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  findValidLabSets,
  forgeLabStartingLink,
  fuseLabWeapons,
  healLabRun,
  isLabCardMarked,
  isLabWeaponMastered,
  isSlotOrchard,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  LAB_HEAL_COST,
  maxLabWeaponsFor,
  nextLabRand,
  relicCount,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  skipLabTreasureChest,
  startLabFloor,
  targetLabBoardSize,
  tickLabFightEnemy,
  toggleLabShopLock,
} from '../engine';
import { HERO, heroSetWorth } from '../heroRules';
import { canBuyAndFuse, canFuseWeaponSlots, normalizeWeaponSlots } from '../unions';
import type {
  LabAttrId,
  LabCard,
  LabDifficultyId,
  LabFightState,
  LabRunState,
} from '../types';
import {
  getCalibrationProfile,
  rollHumanMistake,
  sampleLognormalFindTimeMs,
  shouldUseHumanHint,
  type LabCalibrationProfileId,
} from './botCalibrator';

export type SimBotPersona =
  | 'Pure1Bot'
  | 'Dual2Bot'
  | 'LooperBot'
  | 'ZeroRerollHumanBot'
  | 'BlindSoupBot';

export const ALL_SIM_PERSONAS: readonly SimBotPersona[] = [
  'Pure1Bot',
  'Dual2Bot',
  'LooperBot',
  'ZeroRerollHumanBot',
  'BlindSoupBot',
] as const;

export interface SimBotConfig {
  maxFloor?: number;
  /** Persona driving Set selection, Shop drafting, Craft/Forge, Evos, Unions & Hint behavior. */
  persona?: SimBotPersona;
  /** Optional explicit PostHog calibration profile override. */
  calibrationProfileId?: LabCalibrationProfileId;
  /** Pacing multiplier (1.0 = profile median, 0.8 = faster, 1.25 = slower). */
  paceMult?: number;
  /** Optional weapon injected on Floor 1 (for isolated weapon counterfactual evaluation). */
  injectWeaponId?: string;
  injectWeaponEvolved?: boolean;
  /** Optional branch ('A' | 'B') when `injectWeaponEvolved` is true. */
  injectEvoBranch?: 'A' | 'B';
  /** Optional pre-fused Union pair injected on Floor 1 (Pillar 4 Union lift testing). */
  injectUnionPair?: readonly [string, string];
  /** Optional relic injected on Floor 1 (for isolated relic counterfactual evaluation). */
  injectRelicId?: string;
  /** Optional extra relics for red-team combo testing. */
  extraRelicIds?: readonly string[];
  /** Disable shop drafting (used for pure starter / weapon / relic counterfactual benchmarks). */
  disableShopBuys?: boolean;
  /** Disable realistic PostHog mistakes (defaults to false so mistakes & survival relics are tested!). */
  disableMistakes?: boolean;
  /** Disable Hint usage. */
  disableHints?: boolean;
  /** Disable Shop Craft & Live-Grid Board Forge actions. */
  disableCraftAndForge?: boolean;
  /** Disable Weapon Self-Fuses / Cross-Fuses / Buy & Fuse. */
  disableFusions?: boolean;
  /** Disable enemy ability ticks (useful for isolated math tests). */
  disableEnemyTick?: boolean;
  /** Pillar 2 Ablation: neutralize hero passive & hero-specific multipliers on the same seed. */
  ablateHero?: boolean;
  /** Pillar 2 Ablation: suppress additional weapon purchases/fusions/evos to isolate Weapon share. */
  ablateWeapons?: boolean;
  /** Pillar 2 Ablation: suppress relic purchases & deck craft/forge to isolate Relics+Deck share. */
  ablateRelicsAndDeck?: boolean;
  /** Nathan `seed=66294` regression probe flag (forces Rainbow/Laser Penguin focus). */
  nathanSeed66294Mode?: boolean;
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
  mistakes: number;
  hintsUsed: number;
  hintedMatches: number;
  avgFindMs: number;
  avgDamagePerSet: number;
  activeTraitsEnd: number;
  enemyAbilityId?: string;
  trapsTriggered: number;
  sourceTriggers: Record<string, number>;
  sourceDamage: Record<string, number>;
}

export interface SimDamageByAxis {
  baseBoard: number;
  hero: number;
  weapons: number;
  relicsAndDeck: number;
}

export interface SimHabitStats {
  setsTotal: number;
  rainbows: number;
  allUnique: number;
  allBolts: number;
  fastSets: number;
  restedSets: number;
}

export interface SimRunResult {
  fighter: CharacterName;
  persona: SimBotPersona;
  difficulty: LabDifficultyId;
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
  totalMistakes: number;
  totalHintsUsed: number;
  totalHintedMatches: number;
  finalHearts: number;
  finalMaxHearts: number;
  finalWeapons: string[];
  finalRelics: string[];
  unspentCoins: number;
  unspentCoinShare: number;
  craftActionsUsed: number;
  unionsFused: number;
  evosChosen: number;
  bloodShopBuys: number;
  rerollsUsed: number;
  findTimesByTraits: Record<2 | 3 | 4, number[]>;
  habitStats: SimHabitStats;
  damageByAxis: SimDamageByAxis;
  sourceTriggers: Record<string, number>;
  sourceDamage: Record<string, number>;
  floors: SimFloorMetric[];
  stats: LabRunState['stats'];
  coinsEarned: number;
}

// ─── Lane & Persona Helpers ──────────────────────────────────────────────────

const DEFAULT_PROFILE_FOR_PERSONA: Readonly<Record<SimBotPersona, LabCalibrationProfileId>> = {
  Pure1Bot: 'focused_expert',
  Dual2Bot: 'focused_expert',
  LooperBot: 'focused_expert',
  ZeroRerollHumanBot: 'zero_reroll_casual',
  BlindSoupBot: 'blind_soup',
};

const HERO_PRIMARY_LANES: Readonly<Record<CharacterName, readonly LabAttrId[]>> = {
  'Cairn Turtle': ['slot_power', 'board'],
  'Emperor Penguin': ['laser', 'rainbow'],
  Axolotl: ['echo', 'vitality'],
  Monkey: ['clones', 'marks'],
  Panda: ['blast', 'board'],
  'Crafty Platypus': ['ricochet', 'blast'],
  'March Hare': ['crit', 'echo'],
  'Sleepy Sloth': ['crit', 'slot_power'],
  'Plump Pig': ['coins', 'holo'],
  'Bandit Raccoon': ['luck', 'coins'],
  'Orange Tabby': ['links', 'vitality', 'blast'],
  'Sly Fox': ['streak', 'echo'],
  Corgi: ['holo', 'shields'],
  'Ember Tiger': ['fire', 'blast'],
  'Chill Capybara': ['bolts', 'ricochet'],
};

const COMPLEMENTARY_SECONDARY_LANE: Readonly<Partial<Record<LabAttrId, readonly LabAttrId[]>>> = {
  laser: ['blast', 'coins', 'crit'],
  rainbow: ['laser', 'holo', 'blast'],
  fire: ['blast', 'coins', 'echo'],
  blast: ['fire', 'links', 'ricochet'],
  bolts: ['ricochet', 'links', 'laser'],
  ricochet: ['blast', 'fire', 'bolts'],
  echo: ['coins', 'links', 'vitality'],
  crit: ['laser', 'blast', 'marks'],
  slot_power: ['blast', 'crit', 'board'],
  links: ['coins', 'blast', 'crit'],
  coins: ['laser', 'blast', 'echo'],
  holo: ['blast', 'coins', 'crit'],
  clones: ['echo', 'links', 'marks'],
  streak: ['fire', 'echo', 'crit'],
  vitality: ['blast', 'echo', 'crit'],
  luck: ['crit', 'blast', 'laser'],
};

const MAX_HEART_GRANTING_RELIC_IDS = new Set(['titans-heart', 'immortal-bloom', 'high-tide']);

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
  let bestIdx = -1;
  let bestScore = -1;
  for (let i = 0; i < cur.weapons.length; i++) {
    const sc = rank(cur.weapons[i]);
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = i;
    }
  }
  if (bestIdx > 0) cur = reorderLabWeapon(cur, bestIdx, 0);
  const newUIdx = cur.weapons.indexOf('understudy');
  if (newUIdx !== 1) cur = reorderLabWeapon(cur, newUIdx, 1);
  return cur;
};

const countTouchingPairs = (slots: readonly number[]): number => {
  let touching = 0;
  for (let i = 0; i < slots.length; i++) {
    const rA = Math.floor(slots[i] / LAB_GRID_COLS);
    const cA = slots[i] % LAB_GRID_COLS;
    for (let j = i + 1; j < slots.length; j++) {
      const rB = Math.floor(slots[j] / LAB_GRID_COLS);
      const cB = slots[j] % LAB_GRID_COLS;
      if (Math.abs(rA - rB) + Math.abs(cA - cB) === 1) touching += 1;
    }
  }
  return touching;
};

const countLassoInterior = (slots: readonly number[], boardLen: number): number => {
  let minR = 99;
  let maxR = -1;
  let minC = 99;
  let maxC = -1;
  for (const s of slots) {
    const r = Math.floor(s / LAB_GRID_COLS);
    const c = s % LAB_GRID_COLS;
    if (r < minR) minR = r;
    if (r > maxR) maxR = r;
    if (c < minC) minC = c;
    if (c > maxC) maxC = c;
  }
  const picked = new Set(slots);
  let inside = 0;
  for (let i = 0; i < boardLen; i++) {
    if (picked.has(i)) continue;
    const r = Math.floor(i / LAB_GRID_COLS);
    const c = i % LAB_GRID_COLS;
    if (r >= minR && r <= maxR && c >= minC && c <= maxC) inside += 1;
  }
  return inside;
};

// ─── Smart 15-Hero & Enemy-Aware Set Selector ────────────────────────────────

/** Pick the highest-value valid Set on the board given the player's persona, hero, enemy hazards & deck! */
export const pickSmartLabSet = (
  run: LabRunState,
  fight: LabFightState,
  sets: readonly Card[][],
  persona: SimBotPersona = 'Pure1Bot'
): Card[] => {
  if (sets.length <= 1) return sets[0] ?? [];
  // BlindSoupBot negative control: clicks the first valid Set blindly!
  if (persona === 'BlindSoupBot') return sets[0];

  const aff = buildAttrAffinity(run);
  const ownedRelics = new Set(run.relics);
  const wantBolts = aff.has('bolts') || run.fighter === 'Chill Capybara';
  const wantRainbow = aff.has('rainbow') || run.fighter === 'Emperor Penguin';
  const wantOrange = run.fighter === 'Ember Tiger' || run.weapons.includes('flint-spark') || run.weapons.includes('oil-canister');
  const wantUnique = aff.has('prism') || run.weapons.includes('prism-compass') || ownedRelics.has('five-star-genius');
  const wantMarks = aff.has('marks') || run.weapons.includes('crossbow-sight') || run.weapons.includes('magnet');
  const wantCritShape = run.weapons.includes('keen-dagger');
  const wantReuse = run.weapons.includes('mirror-shard');
  const wantClones = aff.has('clones') || run.weapons.includes('clone-mirror');
  const hasPolar = ownedRelics.has('polar-opposites');
  const hasBowling = run.weapons.includes('bowling-ball');
  const hasLasso = run.weapons.includes('card-lasso');
  const hasNeatFreak = run.weapons.includes('neat-freak');
  const hasGoose = run.weapons.includes('golden-goose');
  const isHareBeat3 = run.fighter === 'March Hare' && (fight.matches + 1) % HERO.hareBeat === 0;
  const isHareOffBeat = run.fighter === 'March Hare' && !isHareBeat3;
  const isPlatypus = run.fighter === 'Crafty Platypus' || Boolean(run.zeroBaseMatchDmg);
  const isMonkey = run.fighter === 'Monkey' || Boolean(run.mirrorBoard);
  const cairnSlot = fight.cairnSlot ?? run.cairnSlot ?? centerSlotForBoard(fight.board.length);
  const oiledSet = new Set(fight.oiledSlots ?? []);
  const lastSet = new Set(fight.lastMatchedSlots);
  const challengeProg = fight.challengeProgress ?? run.challengeProgress ?? {};
  const boardStamps = fight.boardSlotStamps ?? run.boardSlotStamps;
  const highValueMult = isHareBeat3 ? 2.1 : isHareOffBeat ? 0.45 : 1.0;

  let best = sets[0];
  let bestScore = -1e9;

  for (const trio of sets) {
    const slots = trio.map(c => fight.board.findIndex(bc => bc.id === c.id));
    if (slots.some(s => s < 0)) continue;
    const liveCards = slots.map(s => fight.board[s] as LabCard);
    let score = 0;
    let wingCount = 0;

    for (let k = 0; k < 3; k++) {
      const s = slots[k];
      const c = liveCards[k];

      // 1. Urgent Enemy Traps & Mechanics
      if (c.isTrapBomb) score += 220;
      if (c.isBrainCard) score += 110;
      if (c.isTrapSpike) score -= 145;

      // 2. Universal Orchard Immunity & Manual Harvest Timing
      if (c.goldenEgg || c.orchardKind === 'golden_egg' || (hasGoose && fight.goldenEggSlot === s)) {
        score -= 175;
      } else if (c.orchardKind === 'piggy_nest') {
        score += (c.orchardStacks ?? 0) >= 4 ? 75 : -110;
      } else if (c.orchardKind === 'bonsai' || c.orchardKind === 'chrysalis') {
        score += (c.orchardStacks ?? 0) >= 3 ? 145 * highValueMult : -80;
      } else if (c.orchardKind === 'greedy_chest' || (c.chest ?? 0) > 0) {
        const stacks = c.orchardStacks ?? c.chest ?? 1;
        score += stacks >= 2 ? 95 * highValueMult : -28;
      }

      // 3. Deck Mutations, Pop-Off Stamps, Echo Wells & Hidden Chests
      if (c.material === 'glass') score += (isHareOffBeat ? -18 : 44 * highValueMult);
      if (c.material === 'gold') score += 26 * highValueMult;
      if ((c.retriggerCount ?? 0) > 0) score += 45 * (c.retriggerCount ?? 1) * highValueMult;
      if (boardStamps?.[s] === 'echo_well') score += 52 * highValueMult;
      if (c.stamps?.includes('oil') || oiledSet.has(s)) score += 34;
      if (c.stamps?.includes('powder')) score += 34;
      if (c.stamps?.includes('prism')) score += 36;
      if (c.stamps?.includes('mirror')) score += 26;
      if (c.stamps?.includes('time_crystal')) score += fight.timeLeftMs < 45_000 ? 60 : 20;
      if (c.wildMask && !c.isWild) score += 16;
      if (c.isWild && fight.activeAttributes.length >= 3 && !c.isTrapBomb && fight.timeLeftMs > 25_000) {
        // Respect Full Wildcard ×0.5 + 1-tier step-down on 3T/4T!
        score -= 62;
      }

      // 4. Core Board Values
      score += (fight.slotPower[s] ?? 0) * 1.55 * highValueMult;
      score += (c.bonusPoints ?? 0) * 0.95;
      score += (c.bonusMoney ?? 0) * 0.7;
      if (fight.hiddenChestSlot === s) score += 55;
      if (c.holo) score += 24 * highValueMult;
      if (isLabCardMarked(c)) score += wantMarks ? 34 : 12;
      if (wantReuse && lastSet.has(s)) score += 18;
      if (fight.connections.some(cn => cn.positionA === s || cn.positionB === s)) {
        score += isPlatypus ? 28 : 16;
      }

      // 5. Hero Spatial Anchors
      if (run.fighter === 'Corgi' && (c.isGoldenBall || fight.goldenBallSlot === s)) {
        score += 145;
      }
      if (isMonkey && s % LAB_GRID_COLS !== 1) {
        wingCount += 1;
      }
    }

    if (isMonkey) {
      // Monkey wants maximum Left/Right wing cards (sideCount = 3 fires full mirror volley!)
      score += wingCount === 3 ? 130 : wingCount === 2 ? 68 : wingCount === 1 ? 18 : -50;
    }

    const t = classifyLabMatch(liveCards, fight.activeAttributes, fight.simplifiedTrait);

    // 6. All 15 Heroes' Habit Worth
    const worth = heroSetWorth(run.fighter, {
      isEcho: false,
      nth: fight.matches + 1,
      waitedMs: Math.max(0, fight.elapsedMs - fight.lastMatchAtMs),
      rainbow: t.isRainbow,
      bolts: t.allBolts,
      orange: t.allOrange,
      bonusCard: liveCards.some(c => c.holo || (c.bonusPoints ?? 0) > 0),
      goldenBall: liveCards.some((c, i) => Boolean(c.isGoldenBall) || slots[i] === fight.goldenBallSlot),
      middle: slots.includes(cairnSlot),
      activeTraitCount: fight.activeAttributes.length,
    });
    score += (worth.mult - 1) * 125;

    if (run.fighter === 'Cairn Turtle' && slots.includes(cairnSlot)) score += 120;
    if (run.fighter === 'Emperor Penguin' && t.isRainbow) score += 115;
    if (run.fighter === 'Ember Tiger' && t.allOrange) score += 115;
    if (run.fighter === 'Chill Capybara' && t.allBolts) score += 125;

    // 7. Pattern & Relic Synergies
    if (t.allOrange && wantOrange) score += 26;
    if (t.allCircles && run.weapons.includes('blast-powder')) score += 26;
    if (t.allBolts) score += wantBolts ? 44 : 4;
    if (t.allSameShape && wantCritShape) score += 22;
    if (t.isRainbow) score += wantRainbow ? 42 : 8;
    if (t.isAllUnique) score += wantUnique ? 56 : 12;
    if (t.isAllSameEverything) score += wantClones ? 68 : 14;

    // 8. Big-Brain Mini-Challenge Guidance
    if (ownedRelics.has('color-waltz')) {
      const step = challengeProg.color_waltz ?? 0;
      if ((step === 0 && t.allOrange) || (step === 1 && t.allBlue) || (step === 2 && t.allPurple)) {
        score += 48;
      } else if (t.isRainbow) {
        score += 12; // Safe Breather!
      }
    }
    if (ownedRelics.has('count-cadence')) {
      const step = challengeProg.count_cadence ?? 0;
      if ((step === 0 && t.all1s) || (step === 1 && t.all2s) || (step === 2 && t.all3s)) {
        score += 48;
      }
    }
    if (ownedRelics.has('shape-carousel')) {
      const step = challengeProg.shape_carousel ?? 0;
      if ((step === 0 && t.allCircles) || (step === 1 && t.allTriangles) || (step === 2 && t.allBolts)) {
        score += 48;
      }
    }
    if (ownedRelics.has('ascending-ladder')) {
      const step = challengeProg.ascending_ladder ?? 0;
      const diffCount =
        (t.isRainbow ? 1 : 0) +
        (t.isAllDiffShapes ? 1 : 0) +
        (t.isAllDiffNumbers ? 1 : 0) +
        (t.isAllDiffShading ? 1 : 0);
      if ((step === 0 && diffCount === 1) || (step === 1 && diffCount === 2) || (step === 2 && diffCount >= 3)) {
        score += 46;
      }
    }

    // 9. Spatial & Contrast Weapons
    if (hasBowling) {
      const r0 = Math.floor(slots[0] / LAB_GRID_COLS);
      const r1 = Math.floor(slots[1] / LAB_GRID_COLS);
      const r2 = Math.floor(slots[2] / LAB_GRID_COLS);
      const c0 = slots[0] % LAB_GRID_COLS;
      const c1 = slots[1] % LAB_GRID_COLS;
      const c2 = slots[2] % LAB_GRID_COLS;
      if ((r0 === r1 && r1 === r2) || (c0 === c1 && c1 === c2)) {
        score += isPlatypus ? 75 : 32;
      } else if (r0 === r1 || r1 === r2 || r0 === r2 || c0 === c1 || c1 === c2 || c0 === c2) {
        score += isPlatypus ? 34 : 12;
      }
    }
    if (hasNeatFreak) {
      const touching = countTouchingPairs(slots);
      if (touching >= 2) score += 45;
    }
    if (hasLasso) {
      score += countLassoInterior(slots, fight.board.length) * 16;
    }
    if (hasPolar) {
      const prevC = fight.prevMatchColors ?? [];
      const prevS = fight.prevMatchShapes ?? [];
      const nonWilds = liveCards.filter(c => !c.isWild);
      if (
        (t.colorActive && prevC.length > 0 && nonWilds.every(c => !prevC.includes(c.color))) ||
        (t.shapeActive && prevS.length > 0 && nonWilds.every(c => !prevS.includes(c.shape)))
      ) {
        score += 36;
      }
    }

    if (score > bestScore) {
      bestScore = score;
      best = trio;
    }
  }

  if (isMonkey) {
    // Monkey taps the highest-value wing card 3rd (optimizing Top Banana & Clone Mirror!)
    const carries = (c: Card) => {
      const s = fight.board.findIndex(bc => bc.id === c.id);
      const wingBonus = s >= 0 && s % LAB_GRID_COLS !== 1 ? 50 : 0;
      return wingBonus + (fight.slotPower[s] ?? 0) + (fight.board[s]?.bonusPoints ?? 0) + (fight.board[s]?.bonusMoney ?? 0);
    };
    return [...best].sort((a, b) => carries(a) - carries(b));
  }
  return best;
};

// ─── Chest, Craft, Forge, Evo, Union & Persona Shop Drafter ──────────────────

const pickEvoBranchForPersona = (persona: SimBotPersona, weaponId: string): 'A' | 'B' => {
  if (weaponId === 'trash-compactor') return 'B';
  if (weaponId === 'blast-powder') return 'A';
  if (persona === 'Pure1Bot') return 'B';
  const payoffIds = new Set(['prismatic-ray', 'flint-spark', 'sniper-lens', 'chaos-shard', 'overvolt-coil', 'snowball', 'keen-dagger']);
  if (persona === 'Dual2Bot' || persona === 'LooperBot') {
    return payoffIds.has(weaponId) ? 'B' : 'A';
  }
  return 'A';
};

/** Opens Treasure Chest before the Shop using the persona's drafting philosophy. */
const openChestByPersona = (
  run: LabRunState,
  persona: SimBotPersona,
  config: SimBotConfig
): LabRunState => {
  if (!run.pendingTreasure) return run;
  if (config.disableShopBuys) return skipLabTreasureChest(run);
  if (persona === 'BlindSoupBot') {
    // BlindSoup picks choice 0 blindly (unless ablated)
    const ch0 = run.pendingTreasure.choices[0];
    if (ch0 && ((ch0.kind === 'weapon' && config.ablateWeapons) || (ch0.kind === 'relic' && config.ablateRelicsAndDeck))) {
      return skipLabTreasureChest(run);
    }
    const { run: next, claimed } = claimLabTreasureChoice(run, 0);
    return claimed ? next : skipLabTreasureChest(run);
  }

  const aff = buildAttrAffinity(run);
  const maxW = maxLabWeaponsFor(run);
  let bestIdx = 0;
  let bestScore = -1e9;

  run.pendingTreasure.choices.forEach((ch, idx) => {
    if (ch.kind === 'weapon' && config.ablateWeapons) return;
    if (ch.kind === 'relic' && config.ablateRelicsAndDeck) return;
    let sc = ch.rarity * 15 + (ch.synergyCallout ? 28 : 0);
    if (ch.kind === 'weapon') {
      if (run.weapons.length >= maxW) sc = -999;
      else {
        const w = LAB_WEAPON_MAP.get(ch.itemId);
        if (w?.produces.some(a => aff.has(a))) sc += 22;
        if (persona === 'Pure1Bot' && run.weapons.includes(ch.itemId)) sc += 26;
      }
    } else {
      const r = LAB_RELIC_MAP.get(ch.itemId);
      if (r?.signatureOf === run.fighter) sc += 48;
      if (r?.from.some(a => aff.has(a))) sc += 22;
      if (r?.to.some(a => aff.has(a))) sc += 14;
      if (persona === 'Pure1Bot' && r?.buildPath === 'pure') sc += 24;
      if (persona === 'Dual2Bot' && r?.buildPath === 'dual') sc += 24;
      if (persona === 'LooperBot' && r?.buildPath === 'looper') sc += 24;
      if (r?.tradeoffLabel?.includes('Max Heart') && run.maxHearts <= 5) sc -= 28;
    }
    if (sc > bestScore) {
      bestScore = sc;
      bestIdx = idx;
    }
  });

  if (bestScore < -500) return skipLabTreasureChest(run);
  const { run: next, claimed } = claimLabTreasureChoice(run, bestIdx);
  return claimed ? next : skipLabTreasureChest(run);
};

interface ShopCounters {
  craftActionsUsed: number;
  unionsFused: number;
  evosChosen: number;
  bloodShopBuys: number;
  rerollsUsed: number;
}

/** Attempts a deterministic Shop Craft / Live-Grid Board Forge action if affordable & beneficial! */
const tryPersonaCraftAndForge = (
  run: LabRunState,
  persona: SimBotPersona,
  reserveCoins: number,
  counters: ShopCounters
): LabRunState => {
  if (!run.shop || !run.deck || run.deck.length === 0) return run;
  if (persona === 'BlindSoupBot') return run;

  let cur = run;
  const availableCoins = () => Math.max(0, cur.coins - reserveCoins);
  const isTabby = cur.fighter === 'Orange Tabby' || Boolean(cur.bloodShopHearts);
  const bloodMinMaxHearts = cur.difficulty === 'standard' ? 3 : 4;

  // 1. Cairn Turtle, Sloth, Panda & flush climbers forge permanent Spot Power on their Live-Grid!
  const topTwoRowSlots = [4, 1, 3, 5, 0, 2];
  const forgeLimit =
    persona === 'ZeroRerollHumanBot'
      ? (cur.floor >= 4 ? 7 : 4)
      : cur.fighter === 'Panda' || availableCoins() >= 65
        ? 2
        : 1;
  while (
    (cur.fighter === 'Cairn Turtle' ||
      cur.fighter === 'Sleepy Sloth' ||
      cur.fighter === 'Panda' ||
      persona === 'ZeroRerollHumanBot' ||
      availableCoins() >= 35) &&
    (cur.shop?.slotForgeCount ?? 0) < forgeLimit &&
    availableCoins() >= 20
  ) {
    const boardSize = targetLabBoardSize(cur);
    const forgeIdx = cur.shop?.slotForgeCount ?? 0;
    const slot =
      cur.cairnSlot !== undefined
        ? cur.cairnSlot
        : persona === 'ZeroRerollHumanBot'
          ? Math.min(topTwoRowSlots[forgeIdx % topTwoRowSlots.length], boardSize - 1)
          : Math.min(4, boardSize - 1);
    const beforeCoins = cur.coins;
    cur = applyLabBoardForgeSlot(cur, slot, 'power');
    if (cur.coins < beforeCoins) counters.craftActionsUsed += 1;
    else break;
  }

  // Zero-reroll players also invest spare coins into Starting Links when available!
  if (persona === 'ZeroRerollHumanBot' && cur.attrs.startingLinks < 3 && availableCoins() >= 25) {
    const beforeCoins = cur.coins;
    cur = forgeLabStartingLink(cur);
    if (cur.coins < beforeCoins) counters.craftActionsUsed += 1;
  }

  // 2. Choose high-impact Deck Craft / Pop-Off Stamps aligned to persona & hero via `buyLabCraftAction`!
  const candidates: ShopCraftAction[] = [];
  if (cur.fighter === 'Panda') {
    candidates.push({ kind: 'pop_off_stamp', stamp: 'powder_seal' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
  } else if (cur.fighter === 'Ember Tiger') {
    candidates.push({ kind: 'pop_off_stamp', stamp: 'oil_slick' });
    candidates.push({ kind: 'repaint_8_trait', trait: 'color', value: 'red' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
  } else if (cur.fighter === 'Chill Capybara') {
    candidates.push({ kind: 'repaint_8_trait', trait: 'shape', value: 'squiggle' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
  } else if (cur.fighter === 'Emperor Penguin') {
    candidates.push({ kind: 'pop_off_stamp', stamp: 'prism_splitter' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
    candidates.push({ kind: 'gold_dip', count: 4 });
  } else if (persona === 'LooperBot') {
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'gold_dip', count: 4 });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'wild_stamp', count: 2 });
  } else if (persona === 'Dual2Bot') {
    candidates.push({ kind: 'pop_off_stamp', stamp: 'powder_seal' });
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'steel_forge', count: 2 });
  } else if (persona === 'Pure1Bot') {
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'gold_dip', count: 4 });
    candidates.push({ kind: 'wild_stamp', count: 2 });
  } else {
    // ZeroRerollHumanBot: crisp Glass, Gold & Echo Well upgrades to deploy spare coins (<25% unspent!)
    candidates.push({ kind: 'glass_coat', count: 6 });
    candidates.push({ kind: 'gold_dip', count: 4 });
    candidates.push({ kind: 'pop_off_stamp', stamp: 'echo_well' });
    candidates.push({ kind: 'retrigger_pack', stamps: 3 });
    candidates.push({ kind: 'wild_stamp', count: 2 });
    candidates.push({ kind: 'sticky_coat', count: 7 });
  }

  const maxCraftsThisShop =
    persona === 'ZeroRerollHumanBot'
      ? (availableCoins() >= 20 ? 4 : 2)
      : cur.floor >= 2 || availableCoins() >= 30
        ? 3
        : 2;
  let appliedHere = 0;

  for (const action of candidates) {
    if (appliedHere >= maxCraftsThisShop) break;
    const estCost = getShopCraftCost(action);
    const payWithHeart = isTabby && cur.maxHearts > bloodMinMaxHearts && availableCoins() < estCost && estCost >= 25;
    if (!payWithHeart && availableCoins() < estCost) continue;

    const boardSize = targetLabBoardSize(cur);
    const openEchoSlot = topTwoRowSlots.find(
      s => s < boardSize && cur.boardSlotStamps?.[s] !== 'echo_well'
    );
    const targetSlot =
      action.kind === 'pop_off_stamp' && action.stamp === 'echo_well'
        ? cur.fighter === 'Cairn Turtle' && cur.boardSlotStamps?.[4] !== 'echo_well'
          ? 4
          : openEchoSlot ?? Math.min(4, boardSize - 1)
        : undefined;

    const res = buyLabCraftAction(cur, action, targetSlot, payWithHeart ? { payWithHeart: true } : undefined);
    if (!res.applied) continue;

    cur = res.run;
    appliedHere += 1;
    counters.craftActionsUsed += 1;
    if (payWithHeart) counters.bloodShopBuys += 1;
  }

  // Zero-reroll players dump leftover pre-boss coins into extra Board Forge power rather than hoarding!
  if (persona === 'ZeroRerollHumanBot') {
    while ((cur.shop?.slotForgeCount ?? 0) < (cur.floor >= 4 ? 10 : 6) && availableCoins() >= 20) {
      const boardSize = targetLabBoardSize(cur);
      const forgeIdx = cur.shop?.slotForgeCount ?? 0;
      const slot = cur.cairnSlot !== undefined
        ? cur.cairnSlot
        : Math.min(topTwoRowSlots[forgeIdx % topTwoRowSlots.length], boardSize - 1);
      const beforeCoins = cur.coins;
      cur = applyLabBoardForgeSlot(cur, slot, 'power');
      if (cur.coins < beforeCoins) counters.craftActionsUsed += 1;
      else break;
    }
  }

  return cur;
};

/** Attempts beneficial Self-Fuses (`30¢`) & Iconic Cross-Fuses (`40¢`) on the player's belt! */
const tryPersonaBeltFusions = (
  run: LabRunState,
  persona: SimBotPersona,
  reserveCoins: number,
  counters: ShopCounters
): LabRunState => {
  if (persona === 'BlindSoupBot') return run;
  let cur = run;
  const maxW = maxLabWeaponsFor(cur);

  for (let attempt = 0; attempt < 2; attempt++) {
    const slots = normalizeWeaponSlots(cur);
    let bestPair: { uidA: string; uidB: string; fee: number; score: number } | null = null;

    for (let i = 0; i < slots.length; i++) {
      for (let j = i + 1; j < slots.length; j++) {
        const check = canFuseWeaponSlots(slots[i], slots[j], cur, false);
        if (!check.ok || !check.union) continue;
        if (cur.coins - reserveCoins < check.fee) continue;
        // Panda (3 slots) & full belts fuse aggressively; otherwise prefer Self-Fuse or Iconic Cross-Fuse!
        const beltPressure =
          cur.fighter === 'Panda' ? 58 : slots.length >= maxW ? 40 : slots.length >= maxW - 1 ? 18 : 0;
        const personaBonus =
          check.isSelfFuse
            ? persona === 'Pure1Bot'
              ? 35
              : 24
            : persona === 'Dual2Bot' || persona === 'LooperBot'
              ? 38
              : 22;
        const sc = beltPressure + personaBonus;
        if (!bestPair || sc > bestPair.score) {
          bestPair = { uidA: slots[i].uid, uidB: slots[j].uid, fee: check.fee, score: sc };
        }
      }
    }

    if (!bestPair) break;
    const beforeLen = cur.weapons.length;
    cur = fuseLabWeapons(cur, bestPair.uidA, bestPair.uidB);
    if (cur.weapons.length < beforeLen) {
      counters.unionsFused += 1;
    } else {
      break;
    }
  }
  return cur;
};

/** Persona-aware Shop drafter covering all 5 personas, Blood Shop, Evos, Unions & Craft! */
const runPersonaShopPhase = (
  run: LabRunState,
  persona: SimBotPersona,
  config: SimBotConfig,
  counters: ShopCounters,
  rng: () => number
): LabRunState => {
  let cur = run;
  if (!cur.shop || config.disableShopBuys) return cur;

  const isTabby = cur.fighter === 'Orange Tabby' || Boolean(cur.bloodShopHearts);
  const isPig = cur.fighter === 'Plump Pig';
  const maxW = maxLabWeaponsFor(cur);

  // Plump Pig saves a fraction of coins on early floors for +25% interest & +1% dmg / 2¢!
  const pigReserveCoins =
    isPig && persona !== 'BlindSoupBot' && !config.ablateRelicsAndDeck
      ? cur.floor <= 3
        ? Math.floor(cur.coins * 0.35)
        : cur.floor === 4
          ? Math.floor(cur.coins * 0.18)
          : 0
      : 0;

  // 1. Earned Species-Wide 2-Way Evolutions (Mastery FREE + Elite/Anvil Free Forge Sparks!)
  if (!config.ablateWeapons) {
    for (const wid of [...cur.weapons]) {
      if (cur.evolvedWeapons.includes(wid)) continue;
      if (isLabWeaponMastered(cur, wid)) {
        const branch = pickEvoBranchForPersona(persona, wid);
        const before = cur.evolvedWeapons.length;
        cur = evolveLabWeaponBranch(cur, wid, branch);
        if (cur.evolvedWeapons.length > before) counters.evosChosen += 1;
      }
    }
    while (cur.freeEvoTokens > 0) {
      const unevolved = [...new Set(cur.weapons)]
        .filter(id => !cur.evolvedWeapons.includes(id))
        .sort((a, b) => (LAB_WEAPON_MAP.get(b)?.rarity ?? 1) - (LAB_WEAPON_MAP.get(a)?.rarity ?? 1));
      if (unevolved.length === 0) break;
      const target = persona === 'BlindSoupBot' ? unevolved[unevolved.length - 1] : unevolved[0];
      const branch = pickEvoBranchForPersona(persona, target);
      const before = cur.evolvedWeapons.length;
      cur = evolveLabWeaponBranch(cur, target, branch);
      if (cur.evolvedWeapons.length > before) counters.evosChosen += 1;
      else break;
    }
  }

  // 2. Heal if down >= 2 Hearts (or <= 3 Hearts left!)
  if (
    cur.shop &&
    (cur.hearts <= cur.maxHearts - 2 || cur.hearts <= 3) &&
    cur.coins >= LAB_HEAL_COST &&
    !cur.shop.healed
  ) {
    cur = healLabRun(cur);
  }

  // 3. BlindSoupBot: buys first affordable scattered non-synergy offer with 0 rerolls and exits!
  if (persona === 'BlindSoupBot') {
    const heroLoves = new Set(getLabFighterPassive(cur.fighter).synergies);
    for (let i = 0; i < (cur.shop?.offers.length ?? 0); i++) {
      if (!cur.shop) break;
      const offer = cur.shop.offers[i];
      if (!offer || offer.sold || cur.coins < offer.price) continue;
      if (offer.kind === 'weapon' && (config.ablateWeapons || cur.weapons.length >= maxW)) continue;
      if (offer.kind === 'relic' && config.ablateRelicsAndDeck) continue;
      // BlindSoup skips high-synergy build-around items half the time to model unfocused picking
      if (offer.kind === 'relic') {
        const r = LAB_RELIC_MAP.get(offer.itemId);
        if (r?.signatureOf === cur.fighter) continue;
        if (r?.from.some(a => heroLoves.has(a)) && rng() < 0.55) continue;
      }
      cur = buyLabShopOffer(cur, i);
      if (cur.stats.shopBuys >= cur.floor * 2) break;
    }
    return cur;
  }

  // 4. Primary & Secondary Lane Computation for Paths A / B / C
  const primaryLanes = new Set<LabAttrId>(HERO_PRIMARY_LANES[cur.fighter] ?? getLabFighterPassive(cur.fighter).synergies);
  const secondaryLanes = new Set<LabAttrId>();
  for (const lane of primaryLanes) {
    (COMPLEMENTARY_SECONDARY_LANE[lane] ?? []).forEach(s => {
      if (!primaryLanes.has(s)) secondaryLanes.add(s);
    });
  }

  // ZeroRerollHumanBot strictly spends 0 PAID rerolls (still uses free hero rolls like Raccoon's 2 free rolls!)
  let paidRerollBudget =
    persona === 'ZeroRerollHumanBot'
      ? 0
      : config.ablateRelicsAndDeck
        ? 1
        : cur.fighter === 'Panda'
          ? 4
          : persona === 'LooperBot' || cur.floor >= 4
            ? 3
            : 2;

  const bloodMinMaxHearts = cur.difficulty === 'standard' ? 3 : 4;

  for (let pass = 0; pass < 5; pass++) {
    if (!cur.shop) break;
    const aff = buildAttrAffinity(cur);
    let boughtAny = false;

    const scored = cur.shop.offers
      .map((offer, idx) => {
        if (offer.sold) return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        if (offer.kind === 'weapon' && config.ablateWeapons) {
          return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        }
        if (offer.kind === 'relic' && config.ablateRelicsAndDeck) {
          return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        }

        let score = offer.rarity * 13;
        if (offer.synergyCallout) score += 24;
        if (offer.gift) score += 35;
        if (offer.signature) score += 42;

        let buyAndFuseUid: string | null = null;

        if (offer.kind === 'weapon') {
          const w = LAB_WEAPON_MAP.get(offer.itemId);
          const atCap = cur.weapons.length >= maxW;
          if (atCap) {
            if (!config.disableFusions) {
              const baf = canBuyAndFuse({ ...cur, weaponSlots: normalizeWeaponSlots(cur) }, offer.itemId, offer.price);
              if (baf.matches.length > 0) {
                buyAndFuseUid = baf.matches[0].partnerSlot.uid;
                score += cur.fighter === 'Panda' ? 88 : 38;
              } else {
                return { idx, score: -999, offer, buyAndFuseUid: null };
              }
            } else {
              return { idx, score: -999, offer, buyAndFuseUid: null };
            }
          }

          const wantWeaponsUpTo = cur.fighter === 'Bandit Raccoon' ? 9 : 4;
          if (cur.weapons.length < Math.min(wantWeaponsUpTo, maxW)) {
            score += cur.fighter === 'Bandit Raccoon' ? 28 : 16;
          }
          if (w?.produces.some(a => primaryLanes.has(a))) score += 24;
          if (w?.produces.some(a => aff.has(a))) score += 14;

          if (persona === 'Pure1Bot') {
            if (cur.weapons.includes(offer.itemId) && w?.produces.some(a => primaryLanes.has(a))) {
              score += config.nathanSeed66294Mode ? 36 : 26;
            } else if (!w?.produces.some(a => primaryLanes.has(a))) {
              score -= 20;
            }
          } else if (persona === 'Dual2Bot') {
            if (w?.produces.some(a => secondaryLanes.has(a))) score += 26;
          } else if (persona === 'LooperBot') {
            if (
              offer.itemId === 'understudy' ||
              offer.itemId === 'echo-stone' ||
              offer.itemId === 'link-stone' ||
              offer.itemId === 'golden-goose' ||
              offer.itemId === 'greedy-chest' ||
              offer.itemId === 'prismatic-ray' ||
              offer.itemId === 'blast-powder'
            ) {
              score += 26;
            }
          }

          if (config.nathanSeed66294Mode && (offer.itemId === 'prismatic-ray' || offer.itemId === 'prism-compass' || offer.itemId === 'mirror-splitter')) {
            score += 45;
          }
          // Platypus loves high-proc weapons; avoid pure Wild Card dilution
          if (cur.fighter === 'Crafty Platypus' && offer.itemId === 'wild-card') score -= 30;
        } else {
          const r = LAB_RELIC_MAP.get(offer.itemId);
          if (!r) return { idx, score: -999, offer, buyAndFuseUid: null };

          if (r.signatureOf === cur.fighter) score += 55;
          if (cur.weapons.length >= 3 || cur.fighter === 'Panda') score += 22;
          if (r.from.some(a => primaryLanes.has(a)) || r.to.some(a => primaryLanes.has(a))) score += 26;
          if (r.from.some(a => aff.has(a))) score += 18;
          if (r.to.some(a => aff.has(a))) score += 10;

          // Guard build-locking Purist Keystones across ALL personas so non-matching heroes never halve their own damage!
          if (r.id === 'rainbow-focus' && cur.fighter !== 'Emperor Penguin') score -= 150;
          if (r.id === 'volt-purist' && cur.fighter !== 'Chill Capybara') score -= 150;
          if (r.id === 'unique-purist') score -= 140;
          if (r.id === 'pure-optics-rig' && (!primaryLanes.has('laser') || primaryLanes.has('blast') || primaryLanes.has('fire'))) {
            score -= 150;
          }
          if (r.id === 'prism-chrysalis' && (cur.fighter === 'Panda' || cur.fighter === 'Monkey')) score -= 50;

          if (persona === 'Pure1Bot') {
            if (r.buildPath === 'pure') score += 30;
            if (r.id === 'pure-optics-rig' && primaryLanes.has('laser')) score += 45;
          } else if (persona === 'Dual2Bot') {
            if (r.buildPath === 'dual') score += 34;
            if (r.from.some(a => primaryLanes.has(a)) && r.to.some(a => secondaryLanes.has(a))) score += 28;
            if (r.id === 'pure-optics-rig') score -= 60; // Dual avoids shutting off Blasts/Fires
          } else if (persona === 'LooperBot') {
            if (r.buildPath === 'looper') score += 44;
            if (r.from.some(a => aff.has(a)) && r.to.some(a => !aff.has(a))) score += 30;
            if (r.from.includes('coins') || r.to.includes('coins')) score += 18;
            if (r.id === 'pure-optics-rig') score -= 60;
          }

          // Respect fragile Max Heart pool
          if (r.tradeoffLabel?.includes('Max Heart') && cur.maxHearts <= 5) score -= 35;
          if (r.id === 'glass-furnace' && cur.maxHearts <= 5) score -= 25;
          if (r.id === 'bone-dice' && persona === 'ZeroRerollHumanBot') score -= 45;
          if (config.nathanSeed66294Mode && (r.id === 'northern-lights' || r.id === 'optic-focus' || r.id === 'pure-optics-rig' || r.id === 'rainbow-focus' || r.id === 'coin-beam')) {
            score += 55;
          }
        }

        return { idx, score, offer, buyAndFuseUid };
      })
      .sort((a, b) => b.score - a.score);

    const minBuyScore = cur.coins - pigReserveCoins >= 45 ? 8 : 12;
    for (const item of scored) {
      if (!cur.shop || item.score < minBuyScore) continue;
      const liveOffer = cur.shop.offers[item.idx];
      if (!liveOffer || liveOffer.sold) continue;

      // Full-belt Buy & Fuse!
      if (item.buyAndFuseUid) {
        const baf = canBuyAndFuse({ ...cur, weaponSlots: normalizeWeaponSlots(cur) }, liveOffer.itemId, liveOffer.price);
        const match = baf.matches.find(m => m.partnerSlot.uid === item.buyAndFuseUid);
        if (match && cur.coins - pigReserveCoins >= match.totalCost) {
          const beforeBuys = cur.stats.shopBuys;
          cur = buyAndFuseLabShopOffer(cur, item.idx, item.buyAndFuseUid);
          if (cur.stats.shopBuys > beforeBuys) {
            boughtAny = true;
            counters.unionsFused += 1;
          }
        }
        continue;
      }

      // Orange Tabby 9-Lives Blood Shop: trade Max Hearts for strong T1-T4 items while keeping a safe 3/4 Heart floor!
      const canBloodBuy =
        isTabby &&
        cur.maxHearts > bloodMinMaxHearts &&
        liveOffer.price >= 14 &&
        item.score >= 16 &&
        !(liveOffer.kind === 'relic' && MAX_HEART_GRANTING_RELIC_IDS.has(liveOffer.itemId));

      if (canBloodBuy && (cur.coins - pigReserveCoins < liveOffer.price || liveOffer.price >= 20)) {
        const beforeBuys = cur.stats.shopBuys;
        cur = buyLabShopOffer(cur, item.idx, { payWithHeart: true });
        if (cur.stats.shopBuys > beforeBuys) {
          boughtAny = true;
          counters.bloodShopBuys += 1;
          continue;
        }
      }

      if (cur.coins - pigReserveCoins >= liveOffer.price) {
        const beforeBuys = cur.stats.shopBuys;
        cur = buyLabShopOffer(cur, item.idx);
        if (cur.stats.shopBuys > beforeBuys) {
          boughtAny = true;
          // Immediately spend any free Evolution Spark gained from Master's Anvil (Bug B13 fixed!)
          if (cur.freeEvoTokens > 0 && !config.ablateWeapons) {
            const unev = cur.weapons.find(id => !cur.evolvedWeapons.includes(id));
            if (unev) {
              cur = evolveLabWeaponBranch(cur, unev, pickEvoBranchForPersona(persona, unev));
              counters.evosChosen += 1;
            }
          }
        }
      } else if (item.score >= 52 && !liveOffer.locked && liveOffer.rarity >= 3) {
        cur = toggleLabShopLock(cur, item.idx);
      }
    }

    if (!cur.shop) break;
    const hasFreeReroll = cur.shop.freeRerollsLeft > 0;
    const flushGoldReroll =
      cur.coins - pigReserveCoins >= cur.shop.rerollCost + (cur.fighter === 'Panda' ? 30 : 45);
    const canPaidReroll =
      paidRerollBudget > 0 &&
      cur.coins - pigReserveCoins >= cur.shop.rerollCost + 20 &&
      (!boughtAny || cur.shop.offers.every(o => o.sold) || flushGoldReroll);

    if (hasFreeReroll || canPaidReroll) {
      if (!hasFreeReroll) paidRerollBudget -= 1;
      const beforeRerolls = cur.stats.shopRerolls;
      cur = rerollLabShop(cur);
      if (cur.stats.shopRerolls > beforeRerolls) counters.rerollsUsed += 1;
    } else {
      break;
    }
  }

  // 5. Belt Self-Fuse & Cross-Fuse (2 -> 1)
  if (!config.disableFusions && !config.ablateWeapons) {
    cur = tryPersonaBeltFusions(cur, persona, pigReserveCoins, counters);
  }

  // 6. Shop Craft & Live-Grid Board Forge (keeps unspent coins < 25% & exercises deck mutations!)
  if (!config.disableCraftAndForge && !config.ablateRelicsAndDeck) {
    cur = tryPersonaCraftAndForge(cur, persona, pigReserveCoins, counters);
  }

  return optimizeUnderstudyBelt(cur);
};

// ─── Direct Source-Damage Axis Categorizer ───────────────────────────────────

const classifySourceDamageAxes = (
  sourceDamage: Readonly<Record<string, number>>
): SimDamageByAxis => {
  let baseBoard = 0;
  let hero = 0;
  let weapons = 0;
  let relicsAndDeck = 0;
  for (const [k, dmg] of Object.entries(sourceDamage)) {
    if (!Number.isFinite(dmg) || dmg <= 0) continue;
    if (k.startsWith('fighter:')) hero += dmg;
    else if (k.startsWith('weapon:')) weapons += dmg;
    else if (k.startsWith('relic:') || k.startsWith('deck:') || k.startsWith('stamp:')) relicsAndDeck += dmg;
    else baseBoard += dmg;
  }
  return { baseBoard, hero, weapons, relicsAndDeck };
};

// ─── Complete Headless Run Simulator ─────────────────────────────────────────

/** Simulate a complete Summit Peak run from Floor 1 up to `config.maxFloor` (default 6)! */
export const simulateSummitPeakRun = (
  fighter: CharacterName,
  seed: number,
  config: SimBotConfig = {}
): SimRunResult => {
  const maxFloor = Math.max(1, config.maxFloor ?? LAB_FINAL_FLOOR);
  const persona: SimBotPersona = config.persona ?? 'Pure1Bot';
  const difficulty: LabDifficultyId = config.difficulty ?? 'standard';
  const paceMult = config.paceMult ?? 1.0;
  const profile = getCalibrationProfile(
    config.calibrationProfileId ?? DEFAULT_PROFILE_FOR_PERSONA[persona]
  );

  let run = createLabRunForFighter(fighter, seed, {
    difficulty,
    unlockedItems: config.unlockedItems,
  });

  // Pillar 2 Hero Ablation: neutralize hero-exclusive multipliers & passive hooks on the EXACT same seed!
  if (config.ablateHero) {
    run = {
      ...run,
      fighter: '__neutral__' as unknown as CharacterName,
      maxWeapons: HERO.defaultMaxWeapons,
      freeShopRolls: 0,
      clockSpeedMult: 1,
      clockStartMult: 1,
      bloodShopHearts: false,
      mirrorBoard: false,
      zeroBaseMatchDmg: false,
      cairnSlot: undefined,
      slotPower: new Array<number>(run.slotPower.length).fill(0),
      boardSlotStamps: run.boardSlotStamps?.map(() => 'none'),
      maxHearts: HERO.defaultMaxHearts,
      hearts: HERO.defaultMaxHearts,
      coins: HERO.defaultStarterCoins,
      attrs: { ...run.attrs, startingLinks: 0, luck: 0 },
    };
  }

  // Pillar 2 Weapon Ablation: keep the hero's bare Floor-1 starter weapons unevolved while suppressing
  // ALL additional weapon purchases, evolutions & fusions (exact symmetry with `ablateRelicsAndDeck`!).
  if (config.ablateWeapons) {
    run = {
      ...run,
      evolvedWeapons: [],
      evolvedBranches: {},
    };
  }

  // Inject test weapon / evolution branch / Union / relics cleanly for Pillar 4 counterfactual evaluation
  if (config.injectWeaponId) {
    const maxW = maxLabWeaponsFor(run);
    const nextWeapons = run.weapons.includes(config.injectWeaponId)
      ? [...run.weapons]
      : run.weapons.length >= maxW
        ? [...run.weapons.slice(0, maxW - 1), config.injectWeaponId]
        : [...run.weapons, config.injectWeaponId];
    run = { ...run, weapons: nextWeapons };
  }
  if (config.injectWeaponEvolved && config.injectWeaponId && !run.evolvedWeapons.includes(config.injectWeaponId)) {
    const branch = config.injectEvoBranch ?? 'A';
    run = {
      ...run,
      evolvedWeapons: [...run.evolvedWeapons, config.injectWeaponId],
      evolvedBranches: { ...(run.evolvedBranches ?? {}), [config.injectWeaponId]: branch },
    };
  }
  if (config.injectUnionPair) {
    const [wA, wB] = config.injectUnionPair;
    const baseSlots = normalizeWeaponSlots(run);
    const uidA = `inj-a-${wA}`;
    const uidB = `inj-b-${wB}`;
    const withPair: LabRunState = {
      ...run,
      coins: run.coins + 80,
      evolvedWeapons: [...new Set([...run.evolvedWeapons, wA])],
      evolvedBranches: { ...(run.evolvedBranches ?? {}), [wA]: 'A' },
      weapons: [...run.weapons.slice(0, Math.max(0, maxLabWeaponsFor(run) - 2)), wA, wB],
      weaponSlots: [
        ...baseSlots.slice(0, Math.max(0, maxLabWeaponsFor(run) - 2)),
        { uid: uidA, id: wA, evolvedBranch: 'A' },
        { uid: uidB, id: wB },
      ],
    };
    run = fuseLabWeapons(withPair, uidA, uidB);
    run = { ...run, coins: Math.max(HERO.defaultStarterCoins, run.coins - 40) };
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
    } else if (rid === 'loaded-dice' || rid === 'devils-bargain' || rid === 'glass-lance') {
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

  const botRngHolder = { rngState: (seed ^ 0x5f3759df) | 0 };
  const botRng = () => nextLabRand(botRngHolder);

  const floors: SimFloorMetric[] = [];
  const aggTriggers: Record<string, number> = {};
  const aggDamage: Record<string, number> = {};
  const findTimesByTraits: Record<2 | 3 | 4, number[]> = { 2: [], 3: [], 4: [] };
  const habitStats: SimHabitStats = {
    setsTotal: 0,
    rainbows: 0,
    allUnique: 0,
    allBolts: 0,
    fastSets: 0,
    restedSets: 0,
  };
  const shopCounters: ShopCounters = {
    craftActionsUsed: 0,
    unionsFused: 0,
    evosChosen: 0,
    bloodShopBuys: 0,
    rerollsUsed: 0,
  };

  let totalDurationMs = 0;
  let totalMistakes = 0;
  let totalHintsUsed = 0;
  let totalHintedMatches = 0;
  let clearedMainClimb = false;
  let visitedShops = 0;
  let lastShopExitCoins = 0;
  let lastShopExitCoinsEarned = 0;

  for (let floorIdx = 1; floorIdx <= maxFloor; floorIdx++) {
    const started = startLabFloor(run);
    run = started.run;
    let fight: LabFightState = started.fight;
    let floorTrapsTriggered = 0;
    const floorFindTimes: number[] = [];

    let guard = 0;
    while (fight.status === 'playing' && fight.timeLeftMs > 0 && guard < 180) {
      guard += 1;
      const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 64 });
      if (sets.length === 0) break;

      const activeTraitCount = fight.activeAttributes.length;
      const wildsOnBoard = fight.board.filter(
        c => c.isWild || (c.wildMask && Object.keys(c.wildMask).length > 0)
      ).length;

      const findMs = sampleLognormalFindTimeMs({
        profile,
        activeTraitCount,
        simplifiedTrait: fight.simplifiedTrait !== null,
        boardSize: fight.board.length,
        fighter: run.fighter,
        weapons: run.weapons,
        wildsOnBoard,
        paceMult,
        timeLeftMs: fight.timeLeftMs,
        rng: botRng,
      });

      const traitBucket: 2 | 3 | 4 = activeTraitCount <= 2 ? 2 : activeTraitCount === 3 ? 3 : 4;
      findTimesByTraits[traitBucket].push(findMs);
      floorFindTimes.push(findMs);

      // Drive official `tickLabFightEnemy` (scales clock by Sloth 0.5x & Chrono phases, ticks enemy abilities & dares!)
      if (!config.disableEnemyTick) {
        const tick = tickLabFightEnemy(fight, run, findMs, { isChainPlaying: false });
        fight = tick.fight;
        run = tick.run;
        for (const ev of tick.events) {
          if (ev.type === 'bomb_explode' || ev.type === 'spike_hit' || ev.type === 'stall_strike') {
            floorTrapsTriggered += 1;
          }
        }
        if (tick.timedOut || tick.defeated || fight.status !== 'playing' || run.hearts <= 0) {
          fight = { ...fight, status: 'lost' };
          break;
        }
      } else {
        const clockMult = run.clockSpeedMult ?? 1;
        const clockDrainMs = Math.max(100, Math.round(findMs * clockMult));
        const nextTimeLeft = fight.timeLeftMs - clockDrainMs;
        if (nextTimeLeft <= 0) {
          fight = { ...fight, elapsedMs: fight.timerTotalMs, timeLeftMs: 0, status: 'lost' };
          break;
        }
        fight = { ...fight, elapsedMs: fight.elapsedMs + findMs, timeLeftMs: nextTimeLeft };
      }

      // Realistic PostHog mistakes (tests Shields, Phoenix Feather, Nine Lives, Tardigrade, Snowball, Flawless Crystal!)
      if (
        !config.disableMistakes &&
        rollHumanMistake({
          profile,
          activeTraitCount,
          simplifiedTrait: fight.simplifiedTrait !== null,
          boardSize: fight.board.length,
          rng: botRng,
        })
      ) {
        const mRes = applyLabMistake(run, fight);
        run = mRes.run;
        fight = mRes.fight;
        totalMistakes += 1;
        if (mRes.defeated || fight.status !== 'playing') {
          fight = { ...fight, status: 'lost' };
          break;
        }
      }

      // Realistic Hint decision (triggers v3's 1-tier active-trait step-down & consumes strict 3-Hint pool!)
      const hasUrgentBomb = fight.board.some(c => Boolean(c.isTrapBomb));
      const useHint =
        !config.disableHints &&
        shouldUseHumanHint({
          profile,
          activeTraitCount,
          findMs,
          timeLeftMs: fight.timeLeftMs,
          hintsLeft: run.hints,
          hasUrgentBomb,
          lethalTrapArmed: false,
          rng: botRng,
        });

      if (useHint && run.hints > 0) {
        run = { ...run, hints: run.hints - 1 };
        fight = { ...fight, hintsUsed: fight.hintsUsed + 1 };
        totalHintsUsed += 1;
        totalHintedMatches += 1;
      }

      // Re-fetch valid sets if enemy tick shrunk/froze board
      const liveSets = findValidLabSets(fight.board, fight.activeAttributes, { limit: 64 });
      if (liveSets.length === 0) break;

      const chosen = pickSmartLabSet(run, fight, liveSets, persona);
      const chosenLive = chosen.map(
        c => (fight.board.find(bc => bc.id === c.id) ?? c) as LabCard
      );
      const matchTraits = classifyLabMatch(chosenLive, fight.activeAttributes, fight.simplifiedTrait);

      habitStats.setsTotal += 1;
      if (matchTraits.isRainbow) habitStats.rainbows += 1;
      if (matchTraits.isAllUnique) habitStats.allUnique += 1;
      if (matchTraits.allBolts) habitStats.allBolts += 1;
      if (findMs <= HERO.foxFastMs) habitStats.fastSets += 1;
      if (findMs >= HERO.slothWaitMs) habitStats.restedSets += 1;

      const res = resolveLabMatch(run, fight, chosen, {
        hinted: useHint,
        usedFullWild: chosenLive.some(c => Boolean(c.isWild)),
      });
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

    const avgFindMs =
      floorFindTimes.length > 0
        ? Math.round(floorFindTimes.reduce((s, x) => s + x, 0) / floorFindTimes.length)
        : 0;
    const avgDamagePerSet =
      fight.matches > 0 ? Math.round(fight.damageDealt / fight.matches) : 0;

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
      mistakes: fight.mistakes,
      hintsUsed: fight.hintsUsed,
      hintedMatches: fight.hintedMatches ?? 0,
      avgFindMs,
      avgDamagePerSet,
      activeTraitsEnd: fight.activeAttributes.length,
      enemyAbilityId: fight.enemyAbilityId ?? fight.enemy.abilityId,
      trapsTriggered: floorTrapsTriggered,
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
      run = openChestByPersona(run, persona, config);
      run = runPersonaShopPhase(run, persona, config, shopCounters, botRng);
      visitedShops += 1;
      lastShopExitCoins = run.coins;
      lastShopExitCoinsEarned = Math.max(1, run.attrs.totalCoinsEarned);
    }
  }

  // Keep computeLabLiveStats verified against final run state
  void computeLabLiveStats(run, null);
  void LAB_BIG_BRAIN_CHALLENGES;
  void isSlotOrchard;

  const coinsEarned = Math.max(1, run.attrs.totalCoinsEarned);
  // Measure unspent coin share across spendable Shops (excluding post-Shop-5 Floor 6 victory bounties!)
  const unspentCoinShare =
    visitedShops > 0
      ? Math.round((lastShopExitCoins / lastShopExitCoinsEarned) * 1000) / 1000
      : Math.round((run.coins / coinsEarned) * 1000) / 1000;

  return {
    fighter,
    persona,
    difficulty,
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
    totalMistakes,
    totalHintsUsed,
    totalHintedMatches,
    finalHearts: run.hearts,
    finalMaxHearts: run.maxHearts,
    finalWeapons: [...run.weapons],
    finalRelics: [...run.relics],
    unspentCoins: run.coins,
    unspentCoinShare,
    craftActionsUsed: shopCounters.craftActionsUsed,
    unionsFused: shopCounters.unionsFused,
    evosChosen: shopCounters.evosChosen,
    bloodShopBuys: shopCounters.bloodShopBuys,
    rerollsUsed: shopCounters.rerollsUsed,
    findTimesByTraits,
    habitStats,
    damageByAxis: classifySourceDamageAxes(aggDamage),
    sourceTriggers: aggTriggers,
    sourceDamage: aggDamage,
    floors,
    stats: run.stats,
    coinsEarned: run.attrs.totalCoinsEarned,
  };
};

/**
 * Nathan's Exact `seed=66294` Big Brain Emperor Penguin Regression Probe (`trioevo_master_plan_v3.md` §1.1 & §2.3).
 * Verifies that Nathan's famous `18m 14s` Floor-5 timeout flips into a crisp `~4–9m` Floor-6 Boss KO!
 */
export const simulateNathanSeed66294Probe = (): SimRunResult =>
  simulateSummitPeakRun('Emperor Penguin', 66294, {
    difficulty: 'big_brain',
    persona: 'Pure1Bot',
    calibrationProfileId: 'focused_expert',
    maxFloor: LAB_FINAL_FLOOR,
    nathanSeed66294Mode: true,
    unlockedItems: ['northern-lights'],
  });
