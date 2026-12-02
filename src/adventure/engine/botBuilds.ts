/**
 * How simulated players gear up before a fight (Stage 2A Realistic Max-Weapon Cohorts):
 *  - Players ALWAYS fill max unlocked weapon slots (`Math.min(armory.length, charmSlotsOf(save))`).
 *  - Skill trees strictly respect `ACTIVE_TREE_CAP` (65% node budget) AND `exclusivePairs`.
 *  - Workshop & Weapon Tuning strictly respect `save.workshopUnlocked` and earned lifetime
 *    coins via `spendCoinBudget` (`canBuyUpgrade`/`buyUpgrade` + `canTune`/`buyTuning`).
 *  - Progressive bounty evolutions unlock realistically across Worlds 2–5.
 *  - Four realistic cohorts replace the retired 0-weapon `bare` and fantasy `INV-God`:
 *      C1 (`typicalMaxBelt`)   — Primary HP/timer anchor (untuned, 75% earned coins, 4.0s human)
 *      C2 (`investedMaxBelt`)  — Synergy coin-legal build (+ Starfall `Wager +2` anchor)
 *      C3 (`slowerHuman`)      — Sakurai Ep. 254 slower 5.0s median human accessibility floor
 *      C4 (`fighterSpread`)    — Per-fighter floor & ceiling spread audit across unlocked fighters
 */
import type { CharacterName } from '@/types';
import type { AdventureSave, LevelDef, RunReliefOptions, SkillNode } from '../types';
import { LEVELS, getLevel, mainIndexOf } from '../data/levels';
import { FIGHTERS } from '../data/fighters';
import {
  ACTIVE_TREE_CAP,
  exclusiveConflictFor,
  fighterActiveStarCap,
  skillTreeOf,
} from '../data/skillTrees';
import { evolutionsForWeapon } from '../data/evolutions';
import { beltSynergyOverlap } from '../data/synergy';
import { charmSlotsOf } from '../loadout';
import {
  applyLevelResult,
  buyTuning,
  buyUpgrade,
  canBuyUpgrade,
  canTune,
  claimMapKey,
  createNewSave,
  getUnlockedUpgrades,
  weaponBuild,
} from '../progress';
import { MAP_KEYS, isMapKeyReached } from '../data/mapKeys';
import { ALL_ARMORY_WEAPON_IDS, getArmoryWeapon } from '../data/armory';
import { weaponRole } from '../data/weaponRoles';
import { MAX_TUNING_TIER, weaponStatLines } from '../data/weaponStats';
import {
  type CauldronWagerTier,
  isCauldronAvailable,
  resolveRunReliefOptions,
} from '../data/relief';
import { CALIBRATED_HUMAN_CLEAN, HUMAN_5S_MEDIAN, type BotProfile } from './bot';
import { createRng, type Rng } from './rng';

// ─── Stars & Campaign Progression ───────────────────────────────────────────

export const STAR_SHARE = { novice: 0.6, average: 0.75, expert: 0.9 } as const;

export const levelsBefore = (level: LevelDef): LevelDef[] => {
  const idx = mainIndexOf(level);
  const ancestors = new Set<string>();
  for (let at = level; at.branchOf; ) {
    at = getLevel(at.branchOf);
    ancestors.add(at.id);
  }
  return LEVELS.filter(l => mainIndexOf(l) < idx || ancestors.has(l.id));
};

/** Main-path levels strictly before `level`, plus direct branch ancestors if `level` is a secret branch. */
export const levelsBeforeMain = (level: LevelDef): LevelDef[] => {
  const idx = mainIndexOf(level);
  const ancestors = new Set<string>();
  for (let at = level; at.branchOf; ) {
    at = getLevel(at.branchOf);
    ancestors.add(at.id);
  }
  return LEVELS.filter(l => (!l.branchOf && mainIndexOf(l) < idx) || ancestors.has(l.id));
};

export const starsOnReaching = (level: LevelDef, share: number): number =>
  Math.round(levelsBefore(level).length * 3 * share);

export const earnedStarsOf = (save: AdventureSave): number =>
  Object.values(save.stars).reduce((sum, s) => sum + s, 0);

// ─── Skill trees (strict ACTIVE_TREE_CAP + exclusivePairs enforcement) ──────

export type TreeStyle = 'plan' | 'spread' | 'random';
export const TREE_STYLES: TreeStyle[] = ['plan', 'spread', 'random'];

const isOpen = (n: SkillNode, owned: ReadonlySet<string>) =>
  n.roots.length > 0 || n.links.some(id => owned.has(id));

const pathTo = (
  tree: SkillNode[],
  owned: ReadonlySet<string>,
  target: string,
  sealed: (n: SkillNode) => boolean
): string[] | null => {
  const byId = new Map(tree.map(n => [n.id, n]));
  const dist = new Map<string, number>();
  const prev = new Map<string, string | null>();
  const open: string[] = [];
  for (const n of tree) {
    if (owned.has(n.id) || sealed(n) || !isOpen(n, owned)) continue;
    dist.set(n.id, n.cost);
    prev.set(n.id, null);
    open.push(n.id);
  }
  while (open.length) {
    open.sort((a, b) => dist.get(a)! - dist.get(b)!);
    const id = open.shift()!;
    if (id === target) break;
    for (const next of byId.get(id)!.links) {
      const n = byId.get(next);
      if (!n || owned.has(next) || sealed(n)) continue;
      const d = dist.get(id)! + n.cost;
      if (d < (dist.get(next) ?? Infinity)) {
        if (!dist.has(next)) open.push(next);
        dist.set(next, d);
        prev.set(next, id);
      }
    }
  }
  if (!prev.has(target)) return null;
  const path: string[] = [];
  for (let at: string | null = target; at; at = prev.get(at) ?? null) path.unshift(at);
  return path;
};

