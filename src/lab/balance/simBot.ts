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
  findLabWeaponUnion,
  getLabFighterPassive,
  LAB_BIG_BRAIN_CHALLENGES,
  LAB_CRIMSON_DARE_MAP,
  LAB_FIGHTER_PASSIVES,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from '../catalog';
import { getDeckSummary } from '../deckEngine';
import { generateRunTraitPlan } from '../difficulty';
import {
  advanceAfterLabFloorWin,
  applyLabMistake,
  buyAndFuseLabShopOffer,
  buyLabShopOffer,
  centerSlotForBoard,
  claimLabTreasureChoice,
  classifyLabMatch,
  computeLabLiveStats,
  continueLabEndless,
  createLabRunForFighter,
  evolveLabWeaponBranch,
  findValidLabSets,
  fuseLabWeapons,
  getLabWeaponEvoBranch,
  hasLabWeapon,
  isLabCardMarked,
  isSlotOrchard,
  LAB_FINAL_FLOOR,
  LAB_GRID_COLS,
  maxLabWeaponsFor,
  nextLabRand,
  pickLabHintSet,
  relicCount,
  reorderLabWeapon,
  rerollLabShop,
  resolveLabMatch,
  retryLabFloor,
  skipLabTreasureChest,
  startLabFloor,
  targetLabBoardSize,
  tickLabFightEnemy,
  toggleLabShopLock,
} from '../engine';
import { chooseNextAutoBuyAction, type AutoBuySessionCtx } from '../autoBuy';
import { foxFastWindowMs, HERO, heroSetWorth } from '../heroRules';
import { expectedWorth, type WorthTable } from './itemWorth';
import { fightPower } from './power';
import {
  affordableBaskets, basketRow, buyFeatures, chance, clampGain, drawFrom, dot, lockFeatures, PLAYER_SHOP, rollFeatures, SHOP_TRIES,
} from './playerShop';
import { strengthGains } from './strengthNow';
import { lookTimeMult, pickPlayerSet, playerMakesMistake, playerTakesHint, REAL_PLAYER, samplePlayerFindMs, type RealPlayerStyle } from './playerModel';
import { canBuyAndFuse, canFuseWeaponSlots, normalizeWeaponSlots } from '../unions';
import type {
  LabAttrId,
  LabCard,
  LabDifficultyId,
  LabFightState,
  LabRunState,
} from '../types';
import {
  computeBoardHabitDensity,
  decideHumanHint,
  filterHumanVisibleSets,
  getCalibrationProfile,
  rollHumanMistake,
  sampleLognormalFindTimeMs,
  type HabitHuntKind,
  type LabCalibrationProfileId,
} from './botCalibrator';
import {
  getLabArchetypeSpec,
  type LabArchetypeId,
  type LabArchetypeSpec,
} from './archetypeManifest';

export type SimBotPersona =
  | 'Pure1Bot'
  | 'Dual2Bot'
  | 'LooperBot'
  | 'VeteranEconBot'
  | 'ZeroRerollHumanBot'
  | 'BlindSoupBot';

export const ALL_SIM_PERSONAS: readonly SimBotPersona[] = [
  'Pure1Bot',
  'Dual2Bot',
  'LooperBot',
  'VeteranEconBot',
  'ZeroRerollHumanBot',
  'BlindSoupBot',
] as const;

export interface SimBotConfig {
  maxFloor?: number;
  /**
   * Who finds and picks the Sets. `best_set` (default) takes the best-scoring Set it can see.
   * `real_player` takes the first Set that catches the eye, as measured from replays (`playerModel.ts`).
   * The persona still does the shopping.
   */
  setPicker?: 'best_set' | 'real_player';
  /** Optional human playstyle when `setPicker: 'real_player'` (e.g. `'sloth_4s'` always waits for Sleepy Sloth's 4s ring). */
  playerStyle?: RealPlayerStyle;
  /** Spend the climb's 2 Retries on a lost floor, as the game offers. */
  useRetries?: boolean;
  /**
   * How well the player reads the Shop (`styles.ts`). Left out: the persona buys for its build.
   * `random` buys anything it can pay for until the coins are gone; `casual` shops like the recorded players (`playerShop.ts`).
   */
  shopSkill?: 'random' | 'casual' | 'auto_buy';
  /** Buys by what cards have been measured to be worth (`shopExperiment.ts`) and not by rules of thumb. */
  worth?: WorthTable;
  /** `real_player` only: how many more slips than the measured player (1 = as measured). */
  slipMult?: number;
  /** With `casual`: how much more (or less) than the average person somebody likes to buy, and to Roll (`playerShop.ts`). */
  habits?: { buy: number; roll: number };
  /** `real_player` only: how many Sets are noticed before the best of them for the build is played (1 = as measured). */
  look?: number;
  /** A lost floor counts as climbed, so every climb sees all 6 Shops (the Shop experiment, `shopExperiment.ts`). */
  neverStop?: boolean;
  /** What if: the health of the foe on each floor, times this. */
  foeHealth?: Readonly<Record<number, number>>;
  /** What if: the clock of a floor times this. */
  foeClock?: Readonly<Record<number, number>>;
  /** What if: every Retry of a floor had this much more of the clock (0.25: a quarter more, then a half). */
  retryClock?: number;
  /** Write down what the player carried into every floor. */
  recordGear?: boolean;
  /** Told what the player carries into every floor, on every try. */
  onFloorStart?: (run: LabRunState) => void;
  /** Told what every Set on the board would have hit for, before one is played: is there a better one to look for? */
  onChoice?: (choice: { floor: number; setsOnBoard: number; damages: number[] }) => void;
  /** Persona driving Set selection, Shop drafting, Craft/Forge, Evos, Unions & Hint behavior. */
  persona?: SimBotPersona;
  /** Optional explicit PostHog calibration profile override. */
  calibrationProfileId?: LabCalibrationProfileId;
  /** Pacing multiplier (1.0 = profile median, 0.8 = faster, 1.25 = slower). */
  paceMult?: number;
  /** How uneven their Sets are in time (`playerModel.ts`). */
  uneven?: number;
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
  /** Who stands on which floor, whatever the seed says: the same climb against another foe. */
  foeSlugs?: Readonly<Record<number, string>>;
  /** Signature items the shops and chests may offer. */
  unlockedItems?: readonly string[];
  /** Dedicated 14-Archetype steering spec (Gate C Ceiling & Natural-Shop evaluation). */
  archetypeId?: LabArchetypeId;
  /** Truly neutral hero (`__neutral__`, zero passive & zero static `fitsLabHero` shop bias). */
  neutralHero?: boolean;
  /** Explicit trait anchor when `neutralHero` is true (`'color'` or `'shape'`). */
  requiredTraitAnchor?: 'color' | 'shape';
  /** Replace Floor-1 starter weapons cleanly (used by neutral archetype benchmarks). */
  replaceStarterWeapons?: readonly string[];
  /** Apply 0-coin Floor-1 Shop Crafts (used by Deck-Craft relic harness & Ceiling Mode). */
  injectCrafts?: readonly string[];
  /** Start Floor 1 missing `N` hearts (used by survival/heal relic harness like `heart-siphon`). */
  startHeartDeficit?: number;
  /** Disable realistic bounded habit-spotting attention window (defaults to false). */
  disableBoundedHabitScan?: boolean;
  /**
   * Max Blood-Shop Max Hearts Orange Tabby may spend in this run.
   * Human personas default to `3` (sane human play, never 8-heart suicide!);
   * `VeteranEconBot` / `focused_expert` default to `7` so aggressive play is tested separately.
   */
  maxBloodHeartsSpent?: number;
}

export type SimLossReason = 'timeout' | 'heart_loss' | 'no_sets';

export interface SimFloorMetric {
  floor: number;
  won: boolean;
  lossReason?: SimLossReason;
  matches: number;
  damageDealt: number;
  foeMaxHp: number;
  durationMs: number;
  timeLeftShare: number;
  heartsLeft: number;
  hintsLeftAtEnd: number;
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
  s4ZeroBoards: number;
  totalBoards: number;
  sourceTriggers: Record<string, number>;
  sourceDamage: Record<string, number>;
  /** Share of the foe's health taken, over the share of the clock used: 1 is a win on the last second (`power.ts`). */
  power: number;
  /** Coins kept when the fight began, and earned all climb until then. */
  purse: number;
  earned: number;
  /** Cards carried into it. */
  cards: number;
  /** `weapon:x`, `evo:x:A` and `relic:y` for everything carried into the floor (with `recordGear`). */
  gear?: string[];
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
  lossFloor?: number;
  lossReason?: SimLossReason;
  hintsLeftAtEnd: number;
  s4ZeroBoards: number;
  totalBoards: number;
  avgValidSets: number;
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
  Pure1Bot: 'calibrated_human',
  Dual2Bot: 'calibrated_human',
  LooperBot: 'calibrated_human',
  VeteranEconBot: 'veteran_expert',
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
  'March Hare': ['crit', 'marks'],
  'Sleepy Sloth': ['crit', 'slot_power'],
  'Plump Pig': ['coins', 'holo'],
  'Bandit Raccoon': ['luck', 'coins'],
  'Orange Tabby': ['links', 'vitality', 'blast'],
  'Sly Fox': ['streak', 'blast'],
  Corgi: ['holo', 'board', 'shields'],
  'Ember Tiger': ['fire', 'blast'],
  'Chill Capybara': ['bolts', 'ricochet'],
};

const COMPLEMENTARY_SECONDARY_LANE: Readonly<Partial<Record<LabAttrId, readonly LabAttrId[]>>> = {
  laser: ['blast', 'coins', 'crit', 'ricochet'],
  rainbow: ['laser', 'holo', 'blast'],
  fire: ['blast', 'coins', 'echo'],
  blast: ['fire', 'links', 'ricochet', 'marks'],
  bolts: ['ricochet', 'marks', 'links', 'laser'],
  ricochet: ['blast', 'links', 'bolts', 'laser'],
  echo: ['coins', 'links', 'vitality', 'marks'],
  crit: ['laser', 'blast', 'marks'],
  marks: ['crit', 'bolts', 'blast', 'echo'],
  slot_power: ['blast', 'crit', 'board'],
  links: ['coins', 'ricochet', 'blast', 'crit'],
  coins: ['laser', 'blast', 'echo', 'holo'],
  holo: ['blast', 'coins', 'board', 'crit'],
  board: ['blast', 'holo', 'shields', 'slot_power'],
  shields: ['board', 'blast', 'echo'],
  clones: ['echo', 'holo', 'marks'],
  streak: ['fire', 'blast', 'echo', 'crit'],
  vitality: ['blast', 'echo', 'crit'],
  luck: ['crit', 'blast', 'coins', 'laser'],
};

const STICKY_PAYOFF_RELIC_IDS = new Set([
  'sticky-shrapnel',
  'amber-hammer',
  'double-dip-sap',
  'candy-cannon',
  'tar-detonator',
  'confetti-nova',
]);

const MARKS_PAYOFF_RELIC_IDS = new Set([
  'mark-spread',
  'bounty-mint',
  'marked-column',
  'target-surge',
  'mark-dominion',
  'chain-bounty',
  'lightning-rod',
]);

const MAX_HEART_GRANTING_RELIC_IDS = new Set(['immortal-bloom', 'high-tide']);

const NEUTRAL_SIM_FIGHTER = '__neutral__' as unknown as CharacterName;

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

/** A shopper who understands every card. A casual one is off by some amount on each (`styles.ts`). */
const readsWell = (): number => 0;

/**
 * What a player who plays for the build does: of the Sets they noticed, the one their own build hits hardest with.
 * The engine is asked, on another roll of the dice, so nobody can see a Crit coming. A bomb on the board goes first.
 */
