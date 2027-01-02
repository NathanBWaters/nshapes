/**
 * Summit Peak Pure Simulation Engine — Master Plan v3 (Zero RN / UI imports).
 *
 * Implements:
 *  - Base 12 match damage + Whole-Chain Active-Trait Multipliers (2T=×1 / 3T=×2 / 4T=×8 manual;
 *    1-tier Hint step-down; Full Wildcard ×0.5 + step-down) applied ONCE across ALL channels (B4)
 *  - Lossless 250-step chain watchdog (folds overflow damage & coins into CHAIN SUPERNOVA!) (B1)
 *  - Sequential Fresh-Refill Multi-Proc FIFO Wave Engine (<=9 fresh waves, <=10 micro-refills,
 *    >900% 1:1 overcharge, late-Crit FIFO enqueue, multi-Echo loop, zero artificial caps) (B2, B3, C1-C8)
 *  - All 15 rule-breaking heroes (Cairn pinned slot 4, Monkey L<->R Mirror, Panda 3-slot ×2,
 *    Platypus 0/×3, Tabby 9-Lives Blood Shop, Pig +25% interest/+1% per 2¢, Fox 2× weapons,
 *    Sloth half-clock/×2 rested, Hare 3× salvo, Corgi Golden Ball, Tiger Oil, Capybara Bolts...) (B5, B6)
 *  - Universal Orchard Immunity + Falling Tiles metadata sync + Hidden Chest AoE collection (B7)
 *  - Strict 3-Hint scarcity economy (max 5; 0 floor/Co-Op leaks; Hint-Earner Big-Brain Relics) (B8)
 *  - 5% Half-Damage Full Wildcards + Full-Damage Single-Trait Wildcards (`wildMask`) (B9)
 *  - Escalating Shop Reroll Ladder 5->10->15->25->40->60->90¢ (deleted `clearedAll` leak) (B10)
 *  - Duplicate Weapon Stacking (`weaponSlots[]`), Species-Wide Mastery + 2-Way Evolutions,
 *    Phase-1 Weapon Fusions, 4 new Shop Weapons, 6 folded Relics, 20 new Relics, 15 Global Signatures
 *    (own hero unlocked Run 1 & guaranteed Shop 2; 0.5× global cameos) (B11-B14)
 */
import { LAB_CHEST_BADGE, LAB_SUPERNOVA_BADGE } from './combo';
import { addGains, gainsBetween, growthBetween, raisedNow } from './growth';
import { LAB_LANE_CARDS, labWeaponBullets } from './itemBullets';
import { ITEM } from './itemNumbers';
import { BONE_DICE_HEARTS, canPayHearts, heartPrice, LAB_LANE_GIFTS, LAB_PRICES, payHearts, setPays, type LabPrice, type PricedLane } from './prices';
import { dealtBy } from './credit';
import { giverOf, replaceStepDamageText, storyOf, whoIs, type StoryPart } from './story';
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shading, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import {
  getLabFighterPassive,
  getLabEnemySquad,
  LAB_ATTR_MAP,
  LAB_ATTRIBUTES,
  LAB_CRIMSON_DARE_MAP,
  LAB_PRESETS,
  LAB_RELIC_MAP,
  LAB_RELICS,
  LAB_SHOP_CRAFT_MAP,
  LAB_SHOP_CRAFTS,
  LAB_WEAPON_MAP,
  LAB_WEAPONS,
  pickAlienForFloor,
  pickBossForRun,
} from './catalog';
import { GLEAM_WARMUP_COINS } from './gleam';
import { activeTraitMultiplier, generateRunTraitPlan, labDifficulty, labEnemyFor } from './difficulty';
import {
  fitsLabHero as fitsLabHeroRule,
  foxFastWindowMs,
  getMirrorSlot,
  HERO,
  HERO_CAIRN_SLOT,
  HERO_FAST_MS,
  heroSetWorth,
  LAB_STARTING_HINTS,
  NEUTRAL_SIM_FIGHTER,
  onHareBeat,
  tabbyBloodDamageMult,
} from './heroRules';
import {
  isSignatureUnlockedForHero,
  LAB_SIGNATURE_CAMEO_WEIGHT,
  LAB_SIGNATURE_ITEM,
  LAB_SIGNATURE_SET,
  LAB_SIGNATURE_SHOP_FLOOR,
} from './signatures';
import {
  atLv,
  clampWeaponLevel,
  computeWeaponUpgradeOfferPrice,
  MAX_WEAPON_LEVEL,
  WEAPON_UPGRADE_PRICE_MULT,
  WEAPON_UPGRADES,
  type LabWeaponLevel,
} from './weaponUpgrades';
import {
  allValidSetsWithWilds,
  applyBoardGrowWake,
  applyBoardShrinkRescue,
  applyMirrorStampCopy,
  applyPopOffStampToSlot,
  applyShopCraftAction,
  boardSlotsFromArrays,
  boardSlotsToArrays,
  buildClonedDeckCardTemplate,
  canAddCardWithDna,
  cardSuperstarScore,
  classifyLabSetWithWilds,
  createFightDeckState,
  createInitialRunDeck,
  DECK_MIN_CARDS,
  deckCardToBoardCard,
  discardDeckCard,
  drawDeckCard,
  getDeckSummary,
  getShopCraftCost,
  insertPermanentDeckClones,
  isValidLabSetWithWilds,
  isDeckCardBoltForgeEligible,
  isDeckCardBuffEligible,
  isDeckCardPopOffStampEligible,
  isDeckCardRepaintEligible,
  isDeckCardStickyEligible,
  POP_OFF_STAMPS,
  projectCardToActiveTraits,
  resetSetReshuffles,
  resolveDeckSafeSolvency,
  shatterGlassCard,
  type LabBoardCard,
  type LabDeckState,
  type PopOffStampId,
  type ShopCraftAction,
} from './deckEngine';
import {
  createProcAccumulator,
  rollEntropyProc,
  seedProcAccumulator,
  shouldUseEntropy,
  type LabEntropyChannel,
} from './entropy';
import {
  applyEnemyDamageFilter,
  applyEnemyOnMistake,
  applyEnemyOnSetResolved,
  computeSquadBehindFloor,
  computeSquadMaxHps,
  createEnemyRuntimeState,
  foeTargetSlot,
  getActiveEnemyAbilities,
  getChronoArchitectPhase,
  keepFoeCards,
  knockOutSquadMember,
  syncSquadHpFromTotal,
  tickEnemyAbilities,
  type ChronoPhaseState,
  type EnemyEvent,
  type EnemySetContext,
  type LabEnemyRuntimeState,
} from './enemyEngine';
import {
  activateCrimsonDare,
  advanceBigBrainChallenges,
  applyClockworkSnareRetriggersToDeckState,
  armBombedChestDare,
  canUseHintWithDare,
  completeCrimsonDaresOnFloorClear,
  createCrimsonDareRuntimeState,
  getAvailableCrimsonDares,
  getBigBrainHudPips,
  grantLabHintWithOverflow,
  resolveCrimsonDareOnMatch,
  tickCrimsonDareTimers,
  type ColorPatternKey,
  type LabCrimsonDareRuntimeState,
} from './bigBrainEngine';
import {
  appendShopActionToLog,
  appendShopRollToLog,
  cloneShopVisitLog,
  createShopVisitLog,
  finalizeShopVisitLog,
  refreshLatestRollAffordability,
} from './shopTrace';
import type {
  BoardSlotStamp,
  ChainStep,
  CrimsonDareId,
  LabAttrId,
  LabAttrMeta,
  LabCard,
  LabDeckCard,
  LabDifficultyId,
  LabEnemyAbilityId,
  LabFightState,
  LabFloorSummary,
  LabMatchOptions,
  LabMatchRecord,
  LabMatchResult,
  LabOrchardKind,
  LabPendingTreasureChest,
  LabPresetId,
  LabRarity,
  LabRelicDef,
  LabRequiredTrait,
  LabRunState,
  LabShopOffer,
  LabShopOfferKind,
  LabShopRollOfferSnapshot,
  LabShopState,
  LabShopVisitLog,
  LabTreasureChestChoice,
  LabWeaponDef,
  LabWeaponSlot,
} from './types';

// ─── Extended Runtime State Contracts (100% Backward-Compatible) ─────────────

/** Extended fight state carrying modular deck, enemy, and Crimson Dare runtimes. */
export type LabFightRuntimeState = LabFightState & {
  deckState?: LabDeckState;
  enemyRuntime?: LabEnemyRuntimeState;
  dareRuntime?: LabCrimsonDareRuntimeState;
  mirrorStampUsedThisFloor?: boolean;
  wildJokerNextDouble?: boolean;
  horizonStickyCleared?: number;
  horizonStickyDmgPct?: number;
  fullHpMatches?: number;
  firesThisFight?: number;
};

/** Extended run state carrying Crimson Dare runtime, craft use counters, cross-floor carries, and Chameleon history. */
export type LabRunRuntimeState = LabRunState & {
  dareRuntime?: LabCrimsonDareRuntimeState;
  craftRemove5Uses?: number;
  craftRetriggerPackUses?: number;
  lastChameleonPattern?: ColorPatternKey | null;
  horizonStickyCleared?: number;
  horizonStickyDmgPct?: number;
  burnedCardsCarry?: number;
};

/** Reads dedicated Greedy Chest hoard coins (decoupled from deck `bonusMoney`, with clean fallback for legacy fixtures). */
const chestCoinsOf = (card: LabCard): number => {
  const dedicated = (card as LabBoardCard).chestCoins;
  if (dedicated !== undefined) return dedicated;
  return Math.max(6, Math.round((card.chest ?? 68) * (6 / 68)));
};

const asFightRt = (fight: LabFightState): LabFightRuntimeState => fight as LabFightRuntimeState;
const asRunRt = (run: LabRunState): LabRunRuntimeState => run as LabRunRuntimeState;

/** Projects any inactive or simplified card traits onto canonical constants (`oval`, `red`, `1`, `solid`). */
const projectCardTraits = <T extends LabCard>(
  card: T,
  activeAttributes: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): T => projectCardToActiveTraits(card, activeAttributes, simplifiedTrait);

const isCardUnmatchable = (card: LabCard | undefined): boolean =>
  Boolean(!card || card.material === 'steel' || card.locked || (card.frozen ?? 0) > 0 || card.isCrystalLocked);

/** Live Mirror Splitter card: a Crystal/Frost-locked, Steel, or hazard/Brain card hides its badge, so it must never bend Lasers. */
const isMirrorSplitterCard = (card: LabCard | undefined): boolean =>
  Boolean(card?.isMirrorSplitter) && !isCardUnmatchable(card) && !isBoardHazardOrBrain(card);

/** True when a card is Wild on at least one trait (Trait Weaver). */
const hasLabWildMask = (card: LabCard | undefined): boolean =>
  Boolean(card?.wildMask && Object.values(card.wildMask).some(Boolean));

/** Live Oil Slick card: a Crystal/Frost-locked, Steel, or AoE-immune hazard/Brain card must never act as an Oil font. */
const isLiveOilCard = (card: LabCard | undefined): boolean =>
  Boolean(
    card?.stamps?.includes('oil') &&
      !isCardUnmatchable(card) &&
      !card.isTrapSpike &&
      !card.isTrapBomb &&
      !card.isBombedChest &&
      !card.isBrainCard
  );

/** Live Proximity Mine / Powder card: a Crystal/Frost-locked, Steel, or AoE-immune hazard/Brain card must never detonate or count as a live Mark. */
const isLiveMineCard = (card: LabCard | undefined): boolean =>
  Boolean(
    card?.stamps?.includes('powder') &&
      !isCardUnmatchable(card) &&
      !card.isTrapSpike &&
      !card.isTrapBomb &&
      !card.isBombedChest &&
      !card.isBrainCard
  );

/** Silver Bullet (`silver-bullet`) tier multiplier applied consistently across matches, reactive wipes, and Money Cannon. */
const foeTierDamageMult = (
  run: Pick<LabRunState, 'relics'>,
  fight: Pick<LabFightState, 'enemy'>
): number => {
  const sb = relicCount(run, 'silver-bullet');
  if (sb <= 0) return 1;
  return fight.enemy.isElite || fight.enemy.isBoss
    ? 1 + 0.25 * sb
    : Math.pow(1 - (LAB_PRICES['relic:silver-bullet']?.pct ?? 15) / 100, sb);
};

const cloneDareRuntime = (
  rt: LabCrimsonDareRuntimeState | undefined
): LabCrimsonDareRuntimeState | undefined =>
  rt
    ? {
        ...rt,
        bombedChest: rt.bombedChest ? { ...rt.bombedChest } : null,
        lethalTrap: rt.lethalTrap ? { ...rt.lethalTrap } : null,
        armedLethalDares: [...rt.armedLethalDares],
        defusedLethalDares: [...rt.defusedLethalDares],
      }
    : undefined;

export const weaponStepName = (run: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'>, weaponId: string): string => {
  const def = LAB_WEAPON_MAP.get(weaponId);
  const branch = getLabWeaponEvoBranch(run, weaponId);
  if (branch === 'A') return def?.evolutionA.name ?? def?.name ?? weaponId;
  if (branch === 'B') return def?.evolutionB.name ?? def?.name ?? weaponId;
  return def?.name ?? weaponId;
};

const TRAIT_DISPLAY_NAME: Readonly<Record<AttributeName, string>> = {
  shape: 'Shape',
  color: 'Color',
  number: 'Count',
  shading: 'Shading',
  background: 'Background',
};

/** Canonical presentation metadata for all 8 Big-Brain Challenge relics (delegated to `advanceBigBrainChallenges`). */
const BIG_BRAIN_RELIC_STEP_META: Readonly<Record<string, { kind: ChainStep['kind']; icon: IconName; accent: string; attr: LabAttrId }>> = {
  'ascending-ladder': { kind: 'prism', icon: 'delapouite/upgrade', accent: '#4F46E5', attr: 'prism' },
  'color-waltz': { kind: 'rainbow', icon: 'lorc/rainbow-star', accent: '#C026D3', attr: 'rainbow' },
  'shape-carousel': { kind: 'prism', icon: 'delapouite/direction-signs', accent: '#0891B2', attr: 'prism' },
  'count-cadence': { kind: 'echo', icon: 'delapouite/pendulum-swing', accent: '#0F766E', attr: 'echo' },
  'five-star-genius': { kind: 'prism', icon: 'lorc/flat-star', accent: '#7C3AED', attr: 'prism' },
  'clean-floor': { kind: 'prism', icon: 'lorc/checked-shield', accent: '#15803D', attr: 'prism' },
  'chameleon-crown': { kind: 'rainbow', icon: 'delapouite/keystone-crown', accent: '#C026D3', attr: 'rainbow' },
};

// ─── Core Engine Constants ───────────────────────────────────────────────────

export const LAB_GRID_COLS = 3;
export const LAB_MAX_WEAPONS: number = HERO.defaultMaxWeapons;
export const LAB_MAX_BOARD = 18;
export const LAB_MIN_BOARD = 6;
/** Coins earned for each +5% of the four "coins to power" items. One number for all four. */
const LAB_COINS_PER_BOOST = 60;
const LIGHTNING_TAIL_ECHO = 20;
/** Coins held for each +1 damage of the Heavy Purse. */
const LAB_PURSE_COINS_PER_DAMAGE = 4;
/** Damage that a spot upgrade puts on a place of the board, for the whole climb. */
export const LAB_SPOT_UPGRADE = ITEM.tileAnvil.damage;
export const LAB_FINAL_FLOOR = 6;
export const LAB_BASE_MATCH_DAMAGE = 12;

/** Lossless chain step cap: steps beyond 250 fold 100% of damage & coins into 1 CHAIN SUPERNOVA! beat (Bug B1). */
export const LAB_MAX_CHAIN_STEPS = 250;
/** Maximum sequential fresh-card waves per primary proc stream before >900% folds 1:1 into overchargeMult. */
export const LAB_MAX_PRIMARY_SEQ_WAVES = 9;
/** Maximum micro-refills executed inside a single Set (waves past #10 still deal 100% damage on live cards). */
export const LAB_MAX_MICRO_REFILLS_PER_SET = 10;
/** Maximum deck reshuffles inside a single Set (termination invariant). */
export const LAB_MAX_DECK_RESHUFFLES_PER_SET = 2;
/** Maximum retrigger replays per Set (Wave 0 + up to 4 replays = 5 passes total). */
export const LAB_MAX_RETRIGGER_REPLAYS = 4;
/** Maximum hop depth for chained FIFO AoE triggers (prevents infinite converter cycles). */
export const LAB_MAX_WAVE_HOP_DEPTH = 10;
/** Maximum Echo chain depth (base 2, 3 with Chain Reaction, absolute safety 4). */
export const LAB_MAX_ECHO_DEPTH = 2;
export const LAB_ABSOLUTE_MAX_ECHO_DEPTH = 4;

export const LAB_MAX_ACTIVE_LINKS = 6;
export const LAB_FAST_MATCH_MS = HERO_FAST_MS;
export const LAB_MAX_RETRIES = 2;
export const LAB_MAX_CLOCK_GAIN_MS = 15_000;
export const LAB_MIN_DECK_SIZE = DECK_MIN_CARDS;
export const LAB_BASE_HIDDEN_CHEST_PCT = 33;
export const LAB_MAX_HIDDEN_CHEST_PCT = 85;

/** @deprecated Evolutions are earned via Species-Wide Mastery or Elite Forge Sparks (0 coin cost). */
export const LAB_EVOLVE_SHOP_COST = 32;
export const LAB_SLOT_FORGE_COST = 20;
export const LAB_LINK_FORGE_COST = 24;
export const LAB_MAX_SHIELDS = 8;

/** Escalating paid Shop reroll ladder (Bug B10: deleted undocumented `clearedAll` free reroll!). */
export const LAB_REROLL_LADDER = [5, 10, 15, 25, 40, 60, 90] as const;

const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;
const SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

/** Relics that grant Max Hearts — excluded from Orange Tabby's Blood Shop to prevent infinite heart loops! */
const MAX_HEART_GRANTING_RELICS: ReadonlySet<string> = new Set([
  'immortal-bloom',
]);

/** Relics that add +1 extra active board trait on floors under 4 traits. */
export const SHADING_ENABLING_RELIC_IDS: ReadonlySet<string> = new Set([
  'prism-veil',
  'obsidian-seal',
  'stripe-loom',
  'chalk-etcher',
  'ink-spectrum',
  'chalk-stencil',
]);

/** Maps all 36 Summit Peak weapons (plus 6 folded legacy IDs) to audio voices (`src/audio/voices.ts`). */
export const LAB_VOICE_MAP: Readonly<Record<string, string>> = {
  'link-stone': 'connector',
  'blast-powder': 'blast-powder',
  'mirror-shard': 'mirror-shard',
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
  'keen-dagger': 'glass-sword',
  'crossbow-sight': 'bounty-poster',
  'sniper-lens': 'mirror-shard',
  understudy: 'understudy',
  'wild-card': 'wild-card',
  'bowling-ball': 'bowling-ball',
  'card-lasso': 'card-lasso',
  'twin-seed': 'twin-seed',
  'golden-goose': 'golden-goose',
  snowball: 'snowball',
  'clone-mirror': 'twin-seed',
  'world-brush': 'paint-roller',
  // 4 new Master Plan v3 Shop-Discovery Weapons
  'proximity-mine': 'proximity-mine',
  'mirror-splitter': 'mirror-splitter',
  'oil-canister': 'oil-canister',
  'bonsai-sapling': 'bonsai-sapling',
  // 6 folded legacy weapon IDs kept for audio cue compatibility
  'clarity-lens': 'clarity-lens',
  'glass-lance': 'prismatic-ray',
  'heart-siphon': 'life-vessel',
  'bingo-card': 'bingo-card',
  'prism-veil': 'clarity-lens',
};

// ─── Hidden Chest Odds & Shading Helpers ─────────────────────────────────────

export const computeLabHiddenChestChancePct = (
  luck: number,
  run?: Pick<LabRunState, 'relics'> | null
): number => {
  if (run && relicCount(run, 'dread-banner') > 0) return 100;
  const mapBonus = run ? relicCount(run, 'treasure-map') * 25 : 0;
  const base = Math.min(LAB_MAX_HIDDEN_CHEST_PCT, Math.round(LAB_BASE_HIDDEN_CHEST_PCT + Math.max(0, luck) * 0.6));
  return mapBonus > 0 ? Math.min(100, base + mapBonus) : base;
};

export const hasLabShadingEnabler = (
  run: Pick<LabRunState, 'weapons' | 'relics'> & {
    weaponSlots?: readonly LabWeaponSlot[];
    floor?: number;
    prismVeilNextFloor?: number;
  },
  floor?: number
): boolean => {
  const owns =
    hasLabWeapon(run, 'prism-veil') || run.relics.some(rid => SHADING_ENABLING_RELIC_IDS.has(rid));
  if (!owns) return false;
  if (run.prismVeilNextFloor !== undefined) {
    const checkFloor = floor ?? run.floor;
    if (checkFloor === undefined) return run.prismVeilNextFloor > 0;
    return run.prismVeilNextFloor > 0 && run.prismVeilNextFloor === checkFloor;
  }
  return true;
};

/** The traits a floor counts: the foe's, plus 1 extra missing trait when your gear adds one. */
const EXTRA_TRAIT_ORDER: readonly AttributeName[] = ['number', 'shape', 'color', 'shading'];
export const resolveFloorBaseAttributes = (
  run: Pick<LabRunState, 'weapons' | 'relics'> & {
    weaponSlots?: readonly LabWeaponSlot[];
    floor?: number;
    prismVeilNextFloor?: number;
  },
  enemyTraits: readonly AttributeName[],
  floor?: number
): AttributeName[] => {
  const out = [...enemyTraits];
  if (hasLabShadingEnabler(run, floor)) {
    const nextTrait = EXTRA_TRAIT_ORDER.find(tr => !out.includes(tr));
    if (nextTrait) out.push(nextTrait);
  }
  return out;
};

const normalizeRequiredTrait = (t?: LabRequiredTrait): AttributeName | null => {
  if (!t) return null;
  return t === 'count' ? 'number' : t;
};

// ─── Deterministic PRNG & Deck Helpers ───────────────────────────────────────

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

/** Build the canonical 81-card full-DNA run deck via `deckEngine.ts`. */
const createInitialLabDeck = (rng: () => number): LabDeckCard[] => createInitialRunDeck(rng);

// ─── Weapon Belt, Duplicate Stacking, Mastery, 2-Way Evos & Unions ───────────

/** Dynamic belt capacity: Panda = 3, Bandit Raccoon = 9, all other heroes = 6. */
export const maxLabWeaponsFor = (run: Pick<LabRunState, 'fighter' | 'maxWeapons'>): number =>
  run.maxWeapons ?? getLabFighterPassive(run.fighter).maxWeapons ?? LAB_MAX_WEAPONS;

/** Reads the canonical upgrade level (`1..5`) of an owned weapon from `weaponLevels` / `weaponSlots`. */
export const getLabWeaponLevel = (
  run: Pick<LabRunState, 'weapons'> & {
    weaponLevels?: Record<string, LabWeaponLevel>;
    weaponSlots?: readonly LabWeaponSlot[];
  },
  id: string
): LabWeaponLevel => {
  const fromMap = run.weaponLevels?.[id];
  const slot = run.weaponSlots?.find(s => s.id === id);
  if (fromMap !== undefined || slot?.level !== undefined) {
    return clampWeaponLevel(Math.max(fromMap ?? 1, slot?.level ?? 1));
  }
  let dupes = 0;
  for (let i = 0; i < run.weapons.length; i++) if (run.weapons[i] === id) dupes += 1;
  return clampWeaponLevel(Math.max(1, dupes));
};

/** Ensures a run has concrete, deduplicated `LabWeaponSlot[]` synced with `weapons`, `weaponLevels` & `evolvedBranches`. */
export const normalizeWeaponSlots = (
  run: Pick<LabRunState, 'weapons' | 'weaponSlots' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponLevels'>
): LabWeaponSlot[] => {
  const existing = run.weaponSlots;
  const seen = new Set<string>();
  const out: LabWeaponSlot[] = [];
  if (existing && existing.length > 0 && existing.length === run.weapons.length && existing.every((s, idx) => s.id === run.weapons[idx])) {
    for (const s of existing) {
      if (seen.has(s.id)) {
        const prev = out.find(o => o.id === s.id);
        if (prev) prev.level = clampWeaponLevel((prev.level ?? 1) + (s.level ?? 1));
        continue;
      }
      seen.add(s.id);
      const branch = run.evolvedBranches?.[s.id] ?? (run.evolvedWeapons.includes(s.id) ? (s.evolvedBranch ?? 'A') : undefined);
      const level = clampWeaponLevel(Math.max(run.weaponLevels?.[s.id] ?? 1, s.level ?? 1));
      out.push({ uid: s.uid, id: s.id, level, ...(branch ? { evolvedBranch: branch } : {}) });
    }
    return out;
  }
  for (let idx = 0; idx < run.weapons.length; idx++) {
    const id = run.weapons[idx];
    if (seen.has(id)) {
      const prev = out.find(o => o.id === id);
      if (prev) prev.level = clampWeaponLevel((prev.level ?? 1) + 1);
      continue;
    }
    seen.add(id);
    const branch = run.evolvedBranches?.[id] ?? (run.evolvedWeapons.includes(id) ? 'A' : undefined);
    const level = clampWeaponLevel(run.weaponLevels?.[id] ?? 1);
    out.push({ uid: `slot-${out.length}-${id}`, id, level, ...(branch ? { evolvedBranch: branch } : {}) });
  }
  return out;
};

/** Ensure `weaponSlots` stays synchronized with `weapons` even if tests construct `weapons` directly. */
const syncWeaponSlots = (
  run: Pick<LabRunState, 'weapons' | 'weaponSlots' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponLevels'>
): LabWeaponSlot[] => normalizeWeaponSlots(run);

const syncWeaponLevelsMap = (slots: readonly LabWeaponSlot[]): Record<string, LabWeaponLevel> => {
  const out: Record<string, LabWeaponLevel> = {};
  for (const s of slots) out[s.id] = clampWeaponLevel(s.level ?? 1);
  return out;
};

export const hasLabWeapon = (
  run: Pick<LabRunState, 'weapons'> & { weaponSlots?: readonly LabWeaponSlot[] },
  id: string
): boolean => run.weapons.includes(id);

export const canUpgradeLabWeapon = (
  run: Pick<LabRunState, 'weapons' | 'weaponLevels' | 'weaponSlots'>,
  id: string
): boolean => hasLabWeapon(run, id) && getLabWeaponLevel(run, id) < MAX_WEAPON_LEVEL;

export const getLabWeaponEvoBranch = (
  run: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'>,
  id: string
): 'A' | 'B' | null => {
  if (run.evolvedBranches?.[id]) return run.evolvedBranches[id];
  return run.evolvedWeapons.includes(id) ? 'A' : null;
};

export const isLabWeaponEvolved = (
  run: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'>,
  id: string
): boolean => getLabWeaponEvoBranch(run, id) !== null;

/** Legacy export preserved as false: evolutions unlock ONLY via Elite Sparks (F3/F5) & Master's Anvil! */
export const isLabWeaponMastered = (
  _run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'weaponMastery'>,
  _weaponId: string
): boolean => false;

const isPureUnderstudySlot = (slot: LabWeaponSlot): boolean => slot.id === 'understudy';

const understudyTargetsForSlot = (
  slots: readonly LabWeaponSlot[],
  idx: number,
  branch: 'A' | 'B' | null
): string[] => {
  const slot = slots[idx];
  if (!slot || slot.id !== 'understudy') return [];
  const lv = clampWeaponLevel(slot.level ?? 1);
  const u = WEAPON_UPGRADES.understudy;
  const out: string[] = [];

  const pushTargetSlot = (target: LabWeaponSlot | undefined, repeats: number) => {
    if (!target || target.id === 'understudy') return;
    for (let r = 0; r < repeats; r++) out.push(target.id);
  };

  let leftTarget: LabWeaponSlot | undefined;
  for (let j = idx - 1; j >= 0; j--) {
    if (!isPureUnderstudySlot(slots[j])) {
      leftTarget = slots[j];
      break;
    }
  }
  const leftRepeats = branch === 'B' ? atLv(u.evoBCopies, lv) : branch === 'A' ? atLv(u.evoACopies, lv) : atLv(u.copies, lv);
  pushTargetSlot(leftTarget, leftRepeats);

  if (branch === 'A') {
    let rightTarget: LabWeaponSlot | undefined;
    for (let j = idx + 1; j < slots.length; j++) {
      if (!isPureUnderstudySlot(slots[j])) {
        rightTarget = slots[j];
        break;
      }
    }
    pushTargetSlot(rightTarget, atLv(u.evoACopies, lv));
  }
  return out;
};

/** Returns weapon ID(s) mirrored by Understudy on the ordered weapon belt (respects Understudy's Lv 1–5 & Evo A/B). */
export const getUnderstudyTargets = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponLevels'> & { weaponSlots?: LabWeaponSlot[] }
): string[] => {
  const slots = syncWeaponSlots(run);
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const out: string[] = [];
  for (let idx = 0; idx < slots.length; idx++) {
    out.push(...understudyTargetsForSlot(slots, idx, branch));
  }
  return out;
};

/** Belt slot indices currently copied by any Understudy slot (shared by `LabBuildDrawer`; skips Pure Optics Rig paused targets). */
export const understudyCopiedSlotIndices = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponLevels'> & {
    weaponSlots?: LabWeaponSlot[];
    relics?: readonly string[];
  }
): Set<number> => {
  const slots = syncWeaponSlots(run);
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const opticsLocked = Boolean(run.relics?.includes('pure-optics-rig'));
  const isTargetPaused = (sl: LabWeaponSlot) => opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(sl.id);
  const copied = new Set<number>();
  for (let idx = 0; idx < slots.length; idx++) {
    const sl = slots[idx];
    if (sl.id !== 'understudy') continue;
    const slotBranch = sl.evolvedBranch ?? branch;
    for (let j = idx - 1; j >= 0; j--) {
      if (!isPureUnderstudySlot(slots[j])) {
        if (!isTargetPaused(slots[j])) copied.add(j);
        break;
      }
    }
    if (slotBranch === 'A') {
      for (let j = idx + 1; j < slots.length; j++) {
        if (!isPureUnderstudySlot(slots[j])) {
          if (!isTargetPaused(slots[j])) copied.add(j);
          break;
        }
      }
    }
  }
  return copied;
};

/** Distinct weapon IDs currently equipped on the belt that are not yet evolved (Pure Optics Rig's fully paused weapons never count). */
export const unevolvedOwnedWeaponIds = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots' | 'weaponLevels'> &
    Partial<Pick<LabRunState, 'relics'>>
): string[] => {
  const out: string[] = [];
  const seen = new Set<string>();
  const opticsLocked = Boolean(run.relics?.includes('pure-optics-rig'));
  for (const sl of syncWeaponSlots(run)) {
    if (seen.has(sl.id) || run.evolvedWeapons.includes(sl.id)) continue;
    if (opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(sl.id)) continue;
    seen.add(sl.id);
    out.push(sl.id);
  }
  return out;
};

/** How many effective copies of `weaponId` come from original belt slots vs Understudy mirrors (incl. Iron Bamboo). */
const understudyCopySplit = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots' | 'weaponLevels'>,
  weaponId: string
): { origCopies: number; understudyCopies: number } => {
  if (weaponId === 'understudy') {
    return { origCopies: effectivePassiveWeaponCount(run, weaponId), understudyCopies: 0 };
  }
  const slots = syncWeaponSlots(run);
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const bambooCount = relicCount(run, 'iron-bamboo');
  const bambooLimit = Math.min(2, slots.length);
  let origCopies = 0;
  let understudyCopies = 0;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const slotMult = 1 + (i < bambooLimit ? bambooCount : 0);
    if (s.id === weaponId) origCopies += slotMult;
    if (s.id === 'understudy') {
      for (const target of understudyTargetsForSlot(slots, i, branch)) {
        if (target === weaponId) understudyCopies += slotMult;
      }
    }
  }
  return { origCopies, understudyCopies };
};

/**
 * Total active trigger instances of a unique weapon on the belt:
 *  - `1` if owned on belt (`0` if not owned; upgrades scale the weapon's own Lv 1–5 stats directly!)
 *  - Adds Understudy mirrors (scaled by Understudy's Lv 1–5 & Evo A/B)
 */
export const labWeaponCount = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots' | 'weaponLevels'>,
  id: string
): number => {
  let count = 0;
  let hasUnderstudy = false;
  for (let i = 0; i < run.weapons.length; i++) {
    const slotId = run.weapons[i];
    if (slotId === id) count = 1;
    if (slotId === 'understudy') hasUnderstudy = true;
  }
  if (id === 'understudy' || !hasUnderstudy) return count;
  for (const target of getUnderstudyTargets(run)) {
    if (target === id) count += 1;
  }
  return count;
};

/** Extra weapon triggers granted by Iron Bamboo across the first 2 belt slots (honors Understudy!). */
const ironBambooExtraCopies = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots' | 'weaponLevels'>,
  weaponId: string
): number => {
  const bambooCount = relicCount(run, 'iron-bamboo');
  if (bambooCount <= 0) return 0;
  const slots = syncWeaponSlots(run);
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const limit = Math.min(2, slots.length);
  let bonus = 0;
  for (let i = 0; i < limit; i++) {
    const s = slots[i];
    if (s.id === weaponId) bonus += 1;
    if (weaponId !== 'understudy' && s.id === 'understudy') {
      for (const t of understudyTargetsForSlot(slots, i, branch)) {
        if (t === weaponId) bonus += 1;
      }
    }
  }
  return bonus * bambooCount;
};

/** Effective passive trigger multiplier for a weapon (base 1 + Understudy mirrors + Iron Bamboo on slots 0–1). */
const effectivePassiveWeaponCount = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots' | 'weaponLevels'>,
  weaponId: string
): number => {
  const base = labWeaponCount(run, weaponId);
  if (base <= 0) return 0;
  return base + ironBambooExtraCopies(run, weaponId);
};

/**
 * Total trigger multiplier for a weapon during a Set, composing:
 *  - Base owned copy + Understudy mirrors (`labWeaponCount`)
 *  - Iron Bamboo (first 2 belt weapons fire twice, including Understudy!)
 *  - Sly Fox's quick Sets (`HERO.foxWeaponRepeats`)
 *  - Fourth Beat (every 4th Set fires every weapon 3×!)
 *  - March Hare 3rd-Set Salvo (3×) & Monkey Full Wing Mirror (2×)
 */
const effectiveWeaponTriggers = (
  run: LabRunState,
  weaponId: string,
  opts: { isFoxFast: boolean; isFourthBeat: boolean; isHareSalvo?: boolean; isMonkeyFullMirror?: boolean }
): number => {
  const copies = effectivePassiveWeaponCount(run, weaponId);
  if (copies <= 0) return 0;
  const repeatMult =
    (opts.isFoxFast ? HERO.foxWeaponRepeats : 1) *
    (opts.isFourthBeat ? 3 : 1) *
    (opts.isHareSalvo ? HERO.hareSalvoReplays : 1) *
    (opts.isMonkeyFullMirror ? 2 : 1);
  return copies * repeatMult;
};

/** Pure belt reordering helper keeping `weapons`, `weaponSlots`, and `weaponLevels` synchronized. */
export const reorderLabWeapon = (run: LabRunState, fromIdx: number, toIdx: number): LabRunState => {
  const nextSlots = syncWeaponSlots(run);
  if (
    fromIdx === toIdx ||
    fromIdx < 0 ||
    toIdx < 0 ||
    fromIdx >= nextSlots.length ||
    toIdx >= nextSlots.length
  ) {
    return run;
  }
  const [movedSlot] = nextSlots.splice(fromIdx, 1);
  nextSlots.splice(toIdx, 0, movedSlot);
  const nextWeapons = nextSlots.map(s => s.id);
  const reorderLog = run.stats.activeShopLog
    ? appendShopActionToLog(
        run.stats.activeShopLog,
        { type: 'reorder', from: fromIdx, to: toIdx },
        { coins: run.coins, hearts: run.hearts, maxHearts: run.maxHearts }
      )
    : undefined;
  return {
    ...run,
    weapons: nextWeapons,
    weaponSlots: nextSlots,
    weaponLevels: syncWeaponLevelsMap(nextSlots),
    ...(reorderLog ? { stats: { ...run.stats, activeShopLog: reorderLog } } : {}),
  };
};

/** Pure helper to add a new weapon or upgrade an existing weapon's level in place (`1..5`). */
const applyWeaponGainOrUpgrade = (
  run: Pick<LabRunState, 'weapons' | 'weaponSlots' | 'weaponLevels' | 'evolvedWeapons' | 'evolvedBranches'>,
  weaponId: string,
  deltaLevels = 1,
  uidSuffix = ''
): { weapons: string[]; weaponSlots: LabWeaponSlot[]; weaponLevels: Record<string, LabWeaponLevel>; newLevel: LabWeaponLevel; wasUpgrade: boolean } => {
  const slots = syncWeaponSlots(run);
  const idx = slots.findIndex(s => s.id === weaponId);
  if (idx >= 0) {
    const curLv = clampWeaponLevel(slots[idx].level ?? run.weaponLevels?.[weaponId] ?? 1);
    const nextLv = clampWeaponLevel(curLv + deltaLevels);
    const nextSlots = slots.map((s, i) => (i === idx ? { ...s, level: nextLv } : s));
    return {
      weapons: nextSlots.map(s => s.id),
      weaponSlots: nextSlots,
      weaponLevels: syncWeaponLevelsMap(nextSlots),
      newLevel: nextLv,
      wasUpgrade: true,
    };
  }
  const initLv = clampWeaponLevel(deltaLevels);
  const branch = getLabWeaponEvoBranch(run, weaponId) ?? undefined;
  const nextSlots: LabWeaponSlot[] = [
    ...slots,
    {
      uid: `ws-${slots.length}-${weaponId}${uidSuffix}`,
      id: weaponId,
      level: initLv,
      ...(branch ? { evolvedBranch: branch } : {}),
    },
  ];
  return {
    weapons: nextSlots.map(s => s.id),
    weaponSlots: nextSlots,
    weaponLevels: syncWeaponLevelsMap(nextSlots),
    newLevel: initLv,
    wasUpgrade: false,
  };
};

// ─── Relic & Card Predicates (Including Folded Relics & Orchard Immunity) ────

export const relicCount = (run: Pick<LabRunState, 'relics'>, id: string): number => {
  let count = 0;
  for (let i = 0; i < run.relics.length; i++) if (run.relics[i] === id) count += 1;
  return count;
};

interface PaidPrice {
  ref: string;
  price: LabPrice;
  copies: number;
}

/** The prices this build pays (`prices.ts`). Upgrading a weapon NEVER worsens its downside; evolving pays it off for good. */
const pricesPaid = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'> &
    Partial<Pick<LabRunState, 'attrs'>>
): PaidPrice[] => {
  const paid = new Map<string, PaidPrice>();
  const pay = (ref: string, copies: number) => {
    const price = LAB_PRICES[ref];
    if (!price || copies <= 0) return;
    const known = paid.get(ref);
    if (known) known.copies += copies;
    else paid.set(ref, { ref, price, copies });
  };
  // A fully paused item (Pure Optics Rig) pays no price: it does nothing, so it costs nothing.
  // Partially active relics (Crit Shrapnel, Avalanche Peak, banked Smelter's Echo, active Tar Detonator) STILL pay their prices!
  const opticsLocked = run.relics.includes('pure-optics-rig');
  for (const id of new Set(run.weapons)) {
    if (opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(id)) continue;
    if (LAB_PRICES[`weapon:${id}`] && !getLabWeaponEvoBranch(run, id)) pay(`weapon:${id}`, 1);
  }
  for (const id of run.relics) {
    if (opticsLocked && isRelicFullyPausedByPureOptics(run, id)) continue;
    pay(`relic:${id}`, 1);
  }
  return [...paid.values()];
};

const priceMult = ({ price, copies }: PaidPrice): number => Math.pow(1 - price.pct / 100, copies);

/** Promoted combo relics whose effect introduces a damage/board lane beyond base relic tags. */
export const LAB_UNION_GRANTED_LANES: Readonly<Record<string, readonly LabAttrId[]>> = {
  'union-avalanche-peak': ['blast'],
  'union-accordion-grid': ['slot_power'],
  'union-mural-master': ['slot_power'],
  'union-painted-pinata': ['holo'],
  'union-gilded-dragon': ['holo'],
  'union-gilded-canvas': ['coins'],
};

/** How many active weapons (including evolved branches) and items (including promoted union relics) of this build say Blast (or Laser...). */
export const laneCardCount = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'weaponSlots'> &
    Partial<Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches' | 'attrs'>>,
  lane: PricedLane
): number => {
  const says = LAB_LANE_CARDS[lane];
  const opticsLocked = run.relics.includes('pure-optics-rig');
  let n = 0;
  for (const id of new Set(run.weapons)) {
    if (opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(id)) continue;
    const slotBranch = run.weaponSlots?.find(s => s.id === id)?.evolvedBranch;
    const branch = slotBranch ?? (run.evolvedWeapons?.includes(id) ? (run.evolvedBranches?.[id] ?? 'A') : undefined);
    if ((branch && says.has(`weapon:${id}:${branch}`)) || says.has(`weapon:${id}`)) n += 1;
  }
  for (const id of run.relics) {
    if (opticsLocked && isRelicFullyPausedByPureOptics(run, id)) continue;
    if (says.has(`relic:${id}`) || (LAB_UNION_GRANTED_LANES[id]?.includes(lane as LabAttrId) ?? false)) n += 1;
  }
  return n;
};

/** What one kind of effect gains and loses, and by whom. */
const laneWorth = (
  run: Pick<LabRunState, 'relics' | 'weapons' | 'weaponSlots'> & Partial<Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'>>,
  paid: readonly PaidPrice[],
  lane: PricedLane
): { mult: number; parts: StoryPart[] } => {
  const parts: StoryPart[] = [];
  for (const ref in LAB_LANE_GIFTS) {
    const gift = LAB_LANE_GIFTS[ref].find(g => g.lane === lane);
    const copies = gift ? relicCount(run, ref.slice('relic:'.length)) : 0;
    if (gift && copies > 0) parts.push({ ref, mult: 1 + (copies * gift.pct * (gift.each ? laneCardCount(run, lane) : 1)) / 100 });
  }
  for (const p of paid) if (p.price.kind === 'lane' && p.price.lane === lane) parts.push({ ref: p.ref, mult: priceMult(p) });
  return { mult: parts.reduce((m, p) => m * (p.mult ?? 1), 1), parts };
};

/** Supports the 6 retired weapons now promoted to Relics (still reads legacy `weapons` if a test puts them there). */
const ownedGearCount = (run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>, id: string): number =>
  relicCount(run, id) + labWeaponCount(run, id);

export const isLabCardMarked = (card: LabCard): boolean =>
  Boolean(
    (!isCardUnmatchable(card) && (card.marked || card.magnet || card.bounty)) ||
      card.chest ||
      isLiveMineCard(card)
  );

/** Hazards that must never be stamped as Twins or popped by Twin Seed. */
const isTwinHazard = (card: LabCard | undefined): boolean =>
  Boolean(!card || card.isTrapSpike || card.isCursedChest || card.isBombedChest || card.isTrapBomb);

/** Unified mid-fight board hazard/Boss-Brain exclusion shared across Links, Sticky, Oil, Mine, Mirror, Paint, Holo, Gold & Piñata stampers. */
const isBoardHazardOrBrain = (card: LabCard | undefined): boolean =>
  Boolean(!card || isTwinHazard(card) || card.isBrainCard);

/** A bolt the player can SEE and match: Shape-Wilds render as a Star (hidden squiggle DNA), Full Wilds show no shape. */
const isVisibleBoltCard = (c: LabCard | undefined): boolean =>
  Boolean(c && c.shape === 'squiggle' && !c.isWild && !c.wildMask?.shape && !isCardUnmatchable(c));

/** Board cards a mid-fight Holo stamper may shine (never Orchards, Steel, unmatchables, hazards/Brains, or cards already Holo). */
const canStampBoardHolo = (card: LabCard | undefined): boolean =>
  Boolean(
    card &&
      !isSlotOrchard(card) &&
      card.material !== 'steel' &&
      !isCardUnmatchable(card) &&
      !isBoardHazardOrBrain(card) &&
      !card.holo
  );

/** Board cards a mid-fight Gold stamper may gild (never Orchards, Steel, Glass, Gold, unmatchables, or hazards/Brains). */
const canStampBoardGold = (card: LabCard | undefined): boolean =>
  Boolean(
    card &&
      !isSlotOrchard(card) &&
      card.material !== 'steel' &&
      card.material !== 'gold' &&
      card.material !== 'glass' &&
      !isCardUnmatchable(card) &&
      !isBoardHazardOrBrain(card)
  );

/** Cards that may safely receive opening/mid-fight Sticky stamps (never Orchards, Steel, unmatchables, or hazards/Brains!). */
const canStampStickyCard = (card: LabCard | undefined): boolean =>
  Boolean(
    card &&
      !isSlotOrchard(card) &&
      card.material !== 'steel' &&
      !isBoardHazardOrBrain(card) &&
      !isCardUnmatchable(card)
  );

/** A board card that still has Sticky coats left (Sticky craft, Horizon Monolith, Piñata). Orchards avoid these. */
const isStickyBoardCard = (card: LabCard | undefined): boolean =>
  Boolean(
    card &&
      ((card.stickyCharges ?? card.health ?? 1) > 1 ||
        card.stickyCharges === 1 ||
        card.bounty ||
        card.stamps?.includes('sticky'))
  );

/** Orchards never carry Sticky coats: strips numeric Sticky fields AND `'sticky'` stamp so a ripe crop always harvests cleanly. */
const stripOrchardSticky = (card: LabBoardCard): Pick<LabBoardCard, 'stickyCharges' | 'health' | 'stamps'> => {
  const nextStamps = card.stamps?.filter(s => s !== 'sticky');
  return {
    stickyCharges: undefined,
    health: undefined,
    stamps: nextStamps && nextStamps.length > 0 ? nextStamps : undefined,
  };
};

/** Picks the visible color of the anchor card (last tapped, falling back backwards), skipping Full Wilds & Color-Wilds whose `.color` is hidden. */
const pickVisibleCardColor = (cards: readonly LabCard[], fallback: Color = 'red'): Color => {
  const showsColor = (c: LabCard | undefined) => Boolean(c && !c.isWild && !c.wildMask?.color);
  const anchor = cards[2] ?? cards[0];
  if (showsColor(anchor)) return anchor!.color;
  for (let i = cards.length - 1; i >= 0; i--) {
    if (showsColor(cards[i])) return cards[i].color;
  }
  return anchor?.color ?? fallback;
};

/** True for all 5 manual-only Orchard toys (protected by Universal Orchard Immunity — Bug B7!). */
export const isSlotOrchard = (card: LabCard | undefined): boolean =>
  Boolean(card && (card.orchardKind || card.goldenEgg || (card.chest ?? 0) > 0));

/**
 * Universal AoE Immunity Table (Master Plan v3 §3.2 & Bug B7):
 *  - Orchard (`golden_egg`, `greedy_chest`, `bonsai`, `piggy_nest`, `chrysalis`): IMMUNE to all AoE & Wipes!
 *  - Steel Dud (`material === 'steel'`): IMMUNE to Lasers/Blasts/Fire/Bounces/Mirror; clearable by explicit Board Wipes!
 *  - Traps & Locked Crystal/Frost cards: IMMUNE to AoE clears!
 */
export const isSlotAoEImmune = (card: LabCard | undefined, isBoardWipe = false): boolean => {
  if (!card) return true;
  if (isSlotOrchard(card)) return true;
  // Armed Bomb traps & Boss Brain cards can NEVER be wiped by AoE or Board Wipes!
  if (card.isTrapBomb || card.isBrainCard) return true;
  if (card.material === 'steel') return !isBoardWipe;
  if (card.isTrapSpike || card.isCrystalLocked || card.locked) return !isBoardWipe;
  return false;
};

/** Grant +1..N Hints strictly capped at LAB_MAX_HINTS = 5 via `bigBrainEngine.ts` (overflow pays +25¢ & +10% dmg!). */
const grantLabHints = (run: LabRunState, count: number): { hintsAdded: number; overflowCoins: number; overflowDmgPct: number } => {
  const res = grantLabHintWithOverflow(run, count);
  run.hints = res.run.hints;
  run.coins = res.run.coins;
  run.attrs.totalCoinsEarned = res.run.attrs.totalCoinsEarned;
  run.attrs.bonusMatchDmgPct = res.run.attrs.bonusMatchDmgPct;
  return {
    hintsAdded: res.hintsGranted,
    overflowCoins: res.overflowCoins,
    overflowDmgPct: res.overflowDmgPct,
  };
};

/** Add time to the floor clock, strictly obeying the +15s/floor (`LAB_MAX_CLOCK_GAIN_MS`) cap without burning cap at full clock. */
const addFightClockMs = (fight: LabFightState, ms: number): number => {
  if (ms <= 0) return 0;
  const used = fight.clockGainUsedMs ?? 0;
  const capRoom = Math.max(0, LAB_MAX_CLOCK_GAIN_MS - used);
  const clockRoom = Math.max(0, fight.timerTotalMs - fight.timeLeftMs);
  const allowed = Math.min(ms, capRoom, clockRoom);
  if (allowed <= 0) return 0;
  fight.clockGainUsedMs = used + allowed;
  fight.timeLeftMs = Math.min(fight.timerTotalMs, fight.timeLeftMs + allowed);
  return allowed;
};

// ─── Wild-Safe SET Legality & Exact Subset Classifier (via `deckEngine.ts`) ──

/** Full SET legality supporting Full Wildcards (`isWild`), Single-Trait Wildcards (`wildMask`), Phantom Wild Overlays, and Steel/Locked cards. */
export const isValidLabCombination = (
  cards: readonly LabCard[],
  activeAttributes: readonly AttributeName[]
): boolean => isValidLabSetWithWilds(cards as readonly LabBoardCard[], activeAttributes);

/** Finds valid selectable Sets on the board via `deckEngine.ts` (respecting `wildMask`, Phantom Wilds, skipping Steel/Locked/Orchard/Hazards BEFORE `limit`). */
export const findValidLabSets = (
  board: readonly LabCard[],
  activeAttributes: readonly AttributeName[],
  opts?: { avoidOrchard?: boolean; avoidHazards?: boolean; limit?: number }
): LabCard[][] => {
  let excludeSlots: Set<number> | undefined;
  if (opts?.avoidOrchard || opts?.avoidHazards) {
    excludeSlots = new Set<number>();
    for (let idx = 0; idx < board.length; idx++) {
      const c = board[idx];
      if ((opts.avoidOrchard && isSlotOrchard(c)) || (opts.avoidHazards && isTwinHazard(c))) {
        excludeSlots.add(idx);
      }
    }
  }
  const triples = allValidSetsWithWilds(board as readonly LabBoardCard[], activeAttributes, { excludeSlots });
  const limit = opts?.limit ?? 64;
  return triples.slice(0, limit).map(([i, j, k]) => [board[i], board[j], board[k]]);
};

/**
 * True when at least one valid Match uses the card at `slot`. Uncapped (unlike `findValidLabSets`'
 * default `limit: 64`) and respects `simplifiedTrait`, so dense boards never report a false "no Match here".
 */
export const hasValidLabSetAtSlot = (
  board: readonly LabCard[],
  activeAttributes: readonly AttributeName[],
  slot: number,
  simplifiedTrait?: AttributeName | null
): boolean => {
  if (slot < 0 || slot >= board.length) return false;
  return allValidSetsWithWilds(board as readonly LabBoardCard[], activeAttributes, { simplifiedTrait }).some(t =>
    t.includes(slot)
  );
};

/**
 * Where Corgi's golden ball lands: the open card that is in the most Sets right now.
 * Players take the first Set they see and rarely hunt for the ball, so a ball on a dead card is a dead hero.
 */
const pickGoldenBallSlot = (
  board: readonly LabBoardCard[],
  activeAttributes: readonly AttributeName[],
  open: readonly number[],
  rng: () => number
): number | undefined => {
  const uses = new Array<number>(board.length).fill(0);
  for (const trio of allValidSetsWithWilds(board, activeAttributes)) {
    for (const slot of trio) uses[slot] += 1;
  }
  // Never park the Golden Ball on a Spike Trap or a Dare chest while a clean spot exists.
  const clean = open.filter(i => !board[i]?.isTrapSpike && !board[i]?.isCursedChest && !board[i]?.isBombedChest);
  const pool = clean.length > 0 ? clean : open;
  const most = Math.max(0, ...pool.map(i => uses[i]));
  return shuffle(pool.filter(i => uses[i] === most), rng)[0];
};

export interface LabMatchTraits {
  effectiveAttrs: AttributeName[];
  colorActive: boolean;
  shapeActive: boolean;
  numberActive: boolean;
  shadingActive: boolean;
  isRainbow: boolean;
  isAllDiffShapes: boolean;
  isAllDiffNumbers: boolean;
  isAllDiffShading: boolean;
  isAllUnique: boolean;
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
  isAllOrangeCircles: boolean;
  isAllBlueBolts: boolean;
  isAllPurpleTriangles: boolean;
  isAllSameEverything: boolean;
}

/**
 * Pure, wild-safe Set trait classifier routed directly through `deckEngine.ts:classifyLabSetWithWilds`,
 * honoring Full Wildcards, Single-Trait Wildcards (`wildMask`), Phantom Wild Overlays, and the Generous Wild Law!
 */
export const classifyLabMatch = (
  liveCards: readonly LabCard[],
  activeAttributes: readonly AttributeName[],
  simplifiedTrait?: AttributeName | null
): LabMatchTraits => {
  const c = classifyLabSetWithWilds(liveCards as readonly LabBoardCard[], activeAttributes, simplifiedTrait);
  return {
    effectiveAttrs: c.effectiveAttrs,
    colorActive: c.colorActive,
    shapeActive: c.shapeActive,
    numberActive: c.numberActive,
    shadingActive: c.shadingActive,
    isRainbow: c.isRainbow,
    isAllDiffShapes: c.isAllDiffShapes,
    isAllDiffNumbers: c.isAllDiffNumbers,
    isAllDiffShading: c.isAllDiffShading,
    isAllUnique: c.isAllUnique,
    allSameColor: c.allSameColor,
    allOrange: c.allOrange,
    allBlue: c.allBlue,
    allPurple: c.allPurple,
    allSameShape: c.allSameShape,
    allCircles: c.allCircles,
    allTriangles: c.allTriangles,
    allBolts: c.allBolts,
    allSameNumber: c.allSameNumber,
    all1s: c.all1s,
    all2s: c.all2s,
    all3s: c.all3s,
    allSameShading: c.allSameShading,
    allSolid: c.allSolid,
    allStriped: c.allStriped,
    allOutline: c.allOutline,
    isAllOrangeCircles: c.isAllOrangeCircles,
    isAllBlueBolts: c.isAllBlueBolts,
    isAllPurpleTriangles: c.isAllPurpleTriangles,
    isAllSameEverything: c.isAllSameEverything,
  };
};

export const targetLabBoardSize = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs' | 'activeDares'> & {
    weaponSlots?: readonly LabWeaponSlot[];
    weaponLevels?: Record<string, LabWeaponLevel>;
    evolvedWeapons?: readonly string[];
    evolvedBranches?: Record<string, 'A' | 'B'>;
  }
): number => {
  if (run.activeDares?.includes('tight_box_vow')) return LAB_MIN_BOARD;
  // Singularity Cube: only 6 cards on the board, whatever else is on the belt.
  if (hasLabWeapon(run, 'trash-compactor') && getLabWeaponEvoBranch(run as LabRunState, 'trash-compactor') === 'B') {
    return LAB_MIN_BOARD;
  }
  let size = 12 + run.attrs.boardSizeDelta;
  if (hasLabWeapon(run, 'field-stone')) {
    const fsLv = getLabWeaponLevel(run, 'field-stone');
    const fsAdd = getLabWeaponEvoBranch(run as LabRunState, 'field-stone') === 'A'
      ? atLv(WEAPON_UPGRADES['field-stone'].evoAExtraCards, fsLv)
      : atLv(WEAPON_UPGRADES['field-stone'].extraCards, fsLv);
    size += fsAdd;
  }
  if (hasLabWeapon(run, 'trash-compactor')) size -= 3;
  if (!run.relics.includes('pure-optics-rig')) {
    size -= relicCount(run, 'cramped-dynamite') * 3;
    size -= relicCount(run, 'unique-snowball') * 2;
  }
  const clamped = Math.max(LAB_MIN_BOARD, Math.min(LAB_MAX_BOARD, size));
  return Math.round(clamped);
};

/** Effective starting-Link ceiling: half the PERMANENT board (3 on 6-card boards, 4 on 9-card boards), at most `LAB_MAX_ACTIVE_LINKS = 6`. */
export const maxEffectiveStartingLinks = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs' | 'activeDares'> & {
    weaponSlots?: readonly LabWeaponSlot[];
    weaponLevels?: Record<string, LabWeaponLevel>;
    evolvedWeapons?: readonly string[];
    evolvedBranches?: Record<string, 'A' | 'B'>;
  }
): number => {
  // Permanent board size (a one-floor Tight Box Vow never counts): Links cap at half the board.
  const permanentBoardSize = targetLabBoardSize({
    ...run,
    activeDares: (run.activeDares ?? []).filter(d => d !== 'tight_box_vow'),
  });
  return Math.min(LAB_MAX_ACTIVE_LINKS, Math.floor(permanentBoardSize * 0.5));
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
  critPct: number;
  critMult: number;
  luckyCritPct: number;
  hearts: number;
  maxHearts: number;
  vitalityBonusDmg: number;
  bonusBaseDmg: number;
  snowballDmg: number;
  frostbiteShivDmg: number;
  goldSpawnPct: number;
  hasShading: boolean;
  coinsHeld: number;
  totalCoinsEarned: number;
  boardSize: number;
  heavyPurseBonus: number;
  procDamageMult: number;
  /** `baseDamageMult`, by who gives it. */
  damageParts: readonly StoryPart[];
  coinMult: number;
  baseDamageMult: number;
  laserDamageMult: number;
  /** `laserDamageMult`, by who gives it. */
  laserParts: readonly StoryPart[];
  blastDamageMult: number;
  /** `blastDamageMult`, by who gives it. */
  blastParts: readonly StoryPart[];
  fireDamageMult: number;
  /** `fireDamageMult`, by who gives it. */
  fireParts: readonly StoryPart[];
  bounceDamageMult: number;
  /** `bounceDamageMult`, by who gives it. */
  bounceParts: readonly StoryPart[];
  echoDamageMult: number;
  /** `echoDamageMult`, by who gives it. */
  echoParts: readonly StoryPart[];
  /** All-Bolt effect multiplier (`Storm Fanfare` `rally-horn:B` & `Storm Battery`). */
  boltEffectMult: number;
  blastDmgBonus: number;
  fireDmgBonus: number;
  laserDmgBonus: number;
  ricochetDmgBonus: number;
  extraRicochetBounces: number;
  pureOpticsLocked: boolean;
  /** Most Echoes one Match can chain (Phase D): 2, or 3 with Chain Reaction. */
  maxEchoDepth?: number;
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

/** Canonical count of upgraded cards in the player's deck (shared by Foil Collector, Shop gating, and Auto-Buy). */
export const countUpgradedDeckCards = (deck: readonly LabDeckCard[] | undefined): number => {
  if (!deck || deck.length === 0) return 0;
  let count = 0;
  for (const c of deck) {
    if (
      Boolean(c.holo) ||
      Boolean(c.marked) ||
      (c.material !== undefined && c.material !== 'paper') ||
      Boolean(c.stamps && c.stamps.length > 0) ||
      Boolean(c.wildMask && Object.keys(c.wildMask).length > 0) ||
      (c.retriggerCount ?? 0) > 0 ||
      (c.stickyCharges ?? 0) > 1 ||
      (c.bonusMoney ?? 0) > 0 ||
      (c.bonusPoints ?? 0) > 0 ||
      Boolean(c.isChrysalis) ||
      Boolean(c.isMirrorSplitter)
    ) {
      count += 1;
    }
  }
  return count;
};

export const computeLabLiveStats = (
  run: LabRunState,
  fight?: (Pick<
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
  > & Partial<Pick<LabFightState, 'enemy' | 'baseAttributes' | 'nineLivesUsedThisFight' | 'tempMatchDmgPct'>>) | null,
  opts?: { coinsEarnedSnapshot?: number }
): LabLiveStats => {
  const slotArr = fight ? fight.slotPower : run.slotPower;
  const boardSize = fight ? fight.board.length : targetLabBoardSize(run);
  const slotPowerTotal = slotArr.slice(0, boardSize).reduce((s, n) => s + Math.max(0, Math.round(n)), 0);
  const activeLinks = fight
    ? fight.connections.length
    : Math.min(LAB_MAX_ACTIVE_LINKS, Math.floor(boardSize * 0.5), run.attrs.startingLinks);
  const hasShading = fight
    ? fight.activeAttributes.includes('shading')
    : hasLabShadingEnabler(run);

  const magnetStartMarks = hasLabWeapon(run, 'magnet')
    ? effectivePassiveWeaponCount(run, 'magnet') *
      atLv(getLabWeaponEvoBranch(run, 'magnet') === 'A' ? WEAPON_UPGRADES.magnet.evoAMarks : WEAPON_UPGRADES.magnet.marks, getLabWeaponLevel(run, 'magnet'))
    : 0;
  const xbowStartMarks = hasLabWeapon(run, 'crossbow-sight')
    ? effectivePassiveWeaponCount(run, 'crossbow-sight') *
      atLv(getLabWeaponEvoBranch(run, 'crossbow-sight') === 'A' ? WEAPON_UPGRADES['crossbow-sight'].evoAMarks : WEAPON_UPGRADES['crossbow-sight'].marks, getLabWeaponLevel(run, 'crossbow-sight'))
    : 0;
  // Pure Optics Rig turns Mines off, so Proximity Mine plants no Mine cards at all.
  const mineStartMarks =
    hasLabWeapon(run, 'proximity-mine') && relicCount(run, 'pure-optics-rig') === 0
      ? effectivePassiveWeaponCount(run, 'proximity-mine') *
        atLv(getLabWeaponEvoBranch(run, 'proximity-mine') === 'A' ? WEAPON_UPGRADES['proximity-mine'].evoAMines : WEAPON_UPGRADES['proximity-mine'].mines, getLabWeaponLevel(run, 'proximity-mine'))
      : 0;
  const chestStartMarks = hasLabWeapon(run, 'greedy-chest') ? 1 : 0;
  const pinataStartMarks = hasLabWeapon(run, 'pinata') ? (getLabWeaponEvoBranch(run, 'pinata') === 'B' ? 2 : 1) : 0;
  const marksCount = fight
    ? fight.board.filter(isLabCardMarked).length
    : Math.min(boardSize, magnetStartMarks + xbowStartMarks + mineStartMarks + chestStartMarks + pinataStartMarks);

  const aegisLv = getLabWeaponLevel(run, 'aegis-ward');
  const aegisBranchStat = getLabWeaponEvoBranch(run, 'aegis-ward');
  const aegisStartShields = hasLabWeapon(run, 'aegis-ward')
    ? effectivePassiveWeaponCount(run, 'aegis-ward') *
      atLv(
        aegisBranchStat === 'A' ? WEAPON_UPGRADES['aegis-ward'].evoAStartShields
          : aegisBranchStat === 'B' ? WEAPON_UPGRADES['aegis-ward'].evoBStartShields
          : WEAPON_UPGRADES['aegis-ward'].startShields,
        aegisLv
      )
    : 0;
  const tardigradeCount = relicCount(run, 'tardigrade-shell');
  const bulwarkBashCount = relicCount(run, 'bulwark-bash');
  const aegisNovaCount = relicCount(run, 'aegis-nova');
  const glassVowQueued = Boolean(asRunRt(run).dareRuntime?.glassVowActiveThisFloor);
  const shields = fight
    ? fight.shields
    : glassVowQueued
      ? 0
      : Math.min(LAB_MAX_SHIELDS, run.attrs.startingShields + aegisStartShields + tardigradeCount + bulwarkBashCount + aegisNovaCount);
  const streak = fight ? fight.streak : 0;

  const boltCharge = run.attrs.boltCharge;
  const rainbowCount = run.attrs.rainbowCount;
  const uniqueCount = run.attrs.uniqueCount;
  const cloneCount = run.attrs.cloneCount ?? 0;

  // Snapshot totalCoinsEarned at startOfSet for uncapped Coin-to-Proc converters!
  const coinConvBasis = opts?.coinsEarnedSnapshot ?? run.attrs.totalCoinsEarned;

  // ── LUCK ──────────────────────────────────────────────────────────────────
  const fighterLuck = getLabFighterPassive(run.fighter).starterLuck ?? 0;
  const luckyCloverCount = relicCount(run, 'lucky-clover');
  const loadedDiceCount = relicCount(run, 'loaded-dice');
  const jackpotCrownCount = relicCount(run, 'jackpot-crown');
  const sharpWhetstoneCount = relicCount(run, 'sharp-whetstone');
  const luck = Math.max(
    0,
    run.attrs.luck +
      fighterLuck +
      luckyCloverCount * 25 +
      loadedDiceCount * 40 +
      jackpotCrownCount * 25 -
      sharpWhetstoneCount * 10
  );
  const goldSpawnPct = Math.min(55, Math.floor(luck / 10) * 5);

  // ── CRIT % (First-Class 2× Crits + >100% 3× Super Crits!) ────────────────
  const critShrapnelCount = relicCount(run, 'crit-shrapnel');
  const critEchoCount = relicCount(run, 'crit-echo');
  const razorLinksCount = relicCount(run, 'razor-links');
  const executionerCrownCount = relicCount(run, 'executioners-crown');
  const immortalBloomCount = relicCount(run, 'immortal-bloom');
  const devilsBargainCount = relicCount(run, 'devils-bargain');
  const dreadBannerCount = relicCount(run, 'dread-banner');
  const flawlessCrystalCount = relicCount(run, 'flawless-crystal');
  const flawlessStacks = fight?.flawlessStacks ?? 0;
  const atFullHearts = run.hearts >= run.maxHearts;
  const heroStartMaxHearts = getLabFighterPassive(run.fighter).maxHearts ?? HERO.defaultMaxHearts;
  const missingHearts = Math.max(0, Math.max(run.maxHearts, heroStartMaxHearts) - run.hearts);

  const keenLv = getLabWeaponLevel(run, 'keen-dagger');
  const keenBranchStat = getLabWeaponEvoBranch(run, 'keen-dagger');
  const keenDaggerCrit = hasLabWeapon(run, 'keen-dagger')
    ? effectivePassiveWeaponCount(run, 'keen-dagger') *
      atLv(
        keenBranchStat === 'A' ? WEAPON_UPGRADES['keen-dagger'].evoACritPct
          : keenBranchStat === 'B' ? WEAPON_UPGRADES['keen-dagger'].evoBCritPct
          : WEAPON_UPGRADES['keen-dagger'].critPct,
        keenLv
      )
    : 0;
  const sniperLv = getLabWeaponLevel(run, 'sniper-lens');
  const sniperBranchStat = getLabWeaponEvoBranch(run, 'sniper-lens');
  const sniperLensCrit = hasLabWeapon(run, 'sniper-lens')
    ? effectivePassiveWeaponCount(run, 'sniper-lens') *
      atLv(
        sniperBranchStat === 'A' ? WEAPON_UPGRADES['sniper-lens'].evoACritPct
          : sniperBranchStat === 'B' ? WEAPON_UPGRADES['sniper-lens'].evoBCritPct
          : WEAPON_UPGRADES['sniper-lens'].critPct,
        sniperLv
      )
    : 0;
  const glassLanceCount = ownedGearCount(run, 'glass-lance');
  const heartSiphonCount = ownedGearCount(run, 'heart-siphon');
  const bloodPactCount = relicCount(run, 'blood-pact');
  const heartDeficitFrom8 = Math.max(0, 8 - run.hearts);
  const understudyLeadActorCrit =
    hasLabWeapon(run, 'understudy') && getLabWeaponEvoBranch(run, 'understudy') === 'B'
      ? atLv(WEAPON_UPGRADES.understudy.evoBCritPct, getLabWeaponLevel(run, 'understudy')) * effectivePassiveWeaponCount(run, 'understudy')
      : 0;

  const paid = pricesPaid(run);
  const critPrice = paid.reduce((sum, p) => sum + (p.price.kind === 'crit' ? p.price.pct * p.copies : 0), 0);
  const critPct = Math.max(
    0,
    (run.attrs.bonusCritPct ?? 0) +
      keenDaggerCrit +
      sniperLensCrit +
      glassLanceCount * 10 +
      heartSiphonCount * 15 +
      bloodPactCount * heartDeficitFrom8 * ITEM.bloodPact.critPct +
      understudyLeadActorCrit +
      sharpWhetstoneCount * 25 +
      critShrapnelCount * 15 +
      critEchoCount * 15 +
      razorLinksCount * activeLinks * 15 +
      executionerCrownCount * 10 +
      (atFullHearts ? immortalBloomCount * 20 : 0) +
      (fight?.tempCritBonusPct ?? 0) -
      critPrice
  );
  const baseCritMult =
    2.0 +
    (hasLabWeapon(run, 'keen-dagger') && keenBranchStat === 'B'
      ? (atLv(WEAPON_UPGRADES['keen-dagger'].evoBCritMult, keenLv) - 2.0) * effectivePassiveWeaponCount(run, 'keen-dagger')
      : 0) +
    (hasLabWeapon(run, 'sniper-lens') && sniperBranchStat === 'B'
      ? (atLv(WEAPON_UPGRADES['sniper-lens'].evoBCritMult, sniperLv) - 2.0) * effectivePassiveWeaponCount(run, 'sniper-lens')
      : 0) +
    (run.attrs.bonusCritMultPct ?? 0) / 100;
  const critMult = baseCritMult * (executionerCrownCount > 0 ? 2 : 1);
  const luckyCritPct = critPct;

  // ── VITALITY SCALING ──────────────────────────────────────────────────────
  const vitalityBonusDmg = devilsBargainCount * (1 + missingHearts) * 12;

  const bonusBaseDmg = run.attrs.bonusBaseDmg ?? 0;
  const snowballDmg = hasLabWeapon(run, 'snowball') ? (run.attrs.snowballDmg ?? 0) : 0;
  const frostbiteShivDmg = relicCount(run, 'union-frostbite-shiv') > 0 ? (run.attrs.frostbiteShivDmg ?? 0) : 0;

  // ── Relic & Specialist Counts ─────────────────────────────────────────────
  const rainbowFocusCount = relicCount(run, 'rainbow-focus');
  const voltPuristCount = relicCount(run, 'volt-purist');
  const uniquePuristCount = relicCount(run, 'unique-purist');
  const chromaSupernovaCount = relicCount(run, 'chroma-supernova');
  const pureOpticsCount = relicCount(run, 'pure-optics-rig');
  const pureOpticsLocked = pureOpticsCount > 0;

  const crampedCount = relicCount(run, 'cramped-dynamite');
  const powderPurseCount = relicCount(run, 'powder-purse');
  const boltSurgeCount = relicCount(run, 'bolt-surge');
  const coinBeamCount = relicCount(run, 'coin-beam');
  const gildedEmberCount = relicCount(run, 'gilded-ember');
  const goldenCatalystCount = relicCount(run, 'golden-catalyst');
  const chainReactionCount = relicCount(run, 'chain-reaction');
  const northernLightsCount = relicCount(run, 'northern-lights');
  const slimDeckBladeCount = relicCount(run, 'slim-deck-blade');
  const medicPouchCount = relicCount(run, 'medic-pouch');

  // ── BLAST % (Uncapped! Turned OFF if Pure Optics Rig is held!) ────────────
  const blastLv = getLabWeaponLevel(run, 'blast-powder');
  const blastPowderBonus = hasLabWeapon(run, 'blast-powder')
    ? effectivePassiveWeaponCount(run, 'blast-powder') * atLv(WEAPON_UPGRADES['blast-powder'].blastPct, blastLv)
    : 0;
  const compactorBlast = hasLabWeapon(run, 'trash-compactor')
    ? effectivePassiveWeaponCount(run, 'trash-compactor') * atLv(WEAPON_UPGRADES['trash-compactor'].blastPct, getLabWeaponLevel(run, 'trash-compactor'))
    : 0;
  const supernovaBlastMult =
    hasLabWeapon(run, 'blast-powder') && getLabWeaponEvoBranch(run, 'blast-powder') === 'B'
      ? 1 + atLv(WEAPON_UPGRADES['blast-powder'].evoBBlastBonusPct, blastLv) / 100
      : 1;
  // Unique Catalyst grows it for the whole climb.
  const uniqueBlastMult = 1 + (run.attrs.bonusBlastDmgPct ?? 0) / 100;
  const blastLane = laneWorth(run, paid, 'blast');
  const blastDamageMult = blastLane.mult * uniqueBlastMult * supernovaBlastMult;
  const blastParts: readonly StoryPart[] = [
    ...blastLane.parts,
    ...(uniqueBlastMult !== 1 ? [{ ref: 'relic:unique-snowball', mult: uniqueBlastMult }] : []),
    ...(supernovaBlastMult !== 1 ? [{ ref: 'weapon:blast-powder', mult: supernovaBlastMult }] : []),
  ];
  const blastPct = pureOpticsLocked
    ? 0
    : Math.max(
        0,
        run.attrs.bonusBlastPct +
          blastPowderBonus +
          compactorBlast +
          crampedCount * 20 +
          powderPurseCount * Math.floor(coinConvBasis / LAB_COINS_PER_BOOST) * 10 +
          boltSurgeCount * Math.floor(boltCharge / 15) * ITEM.boltSurge.pct +
          jackpotCrownCount * Math.floor(luck / 10) * ITEM.jackpotCrown.pctPer10Luck +
          (fight?.tempBlastBonusPct ?? 0)
      );

  // ── FIRE % (Uncapped! Turned OFF if Pure Optics Rig is held!) ─────────────
  const flintLv = getLabWeaponLevel(run, 'flint-spark');
  const flintBonus = hasLabWeapon(run, 'flint-spark')
    ? effectivePassiveWeaponCount(run, 'flint-spark') *
      atLv(getLabWeaponEvoBranch(run, 'flint-spark') === 'A' ? WEAPON_UPGRADES['flint-spark'].evoAFirePct : WEAPON_UPGRADES['flint-spark'].firePct, flintLv)
    : 0;
  const fireLane = laneWorth(run, paid, 'fire');
  const crucibleFireMult =
    hasLabWeapon(run, 'flint-spark') && getLabWeaponEvoBranch(run, 'flint-spark') === 'B'
      ? atLv(WEAPON_UPGRADES['flint-spark'].evoBFireMult, flintLv)
      : 1;
  const fireDamageMult = fireLane.mult * crucibleFireMult;
  const fireParts: readonly StoryPart[] = [
    ...fireLane.parts,
    ...(crucibleFireMult !== 1 ? [{ ref: 'weapon:flint-spark', mult: crucibleFireMult }] : []),
  ];
  const firePct = pureOpticsLocked
    ? 0
    : Math.max(
        0,
        run.attrs.bonusFirePct +
          flintBonus +
          gildedEmberCount * Math.floor(coinConvBasis / LAB_COINS_PER_BOOST) * 10 +
          (fight?.tempFireBonusPct ?? 0)
      );

  // ── LASER % (Uncapped!) ───────────────────────────────────────────────────
  const rayLv = getLabWeaponLevel(run, 'prismatic-ray');
  const prismRayBonus = hasLabWeapon(run, 'prismatic-ray')
    ? effectivePassiveWeaponCount(run, 'prismatic-ray') * atLv(WEAPON_UPGRADES['prismatic-ray'].laserPct, rayLv)
    : 0;
  const laserPct = Math.max(
    0,
    run.attrs.bonusLaserPct +
      prismRayBonus +
      coinBeamCount * Math.floor(coinConvBasis / LAB_COINS_PER_BOOST) * 10 +
      jackpotCrownCount * Math.floor(luck / 10) * ITEM.jackpotCrown.pctPer10Luck +
      (fight?.tempLaserBonusPct ?? 0)
  );

  const prismLatticeMult =
    hasLabWeapon(run, 'prismatic-ray') && getLabWeaponEvoBranch(run, 'prismatic-ray') === 'A'
      ? 1 + atLv(WEAPON_UPGRADES['prismatic-ray'].evoALaserBonusPct, rayLv) / 100
      : 1;
  const focusBeamMult =
    hasLabWeapon(run, 'prismatic-ray') && getLabWeaponEvoBranch(run, 'prismatic-ray') === 'B'
      ? atLv(WEAPON_UPGRADES['prismatic-ray'].evoBLaserMult, rayLv)
      : 1;
  const laserPrice = laneWorth(run, paid, 'laser');
  const laserDamageMult =
    (1 + pureOpticsCount * 1.05) *
    (northernLightsCount > 0 ? 1.6 : 1) *
    prismLatticeMult *
    focusBeamMult *
    laserPrice.mult;
  const laserParts: StoryPart[] = [
    { ref: 'relic:pure-optics-rig', mult: 1 + pureOpticsCount * 1.05 },
    { ref: 'relic:northern-lights', mult: northernLightsCount > 0 ? 1.6 : 1 },
    ...(prismLatticeMult !== 1 ? [{ ref: 'weapon:prismatic-ray', mult: prismLatticeMult }] : []),
    ...(focusBeamMult !== 1 ? [{ ref: 'weapon:prismatic-ray', mult: focusBeamMult }] : []),
    ...laserPrice.parts,
  ];

  // ── RICOCHET / BOUNCE % (Uncapped!) ───────────────────────────────────────
  const chaosLv = getLabWeaponLevel(run, 'chaos-shard');
  const chaosShardBonus = hasLabWeapon(run, 'chaos-shard')
    ? effectivePassiveWeaponCount(run, 'chaos-shard') *
      atLv(getLabWeaponEvoBranch(run, 'chaos-shard') === 'B' ? WEAPON_UPGRADES['chaos-shard'].evoBBouncePct : WEAPON_UPGRADES['chaos-shard'].bouncePct, chaosLv)
    : 0;
  const bounceLane = laneWorth(run, paid, 'ricochet');
  const kineticBounceMult = 1 + (run.attrs.bonusRicochetDmgPct ?? 0) / 100;
  const ricPrismBounceMult = relicCount(run, 'ricochet-prism') > 0 ? 2 : 1;
  const hyperPinballMult =
    hasLabWeapon(run, 'chaos-shard') && getLabWeaponEvoBranch(run, 'chaos-shard') === 'B'
      ? atLv(WEAPON_UPGRADES['chaos-shard'].evoBBounceMult, chaosLv)
      : 1;
  const bounceDamageMult = bounceLane.mult * kineticBounceMult * ricPrismBounceMult * hyperPinballMult;
  const bounceParts: readonly StoryPart[] = [
    ...bounceLane.parts,
    ...(kineticBounceMult !== 1 ? [{ ref: 'relic:kinetic-coil', mult: kineticBounceMult }] : []),
    ...(ricPrismBounceMult !== 1 ? [{ ref: 'relic:ricochet-prism', mult: ricPrismBounceMult }] : []),
    ...(hyperPinballMult !== 1 ? [{ ref: 'weapon:chaos-shard', mult: hyperPinballMult }] : []),
  ];
  const ricochetPct = Math.max(
    0,
    run.attrs.bonusRicochetPct +
      chaosShardBonus +
      (fight?.tempRicochetBonusPct ?? 0)
  );

  // ── ECHO % (axolotlEchoBonus: climbs saved before the Axolotl stopped growing Echo) ─
  const echoLv = getLabWeaponLevel(run, 'echo-stone');
  const echoLane = laneWorth(run, paid, 'echo');
  const echoStoneBMult =
    hasLabWeapon(run, 'echo-stone') && getLabWeaponEvoBranch(run, 'echo-stone') === 'B'
      ? atLv(WEAPON_UPGRADES['echo-stone'].evoBEchoMult, echoLv)
      : 1;
  const echoDamageMult = echoLane.mult * echoStoneBMult;
  const echoParts: readonly StoryPart[] = [
    ...echoLane.parts,
    ...(echoStoneBMult !== 1 ? [{ ref: 'weapon:echo-stone', mult: echoStoneBMult }] : []),
  ];
  const echoStoneBonus = hasLabWeapon(run, 'echo-stone')
    ? effectivePassiveWeaponCount(run, 'echo-stone') *
      atLv(getLabWeaponEvoBranch(run, 'echo-stone') === 'A' ? WEAPON_UPGRADES['echo-stone'].evoAEchoPct : WEAPON_UPGRADES['echo-stone'].echoPct, echoLv)
    : 0;
  const axolotlEcho = run.fighter === 'Axolotl' ? HERO.axolotlEcho + (run.axolotlEchoBonus ?? 0) : 0;
  const echoPct = Math.max(
    0,
    run.attrs.bonusEchoPct +
      (run.attrs.smeltersEchoPct ?? 0) +
      (run.attrs.chainReactionEchoPct ?? 0) +
      echoStoneBonus +
      axolotlEcho +
      goldenCatalystCount * Math.floor(coinConvBasis / 200) * 5 +
      boltSurgeCount * Math.floor(boltCharge / 15) * ITEM.boltSurge.pct +
      aegisNovaCount * shields * 12 +
      (atFullHearts ? immortalBloomCount * 20 : 0) +
      (fight?.tempEchoBonusPct ?? 0)
  );
  // All-Bolt effects: Storm Fanfare (rally-horn:B) and Storm Battery each multiply them (same as live combat).
  const boltEffectMult =
    (hasLabWeapon(run, 'rally-horn') && getLabWeaponEvoBranch(run, 'rally-horn') === 'B'
      ? atLv(WEAPON_UPGRADES['rally-horn'].evoBBoltMult, getLabWeaponLevel(run, 'rally-horn'))
      : 1) *
    (relicCount(run, 'storm-capacitor') > 0 ? 2 : 1);

  const holoPct = Math.max(0, run.attrs.bonusHoloPct);

  // ── HEAVY PURSE (UNCAPPED! Bug M2 fixed!) ─────────────────────────────────
  const heavyPurseCount = relicCount(run, 'heavy-purse');
  const heavyPurseBonus = heavyPurseCount * Math.floor(run.coins / LAB_PURSE_COINS_PER_DAMAGE);

  // ── COIN MULTIPLIER (Keen Dagger stays flat −20%, never worsens on upgrade!) ──
  const tabbyCoinMult = run.fighter === 'Orange Tabby' ? HERO.tabbyCoinMult : 1;
  const glassVowCoinMult = run.activeDares?.includes('glass_vow') ? 1.35 : 1;
  const coinMult = Math.max(
    0.25,
    tabbyCoinMult *
      glassVowCoinMult *
      Math.pow(1.8, relicCount(run, 'midas-debt')) *
      Math.pow(1.5, dreadBannerCount) *
      (hasLabWeapon(run, 'keen-dagger') ? 0.8 : 1)
  );

  // ── GLOBAL BUILD DAMAGE MULTIPLIER (Unified across ALL channels — Bug B4!) ─
  const slimDeckRemoved = Math.max(0, 81 - (run.deck?.length ?? 81));
  const slimDeckMult = 1 + (slimDeckBladeCount * slimDeckRemoved * ITEM.slimDeck.pctPerCard) / 100;
  const steelOnBoard = fight ? fight.board.filter(c => c.material === 'steel').length : 0;
  const steelMult = steelOnBoard > 0 ? Math.pow(1.3, steelOnBoard) : 1;
  const flawlessMult = 1 + flawlessCrystalCount * flawlessStacks * 0.02;
  const permPctMult = 1 + (run.attrs.bonusMatchDmgPct ?? 0) / 100 + (run.attrs.bonusChainPct ?? 0) / 100;
  const glassFurnaceMult = Math.pow(1.4, relicCount(run, 'glass-furnace'));
  const nineLivesMult = fight?.nineLivesUsedThisFight ? 2.0 : 1;
  const compactorSingularityMult =
    (boardSize <= 6 || targetLabBoardSize(run) <= 6) &&
    hasLabWeapon(run, 'trash-compactor') &&
    getLabWeaponEvoBranch(run, 'trash-compactor') === 'B'
      ? 1 + atLv(WEAPON_UPGRADES['trash-compactor'].evoBDmgPct, getLabWeaponLevel(run, 'trash-compactor')) / 100
      : 1;
  const raccoonWeaponTotal = syncWeaponSlots(run).reduce((n, s) => n + (s.level ?? 1), 0);
  const raccoonBeltMult = run.fighter === 'Bandit Raccoon' ? 1 + raccoonWeaponTotal * HERO.raccoonPerWeapon : 1;
  const tabbyBloodMult =
    run.fighter === 'Orange Tabby' ? tabbyBloodDamageMult(run.maxHearts) : 1;
  // Plump Pig: +1% damage per few coins held. Lives here so Money Cannon, Phoenix wipes and the Build Drawer all count it.
  const pigSavingsMult = run.fighter === 'Plump Pig' ? 1 + Math.floor(run.coins / HERO.pigCoinsPerPct) * 0.01 : 1;
  // Panda: unconditional ×2.6 damage on every channel (lives here so Phoenix wipes, Money Cannon & Build Drawer all count it).
  const pandaPowerMult = run.fighter === 'Panda' ? HERO.pandaAllDmgMult : 1;

  // New Blueprint Archetype Live Multipliers (Full Board Bounty, Pressure Cooker, Shield Bash, Scarred Crown, Overclock Drum, Foil Collector)
  const markDominionMult = 1 + relicCount(run, 'mark-dominion') * marksCount * 0.15;
  const pressureCookerMult = 1 + relicCount(run, 'pressure-cooker') * Math.max(0, 12 - boardSize) * 0.06;
  const bulwarkBashMult = bulwarkBashCount > 0 && shields >= 3 ? Math.pow(2, bulwarkBashCount) : 1;
  const bloodPactDmgMult = 1 + (bloodPactCount * heartDeficitFrom8 * ITEM.bloodPact.damagePct) / 100;
  const tempoEngineMult = 1 + (fight?.tempMatchDmgPct ?? 0) / 100;
  const gildedDeckCount = relicCount(run, 'gilded-deck');
  const upgradedDeckCards = gildedDeckCount > 0 ? countUpgradedDeckCards(run.deck) : 0;
  const gildedDeckMult = 1 + (gildedDeckCount * upgradedDeckCards * ITEM.gildedDeck.pctPerCard) / 100;

  const anySetPrices = paid.filter(p => p.price.kind === 'set' && p.price.when === 'any');
  const anySetPriceMult = anySetPrices.reduce((m, p) => m * priceMult(p), 1);

  const baseDamageMult = Math.max(
    0.25,
    glassFurnaceMult *
      permPctMult *
      flawlessMult *
      slimDeckMult *
      steelMult *
      nineLivesMult *
      compactorSingularityMult *
      raccoonBeltMult *
      tabbyBloodMult *
      pigSavingsMult *
      pandaPowerMult *
      markDominionMult *
      pressureCookerMult *
      bulwarkBashMult *
      bloodPactDmgMult *
      tempoEngineMult *
      gildedDeckMult *
      anySetPriceMult *
      Math.pow(0.9, chainReactionCount) *
      Math.pow(0.8, relicCount(run, 'midas-debt')) *
      Math.pow(0.9, medicPouchCount) *
      Math.pow(0.95, luckyCloverCount)
  );

  // The same multiplier, by who gives it: the Set tells each of them (`story.ts`).
  const damageParts: StoryPart[] = [];
  const part = (ref: string, mult: number) => { if (mult !== 1) damageParts.push({ ref, mult }); };
  part('relic:glass-furnace', glassFurnaceMult);
  part('card:bonus', permPctMult);
  part('relic:flawless-crystal', flawlessMult);
  part('relic:slim-deck-blade', slimDeckMult);
  part('card:steel', steelMult);
  part('relic:nine-lives', nineLivesMult);
  part('weapon:trash-compactor', compactorSingularityMult);
  part('fighter:Bandit Raccoon', raccoonBeltMult);
  part('fighter:Orange Tabby', tabbyBloodMult);
  part('fighter:Plump Pig', pigSavingsMult);
  part('fighter:Panda', pandaPowerMult);
  part('relic:mark-dominion', markDominionMult);
  part('relic:pressure-cooker', pressureCookerMult);
  part('relic:bulwark-bash', bulwarkBashMult);
  part('relic:blood-pact', bloodPactDmgMult);
  part('relic:tempo-engine', tempoEngineMult);
  part('relic:gilded-deck', gildedDeckMult);
  for (const p of anySetPrices) part(p.ref, priceMult(p));
  part('relic:chain-reaction', Math.pow(0.9, chainReactionCount));
  part('relic:midas-debt', Math.pow(0.8, relicCount(run, 'midas-debt')));
  part('relic:medic-pouch', Math.pow(0.9, medicPouchCount));
  part('relic:lucky-clover', Math.pow(0.95, luckyCloverCount));

  // Unified procDamageMult matches baseDamageMult for HUD consistency (no hidden split!)
  const procDamageMult = baseDamageMult;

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
    frostbiteShivDmg,
    goldSpawnPct,
    hasShading,
    coinsHeld: run.coins,
    totalCoinsEarned: run.attrs.totalCoinsEarned,
    boardSize,
    heavyPurseBonus,
    procDamageMult,
    coinMult,
    baseDamageMult,
    damageParts,
    laserDamageMult,
    laserParts,
    blastDamageMult,
    blastParts,
    fireDamageMult,
    fireParts,
    bounceDamageMult,
    bounceParts,
    echoDamageMult,
    echoParts,
    boltEffectMult,
    blastDmgBonus: 0,
    fireDmgBonus: 0,
    laserDmgBonus: 0,
    ricochetDmgBonus: 0,
    extraRicochetBounces: relicCount(run, 'super-ball') * 2,
    pureOpticsLocked,
    maxEchoDepth: Math.min(LAB_ABSOLUTE_MAX_ECHO_DEPTH, LAB_MAX_ECHO_DEPTH + (relicCount(run, 'chain-reaction') > 0 ? 1 : 0)),
    tempBlastBonusPct: fight?.tempBlastBonusPct ?? 0,
    tempFireBonusPct: fight?.tempFireBonusPct ?? 0,
    tempLaserBonusPct: fight?.tempLaserBonusPct ?? 0,
    tempRicochetBonusPct: fight?.tempRicochetBonusPct ?? 0,
    tempEchoBonusPct: fight?.tempEchoBonusPct ?? 0,
    tempCritBonusPct: fight?.tempCritBonusPct ?? 0,
    rainbowDmgMult: 1 + rainbowFocusCount * 1.25,
    nonRainbowDmgMult: Math.max(0.25, Math.pow(0.5, rainbowFocusCount) * Math.pow(0.8, chromaSupernovaCount)),
    boltDmgMult: 1 + voltPuristCount * 1.25,
    nonBoltDmgMult: Math.max(0.25, Math.pow(0.5, voltPuristCount)),
    uniqueDmgMult: 1 + (uniquePuristCount * ITEM.uniquePurist.pct) / 100,
    nonUniqueDmgMult: Math.max(0.25, Math.pow(0.85, uniquePuristCount)),
    cloneDmgMult: 1,
    nonCloneDmgMult: 1,
  };
};

const buildReferencesAttr = (
  run: Pick<LabRunState, 'weapons' | 'relics' | 'fighter'> & { weaponSlots?: readonly LabWeaponSlot[] },
  id: LabAttrId
): boolean => {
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

/** Exact Super Crit multiplier (>100% Crit; smoothly scales above 200% Crit). Shared by combat, HUD, and Build Drawer. */
export const superCritMultOf = (critPct: number, critMult: number): number =>
  critMult * (1.5 + Math.max(0, critPct - 200) / 200);

export const formatLabStatValue = (
  id: LabAttrId,
  stats: LabLiveStats,
  fight?: Pick<LabFightState, 'simplifiedTrait'> | null,
  compact = true
): string => {
  const fmtProc = (pct: number) => {
    if (pct > 900) return `${pct}% · ×${(pct / 900).toFixed(1)}`;
    if (pct >= 100) return `${pct}% · ${Math.floor(pct / 100)}×`;
    return `${pct}%`;
  };
  switch (id) {
    case 'slot_power': return `+${stats.slotPowerTotal}`;
    case 'links': return compact ? `${stats.activeLinks}` : `${stats.activeLinks} start`;
    case 'blast': return fmtProc(stats.blastPct);
    case 'coins': return `${stats.coinsHeld}¢`;
    case 'fire': return fmtProc(stats.firePct);
    case 'echo': {
      // Phase D: at 100%+ every Echo up to `maxEchoDepth` is guaranteed; only the part above `depth × 100%` grows Echo damage.
      const depth = stats.maxEchoDepth ?? LAB_MAX_ECHO_DEPTH;
      const pct = stats.echoPct;
      if (pct < 100) return `${pct}%`;
      const over = pct > depth * 100 ? 1 + Math.min(0.5, (pct - depth * 100) / 400) : 1;
      return over > 1 ? `${pct}% · ${depth}× · ×${Math.round(over * 100) / 100}` : `${pct}% · ${depth}×`;
    }
    case 'holo': return `${stats.holoPct}%`;
    case 'board': {
      const tags: string[] = [compact ? `${stats.boardSize}` : `${stats.boardSize} cards`];
      if (stats.hasShading) tags.push('4T');
      if (fight?.simplifiedTrait) tags.push('−1T');
      return tags.join('·');
    }
    case 'laser': return fmtProc(stats.laserPct);
    case 'ricochet': return fmtProc(stats.ricochetPct);
    case 'marks': return `${stats.marksCount}`;
    case 'shields': return `${stats.shields}`;
    case 'bolts': return `${stats.boltCharge}`;
    case 'rainbow': return `${stats.rainbowCount}`;
    case 'prism': return `${stats.uniqueCount}`;
    case 'streak': return `${stats.streak}×`;
    case 'luck': return `+${stats.luck}`;
    case 'crit': {
      const fmtX = (m: number) => `×${Math.round(m * 100) / 100}`;
      if (stats.critPct > 100) return `${stats.critPct}% ${fmtX(superCritMultOf(stats.critPct, stats.critMult))}!`;
      if (stats.critMult > 2.01) return `${stats.critPct}% ${fmtX(stats.critMult)}`;
      return `${stats.critPct}%`;
    }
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

// ─── Card Generation & Deck-Safe Guaranteed Valid SET ────────────────────────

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
    deckCard?: LabDeckCard;
  }
): LabCard => {
  const dc = opts?.deckCard;
  const active = opts?.activeAttributes;
  const shapeActive = !active || active.includes('shape');
  const colorActive = !active || active.includes('color');
  const numberActive = !active || active.includes('number');
  const shadingActive = Boolean(opts?.useShading || (active && active.includes('shading')));
  const effectiveActiveTraits: AttributeName[] = (['color', 'shape', 'number', 'shading'] as const).filter(
    attr =>
      (attr === 'shape' ? shapeActive : attr === 'color' ? colorActive : attr === 'number' ? numberActive : shadingActive) &&
      opts?.simplifiedTrait !== attr
  );
  let projectedWildMask = dc?.wildMask ? { ...dc.wildMask } : undefined;
  if (projectedWildMask) {
    const activeEntries = (Object.entries(projectedWildMask) as [AttributeName, boolean | undefined][]).filter(
      ([k, v]) => Boolean(v) && effectiveActiveTraits.includes(k)
    );
    if (activeEntries.length > 0) {
      projectedWildMask = Object.fromEntries(activeEntries) as LabBoardCard['wildMask'];
    } else {
      const fb = effectiveActiveTraits[0];
      projectedWildMask = fb ? { [fb]: true } : undefined;
    }
  }
  const stripDcSticky = Boolean(
    dc &&
      (dc.isChrysalis ||
        dc.material === 'steel' ||
        dc.isTrapSpike ||
        dc.isCursedChest ||
        dc.isBombedChest)
  );
  const dcStamps = dc?.stamps
    ? (stripDcSticky ? dc.stamps.filter(s => s !== 'sticky') : [...dc.stamps])
    : undefined;
  const dcSticky =
    dc && !stripDcSticky
      ? (dc.stickyCharges ?? (dc.stamps?.includes('sticky') ? 2 : undefined))
      : undefined;
  const totalBonusMoney = (dc?.material === 'steel' ? 0 : (opts?.bonusMoney ?? 0)) + (dc?.bonusMoney ?? 0);
  return {
    id: `lab-c-${seq}`,
    ...(dc ? { deckCardId: dc.id } : {}),
    shape: !shapeActive || opts?.simplifiedTrait === 'shape'
      ? (opts?.lockedShape ?? 'oval')
      : (opts?.shape ?? dc?.shape ?? pickOne(SHAPES, rng)),
    color: !colorActive || opts?.simplifiedTrait === 'color'
      ? (opts?.lockedColor ?? 'red')
      : (opts?.color ?? dc?.color ?? pickOne(COLORS, rng)),
    number: !numberActive || opts?.simplifiedTrait === 'number'
      ? (opts?.lockedNumber ?? 1)
      : (opts?.number ?? dc?.number ?? pickOne(NUMBERS, rng)),
    shading: shadingActive
      ? opts?.simplifiedTrait === 'shading'
        ? (opts.lockedShading ?? 'solid')
        : (opts?.shading ?? dc?.shading ?? pickOne(SHADINGS, rng))
      : 'solid',
    selected: false,
    ...(dc?.material ? { material: dc.material } : {}),
    ...(dcStamps && dcStamps.length > 0 ? { stamps: dcStamps } : {}),
    ...(projectedWildMask ? { wildMask: projectedWildMask } : {}),
    ...(dc?.retriggerCount ? { retriggerCount: dc.retriggerCount } : {}),
    ...(dcSticky && dcSticky > 1 ? { stickyCharges: dcSticky, health: dcSticky } : {}),
    ...(dc?.holo || (opts?.holo && !stripDcSticky) ? { holo: true } : {}),
    ...(opts?.marked || dc?.marked ? { marked: true, magnet: true } : {}),
    ...(dc?.isChrysalis ? { orchardKind: 'chrysalis' as const, orchardStacks: 0 } : {}),
    ...(dc?.isMirrorSplitter ? { isMirrorSplitter: true } : {}),
    ...(dc?.isTrapSpike ? { isTrapSpike: true } : {}),
    ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
    ...(dc?.isBombedChest ? { isBombedChest: true, isTrapBomb: true } : {}),
    ...(totalBonusMoney > 0 ? { bonusMoney: totalBonusMoney } : {}),
    ...((opts?.bonusPoints ?? 0) + (dc?.bonusPoints ?? 0) > 0
      ? { bonusPoints: (opts?.bonusPoints ?? 0) + (dc?.bonusPoints ?? 0) }
      : {}),
  };
};

const thirdValue = <T>(a: T, b: T, all: readonly T[]): T => {
  if (a === b) return a;
  return all.find(v => v !== a && v !== b) ?? a;
};

/** Adapts an existing live board in-place when a mid-fight Trait Shift triggers (preserving Orchard & stamps!). */
const adaptBoardForTraits = (
  board: readonly LabCard[],
  prevAttrs: readonly AttributeName[],
  nextAttrs: readonly AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number },
  deck?: readonly LabDeckCard[]
): LabCard[] => {
  const prevSet = new Set(prevAttrs);
  const nextSet = new Set(nextAttrs);
  const deckById = deck ? new Map(deck.map(d => [d.id, d])) : null;
  const adapted: LabCard[] = board.map(card => {
    const dna = card.deckCardId ? deckById?.get(card.deckCardId) : undefined;
    const rawMask = dna?.wildMask ?? card.wildMask;
    let nextWildMask = card.wildMask;
    if (rawMask) {
      const activeMaskEntries = (Object.entries(rawMask) as [AttributeName, boolean | undefined][]).filter(
        ([k, v]) => Boolean(v) && nextSet.has(k)
      );
      if (activeMaskEntries.length > 0) {
        nextWildMask = Object.fromEntries(activeMaskEntries) as LabBoardCard['wildMask'];
      } else {
        const fb = nextAttrs[0];
        nextWildMask = fb ? { [fb]: true } : undefined;
      }
    }
    const nextCard: LabCard = {
      ...card,
      shape: !nextSet.has('shape') ? 'oval' : !prevSet.has('shape') ? (dna?.shape ?? pickOne(SHAPES, rng)) : card.shape,
      color: !nextSet.has('color') ? 'red' : !prevSet.has('color') ? (dna?.color ?? pickOne(COLORS, rng)) : card.color,
      number: !nextSet.has('number') ? 1 : !prevSet.has('number') ? (dna?.number ?? pickOne(NUMBERS, rng)) : card.number,
      shading: !nextSet.has('shading') ? 'solid' : !prevSet.has('shading') ? (dna?.shading ?? pickOne(SHADINGS, rng)) : card.shading,
    };
    if (rawMask) {
      if (nextWildMask) nextCard.wildMask = nextWildMask;
      else delete nextCard.wildMask;
    }
    return nextCard;
  });
  return ensureLabBoardHasSet(adapted, [...nextAttrs], rng, seqRef);
};

/** Guarantee `board` has at least 1 valid Orchard-free SET under `activeAttrs` without breaking badges, card IDs, Steel, or Orchard cards! */
export const ensureLabBoardHasSet = (
  board: LabCard[],
  activeAttrs: AttributeName[],
  rng: () => number,
  _seqRef: { cardSeq: number }
): LabCard[] => {
  if (board.length < 3) return board;
  if (findValidLabSets(board, activeAttrs, { avoidOrchard: true, limit: 1 }).length > 0) return board;
  const pickRepairTriple = (cards: readonly LabCard[], pool: readonly number[]): [number, number, number] => {
    const shuffled = shuffle(pool, rng);
    const nonTrap = shuffled.filter(idx => !isBoardHazardOrBrain(cards[idx]));
    const k = nonTrap[0] ?? shuffled[2];
    const rest = shuffled.filter(idx => idx !== k);
    return [rest[0], rest[1], k];
  };
  if (findValidLabSets(board, activeAttrs, { limit: 1 }).length > 0) {
    // Only Orchard-involving Sets exist — try to make 1 Orchard-free Set if >=3 plain Class M cards exist
    const plain = board
      .map((c, idx) => (!isCardUnmatchable(c) && !isSlotOrchard(c) ? idx : -1))
      .filter(idx => idx >= 0);
    if (plain.length < 3) return board;
    const out = [...board];
    const [i, j, k] = pickRepairTriple(out, plain);
    const a = out[i];
    const b = out[j];
    const prev = out[k];
    // Preserve `prev.id` so active trap/bomb runtime pointers (`lethalTrap`, `bombedChest`, `activeBombs`) stay intact!
    out[k] = projectCardTraits(
      {
        ...prev,
        shape: activeAttrs.includes('shape') ? thirdValue(a.shape, b.shape, SHAPES) : 'oval',
        color: activeAttrs.includes('color') ? thirdValue(a.color, b.color, COLORS) : 'red',
        number: activeAttrs.includes('number') ? thirdValue(a.number, b.number, NUMBERS) : 1,
        shading: activeAttrs.includes('shading') ? thirdValue(a.shading, b.shading, SHADINGS) : 'solid',
      },
      activeAttrs
    );
    return out;
  }

  const out = [...board];
  let selectable = out
    .map((c, idx) => (!isCardUnmatchable(c) && !isSlotOrchard(c) ? idx : -1))
    .filter(idx => idx >= 0);
  if (selectable.length < 3) {
    selectable = out
      .map((c, idx) => (!isCardUnmatchable(c) ? idx : -1))
      .filter(idx => idx >= 0);
  }
  if (selectable.length < 3) {
    for (let idx = 0; idx < out.length && selectable.length < 3; idx++) {
      if (!selectable.includes(idx)) {
        out[idx] = {
          ...out[idx],
          locked: false,
          frozen: 0,
          isCrystalLocked: false,
          crystalHitsLeft: 0,
          material: out[idx].material === 'steel' ? 'paper' : out[idx].material,
        };
        selectable.push(idx);
      }
    }
  }
  const [i, j, k] = pickRepairTriple(out, selectable);
  const a = out[i];
  const b = out[j];
  const prev = out[k];
  // Preserve `prev.id` so active trap/bomb runtime pointers (`lethalTrap`, `bombedChest`, `activeBombs`) stay intact!
  out[k] = projectCardTraits(
    {
      ...prev,
      shape: activeAttrs.includes('shape') ? thirdValue(a.shape, b.shape, SHAPES) : 'oval',
      color: activeAttrs.includes('color') ? thirdValue(a.color, b.color, COLORS) : 'red',
      number: activeAttrs.includes('number') ? thirdValue(a.number, b.number, NUMBERS) : 1,
      shading: activeAttrs.includes('shading') ? thirdValue(a.shading, b.shading, SHADINGS) : 'solid',
    },
    activeAttrs
  );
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

/** 8-way crater neighbors (3x3 ring around `slot`) for Proximity Mine! */
const crater8Of = (slot: number, boardLen: number, cols = LAB_GRID_COLS): number[] => {
  const r = Math.floor(slot / cols);
  const c = slot % cols;
  const out: number[] = [];
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if (dr === 0 && dc === 0) continue;
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nc >= 0 && nc < cols) {
        const idx = nr * cols + nc;
        if (idx >= 0 && idx < boardLen) out.push(idx);
      }
    }
  }
  return out;
};

/**
 * Canonical Hero & Boss-Aware Hint Selector — shared by BOTH live gameplay (`LabMode.tsx`)
 * and the balance simulator (`simBot.ts`) so bot Hint and real game Hint can NEVER diverge!
 *
 * Avoids Spike traps & Orchard cards whenever safe Sets exist, then prioritizes:
 *  1. Urgent Trap / Boss counterplay (Bombs, All the Brains, Quill-Star / Crystal adjacent, Nebula Tri-Hydra Rainbow, Frost adjacent)
 *  2. Active Hero Habit (Cairn Turtle Middle Spot 4, Corgi Golden Ball, Penguin Rainbow, Ember Tiger All-Orange, Chill Capybara All-Bolt, Monkey L<->R wings)
 *  3. High-value Board / Build targets (Piñatas, Marks, Links, Holo/Glass/Spot Power, avoiding half-damage Full Wilds when alternatives exist)
 *  4. Deterministic fallback to `sets[0]` on ties.
 */
export const pickLabHintSet = (
  fight: LabFightState,
  run?: LabRunState | null,
  setsInput?: readonly (readonly LabCard[])[]
): LabCard[] | null => {
  const rawSets =
    setsInput && setsInput.length > 0
      ? setsInput
      : (() => {
          const orchardFree = findValidLabSets(fight.board, fight.activeAttributes, { avoidOrchard: true });
          return orchardFree.length > 0 ? orchardFree : findValidLabSets(fight.board, fight.activeAttributes);
        })();
  if (rawSets.length === 0) return null;

  const boardIdxById = new Map<string, number>();
  for (let i = 0; i < fight.board.length; i++) boardIdxById.set(fight.board[i].id, i);

  const spikeFree = rawSets.filter(
    s => !s.some(c => Boolean((fight.board[boardIdxById.get(c.id) ?? -1] ?? c).isTrapSpike))
  );
  const safeBase = spikeFree.length > 0 ? spikeFree : rawSets;
  const orchardFree = safeBase.filter(
    s => !s.some(c => isSlotOrchard(fight.board[boardIdxById.get(c.id) ?? -1] ?? c))
  );
  const candidates = orchardFree.length > 0 ? orchardFree : safeBase;
  if (candidates.length === 1) return [...candidates[0]];

  const fighter = run?.fighter;
  const activeAbilities = asFightRt(fight).enemyRuntime?.activeAbilities ?? getActiveEnemyAbilities(fight.enemy, run?.difficulty);
  const hasAbility = (id: LabEnemyAbilityId) => activeAbilities.includes(id);
  const cairnSlot = fight.cairnSlot ?? run?.cairnSlot ?? HERO_CAIRN_SLOT;
  const goldenBallSlot = fight.goldenBallSlot ?? null;
  const boardLen = fight.board.length;

  const crystalAdjacentSlots = new Set<number>();
  const frostAdjacentSlots = new Set<number>();
  for (let i = 0; i < boardLen; i++) {
    const c = fight.board[i];
    if (c.isCrystalLocked) {
      for (const n of neighborsOf(i, boardLen)) crystalAdjacentSlots.add(n);
    }
    if ((c.frozen ?? 0) > 0) {
      for (const n of neighborsOf(i, boardLen)) frostAdjacentSlots.add(n);
    }
  }

  const linkedSlots = new Set<number>();
  for (const conn of fight.connections ?? []) {
    linkedSlots.add(conn.positionA);
    linkedSlots.add(conn.positionB);
  }

  const pinataEvoB = Boolean(run && hasLabWeapon(run, 'pinata') && getLabWeaponEvoBranch(run, 'pinata') === 'B');
  const wantsPinata = Boolean(run && hasLabWeapon(run, 'pinata'));
  const hasColor = fight.activeAttributes.includes('color');
  const hasShape = fight.activeAttributes.includes('shape');

  let bestSet = candidates[0];
  let bestScore = -Infinity;

  for (let idx = 0; idx < candidates.length; idx++) {
    const set = candidates[idx];
    const slots = set.map(c => boardIdxById.get(c.id) ?? -1);
    const live = set.map((c, k) => (slots[k] >= 0 ? fight.board[slots[k]] : c));
    let score = 0;

    // 1. Urgent Boss / Trap Counterplay
    for (let k = 0; k < live.length; k++) {
      const c = live[k];
      const sl = slots[k];
      if (c.isTrapBomb) score += 1000;
      if (c.isBrainCard) score += hasAbility('boss_all_brains') ? 520 : 200;
      if (sl >= 0 && crystalAdjacentSlots.has(sl)) {
        score += hasAbility('boss_quill_star') || hasAbility('crystal_locks') ? 360 : 180;
      }
      if (sl >= 0 && frostAdjacentSlots.has(sl)) score += 120;
      if (c.isGleam || c.isGleamCard) score += 85;
    }

    const traits = classifyLabMatch(live, fight.activeAttributes, fight.simplifiedTrait);
    if (hasAbility('boss_tri_hydra') && hasColor && traits.isRainbow) {
      score += 320;
    }

    // 2. Active Hero Habit
    if (fighter === 'Cairn Turtle' && slots.includes(cairnSlot)) {
      score += 460;
    }
    if (
      fighter === 'Corgi' &&
      live.some((c, k) => Boolean(c.isGoldenBall) || (goldenBallSlot !== null && slots[k] === goldenBallSlot))
    ) {
      score += 400;
    }
    if (fighter === 'Emperor Penguin' && hasColor && traits.isRainbow) {
      score += 380;
    }
    if (fighter === 'Ember Tiger' && hasColor && traits.allOrange) {
      score += 380;
    }
    if (fighter === 'Chill Capybara' && hasShape && traits.allBolts) {
      score += 380;
    }
    if (fighter === 'Monkey') {
      const wingCount = slots.filter(sl => sl >= 0 && getMirrorSlot(sl, boardLen, LAB_GRID_COLS) !== null).length;
      score += wingCount >= 2 ? 260 : wingCount === 1 ? 120 : 0;
    }

    // 3. High-Value Board / Weapon Targets
    const pinataCount = live.filter(c => Boolean(c.bounty)).length;
    if (pinataCount >= 2 && pinataEvoB) score += 340;
    else if (pinataCount > 0) score += (wantsPinata ? 160 : 100) * pinataCount;

    for (let k = 0; k < live.length; k++) {
      const c = live[k];
      const sl = slots[k];
      if (isLabCardMarked(c)) score += 75;
      if (sl >= 0 && linkedSlots.has(sl)) score += 45;
      if (c.holo) score += 25;
      if (c.material === 'glass') score += 20;
      if (sl >= 0) score += Math.min(80, (fight.slotPower[sl] ?? 0) * 0.4);
      if (c.isWild) score -= 45;
    }

    if (score > bestScore) {
      bestScore = score;
      bestSet = set;
    }
  }

  return [...bestSet];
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

/** A Link endpoint must be a card the player can actually match & pop (never Orchards, Steel, Wilds, hazards, Brain cards, locked/frozen). */
const isLinkableCard = (c: LabCard | undefined): boolean =>
  Boolean(
    c &&
      !isSlotOrchard(c) &&
      !isCardUnmatchable(c) &&
      c.material !== 'steel' &&
      !c.isWild &&
      !isBoardHazardOrBrain(c)
  );

const addRandomLinks = (
  connections: BoardConnection[],
  board: readonly LabCard[],
  count: number,
  rng: () => number,
  allowBranch = false
): { connections: BoardConnection[]; addedSlots: number[] } => {
  const boardLen = board.length;
  const out = [...connections];
  const addedSlots: number[] = [];
  const usedIds = new Set(out.map(c => c.id));
  const linkable = (s: number) => isLinkableCard(board[s]);
  const hasEdge = (a: number, b: number) =>
    out.some(c => (c.positionA === a && c.positionB === b) || (c.positionA === b && c.positionB === a));
  const degree = (s: number) => out.filter(c => c.positionA === s || c.positionB === s).length;
  const maxDeg = allowBranch ? 3 : 2;
  const maxTotal = Math.min(LAB_MAX_ACTIVE_LINKS, Math.floor(boardLen * 0.5));

  for (let n = 0; n < count; n++) {
    if (out.length >= maxTotal) break;
    const candidates: [number, number][] = [];
    for (let a = 0; a < boardLen; a++) {
      if (degree(a) >= maxDeg || !linkable(a)) continue;
      for (const b of neighborsOf(a, boardLen)) {
        if (b <= a || degree(b) >= maxDeg || hasEdge(a, b) || !linkable(b)) continue;
        candidates.push([a, b]);
      }
    }
    if (candidates.length === 0) {
      for (let a = 0; a < boardLen; a++) {
        if (degree(a) >= maxDeg || !linkable(a)) continue;
        for (let b = a + 1; b < boardLen; b++) {
          if (degree(b) >= maxDeg || hasEdge(a, b) || !linkable(b)) continue;
          candidates.push([a, b]);
        }
      }
    }
    if (candidates.length === 0) break;
    const [a, b] = pickOne(candidates, rng);
    // IDs stay unique even after gravity / Neat Freak remaps move old Links onto these same slots.
    const baseId = `lab-link-${a}-${b}-${out.length}-${n}`;
    let id = baseId;
    for (let k = 1; usedIds.has(id); k++) id = `${baseId}-${k}`;
    usedIds.add(id);
    out.push({ id, positionA: a, positionB: b, createdAt: 0 });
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
  // Track snapped Links by index: two distinct Links may share a stale `id` after a remap.
  const snappedEdgeIdx = new Set<number>();
  let frontier = [...seedSlots];

  for (let hop = 0; hop < maxHops && frontier.length > 0; hop++) {
    const nextFrontier: number[] = [];
    for (const cur of frontier) {
      for (let ei = 0; ei < connections.length; ei++) {
        const edge = connections[ei];
        if (edge.positionA === cur) {
          snappedEdgeIdx.add(ei);
          if (!visited.has(edge.positionB)) {
            visited.add(edge.positionB);
            nextFrontier.push(edge.positionB);
          }
        } else if (edge.positionB === cur) {
          snappedEdgeIdx.add(ei);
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
  connections.forEach((edge, ei) => {
    if (snappedEdgeIdx.has(ei)) snappedEdgeCount += 1;
    else remaining.push(edge);
  });
  const extraSlots = [...visited].filter(s => !seedSet.has(s));
  return { remaining, extraSlots, snappedEdgeCount };
};

const sortBoardNeatFreak = (board: LabCard[]): LabCard[] => {
  const colorOrder: Record<Color, number> = { red: 0, green: 1, purple: 2 };
  const shapeOrder: Record<Shape, number> = { oval: 0, diamond: 1, squiggle: 2 };
  return [...board].sort((a, b) =>
    (colorOrder[a.color] - colorOrder[b.color]) ||
    (shapeOrder[a.shape] - shapeOrder[b.shape]) ||
    (a.number - b.number)
  );
};

/** Sorts `fight.board` with Neat Freak AND remaps slot-indexed Links (`fight.connections`) so Links stay bound to their cards. */
/** Sorts the board for Neat Freak and returns where each old slot's card went (old slot -> new slot). */
const sortBoardNeatFreakInPlace = (fight: LabFightState): Map<number, number> => {
  const prevSlotById = new Map<string, number>();
  for (let i = 0; i < fight.board.length; i++) prevSlotById.set(fight.board[i].id, i);
  fight.board = sortBoardNeatFreak(fight.board);
  const movedSlot = new Map<number, number>();
  for (let i = 0; i < fight.board.length; i++) {
    const prev = prevSlotById.get(fight.board[i].id);
    if (prev !== undefined) movedSlot.set(prev, i);
  }
  // The hidden chest travels with the card it hides behind, so sorting never buries it under Steel / Crystal.
  if (fight.hiddenChestSlot !== null && fight.hiddenChestSlot !== undefined) {
    const nextChest = movedSlot.get(fight.hiddenChestSlot);
    if (nextChest !== undefined) fight.hiddenChestSlot = nextChest;
  }
  if (fight.connections.length > 0) {
    const remapped: BoardConnection[] = [];
    const seenPairs = new Set<string>();
    for (const edge of fight.connections) {
      const nextA = movedSlot.get(edge.positionA);
      const nextB = movedSlot.get(edge.positionB);
      if (nextA === undefined || nextB === undefined || nextA === nextB) continue;
      const lo = Math.min(nextA, nextB);
      const hi = Math.max(nextA, nextB);
      const key = `${lo}-${hi}`;
      if (seenPairs.has(key)) continue;
      seenPairs.add(key);
      remapped.push({ ...edge, positionA: lo, positionB: hi });
    }
    fight.connections = remapped;
  }
  return movedSlot;
};

const stampFreshMarks = (
  board: LabCard[],
  count: number,
  rng: () => number,
  exclude?: ReadonlySet<number>
): number[] => {
  // Never bait a self-hit: Spike Traps, Dare chests, Bombs and armed Lethal Traps (passed via `exclude`) take no Mark.
  const eligible = Array.from({ length: board.length }, (_, i) => i).filter(
    i =>
      !isLabCardMarked(board[i]) &&
      !isSlotOrchard(board[i]) &&
      !isCardUnmatchable(board[i]) &&
      board[i].material !== 'steel' &&
      !board[i].isTrapSpike &&
      !board[i].isCursedChest &&
      !board[i].isTrapBomb &&
      !board[i].isBombedChest &&
      !exclude?.has(i)
  );
  // Prefer plain cards before Wilds / the Golden Ball.
  const plain = shuffle(eligible.filter(i => !board[i].isWild && !board[i].isGoldenBall), rng);
  const rest = shuffle(eligible.filter(i => board[i].isWild || board[i].isGoldenBall), rng);
  const candidates = [...plain, ...rest].slice(0, count);
  for (const s of candidates) {
    board[s] = { ...board[s], marked: true, magnet: true };
  }
  return candidates;
};

/** Slots holding a live armed trap (enemy traps + the Dare's Lethal Trap card). */
const liveTrapSlotSet = (fight: LabFightState): Set<number> => {
  const out = new Set<number>(fight.activeTrapSlots ?? []);
  const lethal = asFightRt(fight).dareRuntime?.lethalTrap;
  if (lethal) {
    const idx = fight.board.findIndex(c => c.id === lethal.cardId);
    if (idx >= 0) out.add(idx);
  }
  return out;
};

/** Re-sync ALL card-attached slot pointers after gravity (Falling Tiles), sorting (Neat Freak), shrink, or solvency swaps! */
const resyncBoardMetadataSlots = (fight: LabFightState): void => {
  const rt = asFightRt(fight);
  const boardLen = fight.board.length;

  const eggIdx = fight.goldenEggCardId
    ? fight.board.findIndex(c => c.id === fight.goldenEggCardId)
    : fight.board.findIndex(c => Boolean(c.goldenEgg) || c.orchardKind === 'golden_egg');
  fight.goldenEggSlot = eggIdx >= 0 ? eggIdx : null;
  fight.goldenEggCardId = eggIdx >= 0 ? fight.board[eggIdx].id : null;

  const ballById = fight.goldenBallCardId ? fight.board.findIndex(c => c.id === fight.goldenBallCardId) : -1;
  // Fall back to the live Golden Ball card when the id pointer went stale (e.g. after a Phoenix wipe).
  const ballIdx = ballById >= 0 ? ballById : fight.board.findIndex(c => Boolean(c.isGoldenBall));
  fight.goldenBallSlot = ballIdx >= 0 ? ballIdx : null;
  fight.goldenBallCardId = ballIdx >= 0 ? fight.board[ballIdx].id : null;

  const cryoIdx = fight.board.findIndex(c => (c.frozen ?? 0) > 0);
  fight.cryoSlot = cryoIdx >= 0 ? cryoIdx : null;

  // Keep oiledSlots synchronized with live oil-stamped cards on the board!
  fight.oiledSlots = [];
  for (let i = 0; i < boardLen; i++) {
    if (isLiveOilCard(fight.board[i])) {
      fight.oiledSlots.push(i);
    }
  }

  // Prune or rebind stale/orphaned/Steel/Wild/Orchard/Hazard `twinOf` pointers on the live board!
  for (let i = 0; i < boardLen; i++) {
    const c = fight.board[i];
    if (!c?.twinOf) continue;
    if (c.isWild || hasLabWildMask(c) || isCardUnmatchable(c) || isSlotAoEImmune(c, false) || isTwinHazard(c)) {
      fight.board[i] = { ...c, twinOf: undefined };
      continue;
    }
    const isMatchingPartner = (other: LabBoardCard | undefined, j: number) =>
      j !== i &&
      Boolean(other) &&
      !other!.isWild &&
      !hasLabWildMask(other!) &&
      !isCardUnmatchable(other!) &&
      !isSlotAoEImmune(other!, false) &&
      !isTwinHazard(other) &&
      fight.activeAttributes.every(attr => other![attr] === c[attr]);
    const existingIdx = fight.board.findIndex((other, j) => other?.id === c.twinOf && isMatchingPartner(other, j));
    if (existingIdx >= 0) continue;
    const rebindPartner = fight.board.find((other, j) => isMatchingPartner(other, j));
    if (rebindPartner) {
      fight.board[i] = { ...c, twinOf: rebindPartner.id };
    } else {
      fight.board[i] = { ...c, twinOf: undefined };
    }
  }
  // Keep Twin pairs marked both ways so both partners show the Twin badge.
  for (let i = 0; i < boardLen; i++) {
    const c = fight.board[i];
    if (!c?.twinOf) continue;
    const j = fight.board.findIndex(o => o?.id === c.twinOf);
    if (j >= 0 && j !== i && !fight.board[j].twinOf) fight.board[j] = { ...fight.board[j], twinOf: c.id };
  }

  // Re-sync Enemy Runtime card pointers (`activeBombs`, `activeCrystalQuills`) immutably (safe under `deepFreeze`!)
  const activeTraps = new Set<number>();
  if (rt.enemyRuntime) {
    const syncedBombs = [];
    for (const bomb of rt.enemyRuntime.activeBombs) {
      const idx = fight.board.findIndex(c => c.id === bomb.cardId);
      if (idx >= 0) {
        syncedBombs.push({ ...bomb, slot: idx });
        activeTraps.add(idx);
      }
    }

    const nextCrystalQuills = rt.enemyRuntime.activeAbilities.includes('boss_quill_star')
      ? fight.board.filter(c => Boolean(c.isCrystalLocked)).length
      : rt.enemyRuntime.activeCrystalQuills;

    rt.enemyRuntime = {
      ...rt.enemyRuntime,
      activeBombs: syncedBombs,
      activeCrystalQuills: nextCrystalQuills,
    };
  }

  // Re-sync Crimson Dare card pointers (`lethalTrap`, `bombedChest`) immutably (safe under `deepFreeze`!)
  if (rt.dareRuntime) {
    let nextLethalTrap = rt.dareRuntime.lethalTrap;
    if (nextLethalTrap) {
      const ltIdx = fight.board.findIndex(c => c.id === nextLethalTrap!.cardId);
      if (ltIdx >= 0) {
        nextLethalTrap = { ...nextLethalTrap, slot: ltIdx };
        activeTraps.add(ltIdx);
      } else {
        nextLethalTrap = null;
      }
    }
    let nextBombedChest = rt.dareRuntime.bombedChest;
    if (nextBombedChest) {
      const bcIdx = fight.board.findIndex(c => c.id === nextBombedChest!.cardId);
      if (bcIdx >= 0) {
        nextBombedChest = { ...nextBombedChest, slot: bcIdx };
        activeTraps.add(bcIdx);
      } else {
        nextBombedChest = null;
      }
    }
    rt.dareRuntime = {
      ...rt.dareRuntime,
      lethalTrap: nextLethalTrap,
      bombedChest: nextBombedChest,
    };
  }

  for (let i = 0; i < boardLen; i++) {
    const c = fight.board[i];
    if (c?.isTrapBomb || c?.isTrapSpike) activeTraps.add(i);
  }
  fight.activeTrapSlots = [...activeTraps];

  // Clamp hiddenChestSlot, bingoStampedSlots & connections strictly in-bounds
  if (fight.hiddenChestSlot !== null && fight.hiddenChestSlot !== undefined && fight.hiddenChestSlot >= boardLen) {
    fight.hiddenChestSlot = null;
  }
  if (fight.bingoStampedSlots && fight.bingoStampedSlots.length > 0) {
    fight.bingoStampedSlots = fight.bingoStampedSlots.filter(s => s >= 0 && s < boardLen);
  }
  if (fight.connections.length > 0) {
    fight.connections = fight.connections.filter(
      e => e.positionA >= 0 && e.positionA < boardLen && e.positionB >= 0 && e.positionB < boardLen && e.positionA !== e.positionB
    );
  }
};

export interface FinalizeLabBoardStateOptions {
  mandatoryTargetSlots?: readonly (number | null | undefined)[];
  avoidSpikes?: boolean;
  /** Skip mid-fight Double-Dip Sap boost on solvency-swapped cards (used during `startLabFloor`, which boosts all opening Sticky cards right afterward). */
  skipSapBoost?: boolean;
}

/**
 * Universal Post-Mutation Solvency Gate (called unconditionally at the end of EVERY board mutator!):
 *  1. Hydrates missing `deckState` from `run.deck` (or canonical 81-card deck)
 *  2. Resyncs ALL card-attached pointers (`goldenEgg`, `goldenBall`, `cryo`, `oiledSlots`, `activeBombs`,
 *     `gleamSlot`, `lethalTrap`, `bombedChest`, `activeTrapSlots`, `activeCrystalQuills`, `connections`)
 *  3. Clamps all `mandatoryTargetSlots` OOB-safe, projects canonical inactive traits onto every card,
 *     enforces `u <= maxClassU` on tiny boards (`N <= 6`), and runs `resolveDeckSafeSolvency`
 *  4. Re-projects inactive traits after swaps, syncs `run.deck`, and resyncs pointers one final time!
 */
export const finalizeLabBoardState = (
  fightInput: LabFightState,
  runInput?: LabRunState | null,
  rngInput?: () => number,
  opts?: FinalizeLabBoardStateOptions
): { fight: LabFightRuntimeState; run?: LabRunState; witnessSet: number[] } => {
  const fight: LabFightRuntimeState = Object.isFrozen(fightInput)
    ? {
        ...asFightRt(fightInput),
        board: [...fightInput.board],
        connections: [...fightInput.connections],
        oiledSlots: [...(fightInput.oiledSlots ?? [])],
        activeTrapSlots: [...(fightInput.activeTrapSlots ?? [])],
      }
    : asFightRt(fightInput);
  const run = runInput ? (Object.isFrozen(runInput) ? { ...runInput } : runInput) : undefined;
  const localRngState = {
    rngState: ((fight.cardSeq + 1) * 0x9e3779b1 ^ (fight.board.length * 0x85ebca6b) ^ (fight.matches + 7)) | 0,
  };
  const rng = rngInput ?? (run ? () => nextLabRand(run) : () => nextLabRand(localRngState));

  resyncBoardMetadataSlots(fight);
  const boardLen = fight.board.length;
  if (boardLen < 3) {
    return { fight, ...(run ? { run } : {}), witnessSet: [] };
  }

  let deckState: LabDeckState =
    fight.deckState ??
    createFightDeckState(
      run?.deck && run.deck.length > 0 ? run.deck : createInitialRunDeck(rng),
      rng,
      Math.max(1, fight.cardSeq + 1)
    );

  // Project inactive / simplified traits onto every board card BEFORE solvency checks
  fight.board = fight.board.map(c => projectCardTraits(c, fight.activeAttributes, fight.simplifiedTrait));

  // Enforce strict maxClassU ceiling on tiny boards (e.g., N=6 allows <= 1 unmatchable!) before solvency
  const maxClassU = boardLen <= 6 ? 1 : boardLen <= 9 ? 3 : boardLen <= 12 ? 5 : boardLen <= 15 ? 6 : 7;
  let uSlots = fight.board
    .map((c, idx) => (isCardUnmatchable(c) ? idx : -1))
    .filter(idx => idx >= 0);
  if (uSlots.length > maxClassU) {
    for (let k = uSlots.length - 1; k >= maxClassU; k--) {
      const idx = uSlots[k];
      const cur = fight.board[idx];
      if (!cur) continue;
      fight.board[idx] = {
        ...cur,
        locked: false,
        frozen: 0,
        isCrystalLocked: false,
        crystalHitsLeft: 0,
        material: cur.material === 'steel' ? 'paper' : cur.material,
      };
    }
    resyncBoardMetadataSlots(fight);
  }

  // Gather & clamp OOB-safe mandatory target slots
  const mandatorySet = new Set<number>();
  const addMandatory = (slot: number | null | undefined) => {
    if (typeof slot === 'number' && Number.isInteger(slot) && slot >= 0 && slot < boardLen) {
      mandatorySet.add(slot);
    }
  };
  for (const s of opts?.mandatoryTargetSlots ?? []) addMandatory(s);
  addMandatory(fight.dareRuntime?.lethalTrap?.slot);
  addMandatory(fight.dareRuntime?.bombedChest?.slot);
  addMandatory(foeTargetSlot(fight));
  for (const b of fight.enemyRuntime?.activeBombs ?? []) addMandatory(b.slot);
  // Cairn Turtle Middle Spot & Corgi Golden Ball secondary guarantees:
  // Always keep hero targets in `mandatoryTargetSlots` for eviction protection, AND if a higher-priority
  // trap/Brain/Gleam target took `primaryMandatory`, run a second witness-protected solvency pass below
  // so Cairn Turtle never deadlocks with `s4=0` on `boss_all_brains`/`bomb_trapper`/`gleam_warmup`!
  const heroTargetSlots: number[] = [];
  const isCairnBoard = run?.fighter === 'Cairn Turtle' || (!run && fight.cairnSlot !== undefined);
  if (isCairnBoard) {
    const cairnIdx = fight.cairnSlot ?? run?.cairnSlot ?? HERO_CAIRN_SLOT;
    if (cairnIdx >= 0 && cairnIdx < boardLen) {
      const cairnCard = fight.board[cairnIdx];
      if (cairnCard && !isCardUnmatchable(cairnCard) && !isSlotOrchard(cairnCard)) {
        addMandatory(cairnIdx);
        heroTargetSlots.push(cairnIdx);
      }
    }
  }
  if (run?.fighter === 'Corgi' && typeof fight.goldenBallSlot === 'number') {
    const ballIdx = fight.goldenBallSlot;
    if (ballIdx >= 0 && ballIdx < boardLen) {
      const ballCard = fight.board[ballIdx];
      if (ballCard && !isCardUnmatchable(ballCard) && !isSlotOrchard(ballCard)) {
        addMandatory(ballIdx);
        if (!heroTargetSlots.includes(ballIdx)) heroTargetSlots.push(ballIdx);
      }
    }
  }
  const mandatorySlots = [...mandatorySet];
  const primaryMandatory = mandatorySlots[0] ?? null;
  const preSolvIds = new Set(fight.board.map(c => c.id));

  const solv = resolveDeckSafeSolvency(
    fight.board as LabBoardCard[],
    deckState,
    fight.activeAttributes,
    {
      simplifiedTrait: fight.simplifiedTrait,
      mandatoryTargetSlot: primaryMandatory,
      ...(mandatorySlots.length > 0 ? { mandatoryTargetSlots: mandatorySlots } : {}),
      avoidSpikes: opts?.avoidSpikes ?? true,
      requireOrchardFree: true,
      rng,
    }
  );

  // Always project canonical inactive traits after solvency swaps (eliminates raw deck-card trait leaks!)
  fight.board = solv.board.map(c => projectCardTraits(c, fight.activeAttributes, fight.simplifiedTrait));
  deckState = solv.deckState;

  // Second pass: if a higher-priority foe/trap target took `primaryMandatory` and left Cairn Slot 4
  // (or Corgi Golden Ball) with 0 valid Sets, guarantee a hero-target Set while protecting pass-1's witness Set!
  const protectedWitness = new Set<number>([...solv.witnessSet, ...mandatorySlots]);
  for (const heroTarget of heroTargetSlots) {
    if (heroTarget === primaryMandatory) continue;
    const hCard = fight.board[heroTarget];
    if (!hCard || isCardUnmatchable(hCard) || isSlotOrchard(hCard)) continue;
    const curSets = allValidSetsWithWilds(fight.board as readonly LabBoardCard[], fight.activeAttributes);
    const hasHeroSetNow = curSets.some(
      s => s.includes(heroTarget) && s.every(i => !isCardUnmatchable(fight.board[i]))
    );
    if (hasHeroSetNow) continue;

    const pass2Protected = [...new Set([heroTarget, ...protectedWitness])];
    const solv2 = resolveDeckSafeSolvency(
      fight.board as LabBoardCard[],
      deckState,
      fight.activeAttributes,
      {
        simplifiedTrait: fight.simplifiedTrait,
        mandatoryTargetSlot: heroTarget,
        mandatoryTargetSlots: pass2Protected,
        avoidSpikes: opts?.avoidSpikes ?? true,
        requireOrchardFree: true,
        rng,
      }
    );
    const candBoard = solv2.board.map(c =>
      projectCardTraits(c, fight.activeAttributes, fight.simplifiedTrait)
    );
    const candSets = allValidSetsWithWilds(candBoard as readonly LabBoardCard[], fight.activeAttributes);
    const heroSolved = candSets.some(
      s => s.includes(heroTarget) && s.every(i => !isCardUnmatchable(candBoard[i]))
    );
    const primaryStillSolved =
      primaryMandatory === null ||
      candSets.some(
        s => s.includes(primaryMandatory) && s.every(i => !isCardUnmatchable(candBoard[i]))
      );
    if (heroSolved && primaryStillSolved) {
      fight.board = candBoard;
      deckState = solv2.deckState;
      for (const ws of solv2.witnessSet) protectedWitness.add(ws);
    }
  }

  let witnessSet: number[] = [...solv.witnessSet];
  const witnessValid =
    witnessSet.length === 3 &&
    new Set(witnessSet).size === 3 &&
    witnessSet.every(i => i >= 0 && i < fight.board.length && !isCardUnmatchable(fight.board[i])) &&
    isValidLabCombination(
      witnessSet.map(i => fight.board[i]),
      fight.activeAttributes
    );
  if (!witnessValid) {
    const seqRef = { cardSeq: fight.cardSeq };
    fight.board = ensureLabBoardHasSet(fight.board, [...fight.activeAttributes], rng, seqRef).map(c =>
      projectCardTraits(c, fight.activeAttributes, fight.simplifiedTrait)
    );
    fight.cardSeq = seqRef.cardSeq;
    const found = allValidSetsWithWilds(fight.board as readonly LabBoardCard[], fight.activeAttributes);
    witnessSet = found[0] ? [...found[0]] : [];
  }

  fight.deckState = deckState;
  if (run) {
    // Double-Dip Sap: mid-fight solvency swaps materialize fresh deck cards at base Sticky=2; apply +sapBonus once!
    const sapBonus = opts?.skipSapBoost ? 0 : relicCount(run, 'double-dip-sap');
    if (sapBonus > 0) {
      for (let i = 0; i < fight.board.length; i++) {
        const c = fight.board[i];
        if (c && !preSolvIds.has(c.id) && ((c.stickyCharges ?? 0) > 0 || (c.health ?? 1) > 1)) {
          const cur = c.stickyCharges ?? c.health ?? 2;
          fight.board[i] = { ...c, stickyCharges: cur + sapBonus, health: cur + sapBonus };
        }
      }
    }
    run.deck = deckState.deck;
    if (hasLabWeapon(run, 'neat-freak')) {
      const moved = sortBoardNeatFreakInPlace(fight);
      witnessSet = witnessSet.map(i => moved.get(i) ?? i);
    }
  }
  resyncBoardMetadataSlots(fight);
  return { fight, ...(run ? { run } : {}), witnessSet };
};

/** Ensures Corgi always has a live Golden Ball on a matchable non-Orchard non-Steel card (post-solvency conservation). */
const ensureCorgiGoldenBall = (
  fight: LabFightRuntimeState,
  run: LabRunState,
  rng: () => number
): void => {
  if (run.fighter !== 'Corgi' || fight.foeHp <= 0) return;
  const validBallIdx = fight.board.findIndex(
    c => Boolean(c.isGoldenBall) && !isSlotOrchard(c) && !isCardUnmatchable(c) && c.material !== 'steel'
  );
  if (validBallIdx >= 0) {
    fight.goldenBallSlot = validBallIdx;
    fight.goldenBallCardId = fight.board[validBallIdx].id;
    return;
  }
  for (let i = 0; i < fight.board.length; i++) {
    if (fight.board[i]?.isGoldenBall) {
      fight.board[i] = { ...fight.board[i], isGoldenBall: false };
    }
  }
  const openSlots = Array.from({ length: fight.board.length }, (_, i) => i).filter(
    i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && fight.board[i].material !== 'steel'
  );
  const openBall = pickGoldenBallSlot(fight.board, fight.activeAttributes, openSlots, rng);
  if (openBall !== undefined) {
    fight.board[openBall] = { ...fight.board[openBall], isGoldenBall: true };
    fight.goldenBallSlot = openBall;
    fight.goldenBallCardId = fight.board[openBall].id;
  } else {
    fight.goldenBallSlot = null;
    fight.goldenBallCardId = null;
  }
};

/**
 * Pinned Middle Spot index — Bug B5 FIXED!
 * Permanently pinned to logical slot 4 (`HERO_CAIRN_SLOT`, row 1 col 1) across all valid board sizes 6..18
 * so Field Stone (15) or Trash Compactor (6) NEVER teleports Cairn Turtle's upgraded Spot Power!
 */
export const centerSlotForBoard = (boardLen: number, _cols = LAB_GRID_COLS): number => {
  if (boardLen > HERO_CAIRN_SLOT) return HERO_CAIRN_SLOT;
  return Math.max(0, Math.floor(boardLen / 2));
};

// ─── Sequential Fresh-Refill Wave Count & Overcharge Formula ─────────────────

/**
 * Unifies `effPct + freeProcs * 100` into sequential fresh-card waves (`<= 9`) + 1:1 overcharge (`> 900%`).
 * When an entropy context `{ fight, channel }` is provided, routes the probabilistic remainder (`1..99%`)
 * through `rollEntropyProc` (`src/lab/entropy.ts`) while keeping `0%` and `100%+` strictly exact!
 */
export const resolveSeqProcCount = (
  effPct: number,
  freeProcs: number,
  rng: () => number,
  entropyCtx?: { fight: LabFightState; channel: LabEntropyChannel }
): { waves: number; overchargeMult: number; totalPct: number } => {
  const totalPct = Math.max(0, effPct) + Math.max(0, freeProcs) * 100;
  if (totalPct <= 0) return { waves: 0, overchargeMult: 1, totalPct: 0 };
  if (totalPct > LAB_MAX_PRIMARY_SEQ_WAVES * 100) {
    return {
      waves: LAB_MAX_PRIMARY_SEQ_WAVES,
      overchargeMult: totalPct / (LAB_MAX_PRIMARY_SEQ_WAVES * 100),
      totalPct,
    };
  }
  const guaranteed = Math.floor(totalPct / 100);
  const rem = totalPct - guaranteed * 100;
  let extra = 0;
  if (rem > 0) {
    if (entropyCtx && shouldUseEntropy(rem)) {
      const rolled = rollEntropyProc(entropyCtx.fight.procAccum ?? {}, entropyCtx.channel, rem, rng);
      entropyCtx.fight.procAccum = { ...rolled.nextState } as Record<string, number>;
      extra = rolled.triggered ? 1 : 0;
    } else {
      extra = rng() * 100 < rem ? 1 : 0;
    }
  }
  return {
    waves: Math.min(LAB_MAX_PRIMARY_SEQ_WAVES, guaranteed + extra),
    overchargeMult: 1,
    totalPct,
  };
};

// ─── Run Lifecycle ───────────────────────────────────────────────────────────

/** 1:1 Character Start — pick any of the 15 rule-breaking heroes, get their Passive + 2 unique weapons! */
export const createLabRunForFighter = (
  fighter: CharacterName,
  seed = 4242,
  opts?: {
    difficulty?: LabDifficultyId;
    unlockedItems?: readonly string[];
    isFirstRun?: boolean;
    extraRequiredTraits?: readonly LabRequiredTrait[];
  }
): LabRunState => {
  const passive = getLabFighterPassive(fighter);
  const difficulty = opts?.difficulty ?? 'standard';
  const rngHolder = { rngState: seed | 0 };
  const rng = () => nextLabRand(rngHolder);

  const slotPower = new Array<number>(LAB_MAX_BOARD).fill(0);
  for (const entry of passive.starterSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  if (fighter === 'Cairn Turtle') {
    slotPower[HERO_CAIRN_SLOT] = Math.max(slotPower[HERO_CAIRN_SLOT] ?? 0, HERO.turtleStart);
  }
  const boardSlotStamps = new Array<BoardSlotStamp>(LAB_MAX_BOARD).fill('none');
  if (fighter === 'Cairn Turtle') {
    boardSlotStamps[HERO_CAIRN_SLOT] = 'cairn';
  }

  const requiredTraits: LabRequiredTrait[] = [
    ...(passive.requiredTrait ? [passive.requiredTrait] : []),
    ...(opts?.extraRequiredTraits ?? []),
  ];
  const boss = pickBossForRun(seed);
  const floorTraitPlan = generateRunTraitPlan(
    seed, difficulty, requiredTraits, opts?.isFirstRun ?? false, boss.abilityId === 'boss_tri_hydra' ? 'color' : undefined
  );

  // Pre-roll climb alien roster (Floors 1-5) & Peak Boss (Floor 6) deterministically from seed!
  const usedSlugs = new Set<string>();
  const floorEnemySlugs: Record<number, string> = {};
  for (let f = 1; f <= 5; f++) {
    const alien = pickAlienForFloor(f, seed, difficulty, usedSlugs);
    floorEnemySlugs[f] = alien.slug;
    usedSlugs.add(alien.slug);
  }
  const selectedBossSlug = boss.slug;

  const maxHearts = passive.maxHearts ?? HERO.defaultMaxHearts;
  const maxWeapons = passive.maxWeapons ?? HERO.defaultMaxWeapons;
  const weapons = [...passive.starterWeapons];
  const weaponSlots: LabWeaponSlot[] = weapons.map((id, idx) => ({ uid: `slot-${idx}-${id}`, id, level: 1 }));
  const weaponLevels = syncWeaponLevelsMap(weaponSlots);
  const deck = createInitialLabDeck(rng);

  const initialRun: LabRunRuntimeState = {
    runId: `lab-${seed}-${passive.id}`,
    seed,
    rngState: rngHolder.rngState,
    presetId: passive.id,
    fighter,
    difficulty,
    unlockedItems: [...(opts?.unlockedItems ?? [])],
    ...(opts?.isFirstRun ? { isFirstRun: true } : {}),
    floorTraitPlan,
    floor: 1,
    phase: 'fight',
    hearts: maxHearts,
    maxHearts,
    coins: passive.starterCoins,
    hints: LAB_STARTING_HINTS, // Strictly 3 Hints on ALL 15 heroes (Bug B8)!
    retriesLeft: LAB_MAX_RETRIES,
    floorEntrySnapshot: null,
    weapons,
    weaponLevels,
    evolvedWeapons: [],
    evolvedBranches: {},
    weaponSlots,
    weaponMastery: {},
    relics: [],
    slotPower,
    boardSlotStamps,
    deck,
    maxWeapons,
    freeShopRolls: passive.freeShopRolls ?? 0,
    clockSpeedMult: passive.clockSpeedMult ?? 1,
    clockStartMult: passive.clockStartMult ?? 1,
    bloodShopHearts: Boolean(passive.bloodShopHearts),
    mirrorBoard: Boolean(passive.mirrorBoard),
    zeroBaseMatchDmg: Boolean(passive.zeroBaseMatchDmg),
    penguinLaserBonus: 0,
    penguinRainbows: 0,
    axolotlEchoBonus: 0,
    cairnSlot: fighter === 'Cairn Turtle' ? HERO_CAIRN_SLOT : undefined,
    goldenBallSlot: null,
    challengeProgress: {},
    activeDares: [],
    dareRuntime: createCrimsonDareRuntimeState(),
    craftRemove5Uses: 0,
    craftRetriggerPackUses: 0,
    lastChameleonPattern: null,
    selectedBossSlug,
    floorEnemySlugs,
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
      frostbiteShivDmg: 0,
      smeltersEchoPct: 0,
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
      retriesUsed: 0,
      floorAttempt: 1,
      shopFunnel: {
        visits: 0,
        offersSeen: 0,
        archOffersSeen: 0,
        nonSigRelicsSeen: 0,
        craftsSeen: 0,
        buys: 0,
        archBuys: 0,
        rerolls: 0,
        freeRerolls: 0,
        whiffShops: 0,
        chestsOpened: 0,
        _sawArchThisVisit: false,
      },
      shopOffers: { lastShop: [], lastChest: [], offeredRunItems: [] },
      activeShopLog: null,
      lastShopLog: null,
    },
  };
  return initialRun;
};

/**
 * Truly Neutral Hero Run Factory (`balance_system_spec.md` §B.2):
 * Zero static hero passive or `fitsLabHero` bias so neutral archetype & weapon evaluations are 100% pure!
 */
export const createNeutralLabRun = (
  seed = 4242,
  opts?: {
    difficulty?: LabDifficultyId;
    coreWeapons?: readonly string[];
    requiredTrait?: LabRequiredTrait;
    extraRequiredTraits?: readonly LabRequiredTrait[];
    unlockedItems?: readonly string[];
  }
): LabRunState => {
  const extraReq: LabRequiredTrait[] = [
    ...(opts?.requiredTrait ? [opts.requiredTrait] : []),
    ...(opts?.extraRequiredTraits ?? []),
  ];
  const base = createLabRunForFighter(NEUTRAL_SIM_FIGHTER, seed, {
    difficulty: opts?.difficulty,
    unlockedItems: opts?.unlockedItems,
    extraRequiredTraits: extraReq,
  });
  const weapons = [...new Set(opts?.coreWeapons ?? [])];
  const weaponSlots: LabWeaponSlot[] = weapons.map((id, idx) => ({ uid: `slot-${idx}-${id}`, id, level: 1 }));
  return {
    ...base,
    weapons,
    weaponLevels: syncWeaponLevelsMap(weaponSlots),
    weaponSlots,
  };
};

export const createLabRun = (
  presetId: LabPresetId = 'links_coins_bombs',
  seed = 4242,
  fighterOverride?: CharacterName
): LabRunState => {
  const preset = LAB_PRESETS.find(p => p.id === presetId) ?? LAB_PRESETS[0];
  const fighter = fighterOverride ?? preset.fighter;
  const base = createLabRunForFighter(fighter, seed);
  const slotPower = [...base.slotPower];
  for (const entry of preset.startingSlotPower ?? []) {
    if (entry.slot >= 0 && entry.slot < LAB_MAX_BOARD) {
      slotPower[entry.slot] = entry.power;
    }
  }
  const weapons = [...preset.weapons];
  const evolvedWeapons = [...(preset.evolvedWeapons ?? [])];
  const evolvedBranches: Record<string, 'A' | 'B'> = Object.fromEntries(evolvedWeapons.map(id => [id, 'A' as const]));
  const weaponSlots: LabWeaponSlot[] = weapons.map((id, idx) => ({
    uid: `slot-${idx}-${id}`,
    id,
    ...(evolvedBranches[id] ? { evolvedBranch: evolvedBranches[id] } : {}),
  }));
  return {
    ...base,
    runId: `lab-${seed}-${preset.id}`,
    presetId: preset.id,
    coins: preset.startingCoins,
    weapons,
    evolvedWeapons,
    evolvedBranches,
    weaponSlots,
    relics: [...preset.relics],
    slotPower,
    attrs: {
      ...base.attrs,
      luck: preset.startingLuck ?? 0,
      startingLinks: preset.startingLinks,
      totalCoinsEarned: preset.startingCoins,
    },
  };
};

export const startLabFloor = (
  from: LabRunState,
  opts?: {
    foeMaxHpOverride?: number;
    coopPartySize?: number;
    preserveEntrySnapshot?: boolean;
    rejoining?: boolean;
    forceHiddenChestSlot?: number;
  }
): { run: LabRunState; fight: LabFightState } => {
  const run = from.pendingTreasure && from.pendingTreasure.floor < from.floor ? cashLabChest(from) : from;
  const carriedLocks = run.shop
    ? run.shop.offers.filter(o => !o.sold && o.locked).map(o => ({ ...o }))
    : run.lockedShopOffers;

  const prevRt = asRunRt(run);
  const finalizingShop = !opts?.rejoining && !opts?.preserveEntrySnapshot;
  const finalizedLastShopLog: LabShopVisitLog | null = finalizingShop
    ? run.stats.activeShopLog
      ? finalizeShopVisitLog(run.stats.activeShopLog, {
          coinsOut: run.coins,
          heartsOut: run.hearts,
          maxHeartsOut: run.maxHearts,
          lockedOutIds: carriedLocks.map(o => o.itemId),
          leftInShop: false,
        })
      : cloneShopVisitLog(run.stats.lastShopLog)
    : cloneShopVisitLog(run.stats.lastShopLog);
  // Gate D: finalize whiff-shop tracking when leaving a Shop visit into combat (before snapshot so retries don't double-count!)
  const preFightStats: LabRunState['stats'] = {
    ...run.stats,
    floorAttempt: finalizingShop ? 1 : (run.stats.floorAttempt ?? 1),
    activeShopLog: finalizingShop ? null : cloneShopVisitLog(run.stats.activeShopLog),
    lastShopLog: finalizedLastShopLog,
    ...(run.stats.shopFunnel
      ? {
          shopFunnel: {
            ...run.stats.shopFunnel,
            whiffShops:
              run.stats.shopFunnel.whiffShops +
              (!opts?.rejoining && run.shop !== null && !run.stats.shopFunnel._sawArchThisVisit ? 1 : 0),
            _sawArchThisVisit: false,
          },
        }
      : null),
    ...(run.stats.shopOffers
      ? {
          shopOffers: {
            lastShop: [...run.stats.shopOffers.lastShop],
            lastChest: [...run.stats.shopOffers.lastChest],
            offeredRunItems: [...run.stats.shopOffers.offeredRunItems],
          },
        }
      : null),
  };
  const cloneStatsForSnap = (st: LabRunState['stats']): LabRunState['stats'] => ({
    ...st,
    activeShopLog: null,
    lastShopLog: cloneShopVisitLog(st.lastShopLog),
    ...(st.shopFunnel ? { shopFunnel: { ...st.shopFunnel } } : null),
    ...(st.shopOffers
      ? {
          shopOffers: {
            lastShop: [...st.shopOffers.lastShop],
            lastChest: [...st.shopOffers.lastChest],
            offeredRunItems: [...st.shopOffers.offeredRunItems],
          },
        }
      : null),
  });
  const entrySnapshot: NonNullable<LabRunState['floorEntrySnapshot']> = (opts?.preserveEntrySnapshot || opts?.rejoining) && run.floorEntrySnapshot
    ? run.floorEntrySnapshot
    : {
        floor: run.floor,
        hearts: run.hearts,
        maxHearts: run.maxHearts,
        coins: run.coins,
        hints: run.hints,
        weapons: [...run.weapons],
        weaponLevels: syncWeaponLevelsMap(syncWeaponSlots(run)),
        evolvedWeapons: [...run.evolvedWeapons],
        evolvedBranches: run.evolvedBranches ? { ...run.evolvedBranches } : {},
        weaponSlots: syncWeaponSlots(run),
        weaponMastery: run.weaponMastery ? { ...run.weaponMastery } : {},
        relics: [...run.relics],
        slotPower: [...run.slotPower],
        boardSlotStamps: run.boardSlotStamps ? [...run.boardSlotStamps] : undefined,
        cairnSlot: run.cairnSlot,
        deck: run.deck ? run.deck.map(c => ({ ...c, stamps: c.stamps ? [...c.stamps] : undefined, wildMask: c.wildMask ? { ...c.wildMask } : undefined })) : undefined,
        challengeProgress: run.challengeProgress ? { ...run.challengeProgress } : {},
        penguinLaserBonus: run.penguinLaserBonus ?? 0,
        penguinRainbows: run.penguinRainbows ?? 0,
        axolotlEchoBonus: run.axolotlEchoBonus ?? 0,
        attrs: { ...run.attrs },
        burnedCardsCarry: prevRt.burnedCardsCarry ?? 0,
        horizonStickyCleared: prevRt.horizonStickyCleared ?? 0,
        horizonStickyDmgPct: prevRt.horizonStickyDmgPct ?? 0,
        stats: cloneStatsForSnap(preFightStats),
        floorDamageHistoryLen: run.floorDamageHistory?.length ?? 0,
        rngState: run.rngState,
        lastChameleonPattern: prevRt.lastChameleonPattern ?? null,
        activeDares: run.activeDares ? [...run.activeDares] : [],
        dareRuntime: cloneDareRuntime(prevRt.dareRuntime),
        prismVeilNextFloor: run.prismVeilNextFloor,
        freeEvoTokens: run.freeEvoTokens,
      };

  const nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    stats: preFightStats,
    weaponSlots: syncWeaponSlots(run),
    weaponLevels: syncWeaponLevelsMap(syncWeaponSlots(run)),
    weaponMastery: run.weaponMastery ? { ...run.weaponMastery } : {},
    evolvedBranches: run.evolvedBranches ? { ...run.evolvedBranches } : {},
    challengeProgress: run.challengeProgress ? { ...run.challengeProgress } : {},
    phase: 'fight',
    pendingTreasure: null,
    retriesLeft: run.retriesLeft ?? LAB_MAX_RETRIES,
    floorEntrySnapshot: entrySnapshot,
    lockedShopOffers: carriedLocks,
  };

  // Piggy Bank: entering each floor pays +15% interest on saved coins (up to +30¢ per stack)!
  const piggyCount = relicCount(nextRun, 'piggy-bank');
  if (!opts?.rejoining && piggyCount > 0 && nextRun.coins > 0) {
    const interest = Math.min(30 * piggyCount, Math.floor(nextRun.coins * 0.15 * piggyCount));
    if (interest > 0) {
      nextRun.coins += interest;
      nextRun.attrs.totalCoinsEarned += interest;
    }
  }

  const rng = () => nextLabRand(nextRun);
  const floorSlug = nextRun.floor === LAB_FINAL_FLOOR
    ? nextRun.selectedBossSlug
    : nextRun.floorEnemySlugs?.[nextRun.floor];
  const enemy = labEnemyFor(nextRun.floor, nextRun.difficulty, {
    seed: nextRun.seed,
    slug: floorSlug,
    traitPlan: nextRun.floorTraitPlan,
  });

  const partyMult = Math.max(1, Math.min(8, Math.floor(opts?.coopPartySize ?? 1)));
  const foeHpMult =
    1 +
    relicCount(nextRun, 'dread-banner') * 0.1;
  // Host-authoritative Co-op Dread Banner HP (`#25`): `foeMaxHpOverride` already includes party Dread Banners!
  const effectiveMaxHp = Math.max(
    1,
    Math.round(opts?.foeMaxHpOverride ?? enemy.hp * partyMult * foeHpMult)
  );
  const boardSize = targetLabBoardSize(nextRun);
  const seqRef = { cardSeq: 0 };
  const baseAttributes: AttributeName[] = resolveFloorBaseAttributes(nextRun, enemy.startTraits, nextRun.floor);
  const useShading = baseAttributes.includes('shading');

  const slotPower = [...nextRun.slotPower];
  while (slotPower.length < LAB_MAX_BOARD) slotPower.push(0);

  // Cairn Turtle: Middle Spot permanently pinned to slot 4 (Bug B5 fixed!)
  const cairnSlot = nextRun.cairnSlot ?? (nextRun.fighter === 'Cairn Turtle' ? HERO_CAIRN_SLOT : undefined);
  if (nextRun.fighter === 'Cairn Turtle' && cairnSlot !== undefined) {
    slotPower[cairnSlot] = Math.max(slotPower[cairnSlot] ?? 0, HERO.turtleStart);
  }

  const openingSlotPower = [...slotPower];
  const openingStats = computeLabLiveStats(nextRun);

  // Draw opening board via persistent 81-card `deckEngine.ts` draw pile (preserving mutations, wilds, Chrysalis & Cursed Chests!)
  let canonicalDeck =
    nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng);
  const chrysalisCopies = relicCount(nextRun, 'prism-chrysalis');
  if (chrysalisCopies > 0 && !canonicalDeck.some(c => c.isChrysalis)) {
    canonicalDeck = appendChrysalisCardsToDeck({ ...nextRun, deck: canonicalDeck }, 6 * chrysalisCopies);
    nextRun.deck = canonicalDeck;
  }
  let deckState = createFightDeckState(canonicalDeck, rng, 1);
  let board: LabBoardCard[] = [];
  for (let i = 0; i < boardSize; i++) {
    const drawn = drawDeckCard(deckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
    deckState = drawn.deckState;
    const dc = drawn.deckCard ?? undefined;
    const luckyGold = openingStats.goldSpawnPct > 0 && rng() * 100 < openingStats.goldSpawnPct ? 4 : 0;
    const projected = makeRandomCard(++seqRef.cardSeq, rng, {
      activeAttributes: baseAttributes,
      useShading,
      bonusMoney: luckyGold || undefined,
      deckCard: dc,
    });
    board.push({
      ...projected,
      ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
      ...(drawn.usedEphemeralProxy ? { ephemeral: true } : {}),
    });
  }

  const sapCount = relicCount(nextRun, 'double-dip-sap');

  // Opening Holo cards from high Holo % (canonical guard skips Steel, Orchards, hazards/Brains, and already-Holo cards!)
  const openingHoloCount = Math.min(3, Math.floor(openingStats.holoPct / 35));
  const openingHoloPool = Array.from({ length: boardSize }, (_, i) => i).filter(i => canStampBoardHolo(board[i]));
  for (const s of shuffle(openingHoloPool, rng).slice(0, openingHoloCount)) {
    board[s] = { ...board[s], holo: true };
  }

  // Helper to pick an open non-Orchard slot for board toys (prefers clean non-Wild/non-hazard/unmarked slots before falling back)
  const isCleanToySlot = (c: LabBoardCard): boolean =>
    !c.isWild &&
    !hasLabWildMask(c) &&
    !c.isTrapBomb &&
    !c.isBombedChest &&
    !c.isCursedChest &&
    !c.isTrapSpike &&
    !c.bounty &&
    !c.isGoldenBall &&
    !isStickyBoardCard(c);
  const pickOpenSlot = (exclude?: ReadonlySet<number>, preferUnmarked = false): number | null => {
    const base = Array.from({ length: boardSize }, (_, i) => i).filter(
      i =>
        !isSlotOrchard(board[i]) &&
        board[i].material !== 'steel' &&
        !board[i].locked &&
        !isBoardHazardOrBrain(board[i]) &&
        !exclude?.has(i)
    );
    const clean = base.filter(i => isCleanToySlot(board[i]));
    if (preferUnmarked) {
      const cleanUnmarked = clean.filter(i => !isLabCardMarked(board[i]));
      if (cleanUnmarked.length > 0) return shuffle(cleanUnmarked, rng)[0] ?? null;
      const unmarked = base.filter(i => !isLabCardMarked(board[i]));
      if (unmarked.length > 0) return shuffle(unmarked, rng)[0] ?? null;
    }
    const cleanUnmarked = clean.filter(i => !isLabCardMarked(board[i]));
    if (cleanUnmarked.length > 0) return shuffle(cleanUnmarked, rng)[0] ?? null;
    if (clean.length > 0) return shuffle(clean, rng)[0] ?? null;
    return shuffle(base, rng)[0] ?? null;
  };

  // Magnet & Crossbow Sight opening Marks STACK additively (scaled by Lv 1..5 & passive repeats!)
  const wantMagnetMarks = hasLabWeapon(nextRun, 'magnet')
    ? atLv(getLabWeaponEvoBranch(nextRun, 'magnet') === 'A' ? WEAPON_UPGRADES.magnet.evoAMarks : WEAPON_UPGRADES.magnet.marks, getLabWeaponLevel(nextRun, 'magnet')) *
      Math.max(1, effectivePassiveWeaponCount(nextRun, 'magnet'))
    : 0;
  const wantXbowMarks = hasLabWeapon(nextRun, 'crossbow-sight')
    ? atLv(getLabWeaponEvoBranch(nextRun, 'crossbow-sight') === 'A' ? WEAPON_UPGRADES['crossbow-sight'].evoAMarks : WEAPON_UPGRADES['crossbow-sight'].marks, getLabWeaponLevel(nextRun, 'crossbow-sight')) *
      Math.max(1, effectivePassiveWeaponCount(nextRun, 'crossbow-sight'))
    : 0;
  const totalOpeningMarks = Math.min(boardSize, wantMagnetMarks + wantXbowMarks);
  if (totalOpeningMarks > 0) {
    stampFreshMarks(board, totalOpeningMarks, rng);
  }

  // Greedy Chest (Orchard Harvest crop — scales with Lv 1..5 & Iron Bamboo! Keeps hoard coins decoupled from deck `bonusMoney`!)
  if (hasLabWeapon(nextRun, 'greedy-chest')) {
    const chestLv = getLabWeaponLevel(nextRun, 'greedy-chest');
    // Iron Bamboo counts here (and on replant) exactly like growth does, so the badge always shows the real payout.
    const chestCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'greedy-chest'));
    const cSlot = pickOpenSlot(undefined, true);
    if (cSlot !== null) {
      board[cSlot] = {
        ...board[cSlot],
        ...stripOrchardSticky(board[cSlot]),
        orchardKind: 'greedy_chest',
        orchardStacks: 0,
        chest: atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLv) * chestCopies,
        chestCoins: atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLv) * chestCopies,
      } as LabBoardCard;
    }
  }

  // Rally Horn opening extra Bolts (scaled by Lv 1..5!)
  if (hasLabWeapon(nextRun, 'rally-horn') && baseAttributes.includes('shape')) {
    const rallyLv = getLabWeaponLevel(nextRun, 'rally-horn');
    const rallyOpenCount = Math.min(
      boardSize,
      atLv(WEAPON_UPGRADES['rally-horn'].openBolts, rallyLv) * Math.max(1, effectivePassiveWeaponCount(nextRun, 'rally-horn'))
    );
    const nonBoltSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i =>
          board[i].shape !== 'squiggle' &&
          !board[i].isWild &&
          !board[i].wildMask?.shape &&
          !isSlotOrchard(board[i]) &&
          !isCardUnmatchable(board[i]) &&
          !isBoardHazardOrBrain(board[i]) &&
          board[i].material !== 'steel'
      ),
      rng
    ).slice(0, rallyOpenCount);
    for (const bs of nonBoltSlots) {
      board[bs] = { ...board[bs], shape: 'squiggle' };
    }
  }

  // Golden Goose (Orchard Protect crop — tracked by card.id!)
  let goldenEggSlot: number | null = null;
  let goldenEggCardId: string | null = null;
  if (hasLabWeapon(nextRun, 'golden-goose')) {
    const eSlot = pickOpenSlot();
    if (eSlot !== null) {
      goldenEggSlot = eSlot;
      goldenEggCardId = board[eSlot].id;
      board[eSlot] = { ...board[eSlot], ...stripOrchardSticky(board[eSlot]), goldenEgg: true, orchardKind: 'golden_egg', orchardStacks: 0 };
    }
  }

  // Bonsai Sapling (New Shop Weapon — Orchard Harvest 0/3!)
  if (hasLabWeapon(nextRun, 'bonsai-sapling')) {
    const bSlot = pickOpenSlot();
    if (bSlot !== null) {
      board[bSlot] = { ...board[bSlot], ...stripOrchardSticky(board[bSlot]), orchardKind: 'bonsai', orchardStacks: 0 };
    }
  }

  // Piggy Nest (New Relic — Orchard Protect/Smash!)
  if (relicCount(nextRun, 'piggy-nest') > 0) {
    const pnSlot = pickOpenSlot();
    if (pnSlot !== null) {
      board[pnSlot] = { ...board[pnSlot], ...stripOrchardSticky(board[pnSlot]), orchardKind: 'piggy_nest', orchardStacks: 0 };
    }
  }

  // Piñata opening Sticky card (Evo B Powder Keg hangs 2 Piñatas; scales bounty with Lv 1..5, passive copies & Evo A mult!)
  if (hasLabWeapon(nextRun, 'pinata')) {
    const pinLv = getLabWeaponLevel(nextRun, 'pinata');
    const pinCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'pinata'));
    const pinBranch = getLabWeaponEvoBranch(nextRun, 'pinata');
    const wantPinatas = pinBranch === 'B' ? 2 : 1;
    const pinataBounty = Math.round(
      atLv(WEAPON_UPGRADES.pinata.bountyDmg, pinLv) *
        pinCopies *
        (pinBranch === 'A' ? atLv(WEAPON_UPGRADES.pinata.evoAMult, pinLv) : 1)
    );
    const pickedP = new Set<number>();
    for (let k = 0; k < wantPinatas; k++) {
      const pSlot = pickOpenSlot(pickedP, true);
      if (pSlot !== null) {
        pickedP.add(pSlot);
        board[pSlot] = { ...board[pSlot], health: 2, stickyCharges: 2, bounty: pinataBounty };
      }
    }
  }

  // Mirror Splitter (uses dedicated `isMirrorSplitter` flag — scaled by Lv 1..5!)
  if (hasLabWeapon(nextRun, 'mirror-splitter')) {
    const msLv = getLabWeaponLevel(nextRun, 'mirror-splitter');
    const msCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'mirror-splitter'));
    const msBase = getLabWeaponEvoBranch(nextRun, 'mirror-splitter') === 'A'
      ? atLv(WEAPON_UPGRADES['mirror-splitter'].evoAMirrors, msLv)
      : atLv(WEAPON_UPGRADES['mirror-splitter'].mirrors, msLv);
    const wantMirrors = Math.min(boardSize, msBase * msCopies);
    const mirrorSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i]) && !isBoardHazardOrBrain(board[i])
      ),
      rng
    ).slice(0, wantMirrors);
    for (const ms of mirrorSlots) {
      board[ms] = { ...board[ms], isMirrorSplitter: true } as LabBoardCard;
    }
  }

  // Proximity Mine (plants Lv 1..5 Mine cards — prefers unmarked slots! Skips under Pure Optics Rig: Mines never go off there.)
  if (hasLabWeapon(nextRun, 'proximity-mine') && relicCount(nextRun, 'pure-optics-rig') === 0) {
    const pmLv = getLabWeaponLevel(nextRun, 'proximity-mine');
    const pmCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'proximity-mine'));
    const pmBase = getLabWeaponEvoBranch(nextRun, 'proximity-mine') === 'A'
      ? atLv(WEAPON_UPGRADES['proximity-mine'].evoAMines, pmLv)
      : atLv(WEAPON_UPGRADES['proximity-mine'].mines, pmLv);
    const wantMines = Math.min(boardSize, pmBase * pmCopies);
    const mineBase = Array.from({ length: boardSize }, (_, i) => i).filter(
      i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i]) && !isBoardHazardOrBrain(board[i])
    );
    const unmarkedMines = shuffle(mineBase.filter(i => !isLabCardMarked(board[i])), rng);
    const markedFallbackMines = shuffle(mineBase.filter(i => isLabCardMarked(board[i])), rng);
    const mineSlots = [...unmarkedMines, ...markedFallbackMines].slice(0, wantMines);
    for (const ms of mineSlots) {
      const st = board[ms].stamps ?? [];
      if (!st.includes('powder')) board[ms] = { ...board[ms], stamps: [...st, 'powder'] };
    }
  }

  // Oil Canister (coats Lv 1..5 spots in Oil Slick — skips under Pure Optics Rig & excludes Steel/unmatchables/hazards!)
  const oiledSlots: number[] = [];
  if (hasLabWeapon(nextRun, 'oil-canister') && relicCount(nextRun, 'pure-optics-rig') === 0) {
    const oilLv = getLabWeaponLevel(nextRun, 'oil-canister');
    const oilCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'oil-canister'));
    const oilBase = getLabWeaponEvoBranch(nextRun, 'oil-canister') === 'A'
      ? atLv(WEAPON_UPGRADES['oil-canister'].evoAOilCards, oilLv)
      : atLv(WEAPON_UPGRADES['oil-canister'].oilCards, oilLv);
    const wantOil = Math.min(boardSize, oilBase * oilCopies);
    const picked = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i]) && !isBoardHazardOrBrain(board[i])
      ),
      rng
    ).slice(0, wantOil);
    for (const os of picked) {
      oiledSlots.push(os);
      const st = board[os].stamps ?? [];
      if (!st.includes('oil')) board[os] = { ...board[os], stamps: [...st, 'oil'] };
    }
  }

  // Wild Card opening roll (scaled by Lv 1..5!)
  if (hasLabWeapon(nextRun, 'wild-card')) {
    const wildLv = getLabWeaponLevel(nextRun, 'wild-card');
    const wildBranch = getLabWeaponEvoBranch(nextRun, 'wild-card');
    if (wildBranch === 'A') {
      // Trait Weaver: guarantees 1 opening Single-Trait Wildcard (full damage!)
      const wSlot = pickOpenSlot();
      const pickAttr = pickOne(baseAttributes, rng);
      if (wSlot !== null && (pickAttr === 'color' || pickAttr === 'shape' || pickAttr === 'number' || pickAttr === 'shading')) {
        board[wSlot] = { ...board[wSlot], wildMask: { [pickAttr]: true } };
      }
    } else {
      const wildChance = Math.min(
        0.6,
        (atLv(WEAPON_UPGRADES['wild-card'].spawnPct, wildLv) / 100) * Math.max(1, effectivePassiveWeaponCount(nextRun, 'wild-card'))
      );
      if (rng() < wildChance) {
        const wSlot = pickOpenSlot();
        if (wSlot !== null) {
          board[wSlot] = { ...board[wSlot], isWild: true };
        }
      }
    }
  }

  // Corgi Golden Ball: starts on the card that is in the most Sets
  let goldenBallSlot: number | null = null;
  let goldenBallCardId: string | null = null;
  if (nextRun.fighter === 'Corgi') {
    const open = Array.from({ length: boardSize }, (_, i) => i).filter(
      i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].locked
    );
    const bSlot = pickGoldenBallSlot(board, baseAttributes, open, rng);
    if (bSlot !== undefined) {
      goldenBallSlot = bSlot;
      goldenBallCardId = board[bSlot].id;
      board[bSlot] = { ...board[bSlot], isGoldenBall: true };
    }
  }

  // Initialize Active Enemy Runtime (`enemyEngine.ts` — strictly 0 traps on Standard!)
  const enemyRuntime = createEnemyRuntimeState(enemy, nextRun.difficulty);
  const activeAbilities = enemyRuntime.activeAbilities;
  if (activeAbilities.includes('boss_quill_star') || activeAbilities.includes('crystal_locks')) {
    const crystalCount = activeAbilities.includes('boss_quill_star') ? 3 : 2;
    // Never lock an opening weapon/stamped/Wild card: the lock cover hides its badge or Wild face.
    const carriesOpeningWeaponMark = (c: LabBoardCard): boolean =>
      Boolean(
        c.isMirrorSplitter ||
        c.isWild ||
        hasLabWildMask(c) ||
        (c.stamps && c.stamps.length > 0) ||
        (c.retriggerCount ?? 0) > 0 ||
        isLabCardMarked(c) ||
        (c.stickyCharges ?? 0) > 0
      );
    const crystalPool = Array.from({ length: boardSize }, (_, i) => i).filter(
      i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].isGoldenBall && !board[i].locked
    );
    const cSlots = [
      ...shuffle(crystalPool.filter(i => !carriesOpeningWeaponMark(board[i])), rng),
      ...shuffle(crystalPool.filter(i => carriesOpeningWeaponMark(board[i])), rng),
    ].slice(0, crystalCount);
    for (const cs of cSlots) {
      board[cs] = { ...board[cs], isCrystalLocked: true, crystalHitsLeft: 3, locked: true };
    }
    if (activeAbilities.includes('boss_quill_star')) {
      enemyRuntime.activeCrystalQuills = cSlots.length;
    }
  }
  // Initialize per-floor Crimson Dare Runtime (`bigBrainEngine.ts` — 0 Trap Dares on Standard!)
  const prevDareRt = asRunRt(nextRun).dareRuntime;
  const dareRuntime: LabCrimsonDareRuntimeState = {
    ...(prevDareRt ? { ...prevDareRt } : createCrimsonDareRuntimeState()),
    hourglassFirstMatchUsed: false,
    hourglassChestsMatched: 0,
    personalSandbarMs: null,
    bombedChest: null,
    bombedChestDefused: false,
    lethalTrap: null,
    armedLethalDares: [],
    defusedLethalDares: [],
  };
  asRunRt(nextRun).dareRuntime = dareRuntime;

  // Tiered Deck-Safe Solvency Guarantee (`deckEngine.ts`: enforces U+P <= budget & Orchard-free legal Set!)
  const openingSolv = resolveDeckSafeSolvency(board, deckState, baseAttributes, {
    requireOrchardFree: true,
    rng,
  });
  board = openingSolv.board;
  deckState = openingSolv.deckState;
  nextRun.deck = deckState.deck;

  // Sort AFTER opening solvency so Neat Freak boards NEVER open unsorted after solvency swaps!
  if (hasLabWeapon(nextRun, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
  }

  const diffCfg = labDifficulty(nextRun.difficulty);

  // Re-locate card pointers after Neat Freak sort / solvency check
  if (goldenEggCardId) {
    const idx = board.findIndex(c => c.id === goldenEggCardId);
    goldenEggSlot = idx >= 0 ? idx : null;
  }
  if (goldenBallCardId) {
    const idx = board.findIndex(c => c.id === goldenBallCardId);
    goldenBallSlot = idx >= 0 ? idx : null;
  }

  // Starting Links are woven AFTER `armBombedChestDare`, `keepFoeCards`, and `finalizeLabBoardState` so Links never bind hazards or Boss Brains!
  const startingLinkCount = Math.min(LAB_MAX_ACTIVE_LINKS, nextRun.attrs.startingLinks);
  const connections: BoardConnection[] = [];

  // Starting Shields (honors Lv 1..5 Aegis Ward + Iron Bamboo + Shield Bash + Aegis Nova; Glass Vow suppresses on Vow floor!)
  const aegisLvOpen = getLabWeaponLevel(nextRun, 'aegis-ward');
  const aegisBrOpen = getLabWeaponEvoBranch(nextRun, 'aegis-ward');
  const aegisShields = hasLabWeapon(nextRun, 'aegis-ward')
    ? effectivePassiveWeaponCount(nextRun, 'aegis-ward') *
      atLv(
        aegisBrOpen === 'A' ? WEAPON_UPGRADES['aegis-ward'].evoAStartShields
          : aegisBrOpen === 'B' ? WEAPON_UPGRADES['aegis-ward'].evoBStartShields
          : WEAPON_UPGRADES['aegis-ward'].startShields,
        aegisLvOpen
      )
    : 0;
  const tardigradeShields = relicCount(nextRun, 'tardigrade-shell');
  const bulwarkShields = relicCount(nextRun, 'bulwark-bash');
  const aegisNovaShields = relicCount(nextRun, 'aegis-nova');
  const shields = dareRuntime.glassVowActiveThisFloor
    ? 0
    : Math.min(LAB_MAX_SHIELDS, nextRun.attrs.startingShields + aegisShields + tardigradeShields + bulwarkShields + aegisNovaShields);

  // Hidden Treasure Chest behind a card (33% base -> 100% Dread Banner)
  // A first climb hides none on floor 1, where a glowing card looks like the answer, and always one on floor 2.
  const firstClimbChest = nextRun.isFirstRun && nextRun.floor <= 2 ? (nextRun.floor === 2 ? 100 : 0) : null;
  const chestChancePct = firstClimbChest ?? computeLabHiddenChestChancePct(openingStats.luck, nextRun);
  let hiddenChestSlot: number | null = null;
  if (typeof opts?.forceHiddenChestSlot === 'number' && opts.forceHiddenChestSlot >= 0 && opts.forceHiddenChestSlot < boardSize) {
    hiddenChestSlot = Math.floor(opts.forceHiddenChestSlot);
  } else if (rng() * 100 < chestChancePct && nextRun.floor !== LAB_FINAL_FLOOR) {
    const cleanSlots = Array.from({ length: boardSize }, (_, i) => i).filter(
      i =>
        !isLabCardMarked(board[i]) &&
        !board[i].locked &&
        !isCardUnmatchable(board[i]) &&
        board[i].material !== 'steel' &&
        !isSlotOrchard(board[i])
    );
    const pool = cleanSlots.length > 0 ? cleanSlots : Array.from({ length: boardSize }, (_, i) => i);
    hiddenChestSlot = pickOne(pool, rng);
  }

  // Sly Fox's clocks start shorter (`HERO.foxClockStartMult`)
  const clockStartMult = nextRun.clockStartMult ?? getLabFighterPassive(nextRun.fighter).clockStartMult ?? 1;
  const floorTimerMs = Math.max(30_000, Math.round(enemy.timerSec * clockStartMult) * 1000);

  const initialSquad = getLabEnemySquad(enemy);
  const initialSquadMaxHps = initialSquad.length > 1 ? computeSquadMaxHps(initialSquad, effectiveMaxHp) : undefined;
  const initialSquadHps = initialSquadMaxHps ? [...initialSquadMaxHps] : undefined;

  const fight: LabFightRuntimeState = {
    floor: nextRun.floor,
    enemy,
    foeHp: effectiveMaxHp,
    foeMaxHp: effectiveMaxHp,
    ...(initialSquadMaxHps && initialSquadHps
      ? { squadMaxHps: initialSquadMaxHps, squadHps: initialSquadHps, squadIndex: 0 }
      : {}),
    timeLeftMs: floorTimerMs,
    timerTotalMs: floorTimerMs,
    board,
    connections,
    slotPower,
    openingSlotPower,
    boardSlotStamps: nextRun.boardSlotStamps ? [...nextRun.boardSlotStamps] : new Array<BoardSlotStamp>(LAB_MAX_BOARD).fill('none'),
    cairnSlot,
    goldenBallSlot,
    goldenBallCardId,
    oiledSlots,
    enemyAbilityId: enemy.abilityId,
    stolenCoinsPot: 0,
    activeTrapSlots: dareRuntime.bombedChest ? [dareRuntime.bombedChest.slot] : [],
    clockGainUsedMs: 0,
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
    hintedMatches: 0,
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
    burnedCardsCarry: asRunRt(nextRun).burnedCardsCarry ?? 0,
    ricochetBounceCarry: 0,
    critTriggerCarry: 0,
    horizonStickyCleared: asRunRt(nextRun).horizonStickyCleared ?? 0,
    horizonStickyDmgPct: asRunRt(nextRun).horizonStickyDmgPct ?? 0,
    fullHpMatches: 0,
    firesThisFight: 0,
    phoenixUsedThisFight: false,
    nineLivesUsedThisFight: false,
    bingoStampedSlots: [],
    bingoCount: nextRun.attrs.bingoCount ?? 0,
    goldenEggSlot,
    goldenEggCardId,
    cryoSlot: null,
    cryoMatchesLeft: 0,
    wantedTrait: null,
    prevMatchColors: [],
    prevMatchShapes: [],
    flawlessStacks: 0,
    overchargeNextProc: 0,
    challengeProgress: nextRun.challengeProgress ? { ...nextRun.challengeProgress } : {},
    caged: false,
    tempEchoBonusPct: 0,
    critEchoBonusPct: 0,
    mirageChorusEchoPct: 0,
    tempFireBonusPct: 0,
    tempBlastBonusPct: 0,
    tempLaserBonusPct: 0,
    tempRicochetBonusPct: 0,
    tempCritBonusPct: 0,
    tempMatchDmgPct: 0,
    pinataBonusDmg: 0,
    peakBoardMarks: board.filter(isLabCardMarked).length,
    cardSeq: seqRef.cardSeq,
    procAccum: (() => {
      const procRng = {
        rngState: ((nextRun.seed ^ Math.imul(nextRun.floor + 1, 0x9e3779b1) ^ nextRun.rngState) >>> 0) || 1,
      };
      return { ...seedProcAccumulator(() => nextLabRand(procRng)) } as Record<string, number>;
    })(),
    hiddenChestSlot,
    hiddenChestFound: false,
    lastChain: [],
    lastChainId: 0,
    lastChainTotalDamage: 0,
    lastChainTotalCoins: 0,
    status: 'playing',
    deckState,
    enemyRuntime,
    dareRuntime,
    mirrorStampUsedThisFloor: false,
  };
  // Arm Bombed Chest Dare via canonical `armBombedChestDare` on a solvable non-Orchard slot (Challenging/Big Brain only!)
  if (diffCfg.trapsEnabled && nextRun.activeDares?.includes('bombed_chest')) {
    const armed = armBombedChestDare(fight, diffCfg.id, rng, nextRun.fighter, dareRuntime, 0);
    if (armed.armed) {
      fight.board = armed.fight.board;
      fight.activeTrapSlots = armed.fight.activeTrapSlots;
      fight.dareRuntime = armed.dareRuntime;
      asRunRt(nextRun).dareRuntime = armed.dareRuntime;
    }
  }
  // The foe's own cards (Brains, the shiny card) come last: they go on cards that already make a Set.
  fight.board = keepFoeCards(fight.board, activeAbilities, fight, rng);

  // Universal Post-Mutation Solvency Gate: projects inactive traits, resyncs all card pointers & activeCrystalQuills!
  finalizeLabBoardState(fight, nextRun, rng, { skipSapBoost: true });
  ensureCorgiGoldenBall(fight, nextRun, rng);

  // Starting Links run AFTER Bombed Chest Dare, Boss Brains (`keepFoeCards`), and solvency swaps so Links never land on hazards or Brains!
  if (startingLinkCount > 0) {
    fight.connections = addRandomLinks(
      [],
      fight.board,
      startingLinkCount,
      rng,
      getLabWeaponEvoBranch(nextRun, 'link-stone') === 'A'
    ).connections;
  }

  // Field Stone Branch B (Horizon Monolith) & Double-Dip Sap run AFTER finalizeLabBoardState so tight/constrained solvency swaps NEVER miss Sticky!
  if (hasLabWeapon(nextRun, 'field-stone') && getLabWeaponEvoBranch(nextRun, 'field-stone') === 'B') {
    for (let i = 0; i < fight.board.length; i++) {
      if (canStampStickyCard(fight.board[i])) {
        const cur = Math.max(2, fight.board[i].stickyCharges ?? fight.board[i].health ?? 1);
        fight.board[i] = { ...fight.board[i], stickyCharges: cur, health: cur };
      }
    }
  }
  if (sapCount > 0) {
    for (let i = 0; i < fight.board.length; i++) {
      if ((fight.board[i].stickyCharges ?? 0) > 0 || (fight.board[i].health ?? 1) > 1) {
        const cur = fight.board[i].stickyCharges ?? fight.board[i].health ?? 2;
        fight.board[i] = { ...fight.board[i], stickyCharges: cur + sapCount, health: cur + sapCount };
      }
    }
  }
  return { run: nextRun, fight };
};

/**
 * Prepare the pre-`startLabFloor` run snapshot for a floor retry.
 * Exported so `LabMode.tsx` can start a compact `start_floor` replay recorder (`<= 8 KB`)
 * on retried fights just like normal floors!
 */
export const prepareRetryLabFloorRun = (run: LabRunState): LabRunState | null => {
  const remaining = run.retriesLeft ?? 0;
  if (remaining <= 0) return null;
  const nextRetriesLeft = remaining - 1;
  const snap = run.floorEntrySnapshot ?? null;
  const retryNumber = LAB_MAX_RETRIES - nextRetriesLeft;
  const baseRng = snap ? snap.rngState : run.rngState;
  const nextRng = (baseRng ^ Math.imul(0x9e3779b9, retryNumber + 1)) | 0;
  const prevRt = asRunRt(run);
  const restoredRun: LabRunRuntimeState = {
    ...prevRt,
    floor: snap ? snap.floor : run.floor,
    phase: 'fight',
    maxHearts: snap ? snap.maxHearts : run.maxHearts,
    hearts: snap ? snap.maxHearts : run.maxHearts,
    coins: snap ? snap.coins : run.coins,
    // Restore exact pre-floor Hints on Retry so hints spent during a failed attempt aren't lost
    // (still resets to `snap.hints` so retrying can never farm extra hints earned mid-floor!)
    hints: snap ? snap.hints : run.hints,
    weapons: snap?.weapons ? [...snap.weapons] : [...run.weapons],
    weaponLevels: snap?.weaponLevels ? { ...snap.weaponLevels } : run.weaponLevels,
    evolvedWeapons: snap?.evolvedWeapons ? [...snap.evolvedWeapons] : [...run.evolvedWeapons],
    evolvedBranches: snap?.evolvedBranches ? { ...snap.evolvedBranches } : run.evolvedBranches,
    weaponSlots: snap?.weaponSlots ? snap.weaponSlots.map(s => ({ ...s })) : run.weaponSlots,
    weaponMastery: snap?.weaponMastery ? { ...snap.weaponMastery } : run.weaponMastery,
    relics: snap?.relics ? [...snap.relics] : [...run.relics],
    slotPower: snap ? [...snap.slotPower] : [...run.slotPower],
    boardSlotStamps: snap?.boardSlotStamps ? [...snap.boardSlotStamps] : run.boardSlotStamps,
    cairnSlot: snap?.cairnSlot ?? run.cairnSlot,
    deck: snap?.deck ? snap.deck.map(c => ({ ...c, stamps: c.stamps ? [...c.stamps] : undefined, wildMask: c.wildMask ? { ...c.wildMask } : undefined })) : run.deck,
    challengeProgress: snap?.challengeProgress ? { ...snap.challengeProgress } : run.challengeProgress,
    penguinLaserBonus: snap?.penguinLaserBonus ?? run.penguinLaserBonus,
    penguinRainbows: snap?.penguinRainbows ?? run.penguinRainbows,
    axolotlEchoBonus: snap?.axolotlEchoBonus ?? run.axolotlEchoBonus,
    lastChameleonPattern: snap?.lastChameleonPattern !== undefined ? (snap.lastChameleonPattern as ColorPatternKey | null) : (prevRt.lastChameleonPattern ?? null),
    activeDares: snap?.activeDares ? [...snap.activeDares] : (run.activeDares ? [...run.activeDares] : []),
    dareRuntime: snap?.dareRuntime ? cloneDareRuntime(snap.dareRuntime as LabCrimsonDareRuntimeState) : cloneDareRuntime(prevRt.dareRuntime),
    prismVeilNextFloor: snap ? snap.prismVeilNextFloor : run.prismVeilNextFloor,
    freeEvoTokens: snap?.freeEvoTokens ?? run.freeEvoTokens,
    attrs: snap ? { ...snap.attrs } : { ...run.attrs },
    burnedCardsCarry: snap?.burnedCardsCarry !== undefined ? snap.burnedCardsCarry : (prevRt.burnedCardsCarry ?? 0),
    horizonStickyCleared: snap?.horizonStickyCleared !== undefined ? snap.horizonStickyCleared : (prevRt.horizonStickyCleared ?? 0),
    horizonStickyDmgPct: snap?.horizonStickyDmgPct !== undefined ? snap.horizonStickyDmgPct : (prevRt.horizonStickyDmgPct ?? 0),
    stats: {
      ...(snap ? { ...snap.stats } : { ...run.stats }),
      retriesUsed: (run.stats.retriesUsed ?? 0) + 1,
      floorAttempt: (run.stats.floorAttempt ?? 1) + 1,
      activeShopLog: null,
      lastShopLog: cloneShopVisitLog(snap?.stats.lastShopLog ?? run.stats.lastShopLog),
    },
    floorDamageHistory: snap
      ? (run.floorDamageHistory ?? []).slice(0, snap.floorDamageHistoryLen)
      : run.floorDamageHistory,
    rngState: nextRng,
    retriesLeft: nextRetriesLeft,
    floorEntrySnapshot: snap ?? null,
  };
  return restoredRun;
};

/**
 * Retry the current floor after a defeat (up to `LAB_MAX_RETRIES` = 2 per climb).
 * Preserves Hints, Big-Brain challengeProgress, lastChameleonPattern, activeDares, dareRuntime,
 * freeEvoTokens, deck, weaponSlots, mastery & hero counters cleanly (Bug B8)!
 */
export const retryLabFloor = (
  run: LabRunState,
  opts?: { foeMaxHpOverride?: number; coopPartySize?: number }
): { run: LabRunState; fight: LabFightState } | null => {
  const restoredRun = prepareRetryLabFloorRun(run);
  if (!restoredRun) return null;
  return startLabFloor(restoredRun, { ...opts, preserveEntrySnapshot: true });
};

/**
 * Shared Reactive Defense Counter Executor (`phoenix-feather`, `nine-lives`):
 * Runs consistently across Mistakes, Enemy Hits (`stall_striker`, `bomb_trapper`, `spike_trapper`,
 * `boss_all_brains`), and Dare Hits (`bombed_chest`), respecting Crafty Platypus ×3!
 */
/** Peak Boss Phase-2 HP floor for reactive damage (mirrors the `bossPhaseFloor` gate in `resolveLabMatch`). */
const reactiveBossPhaseFloor = (fight: LabFightRuntimeState): number => {
  const shiftAt = fight.enemy.shiftAtHpPct;
  if (!fight.enemy.isBoss || fight.traitShifted || shiftAt === undefined || !fight.enemy.shiftTraits) return 0;
  if (fight.foeHp <= Math.floor(fight.foeMaxHp * shiftAt)) return 0;
  return Math.max(1, Math.floor(fight.foeMaxHp * Math.min(shiftAt, 0.5)));
};

const applyReactiveDefenseEffects = (
  runIn: LabRunState,
  fightIn: LabFightRuntimeState,
  triggers: {
    phoenixRevived?: boolean;
    nineLivesRevived?: boolean;
    deferStepRecording?: boolean;
    partySize?: number;
    bossPhaseFloor?: number;
  }
): { run: LabRunState; fight: LabFightRuntimeState; steps: ChainStep[] } => {
  let nextRun: LabRunState = Object.isFrozen(runIn) ? { ...runIn, attrs: { ...runIn.attrs }, stats: { ...runIn.stats } } : runIn;
  let nextFight = fightIn;
  const platypusMult = nextRun.fighter === 'Crafty Platypus' ? HERO.platypusGearMult : 1;
  const emitted: ChainStep[] = [];
  const defer = Boolean(triggers.deferStepRecording);

  if (triggers.nineLivesRevived) {
    const landed: ChainStep = {
      id: `nine-lives-${nextFight.lastChainId + 1}`,
      kind: 'heal',
      sourceRef: 'relic:nine-lives',
      sourceName: 'Nine Lives',
      icon: 'lorc/cat',
      accent: '#DC2626',
      causeText: 'Landed on your feet at 1 heart with double damage!',
      badge: '1 ♥ · ×2 damage!',
      say: '1 heart · ×2!',
      damageDelta: 0,
      coinsDelta: 0,
      affectedSlots: [],
      vfx: 'sparkle',
      highlightAttr: 'vitality',
      sound: 'shield',
    };
    emitted.push(landed);
    if (!defer) {
      nextFight = {
        ...nextFight,
        sourceTriggers: { ...nextFight.sourceTriggers, 'relic:nine-lives': (nextFight.sourceTriggers['relic:nine-lives'] ?? 0) + 1 },
        lastChain: [landed],
        lastChainId: nextFight.lastChainId + 1,
        lastChainTotalDamage: 0,
        lastChainTotalCoins: 0,
      };
    }
  }

  if (triggers.phoenixRevived) {
    const live = computeLabLiveStats(nextRun, nextFight);
    const traitMult = activeTraitMultiplier(nextFight.baseAttributes.length);
    const wipeable = Array.from({ length: nextFight.board.length }, (_, i) => i)
      .filter(i => !isSlotAoEImmune(nextFight.board[i], true));
    let wipeRaw = 0;
    let wipeGold = 0;
    const wipedCrystalSlots: number[] = [];
    for (const s of wipeable) {
      const c = nextFight.board[s];
      const glassX = c.material === 'glass' ? 2 : 1;
      wipeRaw += 9 * glassX;
      if (c.material === 'gold') wipeGold += 4;
      if (c.isCrystalLocked) wipedCrystalSlots.push(s);
    }
    const foeTierMult = foeTierDamageMult(nextRun, nextFight);
    const rescueDmg = wipeable.length > 0 ? Math.round(wipeRaw * live.procDamageMult * traitMult * platypusMult * foeTierMult) : 0;
    let crystalDmg = 0;
    let crystalCoins = 0;
    if (wipedCrystalSlots.length > 0) {
      const isQuillBoss = Boolean(nextFight.enemyRuntime?.activeAbilities.includes('boss_quill_star'));
      const burstPct = isQuillBoss ? 0.10 : 0.15;
      const coinEach = isQuillBoss ? 15 : 10;
      const partyDiv = Math.max(1, triggers.partySize ?? 1);
      crystalDmg = Math.max(1, Math.round((nextFight.foeMaxHp * burstPct) / partyDiv)) * wipedCrystalSlots.length;
      crystalCoins = Math.round(coinEach * wipedCrystalSlots.length * live.coinMult);
    }
    const goldCoins = wipeGold > 0 ? Math.round(wipeGold * live.coinMult) : 0;
    const totalWipeDmg = rescueDmg + crystalDmg;
    const totalWipeCoins = goldCoins + crystalCoins;

    nextRun = { ...nextRun, attrs: { ...nextRun.attrs }, stats: { ...nextRun.stats } };
    const rng = () => nextLabRand(nextRun);
    const nextBoard = [...nextFight.board];
    let nextCardSeq = nextFight.cardSeq;
    let nextDeckState: LabDeckState =
      nextFight.deckState ??
      createFightDeckState(
        nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng),
        rng,
        Math.max(1, nextCardSeq + 1)
      );
    const wipedSet = new Set(wipeable);
    let reactiveChestStep: ChainStep | null = null;
    let fallbackChestCoins = 0;
    let nextHiddenChestSlot = nextFight.hiddenChestSlot;
    let nextHiddenChestFound = nextFight.hiddenChestFound;
    if (
      nextHiddenChestSlot !== null &&
      nextHiddenChestSlot !== undefined &&
      wipedSet.has(nextHiddenChestSlot)
    ) {
      const chestSlot = nextHiddenChestSlot;
      nextHiddenChestSlot = null;
      nextHiddenChestFound = true;
      if (nextRun.pendingTreasure) {
        fallbackChestCoins = 25 + relicCount(nextRun, 'treasure-map') * 20;
        reactiveChestStep = {
          id: `phoenix-chest-bonus-${nextFight.lastChainId + 1}`,
          kind: 'coin',
          sourceRef: 'card:chest',
          sourceName: 'Chest Bonus!',
          icon: 'lorc/locked-chest',
          accent: '#CA8A04',
          causeText: `Chest already waiting: paid +${fallbackChestCoins} bonus coins instead!`,
          badge: `+${fallbackChestCoins}¢`,
          damageDelta: 0,
          coinsDelta: fallbackChestCoins,
          affectedSlots: [chestSlot],
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        };
      } else {
        const pending = buildLabPendingTreasure(nextRun, nextFight.floor, chestSlot, rng);
        if (pending.choices.length > 0) {
          nextRun = { ...nextRun, pendingTreasure: pending };
          reactiveChestStep = {
            id: `phoenix-chest-${nextFight.lastChainId + 1}`,
            kind: 'coin',
            sourceRef: 'board',
            sourceName: 'Hidden Treasure!',
            icon: 'lorc/locked-chest',
            accent: '#D97706',
            causeText: 'Uncovered a Hidden Treasure Chest — open after the fight!',
            badge: LAB_CHEST_BADGE,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [chestSlot],
            vfx: 'starburst',
            highlightAttr: 'luck',
            sound: 'rainbow',
          };
        }
      }
    }
    const needBounceBall =
      nextRun.fighter === 'Corgi' &&
      nextFight.goldenBallSlot !== null &&
      nextFight.goldenBallSlot !== undefined &&
      wipedSet.has(nextFight.goldenBallSlot) &&
      wipeable.length > 0;
    for (const s of wipeable) {
      const oldCard = nextBoard[s];
      if (oldCard) nextDeckState = discardDeckCard(nextDeckState, oldCard as LabBoardCard);
    }
    const sapBonusRevive = relicCount(nextRun, 'double-dip-sap');
    for (const s of wipeable) {
      const drawn = drawDeckCard(nextDeckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      nextDeckState = drawn.deckState;
      const dc = drawn.deckCard;
      // Materialize via canonical `deckCardToBoardCard` so Chrysalis/hazards strip Sticky, stamp-only Sticky
      // materializes charges + `sapBonusRevive`, `dc.marked` sets `magnet`, and `dc.isBombedChest` sets `isTrapBomb`.
      if (dc) {
        let materialized: LabBoardCard = deckCardToBoardCard(dc, `c-${nextCardSeq++}`, {
          activeTraits: nextFight.activeAttributes,
          simplifiedTrait: nextFight.simplifiedTrait,
        });
        if (sapBonusRevive > 0 && (materialized.stickyCharges ?? 0) > 1) {
          const boosted = (materialized.stickyCharges ?? 2) + sapBonusRevive;
          materialized = { ...materialized, stickyCharges: boosted, health: boosted };
        }
        if (drawn.usedEphemeralProxy) {
          materialized = { ...materialized, ephemeral: true };
        }
        nextBoard[s] = materialized;
      } else {
        const rawCard: LabCard = {
          id: `c-${nextCardSeq++}`,
          selected: false,
          ephemeral: true,
          shape: pickOne(SHAPES, rng),
          color: pickOne(COLORS, rng),
          number: pickOne(NUMBERS, rng),
          shading: nextFight.activeAttributes.includes('shading') ? pickOne(SHADINGS, rng) : 'solid',
        } as LabCard;
        nextBoard[s] = projectCardTraits(rawCard, nextFight.activeAttributes, nextFight.simplifiedTrait);
      }
    }
    let nextGoldenBallSlot = nextFight.goldenBallSlot;
    if (needBounceBall) {
      const cleanWipePool = wipeable.filter(
        i => !isSlotOrchard(nextBoard[i]) && !isCardUnmatchable(nextBoard[i]) && nextBoard[i]?.material !== 'steel'
      );
      const fallbackPool = Array.from({ length: nextBoard.length }, (_, i) => i).filter(
        i => !isSlotOrchard(nextBoard[i]) && !isCardUnmatchable(nextBoard[i]) && nextBoard[i]?.material !== 'steel'
      );
      const bouncePool = cleanWipePool.length > 0 ? cleanWipePool : fallbackPool;
      const bounceSlot =
        pickGoldenBallSlot(nextBoard as LabBoardCard[], nextFight.activeAttributes, bouncePool, rng) ?? bouncePool[0];
      if (bounceSlot !== undefined) {
        nextBoard[bounceSlot] = { ...nextBoard[bounceSlot], isGoldenBall: true };
        nextGoldenBallSlot = bounceSlot;
      } else {
        nextGoldenBallSlot = null;
      }
    }
    const nextGoldenBallCardId = needBounceBall && nextGoldenBallSlot !== null && nextGoldenBallSlot !== undefined
      ? nextBoard[nextGoldenBallSlot]?.id ?? null
      : nextFight.goldenBallCardId;
    const nextEnemyRuntime =
      wipedCrystalSlots.length > 0 && nextFight.enemyRuntime?.activeAbilities.includes('boss_quill_star')
        ? {
            ...nextFight.enemyRuntime,
            activeCrystalQuills: Math.max(0, nextFight.enemyRuntime.activeCrystalQuills - wipedCrystalSlots.length),
          }
        : nextFight.enemyRuntime;

    const wipeSquadFloor = computeSquadBehindFloor(nextFight);
    // Snapshot Phase-2 HP floor ONCE before Phoenix mutates foeHp so sequential Money Cannon / deferred Match revives never skip Phase 2!
    const wipeBossPhaseFloor = Math.max(triggers.bossPhaseFloor ?? 0, reactiveBossPhaseFloor(nextFight));
    const nextFoeHp = Math.max(wipeSquadFloor, wipeBossPhaseFloor, nextFight.foeHp - totalWipeDmg);
    const foeWon = nextFoeHp <= 0;
    const totalReactiveCoins = totalWipeCoins + fallbackChestCoins;
    const rescueStep: ChainStep = {
      id: `phoenix-${nextFight.lastChainId + 1}`,
      kind: 'heal',
      sourceRef: 'relic:phoenix-feather',
      sourceName: 'Phoenix Feather',
      icon: 'lorc/feather',
      accent: '#EA580C',
      causeText: totalWipeDmg > 0
        ? `Came back from death with 1 heart and wiped the board (+${totalWipeDmg} damage)!`
        : 'Came back from death with 1 heart!',
      badge: totalWipeDmg > 0 ? `1 ♥ · WIPE +${totalWipeDmg}` : '1 ♥ REVIVE',
      ...(totalWipeDmg > 0 ? {} : { say: '1 heart revive!' }),
      damageDelta: totalWipeDmg,
      coinsDelta: totalWipeCoins,
      affectedSlots: wipeable,
      vfx: wipeable.length > 0 ? 'explosion' : 'sparkle',
      weaponVoiceId: wipeable.length > 0 ? 'trash-compactor' : undefined,
      highlightAttr: 'board',
      sound: wipeable.length > 0 ? 'blast' : 'shield',
    };
    emitted.push(rescueStep);
    if (reactiveChestStep) emitted.push(reactiveChestStep);
    nextRun = {
      ...nextRun,
      coins: nextRun.coins + (defer ? 0 : totalReactiveCoins),
      attrs: totalReactiveCoins > 0 && !defer
        ? { ...nextRun.attrs, totalCoinsEarned: nextRun.attrs.totalCoinsEarned + totalReactiveCoins }
        : nextRun.attrs,
      stats: {
        ...nextRun.stats,
        totalDamage: nextRun.stats.totalDamage + (defer ? 0 : totalWipeDmg),
        totalHeals: (nextRun.stats.totalHeals ?? 0) + 1,
      },
    };
    const nextSourceCoins = !defer
      ? {
          ...nextFight.sourceCoins,
          ...(totalWipeCoins > 0
            ? { 'relic:phoenix-feather': (nextFight.sourceCoins['relic:phoenix-feather'] ?? 0) + totalWipeCoins }
            : {}),
          ...(fallbackChestCoins > 0
            ? { 'card:chest': (nextFight.sourceCoins['card:chest'] ?? 0) + fallbackChestCoins }
            : {}),
        }
      : nextFight.sourceCoins;
    nextFight = {
      ...nextFight,
      board: nextBoard,
      cardSeq: nextCardSeq,
      deckState: nextDeckState,
      hiddenChestSlot: nextHiddenChestSlot,
      hiddenChestFound: nextHiddenChestFound,
      ...(needBounceBall ? { goldenBallSlot: nextGoldenBallSlot, goldenBallCardId: nextGoldenBallCardId } : {}),
      oiledSlots: nextFight.oiledSlots ? nextFight.oiledSlots.filter(idx => !wipedSet.has(idx)) : nextFight.oiledSlots,
      activeTrapSlots: nextFight.activeTrapSlots
        ? nextFight.activeTrapSlots.filter(idx => !wipedSet.has(idx))
        : nextFight.activeTrapSlots,
      connections: (nextFight.connections ?? []).filter(
        e => !wipedSet.has(e.positionA) && !wipedSet.has(e.positionB)
      ),
      ...(nextEnemyRuntime ? { enemyRuntime: nextEnemyRuntime } : {}),
      foeHp: nextFoeHp,
      damageDealt: nextFight.damageDealt + (defer ? 0 : totalWipeDmg),
      coinsEarnedThisFight: nextFight.coinsEarnedThisFight + (defer ? 0 : totalReactiveCoins),
      healsThisFight: nextFight.healsThisFight + 1,
      ...(defer
        ? {}
        : {
            sourceDamage: totalWipeDmg > 0
              ? {
                  ...nextFight.sourceDamage,
                  'relic:phoenix-feather': (nextFight.sourceDamage['relic:phoenix-feather'] ?? 0) + totalWipeDmg,
                }
              : nextFight.sourceDamage,
            sourceCoins: nextSourceCoins,
            sourceTriggers: {
              ...nextFight.sourceTriggers,
              'relic:phoenix-feather': (nextFight.sourceTriggers['relic:phoenix-feather'] ?? 0) + 1,
            },
            lastChain: reactiveChestStep ? [rescueStep, reactiveChestStep] : [rescueStep],
            lastChainId: nextFight.lastChainId + 1,
            lastChainTotalDamage: totalWipeDmg,
            lastChainTotalCoins: totalReactiveCoins,
          }),
      status: foeWon ? 'won' : nextFight.status,
    };
    if (nextFight.squadHps && nextFight.squadHps.length > 1) {
      const idx = Math.max(0, Math.min(nextFight.squadHps.length - 1, nextFight.squadIndex ?? 0));
      const updatedHps = [...nextFight.squadHps];
      updatedHps[idx] = Math.max(0, nextFoeHp - wipeSquadFloor);
      nextFight = { ...nextFight, squadHps: updatedHps };
      if (updatedHps[idx] <= 0 && idx < updatedHps.length - 1) {
        const ko = knockOutSquadMember(nextFight, idx, nextDeckState?.deck ?? nextRun.deck, nextRun.difficulty);
        nextFight = ko.fight as LabFightRuntimeState;
      }
    }
    if (!defer && totalReactiveCoins > 0) {
      const mcCount = relicCount(nextRun, 'money-cannon');
      if (mcCount > 0) {
        const totalMc = (nextFight.moneyCannonCarry ?? 0) + totalReactiveCoins;
        const mcChunks = Math.floor(totalMc / ITEM.moneyCannon.coins);
        nextFight = { ...nextFight, moneyCannonCarry: totalMc % ITEM.moneyCannon.coins };
        if (mcChunks > 0 && nextFight.foeHp > 0) {
          const mcStats = computeLabLiveStats(nextRun, nextFight);
          const mcPlat = nextRun.fighter === 'Crafty Platypus' ? HERO.platypusGearMult : 1;
          const mcTier = foeTierDamageMult(nextRun, nextFight);
          const mcDmg = Math.max(
            1,
            Math.round(mcChunks * ITEM.moneyCannon.damage * mcCount * mcStats.baseDamageMult * mcPlat * mcTier)
          );
          const mcSquadFloor = computeSquadBehindFloor(nextFight);
          const mcNextFoeHp = Math.max(mcSquadFloor, wipeBossPhaseFloor, nextFight.foeHp - mcDmg);
          const mcWon = mcNextFoeHp <= 0;
          const mcStep: ChainStep = {
            id: `phoenix-mc-${nextFight.lastChainId}`,
            kind: 'coin',
            sourceRef: 'relic:money-cannon',
            sourceName: 'Money Cannon',
            icon: 'delapouite/gold-stack',
            accent: '#B45309',
            causeText: `${mcChunks * ITEM.moneyCannon.coins} coins earned: +${mcDmg} Money Cannon damage!`,
            badge: `+${mcDmg} CANNON`,
            damageDelta: mcDmg,
            coinsDelta: 0,
            affectedSlots: wipeable,
            vfx: 'coin',
            highlightAttr: 'coins',
            sound: 'coin',
          };
          emitted.push(mcStep);
          nextRun = {
            ...nextRun,
            stats: { ...nextRun.stats, totalDamage: nextRun.stats.totalDamage + mcDmg },
          };
          nextFight = {
            ...nextFight,
            foeHp: mcNextFoeHp,
            damageDealt: nextFight.damageDealt + mcDmg,
            sourceDamage: {
              ...nextFight.sourceDamage,
              'relic:money-cannon': (nextFight.sourceDamage['relic:money-cannon'] ?? 0) + mcDmg,
            },
            sourceTriggers: {
              ...nextFight.sourceTriggers,
              'relic:money-cannon': (nextFight.sourceTriggers['relic:money-cannon'] ?? 0) + 1,
            },
            lastChain: [...nextFight.lastChain, mcStep],
            lastChainTotalDamage: nextFight.lastChainTotalDamage + mcDmg,
            status: mcWon ? 'won' : nextFight.status,
          };
          if (nextFight.squadHps && nextFight.squadHps.length > 1) {
            const idx = Math.max(0, Math.min(nextFight.squadHps.length - 1, nextFight.squadIndex ?? 0));
            const updatedHps = [...nextFight.squadHps];
            updatedHps[idx] = Math.max(0, mcNextFoeHp - mcSquadFloor);
            nextFight = { ...nextFight, squadHps: updatedHps };
            if (updatedHps[idx] <= 0 && idx < updatedHps.length - 1) {
              const ko = knockOutSquadMember(nextFight, idx, nextDeckState?.deck ?? nextRun.deck, nextRun.difficulty);
              nextFight = ko.fight as LabFightRuntimeState;
            }
          }
        }
      }
    }
    // P0: If reactive Phoenix wipe / Money Cannon crossed Peak Boss shiftAtHpPct, trigger Mid-Fight Trait Shift now so the next Match can never skip Phase 2!
    if (
      !defer &&
      nextFight.foeHp > 0 &&
      !nextFight.traitShifted &&
      nextFight.enemy.shiftAtHpPct !== undefined &&
      nextFight.enemy.shiftTraits &&
      nextFight.foeHp <= nextFight.foeMaxHp * nextFight.enemy.shiftAtHpPct
    ) {
      const shiftRng = () => nextLabRand(nextRun);
      const shiftSeqRef = { cardSeq: nextFight.cardSeq };
      const nextBase: AttributeName[] = resolveFloorBaseAttributes(nextRun, nextFight.enemy.shiftTraits, nextFight.floor);
      const prevActive = [...nextFight.activeAttributes];
      const shiftBanner = nextFight.enemy.shiftBanner ?? 'The traits changed!';
      const adaptedBoard = adaptBoardForTraits(
        nextFight.board,
        prevActive,
        nextBase,
        shiftRng,
        shiftSeqRef,
        nextFight.deckState?.deck ?? nextRun.deck
      );
      const shiftStep: ChainStep = {
        id: `phoenix-shift-${nextFight.lastChainId}`,
        kind: 'board',
        sourceRef: 'card:traits',
        sourceName: 'Trait Shift!',
        icon: 'delapouite/prism',
        accent: '#7C3AED',
        causeText: shiftBanner,
        badge: nextBase.length >= 4 ? '4 traits now!' : 'New traits!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: Array.from({ length: adaptedBoard.length }, (_, i) => i),
        vfx: 'starburst',
        highlightAttr: 'board',
        sound: 'rainbow',
      };
      emitted.push(shiftStep);
      nextFight = {
        ...nextFight,
        traitShifted: true,
        baseAttributes: nextBase,
        activeAttributes: [...nextBase],
        simplifiedTrait: null,
        clarityMatchesLeft: 0,
        traitShiftBanner: shiftBanner,
        board: adaptedBoard,
        cardSeq: shiftSeqRef.cardSeq,
        lastChain: [...nextFight.lastChain, shiftStep],
      };
    }
  }

  return { run: nextRun, fight: nextFight, steps: emitted };
};

/**
 * Handles a mistaken SET tap via `enemyEngine.ts:applyEnemyOnMistake`:
 *  - Overshields (with Tardigrade counter Bounce + Laser steps) -> Nine Lives -> Phoenix Feather -> Hearts!
 *  - Active enemy mistake abilities: Heavy Punisher (2♥), Clock Thief (-9s/-12s), Board Shrinker (-1 card + solvency)!
 */
export const applyLabMistake = (
  run: LabRunState,
  fight: LabFightState,
  opts?: { isCoop?: boolean; partySize?: number }
): {
  run: LabRunState;
  fight: LabFightState;
  shielded: boolean;
  phoenixSaved?: boolean;
  caged?: boolean;
  defeated: boolean;
  events?: EnemyEvent[];
} => {
  if (fight.status !== 'playing' || fight.caged) {
    return { run, fight, shielded: false, defeated: false };
  }

  const enemyRes = applyEnemyOnMistake(asFightRt(fight), run.difficulty, {
    run,
    coopMode: opts?.isCoop,
    partySize: opts?.partySize,
    ...(asFightRt(fight).deckState ? { deckState: asFightRt(fight).deckState } : {}),
    ...(asFightRt(fight).dareRuntime ? { dareRuntime: asFightRt(fight).dareRuntime } : {}),
  });

  let nextRun: LabRunState = enemyRes.run ? { ...enemyRes.run, attrs: { ...enemyRes.run.attrs }, stats: { ...enemyRes.run.stats } } : { ...run, attrs: { ...run.attrs }, stats: { ...run.stats } };
  let nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    ...enemyRes.fight,
    enemyRuntime: enemyRes.enemyRuntime,
    ...(enemyRes.deckState ? { deckState: enemyRes.deckState } : {}),
    streak: 0,
  };

  // Universal Post-Mutation Solvency Gate after mistake (covers Board Shrinker & pointer resync!)
  const mistakeRng = () => nextLabRand(nextRun);
  finalizeLabBoardState(nextFight, nextRun, mistakeRng);
  ensureCorgiGoldenBall(nextFight, nextRun, mistakeRng);

  const shielded = enemyRes.shieldsBroken > 0 && enemyRes.heartsLost === 0;

  if (shielded) {
    return { run: nextRun, fight: nextFight, shielded: true, defeated: false, events: enemyRes.events };
  }

  // Unshielded mistake: Snowball halves, Flawless Crystal resets
  if (hasLabWeapon(nextRun, 'snowball')) {
    nextRun.attrs.snowballDmg = Math.floor((nextRun.attrs.snowballDmg ?? 0) / 2);
  }
  nextFight.flawlessStacks = 0;

  if (enemyRes.revivedBy === 'nine-lives') {
    const reactive = applyReactiveDefenseEffects(nextRun, nextFight, { nineLivesRevived: true, partySize: opts?.partySize });
    return { run: reactive.run, fight: reactive.fight, shielded: false, phoenixSaved: true, defeated: false, events: enemyRes.events };
  }

  if (enemyRes.revivedBy === 'phoenix-feather') {
    const reactive = applyReactiveDefenseEffects(nextRun, nextFight, { phoenixRevived: true, partySize: opts?.partySize });
    const reviveRng = () => nextLabRand(reactive.run);
    finalizeLabBoardState(reactive.fight, reactive.run, reviveRng);
    ensureCorgiGoldenBall(reactive.fight, reactive.run, reviveRng);
    return { run: reactive.run, fight: reactive.fight, shielded: false, phoenixSaved: true, defeated: false, events: enemyRes.events };
  }

  if (enemyRes.caged) {
    return { run: nextRun, fight: nextFight, shielded: false, caged: true, defeated: false, events: enemyRes.events };
  }

  const defeated = enemyRes.defeated || nextRun.hearts <= 0;
  if (defeated) {
    nextRun = {
      ...nextRun,
      phase: 'defeat',
      lastFloorNumber: nextFight.floor,
      lastFloorEnemyName: nextFight.enemy.name,
      lastFloorHistory: nextFight.matchHistory,
      lastFloorSourceDamage: dealtBy(nextRun, nextFight),
      lastFloorSourceCoins: { ...nextFight.sourceCoins },
      lastFloorSourceTriggers: { ...nextFight.sourceTriggers },
      floorDamageHistory: [
        ...(nextRun.floorDamageHistory ?? []),
        {
          floor: nextFight.floor,
          foeName: nextFight.enemy.name,
          totalDamage: nextFight.damageDealt,
          bySource: dealtBy(nextRun, nextFight),
        },
      ],
    };
    nextFight = { ...nextFight, status: 'lost' };
  }
  return { run: nextRun, fight: nextFight, shielded: false, defeated, events: enemyRes.events };
};

export interface TickLabFightEnemyResult {
  fight: LabFightState;
  run: LabRunState;
  events: EnemyEvent[];
  chronoPhase: ChronoPhaseState | null;
  defeated: boolean;
  caged: boolean;
  timedOut: boolean;
  lethalTrapExpired: CrimsonDareId | null;
}

/**
 * Pure per-tick fight clock & enemy ability driver for `LabMode.tsx` and `simBot.ts`:
 *  - Sanitizes non-finite (`NaN`/`Infinity`) or negative `deltaMs` cleanly to `0`!
 *  - Scales clock drain by hero `clockSpeedMult` (Sleepy Sloth `0.5×`) & Chrono-Architect Zero (`1.75×` fast / `0×` stopped)
 *  - Pauses clock & all stall/bomb/dare fuses cleanly while `opts.isChainPlaying` is true!
 *  - Drives `tickEnemyAbilities`, `tickCrimsonDareTimers`, reactive defenses, & `finalizeLabBoardState`!
 */
export const tickLabFightEnemy = (
  fight: LabFightState,
  run: LabRunState,
  deltaMs: number,
  opts?: {
    isChainPlaying?: boolean;
    partySize?: number;
    coopMode?: boolean;
  }
): TickLabFightEnemyResult => {
  const safeDelta = Number.isFinite(deltaMs) && deltaMs > 0 ? Math.round(deltaMs) : 0;
  if (fight.status !== 'playing' || safeDelta === 0) {
    const rt = asFightRt(fight).enemyRuntime;
    const chronoPhase = rt?.activeAbilities.includes('boss_chrono_zero')
      ? getChronoArchitectPhase(fight.elapsedMs)
      : null;
    return {
      fight,
      run,
      events: [],
      chronoPhase,
      defeated: fight.status === 'lost',
      caged: Boolean(fight.caged),
      timedOut: fight.timeLeftMs <= 0,
      lethalTrapExpired: null,
    };
  }

  const prevPhoenixUsed = Boolean(fight.phoenixUsedThisFight);
  const prevNineLivesUsed = Boolean(fight.nineLivesUsedThisFight);

  let nextRun: LabRunRuntimeState = { ...asRunRt(run), attrs: { ...run.attrs }, stats: { ...run.stats } };
  const rng = () => nextLabRand(nextRun);
  const nextElapsedMs = fight.elapsedMs + safeDelta;

  const enemyTick = tickEnemyAbilities(
    asFightRt(fight),
    nextElapsedMs,
    nextRun.difficulty,
    nextRun.fighter,
    rng,
    {
      isChainPlaying: opts?.isChainPlaying,
      run: nextRun,
      partySize: opts?.partySize,
      coopMode: opts?.coopMode,
      ...(asFightRt(fight).deckState ? { deckState: asFightRt(fight).deckState } : {}),
      ...(asFightRt(fight).dareRuntime ? { dareRuntime: asFightRt(fight).dareRuntime } : {}),
    }
  );

  nextRun = enemyTick.run
    ? { ...asRunRt(nextRun), ...enemyTick.run, attrs: { ...enemyTick.run.attrs }, stats: { ...enemyTick.run.stats } }
    : nextRun;
  let nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    ...enemyTick.fight,
    enemyRuntime: enemyTick.enemyRuntime,
    ...(enemyTick.deckState ? { deckState: enemyTick.deckState } : {}),
  };

  // Drain floor clock (paused during chain playback; scaled by Sleepy Sloth 0.85× & Chrono-Architect phase!)
  if (!opts?.isChainPlaying) {
    const heroClockMult = nextRun.clockSpeedMult ?? getLabFighterPassive(nextRun.fighter).clockSpeedMult ?? 1;
    const chronoClockMult = enemyTick.chronoPhase ? enemyTick.chronoPhase.clockSpeedMult : 1;
    const drain = Math.round(safeDelta * heroClockMult * chronoClockMult);
    nextFight.timeLeftMs = Math.max(0, nextFight.timeLeftMs - drain);
  }

  // Tick Crimson Dare timers (Bombed Chest & Guillotine Crown / Clockwork Snare fuses; 0 on Standard!)
  const dareRt = nextFight.dareRuntime ?? nextRun.dareRuntime ?? createCrimsonDareRuntimeState();
  const prevCaged = Boolean(nextFight.caged);
  const bombedSlotBeforeTick = dareRt.bombedChest?.slot;
  const lethalSlotBeforeTick = dareRt.lethalTrap?.slot;
  const dareTick = tickCrimsonDareTimers(
    nextRun,
    nextFight,
    dareRt,
    nextElapsedMs,
    nextRun.difficulty,
    { coopMode: opts?.coopMode, isChainPlaying: opts?.isChainPlaying }
  );
  nextRun = { ...asRunRt(nextRun), ...dareTick.run, dareRuntime: dareTick.dareRuntime };
  nextFight = { ...nextFight, ...dareTick.fight, dareRuntime: dareTick.dareRuntime };

  const tickEvents = [...enemyTick.events];
  if (dareTick.expiredDare === 'bombed_chest' && (dareTick.heartsLost > 0 || dareTick.shieldsBroken > 0)) {
    const dareNineLives = !prevNineLivesUsed && Boolean(nextFight.nineLivesUsedThisFight);
    const darePhoenix = !prevPhoenixUsed && Boolean(nextFight.phoenixUsedThisFight);
    tickEvents.push({
      type: 'bomb_explode',
      message: dareNineLives
        ? 'Nine Lives! Back on your feet at 1 heart!'
        : darePhoenix
          ? 'Phoenix Feather! Back with 1 heart!'
          : dareTick.shieldsBroken > 0 && dareTick.heartsLost === 0
            ? 'Your Shield blocked the Bombed Chest!'
            : `Bombed Chest blew up! −${dareTick.heartsLost} heart${dareTick.heartsLost === 1 ? '' : 's'}!`,
      heartsDelta: -dareTick.heartsLost,
      ...(bombedSlotBeforeTick !== undefined ? { affectedSlots: [bombedSlotBeforeTick] } : null),
    });
  } else if (dareTick.expiredDare === 'guillotine_crown' || dareTick.expiredDare === 'clockwork_snare') {
    const trapName = LAB_CRIMSON_DARE_MAP.get(dareTick.expiredDare)?.name ?? 'Lethal Trap';
    if (dareTick.caged && !prevCaged) {
      // Emit a non-Shield-blocked news event (`clock_thief`) so Co-Op UI shows the cage message instead of "Shield blocked!".
      tickEvents.push({
        type: 'clock_thief',
        message: `${trapName} triggered — caged!`,
        heartsDelta: 0,
        ...(lethalSlotBeforeTick !== undefined ? { affectedSlots: [lethalSlotBeforeTick] } : null),
      });
    } else if (dareTick.instantDefeat || dareTick.heartsLost > 0) {
      tickEvents.push({
        type: 'bomb_explode',
        message: `${trapName} triggered! Instant defeat!`,
        heartsDelta: -dareTick.heartsLost,
        ...(lethalSlotBeforeTick !== undefined ? { affectedSlots: [lethalSlotBeforeTick] } : null),
      });
    }
  } else if (dareTick.expiredDare === 'hourglass_hoard' && dareTick.caged && !prevCaged) {
    tickEvents.push({
      type: 'clock_thief',
      message: 'Hourglass Hoard sandbar ran out — caged!',
      heartsDelta: 0,
    });
  }

  // Execute Phoenix Feather / Nine Lives secondary effects on enemy/dare hits!
  const phoenixRevived = !prevPhoenixUsed && Boolean(nextFight.phoenixUsedThisFight);
  const nineLivesRevived = !prevNineLivesUsed && Boolean(nextFight.nineLivesUsedThisFight);
  if (phoenixRevived || nineLivesRevived) {
    const reactive = applyReactiveDefenseEffects(nextRun, nextFight, {
      phoenixRevived,
      nineLivesRevived,
      partySize: opts?.partySize,
    });
    nextRun = asRunRt(reactive.run);
    nextFight = reactive.fight;
  }

  // Universal Post-Mutation Solvency Gate (covers board_shrink, frost_lock, bomb_plant, spike_plant, chrono_shift, dare expiry!)
  finalizeLabBoardState(nextFight, nextRun, rng);
  ensureCorgiGoldenBall(nextFight, nextRun, rng);

  const timedOut = !opts?.coopMode && nextFight.timeLeftMs <= 0 && nextFight.status !== 'won';
  const caged = Boolean(nextFight.caged || dareTick.caged);
  const defeated = !caged && nextFight.status !== 'won' && (nextFight.status === 'lost' || nextRun.hearts <= 0 || timedOut || dareTick.instantDefeat);

  if (defeated) {
    nextFight.status = 'lost';
    nextRun = {
      ...nextRun,
      phase: 'defeat',
      lastFloorNumber: nextFight.floor,
      lastFloorEnemyName: nextFight.enemy.name,
      lastFloorHistory: nextFight.matchHistory,
      lastFloorSourceDamage: dealtBy(nextRun, nextFight),
      lastFloorSourceCoins: { ...nextFight.sourceCoins },
      lastFloorSourceTriggers: { ...nextFight.sourceTriggers },
      floorDamageHistory: [
        ...(nextRun.floorDamageHistory ?? []),
        {
          floor: nextFight.floor,
          foeName: nextFight.enemy.name,
          totalDamage: nextFight.damageDealt,
          bySource: dealtBy(nextRun, nextFight),
        },
      ],
    };
  }

  return {
    fight: nextFight,
    run: nextRun,
    events: tickEvents,
    chronoPhase: enemyTick.chronoPhase,
    defeated,
    caged,
    timedOut,
    lethalTrapExpired: dareTick.expiredDare,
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
  const synced = syncSquadHpFromTotal(
    asFightRt(prevFight),
    safeHp,
    safeMax,
    prevRun.deck,
    prevRun.difficulty
  );
  const fight: LabFightRuntimeState = {
    ...(synced.fight as LabFightRuntimeState),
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
    const nextBase: AttributeName[] = resolveFloorBaseAttributes(run, fight.enemy.shiftTraits, fight.floor);
    const prevActive = [...fight.activeAttributes];
    fight.traitShifted = true;
    fight.baseAttributes = nextBase;
    fight.activeAttributes = [...nextBase];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = fight.enemy.shiftBanner ?? 'The traits changed!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef, run.deck);
    fight.cardSeq = seqRef.cardSeq;
    finalizeLabBoardState(fight, run, rng);
    traitShifted = true;
  } else {
    finalizeLabBoardState(fight, run);
  }
  return { run, fight, traitShifted };
};

/**
 * Apply an incoming Co-Op combat gift from a teammate (`heal`, `wild_card`, `cleanse`).
 * Bug B8 SEALED: `'wild_card'` stamps 1 Holo Wild-Color card (`wildMask: { color: true }`) — ZERO Hint leak!
 * Respects `glass_vow` no-Shield vow floor and runs `finalizeLabBoardState`!
 */
export const applyCoopLabGift = (
  run: LabRunState,
  fight: LabFightState,
  gift: 'heal' | 'wild_card' | 'cleanse'
): { run: LabRunState; fight: LabFightState; label: string } => {
  const glassVowBlocked = Boolean(asFightRt(fight).dareRuntime?.glassVowActiveThisFloor);
  if (gift === 'heal') {
    const nextHearts = Math.min(run.maxHearts, run.hearts + 1);
    const healed = nextHearts > run.hearts;
    const nextRun = { ...run, hearts: nextHearts };
    const nextFight: LabFightRuntimeState = {
      ...asFightRt(fight),
      shields: healed || glassVowBlocked ? fight.shields : Math.min(LAB_MAX_SHIELDS, fight.shields + 1),
      healsThisFight: fight.healsThisFight + (healed ? 1 : 0),
      overhealsThisFight: fight.overhealsThisFight + (healed ? 0 : 1),
    };
    finalizeLabBoardState(nextFight, nextRun);
    return {
      run: nextRun,
      fight: nextFight,
      label: healed ? '+1 ♥ from Ally!' : glassVowBlocked ? 'Full Hearts (Glass Vow)!' : '+1 Shield from Ally!',
    };
  }
  if (gift === 'wild_card') {
    const board: LabCard[] = [...fight.board];
    const preferredIdx = board.findIndex(c => canStampBoardHolo(c));
    const idx =
      preferredIdx >= 0
        ? preferredIdx
        : board.findIndex(c => !isSlotOrchard(c) && !isCardUnmatchable(c) && !isBoardHazardOrBrain(c));
    const activeWildTrait = fight.activeAttributes.includes('color')
      ? 'color'
      : (fight.activeAttributes[0] ?? 'color');
    if (idx >= 0 && board[idx]) {
      board[idx] = {
        ...board[idx],
        holo: true,
        wildMask: { ...(board[idx].wildMask ?? {}), [activeWildTrait]: true },
        bonusPoints: (board[idx].bonusPoints ?? 0) + 6,
      };
    }
    const nextRun = { ...run };
    const nextFight: LabFightRuntimeState = { ...asFightRt(fight), board };
    finalizeLabBoardState(nextFight, nextRun);
    return {
      run: nextRun, // ZERO Hint leak!
      fight: nextFight,
      label: '+1 Holo Wild Card from Ally!',
    };
  }
  const nextRun = { ...run };
  const nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    shields: glassVowBlocked ? fight.shields : Math.min(LAB_MAX_SHIELDS, fight.shields + 1),
  };
  addFightClockMs(nextFight, 6000);
  finalizeLabBoardState(nextFight, nextRun);
  return {
    run: nextRun,
    fight: nextFight,
    label: glassVowBlocked ? '+6s from Ally!' : '+1 Shield & +6s from Ally!',
  };
};

// ─── Core Match & Sequential Fresh-Refill Chain Resolution ───────────────────

export type ResolveLabMatchResult = LabMatchResult;

interface QueuedAoEWave {
  kind: 'laser' | 'blast' | 'fire' | 'bounce' | 'wipe';
  originSlot: number;
  forcedCol?: boolean;
  overchargeMult: number;
  hopDepth: number;
  provenance: string;
  bonusDmgMult?: number;
  wholeBoard?: boolean;
  crater8?: boolean;
  hitOil?: boolean;
  fromMirrorSplitter?: boolean;
  sourceRefOverride?: string;
  sourceNameOverride?: string;
  isMirrorWave?: boolean;
}

const rollMultiProcCount = (
  pct: number,
  rng: () => number,
  cap: number,
  entropyCtx?: { fight: LabFightState; channel: LabEntropyChannel }
): number => {
  if (pct <= 0) return 0;
  const guaranteed = Math.floor(pct / 100);
  const rem = pct - guaranteed * 100;
  let extra = 0;
  if (rem > 0) {
    if (entropyCtx && shouldUseEntropy(rem)) {
      const rolled = rollEntropyProc(entropyCtx.fight.procAccum ?? {}, entropyCtx.channel, rem, rng);
      entropyCtx.fight.procAccum = { ...rolled.nextState } as Record<string, number>;
      extra = rolled.triggered ? 1 : 0;
    } else {
      extra = rng() * 100 < rem ? 1 : 0;
    }
  }
  return Math.min(cap, guaranteed + extra);
};

export const resolveLabMatch = (
  prevRun: LabRunState,
  prevFight: LabFightState,
  selectedCards: readonly Card[],
  opts?: LabMatchOptions & { coopMode?: boolean; partySize?: number }
): ResolveLabMatchResult => {
  if (prevFight.status !== 'playing' || selectedCards.length !== 3) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  // Reject duplicate card IDs, non-board cards, and unmatchable (locked/frozen/crystal/steel) cards!
  const seenCardIds = new Set<string>();
  const liveSelected: LabCard[] = [];
  for (const sc of selectedCards) {
    if (!sc || !sc.id || seenCardIds.has(sc.id)) {
      return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
    }
    seenCardIds.add(sc.id);
    const found = prevFight.board.find(bc => bc.id === sc.id);
    if (!found || isCardUnmatchable(found)) {
      return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
    }
    liveSelected.push(found);
  }
  if (!isValidLabCombination(liveSelected, prevFight.activeAttributes)) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  const run: LabRunRuntimeState = {
    ...asRunRt(prevRun),
    attrs: { ...prevRun.attrs },
    slotPower: [...prevRun.slotPower],
    weaponSlots: syncWeaponSlots(prevRun),
    weaponMastery: { ...(prevRun.weaponMastery ?? {}) },
    evolvedBranches: { ...(prevRun.evolvedBranches ?? {}) },
    challengeProgress: { ...(prevRun.challengeProgress ?? {}) },
    deck: prevRun.deck ? prevRun.deck.map(c => ({ ...c, stamps: c.stamps ? [...c.stamps] : undefined, wildMask: c.wildMask ? { ...c.wildMask } : undefined })) : undefined,
    stats: { ...prevRun.stats },
  };
  const fight: LabFightRuntimeState = {
    ...asFightRt(prevFight),
    board: prevFight.board.map(c => ({ ...c, stamps: c.stamps ? [...c.stamps] : undefined, wildMask: c.wildMask ? { ...c.wildMask } : undefined })),
    connections: [...prevFight.connections],
    slotPower: [...prevFight.slotPower],
    boardSlotStamps: prevFight.boardSlotStamps ? [...prevFight.boardSlotStamps] : undefined,
    oiledSlots: [...(prevFight.oiledSlots ?? [])],
    activeAttributes: [...prevFight.activeAttributes],
    baseAttributes: [...prevFight.baseAttributes],
    findTimesMs: [...prevFight.findTimesMs],
    sourceTriggers: { ...prevFight.sourceTriggers },
    sourceDamage: { ...prevFight.sourceDamage },
    sourceCoins: { ...prevFight.sourceCoins },
    matchHistory: [...prevFight.matchHistory],
    ...(prevFight.squadHps ? { squadHps: [...prevFight.squadHps] } : {}),
    ...(prevFight.squadMaxHps ? { squadMaxHps: [...prevFight.squadMaxHps] } : {}),
    bingoStampedSlots: [...(prevFight.bingoStampedSlots ?? [])],
    bingoCount: prevFight.bingoCount ?? 0,
    goldenEggSlot: prevFight.goldenEggSlot ?? null,
    goldenEggCardId: prevFight.goldenEggCardId ?? null,
    goldenBallSlot: prevFight.goldenBallSlot ?? null,
    goldenBallCardId: prevFight.goldenBallCardId ?? null,
    cryoSlot: prevFight.cryoSlot ?? null,
    cryoMatchesLeft: prevFight.cryoMatchesLeft ?? 0,
    wantedTrait: prevFight.wantedTrait ? { ...prevFight.wantedTrait } : null,
    prevMatchColors: [...(prevFight.prevMatchColors ?? [])],
    prevMatchShapes: [...(prevFight.prevMatchShapes ?? [])],
    flawlessStacks: prevFight.flawlessStacks ?? 0,
    overchargeNextProc: prevFight.overchargeNextProc ?? 0,
    challengeProgress: { ...(prevFight.challengeProgress ?? run.challengeProgress ?? {}) },
    procAccum: prevFight.procAccum
      ? { ...prevFight.procAccum }
      : ({ ...createProcAccumulator() } as Record<string, number>),
  };

  const rng = () => nextLabRand(run);
  const seqRef = { cardSeq: fight.cardSeq };
  // Initialize / reset per-Set persistent deck draw state (`deckEngine.ts`)
  const rawDeckState: LabDeckState = resetSetReshuffles(
    fight.deckState ??
      createFightDeckState(
        run.deck && run.deck.length > 0 ? run.deck : createInitialRunDeck(rng),
        rng,
        Math.max(1, fight.cardSeq + 1)
      )
  );
  // Deep-clone all piles so permanent deck upgrades (E1) mutate `deckState` cleanly without touching `prevFight.deckState`!
  const cloneDeckRecord = (c: LabDeckCard): LabDeckCard => ({
    ...c,
    stamps: c.stamps ? [...c.stamps] : undefined,
    wildMask: c.wildMask ? { ...c.wildMask } : undefined,
  });
  let deckState: LabDeckState = {
    ...rawDeckState,
    deck: rawDeckState.deck.map(cloneDeckRecord),
    drawPile: rawDeckState.drawPile.map(cloneDeckRecord),
    discardPile: rawDeckState.discardPile.map(cloneDeckRecord),
  };
  run.deck = deckState.deck;

  /** Bug E1 FIXED: Permanently mutate a deck card across `deckState.deck`, `drawPile`, and `discardPile`, syncing `run.deck`. */
  const mutatePermanentDeckCard = (deckCardId: string, mutator: (card: LabDeckCard) => void): boolean => {
    const canonical = deckState.deck.find(d => d.id === deckCardId);
    if (!canonical) return false;
    mutator(canonical);
    for (const dp of deckState.drawPile) {
      if (dp.id === deckCardId) mutator(dp);
    }
    for (const dis of deckState.discardPile) {
      if (dis.id === deckCardId) mutator(dis);
    }
    run.deck = deckState.deck;
    return true;
  };
  // Ensure enemyRuntime exists AND is shallow-cloned so frozen `prevFight.enemyRuntime` is NEVER mutated!
  if (!fight.enemyRuntime) {
    fight.enemyRuntime = createEnemyRuntimeState(fight.enemy, run.difficulty);
  } else {
    fight.enemyRuntime = {
      ...fight.enemyRuntime,
      activeAbilities: [...fight.enemyRuntime.activeAbilities],
      activeBombs: fight.enemyRuntime.activeBombs.map(b => ({ ...b })),
      voidMawStaggersCrossed: [...fight.enemyRuntime.voidMawStaggersCrossed],
    };
  }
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
  let openingTraitMult = 1;
  /** What the Set made by hand pays (`prices.ts`). Its Echoes pay the same (re-evaluating `rainbow` per Echo). */
  let setPrices: PaidPrice[] = [];
  let allPaidSetPrices: PaidPrice[] = [];
  let echoPrice: { mult: number; parts: StoryPart[] } = { mult: 1, parts: [] };
  let totalBlastsThisSet = 0;
  let totalFiresForEnemyCtx = 0;
  let totalWipesThisSet = 0;
  let anyCritThisSet = false;
  let brainThisSet = false;
  const aoeHitSlotsThisSet = new Set<number>();
  const aoeHitCardIdsThisSet = new Set<string>();
  const recordAoEHitSlots = (slots: readonly number[]) => {
    for (const s of slots) {
      aoeHitSlotsThisSet.add(s);
      const id = fight.board[s]?.id;
      if (id) aoeHitCardIdsThisSet.add(id);
    }
  };
  const shatteredCardIds = new Set<string>();
  const openingHinted = Boolean(opts?.hinted);
  const openingUsedFullWild = Boolean(opts?.usedFullWild || liveSelected.some(c => c.isWild));
  const chainId = fight.lastChainId + 1;

  let activeEnemyFilterCtx: EnemySetContext = {
    matchedSlots: [],
    matchedCards: liveSelected,
    activeAttributes: fight.activeAttributes,
    isRainbow: false,
    isAllUnique: false,
    isCrit: false,
    isEcho: Boolean(opts?.isEcho),
    isMirrorWave: Boolean(opts?.isMirrorWave),
  };

  // Snapshot the 3 opening matched cards before chain mutations
  const foeHpBefore = prevFight.foeHp;
  const activeSquad = getLabEnemySquad(fight.enemy);
  const hasMultiSquad = Boolean(fight.squadHps && fight.squadHps.length > 1 && activeSquad.length === fight.squadHps.length);
  if (hasMultiSquad && fight.squadHps && fight.squadMaxHps) {
    const maxSum = fight.squadMaxHps.reduce((a, b) => a + b, 0);
    const hpSum = fight.squadHps.reduce((a, b) => a + b, 0);
    if (Math.round(maxSum) !== Math.round(fight.foeMaxHp) || Math.round(hpSum) !== Math.round(fight.foeHp)) {
      const reconciledMax =
        Math.round(maxSum) === Math.round(fight.foeMaxHp)
          ? fight.squadMaxHps
          : computeSquadMaxHps(activeSquad, fight.foeMaxHp);
      fight.squadMaxHps = reconciledMax;
      const synced = syncSquadHpFromTotal({ ...fight, squadMaxHps: reconciledMax }, fight.foeHp);
      fight.squadHps = synced.fight.squadHps;
      fight.squadIndex = synced.fight.squadIndex;
    }
  }
  const activeSquadIdx = hasMultiSquad
    ? Math.max(0, Math.min(fight.squadHps!.length - 1, fight.squadIndex ?? 0))
    : 0;
  const squadBehindFloor = hasMultiSquad ? computeSquadBehindFloor(fight) : 0;
  const currentTargetHpBefore = hasMultiSquad ? Math.max(0, fight.squadHps![activeSquadIdx]) : foeHpBefore;
  const currentTargetAbility = hasMultiSquad ? (activeSquad[activeSquadIdx]?.abilityId ?? null) : null;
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

  // Increment Weapon Mastery progress (doubled by Master's Anvil & Panda's 3-slot focus; recognizes unionPartnerId!)
  const addWeaponMastery = (weaponId: string, amount = 1) => {
    if (!hasLabWeapon(run, weaponId) || run.evolvedWeapons.includes(weaponId)) return;
    const mult = (relicCount(run, 'master-anvil') > 0 ? 2 : 1) * (run.fighter === 'Panda' ? 2 : 1);
    run.weaponMastery = run.weaponMastery ?? {};
    run.weaponMastery[weaponId] = (run.weaponMastery[weaponId] ?? 0) + amount * mult;
  };

  let raised = raisedNow(prevRun, prevFight);
  const takeGains = () => {
    const now = raisedNow(run, fight);
    const gains = gainsBetween(raised, now);
    raised = now;
    return gains;
  };

  /**
   * Bug B1 FIXED: Lossless 250-step watchdog!
   * Steps 1..250 emit normally; steps 251+ fold 100% of damageDelta AND coinsDelta cleanly into
   * a single final `CHAIN SUPERNOVA!` summary beat so ZERO damage or coins are ever lost!
   */
  let supernovaIdx = -1;
  /** The multipliers of a Set that dealt nothing by itself: told on the first hit that does. */
  let untold: StoryPart[] = [];
  let startOfSetTotalCoins = run.attrs.totalCoinsEarned;
  const maxEchoDepth = Math.min(
    LAB_ABSOLUTE_MAX_ECHO_DEPTH,
    LAB_MAX_ECHO_DEPTH + (relicCount(run, 'chain-reaction') > 0 ? 1 : 0)
  );
  const understudies = new Set(getUnderstudyTargets(run));
  let foeHadItsSay = false;
  const pushStep = (
    sInput: Omit<ChainStep, 'id'>,
    stepOpts?: { bypassEnemyFilter?: boolean; tell?: { base: number; parts: StoryPart[] }; omitUntoldRefs?: readonly string[] }
  ) => {
    let s = sInput;
    const dealt = s.damageDelta;
    let tell = stepOpts?.tell;
    // Post-Match reactive hits (Phoenix wipe, Dare, enemy) bypass the enemy filter: they never wear the Match's multipliers.
    if (dealt > 0 && untold.length > 0 && !stepOpts?.bypassEnemyFilter) {
      const activeUntold = stepOpts?.omitUntoldRefs
        ? untold.filter(p => !stepOpts.omitUntoldRefs!.includes(p.ref))
        : untold;
      if (!tell) {
        if (activeUntold.length > 0) {
          const liveNow = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });
          const critMult = s.isSuperCrit
            ? superCritMultOf(liveNow.critPct, liveNow.critMult)
            : s.isCrit
              ? liveNow.critMult
              : 1;
          const critBy = s.isCrit
            ? giverOf('crit', fight.critsThisFight, run, fight, id => hasLabWeapon(run, id), {
                coinsEarnedSnapshot: startOfSetTotalCoins,
                luck: liveNow.luck,
              })
            : s.sourceRef;
          const fmtCrit = Math.round(critMult * 100) / 100;
          tell = {
            base: dealt / activeUntold.reduce((m, p) => m * (p.mult ?? 1), critMult),
            parts: s.isCrit
              ? [...activeUntold, { ref: critBy, mult: critMult, say: `${s.isSuperCrit ? 'SUPER ' : ''}CRIT ×${fmtCrit}` }]
              : activeUntold,
          };
          untold = [];
        }
      } else {
        // Dedup on (ref, role): a relic already told as a CRIT or a penalty still owes its own positive boost.
        const roleKey = (p: StoryPart) =>
          `${p.ref}|${p.say?.includes('CRIT') ? 'crit' : (p.mult ?? 1) < 1 ? 'bad' : 'good'}`;
        const existingRefs = new Set(tell.parts.map(roleKey));
        const missingUntold = activeUntold.filter(p => !existingRefs.has(roleKey(p)));
        if (missingUntold.length > 0) {
          const untoldMult = missingUntold.reduce((m, p) => m * (p.mult ?? 1), 1);
          tell = {
            base: tell.base / untoldMult,
            parts: [
              ...missingUntold,
              ...tell.parts.map(p => (p.add !== undefined ? { ...p, add: p.add / untoldMult } : p)),
            ],
          };
        }
        if (activeUntold.length > 0) untold = [];
      }
    }
    if (s.damageDelta > 0 && !stepOpts?.bypassEnemyFilter) {
      const filtered = applyEnemyDamageFilter(s.damageDelta, fight, {
        ...activeEnemyFilterCtx,
        isCrit: Boolean(s.isCrit),
      });
      if (filtered.damage !== s.damageDelta) {
        const updatedBadge = replaceStepDamageText(s.badge, s.damageDelta, filtered.damage, { allowBare: true });
        const updatedCauseBase = replaceStepDamageText(s.causeText, s.damageDelta, filtered.damage);
        s = {
          ...s,
          damageDelta: filtered.damage,
          badge: updatedBadge,
          causeText: filtered.note ? `${updatedCauseBase} (${filtered.note})` : updatedCauseBase,
        };
        if (filtered.by && !foeHadItsSay) {
          foeHadItsSay = true;
          tell = { base: tell?.base ?? dealt, parts: [...(tell?.parts ?? []), { ref: `foe:${filtered.by}`, mult: filtered.damage / dealt }] };
        }
      }
    }
    if (tell && s.damageDelta > 0) {
      const story = storyOf(tell.base, tell.parts, s.damageDelta);
      if (story) s = { ...s, story };
    }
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

    if (steps.length >= LAB_MAX_CHAIN_STEPS) {
      const gains = takeGains();
      if (supernovaIdx < 0) {
        supernovaIdx = steps.length - 1;
        const prev = steps[supernovaIdx];
        steps[supernovaIdx] = {
          ...prev,
          story: undefined,
          sourceName: 'Mega Cascade!',
          causeText: 'And much more! All of it counts.',
          badge: LAB_SUPERNOVA_BADGE,
          damageDelta: prev.damageDelta + s.damageDelta,
          coinsDelta: prev.coinsDelta + s.coinsDelta,
          ...(gains.length > 0 ? { gains: addGains(prev.gains, gains) } : {}),
        };
      } else {
        const cur = steps[supernovaIdx];
        steps[supernovaIdx] = {
          ...cur,
          damageDelta: cur.damageDelta + s.damageDelta,
          coinsDelta: cur.coinsDelta + s.coinsDelta,
          ...(gains.length > 0 ? { gains: addGains(cur.gains, gains) } : {}),
        };
      }
      return;
    }

    const gains = takeGains();
    steps.push({
      ...s,
      ...(openingHinted ? { hinted: true } : {}),
      ...(gains.length > 0 ? { gains } : {}),
      id: `c${chainId}-s${++stepSeq}`,
    });
  };

  const awardCoins = (raw: number, coinGoldMult = 1): number => {
    if (raw <= 0) return 0;
    const stats = computeLabLiveStats(run, fight);
    const gained = Math.max(1, Math.round(raw * coinGoldMult * stats.coinMult));
    run.coins += gained;
    run.attrs.totalCoinsEarned += gained;
    fight.coinsEarnedThisFight += gained;
    return gained;
  };

  const resolveMoneyCannonDelta = (
    coinsGained: number,
    slots: number[],
    scaleFn: (raw: number) => number,
    pushOpts?: { bypassEnemyFilter?: boolean }
  ): number => {
    const mcCount = relicCount(run, 'money-cannon');
    if (coinsGained <= 0 || mcCount <= 0) return 0;
    const totalC = (fight.moneyCannonCarry ?? 0) + coinsGained;
    const chunks = Math.floor(totalC / ITEM.moneyCannon.coins);
    fight.moneyCannonCarry = totalC % ITEM.moneyCannon.coins;
    if (chunks > 0 && fight.foeHp > 0) {
      const cannonDmg = scaleFn(chunks * ITEM.moneyCannon.damage * mcCount);
      pushStep(
        {
          kind: 'coin',
          sourceRef: 'relic:money-cannon',
          sourceName: 'Money Cannon',
          icon: 'delapouite/gold-stack',
          accent: '#B45309',
          causeText: `${chunks * ITEM.moneyCannon.coins} coins earned: +${cannonDmg} Money Cannon damage!`,
          badge: `+${cannonDmg} CANNON`,
          damageDelta: cannonDmg,
          coinsDelta: 0,
          affectedSlots: slots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        },
        pushOpts
      );
      return cannonDmg;
    }
    return 0;
  };

  const addSlotPower = (slot: number, add: number) => {
    if (add <= 0 || slot < 0 || slot >= fight.slotPower.length) return;
    fight.slotPower[slot] = (fight.slotPower[slot] ?? 0) + add;
  };

  /** Collect Hidden Treasure Chest immediately from manual match, Monkey Mirror, Echo, or ANY AoE wave (Bug B7!). */
  const tryCollectHiddenChest = (slots: readonly number[]) => {
    const chestSlot = fight.hiddenChestSlot;
    if (chestSlot === null || chestSlot === undefined) return;
    if (!slots.includes(chestSlot)) return;
    fight.hiddenChestSlot = null;
    fight.hiddenChestFound = true;
    if (run.pendingTreasure) {
      const fallbackCoins = 25 + relicCount(run, 'treasure-map') * 20;
      run.coins += fallbackCoins;
      run.attrs.totalCoinsEarned += fallbackCoins;
      fight.coinsEarnedThisFight += fallbackCoins;
      pushStep(
        {
          kind: 'coin',
          sourceRef: 'card:chest',
          sourceName: 'Chest Bonus!',
          icon: 'lorc/locked-chest',
          accent: '#CA8A04',
          causeText: `Chest already waiting: paid +${fallbackCoins} bonus coins instead!`,
          badge: `+${fallbackCoins}¢`,
          damageDelta: 0,
          coinsDelta: fallbackCoins,
          affectedSlots: [chestSlot],
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        },
        { bypassEnemyFilter: true }
      );
      return;
    }
    const pending = buildLabPendingTreasure(run, fight.floor, chestSlot, rng);
    if (pending.choices.length > 0) {
      run.pendingTreasure = pending;
      pushStep({
        kind: 'coin',
        sourceRef: 'board',
        sourceName: 'Hidden Treasure!',
        icon: 'lorc/locked-chest',
        accent: '#D97706',
        causeText: 'Uncovered a Hidden Treasure Chest — open after the fight!',
        badge: LAB_CHEST_BADGE,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [chestSlot],
        vfx: 'starburst',
        highlightAttr: 'luck',
        sound: 'rainbow',
      });
    }
  };

  const rollCritHit = (
    rawDmg: number,
    critPct: number,
    critMult: number,
    critOpts?: { forceCrit?: boolean; allowZeroCrit?: boolean }
  ): { dmg: number; isCrit: boolean; isSuperCrit: boolean; mult: number } => {
    if (rawDmg <= 0 && !critOpts?.forceCrit && !critOpts?.allowZeroCrit) {
      return { dmg: rawDmg, isCrit: false, isSuperCrit: false, mult: 1 };
    }
    const guaranteed = Boolean(critOpts?.forceCrit) || critPct >= 100;
    let hitCrit = guaranteed;
    if (!hitCrit && critPct > 0) {
      if (shouldUseEntropy(critPct)) {
        const rolled = rollEntropyProc(fight.procAccum ?? {}, 'crit', critPct, rng);
        fight.procAccum = { ...rolled.nextState } as Record<string, number>;
        hitCrit = rolled.triggered;
      } else {
        hitCrit = rng() * 100 < critPct;
      }
    }
    if (!hitCrit) return { dmg: rawDmg, isCrit: false, isSuperCrit: false, mult: 1 };
    const overflowPct = Math.max(0, critPct - 100);
    const isSuperCrit = overflowPct >= 100 || (overflowPct > 0 && rng() * 100 < overflowPct);
    const mult = isSuperCrit ? superCritMultOf(critPct, critMult) : critMult;
    fight.critsThisFight += 1;
    fight.luckyCritsThisFight += 1;
    if (isSuperCrit) fight.superCritsThisFight += 1;
    run.stats.totalCrits = (run.stats.totalCrits ?? 0) + 1;
    anyCritThisSet = true;
    return { dmg: rawDmg > 0 ? Math.round(rawDmg * mult) : 0, isCrit: true, isSuperCrit, mult };
  };

  // Snapshot pre-Match Crimson Dare trap pointers BEFORE Wave-0 refill / finalizeLabBoardState can clear them!
  const dareRuntimeBeforeSet = fight.dareRuntime ?? run.dareRuntime ?? createCrimsonDareRuntimeState();

  // Persistent across Echoes within this Match (fixes Eternal Flame Echo fire-counting & HUD `firesThisFight`!)
  if (fight.firesThisFight === undefined) {
    fight.firesThisFight = fight.matchHistory.reduce(
      (sum, rec) => sum + rec.steps.filter(s => s.kind === 'fire' && s.sound === 'fire').length,
      0
    );
  }

  // Hoisted across depth=0 & Echoes so Echo #1's `+15% Echo` (Twin Seed:A) feeds Echo #2 cleanly!
  let bonusEchoPctThisMatch = 0;
  let bonusEchoSourceRef: string | undefined;

  // Post-Phase-E accumulators (applied AFTER Phase B Waves, Phase D Echoes & Phase E base replenishment!)
  let pendingMarkSpreadCount = 0;
  let pendingCrossbowAMarks = 0;
  let pendingBountyCorralMarks = 0;
  let pendingTarDetonatorSticky = 0;
  let pendingTwinMintHolo = 0;
  let pendingEchoStoneAHolos = 0;
  let pendingChaosShardAHolos = 0;
  let pendingSunbeamLensHolos = 0;
  let pendingShrapnelLoomLinks = 0;
  let pendingShrapnelLoomCards = 0;
  const pendingCardLassoA: { slots: number[]; pwrAdd: number }[] = [];
  const deferredPinataACraters: number[] = [];
  let pendingConfettiNovaHolos = 0;
  let pendingPaintedPinataColor: Color | null = null;
  let pendingPaintedPinataColorActive = false;
  let pendingPaintedPinataHolos = 0;
  // Unified Phase-E Math.max bolt refill pool (Capybara / Rally Horn / Overvolt Coil / Arc Conductor / Storm Beam / Arc Pinball / Storm Magnet)
  // so fresh bolts survive same-turn Lasers/AoE without stacking additively across bolt refillers.
  let pendingBoltRefillPool = 0;
  let pendingStreamerPinataLinks = 0;
  let pendingWovenGridLinks = 0;
  let pendingVoltaicTetherLinks = 0;
  let pendingPinballTetherLinks = 0;
  let pendingSolarRefineryOils = 0;
  let pendingChainCraterMines = 0;
  let pendingConfettiKegStickies = 0;
  let pendingGildedCanvasColor: Color | null = null;
  let pendingGildedCanvasColorActive = false;
  let pendingGildedCanvasPaints = 0;
  // World Brush & Paint Roller paints (and their Holo / Gold / power boosts) land in Phase E AFTER Clarity Lens & Echoes!
  let pendingWorldBrush: { branch: 'A' | 'B' | null; copies: number; color: Color; colorActive: boolean; lv: LabWeaponLevel } | null = null;
  let pendingPaintRoller: {
    branch: 'A' | 'B' | null;
    copies: number;
    lv: LabWeaponLevel;
    color: Color;
    colorActive: boolean;
    allSameColor: boolean;
    matchedSlots: number[];
  } | null = null;
  let pendingGildedCanvasGolds = 0;
  let pendingTwinKaleidoscopeAnchor: LabCard | null = null;
  let pendingTwinKaleidoscopeCount = 0;
  let pendingGildedDragonHolos = 0;
  const deferredMuralRows: { row: number[]; color: Color }[] = [];
  const pendingGoldenGooseHatches: { copies: number; branch: 'A' | 'B' | null; eggSlot: number; lv: LabWeaponLevel }[] = [];

  /**
   * Executes one Match (depth = 0 for manual opening Match, depth >= 1 for Echoes).
   * Echoes inherit `hinted` & `usedFullWild` status from the originating Match (zero Hint-Echo exploit!).
   */
  const executeSingleSet = (
    trioCards: readonly Card[],
    depth: number,
    echoOverchargeMult = 1,
    echoSourceOverride?: string
  ) => {
    const isEcho = depth > 0 || Boolean(opts?.isEcho);
    // `untold` belongs to ONE Match pass: never leak a previous Match's multipliers into an Echo.
    untold = [];
    const matchedSlots: number[] = [];
    for (const c of trioCards) {
      const idx = fight.board.findIndex(bc => bc.id === c.id);
      if (idx >= 0) matchedSlots.push(idx);
    }
    if (matchedSlots.length !== 3) return;

    const liveCards = matchedSlots.map(i => fight.board[i]);
    // Pre-Wave-0 snapshot of the 3rd (last) tapped card for Clone Mirror so shattered Glass, decremented Sticky,
    // cleared oiledSlots, and inactive canonical deck traits are NEVER lost before Phase C!
    const rawThirdAnchor = liveCards[2] ?? liveCards[0];
    const cloneAnchorPreIdx = !rawThirdAnchor.isWild
      ? liveCards.length - 1
      : (() => {
          for (let ci = liveCards.length - 1; ci >= 0; ci--) {
            if (!liveCards[ci].isWild) return ci;
          }
          return liveCards.length - 1;
        })();
    const cloneAnchorPreCard = liveCards[cloneAnchorPreIdx] ?? rawThirdAnchor;
    const cloneAnchorPreSlot = matchedSlots[cloneAnchorPreIdx] ?? matchedSlots[2] ?? matchedSlots[0];
    const cloneAnchorPreSnap: {
      boardCard: LabBoardCard;
      canonicalPre?: LabDeckCard;
      slot: number;
      wasOiledSlot: boolean;
      activeAttributes: AttributeName[];
      simplifiedTrait: AttributeName | null;
    } = {
      boardCard: {
        ...cloneAnchorPreCard,
        ...(cloneAnchorPreCard.stamps ? { stamps: [...cloneAnchorPreCard.stamps] } : null),
        ...(cloneAnchorPreCard.wildMask ? { wildMask: { ...cloneAnchorPreCard.wildMask } } : null),
      },
      canonicalPre: cloneAnchorPreCard.deckCardId
        ? (() => {
            const found = deckState.deck.find(d => d.id === cloneAnchorPreCard.deckCardId);
            return found ? cloneDeckRecord(found) : undefined;
          })()
        : undefined,
      slot: cloneAnchorPreSlot,
      wasOiledSlot: Boolean(fight.oiledSlots?.includes(cloneAnchorPreSlot)),
      activeAttributes: [...fight.activeAttributes],
      simplifiedTrait: fight.simplifiedTrait ?? null,
    };
    const sinceLastMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
    const baseTraitCount = fight.baseAttributes.length; // Bug B12: Clarity Lens preserves full trait tier!
    const foxWindow = foxFastWindowMs(baseTraitCount);
    // Unified trait-scaled Fast Match window (8s on 2–3 traits, 12s on 4 traits, plus Match #1 counts) for both Fast Match gear & Sly Fox.
    const isFastMatch = !isEcho && (fight.matches === 0 || sinceLastMs <= foxWindow);
    const isFoxFast = run.fighter === 'Sly Fox' && isFastMatch;
    const isFourthBeat = !isEcho && relicCount(run, 'fourth-beat') > 0 && (fight.matches + 1) % 4 === 0;

    // Start-of-Set snapshot for uncapped Coin-to-Proc converters (`powder-purse`, `coin-beam`, `gilded-ember`, `golden-catalyst`)
    startOfSetTotalCoins = run.attrs.totalCoinsEarned;
    const coinsBeforeSet = fight.coinsEarnedThisFight;

    if (!isEcho) {
      if (fight.elapsedMs > 0) fight.findTimesMs.push(sinceLastMs);
      fight.matches += 1;
      run.stats.totalMatches += 1;
      fight.lastMatchAtMs = fight.elapsedMs;
      if (openingHinted) {
        fight.hintedMatches = (fight.hintedMatches ?? 0) + 1;
      }
      fight.streak = isFastMatch ? fight.streak + 1 : 0;
      if (relicCount(run, 'flawless-crystal') > 0) {
        fight.flawlessStacks = (fight.flawlessStacks ?? 0) + 1;
      }
      const isHareSalvoEarly = run.fighter === 'March Hare' && onHareBeat(fight.matches);
      const isMonkeyFullMirrorEarly =
        run.fighter === 'Monkey' &&
        !opts?.isMirrorWave &&
        matchedSlots.filter(s => getMirrorSlot(s, fight.board.length, LAB_GRID_COLS) !== null).length >= 2;
      const snowCopies = effectiveWeaponTriggers(run, 'snowball', {
        isFoxFast,
        isFourthBeat,
        isHareSalvo: isHareSalvoEarly,
        isMonkeyFullMirror: isMonkeyFullMirrorEarly,
      });
      if (snowCopies > 0) {
        const evoSnow = getLabWeaponEvoBranch(run, 'snowball');
        const snowLv = getLabWeaponLevel(run, 'snowball');
        const snowStep = evoSnow === 'B'
          ? atLv(WEAPON_UPGRADES.snowball.evoBGrowDmg, snowLv)
          : evoSnow === 'A'
            ? atLv(WEAPON_UPGRADES.snowball.evoAGrowDmg, snowLv)
            : atLv(WEAPON_UPGRADES.snowball.growDmg, snowLv);
        run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + snowStep * snowCopies;
        addWeaponMastery('snowball', 1);
      }
      for (const wid of new Set<string>(run.weapons)) {
        if (['field-stone', 'trash-compactor', 'aegis-ward', 'understudy', 'echo-stone', 'link-stone', 'paint-roller', 'war-drum', 'mirror-shard'].includes(wid)) {
          addWeaponMastery(wid, 1);
        }
      }
    }

    const statsBefore = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });
    const t = classifyLabMatch(liveCards, fight.activeAttributes, fight.simplifiedTrait);
    const {
      colorActive,
      allSameColor,
      allCircles,
      allBolts,
      allOrange,
      isAllUnique,
    } = t;

    // Bug B6 FIXED: Thunderhead strictly guards `t.shapeActive` & NEVER turns non-Bolt Sets into All-Bolt!
    // Distinguish Full Wildcards (half-damage penalty) from Single-Trait Wildcards (`wildMask`, full damage & union/Evo B payoff!).
    const fullWildsInMatch = liveCards.filter(c => Boolean(c.isWild)).length;
    const anyWildsInMatch = liveCards.filter(
      c => Boolean(c.isWild || (c.wildMask && Object.keys(c.wildMask).length > 0))
    ).length;
    const usedFullWildThisSet = isEcho ? openingUsedFullWild : (Boolean(opts?.usedFullWild) || fullWildsInMatch > 0);
    const isRainbow = t.isRainbow;
    const holoCount = liveCards.filter(c => c.holo).length;
    const matchedMarkedSlots = matchedSlots.filter((_, k) => isLabCardMarked(liveCards[k]));
    const touching3 = areThreeSlotsTouching(matchedSlots);
    const matchedGoldenBall = liveCards.some(c => Boolean(c.isGoldenBall));
    const cairnSlot = fight.cairnSlot ?? (run.fighter === 'Cairn Turtle' ? HERO_CAIRN_SLOT : centerSlotForBoard(fight.board.length));

    if (!isEcho) {
      openingWasRainbow = isRainbow;
      openingWasAllUnique = isAllUnique;
      openingWasAllBolts = allBolts;
      openingWasAllSameEverything = t.isAllSameEverything;
      openingWasAllDiffShapes = t.isAllDiffShapes;
      openingWasAllDiffNumbers = t.isAllDiffNumbers;
      openingWasAllDiffShading = t.isAllDiffShading;
    }

    // Update live EnemySetContext for `applyEnemyDamageFilter` on all steps emitted by this Set
    activeEnemyFilterCtx = {
      matchedSlots,
      matchedCards: liveCards,
      activeAttributes: fight.activeAttributes,
      isRainbow,
      isAllUnique,
      isCrit: false,
      isEcho,
      isMirrorWave: Boolean(opts?.isMirrorWave),
    };

    // ── Whole-Chain Active-Trait & Hero Multipliers (Bug B4 FIXED!) ──────────
    const traitMult = activeTraitMultiplier(baseTraitCount, {
      hinted: openingHinted,
      usedFullWild: usedFullWildThisSet,
    });
    if (!isEcho) openingTraitMult = traitMult;

    const heroWorth = heroSetWorth(run.fighter, {
      isEcho,
      nth: fight.matches,
      waitedMs: sinceLastMs,
      rainbow: isRainbow,
      bolts: allBolts,
      orange: allOrange,
      bonusCard: matchedGoldenBall || liveCards.some(c => c.holo || (c.bonusPoints ?? 0) > 0),
      goldenBall: matchedGoldenBall,
      middle: matchedSlots.includes(cairnSlot),
      activeTraitCount: baseTraitCount,
      pureOpticsLocked: statsBefore.pureOpticsLocked,
    });

    // Plump Pig's savings bonus now lives in `computeLabLiveStats().baseDamageMult` (and its `damageParts`).

    // Lane Specialist multipliers (applied across ALL damage channels; trait-purist penalties only fire while their trait is active!)
    const chameleonCount = relicCount(run, 'chameleon-crown');
    const rainbowPenaltyApplies = t.colorActive && !isRainbow;
    const boltPenaltyApplies = t.shapeActive && !allBolts;
    const chameleonPenaltyApplies = t.colorActive && t.allSameColor && chameleonCount > 0;
    const laneMult =
      (isRainbow ? statsBefore.rainbowDmgMult : rainbowPenaltyApplies ? statsBefore.nonRainbowDmgMult : 1) *
      (allBolts ? statsBefore.boltDmgMult : boltPenaltyApplies ? statsBefore.nonBoltDmgMult : 1) *
      (isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult) *
      (chameleonPenaltyApplies ? Math.pow(0.9, chameleonCount) : 1);

    // Glass cards manually matched: 2^g whole-chain damage!
    const glassMatchedCount = liveCards.filter(c => c.material === 'glass').length;
    const glassManualMult = glassMatchedCount > 0 ? Math.pow(2, glassMatchedCount) : 1;

    // Gold Foil cards manually matched: 2^g coins on Pass 0!
    const goldFoilMatchedCount = liveCards.filter(c => c.material === 'gold').length;
    const goldFoilCoinMult = goldFoilMatchedCount > 0 ? Math.pow(2, goldFoilMatchedCount) : 1;

    // Boss Hunter (`silver-bullet`): +30% damage vs Elites & Bosses across the whole chain!
    const sbCount = relicCount(run, 'silver-bullet');
    const bossHunterMult = sbCount > 0 && (fight.enemy.isElite || fight.enemy.isBoss)
      ? 1 + 0.25 * sbCount
      : 1;

    // Prism Chrysalis manual ripe harvest (3/3 -> ×3 damage, ×5 with Harvest Scythe credited separately!)
    let chrysalisBaseMult = 1;
    let chrysalisScytheMult = 1;
    const ripeChrysalisSlots = !isEcho
      ? matchedSlots.filter(s => fight.board[s]?.orchardKind === 'chrysalis' && (fight.board[s]?.orchardStacks ?? 0) >= 3)
      : [];
    if (ripeChrysalisSlots.length > 0) {
      chrysalisBaseMult = Math.pow(3, ripeChrysalisSlots.length);
      if (relicCount(run, 'harvest-scythe') > 0) {
        chrysalisScytheMult = ITEM.harvestScythe.times;
      }
    }
    const chrysalisHarvestMult = chrysalisBaseMult * chrysalisScytheMult;

    // Prices on Sets (`prices.ts`). An Echo preserves timing/foe prices from its opening Match, excludes `when: 'made'`, and re-evaluates `when: 'rainbow'` against its own `isRainbow`!
    if (depth === 0) {
      const paid = pricesPaid(run);
      allPaidSetPrices = paid.filter(p => p.price.kind === 'set' && p.price.when !== 'any');
      echoPrice = laneWorth(run, paid, 'echo');
      if (!isEcho) {
        const facts = {
          fast: isFastMatch,
          waitedMs: sinceLastMs,
          rainbow: isRainbow,
          bigFoe: Boolean(fight.enemy.isElite || fight.enemy.isBoss),
        };
        // Unconditional `when: 'any'` prices (e.g. Clarity Lens ×0.8) are already folded into `statsBefore.baseDamageMult`/`damageParts`!
        setPrices = allPaidSetPrices.filter(
          p => p.price.kind === 'set' && setPays(p.price.when, { ...facts, isEcho: false })
        );
      }
    }
    const activeSetPrices = !isEcho
      ? setPrices
      : [
          ...setPrices.filter(p => p.price.kind === 'set' && p.price.when !== 'made' && p.price.when !== 'rainbow'),
          ...(isRainbow ? allPaidSetPrices.filter(p => p.price.kind === 'set' && p.price.when === 'rainbow') : []),
        ];
    const setPriceParts = activeSetPrices.map(p => ({ ref: p.ref, mult: priceMult(p) }));
    const setPriceMult = setPriceParts.reduce((m, p) => m * p.mult, 1);

    // Echo multiplier: Echo Stone's evolution (Lv 1..5), overcharged Echoes, and Echo cards' gifts/prices (`prices.ts`)
    const echoStoneB = hasLabWeapon(run, 'echo-stone') && getLabWeaponEvoBranch(run, 'echo-stone') === 'B';
    const echoStoneBMult = echoStoneB ? atLv(WEAPON_UPGRADES['echo-stone'].evoBEchoMult, getLabWeaponLevel(run, 'echo-stone')) : 1;
    const echoDmgMult = isEcho
      ? echoStoneBMult * echoOverchargeMult * echoPrice.mult
      : 1;

    // Weapon Evo B situational whole-chain multipliers (`Clone Mirror B`, `Paint Roller B`, `Wild Card B Joker's Deal`) — Lv 1..5!
    const cloneMirrorBMult =
      t.isAllSameEverything && hasLabWeapon(run, 'clone-mirror') && getLabWeaponEvoBranch(run, 'clone-mirror') === 'B'
        ? atLv(WEAPON_UPGRADES['clone-mirror'].evoBIdenticalMult, getLabWeaponLevel(run, 'clone-mirror'))
        : 1;
    const paintRollerBMult =
      colorActive && allSameColor && hasLabWeapon(run, 'paint-roller') && getLabWeaponEvoBranch(run, 'paint-roller') === 'B'
        ? atLv(WEAPON_UPGRADES['paint-roller'].evoBColorMult, getLabWeaponLevel(run, 'paint-roller'))
        : 1;
    const wildJokerDoubleActive = !isEcho && anyWildsInMatch === 0 && Boolean(fight.wildJokerNextDouble);
    if (wildJokerDoubleActive) {
      fight.wildJokerNextDouble = false;
    }
    const wildJokerBMult = wildJokerDoubleActive
      ? atLv(WEAPON_UPGRADES['wild-card'].evoBNextMult, getLabWeaponLevel(run, 'wild-card'))
      : 1;

    // New Blueprint Situational Multipliers (`mirror-echo` Double Take +75% on Identical, `web-conductor` Live Wire ×2 on Link Pop)
    const mirrorEchoCount = relicCount(run, 'mirror-echo');
    const mirrorEchoMult = t.isAllSameEverything && mirrorEchoCount > 0 ? 1 + 0.85 * mirrorEchoCount : 1;
    const willSnapLinksThisSet = fight.connections.some(
      e => matchedSlots.includes(e.positionA) || matchedSlots.includes(e.positionB)
    );
    const webConductorActive = willSnapLinksThisSet && relicCount(run, 'web-conductor') > 0;
    const webConductorMult = webConductorActive ? 1.75 : 1;

    // Unified Whole-Chain Damage Scaler (Bug B4 KILLED — EVERY damage channel passes through here!)
    const wholeChainBaseMult =
      traitMult *
      heroWorth.mult *
      laneMult *
      setPriceMult *
      statsBefore.baseDamageMult *
      glassManualMult *
      bossHunterMult *
      chrysalisHarvestMult *
      echoDmgMult *
      cloneMirrorBMult *
      paintRollerBMult *
      wildJokerBMult *
      mirrorEchoMult *
      webConductorMult;

    // The same multipliers, by who gives them, in the order they are told.
    // Cap stacked Rainbow Focus / Chroma Supernova non-Rainbow penalties at 0.25 so `storyOf` matches `nonRainbowDmgMult` 1:1.
    const rainbowFocusCnt = relicCount(run, 'rainbow-focus');
    const chromaSupernovaCnt = relicCount(run, 'chroma-supernova');
    const nonRainbowParts: StoryPart[] = [];
    if (rainbowPenaltyApplies) {
      const rfRaw = Math.pow(0.5, rainbowFocusCnt);
      const csRaw = Math.pow(0.8, chromaSupernovaCnt);
      const rfCapped = Math.max(0.25, rfRaw);
      if (rainbowFocusCnt > 0) nonRainbowParts.push({ ref: 'relic:rainbow-focus', mult: rfCapped });
      if (chromaSupernovaCnt > 0) {
        const csCapped = Math.max(0.25, rfCapped * csRaw) / rfCapped;
        if (csCapped < 0.999) nonRainbowParts.push({ ref: 'relic:chroma-supernova', mult: csCapped });
      }
    }
    const laneAndTraitParts: StoryPart[] = [
      ...(isRainbow ? [{ ref: 'relic:rainbow-focus', mult: statsBefore.rainbowDmgMult }] : nonRainbowParts),
      ...(allBolts
        ? [{ ref: 'relic:volt-purist', mult: statsBefore.boltDmgMult }]
        : boltPenaltyApplies
          ? [{ ref: 'relic:volt-purist', mult: statsBefore.nonBoltDmgMult }]
          : []),
      { ref: 'relic:unique-purist', mult: isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult },
      ...(chameleonPenaltyApplies ? [{ ref: 'relic:chameleon-crown', mult: Math.pow(0.9, chameleonCount) }] : []),
    ];

    const setParts: StoryPart[] = [];
    if (!isEcho) {
      const plainTraitMult = activeTraitMultiplier(baseTraitCount);
      setParts.push({ ref: 'card:count', mult: plainTraitMult, say: `${baseTraitCount} traits ×${plainTraitMult}` });
      if (openingHinted) setParts.push({ ref: 'card:hint', mult: activeTraitMultiplier(baseTraitCount, { hinted: true }) / plainTraitMult });
      if (usedFullWildThisSet) setParts.push({ ref: 'card:wild', mult: 0.5 });
      setParts.push(
        { ref: `fighter:${run.fighter}`, mult: heroWorth.mult },
        ...laneAndTraitParts,
        ...setPriceParts,
        ...statsBefore.damageParts,
        { ref: 'card:glass', mult: glassManualMult },
        { ref: 'relic:silver-bullet', mult: bossHunterMult },
        { ref: 'relic:prism-chrysalis', mult: chrysalisBaseMult },
        ...(chrysalisScytheMult > 1 ? [{ ref: 'relic:harvest-scythe', mult: chrysalisScytheMult }] : []),
        { ref: 'weapon:clone-mirror', mult: cloneMirrorBMult },
        { ref: 'weapon:paint-roller', mult: paintRollerBMult },
        { ref: 'weapon:wild-card', mult: wildJokerBMult },
        { ref: 'relic:mirror-echo', mult: mirrorEchoMult },
        { ref: 'relic:web-conductor', mult: webConductorMult },
      );
      if (run.fighter === 'Crafty Platypus') setParts.push({ ref: 'fighter:Crafty Platypus', mult: HERO.platypusGearMult });
    } else {
      setParts.push(
        { ref: 'weapon:echo-stone', mult: echoStoneBMult },
        ...(echoOverchargeMult > 1 ? [{ ref: 'card:bonus', mult: echoOverchargeMult, say: `Echo ×${Math.round(echoOverchargeMult * 100) / 100}` }] : []),
        ...echoPrice.parts,
        ...(heroWorth.mult !== 1 ? [{ ref: `fighter:${run.fighter}`, mult: heroWorth.mult }] : []),
        ...laneAndTraitParts,
        ...setPriceParts,
        ...statsBefore.damageParts,
        ...(bossHunterMult !== 1 ? [{ ref: 'relic:silver-bullet', mult: bossHunterMult }] : []),
        ...(glassManualMult !== 1 ? [{ ref: 'card:glass', mult: glassManualMult }] : []),
        ...(cloneMirrorBMult !== 1 ? [{ ref: 'weapon:clone-mirror', mult: cloneMirrorBMult }] : []),
        ...(paintRollerBMult !== 1 ? [{ ref: 'weapon:paint-roller', mult: paintRollerBMult }] : []),
        ...(mirrorEchoMult !== 1 ? [{ ref: 'relic:mirror-echo', mult: mirrorEchoMult }] : []),
        ...(webConductorActive ? [{ ref: 'relic:web-conductor', mult: webConductorMult }] : []),
        ...(run.fighter === 'Crafty Platypus' ? [{ ref: 'fighter:Crafty Platypus', mult: HERO.platypusGearMult }] : []),
      );
    }

    const scaleDmg = (raw: number, channel: 'base' | 'weapon' | 'proc' | 'relic' = 'proc'): number => {
      if (raw <= 0) return 0;
      if (run.fighter === 'Crafty Platypus') {
        if (channel === 'base') return 0; // Crafty Platypus: bare Set match deals 0!
        return Math.max(1, Math.round(raw * wholeChainBaseMult * HERO.platypusGearMult)); // ×3 ALL Weapons/Procs!
      }
      return Math.max(1, Math.round(raw * wholeChainBaseMult));
    };

    // ── Per-Set Queues & Termination Invariants ──────────────────────────────
    const waveQueue: QueuedAoEWave[] = [];
    const triggeredCardIdsThisSet = new Set<string>();
    const executedUnionsThisSet = new Set<string>();
    let microRefillsUsed = 0;
    // Pre-compute active Promoted Cross-Synergy Relic flags BEFORE `triggerOnCritPayoffs` & Phase A!
    const hasNovaCannonUnion = relicCount(run, 'union-nova-cannon') > 0;
    let novaCannonProcsThisSet = 0;
    const hasSolarRefineryUnion = relicCount(run, 'union-solar-refinery') > 0;
    const hasChainCraterUnion = relicCount(run, 'union-chain-crater') > 0;
    const hasDragonForgeUnion = relicCount(run, 'union-dragon-forge') > 0;
    const hasFrostbiteShivUnion = relicCount(run, 'union-frostbite-shiv') > 0;
    const hasConfettiKegUnion = relicCount(run, 'union-confetti-keg') > 0;
    const hasPaintedPinataUnion = relicCount(run, 'union-painted-pinata') > 0;
    let stormBatteryMult = 1;
    const crackedStickySlots = new Set<number>();
    let freeBlasts = 0;
    let freeLasers = 0;
    let freeRicochets = 0;
    let forcedLaserColSlot: number | null = null;
    let bonusFires = 0;
    let bonusBlastPctThisMatch = 0;
    let bonusLaserPctThisMatch = 0;
    let bonusFirePctThisMatch = 0;
    let bonusRicochetPctThisMatch = 0;
    let bonusCritPctThisMatch = 0;
    let boltRefillCount = 0;
    let extraEchoesThisSet = 0;
    let extraRetriggersThisSet = 0;
    let critPayoffsThisMatch = 0;
    let glassLanceUsedThisSet = false;
    let pendingCorgiBallBounce = false;

    interface FreeProcGrant {
      sourceRef: string;
      sourceName?: string;
      originSlot?: number;
      forcedCol?: boolean;
    }
    const freeLaserGrants: FreeProcGrant[] = [];
    const freeBlastGrants: FreeProcGrant[] = [];
    const freeRicochetGrants: FreeProcGrant[] = [];
    const freeFireGrants: FreeProcGrant[] = [];
    const extraEchoSources: string[] = [];
    const grantFreeLasers = (count: number, sourceRef: string, sourceName?: string, grantOpts?: { originSlot?: number; forcedCol?: boolean }) => {
      if (count <= 0) return;
      freeLasers += count;
      for (let i = 0; i < count; i++) freeLaserGrants.push({ sourceRef, sourceName, ...grantOpts });
    };
    const grantFreeBlasts = (count: number, sourceRef: string, sourceName?: string, originSlot?: number) => {
      if (count <= 0) return;
      freeBlasts += count;
      for (let i = 0; i < count; i++) freeBlastGrants.push({ sourceRef, sourceName, originSlot });
    };
    const grantFreeRicochets = (count: number, sourceRef: string, sourceName?: string) => {
      if (count <= 0) return;
      freeRicochets += count;
      for (let i = 0; i < count; i++) freeRicochetGrants.push({ sourceRef, sourceName });
    };
    const grantFreeFires = (count: number, sourceRef: string, sourceName?: string, originSlot?: number) => {
      if (count <= 0) return;
      bonusFires += count;
      for (let i = 0; i < count; i++) freeFireGrants.push({ sourceRef, sourceName, originSlot });
    };
    const grantExtraEchoes = (count: number, sourceRef: string) => {
      if (count <= 0) return;
      extraEchoesThisSet += count;
      for (let i = 0; i < count; i++) extraEchoSources.push(sourceRef);
    };
    const addBonusEchoPct = (pct: number, sourceRef: string) => {
      if (pct <= 0) return;
      bonusEchoPctThisMatch += pct;
      if (!bonusEchoSourceRef) bonusEchoSourceRef = sourceRef;
    };
    const proximityMineBlastMult = (): number => {
      const ownsMine = hasLabWeapon(run, 'proximity-mine');
      if (!ownsMine) return 0.85;
      const mineBranch = getLabWeaponEvoBranch(run, 'proximity-mine');
      const mineLv = getLabWeaponLevel(run, 'proximity-mine');
      const mineCopies = Math.max(1, effectiveWeaponTriggers(run, 'proximity-mine', weaponTrigOptsBase));
      const baseMult = mineBranch === 'B'
        ? 1 + atLv(WEAPON_UPGRADES['proximity-mine'].evoBMineBonusPct, mineLv) / 100
        : 1 + atLv(WEAPON_UPGRADES['proximity-mine'].mineBonusPct, mineLv) / 100;
      return baseMult * mineCopies;
    };
    const pureOpticsLocked = statsBefore.pureOpticsLocked;
    const glassVowNoShields = Boolean(fight.dareRuntime?.glassVowActiveThisFloor);
    const sapCountForRefills = relicCount(run, 'double-dip-sap');

    // ── Helper: Weave Links ──────────────────────────────────────────────────
    const weaveLabLinks = (count: number, allowBranch: boolean): number[] => {
      const res = addRandomLinks(fight.connections, fight.board, count, rng, allowBranch);
      fight.connections = res.connections;
      return res.addedSlots;
    };

    // ── Helper: Heal & Overheal (wires Overheal Cannon -> FIFO waveQueue!) ───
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
          causeText: `${sourceName}: healed +${gained} Heart${gained === 1 ? '' : 's'}!`,
          badge: `+${gained} heart${gained === 1 ? '' : 's'}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: slots,
          vfx: 'sparkle',
          highlightAttr: 'vitality',
          sound: 'heal',
        });
      } else {
        fight.overhealsThisFight += 1;
        onOverheal?.();
      }
      const oc = relicCount(run, 'overheal-cannon');
      if (isOverheal && oc > 0 && !pureOpticsLocked) {
        for (let i = 0; i < oc; i++) {
          waveQueue.push({
            kind: 'blast',
            originSlot: slots[0] ?? matchedSlots[0],
            overchargeMult: 1,
            hopDepth: 1,
            provenance: 'overheal-cannon',
            sourceRefOverride: 'relic:overheal-cannon',
            sourceNameOverride: 'Overheal Cannon',
          });
        }
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:overheal-cannon',
          sourceName: 'Overheal Cannon',
          icon: 'lorc/sunrise',
          accent: '#EA580C',
          causeText: `Healed at full hearts: ${oc === 1 ? 'free Blast' : `${oc} free Blasts`}!`,
          badge: oc === 1 ? 'Free Blast!' : `${oc} Blasts!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: slots,
          vfx: 'starburst',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'vitality',
          sound: 'free',
        });
      }
    };

    // Pre-declare weapon trigger context so Crit payoffs (`sniper-lens`) also honor Hare Salvo & Monkey Mirror!
    const hareSalvoEarly = run.fighter === 'March Hare' && !isEcho && onHareBeat(fight.matches);
    const isMonkeyFullMirrorEarly =
      run.fighter === 'Monkey' &&
      !isEcho &&
      !opts?.isMirrorWave &&
      matchedSlots.filter(s => getMirrorSlot(s, fight.board.length, LAB_GRID_COLS) !== null).length >= 2;
    const weaponTrigOptsBase = {
      isFoxFast,
      isFourthBeat,
      isHareSalvo: hareSalvoEarly,
      isMonkeyFullMirror: isMonkeyFullMirrorEarly,
    };

    // ── Helper: On-Crit Payoffs (Bug B3 FIXED: enqueues Lasers & Blasts directly into FIFO waveQueue!) ─
    const triggerOnCritPayoffs = (critSlots: number[], hopDepth = 0) => {
      if (hopDepth > LAB_MAX_WAVE_HOP_DEPTH || critPayoffsThisMatch >= 24) return;
      critPayoffsThisMatch += 1;
      fight.critTriggerCarry += 1;

      const lanceCount = ownedGearCount(run, 'glass-lance');
      if (lanceCount > 0 && !glassLanceUsedThisSet) {
        glassLanceUsedThisSet = true;
        for (let i = 0; i < lanceCount; i++) {
          waveQueue.push({
            kind: 'laser',
            originSlot: critSlots[i % Math.max(1, critSlots.length)] ?? matchedSlots[0],
            overchargeMult: 1,
            hopDepth: hopDepth + 1,
            provenance: 'glass-lance',
            sourceRefOverride: 'relic:glass-lance',
            sourceNameOverride: 'Glass Lance',
          });
        }
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:glass-lance',
          sourceName: 'Glass Lance',
          icon: 'lorc/shard-sword',
          accent: '#0284C7',
          causeText: `First Crit: ${lanceCount} free Laser${lanceCount === 1 ? '' : 's'}!`,
          badge: lanceCount === 1 ? 'Free Laser!' : `${lanceCount} Lasers!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'crit',
          sound: 'free',
        });
      }

      const lensCopies = effectiveWeaponTriggers(run, 'sniper-lens', weaponTrigOptsBase);
      if (lensCopies > 0) {
        const evoLens = getLabWeaponEvoBranch(run, 'sniper-lens');
        const lensLv = getLabWeaponLevel(run, 'sniper-lens');
        const targets = evoLens === 'A' ? matchedSlots : [matchedSlots[0]];
        const addP = atLv(WEAPON_UPGRADES['sniper-lens'].spotPower, lensLv) * lensCopies;
        for (const s of targets) addSlotPower(s, addP);
        addWeaponMastery('sniper-lens', 1);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:sniper-lens',
          sourceName: weaponStepName(run, 'sniper-lens'),
          icon: 'delapouite/eye-target',
          accent: '#B45309',
          causeText: targets.length > 1
            ? `Crit: +${addP} damage on all ${targets.length} spots all climb!`
            : `Crit: +${addP} damage on that spot all climb!`,
          badge: targets.length > 1 ? `${targets.length} Spots +${addP}` : `Spot +${addP}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'grow',
        });
      }

      const siphonCount = ownedGearCount(run, 'heart-siphon');
      if (siphonCount > 0 && fight.critTriggerCarry % 3 === 0) {
        applyLabHeal(siphonCount, 'relic:heart-siphon', 'Heart Siphon', 'lorc/bleeding-heart', '#DC2626', critSlots);
      }

      const cs = relicCount(run, 'crit-shrapnel');
      if (cs > 0 && fight.critTriggerCarry % 2 === 0 && !pureOpticsLocked) {
        for (let i = 0; i < cs; i++) {
          waveQueue.push({
            kind: 'blast',
            originSlot: critSlots[i % Math.max(1, critSlots.length)] ?? matchedSlots[0],
            overchargeMult: 1,
            hopDepth: hopDepth + 1,
            provenance: 'crit-shrapnel',
            sourceRefOverride: 'relic:crit-shrapnel',
            sourceNameOverride: 'Crit Shrapnel',
          });
        }
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:crit-shrapnel',
          sourceName: 'Crit Shrapnel',
          icon: 'lorc/sparky-bomb',
          accent: '#EA580C',
          causeText: `2nd Crit: ${cs} free Blast${cs === 1 ? '' : 's'}!`,
          badge: cs === 1 ? 'Free Blast!' : `${cs} Blasts!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'ring',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'free',
        });
      }

      const ce = relicCount(run, 'crit-echo');
      if (ce > 0) {
        fight.tempEchoBonusPct += 10 * ce;
        fight.critEchoBonusPct = (fight.critEchoBonusPct ?? 0) + 10 * ce;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:crit-echo',
          sourceName: 'Crit Echo',
          icon: 'lorc/burning-eye',
          accent: '#7C3AED',
          causeText: `Crit: +${10 * ce}% Echo chance this floor!`,
          badge: `+${10 * ce}% Echo`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'grow',
        });
      }

      if (hasFrostbiteShivUnion) {
        run.attrs.frostbiteShivDmg = (run.attrs.frostbiteShivDmg ?? 0) + 8;
        const shivDmg = scaleDmg(run.attrs.frostbiteShivDmg, 'relic');
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:union-frostbite-shiv',
          sourceName: 'Frostbite Shiv',
          icon: 'lorc/shard-sword',
          accent: '#0284C7',
          causeText: `Crit: +8 all climb & Frostbite strike for +${shivDmg} damage!`,
          badge: `SHIV +${shivDmg}`,
          damageDelta: shivDmg,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'starburst',
          highlightAttr: 'crit',
          sound: 'drum',
        });
      }
    };

    // ── Helper: Micro-Refill Cleared Slots via `deckEngine.ts` (`drawDeckCard` / `discardDeckCard`) ─
    // Reads `boltRefillCount` LIVE on each refill (fixes stale snapshot bug that broke ALL Bolt refills!)
    const sculptorCount = relicCount(run, 'trait-sculptor');
    const sculptorChance = sculptorCount > 0 ? 0.65 : 0;
    const twinRefillCopies = effectivePassiveWeaponCount(run, 'twin-seed');
    const twinLvRefill = getLabWeaponLevel(run, 'twin-seed');
    const twinBasePct = atLv(WEAPON_UPGRADES['twin-seed'].refillChancePct, twinLvRefill) / 100;
    const twinRefillChance = twinRefillCopies > 0
      ? Math.min(0.8, (getLabWeaponEvoBranch(run, 'twin-seed') === 'A' ? Math.max(0.42, twinBasePct * 1.4) : twinBasePct) * twinRefillCopies)
      : 0;
    const wildRefillCopies = effectivePassiveWeaponCount(run, 'wild-card');
    const wildRefillBranch = getLabWeaponEvoBranch(run, 'wild-card');
    const wildLvRefill = getLabWeaponLevel(run, 'wild-card');
    const hasTwinJokerRelic = relicCount(run, 'union-twin-joker') > 0;
    const wildRefillChance = wildRefillCopies > 0
      ? Math.min(
          0.65,
          ((wildRefillBranch === 'A'
            ? atLv(WEAPON_UPGRADES['wild-card'].evoASpawnPct, wildLvRefill)
            : atLv(WEAPON_UPGRADES['wild-card'].spawnPct, wildLvRefill)) / 100) * wildRefillCopies
        )
      : hasTwinJokerRelic
        ? 0.12
        : 0;

    const traitSculptorSlots: number[] = [];
    const makeRefilledCard = (optsRefill?: {
      allowBolt?: boolean;
      forceOrangeOil?: boolean;
      forceHolo?: boolean;
      excludeSlots?: ReadonlySet<number>;
      targetSlot?: number;
    }): LabBoardCard => {
      const statsNow = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });
      const holoSpawnOdds = Math.min(75, statsNow.holoPct);
      const goldSpawnOdds = statsNow.goldSpawnPct;
      const liveUseShading = fight.activeAttributes.includes('shading');

      const forceBolt = Boolean(optsRefill?.allowBolt) && boltRefillCount > 0;
      if (forceBolt) boltRefillCount -= 1;

      // Trait Sculptor (Taste Wiki): pull cards from drawPile that share the previous Match's shared active traits (reshuffling discard if empty!)
      const anchorCard = liveCards.find(c => !c.isWild) ?? liveCards[0];
      if (!optsRefill?.forceOrangeOil && !forceBolt && sculptorChance > 0 && anchorCard) {
        if (deckState.drawPile.length === 0 && deckState.discardPile.length > 0) {
          deckState = { ...deckState, drawPile: shuffle(deckState.discardPile, rng), discardPile: [] };
        }
        if (deckState.drawPile.length > 0) {
          const anchorFor = (trait: 'color' | 'shape' | 'number' | 'shading') =>
            liveCards.find(c => !c.isWild && !c.wildMask?.[trait]) ?? anchorCard;
          const wantColor = t.allSameColor && colorActive ? anchorFor('color').color : undefined;
          const wantShape = t.allSameShape && t.shapeActive ? anchorFor('shape').shape : undefined;
          const wantNumber = t.allSameNumber && fight.activeAttributes.includes('number') && fight.simplifiedTrait !== 'number' ? anchorFor('number').number : undefined;
          const wantShading = t.allSameShading && liveUseShading && fight.simplifiedTrait !== 'shading' ? anchorFor('shading').shading : undefined;
          if ((wantColor || wantShape || wantNumber || wantShading) && rng() < sculptorChance) {
            let matchIdx = deckState.drawPile.findIndex(
              cand =>
                (!wantColor || cand.color === wantColor) &&
                (!wantShape || cand.shape === wantShape) &&
                (!wantNumber || cand.number === wantNumber) &&
                (!wantShading || cand.shading === wantShading)
            );
            if (matchIdx < 0) {
              matchIdx = deckState.drawPile.findIndex(
                cand =>
                  (wantColor !== undefined && cand.color === wantColor) ||
                  (wantShape !== undefined && cand.shape === wantShape) ||
                  (wantNumber !== undefined && cand.number === wantNumber) ||
                  (wantShading !== undefined && cand.shading === wantShading)
              );
            }
            if (matchIdx >= 0) {
              if (matchIdx > 0) {
                const nextPile = [...deckState.drawPile];
                const [pulled] = nextPile.splice(matchIdx, 1);
                nextPile.unshift(pulled);
                deckState = { ...deckState, drawPile: nextPile };
              }
              if (optsRefill?.targetSlot !== undefined) traitSculptorSlots.push(optsRefill.targetSlot);
            }
          }
        }
      }

      const drawn = drawDeckCard(deckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      deckState = drawn.deckState;
      const dc = drawn.deckCard ?? undefined;

      const biasColor: Color | undefined = optsRefill?.forceOrangeOil ? 'red' : undefined;
      const biasShape: Shape | undefined = forceBolt ? 'squiggle' : undefined;
      const biasNumber: 1 | 2 | 3 | undefined = undefined;
      const biasShading: Shading | undefined = undefined;


      const luckyGold = goldSpawnOdds > 0 && rng() * 100 < goldSpawnOdds ? 4 : undefined;
      let card: LabBoardCard = {
        ...makeRandomCard(++seqRef.cardSeq, rng, {
          activeAttributes: fight.activeAttributes,
          color: biasColor,
          shape: biasShape,
          number: biasNumber,
          shading: biasShading,
          useShading: liveUseShading,
          holo: Boolean(optsRefill?.forceHolo) || rng() * 100 < holoSpawnOdds,
          bonusMoney: luckyGold,
          simplifiedTrait: fight.simplifiedTrait,
          deckCard: dc,
        }),
        ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
        ...(drawn.usedEphemeralProxy ? { ephemeral: true } : {}),
      };

      // Double-Dip Sap boosts mid-fight Sticky card draws (+1 charge per stack)!
      if (sapCountForRefills > 0 && ((card.stickyCharges ?? 0) > 0 || (card.health ?? 1) > 1)) {
        const cur = card.stickyCharges ?? card.health ?? 2;
        card = { ...card, stickyCharges: cur + sapCountForRefills, health: cur + sapCountForRefills };
      }

      // Twin Seed: chance refilled card copies a surviving (non-doomed) card's active traits!
      // Skip Wild/unmatchable/Orchard cards and guaranteed Bolt / Orange Oil refills so Twin never clobbers them.
      // The pair is marked BOTH ways so both cards show the Twin badge.
      let twinSrcIdx = -1;
      if (
        twinRefillChance > 0 &&
        !card.isWild &&
        !hasLabWildMask(card) &&
        !isCardUnmatchable(card) &&
        !isSlotOrchard(card) &&
        !isTwinHazard(card) &&
        !forceBolt &&
        !optsRefill?.forceOrangeOil &&
        rng() < twinRefillChance
      ) {
        const survivorSlots = fight.board
          .map((_, idx) => idx)
          .filter(idx => {
            const c = fight.board[idx];
            return (
              !optsRefill?.excludeSlots?.has(idx) &&
              !c.isWild &&
              !hasLabWildMask(c) &&
              !isCardUnmatchable(c) &&
              !isSlotAoEImmune(c, false) &&
              !isTwinHazard(c)
            );
          });
        if (survivorSlots.length > 0) {
          twinSrcIdx = pickOne(survivorSlots, rng);
          const twinSrc = fight.board[twinSrcIdx];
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

      // Wild Card (Branch A / standalone Twin Joker = Single-Trait Wild; Base/:B Wild Card stays Full Wild!)
      // Never stamp onto existing Wilds/wildMask, hazards, Bolt/Orange Oil refills, Steel, locked or Orchard cards.
      if (
        wildRefillChance > 0 &&
        !card.isWild &&
        !hasLabWildMask(card) &&
        !card.isTrapSpike &&
        !card.isCursedChest &&
        !card.isBombedChest &&
        !card.isTrapBomb &&
        !forceBolt &&
        !optsRefill?.forceOrangeOil &&
        !isCardUnmatchable(card) &&
        !isSlotOrchard(card) &&
        rng() < wildRefillChance
      ) {
        if (wildRefillBranch === 'A' || (wildRefillCopies === 0 && hasTwinJokerRelic)) {
          const pickAttr = pickOne(fight.activeAttributes, rng);
          if (pickAttr === 'color' || pickAttr === 'shape' || pickAttr === 'number' || pickAttr === 'shading') {
            card = { ...card, wildMask: { [pickAttr]: true }, twinOf: undefined };
          }
        } else {
          const liveWilds = fight.board.filter(
            (c, idx) => !optsRefill?.excludeSlots?.has(idx) && Boolean(c.isWild) && !isCardUnmatchable(c)
          ).length;
          if (liveWilds < 1) {
            card = { ...card, isWild: true, twinOf: undefined }; // NO free Holo!
          }
        }
      }

      // Bidirectional Twin badge: mark the source card back once the newcomer is still a real Twin.
      if (twinSrcIdx >= 0 && card.twinOf) {
        const src = fight.board[twinSrcIdx];
        if (src && !src.twinOf) fight.board[twinSrcIdx] = { ...src, twinOf: card.id };
      }

      return projectCardTraits(card, fight.activeAttributes, fight.simplifiedTrait);
    };

    /** Refill cleared non-Orchard slots (discarding cleared cards cleanly into `deckState`!). */
    const refillClearedSlots = (
      slotsToClear: ReadonlySet<number>,
      refillOpts?: {
        isWave0?: boolean;
        forceOrangeOil?: boolean;
        allowGravityStep?: boolean;
        holoCount?: number;
      }
    ) => {
      if (slotsToClear.size === 0) return;
      // Discard non-shattered cleared cards into `deckState.discardPile`!
      for (const s of slotsToClear) {
        const oldCard = fight.board[s];
        if (oldCard && !shatteredCardIds.has(oldCard.id)) {
          deckState = discardDeckCard(deckState, oldCard as LabBoardCard);
        }
      }
      // Preserve Corgi Golden Ball on ANY clear unless already queued for manual bounce (`#18 B7`/`D3`!)
      let needBounceBall = false;
      if (
        !pendingCorgiBallBounce &&
        run.fighter === 'Corgi' &&
        fight.goldenBallSlot !== null &&
        fight.goldenBallSlot !== undefined &&
        slotsToClear.has(fight.goldenBallSlot)
      ) {
        needBounceBall = true;
      }

      let holosLeft = refillOpts?.holoCount ?? 0;

      if (hasLabWeapon(run, 'falling-tiles')) {
        const fallBranch = getLabWeaponEvoBranch(run, 'falling-tiles');
        const fallLv = getLabWeaponLevel(run, 'falling-tiles');
        const fallTriggers = Math.max(1, effectiveWeaponTriggers(run, 'falling-tiles', weaponTrigOpts));
        const perRow = (fallBranch === 'B'
          ? atLv(WEAPON_UPGRADES['falling-tiles'].evoBDmgPerRow, fallLv)
          : fallBranch === 'A'
            ? atLv(WEAPON_UPGRADES['falling-tiles'].evoADmgPerRow, fallLv)
            : atLv(WEAPON_UPGRADES['falling-tiles'].dmgPerRow, fallLv)) * fallTriggers;
        const fallCoins = fallBranch === 'A' ? atLv(WEAPON_UPGRADES['falling-tiles'].evoACoins, fallLv) * fallTriggers : 0;
        const rows = Math.ceil(fight.board.length / LAB_GRID_COLS);
        const droppedSlots: number[] = [];
        const movedSlot = new Map<number, number>();
        const topSlotsToRefill: number[] = [];

        for (let col = 0; col < LAB_GRID_COLS; col++) {
          const colIndices: number[] = [];
          for (let r = rows - 1; r >= 0; r--) {
            const idx = r * LAB_GRID_COLS + col;
            if (idx < fight.board.length) colIndices.push(idx);
          }
          const survivors: { card: LabCard; fromRow: number; fromIdx: number }[] = [];
          for (const idx of colIndices) {
            if (!slotsToClear.has(idx) && fight.board[idx]) {
              survivors.push({ card: fight.board[idx], fromRow: Math.floor(idx / LAB_GRID_COLS), fromIdx: idx });
            }
          }
          let pos = 0;
          for (const s of survivors) {
            const destIdx = colIndices[pos++];
            movedSlot.set(s.fromIdx, destIdx);
            const destRow = Math.floor(destIdx / LAB_GRID_COLS);
            const fell = destRow - s.fromRow;
            let updated = s.card;
            // Sticky cards stay glued against Falling Tiles when possible, otherwise fall with power (skip unmatchable Steel)!
            if (fell > 0 && updated.material !== 'steel') {
              updated = {
                ...updated,
                bonusPoints: (updated.bonusPoints ?? 0) + fell * perRow,
                ...(fallCoins > 0 ? { bonusMoney: (updated.bonusMoney ?? 0) + fallCoins } : null),
              };
              droppedSlots.push(destIdx);
            }
            fight.board[destIdx] = updated;
          }
          while (pos < colIndices.length) {
            topSlotsToRefill.push(colIndices[pos++]);
          }
        }

        // Fill top slots after compaction, excluding still-unfilled top slots so Twins never copy stale doomed cards!
        const pendingTopSlots = new Set(topSlotsToRefill);
        for (const destIdx of topSlotsToRefill) {
          const makeH = holosLeft > 0;
          if (makeH) holosLeft -= 1;
          fight.board[destIdx] = makeRefilledCard({
            allowBolt: true,
            forceOrangeOil: refillOpts?.forceOrangeOil,
            forceHolo: makeH,
            excludeSlots: pendingTopSlots,
            targetSlot: destIdx,
          });
          pendingTopSlots.delete(destIdx);
        }

        // Remap slot-indexed Links (`fight.connections`) so surviving linked cards keep their Links as they fall!
        if (fight.connections.length > 0) {
          const remapped: BoardConnection[] = [];
          const seenPairs = new Set<string>();
          for (const edge of fight.connections) {
            const nextA = movedSlot.get(edge.positionA);
            const nextB = movedSlot.get(edge.positionB);
            if (nextA === undefined || nextB === undefined || nextA === nextB) continue;
            const lo = Math.min(nextA, nextB);
            const hi = Math.max(nextA, nextB);
            const key = `${lo}-${hi}`;
            if (seenPairs.has(key)) continue;
            seenPairs.add(key);
            remapped.push({ ...edge, positionA: lo, positionB: hi });
          }
          fight.connections = remapped;
        }

        // Remap `hiddenChestSlot` so a Hidden Chest moves with its falling card instead of getting buried behind Steel/Crystal!
        if (fight.hiddenChestSlot !== null && fight.hiddenChestSlot !== undefined) {
          fight.hiddenChestSlot = movedSlot.get(fight.hiddenChestSlot) ?? fight.hiddenChestSlot;
        }

        // Bug B7 FIXED: re-sync goldenEggSlot, goldenBallSlot, cryoSlot, twinOf & all trap/oil pointers after Falling Tiles gravity!
        resyncBoardMetadataSlots(fight);

        if (
          droppedSlots.length > 0 &&
          refillOpts?.allowGravityStep &&
          !isEcho &&
          squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0
        ) {
          addWeaponMastery('falling-tiles', droppedSlots.length);
          const fellNoun = droppedSlots.length === 1 ? '1 card' : `${droppedSlots.length} cards`;
          const dropCoinsTxt = fallCoins > 0 ? ` and +${fallCoins} coins` : '';
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:falling-tiles',
            sourceName: weaponStepName(run, 'falling-tiles'),
            icon: 'delapouite/falling-blocks',
            accent: '#4F46E5',
            causeText: `${fellNoun} fell and got +${perRow} damage for each row${dropCoinsTxt}!`,
            badge: `${fellNoun} grew`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: droppedSlots,
            vfx: 'ring',
            weaponVoiceId: 'falling-tiles',
            highlightAttr: 'board',
            sound: 'grow',
          });
        }
      } else {
        const pendingClearSlots = new Set(slotsToClear);
        for (const s of slotsToClear) {
          if (s >= 0 && s < fight.board.length) {
            const makeH = holosLeft > 0;
            if (makeH) holosLeft -= 1;
            fight.board[s] = makeRefilledCard({
              allowBolt: matchedSlots.includes(s),
              forceOrangeOil: refillOpts?.forceOrangeOil,
              forceHolo: makeH,
              excludeSlots: pendingClearSlots,
              targetSlot: s,
            });
            pendingClearSlots.delete(s);
          }
        }
        // Prune Links touching cleared slots (mirrors the Falling Tiles gravity branch so stale edges never glue to replacement cards!).
        if (fight.connections.length > 0) {
          fight.connections = fight.connections.filter(
            e => !slotsToClear.has(e.positionA) && !slotsToClear.has(e.positionB)
          );
        }
        // Keep oiledSlots synced when cleared oiled cards are replaced with clean cards (resyncBoardMetadataSlots prunes twinOf & pointers in finalizeLabBoardState!)
        if (fight.oiledSlots && fight.oiledSlots.length > 0) {
          fight.oiledSlots = fight.oiledSlots.filter(idx => Boolean(fight.board[idx]?.stamps?.includes('oil')));
        }
      }

      if (needBounceBall) {
        const open = pickGoldenBallSlot(
          fight.board,
          fight.activeAttributes,
          Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i])
          ),
          rng
        );
        if (open !== undefined) {
          fight.board[open] = { ...fight.board[open], isGoldenBall: true };
          fight.goldenBallSlot = open;
          fight.goldenBallCardId = fight.board[open].id;
        }
      }
    };

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE A: OPENING MATCH, RETRIGGERS, HERO RULES, DIRECT WEAPONS & MIRROR
    // ══════════════════════════════════════════════════════════════════════════

    const wave0ClearedSlots = new Set<number>();

    // Determine total Retrigger replays (Wave 0 + up to 4 replays = 5 passes max!)
    const cardRetriggers = liveCards.reduce((sum, c) => sum + Math.min(2, c.retriggerCount ?? 0), 0);
    const echoWellRetriggers = matchedSlots.filter(s => fight.boardSlotStamps?.[s] === 'echo_well').length;
    const hareSalvo = run.fighter === 'March Hare' && !isEcho && onHareBeat(fight.matches);
    const isMonkeyFullMirror =
      run.fighter === 'Monkey' &&
      !isEcho &&
      !opts?.isMirrorWave &&
      matchedSlots.filter(s => getMirrorSlot(s, fight.board.length, LAB_GRID_COLS) !== null).length >= 2;
    const weaponTrigOpts = {
      isFoxFast,
      isFourthBeat,
      isHareSalvo: hareSalvo,
      isMonkeyFullMirror,
    };
    const hareExtra = HERO.hareSalvoReplays - 1;
    const hareReplays = hareSalvo ? hareExtra : 0; // fires HERO.hareSalvoReplays times in all
    // Fourth Beat (×3) & Sly Fox fast Match (×HERO.foxWeaponRepeats) also multiply the core passive-chance weapons!
    const bpPer = atLv(WEAPON_UPGRADES['blast-powder'].blastPct, getLabWeaponLevel(run, 'blast-powder'));
    const tcPer = atLv(WEAPON_UPGRADES['trash-compactor'].blastPct, getLabWeaponLevel(run, 'trash-compactor'));
    const fsPer = atLv(
      getLabWeaponEvoBranch(run, 'flint-spark') === 'A'
        ? WEAPON_UPGRADES['flint-spark'].evoAFirePct
        : WEAPON_UPGRADES['flint-spark'].firePct,
      getLabWeaponLevel(run, 'flint-spark')
    );
    const prPer = atLv(WEAPON_UPGRADES['prismatic-ray'].laserPct, getLabWeaponLevel(run, 'prismatic-ray'));
    const csPer = atLv(
      getLabWeaponEvoBranch(run, 'chaos-shard') === 'B'
        ? WEAPON_UPGRADES['chaos-shard'].evoBBouncePct
        : WEAPON_UPGRADES['chaos-shard'].bouncePct,
      getLabWeaponLevel(run, 'chaos-shard')
    );
    const esPer = atLv(
      getLabWeaponEvoBranch(run, 'echo-stone') === 'A'
        ? WEAPON_UPGRADES['echo-stone'].evoAEchoPct
        : WEAPON_UPGRADES['echo-stone'].echoPct,
      getLabWeaponLevel(run, 'echo-stone')
    );
    const passiveChanceRepeatMult = (isFoxFast ? HERO.foxWeaponRepeats : 1) * (isFourthBeat ? 3 : 1);
    if (passiveChanceRepeatMult > 1) {
      const extraMult = passiveChanceRepeatMult - 1;
      const bpCount = effectivePassiveWeaponCount(run, 'blast-powder');
      const tcCount = effectivePassiveWeaponCount(run, 'trash-compactor');
      const fsCount = effectivePassiveWeaponCount(run, 'flint-spark');
      const prCount = effectivePassiveWeaponCount(run, 'prismatic-ray');
      const csCount = effectivePassiveWeaponCount(run, 'chaos-shard');
      const esCount = effectivePassiveWeaponCount(run, 'echo-stone');
      if (!pureOpticsLocked && (bpCount > 0 || tcCount > 0)) {
        bonusBlastPctThisMatch += (bpCount * bpPer + tcCount * tcPer) * extraMult;
      }
      if (!pureOpticsLocked && fsCount > 0) {
        bonusFirePctThisMatch += fsCount * fsPer * extraMult;
      }
      if (prCount > 0) bonusLaserPctThisMatch += prCount * prPer * extraMult;
      if (csCount > 0) bonusRicochetPctThisMatch += csCount * csPer * extraMult;
      if (esCount > 0) addBonusEchoPct(esCount * esPer * extraMult, 'weapon:echo-stone');
    }
    if (hareSalvo) {
      const hareTitle = getLabFighterPassive('March Hare').title;
      const esCountHare = effectivePassiveWeaponCount(run, 'echo-stone');
      if (esCountHare > 0) addBonusEchoPct(esCountHare * esPer * hareExtra, 'weapon:echo-stone');
      if (statsBefore.laserPct > 0) grantFreeLasers(hareExtra, 'fighter:March Hare', hareTitle);
      if (statsBefore.ricochetPct > 0) grantFreeRicochets(hareExtra, 'fighter:March Hare', hareTitle);
      if (!pureOpticsLocked && statsBefore.blastPct > 0) grantFreeBlasts(hareExtra, 'fighter:March Hare', hareTitle);
      if (!pureOpticsLocked && statsBefore.firePct > 0) grantFreeFires(hareExtra, 'fighter:March Hare', hareTitle);
    }
    if (isMonkeyFullMirror) {
      const monkeyTitle = getLabFighterPassive('Monkey').title;
      const esCountMonkey = effectivePassiveWeaponCount(run, 'echo-stone');
      if (esCountMonkey > 0) addBonusEchoPct(esCountMonkey * esPer, 'weapon:echo-stone');
      if (statsBefore.laserPct > 0) {
        bonusLaserPctThisMatch += 50;
        grantFreeLasers(1, 'fighter:Monkey', monkeyTitle);
      }
      if (statsBefore.ricochetPct > 0) {
        bonusRicochetPctThisMatch += 50;
        grantFreeRicochets(1, 'fighter:Monkey', monkeyTitle);
      }
      if (!pureOpticsLocked && statsBefore.blastPct > 0) {
        bonusBlastPctThisMatch += 50;
        grantFreeBlasts(1, 'fighter:Monkey', monkeyTitle);
      }
      if (!pureOpticsLocked && statsBefore.firePct > 0) {
        grantFreeFires(1, 'fighter:Monkey', monkeyTitle);
      }
    }

    /**
     * Unified Sticky & Piñata Break Settlement Helper (`#18 B1/B2/B3/B4/B5/C1` + Blueprint §B):
     * Fires full Piñata bounty + coins + Evo A 3×3 Holo crater + Fiesta Mural + all Sticky-clear relics
     * (`field-stone` B, `amber-hammer`, `sticky-shrapnel`, `candy-cannon`, `tar-detonator`, `confetti-nova`)
     * regardless of whether cleared by Manual Match, Powder Keg, Wave-0 Clearers, AoE, or Wipe!
     */
    const resolveStickyAndPinataBreak = (
      s: number,
      card: LabCard,
      breakOpts?: { deferEvoAHolo?: boolean; inPhaseB?: boolean; hopDepth?: number; forceCleared?: boolean }
    ) => {
      const brokeSticky = Boolean(
        card.bounty ||
          card.stickyCharges === 1 ||
          (card.health === 1 && card.stickyCharges !== undefined) ||
          (breakOpts?.forceCleared && ((card.stickyCharges ?? 0) > 0 || (card.health ?? 1) > 1))
      );
      if (!brokeSticky) return;

      if (getLabWeaponEvoBranch(run, 'field-stone') === 'B') {
        const nextHorizonSticky = (run.horizonStickyCleared ?? fight.horizonStickyCleared ?? 0) + 1;
        run.horizonStickyCleared = nextHorizonSticky;
        fight.horizonStickyCleared = nextHorizonSticky;
        if (nextHorizonSticky % 3 === 0) {
          const fsAdd = atLv(WEAPON_UPGRADES['field-stone'].evoBPctPer3, getLabWeaponLevel(run, 'field-stone')) * Math.max(1, effectivePassiveWeaponCount(run, 'field-stone'));
          run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + fsAdd;
          const nextHorizonPct = (run.horizonStickyDmgPct ?? fight.horizonStickyDmgPct ?? 0) + fsAdd;
          run.horizonStickyDmgPct = nextHorizonPct;
          fight.horizonStickyDmgPct = nextHorizonPct;
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:field-stone',
            sourceName: weaponStepName(run, 'field-stone'),
            icon: 'lorc/stone-block',
            accent: '#15803D',
            causeText: `3 Sticky cards cleared: +${fsAdd}% damage all climb!`,
            badge: `+${fsAdd}% damage`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'starburst',
            weaponVoiceId: 'field-stone',
            highlightAttr: 'board',
            sound: 'grow',
          });
        }
      }

      // Fiesta Mural (`union-painted-pinata`): Clear a Sticky card -> paints board 1 color & turns 3 board cards Holo (deferred & emitted in Phase E!)
      if (hasPaintedPinataUnion) {
        pendingPaintedPinataColor = pickVisibleCardColor(liveCards);
        pendingPaintedPinataColorActive = colorActive;
        pendingPaintedPinataHolos += 3;
      }

      const amberCnt = relicCount(run, 'amber-hammer');
      if (amberCnt > 0) {
        const ahDmg = scaleDmg(70 * amberCnt, 'relic');
        pushStep({
          kind: 'damage',
          sourceRef: 'relic:amber-hammer',
          sourceName: 'Amber Hammer',
          icon: 'lorc/gear-hammer',
          accent: '#D97706',
          causeText: `Cleared a Sticky card: +${ahDmg} damage!`,
          badge: `+${ahDmg} damage`,
          damageDelta: ahDmg,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'starburst',
          highlightAttr: 'board',
          sound: 'anvil',
        });
      }

      const ssCnt = relicCount(run, 'sticky-shrapnel');
      if (ssCnt > 0 && !pureOpticsLocked) {
        let emittedShrapnel = false;
        if (breakOpts?.inPhaseB) {
          const nextHop = (breakOpts.hopDepth ?? 0) + 1;
          if (nextHop <= LAB_MAX_WAVE_HOP_DEPTH) {
            emittedShrapnel = true;
            for (let k = 0; k < ssCnt; k++) {
              waveQueue.push({
                kind: 'blast',
                originSlot: s,
                overchargeMult: 1,
                hopDepth: nextHop,
                provenance: 'sticky-shrapnel',
                sourceRefOverride: 'relic:sticky-shrapnel',
                sourceNameOverride: 'Sticky Shrapnel',
              });
            }
          }
        } else {
          emittedShrapnel = true;
          grantFreeBlasts(ssCnt, 'relic:sticky-shrapnel', 'Sticky Shrapnel', s);
        }
        if (emittedShrapnel) {
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:sticky-shrapnel',
            sourceName: 'Sticky Shrapnel',
            icon: 'trioevo/honey-drop',
            accent: '#DB2777',
            causeText: `Cleared a Sticky card: ${ssCnt} free Blast${ssCnt === 1 ? '' : 's'}!`,
            badge: ssCnt === 1 ? 'Free Blast!' : `${ssCnt} Blasts!`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'ring',
            weaponVoiceId: 'pinata',
            highlightAttr: 'blast',
            sound: 'free',
          });
        }
      }

      // Sugar Rush (`candy-cannon`): Clear a Sticky card -> +2% damage all climb!
      const candyCnt = relicCount(run, 'candy-cannon');
      if (candyCnt > 0) {
        const pct = 2 * candyCnt;
        run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + pct;
        pushStep({
          kind: 'board',
          sourceRef: 'relic:candy-cannon',
          sourceName: 'Sugar Rush',
          icon: 'delapouite/party-popper',
          accent: '#DB2777',
          causeText: `Cleared a Sticky card: +${pct}% damage all climb!`,
          badge: `+${pct}% damage`,
          say: `+${pct}% damage`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'starburst',
          highlightAttr: 'board',
          sound: 'grow',
        });
      }

      // Amber Detonator (`tar-detonator`): Clearing Sticky fires 1 free Blast per stack!
      const tarCnt = relicCount(run, 'tar-detonator');
      if (tarCnt > 0 && !pureOpticsLocked) {
        let emittedTar = false;
        if (breakOpts?.inPhaseB) {
          const nextHop = (breakOpts.hopDepth ?? 0) + 1;
          if (nextHop <= LAB_MAX_WAVE_HOP_DEPTH) {
            emittedTar = true;
            for (let k = 0; k < tarCnt; k++) {
              waveQueue.push({
                kind: 'blast',
                originSlot: s,
                overchargeMult: 1,
                hopDepth: nextHop,
                provenance: 'tar-detonator',
                sourceRefOverride: 'relic:tar-detonator',
                sourceNameOverride: 'Amber Detonator',
              });
            }
          }
        } else {
          emittedTar = true;
          grantFreeBlasts(tarCnt, 'relic:tar-detonator', 'Amber Detonator', s);
        }
        if (emittedTar) {
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:tar-detonator',
            sourceName: 'Amber Detonator',
            icon: 'delapouite/sticky-boot',
            accent: '#B45309',
            causeText: `Cleared a Sticky card: ${tarCnt} free Blast${tarCnt === 1 ? '' : 's'}!`,
            badge: tarCnt === 1 ? 'Free Blast!' : `${tarCnt} Blasts!`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'explosion',
            highlightAttr: 'blast',
            sound: 'free',
          });
        }
      }

      // Confetti Nova (`confetti-nova`): Clear a Sticky card -> turns 2 board cards Holo (post-refill!), in the deck too!
      const cnCnt = relicCount(run, 'confetti-nova');
      if (cnCnt > 0) {
        // Told once the Holos really land (end of the Match), on the cards that actually turned Holo.
        pendingConfettiNovaHolos += 2 * cnCnt;
      }

      if (card.bounty) {
        const pinBranch = getLabWeaponEvoBranch(run, 'pinata');
        const pinLv = getLabWeaponLevel(run, 'pinata');
        const pinCopies = Math.max(1, effectiveWeaponTriggers(run, 'pinata', weaponTrigOpts));
        const evoAMult = pinBranch === 'A' ? atLv(WEAPON_UPGRADES.pinata.evoAMult, pinLv) : 1;
        const rawBounty = Math.round((atLv(WEAPON_UPGRADES.pinata.bountyDmg, pinLv) * pinCopies + (fight.pinataBonusDmg ?? 0)) * evoAMult);
        const pDmg = scaleDmg(rawBounty, 'weapon');
        const pCoins = awardCoins(Math.round(atLv(WEAPON_UPGRADES.pinata.bountyCoins, pinLv) * pinCopies * evoAMult));
        addWeaponMastery('pinata', 1);
        if (pinBranch === 'A') {
          deferredPinataACraters.push(s);
        }
        pushStep({
          kind: 'pinata',
          sourceRef: 'weapon:pinata',
          sourceName: weaponStepName(run, 'pinata'),
          icon: 'delapouite/pinata',
          accent: '#DB2777',
          causeText: pinBranch === 'A'
            ? `Piñata burst: +${pDmg} damage & +${pCoins} coins!`
            : 'Piñata popped!',
          badge: `+${pDmg} · +${pCoins}¢`,
          damageDelta: pDmg,
          coinsDelta: pCoins,
          affectedSlots: [s],
          vfx: 'explosion',
          weaponVoiceId: 'pinata',
          highlightAttr: 'coins',
          sound: 'pinataBreak',
        });
      }
    };

    /**
     * Unified Wave-0 secondary clearer helper (`#18 B3/B4`):
     * Preserves freshly cracked `2→1` Sticky/Piñatas (`crackedStickySlots`), decrements multi-HP Sticky cleanly,
     * pays full Piñata/Sticky break rewards when broken, pops Oil/Powder/Prism stamps, and returns Glass/Gold info!
     */
    const clearSlotByWave0Secondary = (s: number): { cleared: boolean; glassX: number; gold: number } => {
      const c = fight.board[s];
      if (!c || isSlotAoEImmune(c, false)) return { cleared: false, glassX: 1, gold: 0 };
      if (crackedStickySlots.has(s)) return { cleared: false, glassX: 1, gold: 0 };
      const glassX = c.material === 'glass' ? 2 : 1;
      const gold = c.material === 'gold' ? 4 : 0;

      // Pop Oil / Powder / Prism stamps cleanly on secondary-cleared cards
      if (c.stamps?.includes('oil') && !triggeredCardIdsThisSet.has(c.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(c.id);
        const ownsOil = hasLabWeapon(run, 'oil-canister');
        waveQueue.push({
          kind: 'fire',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'secondary-oil',
          hitOil: true,
          sourceRefOverride: ownsOil ? 'weapon:oil-canister' : 'card:oil',
          sourceNameOverride: ownsOil ? weaponStepName(run, 'oil-canister') : 'Oil Slick',
        });
      }
      if (c.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(c.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(c.id);
        const ownsMine = hasLabWeapon(run, 'proximity-mine');
        waveQueue.push({
          kind: 'blast',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'secondary-mine',
          crater8: true,
          bonusDmgMult: proximityMineBlastMult(),
          sourceRefOverride: ownsMine ? 'weapon:proximity-mine' : 'card:mine',
          sourceNameOverride: ownsMine ? weaponStepName(run, 'proximity-mine') : 'Powder Seal',
        });
      }
      if (c.stamps?.includes('prism') && !triggeredCardIdsThisSet.has(c.id)) {
        triggeredCardIdsThisSet.add(c.id);
        waveQueue.push({
          kind: 'laser',
          originSlot: s,
          forcedCol: false,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'secondary-prism',
          sourceRefOverride: 'card:prism',
          sourceNameOverride: 'Prism Stamp',
        });
      }

      if ((c.stickyCharges ?? c.health ?? 1) > 1) {
        const left = (c.stickyCharges ?? c.health ?? 2) - 1;
        fight.board[s] = { ...c, stickyCharges: left, health: left };
        return { cleared: false, glassX, gold };
      }
      if (!wave0ClearedSlots.has(s)) {
        wave0ClearedSlots.add(s);
        resolveStickyAndPinataBreak(s, c, { deferEvoAHolo: true });
      }
      return { cleared: true, glassX, gold };
    };

    // ── Big-Brain Mini-Challenges (All 8 Relics routed cleanly via `bigBrainEngine.ts`!) ─
    let countCadenceTriggered = false;
    if (!isEcho) {
      const diffCount =
        (t.isRainbow ? 1 : 0) +
        (t.isAllDiffShapes ? 1 : 0) +
        (t.isAllDiffNumbers ? 1 : 0) +
        (t.isAllDiffShading ? 1 : 0);
      const minDiffCount =
        (t.isRainbow && !t.allSameColor ? 1 : 0) +
        (t.isAllDiffShapes && !t.allSameShape ? 1 : 0) +
        (t.isAllDiffNumbers && !t.allSameNumber ? 1 : 0) +
        (t.isAllDiffShading && !t.allSameShading ? 1 : 0);
      const bbRes = advanceBigBrainChallenges(run, fight, {
        matchedCards: liveCards,
        activeAttributes: t.effectiveAttrs,
        differingTraitCount: diffCount,
        differingTraitRange: [minDiffCount, diffCount],
        isRainbow,
        isAllUnique,
        isAllDiffShapes: t.isAllDiffShapes,
        isAllDiffNumbers: t.isAllDiffNumbers,
        allOrange,
        allBlue: t.allBlue,
        allPurple: t.allPurple,
        allCircles,
        allTriangles: t.allTriangles,
        allBolts,
        all1s: t.all1s,
        all2s: t.all2s,
        all3s: t.all3s,
        isEcho: false,
        hinted: openingHinted,
        usedFullWild: usedFullWildThisSet,
        usedSingleTraitWild: liveCards.some(c => Boolean(c.wildMask) && !c.isWild),
        foeDefeated: false, // `clean_floor` completes reliably in `advanceAfterLabFloorWin` (zero double-grant!)
        lastChameleonPattern: run.lastChameleonPattern ?? null,
      });
      run.hints = bbRes.run.hints;
      run.coins = bbRes.run.coins;
      run.attrs = { ...bbRes.run.attrs };
      run.challengeProgress = { ...(bbRes.run.challengeProgress ?? {}) };
      fight.challengeProgress = { ...(bbRes.fight.challengeProgress ?? {}) };
      run.lastChameleonPattern = bbRes.lastChameleonPattern;

      if (bbRes.replaysGranted > 0) {
        countCadenceTriggered = true;
        extraRetriggersThisSet += bbRes.replaysGranted;
      }

      for (const comp of bbRes.completions) {
        if (comp.overflowCoins > 0) {
          fight.coinsEarnedThisFight += comp.overflowCoins;
        }
        const meta = BIG_BRAIN_RELIC_STEP_META[comp.relicId] ?? {
          kind: 'prism' as const,
          icon: 'lorc/flat-star' as IconName,
          accent: '#7C3AED',
          attr: 'prism' as LabAttrId,
        };
        const rewardBits: string[] = [];
        if (comp.hintsGranted > 0) rewardBits.push(comp.hintsGranted === 1 ? '+1 Hint' : `+${comp.hintsGranted} Hints`);
        if (comp.overflowCoins > 0) rewardBits.push(`+${comp.overflowCoins}¢`);
        if (comp.bonusDmgPct + comp.overflowDmgPct > 0) {
          rewardBits.push(`+${comp.bonusDmgPct + comp.overflowDmgPct}% damage all climb`);
        }
        if (comp.bonusCritPct > 0) rewardBits.push(`+${comp.bonusCritPct}% Crit`);
        if (comp.replayTriggered) rewardBits.push('Replay ×3');

        pushStep({
          kind: meta.kind,
          sourceRef: `relic:${comp.relicId}`,
          sourceName: comp.name,
          icon: meta.icon,
          accent: meta.accent,
          causeText: `Sequence complete: ${rewardBits.join(', ')}!`,
          badge: rewardBits.join(' · ') || 'Done!',
          ...(comp.replayTriggered ? { say: 'Replay ×3!' } : {}),
          damageDelta: 0,
          coinsDelta: comp.overflowCoins,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: meta.attr,
          sound: comp.replayTriggered ? 'echo' : 'grow',
        });
      }
    }

    const totalReplays =
      Math.min(
        LAB_MAX_RETRIGGER_REPLAYS,
        cardRetriggers + echoWellRetriggers + extraRetriggersThisSet
      ) + hareReplays;
    const totalPasses = 1 + totalReplays;

    // ── Living Mountain (Bug B5 FIXED!): Strongest Spot (including ties!) counts 2× ─
    let livingMountainBonusRaw = 0;
    let strongestPower = 0;
    for (let i = 0; i < fight.board.length; i++) {
      const p = fight.slotPower[i] ?? 0;
      if (p > strongestPower) {
        strongestPower = p;
      }
    }
    const strongestSlotSet = new Set<number>();
    if (strongestPower > 0) {
      for (let i = 0; i < fight.board.length; i++) {
        if ((fight.slotPower[i] ?? 0) >= strongestPower) {
          strongestSlotSet.add(i);
        }
      }
    }
    const hasLivingMountain = relicCount(run, 'living-mountain') > 0;
    const matchedStrongestSlots = hasLivingMountain && strongestPower > 0
      ? matchedSlots.filter(s => strongestSlotSet.has(s))
      : [];
    const hitStrongestSpot = matchedStrongestSlots.length > 0;
    const hasOmegaAnvil = relicCount(run, 'omega-anvil') > 0;
    const omegaAnvilMult = hasOmegaAnvil ? 3.1 : 1;
    if (hitStrongestSpot) {
      // Base pass counts 1× (or omegaAnvilMult); Living Mountain adds +1× more so each tied strongest spot totals 2×!
      livingMountainBonusRaw = Math.round(matchedStrongestSlots.length * strongestPower * omegaAnvilMult);
    }

    // ── Core Match Passes (Pass 0 + Retrigger Replays 1..totalReplays) ────────
    let cardPowerSum = 0;
    let slotPowerSum = 0;
    let goldFromCards = 0;
    for (let k = 0; k < 3; k++) {
      const s = matchedSlots[k];
      cardPowerSum += liveCards[k].bonusPoints ?? 0;
      slotPowerSum += fight.slotPower[s] ?? 0;
      // Greedy Chest stores its hoard on `chestCoins` (never `bonusMoney`), so Golden Ticket `+20¢` on the same card still pays!
      // Guard legacy fixtures that only wrote hoard coins into `bonusMoney` without `chestCoins`.
      const isLegacyChestMoney =
        liveCards[k].orchardKind === 'greedy_chest' &&
        (liveCards[k] as LabBoardCard).chestCoins === undefined &&
        (liveCards[k].bonusMoney ?? 0) === chestCoinsOf(liveCards[k]);
      if (!isLegacyChestMoney) {
        goldFromCards += liveCards[k].bonusMoney ?? 0;
      }
    }
    const effSlotPower = Math.round(slotPowerSum * omegaAnvilMult);
    const compactorCopies = effectiveWeaponTriggers(run, 'trash-compactor', weaponTrigOpts);
    const compactorLv = getLabWeaponLevel(run, 'trash-compactor');
    const compactorFlat = compactorCopies > 0
      ? compactorCopies * atLv(getLabWeaponEvoBranch(run, 'trash-compactor') === 'A' ? WEAPON_UPGRADES['trash-compactor'].evoAFlatDmg : WEAPON_UPGRADES['trash-compactor'].flatDmg, compactorLv)
      : 0;
    const fieldStoneCopies = effectiveWeaponTriggers(run, 'field-stone', weaponTrigOpts);
    const fieldStoneBranch = getLabWeaponEvoBranch(run, 'field-stone');
    const fieldStoneFlat = fieldStoneCopies > 0 && !fieldStoneBranch
      ? fieldStoneCopies * atLv(WEAPON_UPGRADES['field-stone'].setDmg, getLabWeaponLevel(run, 'field-stone'))
      : 0;
    const understudyCopies = effectiveWeaponTriggers(run, 'understudy', weaponTrigOpts);
    const understudyBranch = getLabWeaponEvoBranch(run, 'understudy');
    const understudyLv = getLabWeaponLevel(run, 'understudy');
    const understudyFlat = understudyCopies > 0 && understudyBranch !== 'B' && (!understudyBranch ? getUnderstudyTargets(run).length > 0 : true)
      ? understudyCopies * atLv(understudyBranch === 'A' ? WEAPON_UPGRADES.understudy.evoAStageDmg : WEAPON_UPGRADES.understudy.stageDmg, understudyLv)
      : 0;
    const echoStoneFlat = isEcho && hasLabWeapon(run, 'echo-stone')
      ? effectivePassiveWeaponCount(run, 'echo-stone') * atLv(WEAPON_UPGRADES['echo-stone'].echoFlatDmg, getLabWeaponLevel(run, 'echo-stone'))
      : 0;
    const xbowLv = getLabWeaponLevel(run, 'crossbow-sight');
    const xbowBranch = getLabWeaponEvoBranch(run, 'crossbow-sight');
    const forceMarkedCrit = hasLabWeapon(run, 'crossbow-sight') && matchedMarkedSlots.length > 0;
    const rainbowBonus = isRainbow ? 6 : 0;
    const uniqueBonus = isAllUnique ? 10 : 0;
    const cloneBonus = t.isAllSameEverything ? 14 : 0;
    const holoMult = holoCount === 0 ? 1 : holoCount === 1 ? 1.15 : holoCount === 2 ? 1.3 : 1.45;

    const bareSetCore = (LAB_BASE_MATCH_DAMAGE + rainbowBonus + uniqueBonus + cloneBonus) * holoMult;
    const gearFlatCore =
      (cardPowerSum + effSlotPower + statsBefore.vitalityBonusDmg + statsBefore.bonusBaseDmg + compactorFlat + fieldStoneFlat + understudyFlat + echoStoneFlat) *
      holoMult;
    const rawBaseCore = bareSetCore + gearFlatCore;

    // On Crafty Platypus, Retrigger / Echo Well / Count Cadence replays also replay procs when bare Match has no flat gear!
    const nonHareReplays = cardRetriggers + echoWellRetriggers + extraRetriggersThisSet;
    if (run.fighter === 'Crafty Platypus' && nonHareReplays > 0 && gearFlatCore <= 0) {
      const platTitle = getLabFighterPassive('Crafty Platypus').title;
      if (statsBefore.laserPct > 0) grantFreeLasers(nonHareReplays, 'fighter:Crafty Platypus', platTitle);
      if (statsBefore.ricochetPct > 0) grantFreeRicochets(nonHareReplays, 'fighter:Crafty Platypus', platTitle);
      if (!pureOpticsLocked && statsBefore.blastPct > 0) grantFreeBlasts(nonHareReplays, 'fighter:Crafty Platypus', platTitle);
      if (!pureOpticsLocked && statsBefore.firePct > 0) grantFreeFires(nonHareReplays, 'fighter:Crafty Platypus', platTitle);
    }

    const keenCopies = effectiveWeaponTriggers(run, 'keen-dagger', weaponTrigOpts);
    const xbowMarkedCritMultBonus = forceMarkedCrit && xbowBranch === 'A'
      ? (atLv(WEAPON_UPGRADES['crossbow-sight'].evoACritMult, xbowLv) - 2.0) *
        Math.max(1, effectivePassiveWeaponCount(run, 'crossbow-sight')) *
        (relicCount(run, 'executioners-crown') > 0 ? 2 : 1)
      : 0;
    const powerNapActive = !isEcho && relicCount(run, 'power-nap') > 0 && sinceLastMs >= HERO.slothWaitMs;

    const echoSourceRef = echoSourceOverride ?? giverOf('echo', fight.echoesThisFight, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: statsBefore.luck });
    const cardAndWellReplays = cardRetriggers + echoWellRetriggers;

    const holoSetMult = holoCount > 0 ? [{ ref: 'card:holo', mult: holoMult }] : [];
    const coreParts: StoryPart[] = [
      ...(run.fighter === 'Crafty Platypus' ? [] : [{ ref: isAllUnique ? 'card:different' : isRainbow ? 'card:rainbow' : 'card:same', add: rainbowBonus + uniqueBonus + cloneBonus }]),
      { ref: 'card:power', add: cardPowerSum },
      { ref: 'card:spots', add: slotPowerSum },
      { ref: 'relic:omega-anvil', add: effSlotPower - slotPowerSum },
      { ref: 'relic:devils-bargain', add: statsBefore.vitalityBonusDmg },
      // `bonusBaseDmg` is grown only by Avalanche Peak: credit the relic (credit.ts skips anonymous `card:*`).
      { ref: relicCount(run, 'union-avalanche-peak') > 0 ? 'relic:union-avalanche-peak' : 'card:grown', add: statsBefore.bonusBaseDmg },
      { ref: 'weapon:trash-compactor', add: compactorFlat },
      { ref: 'weapon:field-stone', add: fieldStoneFlat },
      { ref: 'weapon:understudy', add: understudyFlat },
      { ref: 'weapon:echo-stone', add: echoStoneFlat },
      ...holoSetMult,
      ...setParts,
    ];

    for (let pass = 0; pass < totalPasses; pass++) {
      const isReplay = pass > 0;
      const preCrit =
        run.fighter === 'Crafty Platypus'
          ? gearFlatCore > 0
            ? scaleDmg(gearFlatCore, 'weapon')
            : 0
          : scaleDmg(rawBaseCore, 'base');
      const matchCrit = rollCritHit(
        preCrit,
        statsBefore.critPct + (hareSalvo ? 100 : 0),
        statsBefore.critMult + xbowMarkedCritMultBonus,
        {
          forceCrit: forceMarkedCrit || isFourthBeat || hareSalvo || powerNapActive,
          allowZeroCrit: run.fighter === 'Crafty Platypus',
        }
      );
      const coreDmg = matchCrit.dmg;

      // Wave-0-Only coin drop (Gold Foil 2^g on Pass 0 only!)
      const prismVeilCoins = ownedGearCount(run, 'prism-veil') * 4;
      const permMatchCoins = run.attrs.bonusCoinPerMatch ?? 0;
      const baseCoinDrop = pass === 0 ? awardCoins(2 + permMatchCoins + goldFromCards + prismVeilCoins, goldFoilCoinMult) : 0;

      // Told once, on the first pass. A replay only says it is one, and whether it was a Crit.
      const critBy = forceMarkedCrit ? 'weapon:crossbow-sight'
        : powerNapActive ? 'relic:power-nap'
          : isFourthBeat ? 'relic:fourth-beat'
            : hareSalvo ? 'fighter:March Hare'
              : giverOf('crit', fight.critsThisFight, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: statsBefore.luck });
      // Coins that come from the cards themselves: no damage, but the player should see which card paid.
      const paidParts: StoryPart[] = pass > 0 || isEcho ? [] : [
        ...(goldFromCards > 0 ? [{ ref: 'card:pays', say: `+${goldFromCards} coins` }] : []),
        ...(prismVeilCoins > 0 ? [{ ref: 'relic:prism-veil', say: `+${prismVeilCoins} coins` }] : []),
        ...(liveCards.some(c => (c.stickyCharges ?? 0) > 1 && !c.bounty) ? [{ ref: 'card:sticky', say: 'It stays!' }] : []),
        ...(relicCount(run, 'iron-bamboo') > 0 && run.weapons.length > 0 ? [{ ref: 'relic:iron-bamboo', say: `Weapons ×${1 + relicCount(run, 'iron-bamboo')}` }] : []),
        ...(goldFoilCoinMult > 1 ? [{ ref: 'card:gold', say: `Coins ×${goldFoilCoinMult}` }] : []),
      ];
      const fmtCritMult = Math.round(matchCrit.mult * 100) / 100;
      const critPart: StoryPart[] = matchCrit.isCrit ? [{ ref: critBy, mult: matchCrit.mult, say: `${matchCrit.isSuperCrit ? 'SUPER ' : ''}CRIT ×${fmtCritMult}` }] : [];
      const coreBase = run.fighter === 'Crafty Platypus' ? 0 : LAB_BASE_MATCH_DAMAGE;
      if (pass === 0 && coreDmg <= 0) untold = setParts;

      const notes: string[] = [];
      if (isReplay) notes.push(`Replay ${pass + 1}/${totalPasses}`);
      if (matchCrit.isSuperCrit) notes.push(`SUPER CRIT ×${fmtCritMult}!`);
      else if (matchCrit.isCrit) notes.push(`CRIT ×${fmtCritMult}!`);
      if (traitMult !== 1) notes.push(`×${traitMult} ${openingHinted ? 'Hinted' : usedFullWildThisSet ? 'Wild' : `${baseTraitCount}T`}`);
      if (allBolts) notes.push('All-Bolt');
      if (isAllUnique) notes.push('All-Different');
      else if (isRainbow) notes.push('Rainbow');
      if (effSlotPower > 0) notes.push(`+${effSlotPower} Spot`);
      if (heroWorth.word) notes.push(heroWorth.word);

      const isHarePass = hareSalvo && pass <= hareReplays;
      const stepReplayRef = isHarePass
        ? 'fighter:March Hare'
        : pass <= hareReplays + cardAndWellReplays
          ? 'card:replay'
          : countCadenceTriggered
            ? 'relic:count-cadence'
            : 'card:replay';
      pushStep({
        kind: isEcho ? 'echo' : matchCrit.isCrit ? 'crit' : 'match',
        sourceRef: isEcho ? echoSourceRef : isReplay ? stepReplayRef : 'board',
        sourceName: isReplay
          ? (isHarePass ? `Hare Salvo ${pass + 1}/${HERO.hareSalvoReplays}!` : `Replay ×${pass + 1}!`)
          : isEcho
            ? 'Echo Match'
            : matchCrit.isSuperCrit
              ? 'Super Crit Match!'
              : matchCrit.isCrit
                ? 'Critical Match!'
                : 'Card Match',
        icon: isEcho ? 'lorc/echo-ripples' : matchCrit.isCrit ? 'lorc/bowie-knife' : allBolts ? 'lorc/power-lightning' : 'lorc/crossed-swords',
        accent: isEcho ? '#7C3AED' : matchCrit.isSuperCrit ? '#9333EA' : matchCrit.isCrit ? '#D97706' : '#B45309',
        causeText: notes.length > 0 ? notes.join(' · ') : '3-Card Match',
        badge: `${matchCrit.isSuperCrit ? `×${fmtCritMult} ` : matchCrit.isCrit ? 'CRIT ' : ''}${coreDmg} damage${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
        damageDelta: coreDmg,
        coinsDelta: baseCoinDrop,
        isCrit: matchCrit.isCrit,
        isSuperCrit: matchCrit.isSuperCrit,
        waveIndex: pass,
        affectedSlots: matchedSlots,
        vfx: matchCrit.isCrit || isEcho || isReplay ? 'starburst' : holoCount > 0 ? 'sparkle' : 'ring',
        weaponVoiceId: isEcho ? 'echo-stone' : matchCrit.isCrit ? 'glass-sword' : undefined,
        highlightAttr: matchCrit.isCrit ? 'crit' : allBolts ? 'bolts' : effSlotPower > 0 ? 'slot_power' : undefined,
        sound: isEcho ? 'echo' : isRainbow || isAllUnique ? 'rainbow' : 'match',
      }, { tell: { base: isReplay ? preCrit : coreBase, parts: isReplay ? critPart : [...coreParts, ...paidParts, ...critPart] } });

      // Credit Prism Veil's +4¢/Match directly in sourceCoins & sourceTriggers (re-allocating from `board` so totals conserve!).
      if (pass === 0 && prismVeilCoins > 0 && baseCoinDrop > 0) {
        const rawPool = 2 + permMatchCoins + goldFromCards + prismVeilCoins;
        const pvShare = Math.min(baseCoinDrop, Math.max(1, Math.round((baseCoinDrop * prismVeilCoins) / rawPool)));
        const boardKey = isEcho ? echoSourceRef : 'board';
        fight.sourceCoins[boardKey] = Math.max(0, (fight.sourceCoins[boardKey] ?? 0) - pvShare);
        if (fight.sourceCoins[boardKey] === 0) delete fight.sourceCoins[boardKey];
        fight.sourceCoins['relic:prism-veil'] = (fight.sourceCoins['relic:prism-veil'] ?? 0) + pvShare;
        fight.sourceTriggers['relic:prism-veil'] = (fight.sourceTriggers['relic:prism-veil'] ?? 0) + 1;
      }

      // Living Mountain mirrors Holo, Crit, Replay & Echo cleanly so strongest spot truly counts 2× in every pass!
      if (hitStrongestSpot && livingMountainBonusRaw > 0) {
        const lmPreCrit = scaleDmg(livingMountainBonusRaw * holoMult, 'relic');
        const lmDmg = matchCrit.isCrit ? Math.max(1, Math.round(lmPreCrit * matchCrit.mult)) : lmPreCrit;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:living-mountain',
          sourceName: 'Living Mountain',
          icon: 'lorc/turtle',
          accent: '#4D7C0F',
          causeText: `Strongest spot counted 2×: +${lmDmg} damage!`,
          badge: `${matchCrit.isSuperCrit ? `×${fmtCritMult} ` : matchCrit.isCrit ? 'CRIT ' : ''}2× SPOT +${lmDmg}`,
          damageDelta: lmDmg,
          coinsDelta: 0,
          isCrit: matchCrit.isCrit,
          isSuperCrit: matchCrit.isSuperCrit,
          waveIndex: pass,
          affectedSlots: matchedStrongestSlots,
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      if (matchCrit.isCrit) {
        if (keenCopies > 0) addWeaponMastery('keen-dagger', 1);
        if (forceMarkedCrit) {
          addWeaponMastery('crossbow-sight', 1);
          if (pass === 0) {
            const xbowTrigs = Math.max(1, effectiveWeaponTriggers(run, 'crossbow-sight', weaponTrigOpts));
            if (xbowBranch === 'A') {
              pendingCrossbowAMarks += 2 * xbowTrigs;
            } else {
              pendingCrossbowAMarks += 1 * xbowTrigs;
              const xbowBonusRaw = atLv(WEAPON_UPGRADES['crossbow-sight'].critBonusDmg, xbowLv) * matchedMarkedSlots.length * xbowTrigs;
              const xbowBonusDmg = scaleDmg(xbowBonusRaw, 'weapon');
              if (xbowBonusDmg > 0) {
                pushStep({
                  kind: 'crit',
                  sourceRef: 'weapon:crossbow-sight',
                  sourceName: weaponStepName(run, 'crossbow-sight'),
                  icon: 'skoll/bullseye',
                  accent: '#D97706',
                  causeText: `Marked Crit bonus: +${xbowBonusDmg} damage!`,
                  badge: `+${xbowBonusDmg}`,
                  damageDelta: xbowBonusDmg,
                  coinsDelta: 0,
                  isCrit: true,
                  affectedSlots: matchedMarkedSlots,
                  vfx: 'starburst',
                  weaponVoiceId: 'bounty-poster',
                  highlightAttr: 'marks',
                  sound: 'crit',
                }, { tell: { base: xbowBonusDmg, parts: [] } });
              }
              if (xbowBranch === 'B') {
                grantFreeLasers(
                  matchedMarkedSlots.length * atLv(WEAPON_UPGRADES['crossbow-sight'].evoBLasers, xbowLv) * xbowTrigs,
                  'weapon:crossbow-sight',
                  weaponStepName(run, 'crossbow-sight')
                );
              }
            }
          }
        }
        triggerOnCritPayoffs(matchedSlots, 0);
      }
    }

    // Echo Stone Evo A (Harmonic Echo: Lv 1..5 Holo cards — deferred to Phase E past Wave-0/Phase-B AoE so they survive!) & Evo B (Resonance Surge: Lv 1..5 Echo growth!)
    const echoStoneBranch = getLabWeaponEvoBranch(run, 'echo-stone');
    const echoLvMatch = getLabWeaponLevel(run, 'echo-stone');
    if (hasLabWeapon(run, 'echo-stone') && echoStoneBranch === 'A' && isEcho) {
      pendingEchoStoneAHolos += atLv(WEAPON_UPGRADES['echo-stone'].evoAHoloCount, echoLvMatch) * Math.max(1, effectivePassiveWeaponCount(run, 'echo-stone'));
    } else if (hasLabWeapon(run, 'echo-stone') && echoStoneBranch === 'B' && !isEcho) {
      const echoStepAdd = atLv(WEAPON_UPGRADES['echo-stone'].evoBGrowPct, echoLvMatch) * Math.max(1, effectiveWeaponTriggers(run, 'echo-stone', weaponTrigOpts));
      fight.tempEchoBonusPct += echoStepAdd;
      pushStep({
        kind: 'echo', sourceRef: 'weapon:echo-stone', sourceName: weaponStepName(run, 'echo-stone'), icon: 'lorc/echo-ripples', accent: '#7C3AED',
        causeText: `+${echoStepAdd}% Echo chance on this floor!`, badge: `+${echoStepAdd}% Echo`, damageDelta: 0, coinsDelta: 0,
        affectedSlots: matchedSlots, vfx: 'sparkle', weaponVoiceId: 'echo-stone', highlightAttr: 'echo', sound: 'grow',
      });
    }

    // Mirror Splitter (Lv 1..5 scaled Lasers, mult & Holo count; handles ALL matched Mirror cards!)
    const matchedMirrorIndices = liveCards
      .map((c, idx) => (isMirrorSplitterCard(c) ? idx : -1))
      .filter(idx => idx >= 0);
    if (hasLabWeapon(run, 'mirror-splitter') && matchedMirrorIndices.length > 0) {
      const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
      const msLv = getLabWeaponLevel(run, 'mirror-splitter');
      const msCopies = Math.max(1, effectiveWeaponTriggers(run, 'mirror-splitter', weaponTrigOpts));
      const msName = weaponStepName(run, 'mirror-splitter');
      const baseMirrorMult = 1 + atLv(WEAPON_UPGRADES['mirror-splitter'].laserBonusPct, msLv) / 100;
      for (const mIdx of matchedMirrorIndices) {
        const mOrigin = matchedSlots[mIdx] ?? matchedSlots[0];
        if (msBranch === 'A') {
          const lasersA = atLv(WEAPON_UPGRADES['mirror-splitter'].evoALasers, msLv) * msCopies;
          for (let mc = 0; mc < lasersA; mc++) {
            waveQueue.push({
              kind: 'laser',
              originSlot: mOrigin,
              forcedCol: mc % 2 === 1,
              overchargeMult: 1,
              bonusDmgMult: baseMirrorMult,
              hopDepth: 0,
              provenance: 'mirror-splitter-a',
              fromMirrorSplitter: true,
              sourceRefOverride: 'weapon:mirror-splitter',
              sourceNameOverride: msName,
            });
          }
        } else if (msBranch === 'B') {
          // Sunbeam Lens: Holo conversion runs in Phase B AFTER the Laser step, strictly excluding `candidateSlots` so the Laser NEVER destroys its own new Holo!
          const evoBMult = atLv(WEAPON_UPGRADES['mirror-splitter'].evoBLaserMult, msLv);
          for (let mc = 0; mc < msCopies; mc++) {
            waveQueue.push({
              kind: 'laser',
              originSlot: mOrigin,
              forcedCol: false,
              overchargeMult: 1,
              hopDepth: 0,
              provenance: 'mirror-splitter-b',
              bonusDmgMult: evoBMult,
              fromMirrorSplitter: true,
              sourceRefOverride: 'weapon:mirror-splitter',
              sourceNameOverride: msName,
            });
          }
        } else {
          for (let mc = 0; mc < msCopies; mc++) {
            waveQueue.push({
              kind: 'laser',
              originSlot: mOrigin,
              forcedCol: false,
              overchargeMult: 1,
              bonusDmgMult: baseMirrorMult,
              hopDepth: 0,
              provenance: 'mirror-splitter-base',
              fromMirrorSplitter: true,
              sourceRefOverride: 'weapon:mirror-splitter',
              sourceNameOverride: msName,
            });
          }
        }
      }
      addWeaponMastery('mirror-splitter', matchedMirrorIndices.length);
    }

    // Field Stone Evo A (Row by Row): +6 cards on board & Lv 1..5 Spot Power on your 3 matched spots every Match!
    if (!isEcho && hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'A') {
      const fieldCopiesA = Math.max(1, effectiveWeaponTriggers(run, 'field-stone', weaponTrigOpts));
      const addSpotPow = atLv(WEAPON_UPGRADES['field-stone'].evoASpotPower, getLabWeaponLevel(run, 'field-stone')) * fieldCopiesA;
      for (const ms of matchedSlots) addSlotPower(ms, addSpotPow);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'weapon:field-stone',
        sourceName: weaponStepName(run, 'field-stone'),
        icon: 'lorc/stone-block',
        accent: '#15803D',
        causeText: `+${addSpotPow} damage on your 3 spots all climb!`,
        badge: `Spots +${addSpotPow}`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'anvil',
        weaponVoiceId: 'field-stone',
        highlightAttr: 'slot_power',
        sound: 'grow',
      });
    }

    // Check Hidden Treasure on opening matched slots right away!
    tryCollectHiddenChest(matchedSlots);

    // ── Hero Innate Mechanics (ALL 15 Rule-Breakers!) ────────────────────────
    // Storm Battery (`storm-capacitor`): on All-Bolt Matches, double Bolt damage & fires a free Laser!
    if (allBolts && relicCount(run, 'storm-capacitor') > 0) {
      stormBatteryMult = 2;
      grantFreeLasers(1, 'relic:storm-capacitor', 'Storm Battery');
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:storm-capacitor',
        sourceName: 'Storm Battery',
        icon: 'lorc/thunder-struck',
        accent: '#0284C7',
        causeText: '3 bolts: double Bolt damage & a free Laser!',
        badge: 'BOLTS ×2 · LASER!',
        say: 'Free Laser!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'free',
      });
    }
    const rallyHornBMult =
      allBolts && hasLabWeapon(run, 'rally-horn') && getLabWeaponEvoBranch(run, 'rally-horn') === 'B'
        ? atLv(WEAPON_UPGRADES['rally-horn'].evoBBoltMult, getLabWeaponLevel(run, 'rally-horn'))
        : 1;
    const allBoltDamageMult = stormBatteryMult * rallyHornBMult;
    const boltEffectParts: StoryPart[] = [
      ...(rallyHornBMult > 1 ? [{ ref: 'weapon:rally-horn', mult: rallyHornBMult }] : []),
      ...(stormBatteryMult > 1 ? [{ ref: 'relic:storm-capacitor', mult: stormBatteryMult }] : []),
    ];
    const tellBolt = (dmg: number) =>
      boltEffectParts.length > 0 && dmg > 0
        ? { tell: { base: Math.round(dmg / allBoltDamageMult), parts: boltEffectParts } }
        : undefined;

    const fighterDef = getLabFighterPassive(run.fighter);
    const fighterSourceRef = `fighter:${run.fighter}`;

    if (run.fighter === 'Cairn Turtle' && !isEcho && matchedSlots.includes(cairnSlot)) {
      addSlotPower(cairnSlot, HERO.turtleGrow);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Middle Spot grew +${HERO.turtleGrow} (now +${fight.slotPower[cairnSlot]})!`,
        badge: `Spot +${HERO.turtleGrow}`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [cairnSlot],
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Emperor Penguin' && isRainbow) {
      if (!isEcho) {
        run.penguinRainbows = (run.penguinRainbows ?? 0) + 1;
        if (run.penguinRainbows % HERO.penguinRainbowsPerLaser === 0) {
          run.penguinLaserBonus = (run.penguinLaserBonus ?? 0) + 1;
        }
      }
      const totalPenguinLasers = 1 + (run.penguinLaserBonus ?? 0);
      grantFreeLasers(totalPenguinLasers, fighterSourceRef, fighterDef.title);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Rainbow: ${totalPenguinLasers} free Laser${totalPenguinLasers === 1 ? '' : 's'}!`,
        badge: totalPenguinLasers === 1 ? 'Free Laser!' : `${totalPenguinLasers} Lasers!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'beam',
        highlightAttr: 'laser',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Axolotl' && isEcho) {
      applyLabHeal(HERO.axolotlHeal, fighterSourceRef, fighterDef.title, fighterDef.icon, fighterDef.accent, matchedSlots);
    } else if (run.fighter === 'Sly Fox' && isFoxFast) {
      const addedMs = addFightClockMs(fight, HERO.foxSeconds * 1000);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Fast Match! All Weapons fire ${HERO.foxWeaponRepeats}×${addedMs > 0 ? ` and +${Math.round(addedMs / 1000)}s` : ''}!`,
        badge: addedMs > 0 ? `${HERO.foxWeaponRepeats}× WEAPONS · +${Math.round(addedMs / 1000)}s` : `${HERO.foxWeaponRepeats}× WEAPONS!`,
        say: `Weapons ×${HERO.foxWeaponRepeats}!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'streak',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Corgi' && !isEcho && matchedGoldenBall) {
      const ballSlot = matchedSlots[liveCards.findIndex(c => Boolean(c.isGoldenBall))];
      const upgradeSlots = [ballSlot];
      let powerUpgrades = 0;
      let glassKept = 0;
      for (const us of upgradeSlots) {
        const c = fight.board[us];
        // Always clear `isGoldenBall` on matched slot (prevents cloning on Sticky cards!)
        if (c) {
          fight.board[us] = { ...c, isGoldenBall: false };
        }
        const canonical = c?.deckCardId ? deckState.deck.find(d => d.id === c.deckCardId) : undefined;
        if (canonical) {
          const isGlassCard = canonical.material === 'glass';
          const alreadyUpgraded = Boolean(canonical.holo && (canonical.material === 'gold' || isGlassCard));
          if (alreadyUpgraded) powerUpgrades += 1;
          else if (isGlassCard) glassKept += 1;
          mutatePermanentDeckCard(canonical.id, deckTarget => {
            if (alreadyUpgraded) {
              deckTarget.bonusPoints = (deckTarget.bonusPoints ?? 0) + HERO.corgiAlreadyUpgradedPower;
            } else if (isGlassCard) {
              // Never overwrite crafted Glass into Gold: keep Glass intact and add Holo + bonus power!
              deckTarget.holo = true;
              deckTarget.bonusPoints = (deckTarget.bonusPoints ?? 0) + HERO.corgiAlreadyUpgradedPower;
            } else {
              deckTarget.holo = true;
              deckTarget.material = 'gold';
            }
          });
          // Mirror the upgrade onto the live card too: a surviving Sticky / Piñata card keeps its new shine for Hit 2.
          const live = fight.board[us];
          if (live) {
            fight.board[us] = alreadyUpgraded
              ? { ...live, bonusPoints: (live.bonusPoints ?? 0) + HERO.corgiAlreadyUpgradedPower }
              : isGlassCard
                ? { ...live, holo: true, bonusPoints: (live.bonusPoints ?? 0) + HERO.corgiAlreadyUpgradedPower }
                : { ...live, holo: true, material: 'gold' };
          }
        }
      }
      // Defer bouncing Golden Ball until AFTER Wave 0 clear/refill so AoE/Link/Twin can't erase it!
      fight.goldenBallSlot = null;
      fight.goldenBallCardId = null;
      pendingCorgiBallBounce = true;
      const fetchDmg = scaleDmg(HERO.corgiFetchBurst, 'base');
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: powerUpgrades > 0
          ? `Got the golden ball! The card deals +${HERO.corgiAlreadyUpgradedPower} for good!`
          : glassKept > 0
            ? `Got the golden ball! The Glass card is Holo and deals +${HERO.corgiAlreadyUpgradedPower} for good!`
            : 'Got the golden ball! The card is Holo and Gold for good!',
        badge: `FETCH +${fetchDmg}`,
        damageDelta: fetchDmg,
        coinsDelta: 0,
        affectedSlots: upgradeSlots,
        vfx: 'sparkle',
        highlightAttr: 'holo',
        sound: 'fighter',
      }, { tell: { base: HERO.corgiFetchBurst, parts: setParts } });
    } else if (run.fighter === 'Ember Tiger' && allOrange && !pureOpticsLocked) {
      grantFreeFires(HERO.tigerFires, fighterSourceRef, fighterDef.title);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `3 orange cards: ${HERO.tigerFires} free Fires!`,
        badge: `${HERO.tigerFires} free Fires!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        highlightAttr: 'fire',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Chill Capybara' && t.shapeActive && allBolts) {
      // Zap every OTHER live Bolt on the board + convert deck cards into Bolts!
      const otherBoltSlots = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && isVisibleBoltCard(fight.board[i])
      );
      const zapMultiplier = allBoltDamageMult;
      const perBoltRaw = 2 + Math.round(run.attrs.boltCharge * 0.2);
      const zapDmg = otherBoltSlots.length > 0
        ? scaleDmg(otherBoltSlots.length * perBoltRaw * zapMultiplier, 'base')
        : 0;

      // Convert non-Bolt cards in persistent deckState.deck (+ draw/discard piles) into Bolts (keeping color/number/shading DNA intact!)
      let converted = 0;
      const nonBolts = shuffle(
        deckState.deck.filter(
          d => d.shape !== 'squiggle' && d.material !== 'steel' && !(d as LabBoardCard).isWild && !d.wildMask?.shape
        ),
        rng
      ).slice(0, HERO.capybaraDeckConverts);
      for (const nb of nonBolts) {
        if (mutatePermanentDeckCard(nb.id, card => { card.shape = 'squiggle'; })) {
          converted += 1;
        }
      }
      pendingBoltRefillPool = Math.max(pendingBoltRefillPool, 2);
      // Never tell "made 0 new bolt cards" (the deck may already be all bolts).
      const madeText = converted > 0 ? `made ${converted} new bolt card${converted === 1 ? '' : 's'}` : '';
      if (otherBoltSlots.length > 0 || converted > 0) pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: otherBoltSlots.length > 0
          ? `3 bolts: zapped ${otherBoltSlots.length} more for +${zapDmg} damage${madeText ? ` & ${madeText}` : ''}!`
          : `3 bolts: ${madeText}!`,
        badge: zapDmg > 0 ? `+${zapDmg}` : `+${converted} bolt card${converted === 1 ? '' : 's'}`,
        damageDelta: zapDmg,
        coinsDelta: 0,
        affectedSlots: otherBoltSlots.length > 0 ? otherBoltSlots : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'fighter',
      }, tellBolt(zapDmg));
    }

    // ── Monkey Left <-> Right Wing Mirror + Unified Top Banana across ALL 15 heroes! ─
    const topBananaCount = relicCount(run, 'top-banana');
    const runMirrorTrigger = (
      sourceSlotsToMirror: readonly number[],
      mirrorMult: number,
      isMonkeyHeroStep: boolean
    ) => {
      const matchedSet = new Set(matchedSlots);
      const poppedOpposite: number[] = [];
      const clashSlots: number[] = [];
      let sideCount = 0;
      for (const ms of sourceSlotsToMirror) {
        const opp = getMirrorSlot(ms, fight.board.length, LAB_GRID_COLS);
        if (opp === null) continue;
        sideCount += 1;
        if (matchedSet.has(opp) || wave0ClearedSlots.has(opp)) {
          clashSlots.push(opp);
        } else if (!isSlotAoEImmune(fight.board[opp], false) && !poppedOpposite.includes(opp)) {
          poppedOpposite.push(opp);
        }
      }
      if (sideCount <= 0 || (poppedOpposite.length === 0 && clashSlots.length === 0)) return;
      let oppRaw = (isMonkeyHeroStep ? LAB_BASE_MATCH_DAMAGE : 0) + sideCount * 22;
      let oppGold = 0;
      const mirrorSpotMult = omegaAnvilMult;
      for (const cs of clashSlots) {
        const cc = fight.board[cs];
        oppRaw += 22 + (cc?.bonusPoints ?? 0) + (fight.slotPower[cs] ?? 0) * mirrorSpotMult;
      }
      for (const op of poppedOpposite) {
        const oc = fight.board[op];
        const glassBonus = oc.material === 'glass' ? 2 : 1; // Glass slices ×2 in Mirror WITHOUT shatter!
        oppRaw += (28 + (oc.bonusPoints ?? 0) + (fight.slotPower[op] ?? 0) * mirrorSpotMult) * glassBonus;
        if (oc.material === 'gold') oppGold += 4;
        if ((oc.stickyCharges ?? oc.health ?? 1) > 1) {
          const left = (oc.stickyCharges ?? oc.health ?? 2) - 1;
          fight.board[op] = { ...oc, stickyCharges: left, health: left };
        } else if (!crackedStickySlots.has(op)) {
          if (!wave0ClearedSlots.has(op)) {
            wave0ClearedSlots.add(op);
            resolveStickyAndPinataBreak(op, oc, { deferEvoAHolo: true });
          }
        }
        // Pop Oil/Powder/Prism stamps on mirrored cards cleanly!
        if (oc.stamps?.includes('oil') && !triggeredCardIdsThisSet.has(oc.id) && !pureOpticsLocked) {
          triggeredCardIdsThisSet.add(oc.id);
          const ownsOil = hasLabWeapon(run, 'oil-canister');
          waveQueue.push({
            kind: 'fire',
            originSlot: op,
            overchargeMult: 1,
            hopDepth: 1,
            provenance: 'mirror-oil',
            hitOil: true,
            isMirrorWave: true,
            sourceRefOverride: ownsOil ? 'weapon:oil-canister' : 'card:oil',
            sourceNameOverride: ownsOil ? weaponStepName(run, 'oil-canister') : 'Oil Slick',
          });
        }
        if (oc.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(oc.id) && !pureOpticsLocked) {
          triggeredCardIdsThisSet.add(oc.id);
          const ownsMine = hasLabWeapon(run, 'proximity-mine');
          waveQueue.push({
            kind: 'blast',
            originSlot: op,
            overchargeMult: 1,
            hopDepth: 1,
            provenance: 'mirror-mine',
            crater8: true,
            bonusDmgMult: proximityMineBlastMult(),
            isMirrorWave: true,
            sourceRefOverride: ownsMine ? 'weapon:proximity-mine' : 'card:mine',
            sourceNameOverride: ownsMine ? weaponStepName(run, 'proximity-mine') : 'Powder Seal',
          });
        }
        if (oc.stamps?.includes('prism') && !triggeredCardIdsThisSet.has(oc.id)) {
          triggeredCardIdsThisSet.add(oc.id);
          waveQueue.push({
            kind: 'laser',
            originSlot: op,
            forcedCol: false,
            overchargeMult: 1,
            hopDepth: 1,
            provenance: 'mirror-prism',
            isMirrorWave: true,
            sourceRefOverride: 'card:prism',
            sourceNameOverride: 'Prism Stamp',
          });
        }
      }
      tryCollectHiddenChest(poppedOpposite);
      const mirrorDmg = scaleDmg(oppRaw * mirrorMult, isMonkeyHeroStep ? 'weapon' : 'relic');
      const mirrorCoins = oppGold > 0 ? awardCoins(oppGold) : 0;
      const allMirrorAffected = [...new Set([...poppedOpposite, ...clashSlots])];
      pushStep({
        kind: 'fighter',
        sourceRef: isMonkeyHeroStep ? fighterSourceRef : 'relic:top-banana',
        sourceName: isMonkeyHeroStep ? fighterDef.title : 'Top Banana',
        icon: isMonkeyHeroStep ? fighterDef.icon : 'lorc/monkey',
        accent: '#CA8A04',
        causeText: isMonkeyHeroStep
          ? (clashSlots.length > 0
            ? `Mirror CLASH! Popped ${sideCount} side card${sideCount === 1 ? '' : 's'} across for +${mirrorDmg} damage!`
            : `Popped ${poppedOpposite.length} opposite card${poppedOpposite.length === 1 ? '' : 's'} for +${mirrorDmg} damage!`)
          : `Last side card popped the card across for ×2 (+${mirrorDmg} damage)!`,
        badge: `MIRROR +${mirrorDmg}${mirrorCoins > 0 ? ` · +${mirrorCoins}¢` : ''}`,
        damageDelta: mirrorDmg,
        coinsDelta: mirrorCoins,
        affectedSlots: allMirrorAffected.length > 0 ? allMirrorAffected : matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'clones',
        sound: 'fighter',
      });
    };
    if (!opts?.isMirrorWave && run.fighter === 'Monkey') {
      runMirrorTrigger(matchedSlots, HERO.monkeyMirrorMult, true);
    }
    if (!opts?.isMirrorWave && topBananaCount > 0) {
      runMirrorTrigger([matchedSlots[2]], 2 * topBananaCount, false);
    }

    // ── Global Signature Triggers (All 15 Signatures!) ───────────────────────
    if (powerNapActive) {
      const addedMs = addFightClockMs(fight, 1000);
      pushStep({
        kind: 'crit',
        sourceRef: 'relic:power-nap',
        sourceName: 'Power Nap',
        icon: 'caro-asercion/sloth',
        accent: '#0F766E',
        causeText: `Rested 4s: guaranteed Crit${addedMs > 0 ? ` and +${Math.round(addedMs / 1000)}s` : ''}!`,
        badge: addedMs > 0 ? `CRIT · +${Math.round(addedMs / 1000)}s` : 'SURE CRIT!',
        say: 'Sure Crit!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'time',
      });
    }

    if (relicCount(run, 'lightning-tail') > 0 && isFastMatch) {
      const addedMs = addFightClockMs(fight, 1000);
      const secGain = Math.round(addedMs / 1000);
      addBonusEchoPct(LIGHTNING_TAIL_ECHO, 'relic:lightning-tail');
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:lightning-tail',
        sourceName: 'Lightning Tail',
        icon: 'lorc/power-lightning',
        accent: '#D97706',
        causeText: secGain > 0
          ? `Fast Match: +${secGain}s & +${LIGHTNING_TAIL_ECHO}% Echo chance!`
          : `Fast Match: +${LIGHTNING_TAIL_ECHO}% Echo chance!`,
        badge: secGain > 0 ? `+${secGain}s · +${LIGHTNING_TAIL_ECHO}% Echo` : `+${LIGHTNING_TAIL_ECHO}% Echo`,
        say: `Echo +${LIGHTNING_TAIL_ECHO}%`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'echo',
        sound: 'time',
      });
    }

    const nlCount = relicCount(run, 'northern-lights');
    if (isRainbow && nlCount > 0) {
      grantFreeLasers(nlCount, 'relic:northern-lights', 'Northern Lights');
      pushStep({
        kind: 'rainbow',
        sourceRef: 'relic:northern-lights',
        sourceName: 'Northern Lights',
        icon: 'delapouite/prism',
        accent: '#0E7490',
        causeText: `Rainbow: ${nlCount} free Laser${nlCount === 1 ? '' : 's'}!`,
        badge: nlCount === 1 ? 'Free Laser!' : `${nlCount} Lasers!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'beam',
        highlightAttr: 'laser',
        sound: 'free',
      });
    }

    if (isFourthBeat) {
      pushStep({
        kind: 'crit',
        sourceRef: 'relic:fourth-beat',
        sourceName: 'Fourth Beat',
        icon: 'delapouite/metronome',
        accent: '#BE123C',
        causeText: '4th Match: Sure Crit & every Weapon fires 3×!',
        badge: 'Weapons ×3!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'drum',
      });
    }

    const thunderheadCount = relicCount(run, 'thunderhead');
    if (t.shapeActive && allBolts && thunderheadCount > 0) {
      const otherBolts = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && isVisibleBoltCard(fight.board[i])
      );
      grantFreeRicochets(1 * thunderheadCount, 'relic:thunderhead', 'Thunderhead');
      const thZapDmg = otherBolts.length > 0
        ? scaleDmg(otherBolts.length * (5 + Math.round(run.attrs.boltCharge * 0.75)) * thunderheadCount * allBoltDamageMult, 'relic')
        : 0;
      const thBounceTxt = thunderheadCount === 1 ? 'a free Bounce' : `${thunderheadCount} free Bounces`;
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:thunderhead',
        sourceName: 'Thunderhead',
        icon: 'lorc/lightning-branches',
        accent: '#7C3AED',
        causeText: otherBolts.length > 0
          ? `3 bolts: zapped ${otherBolts.length} more for +${thZapDmg} damage & ${thBounceTxt}!`
          : `3 bolts: ${thBounceTxt}!`,
        badge: thZapDmg > 0 ? `+${thZapDmg}` : thunderheadCount === 1 ? 'Free Bounce!' : `${thunderheadCount} Bounces!`,
        damageDelta: thZapDmg,
        coinsDelta: 0,
        affectedSlots: otherBolts.length > 0 ? otherBolts : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'ricochet',
      }, tellBolt(thZapDmg));
    }

    // Golden Bone (`#18 E11` FIXED): scans all 3 matchedSlots then deckState.deck for a non-(Holo+Gold)/non-Glass/non-Steel/non-hazard card; never overwrites Glass or upgrades hazards, and mirrors live Sticky/Piñata cards!
    if (!isEcho && relicCount(run, 'golden-bone') > 0 && fight.matches % 2 === 0) {
      let upgradedMatchedSlot: number | undefined;
      let upgradedDeckId: string | undefined;
      const isGoldenBoneEligible = (dc: LabDeckCard | undefined): boolean =>
        Boolean(
          dc &&
            dc.material !== 'steel' &&
            dc.material !== 'glass' &&
            !dc.isTrapSpike &&
            !dc.isCursedChest &&
            !dc.isBombedChest &&
            !(dc.holo && dc.material === 'gold')
        );
      for (const ms of matchedSlots) {
        const liveCard = fight.board[ms];
        if (isBoardHazardOrBrain(liveCard)) continue;
        const dId = liveCard?.deckCardId;
        if (!dId) continue;
        const dc = deckState.deck.find(d => d.id === dId);
        if (isGoldenBoneEligible(dc)) {
          upgradedMatchedSlot = ms;
          upgradedDeckId = dId;
          break;
        }
      }
      if (!upgradedDeckId) {
        const fallbackCard = shuffle(deckState.deck.filter(isGoldenBoneEligible), rng)[0];
        if (fallbackCard) {
          upgradedDeckId = fallbackCard.id;
        }
      }
      if (upgradedDeckId) {
        mutatePermanentDeckCard(upgradedDeckId, deckCard => {
          deckCard.holo = true;
          deckCard.material = 'gold';
        });
        // Mirror the upgrade onto the live board card too (so surviving Sticky / Piñata cards keep their new shine immediately).
        const mirrorIdx =
          upgradedMatchedSlot !== undefined
            ? upgradedMatchedSlot
            : fight.board.findIndex(c => c.deckCardId === upgradedDeckId && !isBoardHazardOrBrain(c));
        if (mirrorIdx >= 0 && fight.board[mirrorIdx]) {
          fight.board[mirrorIdx] = { ...fight.board[mirrorIdx], holo: true, material: 'gold' };
        }
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:golden-bone',
          sourceName: 'Golden Bone',
          icon: 'delapouite/sitting-dog',
          accent: '#CA8A04',
          causeText: '2nd Match: upgraded 1 deck card to Holo & Gold all climb!',
          badge: 'Holo + Gold!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [upgradedMatchedSlot ?? (mirrorIdx >= 0 ? mirrorIdx : matchedSlots[0])],
          vfx: 'sparkle',
          highlightAttr: 'holo',
          sound: 'holo',
        });
      }
    }

    // ── Echo Converters (Echo Mint, Chain Reaction) ──────────────────────────
    if (isEcho) {
      const em = relicCount(run, 'echo-mint');
      if (em > 0) {
        const c = awardCoins(12 * em);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:echo-mint',
          sourceName: 'Echo Mint',
          icon: 'delapouite/two-coins',
          accent: '#6D28D9',
          causeText: `Echo: +${c} coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
      const chReact = relicCount(run, 'chain-reaction');
      if (chReact > 0) {
        const chainPct = ITEM.chainReaction.echoPct * chReact;
        run.attrs.chainReactionEchoPct = (run.attrs.chainReactionEchoPct ?? 0) + chainPct;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:chain-reaction',
          sourceName: 'Chain Reaction',
          icon: 'lorc/echo-ripples',
          accent: '#7C3AED',
          causeText: `Echo: +${chainPct}% Echo all climb!`,
          badge: `+${chainPct}% ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'grow',
        });
      }
    }

    // ── Medic Pouch (every 5th Match; −15% damage in computeLabLiveStats) ─
    const medicCount = relicCount(run, 'medic-pouch');
    if (!isEcho && medicCount > 0 && fight.matches % 5 === 0) {
      applyLabHeal(medicCount, 'relic:medic-pouch', 'Medic Pouch', 'lorc/heart-inside', '#16A34A', matchedSlots);
    }

    // Pure Optics Rig (+1 free fresh Laser every Match when you have any Laser gear: base/evolved weapons, Laser relics, Penguin, or Prism cards!)
    const pureOpticsCount = relicCount(run, 'pure-optics-rig');
    const hasAnyLaserGear =
      statsBefore.laserPct > 0 ||
      run.attrs.bonusLaserPct > 0 ||
      LAB_WEAPONS.some(w => w.produces.includes('laser') && hasLabWeapon(run, w.id)) ||
      (hasLabWeapon(run, 'magnet') && getLabWeaponEvoBranch(run, 'magnet') === 'A') ||
      (hasLabWeapon(run, 'rally-horn') && getLabWeaponEvoBranch(run, 'rally-horn') !== null) ||
      (hasLabWeapon(run, 'crossbow-sight') && getLabWeaponEvoBranch(run, 'crossbow-sight') === 'B') ||
      relicCount(run, 'northern-lights') > 0 ||
      relicCount(run, 'storm-capacitor') > 0 ||
      relicCount(run, 'chroma-supernova') > 0 ||
      relicCount(run, 'ricochet-prism') > 0 ||
      relicCount(run, 'glass-lance') > 0 ||
      relicCount(run, 'coin-beam') > 0 ||
      relicCount(run, 'jackpot-crown') > 0 ||
      relicCount(run, 'union-storm-beam') > 0 ||
      relicCount(run, 'union-zenith-prism') > 0 ||
      Boolean(run.deck?.some(c => Boolean(c.stamps?.includes('prism')))) ||
      run.fighter === 'Emperor Penguin';
    if (pureOpticsCount > 0 && hasAnyLaserGear) {
      grantFreeLasers(pureOpticsCount, 'relic:pure-optics-rig', 'Pure Optics Rig');
    }

    // Wild Card (Lv 1..5 scaled damage, clock seconds & Joker's Deal coins/multiplier — do NOT halve Wild Card's own bonus on Full Wilds!)
    if (anyWildsInMatch > 0 && hasLabWeapon(run, 'wild-card')) {
      const wildBranch = getLabWeaponEvoBranch(run, 'wild-card');
      const wildLv = getLabWeaponLevel(run, 'wild-card');
      const wildCopies = Math.max(1, effectiveWeaponTriggers(run, 'wild-card', weaponTrigOpts));
      const secGain = atLv(WEAPON_UPGRADES['wild-card'].useSec, wildLv);
      const addedMs = addFightClockMs(fight, secGain * 1000);
      const addedSec = Math.round(addedMs / 1000);
      const wildRaw = atLv(WEAPON_UPGRADES['wild-card'].useDmg, wildLv) * wildCopies * (usedFullWildThisSet ? 2 : 1);
      const wildDmg = scaleDmg(wildRaw, 'weapon');
      addWeaponMastery('wild-card', 1);
      const jokerCoins = wildBranch === 'B' ? awardCoins(atLv(WEAPON_UPGRADES['wild-card'].evoBCoins, wildLv) * wildCopies) : 0;
      const jokerMult = atLv(WEAPON_UPGRADES['wild-card'].evoBNextMult, wildLv);
      if (wildBranch === 'B') {
        fight.wildJokerNextDouble = true;
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:wild-card',
        sourceName: weaponStepName(run, 'wild-card'),
        icon: 'delapouite/card-joker',
        accent: '#C026D3',
        causeText: jokerCoins > 0
          ? `Wild card: +${wildDmg} damage${addedSec > 0 ? `, +${addedSec}s` : ''}, +${jokerCoins} coins & ×${jokerMult} next non-Wild Match!`
          : `Wild card: +${wildDmg} damage${addedSec > 0 ? ` & +${addedSec}s` : ''}!`,
        badge: jokerCoins > 0 ? `+${wildDmg} · +${jokerCoins}¢ · ×${jokerMult}` : `+${wildDmg}${addedSec > 0 ? ` · +${addedSec}s` : ''}`,
        say: jokerCoins > 0 ? `Next Match ×${jokerMult}!` : undefined,
        damageDelta: wildDmg,
        coinsDelta: jokerCoins,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'wild-card',
        highlightAttr: 'board',
        sound: jokerCoins > 0 ? 'free' : 'time',
      }, usedFullWildThisSet ? { omitUntoldRefs: ['card:wild'] } : undefined);
    }

    // Time Crystal Stamp (+8s obeying +15s/floor cap!)
    const timeCrystalCount = liveCards.filter(c => c.stamps?.includes('time_crystal')).length;
    if (timeCrystalCount > 0) {
      const addedMs = addFightClockMs(fight, 8000 * timeCrystalCount);
      if (addedMs > 0) {
        pushStep({
          kind: 'board',
          sourceRef: 'card:clock',
          sourceName: 'Time Crystal',
          icon: 'lorc/hourglass',
          accent: '#0284C7',
          causeText: `Time Crystal: +${Math.round(addedMs / 1000)}s added to the clock!`,
          badge: `+${Math.round(addedMs / 1000)}s`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'board',
          sound: 'time',
        });
      }
    }

    // ── Trait-Hunt Triggers: All-Bolt, Rainbow, All-Different, Speed, Shields ─
    if (allBolts) {
      // Static Coin (`static-mint`): 3 bolts -> +6 Bolt damage all climb & +10 coins (self-enabling: pays out boltCharge directly when Rally Horn is absent!)
      const staticMintCnt = relicCount(run, 'static-mint');
      const rallyCopies = effectiveWeaponTriggers(run, 'rally-horn', weaponTrigOpts);
      if (staticMintCnt > 0) {
        const boltDmg = 6 * staticMintCnt;
        run.attrs.boltCharge += boltDmg;
        const smCoins = awardCoins(10 * staticMintCnt);
        const standaloneBoltDmg = rallyCopies === 0 ? scaleDmg(run.attrs.boltCharge * allBoltDamageMult, 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:static-mint',
          sourceName: 'Static Coin',
          icon: 'sbed/electric',
          accent: '#CA8A04',
          causeText: standaloneBoltDmg > 0
            ? `3 bolts: +${standaloneBoltDmg} damage (+${boltDmg} Bolt all climb) & +${smCoins} coins!`
            : `3 bolts: +${boltDmg} Bolt damage all climb & +${smCoins} coins!`,
          badge: standaloneBoltDmg > 0 ? `+${standaloneBoltDmg} · +${smCoins}¢` : `+${boltDmg}⚡ · +${smCoins}¢`,
          damageDelta: standaloneBoltDmg,
          coinsDelta: smCoins,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'coin',
        }, tellBolt(standaloneBoltDmg));
      }

      // Arc Conductor (`arc-conductor`): 3 bolts -> +25 damage, fires a free Bounce & brings back 2 bolt cards per stack (deferred to Phase E past Bounce/AoE!)
      const arcCondCnt = relicCount(run, 'arc-conductor');
      if (arcCondCnt > 0) {
        grantFreeRicochets(arcCondCnt, 'relic:arc-conductor', 'Arc Conductor');
        const arcBolts = 2 * arcCondCnt;
        pendingBoltRefillPool = Math.max(pendingBoltRefillPool, arcBolts);
        const arcDmg = scaleDmg(25 * arcCondCnt * allBoltDamageMult, 'relic');
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:arc-conductor',
          sourceName: 'Arc Conductor',
          icon: 'lorc/tesla-coil',
          accent: '#4F46E5',
          causeText: `3 bolts: +${arcDmg} damage, ${arcCondCnt} free Bounce${arcCondCnt === 1 ? '' : 's'} & ${arcBolts} bolt cards!`,
          badge: `+${arcDmg} · ${arcCondCnt === 1 ? 'Bounce' : `${arcCondCnt} Bounces`}`,
          damageDelta: arcDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'ricochet',
          sound: 'free',
        }, tellBolt(arcDmg));
      }

      if (rallyCopies > 0) {
        const rallyBranch = getLabWeaponEvoBranch(run, 'rally-horn');
        const rallyLv = getLabWeaponLevel(run, 'rally-horn');
        const addCharge = (rallyBranch === 'A'
          ? atLv(WEAPON_UPGRADES['rally-horn'].evoABoltGrow, rallyLv)
          : atLv(WEAPON_UPGRADES['rally-horn'].boltGrow, rallyLv)) * rallyCopies;
        run.attrs.boltCharge += addCharge;
        pendingBoltRefillPool = Math.max(pendingBoltRefillPool, 2);
        if (rallyBranch === 'A') {
          grantFreeLasers(atLv(WEAPON_UPGRADES['rally-horn'].evoALasers, rallyLv) * rallyCopies, 'weapon:rally-horn', weaponStepName(run, 'rally-horn'));
        } else if (rallyBranch === 'B') {
          grantFreeLasers(atLv(WEAPON_UPGRADES['rally-horn'].evoBLasers, rallyLv) * rallyCopies, 'weapon:rally-horn', weaponStepName(run, 'rally-horn'));
        }
        const rallyDmg = scaleDmg(run.attrs.boltCharge * allBoltDamageMult, 'weapon');
        addWeaponMastery('rally-horn', 1);
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: weaponStepName(run, 'rally-horn'),
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: `3 bolts grew Bolt damage by +${addCharge} and dealt +${rallyDmg} damage!`,
          badge: `+${rallyDmg} · ⚡${run.attrs.boltCharge}`,
          damageDelta: rallyDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'drum',
        }, tellBolt(rallyDmg));
      }

      const coilCopies = effectiveWeaponTriggers(run, 'overvolt-coil', weaponTrigOpts);
      if (coilCopies > 0) {
        const coilBranch = getLabWeaponEvoBranch(run, 'overvolt-coil');
        const coilLv = getLabWeaponLevel(run, 'overvolt-coil');
        const refillCnt = atLv(WEAPON_UPGRADES['overvolt-coil'].refillBolts, coilLv);
        pendingBoltRefillPool = Math.max(pendingBoltRefillPool, refillCnt);
        let convertedBolts = 0;
        if (coilBranch === 'A') {
          const nonBolts = shuffle(
            deckState.deck.filter(
              d => d.shape !== 'squiggle' && d.material !== 'steel' && !(d as LabBoardCard).isWild && !d.wildMask?.shape
            ),
            rng
          ).slice(
            0,
            atLv(WEAPON_UPGRADES['overvolt-coil'].evoADeckBolts, coilLv) * coilCopies
          );
          for (const nb of nonBolts) {
            if (mutatePermanentDeckCard(nb.id, card => { card.shape = 'squiggle'; })) {
              convertedBolts += 1;
            }
          }
        }
        const coilBaseDmg = coilBranch === 'B'
          ? atLv(WEAPON_UPGRADES['overvolt-coil'].evoBBoltDmg, coilLv)
          : coilBranch === 'A'
            ? atLv(WEAPON_UPGRADES['overvolt-coil'].evoABoltDmg, coilLv)
            : atLv(WEAPON_UPGRADES['overvolt-coil'].boltDmg, coilLv);
        const teslaDmg = scaleDmg(coilBaseDmg * coilCopies * allBoltDamageMult, 'weapon');
        addWeaponMastery('overvolt-coil', 1);
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:overvolt-coil',
          sourceName: weaponStepName(run, 'overvolt-coil'),
          icon: 'lorc/lightning-arc',
          accent: '#EAB308',
          causeText: coilBranch === 'A' && convertedBolts > 0
            ? `3 bolts: +${teslaDmg} damage, ${refillCnt} fresh bolts & ${convertedBolts} deck card${convertedBolts === 1 ? '' : 's'} turned into bolts!`
            : `3 bolts: +${teslaDmg} damage & ${refillCnt} new bolt cards!`,
          badge: `+${teslaDmg} · ${refillCnt}⚡`,
          damageDelta: teslaDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'ricochet',
        }, tellBolt(teslaDmg));
      }
    }

    if (isRainbow) {
      run.attrs.rainbowCount += 1;
      const rayCopies = effectiveWeaponTriggers(run, 'prismatic-ray', weaponTrigOpts);
      if (rayCopies > 0) grantFreeLasers(rayCopies, 'weapon:prismatic-ray', weaponStepName(run, 'prismatic-ray'));

      const cs = relicCount(run, 'chroma-supernova');
      if (cs > 0) {
        const shots = ITEM.chromaSupernova.shots * cs;
        if (!pureOpticsLocked) grantFreeBlasts(shots, 'relic:chroma-supernova', 'Chroma Supernova');
        grantFreeLasers(shots, 'relic:chroma-supernova', 'Chroma Supernova');
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:chroma-supernova',
          sourceName: 'Chroma Supernova',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: pureOpticsLocked ? `Rainbow: ${shots} free Lasers!` : `Rainbow: ${shots} free Blasts & ${shots} free Lasers!`,
          badge: pureOpticsLocked ? `${shots} free Lasers!` : `${shots} Blasts + ${shots} Lasers!`,
          say: pureOpticsLocked ? `${shots} Lasers` : `${shots} Blasts, ${shots} Lasers`,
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
        const c = awardCoins(15 * rm);
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:rainbow-mint',
          sourceName: 'Rainbow Mint',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: `Rainbow: +${c} coins!`,
          badge: `+${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'rainbow',
          sound: 'rainbow',
        });
      }
    }

    if (isAllUnique) {
      run.attrs.uniqueCount += 1;

      const prismCopies = effectiveWeaponTriggers(run, 'prism-compass', weaponTrigOpts);
      if (prismCopies > 0) {
        const prismBranch = getLabWeaponEvoBranch(run, 'prism-compass');
        const prismLv = getLabWeaponLevel(run, 'prism-compass');
        const addPct = (prismBranch === 'B'
          ? atLv(WEAPON_UPGRADES['prism-compass'].evoBClimbPct, prismLv)
          : prismBranch === 'A'
            ? atLv(WEAPON_UPGRADES['prism-compass'].evoAClimbPct, prismLv)
            : atLv(WEAPON_UPGRADES['prism-compass'].climbPct, prismLv)) * prismCopies;
        const echoAdd = prismBranch === 'A' ? atLv(WEAPON_UPGRADES['prism-compass'].evoAEchoClimbPct, prismLv) * prismCopies : 0;
        const shotsB = prismBranch === 'B' ? atLv(WEAPON_UPGRADES['prism-compass'].evoBShots, prismLv) * prismCopies : 0;
        run.attrs.bonusLaserPct += addPct;
        if (!pureOpticsLocked) run.attrs.bonusBlastPct += addPct;
        if (echoAdd > 0) run.attrs.bonusEchoPct += echoAdd;
        if (shotsB > 0) {
          grantFreeLasers(shotsB, 'weapon:prism-compass', 'Spectrum Nova');
          if (!pureOpticsLocked) grantFreeBlasts(shotsB, 'weapon:prism-compass', 'Spectrum Nova');
        }
        addWeaponMastery('prism-compass', 1);
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: prismBranch === 'B' ? 'Spectrum Nova' : prismBranch === 'A' ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: prismBranch === 'B'
            ? (pureOpticsLocked
              ? `All different: +${addPct}% Laser all climb & ${shotsB} free Lasers!`
              : `All different: +${addPct}% Laser and Blast all climb, ${shotsB} free Lasers & ${shotsB} free Blasts!`)
            : prismBranch === 'A'
              ? `All different: +${addPct}% ${pureOpticsLocked ? 'Laser' : 'Laser and Blast'} & +${echoAdd}% Echo all climb!`
              : `All different: +${addPct}% ${pureOpticsLocked ? 'Laser' : 'Laser and Blast'} all climb!`,
          badge: prismBranch === 'B'
            ? (pureOpticsLocked ? `${shotsB} free Lasers!` : `${shotsB} Lasers + ${shotsB} Blasts!`)
            : `+${addPct}% all climb!`,
          say: prismBranch === 'B' ? (pureOpticsLocked ? 'Free Lasers!' : 'Lasers + Blasts!') : undefined,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'prism',
          sound: 'grow',
        });
      }

      const us = relicCount(run, 'unique-snowball');
      if (us > 0 && !pureOpticsLocked) {
        const gainPct = ITEM.uniqueCatalyst.blastPct * us;
        run.attrs.bonusBlastDmgPct = (run.attrs.bonusBlastDmgPct ?? 0) + gainPct;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-snowball',
          sourceName: 'Unique Catalyst',
          icon: 'delapouite/polar-star',
          accent: '#7C3AED',
          causeText: `All different: +${gainPct}% Blast damage all climb!`,
          badge: `+${gainPct}% BLAST`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'blast',
          sound: 'grow',
        });
      }
    }

    if (t.isAllSameEverything) {
      run.attrs.cloneCount = (run.attrs.cloneCount ?? 0) + 1;
      // Mirror Mint (`twin-mint`): 3 identical cards -> coins now, and Holo cards in Phase E (real affected slots!).
      const twinMintCnt = relicCount(run, 'twin-mint');
      if (twinMintCnt > 0) {
        const tmCoins = awardCoins(ITEM.mirrorMint.coins * twinMintCnt);
        const tmHolo = ITEM.mirrorMint.holo * twinMintCnt;
        pendingTwinMintHolo += tmHolo;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:twin-mint',
          sourceName: 'Mirror Mint',
          icon: 'lorc/mirror-mirror',
          accent: '#0E7490',
          causeText: `3 identical cards: +${tmCoins} coins!`,
          badge: `+${tmCoins}¢`,
          damageDelta: 0,
          coinsDelta: tmCoins,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'clones',
          sound: 'coin',
        });
      }
      // Double Take (`mirror-echo`): 3 identical cards -> +85% damage (via `setParts`) & fires a free Echo (only on manual Matches so Echoes don't emit phantom Free Echo)!
      if (mirrorEchoCount > 0 && !isEcho) {
        grantExtraEchoes(mirrorEchoCount, 'relic:mirror-echo');
        const echoWord = mirrorEchoCount === 1 ? 'a free Echo' : `${mirrorEchoCount} free Echoes`;
        const echoBadge = mirrorEchoCount === 1 ? 'Free Echo!' : `${mirrorEchoCount} free Echoes!`;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:mirror-echo',
          sourceName: 'Double Take',
          icon: 'delapouite/gemini',
          accent: '#0E7490',
          causeText: `3 identical cards: ${echoWord}!`,
          badge: echoBadge,
          say: echoBadge,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // Hot Spot (`hot-spot`, T2): Use the middle spot -> +14 damage there all climb!
    const hotSpotCnt = relicCount(run, 'hot-spot');
    const midSlotIdx = centerSlotForBoard(fight.board.length);
    if (hotSpotCnt > 0 && matchedSlots.includes(midSlotIdx)) {
      const spotDmg = 14 * hotSpotCnt;
      addSlotPower(midSlotIdx, spotDmg);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:hot-spot',
        sourceName: 'Hot Spot',
        icon: 'lorc/anvil',
        accent: '#B45309',
        causeText: `Used middle spot: +${spotDmg} damage there all climb!`,
        badge: `Spot +${spotDmg}`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [midSlotIdx],
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'grow',
      });
    }

    // Snowball damage step (Lv 1..5 Evo A Blast count & Evo B hit multiplier!)
    const snowCopies = effectiveWeaponTriggers(run, 'snowball', weaponTrigOpts);
    if (snowCopies > 0 && (run.attrs.snowballDmg ?? 0) > 0) {
      const snowBranch = getLabWeaponEvoBranch(run, 'snowball');
      const snowLv = getLabWeaponLevel(run, 'snowball');
      const snowHitMult = snowBranch === 'B' ? atLv(WEAPON_UPGRADES.snowball.evoBHitMult, snowLv) : 1;
      const snowDmg = scaleDmg(Math.round((run.attrs.snowballDmg ?? 0) * snowHitMult), 'weapon');
      const triggersBlast = !isEcho && snowBranch === 'A' && !pureOpticsLocked && fight.matches % 3 === 0;
      if (triggersBlast) {
        grantFreeBlasts(atLv(WEAPON_UPGRADES.snowball.evoABlastCount, snowLv) * snowCopies, 'weapon:snowball', weaponStepName(run, 'snowball'));
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:snowball',
        sourceName: weaponStepName(run, 'snowball'),
        icon: 'lorc/snowman',
        accent: '#0284C7',
        causeText: `Rolled for +${snowDmg} damage!`,
        badge: `+${snowDmg} damage`,
        damageDelta: snowDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: triggersBlast ? 'starburst' : 'ring',
        weaponVoiceId: 'snowball',
        highlightAttr: 'streak',
        sound: 'drum',
      });
    }

    // War Drum & Speed Sparks (Lv 1..5 scaled!)
    const drumCopies = effectiveWeaponTriggers(run, 'war-drum', weaponTrigOpts);
    if (drumCopies > 0 && isFastMatch && fight.streak > 0) {
      const drumBranch = getLabWeaponEvoBranch(run, 'war-drum');
      const drumLv = getLabWeaponLevel(run, 'war-drum');
      const perFast = drumBranch === 'B' ? atLv(WEAPON_UPGRADES['war-drum'].evoBFastDmg, drumLv) : atLv(WEAPON_UPGRADES['war-drum'].fastDmg, drumLv);
      const drumDmg = scaleDmg(perFast * fight.streak * drumCopies, 'weapon');
      const drumBounceAdd = drumBranch === 'A' ? atLv(WEAPON_UPGRADES['war-drum'].evoABouncePct, drumLv) * drumCopies : 0;
      const drumSpotAdd = drumBranch === 'A' ? atLv(WEAPON_UPGRADES['war-drum'].evoASpotPower, drumLv) * drumCopies : 0;
      const drumCritAdd = drumBranch === 'B' ? atLv(WEAPON_UPGRADES['war-drum'].evoBCritPct, drumLv) * drumCopies : 0;
      if (drumBranch === 'A') {
        fight.tempRicochetBonusPct += drumBounceAdd;
        for (const ms of matchedSlots) addSlotPower(ms, drumSpotAdd);
      } else if (drumBranch === 'B') {
        fight.tempCritBonusPct += drumCritAdd;
      }
      const fastLabel = fight.streak === 1 ? '1 fast Match' : `${fight.streak} fast Matches in a row`;
      const drumExtra =
        drumBranch === 'A'
          ? `, +${drumBounceAdd}% Bounce & +${drumSpotAdd} on 3 spots`
          : drumBranch === 'B'
            ? ` & +${drumCritAdd}% Crit this floor`
            : '';
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: weaponStepName(run, 'war-drum'),
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: `${fastLabel}: +${drumDmg} damage${drumExtra}!`,
        badge: `+${drumDmg} · ${fight.streak}×`,
        damageDelta: drumDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'ring',
        weaponVoiceId: 'war-drum',
        highlightAttr: 'streak',
        sound: 'drum',
      });
    }

    const spCount = relicCount(run, 'speed-sparks');
    if (spCount > 0 && isFastMatch && !pureOpticsLocked) {
      fight.tempFireBonusPct += 10 * spCount;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/flame-tunnel',
        accent: '#EA580C',
        causeText: `Fast Match: +${10 * spCount}% Fire chance this floor!`,
        badge: `+${10 * spCount}% FIRE`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        weaponVoiceId: 'flint-spark',
        highlightAttr: 'fire',
        sound: 'grow',
      });
    }

    // Overclock Drum (`tempo-engine`): Fast Matches -> +2 seconds!
    const tempoCnt = relicCount(run, 'tempo-engine');
    if (tempoCnt > 0 && isFastMatch) {
      const addedMs = addFightClockMs(fight, 2000 * tempoCnt);
      const secGain = Math.round(addedMs / 1000);
      const atClockFull = fight.timeLeftMs >= fight.timerTotalMs;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:tempo-engine',
        sourceName: 'Overclock Drum',
        icon: 'delapouite/speedometer',
        accent: '#EA580C',
        causeText: secGain > 0 ? `Fast Match: +${secGain}s!` : atClockFull ? 'Fast Match (clock already full)!' : 'Fast Match (clock gain limit reached)!',
        badge: secGain > 0 ? `+${secGain}s` : atClockFull ? 'Full' : 'Max',
        ...(secGain > 0 ? { say: `+${secGain}s` } : {}),
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'streak',
        sound: 'time',
      });
    }

    // Amber Detonator (`tar-detonator`): Every 2nd Match -> makes 2 × stacks cards Sticky (stamped post-Phase-E!)
    // Under Pure Optics Rig (Blast = 0%), Tar Detonator stays paused unless the build has a non-Blast Sticky payoff.
    const tarTrigCnt = relicCount(run, 'tar-detonator');
    if (!isEcho && tarTrigCnt > 0 && fight.matches % 2 === 0 && (!pureOpticsLocked || hasNonBlastStickyPayoff(run))) {
      pendingTarDetonatorSticky += 2 * tarTrigCnt;
    }

    // Shields (Fortress Vault & Aegis Ward — respects `glass_vow` no-Shield vow floor!)
    const fm = relicCount(run, 'shield-mint');
    if (!isEcho && !glassVowNoShields && fm > 0 && run.hearts >= run.maxHearts) {
      const ft = fight as LabFightState & { fullHpMatches?: number };
      ft.fullHpMatches = (ft.fullHpMatches ?? 0) + 1;
      if (ft.fullHpMatches % 2 === 0) {
        const beforeSh = fight.shields;
        fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + fm);
        const gainedSh = fight.shields - beforeSh;
        pushStep({
          kind: 'shield',
          sourceRef: 'relic:shield-mint',
          sourceName: 'Fortress Vault',
          icon: 'lorc/eye-shield',
          accent: '#15803D',
          causeText: gainedSh > 0 ? `Full hearts: +${gainedSh} Shield${gainedSh === 1 ? '' : 's'}!` : `Full hearts (Shields full at ${LAB_MAX_SHIELDS})!`,
          badge: gainedSh > 0 ? `+${gainedSh} Shield${gainedSh === 1 ? '' : 's'}` : 'Shields full',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      }
    }

    const aegisCopies = effectiveWeaponTriggers(run, 'aegis-ward', weaponTrigOpts);
    const aegisBranch = getLabWeaponEvoBranch(run, 'aegis-ward');
    const aegisLvMatch = getLabWeaponLevel(run, 'aegis-ward');
    if (!isEcho && !glassVowNoShields && aegisCopies > 0 && aegisBranch === 'A' && fight.matches % 3 === 0) {
      const gainSh = atLv(WEAPON_UPGRADES['aegis-ward'].evoAGainEvery3, aegisLvMatch) * aegisCopies;
      const beforeAegisSh = fight.shields;
      fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + gainSh);
      const gainedAegisSh = fight.shields - beforeAegisSh;
      pushStep({
        kind: 'shield',
        sourceRef: 'weapon:aegis-ward',
        sourceName: weaponStepName(run, 'aegis-ward'),
        icon: 'lorc/checked-shield',
        accent: '#15803D',
        causeText: gainedAegisSh > 0
          ? `3rd Match: +${gainedAegisSh} Shield${gainedAegisSh === 1 ? '' : 's'}!`
          : `3rd Match (Shields full at ${LAB_MAX_SHIELDS})!`,
        badge: gainedAegisSh > 0 ? `+${gainedAegisSh} Shield${gainedAegisSh === 1 ? '' : 's'}` : 'Shields full',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'shield',
        weaponVoiceId: 'field-stone',
        highlightAttr: 'shields',
        sound: 'shield',
      });
    }
    if (aegisCopies > 0 && fight.shields > 0) {
      const shDmg = scaleDmg(fight.shields * atLv(WEAPON_UPGRADES['aegis-ward'].dmgPerShield, aegisLvMatch) * aegisCopies, 'weapon');
      if (!isEcho && aegisBranch === 'B' && !pureOpticsLocked && fight.matches % 3 === 0) {
        grantFreeBlasts(fight.shields * aegisCopies, 'weapon:aegis-ward', weaponStepName(run, 'aegis-ward'));
      }
      pushStep({
        kind: 'shield',
        sourceRef: 'weapon:aegis-ward',
        sourceName: weaponStepName(run, 'aegis-ward'),
        icon: 'lorc/checked-shield',
        accent: '#15803D',
        causeText: `${fight.shields} Shield${fight.shields === 1 ? '' : 's'}: +${shDmg} damage!`,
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

    // Active Links (Gilded Tethers) & Heavy Purse (UNCAPPED!)
    if (fight.connections.length > 0) {
      const gt = relicCount(run, 'gilded-tethers');
      if (gt > 0) {
        const c = awardCoins(fight.connections.length * 2 * gt);
        const linkedSlots = [...new Set(fight.connections.flatMap(e => [e.positionA, e.positionB]))];
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:gilded-tethers',
          sourceName: 'Gilded Tethers',
          icon: 'lorc/gem-chain',
          accent: '#0D9488',
          causeText: `${fight.connections.length} Link${fight.connections.length === 1 ? '' : 's'}: +${c} coins!`,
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
    }

    const hpCount = relicCount(run, 'heavy-purse');
    const purseCoins = statsBefore.coinsHeld;
    if (hpCount > 0 && purseCoins >= LAB_PURSE_COINS_PER_DAMAGE) {
      const rawBonus = Math.floor(purseCoins / LAB_PURSE_COINS_PER_DAMAGE) * hpCount;
      const scaledBonus = scaleDmg(rawBonus, 'relic');
      pushStep({
        kind: 'damage',
        sourceRef: 'relic:heavy-purse',
        sourceName: 'Heavy Purse',
        icon: 'delapouite/coins-pile',
        accent: '#CA8A04',
        causeText: `${purseCoins} coins: +${scaledBonus} damage!`,
        badge: `+${scaledBonus} damage`,
        damageDelta: scaledBonus,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'coin',
      });
    }

    // ── Manual Sticky / Orchard Harvests / Piñata / Oil / Mines / Glass Shatter ─
    const sapCount = relicCount(run, 'double-dip-sap');
    const scytheCount = relicCount(run, 'harvest-scythe');
    const fertilizerMult = relicCount(run, 'miracle-fertilizer') > 0 ? 2 : 1;
    const orchardReplants: { kind: LabOrchardKind; stacks?: number; chest?: number; chestCoins?: number }[] = [];
    const mirrorTargetDeckIds = new Set<string>();

    for (const s of matchedSlots) {
      const card = fight.board[s];
      const stickyLeft = card.stickyCharges ?? card.health ?? 1;
      const isStickyCard = stickyLeft > 1 || card.stickyCharges === 1 || Boolean(card.bounty);

      // Copy Stamp (`craft-mirror-3` -> `applyMirrorStampCopy`): runs BEFORE sticky split so Sticky Copy cards copy on Match 1,
      // and prefers non-mirror partners in live `deckState.deck` so matching 2 Copy cards NEVER wipes `'mirror'` off both!
      if (!isEcho && card.stamps?.includes('mirror') && card.deckCardId) {
        const liveSelf = deckState.deck.find(d => d.id === card.deckCardId);
        if (liveSelf?.stamps?.includes('mirror')) {
          const candidates = liveCards.filter(
            oc => oc.id !== card.id && oc.deckCardId && oc.deckCardId !== card.deckCardId
          );
          const isPartnerHazard = (oc: LabCard): boolean => {
            const d = deckState.deck.find(dc => dc.id === oc.deckCardId);
            return Boolean(isBoardHazardOrBrain(oc) || d?.isTrapSpike || d?.isCursedChest || d?.isBombedChest);
          };
          const pickCopyPartner = (pool: readonly LabCard[]) => {
            const nonMirrorNonGlassUnused = pool.find(oc => {
              const d = deckState.deck.find(dc => dc.id === oc.deckCardId);
              return (
                Boolean(d) &&
                !d!.stamps?.includes('mirror') &&
                d!.material !== 'glass' &&
                oc.material !== 'glass' &&
                !mirrorTargetDeckIds.has(oc.deckCardId!)
              );
            });
            const nonMirrorUnused =
              nonMirrorNonGlassUnused ??
              pool.find(oc => {
                const d = deckState.deck.find(dc => dc.id === oc.deckCardId);
                return Boolean(d) && !d!.stamps?.includes('mirror') && !mirrorTargetDeckIds.has(oc.deckCardId!);
              });
            const fallbackUnused =
              !nonMirrorUnused && mirrorTargetDeckIds.size === 0
                ? pool.find(oc => !mirrorTargetDeckIds.has(oc.deckCardId!))
                : undefined;
            return nonMirrorUnused ?? fallbackUnused;
          };
          // Prefer non-hazard matched partners first so Copy Stamp never overwrites a Spike/Dare chest when a clean partner is available!
          const otherMatched =
            pickCopyPartner(candidates.filter(oc => !isPartnerHazard(oc))) ?? pickCopyPartner(candidates);
          if (otherMatched?.deckCardId) {
            const copyRes = applyMirrorStampCopy(deckState.deck, card.deckCardId, otherMatched.deckCardId);
            if (copyRes.copied) {
              mirrorTargetDeckIds.add(otherMatched.deckCardId);
              fight.mirrorStampUsedThisFloor = true;
              deckState = { ...deckState, deck: copyRes.deck };
              run.deck = copyRes.deck;
              pushStep({
                kind: 'board',
                sourceRef: 'card:copy',
                sourceName: 'Copy Mark',
                icon: 'lorc/body-swapping',
                accent: '#4338CA',
                causeText: 'This card copied itself over another one for good!',
                badge: 'Copied!',
                damageDelta: 0,
                coinsDelta: 0,
                affectedSlots: matchedSlots,
                vfx: 'sparkle',
                highlightAttr: 'clones',
                sound: 'holo',
              });
            }
          }
        }
      }

      // Double-Dip Sap: Match a Sticky card -> +150 damage & +10 coins!
      if (sapCount > 0 && isStickyCard) {
        const sapDmg = scaleDmg(150 * sapCount, 'relic');
        const sc = awardCoins(10 * sapCount);
        pushStep({
          kind: 'damage',
          sourceRef: 'relic:double-dip-sap',
          sourceName: 'Double-Dip Sap',
          icon: 'delapouite/swamp',
          accent: '#D97706',
          causeText: `Matched Sticky card: +${sapDmg} damage & +${sc} Coins!`,
          badge: `+${sapDmg} · +${sc}¢`,
          damageDelta: sapDmg,
          coinsDelta: sc,
          affectedSlots: [s],
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      // Oil Slick / Proximity Mine / Prism Splitter on manually matched cards (Lv 1..5 upgraded!)
      if (isLiveOilCard(card) && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(card.id);
        const ownsOil = hasLabWeapon(run, 'oil-canister');
        const oilBranch = ownsOil ? getLabWeaponEvoBranch(run, 'oil-canister') : null;
        const oilLv = ownsOil ? getLabWeaponLevel(run, 'oil-canister') : 1;
        const oilCopies = ownsOil ? Math.max(1, effectiveWeaponTriggers(run, 'oil-canister', weaponTrigOpts)) : 1;
        if (ownsOil) addWeaponMastery('oil-canister', 1);
        const oilMult = ownsOil
          ? oilBranch === 'B'
            ? atLv(WEAPON_UPGRADES['oil-canister'].evoBOilMult, oilLv)
            : 1 + atLv(WEAPON_UPGRADES['oil-canister'].oilFireBonusPct, oilLv) / 100
          : 0.9;
        waveQueue.push({
          kind: 'fire',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'oil-match',
          hitOil: true,
          bonusDmgMult: oilMult * oilCopies,
          sourceRefOverride: ownsOil ? 'weapon:oil-canister' : 'card:oil',
          sourceNameOverride: ownsOil ? weaponStepName(run, 'oil-canister') : 'Oil Slick',
        });
      }
      if (isLiveMineCard(card) && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(card.id);
        const ownsMine = hasLabWeapon(run, 'proximity-mine');
        const mineBranch = ownsMine ? getLabWeaponEvoBranch(run, 'proximity-mine') : null;
        const mineLv = ownsMine ? getLabWeaponLevel(run, 'proximity-mine') : 1;
        const mineCopies = ownsMine ? Math.max(1, effectiveWeaponTriggers(run, 'proximity-mine', weaponTrigOpts)) : 1;
        if (ownsMine) addWeaponMastery('proximity-mine', 1);
        const mineMult = ownsMine
          ? mineBranch === 'B'
            ? 1 + atLv(WEAPON_UPGRADES['proximity-mine'].evoBMineBonusPct, mineLv) / 100
            : 1 + atLv(WEAPON_UPGRADES['proximity-mine'].mineBonusPct, mineLv) / 100
          : 0.85;
        waveQueue.push({
          kind: 'blast',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'mine-match',
          crater8: true,
          bonusDmgMult: mineMult * mineCopies,
          sourceRefOverride: ownsMine ? 'weapon:proximity-mine' : 'card:mine',
          sourceNameOverride: ownsMine ? weaponStepName(run, 'proximity-mine') : 'Powder Seal',
        });
      }
      if (card.stamps?.includes('prism') && !triggeredCardIdsThisSet.has(card.id)) {
        triggeredCardIdsThisSet.add(card.id);
        waveQueue.push({
          kind: 'laser',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'prism-stamp',
          sourceRefOverride: 'card:prism',
          sourceNameOverride: 'Prism Stamp',
        });
      }

      // Powder Keg (`pinata` Evo B): matching 2+ Piñatas pops BOTH immediately (fixes `#18 B2`!)
      const isPowderKegDoubleMatch =
        getLabWeaponEvoBranch(run, 'pinata') === 'B' &&
        Boolean(card.bounty) &&
        liveCards.filter(c => Boolean(c.bounty)).length >= 2;

      if (stickyLeft > 1 && !isPowderKegDoubleMatch && !isSlotOrchard(card)) {
        const nextSticky = stickyLeft - 1;
        fight.board[s] = { ...card, health: nextSticky, stickyCharges: nextSticky };
        crackedStickySlots.add(s);
        if (card.bounty) {
          const pinCopiesChip = Math.max(1, effectiveWeaponTriggers(run, 'pinata', weaponTrigOpts));
          const chipDmg = scaleDmg(15 * pinCopiesChip, 'weapon');
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: weaponStepName(run, 'pinata'),
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: `Piñata cracked (${nextSticky} hit${nextSticky === 1 ? '' : 's'} left)!`,
            badge: `+${chipDmg} · ${nextSticky} LEFT`,
            damageDelta: chipDmg,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'ring',
            weaponVoiceId: 'pinata',
            highlightAttr: 'marks',
            sound: 'pinata',
          });
        }
      } else {
        wave0ClearedSlots.add(s);
        resolveStickyAndPinataBreak(s, card, { deferEvoAHolo: true });

        // Manual Orchard Harvests (ONLY manual match can harvest or break Orchard toys — honors Lv 1..5 upgrades!)
        // If an Echo is forced to match an Orchard Chest (when no orchard-free Match exists), replant it cleanly preserving its stored hoard!
        if (isEcho && (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0)) {
          orchardReplants.push({
            kind: 'greedy_chest',
            stacks: card.orchardStacks ?? 0,
            chest: card.chest,
            chestCoins: chestCoinsOf(card),
          });
        }
        if (!isEcho && (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0)) {
          const chestBranch = getLabWeaponEvoBranch(run, 'greedy-chest');
          const chestLv = getLabWeaponLevel(run, 'greedy-chest');
          const chestTrigMult = hasLabWeapon(run, 'greedy-chest')
            ? Math.max(1, effectiveWeaponTriggers(run, 'greedy-chest', weaponTrigOpts) / Math.max(1, effectivePassiveWeaponCount(run, 'greedy-chest')))
            : 1;
          const times = (scytheCount > 0 ? ITEM.harvestScythe.times : 1) * chestTrigMult;
          const preScytheChestDmg = scaleDmg(Math.round((card.chest ?? 15) * chestTrigMult), 'weapon');
          const chestDmg = scaleDmg(Math.round((card.chest ?? 15) * times), 'weapon');
          const chestCoins = awardCoins(Math.round(chestCoinsOf(card) * times));
          addWeaponMastery('greedy-chest', 1);
          if (chestBranch === 'A') {
            const replants = atLv(WEAPON_UPGRADES['greedy-chest'].evoAReplants, chestLv);
            for (let rk = 0; rk < replants; rk++) orchardReplants.push({ kind: 'greedy_chest' });
          } else if (chestBranch === 'B' || scytheCount > 0) {
            orchardReplants.push({ kind: 'greedy_chest' });
          }
          pushStep(
            {
              kind: 'mark',
              sourceRef: 'weapon:greedy-chest',
              sourceName: chestBranch === 'B' ? "King's Vault" : chestBranch === 'A' ? 'Mimic Vault' : 'Greedy Chest',
              icon: 'skoll/open-treasure-chest',
              accent: '#B45309',
              causeText:
                scytheCount > 0
                  ? `Opened the Chest with the Harvest Scythe for +${chestCoins.toLocaleString('en-US')} coins!`
                  : `Opened the Chest: +${chestDmg.toLocaleString('en-US')} damage & +${chestCoins.toLocaleString('en-US')} coins!`,
              badge: `+${chestDmg} · +${chestCoins}¢`,
              damageDelta: chestDmg,
              coinsDelta: chestCoins,
              affectedSlots: [s],
              vfx: 'coin',
              weaponVoiceId: 'greedy-chest',
              highlightAttr: 'coins',
              sound: 'coin',
            },
            scytheCount > 0
              ? { tell: { base: preScytheChestDmg, parts: [{ ref: 'relic:harvest-scythe', mult: ITEM.harvestScythe.times }] } }
              : undefined
          );
        }

        if (isEcho && card.orchardKind === 'bonsai') {
          orchardReplants.push({ kind: 'bonsai', stacks: card.orchardStacks ?? 0 });
        }
        if (!isEcho && card.orchardKind === 'bonsai') {
          const bonsaiBranch = getLabWeaponEvoBranch(run, 'bonsai-sapling');
          const bonsaiLv = getLabWeaponLevel(run, 'bonsai-sapling');
          const bonsaiCopies = Math.max(1, effectiveWeaponTriggers(run, 'bonsai-sapling', weaponTrigOpts));
          const ripeGoal = bonsaiBranch === 'A' ? 2 : 3;
          const stacks = card.orchardStacks ?? 0;
          if (stacks >= ripeGoal) {
            const times = scytheCount > 0 ? ITEM.harvestScythe.times : 1;
            const harvestBasePct =
              bonsaiBranch === 'B'
                ? atLv(WEAPON_UPGRADES['bonsai-sapling'].evoBHarvestPct, bonsaiLv)
                : bonsaiBranch === 'A'
                  ? atLv(WEAPON_UPGRADES['bonsai-sapling'].evoAHarvestPct, bonsaiLv)
                  : atLv(WEAPON_UPGRADES['bonsai-sapling'].harvestPct, bonsaiLv);
            const dmgBoost = Math.round(harvestBasePct * bonsaiCopies * times);
            const bonusC = bonsaiBranch === 'B' ? awardCoins(Math.round(atLv(WEAPON_UPGRADES['bonsai-sapling'].evoBCoins, bonsaiLv) * bonsaiCopies * times)) : 0;
            run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + dmgBoost;
            addWeaponMastery('bonsai-sapling', 1);
            if (bonsaiBranch === 'A' || scytheCount > 0) orchardReplants.push({ kind: 'bonsai' });
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:bonsai-sapling',
              sourceName: weaponStepName(run, 'bonsai-sapling'),
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: `Matched the grown tree${times > 1 ? ' with the Harvest Scythe' : ''}: +${dmgBoost}% damage all climb${bonusC > 0 ? ` & +${bonusC} coins` : ''}!`,
              badge: bonusC > 0 ? `+${dmgBoost}% · +${bonusC}¢` : `+${dmgBoost}% damage`,
              damageDelta: 0,
              coinsDelta: bonusC,
              affectedSlots: [s],
              vfx: 'starburst',
              weaponVoiceId: 'bonsai-sapling',
              highlightAttr: 'board',
              sound: 'grow',
            });
          } else {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:bonsai-sapling',
              sourceName: weaponStepName(run, 'bonsai-sapling'),
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: `The tree was still small (${stacks} of ${ripeGoal})!`,
              badge: `Too small ${stacks}/${ripeGoal}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'ring',
              weaponVoiceId: 'bonsai-sapling',
              highlightAttr: 'board',
              sound: 'price',
            });
          }
        }

        if (isEcho && card.orchardKind === 'piggy_nest') {
          orchardReplants.push({ kind: 'piggy_nest', stacks: card.orchardStacks ?? 0 });
        }
        if (!isEcho && card.orchardKind === 'piggy_nest') {
          const stacks = card.orchardStacks ?? 0;
          const currentRate = 5 + stacks * 3;
          const times = scytheCount > 0 ? ITEM.harvestScythe.times : 1;
          const smashCoins = awardCoins(Math.round(currentRate * 3 * times));
          if (scytheCount > 0) orchardReplants.push({ kind: 'piggy_nest' });
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:piggy-nest',
            sourceName: 'Piggy Nest',
            icon: 'trioevo/piggy-nest',
            accent: '#CA8A04',
            causeText: times > 1
              ? `Smashed Piggy Nest with the Harvest Scythe (+${smashCoins} coins)!`
              : `Smashed Piggy Nest for triple payout (+${smashCoins} coins)!`,
            badge: `SMASH +${smashCoins}¢!`,
            damageDelta: 0,
            coinsDelta: smashCoins,
            affectedSlots: [s],
            vfx: 'coin',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        }

        if (isEcho && card.orchardKind === 'chrysalis') {
          orchardReplants.push({ kind: 'chrysalis', stacks: card.orchardStacks ?? 0 });
        }
        if (!isEcho && card.orchardKind === 'chrysalis') {
          const stacks = card.orchardStacks ?? 0;
          if (stacks >= 3 && scytheCount > 0) {
            orchardReplants.push({ kind: 'chrysalis' });
          }
        }

        // Guard Orchard Eggs across ALL branches on forced Echoes so uncontrolled Echoes never delete base/:A Eggs or wipe :B stored damage!
        if (isEcho && (card.orchardKind === 'golden_egg' || card.goldenEgg)) {
          fight.goldenEggSlot = null;
          fight.goldenEggCardId = null;
          orchardReplants.push({ kind: 'golden_egg', stacks: card.orchardStacks ?? 0 });
        }
        if (!isEcho && (card.orchardKind === 'golden_egg' || card.goldenEgg)) {
          const gooseBranch = getLabWeaponEvoBranch(run, 'golden-goose');
          const gooseLv = getLabWeaponLevel(run, 'golden-goose');
          fight.goldenEggSlot = null;
          fight.goldenEggCardId = null;
          // Only Motherlode (:B) replants a new Egg; broken base/Evo A Egg stays broken for this floor (even with Harvest Scythe)!
          if (gooseBranch === 'B') orchardReplants.push({ kind: 'golden_egg' });
          if (gooseBranch === 'B' && (card.orchardStacks ?? 0) > 0) {
            // `orchardStacks` already scales with `gooseCopies` during storage so burst matches the stored readout 1:1!
            const storedRaw = (card.orchardStacks ?? 0) * atLv(WEAPON_UPGRADES['golden-goose'].evoBStoreDmg, gooseLv);
            const times = scytheCount > 0 ? ITEM.harvestScythe.times : 1;
            const preScytheReleaseDmg = scaleDmg(storedRaw, 'weapon');
            const releaseDmg = scaleDmg(storedRaw * times, 'weapon');
            pushStep(
              {
                kind: 'luck',
                sourceRef: 'weapon:golden-goose',
                sourceName: 'Golden Motherlode',
                icon: 'delapouite/golden-egg',
                accent: '#CA8A04',
                causeText:
                  scytheCount > 0
                    ? 'The Egg let out all it stored with the Harvest Scythe!'
                    : `The Egg let out all it stored: +${releaseDmg} damage!`,
                badge: `MOTHERLODE +${releaseDmg}`,
                damageDelta: releaseDmg,
                coinsDelta: 0,
                affectedSlots: [s],
                vfx: 'starburst',
                weaponVoiceId: 'golden-goose',
                highlightAttr: 'luck',
                sound: 'rainbow',
              },
              scytheCount > 0
                ? { tell: { base: preScytheReleaseDmg, parts: [{ ref: 'relic:harvest-scythe', mult: ITEM.harvestScythe.times }] } }
                : undefined
            );
          } else if (gooseBranch === 'B') {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:golden-goose',
              sourceName: 'Golden Motherlode',
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: 'Matched the fresh Egg — laid a new Egg on the board!',
              badge: 'New Egg!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'ring',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'grow',
            });
          } else {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:golden-goose',
              sourceName: weaponStepName(run, 'golden-goose'),
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: 'Matched the Golden Egg — it cracked for this floor!',
              badge: 'Egg broken!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'ring',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'price',
            });
          }
        }

        // Glass Card Manual Shatter via `deckEngine.ts:shatterGlassCard` (50% Wave-0-Only; 15-card floor reforge; never double-shatters!)
        if (!isEcho && card.material === 'glass' && !shatteredCardIds.has(card.id) && rng() < 0.5) {
          shatteredCardIds.add(card.id);
          let didShatter = true;
          if (card.deckCardId) {
            const shat = shatterGlassCard(deckState, card.deckCardId);
            deckState = shat.deckState;
            run.deck = deckState.deck;
            didShatter = shat.shattered;
          }
          if (didShatter) {
            pushStep({
              kind: 'board', sourceRef: 'card:glass', sourceName: 'Glass card', icon: 'lorc/shattered-glass', accent: '#0891B2',
              causeText: 'A Glass card broke. It is gone from your deck.', badge: 'It broke!', damageDelta: 0, coinsDelta: 0,
              affectedSlots: matchedSlots, vfx: 'sparkle', highlightAttr: 'board', sound: 'price',
            });
            const kg = relicCount(run, 'kintsugi-gold');
            if (kg > 0) {
              run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 25 * kg;
              pushStep({
                kind: 'board',
                sourceRef: 'relic:kintsugi-gold',
                sourceName: 'Kintsugi Gold',
                icon: 'lorc/shattered-glass',
                accent: '#CA8A04',
                causeText: `A Glass card broke: +${25 * kg}% damage all climb!`,
                badge: `+${25 * kg}% damage`,
                damageDelta: 0,
                coinsDelta: 0,
                affectedSlots: [s],
                vfx: 'sparkle',
                highlightAttr: 'board',
                sound: 'grow',
              });
            }
          }
        }
      }
    }

    // Grow ALL surviving untouched Orchard crops on safe manual Matches (doubled by Miracle Fertilizer!)
    if (!isEcho) {
      const fertilizedSlots: number[] = [];
      for (let i = 0; i < fight.board.length; i++) {
        if (matchedSlots.includes(i) || wave0ClearedSlots.has(i)) continue;
        const card = fight.board[i];
        if (!isSlotOrchard(card)) continue;

        if (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0) {
          if (fertilizerMult > 1) fertilizedSlots.push(i);
          const chestBranch = getLabWeaponEvoBranch(run, 'greedy-chest');
          const chestLv = getLabWeaponLevel(run, 'greedy-chest');
          const chestCopies = Math.max(1, effectiveWeaponTriggers(run, 'greedy-chest', weaponTrigOpts));
          const growDmgStep = atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLv) * chestCopies;
          const growCoinStep = atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLv) * chestCopies;
          const evoBDouble = Math.pow(2, fertilizerMult);
          const nextChest = chestBranch === 'B'
            ? (card.chest ?? growDmgStep) * evoBDouble
            : (card.chest ?? growDmgStep) + growDmgStep * fertilizerMult;
          const prevChestCoins = chestCoinsOf(card);
          const nextChestCoins = chestBranch === 'B'
            ? prevChestCoins * evoBDouble
            : prevChestCoins + growCoinStep * fertilizerMult;
          fight.board[i] = {
            ...card,
            chest: nextChest,
            chestCoins: nextChestCoins,
            orchardStacks: (card.orchardStacks ?? 0) + fertilizerMult,
          } as LabBoardCard;
        } else if (card.orchardKind === 'bonsai') {
          const bonsaiMax = getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3;
          const prevStacks = card.orchardStacks ?? 0;
          const nextStacks = Math.min(bonsaiMax, prevStacks + fertilizerMult);
          if (fertilizerMult > 1 && nextStacks > prevStacks) fertilizedSlots.push(i);
          fight.board[i] = { ...card, orchardStacks: nextStacks };
        } else if (card.orchardKind === 'chrysalis') {
          const prevStacks = card.orchardStacks ?? 0;
          const nextStacks = Math.min(3, prevStacks + fertilizerMult);
          if (fertilizerMult > 1 && nextStacks > prevStacks) fertilizedSlots.push(i);
          fight.board[i] = { ...card, orchardStacks: nextStacks };
        } else if (card.orchardKind === 'piggy_nest') {
          if (fertilizerMult > 1) fertilizedSlots.push(i);
          const stacks = card.orchardStacks ?? 0;
          const payout = awardCoins(5 + stacks * 3);
          fight.board[i] = { ...card, orchardStacks: stacks + fertilizerMult };
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:piggy-nest',
            sourceName: 'Piggy Nest',
            icon: 'trioevo/piggy-nest',
            accent: '#CA8A04',
            causeText: `Protected Piggy Nest paid +${payout} coins & grew!`,
            badge: `+${payout}¢`,
            damageDelta: 0,
            coinsDelta: payout,
            affectedSlots: [i],
            vfx: 'coin',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        } else if (card.orchardKind === 'golden_egg' || card.goldenEgg) {
          if (fertilizerMult > 1) fertilizedSlots.push(i);
          const gooseCopies = Math.max(1, effectiveWeaponTriggers(run, 'golden-goose', weaponTrigOpts));
          const gooseBranch = getLabWeaponEvoBranch(run, 'golden-goose');
          const gooseLv = getLabWeaponLevel(run, 'golden-goose');
          const stackAdd = gooseBranch === 'B' ? fertilizerMult * gooseCopies : fertilizerMult;
          const nextStacks = (card.orchardStacks ?? 0) + stackAdd;
          fight.board[i] = { ...card, orchardStacks: nextStacks };
          addWeaponMastery('golden-goose', 1);
          if (gooseBranch === 'B') {
            const storePerStack = atLv(WEAPON_UPGRADES['golden-goose'].evoBStoreDmg, gooseLv);
            const stored = nextStacks * storePerStack;
            pushStep({
              kind: 'luck',
              sourceRef: 'weapon:golden-goose',
              sourceName: weaponStepName(run, 'golden-goose'),
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `Egg stored +${storePerStack * stackAdd} damage (+${stored} ready to burst)!`,
              badge: `EGG +${stored}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [i],
              vfx: 'sparkle',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'grow',
            });
          } else {
            // Defer Holo/Gold hatch + damage step to Phase C (past Wave-0 secondary clears & Phase-B AoE!) so own AoE never wipes freshly hatched cards!
            pendingGoldenGooseHatches.push({
              copies: gooseCopies * fertilizerMult,
              branch: gooseBranch,
              eggSlot: i,
              lv: gooseLv,
            });
          }
        }
      }
      if (fertilizedSlots.length > 0) {
        pushStep({
          kind: 'board',
          sourceRef: 'relic:miracle-fertilizer',
          sourceName: 'Miracle Fertilizer',
          icon: 'lorc/vine-leaf',
          accent: '#16A34A',
          causeText: 'Growing cards grew twice as fast!',
          badge: 'Grow ×2!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: fertilizedSlots,
          vfx: 'sparkle',
          highlightAttr: 'board',
          sound: 'grow',
        });
      }
    }

    // Piñata Evo B (Powder Keg): matching 2+ Piñatas pops both & wipes the whole board!
    if (getLabWeaponEvoBranch(run, 'pinata') === 'B' && liveCards.filter(c => Boolean(c.bounty)).length >= 2) {
      waveQueue.push({
        kind: 'wipe',
        originSlot: matchedSlots[0],
        overchargeMult: 1,
        hopDepth: 0,
        provenance: 'pinata-powder-keg',
        sourceRefOverride: 'weapon:pinata',
        sourceNameOverride: 'Powder Keg Wipe!',
      });
    }

    // ── Magnet Marks, New Marks Relics, Links Snap, Spatial Board Weapons & Holo Converters ────
    if (matchedMarkedSlots.length > 0 && hasLabWeapon(run, 'magnet')) {
      const magCopies = effectiveWeaponTriggers(run, 'magnet', weaponTrigOpts);
      const magBranch = getLabWeaponEvoBranch(run, 'magnet');
      const magLv = getLabWeaponLevel(run, 'magnet');
      const perMark = magBranch === 'B'
        ? atLv(WEAPON_UPGRADES.magnet.evoBMarkDmg, magLv)
        : atLv(WEAPON_UPGRADES.magnet.markDmg, magLv);
      const mDmg = scaleDmg(perMark * matchedMarkedSlots.length * magCopies, 'weapon');
      addWeaponMastery('magnet', matchedMarkedSlots.length);
      const evoBEchoAdd =
        magBranch === 'B' && depth < maxEchoDepth
          ? atLv(WEAPON_UPGRADES.magnet.evoBEchoPct, magLv) * matchedMarkedSlots.length * magCopies
          : 0;
      if (magBranch === 'A') {
        // Shared contract: Lodestone Beam fires a Laser along EACH matched Mark's own row (`forcedCol: false`)!
        for (const ms of matchedMarkedSlots) {
          grantFreeLasers(magCopies, 'weapon:magnet', 'Lodestone Beam', {
            originSlot: ms,
            forcedCol: false,
          });
        }
      } else if (magBranch === 'B' && evoBEchoAdd > 0) {
        addBonusEchoPct(evoBEchoAdd, 'weapon:magnet');
      }
      pushStep({
        kind: 'mark',
        sourceRef: 'weapon:magnet',
        sourceName: magBranch === 'B' ? 'Polar Pull' : magBranch === 'A' ? 'Lodestone Beam' : 'Magnet',
        icon: 'lorc/magnet',
        accent: '#BE123C',
        causeText: `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'}: +${mDmg} damage${evoBEchoAdd > 0 ? ` & +${evoBEchoAdd}% Echo` : ''}!`,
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

    // New Blueprint Marks Relics (`mark-spread`, `bounty-mint`, `marked-column`, `target-surge`, `lightning-rod`, `chain-bounty`)
    if (matchedMarkedSlots.length > 0) {
      const msCnt = relicCount(run, 'mark-spread');
      if (msCnt > 0) {
        // Deferred to Phase E so Ink Blotter emits its step with the real newly Marked slots (never on KO/saturated boards!).
        pendingMarkSpreadCount += 2 * msCnt;
      }

      const bmCnt = relicCount(run, 'bounty-mint');
      if (bmCnt > 0) {
        const bmCoins = awardCoins(6 * matchedMarkedSlots.length * bmCnt);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:bounty-mint',
          sourceName: 'Bounty Tag',
          icon: 'delapouite/wanted-reward',
          accent: '#B45309',
          causeText: `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'}: +${bmCoins} coins!`,
          badge: `+${bmCoins}¢`,
          damageDelta: 0,
          coinsDelta: bmCoins,
          affectedSlots: matchedMarkedSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      if (relicCount(run, 'marked-column') > 0 && !pureOpticsLocked) {
        const distinctCols = new Set<number>();
        for (const ms of matchedMarkedSlots) {
          const cIdx = ms % LAB_GRID_COLS;
          if (!distinctCols.has(cIdx)) {
            distinctCols.add(cIdx);
            waveQueue.push({
              kind: 'blast',
              originSlot: ms,
              forcedCol: true,
              overchargeMult: 1,
              hopDepth: 0,
              provenance: 'marked-column',
              sourceRefOverride: 'relic:marked-column',
              sourceNameOverride: 'Marked Column',
            });
          }
        }
      }

      const tsCnt = relicCount(run, 'target-surge');
      if (tsCnt > 0 && matchedMarkedSlots.length >= 2) {
        run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 10 * tsCnt;
        pushStep({
          kind: 'mark',
          sourceRef: 'relic:target-surge',
          sourceName: 'Bullseye Tally',
          icon: 'lorc/archery-target',
          accent: '#BE123C',
          causeText: `Matched ${matchedMarkedSlots.length} Marks: +${10 * tsCnt}% damage all climb!`,
          badge: `+${10 * tsCnt}% damage`,
          say: `+${10 * tsCnt}% damage`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'starburst',
          highlightAttr: 'marks',
          sound: 'grow',
        });
      }

      const lrCnt = relicCount(run, 'lightning-rod');
      if (lrCnt > 0) {
        run.attrs.boltCharge += 3 * lrCnt;
        const boardBolts = t.shapeActive
          ? Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => isVisibleBoltCard(fight.board[i])
            )
          : [];
        // Linear scaling: boltCharge already grew by `3 * lrCnt` (no quadratic `lrCnt²`!)
        const perBolt = Math.max(3, run.attrs.boltCharge) * allBoltDamageMult;
        const lrDmg = boardBolts.length > 0 ? scaleDmg(boardBolts.length * perBolt, 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:lightning-rod',
          sourceName: 'Lightning Rod',
          icon: 'lorc/lightning-helix',
          accent: '#CA8A04',
          causeText: boardBolts.length > 0
            ? `Matched a Mark: zapped ${boardBolts.length} bolt card${boardBolts.length === 1 ? '' : 's'} for +${lrDmg} damage & +${3 * lrCnt} Bolt damage!`
            : `Matched a Mark: +${3 * lrCnt} Bolt damage!`,
          badge: lrDmg > 0 ? `ZAP +${lrDmg}` : `+${3 * lrCnt}⚡`,
          ...(lrDmg > 0 ? {} : { say: `+${3 * lrCnt} Bolt` }),
          damageDelta: lrDmg,
          coinsDelta: 0,
          affectedSlots: boardBolts.length > 0 ? boardBolts : matchedMarkedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'ricochet',
        }, tellBolt(lrDmg));
      }

      const cbCnt = relicCount(run, 'chain-bounty');
      if (cbCnt > 0 && matchedMarkedSlots.length >= 2) {
        const otherMarks = Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !matchedSlots.includes(i) && !wave0ClearedSlots.has(i) && isLabCardMarked(fight.board[i]) && !isSlotAoEImmune(fight.board[i], false)
        );
        let cbGold = 0;
        let cbRaw = 0;
        for (const om of otherMarks) {
          const res = clearSlotByWave0Secondary(om);
          cbGold += res.gold;
          cbRaw += 45 * cbCnt * res.glassX;
        }
        tryCollectHiddenChest(otherMarks);
        const cbDmg = cbRaw > 0 ? scaleDmg(cbRaw, 'relic') : 0;
        const cbCoins = cbGold > 0 ? awardCoins(cbGold) : 0;
        if (!isEcho) grantExtraEchoes(cbCnt, 'relic:chain-bounty');
        const echoNote = !isEcho ? ' & free Echo' : '';
        if (cbDmg > 0 || cbCoins > 0 || !isEcho) {
          pushStep({
            kind: 'mark',
            sourceRef: 'relic:chain-bounty',
            sourceName: 'Mark Detonator',
            icon: 'lorc/target-dummy',
            accent: '#BE123C',
            causeText: otherMarks.length > 0
              ? `Matched ${matchedMarkedSlots.length} Marks: popped ${otherMarks.length} more Mark${otherMarks.length === 1 ? '' : 's'} for +${cbDmg} damage${echoNote}!`
              : `Matched ${matchedMarkedSlots.length} Marks: free Echo!`,
            badge: cbDmg > 0 ? (!isEcho ? `+${cbDmg} · Echo!` : `+${cbDmg}`) : 'Free Echo!',
            ...(cbDmg > 0 ? {} : { say: 'Free Echo!' }),
            damageDelta: cbDmg,
            coinsDelta: cbCoins,
            affectedSlots: otherMarks.length > 0 ? otherMarks : matchedMarkedSlots,
            vfx: 'explosion',
            highlightAttr: 'marks',
            sound: 'blast',
          });
        }
      }
    }

    // Snap Connected Links (1-hop base/Evo B; 2-hop ONLY on Evo A Neural Web; honors effectiveWeaponTriggers `#18 C2` & Wave-0 secondary clear `#18 B3/B4`!)
    const linkBranch = hasLabWeapon(run, 'link-stone') ? getLabWeaponEvoBranch(run, 'link-stone') : null;
    const linkHops = linkBranch === 'A' ? 2 : 1;
    const snapped = snapConnectedComponents(fight.connections, matchedSlots, linkHops);
    if (snapped.snappedEdgeCount > 0) {
      fight.connections = snapped.remaining;
      fight.linksSnappedThisFight += snapped.snappedEdgeCount;
      run.stats.totalLinksSnapped += snapped.snappedEdgeCount;
      const linkSnapTriggers = hasLabWeapon(run, 'link-stone')
        ? Math.max(1, effectiveWeaponTriggers(run, 'link-stone', weaponTrigOpts))
        : 1;
      const linkLv = hasLabWeapon(run, 'link-stone') ? getLabWeaponLevel(run, 'link-stone') : 1;
      const linkBaseDmg = linkBranch === 'B'
        ? atLv(WEAPON_UPGRADES['link-stone'].evoBPopDmg, linkLv)
        : linkBranch === 'A'
          ? atLv(WEAPON_UPGRADES['link-stone'].evoAChainDmg, linkLv)
          : atLv(WEAPON_UPGRADES['link-stone'].popDmg, linkLv);
      const perLink = linkBaseDmg * linkSnapTriggers;
      let linkGold = 0;
      let linkGlassBonus = 0;
      for (const es of snapped.extraSlots) {
        const res = clearSlotByWave0Secondary(es);
        linkGold += res.gold;
        if (res.glassX > 1) linkGlassBonus += perLink;
      }
      const linkDmg = scaleDmg(Math.max(1, snapped.snappedEdgeCount) * perLink + linkGlassBonus, 'weapon');
      const linkCoins = linkGold > 0 ? awardCoins(linkGold) : 0;
      tryCollectHiddenChest(snapped.extraSlots);
      pushStep({
        kind: 'link',
        sourceRef: hasLabWeapon(run, 'link-stone') ? 'weapon:link-stone' : 'card:links',
        sourceName: hasLabWeapon(run, 'link-stone') ? weaponStepName(run, 'link-stone') : 'Link Snap',
        icon: 'lorc/linked-rings',
        accent: '#0D9488',
        causeText: `${snapped.snappedEdgeCount} Link${snapped.snappedEdgeCount === 1 ? '' : 's'} popped!`,
        badge: `+${linkDmg} damage${linkCoins > 0 ? ` · +${linkCoins}¢` : ''}`,
        damageDelta: linkDmg,
        coinsDelta: linkCoins,
        affectedSlots: [...matchedSlots, ...snapped.extraSlots],
        vfx: 'zap',
        weaponVoiceId: 'connector',
        highlightAttr: 'links',
        sound: 'link',
      });

      // Live Wire (`web-conductor`): Pop a Link -> +75% damage on that Match (in wholeChainBaseMult) & fires a free Bounce!
      if (relicCount(run, 'web-conductor') > 0) {
        grantFreeRicochets(1, 'relic:web-conductor', 'Live Wire');
        pushStep({
          kind: 'ricochet',
          sourceRef: 'relic:web-conductor',
          sourceName: 'Live Wire',
          icon: 'lorc/cobweb',
          accent: '#0F766E',
          causeText: 'Popped a Link: +75% Match damage & a free Bounce!',
          badge: '+75% · Free Bounce!',
          say: 'Free Bounce!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: snapped.extraSlots.length > 0 ? snapped.extraSlots : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'ricochet',
          sound: 'free',
        });
      }

      const vt = relicCount(run, 'volatile-tethers');
      if (vt > 0 && snapped.snappedEdgeCount >= 2 && !isEcho) {
        grantExtraEchoes(vt, 'relic:volatile-tethers');
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:volatile-tethers',
          sourceName: 'Volatile Tethers',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `${snapped.snappedEdgeCount} Links popped: ${vt === 1 ? 'a free Echo' : `${vt} free Echoes`}!`,
          badge: vt === 1 ? 'Free Echo!' : `${vt} Echoes!`,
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
      if (lmend > 0 && snapped.snappedEdgeCount >= 2) {
        applyLabHeal(lmend, 'relic:link-mender', 'Link Mender', 'lorc/chained-heart', '#0F766E', matchedSlots);
      }
    }

    // Neat Freak (Lv 1..5 upgraded!)
    const neatCopies = effectiveWeaponTriggers(run, 'neat-freak', weaponTrigOpts);
    if (neatCopies > 0 && touching3) {
      const neatBranch = getLabWeaponEvoBranch(run, 'neat-freak');
      const neatLv = getLabWeaponLevel(run, 'neat-freak');
      const perTouch = neatBranch === 'B'
        ? atLv(WEAPON_UPGRADES['neat-freak'].evoBTouchDmg, neatLv)
        : neatBranch === 'A'
          ? atLv(WEAPON_UPGRADES['neat-freak'].evoATouchDmg, neatLv)
          : atLv(WEAPON_UPGRADES['neat-freak'].touchDmg, neatLv);
      const nDmg = scaleDmg(perTouch * neatCopies, 'weapon');
      const spotAdd = neatBranch === 'A' ? atLv(WEAPON_UPGRADES['neat-freak'].evoASpotPower, neatLv) * neatCopies : 0;
      if (spotAdd > 0) {
        for (const s of matchedSlots) addSlotPower(s, spotAdd);
      }
      addWeaponMastery('neat-freak', 1);
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: weaponStepName(run, 'neat-freak'),
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: spotAdd > 0
          ? `Your 3 cards touch: +${nDmg} damage & +${spotAdd} on those 3 spots!`
          : `Your 3 cards touch: +${nDmg} damage!`,
        badge: `+${nDmg} damage`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'board',
        sound: 'anvil',
      });
    }

    // Mirror Shard (Lv 1..5 upgraded!)
    const mirrorCopies = effectiveWeaponTriggers(run, 'mirror-shard', weaponTrigOpts);
    if (mirrorCopies > 0 && fight.lastMatchedSlots.length > 0) {
      const prevSet = new Set(fight.lastMatchedSlots);
      const reused = matchedSlots.filter(s => prevSet.has(s));
      if (reused.length > 0) {
        const mBranch = getLabWeaponEvoBranch(run, 'mirror-shard');
        const mLv = getLabWeaponLevel(run, 'mirror-shard');
        const targets = new Set<number>();
        for (const s of reused) {
          if (mBranch === 'A') {
            for (const rs of rowSlotsOf(s, fight.board.length)) targets.add(rs);
          } else {
            targets.add(s);
          }
        }
        const targetArr = [...targets];
        const perSpot = mBranch === 'B'
          ? atLv(WEAPON_UPGRADES['mirror-shard'].evoBSpotPower, mLv)
          : mBranch === 'A'
            ? atLv(WEAPON_UPGRADES['mirror-shard'].evoARowPower, mLv)
            : atLv(WEAPON_UPGRADES['mirror-shard'].spotPower, mLv);
        const addAmt = perSpot * mirrorCopies;
        for (const tSlot of targetArr) addSlotPower(tSlot, addAmt);
        const whereText = mBranch === 'A'
          ? `on ${targetArr.length} row spots`
          : targetArr.length === 1
            ? 'on that spot'
            : `on ${targetArr.length} spots`;
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: weaponStepName(run, 'mirror-shard'),
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: `Same spot again: +${addAmt} damage ${whereText} all climb!`,
          badge: `${targetArr.length === 1 ? 'Spot' : 'Spots'} +${addAmt}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targetArr,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'grow',
        });
      }
    }

    // Bingo Card (Folded Relic — Orchard-immune!)
    const bingoCount = ownedGearCount(run, 'bingo-card');
    if (bingoCount > 0) {
      const boardLen = fight.board.length;
      const stamped = new Set<number>((fight.bingoStampedSlots ?? []).filter(s => s >= 0 && s < boardLen));
      for (const s of matchedSlots) {
        if (s >= 0 && s < boardLen) stamped.add(s);
      }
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
          const d1 = [r * 3, (r + 1) * 3 + 1, (r + 2) * 3 + 2];
          if (d1.every(s => s < boardLen)) lines.push(d1);
          const d2 = [r * 3 + 2, (r + 1) * 3 + 1, (r + 2) * 3];
          if (d2.every(s => s < boardLen)) lines.push(d2);
        }
      }
      const completedLines = lines.filter(line => line.every(s => stamped.has(s)));
      if (completedLines.length > 0) {
        let totalBingoRaw = 0;
        let bingoGold = 0;
        const allLineSlots = new Set<number>();
        for (const line of completedLines) {
          const nextBingoCount = (run.attrs.bingoCount ?? 0) + 1;
          run.attrs.bingoCount = nextBingoCount;
          fight.bingoCount = nextBingoCount;
          const idxNum = nextBingoCount - 1;
          totalBingoRaw += (30 + 10 * idxNum) * bingoCount;
          for (const s of line) {
            allLineSlots.add(s);
            stamped.delete(s);
          }
        }
        for (const s of allLineSlots) {
          if (!matchedSlots.includes(s)) {
            const res = clearSlotByWave0Secondary(s);
            bingoGold += res.gold;
          }
        }
        const affected = [...allLineSlots];
        tryCollectHiddenChest(affected);
        const totalBingoDmg = scaleDmg(totalBingoRaw, 'relic');
        const bingoCoins = bingoGold > 0 ? awardCoins(bingoGold) : 0;
        pushStep({
          kind: 'board',
          sourceRef: 'relic:bingo-card',
          sourceName: 'Bingo Card',
          icon: 'delapouite/bingo',
          accent: '#EA580C',
          causeText: `BINGO #${fight.bingoCount}! Cleared ${completedLines.length === 1 ? 'a line' : `${completedLines.length} lines`} for +${totalBingoDmg} damage!`,
          badge: `BINGO! +${totalBingoDmg}${bingoCoins > 0 ? ` · +${bingoCoins}¢` : ''}`,
          damageDelta: totalBingoDmg,
          coinsDelta: bingoCoins,
          affectedSlots: affected,
          vfx: 'explosion',
          weaponVoiceId: 'bingo-card',
          highlightAttr: 'board',
          sound: 'blast',
        });
      }
      fight.bingoStampedSlots = [...stamped];
    }

    // Bowling Ball (Orchard-immune; Lv 1..5 upgraded!)
    const bowlCopies = effectiveWeaponTriggers(run, 'bowling-ball', weaponTrigOpts);
    if (bowlCopies > 0) {
      const bowlBranch = getLabWeaponEvoBranch(run, 'bowling-ball');
      const bowlLv = getLabWeaponLevel(run, 'bowling-ball');
      const bowlSpotAdd = atLv(WEAPON_UPGRADES['bowling-ball'].evoASpotPower, bowlLv) * bowlCopies;
      const bowlLineMult = bowlBranch === 'B'
        ? atLv(WEAPON_UPGRADES['bowling-ball'].evoBClearMult, bowlLv)
        : atLv(WEAPON_UPGRADES['bowling-ball'].lineClearMult, bowlLv);
      const boardLen = fight.board.length;
      const mRows = matchedSlots.map(s => Math.floor(s / LAB_GRID_COLS));
      const mCols = matchedSlots.map(s => s % LAB_GRID_COLS);
      const allRow = mRows[0] === mRows[1] && mRows[1] === mRows[2];
      const allCol = mCols[0] === mCols[1] && mCols[1] === mCols[2];
      if (allRow || allCol) {
        const line = allRow ? rowSlotsOf(matchedSlots[0], boardLen) : colSlotsOf(matchedSlots[0], boardLen);
        let strikeGold = 0;
        for (const s of line) {
          if (!matchedSlots.includes(s)) {
            const res = clearSlotByWave0Secondary(s);
            strikeGold += res.gold;
          }
          if (bowlBranch === 'A') addSlotPower(s, bowlSpotAdd);
        }
        tryCollectHiddenChest(line);
        const rawStrikeBase = atLv(WEAPON_UPGRADES['bowling-ball'].line3Dmg, bowlLv) * (bowlBranch === 'B' ? atLv(WEAPON_UPGRADES['bowling-ball'].evoBClearMult, bowlLv) : 1);
        const strikeBase = Math.max(rawStrikeBase, Math.round(line.length * 14 * bowlLineMult) + 10);
        const strikeDmg = scaleDmg(Math.round(strikeBase * bowlCopies), 'weapon');
        const strikeCoins = strikeGold > 0 ? awardCoins(strikeGold) : 0;
        addWeaponMastery('bowling-ball', 1);
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:bowling-ball',
          sourceName: weaponStepName(run, 'bowling-ball'),
          icon: 'delapouite/bowling-strike',
          accent: '#B91C1C',
          causeText: `3-in-a-line Strike for +${strikeDmg} damage${bowlBranch === 'A' ? ` & +${bowlSpotAdd} on each spot` : ''}!`,
          badge: `STRIKE! +${strikeDmg}${strikeCoins > 0 ? ` · +${strikeCoins}¢` : ''}`,
          damageDelta: strikeDmg,
          coinsDelta: strikeCoins,
          affectedSlots: line,
          vfx: 'explosion',
          weaponVoiceId: 'bowling-ball',
          highlightAttr: 'board',
          sound: 'blast',
        });
      } else {
        const sharedRow = mRows[0] === mRows[1] ? mRows[0] : mRows[1] === mRows[2] ? mRows[1] : mRows[0] === mRows[2] ? mRows[0] : -1;
        const sharedCol = mCols[0] === mCols[1] ? mCols[0] : mCols[1] === mCols[2] ? mCols[1] : mCols[0] === mCols[2] ? mCols[0] : -1;
        const rowLine = sharedRow >= 0 ? rowSlotsOf(sharedRow * LAB_GRID_COLS, boardLen) : [];
        const colLine = sharedCol >= 0 ? colSlotsOf(sharedCol, boardLen) : [];
        const bowlLine = colLine.length >= rowLine.length ? colLine : rowLine;
        if (bowlLine.length > 0) {
          let bowlGold = 0;
          for (const s of bowlLine) {
            if (!matchedSlots.includes(s)) {
              const res = clearSlotByWave0Secondary(s);
              bowlGold += res.gold;
            }
            if (bowlBranch === 'A') addSlotPower(s, bowlSpotAdd);
          }
          tryCollectHiddenChest(bowlLine);
          const bowlDmg = scaleDmg(Math.round(bowlLine.length * 14 * bowlLineMult * bowlCopies), 'weapon');
          const bowlCoins = bowlGold > 0 ? awardCoins(bowlGold) : 0;
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:bowling-ball',
            sourceName: weaponStepName(run, 'bowling-ball'),
            icon: 'delapouite/bowling-strike',
            accent: '#B91C1C',
            causeText: `Bowled ${bowlLine.length} cards in line for +${bowlDmg} damage${bowlBranch === 'A' ? ` & +${bowlSpotAdd} on each spot` : ''}!`,
            badge: `BOWL +${bowlDmg}${bowlCoins > 0 ? ` · +${bowlCoins}¢` : ''}`,
            damageDelta: bowlDmg,
            coinsDelta: bowlCoins,
            affectedSlots: bowlLine,
            vfx: 'ring',
            weaponVoiceId: 'bowling-ball',
            highlightAttr: 'board',
            sound: 'drum',
          });
        }
      }
    }

    // Card Lasso (Lv 1..5 upgraded!)
    const lassoCopies = effectiveWeaponTriggers(run, 'card-lasso', weaponTrigOpts);
    if (lassoCopies > 0) {
      const lassoBranch = getLabWeaponEvoBranch(run, 'card-lasso');
      const lassoLv = getLabWeaponLevel(run, 'card-lasso');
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
          if (idx < fight.board.length && !matchedSet.has(idx)) trapped.push(idx);
        }
      }
      if (trapped.length > 0) {
        const pwrAdd = lassoBranch === 'A' ? atLv(WEAPON_UPGRADES['card-lasso'].evoAMatchBonus, lassoLv) * lassoCopies : 0;
        if (pwrAdd > 0) {
          // Defer card bonus stamping to Phase C so Phase-B AoE never wipes newly powered trapped cards!
          pendingCardLassoA.push({ slots: [...trapped], pwrAdd });
        }
        const perCaught = lassoBranch === 'B'
          ? atLv(WEAPON_UPGRADES['card-lasso'].evoBCaughtDmg, lassoLv)
          : lassoBranch === 'A'
            ? atLv(WEAPON_UPGRADES['card-lasso'].evoACaughtDmg, lassoLv)
            : atLv(WEAPON_UPGRADES['card-lasso'].caughtDmg, lassoLv);
        const lassoDmg = scaleDmg(trapped.length * perCaught * lassoCopies, 'weapon');
        addWeaponMastery('card-lasso', trapped.length);
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:card-lasso',
          sourceName: weaponStepName(run, 'card-lasso'),
          icon: 'delapouite/lasso',
          accent: '#B45309',
          causeText: `Lassoed ${trapped.length} card${trapped.length === 1 ? '' : 's'}: +${lassoDmg} damage!`,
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

    // Twin Seed (Orchard-immune; Lv 1..5 upgraded!)
    const twinCopies = effectiveWeaponTriggers(run, 'twin-seed', weaponTrigOpts);
    if (twinCopies > 0) {
      const twinBranch = getLabWeaponEvoBranch(run, 'twin-seed');
      const twinLv = getLabWeaponLevel(run, 'twin-seed');
      const matchedSet = new Set(matchedSlots);
      const poppedTwins: number[] = [];
      let incidental2tPops = 0;
      const is2tBoard = fight.activeAttributes.length <= 2;
      const cardsMatchActive = (a: LabCard, b: LabCard) =>
        fight.activeAttributes.every(attr => a[attr] === b[attr]);
      for (let k = 0; k < liveCards.length; k++) {
        const mc = liveCards[k];
        if (mc.isWild || hasLabWildMask(mc)) continue;
        // Prefer explicit `twinOf` clones first (verifying active-trait match + shared twin group), then incidental twins (capped to 1 on 2T)
        let foundIdx = fight.board.findIndex(
          (bc, idx) =>
            !matchedSet.has(idx) &&
            !wave0ClearedSlots.has(idx) &&
            !poppedTwins.includes(idx) &&
            !isSlotAoEImmune(bc, false) &&
            !isTwinHazard(bc) &&
            !bc.isWild &&
            !hasLabWildMask(bc) &&
            cardsMatchActive(bc, mc) &&
            (bc.twinOf === mc.id || mc.twinOf === bc.id || Boolean(bc.twinOf && bc.twinOf === mc.twinOf))
        );
        if (foundIdx < 0 && (!is2tBoard || incidental2tPops < 1)) {
          foundIdx = fight.board.findIndex(
            (bc, idx) =>
              !matchedSet.has(idx) &&
              !wave0ClearedSlots.has(idx) &&
              !poppedTwins.includes(idx) &&
              !isSlotAoEImmune(bc, false) &&
              !isTwinHazard(bc) &&
              !bc.isWild &&
              !hasLabWildMask(bc) &&
              cardsMatchActive(bc, mc)
          );
          if (foundIdx >= 0 && is2tBoard) incidental2tPops += 1;
        }
        if (foundIdx >= 0) poppedTwins.push(foundIdx);
      }
      if (poppedTwins.length > 0) {
        let twinGold = 0;
        for (const ps of poppedTwins) {
          const res = clearSlotByWave0Secondary(ps);
          twinGold += res.gold;
        }
        tryCollectHiddenChest(poppedTwins);
        const perTwin = twinBranch === 'B'
          ? atLv(WEAPON_UPGRADES['twin-seed'].evoBTwinDmg, twinLv)
          : twinBranch === 'A'
            ? atLv(WEAPON_UPGRADES['twin-seed'].evoATwinDmg, twinLv)
            : atLv(WEAPON_UPGRADES['twin-seed'].twinDmg, twinLv);
        const twinDmg = scaleDmg(poppedTwins.length * perTwin * twinCopies, 'weapon');
        const twinCoins = twinGold > 0 ? awardCoins(twinGold) : 0;
        addWeaponMastery('twin-seed', poppedTwins.length);
        const twinEchoAdd =
          twinBranch === 'A' && depth < maxEchoDepth
            ? atLv(WEAPON_UPGRADES['twin-seed'].evoAEchoPct, twinLv) * poppedTwins.length * twinCopies
            : 0;
        if (twinEchoAdd > 0) addBonusEchoPct(twinEchoAdd, 'weapon:twin-seed');
        pushStep({
          kind: 'echo',
          sourceRef: 'weapon:twin-seed',
          sourceName: weaponStepName(run, 'twin-seed'),
          icon: LAB_WEAPON_MAP.get('twin-seed')?.icon ?? 'delapouite/gemini',
          accent: '#0D9488',
          causeText: twinEchoAdd > 0
            ? `Popped ${poppedTwins.length} Twin${poppedTwins.length === 1 ? '' : 's'} for +${twinDmg} damage & +${twinEchoAdd}% Echo!`
            : `Popped ${poppedTwins.length} Twin${poppedTwins.length === 1 ? '' : 's'} for +${twinDmg} damage!`,
          badge: `TWIN +${twinDmg}${twinEchoAdd > 0 ? ` · +${twinEchoAdd}% Echo` : ''}${twinCoins > 0 ? ` · +${twinCoins}¢` : ''}`,
          damageDelta: twinDmg,
          coinsDelta: twinCoins,
          affectedSlots: poppedTwins,
          vfx: 'sparkle',
          weaponVoiceId: 'twin-seed',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }
    }

    // Holo Converters (Holo Fuse & Holo Mint — `#18 D2` fixed: both work on Echoes!)
    if (holoCount > 0) {
      const hf = relicCount(run, 'holo-fuse');
      if (hf > 0 && !pureOpticsLocked) {
        const holoOriginIdx = liveCards.findIndex(c => c.holo);
        const holoOriginSlot = holoOriginIdx >= 0 ? matchedSlots[holoOriginIdx] : matchedSlots[0];
        grantFreeBlasts(hf, 'relic:holo-fuse', 'Holo Fuse', holoOriginSlot);
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:holo-fuse',
          sourceName: 'Holo Fuse',
          icon: 'lorc/comet-spark',
          accent: '#0369A1',
          causeText: `Matched a Holo card: ${hf} free Blast${hf === 1 ? '' : 's'}!`,
          badge: hf === 1 ? 'Free Blast!' : `${hf} Blasts!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'free',
        });
      }
      const hm = relicCount(run, 'holo-mint');
      if (hm > 0) {
        const c = awardCoins(10 * hm);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:holo-mint',
          sourceName: 'Holo Mint',
          icon: 'lorc/gems',
          accent: '#0284C7',
          causeText: `Matched a Holo card: +${c} coins!`,
          badge: `+${c}¢`,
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

    // Hydraulic Press / Scrap Press (Trash Compactor Evo A: Board Wipe every 3rd or 2nd Match at Lv 4–5!)
    if (
      !isEcho &&
      getLabWeaponEvoBranch(run, 'trash-compactor') === 'A' &&
      fight.matches % atLv(WEAPON_UPGRADES['trash-compactor'].evoAWipeEvery, getLabWeaponLevel(run, 'trash-compactor')) === 0
    ) {
      waveQueue.push({
        kind: 'wipe',
        originSlot: matchedSlots[0],
        overchargeMult: 1,
        hopDepth: 0,
        provenance: 'scrap-press',
        sourceRefOverride: 'weapon:trash-compactor',
        sourceNameOverride: 'Scrap Press',
      });
    }

    // ── Promoted Cross-Synergy Relics (All 30 former Cross-Unions now standalone Relics!) ─
    if (relicCount(run, 'union-solar-refinery') > 0 && !executedUnionsThisSet.has('union-solar-refinery')) {
      executedUnionsThisSet.add('union-solar-refinery');
      if (!pureOpticsLocked) pendingSolarRefineryOils += 1;
    }
    if (relicCount(run, 'union-chain-crater') > 0 && !executedUnionsThisSet.has('union-chain-crater')) {
      executedUnionsThisSet.add('union-chain-crater');
      if (!pureOpticsLocked) pendingChainCraterMines += 1;
    }
    if (!isEcho && relicCount(run, 'union-gilded-dragon') > 0 && !executedUnionsThisSet.has('union-gilded-dragon')) {
      executedUnionsThisSet.add('union-gilded-dragon');
      pendingGildedDragonHolos += 2;
      const dragonDmg = scaleDmg(35, 'relic');
      pushStep({
        kind: 'luck',
        sourceRef: 'relic:union-gilded-dragon',
        sourceName: 'Gilded Dragon',
        icon: 'delapouite/golden-egg',
        accent: '#CA8A04',
        causeText: `+${dragonDmg} damage!`,
        badge: `DRAGON +${dragonDmg}`,
        damageDelta: dragonDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'holo',
        sound: 'coin',
      });
    }
    if (!isEcho && relicCount(run, 'union-accordion-grid') > 0 && !executedUnionsThisSet.has('union-accordion-grid')) {
      executedUnionsThisSet.add('union-accordion-grid');
      const accDmg = scaleDmg(40, 'relic');
      for (const s of matchedSlots) addSlotPower(s, 4);
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-accordion-grid',
        sourceName: 'Accordion Grid',
        icon: 'lorc/gear-hammer',
        accent: '#475569',
        causeText: `+${accDmg} damage & +4 on your 3 spots!`,
        badge: `CRUSH +${accDmg}`,
        damageDelta: accDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'explosion',
        highlightAttr: 'board',
        sound: 'blast',
      });
    }
    if (relicCount(run, 'union-twin-kaleidoscope') > 0 && !executedUnionsThisSet.has('union-twin-kaleidoscope')) {
      executedUnionsThisSet.add('union-twin-kaleidoscope');
      const tkRaw = liveCards[2] ?? liveCards[0];
      pendingTwinKaleidoscopeAnchor = !tkRaw.isWild && !hasLabWildMask(tkRaw)
        ? tkRaw
        : ([...liveCards].reverse().find(c => !c.isWild && !hasLabWildMask(c)) ?? [...liveCards].reverse().find(c => !c.isWild) ?? tkRaw);
      pendingTwinKaleidoscopeCount += 2;
      const tkDmg = scaleDmg(36, 'relic');
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-twin-kaleidoscope',
        sourceName: 'Twin Kaleidoscope',
        icon: 'delapouite/gemini',
        accent: '#0E7490',
        causeText: `+${tkDmg} damage!`,
        badge: `TWIN +${tkDmg}`,
        damageDelta: tkDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'clones',
        sound: 'echo',
      });
    }
    if (allBolts && relicCount(run, 'union-arc-pinball') > 0 && !executedUnionsThisSet.has('union-arc-pinball')) {
      executedUnionsThisSet.add('union-arc-pinball');
      pendingBoltRefillPool = Math.max(pendingBoltRefillPool, 3);
      waveQueue.push({
        kind: 'bounce',
        originSlot: matchedSlots[0],
        overchargeMult: 2,
        hopDepth: 0,
        provenance: 'union-arc-pinball',
        sourceRefOverride: 'relic:union-arc-pinball',
        sourceNameOverride: 'Arc Pinball',
      });
    }
    const avPeakCnt = relicCount(run, 'union-avalanche-peak');
    if (!isEcho && fight.matches % 2 === 0 && avPeakCnt > 0 && !executedUnionsThisSet.has('union-avalanche-peak')) {
      executedUnionsThisSet.add('union-avalanche-peak');
      const avGain = 8 * avPeakCnt;
      run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + avGain;
      if (!pureOpticsLocked) {
        for (let k = 0; k < avPeakCnt; k++) {
          waveQueue.push({
            kind: 'blast',
            originSlot: matchedSlots[0],
            overchargeMult: 1,
            hopDepth: 0,
            provenance: 'union-avalanche-peak',
            sourceRefOverride: 'relic:union-avalanche-peak',
            sourceNameOverride: 'Avalanche Peak',
          });
        }
      }
      pushStep({
        kind: 'blast',
        sourceRef: 'relic:union-avalanche-peak',
        sourceName: 'Avalanche Peak',
        icon: 'lorc/snowing',
        accent: '#0284C7',
        causeText: pureOpticsLocked
          ? `Every 2nd Match: +${avGain} damage all climb!`
          : `Every 2nd Match: +${avGain} damage all climb & ${avPeakCnt === 1 ? 'a free Blast' : `${avPeakCnt} free Blasts`}!`,
        badge: pureOpticsLocked ? `+${avGain} damage` : `+${avGain} · Blast!`,
        say: pureOpticsLocked ? `+${avGain} damage` : `+${avGain} & Blast`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'blast',
        sound: 'grow',
      });
    }
    if (relicCount(run, 'union-streamer-pinata') > 0 && !executedUnionsThisSet.has('union-streamer-pinata')) {
      executedUnionsThisSet.add('union-streamer-pinata');
      pendingStreamerPinataLinks += 1;
      const spDmg = snapped.snappedEdgeCount > 0 ? scaleDmg(20 * snapped.snappedEdgeCount, 'relic') : 0;
      const poppedNoun = snapped.snappedEdgeCount === 1 ? '1 Link' : `${snapped.snappedEdgeCount} Links`;
      if (spDmg > 0) {
        pushStep({
          kind: 'pinata',
          sourceRef: 'relic:union-streamer-pinata',
          sourceName: 'Streamer Piñata',
          icon: 'delapouite/pinata',
          accent: '#DB2777',
          causeText: `Popped ${poppedNoun}: +${spDmg} damage!`,
          badge: `+${spDmg}`,
          damageDelta: spDmg,
          coinsDelta: 0,
          affectedSlots: [...matchedSlots, ...snapped.extraSlots],
          vfx: 'zap',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }
    if (relicCount(run, 'union-sonic-boom') > 0) {
      if (isFastMatch) addBonusEchoPct(20, 'relic:union-sonic-boom');
      if (isEcho) {
        const msAdded = addFightClockMs(fight, 2000);
        const secAdded = Math.round(msAdded / 1000);
        if (secAdded > 0) {
          const secWord = secAdded === 1 ? 'second' : 'seconds';
          pushStep({
            kind: 'echo',
            sourceRef: 'relic:union-sonic-boom',
            sourceName: 'Sonic Boom',
            icon: 'lorc/sonic-boom',
            accent: '#7C3AED',
            causeText: `Echo: +${secAdded} ${secWord} added to the clock!`,
            badge: `+${secAdded} ${secWord}`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: matchedSlots,
            vfx: 'zap',
            highlightAttr: 'echo',
            sound: 'time',
          });
        }
      }
    }
    if (relicCount(run, 'union-mural-master') > 0 && !executedUnionsThisSet.has('union-mural-master')) {
      executedUnionsThisSet.add('union-mural-master');
      const showsMuralColor = (c: LabCard | undefined) => Boolean(c && !c.isWild && !c.wildMask?.color);
      const anchorSlot = matchedSlots[2] ?? matchedSlots[0];
      const rawAnchorCard = liveCards[2] ?? liveCards[0];
      const anchorCard = showsMuralColor(rawAnchorCard)
        ? rawAnchorCard
        : ([...liveCards].reverse().find(showsMuralColor) ?? rawAnchorCard);
      const row = rowSlotsOf(anchorSlot, fight.board.length);
      if (colorActive && anchorCard && showsMuralColor(anchorCard)) {
        deferredMuralRows.push({ row, color: anchorCard.color });
      }
      for (const rs of row) addSlotPower(rs, 4);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:union-mural-master',
        sourceName: 'Mural Master',
        icon: 'delapouite/palette',
        accent: '#C026D3',
        causeText: '+4 damage on the whole row!',
        badge: 'Spots +4',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: row,
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'grow',
      });
    }
    if (!pureOpticsLocked && relicCount(run, 'union-scorched-alley') > 0 && !executedUnionsThisSet.has('union-scorched-alley')) {
      executedUnionsThisSet.add('union-scorched-alley');
      waveQueue.push({
        kind: 'fire',
        originSlot: matchedSlots[0],
        overchargeMult: 1,
        hopDepth: 0,
        provenance: 'union-scorched-alley',
        sourceRefOverride: 'relic:union-scorched-alley',
        sourceNameOverride: 'Scorched Alley',
      });
    }
    if (relicCount(run, 'union-bounty-corral') > 0 && !executedUnionsThisSet.has('union-bounty-corral')) {
      executedUnionsThisSet.add('union-bounty-corral');
      pendingBountyCorralMarks += 2;
      const bcDmg = matchedMarkedSlots.length > 0 ? scaleDmg(25 * matchedMarkedSlots.length, 'relic') : 0;
      const bcMarkNoun = matchedMarkedSlots.length === 1 ? 'a Mark' : `${matchedMarkedSlots.length} Marks`;
      if (bcDmg > 0) {
        pushStep({
          kind: 'mark',
          sourceRef: 'relic:union-bounty-corral',
          sourceName: 'Bounty Corral',
          icon: 'delapouite/lasso',
          accent: '#BE123C',
          causeText: `Matched ${bcMarkNoun}: +${bcDmg} damage!`,
          badge: `+${bcDmg}`,
          damageDelta: bcDmg,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'starburst',
          highlightAttr: 'marks',
          sound: 'anvil',
        });
      }
    }
    if (matchedMarkedSlots.length > 0 && relicCount(run, 'union-deadeye-scope') > 0 && !executedUnionsThisSet.has('union-deadeye-scope')) {
      executedUnionsThisSet.add('union-deadeye-scope');
      for (const s of matchedSlots) addSlotPower(s, 5);
      const dsDmg = scaleDmg(30 * matchedMarkedSlots.length, 'relic');
      const dsMarkNoun = matchedMarkedSlots.length === 1 ? 'a Mark' : `${matchedMarkedSlots.length} Marks`;
      pushStep({
        kind: 'mark',
        sourceRef: 'relic:union-deadeye-scope',
        sourceName: 'Deadeye Scope',
        icon: 'skoll/bullseye',
        accent: '#D97706',
        causeText: `Matched ${dsMarkNoun}: +${dsDmg} damage & +5 on your 3 spots!`,
        badge: `DEADEYE +${dsDmg}`,
        damageDelta: dsDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'slot_power',
        sound: 'laser',
      });
    }
    if (relicCount(run, 'union-ironwood-grove') > 0 && !executedUnionsThisSet.has('union-ironwood-grove')) {
      const reused = !isEcho && matchedSlots.some(s => fight.lastMatchedSlots.includes(s));
      if (reused) {
        executedUnionsThisSet.add('union-ironwood-grove');
        for (const s of matchedSlots) addSlotPower(s, 8);
        const bonsaiGoalUnion = getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3;
        const chestBranchUnion = getLabWeaponEvoBranch(run, 'greedy-chest');
        const chestLvUnion = getLabWeaponLevel(run, 'greedy-chest');
        const chestCopiesUnion = Math.max(1, effectiveWeaponTriggers(run, 'greedy-chest', weaponTrigOpts));
        const gooseBranchUnion = getLabWeaponEvoBranch(run, 'golden-goose');
        const gooseLvUnion = getLabWeaponLevel(run, 'golden-goose');
        const gooseCopiesUnion = Math.max(1, effectiveWeaponTriggers(run, 'golden-goose', weaponTrigOpts));
        const grewSlots: number[] = [];
        for (let i = 0; i < fight.board.length; i++) {
          if (matchedSlots.includes(i) || wave0ClearedSlots.has(i)) continue;
          const bc = fight.board[i];
          if (bc.orchardKind === 'bonsai' && (bc.orchardStacks ?? 0) < bonsaiGoalUnion) {
            fight.board[i] = { ...bc, orchardStacks: Math.min(bonsaiGoalUnion, (bc.orchardStacks ?? 0) + 1) };
            grewSlots.push(i);
          } else if (bc.orchardKind === 'chrysalis' && (bc.orchardStacks ?? 0) < 3) {
            fight.board[i] = { ...bc, orchardStacks: Math.min(3, (bc.orchardStacks ?? 0) + 1) };
            grewSlots.push(i);
          } else if (bc.orchardKind === 'greedy_chest' || (bc.chest ?? 0) > 0) {
            const growDmgStep = atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLvUnion) * chestCopiesUnion;
            const growCoinStep = atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLvUnion) * chestCopiesUnion;
            const nextChest = chestBranchUnion === 'B'
              ? (bc.chest ?? growDmgStep) * 2
              : (bc.chest ?? growDmgStep) + growDmgStep;
            const nextChestCoins = chestBranchUnion === 'B'
              ? chestCoinsOf(bc) * 2
              : chestCoinsOf(bc) + growCoinStep;
            fight.board[i] = {
              ...bc,
              chest: nextChest,
              chestCoins: nextChestCoins,
              orchardStacks: (bc.orchardStacks ?? 0) + 1,
            } as LabBoardCard;
            grewSlots.push(i);
          } else if (bc.orchardKind === 'piggy_nest') {
            fight.board[i] = { ...bc, orchardStacks: (bc.orchardStacks ?? 0) + 1 };
            grewSlots.push(i);
          } else if (bc.orchardKind === 'golden_egg' || bc.goldenEgg) {
            const stackAdd = gooseBranchUnion === 'B' ? gooseCopiesUnion : 1;
            const nextStacks = (bc.orchardStacks ?? 0) + stackAdd;
            fight.board[i] = { ...bc, orchardStacks: nextStacks };
            grewSlots.push(i);
            if (gooseBranchUnion !== 'B') {
              pendingGoldenGooseHatches.push({
                copies: gooseCopiesUnion,
                branch: gooseBranchUnion,
                eggSlot: i,
                lv: gooseLvUnion,
              });
            }
          }
        }
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:union-ironwood-grove',
          sourceName: 'Ironwood Grove',
          icon: 'lorc/sprout',
          accent: '#15803D',
          causeText: grewSlots.length > 0
            ? 'Same spot again: +8 on your 3 spots & growing cards grew!'
            : 'Same spot again: +8 on your 3 spots!',
          badge: 'Spots +8',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [...new Set([...matchedSlots, ...grewSlots])],
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'grow',
        });
      }
    }
    if (allBolts && relicCount(run, 'union-storm-beam') > 0 && !executedUnionsThisSet.has('union-storm-beam')) {
      executedUnionsThisSet.add('union-storm-beam');
      pendingBoltRefillPool = Math.max(pendingBoltRefillPool, 3);
      waveQueue.push(
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: 'relic:union-storm-beam', sourceNameOverride: 'Storm Beam' },
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: true, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: 'relic:union-storm-beam', sourceNameOverride: 'Storm Beam' }
      );
    }
    if (relicCount(run, 'union-twin-joker') > 0 && !executedUnionsThisSet.has('union-twin-joker')) {
      executedUnionsThisSet.add('union-twin-joker');
      // Do NOT halve Twin Joker's +52 Wild bonus with Full Wild ×0.5!
      const tjRaw = anyWildsInMatch > 0 ? (usedFullWildThisSet ? 104 : 52) : 28;
      const tjDmg = scaleDmg(tjRaw, 'relic');
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-twin-joker',
        sourceName: 'Twin Joker',
        icon: 'delapouite/card-joker',
        accent: '#6D28D9',
        causeText: anyWildsInMatch > 0 ? `Wild card: +${tjDmg} damage!` : `+${tjDmg} damage!`,
        badge: `JOKER +${tjDmg}`,
        damageDelta: tjDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'board',
        sound: 'rainbow',
      }, anyWildsInMatch > 0 && usedFullWildThisSet ? { omitUntoldRefs: ['card:wild'] } : undefined);
    }
    if (isEcho && relicCount(run, 'union-mirage-chorus') > 0) {
      const mcDmg = scaleDmg(45, 'relic');
      fight.tempEchoBonusPct += 10;
      fight.mirageChorusEchoPct = (fight.mirageChorusEchoPct ?? 0) + 10;
      pushStep({
        kind: 'echo',
        sourceRef: 'relic:union-mirage-chorus',
        sourceName: 'Mirage Chorus',
        icon: 'lorc/echo-ripples',
        accent: '#0E7490',
        causeText: `Echo: +${mcDmg} damage & +10% Echo this floor!`,
        badge: `MIRAGE +${mcDmg}`,
        damageDelta: mcDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'echo',
        sound: 'echo',
      });
    }
    // Iron Press (`union-crushed-bulwark`) runs BEFORE Bulwark Anvil so Match #3's new Shield powers Bulwark Anvil right away!
    if (relicCount(run, 'union-crushed-bulwark') > 0 && !executedUnionsThisSet.has('union-crushed-bulwark')) {
      executedUnionsThisSet.add('union-crushed-bulwark');
      let gainedPressShield = 0;
      if (!isEcho && !glassVowNoShields && fight.matches % 3 === 0) {
        const prevSh = fight.shields;
        fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + 1);
        gainedPressShield = fight.shields - prevSh;
      }
      if (fight.shields > 0 || gainedPressShield > 0) {
        const cbDmg = fight.shields > 0 ? scaleDmg(35 * fight.shields, 'relic') : 0;
        pushStep({
          kind: 'shield',
          sourceRef: 'relic:union-crushed-bulwark',
          sourceName: 'Iron Press',
          icon: 'lorc/checked-shield',
          accent: '#334155',
          causeText: gainedPressShield > 0
            ? `3rd Match: +1 Shield & +${cbDmg} damage (${fight.shields} Shield${fight.shields === 1 ? '' : 's'})!`
            : `${fight.shields} Shield${fight.shields === 1 ? '' : 's'}: +${cbDmg} damage!`,
          badge: gainedPressShield > 0 ? `+1 Shield · +${cbDmg}` : `PRESS +${cbDmg}`,
          damageDelta: cbDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      }
    }
    if (fight.shields > 0 && relicCount(run, 'union-bulwark-anvil') > 0 && !executedUnionsThisSet.has('union-bulwark-anvil')) {
      executedUnionsThisSet.add('union-bulwark-anvil');
      const addP = 5 * fight.shields;
      for (const s of matchedSlots) addSlotPower(s, addP);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:union-bulwark-anvil',
        sourceName: 'Bulwark Anvil',
        icon: 'lorc/checked-shield',
        accent: '#15803D',
        causeText: `${fight.shields} Shield${fight.shields === 1 ? '' : 's'}: +${addP} damage on your 3 spots!`,
        badge: `Spots +${addP}`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'grow',
      });
    }
    if (touching3 && relicCount(run, 'union-woven-grid') > 0 && !executedUnionsThisSet.has('union-woven-grid')) {
      executedUnionsThisSet.add('union-woven-grid');
      pendingWovenGridLinks += 2;
      const wgDmg = scaleDmg(24, 'relic');
      pushStep({
        kind: 'link',
        sourceRef: 'relic:union-woven-grid',
        sourceName: 'Woven Grid',
        icon: 'lorc/linked-rings',
        accent: '#0891B2',
        causeText: `Your 3 cards touch: +${wgDmg} damage!`,
        badge: `WOVEN +${wgDmg}`,
        damageDelta: wgDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'links',
        sound: 'link',
      });
    }
    if (isAllUnique && relicCount(run, 'union-zenith-prism') > 0 && !executedUnionsThisSet.has('union-zenith-prism')) {
      executedUnionsThisSet.add('union-zenith-prism');
      run.attrs.bonusLaserPct += 15;
      run.attrs.zenithPrismLaserPct = (run.attrs.zenithPrismLaserPct ?? 0) + 15;
      pushStep({
        kind: 'prism',
        sourceRef: 'relic:union-zenith-prism',
        sourceName: 'Zenith Prism',
        icon: 'delapouite/prism',
        accent: '#0284C7',
        causeText: 'All different: +15% Laser chance all climb & a free Laser!',
        badge: '+15% Laser · Laser!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'laser',
        sound: 'grow',
      });
      waveQueue.push(
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-zenith-prism', sourceRefOverride: 'relic:union-zenith-prism', sourceNameOverride: 'Zenith Prism' }
      );
    }
    if (!isEcho && relicCount(run, 'union-gilded-canvas') > 0 && !executedUnionsThisSet.has('union-gilded-canvas')) {
      executedUnionsThisSet.add('union-gilded-canvas');
      const showsCanvasColor = (c: LabCard | undefined) => Boolean(c && !c.isWild && !c.wildMask?.color);
      const rawCanvasAnchor = liveCards[2] ?? liveCards[0];
      const canvasAnchor = showsCanvasColor(rawCanvasAnchor)
        ? rawCanvasAnchor
        : ([...liveCards].reverse().find(showsCanvasColor) ?? rawCanvasAnchor);
      pendingGildedCanvasColor = showsCanvasColor(canvasAnchor) ? canvasAnchor.color : null;
      pendingGildedCanvasColorActive = colorActive && pendingGildedCanvasColor !== null;
      pendingGildedCanvasPaints += 3;
      pendingGildedCanvasGolds += 2;
      const canvasDmg = scaleDmg(30, 'relic');
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-gilded-canvas',
        sourceName: 'Gilded Canvas',
        icon: 'delapouite/paint-roller',
        accent: '#CA8A04',
        causeText: `+${canvasDmg} damage!`,
        badge: `+${canvasDmg}`,
        damageDelta: canvasDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'coins',
        sound: 'holo',
      });
    }
    if (matchedMarkedSlots.length > 0 && t.shapeActive && relicCount(run, 'union-storm-magnet') > 0 && !executedUnionsThisSet.has('union-storm-magnet')) {
      executedUnionsThisSet.add('union-storm-magnet');
      const boardBolts = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => isVisibleBoltCard(fight.board[i])
      );
      const smDmg = boardBolts.length > 0 ? scaleDmg(boardBolts.length * Math.max(5, run.attrs.boltCharge) * allBoltDamageMult, 'relic') : 0;
      pendingBoltRefillPool = Math.max(pendingBoltRefillPool, 2);
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:union-storm-magnet',
        sourceName: 'Storm Magnet',
        icon: 'lorc/lightning-branches',
        accent: '#CA8A04',
        causeText: boardBolts.length > 0
          ? `Matched a Mark: zapped ${boardBolts.length} bolt card${boardBolts.length === 1 ? '' : 's'} for +${smDmg} damage & brings back 2 bolts!`
          : 'Matched a Mark: brings back 2 bolts!',
        badge: smDmg > 0 ? `STORM +${smDmg}` : '+2 Bolts',
        say: smDmg > 0 ? undefined : '+2 Bolts',
        damageDelta: smDmg,
        coinsDelta: 0,
        affectedSlots: boardBolts.length > 0 ? boardBolts : matchedMarkedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'ricochet',
      }, tellBolt(smDmg));
    }
    if (allBolts && relicCount(run, 'union-voltaic-tether') > 0 && !executedUnionsThisSet.has('union-voltaic-tether')) {
      executedUnionsThisSet.add('union-voltaic-tether');
      pendingVoltaicTetherLinks += 3;
      run.attrs.boltCharge += 6;
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:union-voltaic-tether',
        sourceName: 'Voltaic Tether',
        icon: 'lorc/tesla-coil',
        accent: '#0F766E',
        causeText: '3 bolts: +6 Bolt damage all climb!',
        badge: '+6⚡',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'link',
      });
    }
    if (snapped.snappedEdgeCount > 0 && relicCount(run, 'union-pinball-tether') > 0 && !executedUnionsThisSet.has('union-pinball-tether')) {
      executedUnionsThisSet.add('union-pinball-tether');
      grantFreeRicochets(1, 'relic:union-pinball-tether', 'Pinball Tether');
      pendingPinballTetherLinks += 2;
      pushStep({
        kind: 'ricochet',
        sourceRef: 'relic:union-pinball-tether',
        sourceName: 'Pinball Tether',
        icon: 'lorc/chained-arrow-heads',
        accent: '#4F46E5',
        causeText: 'Popped a Link: free Bounce!',
        badge: 'Free Bounce!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'ricochet',
        sound: 'free',
      });
    }

    // ── Enqueue Primary Sequential Fresh-Refill Waves into FIFO `waveQueue`! ─
    const statsPreStream = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

    // 1. LASERS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge; damped entropy!)
    // Prismatic Ray's guaranteed Rainbow Laser stacks on top of its Lv 1–5 passive Laser % roll!
    const laserStream = resolveSeqProcCount(statsPreStream.laserPct + bonusLaserPctThisMatch, freeLasers, rng, { fight, channel: 'laser' });
    for (let w = 0; w < laserStream.waves; w++) {
      const grant = freeLaserGrants[w];
      waveQueue.push({
        kind: 'laser',
        originSlot: grant?.originSlot ?? (w === 0 && forcedLaserColSlot !== null ? forcedLaserColSlot : matchedSlots[w % matchedSlots.length]),
        forcedCol: grant?.forcedCol ?? (w === 0 && forcedLaserColSlot !== null),
        overchargeMult: laserStream.overchargeMult,
        hopDepth: 0,
        provenance: 'primary-laser',
        ...(grant ? { sourceRefOverride: grant.sourceRef, sourceNameOverride: grant.sourceName } : null),
      });
    }

    // 2. BOUNCES / RICOCHETS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge; damped entropy!)
    const bounceStream = resolveSeqProcCount(statsPreStream.ricochetPct + bonusRicochetPctThisMatch, freeRicochets, rng, { fight, channel: 'ricochet' });
    for (let w = 0; w < bounceStream.waves; w++) {
      const grant = freeRicochetGrants[w];
      waveQueue.push({
        kind: 'bounce',
        originSlot: matchedSlots[w % matchedSlots.length],
        overchargeMult: bounceStream.overchargeMult,
        hopDepth: 0,
        provenance: 'primary-bounce',
        ...(grant ? { sourceRefOverride: grant.sourceRef, sourceNameOverride: grant.sourceName } : null),
      });
    }

    // 3. BLASTS (No Math.min(3)! Disabled only if Pure Optics Rig is held; damped entropy!)
    // Blast Powder's guaranteed 3-circle Blast stacks on top of its Lv 1–5 passive Blast % roll!
    if (!pureOpticsLocked) {
      if (allCircles) {
        const bpTriggers = effectiveWeaponTriggers(run, 'blast-powder', weaponTrigOpts);
        if (bpTriggers > 0) {
          grantFreeBlasts(bpTriggers, 'weapon:blast-powder', weaponStepName(run, 'blast-powder'));
        }
      }
      const blastStream = resolveSeqProcCount(statsPreStream.blastPct + bonusBlastPctThisMatch, freeBlasts, rng, { fight, channel: 'blast' });
      for (let w = 0; w < blastStream.waves; w++) {
        const grant = freeBlastGrants[w];
        waveQueue.push({
          kind: 'blast',
          originSlot: grant?.originSlot ?? matchedSlots[w % matchedSlots.length],
          overchargeMult: blastStream.overchargeMult,
          hopDepth: 0,
          provenance: 'primary-blast',
          ...(grant ? { sourceRefOverride: grant.sourceRef, sourceNameOverride: grant.sourceName } : null),
        });
      }
    }

    // 4. FIRES (No Math.min(2)! Disabled only if Pure Optics Rig is held; damped entropy!)
    // Flint Spark's guaranteed 3-orange Fire stacks on top of its Lv 1–5 passive Fire % roll!
    if (!pureOpticsLocked) {
      if (allOrange) {
        const fsTriggers = effectiveWeaponTriggers(run, 'flint-spark', weaponTrigOpts);
        if (fsTriggers > 0) {
          grantFreeFires(fsTriggers, 'weapon:flint-spark', weaponStepName(run, 'flint-spark'));
        }
      }
      const fireStream = resolveSeqProcCount(statsPreStream.firePct + bonusFirePctThisMatch, bonusFires, rng, { fight, channel: 'fire' });
      for (let w = 0; w < fireStream.waves; w++) {
        const grant = freeFireGrants[w];
        waveQueue.push({
          kind: 'fire',
          originSlot: grant?.originSlot ?? matchedSlots[w % matchedSlots.length],
          overchargeMult: fireStream.overchargeMult,
          hopDepth: 0,
          provenance: 'primary-fire',
          ...(grant ? { sourceRefOverride: grant.sourceRef, sourceNameOverride: grant.sourceName } : null),
        });
      }
    }

    // ── Execute Micro-Refill #0 BEFORE Phase B so Wave #1 slices fresh cards! ─
    if (wave0ClearedSlots.size > 0) {
      microRefillsUsed += 1;
      refillClearedSlots(wave0ClearedSlots, { isWave0: true, allowGravityStep: true });
    }

    // Bounce Corgi's Golden Ball AFTER Wave 0 clear/refill so Wave 0 AoE/Link/Twin can NEVER erase it & it never lands on locked/frozen/steel!
    if (pendingCorgiBallBounce) {
      pendingCorgiBallBounce = false;
      const openBall = pickGoldenBallSlot(
        fight.board,
        fight.activeAttributes,
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && !fight.board[i].isGoldenBall && !fight.board[i].bounty
        ),
        rng
      );
      if (openBall !== undefined) {
        fight.board[openBall] = { ...fight.board[openBall], isGoldenBall: true };
        fight.goldenBallSlot = openBall;
        fight.goldenBallCardId = fight.board[openBall].id;
      }
    }

    // Replant any Harvest Scythe / Mimic Vault / Ancient Orchard sprouts onto clean non-Orchard slots (respecting board orchard cap so grown Chests are never evicted!)
    const chestCopiesReplant = Math.max(1, effectivePassiveWeaponCount(run, 'greedy-chest'));
    const chestLvReplant = getLabWeaponLevel(run, 'greedy-chest');
    const maxBoardOrchards = Math.max(1, Math.floor(fight.board.length / 3));
    let curBoardOrchards = fight.board.filter(isSlotOrchard).length;
    for (const replant of orchardReplants) {
      if (curBoardOrchards >= maxBoardOrchards) break;
      const eligible = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i =>
          !isSlotOrchard(fight.board[i]) &&
          !isCardUnmatchable(fight.board[i]) &&
          !isBoardHazardOrBrain(fight.board[i]) &&
          !fight.board[i].isGoldenBall &&
          !fight.board[i].bounty
      );
      const isCleanReplant = (c: LabCard) =>
        !c.isWild &&
        !hasLabWildMask(c) &&
        !c.isTrapBomb &&
        !c.isBombedChest &&
        !c.isCursedChest &&
        !c.isTrapSpike &&
        !c.bounty &&
        !c.isGoldenBall &&
        !isStickyBoardCard(c) &&
        !isLabCardMarked(c);
      const cleanReplantPool = eligible.filter(i => isCleanReplant(fight.board[i]));
      const slot = shuffle(cleanReplantPool.length > 0 ? cleanReplantPool : eligible, rng)[0];
      if (slot !== undefined) {
        curBoardOrchards += 1;
        if (replant.kind === 'greedy_chest') {
          fight.board[slot] = {
            ...fight.board[slot],
            ...stripOrchardSticky(fight.board[slot]),
            orchardKind: 'greedy_chest',
            orchardStacks: replant.stacks ?? 0,
            chest: replant.chest ?? atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLvReplant) * chestCopiesReplant,
            chestCoins: replant.chestCoins ?? atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLvReplant) * chestCopiesReplant,
          } as LabBoardCard;
        } else if (replant.kind === 'golden_egg') {
          fight.board[slot] = {
            ...fight.board[slot],
            ...stripOrchardSticky(fight.board[slot]),
            goldenEgg: true,
            orchardKind: 'golden_egg',
            orchardStacks: replant.stacks ?? 0,
          };
          fight.goldenEggSlot = slot;
          fight.goldenEggCardId = fight.board[slot].id;
        } else {
          fight.board[slot] = { ...fight.board[slot], ...stripOrchardSticky(fight.board[slot]), orchardKind: replant.kind, orchardStacks: replant.stacks ?? 0 };
        }
      }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE B: SEQUENTIAL FRESH-REFILL FIFO WAVE STREAM (Bugs B3, B7, C1-C8 FIXED!)
    // ══════════════════════════════════════════════════════════════════════════

    let waveCounter = 0;
    const MAX_TOTAL_WAVES_PER_SET = 64;
    const overflowUnclearedSlots = new Set<number>();
    /** Overflow slots last cleared by an Ember Tiger / Oil Canister Evo A Fire: they still refill Orange with Oil. */
    const overflowOrangeSlots = new Set<number>();

    const chooseTargetOrigin = (preferred: number, preferPredicate: (s: number) => boolean): number => {
      if (fight.hiddenChestSlot !== null && fight.hiddenChestSlot !== undefined && fight.hiddenChestSlot < fight.board.length) {
        if (waveCounter > 0) return fight.hiddenChestSlot;
      }
      for (let i = 0; i < fight.board.length; i++) {
        if (preferPredicate(i)) return i;
      }
      return Math.max(0, Math.min(fight.board.length - 1, preferred));
    };

    /**
     * Bug E2 FIXED: Shared Phase B Pop-Off Stamp Domino Helper across Laser, Bounce, Blast & Fire!
     * Pops `'oil'` -> Fire, `'powder'` -> crater8 Blast, and `'prism'` -> perpendicular Laser,
     * strictly guarded by `triggeredCardIdsThisSet`, `pureOpticsLocked`, and `hopDepth < LAB_MAX_WAVE_HOP_DEPTH`.
     */
    const enqueuePopOffStampsForWave = (
      hitSlots: readonly number[],
      wave: QueuedAoEWave,
      popOpts?: { skipOil?: boolean }
    ) => {
      if (wave.hopDepth >= LAB_MAX_WAVE_HOP_DEPTH) return;
      for (const s of hitSlots) {
        const c = fight.board[s];
        if (!c || isCardUnmatchable(c) || triggeredCardIdsThisSet.has(c.id)) continue;
        const hasOil = !popOpts?.skipOil && isLiveOilCard(c);
        const hasPowder = isLiveMineCard(c);
        const hasPrism = Boolean(c.stamps?.includes('prism'));
        if (!hasOil && !hasPowder && !hasPrism) continue;

        let popped = false;
        if (hasOil && !pureOpticsLocked) {
          popped = true;
          const ownsOil = hasLabWeapon(run, 'oil-canister');
          waveQueue.push({
            kind: 'fire',
            originSlot: s,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'pop-oil',
            hitOil: true,
            sourceRefOverride: ownsOil ? 'weapon:oil-canister' : 'card:oil',
            sourceNameOverride: ownsOil ? weaponStepName(run, 'oil-canister') : 'Oil Slick Ignition!',
          });
        }
        // Mine-to-Mine chaining is gated strictly to Proximity Mine Evo A (`Minefield Grid`) or `union-chain-crater`!
        const mineChainsAllowed =
          (hasLabWeapon(run, 'proximity-mine') && getLabWeaponEvoBranch(run, 'proximity-mine') === 'A') ||
          hasChainCraterUnion;
        if (hasPowder && !pureOpticsLocked && (wave.kind !== 'blast' || mineChainsAllowed)) {
          popped = true;
          const ownsMine = hasLabWeapon(run, 'proximity-mine');
          if (ownsMine) addWeaponMastery('proximity-mine', 1);
          const isBlastChain = wave.kind === 'blast';
          waveQueue.push({
            kind: 'blast',
            originSlot: s,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: isBlastChain ? 'mine-chain' : 'pop-mine',
            crater8: true,
            bonusDmgMult: proximityMineBlastMult(),
            sourceRefOverride: ownsMine ? 'weapon:proximity-mine' : 'card:mine',
            sourceNameOverride: ownsMine
              ? weaponStepName(run, 'proximity-mine')
              : isBlastChain
                ? 'Chain Mine Crater'
                : 'Powder Seal',
          });
        }
        if (hasPrism) {
          popped = true;
          waveQueue.push({
            kind: 'laser',
            originSlot: s,
            forcedCol: wave.kind === 'laser' ? !wave.forcedCol : false,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'prism-splitter',
            sourceRefOverride: 'card:prism',
            sourceNameOverride: 'Prism Stamp',
          });
        }
        if (popped) {
          triggeredCardIdsThisSet.add(c.id);
        }
      }
    };

    const payForSmeltedSteel = (
      steelSlots: number[],
      hammers: number,
      verb: 'Blasted' | 'Wiped' = 'Blasted'
    ) => {
      const freshSlots = steelSlots.filter(s => {
        const c = fight.board[s];
        return Boolean(c) && !shatteredCardIds.has(c.id);
      });
      const steelCards = freshSlots.length;
      if (steelCards <= 0 || hammers <= 0) return;
      for (const s of freshSlots) {
        const c = fight.board[s];
        if (!c) continue;
        shatteredCardIds.add(c.id);
        if (c.deckCardId) {
          const shat = shatterGlassCard(deckState, c.deckCardId);
          deckState = shat.deckState;
          run.deck = deckState.deck;
        }
      }
      const smeltBase = ITEM.smeltHammer.damage * steelCards * hammers;
      const shownSmeltBase = isEcho ? Math.round(smeltBase * traitMult) : smeltBase;
      const shDmg = scaleDmg(smeltBase, 'relic');
      const shCoins = awardCoins(ITEM.smeltHammer.coins * steelCards * hammers);
      pushStep({
        kind: 'blast',
        sourceRef: 'relic:smelt-hammer',
        sourceName: 'Smelt Hammer',
        icon: 'lorc/anvil-impact',
        accent: '#EA580C',
        causeText: `${verb} ${steelCards} Steel card${steelCards === 1 ? '' : 's'}: +${shownSmeltBase} damage, +${shCoins} coins & destroyed from deck!`,
        badge: `SMELT +${shDmg} · +${shCoins}¢`,
        damageDelta: shDmg,
        coinsDelta: shCoins,
        affectedSlots: freshSlots,
        vfx: 'starburst',
        highlightAttr: 'coins',
        sound: 'blast',
      }, { tell: { base: smeltBase, parts: setParts } });
    };

    /** Attaches helper & Crit attribution story to AoE waves (`story.ts:tellChain` handles feed dedup while `credit.ts:dealtBy` reads every wave). */
    const tellHelpers = (
      _kind: 'laser' | 'bounce' | 'blast' | 'fire',
      base: number,
      parts: readonly StoryPart[],
      crit: { isCrit: boolean; isSuperCrit: boolean; mult: number },
      luck: number
    ) => {
      const hasHelpers = parts.some(p => (p.add ?? 0) > 0 || Math.abs((p.mult ?? 1) - 1) > 0.001);
      if (!hasHelpers && !crit.isCrit) return undefined;
      const critParts: StoryPart[] = crit.isCrit
        ? [
            {
              ref: giverOf('crit', fight.critsThisFight, run, fight, id => hasLabWeapon(run, id), {
                coinsEarnedSnapshot: startOfSetTotalCoins,
                luck,
              }),
              mult: crit.mult,
              say: `${crit.isSuperCrit ? 'SUPER ' : ''}CRIT ×${Math.round(crit.mult * 100) / 100}`,
            },
          ]
        : [];
      return { tell: { base, parts: [...parts, ...critParts] } };
    };

    while (waveQueue.length > 0 && waveCounter < MAX_TOTAL_WAVES_PER_SET && currentTargetHpBefore - totalDamage > 0) {
      const wave = waveQueue.shift()!;
      if (wave.hopDepth > LAB_MAX_WAVE_HOP_DEPTH) continue;
      if (pureOpticsLocked && (wave.kind === 'blast' || wave.kind === 'fire')) continue;
      waveCounter += 1;
      const liveStats = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

      if (wave.kind === 'laser') {
        const rayBranch = hasLabWeapon(run, 'prismatic-ray') ? getLabWeaponEvoBranch(run, 'prismatic-ray') : null;
        const pinLaserOrigin =
          Boolean(wave.fromMirrorSplitter) ||
          wave.provenance === 'prism-stamp' ||
          wave.provenance === 'prism-splitter' ||
          wave.provenance === 'secondary-prism' ||
          wave.provenance === 'mirror-prism' ||
          (wave.provenance === 'primary-laser' && wave.sourceRefOverride === 'weapon:magnet');
        const origin = pinLaserOrigin
          ? Math.max(0, Math.min(fight.board.length - 1, wave.originSlot))
          : chooseTargetOrigin(wave.originSlot, s => isMirrorSplitterCard(fight.board[s]));
        let candidateSlots: number[];
        if (rayBranch === 'A') {
          // Prism Lattice: slices row AND column (even on column-forced Lasers!)
          candidateSlots = [...new Set([...rowSlotsOf(origin, fight.board.length), ...colSlotsOf(origin, fight.board.length)])];
        } else if (wave.forcedCol) {
          candidateSlots = colSlotsOf(origin, fight.board.length);
        } else {
          // Focus Beam (Evo B) multiplies Laser damage via `liveStats.laserDamageMult` without overriding Mirror/Hidden-Chest targeting!
          candidateSlots = rowSlotsOf(origin, fight.board.length);
        }

        // Mirror Splitter refraction (Lv 1..5 upgraded!): the Laser bends off EVERY Mirror in its line (× applies once per wave).
        let mirrorMult = 1;
        const hitMirrorSlots = candidateSlots.filter(s => isMirrorSplitterCard(fight.board[s]));
        const hitMirrorSlot: number | undefined = hitMirrorSlots[0];
        const bentOffMirror = hitMirrorSlot !== undefined && hasLabWeapon(run, 'mirror-splitter');
        if (bentOffMirror && hitMirrorSlot !== undefined) {
          const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
          const msLv = getLabWeaponLevel(run, 'mirror-splitter');
          if (!wave.fromMirrorSplitter) {
            mirrorMult = msBranch === 'B'
              ? atLv(WEAPON_UPGRADES['mirror-splitter'].evoBLaserMult, msLv)
              : 1 + atLv(WEAPON_UPGRADES['mirror-splitter'].laserBonusPct, msLv) / 100;
          }
          const bent: number[] = [];
          for (const ms of hitMirrorSlots) {
            const perp = wave.forcedCol
              ? rowSlotsOf(ms, fight.board.length)
              : colSlotsOf(ms, fight.board.length);
            if (msBranch === 'A') {
              bent.push(...rowSlotsOf(ms, fight.board.length), ...colSlotsOf(ms, fight.board.length));
            } else {
              bent.push(...perp);
            }
          }
          candidateSlots = [...new Set([...candidateSlots, ...bent])];
          addWeaponMastery('mirror-splitter', 1);
        }

        // Filter Universal Orchard Immunity!
        const slicedSlots = candidateSlots.filter(s => !isSlotAoEImmune(fight.board[s], false));
        recordAoEHitSlots(candidateSlots);
        tryCollectHiddenChest(candidateSlots);
        // 0-target whiff (all-immune line): no +0 Laser step, no Laser Mint / Nova Cannon / Solar Refinery procs.
        if (slicedSlots.length === 0) continue;

        // Nova Cannon Relic: Laser blows up adjacent cards (acyclic cap: 3 per Match!)
        if (hasNovaCannonUnion && !pureOpticsLocked && novaCannonProcsThisSet < 3 && wave.provenance !== 'union-nova-cannon') {
          novaCannonProcsThisSet += 1;
          waveQueue.push({
            kind: 'blast',
            originSlot: origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'union-nova-cannon',
            sourceRefOverride: 'relic:union-nova-cannon',
            sourceNameOverride: 'Nova Cannon',
          });
        }

        // Solar Refinery Relic: Every Laser ignites a double Fire!
        if (hasSolarRefineryUnion && !pureOpticsLocked && wave.provenance !== 'union-solar-refinery') {
          waveQueue.push({
            kind: 'fire',
            originSlot: hitMirrorSlot ?? origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'union-solar-refinery',
            bonusDmgMult: 2,
            sourceRefOverride: 'relic:union-solar-refinery',
            sourceNameOverride: 'Solar Refinery',
          });
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        // Focus Beam (`prismatic-ray` Evo B) multiplier is folded into `liveStats.laserDamageMult`!
        const basePerTile = 13 * liveStats.laserDamageMult * mirrorMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

        for (const s of slicedSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1; // Glass ×2 in AoE WITHOUT shatter!
          tileRaw += basePerTile * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          if ((c.stickyCharges ?? c.health ?? 1) > 1) {
            const left = (c.stickyCharges ?? c.health ?? 2) - 1;
            fight.board[s] = { ...c, stickyCharges: left, health: left };
          } else {
            toClear.add(s);
            resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth });
          }
        }
        enqueuePopOffStampsForWave(slicedSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const laserCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.lasersThisFight += 1;
        run.stats.totalLasers += 1;
        addWeaponMastery('prismatic-ray', slicedSlots.length);

        const laserOwnerRef = wave.sourceRefOverride ?? giverOf('laser', fight.lasersThisFight, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: liveStats.luck });

        pushStep({
          kind: 'laser',
          sourceRef: laserOwnerRef,
          sourceName: wave.sourceNameOverride ?? (mirrorMult > 1 ? 'Bent Laser!' : wave.overchargeMult > 1 ? `Mega Laser ×${wave.overchargeMult.toFixed(1)}` : whoIs(laserOwnerRef, run)?.name ?? 'Laser'),
          icon: 'lorc/laser-blast',
          accent: '#0284C7',
          causeText: `Zapped ${slicedSlots.length} card${slicedSlots.length === 1 ? '' : 's'}${bentOffMirror ? ' off a Mirror' : ''}!`,
          badge: `${laserCrit.isSuperCrit ? `×${Math.round(laserCrit.mult * 100) / 100} ` : laserCrit.isCrit ? 'CRIT ' : ''}LASER +${laserCrit.dmg}`,
          damageDelta: laserCrit.dmg,
          coinsDelta: shimmerCoins,
          isCrit: laserCrit.isCrit,
          isSuperCrit: laserCrit.isSuperCrit,
          waveIndex: waveCounter,
          affectedSlots: slicedSlots,
          vfx: 'beam',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'laser',
          sound: 'laser',
        }, tellHelpers(
          'laser',
          preCritDmg / liveStats.laserDamageMult / (mirrorMult > 1 && laserOwnerRef !== 'weapon:mirror-splitter' ? mirrorMult : 1),
          mirrorMult > 1 && laserOwnerRef !== 'weapon:mirror-splitter'
            ? [...liveStats.laserParts, { ref: 'weapon:mirror-splitter', mult: mirrorMult, say: `Mirror ×${Math.round(mirrorMult * 100) / 100}` }]
            : liveStats.laserParts,
          laserCrit,
          liveStats.luck
        ));

        if (laserCrit.isCrit) triggerOnCritPayoffs(slicedSlots, wave.hopDepth + 1);

        // Mirror Splitter Evo B (Sunbeam Lens): deferred to Phase E (past later waves/Echoes & KO-gated!).
        if (
          hasLabWeapon(run, 'mirror-splitter') &&
          getLabWeaponEvoBranch(run, 'mirror-splitter') === 'B' &&
          (wave.fromMirrorSplitter || hitMirrorSlot !== undefined)
        ) {
          pendingSunbeamLensHolos += atLv(WEAPON_UPGRADES['mirror-splitter'].evoBHoloCount, getLabWeaponLevel(run, 'mirror-splitter'));
        }

        // Laser Mint (+8¢!)
        const lm = relicCount(run, 'laser-mint');
        if (lm > 0) {
          const c = awardCoins(8 * lm);
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:laser-mint',
            sourceName: 'Laser Mint',
            icon: 'lorc/laser-precision',
            accent: '#0284C7',
            causeText: `Laser: +${c} coins!`,
            badge: `+${c}¢`,
            damageDelta: 0,
            coinsDelta: c,
            affectedSlots: slicedSlots,
            vfx: 'coin',
            weaponVoiceId: 'prismatic-ray',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        }

        // Immediate Micro-Refill so the next Laser wave slices brand-new cards!
        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) {
              overflowUnclearedSlots.add(s);
              overflowOrangeSlots.delete(s);
            }
          }
        }
      } else if (wave.kind === 'bounce') {
        const chaosBranch = hasLabWeapon(run, 'chaos-shard') ? getLabWeaponEvoBranch(run, 'chaos-shard') : null;
        const chaosLv = hasLabWeapon(run, 'chaos-shard') ? getLabWeaponLevel(run, 'chaos-shard') : 1;
        const superBallExtra = relicCount(run, 'super-ball') * 2;
        const baseBounceHits = hasLabWeapon(run, 'chaos-shard')
          ? chaosBranch === 'A'
            ? atLv(WEAPON_UPGRADES['chaos-shard'].evoABounceHits, chaosLv)
            : atLv(WEAPON_UPGRADES['chaos-shard'].bounceHits, chaosLv)
          : 3;
        const bounceCount = baseBounceHits + superBallExtra;
        const nonImmune = Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotAoEImmune(fight.board[i], false));
        const bounceSlots = shuffle(nonImmune, rng).slice(0, Math.min(nonImmune.length, bounceCount));
        recordAoEHitSlots(bounceSlots);
        tryCollectHiddenChest(bounceSlots);
        if (bounceSlots.length === 0) continue;

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        // Chaos Shard Evo B, Kinetic Coil, and Ricochet Prism multipliers are all folded into `liveStats.bounceDamageMult`!
        const perBounceBase = 14 * liveStats.bounceDamageMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

        for (const s of bounceSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          tileRaw += perBounceBase * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          if ((c.stickyCharges ?? c.health ?? 1) > 1) {
            const left = (c.stickyCharges ?? c.health ?? 2) - 1;
            fight.board[s] = { ...c, stickyCharges: left, health: left };
          } else {
            toClear.add(s);
            resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth });
          }
        }
        enqueuePopOffStampsForWave(bounceSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const ricCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.ricochetsThisFight += 1;
        run.stats.totalRicochets += 1;
        addWeaponMastery('chaos-shard', bounceSlots.length);

        /** How many of these cards the Super Ball added (strictly above base/Evo A target count). */
        const moreBounces = Math.max(0, Math.min(superBallExtra, bounceSlots.length - baseBounceHits));
        const bounceOwnerRef = wave.sourceRefOverride ?? giverOf('bounce', fight.ricochetsThisFight, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: liveStats.luck });
        const bounceBaseNoMult = preCritDmg / liveStats.bounceDamageMult;
        const bounceStoryParts: StoryPart[] = [
          ...(moreBounces > 0
            ? [{ ref: 'relic:super-ball', add: (bounceBaseNoMult * moreBounces) / Math.max(1, bounceSlots.length), say: `+${moreBounces} card${moreBounces === 1 ? '' : 's'}` }]
            : []),
          ...liveStats.bounceParts,
        ];

        pushStep({
          kind: 'ricochet',
          sourceRef: bounceOwnerRef,
          sourceName: wave.sourceNameOverride ?? (whoIs(bounceOwnerRef, run)?.name ?? 'Bounce'),
          icon: 'lorc/bouncing-sword',
          accent: '#4F46E5',
          causeText: `Bounced on ${bounceSlots.length} card${bounceSlots.length === 1 ? '' : 's'}!`,
          badge: `${ricCrit.isSuperCrit ? `×${Math.round(ricCrit.mult * 100) / 100} ` : ricCrit.isCrit ? 'CRIT ' : ''}BOUNCE ×${bounceSlots.length} +${ricCrit.dmg}`,
          damageDelta: ricCrit.dmg,
          coinsDelta: shimmerCoins,
          isCrit: ricCrit.isCrit,
          isSuperCrit: ricCrit.isSuperCrit,
          waveIndex: waveCounter,
          affectedSlots: bounceSlots,
          vfx: 'zap',
          weaponVoiceId: 'chaos-shard',
          highlightAttr: 'ricochet',
          sound: 'ricochet',
        }, tellHelpers('bounce', bounceBaseNoMult * (1 - moreBounces / Math.max(1, bounceSlots.length)), bounceStoryParts, ricCrit, liveStats.luck));

        if (chaosBranch === 'A' && bounceSlots.length > 0) {
          // Deferred to Phase E so Lv 5 12-hit Bounces & multi-Bounce waves never starve or overwrite Holo cards!
          pendingChaosShardAHolos += atLv(WEAPON_UPGRADES['chaos-shard'].evoAHoloCount, chaosLv);
        }

        if (ricCrit.isCrit) triggerOnCritPayoffs(bounceSlots, wave.hopDepth + 1);

        // Pinball Bumper (`kinetic-coil`): Every Bounce -> Bounce damage for the climb, and coins.
        const kcCnt = relicCount(run, 'kinetic-coil');
        if (kcCnt > 0) {
          run.attrs.bonusRicochetDmgPct = (run.attrs.bonusRicochetDmgPct ?? 0) + ITEM.pinballBumper.bouncePct * kcCnt;
          const kcCoins = awardCoins(ITEM.pinballBumper.coins * kcCnt);
          pushStep({
            kind: 'ricochet',
            sourceRef: 'relic:kinetic-coil',
            sourceName: 'Pinball Bumper',
            icon: 'delapouite/boomerang',
            accent: '#4F46E5',
            causeText: `Bounce: +${ITEM.pinballBumper.bouncePct * kcCnt}% Bounce damage all climb & +${kcCoins} coins!`,
            badge: `+${ITEM.pinballBumper.bouncePct * kcCnt}% · +${kcCoins}¢`,
            damageDelta: 0,
            coinsDelta: kcCoins,
            affectedSlots: bounceSlots,
            vfx: 'coin',
            highlightAttr: 'ricochet',
            sound: 'coin',
          });
        }

        // Prism Pinball (`ricochet-prism`): Every Bounce -> fires a free Laser!
        if (relicCount(run, 'ricochet-prism') > 0 && wave.provenance !== 'ricochet-prism' && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
          waveQueue.push({
            kind: 'laser',
            originSlot: bounceSlots[0] ?? matchedSlots[0],
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'ricochet-prism',
            sourceRefOverride: 'relic:ricochet-prism',
            sourceNameOverride: 'Prism Pinball Laser',
          });
        }

        // Pinball Bombs (every 3 Bounce hits -> free fresh-card Blast!)
        const pb = relicCount(run, 'pinball-bombs');
        if (pb > 0 && !pureOpticsLocked) {
          fight.ricochetBounceCarry += bounceSlots.length;
          const triggered = Math.floor(fight.ricochetBounceCarry / 3) * pb;
          fight.ricochetBounceCarry = fight.ricochetBounceCarry % 3;
          for (let k = 0; k < triggered; k++) {
            waveQueue.push({
              kind: 'blast',
              originSlot: bounceSlots[k % Math.max(1, bounceSlots.length)] ?? matchedSlots[0],
              overchargeMult: 1,
              hopDepth: wave.hopDepth + 1,
              provenance: 'pinball-bombs',
              sourceRefOverride: 'relic:pinball-bombs',
              sourceNameOverride: 'Pinball Bombs',
            });
          }
        }

        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) {
              overflowUnclearedSlots.add(s);
              overflowOrangeSlots.delete(s);
            }
          }
        }
      } else if (wave.kind === 'blast') {
        const blastBranch = hasLabWeapon(run, 'blast-powder') ? getLabWeaponEvoBranch(run, 'blast-powder') : null;
        // Anchor Mine / Marked Column waves directly on their origin slot!
        const pinnedOrigin =
          Boolean(wave.crater8) ||
          Boolean(wave.forcedCol) ||
          wave.provenance === 'mine-match' ||
          wave.provenance === 'mine-chain' ||
          wave.provenance === 'union-chain-crater' ||
          wave.provenance === 'mirror-mine' ||
          wave.provenance === 'marked-column';
        const origin = pinnedOrigin
          ? Math.max(0, Math.min(fight.board.length - 1, wave.originSlot))
          : chooseTargetOrigin(wave.originSlot, s => isLiveMineCard(fight.board[s]));
        // Smelt Hammer: a Blast breaks Steel cards too.
        const smeltCount = relicCount(run, 'smelt-hammer');
        const smeltable = (s: number) =>
          smeltCount > 0 &&
          fight.board[s]?.material === 'steel' &&
          !shatteredCardIds.has(fight.board[s].id) &&
          !isSlotAoEImmune(fight.board[s], true);
        let rawTargets: number[];
        // Supernova Core: every Blast hits all 8 cards around it, like a Mine (Marked Column targets its full column!).
        const wideBlast = !wave.forcedCol && (Boolean(wave.crater8) || blastBranch === 'B');
        if (wave.forcedCol) {
          rawTargets = colSlotsOf(origin, fight.board.length);
        } else if (wideBlast) {
          rawTargets = [...new Set([origin, ...crater8Of(origin, fight.board.length)])];
        } else if (blastBranch === 'A') {
          rawTargets = colSlotsOf(origin, fight.board.length);
        } else {
          const nbs = neighborsOf(origin, fight.board.length);
          const canBlastNb = (s: number) => !isSlotAoEImmune(fight.board[s], false) || smeltable(s);
          const blastableNbs = nbs.filter(canBlastNb);
          const immuneNbs = nbs.filter(s => !canBlastNb(s));
          rawTargets = [...shuffle(blastableNbs, rng), ...shuffle(immuneNbs, rng)].slice(0, Math.min(3, nbs.length));
          // `chooseTargetOrigin` aimed this Blast AT the hidden chest / a live Mine: the origin itself must be hit.
          if (origin === fight.hiddenChestSlot || isLiveMineCard(fight.board[origin])) {
            rawTargets = canBlastNb(origin)
              ? [origin, ...rawTargets].slice(0, Math.min(3, nbs.length + 1))
              : [origin, ...rawTargets];
          }
        }
        const blastedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false) || smeltable(s));
        const smeltedSteelSlots = blastedSlots.filter(smeltable);
        recordAoEHitSlots(rawTargets);
        tryCollectHiddenChest(rawTargets);
        if (blastedSlots.length === 0) continue;
        totalBlastsThisSet += 1;

        // Chain Crater Relic: ANY Blast (including Mine Blasts!) detonates every live armed Mine on the board!
        if (hasChainCraterUnion && wave.provenance !== 'union-chain-crater' && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
          for (let mi = 0; mi < fight.board.length; mi++) {
            const mc = fight.board[mi];
            if (isLiveMineCard(mc) && !triggeredCardIdsThisSet.has(mc.id)) {
              triggeredCardIdsThisSet.add(mc.id);
              waveQueue.push({
                kind: 'blast',
                originSlot: mi,
                overchargeMult: 1,
                hopDepth: wave.hopDepth + 1,
                provenance: 'union-chain-crater',
                crater8: true,
                bonusDmgMult: proximityMineBlastMult(),
                sourceRefOverride: 'relic:union-chain-crater',
                sourceNameOverride: 'Chain Crater',
              });
            }
          }
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const basePerCard = (blastBranch ? 18 : 16) * liveStats.blastDamageMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

        const mineEvoBSpotAdd =
          wave.crater8 && hasLabWeapon(run, 'proximity-mine') && getLabWeaponEvoBranch(run, 'proximity-mine') === 'B'
            ? atLv(WEAPON_UPGRADES['proximity-mine'].evoBSpotPower, getLabWeaponLevel(run, 'proximity-mine')) *
              Math.max(1, effectiveWeaponTriggers(run, 'proximity-mine', weaponTrigOpts))
            : 0;

        for (const s of blastedSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          tileRaw += basePerCard * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          if (mineEvoBSpotAdd > 0) {
            addSlotPower(s, mineEvoBSpotAdd);
          }
          if (!smeltable(s) && (c.stickyCharges ?? c.health ?? 1) > 1) {
            const left = (c.stickyCharges ?? c.health ?? 2) - 1;
            fight.board[s] = { ...c, stickyCharges: left, health: left };
          } else {
            toClear.add(s);
            resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth });
          }
        }
        enqueuePopOffStampsForWave(blastedSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const blastCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.blastsThisFight += 1;
        run.stats.totalBlasts += 1;
        run.attrs.totalBlastsTriggered += 1;
        addWeaponMastery('blast-powder', blastedSlots.length);

        const blastOwnerRef = wave.sourceRefOverride ?? giverOf('blast', fight.blastsThisFight, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: liveStats.luck });

        const mineSpotSuffix = mineEvoBSpotAdd > 0 && blastedSlots.length > 0 ? ` & +${mineEvoBSpotAdd} on each spot` : '';
        pushStep({
          kind: 'blast',
          sourceRef: blastOwnerRef,
          sourceName: wave.sourceNameOverride ?? (wave.crater8 ? 'Mine Crater!' : whoIs(blastOwnerRef, run)?.name ?? 'Blast'),
          icon: 'lorc/bright-explosion',
          accent: '#EA580C',
          causeText: wave.provenance === 'mine-chain'
            ? `Nearby Mine chained: blasted ${blastedSlots.length} card${blastedSlots.length === 1 ? '' : 's'}${mineSpotSuffix}!`
            : `Blasted ${blastedSlots.length} card${blastedSlots.length === 1 ? '' : 's'}${mineSpotSuffix}!`,
          badge: `${blastCrit.isSuperCrit ? `×${Math.round(blastCrit.mult * 100) / 100} ` : blastCrit.isCrit ? 'CRIT ' : ''}BLAST +${blastCrit.dmg}`,
          damageDelta: blastCrit.dmg,
          coinsDelta: shimmerCoins,
          isCrit: blastCrit.isCrit,
          isSuperCrit: blastCrit.isSuperCrit,
          waveIndex: waveCounter,
          affectedSlots: blastedSlots,
          vfx: 'explosion',
          weaponVoiceId: 'blast-powder',
          highlightAttr: 'blast',
          sound: 'blast',
        }, tellHelpers('blast', preCritDmg / liveStats.blastDamageMult, liveStats.blastParts, blastCrit, liveStats.luck));

        if (blastCrit.isCrit) triggerOnCritPayoffs(blastedSlots, wave.hopDepth + 1);

        if (smeltedSteelSlots.length > 0) payForSmeltedSteel(smeltedSteelSlots, smeltCount);

        // Confetti Keg (`relic:union-confetti-keg`): Every Blast -> +40 damage now & Sticky card step in Phase E!
        if (hasConfettiKegUnion) {
          const kegDmg = scaleDmg(40, 'relic');
          pendingConfettiKegStickies += 1;
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:union-confetti-keg',
            sourceName: 'Confetti Keg',
            icon: 'lorc/bright-explosion',
            accent: '#DB2777',
            causeText: `Blast: +${kegDmg} damage!`,
            badge: `+${kegDmg}`,
            damageDelta: kegDmg,
            coinsDelta: 0,
            affectedSlots: blastedSlots,
            vfx: 'sparkle',
            highlightAttr: 'blast',
            sound: 'grow',
          });
        }

        // Pyro Mortar (Blast Powder Evo A): ignites on primary Blast (Lv 1..5 upgraded!)
        if (blastBranch === 'A' && wave.provenance !== 'pyro-mortar-fire' && wave.hopDepth === 0) {
          const pyroMult = atLv(WEAPON_UPGRADES['blast-powder'].evoAFirePct, getLabWeaponLevel(run, 'blast-powder')) / 100;
          waveQueue.push({
            kind: 'fire',
            originSlot: origin,
            overchargeMult: 1,
            bonusDmgMult: pyroMult,
            hopDepth: wave.hopDepth + 1,
            provenance: 'pyro-mortar-fire',
            sourceRefOverride: 'weapon:blast-powder',
            sourceNameOverride: 'Pyro Mortar',
          });
        }

        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) {
              overflowUnclearedSlots.add(s);
              overflowOrangeSlots.delete(s);
            }
          }
        }

        // Shrapnel Loom (deferred to Phase E past all multi-wave refills & Falling Tiles gravity so 0 woven Links are deleted!)
        const sl = relicCount(run, 'shrapnel-loom');
        if (sl > 0) {
          fight.blastedCardsCarry += blastedSlots.length;
          const loomChunks = Math.floor(fight.blastedCardsCarry / ITEM.shrapnelLoom.cards);
          const newLinks = loomChunks * sl;
          fight.blastedCardsCarry = fight.blastedCardsCarry % ITEM.shrapnelLoom.cards;
          if (newLinks > 0) {
            pendingShrapnelLoomLinks += newLinks;
            pendingShrapnelLoomCards += loomChunks * ITEM.shrapnelLoom.cards;
          }
        }
      } else if (wave.kind === 'fire') {
        const nextFireCount = (fight.firesThisFight ?? 0) + 1;
        const eternalBoardFire = relicCount(run, 'eternal-flame') > 0 && nextFireCount % 4 === 0;
        const flintBranch = hasLabWeapon(run, 'flint-spark') ? getLabWeaponEvoBranch(run, 'flint-spark') : null;
        // Anchor Oil-match / pop-oil Fire directly on its origin slot (preserves row-burn even after Wave 0 clears crafted Oil card!)
        const pinnedOilOrigin = Boolean(wave.hitOil) || wave.provenance === 'oil-match' || wave.provenance === 'pop-oil' || wave.provenance === 'mirror-oil';
        const origin = pinnedOilOrigin
          ? Math.max(0, Math.min(fight.board.length - 1, wave.originSlot))
          : (() => {
              // Oil first: a non-oiled hidden chest must never steal a Fire away from a live Oil Slick.
              const isOilSlot = (s: number) =>
                isLiveOilCard(fight.board[s]) ||
                Boolean(fight.oiledSlots?.includes(s) && !isCardUnmatchable(fight.board[s]) && !isBoardHazardOrBrain(fight.board[s]));
              for (let i = 0; i < fight.board.length; i++) if (isOilSlot(i)) return i;
              return chooseTargetOrigin(wave.originSlot, isOilSlot);
            })();

        const hitOil = Boolean(
          wave.hitOil ||
            isLiveOilCard(fight.board[origin]) ||
            (fight.oiledSlots?.includes(origin) && !isCardUnmatchable(fight.board[origin]) && !isBoardHazardOrBrain(fight.board[origin]))
        );
        let rawTargets: number[];
        if (wave.wholeBoard || eternalBoardFire) {
          rawTargets = Array.from({ length: fight.board.length }, (_, i) => i);
        } else if (hitOil) {
          // Oil Slick ignites whole row AND chains to every other Oil Slick on the board!
          const oilAll = new Set<number>(rowSlotsOf(origin, fight.board.length));
          for (let i = 0; i < fight.board.length; i++) {
            if (
              isLiveOilCard(fight.board[i]) ||
              (fight.oiledSlots?.includes(i) && !isCardUnmatchable(fight.board[i]) && !isBoardHazardOrBrain(fight.board[i]))
            ) {
              oilAll.add(i);
            }
          }
          rawTargets = [...oilAll];
        } else {
          const flintLv = hasLabWeapon(run, 'flint-spark') ? getLabWeaponLevel(run, 'flint-spark') : 1;
          const cardsPerFire = hasLabWeapon(run, 'flint-spark')
            ? flintBranch === 'A'
              ? atLv(WEAPON_UPGRADES['flint-spark'].evoABurnCards, flintLv)
              : atLv(WEAPON_UPGRADES['flint-spark'].burnCards, flintLv)
            : 2;
          const allSlots = Array.from({ length: fight.board.length }, (_, i) => i);
          const burnableSlots = allSlots.filter(i => !isSlotAoEImmune(fight.board[i], false));
          const immuneSlots = allSlots.filter(i => isSlotAoEImmune(fight.board[i], false));
          rawTargets = [...shuffle(burnableSlots, rng), ...shuffle(immuneSlots, rng)].slice(0, cardsPerFire);
          // A Fire aimed at the hidden chest (`chooseTargetOrigin`) always reaches it.
          if (origin === fight.hiddenChestSlot && !rawTargets.includes(origin)) {
            rawTargets = isSlotAoEImmune(fight.board[origin], false)
              ? [origin, ...rawTargets]
              : [origin, ...rawTargets].slice(0, cardsPerFire);
          }
        }

        const burnedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false));
        recordAoEHitSlots(rawTargets);
        tryCollectHiddenChest(rawTargets);
        if (burnedSlots.length === 0) continue;
        fight.firesThisFight = nextFireCount;
        totalFiresForEnemyCtx += 1;

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        // Oil Canister Lv 1..5 mult & Napalm Drum Blasts on ALL non-whiffed Oil Fires (skip double-dipping mult on `oil-match` which already carries `bonusDmgMult`!)
        let oilCanisterMult = 1;
        if (hitOil && hasLabWeapon(run, 'oil-canister')) {
          const oilLvFire = getLabWeaponLevel(run, 'oil-canister');
          const oilBrFire = getLabWeaponEvoBranch(run, 'oil-canister');
          const oilCopiesFire = Math.max(1, effectiveWeaponTriggers(run, 'oil-canister', weaponTrigOpts));
          if (wave.provenance !== 'oil-match') {
            oilCanisterMult = (oilBrFire === 'B'
              ? atLv(WEAPON_UPGRADES['oil-canister'].evoBOilMult, oilLvFire)
              : 1 + atLv(WEAPON_UPGRADES['oil-canister'].oilFireBonusPct, oilLvFire) / 100) * oilCopiesFire;
          }
          if (oilBrFire === 'B' && !pureOpticsLocked && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
            const napalmBlasts = atLv(WEAPON_UPGRADES['oil-canister'].evoBBlasts, oilLvFire) * oilCopiesFire;
            for (let oc = 0; oc < napalmBlasts; oc++) {
              waveQueue.push({
                kind: 'blast',
                originSlot: origin,
                overchargeMult: 1,
                hopDepth: wave.hopDepth + 1,
                provenance: 'napalm-drum',
                sourceRefOverride: 'weapon:oil-canister',
                sourceNameOverride: 'Napalm Drum',
              });
            }
          }
        }
        // Flint Spark Evo B (`Crucible Hearth`) multiplier is folded into `liveStats.fireDamageMult`!
        const basePerBurn = 10 * liveStats.fireDamageMult * (wave.bonusDmgMult ?? 1) * oilCanisterMult * wave.overchargeMult;

        for (const s of burnedSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          tileRaw += basePerBurn * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          addSlotPower(s, 2);
          if ((c.stickyCharges ?? c.health ?? 1) > 1) {
            const left = (c.stickyCharges ?? c.health ?? 2) - 1;
            fight.board[s] = { ...c, stickyCharges: left, health: left };
          } else {
            toClear.add(s);
            resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth });
          }
        }
        // Bug B6 FIXED: only remove actually cleared slots from `fight.oiledSlots`!
        if (hitOil && fight.oiledSlots && fight.oiledSlots.length > 0) {
          fight.oiledSlots = fight.oiledSlots.filter(slotIdx => !toClear.has(slotIdx));
        }
        enqueuePopOffStampsForWave(burnedSlots, wave, { skipOil: hitOil });
        if (hitOil) {
          for (const s of burnedSlots) {
            const c = fight.board[s];
            if (c?.stamps?.includes('oil')) triggeredCardIdsThisSet.add(c.id);
          }
        }

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const burnCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        run.attrs.totalCardsBurned += burnedSlots.length;
        addWeaponMastery('flint-spark', burnedSlots.length);

        const fireOwnerRef = eternalBoardFire
          ? 'relic:eternal-flame'
          : (wave.sourceRefOverride ?? giverOf('fire', totalFiresForEnemyCtx, run, fight, id => hasLabWeapon(run, id), { coinsEarnedSnapshot: startOfSetTotalCoins, luck: liveStats.luck }));

        const oilStoryMult =
          fireOwnerRef !== 'weapon:oil-canister'
            ? oilCanisterMult > 1
              ? oilCanisterMult
              : wave.provenance === 'oil-match' && hasLabWeapon(run, 'oil-canister') && (wave.bonusDmgMult ?? 1) > 1
                ? wave.bonusDmgMult!
                : 1
            : 1;

        pushStep({
          kind: 'fire',
          sourceRef: fireOwnerRef,
          sourceName: eternalBoardFire
            ? 'Eternal Flame!'
            : (wave.sourceNameOverride ?? (hitOil ? 'Oil Wildfire!' : (whoIs(fireOwnerRef, run)?.name ?? 'Wildfire'))),
          icon: 'lorc/fireball',
          accent: '#DC2626',
          causeText: eternalBoardFire
            ? '4th Fire: the whole board burns!'
            : `Burned ${burnedSlots.length} card${burnedSlots.length === 1 ? '' : 's'}!`,
          badge: `${burnCrit.isSuperCrit ? `×${Math.round(burnCrit.mult * 100) / 100} ` : burnCrit.isCrit ? 'CRIT ' : ''}FIRE +${burnCrit.dmg}`,
          damageDelta: burnCrit.dmg,
          coinsDelta: shimmerCoins,
          isCrit: burnCrit.isCrit,
          isSuperCrit: burnCrit.isSuperCrit,
          waveIndex: waveCounter,
          affectedSlots: burnedSlots,
          vfx: 'flame',
          weaponVoiceId: 'flint-spark',
          highlightAttr: 'fire',
          sound: 'fire',
        }, tellHelpers(
          'fire',
          preCritDmg / liveStats.fireDamageMult / oilStoryMult,
          oilStoryMult > 1
            ? [...liveStats.fireParts, { ref: 'weapon:oil-canister', mult: oilStoryMult, say: `Oil ×${Math.round(oilStoryMult * 100) / 100}` }]
            : liveStats.fireParts,
          burnCrit,
          liveStats.luck
        ));

        // Dragon Forge Relic: reacts AFTER Fire burns — adds +4 Spot Power on burned spots & +4 coins!
        if (hasDragonForgeUnion && burnedSlots.length > 0) {
          for (const s of burnedSlots) addSlotPower(s, 4);
          const dfCoins = awardCoins(4);
          pushStep({
            kind: 'slot_power',
            sourceRef: 'relic:union-dragon-forge',
            sourceName: 'Dragon Forge',
            icon: 'lorc/anvil-impact',
            accent: '#DC2626',
            causeText: `Fire: +4 on burned spots & +${dfCoins} coins!`,
            badge: `Spots +4 · +${dfCoins}¢`,
            damageDelta: 0,
            coinsDelta: dfCoins,
            affectedSlots: burnedSlots,
            vfx: 'anvil',
            highlightAttr: 'slot_power',
            sound: 'grow',
          });
        }

        if (burnCrit.isCrit) triggerOnCritPayoffs(burnedSlots, wave.hopDepth + 1);

        // Pyro Mint (+7¢!)
        const pm = relicCount(run, 'pyro-mint');
        if (pm > 0) {
          const c = awardCoins(7 * pm);
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:pyro-mint',
            sourceName: 'Pyro Mint',
            icon: 'delapouite/fire-gem',
            accent: '#DC2626',
            causeText: `Fire: +${c} coins!`,
            badge: `+${c}¢`,
            damageDelta: 0,
            coinsDelta: c,
            affectedSlots: burnedSlots,
            vfx: 'coin',
            weaponVoiceId: 'flint-spark',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        }

        // Smelter's Echo (Bug B11 FIXED: tracked independently on `attrs.smeltersEchoPct` + persists carry across floors!)
        const se = relicCount(run, 'smelters-echo');
        if (se > 0) {
          fight.burnedCardsCarry += burnedSlots.length;
          const burnChunks = Math.floor(fight.burnedCardsCarry / 10);
          const stepsGained = burnChunks * se;
          fight.burnedCardsCarry = fight.burnedCardsCarry % 10;
          asRunRt(run).burnedCardsCarry = fight.burnedCardsCarry;
          if (stepsGained > 0) {
            const added = stepsGained * 5;
            run.attrs.smeltersEchoPct = (run.attrs.smeltersEchoPct ?? 0) + added;
            pushStep({
              kind: 'echo',
              sourceRef: 'relic:smelters-echo',
              sourceName: "Smelter's Echo",
              icon: 'lorc/flame-spin',
              accent: '#9333EA',
              causeText: `Burned ${burnChunks * 10} cards: +${added}% Echo all climb!`,
              badge: `+${added}% ECHO`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: burnedSlots,
              vfx: 'sparkle',
              weaponVoiceId: 'echo-stone',
              highlightAttr: 'echo',
              sound: 'grow',
            });
          }
        }

        // Ember Tiger & Oil Canister Evo A: burned refills arrive Orange with Oil Slick!
        const forceOrangeOil = run.fighter === 'Ember Tiger' || (hasLabWeapon(run, 'oil-canister') && getLabWeaponEvoBranch(run, 'oil-canister') === 'A');
        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear, { forceOrangeOil });
          } else {
            for (const s of toClear) {
              overflowUnclearedSlots.add(s);
              if (forceOrangeOil) overflowOrangeSlots.add(s);
            }
          }
        }
      } else if (wave.kind === 'wipe') {
        // Board Wipe (`#18 B2/B5/F4a` FIXED): settles Piñata/Sticky, Glass ×2, Gold shimmer, Pop-Off stamps, oiledSlots & Co-op crystalDmg `/ partySize`!
        const wipeable = Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotAoEImmune(fight.board[i], true));
        recordAoEHitSlots(wipeable);
        tryCollectHiddenChest(wipeable);
        if (wipeable.length === 0) continue;
        totalWipesThisSet += 1;
        const smeltCount = relicCount(run, 'smelt-hammer');
        const smeltedSteelSlots: number[] = [];
        let wipeRaw = 0;
        let wipeGold = 0;
        const wipedCrystalSlots: number[] = [];
        const toClear = new Set<number>();
        for (const s of wipeable) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          wipeRaw += 9 * wave.overchargeMult * glassX;
          if (c.material === 'gold') wipeGold += 4;
          if (c.material === 'steel' && !shatteredCardIds.has(c.id)) smeltedSteelSlots.push(s);
          if (c.isCrystalLocked) wipedCrystalSlots.push(s);
          toClear.add(s);
          resolveStickyAndPinataBreak(s, c, { inPhaseB: true, hopDepth: wave.hopDepth, forceCleared: true });
        }
        enqueuePopOffStampsForWave(wipeable, wave);
        if (fight.oiledSlots && fight.oiledSlots.length > 0) {
          fight.oiledSlots = fight.oiledSlots.filter(slotIdx => !toClear.has(slotIdx));
        }
        const wipeDmg = scaleDmg(wipeRaw, 'proc');
        const wipeCoins = wipeGold > 0 ? awardCoins(wipeGold) : 0;
        const isPinataWipe = wave.provenance === 'pinata-powder-keg' || wave.sourceRefOverride === 'weapon:pinata';
        pushStep({
          kind: 'blast',
          sourceRef: wave.sourceRefOverride ?? 'board',
          sourceName: wave.sourceNameOverride ?? 'Board Wipe',
          icon: isPinataWipe ? 'delapouite/pinata' : 'delapouite/crusher',
          accent: isPinataWipe ? '#DB2777' : '#475569',
          causeText: `Board Wipe cleared ${wipeable.length} cards!`,
          badge: `WIPE +${wipeDmg}${wipeCoins > 0 ? ` · +${wipeCoins}¢` : ''}`,
          damageDelta: wipeDmg,
          coinsDelta: wipeCoins,
          waveIndex: waveCounter,
          affectedSlots: wipeable,
          vfx: 'explosion',
          weaponVoiceId: isPinataWipe ? 'pinata' : 'trash-compactor',
          highlightAttr: 'board',
          sound: 'blast',
        });

        // Settle crystal-shatter burst & coin rewards BEFORE Board Wipe refills those crystal slots (`#18 F4a`: `/ partySize` in Co-op!)
        if (wipedCrystalSlots.length > 0) {
          const isQuillBoss = Boolean(fight.enemyRuntime?.activeAbilities.includes('boss_quill_star'));
          const burstPct = isQuillBoss ? 0.10 : 0.15;
          const coinEach = isQuillBoss ? 15 : 10;
          const partyDiv = Math.max(1, opts?.partySize ?? 1);
          const crystalDmg = Math.max(1, Math.round((fight.foeMaxHp * burstPct) / partyDiv)) * wipedCrystalSlots.length;
          const crystalCoins = awardCoins(coinEach * wipedCrystalSlots.length);
          if (fight.enemyRuntime && isQuillBoss) {
            fight.enemyRuntime.activeCrystalQuills = Math.max(0, fight.enemyRuntime.activeCrystalQuills - wipedCrystalSlots.length);
          }
          pushStep(
            {
              kind: 'blast',
              sourceRef: 'card:crystal',
              sourceName: 'Crystal Shatter!',
              icon: 'lorc/shattered-glass',
              accent: '#0284C7',
              causeText: `Shattered ${wipedCrystalSlots.length} crystal lock${wipedCrystalSlots.length === 1 ? '' : 's'}!`,
              badge: `+${crystalDmg} BURST · +${crystalCoins}¢`,
              damageDelta: crystalDmg,
              coinsDelta: crystalCoins,
              affectedSlots: wipedCrystalSlots,
              vfx: 'starburst',
              highlightAttr: 'board',
              sound: 'blast',
            },
            { bypassEnemyFilter: true }
          );
        }

        if (smeltedSteelSlots.length > 0 && smeltCount > 0 && !pureOpticsLocked) payForSmeltedSteel(smeltedSteelSlots, smeltCount, 'Wiped');

        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) {
              overflowUnclearedSlots.add(s);
              overflowOrangeSlots.delete(s);
            }
          }
        }
      }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE C: POST-STREAM BOARD SETTLEMENT, MONEY CANNON, CLARITY, RE-SEEDING
    // ══════════════════════════════════════════════════════════════════════════

    if (overflowUnclearedSlots.size > 0) {
      const plainOverflow = new Set([...overflowUnclearedSlots].filter(s => !overflowOrangeSlots.has(s)));
      if (plainOverflow.size > 0) refillClearedSlots(plainOverflow);
      if (overflowOrangeSlots.size > 0) refillClearedSlots(new Set(overflowOrangeSlots), { forceOrangeOil: true });
    }

    // The shiny card pays here, so that everything that counts coins counts these too.
    for (const c of liveCards) {
      brainThisSet ||= Boolean(c.isBrainCard);
      if (!c.isGleam) continue;
      run.coins += GLEAM_WARMUP_COINS;
      run.attrs.totalCoinsEarned += GLEAM_WARMUP_COINS;
      fight.coinsEarnedThisFight += GLEAM_WARMUP_COINS;
      pushStep(
        {
          kind: 'coin', sourceRef: 'card:shiny', sourceName: 'Shiny card!', icon: 'delapouite/two-coins', accent: '#CA8A04',
          causeText: `Shiny card! +${GLEAM_WARMUP_COINS} coins!`, badge: `+${GLEAM_WARMUP_COINS}¢`, damageDelta: 0, coinsDelta: GLEAM_WARMUP_COINS,
          affectedSlots: matchedSlots, vfx: 'coin', highlightAttr: 'coins', sound: 'coin',
        },
        { bypassEnemyFilter: true }
      );
    }

    // Money Cannon: a shot for every so many coins earned in a fight (exact integer carry!)
    const coinsThisSet = fight.coinsEarnedThisFight - coinsBeforeSet;
    resolveMoneyCannonDelta(coinsThisSet, matchedSlots, raw => scaleDmg(raw, 'relic'));

    // Post-refill board manipulators (Golden Goose hatch, World Brush, Clone Mirror, Paint Roller, Clarity Lens!)
    if (!isEcho) {
      if (pendingGoldenGooseHatches.length > 0) {
        const gooseFoeAlive = squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0;
        if (gooseFoeAlive) {
          for (const hatch of pendingGoldenGooseHatches) {
          // Only target non-hazard/non-Orchard/non-Steel/matchable cards that genuinely need Holo or Gold (zero no-op hatches!).
          const eligiblePool = Array.from({ length: fight.board.length }, (_, idx) => idx).filter(
            idx => canStampBoardHolo(fight.board[idx]) || canStampBoardGold(fight.board[idx])
          );
          const untouchedEligible = eligiblePool.filter(idx => !matchedSlots.includes(idx));
          const refilledEligible = eligiblePool.filter(idx => matchedSlots.includes(idx));
          const needsBoth = (idx: number) =>
            canStampBoardHolo(fight.board[idx]) && canStampBoardGold(fight.board[idx]);
          const sortByNeedAndGlass = (pool: number[]) => [
            ...shuffle(pool.filter(idx => needsBoth(idx) && fight.board[idx].material !== 'glass'), rng),
            ...shuffle(pool.filter(idx => !needsBoth(idx) && fight.board[idx].material !== 'glass'), rng),
            ...shuffle(pool.filter(idx => fight.board[idx].material === 'glass'), rng),
          ];
          const untouched = [
            ...sortByNeedAndGlass(untouchedEligible),
            ...sortByNeedAndGlass(refilledEligible),
          ];
          const shinePerProc = atLv(WEAPON_UPGRADES['golden-goose'].shineCount, hatch.lv);
          const shineTotal = hatch.copies * shinePerProc;
          const hatched: number[] = [];
          let hatchedHolo = 0;
          let hatchedGold = 0;
          for (let g = 0; g < shineTotal; g++) {
            const target = untouched[g];
            if (target === undefined) break;
            const tgtCard = fight.board[target];
            const addHolo = canStampBoardHolo(tgtCard);
            const addGold = canStampBoardGold(tgtCard);
            if (!addHolo && !addGold) continue;
            if (hatch.branch === 'A') {
              fight.board[target] = {
                ...tgtCard,
                ...(addHolo ? { holo: true } : {}),
                ...(addGold ? { material: 'gold' as const } : {}),
              };
              if (addHolo) hatchedHolo += 1;
              if (addGold) hatchedGold += 1;
            } else if (addHolo && (!addGold || rng() < 0.5)) {
              fight.board[target] = { ...tgtCard, holo: true };
              hatchedHolo += 1;
            } else {
              fight.board[target] = { ...tgtCard, material: 'gold' };
              hatchedGold += 1;
            }
            hatched.push(target);
          }
          const perEggDmg = hatch.branch === 'A'
            ? atLv(WEAPON_UPGRADES['golden-goose'].evoAEggDmg, hatch.lv)
            : atLv(WEAPON_UPGRADES['golden-goose'].eggDmg, hatch.lv);
          const gooseDmg = scaleDmg(perEggDmg * hatch.copies, 'weapon');
          const styleWord =
            hatch.branch === 'A'
              ? hatchedHolo > 0 && hatchedGold > 0
                ? 'Holo and Gold'
                : hatchedGold > 0
                  ? 'Gold'
                  : 'Holo'
              : hatchedHolo > 0 && hatchedGold > 0
                ? 'Holo or Gold'
                : hatchedGold > 0
                  ? 'Gold'
                  : 'Holo';
          pushStep({
            kind: 'luck',
            sourceRef: 'weapon:golden-goose',
            sourceName: weaponStepName(run, 'golden-goose'),
            icon: 'delapouite/golden-egg',
            accent: '#CA8A04',
            causeText: hatched.length > 0
              ? `You left the Egg: +${gooseDmg} damage & ${hatched.length} ${styleWord} card${hatched.length === 1 ? '' : 's'}!`
              : `You left the Egg: +${gooseDmg} damage!`,
            badge: `HATCH +${gooseDmg}`,
            damageDelta: gooseDmg,
            coinsDelta: 0,
            affectedSlots: hatched.length > 0 ? hatched : [Math.min(hatch.eggSlot, fight.board.length - 1)],
            vfx: 'coin',
            weaponVoiceId: 'golden-goose',
            highlightAttr: 'luck',
            sound: 'luck',
          });
          }
        }
        pendingGoldenGooseHatches.length = 0;
      }

      const allNonOrchard = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel'
      );

      // World Brush (Lv 1..5 upgraded — burst hits now before Echoes; paint, Holo and Gold land in Phase E!)
      const brushCopies = effectiveWeaponTriggers(run, 'world-brush', weaponTrigOpts);
      const brushFoeAlive = squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0;
      if (brushFoeAlive && brushCopies > 0 && allNonOrchard.length > 0) {
        const brushBranch = getLabWeaponEvoBranch(run, 'world-brush');
        const brushLv = getLabWeaponLevel(run, 'world-brush');
        const baseBrushPct = atLv(WEAPON_UPGRADES['world-brush'].paintDmgPct, brushLv);
        if (colorActive || brushBranch !== null || baseBrushPct > 0) {
          const rawChancePct = brushBranch === 'B'
            ? atLv(WEAPON_UPGRADES['world-brush'].evoBChancePct, brushLv)
            : brushBranch === 'A'
              ? atLv(WEAPON_UPGRADES['world-brush'].evoAChancePct, brushLv)
              : atLv(WEAPON_UPGRADES['world-brush'].chancePct, brushLv);
          const chance = Math.min(1, (rawChancePct / 100) * brushCopies);
          if (rng() < chance) {
            // Paint with the last tapped card's real color, skipping Full Wild / Color-Wild cards (their color is hidden).
            pendingWorldBrush = { branch: brushBranch, copies: brushCopies, lv: brushLv, color: pickVisibleCardColor(liveCards), colorActive };
            addWeaponMastery('world-brush', 1);
            const dmgPct = brushBranch === 'B'
              ? atLv(WEAPON_UPGRADES['world-brush'].evoBDmgPct, brushLv)
              : brushBranch === 'A'
                ? atLv(WEAPON_UPGRADES['world-brush'].evoADmgPct, brushLv)
                : baseBrushPct;
            const brushBurst = dmgPct > 0 ? scaleDmg(rawBaseCore * (dmgPct / 100) * brushCopies, 'weapon') : 0;
            if (brushBurst > 0) {
              pushStep({
                kind: 'board',
                sourceRef: 'weapon:world-brush',
                sourceName: weaponStepName(run, 'world-brush'),
                icon: 'delapouite/palette',
                accent: '#C026D3',
                causeText: `Brush stroke: +${brushBurst} damage!`,
                badge: `+${brushBurst}`,
                damageDelta: brushBurst,
                coinsDelta: 0,
                affectedSlots: matchedSlots,
                vfx: 'starburst',
                weaponVoiceId: 'paint-roller',
                highlightAttr: 'board',
                sound: 'rainbow',
              });
            }
          }
        }
      }

      // Clone Mirror (Lv 1..5 upgraded; permanent deck duplication keeping ALL card effects — runs even on KO Matches!)
      const cloneCopies = effectiveWeaponTriggers(run, 'clone-mirror', weaponTrigOpts);
      if (cloneCopies > 0 && !cloneAnchorPreSnap.boardCard.isWild) {
        const cloneBranch = getLabWeaponEvoBranch(run, 'clone-mirror');
        const cloneLv = getLabWeaponLevel(run, 'clone-mirror');
        const chancePct = cloneBranch === 'A'
          ? atLv(WEAPON_UPGRADES['clone-mirror'].evoAChancePct, cloneLv)
          : atLv(WEAPON_UPGRADES['clone-mirror'].chancePct, cloneLv);
        const perCount = cloneBranch === 'A'
          ? atLv(WEAPON_UPGRADES['clone-mirror'].evoACopies, cloneLv)
          : atLv(WEAPON_UPGRADES['clone-mirror'].copies, cloneLv);
        const guaranteedIdenticalB = cloneBranch === 'B' && t.isAllSameEverything;
        let procs = 0;
        for (let tr = 0; tr < cloneCopies; tr++) {
          if (tr === 0 && guaranteedIdenticalB) {
            procs += 1;
          } else if (rng() * 100 < chancePct) {
            procs += 1;
          }
        }
        if (procs > 0) {
          // A same-Match Copy Mark (Wave 0) rewrote this card's deck DNA: clone the card the player
          // actually matched (`canonicalPre`), never a hybrid of old live traits + overwritten deck traits.
          const anchorDeckId = cloneAnchorPreSnap.boardCard.deckCardId;
          const anchorRewrittenByCopy = Boolean(anchorDeckId && mirrorTargetDeckIds.has(anchorDeckId));
          const liveCanonical = anchorDeckId && !anchorRewrittenByCopy
            ? deckState.deck.find(d => d.id === anchorDeckId)
            : undefined;
          const evoADmg = cloneBranch === 'A' ? atLv(WEAPON_UPGRADES['clone-mirror'].evoACopyDmg, cloneLv) : 0;
          const template = buildClonedDeckCardTemplate({
            boardCard: cloneAnchorPreSnap.boardCard,
            canonical: liveCanonical ?? cloneAnchorPreSnap.canonicalPre,
            liveCanonical,
            activeAttributes: cloneAnchorPreSnap.activeAttributes,
            simplifiedTrait: cloneAnchorPreSnap.simplifiedTrait,
            wasOiledSlot: cloneAnchorPreSnap.wasOiledSlot,
            sapBonus: relicCount(run, 'double-dip-sap'),
            addHolo: cloneBranch === 'A',
            addBonusPoints: evoADmg,
          });
          const ins = insertPermanentDeckClones(
            deckState,
            template,
            perCount * procs,
            `deck-clone-f${fight.floor}-m${fight.matches}`,
            rng
          );
          if (ins.addedCards.length > 0) {
            deckState = ins.deckState;
            run.deck = deckState.deck;
            fight.deckState = deckState;
            const addedN = ins.addedCards.length;
            const copyWord = addedN === 1 ? 'copy' : 'copies';
            const cloneCauseText = cloneBranch === 'A'
              ? `Added ${addedN} permanent Holo (+${evoADmg}) ${copyWord} of your 3rd card to your deck!`
              : guaranteedIdenticalB
                ? `Identical Match: added ${addedN} permanent ${copyWord} of your 3rd card to your deck!`
                : `Added ${addedN} permanent ${copyWord} of your 3rd card to your deck!`;
            addWeaponMastery('clone-mirror', 1);
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:clone-mirror',
              sourceName: weaponStepName(run, 'clone-mirror'),
              icon: 'lorc/twin-shell',
              accent: '#0E7490',
              causeText: cloneCauseText,
              badge: cloneBranch === 'A' ? `+${addedN} Holo deck!` : `+${addedN} to deck!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [cloneAnchorPreSnap.slot],
              vfx: cloneBranch === 'A' ? 'starburst' : 'sparkle',
              weaponVoiceId: 'twin-seed',
              highlightAttr: 'clones',
              sound: 'holo',
            });
          }
        }
      }

      // Paint Roller: deferred to Phase E so Clarity Lens (which may drop Color!) and Echoes resolve first!
      const foeAlivePostC = squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0;
      const paintCopies = effectiveWeaponTriggers(run, 'paint-roller', weaponTrigOpts);
      if (foeAlivePostC && paintCopies > 0) {
        pendingPaintRoller = {
          branch: getLabWeaponEvoBranch(run, 'paint-roller'),
          copies: paintCopies,
          lv: getLabWeaponLevel(run, 'paint-roller'),
          color: pickVisibleCardColor(liveCards),
          colorActive,
          allSameColor,
          matchedSlots: [...matchedSlots],
        };
      }

      // Clarity Lens (Bug B12 FIXED: filters out `hero.requiredTrait`, keeps `baseAttributes.length` for trait multiplier, and restores traits when expired!)
      if (fight.clarityMatchesLeft > 0) {
        fight.clarityMatchesLeft -= 1;
        if (fight.clarityMatchesLeft === 0) {
          const prevActive = [...fight.activeAttributes];
          fight.simplifiedTrait = null;
          fight.activeAttributes = [...fight.baseAttributes];
          fight.board = adaptBoardForTraits(fight.board, prevActive, fight.activeAttributes, rng, seqRef, deckState.deck);
        }
      }
      if (
        squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0 &&
        ownedGearCount(run, 'clarity-lens') > 0 &&
        fight.matches % 3 === 0
      ) {
        const reqAttr = normalizeRequiredTrait(getLabFighterPassive(run.fighter).requiredTrait);
        const candidates = fight.baseAttributes.filter(a => a !== reqAttr);
        if (fight.baseAttributes.length >= 3 && candidates.length > 0) {
          const traitToDrop = pickOne(candidates, rng);
          fight.simplifiedTrait = traitToDrop;
          fight.clarityMatchesLeft = 2;
          fight.activeAttributes = fight.baseAttributes.filter(a => a !== traitToDrop);
          fight.board = fight.board.map(c => ({
            ...c,
            ...(traitToDrop === 'shape' ? { shape: 'oval' as const } : {}),
            ...(traitToDrop === 'color' ? { color: 'red' as const } : {}),
            ...(traitToDrop === 'number' ? { number: 1 as const } : {}),
            ...(traitToDrop === 'shading' ? { shading: 'solid' as const } : {}),
          }));
          pushStep({
            kind: 'clarity',
            sourceRef: 'relic:clarity-lens',
            sourceName: 'Clarity Lens',
            icon: 'lorc/magnifying-glass',
            accent: '#0284C7',
            causeText: `Turned off ${TRAIT_DISPLAY_NAME[traitToDrop]} for 2 Matches while keeping full ${fight.baseAttributes.length}-trait damage!`,
            badge: '1 trait less!',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i),
            vfx: 'sparkle',
            weaponVoiceId: 'clarity-lens',
            highlightAttr: 'board',
            sound: 'clarity',
          });
        }
      }
    }
    // Card Lasso Evo A (Rope Corral): stamp bonusPoints onto surviving trapped slots AFTER Phase-B AoE & refills on BOTH manual Matches and Echoes!
    if (pendingCardLassoA.length > 0) {
      const lassoFoeAlive = squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0;
      if (lassoFoeAlive) {
        for (const entry of pendingCardLassoA) {
          const poweredSlots: number[] = [];
          for (const ts of entry.slots) {
            const card = fight.board[ts];
            if (!card || card.material === 'steel' || isCardUnmatchable(card)) continue;
            fight.board[ts] = { ...card, bonusPoints: (card.bonusPoints ?? 0) + entry.pwrAdd };
            poweredSlots.push(ts);
          }
          if (poweredSlots.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:card-lasso',
              sourceName: weaponStepName(run, 'card-lasso'),
              icon: 'delapouite/lasso',
              accent: '#B45309',
              causeText: `Lasso powered ${poweredSlots.length} card${poweredSlots.length === 1 ? '' : 's'} (+${entry.pwrAdd} damage each)!`,
              badge: `+${entry.pwrAdd} ×${poweredSlots.length}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: poweredSlots,
              vfx: 'sparkle',
              weaponVoiceId: 'card-lasso',
              highlightAttr: 'board',
              sound: 'grow',
            });
          }
        }
      }
      pendingCardLassoA.length = 0;
    }
    // Trait Sculptor pulls deck cards on BOTH manual Matches and Echoes — emit outside `if (!isEcho)` so Echo pulls aren't silent!
    if (traitSculptorSlots.length > 0) {
      const uniqueSlots = [...new Set(traitSculptorSlots)];
      pushStep({
        kind: 'board',
        sourceRef: 'relic:trait-sculptor',
        sourceName: 'Trait Sculptor',
        icon: 'lorc/vortex',
        accent: '#6D28D9',
        causeText: `Pulled ${uniqueSlots.length} matching card${uniqueSlots.length === 1 ? '' : 's'} from your deck!`,
        badge: `Sculpted ${uniqueSlots.length}`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: uniqueSlots,
        vfx: 'sparkle',
        highlightAttr: 'board',
        sound: 'grow',
      });
      traitSculptorSlots.length = 0;
    }

    // Tiered Deck-Safe Solvency & Trait Projection Gate before Echoes!
    fight.deckState = deckState;
    finalizeLabBoardState(fight, run, rng);
    deckState = fight.deckState!;
    if (hasLabWeapon(run, 'neat-freak')) {
      sortBoardNeatFreakInPlace(fight);
      resyncBoardMetadataSlots(fight);
    }

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
      fight.prevMatchColors = liveCards.map(c => c.color);
      fight.prevMatchShapes = liveCards.map(c => c.shape);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE D: BOUNDED LINEAR ECHO CHAIN (Each Match/Echo rolls once for next Echo up to maxEchoDepth:
    //          max 2 base / max 3 Chain Reaction — honors "Echoes can Echo 1 more time" with ZERO exponential tree!)
    // ══════════════════════════════════════════════════════════════════════════
    if (!isEcho && depth === 0 && currentTargetHpBefore - totalDamage > 0) {
      let echoesFired = 0;
      while (echoesFired < maxEchoDepth && currentTargetHpBefore - totalDamage > 0) {
        const bonusThisEcho = Math.max(0, bonusEchoPctThisMatch);
        const echoStatsNow = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });
        const effEchoPct = echoStatsNow.echoPct + bonusThisEcho;
        const overflowEchoMult =
          effEchoPct > maxEchoDepth * 100
            ? 1 + Math.min(0.5, (effEchoPct - maxEchoDepth * 100) / 400)
            : 1;
        const guaranteedExtra = echoesFired < extraEchoesThisSet;
        const echoSrc = guaranteedExtra
          ? extraEchoSources[echoesFired]
          : bonusThisEcho > 0
            ? bonusEchoSourceRef
            : undefined;
        if (!guaranteedExtra) {
          const rolledNext = rollMultiProcCount(effEchoPct, rng, 1, { fight, channel: 'echo' });
          if (rolledNext <= 0) break;
          bonusEchoPctThisMatch = Math.max(0, bonusEchoPctThisMatch - 100);
          if (bonusEchoPctThisMatch <= 0) bonusEchoSourceRef = undefined;
        }
        // Exclude hazards BEFORE slicing `limit: 32` so an early-slot Spike/Bomb never starves Echoes on dense boards!
        const orchardFreeSets = findValidLabSets(fight.board, fight.activeAttributes, {
          avoidOrchard: true,
          avoidHazards: true,
          limit: 32,
        });
        const safeSets = orchardFreeSets.length > 0
          ? orchardFreeSets
          : findValidLabSets(fight.board, fight.activeAttributes, { avoidHazards: true, limit: 32 });
        if (safeSets.length === 0) break;
        echoesFired += 1;
        fight.echoesThisFight += 1;
        run.stats.totalEchoes += 1;
        const resolvedEchoSrc =
          echoSrc ??
          giverOf('echo', fight.echoesThisFight, run, fight, id => hasLabWeapon(run, id), {
            coinsEarnedSnapshot: startOfSetTotalCoins,
            luck: echoStatsNow.luck,
          });
        executeSingleSet(safeSets[0], echoesFired, overflowEchoMult, resolvedEchoSrc);
      }

      const foeSurvivesPhaseD = squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0;

      // ════════════════════════════════════════════════════════════════════════
      // PHASE E: POST-ECHO BOARD-SPAWNER REPLENISHMENT & CORGI BALL CONSERVATION
      // (`#18 D1`/`A1`/`A3`/`B7`/`D3` FIXED: runs ONCE after all Echoes finish!)
      // ════════════════════════════════════════════════════════════════════════
      if (foeSurvivesPhaseD) {
        // Stack Magnet + Crossbow Sight target marks additively (Lv 1..5 upgraded!) without double-counting Crossbow's match-triggered `pendingCrossbowAMarks`!
        const wantMagnetRep = hasLabWeapon(run, 'magnet')
          ? atLv(getLabWeaponEvoBranch(run, 'magnet') === 'A' ? WEAPON_UPGRADES.magnet.evoAMarks : WEAPON_UPGRADES.magnet.marks, getLabWeaponLevel(run, 'magnet')) *
            Math.max(1, effectivePassiveWeaponCount(run, 'magnet'))
          : 0;
        const wantXbowRep = hasLabWeapon(run, 'crossbow-sight')
          ? atLv(getLabWeaponEvoBranch(run, 'crossbow-sight') === 'A' ? WEAPON_UPGRADES['crossbow-sight'].evoAMarks : WEAPON_UPGRADES['crossbow-sight'].marks, getLabWeaponLevel(run, 'crossbow-sight')) *
            Math.max(1, effectivePassiveWeaponCount(run, 'crossbow-sight'))
          : 0;
        const xbowRepNeeded = Math.max(0, wantXbowRep - pendingCrossbowAMarks);
        const totalWantTargetMarks = Math.min(fight.board.length, wantMagnetRep + xbowRepNeeded);
        if (totalWantTargetMarks > 0) {
          const liveTargetMarks = fight.board.filter(c => !isCardUnmatchable(c) && Boolean(c.marked || c.magnet)).length;
          if (liveTargetMarks < totalWantTargetMarks) {
            stampFreshMarks(fight.board, Math.min(fight.board.length, totalWantTargetMarks - liveTargetMarks), rng, liveTrapSlotSet(fight));
          }
        }

        if (hasLabWeapon(run, 'pinata')) {
          const pinCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'pinata'));
          const pinBranchRep = getLabWeaponEvoBranch(run, 'pinata');
          const pinLvRep = getLabWeaponLevel(run, 'pinata');
          const wantPinatas = pinBranchRep === 'B' ? 2 : 1;
          const curPinatas = fight.board.filter(c => !isCardUnmatchable(c) && !isBoardHazardOrBrain(c) && Boolean(c.bounty)).length;
          if (curPinatas < wantPinatas) {
            const needPinatas = wantPinatas - curPinatas;
            const pinTrapSlots = liveTrapSlotSet(fight);
            const baseEligible = Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                !fight.board[i].bounty &&
                !isCardUnmatchable(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isBoardHazardOrBrain(fight.board[i]) &&
                !pinTrapSlots.has(i)
            );
            const isCleanToy = (c: LabCard) => !c.isWild && !hasLabWildMask(c) && !c.isGoldenBall;
            const avail = [
              ...shuffle(baseEligible.filter(i => isCleanToy(fight.board[i]) && !isLabCardMarked(fight.board[i])), rng),
              ...shuffle(baseEligible.filter(i => isCleanToy(fight.board[i]) && isLabCardMarked(fight.board[i])), rng),
              ...shuffle(baseEligible.filter(i => !isCleanToy(fight.board[i])), rng),
            ].slice(0, needPinatas);
            const evoAMultRep = pinBranchRep === 'A' ? atLv(WEAPON_UPGRADES.pinata.evoAMult, pinLvRep) : 1;
            const pinRespawnBounty = Math.round(
              (atLv(WEAPON_UPGRADES.pinata.bountyDmg, pinLvRep) * pinCopiesRep + (fight.pinataBonusDmg ?? 0)) * evoAMultRep
            );
            for (const slotIdx of avail) {
              const hits = 2 + sapCount;
              fight.board[slotIdx] = {
                ...fight.board[slotIdx],
                health: hits,
                stickyCharges: hits,
                bounty: pinRespawnBounty,
              };
            }
          }
        }

        if (hasLabWeapon(run, 'mirror-splitter')) {
          const msCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'mirror-splitter'));
          const msLvRep = getLabWeaponLevel(run, 'mirror-splitter');
          const wantMirrors = Math.min(
            fight.board.length,
            atLv(getLabWeaponEvoBranch(run, 'mirror-splitter') === 'A' ? WEAPON_UPGRADES['mirror-splitter'].evoAMirrors : WEAPON_UPGRADES['mirror-splitter'].mirrors, msLvRep) * msCopiesRep
          );
          const curMirrors = fight.board.filter(c => isMirrorSplitterCard(c)).length;
          if (curMirrors < wantMirrors) {
            const msTrapSlots = liveTrapSlotSet(fight);
            const avail = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i =>
                  !isSlotOrchard(fight.board[i]) &&
                  !isMirrorSplitterCard(fight.board[i]) &&
                  !isCardUnmatchable(fight.board[i]) &&
                  fight.board[i].material !== 'steel' &&
                  !isBoardHazardOrBrain(fight.board[i]) &&
                  !msTrapSlots.has(i)
              ),
              rng
            ).slice(0, wantMirrors - curMirrors);
            for (const s of avail) fight.board[s] = { ...fight.board[s], isMirrorSplitter: true } as LabBoardCard;
          }
        }

        if (hasLabWeapon(run, 'proximity-mine') && !pureOpticsLocked) {
          const pmCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'proximity-mine'));
          const pmLvRep = getLabWeaponLevel(run, 'proximity-mine');
          const wantMines = Math.min(
            fight.board.length,
            atLv(getLabWeaponEvoBranch(run, 'proximity-mine') === 'A' ? WEAPON_UPGRADES['proximity-mine'].evoAMines : WEAPON_UPGRADES['proximity-mine'].mines, pmLvRep) * pmCopiesRep
          );
          const curMines = fight.board.filter(c => isLiveMineCard(c)).length;
          if (curMines < wantMines) {
            const pmTrapSlots = liveTrapSlotSet(fight);
            const mineCand = Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                !fight.board[i].stamps?.includes('powder') &&
                !isCardUnmatchable(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isBoardHazardOrBrain(fight.board[i]) &&
                !pmTrapSlots.has(i)
            );
            const avail = [
              ...shuffle(mineCand.filter(i => !isLabCardMarked(fight.board[i])), rng),
              ...shuffle(mineCand.filter(i => isLabCardMarked(fight.board[i])), rng),
            ].slice(0, wantMines - curMines);
            for (const s of avail) fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'powder'] };
          }
        }

        if (hasLabWeapon(run, 'oil-canister') && !pureOpticsLocked) {
          const oilCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'oil-canister'));
          const oilLvRep = getLabWeaponLevel(run, 'oil-canister');
          const wantOil = Math.min(
            fight.board.length,
            atLv(getLabWeaponEvoBranch(run, 'oil-canister') === 'A' ? WEAPON_UPGRADES['oil-canister'].evoAOilCards : WEAPON_UPGRADES['oil-canister'].oilCards, oilLvRep) * oilCopiesRep
          );
          const curOil = fight.board.filter(
            (c, i) => isLiveOilCard(c) || Boolean(fight.oiledSlots?.includes(i) && !isCardUnmatchable(c) && !isBoardHazardOrBrain(c))
          ).length;
          if (curOil < wantOil) {
            const oilTrapSlots = liveTrapSlotSet(fight);
            const avail = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i =>
                  !isSlotOrchard(fight.board[i]) &&
                  !fight.board[i].stamps?.includes('oil') &&
                  !isCardUnmatchable(fight.board[i]) &&
                  fight.board[i].material !== 'steel' &&
                  !isBoardHazardOrBrain(fight.board[i]) &&
                  !oilTrapSlots.has(i)
              ),
              rng
            ).slice(0, wantOil - curOil);
            for (const s of avail) {
              fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'oil'] };
              if (!fight.oiledSlots?.includes(s)) fight.oiledSlots = [...(fight.oiledSlots ?? []), s];
            }
          }
        }

        const linkCopies = effectiveWeaponTriggers(run, 'link-stone', weaponTrigOpts);
        if (linkCopies > 0) {
          const isLinkEvoA = getLabWeaponEvoBranch(run, 'link-stone') === 'A';
          const linkLvRep = getLabWeaponLevel(run, 'link-stone');
          const linksPerTrig = isLinkEvoA
            ? atLv(WEAPON_UPGRADES['link-stone'].evoALinks, linkLvRep)
            : atLv(WEAPON_UPGRADES['link-stone'].links, linkLvRep);
          const weaveCount = linksPerTrig * linkCopies;
          const beforeLinks = fight.connections.length;
          const addedSlots = weaveLabLinks(weaveCount, isLinkEvoA);
          const actualAdded = Math.max(0, fight.connections.length - beforeLinks);
          if (actualAdded > 0 && addedSlots.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'weapon:link-stone',
              sourceName: weaponStepName(run, 'link-stone'),
              icon: 'lorc/linked-rings',
              accent: '#0D9488',
              causeText: `${actualAdded} new Link${actualAdded === 1 ? '' : 's'}!`,
              badge: `+${actualAdded} Link${actualAdded === 1 ? '' : 's'}`,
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

        // Post-Phase-E bonus Marks / Sticky / Holo / Links / Promoted Relic Board Mutations stack ON TOP of base replenishment (never erased by Phase B Waves!)
        if (pendingMarkSpreadCount > 0) {
          const msMarked = stampFreshMarks(fight.board, Math.min(fight.board.length, pendingMarkSpreadCount), rng, liveTrapSlotSet(fight));
          if (msMarked.length > 0) {
            pushStep({
              kind: 'mark',
              sourceRef: 'relic:mark-spread',
              sourceName: 'Ink Blotter',
              icon: 'lorc/magnet-blast',
              accent: '#BE123C',
              causeText: `Matched a Mark: Marked ${msMarked.length} more card${msMarked.length === 1 ? '' : 's'}!`,
              badge: `+${msMarked.length} Mark${msMarked.length === 1 ? '' : 's'}`,
              say: `+${msMarked.length} Mark${msMarked.length === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: msMarked,
              vfx: 'sparkle',
              highlightAttr: 'marks',
              sound: 'stamp',
            });
          }
          pendingMarkSpreadCount = 0;
        }
        if (pendingCrossbowAMarks > 0) {
          stampFreshMarks(fight.board, Math.min(fight.board.length, pendingCrossbowAMarks), rng, liveTrapSlotSet(fight));
          pendingCrossbowAMarks = 0;
        }
        if (pendingBountyCorralMarks > 0) {
          const bcMarked = stampFreshMarks(fight.board, Math.min(fight.board.length, pendingBountyCorralMarks), rng, liveTrapSlotSet(fight));
          if (bcMarked.length > 0) {
            pushStep({
              kind: 'mark',
              sourceRef: 'relic:union-bounty-corral',
              sourceName: 'Bounty Corral',
              icon: 'delapouite/lasso',
              accent: '#BE123C',
              causeText: `Marked ${bcMarked.length} more card${bcMarked.length === 1 ? '' : 's'}!`,
              badge: `+${bcMarked.length} Mark${bcMarked.length === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: bcMarked,
              vfx: 'sparkle',
              highlightAttr: 'marks',
              sound: 'stamp',
            });
          }
          pendingBountyCorralMarks = 0;
        }
        if (pendingShrapnelLoomLinks > 0) {
          const linksBefore = fight.connections.length;
          const addedSlots = weaveLabLinks(pendingShrapnelLoomLinks, getLabWeaponEvoBranch(run, 'link-stone') === 'A');
          const actualLinks = Math.max(0, fight.connections.length - linksBefore);
          if (actualLinks > 0 && addedSlots.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:shrapnel-loom',
              sourceName: 'Shrapnel Loom',
              icon: 'lorc/linked-rings',
              accent: '#0F766E',
              causeText: `${pendingShrapnelLoomCards} cards blasted: ${actualLinks} new Link${actualLinks === 1 ? '' : 's'}!`,
              badge: `+${actualLinks} Link${actualLinks === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: addedSlots,
              vfx: 'zap',
              weaponVoiceId: 'connector',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          pendingShrapnelLoomLinks = 0;
          pendingShrapnelLoomCards = 0;
        }
        if (pendingTarDetonatorSticky > 0) {
          const stickTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampStickyCard(fight.board[i]) && (fight.board[i].stickyCharges ?? 0) === 0
            ),
            rng
          ).slice(0, pendingTarDetonatorSticky);
          for (const stSlot of stickTargets) {
            const hits = 2 + sapCount;
            fight.board[stSlot] = { ...fight.board[stSlot], stickyCharges: hits, health: hits };
          }
          if (stickTargets.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:tar-detonator',
              sourceName: 'Amber Detonator',
              icon: 'delapouite/sticky-boot',
              accent: '#B45309',
              causeText: `Turned ${stickTargets.length} card${stickTargets.length === 1 ? '' : 's'} Sticky!`,
              badge: `+${stickTargets.length} Sticky`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: stickTargets,
              vfx: 'sparkle',
              highlightAttr: 'board',
              sound: 'stamp',
            });
          }
          pendingTarDetonatorSticky = 0;
        }
        if (pendingEchoStoneAHolos > 0) {
          const echoHolos = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampBoardHolo(fight.board[i])
            ),
            rng
          ).slice(0, pendingEchoStoneAHolos);
          for (const hs of echoHolos) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          if (echoHolos.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'weapon:echo-stone',
              sourceName: weaponStepName(run, 'echo-stone'),
              icon: 'lorc/echo-ripples',
              accent: '#7C3AED',
              causeText: `An Echo turned ${echoHolos.length} card${echoHolos.length === 1 ? '' : 's'} Holo!`,
              badge: `${echoHolos.length} Holo card${echoHolos.length === 1 ? '' : 's'}!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: echoHolos,
              vfx: 'sparkle',
              weaponVoiceId: 'echo-stone',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          pendingEchoStoneAHolos = 0;
        }
        if (pendingChaosShardAHolos > 0) {
          const chaosHolos = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampBoardHolo(fight.board[i])
            ),
            rng
          ).slice(0, pendingChaosShardAHolos);
          for (const hs of chaosHolos) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          if (chaosHolos.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'weapon:chaos-shard',
              sourceName: weaponStepName(run, 'chaos-shard'),
              icon: 'lorc/bouncing-sword',
              accent: '#7C3AED',
              causeText: `Bounce turned ${chaosHolos.length === 1 ? 'a card' : `${chaosHolos.length} cards`} Holo!`,
              badge: `${chaosHolos.length} Holo!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: chaosHolos,
              vfx: 'sparkle',
              weaponVoiceId: 'chaos-shard',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          pendingChaosShardAHolos = 0;
        }
        if (pendingSunbeamLensHolos > 0) {
          const sunbeamHolos = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampBoardHolo(fight.board[i])
            ),
            rng
          ).slice(0, pendingSunbeamLensHolos);
          for (const hs of sunbeamHolos) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          if (sunbeamHolos.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'weapon:mirror-splitter',
              sourceName: weaponStepName(run, 'mirror-splitter'),
              icon: 'lorc/mirror-mirror',
              accent: '#0284C7',
              causeText: `The Mirror Laser turned ${sunbeamHolos.length} card${sunbeamHolos.length === 1 ? '' : 's'} Holo!`,
              badge: `${sunbeamHolos.length} Holo!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: sunbeamHolos,
              vfx: 'sparkle',
              weaponVoiceId: 'mirror-splitter',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          pendingSunbeamLensHolos = 0;
        }
        if (pendingTwinMintHolo > 0) {
          const holoTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampBoardHolo(fight.board[i])
            ),
            rng
          ).slice(0, pendingTwinMintHolo);
          for (const hs of holoTargets) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          if (holoTargets.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'relic:twin-mint',
              sourceName: 'Mirror Mint',
              icon: 'lorc/mirror-mirror',
              accent: '#0E7490',
              causeText: `3 identical cards turned ${holoTargets.length} card${holoTargets.length === 1 ? '' : 's'} Holo!`,
              badge: `${holoTargets.length} Holo!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: holoTargets,
              vfx: 'sparkle',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          pendingTwinMintHolo = 0;
        }
        if (deferredPinataACraters.length > 0) {
          const pinataHoloSet = new Set<number>();
          for (const craterOrigin of deferredPinataACraters) {
            for (const nb of crater8Of(craterOrigin, fight.board.length)) {
              if (
                canStampBoardHolo(fight.board[nb])
              ) {
                fight.board[nb] = { ...fight.board[nb], holo: true };
                pinataHoloSet.add(nb);
              }
            }
          }
          const pinataHolos = [...pinataHoloSet];
          if (pinataHolos.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'weapon:pinata',
              sourceName: weaponStepName(run, 'pinata'),
              icon: 'delapouite/pinata',
              accent: '#DB2777',
              causeText: `Piñata burst turned ${pinataHolos.length} nearby card${pinataHolos.length === 1 ? '' : 's'} Holo!`,
              badge: `${pinataHolos.length} Holo!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: pinataHolos,
              vfx: 'sparkle',
              weaponVoiceId: 'pinata',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          deferredPinataACraters.length = 0;
        }
        if (deferredMuralRows.length > 0) {
          if (fight.activeAttributes.includes('color')) {
            const muralPaintedSet = new Set<number>();
            for (const mr of deferredMuralRows) {
              for (const rs of mr.row) {
                if (
                  fight.board[rs] &&
                  !isSlotOrchard(fight.board[rs]) &&
                  fight.board[rs].material !== 'steel' &&
                  !fight.board[rs].isWild &&
                  !fight.board[rs].wildMask?.color &&
                  !isCardUnmatchable(fight.board[rs])
                ) {
                  if (fight.board[rs].color !== mr.color) {
                    fight.board[rs] = { ...fight.board[rs], color: mr.color, twinOf: undefined };
                  }
                  muralPaintedSet.add(rs);
                }
              }
            }
            const muralPainted = [...muralPaintedSet];
            if (muralPainted.length > 0) {
              pushStep({
                kind: 'board',
                sourceRef: 'relic:union-mural-master',
                sourceName: 'Mural Master',
                icon: 'delapouite/palette',
                accent: '#C026D3',
                causeText: `Painted ${muralPainted.length} card${muralPainted.length === 1 ? '' : 's'} in the row!`,
                badge: `Painted ${muralPainted.length}`,
                damageDelta: 0,
                coinsDelta: 0,
                affectedSlots: muralPainted,
                vfx: 'sparkle',
                highlightAttr: 'board',
                sound: 'holo',
              });
            }
          }
          deferredMuralRows.length = 0;
        }
        if (pendingBoltRefillPool > 0) {
          if (fight.activeAttributes.includes('shape')) {
            const boltEligible = (i: number) =>
              Boolean(fight.board[i]) &&
              !isSlotOrchard(fight.board[i]) &&
              fight.board[i].material !== 'steel' &&
              !fight.board[i].isWild &&
              !fight.board[i].wildMask?.shape &&
              !isCardUnmatchable(fight.board[i]) &&
              !isBoardHazardOrBrain(fight.board[i]) &&
              fight.board[i].shape !== 'squiggle';
            // Shared Phase-E Math.max refill pool (Capybara 2 / Rally Horn 2 / Overvolt Coil 3+):
            // Ensure at least `pendingBoltRefillPool` of the refilled matched spots hold fresh bolts
            // (counting naturally drawn bolts in matchedSlots so board bolt density never inflates),
            // falling back to other eligible board spots if a matched spot is unmatchable/orchard.
            // Only matchable, visible bolts count toward the promise (same eligibility as the refill targets).
            const alreadyBoltsInMatched = matchedSlots.filter(
              i =>
                isVisibleBoltCard(fight.board[i]) &&
                !isSlotOrchard(fight.board[i]) &&
                !isBoardHazardOrBrain(fight.board[i]) &&
                fight.board[i].material !== 'steel'
            ).length;
            const needBolts = Math.max(0, pendingBoltRefillPool - alreadyBoltsInMatched);
            if (needBolts > 0) {
              const matchedNonBolts = matchedSlots.filter(boltEligible);
              const restNonBolts = shuffle(
                Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i) && boltEligible(i)),
                rng
              );
              const targets = [...matchedNonBolts, ...restNonBolts].slice(0, needBolts);
              for (const bs of targets) {
                fight.board[bs] = { ...fight.board[bs], shape: 'squiggle', twinOf: undefined };
              }
            }
          }
          pendingBoltRefillPool = 0;
        }
        if (pendingStreamerPinataLinks > 0) {
          const beforeSpLinks = fight.connections.length;
          const spAdded = weaveLabLinks(pendingStreamerPinataLinks, true);
          const spCount = Math.max(0, fight.connections.length - beforeSpLinks);
          if (spCount > 0 && spAdded.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:union-streamer-pinata',
              sourceName: 'Streamer Piñata',
              icon: 'lorc/linked-rings',
              accent: '#DB2777',
              causeText: `Wove ${spCount} new Link${spCount === 1 ? '' : 's'}!`,
              badge: `+${spCount} Link${spCount === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: spAdded,
              vfx: 'ring',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          pendingStreamerPinataLinks = 0;
        }
        if (pendingWovenGridLinks > 0) {
          const beforeWgLinks = fight.connections.length;
          const wgAdded = weaveLabLinks(pendingWovenGridLinks, true);
          const wgCount = Math.max(0, fight.connections.length - beforeWgLinks);
          if (wgCount > 0 && wgAdded.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:union-woven-grid',
              sourceName: 'Woven Grid',
              icon: 'lorc/linked-rings',
              accent: '#0891B2',
              causeText: `Wove ${wgCount} new Link${wgCount === 1 ? '' : 's'}!`,
              badge: `+${wgCount} Link${wgCount === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: wgAdded,
              vfx: 'zap',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          pendingWovenGridLinks = 0;
        }
        if (pendingVoltaicTetherLinks > 0) {
          const beforeVtLinks = fight.connections.length;
          const vtAdded = weaveLabLinks(pendingVoltaicTetherLinks, true);
          const vtCount = Math.max(0, fight.connections.length - beforeVtLinks);
          if (vtCount > 0 && vtAdded.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:union-voltaic-tether',
              sourceName: 'Voltaic Tether',
              icon: 'lorc/tesla-coil',
              accent: '#0F766E',
              causeText: `Wove ${vtCount} new Link${vtCount === 1 ? '' : 's'}!`,
              badge: `+${vtCount} Link${vtCount === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: vtAdded,
              vfx: 'zap',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          pendingVoltaicTetherLinks = 0;
        }
        if (pendingPinballTetherLinks > 0) {
          const beforePtLinks = fight.connections.length;
          const ptAdded = weaveLabLinks(pendingPinballTetherLinks, true);
          const ptCount = Math.max(0, fight.connections.length - beforePtLinks);
          if (ptCount > 0 && ptAdded.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'relic:union-pinball-tether',
              sourceName: 'Pinball Tether',
              icon: 'lorc/chained-arrow-heads',
              accent: '#4F46E5',
              causeText: `Wove ${ptCount} new Link${ptCount === 1 ? '' : 's'}!`,
              badge: `+${ptCount} Link${ptCount === 1 ? '' : 's'}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: ptAdded,
              vfx: 'zap',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          pendingPinballTetherLinks = 0;
        }
        if (pendingSolarRefineryOils > 0) {
          const srTrapSlots = liveTrapSlotSet(fight);
          const oilTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isCardUnmatchable(fight.board[i]) &&
                !isBoardHazardOrBrain(fight.board[i]) &&
                !srTrapSlots.has(i) &&
                !fight.board[i].stamps?.includes('oil')
            ),
            rng
          ).slice(0, pendingSolarRefineryOils);
          for (const os of oilTargets) {
            fight.board[os] = { ...fight.board[os], stamps: [...(fight.board[os].stamps ?? []), 'oil'] };
            if (!fight.oiledSlots?.includes(os)) fight.oiledSlots = [...(fight.oiledSlots ?? []), os];
          }
          if (oilTargets.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:union-solar-refinery',
              sourceName: 'Solar Refinery',
              icon: 'trioevo/oil-spill',
              accent: '#EA580C',
              causeText: `Oiled ${oilTargets.length} fresh card${oilTargets.length === 1 ? '' : 's'}!`,
              badge: `+${oilTargets.length} Oil!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: oilTargets,
              vfx: 'sparkle',
              weaponVoiceId: 'oil-canister',
              highlightAttr: 'fire',
              sound: 'stamp',
            });
          }
          pendingSolarRefineryOils = 0;
        }
        if (pendingChainCraterMines > 0) {
          const ccTrapSlots = liveTrapSlotSet(fight);
          const mineTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isCardUnmatchable(fight.board[i]) &&
                !isBoardHazardOrBrain(fight.board[i]) &&
                !ccTrapSlots.has(i) &&
                !fight.board[i].stamps?.includes('powder')
            ),
            rng
          ).slice(0, pendingChainCraterMines);
          for (const ms of mineTargets) {
            fight.board[ms] = { ...fight.board[ms], stamps: [...(fight.board[ms].stamps ?? []), 'powder'] };
          }
          if (mineTargets.length > 0) {
            pushStep({
              kind: 'blast',
              sourceRef: 'relic:union-chain-crater',
              sourceName: 'Chain Crater',
              icon: 'trioevo/proximity-mine',
              accent: '#EA580C',
              causeText: `Planted ${mineTargets.length} fresh Mine${mineTargets.length === 1 ? '' : 's'}!`,
              badge: `+${mineTargets.length} Mine${mineTargets.length === 1 ? '' : 's'}!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: mineTargets,
              vfx: 'ring',
              weaponVoiceId: 'proximity-mine',
              highlightAttr: 'blast',
              sound: 'blast',
            });
          }
          pendingChainCraterMines = 0;
        }
        if (pendingConfettiKegStickies > 0) {
          const kegStickTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampStickyCard(fight.board[i]) && (fight.board[i].stickyCharges ?? 0) === 0
            ),
            rng
          ).slice(0, pendingConfettiKegStickies);
          for (const ks of kegStickTargets) {
            const hits = 2 + sapCount;
            fight.board[ks] = { ...fight.board[ks], stickyCharges: hits, health: hits };
          }
          if (kegStickTargets.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:union-confetti-keg',
              sourceName: 'Confetti Keg',
              icon: 'lorc/bright-explosion',
              accent: '#DB2777',
              causeText: `Turned ${kegStickTargets.length} card${kegStickTargets.length === 1 ? '' : 's'} Sticky!`,
              badge: `+${kegStickTargets.length} Sticky`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: kegStickTargets,
              vfx: 'sparkle',
              highlightAttr: 'board',
              sound: 'stamp',
            });
          }
          pendingConfettiKegStickies = 0;
        }
        if (pendingGildedDragonHolos > 0) {
          const dragTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => canStampBoardHolo(fight.board[i])
            ),
            rng
          ).slice(0, pendingGildedDragonHolos);
          for (const hs of dragTargets) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          if (dragTargets.length > 0) {
            pushStep({
              kind: 'holo',
              sourceRef: 'relic:union-gilded-dragon',
              sourceName: 'Gilded Dragon',
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `Turned ${dragTargets.length} card${dragTargets.length === 1 ? '' : 's'} Holo!`,
              badge: `${dragTargets.length} Holo!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: dragTargets,
              vfx: 'sparkle',
              highlightAttr: 'holo',
              sound: 'holo',
            });
          }
          pendingGildedDragonHolos = 0;
        }
        if (pendingTwinKaleidoscopeAnchor && pendingTwinKaleidoscopeCount > 0) {
          const tkAnchor = pendingTwinKaleidoscopeAnchor;
          const tkPool = Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i =>
              !isSlotOrchard(fight.board[i]) &&
              fight.board[i].material !== 'steel' &&
              !fight.board[i].isWild &&
              !hasLabWildMask(fight.board[i]) &&
              !isCardUnmatchable(fight.board[i]) &&
              !isBoardHazardOrBrain(fight.board[i])
          );
          // Prefer slots not already in a Twin pair so Twin Kaleidoscope never breaks an existing pair.
          const tkFresh = shuffle(tkPool.filter(i => !fight.board[i].twinOf), rng);
          const tkFallback = shuffle(tkPool.filter(i => Boolean(fight.board[i].twinOf)), rng);
          const tkTargets = [...tkFresh, ...tkFallback].slice(0, pendingTwinKaleidoscopeCount);
          const ownsTwinSeed = hasLabWeapon(run, 'twin-seed');
          const tkLivePartnerId =
            ownsTwinSeed && tkTargets.length === 1
              ? fight.board.find(
                  (c, idx) =>
                    idx !== tkTargets[0] &&
                    !c.isWild &&
                    !hasLabWildMask(c) &&
                    !isCardUnmatchable(c) &&
                    !isBoardHazardOrBrain(c) &&
                    !isSlotAoEImmune(c, false) &&
                    fight.activeAttributes.every(attr => c[attr] === tkAnchor[attr])
                )?.id
              : undefined;
          for (let ti = 0; ti < tkTargets.length; ti++) {
            const ts = tkTargets[ti];
            const partnerSlot = tkTargets.length >= 2 ? tkTargets[ti === 0 ? 1 : 0] : undefined;
            const twinId = partnerSlot !== undefined ? fight.board[partnerSlot].id : tkLivePartnerId;
            fight.board[ts] = {
              ...fight.board[ts],
              shape: tkAnchor.shape,
              color: tkAnchor.color,
              number: tkAnchor.number,
              shading: tkAnchor.shading,
              twinOf: ownsTwinSeed ? twinId : undefined,
            };
          }
          if (tkTargets.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:union-twin-kaleidoscope',
              sourceName: 'Twin Kaleidoscope',
              icon: 'delapouite/gemini',
              accent: '#0E7490',
              causeText: `Copied your last card onto ${tkTargets.length} spot${tkTargets.length === 1 ? '' : 's'}!`,
              badge: `${tkTargets.length} cop${tkTargets.length === 1 ? 'y' : 'ies'}!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: tkTargets,
              vfx: 'sparkle',
              highlightAttr: 'clones',
              sound: 'holo',
            });
          }
          pendingTwinKaleidoscopeAnchor = null;
          pendingTwinKaleidoscopeCount = 0;
        }
        if (pendingPaintRoller) {
          const pr = pendingPaintRoller;
          const liveColorActive = pr.colorActive && fight.activeAttributes.includes('color');
          const paintCount = pr.branch === 'A'
            ? atLv(WEAPON_UPGRADES['paint-roller'].evoAPaintCount, pr.lv)
            : atLv(WEAPON_UPGRADES['paint-roller'].paintCount, pr.lv);
          const holoCountA = atLv(WEAPON_UPGRADES['paint-roller'].evoAHoloCount, pr.lv);
          const powerAdd = (pr.branch === 'A'
            ? atLv(WEAPON_UPGRADES['paint-roller'].evoAPaintDmg, pr.lv)
            : atLv(WEAPON_UPGRADES['paint-roller'].paintDmg, pr.lv)) * pr.copies;
          const isPaintEligible = (s: number) =>
            Boolean(fight.board[s]) &&
            !isSlotOrchard(fight.board[s]) &&
            fight.board[s].material !== 'steel' &&
            !fight.board[s].isWild &&
            !isCardUnmatchable(fight.board[s]) &&
            !isBoardHazardOrBrain(fight.board[s]);
          const orthoNeighbors = shuffle(
            [...new Set(pr.matchedSlots.flatMap(s => neighborsOf(s, fight.board.length)))].filter(isPaintEligible),
            rng
          );
          const orthoSet = new Set(orthoNeighbors);
          const spillPool = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !orthoSet.has(i) && isPaintEligible(i)),
            rng
          );
          const targets = [...orthoNeighbors, ...spillPool].slice(0, paintCount);
          const holoQuota = pr.branch === 'A' ? holoCountA : pr.branch === 'B' && pr.allSameColor ? targets.length : 0;
          const newlyHoloSet = new Set<number>(
            holoQuota > 0
              ? targets.filter(pt => canStampBoardHolo(fight.board[pt])).slice(0, holoQuota)
              : []
          );
          let paintedColorCount = 0;
          for (const pt of targets) {
            const makeHolo = newlyHoloSet.has(pt);
            const canPaintColor = liveColorActive && !fight.board[pt].wildMask?.color;
            const colorChanged = canPaintColor && fight.board[pt].color !== pr.color;
            if (canPaintColor) paintedColorCount += 1;
            fight.board[pt] = {
              ...fight.board[pt],
              ...(colorChanged ? { color: pr.color, twinOf: undefined } : {}),
              bonusPoints: (fight.board[pt].bonusPoints ?? 0) + powerAdd,
              ...(makeHolo ? { holo: true } : {}),
            };
          }
          const paintHoloCount = newlyHoloSet.size;
          if (targets.length > 0) {
            const colorName = pr.color === 'red' ? 'Orange' : pr.color === 'green' ? 'Blue' : 'Purple';
            const detailSuffix = `(+${powerAdd} damage each${paintHoloCount > 0 ? `, ${paintHoloCount} Holo` : ''})!`;
            const causeText =
              paintedColorCount > 0
                ? paintedColorCount < targets.length
                  ? `Painted ${paintedColorCount} card${paintedColorCount === 1 ? '' : 's'} ${colorName} & boosted ${targets.length} ${detailSuffix}`
                  : `Painted ${paintedColorCount} card${paintedColorCount === 1 ? '' : 's'} ${colorName} ${detailSuffix}`
                : `Boosted ${targets.length} card${targets.length === 1 ? '' : 's'} ${detailSuffix}`;
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:paint-roller',
              sourceName: weaponStepName(run, 'paint-roller'),
              icon: 'delapouite/paint-roller',
              accent: '#C026D3',
              causeText,
              badge: paintedColorCount > 0 ? `Painted ${paintedColorCount}` : `+${powerAdd} ×${targets.length}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: targets,
              vfx: 'sparkle',
              weaponVoiceId: 'paint-roller',
              highlightAttr: 'board',
              sound: 'holo',
            });
          }
          pendingPaintRoller = null;
        }
        if (pendingWorldBrush) {
          const wb = pendingWorldBrush;
          const wbPool = Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel' && !isCardUnmatchable(fight.board[i])
          );
          const paintedSlots: number[] = [];
          // Re-check the LIVE traits: a later Clarity Lens may have dropped Color since Phase C queued this paint.
          if (wb.colorActive && fight.activeAttributes.includes('color')) {
            for (const s of wbPool) {
              if (fight.board[s].isWild || fight.board[s].wildMask?.color) continue;
              if (fight.board[s].color !== wb.color) {
                fight.board[s] = { ...fight.board[s], color: wb.color, twinOf: undefined };
              }
              paintedSlots.push(s);
            }
          }
          const holoApplied: number[] = [];
          const goldApplied: number[] = [];
          if (wb.branch === 'A') {
            const holoWant = atLv(WEAPON_UPGRADES['world-brush'].evoAHoloCount, wb.lv) * wb.copies;
            for (const hs of shuffle(wbPool.filter(i => canStampBoardHolo(fight.board[i])), rng).slice(0, holoWant)) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
              holoApplied.push(hs);
            }
          } else if (wb.branch === 'B') {
            const goldWant = atLv(WEAPON_UPGRADES['world-brush'].evoBGoldCount, wb.lv) * wb.copies;
            const goldPool = wbPool.filter(i => canStampBoardGold(fight.board[i]));
            for (const gs of shuffle(goldPool, rng).slice(0, goldWant)) {
              fight.board[gs] = { ...fight.board[gs], material: 'gold' };
              goldApplied.push(gs);
            }
          }
          const turned = wb.branch === 'B' ? goldApplied : holoApplied;
          const turnedWord = wb.branch === 'B' ? 'Gold' : 'Holo';
          const turnedText = turned.length > 0 ? `${turned.length} card${turned.length === 1 ? '' : 's'} ${turnedWord}` : '';
          const wbCause = paintedSlots.length > 0
            ? turnedText ? `Painted the board & turned ${turnedText}!` : 'Painted the whole board like your last card!'
            : turnedText ? `Turned ${turnedText}!` : '';
          const wbAffected = [...new Set([...paintedSlots, ...turned])];
          if (wbCause && wbAffected.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:world-brush',
              sourceName: weaponStepName(run, 'world-brush'),
              icon: 'delapouite/palette',
              accent: '#C026D3',
              causeText: wbCause,
              badge: paintedSlots.length > 0 ? 'New colors!' : `${turned.length} ${turnedWord}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: wbAffected,
              vfx: 'starburst',
              weaponVoiceId: 'paint-roller',
              highlightAttr: 'board',
              sound: 'rainbow',
            });
          }
          pendingWorldBrush = null;
        }
        if (pendingGildedCanvasPaints > 0 || pendingGildedCanvasGolds > 0) {
          const gcPool = Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i =>
              !isSlotOrchard(fight.board[i]) &&
              fight.board[i].material !== 'steel' &&
              !fight.board[i].isWild &&
              !isCardUnmatchable(fight.board[i])
          );
          const gcPaintPool = gcPool.filter(i => !fight.board[i].wildMask?.color);
          const gcDiffColor = pendingGildedCanvasColor
            ? shuffle(gcPaintPool.filter(i => fight.board[i].color !== pendingGildedCanvasColor), rng)
            : [];
          const gcSameColor = pendingGildedCanvasColor
            ? shuffle(gcPaintPool.filter(i => fight.board[i].color === pendingGildedCanvasColor), rng)
            : shuffle(gcPaintPool, rng);
          const paintedSlots =
            pendingGildedCanvasColorActive &&
            fight.activeAttributes.includes('color') &&
            pendingGildedCanvasColor &&
            pendingGildedCanvasPaints > 0
              ? [...gcDiffColor, ...gcSameColor].slice(0, pendingGildedCanvasPaints)
              : [];
          for (const ps of paintedSlots) {
            if (fight.board[ps].color !== pendingGildedCanvasColor) {
              fight.board[ps] = { ...fight.board[ps], color: pendingGildedCanvasColor!, twinOf: undefined };
            }
          }
          const goldApplied: number[] = [];
          if (pendingGildedCanvasGolds > 0) {
            // Turn freshly painted cards Gold first ("paint 3 cards & turn 2 of them Gold"), falling back to other eligible slots!
            const paintedGoldCand = paintedSlots.filter(i => canStampBoardGold(fight.board[i]));
            const paintedSet = new Set(paintedSlots);
            const otherGoldCand = shuffle(
              gcPool.filter(i => !paintedSet.has(i) && canStampBoardGold(fight.board[i])),
              rng
            );
            for (const gs of [...paintedGoldCand, ...otherGoldCand].slice(0, pendingGildedCanvasGolds)) {
              fight.board[gs] = { ...fight.board[gs], material: 'gold' };
              goldApplied.push(gs);
            }
          }
          const gcAffected = [...new Set([...paintedSlots, ...goldApplied])];
          const gcGoldText = goldApplied.length > 0 ? `${goldApplied.length} card${goldApplied.length === 1 ? '' : 's'} Gold` : '';
          const gcCause = paintedSlots.length > 0
            ? gcGoldText
              ? `Painted ${paintedSlots.length} card${paintedSlots.length === 1 ? '' : 's'} & turned ${gcGoldText}!`
              : `Painted ${paintedSlots.length} card${paintedSlots.length === 1 ? '' : 's'}!`
            : gcGoldText
              ? `Turned ${gcGoldText}!`
              : '';
          if (gcCause && gcAffected.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:union-gilded-canvas',
              sourceName: 'Gilded Canvas',
              icon: 'delapouite/paint-roller',
              accent: '#CA8A04',
              causeText: gcCause,
              badge: goldApplied.length > 0 ? `${goldApplied.length} Gold!` : `Painted ${paintedSlots.length}`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: gcAffected,
              vfx: 'sparkle',
              highlightAttr: 'coins',
              sound: 'holo',
            });
          }
          pendingGildedCanvasColor = null;
          pendingGildedCanvasColorActive = false;
          pendingGildedCanvasPaints = 0;
          pendingGildedCanvasGolds = 0;
        }
        if (pendingPaintedPinataHolos > 0 || pendingPaintedPinataColor !== null) {
          const nonOrch = Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel' && !fight.board[i].isWild && !isCardUnmatchable(fight.board[i])
          );
          const paintedSlots: number[] = [];
          if (pendingPaintedPinataColorActive && fight.activeAttributes.includes('color') && pendingPaintedPinataColor) {
            for (const i of nonOrch) {
              if (fight.board[i].wildMask?.color) continue;
              if (fight.board[i].color !== pendingPaintedPinataColor) {
                fight.board[i] = { ...fight.board[i], color: pendingPaintedPinataColor, twinOf: undefined };
              }
              paintedSlots.push(i);
            }
          }
          let pHolos: number[] = [];
          if (pendingPaintedPinataHolos > 0) {
            pHolos = shuffle(nonOrch.filter(i => canStampBoardHolo(fight.board[i])), rng).slice(0, pendingPaintedPinataHolos);
            for (const hs of pHolos) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
            }
          }
          const holoText = pHolos.length > 0 ? `${pHolos.length} card${pHolos.length === 1 ? '' : 's'} Holo` : '';
          const ppCause = paintedSlots.length > 0
            ? holoText ? `Painted the board & turned ${holoText}!` : 'Painted the whole board!'
            : holoText ? `Turned ${holoText}!` : '';
          const ppAffected = [...new Set([...paintedSlots, ...pHolos])];
          if (ppCause && ppAffected.length > 0) {
            pushStep({
              kind: 'board',
              sourceRef: 'relic:union-painted-pinata',
              sourceName: 'Fiesta Mural',
              icon: 'delapouite/pinata',
              accent: '#C026D3',
              causeText: ppCause,
              badge: pHolos.length > 0 ? `${pHolos.length} Holo!` : 'New colors!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: ppAffected,
              vfx: 'starburst',
              weaponVoiceId: 'paint-roller',
              highlightAttr: 'board',
              sound: 'rainbow',
            });
          }
          pendingPaintedPinataColor = null;
          pendingPaintedPinataColorActive = false;
          pendingPaintedPinataHolos = 0;
        }

        // Corgi Golden Ball unconditional conservation invariant (`#18 B7/D3`)!
        ensureCorgiGoldenBall(fight, run, rng);

        fight.deckState = deckState;
        finalizeLabBoardState(fight, run, rng);
        deckState = fight.deckState!;
        if (hasLabWeapon(run, 'neat-freak')) {
          sortBoardNeatFreakInPlace(fight);
          resyncBoardMetadataSlots(fight);
        }
      }
    }

    // Confetti Nova permanent deck Holos run OUTSIDE the KO gate so floor-winning Sticky breaks NEVER lose permanent upgrades!
    if (!isEcho && depth === 0 && pendingConfettiNovaHolos > 0) {
      let remainingCN = pendingConfettiNovaHolos;
      let actualUpgraded = 0;
      const cnBoardSlots: number[] = [];
      if (squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0) {
        // One eligibility for board & deck: never hazards, and only real deck cards (ephemeral proxies upgrade nothing).
        const cnTargets = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => canStampBoardHolo(fight.board[i]) && !isTwinHazard(fight.board[i]) && Boolean(fight.board[i].deckCardId)
          ),
          rng
        );
        for (const hs of cnTargets) {
          if (remainingCN <= 0) break;
          const id = fight.board[hs].deckCardId!;
          if (!mutatePermanentDeckCard(id, c => { c.holo = true; })) continue;
          fight.board[hs] = { ...fight.board[hs], holo: true };
          cnBoardSlots.push(hs);
          actualUpgraded += 1;
          remainingCN -= 1;
        }
      }
      if (remainingCN > 0) {
        const deckPool = shuffle(
          deckState.deck.filter(
            c => !c.holo && c.material !== 'steel' && !c.isTrapSpike && !c.isCursedChest && !c.isBombedChest
          ),
          rng
        ).slice(0, remainingCN);
        for (const dc of deckPool) {
          if (mutatePermanentDeckCard(dc.id, c => { c.holo = true; })) actualUpgraded += 1;
        }
      }
      if (actualUpgraded > 0) {
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:confetti-nova',
          sourceName: 'Confetti Nova',
          icon: 'delapouite/present',
          accent: '#DB2777',
          causeText: `Cleared a Sticky card: ${actualUpgraded} card${actualUpgraded === 1 ? '' : 's'} turn${actualUpgraded === 1 ? 's' : ''} Holo for good!`,
          badge: `${actualUpgraded} Holo`,
          say: `${actualUpgraded} Holo for good`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: cnBoardSlots,
          vfx: 'sparkle',
          highlightAttr: 'holo',
          sound: 'holo',
        });
      }
      pendingConfettiNovaHolos = 0;
    }

    // Silence unused variable warning when Count Cadence only increments replays
    void countCadenceTriggered;
  };

  executeSingleSet(selectedCards, 0, 1);
  // Nothing after the Match (Phoenix wipes, Crystal Shatter, Dares) may wear its untold multipliers.
  untold = [];

  // Peak Boss Phase-2 Transformation Gate: a shifting Boss crossing its shift threshold (e.g. 85% HP)
  // triggers Phase 2 immediately while letting normal overkill bleed through down to <=50% HP
  // (preventing silent 8k+ damage deletion at 85% while still blocking a Phase-1 1-shot skip!).
  const effectivePhaseFloorPct =
    fight.enemy.shiftAtHpPct !== undefined ? Math.min(fight.enemy.shiftAtHpPct, 0.5) : 0;
  const bossPhaseFloor =
    fight.enemy.isBoss &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp > Math.floor(fight.foeMaxHp * fight.enemy.shiftAtHpPct)
      ? Math.max(1, Math.floor(fight.foeMaxHp * effectivePhaseFloorPct))
      : 0;
  // Strict 1-KO-per-Set cap on multi-foe Endless waves: excess damage stops at 0 on the current
  // enemy and NEVER bleeds into the enemies waiting behind it (at least N matches for N foes!).
  if (hasMultiSquad && fight.squadHps) {
    const nextTargetHp = Math.max(0, currentTargetHpBefore - totalDamage);
    fight.squadHps[activeSquadIdx] = nextTargetHp;
    fight.foeHp = Math.max(bossPhaseFloor, squadBehindFloor + nextTargetHp);
  } else {
    fight.foeHp = Math.max(bossPhaseFloor, fight.foeHp - totalDamage);
  }

  const prevPhoenixBeforePost = Boolean(fight.phoenixUsedThisFight);
  const prevNineLivesBeforePost = Boolean(fight.nineLivesUsedThisFight);

  // ── Post-Set Active Enemy & Peak Boss Resolution (`enemyEngine.ts`) ────────
  const enemySetCtx: EnemySetContext = {
    matchedSlots: openingSlots,
    matchedCards: liveSelected,
    matchedCardIds: liveSelected.map(c => c.id),
    activeAttributes: fight.activeAttributes,
    isRainbow: openingWasRainbow,
    isAllUnique: openingWasAllUnique,
    isCrit: anyCritThisSet,
    isEcho: Boolean(opts?.isEcho),
    isMirrorWave: Boolean(opts?.isMirrorWave),
    blastsTriggered: totalBlastsThisSet,
    firesTriggered: totalFiresForEnemyCtx,
    wipesTriggered: totalWipesThisSet,
    aoeHitSlots: [...aoeHitSlotsThisSet],
    aoeHitCardIds: [...aoeHitCardIdsThisSet],
    heroId: run.fighter,
    partySize: opts?.partySize ?? 1,
    foeDefeated: fight.foeHp <= 0,
    brainMatched: brainThisSet,
  };
  const enemyPost = applyEnemyOnSetResolved(fight, enemySetCtx, rng, {
    difficulty: run.difficulty,
    run,
    coopMode: opts?.coopMode,
    elapsedMs: fight.elapsedMs,
    keepTrait: normalizeRequiredTrait(getLabFighterPassive(run.fighter).requiredTrait),
    squadFloor: squadBehindFloor,
    currentTargetAbility,
  });
  fight.board = enemyPost.fight.board;
  fight.foeHp = enemyPost.fight.foeHp;
  fight.shields = enemyPost.fight.shields;
  fight.stolenCoinsPot = enemyPost.fight.stolenCoinsPot;
  fight.activeTrapSlots = enemyPost.fight.activeTrapSlots;
  fight.caged = enemyPost.fight.caged;
  fight.phoenixUsedThisFight = enemyPost.fight.phoenixUsedThisFight;
  fight.nineLivesUsedThisFight = enemyPost.fight.nineLivesUsedThisFight;
  fight.enemyRuntime = enemyPost.enemyRuntime;
  if (enemyPost.run) {
    run.coins = enemyPost.run.coins;
    run.hearts = enemyPost.run.hearts;
    run.attrs.nineLives = enemyPost.run.attrs.nineLives;
  }

  // Mid-wave squad member KO: strip defeated foe's ability & hazards and promote the next enemy!
  let squadKo: LabMatchResult['squadKo'];
  const allFoeEvents = [...enemyPost.events];
  if (hasMultiSquad && fight.squadHps) {
    const postTargetHp = Math.max(0, fight.foeHp - squadBehindFloor);
    fight.squadHps[activeSquadIdx] = postTargetHp;
    if (postTargetHp <= 0 && activeSquadIdx < activeSquad.length - 1) {
      const ko = knockOutSquadMember(fight, activeSquadIdx, deckState.deck, run.difficulty);
      fight.board = ko.fight.board;
      fight.activeTrapSlots = ko.fight.activeTrapSlots;
      fight.squadIndex = ko.fight.squadIndex;
      fight.squadHps = ko.fight.squadHps;
      fight.enemyAbilityId = ko.fight.enemyAbilityId;
      fight.enemyRuntime = ko.enemyRuntime;
      if (ko.event) allFoeEvents.push(ko.event);
      if (ko.nextMember) {
        squadKo = {
          index: activeSquadIdx,
          name: activeSquad[activeSquadIdx].name,
          nextName: ko.nextMember.name,
          remaining: activeSquad.length - (activeSquadIdx + 1),
        };
      }
    }
  }

  const spikeEvt = enemyPost.events.find(e => e.type === 'spike_hit');
  if (spikeEvt) {
    const spikedSlots = openingSlots.filter((_s, idx) => Boolean(liveSelected[idx]?.isTrapSpike));
    const spikeAffected = spikedSlots.length > 0 ? spikedSlots : openingSlots;
    const fullyBlocked = enemyPost.shieldsBroken > 0 && enemyPost.heartsLost === 0;
    const hasTardigrade = relicCount(run, 'tardigrade-shell') > 0;
    if (fullyBlocked) {
      pushStep(
        {
          kind: 'shield',
          sourceRef: hasTardigrade ? 'relic:tardigrade-shell' : 'foe:spike_trapper',
          sourceName: hasTardigrade ? 'Tardigrade Ward' : 'Shield',
          icon: hasTardigrade ? 'lorc/turtle-shell' : 'lorc/checked-shield',
          accent: '#15803D',
          causeText: 'Your Shield blocked the spikes!',
          badge: 'Blocked!',
          say: 'Blocked!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: spikeAffected,
          vfx: 'shield',
          highlightAttr: 'shields',
          sound: 'shield',
        },
        { bypassEnemyFilter: true }
      );
    } else {
      const enemySpawnsSpikes = Boolean(
        fight.enemyRuntime?.activeAbilities.includes('spike_trapper') ||
          (fight.enemyRuntime?.activeAbilities.includes('boss_tri_hydra') &&
            labDifficulty(run.difficulty).trapDensity > 0)
      );
      const fromTardigrade = hasTardigrade && !enemySpawnsSpikes;
      const spikeRevived =
        (!prevPhoenixBeforePost && Boolean(fight.phoenixUsedThisFight)) ||
        (!prevNineLivesBeforePost && Boolean(fight.nineLivesUsedThisFight));
      const heartLossTxt =
        enemyPost.heartsLost > 0
          ? `−${enemyPost.heartsLost} heart${enemyPost.heartsLost === 1 ? '' : 's'}`
          : 'Spikes!';
      const spikeCause =
        spikeRevived && enemyPost.heartsLost > 0
          ? `Spikes! −${enemyPost.heartsLost} heart${enemyPost.heartsLost === 1 ? '' : 's'}!`
          : spikeEvt.message;
      pushStep(
        {
          kind: 'board',
          sourceRef: fromTardigrade ? 'relic:tardigrade-shell' : 'foe:spike_trapper',
          sourceName: fromTardigrade ? 'Tardigrade Ward' : 'Spike Trap',
          icon: fromTardigrade ? 'lorc/turtle-shell' : 'lorc/claw-slashes',
          accent: '#DC2626',
          causeText: spikeCause,
          badge: heartLossTxt,
          say: heartLossTxt,
          bad: true,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: spikeAffected,
          vfx: 'ring',
          sound: 'price',
        },
        { bypassEnemyFilter: true }
      );
    }
  }

  const enemyBurstDmg = enemyPost.crystalBurstDamage;
  const enemyBonusCoins = enemyPost.pickpocketCoinsReturned;
  if (enemyBonusCoins > 0) {
    run.attrs.totalCoinsEarned += enemyBonusCoins;
    fight.coinsEarnedThisFight += enemyBonusCoins;
  }
  if (enemyBurstDmg > 0 || enemyBonusCoins > 0) {
    pushStep(
      {
        kind: enemyBurstDmg > 0 ? 'blast' : 'coin',
        sourceRef: enemyBurstDmg > 0 ? 'card:crystal' : 'card:purse',
        sourceName: enemyBurstDmg > 0 ? 'Crystal broken!' : 'Your coins!',
        icon: enemyBurstDmg > 0 ? 'lorc/shattered-glass' : 'delapouite/two-coins',
        accent: enemyBurstDmg > 0 ? '#0284C7' : '#CA8A04',
        causeText: enemyPost.events.find(e => e.damageDelta || e.coinsDelta)?.message ?? '',
        badge: `${enemyBurstDmg > 0 ? `+${enemyBurstDmg}` : ''}${enemyBurstDmg > 0 && enemyBonusCoins > 0 ? ' · ' : ''}${enemyBonusCoins > 0 ? `+${enemyBonusCoins}¢` : ''}`,
        damageDelta: enemyBurstDmg,
        coinsDelta: enemyBonusCoins,
        affectedSlots: openingSlots,
        vfx: enemyBurstDmg > 0 ? 'starburst' : 'coin',
        highlightAttr: enemyBurstDmg > 0 ? 'board' : 'coins',
        sound: enemyBurstDmg > 0 ? 'blast' : 'coin',
      },
      { bypassEnemyFilter: true }
    );
  }

  // Void-Maw Omega stagger board regrow (capped strictly at `targetLabBoardSize(run)` & respecting `simplifiedTrait`!)
  const maxRegrowCap = Math.min(LAB_MAX_BOARD, targetLabBoardSize(run));
  if (enemyPost.boardRegrowRequested > 0 && fight.board.length < maxRegrowCap) {
    const nextSize = Math.min(maxRegrowCap, fight.board.length + enemyPost.boardRegrowRequested);
    const wake = applyBoardGrowWake(
      boardSlotsFromArrays(fight.slotPower, fight.boardSlotStamps, fight.board.length),
      fight.connections,
      nextSize
    );
    const arrays = boardSlotsToArrays(wake.boardSlots);
    fight.slotPower = arrays.slotPower;
    fight.boardSlotStamps = arrays.boardSlotStamps;
    fight.connections = wake.activeLinks;
    const regrowSap = relicCount(run, 'double-dip-sap');
    while (fight.board.length < nextSize) {
      const drawn = drawDeckCard(deckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      deckState = drawn.deckState;
      const dc = drawn.deckCard;
      let regrownCard: LabBoardCard = {
        ...makeRandomCard(++seqRef.cardSeq, rng, {
          activeAttributes: fight.activeAttributes,
          useShading: fight.activeAttributes.includes('shading'),
          simplifiedTrait: fight.simplifiedTrait,
          deckCard: dc ?? undefined,
        }),
        ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
        ...(drawn.usedEphemeralProxy ? { ephemeral: true } : {}),
      };
      if (regrowSap > 0 && ((regrownCard.stickyCharges ?? 0) > 0 || (regrownCard.health ?? 1) > 1)) {
        const cur = regrownCard.stickyCharges ?? regrownCard.health ?? 2;
        regrownCard = { ...regrownCard, stickyCharges: cur + regrowSap, health: cur + regrowSap };
      }
      fight.board.push(regrownCard);
    }
    resyncBoardMetadataSlots(fight);
  }

  // ── Post-Match Crimson Dare Resolution (`bigBrainEngine.ts` — prefer pre-Match trap pointers before gravity/sort moved surviving traps!) ─
  const rawDareRt = fight.dareRuntime ?? run.dareRuntime ?? createCrimsonDareRuntimeState();
  const activeDareRt = {
    ...rawDareRt,
    lethalTrap: dareRuntimeBeforeSet.lethalTrap ?? rawDareRt.lethalTrap,
    bombedChest: dareRuntimeBeforeSet.bombedChest ?? rawDareRt.bombedChest,
  };
  const bombedSlotBeforeDare = activeDareRt.bombedChest?.slot;
  const coinsBeforeDare = run.coins;
  const dareRes = resolveCrimsonDareOnMatch(
    run,
    fight,
    activeDareRt,
    {
      matchedSlots: openingSlots,
      matchedCards: liveSelected,
      isEcho: Boolean(opts?.isEcho),
      foeDefeated: fight.foeHp <= 0,
      heroId: run.fighter,
    },
    run.difficulty,
    rng,
    { coopMode: opts?.coopMode, deckState }
  );
  if (dareRes.deckState) {
    deckState = dareRes.deckState;
  } else if (dareRes.run.deck) {
    deckState = { ...deckState, deck: dareRes.run.deck };
  }
  run.coins = dareRes.run.coins;
  run.hearts = dareRes.run.hearts;
  run.attrs = { ...dareRes.run.attrs };
  if (dareRes.run.activeDares) {
    run.activeDares = [...dareRes.run.activeDares];
  }
  fight.board = dareRes.fight.board;
  fight.timeLeftMs = dareRes.fight.timeLeftMs;
  fight.shields = dareRes.fight.shields;
  fight.activeTrapSlots = dareRes.fight.activeTrapSlots;
  fight.caged = dareRes.fight.caged;
  fight.phoenixUsedThisFight = dareRes.fight.phoenixUsedThisFight;
  fight.nineLivesUsedThisFight = dareRes.fight.nineLivesUsedThisFight;
  fight.dareRuntime = dareRes.dareRuntime;
  run.dareRuntime = dareRes.dareRuntime;
  resyncBoardMetadataSlots(fight);

  // Execute Phoenix Feather / Nine Lives secondary effects on enemy/dare hits during a match (damage & coin-conserving via `pushStep`!)
  let reactiveCoins = 0;
  const postPhoenixRevived = !prevPhoenixBeforePost && Boolean(fight.phoenixUsedThisFight);
  const postNineLivesRevived = !prevNineLivesBeforePost && Boolean(fight.nineLivesUsedThisFight);
  if (dareRes.heartsLost > 0 || dareRes.shieldsBroken > 0) {
    allFoeEvents.push({
      type: 'bomb_explode',
      message: postNineLivesRevived
        ? 'Nine Lives! Back on your feet at 1 heart!'
        : postPhoenixRevived
          ? 'Phoenix Feather! Back with 1 heart!'
          : dareRes.shieldsBroken > 0 && dareRes.heartsLost === 0
            ? 'Your Shield blocked the Bombed Chest!'
            : `Bombed Chest blew up! −${dareRes.heartsLost} heart${dareRes.heartsLost === 1 ? '' : 's'}!`,
      heartsDelta: -dareRes.heartsLost,
      affectedSlots: bombedSlotBeforeDare !== undefined ? [bombedSlotBeforeDare] : openingSlots,
    });
  }
  // Claim the Dare's earned Treasure Chest BEFORE the reactive Phoenix wipe: if that wipe then
  // uncovers a hidden chest, it pays the Chest Bonus fallback instead of silently eating the Dare chest.
  if (dareRes.treasuresGranted > 0 && !run.pendingTreasure) {
    const dareChestSlot =
      openingSlots.find((_, idx) => Boolean(liveSelected[idx]?.isCursedChest || liveSelected[idx]?.isBombedChest)) ??
      openingSlots[0] ??
      4;
    const pending = buildLabPendingTreasure(run, fight.floor, dareChestSlot, rng);
    if (pending.choices.length > 0) {
      run.pendingTreasure = pending;
      pushStep(
        {
          kind: 'coin',
          sourceRef: 'card:chest',
          sourceName: 'Treasure Chest!',
          icon: 'lorc/locked-chest',
          accent: '#D97706',
          causeText: 'Opened a Dare Treasure Chest — open after the fight!',
          badge: LAB_CHEST_BADGE,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [dareChestSlot],
          vfx: 'starburst',
          highlightAttr: 'luck',
          sound: 'rainbow',
        },
        { bypassEnemyFilter: true }
      );
    }
  }
  if (postPhoenixRevived || postNineLivesRevived) {
    const reactive = applyReactiveDefenseEffects(run, fight, {
      phoenixRevived: postPhoenixRevived,
      nineLivesRevived: postNineLivesRevived,
      deferStepRecording: true,
      partySize: opts?.partySize,
      bossPhaseFloor,
    });
    Object.assign(run, reactive.run);
    Object.assign(fight, reactive.fight);
    if (reactive.fight.deckState) deckState = reactive.fight.deckState;
    for (const st of reactive.steps) {
      if (st.coinsDelta > 0) {
        run.coins += st.coinsDelta;
        run.attrs.totalCoinsEarned += st.coinsDelta;
        fight.coinsEarnedThisFight += st.coinsDelta;
        reactiveCoins += st.coinsDelta;
      }
      const { id: _ignoredId, ...stepBody } = st;
      pushStep(stepBody, { bypassEnemyFilter: true });
    }
  }

  // Stamp Retrigger rewards earned from defusing Clockwork Snare ONLY if `resolveCrimsonDareOnMatch` did not already stamp `dareRes.deckState`!
  if (dareRes.retriggerStampsGranted > 0 && !dareRes.deckState && deckState.deck.length > 0) {
    deckState = applyClockworkSnareRetriggersToDeckState(deckState, dareRes.retriggerStampsGranted);
    run.deck = deckState.deck;
  }

  // Grant Pending Treasure Chest earned from Hourglass Hoard / Bombed Chest!
  // Diff against the dare's own result: `run.coins` may already hold Phoenix wipe coins from just above.
  const dareFallbackCoins = Math.max(0, dareRes.run.coins - coinsBeforeDare);
  if (dareFallbackCoins > 0) {
    fight.coinsEarnedThisFight += dareFallbackCoins;
    pushStep(
      {
        kind: 'coin',
        sourceRef: 'card:chest',
        sourceName: 'Chest Bonus!',
        icon: 'lorc/locked-chest',
        accent: '#CA8A04',
        causeText: `Chest already waiting: paid +${dareFallbackCoins} bonus coins instead!`,
        badge: `+${dareFallbackCoins}¢`,
        damageDelta: 0,
        coinsDelta: dareFallbackCoins,
        affectedSlots: openingSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'coin',
      },
      { bypassEnemyFilter: true }
    );
  }
  const postSetCoins = enemyBonusCoins + reactiveCoins + dareFallbackCoins;
  if (postSetCoins > 0) {
    const postStats = computeLabLiveStats(run, fight);
    const platMult = run.fighter === 'Crafty Platypus' ? HERO.platypusGearMult : 1;
    const postTierMult = foeTierDamageMult(run, fight);
    const postCannonDmg = resolveMoneyCannonDelta(
      postSetCoins,
      openingSlots,
      raw => Math.max(1, Math.round(raw * postStats.baseDamageMult * platMult * postTierMult)),
      { bypassEnemyFilter: true }
    );
    if (postCannonDmg > 0) {
      if (hasMultiSquad && fight.squadHps) {
        const curSquadIdx = Math.max(0, Math.min(fight.squadHps.length - 1, fight.squadIndex ?? activeSquadIdx));
        const curBehindFloor = computeSquadBehindFloor(fight);
        const curTargetHp = Math.max(0, fight.squadHps[curSquadIdx]);
        const nextTargetHp = Math.max(0, curTargetHp - postCannonDmg);
        fight.foeHp = Math.max(bossPhaseFloor, curBehindFloor + nextTargetHp);
        fight.squadHps[curSquadIdx] = Math.max(0, fight.foeHp - curBehindFloor);
        if (fight.squadHps[curSquadIdx] <= 0 && curSquadIdx < activeSquad.length - 1) {
          const ko = knockOutSquadMember(fight, curSquadIdx, deckState.deck, run.difficulty);
          fight.board = ko.fight.board;
          fight.activeTrapSlots = ko.fight.activeTrapSlots;
          fight.squadIndex = ko.fight.squadIndex;
          fight.squadHps = ko.fight.squadHps;
          fight.enemyAbilityId = ko.fight.enemyAbilityId;
          fight.enemyRuntime = ko.enemyRuntime;
          if (ko.event) allFoeEvents.push(ko.event);
          if (ko.nextMember && !squadKo) {
            squadKo = {
              index: curSquadIdx,
              name: activeSquad[curSquadIdx].name,
              nextName: ko.nextMember.name,
              remaining: activeSquad.length - (curSquadIdx + 1),
            };
          }
        }
      } else {
        fight.foeHp = Math.max(bossPhaseFloor, fight.foeHp - postCannonDmg);
      }
    }
  }
  if (dareRes.trapsDefused.length > 0) {
    const isClockworkOnly =
      dareRes.trapsDefused.includes('clockwork_snare') && !dareRes.trapsDefused.includes('guillotine_crown');
    pushStep(
      {
        kind: 'prism',
        sourceRef: 'card:trap',
        sourceName: 'Trap Defused!',
        icon: isClockworkOnly ? 'lorc/time-trap' : 'lorc/guillotine',
        accent: '#DC2626',
        causeText:
          dareRes.bonusDmgPctGranted > 0
            ? `Defused Guillotine Crown: +${dareRes.bonusDmgPctGranted}% climb damage!`
            : `Beat the Trap: Replay on ${dareRes.retriggerStampsGranted} deck cards!`,
        badge:
          dareRes.bonusDmgPctGranted > 0
            ? `+${dareRes.bonusDmgPctGranted}% damage!`
            : `+${dareRes.retriggerStampsGranted} Replay!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: openingSlots,
        vfx: 'starburst',
        highlightAttr: 'board',
        sound: 'rainbow',
      },
      { bypassEnemyFilter: true }
    );
  }

  // Persist deckState before Mid-Fight Trait Shift & final solvency gate
  fight.deckState = deckState;
  run.deck = deckState.deck;

  fight.damageDealt += totalDamage;
  fight.biggestChainDamage = Math.max(fight.biggestChainDamage, totalDamage);
  fight.longestChainSteps = Math.max(fight.longestChainSteps, steps.length);

  // Mid-Fight Trait Shift when crossing enemy health threshold!
  fight.traitShiftBanner = null;
  if (
    fight.foeHp > 0 &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp <= fight.foeMaxHp * fight.enemy.shiftAtHpPct
  ) {
    const nextBase: AttributeName[] = resolveFloorBaseAttributes(run, fight.enemy.shiftTraits, fight.floor);
    const prevActive = [...fight.activeAttributes];
    fight.traitShifted = true;
    fight.baseAttributes = nextBase;
    fight.activeAttributes = [...nextBase];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = fight.enemy.shiftBanner ?? 'The traits changed!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef, run.deck);
    pushStep(
      {
        kind: 'board',
        sourceRef: 'card:traits',
        sourceName: 'Trait Shift!',
        icon: 'delapouite/prism',
        accent: '#7C3AED',
        causeText: fight.traitShiftBanner,
        badge: nextBase.length >= 4 ? '4 traits now!' : 'New traits!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i),
        vfx: 'starburst',
        highlightAttr: 'board',
        sound: 'rainbow',
      },
      { bypassEnemyFilter: true }
    );
  }

  // Draconis: other traits count now. What a Set is worth stays the same.
  else if (enemyPost.traitsNow && fight.foeHp > 0) {
    const prevActive = [...fight.activeAttributes];
    if (fight.baseAttributes.length <= 3) fight.baseAttributes = resolveFloorBaseAttributes(run, enemyPost.traitsNow, fight.floor);
    fight.activeAttributes = fight.baseAttributes.length <= 3 ? [...fight.baseAttributes] : [...enemyPost.traitsNow];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = 'The traits changed!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, fight.activeAttributes, rng, seqRef, run.deck);
    pushStep(
      {
        kind: 'board', sourceRef: 'card:traits', sourceName: 'New traits!', icon: 'delapouite/prism', accent: '#7C3AED',
        causeText: fight.traitShiftBanner, badge: 'New traits!', damageDelta: 0, coinsDelta: 0,
        affectedSlots: Array.from({ length: fight.board.length }, (_, i) => i), vfx: 'starburst', highlightAttr: 'board', sound: 'rainbow',
      },
      { bypassEnemyFilter: true }
    );
  }

  // Universal Post-Mutation Solvency Gate AFTER enemyPost + Void-Maw regrow + dareRes + Trait Shift!
  fight.cardSeq = seqRef.cardSeq;
  finalizeLabBoardState(fight, run, rng);
  if (hasLabWeapon(run, 'neat-freak') && fight.foeHp > 0) {
    sortBoardNeatFreakInPlace(fight);
    resyncBoardMetadataSlots(fight);
  }
  seqRef.cardSeq = fight.cardSeq;

  // Final Corgi Golden Ball guarantee after enemyPost / dareRes / Trait Shift (`#18 B7/D3`)
  ensureCorgiGoldenBall(fight, run, rng);

  // Gate D: track peak simultaneous board Marks observed this floor
  fight.peakBoardMarks = Math.max(fight.peakBoardMarks ?? 0, fight.board.filter(isLabCardMarked).length);

  const late = takeGains();
  if (late.length > 0 && steps.length > 0) {
    const last = steps[steps.length - 1];
    steps[steps.length - 1] = { ...last, gains: addGains(last.gains, late) };
  }

  // Per-target original-first Understudy attribution:
  //  - Multi-step targets: Step 0..origCopies-1 stay on the original weapon, then understudyCopies go to Understudy
  //    (works cleanly for Base 1:1, :A two independent neighbors, and :B 1:2 Lead Actor ratio!).
  //  - Single-step targets: rotate proportionally by Match count (Match 1 = Original, Match 2 = Understudy, :B = 1:2),
  //    never hijacking 100% of odd Matches or stealing Step 0 before originals!
  if (understudies.size > 0 && steps.length > 0) {
    const understudyName = weaponStepName(run, 'understudy');
    for (const targetWid of understudies) {
      const targetRef = `weapon:${targetWid}`;
      const { origCopies, understudyCopies } = understudyCopySplit(run, targetWid);
      const group = origCopies + understudyCopies;
      if (understudyCopies <= 0 || group <= 0) continue;
      const dmgStepIdxs: number[] = [];
      const utilStepIdxs: number[] = [];
      for (let i = 0; i < steps.length; i++) {
        if (i === supernovaIdx) continue;
        if (steps[i].sourceRef !== targetRef) continue;
        if (steps[i].damageDelta > 0) dmgStepIdxs.push(i);
        else utilStepIdxs.push(i);
      }
      const claimGroup = (idxs: readonly number[]) => {
        for (let k = 0; k < idxs.length; k++) {
          const claim =
            idxs.length === 1
              ? (Math.max(0, fight.matches - 1) % group) >= origCopies
              : (k % group) >= origCopies;
          if (!claim) continue;
          const idx = idxs[k];
          const prev = steps[idx];
          const nextStory = prev.story
            ? {
                ...prev.story,
                boosts: prev.story.boosts.map(b =>
                  b.ref === targetRef && !b.bad ? { ...b, ref: 'weapon:understudy' } : b
                ),
              }
            : undefined;
          steps[idx] = {
            ...prev,
            sourceRef: 'weapon:understudy',
            sourceName: understudyName,
            causeText: `${prev.sourceName}: ${prev.causeText}`,
            ...(nextStory ? { story: nextStory } : {}),
          };
          if (prev.damageDelta > 0) {
            fight.sourceDamage[targetRef] = Math.max(0, (fight.sourceDamage[targetRef] ?? 0) - prev.damageDelta);
            if (fight.sourceDamage[targetRef] === 0) delete fight.sourceDamage[targetRef];
            fight.sourceDamage['weapon:understudy'] = (fight.sourceDamage['weapon:understudy'] ?? 0) + prev.damageDelta;
          }
          if (prev.coinsDelta > 0) {
            fight.sourceCoins[targetRef] = Math.max(0, (fight.sourceCoins[targetRef] ?? 0) - prev.coinsDelta);
            if (fight.sourceCoins[targetRef] === 0) delete fight.sourceCoins[targetRef];
            fight.sourceCoins['weapon:understudy'] = (fight.sourceCoins['weapon:understudy'] ?? 0) + prev.coinsDelta;
          }
          fight.sourceTriggers[targetRef] = Math.max(0, (fight.sourceTriggers[targetRef] ?? 0) - 1);
          if (fight.sourceTriggers[targetRef] === 0) delete fight.sourceTriggers[targetRef];
          fight.sourceTriggers['weapon:understudy'] = (fight.sourceTriggers['weapon:understudy'] ?? 0) + 1;
        }
      };
      claimGroup(dmgStepIdxs);
      claimGroup(utilStepIdxs);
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

  // Solo death wins over a killing Match: a lethal self-hit (Bombed Chest, Spike Trap, Brain Zap)
  // on the same Match must never save a 0-heart "Victory" that dies on the next floor's first tick.
  const soloPlayerDied = !opts?.coopMode && run.hearts <= 0;
  const foeDefeated = !soloPlayerDied && fight.foeHp <= 0;
  if (soloPlayerDied) {
    fight.status = 'lost';
    run.phase = 'defeat';
  } else if (foeDefeated) {
    fight.status = 'won';
  }

  if (openingCards.length === 3) {
    const record: LabMatchRecord = {
      matchNum: fight.matches,
      elapsedMs: Math.max(0, Math.round(fight.elapsedMs)),
      cards: openingCards,
      matchedSlots: openingSlots,
      slotPowers: openingSlotPowers,
      activeAttributes: openingActiveAttributes,
      traitMult: openingTraitMult,
      hinted: openingHinted,
      usedFullWild: openingUsedFullWild,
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

  // Record full floor damage story on lethal match defeat (Spike / Bombed Chest / Brain Zap)!
  if (fight.status === 'lost' && run.phase === 'defeat') {
    run.lastFloorNumber = fight.floor;
    run.lastFloorEnemyName = fight.enemy.name;
    run.lastFloorHistory = [...fight.matchHistory];
    run.lastFloorSourceDamage = dealtBy(run, fight);
    run.lastFloorSourceCoins = { ...fight.sourceCoins };
    run.lastFloorSourceTriggers = { ...fight.sourceTriggers };
    run.floorDamageHistory = [
      ...(run.floorDamageHistory ?? []),
      {
        floor: fight.floor,
        foeName: fight.enemy.name,
        totalDamage: fight.damageDealt,
        bySource: dealtBy(run, fight),
      },
    ];
  }

  return {
    valid: true,
    run,
    fight,
    steps,
    totalDamage,
    totalCoins,
    foeDefeated,
    isRainbow: openingWasRainbow,
    foeEvents: allFoeEvents,
    ...(squadKo ? { squadKo } : {}),
    traitMult: openingTraitMult,
    hinted: openingHinted,
  };
};

// ─── Shop Synergy, Soft 3-Path Affinity, Global Signatures & Blood Shop ──────

const HARD_DEP_SHOP_ATTRS: ReadonlySet<LabAttrId> = new Set([
  'links',
  'ricochet',
  'bolts',
  'fire',
  'blast',
  'laser',
  'echo',
  'shields',
  'marks',
  'clones',
  'holo',
]);

const STICKY_RELIC_IDS: ReadonlySet<string> = new Set([
  'sticky-shrapnel',
  'amber-hammer',
  'double-dip-sap',
  'candy-cannon',
  'tar-detonator',
  'confetti-nova',
  'union-painted-pinata',
  'union-confetti-keg',
]);

/** ONLY relics that actually CREATE Sticky cards (NEVER payoffs like sticky-shrapnel / candy-cannon / amber-hammer!). */
const STICKY_GENERATOR_RELIC_IDS: ReadonlySet<string> = new Set(['tar-detonator', 'union-confetti-keg']);

export const SELF_ENABLING_RELIC_IDS: ReadonlySet<string> = new Set([
  'shield-mint',
  'sharp-whetstone',
  'medic-pouch',
  'speed-sparks',
  'cramped-dynamite',
  'tardigrade-shell',
  'flawless-crystal',
  'glass-lance',
  'glass-furnace',
  'heart-siphon',
  'static-mint',
  'arc-conductor',
  'tar-detonator',
  'bulwark-bash',
  'aegis-nova',
  'blood-pact',
  'hot-spot',
  'tempo-engine',
  'chroma-supernova',
  'jackpot-crown',
  'thunderhead',
  'prism-veil',
  'count-cadence',
  'golden-bone',
  'union-gilded-dragon',
  'union-accordion-grid',
  'union-twin-kaleidoscope',
  'union-arc-pinball',
  'union-avalanche-peak',
  'union-streamer-pinata',
  'union-sonic-boom',
  'union-mural-master',
  'union-scorched-alley',
  'union-bounty-corral',
  'union-chain-crater',
  'union-twin-joker',
  'union-woven-grid',
  'union-gilded-canvas',
  'union-crushed-bulwark',
  'union-storm-beam',
  'union-voltaic-tether',
]);

const hasStickyBuild = (run: LabRunState): boolean => {
  const pureOpticsOwned = relicCount(run, 'pure-optics-rig') > 0;
  return (
    hasLabWeapon(run, 'pinata') ||
    (hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'B') ||
    run.relics.some(
      rid =>
        STICKY_GENERATOR_RELIC_IDS.has(rid) &&
        !(pureOpticsOwned && (rid === 'union-confetti-keg' || (rid === 'tar-detonator' && !hasNonBlastStickyPayoff(run))))
    ) ||
    Boolean(run.deck?.some(c => (c.stickyCharges ?? 0) > 0 || Boolean(c.stamps?.includes('sticky'))))
  );
};

const hasGlassBuild = (run: LabRunState): boolean =>
  Boolean(run.deck?.some(c => c.material === 'glass'));

const hasSteelBuild = (run: LabRunState): boolean =>
  Boolean(run.deck?.some(c => c.material === 'steel'));

const hasHealBuild = (run: LabRunState): boolean =>
  run.fighter === 'Axolotl' ||
  relicCount(run, 'medic-pouch') > 0 ||
  relicCount(run, 'link-mender') > 0 ||
  relicCount(run, 'heart-siphon') > 0;

const hasOrchardBuild = (run: LabRunState): boolean =>
  hasLabWeapon(run, 'greedy-chest') ||
  hasLabWeapon(run, 'bonsai-sapling') ||
  hasLabWeapon(run, 'golden-goose') ||
  relicCount(run, 'piggy-nest') > 0 ||
  relicCount(run, 'prism-chrysalis') > 0 ||
  Boolean(run.deck?.some(c => Boolean(c.isChrysalis)));

/** Harvest Scythe triggers when harvesting a board crop (base/Evo A Golden Goose hatches passively and isn't harvested; Evo B Golden Egg IS harvested!). */
export const hasHarvestableOrchardBuild = (run: LabRunState): boolean =>
  hasLabWeapon(run, 'greedy-chest') ||
  hasLabWeapon(run, 'bonsai-sapling') ||
  (hasLabWeapon(run, 'golden-goose') && getLabWeaponEvoBranch(run, 'golden-goose') === 'B') ||
  relicCount(run, 'piggy-nest') > 0 ||
  relicCount(run, 'prism-chrysalis') > 0 ||
  Boolean(run.deck?.some(c => Boolean(c.isChrysalis)));

/** Relics that stay PARTIALLY active under Pure Optics Rig (only their Blast/Fire sub-effect pauses, so prices/tradeoffs still apply). */
export const PARTIAL_PURE_OPTICS_RELIC_IDS = new Set<string>([
  'union-avalanche-peak',
  'crit-shrapnel',
  'chroma-supernova',
  'jackpot-crown',
  'bolt-surge',
]);

const PURE_OPTICS_KEEP_RELICS = new Set<string>(['tar-detonator', 'bolt-surge', 'jackpot-crown', 'chroma-supernova']);
const PURE_OPTICS_EXTRA_BLOCKED_RELICS = new Set<string>(['gilded-ember', 'smelt-hammer', 'unique-snowball', 'crit-shrapnel']);

/** Pure Blast/Fire-only weapons disabled by Pure Optics Rig (shared by Shop, Chest, and Auto-Buy). */
export const PURE_OPTICS_BLOCKED_WEAPONS = new Set<string>([
  'blast-powder',
  'flint-spark',
  'oil-canister',
  'proximity-mine',
]);

/** Pure Blast/Fire-only crafts disabled by Pure Optics Rig (shared by Shop and Auto-Buy). */
export const PURE_OPTICS_BLOCKED_CRAFTS = new Set<string>(['craft-oil-3', 'craft-powder-3']);

/** True when a relic is strictly dead under Pure Optics Rig (which forces Blast % = 0 and Fire % = 0). */
export const isRelicBlockedByPureOptics = (r: {
  id: string;
  from: readonly LabAttrId[];
  to?: readonly LabAttrId[];
}): boolean => {
  if (PURE_OPTICS_KEEP_RELICS.has(r.id)) return false;
  if (PURE_OPTICS_EXTRA_BLOCKED_RELICS.has(r.id)) return true;
  const onlyBlastOrFire = (attrs?: readonly LabAttrId[]) =>
    Boolean(attrs && attrs.length > 0 && attrs.every(a => a === 'blast' || a === 'fire'));
  return onlyBlastOrFire(r.from) || onlyBlastOrFire(r.to);
};

/**
 * True when an ALREADY-OWNED relic does NOTHING in combat under Pure Optics Rig (unlike `isOfferPausedByPureOptics`,
 * this returns `false` for partially active relics like `crit-shrapnel` / `union-avalanche-peak`, banked `smelters-echo`,
 * and active `tar-detonator`, so their prices & tradeoffs stay enforced while fully paused relics are skipped cleanly).
 */
export const isRelicFullyPausedByPureOptics = (
  run: Pick<LabRunState, 'relics'> &
    Partial<Pick<LabRunState, 'weapons' | 'weaponSlots' | 'evolvedWeapons' | 'evolvedBranches' | 'attrs'>>,
  id: string
): boolean => {
  if (relicCount(run, 'pure-optics-rig') <= 0) return false;
  if (PARTIAL_PURE_OPTICS_RELIC_IDS.has(id)) return false;
  if (id === 'smelters-echo' && (run.attrs?.smeltersEchoPct ?? 0) > 0) return false;
  if (id === 'tar-detonator') {
    return Array.isArray(run.weapons) ? !hasNonBlastStickyPayoff(run as LabRunState) : false;
  }
  const r = LAB_RELIC_MAP.get(id);
  return Boolean(r && isRelicBlockedByPureOptics(r));
};

/** Single source of truth for whether `pure-optics-rig` completely pauses a Shop/Chest weapon, relic, or craft offer. */
export const isOfferPausedByPureOptics = (
  run: Pick<LabRunState, 'relics'>,
  kind: LabShopOfferKind,
  itemId: string
): boolean => {
  if (relicCount(run, 'pure-optics-rig') <= 0) return false;
  if (kind === 'weapon') return PURE_OPTICS_BLOCKED_WEAPONS.has(itemId);
  if (kind === 'craft') return PURE_OPTICS_BLOCKED_CRAFTS.has(itemId);
  if (kind === 'relic') {
    // Tar Detonator stays live under Pure Optics only with a non-Blast Sticky payoff (matches `isRelicDeadForBuild`).
    if (itemId === 'tar-detonator') {
      const full = run as LabRunState;
      if (Array.isArray(full.weapons) && !hasNonBlastStickyPayoff(full)) return true;
    }
    const r = LAB_RELIC_MAP.get(itemId);
    return Boolean(r && isRelicBlockedByPureOptics(r));
  }
  return false;
};

/** Non-Blast payoffs that still reward Sticky cards even when Pure Optics Rig disables Blast. */
export const hasNonBlastStickyPayoff = (run: LabRunState): boolean =>
  relicCount(run, 'amber-hammer') > 0 ||
  relicCount(run, 'candy-cannon') > 0 ||
  relicCount(run, 'confetti-nova') > 0 ||
  relicCount(run, 'double-dip-sap') > 0 ||
  relicCount(run, 'union-painted-pinata') > 0 ||
  (hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'B');

/** True when a build can realistically hold `>= 2` Marked cards on the board (required by `chain-bounty` & `target-surge`). */
export const hasMultiMarkSource = (run: LabRunState): boolean =>
  computeLabLiveStats(run, null).marksCount >= 2 ||
  (hasLabWeapon(run, 'greedy-chest') && getLabWeaponEvoBranch(run, 'greedy-chest') === 'A') ||
  relicCount(run, 'mark-spread') > 0 ||
  relicCount(run, 'union-bounty-corral') > 0 ||
  (run.deck?.filter(c => Boolean(c.marked || c.stamps?.includes('powder'))).length ?? 0) >= 2;

const hasBoltGrower = (run: LabRunState): boolean =>
  (run.attrs.boltCharge ?? 0) > 0 ||
  hasLabWeapon(run, 'rally-horn') ||
  relicCount(run, 'static-mint') > 0 ||
  relicCount(run, 'lightning-rod') > 0 ||
  relicCount(run, 'union-voltaic-tether') > 0;

const upcomingLabFoeTraits = (run: LabRunState, floor = run.floor): readonly AttributeName[] => {
  const floorSlug = floor === LAB_FINAL_FLOOR
    ? run.selectedBossSlug
    : run.floorEnemySlugs?.[floor];
  return labEnemyFor(floor, run.difficulty, {
    seed: run.seed,
    slug: floorSlug,
    traitPlan: run.floorTraitPlan,
  }).startTraits;
};

const isRelicDeadForBuild = (
  r: { id: string; from: readonly LabAttrId[]; to?: readonly LabAttrId[] },
  produced: ReadonlySet<LabAttrId>,
  hasSticky: boolean,
  boardSize = 12,
  hasGlass = true,
  run?: LabRunState,
  checkFloorOverride?: number
): boolean => {
  if (run && relicCount(run, 'pure-optics-rig') > 0) {
    if (isRelicBlockedByPureOptics(r)) return true;
    if (r.id === 'tar-detonator' && !hasNonBlastStickyPayoff(run)) return true;
  }
  if (STICKY_RELIC_IDS.has(r.id) && !STICKY_GENERATOR_RELIC_IDS.has(r.id) && !hasSticky) return true;
  if (r.id === 'kintsugi-gold' && !hasGlass) return true;
  // Primary-trigger dual-dep / compact-board / deck-material guards: never boost relics whose primary trigger is absent!
  if ((r.id === 'chain-bounty' || r.id === 'target-surge') && run && !hasMultiMarkSource(run)) return true;
  if (r.id === 'lightning-rod' && !produced.has('marks')) return true;
  if (r.id === 'union-storm-magnet' && !produced.has('marks')) return true;
  if (r.id === 'union-frostbite-shiv') {
    const hasCritSource =
      produced.has('crit') ||
      Boolean(
        run &&
          (computeLabLiveStats(run, null).critPct > 0 ||
            run.fighter === 'March Hare' ||
            run.fighter === 'Sleepy Sloth' ||
            hasLabWeapon(run, 'crossbow-sight') ||
            relicCount(run, 'fourth-beat') > 0 ||
            relicCount(run, 'power-nap') > 0)
      );
    if (!hasCritSource) return true;
  }
  if (r.id === 'ricochet-prism' && !produced.has('ricochet')) return true;
  if (r.id === 'unique-snowball' && !produced.has('blast')) return true;
  if (r.id === 'pressure-cooker' && boardSize >= 12) return true;
  if (r.id === 'overheal-cannon' && run && !hasHealBuild(run)) return true;
  if (r.id === 'smelt-hammer' && run && (!hasSteelBuild(run) || (!produced.has('blast') && !hasLabWeapon(run, 'trash-compactor')))) return true;
  if (r.id === 'miracle-fertilizer' && run && !hasOrchardBuild(run)) return true;
  if (r.id === 'harvest-scythe' && run && !hasHarvestableOrchardBuild(run)) return true;
  if (r.id === 'master-anvil' && run && unevolvedOwnedWeaponIds(run).length <= (run.freeEvoTokens ?? 0)) return true;
  if (r.id === 'bolt-surge' && run && !hasBoltGrower(run)) return true;
  if (r.id === 'slim-deck-blade' && run && (run.deck?.length ?? 81) >= 81) return true;
  if ((r.id === 'omega-anvil' || r.id === 'living-mountain') && run && !produced.has('slot_power') && !run.slotPower.some(v => v > 0)) return true;
  if (r.id === 'gilded-deck' && run && countUpgradedDeckCards(run.deck) === 0) {
    return true;
  }
  const checkFloor = checkFloorOverride ?? run?.floor ?? 1;
  if (r.id === 'prism-veil' && run && upcomingLabFoeTraits(run, checkFloor).length >= 4) {
    return true;
  }
  if (
    (r.id === 'clarity-lens' || r.id === 'ascending-ladder') &&
    run &&
    checkFloor < 3 &&
    !labDifficulty(run.difficulty).extraTrait &&
    !hasLabShadingEnabler(run, checkFloor)
  ) {
    return true;
  }
  if (r.from.length === 0 || SELF_ENABLING_RELIC_IDS.has(r.id)) return false;
  const hardFrom = r.from.filter(a => HARD_DEP_SHOP_ATTRS.has(a));
  if (hardFrom.length === 0) return false;
  return !hardFrom.some(a => produced.has(a));
};

const isShopOfferDeadForBuild = (
  run: LabRunState,
  kind: LabShopOfferKind,
  itemId: string
): boolean => {
  if (relicCount(run, 'pure-optics-rig') > 0) {
    if (kind === 'weapon' && PURE_OPTICS_BLOCKED_WEAPONS.has(itemId)) return true;
    if (kind === 'craft' && PURE_OPTICS_BLOCKED_CRAFTS.has(itemId)) return true;
  }
  if (kind !== 'relic') return false;
  const r = LAB_RELIC_MAP.get(itemId);
  if (!r) return false;
  const { produced } = buildCurrentProfile(run);
  return isRelicDeadForBuild(
    r,
    produced,
    hasStickyBuild(run),
    targetLabBoardSize(run),
    hasGlassBuild(run),
    run
  );
};

const ensureShopFunnel = (stats: LabRunState['stats']): import('./types').LabShopFunnelStats => ({
  visits: stats.shopFunnel?.visits ?? 0,
  offersSeen: stats.shopFunnel?.offersSeen ?? 0,
  archOffersSeen: stats.shopFunnel?.archOffersSeen ?? 0,
  nonSigRelicsSeen: stats.shopFunnel?.nonSigRelicsSeen ?? 0,
  craftsSeen: stats.shopFunnel?.craftsSeen ?? 0,
  buys: stats.shopFunnel?.buys ?? stats.shopBuys,
  archBuys: stats.shopFunnel?.archBuys ?? 0,
  rerolls: stats.shopFunnel?.rerolls ?? stats.shopRerolls,
  freeRerolls: stats.shopFunnel?.freeRerolls ?? 0,
  whiffShops: stats.shopFunnel?.whiffShops ?? 0,
  chestsOpened: stats.shopFunnel?.chestsOpened ?? (stats.chestsOpened ?? 0),
  _sawArchThisVisit: stats.shopFunnel?._sawArchThisVisit ?? false,
});

const ensureShopOffers = (stats: LabRunState['stats']): import('./types').LabShopOfferLedger => ({
  lastShop: [...(stats.shopOffers?.lastShop ?? [])],
  lastChest: [...(stats.shopOffers?.lastChest ?? [])],
  offeredRunItems: [...(stats.shopOffers?.offeredRunItems ?? [])],
});

const ensureActiveShopLog = (run: LabRunState): LabShopVisitLog =>
  cloneShopVisitLog(run.stats.activeShopLog) ??
  createShopVisitLog({
    forFloor: run.floor,
    coinsIn: run.coins,
    heartsIn: run.hearts,
    maxHeartsIn: run.maxHearts,
    beltIn: run.weapons.length,
    beltMax: maxLabWeaponsFor(run),
    chestChoices: run.pendingTreasure?.choices.map(c => ({ id: c.itemId, kind: c.kind, rarity: c.rarity })),
  });

/** Total Max Hearts spent when Orange Tabby buys `offer` via Blood Shop (1 Blood Shop heart + any item heart price). */
export const tabbyBloodShopHeartCost = (offer: Pick<LabShopOffer, 'kind' | 'itemId'>): number =>
  1 + Math.max(0, heartPrice(offer.kind, offer.itemId));

/** Single source of truth for Orange Tabby Blood Shop eligibility & affordability (shared with Shop UI!). */
export const canPayTabbyBloodShop = (
  run: LabRunState,
  offer: Pick<LabShopOffer, 'kind' | 'itemId' | 'price' | 'gift' | 'sold'>
): boolean => {
  if (offer.sold) return false;
  if (isOfferPausedByPureOptics(run, offer.kind, offer.itemId)) return false;
  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  if (!isTabby || offer.gift || offer.price <= 0) return false;
  if (offer.kind === 'craft' && !labCraftHasEffect(run, offer.itemId)) return false;
  if (offer.kind === 'relic' && MAX_HEART_GRANTING_RELICS.has(offer.itemId)) return false;
  const totalHearts = tabbyBloodShopHeartCost(offer);
  if (run.maxHearts - totalHearts < HERO.tabbyMinMaxHearts) return false;
  return canPayHearts(run, offer.kind, offer.itemId, 1);
};

/** Exact order-independent count (capped at `limit`) of deck cards convertible without exceeding the 0.40 identical-DNA cap. */
const countDnaCapConvertible = (
  deck: readonly LabDeckCard[],
  canPick: (c: LabDeckCard) => boolean,
  mutate: (c: LabDeckCard) => LabDeckCard,
  limit: number
): number => {
  const sim = [...deck];
  let count = 0;
  for (let i = 0; i < sim.length && count < limit; i++) {
    const c = sim[i];
    if (!canPick(c)) continue;
    const next = mutate(c);
    if (!canAddCardWithDna(sim, next, i)) continue;
    sim[i] = next;
    count += 1;
  }
  return count;
};

/** Whether Duplicator Mirror (`nextRelicDuplicate`) will actually double `offer` on buy (shared with Shop UI!). */
export const canDuplicateShopOffer = (
  run: LabRunState,
  offer: Pick<LabShopOffer, 'kind' | 'itemId' | 'sold'>
): boolean => {
  if (offer.sold || (run.attrs.nextRelicDuplicate ?? 0) <= 0) return false;
  if (isOfferPausedByPureOptics(run, offer.kind, offer.itemId)) return false;
  if (offer.kind === 'dare') return false;
  if (offer.kind === 'relic') {
    if (offer.itemId === 'duplicator-mirror') return false;
    const rDef = LAB_RELIC_MAP.get(offer.itemId);
    if (!rDef) return false;
    const countAfterFirst = relicCount(run, offer.itemId) + 1;
    return rDef.maxStacks === undefined || countAfterFirst < rDef.maxStacks;
  }
  if (offer.kind === 'weapon') {
    if (hasLabWeapon(run, offer.itemId)) {
      return MAX_WEAPON_LEVEL - getLabWeaponLevel(run, offer.itemId) >= 2;
    }
    return run.weapons.length < maxLabWeaponsFor(run);
  }
  if (offer.kind === 'craft') {
    if (!labCraftHasEffect(run, offer.itemId)) return false;
    const def = LAB_SHOP_CRAFT_MAP.get(offer.itemId);
    if (!def) return false;
    if (def.boardTileStamp) return def.boardTileStamp === 'power';
    if (def.startingLinksGain && def.startingLinksGain > 0) {
      return run.attrs.startingLinks + def.startingLinksGain < maxEffectiveStartingLinks(run);
    }
    const deck = run.deck;
    if (deck && def.craftKind) {
      switch (def.craftKind) {
        case 'remove_5_trait': {
          const n = def.craftCount ?? 5;
          const plain = deck.filter(c => cardSuperstarScore(c) === 0 && !c.isTrapSpike).length;
          return deck.length - n > DECK_MIN_CARDS && plain > n;
        }
        case 'steel_forge': {
          const n = def.craftCount ?? 2;
          const plain = deck.filter(c => c.material !== 'steel' && cardSuperstarScore(c) === 0 && !c.isTrapSpike).length;
          return plain > n;
        }
        case 'gold_dip':
        case 'glass_coat': {
          const n = def.craftCount ?? (def.craftKind === 'glass_coat' ? 6 : 4);
          return deck.filter(c => (!c.material || c.material === 'paper') && !c.isTrapSpike).length > n;
        }
        case 'gold_bonus':
          return deck.some(isDeckCardBuffEligible);
        case 'sticky_coat': {
          const n = def.craftCount ?? 7;
          return deck.filter(c => isDeckCardStickyEligible(c, 2)).length > n;
        }
        case 'retrigger_pack': {
          const n = def.craftCount ?? 3;
          const capacity = deck.reduce(
            (sum, c) => sum + (isDeckCardBuffEligible(c) ? Math.max(0, 2 - (c.retriggerCount ?? 0)) : 0),
            0
          );
          return capacity > n;
        }
        case 'mark_coat': {
          const n = def.craftCount ?? 6;
          return deck.filter(c => isDeckCardBuffEligible(c) && !c.marked).length > n;
        }
        case 'repaint_8_bolts': {
          const n = def.craftCount ?? 12;
          return (
            countDnaCapConvertible(
              deck,
              c => c.shape !== 'squiggle' && isDeckCardBoltForgeEligible(c),
              c => ({ ...c, shape: 'squiggle' }),
              n + 1
            ) > n
          );
        }
        case 'wild_stamp': {
          const n = def.craftCount ?? 2;
          return deck.filter(c => isDeckCardBuffEligible(c) && (!c.wildMask || Object.keys(c.wildMask).length === 0)).length > n;
        }
        case 'pop_off_stamp': {
          const n = def.craftCount ?? 3;
          const stamp = def.craftStamp && def.craftStamp !== 'echo_well' ? def.craftStamp : undefined;
          const mapped = stamp ? POP_OFF_STAMPS[stamp]?.cardStamp : undefined;
          return stamp && mapped ? deck.filter(c => isDeckCardPopOffStampEligible(c, stamp)).length > n : false;
        }
        case 'repaint_8_trait': {
          // Pass 2 paints the same color again, so it needs > n DNA-cap-convertible cards for at least one color.
          const n = def.craftCount ?? 8;
          return COLORS.some(
            col =>
              countDnaCapConvertible(
                deck,
                c => c.color !== col && isDeckCardRepaintEligible(c, 'color'),
                c => ({ ...c, color: col }),
                n + 1
              ) > n
          );
        }
      }
    }
    return true;
  }
  return false;
};

const evaluateShopOfferAffordability = (
  run: LabRunState,
  offer: LabShopOffer
): { affordable: boolean; beltBlocked?: boolean } => {
  if (offer.sold) return { affordable: false };
  if (isOfferPausedByPureOptics(run, offer.kind, offer.itemId)) return { affordable: false };
  const canBloodHeart = canPayTabbyBloodShop(run, offer);

  if (!canPayHearts(run, offer.kind, offer.itemId)) return { affordable: false };
  if (offer.kind === 'weapon') {
    if (hasLabWeapon(run, offer.itemId)) {
      if (!canUpgradeLabWeapon(run, offer.itemId)) return { affordable: false };
      return { affordable: run.coins >= offer.price || canBloodHeart };
    }
    const hasSpace = run.weapons.length < maxLabWeaponsFor(run);
    if (!hasSpace) return { affordable: false, beltBlocked: true };
    return { affordable: run.coins >= offer.price || canBloodHeart };
  }
  if (offer.kind === 'relic' && !canOfferRelic(run, offer.itemId)) return { affordable: false };
  if (offer.kind === 'craft' && !labCraftHasEffect(run, offer.itemId)) return { affordable: false };
  if (offer.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(offer.itemId)) return { affordable: false };
  return { affordable: run.coins >= offer.price || canBloodHeart };
};

const snapshotShopRollOffers = (
  run: LabRunState,
  offers: readonly LabShopOffer[],
  carriedCount: number
): LabShopRollOfferSnapshot[] =>
  offers.map((o, idx) => {
    const { affordable, beltBlocked } = evaluateShopOfferAffordability(run, o);
    return {
      id: o.itemId,
      kind: o.kind,
      rarity: o.rarity,
      price: o.price,
      affordable,
      ...(beltBlocked ? { beltBlocked: true } : {}),
      ...(idx < carriedCount ? { carried: true } : {}),
      ...(o.signature ? { sig: true } : {}),
      ...(o.gift ? { gift: true } : {}),
      ...(o.fitsHero || o.synergyCallout ? { fit: true } : {}),
    };
  });

const refreshShopRollAffordabilityForRun = (
  log: LabShopVisitLog,
  run: LabRunState,
  offers: readonly LabShopOffer[]
): LabShopVisitLog =>
  refreshLatestRollAffordability(
    log,
    offers
      .filter(o => !o.sold)
      .map(o => {
        const { affordable, beltBlocked } = evaluateShopOfferAffordability(run, o);
        return { id: o.itemId, price: o.price, affordable, beltBlocked };
      })
  );

const buildCurrentProfile = (run: LabRunState) => {
  const produced = new Set<LabAttrId>();
  const consumed = new Set<LabAttrId>();
  const pureOpticsOwned = relicCount(run, 'pure-optics-rig') > 0;
  for (const slot of syncWeaponSlots(run)) {
    const w = LAB_WEAPON_MAP.get(slot.id);
    if (!w) continue;
    // Pure Optics Rig: Proximity Mine plants no Mines, so it makes no Marks (or Blasts).
    if (slot.id === 'proximity-mine' && pureOpticsOwned) continue;
    // Golden Motherlode (:B) stores damage and never hatches Holo or Gold cards.
    const skipGooseBHoloCoins = slot.id === 'golden-goose' && getLabWeaponEvoBranch(run, 'golden-goose') === 'B';
    for (const a of w.produces) {
      if (skipGooseBHoloCoins && (a === 'holo' || a === 'coins')) continue;
      if (pureOpticsOwned && slot.id === 'flint-spark' && a === 'slot_power') continue;
      produced.add(a);
    }
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) continue;
    if (pureOpticsOwned && isRelicBlockedByPureOptics(r)) {
      // Preserve Crit Shrapnel's still-active passive +15% Crit lane under Pure Optics Rig.
      if (rid === 'crit-shrapnel') produced.add('crit');
      continue;
    }
    r.from.forEach(a => consumed.add(a));
    r.to.forEach(a => {
      // Gilded Canvas paints cards and turns 2 Gold (never Holo); avoid leaking phantom Holo into Shop gating.
      if (rid === 'union-gilded-canvas' && a === 'holo') return;
      produced.add(a);
    });
    for (const a of LAB_UNION_GRANTED_LANES[rid] ?? []) produced.add(a);
  }
  // Preserve already-banked permanent Echo (e.g. from Smelter's Echo before Pure Optics Rig was bought).
  if (
    (run.attrs.bonusEchoPct ?? 0) +
      (run.attrs.smeltersEchoPct ?? 0) +
      (run.attrs.chainReactionEchoPct ?? 0) >
    0
  ) {
    produced.add('echo');
  }
  // Innate hero productions (zero static bias for `__neutral__`)
  if (run.fighter === 'Chill Capybara') produced.add('bolts');
  else if (run.fighter === 'Ember Tiger') produced.add('fire');
  else if (run.fighter === 'Emperor Penguin') { produced.add('rainbow'); produced.add('laser'); }
  else if (run.fighter === 'Axolotl') { produced.add('echo'); produced.add('vitality'); }
  else if (run.fighter === 'Cairn Turtle') produced.add('slot_power');
  else if (run.fighter === 'Orange Tabby') { produced.add('vitality'); produced.add('links'); }
  else if (run.fighter === 'Corgi') produced.add('holo');
  else if (run.fighter === 'Sly Fox') produced.add('streak');
  else if (run.fighter === 'March Hare') produced.add('crit');
  else if (run.fighter === 'Monkey') { produced.add('clones'); produced.add('marks'); }

  if (run.attrs.startingLinks > 0) produced.add('links');
  if (run.slotPower.some(v => v > 0)) produced.add('slot_power');
  // Fix #3 (`#18 F3`): removed universal `run.coins >= 20` coin dilution!
  if (getLabFighterPassive(run.fighter).synergies.includes('coins') || run.coins >= 100) produced.add('coins');
  if (run.attrs.boltCharge > 0) produced.add('bolts');
  if (run.attrs.rainbowCount > 0) produced.add('rainbow');
  if (run.attrs.uniqueCount > 0) produced.add('prism');
  if (run.attrs.bonusLaserPct > 0) produced.add('laser');
  if (run.attrs.bonusRicochetPct > 0) produced.add('ricochet');
  if ((run.attrs.bonusCritPct ?? 0) > 0) produced.add('crit');
  if ((run.attrs.cloneCount ?? 0) > 0) produced.add('clones');
  if ((run.attrs.bonusHoloPct ?? 0) > 0 || Boolean(run.deck?.some(c => Boolean(c.holo)))) produced.add('holo');
  // Evolved weapon lanes (Holo + non-Holo branches) so evolved engines unlock their Shop payoffs!
  const evoBranchOf = (wid: string) => (hasLabWeapon(run, wid) ? getLabWeaponEvoBranch(run, wid) : null);
  if (
    evoBranchOf('echo-stone') === 'A' ||
    evoBranchOf('paint-roller') !== null ||
    evoBranchOf('pinata') === 'A' ||
    evoBranchOf('clone-mirror') === 'A' ||
    evoBranchOf('world-brush') === 'A' ||
    evoBranchOf('chaos-shard') === 'A' ||
    evoBranchOf('mirror-splitter') === 'B'
  ) {
    produced.add('holo');
  }
  if (evoBranchOf('blast-powder') === 'A' && !pureOpticsOwned) { produced.add('fire'); produced.add('slot_power'); }
  if (evoBranchOf('falling-tiles') === 'A') produced.add('coins');
  if (evoBranchOf('field-stone') === 'A') produced.add('slot_power');
  if (evoBranchOf('neat-freak') === 'A') produced.add('slot_power');
  if (evoBranchOf('magnet') === 'A') produced.add('laser');
  if (evoBranchOf('magnet') === 'B') produced.add('echo');
  if (evoBranchOf('war-drum') === 'A') { produced.add('ricochet'); produced.add('slot_power'); }
  if (evoBranchOf('war-drum') === 'B') produced.add('crit');
  if (evoBranchOf('snowball') === 'A') produced.add('blast');
  if (evoBranchOf('oil-canister') === 'B') produced.add('blast');
  if (evoBranchOf('rally-horn') !== null) produced.add('laser');
  if (evoBranchOf('aegis-ward') === 'B') produced.add('blast');
  if (evoBranchOf('crossbow-sight') === 'B') produced.add('laser');
  if (evoBranchOf('bowling-ball') === 'A') produced.add('slot_power');
  if (evoBranchOf('twin-seed') === 'A') produced.add('echo');
  if (evoBranchOf('proximity-mine') === 'B' && !pureOpticsOwned) produced.add('slot_power');
  if (evoBranchOf('prism-compass') === 'A') produced.add('echo');
  if (evoBranchOf('understudy') === 'B') produced.add('crit');
  if (evoBranchOf('world-brush') === 'B') produced.add('coins');
  if (evoBranchOf('bonsai-sapling') === 'B') produced.add('coins');
  if (evoBranchOf('wild-card') === 'B') produced.add('coins');

  if (run.maxHearts > 8) produced.add('vitality');
  if (run.deck?.some(c => Boolean(c.marked) || c.stamps?.includes('powder'))) produced.add('marks');
  if (run.deck?.some(c => c.stamps?.includes('prism'))) produced.add('laser');
  if (run.deck?.some(c => c.stamps?.includes('oil'))) produced.add('fire');
  if (run.deck?.some(c => c.stamps?.includes('powder'))) produced.add('blast');
  if (run.deck?.some(c => c.stamps?.includes('mirror'))) produced.add('clones');
  if (pureOpticsOwned) {
    produced.delete('blast');
    produced.delete('fire');
    consumed.delete('blast');
    consumed.delete('fire');
  }
  return { produced, consumed };
};

export const computeShopSynergyCallout = (
  run: LabRunState,
  kind: LabShopOfferKind,
  itemId: string
): string | undefined => {
  const { produced, consumed } = buildCurrentProfile(run);
  if (kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(itemId);
    const hit = c?.tags?.find(a => produced.has(a) || consumed.has(a));
    return hit ? `UPGRADES YOUR ${LAB_ATTR_MAP[hit].label.toUpperCase()} BUILD!` : undefined;
  }
  if (kind === 'dare') return undefined;
  if (kind === 'relic') {
    const r = LAB_RELIC_MAP.get(itemId);
    if (!r) return undefined;
    if (isRelicDeadForBuild(r, produced, hasStickyBuild(run), targetLabBoardSize(run), hasGlassBuild(run), run)) {
      return undefined;
    }
    const hitFrom = r.from.find(a => produced.has(a));
    const hitTo = r.to.find(a => consumed.has(a));
    if (hitFrom && hitTo && hitFrom !== hitTo) {
      return `COMPLETES LOOP: ${LAB_ATTR_MAP[hitFrom].short} to ${LAB_ATTR_MAP[hitTo].short}!`;
    }
    if (hitFrom) return `FEEDS OFF YOUR ${LAB_ATTR_MAP[hitFrom].label.toUpperCase()}!`;
    if (hitTo) return `POWERS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} ENGINE!`;
    return undefined;
  }
  const w = LAB_WEAPON_MAP.get(itemId);
  if (!w) return undefined;
  if (hasLabWeapon(run, itemId)) {
    const lv = getLabWeaponLevel(run, itemId);
    return lv < MAX_WEAPON_LEVEL ? `UPGRADE TO LV ${lv + 1}!` : undefined;
  }
  const hitTo = w.produces.find(a => consumed.has(a));
  if (hitTo) return `FUELS YOUR ${LAB_ATTR_MAP[hitTo].label.toUpperCase()} RELICS!`;
  return undefined;
};

export const computeLabRarityOdds = (floor: number, luck = 0): readonly [number, number, number, number] => {
  const f = Math.max(1, Math.floor(floor));
  const effLuck = Math.min(120, Math.max(0, luck));
  const luckNorm = effLuck / 120;

  let t4 = f >= 5 ? Math.min(34, 12 + (f - 5) * 6) : f === 4 ? 5 : 0;
  if (f >= 4) t4 = Math.min(44, Math.round(t4 + luckNorm * 18));
  else if (f === 3 && effLuck >= 35) t4 = Math.min(10, Math.round((effLuck - 30) * 0.12));

  let t3 = f >= 3 ? Math.min(40, 16 + (f - 3) * 6) : f === 2 ? 6 : 0;
  if (f >= 2) t3 = Math.min(44, Math.round(t3 + luckNorm * 18));
  else if (effLuck >= 15) t3 = Math.min(14, Math.round((effLuck - 10) * 0.16));

  let t2 = f === 1 ? 18 : f === 2 ? 32 : f === 3 ? 38 : Math.max(24, 40 - (f - 3) * 3);
  t2 = Math.min(46, Math.round(t2 + luckNorm * (f <= 2 ? 18 : 6)));
  t2 = Math.min(t2, Math.max(0, 92 - t3 - t4));
  const t1 = Math.max(0, 100 - t2 - t3 - t4);
  return [t1, t2, t3, t4] as const;
};

export const computeLabOfferPrice = (basePrice: number, floor: number, fighter?: CharacterName): number => {
  const extraFloors = Math.max(0, Math.floor(floor) - 2);
  const raw = basePrice * (1 + extraFloors * 0.12) + extraFloors * 2;
  const heroMult = fighter ? (getLabFighterPassive(fighter).shopPriceMult ?? 1) : 1;
  return Math.max(1, Math.round(raw * heroMult));
};

const rollLabRarity = (odds: readonly [number, number, number, number], rng: () => number): LabRarity => {
  const r = rng() * 100;
  if (r < odds[3]) return 4;
  if (r < odds[3] + odds[2]) return 3;
  if (r < odds[3] + odds[2] + odds[1]) return 2;
  return 1;
};

export const fitsLabHero = (fighter: CharacterName, kind: LabShopOfferKind, itemId: string): boolean =>
  fitsLabHeroRule(fighter, kind, itemId);

/**
 * Bug B14 FIXED:
 *  - Current hero's own Signature is ALWAYS unlocked from Run 1!
 *  - Other heroes' Signatures appear as global cameos (`0.5×` weight, max `1` cameo/Shop)!
 */
const canOfferRelic = (run: LabRunState, relicId: string): boolean => {
  const def = LAB_RELIC_MAP.get(relicId);
  if (!def) return false;
  if (isOfferPausedByPureOptics(run, 'relic', relicId)) return false;
  // Never offer or let players buy/claim Master's Anvil before Floor 3 or with 0 unevolved weapons!
  if (relicId === 'master-anvil' && (run.floor < 3 || unevolvedOwnedWeaponIds(run).length <= (run.freeEvoTokens ?? 0))) return false;
  // Never offer Prism Veil when the next floor already starts with 4 traits (adds 0 traits!).
  if (relicId === 'prism-veil' && upcomingLabFoeTraits(run).length >= 4) return false;
  if (!isSignatureUnlockedForHero(run.fighter, relicId, run.unlockedItems, true)) return false;
  if (def.maxStacks !== undefined && relicCount(run, relicId) >= def.maxStacks) return false;
  return canPayHearts(run, 'relic', relicId);
};

const craftDefToAction = (
  run: LabRunState,
  def: import('./types').LabShopCraftDef
): ShopCraftAction | null => {
  if (!def.craftKind) return null;
  const rtRun = asRunRt(run);
  switch (def.craftKind) {
    case 'remove_5_trait':
      return { kind: 'remove_5_trait', count: def.craftCount ?? 5, usesSoFar: rtRun.craftRemove5Uses ?? 0 };
    case 'repaint_8_trait':
      return { kind: 'repaint_8_trait', trait: 'color', count: def.craftCount ?? 8 };
    case 'repaint_8_bolts':
      return { kind: 'repaint_8_bolts', count: def.craftCount ?? 12 };
    case 'mark_coat':
      return { kind: 'mark_coat', count: def.craftCount ?? 6 };
    case 'glass_coat':
      return { kind: 'glass_coat', count: def.craftCount ?? 6 };
    case 'gold_dip':
      return { kind: 'gold_dip', count: def.craftCount ?? 4 };
    case 'gold_bonus':
      return { kind: 'gold_bonus', count: def.craftCount ?? 1, amount: def.craftAmount ?? 20 };
    case 'sticky_coat':
      return { kind: 'sticky_coat', count: def.craftCount ?? 7 };
    case 'steel_forge':
      return { kind: 'steel_forge', count: def.craftCount ?? 2 };
    case 'wild_stamp':
      return {
        kind: 'wild_stamp',
        count: def.craftCount ?? 2,
        ...(run.floorTraitPlan?.[run.floor]?.start ? { activeTraits: run.floorTraitPlan[run.floor].start } : {}),
      };
    case 'retrigger_pack':
      return { kind: 'retrigger_pack', stamps: def.craftCount ?? 3, usesSoFar: rtRun.craftRetriggerPackUses ?? 0 };
    case 'pop_off_stamp':
      return { kind: 'pop_off_stamp', stamp: def.craftStamp ?? 'oil_slick', count: def.craftCount ?? 3 };
  }
};

const computeShopCraftOfferPrice = (
  run: LabRunState,
  def: import('./types').LabShopCraftDef,
  priceMult: number
): number => {
  const action = craftDefToAction(run, def);
  const basePrice = action ? getShopCraftCost(action) : def.price;
  const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
  return Math.max(1, Math.round(basePrice * heroMult * priceMult));
};

/** Whether a craft on the shelf can still do anything for this run (re-checked by the Shop and Auto-Buy after each purchase). */
export const labCraftHasEffect = (run: LabRunState, craftId: string): boolean => {
  const def = LAB_SHOP_CRAFT_MAP.get(craftId);
  if (!def) return false;
  if (PURE_OPTICS_BLOCKED_CRAFTS.has(craftId) && run.relics.includes('pure-optics-rig')) return false;
  if (def.craftKind === 'remove_5_trait') {
    if ((run.deck?.length ?? 81) <= DECK_MIN_CARDS) return false;
    if (run.deck && !run.deck.some(c => cardSuperstarScore(c) === 0 && !c.isTrapSpike)) return false;
  }
  if (def.craftKind === 'steel_forge' && run.deck) {
    const plainSteelable = run.deck.filter(c => c.material !== 'steel' && cardSuperstarScore(c) === 0 && !c.isTrapSpike);
    if (plainSteelable.length < (def.craftCount ?? 2)) return false;
  }
  if (def.craftKind === 'repaint_8_trait' && run.deck) {
    if (
      !COLORS.some(col =>
        run.deck!.some(
          (c, idx) =>
            c.color !== col && isDeckCardRepaintEligible(c, 'color') && canAddCardWithDna(run.deck!, { ...c, color: col }, idx)
        )
      )
    ) {
      return false;
    }
  }
  if ((def.craftKind === 'gold_dip' || def.craftKind === 'glass_coat') && run.deck) {
    if (!run.deck.some(c => (!c.material || c.material === 'paper') && !c.isTrapSpike)) return false;
  }
  if (def.craftKind === 'gold_bonus' && run.deck && !run.deck.some(isDeckCardBuffEligible)) {
    return false;
  }
  if (def.craftKind === 'sticky_coat' && run.deck && !run.deck.some(c => isDeckCardStickyEligible(c, 2))) {
    return false;
  }
  if (def.craftKind === 'retrigger_pack' && run.deck && !run.deck.some(c => isDeckCardBuffEligible(c) && (c.retriggerCount ?? 0) < 2)) {
    return false;
  }
  if (def.startingLinksGain && run.attrs.startingLinks >= maxEffectiveStartingLinks(run)) return false;
  if (def.craftKind === 'mark_coat' && run.deck && !run.deck.some(c => isDeckCardBuffEligible(c) && !c.marked)) {
    return false;
  }
  if (
    def.craftKind === 'repaint_8_bolts' &&
    run.deck &&
    !run.deck.some(
      (c, idx) =>
        c.shape !== 'squiggle' && isDeckCardBoltForgeEligible(c) && canAddCardWithDna(run.deck!, { ...c, shape: 'squiggle' }, idx)
    )
  ) {
    return false;
  }
  if (
    def.craftKind === 'wild_stamp' &&
    run.deck &&
    !run.deck.some(c => isDeckCardBuffEligible(c) && (!c.wildMask || Object.keys(c.wildMask).length === 0))
  ) {
    return false;
  }
  if (def.craftKind === 'pop_off_stamp' && def.craftStamp && def.craftStamp !== 'echo_well' && run.deck) {
    const stamp = def.craftStamp;
    const mapped = POP_OFF_STAMPS[stamp]?.cardStamp;
    if (mapped && !run.deck.some(c => isDeckCardPopOffStampEligible(c, stamp))) {
      return false;
    }
  }
  if (def.boardTileStamp === 'echo_well') {
    const boardSize = targetLabBoardSize(run);
    const hasOpenSlot = Array.from({ length: boardSize }, (_, i) => i).some(
      i => run.boardSlotStamps?.[i] !== 'echo_well'
    );
    if (!hasOpenSlot) return false;
  }
  return true;
};

/** Whether the Shop may put this craft on a new shelf: it must do something, and first-shop tutorials stay 1-tap. */
export const canOfferCraft = (run: LabRunState, craftId: string): boolean => {
  if (!labCraftHasEffect(run, craftId)) return false;
  // Keep board-tile pickers off Floor 2 Shop 1 when 0 buys have happened so first-shop tutorials stay 1-tap!
  if (LAB_SHOP_CRAFT_MAP.get(craftId)?.boardTileStamp && run.floor <= 2 && run.stats.shopBuys === 0) return false;
  return true;
};

const canOfferDare = (run: LabRunState, dareId: string): boolean => {
  if (run.floor < 2 || run.floor > 5) return false;
  const valid = getAvailableCrimsonDares(run, run.difficulty, { shopFloor: run.floor });
  return valid.some(d => d.id === dareId) && canPayHearts(run, 'dare', dareId);
};

/** Weighted picker for Soft 3-Path Shop Affinity (1.6× owned tags + bridge relics, 0.5× cameo signatures, ZERO locks!). */
const pickWeighted = <T>(items: readonly T[], weightOf: (item: T) => number, rng: () => number): T | null => {
  let total = 0;
  const weights: number[] = [];
  for (const item of items) {
    const w = Math.max(0.01, weightOf(item));
    weights.push(w);
    total += w;
  }
  if (total <= 0 || items.length === 0) return null;
  let roll = rng() * total;
  for (let i = 0; i < items.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return items[i];
  }
  return items[items.length - 1];
};

const computeRerollCostForShop = (fighter: CharacterName, floor: number, paidRerolls: number, couponCount: number): number => {
  const idx = Math.min(LAB_REROLL_LADDER.length - 1, Math.max(0, paidRerolls));
  const lateFloorSurcharge = floor >= 4 ? 5 : 0;
  const base = (LAB_REROLL_LADDER[idx] + lateFloorSurcharge) * (fighter === 'Plump Pig' ? HERO.pigRollCostMult : 1);
  return Math.max(1, Math.floor(base * Math.pow(0.9, couponCount))); // down, so 10% off a 5-coin Roll is felt
};

/** How many cards the Shop lays out: as many as a Treasure Chest, few enough to read them all. */
export const LAB_SHOP_SIZE = 3;
/** The first Roll of every Shop is on the house: three cards you do not like are never the end of it. */
export const LAB_SHOP_FREE_ROLLS = 1;

export const generateLabShop = (
  run: LabRunState,
  rerolls = 0,
  preservedLocks?: readonly LabShopOffer[],
  opts?: { baseFreeRerollsOverride?: number; carryLocksFromPrevShop?: boolean }
): { run: LabRunState; shop: LabShopState } => {
  const nextRun: LabRunState = { ...run, lockedShopOffers: [] };
  const rng = () => nextLabRand(nextRun);
  const liveStats = computeLabLiveStats(nextRun);
  const rarityOdds = computeLabRarityOdds(nextRun.floor, liveStats.luck);
  const maxWeapons = maxLabWeaponsFor(nextRun);
  const isTabby = nextRun.fighter === 'Orange Tabby' || Boolean(nextRun.bloodShopHearts);
  const { produced } = buildCurrentProfile(nextRun);

  // Coupon Clip: -10% on everything (`0.90^k`)
  const couponCount = relicCount(nextRun, 'coupon-clip');
  const priceMult = Math.pow(0.9, couponCount);
  const hookCount = relicCount(nextRun, 'cursed-hook');

  const lockedCarry: LabShopOffer[] = (preservedLocks ?? run.lockedShopOffers ?? [])
    .filter(o => !o.sold && o.locked && !isOfferPausedByPureOptics(nextRun, o.kind, o.itemId))
    .filter(o => {
      if (o.kind === 'weapon') {
        if (hasLabWeapon(nextRun, o.itemId)) return canUpgradeLabWeapon(nextRun, o.itemId);
        return nextRun.weapons.length < maxWeapons;
      }
      if (o.kind === 'craft') return canOfferCraft(nextRun, o.itemId);
      if (o.kind === 'dare') return canOfferDare(nextRun, o.itemId);
      return canOfferRelic(nextRun, o.itemId);
    })
    .slice(0, LAB_SHOP_SIZE)
    .map(o => {
      const fromPrev = Boolean(opts?.carryLocksFromPrevShop || o.lockedFromPrevShop);
      const baseP = o.preLockPrice ?? o.price;
      const shouldDiscount = fromPrev && hookCount > 0 && !o.gift && baseP > 0;
      const upFrom =
        o.kind === 'weapon' && hasLabWeapon(nextRun, o.itemId) && canUpgradeLabWeapon(nextRun, o.itemId)
          ? (getLabWeaponLevel(nextRun, o.itemId) as 1 | 2 | 3 | 4)
          : undefined;
      return {
        ...o,
        ...(fromPrev ? { lockedFromPrevShop: true } : {}),
        ...(shouldDiscount
          ? { preLockPrice: baseP, price: Math.max(1, Math.round(baseP * Math.pow(0.65, hookCount))) }
          : {}),
        ...(upFrom !== undefined ? { upgradeFromLevel: upFrom } : { upgradeFromLevel: undefined }),
        synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId),
        bloodShopEligible:
          isTabby &&
          o.price > 0 &&
          !(o.kind === 'relic' && MAX_HEART_GRANTING_RELICS.has(o.itemId)),
      };
    });

  const offers: LabShopOffer[] = [...lockedCarry];
  const usedWeaponIds = new Set(offers.filter(o => o.kind === 'weapon').map(o => o.itemId));
  const usedRelicIds = new Set(offers.filter(o => o.kind === 'relic').map(o => o.itemId));
  const usedCraftIds = new Set(offers.filter(o => o.kind === 'craft').map(o => o.itemId));
  const usedDareIds = new Set(offers.filter(o => o.kind === 'dare').map(o => o.itemId));
  let cameosInShop = offers.filter(
    o => o.kind === 'relic' && LAB_SIGNATURE_SET.has(o.itemId) && LAB_SIGNATURE_ITEM[nextRun.fighter] !== o.itemId
  ).length;

  // Bug B14 FIXED: Current hero's own Signature is ALWAYS unlocked Run 1 & guaranteed Shop 2 (Floor 3)!
  const isNeutralHero = (nextRun.fighter as string) === '__neutral__';
  const ownItem = isNeutralHero ? undefined : LAB_SIGNATURE_ITEM[nextRun.fighter];
  const hasSticky = hasStickyBuild(nextRun);
  const hasGlass = hasGlassBuild(nextRun);
  const heroSyn = getLabFighterPassive(nextRun.fighter).synergies;
  const activeBuildAttrs = new Set<LabAttrId>([...produced, ...heroSyn]);
  if (
    ownItem &&
    nextRun.floor === LAB_SIGNATURE_SHOP_FLOOR &&
    offers.length < LAB_SHOP_SIZE &&
    !usedRelicIds.has(ownItem) &&
    canOfferRelic(nextRun, ownItem) &&
    // Never force a Signature that Pure Optics Rig makes dead (e.g. Ember Tiger's Eternal Flame).
    !(relicCount(nextRun, 'pure-optics-rig') > 0 && isRelicBlockedByPureOptics(LAB_RELIC_MAP.get(ownItem)!))
  ) {
    const def = LAB_RELIC_MAP.get(ownItem)!;
    usedRelicIds.add(ownItem);
    offers.push({
      id: `offer-s-${run.floor}-${rerolls}`,
      kind: 'relic',
      itemId: ownItem,
      rarity: def.rarity,
      signature: true,
      sold: false,
      locked: false,
      price: Math.max(1, Math.round(computeLabOfferPrice(def.price, nextRun.floor, nextRun.fighter) * priceMult)),
      synergyCallout: computeShopSynergyCallout(nextRun, 'relic', ownItem),
      fitsHero: true,
      bloodShopEligible: isTabby && !MAX_HEART_GRANTING_RELICS.has(ownItem),
    });
  }

  const openSlots = Math.max(0, LAB_SHOP_SIZE - offers.length);
  const canTakeWeapons = nextRun.weapons.length < maxWeapons;
  const lockedWeaponCount = offers.filter(o => o.kind === 'weapon').length;
  const pureOpticsOwnedShop = relicCount(nextRun, 'pure-optics-rig') > 0;
  // Owned weapons below Lv 5 can ALWAYS upgrade in place — even when the weapon belt is full!
  const upgradeableWeapons = LAB_WEAPONS.filter(
    w =>
      !usedWeaponIds.has(w.id) &&
      canUpgradeLabWeapon(nextRun, w.id) &&
      !(pureOpticsOwnedShop && PURE_OPTICS_BLOCKED_WEAPONS.has(w.id))
  );
  const hasSigInShop = offers.some(o => Boolean(o.signature));
  let targetWeapons = 0;
  if (!canTakeWeapons) {
    if (upgradeableWeapons.length > 0 && lockedWeaponCount === 0 && openSlots > 0) {
      const upgradeRollChance = maxWeapons <= 3 ? 0.72 : 0.5;
      targetWeapons = rng() < upgradeRollChance ? 1 : 0;
    }
  } else if (nextRun.floor === LAB_SIGNATURE_SHOP_FLOOR && hasSigInShop) {
    // Fix #1: Shop 2 Signature slot caps weapons to 1 so non-sig relics stay guaranteed!
    targetWeapons = Math.max(0, Math.min(openSlots, 1 - lockedWeaponCount));
  } else if (nextRun.floor <= 3 && nextRun.weapons.length < 3) {
    targetWeapons = Math.max(0, Math.min(openSlots, 2 - lockedWeaponCount));
  } else {
    const desired = nextRun.weapons.length >= 3 ? 1 : rng() < 0.45 ? 2 : 1;
    targetWeapons = Math.max(0, Math.min(openSlots, desired - lockedWeaponCount));
  }

  const heroFit = (kind: LabShopOfferKind, itemId: string) => fitsLabHero(nextRun.fighter, kind, itemId);
  const buildFitRelic = (r: (typeof LAB_RELICS)[number]): boolean => {
    if (r.signatureOf && r.signatureOf === nextRun.fighter) return true;
    if (hasSticky && STICKY_RELIC_IDS.has(r.id)) return true;
    const touches =
      r.from.some(a => activeBuildAttrs.has(a)) ||
      (r.from.length === 0 && r.to.some(a => activeBuildAttrs.has(a)));
    if (!touches) return false;
    return !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun);
  };

  // In-Place Weapon Upgrades (`Lv 1 → Lv 5`): maxed Lv 5 weapons leave the pool; owned < Lv 5 upgrades appear reliably!
  const pickWeaponForSlot = (offerPos: number): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const rawCandidates = canTakeWeapons
      ? LAB_WEAPONS.filter(w => !usedWeaponIds.has(w.id) && (!hasLabWeapon(nextRun, w.id) || canUpgradeLabWeapon(nextRun, w.id)))
      : upgradeableWeapons.filter(w => !usedWeaponIds.has(w.id));
    const candidates = pureOpticsOwnedShop
      ? rawCandidates.filter(w => !PURE_OPTICS_BLOCKED_WEAPONS.has(w.id))
      : rawCandidates;
    if (candidates.length === 0) return null;
    const exactTier = candidates.filter(w => w.rarity === targetTier);
    const inTier = candidates.filter(w => w.rarity <= targetTier);
    // Keep owned upgradeable weapons eligible across rarity rolls so Lv 1 -> 5 upgrades stay reliable!
    const ownedUpgrades = candidates.filter(w => canUpgradeLabWeapon(nextRun, w.id));
    const basePool = exactTier.length > 0 ? exactTier : inTier.length > 0 ? inTier : candidates;
    const pool = ownedUpgrades.length > 0 ? [...new Set([...basePool, ...ownedUpgrades])] : basePool;
    const isCairnFieldStone = (wid: string) => nextRun.fighter === 'Cairn Turtle' && wid === 'field-stone';

    // Offer #1 (60%): softly bias directly toward Hero/owned-tag/upgrade weapons so every hero builds depth!
    if (offerPos === 0 && rng() < 0.6) {
      const heroOnly = pool.filter(w => (canUpgradeLabWeapon(nextRun, w.id) || heroFit('weapon', w.id)) && !isCairnFieldStone(w.id));
      const heroWeapons =
        heroOnly.length > 0
          ? heroOnly
          : pool.filter(w => !isCairnFieldStone(w.id) && w.produces.some(a => a !== 'board' && produced.has(a)));
      const fallbackHero =
        heroWeapons.length > 0
          ? heroWeapons
          : candidates.filter(
              w => !isCairnFieldStone(w.id) && (canUpgradeLabWeapon(nextRun, w.id) || heroFit('weapon', w.id) || w.produces.some(a => a !== 'board' && produced.has(a)))
            );
      if (fallbackHero.length > 0) {
        const upBias = nextRun.fighter === 'Bandit Raccoon' && nextRun.weapons.length < 5 ? 1.15 : 2.2;
        return pickWeighted(fallbackHero, w => (canUpgradeLabWeapon(nextRun, w.id) ? upBias : 1.0), rng)?.id ?? null;
      }
    }

    const picked = pickWeighted(pool, w => {
      let weight = 1.0;
      const isUpgrade = canUpgradeLabWeapon(nextRun, w.id);
      if (isUpgrade) {
        weight *= nextRun.fighter === 'Bandit Raccoon' && nextRun.weapons.length < 5
          ? 1.2
          : nextRun.weapons.length >= 3 ? 2.6 : 2.0;
      }
      if (isCairnFieldStone(w.id)) {
        return isUpgrade ? 0.9 : 0.7;
      }
      if (heroFit('weapon', w.id)) weight *= 2.0;
      if (w.produces.some(a => a !== 'board' && produced.has(a))) weight *= 2.0;
      else if (w.produces.some(a => produced.has(a))) weight *= 1.4;
      if (offerPos === 0 && nextRun.floor <= 4 && w.isBoardShaper) weight *= 1.5;
      return weight;
    }, rng);
    return picked?.id ?? null;
  };

  // Dynamic Build-Aware Shop Affinity (Fix #2: specific weapon tags 3.2×, passive 2.4×, board/hero 1.8×, live-pool dead-payoff guard, 0.5× cameo max 1/Shop)
  const pickRelicForSlot = (offerPos: number): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const eligible = LAB_RELICS.filter(r => {
      if (usedRelicIds.has(r.id) || !canOfferRelic(nextRun, r.id)) return false;
      const isCameo = Boolean(r.signatureOf && r.signatureOf !== nextRun.fighter);
      if (isCameo && cameosInShop >= 1) return false;
      return true;
    });
    if (eligible.length === 0) return null;
    const liveEligible = eligible.filter(
      r => !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun)
    );
    const activeEligible = liveEligible.length > 0 ? liveEligible : eligible;
    const exactTier = activeEligible.filter(r => r.rarity === targetTier);
    const fallbackTier = activeEligible.filter(r => r.rarity <= targetTier);
    const pool = exactTier.length > 0 ? exactTier : fallbackTier.length > 0 ? fallbackTier : activeEligible;

    // Guarantee strong Hero/build-tag visibility if no prior NON-signature offer in this Shop fits yet
    const isNeutralHero = (nextRun.fighter as string) === '__neutral__';
    const alreadyHasPriorityFit = isNeutralHero
      ? offers.some(o => !o.signature && Boolean(o.synergyCallout))
      : offers.some(o => !o.signature && Boolean(o.fitsHero));
    if ((offerPos === 0 && rng() < 0.6) || (!alreadyHasPriorityFit && offerPos >= 2 && rng() < 0.92)) {
      const liveHeroRelics = isNeutralHero
        ? []
        : pool.filter(r => heroFit('relic', r.id) && !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun));
      const liveHeroFallback =
        !isNeutralHero && liveHeroRelics.length === 0
          ? activeEligible.filter(
              r => heroFit('relic', r.id) && !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun) && r.rarity <= Math.max(2, targetTier)
            )
          : liveHeroRelics;
      const fitRelics = liveHeroFallback.length > 0 ? liveHeroFallback : pool.filter(buildFitRelic);
      const fallbackFit =
        fitRelics.length > 0
          ? fitRelics
          : activeEligible.filter(r => buildFitRelic(r) && r.rarity <= Math.max(2, targetTier));
      if (fallbackFit.length > 0) {
        const chosen = pickWeighted(fallbackFit, r => {
          const stickyDirect = hasSticky && STICKY_RELIC_IDS.has(r.id);
          const specificDirect = stickyDirect || r.from.some(a => a !== 'board' && produced.has(a));
          const boardDirect = r.from.some(a => a === 'board' && produced.has(a));
          return specificDirect ? 3.2 : boardDirect ? 1.5 : 1.0;
        }, rng);
        if (chosen) {
          if (chosen.signatureOf && chosen.signatureOf !== nextRun.fighter) cameosInShop += 1;
          return chosen.id;
        }
      }
    }

    const picked = pickWeighted(pool, r => {
      let weight = 1.0;
      const isCameo = Boolean(r.signatureOf && r.signatureOf !== nextRun.fighter);
      if (isCameo) weight *= LAB_SIGNATURE_CAMEO_WEIGHT; // 0.5× cameo weight
      const stickyDirect = hasSticky && STICKY_RELIC_IDS.has(r.id);
      const specificFrom = stickyDirect || r.from.some(a => a !== 'board' && produced.has(a));
      const passiveTagMatch = r.from.length === 0 && r.to.some(a => a !== 'board' && produced.has(a));
      const boardOnlyFrom = !specificFrom && r.from.some(a => a === 'board' && produced.has(a));
      const fits = buildFitRelic(r);
      if (specificFrom) weight *= 3.2;
      else if (passiveTagMatch) weight *= 2.4;
      else if (boardOnlyFrom || fits) weight *= 1.8;
      else if (isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun)) weight *= 0.1;
      return weight;
    }, rng);

    if (picked?.signatureOf && picked.signatureOf !== nextRun.fighter) {
      cameosInShop += 1;
    }
    return picked?.id ?? null;
  };

  for (let wIdx = 0; wIdx < targetWeapons && offers.length < LAB_SHOP_SIZE; wIdx++) {
    const wid = pickWeaponForSlot(offers.length);
    if (!wid) break;
    usedWeaponIds.add(wid);
    const def = LAB_WEAPON_MAP.get(wid)!;
    const isUpgrade = canUpgradeLabWeapon(nextRun, wid);
    const curLv = isUpgrade ? getLabWeaponLevel(nextRun, wid) : 0;
    const targetLv = clampWeaponLevel(curLv + 1);
    const rawPrice = computeLabOfferPrice(def.price, nextRun.floor, nextRun.fighter);
    const scaledPrice = isUpgrade ? computeWeaponUpgradeOfferPrice(rawPrice, targetLv) : rawPrice;
    offers.push({
      id: `offer-w-${run.floor}-${rerolls}-${wIdx}`,
      kind: 'weapon',
      itemId: wid,
      rarity: def.rarity,
      price: Math.max(1, Math.round(scaledPrice * priceMult)),
      sold: false,
      locked: false,
      ...(isUpgrade ? { upgradeFromLevel: curLv as 1 | 2 | 3 | 4 } : {}),
      tradeoffLabel: def.tradeoffLabel,
      synergyCallout: computeShopSynergyCallout(nextRun, 'weapon', wid),
      fitsHero: isUpgrade || heroFit('weapon', wid),
      bloodShopEligible: isTabby,
    });
  }

  // One Shop for every kind of card — Fix #4 (`#18 F2`): exactTier first so T3/T4 crafts actually appear!
  const pickCraftForSlot = (): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const pureOpticsOwned = relicCount(nextRun, 'pure-optics-rig') > 0;
    const eligible = LAB_SHOP_CRAFTS.filter(
      c => !usedCraftIds.has(c.id) && canOfferCraft(nextRun, c.id) && !(pureOpticsOwned && PURE_OPTICS_BLOCKED_CRAFTS.has(c.id))
    );
    if (eligible.length === 0) return null;
    const exactTier = eligible.filter(c => c.rarity === targetTier);
    const inTier = eligible.filter(c => c.rarity <= targetTier);
    const pool = exactTier.length > 0 ? exactTier : inTier.length > 0 ? inTier : eligible;
    const picked = pickWeighted(pool, c => {
      let weight = 1.0;
      const matchesSticky = hasSticky && c.id === 'craft-sticky-7';
      const matchesBuild = matchesSticky || Boolean(c.tags?.some(a => a !== 'board' && produced.has(a)));
      const matchesHero = heroFit('craft', c.id);
      if (matchesBuild) weight *= 2.4;
      else if (matchesHero) weight *= 1.6;
      else if (c.tags && c.tags.length > 0 && c.tags.every(a => HARD_DEP_SHOP_ATTRS.has(a) && !activeBuildAttrs.has(a))) {
        weight *= 0.35;
      }
      return weight;
    }, rng);
    return picked?.id ?? null;
  };

  let craftsInShop = offers.filter(o => o.kind === 'craft').length;
  let daresInShop = offers.filter(o => o.kind === 'dare').length;
  let wantCraftSlot = craftsInShop === 0 && offers.length < LAB_SHOP_SIZE && rng() < (nextRun.floor >= 3 ? 0.62 : 0.45);
  const validDares =
    nextRun.floor >= 2 && nextRun.floor <= 5
      ? getAvailableCrimsonDares(nextRun, nextRun.difficulty, { shopFloor: nextRun.floor }).filter(
          d => !usedDareIds.has(d.id) && canPayHearts(nextRun, 'dare', d.id)
        )
      : [];
  // Keep Shop 1 guided tutorial clean (weapons/relics/crafts); Dare items roll on Shops 1–4 when unlocked!
  let wantDareSlot =
    daresInShop === 0 &&
    validDares.length > 0 &&
    offers.length < LAB_SHOP_SIZE &&
    !(nextRun.floor === 2 && nextRun.stats.shopBuys === 0) &&
    rng() < 0.28;

  // Fix #1: Cap `Craft + Dare <= 1` per roll AND guarantee `>= 1` non-sig Relic slot!
  if (wantCraftSlot && wantDareSlot) {
    if (rng() < 0.62) wantDareSlot = false;
    else wantCraftSlot = false;
  }
  const hasNonSigRelicCarried = offers.some(o => o.kind === 'relic' && !o.signature);
  if (LAB_SHOP_SIZE - offers.length <= 1 && !hasNonSigRelicCarried) {
    wantCraftSlot = false;
    wantDareSlot = false;
  }

  let rIdx = 0;
  let cIdx = 0;
  let dIdx = 0;
  while (offers.length < LAB_SHOP_SIZE) {
    // Reserve last slots for rolled Deck/Tile craft or Dare item so weapons & hero signature stay prominent first!
    const slotsLeft = LAB_SHOP_SIZE - offers.length;
    if (wantCraftSlot && craftsInShop === 0 && slotsLeft <= (wantDareSlot && daresInShop === 0 ? 2 : 1)) {
      const cid = pickCraftForSlot();
      if (cid) {
        usedCraftIds.add(cid);
        craftsInShop += 1;
        const def = LAB_SHOP_CRAFT_MAP.get(cid)!;
        const price = computeShopCraftOfferPrice(nextRun, def, priceMult);
        offers.push({
          id: `offer-c-${run.floor}-${rerolls}-${cIdx}`,
          kind: 'craft',
          itemId: cid,
          rarity: def.rarity,
          price,
          sold: false,
          locked: false,
          synergyCallout: computeShopSynergyCallout(nextRun, 'craft', cid),
          fitsHero: heroFit('craft', cid),
          bloodShopEligible: isTabby && price > 0,
        });
        cIdx += 1;
        continue;
      }
    }
    if (wantDareSlot && daresInShop === 0 && slotsLeft === 1 && validDares.length > 0) {
      const legendaryOdds = rarityOdds[3] ?? 0;
      const eligibleDares = legendaryOdds > 0 ? validDares : validDares.filter(d => d.rarity <= 3);
      const darePool = eligibleDares.length > 0 ? eligibleDares : validDares;
      const dareDef =
        pickWeighted(
          darePool,
          d => (d.rarity === 4 ? Math.max(0.15, legendaryOdds / 30) : 1),
          rng
        ) ?? darePool[0];
      usedDareIds.add(dareDef.id);
      daresInShop += 1;
      const heroMult = getLabFighterPassive(nextRun.fighter).shopPriceMult ?? 1;
      const price = Math.max(1, Math.round(dareDef.price * heroMult * priceMult));
      offers.push({
        id: `offer-d-${run.floor}-${rerolls}-${dIdx}`,
        kind: 'dare',
        itemId: dareDef.id,
        rarity: dareDef.rarity,
        price,
        sold: false,
        locked: false,
        bloodShopEligible: isTabby,
      });
      dIdx += 1;
      continue;
    }

    const rid = pickRelicForSlot(offers.length);
    if (!rid) break;
    usedRelicIds.add(rid);
    const def = LAB_RELIC_MAP.get(rid)!;
    const rawPrice = computeLabOfferPrice(def.price, nextRun.floor, nextRun.fighter);
    const deadRelicOffer = isRelicDeadForBuild(def, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun);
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
      fitsHero: !deadRelicOffer && heroFit('relic', rid),
      bloodShopEligible: isTabby && !MAX_HEART_GRANTING_RELICS.has(rid),
    });
    rIdx += 1;
  }

  // Gate D: record carried locks in `lastShop` too so carried items are never omitted from offer ledgers
  const funnel = ensureShopFunnel(nextRun.stats);
  const ledger = ensureShopOffers(nextRun.stats);
  for (const co of lockedCarry) {
    if (!ledger.lastShop.includes(co.itemId) && ledger.lastShop.length < 32) {
      ledger.lastShop.push(co.itemId);
    }
  }
  const freshOffers = offers.slice(lockedCarry.length);
  for (const fo of freshOffers) {
    funnel.offersSeen += 1;
    const relDef = fo.kind === 'relic' ? LAB_RELIC_MAP.get(fo.itemId) : undefined;
    const wepDef = fo.kind === 'weapon' ? LAB_WEAPON_MAP.get(fo.itemId) : undefined;
    const deadOffer = Boolean(
      relDef && isRelicDeadForBuild(relDef, produced, hasSticky, liveStats.boardSize, hasGlass, nextRun)
    );
    const isArch = !deadOffer && Boolean(
      fo.fitsHero ||
        fo.synergyCallout ||
        (relDef && buildFitRelic(relDef)) ||
        (wepDef && wepDef.produces.some(a => a !== 'board' && produced.has(a)))
    );
    if (isArch) {
      funnel.archOffersSeen += 1;
      if (fo.kind === 'weapon' || (fo.kind === 'relic' && !fo.signature)) {
        funnel._sawArchThisVisit = true;
      }
    }
    if (fo.kind === 'relic' && !fo.signature) funnel.nonSigRelicsSeen += 1;
    if (fo.kind === 'craft') funnel.craftsSeen += 1;
    if (!ledger.lastShop.includes(fo.itemId) && ledger.lastShop.length < 32) {
      ledger.lastShop.push(fo.itemId);
    }
    if (
      ((fo.kind === 'relic' && !fo.signature) || fo.kind === 'craft') &&
      !ledger.offeredRunItems.includes(fo.itemId) &&
      ledger.offeredRunItems.length < 48
    ) {
      ledger.offeredRunItems.push(fo.itemId);
    }
  }

  // Black Market (T3 Raccoon Signature): 1 random paid Shop item is FREE every visit (`rerolls === 0`) — prefer unlocked offers & clear `preLockPrice`!
  if (rerolls === 0 && relicCount(nextRun, 'black-market') > 0 && offers.length > 0) {
    const unlockedPaidIdx = offers
      .map((o, idx) => (o.price > 0 && !o.locked ? idx : -1))
      .filter(idx => idx >= 0);
    const paidIdx =
      unlockedPaidIdx.length > 0
        ? unlockedPaidIdx
        : offers.map((o, idx) => (o.price > 0 ? idx : -1)).filter(idx => idx >= 0);
    if (paidIdx.length > 0) {
      const freeIdx = pickOne(paidIdx, rng);
      offers[freeIdx] = { ...offers[freeIdx], price: 0, gift: true, preLockPrice: undefined };
    }
  }

  // Record exact three-card roll snapshot (AFTER Black Market gift applies) into activeShopLog
  const nextActiveShopLog = appendShopRollToLog(
    ensureActiveShopLog(nextRun),
    rerolls,
    nextRun.coins,
    snapshotShopRollOffers(nextRun, offers, lockedCarry.length)
  );
  nextRun.stats = {
    ...nextRun.stats,
    shopFunnel: funnel,
    shopOffers: ledger,
    activeShopLog: nextActiveShopLog,
  };

  const computedBaseFree = LAB_SHOP_FREE_ROLLS + (getLabFighterPassive(nextRun.fighter).freeShopRolls ?? 0) + relicCount(nextRun, 'lucky-bunny') * 2;
  const existingBaseFree = run.shop?.baseFreeRerolls;
  const baseFreeRerolls = opts?.baseFreeRerollsOverride ?? (rerolls > 0 && existingBaseFree !== undefined ? existingBaseFree : computedBaseFree);
  const freeRerollsLeft = rerolls === 0 ? baseFreeRerolls : 0;
  const paidRerolls = Math.max(0, rerolls - baseFreeRerolls);
  const computedReroll = computeRerollCostForShop(nextRun.fighter, nextRun.floor, paidRerolls, couponCount);

  const shop: LabShopState = {
    offers,
    rarityOdds,
    rerollCost: freeRerollsLeft > 0 ? 0 : computedReroll,
    rerolls,
    freeRerollsLeft,
    baseFreeRerolls,
    slotForgeCount: 0,
    linkForgeCount: 0,
    dareOffer: null,
  };
  return { run: { ...nextRun, shop }, shop };
};

/** Entering Shop: pays Plump Pig +15% coin interest & stocks offers (or waits for Pending Treasure Chest). */
export const enterLabShop = (run: LabRunState): LabRunState => {
  let next = run;
  const interestPct = run.fighter === 'Plump Pig' ? HERO.pigInterestPct : 0;
  if (interestPct > 0 && run.coins > 0) {
    const interest = Math.floor(run.coins * (interestPct / 100));
    if (interest > 0) {
      const nextCoins = run.coins + interest;
      next = {
        ...run,
        coins: nextCoins,
        attrs: { ...run.attrs, totalCoinsEarned: run.attrs.totalCoinsEarned + interest },
        ...(run.lastVictory
          ? {
              lastVictory: {
                ...run.lastVictory,
                coinReward: run.lastVictory.coinReward + interest,
                ...(run.lastVictory.coinsEarned === undefined ? null : { coinsEarned: run.lastVictory.coinsEarned + interest }),
                coinsAfterReward: nextCoins,
              },
            }
          : {}),
      };
    }
  }
  // Gate D: start a new Shop visit ledger & lossless trace when entering Shop (after pending treasure or immediately)
  const enterFunnel = ensureShopFunnel(next.stats);
  const enterLedger = ensureShopOffers(next.stats);
  enterFunnel.visits += 1;
  enterFunnel._sawArchThisVisit = false;
  enterLedger.lastShop = [];
  const visitLog = createShopVisitLog({
    forFloor: next.floor,
    coinsIn: next.coins,
    heartsIn: next.hearts,
    maxHeartsIn: next.maxHearts,
    beltIn: next.weapons.length,
    beltMax: maxLabWeaponsFor(next),
    chestChoices: next.pendingTreasure?.choices.map(c => ({ id: c.itemId, kind: c.kind, rarity: c.rarity })),
  });
  next = {
    ...next,
    stats: { ...next.stats, shopFunnel: enterFunnel, shopOffers: enterLedger, activeShopLog: visitLog },
  };
  return next.pendingTreasure
    ? { ...next, shop: null }
    : generateLabShop(next, 0, next.lockedShopOffers, { carryLocksFromPrevShop: true }).run;
};

const stockShopAfterChest = (run: LabRunState): LabRunState =>
  run.phase === 'shop'
    ? generateLabShop(run, 0, run.shop?.offers ?? run.lockedShopOffers, {
        carryLocksFromPrevShop: !run.shop,
      }).run
    : run;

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
    // Spot Power persists 100% across floors (matches Cairn Turtle, Mirror Shard, Sniper Lens & LAB_WORD_MEANINGS.slot_power!)
    const gainedInFight = Math.max(0, (fight.slotPower[i] ?? 0) - (fight.openingSlotPower[i] ?? 0));
    if (gainedInFight > 0) {
      nextSlotPower[i] = (nextSlotPower[i] ?? 0) + gainedInFight;
      hardenedSlotPower += gainedInFight;
    }
  }

  const statsNow = computeLabLiveStats(run, fight);
  const stolenPotReturn = (fight.stolenCoinsPot ?? 0) * 2;
  const coinReward = Math.round(fight.enemy.coinReward * statsNow.coinMult) + stolenPotReturn;
  const earnedFreeEvo = fight.enemy.isElite;
  const entry = run.floorEntrySnapshot;
  const runAtEntry: LabRunState | null = entry && entry.floor === fight.floor
    ? { ...run, hearts: entry.hearts, maxHearts: entry.maxHearts, coins: entry.coins, attrs: entry.attrs, slotPower: entry.slotPower, relics: entry.relics ?? run.relics, weapons: entry.weapons ?? run.weapons, evolvedWeapons: entry.evolvedWeapons ?? run.evolvedWeapons }
    : null;

  // Bug B8 FIXED: ZERO free floor-clear Hint refill on Floors 1-6!
  // Only Endless Bosses (F9, F12, ...) OR `clean-floor` Big-Brain Relic grant +1 Hint!
  let nextRunDraft: LabRunRuntimeState = {
    ...asRunRt(run),
    coins: run.coins + coinReward,
    hints: run.hints,
    slotPower: nextSlotPower,
    freeEvoTokens: run.freeEvoTokens + (earnedFreeEvo ? 1 : 0),
    attrs: {
      ...run.attrs,
      totalCoinsEarned: run.attrs.totalCoinsEarned + coinReward,
    },
    lastFloorNumber: fight.floor,
    lastFloorEnemyName: fight.enemy.name,
    lastFloorHistory: [...fight.matchHistory],
    lastFloorSourceDamage: dealtBy(run, fight),
    lastFloorSourceCoins: { ...fight.sourceCoins },
    lastFloorSourceTriggers: { ...fight.sourceTriggers },
    floorDamageHistory: [
      ...(run.floorDamageHistory ?? []),
      {
        floor: fight.floor,
        foeName: fight.enemy.name,
        totalDamage: fight.damageDealt,
        bySource: dealtBy(run, fight),
      },
    ],
    stats: { ...addFloorToStats(run.stats, fight), floorsCleared: run.stats.floorsCleared + 1 },
  };

  // Complete Crimson Dares cleanly (`bigBrainEngine.ts`: Glass Vow Heart restore, Tight-Box +40%, Turn-1 KO 20¢ refund!)
  const clearDareRt = asFightRt(fight).dareRuntime ?? asRunRt(run).dareRuntime ?? createCrimsonDareRuntimeState();
  const dareCleared = completeCrimsonDaresOnFloorClear(nextRunDraft, clearDareRt);
  nextRunDraft = {
    ...asRunRt(nextRunDraft),
    ...dareCleared.run,
    dareRuntime: dareCleared.dareRuntime,
  };
  if (dareCleared.refundedCoins > 0) {
    nextRunDraft.attrs.totalCoinsEarned += dareCleared.refundedCoins;
  }

  // Prism Veil: temporary +1 extra trait is consumed once its designated floor clears (+6 coins/Set stays all climb!).
  if (
    nextRunDraft.prismVeilNextFloor === fight.floor ||
    (hasLabShadingEnabler(nextRunDraft, fight.floor) && nextRunDraft.prismVeilNextFloor === undefined)
  ) {
    nextRunDraft.prismVeilNextFloor = -1;
  }

  // Endless Bosses (F9, F12...) grant +1 Hint
  if (fight.floor > LAB_FINAL_FLOOR && fight.floor % 3 === 0) {
    grantLabHints(nextRunDraft, 1);
  }

  // Clean Floor (Big-Brain Hint-Earner #2): 0 mistakes & 0 Hints all floor -> +1 Hint & +30% damage all climb!
  if (
    relicCount(nextRunDraft, 'clean-floor') > 0 &&
    fight.mistakes === 0 &&
    fight.hintsUsed === 0 &&
    (fight.hintedMatches ?? 0) === 0
  ) {
    grantLabHints(nextRunDraft, 1);
    nextRunDraft.attrs.bonusMatchDmgPct = (nextRunDraft.attrs.bonusMatchDmgPct ?? 0) + 30;
  }

  const summary: LabFloorSummary = {
    floor: fight.floor,
    enemyName: fight.enemy.name,
    coinReward,
    coinsEarned: nextRunDraft.coins - (runAtEntry?.coins ?? run.coins - fight.coinsEarnedThisFight),
    coinsBeforeReward: run.coins,
    coinsAfterReward: nextRunDraft.coins,
    hardenedSlotPower,
    gainedStartingLinks: 0,
    earnedFreeEvo,
    matches: fight.matches,
    biggestChainDamage: fight.biggestChainDamage,
    longestChainSteps: fight.longestChainSteps,
    ...(runAtEntry ? { grew: growthBetween(computeLabLiveStats(runAtEntry, null), runAtEntry, computeLabLiveStats(nextRunDraft, null), nextRunDraft, attr => buildReferencesAttr(nextRunDraft, attr)) } : null),
  };
  nextRunDraft.lastVictory = summary;

  if (fight.floor === LAB_FINAL_FLOOR) {
    return { ...nextRunDraft, phase: 'victory', shop: null };
  }

  return enterLabShop({ ...nextRunDraft, floor: fight.floor + 1, phase: 'shop' });
};

export const continueLabEndless = (run: LabRunState): LabRunState => {
  return enterLabShop({ ...run, floor: run.floor + 1, phase: 'shop' });
};

/** What owning this does to your hearts. Whoever calls it has asked `canPayHearts`. */
const applyLabItemHeartDelta = (
  kind: LabShopOfferKind,
  itemId: string,
  hearts: number,
  maxHearts: number
): { hearts: number; maxHearts: number } => {
  if (kind === 'relic' && itemId === 'immortal-bloom') return { hearts: hearts + 1, maxHearts: maxHearts + 1 };
  return payHearts({ hearts, maxHearts }, heartPrice(kind, itemId));
};

/** Treasure Chest (Fix #6): 3 distinct items you can use — honors fixed build profile, dead-dep filter, <=1 cameo & full-belt fuse! */
const buildLabPendingTreasure = (
  run: LabRunState,
  floor: number,
  slotIndex: number,
  rng: () => number
): LabPendingTreasureChest => {
  const live = computeLabLiveStats(run, null);
  const chestOdds = computeLabRarityOdds(floor + 1, live.luck + 20);
  const choices: LabTreasureChestChoice[] = [];
  const maxWeapons = maxLabWeaponsFor(run);
  const usedWeapons = new Set<string>();
  const usedRelics = new Set<string>();
  const { produced } = buildCurrentProfile(run);
  const hasSticky = hasStickyBuild(run);
  const hasGlass = hasGlassBuild(run);
  let chestCameos = 0;

  const pureOpticsOwnedChest = relicCount(run, 'pure-optics-rig') > 0;
  const canTakeWeapon = run.weapons.length < maxWeapons;
  const upgradeableChestWeapons = LAB_WEAPONS.filter(
    w => canUpgradeLabWeapon(run, w.id) && !(pureOpticsOwnedChest && PURE_OPTICS_BLOCKED_WEAPONS.has(w.id))
  );
  const wantWeapon = (canTakeWeapon || upgradeableChestWeapons.length > 0) && rng() < 0.6;
  if (wantWeapon) {
    const targetTier = rollLabRarity(chestOdds, rng);
    const rawPoolBase = canTakeWeapon
      ? LAB_WEAPONS.filter(w => !usedWeapons.has(w.id) && (!hasLabWeapon(run, w.id) || canUpgradeLabWeapon(run, w.id)))
      : upgradeableChestWeapons.filter(w => !usedWeapons.has(w.id));
    const poolBase = pureOpticsOwnedChest
      ? rawPoolBase.filter(w => !PURE_OPTICS_BLOCKED_WEAPONS.has(w.id))
      : rawPoolBase;
    if (poolBase.length > 0) {
      const exact = poolBase.filter(w => w.rarity === targetTier);
      const inTier = poolBase.filter(w => w.rarity <= targetTier);
      const ownedUp = poolBase.filter(w => canUpgradeLabWeapon(run, w.id));
      const tierPool = exact.length > 0 ? exact : inTier.length > 0 ? inTier : poolBase;
      const pool = ownedUp.length > 0 ? [...new Set([...tierPool, ...ownedUp])] : tierPool;
      const pick =
        pickWeighted(
          pool,
          w => {
            let weight = 1.0;
            if (canUpgradeLabWeapon(run, w.id)) weight *= 2.2;
            if (computeShopSynergyCallout(run, 'weapon', w.id)) weight *= 1.8;
            return weight;
          },
          rng
        ) ?? pool[0];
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
      LAB_RELICS.filter(r => {
        if (usedRelics.has(r.id) || !canOfferRelic(run, r.id)) return false;
        const isCameo = Boolean(r.signatureOf && r.signatureOf !== run.fighter);
        if (isCameo && chestCameos >= 1) return false;
        return true;
      }),
      rng
    );
    if (eligible.length === 0) break;
    const exact = eligible.filter(r => r.rarity === targetTier);
    const fallback = eligible.filter(r => r.rarity <= targetTier);
    const pool = exact.length > 0 ? exact : fallback.length > 0 ? fallback : eligible;
    const livePool = pool.filter(r => !isRelicDeadForBuild(r, produced, hasSticky, targetLabBoardSize(run), hasGlass, run, floor + 1));
    const pickFrom = livePool.length > 0 ? livePool : pool;
    const syn = pickFrom.find(r => Boolean(computeShopSynergyCallout(run, 'relic', r.id)) || (hasSticky && STICKY_RELIC_IDS.has(r.id)));
    const pick = syn && (rIdx === 0 || rng() < 0.65) ? syn : pickFrom[0];
    usedRelics.add(pick.id);
    if (pick.signatureOf && pick.signatureOf !== run.fighter) chestCameos += 1;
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

  // Gate D: record Treasure Chest choices into `run.stats.shopOffers.lastChest`!
  const chestLedger = ensureShopOffers(run.stats);
  chestLedger.lastChest = choices.map(c => c.itemId).slice(0, 6);
  run.stats.shopOffers = chestLedger;

  const peakRarity = choices.reduce<LabRarity>((best, c) => (c.rarity > best ? c.rarity : best), 1);
  const mapBonusCoins = relicCount(run, 'treasure-map') * 20;
  const chest: LabPendingTreasureChest & { mapBonusCoins?: number } = {
    id: `treasure-${run.seed}-f${floor}-s${slotIndex}-${run.stats.totalMatches}`,
    floor,
    slotIndex,
    peakRarity,
    choices,
    skipCoins: 12 + floor * 3,
    ...(mapBonusCoins > 0 ? { mapBonusCoins } : null),
  };
  return chest;
};

export const createLabTreasurePreview = (
  run: LabRunState,
  floor = run.floor,
  slotIndex = 4
): LabPendingTreasureChest => {
  const scratch: LabRunState = { ...run, stats: { ...run.stats } };
  const rng = () => nextLabRand(scratch);
  return buildLabPendingTreasure(scratch, floor, slotIndex, rng);
};

const appendTardigradeTrapToDeck = (run: LabRunState, count: number): LabDeckCard[] => {
  const scratch: LabRunState = { ...run };
  const rng = () => nextLabRand(scratch);
  const deck: LabDeckCard[] = run.deck && run.deck.length > 0 ? [...run.deck] : createInitialRunDeck(rng);
  for (let i = 0; i < count; i++) {
    deck.push({
      id: `tardi-trap-${deck.length}-${run.stats.shopBuys}-${i}`,
      shape: pickOne(SHAPES, rng),
      color: pickOne(COLORS, rng),
      number: pickOne(NUMBERS, rng),
      shading: pickOne(SHADINGS, rng),
      material: 'paper',
      isTrapSpike: true,
    });
  }
  return deck;
};

const appendChrysalisCardsToDeck = (run: LabRunState, count: number): LabDeckCard[] => {
  const scratch: LabRunState = { ...run };
  const rng = () => nextLabRand(scratch);
  const deck: LabDeckCard[] = run.deck && run.deck.length > 0 ? [...run.deck] : createInitialRunDeck(rng);
  for (let i = 0; i < count; i++) {
    deck.push({
      id: `chrysalis-${deck.length}-${run.stats.shopBuys}-${i}`,
      shape: pickOne(SHAPES, rng),
      color: pickOne(COLORS, rng),
      number: pickOne(NUMBERS, rng),
      shading: pickOne(SHADINGS, rng),
      material: 'paper',
      isChrysalis: true,
    });
  }
  return deck;
};

export const claimLabTreasureChoice = (
  run: LabRunState,
  choiceIndex: number
): { run: LabRunState; claimed: LabTreasureChestChoice | null } => {
  const choice = run.pendingTreasure?.choices[choiceIndex];
  if (!choice) return { run, claimed: null };
  const { kind, itemId } = choice;
  if (isOfferPausedByPureOptics(run, kind, itemId)) return { run, claimed: null };
  const maxWeapons = maxLabWeaponsFor(run);
  const fits =
    kind === 'weapon'
      ? hasLabWeapon(run, itemId)
        ? canUpgradeLabWeapon(run, itemId)
        : run.weapons.length < maxWeapons
      : canOfferRelic(run, itemId);
  if (!fits) return { run, claimed: null };

  const chestChoices = run.pendingTreasure?.choices.map(c => c.itemId) ?? [itemId];
  const opened = openLabChest(run, 0);
  const weaponGain =
    kind === 'weapon'
      ? applyWeaponGainOrUpgrade(opened, itemId, 1, `ws-${opened.weapons.length}-${itemId}-${opened.stats.totalMatches}`)
      : null;
  const masterAnvilBonus = kind === 'relic' && itemId === 'master-anvil' ? 1 : 0; // Bug B13: immediate Spark!
  const nextDeck =
    kind === 'relic' && itemId === 'tardigrade-shell'
      ? appendTardigradeTrapToDeck(opened, 1)
      : kind === 'relic' && itemId === 'prism-chrysalis'
        ? appendChrysalisCardsToDeck(opened, 6)
        : opened.deck;
  const heartDelta = applyLabItemHeartDelta(kind, itemId, run.hearts, run.maxHearts);
  const chestLog = appendShopActionToLog(
    ensureActiveShopLog(opened),
    { type: 'chest_claim', choiceIndex, itemId, kind, choices: chestChoices },
    { coins: opened.coins, hearts: heartDelta.hearts, maxHearts: heartDelta.maxHearts }
  );
  const discountOffer = (o: LabShopOffer): LabShopOffer =>
    o.sold || o.gift || o.price <= 0
      ? o
      : {
          ...o,
          price: Math.max(1, Math.round(o.price * 0.9)),
          ...(o.preLockPrice !== undefined ? { preLockPrice: Math.max(1, Math.round(o.preLockPrice * 0.9)) } : {}),
        };
  const isCouponClaim = kind === 'relic' && itemId === 'coupon-clip';
  const nextLockedOffers = isCouponClaim ? opened.lockedShopOffers.map(discountOffer) : opened.lockedShopOffers;
  const nextShopAfterClaim = isCouponClaim && opened.shop
    ? { ...opened.shop, offers: opened.shop.offers.map(discountOffer) }
    : opened.shop;
  const next: LabRunState = {
    ...opened,
    ...heartDelta,
    weapons: weaponGain ? weaponGain.weapons : opened.weapons,
    weaponSlots: weaponGain ? weaponGain.weaponSlots : syncWeaponSlots(opened),
    weaponLevels: weaponGain ? weaponGain.weaponLevels : syncWeaponLevelsMap(syncWeaponSlots(opened)),
    relics: kind === 'relic' ? [...run.relics, itemId] : run.relics,
    lockedShopOffers: nextLockedOffers,
    shop: nextShopAfterClaim,
    ...(nextDeck ? { deck: nextDeck } : {}),
    ...(kind === 'relic' && itemId === 'prism-veil' ? { prismVeilNextFloor: opened.floor } : {}),
    freeEvoTokens: opened.freeEvoTokens + masterAnvilBonus,
    attrs: itemId === 'duplicator-mirror' ? { ...opened.attrs, nextRelicDuplicate: (opened.attrs.nextRelicDuplicate ?? 0) + 1 } : opened.attrs,
    stats: { ...opened.stats, activeShopLog: chestLog },
  };
  return { run: stockShopAfterChest(next), claimed: choice };
};

const openLabChest = (run: LabRunState, coins: number): LabRunState => {
  const maps = relicCount(run, 'treasure-map');
  const paid = coins + maps * 20;
  const nextFunnel = ensureShopFunnel(run.stats);
  nextFunnel.chestsOpened += 1;
  return {
    ...run,
    coins: run.coins + paid,
    pendingTreasure: null,
    attrs: { ...run.attrs, totalCoinsEarned: run.attrs.totalCoinsEarned + paid },
    stats: { ...run.stats, chestsOpened: (run.stats.chestsOpened ?? 0) + 1, shopFunnel: nextFunnel },
  };
};

const cashLabChest = (run: LabRunState): LabRunState => {
  const skipCoins = Math.max(0, run.pendingTreasure?.skipCoins ?? 0);
  const chestChoices = run.pendingTreasure?.choices.map(c => c.itemId) ?? [];
  const cashed = openLabChest(run, skipCoins);
  const paid = Math.max(0, cashed.coins - run.coins);
  const skipLog = appendShopActionToLog(
    ensureActiveShopLog(cashed),
    { type: 'chest_skip', coins: paid, choices: chestChoices },
    { coins: cashed.coins, hearts: cashed.hearts, maxHearts: cashed.maxHearts }
  );
  return { ...cashed, stats: { ...cashed.stats, activeShopLog: skipLog } };
};

export const skipLabTreasureChest = (run: LabRunState): LabRunState =>
  run.pendingTreasure ? stockShopAfterChest(cashLabChest(run)) : run;

// ─── Shop Actions (Blood Shop, Escalating Reroll Ladder, Master's Anvil B13!) ─

export const toggleLabShopLock = (run: LabRunState, offerIndex: number): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold) return run;
  const willLock = !offer.locked;
  if (willLock && isOfferPausedByPureOptics(run, offer.kind, offer.itemId)) return run;
  // A dead craft ("Full") is discarded by the next Shop anyway: never let it be locked.
  if (willLock && offer.kind === 'craft' && !labCraftHasEffect(run, offer.itemId)) return run;
  const nextOffers = run.shop.offers.map((o, idx) => {
    if (idx !== offerIndex) return o;
    // Abyssal Hook only discounts locked offers AFTER they survive a battle into the next Shop (`lockedFromPrevShop`).
    if (!willLock) {
      return {
        ...o,
        locked: false,
        ...(!o.gift && o.preLockPrice !== undefined ? { price: o.preLockPrice } : {}),
        preLockPrice: undefined,
        lockedFromPrevShop: undefined,
      };
    }
    return { ...o, locked: true };
  });
  const lockLog = appendShopActionToLog(
    ensureActiveShopLog(run),
    { type: willLock ? 'lock' : 'unlock', offerIndex, itemId: offer.itemId, price: offer.price, roll: run.shop.rerolls },
    { coins: run.coins, hearts: run.hearts, maxHearts: run.maxHearts }
  );
  return { ...run, stats: { ...run.stats, activeShopLog: lockLog }, shop: { ...run.shop, offers: nextOffers } };
};

/** Grants a 1-time tutorial Spotlight free Shop Roll while logging it for deterministic run replay. */
export const grantLabShopFreeReroll = (run: LabRunState): LabRunState => {
  if (!run.shop || run.shop.freeRerollsLeft >= 1) return run;
  const giftLog = appendShopActionToLog(
    ensureActiveShopLog(run),
    { type: 'free_reroll_gift' },
    { coins: run.coins, hearts: run.hearts, maxHearts: run.maxHearts }
  );
  return {
    ...run,
    stats: { ...run.stats, activeShopLog: giftLog },
    shop: {
      ...run.shop,
      freeRerollsLeft: 1,
      baseFreeRerolls: (run.shop.baseFreeRerolls ?? 0) + 1,
      rerollCost: 0,
    },
  };
};

export const buyLabShopOffer = (
  run: LabRunState,
  offerIndex: number,
  opts?: { payWithHeart?: boolean; targetSlot?: number }
): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold) return run;
  if (isOfferPausedByPureOptics(run, offer.kind, offer.itemId)) return run;

  const maxWeapons = maxLabWeaponsFor(run);
  const isWeaponUpgrade = offer.kind === 'weapon' && hasLabWeapon(run, offer.itemId);
  if (offer.kind === 'weapon') {
    if (isWeaponUpgrade) {
      if (!canUpgradeLabWeapon(run, offer.itemId)) return run;
    } else if (run.weapons.length >= maxWeapons) {
      return run;
    }
  }
  if (offer.kind === 'relic' && !canOfferRelic(run, offer.itemId)) return run;
  if (offer.kind === 'craft' && !labCraftHasEffect(run, offer.itemId)) return run;
  if (offer.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(offer.itemId)) return run;

  // Orange Tabby 9-Lives Blood Shop: trade 1 Max Heart (min HERO.tabbyMinMaxHearts, accounting for any item heart cost!) for any eligible paid Shop item
  const canPayWithHeart = Boolean(opts?.payWithHeart) && canPayTabbyBloodShop(run, offer);

  if (opts?.payWithHeart && !canPayWithHeart) return run;
  if (!canPayWithHeart && run.coins < offer.price) return run;
  if (!canPayHearts(run, offer.kind, offer.itemId, canPayWithHeart ? 1 : 0)) return run;

  // Unified Deck Upgrade & Board-Tile Shop items (`kind === 'craft'`)
  if (offer.kind === 'craft') {
    const def = LAB_SHOP_CRAFT_MAP.get(offer.itemId)!;
    const rtRun = asRunRt(run);
    const nextRun: LabRunRuntimeState = { ...rtRun, attrs: { ...run.attrs } };
    const boardSize = targetLabBoardSize(nextRun);
    const hasDuplicateCharge = (nextRun.attrs.nextRelicDuplicate ?? 0) > 0;
    let duplicatedCraft = false;

    if (def.boardTileStamp) {
      const slotIdx = opts?.targetSlot;
      if (slotIdx === undefined || slotIdx < 0 || slotIdx >= boardSize) return run;
      if (def.boardTileStamp === 'echo_well' && nextRun.boardSlotStamps?.[slotIdx] === 'echo_well') {
        return run;
      }
      const stamped = applyLabBoardForgeSlot(nextRun, slotIdx, def.boardTileStamp, { free: true });
      nextRun.slotPower = stamped.slotPower;
      nextRun.boardSlotStamps = stamped.boardSlotStamps;
      // Duplicator Mirror applies `power` twice (+16); `echo_well` cannot stack on same slot so preserves charge!
      if (hasDuplicateCharge && def.boardTileStamp === 'power') {
        const stamped2 = applyLabBoardForgeSlot(nextRun, slotIdx, def.boardTileStamp, { free: true });
        nextRun.slotPower = stamped2.slotPower;
        nextRun.boardSlotStamps = stamped2.boardSlotStamps;
        duplicatedCraft = true;
      }
    } else if (def.startingLinksGain && def.startingLinksGain > 0) {
      // 1-tap Link Spool craft (`craft-links-2`) — zero slot picker, Duplicator Mirror doubles it only when it adds links!
      const linkCap = maxEffectiveStartingLinks(nextRun);
      if (nextRun.attrs.startingLinks >= linkCap) return run;
      const canDupLinks = hasDuplicateCharge && nextRun.attrs.startingLinks + def.startingLinksGain < linkCap;
      const gain = def.startingLinksGain * (canDupLinks ? 2 : 1);
      nextRun.attrs.startingLinks = Math.min(linkCap, nextRun.attrs.startingLinks + gain);
      if (canDupLinks) duplicatedCraft = true;
    } else {
      const baseAction = craftDefToAction(nextRun, def);
      if (!baseAction) return run;
      const rng = () => nextLabRand(nextRun);
      const deck = nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng);
      // Repaint + Duplicator Mirror: pick Pass 1's color from COLORS with > count DNA-cap-convertible cards so Pass 2 never starves!
      let action = baseAction;
      if (hasDuplicateCharge && action.kind === 'repaint_8_trait' && action.value === undefined) {
        const n = action.count ?? 8;
        const dupColors = COLORS.filter(
          col =>
            countDnaCapConvertible(
              deck,
              c => c.color !== col && isDeckCardRepaintEligible(c, 'color'),
              c => ({ ...c, color: col }),
              n + 1
            ) > n
        );
        if (dupColors.length > 0) {
          action = { ...action, value: pickOne(dupColors, rng) };
        }
      }
      const slots = boardSlotsFromArrays(nextRun.slotPower, nextRun.boardSlotStamps, boardSize);
      const res = applyShopCraftAction(deck, slots, action, rng, opts?.targetSlot);
      if (!res.applied) return run;
      const arrays = boardSlotsToArrays(res.boardSlots);
      nextRun.deck = res.deck;
      nextRun.slotPower = arrays.slotPower;
      nextRun.boardSlotStamps = arrays.boardSlotStamps;
      if (action.kind === 'remove_5_trait') {
        nextRun.craftRemove5Uses = (rtRun.craftRemove5Uses ?? 0) + 1;
      } else if (action.kind === 'retrigger_pack') {
        nextRun.craftRetriggerPackUses = (rtRun.craftRetriggerPackUses ?? 0) + 1;
      }
      // Duplicator Mirror applies the Shop craft a second time for free!
      if (hasDuplicateCharge) {
        const baseAction2 = craftDefToAction(nextRun, def);
        // Repaint: Pass 2 reuses Pass 1's color, so the copy adds to the same color instead of undoing it.
        const pass1Painted = action.kind === 'repaint_8_trait' && res.affectedCardIds.length > 0
          ? res.deck.find(c => c.id === res.affectedCardIds[0])
          : undefined;
        const action2 = baseAction2 && baseAction2.kind === 'repaint_8_trait' && pass1Painted
          ? { ...baseAction2, value: pass1Painted[baseAction2.trait ?? 'color'] }
          : baseAction2;
        if (action2) {
          const slots2 = boardSlotsFromArrays(nextRun.slotPower, nextRun.boardSlotStamps, boardSize);
          const res2 = applyShopCraftAction(nextRun.deck, slots2, action2, rng, opts?.targetSlot);
          if (res2.applied) {
            const arrays2 = boardSlotsToArrays(res2.boardSlots);
            nextRun.deck = res2.deck;
            nextRun.slotPower = arrays2.slotPower;
            nextRun.boardSlotStamps = arrays2.boardSlotStamps;
            if (action2.kind === 'remove_5_trait') {
              nextRun.craftRemove5Uses = (nextRun.craftRemove5Uses ?? 0) + 1;
            } else if (action2.kind === 'retrigger_pack') {
              nextRun.craftRetriggerPackUses = (nextRun.craftRetriggerPackUses ?? 0) + 1;
            }
            duplicatedCraft = true;
          }
        }
      }
    }

    if (duplicatedCraft) {
      nextRun.attrs.nextRelicDuplicate = Math.max(0, (nextRun.attrs.nextRelicDuplicate ?? 1) - 1);
    }

    if (canPayWithHeart) {
      Object.assign(nextRun, payHearts(run, 1));
    } else {
      nextRun.coins = run.coins - offer.price;
    }

    const hookCountBefore = relicCount(run, 'cursed-hook');
    if (offer.locked && offer.lockedFromPrevShop && hookCountBefore > 0) {
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 30 * hookCountBefore;
    }

    const nextOffers = run.shop.offers.map((o, idx) =>
      idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined, lockedFromPrevShop: undefined } : o
    );
    const craftFunnel = ensureShopFunnel(run.stats);
    craftFunnel.buys = run.stats.shopBuys + 1;
    if ((offer.fitsHero || offer.synergyCallout) && !isShopOfferDeadForBuild(run, offer.kind, offer.itemId)) {
      craftFunnel.archBuys += 1;
    }
    const craftPay: 'coin' | 'heart' | 'gift' = offer.gift || offer.price === 0 ? 'gift' : canPayWithHeart ? 'heart' : 'coin';
    const craftLog = appendShopActionToLog(
      ensureActiveShopLog(run),
      {
        type: 'buy',
        offerIndex,
        itemId: offer.itemId,
        kind: 'craft',
        price: canPayWithHeart ? 0 : offer.price,
        pay: craftPay,
        roll: run.shop.rerolls,
        ...(opts?.targetSlot !== undefined ? { targetSlot: opts.targetSlot } : {}),
      },
      { coins: nextRun.coins, hearts: nextRun.hearts, maxHearts: nextRun.maxHearts }
    );
    nextRun.stats = { ...run.stats, shopBuys: run.stats.shopBuys + 1, shopFunnel: craftFunnel, activeShopLog: craftLog };
    nextRun.shop = {
      ...run.shop,
      offers: nextOffers.map(o => (o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId) })),
    };
    return nextRun;
  }

  // Unified High-Risk / Dare Shop items (`kind === 'dare'`, strictly 0 Traps on Standard!)
  if (offer.kind === 'dare') {
    const rtRun = asRunRt(run);
    const dareRt = rtRun.dareRuntime ?? createCrimsonDareRuntimeState();
    // Deduct Tabby's 1 Max Heart BEFORE `activateCrimsonDare` so `glass_vow` saves `maxHearts - 1` and keeps `2♥` on the vow floor!
    const preDareRun: LabRunState = canPayWithHeart
      ? {
          ...run,
          ...payHearts(run, 1),
        }
      : run;
    const res = activateCrimsonDare(
      preDareRun,
      offer.itemId as CrimsonDareId,
      run.difficulty,
      dareRt,
      { priceOverride: canPayWithHeart ? 0 : offer.price }
    );
    if (!res.ok) return run;

    const nextRun: LabRunRuntimeState = {
      ...asRunRt(res.run),
      attrs: { ...res.run.attrs },
      dareRuntime: res.dareRuntime,
    };
    const hookCountBefore = relicCount(run, 'cursed-hook');
    if (offer.locked && offer.lockedFromPrevShop && hookCountBefore > 0) {
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 30 * hookCountBefore;
    }
    const nextOffers = run.shop.offers.map((o, idx) =>
      idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined, lockedFromPrevShop: undefined } : o
    );
    const dareFunnel = ensureShopFunnel(run.stats);
    dareFunnel.buys = run.stats.shopBuys + 1;
    const darePay: 'coin' | 'heart' | 'gift' = offer.gift || offer.price === 0 ? 'gift' : canPayWithHeart ? 'heart' : 'coin';
    const dareLog = appendShopActionToLog(
      ensureActiveShopLog(run),
      {
        type: 'buy',
        offerIndex,
        itemId: offer.itemId,
        kind: 'dare',
        price: canPayWithHeart ? 0 : offer.price,
        pay: darePay,
        roll: run.shop.rerolls,
      },
      { coins: nextRun.coins, hearts: nextRun.hearts, maxHearts: nextRun.maxHearts }
    );
    nextRun.stats = { ...run.stats, shopBuys: run.stats.shopBuys + 1, shopFunnel: dareFunnel, activeShopLog: dareLog };
    nextRun.shop = {
      ...run.shop,
      offers: nextOffers.map(o => (o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId) })),
      dareOffer: null,
    };
    return nextRun;
  }

  let nextWeapons = [...run.weapons];
  let nextSlots = syncWeaponSlots(run);
  let nextWeaponLevels = syncWeaponLevelsMap(nextSlots);
  const nextRelics = offer.kind === 'relic' ? [...run.relics, offer.itemId] : [...run.relics];

  const { hearts: startHearts, maxHearts: startMaxHearts } = payHearts(run, canPayWithHeart ? 1 : 0);
  let { hearts: nextHearts, maxHearts: nextMaxHearts } = applyLabItemHeartDelta(
    offer.kind,
    offer.itemId,
    startHearts,
    startMaxHearts
  );
  const nextAttrs = { ...run.attrs };
  let nextFreeEvoTokens = run.freeEvoTokens;
  let gainedItemCopies = 1;
  let upgradedToLevel: number | undefined;

  // Bug B13 FIXED: Master's Anvil grants +1 free Evolution Spark IMMEDIATELY on purchase!
  if (offer.kind === 'relic' && offer.itemId === 'master-anvil') {
    nextFreeEvoTokens += 1;
  }

  // Abyssal Hook: buying a Locked item carried over from a previous Shop adds +30% damage!
  const hookCountBefore = relicCount(run, 'cursed-hook');
  if (offer.locked && offer.lockedFromPrevShop && hookCountBefore > 0) {
    nextAttrs.bonusMatchDmgPct = (nextAttrs.bonusMatchDmgPct ?? 0) + 30 * hookCountBefore;
  }

  // Shop Mirror (`duplicator-mirror`): "Your next Shop item comes twice" — pay ONCE (never charges heart cost twice!)
  //  - On a new weapon: arrives straight at Lv 2 (0 extra belt slots!)
  //  - On an upgrade (< Lv 4): jumps +2 levels in one buy!
  //  - On a relic: grants 2 stacks if stackable; NEVER wastes its charge on `maxStacks: 1` or Lv 4→5!
  if (offer.kind === 'relic') {
    if (offer.itemId === 'duplicator-mirror') {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 0) + 1;
    } else if ((nextAttrs.nextRelicDuplicate ?? 0) > 0) {
      const rDef = LAB_RELIC_MAP.get(offer.itemId);
      const countNow = nextRelics.filter(id => id === offer.itemId).length;
      if (rDef && (rDef.maxStacks === undefined || countNow < rDef.maxStacks)) {
        nextAttrs.nextRelicDuplicate = Math.max(0, (nextAttrs.nextRelicDuplicate ?? 1) - 1);
        nextRelics.push(offer.itemId);
        gainedItemCopies = 2;
        if (offer.itemId === 'master-anvil') nextFreeEvoTokens += 1;
        // Free duplicate copy never charges a second heart cost; still grants heart gains (e.g. Immortal Bloom)!
        if (heartPrice('relic', offer.itemId) <= 0) {
          const dupHeart = applyLabItemHeartDelta('relic', offer.itemId, nextHearts, nextMaxHearts);
          nextHearts = dupHeart.hearts;
          nextMaxHearts = dupHeart.maxHearts;
        }
      }
    }
  } else if (offer.kind === 'weapon') {
    let levelsToAdd = 1;
    if ((nextAttrs.nextRelicDuplicate ?? 0) > 0) {
      const room = isWeaponUpgrade ? MAX_WEAPON_LEVEL - getLabWeaponLevel(run, offer.itemId) : MAX_WEAPON_LEVEL;
      if (room >= 2) {
        nextAttrs.nextRelicDuplicate = Math.max(0, (nextAttrs.nextRelicDuplicate ?? 1) - 1);
        levelsToAdd = 2;
        gainedItemCopies = 2;
      }
    }
    const gained = applyWeaponGainOrUpgrade(
      run,
      offer.itemId,
      levelsToAdd,
      `ws-${run.weapons.length}-${offer.itemId}-${run.stats.shopBuys}`
    );
    nextWeapons = gained.weapons;
    nextSlots = gained.weaponSlots;
    nextWeaponLevels = gained.weaponLevels;
    if (gained.wasUpgrade || levelsToAdd > 1) {
      upgradedToLevel = gained.newLevel;
    }
  }

  let nextOffers = run.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined, lockedFromPrevShop: undefined } : o
  );
  let nextRerollCost = run.shop.rerollCost;
  let nextFreeRerollsLeft = run.shop.freeRerollsLeft;
  let nextBaseFreeRerolls =
    run.shop.baseFreeRerolls ??
    ((getLabFighterPassive(run.fighter).freeShopRolls ?? 0) + relicCount(run, 'lucky-bunny') * 2);

  // Coupon Clip discounts ALL remaining paid offers (including locked offers, updating preLockPrice!) and the next Roll right away (-10% per gained copy)!
  if (offer.kind === 'relic' && offer.itemId === 'coupon-clip') {
    const mult = Math.pow(0.9, gainedItemCopies);
    nextOffers = nextOffers.map(o => {
      if (o.sold || o.gift || o.price <= 0) return o;
      return {
        ...o,
        price: Math.max(1, Math.round(o.price * mult)),
        ...(o.preLockPrice !== undefined ? { preLockPrice: Math.max(1, Math.round(o.preLockPrice * mult)) } : {}),
      };
    });
    if (nextRerollCost > 0) {
      nextRerollCost = Math.max(1, Math.floor(nextRerollCost * mult));
    }
  }

  if (offer.kind === 'relic' && offer.itemId === 'cursed-hook') {
    const totalHooks = nextRelics.filter(id => id === 'cursed-hook').length;
    nextOffers = nextOffers.map(o => {
      if (o.sold || !o.locked || !o.lockedFromPrevShop || o.gift || o.price <= 0) return o;
      const baseP = o.preLockPrice ?? o.price;
      return { ...o, preLockPrice: baseP, price: Math.max(1, Math.round(baseP * Math.pow(0.65, totalHooks))) };
    });
  }

  // Clover Bunny (`lucky-bunny`) bought mid-shop immediately grants its +2 free Rolls per copy!
  if (offer.kind === 'relic' && offer.itemId === 'lucky-bunny') {
    const addedRolls = 2 * gainedItemCopies;
    nextFreeRerollsLeft += addedRolls;
    nextBaseFreeRerolls += addedRolls;
  }

  // Bug B10 FIXED: DELETED undocumented `clearedAll` free reroll exploit!
  const nextShop: LabShopState = {
    ...run.shop,
    offers: nextOffers,
    freeRerollsLeft: nextFreeRerollsLeft,
    baseFreeRerolls: nextBaseFreeRerolls,
    rerollCost: nextFreeRerollsLeft > 0 ? 0 : nextRerollCost,
  };
  const buyFunnel = ensureShopFunnel(run.stats);
  buyFunnel.buys = run.stats.shopBuys + 1;
  if ((offer.fitsHero || offer.synergyCallout) && !isShopOfferDeadForBuild(run, offer.kind, offer.itemId)) {
    buyFunnel.archBuys += 1;
  }
  const nextCoinsAfterBuy = canPayWithHeart ? run.coins : run.coins - offer.price;
  const buyPay: 'coin' | 'heart' | 'gift' = offer.gift || offer.price === 0 ? 'gift' : canPayWithHeart ? 'heart' : 'coin';
  let buyLog = appendShopActionToLog(
    ensureActiveShopLog(run),
    {
      type: 'buy',
      offerIndex,
      itemId: offer.itemId,
      kind: offer.kind,
      price: canPayWithHeart ? 0 : offer.price,
      pay: buyPay,
      roll: run.shop.rerolls,
      ...(upgradedToLevel !== undefined ? { upgradeToLevel: upgradedToLevel } : {}),
    },
    { coins: nextCoinsAfterBuy, hearts: nextHearts, maxHearts: nextMaxHearts }
  );
  const nextDeck =
    offer.kind === 'relic' && offer.itemId === 'tardigrade-shell'
      ? appendTardigradeTrapToDeck(run, gainedItemCopies)
      : offer.kind === 'relic' && offer.itemId === 'prism-chrysalis'
        ? appendChrysalisCardsToDeck(run, 6 * gainedItemCopies)
        : run.deck;
  const updated: LabRunState = {
    ...run,
    coins: nextCoinsAfterBuy,
    maxHearts: nextMaxHearts,
    hearts: nextHearts,
    weapons: nextWeapons,
    weaponSlots: nextSlots,
    weaponLevels: nextWeaponLevels,
    relics: nextRelics,
    ...(nextDeck ? { deck: nextDeck } : {}),
    ...(offer.kind === 'relic' && offer.itemId === 'prism-veil' ? { prismVeilNextFloor: run.floor } : {}),
    freeEvoTokens: nextFreeEvoTokens,
    attrs: nextAttrs,
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1, shopFunnel: buyFunnel, activeShopLog: buyLog },
    shop: nextShop,
  };
  if (offer.kind === 'relic' && (offer.itemId === 'coupon-clip' || offer.itemId === 'cursed-hook')) {
    buyLog = refreshShopRollAffordabilityForRun(buyLog, updated, nextShop.offers);
    updated.stats = { ...updated.stats, activeShopLog: buyLog };
  }
  const nextLive = computeLabLiveStats(updated);
  return {
    ...updated,
    shop: {
      ...nextShop,
      rarityOdds: computeLabRarityOdds(updated.floor, nextLive.luck),
      offers: nextShop.offers.map(o =>
        o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(updated, o.kind, o.itemId) }
      ),
    },
  };
};

/** Hearts the next Roll costs (Bone Dice). */
export const labRollHearts = (run: Pick<LabRunState, 'relics'>): number => relicCount(run, 'bone-dice') * BONE_DICE_HEARTS;

export const canRollLabShop = (run: LabRunState): boolean => {
  if (!run.shop) return false;
  const hearts = labRollHearts(run);
  return run.coins >= (run.shop.freeRerollsLeft > 0 ? 0 : run.shop.rerollCost) && (hearts === 0 || run.hearts > hearts);
};

export const rerollLabShop = (run: LabRunState): LabRunState => {
  if (!run.shop) return run;
  const cost = run.shop.freeRerollsLeft > 0 ? 0 : run.shop.rerollCost;
  if (!canRollLabShop(run)) return run;

  // Bone Dice: a Roll costs a heart and pays +10% damage all climb. No heart to spare, no Roll.
  const heartsPaid = labRollHearts(run);
  const lockedOffers = run.shop.offers.filter(o => !o.sold && o.locked);
  const nextRerolls = run.shop.rerolls + 1;
  const prevBaseFree =
    run.shop.baseFreeRerolls ??
    ((getLabFighterPassive(run.fighter).freeShopRolls ?? 0) + relicCount(run, 'lucky-bunny') * 2);
  const rerollFunnel = ensureShopFunnel(run.stats);
  rerollFunnel.rerolls = run.stats.shopRerolls + 1;
  if (run.shop.freeRerollsLeft > 0) rerollFunnel.freeRerolls += 1;
  const paidCoins = run.coins - cost;
  const rerollLog = appendShopActionToLog(
    ensureActiveShopLog(run),
    { type: 'reroll', cost, free: run.shop.freeRerollsLeft > 0, roll: nextRerolls },
    { coins: paidCoins, hearts: run.hearts - heartsPaid, maxHearts: run.maxHearts }
  );
  const paid: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    coins: paidCoins,
    stats: { ...run.stats, shopRerolls: run.stats.shopRerolls + 1, shopFunnel: rerollFunnel, activeShopLog: rerollLog },
  };
  if (heartsPaid > 0) {
    paid.hearts -= heartsPaid;
    paid.attrs.bonusMatchDmgPct = (paid.attrs.bonusMatchDmgPct ?? 0) + 10 * heartsPaid;
  }

  const { run: refreshed, shop } = generateLabShop(paid, nextRerolls, lockedOffers, {
    baseFreeRerollsOverride: prevBaseFree,
  });
  const nextFree = Math.max(0, run.shop.freeRerollsLeft - 1);
  const nextShop: LabShopState = {
    ...shop,
    freeRerollsLeft: nextFree,
    baseFreeRerolls: prevBaseFree,
    rerollCost: nextFree > 0 ? 0 : shop.rerollCost,
    slotForgeCount: run.shop.slotForgeCount,
    linkForgeCount: run.shop.linkForgeCount,
    dareOffer: null,
  };
  return {
    ...refreshed,
    shop: nextShop,
  };
};

export const forgeLabBoardSlot = (run: LabRunState, slotIndex: number): LabRunState => {
  const cost = Math.max(
    1,
    Math.round(LAB_SLOT_FORGE_COST * (getLabFighterPassive(run.fighter).shopPriceMult ?? 1) * Math.pow(0.9, relicCount(run, 'coupon-clip')))
  );
  if (!run.shop || run.coins < cost) return run;
  const size = targetLabBoardSize(run);
  if (slotIndex < 0 || slotIndex >= size) return run;
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);
  nextSlotPower[slotIndex] = (nextSlotPower[slotIndex] ?? 0) + LAB_SPOT_UPGRADE;
  const nextCoins = run.coins - cost;
  const forgeLog = run.stats.activeShopLog
    ? appendShopActionToLog(
        run.stats.activeShopLog,
        { type: 'forge_slot', slot: slotIndex, cost },
        { coins: nextCoins, hearts: run.hearts, maxHearts: run.maxHearts }
      )
    : undefined;
  return {
    ...run,
    coins: nextCoins,
    slotPower: nextSlotPower,
    ...(forgeLog ? { stats: { ...run.stats, activeShopLog: forgeLog } } : {}),
    shop: { ...run.shop, slotForgeCount: run.shop.slotForgeCount + 1 },
  };
};

export const forgeLabStartingLink = (run: LabRunState): LabRunState => {
  const cost = Math.max(
    1,
    Math.round(LAB_LINK_FORGE_COST * (getLabFighterPassive(run.fighter).shopPriceMult ?? 1) * Math.pow(0.9, relicCount(run, 'coupon-clip')))
  );
  if (!run.shop || run.coins < cost || run.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return run;
  const nextCoins = run.coins - cost;
  const forgeLog = run.stats.activeShopLog
    ? appendShopActionToLog(
        run.stats.activeShopLog,
        { type: 'forge_link', cost },
        { coins: nextCoins, hearts: run.hearts, maxHearts: run.maxHearts }
      )
    : undefined;
  return {
    ...run,
    coins: nextCoins,
    attrs: { ...run.attrs, startingLinks: run.attrs.startingLinks + 1 },
    ...(forgeLog ? { stats: { ...run.stats, activeShopLog: forgeLog } } : {}),
    shop: { ...run.shop, linkForgeCount: run.shop.linkForgeCount + 1 },
  };
};

/**
 * Earned 2-Way Evolution (`A` Engine or `B` Payoff):
 *  - Unlocked ONLY via Free Evolution Sparks (`freeEvoTokens > 0`), earned by clearing
 *    Floor 3 (Elite), Floor 5 (Elite), Endless Elites, or legendary Master's Anvil (Floor 3+)!
 *  - Preserves 100% of the weapon's current `Lv 1..5` upgrades straight onto the Evolution!
 */
export const evolveLabWeapon = (
  run: LabRunState,
  weaponId: string,
  branch: 'A' | 'B' = 'A'
): LabRunState => {
  if (!hasLabWeapon(run, weaponId) || run.evolvedWeapons.includes(weaponId)) return run;
  if (isOfferPausedByPureOptics(run, 'weapon', weaponId)) return run;
  if (run.freeEvoTokens <= 0) return run;

  const nextBranches = { ...(run.evolvedBranches ?? {}), [weaponId]: branch };
  const nextSlots = syncWeaponSlots(run).map(s =>
    s.id === weaponId ? { ...s, evolvedBranch: branch } : s
  );
  const evoLog = run.stats.activeShopLog
    ? appendShopActionToLog(
        run.stats.activeShopLog,
        { type: 'evolve', weaponId, branch },
        { coins: run.coins, hearts: run.hearts, maxHearts: run.maxHearts }
      )
    : undefined;
  return {
    ...run,
    freeEvoTokens: run.freeEvoTokens - 1,
    evolvedWeapons: [...run.evolvedWeapons, weaponId],
    evolvedBranches: nextBranches,
    weaponSlots: nextSlots,
    weaponLevels: syncWeaponLevelsMap(nextSlots),
    ...(evoLog ? { stats: { ...run.stats, activeShopLog: evoLog } } : {}),
  };
};

/** Explicit Branch A / Branch B evolution action (UI friendly alias over `evolveLabWeapon`). */
export const evolveLabWeaponBranch = (
  run: LabRunState,
  weaponId: string,
  branch: 'A' | 'B'
): LabRunState => evolveLabWeapon(run, weaponId, branch);

/**
 * Accept an offered Crimson Dare in the Shop (`bigBrainEngine.ts:activateCrimsonDare`):
 *  - Strictly blocks Trap Dares on Standard difficulty!
 *  - Deducts coin fee, stamps Hourglass Hoard Cursed Chests / Glass Vow 2♥ cap / Tight-Box 6-card board!
 */
export const acceptLabCrimsonDare = (
  run: LabRunState,
  dareId: CrimsonDareId
): { run: LabRunState; ok: boolean; reason?: string } => {
  const rt = asRunRt(run).dareRuntime ?? createCrimsonDareRuntimeState();
  const res = activateCrimsonDare(run, dareId, run.difficulty, rt);
  if (!res.ok) {
    return { run, ok: false, reason: res.reason };
  }
  const nextRun: LabRunRuntimeState = {
    ...asRunRt(res.run),
    dareRuntime: res.dareRuntime,
    ...(res.run.shop && res.run.shop.dareOffer === dareId
      ? { shop: { ...res.run.shop, dareOffer: null } }
      : {}),
  };
  return { run: nextRun, ok: true };
};

export interface BuyLabCraftActionResult {
  run: LabRunState;
  applied: boolean;
  cost: number;
  affectedCardIds: string[];
  affectedSlots: number[];
  warnings: string[];
  reason?: string;
}

/**
 * Shop Deck-Crafting & Pop-Off Stamp action (`deckEngine.ts:applyShopCraftAction`):
 *  - Handles Remove-5 (15->20->25¢), Add-6, Repaint-8, Gold/Glass/Sticky/Steel, Single-Trait Wild,
 *    Retrigger Pack (50->75->100¢), and all 6 Pop-Off Stamps (including `echo_well` on board slots!)
 *  - Honors Coupon Clip (-15% per stack), hero `shopPriceMult`, and Orange Tabby Blood Shop!
 */
export const buyLabCraftAction = (
  run: LabRunState,
  action: ShopCraftAction,
  targetSlot?: number,
  opts?: { payWithHeart?: boolean }
): BuyLabCraftActionResult => {
  const rtRun = asRunRt(run);
  const effectiveAction: ShopCraftAction =
    action.kind === 'remove_5_trait'
      ? { ...action, usesSoFar: action.usesSoFar ?? rtRun.craftRemove5Uses ?? 0 }
      : action.kind === 'retrigger_pack'
        ? { ...action, usesSoFar: action.usesSoFar ?? rtRun.craftRetriggerPackUses ?? 0 }
        : action;

  const baseCost = getShopCraftCost(effectiveAction);
  const couponCount = relicCount(run, 'coupon-clip');
  const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
  const cost = Math.max(1, Math.round(baseCost * heroMult * Math.pow(0.9, couponCount)));

  const matchingShopCraft = LAB_SHOP_CRAFTS.find(c => {
    if (effectiveAction.kind === 'pop_off_stamp') {
      if (effectiveAction.stamp === 'echo_well') return c.boardTileStamp === 'echo_well';
      return c.craftKind === 'pop_off_stamp' && c.craftStamp === effectiveAction.stamp;
    }
    return c.craftKind === effectiveAction.kind;
  });
  if (matchingShopCraft && !labCraftHasEffect(run, matchingShopCraft.id)) {
    const pausedByPureOptics =
      relicCount(run, 'pure-optics-rig') > 0 && PURE_OPTICS_BLOCKED_CRAFTS.has(matchingShopCraft.id);
    return {
      run,
      applied: false,
      cost,
      affectedCardIds: [],
      affectedSlots: [],
      warnings: [],
      reason: pausedByPureOptics ? 'Paused by Pure Optics Rig.' : 'Nothing left to upgrade.',
    };
  }

  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const payHeart =
    Boolean(opts?.payWithHeart) &&
    isTabby &&
    run.maxHearts > HERO.tabbyMinMaxHearts &&
    canPayHearts(run, 'craft', 'craft', 1);
  if (opts?.payWithHeart && !payHeart) {
    return { run, applied: false, cost, affectedCardIds: [], affectedSlots: [], warnings: [], reason: 'Cannot pay with a heart.' };
  }
  if (!payHeart && run.coins < cost) {
    return { run, applied: false, cost, affectedCardIds: [], affectedSlots: [], warnings: [], reason: 'Not enough coins.' };
  }

  const nextRun: LabRunRuntimeState = { ...rtRun };
  const rng = () => nextLabRand(nextRun);
  const deck = nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng);
  const boardSize = targetLabBoardSize(nextRun);
  const slots = boardSlotsFromArrays(nextRun.slotPower, nextRun.boardSlotStamps, boardSize);
  let resolvedTargetSlot = targetSlot;
  if (effectiveAction.kind === 'pop_off_stamp' && effectiveAction.stamp === 'echo_well') {
    if (resolvedTargetSlot !== undefined) {
      if (
        resolvedTargetSlot < 0 ||
        resolvedTargetSlot >= boardSize ||
        slots[resolvedTargetSlot]?.dormant ||
        slots[resolvedTargetSlot]?.stamp === 'echo_well'
      ) {
        return {
          run,
          applied: false,
          cost,
          affectedCardIds: [],
          affectedSlots: [],
          warnings: [],
          reason: 'INVALID_TARGET_SLOT',
        };
      }
    } else {
      resolvedTargetSlot = slots.findIndex(s => !s.dormant && s.stamp !== 'echo_well');
      if (resolvedTargetSlot < 0) {
        return {
          run,
          applied: false,
          cost,
          affectedCardIds: [],
          affectedSlots: [],
          warnings: [],
          reason: 'INVALID_TARGET_SLOT',
        };
      }
    }
  }

  const res = applyShopCraftAction(deck, slots, effectiveAction, rng, resolvedTargetSlot);
  if (!res.applied) {
    return {
      run,
      applied: false,
      cost,
      affectedCardIds: [],
      affectedSlots: [],
      warnings: res.warnings,
      reason: res.reason,
    };
  }

  const arrays = boardSlotsToArrays(res.boardSlots);
  nextRun.deck = res.deck;
  nextRun.slotPower = arrays.slotPower;
  nextRun.boardSlotStamps = arrays.boardSlotStamps;
  if (payHeart) {
    Object.assign(nextRun, payHearts(run, 1));
  } else {
    nextRun.coins -= cost;
  }
  if (effectiveAction.kind === 'remove_5_trait') {
    nextRun.craftRemove5Uses = (rtRun.craftRemove5Uses ?? 0) + 1;
  } else if (effectiveAction.kind === 'retrigger_pack') {
    nextRun.craftRetriggerPackUses = (rtRun.craftRetriggerPackUses ?? 0) + 1;
  }
  nextRun.stats = { ...nextRun.stats, shopBuys: nextRun.stats.shopBuys + 1 };

  return {
    run: nextRun,
    applied: true,
    cost: payHeart ? 0 : cost,
    affectedCardIds: res.affectedCardIds,
    affectedSlots: res.affectedSlots,
    warnings: res.warnings,
  };
};

/**
 * Live-Grid Board-Slot Forge action (`deckEngine.ts:applyPopOffStampToSlot`):
 *  - `stamp === 'cairn'`: moves Cairn Turtle's Middle Spot cleanly (0¢!)
 *  - `stamp === 'echo_well'`: stamps an Echo Well onto `slotIdx` (35¢ discounted by Coupon Clip!)
 *  - `stamp === 'power'`: adds `+8` permanent Spot Power (`LAB_SLOT_FORGE_COST = 20¢`)!
 */
export const applyLabBoardForgeSlot = (
  run: LabRunState,
  slotIdx: number,
  stamp: BoardSlotStamp | 'power' | Extract<PopOffStampId, 'echo_well'>,
  opts?: { free?: boolean }
): LabRunState => {
  const boardSize = targetLabBoardSize(run);
  if (slotIdx < 0 || slotIdx >= boardSize) return run;

  if (stamp === 'power') {
    if (opts?.free) {
      const nextSlotPower = [...run.slotPower];
      while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);
      nextSlotPower[slotIdx] = (nextSlotPower[slotIdx] ?? 0) + LAB_SPOT_UPGRADE;
      return { ...run, slotPower: nextSlotPower };
    }
    return forgeLabBoardSlot(run, slotIdx);
  }

  const slots = boardSlotsFromArrays(run.slotPower, run.boardSlotStamps, boardSize);
  if (stamp === 'cairn') {
    const moved = slots.map((s, idx) => ({
      ...s,
      stamp: idx === slotIdx ? ('cairn' as const) : s.stamp === 'cairn' ? ('none' as const) : s.stamp,
    }));
    const arrays = boardSlotsToArrays(moved);
    return {
      ...run,
      cairnSlot: slotIdx,
      slotPower: arrays.slotPower,
      boardSlotStamps: arrays.boardSlotStamps,
    };
  }

  if (stamp === 'echo_well') {
    if (run.boardSlotStamps?.[slotIdx] === 'echo_well') return run;
    const couponCount = relicCount(run, 'coupon-clip');
    const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
    const cost = opts?.free ? 0 : Math.max(1, Math.round(35 * heroMult * Math.pow(0.9, couponCount)));
    if (run.coins < cost) return run;
    const stamped = applyPopOffStampToSlot(slots, slotIdx, 'echo_well');
    const arrays = boardSlotsToArrays(stamped);
    return {
      ...run,
      coins: run.coins - cost,
      slotPower: arrays.slotPower,
      boardSlotStamps: arrays.boardSlotStamps,
      ...(run.shop ? { shop: { ...run.shop, slotForgeCount: run.shop.slotForgeCount + 1 } } : {}),
    };
  }

  const cleared = slots.map((s, idx) => (idx === slotIdx ? { ...s, stamp } : s));
  const arrays = boardSlotsToArrays(cleared);
  return { ...run, slotPower: arrays.slotPower, boardSlotStamps: arrays.boardSlotStamps };
};

/**
 * In-Fight Board Shrink Rescue action (`deckEngine.ts:applyBoardShrinkRescue`):
 *  - Protects Inner Sanctuary (`0..5`), rescues Orchard/Chest/Ball/Trap cards onto surviving slots,
 *    flows 50% Molten Spot Power upward (100% if Cairn), keeps outer Links dormant, discards evicted cards,
 *    and guarantees solvency on the shrunk board!
 */
export const applyLabBoardShrink = (
  fight: LabFightState,
  newSize: number
): { fight: LabFightState; relocated: number; moltenPowerFlows: number } => {
  const rtFight = asFightRt(fight);
  const slots = boardSlotsFromArrays(fight.slotPower, fight.boardSlotStamps, fight.board.length);
  const rescued = applyBoardShrinkRescue(
    fight.board as LabBoardCard[],
    slots,
    fight.connections,
    newSize,
    fight.cairnSlot ?? HERO_CAIRN_SLOT
  );
  const arrays = boardSlotsToArrays(rescued.boardSlots);
  let nextDeckState = rtFight.deckState;
  if (nextDeckState) {
    for (const ev of rescued.evictedCards) {
      nextDeckState = discardDeckCard(nextDeckState, ev);
    }
  }
  const nextFight: LabFightRuntimeState = {
    ...rtFight,
    board: rescued.board,
    slotPower: arrays.slotPower,
    boardSlotStamps: arrays.boardSlotStamps,
    connections: rescued.activeLinks,
    cairnSlot: rescued.cairnSlot,
    ...(nextDeckState ? { deckState: nextDeckState } : {}),
  };
  finalizeLabBoardState(nextFight);
  return {
    fight: nextFight,
    relocated: rescued.relocations.length,
    moltenPowerFlows: rescued.moltenPowerFlows.length,
  };
};

// Re-export modular Phase-1/2/3 pure subsystem hooks for UI & harness convenience
export {
  advanceBigBrainChallenges,
  applyBoardShrinkRescue,
  applyEnemyDamageFilter,
  applyEnemyOnMistake,
  applyEnemyOnSetResolved,
  applyShopCraftAction,
  canUseHintWithDare,
  clampWeaponLevel,
  computeWeaponUpgradeOfferPrice,
  createCrimsonDareRuntimeState,
  createEnemyRuntimeState,
  createFightDeckState,
  createInitialRunDeck,
  getActiveEnemyAbilities,
  getAvailableCrimsonDares,
  getBigBrainHudPips,
  getDeckSummary,
  getShopCraftCost,
  MAX_WEAPON_LEVEL,
  resolveDeckSafeSolvency,
  tickEnemyAbilities,
  WEAPON_UPGRADE_PRICE_MULT,
  WEAPON_UPGRADES,
};

// ─── Build Summary & Understudy Status ───────────────────────────────────────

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
  weapons: { id: string; def: LabWeaponDef; evolved: boolean; branch?: 'A' | 'B'; level: LabWeaponLevel }[];
  groupedRelics: { id: string; def: LabRelicDef; count: number }[];
  rarityCounts: Record<LabRarity, number>;
  activeLoops: LabBuildLoop[];
  modifiers: LabBuildModifier[];
  totalItems: number;
}

const fmtMult = (m: number): string => `×${Math.round(m * 100) / 100}`;

export const understudyStatus = (
  run: LabRunState,
  slotIndex?: number
): { text: string; warn: boolean } | null => {
  const slots = syncWeaponSlots(run);
  const at =
    slotIndex !== undefined && slotIndex >= 0 && slotIndex < slots.length
      ? slots[slotIndex].id === 'understudy'
        ? slotIndex
        : -1
      : slots.findIndex(s => s.id === 'understudy');
  if (at < 0) return null;

  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const lv = getLabWeaponLevel(run, 'understudy');
  const slotName = (s?: LabWeaponSlot) => (s ? weaponStepName(run, s.id) : null);
  let leftSlot: LabWeaponSlot | undefined;
  for (let j = at - 1; j >= 0; j--) {
    if (!isPureUnderstudySlot(slots[j])) {
      leftSlot = slots[j];
      break;
    }
  }
  let rightSlot: LabWeaponSlot | undefined;
  if (branch === 'A') {
    for (let j = at + 1; j < slots.length; j++) {
      if (!isPureUnderstudySlot(slots[j])) {
        rightSlot = slots[j];
        break;
      }
    }
  }
  const left = slotName(leftSlot);
  const right = slotName(rightSlot);
  const opticsLocked = run.relics.includes('pure-optics-rig');
  const leftPaused = Boolean(leftSlot && opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(leftSlot.id));
  const rightPaused = Boolean(rightSlot && opticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(rightSlot.id));
  const activeLeft = leftPaused ? null : left;
  const activeRight = rightPaused ? null : right;
  const u = WEAPON_UPGRADES.understudy;
  const times = branch === 'B' ? atLv(u.evoBCopies, lv) : branch === 'A' ? atLv(u.evoACopies, lv) : atLv(u.copies, lv);
  const timesSuffix = times > 1 ? ` ×${times}` : '';
  if (activeLeft && activeRight) return { text: `⇄ COPIES ${activeLeft} + ${activeRight}${timesSuffix}`, warn: false };
  if (activeLeft && rightPaused) return { text: `← COPIES ${activeLeft}${timesSuffix} · ${right} PAUSED`, warn: true };
  if (leftPaused && activeRight) return { text: `→ COPIES ${activeRight}${timesSuffix} · ${left} PAUSED`, warn: true };
  if (activeLeft) return { text: `← COPIES ${activeLeft}${timesSuffix}`, warn: false };
  if (activeRight) return { text: `→ COPIES ${activeRight}${timesSuffix}`, warn: false };
  if (leftPaused && rightPaused) return { text: `⚠ ${left} + ${right} PAUSED · MOVE NEXT TO AN ACTIVE WEAPON`, warn: true };
  if (leftPaused) return { text: `⚠ ${left} PAUSED · MOVE NEXT TO AN ACTIVE WEAPON`, warn: true };
  if (rightPaused) return { text: `⚠ ${right} PAUSED · MOVE NEXT TO AN ACTIVE WEAPON`, warn: true };
  return { text: '⚠ MOVE RIGHT TO COPY A WEAPON', warn: true };
};

export const summarizeLabBuild = (
  run: LabRunState,
  fight?: LabFightState | null
): LabBuildSummary => {
  const stats = computeLabLiveStats(run, fight ?? null);
  const rarityCounts: Record<LabRarity, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  const weapons: { id: string; def: LabWeaponDef; evolved: boolean; branch?: 'A' | 'B'; level: LabWeaponLevel }[] = [];
  for (const sl of syncWeaponSlots(run)) {
    const def = LAB_WEAPON_MAP.get(sl.id);
    if (!def) continue;
    const branch = getLabWeaponEvoBranch(run, sl.id) ?? undefined;
    const level = clampWeaponLevel(sl.level);
    weapons.push({ id: sl.id, def, evolved: Boolean(branch), ...(branch ? { branch } : {}), level });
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

  interface Edge { from: LabAttrId; to: LabAttrId; item: string }
  const edges: Edge[] = [];
  const edgeSeen = new Set<string>();
  for (const { def } of groupedRelics) {
    if (stats.pureOpticsLocked && isRelicFullyPausedByPureOptics(run, def.id)) continue;
    for (const f of def.from) {
      for (const t of def.to) {
        if (f === t) continue;
        if (stats.pureOpticsLocked && (f === 'blast' || f === 'fire' || t === 'blast' || t === 'fire')) continue;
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

  for (const e1 of edges) {
    for (const e2 of edges) {
      if (e1.to !== e2.from || e1.item === e2.item) continue;
      const isCycle = e2.to === e1.from;
      const key = isCycle ? `cycle:${[e1.from, e1.to].sort().join('-')}` : `chain:${e1.from}->${e1.to}->${e2.to}`;
      if (chainKeys.has(key)) continue;
      chainKeys.add(key);
      usedSingleEdges.add(`${e1.from}->${e1.to}`);
      usedSingleEdges.add(`${e2.from}->${e2.to}`);
      activeLoops.push({ id: key, nodes: [e1.from, e1.to, e2.to], items: [e1.item, e2.item], isCycle });
    }
  }
  activeLoops.sort((a, b) => Number(b.isCycle) - Number(a.isCycle));

  for (const e of edges) {
    const k = `${e.from}->${e.to}`;
    if (usedSingleEdges.has(k)) continue;
    usedSingleEdges.add(k);
    activeLoops.push({ id: `bridge:${k}`, nodes: [e.from, e.to], items: [e.item], isCycle: false });
  }

  const modifiers: LabBuildModifier[] = [];
  if (stats.critPct > 0) {
    const fmtX = (m: number) => Math.round(m * 100) / 100;
    const superMult = superCritMultOf(stats.critPct, stats.critMult);
    modifiers.push({
      id: 'crit-chance',
      label:
        stats.critPct >= 200
          ? `Super Crit (×${fmtX(superMult)})`
          : stats.critPct > 100
            ? `Critical hit (×${fmtX(stats.critMult)} / Super ×${fmtX(superMult)})`
            : `Critical hit (×${fmtX(stats.critMult)})`,
      value: `${stats.critPct}%`,
      tone: 'good',
    });
  }
  if (stats.vitalityBonusDmg > 0) {
    modifiers.push({ id: 'vitality-dmg', label: 'Heart bonus damage', value: `+${stats.vitalityBonusDmg}`, tone: 'good' });
  }
  if (stats.goldSpawnPct > 0) {
    modifiers.push({ id: 'gold-spawn', label: 'Coin card chance', value: `${stats.goldSpawnPct}%`, tone: 'good' });
  }
  const summaryFloor = fight?.floor ?? run.floor;
  const isBossFloorForChest = summaryFloor === LAB_FINAL_FLOOR;
  modifiers.push({
    id: 'hidden-chest',
    label: 'Hidden chest chance',
    value: isBossFloorForChest ? '0% (Boss floor)' : `${computeLabHiddenChestChancePct(stats.luck, run)}%`,
    tone: isBossFloorForChest ? 'tradeoff' : 'good',
  });
  if (stats.laserDamageMult > 1.01) {
    modifiers.push({ id: 'laser-mult', label: 'Laser damage', value: fmtMult(stats.laserDamageMult), tone: 'good' });
  } else if (stats.laserDamageMult < 0.99) {
    modifiers.push({ id: 'laser-dn', label: 'Laser damage', value: fmtMult(stats.laserDamageMult), tone: 'tradeoff' });
  }
  if (stats.bounceDamageMult > 1.01) {
    modifiers.push({ id: 'bounce-mult', label: 'Bounce damage', value: fmtMult(stats.bounceDamageMult), tone: 'good' });
  } else if (stats.bounceDamageMult < 0.99) {
    modifiers.push({ id: 'bounce-dn', label: 'Bounce damage', value: fmtMult(stats.bounceDamageMult), tone: 'tradeoff' });
  }
  if (!stats.pureOpticsLocked) {
    if (stats.blastDamageMult > 1.01) {
      modifiers.push({ id: 'blast-mult', label: 'Blast damage', value: fmtMult(stats.blastDamageMult), tone: 'good' });
    } else if (stats.blastDamageMult < 0.99) {
      modifiers.push({ id: 'blast-dn', label: 'Blast damage', value: fmtMult(stats.blastDamageMult), tone: 'tradeoff' });
    }
    if (stats.fireDamageMult > 1.01) {
      modifiers.push({ id: 'fire-mult', label: 'Fire damage', value: fmtMult(stats.fireDamageMult), tone: 'good' });
    } else if (stats.fireDamageMult < 0.99) {
      modifiers.push({ id: 'fire-dn', label: 'Fire damage', value: fmtMult(stats.fireDamageMult), tone: 'tradeoff' });
    }
  }
  if (stats.echoDamageMult > 1.01) {
    modifiers.push({ id: 'echo-mult', label: 'Echo damage', value: fmtMult(stats.echoDamageMult), tone: 'good' });
  } else if (stats.echoDamageMult < 0.99) {
    modifiers.push({ id: 'echo-dn', label: 'Echo damage', value: fmtMult(stats.echoDamageMult), tone: 'tradeoff' });
  }
  if (stats.boltEffectMult > 1.01) {
    modifiers.push({ id: 'bolt-fx-mult', label: 'All-Bolt effects', value: fmtMult(stats.boltEffectMult), tone: 'good' });
  }
  if (stats.baseDamageMult > 1.01) {
    modifiers.push({ id: 'dmg-up', label: 'Total damage', value: fmtMult(stats.baseDamageMult), tone: 'good' });
  } else if (stats.baseDamageMult < 0.99) {
    modifiers.push({ id: 'dmg-dn', label: 'Total damage', value: fmtMult(stats.baseDamageMult), tone: 'tradeoff' });
  }
  if (stats.coinMult > 1.01) {
    modifiers.push({ id: 'coin-up', label: 'Coins earned', value: fmtMult(stats.coinMult), tone: 'good' });
  } else if (stats.coinMult < 0.99) {
    modifiers.push({ id: 'coin-dn', label: 'Coins earned', value: fmtMult(stats.coinMult), tone: 'tradeoff' });
  }
  if (stats.heavyPurseBonus > 0) {
    modifiers.push({ id: 'heavy-purse', label: 'Heavy Purse', value: `+${stats.heavyPurseBonus}`, tone: 'good' });
  }
  if (hasLabWeapon(run, 'snowball') && stats.snowballDmg > 0) {
    const snowBranch = getLabWeaponEvoBranch(run, 'snowball');
    const snowHitMult = snowBranch === 'B'
      ? atLv(WEAPON_UPGRADES.snowball.evoBHitMult, getLabWeaponLevel(run, 'snowball'))
      : 1;
    const snowEffective = Math.round(stats.snowballDmg * snowHitMult);
    modifiers.push({
      id: 'snowball-dmg',
      label: weaponStepName(run, 'snowball'),
      value: snowHitMult > 1 ? `+${snowEffective} (×${snowHitMult})` : `+${stats.snowballDmg}`,
      tone: 'good',
    });
  }
  if (relicCount(run, 'union-frostbite-shiv') > 0 && stats.frostbiteShivDmg > 0) {
    modifiers.push({
      id: 'frostbite-shiv-dmg',
      label: 'Frostbite Shiv',
      value: `+${stats.frostbiteShivDmg}`,
      tone: 'good',
    });
  }
  if (stats.bonusBaseDmg > 0) {
    modifiers.push({
      id: 'avalanche-peak-dmg',
      label: relicCount(run, 'union-avalanche-peak') > 0 ? 'Avalanche Peak' : 'Grown Match damage',
      value: `+${stats.bonusBaseDmg}`,
      tone: 'good',
    });
  }
  const sbCountSummary = relicCount(run, 'silver-bullet');
  if (fight && asFightRt(fight).wildJokerNextDouble && getLabWeaponEvoBranch(run, 'wild-card') === 'B') {
    modifiers.push({
      id: 'wild-joker-primed',
      label: weaponStepName(run, 'wild-card'),
      value: `Next Match without a Wild ×${atLv(WEAPON_UPGRADES['wild-card'].evoBNextMult, getLabWeaponLevel(run, 'wild-card'))}`,
      tone: 'good',
    });
  }
  if (sbCountSummary > 0) {
    modifiers.push({
      id: 'boss-hunter-up',
      label: 'Elites & Bosses',
      value: fmtMult(1 + 0.25 * sbCountSummary),
      tone: 'good',
    });
  }
  if (stats.rainbowDmgMult > 1.01) {
    modifiers.push({ id: 'rainbow-up', label: 'Rainbow Matches', value: fmtMult(stats.rainbowDmgMult), tone: 'good' });
  }
  if (stats.nonRainbowDmgMult < 0.99) {
    modifiers.push({ id: 'rainbow-dn', label: 'Non-Rainbow Matches', value: fmtMult(stats.nonRainbowDmgMult), tone: 'tradeoff' });
  }
  if (stats.boltDmgMult > 1.01) {
    modifiers.push({ id: 'bolt-up', label: 'All-Bolt Matches', value: fmtMult(stats.boltDmgMult), tone: 'good' });
  }
  if (stats.nonBoltDmgMult < 0.99) {
    modifiers.push({ id: 'bolt-dn', label: 'Non-Bolt Matches', value: fmtMult(stats.nonBoltDmgMult), tone: 'tradeoff' });
  }
  if (stats.uniqueDmgMult > 1.01) {
    modifiers.push({ id: 'unique-up', label: 'All-Different Matches', value: fmtMult(stats.uniqueDmgMult), tone: 'good' });
  }
  if (stats.nonUniqueDmgMult < 0.99) {
    modifiers.push({ id: 'unique-dn', label: 'Other Matches', value: fmtMult(stats.nonUniqueDmgMult), tone: 'tradeoff' });
  }

  const seenTradeoffs = new Set<string>();
  // Under Pure Optics Rig, paused items pay no price and Blast/Fire downsides are moot.
  const isMootLanePrice = (ref: string): boolean => {
    const price = LAB_PRICES[ref];
    return Boolean(stats.pureOpticsLocked && price?.kind === 'lane' && (price.lane === 'blast' || price.lane === 'fire'));
  };
  for (const { id: wid, def, branch, level } of weapons) {
    if (branch && LAB_PRICES[`weapon:${wid}`]) continue;
    if (stats.pureOpticsLocked && PURE_OPTICS_BLOCKED_WEAPONS.has(wid)) continue;
    if (!branch && isMootLanePrice(`weapon:${wid}`)) continue;
    const labelText = branch
      ? labWeaponBullets(wid, true, branch, level)?.bad?.text
      : def.tradeoffLabel;
    if (labelText && !seenTradeoffs.has(labelText)) {
      seenTradeoffs.add(labelText);
      const displayName = branch ? weaponStepName(run, wid) : def.name;
      modifiers.push({ id: `to-w-${wid}`, label: displayName, value: labelText, tone: 'tradeoff' });
    }
  }
  for (const { def } of groupedRelics) {
    if (stats.pureOpticsLocked && isRelicFullyPausedByPureOptics(run, def.id)) continue;
    if (isMootLanePrice(`relic:${def.id}`)) continue;
    if (def.id === 'prism-veil') {
      if (run.prismVeilNextFloor === -1) continue;
      const veilFloor = fight?.floor ?? run.prismVeilNextFloor ?? run.floor;
      if (upcomingLabFoeTraits(run, veilFloor).length >= 4) continue;
    }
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