/**
 * Buys a legal skill tree for `fighter` given `stars` earned:
 *  - Strictly caps total spent cost at `fighterActiveStarCap(stars)` (`ACTIVE_TREE_CAP` = 65% of `TREE_BUDGET`).
 *  - Strictly honors `n.requires.starsEarned` AND `exclusiveConflictFor(owned, n.id)` (never buys both exclusive capstones).
 */
export const buyTree = (
  fighter: CharacterName,
  stars: number,
  style: TreeStyle,
  rng: Rng
): string[] => {
  const tree = skillTreeOf(fighter);
  const owned = new Set<string>();
  const sealed = (n: SkillNode) =>
    (!!n.requires && stars < n.requires.starsEarned) || !!exclusiveConflictFor([...owned], n.id);
  let left = Math.min(ACTIVE_TREE_CAP, fighterActiveStarCap(Math.max(0, stars)));
  const affordable = () =>
    tree.filter(n => !owned.has(n.id) && !sealed(n) && isOpen(n, owned) && n.cost <= left);
  const buy = (id: string) => {
    if (owned.has(id)) return;
    const node = tree.find(n => n.id === id);
    if (!node || node.cost > left || sealed(node)) return;
    owned.add(id);
    left -= node.cost;
  };

  if (style === 'plan') {
    const goals = rng.shuffle(tree.filter(n => n.id.includes('-cap-') && !sealed(n)).map(n => n.id));
    for (const goal of goals) {
      const goalNode = tree.find(n => n.id === goal);
      if (!goalNode || owned.has(goal) || sealed(goalNode)) continue;
      const path = pathTo(tree, owned, goal, sealed);
      if (!path) continue;
      for (const id of path) {
        const n = tree.find(x => x.id === id)!;
        if (n.cost > left || sealed(n)) break;
        buy(id);
      }
    }
  }
  for (let next = affordable(); next.length; next = affordable()) {
    if (style === 'random') buy(rng.pick(next).id);
    else buy([...next].sort((a, b) => a.cost - b.cost || a.id.localeCompare(b.id))[0].id);
  }
  return tree.filter(n => owned.has(n.id)).map(n => n.id);
};

// ─── Charms & Synergy Belt Assembly (Always Max Unlocked Weapon Slots) ──────

/** Chance a player builds around a synergistic anchor weapon in mixed mode. */
export const SYNERGY_CHARM_CHANCE = 0.65;

const PARTNER_IDS = new Set(['understudy', 'encore-mask']);

/** Never leave Understudy in slot 0 (where it copies nothing): put it right after a strong non-partner weapon. */
export const fixUnderstudyOrder = (charms: readonly string[]): string[] => {
  const out = [...charms];
  const idx = out.indexOf('understudy');
  if (idx !== 0 || out.length < 2) return out;
  const target = out.findIndex((id, i) => i > 0 && !PARTNER_IDS.has(id));
  const swapWith = target > 0 ? target : 1;
  [out[0], out[swapWith]] = [out[swapWith], out[0]];
  return out;
};

/** Weapons that hit hard on their own: derived directly from the Damage shelf. */
export const DAMAGE_WEAPONS: readonly string[] = ALL_ARMORY_WEAPON_IDS.filter(
  id => weaponRole(id) === 'damage'
);

const hasUnlockedEvo = (save: AdventureSave, weaponId: string): boolean => {
  const unlocked = new Set(save.unlockedWeaponEvolutions ?? []);
  return evolutionsForWeapon(weaponId).some(e => unlocked.has(e.id));
};

/**
 * Fill ALL unlocked weapon slots (`Math.min(save.armory.length, charmSlotsOf(save))`):
 * with probability `synergyChance`, pick a Synergy-coherent belt anchored on an owned
 * weapon and add partners sharing Synergy Graph attributes.
 */
export const chooseCharms = (
  save: AdventureSave,
  rng: Rng,
  synergyChance = SYNERGY_CHARM_CHANCE
): string[] => {
  const slots = Math.min(save.armory.length, charmSlotsOf(save));
  const charms: string[] = [];
  if (slots <= 0) return charms;

  if (rng.next() < synergyChance) {
    const anchors = save.armory.filter(id => !PARTNER_IDS.has(id));
    if (anchors.length > 0) charms.push(rng.pick(anchors));
    while (charms.length < slots) {
      const remaining = save.armory.filter(id => !charms.includes(id));
      if (remaining.length === 0) break;
      const synergistic = remaining.filter(id => beltSynergyOverlap(id, charms).length > 0);
      const pool = synergistic.length > 0 ? synergistic : remaining;
      charms.push(rng.pick(pool));
    }
  }
  for (const id of rng.shuffle(save.armory)) {
    if (charms.length < slots && !charms.includes(id)) charms.push(id);
  }
  return fixUnderstudyOrder(charms);
};