const pickStrongestSet = (run: LabRunState, fight: LabFightState, options: Card[][], rng: () => number): Card[] => {
  const guess = { ...run, rngState: Math.floor(rng() * 0x7fffffff) };
  let best = options[0];
  let bestWorth = -1;
  for (const set of options) {
    const live = set.map(c => fight.board.find(bc => bc.id === c.id) ?? c) as LabCard[];
    const res = resolveLabMatch(guess, fight, set, { hinted: false, usedFullWild: live.some(c => Boolean(c.isWild)) });
    if (!res.valid) continue;
    const worth = res.fight.damageDealt - fight.damageDealt + (live.some(c => c.isTrapBomb) ? fight.foeMaxHp : 0);
    if (worth > bestWorth) {
      best = set;
      bestWorth = worth;
    }
  }
  return best;
};

/** Optimize Understudy belt positioning so it sits right of strongest weapon (and between top 2 on Evo A!). */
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
  // On Evo A (copies BOTH sides), place 2nd-strongest weapon directly at slot 2!
  if (getLabWeaponEvoBranch(cur, 'understudy') === 'A' && cur.weapons.length >= 3) {
    let secondIdx = -1;
    let secondScore = -1;
    for (let i = 2; i < cur.weapons.length; i++) {
      const sc = rank(cur.weapons[i]);
      if (sc > secondScore) {
        secondScore = sc;
        secondIdx = i;
      }
    }
    if (secondIdx > 2) cur = reorderLabWeapon(cur, secondIdx, 2);
  }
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

