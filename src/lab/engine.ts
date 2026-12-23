/**
 * Summit Peak Pure Simulation Engine (Zero RN / UI imports).
 *
 * Implements:
 *  - Flattened human-scale math (zero exponential cliffs, zero boilerplate compoundingMult)
 *  - 19 Live Run Attributes with Progressive Disclosure (unused 0-stats stay hidden until active!)
 *  - Real 2× Critical Hits (`critPct`, with >100% overflow rolling 3× Super Crits!)
 *  - Real Vitality, Max Hearts, Wave/Match Healing & Full-Heart Overheal Payoffs
 *  - >100% Multi-Proc Overflow on Blast, Fire, Laser, Ricochet, Echo & Crit
 *  - 28 Physical Board-Changing, Crit, Vitality & Trait-Hunt Weapons (+ Permanent Evolutions)
 *  - 84 Arena-Roguelike Cross-Attribute Converter Relics (`A -> B`)
 *  - Full Cross-Floor RunCarryoverState + Co-Op Multiplayer helpers
 */
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shading, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import type { SetIgnition } from '@/adventure/types';
import { ATTRIBUTE_VALUES, isValidCombination } from '@/utils/gameUtils';
import { allSets } from '@/adventure/engine/sets';
import {
  enemyForLabFloor,
  getLabFighterPassive,
  LAB_ATTR_MAP,
  LAB_ATTRIBUTES,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
} from './catalog';
import type {
  ChainStep,
  LabAttrId,
  LabAttrMeta,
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
export const LAB_MAX_CHAIN_STEPS = 24;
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
export const computeLabHiddenChestChancePct = (luck: number): number =>
  Math.min(LAB_MAX_HIDDEN_CHEST_PCT, Math.round(LAB_BASE_HIDDEN_CHEST_PCT + Math.max(0, luck) * 0.6));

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
  'vitality-bloom': 'mending-charm',
  'heart-siphon': 'life-vessel',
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
  streak: number;
  luck: number;
  /** First-class 2× Critical Hit % (overflow >100% rolls 3× Super Crits!). */
  critPct: number;
  /** Effective Critical Hit multiplier (2.0× base, 2.5× with Assassin's Edge / Executioner's Crown, +0.25× per Precision Pact). */
  critMult: number;
  /** Legacy alias kept equal to `critPct` for telemetry compatibility. */
  luckyCritPct: number;
  /** Current / Max Hearts snapshot for Vitality scaling. */
  hearts: number;
  maxHearts: number;
  vitalityBonusDmg: number;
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
    : hasLabWeapon(run, 'prism-veil');

  const marksCount = fight
    ? fight.board.filter(isLabCardMarked).length
    : (hasLabWeapon(run, 'magnet') ? (isLabWeaponEvolved(run, 'magnet') ? 3 : 2) : 0) +
      (hasLabWeapon(run, 'greedy-chest') ? 1 : 0) +
      (hasLabWeapon(run, 'pinata') ? 1 : 0);

  const aegisStartShields = hasLabWeapon(run, 'aegis-ward')
    ? isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2
    : 0;
  const ironHeartCount = relicCount(run, 'iron-heart');
  const tabbyStartShield = run.fighter === 'Orange Tabby' ? 1 : 0;
  const shields = fight
    ? fight.shields
    : Math.min(5, run.attrs.startingShields + aegisStartShields + tabbyStartShield + ironHeartCount);
  const streak = fight ? fight.streak : 0;

  const boltCharge = run.attrs.boltCharge;
  const rainbowCount = run.attrs.rainbowCount;
  const uniqueCount = run.attrs.uniqueCount;

  // ── LUCK (Rarity Odds + Gold Card Drops + Luck Converters) ───────────────
  const fighterLuck =
    run.fighter === 'Bandit Raccoon' || run.fighter === 'Plump Pig' ? 15
      : run.fighter === 'Corgi' ? 10
        : 0;
  const luckyCloverCount = relicCount(run, 'lucky-clover');
  const loadedDiceCount = relicCount(run, 'loaded-dice');
  const leprechaunCount = relicCount(run, 'leprechaun-coin');
  const rabbitsFootCount = relicCount(run, 'rabbits-foot');
  const jackpotCrownCount = relicCount(run, 'jackpot-crown');
  const luckyEdgeCount = relicCount(run, 'lucky-edge');
  const cloverSalveCount = relicCount(run, 'clover-salve');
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
      cloverSalveCount * 10
  );
  const goldSpawnPct = Math.min(55, Math.floor(luck / 10) * 5);

  // ── CRIT % (First-Class 2× Critical Hits + >100% 3× Super Crits!) ────────
  const sharpWhetstoneCount = relicCount(run, 'sharp-whetstone');
  const critMintCount = relicCount(run, 'crit-mint');
  const critShrapnelCount = relicCount(run, 'crit-shrapnel');
  const critSurgeonCount = relicCount(run, 'crit-surgeon');
  const precisionPactCount = relicCount(run, 'precision-pact');
  const tempoEdgeCount = relicCount(run, 'tempo-edge');
  const critEchoCount = relicCount(run, 'crit-echo');
  const razorLinksCount = relicCount(run, 'razor-links');
  const executionerCrownCount = relicCount(run, 'executioners-crown');
  const immortalBloomCount = relicCount(run, 'immortal-bloom');
  const atFullHearts = run.hearts >= run.maxHearts;

  const keenDaggerCrit = hasLabWeapon(run, 'keen-dagger')
    ? isLabWeaponEvolved(run, 'keen-dagger') ? 35 : 20
    : 0;
  const crossbowCrit = hasLabWeapon(run, 'crossbow-sight')
    ? isLabWeaponEvolved(run, 'crossbow-sight') ? 35 : 25
    : 0;
  const glassLanceCrit = hasLabWeapon(run, 'glass-lance')
    ? isLabWeaponEvolved(run, 'glass-lance') ? 35 : 25
    : 0;
  const sniperLensCrit = hasLabWeapon(run, 'sniper-lens')
    ? isLabWeaponEvolved(run, 'sniper-lens') ? 45 : 30
    : 0;
  const heartSiphonCrit = hasLabWeapon(run, 'heart-siphon')
    ? isLabWeaponEvolved(run, 'heart-siphon') ? 25 : 15
    : 0;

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
      critSurgeonCount * 10 +
      precisionPactCount * 30 +
      tempoEdgeCount * streak * 8 +
      critEchoCount * 15 +
      razorLinksCount * activeLinks * 12 +
      executionerCrownCount * 40 +
      (atFullHearts ? immortalBloomCount * 35 : 0) +
      (fight?.tempCritBonusPct ?? 0)
  );
  const critMult =
    2.0 +
    (hasLabWeapon(run, 'keen-dagger') && isLabWeaponEvolved(run, 'keen-dagger') ? 0.5 : 0) +
    (executionerCrownCount > 0 ? 0.5 : 0) +
    precisionPactCount * 0.25;
  const luckyCritPct = critPct;

  // ── VITALITY / MAX HEARTS SCALING ────────────────────────────────────────
  const honeyTeaCount = relicCount(run, 'honey-tea');
  const heartCharmCount = relicCount(run, 'heart-charm');
  const bloodAnvilCount = relicCount(run, 'blood-anvil');
  const goldenAppleCount = relicCount(run, 'golden-apple');
  const titansHeartCount = relicCount(run, 'titans-heart');
  const vitalityBonusDmg =
    bloodAnvilCount * Math.max(0, run.maxHearts - 4) * 4 +
    titansHeartCount * Math.max(0, run.hearts) * 5;

  // ── Relic Counts (Specialists, Bridges & Trade-Offs!) ────────────────────
  const copperCoilCount = relicCount(run, 'copper-coil');
  const prismShardCount = relicCount(run, 'prism-shard');
  const emberTinderCount = relicCount(run, 'ember-tinder');
  const bouncerPinCount = relicCount(run, 'bouncer-pin');
  const rainbowFocusCount = relicCount(run, 'rainbow-focus');
  const voltPuristCount = relicCount(run, 'volt-purist');
  const uniquePuristCount = relicCount(run, 'unique-purist');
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

  const blastPowderBonus = hasLabWeapon(run, 'blast-powder')
    ? isLabWeaponEvolved(run, 'blast-powder') ? 45 : 30
    : 0;
  const compactorBlast = hasLabWeapon(run, 'trash-compactor') ? 25 : 0;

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
      powderPurseCount * Math.floor(run.attrs.totalCoinsEarned / 20) * 10 +
      anvilQuakeCount * Math.floor(slotPowerTotal / 15) * 10 +
      boltSurgeCount * Math.floor(boltCharge / 2) * 10 +
      shieldCannonCount * shields * 20 +
      jackpotCrownCount * Math.floor(luck / 10) * 8 +
      (fight?.tempBlastBonusPct ?? 0) -
      blastPenalty
  );

  const flintBonus = hasLabWeapon(run, 'flint-spark')
    ? isLabWeaponEvolved(run, 'flint-spark') ? 45 : 30
    : 0;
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
    tempoEdgeCount * 10 +
    goldenAppleCount * 10;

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

  const prismRayBonus = hasLabWeapon(run, 'prismatic-ray')
    ? isLabWeaponEvolved(run, 'prismatic-ray') ? 45 : 30
    : 0;
  const aegisLaser = hasLabWeapon(run, 'aegis-ward') ? shields * 10 : 0;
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

  const chaosShardBonus = hasLabWeapon(run, 'chaos-shard')
    ? isLabWeaponEvolved(run, 'chaos-shard') ? 50 : 35
    : 0;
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
      pinballFeverCount * 35 +
      chainRicochetCount * activeLinks * 12 +
      tempoEngineCount * streak * 8 +
      (fight?.tempRicochetBonusPct ?? 0) -
      ricochetPenalty
  );

  const echoStoneBonus = hasLabWeapon(run, 'echo-stone')
    ? isLabWeaponEvolved(run, 'echo-stone') ? 40 : 25
    : 0;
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
      (fight?.tempEchoBonusPct ?? 0) -
      ironHeartCount * 10
  );

  const powerMagnetCount = relicCount(run, 'power-magnet');
  const prismVeilHolo = hasLabWeapon(run, 'prism-veil') ? 35 : 0;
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
  const procDamageMult = Math.pow(1.85, relicCount(run, 'glass-furnace'));
  const coinMult = Math.max(
    0.45,
    Math.pow(1.75, relicCount(run, 'midas-debt')) *
      (1 + leprechaunCount * Math.floor(luck / 20) * 0.15) *
      (atFullHearts ? Math.pow(1.25, immortalBloomCount) : 1) *
      Math.pow(0.95, sharpWhetstoneCount) *
      Math.pow(0.85, demolitionPactCount + anvilQuakeCount + titansHeartCount) *
      Math.pow(0.9, heavyPurseCount + shieldCannonCount + heartCharmCount) *
      Math.pow(0.8, omegaAnvilCount)
  );

  // 4-Trait Shading bonus (Prism Veil or Boss/Endless 4-Trait Surge!)
  const activeTraitCount = fight ? fight.activeAttributes.length : (hasLabWeapon(run, 'prism-veil') ? 4 : 2);
  const fourTraitMult = hasLabWeapon(run, 'prism-veil')
    ? isLabWeaponEvolved(run, 'prism-veil') ? 2.25 : 1.75
    : activeTraitCount >= 4
      ? 1.6
      : 1;

  const baseDamageMult = Math.max(
    0.45,
    fourTraitMult *
      (hasLabWeapon(run, 'echo-stone') ? 0.9 : 1) *
      Math.pow(0.95, luckyCloverCount + honeyTeaCount) *
      Math.pow(0.85, rabbitsFootCount + relicCount(run, 'sprawl-loom')) *
      Math.pow(0.9, tempoEngineCount) *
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
    streak,
    luck,
    critPct,
    critMult,
    luckyCritPct,
    hearts: run.hearts,
    maxHearts: run.maxHearts,
    vitalityBonusDmg,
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
    laserDmgBonus: prismRefractionCount * 5,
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
 * Hides any stat currently at 0 / unused in the player's build so expanding to 16 nodes
 * keeps the HUD dead-simple and lets new stats bloom into view as your contraption grows!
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

/** Guarantee `board` has at least 1 valid SET under `activeAttrs` without breaking badges/slots. */
export const ensureLabBoardHasSet = (
  board: Card[],
  activeAttrs: AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number }
): Card[] => {
  if (board.length < 3) return board;
  if (allSets(board, activeAttrs).length > 0) return board;

  const out = [...board];
  const i = Math.floor(rng() * out.length);
  let j = Math.floor(rng() * (out.length - 1));
  if (j >= i) j += 1;
  let k = 0;
  for (let idx = 0; idx < out.length; idx++) {
    if (idx !== i && idx !== j) { k = idx; break; }
  }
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
  seed = 4242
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
  const starterVitalityBonus = passive.starterWeapons.includes('vitality-bloom') ? 1 : 0;
  const starterGlassPenalty = passive.starterWeapons.includes('glass-lance') ? 1 : 0;
  const maxHearts = Math.max(3, (fighter === 'Panda' ? 6 : 8) + starterVitalityBonus - starterGlassPenalty);
  return {
    runId: `lab-${seed}-${passive.id}`,
    seed,
    rngState: seed | 0,
    presetId: passive.id,
    fighter,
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
  opts?: { foeMaxHpOverride?: number; coopPartySize?: number; preserveEntrySnapshot?: boolean; forceHiddenChestSlot?: number }
): { run: LabRunState; fight: LabFightState } => {
  // Preserve any Locked unsold offers from the Shop into the next floor's Shop!
  const carriedLocks = run.shop
    ? run.shop.offers.filter(o => !o.sold && o.locked).map(o => ({ ...o }))
    : run.lockedShopOffers;
  const entrySnapshot = opts?.preserveEntrySnapshot && run.floorEntrySnapshot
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
    phase: 'fight',
    pendingTreasure: null,
    retriesLeft: run.retriesLeft ?? LAB_MAX_RETRIES,
    floorEntrySnapshot: entrySnapshot,
    lockedShopOffers: carriedLocks,
  };
  const rng = () => nextLabRand(nextRun);
  const enemy = enemyForLabFloor(run.floor);
  const partyMult = Math.max(1, Math.min(8, Math.floor(opts?.coopPartySize ?? 1)));
  const effectiveMaxHp = Math.max(
    1,
    Math.round(opts?.foeMaxHpOverride ?? enemy.hp * partyMult)
  );
  const boardSize = targetLabBoardSize(run);
  const seqRef = { cardSeq: 0 };
  const forceVeilShading = hasLabWeapon(run, 'prism-veil');
  const baseAttributes: AttributeName[] = forceVeilShading
    ? [...BASE_ATTRS_4]
    : [...enemy.startTraits];
  const useShading = baseAttributes.includes('shading');

  const slotPower = [...run.slotPower];
  while (slotPower.length < LAB_MAX_BOARD) slotPower.push(0);

  // Field Stone stamps permanent bottom-row opening Slot Power
  if (hasLabWeapon(run, 'field-stone')) {
    const add = isLabWeaponEvolved(run, 'field-stone') ? 4 : 2;
    for (let s = Math.max(0, boardSize - LAB_GRID_COLS); s < boardSize; s++) {
      slotPower[s] = (slotPower[s] ?? 0) + add;
    }
  }

  // Cairn Turtle guarantees its center Living Anvil spot starts at >= +6 Slot Power
  if (run.fighter === 'Cairn Turtle') {
    const center = centerSlotForBoard(boardSize);
    slotPower[center] = Math.max(slotPower[center] ?? 0, 6);
  }

  const openingSlotPower = [...slotPower];
  const openingStats = computeLabLiveStats(run);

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
    (hasLabWeapon(run, 'field-stone') && isLabWeaponEvolved(run, 'field-stone') ? 2 : 0) +
    Math.min(3, Math.floor(openingStats.holoPct / 35));
  const holoSlots = shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount);
  for (const s of holoSlots) {
    board[s] = { ...board[s], holo: true };
  }

  // Magnet opening Marks
  if (hasLabWeapon(run, 'magnet')) {
    const wantMarks = isLabWeaponEvolved(run, 'magnet') ? 3 : 2;
    stampFreshMarks(board, wantMarks, rng);
  }

  // Greedy Chest opening Treasure Chest
  if (hasLabWeapon(run, 'greedy-chest')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const cSlot = avail[0] ?? 0;
    board[cSlot] = { ...board[cSlot], chest: 9, bonusMoney: (board[cSlot].bonusMoney ?? 0) + 3 };
  }

  // Piñata opening Sticky card
  if (hasLabWeapon(run, 'pinata')) {
    const avail = shuffle(Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i])), rng);
    const pSlot = avail[0] ?? Math.floor(rng() * boardSize);
    board[pSlot] = { ...board[pSlot], health: 2, bounty: isLabWeaponEvolved(run, 'pinata') ? 55 : 35 };
  }

  if (hasLabWeapon(run, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
  }
  board = ensureLabBoardHasSet(board, baseAttributes, rng, seqRef);

  // Starting Links carried across floors + Sprawl Loom bonus!
  const startingLinkCount = Math.min(LAB_MAX_ACTIVE_LINKS, run.attrs.startingLinks + relicCount(run, 'sprawl-loom') * 2);
  const { connections } = addRandomLinks(
    [],
    boardSize,
    startingLinkCount,
    rng,
    hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone')
  );

  // Starting Overshields (Aegis Ward + Orange Tabby Scrappy + Iron Heart + persistent run shields)
  const aegisShields = hasLabWeapon(run, 'aegis-ward')
    ? isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2
    : 0;
  const tabbyShield = run.fighter === 'Orange Tabby' ? 1 : 0;
  const ironHeartShields = relicCount(run, 'iron-heart');
  const shields = Math.min(5, run.attrs.startingShields + aegisShields + tabbyShield + ironHeartShields);

  // Hidden Treasure Chest behind a card: 33% (~1 in 3 fights) at 0 Luck, climbing with Luck up to 85%!
  const chestChancePct = computeLabHiddenChestChancePct(openingStats.luck);
  let hiddenChestSlot: number | null = null;
  if (typeof opts?.forceHiddenChestSlot === 'number' && opts.forceHiddenChestSlot >= 0 && opts.forceHiddenChestSlot < boardSize) {
    hiddenChestSlot = Math.floor(opts.forceHiddenChestSlot);
  } else if (rng() * 100 < chestChancePct) {
    const cleanSlots = Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i]));
    const pool = cleanSlots.length > 0 ? cleanSlots : Array.from({ length: boardSize }, (_, i) => i);
    hiddenChestSlot = pickOne(pool, rng);
  }

  const fight: LabFightState = {
    floor: run.floor,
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
    return {
      run,
      fight: { ...fight, shields: fight.shields - 1, streak: 0, mistakes: fight.mistakes + 1 },
      shielded: true,
      defeated: false,
    };
  }
  const nextHearts = Math.max(0, run.hearts - 1);
  if (nextHearts <= 0 && relicCount(run, 'phoenix-feather') > 0 && !fight.phoenixUsedThisFight) {
    const restored = Math.min(run.maxHearts, 2);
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
      causeText: `Second Wind! Restored ${restored} Hearts & blasted foe!`,
      badge: `+${restored} ♥ · +${rescueDmg} DMG`,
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
        ...run,
        hearts: restored,
        stats: {
          ...run.stats,
          totalDamage: run.stats.totalDamage + rescueDmg,
          totalHeals: (run.stats.totalHeals ?? 0) + restored,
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
      run: { ...run, hearts: 0 },
      fight: { ...fight, streak: 0, mistakes: fight.mistakes + 1, caged: true },
      shielded: false,
      caged: true,
      defeated: false,
    };
  }
  const defeated = nextHearts <= 0;
  return {
    run: {
      ...run,
      hearts: nextHearts,
      phase: defeated ? 'defeat' : run.phase,
      ...(defeated
        ? {
            lastFloorNumber: fight.floor,
            lastFloorEnemyName: fight.enemy.name,
            lastFloorHistory: fight.matchHistory,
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
          }
        : {}),
    },
    fight: { ...fight, streak: 0, mistakes: fight.mistakes + 1, status: defeated ? 'lost' : fight.status },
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
    const hasShading = hasLabWeapon(run, 'prism-veil');
    const nextBase: AttributeName[] = hasShading ? [...BASE_ATTRS_4] : [...fight.enemy.shiftTraits];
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
      label: healed ? '+1 ♥ from Ally!' : '+1 Overshield from Ally!',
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
    label: '+1 Overshield & +6s from Ally!',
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

  const pushStep = (s: Omit<ChainStep, 'id'>) => {
    if (steps.length >= LAB_MAX_CHAIN_STEPS) return;
    steps.push({ ...s, id: `c${chainId}-s${++stepSeq}` });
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
    }

    const statsBefore = computeLabLiveStats(run, fight);
    const colorActive = fight.activeAttributes.includes('color');
    const shapeActive = fight.activeAttributes.includes('shape');
    const allSameColor = colorActive && liveCards[0].color === liveCards[1].color && liveCards[1].color === liveCards[2].color;
    const allSameShape = shapeActive && liveCards[0].shape === liveCards[1].shape && liveCards[1].shape === liveCards[2].shape;
    const allCircles = shapeActive && liveCards.every(c => c.shape === 'oval');
    const allBolts = shapeActive && liveCards.every(c => c.shape === 'squiggle');
    const allOrange = colorActive && liveCards.every(c => c.color === 'red');
    const isRainbow = colorActive && new Set(liveCards.map(c => c.color)).size === 3;
    const isAllUnique = fight.activeAttributes.every(attr => new Set(liveCards.map(c => c[attr])).size === 3);
    const holoCount = liveCards.filter(c => c.holo).length;
    const matchedMarkedSlots = matchedSlots.filter((_, k) => isLabCardMarked(liveCards[k]));
    const touching3 = areThreeSlotsTouching(matchedSlots);
    if (!isEcho) {
      openingWasRainbow = isRainbow;
      openingWasAllUnique = isAllUnique;
      openingWasAllBolts = allBolts;
    }

    // Track per-match free triggers, cleared slots & crit/heal loops
    const clearedSlots = new Set<number>();
    let freeBlasts = 0;
    let freeLasers = 0;
    let forcedLaserColSlot: number | null = null;
    let bonusFires = 0;
    let bonusEchoPctThisMatch = 0;
    let bonusBlastPctThisMatch = 0;
    let bonusLaserPctThisMatch = 0;
    let bonusRicochetPctThisMatch = 0;
    let bonusCritPctThisMatch = 0;
    let boltRefillCount = 0;
    let critPayoffsThisMatch = 0;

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
          causeText: `${isOverheal ? 'Overheal' : 'Heal'} → +${3 * vf} permanent Slot Power!`,
          badge: `+${3 * vf} SLOT`,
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
          causeText: `Full-Heart Overheal → +${burstDmg} DMG & +${oc} Free Blast!`,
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

      if (hasLabWeapon(run, 'glass-lance')) {
        const evoLance = isLabWeaponEvolved(run, 'glass-lance');
        if (evoLance || critPayoffsThisMatch === 1) {
          freeLasers += 1;
          const lanceCoins = evoLance ? awardCoins(5) : 0;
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

      if (hasLabWeapon(run, 'sniper-lens')) {
        const evoLens = isLabWeaponEvolved(run, 'sniper-lens');
        const targets = evoLens ? matchedSlots : [matchedSlots[0]];
        const addP = evoLens ? 3 : 2;
        for (const s of targets) addSlotPower(s, addP);
        const sc = evoLens ? awardCoins(6) : 0;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:sniper-lens',
          sourceName: evoLens ? 'Apex Scope' : 'Sniper Lens',
          icon: 'delapouite/eye-target',
          accent: '#B45309',
          causeText: evoLens ? `Crit → +${addP} Slot Power on all 3 spots & +${sc}¢!` : `Crit → +${addP} Slot Power on matched spot!`,
          badge: `+${addP} SLOT${sc > 0 ? ` · +${sc}¢` : ''}`,
          damageDelta: 0,
          coinsDelta: sc,
          affectedSlots: targets,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      if (hasLabWeapon(run, 'heart-siphon')) {
        const evoSiphon = isLabWeaponEvolved(run, 'heart-siphon');
        if (evoSiphon || fight.critTriggerCarry % 2 === 0) {
          const burst = evoSiphon ? 40 : 28;
          applyLabHeal(1, 'weapon:heart-siphon', evoSiphon ? 'Crimson Siphon' : 'Heart Siphon', 'lorc/bleeding-heart', '#DC2626', critSlots, () => {
            if (evoSiphon) freeBlasts += 1;
            pushStep({
              kind: 'heal',
              sourceRef: 'weapon:heart-siphon',
              sourceName: evoSiphon ? 'Crimson Siphon' : 'Heart Siphon',
              icon: 'lorc/bleeding-heart',
              accent: '#DC2626',
              causeText: evoSiphon ? `Full-Heart Crit Overheal → +${burst} DMG & Free Blast!` : `Full-Heart Crit Overheal → +${burst} burst DMG!`,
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

      const csurg = relicCount(run, 'crit-surgeon');
      if (csurg > 0 && fight.critTriggerCarry % 3 === 0) {
        applyLabHeal(csurg, 'relic:crit-surgeon', 'Crit Surgeon', 'lorc/heart-organ', '#DC2626', critSlots, () => {
          fight.shields = Math.min(5, fight.shields + csurg);
          pushStep({
            kind: 'shield',
            sourceRef: 'relic:crit-surgeon',
            sourceName: 'Crit Surgeon',
            icon: 'lorc/heart-organ',
            accent: '#15803D',
            causeText: `Full-Heart 3rd Crit → +${csurg} Overshield!`,
            badge: `+${csurg} SHIELD`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: critSlots,
            vfx: 'shield',
            highlightAttr: 'shields',
            sound: 'shield',
          });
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
    let baseRaw = 12 + cardPowerSum + effSlotPower + statsBefore.vitalityBonusDmg;
    if (hasLabWeapon(run, 'trash-compactor')) baseRaw += 15;
    const holoMult = holoCount === 0 ? 1 : holoCount === 1 ? 1.5 : holoCount === 2 ? 2.25 : 3;
    const rainbowBonus = isRainbow ? 6 : 0;
    const uniqueBonus = isAllUnique ? 10 : 0;

    // Specialist Lane multipliers (reward committing to Rainbow / All-Bolt / All-Unique!)
    const laneMult =
      (isRainbow ? statsBefore.rainbowDmgMult : statsBefore.nonRainbowDmgMult) *
      (allBolts ? statsBefore.boltDmgMult : statsBefore.nonBoltDmgMult) *
      (isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult);

    const preCritMatchDmg = Math.max(
      4,
      Math.round((baseRaw + rainbowBonus + uniqueBonus) * holoMult * statsBefore.baseDamageMult * laneMult)
    );
    const keenShapeCritBonus =
      hasLabWeapon(run, 'keen-dagger') && allSameShape
        ? isLabWeaponEvolved(run, 'keen-dagger') ? 25 : 20
        : 0;
    const hareInPocketCrit =
      run.fighter === 'March Hare' && !isEcho && sinceLastMs >= 1500 && sinceLastMs <= 5500 ? 15 : 0;
    const forceMarkedCrit = hasLabWeapon(run, 'crossbow-sight') && matchedMarkedSlots.length > 0;
    const matchCrit = rollCritHit(
      preCritMatchDmg,
      statsBefore.critPct + keenShapeCritBonus + hareInPocketCrit,
      statsBefore.critMult,
      { forceCrit: forceMarkedCrit }
    );
    const coreMatchDmg = matchCrit.dmg;
    const veilCoins = hasShading ? (isLabWeaponEvolved(run, 'prism-veil') ? 10 : 6) : 0;
    const baseCoinDrop = awardCoins(2 + goldFromCards + veilCoins);

    const matchNotes: string[] = [];
    if (matchCrit.isSuperCrit) matchNotes.push(`SUPER CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
    else if (matchCrit.isCrit) matchNotes.push(`CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
    if (allBolts) matchNotes.push('All-Bolt');
    if (isAllUnique) matchNotes.push('All-Unique!');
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
      sourceName: isEcho ? 'Echo Match' : matchCrit.isSuperCrit ? 'Super Crit Set!' : matchCrit.isCrit ? 'Critical Set!' : isAllUnique ? 'All-Unique Set' : allBolts ? 'All-Bolt Set' : 'Match',
      icon: isEcho ? 'lorc/echo-ripples' : matchCrit.isCrit ? 'lorc/bowie-knife' : isAllUnique ? 'delapouite/prism' : allBolts ? 'lorc/power-lightning' : 'lorc/crossed-swords',
      accent: isEcho ? '#7C3AED' : matchCrit.isSuperCrit ? '#9333EA' : matchCrit.isCrit ? '#D97706' : isAllUnique ? '#7C3AED' : allBolts ? '#CA8A04' : '#B45309',
      causeText: matchNotes.length > 0 ? matchNotes.join(' · ') : isEcho ? 'Auto-matched Set!' : '3-Card Set',
      badge: `${matchCrit.isSuperCrit ? '×3 ' : matchCrit.isCrit ? 'CRIT ' : ''}${coreMatchDmg} DMG${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
      damageDelta: coreMatchDmg,
      coinsDelta: baseCoinDrop,
      isCrit: matchCrit.isCrit,
      isSuperCrit: matchCrit.isSuperCrit,
      affectedSlots: matchedSlots,
      vfx: matchCrit.isCrit || isEcho || isAllUnique ? 'starburst' : holoCount > 0 ? 'sparkle' : 'ring',
      weaponVoiceId: isEcho ? 'echo-stone' : matchCrit.isCrit ? 'twin-blade' : undefined,
      highlightAttr: matchCrit.isCrit ? 'crit' : isAllUnique ? 'prism' : allBolts ? 'bolts' : effSlotPower > 0 ? 'slot_power' : isEcho ? 'echo' : undefined,
      sound: isEcho ? 'echo' : matchCrit.isCrit || isAllUnique || isRainbow ? 'rainbow' : 'match',
    });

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

    // ── 1a. Vitality Match Triggers (Vitality Bloom, Medic Pouch, Golden Apple) ─
    if (!isEcho && hasLabWeapon(run, 'vitality-bloom')) {
      const evoBloom = isLabWeaponEvolved(run, 'vitality-bloom');
      const cadence = evoBloom ? 3 : 4;
      if (fight.matches % cadence === 0) {
        applyLabHeal(1, 'weapon:vitality-bloom', evoBloom ? 'Sanctuary Bloom' : 'Vitality Bloom', 'lorc/vine-flower', '#16A34A', matchedSlots, () => {
          const c = awardCoins(evoBloom ? 12 : 8);
          fight.shields = Math.min(5, fight.shields + 1);
          if (evoBloom) {
            addSlotPower(matchedSlots[0], 2);
          }
          pushStep({
            kind: 'heal',
            sourceRef: 'weapon:vitality-bloom',
            sourceName: evoBloom ? 'Sanctuary Bloom' : 'Vitality Bloom',
            icon: 'lorc/vine-flower',
            accent: '#16A34A',
            causeText: evoBloom ? `Full-Heart Bloom → +${c}¢, +1 Shield & +2 Slot!` : `Full-Heart Bloom → +${c}¢ & +1 Shield!`,
            badge: `+${c}¢ · +SHIELD`,
            damageDelta: 0,
            coinsDelta: c,
            affectedSlots: matchedSlots,
            vfx: 'shield',
            weaponVoiceId: 'mending-charm',
            highlightAttr: 'vitality',
            sound: 'shield',
          });
        });
      }
    }

    const medicCount = relicCount(run, 'medic-pouch');
    if (!isEcho && medicCount > 0 && fight.matches % 5 === 0) {
      applyLabHeal(medicCount, 'relic:medic-pouch', 'Medic Pouch', 'lorc/heart-inside', '#16A34A', matchedSlots, () => {
        const c = awardCoins(6 * medicCount);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:medic-pouch',
          sourceName: 'Medic Pouch',
          icon: 'lorc/heart-inside',
          accent: '#16A34A',
          causeText: `Full-Heart 5th match → +${c} Coins!`,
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

    const appleCount = relicCount(run, 'golden-apple');
    if (!isEcho && appleCount > 0 && run.hearts >= run.maxHearts) {
      const c = awardCoins(4 * appleCount);
      pushStep({
        kind: 'coin',
        sourceRef: 'relic:golden-apple',
        sourceName: 'Golden Apple',
        icon: 'delapouite/sunflower',
        accent: '#CA8A04',
        causeText: `Full-Heart match → +${c} bonus Coins!`,
        badge: `+${c}¢`,
        damageDelta: 0,
        coinsDelta: c,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'vitality',
        sound: 'coin',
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
        causeText: 'Titan Anvil → 2× Slot damage & +2 Slot Power!',
        badge: '+2 TITAN SLOT',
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
      fight.tempBlastBonusPct = Math.min(120, fight.tempBlastBonusPct + addPct);
      fight.tempLaserBonusPct = Math.min(120, fight.tempLaserBonusPct + addPct);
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
        causeText: missing > 0 ? `Scrappy claws (+7 base, +${missing * 5} grit)` : 'Scrappy claws (+7 DMG)',
        badge: `+${clawDmg} DMG`,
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
        causeText: `Streak ${fight.streak}× → +20 DMG & +25% Echo!`,
        badge: '+20 DMG · +25% ECHO',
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
              ? 'Patience + Rainbow → +18 DMG, +25% Laser & +3s!'
              : isRainbow
                ? 'Rainbow Frost → +25% Laser & +3s on the clock!'
                : 'Patient Sniper → +18 bonus DMG!',
          badge: [pDmg > 0 ? `+${pDmg} DMG` : '', isRainbow ? '+25% LASER · +3s' : ''].filter(Boolean).join(' '),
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
        causeText: lowHp ? 'Last Stand (≤2 ♥) → DOUBLED +15 DMG!' : 'Heavy Paw → +15 DMG!',
        badge: lowHp ? `2× +${pandaDmg} DMG` : `+${pandaDmg} DMG`,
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
          causeText: `Matched Center Anvil → +3 Slot Power (now +${fight.slotPower[center]}!)`,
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
        causeText: `Coiled Ambush (×1.75) → +${ambushDmg} DMG & +2 Slot Power!`,
        badge: `+${ambushDmg} · +2 SLOT`,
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
          badge: [crownDmg > 0 ? `+${crownDmg} DMG` : '', crownCoins > 0 ? `+${crownCoins}¢` : ''].filter(Boolean).join(' · '),
          damageDelta: crownDmg,
          coinsDelta: crownCoins,
          affectedSlots: [thirdSlot],
          vfx: 'starburst',
          highlightAttr: 'slot_power',
          sound: 'fighter',
        });
      }
    }

    // ── 2. Echo Converters ────────────────────────────────────────────────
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
          causeText: `Echo → +${ef * 2} Slot Power`,
          badge: `+${ef * 2} SLOT`,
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
        const linkRes = addRandomLinks(fight.connections, fight.board.length, 1, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
        fight.connections = linkRes.connections;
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
          affectedSlots: linkRes.addedSlots.length > 0 ? linkRes.addedSlots : matchedSlots,
          vfx: 'coin',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'coins',
          sound: 'coin',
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

      if (hasLabWeapon(run, 'rally-horn')) {
        const evoRally = isLabWeaponEvolved(run, 'rally-horn');
        const addCharge = evoRally ? 8 : 5;
        run.attrs.boltCharge += addCharge;
        boltRefillCount = Math.max(boltRefillCount, evoRally ? 2 : 1);
        if (evoRally) freeLasers += 1;
        const rallyDmg = run.attrs.boltCharge;
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: evoRally ? 'Thunder Brigade' : 'Rally Horn',
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: evoRally
            ? `All-Bolt → +${addCharge} Charge (${run.attrs.boltCharge} total) + Free Laser!`
            : `All-Bolt → +${addCharge} permanent Bolt Charge (${run.attrs.boltCharge} DMG!)`,
          badge: `+${rallyDmg} DMG · ⚡${run.attrs.boltCharge}`,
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

      if (hasLabWeapon(run, 'overvolt-coil')) {
        const evoCoil = isLabWeaponEvolved(run, 'overvolt-coil');
        boltRefillCount = 3;
        const weave = evoCoil ? 2 : 1;
        const lr = addRandomLinks(fight.connections, fight.board.length, weave, rng, true);
        fight.connections = lr.connections;
        if (evoCoil) {
          bonusEchoPctThisMatch += 30;
        } else {
          fight.tempRicochetBonusPct = Math.min(90, fight.tempRicochetBonusPct + 30);
        }
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:overvolt-coil',
          sourceName: evoCoil ? 'Tesla Cascade' : 'Overvolt Coil',
          icon: 'lorc/lightning-arc',
          accent: '#EAB308',
          causeText: evoCoil
            ? 'All-Bolt → 3 Bolt refills, +2 Links & +30% Echo!'
            : 'All-Bolt → 3 Bolt refills, +1 Link & +30% Ricochet!',
          badge: evoCoil ? '+30% ECHO · 3⚡' : '+30% BOUNCE · 3⚡',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedSlots,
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
          causeText: `All-Bolt → permanent +${gain}% Laser & +${gain}% Ricochet!`,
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
          causeText: `All-Bolt → +${slotAdd} Slot Power & +${c} Coins`,
          badge: `+${slotAdd} SLOT · +${c}¢`,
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
          causeText: `Rainbow Specialist → +50% DMG & +${c} Coins!`,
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
        const lr = addRandomLinks(fight.connections, fight.board.length, 1, rng, true);
        fight.connections = lr.connections;
        for (const s of matchedSlots) addSlotPower(s, 2 * rl);
        pushStep({
          kind: 'link',
          sourceRef: 'relic:rainbow-links',
          sourceName: 'Chroma Web',
          icon: 'delapouite/star-formation',
          accent: '#0D9488',
          causeText: `Rainbow → +1 Link & +${2 * rl} Slot Power!`,
          badge: `+LINK · +${2 * rl} SLOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }

      const rn = relicCount(run, 'rainbow-nectar');
      if (rn > 0 && run.attrs.rainbowCount % 2 === 0) {
        fight.tempCritBonusPct = Math.min(100, fight.tempCritBonusPct + 10 * rn);
        applyLabHeal(rn, 'relic:rainbow-nectar', 'Rainbow Nectar', 'lorc/flower-twirl', '#C026D3', matchedSlots, () => {
          pushStep({
            kind: 'crit',
            sourceRef: 'relic:rainbow-nectar',
            sourceName: 'Rainbow Nectar',
            icon: 'lorc/flower-twirl',
            accent: '#C026D3',
            causeText: `2nd Rainbow → +${10 * rn}% Crit this wave!`,
            badge: `+${10 * rn}% CRIT`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: matchedSlots,
            vfx: 'sparkle',
            highlightAttr: 'crit',
            sound: 'rainbow',
          });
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
          causeText: `All-Unique Specialist → +70% DMG & +${10 * up}% Laser!`,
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

      if (hasLabWeapon(run, 'prism-compass')) {
        const evoPrism = isLabWeaponEvolved(run, 'prism-compass');
        const addPct = evoPrism ? 20 : 10;
        run.attrs.bonusLaserPct += addPct;
        run.attrs.bonusBlastPct += addPct;
        if (evoPrism) {
          run.attrs.bonusEchoPct += 8;
          for (const s of matchedSlots) addSlotPower(s, 2);
        }
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: evoPrism ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: evoPrism
            ? `All-Unique → perm +${addPct}% Laser/Blast, +8% Echo & +2 Slot!`
            : `All-Unique → permanent +${addPct}% Laser & +${addPct}% Blast!`,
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
          causeText: `All-Unique → perm +${15 * us}% Blast, +${10 * us}% Echo & +${c}¢!`,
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
        const lr = addRandomLinks(fight.connections, fight.board.length, 1, rng, true);
        fight.connections = lr.connections;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:unique-anvil',
          sourceName: 'Perfection Forge',
          icon: 'delapouite/keystone-crown',
          accent: '#6D28D9',
          causeText: `All-Unique → +${addSlot} Slot Power & +1 Link!`,
          badge: `+${addSlot} SLOT · +LINK`,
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

    // 3d. Speed Streak (War Drum, Speed Sparks)
    if (hasLabWeapon(run, 'war-drum') && isFastMatch && fight.streak > 0) {
      const evoDrum = isLabWeaponEvolved(run, 'war-drum');
      const drumDmg = (evoDrum ? 7 : 4) * fight.streak;
      const powerTargets = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      ).slice(0, 2);
      for (const t of powerTargets) {
        fight.board[t] = { ...fight.board[t], bonusPoints: (fight.board[t].bonusPoints ?? 0) + 4 };
      }
      if (evoDrum) {
        fight.tempRicochetBonusPct = Math.min(80, fight.tempRicochetBonusPct + 15);
        for (const s of matchedSlots) addSlotPower(s, 1);
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: evoDrum ? 'Thunder Cadence' : 'War Drum',
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: evoDrum
          ? `Streak ${fight.streak}× → +${drumDmg} DMG, +15% Ricochet & +1 Slot`
          : `Streak ${fight.streak}× → +${drumDmg} DMG & +4 Power on 2 cards`,
        badge: `+${drumDmg} DMG · ${fight.streak}×`,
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
      fight.tempFireBonusPct = Math.min(60, fight.tempFireBonusPct + 15 * spCount);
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
          causeText: `${fight.shields} Overshield${fight.shields === 1 ? '' : 's'} → +${shDmg} DMG`,
          badge: `+${shDmg} DMG`,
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
          causeText: `${activeLinksCount} Links → +${gain} Slot Power`,
          badge: `+${gain} SLOT`,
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
        badge: `+${bonus} DMG`,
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
            badge: `+${pDmg} DMG · +${pCoins}¢`,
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
              ? `Opened Vault → +${chestDmg} DMG & Free Blast!`
              : `Opened Greedy Chest → +${chestDmg} DMG!`,
            badge: `+${chestDmg} DMG`,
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
            ? `Matched Mark → +${mDmg} DMG & Column Laser!`
            : `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${mDmg} DMG`,
          badge: `+${mDmg} DMG`,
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
        const lr = addRandomLinks(fight.connections, fight.board.length, 1, rng, true);
        fight.connections = lr.connections;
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
          affectedSlots: lr.addedSlots.length > 0 ? lr.addedSlots : matchedMarkedSlots,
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
        badge: `+${linkDmg} DMG`,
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

    // ── 7. Spatial / Holo Board Weapons ───────────────────────────────────
    if (hasLabWeapon(run, 'neat-freak') && touching3) {
      const evoNeat = isLabWeaponEvolved(run, 'neat-freak');
      const nDmg = evoNeat ? 38 : 22;
      const nBlast = evoNeat ? 20 : 15;
      fight.tempBlastBonusPct = Math.min(80, fight.tempBlastBonusPct + nBlast);
      if (evoNeat) {
        for (const s of matchedSlots) addSlotPower(s, 2);
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: evoNeat ? 'Zen Grid' : 'Neat Freak',
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: evoNeat ? 'Touching cluster → +38, +20% Blast, +2 Slot' : 'Touching cluster → +22 & +15% Blast',
        badge: `+${nDmg} DMG · +${nBlast}%`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'blast',
        sound: 'anvil',
      });
    }

    if (hasLabWeapon(run, 'mirror-shard') && fight.lastMatchedSlots.length > 0) {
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
        for (const t of targetArr) addSlotPower(t, 3);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: evoMirror ? 'Anvil Row' : 'Mirror Shard',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: evoMirror ? 'Reused spot → +3 Slot Power to whole row!' : `Reused ${reused.length} spot${reused.length === 1 ? '' : 's'} → +3 Slot Power`,
          badge: `+3 SLOT ×${targetArr.length}`,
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
    const laserCount = Math.min(3, rollMultiProcCount(effLaserPct, rng, 2) + freeLasers);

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
        const lr = addRandomLinks(fight.connections, fight.board.length, 1, rng, true);
        fight.connections = lr.connections;
        if (lr.addedSlots.length > 0) {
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
            affectedSlots: lr.addedSlots,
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
          causeText: `Laser → +${la} Slot Power on ${anvilTargets.length} tiles!`,
          badge: `+${la} SLOT ×${anvilTargets.length}`,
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
    const ricCount = rollMultiProcCount(effRicPct, rng, 3);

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
      const ricCrit = rollCritHit(bounceSlots.length * perBounceDmg, statsPreRic.critPct + bonusCritPctThisMatch, statsPreRic.critMult);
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
        fight.tempFireBonusPct = Math.min(70, fight.tempFireBonusPct + 10 * ricCount * ps);
        const c = awardCoins(3 * ricCount * ps);
        pushStep({
          kind: 'fire',
          sourceRef: 'relic:pinball-sparks',
          sourceName: 'Pinball Sparks',
          icon: 'lorc/flame-tunnel',
          accent: '#DC2626',
          causeText: `Ricochet → +${10 * ricCount * ps}% Fire & +${c} Coins`,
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
            causeText: 'Ricochet Marked 1 surviving card!',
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
    const circleBlastBonus = hasLabWeapon(run, 'blast-powder') && allCircles ? 20 : 0;
    const effBlastPct = statsMid.blastPct + circleBlastBonus + bonusBlastPctThisMatch;
    const blastCount = Math.min(3, rollMultiProcCount(effBlastPct, rng, 2) + freeBlasts);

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
          causeText: `Blast → +${ba} Slot Power on ${anvilSpots.length} spots`,
          badge: `+${ba} SLOT ×${anvilSpots.length}`,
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
          const lr = addRandomLinks(fight.connections, fight.board.length, newLinks, rng, hasLabWeapon(run, 'link-stone') && isLabWeaponEvolved(run, 'link-stone'));
          fight.connections = lr.connections;
          if (lr.addedSlots.length > 0) {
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
              affectedSlots: lr.addedSlots,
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
    const orangeFireBonus = hasLabWeapon(run, 'flint-spark') && allOrange ? 20 : 0;
    const effFirePct = statsPreFire.firePct + orangeFireBonus;
    const fireCount = Math.min(2, rollMultiProcCount(effFirePct, rng, 2) + bonusFires);

    if (fireCount > 0) {
      const evoFire = hasLabWeapon(run, 'flint-spark') && isLabWeaponEvolved(run, 'flint-spark');
      const cardsPerFire = evoFire ? 4 : 2;
      const perBurnDmg = Math.round(((evoFire ? 16 : 12) + statsPreFire.fireDmgBonus) * statsPreFire.procDamageMult);
      const slotAdd = evoFire ? 2 : 1;
      const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)), rng);
      const burnedSlots = avail.slice(0, Math.min(avail.length, cardsPerFire * fireCount));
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
          : `Burned ${burnedSlots.length} cards & left +${slotAdd} Slot Power`,
        badge: `${burnCrit.isSuperCrit ? '×3 ' : burnCrit.isCrit ? 'CRIT ' : ''}+${burnDmg} DMG · +${slotAdd} SLOT`,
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
        fight.tempBlastBonusPct = Math.min(100, fight.tempBlastBonusPct + 8 * fireCount);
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

    if (hasLabWeapon(run, 'falling-tiles')) {
      const evoFall = isLabWeaponEvolved(run, 'falling-tiles');
      const perRow = evoFall ? 6 : 4;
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
            const forceBolt = remainingBoltRefills > 0;
            if (forceBolt) remainingBoltRefills -= 1;
            const luckyGold = goldSpawnOdds > 0 && rng() * 100 < goldSpawnOdds ? 4 : undefined;
            fight.board[destIdx] = makeRandomCard(++seqRef.cardSeq, rng, {
              activeAttributes: fight.activeAttributes,
              shape: forceBolt ? 'squiggle' : undefined,
              useShading: liveUseShading,
              holo: rng() * 100 < holoSpawnOdds,
              bonusMoney: luckyGold,
              simplifiedTrait: fight.simplifiedTrait,
              lockedShape,
              lockedColor,
              lockedNumber,
              lockedShading,
            });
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
          const forceBolt = remainingBoltRefills > 0 && matchedSlots.includes(s);
          if (forceBolt) remainingBoltRefills -= 1;
          const luckyGold = goldSpawnOdds > 0 && rng() * 100 < goldSpawnOdds ? 4 : undefined;
          fight.board[s] = makeRandomCard(++seqRef.cardSeq, rng, {
            activeAttributes: fight.activeAttributes,
            shape: forceBolt ? 'squiggle' : undefined,
            useShading: liveUseShading,
            holo: rng() * 100 < holoSpawnOdds,
            bonusMoney: luckyGold,
            simplifiedTrait: fight.simplifiedTrait,
            lockedShape,
            lockedColor,
            lockedNumber,
            lockedShading,
          });
        }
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
        fight.connections = addRandomLinks(fight.connections, fight.board.length, 1, rng, true).connections;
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

    if (hasLabWeapon(run, 'link-stone') && !isEcho) {
      const evoLinks = isLabWeaponEvolved(run, 'link-stone');
      const weaveCount = evoLinks ? 2 : 1;
      const lr = addRandomLinks(fight.connections, fight.board.length, weaveCount, rng, evoLinks);
      fight.connections = lr.connections;
      if (lr.addedSlots.length > 0) {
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
          affectedSlots: lr.addedSlots,
          vfx: 'ring',
          weaponVoiceId: 'connector',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }

    if (hasLabWeapon(run, 'neat-freak')) {
      fight.board = sortBoardNeatFreak(fight.board);
    }
    fight.board = ensureLabBoardHasSet(fight.board, fight.activeAttributes, rng, seqRef);

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
    }

    // ── 13. >100% Echo Match Chains (depth up to 3 so big cascades run long!) ─
    if (depth < LAB_MAX_ECHO_DEPTH) {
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
    const nextBase: AttributeName[] = hasShading
      ? [...BASE_ATTRS_4]
      : [...fight.enemy.shiftTraits];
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
  if (run.maxHearts > 8) produced.add('vitality');
  return { produced, consumed };
};

export const computeShopSynergyCallout = (
  run: LabRunState,
  kind: 'weapon' | 'relic',
  itemId: string
): string | undefined => {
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

  // Fill weapon slots first (slot 0 prefers a Board-Shaper early!)
  for (let wIdx = 0; wIdx < targetWeapons && offers.length < 4; wIdx++) {
    const wid = pickWeaponForSlot(wIdx === 0 && nextRun.floor <= 4);
    if (!wid) break;
    usedWeaponIds.add(wid);
    const def = LAB_WEAPON_MAP.get(wid)!;
    offers.push({
      id: `offer-w-${run.floor}-${rerolls}-${wIdx}`,
      kind: 'weapon',
      itemId: wid,
      rarity: def.rarity,
      price: computeLabOfferPrice(def.price, nextRun.floor),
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
    offers.push({
      id: `offer-r-${run.floor}-${rerolls}-${rIdx}`,
      kind: 'relic',
      itemId: rid,
      rarity: def.rarity,
      price: computeLabOfferPrice(def.price, nextRun.floor),
      sold: false,
      locked: false,
      tradeoffLabel: def.tradeoffLabel,
      synergyCallout: computeShopSynergyCallout(nextRun, 'relic', rid),
    });
    rIdx += 1;
  }

  const freeRerollsLeft = rerolls === 0 && nextRun.fighter === 'Bandit Raccoon' ? 1 : 0;
  const paidRerolls = Math.max(0, rerolls - (nextRun.fighter === 'Bandit Raccoon' ? 1 : 0));
  const baseReroll = 4 + Math.max(0, nextRun.floor - 2) * 2;
  const shop: LabShopState = {
    offers,
    rarityOdds,
    rerollCost: freeRerollsLeft > 0 ? 0 : baseReroll + paidRerolls * 3,
    rerolls,
    freeRerollsLeft,
    slotForgeCount: 0,
    linkForgeCount: 0,
    healed: false,
  };
  return { run: { ...nextRun, shop }, shop };
};

/** Harden newly forged Slot Power (40% per slot, uncapped!) & carry Coins/Relics/Locks into Shop! */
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
  const coinReward = Math.round(fight.enemy.coinReward * statsNow.coinMult);
  const earnedFreeEvo = fight.enemy.isElite;

  // End-of-wave Vitality heals (Honey Tea + Clover Salve!)
  let waveHealAmount = relicCount(run, 'honey-tea');
  let bonusStartShields = 0;
  const cloverSalve = relicCount(run, 'clover-salve');
  if (cloverSalve > 0 && statsNow.luck >= 25) {
    if (run.hearts + waveHealAmount < run.maxHearts) {
      waveHealAmount += cloverSalve;
    } else {
      bonusStartShields += cloverSalve;
    }
  }
  const nextHeartsAfterWave = Math.min(run.maxHearts, run.hearts + waveHealAmount);
  const actualWaveHeal = Math.max(0, nextHeartsAfterWave - run.hearts);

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
  };

  const baseNext: LabRunState = {
    ...run,
    hearts: nextHeartsAfterWave,
    coins: run.coins + coinReward,
    hints: Math.min(5, run.hints + 1),
    slotPower: nextSlotPower,
    freeEvoTokens: run.freeEvoTokens + (earnedFreeEvo ? 1 : 0),
    attrs: {
      ...run.attrs,
      startingShields: Math.min(3, run.attrs.startingShields + bonusStartShields),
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
    stats: {
      ...run.stats,
      floorsCleared: run.stats.floorsCleared + 1,
      totalHeals: (run.stats.totalHeals ?? 0) + actualWaveHeal,
    },
  };

  if (fight.floor === LAB_FINAL_FLOOR) {
    return { ...baseNext, phase: 'victory', shop: null };
  }

  return generateLabShop({ ...baseNext, floor: fight.floor + 1, phase: 'shop' }, 0, baseNext.lockedShopOffers).run;
};

export const continueLabEndless = (run: LabRunState): LabRunState => {
  const next = { ...run, floor: run.floor + 1, phase: 'shop' as const };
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
    if (itemId === 'vitality-bloom') {
      nextMaxHearts += 1;
      nextHearts += 1;
    } else if (itemId === 'glass-lance') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 1);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    }
  } else {
    if (itemId === 'glass-furnace' || itemId === 'jackpot-crown' || itemId === 'executioners-crown') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 2);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'loaded-dice') {
      nextMaxHearts = Math.max(3, nextMaxHearts - 1);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'honey-tea' || itemId === 'blood-anvil' || itemId === 'golden-apple') {
      nextMaxHearts += 1;
      nextHearts += 1;
    } else if (itemId === 'heart-charm' || itemId === 'iron-heart') {
      nextMaxHearts += 2;
      nextHearts += 2;
    } else if (itemId === 'titans-heart' || itemId === 'immortal-bloom') {
      nextMaxHearts += 3;
      nextHearts += 3;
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

  const nextRun: LabRunState = {
    ...prevRun,
    hearts: nextHearts,
    maxHearts: nextMaxHearts,
    weapons: nextWeapons,
    relics: nextRelics,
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
    if (choice.itemId === 'iron-heart') {
      nextShields = Math.min(5, nextShields + 1);
    } else if (choice.itemId === 'sprawl-loom') {
      nextConnections = addRandomLinks(nextConnections, nextBoard.length, 1, rng, false).connections;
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
  const bonus = Math.max(0, chest.skipCoins);
  return {
    ...prevRun,
    coins: prevRun.coins + bonus,
    pendingTreasure: null,
    attrs: {
      ...prevRun.attrs,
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
  const nextOffers = run.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, locked: !o.locked } : o
  );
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
  const nextRelics = offer.kind === 'relic' ? [...run.relics, offer.itemId] : run.relics;
  const { hearts: nextHearts, maxHearts: nextMaxHearts } = applyLabItemHeartDelta(
    offer.kind,
    offer.itemId,
    run.hearts,
    run.maxHearts
  );

  const nextOffers = run.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, sold: true, locked: false } : o
  );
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
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1 },
    shop: {
      ...run.shop,
      offers: nextOffers,
      freeRerollsLeft: nextFreeRerolls,
      rerollCost: nextFreeRerolls > 0 ? 0 : run.shop.rerollCost,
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
    coins: run.coins - cost,
    stats: { ...run.stats, shopRerolls: run.stats.shopRerolls + 1 },
  };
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
  const maxHeartAdd = weaponId === 'vitality-bloom' ? 1 : 0;
  if (run.freeEvoTokens > 0) {
    return {
      ...run,
      maxHearts: run.maxHearts + maxHeartAdd,
      hearts: run.hearts + maxHeartAdd,
      freeEvoTokens: run.freeEvoTokens - 1,
      evolvedWeapons: [...run.evolvedWeapons, weaponId],
    };
  }
  if (run.coins < LAB_EVOLVE_SHOP_COST) return run;
  return {
    ...run,
    coins: run.coins - LAB_EVOLVE_SHOP_COST,
    maxHearts: run.maxHearts + maxHeartAdd,
    hearts: run.hearts + maxHeartAdd,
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
      label: `Critical Hit (${multText}${stats.critPct > 100 ? ' / ×' + (Math.round((stats.critMult + 1) * 100) / 100) : ''})`,
      value: `${stats.critPct}%`,
      tone: 'good',
    });
  }
  if (stats.vitalityBonusDmg > 0) {
    modifiers.push({ id: 'vitality-dmg', label: 'Vitality Base Dmg', value: `+${stats.vitalityBonusDmg} DMG`, tone: 'good' });
  }
  if (stats.goldSpawnPct > 0) {
    modifiers.push({ id: 'gold-spawn', label: 'Gold Card Spawn', value: `${stats.goldSpawnPct}%`, tone: 'good' });
  }
  modifiers.push({
    id: 'hidden-chest',
    label: 'Hidden Chest / Floor',
    value: `${computeLabHiddenChestChancePct(stats.luck)}%`,
    tone: 'good',
  });
  if (stats.procDamageMult > 1.01) {
    modifiers.push({ id: 'proc-mult', label: 'Proc Damage', value: fmtMult(stats.procDamageMult), tone: 'good' });
  }
  if (stats.baseDamageMult > 1.01) {
    modifiers.push({ id: 'base-mult-up', label: 'Match Damage', value: fmtMult(stats.baseDamageMult), tone: 'good' });
  } else if (stats.baseDamageMult < 0.99) {
    modifiers.push({ id: 'base-mult-dn', label: 'Match Damage', value: fmtMult(stats.baseDamageMult), tone: 'tradeoff' });
  }
  if (stats.coinMult > 1.01) {
    modifiers.push({ id: 'coin-mult-up', label: 'Coin Gain', value: fmtMult(stats.coinMult), tone: 'good' });
  } else if (stats.coinMult < 0.99) {
    modifiers.push({ id: 'coin-mult-dn', label: 'Coin Gain', value: fmtMult(stats.coinMult), tone: 'tradeoff' });
  }
  if (stats.heavyPurseBonus > 0) {
    modifiers.push({ id: 'heavy-purse', label: 'Heavy Purse', value: `+${stats.heavyPurseBonus} DMG`, tone: 'good' });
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
    modifiers.push({ id: 'unique-up', label: 'All-Unique Sets', value: fmtMult(stats.uniqueDmgMult), tone: 'good' });
  }
  if (stats.nonUniqueDmgMult < 0.99) {
    modifiers.push({ id: 'unique-dn', label: 'Non-Unique Sets', value: fmtMult(stats.nonUniqueDmgMult), tone: 'tradeoff' });
  }
  if (stats.blastDmgBonus > 0) {
    modifiers.push({ id: 'blast-flat', label: 'Blast / Card', value: `+${stats.blastDmgBonus} DMG`, tone: 'good' });
  }
  if (stats.fireDmgBonus > 0) {
    modifiers.push({ id: 'fire-flat', label: 'Fire / Card', value: `+${stats.fireDmgBonus} DMG`, tone: 'good' });
  }
  if (stats.laserDmgBonus > 0) {
    modifiers.push({ id: 'laser-flat', label: 'Laser / Tile', value: `+${stats.laserDmgBonus} DMG`, tone: 'good' });
  }
  if (stats.ricochetDmgBonus > 0) {
    modifiers.push({ id: 'ric-flat', label: 'Bounce / Card', value: `+${stats.ricochetDmgBonus} DMG`, tone: 'good' });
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

/** Builds a valid TrioEvo `SetIgnition` payload so `<KillCamOverlay>` fires the real slow-mo finisher! */
export const buildLabKillCamIgnition = (
  fight: Pick<LabFightState, 'enemy' | 'streak'>,
  matchDamage: number,
  chainId: number,
  isRainbow = false
): SetIgnition => ({
  id: chainId,
  lethal: true,
  isBossOrElite: fight.enemy.isBoss || fight.enemy.isElite,
  foeName: fight.enemy.name,
  turnDamage: matchDamage,
  math: {
    cards: 3,
    collateral: {},
    flatBonus: 0,
    multiplier: 1,
    rainbow: isRainbow,
    extra: 0,
    hit: matchDamage,
    diffTraits: 0,
    sinceLastMs: 0,
    combo: fight.streak,
  },
});