/**
 * A solid synergy-focused max-slot build: anchor on a Damage weapon (preferring one
 * with an unlocked evolution), then fill remaining unlocked slots maximizing Synergy
 * Graph overlap + Damage shelf.
 */
export const solidCharms = (save: AdventureSave, rng: Rng): string[] => {
  const slots = Math.min(save.armory.length, charmSlotsOf(save));
  const charms: string[] = [];
  if (slots <= 0) return charms;
  const nonPartners = save.armory.filter(id => !PARTNER_IDS.has(id));
  const dmgOwned = nonPartners.filter(id => DAMAGE_WEAPONS.includes(id));
  const evoDmg = dmgOwned.filter(id => hasUnlockedEvo(save, id));
  const firstPool = evoDmg.length > 0 ? evoDmg : dmgOwned.length > 0 ? dmgOwned : nonPartners;
  if (firstPool.length > 0) charms.push(rng.pick(firstPool));

  while (charms.length < slots) {
    const remaining = nonPartners.filter(id => !charms.includes(id));
    if (remaining.length === 0) break;
    let bestScore = -1;
    let best: string[] = [];
    for (const id of remaining) {
      const score =
        beltSynergyOverlap(id, charms).length * 3 +
        (DAMAGE_WEAPONS.includes(id) ? 2 : 0) +
        (hasUnlockedEvo(save, id) ? 1.5 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = [id];
      } else if (score === bestScore) {
        best.push(id);
      }
    }
    charms.push(rng.pick(best));
  }
  for (const id of rng.shuffle(save.armory)) {
    if (charms.length < slots && !charms.includes(id)) charms.push(id);
  }
  return fixUnderstudyOrder(charms);
};

/** Equip an unlocked evolution on each held charm when available (preserving existing valid picks). */
export const chooseEquippedEvolutions = (
  save: AdventureSave,
  charms: readonly string[],
  rng: Rng
): Record<string, string> => {
  const out: Record<string, string> = { ...(save.equippedEvolutions ?? {}) };
  const unlocked = new Set(save.unlockedWeaponEvolutions ?? []);
  if (unlocked.size === 0) return out;
  for (const wid of charms) {
    const existing = out[wid];
    if (existing && unlocked.has(existing)) continue;
    const avail = evolutionsForWeapon(wid).filter(e => unlocked.has(e.id));
    if (avail.length > 0) out[wid] = rng.pick(avail).id;
  }
  return out;
};

// ─── Coin-Legal Workshop & Weapon Tuning Allocator ──────────────────────────

export const REALISTIC_WS_PRIORITY = [
  'charm_belt',
  'heavy_hitter',
  'hourglass',
  'tough_hide',
  'evolution_lab',
  'sharp_eyes',
  'lucky_purse',
  'second_wind',
] as const;

const spendWorkshopBudget = (
  save: AdventureSave,
  budgetFrac: number
): { save: AdventureSave; spent: number; maxSpend: number } => {
  if (!save.workshopUnlocked || budgetFrac <= 0 || save.coins <= 0) {
    return { save, spent: 0, maxSpend: 0 };
  }
  const maxSpend = Math.floor(save.coins * Math.min(1, Math.max(0, budgetFrac)));
  let spent = 0;
  let s: AdventureSave = { ...save, upgrades: { ...save.upgrades } };
  // Round-robin through priority upgrades so players spread coins across unlocked slots, damage, timer & hearts
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const uid of REALISTIC_WS_PRIORITY) {
      if (!canBuyUpgrade(s, uid)) continue;
      const next = buyUpgrade(s, uid);
      const cost = s.coins - next.coins;
      if (cost > 0 && spent + cost <= maxSpend) {
        s = next;
        spent += cost;
        progressed = true;
      }
    }
  }
  return { save: s, spent, maxSpend };
};

const spendTuningBudget = (
  save: AdventureSave,
  maxSpend: number,
  alreadySpent: number,
  maxTuningTier: number,
  charms: readonly string[]
): { save: AdventureSave; spent: number } => {
  if (!save.workshopUnlocked || maxTuningTier <= 0 || charms.length === 0) {
    return { save, spent: alreadySpent };
  }
  let s = save;
  let spent = alreadySpent;
  const cappedTier = Math.min(MAX_TUNING_TIER, Math.max(0, Math.floor(maxTuningTier)));
  for (let tier = 1; tier <= cappedTier; tier++) {
    for (const wid of charms) {
      const w = getArmoryWeapon(wid);
      if (!w) continue;
      for (const line of weaponStatLines(w, weaponBuild(s, wid)).filter(l => l.tunable)) {
        if (line.tier >= tier || !canTune(s, wid, line.key)) continue;
        const next = buyTuning(s, wid, line.key);
        const cost = s.coins - next.coins;
        if (cost > 0 && spent + cost <= maxSpend) {
          s = next;
          spent += cost;
        }
      }
    }
  }
  return { save: s, spent };
};

/**
 * Spends up to `budgetFrac` of `save.coins` strictly through legal Workshop (`canBuyUpgrade`/`buyUpgrade`)
 * and optional coin-legal Weapon Tuning (`canTune`/`buyTuning`, capped at `maxTuningTier`).
 * Strictly returns `save` untouched whenever `save.workshopUnlocked === false`.
 */