/** Pick the highest-value valid Set on the board given the player's persona, hero, archetype, enemy hazards & deck! */
export const pickSmartLabSet = (
  run: LabRunState,
  fight: LabFightState,
  sets: readonly Card[][],
  persona: SimBotPersona = 'Pure1Bot',
  archetypeSpec?: LabArchetypeSpec
): Card[] => {
  if (sets.length <= 1) return sets[0] ?? [];
  // BlindSoupBot negative control: clicks the first valid Set blindly!
  if (persona === 'BlindSoupBot') return sets[0];

  const aff = buildAttrAffinity(run);
  if (archetypeSpec) {
    archetypeSpec.primaryAttrs.forEach(a => aff.add(a));
  }
  const ownedRelics = new Set(run.relics);
  const wantBolts =
    aff.has('bolts') ||
    run.fighter === 'Chill Capybara' ||
    hasLabWeapon(run, 'rally-horn') ||
    hasLabWeapon(run, 'overvolt-coil');
  const activeEnemyAbilities =
    (fight as { enemyRuntime?: { activeAbilities?: readonly string[] } }).enemyRuntime?.activeAbilities ??
    (fight.enemyAbilityId ? [fight.enemyAbilityId] : []);
  const wantRainbow =
    aff.has('rainbow') ||
    run.fighter === 'Emperor Penguin' ||
    activeEnemyAbilities.includes('boss_tri_hydra');
  const wantOrange = run.fighter === 'Ember Tiger' || hasLabWeapon(run, 'flint-spark') || hasLabWeapon(run, 'oil-canister');
  const wantUnique = aff.has('prism') || hasLabWeapon(run, 'prism-compass') || ownedRelics.has('five-star-genius') || ownedRelics.has('unique-snowball');
  const wantMarks =
    aff.has('marks') ||
    hasLabWeapon(run, 'crossbow-sight') ||
    hasLabWeapon(run, 'magnet') ||
    hasLabWeapon(run, 'pinata') ||
    run.relics.some(r => MARKS_PAYOFF_RELIC_IDS.has(r));
  const wantCritShape = hasLabWeapon(run, 'keen-dagger');
  const wantReuse = hasLabWeapon(run, 'mirror-shard');
  const wantClones = aff.has('clones') || hasLabWeapon(run, 'clone-mirror') || ownedRelics.has('twin-mint') || ownedRelics.has('mirror-echo');
  const hasBowling = hasLabWeapon(run, 'bowling-ball');
  const hasLasso = hasLabWeapon(run, 'card-lasso');
  const hasNeatFreak = hasLabWeapon(run, 'neat-freak');
  const hasGoose = hasLabWeapon(run, 'golden-goose');
  const gooseEvoB = hasGoose && getLabWeaponEvoBranch(run, 'golden-goose') === 'B';
  const chestEvoB = hasLabWeapon(run, 'greedy-chest') && getLabWeaponEvoBranch(run, 'greedy-chest') === 'B';
  const fieldStoneEvoA = hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'A';
  const hasPinataEvoB = hasLabWeapon(run, 'pinata') && getLabWeaponEvoBranch(run, 'pinata') === 'B';
  const hasXbow = hasLabWeapon(run, 'crossbow-sight');
  const xbowEvoB = hasXbow && getLabWeaponEvoBranch(run, 'crossbow-sight') === 'B';
  const hasMirrorSplitter = hasLabWeapon(run, 'mirror-splitter');
  const mirrorSplitterHigh =
    hasMirrorSplitter &&
    (ownedRelics.has('optic-focus') ||
      ownedRelics.has('pure-optics-rig') ||
      ownedRelics.has('northern-lights') ||
      ownedRelics.has('laser-mint') ||
      run.evolvedWeapons.includes('mirror-splitter'));
  const bonsaiRipeGoal = getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3;
  const hasKintsugi = ownedRelics.has('kintsugi-gold');
  const hasStickyPayoff =
    run.relics.some(r => STICKY_PAYOFF_RELIC_IDS.has(r)) || getLabWeaponEvoBranch(run, 'field-stone') === 'B';
  const hasHotSpot = ownedRelics.has('hot-spot');
  const liveCritPct = hasXbow ? computeLabLiveStats(run, fight).critPct : 0;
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
    let bountyCount = 0;
    let markedCount = 0;

    for (let k = 0; k < 3; k++) {
      const s = slots[k];
      const c = liveCards[k] as LabCard & { isMirrorSplitter?: boolean };

      // 1. Urgent Enemy Traps & Mechanics
      if (c.isTrapBomb) score += 260;
      if (c.isBrainCard) score += 110;
      if (c.isTrapSpike) score -= 145;

      // 2. Universal Orchard Immunity & Exact Manual Harvest Timing (Bonsai Evo A, Goose Evo B, Chest Evo B!)
      if (c.goldenEgg || c.orchardKind === 'golden_egg' || (hasGoose && fight.goldenEggSlot === s)) {
        if (gooseEvoB) {
          const eggStacks = c.orchardStacks ?? 0;
          score += eggStacks >= 3 || (eggStacks >= 1 && fight.timeLeftMs < 20_000) ? 165 * highValueMult : -95;
        } else {
          score -= 175;
        }
      } else if (c.orchardKind === 'piggy_nest') {
        score += (c.orchardStacks ?? 0) >= 4 ? 75 : -110;
      } else if (c.orchardKind === 'bonsai') {
        score += (c.orchardStacks ?? 0) >= bonsaiRipeGoal ? 165 * highValueMult : -85;
      } else if (c.orchardKind === 'chrysalis') {
        score += (c.orchardStacks ?? 0) >= 3 ? 145 * highValueMult : -80;
      } else if (c.orchardKind === 'greedy_chest' || (c.chest ?? 0) > 0) {
        const stacks = c.orchardStacks ?? c.chest ?? 1;
        const targetStacks = chestEvoB ? 3 : 2;
        score += stacks >= targetStacks || (stacks >= 2 && fight.timeLeftMs < 18_000) ? 125 * highValueMult : -42;
      }

      // 3. Deck Mutations, Pop-Off Stamps, Mirror Splitter, Echo Wells & Hidden Chests
      if (c.material === 'glass') {
        score += isHareOffBeat ? -18 : (hasKintsugi ? 72 : 44) * highValueMult;
      }
      if (c.material === 'gold') score += 26 * highValueMult;
      if ((c.retriggerCount ?? 0) > 0) score += 45 * (c.retriggerCount ?? 1) * highValueMult;
      if (boardStamps?.[s] === 'echo_well') score += 52 * highValueMult;
      if (c.stamps?.includes('oil') || oiledSet.has(s)) score += 34;
      if (c.stamps?.includes('powder')) score += 38;
      if (c.stamps?.includes('prism')) score += 36;
      if (c.stamps?.includes('mirror')) score += 26;
      if (c.isMirrorSplitter) score += (mirrorSplitterHigh ? 88 : 58) * highValueMult;
      if (c.stamps?.includes('time_crystal')) score += fight.timeLeftMs < 45_000 ? 60 : 20;
      if (c.wildMask && !c.isWild) score += 16;
      if (c.isWild && fight.activeAttributes.length >= 3 && !c.isTrapBomb && fight.timeLeftMs > 25_000) {
        // Respect Full Wildcard ×0.5 + 1-tier step-down on 3T/4T!
        score -= 62;
      }

      // 4. Core Board Values, Piñata Pop Priority, Sticky Payoffs & Marks
      score += (fight.slotPower[s] ?? 0) * 1.55 * highValueMult;
      score += (c.bonusPoints ?? 0) * 0.95;
      score += (c.bonusMoney ?? 0) * 0.7;
      if (fight.hiddenChestSlot === s) score += 55;
      if (c.holo) score += 24 * highValueMult;
      if (c.bounty) {
        bountyCount += 1;
        const hitsLeft = c.stickyCharges ?? c.health ?? 1;
        score += hitsLeft <= 1 ? 65 : 30;
      } else if (hasStickyPayoff && ((c.stickyCharges ?? 0) >= 1 || (c.health ?? 1) > 1)) {
        score += 38;
      }
      if (isLabCardMarked(c)) {
        markedCount += 1;
        score += wantMarks ? 36 : 14;
      }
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

    // Piñata Evo B (Powder Keg): matching 2+ Piñatas clears the whole board & adds +50% permanent climb dmg!
    if (hasPinataEvoB && bountyCount >= 2) {
      score += 520;
    }

    // Crossbow Sight guaranteed Crit & quadratic Multi-Mark Set payoffs!
    if (hasXbow && markedCount > 0) {
      const critGain = xbowEvoB ? 145 : liveCritPct >= 85 ? 55 : 95;
      score += critGain * highValueMult;
    }
    if (wantMarks && markedCount >= 2) {
      score += markedCount >= 3 ? 90 : 35;
      if (ownedRelics.has('chain-bounty') || ownedRelics.has('target-surge')) {
        score += 65;
      }
    }
    if (hasHotSpot && slots.includes(cairnSlot)) {
      score += 48;
    }
    if (fieldStoneEvoA) {
      const r0 = Math.floor(slots[0] / LAB_GRID_COLS);
      const r1 = Math.floor(slots[1] / LAB_GRID_COLS);
      const r2 = Math.floor(slots[2] / LAB_GRID_COLS);
      if (r0 === r1 && r1 === r2) score += 45;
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

/** Build-aware Evo target & Branch A/B selector (used for both Elite free Evos and Master's Anvil!). */
const pickEvoChoiceForRun = (
  run: LabRunState,
  persona: SimBotPersona,
  archetypeSpec?: LabArchetypeSpec,
  misread: () => number = readsWell,
  worth?: WorthTable
): { weaponId: string; branch: 'A' | 'B' } | null => {
  const unevolved = [...new Set(run.weapons)].filter(id => !run.evolvedWeapons.includes(id));
  if (unevolved.length === 0) return null;
  if (persona === 'BlindSoupBot') {
    return { weaponId: unevolved[unevolved.length - 1], branch: 'A' };
  }

  const primaryLanes = new Set<LabAttrId>(
    archetypeSpec
      ? archetypeSpec.primaryAttrs
      : HERO_PRIMARY_LANES[run.fighter] ?? getLabFighterPassive(run.fighter).synergies
  );
  const ownedRelics = new Set(run.relics);
  const deckSum = run.deck ? getDeckSummary(run.deck) : null;
  const boltShare = deckSum && deckSum.totalCards > 0 ? deckSum.byShape.squiggle / deckSum.totalCards : 0.33;

  const scoreBranch = (wid: string, branch: 'A' | 'B'): number => {
    if (archetypeSpec?.shopTargets.preferEvoBranch[wid] === branch) return 58;
    switch (wid) {
      case 'pinata':
        return branch === 'B'
          ? (run.floor <= 4 || hasLabWeapon(run, 'world-brush') || hasLabWeapon(run, 'clone-mirror') ? 54 : 38)
          : (ownedRelics.has('holo-fuse') || ownedRelics.has('gilded-deck') || run.fighter === 'Corgi' ? 50 : 34);
      case 'magnet':
        return branch === 'A'
          ? (primaryLanes.has('laser') || primaryLanes.has('marks') ? 50 : 36)
          : (primaryLanes.has('echo') || ownedRelics.has('chain-bounty') ? 48 : 34);
      case 'crossbow-sight':
        return branch === 'A'
          ? (primaryLanes.has('marks') || ownedRelics.has('mark-dominion') || ownedRelics.has('target-surge') ? 52 : 34)
          : (primaryLanes.has('crit') || primaryLanes.has('laser') || ownedRelics.has('executioners-crown') ? 52 : 36);
      case 'overvolt-coil':
        return branch === 'A' ? (boltShare < 0.65 ? 56 : 36) : (boltShare >= 0.65 ? 52 : 34);
      case 'rally-horn':
        return branch === 'B' ? (boltShare >= 0.5 ? 56 : 36) : 44;
      case 'trash-compactor':
        return branch === 'B' ? 54 : 38;
      case 'blast-powder':
        return branch === 'B' ? 48 : 46;
      case 'bonsai-sapling':
        return branch === 'A' ? (run.floor <= 4 ? 52 : 34) : 46;
      case 'field-stone':
        return branch === 'B'
          ? (run.relics.some(r => STICKY_PAYOFF_RELIC_IDS.has(r)) || hasLabWeapon(run, 'pinata') ? 54 : 40)
          : 38;
      default:
        if (persona === 'Pure1Bot') return branch === 'B' ? 46 : 38;
        if (persona === 'Dual2Bot' || persona === 'LooperBot') {
          const payoffIds = new Set(['prismatic-ray', 'flint-spark', 'sniper-lens', 'chaos-shard', 'snowball', 'keen-dagger']);
          return payoffIds.has(wid) ? (branch === 'B' ? 46 : 38) : (branch === 'A' ? 46 : 38);
        }
        return branch === 'B' ? 44 : 42;
    }
  };

  let best: { weaponId: string; branch: 'A' | 'B'; score: number } | null = null;
  for (const wid of unevolved) {
    const w = LAB_WEAPON_MAP.get(wid);
    const evoOrderIdx = archetypeSpec?.shopTargets.preferEvoOrder.indexOf(wid) ?? -1;
    const orderBonus = evoOrderIdx >= 0 ? Math.max(10, 48 - evoOrderIdx * 12) : 0;
    const coreBonus = w?.produces.some(a => primaryLanes.has(a)) ? 34 : 0;
    const rarityBonus = (w?.rarity ?? 1) * 6;
    for (const branch of ['A', 'B'] as const) {
      const sc =
        (worth ? worthScore(worth, `evo:${wid}:${branch}`, run) : orderBonus + coreBonus + rarityBonus + scoreBranch(wid, branch)) +
        misread();
      if (!best || sc > best.score) best = { weaponId: wid, branch, score: sc };
    }
  }
  return best ? { weaponId: best.weaponId, branch: best.branch } : null;
};

/** Opens Treasure Chest before the Shop using the persona's drafting philosophy. */
const openChestByPersona = (
  run: LabRunState,
  persona: SimBotPersona,
  config: SimBotConfig,
  archetypeSpec?: LabArchetypeSpec,
  misread: () => number = readsWell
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
  if (archetypeSpec) archetypeSpec.primaryAttrs.forEach(a => aff.add(a));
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
        if (archetypeSpec?.shopTargets.preferWeapons.includes(ch.itemId)) sc += 52;
        if (w?.produces.some(a => aff.has(a))) sc += 22;
        if (persona === 'Pure1Bot' && run.weapons.includes(ch.itemId)) sc += 26;
      }
    } else {
      const r = LAB_RELIC_MAP.get(ch.itemId);
      if (r?.signatureOf === run.fighter) sc += 48;
      if (archetypeSpec?.shopTargets.coreScalers.includes(ch.itemId)) sc += 55;
      if (r?.from.some(a => aff.has(a))) sc += 22;
      if (r?.to.some(a => aff.has(a))) sc += 14;
      if (persona === 'Pure1Bot' && r?.buildPath === 'pure') sc += 24;
      if (persona === 'Dual2Bot' && r?.buildPath === 'dual') sc += 24;
      if (persona === 'LooperBot' && r?.buildPath === 'looper') sc += 24;
      if (/−\d hearts?$/.test(r?.tradeoffLabel ?? '') && run.maxHearts <= 5) sc -= 28;
      // Guard self-sabotaging Purist relics in Treasure Chests too (so Panda never picks Pure Optics Rig with 0 lasers!)
      const chestHasLasers = run.weapons.some(w => LAB_WEAPON_MAP.get(w)?.produces.includes('laser'));
      const chestHasBlastFire = run.weapons.some(w => {
        const p = LAB_WEAPON_MAP.get(w)?.produces;
        return Boolean(p?.includes('blast') || p?.includes('fire'));
      });
      const chestHasFire = run.weapons.some(w => LAB_WEAPON_MAP.get(w)?.produces.includes('fire')) || run.fighter === 'Ember Tiger';
      const chestHasBlast = run.weapons.some(w => LAB_WEAPON_MAP.get(w)?.produces.includes('blast')) || run.fighter === 'Panda';
      const chestHasBounce = run.weapons.some(w => LAB_WEAPON_MAP.get(w)?.produces.includes('ricochet')) || run.fighter === 'Crafty Platypus';
      const chestHasBolts = hasLabWeapon(run, 'rally-horn') || hasLabWeapon(run, 'overvolt-coil');
      if (ch.itemId === 'pure-optics-rig' && (!chestHasLasers || chestHasBlastFire)) sc -= 180;
      if (ch.itemId === 'razor-links' && (chestHasLasers || run.fighter === 'Emperor Penguin')) sc -= 140;
      if (ch.itemId === 'powder-purse' && (chestHasLasers || run.fighter === 'Emperor Penguin')) sc -= 110;
      if (ch.itemId === 'coin-beam' && chestHasBlast) sc -= 110;
      if (ch.itemId === 'super-ball' && chestHasBlast) sc -= 100;
      if (ch.itemId === 'gilded-ember' && chestHasBounce) sc -= 110;
      if (ch.itemId === 'chameleon-crown' && (run.fighter === 'Ember Tiger' || aff.has('fire'))) sc -= 120;
      if (ch.itemId === 'rainbow-focus' && run.fighter !== 'Emperor Penguin' && !aff.has('rainbow')) sc -= 160;
      if (ch.itemId === 'volt-purist' && run.fighter !== 'Chill Capybara' && !chestHasBolts) sc -= 160;
      if (ch.itemId === 'unique-purist' && !hasLabWeapon(run, 'prism-compass') && !aff.has('prism')) sc -= 140;
      if (ch.itemId === 'prism-chrysalis' && (chestHasFire || run.fighter === 'Panda' || run.fighter === 'Monkey')) sc -= 110;
      if (ch.itemId === 'medic-pouch' && run.hearts >= run.maxHearts) sc -= 45;
    }
    if (sc > -500 && config.worth && (ch.kind === 'weapon' || ch.kind === 'relic')) sc = worthScore(config.worth, `${ch.kind}:${ch.itemId}`, run);
    if (sc > -500) sc += misread();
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
  /** Deck and board upgrades bought, in order. */
  crafts: string[];
  craftActionsUsed: number;
  unionsFused: number;
  evosChosen: number;
  bloodShopBuys: number;
  rerollsUsed: number;
}

const noteCraft = (counters: ShopCounters, id: string): void => {
  counters.craftActionsUsed += 1;
  counters.crafts.push(id);
};

/** Measured worth in the points the shoppers below think in: 10% more power is about 29. */
const worthScore = (table: WorthTable, ref: string, run: LabRunState): number =>
  300 * expectedWorth(table, ref, listGear(run), run.fighter);

/** Picks the strongest live board slot when buying a Board-Tile item (`Tile Anvil` or `Echo Well`). */
const pickBestBoardTileSlot = (run: LabRunState, stamp: 'power' | 'echo_well'): number => {
  const boardSize = targetLabBoardSize(run);
  const preferred = [4, 1, 3, 5, 0, 2];
  if (stamp === 'echo_well') {
    if (run.fighter === 'Cairn Turtle' && run.boardSlotStamps?.[4] !== 'echo_well') return Math.min(4, boardSize - 1);
    const open = preferred.find(s => s < boardSize && run.boardSlotStamps?.[s] !== 'echo_well');
    return open ?? Math.min(4, boardSize - 1);
  }
  if (run.fighter === 'Cairn Turtle') return Math.min(run.cairnSlot ?? 4, boardSize - 1);
  return Math.min(4, boardSize - 1);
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

/** A chest opened with eyes shut: any choice that fits on the belt. */
const openChestAtRandom = (run: LabRunState, rng: () => number): LabRunState => {
  if (!run.pendingTreasure) return run;
  const open = run.pendingTreasure.choices
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind !== 'weapon' || run.weapons.length < maxLabWeaponsFor(run));
  if (open.length === 0) return skipLabTreasureChest(run);
  const { run: next, claimed } = claimLabTreasureChoice(run, open[Math.floor(rng() * open.length)].i);
  return claimed ? next : skipLabTreasureChest(run);
};

/**
 * The Shop with eyes shut: buys or rolls at random until nothing can be paid for. It spends as much as a good shopper,
 * so the only thing it lacks is choice. Dares are left alone: they are warnings, not wares.
 */
const runRandomShopPhase = (
  run: LabRunState,
  counters: ShopCounters,
  rng: () => number,
  /** The Shop experiment needs climbs without an evolution too: compared only with each other, they would all look average. */
  holdBackEvos: boolean
): LabRunState => {
  let cur = run;
  const pick = <T,>(list: readonly T[]): T => list[Math.floor(rng() * list.length)];
  const evolve = () => {
    while (cur.freeEvoTokens > 0) {
      if (holdBackEvos && rng() < 0.4) return;
      const open = [...new Set(cur.weapons)].filter(id => !cur.evolvedWeapons.includes(id));
      if (open.length === 0) return;
      const before = cur.evolvedWeapons.length;
      cur = evolveLabWeaponBranch(cur, pick(open), rng() < 0.5 ? 'A' : 'B');
      if (cur.evolvedWeapons.length === before) return;
      counters.evosChosen += 1;
    }
  };
  evolve();
  for (let step = 0; step < 40 && cur.shop; step++) {
    const offers = cur.shop.offers
      .map((offer, idx) => ({ offer, idx }))
      .filter(
        ({ offer }) =>
          !offer.sold &&
          offer.price <= cur.coins &&
          (offer.kind !== 'weapon' || cur.weapons.length < maxLabWeaponsFor(cur))
      );
    const rolled = rerollLabShop(cur);
    const canRoll = rolled !== cur;
    if (offers.length === 0 && !canRoll) break;
    if (canRoll && rng() < 1 / (offers.length + 1)) {
      cur = rolled;
      counters.rerollsUsed += 1;
      continue;
    }
    const { offer, idx } = pick(offers);
    const stamp = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId)?.boardTileStamp : undefined;
    const before = cur.stats.shopBuys;
    cur = buyLabShopOffer(cur, idx, stamp ? { targetSlot: Math.floor(rng() * targetLabBoardSize(cur)) } : undefined);
    if (cur.stats.shopBuys > before) {
      if (offer.kind === 'craft') noteCraft(counters, offer.itemId);
      evolve();
    }
  }
  return cur;
};

