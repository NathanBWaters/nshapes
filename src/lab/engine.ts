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
import { LAB_LANE_CARDS } from './itemBullets';
import { ITEM } from './itemNumbers';
import { BONE_DICE_HEARTS, canPayHearts, heartPrice, LAB_LANE_GIFTS, LAB_PRICES, payHearts, setPays, type LabPrice, type PricedLane } from './prices';
import { dealtBy } from './credit';
import { giverOf, storyOf, type StoryPart } from './story';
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
  classifyLabSetWithWilds,
  createFightDeckState,
  createInitialRunDeck,
  DECK_MIN_CARDS,
  discardDeckCard,
  drawDeckCard,
  getDeckSummary,
  getShopCraftCost,
  isValidLabSetWithWilds,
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
};

/** Extended run state carrying Crimson Dare runtime, craft use counters, and Chameleon history. */
export type LabRunRuntimeState = LabRunState & {
  dareRuntime?: LabCrimsonDareRuntimeState;
  craftRemove5Uses?: number;
  craftRetriggerPackUses?: number;
  lastChameleonPattern?: ColorPatternKey | null;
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

const isMirrorSplitterCard = (card: LabCard | undefined): boolean =>
  Boolean(card?.isMirrorSplitter);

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

const weaponStepName = (run: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'>, weaponId: string): string => {
  const def = LAB_WEAPON_MAP.get(weaponId);
  const branch = getLabWeaponEvoBranch(run, weaponId);
  if (branch === 'A') return def?.evolutionA.name ?? def?.name ?? weaponId;
  if (branch === 'B') return def?.evolutionB.name ?? def?.name ?? weaponId;
  return def?.name ?? weaponId;
};

/** Canonical presentation metadata for all 8 Big-Brain Challenge relics (delegated to `advanceBigBrainChallenges`). */
const BIG_BRAIN_RELIC_STEP_META: Readonly<Record<string, { kind: ChainStep['kind']; icon: IconName; accent: string; attr: LabAttrId }>> = {
  'ascending-ladder': { kind: 'prism', icon: 'delapouite/upgrade', accent: '#4F46E5', attr: 'prism' },
  'color-waltz': { kind: 'rainbow', icon: 'delapouite/palette', accent: '#C026D3', attr: 'rainbow' },
  'shape-carousel': { kind: 'crit', icon: 'delapouite/direction-signs', accent: '#0891B2', attr: 'crit' },
  'count-cadence': { kind: 'echo', icon: 'delapouite/metronome', accent: '#0F766E', attr: 'echo' },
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
  'high-tide',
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
    (opts.isHareSalvo ? 3 : 1) *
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
  run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>
): PaidPrice[] => {
  const paid = new Map<string, PaidPrice>();
  const pay = (ref: string, copies: number) => {
    const price = LAB_PRICES[ref];
    if (!price || copies <= 0) return;
    const known = paid.get(ref);
    if (known) known.copies += copies;
    else paid.set(ref, { ref, price, copies });
  };
  for (const id of new Set(run.weapons)) {
    if (LAB_PRICES[`weapon:${id}`] && !getLabWeaponEvoBranch(run, id)) pay(`weapon:${id}`, 1);
  }
  for (const id of run.relics) pay(`relic:${id}`, 1);
  return [...paid.values()];
};

const priceMult = ({ price, copies }: PaidPrice): number => Math.pow(1 - price.pct / 100, copies);

/** How many weapons and items of this build say Blast (or Laser...). */
export const laneCardCount = (run: Pick<LabRunState, 'weapons' | 'relics' | 'weaponSlots'>, lane: PricedLane): number => {
  const says = LAB_LANE_CARDS[lane];
  let n = 0;
  for (const id of new Set(run.weapons)) if (says.has(`weapon:${id}`)) n += 1;
  for (const id of run.relics) if (says.has(`relic:${id}`)) n += 1;
  return n;
};

/** What one kind of effect gains and loses, and by whom. */
const laneWorth = (
  run: Pick<LabRunState, 'relics' | 'weapons' | 'weaponSlots'>,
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
  Boolean(card.marked || card.magnet || card.chest || card.bounty || card.stamps?.includes('powder'));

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

/** Add time to the floor clock, strictly obeying the +15s/floor (`LAB_MAX_CLOCK_GAIN_MS`) cap. */
const addFightClockMs = (fight: LabFightState, ms: number): number => {
  if (ms <= 0) return 0;
  const used = fight.clockGainUsedMs ?? 0;
  const allowed = Math.max(0, Math.min(ms, LAB_MAX_CLOCK_GAIN_MS - used));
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

/** Finds valid selectable Sets on the board via `deckEngine.ts` (respecting `wildMask`, Phantom Wilds, skipping Steel/Locked/Orchard). */
export const findValidLabSets = (
  board: readonly LabCard[],
  activeAttributes: readonly AttributeName[],
  opts?: { avoidOrchard?: boolean; limit?: number }
): LabCard[][] => {
  const excludeSlots = opts?.avoidOrchard
    ? new Set(board.map((c, idx) => (isSlotOrchard(c) ? idx : -1)).filter(idx => idx >= 0))
    : undefined;
  const triples = allValidSetsWithWilds(board as readonly LabBoardCard[], activeAttributes, { excludeSlots });
  const limit = opts?.limit ?? 64;
  return triples.slice(0, limit).map(([i, j, k]) => [board[i], board[j], board[k]]);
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
  const most = Math.max(0, ...open.map(i => uses[i]));
  return shuffle(open.filter(i => uses[i] === most), rng)[0];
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
  size -= relicCount(run, 'cramped-dynamite') * 3;
  size -= relicCount(run, 'unique-snowball') * 2;
  const clamped = Math.max(LAB_MIN_BOARD, Math.min(LAB_MAX_BOARD, size));
  return Math.round(clamped);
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
  blastDmgBonus: number;
  fireDmgBonus: number;
  laserDmgBonus: number;
  ricochetDmgBonus: number;
  extraRicochetBounces: number;
  pureOpticsLocked: boolean;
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
    : Math.min(LAB_MAX_ACTIVE_LINKS, run.attrs.startingLinks);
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
  const mineStartMarks = hasLabWeapon(run, 'proximity-mine')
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
  const shields = fight
    ? fight.shields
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
  const missingHearts = Math.max(0, run.maxHearts - run.hearts);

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
    (hasLabWeapon(run, 'keen-dagger') && keenBranchStat === 'B' ? atLv(WEAPON_UPGRADES['keen-dagger'].evoBCritMult, keenLv) - 2.0 : 0) +
    (hasLabWeapon(run, 'sniper-lens') && sniperBranchStat === 'B' ? atLv(WEAPON_UPGRADES['sniper-lens'].evoBCritMult, sniperLv) - 2.0 : 0) +
    (run.attrs.bonusCritMultPct ?? 0) / 100;
  const critMult = baseCritMult * (executionerCrownCount > 0 ? 2 : 1);
  const luckyCritPct = critPct;

  // ── VITALITY SCALING ──────────────────────────────────────────────────────
  const vitalityBonusDmg = devilsBargainCount * (1 + missingHearts) * 12;

  const bonusBaseDmg = run.attrs.bonusBaseDmg ?? 0;
  const snowballDmg = hasLabWeapon(run, 'snowball') || relicCount(run, 'union-frostbite-shiv') > 0 ? (run.attrs.snowballDmg ?? 0) : 0;

  // ── Relic & Specialist Counts ─────────────────────────────────────────────
  const copperCoilCount = relicCount(run, 'copper-coil');
  const prismShardCount = relicCount(run, 'prism-shard');
  const bouncerPinCount = relicCount(run, 'bouncer-pin');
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
  const opticFocusCount = relicCount(run, 'optic-focus');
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
  const { mult: fireDamageMult, parts: fireParts } = laneWorth(run, paid, 'fire');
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
  const laserPrice = laneWorth(run, paid, 'laser');
  const laserDamageMult =
    (1 + pureOpticsCount * 1.05) *
    (northernLightsCount > 0 ? 1.6 : 1) *
    prismLatticeMult *
    laserPrice.mult;
  const laserParts: StoryPart[] = [
    { ref: 'relic:pure-optics-rig', mult: 1 + pureOpticsCount * 1.05 },
    { ref: 'relic:northern-lights', mult: northernLightsCount > 0 ? 1.6 : 1 },
    ...(prismLatticeMult !== 1 ? [{ ref: 'weapon:prismatic-ray', mult: prismLatticeMult }] : []),
    ...laserPrice.parts,
  ];

  // ── RICOCHET / BOUNCE % (Uncapped!) ───────────────────────────────────────
  const chaosLv = getLabWeaponLevel(run, 'chaos-shard');
  const chaosShardBonus = hasLabWeapon(run, 'chaos-shard')
    ? effectivePassiveWeaponCount(run, 'chaos-shard') *
      atLv(getLabWeaponEvoBranch(run, 'chaos-shard') === 'B' ? WEAPON_UPGRADES['chaos-shard'].evoBBouncePct : WEAPON_UPGRADES['chaos-shard'].bouncePct, chaosLv)
    : 0;
  const { mult: bounceDamageMult, parts: bounceParts } = laneWorth(run, paid, 'ricochet');
  const ricochetPct = Math.max(
    0,
    run.attrs.bonusRicochetPct +
      chaosShardBonus +
      (fight?.tempRicochetBonusPct ?? 0)
  );

  // ── ECHO % (axolotlEchoBonus: climbs saved before the Axolotl stopped growing Echo) ─
  const echoLv = getLabWeaponLevel(run, 'echo-stone');
  const echoStoneBonus = hasLabWeapon(run, 'echo-stone')
    ? effectivePassiveWeaponCount(run, 'echo-stone') *
      atLv(getLabWeaponEvoBranch(run, 'echo-stone') === 'A' ? WEAPON_UPGRADES['echo-stone'].evoAEchoPct : WEAPON_UPGRADES['echo-stone'].echoPct, echoLv)
    : 0;
  const axolotlEcho = run.fighter === 'Axolotl' ? HERO.axolotlEcho + (run.axolotlEchoBonus ?? 0) : 0;
  const echoPct = Math.max(
    0,
    run.attrs.bonusEchoPct +
      (run.attrs.smeltersEchoPct ?? 0) +
      echoStoneBonus +
      axolotlEcho +
      goldenCatalystCount * Math.floor(coinConvBasis / 200) * 5 +
      boltSurgeCount * Math.floor(boltCharge / 15) * ITEM.boltSurge.pct +
      aegisNovaCount * shields * 12 +
      (atFullHearts ? immortalBloomCount * 20 : 0) +
      (fight?.tempEchoBonusPct ?? 0)
  );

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

  // New Blueprint Archetype Live Multipliers (Full Board Bounty, Pressure Cooker, Shield Bash, Scarred Crown, Overclock Drum, Foil Collector)
  const markDominionMult = 1 + relicCount(run, 'mark-dominion') * marksCount * 0.15;
  const pressureCookerMult = 1 + relicCount(run, 'pressure-cooker') * Math.max(0, 12 - boardSize) * 0.06;
  const bulwarkBashMult = bulwarkBashCount > 0 && shields >= 3 ? Math.pow(2, bulwarkBashCount) : 1;
  const bloodPactDmgMult = 1 + (bloodPactCount * heartDeficitFrom8 * ITEM.bloodPact.damagePct) / 100;
  const tempoEngineMult = 1 + (fight?.tempMatchDmgPct ?? 0) / 100;
  const gildedDeckCount = relicCount(run, 'gilded-deck');
  const upgradedDeckCards = gildedDeckCount > 0 && run.deck
    ? run.deck.filter(
        c =>
          Boolean(c.holo) ||
          Boolean(c.marked) ||
          (c.material !== undefined && c.material !== 'paper') ||
          Boolean(c.stamps && c.stamps.length > 0) ||
          Boolean(c.wildMask && Object.keys(c.wildMask).length > 0) ||
          (c.retriggerCount ?? 0) > 0 ||
          (c.stickyCharges ?? 0) > 0 ||
          (c.bonusMoney ?? 0) > 0
      ).length
    : 0;
  const gildedDeckMult = 1 + (gildedDeckCount * upgradedDeckCards * ITEM.gildedDeck.pctPerCard) / 100;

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
      markDominionMult *
      pressureCookerMult *
      bulwarkBashMult *
      bloodPactDmgMult *
      tempoEngineMult *
      gildedDeckMult *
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
  part('relic:mark-dominion', markDominionMult);
  part('relic:pressure-cooker', pressureCookerMult);
  part('relic:bulwark-bash', bulwarkBashMult);
  part('relic:blood-pact', bloodPactDmgMult);
  part('relic:tempo-engine', tempoEngineMult);
  part('relic:gilded-deck', gildedDeckMult);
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
    blastDmgBonus: 0,
    fireDmgBonus: 0,
    laserDmgBonus: 0,
    ricochetDmgBonus: 0,
    extraRicochetBounces: relicCount(run, 'super-ball') * 2,
    pureOpticsLocked,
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
    case 'echo': return fmtProc(stats.echoPct);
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
    ...(dc?.stamps && dc.stamps.length > 0 ? { stamps: [...dc.stamps] } : {}),
    ...(dc?.wildMask ? { wildMask: { ...dc.wildMask } } : {}),
    ...(dc?.retriggerCount ? { retriggerCount: dc.retriggerCount } : {}),
    ...(dc?.stickyCharges ? { stickyCharges: dc.stickyCharges, health: dc.stickyCharges } : {}),
    ...(opts?.holo || dc?.holo ? { holo: true } : {}),
    ...(opts?.marked || dc?.marked ? { marked: true, magnet: true } : {}),
    ...(dc?.isChrysalis ? { orchardKind: 'chrysalis' as const, orchardStacks: 0 } : {}),
    ...((opts?.bonusMoney ?? 0) + (dc?.bonusMoney ?? 0) > 0
      ? { bonusMoney: (opts?.bonusMoney ?? 0) + (dc?.bonusMoney ?? 0) }
      : {}),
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
    return {
      ...card,
      shape: !nextSet.has('shape') ? 'oval' : !prevSet.has('shape') ? (dna?.shape ?? pickOne(SHAPES, rng)) : card.shape,
      color: !nextSet.has('color') ? 'red' : !prevSet.has('color') ? (dna?.color ?? pickOne(COLORS, rng)) : card.color,
      number: !nextSet.has('number') ? 1 : !prevSet.has('number') ? (dna?.number ?? pickOne(NUMBERS, rng)) : card.number,
      shading: !nextSet.has('shading') ? 'solid' : !prevSet.has('shading') ? (dna?.shading ?? pickOne(SHADINGS, rng)) : card.shading,
    };
  });
  return ensureLabBoardHasSet(adapted, [...nextAttrs], rng, seqRef);
};

/** Guarantee `board` has at least 1 valid Orchard-free SET under `activeAttrs` without breaking badges, Steel, or Orchard cards! */
export const ensureLabBoardHasSet = (
  board: LabCard[],
  activeAttrs: AttributeName[],
  rng: () => number,
  seqRef: { cardSeq: number }
): LabCard[] => {
  if (board.length < 3) return board;
  if (findValidLabSets(board, activeAttrs, { avoidOrchard: true, limit: 1 }).length > 0) return board;
  if (findValidLabSets(board, activeAttrs, { limit: 1 }).length > 0) {
    // Only Orchard-involving Sets exist — try to make 1 Orchard-free Set if >=3 plain Class M cards exist
    const plain = board
      .map((c, idx) => (!isCardUnmatchable(c) && !isSlotOrchard(c) ? idx : -1))
      .filter(idx => idx >= 0);
    if (plain.length < 3) return board;
    const out = [...board];
    const picked = shuffle(plain, rng);
    const [i, j, k] = picked;
    const a = out[i];
    const b = out[j];
    const prev = out[k];
    out[k] = projectCardTraits(
      {
        ...prev,
        id: `lab-c-${++seqRef.cardSeq}`,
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
  const picked = shuffle(selectable, rng);
  const i = picked[0];
  const j = picked[1];
  const k = picked[2];
  const a = out[i];
  const b = out[j];
  const prev = out[k];
  out[k] = projectCardTraits(
    {
      ...prev,
      id: `lab-c-${++seqRef.cardSeq}`,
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
    if (snappedEdgeIds.has(edge.id)) snappedEdgeCount += 1;
    else remaining.push(edge);
  }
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

const stampFreshMarks = (
  board: LabCard[],
  count: number,
  rng: () => number,
  exclude?: ReadonlySet<number>
): number[] => {
  const candidates = shuffle(
    Array.from({ length: board.length }, (_, i) => i).filter(
      i => !isLabCardMarked(board[i]) && !isSlotOrchard(board[i]) && !isCardUnmatchable(board[i]) && board[i].material !== 'steel' && !exclude?.has(i)
    ),
    rng
  ).slice(0, count);
  for (const s of candidates) {
    board[s] = { ...board[s], marked: true, magnet: true };
  }
  return candidates;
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

  const ballIdx = fight.goldenBallCardId
    ? fight.board.findIndex(c => c.id === fight.goldenBallCardId)
    : fight.board.findIndex(c => Boolean(c.isGoldenBall));
  fight.goldenBallSlot = ballIdx >= 0 ? ballIdx : null;
  fight.goldenBallCardId = ballIdx >= 0 ? fight.board[ballIdx].id : null;

  const cryoIdx = fight.board.findIndex(c => (c.frozen ?? 0) > 0);
  fight.cryoSlot = cryoIdx >= 0 ? cryoIdx : null;

  // Keep oiledSlots synchronized with live oil-stamped cards on the board!
  fight.oiledSlots = [];
  for (let i = 0; i < boardLen; i++) {
    if (fight.board[i]?.stamps?.includes('oil')) {
      fight.oiledSlots.push(i);
    }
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

  // Clamp hiddenChestSlot & connections strictly in-bounds
  if (fight.hiddenChestSlot !== null && fight.hiddenChestSlot !== undefined && fight.hiddenChestSlot >= boardLen) {
    fight.hiddenChestSlot = null;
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
    run.deck = deckState.deck;
  }
  resyncBoardMetadataSlots(fight);
  return { fight, ...(run ? { run } : {}), witnessSet };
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

  // Opening Holo cards from high Holo %
  const openingHoloCount = Math.min(3, Math.floor(openingStats.holoPct / 35));
  for (const s of shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount)) {
    board[s] = { ...board[s], holo: true };
  }

  // Helper to pick an open non-Orchard slot for board toys
  const pickOpenSlot = (exclude?: ReadonlySet<number>, preferUnmarked = false): number | null => {
    const base = Array.from({ length: boardSize }, (_, i) => i).filter(
      i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].locked && !exclude?.has(i)
    );
    if (preferUnmarked) {
      const unmarked = base.filter(i => !isLabCardMarked(board[i]));
      if (unmarked.length > 0) return shuffle(unmarked, rng)[0] ?? null;
    }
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

  // Greedy Chest (Orchard Harvest crop — scales with Lv 1..5!)
  if (hasLabWeapon(nextRun, 'greedy-chest')) {
    const chestLv = getLabWeaponLevel(nextRun, 'greedy-chest');
    const chestCopies = Math.max(1, labWeaponCount(nextRun, 'greedy-chest'));
    const cSlot = pickOpenSlot(undefined, true);
    if (cSlot !== null) {
      board[cSlot] = {
        ...board[cSlot],
        orchardKind: 'greedy_chest',
        orchardStacks: 0,
        chest: atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLv) * chestCopies,
        bonusMoney: (board[cSlot].bonusMoney ?? 0) + atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLv) * chestCopies,
      };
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
        i => board[i].shape !== 'squiggle' && !board[i].isWild && !isCardUnmatchable(board[i]) && board[i].material !== 'steel'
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
      board[eSlot] = { ...board[eSlot], goldenEgg: true, orchardKind: 'golden_egg', orchardStacks: 0 };
    }
  }

  // Bonsai Sapling (New Shop Weapon — Orchard Harvest 0/3!)
  if (hasLabWeapon(nextRun, 'bonsai-sapling')) {
    const bSlot = pickOpenSlot();
    if (bSlot !== null) {
      board[bSlot] = { ...board[bSlot], orchardKind: 'bonsai', orchardStacks: 0 };
    }
  }

  // Piggy Nest (New Relic — Orchard Protect/Smash!)
  if (relicCount(nextRun, 'piggy-nest') > 0) {
    const pnSlot = pickOpenSlot();
    if (pnSlot !== null) {
      board[pnSlot] = { ...board[pnSlot], orchardKind: 'piggy_nest', orchardStacks: 0 };
    }
  }

  // Piñata opening Sticky card (Evo B Powder Keg hangs 2 Piñatas; scales bounty with Lv 1..5!)
  if (hasLabWeapon(nextRun, 'pinata')) {
    const pinLv = getLabWeaponLevel(nextRun, 'pinata');
    const pinCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'pinata'));
    const wantPinatas = getLabWeaponEvoBranch(nextRun, 'pinata') === 'B' ? 2 : 1;
    const pickedP = new Set<number>();
    for (let k = 0; k < wantPinatas; k++) {
      const pSlot = pickOpenSlot(pickedP, true);
      if (pSlot !== null) {
        pickedP.add(pSlot);
        board[pSlot] = { ...board[pSlot], health: 2, stickyCharges: 2, bounty: atLv(WEAPON_UPGRADES.pinata.bountyDmg, pinLv) * pinCopies };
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
      Array.from({ length: boardSize }, (_, i) => i).filter(i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i])),
      rng
    ).slice(0, wantMirrors);
    for (const ms of mirrorSlots) {
      board[ms] = { ...board[ms], isMirrorSplitter: true } as LabBoardCard;
    }
  }

  // Proximity Mine (plants Lv 1..5 Mine cards — prefers unmarked slots!)
  if (hasLabWeapon(nextRun, 'proximity-mine')) {
    const pmLv = getLabWeaponLevel(nextRun, 'proximity-mine');
    const pmCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'proximity-mine'));
    const pmBase = getLabWeaponEvoBranch(nextRun, 'proximity-mine') === 'A'
      ? atLv(WEAPON_UPGRADES['proximity-mine'].evoAMines, pmLv)
      : atLv(WEAPON_UPGRADES['proximity-mine'].mines, pmLv);
    const wantMines = Math.min(boardSize, pmBase * pmCopies);
    const mineBase = Array.from({ length: boardSize }, (_, i) => i).filter(
      i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i])
    );
    const unmarkedMines = shuffle(mineBase.filter(i => !isLabCardMarked(board[i])), rng);
    const markedFallbackMines = shuffle(mineBase.filter(i => isLabCardMarked(board[i])), rng);
    const mineSlots = [...unmarkedMines, ...markedFallbackMines].slice(0, wantMines);
    for (const ms of mineSlots) {
      const st = board[ms].stamps ?? [];
      if (!st.includes('powder')) board[ms] = { ...board[ms], stamps: [...st, 'powder'] };
    }
  }

  // Oil Canister (coats Lv 1..5 spots in Oil Slick — excludes Steel & unmatchables!)
  const oiledSlots: number[] = [];
  if (hasLabWeapon(nextRun, 'oil-canister')) {
    const oilLv = getLabWeaponLevel(nextRun, 'oil-canister');
    const oilCopies = Math.max(1, effectivePassiveWeaponCount(nextRun, 'oil-canister'));
    const oilBase = getLabWeaponEvoBranch(nextRun, 'oil-canister') === 'A'
      ? atLv(WEAPON_UPGRADES['oil-canister'].evoAOilCards, oilLv)
      : atLv(WEAPON_UPGRADES['oil-canister'].oilCards, oilLv);
    const wantOil = Math.min(boardSize, oilBase * oilCopies);
    const picked = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !isCardUnmatchable(board[i])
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
      const wildChance = Math.min(0.6, atLv(WEAPON_UPGRADES['wild-card'].spawnPct, wildLv) / 100);
      if (rng() < wildChance) {
        const wSlot = pickOpenSlot();
        if (wSlot !== null) {
          board[wSlot] = { ...board[wSlot], isWild: true };
        }
      }
    }
  }

  // Field Stone Branch B (Horizon Monolith): opening cards arrive Sticky!
  if (hasLabWeapon(nextRun, 'field-stone') && getLabWeaponEvoBranch(nextRun, 'field-stone') === 'B') {
    for (let i = 0; i < board.length; i++) {
      if (!isSlotOrchard(board[i])) {
        const cur = Math.max(2, board[i].stickyCharges ?? board[i].health ?? 1);
        board[i] = { ...board[i], stickyCharges: cur, health: cur };
      }
    }
  }

  // Double-Dip Sap boosts ALL opening Sticky cards (+1 per stack — runs AFTER Field Stone B, Piñata & Sticky Sap craft!)
  if (sapCount > 0) {
    for (let i = 0; i < board.length; i++) {
      if ((board[i].stickyCharges ?? 0) > 0 || (board[i].health ?? 1) > 1) {
        const cur = board[i].stickyCharges ?? board[i].health ?? 2;
        board[i] = { ...board[i], stickyCharges: cur + sapCount, health: cur + sapCount };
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
    const cSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].isGoldenBall && !board[i].locked
      ),
      rng
    ).slice(0, crystalCount);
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
    lethalTrap: null,
    armedLethalDares: [],
    defusedLethalDares: [],
  };
  asRunRt(nextRun).dareRuntime = dareRuntime;

  if (hasLabWeapon(nextRun, 'neat-freak')) {
    board = sortBoardNeatFreak(board);
  }

  // Tiered Deck-Safe Solvency Guarantee (`deckEngine.ts`: enforces U+P <= budget & Orchard-free legal Set!)
  const openingSolv = resolveDeckSafeSolvency(board, deckState, baseAttributes, {
    requireOrchardFree: true,
    rng,
  });
  board = openingSolv.board;
  deckState = openingSolv.deckState;
  nextRun.deck = deckState.deck;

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

  // Starting Links
  const startingLinkCount = Math.min(LAB_MAX_ACTIVE_LINKS, nextRun.attrs.startingLinks);
  const { connections } = addRandomLinks(
    [],
    boardSize,
    startingLinkCount,
    rng,
    isLabWeaponEvolved(nextRun, 'link-stone')
  );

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
    const cleanSlots = Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !board[i].locked);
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
    burnedCardsCarry: 0,
    ricochetBounceCarry: 0,
    critTriggerCarry: 0,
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
  finalizeLabBoardState(fight, nextRun, rng);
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
const applyReactiveDefenseEffects = (
  runIn: LabRunState,
  fightIn: LabFightRuntimeState,
  triggers: {
    phoenixRevived?: boolean;
    nineLivesRevived?: boolean;
    deferStepRecording?: boolean;
    partySize?: number;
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
      causeText: 'Landed on your feet at 1 heart with +100% damage!',
      badge: '1 ♥ · ×2 DMG!',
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
    const rescueDmg = wipeable.length > 0 ? Math.round(wipeRaw * live.procDamageMult * traitMult * platypusMult) : 0;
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
    for (const s of wipeable) {
      const drawn = drawDeckCard(nextDeckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      nextDeckState = drawn.deckState;
      const dc = drawn.deckCard;
      const rawCard: LabCard = dc
        ? {
            ...dc,
            id: `c-${nextCardSeq++}`,
            selected: false,
            ...(dc.stickyCharges ? { health: dc.stickyCharges } : {}),
            ...(dc.stamps ? { stamps: [...dc.stamps] } : {}),
            ...(dc.wildMask ? { wildMask: { ...dc.wildMask } } : {}),
            ...(dc.isChrysalis ? { orchardKind: 'chrysalis' as const, orchardStacks: 0 } : {}),
          }
        : {
            id: `c-${nextCardSeq++}`,
            selected: false,
            shape: pickOne(SHAPES, rng),
            color: pickOne(COLORS, rng),
            number: pickOne(NUMBERS, rng),
            shading: nextFight.activeAttributes.includes('shading') ? pickOne(SHADINGS, rng) : 'solid',
          };
      nextBoard[s] = projectCardTraits(rawCard, nextFight.activeAttributes, nextFight.simplifiedTrait);
    }
    let nextGoldenBallSlot = nextFight.goldenBallSlot;
    if (needBounceBall) {
      const bounceSlot =
        pickGoldenBallSlot(nextBoard as LabBoardCard[], nextFight.activeAttributes, wipeable, rng) ?? wipeable[0];
      nextBoard[bounceSlot] = { ...nextBoard[bounceSlot], isGoldenBall: true };
      nextGoldenBallSlot = bounceSlot;
    }
    const nextEnemyRuntime =
      wipedCrystalSlots.length > 0 && nextFight.enemyRuntime?.activeAbilities.includes('boss_quill_star')
        ? {
            ...nextFight.enemyRuntime,
            activeCrystalQuills: Math.max(0, nextFight.enemyRuntime.activeCrystalQuills - wipedCrystalSlots.length),
          }
        : nextFight.enemyRuntime;

    const wipeSquadFloor = computeSquadBehindFloor(nextFight);
    const nextFoeHp = Math.max(wipeSquadFloor, nextFight.foeHp - totalWipeDmg);
    const foeWon = nextFoeHp <= 0;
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
      damageDelta: totalWipeDmg,
      coinsDelta: totalWipeCoins,
      affectedSlots: wipeable,
      vfx: wipeable.length > 0 ? 'explosion' : 'sparkle',
      weaponVoiceId: wipeable.length > 0 ? 'trash-compactor' : undefined,
      highlightAttr: 'board',
      sound: wipeable.length > 0 ? 'blast' : 'shield',
    };
    emitted.push(rescueStep);
    nextRun = {
      ...nextRun,
      coins: nextRun.coins + (defer ? 0 : totalWipeCoins),
      attrs: totalWipeCoins > 0 && !defer
        ? { ...nextRun.attrs, totalCoinsEarned: nextRun.attrs.totalCoinsEarned + totalWipeCoins }
        : nextRun.attrs,
      stats: {
        ...nextRun.stats,
        totalDamage: nextRun.stats.totalDamage + (defer ? 0 : totalWipeDmg),
        totalHeals: (nextRun.stats.totalHeals ?? 0) + 1,
      },
    };
    nextFight = {
      ...nextFight,
      board: nextBoard,
      cardSeq: nextCardSeq,
      deckState: nextDeckState,
      ...(needBounceBall ? { goldenBallSlot: nextGoldenBallSlot } : {}),
      oiledSlots: nextFight.oiledSlots ? nextFight.oiledSlots.filter(idx => !wipedSet.has(idx)) : nextFight.oiledSlots,
      activeTrapSlots: nextFight.activeTrapSlots
        ? nextFight.activeTrapSlots.filter(idx => !wipedSet.has(idx))
        : nextFight.activeTrapSlots,
      ...(nextEnemyRuntime ? { enemyRuntime: nextEnemyRuntime } : {}),
      foeHp: nextFoeHp,
      damageDealt: nextFight.damageDealt + (defer ? 0 : totalWipeDmg),
      coinsEarnedThisFight: nextFight.coinsEarnedThisFight + (defer ? 0 : totalWipeCoins),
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
            sourceCoins: totalWipeCoins > 0
              ? {
                  ...nextFight.sourceCoins,
                  'relic:phoenix-feather': (nextFight.sourceCoins['relic:phoenix-feather'] ?? 0) + totalWipeCoins,
                }
              : nextFight.sourceCoins,
            sourceTriggers: {
              ...nextFight.sourceTriggers,
              'relic:phoenix-feather': (nextFight.sourceTriggers['relic:phoenix-feather'] ?? 0) + 1,
            },
            lastChain: [rescueStep],
            lastChainId: nextFight.lastChainId + 1,
            lastChainTotalDamage: totalWipeDmg,
            lastChainTotalCoins: totalWipeCoins,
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
  finalizeLabBoardState(nextFight, nextRun, () => nextLabRand(nextRun));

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
    finalizeLabBoardState(reactive.fight, reactive.run, () => nextLabRand(reactive.run));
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
    events: enemyTick.events,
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
      shields: healed || glassVowBlocked ? fight.shields : Math.min(5, fight.shields + 1),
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
    const targetIdx = board.findIndex(c => !c.holo && !isSlotOrchard(c) && !isCardUnmatchable(c));
    const idx = targetIdx >= 0 ? targetIdx : 0;
    if (board[idx]) {
      board[idx] = {
        ...board[idx],
        holo: true,
        wildMask: { ...(board[idx].wildMask ?? {}), color: true },
        bonusPoints: (board[idx].bonusPoints ?? 0) + 6,
      };
    }
    const nextRun = { ...run };
    const nextFight: LabFightRuntimeState = { ...asFightRt(fight), board };
    finalizeLabBoardState(nextFight, nextRun);
    return {
      run: nextRun, // ZERO Hint leak!
      fight: nextFight,
      label: '+1 Holo Wild-Color Card from Ally!',
    };
  }
  const nextRun = { ...run };
  const nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    shields: glassVowBlocked ? fight.shields : Math.min(5, fight.shields + 1),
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
  /** What the Set made by hand pays (`prices.ts`). Its Echoes pay the same. */
  let setPrices: PaidPrice[] = [];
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
  const understudies = new Set(getUnderstudyTargets(run));
  let foeHadItsSay = false;
  const pushStep = (sInput: Omit<ChainStep, 'id'>, stepOpts?: { bypassEnemyFilter?: boolean; tell?: { base: number; parts: StoryPart[] } }) => {
    let s = sInput;
    // The Understudy does what its neighbour does, so they take turns in being seen.
    if (fight.matches % 2 === 1 && s.sourceRef.startsWith('weapon:') && understudies.has(s.sourceRef.slice(7))) {
      s = { ...s, sourceRef: 'weapon:understudy', sourceName: weaponStepName(run, 'understudy'), causeText: `${s.sourceName}: ${s.causeText}` };
    }
    const dealt = s.damageDelta;
    let tell = stepOpts?.tell;
    if (!tell && dealt > 0 && untold.length > 0) {
      const critMult = s.isSuperCrit ? 3 : s.isCrit ? 2 : 1;
      tell = { base: dealt / untold.reduce((m, p) => m * (p.mult ?? 1), critMult), parts: s.isCrit ? [...untold, { ref: s.sourceRef, mult: critMult, say: s.isSuperCrit ? 'SUPER CRIT' : 'CRIT' }] : untold };
      untold = [];
    }
    if (s.damageDelta > 0 && !stepOpts?.bypassEnemyFilter) {
      const filtered = applyEnemyDamageFilter(s.damageDelta, fight, {
        ...activeEnemyFilterCtx,
        isCrit: Boolean(s.isCrit),
      });
      if (filtered.damage !== s.damageDelta) {
        const oldDmgStr = String(s.damageDelta);
        const newDmgStr = String(filtered.damage);
        const updatedBadge = s.badge.includes(oldDmgStr)
          ? s.badge.replace(oldDmgStr, newDmgStr)
          : s.badge;
        s = {
          ...s,
          damageDelta: filtered.damage,
          badge: updatedBadge,
          ...(filtered.note ? { causeText: `${s.causeText} (${filtered.note})` } : {}),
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

  const addSlotPower = (slot: number, add: number) => {
    if (add <= 0 || slot < 0 || slot >= fight.slotPower.length) return;
    fight.slotPower[slot] = (fight.slotPower[slot] ?? 0) + add;
  };

  /** Collect Hidden Treasure Chest immediately from manual match, Monkey Mirror, Echo, or ANY AoE wave (Bug B7!). */
  const tryCollectHiddenChest = (slots: readonly number[]) => {
    const chestSlot = fight.hiddenChestSlot;
    if (chestSlot === null || chestSlot === undefined || run.pendingTreasure) return;
    if (!slots.includes(chestSlot)) return;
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
    const mult = isSuperCrit ? critMult + 1.0 : critMult;
    fight.critsThisFight += 1;
    fight.luckyCritsThisFight += 1;
    if (isSuperCrit) fight.superCritsThisFight += 1;
    run.stats.totalCrits = (run.stats.totalCrits ?? 0) + 1;
    anyCritThisSet = true;
    return { dmg: rawDmg > 0 ? Math.round(rawDmg * mult) : 0, isCrit: true, isSuperCrit, mult };
  };

  // Post-Phase-E accumulators (applied AFTER Phase B Waves, Phase D Echoes & Phase E base replenishment!)
  let pendingMarkSpreadCount = 0;
  let pendingCrossbowAMarks = 0;
  let pendingBountyCorralMarks = 0;
  let pendingTarDetonatorSticky = 0;
  let pendingTwinMintHolo = 0;
  const deferredPinataACraters: number[] = [];
  let pendingConfettiNovaHolos = 0;
  let pendingPaintedPinataColor: Color | null = null;
  let pendingPaintedPinataColorActive = false;
  let pendingPaintedPinataHolos = 0;

  /**
   * Executes one Set (depth = 0 for manual opening Set, depth >= 1 for Echoes).
   * Echoes inherit `hinted` & `usedFullWild` status from the originating Set (zero Hint-Echo exploit!).
   */
  const executeSingleSet = (
    trioCards: readonly Card[],
    depth: number,
    echoOverchargeMult = 1
  ) => {
    const isEcho = depth > 0 || Boolean(opts?.isEcho);
    const matchedSlots: number[] = [];
    for (const c of trioCards) {
      const idx = fight.board.findIndex(bc => bc.id === c.id);
      if (idx >= 0) matchedSlots.push(idx);
    }
    if (matchedSlots.length !== 3) return;

    const liveCards = matchedSlots.map(i => fight.board[i]);
    const sinceLastMs = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
    const baseTraitCount = fight.baseAttributes.length; // Bug B12: Clarity Lens preserves full trait tier!
    const foxWindow = foxFastWindowMs(baseTraitCount);
    const isFastMatch = !isEcho && (fight.matches === 0 || sinceLastMs <= foxWindow);
    const isFoxFast = run.fighter === 'Sly Fox' && !isEcho && (fight.matches === 0 || sinceLastMs <= foxWindow);
    const isFourthBeat = !isEcho && relicCount(run, 'fourth-beat') > 0 && (fight.matches + 1) % 4 === 0;

    // Start-of-Set snapshot for uncapped Coin-to-Proc converters (`powder-purse`, `coin-beam`, `gilded-ember`, `golden-catalyst`)
    const startOfSetTotalCoins = run.attrs.totalCoinsEarned;
    const coinsBeforeSet = fight.coinsEarnedThisFight;

    if (!isEcho) {
      if (fight.elapsedMs > 0) fight.findTimesMs.push(sinceLastMs);
      fight.matches += 1;
      run.stats.totalMatches += 1;
      fight.lastMatchAtMs = fight.elapsedMs;
      if (openingHinted) {
        fight.hintedMatches = (fight.hintedMatches ?? 0) + 1;
      }
      fight.streak = isFastMatch ? Math.min(12, fight.streak + 1) : 1;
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
    });

    // Plump Pig: +1% whole-chain damage per 2 coins held (pure uncapped savings scaling!)
    const pigSavingsMult = run.fighter === 'Plump Pig'
      ? 1 + Math.floor(run.coins / HERO.pigCoinsPerPct) * 0.01
      : 1;

    // Lane Specialist multipliers (applied across ALL damage channels!)
    const chameleonCount = relicCount(run, 'chameleon-crown');
    const laneMult =
      (isRainbow ? statsBefore.rainbowDmgMult : statsBefore.nonRainbowDmgMult) *
      (allBolts ? statsBefore.boltDmgMult : statsBefore.nonBoltDmgMult) *
      (isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult) *
      (t.allSameColor && chameleonCount > 0 ? Math.pow(0.9, chameleonCount) : 1);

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

    // Prism Chrysalis manual ripe harvest (3/3 -> ×3 damage!)
    let chrysalisHarvestMult = 1;
    const ripeChrysalisSlots = !isEcho
      ? matchedSlots.filter(s => fight.board[s]?.orchardKind === 'chrysalis' && (fight.board[s]?.orchardStacks ?? 0) >= 3)
      : [];
    if (ripeChrysalisSlots.length > 0) {
      const scytheMult = relicCount(run, 'harvest-scythe') > 0 ? ITEM.harvestScythe.times : 1;
      chrysalisHarvestMult = Math.pow(3, ripeChrysalisSlots.length) * scytheMult;
    }

    // Prices on Sets (`prices.ts`). An Echo repeats its Set, so it pays what that Set paid, except for "Sets you make".
    if (!isEcho) {
      const facts = {
        fast: isFastMatch,
        waitedMs: sinceLastMs,
        rainbow: isRainbow,
        bigFoe: Boolean(fight.enemy.isElite || fight.enemy.isBoss),
      };
      const paid = pricesPaid(run);
      setPrices = paid.filter(p => p.price.kind === 'set' && setPays(p.price.when, { ...facts, isEcho: false }));
    }
    if (depth === 0) echoPrice = laneWorth(run, pricesPaid(run), 'echo');
    const setPriceParts = setPrices
      .filter(p => p.price.kind === 'set' && (!isEcho || p.price.when !== 'made'))
      .map(p => ({ ref: p.ref, mult: priceMult(p) }));
    const setPriceMult = setPriceParts.reduce((m, p) => m * p.mult, 1);

    // Echo multiplier: Echo Stone's evolution (Lv 1..5), overcharged Echoes, and Echo cards' gifts/prices (`prices.ts`)
    const echoStoneB = hasLabWeapon(run, 'echo-stone') && getLabWeaponEvoBranch(run, 'echo-stone') === 'B';
    const echoStoneBMult = echoStoneB ? atLv(WEAPON_UPGRADES['echo-stone'].evoBEchoMult, getLabWeaponLevel(run, 'echo-stone')) : 1;
    const echoDmgMult = isEcho
      ? Math.min(3.5, echoStoneBMult * echoOverchargeMult) * echoPrice.mult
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
    const wildJokerDoubleActive = !isEcho && !usedFullWildThisSet && Boolean(fight.wildJokerNextDouble);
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
      pigSavingsMult *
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
    const setParts: StoryPart[] = [];
    if (!isEcho) {
      const plainTraitMult = activeTraitMultiplier(baseTraitCount);
      setParts.push({ ref: 'card:count', mult: plainTraitMult, say: `${baseTraitCount} traits ×${plainTraitMult}` });
      if (openingHinted) setParts.push({ ref: 'card:hint', mult: activeTraitMultiplier(baseTraitCount, { hinted: true }) / plainTraitMult });
      if (usedFullWildThisSet) setParts.push({ ref: 'card:wild', mult: 0.5 });
      setParts.push(
        { ref: `fighter:${run.fighter}`, mult: heroWorth.mult * pigSavingsMult },
        ...(isRainbow
          ? [{ ref: 'relic:rainbow-focus', mult: statsBefore.rainbowDmgMult }]
          : [{ ref: 'relic:rainbow-focus', mult: Math.pow(0.5, relicCount(run, 'rainbow-focus')) }, { ref: 'relic:chroma-supernova', mult: Math.pow(0.8, relicCount(run, 'chroma-supernova')) }]),
        { ref: 'relic:volt-purist', mult: allBolts ? statsBefore.boltDmgMult : statsBefore.nonBoltDmgMult },
        { ref: 'relic:unique-purist', mult: isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult },
        ...(t.allSameColor && chameleonCount > 0 ? [{ ref: 'relic:chameleon-crown', mult: Math.pow(0.9, chameleonCount) }] : []),
        ...setPriceParts,
        ...statsBefore.damageParts,
        { ref: 'card:glass', mult: glassManualMult },
        { ref: 'relic:silver-bullet', mult: bossHunterMult },
        { ref: 'relic:prism-chrysalis', mult: chrysalisHarvestMult },
        { ref: 'weapon:clone-mirror', mult: cloneMirrorBMult },
        { ref: 'weapon:paint-roller', mult: paintRollerBMult },
        { ref: 'weapon:wild-card', mult: wildJokerBMult },
        { ref: 'relic:mirror-echo', mult: mirrorEchoMult },
        { ref: 'relic:web-conductor', mult: webConductorMult },
      );
      if (run.fighter === 'Crafty Platypus') setParts.push({ ref: 'fighter:Crafty Platypus', mult: HERO.platypusGearMult });
    } else {
      setParts.push({ ref: 'weapon:echo-stone', mult: echoStoneBMult }, ...echoPrice.parts);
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
    const deferredMuralRows: { row: number[]; color: Color }[] = [];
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
    let extraEchoesThisSet = 0;
    let extraRetriggersThisSet = 0;
    let critPayoffsThisMatch = 0;
    let glassLanceUsedThisSet = false;
    let pendingCorgiBallBounce = false;
    // Speed Sparks' own step only raises the chance. Any other is a real Fire, whoever is shown for it.
    const priorFiresInFight = fight.matchHistory.reduce(
      (sum, rec) => sum + rec.steps.filter(s => s.kind === 'fire' && s.sound === 'fire').length,
      0
    );
    let totalFiresTriggeredThisSet = 0;
    const pureOpticsLocked = statsBefore.pureOpticsLocked;
    const glassVowNoShields = Boolean(fight.dareRuntime?.glassVowActiveThisFloor);
    const sapCountForRefills = relicCount(run, 'double-dip-sap');

    // ── Helper: Weave Links ──────────────────────────────────────────────────
    const weaveLabLinks = (count: number, allowBranch: boolean): number[] => {
      const res = addRandomLinks(fight.connections, fight.board.length, count, rng, allowBranch);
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
          causeText: `${sourceName} → healed +${gained} Heart${gained === 1 ? '' : 's'}!`,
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
          causeText: 'Healed at full hearts → free Blast!',
          badge: 'Free Blast!',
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
          causeText: `First Crit → ${lanceCount} free Laser!`,
          badge: 'Free Laser!',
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
          causeText: `Crit → +${addP} damage on that spot all climb!`,
          badge: `Spot +${addP}`,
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
          causeText: `2nd Crit → ${cs} free Blast!`,
          badge: 'Free Blast!',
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
        bonusEchoPctThisMatch += 10 * ce;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:crit-echo',
          sourceName: 'Crit Echo',
          icon: 'lorc/burning-eye',
          accent: '#7C3AED',
          causeText: `Crit → +${10 * ce}% Echo chance this Set!`,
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
        run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + 8;
        const shivDmg = scaleDmg(run.attrs.snowballDmg ?? 8, 'relic');
        pushStep({
          kind: 'crit',
          sourceRef: 'relic:union-frostbite-shiv',
          sourceName: 'Frostbite Shiv',
          icon: 'lorc/bowie-knife',
          accent: '#0284C7',
          causeText: `Crit → +8 damage all climb & Frostbite strike (+${shivDmg})!`,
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
          (wildRefillBranch === 'A'
            ? atLv(WEAPON_UPGRADES['wild-card'].evoASpawnPct, wildLvRefill)
            : atLv(WEAPON_UPGRADES['wild-card'].spawnPct, wildLvRefill)) / 100
        )
      : hasTwinJokerRelic
        ? 0.12
        : 0;

    const makeRefilledCard = (optsRefill?: {
      allowBolt?: boolean;
      forceOrangeOil?: boolean;
      forceHolo?: boolean;
    }): LabBoardCard => {
      const statsNow = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });
      const holoSpawnOdds = Math.min(75, statsNow.holoPct);
      const goldSpawnOdds = statsNow.goldSpawnPct;
      const liveUseShading = fight.activeAttributes.includes('shading');
      const drawn = drawDeckCard(deckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      deckState = drawn.deckState;
      const dc = drawn.deckCard ?? undefined;

      const forceBolt = Boolean(optsRefill?.allowBolt) && boltRefillCount > 0;
      if (forceBolt) boltRefillCount -= 1;

      let biasColor: Color | undefined = optsRefill?.forceOrangeOil ? 'red' : undefined;
      let biasShape: Shape | undefined = forceBolt ? 'squiggle' : undefined;
      let biasNumber: 1 | 2 | 3 | undefined;
      let biasShading: Shading | undefined;

      // Trait Sculptor copies shared matched traits onto refills
      const anchorCard = liveCards.find(c => !c.isWild) ?? liveCards[0];
      if (!optsRefill?.forceOrangeOil && sculptorChance > 0 && anchorCard) {
        if (t.allSameColor && rng() < sculptorChance) biasColor = anchorCard.color;
        if (t.allSameShape && rng() < sculptorChance) biasShape = anchorCard.shape;
        if (t.allSameNumber && rng() < sculptorChance) biasNumber = anchorCard.number;
        if (t.allSameShading && rng() < sculptorChance) biasShading = anchorCard.shading;
      }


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

      // Twin Seed: 30% chance refilled card copies a surviving card's active traits!
      if (twinRefillChance > 0 && rng() < twinRefillChance) {
        const survivors = fight.board.filter(c => !c.isWild && !isCardUnmatchable(c));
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

      // Wild Card (Branch A / Twin Joker = Single-Trait Wild!)
      if (wildRefillChance > 0 && rng() < wildRefillChance) {
        if (wildRefillBranch === 'A' || hasTwinJokerRelic) {
          const pickAttr = pickOne(fight.activeAttributes, rng);
          if (pickAttr === 'color' || pickAttr === 'shape' || pickAttr === 'number' || pickAttr === 'shading') {
            card = { ...card, wildMask: { [pickAttr]: true } };
          }
        } else {
          const liveWilds = fight.board.filter(c => Boolean(c.isWild)).length;
          if (liveWilds < 1) {
            card = { ...card, isWild: true }; // NO free Holo!
          }
        }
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

        for (let col = 0; col < LAB_GRID_COLS; col++) {
          const colIndices: number[] = [];
          for (let r = rows - 1; r >= 0; r--) {
            const idx = r * LAB_GRID_COLS + col;
            if (idx < fight.board.length) colIndices.push(idx);
          }
          const survivors: { card: LabCard; fromRow: number }[] = [];
          for (const idx of colIndices) {
            if (!slotsToClear.has(idx) && fight.board[idx]) {
              survivors.push({ card: fight.board[idx], fromRow: Math.floor(idx / LAB_GRID_COLS) });
            }
          }
          let pos = 0;
          for (const s of survivors) {
            const destIdx = colIndices[pos++];
            const destRow = Math.floor(destIdx / LAB_GRID_COLS);
            const fell = destRow - s.fromRow;
            let updated = s.card;
            // Sticky cards stay glued against Falling Tiles when possible, otherwise fall with power!
            if (fell > 0) {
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
            const destIdx = colIndices[pos++];
            const makeH = holosLeft > 0;
            if (makeH) holosLeft -= 1;
            fight.board[destIdx] = makeRefilledCard({
              allowBolt: true,
              forceOrangeOil: refillOpts?.forceOrangeOil,
              forceHolo: makeH,
            });
          }
        }

        // Bug B7 FIXED: re-sync goldenEggSlot, goldenBallSlot, cryoSlot & all trap/oil pointers after Falling Tiles gravity!
        resyncBoardMetadataSlots(fight);

        if (droppedSlots.length > 0 && refillOpts?.allowGravityStep && !isEcho) {
          addWeaponMastery('falling-tiles', droppedSlots.length);
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:falling-tiles',
            sourceName: weaponStepName(run, 'falling-tiles'),
            icon: 'delapouite/falling-star',
            accent: '#4F46E5',
            causeText: `${droppedSlots.length} cards fell and got +${perRow} damage for each row!`,
            badge: `${droppedSlots.length} cards grew`,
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
        for (const s of slotsToClear) {
          if (s >= 0 && s < fight.board.length) {
            const makeH = holosLeft > 0;
            if (makeH) holosLeft -= 1;
            fight.board[s] = makeRefilledCard({
              allowBolt: matchedSlots.includes(s),
              forceOrangeOil: refillOpts?.forceOrangeOil,
              forceHolo: makeH,
            });
          }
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
    const hareReplays = hareSalvo ? HERO.hareSalvoReplays - 1 : 0; // fires 5 times in all
    if (hareSalvo) {
      bonusEchoPctThisMatch += 25;
      if (statsBefore.laserPct > 0) freeLasers += 2;
      if (statsBefore.ricochetPct > 0) freeRicochets += 2;
      if (!pureOpticsLocked && statsBefore.blastPct > 0) freeBlasts += 2;
      if (!pureOpticsLocked && statsBefore.firePct > 0) bonusFires += 2;
    }
    if (isMonkeyFullMirror) {
      if (statsBefore.laserPct > 0) {
        bonusLaserPctThisMatch += 50;
        freeLasers += 1;
      }
      if (statsBefore.ricochetPct > 0) {
        bonusRicochetPctThisMatch += 50;
        freeRicochets += 1;
      }
      if (!pureOpticsLocked && statsBefore.blastPct > 0) {
        bonusBlastPctThisMatch += 50;
        freeBlasts += 1;
      }
      if (!pureOpticsLocked && statsBefore.firePct > 0) bonusFires += 1;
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
        fight.horizonStickyCleared = (fight.horizonStickyCleared ?? 0) + 1;
        if (fight.horizonStickyCleared % 3 === 0) {
          const fsAdd = atLv(WEAPON_UPGRADES['field-stone'].evoBPctPer3, getLabWeaponLevel(run, 'field-stone')) * Math.max(1, effectivePassiveWeaponCount(run, 'field-stone'));
          run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + fsAdd;
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:field-stone',
            sourceName: 'Horizon Monolith',
            icon: 'lorc/stone-sphere',
            accent: '#15803D',
            causeText: `3 Sticky cards cleared → +${fsAdd}% damage all climb!`,
            badge: `+${fsAdd}% CLIMB!`,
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

      // Fiesta Mural (`union-painted-pinata`): Clear a Sticky card -> paints board 1 color & turns 3 board cards Holo!
      if (hasPaintedPinataUnion) {
        pendingPaintedPinataColor = liveCards[0]?.color ?? 'red';
        pendingPaintedPinataColorActive = colorActive;
        pendingPaintedPinataHolos += 3;
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:union-painted-pinata',
          sourceName: 'Fiesta Mural',
          icon: 'delapouite/pinata',
          accent: '#C026D3',
          causeText: 'Sticky cleared → painted the board & turned 3 cards Holo!',
          badge: 'Board Paint · 3 Holo!',
          say: 'Board Paint & 3 Holo!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'sparkle',
          highlightAttr: 'holo',
          sound: 'rainbow',
        });
      }

      const amberCnt = relicCount(run, 'amber-hammer');
      if (amberCnt > 0) {
        const ahDmg = scaleDmg(70 * amberCnt, 'relic');
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:amber-hammer',
          sourceName: 'Amber Hammer',
          icon: 'lorc/gear-hammer',
          accent: '#D97706',
          causeText: `Cleared a Sticky card → +${ahDmg} damage!`,
          badge: `+${ahDmg} damage`,
          damageDelta: ahDmg,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'explosion',
          highlightAttr: 'blast',
          sound: 'blast',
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
          freeBlasts += ssCnt;
        }
        if (emittedShrapnel) {
          pushStep({
            kind: 'slot_power',
            sourceRef: 'relic:sticky-shrapnel',
            sourceName: 'Sticky Shrapnel',
            icon: 'lorc/spark-spirit',
            accent: '#DB2777',
            causeText: `Cleared a Sticky card → ${ssCnt} free Blast!`,
            badge: 'Free Blast!',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'anvil',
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
          causeText: `Cleared a Sticky card → +${pct}% damage all climb!`,
          badge: `+${pct}% CLIMB!`,
          say: `+${pct}% damage`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'starburst',
          highlightAttr: 'blast',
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
          freeBlasts += tarCnt;
        }
        if (emittedTar) {
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:tar-detonator',
            sourceName: 'Amber Detonator',
            icon: 'delapouite/sticky-boot',
            accent: '#B45309',
            causeText: `Cleared a Sticky card → ${tarCnt} free Blast${tarCnt === 1 ? '' : 's'}!`,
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
        pendingConfettiNovaHolos += 2 * cnCnt;
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:confetti-nova',
          sourceName: 'Confetti Nova',
          icon: 'delapouite/present',
          accent: '#DB2777',
          causeText: `Cleared a Sticky card → ${2 * cnCnt} cards turn Holo for good!`,
          badge: `${2 * cnCnt} Holo`,
          say: `${2 * cnCnt} Holo for good`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [s],
          vfx: 'sparkle',
          highlightAttr: 'holo',
          sound: 'holo',
        });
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
          causeText: pinBranch === 'A' ? 'Gilded Jackpot! All 8 around turn Holo & big payout!' : 'Piñata popped!',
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
          bonusDmgMult: 0.85,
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
      const bbRes = advanceBigBrainChallenges(run, fight, {
        matchedCards: liveCards,
        activeAttributes: fight.activeAttributes,
        differingTraitCount: diffCount,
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
        const meta = BIG_BRAIN_RELIC_STEP_META[comp.relicId] ?? {
          kind: 'prism' as const,
          icon: 'lorc/flat-star' as IconName,
          accent: '#7C3AED',
          attr: 'prism' as LabAttrId,
        };
        const rewardBits: string[] = [];
        if (comp.hintsGranted > 0) rewardBits.push(comp.hintsGranted === 1 ? '+1 HINT' : `+${comp.hintsGranted} HINTS`);
        if (comp.overflowCoins > 0) rewardBits.push(`+${comp.overflowCoins}¢`);
        if (comp.bonusDmgPct + comp.overflowDmgPct > 0) {
          rewardBits.push(`+${comp.bonusDmgPct + comp.overflowDmgPct}% CLIMB`);
        }
        if (comp.bonusCritPct > 0) rewardBits.push(`+${comp.bonusCritPct}% CR!`);
        if (comp.replayTriggered) rewardBits.push('REPLAY ×3!');

        pushStep({
          kind: meta.kind,
          sourceRef: `relic:${comp.relicId}`,
          sourceName: comp.name,
          icon: meta.icon,
          accent: meta.accent,
          causeText: `${comp.name} complete! ${rewardBits.join(' · ')}!`,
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

    const totalReplays = Math.min(
      LAB_MAX_RETRIGGER_REPLAYS,
      cardRetriggers + echoWellRetriggers + hareReplays + extraRetriggersThisSet
    );
    const totalPasses = 1 + totalReplays;

    // ── Living Mountain (Bug B5 FIXED!): Strongest Spot (including ties!) counts 3× ─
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
    const matchedStrongestSlots = !isEcho && hasLivingMountain && strongestPower > 0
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
      goldFromCards += liveCards[k].bonusMoney ?? 0;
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
    const understudyFlat = understudyCopies > 0 && understudyBranch !== 'B'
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

    // On Crafty Platypus, Retrigger / Echo Well / Count Cadence replays also replay procs when bare Set has no flat gear!
    const nonHareReplays = cardRetriggers + echoWellRetriggers + extraRetriggersThisSet;
    if (run.fighter === 'Crafty Platypus' && nonHareReplays > 0 && gearFlatCore <= 0) {
      if (statsBefore.laserPct > 0) freeLasers += nonHareReplays;
      if (statsBefore.ricochetPct > 0) freeRicochets += nonHareReplays;
      if (!pureOpticsLocked && statsBefore.blastPct > 0) freeBlasts += nonHareReplays;
      if (!pureOpticsLocked && statsBefore.firePct > 0) bonusFires += nonHareReplays;
    }

    const keenCopies = effectiveWeaponTriggers(run, 'keen-dagger', weaponTrigOpts);
    const xbowMarkedCritMultBonus = forceMarkedCrit && xbowBranch === 'A'
      ? atLv(WEAPON_UPGRADES['crossbow-sight'].evoACritMult, xbowLv) - 2.0
      : 0;
    const powerNapActive = !isEcho && relicCount(run, 'power-nap') > 0 && sinceLastMs >= HERO.slothWaitMs;

    const echoSourceRef = giverOf('echo', fight.echoesThisFight, run, fight, id => hasLabWeapon(run, id));
    /** Who made the Set count again. */
    const replayRef = hareReplays > 0 ? 'fighter:March Hare' : cardRetriggers > 0 ? 'card:replay' : countCadenceTriggered ? 'relic:count-cadence' : 'card:replay';

    const holoSetMult = holoCount > 0 ? [{ ref: 'card:holo', mult: holoMult }] : [];
    const coreParts: StoryPart[] = [
      ...(run.fighter === 'Crafty Platypus' ? [] : [{ ref: isAllUnique ? 'card:different' : isRainbow ? 'card:rainbow' : 'card:same', add: rainbowBonus + uniqueBonus + cloneBonus }]),
      { ref: 'card:power', add: cardPowerSum },
      { ref: 'card:spots', add: slotPowerSum },
      { ref: 'relic:omega-anvil', add: effSlotPower - slotPowerSum },
      { ref: 'relic:devils-bargain', add: statsBefore.vitalityBonusDmg },
      { ref: 'card:grown', add: statsBefore.bonusBaseDmg },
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
              : giverOf('crit', fight.critsThisFight, run, fight, id => hasLabWeapon(run, id));
      // Coins that come from the cards themselves: no damage, but the player should see which card paid.
      const paidParts: StoryPart[] = pass > 0 || isEcho ? [] : [
        ...(goldFromCards > 0 ? [{ ref: 'card:pays', say: `+${goldFromCards} coins` }] : []),
        ...(prismVeilCoins > 0 ? [{ ref: 'relic:prism-veil', say: `+${prismVeilCoins} coins` }] : []),
        ...(liveCards.some(c => (c.stickyCharges ?? 0) > 1 && !c.bounty) ? [{ ref: 'card:sticky', say: 'It stays!' }] : []),
        ...(relicCount(run, 'iron-bamboo') > 0 && run.weapons.length > 0 ? [{ ref: 'relic:iron-bamboo', say: `Weapons ×${1 + relicCount(run, 'iron-bamboo')}` }] : []),
        ...(goldFoilCoinMult > 1 ? [{ ref: 'card:gold', say: `Coins ×${goldFoilCoinMult}` }] : []),
      ];
      const critPart: StoryPart[] = matchCrit.isCrit ? [{ ref: critBy, mult: matchCrit.mult, say: `${matchCrit.isSuperCrit ? 'SUPER ' : ''}CRIT ×${Math.round(matchCrit.mult * 10) / 10}` }] : [];
      const coreBase = run.fighter === 'Crafty Platypus' ? 0 : LAB_BASE_MATCH_DAMAGE;
      if (pass === 0 && coreDmg <= 0) untold = setParts;

      const notes: string[] = [];
      if (isReplay) notes.push(`Replay ${pass + 1}/${totalPasses}`);
      if (matchCrit.isSuperCrit) notes.push(`SUPER CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
      else if (matchCrit.isCrit) notes.push(`CRIT ×${Math.round(matchCrit.mult * 10) / 10}!`);
      if (traitMult !== 1) notes.push(`×${traitMult} ${openingHinted ? 'Hinted' : usedFullWildThisSet ? 'Wild' : `${baseTraitCount}T`}`);
      if (allBolts) notes.push('All-Bolt');
      if (isAllUnique) notes.push('All-Different');
      else if (isRainbow) notes.push('Rainbow');
      if (effSlotPower > 0) notes.push(`+${effSlotPower} Spot`);
      if (heroWorth.word) notes.push(heroWorth.word);

      pushStep({
        kind: isEcho ? 'echo' : matchCrit.isCrit ? 'crit' : 'match',
        sourceRef: isEcho ? echoSourceRef : isReplay ? replayRef : 'board',
        sourceName: isReplay
          ? (hareSalvo ? `Hare Salvo ${pass + 1}/${HERO.hareSalvoReplays}!` : `Replay ×${pass + 1}!`)
          : isEcho
            ? 'Echo Match'
            : matchCrit.isSuperCrit
              ? 'Super Crit Set!'
              : matchCrit.isCrit
                ? 'Critical Set!'
                : 'Set Match',
        icon: isEcho ? 'lorc/echo-ripples' : matchCrit.isCrit ? 'lorc/bowie-knife' : allBolts ? 'lorc/power-lightning' : 'lorc/crossed-swords',
        accent: isEcho ? '#7C3AED' : matchCrit.isSuperCrit ? '#9333EA' : matchCrit.isCrit ? '#D97706' : '#B45309',
        causeText: notes.length > 0 ? notes.join(' · ') : '3-Card Set',
        badge: `${matchCrit.isSuperCrit ? '×3 ' : matchCrit.isCrit ? 'CRIT ' : ''}${coreDmg} damage${baseCoinDrop > 0 ? ` · +${baseCoinDrop}¢` : ''}`,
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
                  causeText: `Matched a Mark → Crossbow Sight hit for +${xbowBonusDmg} damage!`,
                  badge: `+${xbowBonusDmg}`,
                  damageDelta: xbowBonusDmg,
                  coinsDelta: 0,
                  isCrit: true,
                  affectedSlots: matchedMarkedSlots,
                  vfx: 'starburst',
                  weaponVoiceId: 'bounty-poster',
                  highlightAttr: 'marks',
                  sound: 'crit',
                });
              }
              if (xbowBranch === 'B') {
                freeLasers += matchedMarkedSlots.length * atLv(WEAPON_UPGRADES['crossbow-sight'].evoBLasers, xbowLv) * xbowTrigs;
              }
            }
          }
        }
        triggerOnCritPayoffs(matchedSlots, 0);
      }
    }

    // Echo Stone Evo A (Harmonic Echo: Lv 1..5 Holo cards!) & Evo B (Resonance Surge: Lv 1..5 Echo growth!)
    const echoStoneBranch = getLabWeaponEvoBranch(run, 'echo-stone');
    const echoLvMatch = getLabWeaponLevel(run, 'echo-stone');
    if (hasLabWeapon(run, 'echo-stone') && echoStoneBranch === 'A' && isEcho) {
      const hPicks = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !fight.board[i].holo &&
            !isSlotOrchard(fight.board[i]) &&
            !isCardUnmatchable(fight.board[i])
        ),
        rng
      ).slice(0, atLv(WEAPON_UPGRADES['echo-stone'].evoAHoloCount, echoLvMatch) * Math.max(1, effectivePassiveWeaponCount(run, 'echo-stone')));
      for (const hPick of hPicks) {
        fight.board[hPick] = { ...fight.board[hPick], holo: true };
      }
      if (hPicks.length > 0) {
        pushStep({
          kind: 'holo', sourceRef: 'weapon:echo-stone', sourceName: weaponStepName(run, 'echo-stone'), icon: 'lorc/echo-ripples', accent: '#7C3AED',
          causeText: 'An Echo turned cards Holo!', badge: `${hPicks.length} Holo card${hPicks.length === 1 ? '' : 's'}!`, damageDelta: 0, coinsDelta: 0,
          affectedSlots: hPicks, vfx: 'sparkle', weaponVoiceId: 'echo-stone', highlightAttr: 'holo', sound: 'holo',
        });
      }
    } else if (hasLabWeapon(run, 'echo-stone') && echoStoneBranch === 'B' && !isEcho) {
      fight.tempEchoBonusPct += atLv(WEAPON_UPGRADES['echo-stone'].evoBGrowPct, echoLvMatch) * Math.max(1, effectiveWeaponTriggers(run, 'echo-stone', weaponTrigOpts));
      pushStep({
          kind: 'echo', sourceRef: 'weapon:echo-stone', sourceName: weaponStepName(run, 'echo-stone'), icon: 'lorc/echo-ripples', accent: '#7C3AED',
          causeText: 'More Echo chance on this floor!', badge: 'More Echo!', damageDelta: 0, coinsDelta: 0,
          affectedSlots: matchedSlots, vfx: 'sparkle', weaponVoiceId: 'echo-stone', highlightAttr: 'echo', sound: 'grow',
        });
    }

    // Mirror Splitter (Lv 1..5 scaled Lasers, mult & Holo count!)
    const matchedMirrorIdx = liveCards.findIndex(c => isMirrorSplitterCard(c));
    if (hasLabWeapon(run, 'mirror-splitter') && matchedMirrorIdx >= 0) {
      const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
      const msLv = getLabWeaponLevel(run, 'mirror-splitter');
      const msCopies = Math.max(1, effectiveWeaponTriggers(run, 'mirror-splitter', weaponTrigOpts));
      const mOrigin = matchedSlots[matchedMirrorIdx] ?? matchedSlots[0];
      const msName = weaponStepName(run, 'mirror-splitter');
      const baseMirrorMult = 1 + atLv(WEAPON_UPGRADES['mirror-splitter'].laserBonusPct, msLv) / 100;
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
        const holoTargets = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i =>
              !matchedSlots.includes(i) &&
              !wave0ClearedSlots.has(i) &&
              !fight.board[i].holo &&
              !isSlotOrchard(fight.board[i]) &&
              !isCardUnmatchable(fight.board[i])
          ),
          rng
        ).slice(0, atLv(WEAPON_UPGRADES['mirror-splitter'].evoBHoloCount, msLv) * msCopies);
        if (holoTargets.length > 0) {
          for (const ht of holoTargets) fight.board[ht] = { ...fight.board[ht], holo: true };
          pushStep({
            kind: 'holo', sourceRef: 'weapon:mirror-splitter', sourceName: weaponStepName(run, 'mirror-splitter'), icon: 'lorc/mirror-mirror', accent: '#0284C7',
            causeText: 'The mirror card turned cards Holo!', badge: `${holoTargets.length} Holo card${holoTargets.length === 1 ? '' : 's'}!`, damageDelta: 0, coinsDelta: 0,
            affectedSlots: holoTargets, vfx: 'sparkle', weaponVoiceId: 'mirror-shard', highlightAttr: 'holo', sound: 'holo',
          });
        }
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
      addWeaponMastery('mirror-splitter', 1);
    }

    // Field Stone Evo A (Row by Row): +6 cards on board & Lv 1..5 Spot Power on your 3 matched spots every Set!
    if (!isEcho && hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'A') {
      const fieldCopiesA = Math.max(1, effectiveWeaponTriggers(run, 'field-stone', weaponTrigOpts));
      const addSpotPow = atLv(WEAPON_UPGRADES['field-stone'].evoASpotPower, getLabWeaponLevel(run, 'field-stone')) * fieldCopiesA;
      for (const ms of matchedSlots) addSlotPower(ms, addSpotPow);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'weapon:field-stone',
        sourceName: weaponStepName(run, 'field-stone'),
        icon: 'lorc/stone-sphere',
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

    // Living Mountain ChainStep (emits cleanly whenever any strongest spot is matched, NEVER removes Turtle's off-center rule!)
    if (hitStrongestSpot && livingMountainBonusRaw > 0) {
      const lmDmg = scaleDmg(livingMountainBonusRaw, 'relic');
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:living-mountain',
        sourceName: 'Living Mountain',
        icon: 'lorc/turtle',
        accent: '#4D7C0F',
        causeText: `Strongest spot counted 2× (+${lmDmg})!`,
        badge: `2× SPOT +${lmDmg}`,
        damageDelta: lmDmg,
        coinsDelta: 0,
        affectedSlots: matchedStrongestSlots,
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'anvil',
      });
    }

    // Check Hidden Treasure on opening matched slots right away!
    tryCollectHiddenChest(matchedSlots);

    // ── Hero Innate Mechanics (ALL 15 Rule-Breakers!) ────────────────────────
    // Storm Battery (`storm-capacitor`): on All-Bolt Sets, double Bolt damage & fires a free Laser!
    if (allBolts && relicCount(run, 'storm-capacitor') > 0) {
      stormBatteryMult = 2;
      freeLasers += 1;
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:storm-capacitor',
        sourceName: 'Storm Battery',
        icon: 'lorc/thunder-struck',
        accent: '#0284C7',
        causeText: '3 bolts → double Bolt damage & a free Laser!',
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
        causeText: `Middle Spot (slot ${cairnSlot}) grew +${HERO.turtleGrow} (now +${fight.slotPower[cairnSlot]})!`,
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
      freeLasers += totalPenguinLasers;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `Rainbow → ${totalPenguinLasers} free Laser${totalPenguinLasers === 1 ? '' : 's'}!`,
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
        causeText: `Fast Set! All Weapons fire 2×${addedMs > 0 ? ` and +${Math.round(addedMs / 1000)}s` : ''}!`,
        badge: addedMs > 0 ? `2× WEAPONS · +${Math.round(addedMs / 1000)}s` : '2× WEAPONS!',
        say: 'Weapons ×2!',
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
      for (const us of upgradeSlots) {
        const c = fight.board[us];
        // Always clear `isGoldenBall` on matched slot (prevents cloning on Sticky cards!)
        if (c) {
          fight.board[us] = { ...c, isGoldenBall: false };
        }
        const canonical = c?.deckCardId ? deckState.deck.find(d => d.id === c.deckCardId) : undefined;
        if (canonical) {
          const alreadyUpgraded = Boolean(canonical.holo && canonical.material === 'gold');
          if (alreadyUpgraded) powerUpgrades += 1;
          mutatePermanentDeckCard(canonical.id, deckTarget => {
            if (alreadyUpgraded) {
              deckTarget.bonusPoints = (deckTarget.bonusPoints ?? 0) + HERO.corgiAlreadyUpgradedPower;
            } else {
              deckTarget.holo = true;
              deckTarget.material = 'gold';
            }
          });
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
          : 'Got the golden ball! The card is Holo and Gold for good!',
        badge: `FETCH +${fetchDmg}`,
        damageDelta: fetchDmg,
        coinsDelta: 0,
        affectedSlots: upgradeSlots,
        vfx: 'sparkle',
        highlightAttr: 'holo',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Ember Tiger' && allOrange && !pureOpticsLocked) {
      bonusFires += HERO.tigerFires;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `3 orange cards → ${HERO.tigerFires} free Fires!`,
        badge: `${HERO.tigerFires} free Fires!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        highlightAttr: 'fire',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Chill Capybara' && t.shapeActive && allBolts) {
      // Zap every OTHER Bolt on the board + convert 1 deck card into a Bolt! (Gentle innate trim for Phase-3 parity!)
      const otherBoltSlots = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && fight.board[i].shape === 'squiggle'
      );
      const zapMultiplier = (relicCount(run, 'thunderhead') > 0 ? 1.5 : 1) * allBoltDamageMult;
      const perBoltRaw = 2 + Math.round(run.attrs.boltCharge * 0.2);
      const zapDmg = otherBoltSlots.length > 0
        ? scaleDmg(otherBoltSlots.length * perBoltRaw * zapMultiplier, 'base')
        : 0;

      // Convert 2 non-Bolt cards in persistent deckState.deck (+ draw/discard piles) into Bolts (keeping color/number/shading DNA intact!)
      let converted = 0;
      const nonBolts = shuffle(deckState.deck.filter(d => d.shape !== 'squiggle'), rng).slice(0, HERO.capybaraDeckConverts);
      for (const nb of nonBolts) {
        if (mutatePermanentDeckCard(nb.id, card => { card.shape = 'squiggle'; })) {
          converted += 1;
        }
      }
      boltRefillCount = Math.max(boltRefillCount, 2);
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: `3 bolts → zapped ${otherBoltSlots.length} more${zapMultiplier > 1 ? ' twice' : ''} & made ${converted} new bolt card${converted === 1 ? '' : 's'}!`,
        badge: zapDmg > 0 ? `+${zapDmg}` : `+${converted} bolt card`,
        damageDelta: zapDmg,
        coinsDelta: 0,
        affectedSlots: otherBoltSlots.length > 0 ? otherBoltSlots : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'fighter',
      });
    }

    // ── Monkey Left <-> Right Wing Mirror (AND Top Banana 3rd-card Mirror on non-Monkey heroes!) ─
    const hasTopBanana = relicCount(run, 'top-banana') > 0;
    if (!opts?.isMirrorWave && (run.fighter === 'Monkey' || hasTopBanana)) {
      const sourceSlotsToMirror = run.fighter === 'Monkey' ? matchedSlots : [matchedSlots[2]];
      const matchedSet = new Set(matchedSlots);
      const poppedOpposite: number[] = [];
      const clashSlots: number[] = [];
      let sideCount = 0;
      for (const ms of sourceSlotsToMirror) {
        const opp = getMirrorSlot(ms, fight.board.length, LAB_GRID_COLS);
        if (opp === null) continue;
        sideCount += 1;
        if (matchedSet.has(opp)) {
          clashSlots.push(opp);
        } else if (!isSlotAoEImmune(fight.board[opp], false) && !poppedOpposite.includes(opp)) {
          poppedOpposite.push(opp);
        }
      }
      if (sideCount > 0) {
        const mirrorMult = hasTopBanana ? 2 : HERO.monkeyMirrorMult;
        let oppRaw = (run.fighter === 'Monkey' ? LAB_BASE_MATCH_DAMAGE : 0) + sideCount * 22;
        let oppGold = 0;
        const mirrorSpotMult = hasOmegaAnvil ? 2.5 : 1;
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
              bonusDmgMult: 0.85,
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
        const mirrorDmg = scaleDmg(oppRaw * mirrorMult, 'weapon');
        const mirrorCoins = oppGold > 0 ? awardCoins(oppGold) : 0;
        const allMirrorAffected = [...new Set([...poppedOpposite, ...clashSlots])];
        pushStep({
          kind: 'fighter',
          sourceRef: run.fighter === 'Monkey' ? fighterSourceRef : 'relic:top-banana',
          sourceName: run.fighter === 'Monkey' ? fighterDef.title : 'Top Banana Mirror',
          icon: run.fighter === 'Monkey' ? fighterDef.icon : 'lorc/monkey',
          accent: '#CA8A04',
          causeText: clashSlots.length > 0
            ? `✦ CLASH! Mirrored ${sideCount} wing card${sideCount === 1 ? '' : 's'} across (${Math.round(mirrorMult * 100)}% damage)!`
            : `Mirrored ${poppedOpposite.length} opposite card${poppedOpposite.length === 1 ? '' : 's'} at ${Math.round(mirrorMult * 100)}% damage!`,
          badge: `MIRROR +${mirrorDmg}${mirrorCoins > 0 ? ` · +${mirrorCoins}¢` : ''}`,
          damageDelta: mirrorDmg,
          coinsDelta: mirrorCoins,
          affectedSlots: allMirrorAffected.length > 0 ? allMirrorAffected : matchedSlots,
          vfx: 'starburst',
          highlightAttr: 'clones',
          sound: 'fighter',
        });
      }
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
        causeText: `Rested 4s → guaranteed Crit${addedMs > 0 ? ` and +${Math.round(addedMs / 1000)}s` : ''}!`,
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

    if (relicCount(run, 'lightning-tail') > 0 && !isEcho && sinceLastMs <= foxWindow && fight.matches > 0) {
      const addedMs = addFightClockMs(fight, 1000);
      bonusEchoPctThisMatch += LIGHTNING_TAIL_ECHO;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:lightning-tail',
        sourceName: 'Lightning Tail',
        icon: 'lorc/power-lightning',
        accent: '#D97706',
        causeText: `Fast Set → +${Math.round(addedMs / 1000)}s & +${LIGHTNING_TAIL_ECHO}% Echo chance!`,
        badge: `+${Math.round(addedMs / 1000)}s · +${LIGHTNING_TAIL_ECHO}% Echo`,
        say: `Echo +${LIGHTNING_TAIL_ECHO}%`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'echo',
        sound: 'time',
      });
    }

    if (isRainbow && relicCount(run, 'northern-lights') > 0) {
      freeLasers += 1 * relicCount(run, 'northern-lights');
      pushStep({
        kind: 'rainbow',
        sourceRef: 'relic:northern-lights',
        sourceName: 'Northern Lights',
        icon: 'delapouite/prism',
        accent: '#0E7490',
        causeText: 'Rainbow → 1 more Laser!',
        badge: 'Free Laser!',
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
        causeText: '4th Set → Sure Crit & every Weapon fires 3×!',
        badge: 'Weapons ×3!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'drum',
      });
    }

    if (t.shapeActive && allBolts && relicCount(run, 'thunderhead') > 0) {
      const otherBolts = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && fight.board[i].shape === 'squiggle'
      );
      freeRicochets += 1 * relicCount(run, 'thunderhead');
      if (run.fighter !== 'Chill Capybara') {
        const thZapDmg = otherBolts.length > 0 ? scaleDmg(otherBolts.length * (5 + Math.round(run.attrs.boltCharge * 0.75)) * allBoltDamageMult, 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:thunderhead',
          sourceName: 'Thunderhead',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `3 bolts → zapped ${otherBolts.length} more & a free Bounce!`,
          badge: thZapDmg > 0 ? `+${thZapDmg}` : 'Free Bounce!',
          damageDelta: thZapDmg,
          coinsDelta: 0,
          affectedSlots: otherBolts.length > 0 ? otherBolts : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'ricochet',
        });
      } else {
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:thunderhead',
          sourceName: 'Thunderhead',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: '3 bolts → every zap hits twice & a free Bounce!',
          badge: 'Free Bounce!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: otherBolts.length > 0 ? otherBolts : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'free',
        });
      }
    }

    // Golden Bone (`#18 E11` FIXED): scans all 3 matchedSlots then deckState.deck for a non-(Holo+Gold) card; never emits a fake step!
    if (!isEcho && relicCount(run, 'golden-bone') > 0 && fight.matches % 2 === 0) {
      let upgradedSlot: number | undefined;
      let upgradedDeckId: string | undefined;
      for (const ms of matchedSlots) {
        const dId = fight.board[ms]?.deckCardId;
        if (!dId) continue;
        const dc = deckState.deck.find(d => d.id === dId);
        if (dc && !(dc.holo && dc.material === 'gold')) {
          upgradedSlot = ms;
          upgradedDeckId = dId;
          break;
        }
      }
      if (!upgradedDeckId) {
        const fallbackCard = shuffle(
          deckState.deck.filter(d => d.material !== 'steel' && !(d.holo && d.material === 'gold')),
          rng
        )[0];
        if (fallbackCard) {
          upgradedDeckId = fallbackCard.id;
          upgradedSlot = matchedSlots[0];
        }
      }
      if (upgradedDeckId) {
        mutatePermanentDeckCard(upgradedDeckId, deckCard => {
          deckCard.holo = true;
          deckCard.material = 'gold';
        });
        pushStep({
          kind: 'holo',
          sourceRef: 'relic:golden-bone',
          sourceName: 'Golden Bone',
          icon: 'delapouite/sitting-dog',
          accent: '#CA8A04',
          causeText: '2nd Set → upgraded 1 deck card to Holo & Gold all climb!',
          badge: 'Holo + Gold!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: [upgradedSlot ?? matchedSlots[0]],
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
          causeText: `Echo → +${c} coins!`,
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
        run.attrs.bonusEchoPct += chainPct;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:chain-reaction',
          sourceName: 'Chain Reaction',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `Echo → +${chainPct}% Echo all climb!`,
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

    // ── Medic Pouch (every 5th Set; −15% damage in computeLabLiveStats) ─
    const medicCount = relicCount(run, 'medic-pouch');
    if (!isEcho && medicCount > 0 && fight.matches % 5 === 0) {
      applyLabHeal(medicCount, 'relic:medic-pouch', 'Medic Pouch', 'lorc/heart-inside', '#16A34A', matchedSlots);
    }

    // Pure Optics Rig (+1 free fresh Laser every Set when you have any Laser gear!)
    const pureOpticsCount = relicCount(run, 'pure-optics-rig');
    const hasAnyLaserGear =
      statsBefore.laserPct > 0 ||
      LAB_WEAPONS.some(w => w.produces.includes('laser') && hasLabWeapon(run, w.id)) ||
      run.fighter === 'Emperor Penguin';
    if (pureOpticsCount > 0 && hasAnyLaserGear) {
      freeLasers += pureOpticsCount;
    }

    // Wild Card (Lv 1..5 scaled damage, clock seconds & Joker's Deal coins/multiplier!)
    if (anyWildsInMatch > 0 && hasLabWeapon(run, 'wild-card')) {
      const wildBranch = getLabWeaponEvoBranch(run, 'wild-card');
      const wildLv = getLabWeaponLevel(run, 'wild-card');
      const wildCopies = Math.max(1, effectiveWeaponTriggers(run, 'wild-card', weaponTrigOpts));
      const secGain = atLv(WEAPON_UPGRADES['wild-card'].useSec, wildLv);
      const addedMs = addFightClockMs(fight, secGain * 1000);
      const wildDmg = scaleDmg(atLv(WEAPON_UPGRADES['wild-card'].useDmg, wildLv) * wildCopies, 'weapon');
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
          ? `Wild card → +${wildDmg} damage, +${Math.round(addedMs / 1000)}s, +${jokerCoins} coins & ×${jokerMult} next Set!`
          : `Wild card → +${wildDmg} damage & +${Math.round(addedMs / 1000)}s!`,
        badge: jokerCoins > 0 ? `+${wildDmg} · +${jokerCoins}¢ · ×${jokerMult}` : `+${wildDmg} · +${secGain}s`,
        say: jokerCoins > 0 ? `Next Set ×${jokerMult}!` : undefined,
        damageDelta: wildDmg,
        coinsDelta: jokerCoins,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'wild-card',
        highlightAttr: 'board',
        sound: jokerCoins > 0 ? 'free' : 'time',
      });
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
          causeText: `Time Crystal → +${Math.round(addedMs / 1000)}s added to the clock!`,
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
      // Static Coin (`static-mint`): 3 bolts -> +6 Bolt damage all climb & +10 coins!
      const staticMintCnt = relicCount(run, 'static-mint');
      if (staticMintCnt > 0) {
        const boltDmg = 6 * staticMintCnt;
        run.attrs.boltCharge += boltDmg;
        const smCoins = awardCoins(10 * staticMintCnt);
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:static-mint',
          sourceName: 'Static Coin',
          icon: 'sbed/electric',
          accent: '#CA8A04',
          causeText: `3 bolts → +${boltDmg} Bolt damage all climb & +${smCoins} coins!`,
          badge: `+${boltDmg}⚡ · +${smCoins}¢`,
          damageDelta: 0,
          coinsDelta: smCoins,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'coin',
        });
      }

      // Arc Conductor (`arc-conductor`): 3 bolts -> +25 damage, fires a free Bounce & brings back 2 bolt cards!
      const arcCondCnt = relicCount(run, 'arc-conductor');
      if (arcCondCnt > 0) {
        freeRicochets += arcCondCnt;
        boltRefillCount = Math.max(boltRefillCount, 2 * arcCondCnt);
        const arcDmg = scaleDmg(25 * arcCondCnt * allBoltDamageMult, 'relic');
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:arc-conductor',
          sourceName: 'Arc Conductor',
          icon: 'lorc/tesla-coil',
          accent: '#4F46E5',
          causeText: `3 bolts → +${arcDmg} damage, ${arcCondCnt} free Bounce & ${2 * arcCondCnt} bolt cards!`,
          badge: `+${arcDmg} · Bounce`,
          damageDelta: arcDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'ricochet',
          sound: 'free',
        });
      }

      const rallyCopies = effectiveWeaponTriggers(run, 'rally-horn', weaponTrigOpts);
      if (rallyCopies > 0) {
        const rallyBranch = getLabWeaponEvoBranch(run, 'rally-horn');
        const rallyLv = getLabWeaponLevel(run, 'rally-horn');
        const addCharge = (rallyBranch === 'A'
          ? atLv(WEAPON_UPGRADES['rally-horn'].evoABoltGrow, rallyLv)
          : atLv(WEAPON_UPGRADES['rally-horn'].boltGrow, rallyLv)) * rallyCopies;
        run.attrs.boltCharge += addCharge;
        boltRefillCount = Math.max(boltRefillCount, 2);
        if (rallyBranch === 'A') freeLasers += atLv(WEAPON_UPGRADES['rally-horn'].evoALasers, rallyLv) * rallyCopies;
        else if (rallyBranch === 'B') freeLasers += atLv(WEAPON_UPGRADES['rally-horn'].evoBLasers, rallyLv) * rallyCopies;
        const rallyDmg = scaleDmg(run.attrs.boltCharge * allBoltDamageMult, 'weapon');
        addWeaponMastery('rally-horn', 1);
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: weaponStepName(run, 'rally-horn'),
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: `3 bolts → +${rallyDmg} damage, and it grows by ${addCharge}!`,
          badge: `+${rallyDmg} · ⚡${run.attrs.boltCharge}`,
          damageDelta: rallyDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'bolts',
          sound: 'drum',
        });
      }

      const coilCopies = effectiveWeaponTriggers(run, 'overvolt-coil', weaponTrigOpts);
      if (coilCopies > 0) {
        const coilBranch = getLabWeaponEvoBranch(run, 'overvolt-coil');
        const coilLv = getLabWeaponLevel(run, 'overvolt-coil');
        const refillCnt = atLv(WEAPON_UPGRADES['overvolt-coil'].refillBolts, coilLv);
        boltRefillCount = Math.max(boltRefillCount, refillCnt);
        if (coilBranch === 'A') {
          const nonBolts = shuffle(deckState.deck.filter(d => d.shape !== 'squiggle'), rng).slice(
            0,
            atLv(WEAPON_UPGRADES['overvolt-coil'].evoADeckBolts, coilLv) * coilCopies
          );
          for (const nb of nonBolts) {
            mutatePermanentDeckCard(nb.id, card => { card.shape = 'squiggle'; });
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
          causeText: `3 bolts → +${teslaDmg} damage & ${refillCnt} new bolt cards!`,
          badge: `+${teslaDmg} · ${refillCnt}⚡`,
          damageDelta: teslaDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'ricochet',
          sound: 'ricochet',
        });
      }
    }

    if (isRainbow) {
      run.attrs.rainbowCount += 1;
      const rayCopies = effectiveWeaponTriggers(run, 'prismatic-ray', weaponTrigOpts);
      if (rayCopies > 0) freeLasers += rayCopies;

      const cs = relicCount(run, 'chroma-supernova');
      if (cs > 0) {
        const shots = ITEM.chromaSupernova.shots * cs;
        if (!pureOpticsLocked) freeBlasts += shots;
        freeLasers += shots;
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:chroma-supernova',
          sourceName: 'Chroma Supernova',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: pureOpticsLocked ? `Rainbow → ${shots} free Lasers!` : `Rainbow → ${shots} free Blasts & ${shots} free Lasers!`,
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
          causeText: `Rainbow → +${c} coins!`,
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
        run.attrs.bonusBlastPct += addPct;
        if (echoAdd > 0) run.attrs.bonusEchoPct += echoAdd;
        if (shotsB > 0) {
          freeLasers += shotsB;
          if (!pureOpticsLocked) freeBlasts += shotsB;
        }
        addWeaponMastery('prism-compass', 1);
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: prismBranch === 'B' ? 'Spectrum Nova' : prismBranch === 'A' ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: prismBranch === 'B'
            ? `All different → +${addPct}% Laser and Blast, ${shotsB} free Lasers & ${shotsB} free Blasts!`
            : prismBranch === 'A'
              ? `All different → +${addPct}% Laser and Blast & +${echoAdd}% Echo all climb!`
              : `All different → +${addPct}% Laser and Blast all climb!`,
          badge: prismBranch === 'B' ? `FREE ${shotsB}🔦+${shotsB}💥!` : `+${addPct}% PERM!`,
          say: prismBranch === 'B' ? 'Lasers + Blasts!' : undefined,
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
      if (us > 0) {
        const gainPct = ITEM.uniqueCatalyst.blastPct * us;
        run.attrs.bonusBlastDmgPct = (run.attrs.bonusBlastDmgPct ?? 0) + gainPct;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-snowball',
          sourceName: 'Unique Catalyst',
          icon: 'delapouite/polar-star',
          accent: '#7C3AED',
          causeText: `All different → +${gainPct}% Blast damage all climb!`,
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
      // Mirror Mint (`twin-mint`): 3 identical cards -> coins, and cards that turn Holo.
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
          causeText: `3 identical cards → +${tmCoins} coins & ${tmHolo} Holo cards!`,
          badge: `+${tmCoins}¢ · Holo!`,
          damageDelta: 0,
          coinsDelta: tmCoins,
          affectedSlots: matchedSlots,
          vfx: 'sparkle',
          highlightAttr: 'clones',
          sound: 'coin',
        });
      }
      // Double Take (`mirror-echo`): 3 identical cards -> +85% damage & fires a free Echo!
      if (mirrorEchoCount > 0) {
        extraEchoesThisSet += mirrorEchoCount;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:mirror-echo',
          sourceName: 'Double Take',
          icon: 'delapouite/gemini',
          accent: '#0E7490',
          causeText: `3 identical cards → +${85 * mirrorEchoCount}% damage & free Echo!`,
          badge: 'Free Echo!',
          say: 'Free Echo!',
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
        causeText: `Used middle spot → +${spotDmg} damage there all climb!`,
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
      if (triggersBlast) freeBlasts += atLv(WEAPON_UPGRADES.snowball.evoABlastCount, snowLv) * snowCopies;
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:snowball',
        sourceName: weaponStepName(run, 'snowball'),
        icon: 'lorc/snowman',
        accent: '#0284C7',
        causeText: `Snowball (${run.attrs.snowballDmg}) → +${snowDmg} damage!`,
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
      if (drumBranch === 'A') {
        fight.tempRicochetBonusPct += atLv(WEAPON_UPGRADES['war-drum'].evoABouncePct, drumLv) * drumCopies;
        for (const ms of matchedSlots) addSlotPower(ms, atLv(WEAPON_UPGRADES['war-drum'].evoASpotPower, drumLv) * drumCopies);
      } else if (drumBranch === 'B') {
        fight.tempCritBonusPct += atLv(WEAPON_UPGRADES['war-drum'].evoBCritPct, drumLv) * drumCopies;
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: weaponStepName(run, 'war-drum'),
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: `${fight.streak} fast Sets in a row → +${drumDmg} damage!`,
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
    if (spCount > 0 && isFastMatch) {
      fight.tempFireBonusPct += 10 * spCount;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/flame-tunnel',
        accent: '#EA580C',
        causeText: `Fast Set → +${10 * spCount}% Fire chance this floor!`,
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

    // Overclock Drum (`tempo-engine`): Sets under 5 seconds -> +2 seconds!
    const tempoCnt = relicCount(run, 'tempo-engine');
    if (tempoCnt > 0 && isFastMatch) {
      const addedMs = addFightClockMs(fight, 2000 * tempoCnt);
      const secGain = Math.round(addedMs / 1000);
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:tempo-engine',
        sourceName: 'Overclock Drum',
        icon: 'delapouite/speedometer',
        accent: '#EA580C',
        causeText: secGain > 0 ? `Fast Set → +${secGain}s!` : 'Fast Set (clock gain cap reached)!',
        badge: secGain > 0 ? `+${secGain}s` : 'CAP',
        ...(secGain > 0 ? { say: `+${secGain}s` } : {}),
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'streak',
        sound: 'time',
      });
    }

    // Amber Detonator (`tar-detonator`): Every 2nd Set -> makes 2 × stacks cards Sticky (stamped post-Phase-E!)
    const tarTrigCnt = relicCount(run, 'tar-detonator');
    if (!isEcho && tarTrigCnt > 0 && fight.matches % 2 === 0) {
      pendingTarDetonatorSticky += 2 * tarTrigCnt;
    }

    // Shields (Fortress Vault & Aegis Ward — respects `glass_vow` no-Shield vow floor!)
    const fm = relicCount(run, 'shield-mint');
    if (!isEcho && !glassVowNoShields && fm > 0 && run.hearts >= run.maxHearts && fight.matches % 2 === 0) {
      const beforeSh = fight.shields;
      fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + fm);
      const gainedSh = fight.shields - beforeSh;
      pushStep({
        kind: 'shield',
        sourceRef: 'relic:shield-mint',
        sourceName: 'Fortress Vault',
        icon: 'lorc/eye-shield',
        accent: '#15803D',
        causeText: `Full hearts → +${gainedSh} Shield!`,
        badge: gainedSh > 0 ? `+${gainedSh} Shield` : 'Shields full',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'shield',
        weaponVoiceId: 'field-stone',
        highlightAttr: 'shields',
        sound: 'shield',
      });
    }

    const aegisCopies = effectiveWeaponTriggers(run, 'aegis-ward', weaponTrigOpts);
    const aegisBranch = getLabWeaponEvoBranch(run, 'aegis-ward');
    const aegisLvMatch = getLabWeaponLevel(run, 'aegis-ward');
    if (!isEcho && !glassVowNoShields && aegisCopies > 0 && aegisBranch === 'A' && fight.matches % 3 === 0) {
      const gainSh = atLv(WEAPON_UPGRADES['aegis-ward'].evoAGainEvery3, aegisLvMatch) * aegisCopies;
      fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + gainSh);
    }
    if (aegisCopies > 0 && fight.shields > 0) {
      const shDmg = scaleDmg(fight.shields * atLv(WEAPON_UPGRADES['aegis-ward'].dmgPerShield, aegisLvMatch) * aegisCopies, 'weapon');
      if (!isEcho && aegisBranch === 'B' && !pureOpticsLocked && fight.matches % 3 === 0) {
        freeBlasts += fight.shields * aegisCopies;
      }
      pushStep({
        kind: 'shield',
        sourceRef: 'weapon:aegis-ward',
        sourceName: weaponStepName(run, 'aegis-ward'),
        icon: 'lorc/checked-shield',
        accent: '#15803D',
        causeText: `${fight.shields} Shields → +${shDmg} damage!`,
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
          causeText: `${fight.connections.length} Links → +${c} Coins!`,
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
    if (hpCount > 0 && run.coins >= LAB_PURSE_COINS_PER_DAMAGE) {
      const rawBonus = Math.floor(run.coins / LAB_PURSE_COINS_PER_DAMAGE) * hpCount;
      const scaledBonus = scaleDmg(rawBonus, 'relic');
      pushStep({
        kind: 'damage',
        sourceRef: 'relic:heavy-purse',
        sourceName: 'Heavy Purse',
        icon: 'delapouite/coins-pile',
        accent: '#CA8A04',
        causeText: `${run.coins} Coins → +${scaledBonus} damage!`,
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
    const orchardReplants: LabOrchardKind[] = [];

    for (const s of matchedSlots) {
      const card = fight.board[s];
      const stickyLeft = card.stickyCharges ?? card.health ?? 1;
      const isStickyCard = stickyLeft > 1 || card.stickyCharges === 1 || Boolean(card.bounty);

      // Double-Dip Sap (reworked from 0.94× DPS trap!): Match a Sticky card -> +45 damage & +10 coins!
      if (sapCount > 0 && isStickyCard) {
        const sapDmg = scaleDmg(150 * sapCount, 'relic');
        const sc = awardCoins(10 * sapCount);
        pushStep({
          kind: 'damage',
          sourceRef: 'relic:double-dip-sap',
          sourceName: 'Double-Dip Sap',
          icon: 'delapouite/swamp',
          accent: '#D97706',
          causeText: `Matched Sticky card → +${sapDmg} damage & +${sc} Coins!`,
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
      if (card.stamps?.includes('oil') && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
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
        if (oilBranch === 'B') {
          const blastCount = atLv(WEAPON_UPGRADES['oil-canister'].evoBBlasts, oilLv) * oilCopies;
          for (let bk = 0; bk < blastCount; bk++) {
            waveQueue.push({
              kind: 'blast',
              originSlot: s,
              overchargeMult: 1,
              hopDepth: 1,
              provenance: 'napalm-drum',
              sourceRefOverride: 'weapon:oil-canister',
              sourceNameOverride: 'Napalm Drum',
            });
          }
        }
      }
      if (card.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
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

      if (stickyLeft > 1 && !isPowderKegDoubleMatch) {
        const nextSticky = stickyLeft - 1;
        fight.board[s] = { ...card, health: nextSticky, stickyCharges: nextSticky };
        crackedStickySlots.add(s);
        if (card.bounty) {
          const pinCopiesChip = Math.max(1, effectiveWeaponTriggers(run, 'pinata', weaponTrigOpts));
          const chipDmg = scaleDmg(15 * pinCopiesChip, 'weapon');
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: 'Piñata',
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
        if (!isEcho && (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0)) {
          const chestBranch = getLabWeaponEvoBranch(run, 'greedy-chest');
          const chestLv = getLabWeaponLevel(run, 'greedy-chest');
          const chestTrigMult = hasLabWeapon(run, 'greedy-chest')
            ? Math.max(1, effectiveWeaponTriggers(run, 'greedy-chest', weaponTrigOpts) / Math.max(1, labWeaponCount(run, 'greedy-chest')))
            : 1;
          const times = (scytheCount > 0 ? ITEM.harvestScythe.times : 1) * chestTrigMult;
          const chestDmg = scaleDmg(Math.round((card.chest ?? 15) * times), 'weapon');
          const chestCoins = awardCoins(Math.round((card.bonusMoney ?? 5) * times));
          addWeaponMastery('greedy-chest', 1);
          if (chestBranch === 'A') {
            const replants = atLv(WEAPON_UPGRADES['greedy-chest'].evoAReplants, chestLv);
            for (let rk = 0; rk < replants; rk++) orchardReplants.push('greedy_chest');
          } else if (chestBranch === 'B' || scytheCount > 0) {
            orchardReplants.push('greedy_chest');
          }
          pushStep({
            kind: 'mark',
            sourceRef: 'weapon:greedy-chest',
            sourceName: chestBranch === 'B' ? "King's Vault" : chestBranch === 'A' ? 'Mimic Vault' : 'Greedy Chest',
            icon: 'skoll/open-treasure-chest',
            accent: '#B45309',
            causeText: `Opened the Chest${times > 1 ? ' with the Harvest Scythe' : ''} → +${chestDmg} damage & +${chestCoins} coins!`,
            badge: `+${chestDmg} · +${chestCoins}¢`,
            damageDelta: chestDmg,
            coinsDelta: chestCoins,
            affectedSlots: [s],
            vfx: 'coin',
            weaponVoiceId: 'greedy-chest',
            highlightAttr: 'coins',
            sound: 'coin',
          });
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
            if (bonsaiBranch === 'A' || scytheCount > 0) orchardReplants.push('bonsai');
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:bonsai-sapling',
              sourceName: weaponStepName(run, 'bonsai-sapling'),
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: `Matched the grown tree${times > 1 ? ' with the Harvest Scythe' : ''} → +${dmgBoost}% damage all climb!`,
              badge: `+${dmgBoost}% CLIMB!`,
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
              sourceName: 'Bonsai Sapling',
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

        if (!isEcho && card.orchardKind === 'piggy_nest') {
          const stacks = card.orchardStacks ?? 0;
          const currentRate = 5 + stacks * 3;
          const times = scytheCount > 0 ? ITEM.harvestScythe.times : 1;
          const smashCoins = awardCoins(Math.round(currentRate * 3 * times));
          if (scytheCount > 0) orchardReplants.push('piggy_nest');
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:piggy-nest',
            sourceName: 'Piggy Nest',
            icon: 'lorc/pig-face',
            accent: '#CA8A04',
            causeText: `Smashed Piggy Nest for triple payout (+${smashCoins} Coins)!`,
            badge: `SMASH +${smashCoins}¢!`,
            damageDelta: 0,
            coinsDelta: smashCoins,
            affectedSlots: [s],
            vfx: 'coin',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        }

        if (!isEcho && card.orchardKind === 'chrysalis') {
          const stacks = card.orchardStacks ?? 0;
          if (stacks >= 3) {
            if (scytheCount > 0) orchardReplants.push('chrysalis');
            pushStep({
              kind: 'prism',
              sourceRef: 'relic:prism-chrysalis',
              sourceName: 'Prism Chrysalis',
              icon: 'lorc/flowers',
              accent: '#7C3AED',
              causeText: 'It was fully grown → triple damage on this Set!',
              badge: 'It opened!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'starburst',
              highlightAttr: 'prism',
              sound: 'rainbow',
            });
          }
        }

        if (!isEcho && (card.orchardKind === 'golden_egg' || card.goldenEgg)) {
          const gooseBranch = getLabWeaponEvoBranch(run, 'golden-goose');
          const gooseLv = getLabWeaponLevel(run, 'golden-goose');
          const gooseCopiesB = Math.max(1, effectiveWeaponTriggers(run, 'golden-goose', weaponTrigOpts));
          fight.goldenEggSlot = null;
          fight.goldenEggCardId = null;
          if (gooseBranch === 'B' || scytheCount > 0) orchardReplants.push('golden_egg');
          if (gooseBranch === 'B' && (card.orchardStacks ?? 0) > 0) {
            const storedRaw = (card.orchardStacks ?? 0) * atLv(WEAPON_UPGRADES['golden-goose'].evoBStoreDmg, gooseLv);
            const times = scytheCount > 0 ? ITEM.harvestScythe.times : 1;
            const releaseDmg = scaleDmg(storedRaw * times * gooseCopiesB, 'weapon');
            pushStep({
              kind: 'luck',
              sourceRef: 'weapon:golden-goose',
              sourceName: 'Golden Motherlode',
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `The Egg let out all it stored → +${releaseDmg} damage!`,
              badge: `MOTHERLODE +${releaseDmg}`,
              damageDelta: releaseDmg,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'starburst',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'rainbow',
            });
          } else {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:golden-goose',
              sourceName: 'Golden Goose',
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

        // Mirror Stamp (`craft-mirror-3` -> `applyMirrorStampCopy`; protected by 40% identical-DNA cap, zero hidden 1/floor cap!)
        if (!isEcho && card.stamps?.includes('mirror') && card.deckCardId) {
          const otherMatched = liveCards.find(oc => oc.id !== card.id && oc.deckCardId && oc.deckCardId !== card.deckCardId);
          if (otherMatched?.deckCardId) {
            const copyRes = applyMirrorStampCopy(deckState.deck, card.deckCardId, otherMatched.deckCardId);
            if (copyRes.copied) {
              fight.mirrorStampUsedThisFloor = true;
              deckState = { ...deckState, deck: copyRes.deck };
              run.deck = copyRes.deck;
              pushStep({
                kind: 'board',
                sourceRef: 'card:copy',
                sourceName: 'Mirror Stamp',
                icon: 'lorc/mirror-mirror',
                accent: '#0E7490',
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

        // Glass Card Manual Shatter via `deckEngine.ts:shatterGlassCard` (50% Wave-0-Only; 15-card floor reforge!)
        if (!isEcho && card.material === 'glass' && rng() < 0.5) {
          shatteredCardIds.add(card.id);
          if (card.deckCardId) {
            const shat = shatterGlassCard(deckState, card.deckCardId);
            deckState = shat.deckState;
            run.deck = deckState.deck;
          }
          pushStep({
            kind: 'board', sourceRef: 'card:glass', sourceName: 'Glass card', icon: 'lorc/shattered-glass', accent: '#0891B2',
            causeText: 'A Glass card broke. It is gone from your deck.', badge: 'It broke!', damageDelta: 0, coinsDelta: 0,
            affectedSlots: matchedSlots, vfx: 'sparkle', highlightAttr: 'board', sound: 'price',
          });
          const kg = relicCount(run, 'kintsugi-gold');
          if (kg > 0) {
            run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 25 * kg;
            pushStep({
              kind: 'holo',
              sourceRef: 'relic:kintsugi-gold',
              sourceName: 'Kintsugi Gold',
              icon: 'lorc/shattered-glass',
              accent: '#CA8A04',
              causeText: `A Glass card broke → +${25 * kg}% damage all climb!`,
              badge: `+${25 * kg}% CLIMB!`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'sparkle',
              highlightAttr: 'holo',
              sound: 'grow',
            });
          }
        }
      }
    }

    // Grow ALL surviving untouched Orchard crops on safe manual Sets (doubled by Miracle Fertilizer!)
    if (!isEcho) {
      for (let i = 0; i < fight.board.length; i++) {
        if (matchedSlots.includes(i) || wave0ClearedSlots.has(i)) continue;
        const card = fight.board[i];
        if (!isSlotOrchard(card)) continue;

        if (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0) {
          const chestBranch = getLabWeaponEvoBranch(run, 'greedy-chest');
          const chestLv = getLabWeaponLevel(run, 'greedy-chest');
          const chestCopies = Math.max(1, effectiveWeaponTriggers(run, 'greedy-chest', weaponTrigOpts));
          const growDmgStep = atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLv) * chestCopies;
          const growCoinStep = atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLv) * chestCopies;
          const evoBDouble = Math.pow(2, fertilizerMult);
          const nextChest = chestBranch === 'B'
            ? (card.chest ?? growDmgStep) * evoBDouble
            : (card.chest ?? growDmgStep) + growDmgStep * fertilizerMult;
          const nextMoney = chestBranch === 'B'
            ? (card.bonusMoney ?? growCoinStep) * evoBDouble
            : (card.bonusMoney ?? growCoinStep) + growCoinStep * fertilizerMult;
          fight.board[i] = { ...card, chest: nextChest, bonusMoney: nextMoney, orchardStacks: (card.orchardStacks ?? 0) + fertilizerMult };
        } else if (card.orchardKind === 'bonsai') {
          fight.board[i] = { ...card, orchardStacks: Math.min(3, (card.orchardStacks ?? 0) + fertilizerMult) };
        } else if (card.orchardKind === 'chrysalis') {
          fight.board[i] = { ...card, orchardStacks: Math.min(3, (card.orchardStacks ?? 0) + fertilizerMult) };
        } else if (card.orchardKind === 'piggy_nest') {
          const stacks = card.orchardStacks ?? 0;
          const payout = awardCoins(5 + stacks * 3);
          fight.board[i] = { ...card, orchardStacks: stacks + fertilizerMult };
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:piggy-nest',
            sourceName: 'Piggy Nest',
            icon: 'lorc/pig-face',
            accent: '#CA8A04',
            causeText: `Protected Piggy Nest paid +${payout} Coins & grew!`,
            badge: `+${payout}¢`,
            damageDelta: 0,
            coinsDelta: payout,
            affectedSlots: [i],
            vfx: 'coin',
            highlightAttr: 'coins',
            sound: 'coin',
          });
        } else if (card.orchardKind === 'golden_egg' || card.goldenEgg) {
          const gooseCopies = effectiveWeaponTriggers(run, 'golden-goose', weaponTrigOpts);
          const gooseBranch = getLabWeaponEvoBranch(run, 'golden-goose');
          const gooseLv = getLabWeaponLevel(run, 'golden-goose');
          const shinePerProc = atLv(WEAPON_UPGRADES['golden-goose'].shineCount, gooseLv);
          fight.board[i] = { ...card, orchardStacks: (card.orchardStacks ?? 0) + fertilizerMult };
          addWeaponMastery('golden-goose', 1);
          const untouched = shuffle(
            Array.from({ length: fight.board.length }, (_, idx) => idx).filter(
              idx => !matchedSlots.includes(idx) && !wave0ClearedSlots.has(idx) && idx !== i
            ),
            rng
          );
          const hatched: number[] = [];
          const shineTotal = Math.max(1, gooseCopies) * shinePerProc * fertilizerMult;
          for (let g = 0; g < shineTotal; g++) {
            const target = untouched[g] ?? untouched[0];
            if (target === undefined) break;
            if (gooseBranch === 'A') {
              fight.board[target] = {
                ...fight.board[target],
                holo: true,
                material: 'gold',
                bonusMoney: (fight.board[target].bonusMoney ?? 0) + 6,
              };
            } else if (rng() < 0.5) {
              fight.board[target] = { ...fight.board[target], holo: true };
            } else {
              fight.board[target] = {
                ...fight.board[target],
                material: 'gold',
                bonusMoney: (fight.board[target].bonusMoney ?? 0) + 5,
              };
            }
            hatched.push(target);
          }
          if (hatched.length > 0) {
            const perEggDmg = gooseBranch === 'A'
              ? atLv(WEAPON_UPGRADES['golden-goose'].evoAEggDmg, gooseLv)
              : atLv(WEAPON_UPGRADES['golden-goose'].eggDmg, gooseLv);
            const gooseDmg = scaleDmg(perEggDmg * Math.max(1, gooseCopies) * fertilizerMult, 'weapon');
            pushStep({
              kind: 'luck',
              sourceRef: 'weapon:golden-goose',
              sourceName: weaponStepName(run, 'golden-goose'),
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `You left the Egg → +${gooseDmg} damage & ${hatched.length} shiny card${hatched.length === 1 ? '' : 's'}!`,
              badge: `HATCH +${gooseDmg}`,
              damageDelta: gooseDmg,
              coinsDelta: 0,
              affectedSlots: hatched,
              vfx: 'coin',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'luck',
            });
          }
        }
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
      const evoBEchoAdd = magBranch === 'B' ? atLv(WEAPON_UPGRADES.magnet.evoBEchoPct, magLv) * matchedMarkedSlots.length * magCopies : 0;
      if (magBranch === 'A') {
        freeLasers += matchedMarkedSlots.length * magCopies;
        forcedLaserColSlot = matchedMarkedSlots[0];
      } else if (magBranch === 'B') {
        bonusEchoPctThisMatch += evoBEchoAdd;
      }
      pushStep({
        kind: 'mark',
        sourceRef: 'weapon:magnet',
        sourceName: magBranch === 'B' ? 'Polar Pull' : magBranch === 'A' ? 'Lodestone Beam' : 'Magnet',
        icon: 'lorc/magnet',
        accent: '#BE123C',
        causeText: `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${mDmg} damage${magBranch === 'B' ? ` & +${evoBEchoAdd}% Echo` : ''}!`,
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
        pendingMarkSpreadCount += 2 * msCnt;
        pushStep({
          kind: 'mark',
          sourceRef: 'relic:mark-spread',
          sourceName: 'Ink Blotter',
          icon: 'lorc/magnet-blast',
          accent: '#BE123C',
          causeText: `Matched a Mark → Marks ${2 * msCnt} more cards!`,
          badge: `+${2 * msCnt} Marks`,
          say: `+${2 * msCnt} Marks`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedMarkedSlots,
          vfx: 'sparkle',
          highlightAttr: 'marks',
          sound: 'stamp',
        });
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
          causeText: `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${bmCoins} coins!`,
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
          causeText: `Matched ${matchedMarkedSlots.length} Marks → +${10 * tsCnt}% damage all climb!`,
          badge: `+${10 * tsCnt}% CLIMB!`,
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
              i => fight.board[i]?.shape === 'squiggle'
            )
          : [];
        const perBolt = Math.max(3, run.attrs.boltCharge) * lrCnt * allBoltDamageMult;
        const lrDmg = boardBolts.length > 0 ? scaleDmg(boardBolts.length * perBolt, 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:lightning-rod',
          sourceName: 'Lightning Rod',
          icon: 'lorc/lightning-helix',
          accent: '#CA8A04',
          causeText: `Matched a Mark → zapped ${boardBolts.length} bolt cards & +${3 * lrCnt} Bolt damage!`,
          badge: lrDmg > 0 ? `ZAP +${lrDmg}` : `+${3 * lrCnt}⚡`,
          ...(lrDmg > 0 ? {} : { say: `+${3 * lrCnt} Bolt` }),
          damageDelta: lrDmg,
          coinsDelta: 0,
          affectedSlots: boardBolts.length > 0 ? boardBolts : matchedMarkedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'ricochet',
        });
      }

      const cbCnt = relicCount(run, 'chain-bounty');
      if (cbCnt > 0 && matchedMarkedSlots.length >= 2) {
        const otherMarks = Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !matchedSlots.includes(i) && !wave0ClearedSlots.has(i) && isLabCardMarked(fight.board[i]) && !isSlotAoEImmune(fight.board[i], false)
        );
        let cbGold = 0;
        for (const om of otherMarks) {
          const res = clearSlotByWave0Secondary(om);
          cbGold += res.gold;
        }
        const cbDmg = otherMarks.length > 0 ? scaleDmg(otherMarks.length * 45 * cbCnt, 'relic') : 0;
        const cbCoins = cbGold > 0 ? awardCoins(cbGold) : 0;
        extraEchoesThisSet += cbCnt;
        pushStep({
          kind: 'mark',
          sourceRef: 'relic:chain-bounty',
          sourceName: 'Mark Detonator',
          icon: 'lorc/target-dummy',
          accent: '#BE123C',
          causeText: `Matched ${matchedMarkedSlots.length} Marks → popped ${otherMarks.length} more Marks & free Echo!`,
          badge: cbDmg > 0 ? `+${cbDmg} · Echo!` : 'Free Echo!',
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
      const linkDmg = scaleDmg(Math.max(1, snapped.extraSlots.length || snapped.snappedEdgeCount) * perLink + linkGlassBonus, 'weapon');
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

      // Live Wire (`web-conductor`): Pop a Link -> +75% damage on that Set (in wholeChainBaseMult) & fires a free Bounce!
      if (relicCount(run, 'web-conductor') > 0) {
        freeRicochets += 1;
        pushStep({
          kind: 'ricochet',
          sourceRef: 'relic:web-conductor',
          sourceName: 'Live Wire',
          icon: 'lorc/cobweb',
          accent: '#0F766E',
          causeText: 'Popped a Link → +75% Set damage & a free Bounce!',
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
      if (vt > 0 && snapped.snappedEdgeCount >= 2) {
        bonusEchoPctThisMatch += ITEM.volatileTethers.echoPct * vt;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:volatile-tethers',
          sourceName: 'Volatile Tethers',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `${snapped.snappedEdgeCount} Links popped → +${ITEM.volatileTethers.echoPct * vt}% Echo chance!`,
          badge: `+${ITEM.volatileTethers.echoPct * vt}% Echo`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: snapped.extraSlots.length > 0 ? snapped.extraSlots : matchedSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'grow',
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
      if (neatBranch === 'A') {
        const spotAdd = atLv(WEAPON_UPGRADES['neat-freak'].evoASpotPower, neatLv) * neatCopies;
        for (const s of matchedSlots) addSlotPower(s, spotAdd);
      }
      addWeaponMastery('neat-freak', 1);
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: weaponStepName(run, 'neat-freak'),
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: `Your 3 cards touch → +${nDmg} damage!`,
        badge: `+${nDmg} damage`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'blast',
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
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: weaponStepName(run, 'mirror-shard'),
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: `Same spot again → +${addAmt} damage there all climb!`,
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
            if (!matchedSlots.includes(s)) {
              const res = clearSlotByWave0Secondary(s);
              bingoGold += res.gold;
            }
            stamped.delete(s);
          }
        }
        const affected = [...allLineSlots];
        tryCollectHiddenChest(affected);
        const totalBingoDmg = scaleDmg(totalBingoRaw, 'relic');
        const bingoCoins = bingoGold > 0 ? awardCoins(bingoGold) : 0;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:bingo-card',
          sourceName: 'Bingo Card',
          icon: 'delapouite/bingo',
          accent: '#EA580C',
          causeText: `BINGO #${fight.bingoCount}! Blasted line for +${totalBingoDmg} damage!`,
          badge: `BINGO! +${totalBingoDmg}${bingoCoins > 0 ? ` · +${bingoCoins}¢` : ''}`,
          damageDelta: totalBingoDmg,
          coinsDelta: bingoCoins,
          affectedSlots: affected,
          vfx: 'explosion',
          weaponVoiceId: 'bingo-card',
          highlightAttr: 'blast',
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
        const strikeBase = atLv(WEAPON_UPGRADES['bowling-ball'].line3Dmg, bowlLv) * (bowlBranch === 'B' ? atLv(WEAPON_UPGRADES['bowling-ball'].evoBClearMult, bowlLv) : 1);
        const strikeDmg = scaleDmg(Math.round(strikeBase * bowlCopies), 'weapon');
        const strikeCoins = strikeGold > 0 ? awardCoins(strikeGold) : 0;
        addWeaponMastery('bowling-ball', 1);
        pushStep({
          kind: 'laser',
          sourceRef: 'weapon:bowling-ball',
          sourceName: bowlBranch === 'B' ? 'Turkey Strike' : bowlBranch === 'A' ? 'Waxed Lanes' : 'Bowling Ball',
          icon: 'delapouite/bowling-strike',
          accent: '#B91C1C',
          causeText: `3-in-a-line STRIKE → +${strikeDmg} damage!`,
          badge: `STRIKE! +${strikeDmg}${strikeCoins > 0 ? ` · +${strikeCoins}¢` : ''}`,
          damageDelta: strikeDmg,
          coinsDelta: strikeCoins,
          affectedSlots: line,
          vfx: 'explosion',
          weaponVoiceId: 'bowling-ball',
          highlightAttr: 'laser',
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
            causeText: `Bowled ${bowlLine.length} cards in line for +${bowlDmg} damage!`,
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
        if (pwrAdd > 0) for (const ts of trapped) {
          fight.board[ts] = { ...fight.board[ts], bonusPoints: (fight.board[ts].bonusPoints ?? 0) + pwrAdd };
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
          causeText: `Lassoed ${trapped.length} cards → +${lassoDmg} damage!`,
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
        if (mc.isWild) continue;
        // Prefer explicit `twinOf` clones first, then active-trait twins (capped to 1 incidental pop on 2T)
        let foundIdx = fight.board.findIndex(
          (bc, idx) =>
            !matchedSet.has(idx) &&
            !wave0ClearedSlots.has(idx) &&
            !poppedTwins.includes(idx) &&
            !isSlotAoEImmune(bc, false) &&
            !bc.isWild &&
            (bc.twinOf === mc.id || mc.twinOf === bc.id)
        );
        if (foundIdx < 0 && (!is2tBoard || incidental2tPops < 1)) {
          foundIdx = fight.board.findIndex(
            (bc, idx) =>
              !matchedSet.has(idx) &&
              !wave0ClearedSlots.has(idx) &&
              !poppedTwins.includes(idx) &&
              !isSlotAoEImmune(bc, false) &&
              !bc.isWild &&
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
        if (twinBranch === 'A') {
          bonusEchoPctThisMatch += atLv(WEAPON_UPGRADES['twin-seed'].evoAEchoPct, twinLv) * poppedTwins.length * twinCopies;
        }
        pushStep({
          kind: 'echo',
          sourceRef: 'weapon:twin-seed',
          sourceName: weaponStepName(run, 'twin-seed'),
          icon: 'delapouite/gemini',
          accent: '#0D9488',
          causeText: `Popped ${poppedTwins.length} Twin${poppedTwins.length === 1 ? '' : 's'} for +${twinDmg} damage!`,
          badge: `TWIN +${twinDmg}${twinCoins > 0 ? ` · +${twinCoins}¢` : ''}`,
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
        freeBlasts += hf;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:holo-fuse',
          sourceName: 'Holo Fuse',
          icon: 'lorc/comet-spark',
          accent: '#0369A1',
          causeText: `Matched a Holo card → ${hf} free Blast!`,
          badge: 'Free Blast!',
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
          causeText: `Matched a Holo card → +${c} coins!`,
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

    // Hydraulic Press / Scrap Press (Trash Compactor Evo A: Board Wipe every 3rd or 2nd Set at Lv 4–5!)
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
      const oilSlot = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !isSlotOrchard(fight.board[i]) &&
            fight.board[i].material !== 'steel' &&
            !isCardUnmatchable(fight.board[i])
        ),
        rng
      )[0];
      if (oilSlot !== undefined) {
        fight.board[oilSlot] = { ...fight.board[oilSlot], stamps: [...new Set([...(fight.board[oilSlot].stamps ?? []), 'oil' as const])] };
        if (!fight.oiledSlots?.includes(oilSlot)) fight.oiledSlots = [...(fight.oiledSlots ?? []), oilSlot];
      }
    }
    if (relicCount(run, 'union-chain-crater') > 0 && !executedUnionsThisSet.has('union-chain-crater')) {
      executedUnionsThisSet.add('union-chain-crater');
      const mSlot = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !isSlotOrchard(fight.board[i]) &&
            fight.board[i].material !== 'steel' &&
            !isCardUnmatchable(fight.board[i]) &&
            !fight.board[i].stamps?.includes('powder')
        ),
        rng
      )[0];
      if (mSlot !== undefined) {
        fight.board[mSlot] = { ...fight.board[mSlot], stamps: [...(fight.board[mSlot].stamps ?? []), 'powder'] };
      }
    }
    if (!isEcho && relicCount(run, 'union-gilded-dragon') > 0 && !executedUnionsThisSet.has('union-gilded-dragon')) {
      executedUnionsThisSet.add('union-gilded-dragon');
      const picks = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !isSlotOrchard(fight.board[i]) &&
            !isCardUnmatchable(fight.board[i])
        ),
        rng
      ).slice(0, 2);
      for (const p of picks) fight.board[p] = { ...fight.board[p], holo: true };
      const dragonDmg = scaleDmg(35, 'relic');
      pushStep({
        kind: 'luck',
        sourceRef: 'relic:union-gilded-dragon',
        sourceName: 'Gilded Dragon',
        icon: 'delapouite/golden-egg',
        accent: '#CA8A04',
        causeText: `+${dragonDmg} damage & 2 cards turn Holo!`,
        badge: `DRAGON +${dragonDmg}`,
        damageDelta: dragonDmg,
        coinsDelta: 0,
        affectedSlots: picks.length > 0 ? picks : matchedSlots,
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
      const anchor = liveCards[2] ?? liveCards[0];
      const targets = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !isSlotOrchard(fight.board[i]) &&
            fight.board[i].material !== 'steel' &&
            !isCardUnmatchable(fight.board[i])
        ),
        rng
      ).slice(0, 2);
      for (const ts of targets) {
        fight.board[ts] = { ...fight.board[ts], shape: anchor.shape, color: anchor.color, number: anchor.number, shading: anchor.shading };
      }
      const tkDmg = scaleDmg(36, 'relic');
      pushStep({
        kind: 'echo',
        sourceRef: 'relic:union-twin-kaleidoscope',
        sourceName: 'Twin Kaleidoscope',
        icon: 'delapouite/gemini',
        accent: '#0E7490',
        causeText: `Twin Kaleidoscope mirrored 2 cards & burst for +${tkDmg} damage!`,
        badge: `TWIN +${tkDmg}`,
        damageDelta: tkDmg,
        coinsDelta: 0,
        affectedSlots: targets.length > 0 ? targets : matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'clones',
        sound: 'echo',
      });
    }
    if (allBolts && relicCount(run, 'union-arc-pinball') > 0 && !executedUnionsThisSet.has('union-arc-pinball')) {
      executedUnionsThisSet.add('union-arc-pinball');
      boltRefillCount = Math.max(boltRefillCount, 3);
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
    if (!isEcho && fight.matches % 2 === 0 && relicCount(run, 'union-avalanche-peak') > 0 && !executedUnionsThisSet.has('union-avalanche-peak')) {
      executedUnionsThisSet.add('union-avalanche-peak');
      run.attrs.bonusBaseDmg = (run.attrs.bonusBaseDmg ?? 0) + 8;
      if (!pureOpticsLocked) {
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
      pushStep({
        kind: 'blast',
        sourceRef: 'relic:union-avalanche-peak',
        sourceName: 'Avalanche Peak',
        icon: 'lorc/snowing',
        accent: '#0284C7',
        causeText: 'Every 2nd Set → +8 damage all climb & free Blast!',
        badge: '+8 climb',
        say: '+8 climb + Blast',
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
      const added = weaveLabLinks(1, true);
      const spDmg = snapped.snappedEdgeCount > 0 ? scaleDmg(20 * snapped.snappedEdgeCount, 'relic') : 0;
      if (added.length > 0 || spDmg > 0) {
        pushStep({
          kind: 'pinata',
          sourceRef: 'relic:union-streamer-pinata',
          sourceName: 'Streamer Piñata',
          icon: 'delapouite/pinata',
          accent: '#DB2777',
          causeText: spDmg > 0 ? `Popped Links → +${spDmg} damage!` : '1 more Link!',
          badge: spDmg > 0 ? `+${spDmg}` : '+1 Link',
          damageDelta: spDmg,
          coinsDelta: 0,
          affectedSlots: added.length > 0 ? added : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'links',
          sound: 'link',
        });
      }
    }
    if (relicCount(run, 'union-sonic-boom') > 0) {
      if (isFastMatch) bonusEchoPctThisMatch += 20;
      if (isEcho) {
        const msAdded = addFightClockMs(fight, 2000);
        if (msAdded > 0) {
          pushStep({
            kind: 'echo',
            sourceRef: 'relic:union-sonic-boom',
            sourceName: 'Sonic Boom',
            icon: 'lorc/sonic-boom',
            accent: '#7C3AED',
            causeText: 'Sonic Boom Echo added +2s to the clock!',
            badge: '+2 seconds',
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
      const row = rowSlotsOf(matchedSlots[0], fight.board.length);
      deferredMuralRows.push({ row, color: liveCards[0].color });
      for (const rs of row) addSlotPower(rs, 4);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:union-mural-master',
        sourceName: 'Mural Master',
        icon: 'delapouite/palette',
        accent: '#C026D3',
        causeText: 'Painted the whole row & +4 damage on it!',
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
      pushStep({
        kind: 'mark',
        sourceRef: 'relic:union-bounty-corral',
        sourceName: 'Bounty Corral',
        icon: 'delapouite/lasso',
        accent: '#BE123C',
        causeText: bcDmg > 0 ? `Matched a Mark → +${bcDmg} damage & 2 more Marks!` : 'Marked 2 more cards!',
        badge: bcDmg > 0 ? `+${bcDmg}` : '+2 Marks',
        damageDelta: bcDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'marks',
        sound: 'anvil',
      });
    }
    if (matchedMarkedSlots.length > 0 && relicCount(run, 'union-deadeye-scope') > 0 && !executedUnionsThisSet.has('union-deadeye-scope')) {
      executedUnionsThisSet.add('union-deadeye-scope');
      for (const s of matchedSlots) addSlotPower(s, 5);
      const dsDmg = scaleDmg(30 * matchedMarkedSlots.length, 'relic');
      pushStep({
        kind: 'crit',
        sourceRef: 'relic:union-deadeye-scope',
        sourceName: 'Deadeye Scope',
        icon: 'skoll/bullseye',
        accent: '#D97706',
        causeText: `Matched a Mark → +${dsDmg} damage & +5 on your 3 spots!`,
        badge: `DEADEYE +${dsDmg}`,
        damageDelta: dsDmg,
        coinsDelta: 0,
        isCrit: true,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'laser',
      });
    }
    if (relicCount(run, 'union-ironwood-grove') > 0 && !executedUnionsThisSet.has('union-ironwood-grove')) {
      const reused = matchedSlots.some(s => fight.lastMatchedSlots.includes(s));
      if (reused) {
        executedUnionsThisSet.add('union-ironwood-grove');
        for (const s of matchedSlots) addSlotPower(s, 8);
        const bonsaiGoalUnion = getLabWeaponEvoBranch(run, 'bonsai-sapling') === 'A' ? 2 : 3;
        const chestLvUnion = getLabWeaponLevel(run, 'greedy-chest');
        for (let i = 0; i < fight.board.length; i++) {
          const bc = fight.board[i];
          if (bc.orchardKind === 'bonsai') {
            fight.board[i] = { ...bc, orchardStacks: Math.min(bonsaiGoalUnion, (bc.orchardStacks ?? 0) + 1) };
          } else if (bc.orchardKind === 'chrysalis') {
            fight.board[i] = { ...bc, orchardStacks: Math.min(3, (bc.orchardStacks ?? 0) + 1) };
          } else if (bc.orchardKind === 'greedy_chest' || (bc.chest ?? 0) > 0) {
            fight.board[i] = {
              ...bc,
              chest: (bc.chest ?? 68) + atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLvUnion),
              bonusMoney: (bc.bonusMoney ?? 6) + atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLvUnion),
              orchardStacks: (bc.orchardStacks ?? 0) + 1,
            };
          } else if (bc.orchardKind === 'piggy_nest' || bc.orchardKind === 'golden_egg') {
            fight.board[i] = { ...bc, orchardStacks: (bc.orchardStacks ?? 0) + 1 };
          }
        }
        pushStep({
          kind: 'slot_power',
          sourceRef: 'relic:union-ironwood-grove',
          sourceName: 'Ironwood Grove',
          icon: 'lorc/sprout',
          accent: '#15803D',
          causeText: 'Same spot again → +8 on your 3 spots & growing cards grew!',
          badge: 'Spots +8',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'anvil',
          highlightAttr: 'slot_power',
          sound: 'grow',
        });
      }
    }
    if (allBolts && relicCount(run, 'union-storm-beam') > 0 && !executedUnionsThisSet.has('union-storm-beam')) {
      executedUnionsThisSet.add('union-storm-beam');
      boltRefillCount = Math.max(boltRefillCount, 3);
      waveQueue.push(
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: 'relic:union-storm-beam', sourceNameOverride: 'Storm Beam' },
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: true, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: 'relic:union-storm-beam', sourceNameOverride: 'Storm Beam' }
      );
    }
    if (relicCount(run, 'union-twin-joker') > 0 && !executedUnionsThisSet.has('union-twin-joker')) {
      executedUnionsThisSet.add('union-twin-joker');
      const tjRaw = anyWildsInMatch > 0 ? 52 : 28;
      const tjDmg = scaleDmg(tjRaw, 'relic');
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-twin-joker',
        sourceName: 'Twin Joker',
        icon: 'delapouite/card-joker',
        accent: '#6D28D9',
        causeText: anyWildsInMatch > 0 ? `Wild card → +${tjDmg} damage!` : `+${tjDmg} damage!`,
        badge: `JOKER +${tjDmg}`,
        damageDelta: tjDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'board',
        sound: 'rainbow',
      });
    }
    if (isEcho && relicCount(run, 'union-mirage-chorus') > 0) {
      const mcDmg = scaleDmg(45, 'relic');
      fight.tempEchoBonusPct += 10;
      pushStep({
        kind: 'echo',
        sourceRef: 'relic:union-mirage-chorus',
        sourceName: 'Mirage Chorus',
        icon: 'lorc/echo-ripples',
        accent: '#0E7490',
        causeText: `Mirage Chorus amplified Echo for +${mcDmg} damage & +10% Echo this floor!`,
        badge: `MIRAGE +${mcDmg}`,
        damageDelta: mcDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'echo',
        sound: 'echo',
      });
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
        causeText: `Your Shields → +${addP} damage on your 3 spots!`,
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
      const added = weaveLabLinks(2, true);
      const wgDmg = scaleDmg(24, 'relic');
      pushStep({
        kind: 'link',
        sourceRef: 'relic:union-woven-grid',
        sourceName: 'Woven Grid',
        icon: 'lorc/linked-rings',
        accent: '#0891B2',
        causeText: `Your 3 cards touch → +${wgDmg} damage & 2 more Links!`,
        badge: `WOVEN +${wgDmg}`,
        damageDelta: wgDmg,
        coinsDelta: 0,
        affectedSlots: added.length > 0 ? added : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'links',
        sound: 'link',
      });
    }
    if (isAllUnique && relicCount(run, 'union-zenith-prism') > 0 && !executedUnionsThisSet.has('union-zenith-prism')) {
      executedUnionsThisSet.add('union-zenith-prism');
      run.attrs.bonusLaserPct += 15;
      waveQueue.push(
        { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-zenith-prism', sourceRefOverride: 'relic:union-zenith-prism', sourceNameOverride: 'Zenith Prism' }
      );
    }
    if (!isEcho && relicCount(run, 'union-gilded-canvas') > 0 && !executedUnionsThisSet.has('union-gilded-canvas')) {
      executedUnionsThisSet.add('union-gilded-canvas');
      const painted = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i =>
            !matchedSlots.includes(i) &&
            !wave0ClearedSlots.has(i) &&
            !isSlotOrchard(fight.board[i]) &&
            !isCardUnmatchable(fight.board[i]) &&
            fight.board[i].material !== 'steel'
        ),
        rng
      ).slice(0, 3);
      for (let k = 0; k < painted.length; k++) {
        const s = painted[k];
        fight.board[s] = {
          ...fight.board[s],
          color: liveCards[0].color,
          ...(k < 2 ? { material: 'gold' as const, bonusMoney: (fight.board[s].bonusMoney ?? 0) + 6 } : {}),
        };
      }
      const canvasDmg = scaleDmg(30, 'relic');
      pushStep({
        kind: 'board',
        sourceRef: 'relic:union-gilded-canvas',
        sourceName: 'Gilded Canvas',
        icon: 'delapouite/paint-roller',
        accent: '#CA8A04',
        causeText: `Gilded Canvas dealt +${canvasDmg}, painted ${painted.length} & gilded 2!`,
        badge: `+${canvasDmg} · 2 Gold!`,
        damageDelta: canvasDmg,
        coinsDelta: 0,
        affectedSlots: painted.length > 0 ? painted : matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'coins',
        sound: 'holo',
      });
    }
    if (matchedMarkedSlots.length > 0 && t.shapeActive && relicCount(run, 'union-storm-magnet') > 0 && !executedUnionsThisSet.has('union-storm-magnet')) {
      executedUnionsThisSet.add('union-storm-magnet');
      const boardBolts = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => fight.board[i]?.shape === 'squiggle'
      );
      const smDmg = boardBolts.length > 0 ? scaleDmg(boardBolts.length * Math.max(5, run.attrs.boltCharge) * allBoltDamageMult, 'relic') : 0;
      boltRefillCount = Math.max(boltRefillCount, 2);
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:union-storm-magnet',
        sourceName: 'Storm Magnet',
        icon: 'lorc/lightning-branches',
        accent: '#CA8A04',
        causeText: `Matched a Mark → zapped ${boardBolts.length} bolt cards & brings back 2 bolts!`,
        badge: smDmg > 0 ? `STORM +${smDmg}` : '+2 Bolts',
        say: smDmg > 0 ? undefined : '+2 Bolts',
        damageDelta: smDmg,
        coinsDelta: 0,
        affectedSlots: boardBolts.length > 0 ? boardBolts : matchedMarkedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'ricochet',
      });
    }
    if (allBolts && relicCount(run, 'union-voltaic-tether') > 0 && !executedUnionsThisSet.has('union-voltaic-tether')) {
      executedUnionsThisSet.add('union-voltaic-tether');
      const added = weaveLabLinks(3, true);
      run.attrs.boltCharge += 6;
      pushStep({
        kind: 'bolt',
        sourceRef: 'relic:union-voltaic-tether',
        sourceName: 'Voltaic Tether',
        icon: 'lorc/tesla-coil',
        accent: '#0F766E',
        causeText: '3 bolts → linked 3 cards & +6 Bolt damage all climb!',
        badge: '+3 Links',
        say: '+3 Links +6 Bolt',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: added.length > 0 ? added : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'bolts',
        sound: 'link',
      });
    }
    if (snapped.snappedEdgeCount > 0 && relicCount(run, 'union-pinball-tether') > 0 && !executedUnionsThisSet.has('union-pinball-tether')) {
      executedUnionsThisSet.add('union-pinball-tether');
      freeRicochets += 1;
      const added = weaveLabLinks(2, true);
      pushStep({
        kind: 'ricochet',
        sourceRef: 'relic:union-pinball-tether',
        sourceName: 'Pinball Tether',
        icon: 'lorc/chained-arrow-heads',
        accent: '#4F46E5',
        causeText: 'Popped a Link → free Bounce & 2 more Links!',
        badge: '+2 Links',
        say: 'Bounce +2 Links',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: added.length > 0 ? added : matchedSlots,
        vfx: 'zap',
        highlightAttr: 'ricochet',
        sound: 'free',
      });
    }
    if (relicCount(run, 'union-crushed-bulwark') > 0 && !executedUnionsThisSet.has('union-crushed-bulwark')) {
      executedUnionsThisSet.add('union-crushed-bulwark');
      if (!isEcho && !glassVowNoShields && fight.matches % 3 === 0) {
        fight.shields = Math.min(LAB_MAX_SHIELDS, fight.shields + 1);
      }
      if (fight.shields > 0) {
        const cbDmg = scaleDmg(35 * fight.shields, 'relic');
        pushStep({
          kind: 'shield',
          sourceRef: 'relic:union-crushed-bulwark',
          sourceName: 'Iron Press',
          icon: 'lorc/checked-shield',
          accent: '#334155',
          causeText: `${fight.shields} Shields → +${cbDmg} Iron Press damage!`,
          badge: `PRESS +${cbDmg}`,
          damageDelta: cbDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'shield',
          highlightAttr: 'shields',
          sound: 'shield',
        });
      }
    }

    // ── Enqueue Primary Sequential Fresh-Refill Waves into FIFO `waveQueue`! ─
    const statsPreStream = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

    // 1. LASERS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge; damped entropy!)
    const laserStream = resolveSeqProcCount(statsPreStream.laserPct + bonusLaserPctThisMatch, freeLasers, rng, { fight, channel: 'laser' });
    for (let w = 0; w < laserStream.waves; w++) {
      waveQueue.push({
        kind: 'laser',
        originSlot: w === 0 && forcedLaserColSlot !== null ? forcedLaserColSlot : matchedSlots[w % matchedSlots.length],
        forcedCol: w === 0 && forcedLaserColSlot !== null,
        overchargeMult: laserStream.overchargeMult,
        hopDepth: 0,
        provenance: 'primary-laser',
      });
    }

    // 2. BOUNCES / RICOCHETS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge; damped entropy!)
    const bounceStream = resolveSeqProcCount(statsPreStream.ricochetPct + bonusRicochetPctThisMatch, freeRicochets, rng, { fight, channel: 'ricochet' });
    for (let w = 0; w < bounceStream.waves; w++) {
      waveQueue.push({
        kind: 'bounce',
        originSlot: matchedSlots[w % matchedSlots.length],
        overchargeMult: bounceStream.overchargeMult,
        hopDepth: 0,
        provenance: 'primary-bounce',
      });
    }

    // 3. BLASTS (No Math.min(3)! Disabled only if Pure Optics Rig is held; damped entropy!)
    if (!pureOpticsLocked) {
      if (allCircles) freeBlasts += effectiveWeaponTriggers(run, 'blast-powder', weaponTrigOpts);
      const blastStream = resolveSeqProcCount(statsPreStream.blastPct + bonusBlastPctThisMatch, freeBlasts, rng, { fight, channel: 'blast' });
      for (let w = 0; w < blastStream.waves; w++) {
        waveQueue.push({
          kind: 'blast',
          originSlot: matchedSlots[w % matchedSlots.length],
          overchargeMult: blastStream.overchargeMult,
          hopDepth: 0,
          provenance: 'primary-blast',
        });
      }
    }

    // 4. FIRES (No Math.min(2)! Disabled only if Pure Optics Rig is held; damped entropy!)
    if (!pureOpticsLocked) {
      if (allOrange) bonusFires += effectiveWeaponTriggers(run, 'flint-spark', weaponTrigOpts);
      const fireStream = resolveSeqProcCount(statsPreStream.firePct, bonusFires, rng, { fight, channel: 'fire' });
      for (let w = 0; w < fireStream.waves; w++) {
        waveQueue.push({
          kind: 'fire',
          originSlot: matchedSlots[w % matchedSlots.length],
          overchargeMult: fireStream.overchargeMult,
          hopDepth: 0,
          provenance: 'primary-fire',
        });
      }
    }

    // ── Execute Micro-Refill #0 BEFORE Phase B so Wave #1 slices fresh cards! ─
    if (wave0ClearedSlots.size > 0) {
      microRefillsUsed += 1;
      refillClearedSlots(wave0ClearedSlots, { isWave0: true, allowGravityStep: true });
    }

    // Apply deferred post-Wave-0 Mural rows so NOTHING ever writes onto discarded slots (`#18 D4/D5`)!
    for (const mr of deferredMuralRows) {
      for (const rs of mr.row) {
        if (fight.board[rs] && !isSlotOrchard(fight.board[rs]) && fight.board[rs].material !== 'steel' && !fight.board[rs].isWild) {
          fight.board[rs] = { ...fight.board[rs], color: mr.color };
        }
      }
    }

    // Bounce Corgi's Golden Ball AFTER Wave 0 clear/refill so Wave 0 AoE/Link/Twin can NEVER erase it & it never lands on locked/frozen/steel!
    if (pendingCorgiBallBounce) {
      pendingCorgiBallBounce = false;
      const openBall = pickGoldenBallSlot(
        fight.board,
        fight.activeAttributes,
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && !fight.board[i].isGoldenBall
        ),
        rng
      );
      if (openBall !== undefined) {
        fight.board[openBall] = { ...fight.board[openBall], isGoldenBall: true };
        fight.goldenBallSlot = openBall;
        fight.goldenBallCardId = fight.board[openBall].id;
      }
    }

    // Replant any Harvest Scythe / Mimic Vault / Ancient Orchard sprouts onto clean non-Orchard slots!
    const chestCopiesReplant = Math.max(1, labWeaponCount(run, 'greedy-chest'));
    const chestLvReplant = getLabWeaponLevel(run, 'greedy-chest');
    for (const kind of orchardReplants) {
      const slot = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i])
        ),
        rng
      )[0];
      if (slot !== undefined) {
        if (kind === 'greedy_chest') {
          fight.board[slot] = {
            ...fight.board[slot],
            orchardKind: 'greedy_chest',
            orchardStacks: 0,
            chest: atLv(WEAPON_UPGRADES['greedy-chest'].growDmg, chestLvReplant) * chestCopiesReplant,
            bonusMoney: (fight.board[slot].bonusMoney ?? 0) + atLv(WEAPON_UPGRADES['greedy-chest'].growCoins, chestLvReplant) * chestCopiesReplant,
          };
        } else if (kind === 'golden_egg') {
          fight.board[slot] = { ...fight.board[slot], goldenEgg: true, orchardKind: 'golden_egg', orchardStacks: 0 };
          fight.goldenEggSlot = slot;
          fight.goldenEggCardId = fight.board[slot].id;
        } else {
          fight.board[slot] = { ...fight.board[slot], orchardKind: kind, orchardStacks: 0 };
        }
      }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE B: SEQUENTIAL FRESH-REFILL FIFO WAVE STREAM (Bugs B3, B7, C1-C8 FIXED!)
    // ══════════════════════════════════════════════════════════════════════════

    let waveCounter = 0;
    const MAX_TOTAL_WAVES_PER_SET = 64;
    const overflowUnclearedSlots = new Set<number>();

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
        if (!c || triggeredCardIdsThisSet.has(c.id)) continue;
        const hasOil = !popOpts?.skipOil && Boolean(c.stamps?.includes('oil'));
        const hasPowder = Boolean(c.stamps?.includes('powder'));
        const hasPrism = Boolean(c.stamps?.includes('prism'));
        if (!hasOil && !hasPowder && !hasPrism) continue;

        let popped = false;
        if (hasOil && !pureOpticsLocked) {
          popped = true;
          waveQueue.push({
            kind: 'fire',
            originSlot: s,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'pop-oil',
            hitOil: true,
            sourceRefOverride: 'card:oil',
            sourceNameOverride: 'Oil Slick Ignition!',
          });
        }
        // Mine-to-Mine chaining is gated strictly to Proximity Mine Evo A (`Minefield Grid`) or `union-chain-crater`!
        const mineChainsAllowed =
          (hasLabWeapon(run, 'proximity-mine') && getLabWeaponEvoBranch(run, 'proximity-mine') === 'A') ||
          hasChainCraterUnion;
        if (hasPowder && !pureOpticsLocked && (wave.kind !== 'blast' || mineChainsAllowed)) {
          popped = true;
          const ownsMine = hasLabWeapon(run, 'proximity-mine');
          const mineLvChain = ownsMine ? getLabWeaponLevel(run, 'proximity-mine') : 1;
          const mineBranchChain = ownsMine ? getLabWeaponEvoBranch(run, 'proximity-mine') : null;
          if (ownsMine) addWeaponMastery('proximity-mine', 1);
          const chainMult = ownsMine
            ? mineBranchChain === 'B'
              ? 1 + atLv(WEAPON_UPGRADES['proximity-mine'].evoBMineBonusPct, mineLvChain) / 100
              : 1 + atLv(WEAPON_UPGRADES['proximity-mine'].mineBonusPct, mineLvChain) / 100
            : 0.85;
          waveQueue.push({
            kind: 'blast',
            originSlot: s,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'mine-chain',
            crater8: true,
            bonusDmgMult: chainMult,
            sourceRefOverride: ownsMine ? 'weapon:proximity-mine' : 'card:mine',
            sourceNameOverride: ownsMine ? weaponStepName(run, 'proximity-mine') : 'Chain Mine Crater',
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
            sourceNameOverride: 'Prism Splitter!',
          });
        }
        if (popped) {
          triggeredCardIdsThisSet.add(c.id);
        }
      }
    };

    const payForSmeltedSteel = (steelSlots: number[], hammers: number) => {
      const steelCards = steelSlots.length;
      if (steelCards <= 0 || hammers <= 0) return;
      for (const s of steelSlots) {
        const c = fight.board[s];
        if (!c) continue;
        shatteredCardIds.add(c.id);
        if (c.deckCardId) {
          const shat = shatterGlassCard(deckState, c.deckCardId);
          deckState = shat.deckState;
          run.deck = deckState.deck;
        }
      }
      const shDmg = scaleDmg(ITEM.smeltHammer.damage * steelCards * hammers, 'relic');
      const shCoins = awardCoins(ITEM.smeltHammer.coins * steelCards * hammers);
      pushStep({
        kind: 'blast',
        sourceRef: 'relic:smelt-hammer',
        sourceName: 'Smelt Hammer',
        icon: 'lorc/anvil-impact',
        accent: '#EA580C',
        causeText: `Blasted ${steelCards} Steel card${steelCards === 1 ? '' : 's'} → +${shDmg} damage, +${shCoins} coins & destroyed from deck!`,
        badge: `SMELT +${shDmg} · +${shCoins}¢`,
        damageDelta: shDmg,
        coinsDelta: shCoins,
        affectedSlots: steelSlots,
        vfx: 'starburst',
        highlightAttr: 'coins',
        sound: 'blast',
      });
    };

    /** Items that make a Laser, Bounce, Blast or Fire stronger or weaker are told on the first one of the Set. */
    const helpersTold = new Set<'laser' | 'bounce' | 'blast' | 'fire'>();
    const tellHelpers = (kind: 'laser' | 'bounce' | 'blast' | 'fire', by: string, base: number, parts: readonly StoryPart[], crit: { isCrit: boolean; isSuperCrit: boolean; mult: number }) => {
      if (helpersTold.has(kind) || !parts.some(p => (p.add ?? 0) > 0 || Math.abs((p.mult ?? 1) - 1) > 0.001)) return undefined;
      helpersTold.add(kind);
      return { tell: { base, parts: crit.isCrit ? [...parts, { ref: by, mult: crit.mult, say: crit.isSuperCrit ? 'SUPER CRIT' : 'CRIT' }] : [...parts] } };
    };

    while (waveQueue.length > 0 && waveCounter < MAX_TOTAL_WAVES_PER_SET && currentTargetHpBefore - totalDamage > 0) {
      const wave = waveQueue.shift()!;
      if (wave.hopDepth > LAB_MAX_WAVE_HOP_DEPTH) continue;
      if (pureOpticsLocked && (wave.kind === 'blast' || wave.kind === 'fire')) continue;
      waveCounter += 1;
      const liveStats = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

      if (wave.kind === 'laser') {
        const rayBranch = hasLabWeapon(run, 'prismatic-ray') ? getLabWeaponEvoBranch(run, 'prismatic-ray') : null;
        const origin = wave.fromMirrorSplitter
          ? Math.max(0, Math.min(fight.board.length - 1, wave.originSlot))
          : chooseTargetOrigin(wave.originSlot, s => isMirrorSplitterCard(fight.board[s]));
        let candidateSlots: number[];
        if (wave.forcedCol) {
          candidateSlots = colSlotsOf(origin, fight.board.length);
        } else if (rayBranch === 'B') {
          // Focus Beam: slices strongest row for double damage!
          let bestRow = 0;
          let bestPow = -1;
          const rows = Math.ceil(fight.board.length / LAB_GRID_COLS);
          for (let r = 0; r < rows; r++) {
            const rs = rowSlotsOf(r * LAB_GRID_COLS, fight.board.length);
            const p = rs.reduce((acc, idx) => acc + (fight.slotPower[idx] ?? 0), 0);
            if (p > bestPow) { bestPow = p; bestRow = r; }
          }
          candidateSlots = rowSlotsOf(bestRow * LAB_GRID_COLS, fight.board.length);
        } else if (rayBranch === 'A') {
          // Prism Lattice: slices row AND column!
          candidateSlots = [...new Set([...rowSlotsOf(origin, fight.board.length), ...colSlotsOf(origin, fight.board.length)])];
        } else {
          candidateSlots = rowSlotsOf(origin, fight.board.length);
        }

        // Mirror Splitter refraction (Lv 1..5 upgraded!)
        let mirrorMult = 1;
        const hitMirrorSlot = candidateSlots.find(s => isMirrorSplitterCard(fight.board[s]));
        if (hitMirrorSlot !== undefined && hasLabWeapon(run, 'mirror-splitter')) {
          const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
          const msLv = getLabWeaponLevel(run, 'mirror-splitter');
          if (!wave.fromMirrorSplitter) {
            mirrorMult = msBranch === 'B'
              ? atLv(WEAPON_UPGRADES['mirror-splitter'].evoBLaserMult, msLv)
              : 1 + atLv(WEAPON_UPGRADES['mirror-splitter'].laserBonusPct, msLv) / 100;
          }
          const perp = wave.forcedCol
            ? rowSlotsOf(hitMirrorSlot, fight.board.length)
            : colSlotsOf(hitMirrorSlot, fight.board.length);
          const bothWays = msBranch === 'A'
            ? [...rowSlotsOf(hitMirrorSlot, fight.board.length), ...colSlotsOf(hitMirrorSlot, fight.board.length)]
            : perp;
          candidateSlots = [...new Set([...candidateSlots, ...bothWays])];
          addWeaponMastery('mirror-splitter', 1);
          if (msBranch === 'B' && !wave.fromMirrorSplitter && candidateSlots.length > 0) {
            const holoCount = atLv(WEAPON_UPGRADES['mirror-splitter'].evoBHoloCount, msLv);
            const holoTargets = candidateSlots.filter(s => !isSlotOrchard(fight.board[s])).slice(0, holoCount);
            for (const hs of holoTargets) {
              if (fight.board[hs]) fight.board[hs] = { ...fight.board[hs], holo: true };
            }
          }
        }

        // Filter Universal Orchard Immunity!
        const slicedSlots = candidateSlots.filter(s => !isSlotAoEImmune(fight.board[s], false));
        recordAoEHitSlots(candidateSlots);
        tryCollectHiddenChest(candidateSlots);

        // Nova Cannon Relic: Laser blows up adjacent cards (acyclic cap: 3 per Set!)
        if (hasNovaCannonUnion && !pureOpticsLocked && novaCannonProcsThisSet < 3 && wave.provenance !== 'union-nova-cannon') {
          novaCannonProcsThisSet += 1;
          waveQueue.push({
            kind: 'blast',
            originSlot: origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'union-nova-cannon',
            sourceRefOverride: 'relic:union-nova-cannon',
            sourceNameOverride: 'Nova Cannon Blast',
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
            sourceNameOverride: 'Solar Refinery Inferno',
          });
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const rayEvoBMult = rayBranch === 'B' ? atLv(WEAPON_UPGRADES['prismatic-ray'].evoBLaserMult, getLabWeaponLevel(run, 'prismatic-ray')) : 1;
        const basePerTile = 13 * rayEvoBMult * liveStats.laserDamageMult * mirrorMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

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

        const laserOwnerRef = wave.sourceRefOverride ?? giverOf('laser', fight.lasersThisFight, run, fight, id => hasLabWeapon(run, id));

        pushStep({
          kind: 'laser',
          sourceRef: laserOwnerRef,
          sourceName: wave.sourceNameOverride ?? (mirrorMult > 1 ? 'Bent Laser!' : wave.overchargeMult > 1 ? `Mega Laser ×${wave.overchargeMult.toFixed(1)}` : hasLabWeapon(run, 'prismatic-ray') ? weaponStepName(run, 'prismatic-ray') : 'Laser'),
          icon: 'lorc/laser-blast',
          accent: '#0284C7',
          causeText: `Zapped ${slicedSlots.length} card${slicedSlots.length === 1 ? '' : 's'}${mirrorMult > 1 ? ' off a Mirror' : ''}!`,
          badge: `${laserCrit.isSuperCrit ? '×3 ' : laserCrit.isCrit ? 'CRIT ' : ''}LASER +${laserCrit.dmg}`,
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
        }, tellHelpers('laser', laserOwnerRef, preCritDmg / liveStats.laserDamageMult, liveStats.laserParts, laserCrit));

        if (laserCrit.isCrit) triggerOnCritPayoffs(slicedSlots, wave.hopDepth + 1);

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
            causeText: `Laser → +${c} coins!`,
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
            for (const s of toClear) overflowUnclearedSlots.add(s);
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

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const kineticMult = 1 + (run.attrs.bonusRicochetDmgPct ?? 0) / 100;
        const ricPrismMult = relicCount(run, 'ricochet-prism') > 0 ? 2 : 1;
        const chaosEvoBMult = chaosBranch === 'B' ? atLv(WEAPON_UPGRADES['chaos-shard'].evoBBounceMult, chaosLv) : 1;
        const perBounceBase = 14 * chaosEvoBMult * kineticMult * ricPrismMult * liveStats.bounceDamageMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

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
        if (chaosBranch === 'A' && bounceSlots.length > 0) {
          const holoWant = atLv(WEAPON_UPGRADES['chaos-shard'].evoAHoloCount, chaosLv);
          const surviving = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !toClear.has(i) && !fight.board[i].holo),
            rng
          ).slice(0, holoWant);
          for (const hs of surviving) fight.board[hs] = { ...fight.board[hs], holo: true };
        }
        enqueuePopOffStampsForWave(bounceSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const ricCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.ricochetsThisFight += 1;
        run.stats.totalRicochets += 1;
        addWeaponMastery('chaos-shard', bounceSlots.length);

        /** How many of these cards the Super Ball added. */
        const moreBounces = Math.max(0, Math.min(superBallExtra, bounceSlots.length - 1));
        const bounceOwnerRef = wave.sourceRefOverride ?? giverOf('bounce', fight.ricochetsThisFight, run, fight, id => hasLabWeapon(run, id));
        const bounceBaseNoMult = preCritDmg / liveStats.bounceDamageMult;
        const bounceStoryParts: StoryPart[] = [
          ...(moreBounces > 0
            ? [{ ref: 'relic:super-ball', add: (bounceBaseNoMult * moreBounces) / Math.max(1, bounceSlots.length), say: `+${moreBounces} cards` }]
            : []),
          ...liveStats.bounceParts,
        ];

        pushStep({
          kind: 'ricochet',
          sourceRef: bounceOwnerRef,
          sourceName: wave.sourceNameOverride ?? (superBallExtra > 0 ? 'Super Ball Bounce' : hasLabWeapon(run, 'chaos-shard') ? weaponStepName(run, 'chaos-shard') : 'Bounce'),
          icon: 'lorc/bouncing-sword',
          accent: '#4F46E5',
          causeText: `Bounced on ${bounceSlots.length} card${bounceSlots.length === 1 ? '' : 's'}!`,
          badge: `${ricCrit.isSuperCrit ? '×3 ' : ricCrit.isCrit ? 'CRIT ' : ''}BOUNCE ×${bounceSlots.length} +${ricCrit.dmg}`,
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
        }, tellHelpers('bounce', bounceOwnerRef, bounceBaseNoMult * (1 - moreBounces / Math.max(1, bounceSlots.length)), bounceStoryParts, ricCrit));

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
            causeText: `Bounce → +${ITEM.pinballBumper.bouncePct * kcCnt}% Bounce damage all climb & +${kcCoins} coins!`,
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

        // Pinball Bombs (every 4 Bounce hits -> free fresh-card Blast!)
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
            for (const s of toClear) overflowUnclearedSlots.add(s);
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
          : chooseTargetOrigin(wave.originSlot, s => Boolean(fight.board[s]?.stamps?.includes('powder')));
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
          rawTargets = nbs.length >= 2 ? shuffle(nbs, rng).slice(0, 3) : nbs;
        }
        // Smelt Hammer: a Blast breaks Steel cards too.
        const smeltCount = relicCount(run, 'smelt-hammer');
        const smeltable = (s: number) => smeltCount > 0 && fight.board[s]?.material === 'steel' && !isSlotAoEImmune(fight.board[s], true);
        const blastedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false) || smeltable(s));
        const smeltedSteelSlots = blastedSlots.filter(smeltable);
        recordAoEHitSlots(rawTargets);
        totalBlastsThisSet += 1;
        tryCollectHiddenChest(rawTargets);

        // Chain Crater Relic: Blasts detonate every armed Mine on the board!
        if (hasChainCraterUnion && !wave.crater8 && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
          const ownsMineCC = hasLabWeapon(run, 'proximity-mine');
          const ccMineLv = ownsMineCC ? getLabWeaponLevel(run, 'proximity-mine') : 1;
          const ccMineBranch = ownsMineCC ? getLabWeaponEvoBranch(run, 'proximity-mine') : null;
          const ccMineMult = ownsMineCC
            ? ccMineBranch === 'B'
              ? 1 + atLv(WEAPON_UPGRADES['proximity-mine'].evoBMineBonusPct, ccMineLv) / 100
              : 1 + atLv(WEAPON_UPGRADES['proximity-mine'].mineBonusPct, ccMineLv) / 100
            : 0.85;
          for (let mi = 0; mi < fight.board.length; mi++) {
            const mc = fight.board[mi];
            if (mc?.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(mc.id)) {
              triggeredCardIdsThisSet.add(mc.id);
              waveQueue.push({
                kind: 'blast',
                originSlot: mi,
                overchargeMult: 1,
                hopDepth: wave.hopDepth + 1,
                provenance: 'union-chain-crater',
                crater8: true,
                bonusDmgMult: ccMineMult,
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

        for (const s of blastedSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          tileRaw += basePerCard * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          if (wave.crater8 && hasLabWeapon(run, 'proximity-mine') && getLabWeaponEvoBranch(run, 'proximity-mine') === 'B') {
            addSlotPower(s, atLv(WEAPON_UPGRADES['proximity-mine'].evoBSpotPower, getLabWeaponLevel(run, 'proximity-mine')) * Math.max(1, effectivePassiveWeaponCount(run, 'proximity-mine')));
          }
          if ((c.stickyCharges ?? c.health ?? 1) > 1) {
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

        const blastOwnerRef = wave.sourceRefOverride ?? giverOf('blast', fight.blastsThisFight, run, fight, id => hasLabWeapon(run, id));

        pushStep({
          kind: 'blast',
          sourceRef: blastOwnerRef,
          sourceName: wave.sourceNameOverride ?? (wave.crater8 ? 'Mine Crater!' : hasLabWeapon(run, 'blast-powder') ? weaponStepName(run, 'blast-powder') : 'Blast'),
          icon: 'lorc/bright-explosion',
          accent: '#EA580C',
          causeText: `Blasted ${blastedSlots.length} card${blastedSlots.length === 1 ? '' : 's'}!`,
          badge: `${blastCrit.isSuperCrit ? '×3 ' : blastCrit.isCrit ? 'CRIT ' : ''}BLAST +${blastCrit.dmg}`,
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
        }, tellHelpers('blast', blastOwnerRef, preCritDmg / liveStats.blastDamageMult, liveStats.blastParts, blastCrit));

        if (blastCrit.isCrit) triggerOnCritPayoffs(blastedSlots, wave.hopDepth + 1);

        if (smeltedSteelSlots.length > 0) payForSmeltedSteel(smeltedSteelSlots, smeltCount);

        // Confetti Keg (`relic:union-confetti-keg`): Every Blast -> +40 damage on every Blast & makes 1 card Sticky!
        if (hasConfettiKegUnion) {
          const kegDmg = scaleDmg(40, 'relic');
          const stickTarget = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !toClear.has(i) &&
                !isSlotOrchard(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isCardUnmatchable(fight.board[i]) &&
                (fight.board[i].stickyCharges ?? 0) === 0
            ),
            rng
          )[0];
          if (stickTarget !== undefined) {
            const hits = 2 + sapCount;
            fight.board[stickTarget] = { ...fight.board[stickTarget], stickyCharges: hits, health: hits };
          }
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:union-confetti-keg',
            sourceName: 'Confetti Keg',
            icon: 'lorc/bright-explosion',
            accent: '#DB2777',
            causeText: `Blast → +${kegDmg} damage & 1 Sticky card!`,
            badge: `+${kegDmg} · Sticky`,
            damageDelta: kegDmg,
            coinsDelta: 0,
            affectedSlots: stickTarget !== undefined ? [stickTarget] : blastedSlots,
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

        // Shrapnel Loom (Bug M3 FIXED: deleted Math.min(1) cap!)
        const sl = relicCount(run, 'shrapnel-loom');
        if (sl > 0) {
          fight.blastedCardsCarry += blastedSlots.length;
          const newLinks = Math.floor(fight.blastedCardsCarry / ITEM.shrapnelLoom.cards) * sl;
          fight.blastedCardsCarry = fight.blastedCardsCarry % ITEM.shrapnelLoom.cards;
          if (newLinks > 0) {
            const addedSlots = weaveLabLinks(newLinks, getLabWeaponEvoBranch(run, 'link-stone') === 'A');
            if (addedSlots.length > 0) {
              pushStep({
                kind: 'link',
                sourceRef: 'relic:shrapnel-loom',
                sourceName: 'Shrapnel Loom',
                icon: 'lorc/chained-arrow-heads',
                accent: '#0F766E',
                causeText: `${ITEM.shrapnelLoom.cards} cards blasted → ${newLinks} new Link${newLinks === 1 ? '' : 's'}!`,
                badge: `+${newLinks} Link${newLinks === 1 ? '' : 's'}`,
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

        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) overflowUnclearedSlots.add(s);
          }
        }
      } else if (wave.kind === 'fire') {
        totalFiresTriggeredThisSet += 1;
        totalFiresForEnemyCtx += 1;
        const eternalBoardFire = relicCount(run, 'eternal-flame') > 0 && (priorFiresInFight + totalFiresTriggeredThisSet) % 4 === 0;
        const flintBranch = hasLabWeapon(run, 'flint-spark') ? getLabWeaponEvoBranch(run, 'flint-spark') : null;
        // Anchor Oil-match / pop-oil Fire directly on its origin slot (preserves row-burn even after Wave 0 clears crafted Oil card!)
        const pinnedOilOrigin = Boolean(wave.hitOil) || wave.provenance === 'oil-match' || wave.provenance === 'pop-oil' || wave.provenance === 'mirror-oil';
        const origin = pinnedOilOrigin
          ? Math.max(0, Math.min(fight.board.length - 1, wave.originSlot))
          : chooseTargetOrigin(wave.originSlot, s => Boolean(fight.board[s]?.stamps?.includes('oil') || fight.oiledSlots?.includes(s)));

        const hitOil = Boolean(wave.hitOil || fight.board[origin]?.stamps?.includes('oil') || fight.oiledSlots?.includes(origin));
        let rawTargets: number[];
        if (wave.wholeBoard || eternalBoardFire) {
          rawTargets = Array.from({ length: fight.board.length }, (_, i) => i);
        } else if (hitOil) {
          // Oil Slick ignites whole row AND chains to every other Oil Slick on the board!
          const oilAll = new Set<number>(rowSlotsOf(origin, fight.board.length));
          for (let i = 0; i < fight.board.length; i++) {
            if (fight.board[i]?.stamps?.includes('oil') || fight.oiledSlots?.includes(i)) {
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
          rawTargets = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, cardsPerFire);
        }

        const burnedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false));
        recordAoEHitSlots(rawTargets);
        tryCollectHiddenChest(rawTargets);

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        // Oil Canister Lv 1..5 mult on Oil Fire (skip double-dip when `oil-match` already carries `bonusDmgMult`!)
        let oilCanisterMult = 1;
        if (hitOil && hasLabWeapon(run, 'oil-canister') && wave.provenance !== 'oil-match') {
          const oilLvFire = getLabWeaponLevel(run, 'oil-canister');
          const oilBrFire = getLabWeaponEvoBranch(run, 'oil-canister');
          oilCanisterMult = oilBrFire === 'B'
            ? atLv(WEAPON_UPGRADES['oil-canister'].evoBOilMult, oilLvFire)
            : 1 + atLv(WEAPON_UPGRADES['oil-canister'].oilFireBonusPct, oilLvFire) / 100;
        }
        const flintEvoBMult = flintBranch === 'B' ? atLv(WEAPON_UPGRADES['flint-spark'].evoBFireMult, getLabWeaponLevel(run, 'flint-spark')) : 1;
        const basePerBurn = 10 * flintEvoBMult * liveStats.fireDamageMult * (wave.bonusDmgMult ?? 1) * oilCanisterMult * wave.overchargeMult;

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
        // Dragon Forge Relic: every Fire adds +4 Spot Power on burned spots & +4 coins!
        if (hasDragonForgeUnion && burnedSlots.length > 0) {
          for (const s of burnedSlots) addSlotPower(s, 4);
          const dfCoins = awardCoins(4);
          pushStep({
            kind: 'slot_power',
            sourceRef: 'relic:union-dragon-forge',
            sourceName: 'Dragon Forge',
            icon: 'lorc/anvil-impact',
            accent: '#DC2626',
            causeText: `Fire → +4 on burned spots & +${dfCoins} coins!`,
            badge: `Spots +4 · +${dfCoins}¢`,
            damageDelta: 0,
            coinsDelta: dfCoins,
            affectedSlots: burnedSlots,
            vfx: 'anvil',
            highlightAttr: 'slot_power',
            sound: 'grow',
          });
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

        const fireOwnerRef = wave.sourceRefOverride ?? (eternalBoardFire ? 'relic:eternal-flame' : giverOf('fire', totalFiresForEnemyCtx, run, fight, id => hasLabWeapon(run, id)));

        pushStep({
          kind: 'fire',
          sourceRef: fireOwnerRef,
          sourceName: wave.sourceNameOverride ?? (eternalBoardFire ? 'Eternal Flame!' : hitOil ? 'Oil Wildfire!' : hasLabWeapon(run, 'flint-spark') ? weaponStepName(run, 'flint-spark') : 'Wildfire'),
          icon: 'lorc/fireball',
          accent: '#DC2626',
          causeText: eternalBoardFire
            ? '4th Fire → the whole board burns!'
            : `Burned ${burnedSlots.length} card${burnedSlots.length === 1 ? '' : 's'}!`,
          badge: `${burnCrit.isSuperCrit ? '×3 ' : burnCrit.isCrit ? 'CRIT ' : ''}FIRE +${burnCrit.dmg}`,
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
        }, tellHelpers('fire', fireOwnerRef, preCritDmg / liveStats.fireDamageMult, liveStats.fireParts, burnCrit));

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
            causeText: `Fire → +${c} coins!`,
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

        // Smelter's Echo (Bug B11 FIXED: tracked independently on `attrs.smeltersEchoPct` with ZERO global lockout!)
        const se = relicCount(run, 'smelters-echo');
        if (se > 0) {
          fight.burnedCardsCarry += burnedSlots.length;
          const stepsGained = Math.floor(fight.burnedCardsCarry / 10) * se;
          fight.burnedCardsCarry = fight.burnedCardsCarry % 10;
          if (stepsGained > 0) {
            const added = stepsGained * 5;
            run.attrs.smeltersEchoPct = (run.attrs.smeltersEchoPct ?? 0) + added;
            pushStep({
              kind: 'echo',
              sourceRef: 'relic:smelters-echo',
              sourceName: "Smelter's Echo",
              icon: 'lorc/flame-spin',
              accent: '#9333EA',
              causeText: `Burned 10 cards → +${added}% Echo all climb!`,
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
            for (const s of toClear) overflowUnclearedSlots.add(s);
          }
        }
      } else if (wave.kind === 'wipe') {
        // Board Wipe (`#18 B2/B5/F4a` FIXED): settles Piñata/Sticky, Glass ×2, Gold shimmer, Pop-Off stamps, oiledSlots & Co-op crystalDmg `/ partySize`!
        totalWipesThisSet += 1;
        const wipeable = Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotAoEImmune(fight.board[i], true));
        recordAoEHitSlots(wipeable);
        tryCollectHiddenChest(wipeable);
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
          if (c.material === 'steel') smeltedSteelSlots.push(s);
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
        pushStep({
          kind: 'blast',
          sourceRef: wave.sourceRefOverride ?? 'board',
          sourceName: wave.sourceNameOverride ?? 'Board Wipe',
          icon: 'lorc/gear-hammer',
          accent: '#475569',
          causeText: `Board Wipe cleared ${wipeable.length} cards!`,
          badge: `WIPE +${wipeDmg}${wipeCoins > 0 ? ` · +${wipeCoins}¢` : ''}`,
          damageDelta: wipeDmg,
          coinsDelta: wipeCoins,
          waveIndex: waveCounter,
          affectedSlots: wipeable,
          vfx: 'explosion',
          weaponVoiceId: 'trash-compactor',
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

        if (smeltedSteelSlots.length > 0 && smeltCount > 0) payForSmeltedSteel(smeltedSteelSlots, smeltCount);

        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear);
          } else {
            for (const s of toClear) overflowUnclearedSlots.add(s);
          }
        }
      }
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE C: POST-STREAM BOARD SETTLEMENT, MONEY CANNON, CLARITY, RE-SEEDING
    // ══════════════════════════════════════════════════════════════════════════

    if (overflowUnclearedSlots.size > 0) {
      refillClearedSlots(overflowUnclearedSlots);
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
    const mcCount = relicCount(run, 'money-cannon');
    if (coinsThisSet > 0 && mcCount > 0) {
      const totalC = (fight.moneyCannonCarry ?? 0) + coinsThisSet;
      const chunks = Math.floor(totalC / ITEM.moneyCannon.coins);
      fight.moneyCannonCarry = totalC % ITEM.moneyCannon.coins;
      if (chunks > 0) {
        const cannonDmg = scaleDmg(chunks * ITEM.moneyCannon.damage * mcCount, 'relic');
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:money-cannon',
          sourceName: 'Money Cannon',
          icon: 'delapouite/gold-stack',
          accent: '#B45309',
          causeText: `${chunks * ITEM.moneyCannon.coins} coins earned → +${cannonDmg} Money Cannon damage!`,
          badge: `+${cannonDmg} CANNON`,
          damageDelta: cannonDmg,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }
    }

    // Post-refill board manipulators (World Brush, Clone Mirror, Paint Roller, Clarity Lens!)
    if (!isEcho) {
      const allNonOrchard = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel'
      );
      const anchor = liveCards[2] ?? liveCards[0];

      // World Brush (Lv 1..5 upgraded — up to 100% chance at Lv 5!)
      const brushCopies = effectiveWeaponTriggers(run, 'world-brush', weaponTrigOpts);
      if (brushCopies > 0 && allNonOrchard.length > 0) {
        const brushBranch = getLabWeaponEvoBranch(run, 'world-brush');
        const brushLv = getLabWeaponLevel(run, 'world-brush');
        const rawChancePct = brushBranch === 'B'
          ? atLv(WEAPON_UPGRADES['world-brush'].evoBChancePct, brushLv)
          : brushBranch === 'A'
            ? atLv(WEAPON_UPGRADES['world-brush'].evoAChancePct, brushLv)
            : atLv(WEAPON_UPGRADES['world-brush'].chancePct, brushLv);
        const chance = Math.min(1, (rawChancePct / 100) * brushCopies);
        if (rng() < chance) {
          for (const s of allNonOrchard) {
            if (fight.board[s].isWild) continue;
            fight.board[s] = {
              ...fight.board[s],
              ...(colorActive ? { color: anchor.color } : {}),
            };
          }
          let brushBurst = 0;
          if (brushBranch === 'A') {
            const holoCnt = atLv(WEAPON_UPGRADES['world-brush'].evoAHoloCount, brushLv) * brushCopies;
            for (const hs of shuffle(allNonOrchard, rng).slice(0, holoCnt)) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
            }
            brushBurst = scaleDmg(rawBaseCore * (atLv(WEAPON_UPGRADES['world-brush'].evoADmgPct, brushLv) / 100) * brushCopies, 'weapon');
          } else if (brushBranch === 'B') {
            const goldCnt = atLv(WEAPON_UPGRADES['world-brush'].evoBGoldCount, brushLv) * brushCopies;
            for (const gs of shuffle(allNonOrchard, rng).slice(0, goldCnt)) {
              fight.board[gs] = { ...fight.board[gs], material: 'gold', bonusMoney: (fight.board[gs].bonusMoney ?? 0) + 4 };
            }
            brushBurst = scaleDmg(rawBaseCore * (atLv(WEAPON_UPGRADES['world-brush'].evoBDmgPct, brushLv) / 100) * brushCopies, 'weapon');
          } else {
            brushBurst = scaleDmg(rawBaseCore * (atLv(WEAPON_UPGRADES['world-brush'].paintDmgPct, brushLv) / 100) * brushCopies, 'weapon');
          }
          addWeaponMastery('world-brush', 1);
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:world-brush',
            sourceName: weaponStepName(run, 'world-brush'),
            icon: 'delapouite/palette',
            accent: '#C026D3',
            causeText: brushBranch === 'B'
              ? `World Shift → Gold cards & +${brushBurst} damage!`
              : `Painted the whole board & +${brushBurst} damage!`,
            badge: brushBurst > 0 ? `+${brushBurst}` : 'New colors!',
            damageDelta: brushBurst,
            coinsDelta: 0,
            affectedSlots: allNonOrchard,
            vfx: 'starburst',
            weaponVoiceId: 'paint-roller',
            highlightAttr: 'board',
            sound: 'rainbow',
          });
        }
      }

      // Clone Mirror (Lv 1..5 upgraded!)
      const cloneCopies = effectiveWeaponTriggers(run, 'clone-mirror', weaponTrigOpts);
      if (cloneCopies > 0 && allNonOrchard.length > 0) {
        const cloneBranch = getLabWeaponEvoBranch(run, 'clone-mirror');
        const cloneLv = getLabWeaponLevel(run, 'clone-mirror');
        const perCount = cloneBranch === 'A'
          ? atLv(WEAPON_UPGRADES['clone-mirror'].evoACopies, cloneLv)
          : atLv(WEAPON_UPGRADES['clone-mirror'].copies, cloneLv);
        const perBonus = cloneBranch === 'A'
          ? atLv(WEAPON_UPGRADES['clone-mirror'].evoACopyDmg, cloneLv)
          : atLv(WEAPON_UPGRADES['clone-mirror'].copyDmg, cloneLv);
        const count = Math.min(allNonOrchard.length, perCount * cloneCopies);
        const targets = shuffle(allNonOrchard, rng).slice(0, count);
        for (const s of targets) {
          if (fight.board[s].isWild) continue;
          fight.board[s] = {
            ...fight.board[s],
            shape: anchor.shape,
            color: anchor.color,
            number: anchor.number,
            shading: anchor.shading,
            bonusPoints: (fight.board[s].bonusPoints ?? 0) + perBonus,
            ...(cloneBranch === 'A' ? { holo: true } : {}),
          };
        }
        if (cloneBranch === 'B' && t.isAllSameEverything) {
          const holoWantB = atLv(WEAPON_UPGRADES['clone-mirror'].evoBHoloCount, cloneLv) * cloneCopies;
          for (const hs of targets.slice(0, holoWantB)) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
        }
        addWeaponMastery('clone-mirror', 1);
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:clone-mirror',
          sourceName: weaponStepName(run, 'clone-mirror'),
          icon: 'lorc/twin-shell',
          accent: '#0E7490',
          causeText: `Cloned your last card onto ${targets.length} spots!`,
          badge: `${targets.length} cop${targets.length === 1 ? 'y' : 'ies'}!`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: cloneBranch === 'A' ? 'starburst' : 'sparkle',
          weaponVoiceId: 'twin-seed',
          highlightAttr: 'clones',
          sound: 'holo',
        });
      }

      // Paint Roller (Lv 1..5 upgraded!)
      const paintCopies = effectiveWeaponTriggers(run, 'paint-roller', weaponTrigOpts);
      if (paintCopies > 0 && colorActive) {
        const paintBranch = getLabWeaponEvoBranch(run, 'paint-roller');
        const paintLv = getLabWeaponLevel(run, 'paint-roller');
        const splashColor = liveCards[0].color;
        const paintCount = paintBranch === 'A'
          ? atLv(WEAPON_UPGRADES['paint-roller'].evoAPaintCount, paintLv)
          : atLv(WEAPON_UPGRADES['paint-roller'].paintCount, paintLv);
        const holoCountA = atLv(WEAPON_UPGRADES['paint-roller'].evoAHoloCount, paintLv);
        const powerAdd = (paintBranch === 'A'
          ? atLv(WEAPON_UPGRADES['paint-roller'].evoAPaintDmg, paintLv)
          : atLv(WEAPON_UPGRADES['paint-roller'].paintDmg, paintLv)) * paintCopies;
        const targets = shuffle(
          [...new Set(matchedSlots.flatMap(s => neighborsOf(s, fight.board.length)))].filter(
            s => !isSlotOrchard(fight.board[s]) && fight.board[s].material !== 'steel'
          ),
          rng
        ).slice(0, paintCount);
        for (let ti = 0; ti < targets.length; ti++) {
          const pt = targets[ti];
          const makeHolo = (paintBranch === 'A' && ti < holoCountA) || (paintBranch === 'B' && allSameColor && ti < paintCount);
          fight.board[pt] = {
            ...fight.board[pt],
            color: splashColor,
            bonusPoints: (fight.board[pt].bonusPoints ?? 0) + powerAdd,
            ...(makeHolo ? { holo: true } : {}),
          };
        }
        if (targets.length > 0) {
          const colorName = splashColor === 'red' ? 'Orange' : splashColor === 'green' ? 'Blue' : 'Purple';
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:paint-roller',
            sourceName: weaponStepName(run, 'paint-roller'),
            icon: 'delapouite/paint-roller',
            accent: '#C026D3',
            causeText: `Painted ${targets.length} card${targets.length === 1 ? '' : 's'} ${colorName} (+${powerAdd} damage each)!`,
            badge: `Painted ${targets.length}`,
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

      // Clarity Lens (Bug B12 FIXED: filters out `hero.requiredTrait` AND keeps `baseAttributes.length` for trait multiplier!)
      if (fight.clarityMatchesLeft > 0) {
        fight.clarityMatchesLeft -= 1;
        if (fight.clarityMatchesLeft === 0) {
          fight.simplifiedTrait = null;
          fight.activeAttributes = [...fight.baseAttributes];
        }
      }
      if (ownedGearCount(run, 'clarity-lens') > 0 && fight.matches % 3 === 0) {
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
            icon: 'lorc/sheikah-eye',
            accent: '#0284C7',
            causeText: `Eased ${traitToDrop} for 2 Sets while keeping your full ${fight.baseAttributes.length}-trait multiplier!`,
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

    if (hasLabWeapon(run, 'neat-freak')) {
      fight.board = sortBoardNeatFreak(fight.board);
    }
    // Tiered Deck-Safe Solvency & Trait Projection Gate before Echoes!
    fight.deckState = deckState;
    finalizeLabBoardState(fight, run, rng);
    deckState = fight.deckState!;

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
      fight.prevMatchColors = liveCards.map(c => c.color);
      fight.prevMatchShapes = liveCards.map(c => c.shape);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE D: BOUNDED LINEAR ECHO CHAIN (Each Set/Echo rolls once for next Echo up to maxEchoDepth:
    //          max 2 base / max 3 Chain Reaction — honors "Echoes can Echo 1 more time" with ZERO exponential tree!)
    // ══════════════════════════════════════════════════════════════════════════
    if (!isEcho && depth === 0 && currentTargetHpBefore - totalDamage > 0) {
      const maxEchoDepth = Math.min(
        LAB_ABSOLUTE_MAX_ECHO_DEPTH,
        LAB_MAX_ECHO_DEPTH + (relicCount(run, 'chain-reaction') > 0 ? 1 : 0)
      );
      let echoesFired = 0;
      while (echoesFired < maxEchoDepth && currentTargetHpBefore - totalDamage > 0) {
        const effEchoPct =
          computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins }).echoPct +
          bonusEchoPctThisMatch;
        const overflowEchoMult =
          effEchoPct > maxEchoDepth * 100
            ? 1 + Math.min(0.5, (effEchoPct - maxEchoDepth * 100) / 400)
            : 1;
        const guaranteedExtra = echoesFired < extraEchoesThisSet;
        if (!guaranteedExtra) {
          const rolledNext = rollMultiProcCount(effEchoPct, rng, 1, { fight, channel: 'echo' });
          if (rolledNext <= 0) break;
        }
        const sets = findValidLabSets(fight.board, fight.activeAttributes, { avoidOrchard: true, limit: 1 });
        const fallback = sets.length > 0 ? sets : findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 });
        if (fallback.length === 0) break;
        echoesFired += 1;
        fight.echoesThisFight += 1;
        run.stats.totalEchoes += 1;
        executeSingleSet(fallback[0], echoesFired, overflowEchoMult);
      }

      // ════════════════════════════════════════════════════════════════════════
      // PHASE E: POST-ECHO BOARD-SPAWNER REPLENISHMENT & CORGI BALL CONSERVATION
      // (`#18 D1`/`A1`/`A3`/`B7`/`D3` FIXED: runs ONCE after all Echoes finish!)
      // ════════════════════════════════════════════════════════════════════════
      if (squadBehindFloor + Math.max(0, currentTargetHpBefore - totalDamage) > 0) {
        // Stack Magnet + Crossbow Sight target marks additively (Lv 1..5 upgraded!)
        const wantMagnetRep = hasLabWeapon(run, 'magnet')
          ? atLv(getLabWeaponEvoBranch(run, 'magnet') === 'A' ? WEAPON_UPGRADES.magnet.evoAMarks : WEAPON_UPGRADES.magnet.marks, getLabWeaponLevel(run, 'magnet')) *
            Math.max(1, effectivePassiveWeaponCount(run, 'magnet'))
          : 0;
        const wantXbowRep = hasLabWeapon(run, 'crossbow-sight')
          ? atLv(getLabWeaponEvoBranch(run, 'crossbow-sight') === 'A' ? WEAPON_UPGRADES['crossbow-sight'].evoAMarks : WEAPON_UPGRADES['crossbow-sight'].marks, getLabWeaponLevel(run, 'crossbow-sight')) *
            Math.max(1, effectivePassiveWeaponCount(run, 'crossbow-sight'))
          : 0;
        const totalWantTargetMarks = Math.min(fight.board.length, wantMagnetRep + wantXbowRep);
        if (totalWantTargetMarks > 0) {
          const liveTargetMarks = fight.board.filter(c => Boolean(c.marked || c.magnet)).length;
          if (liveTargetMarks < totalWantTargetMarks) {
            stampFreshMarks(fight.board, Math.min(fight.board.length, totalWantTargetMarks - liveTargetMarks), rng);
          }
        }

        if (hasLabWeapon(run, 'pinata')) {
          const pinCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'pinata'));
          const pinLvRep = getLabWeaponLevel(run, 'pinata');
          const wantPinatas = getLabWeaponEvoBranch(run, 'pinata') === 'B' ? 2 : 1;
          const curPinatas = fight.board.filter(c => Boolean(c.bounty)).length;
          if (curPinatas < wantPinatas) {
            const avail = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i =>
                  !isSlotOrchard(fight.board[i]) &&
                  !isLabCardMarked(fight.board[i]) &&
                  !isCardUnmatchable(fight.board[i]) &&
                  fight.board[i].material !== 'steel'
              ),
              rng
            ).slice(0, wantPinatas - curPinatas);
            for (const slotIdx of avail) {
              const hits = 2 + sapCount;
              fight.board[slotIdx] = {
                ...fight.board[slotIdx],
                health: hits,
                stickyCharges: hits,
                bounty: atLv(WEAPON_UPGRADES.pinata.bountyDmg, pinLvRep) * pinCopiesRep,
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
            const avail = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i =>
                  !isSlotOrchard(fight.board[i]) &&
                  !isMirrorSplitterCard(fight.board[i]) &&
                  !isCardUnmatchable(fight.board[i]) &&
                  fight.board[i].material !== 'steel'
              ),
              rng
            ).slice(0, wantMirrors - curMirrors);
            for (const s of avail) fight.board[s] = { ...fight.board[s], isMirrorSplitter: true } as LabBoardCard;
          }
        }

        if (hasLabWeapon(run, 'proximity-mine')) {
          const pmCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'proximity-mine'));
          const pmLvRep = getLabWeaponLevel(run, 'proximity-mine');
          const wantMines = Math.min(
            fight.board.length,
            atLv(getLabWeaponEvoBranch(run, 'proximity-mine') === 'A' ? WEAPON_UPGRADES['proximity-mine'].evoAMines : WEAPON_UPGRADES['proximity-mine'].mines, pmLvRep) * pmCopiesRep
          );
          const curMines = fight.board.filter(c => Boolean(c.stamps?.includes('powder'))).length;
          if (curMines < wantMines) {
            const mineCand = Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                !fight.board[i].stamps?.includes('powder') &&
                !isCardUnmatchable(fight.board[i]) &&
                fight.board[i].material !== 'steel'
            );
            const avail = [
              ...shuffle(mineCand.filter(i => !isLabCardMarked(fight.board[i])), rng),
              ...shuffle(mineCand.filter(i => isLabCardMarked(fight.board[i])), rng),
            ].slice(0, wantMines - curMines);
            for (const s of avail) fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'powder'] };
          }
        }

        if (hasLabWeapon(run, 'oil-canister')) {
          const oilCopiesRep = Math.max(1, effectivePassiveWeaponCount(run, 'oil-canister'));
          const oilLvRep = getLabWeaponLevel(run, 'oil-canister');
          const wantOil = Math.min(
            fight.board.length,
            atLv(getLabWeaponEvoBranch(run, 'oil-canister') === 'A' ? WEAPON_UPGRADES['oil-canister'].evoAOilCards : WEAPON_UPGRADES['oil-canister'].oilCards, oilLvRep) * oilCopiesRep
          );
          const curOil = fight.board.filter((c, i) => Boolean(c.stamps?.includes('oil') || fight.oiledSlots?.includes(i))).length;
          if (curOil < wantOil) {
            const avail = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i =>
                  !isSlotOrchard(fight.board[i]) &&
                  !fight.board[i].stamps?.includes('oil') &&
                  !isCardUnmatchable(fight.board[i]) &&
                  fight.board[i].material !== 'steel'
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
          const addedSlots = weaveLabLinks(weaveCount, isLinkEvoA);
          if (addedSlots.length > 0) {
            pushStep({
              kind: 'link',
              sourceRef: 'weapon:link-stone',
              sourceName: weaponStepName(run, 'link-stone'),
              icon: 'lorc/linked-rings',
              accent: '#0D9488',
              causeText: `${weaveCount} new Link${weaveCount === 1 ? '' : 's'}!`,
              badge: `+${weaveCount} Link${weaveCount === 1 ? '' : 's'}`,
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

        // Post-Phase-E bonus Marks / Sticky / Holo stack ON TOP of base replenishment (never erased by Phase B Waves!)
        const extraMarksToStamp = pendingMarkSpreadCount + pendingCrossbowAMarks + pendingBountyCorralMarks;
        if (extraMarksToStamp > 0) {
          stampFreshMarks(fight.board, Math.min(fight.board.length, extraMarksToStamp), rng);
          pendingMarkSpreadCount = 0;
          pendingCrossbowAMarks = 0;
          pendingBountyCorralMarks = 0;
        }
        if (pendingTarDetonatorSticky > 0) {
          const stickTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i =>
                !isSlotOrchard(fight.board[i]) &&
                fight.board[i].material !== 'steel' &&
                !isCardUnmatchable(fight.board[i]) &&
                (fight.board[i].stickyCharges ?? 0) === 0
            ),
            rng
          ).slice(0, pendingTarDetonatorSticky);
          for (const stSlot of stickTargets) {
            const hits = 2 + sapCount;
            fight.board[stSlot] = { ...fight.board[stSlot], stickyCharges: hits, health: hits };
          }
          pendingTarDetonatorSticky = 0;
        }
        if (pendingTwinMintHolo > 0) {
          const holoTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && !fight.board[i].holo
            ),
            rng
          ).slice(0, pendingTwinMintHolo);
          for (const hs of holoTargets) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
          pendingTwinMintHolo = 0;
        }
        if (deferredPinataACraters.length > 0) {
          for (const craterOrigin of deferredPinataACraters) {
            for (const nb of crater8Of(craterOrigin, fight.board.length)) {
              if (fight.board[nb] && !isSlotOrchard(fight.board[nb]) && fight.board[nb].material !== 'steel') {
                fight.board[nb] = { ...fight.board[nb], holo: true };
              }
            }
          }
          deferredPinataACraters.length = 0;
        }
        if (pendingConfettiNovaHolos > 0) {
          const cnTargets = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && !fight.board[i].holo
            ),
            rng
          ).slice(0, pendingConfettiNovaHolos);
          for (const hs of cnTargets) {
            const id = fight.board[hs].deckCardId;
            fight.board[hs] = { ...fight.board[hs], holo: true };
            if (id) mutatePermanentDeckCard(id, c => { c.holo = true; });
          }
          pendingConfettiNovaHolos = 0;
        }
        if (pendingPaintedPinataHolos > 0 || pendingPaintedPinataColor !== null) {
          const nonOrch = Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel' && !fight.board[i].isWild
          );
          if (pendingPaintedPinataColorActive && pendingPaintedPinataColor) {
            for (const i of nonOrch) {
              fight.board[i] = { ...fight.board[i], color: pendingPaintedPinataColor };
            }
          }
          if (pendingPaintedPinataHolos > 0) {
            const pHolos = shuffle(nonOrch.filter(i => !fight.board[i].holo), rng).slice(0, pendingPaintedPinataHolos);
            for (const hs of pHolos) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
            }
          }
          pendingPaintedPinataColor = null;
          pendingPaintedPinataColorActive = false;
          pendingPaintedPinataHolos = 0;
        }

        // Corgi Golden Ball unconditional conservation invariant (`#18 B7/D3`)!
        if (run.fighter === 'Corgi' && !fight.board.some(c => Boolean(c.isGoldenBall))) {
          const openBall = pickGoldenBallSlot(
            fight.board,
            fight.activeAttributes,
            Array.from({ length: fight.board.length }, (_, i) => i).filter(
              i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && fight.board[i].material !== 'steel'
            ),
            rng
          );
          if (openBall !== undefined) {
            fight.board[openBall] = { ...fight.board[openBall], isGoldenBall: true };
            fight.goldenBallSlot = openBall;
            fight.goldenBallCardId = fight.board[openBall].id;
          }
        }

        if (hasLabWeapon(run, 'neat-freak')) {
          fight.board = sortBoardNeatFreak(fight.board);
        }
        fight.deckState = deckState;
        finalizeLabBoardState(fight, run, rng);
        deckState = fight.deckState!;
      }
    }

    // Silence unused variable warning when Count Cadence only increments replays
    void countCadenceTriggered;
  };

  executeSingleSet(selectedCards, 0, 1);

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
    while (fight.board.length < nextSize) {
      const drawn = drawDeckCard(deckState, rng, LAB_MAX_DECK_RESHUFFLES_PER_SET);
      deckState = drawn.deckState;
      const dc = drawn.deckCard;
      fight.board.push({
        ...makeRandomCard(++seqRef.cardSeq, rng, {
          activeAttributes: fight.activeAttributes,
          useShading: fight.activeAttributes.includes('shading'),
          simplifiedTrait: fight.simplifiedTrait,
          deckCard: dc ?? undefined,
        }),
        ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
        ...(drawn.usedEphemeralProxy ? { ephemeral: true } : {}),
      });
    }
    resyncBoardMetadataSlots(fight);
  }

  // ── Post-Set Crimson Dare Resolution (`bigBrainEngine.ts` — `#18 D8` FIXED: passes & syncs `deckState`!) ─
  const activeDareRt = fight.dareRuntime ?? run.dareRuntime ?? createCrimsonDareRuntimeState();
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
  fight.board = dareRes.fight.board;
  fight.timeLeftMs = dareRes.fight.timeLeftMs;
  fight.shields = dareRes.fight.shields;
  fight.activeTrapSlots = dareRes.fight.activeTrapSlots;
  fight.caged = dareRes.fight.caged;
  fight.phoenixUsedThisFight = dareRes.fight.phoenixUsedThisFight;
  fight.nineLivesUsedThisFight = dareRes.fight.nineLivesUsedThisFight;
  fight.dareRuntime = dareRes.dareRuntime;
  run.dareRuntime = dareRes.dareRuntime;

  // Execute Phoenix Feather / Nine Lives secondary effects on enemy/dare hits during a match (damage-conserving via `pushStep`!)
  const postPhoenixRevived = !prevPhoenixBeforePost && Boolean(fight.phoenixUsedThisFight);
  const postNineLivesRevived = !prevNineLivesBeforePost && Boolean(fight.nineLivesUsedThisFight);
  if (postPhoenixRevived || postNineLivesRevived) {
    const reactive = applyReactiveDefenseEffects(run, fight, {
      phoenixRevived: postPhoenixRevived,
      nineLivesRevived: postNineLivesRevived,
      deferStepRecording: true,
      partySize: opts?.partySize,
    });
    Object.assign(run, reactive.run);
    Object.assign(fight, reactive.fight);
    if (reactive.fight.deckState) deckState = reactive.fight.deckState;
    for (const st of reactive.steps) {
      const { id: _ignoredId, ...stepBody } = st;
      pushStep(stepBody, { bypassEnemyFilter: true });
    }
  }

  // Stamp Retrigger rewards earned from defusing Clockwork Snare across `deck`, `drawPile`, AND `discardPile`!
  if (dareRes.retriggerStampsGranted > 0 && deckState.deck.length > 0) {
    deckState = applyClockworkSnareRetriggersToDeckState(deckState, dareRes.retriggerStampsGranted);
    run.deck = deckState.deck;
  }

  // Grant Pending Treasure Chest earned from Hourglass Hoard / Bombed Chest!
  if (dareRes.treasuresGranted > 0 && !run.pendingTreasure) {
    const pending = buildLabPendingTreasure(run, fight.floor, openingSlots[0] ?? 4, rng);
    if (pending.choices.length > 0) run.pendingTreasure = pending;
  }

  if (dareRes.trapsDefused.length > 0) {
    pushStep(
      {
        kind: 'prism',
        sourceRef: 'card:trap',
        sourceName: 'Trap Defused!',
        icon: 'lorc/guillotine',
        accent: '#DC2626',
        causeText:
          dareRes.bonusDmgPctGranted > 0
            ? `Defused Guillotine Crown → +${dareRes.bonusDmgPctGranted}% climb damage!`
            : `Beat the Trap → Replay on ${dareRes.retriggerStampsGranted} deck cards!`,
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
  seqRef.cardSeq = fight.cardSeq;

  // Final Corgi Golden Ball guarantee after enemyPost / dareRes / Trait Shift (`#18 B7/D3`)
  if (run.fighter === 'Corgi' && fight.foeHp > 0 && !fight.board.some(c => Boolean(c.isGoldenBall))) {
    const openBall = pickGoldenBallSlot(
      fight.board,
      fight.activeAttributes,
      Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !isSlotOrchard(fight.board[i]) && !isCardUnmatchable(fight.board[i]) && fight.board[i].material !== 'steel'
      ),
      rng
    );
    if (openBall !== undefined) {
      fight.board[openBall] = { ...fight.board[openBall], isGoldenBall: true };
      fight.goldenBallSlot = openBall;
      fight.goldenBallCardId = fight.board[openBall].id;
    }
  }

  // Gate D: track peak simultaneous board Marks observed this floor
  fight.peakBoardMarks = Math.max(fight.peakBoardMarks ?? 0, fight.board.filter(isLabCardMarked).length);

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
  } else if (!opts?.coopMode && run.hearts <= 0) {
    fight.status = 'lost';
    run.phase = 'defeat';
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

const SELF_ENABLING_RELIC_IDS: ReadonlySet<string> = new Set([
  'copper-coil',
  'prism-shard',
  'bouncer-pin',
  'shield-mint',
  'sharp-whetstone',
  'medic-pouch',
  'speed-sparks',
  'cramped-dynamite',
  'tardigrade-shell',
  'glass-lance',
  'heart-siphon',
  'static-mint',
  'arc-conductor',
  'tar-detonator',
  'bulwark-bash',
  'aegis-nova',
  'blood-pact',
  'hot-spot',
  'tempo-engine',
  'gilded-deck',
  'pure-optics-rig',
  'chroma-supernova',
  'jackpot-crown',
  'thunderhead',
  'union-gilded-dragon',
  'union-accordion-grid',
  'union-twin-kaleidoscope',
  'union-avalanche-peak',
  'union-streamer-pinata',
  'union-mural-master',
  'union-scorched-alley',
  'union-bounty-corral',
  'union-chain-crater',
  'union-twin-joker',
  'union-woven-grid',
  'union-gilded-canvas',
  'union-crushed-bulwark',
]);

const hasStickyBuild = (run: LabRunState): boolean =>
  hasLabWeapon(run, 'pinata') ||
  (hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'B') ||
  run.relics.some(rid => STICKY_GENERATOR_RELIC_IDS.has(rid)) ||
  Boolean(run.deck?.some(c => (c.stickyCharges ?? 0) > 0 || Boolean(c.stamps?.includes('sticky'))));

const hasGlassBuild = (run: LabRunState): boolean =>
  Boolean(run.deck?.some(c => c.material === 'glass'));

const isRelicDeadForBuild = (
  r: { id: string; from: readonly LabAttrId[] },
  produced: ReadonlySet<LabAttrId>,
  hasSticky: boolean,
  boardSize = 12,
  hasGlass = true
): boolean => {
  if (STICKY_RELIC_IDS.has(r.id) && !STICKY_GENERATOR_RELIC_IDS.has(r.id) && !hasSticky) return true;
  if (r.id === 'kintsugi-gold' && !hasGlass) return true;
  // Primary-trigger dual-dep / compact-board guards (`#44-8`): never boost relics whose primary trigger is absent!
  if (r.id === 'lightning-rod' && !produced.has('marks')) return true;
  if (r.id === 'ricochet-prism' && !produced.has('ricochet')) return true;
  if (r.id === 'unique-snowball' && !produced.has('blast')) return true;
  if (r.id === 'pressure-cooker' && boardSize >= 12) return true;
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
  if (kind !== 'relic') return false;
  const r = LAB_RELIC_MAP.get(itemId);
  if (!r) return false;
  const { produced } = buildCurrentProfile(run);
  return isRelicDeadForBuild(
    r,
    produced,
    hasStickyBuild(run),
    targetLabBoardSize(run),
    hasGlassBuild(run)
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

const evaluateShopOfferAffordability = (
  run: LabRunState,
  offer: LabShopOffer
): { affordable: boolean; beltBlocked?: boolean } => {
  if (offer.sold) return { affordable: false };
  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const canBloodHeart =
    isTabby &&
    !offer.gift &&
    offer.price > 0 &&
    run.maxHearts > HERO.tabbyMinMaxHearts &&
    canPayHearts(run, offer.kind, offer.itemId, 1) &&
    !(offer.kind === 'relic' && MAX_HEART_GRANTING_RELICS.has(offer.itemId));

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
  if (offer.kind === 'craft' && !canOfferCraft(run, offer.itemId)) return { affordable: false };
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
  for (const wid of run.weapons) {
    LAB_WEAPON_MAP.get(wid)?.produces.forEach(a => produced.add(a));
  }
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    r?.from.forEach(a => consumed.add(a));
    r?.to.forEach(a => produced.add(a));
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
  // Evolved Holo-producing weapons feed Holo payoffs (`holo-fuse` / `holo-mint`)
  if (
    (hasLabWeapon(run, 'echo-stone') && getLabWeaponEvoBranch(run, 'echo-stone') === 'A') ||
    (hasLabWeapon(run, 'paint-roller') && getLabWeaponEvoBranch(run, 'paint-roller') !== null) ||
    (hasLabWeapon(run, 'pinata') && getLabWeaponEvoBranch(run, 'pinata') === 'A') ||
    (hasLabWeapon(run, 'clone-mirror') && getLabWeaponEvoBranch(run, 'clone-mirror') !== null) ||
    (hasLabWeapon(run, 'world-brush') && getLabWeaponEvoBranch(run, 'world-brush') === 'A') ||
    (hasLabWeapon(run, 'chaos-shard') && getLabWeaponEvoBranch(run, 'chaos-shard') === 'A') ||
    (hasLabWeapon(run, 'mirror-splitter') && getLabWeaponEvoBranch(run, 'mirror-splitter') === 'B')
  ) {
    produced.add('holo');
  }
  if (run.maxHearts > 8) produced.add('vitality');
  if (run.deck?.some(c => Boolean(c.marked) || c.stamps?.includes('powder'))) produced.add('marks');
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
    if (isRelicDeadForBuild(r, produced, hasStickyBuild(run), targetLabBoardSize(run), hasGlassBuild(run))) {
      return undefined;
    }
    const hitFrom = r.from.find(a => produced.has(a));
    const hitTo = r.to.find(a => consumed.has(a));
    if (hitFrom && hitTo && hitFrom !== hitTo) {
      return `COMPLETES LOOP: ${LAB_ATTR_MAP[hitFrom].short} → ${LAB_ATTR_MAP[hitTo].short}!`;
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
  // Never offer Master's Anvil right after Floor 1 (Shop 1 / Floor 2) so evolutions stay F3+!
  if (relicId === 'master-anvil' && run.floor < 3) return false;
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
      return { kind: 'repaint_8_bolts', count: def.craftCount ?? 8 };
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

const canOfferCraft = (run: LabRunState, craftId: string): boolean => {
  const def = LAB_SHOP_CRAFT_MAP.get(craftId);
  if (!def) return false;
  if (def.craftKind === 'remove_5_trait' && (run.deck?.length ?? 81) <= DECK_MIN_CARDS) return false;
  if (def.startingLinksGain && run.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return false;
  if (def.craftKind === 'mark_coat' && run.deck && !run.deck.some(c => c.material !== 'steel' && !c.marked)) {
    return false;
  }
  if (def.craftKind === 'repaint_8_bolts' && run.deck && !run.deck.some(c => c.shape !== 'squiggle')) {
    return false;
  }
  // Keep board-tile pickers off Floor 2 Shop 1 when 0 buys have happened so first-shop tutorials stay 1-tap!
  if (def.boardTileStamp && run.floor <= 2 && run.stats.shopBuys === 0) return false;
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
    .filter(o => !o.sold && o.locked)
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
    canOfferRelic(nextRun, ownItem)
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
  // Owned weapons below Lv 5 can ALWAYS upgrade in place — even when the weapon belt is full!
  const upgradeableWeapons = LAB_WEAPONS.filter(w => !usedWeaponIds.has(w.id) && canUpgradeLabWeapon(nextRun, w.id));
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
    return !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass);
  };

  // In-Place Weapon Upgrades (`Lv 1 → Lv 5`): maxed Lv 5 weapons leave the pool; owned < Lv 5 upgrades appear reliably!
  const pickWeaponForSlot = (offerPos: number): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const candidates = canTakeWeapons
      ? LAB_WEAPONS.filter(w => !usedWeaponIds.has(w.id) && (!hasLabWeapon(nextRun, w.id) || canUpgradeLabWeapon(nextRun, w.id)))
      : upgradeableWeapons.filter(w => !usedWeaponIds.has(w.id));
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
      r => !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass)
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
        : pool.filter(r => heroFit('relic', r.id) && !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass));
      const liveHeroFallback =
        !isNeutralHero && liveHeroRelics.length === 0
          ? activeEligible.filter(
              r => heroFit('relic', r.id) && !isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass) && r.rarity <= Math.max(2, targetTier)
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
      else if (isRelicDeadForBuild(r, produced, hasSticky, liveStats.boardSize, hasGlass)) weight *= 0.1;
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
    const eligible = LAB_SHOP_CRAFTS.filter(c => !usedCraftIds.has(c.id) && canOfferCraft(nextRun, c.id));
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
    const deadRelicOffer = isRelicDeadForBuild(def, produced, hasSticky, liveStats.boardSize, hasGlass);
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
      relDef && isRelicDeadForBuild(relDef, produced, hasSticky, liveStats.boardSize, hasGlass)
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

  // Black Market (T3 Raccoon Signature): 1 random paid Shop item is FREE every visit (`rerolls === 0`)!
  if (rerolls === 0 && relicCount(nextRun, 'black-market') > 0 && offers.length > 0) {
    const paidIdx = offers.map((o, idx) => (o.price > 0 ? idx : -1)).filter(idx => idx >= 0);
    if (paidIdx.length > 0) {
      const freeIdx = pickOne(paidIdx, rng);
      offers[freeIdx] = { ...offers[freeIdx], price: 0, gift: true };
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

  const canTakeWeapon = run.weapons.length < maxWeapons;
  const upgradeableChestWeapons = LAB_WEAPONS.filter(w => canUpgradeLabWeapon(run, w.id));
  const wantWeapon = (canTakeWeapon || upgradeableChestWeapons.length > 0) && rng() < 0.6;
  if (wantWeapon) {
    const targetTier = rollLabRarity(chestOdds, rng);
    const poolBase = canTakeWeapon
      ? LAB_WEAPONS.filter(w => !usedWeapons.has(w.id) && (!hasLabWeapon(run, w.id) || canUpgradeLabWeapon(run, w.id)))
      : upgradeableChestWeapons.filter(w => !usedWeapons.has(w.id));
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
    const livePool = pool.filter(r => !isRelicDeadForBuild(r, produced, hasSticky, targetLabBoardSize(run), hasGlass));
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
  return {
    id: `treasure-${run.seed}-f${floor}-s${slotIndex}-${run.stats.totalMatches}`,
    floor,
    slotIndex,
    peakRarity,
    choices,
    skipCoins: 12 + floor * 3,
  };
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
  const next: LabRunState = {
    ...opened,
    ...heartDelta,
    weapons: weaponGain ? weaponGain.weapons : opened.weapons,
    weaponSlots: weaponGain ? weaponGain.weaponSlots : syncWeaponSlots(opened),
    weaponLevels: weaponGain ? weaponGain.weaponLevels : syncWeaponLevelsMap(syncWeaponSlots(opened)),
    relics: kind === 'relic' ? [...run.relics, itemId] : run.relics,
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
  const nextOffers = run.shop.offers.map((o, idx) => {
    if (idx !== offerIndex) return o;
    // Abyssal Hook only discounts locked offers AFTER they survive a battle into the next Shop (`lockedFromPrevShop`).
    if (!willLock) {
      return {
        ...o,
        locked: false,
        ...(o.preLockPrice !== undefined ? { price: o.preLockPrice } : {}),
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
  if (offer.kind === 'craft' && !LAB_SHOP_CRAFT_MAP.has(offer.itemId)) return run;
  if (offer.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(offer.itemId)) return run;

  // Orange Tabby 9-Lives Blood Shop: trade 1 Max Heart (min 5) for any eligible paid Shop item (zero undocumented buffs!)
  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const canPayWithHeart =
    Boolean(opts?.payWithHeart) &&
    isTabby &&
    !offer.gift &&
    offer.price > 0 &&
    run.maxHearts > HERO.tabbyMinMaxHearts &&
    !(offer.kind === 'relic' && MAX_HEART_GRANTING_RELICS.has(offer.itemId));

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
      // 1-tap Link Spool craft (`craft-links-2`) — zero slot picker, Duplicator Mirror doubles it, blocked at cap!
      if (nextRun.attrs.startingLinks >= LAB_MAX_ACTIVE_LINKS) return run;
      const gain = def.startingLinksGain * (hasDuplicateCharge ? 2 : 1);
      nextRun.attrs.startingLinks = Math.min(LAB_MAX_ACTIVE_LINKS, nextRun.attrs.startingLinks + gain);
      if (hasDuplicateCharge) duplicatedCraft = true;
    } else {
      const action = craftDefToAction(nextRun, def);
      if (!action) return run;
      const rng = () => nextLabRand(nextRun);
      const deck = nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng);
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
        const action2 = craftDefToAction(nextRun, def);
        if (action2) {
          const slots2 = boardSlotsFromArrays(nextRun.slotPower, nextRun.boardSlotStamps, boardSize);
          const res2 = applyShopCraftAction(nextRun.deck, slots2, action2, rng, opts?.targetSlot);
          if (res2.applied) {
            const arrays2 = boardSlotsToArrays(res2.boardSlots);
            nextRun.deck = res2.deck;
            nextRun.slotPower = arrays2.slotPower;
            nextRun.boardSlotStamps = arrays2.boardSlotStamps;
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

  // Shop Mirror (`duplicator-mirror`): "Your next Shop item comes twice"
  //  - On a new weapon: arrives straight at Lv 2 (0 extra belt slots!)
  //  - On an upgrade (< Lv 4): jumps +2 levels in one buy!
  //  - On a relic: grants 2 stacks if stackable; NEVER wastes its charge on `maxStacks: 1` or Lv 4→5!
  if (offer.kind === 'relic') {
    if (offer.itemId === 'duplicator-mirror') {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 0) + 1;
    } else if ((nextAttrs.nextRelicDuplicate ?? 0) > 0) {
      const rDef = LAB_RELIC_MAP.get(offer.itemId);
      const countNow = nextRelics.filter(id => id === offer.itemId).length;
      if (
        rDef &&
        (rDef.maxStacks === undefined || countNow < rDef.maxStacks) &&
        canPayHearts({ hearts: nextHearts, maxHearts: nextMaxHearts }, 'relic', offer.itemId)
      ) {
        nextAttrs.nextRelicDuplicate = Math.max(0, (nextAttrs.nextRelicDuplicate ?? 1) - 1);
        nextRelics.push(offer.itemId);
        gainedItemCopies = 2;
        if (offer.itemId === 'master-anvil') nextFreeEvoTokens += 1;
        const dupHeart = applyLabItemHeartDelta('relic', offer.itemId, nextHearts, nextMaxHearts);
        nextHearts = dupHeart.hearts;
        nextMaxHearts = dupHeart.maxHearts;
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

  // Coupon Clip discounts remaining unlocked paid offers (skipping 0¢ gifts!) and the next Roll right away (-10% per gained copy, floor for Roll)!
  if (offer.kind === 'relic' && offer.itemId === 'coupon-clip') {
    const mult = Math.pow(0.9, gainedItemCopies);
    nextOffers = nextOffers.map(o =>
      o.sold || o.locked || o.gift || o.price <= 0 ? o : { ...o, price: Math.max(1, Math.round(o.price * mult)) }
    );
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

  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const payHeart = Boolean(opts?.payWithHeart) && isTabby && run.maxHearts > HERO.tabbyMinMaxHearts;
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

  const res = applyShopCraftAction(deck, slots, effectiveAction, rng, targetSlot);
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
    nextRun.maxHearts = Math.max(HERO.tabbyMinMaxHearts, nextRun.maxHearts - 1);
    nextRun.hearts = Math.min(nextRun.hearts, nextRun.maxHearts);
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
  const slotName = (s?: LabWeaponSlot) => (s ? LAB_WEAPON_MAP.get(s.id)?.name ?? s.id : null);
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
  const u = WEAPON_UPGRADES.understudy;
  const times = branch === 'B' ? atLv(u.evoBCopies, lv) : branch === 'A' ? atLv(u.evoACopies, lv) : atLv(u.copies, lv);
  const timesSuffix = times > 1 ? ` ×${times}` : '';
  if (left && right) return { text: `⇄ COPIES ${left} + ${right}${timesSuffix}`, warn: false };
  if (left && branch === 'B') return { text: `← FIRES ${left} ×${times + 1}`, warn: false };
  if (left) return { text: `← COPIES ${left}${timesSuffix}`, warn: false };
  if (right) return { text: `→ COPIES ${right}${timesSuffix}`, warn: false };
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
    modifiers.push({
      id: 'crit-chance',
      label: `Critical hit (×${Math.round(stats.critMult * 100) / 100})`,
      value: `${stats.critPct}%`,
      tone: 'good',
    });
  }
  if (stats.vitalityBonusDmg > 0) {
    modifiers.push({ id: 'vitality-dmg', label: 'Heart bonus damage', value: `+${stats.vitalityBonusDmg}`, tone: 'good' });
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
  if (stats.laserDamageMult > 1.01) {
    modifiers.push({ id: 'laser-mult', label: 'Laser damage', value: fmtMult(stats.laserDamageMult), tone: 'good' });
  } else if (stats.laserDamageMult < 0.99) {
    modifiers.push({ id: 'laser-dn', label: 'Laser damage', value: fmtMult(stats.laserDamageMult), tone: 'tradeoff' });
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
    modifiers.push({ id: 'unique-dn', label: 'Other Sets', value: fmtMult(stats.nonUniqueDmgMult), tone: 'tradeoff' });
  }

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