export const spendCoinBudget = (
  save: AdventureSave,
  budgetFrac: number,
  maxTuningTier = 0,
  charms: readonly string[] = []
): AdventureSave => {
  if (!save.workshopUnlocked || budgetFrac <= 0) return save;
  const ws = spendWorkshopBudget(save, budgetFrac);
  if (maxTuningTier <= 0 || charms.length === 0) return ws.save;
  return spendTuningBudget(ws.save, ws.maxSpend, ws.spent, maxTuningTier, charms).save;
};

/**
 * Legacy helper — now strictly gated on `save.workshopUnlocked` so pre-1-9 levels NEVER receive
 * Workshop upgrades before the Workshop unlocks!
 */
export const maxedWorkshop = (save: AdventureSave): AdventureSave['upgrades'] => {
  if (!save.workshopUnlocked) return { ...save.upgrades };
  return {
    ...save.upgrades,
    ...Object.fromEntries(getUnlockedUpgrades(save).map(u => [u.id, u.costs.length])),
  };
};

/**
 * Legacy helper — strictly gated on `save.workshopUnlocked`.
 */
export const maxedTuning = (
  save: AdventureSave,
  ids: readonly string[]
): AdventureSave['weaponTuning'] => {
  if (!save.workshopUnlocked) return { ...(save.weaponTuning ?? {}) };
  const tuning = { ...(save.weaponTuning ?? {}) };
  for (const id of ids) {
    const w = getArmoryWeapon(id);
    if (!w) continue;
    const lines = weaponStatLines(w, { level: 1, tuning: {} }).filter(l => l.tunable);
    tuning[id] = Object.fromEntries(lines.map(l => [l.key, MAX_TUNING_TIER]));
  }
  return tuning;
};

// ─── Whole build ────────────────────────────────────────────────────────────

export interface BuildPlan {
  stars: number;
  fighter?: CharacterName | 'any';
  treeStyle?: TreeStyle;
  keepCharms?: boolean;
  charms?: 'random' | 'solid' | 'mixed';
  /** Synergy-anchor probability when `charms === 'mixed'` (default `SYNERGY_CHARM_CHANCE` = 0.65). */
  synergyChance?: number;
  /**
   * Fraction of `save.coins` legally spent in Workshop (+ optional tuning) once `workshopUnlocked`.
   * When set, replaces legacy unconstrained `workshop: true` with strict earned-coin budgeting.
   */
  coinBudgetFrac?: number;
  /** Maximum coin-legal Weapon Tuning tier (`0` = untuned, `1` = Tier 1, `2` = Tier 2). */
  maxTuningTier?: number;
  /** Legacy flag (strictly gated on `save.workshopUnlocked`; prefers `coinBudgetFrac` when set). */
  workshop?: boolean;
  /** Level-up picks and shop buys prefer weapons overlapping the belt's Synergy Graph (default true) */
  chaseRecipes?: boolean;
}

export const gearUp = (save: AdventureSave, plan: BuildPlan, seed: number): AdventureSave => {
  const rng = createRng(seed ^ 0x2545f491);
  const fighter =
    plan.fighter === 'any'
      ? rng.pick(save.unlockedFighters)
      : plan.fighter ?? save.selectedFighter;
  const style = plan.treeStyle ?? rng.pick(TREE_STYLES);
  const nodes = buyTree(fighter, plan.stars, style, rng);

  // 1. Workshop purchasing (strictly gated on workshopUnlocked; coin-budgeted when coinBudgetFrac is set)
  let afterWorkshop: AdventureSave = save;
  let wsSpent = 0;
  let wsMaxSpend = 0;
  if (plan.coinBudgetFrac !== undefined) {
    const ws = spendWorkshopBudget(save, plan.coinBudgetFrac);
    afterWorkshop = ws.save;
    wsSpent = ws.spent;
    wsMaxSpend = ws.maxSpend;
  } else if (plan.workshop && save.workshopUnlocked) {
    afterWorkshop = { ...save, upgrades: maxedWorkshop(save) };
  }

  // 2. Equip MAX unlocked weapon slots (using post-Workshop `charmSlotsOf`, including legal `charm_belt`)
  const charms = plan.keepCharms
    ? save.charms
    : plan.charms === 'random'
      ? chooseCharms(afterWorkshop, rng, 0)
      : plan.charms === 'solid'
        ? solidCharms(afterWorkshop, rng)
        : chooseCharms(afterWorkshop, rng, plan.synergyChance ?? SYNERGY_CHARM_CHANCE);

  // 3. Optional coin-legal Weapon Tuning (only after Workshop & charm selection)
  let afterTuning: AdventureSave = afterWorkshop;
  if (plan.coinBudgetFrac !== undefined) {
    const maxTier = plan.maxTuningTier ?? 0;
    if (maxTier > 0) {
      afterTuning = spendTuningBudget(afterWorkshop, wsMaxSpend, wsSpent, maxTier, charms).save;
    }
  } else if (plan.workshop && save.workshopUnlocked) {
    afterTuning = { ...afterWorkshop, weaponTuning: maxedTuning(afterWorkshop, charms) };
  }

  // 4. Equip unlocked evolutions on held weapons
  const equippedEvolutions = chooseEquippedEvolutions(afterTuning, charms, rng);
  return {
    ...afterTuning,
    selectedFighter: fighter,
    skillNodes: { ...afterTuning.skillNodes, [fighter]: nodes },
    charms,
    equippedEvolutions,
  };
};

// ─── Stage Archetypes & Sakurai Peaks-and-Valleys Target Matrix (Table 3A) ──