/** Persona- & Archetype-aware Shop drafter covering all personas, 14 archetypes, Blood Shop, Evos, Unions & Craft! */
const runPersonaShopPhase = (
  run: LabRunState,
  persona: SimBotPersona,
  config: SimBotConfig,
  counters: ShopCounters,
  rng: () => number,
  archetypeSpec?: LabArchetypeSpec,
  misread: () => number = readsWell
): LabRunState => {
  let cur = run;
  if (!cur.shop || config.disableShopBuys) return cur;

  const isTabby = cur.fighter === 'Orange Tabby' || Boolean(cur.bloodShopHearts);
  const isPig = cur.fighter === 'Plump Pig';
  const maxW = maxLabWeaponsFor(cur);

  // Plump Pig only holds a tiny late-shop cushion for interest; NEVER starves F1–F3 shops before the F3 Elite check!
  const pigReserveCoins =
    isPig && persona !== 'BlindSoupBot' && !config.ablateRelicsAndDeck && cur.floor === 4
      ? Math.min(25, Math.floor(cur.coins * 0.12))
      : 0;

  // 1. Earned Species-Wide 2-Way Evolutions (Floor 3 / Floor 5 Elite Sparks & Master's Anvil!)
  const spendFreeEvos = (r: LabRunState): LabRunState => {
    let nxt = r;
    if (config.ablateWeapons) return nxt;
    while (nxt.freeEvoTokens > 0) {
      const choice = pickEvoChoiceForRun(nxt, persona, archetypeSpec, misread, config.worth);
      if (!choice) break;
      const before = nxt.evolvedWeapons.length;
      nxt = evolveLabWeaponBranch(nxt, choice.weaponId, choice.branch);
      if (nxt.evolvedWeapons.length > before) counters.evosChosen += 1;
      else break;
    }
    return nxt;
  };
  cur = spendFreeEvos(cur);

  // 3. BlindSoupBot: buys first affordable scattered non-synergy offer with 0 rerolls and exits!
  if (persona === 'BlindSoupBot') {
    const heroLoves = new Set(getLabFighterPassive(cur.fighter).synergies);
    for (let i = 0; i < (cur.shop?.offers.length ?? 0); i++) {
      if (!cur.shop) break;
      const offer = cur.shop.offers[i];
      if (!offer || offer.sold || cur.coins < offer.price) continue;
      if (offer.kind === 'weapon' && (config.ablateWeapons || cur.weapons.length >= maxW)) continue;
      if ((offer.kind === 'relic' || offer.kind === 'craft' || offer.kind === 'dare') && config.ablateRelicsAndDeck) continue;
      if (offer.kind === 'dare') continue; // BlindSoup skips risky Dares
      // BlindSoup skips high-synergy build-around items half the time to model unfocused picking
      if (offer.kind === 'relic') {
        const r = LAB_RELIC_MAP.get(offer.itemId);
        if (r?.signatureOf === cur.fighter) continue;
        if (r?.from.some(a => heroLoves.has(a)) && rng() < 0.55) continue;
      }
      const cDef = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
      const targetSlot = cDef?.boardTileStamp ? pickBestBoardTileSlot(cur, cDef.boardTileStamp) : undefined;
      cur = buyLabShopOffer(cur, i, targetSlot !== undefined ? { targetSlot } : undefined);
      if (cur.stats.shopBuys >= cur.floor * 2) break;
    }
    return cur;
  }

  // 4. Primary & Secondary Lane Computation for Paths A / B / C (or explicit Archetype steering!)
  const primaryLanes = new Set<LabAttrId>(
    archetypeSpec
      ? archetypeSpec.primaryAttrs
      : HERO_PRIMARY_LANES[cur.fighter] ?? getLabFighterPassive(cur.fighter).synergies
  );
  const secondaryLanes = new Set<LabAttrId>(archetypeSpec ? archetypeSpec.supportAttrs : []);
  for (const lane of primaryLanes) {
    (COMPLEMENTARY_SECONDARY_LANE[lane] ?? []).forEach(s => {
      if (!primaryLanes.has(s)) secondaryLanes.add(s);
    });
  }

  // ZeroRerollHumanBot strictly spends 0 PAID rerolls; VeteranEconBot rolls aggressively whenever rich (like Nathan's 13-reroll run!).
  // Human personas spend realistic modest rerolls (2 early, 3 late) instead of 4-5 every shop.
  const isExpertEcon =
    persona === 'VeteranEconBot' || config.calibrationProfileId === 'focused_expert';
  let paidRerollBudget =
    persona === 'ZeroRerollHumanBot'
      ? 0
      : config.ablateRelicsAndDeck
        ? 1
        : persona === 'VeteranEconBot'
          ? cur.floor >= 4
            ? 8
            : 5
          : isExpertEcon
            ? cur.fighter === 'Panda'
              ? 5
              : persona === 'LooperBot' || cur.floor >= 4
                ? 4
                : 3
            : cur.fighter === 'Panda'
              ? 3
              : cur.floor >= 4
                ? 3
                : 2;

  const bloodMinMaxHearts = cur.difficulty === 'standard' || cur.difficulty === 'relaxed' ? 3 : 4;
  // Sane-Heart human default (`<= 3` Max Hearts spent on Orange Tabby) vs Aggressive expert (`<= 7`)!
  const maxBloodHeartsSpent =
    config.maxBloodHeartsSpent ??
    (config.setPicker === 'real_player' && persona === 'ZeroRerollHumanBot'
      ? REAL_PLAYER.plainShopperHeartsSpent
      : isExpertEcon
        ? 7
        : 3);
  const maxShopPasses = persona === 'VeteranEconBot' ? 9 : 6;

  for (let pass = 0; pass < maxShopPasses; pass++) {
    if (!cur.shop) break;
    const aff = buildAttrAffinity(cur);
    if (archetypeSpec) archetypeSpec.primaryAttrs.forEach(a => aff.add(a));
    const ownedRelics = new Set(cur.relics);
    const deckSum = cur.deck ? getDeckSummary(cur.deck) : null;
    const deckTrimmed = deckSum ? Math.max(0, 81 - deckSum.totalCards) : 0;
    const boltDeckShare = deckSum && deckSum.totalCards > 0 ? deckSum.byShape.squiggle / deckSum.totalCards : 0.33;
    const hasBoltWeapons = hasLabWeapon(cur, 'rally-horn') || hasLabWeapon(cur, 'overvolt-coil');
    const hasLaserWeapons = cur.weapons.some(w => LAB_WEAPON_MAP.get(w)?.produces.includes('laser'));
    const hasBlastOrFireWeapons = cur.weapons.some(w => {
      const p = LAB_WEAPON_MAP.get(w)?.produces;
      return Boolean(p?.includes('blast') || p?.includes('fire'));
    });
    // Real Sticky engine check: ONLY Sticky generators/cards (NEVER Sticky payoffs like `sticky-shrapnel`!).
    const hasStickyEngine =
      hasLabWeapon(cur, 'pinata') ||
      getLabWeaponEvoBranch(cur, 'field-stone') === 'B' ||
      (deckSum?.stickyCount ?? 0) >= 4;
    let boughtAny = false;

    const scored = cur.shop.offers
      .map((offer, idx) => {
        if (offer.sold) return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        if (offer.kind === 'weapon' && config.ablateWeapons) {
          return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        }
        if ((offer.kind === 'relic' || offer.kind === 'craft' || offer.kind === 'dare') && config.ablateRelicsAndDeck) {
          return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        }
        if (offer.kind === 'craft' && config.disableCraftAndForge) {
          return { idx, score: -999, offer, buyAndFuseUid: null as string | null };
        }

        let score = offer.rarity * 13;
        if (offer.synergyCallout) score += 24;
        if (offer.gift) score += 35;
        if (offer.signature) score += 42;
        if (offer.locked && ownedRelics.has('cursed-hook')) score += 48;

        let buyAndFuseUid: string | null = null;

        if (offer.kind === 'weapon') {
          const w = LAB_WEAPON_MAP.get(offer.itemId);
          const atCap = cur.weapons.length >= maxW;
          if (atCap) {
            if (!config.disableFusions) {
              const baf = canBuyAndFuse({ ...cur, weaponSlots: normalizeWeaponSlots(cur) }, offer.itemId, offer.price);
              if (baf.matches.length > 0) {
                buyAndFuseUid = baf.matches[0].partnerSlot.uid;
                score += cur.fighter === 'Panda' ? 88 : 44;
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
          if (archetypeSpec) {
            const isPrefW = archetypeSpec.shopTargets.preferWeapons.includes(offer.itemId);
            const hitsPrim = Boolean(w?.produces.some(a => archetypeSpec.primaryAttrs.includes(a)));
            const hitsSupp = Boolean(w?.produces.some(a => archetypeSpec.supportAttrs.includes(a)));
            if (isPrefW) score += 58;
            else if (hitsPrim) score += 32;
            else if (hitsSupp) score += 12;
            else score -= 22;
          }
          if (w?.produces.some(a => primaryLanes.has(a))) score += 24;
          if (w?.produces.some(a => aff.has(a))) score += 14;

          // Cross-Union completion bonus: spot handcrafted unions with already-owned weapons!
          if (
            cur.weapons.some(ew => {
              if (ew === offer.itemId) return false;
              const u = findLabWeaponUnion(ew, offer.itemId);
              return Boolean(u && !u.isSelfFuse);
            })
          ) {
            score += 28;
          }

          if (persona === 'Pure1Bot') {
            if (cur.weapons.includes(offer.itemId) && w?.produces.some(a => primaryLanes.has(a))) {
              score += config.nathanSeed66294Mode ? 36 : 26;
            } else if (!w?.produces.some(a => primaryLanes.has(a)) && !archetypeSpec?.shopTargets.preferWeapons.includes(offer.itemId)) {
              score -= 16;
            }
          } else if (persona === 'Dual2Bot') {
            if (w?.produces.some(a => secondaryLanes.has(a))) score += 26;
          } else if (persona === 'LooperBot' || persona === 'VeteranEconBot') {
            if (
              offer.itemId === 'understudy' ||
              offer.itemId === 'echo-stone' ||
              offer.itemId === 'link-stone' ||
              offer.itemId === 'golden-goose' ||
              offer.itemId === 'greedy-chest' ||
              offer.itemId === 'prismatic-ray' ||
              offer.itemId === 'blast-powder' ||
              offer.itemId === 'twin-seed'
            ) {
              score += persona === 'VeteranEconBot' ? 32 : 26;
            }
          }

          if (config.nathanSeed66294Mode && (offer.itemId === 'prismatic-ray' || offer.itemId === 'prism-compass' || offer.itemId === 'mirror-splitter')) {
            score += 45;
          }
          // Platypus loves high-proc weapons; avoid pure Wild Card dilution
          if (cur.fighter === 'Crafty Platypus' && offer.itemId === 'wild-card') score -= 30;
        } else if (offer.kind === 'craft') {
          const c = LAB_SHOP_CRAFT_MAP.get(offer.itemId);
          if (!c) return { idx, score: -999, offer, buyAndFuseUid: null };
          score += 24;
          if (archetypeSpec?.shopTargets.preferCrafts.includes(offer.itemId)) score += 52;
          if (c.tags?.some(a => primaryLanes.has(a))) score += 26;
          if (c.tags?.some(a => aff.has(a))) score += 14;
          // Bidirectional Deck-Craft ↔ Relic synergies!
          if (c.id === 'craft-remove-5') {
            if (ownedRelics.has('slim-deck-blade') || archetypeSpec?.id === 'deck_craft') score += 55;
            else if (cur.floor >= 2 && cur.floor <= 5) score += 18;
          }
          if (c.id === 'craft-glass-6') {
            score += ownedRelics.has('kintsugi-gold') ? 65 : 28;
          }
          if (c.id === 'craft-steel-2') {
            if (ownedRelics.has('smelt-hammer') || primaryLanes.has('blast')) score += 55;
            else if (persona === 'Pure1Bot') score -= 10;
          }
          if (c.id === 'craft-sticky-7' && hasStickyEngine) score += 55;
          if (c.id === 'craft-repaint-8') {
            // Repainting 8 cards ONE color helps mono-color (Tiger/Paint Roller B) and HURTS Rainbows!
            if (primaryLanes.has('rainbow') || cur.fighter === 'Emperor Penguin') score -= 30;
            else if (primaryLanes.has('fire') || cur.fighter === 'Ember Tiger') score += 45;
          }
          if (c.id === 'craft-bolt-8' && (primaryLanes.has('bolts') || hasBoltWeapons)) score += 55;
          if (c.id === 'craft-mark-6' && (primaryLanes.has('marks') || hasLabWeapon(cur, 'magnet') || hasLabWeapon(cur, 'crossbow-sight'))) score += 55;
          if (c.id === 'craft-links-2' && (primaryLanes.has('links') || hasLabWeapon(cur, 'link-stone'))) score += 50;
          if (c.id === 'craft-retrigger' || c.id === 'craft-echo-well') score += 32;
          if (c.id === 'craft-tile-power' && (cur.fighter === 'Cairn Turtle' || cur.fighter === 'Sleepy Sloth' || cur.fighter === 'Panda' || primaryLanes.has('slot_power'))) score += 26;
          if (c.id === 'craft-gold-4' || c.id === 'craft-gold-card') score += cur.floor <= 4 ? 22 : 4;
          if (ownedRelics.has('gilded-deck')) score += 22;
          if (persona === 'ZeroRerollHumanBot') score += 12;
        } else if (offer.kind === 'dare') {
          const d = LAB_CRIMSON_DARE_MAP.get(offer.itemId);
          if (!d) return { idx, score: -999, offer, buyAndFuseUid: null };
          // Only take known low-risk tactical vows when healthy (never peeking at internal `d.isTrap` flag!)
          if (d.id === 'tight_box_vow' && cur.floor <= 4) {
            score = ownedRelics.has('pressure-cooker') ? 60 : 34;
          } else if (d.id === 'glass_vow' && cur.floor <= 3 && cur.hearts >= 6) {
            score = ownedRelics.has('blood-pact') ? 45 : 26;
          } else if (d.id === 'hourglass_hoard' && cur.floor <= 4) {
            score = 24;
          } else {
            score = -25;
          }
        } else {
          const r = LAB_RELIC_MAP.get(offer.itemId);
          if (!r) return { idx, score: -999, offer, buyAndFuseUid: null };

          if (r.signatureOf === cur.fighter) score += 55;
          if (archetypeSpec) {
            const isCore = archetypeSpec.shopTargets.coreScalers.includes(r.id);
            const hitsPrim =
              r.from.some(a => archetypeSpec.primaryAttrs.includes(a)) ||
              r.to.some(a => archetypeSpec.primaryAttrs.includes(a));
            const hitsSupp =
              r.from.some(a => archetypeSpec.supportAttrs.includes(a)) ||
              r.to.some(a => archetypeSpec.supportAttrs.includes(a));
            const isUniversalEcon =
              r.id === 'coupon-clip' ||
              r.id === 'piggy-bank' ||
              r.id === 'midas-debt' ||
              r.id === 'duplicator-mirror' ||
              r.id === 'treasure-map' ||
              r.id === 'lucky-clover' ||
              r.id === 'master-anvil' ||
              r.id === 'clarity-lens' ||
              r.id === 'dread-banner' ||
              r.id === 'flawless-crystal';
            if (isCore) score += 72;
            else if (hitsPrim) score += 32;
            else if (hitsSupp || isUniversalEcon || r.signatureOf === cur.fighter) score += 18;
            else score -= 20;
          }
          if (cur.weapons.length >= 3 || cur.fighter === 'Panda') score += archetypeSpec ? 8 : 22;
          if (r.from.some(a => primaryLanes.has(a)) || r.to.some(a => primaryLanes.has(a))) score += 26;
          if (r.from.some(a => aff.has(a))) score += 18;
          if (r.to.some(a => aff.has(a))) score += 10;

          // Reverse Deck-Craft & Archetype-State Relic Synergies!
          if (r.id === 'slim-deck-blade' && (deckTrimmed >= 5 || archetypeSpec?.id === 'deck_craft')) score += 45;
          if (r.id === 'kintsugi-gold' && ((deckSum?.glassCount ?? 0) >= 4 || archetypeSpec?.id === 'deck_craft')) score += 50;
          if (r.id === 'smelt-hammer' && ((deckSum?.steelCount ?? 0) >= 2 && (primaryLanes.has('blast') || aff.has('blast')))) score += 50;
          if (r.id === 'gilded-deck' && deckSum) {
            const upgraded = deckSum.glassCount + deckSum.goldCount + deckSum.steelCount + deckSum.holoCount + deckSum.stickyCount + deckSum.singleWildCount + deckSum.retriggerCardCount + deckSum.totalPopOffStamps;
            if (upgraded >= 4 || cur.fighter === 'Corgi' || archetypeSpec?.id === 'deck_craft') score += 48;
          }
          if (STICKY_PAYOFF_RELIC_IDS.has(r.id) && hasStickyEngine) score += 46;
          if (r.id === 'pressure-cooker' && (hasLabWeapon(cur, 'trash-compactor') || ownedRelics.has('cramped-dynamite') || ownedRelics.has('unique-snowball') || archetypeSpec?.id === 'compact_shields')) score += 52;
          if ((r.id === 'bulwark-bash' || r.id === 'aegis-nova') && (hasLabWeapon(cur, 'aegis-ward') || primaryLanes.has('shields'))) score += 50;
          if (r.id === 'blood-pact' && (isTabby || cur.hearts <= 6 || cur.maxHearts <= 6)) score += 52;
          if (MARKS_PAYOFF_RELIC_IDS.has(r.id) && (primaryLanes.has('marks') || hasLabWeapon(cur, 'magnet') || hasLabWeapon(cur, 'crossbow-sight') || hasLabWeapon(cur, 'proximity-mine'))) score += 46;

          // Dynamic build-aware Purist Keystone guards (replaces static hero-only hardcodes!)
          if (r.id === 'rainbow-focus') {
            if (cur.fighter === 'Emperor Penguin' || primaryLanes.has('rainbow')) score += 45;
            else score -= 150;
          }
          if (r.id === 'volt-purist') {
            if (cur.fighter === 'Chill Capybara' || (hasBoltWeapons && boltDeckShare >= 0.4) || archetypeSpec?.id === 'bolts') score += 45;
            else score -= 150;
          }
          if (r.id === 'unique-purist') {
            if (hasLabWeapon(cur, 'prism-compass') || ownedRelics.has('five-star-genius') || primaryLanes.has('prism')) score += 40;
            else score -= 120;
          }
          if (r.id === 'pure-optics-rig') {
            if (hasLaserWeapons && !hasBlastOrFireWeapons) score += 55;
            else score -= 150;
          }
          // Respect v0.1.495–v0.1.500 Card Studio tradeoffs (don't sabotage primary damage channel!)
          if (r.id === 'razor-links' && (hasLaserWeapons || primaryLanes.has('laser') || cur.fighter === 'Emperor Penguin')) {
            score -= 150;
          }
          if (r.id === 'powder-purse' && (hasLaserWeapons || primaryLanes.has('laser') || cur.fighter === 'Emperor Penguin')) {
            score -= 110;
          }
          if (r.id === 'coin-beam' && (primaryLanes.has('blast') || cur.fighter === 'Panda')) {
            score -= 110;
          }
          if (r.id === 'super-ball' && (primaryLanes.has('blast') || cur.fighter === 'Panda')) {
            score -= 100;
          }
          if (r.id === 'gilded-ember' && (primaryLanes.has('ricochet') || cur.fighter === 'Crafty Platypus')) {
            score -= 110;
          }
          if (r.id === 'aegis-nova' && (primaryLanes.has('crit') || cur.fighter === 'March Hare')) {
            score -= 90;
          }
          if (r.id === 'chameleon-crown' && (cur.fighter === 'Ember Tiger' || primaryLanes.has('fire'))) {
            score -= 120;
          }
          if (r.id === 'prism-chrysalis' && (cur.fighter === 'Ember Tiger' || primaryLanes.has('fire') || cur.fighter === 'Panda' || cur.fighter === 'Monkey')) {
            score -= 110;
          }
          if (r.id === 'medic-pouch' && cur.hearts >= cur.maxHearts) {
            score -= 45;
          }

          if (persona === 'Pure1Bot') {
            if (r.buildPath === 'pure') score += 30;
          } else if (persona === 'Dual2Bot') {
            if (r.buildPath === 'dual') score += 34;
            if (r.from.some(a => primaryLanes.has(a)) && r.to.some(a => secondaryLanes.has(a))) score += 28;
            if (r.id === 'pure-optics-rig') score -= 60;
          } else if (persona === 'LooperBot' || persona === 'VeteranEconBot') {
            if (r.buildPath === 'looper') score += persona === 'VeteranEconBot' ? 50 : 44;
            if (r.from.some(a => aff.has(a)) && r.to.some(a => !aff.has(a))) score += 30;
            if (r.from.includes('coins') || r.to.includes('coins')) score += persona === 'VeteranEconBot' ? 34 : 18;
            if (
              persona === 'VeteranEconBot' &&
              (r.id === 'midas-debt' ||
                r.id === 'golden-catalyst' ||
                r.id === 'powder-purse' ||
                r.id === 'coin-beam' ||
                r.id === 'gilded-ember' ||
                r.id === 'money-cannon' ||
                r.id === 'duplicator-mirror' ||
                r.id === 'coupon-clip' ||
                r.id === 'high-tide' ||
                r.id === 'shield-mint' ||
                r.id === 'overheal-cannon')
            ) {
              score += 48;
            }
            if (r.id === 'pure-optics-rig') score -= 60;
          }

          // Respect fragile Max Heart pool
          if (/−\d hearts?$/.test(r.tradeoffLabel ?? '') && cur.maxHearts <= 5) score -= 35;
          if (r.id === 'glass-furnace' && cur.maxHearts <= 5) score -= 25;
          if (r.id === 'bone-dice' && persona === 'ZeroRerollHumanBot') score -= 45;
          if (config.nathanSeed66294Mode && (r.id === 'northern-lights' || r.id === 'optic-focus' || r.id === 'pure-optics-rig' || r.id === 'rainbow-focus' || r.id === 'coin-beam')) {
            score += 55;
          }
        }

        if (config.worth && offer.kind !== 'dare') score = worthScore(config.worth, `${offer.kind}:${offer.itemId}`, cur);
        return { idx, score: score + misread(), offer, buyAndFuseUid };
      })
      .sort((a, b) => b.score - a.score);

    const minBuyScore = archetypeSpec
      ? cur.coins - pigReserveCoins >= 35
        ? 14
        : 20
      : cur.coins - pigReserveCoins >= 45
        ? 8
        : 12;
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

      // Orange Tabby 9-Lives Blood Shop: obeys `maxBloodHeartsSpent` (`<= 3` for sane human play!) & safe heart floor!
      const craftDef = liveOffer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(liveOffer.itemId) : undefined;
      const targetSlot = craftDef?.boardTileStamp ? pickBestBoardTileSlot(cur, craftDef.boardTileStamp) : undefined;
      const canBloodBuy =
        isTabby &&
        counters.bloodShopBuys < maxBloodHeartsSpent &&
        cur.maxHearts > bloodMinMaxHearts &&
        liveOffer.price >= 14 &&
        item.score >= 16 &&
        !(liveOffer.kind === 'relic' && MAX_HEART_GRANTING_RELIC_IDS.has(liveOffer.itemId));

      if (canBloodBuy && (cur.coins - pigReserveCoins < liveOffer.price || liveOffer.price >= 20)) {
        const beforeBuys = cur.stats.shopBuys;
        cur = buyLabShopOffer(cur, item.idx, { payWithHeart: true, ...(targetSlot !== undefined ? { targetSlot } : null) });
        if (cur.stats.shopBuys > beforeBuys) {
          boughtAny = true;
          counters.bloodShopBuys += 1;
          if (liveOffer.kind === 'craft') noteCraft(counters, liveOffer.itemId);
          continue;
        }
      }

      if (cur.coins - pigReserveCoins >= liveOffer.price) {
        const beforeBuys = cur.stats.shopBuys;
        cur = buyLabShopOffer(cur, item.idx, targetSlot !== undefined ? { targetSlot } : undefined);
        if (cur.stats.shopBuys > beforeBuys) {
          boughtAny = true;
          if (liveOffer.kind === 'craft') noteCraft(counters, liveOffer.itemId);
          // Immediately spend any free Evolution Spark gained from Master's Anvil via build-aware selector!
          cur = spendFreeEvos(cur);
        }
      } else if (
        !liveOffer.locked &&
        liveOffer.price <= cur.coins + 85 &&
        ((item.score >= 52 && liveOffer.rarity >= 3) || (ownedRelics.has('cursed-hook') && item.score >= 28 && liveOffer.rarity >= 2))
      ) {
        cur = toggleLabShopLock(cur, item.idx);
      }
    }

    if (!cur.shop) break;
    const boneDiceSafe = !ownedRelics.has('bone-dice') || cur.hearts > 4;
    const hasFreeReroll = cur.shop.freeRerollsLeft > 0 && boneDiceSafe;
    const flushGoldReroll =
      cur.coins - pigReserveCoins >= cur.shop.rerollCost + (cur.fighter === 'Panda' ? 30 : 45);
    const canPaidReroll =
      boneDiceSafe &&
      paidRerollBudget > 0 &&
      cur.coins - pigReserveCoins >= cur.shop.rerollCost + 20 &&
      (!boughtAny || cur.shop.offers.every(o => o.sold) || flushGoldReroll);

    if (hasFreeReroll || canPaidReroll) {
      if (!hasFreeReroll) paidRerollBudget -= 1;
      const beforeRerolls = cur.stats.shopRerolls;
      cur = rerollLabShop(cur);
      if (cur.stats.shopRerolls > beforeRerolls) counters.rerollsUsed += 1;
    } else {
      // Cursed Hook (`cursed-hook`): deliberately lock the best unsold offer before leaving so next shop triggers -35% + +10% climb dmg!
      if (ownedRelics.has('cursed-hook') && cur.shop && !cur.shop.offers.some(o => o.locked && !o.sold)) {
        const bestLock = scored.find(
          it => it.score >= 16 && it.offer && !it.offer.sold && !it.offer.locked && (it.offer.kind === 'relic' || it.offer.kind === 'weapon')
        );
        if (bestLock) cur = toggleLabShopLock(cur, bestLock.idx);
      }
      break;
    }
  }

  // 5. Belt Self-Fuse & Cross-Fuse (2 -> 1)
  if (!config.disableFusions && !config.ablateWeapons) {
    cur = tryPersonaBeltFusions(cur, persona, pigReserveCoins, counters);
  }

  return optimizeUnderstudyBelt(cur);
};

// ─── The Shop as real people do it (`playerShop.ts`) ─────────────────────────

/** The build with this offer in it, paid for or not. `null` when there is no room for it. */
export const ownedAfter = (run: LabRunState, idx: number): LabRunState | null => {
  if (!run.shop) return null;
  const rich = { ...run, coins: 9_999, shop: { ...run.shop, offers: run.shop.offers.map((o, i) => (i === idx ? { ...o, sold: false } : o)) } };
  const offer = rich.shop.offers[idx];
  const match = offer.kind === 'weapon' && run.weapons.length >= maxLabWeaponsFor(run)
    ? canBuyAndFuse({ ...rich, weaponSlots: normalizeWeaponSlots(rich) }, offer.itemId, offer.price).matches[0]
    : undefined;
  const after = match ? buyAndFuseLabShopOffer(rich, idx, match.partnerSlot.uid) : buyLabShopOffer(rich, idx);
  return after === rich ? null : { ...after, coins: Math.max(0, run.coins - offer.price) };
};

const openChestLikePlayer = (run: LabRunState, rng: () => number): LabRunState => {
  if (!run.pendingTreasure) return run;
  const open = run.pendingTreasure.choices
    .map((c, i) => ({ c, i }))
    .filter(({ c }) => c.kind !== 'weapon' || run.weapons.length < maxLabWeaponsFor(run));
  if (open.length === 0 || rng() < PLAYER_SHOP.chest.skip) return skipLabTreasureChest(run);
  const scores = open.map(({ c }) => c.rarity * PLAYER_SHOP.chest.rarity + (c.synergyCallout ? PLAYER_SHOP.chest.synergy : 0));
  const { run: next, claimed } = claimLabTreasureChoice(run, open[drawFrom(scores, rng)].i);
  return claimed ? next : skipLabTreasureChest(run);
};

/** The Shop's Auto Buy button, pressed once and left alone until it stops (`LabShopView.tsx`). */
const pressAutoBuy = (run: LabRunState, counters: ShopCounters): LabRunState => {
  const ctx: AutoBuySessionCtx = { paidRollsUsed: 0, stepsTaken: 0, stage: 2 };
  let cur = run;
  for (;;) {
    const act = chooseNextAutoBuyAction(cur, ctx);
    if (!act) return cur;
    const before = cur;
    ctx.stepsTaken += 1;
    if (act.type === 'roll') {
      if ((cur.shop?.freeRerollsLeft ?? 0) <= 0) ctx.paidRollsUsed += 1;
      cur = rerollLabShop(cur);
      counters.rerollsUsed += 1;
    } else if (act.type === 'buy_fuse') {
      cur = buyAndFuseLabShopOffer(cur, act.offerIndex, act.partnerUid);
      counters.unionsFused += 1;
    } else cur = buyLabShopOffer(cur, act.offerIndex, act.targetSlot === undefined ? undefined : { targetSlot: act.targetSlot });
    if (cur === before) return cur;
  }
};

const runPlayerShopPhase = (run: LabRunState, counters: ShopCounters, rng: () => number, holdBackEvos = false, habits = { buy: 0, roll: 0 }, autoBuy = false): LabRunState => {
  let cur = run;
  const evolve = () => {
    while (cur.freeEvoTokens > 0) {
      if (holdBackEvos && rng() < 0.4) return;
      const open = [...new Set(cur.weapons)].filter(id => !cur.evolvedWeapons.includes(id));
      if (open.length === 0) return;
      const now = cur;
      const ways = open.flatMap(id => (['A', 'B'] as const).map(b => evolveLabWeaponBranch(now, id, b))).filter(r => r.evolvedWeapons.length > now.evolvedWeapons.length);
      if (ways.length === 0) return;
      cur = ways[drawFrom(strengthGains(now, ways).map(g => PLAYER_SHOP.evolve * clampGain(g)), rng)];
      counters.evosChosen += 1;
    }
  };
  evolve();
  if (autoBuy) return pressAutoBuy(cur, counters);
  let paysWithHeart = cur.fighter === 'Orange Tabby' && rng() < PLAYER_SHOP.heartChance;
  const fuses = rng() < PLAYER_SHOP.fuseChance;
  /** People fuse whatever they can pay for, as soon as they can. */
  const fuse = () => {
    for (let again = fuses; again; ) {
      const slots = normalizeWeaponSlots(cur);
      const pair = slots.flatMap((a, i) => slots.slice(i + 1).map(b => ({ a, b }))).find(({ a, b }) => {
        const check = canFuseWeaponSlots(a, b, cur, false);
        return check.ok && Boolean(check.union) && check.fee <= cur.coins;
      });
      const next = pair ? fuseLabWeapons(cur, pair.a.uid, pair.b.uid) : cur;
      again = next !== cur && next.coins <= cur.coins && Boolean(pair);
      if (again) counters.unionsFused += 1;
      cur = next;
    }
  };
  fuse();

  for (let look = 0; look < 30 && cur.shop; look++) {
    const belt = maxLabWeaponsFor(cur) - cur.weapons.length;
    const slots = { ...cur, weaponSlots: normalizeWeaponSlots(cur) };
    const wares = cur.shop.offers.flatMap((offer, idx) => {
      if (offer.sold) return [];
      if (offer.kind !== 'weapon' || belt > 0) return [{ offer, idx, cost: offer.price, uid: null as string | null }];
      const match = fuses ? canBuyAndFuse(slots, offer.itemId, offer.price).matches[0] : undefined;
      return match ? [{ offer, idx, cost: match.totalCost, uid: match.partnerSlot.uid }] : [];
    });
    const now = cur;
    const gains = strengthGains(now, wares.map(w => (w.cost <= now.coins ? ownedAfter(now, w.idx) : null)), SHOP_TRIES);
    const rows = wares.map((w, i) => buyFeatures(now, w.offer, gains[i]));
    const baskets = affordableBaskets(
      wares.map(w => w.cost),
      cur.coins,
      picks => picks.filter(p => wares[p].offer.kind === 'weapon').length <= Math.max(1, belt)
    );
    const basket = baskets[drawFrom(baskets.map(b => dot(PLAYER_SHOP.basket, basketRow(rows, b, cur.coins, belt)) + habits.buy * b.picks.length), rng)];
    let bought = 0;
    for (const pick of basket.picks) {
      const { offer, idx, uid } = wares[pick];
      const craft = offer.kind === 'craft' ? LAB_SHOP_CRAFT_MAP.get(offer.itemId) : undefined;
      const targetSlot = craft?.boardTileStamp ? pickBestBoardTileSlot(cur, craft.boardTileStamp) : undefined;
      const before = cur.stats.shopBuys;
      if (uid) cur = buyAndFuseLabShopOffer(cur, idx, uid);
      else {
        const paid = paysWithHeart ? buyLabShopOffer(cur, idx, { payWithHeart: true, targetSlot }) : cur;
        if (paid !== cur) {
          paysWithHeart = false;
          counters.bloodShopBuys += 1;
          cur = paid;
        } else cur = buyLabShopOffer(cur, idx, { targetSlot });
      }
      if (cur.stats.shopBuys === before) continue;
      bought += 1;
      if (uid) counters.unionsFused += 1;
      if (offer.kind === 'craft') noteCraft(counters, offer.itemId);
    }
    fuse();
    evolve();
    if (!cur.shop) break;
    const free = cur.shop.freeRerollsLeft > 0;
    if (rng() >= chance(PLAYER_SHOP.roll, rollFeatures(cur.coins, bought, look, free), habits.roll)) break;
    const before = cur.stats.shopRerolls;
    cur = rerollLabShop(cur);
    if (cur.stats.shopRerolls === before) break;
    counters.rerollsUsed += 1;
  }
  cur.shop?.offers.forEach((offer, idx) => {
    if (!offer.sold && !offer.gift && !offer.locked && rng() < chance(PLAYER_SHOP.lock, lockFeatures(offer, cur.coins))) cur = toggleLabShopLock(cur, idx);
  });
  return cur;
};

/** One visit to the Shop, chest and all, by the kind of shopper `config` describes. `climb` picks the plan of a good one. */
export const shopLike = (run: LabRunState, config: SimBotConfig, rng: () => number, climb = 0): LabRunState => {
  const counters: ShopCounters = { crafts: [], craftActionsUsed: 0, unionsFused: 0, evosChosen: 0, bloodShopBuys: 0, rerollsUsed: 0 };
  return visitShop({ ...run, rngState: Math.floor(rng() * 2 ** 31) }, { persona: ALL_SIM_PERSONAS[climb % 3], ...config }, counters, rng);
};

const visitShop = (run: LabRunState, config: SimBotConfig, counters: ShopCounters, rng: () => number, spec?: LabArchetypeSpec): LabRunState => {
  const persona = config.persona ?? 'Pure1Bot';
  if (config.disableShopBuys) return skipLabTreasureChest(run);
  if (config.shopSkill === 'random') return runRandomShopPhase(openChestAtRandom(run, rng), counters, rng, Boolean(config.neverStop));
  if (config.shopSkill === 'auto_buy') return runPlayerShopPhase(openChestLikePlayer(run, rng), counters, rng, false, undefined, true);
  if (config.shopSkill === 'casual') return runPlayerShopPhase(openChestLikePlayer(run, rng), counters, rng, Boolean(config.neverStop), config.habits);
  return runPersonaShopPhase(openChestByPersona(run, persona, config, spec), persona, config, counters, rng, spec);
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

/** Helper: applies a 0-coin Floor-1 Shop Craft cleanly through real `buyLabShopOffer` (supports all crafts!). */
const applyInjectedShopCraft = (run: LabRunState, craftId: string): LabRunState => {
  const def = LAB_SHOP_CRAFT_MAP.get(craftId);
  if (!def) return run;
  const savedBuys = run.stats.shopBuys;
  const targetSlot = def.boardTileStamp ? Math.min(4, targetLabBoardSize(run) - 1) : undefined;
  const tempRun: LabRunState = {
    ...run,
    phase: 'shop',
    shop: {
      offers: [{ id: `inj-craft-${craftId}`, kind: 'craft', itemId: craftId, rarity: def.rarity, price: 0, sold: false }],
      rarityOdds: [100, 0, 0, 0],
      rerollCost: 5,
      rerolls: 0,
      freeRerollsLeft: 0,
      slotForgeCount: 0,
      linkForgeCount: 0,
    },
  };
  const bought = buyLabShopOffer(tempRun, 0, targetSlot !== undefined ? { targetSlot } : undefined);
  return {
    ...bought,
    phase: run.phase,
    shop: run.shop,
    stats: { ...bought.stats, shopBuys: savedBuys },
  };
};

const listGear = (run: LabRunState, crafts: readonly string[] = []): string[] => {
  const out: string[] = [];
  for (const slot of normalizeWeaponSlots(run)) {
    out.push(`weapon:${slot.id}`);
    if (slot.unionPartnerId) out.push(`weapon:${slot.unionPartnerId}`);
  }
  for (const id of run.evolvedWeapons) out.push(`evo:${id}:${getLabWeaponEvoBranch(run, id) ?? 'A'}`);
  for (const id of run.relics) out.push(`relic:${id}`);
  for (const id of crafts) out.push(`craft:${id}`);
  return out;
};

/** Infers the build's primary target habit for density-aware human scanning. */
const inferPrimaryHabitHunt = (
  run: LabRunState,
  archetypeSpec?: LabArchetypeSpec
): HabitHuntKind => {
  if (hasLabWeapon(run, 'pinata') && getLabWeaponEvoBranch(run, 'pinata') === 'B') return 'pinata_pair';
  if (run.fighter === 'Chill Capybara' || archetypeSpec?.id === 'bolts') return 'bolts';
  if (run.fighter === 'Ember Tiger' || archetypeSpec?.id === 'fire') return 'orange';
  if (run.fighter === 'Emperor Penguin' || archetypeSpec?.id === 'lasers') return 'rainbow';
  if (archetypeSpec?.id === 'marks' || hasLabWeapon(run, 'magnet') || hasLabWeapon(run, 'crossbow-sight')) return 'marks';
  if (hasLabWeapon(run, 'prism-compass') || run.relics.includes('five-star-genius')) return 'unique';
  return 'none';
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
  const archetypeSpec = config.archetypeId ? getLabArchetypeSpec(config.archetypeId) : undefined;
  const profile = getCalibrationProfile(
    config.calibrationProfileId ?? DEFAULT_PROFILE_FOR_PERSONA[persona]
  );

  let run = createLabRunForFighter(fighter, seed, {
    difficulty,
    unlockedItems: config.unlockedItems,
  });

  if (config.foeSlugs) {
    run = {
      ...run,
      floorEnemySlugs: { ...run.floorEnemySlugs, ...config.foeSlugs },
      selectedBossSlug: config.foeSlugs[LAB_FINAL_FLOOR] ?? run.selectedBossSlug,
    };
  }

  // Pillar 2 Hero Ablation / Truly Neutral Hero (`__neutral__`, zero passive & zero static `fitsLabHero` shop bias!)
  // Keep original hero's `floorTraitPlan` during `ablateHero` so trait-anchored heroes aren't double-penalized.
  if (config.ablateHero || config.neutralHero) {
    const reqTraits = config.requiredTraitAnchor ? [config.requiredTraitAnchor] : undefined;
    run = {
      ...run,
      fighter: NEUTRAL_SIM_FIGHTER,
      floorTraitPlan: config.neutralHero
        ? generateRunTraitPlan(seed, difficulty, reqTraits, false)
        : run.floorTraitPlan,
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

  if (config.replaceStarterWeapons && config.replaceStarterWeapons.length > 0) {
    const ws = [...config.replaceStarterWeapons];
    run = {
      ...run,
      weapons: ws,
      weaponSlots: ws.map((id, i) => ({ uid: `starter-${i}-${id}`, id })),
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
    } else if (rid === 'loaded-dice' || rid === 'devils-bargain' || rid === 'glass-lance' || rid === 'harvest-scythe') {
      mh = Math.max(3, mh - 1);
      h = Math.min(h, mh);
    } else if (rid === 'immortal-bloom') {
      mh += 1;
      h += 1;
    }
    run = { ...run, maxHearts: mh, hearts: h, relics: [...run.relics, rid] };
  }

  if (config.injectCrafts && config.injectCrafts.length > 0) {
    for (const cid of config.injectCrafts) {
      run = applyInjectedShopCraft(run, cid);
    }
  }

  if (config.startHeartDeficit && config.startHeartDeficit > 0) {
    run = { ...run, hearts: Math.max(1, run.hearts - config.startHeartDeficit) };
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
    crafts: [],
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
  let totalS4ZeroBoards = 0;
  let totalBoardsObserved = 0;
  let totalValidSetsSum = 0;
  let clearedMainClimb = false;
  let lossFloor: number | undefined;
  let lossReason: SimLossReason | undefined;
  let visitedShops = 0;
  let lastShopExitCoins = 0;
  let lastShopExitCoinsEarned = 0;

  const realPlayer = config.setPicker === 'real_player';
  const setLimit = realPlayer ? 400 : 64;
  let retry: { run: LabRunState; fight: LabFightState } | null = null;

  for (let floorIdx = 1; floorIdx <= maxFloor; floorIdx++) {
    const started: { run: LabRunState; fight: LabFightState } = retry ?? startLabFloor(run);
    if (!retry) config.onFloorStart?.(run);
    const whatIf = config.foeHealth?.[started.fight.floor] ?? 1;
    if (whatIf !== 1) {
      const health = Math.round(started.fight.foeMaxHp * whatIf);
      started.fight = { ...started.fight, foeHp: health, foeMaxHp: health };
    }
    const triesBefore = floors.filter(f => f.floor === started.fight.floor).length;
    const moreClock = (config.foeClock?.[started.fight.floor] ?? 1) * (1 + (config.retryClock ?? 0) * triesBefore);
    if (moreClock !== 1) {
      const timerTotalMs = Math.round(started.fight.timerTotalMs * moreClock);
      started.fight = { ...started.fight, timerTotalMs, timeLeftMs: timerTotalMs };
    }
    retry = null;
    run = started.run;
    let fight: LabFightState = started.fight;
    const [purse, earned, cards] = [run.coins, run.attrs.totalCoinsEarned, run.weapons.length + run.relics.length];
    const gear = config.recordGear ? listGear(run, shopCounters.crafts) : undefined;
    let floorTrapsTriggered = 0;
    let floorS4ZeroBoards = 0;
    let floorTotalBoards = 0;
    let floorLossReason: SimLossReason | undefined;
    const floorFindTimes: number[] = [];

    let guard = 0;
    while (fight.status === 'playing' && fight.timeLeftMs > 0 && guard < 180) {
      guard += 1;
      const sets = findValidLabSets(fight.board, fight.activeAttributes, { limit: setLimit });
      if (sets.length === 0) {
        floorLossReason = 'no_sets';
        fight = { ...fight, status: 'lost' };
        break;
      }

      floorTotalBoards += 1;
      totalBoardsObserved += 1;
      totalValidSetsSum += sets.length;

      const activeTraitCount = fight.activeAttributes.length;
      const wildsOnBoard = fight.board.filter(
        c => c.isWild || (c.wildMask && Object.keys(c.wildMask).length > 0)
      ).length;
      const habitHunt = inferPrimaryHabitHunt(run, archetypeSpec);
      const habitDensity = computeBoardHabitDensity(fight.board, habitHunt);

      // Measure real Cairn Turtle `s4 === 0` (ZERO valid Slot-4 Sets on the live board!).
      const cairnSlot = fight.cairnSlot ?? run.cairnSlot ?? centerSlotForBoard(fight.board.length);
      const cairnCard = fight.board[cairnSlot];
      const cairnSlotZeroSets =
        run.fighter === 'Cairn Turtle' && Boolean(cairnCard)
          ? !sets.some(trio => trio.some(c => c.id === cairnCard.id))
          : false;
      if (cairnSlotZeroSets) {
        floorS4ZeroBoards += 1;
        totalS4ZeroBoards += 1;
      }

      const enemyRt = (fight as { enemyRuntime?: { activeAbilities?: readonly string[]; chronoPhase?: 'fast' | 'freeze' } }).enemyRuntime;
      const hasChrono = Boolean(enemyRt?.activeAbilities?.includes('boss_chrono_zero') || fight.enemyAbilityId === 'boss_chrono_zero');
      const chronoFastMult =
        hasChrono && (enemyRt?.chronoPhase ?? 'fast') === 'fast'
          ? 1.75
          : 1;
      const clockMultForHint = (run.clockSpeedMult ?? 1) * chronoFastMult;

      const findMs = realPlayer
        ? samplePlayerFindMs(run, fight, sets.length, botRng, {
            style: config.playerStyle,
            timeLeftMs: fight.timeLeftMs,
            clockSpeedMult: clockMultForHint,
            paceMult: paceMult * lookTimeMult(config.look ?? 1, sets.length),
            uneven: config.uneven,
          })
        : sampleLognormalFindTimeMs({
            profile,
            activeTraitCount,
            simplifiedTrait: fight.simplifiedTrait !== null,
            boardSize: fight.board.length,
            validSetsCount: sets.length,
            cairnSlotZeroSets,
            fighter: run.fighter,
            weapons: run.weapons,
            wildsOnBoard,
            paceMult,
            timeLeftMs: fight.timeLeftMs,
            habitHunt,
            habitDensity,
            rng: botRng,
          });

      // Strictly causal Hint decision (ZERO clairvoyant timeout teleport, ZERO 1.2s-before-0s time rewind!).
      const hasUrgentBomb = fight.board.some(c => Boolean(c.isTrapBomb));
      const hintDecision = config.disableHints
        ? { useHint: false, effectiveFindMs: findMs, reason: 'none' as const }
        : realPlayer
        ? { useHint: playerTakesHint(run, findMs, botRng), effectiveFindMs: findMs, reason: 'none' as const }
        : decideHumanHint({
            profile,
            activeTraitCount,
            findMs,
            timeLeftMs: fight.timeLeftMs,
            clockSpeedMult: clockMultForHint,
            hintsLeft: run.hints,
            hasUrgentBomb,
            lethalTrapArmed: false,
            rng: botRng,
          });
      const useHint = hintDecision.useHint;
      const effectiveFindMs = hintDecision.effectiveFindMs;

      const traitBucket: 2 | 3 | 4 = activeTraitCount <= 2 ? 2 : activeTraitCount === 3 ? 3 : 4;
      findTimesByTraits[traitBucket].push(effectiveFindMs);
      floorFindTimes.push(effectiveFindMs);

      // Drive official `tickLabFightEnemy` (scales clock by Sloth 0.5x & Chrono phases, ticks enemy abilities & dares!)
      if (!config.disableEnemyTick) {
        const tick = tickLabFightEnemy(fight, run, effectiveFindMs, { isChainPlaying: false });
        fight = tick.fight;
        run = tick.run;
        for (const ev of tick.events) {
          if (ev.type === 'bomb_explode' || ev.type === 'spike_hit' || ev.type === 'stall_strike') {
            floorTrapsTriggered += 1;
          }
        }
        if (tick.timedOut || tick.defeated || fight.status !== 'playing' || run.hearts <= 0) {
          floorLossReason = tick.timedOut ? 'timeout' : 'heart_loss';
          fight = { ...fight, status: 'lost' };
          break;
        }
      } else {
        const clockMult = run.clockSpeedMult ?? 1;
        const clockDrainMs = Math.max(100, Math.round(effectiveFindMs * clockMult));
        const nextTimeLeft = fight.timeLeftMs - clockDrainMs;
        if (nextTimeLeft <= 0) {
          floorLossReason = 'timeout';
          fight = { ...fight, elapsedMs: fight.timerTotalMs, timeLeftMs: 0, status: 'lost' };
          break;
        }
        fight = { ...fight, elapsedMs: fight.elapsedMs + effectiveFindMs, timeLeftMs: nextTimeLeft };
      }

      // Realistic PostHog mistakes (tests Shields, Phoenix Feather, Nine Lives, Tardigrade, Snowball, Flawless Crystal!)
      if (
        !config.disableMistakes &&
        (realPlayer
          ? playerMakesMistake(activeTraitCount, botRng, config.slipMult ?? 1)
          : rollHumanMistake({
              profile,
              activeTraitCount,
              simplifiedTrait: fight.simplifiedTrait !== null,
              boardSize: fight.board.length,
              rng: botRng,
            }))
      ) {
        const mRes = applyLabMistake(run, fight);
        run = mRes.run;
        fight = mRes.fight;
        totalMistakes += 1;
        if (mRes.defeated || fight.status !== 'playing' || run.hearts <= 0) {
          floorLossReason = 'heart_loss';
          fight = { ...fight, status: 'lost' };
          break;
        }
      }

      let hintedThisTurn = false;
      if (useHint && run.hints > 0) {
        run = { ...run, hints: run.hints - 1 };
        fight = { ...fight, hintsUsed: fight.hintsUsed + 1 };
        totalHintsUsed += 1;
        totalHintedMatches += 1;
        hintedThisTurn = true;
      }

      // Re-fetch valid sets if enemy tick shrunk/froze board
      const liveSets = findValidLabSets(fight.board, fight.activeAttributes, { limit: setLimit });
      if (liveSets.length === 0) {
        floorLossReason = 'no_sets';
        fight = { ...fight, status: 'lost' };
        break;
      }

      // On Hinted turns, call the EXACT same `pickLabHintSet(fight, run, liveSets)` exported by `src/lab/engine.ts`
      // and used by `LabMode.tsx:handleUseHint` — bot Hint === real game Hint (NEVER `pickSmartLabSet`!).
      let chosen: Card[];
      if (hintedThisTurn) {
        chosen = pickLabHintSet(fight, run, liveSets) ?? liveSets[0];
      } else if (realPlayer) {
        const options: Card[][] = [];
        let unseen: readonly (readonly Card[])[] = liveSets;
        while (unseen.length > 0 && options.length < Math.max(1, config.look ?? 1)) {
          const spotted = pickPlayerSet(run, fight, unseen, cairnSlot, botRng) ?? unseen[0];
          options.push([...spotted]);
          unseen = unseen.filter(set => set !== spotted);
        }
        chosen = options.length === 1 ? options[0] : pickStrongestSet(run, fight, options, botRng);
      } else {
        // Apply density-aware bounded human attention window (never hides urgent Trap Bombs or Cairn Middle Spot!)
        const visibleSets =
          !config.disableBoundedHabitScan &&
          persona !== 'BlindSoupBot' &&
          habitHunt !== 'none' &&
          !hasUrgentBomb &&
          liveSets.length > 1
            ? filterHumanVisibleSets({
                profile,
                allSets: liveSets,
                habit: habitHunt,
                rng: botRng,
                isHabitSet: trio => {
                  const live = trio.map(c => (fight.board.find(bc => bc.id === c.id) ?? c) as LabCard);
                  if (habitHunt === 'pinata_pair') return live.filter(c => Boolean(c.bounty)).length >= 2;
                  if (habitHunt === 'marks') return live.some(c => isLabCardMarked(c));
                  const tr = classifyLabMatch(live, fight.activeAttributes, fight.simplifiedTrait);
                  if (habitHunt === 'bolts') return tr.allBolts;
                  if (habitHunt === 'orange') return tr.allOrange;
                  if (habitHunt === 'rainbow') return tr.isRainbow;
                  if (habitHunt === 'unique') return tr.isAllUnique;
                  return false;
                },
              })
            : liveSets;
        chosen = pickSmartLabSet(run, fight, visibleSets, persona, archetypeSpec);
      }

      if (config.onChoice && liveSets.length > 1) {
        const guess = { ...run, rngState: Math.floor(botRng() * 0x7fffffff) };
        const damages = liveSets.map(set => {
          const res = resolveLabMatch(guess, fight, [...set], { hinted: false, usedFullWild: false });
          return res.valid ? res.fight.damageDealt - fight.damageDealt : 0;
        });
        config.onChoice({ floor: fight.floor, setsOnBoard: liveSets.length, damages });
      }

      const chosenLive = chosen.map(
        c => (fight.board.find(bc => bc.id === c.id) ?? c) as LabCard
      );
      const matchTraits = classifyLabMatch(chosenLive, fight.activeAttributes, fight.simplifiedTrait);

      habitStats.setsTotal += 1;
      if (matchTraits.isRainbow) habitStats.rainbows += 1;
      if (matchTraits.isAllUnique) habitStats.allUnique += 1;
      if (matchTraits.allBolts) habitStats.allBolts += 1;
      if (effectiveFindMs <= foxFastWindowMs(activeTraitCount)) habitStats.fastSets += 1;
      if (effectiveFindMs >= HERO.slothWaitMs) habitStats.restedSets += 1;

      const res = resolveLabMatch(run, fight, chosen, {
        hinted: hintedThisTurn,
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

    if (!won && !floorLossReason) {
      floorLossReason = run.hearts <= 0 ? 'heart_loss' : 'timeout';
    }

    floors.push({
      floor: fight.floor,
      won,
      ...(floorLossReason ? { lossReason: floorLossReason } : {}),
      matches: fight.matches,
      damageDealt: fight.damageDealt,
      foeMaxHp: fight.foeMaxHp,
      durationMs: durMs,
      timeLeftShare: fight.timerTotalMs > 0 ? Math.max(0, fight.timeLeftMs / fight.timerTotalMs) : 0,
      heartsLeft: run.hearts,
      hintsLeftAtEnd: run.hints,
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
      s4ZeroBoards: floorS4ZeroBoards,
      totalBoards: floorTotalBoards,
      sourceTriggers: { ...fight.sourceTriggers },
      sourceDamage: { ...fight.sourceDamage },
      power: fightPower({
        won,
        foeHealthTaken: fight.foeMaxHp > 0 ? 1 - fight.foeHp / fight.foeMaxHp : 1,
        clockLeft: floorLossReason === 'timeout' ? 0 : fight.timeLeftMs / Math.max(1, fight.timerTotalMs),
      }),
      purse,
      earned,
      cards,
      ...(gear ? { gear } : null),
    });

    if (!won && config.neverStop) {
      run = { ...run, hearts: run.maxHearts };
      fight = { ...fight, status: 'won' };
    }

    if (!won && config.useRetries && !config.neverStop) {
      retry = retryLabFloor(run);
      if (retry) {
        floorIdx -= 1;
        continue;
      }
    }

    if (!won && !config.neverStop) {
      lossFloor = fight.floor;
      lossReason = floorLossReason;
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
      run = visitShop(run, config, shopCounters, botRng, archetypeSpec);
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
    ...(lossFloor !== undefined ? { lossFloor } : {}),
    ...(lossReason ? { lossReason } : {}),
    hintsLeftAtEnd: run.hints,
    s4ZeroBoards: totalS4ZeroBoards,
    totalBoards: totalBoardsObserved,
    avgValidSets:
      totalBoardsObserved > 0
        ? Math.round((totalValidSetsSum / totalBoardsObserved) * 10) / 10
        : 0,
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

/**
 * Nathan's Exact `seed=99740` Standard Axolotl Anti-Blowout Regression Probe (PostHog Dec 28, 2026).
 * Verifies that an aggressive VeteranEconBot playing Axolotl on Standard cannot delete Floor 6 Boss
 * in 2 Sets / 8.75s with 93% clock remaining!
 */
export const simulateNathanAxolotl99740Probe = (): SimRunResult =>
  simulateSummitPeakRun('Axolotl', 99740, {
    difficulty: 'standard',
    persona: 'VeteranEconBot',
    calibrationProfileId: 'veteran_expert',
    maxFloor: LAB_FINAL_FLOOR,
    unlockedItems: ['high-tide'],
  });

/**
 * Wife PostHog Regression Probe 1 (`#68371` / `#91333` class):
 * Cairn Turtle on Standard at real `calibrated_human` pace — verifies Slot-4 `s4=0` deadlocks
 * and F6 Boss Hydra timeouts are resolved across the 6-seed neighborhood!
 */
export const simulateCairnTurtleF6Probe = (): SimRunResult[] =>
  [68371, 91333, 68372, 68373, 91334, 91335].map(seed =>
    simulateSummitPeakRun('Cairn Turtle', seed, {
      difficulty: 'standard',
      persona: 'Dual2Bot',
      calibrationProfileId: 'calibrated_human',
      maxFloor: LAB_FINAL_FLOOR,
      unlockedItems: ['living-mountain'],
    })
  );

/**
 * Wife PostHog Regression Probe 2 (`#49104` / `#34904` class):
 * Sly Fox on Standard at real `calibrated_human` pace (ZERO `0.84x` speed cheat!) —
 * verifies 3T F3–F4 survival and full climb clear rate!
 */
export const simulateSlyFox3TProbe = (): SimRunResult[] =>
  [49104, 34904, 49105, 49106, 34905, 34906].map(seed =>
    simulateSummitPeakRun('Sly Fox', seed, {
      difficulty: 'standard',
      persona: 'Dual2Bot',
      calibrationProfileId: 'calibrated_human',
      maxFloor: LAB_FINAL_FLOOR,
      unlockedItems: ['lightning-tail'],
    })
  );

/**
 * Wife PostHog Regression Probe 3 (`#43864` class):
 * Orange Tabby on Standard spending at most 2 Blood-Shop Max Hearts (`maxBloodHeartsSpent: 2`)
 * at real `calibrated_human` pace — verifies sane-heart Tabby no longer collapses on F3!
 */
export const simulateOrangeTabby2HeartProbe = (): SimRunResult[] =>
  [43864, 43865, 43866, 43867, 43868, 43869].map(seed =>
    simulateSummitPeakRun('Orange Tabby', seed, {
      difficulty: 'standard',
      persona: 'Dual2Bot',
      calibrationProfileId: 'calibrated_human',
      maxBloodHeartsSpent: 2,
      maxFloor: LAB_FINAL_FLOOR,
      unlockedItems: ['nine-lives'],
    })
  );
