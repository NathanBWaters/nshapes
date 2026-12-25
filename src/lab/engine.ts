/**
 * Summit Peak Pure Simulation Engine (Zero RN / UI imports).
 *
 * Implements:
 *  - Flattened human-scale math (zero exponential cliffs, zero boilerplate compoundingMult)
 *  - 20 Live Run Attributes with Progressive Disclosure (unused 0-stats stay hidden until active!)
 *  - Real 2× Critical Hits (`critPct`, with >100% overflow rolling 3× Super Crits!)
 *  - Exact Subset Trigger Hierarchy (`classifyLabMatch`) + All-Exact-Same Clone Trios
 *  - Belt-ordered `Understudy` mirroring (`labWeaponCount` + `reorderLabWeapon`)
 *  - >100% Multi-Proc Overflow on Blast, Fire, Laser, Ricochet, Echo & Crit
 *  - 38 Physical Board-Changing, Crit, Vitality, Trait-Hunt & Clone Weapons (+ Permanent Evolutions)
 *  - 153 Arena-Roguelike Converter, Economy, Curse, Pattern-Growth & Board-Morph Relics
 *  - Full Cross-Floor RunCarryoverState + Co-Op Multiplayer helpers
 */
import { addGains, gainsBetween, growthBetween, raisedNow } from './growth';
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shading, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { ATTRIBUTE_VALUES, isValidCombination } from '@/utils/gameUtils';
import { allSets } from '@/utils/setMath';
import {
  getLabFighterPassive,
  LAB_ATTR_MAP,
  LAB_ATTRIBUTES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
} from './catalog';
import { labEnemyFor } from './difficulty';
import { LAB_SIGNATURE_ITEM, LAB_SIGNATURE_SHOP_FLOOR } from './signatures';
import type {
  ChainStep,
  LabAttrId,
  LabAttrMeta,
  LabDifficultyId,
  LabFightState,
  LabFloorSummary,
  LabMatchRecord,
  LabPendingTreasureChest,
  LabPresetId,
  LabRarity,
  LabRelicDef,
  LabRunState,
  LabShopOffer,
  LabShopState,
  LabTreasureChestChoice,
  LabWeaponDef,
} from './types';

export const LAB_GRID_COLS = 3;
export const LAB_MAX_WEAPONS = 6;
export const LAB_MAX_BOARD = 18;
export const LAB_MIN_BOARD = 6;
export const LAB_FINAL_FLOOR = 6;
/** Items have caps of their own for the same stat: one with a lower cap adds nothing, and never takes away what another gave. */
const raiseTo = (cap: number, now: number, by: number): number => Math.max(now, Math.min(cap, now + by));

export const LAB_MAX_CHAIN_STEPS = 28;
export const LAB_MAX_ECHO_DEPTH = 2;
export const LAB_MAX_ACTIVE_LINKS = 6;
export const LAB_FAST_MATCH_MS = 5500;
export const LAB_MAX_RETRIES = 2;
/** Default 1-in-3 fight chance (33%) for a Hidden Treasure Chest behind a board card; climbs with Luck! */
export const LAB_BASE_HIDDEN_CHEST_PCT = 33;
export const LAB_MAX_HIDDEN_CHEST_PCT = 85;
export const LAB_EVOLVE_SHOP_COST = 32;
export const LAB_SLOT_FORGE_COST = 20;
export const LAB_LINK_FORGE_COST = 24;
export const LAB_HEAL_COST = 10;

/**
 * Hidden Treasure Chest spawn chance (%) per floor:
 *  - Default 0 Luck -> 33% (~1 in 3 fights!)
 *  - Scales +0.6% per Luck (+15 Luck -> 42%, +35 Luck -> 54%, +60 Luck -> 69%, capped at 85%).
 */
export const computeLabHiddenChestChancePct = (
  luck: number,
  run?: Pick<LabRunState, 'relics'> | null
): number => {
  if (run && relicCount(run, 'dread-banner') > 0) return 100;
  const mapBonus = run ? relicCount(run, 'treasure-map') * 25 : 0;
  const base = Math.min(LAB_MAX_HIDDEN_CHEST_PCT, Math.round(LAB_BASE_HIDDEN_CHEST_PCT + Math.max(0, luck) * 0.6));
  return mapBonus > 0 ? Math.min(100, base + mapBonus) : base;
};

/** Relics that actively turn Shading ON as an active board trait on every floor! */
export const SHADING_ENABLING_RELIC_IDS: ReadonlySet<string> = new Set([
  'obsidian-seal',
  'stripe-loom',
  'chalk-etcher',
  'ink-spectrum',
  'chalk-stencil',
]);

export const hasLabShadingEnabler = (run: Pick<LabRunState, 'weapons' | 'relics'>): boolean =>
  run.weapons.includes('prism-veil') || run.relics.some(rid => SHADING_ENABLING_RELIC_IDS.has(rid));

const resolveFloorBaseAttributes = (
  run: Pick<LabRunState, 'weapons' | 'relics'>,
  enemyTraits: readonly AttributeName[]
): AttributeName[] => {
  if (run.weapons.includes('prism-veil')) return [...BASE_ATTRS_4];
  const out = [...enemyTraits];
  if (hasLabShadingEnabler(run) && !out.includes('shading')) {
    out.push('shading');
  }
  return out;
};

const BASE_ATTRS_4: AttributeName[] = ['shape', 'color', 'number', 'shading'];
const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;
const SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

/** Maps Lab weapon IDs to real TrioEvo audio voices (`src/audio/voices.ts`) for `band.storyBeat`. */
export const LAB_VOICE_MAP: Readonly<Record<string, string>> = {
  'link-stone': 'connector',
  'blast-powder': 'blast-powder',
  'mirror-shard': 'mirror-shard',
  'clarity-lens': 'clarity-lens',
  'flint-spark': 'flint-spark',
  'echo-stone': 'echo-stone',
  pinata: 'pinata',
  'neat-freak': 'neat-freak',
  'falling-tiles': 'falling-tiles',
  'field-stone': 'field-stone',
  'paint-roller': 'paint-roller',
  'trash-compactor': 'trash-compactor',
  'prismatic-ray': 'prismatic-ray',
  'chaos-shard': 'chaos-shard',
  'rally-horn': 'rally-horn',
  magnet: 'magnet',
  'greedy-chest': 'greedy-chest',
  'war-drum': 'war-drum',
  'prism-compass': 'prismatic-ray',
  'aegis-ward': 'field-stone',
  'overvolt-coil': 'rally-horn',
  'prism-veil': 'clarity-lens',
  'keen-dagger': 'glass-sword',
  'crossbow-sight': 'bounty-poster',
  'glass-lance': 'prismatic-ray',
  'sniper-lens': 'mirror-shard',
  'heart-siphon': 'life-vessel',
  understudy: 'understudy',
  'wild-card': 'wild-card',
  'bingo-card': 'bingo-card',
  'bowling-ball': 'bowling-ball',
  'card-lasso': 'card-lasso',
  'twin-seed': 'twin-seed',
  'polar-opposites': 'polar-opposites',
  'golden-goose': 'golden-goose',
  snowball: 'snowball',
  'clone-mirror': 'twin-seed',
  'world-brush': 'paint-roller',
};

// ─── Deterministic PRNG ───────────────────────────────────────────────────────

export const nextLabRand = (state: { rngState: number }): number => {
  let t = (state.rngState + 0x6d2b79f5) | 0;
  state.rngState = t;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

const pickOne = <T>(arr: readonly T[], rng: () => number): T =>
  arr[Math.floor(rng() * arr.length) % arr.length];

const shuffle = <T>(arr: readonly T[], rng: () => number): T[] => {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
};

// ─── Card & Build Predicates ─────────────────────────────────────────────────

export const hasLabWeapon = (run: Pick<LabRunState, 'weapons'>, id: string): boolean =>
  run.weapons.includes(id);

export const isLabWeaponEvolved = (run: Pick<LabRunState, 'evolvedWeapons'>, id: string): boolean =>
  run.evolvedWeapons.includes(id);

/** Returns the weapon ID(s) mirrored by Understudy on the ordered weapon belt (never Understudy itself). */
export const getUnderstudyTargets = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons'>
): string[] => {
  const idx = run.weapons.indexOf('understudy');
  if (idx < 0) return [];
  const out: string[] = [];
  if (idx > 0 && run.weapons[idx - 1] !== 'understudy') {
    out.push(run.weapons[idx - 1]);
  }
  if (
    run.evolvedWeapons.includes('understudy') &&
    idx + 1 < run.weapons.length &&
    run.weapons[idx + 1] !== 'understudy'
  ) {
    out.push(run.weapons[idx + 1]);
  }
  return out;
};

/** Effective active copies of a weapon (1 if owned + 1 if mirrored by Understudy left/right). */
export const labWeaponCount = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons'>,
  id: string
): number => {
  if (!run.weapons.includes(id)) return 0;
  if (id === 'understudy') return 1;
  let count = 1;
  for (const target of getUnderstudyTargets(run)) {
    if (target === id) count += 1;
  }
  return count;
};

/** Pure belt reordering helper so players can position Understudy beside their strongest weapon! */
export const reorderLabWeapon = (run: LabRunState, fromIdx: number, toIdx: number): LabRunState => {
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= run.weapons.length ||
    toIdx >= run.weapons.length
  ) {
    return run;
  }
  const next = [...run.weapons];
  const [moved] = next.splice(fromIdx, 1);
  next.splice(toIdx, 0, moved);
  return { ...run, weapons: next };
};

export interface LabMatchTraits {
  effectiveAttrs: AttributeName[];
  colorActive: boolean;
  shapeActive: boolean;
  numberActive: boolean;
  shadingActive: boolean;
  // All-Different family (Subset Law: isAllUnique => every active allDiff!)
  isRainbow: boolean;
  isAllDiffShapes: boolean;
  isAllDiffNumbers: boolean;
  isAllDiffShading: boolean;
  isAllUnique: boolean;
  // All-Same family (Subset Law: isAllSameEverything => every active allSame + exact value!)
  allSameColor: boolean;
  allOrange: boolean;
  allBlue: boolean;
  allPurple: boolean;
  allSameShape: boolean;
  allCircles: boolean;
  allTriangles: boolean;
  allBolts: boolean;
  allSameNumber: boolean;
  all1s: boolean;
  all2s: boolean;
  all3s: boolean;
  allSameShading: boolean;
  allSolid: boolean;
  allStriped: boolean;
  allOutline: boolean;
  // Cross-trait prestige pairs
  isAllOrangeCircles: boolean;
  isAllBlueBolts: boolean;
  isAllPurpleTriangles: boolean;
  // Clone / Identical Trio (every active trait >= 2 identical across all 3 cards)
  isAllSameEverything: boolean;
}

/**
 * Pure, wild-safe Set trait classifier enforcing the Exact Subset Trigger Hierarchy:
 *  - `isAllUnique` => `isRainbow` / `isAllDiffShapes` / `isAllDiffNumbers` / `isAllDiffShading` (for all active traits)
 *  - `isAllSameEverything` => all active `allSame*`, exact single-value flags, and cross-trait pairs
 *  - Strictly mutually exclusive (`!(isAllUnique && isAllSameEverything)`) and inactive-trait guarded.
 */
export const classifyLabMatch = (
  liveCards: readonly Card[],
  activeAttributes: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): LabMatchTraits => {
  const effectiveAttrs = activeAttributes.filter(a => a !== simplifiedTrait);
  const colorActive = effectiveAttrs.includes('color');
  const shapeActive = effectiveAttrs.includes('shape');
  const numberActive = effectiveAttrs.includes('number');
  const shadingActive = effectiveAttrs.includes('shading');
  const nonWilds = liveCards.filter(c => !c.isWild);
  const wildCount = liveCards.length - nonWilds.length;

  const isDiff = (attr: AttributeName): boolean => {
    if (!effectiveAttrs.includes(attr) || liveCards.length !== 3) return false;
    if (wildCount >= 2) return true;
    if (wildCount === 1) return nonWilds[0][attr] !== nonWilds[1][attr];
    const [a, b, c] = liveCards;
    return a[attr] !== b[attr] && b[attr] !== c[attr] && a[attr] !== c[attr];
  };
  const isSame = (attr: AttributeName): boolean => {
    if (!effectiveAttrs.includes(attr) || liveCards.length !== 3 || wildCount >= 2) return false;
    if (wildCount === 1) return nonWilds[0][attr] === nonWilds[1][attr];
    const [a, b, c] = liveCards;
    return a[attr] === b[attr] && b[attr] === c[attr];
  };
  const sameVal = <K extends 'color' | 'shape' | 'number' | 'shading'>(attr: K): Card[K] | null =>
    isSame(attr) && nonWilds.length > 0 ? nonWilds[0][attr] : null;

  const isRainbow = isDiff('color');
  const isAllDiffShapes = isDiff('shape');
  const isAllDiffNumbers = isDiff('number');
  const isAllDiffShading = isDiff('shading');
  const isAllUnique = effectiveAttrs.length >= 2 && effectiveAttrs.every(isDiff);

  const cVal = sameVal('color');
  const allSameColor = cVal !== null;
  const sVal = sameVal('shape');
  const allSameShape = sVal !== null;
  const nVal = sameVal('number');
  const allSameNumber = nVal !== null;
  const dVal = sameVal('shading');
  const allSameShading = dVal !== null;
  const isAllSameEverything = effectiveAttrs.length >= 2 && effectiveAttrs.every(isSame);

  return {
    effectiveAttrs,
    colorActive,
    shapeActive,
    numberActive,
    shadingActive,
    isRainbow,
    isAllDiffShapes,
    isAllDiffNumbers,
    isAllDiffShading,
    isAllUnique,
    allSameColor,
    allOrange: cVal === 'red',
    allBlue: cVal === 'green',
    allPurple: cVal === 'purple',
    allSameShape,
    allCircles: sVal === 'oval',
    allTriangles: sVal === 'diamond',
    allBolts: sVal === 'squiggle',
    allSameNumber,
    all1s: nVal === 1,
    all2s: nVal === 2,
    all3s: nVal === 3,
    allSameShading,
    allSolid: dVal === 'solid',
    allStriped: dVal === 'striped',
    allOutline: dVal === 'open',
    isAllOrangeCircles: cVal === 'red' && sVal === 'oval',
    isAllBlueBolts: cVal === 'green' && sVal === 'squiggle',
    isAllPurpleTriangles: cVal === 'purple' && sVal === 'diamond',
    isAllSameEverything,
  };
};

export const relicCount = (run: Pick<LabRunState, 'relics'>, id: string): number =>
  run.relics.filter(r => r === id).length;

export const isLabCardMarked = (card: Card): boolean =>
  Boolean(card.marked || card.magnet || card.chest || card.bounty);

export const targetLabBoardSize = (run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs'>): number => {
  let size = 12 + run.attrs.boardSizeDelta;
  if (hasLabWeapon(run, 'field-stone')) size += 3;
  if (hasLabWeapon(run, 'trash-compactor')) size -= 3;
  size -= relicCount(run, 'cramped-dynamite') * 3;
  size += relicCount(run, 'sprawl-loom') * 3;
  const clamped = Math.max(LAB_MIN_BOARD, Math.min(LAB_MAX_BOARD, size));
  return Math.round(clamped / 3) * 3;
};

// ─── Live Stat Derivation (Single Source of Truth for Engine + HUD) ──────────

export interface LabLiveStats {
  slotPowerTotal: number;
  activeLinks: number;
  blastPct: number;
  firePct: number;
  echoPct: number;
  holoPct: number;
  laserPct: number;
  ricochetPct: number;
  marksCount: number;
  shields: number;
  boltCharge: number;
  rainbowCount: number;
  uniqueCount: number;
  cloneCount: number;
  streak: number;
  luck: number;
  /** First-class 2× Critical Hit % (overflow >100% rolls 3× Super Crits!). */
  critPct: number;
  /** Effective Critical Hit multiplier (2.0× base, 2.5× with Assassin's Edge / Executioner's Crown, +0.25× per Precision Pact + bonusCritMultPct). */
  critMult: number;
  /** Legacy alias kept equal to `critPct` for telemetry compatibility. */
  luckyCritPct: number;
  /** Current / Max Hearts snapshot for Vitality scaling. */
  hearts: number;
  maxHearts: number;
  vitalityBonusDmg: number;
  bonusBaseDmg: number;
  snowballDmg: number;
  goldSpawnPct: number;
  hasShading: boolean;
  coinsHeld: number;
  totalCoinsEarned: number;
  boardSize: number;
  heavyPurseBonus: number;
  procDamageMult: number;
  coinMult: number;
  baseDamageMult: number;
  blastDmgBonus: number;
  fireDmgBonus: number;
  laserDmgBonus: number;
  ricochetDmgBonus: number;
  extraRicochetBounces: number;
  tempBlastBonusPct: number;
  tempFireBonusPct: number;
  tempLaserBonusPct: number;
  tempRicochetBonusPct: number;
  tempEchoBonusPct: number;
  tempCritBonusPct: number;
  rainbowDmgMult: number;
  nonRainbowDmgMult: number;
  boltDmgMult: number;
  nonBoltDmgMult: number;
  uniqueDmgMult: number;
  nonUniqueDmgMult: number;
  cloneDmgMult: number;
  nonCloneDmgMult: number;
}

export const computeLabLiveStats = (
  run: LabRunState,
  fight?: Pick<
    LabFightState,
    | 'slotPower'
    | 'connections'
    | 'board'
    | 'shields'
    | 'streak'
    | 'activeAttributes'
    | 'tempBlastBonusPct'
    | 'tempFireBonusPct'
    | 'tempEchoBonusPct'
    | 'tempLaserBonusPct'
    | 'tempRicochetBonusPct'
    | 'tempCritBonusPct'
    | 'flawlessStacks'
  > | null
): LabLiveStats => {
  const slotArr = fight ? fight.slotPower : run.slotPower;
  const boardSize = fight ? fight.board.length : targetLabBoardSize(run);
  const slotPowerTotal = slotArr.slice(0, boardSize).reduce((s, n) => s + Math.max(0, Math.round(n)), 0);
  const activeLinks = fight
    ? fight.connections.length
    : Math.min(LAB_MAX_ACTIVE_LINKS, run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2);
  const hasShading = fight
    ? fight.activeAttributes.includes('shading')
    : hasLabShadingEnabler(run);

  const marksCount = fight
    ? fight.board.filter(isLabCardMarked).length
    : (hasLabWeapon(run, 'magnet') ? (isLabWeaponEvolved(run, 'magnet') ? 3 : 2) : 0) +
      (hasLabWeapon(run, 'greedy-chest') ? 1 : 0) +
      (hasLabWeapon(run, 'pinata') ? 1 : 0);

  const aegisStartShields = labWeaponCount(run, 'aegis-ward') * (isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2);
  const tardigradeCount = relicCount(run, 'tardigrade-shell');
  const tabbyStartShield = run.fighter === 'Orange Tabby' ? 1 : 0;
  const shields = fight
    ? fight.shields
    : Math.min(5, run.attrs.startingShields + aegisStartShields + tabbyStartShield + tardigradeCount);
  const streak = fight ? fight.streak : 0;

  const boltCharge = run.attrs.boltCharge;
  const rainbowCount = run.attrs.rainbowCount;
  const uniqueCount = run.attrs.uniqueCount;
  const cloneCount = run.attrs.cloneCount ?? 0;

  // ── LUCK (Rarity Odds + Gold Card Drops + Luck Converters) ───────────────
  const fighterLuck = getLabFighterPassive(run.fighter).starterLuck ?? 0;
  const luckyCloverCount = relicCount(run, 'lucky-clover');
  const loadedDiceCount = relicCount(run, 'loaded-dice');
  const leprechaunCount = relicCount(run, 'leprechaun-coin');
  const rabbitsFootCount = relicCount(run, 'rabbits-foot');
  const jackpotCrownCount = relicCount(run, 'jackpot-crown');
  const luckyEdgeCount = relicCount(run, 'lucky-edge');
  const luckyBunnyCount = relicCount(run, 'lucky-bunny');
  const abyssalPearlCount = relicCount(run, 'abyssal-pearl');
  const luck = Math.max(
    0,
    run.attrs.luck +
      fighterLuck +
      luckyCloverCount * 15 +
      loadedDiceCount * 25 +
      leprechaunCount * 15 +
      rabbitsFootCount * 35 +
      jackpotCrownCount * 30 +
      luckyEdgeCount * 10 +
      luckyBunnyCount * 10 +
      abyssalPearlCount * 5
  );
  const goldSpawnPct = Math.min(55, Math.floor(luck / 10) * 5);

  // ── CRIT % (First-Class 2× Critical Hits + >100% 3× Super Crits!) ────────
  const sharpWhetstoneCount = relicCount(run, 'sharp-whetstone');
  const critMintCount = relicCount(run, 'crit-mint');
  const critShrapnelCount = relicCount(run, 'crit-shrapnel');
  const precisionPactCount = relicCount(run, 'precision-pact');
  const tempoEdgeCount = relicCount(run, 'tempo-edge');
  const critEchoCount = relicCount(run, 'crit-echo');
  const razorLinksCount = relicCount(run, 'razor-links');
  const executionerCrownCount = relicCount(run, 'executioners-crown');
  const immortalBloomCount = relicCount(run, 'immortal-bloom');
  const devilsBargainCount = relicCount(run, 'devils-bargain');
  const dreadBannerCount = relicCount(run, 'dread-banner');
  const flawlessCrystalCount = relicCount(run, 'flawless-crystal');
  const flawlessStacks = fight?.flawlessStacks ?? 0;
  const atFullHearts = run.hearts >= run.maxHearts;
  const missingHearts = Math.max(0, run.maxHearts - run.hearts);

  const keenDaggerCrit = labWeaponCount(run, 'keen-dagger') * (isLabWeaponEvolved(run, 'keen-dagger') ? 35 : 20);
  const crossbowCrit = labWeaponCount(run, 'crossbow-sight') * (isLabWeaponEvolved(run, 'crossbow-sight') ? 35 : 25);
  const glassLanceCrit = labWeaponCount(run, 'glass-lance') * (isLabWeaponEvolved(run, 'glass-lance') ? 35 : 25);
  const sniperLensCrit = labWeaponCount(run, 'sniper-lens') * (isLabWeaponEvolved(run, 'sniper-lens') ? 45 : 30);
  const heartSiphonCrit = labWeaponCount(run, 'heart-siphon') * (isLabWeaponEvolved(run, 'heart-siphon') ? 25 : 15);

  const critPct = Math.max(
    0,
    (run.attrs.bonusCritPct ?? 0) +
      keenDaggerCrit +
      crossbowCrit +
      glassLanceCrit +
      sniperLensCrit +
      heartSiphonCrit +
      sharpWhetstoneCount * 15 +
      luckyEdgeCount * Math.floor(luck / 10) * 5 +
      jackpotCrownCount * Math.floor(luck / 10) * 5 +
      critMintCount * 10 +
      critShrapnelCount * 10 +
      precisionPactCount * 30 +
      tempoEdgeCount * streak * 8 +
      critEchoCount * 15 +
      razorLinksCount * activeLinks * 12 +
      executionerCrownCount * 40 +
      (atFullHearts ? immortalBloomCount * 35 : 0) +
      devilsBargainCount * (1 + missingHearts) * 10 +
      dreadBannerCount * 15 +
      flawlessCrystalCount * flawlessStacks * 5 +
      (fight?.tempCritBonusPct ?? 0)
  );
  const critMult =
    2.0 +
    (hasLabWeapon(run, 'keen-dagger') && isLabWeaponEvolved(run, 'keen-dagger') ? 0.5 : 0) +
    (executionerCrownCount > 0 ? 0.5 : 0) +
    precisionPactCount * 0.25 +
    (run.attrs.bonusCritMultPct ?? 0) / 100;
  const luckyCritPct = critPct;

  // ── VITALITY / MAX HEARTS SCALING ────────────────────────────────────────
  const bloodAnvilCount = relicCount(run, 'blood-anvil');
  const titansHeartCount = relicCount(run, 'titans-heart');
  const crimsonPactCount = relicCount(run, 'crimson-pact');
  const vitalityBonusDmg =
    bloodAnvilCount * Math.max(0, run.maxHearts - 4) * 4 +
    titansHeartCount * Math.max(0, run.hearts) * 5 +
    devilsBargainCount * (1 + missingHearts) * 12;

  const bonusBaseDmg = run.attrs.bonusBaseDmg ?? 0;
  const snowballDmg = hasLabWeapon(run, 'snowball') ? (run.attrs.snowballDmg ?? 0) : 0;

  // ── Relic Counts (Specialists, Bridges & Trade-Offs!) ────────────────────
  const copperCoilCount = relicCount(run, 'copper-coil');
  const prismShardCount = relicCount(run, 'prism-shard');
  const emberTinderCount = relicCount(run, 'ember-tinder');
  const bouncerPinCount = relicCount(run, 'bouncer-pin');
  const rainbowFocusCount = relicCount(run, 'rainbow-focus');
  const voltPuristCount = relicCount(run, 'volt-purist');
  const uniquePuristCount = relicCount(run, 'unique-purist');
  const hallOfMirrorsCount = relicCount(run, 'hall-of-mirrors');
  const pyroObsessionCount = relicCount(run, 'pyro-obsession');
  const demolitionPactCount = relicCount(run, 'demolition-pact');
  const prismRefractionCount = relicCount(run, 'prism-refraction');
  const pinballFeverCount = relicCount(run, 'pinball-fever');
  const chromaSupernovaCount = relicCount(run, 'chroma-supernova');
  const infernoCoreCount = relicCount(run, 'inferno-core');
  const omegaAnvilCount = relicCount(run, 'omega-anvil');

  const crampedCount = relicCount(run, 'cramped-dynamite');
  const powderPurseCount = relicCount(run, 'powder-purse');
  const anvilQuakeCount = relicCount(run, 'anvil-quake');
  const boltSurgeCount = relicCount(run, 'bolt-surge');
  const shieldCannonCount = relicCount(run, 'shield-cannon');
  const webForgeCount = relicCount(run, 'web-forge');
  const volatileTethersCount = relicCount(run, 'volatile-tethers');
  const coinBeamCount = relicCount(run, 'coin-beam');
  const emberBlastsCount = relicCount(run, 'ember-blasts');
  const holoFuseCount = relicCount(run, 'holo-fuse');
  const chainRicochetCount = relicCount(run, 'chain-ricochet');
  const markBlastCount = relicCount(run, 'mark-blast');
  const rainbowLinksCount = relicCount(run, 'rainbow-links');
  const smeltersEchoCount = relicCount(run, 'smelters-echo');
  const laserLoomCount = relicCount(run, 'laser-loom');
  const boltBatteryCount = relicCount(run, 'bolt-battery');
  const tempoEngineCount = relicCount(run, 'streak-cascade');
  const ampCoilCount = relicCount(run, 'amplifier-coil');
  const chainReactionCount = relicCount(run, 'chain-reaction');
  const neuralSynapseCount = relicCount(run, 'neural-synapse');

  const blastPowderBonus = labWeaponCount(run, 'blast-powder') * (isLabWeaponEvolved(run, 'blast-powder') ? 45 : 30);
  const compactorBlast = labWeaponCount(run, 'trash-compactor') * 25;

  const blastPenalty =
    prismShardCount * 10 +
    pyroObsessionCount * 20 +
    prismRefractionCount * 15 +
    webForgeCount * 10 +
    volatileTethersCount * 15 +
    coinBeamCount * 15 +
    precisionPactCount * 15 +
    critEchoCount * 15 +
    bloodAnvilCount * 10;

  const blastPct = Math.max(
    0,
    run.attrs.bonusBlastPct +
      blastPowderBonus +
      compactorBlast +
      copperCoilCount * 20 +
      demolitionPactCount * 35 +
      crampedCount * 40 +
      dreadBannerCount * 15 +
      powderPurseCount * Math.floor(run.attrs.totalCoinsEarned / 20) * 10 +
      anvilQuakeCount * Math.floor(slotPowerTotal / 15) * 10 +
      boltSurgeCount * Math.floor(boltCharge / 2) * 10 +
      shieldCannonCount * shields * 20 +
      jackpotCrownCount * Math.floor(luck / 10) * 8 +
      (fight?.tempBlastBonusPct ?? 0) -
      blastPenalty
  );

  const flintBonus = labWeaponCount(run, 'flint-spark') * (isLabWeaponEvolved(run, 'flint-spark') ? 45 : 30);
  const tigerFireBonus = run.fighter === 'Ember Tiger' ? 20 : 0;
  const firePenalty =
    copperCoilCount * 10 +
    bouncerPinCount * 10 +
    demolitionPactCount * 20 +
    leprechaunCount * 15 +
    holoFuseCount * 10 +
    chainRicochetCount * 10 +
    rainbowLinksCount * 10 +
    powderPurseCount * 15 +
    laserLoomCount * 10 +
    boltBatteryCount * 10 +
    luckyEdgeCount * 10 +
    precisionPactCount * 15 +
    tempoEdgeCount * 10;

  const firePct = Math.max(
    0,
    run.attrs.bonusFirePct +
      flintBonus +
      tigerFireBonus +
      emberTinderCount * 20 +
      pyroObsessionCount * 35 +
      crampedCount * 20 +
      tempoEngineCount * streak * 8 +
      (fight?.tempFireBonusPct ?? 0) -
      firePenalty
  );

  const prismRayBonus = labWeaponCount(run, 'prismatic-ray') * (isLabWeaponEvolved(run, 'prismatic-ray') ? 45 : 30);
  const aegisLaser = labWeaponCount(run, 'aegis-ward') * shields * 10;
  const laserPenalty =
    emberTinderCount * 10 +
    pyroObsessionCount * 20 +
    pinballFeverCount * 20 +
    emberBlastsCount * 10 +
    markBlastCount * 10 +
    smeltersEchoCount * 15 +
    infernoCoreCount * 25 +
    critShrapnelCount * 10 +
    razorLinksCount * 10;

  const laserPct = Math.max(
    0,
    run.attrs.bonusLaserPct +
      prismRayBonus +
      aegisLaser +
      prismShardCount * 20 +
      prismRefractionCount * 35 +
      coinBeamCount * Math.floor(run.attrs.totalCoinsEarned / 25) * 10 +
      shieldCannonCount * shields * 15 +
      jackpotCrownCount * Math.floor(luck / 10) * 8 +
      (fight?.tempLaserBonusPct ?? 0) -
      laserPenalty
  );

  const chaosShardBonus = labWeaponCount(run, 'chaos-shard') * (isLabWeaponEvolved(run, 'chaos-shard') ? 50 : 35);
  const platypusRicochet = run.fighter === 'Crafty Platypus' ? 25 : 0;
  const ricochetPenalty =
    prismRefractionCount * 20 +
    leprechaunCount * 15 +
    infernoCoreCount * 25;

  const ricochetPct = Math.max(
    0,
    run.attrs.bonusRicochetPct +
      chaosShardBonus +
      platypusRicochet +
      bouncerPinCount * 20 +
      relicCount(run, 'super-ball') * 20 +
      pinballFeverCount * 35 +
      chainRicochetCount * activeLinks * 12 +
      tempoEngineCount * streak * 8 +
      (fight?.tempRicochetBonusPct ?? 0) -
      ricochetPenalty
  );

  const echoStoneBonus = labWeaponCount(run, 'echo-stone') * (isLabWeaponEvolved(run, 'echo-stone') ? 40 : 25);
  const axolotlEcho = run.fighter === 'Axolotl' ? 20 : 0;
  const coinShimmerCount = relicCount(run, 'coin-shimmer');
  const markEchoCount = relicCount(run, 'mark-echo');
  const echoPct = Math.max(
    0,
    run.attrs.bonusEchoPct +
      echoStoneBonus +
      axolotlEcho +
      coinShimmerCount * Math.floor(run.coins / 30) * 5 +
      markEchoCount * marksCount * 12 +
      boltSurgeCount * Math.floor(boltCharge / 2) * 5 +
      rabbitsFootCount * Math.floor(luck / 10) * 4 +
      tempoEngineCount * streak * 4 +
      (atFullHearts ? immortalBloomCount * 25 : 0) +
      (fight?.tempEchoBonusPct ?? 0)
  );

  const powerMagnetCount = relicCount(run, 'power-magnet');
  const prismVeilHolo = labWeaponCount(run, 'prism-veil') * 35;
  const holoPct = Math.max(
    0,
    run.attrs.bonusHoloPct +
      prismVeilHolo +
      powerMagnetCount * Math.floor(slotPowerTotal / 12) * 10 +
      coinShimmerCount * Math.floor(run.coins / 30) * 10 +
      rabbitsFootCount * Math.floor(luck / 10) * 5
  );

  const heavyPurseCount = relicCount(run, 'heavy-purse');
  const heavyPurseBonus = Math.min(45 * heavyPurseCount, heavyPurseCount * Math.floor(run.coins / 4));
  const luckPearlMult = 1 + abyssalPearlCount * Math.floor(luck / 10) * 0.04;
  const procDamageMult =
    Math.pow(1.85, relicCount(run, 'glass-furnace')) *
    (1 + (run.attrs.bonusChainPct ?? 0) / 100) *
    luckPearlMult;
  const coinMult = Math.max(
    0.45,
    Math.pow(1.75, relicCount(run, 'midas-debt')) *
      Math.pow(1.45, dreadBannerCount) *
      (1 + leprechaunCount * Math.floor(luck / 20) * 0.15) *
      (atFullHearts ? Math.pow(1.25, immortalBloomCount) : 1) *
      Math.pow(0.95, sharpWhetstoneCount) *
      Math.pow(0.85, demolitionPactCount + anvilQuakeCount + titansHeartCount) *
      Math.pow(0.9, heavyPurseCount + shieldCannonCount + neuralSynapseCount) *
      Math.pow(0.8, omegaAnvilCount)
  );

  // 4-Trait Shading bonus (Prism Veil or Boss/Endless 4-Trait Surge!)
  const activeTraitCount = fight ? fight.activeAttributes.length : (hasLabWeapon(run, 'prism-veil') ? 4 : hasLabShadingEnabler(run) ? 3 : 2);
  const fourTraitMult = hasLabWeapon(run, 'prism-veil')
    ? isLabWeaponEvolved(run, 'prism-veil') ? 2.25 : 1.75
    : activeTraitCount >= 4
      ? 1.6
      : 1;

  const crimsonMult = 1 + crimsonPactCount * missingHearts * 0.12;
  const flawlessMult = 1 + flawlessCrystalCount * flawlessStacks * 0.08;
  const boneMatchMult = 1 + (run.attrs.bonusMatchDmgPct ?? 0) / 100;

  const baseDamageMult = Math.max(
    0.45,
    fourTraitMult *
      crimsonMult *
      flawlessMult *
      boneMatchMult *
      luckPearlMult *
      (hasLabWeapon(run, 'echo-stone') ? 0.9 : 1) *
      Math.pow(0.95, luckyCloverCount) *
      Math.pow(0.9, tempoEngineCount + ampCoilCount) *
      Math.pow(0.85, rabbitsFootCount + relicCount(run, 'sprawl-loom') + chainReactionCount) *
      Math.pow(0.75, relicCount(run, 'midas-debt'))
  );

  return {
    slotPowerTotal,
    activeLinks,
    blastPct,
    firePct,
    echoPct,
    holoPct,
    laserPct,
    ricochetPct,
    marksCount,
    shields,
    boltCharge,
    rainbowCount,
    uniqueCount,
    cloneCount,
    streak,
    luck,
    critPct,
    critMult,
    luckyCritPct,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    vitalityBonusDmg,
    bonusBaseDmg,
    snowballDmg,
    goldSpawnPct,
    hasShading,
    coinsHeld: run.coins,
    totalCoinsEarned: run.attrs.totalCoinsEarned,
    boardSize,
    heavyPurseBonus,
    procDamageMult,
    coinMult,
    baseDamageMult,
    blastDmgBonus: copperCoilCount * 4 + demolitionPactCount * 6,
    fireDmgBonus: emberTinderCount * 4 + pyroObsessionCount * 7,
    laserDmgBonus: prismRefractionCount * 5 + relicCount(run, 'northern-lights') * 10,
    ricochetDmgBonus: bouncerPinCount * 3,
    extraRicochetBounces: pinballFeverCount,
    tempBlastBonusPct: fight?.tempBlastBonusPct ?? 0,
    tempFireBonusPct: fight?.tempFireBonusPct ?? 0,
    tempLaserBonusPct: fight?.tempLaserBonusPct ?? 0,
    tempRicochetBonusPct: fight?.tempRicochetBonusPct ?? 0,
    tempEchoBonusPct: fight?.tempEchoBonusPct ?? 0,
    tempCritBonusPct: fight?.tempCritBonusPct ?? 0,
    rainbowDmgMult: 1 + prismShardCount * 0.1 + rainbowFocusCount * 0.5,
    nonRainbowDmgMult: Math.max(0.4, Math.pow(0.75, rainbowFocusCount) * Math.pow(0.7, chromaSupernovaCount)),
    boltDmgMult: 1 + voltPuristCount * 0.55,
    nonBoltDmgMult: Math.max(0.45, Math.pow(0.8, voltPuristCount)),
    uniqueDmgMult: 1 + uniquePuristCount * 0.7,
    nonUniqueDmgMult: Math.max(0.45, Math.pow(0.75, uniquePuristCount)),
    cloneDmgMult: 1 + hallOfMirrorsCount * 1.0,
    nonCloneDmgMult: Math.max(0.45, Math.pow(0.85, hallOfMirrorsCount)),
  };
};

const buildReferencesAttr = (run: Pick<LabRunState, 'weapons' | 'relics' | 'fighter'>, id: LabAttrId): boolean => {
  if (getLabFighterPassive(run.fighter).synergies.includes(id)) return true;
  for (const wid of run.weapons) {
    if (LAB_WEAPON_MAP.get(wid)?.produces.includes(id)) return true;
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (r?.from.includes(id) || r?.to.includes(id)) return true;
  }
  return false;
};

/**
 * Progressive Disclosure Stat Visibility:
 * Hides any stat currently at 0 / unused in the player's build so expanding to 20 nodes
 * keeps the HUD dead-simple and lets new stats bloom into view as your build grows!
 */
export const getVisibleLabAttributes = (
  run: LabRunState,
  fight: Pick<LabFightState, 'simplifiedTrait'> | null,
  stats: LabLiveStats,
  _activeStep?: ChainStep | null
): LabAttrMeta[] => {
  return LAB_ATTRIBUTES.filter(attr => {
    if (attr.id === 'coins') return true;
    switch (attr.id) {
      case 'slot_power': return stats.slotPowerTotal > 0;
      case 'links': return stats.activeLinks > 0;
      case 'blast': return stats.blastPct > 0;
      case 'fire': return stats.firePct > 0;
      case 'echo': return stats.echoPct > 0;
      case 'holo': return stats.holoPct > 0;
      case 'board': return stats.boardSize !== 12 || stats.hasShading || Boolean(fight?.simplifiedTrait);
      case 'laser': return stats.laserPct > 0;
      case 'ricochet': return stats.ricochetPct > 0;
      case 'marks': return stats.marksCount > 0;
      case 'shields': return stats.shields > 0;
      case 'bolts': return stats.boltCharge > 0;
      case 'rainbow': return stats.rainbowCount > 0 && buildReferencesAttr(run, 'rainbow');
      case 'prism': return stats.uniqueCount > 0 && buildReferencesAttr(run, 'prism');
      case 'streak': return stats.streak > 0 && buildReferencesAttr(run, 'streak');
      case 'luck': return stats.luck > 0;
      case 'crit': return stats.critPct > 0;
      case 'vitality': return buildReferencesAttr(run, 'vitality') || stats.maxHearts > 8 || stats.vitalityBonusDmg > 0;
      case 'clones': return stats.cloneCount > 0 || buildReferencesAttr(run, 'clones');
      default: return false;
    }
  });
};

export const formatLabStatValue = (
  id: LabAttrId,
  stats: LabLiveStats,
  fight?: Pick<LabFightState, 'simplifiedTrait'> | null,
  compact = true
): string => {
  switch (id) {
    case 'slot_power': return `+${stats.slotPowerTotal}`;
    case 'links': return compact ? `${stats.activeLinks}` : `${stats.activeLinks} start`;
    case 'blast': return `${stats.blastPct}%${stats.blastPct >= 100 ? ' ×2!' : ''}`;
    case 'coins': return `${stats.coinsHeld}¢`;
    case 'fire': return `${stats.firePct}%${stats.firePct >= 100 ? ' ×2!' : ''}`;
    case 'echo': return `${stats.echoPct}%${stats.echoPct >= 100 ? ' ×2!' : ''}`;
    case 'holo': return `${stats.holoPct}%`;
    case 'board': {
      const tags: string[] = [compact ? `${stats.boardSize}` : `${stats.boardSize} cards`];
      if (stats.hasShading) tags.push('4T');
      if (fight?.simplifiedTrait) tags.push('−1T');
      return tags.join('·');
    }
    case 'laser': return `${stats.laserPct}%${stats.laserPct >= 100 ? ' ×2!' : ''}`;
    case 'ricochet': return `${stats.ricochetPct}%${stats.ricochetPct >= 100 ? ' ×2!' : ''}`;
    case 'marks': return `${stats.marksCount}`;
    case 'shields': return `${stats.shields}`;
    case 'bolts': return `${stats.boltCharge}`;
    case 'rainbow': return `${stats.rainbowCount}`;
    case 'prism': return `${stats.uniqueCount}`;
    case 'streak': return `${stats.streak}×`;
    case 'luck': return `+${stats.luck}`;
    case 'crit': return `${stats.critPct}%${stats.critPct > 100 ? ' ×3!' : ''}`;
    case 'vitality': return `${stats.hearts}/${stats.maxHearts}♥`;
    case 'clones': return `${stats.cloneCount}`;
  }
};

export const isLabStatOverflow = (id: LabAttrId, stats: LabLiveStats): boolean =>
  (id === 'blast' && stats.blastPct >= 100) ||
  (id === 'fire' && stats.firePct >= 100) ||
  (id === 'echo' && stats.echoPct >= 100) ||
  (id === 'laser' && stats.laserPct >= 100) ||
  (id === 'ricochet' && stats.ricochetPct >= 100) ||
  (id === 'crit' && stats.critPct >= 100);

// ─── Card Generation & Guaranteed Valid SET ──────────────────────────────────

const makeRandomCard = (
  seq: number,
  rng: () => number,
  opts?: {
    activeAttributes?: readonly AttributeName[];
    color?: Color;
    shape?: Shape;
    number?: 1 | 2 | 3;
    shading?: Shading;
    useShading?: boolean;
    holo?: boolean;
    marked?: boolean;
    bonusMoney?: number;
    bonusPoints?: number;
    simplifiedTrait?: AttributeName | null;
    lockedShape?: Shape;
    lockedColor?: Color;
    lockedNumber?: 1 | 2 | 3;
    lockedShading?: Shading;
  }
): Card => {
  const active = opts?.activeAttributes;
  const shapeActive = !active || active.includes('shape');
  const colorActive = !active || active.includes('color');
  const numberActive = !active || active.includes('number');
  const shadingActive = Boolean(opts?.useShading || (active && active.includes('shading')));
  return {
    id: `lab-c-${seq}`,
    shape: !shapeActive || opts?.simplifiedTrait === 'shape'
      ? (opts?.lockedShape ?? 'oval')
      : (opts?.shape ?? pickOne(SHAPES, rng)),
    color: !colorActive || opts?.simplifiedTrait === 'color'
      ? (opts?.lockedColor ?? 'red')
      : (opts?.color ?? pickOne(COLORS, rng)),
    number: !numberActive || opts?.simplifiedTrait === 'number'
      ? (opts?.lockedNumber ?? 1)
      : (opts?.number ?? pickOne(NUMBERS, rng)),
    shading: shadingActive
      ? opts?.simplifiedTrait === 'shading'
        ? (opts.lockedShading ?? 'solid')
        : (opts?.shading ?? pickOne(SHADINGS, rng))
      : 'solid',
    selected: false,
    ...(opts?.holo ? { holo: true } : {}),
    ...(opts?.marked ? { marked: true, magnet: true } : {}),
    ...(opts?.bonusMoney ? { bonusMoney: opts.bonusMoney } : {}),
    ...(opts?.bonusPoints ? { bonusPoints: opts.bonusPoints } : {}),
  };
};

/** Adapts an existing live board in-place when an enemy triggers a mid-fight Trait Shift! */
const adaptBoardForTraits = (
  board: readonly Card[],
  prevAttrs: readonly AttributeName[],
  nextAttrs: readonly AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number }
): Card[] => {
  const prevSet = new Set(prevAttrs);
  const nextSet = new Set(nextAttrs);
  const adapted = board.map(card => ({
    ...card,
    shape: !nextSet.has('shape') ? 'oval' : !prevSet.has('shape') ? pickOne(SHAPES, rng) : card.shape,
    color: !nextSet.has('color') ? 'red' : !prevSet.has('color') ? pickOne(COLORS, rng) : card.color,
    number: !nextSet.has('number') ? 1 : !prevSet.has('number') ? pickOne(NUMBERS, rng) : card.number,
    shading: !nextSet.has('shading') ? 'solid' : !prevSet.has('shading') ? pickOne(SHADINGS, rng) : card.shading,
  }));
  return ensureLabBoardHasSet(adapted, [...nextAttrs], rng, seqRef);
};

const thirdValue = <T>(a: T, b: T, all: readonly T[]): T => {
  if (a === b) return a;
  return all.find(v => v !== a && v !== b) ?? a;
};

/** Guarantee `board` has at least 1 valid SET under `activeAttrs` without breaking badges/slots or locked cards. */
export const ensureLabBoardHasSet = (
  board: Card[],
  activeAttrs: AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number }
): Card[] => {
  if (board.length < 3) return board;
  if (allSets(board, activeAttrs).length > 0) return board;

  const out = [...board];
  let selectable = out
    .map((c, idx) => (!c.locked ? idx : -1))
    .filter(idx => idx >= 0);
  if (selectable.length < 3) {
    // Fallback safety: unlock cards if fewer than 3 are selectable
    for (let idx = 0; idx < out.length && selectable.length < 3; idx++) {
      if (!selectable.includes(idx)) {
        out[idx] = { ...out[idx], locked: false };
        selectable.push(idx);
      }
    }
  }
  const picked = shuffle(selectable, rng);
  const i = picked[0];
  const j = picked[1];
  const k = picked[2];
  const a = out[i];
  const b = out[j];
  const prev = out[k];
  out[k] = {
    ...prev,
    id: `lab-c-${++seqRef.cardSeq}`,
    shape: activeAttrs.includes('shape') ? thirdValue(a.shape, b.shape, SHAPES) : a.shape,
    color: activeAttrs.includes('color') ? thirdValue(a.color, b.color, COLORS) : a.color,
    number: activeAttrs.includes('number') ? thirdValue(a.number, b.number, NUMBERS) : a.number,
    shading: activeAttrs.includes('shading') ? thirdValue(a.shading, b.shading, SHADINGS) : 'solid',
  };
  return out;
};

// ─── Spatial & Link Helpers ──────────────────────────────────────────────────

const neighborsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const r = Math.floor(slot / cols);
  const c = slot % cols;
  const out: number[] = [];
  for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
    const nr = r + dr;
    const nc = c + dc;
    if (nr >= 0 && nc >= 0 && nc < cols) {
      const idx = nr * cols + nc;
      if (idx >= 0 && idx < boardLen) out.push(idx);
    }
  }
  return out;
};

const rowSlotsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const rowStart = Math.floor(slot / cols) * cols;
  const out: number[] = [];
  for (let c = 0; c < cols && rowStart + c < boardLen; c++) out.push(rowStart + c);
  return out;
};

const colSlotsOf = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const col = slot % cols;
  const out: number[] = [];
  for (let s = col; s < boardLen; s += cols) out.push(s);
  return out;
};

const areThreeSlotsTouching = (slots: readonly number[], cols = LAB_GRID_COLS): boolean => {
  if (slots.length !== 3) return false;
  const adj = (a: number, b: number) =>
    Math.abs(Math.floor(a / cols) - Math.floor(b / cols)) + Math.abs((a % cols) - (b % cols)) === 1;
  const [a, b, c] = slots;
  const ab = adj(a, b);
  const bc = adj(b, c);
  const ac = adj(a, c);
  return (ab && bc) || (ab && ac) || (bc && ac);
};

const addRandomLinks = (
  connections: BoardConnection[],
  boardLen: number,
  count: number,
  rng: () => number,
  allowBranch = false
): { connections: BoardConnection[]; addedSlots: number[] } => {
  const out = [...connections];
  const addedSlots: number[] = [];
  const hasEdge = (a: number, b: number) =>
    out.some(c => (c.positionA === a && c.positionB === b) || (c.positionA === b && c.positionB === a));
  const degree = (s: number) => out.filter(c => c.positionA === s || c.positionB === s).length;
  const maxDeg = allowBranch ? 3 : 2;
  const maxTotal = Math.min(LAB_MAX_ACTIVE_LINKS, Math.floor(boardLen * 0.5));

  for (let n = 0; n < count; n++) {
    if (out.length >= maxTotal) break;
    const candidates: [number, number][] = [];
    for (let a = 0; a < boardLen; a++) {
      if (degree(a) >= maxDeg) continue;
      for (const b of neighborsOf(a, boardLen)) {
        if (b <= a || degree(b) >= maxDeg || hasEdge(a, b)) continue;
        candidates.push([a, b]);
      }
    }
    if (candidates.length === 0) {
      for (let a = 0; a < boardLen; a++) {
        if (degree(a) >= maxDeg) continue;
        for (let b = a + 1; b < boardLen; b++) {
          if (degree(b) >= maxDeg || hasEdge(a, b)) continue;
          candidates.push([a, b]);
        }
      }
    }
    if (candidates.length === 0) break;
    const [a, b] = pickOne(candidates, rng);
    out.push({ id: `lab-link-${a}-${b}-${out.length}-${n}`, positionA: a, positionB: b, createdAt: 0 });
    addedSlots.push(a, b);
  }
  return { connections: out, addedSlots: [...new Set(addedSlots)] };
};

const snapConnectedComponents = (
  connections: readonly BoardConnection[],
  seedSlots: readonly number[],
  maxHops = 1
): { remaining: BoardConnection[]; extraSlots: number[]; snappedEdgeCount: number } => {
  if (connections.length === 0) return { remaining: [], extraSlots: [], snappedEdgeCount: 0 };
  const seedSet = new Set(seedSlots);
  const visited = new Set<number>(seedSlots);
  const snappedEdgeIds = new Set<string>();
  let frontier = [...seedSlots];

  for (let hop = 0; hop < maxHops && frontier.length > 0; hop++) {
    const nextFrontier: number[] = [];
    for (const cur of frontier) {
      for (const edge of connections) {
        if (edge.positionA === cur) {
          snappedEdgeIds.add(edge.id);
          if (!visited.has(edge.positionB)) {
            visited.add(edge.positionB);
            nextFrontier.push(edge.positionB);
          }
        } else if (edge.positionB === cur) {
          snappedEdgeIds.add(edge.id);
          if (!visited.has(edge.positionA)) {
            visited.add(edge.positionA);
            nextFrontier.push(edge.positionA);
          }
        }
      }
    }
    frontier = nextFrontier;
  }

  const remaining: BoardConnection[] = [];
  let snappedEdgeCount = 0;
  for (const edge of connections) {
    if (snappedEdgeIds.has(edge.id)) {
      snappedEdgeCount += 1;
    } else {
      remaining.push(edge);
    }
  }
  const extraSlots = [...visited].filter(s => !seedSet.has(s));
  return { remaining, extraSlots, snappedEdgeCount };
};

const sortBoardNeatFreak = (board: Card[]): Card[] => {
  const colorOrder: Record<Color, number> = { red: 0, green: 1, purple: 2 };
  const shapeOrder: Record<Shape, number> = { oval: 0, diamond: 1, squiggle: 2 };
  return [...board].sort((a, b) =>
    (colorOrder[a.color] - colorOrder[b.color]) ||
    (shapeOrder[a.shape] - shapeOrder[b.shape]) ||
    (a.number - b.number)
  );
};

const stampFreshMarks = (
  board: Card[],
  count: number,
  rng: () => number,
  exclude?: ReadonlySet<number>
): number[] => {
  const candidates = shuffle(
    Array.from({ length: board.length }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !exclude?.has(i)),
    rng
  ).slice(0, count);
  for (const s of candidates) {
    board[s] = { ...board[s], marked: true, magnet: true };
  }
  return candidates;
};

export const centerSlotForBoard = (boardLen: number, cols = LAB_GRID_COLS): number => {
  const rows = Math.max(1, Math.ceil(boardLen / cols));
  const midRow = Math.floor((rows - 1) / 2);
  const midCol = Math.floor(cols / 2);
  return Math.min(boardLen - 1, midRow * cols + midCol);
};

// ─── Run Lifecycle ───────────────────────────────────────────────────────────

/** 1:1 Character Start — pick a TrioEvo hero, get their Passive + 2 signature weapons, GO! */
export const createLabRunForFighter = (
  fighter: CharacterName,
  seed = 4242,
  opts?: { difficulty?: LabDifficultyId; unlockedItems?: readonly string[] }
): LabRunState => {
  const passive = getLabFighterPassive(fighter);
  const slotPower = new Array<number>(LAB_MAX_BOARD).fill(0);
  for (const entry of passive.starterSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  if (fighter === 'Cairn Turtle') {
    slotPower[4] = Math.max(slotPower[4] ?? 0, 6);
  }
  const starterGlassPenalty = passive.starterWeapons.includes('glass-lance') ? 1 : 0;
  const maxHearts = Math.max(3, (fighter === 'Panda' ? 6 : 8) - starterGlassPenalty);
  return {
    runId: `lab-${seed}-${passive.id}`,
    seed,
    rngState: seed | 0,
    presetId: passive.id,
    fighter,
    difficulty: opts?.difficulty ?? 'standard',
    unlockedItems: [...(opts?.unlockedItems ?? [])],
    floor: 1,
    phase: 'fight',
    hearts: maxHearts,
    maxHearts,
    coins: passive.starterCoins,
    hints: 3,
    retriesLeft: LAB_MAX_RETRIES,
    floorEntrySnapshot: null,
    weapons: [...passive.starterWeapons],
    evolvedWeapons: [],
    relics: [],
    slotPower,
    attrs: {
      bonusBlastPct: 0,
      bonusFirePct: 0,
      bonusEchoPct: 0,
      bonusHoloPct: 0,
      bonusLaserPct: 0,
      bonusRicochetPct: 0,
      bonusCritPct: 0,
      luck: 0,
      startingLinks: passive.starterLinks ?? 0,
      startingShields: 0,
      boardSizeDelta: 0,
      boltCharge: 0,
      rainbowCount: 0,
      uniqueCount: 0,
      cloneCount: 0,
      bonusBaseDmg: 0,
      bonusMatchDmgPct: 0,
      bonusChainPct: 0,
      bonusCoinPerMatch: 0,
      bonusCritMultPct: 0,
      snowballDmg: 0,
      nextRelicDuplicate: 0,
      totalCoinsEarned: passive.starterCoins,
      totalCardsBurned: 0,
      totalBlastsTriggered: 0,
    },
    freeEvoTokens: 0,
    pendingTreasure: null,
    shop: null,
    lockedShopOffers: [],
    lastVictory: null,
    lastFloorNumber: null,
    lastFloorEnemyName: null,
    lastFloorHistory: [],
    lastFloorSourceDamage: {},
    lastFloorSourceCoins: {},
    lastFloorSourceTriggers: {},
    floorDamageHistory: [],
    stats: {
      floorsCleared: 0,
      totalMatches: 0,
      totalDamage: 0,
      biggestChainDamage: 0,
      longestChainSteps: 0,
      totalBlasts: 0,
      totalLasers: 0,
      totalRicochets: 0,
      totalEchoes: 0,
      totalLinksSnapped: 0,
      totalCrits: 0,
      totalHeals: 0,
      chestsOpened: 0,
      shopBuys: 0,
      shopRerolls: 0,
    },
  };
};

export const createLabRun = (
  presetId: LabPresetId = 'links_coins_bombs',
  seed = 4242,
  fighterOverride?: CharacterName
): LabRunState => {
  const preset = LAB_PRESETS.find(p => p.id === presetId) ?? LAB_PRESETS[0];
  const fighter = fighterOverride ?? preset.fighter;
  const slotPower = new Array<number>(LAB_MAX_BOARD).fill(0);
  for (const entry of preset.startingSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  if (fighter === 'Cairn Turtle') {
    slotPower[4] = Math.max(slotPower[4] ?? 0, 6);
  }
  const maxHearts = fighter === 'Panda' ? 6 : 8;
  return {
    runId: `lab-${seed}-${preset.id}`,
    seed,
    rngState: seed | 0,
    presetId: preset.id,
    fighter,
    floor: 1,
    phase: 'fight',
    hearts: maxHearts,
    maxHearts,
    coins: preset.startingCoins,
    hints: 3,
    retriesLeft: LAB_MAX_RETRIES,
    floorEntrySnapshot: null,
    weapons: [...preset.weapons],
    evolvedWeapons: [...(preset.evolvedWeapons ?? [])],
    relics: [...preset.relics],
    slotPower,
    attrs: {
      bonusBlastPct: 0,
      bonusFirePct: 0,
      bonusEchoPct: 0,
      bonusHoloPct: 0,
      bonusLaserPct: 0,
      bonusRicochetPct: 0,
      bonusCritPct: 0,
      luck: preset.startingLuck ?? 0,
      startingLinks: preset.startingLinks,
      startingShields: 0,
      boardSizeDelta: 0,
      boltCharge: 0,
      rainbowCount: 0,
      uniqueCount: 0,
      cloneCount: 0,
      bonusBaseDmg: 0,
      bonusMatchDmgPct: 0,
      bonusChainPct: 0,
      bonusCoinPerMatch: 0,
      bonusCritMultPct: 0,
      snowballDmg: 0,
      nextRelicDuplicate: 0,
      totalCoinsEarned: preset.startingCoins,
      totalCardsBurned: 0,
      totalBlastsTriggered: 0,
    },
    freeEvoTokens: 0,
    pendingTreasure: null,
    shop: null,
    lockedShopOffers: [],
    lastVictory: null,
    lastFloorNumber: null,
    lastFloorEnemyName: null,
    lastFloorHistory: [],
    lastFloorSourceDamage: {},
    lastFloorSourceCoins: {},
    lastFloorSourceTriggers: {},
    floorDamageHistory: [],
    stats: {
      floorsCleared: 0,
      totalMatches: 0,
      totalDamage: 0,
      biggestChainDamage: 0,
      longestChainSteps: 0,
      totalBlasts: 0,
      totalLasers: 0,
      totalRicochets: 0,
      totalEchoes: 0,
      totalLinksSnapped: 0,
      totalCrits: 0,
      totalHeals: 0,
      chestsOpened: 0,
      shopBuys: 0,
      shopRerolls: 0,
    },
  };
};

export const startLabFloor = (
  run: LabRunState,
  opts?: {
    foeMaxHpOverride?: number;
    coopPartySize?: number;
    preserveEntrySnapshot?: boolean;
    /** You were already on this floor (a co-op page that was closed and opened again): what starting it pays or costs has been settled. */
    rejoining?: boolean;
    forceHiddenChestSlot?: number;
  }
): { run: LabRunState; fight: LabFightState } => {
  // Preserve any Locked unsold offers from the Shop into the next floor's Shop!
  const carriedLocks = run.shop
    ? run.shop.offers.filter(o => !o.sold && o.locked).map(o => ({ ...o }))
    : run.lockedShopOffers;
  const entrySnapshot = (opts?.preserveEntrySnapshot || opts?.rejoining) && run.floorEntrySnapshot
    ? run.floorEntrySnapshot
    : {
        floor: run.floor,
        hearts: run.hearts,
        maxHearts: run.maxHearts,
        coins: run.coins,
        hints: run.hints,
        weapons: [...run.weapons],
        evolvedWeapons: [...run.evolvedWeapons],
        relics: [...run.relics],
        slotPower: [...run.slotPower],
        attrs: { ...run.attrs },
        stats: { ...run.stats },
        floorDamageHistoryLen: run.floorDamageHistory?.length ?? 0,
        rngState: run.rngState,
      };
  const nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    phase: 'fight',
    pendingTreasure: null,
    retriesLeft: run.retriesLeft ?? LAB_MAX_RETRIES,
    floorEntrySnapshot: entrySnapshot,
    lockedShopOffers: carriedLocks,
  };
  // Piggy Bank: entering each floor pays +20% interest on unspent Coins (max +40¢ per stack)!
  const piggyCount = relicCount(nextRun, 'piggy-bank');
  // A new try starts from the coins you had before it was paid, so it is paid again.
  if (!opts?.rejoining && piggyCount > 0 && nextRun.coins > 0) {
    const interest = Math.min(40 * piggyCount, Math.floor(nextRun.coins * 0.2 * piggyCount));
    if (interest > 0) {
      nextRun.coins += interest;
      nextRun.attrs.totalCoinsEarned += interest;
    }
  }
  // Blood Tribute (crimson-pact): start each floor −1 Heart (min 1) for +25¢ clear & missing-Heart DMG!
  const crimsonPact = relicCount(nextRun, 'crimson-pact');
  if (!opts?.rejoining && crimsonPact > 0 && nextRun.hearts > 1) {
    nextRun.hearts = Math.max(1, nextRun.hearts - crimsonPact);
  }
  const rng = () => nextLabRand(nextRun);
  const enemy = labEnemyFor(run.floor, run.difficulty);
  const partyMult = Math.max(1, Math.min(8, Math.floor(opts?.coopPartySize ?? 1)));
  const foeHpMult =
    1 +
    relicCount(nextRun, 'dread-banner') * 0.25 +
    relicCount(nextRun, 'cursed-hook') * 0.15;
  const effectiveMaxHp = Math.max(
    1,
    Math.round(opts?.foeMaxHpOverride ?? enemy.hp * partyMult * foeHpMult)
  );
  const boardSize = targetLabBoardSize(nextRun);
  const seqRef = { cardSeq: 0 };
  const baseAttributes: AttributeName[] = resolveFloorBaseAttributes(nextRun, enemy.startTraits);
  const useShading = baseAttributes.includes('shading');

  const slotPower = [...nextRun.slotPower];
  while (slotPower.length < LAB_MAX_BOARD) slotPower.push(0);

  // Field Stone stamps permanent bottom-row opening Slot Power (doubled by Understudy!)
  const fieldCopies = labWeaponCount(nextRun, 'field-stone');
  if (fieldCopies > 0) {
    const add = (isLabWeaponEvolved(nextRun, 'field-stone') ? 4 : 2) * fieldCopies;
    for (let s = Math.max(0, boardSize - LAB_GRID_COLS); s < boardSize; s++) {
      slotPower[s] = (slotPower[s] ?? 0) + add;
    }
  }

  // Cairn Turtle guarantees its center Living Anvil spot starts at >= +6 Slot Power
  if (nextRun.fighter === 'Cairn Turtle') {
    const center = centerSlotForBoard(boardSize);
    slotPower[center] = Math.max(slotPower[center] ?? 0, 6);
  }

  const openingSlotPower = [...slotPower];
  const openingStats = computeLabLiveStats(nextRun);

  // Deal fresh board (locking inactive traits & rolling Gold Cards from Luck!)
  let board: Card[] = [];
  for (let i = 0; i < boardSize; i++) {
    const luckyGold = openingStats.goldSpawnPct > 0 && rng() * 100 < openingStats.goldSpawnPct ? 4 : 0;
    board.push(
      makeRandomCard(++seqRef.cardSeq, rng, {
        activeAttributes: baseAttributes,
        useShading,
        bonusMoney: luckyGold || undefined,
      })
    );
  }

  // Opening Holo cards from Field Stone evolved or high Holo %
  const openingHoloCount =
    (hasLabWeapon(nextRun, 'field-stone') && isLabWeaponEvolved(nextRun, 'field-stone') ? 2 * fieldCopies : 0) +
    Math.min(3, Math.floor(openingStats.holoPct / 35));
  const holoSlots = shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount);
  for (const s of holoSlots) {
    board[s] = { ...board[s], holo: true };
  }

  // Magnet opening Marks
  if (hasLabWeapon(nextRun, 'magnet')) {
    const wantMarks = isLabWeaponEvolved(nextRun, 'magnet') ? 3 : 2;
    stampFreshMarks(board, wantMarks, rng);
  }

  // Greedy Chest opening Treasure Chest
  if (hasLabWeapon(nextRun, 'greedy-chest')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const cSlot = avail[0] ?? 0;
    board[cSlot] = { ...board[cSlot], chest: 9, bonusMoney: (board[cSlot].bonusMoney ?? 0) + 3 };
  }

  // Piñata opening Sticky card
  if (hasLabWeapon(nextRun, 'pinata')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const pSlot = avail[0] ?? Math.floor(rng() * boardSize);
    board[pSlot] = { ...board[pSlot], health: 2, bounty: isLabWeaponEvolved(nextRun, 'pinata') ? 55 : 35 };
  }

  // Wild Card opening roll (20% / 35% Holo Wild on board!)
  if (hasLabWeapon(nextRun, 'wild-card')) {
    const evoWild = isLabWeaponEvolved(nextRun, 'wild-card');
    const wildChance = Math.min(0.75, (evoWild ? 0.35 : 0.2) * labWeaponCount(nextRun, 'wild-card'));
    if (rng() < wildChance) {
      const wSlot = Math.floor(rng() * boardSize);
      board[wSlot] = { ...board[wSlot], isWild: true, holo: true };
    }
  }

  // Golden Goose places 1 fragile Golden Egg on an unmarked card!
  let goldenEggSlot: number | null = null;
  if (hasLabWeapon(nextRun, 'golden-goose')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !board[i].isWild), rng);
    goldenEggSlot = avail[0] ?? 0;
    board[goldenEggSlot] = { ...board[goldenEggSlot], goldenEgg: true };
  }

  // Bounty Warrant picks a Wanted color or shape and Marks all matching cards!
  let wantedTrait: { attr: 'color' | 'shape'; value: string } | null = null;
  if (relicCount(nextRun, 'bounty-warrant') > 0) {
    const pickColor = baseAttributes.includes('color') && (!baseAttributes.includes('shape') || rng() < 0.5);
    wantedTrait = pickColor
      ? { attr: 'color', value: pickOne(COLORS, rng) }
      : { attr: 'shape', value: pickOne(SHAPES, rng) };
    for (let i = 0; i < board.length; i++) {
      if (board[i][wantedTrait.attr] === wantedTrait.value) {
        board[i] = { ...board[i], marked: true };
      }
    }
  }

  // Cryo Capacitor freezes 1 card for 3 matches (safe for >= 6 board cards!)
  let cryoSlot: number | null = null;
  let cryoMatchesLeft = 0;
  if (relicCount(nextRun, 'cryo-capacitor') > 0 && boardSize >= 6) {
    const avail = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(i => i !== goldenEggSlot && !board[i].isWild),
      rng
    );
    cryoSlot = avail[0] ?? 0;
    cryoMatchesLeft = 3;
    board[cryoSlot] = { ...board[cryoSlot], frozen: 3, locked: true };
  }

  if (hasLabWeapon(nextRun, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
    // Re-locate slot indices for goldenEgg & cryo after Neat Freak sort!
    if (goldenEggSlot !== null) {
      const foundEgg = board.findIndex(c => Boolean(c.goldenEgg));
      goldenEggSlot = foundEgg >= 0 ? foundEgg : null;
    }
    if (cryoSlot !== null) {
      const foundCryo = board.findIndex(c => (c.frozen ?? 0) > 0);
      cryoSlot = foundCryo >= 0 ? foundCryo : null;
    }
  }
  board = ensureLabBoardHasSet(board, baseAttributes, rng, seqRef);

  // Starting Links carried across floors + Sprawl Loom bonus!
  const startingLinkCount = Math.min(LAB_MAX_ACTIVE_LINKS, nextRun.attrs.startingLinks + relicCount(nextRun, 'sprawl-loom') * 2);
  const { connections } = addRandomLinks(
    [],
    boardSize,
    startingLinkCount,
    rng,
    hasLabWeapon(nextRun, 'link-stone') && isLabWeaponEvolved(nextRun, 'link-stone')
  );

  // Starting Overshields (Aegis Ward + Orange Tabby Scrappy + Tardigrade Ward + persistent run shields)
  const aegisShields = labWeaponCount(nextRun, 'aegis-ward') * (isLabWeaponEvolved(nextRun, 'aegis-ward') ? 3 : 2);
  const tabbyShield = nextRun.fighter === 'Orange Tabby' ? 1 : 0;
  const tardigradeShields = relicCount(nextRun, 'tardigrade-shell');
  const shields = Math.min(5, nextRun.attrs.startingShields + aegisShields + tabbyShield + tardigradeShields);

  // Hidden Treasure Chest behind a card: 33% at 0 Luck, +0.6%/Luck, +25%/Treasure Map, 100% w/ Dread Banner!
  const chestChancePct = computeLabHiddenChestChancePct(openingStats.luck, nextRun);
  let hiddenChestSlot: number | null = null;
  if (typeof opts?.forceHiddenChestSlot === 'number' && opts.forceHiddenChestSlot >= 0 && opts.forceHiddenChestSlot < boardSize) {
    hiddenChestSlot = Math.floor(opts.forceHiddenChestSlot);
  } else if (rng() * 100 < chestChancePct) {
    const cleanSlots = Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !board[i].locked);
    const pool = cleanSlots.length > 0 ? cleanSlots : Array.from({ length: boardSize }, (_, i) => i);
    hiddenChestSlot = pickOne(pool, rng);
  }

  const fight: LabFightState = {
    floor: nextRun.floor,
    enemy,
    foeHp: effectiveMaxHp,
    foeMaxHp: effectiveMaxHp,
    timeLeftMs: enemy.timerSec * 1000,
    timerTotalMs: enemy.timerSec * 1000,
    board,
    connections,
    slotPower,
    openingSlotPower,
    activeAttributes: [...baseAttributes],
    baseAttributes,
    traitShifted: false,
    traitShiftBanner: null,
    simplifiedTrait: null,
    clarityMatchesLeft: 0,
    shields,
    streak: 0,
    lastMatchedSlots: [],
    matches: 0,
    mistakes: 0,
    hintsUsed: 0,
    findTimesMs: [],
    sourceTriggers: {},
    sourceDamage: {},
    sourceCoins: {},
    matchHistory: [],
    lastMatchAtMs: 0,
    elapsedMs: 0,
    damageDealt: 0,
    biggestChainDamage: 0,
    longestChainSteps: 0,
    coinsEarnedThisFight: 0,
    blastsThisFight: 0,
    lasersThisFight: 0,
    ricochetsThisFight: 0,
    echoesThisFight: 0,
    linksSnappedThisFight: 0,
    luckyCritsThisFight: 0,
    critsThisFight: 0,
    superCritsThisFight: 0,
    healsThisFight: 0,
    overhealsThisFight: 0,
    blastedCardsCarry: 0,
    burnedCardsCarry: 0,
    ricochetBounceCarry: 0,
    critTriggerCarry: 0,
    phoenixUsedThisFight: false,
    linkMenderUsedThisFight: false,
    bingoStampedSlots: [],
    bingoCount: 0,
    goldenEggSlot,
    cryoSlot,
    cryoMatchesLeft,
    wantedTrait,
    prevMatchColors: [],
    prevMatchShapes: [],
    flawlessStacks: 0,
    overchargeNextProc: 0,
    caged: false,
    tempEchoBonusPct: 0,
    tempFireBonusPct: 0,
    tempBlastBonusPct: 0,
    tempLaserBonusPct: 0,
    tempRicochetBonusPct: 0,
    tempCritBonusPct: 0,
    cardSeq: seqRef.cardSeq,
    hiddenChestSlot,
    hiddenChestFound: false,
    lastChain: [],
    lastChainId: 0,
    lastChainTotalDamage: 0,
    lastChainTotalCoins: 0,
    status: 'playing',
  };

  return { run: nextRun, fight };
};

/**
 * Retry the current floor after a defeat (up to `LAB_MAX_RETRIES` = 2 per climb!).
 * Restores pre-floor coins, slot power, attrs, and stats, refills Hearts to full `maxHearts`,
 * perturbs the board seed for a fresh deal, and decrements `retriesLeft` by 1.
 */
export const retryLabFloor = (
  run: LabRunState,
  opts?: { foeMaxHpOverride?: number; coopPartySize?: number }
): { run: LabRunState; fight: LabFightState } | null => {
  const remaining = run.retriesLeft ?? 0;
  if (remaining <= 0) return null;
  const nextRetriesLeft = remaining - 1;
  const snap = run.floorEntrySnapshot;
  const retryNumber = LAB_MAX_RETRIES - nextRetriesLeft;
  const baseRng = snap ? snap.rngState : run.rngState;
  const nextRng = (baseRng ^ Math.imul(0x9e3779b9, retryNumber + 1)) | 0;
  const restoredRun: LabRunState = {
    ...run,
    floor: snap ? snap.floor : run.floor,
    phase: 'fight',
    maxHearts: snap ? snap.maxHearts : run.maxHearts,
    hearts: snap ? snap.maxHearts : run.maxHearts,
    coins: snap ? snap.coins : run.coins,
    hints: snap ? snap.hints : run.hints,
    weapons: snap?.weapons ? [...snap.weapons] : [...run.weapons],
    evolvedWeapons: snap?.evolvedWeapons ? [...snap.evolvedWeapons] : [...run.evolvedWeapons],
    relics: snap?.relics ? [...snap.relics] : [...run.relics],
    slotPower: snap ? [...snap.slotPower] : [...run.slotPower],
    attrs: snap ? { ...snap.attrs } : { ...run.attrs },
    stats: snap ? { ...snap.stats } : { ...run.stats },
    floorDamageHistory: snap
      ? (run.floorDamageHistory ?? []).slice(0, snap.floorDamageHistoryLen)
      : run.floorDamageHistory,
    rngState: nextRng,
    retriesLeft: nextRetriesLeft,
    floorEntrySnapshot: snap ?? null,
  };
  return startLabFloor(restoredRun, { ...opts, preserveEntrySnapshot: true });
};

/** Handles a mistaken SET tap: Overshields absorb first, then Phoenix Feather rescues once per wave, then Hearts! */
export const applyLabMistake = (
  run: LabRunState,
  fight: LabFightState,
  opts?: { isCoop?: boolean }
): {
  run: LabRunState;
  fight: LabFightState;
  shielded: boolean;
  phoenixSaved?: boolean;
  caged?: boolean;
  defeated: boolean;
} => {
  if (fight.status !== 'playing' || fight.caged) {
    return { run, fight, shielded: false, defeated: false };
  }
  if (fight.shields > 0) {
    // Tardigrade Ward: when any Shield blocks a mistake, counter-fire a free Ricochet + Laser!
    const tardi = relicCount(run, 'tardigrade-shell');
    if (tardi > 0) {
      const live = computeLabLiveStats(run, fight);
      const ricDmg = Math.round((30 + live.ricochetDmgBonus * 3) * live.procDamageMult * tardi);
      const lasDmg = Math.round((33 + live.laserDmgBonus * 3) * live.procDamageMult * tardi);
      const counterDmg = ricDmg + lasDmg;
      const nextFoeHp = Math.max(0, fight.foeHp - counterDmg);
      const foeWon = nextFoeHp <= 0;
      const chainId = fight.lastChainId + 1;
      const counterSteps: ChainStep[] = [
        {
          id: `tardi-ric-${chainId}`,
          kind: 'ricochet',
          sourceRef: 'relic:tardigrade-shell',
          sourceName: 'Tardigrade Ward',
          icon: 'lorc/turtle-shell',
          accent: '#15803D',
          causeText: `Shield blocked → Counter-Bounce (+${ricDmg} damage)!`,
          badge: `COUNTER +${ricDmg}`,
          damageDelta: ricDmg,
          coinsDelta: 0,
          affectedSlots: Array.from({ length: Math.min(3, fight.board.length) }, (_, i) => i),
          vfx: 'zap',
          weaponVoiceId: 'chaos-shard',
          highlightAttr: 'ricochet',
          sound: 'ricochet',
        },
        {
          id: `tardi-las-${chainId}`,
          kind: 'laser',
          sourceRef: 'relic:tardigrade-shell',
          sourceName: 'Tardigrade Ward',
          icon: 'lorc/turtle-shell',
          accent: '#0284C7',
          causeText: `Shield blocked → Counter-Laser (+${lasDmg} damage)!`,
          badge: `LASER +${lasDmg}`,
          damageDelta: lasDmg,
          coinsDelta: 0,
          affectedSlots: rowSlotsOf(0, fight.board.length),
          vfx: 'beam',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'laser',
          sound: 'laser',
        },
      ];
      return {
        run: {
          ...run,
          stats: {
            ...run.stats,
            totalDamage: run.stats.totalDamage + counterDmg,
            totalRicochets: run.stats.totalRicochets + tardi,
            totalLasers: run.stats.totalLasers + tardi,
            biggestChainDamage: Math.max(run.stats.biggestChainDamage, counterDmg),
            longestChainSteps: Math.max(run.stats.longestChainSteps, counterSteps.length),
          },
        },
        fight: {
          ...fight,
          foeHp: nextFoeHp,
          damageDealt: fight.damageDealt + counterDmg,
          biggestChainDamage: Math.max(fight.biggestChainDamage, counterDmg),
          longestChainSteps: Math.max(fight.longestChainSteps, counterSteps.length),
          ricochetsThisFight: fight.ricochetsThisFight + tardi,
          lasersThisFight: fight.lasersThisFight + tardi,
          shields: fight.shields - 1,
          streak: 0,
          mistakes: fight.mistakes + 1,
          sourceDamage: {
            ...fight.sourceDamage,
            'relic:tardigrade-shell': (fight.sourceDamage['relic:tardigrade-shell'] ?? 0) + counterDmg,
          },
          sourceTriggers: {
            ...fight.sourceTriggers,
            'relic:tardigrade-shell': (fight.sourceTriggers['relic:tardigrade-shell'] ?? 0) + 1,
          },
          lastChain: counterSteps,
          lastChainId: chainId,
          lastChainTotalDamage: counterDmg,
          lastChainTotalCoins: 0,
          status: foeWon ? 'won' : fight.status,
        },
        shielded: true,
        defeated: false,
      };
    }
    return {
      run,
      fight: { ...fight, shields: fight.shields - 1, streak: 0, mistakes: fight.mistakes + 1 },
      shielded: true,
      defeated: false,
    };
  }
  // Unshielded mistake: Snowball cuts in half, Flawless Crystal wipes all stacks!
  const nextSnowball = Math.floor((run.attrs.snowballDmg ?? 0) / 2);
  let runAfterMistakePenalty: LabRunState =
    nextSnowball !== (run.attrs.snowballDmg ?? 0)
      ? { ...run, attrs: { ...run.attrs, snowballDmg: nextSnowball } }
      : run;
  // Nine Lives: every Heart lost adds +12 Set damage for the climb (9 times), and one knockout a floor leaves 1 Heart.
  const nineLives = relicCount(run, 'nine-lives') > 0;
  if (nineLives && (run.attrs.nineLives ?? 0) < 9) {
    const attrs = runAfterMistakePenalty.attrs;
    runAfterMistakePenalty = {
      ...runAfterMistakePenalty,
      attrs: { ...attrs, nineLives: (attrs.nineLives ?? 0) + 1, bonusBaseDmg: (attrs.bonusBaseDmg ?? 0) + 12 },
    };
  }
  const nextHearts = Math.max(0, runAfterMistakePenalty.hearts - 1);
  if (nextHearts <= 0 && nineLives && !fight.nineLivesUsedThisFight) {
    const landed: ChainStep = {
      id: `nine-lives-${fight.lastChainId + 1}`,
      kind: 'heal', sourceRef: 'relic:nine-lives', sourceName: 'Nine Lives', icon: 'lorc/cat', accent: '#DC2626',
      causeText: 'Landed on your feet with 1 heart!', badge: '1 ♥ LEFT',
      damageDelta: 0, coinsDelta: 0, affectedSlots: [], vfx: 'sparkle', highlightAttr: 'vitality', sound: 'shield',
    };
    return {
      run: { ...runAfterMistakePenalty, hearts: 1 },
      fight: {
        ...fight,
        sourceTriggers: { ...fight.sourceTriggers, 'relic:nine-lives': (fight.sourceTriggers['relic:nine-lives'] ?? 0) + 1 },
        nineLivesUsedThisFight: true, flawlessStacks: 0, streak: 0, mistakes: fight.mistakes + 1,
        lastChain: [landed], lastChainId: fight.lastChainId + 1, lastChainTotalDamage: 0, lastChainTotalCoins: 0,
      },
      shielded: false,
      phoenixSaved: true,
      defeated: false,
    };
  }
  if (nextHearts <= 0 && relicCount(runAfterMistakePenalty, 'phoenix-feather') > 0 && !fight.phoenixUsedThisFight) {
    const restored = Math.min(runAfterMistakePenalty.maxHearts, 1);
    const rescueDmg = 35;
    const nextFoeHp = Math.max(0, fight.foeHp - rescueDmg);
    const foeWon = nextFoeHp <= 0;
    const rescueStep: ChainStep = {
      id: `phoenix-${fight.lastChainId + 1}`,
      kind: 'heal',
      sourceRef: 'relic:phoenix-feather',
      sourceName: 'Phoenix Feather',
      icon: 'lorc/feather',
      accent: '#EA580C',
      causeText: `Second Wind! Restored ${restored} Heart & blasted foe!`,
      badge: `+${restored} ♥ · +${rescueDmg} damage`,
      damageDelta: rescueDmg,
      coinsDelta: 0,
      affectedSlots: Array.from({ length: Math.min(6, fight.board.length) }, (_, i) => i),
      vfx: 'explosion',
      weaponVoiceId: 'blast-powder',
      highlightAttr: 'vitality',
      sound: 'blast',
    };
    return {
      run: {
        ...runAfterMistakePenalty,
        hearts: restored,
        stats: {
          ...runAfterMistakePenalty.stats,
          totalDamage: runAfterMistakePenalty.stats.totalDamage + rescueDmg,
          totalHeals: (runAfterMistakePenalty.stats.totalHeals ?? 0) + restored,
        },
      },
      fight: {
        ...fight,
        foeHp: nextFoeHp,
        damageDealt: fight.damageDealt + rescueDmg,
        healsThisFight: fight.healsThisFight + restored,
        sourceDamage: {
          ...fight.sourceDamage,
          'relic:phoenix-feather': (fight.sourceDamage['relic:phoenix-feather'] ?? 0) + rescueDmg,
        },
        sourceTriggers: {
          ...fight.sourceTriggers,
          'relic:phoenix-feather': (fight.sourceTriggers['relic:phoenix-feather'] ?? 0) + 1,
        },
        phoenixUsedThisFight: true,
        flawlessStacks: 0,
        streak: 0,
        mistakes: fight.mistakes + 1,
        lastChain: [rescueStep],
        lastChainId: fight.lastChainId + 1,
        lastChainTotalDamage: rescueDmg,
        lastChainTotalCoins: 0,
        status: foeWon ? 'won' : fight.status,
      },
      shielded: false,
      phoenixSaved: true,
      defeated: false,
    };
  }
  if (nextHearts <= 0 && opts?.isCoop) {
    return {
      run: { ...runAfterMistakePenalty, hearts: 0 },
      fight: { ...fight, flawlessStacks: 0, streak: 0, mistakes: fight.mistakes + 1, caged: true },
      shielded: false,
      caged: true,
      defeated: false,
    };
  }
  const defeated = nextHearts <= 0;
  // Sunken Bell (reckless-bell): losing a Heart unleashes Shockwave (Blast + Cross-Laser + 12% foe current HP)!
  const bellCount = relicCount(runAfterMistakePenalty, 'reckless-bell');
  if (!defeated && bellCount > 0 && fight.foeHp > 0) {
    const live = computeLabLiveStats(runAfterMistakePenalty, fight);
    const pctSlice = Math.max(12, Math.round(fight.foeHp * 0.12));
    const shockDmg = Math.round((44 + 55 + live.blastDmgBonus * 3 + live.laserDmgBonus * 4) * live.procDamageMult) + pctSlice;
    const nextFoeHp = Math.max(0, fight.foeHp - shockDmg);
    const foeWon = nextFoeHp <= 0;
    const chainId = fight.lastChainId + 1;
    const bellStep: ChainStep = {
      id: `bell-${chainId}`,
      kind: 'blast',
      sourceRef: 'relic:reckless-bell',
      sourceName: 'Sunken Bell',
      icon: 'lorc/sonic-boom',
      accent: '#C2410C',
      causeText: `Heart lost → Shockwave Blast + Cross-Laser + 12% HP (+${shockDmg} damage)!`,
      badge: `SHOCKWAVE +${shockDmg}`,
      damageDelta: shockDmg,
      coinsDelta: 0,
      affectedSlots: Array.from({ length: Math.min(6, fight.board.length) }, (_, i) => i),
      vfx: 'explosion',
      weaponVoiceId: 'blast-powder',
      highlightAttr: 'blast',
      sound: 'blast',
    };
    return {
      run: {
        ...runAfterMistakePenalty,
        hearts: nextHearts,
        stats: {
          ...runAfterMistakePenalty.stats,
          totalDamage: runAfterMistakePenalty.stats.totalDamage + shockDmg,
          totalBlasts: runAfterMistakePenalty.stats.totalBlasts + 1,
          totalLasers: runAfterMistakePenalty.stats.totalLasers + 1,
          biggestChainDamage: Math.max(runAfterMistakePenalty.stats.biggestChainDamage, shockDmg),
          longestChainSteps: Math.max(runAfterMistakePenalty.stats.longestChainSteps, 1),
        },
      },
      fight: {
        ...fight,
        foeHp: nextFoeHp,
        damageDealt: fight.damageDealt + shockDmg,
        biggestChainDamage: Math.max(fight.biggestChainDamage, shockDmg),
        longestChainSteps: Math.max(fight.longestChainSteps, 1),
        blastsThisFight: fight.blastsThisFight + 1,
        lasersThisFight: fight.lasersThisFight + 1,
        flawlessStacks: 0,
        streak: 0,
        mistakes: fight.mistakes + 1,
        sourceDamage: {
          ...fight.sourceDamage,
          'relic:reckless-bell': (fight.sourceDamage['relic:reckless-bell'] ?? 0) + shockDmg,
        },
        sourceTriggers: {
          ...fight.sourceTriggers,
          'relic:reckless-bell': (fight.sourceTriggers['relic:reckless-bell'] ?? 0) + 1,
        },
        lastChain: [bellStep],
        lastChainId: chainId,
        lastChainTotalDamage: shockDmg,
        lastChainTotalCoins: 0,
        status: foeWon ? 'won' : fight.status,
      },
      shielded: false,
      defeated: false,
    };
  }
  return {
    run: {
      ...runAfterMistakePenalty,
      hearts: nextHearts,
      phase: defeated ? 'defeat' : runAfterMistakePenalty.phase,
      ...(defeated
        ? {
            lastFloorNumber: fight.floor,
            lastFloorEnemyName: fight.enemy.name,
            lastFloorHistory: fight.matchHistory,
            lastFloorSourceDamage: { ...fight.sourceDamage },
            lastFloorSourceCoins: { ...fight.sourceCoins },
            lastFloorSourceTriggers: { ...fight.sourceTriggers },
            floorDamageHistory: [
              ...(runAfterMistakePenalty.floorDamageHistory ?? []),
              {
                floor: fight.floor,
                foeName: fight.enemy.name,
                totalDamage: fight.damageDealt,
                bySource: { ...fight.sourceDamage },
              },
            ],
          }
        : {}),
    },
    fight: { ...fight, flawlessStacks: 0, streak: 0, mistakes: fight.mistakes + 1, status: defeated ? 'lost' : fight.status },
    shielded: false,
    defeated,
  };
};

/** Co-Op authoritative boss HP sync — reconciles server HP while preserving mid-fight Trait Shifts! */
export const applyCoopLabBossHp = (
  prevRun: LabRunState,
  prevFight: LabFightState,
  nextHp: number,
  nextMaxHp?: number
): { run: LabRunState; fight: LabFightState; traitShifted: boolean } => {
  const safeMax = Math.max(1, Math.round(nextMaxHp ?? prevFight.foeMaxHp));
  const safeHp = Math.max(0, Math.min(safeMax, Math.round(nextHp)));
  if (safeHp === prevFight.foeHp && safeMax === prevFight.foeMaxHp) {
    return { run: prevRun, fight: prevFight, traitShifted: false };
  }
  const run: LabRunState = { ...prevRun };
  const fight: LabFightState = {
    ...prevFight,
    foeHp: safeHp,
    foeMaxHp: safeMax,
  };
  let traitShifted = false;
  if (
    fight.foeHp > 0 &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp <= fight.foeMaxHp * fight.enemy.shiftAtHpPct
  ) {
    const rng = () => nextLabRand(run);
    const seqRef = { cardSeq: fight.cardSeq };
    const nextBase: AttributeName[] = resolveFloorBaseAttributes(run, fight.enemy.shiftTraits);
    const prevActive = [...fight.activeAttributes];
    fight.traitShifted = true;
    fight.baseAttributes = nextBase;
    fight.activeAttributes = [...nextBase];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = fight.enemy.shiftBanner ?? 'TRAIT SHIFT!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef);
    fight.cardSeq = seqRef.cardSeq;
    traitShifted = true;
  }
  return { run, fight, traitShifted };
};

/** Apply an incoming Co-Op combat gift from a teammate (`heal`, `wild_card`, `cleanse`). */
export const applyCoopLabGift = (
  run: LabRunState,
  fight: LabFightState,
  gift: 'heal' | 'wild_card' | 'cleanse'
): { run: LabRunState; fight: LabFightState; label: string } => {
  if (gift === 'heal') {
    const nextHearts = Math.min(run.maxHearts, run.hearts + 1);
    const healed = nextHearts > run.hearts;
    return {
      run: { ...run, hearts: nextHearts },
      fight: {
        ...fight,
        shields: healed ? fight.shields : Math.min(5, fight.shields + 1),
        healsThisFight: fight.healsThisFight + (healed ? 1 : 0),
        overhealsThisFight: fight.overhealsThisFight + (healed ? 0 : 1),
      },
      label: healed ? '+1 ♥ from Ally!' : '+1 Shield from Ally!',
    };
  }
  if (gift === 'wild_card') {
    const board = [...fight.board];
    const targetIdx = board.findIndex(c => !c.holo);
    if (targetIdx >= 0) {
      board[targetIdx] = { ...board[targetIdx], holo: true, bonusPoints: (board[targetIdx].bonusPoints ?? 0) + 6 };
    }
    return {
      run: { ...run, hints: Math.min(5, run.hints + 1) },
      fight: { ...fight, board },
      label: '+1 Holo Card & +1 Hint from Ally!',
    };
  }
  return {
    run,
    fight: {
      ...fight,
      shields: Math.min(5, fight.shields + 1),
      timeLeftMs: Math.min(fight.timerTotalMs, fight.timeLeftMs + 6000),
    },
    label: '+1 Shield & +6s from Ally!',
  };
};

// ─── Core Match & Contraption Chain Resolution ────────────────────────────────

export interface ResolveLabMatchResult {
  valid: boolean;
  run: LabRunState;
  fight: LabFightState;
  steps: ChainStep[];
  totalDamage: number;
  totalCoins: number;
  foeDefeated: boolean;
  isRainbow: boolean;
}

const rollMultiProcCount = (pct: number, rng: () => number, cap: number): number => {
  if (pct <= 0) return 0;
  const guaranteed = Math.floor(pct / 100);
  const rem = pct - guaranteed * 100;
  const extra = rng() * 100 < rem ? 1 : 0;
  return Math.min(cap, guaranteed + extra);
};

export const resolveLabMatch = (
  prevRun: LabRunState,
  prevFight: LabFightState,
  selectedCards: readonly Card[],
  opts?: { isEcho?: boolean }
): ResolveLabMatchResult => {
  if (prevFight.status !== 'playing' || selectedCards.length !== 3) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  const check = isValidCombination([...selectedCards], prevFight.activeAttributes);
  if (!check.isValid) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  const run: LabRunState = {
    ...prevRun,
    attrs: { ...prevRun.attrs },
    slotPower: [...prevRun.slotPower],
    stats: { ...prevRun.stats },
  };
  const fight: LabFightState = {
    ...prevFight,
    board: [...prevFight.board],
    connections: [...prevFight.connections],
    slotPower: [...prevFight.slotPower],
    activeAttributes: [...prevFight.activeAttributes],
    baseAttributes: [...prevFight.baseAttributes],
    findTimesMs: [...prevFight.findTimesMs],
    sourceTriggers: { ...prevFight.sourceTriggers },
    sourceDamage: { ...prevFight.sourceDamage },
    sourceCoins: { ...prevFight.sourceCoins },
    matchHistory: [...prevFight.matchHistory],
    bingoStampedSlots: [...(prevFight.bingoStampedSlots ?? [])],
    bingoCount: prevFight.bingoCount ?? 0,
    goldenEggSlot: prevFight.goldenEggSlot ?? null,
    cryoSlot: prevFight.cryoSlot ?? null,
    cryoMatchesLeft: prevFight.cryoMatchesLeft ?? 0,
    wantedTrait: prevFight.wantedTrait ? { ...prevFight.wantedTrait } : null,
    prevMatchColors: [...(prevFight.prevMatchColors ?? [])],
    prevMatchShapes: [...(prevFight.prevMatchShapes ?? [])],
    flawlessStacks: prevFight.flawlessStacks ?? 0,
    overchargeNextProc: prevFight.overchargeNextProc ?? 0,
  };

  const rng = () => nextLabRand(run);
  const seqRef = { cardSeq: fight.cardSeq };
  const steps: ChainStep[] = [];
  let stepSeq = 0;
  let totalDamage = 0;
  let totalCoins = 0;
  let openingWasRainbow = false;
  let openingWasAllUnique = false;
  let openingWasAllBolts = false;
  let openingWasAllSameEverything = false;
  let openingWasAllDiffShapes = false;
  let openingWasAllDiffNumbers = false;
  let openingWasAllDiffShading = false;
  const chainId = fight.lastChainId + 1;
  const hasShading = hasLabWeapon(run, 'prism-veil');

  // Snapshot the 3 matched cards + slots + active traits before the chain mutates/refills the board!
  const foeHpBefore = prevFight.foeHp;
  const openingActiveAttributes: AttributeName[] = [...prevFight.activeAttributes];
  const openingSlots: number[] = [];
  const openingCards: Card[] = [];
  const openingSlotPowers: number[] = [];
  for (const sc of selectedCards) {
    const idx = prevFight.board.findIndex(bc => bc.id === sc.id);
    if (idx >= 0) {
      openingSlots.push(idx);
      openingCards.push({ ...prevFight.board[idx], selected: false });
      openingSlotPowers.push(Math.round(prevFight.slotPower[idx] ?? 0));
    }
  }

  // Items raise a stat right before they push their step, so what went up since the last step is this one's doing.
  let raised = raisedNow(prevRun, prevFight);
  const takeGains = () => {
    const now = raisedNow(run, fight);
    const gains = gainsBetween(raised, now);
    raised = now;
    return gains;
  };
  const pushStep = (s: Omit<ChainStep, 'id'>) => {
    if (steps.length >= LAB_MAX_CHAIN_STEPS) {
      // Too many steps to play, but these coins are already in the purse: the last step brings them.
      const last = steps[steps.length - 1];
      steps[steps.length - 1] = { ...last, coinsDelta: last.coinsDelta + s.coinsDelta };
      totalCoins += s.coinsDelta;
      if (s.coinsDelta > 0) fight.sourceCoins[s.sourceRef] = (fight.sourceCoins[s.sourceRef] ?? 0) + s.coinsDelta;
      return;
    }
    const gains = takeGains();
    steps.push({ ...s, ...(gains.length > 0 ? { gains } : null), id: `c${chainId}-s${++stepSeq}` });
    totalDamage += s.damageDelta;
    totalCoins += s.coinsDelta;
    if (s.damageDelta > 0) {
      fight.sourceDamage[s.sourceRef] = (fight.sourceDamage[s.sourceRef] ?? 0) + s.damageDelta;
    }
    if (s.coinsDelta > 0) {
      fight.sourceCoins[s.sourceRef] = (fight.sourceCoins[s.sourceRef] ?? 0) + s.coinsDelta;
    }
    if (s.sourceRef !== 'board') {
      fight.sourceTriggers[s.sourceRef] = (fight.sourceTriggers[s.sourceRef] ?? 0) + 1;
    }
  };

  const awardCoins = (raw: number): number => {
    if (raw <= 0) return 0;
    const stats = computeLabLiveStats(run, fight);
    const gained = Math.round(raw * stats.coinMult);
    run.coins += gained;
    run.attrs.totalCoinsEarned += gained;
    fight.coinsEarnedThisFight += gained;
    return gained;
  };

  const addSlotPower = (slot: number, add: number) => {
    if (add <= 0 || slot < 0 || slot >= fight.slotPower.length) return;
    fight.slotPower[slot] = (fight.slotPower[slot] ?? 0) + add;
  };

  const rollCritHit = (
    rawDmg: number,
    critPct: number,
    critMult: number,
    critOpts?: { forceCrit?: boolean }
  ): { dmg: number; isCrit: boolean; isSuperCrit: boolean; mult: number } => {
    if (rawDmg <= 0) return { dmg: rawDmg, isCrit: false, isSuperCrit: false, mult: 1 };
    const guaranteed = Boolean(critOpts?.forceCrit) || critPct >= 100;
    const hitCrit = guaranteed || (critPct > 0 && rng() * 100 < critPct);
    if (!hitCrit) return { dmg: rawDmg, isCrit: false, isSuperCrit: false, mult: 1 };
    const overflowPct = Math.max(0, critPct - 100);
    const isSuperCrit = overflowPct > 0 && rng() * 100 < overflowPct;
    const mult = isSuperCrit ? critMult + 1.0 : critMult;
    fight.critsThisFight += 1;
    fight.luckyCritsThisFight += 1;
    if (isSuperCrit) fight.superCritsThisFight += 1;
    run.stats.totalCrits = (run.stats.totalCrits ?? 0) + 1;
    return { dmg: Math.round(rawDmg * mult), isCrit: true, isSuperCrit, mult };
  };

  const executeSingleSet = (trioCards: readonly Card[], depth: number) => {
    const isEcho = depth > 0 || Boolean(opts?.isEcho);
    const matchedSlots: number[] = [];
    for (const c of trioCards) {
      const idx = fight.board.findIndex(bc => bc.id === c.id);
      if (idx >= 0) matchedSlots.push(idx);
    }
    if (matchedSlots.length !== 3) return;

    const liveCards = matchedSlots.map(i => fight.board[i]);
    const sinceLastMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
    const isFastMatch = !isEcho && (fight.matches === 0 || sinceLastMs <= LAB_FAST_MATCH_MS);
    if (!isEcho) {
      if (fight.elapsedMs > 0) fight.findTimesMs.push(sinceLastMs);
      fight.matches += 1;
      run.stats.totalMatches += 1;
      fight.lastMatchAtMs = fight.elapsedMs;
      fight.streak = isFastMatch ? Math.min(12, fight.streak + 1) : 1;
      if (relicCount(run, 'flawless-crystal') > 0) {
        fight.flawlessStacks = Math.min(10, (fight.flawlessStacks ?? 0) + 1);
      }
      const snowCopies = labWeaponCount(run, 'snowball');
      if (snowCopies > 0) {
        const evoSnow = isLabWeaponEvolved(run, 'snowball');
        run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + (evoSnow ? 5 : 2) * snowCopies;
      }
    }

    const statsBefore = computeLabLiveStats(run, fight);
    const t = classifyLabMatch(liveCards, fight.activeAttributes, fight.simplifiedTrait);
    // Thunderhead: one bolt is enough to make it an all-bolt Set.
    const stormy = !t.allBolts && relicCount(run, 'thunderhead') > 0 && liveCards.some(c => c.isWild || c.shape === 'squiggle');
    if (stormy) t.allBolts = true;
    const coinsBeforeSet = fight.coinsEarnedThisFight;
    const {
      colorActive,
      allSameColor,
      allSameShape,
      allCircles,
      allBolts,
      allOrange,
      isAllUnique,
    } = t;
    const wildsInMatch = liveCards.filter(c => c.isWild).length;
    const wildCardEvo = hasLabWeapon(run, 'wild-card') && isLabWeaponEvolved(run, 'wild-card');
    const isRainbow = t.isRainbow || (wildsInMatch > 0 && wildCardEvo && colorActive);
    const holoCount = liveCards.filter(c => c.holo).length;
    const matchedMarkedSlots = matchedSlots.filter((_, k) => isLabCardMarked(liveCards[k]));
    const touching3 = areThreeSlotsTouching(matchedSlots);
    if (!isEcho) {
      openingWasRainbow = isRainbow;
      openingWasAllUnique = isAllUnique;
      openingWasAllBolts = allBolts;
      openingWasAllSameEverything = t.isAllSameEverything;
      openingWasAllDiffShapes = t.isAllDiffShapes;
      openingWasAllDiffNumbers = t.isAllDiffNumbers;
      openingWasAllDiffShading = t.isAllDiffShading;
    }

    // Track per-match free triggers, cleared slots & crit/heal loops
    const clearedSlots = new Set<number>();
    let freeBlasts = 0;
    let freeLasers = 0;
    let freeRicochets = 0;
    let forcedLaserColSlot: number | null = null;
    let bonusFires = 0;
    let bonusEchoPctThisMatch = 0;
    let bonusBlastPctThisMatch = 0;
    let bonusLaserPctThisMatch = 0;
    let bonusRicochetPctThisMatch = 0;
    let bonusCritPctThisMatch = 0;
    let boltRefillCount = 0;
    let critPayoffsThisMatch = 0;
    let neuralTriggersThisMatch = 0;

    // Unified Link-Weaving Helper (wires Neural Synapse 50% branch + +10 zap automatically!)
    const weaveLabLinks = (count: number, allowBranch: boolean): number[] => {
      const res = addRandomLinks(fight.connections, fight.board.length, count, rng, allowBranch);
      fight.connections = res.connections;
      const ns = relicCount(run, 'neural-synapse');
      if (ns > 0 && res.addedSlots.length > 0 && neuralTriggersThisMatch < 2 && rng() < 0.5) {
        neuralTriggersThisMatch += 1;
        const branchRes = addRandomLinks(fight.connections, fight.board.length, 1, rng, true);
        fight.connections = branchRes.connections;
        const zapDmg = Math.round(10 * ns * computeLabLiveStats(run, fight).procDamageMult);
        pushStep({
          kind: 'link',
          sourceRef: 'relic:neural-synapse',
          sourceName: 'Neural Synapse',
          icon: 'lorc/brainstorm',
          accent: '#0F766E',
          causeText: `Link wove → branched +1 Link & zapped +${zapDmg} damage!`,
          badge: `+LINK · +${zapDmg}`,
          damageDelta: zapDmg,
          coinsDelta: 0,
          affectedSlots: branchRes.addedSlots.length > 0 ? branchRes.addedSlots : res.addedSlots,
          vfx: 'zap',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
      return res.addedSlots;
    };

    // Unified Heal & Overheal Helper (wires Vitality Forge + Overheal Cannon cleanly!)
    const applyLabHeal = (
      amount: number,
      sourceRef: string,
      sourceName: string,
      icon: IconName,
      accent: string,
      slots: number[],
      onOverheal?: () => void
    ) => {
      if (amount <= 0) return;
      const missing = Math.max(0, run.maxHearts - run.hearts);
      const isOverheal = missing === 0;
      if (!isOverheal) {
        const gained = Math.min(amount, missing);
        run.hearts += gained;
        fight.healsThisFight += gained;
        run.stats.totalHeals = (run.stats.totalHeals ?? 0) + gained;
        pushStep({
          kind: 'heal',
          sourceRef,
          sourceName,
          icon,
          accent,
          causeText: `${sourceName} → healed +${gained} Heart${gained === 1 ? '' : 's'}!`,
          badge: `+${gained} ♥ HEAL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: slots,
          vfx: 'sparkle',
          highlightAttr: 'vitality',
          sound: 'shield',
        });
      } else {
        fight.overhealsThisFight += 1;
        onOverheal?.();
      }
      const vf = relicCount(run, 'vitality-forge');
      if (vf > 0) {
        const center = centerSlotForBoard(fight.board.length);
        addSlotPower(center, 3 * vf);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:vitality-forge',
          sourceName: 'Vitality Forge',
          icon: 'lorc/flower-pot',
          accent: '#D97706',
          causeText: `${isOverheal ? 'Overheal' : 'Heal'} → +${3 * vf} permanent Spot Damage!`,
          badge: `+${3 * vf} SPOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [center],
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
      const oc = relicCount(run, 'overheal-cannon');
      if (isOverheal && oc > 0) {
        freeBlasts += oc;
        const burstDmg = 18 * oc;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:overheal-cannon',
          sourceName: 'Overheal Cannon',
          icon: 'lorc/sunrise',
          accent: '#EA580C',
          causeText: `Full-Heart Overheal → +${burstDmg} damage & +${oc} Free Blast!`,
          badge: `+${burstDmg} · FREE BLAST`,
          damageDelta: burstDmg,
          coinsDelta: 0,
          affectedSlots: slots,
          vfx: 'starburst',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'vitality',
          sound: 'blast',
        });
      }
    };

    // Unified On-Crit Payoff Helper (Glass Lance, Sniper Lens, Heart Siphon, Gilded Edge, Crit Shrapnel, Crit Surgeon, Crit Echo!)
    const triggerOnCritPayoffs = (critSlots: number[]) => {
      if (critPayoffsThisMatch >= 4) return;
      critPayoffsThisMatch += 1;
      fight.critTriggerCarry += 1;

      const lanceCopies = labWeaponCount(run, 'glass-lance');
      if (lanceCopies > 0) {
        const evoLance = isLabWeaponEvolved(run, 'glass-lance');
        if (evoLance || critPayoffsThisMatch === 1) {
          freeLasers += lanceCopies;
          const lanceCoins = evoLance ? awardCoins(5 * lanceCopies) : 0;
          pushStep({
            kind: 'crit',
            sourceRef: 'weapon:glass-lance',
            sourceName: evoLance ? 'Prism Lance' : 'Glass Lance',
            icon: 'lorc/shard-sword',
            accent: '#0284C7',
            causeText: evoLance ? `Crit → Free Cross-Laser & +${lanceCoins} Coins!` : 'First Crit → Free Laser!',
            badge: evoLance ? `FREE LASER · +${lanceCoins}¢` : 'FREE LASER',
            damageDelta: 0,
            coinsDelta: lanceCoins,
            affectedSlots: critSlots,
            vfx: 'sparkle',
            weaponVoiceId: 'prismatic-ray',
            highlightAttr: 'crit',
            sound: 'laser',
          });
        }
      }

      const lensCopies = labWeaponCount(run, 'sniper-lens');
      if (lensCopies > 0) {
        const evoLens = isLabWeaponEvolved(run, 'sniper-lens');
        const targets = evoLens ? matchedSlots : [matchedSlots[0]];
        const addP = (evoLens ? 3 : 2) * lensCopies;
        for (const s of targets) addSlotPower(s, addP);
        const sc = evoLens ? awardCoins(6 * lensCopies) : 0;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:sniper-lens',
          sourceName: evoLens ? 'Apex Scope' : 'Sniper Lens',
          icon: 'delapouite/eye-target',
          accent: '#B45309',
          causeText: evoLens ? `Crit → +${addP} Spot Damage on all 3 spots & +${sc}¢!` : `Crit → +${addP} Spot Damage on matched spot!`,
          badge: `+${addP} SPOT${sc > 0 ? ` · +${sc}¢` : ''}`,
          damageDelta: 0,
          coinsDelta: sc,
          affectedSlots: targets,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      const siphonCopies = labWeaponCount(run, 'heart-siphon');
      if (siphonCopies > 0) {
        const evoSiphon = isLabWeaponEvolved(run, 'heart-siphon');
        const cadence = evoSiphon ? 2 : 3;
        if (fight.critTriggerCarry % cadence === 0) {
          const burst = (evoSiphon ? 40 : 28) * siphonCopies;
          applyLabHeal(siphonCopies, 'weapon:heart-siphon', evoSiphon ? 'Crimson Siphon' : 'Heart Siphon', 'lorc/bleeding-heart', '#DC2626', critSlots, () => {
            if (evoSiphon) freeBlasts += siphonCopies;
            pushStep({
              kind: 'heal',
              sourceRef: 'weapon:heart-siphon',
              sourceName: evoSiphon ? 'Crimson Siphon' : 'Heart Siphon',
              icon: 'lorc/bleeding-heart',
              accent: '#DC2626',
              causeText: evoSiphon ? `Full-Heart Crit Overheal → +${burst} damage & Free Blast!` : `Full-Heart Crit Overheal → +${burst} burst damage!`,
              badge: `OVERHEAL +${burst}`,
              damageDelta: burst,
              coinsDelta: 0,
              affectedSlots: critSlots,
              vfx: 'starburst',
              weaponVoiceId: 'life-vessel',
              highlightAttr: 'vitality',
              sound: 'shield',
            });
          });
        }
      }

      const sb = relicCount(run, 'silver-bullet');
      if (sb > 0) {
        const remHp = Math.max(0, fight.foeHp - totalDamage);
        if (remHp > 0) {
          const sliceDmg = Math.min(250 * sb, Math.max(5, Math.round(remHp * 0.05 * sb)));
          pushStep({
            kind: 'crit',
            sourceRef: 'relic:silver-bullet',
            sourceName: 'Boss Hunter',
            icon: 'lorc/guillotine',
            accent: '#D97706',
            causeText: `Crit Execute → sliced 5% foe HP (+${sliceDmg} damage)!`,
            badge: `EXECUTE +${sliceDmg}`,
            damageDelta: sliceDmg,
            coinsDelta: 0,
            affectedSlots: critSlots,
            vfx: 'beam',
            weaponVoiceId: 'prismatic-ray',
            highlightAttr: 'crit',
            sound: 'laser',
          });
        }
      }

      const cm = relicCount(run, 'crit-mint');
      if (cm > 0) {
        const c = awardCoins(6 * cm);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:crit-mint',
          sourceName: 'Gilded Edge',
          icon: 'lorc/crown-coin',
          accent: '#CA8A04',
          causeText: `Critical Hit → +${c} Coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: critSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const cs = relicCount(run, 'crit-shrapnel');
      if (cs > 0 && fight.critTriggerCarry % 2 === 0) {
        freeBlasts += cs;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:crit-shrapnel',
          sourceName: 'Crit Shrapnel',
          icon: 'lorc/sparky-bomb',
          accent: '#EA580C',
          causeText: `2nd Critical Hit → +${cs} Free Blast!`,
          badge: `+${cs} FREE BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'ring',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }

      const ce = relicCount(run, 'crit-echo');
      if (ce > 0) {
        bonusEchoPctThisMatch += 25 * ce;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:crit-echo',
          sourceName: 'Crit Echo',
          icon: 'lorc/burning-eye',
          accent: '#7C3AED',
          causeText: `Critical Hit → +${25 * ce}% Echo chance!`,
          badge: `+${25 * ce}% ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    };

    // ── 1. Core Match Damage (with Lane-Specialist Multipliers, Vitality & 2×/3× Crits!) ──
    let cardPowerSum = 0;
    let slotPowerSum = 0;
    let goldFromCards = 0;
    for (let k = 0; k < 3; k++) {
      const s = matchedSlots[k];
      cardPowerSum += liveCards[k].bonusPoints ?? 0;
      slotPowerSum += fight.slotPower[s] ?? 0;
      goldFromCards += liveCards[k].bonusMoney ?? 0;
    }

    const hasOmegaAnvil = relicCount(run, 'omega-anvil') > 0;
    const effSlotPower = hasOmegaAnvil ? slotPowerSum * 2 : slotPowerSum;
    let baseRaw = 12 + cardPowerSum + effSlotPower + statsBefore.vitalityBonusDmg + statsBefore.bonusBaseDmg;
    // Living Mountain: the middle spot adds its damage to every Set, and grows.
    const middle = centerSlotForBoard(fight.board.length);
    const mountain = relicCount(run, 'living-mountain') > 0;
    const mountainDmg = mountain && !matchedSlots.includes(middle) ? (fight.slotPower[middle] ?? 0) * (hasOmegaAnvil ? 2 : 1) : 0;
    baseRaw += mountainDmg;
    if (mountain) addSlotPower(middle, 8);
    const napping = !isEcho && relicCount(run, 'power-nap') > 0 && sinceLastMs >= 4000;
    const bamboo = relicCount(run, 'iron-bamboo') > 0;
    const cornered = bamboo && run.hearts <= 4;
    const signatureMult = (napping ? 1.6 : 1) * (cornered ? 2 : 1) * (isEcho && relicCount(run, 'high-tide') > 0 ? 3 : 1);
    const fourthBeat = !isEcho && relicCount(run, 'fourth-beat') > 0 && fight.matches % 4 === 0;
    const compactorCopies = labWeaponCount(run, 'trash-compactor');
    if (compactorCopies > 0) baseRaw += 15 * compactorCopies;
    const holoMult = holoCount === 0 ? 1 : holoCount === 1 ? 1.5 : holoCount === 2 ? 2.25 : 3;
    const rainbowBonus = isRainbow ? 6 : 0;
    const uniqueBonus = isAllUnique ? 10 : 0;
    const cloneBonus = t.isAllSameEverything ? 14 : 0;

    // Polar Opposites pre-check (0 shared colors or 0 shared shapes with previous match!)
    const polarCopies = labWeaponCount(run, 'polar-opposites');
    const prevColors = fight.prevMatchColors ?? [];
    const prevShapes = fight.prevMatchShapes ?? [];
    const nonWildMatched = liveCards.filter(c => !c.isWild);
    const polarZeroColor =
      colorActive && prevColors.length > 0 && nonWildMatched.length > 0 && nonWildMatched.every(c => !prevColors.includes(c.color));
    const polarZeroShape =
      t.shapeActive && prevShapes.length > 0 && nonWildMatched.length > 0 && nonWildMatched.every(c => !prevShapes.includes(c.shape));
    const polarActive = polarCopies > 0 && (polarZeroColor || polarZeroShape);
    const polarCritBonus = polarActive ? 15 * polarCopies : 0;

    // Specialist Lane multipliers (reward committing to Rainbow / All-Bolt / All-Unique / Clone Trio!)
    const laneMult =
      (isRainbow ? statsBefore.rainbowDmgMult : statsBefore.nonRainbowDmgMult) *
      (allBolts ? statsBefore.boltDmgMult : statsBefore.nonBoltDmgMult) *
      (isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult) *
      (t.isAllSameEverything ? statsBefore.cloneDmgMult : statsBefore.nonCloneDmgMult);

    const preCritMatchDmg = Math.max(
      4,
      Math.round((baseRaw + rainbowBonus + uniqueBonus + cloneBonus) * holoMult * statsBefore.baseDamageMult * laneMult * signatureMult)
    );
    const keenCopies = labWeaponCount(run, 'keen-dagger');
    const keenShapeCritBonus =
      keenCopies > 0 && allSameShape
        ? (isLabWeaponEvolved(run, 'keen-dagger') ? 25 : 20) * keenCopies
        : 0;
    const hareInPocketCrit =
      run.fighter === 'March Hare' && !isEcho && sinceLastMs >= 1500 && sinceLastMs <= 5500 ? 15 : 0;
    const forceMarkedCrit = hasLabWeapon(run, 'crossbow-sight') && matchedMarkedSlots.length > 0;
    const matchCrit = rollCritHit(
      preCritMatchDmg,
      statsBefore.critPct + keenShapeCritBonus + hareInPocketCrit + polarCritBonus,
      statsBefore.critMult,
      { forceCrit: forceMarkedCrit || fourthBeat }
    );
    const coreMatchDmg = matchCrit.dmg;
    const veilCopies = labWeaponCount(run, 'prism-veil');
    const veilCoins = veilCopies > 0 ? (isLabWeaponEvolved(run, 'prism-veil') ? 10 : 6) * veilCopies : 0;
    const permMatchCoins = run.attrs.bonusCoinPerMatch ?? 0;
    const baseCoinDrop = awardCoins(2 + permMatchCoins + goldFromCards + veilCoins);

    const matchNotes: string[] = [];
    if (matchCrit.isSuperCrit) matchNotes.push(`SUPER CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
    else if (matchCrit.isCrit) matchNotes.push(`CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
    if (t.isAllSameEverything) matchNotes.push('Identical Set!');
    if (allBolts) matchNotes.push('All-Bolt');
    if (isAllUnique) matchNotes.push('All-Different!');
    else if (isRainbow) matchNotes.push('Rainbow');
    if (hasShading) matchNotes.push(isLabWeaponEvolved(run, 'prism-veil') ? '×2.25 Veil' : '×1.75 Veil');
    else if (fight.activeAttributes.length >= 4) matchNotes.push('×1.6 4-Trait!');
    if (effSlotPower > 0) matchNotes.push(hasOmegaAnvil ? `+${effSlotPower} Titan Slot` : `+${effSlotPower} Slot`);
    if (statsBefore.vitalityBonusDmg > 0) matchNotes.push(`+${statsBefore.vitalityBonusDmg} Vitality`);
    if (cardPowerSum > 0) matchNotes.push(`+${cardPowerSum} Power`);
    if (holoCount > 0) matchNotes.push(`×${holoMult} Holo`);
    if (laneMult >= 1.25) matchNotes.push(`×${Math.round(laneMult * 100) / 100} Lane!`);
    else if (laneMult <= 0.85) matchNotes.push(`×${Math.round(laneMult * 100) / 100} Off-Lane`);

    pushStep({
      kind: isEcho ? 'echo' : matchCrit.isCrit ? 'crit' : 'match',
      sourceRef: isEcho ? 'weapon:echo-stone' : 'board',
      sourceName: isEcho ? 'Echo Match' : matchCrit.isSuperCrit ? 'Super Crit Set!' : matchCrit.isCrit ? 'Critical Set!' : t.isAllSameEverything ? 'Identical Set!' : isAllUnique ? 'All-Different Set' : allBolts ? 'All-Bolt Set' : 'Match',
      icon: isEcho ? 'lorc/echo-ripples' : matchCrit.isCrit ? 'lorc/bowie-knife' : t.isAllSameEverything ? 'delapouite/gemini' : isAllUnique ? 'delapouite/prism' : allBolts ? 'lorc/power-lightning' : 'lorc/crossed-swords',
      accent: isEcho ? '#7C3AED' : matchCrit.isSuperCrit ? '#9333EA' : matchCrit.isCrit ? '#D97706' : t.isAllSameEverything ? '#0E7490' : isAllUnique ? '#7C3AED' : allBolts ? '#CA8A04' : '#B45309',
      causeText: matchNotes.length > 0 ? matchNotes.join(' · ') : isEcho ? 'Auto-matched Set!' : '3-Card Set',
      badge: `${matchCrit.isSuperCrit ? '×3 ' : matchCrit.isCrit ? 'CRIT ' : ''}${coreMatchDmg} damage${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
      damageDelta: coreMatchDmg,
      coinsDelta: baseCoinDrop,
      isCrit: matchCrit.isCrit,
      isSuperCrit: matchCrit.isSuperCrit,
      affectedSlots: matchedSlots,
      vfx: matchCrit.isCrit || isEcho || isAllUnique || t.isAllSameEverything ? 'starburst' : holoCount > 0 ? 'sparkle' : 'ring',
      weaponVoiceId: isEcho ? 'echo-stone' : matchCrit.isCrit ? 'twin-blade' : undefined,
      highlightAttr: matchCrit.isCrit ? 'crit' : t.isAllSameEverything ? 'clones' : isAllUnique ? 'prism' : allBolts ? 'bolts' : effSlotPower > 0 ? 'slot_power' : isEcho ? 'echo' : undefined,
      sound: isEcho ? 'echo' : matchCrit.isCrit || isAllUnique || isRainbow || t.isAllSameEverything ? 'rainbow' : 'match',
    });

    // Boss Hunter (silver-bullet): +35% damage vs Elites & Bosses!
    const sbCount = relicCount(run, 'silver-bullet');
    if (sbCount > 0 && (fight.enemy.isElite || fight.enemy.isBoss)) {
      const eliteBonus = Math.max(4, Math.round(coreMatchDmg * 0.35 * sbCount));
      pushStep({
        kind: 'damage',
        sourceRef: 'relic:silver-bullet',
        sourceName: 'Boss Hunter',
        icon: 'lorc/guillotine',
        accent: '#D97706',
        causeText: `${fight.enemy.isBoss ? 'Boss' : 'Elite'} Slayer → +${35 * sbCount}% damage!`,
        badge: `+${eliteBonus} damage`,
        damageDelta: eliteBonus,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'ring',
        highlightAttr: 'crit',
        sound: 'match',
      });
    }

    // Polar Opposites payoff (×1.6 / ×2.0 bonus DMG, +15% Crit, Evo Link + Free Laser on BOTH!)
    if (polarActive) {
      const evoPolar = isLabWeaponEvolved(run, 'polar-opposites');
      const polarDmg = Math.max(8, Math.round(coreMatchDmg * (evoPolar ? 1.0 : 0.6) * polarCopies));
      if (evoPolar) {
        weaveLabLinks(polarCopies, true);
        if (polarZeroColor && polarZeroShape) {
          freeLasers += polarCopies;
        }
      }
      pushStep({
        kind: 'damage',
        sourceRef: 'weapon:polar-opposites',
        sourceName: evoPolar ? 'Antimatter Burst' : 'Polar Opposites',
        icon: 'delapouite/polar-star',
        accent: '#4F46E5',
        causeText:
          evoPolar && polarZeroColor && polarZeroShape
            ? 'Zero shared color & shape → ×2.0 damage, +1 Link & Free Laser!'
            : evoPolar
              ? 'Zero shared trait → ×2.0 damage & +1 Link!'
              : 'Zero shared color/shape → ×1.6 damage & +15% Crit!',
        badge: `+${polarDmg} damage${evoPolar && polarZeroColor && polarZeroShape ? ' · LASER' : ''}`,
        damageDelta: polarDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        weaponVoiceId: 'polar-opposites',
        highlightAttr: 'crit',
        sound: 'rainbow',
      });
    }

    // Snowball (permanent run-long scaling damage + Evo free Blast every 3rd at 30+!)
    const snowCopies = labWeaponCount(run, 'snowball');
    if (snowCopies > 0 && (run.attrs.snowballDmg ?? 0) > 0) {
      const evoSnow = isLabWeaponEvolved(run, 'snowball');
      const snowHit = Math.round((run.attrs.snowballDmg ?? 0) * snowCopies);
      const triggersBlast = !isEcho && evoSnow && (run.attrs.snowballDmg ?? 0) >= 30 && fight.matches % 3 === 0;
      if (triggersBlast) freeBlasts += snowCopies;
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:snowball',
        sourceName: evoSnow ? 'Avalanche Roll' : 'Snowball',
        icon: 'lorc/snowman',
        accent: '#0284C7',
        causeText: triggersBlast
          ? `Avalanche (${run.attrs.snowballDmg}) → +${snowHit} damage & Free Blast!`
          : `Rolling Snowball → +${snowHit} permanent damage!`,
        badge: `+${snowHit} damage${triggersBlast ? ' · BLAST' : ''}`,
        damageDelta: snowHit,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: triggersBlast ? 'starburst' : 'ring',
        weaponVoiceId: 'snowball',
        highlightAttr: 'streak',
        sound: 'drum',
      });
    }

    // Wild Card (Chaos Royal Evo): matching a Wild counts as Rainbow & fires a free Ricochet!
    if (wildsInMatch > 0 && hasLabWeapon(run, 'wild-card')) {
      const wildCopies = labWeaponCount(run, 'wild-card');
      if (wildCardEvo) {
        freeRicochets += wildCopies;
      }
      pushStep({
        kind: 'rainbow',
        sourceRef: 'weapon:wild-card',
        sourceName: wildCardEvo ? 'Chaos Royal' : 'Wild Card',
        icon: 'delapouite/card-joker',
        accent: '#C026D3',
        causeText: wildCardEvo ? 'Wild Match → Counts Rainbow & Free Bounce!' : 'Holo Wild completed the Set!',
        badge: wildCardEvo ? 'RAINBOW · BOUNCE!' : 'WILD SET!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'wild-card',
        highlightAttr: 'rainbow',
        sound: 'rainbow',
      });
    }

    // Amplifier Coil (Overcharge): 35% chance on manual match -> 2× next Blast/Laser/Fire/Ricochet!
    const ampCount = relicCount(run, 'amplifier-coil');
    if (!isEcho && ampCount > 0 && rng() < Math.min(0.9, 0.35 * ampCount)) {
      fight.overchargeNextProc = Math.min(2, (fight.overchargeNextProc ?? 0) + 1);
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:amplifier-coil',
        sourceName: 'Amplifier Coil',
        icon: 'lorc/tesla-coil',
        accent: '#7C3AED',
        causeText: 'Overcharged! Your next Blast, Laser, Fire, or Bounce fires 2×!',
        badge: 'OVERCHARGE 2×!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'echo',
        sound: 'ricochet',
      });
    }

    // Bounty Warrant: matching Wanted-trait cards pays +8 DMG & +3¢ per Wanted card!
    const bwCount = relicCount(run, 'bounty-warrant');
    if (bwCount > 0 && fight.wantedTrait) {
      const wantedMatched = matchedSlots.filter((_, k) => liveCards[k][fight.wantedTrait!.attr] === fight.wantedTrait!.value);
      if (wantedMatched.length > 0) {
        const bwDmg = 8 * wantedMatched.length * bwCount;
        const bwCoins = awardCoins(3 * wantedMatched.length * bwCount);
        pushStep({
          kind: 'mark',
          sourceRef: 'relic:bounty-warrant',
          sourceName: 'Bounty Warrant',
          icon: 'delapouite/wanted-reward',
          accent: '#B45309',
          causeText: `Matched ${wantedMatched.length} Wanted card${wantedMatched.length === 1 ? '' : 's'} → +${bwDmg} damage & +${bwCoins}¢!`,
          badge: `+${bwDmg} · +${bwCoins}¢`,
          damageDelta: bwDmg,
          coinsDelta: bwCoins,
          affectedSlots: wantedMatched,
          vfx: 'coin',
          highlightAttr: 'marks',
          sound: 'coin',
        });
      }
    }

    // Flawless Crystal indicator step when building stacks
    const fcCount = relicCount(run, 'flawless-crystal');
    if (!isEcho && fcCount > 0 && (fight.flawlessStacks ?? 0) > 0 && (fight.flawlessStacks ?? 0) % 2 === 1) {
      const stacksNow = fight.flawlessStacks ?? 1;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:flawless-crystal',
        sourceName: 'Flawless Crystal',
        icon: 'lorc/floating-crystal',
        accent: '#0284C7',
        causeText: `Clean Streak ${stacksNow}/10 → +${8 * fcCount * stacksNow}% damage & +${5 * fcCount * stacksNow}% Crit!`,
        badge: `${stacksNow}× FLAWLESS`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'crit',
        sound: 'holo',
      });
    }

    // ── 1a-2. Signature items (one made for each hero) ─
    if (stormy) {
      pushStep({
        kind: 'bolt', sourceRef: 'relic:thunderhead', sourceName: 'Thunderhead', icon: 'lorc/lightning-branches', accent: '#7C3AED',
        causeText: 'One bolt makes it an all-bolt Set!', badge: 'ALL-BOLT!',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'zap', highlightAttr: 'bolts', sound: 'rainbow',
      });
    }
    if (mountainDmg > 0) {
      pushStep({
        kind: 'slot_power', sourceRef: 'relic:living-mountain', sourceName: 'Living Mountain', icon: 'lorc/turtle', accent: '#4D7C0F',
        causeText: `The middle spot added +${Math.round(mountainDmg)} damage`, badge: `+${Math.round(mountainDmg)} MOUNTAIN`,
        damageDelta: 0, coinsDelta: 0, affectedSlots: [middle], vfx: 'anvil', highlightAttr: 'slot_power', sound: 'anvil',
      });
    }
    if (napping) {
      fight.timeLeftMs = Math.min(fight.timerTotalMs, fight.timeLeftMs + 2000);
      pushStep({
        kind: 'slot_power', sourceRef: 'relic:power-nap', sourceName: 'Power Nap', icon: 'caro-asercion/sloth', accent: '#0F766E',
        causeText: 'Well rested! +60% damage and 2 seconds back', badge: '+60% · +2s',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'starburst', highlightAttr: 'slot_power', sound: 'rainbow',
      });
    }
    if (bamboo) {
      freeBlasts += 3;
      pushStep({
        kind: 'blast', sourceRef: 'relic:iron-bamboo', sourceName: 'Iron Bamboo', icon: 'delapouite/bamboo', accent: '#15803D',
        causeText: cornered ? 'Cornered! ×2 damage and 3 free Blasts!' : '3 free Blasts every Set!', badge: cornered ? '×2 · 3 BLASTS' : '3 FREE BLASTS',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'ring', highlightAttr: 'vitality', sound: 'blast',
      });
    }
    if (relicCount(run, 'lightning-tail') > 0 && isFastMatch && fight.matches > 1) {
      fight.timeLeftMs = Math.min(fight.timerTotalMs, fight.timeLeftMs + 2000);
      const sureEcho = fight.streak % 2 === 0;
      if (sureEcho) bonusEchoPctThisMatch += 100;
      pushStep({
        kind: 'streak', sourceRef: 'relic:lightning-tail', sourceName: 'Lightning Tail', icon: 'lorc/power-lightning', accent: '#D97706',
        causeText: sureEcho ? '2 fast Sets in a row: a sure Echo!' : 'So fast! 2 seconds back', badge: sureEcho ? '+2s · ECHO!' : '+2s',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'zap', highlightAttr: 'streak', sound: 'drum',
      });
    }
    if (isRainbow && relicCount(run, 'northern-lights') > 0) {
      freeLasers += 3;
      pushStep({
        kind: 'rainbow', sourceRef: 'relic:northern-lights', sourceName: 'Northern Lights', icon: 'delapouite/prism', accent: '#0E7490',
        causeText: 'Rainbow Set: 3 free Lasers!', badge: '3 LASERS!',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'beam', highlightAttr: 'rainbow', sound: 'rainbow',
      });
    }
    if (fourthBeat) {
      freeBlasts += 2;
      freeLasers += 2;
      freeRicochets += 2;
      pushStep({
        kind: 'crit', sourceRef: 'relic:fourth-beat', sourceName: 'Fourth Beat', icon: 'delapouite/metronome', accent: '#BE123C',
        causeText: '4th Set: 2 free Blasts, Lasers and Bounces!', badge: 'FOURTH BEAT!',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'starburst', highlightAttr: 'crit', sound: 'drum',
      });
    }
    if (isEcho && relicCount(run, 'high-tide') > 0) {
      const grows = run.hearts >= run.maxHearts && (run.attrs.highTide ?? 0) < 6;
      if (grows) {
        run.maxHearts += 1;
        run.hearts += 1;
        run.attrs.highTide = (run.attrs.highTide ?? 0) + 1;
      }
      pushStep({
        kind: 'echo', sourceRef: 'relic:high-tide', sourceName: 'High Tide', icon: 'lorc/big-wave', accent: '#0284C7',
        causeText: grows ? 'Echo hit 3 times as hard and grew +1 max heart!' : 'Echo hit 3 times as hard!', badge: grows ? '×3 ECHO · +1 ♥' : '×3 ECHO',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'sparkle', highlightAttr: 'echo', sound: 'echo',
      });
    }

    if (matchCrit.isCrit) {
      triggerOnCritPayoffs(matchedSlots);
      if (forceMarkedCrit && isLabWeaponEvolved(run, 'crossbow-sight')) {
        const stamped = stampFreshMarks(fight.board, 1, rng, new Set(matchedSlots));
        if (stamped.length > 0) {
          pushStep({
            kind: 'mark',
            sourceRef: 'weapon:crossbow-sight',
            sourceName: 'Deadeye Sight',
            icon: 'skoll/bullseye',
            accent: '#D97706',
            causeText: 'Marked Crit → spread 1 fresh Mark!',
            badge: '+1 MARK',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: stamped,
            vfx: 'ring',
            weaponVoiceId: 'wanted-poster',
            highlightAttr: 'marks',
            sound: 'anvil',
          });
        }
      }
    }

    // ── 1a. Vitality Match Triggers (Medic Pouch every 6th match!) ─
    const medicCount = relicCount(run, 'medic-pouch');
    if (!isEcho && medicCount > 0 && fight.matches % 6 === 0) {
      applyLabHeal(medicCount, 'relic:medic-pouch', 'Medic Pouch', 'lorc/heart-inside', '#16A34A', matchedSlots, () => {
        const c = awardCoins(6 * medicCount);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:medic-pouch',
          sourceName: 'Medic Pouch',
          icon: 'lorc/heart-inside',
          accent: '#16A34A',
          causeText: `Full-Heart 6th match → +${c} Coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'vitality',
          sound: 'coin',
        });
      });
    }

    // Titan Anvil (T4 Legendary): stamps +2 Slot Power on matched spots every match!
    if (hasOmegaAnvil) {
      for (const s of matchedSlots) addSlotPower(s, 2);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:omega-anvil',
        sourceName: 'Titan Anvil',
        icon: 'lorc/locked-chest',
        accent: '#B45309',
        causeText: 'Titan Anvil → 2× Spot Damage & +2 Spot Damage!',
        badge: '+2 TITAN SPOT',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'anvil',
        weaponVoiceId: 'mirror-shard',
        highlightAttr: 'slot_power',
        sound: 'anvil',
      });
    }

    // Loaded Dice (T2 Luck): matching any Gold card adds +10% Blast & +10% Laser for the fight!
    const ldCount = relicCount(run, 'loaded-dice');
    if (ldCount > 0 && goldFromCards > 0) {
      const addPct = 10 * ldCount;
      fight.tempBlastBonusPct = raiseTo(120, fight.tempBlastBonusPct, addPct);
      fight.tempLaserBonusPct = raiseTo(120, fight.tempLaserBonusPct, addPct);
      pushStep({
        kind: 'luck',
        sourceRef: 'relic:loaded-dice',
        sourceName: 'Loaded Dice',
        icon: 'delapouite/rolling-dices',
        accent: '#15803D',
        causeText: `Gold card matched → +${addPct}% Blast & +${addPct}% Laser!`,
        badge: `+${addPct}% PROCS`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'luck',
        sound: 'luck',
      });
    }

    // ── 1b. Playable Fighter Innate Contraption Passives (All 15 TrioEvo Heroes!) ─
    const fighterDef = getLabFighterPassive(run.fighter);
    const fighterSourceRef = `fighter:${run.fighter}`;

    if (run.fighter === 'Orange Tabby' && !isEcho) {
      const missing = Math.max(0, run.maxHearts - run.hearts);
      const clawDmg = 7 + missing * 5;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: missing > 0 ? `Scrappy claws (+7 base, +${missing * 5} grit)` : 'Scrappy claws (+7 damage)',
        badge: `+${clawDmg} damage`,
        damageDelta: clawDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'ring',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Sly Fox' && !isEcho && fight.streak > 0 && fight.streak % 3 === 0) {
      bonusEchoPctThisMatch += 25;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Streak ${fight.streak}× → +20 damage & +25% Echo!`,
        badge: '+20 damage · +25% ECHO',
        damageDelta: 20,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'streak',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Corgi' && !isEcho) {
      const candidates = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      );
      const t = candidates[0];
      if (t !== undefined) {
        fight.board[t] = { ...fight.board[t], bonusPoints: (fight.board[t].bonusPoints ?? 0) + 6 };
      }
      const zoomiesHit = fight.matches % 3 === 0;
      const hSlot = zoomiesHit ? (candidates[1] ?? t) : undefined;
      if (zoomiesHit) {
        if (hSlot !== undefined) fight.board[hSlot] = { ...fight.board[hSlot], holo: true };
        fight.shields = Math.min(5, fight.shields + 1);
      }
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: zoomiesHit ? 'Zoomies! +6 Power, +1 Holo & +1 Shield!' : 'Fetched +6 Card Power onto the board!',
        badge: zoomiesHit ? '+HOLO · +SHIELD' : '+6 POWER',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: hSlot !== undefined ? [t, hSlot].filter((x): x is number => x !== undefined) : t !== undefined ? [t] : matchedSlots,
        vfx: zoomiesHit ? 'shield' : 'sparkle',
        highlightAttr: zoomiesHit ? 'shields' : 'holo',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Emperor Penguin' && !isEcho) {
      const patient = sinceLastMs >= 3500;
      if (patient || isRainbow) {
        const pDmg = patient ? 18 : 0;
        if (isRainbow) {
          bonusLaserPctThisMatch += 25;
          fight.timeLeftMs = Math.min(fight.timerTotalMs, fight.timeLeftMs + 3000);
        }
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText:
            patient && isRainbow
              ? 'Patience + Rainbow → +18 damage, +25% Laser & +3s!'
              : isRainbow
                ? 'Rainbow Frost → +25% Laser & +3s on the clock!'
                : 'Patient Sniper → +18 bonus damage!',
          badge: [pDmg > 0 ? `+${pDmg} damage` : '', isRainbow ? '+25% LASER · +3s' : ''].filter(Boolean).join(' '),
          damageDelta: pDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: isRainbow ? 'sparkle' : 'ring',
          highlightAttr: isRainbow ? 'laser' : undefined,
          sound: 'fighter',
        });
      }
    } else if (run.fighter === 'Axolotl' && isEcho) {
      applyLabHeal(1, fighterSourceRef, fighterDef.title, fighterDef.icon, fighterDef.accent, matchedSlots, () => {
        const c = awardCoins(8);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Full-HP Tidal Echo → +${c} Coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'fighter',
        });
      });
    } else if (run.fighter === 'Panda') {
      const lowHp = run.hearts <= 2;
      const pandaDmg = lowHp ? 15 + coreMatchDmg : 15;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: lowHp ? 'Last Stand (≤2 ♥) → DOUBLED +15 damage!' : 'Heavy Paw → +15 damage!',
        badge: lowHp ? `2× +${pandaDmg} damage` : `+${pandaDmg} damage`,
        damageDelta: pandaDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: lowHp ? 'starburst' : 'ring',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Cairn Turtle') {
      const center = centerSlotForBoard(fight.board.length);
      if (matchedSlots.includes(center)) {
        addSlotPower(center, 3);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Matched Center Anvil → +3 Spot Damage (now +${fight.slotPower[center]}!)`,
          badge: '+3 ANVIL',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [center],
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'fighter',
        });
      }
    } else if (run.fighter === 'Plump Pig' && isRainbow) {
      const pigCoins = awardCoins(7 + goldFromCards);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: goldFromCards > 0 ? `Rainbow Hoard → +${pigCoins} Coins (2× Gold)!` : `Rainbow Hoard → +${pigCoins} Coins!`,
        badge: `+${pigCoins}¢`,
        damageDelta: 0,
        coinsDelta: pigCoins,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'rainbow',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Bandit Raccoon' && !isEcho) {
      const cut = awardCoins(3);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Swiped +${cut} bonus Coins!`,
        badge: `+${cut}¢`,
        damageDelta: 0,
        coinsDelta: cut,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Chill Capybara' && allBolts) {
      run.attrs.boltCharge += 4;
      freeLasers += 1;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `All-Bolt → +4 permanent Bolt Charge & Free Laser!`,
        badge: '+4 ⚡ · FREE LASER',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Sleepy Sloth' && !isEcho && sinceLastMs >= 4000) {
      const ambushDmg = Math.max(10, Math.round(coreMatchDmg * 0.75));
      for (const s of matchedSlots) addSlotPower(s, 2);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Coiled Ambush (×1.75) → +${ambushDmg} damage & +2 Spot Damage!`,
        badge: `+${ambushDmg} · +2 SPOT`,
        damageDelta: ambushDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'slot_power',
        sound: 'fighter',
      });
    } else if (run.fighter === 'March Hare' && !isEcho && sinceLastMs >= 1500 && sinceLastMs <= 5500) {
      bonusCritPctThisMatch += 15;
      bonusBlastPctThisMatch += 10;
      bonusLaserPctThisMatch += 10;
      bonusRicochetPctThisMatch += 10;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: 'In-Pocket Beat → +15% Crit, +10% Blast, +10% Laser & +10% Bounce!',
        badge: '+15% CRIT · +10% PROCS',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'crit',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Monkey') {
      const thirdSlot = matchedSlots[2];
      const thirdCard = liveCards[2];
      const thirdSlotP = fight.slotPower[thirdSlot] ?? 0;
      const thirdCardP = thirdCard.bonusPoints ?? 0;
      const thirdGold = thirdCard.bonusMoney ?? 0;
      const crownDmg = (thirdSlotP + thirdCardP) * 2 + (thirdCard.holo || isLabCardMarked(thirdCard) ? 10 : 0);
      const crownCoins = thirdGold > 0 ? awardCoins(thirdGold * 2) : 0;
      if (crownDmg > 0 || crownCoins > 0) {
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: '3rd-Card Crown tripled your final tapped card!',
          badge: [crownDmg > 0 ? `+${crownDmg} damage` : '', crownCoins > 0 ? `+${crownCoins}¢` : ''].filter(Boolean).join(' · '),
          damageDelta: crownDmg,
          coinsDelta: crownCoins,
          affectedSlots: [thirdSlot],
          vfx: 'starburst',
          highlightAttr: 'slot_power',
          sound: 'fighter',
        });
      }
    }

    // ── 2. Echo Converters (Echo Forge, Echo Mint, Cascade Core, Chain Reaction) ─
    if (isEcho) {
      const ef = relicCount(run, 'echo-forge');
      if (ef > 0) {
        for (const s of matchedSlots) addSlotPower(s, ef * 2);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:echo-forge',
          sourceName: 'Echo Forge',
          icon: 'lorc/floating-crystal',
          accent: '#7C3AED',
          causeText: `Echo → +${ef * 2} Spot Damage`,
          badge: `+${ef * 2} SPOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
      const em = relicCount(run, 'echo-mint');
      if (em > 0) {
        const c = awardCoins(7 * em);
        const addedSlots = weaveLabLinks(1, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:echo-mint',
          sourceName: 'Echo Mint',
          icon: 'delapouite/two-coins',
          accent: '#6D28D9',
          causeText: `Echo → +${c} Coins & +1 Link`,
          badge: `+${c}¢ · +LINK`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: addedSlots.length > 0 ? addedSlots : matchedSlots,
          vfx: 'coin',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
      const ccCore = relicCount(run, 'cascade-core');
      if (ccCore > 0) {
        bonusFires += ccCore;
        bonusBlastPctThisMatch += 15 * ccCore;
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:cascade-core',
          sourceName: 'Cascade Core',
          icon: 'lorc/fire-ring',
          accent: '#DC2626',
          causeText: `Echo → Free Fire & +${15 * ccCore}% Blast!`,
          badge: `FREE FIRE · +${15 * ccCore}%`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'flame',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }
      const chReact = relicCount(run, 'chain-reaction');
      if (chReact > 0) {
        run.attrs.bonusEchoPct += 4 * chReact;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:chain-reaction',
          sourceName: 'Chain Reaction',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `Echo → permanent +${4 * chReact}% Echo!`,
          badge: `+${4 * chReact}% PERM ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // ── 3. Trait-Hunt & Playstyle Triggers (All-Bolt / Rainbow / All-Unique / Streak / Shields) ─

    // 3a. All-Bolt Hunt (Rally Horn, Overvolt Coil, Volt Purist, Storm Battery, Thunder Anvil)
    if (allBolts) {
      const hasAnyBoltPiece =
        hasLabWeapon(run, 'rally-horn') ||
        hasLabWeapon(run, 'overvolt-coil') ||
        relicCount(run, 'volt-purist') > 0 ||
        relicCount(run, 'bolt-battery') > 0 ||
        relicCount(run, 'bolt-forge') > 0 ||
        relicCount(run, 'bolt-surge') > 0;

      const vp = relicCount(run, 'volt-purist');
      if (vp > 0) {
        run.attrs.boltCharge += 4 * vp;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:volt-purist',
          sourceName: 'Volt Purist',
          icon: 'lorc/lightning-arc',
          accent: '#CA8A04',
          causeText: `All-Bolt Specialist → +${4 * vp} Bolt Charge!`,
          badge: `+${4 * vp}⚡ PURE`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'drum',
        });
      }

      const rallyCopies = labWeaponCount(run, 'rally-horn');
      if (rallyCopies > 0) {
        const evoRally = isLabWeaponEvolved(run, 'rally-horn');
        const addCharge = (evoRally ? 8 : 5) * rallyCopies;
        run.attrs.boltCharge += addCharge;
        boltRefillCount = Math.max(boltRefillCount, evoRally ? 2 : 1);
        if (evoRally) freeLasers += rallyCopies;
        const rallyDmg = run.attrs.boltCharge * rallyCopies;
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: evoRally ? 'Thunder Brigade' : 'Rally Horn',
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: evoRally
            ? `All-Bolt → +${addCharge} Charge (${run.attrs.boltCharge} total) + Free Laser!`
            : `All-Bolt → +${addCharge} permanent Bolt Charge (${rallyDmg} damage!)`,
          badge: `+${rallyDmg} damage · ⚡${run.attrs.boltCharge}`,
          damageDelta: rallyDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'drum',
        });
      } else if (hasAnyBoltPiece && vp === 0) {
        run.attrs.boltCharge += 2;
      }

      const coilCopies = labWeaponCount(run, 'overvolt-coil');
      if (coilCopies > 0) {
        const evoCoil = isLabWeaponEvolved(run, 'overvolt-coil');
        boltRefillCount = 3;
        const weave = (evoCoil ? 2 : 1) * coilCopies;
        const addedSlots = weaveLabLinks(weave, true);
        fight.tempRicochetBonusPct = raiseTo(90, fight.tempRicochetBonusPct, 30 * coilCopies);
        if (evoCoil) {
          bonusEchoPctThisMatch += 30 * coilCopies;
        }
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:overvolt-coil',
          sourceName: evoCoil ? 'Tesla Cascade' : 'Overvolt Coil',
          icon: 'lorc/lightning-arc',
          accent: '#EAB308',
          causeText: evoCoil
            ? `All-Bolt → 3 Bolt refills, +${weave} Links, +${30 * coilCopies}% Bounce & +${30 * coilCopies}% Echo!`
            : `All-Bolt → 3 Bolt refills, +${weave} Link & +${30 * coilCopies}% Bounce!`,
          badge: evoCoil ? `+${30 * coilCopies}% BNC/ECH · 3⚡` : `+${30 * coilCopies}% BOUNCE · 3⚡`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: addedSlots.length > 0 ? addedSlots : matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: evoCoil ? 'echo' : 'ricochet',
          sound: 'ricochet',
        });
      }

      const bb = relicCount(run, 'bolt-battery');
      if (bb > 0) {
        const gain = 8 * bb;
        run.attrs.bonusLaserPct += gain;
        run.attrs.bonusRicochetPct += gain;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:bolt-battery',
          sourceName: 'Storm Battery',
          icon: 'lorc/power-lightning',
          accent: '#CA8A04',
          causeText: `All-Bolt → permanent +${gain}% Laser & +${gain}% Bounce!`,
          badge: `+${gain}%⚡ PERM`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'laser',
          sound: 'laser',
        });
      }

      const bf = relicCount(run, 'bolt-forge');
      if (bf > 0) {
        const slotAdd = 3 * bf;
        for (const s of matchedSlots) addSlotPower(s, slotAdd);
        const c = awardCoins(8 * bf);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:bolt-forge',
          sourceName: 'Thunder Anvil',
          icon: 'lorc/lightning-helix',
          accent: '#D97706',
          causeText: `All-Bolt → +${slotAdd} Spot Damage & +${c} Coins`,
          badge: `+${slotAdd} SPOT · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // 3b. Rainbow Hunt (3 different colors!)
    if (isRainbow) {
      run.attrs.rainbowCount += 1;
      if (hasLabWeapon(run, 'prismatic-ray')) {
        freeLasers += 1;
      }
      if (hasShading && isLabWeaponEvolved(run, 'prism-veil')) {
        freeLasers += 1;
      }

      const rf = relicCount(run, 'rainbow-focus');
      if (rf > 0) {
        const c = awardCoins(5 * rf);
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:rainbow-focus',
          sourceName: 'Rainbow Focus',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: `Rainbow Specialist → +50% damage & +${c} Coins!`,
          badge: `+${c}¢ · PURE`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }

      const cs = relicCount(run, 'chroma-supernova');
      if (cs > 0) {
        freeBlasts += cs;
        freeLasers += cs;
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:chroma-supernova',
          sourceName: 'Chroma Supernova',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: 'Rainbow Legendary → Free Blast + Free Laser!',
          badge: 'FREE 💥 + 🔦!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }

      const rm = relicCount(run, 'rainbow-mint');
      if (rm > 0) {
        const c = awardCoins(8 * rm);
        const hTargets = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
          rng
        ).slice(0, rm);
        for (const hs of hTargets) fight.board[hs] = { ...fight.board[hs], holo: true };
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:rainbow-mint',
          sourceName: 'Rainbow Mint',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: `Rainbow → +${c} Coins & +${rm} Holo card!`,
          badge: `+${c}¢ · +HOLO`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: hTargets.length > 0 ? hTargets : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }

      const rb = relicCount(run, 'rainbow-beam');
      if (rb > 0) {
        freeLasers += rb;
        run.attrs.bonusLaserPct += 5 * rb;
        pushStep({
          kind: 'laser',
          sourceRef: 'relic:rainbow-beam',
          sourceName: 'Spectrum Ray',
          icon: 'lorc/crystal-wand',
          accent: '#0284C7',
          causeText: `Rainbow → Free Laser & permanent +${5 * rb}% Laser!`,
          badge: `FREE LASER · +${5 * rb}%`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'laser',
          sound: 'rainbow',
        });
      }

      const rl = relicCount(run, 'rainbow-links');
      if (rl > 0) {
        const addedSlots = weaveLabLinks(1, true);
        for (const s of matchedSlots) addSlotPower(s, 2 * rl);
        pushStep({
          kind: 'link',
          sourceRef: 'relic:rainbow-links',
          sourceName: 'Chroma Web',
          icon: 'delapouite/star-formation',
          accent: '#0D9488',
          causeText: `Rainbow → +1 Link & +${2 * rl} Spot Damage!`,
          badge: `+LINK · +${2 * rl} SPOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: addedSlots.length > 0 ? addedSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    // 3c. All-Unique Hunt (Every active trait different — massive permanent scaling!)
    if (isAllUnique) {
      run.attrs.uniqueCount += 1;

      const up = relicCount(run, 'unique-purist');
      if (up > 0) {
        bonusLaserPctThisMatch += 10 * up;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-purist',
          sourceName: 'Unique Purist',
          icon: 'delapouite/triangle-target',
          accent: '#7C3AED',
          causeText: `All-Different Specialist → +70% damage & +${10 * up}% Laser!`,
          badge: `+${10 * up}% LASER`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const prismCopies = labWeaponCount(run, 'prism-compass');
      if (prismCopies > 0) {
        const evoPrism = isLabWeaponEvolved(run, 'prism-compass');
        const addPct = (evoPrism ? 20 : 10) * prismCopies;
        run.attrs.bonusLaserPct += addPct;
        run.attrs.bonusBlastPct += addPct;
        if (evoPrism) {
          run.attrs.bonusEchoPct += 8 * prismCopies;
          for (const s of matchedSlots) addSlotPower(s, 2 * prismCopies);
        }
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: evoPrism ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: evoPrism
            ? `All-Different → perm +${addPct}% Laser/Blast, +${8 * prismCopies}% Echo & +${2 * prismCopies} Spot Damage!`
            : `All-Different → permanent +${addPct}% Laser & +${addPct}% Blast!`,
          badge: `+${addPct}% PERM!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const us = relicCount(run, 'unique-snowball');
      if (us > 0) {
        run.attrs.bonusBlastPct += 15 * us;
        run.attrs.bonusEchoPct += 10 * us;
        const c = awardCoins(10 * us);
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-snowball',
          sourceName: 'Unique Catalyst',
          icon: 'delapouite/polar-star',
          accent: '#7C3AED',
          causeText: `All-Different → perm +${15 * us}% Blast, +${10 * us}% Echo & +${c}¢!`,
          badge: `+${15 * us}%💥 +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const ua = relicCount(run, 'unique-anvil');
      if (ua > 0) {
        const addSlot = 3 * ua;
        for (const s of matchedSlots) addSlotPower(s, addSlot);
        weaveLabLinks(1, true);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:unique-anvil',
          sourceName: 'Perfection Forge',
          icon: 'delapouite/keystone-crown',
          accent: '#6D28D9',
          causeText: `All-Different → +${addSlot} Spot Damage & +1 Link!`,
          badge: `+${addSlot} SPOT · +LINK`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // ── 3c-2. Match-Pattern Long-Term Growth Relics (24 Relics · Independent Subset Trigger Hierarchy!) ─
    // Single-Color Hunts
    if (t.allOrange) {
      const n = relicCount(run, 'amber-hearth');
      if (n > 0) {
        run.attrs.bonusFirePct += 5 * n;
        for (const s of matchedSlots) addSlotPower(s, 1 * n);
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:amber-hearth',
          sourceName: 'Amber Hearth',
          icon: 'lorc/campfire',
          accent: '#DF5A00',
          causeText: `All-Orange Set → perm +${5 * n}% Fire & +${n} Spot Damage!`,
          badge: `+${5 * n}%🔥 · +${n} SL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'flame',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }
    }
    if (t.allBlue) {
      const n = relicCount(run, 'cobalt-prism');
      if (n > 0) {
        run.attrs.bonusLaserPct += 5 * n;
        run.attrs.bonusRicochetPct += 5 * n;
        pushStep({
          kind: 'laser',
          sourceRef: 'relic:cobalt-prism',
          sourceName: 'Cobalt Prism',
          icon: 'lorc/water-splash',
          accent: '#007ED9',
          causeText: `All-Blue Set → perm +${5 * n}% Laser & +${5 * n}% Bounce!`,
          badge: `+${5 * n}% LS/BNC`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'laser',
          sound: 'laser',
        });
      }
    }
    if (t.allPurple) {
      const n = relicCount(run, 'amethyst-ledger');
      if (n > 0) {
        run.attrs.bonusHoloPct += 5 * n;
        run.attrs.luck += 4 * n;
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:amethyst-ledger',
          sourceName: 'Amethyst Ledger',
          icon: 'lorc/gem-pendant',
          accent: '#940E65',
          causeText: `All-Purple Set → perm +${5 * n}% Holo & +${4 * n} Luck!`,
          badge: `+${5 * n}% HL · +${4 * n}🍀`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'holo',
          sound: 'luck',
        });
      }
    }
    // Single-Shape Hunts
    if (t.allCircles) {
      const n = relicCount(run, 'orbit-mortar');
      if (n > 0) {
        run.attrs.bonusBlastPct += 5 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 2 * n;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:orbit-mortar',
          sourceName: 'Orbit Mortar',
          icon: 'delapouite/plain-circle',
          accent: '#C2410C',
          causeText: `All-Circle Set → perm +${5 * n}% Blast & +${2 * n} Base damage!`,
          badge: `+${5 * n}%💥 · +${2 * n} damage`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'ring',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }
    }
    if (t.allTriangles) {
      const n = relicCount(run, 'apex-pyramid');
      if (n > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 5 * n;
        run.attrs.bonusCritMultPct = (run.attrs.bonusCritMultPct ?? 0) + 10 * n;
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:apex-pyramid',
          sourceName: 'Apex Pyramid',
          icon: 'delapouite/triangle-target',
          accent: '#D97706',
          causeText: `All-Triangle Set → perm +${5 * n}% Crit & +${10 * n}% Crit damage!`,
          badge: `+${5 * n}% CR · +${10 * n}%×`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'crit',
          sound: 'anvil',
        });
      }
    }
    if (t.allBolts) {
      const n = relicCount(run, 'storm-capacitor');
      if (n > 0) {
        run.attrs.bonusEchoPct += 5 * n;
        run.attrs.boltCharge += 3 * n;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:storm-capacitor',
          sourceName: 'Storm Capacitor',
          icon: 'lorc/tesla-coil',
          accent: '#CA8A04',
          causeText: `All-Bolt Set → perm +${5 * n}% Echo & +${3 * n} Bolt Charge!`,
          badge: `+${5 * n}% ECH · +${3 * n}⚡`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'echo',
        });
      }
    }
    // Count / Number Hunts
    if (t.all1s) {
      const n = relicCount(run, 'lone-star-seal');
      if (n > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 10 * n;
        run.attrs.bonusLaserPct += 5 * n;
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:lone-star-seal',
          sourceName: 'Lone Star Seal',
          icon: 'lorc/flat-star',
          accent: '#B45309',
          causeText: `All-1s Set → perm +${10 * n}% Crit & +${5 * n}% Laser!`,
          badge: `+${10 * n}% CR · +${5 * n}% LS`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'crit',
          sound: 'laser',
        });
      }
    }
    if (t.all2s) {
      const n = relicCount(run, 'twin-mint-die');
      if (n > 0) {
        run.attrs.bonusCoinPerMatch = (run.attrs.bonusCoinPerMatch ?? 0) + 1 * n;
        run.attrs.luck += 5 * n;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:twin-mint-die',
          sourceName: 'Twin Mint Die',
          icon: 'delapouite/two-coins',
          accent: '#A16207',
          causeText: `All-2s Set → perm +${n}¢/Match & +${5 * n} Luck!`,
          badge: `+${n}¢/M · +${5 * n}🍀`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }
    if (t.all3s) {
      const n = relicCount(run, 'trinity-anvil');
      if (n > 0) {
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 3 * n;
        for (const s of matchedSlots) addSlotPower(s, 3 * n);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:trinity-anvil',
          sourceName: 'Trinity Anvil',
          icon: 'lorc/anvil-impact',
          accent: '#B45309',
          causeText: `All-3s Set → perm +${3 * n} Base damage & +${3 * n} Slot ×3!`,
          badge: `+${3 * n} damage · +${3 * n} SL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }
    if (t.allSameNumber) {
      const n = relicCount(run, 'steady-metronome');
      if (n > 0) {
        run.attrs.bonusChainPct = (run.attrs.bonusChainPct ?? 0) + 5 * n;
        run.attrs.bonusRicochetPct += 5 * n;
        pushStep({
          kind: 'ricochet',
          sourceRef: 'relic:steady-metronome',
          sourceName: 'Steady Metronome',
          icon: 'delapouite/metronome',
          accent: '#0F766E',
          causeText: `Same-Count Set → perm +${5 * n}% Chain damage & +${5 * n}% Bounce!`,
          badge: `+${5 * n}% CHN/BNC`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'ring',
          highlightAttr: 'ricochet',
          sound: 'drum',
        });
      }
    }
    if (t.isAllDiffNumbers) {
      const n = relicCount(run, 'ascending-ladder');
      if (n > 0) {
        run.attrs.bonusBlastPct += 5 * n;
        run.attrs.bonusEchoPct += 5 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 2 * n;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:ascending-ladder',
          sourceName: 'Ascending Ladder',
          icon: 'delapouite/upgrade',
          accent: '#4F46E5',
          causeText: `1-2-3 Set → perm +${5 * n}% Blast/Echo & +${2 * n} Base damage!`,
          badge: `+${5 * n}% BL/ECH`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }
    }
    // Shading Hunts (guarded by Shading active via classifyLabMatch!)
    if (t.allSolid) {
      const n = relicCount(run, 'obsidian-seal');
      if (n > 0) {
        run.attrs.bonusBlastPct += 10 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 4 * n;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:obsidian-seal',
          sourceName: 'Obsidian Seal',
          icon: 'lorc/stone-tablet',
          accent: '#334155',
          causeText: `All-Solid Set → perm +${10 * n}% Blast & +${4 * n} Base damage!`,
          badge: `+${10 * n}%💥 · +${4 * n} damage`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          highlightAttr: 'blast',
          sound: 'anvil',
        });
      }
    }
    if (t.allStriped) {
      const n = relicCount(run, 'stripe-loom');
      if (n > 0) {
        run.attrs.bonusFirePct += 10 * n;
        run.attrs.bonusRicochetPct += 10 * n;
        run.attrs.bonusChainPct = (run.attrs.bonusChainPct ?? 0) + 5 * n;
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:stripe-loom',
          sourceName: 'Stripe Loom',
          icon: 'lorc/layered-armor',
          accent: '#0D9488',
          causeText: `All-Striped Set → perm +${10 * n}% Fire/Bounce & +${5 * n}% Chain!`,
          badge: `+${10 * n}% FI/BNC`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'flame',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }
    }
    if (t.allOutline) {
      const n = relicCount(run, 'chalk-etcher');
      if (n > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 10 * n;
        run.attrs.bonusLaserPct += 10 * n;
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:chalk-etcher',
          sourceName: 'Chalk Etcher',
          icon: 'lorc/compass',
          accent: '#0284C7',
          causeText: `All-Outline Set → perm +${10 * n}% Crit & +${10 * n}% Laser!`,
          badge: `+${10 * n}% CR/LS`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'crit',
          sound: 'laser',
        });
      }
    }
    if (t.isAllDiffShading) {
      const n = relicCount(run, 'ink-spectrum');
      if (n > 0) {
        run.attrs.bonusEchoPct += 10 * n;
        run.attrs.bonusHoloPct += 10 * n;
        run.attrs.luck += 6 * n;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:ink-spectrum',
          sourceName: 'Ink Spectrum',
          icon: 'delapouite/palette',
          accent: '#7C3AED',
          causeText: `3-Shading Set → perm +${10 * n}% Echo/Holo & +${6 * n} Luck!`,
          badge: `+${10 * n}% ECH/HL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'echo',
          sound: 'rainbow',
        });
      }
    }
    // Multi-Diff & Prestige Hunts (Subset Law: all fire independently when isAllUnique!)
    if (t.isAllDiffShapes) {
      const n = relicCount(run, 'geo-compass');
      if (n > 0) {
        run.attrs.bonusRicochetPct += 5 * n;
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 5 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 2 * n;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:geo-compass',
          sourceName: 'Geo Compass',
          icon: 'delapouite/direction-signs',
          accent: '#0891B2',
          causeText: `3-Shapes Set → perm +${5 * n}% Bounce/Crit & +${2 * n} damage!`,
          badge: `+${5 * n}% BNC/CR`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'ricochet',
          sound: 'rainbow',
        });
      }
    }
    if (isRainbow) {
      const n = relicCount(run, 'rainbow-chronicle');
      if (n > 0) {
        run.attrs.bonusHoloPct += 5 * n;
        run.attrs.bonusChainPct = (run.attrs.bonusChainPct ?? 0) + 5 * n;
        run.attrs.luck += 4 * n;
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:rainbow-chronicle',
          sourceName: 'Rainbow Chronicle',
          icon: 'lorc/open-book',
          accent: '#C026D3',
          causeText: `Rainbow Set → perm +${5 * n}% Holo/Chain & +${4 * n} Luck!`,
          badge: `+${5 * n}% HL/CHN`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }
    }
    if (t.isAllUnique) {
      const n = relicCount(run, 'prism-obelisk');
      if (n > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 10 * n;
        run.attrs.bonusChainPct = (run.attrs.bonusChainPct ?? 0) + 10 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 5 * n;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:prism-obelisk',
          sourceName: 'Prism Obelisk',
          icon: 'lorc/crystal-bars',
          accent: '#7C3AED',
          causeText: `All-Different Set → perm +${10 * n}% Crit/Chain & +${5 * n} damage!`,
          badge: `+${10 * n}% CR/CHN`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }
    }
    if (t.isAllOrangeCircles) {
      const n = relicCount(run, 'solar-orb-emblem');
      if (n > 0) {
        run.attrs.bonusFirePct += 15 * n;
        run.attrs.bonusBlastPct += 15 * n;
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 5 * n;
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:solar-orb-emblem',
          sourceName: 'Solar Orb Emblem',
          icon: 'lorc/sun',
          accent: '#EA580C',
          causeText: `All-Orange Circles → perm +${15 * n}% Fire/Blast & +${5 * n} damage!`,
          badge: `+${15 * n}% FI/BL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }
    }
    if (t.isAllBlueBolts) {
      const n = relicCount(run, 'azure-storm-crest');
      if (n > 0) {
        run.attrs.bonusLaserPct += 15 * n;
        run.attrs.bonusEchoPct += 10 * n;
        run.attrs.boltCharge += 6 * n;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:azure-storm-crest',
          sourceName: 'Azure Storm Crest',
          icon: 'lorc/thunder-struck',
          accent: '#0284C7',
          causeText: `All-Blue Bolts → perm +${15 * n}% Laser, +${10 * n}% Echo & +${6 * n}⚡!`,
          badge: `+${15 * n}% LS · +${6 * n}⚡`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'laser',
        });
      }
    }
    if (t.isAllPurpleTriangles) {
      const n = relicCount(run, 'violet-apex-seal');
      if (n > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 15 * n;
        run.attrs.bonusHoloPct += 15 * n;
        run.attrs.bonusCoinPerMatch = (run.attrs.bonusCoinPerMatch ?? 0) + 2 * n;
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:violet-apex-seal',
          sourceName: 'Violet Apex Seal',
          icon: 'delapouite/star-formation',
          accent: '#940E65',
          causeText: `All-Purple Triangles → perm +${15 * n}% Crit/Holo & +${2 * n}¢/Match!`,
          badge: `+${15 * n}% CR/HL`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'crit',
          sound: 'rainbow',
        });
      }
    }
    // Clone Trio (All-Exact-Same) Payoffs!
    if (t.isAllSameEverything) {
      run.attrs.cloneCount = (run.attrs.cloneCount ?? 0) + 1;

      const ds = relicCount(run, 'doppel-sigil');
      if (ds > 0) {
        run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 5 * ds;
        run.attrs.bonusEchoPct += 5 * ds;
        for (const s of matchedSlots) addSlotPower(s, 2 * ds);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:doppel-sigil',
          sourceName: 'Doppel Sigil',
          icon: 'delapouite/gemini',
          accent: '#0E7490',
          causeText: `Identical Set → perm +${5 * ds} Base damage, +${5 * ds}% Echo & +${2 * ds} Spot Damage!`,
          badge: `+${5 * ds} damage · +${5 * ds}% ECH`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'clones',
          sound: 'echo',
        });
      }

      const hm = relicCount(run, 'hall-of-mirrors');
      if (hm > 0) {
        run.attrs.bonusCritPct = (run.attrs.bonusCritPct ?? 0) + 10 * hm;
        run.attrs.bonusChainPct = (run.attrs.bonusChainPct ?? 0) + 10 * hm;
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:hall-of-mirrors',
          sourceName: 'Hall of Mirrors',
          icon: 'lorc/mirror-mirror',
          accent: '#0891B2',
          causeText: `Identical Set (2×) → perm +${10 * hm}% Crit & +${10 * hm}% Chain damage!`,
          badge: `+${10 * hm}% CR/CHN`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'clones',
          sound: 'rainbow',
        });
      }

      const sc = relicCount(run, 'singularity-crown');
      if (sc > 0) {
        freeBlasts += sc;
        freeLasers += sc;
        run.attrs.bonusBlastPct += 10 * sc;
        run.attrs.bonusFirePct += 10 * sc;
        run.attrs.bonusLaserPct += 10 * sc;
        run.attrs.bonusRicochetPct += 10 * sc;
        run.attrs.bonusEchoPct += 10 * sc;
        const c = awardCoins(10 * sc);
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:singularity-crown',
          sourceName: 'Singularity Crown',
          icon: 'lorc/spiked-halo',
          accent: '#0E7490',
          causeText: `Identical Set Legendary → Free Blast + Laser, +${10 * sc}% to all chances & +${c}¢!`,
          badge: `ALL +${10 * sc}% · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'clones',
          sound: 'rainbow',
        });
      }
    }

    // 3d. Speed Streak (War Drum, Speed Sparks)
    const drumCopies = labWeaponCount(run, 'war-drum');
    if (drumCopies > 0 && isFastMatch && fight.streak > 0) {
      const evoDrum = isLabWeaponEvolved(run, 'war-drum');
      const drumDmg = (evoDrum ? 7 : 4) * fight.streak * drumCopies;
      const powerTargets = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      ).slice(0, 2);
      for (const t of powerTargets) {
        fight.board[t] = { ...fight.board[t], bonusPoints: (fight.board[t].bonusPoints ?? 0) + 4 * drumCopies };
      }
      if (evoDrum) {
        fight.tempRicochetBonusPct = raiseTo(80, fight.tempRicochetBonusPct, 15 * drumCopies);
        for (const s of matchedSlots) addSlotPower(s, drumCopies);
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: evoDrum ? 'Thunder Cadence' : 'War Drum',
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: evoDrum
          ? `Streak ${fight.streak}× → +${drumDmg} damage, +${15 * drumCopies}% Bounce & +${drumCopies} Spot Damage`
          : `Streak ${fight.streak}× → +${drumDmg} damage & +${4 * drumCopies} Power on 2 cards`,
        badge: `+${drumDmg} damage · ${fight.streak}×`,
        damageDelta: drumDmg,
        coinsDelta: 0,
        affectedSlots: [...matchedSlots, ...powerTargets],
        vfx: 'ring',
        weaponVoiceId: 'war-drum',
        highlightAttr: 'streak',
        sound: 'drum',
      });
    }

    const spCount = relicCount(run, 'speed-sparks');
    if (spCount > 0 && isFastMatch) {
      const c = awardCoins(3 * spCount);
      fight.tempFireBonusPct = raiseTo(60, fight.tempFireBonusPct, 15 * spCount);
      pushStep({
        kind: 'fire',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/flame-tunnel',
        accent: '#EA580C',
        causeText: `Quick match → +${15 * spCount}% Fire & +${c} Coins`,
        badge: `+${15 * spCount}% FIRE · +${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        weaponVoiceId: 'flint-spark',
        highlightAttr: 'fire',
        sound: 'fire',
      });
    }

    // 3e. Shields (Aegis Ward, Fortress Vault)
    const fm = relicCount(run, 'shield-mint');
    if (!isEcho && fm > 0 && run.hearts >= run.maxHearts && fight.matches % 2 === 0) {
      const beforeSh = fight.shields;
      fight.shields = Math.min(5, fight.shields + fm);
      const gainedSh = fight.shields - beforeSh;
      const c = awardCoins(6 * fm);
      pushStep({
        kind: 'shield',
        sourceRef: 'relic:shield-mint',
        sourceName: 'Fortress Vault',
        icon: 'lorc/eye-shield',
        accent: '#15803D',
        causeText: `Full Hearts → +${gainedSh} Shield & +${c} Coins!`,
        badge: gainedSh > 0 ? `+${gainedSh} SHIELD · +${c}¢` : `+${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        vfx: 'shield',
        weaponVoiceId: 'field-stone',
        highlightAttr: 'shields',
        sound: 'shield',
      });
    }

    if (hasLabWeapon(run, 'aegis-ward')) {
      const evoAegis = isLabWeaponEvolved(run, 'aegis-ward');
      if (!isEcho && evoAegis && fight.matches % 3 === 0) {
        fight.shields = Math.min(5, fight.shields + 1);
        const blastsFromShields = Math.min(3, Math.max(1, fight.shields));
        freeBlasts += blastsFromShields;
        pushStep({
          kind: 'shield',
          sourceRef: 'weapon:aegis-ward',
          sourceName: 'Retribution Aegis',
          icon: 'lorc/checked-shield',
          accent: '#15803D',
          causeText: `${fight.shields} Shields → +1 Shield & ${blastsFromShields} Free Blast${blastsFromShields === 1 ? '' : 's'}!`,
          badge: `+SHIELD · ${blastsFromShields}× BLAST`,
          damageDelta: fight.shields * 7,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      } else if (fight.shields > 0) {
        const shDmg = fight.shields * 7;
        pushStep({
          kind: 'shield',
          sourceRef: 'weapon:aegis-ward',
          sourceName: 'Aegis Ward',
          icon: 'lorc/checked-shield',
          accent: '#15803D',
          causeText: `${fight.shields} Shield${fight.shields === 1 ? '' : 's'} → +${shDmg} damage`,
          badge: `+${shDmg} damage`,
          damageDelta: shDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      }
    }

    // ── 4. Active Link Converters (Gilded Tethers + Web Forge) & Heavy Purse ─
    const activeLinksCount = fight.connections.length;
    if (activeLinksCount > 0) {
      const gt = relicCount(run, 'gilded-tethers');
      if (gt > 0) {
        const c = awardCoins(activeLinksCount * gt);
        const linkedSlots = [...new Set(fight.connections.flatMap(e => [e.positionA, e.positionB]))];
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:gilded-tethers',
          sourceName: 'Gilded Tethers',
          icon: 'lorc/gem-chain',
          accent: '#0D9488',
          causeText: `${activeLinksCount} Links → +${c} Coins`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: linkedSlots,
          vfx: 'coin',
          weaponVoiceId: 'connector',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const wf = relicCount(run, 'web-forge');
      if (wf > 0 && activeLinksCount >= 2) {
        const gain = Math.floor(activeLinksCount / 2) * wf;
        for (const s of matchedSlots) addSlotPower(s, gain);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:web-forge',
          sourceName: 'Web Forge',
          icon: 'lorc/clockwork',
          accent: '#0D9488',
          causeText: `${activeLinksCount} Links → +${gain} Spot Damage`,
          badge: `+${gain} SPOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          weaponVoiceId: 'connector',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    const hpCount = relicCount(run, 'heavy-purse');
    if (hpCount > 0 && run.coins >= 4) {
      const bonus = Math.min(45 * hpCount, Math.floor(run.coins / 4) * hpCount);
      pushStep({
        kind: 'damage',
        sourceRef: 'relic:heavy-purse',
        sourceName: 'Heavy Purse',
        icon: 'delapouite/coins-pile',
        accent: '#CA8A04',
        causeText: `${run.coins} Coins → +${bonus} Damage`,
        badge: `+${bonus} damage`,
        damageDelta: bonus,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'coin',
      });
    }

    // ── 5. Sticky / Piñata / Greedy Chest / Magnet Marks ──────────────────
    for (const s of matchedSlots) {
      const card = fight.board[s];
      if ((card.health ?? 1) > 1) {
        fight.board[s] = { ...card, health: (card.health ?? 2) - 1 };
        if (card.bounty) {
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: 'Piñata',
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: 'Piñata cracked! Match once more to pop!',
            badge: '1 HIT LEFT',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'ring',
            weaponVoiceId: 'pinata',
            highlightAttr: 'marks',
            sound: 'anvil',
          });
        }
      } else {
        clearedSlots.add(s);
        if (card.bounty) {
          const evoPinata = isLabWeaponEvolved(run, 'pinata');
          const pDmg = evoPinata ? 55 : 35;
          const pCoins = awardCoins(evoPinata ? 16 : 10);
          if (evoPinata) {
            freeBlasts += 1;
            for (const nb of neighborsOf(s, fight.board.length).slice(0, 2)) {
              fight.board[nb] = { ...fight.board[nb], holo: true, bonusMoney: (fight.board[nb].bonusMoney ?? 0) + 6 };
            }
          }
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: evoPinata ? 'Gilded Jackpot' : 'Piñata',
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: evoPinata ? 'Piñata popped! Holo + Blast!' : 'Piñata popped!',
            badge: `+${pDmg} damage · +${pCoins}¢`,
            damageDelta: pDmg,
            coinsDelta: pCoins,
            affectedSlots: [s],
            vfx: 'explosion',
            weaponVoiceId: 'pinata',
            highlightAttr: 'coins',
            sound: 'blast',
          });
          const ss = relicCount(run, 'sticky-shrapnel');
          if (ss > 0) {
            freeBlasts += ss;
            addSlotPower(s, 2 * ss);
            pushStep({
              kind: 'slot_power',
              sourceRef: 'relic:sticky-shrapnel',
              sourceName: 'Sticky Shrapnel',
              icon: 'lorc/spark-spirit',
              accent: '#DB2777',
              causeText: `Piñata popped → Free Blast & +${2 * ss} Slot`,
              badge: `FREE BLAST · +${2 * ss}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'anvil',
              weaponVoiceId: 'pinata',
              highlightAttr: 'blast',
              sound: 'anvil',
            });
          }
        }
        if (card.chest) {
          const evoChest = isLabWeaponEvolved(run, 'greedy-chest');
          const chestDmg = card.chest;
          if (evoChest) freeBlasts += 1;
          pushStep({
            kind: 'mark',
            sourceRef: 'weapon:greedy-chest',
            sourceName: evoChest ? "King's Vault" : 'Greedy Chest',
            icon: 'skoll/open-treasure-chest',
            accent: '#B45309',
            causeText: evoChest
              ? `Opened Vault → +${chestDmg} damage & Free Blast!`
              : `Opened Greedy Chest → +${chestDmg} damage!`,
            badge: `+${chestDmg} damage`,
            damageDelta: chestDmg,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'coin',
            weaponVoiceId: 'greedy-chest',
            highlightAttr: 'marks',
            sound: 'coin',
          });
        }
      }
    }

    // Grow any surviving Greedy Chests left on the board!
    if (!isEcho && hasLabWeapon(run, 'greedy-chest')) {
      const evoChest = isLabWeaponEvolved(run, 'greedy-chest');
      const dmgAdd = evoChest ? 15 : 9;
      const coinAdd = evoChest ? 5 : 3;
      for (let i = 0; i < fight.board.length; i++) {
        if (!clearedSlots.has(i) && fight.board[i].chest) {
          fight.board[i] = {
            ...fight.board[i],
            chest: (fight.board[i].chest ?? 9) + dmgAdd,
            bonusMoney: (fight.board[i].bonusMoney ?? 0) + coinAdd,
          };
        }
      }
    }

    // Magnet & Mark Converters (Marked Column, Bounty Weave)
    if (matchedMarkedSlots.length > 0) {
      if (hasLabWeapon(run, 'magnet')) {
        const evoMag = isLabWeaponEvolved(run, 'magnet');
        const mDmg = (evoMag ? 30 : 18) * matchedMarkedSlots.length;
        if (evoMag) {
          freeLasers += 1;
          forcedLaserColSlot = matchedMarkedSlots[0];
        }
        pushStep({
          kind: 'mark',
          sourceRef: 'weapon:magnet',
          sourceName: evoMag ? 'Lodestone Beam' : 'Magnet',
          icon: 'lorc/magnet',
          accent: '#BE123C',
          causeText: evoMag
            ? `Matched Mark → +${mDmg} damage & Column Laser!`
            : `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${mDmg} damage`,
          badge: `+${mDmg} damage`,
          damageDelta: mDmg,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'magnet',
          highlightAttr: 'marks',
          sound: 'anvil',
        });
      }

      const mb = relicCount(run, 'mark-blast');
      if (mb > 0) {
        freeBlasts += mb;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:mark-blast',
          sourceName: 'Marked Column',
          icon: 'lorc/archery-target',
          accent: '#BE123C',
          causeText: `Matched Mark → +${mb} Free Blast!`,
          badge: `+${mb} FREE BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'ring',
          weaponVoiceId: 'magnet',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }

      const mt = relicCount(run, 'mark-tether');
      if (mt > 0) {
        const addedSlots = weaveLabLinks(1, true);
        const c = awardCoins(6 * mt);
        pushStep({
          kind: 'link',
          sourceRef: 'relic:mark-tether',
          sourceName: 'Bounty Weave',
          icon: 'lorc/magnet-blast',
          accent: '#0D9488',
          causeText: `Matched Mark → +1 Link & +${c} Coins`,
          badge: `+LINK · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: addedSlots.length > 0 ? addedSlots : matchedMarkedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    // ── 6. Snap Connected Links (1-hop base, 2-hop when Neural Web Evolved!) ─
    const linkHops = hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone') ? 2 : 1;
    const snapped = snapConnectedComponents(fight.connections, matchedSlots, linkHops);
    if (snapped.snappedEdgeCount > 0) {
      fight.connections = snapped.remaining;
      fight.linksSnappedThisFight += snapped.snappedEdgeCount;
      run.stats.totalLinksSnapped += snapped.snappedEdgeCount;
      const perLink = isLabWeaponEvolved(run, 'link-stone') ? 11 : 7;
      const linkDmg = Math.round(
        Math.max(1, snapped.extraSlots.length || snapped.snappedEdgeCount) * perLink * statsBefore.procDamageMult
      );
      for (const es of snapped.extraSlots) clearedSlots.add(es);
      pushStep({
        kind: 'link',
        sourceRef: 'weapon:link-stone',
        sourceName: isLabWeaponEvolved(run, 'link-stone') ? 'Neural Web' : 'Link Snap',
        icon: 'lorc/linked-rings',
        accent: '#0D9488',
        causeText: `${snapped.snappedEdgeCount} Link${snapped.snappedEdgeCount === 1 ? '' : 's'} snapped!`,
        badge: `+${linkDmg} damage`,
        damageDelta: linkDmg,
        coinsDelta: 0,
        affectedSlots: [...matchedSlots, ...snapped.extraSlots],
        vfx: 'zap',
        weaponVoiceId: 'connector',
        highlightAttr: 'links',
        sound: 'link',
      });

      const vt = relicCount(run, 'volatile-tethers');
      if (vt > 0 && snapped.snappedEdgeCount >= 2) {
        bonusEchoPctThisMatch += 30 * vt;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:volatile-tethers',
          sourceName: 'Volatile Tethers',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `${snapped.snappedEdgeCount} Links snapped → +${30 * vt}% Echo`,
          badge: `+${30 * vt}% ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: snapped.extraSlots.length > 0 ? snapped.extraSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }

      const lmend = relicCount(run, 'link-mender');
      if (lmend > 0 && snapped.snappedEdgeCount >= 2 && !fight.linkMenderUsedThisFight) {
        fight.linkMenderUsedThisFight = true;
        applyLabHeal(lmend, 'relic:link-mender', 'Link Mender', 'lorc/chained-heart', '#0F766E', matchedSlots, () => {
          fight.shields = Math.min(5, fight.shields + lmend);
          pushStep({
            kind: 'shield',
            sourceRef: 'relic:link-mender',
            sourceName: 'Link Mender',
            icon: 'lorc/chained-heart',
            accent: '#0F766E',
            causeText: `${snapped.snappedEdgeCount} Links snapped at full ♥ → +${lmend} Shield!`,
            badge: `+${lmend} SHIELD`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: matchedSlots,
            vfx: 'shield',
            highlightAttr: 'shields',
            sound: 'shield',
          });
        });
      }
    }

    // ── 7. Spatial / Holo / New Adventure Board Weapons ───────────────────
    const neatCopies = labWeaponCount(run, 'neat-freak');
    if (neatCopies > 0 && touching3) {
      const evoNeat = isLabWeaponEvolved(run, 'neat-freak');
      const nDmg = (evoNeat ? 38 : 22) * neatCopies;
      const nBlast = (evoNeat ? 20 : 15) * neatCopies;
      fight.tempBlastBonusPct = raiseTo(80, fight.tempBlastBonusPct, nBlast);
      if (evoNeat) {
        for (const s of matchedSlots) addSlotPower(s, 2 * neatCopies);
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: evoNeat ? 'Zen Grid' : 'Neat Freak',
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: evoNeat ? `Touching cluster → +${nDmg}, +${nBlast}% Blast, +${2 * neatCopies} Slot` : `Touching cluster → +${nDmg} & +${nBlast}% Blast`,
        badge: `+${nDmg} damage · +${nBlast}%`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'blast',
        sound: 'anvil',
      });
    }

    const mirrorCopies = labWeaponCount(run, 'mirror-shard');
    if (mirrorCopies > 0 && fight.lastMatchedSlots.length > 0) {
      const prevSet = new Set(fight.lastMatchedSlots);
      const reused = matchedSlots.filter(s => prevSet.has(s));
      if (reused.length > 0) {
        const evoMirror = isLabWeaponEvolved(run, 'mirror-shard');
        const targets = new Set<number>();
        for (const s of reused) {
          if (evoMirror) {
            for (const rs of rowSlotsOf(s, fight.board.length)) targets.add(rs);
          } else {
            targets.add(s);
          }
        }
        const targetArr = [...targets];
        const addAmt = 3 * mirrorCopies;
        for (const tSlot of targetArr) addSlotPower(tSlot, addAmt);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: evoMirror ? 'Anvil Row' : 'Mirror Shard',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: evoMirror ? `Reused spot → +${addAmt} Spot Damage to whole row!` : `Reused ${reused.length} spot${reused.length === 1 ? '' : 's'} → +${addAmt} Spot Damage`,
          badge: `+${addAmt} SPOT ×${targetArr.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targetArr,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // Bingo Card: stamps matched spots; completing any row, col, or 3-diag blasts that line!
    const bingoCopies = labWeaponCount(run, 'bingo-card');
    if (bingoCopies > 0) {
      const evoBingo = isLabWeaponEvolved(run, 'bingo-card');
      const stamped = new Set<number>(fight.bingoStampedSlots ?? []);
      for (const s of matchedSlots) stamped.add(s);
      const boardLen = fight.board.length;
      const rows = Math.ceil(boardLen / LAB_GRID_COLS);
      const lines: number[][] = [];
      for (let r = 0; r < rows; r++) {
        const row = rowSlotsOf(r * LAB_GRID_COLS, boardLen);
        if (row.length === LAB_GRID_COLS) lines.push(row);
      }
      for (let c = 0; c < LAB_GRID_COLS; c++) {
        const col = colSlotsOf(c, boardLen);
        if (col.length >= 2) lines.push(col);
      }
      if (rows >= 3) {
        for (let r = 0; r <= rows - 3; r++) {
          lines.push([r * 3, (r + 1) * 3 + 1, (r + 2) * 3 + 2]);
          lines.push([r * 3 + 2, (r + 1) * 3 + 1, (r + 2) * 3]);
        }
      }
      const completedLines = lines.filter(line => line.every(s => stamped.has(s))).slice(0, 2);
      if (completedLines.length > 0) {
        let totalBingoDmg = 0;
        const allLineSlots = new Set<number>();
        for (const line of completedLines) {
          fight.bingoCount = (fight.bingoCount ?? 0) + 1;
          const idxNum = fight.bingoCount - 1;
          const lineDmg = Math.round(((evoBingo ? 45 + 25 * idxNum : 30 + 15 * idxNum) * bingoCopies) * statsBefore.procDamageMult);
          totalBingoDmg += lineDmg;
          for (const s of line) {
            allLineSlots.add(s);
            clearedSlots.add(s);
            stamped.delete(s);
            if (evoBingo) addSlotPower(s, 2 * bingoCopies);
          }
        }
        const affected = [...allLineSlots];
        if (evoBingo) {
          const holoPick = shuffle(
            Array.from({ length: boardLen }, (_, i) => i).filter(i => !clearedSlots.has(i)),
            rng
          )[0];
          if (holoPick !== undefined) fight.board[holoPick] = { ...fight.board[holoPick], holo: true };
        }
        pushStep({
          kind: 'blast',
          sourceRef: 'weapon:bingo-card',
          sourceName: evoBingo ? 'Inked Sockets' : 'Bingo Card',
          icon: 'delapouite/bingo',
          accent: '#EA580C',
          causeText: evoBingo
            ? `BINGO #${fight.bingoCount}! Blasted line (+${totalBingoDmg}), +${2 * bingoCopies} Slot & 1 Holo!`
            : `BINGO #${fight.bingoCount}! Blasted full line for +${totalBingoDmg} damage!`,
          badge: `BINGO! +${totalBingoDmg}`,
          damageDelta: totalBingoDmg,
          coinsDelta: 0,
          affectedSlots: affected,
          vfx: 'explosion',
          weaponVoiceId: 'bingo-card',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }
      fight.bingoStampedSlots = [...stamped];
    }

    // Bowling Ball: 2 in same row/col bowls that line (+10/+18 per card); 3 aligned = STRIKE (+45/+85)!
    const bowlCopies = labWeaponCount(run, 'bowling-ball');
    if (bowlCopies > 0) {
      const evoBowl = isLabWeaponEvolved(run, 'bowling-ball');
      const boardLen = fight.board.length;
      const mRows = matchedSlots.map(s => Math.floor(s / LAB_GRID_COLS));
      const mCols = matchedSlots.map(s => s % LAB_GRID_COLS);
      const allRow = mRows[0] === mRows[1] && mRows[1] === mRows[2];
      const allCol = mCols[0] === mCols[1] && mCols[1] === mCols[2];
      if (allRow || allCol) {
        const line = allRow ? rowSlotsOf(matchedSlots[0], boardLen) : colSlotsOf(matchedSlots[0], boardLen);
        for (const s of line) clearedSlots.add(s);
        const strikeDmg = Math.round((evoBowl ? 85 : 45) * bowlCopies * statsBefore.procDamageMult);
        if (evoBowl) {
          freeLasers += bowlCopies;
          bonusFires += bowlCopies;
        }
        pushStep({
          kind: 'laser',
          sourceRef: 'weapon:bowling-ball',
          sourceName: evoBowl ? 'Alley Inferno' : 'Bowling Ball',
          icon: 'delapouite/bowling-strike',
          accent: '#B91C1C',
          causeText: evoBowl
            ? `3-in-a-line STRIKE → +${strikeDmg} damage, Cross-Laser & Fire!`
            : `3-in-a-line STRIKE → crushed full line for +${strikeDmg} damage!`,
          badge: `STRIKE! +${strikeDmg}`,
          damageDelta: strikeDmg,
          coinsDelta: 0,
          affectedSlots: line,
          vfx: 'explosion',
          weaponVoiceId: 'bowling-ball',
          highlightAttr: 'laser',
          sound: 'blast',
        });
      } else {
        // Check if 2 matched cards share a row or column
        const sharedRow = mRows[0] === mRows[1] ? mRows[0] : mRows[1] === mRows[2] ? mRows[1] : mRows[0] === mRows[2] ? mRows[0] : -1;
        const sharedCol = mCols[0] === mCols[1] ? mCols[0] : mCols[1] === mCols[2] ? mCols[1] : mCols[0] === mCols[2] ? mCols[0] : -1;
        const rowLine = sharedRow >= 0 ? rowSlotsOf(sharedRow * LAB_GRID_COLS, boardLen) : [];
        const colLine = sharedCol >= 0 ? colSlotsOf(sharedCol, boardLen) : [];
        const bowlLine = colLine.length >= rowLine.length ? colLine : rowLine;
        if (bowlLine.length > 0) {
          for (const s of bowlLine) clearedSlots.add(s);
          const bowlDmg = Math.round(bowlLine.length * (evoBowl ? 18 : 10) * bowlCopies * statsBefore.procDamageMult);
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:bowling-ball',
            sourceName: evoBowl ? 'Alley Inferno' : 'Bowling Ball',
            icon: 'delapouite/bowling-strike',
            accent: '#B91C1C',
            causeText: `Bowled ${bowlLine.length} cards in line for +${bowlDmg} damage!`,
            badge: `BOWL +${bowlDmg}`,
            damageDelta: bowlDmg,
            coinsDelta: 0,
            affectedSlots: bowlLine,
            vfx: 'ring',
            weaponVoiceId: 'bowling-ball',
            highlightAttr: 'board',
            sound: 'drum',
          });
        }
      }
    }

    // Card Lasso: bounding box around 3 matched cards traps untouched cards (+9/+14 DMG & +4/+6 Power each)!
    const lassoCopies = labWeaponCount(run, 'card-lasso');
    if (lassoCopies > 0) {
      const evoLasso = isLabWeaponEvolved(run, 'card-lasso');
      const mRows = matchedSlots.map(s => Math.floor(s / LAB_GRID_COLS));
      const mCols = matchedSlots.map(s => s % LAB_GRID_COLS);
      const minR = Math.min(...mRows);
      const maxR = Math.max(...mRows);
      const minC = Math.min(...mCols);
      const maxC = Math.max(...mCols);
      const matchedSet = new Set(matchedSlots);
      const trapped: number[] = [];
      for (let r = minR; r <= maxR; r++) {
        for (let c = minC; c <= maxC; c++) {
          const idx = r * LAB_GRID_COLS + c;
          if (idx < fight.board.length && !matchedSet.has(idx)) {
            trapped.push(idx);
          }
        }
      }
      if (trapped.length > 0) {
        const pwrAdd = (evoLasso ? 6 : 4) * lassoCopies;
        for (const ts of trapped) {
          fight.board[ts] = { ...fight.board[ts], bonusPoints: (fight.board[ts].bonusPoints ?? 0) + pwrAdd };
        }
        const lassoDmg = Math.round(trapped.length * (evoLasso ? 14 : 9) * lassoCopies * statsBefore.procDamageMult);
        if (evoLasso) {
          weaveLabLinks(lassoCopies, true);
          if (trapped.length >= 4) freeBlasts += lassoCopies;
        }
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:card-lasso',
          sourceName: evoLasso ? 'Blast Corral' : 'Card Lasso',
          icon: 'delapouite/lasso',
          accent: '#B45309',
          causeText: evoLasso && trapped.length >= 4
            ? `Lassoed ${trapped.length} cards → +${lassoDmg} damage, +${pwrAdd} Pwr, +Link & Free Blast!`
            : `Lassoed ${trapped.length} trapped cards → +${lassoDmg} damage & +${pwrAdd} Power each!`,
          badge: `LASSO ×${trapped.length} +${lassoDmg}`,
          damageDelta: lassoDmg,
          coinsDelta: 0,
          affectedSlots: trapped,
          vfx: 'ring',
          weaponVoiceId: 'card-lasso',
          highlightAttr: 'board',
          sound: 'link',
        });
      }
    }

    // Twin Seed: matching any card with an exact active-trait Twin on board pops its Twin (+24 / +38 DMG)!
    const twinCopies = labWeaponCount(run, 'twin-seed');
    if (twinCopies > 0) {
      const evoTwin = isLabWeaponEvolved(run, 'twin-seed');
      const matchedSet = new Set(matchedSlots);
      const poppedTwins: number[] = [];
      const cardsMatchActiveTraits = (a: Card, b: Card): boolean =>
        fight.activeAttributes.every(attr => a[attr] === b[attr]);
      for (let k = 0; k < liveCards.length && poppedTwins.length < 2; k++) {
        const mc = liveCards[k];
        if (mc.isWild) continue;
        const foundIdx = fight.board.findIndex(
          (bc, idx) =>
            !matchedSet.has(idx) &&
            !clearedSlots.has(idx) &&
            !poppedTwins.includes(idx) &&
            !bc.isWild &&
            (bc.twinOf === mc.id || mc.twinOf === bc.id || cardsMatchActiveTraits(bc, mc))
        );
        if (foundIdx >= 0) poppedTwins.push(foundIdx);
      }
      if (poppedTwins.length > 0) {
        for (const ps of poppedTwins) clearedSlots.add(ps);
        const twinDmg = Math.round(poppedTwins.length * (evoTwin ? 38 : 24) * twinCopies * statsBefore.procDamageMult);
        if (evoTwin) {
          weaveLabLinks(twinCopies, true);
          bonusEchoPctThisMatch += 20 * twinCopies;
        }
        pushStep({
          kind: 'echo',
          sourceRef: 'weapon:twin-seed',
          sourceName: evoTwin ? 'Mirrored Echo' : 'Twin Seed',
          icon: 'delapouite/gemini',
          accent: '#0D9488',
          causeText: evoTwin
            ? `Popped ${poppedTwins.length} Twin${poppedTwins.length === 1 ? '' : 's'} → +${twinDmg} damage, +Link & +${20 * twinCopies}% Echo!`
            : `Popped ${poppedTwins.length} exact Twin${poppedTwins.length === 1 ? '' : 's'} for +${twinDmg} damage!`,
          badge: `TWIN POP +${twinDmg}`,
          damageDelta: twinDmg,
          coinsDelta: 0,
          affectedSlots: poppedTwins,
          vfx: 'sparkle',
          weaponVoiceId: 'twin-seed',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // Golden Goose: safe matches hatch Holo/Gold (+Evo +2 Luck); matching the Golden Egg breaks it!
    const gooseCopies = labWeaponCount(run, 'golden-goose');
    if (!isEcho && gooseCopies > 0 && fight.goldenEggSlot !== null && fight.goldenEggSlot !== undefined) {
      const evoGoose = isLabWeaponEvolved(run, 'golden-goose');
      const eggSlot = fight.goldenEggSlot;
      if (matchedSlots.includes(eggSlot)) {
        fight.goldenEggSlot = null;
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:golden-goose',
          sourceName: evoGoose ? 'Twin Nest' : 'Golden Goose',
          icon: 'delapouite/golden-egg',
          accent: '#CA8A04',
          causeText: 'Matched the Golden Egg — it cracked for this wave!',
          badge: 'EGG CRACKED!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [eggSlot],
          vfx: 'ring',
          weaponVoiceId: 'golden-goose',
          highlightAttr: 'luck',
          sound: 'anvil',
        });
      } else if (eggSlot < fight.board.length) {
        const untouched = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !matchedSlots.includes(i) && !clearedSlots.has(i) && i !== eggSlot
          ),
          rng
        );
        const hatchedSlots: number[] = [];
        for (let g = 0; g < gooseCopies; g++) {
          if (evoGoose) {
            const hSlot = untouched[g * 2] ?? untouched[0];
            const gSlot = untouched[g * 2 + 1] ?? untouched[1] ?? hSlot;
            if (hSlot !== undefined) {
              fight.board[hSlot] = { ...fight.board[hSlot], holo: true };
              hatchedSlots.push(hSlot);
            }
            if (gSlot !== undefined) {
              fight.board[gSlot] = { ...fight.board[gSlot], bonusMoney: (fight.board[gSlot].bonusMoney ?? 0) + 8 };
              if (!hatchedSlots.includes(gSlot)) hatchedSlots.push(gSlot);
            }
            run.attrs.luck += 2;
          } else {
            const target = untouched[g] ?? untouched[0];
            if (target !== undefined) {
              if (rng() < 0.5) {
                fight.board[target] = { ...fight.board[target], holo: true };
              } else {
                fight.board[target] = { ...fight.board[target], bonusMoney: (fight.board[target].bonusMoney ?? 0) + 5 };
              }
              hatchedSlots.push(target);
            }
          }
        }
        if (hatchedSlots.length > 0) {
          pushStep({
            kind: 'luck',
            sourceRef: 'weapon:golden-goose',
            sourceName: evoGoose ? 'Twin Nest' : 'Golden Goose',
            icon: 'delapouite/golden-egg',
            accent: '#CA8A04',
            causeText: evoGoose
              ? `Protected Egg → hatched Holo + Gold (+8¢) & +${2 * gooseCopies} perm Luck!`
              : 'Protected Egg → hatched a Holo or Gold (+5¢) card!',
            badge: evoGoose ? `HOLO+GOLD +${2 * gooseCopies}🍀` : 'HATCHED!',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: hatchedSlots,
            vfx: 'coin',
            weaponVoiceId: 'golden-goose',
            highlightAttr: 'luck',
            sound: 'luck',
          });
        }
      }
    }

    // Cryo Capacitor: ticks down 3 matches, then thaws card into Holo (+45 DMG) + guaranteed Echo!
    if (!isEcho && relicCount(run, 'cryo-capacitor') > 0 && (fight.cryoMatchesLeft ?? 0) > 0) {
      fight.cryoMatchesLeft = Math.max(0, (fight.cryoMatchesLeft ?? 1) - 1);
      const cSlot = fight.cryoSlot;
      if (fight.cryoMatchesLeft === 0) {
        const thawSlot = cSlot !== null && cSlot !== undefined && cSlot < fight.board.length ? cSlot : 0;
        fight.board[thawSlot] = {
          ...fight.board[thawSlot],
          frozen: undefined,
          locked: false,
          thawed: true,
          holo: true,
        };
        const cryoDmg = Math.round(45 * statsBefore.procDamageMult);
        bonusEchoPctThisMatch += 100;
        fight.cryoSlot = null;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:cryo-capacitor',
          sourceName: 'Cryo Capacitor',
          icon: 'lorc/frozen-block',
          accent: '#0284C7',
          causeText: `Cryo Thaw → Holo card, +${cryoDmg} damage & Guaranteed Echo!`,
          badge: `THAW +${cryoDmg} · ECHO!`,
          damageDelta: cryoDmg,
          coinsDelta: 0,
          affectedSlots: [thawSlot],
          vfx: 'starburst',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      } else if (cSlot !== null && cSlot !== undefined && cSlot < fight.board.length && (fight.board[cSlot].frozen ?? 0) > 0) {
        fight.board[cSlot] = { ...fight.board[cSlot], frozen: fight.cryoMatchesLeft };
      }
    }

    // Understudy visual & resonant mirror beat (fires whenever Understudy has a valid belt neighbor!)
    const understudyTargets = getUnderstudyTargets(run);
    if (understudyTargets.length > 0) {
      const evoUnder = isLabWeaponEvolved(run, 'understudy');
      const targetNames = understudyTargets
        .map(tid => LAB_WEAPON_MAP.get(tid)?.name ?? tid)
        .join(' + ');
      const mirrorDmg = Math.round((evoUnder ? 14 : 8) * understudyTargets.length * statsBefore.procDamageMult);
      pushStep({
        kind: 'echo',
        sourceRef: 'weapon:understudy',
        sourceName: evoUnder ? 'Twin Stage' : 'Understudy',
        icon: 'lorc/two-shadows',
        accent: '#6D28D9',
        causeText: `Mirrored ${targetNames} (2× bonuses & triggers)!`,
        badge: `MIRROR +${mirrorDmg}`,
        damageDelta: mirrorDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'understudy',
        highlightAttr: 'echo',
        sound: 'echo',
      });
    }

    if (holoCount > 0) {
      const hf = relicCount(run, 'holo-fuse');
      if (hf > 0) {
        freeBlasts += hf;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:holo-fuse',
          sourceName: 'Holo Fuse',
          icon: 'lorc/comet-spark',
          accent: '#0369A1',
          causeText: 'Holo matched → Guaranteed Free Blast!',
          badge: `+${hf} FREE BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'holo',
        });
      }
      const hm = relicCount(run, 'holo-mint');
      if (hm > 0) {
        const c = awardCoins(8 * hm);
        run.attrs.luck += 3 * hm;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:holo-mint',
          sourceName: 'Holo Mint',
          icon: 'lorc/gems',
          accent: '#0284C7',
          causeText: `Holo matched → +${c} Coins & +${3 * hm} Luck!`,
          badge: `+${c}¢ · +${3 * hm}🍀`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'luck',
          sound: 'luck',
        });
      }
    }

    // ── 8. >100% Multi-Proc LASERS (Prismatic Ray / Coin Beam / Spectrum Ray / Aegis) ─
    const statsPreLaser = computeLabLiveStats(run, fight);
    const effLaserPct = statsPreLaser.laserPct + bonusLaserPctThisMatch;
    let laserCount = Math.min(3, rollMultiProcCount(effLaserPct, rng, 2) + freeLasers);
    if (laserCount > 0 && (fight.overchargeNextProc ?? 0) > 0) {
      fight.overchargeNextProc = (fight.overchargeNextProc ?? 1) - 1;
      laserCount = Math.min(4, laserCount * 2);
    }

    if (laserCount > 0) {
      const evoLaser = hasLabWeapon(run, 'prismatic-ray') && isLabWeaponEvolved(run, 'prismatic-ray');
      const perTileDmg = Math.round(((evoLaser ? 15 : 11) + statsPreLaser.laserDmgBonus) * statsPreLaser.procDamageMult);
      const slicedSet = new Set<number>();

      for (let l = 0; l < laserCount; l++) {
        const origin = l === 0 && forcedLaserColSlot !== null ? forcedLaserColSlot : matchedSlots[l % matchedSlots.length];
        if (l === 0 && forcedLaserColSlot !== null) {
          for (const cs of colSlotsOf(origin, fight.board.length)) slicedSet.add(cs);
        } else {
          for (const rs of rowSlotsOf(origin, fight.board.length)) slicedSet.add(rs);
          if (evoLaser) {
            for (const cs of colSlotsOf(origin, fight.board.length)) slicedSet.add(cs);
          }
        }
      }

      const slicedSlots = [...slicedSet];
      for (const ss of slicedSlots) clearedSlots.add(ss);
      const laserCrit = rollCritHit(slicedSlots.length * perTileDmg, statsPreLaser.critPct + bonusCritPctThisMatch, statsPreLaser.critMult);
      const laserDmg = laserCrit.dmg;
      fight.lasersThisFight += laserCount;
      run.stats.totalLasers += laserCount;

      const laserOwnerRef = hasLabWeapon(run, 'prismatic-ray')
        ? 'weapon:prismatic-ray'
        : hasLabWeapon(run, 'glass-lance')
          ? 'weapon:glass-lance'
          : relicCount(run, 'rainbow-beam') > 0
            ? 'relic:rainbow-beam'
            : 'relic:coin-beam';
      const laserTag = laserCrit.isSuperCrit
        ? 'SUPER CRIT LASER!'
        : laserCrit.isCrit
          ? 'CRIT LASER!'
          : laserCount >= 3 ? `TRIPLE LASER ×${laserCount}!` : laserCount === 2 ? 'DOUBLE LASER!' : evoLaser ? 'CROSS-LASER!' : 'LASER!';

      pushStep({
        kind: 'laser',
        sourceRef: laserOwnerRef,
        sourceName: evoLaser ? 'Prism Cross' : laserCount >= 2 ? `Multi-Laser (${statsPreLaser.laserPct}%)` : 'Prismatic Ray',
        icon: 'lorc/laser-blast',
        accent: '#0284C7',
        causeText: laserCrit.isCrit
          ? `${laserCrit.isSuperCrit ? 'Super Crit' : 'Critical'} ×${Math.round(laserCrit.mult * 10) / 10}! Sliced ${slicedSlots.length} tiles!`
          : `Sliced ${slicedSlots.length} tiles across the board!`,
        badge: `${laserTag} +${laserDmg}`,
        damageDelta: laserDmg,
        coinsDelta: 0,
        isCrit: laserCrit.isCrit,
        isSuperCrit: laserCrit.isSuperCrit,
        affectedSlots: slicedSlots,
        vfx: 'beam',
        weaponVoiceId: 'prismatic-ray',
        highlightAttr: 'laser',
        sound: 'laser',
      });
      if (laserCrit.isCrit) triggerOnCritPayoffs(slicedSlots);

      const lm = relicCount(run, 'laser-mint');
      if (lm > 0) {
        const c = awardCoins(5 * laserCount * lm);
        const untouched = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !clearedSlots.has(i)),
          rng
        )[0];
        if (untouched !== undefined) {
          fight.board[untouched] = { ...fight.board[untouched], bonusMoney: (fight.board[untouched].bonusMoney ?? 0) + 4 };
        }
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:laser-mint',
          sourceName: 'Laser Mint',
          icon: 'lorc/laser-precision',
          accent: '#0284C7',
          causeText: `Laser → +${c} Coins & 1 Gold card`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: untouched !== undefined ? [untouched] : slicedSlots,
          vfx: 'coin',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const ll = relicCount(run, 'laser-loom');
      if (ll > 0) {
        const addedSlots = weaveLabLinks(1, true);
        if (addedSlots.length > 0) {
          pushStep({
            kind: 'link',
            sourceRef: 'relic:laser-loom',
            sourceName: 'Laser Loom',
            icon: 'skoll/laser-burst',
            accent: '#0F766E',
            causeText: 'Laser → wove +1 Link!',
            badge: '+1 LINK',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: addedSlots,
            vfx: 'zap',
            weaponVoiceId: 'connector',
            highlightAttr: 'links',
            sound: 'link',
          });
        }
      }

      const la = relicCount(run, 'laser-anvil');
      if (la > 0) {
        const anvilTargets = slicedSlots.slice(0, 3);
        for (const ss of anvilTargets) addSlotPower(ss, la);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:laser-anvil',
          sourceName: 'Laser Anvil',
          icon: 'lorc/anvil-impact',
          accent: '#D97706',
          causeText: `Laser → +${la} Spot Damage on ${anvilTargets.length} tiles!`,
          badge: `+${la} SPOT ×${anvilTargets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: anvilTargets,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // ── 9. >100% Multi-Proc RICOCHETS (Chaos Shard / Chain Ricochet / Overvolt / Tempo) ─
    const statsPreRic = computeLabLiveStats(run, fight);
    const effRicPct = statsPreRic.ricochetPct + bonusRicochetPctThisMatch;
    let ricCount = Math.min(3, rollMultiProcCount(effRicPct, rng, 3) + freeRicochets);
    if (ricCount > 0 && (fight.overchargeNextProc ?? 0) > 0) {
      fight.overchargeNextProc = (fight.overchargeNextProc ?? 1) - 1;
      ricCount = Math.min(4, ricCount * 2);
    }

    if (ricCount > 0) {
      const evoRic = hasLabWeapon(run, 'chaos-shard') && isLabWeaponEvolved(run, 'chaos-shard');
      const bouncesPer = (evoRic ? 5 : 3) + statsPreRic.extraRicochetBounces;
      const perBounceDmg = Math.round(((evoRic ? 14 : 10) + statsPreRic.ricochetDmgBonus) * statsPreRic.procDamageMult);
      const totalBounces = Math.min(fight.board.length, bouncesPer * ricCount);
      const bounceSlots = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, totalBounces);

      for (const bs of bounceSlots) clearedSlots.add(bs);
      if (evoRic && bounceSlots.length > 0) {
        const lastSlot = bounceSlots[bounceSlots.length - 1];
        fight.board[lastSlot] = { ...fight.board[lastSlot], holo: true };
      }
      // Super Ball: a Marked card sends the ball round twice more.
      const extraHits = relicCount(run, 'super-ball') > 0
        ? Math.min(6, 2 * bounceSlots.filter(bs => isLabCardMarked(fight.board[bs])).length)
        : 0;
      if (extraHits > 0) {
        pushStep({
          kind: 'ricochet', sourceRef: 'relic:super-ball', sourceName: 'Super Ball', icon: 'lorc/bouncing-sword', accent: '#0D9488',
          causeText: `Hit a Marked card: ${extraHits} more hits!`, badge: `+${extraHits} HITS`,
          damageDelta: 0, coinsDelta: 0, affectedSlots: bounceSlots.filter(bs => isLabCardMarked(fight.board[bs])), vfx: 'zap', highlightAttr: 'marks', sound: 'ricochet',
        });
      }
      const ricCrit = rollCritHit((bounceSlots.length + extraHits) * perBounceDmg, statsPreRic.critPct + bonusCritPctThisMatch, statsPreRic.critMult);
      const ricDmg = ricCrit.dmg;
      fight.ricochetsThisFight += ricCount;
      run.stats.totalRicochets += ricCount;

      const ricOwnerRef = hasLabWeapon(run, 'chaos-shard') ? 'weapon:chaos-shard' : 'relic:chain-ricochet';
      pushStep({
        kind: 'ricochet',
        sourceRef: ricOwnerRef,
        sourceName: evoRic ? 'Pinball Storm' : ricCount >= 2 ? `Multi-Bounce (${statsPreRic.ricochetPct}%)` : 'Chaos Shard',
        icon: 'lorc/bouncing-sword',
        accent: '#4F46E5',
        causeText: ricCrit.isCrit
          ? `${ricCrit.isSuperCrit ? 'Super Crit' : 'Critical'} ×${Math.round(ricCrit.mult * 10) / 10}! Bounced ×${bounceSlots.length}!`
          : `Lightning bounced across ${bounceSlots.length} cards!`,
        badge: `${ricCrit.isSuperCrit ? '×3 ' : ricCrit.isCrit ? 'CRIT ' : ''}BOUNCE ×${bounceSlots.length} +${ricDmg}`,
        damageDelta: ricDmg,
        coinsDelta: 0,
        isCrit: ricCrit.isCrit,
        isSuperCrit: ricCrit.isSuperCrit,
        affectedSlots: bounceSlots,
        vfx: 'zap',
        weaponVoiceId: 'chaos-shard',
        highlightAttr: 'ricochet',
        sound: 'ricochet',
      });
      if (ricCrit.isCrit) triggerOnCritPayoffs(bounceSlots);

      const ps = relicCount(run, 'pinball-sparks');
      if (ps > 0) {
        fight.tempFireBonusPct = raiseTo(70, fight.tempFireBonusPct, 10 * ricCount * ps);
        const c = awardCoins(3 * ricCount * ps);
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:pinball-sparks',
          sourceName: 'Pinball Sparks',
          icon: 'lorc/flame-tunnel',
          accent: '#DC2626',
          causeText: `Bounce → +${10 * ricCount * ps}% Fire & +${c} Coins`,
          badge: `+${10 * ricCount * ps}% FIRE · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: bounceSlots.slice(0, 3),
          vfx: 'flame',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'fire',
          sound: 'fire',
        });
      }

      const pb = relicCount(run, 'pinball-bombs');
      if (pb > 0) {
        fight.ricochetBounceCarry += bounceSlots.length;
        const triggered = Math.floor(fight.ricochetBounceCarry / 4) * pb;
        fight.ricochetBounceCarry = fight.ricochetBounceCarry % 4;
        if (triggered > 0) {
          freeBlasts += triggered;
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:pinball-bombs',
            sourceName: 'Pinball Bombs',
            icon: 'lorc/spiral-arrow',
            accent: '#EA580C',
            causeText: `${bounceSlots.length} bounces → +${triggered} Free Blast!`,
            badge: `+${triggered} FREE BLAST`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: bounceSlots.slice(-2),
            vfx: 'ring',
            weaponVoiceId: 'blast-powder',
            highlightAttr: 'blast',
            sound: 'blast',
          });
        }
      }

      if (run.fighter === 'Crafty Platypus') {
        const marked = stampFreshMarks(fight.board, 1, rng, clearedSlots);
        if (marked.length > 0) {
          pushStep({
            kind: 'fighter',
            sourceRef: fighterSourceRef,
            sourceName: fighterDef.title,
            icon: fighterDef.icon,
            accent: fighterDef.accent,
            causeText: 'Bounce Marked 1 surviving card!',
            badge: '+1 MARK',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: marked,
            vfx: 'ring',
            highlightAttr: 'marks',
            sound: 'fighter',
          });
        }
      }
    }

    // ── 10. >100% Multi-Proc BLASTS (Powder Purse / Blast Powder / Anvil Quake / Pinball Bombs) ─
    const statsMid = computeLabLiveStats(run, fight);
    const circleBlastBonus = hasLabWeapon(run, 'blast-powder') && allCircles ? 20 * labWeaponCount(run, 'blast-powder') : 0;
    const effBlastPct = statsMid.blastPct + circleBlastBonus + bonusBlastPctThisMatch;
    let blastCount = Math.min(3, rollMultiProcCount(effBlastPct, rng, 2) + freeBlasts);
    if (blastCount > 0 && (fight.overchargeNextProc ?? 0) > 0) {
      fight.overchargeNextProc = (fight.overchargeNextProc ?? 1) - 1;
      blastCount = Math.min(4, blastCount * 2);
    }

    if (blastCount > 0) {
      const evoBlast = hasLabWeapon(run, 'blast-powder') && isLabWeaponEvolved(run, 'blast-powder');
      const perCardDmg = Math.round(((evoBlast ? 15 : 11) + statsMid.blastDmgBonus) * statsMid.procDamageMult);
      const blastedSet = new Set<number>();

      for (let b = 0; b < blastCount; b++) {
        const origin = matchedSlots[b % matchedSlots.length];
        if (evoBlast) {
          for (const cs of colSlotsOf(origin, fight.board.length)) {
            if (!matchedSlots.includes(cs)) blastedSet.add(cs);
          }
        } else {
          const nbs = shuffle(neighborsOf(origin, fight.board.length).filter(n => !matchedSlots.includes(n)), rng);
          for (const nb of nbs.slice(0, 2)) blastedSet.add(nb);
        }
      }
      if (blastedSet.size < 2) {
        for (let s = 0; s < fight.board.length && blastedSet.size < 2; s++) {
          if (!matchedSlots.includes(s)) blastedSet.add(s);
        }
      }

      const blastedSlots = [...blastedSet];
      for (const bs of blastedSlots) clearedSlots.add(bs);
      const blastCrit = rollCritHit(blastedSlots.length * perCardDmg, statsMid.critPct + bonusCritPctThisMatch, statsMid.critMult);
      const blastDmg = blastCrit.dmg;
      fight.blastsThisFight += blastCount;
      run.stats.totalBlasts += blastCount;
      run.attrs.totalBlastsTriggered += blastCount;

      const blastOwnerRef =
        relicCount(run, 'powder-purse') > 0 && !hasLabWeapon(run, 'blast-powder')
          ? 'relic:powder-purse'
          : 'weapon:blast-powder';
      const blastLabel = blastCrit.isSuperCrit
        ? 'SUPER CRIT BOOM!'
        : blastCrit.isCrit
          ? 'CRIT BOOM!'
          : blastCount >= 3 ? `TRIPLE BLAST ×${blastCount}!` : blastCount === 2 ? 'DOUBLE BLAST!' : 'BLAST!';
      const pctNote = effBlastPct <= 0 ? 'Free Blast' : effBlastPct >= 100 ? `${effBlastPct}% overflow` : `${effBlastPct}% Blast`;

      pushStep({
        kind: 'blast',
        sourceRef: blastOwnerRef,
        sourceName: blastCount >= 2 ? `Multi-Blast (${pctNote})` : evoBlast ? 'Column Charge' : 'Blast',
        icon: 'lorc/bright-explosion',
        accent: '#EA580C',
        causeText: blastCrit.isCrit
          ? `${blastCrit.isSuperCrit ? 'Super Crit' : 'Critical'} ×${Math.round(blastCrit.mult * 10) / 10}! Shattered ${blastedSlots.length} cards!`
          : `${pctNote} → shattered ${blastedSlots.length} cards`,
        badge: `${blastLabel} +${blastDmg}`,
        damageDelta: blastDmg,
        coinsDelta: 0,
        isCrit: blastCrit.isCrit,
        isSuperCrit: blastCrit.isSuperCrit,
        affectedSlots: blastedSlots,
        vfx: 'explosion',
        weaponVoiceId: 'blast-powder',
        highlightAttr: 'blast',
        sound: 'blast',
      });
      if (blastCrit.isCrit) triggerOnCritPayoffs(blastedSlots);

      const ba = relicCount(run, 'blast-anvil');
      if (ba > 0) {
        const anvilSpots = blastedSlots.slice(0, 3);
        for (const bs of anvilSpots) addSlotPower(bs, ba);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:blast-anvil',
          sourceName: 'Blast Anvil',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: `Blast → +${ba} Spot Damage on ${anvilSpots.length} spots`,
          badge: `+${ba} SPOT ×${anvilSpots.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: anvilSpots,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      const sl = relicCount(run, 'shrapnel-loom');
      if (sl > 0) {
        fight.blastedCardsCarry += blastedSlots.length;
        const rawLinks = Math.floor(fight.blastedCardsCarry / 4) * sl;
        fight.blastedCardsCarry = fight.blastedCardsCarry % 4;
        const newLinks = Math.min(1, rawLinks);
        if (newLinks > 0) {
          const addedSlots = weaveLabLinks(newLinks, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
          if (addedSlots.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:shrapnel-loom',
              sourceName: 'Shrapnel Loom',
              icon: 'lorc/chained-arrow-heads',
              accent: '#0F766E',
              causeText: 'Blast shrapnel → wove +1 new Link!',
              badge: '+1 LINK',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: addedSlots,
              vfx: 'zap',
              weaponVoiceId: 'connector',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
        }
      }

      const bm = relicCount(run, 'blast-marks');
      if (bm > 0) {
        const stamped = stampFreshMarks(fight.board, 2 * bm, rng, clearedSlots);
        if (stamped.length > 0) {
          pushStep({
            kind: 'mark',
            sourceRef: 'relic:blast-marks',
            sourceName: 'Shrapnel Marks',
            icon: 'delapouite/eye-target',
            accent: '#BE123C',
            causeText: `Blast → Marked ${stamped.length} surviving cards!`,
            badge: `+${stamped.length} MARKS`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: stamped,
            vfx: 'ring',
            weaponVoiceId: 'magnet',
            highlightAttr: 'marks',
            sound: 'anvil',
          });
        }
      }

      const eb = relicCount(run, 'ember-blasts');
      if (eb > 0 && rng() < 0.45) {
        bonusFires += 1;
      }
      if (relicCount(run, 'inferno-core') > 0) {
        bonusFires += 1;
      }
    }

    // ── 11. >100% Multi-Proc FIRES (Flint Spark / Ember Blasts / Pinball Sparks / Tempo / Inferno Core) ─
    const statsPreFire = computeLabLiveStats(run, fight);
    const orangeFireBonus = hasLabWeapon(run, 'flint-spark') && allOrange ? 20 * labWeaponCount(run, 'flint-spark') : 0;
    const effFirePct = statsPreFire.firePct + orangeFireBonus;
    let fireCount = Math.min(2, rollMultiProcCount(effFirePct, rng, 2) + bonusFires);
    if (fireCount > 0 && (fight.overchargeNextProc ?? 0) > 0) {
      fight.overchargeNextProc = (fight.overchargeNextProc ?? 1) - 1;
      fireCount = Math.min(3, fireCount * 2);
    }
    // Eternal Flame: every 3rd Set the whole board burns.
    const boardOnFire = !isEcho && relicCount(run, 'eternal-flame') > 0 && fight.matches % 3 === 0;
    if (boardOnFire) {
      fireCount = Math.max(1, fireCount);
      pushStep({
        kind: 'fire', sourceRef: 'relic:eternal-flame', sourceName: 'Eternal Flame', icon: 'lorc/fireball', accent: '#EA580C',
        causeText: '3rd Set: the whole board is on Fire!', badge: 'BOARD ON FIRE!',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'flame', highlightAttr: 'fire', sound: 'fire',
      });
    }

    if (fireCount > 0) {
      const evoFire = hasLabWeapon(run, 'flint-spark') && isLabWeaponEvolved(run, 'flint-spark');
      const cardsPerFire = evoFire ? 4 : 2;
      const perBurnDmg = Math.round(((evoFire ? 16 : 12) + statsPreFire.fireDmgBonus) * statsPreFire.procDamageMult);
      const slotAdd = evoFire ? 2 : 1;
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)), rng);
      const burnedSlots = avail.slice(0, boardOnFire ? avail.length : Math.min(avail.length, cardsPerFire * fireCount));
      for (const bs of burnedSlots) {
        clearedSlots.add(bs);
        addSlotPower(bs, slotAdd);
      }
      const burnCrit = rollCritHit(burnedSlots.length * perBurnDmg, statsPreFire.critPct + bonusCritPctThisMatch, statsPreFire.critMult);
      const burnDmg = burnCrit.dmg;
      run.attrs.totalCardsBurned += burnedSlots.length;

      pushStep({
        kind: 'fire',
        sourceRef: 'weapon:flint-spark',
        sourceName: evoFire ? 'Wildfire Trail' : 'Wildfire',
        icon: 'lorc/fireball',
        accent: '#DC2626',
        causeText: burnCrit.isCrit
          ? `${burnCrit.isSuperCrit ? 'Super Crit' : 'Critical'} ×${Math.round(burnCrit.mult * 10) / 10}! Burned ${burnedSlots.length} cards!`
          : `Burned ${burnedSlots.length} cards & left +${slotAdd} Spot Damage`,
        badge: `${burnCrit.isSuperCrit ? '×3 ' : burnCrit.isCrit ? 'CRIT ' : ''}+${burnDmg} damage · +${slotAdd} SPOT`,
        damageDelta: burnDmg,
        coinsDelta: 0,
        isCrit: burnCrit.isCrit,
        isSuperCrit: burnCrit.isSuperCrit,
        affectedSlots: burnedSlots,
        vfx: 'flame',
        weaponVoiceId: 'flint-spark',
        highlightAttr: 'fire',
        sound: 'fire',
      });
      if (burnCrit.isCrit) triggerOnCritPayoffs(burnedSlots);

      // Inferno Core (T4 Legendary): every Fire triggers a bonus aftershock Blast!
      if (relicCount(run, 'inferno-core') > 0 && burnedSlots.length > 0) {
        const afterBlastDmg = Math.round(burnedSlots.length * (10 + statsPreFire.blastDmgBonus) * statsPreFire.procDamageMult);
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:inferno-core',
          sourceName: 'Inferno Core',
          icon: 'lorc/crown-of-thorns',
          accent: '#DC2626',
          causeText: `Wildfire → Inferno Core aftershock explosion!`,
          badge: `INFERNO +${afterBlastDmg}`,
          damageDelta: afterBlastDmg,
          coinsDelta: 0,
          affectedSlots: burnedSlots,
          vfx: 'explosion',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'blast',
        });
      }

      const pm = relicCount(run, 'pyro-mint');
      if (pm > 0) {
        const c = awardCoins(4 * fireCount * pm);
        const target = avail.find(i => !clearedSlots.has(i)) ?? matchedSlots[0];
        if (target !== undefined) {
          fight.board[target] = { ...fight.board[target], bonusMoney: (fight.board[target].bonusMoney ?? 0) + 4 };
        }
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:pyro-mint',
          sourceName: 'Pyro Mint',
          icon: 'delapouite/fire-gem',
          accent: '#DC2626',
          causeText: `Fire → +${c} Coins & 1 Gold card`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: target !== undefined ? [target] : burnedSlots,
          vfx: 'coin',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      const se = relicCount(run, 'smelters-echo');
      if (se > 0) {
        fight.burnedCardsCarry += burnedSlots.length;
        const stepsGained = Math.floor(fight.burnedCardsCarry / 6) * se;
        fight.burnedCardsCarry = fight.burnedCardsCarry % 6;
        const maxPermEcho = 40 * se;
        if (stepsGained > 0 && run.attrs.bonusEchoPct < maxPermEcho) {
          const added = Math.min(stepsGained * 5, maxPermEcho - run.attrs.bonusEchoPct);
          run.attrs.bonusEchoPct += added;
          pushStep({
            kind: 'echo',
            sourceRef: 'relic:smelters-echo',
            sourceName: "Smelter's Echo",
            icon: 'lorc/flame-spin',
            accent: '#9333EA',
            causeText: `Burned cards → permanent +${added}% Echo!`,
            badge: `+${added}% ECHO`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: burnedSlots,
            vfx: 'sparkle',
            weaponVoiceId: 'echo-stone',
            highlightAttr: 'echo',
            sound: 'echo',
          });
        }
      }

      if (run.fighter === 'Ember Tiger') {
        fight.tempBlastBonusPct = raiseTo(100, fight.tempBlastBonusPct, 8 * fireCount);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Wildfire → +${8 * fireCount}% Blast chance this fight!`,
          badge: `+${8 * fireCount}% BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: burnedSlots.slice(0, 3),
          vfx: 'flame',
          highlightAttr: 'blast',
          sound: 'fighter',
        });
      }
    }

    // Hydraulic Press (Evolved Trash Compactor — Board Wipe every 4th match!)
    if (!isEcho && hasLabWeapon(run, 'trash-compactor') && isLabWeaponEvolved(run, 'trash-compactor') && fight.matches % 4 === 0) {
      const wipeSlots = Array.from({ length: fight.board.length }, (_, i) => i);
      for (const s of wipeSlots) clearedSlots.add(s);
      const wipeDmg = wipeSlots.length * 12;
      pushStep({
        kind: 'blast',
        sourceRef: 'weapon:trash-compactor',
        sourceName: 'Hydraulic Press',
        icon: 'lorc/gear-hammer',
        accent: '#475569',
        causeText: '4th match → Full Board Wipe!',
        badge: `WIPE +${wipeDmg}`,
        damageDelta: wipeDmg,
        coinsDelta: 0,
        affectedSlots: wipeSlots,
        vfx: 'explosion',
        weaponVoiceId: 'trash-compactor',
        highlightAttr: 'board',
        sound: 'blast',
      });
    }

    // Money Cannon: every coin this Set earned hits the foe too.
    const coinsThisSet = fight.coinsEarnedThisFight - coinsBeforeSet;
    if (coinsThisSet > 0 && relicCount(run, 'money-cannon') > 0) {
      const cannonDmg = coinsThisSet * 9;
      pushStep({
        kind: 'coin', sourceRef: 'relic:money-cannon', sourceName: 'Money Cannon', icon: 'delapouite/gold-stack', accent: '#B45309',
        causeText: `${coinsThisSet} coins hit for +${cannonDmg} damage!`, badge: `+${cannonDmg} CANNON`,
        damageDelta: cannonDmg, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'coin', highlightAttr: 'coins', sound: 'coin',
      });
    }

    // Golden Bone: every 2nd Set, the 3 new cards are Holo. Top Banana: the 3rd card you tap stays.
    let holoRefillsLeft = !isEcho && relicCount(run, 'golden-bone') > 0 && fight.matches % 2 === 0 ? 3 : 0;
    const goldenBone = holoRefillsLeft > 0;
    const stayingSlot = !isEcho && relicCount(run, 'top-banana') > 0 ? matchedSlots[2] : null;
    if (stayingSlot !== null) {
      const kept = fight.board[stayingSlot];
      fight.board[stayingSlot] = { ...kept, selected: false, bonusPoints: (kept.bonusPoints ?? 0) + 8 };
      clearedSlots.delete(stayingSlot);
      pushStep({
        kind: 'board', sourceRef: 'relic:top-banana', sourceName: 'Top Banana', icon: 'lorc/monkey', accent: '#CA8A04',
        causeText: 'Your 3rd card stays and gains +8 damage!', badge: 'STAYS · +8',
        damageDelta: 0, coinsDelta: 0, affectedSlots: [stayingSlot], vfx: 'sparkle', highlightAttr: 'board', sound: 'holo',
      });
    }

    // ── 12. Refill Board (Falling Tiles / Bolt Refills / Paint Roller / Clarity / Marks / Links) ─
    const statsAfter = computeLabLiveStats(run, fight);
    const holoSpawnOdds = Math.min(75, statsAfter.holoPct);
    const goldSpawnOdds = statsAfter.goldSpawnPct;
    const liveUseShading = fight.activeAttributes.includes('shading');

    let triggeredClarity = false;
    if (!isEcho && fight.clarityMatchesLeft > 0) {
      fight.clarityMatchesLeft -= 1;
      if (fight.clarityMatchesLeft === 0) {
        fight.simplifiedTrait = null;
        fight.activeAttributes = [...fight.baseAttributes];
      }
    }
    if (!isEcho && hasLabWeapon(run, 'clarity-lens')) {
      const every = isLabWeaponEvolved(run, 'clarity-lens') ? 2 : 3;
      if (fight.matches % every === 0) {
        triggeredClarity = true;
        if (fight.baseAttributes.length >= 3) {
          const traitToDrop: AttributeName = pickOne(fight.baseAttributes, rng);
          fight.simplifiedTrait = traitToDrop;
          fight.clarityMatchesLeft = 2;
          fight.activeAttributes = fight.baseAttributes.filter(a => a !== traitToDrop);
        }
      }
    }

    const lockedShape: Shape = 'oval';
    const lockedColor: Color = 'red';
    const lockedNumber: 1 | 2 | 3 = 1;
    const lockedShading: Shading = 'solid';
    let remainingBoltRefills = boltRefillCount;

    // Trait Magnetism & Refill Modifiers (Trait Sculptor, Morph Refill Bias, Twin Seed, Wild Card, Bounty Warrant!)
    const sculptorCount = relicCount(run, 'trait-sculptor');
    const sculptorChance = sculptorCount >= 2 ? 1.0 : sculptorCount === 1 ? 0.65 : 0;
    const twinRefillCopies = labWeaponCount(run, 'twin-seed');
    const twinRefillChance =
      twinRefillCopies > 0
        ? Math.min(0.8, (isLabWeaponEvolved(run, 'twin-seed') ? 0.45 : 0.3) * twinRefillCopies)
        : 0;
    const wildRefillCopies = labWeaponCount(run, 'wild-card');
    const wildRefillEvo = isLabWeaponEvolved(run, 'wild-card');
    const wildRefillChance =
      wildRefillCopies > 0
        ? Math.min(0.75, (wildRefillEvo ? 0.35 : 0.2) * wildRefillCopies)
        : 0;
    const maxWildsOnBoard = wildRefillCopies > 0 ? (wildRefillEvo ? 2 : 1) + (wildRefillCopies - 1) : 0;
    let liveWildCount = fight.board.filter((c, i) => !clearedSlots.has(i) && Boolean(c.isWild)).length;
    let sculptedAnyRefill = false;
    let spawnedNewWildSlots: number[] = [];

    const makeRefilledLabCard = (allowBoltRefill: boolean): Card => {
      const forceBolt = allowBoltRefill && remainingBoltRefills > 0;
      if (forceBolt) remainingBoltRefills -= 1;

      let biasColor: Color | undefined;
      let biasShape: Shape | undefined = forceBolt ? 'squiggle' : undefined;
      let biasNumber: 1 | 2 | 3 | undefined;
      let biasShading: Shading | undefined;

      // Board-Morph 50% trait refill stickiness
      if (t.allOrange && relicCount(run, 'solar-wash') > 0 && rng() < 0.5) biasColor = 'red';
      else if (t.allBlue && relicCount(run, 'cobalt-tide') > 0 && rng() < 0.5) biasColor = 'green';
      else if (t.allPurple && relicCount(run, 'amethyst-mist') > 0 && rng() < 0.5) biasColor = 'purple';

      if (!biasShape) {
        if (t.allCircles && relicCount(run, 'circle-lathe') > 0 && rng() < 0.5) biasShape = 'oval';
        else if (t.allTriangles && relicCount(run, 'pyramid-chisel') > 0 && rng() < 0.5) biasShape = 'diamond';
        else if (t.allBolts && relicCount(run, 'storm-rod') > 0 && rng() < 0.5) biasShape = 'squiggle';
      }

      // Trait Sculptor magnetism (refills inherit every all-same active trait of this match!)
      const anchorCard = liveCards.find(c => !c.isWild) ?? liveCards[0];
      if (sculptorChance > 0 && anchorCard) {
        if (t.allSameColor && rng() < sculptorChance) { biasColor = anchorCard.color; sculptedAnyRefill = true; }
        if (t.allSameShape && rng() < sculptorChance) { biasShape = anchorCard.shape; sculptedAnyRefill = true; }
        if (t.allSameNumber && rng() < sculptorChance) { biasNumber = anchorCard.number; sculptedAnyRefill = true; }
        if (t.allSameShading && rng() < sculptorChance) { biasShading = anchorCard.shading; sculptedAnyRefill = true; }
      }

      const luckyGold = goldSpawnOdds > 0 && rng() * 100 < goldSpawnOdds ? 4 : undefined;
      let card = makeRandomCard(++seqRef.cardSeq, rng, {
        activeAttributes: fight.activeAttributes,
        color: biasColor,
        shape: biasShape,
        number: biasNumber,
        shading: biasShading,
        useShading: liveUseShading,
        holo: rng() * 100 < holoSpawnOdds,
        bonusMoney: luckyGold,
        simplifiedTrait: fight.simplifiedTrait,
        lockedShape,
        lockedColor,
        lockedNumber,
        lockedShading,
      });

      // Twin Seed: 30% / 45% chance a refilled card copies a surviving card's traits (preserving unique id!)
      if (twinRefillChance > 0 && rng() < twinRefillChance) {
        const survivors = fight.board.filter((c, i) => !clearedSlots.has(i) && !c.isWild && !c.locked);
        if (survivors.length > 0) {
          const twinSrc = pickOne(survivors, rng);
          card = {
            ...card,
            shape: twinSrc.shape,
            color: twinSrc.color,
            number: twinSrc.number,
            shading: twinSrc.shading,
            twinOf: twinSrc.id,
          };
        }
      }

      // Wild Card: 20% / 35% chance a refilled card arrives as a Holo Wild Card (respecting max live Wilds!)
      if (wildRefillChance > 0 && liveWildCount < maxWildsOnBoard && rng() < wildRefillChance) {
        liveWildCount += 1;
        card = { ...card, isWild: true, holo: true };
        spawnedNewWildSlots.push(-1); // placeholder updated to actual slot index by caller
      }

      if (holoRefillsLeft > 0) {
        holoRefillsLeft -= 1;
        card = { ...card, holo: true, bonusPoints: (card.bonusPoints ?? 0) + 8 };
      }

      // Bounty Warrant: auto-Mark newly dealt Wanted-trait cards!
      if (fight.wantedTrait && card[fight.wantedTrait.attr] === fight.wantedTrait.value) {
        card = { ...card, marked: true };
      }

      return card;
    };

    if (hasLabWeapon(run, 'falling-tiles')) {
      const evoFall = isLabWeaponEvolved(run, 'falling-tiles');
      const perRow = (evoFall ? 6 : 4) * labWeaponCount(run, 'falling-tiles');
      const rows = Math.ceil(fight.board.length / LAB_GRID_COLS);
      const droppedSlots: number[] = [];

      for (let col = 0; col < LAB_GRID_COLS; col++) {
        const survivors: { card: Card; fromRow: number }[] = [];
        for (let r = rows - 1; r >= 0; r--) {
          const idx = r * LAB_GRID_COLS + col;
          if (idx < fight.board.length && !clearedSlots.has(idx)) {
            survivors.push({ card: fight.board[idx], fromRow: r });
          }
        }
        let writeRow = rows - 1;
        for (const s of survivors) {
          const destIdx = writeRow * LAB_GRID_COLS + col;
          const fell = writeRow - s.fromRow;
          let updated = s.card;
          if (fell > 0) {
            updated = {
              ...updated,
              bonusPoints: (updated.bonusPoints ?? 0) + fell * perRow,
              ...(evoFall && fell >= 2 ? { bonusMoney: (updated.bonusMoney ?? 0) + 4 } : {}),
            };
            droppedSlots.push(destIdx);
          }
          fight.board[destIdx] = updated;
          writeRow -= 1;
        }
        while (writeRow >= 0) {
          const destIdx = writeRow * LAB_GRID_COLS + col;
          if (destIdx < fight.board.length) {
            const wildLenBefore = spawnedNewWildSlots.length;
            fight.board[destIdx] = makeRefilledLabCard(true);
            if (spawnedNewWildSlots.length > wildLenBefore) {
              spawnedNewWildSlots[spawnedNewWildSlots.length - 1] = destIdx;
            }
          }
          writeRow -= 1;
        }
      }

      if (droppedSlots.length > 0 && !isEcho) {
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:falling-tiles',
          sourceName: evoFall ? 'Avalanche Drop' : 'Falling Tiles',
          icon: 'delapouite/falling-star',
          accent: '#4F46E5',
          causeText: `${droppedSlots.length} cards dropped & gained +${perRow}/row power`,
          badge: `+POWER ×${droppedSlots.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: droppedSlots,
          vfx: 'ring',
          weaponVoiceId: 'falling-tiles',
          highlightAttr: 'board',
          sound: 'anvil',
        });
      }
    } else {
      for (const s of clearedSlots) {
        if (s >= 0 && s < fight.board.length) {
          const wildLenBefore = spawnedNewWildSlots.length;
          fight.board[s] = makeRefilledLabCard(matchedSlots.includes(s));
          if (spawnedNewWildSlots.length > wildLenBefore) {
            spawnedNewWildSlots[spawnedNewWildSlots.length - 1] = s;
          }
        }
      }
    }

    if (goldenBone) {
      pushStep({
        kind: 'board', sourceRef: 'relic:golden-bone', sourceName: 'Golden Bone', icon: 'delapouite/sitting-dog', accent: '#CA8A04',
        causeText: 'Fetch! 3 new Holo cards', badge: '3 HOLO!',
        damageDelta: 0, coinsDelta: 0, affectedSlots: matchedSlots, vfx: 'sparkle', highlightAttr: 'holo', sound: 'holo',
      });
    }

    // Wild Card spawn bonus: adds +4 Power to all cards whenever a Wild Card arrives!
    spawnedNewWildSlots = spawnedNewWildSlots.filter(s => s >= 0);
    if (spawnedNewWildSlots.length > 0) {
      const pwrAdd = 4 * Math.max(1, wildRefillCopies);
      fight.board = fight.board.map(c => ({ ...c, bonusPoints: (c.bonusPoints ?? 0) + pwrAdd }));
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:wild-card',
        sourceName: wildRefillEvo ? 'Chaos Royal' : 'Wild Card',
        icon: 'delapouite/card-joker',
        accent: '#C026D3',
        causeText: `Holo Wild arrived! All board cards gained +${pwrAdd} Power!`,
        badge: `WILD! +${pwrAdd} BOARD`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: spawnedNewWildSlots,
        vfx: 'starburst',
        weaponVoiceId: 'wild-card',
        highlightAttr: 'board',
        sound: 'holo',
      });
    }

    // Trait Sculptor step if any refilled cards inherited matched traits
    if (sculptedAnyRefill && !isEcho) {
      pushStep({
        kind: 'board',
        sourceRef: 'relic:trait-sculptor',
        sourceName: 'Trait Sculptor',
        icon: 'lorc/vortex',
        accent: '#6D28D9',
        causeText: 'Shared traits sculpted newly refilled cards!',
        badge: 'SCULPTED!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [...clearedSlots].slice(0, 4),
        vfx: 'sparkle',
        highlightAttr: 'clones',
        sound: 'holo',
      });
    }

    // ── 12b. Post-Refill Whole-Board & Clone Morphs (NEVER copy card.id!) ─
    if (!isEcho) {
      const allSlots = Array.from({ length: fight.board.length }, (_, i) => i);
      const anchor = liveCards[2] ?? liveCards[0];
      let colorMorphed = false;
      let shapeMorphed = false;
      let numberMorphed = false;
      let shadingMorphed = false;

      // Helper: safely copy traits onto board slot WITHOUT overwriting card.id or badges!
      const morphSlotTraits = (slotIdx: number, patch: Partial<Pick<Card, 'color' | 'shape' | 'number' | 'shading'>>, addPower = 0) => {
        const cur = fight.board[slotIdx];
        if (!cur || cur.isWild) return;
        fight.board[slotIdx] = {
          ...cur,
          ...patch,
          ...(addPower > 0 ? { bonusPoints: (cur.bonusPoints ?? 0) + addPower } : {}),
        };
      };

      // Color Whole-Board Morphers (max 1 per match)
      const colorMorphSpecs: readonly { id: string; name: string; icon: IconName; accent: string; color: Color; label: string; vfx: ChainStep['vfx'] }[] = [
        { id: 'solar-wash', name: 'Solar Wash', icon: 'lorc/sunrise', accent: '#DF5A00', color: 'red', label: 'Orange', vfx: 'flame' },
        { id: 'cobalt-tide', name: 'Cobalt Tide', icon: 'lorc/big-wave', accent: '#007ED9', color: 'green', label: 'Blue', vfx: 'sparkle' },
        { id: 'amethyst-mist', name: 'Amethyst Mist', icon: 'lorc/smoking-orb', accent: '#940E65', color: 'purple', label: 'Purple', vfx: 'sparkle' },
      ];
      for (const spec of colorMorphSpecs) {
        if (colorMorphed || !colorActive) break;
        const cnt = relicCount(run, spec.id);
        if (cnt > 0 && rng() < Math.min(0.8, 0.2 * cnt)) {
          colorMorphed = true;
          for (const s of allSlots) morphSlotTraits(s, { color: spec.color }, 4);
          pushStep({
            kind: 'board',
            sourceRef: `relic:${spec.id}`,
            sourceName: spec.name,
            icon: spec.icon,
            accent: spec.accent,
            causeText: `Whole board morphed ${spec.label} (+4 Power each)!`,
            badge: `ALL ${spec.label.toUpperCase()}!`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: allSlots,
            vfx: spec.vfx,
            highlightAttr: 'board',
            sound: 'holo',
          });
        }
      }

      // Shape Whole-Board Morphers (max 1 per match)
      const shapeMorphSpecs: readonly { id: string; name: string; icon: IconName; accent: string; shape: Shape; label: string; vfx: ChainStep['vfx'] }[] = [
        { id: 'circle-lathe', name: 'Circle Lathe', icon: 'lorc/stone-sphere', accent: '#C2410C', shape: 'oval', label: 'Circles', vfx: 'ring' },
        { id: 'pyramid-chisel', name: 'Pyramid Chisel', icon: 'lorc/crystal-growth', accent: '#D97706', shape: 'diamond', label: 'Triangles', vfx: 'starburst' },
        { id: 'storm-rod', name: 'Storm Rod', icon: 'sbed/electric', accent: '#CA8A04', shape: 'squiggle', label: 'Bolts', vfx: 'zap' },
      ];
      for (const spec of shapeMorphSpecs) {
        if (shapeMorphed || !t.shapeActive) break;
        const cnt = relicCount(run, spec.id);
        if (cnt > 0 && rng() < Math.min(0.8, 0.2 * cnt)) {
          shapeMorphed = true;
          for (const s of allSlots) morphSlotTraits(s, { shape: spec.shape }, 4);
          pushStep({
            kind: 'board',
            sourceRef: `relic:${spec.id}`,
            sourceName: spec.name,
            icon: spec.icon,
            accent: spec.accent,
            causeText: `Whole board morphed into ${spec.label} (+4 Power each)!`,
            badge: `ALL ${spec.label.toUpperCase()}!`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: allSlots,
            vfx: spec.vfx,
            highlightAttr: 'board',
            sound: 'holo',
          });
        }
      }

      // Count Aligner (Number Whole-Board Morpher)
      const countAlign = relicCount(run, 'count-aligner');
      if (!numberMorphed && t.numberActive && countAlign > 0 && rng() < Math.min(0.8, 0.2 * countAlign)) {
        numberMorphed = true;
        const targetNum = t.allSameNumber ? liveCards[0].number : anchor.number;
        for (const s of allSlots) morphSlotTraits(s, { number: targetNum }, 6);
        pushStep({
          kind: 'board',
          sourceRef: 'relic:count-aligner',
          sourceName: 'Count Aligner',
          icon: 'lorc/cubes',
          accent: '#4F46E5',
          causeText: `Aligned entire board to ${targetNum}s (+6 Power each)!`,
          badge: `ALL ${targetNum}s!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: allSlots,
          vfx: 'starburst',
          highlightAttr: 'board',
          sound: 'anvil',
        });
      }

      // Chalk Stencil (Shading Whole-Board Morpher)
      const chalkStencil = relicCount(run, 'chalk-stencil');
      if (!shadingMorphed && t.shadingActive && chalkStencil > 0 && rng() < Math.min(0.8, 0.2 * chalkStencil)) {
        shadingMorphed = true;
        const targetShading = t.allSameShading ? liveCards[0].shading : anchor.shading;
        const shLabel = targetShading === 'solid' ? 'Solid' : targetShading === 'striped' ? 'Striped' : 'Outline';
        for (const s of allSlots) morphSlotTraits(s, { shading: targetShading }, 6);
        pushStep({
          kind: 'board',
          sourceRef: 'relic:chalk-stencil',
          sourceName: 'Chalk Stencil',
          icon: 'delapouite/stamper',
          accent: '#0284C7',
          causeText: `Stamped entire board ${shLabel} (+6 Power each)!`,
          badge: `ALL ${shLabel.toUpperCase()}!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: allSlots,
          vfx: 'sparkle',
          highlightAttr: 'board',
          sound: 'holo',
        });
      }

      // World Brush Weapon (20% Color or Shape + +2 Slot; Evo 35% BOTH Color & Shape + 2 Holo + +3 Slot ×3!)
      const brushCopies = labWeaponCount(run, 'world-brush');
      if (brushCopies > 0) {
        const evoBrush = isLabWeaponEvolved(run, 'world-brush');
        const brushChance = Math.min(0.85, (evoBrush ? 0.35 : 0.2) * brushCopies);
        if (rng() < brushChance) {
          const prefersColor =
            colorActive &&
            (relicCount(run, 'amber-hearth') > 0 ||
              relicCount(run, 'cobalt-prism') > 0 ||
              relicCount(run, 'amethyst-ledger') > 0 ||
              relicCount(run, 'solar-orb-emblem') > 0);
          const prefersShape =
            t.shapeActive &&
            (relicCount(run, 'orbit-mortar') > 0 ||
              relicCount(run, 'apex-pyramid') > 0 ||
              relicCount(run, 'storm-capacitor') > 0);
          const shiftColor = evoBrush ? colorActive : colorActive && (prefersColor || (!prefersShape && rng() < 0.5) || !t.shapeActive);
          const shiftShape = evoBrush ? t.shapeActive : t.shapeActive && !shiftColor;
          for (const s of allSlots) {
            morphSlotTraits(s, {
              ...(shiftColor ? { color: anchor.color } : {}),
              ...(shiftShape ? { shape: anchor.shape } : {}),
            });
          }
          if (evoBrush) {
            for (const s of matchedSlots) addSlotPower(s, 3 * brushCopies);
            for (const hs of shuffle(allSlots, rng).slice(0, 2)) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
            }
          } else {
            addSlotPower(matchedSlots[0], 2 * brushCopies);
          }
          const cName = anchor.color === 'red' ? 'Orange' : anchor.color === 'green' ? 'Blue' : 'Purple';
          const sName = anchor.shape === 'oval' ? 'Circles' : anchor.shape === 'diamond' ? 'Triangles' : 'Bolts';
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:world-brush',
            sourceName: evoBrush ? 'Masterpiece Canvas' : 'World Brush',
            icon: 'delapouite/palette',
            accent: '#C026D3',
            causeText: evoBrush
              ? `Canvas Shift → Whole board ${cName} ${sName}, +2 Holo & +${3 * brushCopies} Slot ×3!`
              : `World Brush → Whole board ${shiftColor ? cName : sName} & +${2 * brushCopies} Spot Damage!`,
            badge: evoBrush ? 'MASTERPIECE!' : 'WORLD MORPH!',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: allSlots,
            vfx: 'starburst',
            weaponVoiceId: 'paint-roller',
            highlightAttr: 'board',
            sound: 'rainbow',
          });
        }
      }

      // Carbon Paper Relic (20% chance to copy 3rd card's traits onto 4 random spots!)
      const carbonCount = relicCount(run, 'carbon-paper');
      if (carbonCount > 0 && rng() < Math.min(0.8, 0.2 * carbonCount)) {
        const cloneTargets = shuffle(allSlots, rng).slice(0, Math.min(allSlots.length, 4));
        for (const s of cloneTargets) {
          morphSlotTraits(s, {
            shape: anchor.shape,
            color: anchor.color,
            number: anchor.number,
            shading: anchor.shading,
          });
        }
        pushStep({
          kind: 'board',
          sourceRef: 'relic:carbon-paper',
          sourceName: 'Carbon Paper',
          icon: 'delapouite/card-exchange',
          accent: '#0E7490',
          causeText: `Stamped ${cloneTargets.length} identical Clones onto the board!`,
          badge: `CLONE ×${cloneTargets.length}!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: cloneTargets,
          vfx: 'sparkle',
          highlightAttr: 'clones',
          sound: 'holo',
        });
      }

      // Clone Mirror Weapon (Always stamps 2/3 identical clones; 15%/25% mega-clone 6 or WHOLE BOARD!)
      const cloneMirrorCopies = labWeaponCount(run, 'clone-mirror');
      if (cloneMirrorCopies > 0) {
        const evoClone = isLabWeaponEvolved(run, 'clone-mirror');
        const megaChance = Math.min(0.8, (evoClone ? 0.25 : 0.15) * cloneMirrorCopies);
        const megaHit = rng() < megaChance;
        const stampCount = megaHit
          ? (evoClone ? allSlots.length : Math.min(allSlots.length, 6))
          : Math.min(allSlots.length, (evoClone ? 3 : 2) * cloneMirrorCopies);
        const cloneTargets = shuffle(allSlots, rng).slice(0, stampCount);
        for (const s of cloneTargets) {
          morphSlotTraits(s, {
            shape: anchor.shape,
            color: anchor.color,
            number: anchor.number,
            shading: anchor.shading,
          });
        }
        if (evoClone && cloneTargets.length > 0) {
          fight.board[cloneTargets[0]] = { ...fight.board[cloneTargets[0]], holo: true };
        }
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:clone-mirror',
          sourceName: evoClone ? 'Infinite Hall' : 'Clone Mirror',
          icon: 'lorc/twin-shell',
          accent: '#0E7490',
          causeText: megaHit
            ? evoClone
              ? 'Infinite Hall → ENTIRE BOARD CLONED!'
              : `Mirror Surge → Cloned ${cloneTargets.length} cards!`
            : `Stamped ${cloneTargets.length} identical Clones${evoClone ? ' (+1 Holo)' : ''}!`,
          badge: megaHit ? (evoClone ? 'ALL CLONES!' : '6× CLONE!') : `CLONE ×${cloneTargets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: cloneTargets,
          vfx: megaHit ? 'starburst' : 'sparkle',
          weaponVoiceId: 'twin-seed',
          highlightAttr: 'clones',
          sound: megaHit ? 'rainbow' : 'holo',
        });
      }
    }

    if (isEcho && hasLabWeapon(run, 'echo-stone') && isLabWeaponEvolved(run, 'echo-stone')) {
      const target = matchedSlots[0];
      if (fight.board[target]) fight.board[target] = { ...fight.board[target], holo: true };
    }

    if (triggeredClarity) {
      const evoClarity = isLabWeaponEvolved(run, 'clarity-lens');
      fight.board = fight.board.map(c => ({
        ...c,
        ...(fight.simplifiedTrait === 'shape' ? { shape: lockedShape } : {}),
        ...(fight.simplifiedTrait === 'color' ? { color: lockedColor } : {}),
        ...(fight.simplifiedTrait === 'number' ? { number: lockedNumber } : {}),
        ...(fight.simplifiedTrait === 'shading' ? { shading: lockedShading } : {}),
        bonusPoints: (c.bonusPoints ?? 0) + 4,
      }));
      if (evoClarity) {
        for (const s of shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, 2)) {
          fight.board[s] = { ...fight.board[s], holo: true };
        }
      }
      const traitName =
        fight.simplifiedTrait === 'shape' ? 'Shape'
          : fight.simplifiedTrait === 'color' ? 'Color'
            : fight.simplifiedTrait === 'shading' ? 'Shading'
              : fight.simplifiedTrait === 'number' ? 'Number'
                : null;
      pushStep({
        kind: 'clarity',
        sourceRef: 'weapon:clarity-lens',
        sourceName: evoClarity ? 'Crystal Focus' : 'Clarity Lens',
        icon: 'lorc/sheikah-eye',
        accent: '#0284C7',
        causeText: traitName
          ? `Simplified ${traitName} across the board (+4 Power!)`
          : 'Board already at 2 traits → +4 Power to all cards!',
        badge: traitName ? `${traitName.toUpperCase()} UNIFIED` : '+4 BOARD POWER',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i),
        vfx: 'sparkle',
        weaponVoiceId: 'clarity-lens',
        highlightAttr: 'board',
        sound: 'clarity',
      });

      const cc = relicCount(run, 'clarity-conduit');
      if (cc > 0) {
        const holoTargets = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, 2 * cc);
        for (const hs of holoTargets) fight.board[hs] = { ...fight.board[hs], holo: true };
        run.attrs.luck += 8 * cc;
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:clarity-conduit',
          sourceName: 'Clarity Conduit',
          icon: 'lorc/crystal-ball',
          accent: '#0284C7',
          causeText: `Clarity → +${2 * cc} Holo & +${8 * cc} Luck!`,
          badge: `+HOLO · +${8 * cc}🍀`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: holoTargets,
          vfx: 'sparkle',
          weaponVoiceId: 'clarity-lens',
          highlightAttr: 'luck',
          sound: 'luck',
        });
      }
    }

    // Paint Roller: paints touching cards every manual match when Color is active!
    if (hasLabWeapon(run, 'paint-roller') && colorActive && !isEcho) {
      const evoPaint = isLabWeaponEvolved(run, 'paint-roller');
      const splashColor = liveCards[0].color;
      const paintCount = evoPaint ? 4 : allSameColor ? 3 : 1;
      const powerAdd = evoPaint ? 12 : allSameColor ? 9 : 5;
      const targets = shuffle(
        [...new Set(matchedSlots.flatMap(s => neighborsOf(s, fight.board.length)))],
        rng
      ).slice(0, paintCount);
      for (const t of targets) {
        fight.board[t] = { ...fight.board[t], color: splashColor, bonusPoints: (fight.board[t].bonusPoints ?? 0) + powerAdd };
      }
      if (evoPaint && targets.length >= 2) {
        weaveLabLinks(1, true);
      }
      if (targets.length > 0) {
        const colorName = splashColor === 'red' ? 'Orange' : splashColor === 'green' ? 'Blue' : 'Purple';
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:paint-roller',
          sourceName: evoPaint ? 'Rainbow Coat' : 'Paint Roller',
          icon: 'delapouite/paint-roller',
          accent: '#C026D3',
          causeText: `Painted ${targets.length} card${targets.length === 1 ? '' : 's'} ${colorName} (+${powerAdd} Power)`,
          badge: `PAINT ×${targets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: 'sparkle',
          weaponVoiceId: 'paint-roller',
          highlightAttr: 'board',
          sound: 'holo',
        });
      }
    }

    // Replenish Magnet Marks, Greedy Chest, and Piñata
    if (hasLabWeapon(run, 'magnet')) {
      const wantMarks = isLabWeaponEvolved(run, 'magnet') ? 3 : 2;
      const liveMarks = fight.board.filter(c => Boolean(c.marked || c.magnet)).length;
      if (liveMarks < wantMarks) {
        stampFreshMarks(fight.board, wantMarks - liveMarks, rng);
      }
    }

    if (hasLabWeapon(run, 'greedy-chest') && !fight.board.some(c => Boolean(c.chest))) {
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isLabCardMarked(fight.board[i])), rng);
      const cSlot = avail[0] ?? 0;
      fight.board[cSlot] = { ...fight.board[cSlot], chest: 10, bonusMoney: (fight.board[cSlot].bonusMoney ?? 0) + 4 };
    }

    if (hasLabWeapon(run, 'pinata') && !fight.board.some(c => Boolean(c.bounty))) {
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isLabCardMarked(fight.board[i])), rng);
      const pSlot = avail[0] ?? Math.floor(rng() * fight.board.length);
      fight.board[pSlot] = {
        ...fight.board[pSlot],
        health: 2,
        bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35,
      };
    }

    const linkCopies = labWeaponCount(run, 'link-stone');
    if (linkCopies > 0 && !isEcho) {
      const evoLinks = isLabWeaponEvolved(run, 'link-stone');
      const weaveCount = (evoLinks ? 2 : 1) * linkCopies;
      const addedSlots = weaveLabLinks(weaveCount, evoLinks);
      if (addedSlots.length > 0) {
        pushStep({
          kind: 'link',
          sourceRef: 'weapon:link-stone',
          sourceName: evoLinks ? 'Neural Web' : 'Link Stone',
          icon: 'lorc/linked-rings',
          accent: '#0D9488',
          causeText: `Wove +${weaveCount} Link${weaveCount === 1 ? '' : 's'} (${fight.connections.length} live!)`,
          badge: `+${weaveCount} LINK`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: addedSlots,
          vfx: 'ring',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    // Re-freeze a fresh card for Cryo Capacitor after a thaw!
    if (!isEcho && relicCount(run, 'cryo-capacitor') > 0 && (fight.cryoMatchesLeft ?? 0) === 0 && fight.board.length >= 6) {
      const avail = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => i !== fight.goldenEggSlot && !fight.board[i].isWild && !fight.board[i].locked
        ),
        rng
      );
      if (avail.length > 0) {
        fight.cryoSlot = avail[0];
        fight.cryoMatchesLeft = 3;
        fight.board[avail[0]] = { ...fight.board[avail[0]], frozen: 3, locked: true };
      }
    }

    if (hasLabWeapon(run, 'neat-freak')) {
      fight.board = sortBoardNeatFreak(fight.board);
      if (fight.goldenEggSlot !== null && fight.goldenEggSlot !== undefined) {
        const foundEgg = fight.board.findIndex(c => Boolean(c.goldenEgg));
        fight.goldenEggSlot = foundEgg >= 0 ? foundEgg : null;
      }
      if (fight.cryoSlot !== null && fight.cryoSlot !== undefined) {
        const foundCryo = fight.board.findIndex(c => (c.frozen ?? 0) > 0);
        fight.cryoSlot = foundCryo >= 0 ? foundCryo : null;
      }
    }
    fight.board = ensureLabBoardHasSet(fight.board, fight.activeAttributes, rng, seqRef);

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
      fight.prevMatchColors = liveCards.map(c => c.color);
      fight.prevMatchShapes = liveCards.map(c => c.shape);
    }

    // ── 13. >100% Echo Match Chains (depth up to 2, or 3 with Chain Reaction!) ─
    const maxEchoDepth = LAB_MAX_ECHO_DEPTH + (relicCount(run, 'chain-reaction') > 0 ? 1 : 0);
    if (depth < maxEchoDepth) {
      const effEchoPct = computeLabLiveStats(run, fight).echoPct + bonusEchoPctThisMatch;
      const echoRolls = rollMultiProcCount(effEchoPct, rng, depth === 0 ? 2 : 1);
      if (echoRolls > 0 && fight.foeHp - totalDamage > 0 && steps.length < LAB_MAX_CHAIN_STEPS - 2) {
        const sets = allSets(fight.board, fight.activeAttributes);
        if (sets.length > 0) {
          fight.echoesThisFight += 1;
          run.stats.totalEchoes += 1;
          executeSingleSet(sets[0], depth + 1);
        }
      }
    }
  };

  executeSingleSet(selectedCards, 0);

  fight.foeHp = Math.max(0, fight.foeHp - totalDamage);
  fight.damageDealt += totalDamage;
  fight.biggestChainDamage = Math.max(fight.biggestChainDamage, totalDamage);
  fight.longestChainSteps = Math.max(fight.longestChainSteps, steps.length);

  // Mid-Fight Adventure-Style Trait Shift when crossing the enemy's HP threshold!
  fight.traitShiftBanner = null;
  if (
    fight.foeHp > 0 &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp <= fight.foeMaxHp * fight.enemy.shiftAtHpPct
  ) {
    const nextBase: AttributeName[] = resolveFloorBaseAttributes(run, fight.enemy.shiftTraits);
    const prevActive = [...fight.activeAttributes];
    fight.traitShifted = true;
    fight.baseAttributes = nextBase;
    fight.activeAttributes = [...nextBase];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = fight.enemy.shiftBanner ?? 'TRAIT SHIFT!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef);
    pushStep({
      kind: 'board',
      sourceRef: 'board',
      sourceName: 'Trait Shift!',
      icon: 'delapouite/prism',
      accent: '#7C3AED',
      causeText: fight.traitShiftBanner,
      badge: nextBase.length >= 4 ? '4-TRAIT SURGE!' : 'TRAIT SHIFT!',
      damageDelta: 0,
      coinsDelta: 0,
      affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i),
      vfx: 'starburst',
      highlightAttr: 'board',
      sound: 'rainbow',
    });
  }

  // Check if the player's matched Set uncovered the Hidden Treasure Chest behind a board card!
  const chestSlot = fight.hiddenChestSlot;
  if (
    chestSlot !== null &&
    chestSlot !== undefined &&
    !run.pendingTreasure &&
    openingSlots.includes(chestSlot)
  ) {
    fight.hiddenChestSlot = null;
    fight.hiddenChestFound = true;
    const pending = buildLabPendingTreasure(run, fight.floor, chestSlot, rng);
    if (pending.choices.length > 0) {
      run.pendingTreasure = pending;
      pushStep({
        kind: 'coin',
        sourceRef: 'board',
        sourceName: 'Hidden Treasure!',
        icon: 'skoll/open-treasure-chest',
        accent: '#D97706',
        causeText: 'Cracked a secret Treasure Chest — pick 1 of 3 free items!',
        badge: 'TREASURE!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [chestSlot],
        vfx: 'starburst',
        highlightAttr: 'luck',
        sound: 'rainbow',
      });
    }
  }

  // Whatever was raised after the last step still belongs to this Set.
  const late = takeGains();
  if (late.length > 0 && steps.length > 0) {
    const last = steps[steps.length - 1];
    steps[steps.length - 1] = { ...last, gains: addGains(last.gains, late) };
  }

  fight.cardSeq = seqRef.cardSeq;
  fight.lastChain = steps;
  fight.lastChainId = chainId;
  fight.lastChainTotalDamage = totalDamage;
  fight.lastChainTotalCoins = totalCoins;

  run.stats.totalDamage += totalDamage;
  run.stats.biggestChainDamage = Math.max(run.stats.biggestChainDamage, totalDamage);
  run.stats.longestChainSteps = Math.max(run.stats.longestChainSteps, steps.length);

  const foeDefeated = fight.foeHp <= 0;
  if (foeDefeated) {
    fight.status = 'won';
  }

  // Record full Adventure-style Match Breakdown entry for this match!
  if (openingCards.length === 3) {
    const record: LabMatchRecord = {
      matchNum: fight.matches,
      elapsedMs: Math.max(0, Math.round(fight.elapsedMs)),
      cards: openingCards,
      matchedSlots: openingSlots,
      slotPowers: openingSlotPowers,
      activeAttributes: openingActiveAttributes,
      steps: [...steps],
      totalDamage,
      totalCoins,
      isRainbow: openingWasRainbow,
      isAllUnique: openingWasAllUnique,
      isAllBolts: openingWasAllBolts,
      isAllSameEverything: openingWasAllSameEverything,
      isAllDiffShapes: openingWasAllDiffShapes,
      isAllDiffNumbers: openingWasAllDiffNumbers,
      isAllDiffShading: openingWasAllDiffShading,
      foeHpBefore,
      foeHpAfter: fight.foeHp,
      foeDefeated,
    };
    fight.matchHistory.push(record);
  }

  return { valid: true, run, fight, steps, totalDamage, totalCoins, foeDefeated, isRainbow: openingWasRainbow };
};

// ─── Shop Synergy Callout & Cross-Floor Carryover ────────────────────────────

const buildCurrentProfile = (run: LabRunState) => {
  const produced = new Set<LabAttrId>();
  const consumed = new Set<LabAttrId>();
  for (const wid of run.weapons) {
    const w = LAB_WEAPON_MAP.get(wid);
    w?.produces.forEach(a => produced.add(a));
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    r?.from.forEach(a => consumed.add(a));
    r?.to.forEach(a => produced.add(a));
  }
  if (run.attrs.startingLinks > 0) produced.add('links');
  if (run.slotPower.some(v => v > 0)) produced.add('slot_power');
  if (run.coins >= 20) produced.add('coins');
  if (run.attrs.boltCharge > 0) produced.add('bolts');
  if (run.attrs.rainbowCount > 0) produced.add('rainbow');
  if (run.attrs.uniqueCount > 0) produced.add('prism');
  if (run.attrs.bonusLaserPct > 0) produced.add('laser');
  if (run.attrs.bonusRicochetPct > 0) produced.add('ricochet');
  if ((run.attrs.bonusCritPct ?? 0) > 0) produced.add('crit');
  if ((run.attrs.cloneCount ?? 0) > 0) produced.add('clones');
  if (run.maxHearts > 8) produced.add('vitality');
  return { produced, consumed };
};

/** Pattern-Growth <-> Board-Morph pairing lookup so Shop cards light up when their match/morph partner is owned! */
const PATTERN_MORPH_PAIRS: readonly (readonly [readonly string[], readonly string[]])[] = [
  [['amber-hearth', 'solar-orb-emblem'], ['solar-wash']],
  [['cobalt-prism', 'azure-storm-crest'], ['cobalt-tide']],
  [['amethyst-ledger', 'violet-apex-seal'], ['amethyst-mist']],
  [['orbit-mortar', 'solar-orb-emblem'], ['circle-lathe']],
  [['apex-pyramid', 'violet-apex-seal'], ['pyramid-chisel']],
  [['rally-horn', 'overvolt-coil', 'storm-capacitor'], ['storm-rod']],
  [['lone-star-seal', 'twin-mint-die', 'trinity-anvil', 'steady-metronome'], ['count-aligner']],
  [['obsidian-seal', 'stripe-loom', 'chalk-etcher', 'ink-spectrum', 'prism-veil'], ['chalk-stencil']],
  [['clone-mirror', 'carbon-paper', 'trait-sculptor'], ['doppel-sigil', 'hall-of-mirrors', 'singularity-crown']],
];

export const computeShopSynergyCallout = (
  run: LabRunState,
  kind: 'weapon' | 'relic',
  itemId: string
): string | undefined => {
  const ownedIds = new Set([...run.weapons, ...run.relics]);
  for (const [groupA, groupB] of PATTERN_MORPH_PAIRS) {
    if (groupA.includes(itemId)) {
      const partner = groupB.find(id => ownedIds.has(id));
      if (partner) {
        const pName = LAB_WEAPON_MAP.get(partner)?.name ?? LAB_RELIC_MAP.get(partner)?.name ?? partner;
        return `PAIRS WITH ${pName.toUpperCase()}!`;
      }
    }
    if (groupB.includes(itemId)) {
      const partner = groupA.find(id => ownedIds.has(id));
      if (partner) {
        const pName = LAB_WEAPON_MAP.get(partner)?.name ?? LAB_RELIC_MAP.get(partner)?.name ?? partner;
        return `PAIRS WITH ${pName.toUpperCase()}!`;
      }
    }
  }
  const { produced, consumed } = buildCurrentProfile(run);
  if (kind === 'relic') {
    const r = LAB_RELIC_MAP.get(itemId);
    if (!r) return undefined;
    const hitFrom = r.from.find(a => produced.has(a));
    const hitTo = r.to.find(a => consumed.has(a));
    if (hitFrom && hitTo && hitFrom !== hitTo) {
      return `COMPLETES LOOP: ${LAB_ATTR_MAP[hitFrom].short} → ${LAB_ATTR_MAP[hitTo].short}!`;
    }
    if (hitFrom) {
      return `FEEDS OFF YOUR ${LAB_ATTR_MAP[hitFrom].label.toUpperCase()}!`;
    }
    if (hitTo) {
      return `POWERS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} ENGINE!`;
    }
    return undefined;
  }
  const w = LAB_WEAPON_MAP.get(itemId);
  if (!w) return undefined;
  const hitTo = w.produces.find(a => consumed.has(a));
  if (hitTo) {
    return `FUELS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} RELICS!`;
  }
  return undefined;
};

/**
 * 4-Tier Rarity Odds `[T1%, T2%, T3%, T4%]` driven by Floor & Luck!
 * Early floors stay grounded in Common/Uncommon so builds start lean; stacking Luck
 * accelerates Tier 3 Rare & Tier 4 Legendary breakthroughs (soft-capped at 120 Luck).
 */
export const computeLabRarityOdds = (floor: number, luck = 0): readonly [number, number, number, number] => {
  const f = Math.max(1, Math.floor(floor));
  const effLuck = Math.min(120, Math.max(0, luck));
  const luckNorm = effLuck / 120; // 0..1

  let t4 = f >= 5 ? Math.min(34, 12 + (f - 5) * 6) : f === 4 ? 5 : 0;
  if (f >= 4) t4 = Math.min(44, Math.round(t4 + luckNorm * 18));
  else if (f === 3 && effLuck >= 35) t4 = Math.min(10, Math.round((effLuck - 30) * 0.12));

  let t3 = f >= 3 ? Math.min(40, 16 + (f - 3) * 6) : f === 2 ? 6 : 0;
  if (f >= 2) t3 = Math.min(44, Math.round(t3 + luckNorm * 18));
  else if (effLuck >= 15) t3 = Math.min(14, Math.round((effLuck - 10) * 0.16));

  let t2 = f === 1 ? 18 : f === 2 ? 32 : f === 3 ? 38 : Math.max(24, 40 - (f - 3) * 3);
  t2 = Math.min(46, Math.round(t2 + luckNorm * (f <= 2 ? 18 : 6)));
  // Preserve full T3 & T4 Luck progression by trimming T2 first whenever upper tiers exceed 92%.
  t2 = Math.min(t2, Math.max(0, 92 - t3 - t4));
  const t1 = Math.max(0, 100 - t2 - t3 - t4);
  return [t1, t2, t3, t4] as const;
};

/** Wave price inflation (`+12%` + `+2¢` per floor past Floor 2). */
export const computeLabOfferPrice = (basePrice: number, floor: number): number => {
  const extraFloors = Math.max(0, Math.floor(floor) - 2);
  return Math.round(basePrice * (1 + extraFloors * 0.12) + extraFloors * 2);
};

const rollLabRarity = (odds: readonly [number, number, number, number], rng: () => number): LabRarity => {
  const r = rng() * 100;
  if (r < odds[3]) return 4;
  if (r < odds[3] + odds[2]) return 3;
  if (r < odds[3] + odds[2] + odds[1]) return 2;
  return 1;
};

const canOfferRelic = (run: LabRunState, relicId: string): boolean => {
  const def = LAB_RELIC_MAP.get(relicId);
  if (!def) return false;
  if (def.signatureOf && !run.unlockedItems?.includes(relicId)) return false;
  if (def.maxStacks !== undefined && relicCount(run, relicId) >= def.maxStacks) return false;
  return true;
};

export const generateLabShop = (
  run: LabRunState,
  rerolls = 0,
  preservedLocks?: readonly LabShopOffer[]
): { run: LabRunState; shop: LabShopState } => {
  const nextRun: LabRunState = { ...run, lockedShopOffers: [] };
  const rng = () => nextLabRand(nextRun);
  const liveStats = computeLabLiveStats(nextRun);
  const rarityOdds = computeLabRarityOdds(nextRun.floor, liveStats.luck);

  // Carry any Locked offers untouched (preserving their frozen price!)
  const lockedCarry: LabShopOffer[] = (preservedLocks ?? run.lockedShopOffers ?? [])
    .filter(o => !o.sold && o.locked)
    .filter(o => (o.kind === 'weapon' ? !nextRun.weapons.includes(o.itemId) : canOfferRelic(nextRun, o.itemId)))
    .slice(0, 4)
    .map(o => ({ ...o, synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId) }));

  const offers: LabShopOffer[] = [...lockedCarry];
  const usedWeaponIds = new Set(offers.filter(o => o.kind === 'weapon').map(o => o.itemId));
  const usedRelicIds = new Set(offers.filter(o => o.kind === 'relic').map(o => o.itemId));

  // Your own hero's signature item is always for sale in this one Shop, through every Roll, until you own it.
  const ownItem = LAB_SIGNATURE_ITEM[nextRun.fighter];
  if (ownItem && nextRun.floor === LAB_SIGNATURE_SHOP_FLOOR && offers.length < 4 && !usedRelicIds.has(ownItem) && canOfferRelic(nextRun, ownItem)) {
    const def = LAB_RELIC_MAP.get(ownItem)!;
    usedRelicIds.add(ownItem);
    offers.push({
      id: `offer-s-${run.floor}-${rerolls}`,
      kind: 'relic', itemId: ownItem, rarity: def.rarity, signature: true, sold: false, locked: false,
      price: Math.max(1, Math.round(computeLabOfferPrice(def.price, nextRun.floor) * Math.pow(0.9, relicCount(nextRun, 'coupon-clip')))),
      synergyCallout: computeShopSynergyCallout(nextRun, 'relic', ownItem),
    });
  }

  // Decide how many weapon offers to roll (early-shop weapon guarantee + Board-Shaper boost!)
  const openSlots = Math.max(0, 4 - offers.length);
  const canTakeWeapons = nextRun.weapons.length < LAB_MAX_WEAPONS;
  const lockedWeaponCount = offers.filter(o => o.kind === 'weapon').length;
  const targetWeapons = !canTakeWeapons
    ? 0
    : nextRun.floor <= 3
      ? Math.max(0, Math.min(openSlots, 2 - lockedWeaponCount))
      : Math.max(0, Math.min(openSlots, (rng() < 0.45 ? 2 : 1) - lockedWeaponCount));

  const pickWeaponForSlot = (preferShaper: boolean): string | null => {
    const targetTier = Math.min(3, rollLabRarity(rarityOdds, rng)) as LabRarity;
    const unowned = shuffle(
      LAB_WEAPONS.filter(w => !nextRun.weapons.includes(w.id) && !usedWeaponIds.has(w.id)),
      rng
    );
    if (unowned.length === 0) return null;
    // Prefer matching tier (or lower), with early Board-Shaper weighting so players see Paint Roller / Falling Tiles / etc.!
    const inTier = unowned.filter(w => w.rarity <= targetTier);
    const pool = inTier.length > 0 ? inTier : unowned;
    const exactTier = pool.filter(w => w.rarity === targetTier);
    const tierPool = exactTier.length > 0 ? exactTier : pool;
    if (preferShaper) {
      const shaper = tierPool.find(w => w.isBoardShaper) ?? pool.find(w => w.isBoardShaper);
      if (shaper && rng() < 0.72) return shaper.id;
    }
    const syn = tierPool.find(w => Boolean(computeShopSynergyCallout(nextRun, 'weapon', w.id)));
    return (syn && rng() < 0.6 ? syn : tierPool[0]).id;
  };

  const pickRelicForSlot = (preferSynergy: boolean): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const eligible = shuffle(
      LAB_RELICS.filter(r => !usedRelicIds.has(r.id) && canOfferRelic(nextRun, r.id)),
      rng
    );
    if (eligible.length === 0) return null;
    const exactTier = eligible.filter(r => r.rarity === targetTier);
    const fallbackTier = eligible.filter(r => r.rarity <= targetTier);
    const tierPool = exactTier.length > 0 ? exactTier : fallbackTier.length > 0 ? fallbackTier : eligible;
    if (preferSynergy) {
      const syn = tierPool.find(r => Boolean(computeShopSynergyCallout(nextRun, 'relic', r.id)));
      if (syn && rng() < 0.62) return syn.id;
    }
    return tierPool[0].id;
  };

  // Bargain Coupon (coupon-clip) discounts all newly rolled Shop prices by 10%/stack and Rerolls by 25%/stack!
  const couponCount = relicCount(nextRun, 'coupon-clip');
  const priceMult = Math.pow(0.9, couponCount);
  const rerollMult = Math.pow(0.75, couponCount);

  // Fill weapon slots first (slot 0 prefers a Board-Shaper early!)
  for (let wIdx = 0; wIdx < targetWeapons && offers.length < 4; wIdx++) {
    const wid = pickWeaponForSlot(wIdx === 0 && nextRun.floor <= 4);
    if (!wid) break;
    usedWeaponIds.add(wid);
    const def = LAB_WEAPON_MAP.get(wid)!;
    const rawPrice = computeLabOfferPrice(def.price, nextRun.floor);
    offers.push({
      id: `offer-w-${run.floor}-${rerolls}-${wIdx}`,
      kind: 'weapon',
      itemId: wid,
      rarity: def.rarity,
      price: Math.max(1, Math.round(rawPrice * priceMult)),
      sold: false,
      locked: false,
      tradeoffLabel: def.tradeoffLabel,
      synergyCallout: computeShopSynergyCallout(nextRun, 'weapon', wid),
    });
  }

  // Fill remaining slots with tiered Relics & Converters
  let rIdx = 0;
  while (offers.length < 4) {
    const rid = pickRelicForSlot(rIdx < 2);
    if (!rid) break;
    usedRelicIds.add(rid);
    const def = LAB_RELIC_MAP.get(rid)!;
    const rawPrice = computeLabOfferPrice(def.price, nextRun.floor);
    offers.push({
      id: `offer-r-${run.floor}-${rerolls}-${rIdx}`,
      kind: 'relic',
      itemId: rid,
      rarity: def.rarity,
      price: Math.max(1, Math.round(rawPrice * priceMult)),
      sold: false,
      locked: false,
      tradeoffLabel: def.tradeoffLabel,
      synergyCallout: computeShopSynergyCallout(nextRun, 'relic', rid),
    });
    rIdx += 1;
  }

  // Black Market: the 2 most expensive items in every new Shop (not after a Roll) are free.
  if (rerolls === 0 && relicCount(nextRun, 'black-market') > 0) {
    const dearest = [...offers].filter(o => o.price > 0).sort((a, b) => b.price - a.price).slice(0, 2);
    for (const o of dearest) offers[offers.indexOf(o)] = { ...o, price: 0, gift: true };
  }

  const baseFreeRerolls = (nextRun.fighter === 'Bandit Raccoon' ? 1 : 0) + relicCount(nextRun, 'lucky-bunny');
  const freeRerollsLeft = rerolls === 0 ? baseFreeRerolls : 0;
  const paidRerolls = Math.max(0, rerolls - baseFreeRerolls);
  const baseReroll = 4 + Math.max(0, nextRun.floor - 2) * 2;
  const computedReroll = Math.max(1, Math.round((baseReroll + paidRerolls * 3) * rerollMult));
  const shop: LabShopState = {
    offers,
    rarityOdds,
    rerollCost: freeRerollsLeft > 0 ? 0 : computedReroll,
    rerolls,
    freeRerollsLeft,
    slotForgeCount: 0,
    linkForgeCount: 0,
    healed: false,
  };
  return { run: { ...nextRun, shop }, shop };
};

/** Helper for Master's Anvil: auto-evolves 1 random unevolved weapon on entering Shop (else +4 Slot Power ×3). */
const applyMasterAnvilShopEntry = (run: LabRunState): LabRunState => {
  if (relicCount(run, 'master-anvil') <= 0) return run;
  const next: LabRunState = {
    ...run,
    evolvedWeapons: [...run.evolvedWeapons],
    slotPower: [...run.slotPower],
  };
  const rng = () => nextLabRand(next);
  const unevolved = next.weapons.filter(w => !next.evolvedWeapons.includes(w));
  if (unevolved.length > 0) {
    const pick = pickOne(unevolved, rng);
    next.evolvedWeapons.push(pick);
  } else {
    const boardSize = targetLabBoardSize(next);
    while (next.slotPower.length < LAB_MAX_BOARD) next.slotPower.push(0);
    const spots = shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, 3);
    for (const s of spots) next.slotPower[s] = (next.slotPower[s] ?? 0) + 4;
  }
  return next;
};

/** Harden newly forged Slot Power (40% per slot, uncapped!) & carry Coins/Relics/Locks into Shop! */
/** What the end of the climb tells about you, kept floor by floor. Also used for the floor you fell on. */
export const addFloorToStats = (
  stats: LabRunState['stats'],
  fight: Pick<LabFightState, 'mistakes' | 'findTimesMs' | 'biggestChainDamage' | 'floor' | 'enemy'>
): LabRunState['stats'] => {
  const finds = [stats.fastestFindMs, ...fight.findTimesMs].filter((ms): ms is number => typeof ms === 'number' && ms > 0);
  return {
    ...stats,
    mistakes: (stats.mistakes ?? 0) + fight.mistakes,
    ...(finds.length ? { fastestFindMs: Math.min(...finds) } : {}),
    bestSet: fight.biggestChainDamage > (stats.bestSet?.damage ?? 0)
      ? { damage: Math.round(fight.biggestChainDamage), floor: fight.floor, foe: fight.enemy.name } : stats.bestSet,
  };
};

export const advanceAfterLabFloorWin = (run: LabRunState, fight: LabFightState): LabRunState => {
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);

  let hardenedSlotPower = 0;
  for (let i = 0; i < fight.board.length; i++) {
    const gainedInFight = Math.max(0, (fight.slotPower[i] ?? 0) - (fight.openingSlotPower[i] ?? 0));
    const keep = Math.ceil(gainedInFight * 0.4);
    if (keep > 0) {
      nextSlotPower[i] = (nextSlotPower[i] ?? 0) + keep;
      hardenedSlotPower += keep;
    }
  }

  const statsNow = computeLabLiveStats(run, fight);
  const crimsonClearBonus = relicCount(run, 'crimson-pact') * 25;
  const coinReward = Math.round((fight.enemy.coinReward + crimsonClearBonus) * statsNow.coinMult);
  const earnedFreeEvo = fight.enemy.isElite;
  const entry = run.floorEntrySnapshot;
  const runAtEntry: LabRunState | null = entry && entry.floor === fight.floor
    ? { ...run, hearts: entry.hearts, maxHearts: entry.maxHearts, coins: entry.coins, attrs: entry.attrs, slotPower: entry.slotPower, relics: entry.relics ?? run.relics, weapons: entry.weapons ?? run.weapons, evolvedWeapons: entry.evolvedWeapons ?? run.evolvedWeapons }
    : null;
  const runAtExit: LabRunState = { ...run, slotPower: nextSlotPower };

  const summary: LabFloorSummary = {
    floor: fight.floor,
    enemyName: fight.enemy.name,
    coinReward,
    coinsBeforeReward: run.coins,
    coinsAfterReward: run.coins + coinReward,
    hardenedSlotPower,
    gainedStartingLinks: 0,
    earnedFreeEvo,
    matches: fight.matches,
    biggestChainDamage: fight.biggestChainDamage,
    longestChainSteps: fight.longestChainSteps,
    ...(runAtEntry ? { grew: growthBetween(computeLabLiveStats(runAtEntry, null), runAtEntry, computeLabLiveStats(runAtExit, null), runAtExit, attr => buildReferencesAttr(run, attr)) } : null),
  };

  const baseNext: LabRunState = {
    ...run,
    coins: run.coins + coinReward,
    hints: Math.min(5, run.hints + 1),
    slotPower: nextSlotPower,
    freeEvoTokens: run.freeEvoTokens + (earnedFreeEvo ? 1 : 0),
    attrs: {
      ...run.attrs,
      totalCoinsEarned: run.attrs.totalCoinsEarned + coinReward,
    },
    lastVictory: summary,
    lastFloorNumber: fight.floor,
    lastFloorEnemyName: fight.enemy.name,
    lastFloorHistory: [...fight.matchHistory],
    lastFloorSourceDamage: { ...fight.sourceDamage },
    lastFloorSourceCoins: { ...fight.sourceCoins },
    lastFloorSourceTriggers: { ...fight.sourceTriggers },
    floorDamageHistory: [
      ...(run.floorDamageHistory ?? []),
      {
        floor: fight.floor,
        foeName: fight.enemy.name,
        totalDamage: fight.damageDealt,
        bySource: { ...fight.sourceDamage },
      },
    ],
    stats: { ...addFloorToStats(run.stats, fight), floorsCleared: run.stats.floorsCleared + 1 },
  };

  if (fight.floor === LAB_FINAL_FLOOR) {
    return { ...baseNext, phase: 'victory', shop: null };
  }

  const withAnvil = applyMasterAnvilShopEntry({ ...baseNext, floor: fight.floor + 1, phase: 'shop' });
  return generateLabShop(withAnvil, 0, withAnvil.lockedShopOffers).run;
};

export const continueLabEndless = (run: LabRunState): LabRunState => {
  const next = applyMasterAnvilShopEntry({ ...run, floor: run.floor + 1, phase: 'shop' as const });
  return generateLabShop(next, 0, next.lockedShopOffers).run;
};

const applyLabItemHeartDelta = (
  kind: 'weapon' | 'relic',
  itemId: string,
  hearts: number,
  maxHearts: number
): { hearts: number; maxHearts: number } => {
  let nextMaxHearts = maxHearts;
  let nextHearts = hearts;
  if (kind === 'weapon') {
    if (itemId === 'glass-lance') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 1);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    }
  } else {
    if (itemId === 'glass-furnace' || itemId === 'jackpot-crown' || itemId === 'executioners-crown') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 2);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'loaded-dice' || itemId === 'devils-bargain') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 1);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'titans-heart') {
      nextMaxHearts += 2;
      nextHearts += 2;
    } else if (itemId === 'immortal-bloom') {
      nextMaxHearts += 1;
      nextHearts += 1;
    }
  }
  return { hearts: nextHearts, maxHearts: nextMaxHearts };
};

/** Generate 3 distinct, legal, Luck-boosted free items for a mid-fight Hidden Treasure Chest! */
const buildLabPendingTreasure = (
  run: LabRunState,
  floor: number,
  slotIndex: number,
  rng: () => number
): LabPendingTreasureChest => {
  const live = computeLabLiveStats(run, null);
  // Treasure Chests feel genuinely special: boost effective floor +1 & Luck +20 for crisp Uncommon/Rare/Legendary pops!
  const chestOdds = computeLabRarityOdds(floor + 1, live.luck + 20);
  const choices: LabTreasureChestChoice[] = [];
  const usedWeapons = new Set<string>(run.weapons);
  const usedRelics = new Set<string>();

  // Offer 1 unowned Weapon if belt has room (~55% chance) + 2–3 legal Converter Relics
  const wantWeapon = run.weapons.length < LAB_MAX_WEAPONS && rng() < 0.6;
  if (wantWeapon) {
    const targetTier = Math.min(3, rollLabRarity(chestOdds, rng)) as LabRarity;
    const unowned = shuffle(LAB_WEAPONS.filter(w => !usedWeapons.has(w.id)), rng);
    if (unowned.length > 0) {
      const exact = unowned.filter(w => w.rarity === targetTier);
      const inTier = unowned.filter(w => w.rarity <= targetTier);
      const pool = exact.length > 0 ? exact : inTier.length > 0 ? inTier : unowned;
      const syn = pool.find(w => Boolean(computeShopSynergyCallout(run, 'weapon', w.id)));
      const pick = syn && rng() < 0.7 ? syn : pool[0];
      usedWeapons.add(pick.id);
      choices.push({
        id: `chest-${floor}-${slotIndex}-w`,
        kind: 'weapon',
        itemId: pick.id,
        rarity: pick.rarity,
        tradeoffLabel: pick.tradeoffLabel,
        synergyCallout: computeShopSynergyCallout(run, 'weapon', pick.id),
      });
    }
  }

  let rIdx = 0;
  while (choices.length < 3) {
    const targetTier = rollLabRarity(chestOdds, rng);
    const eligible = shuffle(
      LAB_RELICS.filter(r => !usedRelics.has(r.id) && canOfferRelic(run, r.id)),
      rng
    );
    if (eligible.length === 0) break;
    const exact = eligible.filter(r => r.rarity === targetTier);
    const fallback = eligible.filter(r => r.rarity <= targetTier);
    const pool = exact.length > 0 ? exact : fallback.length > 0 ? fallback : eligible;
    const syn = pool.find(r => Boolean(computeShopSynergyCallout(run, 'relic', r.id)));
    const pick = syn && (rIdx === 0 || rng() < 0.65) ? syn : pool[0];
    usedRelics.add(pick.id);
    choices.push({
      id: `chest-${floor}-${slotIndex}-r${rIdx}`,
      kind: 'relic',
      itemId: pick.id,
      rarity: pick.rarity,
      tradeoffLabel: pick.tradeoffLabel,
      synergyCallout: computeShopSynergyCallout(run, 'relic', pick.id),
    });
    rIdx += 1;
  }

  const peakRarity = choices.reduce<LabRarity>(
    (best, c) => (c.rarity > best ? c.rarity : best),
    1
  );

  return {
    id: `treasure-${run.seed}-f${floor}-s${slotIndex}-${run.stats.totalMatches}`,
    floor,
    slotIndex,
    peakRarity,
    choices,
    skipCoins: 12 + floor * 3,
  };
};

/** Deterministic Treasure Chest preview generator for Dev Studio & motion-loop verification. */
export const createLabTreasurePreview = (
  run: LabRunState,
  floor = run.floor,
  slotIndex = 4
): LabPendingTreasureChest => {
  const scratch: LabRunState = { ...run };
  const rng = () => nextLabRand(scratch);
  return buildLabPendingTreasure(scratch, floor, slotIndex, rng);
};

/**
 * Claim 1 of the 3 free items from a Hidden Treasure Chest immediately mid-fight!
 * Updates `run` immediately AND activates live board/shield/trait effects on `fight` right away!
 */
export const claimLabTreasureChoice = (
  prevRun: LabRunState,
  prevFight: LabFightState | null,
  choiceIndex: number
): { run: LabRunState; fight: LabFightState | null; claimed: LabTreasureChestChoice | null } => {
  const chest = prevRun.pendingTreasure;
  if (!chest) return { run: prevRun, fight: prevFight, claimed: null };
  const choice = chest.choices[choiceIndex];
  if (!choice) return { run: prevRun, fight: prevFight, claimed: null };
  if (choice.kind === 'weapon' && (prevRun.weapons.length >= LAB_MAX_WEAPONS || prevRun.weapons.includes(choice.itemId))) {
    return { run: prevRun, fight: prevFight, claimed: null };
  }
  if (choice.kind === 'relic' && !canOfferRelic(prevRun, choice.itemId)) {
    return { run: prevRun, fight: prevFight, claimed: null };
  }

  const nextWeapons = choice.kind === 'weapon' ? [...prevRun.weapons, choice.itemId] : prevRun.weapons;
  const nextRelics = choice.kind === 'relic' ? [...prevRun.relics, choice.itemId] : prevRun.relics;
  const { hearts: nextHearts, maxHearts: nextMaxHearts } = applyLabItemHeartDelta(
    choice.kind,
    choice.itemId,
    prevRun.hearts,
    prevRun.maxHearts
  );

  // Treasure Map pays +18 Coins & +5 permanent Luck whenever you open any Hidden Treasure Chest!
  const mapCount = relicCount(prevRun, 'treasure-map');
  const mapCoins = mapCount * 18;
  const mapLuck = mapCount * 5;
  const nextAttrs = {
    ...prevRun.attrs,
    luck: prevRun.attrs.luck + mapLuck,
    totalCoinsEarned: prevRun.attrs.totalCoinsEarned + mapCoins,
    ...(choice.kind === 'relic' && choice.itemId === 'duplicator-mirror'
      ? { nextRelicDuplicate: (prevRun.attrs.nextRelicDuplicate ?? 0) + 1 }
      : {}),
  };

  const nextRun: LabRunState = {
    ...prevRun,
    coins: prevRun.coins + mapCoins,
    hearts: nextHearts,
    maxHearts: nextMaxHearts,
    weapons: nextWeapons,
    relics: nextRelics,
    attrs: nextAttrs,
    pendingTreasure: null,
    stats: {
      ...prevRun.stats,
      chestsOpened: (prevRun.stats.chestsOpened ?? 0) + 1,
    },
  };

  if (!prevFight || prevFight.status !== 'playing') {
    return { run: nextRun, fight: prevFight, claimed: choice };
  }

  // Apply immediate live mid-fight feel so the new item starts popping off on the VERY NEXT match!
  const rng = () => nextLabRand(nextRun);
  const seqRef = { cardSeq: prevFight.cardSeq };
  let nextBoard = [...prevFight.board];
  let nextConnections = [...prevFight.connections];
  let nextShields = prevFight.shields;
  let nextActiveAttrs = [...prevFight.activeAttributes];
  let nextBaseAttrs = [...prevFight.baseAttributes];

  if (choice.kind === 'weapon') {
    if (choice.itemId === 'aegis-ward') {
      nextShields = Math.min(5, nextShields + 2);
    } else if (choice.itemId === 'magnet') {
      stampFreshMarks(nextBoard, 2, rng);
    } else if (choice.itemId === 'pinata') {
      const avail = shuffle(Array.from({ length: nextBoard.length }, (_, i) => i).filter(i => !isLabCardMarked(nextBoard[i])), rng);
      const pSlot = avail[0] ?? 0;
      nextBoard[pSlot] = { ...nextBoard[pSlot], health: 2, bounty: 35 };
    } else if (choice.itemId === 'greedy-chest') {
      const avail = shuffle(Array.from({ length: nextBoard.length }, (_, i) => i).filter(i => !isLabCardMarked(nextBoard[i])), rng);
      const cSlot = avail[0] ?? 0;
      nextBoard[cSlot] = { ...nextBoard[cSlot], chest: 9, bonusMoney: (nextBoard[cSlot].bonusMoney ?? 0) + 3 };
    } else if (choice.itemId === 'link-stone') {
      nextConnections = addRandomLinks(nextConnections, nextBoard.length, 1, rng, false).connections;
    } else if (choice.itemId === 'neat-freak') {
      nextBoard = sortBoardNeatFreak(nextBoard);
    } else if (choice.itemId === 'prism-veil' && !nextActiveAttrs.includes('shading')) {
      const prevA = [...nextActiveAttrs];
      nextBaseAttrs = [...BASE_ATTRS_4];
      nextActiveAttrs = [...BASE_ATTRS_4];
      nextBoard = adaptBoardForTraits(nextBoard, prevA, nextBaseAttrs, rng, seqRef);
    }
  } else {
    if (choice.itemId === 'tardigrade-shell') {
      nextShields = Math.min(5, nextShields + 1);
    } else if (choice.itemId === 'sprawl-loom') {
      nextConnections = addRandomLinks(nextConnections, nextBoard.length, 1, rng, false).connections;
    } else if (SHADING_ENABLING_RELIC_IDS.has(choice.itemId) && !nextActiveAttrs.includes('shading')) {
      const prevA = [...nextActiveAttrs];
      nextBaseAttrs = nextBaseAttrs.includes('shading') ? nextBaseAttrs : [...nextBaseAttrs, 'shading'];
      nextActiveAttrs = nextActiveAttrs.includes('shading') ? nextActiveAttrs : [...nextActiveAttrs, 'shading'];
      nextBoard = adaptBoardForTraits(nextBoard, prevA, nextActiveAttrs, rng, seqRef);
    }
  }

  nextBoard = ensureLabBoardHasSet(nextBoard, nextActiveAttrs, rng, seqRef);

  const nextFight: LabFightState = {
    ...prevFight,
    board: nextBoard,
    connections: nextConnections,
    shields: nextShields,
    activeAttributes: nextActiveAttrs,
    baseAttributes: nextBaseAttrs,
    cardSeq: seqRef.cardSeq,
  };

  return { run: nextRun, fight: nextFight, claimed: choice };
};

/** Recycle a Hidden Treasure Chest for instant bonus Coins if none of the 3 items fit your build. */
export const skipLabTreasureChest = (prevRun: LabRunState): LabRunState => {
  const chest = prevRun.pendingTreasure;
  if (!chest) return prevRun;
  const mapCount = relicCount(prevRun, 'treasure-map');
  const bonus = Math.max(0, chest.skipCoins) + mapCount * 18;
  return {
    ...prevRun,
    coins: prevRun.coins + bonus,
    pendingTreasure: null,
    attrs: {
      ...prevRun.attrs,
      luck: prevRun.attrs.luck + mapCount * 5,
      totalCoinsEarned: prevRun.attrs.totalCoinsEarned + bonus,
    },
    stats: {
      ...prevRun.stats,
      chestsOpened: (prevRun.stats.chestsOpened ?? 0) + 1,
    },
  };
};

// ─── Shop Actions ────────────────────────────────────────────────────────────

export const toggleLabShopLock = (run: LabRunState, offerIndex: number): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold) return run;
  const hookCount = relicCount(run, 'cursed-hook');
  const nextOffers = run.shop.offers.map((o, idx) => {
    if (idx !== offerIndex) return o;
    const willLock = !o.locked;
    if (willLock && hookCount > 0) {
      const baseP = o.preLockPrice ?? o.price;
      const discounted = Math.max(1, Math.round(baseP * Math.pow(0.65, hookCount)));
      return { ...o, locked: true, preLockPrice: baseP, price: discounted };
    }
    if (!willLock && o.preLockPrice !== undefined) {
      return { ...o, locked: false, price: o.preLockPrice, preLockPrice: undefined };
    }
    return { ...o, locked: willLock };
  });
  return {
    ...run,
    shop: { ...run.shop, offers: nextOffers },
  };
};

export const buyLabShopOffer = (run: LabRunState, offerIndex: number): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold || run.coins < offer.price) return run;
  if (offer.kind === 'weapon' && (run.weapons.length >= LAB_MAX_WEAPONS || run.weapons.includes(offer.itemId))) {
    return run;
  }
  if (offer.kind === 'relic' && !canOfferRelic(run, offer.itemId)) {
    return run;
  }

  const nextWeapons = offer.kind === 'weapon' ? [...run.weapons, offer.itemId] : run.weapons;
  const nextRelics = offer.kind === 'relic' ? [...run.relics, offer.itemId] : [...run.relics];
  let { hearts: nextHearts, maxHearts: nextMaxHearts } = applyLabItemHeartDelta(
    offer.kind,
    offer.itemId,
    run.hearts,
    run.maxHearts
  );
  const nextAttrs = { ...run.attrs };

  // Abyssal Hook (cursed-hook): buying a Locked item grants +8% permanent Proc DMG & +8 Luck per stack!
  const hookCountBefore = relicCount(run, 'cursed-hook');
  if (offer.locked && hookCountBefore > 0) {
    nextAttrs.bonusChainPct = (nextAttrs.bonusChainPct ?? 0) + 8 * hookCountBefore;
    nextAttrs.luck += 8 * hookCountBefore;
  }

  // Shop Mirror (duplicator-mirror): buying Shop Mirror queues 1 free duplication for the NEXT Shop Relic bought!
  if (offer.kind === 'relic') {
    if (offer.itemId === 'duplicator-mirror') {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 0) + 1;
    } else if ((nextAttrs.nextRelicDuplicate ?? 0) > 0) {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 1) - 1;
      const rDef = LAB_RELIC_MAP.get(offer.itemId);
      const countNow = nextRelics.filter(id => id === offer.itemId).length;
      if (rDef && (rDef.maxStacks === undefined || countNow < rDef.maxStacks)) {
        nextRelics.push(offer.itemId);
        const dupHeart = applyLabItemHeartDelta('relic', offer.itemId, nextHearts, nextMaxHearts);
        nextHearts = dupHeart.hearts;
        nextMaxHearts = dupHeart.maxHearts;
      }
    }
  }

  let nextOffers = run.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined } : o
  );
  let nextRerollCost = run.shop.rerollCost;

  // Buying Bargain Coupon immediately discounts remaining unsold unlocked offers & reroll cost!
  if (offer.kind === 'relic' && offer.itemId === 'coupon-clip') {
    nextOffers = nextOffers.map(o =>
      o.sold || o.locked ? o : { ...o, price: Math.max(1, Math.round(o.price * 0.9)) }
    );
    if (nextRerollCost > 0) {
      nextRerollCost = Math.max(1, Math.round(nextRerollCost * 0.75));
    }
  }

  // Buying Abyssal Hook immediately discounts any already-locked unsold offers!
  if (offer.kind === 'relic' && offer.itemId === 'cursed-hook') {
    nextOffers = nextOffers.map(o => {
      if (o.sold || !o.locked) return o;
      const baseP = o.preLockPrice ?? o.price;
      return { ...o, preLockPrice: baseP, price: Math.max(1, Math.round(o.price * 0.65)) };
    });
  }

  // Buying out all 4 slots in a shop grants 1 Free Reroll!
  const clearedAll = nextOffers.length > 0 && nextOffers.every(o => o.sold);
  const nextFreeRerolls = run.shop.freeRerollsLeft + (clearedAll ? 1 : 0);

  const updated: LabRunState = {
    ...run,
    coins: run.coins - offer.price,
    maxHearts: nextMaxHearts,
    hearts: nextHearts,
    weapons: nextWeapons,
    relics: nextRelics,
    attrs: nextAttrs,
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1 },
    shop: {
      ...run.shop,
      offers: nextOffers,
      freeRerollsLeft: nextFreeRerolls,
      rerollCost: nextFreeRerolls > 0 ? 0 : nextRerollCost,
    },
  };
  const nextLive = computeLabLiveStats(updated);
  return {
    ...updated,
    shop: {
      ...updated.shop!,
      rarityOdds: computeLabRarityOdds(updated.floor, nextLive.luck),
      offers: updated.shop!.offers.map(o =>
        o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(updated, o.kind, o.itemId) }
      ),
    },
  };
};

export const rerollLabShop = (run: LabRunState): LabRunState => {
  if (!run.shop) return run;
  const cost = run.shop.freeRerollsLeft > 0 ? 0 : run.shop.rerollCost;
  if (run.coins < cost) return run;
  const lockedOffers = run.shop.offers.filter(o => !o.sold && o.locked);
  const nextRerolls = run.shop.rerolls + 1;
  const paid: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    coins: run.coins - cost,
    stats: { ...run.stats, shopRerolls: run.stats.shopRerolls + 1 },
  };
  // Bone Dice: on every Shop Reroll, 60% +5% Match DMG & +3% Crit all run, or 15% -1 Max Heart (min 3)!
  const boneCount = relicCount(paid, 'bone-dice');
  for (let b = 0; b < boneCount; b++) {
    const roll = nextLabRand(paid);
    if (roll < 0.6) {
      paid.attrs.bonusMatchDmgPct = (paid.attrs.bonusMatchDmgPct ?? 0) + 5;
      paid.attrs.bonusCritPct = (paid.attrs.bonusCritPct ?? 0) + 3;
    } else if (roll < 0.75) {
      paid.maxHearts = Math.max(3, paid.maxHearts - 1);
      paid.hearts = Math.min(paid.hearts, paid.maxHearts);
    }
  }
  const { run: refreshed, shop } = generateLabShop(paid, nextRerolls, lockedOffers);
  const nextFree = Math.max(0, run.shop.freeRerollsLeft - 1);
  return {
    ...refreshed,
    shop: {
      ...shop,
      freeRerollsLeft: nextFree,
      rerollCost: nextFree > 0 ? 0 : shop.rerollCost,
      slotForgeCount: run.shop.slotForgeCount,
      linkForgeCount: run.shop.linkForgeCount,
      healed: run.shop.healed,
    },
  };
};

export const forgeLabBoardSlot = (run: LabRunState, slotIndex: number): LabRunState => {
  if (!run.shop || run.coins < LAB_SLOT_FORGE_COST) return run;
  const size = targetLabBoardSize(run);
  if (slotIndex < 0 || slotIndex >= size) return run;
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);
  nextSlotPower[slotIndex] = (nextSlotPower[slotIndex] ?? 0) + 3;
  return {
    ...run,
    coins: run.coins - LAB_SLOT_FORGE_COST,
    slotPower: nextSlotPower,
    shop: { ...run.shop, slotForgeCount: run.shop.slotForgeCount + 1 },
  };
};

export const forgeLabStartingLink = (run: LabRunState): LabRunState => {
  if (!run.shop || run.coins < LAB_LINK_FORGE_COST || run.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return run;
  return {
    ...run,
    coins: run.coins - LAB_LINK_FORGE_COST,
    attrs: { ...run.attrs, startingLinks: run.attrs.startingLinks + 1 },
    shop: { ...run.shop, linkForgeCount: run.shop.linkForgeCount + 1 },
  };
};

export const evolveLabWeapon = (run: LabRunState, weaponId: string): LabRunState => {
  if (!run.weapons.includes(weaponId) || run.evolvedWeapons.includes(weaponId)) return run;
  if (run.freeEvoTokens > 0) {
    return {
      ...run,
      freeEvoTokens: run.freeEvoTokens - 1,
      evolvedWeapons: [...run.evolvedWeapons, weaponId],
    };
  }
  if (run.coins < LAB_EVOLVE_SHOP_COST) return run;
  return {
    ...run,
    coins: run.coins - LAB_EVOLVE_SHOP_COST,
    evolvedWeapons: [...run.evolvedWeapons, weaponId],
  };
};

export const healLabRun = (run: LabRunState): LabRunState => {
  if (!run.shop || run.shop.healed || run.coins < LAB_HEAL_COST || run.hearts >= run.maxHearts) return run;
  const healAmt = 2 + relicCount(run, 'medic-pouch');
  return {
    ...run,
    coins: run.coins - LAB_HEAL_COST,
    hearts: Math.min(run.maxHearts, run.hearts + healAmt),
    shop: { ...run.shop, healed: true },
  };
};

// ─── Build Summary & KillCam Ignition Helpers (Lab v5) ───────────────────────

export interface LabBuildLoop {
  id: string;
  nodes: LabAttrId[];
  items: string[];
  isCycle: boolean;
}

export interface LabBuildModifier {
  id: string;
  label: string;
  value: string;
  tone: 'good' | 'tradeoff';
}

export interface LabBuildSummary {
  stats: LabLiveStats;
  weapons: { id: string; def: LabWeaponDef; evolved: boolean }[];
  groupedRelics: { id: string; def: LabRelicDef; count: number }[];
  rarityCounts: Record<LabRarity, number>;
  activeLoops: LabBuildLoop[];
  modifiers: LabBuildModifier[];
  totalItems: number;
}

const fmtMult = (m: number): string => `×${Math.round(m * 100) / 100}`;

/** What the Understudy copies right now, for the Shop and My Build. */
export const understudyStatus = (run: LabRunState): { text: string; warn: boolean } | null => {
  const at = run.weapons.indexOf('understudy');
  if (at < 0) return null;
  const nameOf = (id?: string) => (id ? LAB_WEAPON_MAP.get(id)?.name ?? id : null);
  const left = nameOf(run.weapons[at - 1]);
  const right = run.evolvedWeapons.includes('understudy') ? nameOf(run.weapons[at + 1]) : null;
  if (left && right) return { text: `⇄ COPIES ${left} + ${right}`, warn: false };
  if (left) return { text: `← COPIES ${left}`, warn: false };
  if (right) return { text: `→ COPIES ${right}`, warn: false };
  return { text: '⚠ MOVE RIGHT TO COPY A WEAPON', warn: true };
};

/**
 * Computes a complete Build Overview: weapons, rarity-sorted stacked relics,
 * rarity tally, visual Synergy Loops (`Links -> Coins -> Blast`), and active +/- modifiers!
 */
export const summarizeLabBuild = (
  run: LabRunState,
  fight?: LabFightState | null
): LabBuildSummary => {
  const stats = computeLabLiveStats(run, fight ?? null);
  const rarityCounts: Record<LabRarity, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  const weapons: { id: string; def: LabWeaponDef; evolved: boolean }[] = [];
  for (const wid of run.weapons) {
    const def = LAB_WEAPON_MAP.get(wid);
    if (!def) continue;
    weapons.push({ id: wid, def, evolved: run.evolvedWeapons.includes(wid) });
    rarityCounts[def.rarity] += 1;
  }

  const relicMap = new Map<string, number>();
  for (const rid of run.relics) {
    relicMap.set(rid, (relicMap.get(rid) ?? 0) + 1);
    const def = LAB_RELIC_MAP.get(rid);
    if (def) rarityCounts[def.rarity] += 1;
  }
  const groupedRelics = [...relicMap.entries()]
    .map(([id, count]) => ({ id, count, def: LAB_RELIC_MAP.get(id)! }))
    .filter(x => Boolean(x.def))
    .sort((a, b) => (b.def.rarity - a.def.rarity) || (b.count - a.count) || a.def.name.localeCompare(b.def.name));

  // Build active causal synergy loops & bridges (`A -> B -> C` or closed `A -> B -> A`!)
  interface Edge { from: LabAttrId; to: LabAttrId; item: string }
  const edges: Edge[] = [];
  const edgeSeen = new Set<string>();
  for (const { def } of groupedRelics) {
    for (const f of def.from) {
      for (const t of def.to) {
        if (f === t) continue;
        const k = `${f}->${t}:${def.id}`;
        if (!edgeSeen.has(k)) {
          edgeSeen.add(k);
          edges.push({ from: f, to: t, item: def.name });
        }
      }
    }
  }

  const activeLoops: LabBuildLoop[] = [];
  const usedSingleEdges = new Set<string>();
  const chainKeys = new Set<string>();

  // 1. Discover 2-hop chains & closed loops first!
  for (const e1 of edges) {
    for (const e2 of edges) {
      if (e1.to !== e2.from || e1.item === e2.item) continue;
      const isCycle = e2.to === e1.from;
      const key = isCycle
        ? `cycle:${[e1.from, e1.to].sort().join('-')}`
        : `chain:${e1.from}->${e1.to}->${e2.to}`;
      if (chainKeys.has(key)) continue;
      chainKeys.add(key);
      usedSingleEdges.add(`${e1.from}->${e1.to}`);
      usedSingleEdges.add(`${e2.from}->${e2.to}`);
      activeLoops.push({
        id: key,
        nodes: [e1.from, e1.to, e2.to],
        items: [e1.item, e2.item],
        isCycle,
      });
    }
  }

  // Sort closed loops first, then 2-hop chains
  activeLoops.sort((a, b) => Number(b.isCycle) - Number(a.isCycle));

  // 2. Append remaining 1-hop active converter bridges not already shown inside a 2-hop chain
  for (const e of edges) {
    const k = `${e.from}->${e.to}`;
    if (usedSingleEdges.has(k)) continue;
    usedSingleEdges.add(k);
    activeLoops.push({
      id: `bridge:${k}`,
      nodes: [e.from, e.to],
      items: [e.item],
      isCycle: false,
    });
  }

  // Build crisp +/- active modifiers list (green bonuses + crimson trade-offs!)
  const modifiers: LabBuildModifier[] = [];
  if (stats.critPct > 0) {
    const multText = `×${Math.round(stats.critMult * 100) / 100}`;
    modifiers.push({
      id: 'crit-chance',
      label: `Critical hit (${multText}${stats.critPct > 100 ? ' / ×' + (Math.round((stats.critMult + 1) * 100) / 100) : ''})`,
      value: `${stats.critPct}%`,
      tone: 'good',
    });
  }
  if (stats.vitalityBonusDmg > 0) {
    modifiers.push({ id: 'vitality-dmg', label: 'Set damage from hearts', value: `+${stats.vitalityBonusDmg}`, tone: 'good' });
  }
  if (stats.goldSpawnPct > 0) {
    modifiers.push({ id: 'gold-spawn', label: 'Gold card chance', value: `${stats.goldSpawnPct}%`, tone: 'good' });
  }
  modifiers.push({
    id: 'hidden-chest',
    label: 'Hidden chest chance',
    value: `${computeLabHiddenChestChancePct(stats.luck, run)}%`,
    tone: 'good',
  });
  if (stats.bonusBaseDmg > 0) {
    modifiers.push({ id: 'perm-base-dmg', label: 'Extra Set damage', value: `+${stats.bonusBaseDmg}`, tone: 'good' });
  }
  if (stats.snowballDmg > 0) {
    modifiers.push({ id: 'snowball-dmg', label: 'Snowball damage', value: `+${stats.snowballDmg}`, tone: 'good' });
  }
  if (stats.cloneDmgMult > 1.01) {
    modifiers.push({ id: 'clone-up', label: 'Clone Trios', value: fmtMult(stats.cloneDmgMult), tone: 'good' });
  }
  if (stats.nonCloneDmgMult < 0.99) {
    modifiers.push({ id: 'clone-dn', label: 'Non-Clone Sets', value: fmtMult(stats.nonCloneDmgMult), tone: 'tradeoff' });
  }
  if (stats.procDamageMult > 1.01) {
    modifiers.push({ id: 'proc-mult', label: 'Weapon effect damage', value: fmtMult(stats.procDamageMult), tone: 'good' });
  }
  if (stats.baseDamageMult > 1.01) {
    modifiers.push({ id: 'base-mult-up', label: 'Set damage', value: fmtMult(stats.baseDamageMult), tone: 'good' });
  } else if (stats.baseDamageMult < 0.99) {
    modifiers.push({ id: 'base-mult-dn', label: 'Set damage', value: fmtMult(stats.baseDamageMult), tone: 'tradeoff' });
  }
  if (stats.coinMult > 1.01) {
    modifiers.push({ id: 'coin-mult-up', label: 'Coins earned', value: fmtMult(stats.coinMult), tone: 'good' });
  } else if (stats.coinMult < 0.99) {
    modifiers.push({ id: 'coin-mult-dn', label: 'Coins earned', value: fmtMult(stats.coinMult), tone: 'tradeoff' });
  }
  if (stats.heavyPurseBonus > 0) {
    modifiers.push({ id: 'heavy-purse', label: 'Heavy Purse', value: `+${stats.heavyPurseBonus}`, tone: 'good' });
  }
  if (stats.rainbowDmgMult > 1.01) {
    modifiers.push({ id: 'rainbow-up', label: 'Rainbow Sets', value: fmtMult(stats.rainbowDmgMult), tone: 'good' });
  }
  if (stats.nonRainbowDmgMult < 0.99) {
    modifiers.push({ id: 'rainbow-dn', label: 'Non-Rainbow Sets', value: fmtMult(stats.nonRainbowDmgMult), tone: 'tradeoff' });
  }
  if (stats.boltDmgMult > 1.01) {
    modifiers.push({ id: 'bolt-up', label: 'All-Bolt Sets', value: fmtMult(stats.boltDmgMult), tone: 'good' });
  }
  if (stats.nonBoltDmgMult < 0.99) {
    modifiers.push({ id: 'bolt-dn', label: 'Non-Bolt Sets', value: fmtMult(stats.nonBoltDmgMult), tone: 'tradeoff' });
  }
  if (stats.uniqueDmgMult > 1.01) {
    modifiers.push({ id: 'unique-up', label: 'All-Different Sets', value: fmtMult(stats.uniqueDmgMult), tone: 'good' });
  }
  if (stats.nonUniqueDmgMult < 0.99) {
    modifiers.push({ id: 'unique-dn', label: 'Non-Unique Sets', value: fmtMult(stats.nonUniqueDmgMult), tone: 'tradeoff' });
  }
  if (stats.blastDmgBonus > 0) {
    modifiers.push({ id: 'blast-flat', label: 'Blast / Card', value: `+${stats.blastDmgBonus}`, tone: 'good' });
  }
  if (stats.fireDmgBonus > 0) {
    modifiers.push({ id: 'fire-flat', label: 'Fire / Card', value: `+${stats.fireDmgBonus}`, tone: 'good' });
  }
  if (stats.laserDmgBonus > 0) {
    modifiers.push({ id: 'laser-flat', label: 'Laser / Tile', value: `+${stats.laserDmgBonus}`, tone: 'good' });
  }
  if (stats.ricochetDmgBonus > 0) {
    modifiers.push({ id: 'ric-flat', label: 'Bounce / Card', value: `+${stats.ricochetDmgBonus}`, tone: 'good' });
  }
  if (stats.extraRicochetBounces > 0) {
    modifiers.push({ id: 'ric-extra', label: 'Extra Bounces', value: `+${stats.extraRicochetBounces}`, tone: 'good' });
  }

  // Include explicit crimson trade-off tags from equipped weapons & relics
  const seenTradeoffs = new Set<string>();
  for (const { def } of weapons) {
    if (def.tradeoffLabel && !seenTradeoffs.has(def.tradeoffLabel)) {
      seenTradeoffs.add(def.tradeoffLabel);
      modifiers.push({ id: `to-w-${def.id}`, label: def.name, value: def.tradeoffLabel, tone: 'tradeoff' });
    }
  }
  for (const { def } of groupedRelics) {
    if (def.tradeoffLabel && !seenTradeoffs.has(def.tradeoffLabel)) {
      seenTradeoffs.add(def.tradeoffLabel);
      modifiers.push({ id: `to-r-${def.id}`, label: def.name, value: def.tradeoffLabel, tone: 'tradeoff' });
    }
  }

  return {
    stats,
    weapons,
    groupedRelics,
    rarityCounts,
    activeLoops: activeLoops.slice(0, 6),
    modifiers,
    totalItems: weapons.length + run.relics.length,
  };
};