const WORLD_OF: Record<LevelDef['biome'], number> = {
  meadow: 1,
  woods: 2,
  canyon: 3,
  peaks: 4,
  summit: 5,
};
export const worldOf = (level: LevelDef): number => WORLD_OF[level.biome];

export const isTrial = (level: LevelDef): boolean => level.introduces.startsWith('fighter_');

export type StageArchetype = 'tutorial' | 'breather' | 'boss' | 'trial' | 'elite' | 'main';

/** Explicit Sakurai Ep. 105 breather/valley stages with lighter HP, generous clocks & rich loot. */
export const BREATHER_LEVEL_IDS: ReadonlySet<string> = new Set([
  '3-4',
  '3-7',
  '4-3',
  '4-7',
  '5-2',
]);

export const stageArchetype = (level: LevelDef): StageArchetype => {
  if (level.starRule?.kind === 'accuracy') return 'tutorial';
  if (level.isBoss) return 'boss';
  if (isTrial(level)) return 'trial';
  if (level.branchOf) return 'elite';
  if (BREATHER_LEVEL_IDS.has(level.id)) return 'breather';
  return 'main';
};

/**
 * Authoritative 4-Cohort Target Matrix (Spec Table 3A — Worlds 1..5).
 */
export const COHORT_TARGETS = {
  c1ClearFloor: [0.96, 0.9, 0.85, 0.8, 0.75] as const,
  c1KoMain: [0.9, 0.85, 0.82, 0.78, 0.75] as const,
  c1KoBreather: [0.92, 0.88, 0.88, 0.86, 0.84] as const,
  c1KoBoss: [0.8, 0.74, 0.7, 0.68, 0.65] as const,
  c1KoElite: [0.82, 0.76, 0.72, 0.68, 0.66] as const,
  c1KoTrial: [0.88, 0.86, 0.85, 0.82, 0.8] as const,
  c1TimeoutCap: [0.1, 0.16, 0.2, 0.24, 0.28] as const,
  c1Star3Main: [0.65, 0.52, 0.45, 0.38, 0.32] as const,
  c2KoFloor: [0.96, 0.94, 0.92, 0.9, 0.88] as const,
  c2Wager2Main: [null, 0.65, 0.62, 0.58, 0.55] as readonly (number | null)[],
  c2Wager2Boss: [null, 0.5, 0.5, 0.48, 0.45] as readonly (number | null)[],
  c2Wager2Band: [0.4, 0.85] as const,
  c3KoFloor: [0.75, 0.65, 0.58, 0.52, 0.48] as const,
  c4MinFighterKoFloor: [0.75, 0.65, 0.58, 0.52, 0.48] as const,
  bossMinAvgWinSets: [6, 7, 8, 9, 10] as const,
  eliteMinAvgWinSets: [5, 6, 6, 7, 7] as const,
  bossMaxClockLeft: 0.55,
} as const;

export interface CohortLevelTargets {
  archetype: StageArchetype;
  world: number;
  c1ClearFloor: number;
  c1KoTarget: number;
  c1KoTolerance: number;
  c1TimeoutCap: number;
  c1Star3Target: number;
  c1Star3Floor: number;
  c2KoFloor: number;
  c2Wager2KoTarget: number | null;
  c2Wager2KoMin: number | null;
  c2Wager2KoMax: number | null;
  c3KoFloor: number;
  c4MinFighterKoFloor: number;
  c4MaxClockLeftCap: number;
  expertStar3Floor: number;
  minAvgWinSets: number;
  minSingleWinSets: number;
}

const EARLY_INTRO_KO: Readonly<Record<string, number>> = {
  '1-2': 0.92,
  '1-3': 0.9,
  '1-4': 0.88,
  '1-5': 0.88,
};

export const cohortTargets = (level: LevelDef): CohortLevelTargets => {
  const w = worldOf(level);
  const idx = w - 1;
  const arch = stageArchetype(level);

  if (arch === 'tutorial') {
    return {
      archetype: arch,
      world: w,
      c1ClearFloor: 1,
      c1KoTarget: 1,
      c1KoTolerance: 0.05,
      c1TimeoutCap: 0,
      c1Star3Target: 0.8,
      c1Star3Floor: 0.5,
      c2KoFloor: 1,
      c2Wager2KoTarget: null,
      c2Wager2KoMin: null,
      c2Wager2KoMax: null,
      c3KoFloor: 0.95,
      c4MinFighterKoFloor: 0.95,
      c4MaxClockLeftCap: 1,
      expertStar3Floor: 0.8,
      minAvgWinSets: 4,
      minSingleWinSets: 3,
    };
  }

  const c1KoTarget =
    arch === 'boss'
      ? COHORT_TARGETS.c1KoBoss[idx]
      : arch === 'breather'
        ? COHORT_TARGETS.c1KoBreather[idx]
        : arch === 'elite'
          ? COHORT_TARGETS.c1KoElite[idx]
          : arch === 'trial'
            ? COHORT_TARGETS.c1KoTrial[idx]
            : EARLY_INTRO_KO[level.id] ?? COHORT_TARGETS.c1KoMain[idx];

  const c1KoTolerance = arch === 'breather' ? 0.08 : arch === 'elite' ? 0.12 : 0.1;
  const hardShift = arch === 'boss' ? -0.06 : arch === 'elite' ? -0.08 : arch === 'breather' ? 0.04 : 0;
  const c1ClearFloor = Math.max(0.65, Math.min(0.98, COHORT_TARGETS.c1ClearFloor[idx] + hardShift));
  const c1TimeoutCap = Math.min(
    0.38,
    COHORT_TARGETS.c1TimeoutCap[idx] + (arch === 'boss' || arch === 'elite' ? 0.08 : 0)
  );
  const c1Star3Target = Math.max(0.2, Math.min(0.85, COHORT_TARGETS.c1Star3Main[idx] + hardShift));
  const c1Star3Floor = Math.max(0.1, c1Star3Target - 0.12);
  const c2KoFloor = Math.max(0.78, Math.min(0.98, COHORT_TARGETS.c2KoFloor[idx] + hardShift));

  const baseWager2 =
    w < 2
      ? null
      : arch === 'boss'
        ? COHORT_TARGETS.c2Wager2Boss[idx]
        : arch === 'breather'
          ? Math.min(0.8, (COHORT_TARGETS.c2Wager2Main[idx] ?? 0.6) + 0.08)
          : arch === 'elite'
            ? Math.max(0.45, (COHORT_TARGETS.c2Wager2Main[idx] ?? 0.55) - 0.08)
            : COHORT_TARGETS.c2Wager2Main[idx];

  const c3KoFloor = Math.max(0.38, Math.min(0.85, COHORT_TARGETS.c3KoFloor[idx] + hardShift));
  const c4MinFighterKoFloor = Math.max(
    0.38,
    Math.min(0.85, COHORT_TARGETS.c4MinFighterKoFloor[idx] + hardShift)
  );
  const expertStar3Floor =
    arch === 'boss'
      ? Math.max(0.2, [0.75, 0.5, 0.4, 0.3, 0.25][idx])
      : Math.max(0.18, [0.78, 0.55, 0.45, 0.35, 0.28][idx] + hardShift);

  return {
    archetype: arch,
    world: w,
    c1ClearFloor,
    c1KoTarget,
    c1KoTolerance,
    c1TimeoutCap,
    c1Star3Target,
    c1Star3Floor,
    c2KoFloor,
    c2Wager2KoTarget: baseWager2,
    c2Wager2KoMin: baseWager2 !== null ? COHORT_TARGETS.c2Wager2Band[0] : null,
    c2Wager2KoMax: baseWager2 !== null ? COHORT_TARGETS.c2Wager2Band[1] : null,
    c3KoFloor,
    c4MinFighterKoFloor,
    c4MaxClockLeftCap: arch === 'boss' ? COHORT_TARGETS.bossMaxClockLeft : 0.68,
    expertStar3Floor,
    minAvgWinSets:
      arch === 'boss'
        ? COHORT_TARGETS.bossMinAvgWinSets[idx]
        : arch === 'elite'
          ? COHORT_TARGETS.eliteMinAvgWinSets[idx]
          : arch === 'trial'
            ? 5
            : 4,
    minSingleWinSets: arch === 'boss' ? 5 : 4,
  };
};

// Backwards-compatible exports mapped to the realistic C1 / C2 target curves
export const WIN_TARGETS = {
  bare: COHORT_TARGETS.c1KoMain,
  typical: COHORT_TARGETS.c1KoMain,
  invested: COHORT_TARGETS.c2KoFloor,
} as const;

export const STAR_TARGETS = {
  bareClearFloor: COHORT_TARGETS.c1ClearFloor,
  investedClearFloor: COHORT_TARGETS.c2KoFloor,
  investedStar3: COHORT_TARGETS.c1Star3Main,
  investedStar3Floor: [0.53, 0.4, 0.33, 0.26, 0.2] as const,
  expertStar3Floor: [0.78, 0.55, 0.45, 0.35, 0.28] as const,
} as const;

export interface StarTargets {
  bareClearFloor: number;
  investedClearFloor: number;
  bareKo: number;
  investedKo: number;
  investedStar3: number;
  investedStar3Floor: number;
  expertStar3Floor: number;
}

export const winTargets = (level: LevelDef): { bare: number; invested: number; typical: number } => {
  const t = cohortTargets(level);
  return { bare: t.c1KoTarget, typical: t.c1KoTarget, invested: t.c2KoFloor };
};

export const starTargets = (level: LevelDef): StarTargets => {
  const t = cohortTargets(level);
  return {
    bareClearFloor: t.c1ClearFloor,
    investedClearFloor: t.c2KoFloor,
    bareKo: t.c1KoTarget,
    investedKo: t.c2KoFloor,
    investedStar3: t.c1Star3Target,
    investedStar3Floor: t.c1Star3Floor,
    expertStar3Floor: t.expertStar3Floor,
  };
};

// ─── Progressive Realistic Campaign Saves ───────────────────────────────────

/** Realistic world-scaled bounty evolutions unlocked once World 1 Boss (1-10) is cleared. */
export const REALISTIC_EVO_COUNTS_BY_WORLD = [0, 3, 6, 10, 14] as const;

const unlockRealisticEvolutions = (save: AdventureSave, targetCount: number): AdventureSave => {
  if (targetCount <= 0 || (save.stars['1-10'] ?? 0) < 1) return save;
  const unlocked = new Set<string>(save.unlockedWeaponEvolutions ?? []);
  for (const slotIndex of [0, 1, 2] as const) {
    if (unlocked.size >= targetCount) break;
    for (const wid of save.armory) {
      if (unlocked.size >= targetCount) break;
      const ev = evolutionsForWeapon(wid).find(e => e.slotIndex === slotIndex);
      if (ev && !unlocked.has(ev.id)) {
        unlocked.add(ev.id);
      }
    }
  }
  return { ...save, unlockedWeaponEvolutions: [...unlocked] };
};

/**
 * Retired hardcoded puzzle belts (`3-2` is no longer forced to a 3-weapon belt during tuning).
 * Kept empty for backwards compatibility with existing imports.
 */
export const PUZZLE_CHARMS: Record<string, string[]> = {};

export type CampaignSaveTier = 'typical' | 'invested';

const realisticSaveCache = new Map<string, AdventureSave>();

/**
 * Builds a realistic, coin-accurate AdventureSave on reaching `level`:
 *  - `'typical'` (`C1`/`C3`/`C4`): Main-path `2★` clears (+ branch ancestors), `~60 × coinMultiplier`
 *    fight coins per cleared stage, and progressive World-scaled bounty evolutions (`W1:0 → W5:14`).
 *  - `'invested'` (`C2`): Main + prior-branch `3★` clears, earned lifetime coins, and `+4` evolutions.
 */
export const realisticCampaignSave = (
  level: LevelDef,
  tier: CampaignSaveTier = 'typical'
): AdventureSave => {
  const key = `${tier}:${level.id}`;
  const hit = realisticSaveCache.get(key);
  if (hit) return hit;

  let save = createNewSave();
  const prior = tier === 'invested' ? levelsBefore(level) : levelsBeforeMain(level);
  const starsPerStage = tier === 'invested' ? 3 : 2;

  for (const l of prior) {
    const runCoins = l.rules.sandbox ? 0 : Math.round(60 * Math.max(1, l.coinMultiplier));
    save = applyLevelResult(save, l, starsPerStage, runCoins).save;
  }

  // Legally claim every reached Golden Rescue Key on the map so C1–C4 stratify across all unlocked fighters!
  for (const k of MAP_KEYS) {
    if (isMapKeyReached(save, k)) save = claimMapKey(save, k.id, k.defaultFighter);
  }

  const w = worldOf(level);
  const baseEvos = REALISTIC_EVO_COUNTS_BY_WORLD[w - 1] ?? 0;
  const targetEvos = baseEvos > 0 ? baseEvos + (tier === 'invested' ? 4 : 0) : 0;
  save = unlockRealisticEvolutions(save, targetEvos);

  realisticSaveCache.set(key, save);
  return save;
};

/** Backwards-compatible campaign save (now realistic with earned coins & progressive evolutions). */
export const campaignSave = (level: LevelDef): AdventureSave =>
  realisticCampaignSave(level, 'typical');

// ─── 4-Cohort Realistic Max-Weapon Ensemble (C1 / C2 / C3 / C4) ────────────

export type CohortId = 'C1' | 'C2' | 'C3' | 'C4';
export const COHORT_IDS: readonly CohortId[] = ['C1', 'C2', 'C3', 'C4'];

export interface CohortRunSpec {
  cohort: CohortId;
  name: 'typicalMaxBelt' | 'investedMaxBelt' | 'slowerHuman' | 'fighterSpread';
  level: LevelDef;
  save: AdventureSave;
  plan: BuildPlan;
  bot: BotProfile;
  relief?: RunReliefOptions;
}

/** Deterministic stratified fighter selection across a level's unlocked fighters (or trial's featured fighter). */
export const stratifiedFighter = (
  save: AdventureSave,
  runIndex: number,
  level: LevelDef
): CharacterName => {
  if (isTrial(level) && level.recommended?.length) return level.recommended[0];
  const pool = save.unlockedFighters.length > 0 ? save.unlockedFighters : [save.selectedFighter];
  return pool[Math.abs(runIndex) % pool.length];
};

export const typicalMaxBeltPlan = (
  level: LevelDef,
  save?: AdventureSave,
  fighter?: CharacterName | 'any'
): BuildPlan => {
  const s = save ?? realisticCampaignSave(level, 'typical');
  const earned = earnedStarsOf(s);
  return {
    stars: Math.round(earned * 0.8),
    fighter: fighter ?? (isTrial(level) && level.recommended?.length ? level.recommended[0] : 'any'),
    treeStyle: 'spread',
    keepCharms: level.starRule?.kind === 'accuracy',
    charms: 'mixed',
    synergyChance: 0.5,
    coinBudgetFrac: 0.75,
    maxTuningTier: 0,
    chaseRecipes: true,
  };
};

export const investedMaxBeltPlan = (
  level: LevelDef,
  save?: AdventureSave,
  fighter?: CharacterName | 'any'
): BuildPlan => {
  const s = save ?? realisticCampaignSave(level, 'invested');
  const earned = earnedStarsOf(s);
  const w = worldOf(level);
  return {
    stars: Math.round(earned * 0.9),
    fighter: fighter ?? (isTrial(level) && level.recommended?.length ? level.recommended[0] : 'any'),
    treeStyle: 'plan',
    keepCharms: level.starRule?.kind === 'accuracy',
    charms: 'solid',
    coinBudgetFrac: 0.85,
    maxTuningTier: w >= 4 ? 2 : w >= 2 ? 1 : 0,
    chaseRecipes: true,
  };
};

/**
 * Build canonical Starfall Cauldron wager relief options for a level (e.g. `Wager +2`:
 * `+50%` foe HP, `20%` faster Parry wind-ups, `2×` coins). Returns `undefined` when Cauldron
 * is unavailable (World 1, tutorial, or `wager === 0`).
 */
export const cauldronWagerRelief = (
  level: LevelDef,
  save: AdventureSave,
  wager: CauldronWagerTier
): RunReliefOptions | undefined => {
  if (wager === 0 || !isCauldronAvailable(level, save)) return undefined;
  return resolveRunReliefOptions(
    level,
    { ...save, coins: Math.max(save.coins, 150), tailwindActive: false },
    { cauldronWager: wager }
  );
};

/**
 * Cohort C1 (`typicalMaxBelt`): PRIMARY HP/timer solver anchor.
 * Realistic 2★ main-path earned coins (`75%` Workshop), `0` weapon tuning, diverse max-slot belt,
 * progressive unlocked evolutions, calibrated `4.0s` human speed (`CALIBRATED_HUMAN_CLEAN`).
 */
export const typicalMaxBelt = (
  level: LevelDef,
  fighter?: CharacterName | 'any'
): CohortRunSpec => {
  const save = realisticCampaignSave(level, 'typical');
  return {
    cohort: 'C1',
    name: 'typicalMaxBelt',
    level,
    save,
    plan: typicalMaxBeltPlan(level, save, fighter),
    bot: CALIBRATED_HUMAN_CLEAN,
  };
};

/**
 * Cohort C2 (`investedMaxBelt`): Upper bracket + Starfall `Wager +2` anchor.
 * Coin-legal `85%` Workshop + capped Tuning (`≤ Tier 1` W2–3, `≤ Tier 2` W4–5), synergy-focused
 * max-slot belt, `+4` evolutions, evaluated on standard (`wager: 0`) or Starfall (`wager: 2`).
 */
export const investedMaxBelt = (
  level: LevelDef,
  opts: { fighter?: CharacterName | 'any'; wager?: CauldronWagerTier; bot?: BotProfile } = {}
): CohortRunSpec => {
  const save = realisticCampaignSave(level, 'invested');
  const wager = opts.wager ?? 0;
  return {
    cohort: 'C2',
    name: 'investedMaxBelt',
    level,
    save,
    plan: investedMaxBeltPlan(level, save, opts.fighter),
    bot: opts.bot ?? CALIBRATED_HUMAN_CLEAN,
    relief: cauldronWagerRelief(level, save, wager),
  };
};

/**
 * Cohort C3 (`slowerHuman`): Sakurai Ep. 254 accessibility floor guardrail.
 * Identical realistic untuned max-slot save/plan to `C1`, played at `5.0s` median cadence (`HUMAN_5S_MEDIAN`).
 */
export const slowerHuman = (
  level: LevelDef,
  fighter?: CharacterName | 'any'
): CohortRunSpec => {
  const save = realisticCampaignSave(level, 'typical');
  return {
    cohort: 'C3',
    name: 'slowerHuman',
    level,
    save,
    plan: typicalMaxBeltPlan(level, save, fighter),
    bot: HUMAN_5S_MEDIAN,
  };
};

/**
 * Cohort C4 (`fighterSpread`): Evaluates EVERY fighter (all 6 canonical fighters by default,
 * or only unlocked fighters when `unlockedOnly: true`) on identical realistic untuned max-slot
 * belts to audit weakest-fighter KO floor and strongest-fighter anti-blowout ceiling.
 */
export const fighterSpread = (
  level: LevelDef,
  opts: { unlockedOnly?: boolean } = {}
): CohortRunSpec[] => {
  const baseSave = realisticCampaignSave(level, 'typical');
  const allFighters: CharacterName[] = FIGHTERS.map(f => f.name);
  const fighters: CharacterName[] = opts.unlockedOnly
    ? baseSave.unlockedFighters.length > 0
      ? [...baseSave.unlockedFighters]
      : [baseSave.selectedFighter]
    : allFighters;

  return fighters.map(fighter => {
    const save: AdventureSave = {
      ...baseSave,
      unlockedFighters: baseSave.unlockedFighters.includes(fighter)
        ? baseSave.unlockedFighters
        : [...baseSave.unlockedFighters, fighter],
      selectedFighter: fighter,
    };
    return {
      cohort: 'C4' as const,
      name: 'fighterSpread' as const,
      level,
      save,
      plan: typicalMaxBeltPlan(level, save, fighter),
      bot: CALIBRATED_HUMAN_CLEAN,
    };
  });
};

// ─── Backwards-Compatible Plan Aliases (Now Realistic & Coin-Legal!) ────────

/**
 * Backwards-compatible alias for `typicalMaxBeltPlan` (retires the old 0-star / 0-weapon `bare`
 * anchor; always uses max unlocked weapon slots and realistic earned-coin progression).
 */
export const barePlan = (level: LevelDef): BuildPlan => typicalMaxBeltPlan(level);

/**
 * Backwards-compatible alias for `investedMaxBeltPlan` (retires fantasy `INV-God`; strictly
 * coin-legal Workshop + capped tuning and legal `ACTIVE_TREE_CAP` skill trees).
 */
export const investedPlan = (level: LevelDef): BuildPlan => investedMaxBeltPlan(level);
