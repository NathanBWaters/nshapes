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
import type { AttributeName, BoardConnection, Card, CharacterName, Color, Shading, Shape } from '@/types';
import type { IconName } from '@/components/Icon';
import { ATTRIBUTE_VALUES } from '@/utils/gameUtils';
import {
  findLabWeaponUnion,
  getLabFighterPassive,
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
  onHareBeat,
} from './heroRules';
import {
  isSignatureUnlockedForHero,
  LAB_SIGNATURE_CAMEO_WEIGHT,
  LAB_SIGNATURE_ITEM,
  LAB_SIGNATURE_SET,
  LAB_SIGNATURE_SHOP_FLOOR,
} from './signatures';
import {
  canBuyAndFuse,
  canFuseWeaponSlots,
  composeAnyWeaponUnion,
  ENABLE_ALL_666_UNIONS,
  fuseWeaponSlots,
  getUnionPreview,
} from './unions';
import {
  allValidSetsWithWilds,
  applyBoardGrowWake,
  applyBoardShrinkRescue,
  applyMirrorStampCopy,
  applyPopOffStampToSlot,
  applyRetriggerStamp,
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
  resetSetReshuffles,
  resolveDeckSafeSolvency,
  shatterGlassCard,
  type LabBoardCard,
  type LabDeckState,
  type PopOffStampId,
  type ShopCraftAction,
} from './deckEngine';
import {
  applyEnemyDamageFilter,
  applyEnemyOnMistake,
  applyEnemyOnSetResolved,
  createEnemyRuntimeState,
  getActiveEnemyAbilities,
  getChronoArchitectPhase,
  tickEnemyAbilities,
  type ChronoPhaseState,
  type ColorPatternKey,
  type EnemyEvent,
  type EnemySetContext,
  type LabEnemyRuntimeState,
} from './enemyEngine';
import {
  activateCrimsonDare,
  advanceBigBrainChallenges,
  BOMBED_CHEST_FUSE_BB_MS,
  BOMBED_CHEST_FUSE_CHAL_MS,
  canUseHintWithDare,
  completeCrimsonDaresOnFloorClear,
  createCrimsonDareRuntimeState,
  getAvailableCrimsonDares,
  getBigBrainHudPips,
  grantLabHintWithOverflow,
  resolveCrimsonDareOnMatch,
  tickCrimsonDareTimers,
  type LabCrimsonDareRuntimeState,
} from './bigBrainEngine';
import type {
  BoardSlotStamp,
  ChainStep,
  CrimsonDareId,
  LabAttrId,
  LabAttrMeta,
  LabCard,
  LabDeckCard,
  LabDifficultyId,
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
  LabShopState,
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

/** Canonical presentation metadata for all 8 Big-Brain Challenge relics (delegated to `advanceBigBrainChallenges`). */
const BIG_BRAIN_RELIC_STEP_META: Readonly<Record<string, { kind: ChainStep['kind']; icon: IconName; accent: string; attr: LabAttrId }>> = {
  'ascending-ladder': { kind: 'prism', icon: 'delapouite/upgrade', accent: '#4F46E5', attr: 'prism' },
  'color-waltz': { kind: 'rainbow', icon: 'delapouite/palette', accent: '#C026D3', attr: 'rainbow' },
  'shape-carousel': { kind: 'crit', icon: 'delapouite/direction-signs', accent: '#0891B2', attr: 'crit' },
  'count-cadence': { kind: 'echo', icon: 'delapouite/metronome', accent: '#0F766E', attr: 'echo' },
  'five-star-genius': { kind: 'prism', icon: 'lorc/flat-star', accent: '#7C3AED', attr: 'prism' },
  'clean-floor': { kind: 'prism', icon: 'lorc/checked-shield', accent: '#15803D', attr: 'prism' },
  'chameleon-crown': { kind: 'rainbow', icon: 'delapouite/keystone-crown', accent: '#C026D3', attr: 'rainbow' },
  'shading-sage': { kind: 'prism', icon: 'lorc/crystal-bars', accent: '#7C3AED', attr: 'prism' },
};

// ─── Core Engine Constants ───────────────────────────────────────────────────

export const LAB_GRID_COLS = 3;
export const LAB_MAX_WEAPONS: number = HERO.defaultMaxWeapons;
export const LAB_MAX_BOARD = 18;
export const LAB_MIN_BOARD = 6;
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
export const LAB_HEAL_COST = 10;
export const LAB_SELF_FUSE_COST = 30;
export const LAB_CROSS_FUSE_COST = 40;

/** Escalating paid Shop reroll ladder (Bug B10: deleted undocumented `clearedAll` free reroll!). */
export const LAB_REROLL_LADDER = [5, 10, 15, 25, 40, 60, 90] as const;

const COLORS: readonly Color[] = ATTRIBUTE_VALUES.color;
const SHAPES: readonly Shape[] = ATTRIBUTE_VALUES.shape;
const NUMBERS: readonly (1 | 2 | 3)[] = ATTRIBUTE_VALUES.number;
const SHADINGS: readonly Shading[] = ATTRIBUTE_VALUES.shading;

/** Relics that grant Max Hearts — excluded from Orange Tabby's Blood Shop to prevent infinite heart loops! */
const MAX_HEART_GRANTING_RELICS: ReadonlySet<string> = new Set([
  'titans-heart',
  'immortal-bloom',
  'high-tide',
]);

/** Relics that actively turn Shading ON as an active board trait on every floor. */
export const SHADING_ENABLING_RELIC_IDS: ReadonlySet<string> = new Set([
  'prism-veil',
  'shading-sage',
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
  'polar-opposites': 'polar-opposites',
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

export const hasLabShadingEnabler = (run: Pick<LabRunState, 'weapons' | 'relics'>): boolean =>
  run.weapons.includes('prism-veil') || run.relics.some(rid => SHADING_ENABLING_RELIC_IDS.has(rid));

const resolveFloorBaseAttributes = (
  run: Pick<LabRunState, 'weapons' | 'relics'>,
  enemyTraits: readonly AttributeName[]
): AttributeName[] => {
  const out = [...enemyTraits];
  if (hasLabShadingEnabler(run) && !out.includes('shading')) {
    out.push('shading');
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

/** Ensure `weaponSlots` stays synchronized with `weapons` even if tests construct `weapons` directly. */
const syncWeaponSlots = (run: Pick<LabRunState, 'weapons' | 'weaponSlots' | 'evolvedWeapons' | 'evolvedBranches'>): LabWeaponSlot[] => {
  const existing = run.weaponSlots;
  if (
    existing &&
    existing.length === run.weapons.length &&
    existing.every((s, idx) => s.id === run.weapons[idx])
  ) {
    return existing.map(s => {
      const branch = run.evolvedBranches?.[s.id] ?? (run.evolvedWeapons.includes(s.id) ? (s.evolvedBranch ?? 'A') : undefined);
      return branch ? { ...s, evolvedBranch: branch } : { ...s };
    });
  }
  return run.weapons.map((id, idx) => {
    const branch = run.evolvedBranches?.[id] ?? (run.evolvedWeapons.includes(id) ? 'A' : undefined);
    return {
      uid: `slot-${idx}-${id}`,
      id,
      ...(branch ? { evolvedBranch: branch } : {}),
    };
  });
};

export const hasLabWeapon = (run: Pick<LabRunState, 'weapons'>, id: string): boolean =>
  run.weapons.includes(id);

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

/** Returns weapon ID(s) mirrored by Understudy on the ordered weapon belt (cycle-safe, supports duplicate stacks). */
export const getUnderstudyTargets = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches'>
): string[] => {
  const out: string[] = [];
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  for (let idx = 0; idx < run.weapons.length; idx++) {
    if (run.weapons[idx] !== 'understudy') continue;
    const left = idx > 0 ? run.weapons[idx - 1] : undefined;
    if (left && left !== 'understudy') {
      out.push(left);
      if (branch === 'B') out.push(left); // Lead Actor: fires left weapon 3 times (+2 extra!)
    }
    if (branch === 'A' && idx + 1 < run.weapons.length) {
      const right = run.weapons[idx + 1];
      if (right && right !== 'understudy') out.push(right);
    }
  }
  return out;
};

/**
 * Total active copies of a weapon on the belt:
 *  - Sums all duplicate stacks of `id` on `run.weapons` (2x-6x up to maxWeapons)
 *  - Adds Understudy mirrors (Base left +1, Evo A left+right, Evo B Lead Actor left +2)
 *  - Adds Self-Fuse Super copies (`slot.unionPartnerId === id`)
 */
export const labWeaponCount = (
  run: Pick<LabRunState, 'weapons' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>,
  id: string
): number => {
  let count = 0;
  const slots = run.weaponSlots;
  for (let i = 0; i < run.weapons.length; i++) {
    if (run.weapons[i] === id) {
      const isSuperSelf = slots?.[i]?.unionPartnerId === id;
      count += isSuperSelf ? 2 : 1;
    } else if (slots?.[i]?.unionPartnerId === id) {
      count += 1;
    }
  }
  if (id === 'understudy') return count;
  for (const target of getUnderstudyTargets(run)) {
    if (target === id) count += 1;
  }
  return count;
};

/**
 * Total trigger multiplier for a weapon during a Set, composing:
 *  - Duplicate stacks + Understudy mirrors (`labWeaponCount`)
 *  - Iron Bamboo (first 3 belt weapons fire twice!)
 *  - Sly Fox fast-Set doubling (<5s / <7s on 4T)
 *  - Fourth Beat (every 4th Set fires every weapon twice!)
 */
const effectiveWeaponTriggers = (
  run: LabRunState,
  weaponId: string,
  opts: { isFoxFast: boolean; isFourthBeat: boolean; isHareSalvo?: boolean; isMonkeyFullMirror?: boolean }
): number => {
  let copies = labWeaponCount(run, weaponId);
  if (copies <= 0) return 0;
  if (relicCount(run, 'iron-bamboo') > 0) {
    const firstThree = run.weapons.slice(0, 3);
    for (const w of firstThree) {
      if (w === weaponId) copies += 1;
    }
  }
  const repeatMult =
    (opts.isFoxFast ? HERO.foxWeaponRepeats : 1) *
    (opts.isFourthBeat ? 2 : 1) *
    (opts.isHareSalvo ? 3 : 1) *
    (opts.isMonkeyFullMirror ? 2 : 1);
  return copies * repeatMult;
};

/** Pure belt reordering helper keeping `weapons` and `weaponSlots` synchronized. */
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
  const nextWeapons = [...run.weapons];
  const [moved] = nextWeapons.splice(fromIdx, 1);
  nextWeapons.splice(toIdx, 0, moved);
  const nextSlots = syncWeaponSlots(run);
  const [movedSlot] = nextSlots.splice(fromIdx, 1);
  nextSlots.splice(toIdx, 0, movedSlot);
  return { ...run, weapons: nextWeapons, weaponSlots: nextSlots };
};

/**
 * Fuse 2 weapons on the belt (`2 -> 1`, freeing 1 slot) via `unions.ts`:
 *  - Supports BOTH legacy belt indices `(run, 0, 1)` AND UID strings `(run, uidA, uidB, allowAll666?)`!
 *  - Handles Self-Fuse (30¢), Phase-1 Iconic Cross-Unions (40¢), and optional 666 Composed Unions.
 */
export const fuseLabWeapons = (
  run: LabRunState,
  slotAOrIdx: string | number,
  slotBOrIdx: string | number,
  allowAll666 = ENABLE_ALL_666_UNIONS
): LabRunState => {
  const syncedSlots = syncWeaponSlots(run);
  const uidA = typeof slotAOrIdx === 'number' ? syncedSlots[slotAOrIdx]?.uid : slotAOrIdx;
  const uidB = typeof slotBOrIdx === 'number' ? syncedSlots[slotBOrIdx]?.uid : slotBOrIdx;
  if (!uidA || !uidB || uidA === uidB) return run;

  const syncedRun: LabRunState = { ...run, weaponSlots: syncedSlots };
  const res = fuseWeaponSlots(syncedRun, uidA, uidB, undefined, allowAll666);
  if (res.ok) return res.run;

  // Backward-compatible fallback when a test fuses an iconic pair without pre-evolving either weapon
  if (typeof slotAOrIdx === 'number' && typeof slotBOrIdx === 'number') {
    const slotA = syncedSlots[slotAOrIdx];
    const slotB = syncedSlots[slotBOrIdx];
    if (!slotA || !slotB || slotA.unionId || slotB.unionId) return run;
    const isSelf = slotA.id === slotB.id;
    const crossUnion = isSelf ? undefined : findLabWeaponUnion(slotA.id, slotB.id);
    if (!isSelf && !crossUnion) return run;
    if (!isSelf && !isLabWeaponEvolved(run, slotA.id) && !isLabWeaponEvolved(run, slotB.id)) {
      return run;
    }
    const fee = isSelf ? LAB_SELF_FUSE_COST : LAB_CROSS_FUSE_COST;
    if (run.coins < fee) return run;
    const keepIdx = Math.min(slotAOrIdx, slotBOrIdx);
    const dropIdx = Math.max(slotAOrIdx, slotBOrIdx);
    const fusedSlot: LabWeaponSlot = {
      uid: slotA.uid,
      id: slotA.id,
      evolvedBranch: slotA.evolvedBranch ?? slotB.evolvedBranch,
      unionPartnerId: slotB.id,
      unionId: isSelf ? `self:${slotA.id}` : crossUnion!.id,
      unionName: isSelf ? `Super ${LAB_WEAPON_MAP.get(slotA.id)?.name ?? slotA.id}` : crossUnion!.name,
    };
    const nextSlots = syncedSlots.filter((_, i) => i !== dropIdx).map((s, i) => (i === keepIdx ? fusedSlot : s));
    return {
      ...run,
      coins: run.coins - fee,
      weapons: nextSlots.map(s => s.id),
      weaponSlots: nextSlots,
    };
  }
  return run;
};

// ─── Relic & Card Predicates (Including Folded Relics & Orchard Immunity) ────

export const relicCount = (run: Pick<LabRunState, 'relics'>, id: string): number =>
  run.relics.filter(r => r === id).length;

/** Supports the 6 retired weapons now promoted to Relics (still reads legacy `weapons` if a test puts them there). */
const ownedGearCount = (run: Pick<LabRunState, 'weapons' | 'relics' | 'evolvedWeapons' | 'evolvedBranches' | 'weaponSlots'>, id: string): number =>
  relicCount(run, id) + labWeaponCount(run, id);

export const isLabCardMarked = (card: Card): boolean =>
  Boolean(card.marked || card.magnet || card.chest || card.bounty);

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
  if (card.material === 'steel') return !isBoardWipe;
  if (card.isTrapBomb || card.isTrapSpike || card.isCrystalLocked || card.locked) return !isBoardWipe;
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

export const targetLabBoardSize = (run: Pick<LabRunState, 'weapons' | 'relics' | 'attrs' | 'activeDares'>): number => {
  if (run.activeDares?.includes('tight_box_vow')) return LAB_MIN_BOARD;
  let size = 12 + run.attrs.boardSizeDelta;
  if (hasLabWeapon(run, 'field-stone')) size += 3;
  if (hasLabWeapon(run, 'trash-compactor')) size -= 3;
  if (hasLabWeapon(run, 'trash-compactor') && getLabWeaponEvoBranch(run as LabRunState, 'trash-compactor') === 'B') {
    size -= 3;
  }
  size -= relicCount(run, 'cramped-dynamite') * 3;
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
  coinMult: number;
  baseDamageMult: number;
  laserDamageMult: number;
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
  > & Partial<Pick<LabFightState, 'enemy' | 'baseAttributes' | 'nineLivesUsedThisFight'>>) | null,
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

  const marksCount = fight
    ? fight.board.filter(isLabCardMarked).length
    : (hasLabWeapon(run, 'magnet') ? (isLabWeaponEvolved(run, 'magnet') ? 3 : 2) : 0) +
      (hasLabWeapon(run, 'greedy-chest') ? 1 : 0) +
      (hasLabWeapon(run, 'pinata') ? 1 : 0);

  const aegisStartShields = labWeaponCount(run, 'aegis-ward') * (isLabWeaponEvolved(run, 'aegis-ward') ? 3 : 2);
  const tardigradeCount = relicCount(run, 'tardigrade-shell');
  const shields = fight
    ? fight.shields
    : Math.min(5, run.attrs.startingShields + aegisStartShields + tardigradeCount);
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
  const luckyBunnyCount = relicCount(run, 'lucky-bunny');
  const luck = Math.max(
    0,
    run.attrs.luck +
      fighterLuck +
      luckyCloverCount * 15 +
      loadedDiceCount * 25 +
      jackpotCrownCount * 25 +
      luckyBunnyCount * 15
  );
  const goldSpawnPct = Math.min(55, Math.floor(luck / 10) * 5);

  // ── CRIT % (First-Class 2× Crits + >100% 3× Super Crits!) ────────────────
  const sharpWhetstoneCount = relicCount(run, 'sharp-whetstone');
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

  const keenDaggerCrit = labWeaponCount(run, 'keen-dagger') * (getLabWeaponEvoBranch(run, 'keen-dagger') ? 45 : 35);
  const crossbowCrit = labWeaponCount(run, 'crossbow-sight') * (getLabWeaponEvoBranch(run, 'crossbow-sight') === 'A' ? 40 : 30);
  const sniperLensCrit = labWeaponCount(run, 'sniper-lens') * (getLabWeaponEvoBranch(run, 'sniper-lens') === 'A' ? 45 : getLabWeaponEvoBranch(run, 'sniper-lens') === 'B' ? 40 : 30);
  const glassLanceCount = ownedGearCount(run, 'glass-lance');
  const heartSiphonCount = ownedGearCount(run, 'heart-siphon');
  const understudyLeadActorCrit = getLabWeaponEvoBranch(run, 'understudy') === 'B' ? 30 : 0;

  const critPct = Math.max(
    0,
    (run.attrs.bonusCritPct ?? 0) +
      keenDaggerCrit +
      crossbowCrit +
      sniperLensCrit +
      glassLanceCount * 15 +
      heartSiphonCount * 15 +
      understudyLeadActorCrit +
      sharpWhetstoneCount * 25 +
      critShrapnelCount * 15 +
      critEchoCount * 15 +
      razorLinksCount * activeLinks * 15 +
      executionerCrownCount * 20 +
      (atFullHearts ? immortalBloomCount * 20 : 0) +
      devilsBargainCount * (1 + missingHearts) * 10 +
      flawlessCrystalCount * Math.min(3, flawlessStacks) * 5 +
      (fight?.tempCritBonusPct ?? 0)
  );
  const critMult =
    2.0 +
    (getLabWeaponEvoBranch(run, 'keen-dagger') === 'B' ? 0.5 : 0) +
    (getLabWeaponEvoBranch(run, 'sniper-lens') === 'B' ? 1.0 : 0) +
    (executionerCrownCount > 0 ? 0.25 : 0) +
    (run.attrs.bonusCritMultPct ?? 0) / 100;
  const luckyCritPct = critPct;

  // ── VITALITY SCALING ──────────────────────────────────────────────────────
  const titansHeartCount = relicCount(run, 'titans-heart');
  const vitalityBonusDmg =
    titansHeartCount * Math.max(0, run.hearts) * 4 +
    devilsBargainCount * (1 + missingHearts) * 15;

  const bonusBaseDmg = run.attrs.bonusBaseDmg ?? 0;
  const snowballDmg = hasLabWeapon(run, 'snowball') ? (run.attrs.snowballDmg ?? 0) : 0;

  // ── Relic & Specialist Counts ─────────────────────────────────────────────
  const copperCoilCount = relicCount(run, 'copper-coil');
  const prismShardCount = relicCount(run, 'prism-shard');
  const bouncerPinCount = relicCount(run, 'bouncer-pin');
  const rainbowFocusCount = relicCount(run, 'rainbow-focus');
  const voltPuristCount = relicCount(run, 'volt-purist');
  const uniquePuristCount = relicCount(run, 'unique-purist');
  const chromaSupernovaCount = relicCount(run, 'chroma-supernova');
  const omegaAnvilCount = relicCount(run, 'omega-anvil');
  const pureOpticsCount = relicCount(run, 'pure-optics-rig');
  const pureOpticsLocked = pureOpticsCount > 0;

  const crampedCount = relicCount(run, 'cramped-dynamite');
  const powderPurseCount = relicCount(run, 'powder-purse');
  const boltSurgeCount = relicCount(run, 'bolt-surge');
  const volatileTethersCount = relicCount(run, 'volatile-tethers');
  const coinBeamCount = relicCount(run, 'coin-beam');
  const gildedEmberCount = relicCount(run, 'gilded-ember');
  const goldenCatalystCount = relicCount(run, 'golden-catalyst');
  const holoFuseCount = relicCount(run, 'holo-fuse');
  const smeltersEchoCount = relicCount(run, 'smelters-echo');
  const chainReactionCount = relicCount(run, 'chain-reaction');
  const opticFocusCount = relicCount(run, 'optic-focus');
  const northernLightsCount = relicCount(run, 'northern-lights');
  const slimDeckBladeCount = relicCount(run, 'slim-deck-blade');
  const prismVeilCount = ownedGearCount(run, 'prism-veil');
  const shadingSageCount = relicCount(run, 'shading-sage');

  // ── BLAST % (Uncapped! Turned OFF if Pure Optics Rig is held!) ────────────
  const blastPowderBonus = labWeaponCount(run, 'blast-powder') * 35;
  const compactorBlast = labWeaponCount(run, 'trash-compactor') * 35;
  const blastPenalty =
    prismShardCount * 15 +
    volatileTethersCount * 15 +
    coinBeamCount * 15 +
    critEchoCount * 15;

  const blastPct = pureOpticsLocked
    ? 0
    : Math.max(
        0,
        run.attrs.bonusBlastPct +
          blastPowderBonus +
          compactorBlast +
          copperCoilCount * 35 +
          crampedCount * 45 +
          powderPurseCount * Math.floor(coinConvBasis / 90) * 5 +
          boltSurgeCount * Math.floor(boltCharge / 6) * 3 +
          jackpotCrownCount * Math.floor(luck / 10) * 5 +
          (fight?.tempBlastBonusPct ?? 0) -
          blastPenalty
      );

  // ── FIRE % (Uncapped! Turned OFF if Pure Optics Rig is held!) ─────────────
  const flintBonus = labWeaponCount(run, 'flint-spark') * 35;
  const firePenalty =
    copperCoilCount * 15 +
    bouncerPinCount * 15 +
    holoFuseCount * 10 +
    powderPurseCount * 15;

  const firePct = pureOpticsLocked
    ? 0
    : Math.max(
        0,
        run.attrs.bonusFirePct +
          flintBonus +
          crampedCount * 25 +
          gildedEmberCount * Math.floor(coinConvBasis / 75) * 5 +
          (fight?.tempFireBonusPct ?? 0) -
          firePenalty
      );

  // ── LASER % (Uncapped!) ───────────────────────────────────────────────────
  const prismRayBonus = labWeaponCount(run, 'prismatic-ray') * 30;
  const aegisLaser = labWeaponCount(run, 'aegis-ward') * shields * 15;
  const laserPenalty =
    smeltersEchoCount * 15 +
    critShrapnelCount * 10 +
    razorLinksCount * 10;

  const laserPct = Math.max(
    0,
    run.attrs.bonusLaserPct +
      prismRayBonus +
      aegisLaser +
      prismShardCount * 35 +
      coinBeamCount * Math.floor(coinConvBasis / 75) * 5 +
      jackpotCrownCount * Math.floor(luck / 10) * 5 +
      (fight?.tempLaserBonusPct ?? 0) -
      laserPenalty
  );

  // Count Laser weapons on belt for Optic Focus (+25% Laser damage per Laser weapon!)
  const laserWeaponCount = run.weapons.filter(wid => LAB_WEAPON_MAP.get(wid)?.produces.includes('laser')).length;
  const laserDamageMult =
    (1 + opticFocusCount * laserWeaponCount * 0.25 + pureOpticsCount * 0.75) *
    (northernLightsCount > 0 ? 1.6 : 1);

  // ── RICOCHET / BOUNCE % (Uncapped!) ───────────────────────────────────────
  const chaosShardBonus = labWeaponCount(run, 'chaos-shard') * (getLabWeaponEvoBranch(run, 'chaos-shard') === 'B' ? 50 : 35);
  const ricochetPct = Math.max(
    0,
    run.attrs.bonusRicochetPct +
      chaosShardBonus +
      bouncerPinCount * 35 +
      (fight?.tempRicochetBonusPct ?? 0)
  );

  // ── ECHO % (Includes Axolotl +12% start + persistent axolotlEchoBonus + Smelter's Echo!) ─
  const echoStoneBonus = labWeaponCount(run, 'echo-stone') * (getLabWeaponEvoBranch(run, 'echo-stone') === 'A' ? 40 : 25);
  const axolotlEcho = run.fighter === 'Axolotl' ? HERO.axolotlEcho + (run.axolotlEchoBonus ?? 0) : 0;
  const echoPct = Math.max(
    0,
    run.attrs.bonusEchoPct +
      (run.attrs.smeltersEchoPct ?? 0) +
      echoStoneBonus +
      axolotlEcho +
      goldenCatalystCount * Math.floor(coinConvBasis / 70) * 5 +
      boltSurgeCount * Math.floor(boltCharge / 6) * 3 +
      (atFullHearts ? immortalBloomCount * 15 : 0) +
      (fight?.tempEchoBonusPct ?? 0)
  );

  const holoPct = Math.max(0, run.attrs.bonusHoloPct);

  // ── HEAVY PURSE (UNCAPPED! Bug M2 fixed!) ─────────────────────────────────
  const heavyPurseCount = relicCount(run, 'heavy-purse');
  const heavyPurseBonus = heavyPurseCount * Math.floor(run.coins / 12);

  // ── COIN MULTIPLIER (Includes Orange Tabby ×0.5 & Dread Banner ×1.5!) ─────
  const tabbyCoinMult = run.fighter === 'Orange Tabby' ? HERO.tabbyCoinMult : 1;
  const glassVowCoinMult = run.activeDares?.includes('glass_vow') ? 1.35 : 1;
  const coinMult = Math.max(
    0.25,
    tabbyCoinMult *
      glassVowCoinMult *
      Math.pow(1.3, relicCount(run, 'midas-debt')) *
      Math.pow(1.5, dreadBannerCount) *
      (atFullHearts ? Math.pow(1.15, immortalBloomCount) : 1) *
      Math.pow(0.9, sharpWhetstoneCount + heavyPurseCount) *
      Math.pow(0.85, titansHeartCount) *
      Math.pow(0.8, omegaAnvilCount)
  );

  // ── GLOBAL BUILD DAMAGE MULTIPLIER (Unified across ALL channels — Bug B4!) ─
  const floorNaturalShading = Boolean(
    fight &&
      fight.enemy?.startTraits.includes('shading') &&
      (fight.baseAttributes ?? fight.activeAttributes).includes('shading')
  );
  const prismVeilMult =
    prismVeilCount > 0 && floorNaturalShading
      ? Math.pow(1.15, prismVeilCount)
      : 1;
  const shadingSageOverlapMult =
    shadingSageCount > 0 && floorNaturalShading ? Math.pow(1.1, shadingSageCount) : 1;
  const slimDeckRemoved = Math.max(0, 81 - (run.deck?.length ?? 81));
  const slimDeckMult = 1 + slimDeckBladeCount * slimDeckRemoved * 0.03;
  const steelOnBoard = fight ? fight.board.filter(c => c.material === 'steel').length : 0;
  const steelMult = steelOnBoard > 0 ? Math.pow(1.2, steelOnBoard) : 1;
  const flawlessMult = 1 + flawlessCrystalCount * Math.min(3, flawlessStacks) * 0.03;
  const permPctMult = 1 + (run.attrs.bonusMatchDmgPct ?? 0) / 100 + (run.attrs.bonusChainPct ?? 0) / 100;
  const glassFurnaceMult = Math.pow(1.4, relicCount(run, 'glass-furnace'));
  const nineLivesMult = fight?.nineLivesUsedThisFight ? 2.0 : 1;
  const compactorSingularityMult =
    boardSize <= 6 && getLabWeaponEvoBranch(run, 'trash-compactor') === 'B' ? 2.0 : 1;
  // Bandit Raccoon 9-Weapon Coat payoff: +6% damage per equipped Weapon (rewards packing the 9-slot trenchcoat!)
  const raccoonBeltMult = run.fighter === 'Bandit Raccoon' ? 1 + run.weapons.length * 0.06 : 1;

  const baseDamageMult = Math.max(
    0.25,
    glassFurnaceMult *
      permPctMult *
      flawlessMult *
      prismVeilMult *
      shadingSageOverlapMult *
      slimDeckMult *
      steelMult *
      nineLivesMult *
      compactorSingularityMult *
      raccoonBeltMult *
      (hasLabWeapon(run, 'echo-stone') ? 0.95 : 1) *
      Math.pow(0.95, luckyCloverCount) *
      Math.pow(0.8, chainReactionCount) *
      Math.pow(0.9, relicCount(run, 'midas-debt'))
  );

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
    laserDamageMult,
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
    rainbowDmgMult: 1 + rainbowFocusCount * 0.75,
    nonRainbowDmgMult: Math.max(0.25, Math.pow(0.5, rainbowFocusCount) * Math.pow(0.7, chromaSupernovaCount)),
    boltDmgMult: 1 + voltPuristCount * 0.15,
    nonBoltDmgMult: Math.max(0.25, Math.pow(0.5, voltPuristCount)),
    uniqueDmgMult: 1 + uniquePuristCount * 0.8,
    nonUniqueDmgMult: Math.max(0.25, Math.pow(0.75, uniquePuristCount)),
    cloneDmgMult: 1,
    nonCloneDmgMult: 1,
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
    ...(opts?.marked ? { marked: true, magnet: true } : {}),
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
      .map((c, idx) => (!c.locked && c.material !== 'steel' && !isSlotOrchard(c) ? idx : -1))
      .filter(idx => idx >= 0);
    if (plain.length < 3) return board;
    const out = [...board];
    const picked = shuffle(plain, rng);
    const [i, j, k] = picked;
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
  }

  const out = [...board];
  let selectable = out
    .map((c, idx) => (!c.locked && c.material !== 'steel' && !isSlotOrchard(c) ? idx : -1))
    .filter(idx => idx >= 0);
  if (selectable.length < 3) {
    selectable = out
      .map((c, idx) => (!c.locked && c.material !== 'steel' ? idx : -1))
      .filter(idx => idx >= 0);
  }
  if (selectable.length < 3) {
    for (let idx = 0; idx < out.length && selectable.length < 3; idx++) {
      if (!selectable.includes(idx)) {
        out[idx] = { ...out[idx], locked: false, material: out[idx].material === 'steel' ? 'paper' : out[idx].material };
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
      i => !isLabCardMarked(board[i]) && !isSlotOrchard(board[i]) && !exclude?.has(i)
    ),
    rng
  ).slice(0, count);
  for (const s of candidates) {
    board[s] = { ...board[s], marked: true, magnet: true };
  }
  return candidates;
};

/** Re-sync all card-attached slot pointers after gravity (Falling Tiles) or sorting (Neat Freak) — Bug B7! */
const resyncBoardMetadataSlots = (fight: LabFightState): void => {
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
 * Deletes all live `Math.min(3)` / `Math.min(2)` proc caps (C1-C6)!
 */
export const resolveSeqProcCount = (
  effPct: number,
  freeProcs: number,
  rng: () => number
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
  const extra = rem > 0 && rng() * 100 < rem ? 1 : 0;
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
  const floorTraitPlan = generateRunTraitPlan(seed, difficulty, requiredTraits, opts?.isFirstRun ?? false);

  // Pre-roll climb alien roster (Floors 1-5) & Peak Boss (Floor 6) deterministically from seed!
  const usedSlugs = new Set<string>();
  const floorEnemySlugs: Record<number, string> = {};
  for (let f = 1; f <= 5; f++) {
    const alien = pickAlienForFloor(f, seed, difficulty, usedSlugs);
    floorEnemySlugs[f] = alien.slug;
    usedSlugs.add(alien.slug);
  }
  const selectedBossSlug = pickBossForRun(seed).slug;

  const maxHearts = passive.maxHearts ?? HERO.defaultMaxHearts;
  const maxWeapons = passive.maxWeapons ?? HERO.defaultMaxWeapons;
  const weapons = [...passive.starterWeapons];
  const weaponSlots: LabWeaponSlot[] = weapons.map((id, idx) => ({ uid: `slot-${idx}-${id}`, id }));
  const deck = createInitialLabDeck(rng);

  const initialRun: LabRunRuntimeState = {
    runId: `lab-${seed}-${passive.id}`,
    seed,
    rngState: rngHolder.rngState,
    presetId: passive.id,
    fighter,
    difficulty,
    unlockedItems: [...(opts?.unlockedItems ?? [])],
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
    },
  };
  return initialRun;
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
        stats: { ...run.stats },
        floorDamageHistoryLen: run.floorDamageHistory?.length ?? 0,
        rngState: run.rngState,
      };

  const nextRun: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    weaponSlots: syncWeaponSlots(run),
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
    relicCount(nextRun, 'dread-banner') * 0.2 +
    relicCount(nextRun, 'cursed-hook') * 0.05;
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

  // Field Stone stamps permanent bottom-row opening Spot Power
  const fieldCopies = labWeaponCount(nextRun, 'field-stone');
  if (fieldCopies > 0) {
    const add = 3 * fieldCopies;
    for (let s = Math.max(0, boardSize - LAB_GRID_COLS); s < boardSize; s++) {
      slotPower[s] = (slotPower[s] ?? 0) + add;
    }
  }

  // Cairn Turtle: Middle Spot permanently pinned to slot 4 (Bug B5 fixed!)
  const cairnSlot = nextRun.cairnSlot ?? (nextRun.fighter === 'Cairn Turtle' ? HERO_CAIRN_SLOT : undefined);
  if (nextRun.fighter === 'Cairn Turtle' && cairnSlot !== undefined) {
    slotPower[cairnSlot] = Math.max(slotPower[cairnSlot] ?? 0, HERO.turtleStart);
  }

  const openingSlotPower = [...slotPower];
  const openingStats = computeLabLiveStats(nextRun);

  // Draw opening board via persistent 81-card `deckEngine.ts` draw pile (preserving mutations, wilds & Cursed Chests!)
  const canonicalDeck =
    nextRun.deck && nextRun.deck.length > 0 ? nextRun.deck : createInitialRunDeck(rng);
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

  // Double-Dip Sap boosts Sticky charges by +1 on floor open
  const sapCount = relicCount(nextRun, 'double-dip-sap');
  if (sapCount > 0) {
    for (let i = 0; i < board.length; i++) {
      if ((board[i].stickyCharges ?? 0) > 0 || (board[i].health ?? 1) > 1) {
        const cur = board[i].stickyCharges ?? board[i].health ?? 2;
        board[i] = { ...board[i], stickyCharges: cur + sapCount, health: cur + sapCount };
      }
    }
  }

  // Opening Holo cards from high Holo %
  const openingHoloCount = Math.min(3, Math.floor(openingStats.holoPct / 35));
  for (const s of shuffle(Array.from({ length: boardSize }, (_, i) => i), rng).slice(0, openingHoloCount)) {
    board[s] = { ...board[s], holo: true };
  }

  // Helper to pick an open non-Orchard slot for board toys
  const pickOpenSlot = (exclude?: ReadonlySet<number>): number | null => {
    const avail = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].locked && !exclude?.has(i)
      ),
      rng
    );
    return avail[0] ?? null;
  };

  // Magnet & Crossbow Sight opening Marks
  if (hasLabWeapon(nextRun, 'magnet')) {
    const wantMarks = getLabWeaponEvoBranch(nextRun, 'magnet') === 'A' ? 3 : 2;
    stampFreshMarks(board, wantMarks, rng);
  } else if (hasLabWeapon(nextRun, 'crossbow-sight')) {
    stampFreshMarks(board, getLabWeaponEvoBranch(nextRun, 'crossbow-sight') === 'A' ? 2 : 1, rng);
  }

  // Greedy Chest (Orchard Harvest crop)
  if (hasLabWeapon(nextRun, 'greedy-chest')) {
    const cSlot = pickOpenSlot();
    if (cSlot !== null) {
      board[cSlot] = {
        ...board[cSlot],
        orchardKind: 'greedy_chest',
        orchardStacks: 0,
        chest: 20,
        bonusMoney: (board[cSlot].bonusMoney ?? 0) + 5,
      };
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

  // Prism Chrysalis (New Relic — Orchard Harvest 0/3!)
  if (relicCount(nextRun, 'prism-chrysalis') > 0) {
    const pcSlot = pickOpenSlot();
    if (pcSlot !== null) {
      board[pcSlot] = { ...board[pcSlot], orchardKind: 'chrysalis', orchardStacks: 0 };
    }
  }

  // Piñata opening Sticky card (Evo B Powder Keg hangs 2 Piñatas so you can match 2 together!)
  if (hasLabWeapon(nextRun, 'pinata')) {
    const wantPinatas = getLabWeaponEvoBranch(nextRun, 'pinata') === 'B' ? 2 : 1;
    const pickedP = new Set<number>();
    for (let k = 0; k < wantPinatas; k++) {
      const pSlot = pickOpenSlot(pickedP);
      if (pSlot !== null) {
        pickedP.add(pSlot);
        const hits = 2 + sapCount;
        board[pSlot] = { ...board[pSlot], health: hits, stickyCharges: hits, bounty: 80 };
      }
    }
  }

  // Mirror Splitter (New Shop Weapon — places 2 [or 3 Evo A] Mirror cards!)
  if (hasLabWeapon(nextRun, 'mirror-splitter')) {
    const wantMirrors = getLabWeaponEvoBranch(nextRun, 'mirror-splitter') === 'A' ? 3 : 2;
    const mirrorSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(i => !isSlotOrchard(board[i]) && board[i].material !== 'steel'),
      rng
    ).slice(0, wantMirrors);
    for (const ms of mirrorSlots) {
      const st = board[ms].stamps ?? [];
      if (!st.includes('mirror')) board[ms] = { ...board[ms], stamps: [...st, 'mirror'] };
    }
  }

  // Proximity Mine (New Shop Weapon — plants 2 [or 3 Evo A] Mine cards!)
  if (hasLabWeapon(nextRun, 'proximity-mine')) {
    const wantMines = getLabWeaponEvoBranch(nextRun, 'proximity-mine') === 'A' ? 3 : 2;
    const mineSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(i => !isSlotOrchard(board[i]) && board[i].material !== 'steel'),
      rng
    ).slice(0, wantMines);
    for (const ms of mineSlots) {
      const st = board[ms].stamps ?? [];
      if (!st.includes('powder')) board[ms] = { ...board[ms], stamps: [...st, 'powder'] };
    }
  }

  // Oil Canister (New Shop Weapon — coats 2 [or 3 Evo A] spots in Oil Slick!)
  const oiledSlots: number[] = [];
  if (hasLabWeapon(nextRun, 'oil-canister')) {
    const wantOil = getLabWeaponEvoBranch(nextRun, 'oil-canister') === 'A' ? 3 : 2;
    const picked = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(i => !isSlotOrchard(board[i])),
      rng
    ).slice(0, wantOil);
    for (const os of picked) {
      oiledSlots.push(os);
      const st = board[os].stamps ?? [];
      if (!st.includes('oil')) board[os] = { ...board[os], stamps: [...st, 'oil'] };
    }
  }

  // Wild Card opening roll (Bug B9: strictly 5%/card capped at 15%, max 1 Full Wild, NO free Holo!)
  if (hasLabWeapon(nextRun, 'wild-card')) {
    const wildBranch = getLabWeaponEvoBranch(nextRun, 'wild-card');
    if (wildBranch === 'A') {
      // Trait Weaver: guarantees 1 opening Single-Trait Wildcard (full damage!)
      const wSlot = pickOpenSlot();
      const pickAttr = pickOne(baseAttributes, rng);
      if (wSlot !== null && (pickAttr === 'color' || pickAttr === 'shape' || pickAttr === 'number' || pickAttr === 'shading')) {
        board[wSlot] = { ...board[wSlot], wildMask: { [pickAttr]: true } };
      }
    } else {
      const wildChance = Math.min(0.15, 0.05 * labWeaponCount(nextRun, 'wild-card'));
      if (rng() < wildChance) {
        const wSlot = pickOpenSlot();
        if (wSlot !== null) {
          board[wSlot] = { ...board[wSlot], isWild: true }; // NO free Holo!
        }
      }
    }
  }

  // Field Stone Branch B (Horizon Monolith): opening cards arrive Sticky!
  if (getLabWeaponEvoBranch(nextRun, 'field-stone') === 'B') {
    for (let i = 0; i < board.length; i++) {
      if (!isSlotOrchard(board[i])) {
        const cur = Math.max(2, board[i].stickyCharges ?? board[i].health ?? 1);
        board[i] = { ...board[i], stickyCharges: cur, health: cur };
      }
    }
  }

  // Corgi Golden Ball: place 1 Golden Ball on a guaranteed-solvable Class M card!
  let goldenBallSlot: number | null = null;
  let goldenBallCardId: string | null = null;
  if (nextRun.fighter === 'Corgi') {
    const bSlot = pickOpenSlot();
    if (bSlot !== null) {
      goldenBallSlot = bSlot;
      goldenBallCardId = board[bSlot].id;
      board[bSlot] = { ...board[bSlot], isGoldenBall: true };
    }
  }

  // Initialize Active Enemy Runtime (`enemyEngine.ts` — strictly 0 traps on Standard!)
  const enemyRuntime = createEnemyRuntimeState(enemy, nextRun.difficulty, { boardLen: board.length });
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
  if (activeAbilities.includes('boss_all_brains')) {
    const bSlots = shuffle(
      Array.from({ length: boardSize }, (_, i) => i).filter(
        i => !isSlotOrchard(board[i]) && board[i].material !== 'steel' && !board[i].locked
      ),
      rng
    ).slice(0, 2);
    for (const bs of bSlots) {
      board[bs] = { ...board[bs], isBrainCard: true };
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

  // Arm Bombed Chest Dare on a guaranteed solvable non-Orchard slot (Challenging & Big Brain ONLY!)
  const diffCfg = labDifficulty(nextRun.difficulty);
  if (diffCfg.trapsEnabled && nextRun.activeDares?.includes('bombed_chest')) {
    const solvableSlot = openingSolv.witnessSet.find(
      s => board[s] && !isSlotOrchard(board[s]) && board[s].material !== 'steel' && !board[s].locked
    );
    if (solvableSlot !== undefined) {
      const baseFuse = diffCfg.id === 'big_brain' ? BOMBED_CHEST_FUSE_BB_MS : BOMBED_CHEST_FUSE_CHAL_MS;
      const slothBonus = nextRun.fighter === 'Sleepy Sloth' ? HERO.slothStallBufferMs : 0;
      board[solvableSlot] = { ...board[solvableSlot], isTrapBomb: true, chest: Math.max(15, board[solvableSlot].chest ?? 15) };
      dareRuntime.bombedChest = {
        slot: solvableSlot,
        cardId: board[solvableSlot].id,
        armedAtMs: 0,
        fuseMs: baseFuse + slothBonus,
      };
    }
  }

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

  // Starting Overshields (Glass Vow dare suppresses Shields ONLY on the Vow floor!)
  const aegisShields = labWeaponCount(nextRun, 'aegis-ward') * (isLabWeaponEvolved(nextRun, 'aegis-ward') ? 3 : 2);
  const tardigradeShields = relicCount(nextRun, 'tardigrade-shell');
  const shields = dareRuntime.glassVowActiveThisFloor
    ? 0
    : Math.min(5, nextRun.attrs.startingShields + aegisShields + tardigradeShields);

  // Hidden Treasure Chest behind a card (33% base -> 100% Dread Banner)
  const chestChancePct = computeLabHiddenChestChancePct(openingStats.luck, nextRun);
  let hiddenChestSlot: number | null = null;
  if (typeof opts?.forceHiddenChestSlot === 'number' && opts.forceHiddenChestSlot >= 0 && opts.forceHiddenChestSlot < boardSize) {
    hiddenChestSlot = Math.floor(opts.forceHiddenChestSlot);
  } else if (rng() * 100 < chestChancePct && nextRun.floor !== LAB_FINAL_FLOOR) {
    const cleanSlots = Array.from({ length: boardSize }, (_, i) => i).filter(i => !isLabCardMarked(board[i]) && !board[i].locked);
    const pool = cleanSlots.length > 0 ? cleanSlots : Array.from({ length: boardSize }, (_, i) => i);
    hiddenChestSlot = pickOne(pool, rng);
  }

  // Sly Fox clocks start 25% shorter (`clockStartMult = 0.75`)
  const clockStartMult = nextRun.clockStartMult ?? getLabFighterPassive(nextRun.fighter).clockStartMult ?? 1;
  const floorTimerMs = Math.max(30_000, Math.round(enemy.timerSec * clockStartMult) * 1000);

  const fight: LabFightRuntimeState = {
    floor: nextRun.floor,
    enemy,
    foeHp: effectiveMaxHp,
    foeMaxHp: effectiveMaxHp,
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
    linkMenderUsedThisFight: false,
    bingoStampedSlots: [],
    bingoCount: 0,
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
    cardSeq: seqRef.cardSeq,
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

  return { run: nextRun, fight };
};

/**
 * Retry the current floor after a defeat (up to `LAB_MAX_RETRIES` = 2 per climb).
 * Preserves Hints, Big-Brain challengeProgress, deck, weaponSlots, mastery & hero counters cleanly (Bug B8)!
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
    // Restore exact pre-floor Hints on Retry so hints spent during a failed attempt aren't lost
    // (still resets to `snap.hints` so retrying can never farm extra hints earned mid-floor!)
    hints: snap ? snap.hints : run.hints,
    weapons: snap?.weapons ? [...snap.weapons] : [...run.weapons],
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
  });

  let nextRun: LabRunState = enemyRes.run ? { ...enemyRes.run, attrs: { ...enemyRes.run.attrs }, stats: { ...enemyRes.run.stats } } : { ...run, attrs: { ...run.attrs }, stats: { ...run.stats } };
  let nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    ...enemyRes.fight,
    enemyRuntime: enemyRes.enemyRuntime,
    streak: 0,
  };

  // Re-sync board metadata & solvency if Board Shrinker / Void-Maw removed a card
  if (enemyRes.boardShrunkBy > 0) {
    resyncBoardMetadataSlots(nextFight);
    if (nextFight.deckState) {
      const rng = () => nextLabRand(nextRun);
      const solv = resolveDeckSafeSolvency(nextFight.board, nextFight.deckState, nextFight.activeAttributes, {
        simplifiedTrait: nextFight.simplifiedTrait,
        requireOrchardFree: true,
        rng,
      });
      nextFight.board = solv.board;
      nextFight.deckState = solv.deckState;
      nextRun.deck = solv.deckState.deck;
      resyncBoardMetadataSlots(nextFight);
    }
  }

  const shielded = enemyRes.shieldsBroken > 0 && enemyRes.heartsLost === 0;

  if (shielded) {
    const tardi = relicCount(nextRun, 'tardigrade-shell');
    if (enemyRes.tardigradeTriggered && tardi > 0) {
      const live = computeLabLiveStats(nextRun, nextFight);
      const traitMult = activeTraitMultiplier(nextFight.baseAttributes.length);
      const ricDmg = Math.round(36 * live.procDamageMult * traitMult * tardi);
      const lasDmg = Math.round(36 * live.procDamageMult * live.laserDamageMult * traitMult * tardi);
      const counterDmg = ricDmg + lasDmg;
      const nextFoeHp = Math.max(0, nextFight.foeHp - counterDmg);
      const foeWon = nextFoeHp <= 0;
      const chainId = nextFight.lastChainId + 1;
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
          affectedSlots: Array.from({ length: Math.min(3, nextFight.board.length) }, (_, i) => i),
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
          affectedSlots: rowSlotsOf(0, nextFight.board.length),
          vfx: 'beam',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'laser',
          sound: 'laser',
        },
      ];
      nextRun = {
        ...nextRun,
        stats: {
          ...nextRun.stats,
          totalDamage: nextRun.stats.totalDamage + counterDmg,
          totalRicochets: nextRun.stats.totalRicochets + tardi,
          totalLasers: nextRun.stats.totalLasers + tardi,
          biggestChainDamage: Math.max(nextRun.stats.biggestChainDamage, counterDmg),
          longestChainSteps: Math.max(nextRun.stats.longestChainSteps, counterSteps.length),
        },
      };
      nextFight = {
        ...nextFight,
        foeHp: nextFoeHp,
        damageDealt: nextFight.damageDealt + counterDmg,
        biggestChainDamage: Math.max(nextFight.biggestChainDamage, counterDmg),
        longestChainSteps: Math.max(nextFight.longestChainSteps, counterSteps.length),
        ricochetsThisFight: nextFight.ricochetsThisFight + tardi,
        lasersThisFight: nextFight.lasersThisFight + tardi,
        sourceDamage: {
          ...nextFight.sourceDamage,
          'relic:tardigrade-shell': (nextFight.sourceDamage['relic:tardigrade-shell'] ?? 0) + counterDmg,
        },
        sourceTriggers: {
          ...nextFight.sourceTriggers,
          'relic:tardigrade-shell': (nextFight.sourceTriggers['relic:tardigrade-shell'] ?? 0) + 1,
        },
        lastChain: counterSteps,
        lastChainId: chainId,
        lastChainTotalDamage: counterDmg,
        lastChainTotalCoins: 0,
        status: foeWon ? 'won' : nextFight.status,
      };
    }
    return { run: nextRun, fight: nextFight, shielded: true, defeated: false, events: enemyRes.events };
  }

  // Unshielded mistake: Snowball halves, Flawless Crystal resets
  nextRun.attrs.snowballDmg = Math.floor((nextRun.attrs.snowballDmg ?? 0) / 2);
  nextFight.flawlessStacks = 0;

  if (enemyRes.revivedBy === 'nine-lives') {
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
    nextFight = {
      ...nextFight,
      sourceTriggers: { ...nextFight.sourceTriggers, 'relic:nine-lives': (nextFight.sourceTriggers['relic:nine-lives'] ?? 0) + 1 },
      lastChain: [landed],
      lastChainId: nextFight.lastChainId + 1,
      lastChainTotalDamage: 0,
      lastChainTotalCoins: 0,
    };
    return { run: nextRun, fight: nextFight, shielded: false, phoenixSaved: true, defeated: false, events: enemyRes.events };
  }

  if (enemyRes.revivedBy === 'phoenix-feather') {
    const live = computeLabLiveStats(nextRun, nextFight);
    const traitMult = activeTraitMultiplier(nextFight.baseAttributes.length);
    const rescueDmg = Math.round(48 * live.procDamageMult * traitMult);
    const nextFoeHp = Math.max(0, nextFight.foeHp - rescueDmg);
    const foeWon = nextFoeHp <= 0;
    const rescueStep: ChainStep = {
      id: `phoenix-${nextFight.lastChainId + 1}`,
      kind: 'heal',
      sourceRef: 'relic:phoenix-feather',
      sourceName: 'Phoenix Feather',
      icon: 'lorc/feather',
      accent: '#EA580C',
      causeText: `Survived at 1 heart and fired a free Blast (+${rescueDmg} damage)!`,
      badge: `1 ♥ · +${rescueDmg}`,
      damageDelta: rescueDmg,
      coinsDelta: 0,
      affectedSlots: Array.from({ length: Math.min(6, nextFight.board.length) }, (_, i) => i),
      vfx: 'explosion',
      weaponVoiceId: 'blast-powder',
      highlightAttr: 'vitality',
      sound: 'blast',
    };
    nextRun = {
      ...nextRun,
      stats: {
        ...nextRun.stats,
        totalDamage: nextRun.stats.totalDamage + rescueDmg,
        totalBlasts: nextRun.stats.totalBlasts + 1,
        totalHeals: (nextRun.stats.totalHeals ?? 0) + 1,
      },
    };
    nextFight = {
      ...nextFight,
      foeHp: nextFoeHp,
      damageDealt: nextFight.damageDealt + rescueDmg,
      blastsThisFight: nextFight.blastsThisFight + 1,
      healsThisFight: nextFight.healsThisFight + 1,
      sourceDamage: {
        ...nextFight.sourceDamage,
        'relic:phoenix-feather': (nextFight.sourceDamage['relic:phoenix-feather'] ?? 0) + rescueDmg,
      },
      sourceTriggers: {
        ...nextFight.sourceTriggers,
        'relic:phoenix-feather': (nextFight.sourceTriggers['relic:phoenix-feather'] ?? 0) + 1,
      },
      lastChain: [rescueStep],
      lastChainId: nextFight.lastChainId + 1,
      lastChainTotalDamage: rescueDmg,
      lastChainTotalCoins: 0,
      status: foeWon ? 'won' : nextFight.status,
    };
    return { run: nextRun, fight: nextFight, shielded: false, phoenixSaved: true, defeated: false, events: enemyRes.events };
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
      lastFloorSourceDamage: { ...nextFight.sourceDamage },
      lastFloorSourceCoins: { ...nextFight.sourceCoins },
      lastFloorSourceTriggers: { ...nextFight.sourceTriggers },
      floorDamageHistory: [
        ...(nextRun.floorDamageHistory ?? []),
        {
          floor: nextFight.floor,
          foeName: nextFight.enemy.name,
          totalDamage: nextFight.damageDealt,
          bySource: { ...nextFight.sourceDamage },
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
 *  - Scales clock drain by hero `clockSpeedMult` (Sleepy Sloth `0.5×`) & Chrono-Architect Zero (`1.5×` Fast / `0×` Freeze)
 *  - Pauses clock & all stall/bomb/dare fuses cleanly while `opts.isChainPlaying` is true!
 *  - Drives `tickEnemyAbilities` (0 traps on Standard!) & `tickCrimsonDareTimers`
 */
export const tickLabFightEnemy = (
  fight: LabFightState,
  run: LabRunState,
  deltaMs: number,
  opts?: {
    isChainPlaying?: boolean;
    partySize?: number;
    serverEpochMs?: number;
    coopMode?: boolean;
  }
): TickLabFightEnemyResult => {
  const safeDelta = Math.max(0, Math.round(deltaMs));
  if (fight.status !== 'playing' || safeDelta === 0) {
    const rt = asFightRt(fight).enemyRuntime;
    const chronoPhase = rt?.activeAbilities.includes('boss_chrono_zero')
      ? getChronoArchitectPhase(opts?.serverEpochMs ?? fight.elapsedMs)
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
      serverEpochMs: opts?.serverEpochMs,
      coopMode: opts?.coopMode,
    }
  );

  nextRun = enemyTick.run
    ? { ...asRunRt(nextRun), ...enemyTick.run, attrs: { ...enemyTick.run.attrs }, stats: { ...enemyTick.run.stats } }
    : nextRun;
  let nextFight: LabFightRuntimeState = {
    ...asFightRt(fight),
    ...enemyTick.fight,
    enemyRuntime: enemyTick.enemyRuntime,
  };

  // Drain floor clock (paused during chain playback; scaled by Sleepy Sloth 0.5× & Chrono-Architect phase!)
  if (!opts?.isChainPlaying) {
    const heroClockMult = nextRun.clockSpeedMult ?? getLabFighterPassive(nextRun.fighter).clockSpeedMult ?? 1;
    const chronoClockMult = enemyTick.chronoPhase ? enemyTick.chronoPhase.clockSpeedMult : 1;
    const drain = Math.round(safeDelta * heroClockMult * chronoClockMult);
    nextFight.timeLeftMs = Math.max(0, nextFight.timeLeftMs - drain);
  }

  // Re-sync board metadata & solvency if enemy board shrink / frost / chrono freeze / bomb modified board
  if (
    enemyTick.events.some(
      e => e.type === 'board_shrink' || e.type === 'frost_lock' || e.type === 'bomb_plant' || e.type === 'chrono_shift'
    )
  ) {
    resyncBoardMetadataSlots(nextFight);
    if (nextFight.deckState) {
      const mandatorySlot = nextFight.dareRuntime?.lethalTrap?.slot ?? enemyTick.enemyRuntime.activeBombs[0]?.slot ?? null;
      const solv = resolveDeckSafeSolvency(nextFight.board, nextFight.deckState, nextFight.activeAttributes, {
        simplifiedTrait: nextFight.simplifiedTrait,
        mandatoryTargetSlot: mandatorySlot,
        requireOrchardFree: true,
        rng,
      });
      nextFight.board = solv.board;
      nextFight.deckState = solv.deckState;
      nextRun.deck = solv.deckState.deck;
      resyncBoardMetadataSlots(nextFight);
    }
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

  const timedOut = !opts?.coopMode && nextFight.timeLeftMs <= 0;
  const caged = Boolean(nextFight.caged || dareTick.caged);
  const defeated = !caged && (nextFight.status === 'lost' || nextRun.hearts <= 0 || timedOut || dareTick.instantDefeat);

  if (defeated) {
    nextFight.status = 'lost';
    nextRun = {
      ...nextRun,
      phase: 'defeat',
      lastFloorNumber: nextFight.floor,
      lastFloorEnemyName: nextFight.enemy.name,
      lastFloorHistory: nextFight.matchHistory,
      lastFloorSourceDamage: { ...nextFight.sourceDamage },
      lastFloorSourceCoins: { ...nextFight.sourceCoins },
      lastFloorSourceTriggers: { ...nextFight.sourceTriggers },
      floorDamageHistory: [
        ...(nextRun.floorDamageHistory ?? []),
        {
          floor: nextFight.floor,
          foeName: nextFight.enemy.name,
          totalDamage: nextFight.damageDealt,
          bySource: { ...nextFight.sourceDamage },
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
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef, run.deck);
    resyncBoardMetadataSlots(fight);
    fight.cardSeq = seqRef.cardSeq;
    traitShifted = true;
  }
  return { run, fight, traitShifted };
};

/**
 * Apply an incoming Co-Op combat gift from a teammate (`heal`, `wild_card`, `cleanse`).
 * Bug B8 SEALED: `'wild_card'` stamps 1 Holo Wild-Color card (`wildMask: { color: true }`) — ZERO Hint leak!
 */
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
    const board: LabCard[] = [...fight.board];
    const targetIdx = board.findIndex(c => !c.holo && !isSlotOrchard(c) && c.material !== 'steel');
    const idx = targetIdx >= 0 ? targetIdx : 0;
    if (board[idx]) {
      board[idx] = {
        ...board[idx],
        holo: true,
        wildMask: { ...(board[idx].wildMask ?? {}), color: true },
        bonusPoints: (board[idx].bonusPoints ?? 0) + 6,
      };
    }
    return {
      run, // ZERO Hint leak!
      fight: { ...fight, board },
      label: '+1 Holo Wild-Color Card from Ally!',
    };
  }
  const nextFight = { ...fight, shields: Math.min(5, fight.shields + 1) };
  addFightClockMs(nextFight, 6000);
  return {
    run,
    fight: nextFight,
    label: '+1 Shield & +6s from Ally!',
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
  sourceRefOverride?: string;
  sourceNameOverride?: string;
  isMirrorWave?: boolean;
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
  opts?: LabMatchOptions & { coopMode?: boolean; partySize?: number }
): ResolveLabMatchResult => {
  if (prevFight.status !== 'playing' || selectedCards.length !== 3) {
    return { valid: false, run: prevRun, fight: prevFight, steps: [], totalDamage: 0, totalCoins: 0, foeDefeated: false, isRainbow: false };
  }

  // Locate live LabCards on the board (so wildMask / material / orchard metadata are authoritative)
  const liveSelected: LabCard[] = [];
  for (const sc of selectedCards) {
    const found = prevFight.board.find(bc => bc.id === sc.id);
    liveSelected.push(found ?? (sc as LabCard));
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
  // Ensure enemyRuntime exists for active enemy filtering & post-Set abilities (`enemyEngine.ts`)
  if (!fight.enemyRuntime) {
    fight.enemyRuntime = createEnemyRuntimeState(fight.enemy, run.difficulty, { boardLen: fight.board.length });
  }
  const hasActiveEnemyDamageFilter = Boolean(
    fight.enemyRuntime &&
      (fight.enemyRuntime.activeAbilities.some(
        a =>
          a === 'thick_shell' ||
          a === 'boss_tri_hydra' ||
          a === 'boss_all_brains' ||
          a === 'boss_quill_star' ||
          a === 'boss_chrono_zero'
      ) ||
        fight.enemyRuntime.colorTaxedColor !== null ||
        fight.enemyRuntime.modifiers.includes('no_repeat_mimic'))
  );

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
  let totalBlastsThisSet = 0;
  let totalFiresForEnemyCtx = 0;
  let totalWipesThisSet = 0;
  let anyCritThisSet = false;
  const aoeHitSlotsThisSet = new Set<number>();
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

  // Increment Weapon Mastery progress (doubled by Master's Anvil & Panda's 3-slot focus!)
  const addWeaponMastery = (weaponId: string, amount = 1) => {
    if (!run.weapons.includes(weaponId) || run.evolvedWeapons.includes(weaponId)) return;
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
  const pushStep = (sInput: Omit<ChainStep, 'id'>, stepOpts?: { bypassEnemyFilter?: boolean }) => {
    let s = sInput;
    if (s.damageDelta > 0 && hasActiveEnemyDamageFilter && !stepOpts?.bypassEnemyFilter) {
      const filtered = applyEnemyDamageFilter(s.damageDelta, fight, {
        ...activeEnemyFilterCtx,
        isCrit: Boolean(s.isCrit),
      });
      fight.enemyRuntime = filtered.enemyRuntime;
      if (filtered.damage !== s.damageDelta) {
        s = {
          ...s,
          damageDelta: filtered.damage,
          ...(filtered.notes.length > 0 ? { causeText: `${s.causeText} (${filtered.notes[0]})` } : {}),
        };
      }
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
          sourceName: 'Mega Cascade!',
          causeText: 'Massive chain folded cleanly (100% damage & coins preserved)!',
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
    anyCritThisSet = true;
    return { dmg: Math.round(rawDmg * mult), isCrit: true, isSuperCrit, mult };
  };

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
    const isFastMatch = !isEcho && (fight.matches === 0 || sinceLastMs <= LAB_FAST_MATCH_MS);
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
        fight.flawlessStacks = Math.min(3, (fight.flawlessStacks ?? 0) + 1);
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
        run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + (evoSnow === 'B' ? 7 : 3) * snowCopies;
        addWeaponMastery('snowball', 1);
      }
      // Track general per-Set mastery on equipped weapons
      for (const wid of new Set(run.weapons)) {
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
      allSameShape,
      allCircles,
      allBolts,
      allOrange,
      isAllUnique,
    } = t;

    // Bug B6 FIXED: Thunderhead strictly guards `t.shapeActive` & NEVER turns non-Bolt Sets into All-Bolt!
    const wildsInMatch = liveCards.filter(c => c.isWild).length;
    const usedFullWildThisSet = isEcho ? openingUsedFullWild : (Boolean(opts?.usedFullWild) || wildsInMatch > 0);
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
    const laneMult =
      (isRainbow ? statsBefore.rainbowDmgMult : statsBefore.nonRainbowDmgMult) *
      (allBolts ? statsBefore.boltDmgMult : statsBefore.nonBoltDmgMult) *
      (isAllUnique ? statsBefore.uniqueDmgMult : statsBefore.nonUniqueDmgMult);

    // Polar Opposites (folded relic): zero shared colors or zero shared shapes with previous Set -> ×1.6!
    const polarCount = ownedGearCount(run, 'polar-opposites');
    const prevColors = fight.prevMatchColors ?? [];
    const prevShapes = fight.prevMatchShapes ?? [];
    const nonWildMatched = liveCards.filter(c => !c.isWild);
    const polarZeroColor =
      colorActive && prevColors.length > 0 && nonWildMatched.length > 0 && nonWildMatched.every(c => !prevColors.includes(c.color));
    const polarZeroShape =
      t.shapeActive && prevShapes.length > 0 && nonWildMatched.length > 0 && nonWildMatched.every(c => !prevShapes.includes(c.shape));
    const polarActive = polarCount > 0 && (polarZeroColor || polarZeroShape);
    const polarDmgMult = polarActive ? Math.pow(1.35, polarCount) : 1;
    const polarCritBonus = polarActive ? 15 * polarCount : 0;

    // Glass cards manually matched: 2^g whole-chain damage!
    const glassMatchedCount = liveCards.filter(c => c.material === 'glass').length;
    const glassManualMult = glassMatchedCount > 0 ? Math.pow(2, glassMatchedCount) : 1;

    // Gold Foil cards manually matched: 2^g coins on Pass 0!
    const goldFoilMatchedCount = liveCards.filter(c => c.material === 'gold').length;
    const goldFoilCoinMult = goldFoilMatchedCount > 0 ? Math.pow(2, goldFoilMatchedCount) : 1;

    // Boss Hunter (`silver-bullet`): +25% damage vs Elites & Bosses across the whole chain!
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
      const scytheMult = relicCount(run, 'harvest-scythe') > 0 ? 2 : 1;
      chrysalisHarvestMult = Math.pow(3, ripeChrysalisSlots.length) * (scytheMult > 1 ? 2 : 1);
    }

    // Echo multiplier (`High Tide` ×1.5 & `Echo Stone Evo B` ×1.3)
    const echoStoneB = getLabWeaponEvoBranch(run, 'echo-stone') === 'B';
    const echoDmgMult = isEcho
      ? (relicCount(run, 'high-tide') > 0 ? 1.35 : 1) * (echoStoneB ? 1.3 : 1) * echoOverchargeMult
      : 1;

    // Weapon Evo B situational whole-chain doublers (`Clone Mirror B`, `Paint Roller B`, `Wild Card B Joker's Deal`)
    const cloneMirrorBMult =
      t.isAllSameEverything && getLabWeaponEvoBranch(run, 'clone-mirror') === 'B' ? 2 : 1;
    const paintRollerBMult =
      colorActive && allSameColor && getLabWeaponEvoBranch(run, 'paint-roller') === 'B' ? 2 : 1;
    const wildJokerDoubleActive = !isEcho && !usedFullWildThisSet && Boolean(fight.wildJokerNextDouble);
    if (wildJokerDoubleActive) {
      fight.wildJokerNextDouble = false;
    }
    const wildJokerBMult = wildJokerDoubleActive ? 2 : 1;

    // Unified Whole-Chain Damage Scaler (Bug B4 KILLED — EVERY damage channel passes through here!)
    const wholeChainBaseMult =
      traitMult *
      heroWorth.mult *
      pigSavingsMult *
      laneMult *
      statsBefore.baseDamageMult *
      polarDmgMult *
      glassManualMult *
      bossHunterMult *
      chrysalisHarvestMult *
      echoDmgMult *
      cloneMirrorBMult *
      paintRollerBMult *
      wildJokerBMult;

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
    let hasNovaCannonUnion = false;
    let novaCannonProcsThisSet = 0;
    let hasSolarRefineryUnion = false;
    let hasChainCraterUnion = false;
    let hasDragonForgeUnion = false;
    let hasFrostbiteShivUnion = false;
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
    let silverBulletUsedThisSet = false;
    const priorFiresInFight = fight.matchHistory.reduce(
      (sum, rec) => sum + rec.steps.filter(s => s.kind === 'fire').length,
      0
    );
    let totalFiresTriggeredThisSet = 0;
    const pureOpticsLocked = statsBefore.pureOpticsLocked;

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
      const oc = relicCount(run, 'overheal-cannon');
      if (isOverheal && oc > 0) {
        const burstDmg = scaleDmg(5 * oc, 'relic');
        if (!pureOpticsLocked) {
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
        }
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:overheal-cannon',
          sourceName: 'Overheal Cannon',
          icon: 'lorc/sunrise',
          accent: '#EA580C',
          causeText: `Full-heart heal → +${burstDmg} damage & free fresh Blast!`,
          badge: `+${burstDmg} · BLAST`,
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
          causeText: `First Crit → +${lanceCount} free fresh-card Laser!`,
          badge: 'FREE LASER',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'crit',
          sound: 'laser',
        });
      }

      const lensCopies = effectiveWeaponTriggers(run, 'sniper-lens', { isFoxFast, isFourthBeat });
      if (lensCopies > 0) {
        const evoLens = getLabWeaponEvoBranch(run, 'sniper-lens');
        const targets = evoLens === 'A' ? matchedSlots : [matchedSlots[0]];
        const addP = (evoLens === 'B' ? 5 : 3) * lensCopies;
        for (const s of targets) addSlotPower(s, addP);
        addWeaponMastery('sniper-lens', 1);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:sniper-lens',
          sourceName: evoLens ? 'Apex Scope' : 'Sniper Lens',
          icon: 'delapouite/eye-target',
          accent: '#B45309',
          causeText: `Crit → +${addP} permanent Spot Power!`,
          badge: `+${addP} SPOT`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: 'anvil',
          weaponVoiceId: 'mirror-shard',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }

      const siphonCount = ownedGearCount(run, 'heart-siphon');
      if (siphonCount > 0 && fight.critTriggerCarry % 3 === 0) {
        applyLabHeal(siphonCount, 'relic:heart-siphon', 'Heart Siphon', 'lorc/bleeding-heart', '#DC2626', critSlots, () => {
          if (!pureOpticsLocked) {
            for (let i = 0; i < siphonCount; i++) {
              waveQueue.push({
                kind: 'blast',
                originSlot: critSlots[0] ?? matchedSlots[0],
                overchargeMult: 1,
                hopDepth: hopDepth + 1,
                provenance: 'heart-siphon',
                sourceRefOverride: 'relic:heart-siphon',
                sourceNameOverride: 'Heart Siphon',
              });
            }
          }
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:heart-siphon',
            sourceName: 'Heart Siphon',
            icon: 'lorc/bleeding-heart',
            accent: '#DC2626',
            causeText: '3rd Crit at full hearts → free fresh-card Blast!',
            badge: 'FREE BLAST',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: critSlots,
            vfx: 'starburst',
            weaponVoiceId: 'life-vessel',
            highlightAttr: 'vitality',
            sound: 'blast',
          });
        });
      }

      // Boss Hunter (`silver-bullet`): UNCAPPED 3% remaining foe health execute (once per Set)
      if (sbCount > 0 && !silverBulletUsedThisSet) {
        silverBulletUsedThisSet = true;
        const remHp = Math.max(0, fight.foeHp - totalDamage);
        if (remHp > 0) {
          const sliceDmg = Math.max(5, Math.round(remHp * 0.03 * sbCount));
          pushStep({
            kind: 'crit',
            sourceRef: 'relic:silver-bullet',
            sourceName: 'Boss Hunter',
            icon: 'lorc/guillotine',
            accent: '#D97706',
            causeText: `Crit → sliced ${3 * sbCount}% foe health (+${sliceDmg} damage)!`,
            badge: `SLICE +${sliceDmg}`,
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
          causeText: `2nd Crit → +${cs} free fresh-card Blast!`,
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
        bonusEchoPctThisMatch += 30 * ce;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:crit-echo',
          sourceName: 'Crit Echo',
          icon: 'lorc/burning-eye',
          accent: '#7C3AED',
          causeText: `Crit → +${30 * ce}% Echo chance this Set!`,
          badge: `+${30 * ce}% ECHO`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: critSlots,
          vfx: 'sparkle',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'echo',
          sound: 'echo',
        });
      }

      if (hasFrostbiteShivUnion) {
        run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + 8;
        const shivDmg = scaleDmg((run.attrs.snowballDmg ?? 8), 'weapon');
        pushStep({
          kind: 'crit',
          sourceRef: 'weapon:keen-dagger',
          sourceName: 'Frostbite Shiv',
          icon: 'lorc/bowie-knife',
          accent: '#0284C7',
          causeText: `Crit → +8 Snowball & Frostbite strike (+${shivDmg})!`,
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
    let remainingBoltRefills = boltRefillCount;
    const sculptorCount = relicCount(run, 'trait-sculptor');
    const sculptorChance = sculptorCount >= 2 ? 1.0 : sculptorCount === 1 ? 0.65 : 0;
    const twinRefillCopies = labWeaponCount(run, 'twin-seed');
    const twinRefillChance = twinRefillCopies > 0
      ? Math.min(0.75, (getLabWeaponEvoBranch(run, 'twin-seed') === 'A' ? 0.45 : 0.3) * twinRefillCopies)
      : 0;
    const wildRefillCopies = labWeaponCount(run, 'wild-card');
    const wildRefillBranch = getLabWeaponEvoBranch(run, 'wild-card');
    const hasTwinJokerUnion = syncWeaponSlots(run).some(
      s => s.unionId === 'union-twin-joker' || (s.id === 'wild-card' && s.unionPartnerId === 'understudy') || (s.id === 'understudy' && s.unionPartnerId === 'wild-card')
    );
    const wildRefillChance = wildRefillCopies > 0
      ? (wildRefillBranch === 'A' ? Math.min(0.3, 0.1 * wildRefillCopies) : Math.min(0.15, 0.05 * wildRefillCopies))
      : hasTwinJokerUnion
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

      const forceBolt = Boolean(optsRefill?.allowBolt) && remainingBoltRefills > 0;
      if (forceBolt) remainingBoltRefills -= 1;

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

      // Chill Capybara biases refills toward Bolts when Shape is active!
      if (!biasShape && run.fighter === 'Chill Capybara' && t.shapeActive && rng() < 0.25) {
        biasShape = 'squiggle';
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

      if (optsRefill?.forceOrangeOil) {
        const st = card.stamps ?? [];
        if (!st.includes('oil')) card = { ...card, stamps: [...st, 'oil'] };
      }

      // Twin Seed: 30% chance refilled card copies a surviving card's active traits!
      if (twinRefillChance > 0 && rng() < twinRefillChance) {
        const survivors = fight.board.filter(c => !c.isWild && !c.locked && c.material !== 'steel');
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

      // Wild Card (Bug B9: 5% cap 15%, max 1 Full Wild on board, NO free Holo; Branch A / Twin Joker = Single-Trait Wild!)
      if (wildRefillChance > 0 && rng() < wildRefillChance) {
        if (wildRefillBranch === 'A' || hasTwinJokerUnion) {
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

      return card;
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
      // Preserve Corgi Golden Ball if cleared by AoE (not Wave 0 manual match!)
      let needBounceBall = false;
      if (!refillOpts?.isWave0 && fight.goldenBallSlot !== null && fight.goldenBallSlot !== undefined && slotsToClear.has(fight.goldenBallSlot)) {
        needBounceBall = true;
      }

      let holosLeft = refillOpts?.holoCount ?? 0;

      if (hasLabWeapon(run, 'falling-tiles')) {
        const fallBranch = getLabWeaponEvoBranch(run, 'falling-tiles');
        const perRow = (fallBranch === 'B' ? 12 : 7) * labWeaponCount(run, 'falling-tiles');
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
            if (refillOpts?.forceOrangeOil && !fight.oiledSlots?.includes(destIdx)) {
              fight.oiledSlots = [...(fight.oiledSlots ?? []), destIdx];
            }
          }
        }

        // Bug B7 FIXED: re-sync goldenEggSlot, goldenBallSlot, cryoSlot after Falling Tiles gravity!
        resyncBoardMetadataSlots(fight);

        if (droppedSlots.length > 0 && refillOpts?.allowGravityStep && !isEcho) {
          addWeaponMastery('falling-tiles', droppedSlots.length);
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:falling-tiles',
            sourceName: fallBranch ? 'Avalanche Drop' : 'Falling Tiles',
            icon: 'delapouite/falling-star',
            accent: '#4F46E5',
            causeText: `${droppedSlots.length} cards dropped & gained +${perRow}/row Card Power!`,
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
        for (const s of slotsToClear) {
          if (s >= 0 && s < fight.board.length) {
            const makeH = holosLeft > 0;
            if (makeH) holosLeft -= 1;
            fight.board[s] = makeRefilledCard({
              allowBolt: matchedSlots.includes(s),
              forceOrangeOil: refillOpts?.forceOrangeOil,
              forceHolo: makeH,
            });
            if (refillOpts?.forceOrangeOil && !fight.oiledSlots?.includes(s)) {
              fight.oiledSlots = [...(fight.oiledSlots ?? []), s];
            }
          }
        }
      }

      if (needBounceBall) {
        const open = shuffle(
          Array.from({ length: fight.board.length }, (_, i) => i).filter(
            i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel' && !fight.board[i].locked
          ),
          rng
        )[0];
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
    const hareReplays = hareSalvo ? HERO.hareSalvoReplays - 1 : 0; // fires 3 times total (+2 replays!)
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
    const thunderheadReplays = 0;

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
        if (comp.hintsGranted > 0) rewardBits.push(`+${comp.hintsGranted} HINT`);
        if (comp.overflowCoins > 0) rewardBits.push(`+${comp.overflowCoins}¢`);
        if (comp.bonusDmgPct + comp.overflowDmgPct > 0) {
          rewardBits.push(`+${comp.bonusDmgPct + comp.overflowDmgPct}% CLIMB`);
        }
        if (comp.bonusCritPct > 0) rewardBits.push(`+${comp.bonusCritPct}% CR!`);
        if (comp.replayTriggered) rewardBits.push('REPLAY ×2!');

        pushStep({
          kind: meta.kind,
          sourceRef: `relic:${comp.relicId}`,
          sourceName: comp.name,
          icon: meta.icon,
          accent: meta.accent,
          causeText: `${comp.name} complete! ${rewardBits.join(' · ')}!`,
          badge: rewardBits.join(' · ') || 'COMPLETE!',
          damageDelta: 0,
          coinsDelta: comp.overflowCoins,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          highlightAttr: meta.attr,
          sound: comp.replayTriggered ? 'drum' : 'rainbow',
        });
      }
    }

    const totalReplays = Math.min(
      LAB_MAX_RETRIGGER_REPLAYS,
      cardRetriggers + echoWellRetriggers + hareReplays + thunderheadReplays + extraRetriggersThisSet
    );
    const totalPasses = 1 + totalReplays;

    // ── Living Mountain (Bug B5 FIXED!): Strongest Spot counts 3× + splashes +4 to neighbors! ─
    let livingMountainBonusRaw = 0;
    let strongestSlotIdx = -1;
    let strongestPower = 0;
    for (let i = 0; i < fight.board.length; i++) {
      const p = fight.slotPower[i] ?? 0;
      if (p > strongestPower) {
        strongestPower = p;
        strongestSlotIdx = i;
      }
    }
    const hasLivingMountain = relicCount(run, 'living-mountain') > 0;
    const hitStrongestSpot = !isEcho && hasLivingMountain && strongestSlotIdx >= 0 && strongestPower > 0 && matchedSlots.includes(strongestSlotIdx);
    const hasOmegaAnvil = relicCount(run, 'omega-anvil') > 0;
    if (hitStrongestSpot) {
      // Base pass counts 1× (or 2× with Omega Anvil); Living Mountain adds +2× more so it totals 3×!
      livingMountainBonusRaw = strongestPower * 2 * (hasOmegaAnvil ? 2 : 1);
      for (const nb of neighborsOf(strongestSlotIdx, fight.board.length)) {
        addSlotPower(nb, 4);
      }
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
    const effSlotPower = hasOmegaAnvil ? slotPowerSum * 2 : slotPowerSum;
    const compactorCopies = effectiveWeaponTriggers(run, 'trash-compactor', weaponTrigOpts);
    const compactorFlat = compactorCopies * 20;
    const rainbowBonus = isRainbow ? 6 : 0;
    const uniqueBonus = isAllUnique ? 10 : 0;
    const cloneBonus = t.isAllSameEverything ? 14 : 0;
    const holoMult = holoCount === 0 ? 1 : holoCount === 1 ? 1.15 : holoCount === 2 ? 1.3 : 1.45;

    const rawBaseCore =
      (LAB_BASE_MATCH_DAMAGE +
        cardPowerSum +
        effSlotPower +
        statsBefore.vitalityBonusDmg +
        statsBefore.bonusBaseDmg +
        compactorFlat +
        rainbowBonus +
        uniqueBonus +
        cloneBonus) *
      holoMult;

    const keenCopies = effectiveWeaponTriggers(run, 'keen-dagger', weaponTrigOpts);
    const keenShapeCritBonus = keenCopies > 0 && allSameShape ? 25 * keenCopies : 0;
    const xbowBranch = getLabWeaponEvoBranch(run, 'crossbow-sight');
    const forceMarkedCrit = hasLabWeapon(run, 'crossbow-sight') && matchedMarkedSlots.length > 0;
    const xbowMarkedCritMultBonus = forceMarkedCrit && xbowBranch === 'B' ? 1.0 : 0;
    const powerNapActive = !isEcho && relicCount(run, 'power-nap') > 0 && sinceLastMs >= HERO.slothWaitMs;

    let firstPassCoreDmg = 0;

    for (let pass = 0; pass < totalPasses; pass++) {
      const isReplay = pass > 0;
      const preCrit = scaleDmg(rawBaseCore, 'base');
      const matchCrit = rollCritHit(
        preCrit,
        statsBefore.critPct + keenShapeCritBonus + polarCritBonus + (hareSalvo ? 100 : 0),
        statsBefore.critMult + xbowMarkedCritMultBonus + (hareSalvo ? 1.0 : 0),
        { forceCrit: forceMarkedCrit || isFourthBeat || hareSalvo || powerNapActive }
      );
      const coreDmg = matchCrit.dmg;
      if (pass === 0) firstPassCoreDmg = coreDmg;

      // Wave-0-Only coin drop (Gold Foil 2^g on Pass 0 only!)
      const prismVeilCoins = ownedGearCount(run, 'prism-veil') * 6;
      const permMatchCoins = run.attrs.bonusCoinPerMatch ?? 0;
      const baseCoinDrop = pass === 0 ? awardCoins(2 + permMatchCoins + goldFromCards + prismVeilCoins, goldFoilCoinMult) : 0;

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
        sourceRef: isEcho ? 'weapon:echo-stone' : 'board',
        sourceName: isReplay
          ? (hareSalvo ? `Hare Salvo ${pass + 1}/3!` : `Replay ×${pass + 1}!`)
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
        sound: isEcho ? 'echo' : matchCrit.isCrit || isRainbow || isAllUnique ? 'rainbow' : 'match',
      });

      if (matchCrit.isCrit) {
        if (keenCopies > 0) addWeaponMastery('keen-dagger', 1);
        if (forceMarkedCrit) {
          addWeaponMastery('crossbow-sight', 1);
          if (pass === 0 && xbowBranch === 'B') {
            freeLasers += 1;
          } else if (pass === 0 && xbowBranch === 'A') {
            const availM = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i => !matchedSlots.includes(i) && !isLabCardMarked(fight.board[i]) && !isSlotOrchard(fight.board[i])
              ),
              rng
            )[0];
            if (availM !== undefined) {
              fight.board[availM] = { ...fight.board[availM], marked: true, magnet: true };
            }
          }
        }
        triggerOnCritPayoffs(matchedSlots, 0);
      }
    }

    // Echo Stone Evo A (Harmonic Echo: every Echo turns 2 cards Holo!) & Evo B (Resonance Surge: +10% Echo this floor!)
    const echoStoneBranch = getLabWeaponEvoBranch(run, 'echo-stone');
    if (echoStoneBranch === 'A' && isEcho) {
      const hPicks = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !matchedSlots.includes(i) && !fight.board[i].holo && !isSlotOrchard(fight.board[i])
        ),
        rng
      ).slice(0, 2);
      for (const hPick of hPicks) {
        fight.board[hPick] = { ...fight.board[hPick], holo: true };
      }
    } else if (echoStoneBranch === 'B' && !isEcho) {
      fight.tempEchoBonusPct += 10 * labWeaponCount(run, 'echo-stone');
    }

    // Mirror Splitter: matching a Mirror-stamped card fires Laser (Evo A: Cross-Laser row+col; Evo B: ×2 & Holo!)
    if (hasLabWeapon(run, 'mirror-splitter') && liveCards.some(c => Boolean(c.stamps?.includes('mirror')))) {
      const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
      const mOrigin = matchedSlots[liveCards.findIndex(c => Boolean(c.stamps?.includes('mirror')))] ?? matchedSlots[0];
      if (msBranch === 'A') {
        waveQueue.push(
          { kind: 'laser', originSlot: mOrigin, forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'mirror-splitter-a', sourceRefOverride: 'weapon:mirror-splitter', sourceNameOverride: 'Prism Mirror Split' },
          { kind: 'laser', originSlot: mOrigin, forcedCol: true, overchargeMult: 1, hopDepth: 0, provenance: 'mirror-splitter-a', sourceRefOverride: 'weapon:mirror-splitter', sourceNameOverride: 'Prism Mirror Split' }
        );
      } else if (msBranch === 'B') {
        waveQueue.push({
          kind: 'laser',
          originSlot: mOrigin,
          forcedCol: false,
          overchargeMult: 1,
          hopDepth: 0,
          provenance: 'mirror-splitter-b',
          bonusDmgMult: 2,
          sourceRefOverride: 'weapon:mirror-splitter',
          sourceNameOverride: 'Twin Prism Laser!',
        });
      } else {
        freeLasers += 1;
      }
      addWeaponMastery('mirror-splitter', 1);
    }

    // Field Stone Evo A (Row by Row): matching a horizontal row grows +3 cards (up to 18) & stamps +5 Spot Power on that row!
    if (!isEcho && getLabWeaponEvoBranch(run, 'field-stone') === 'A') {
      const r0 = Math.floor(matchedSlots[0] / LAB_GRID_COLS);
      if (matchedSlots.every(s => Math.floor(s / LAB_GRID_COLS) === r0)) {
        const rowSlots = rowSlotsOf(matchedSlots[0], fight.board.length);
        for (const rs of rowSlots) addSlotPower(rs, 5);
        if (fight.board.length + 3 <= LAB_MAX_BOARD) {
          const nextSize = Math.min(LAB_MAX_BOARD, fight.board.length + 3);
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
            fight.board.push(makeRefilledCard());
          }
        }
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:field-stone',
          sourceName: 'Row by Row',
          icon: 'lorc/stone-sphere',
          accent: '#15803D',
          causeText: 'Row Set → +5 Spot Power across that row & expanded board!',
          badge: '+5 ROW SPOT!',
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: rowSlots,
          vfx: 'anvil',
          weaponVoiceId: 'field-stone',
          highlightAttr: 'slot_power',
          sound: 'anvil',
        });
      }
    }

    // Living Mountain ChainStep (emits cleanly whenever strongest spot is matched, NEVER removes Turtle's off-center rule!)
    if (hitStrongestSpot && livingMountainBonusRaw > 0) {
      const lmDmg = scaleDmg(livingMountainBonusRaw, 'relic');
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:living-mountain',
        sourceName: 'Living Mountain',
        icon: 'lorc/turtle',
        accent: '#4D7C0F',
        causeText: `Strongest spot counted 3× (+${lmDmg}) & splashed +4 Spot Power to neighbors!`,
        badge: `3× SPOT +${lmDmg}`,
        damageDelta: lmDmg,
        coinsDelta: 0,
        affectedSlots: [strongestSlotIdx, ...neighborsOf(strongestSlotIdx, fight.board.length)],
        vfx: 'anvil',
        highlightAttr: 'slot_power',
        sound: 'anvil',
      });
    }

    // Check Hidden Treasure on opening matched slots right away!
    tryCollectHiddenChest(matchedSlots);

    // ── Hero Innate Mechanics (ALL 15 Rule-Breakers!) ────────────────────────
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
        badge: `+${HERO.turtleGrow} SPOT`,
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
        causeText: `Rainbow → +${totalPenguinLasers} free fresh Laser${totalPenguinLasers === 1 ? '' : 's'} (${run.penguinRainbows ?? 0} Rainbows)!`,
        badge: `+${totalPenguinLasers} LASER!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'beam',
        highlightAttr: 'laser',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Axolotl' && isEcho) {
      run.axolotlEchoBonus = (run.axolotlEchoBonus ?? 0) + HERO.axolotlEchoGrow;
      applyLabHeal(HERO.axolotlHeal, fighterSourceRef, fighterDef.title, fighterDef.icon, fighterDef.accent, matchedSlots, () => {
        const c = awardCoins(2);
        pushStep({
          kind: 'fighter',
          sourceRef: fighterSourceRef,
          sourceName: fighterDef.title,
          icon: fighterDef.icon,
          accent: fighterDef.accent,
          causeText: `Full-heart Echo → +${c}¢ & +${HERO.axolotlEchoGrow}% permanent Echo!`,
          badge: `+${c}¢ · +${HERO.axolotlEchoGrow}% ECHO`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'coin',
          highlightAttr: 'echo',
          sound: 'fighter',
        });
      });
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
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'streak',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Corgi' && !isEcho && matchedGoldenBall) {
      const hasGoldenBone = relicCount(run, 'golden-bone') > 0;
      const ballSlot = matchedSlots[liveCards.findIndex(c => Boolean(c.isGoldenBall))];
      const otherMatched = matchedSlots.filter(s => s !== ballSlot);
      const upgradeSlots = hasGoldenBone ? [ballSlot, ...otherMatched.slice(0, 1)] : [ballSlot];
      let powerUpgrades = 0;
      for (const us of upgradeSlots) {
        const c = fight.board[us];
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
      // Bounce Golden Ball onto a fresh surviving Class M card
      const nextBallSlot = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !matchedSlots.includes(i) && !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel'
        ),
        rng
      )[0];
      if (nextBallSlot !== undefined) {
        fight.board[nextBallSlot] = { ...fight.board[nextBallSlot], isGoldenBall: true };
        fight.goldenBallSlot = nextBallSlot;
        fight.goldenBallCardId = fight.board[nextBallSlot].id;
      } else {
        fight.goldenBallSlot = null;
        fight.goldenBallCardId = null;
      }
      const fetchDmg = scaleDmg(HERO.corgiFetchBurst + (hasGoldenBone ? 10 : 0), 'base');
      pushStep({
        kind: 'fighter',
        sourceRef: hasGoldenBone ? 'relic:golden-bone' : fighterSourceRef,
        sourceName: hasGoldenBone ? 'Golden Bone Fetch!' : fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: hasGoldenBone
          ? 'Fetched! Permanently upgraded 2 cards to Holo & Gold!'
          : powerUpgrades > 0
            ? `Fetched! Added +${HERO.corgiAlreadyUpgradedPower} permanent Card Power!`
            : 'Fetched the Golden Ball! Card is Holo & Gold all climb!',
        badge: hasGoldenBone ? `2× HOLO+GOLD · +${fetchDmg}` : `FETCH +${fetchDmg}`,
        damageDelta: fetchDmg,
        coinsDelta: 0,
        affectedSlots: upgradeSlots,
        vfx: 'sparkle',
        highlightAttr: 'holo',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Ember Tiger' && allOrange) {
      if (!pureOpticsLocked) bonusFires += 1;
      pushStep({
        kind: 'fighter',
        sourceRef: fighterSourceRef,
        sourceName: fighterDef.title,
        icon: fighterDef.icon,
        accent: fighterDef.accent,
        causeText: 'All-Orange Set → free fresh Fire (burned refills arrive Orange + Oil)!',
        badge: 'FREE FIRE + OIL',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'flame',
        highlightAttr: 'fire',
        sound: 'fighter',
      });
    } else if (run.fighter === 'Chill Capybara' && t.shapeActive && allBolts) {
      // Zap every OTHER Bolt on the board + convert 2 deck cards into Bolts!
      const otherBoltSlots = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && fight.board[i].shape === 'squiggle'
      );
      const zapMultiplier = relicCount(run, 'thunderhead') > 0 ? 1.5 : 1;
      const perBoltRaw = 3 + run.attrs.boltCharge;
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
        causeText: `All-Bolt → zapped ${otherBoltSlots.length} Bolt${otherBoltSlots.length === 1 ? '' : 's'}${zapMultiplier > 1 ? ' twice' : ''} & converted ${converted} deck cards!`,
        badge: zapDmg > 0 ? `ZAP +${zapDmg} · +${converted}⚡` : `+${converted}⚡ DECK`,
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
        const mirrorMult = run.fighter === 'Monkey'
          ? (hasTopBanana ? 1.35 : HERO.monkeyMirrorMult)
          : 0.5;
        let oppRaw = (run.fighter === 'Monkey' ? LAB_BASE_MATCH_DAMAGE : 0) + sideCount * 22;
        let oppGold = 0;
        for (const cs of clashSlots) {
          const cc = fight.board[cs];
          oppRaw += 22 + (cc?.bonusPoints ?? 0) + (fight.slotPower[cs] ?? 0);
        }
        for (const op of poppedOpposite) {
          const oc = fight.board[op];
          const glassBonus = oc.material === 'glass' ? 2 : 1; // Glass slices ×2 in Mirror WITHOUT shatter!
          oppRaw += (28 + (oc.bonusPoints ?? 0) + (fight.slotPower[op] ?? 0)) * glassBonus;
          if (oc.material === 'gold') oppGold += 4;
          if ((oc.stickyCharges ?? oc.health ?? 1) > 1) {
            const left = (oc.stickyCharges ?? oc.health ?? 2) - 1;
            fight.board[op] = { ...oc, stickyCharges: left, health: left };
          } else {
            wave0ClearedSlots.add(op);
          }
          // Pop Oil/Powder/Prism stamps on mirrored cards cleanly!
          if (oc.stamps?.includes('oil') && !triggeredCardIdsThisSet.has(oc.id) && !pureOpticsLocked) {
            triggeredCardIdsThisSet.add(oc.id);
            waveQueue.push({ kind: 'fire', originSlot: op, overchargeMult: 1, hopDepth: 1, provenance: 'mirror-oil', isMirrorWave: true });
          }
          if (oc.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(oc.id) && !pureOpticsLocked) {
            triggeredCardIdsThisSet.add(oc.id);
            waveQueue.push({ kind: 'blast', originSlot: op, overchargeMult: 1, hopDepth: 1, provenance: 'mirror-mine', crater8: true, isMirrorWave: true });
          }
          if (oc.stamps?.includes('prism') && !triggeredCardIdsThisSet.has(oc.id)) {
            triggeredCardIdsThisSet.add(oc.id);
            waveQueue.push({ kind: 'laser', originSlot: op, forcedCol: false, overchargeMult: 1, hopDepth: 1, provenance: 'mirror-prism', isMirrorWave: true });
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
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'rainbow',
      });
    }

    if (relicCount(run, 'lightning-tail') > 0 && !isEcho && sinceLastMs <= foxWindow && fight.matches > 0) {
      const addedMs = addFightClockMs(fight, 1000);
      extraEchoesThisSet += 1;
      pushStep({
        kind: 'streak',
        sourceRef: 'relic:lightning-tail',
        sourceName: 'Lightning Tail',
        icon: 'lorc/power-lightning',
        accent: '#D97706',
        causeText: `Fast Set → +${Math.round(addedMs / 1000)}s & 1 sure Echo!`,
        badge: `+${Math.round(addedMs / 1000)}s · ECHO!`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'zap',
        highlightAttr: 'echo',
        sound: 'drum',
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
        causeText: 'Rainbow Set → +1 extra fresh Laser & +60% Laser damage!',
        badge: '+1 LASER · +60%!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'beam',
        highlightAttr: 'laser',
        sound: 'rainbow',
      });
    }

    if (isFourthBeat) {
      pushStep({
        kind: 'crit',
        sourceRef: 'relic:fourth-beat',
        sourceName: 'Fourth Beat',
        icon: 'delapouite/metronome',
        accent: '#BE123C',
        causeText: '4th Set → Sure Crit & every Weapon fires 2×!',
        badge: 'CRIT · 2× WEAPONS!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'starburst',
        highlightAttr: 'crit',
        sound: 'drum',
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
        kind: 'echo',
        sourceRef: 'relic:high-tide',
        sourceName: 'High Tide',
        icon: 'lorc/big-wave',
        accent: '#0284C7',
        causeText: grows ? 'Echo dealt double damage & grew +1 Max Heart!' : 'Echo dealt double damage!',
        badge: grows ? '×2 ECHO · +1 ♥' : '×2 ECHO',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'echo',
        sound: 'echo',
      });
    }

    if (t.shapeActive && allBolts && relicCount(run, 'thunderhead') > 0) {
      const otherBolts = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !matchedSlots.includes(i) && fight.board[i].shape === 'squiggle'
      );
      freeRicochets += 1 * relicCount(run, 'thunderhead');
      if (run.fighter !== 'Chill Capybara') {
        const thZapDmg = otherBolts.length > 0 ? scaleDmg(otherBolts.length * (8 + run.attrs.boltCharge), 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:thunderhead',
          sourceName: 'Thunderhead',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `All-Bolt Set → zapped ${otherBolts.length} Bolts & fired a free Chain Bounce!`,
          badge: thZapDmg > 0 ? `ZAP +${thZapDmg} · BOUNCE!` : 'FREE BOUNCE!',
          damageDelta: thZapDmg,
          coinsDelta: 0,
          affectedSlots: otherBolts.length > 0 ? otherBolts : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'rainbow',
        });
      } else {
        const bonusVolt = otherBolts.length > 0 ? scaleDmg(otherBolts.length * 4, 'relic') : 0;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:thunderhead',
          sourceName: 'Thunderhead',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: 'All-Bolt Set → supercharged Storm Sculptor & fired a free Chain Bounce!',
          badge: bonusVolt > 0 ? `STORM +${bonusVolt} · BOUNCE!` : 'STORM BOUNCE!',
          damageDelta: bonusVolt,
          coinsDelta: 0,
          affectedSlots: otherBolts.length > 0 ? otherBolts : matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'rainbow',
        });
      }
    }

    // Golden Bone on non-Corgi heroes: upgrades 1 card every 3rd Set!
    if (!isEcho && run.fighter !== 'Corgi' && relicCount(run, 'golden-bone') > 0 && fight.matches % 3 === 0) {
      const pick = matchedSlots[0];
      const deckCardId = fight.board[pick]?.deckCardId;
      if (deckCardId) {
        mutatePermanentDeckCard(deckCardId, deckCard => {
          deckCard.holo = true;
          deckCard.material = 'gold';
          deckCard.bonusMoney = (deckCard.bonusMoney ?? 0) + 4;
        });
      }
      pushStep({
        kind: 'holo',
        sourceRef: 'relic:golden-bone',
        sourceName: 'Golden Bone',
        icon: 'delapouite/sitting-dog',
        accent: '#CA8A04',
        causeText: '2nd Set → upgraded 1 deck card to Holo & Gold all climb!',
        badge: 'HOLO+GOLD!',
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: [pick],
        vfx: 'sparkle',
        highlightAttr: 'holo',
        sound: 'holo',
      });
    }

    // ── Echo Converters (Echo Mint, Chain Reaction) ──────────────────────────
    if (isEcho) {
      const em = relicCount(run, 'echo-mint');
      if (em > 0) {
        const c = awardCoins(8 * em);
        const addedSlots = weaveLabLinks(em, isLabWeaponEvolved(run, 'link-stone'));
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:echo-mint',
          sourceName: 'Echo Mint',
          icon: 'delapouite/two-coins',
          accent: '#6D28D9',
          causeText: `Echo → +${c} Coins & +${em} Link!`,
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
      const chReact = relicCount(run, 'chain-reaction');
      if (chReact > 0) {
        run.attrs.bonusEchoPct += 2 * chReact;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:chain-reaction',
          sourceName: 'Chain Reaction',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `Echo → +${2 * chReact}% Echo all climb!`,
          badge: `+${2 * chReact}% ECHO`,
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

    // ── Vitality / Medic Pouch (every 4th Set!) & Omega Anvil (+3 Spot Power!) ─
    const medicCount = relicCount(run, 'medic-pouch');
    if (!isEcho && medicCount > 0 && fight.matches % 4 === 0) {
      applyLabHeal(medicCount, 'relic:medic-pouch', 'Medic Pouch', 'lorc/heart-inside', '#16A34A', matchedSlots, () => {
        const c = awardCoins(8 * medicCount);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:medic-pouch',
          sourceName: 'Medic Pouch',
          icon: 'lorc/heart-inside',
          accent: '#16A34A',
          causeText: `Full-heart 4th Set → +${c} Coins!`,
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

    if (hasOmegaAnvil) {
      const addP = 1 * relicCount(run, 'omega-anvil');
      for (const s of matchedSlots) addSlotPower(s, addP);
      pushStep({
        kind: 'slot_power',
        sourceRef: 'relic:omega-anvil',
        sourceName: 'Titan Anvil',
        icon: 'lorc/locked-chest',
        accent: '#B45309',
        causeText: `Titan Anvil → 2× Spot Power & +${addP} Spot Power!`,
        badge: `+${addP} SPOT`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'anvil',
        weaponVoiceId: 'mirror-shard',
        highlightAttr: 'slot_power',
        sound: 'anvil',
      });
    }

    // Loaded Dice (NO hidden cap — Bug R1 killed!)
    const ldCount = relicCount(run, 'loaded-dice');
    if (ldCount > 0 && (goldFromCards > 0 || goldFoilMatchedCount > 0)) {
      const addPct = 15 * ldCount;
      fight.tempBlastBonusPct += addPct;
      fight.tempLaserBonusPct += addPct;
      pushStep({
        kind: 'luck',
        sourceRef: 'relic:loaded-dice',
        sourceName: 'Loaded Dice',
        icon: 'delapouite/rolling-dices',
        accent: '#15803D',
        causeText: `Gold card matched → +${addPct}% Blast & +${addPct}% Laser this floor!`,
        badge: `+${addPct}% PROCS`,
        damageDelta: 0,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        highlightAttr: 'luck',
        sound: 'luck',
      });
    }

    // Pure Optics Rig (+1 free fresh Laser every Set!)
    const pureOpticsCount = relicCount(run, 'pure-optics-rig');
    if (pureOpticsCount > 0) {
      freeLasers += pureOpticsCount;
    }

    // Wild Card (Bug B9: +4s on clutch match; Branch B Joker's Deal pays +15¢ & doubles next real Set!)
    if (wildsInMatch > 0 && hasLabWeapon(run, 'wild-card')) {
      const wildBranch = getLabWeaponEvoBranch(run, 'wild-card');
      const addedMs = addFightClockMs(fight, 4000);
      addWeaponMastery('wild-card', 1);
      const jokerCoins = wildBranch === 'B' ? awardCoins(15) : 0;
      if (wildBranch === 'B') {
        fight.wildJokerNextDouble = true;
      }
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:wild-card',
        sourceName: wildBranch === 'B' ? "Joker's Deal" : 'Wild Card',
        icon: 'delapouite/card-joker',
        accent: '#C026D3',
        causeText: jokerCoins > 0
          ? `Full Wildcard → +${Math.round(addedMs / 1000)}s, +${jokerCoins}¢ & next real Set doubled!`
          : `Full Wildcard → Half damage & +${Math.round(addedMs / 1000)}s!`,
        badge: jokerCoins > 0 ? `+${jokerCoins}¢ · NEXT ×2` : '+4s CLUTCH',
        damageDelta: 0,
        coinsDelta: jokerCoins,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'wild-card',
        highlightAttr: 'board',
        sound: 'holo',
      });
    }

    // Time Crystal Stamp (+8s obeying +15s/floor cap!)
    const timeCrystalCount = liveCards.filter(c => c.stamps?.includes('time_crystal')).length;
    if (timeCrystalCount > 0) {
      const addedMs = addFightClockMs(fight, 8000 * timeCrystalCount);
      if (addedMs > 0) {
        pushStep({
          kind: 'board',
          sourceRef: 'board',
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
          sound: 'clarity',
        });
      }
    }

    // ── Trait-Hunt Triggers: All-Bolt, Rainbow, All-Different, Speed, Shields ─
    if (allBolts) {
      const vp = relicCount(run, 'volt-purist');
      if (vp > 0) {
        run.attrs.boltCharge += 1 * vp;
        pushStep({
          kind: 'bolt',
          sourceRef: 'relic:volt-purist',
          sourceName: 'Volt Purist',
          icon: 'lorc/lightning-arc',
          accent: '#CA8A04',
          causeText: `All-Bolt → +${1 * vp} Bolt Charge all climb!`,
          badge: `+${1 * vp}⚡`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'zap',
          highlightAttr: 'bolts',
          sound: 'drum',
        });
      }

      const rallyCopies = effectiveWeaponTriggers(run, 'rally-horn', { isFoxFast, isFourthBeat });
      if (rallyCopies > 0) {
        const rallyBranch = getLabWeaponEvoBranch(run, 'rally-horn');
        const addCharge = (rallyBranch === 'A' ? 6 : 4) * rallyCopies;
        run.attrs.boltCharge += addCharge;
        boltRefillCount = Math.max(boltRefillCount, rallyBranch === 'A' ? 2 : 1);
        if (rallyBranch === 'A' || rallyBranch === 'B') freeLasers += rallyCopies;
        const rallyMult = rallyBranch === 'B' ? 2 : 1;
        const rallyDmg = scaleDmg(run.attrs.boltCharge * rallyCopies * rallyMult, 'weapon');
        addWeaponMastery('rally-horn', 1);
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:rally-horn',
          sourceName: rallyBranch === 'B' ? 'Storm Fanfare' : rallyBranch === 'A' ? 'Thunder Brigade' : 'Rally Horn',
          icon: 'lorc/hunting-horn',
          accent: '#CA8A04',
          causeText: `All-Bolt → +${addCharge} Bolt Charge & +${rallyDmg} damage!`,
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

      const coilCopies = effectiveWeaponTriggers(run, 'overvolt-coil', { isFoxFast, isFourthBeat });
      if (coilCopies > 0) {
        const coilBranch = getLabWeaponEvoBranch(run, 'overvolt-coil');
        boltRefillCount = 3;
        const addedSlots = weaveLabLinks(coilCopies, true);
        // Bug R2 KILLED: NO hidden raiseTo(90) cap!
        fight.tempRicochetBonusPct += 20 * coilCopies;
        if (coilBranch === 'A') {
          const nonBolts = shuffle(deckState.deck.filter(d => d.shape !== 'squiggle'), rng).slice(0, 2);
          for (const nb of nonBolts) {
            mutatePermanentDeckCard(nb.id, card => { card.shape = 'squiggle'; });
          }
        }
        const teslaDmg = coilBranch === 'B'
          ? scaleDmg(fight.connections.length * 20 * coilCopies, 'weapon')
          : scaleDmg(15 * coilCopies, 'weapon');
        addWeaponMastery('overvolt-coil', 1);
        pushStep({
          kind: 'bolt',
          sourceRef: 'weapon:overvolt-coil',
          sourceName: coilBranch === 'B' ? 'Tesla Overload' : coilBranch === 'A' ? 'Storm Generator' : 'Overvolt Coil',
          icon: 'lorc/lightning-arc',
          accent: '#EAB308',
          causeText: `All-Bolt → 3 Bolt refills, +${coilCopies} Link & +${20 * coilCopies}% Bounce!`,
          badge: `+${20 * coilCopies}% BOUNCE${teslaDmg > 0 ? ` · +${teslaDmg}` : ''}`,
          damageDelta: teslaDmg,
          coinsDelta: 0,
          affectedSlots: addedSlots.length > 0 ? addedSlots : matchedSlots,
          vfx: 'zap',
          weaponVoiceId: 'rally-horn',
          highlightAttr: 'ricochet',
          sound: 'ricochet',
        });
      }
    }

    if (isRainbow) {
      run.attrs.rainbowCount += 1;
      const rayCopies = effectiveWeaponTriggers(run, 'prismatic-ray', { isFoxFast, isFourthBeat });
      if (rayCopies > 0) freeLasers += rayCopies;

      const cs = relicCount(run, 'chroma-supernova');
      if (cs > 0) {
        if (!pureOpticsLocked) freeBlasts += cs;
        freeLasers += cs;
        pushStep({
          kind: 'rainbow',
          sourceRef: 'relic:chroma-supernova',
          sourceName: 'Chroma Supernova',
          icon: 'lorc/rainbow-star',
          accent: '#C026D3',
          causeText: 'Rainbow → +1 free fresh Blast & +1 free fresh Laser!',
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
        const c = awardCoins(10 * rm);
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
    }

    if (isAllUnique) {
      run.attrs.uniqueCount += 1;

      const up = relicCount(run, 'unique-purist');
      if (up > 0) {
        bonusLaserPctThisMatch += 15 * up;
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-purist',
          sourceName: 'Unique Purist',
          icon: 'delapouite/triangle-target',
          accent: '#7C3AED',
          causeText: `All-Different → +80% damage & +${15 * up}% Laser!`,
          badge: `+${15 * up}% LASER`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'prismatic-ray',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }

      const prismCopies = effectiveWeaponTriggers(run, 'prism-compass', weaponTrigOpts);
      if (prismCopies > 0) {
        const prismBranch = getLabWeaponEvoBranch(run, 'prism-compass');
        const addPct = (prismBranch ? 15 : 10) * prismCopies;
        run.attrs.bonusLaserPct += addPct;
        run.attrs.bonusBlastPct += addPct;
        if (prismBranch === 'A') run.attrs.bonusEchoPct += 5 * prismCopies;
        if (prismBranch === 'B') {
          freeLasers += 2 * prismCopies;
          if (!pureOpticsLocked) freeBlasts += 2 * prismCopies;
        }
        addWeaponMastery('prism-compass', 1);
        pushStep({
          kind: 'prism',
          sourceRef: 'weapon:prism-compass',
          sourceName: prismBranch === 'B' ? 'Spectrum Nova' : prismBranch === 'A' ? 'Apex Prism' : 'Prism Compass',
          icon: 'delapouite/prism',
          accent: '#7C3AED',
          causeText: prismBranch === 'B'
            ? `All-Different → +${addPct}% Laser/Blast & 2 free Lasers + 2 free Blasts!`
            : prismBranch === 'A'
              ? `All-Different → +${addPct}% Laser/Blast & +${5 * prismCopies}% Echo all climb!`
              : `All-Different → +${addPct}% Laser & +${addPct}% Blast all climb!`,
          badge: prismBranch === 'B' ? 'FREE 2🔦+2💥!' : `+${addPct}% PERM!`,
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
        fight.tempBlastBonusPct += 5 * us;
        fight.tempEchoBonusPct += 2 * us;
        const c = awardCoins(4 * us);
        pushStep({
          kind: 'prism',
          sourceRef: 'relic:unique-snowball',
          sourceName: 'Unique Catalyst',
          icon: 'delapouite/polar-star',
          accent: '#7C3AED',
          causeText: `All-Different → +${5 * us}% Blast, +${2 * us}% Echo this floor & +${c}¢!`,
          badge: `+${5 * us}%💥 · +${c}¢`,
          damageDelta: 0,
          coinsDelta: c,
          affectedSlots: matchedSlots,
          vfx: 'starburst',
          weaponVoiceId: 'echo-stone',
          highlightAttr: 'prism',
          sound: 'rainbow',
        });
      }
    }

    if (t.isAllSameEverything) {
      run.attrs.cloneCount = (run.attrs.cloneCount ?? 0) + 1;
    }

    // Snowball damage step
    const snowCopies = effectiveWeaponTriggers(run, 'snowball', weaponTrigOpts);
    if (snowCopies > 0 && (run.attrs.snowballDmg ?? 0) > 0) {
      const snowBranch = getLabWeaponEvoBranch(run, 'snowball');
      const snowDmg = scaleDmg((run.attrs.snowballDmg ?? 0) * snowCopies, 'weapon');
      const triggersBlast = !isEcho && snowBranch === 'B' && !pureOpticsLocked && fight.matches % 3 === 0;
      if (triggersBlast) freeBlasts += snowCopies;
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:snowball',
        sourceName: snowBranch ? 'Avalanche Roll' : 'Snowball',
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

    // War Drum & Speed Sparks (NO hidden raiseTo caps — Bugs R3 & R4 killed!)
    const drumCopies = effectiveWeaponTriggers(run, 'war-drum', weaponTrigOpts);
    if (drumCopies > 0 && isFastMatch && fight.streak > 0) {
      const drumBranch = getLabWeaponEvoBranch(run, 'war-drum');
      const drumDmg = scaleDmg((drumBranch === 'B' ? 14 : 5) * fight.streak * drumCopies, 'weapon');
      const powerTargets = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i)),
        rng
      ).slice(0, 2);
      for (const pt of powerTargets) {
        fight.board[pt] = { ...fight.board[pt], bonusPoints: (fight.board[pt].bonusPoints ?? 0) + 5 * drumCopies };
      }
      if (drumBranch === 'A') {
        fight.tempRicochetBonusPct += 20 * drumCopies;
        for (const ms of matchedSlots) addSlotPower(ms, 2 * drumCopies);
      } else if (drumBranch === 'B') {
        fight.tempCritBonusPct += 15 * drumCopies;
      }
      pushStep({
        kind: 'streak',
        sourceRef: 'weapon:war-drum',
        sourceName: drumBranch ? 'Thunder Cadence' : 'War Drum',
        icon: 'delapouite/drum',
        accent: '#EA580C',
        causeText: `Speed Streak ${fight.streak}× → +${drumDmg} damage & +${5 * drumCopies} Power on 2 cards!`,
        badge: `+${drumDmg} · ${fight.streak}×`,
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
      const c = awardCoins(4 * spCount);
      fight.tempFireBonusPct += 15 * spCount; // Uncapped!
      pushStep({
        kind: 'fire',
        sourceRef: 'relic:speed-sparks',
        sourceName: 'Speed Sparks',
        icon: 'lorc/flame-tunnel',
        accent: '#EA580C',
        causeText: `Fast Set → +${15 * spCount}% Fire this floor & +${c} Coins!`,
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

    // Shields (Fortress Vault & Aegis Ward — Bug M7 removed!)
    const fm = relicCount(run, 'shield-mint');
    if (!isEcho && fm > 0 && run.hearts >= run.maxHearts && fight.matches % 2 === 0) {
      const beforeSh = fight.shields;
      fight.shields = Math.min(5, fight.shields + fm);
      const gainedSh = fight.shields - beforeSh;
      const c = awardCoins(4 * fm);
      pushStep({
        kind: 'shield',
        sourceRef: 'relic:shield-mint',
        sourceName: 'Fortress Vault',
        icon: 'lorc/eye-shield',
        accent: '#15803D',
        causeText: `Full hearts → +${gainedSh} Shield & +${c} Coins!`,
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

    const aegisCopies = effectiveWeaponTriggers(run, 'aegis-ward', weaponTrigOpts);
    if (aegisCopies > 0 && fight.shields > 0) {
      const aegisBranch = getLabWeaponEvoBranch(run, 'aegis-ward');
      const shDmg = scaleDmg(fight.shields * 14 * aegisCopies, 'weapon');
      if (!isEcho && aegisBranch === 'B' && !pureOpticsLocked && fight.matches % 3 === 0) {
        fight.shields = Math.min(5, fight.shields + 1);
        freeBlasts += fight.shields; // No Math.min(3) cap!
      }
      pushStep({
        kind: 'shield',
        sourceRef: 'weapon:aegis-ward',
        sourceName: aegisBranch ? 'Retribution Aegis' : 'Aegis Ward',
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
    if (hpCount > 0 && run.coins >= 12) {
      const rawBonus = Math.floor(run.coins / 12) * hpCount; // Uncapped!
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
    const amberCount = relicCount(run, 'amber-hammer');
    const scytheCount = relicCount(run, 'harvest-scythe');
    const fertilizerMult = relicCount(run, 'miracle-fertilizer') > 0 ? 2 : 1;
    const orchardReplants: LabOrchardKind[] = [];

    for (const s of matchedSlots) {
      const card = fight.board[s];
      const stickyLeft = card.stickyCharges ?? card.health ?? 1;

      // Double-Dip Sap pays +5¢ every time you match a Sticky card!
      if (sapCount > 0 && stickyLeft > 1) {
        const sc = awardCoins(5 * sapCount);
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:double-dip-sap',
          sourceName: 'Double-Dip Sap',
          icon: 'delapouite/swamp',
          accent: '#D97706',
          causeText: `Matched Sticky card → +${sc} Coins!`,
          badge: `+${sc}¢`,
          damageDelta: 0,
          coinsDelta: sc,
          affectedSlots: [s],
          vfx: 'coin',
          highlightAttr: 'coins',
          sound: 'coin',
        });
      }

      // Oil Slick / Proximity Mine / Prism Splitter on manually matched cards!
      if (card.stamps?.includes('oil') && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(card.id);
        addWeaponMastery('oil-canister', 1);
        waveQueue.push({
          kind: 'fire',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'oil-match',
          bonusDmgMult: getLabWeaponEvoBranch(run, 'oil-canister') === 'B' ? 2 : 1,
          sourceRefOverride: 'weapon:oil-canister',
          sourceNameOverride: 'Oil Slick Inferno',
        });
        if (getLabWeaponEvoBranch(run, 'oil-canister') === 'B') {
          waveQueue.push({ kind: 'blast', originSlot: s, overchargeMult: 1, hopDepth: 1, provenance: 'napalm-drum' });
        }
      }
      if (card.stamps?.includes('powder') && !triggeredCardIdsThisSet.has(card.id) && !pureOpticsLocked) {
        triggeredCardIdsThisSet.add(card.id);
        addWeaponMastery('proximity-mine', 1);
        waveQueue.push({
          kind: 'blast',
          originSlot: s,
          overchargeMult: 1,
          hopDepth: 1,
          provenance: 'mine-match',
          crater8: true,
          bonusDmgMult: getLabWeaponEvoBranch(run, 'proximity-mine') === 'B' ? 2 : 1,
          sourceRefOverride: 'weapon:proximity-mine',
          sourceNameOverride: 'Proximity Mine',
        });
      }
      if (card.stamps?.includes('prism') && !triggeredCardIdsThisSet.has(card.id)) {
        triggeredCardIdsThisSet.add(card.id);
        waveQueue.push({ kind: 'laser', originSlot: s, overchargeMult: 1, hopDepth: 1, provenance: 'prism-stamp' });
      }

      if (stickyLeft > 1) {
        const nextSticky = stickyLeft - 1;
        fight.board[s] = { ...card, health: nextSticky, stickyCharges: nextSticky };
        if (card.bounty) {
          const chipDmg = scaleDmg(15, 'weapon');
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
            sound: 'anvil',
          });
        }
      } else {
        wave0ClearedSlots.add(s);

        // Amber Hammer + Sticky Shrapnel + Field Stone Evo B (Horizon Monolith) on breaking a Sticky / Piñata card!
        const brokeSticky = Boolean(card.bounty || card.stickyCharges === 1 || card.health === 1 && card.stickyCharges !== undefined);
        if (brokeSticky && getLabWeaponEvoBranch(run, 'field-stone') === 'B') {
          fight.horizonStickyCleared = (fight.horizonStickyCleared ?? 0) + 1;
          if (fight.horizonStickyCleared % 3 === 0) {
            run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 30;
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:field-stone',
              sourceName: 'Horizon Monolith',
              icon: 'lorc/stone-sphere',
              accent: '#15803D',
              causeText: '3 Sticky cards cleared → +30% damage all climb!',
              badge: '+30% CLIMB!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'starburst',
              weaponVoiceId: 'field-stone',
              highlightAttr: 'board',
              sound: 'anvil',
            });
          }
        }
        if (brokeSticky && amberCount > 0) {
          const ahDmg = scaleDmg(25 * amberCount, 'relic');
          fight.tempBlastBonusPct += 10 * amberCount;
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:amber-hammer',
            sourceName: 'Amber Hammer',
            icon: 'lorc/gear-hammer',
            accent: '#D97706',
            causeText: `Broke Sticky card → +${ahDmg} damage & +${10 * amberCount}% Blast this floor!`,
            badge: `+${ahDmg} · +${10 * amberCount}%💥`,
            damageDelta: ahDmg,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'explosion',
            highlightAttr: 'blast',
            sound: 'blast',
          });
        }
        if (brokeSticky && relicCount(run, 'sticky-shrapnel') > 0) {
          const ss = relicCount(run, 'sticky-shrapnel');
          if (!pureOpticsLocked) freeBlasts += ss;
          addSlotPower(s, 3 * ss);
          pushStep({
            kind: 'slot_power',
            sourceRef: 'relic:sticky-shrapnel',
            sourceName: 'Sticky Shrapnel',
            icon: 'lorc/spark-spirit',
            accent: '#DB2777',
            causeText: `Broke Sticky → +${ss} free Blast & +${3 * ss} Spot Power!`,
            badge: `FREE BLAST · +${3 * ss}`,
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: [s],
            vfx: 'anvil',
            weaponVoiceId: 'pinata',
            highlightAttr: 'blast',
            sound: 'anvil',
          });
        }

        if (card.bounty) {
          const pinBranch = getLabWeaponEvoBranch(run, 'pinata');
          const pDmg = scaleDmg(card.bounty, 'weapon');
          const pCoins = awardCoins(12);
          addWeaponMastery('pinata', 1);
          if (pinBranch === 'A') {
            for (const nb of neighborsOf(s, fight.board.length)) {
              fight.board[nb] = { ...fight.board[nb], holo: true };
            }
            const rehang = shuffle(
              Array.from({ length: fight.board.length }, (_, i) => i).filter(
                i => !matchedSlots.includes(i) && !wave0ClearedSlots.has(i) && !fight.board[i].bounty && !isSlotOrchard(fight.board[i])
              ),
              rng
            )[0];
            if (rehang !== undefined) {
              const hits = 2 + sapCount;
              fight.board[rehang] = { ...fight.board[rehang], health: hits, stickyCharges: hits, bounty: 80 };
            }
          }
          pushStep({
            kind: 'pinata',
            sourceRef: 'weapon:pinata',
            sourceName: pinBranch === 'B' ? 'Powder Keg' : pinBranch === 'A' ? 'Gilded Jackpot' : 'Piñata',
            icon: 'delapouite/pinata',
            accent: '#DB2777',
            causeText: pinBranch === 'A' ? 'Piñata popped! Neighbors Holo & fresh Piñata hung!' : 'Piñata popped!',
            badge: `+${pDmg} · +${pCoins}¢`,
            damageDelta: pDmg,
            coinsDelta: pCoins,
            affectedSlots: [s],
            vfx: 'explosion',
            weaponVoiceId: 'pinata',
            highlightAttr: 'coins',
            sound: 'blast',
          });
        }

        // Manual Orchard Harvests (ONLY manual match can harvest or break Orchard toys!)
        if (!isEcho && (card.orchardKind === 'greedy_chest' || (card.chest ?? 0) > 0)) {
          const chestBranch = getLabWeaponEvoBranch(run, 'greedy-chest');
          const times = scytheCount > 0 ? 1.25 : 1;
          const chestDmg = scaleDmg(Math.round((card.chest ?? 15) * times), 'weapon');
          const chestCoins = awardCoins(Math.round((card.bonusMoney ?? 5) * times));
          addWeaponMastery('greedy-chest', 1);
          if (chestBranch === 'A') {
            orchardReplants.push('greedy_chest', 'greedy_chest');
          } else if (scytheCount > 0) {
            orchardReplants.push('greedy_chest');
          }
          pushStep({
            kind: 'mark',
            sourceRef: 'weapon:greedy-chest',
            sourceName: chestBranch === 'B' ? "King's Vault" : chestBranch === 'A' ? 'Mimic Vault' : 'Greedy Chest',
            icon: 'skoll/open-treasure-chest',
            accent: '#B45309',
            causeText: `Opened Greedy Chest${times > 1 ? ' TWICE (Harvest Scythe)' : ''} → +${chestDmg} damage & +${chestCoins}¢!`,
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
          const ripeGoal = bonsaiBranch === 'A' ? 2 : 3;
          const stacks = card.orchardStacks ?? 0;
          if (stacks >= ripeGoal) {
            const times = scytheCount > 0 ? 1.5 : 1;
            const dmgBoost = Math.round((bonsaiBranch === 'B' ? 30 : 15) * times);
            const bonusC = bonsaiBranch === 'B' ? awardCoins(Math.round(15 * times)) : 0;
            run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + dmgBoost;
            addWeaponMastery('bonsai-sapling', 1);
            if (bonsaiBranch === 'A' || scytheCount > 0) orchardReplants.push('bonsai');
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:bonsai-sapling',
              sourceName: bonsaiBranch === 'B' ? 'World Tree' : bonsaiBranch === 'A' ? 'Ancient Orchard' : 'Bonsai Sapling',
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: `Harvested ripe Bonsai (${stacks}/${ripeGoal})${times > 1 ? ' TWICE' : ''} → +${dmgBoost}% damage all climb!`,
              badge: `+${dmgBoost}% CLIMB!`,
              damageDelta: 0,
              coinsDelta: bonusC,
              affectedSlots: [s],
              vfx: 'starburst',
              weaponVoiceId: 'bonsai-sapling',
              highlightAttr: 'board',
              sound: 'rainbow',
            });
          } else {
            pushStep({
              kind: 'board',
              sourceRef: 'weapon:bonsai-sapling',
              sourceName: 'Bonsai Sapling',
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: `Bonsai picked early (${stacks}/${ripeGoal}) — no bloom yet!`,
              badge: `${stacks}/${ripeGoal} EARLY`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'ring',
              weaponVoiceId: 'bonsai-sapling',
              highlightAttr: 'board',
              sound: 'anvil',
            });
          }
        }

        if (!isEcho && card.orchardKind === 'piggy_nest') {
          const stacks = card.orchardStacks ?? 0;
          const currentRate = 5 + stacks * 3;
          const times = scytheCount > 0 ? 2 : 1;
          const smashCoins = awardCoins(currentRate * 3 * times);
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
              causeText: `Hatched ripe Chrysalis (3/3) → TRIPLE damage on this Set!`,
              badge: '×3 HATCH!',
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
          fight.goldenEggSlot = null;
          fight.goldenEggCardId = null;
          if (gooseBranch === 'B' && (card.orchardStacks ?? 0) > 0) {
            const storedPct = (card.orchardStacks ?? 0) * 40;
            const releaseDmg = scaleDmg(Math.round(firstPassCoreDmg * (storedPct / 100)), 'weapon');
            pushStep({
              kind: 'luck',
              sourceRef: 'weapon:golden-goose',
              sourceName: 'Golden Motherlode',
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `Unleashed Golden Egg (+${storedPct}% stored power → +${releaseDmg} damage)!`,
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
              badge: 'EGG CRACKED!',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: [s],
              vfx: 'ring',
              weaponVoiceId: 'golden-goose',
              highlightAttr: 'luck',
              sound: 'anvil',
            });
          }
        }

        // Mirror Stamp (`applyMirrorStampCopy`, once/floor, Wave-0-Only lock, 40% identical-DNA guard!)
        if (!isEcho && !fight.mirrorStampUsedThisFloor && card.stamps?.includes('mirror') && card.deckCardId) {
          const otherMatched = liveCards.find(oc => oc.id !== card.id && oc.deckCardId && oc.deckCardId !== card.deckCardId);
          if (otherMatched?.deckCardId) {
            const copyRes = applyMirrorStampCopy(deckState.deck, card.deckCardId, otherMatched.deckCardId);
            if (copyRes.copied) {
              fight.mirrorStampUsedThisFloor = true;
              deckState = { ...deckState, deck: copyRes.deck };
              run.deck = copyRes.deck;
              pushStep({
                kind: 'board',
                sourceRef: 'board',
                sourceName: 'Mirror Stamp',
                icon: 'lorc/mirror-mirror',
                accent: '#0E7490',
                causeText: 'Mirror Stamp permanently cloned this card onto its match partner!',
                badge: 'MIRROR COPY!',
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
          const kg = relicCount(run, 'kintsugi-gold');
          if (kg > 0) {
            run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 20 * kg;
            const kc = awardCoins(10 * kg);
            pushStep({
              kind: 'holo',
              sourceRef: 'relic:kintsugi-gold',
              sourceName: 'Kintsugi Gold',
              icon: 'lorc/shattered-glass',
              accent: '#CA8A04',
              causeText: `Glass shattered → +${20 * kg}% damage all climb & +${kc} Coins!`,
              badge: `+${20 * kg}% · +${kc}¢`,
              damageDelta: 0,
              coinsDelta: kc,
              affectedSlots: [s],
              vfx: 'sparkle',
              highlightAttr: 'holo',
              sound: 'coin',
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
          const nextChest = chestBranch === 'B'
            ? (card.chest ?? 20) * 2
            : (card.chest ?? 20) + 20 * fertilizerMult;
          const nextMoney = chestBranch === 'B'
            ? (card.bonusMoney ?? 5) * 2
            : (card.bonusMoney ?? 5) + 5 * fertilizerMult;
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
          const gooseCopies = effectiveWeaponTriggers(run, 'golden-goose', { isFoxFast, isFourthBeat });
          const gooseBranch = getLabWeaponEvoBranch(run, 'golden-goose');
          fight.board[i] = { ...card, orchardStacks: (card.orchardStacks ?? 0) + fertilizerMult };
          addWeaponMastery('golden-goose', 1);
          const untouched = shuffle(
            Array.from({ length: fight.board.length }, (_, idx) => idx).filter(
              idx => !matchedSlots.includes(idx) && !wave0ClearedSlots.has(idx) && idx !== i
            ),
            rng
          );
          const hatched: number[] = [];
          for (let g = 0; g < Math.max(1, gooseCopies) * fertilizerMult; g++) {
            const target = untouched[g] ?? untouched[0];
            if (target === undefined) break;
            if (gooseBranch === 'A') {
              fight.board[target] = { ...fight.board[target], holo: true, bonusMoney: (fight.board[target].bonusMoney ?? 0) + 6 };
            } else if (rng() < 0.5) {
              fight.board[target] = { ...fight.board[target], holo: true };
            } else {
              fight.board[target] = { ...fight.board[target], bonusMoney: (fight.board[target].bonusMoney ?? 0) + 5 };
            }
            hatched.push(target);
          }
          if (hatched.length > 0) {
            const gooseDmg = scaleDmg((gooseBranch === 'A' ? 38 : 30) * hatched.length, 'weapon');
            pushStep({
              kind: 'luck',
              sourceRef: 'weapon:golden-goose',
              sourceName: gooseBranch === 'A' ? 'Gilded Flock' : 'Golden Goose',
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `Safe Set → hatched ${hatched.length} Holo/Gold card${hatched.length === 1 ? '' : 's'} & dealt +${gooseDmg}!`,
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

    // Piñata Evo B (Powder Keg): matching 2+ Piñatas wipes the whole board and adds +50% damage!
    if (getLabWeaponEvoBranch(run, 'pinata') === 'B' && liveCards.filter(c => Boolean(c.bounty)).length >= 2) {
      run.attrs.bonusMatchDmgPct = (run.attrs.bonusMatchDmgPct ?? 0) + 50;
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

    // ── Magnet Marks, Links Snap, Spatial Board Weapons & Holo Converters ────
    if (matchedMarkedSlots.length > 0 && hasLabWeapon(run, 'magnet')) {
      const magCopies = effectiveWeaponTriggers(run, 'magnet', weaponTrigOpts);
      const magBranch = getLabWeaponEvoBranch(run, 'magnet');
      const mDmg = scaleDmg((magBranch === 'B' ? 65 : 38) * matchedMarkedSlots.length * magCopies, 'weapon');
      addWeaponMastery('magnet', matchedMarkedSlots.length);
      if (magBranch === 'A') {
        freeLasers += magCopies;
        forcedLaserColSlot = matchedMarkedSlots[0];
      } else if (magBranch === 'B') {
        bonusEchoPctThisMatch += 25 * magCopies;
      }
      pushStep({
        kind: 'mark',
        sourceRef: 'weapon:magnet',
        sourceName: magBranch === 'B' ? 'Polar Pull' : magBranch === 'A' ? 'Lodestone Beam' : 'Magnet',
        icon: 'lorc/magnet',
        accent: '#BE123C',
        causeText: `Matched ${matchedMarkedSlots.length} Mark${matchedMarkedSlots.length === 1 ? '' : 's'} → +${mDmg} damage${magBranch === 'B' ? ' & +25% Echo' : ''}!`,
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

    // Snap Connected Links (1-hop base, 2-hop Evo A, +24 & free Blast Evo B!)
    const linkBranch = getLabWeaponEvoBranch(run, 'link-stone');
    const linkHops = linkBranch ? 2 : 1;
    const snapped = snapConnectedComponents(fight.connections, matchedSlots, linkHops);
    if (snapped.snappedEdgeCount > 0) {
      fight.connections = snapped.remaining;
      fight.linksSnappedThisFight += snapped.snappedEdgeCount;
      run.stats.totalLinksSnapped += snapped.snappedEdgeCount;
      const perLink = linkBranch === 'B' ? 36 : linkBranch === 'A' ? 22 : 15;
      if (linkBranch === 'B' && !pureOpticsLocked) freeBlasts += 1;
      const linkDmg = scaleDmg(Math.max(1, snapped.extraSlots.length || snapped.snappedEdgeCount) * perLink, 'weapon');
      for (const es of snapped.extraSlots) {
        if (!isSlotAoEImmune(fight.board[es], false)) wave0ClearedSlots.add(es);
      }
      tryCollectHiddenChest(snapped.extraSlots);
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
        bonusEchoPctThisMatch += 35 * vt;
        pushStep({
          kind: 'echo',
          sourceRef: 'relic:volatile-tethers',
          sourceName: 'Volatile Tethers',
          icon: 'lorc/lightning-branches',
          accent: '#7C3AED',
          causeText: `${snapped.snappedEdgeCount} Links snapped → +${35 * vt}% Echo!`,
          badge: `+${35 * vt}% ECHO`,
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
            causeText: 'Snapped 2 Links at full hearts → +1 Shield!',
            badge: '+1 SHIELD',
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

    // Neat Freak (Bug R5 KILLED: no raiseTo(80) cap!)
    const neatCopies = effectiveWeaponTriggers(run, 'neat-freak', weaponTrigOpts);
    if (neatCopies > 0 && touching3) {
      const neatBranch = getLabWeaponEvoBranch(run, 'neat-freak');
      const nDmg = scaleDmg((neatBranch === 'B' ? 60 : 38) * neatCopies, 'weapon');
      const nBlast = 15 * neatCopies;
      fight.tempBlastBonusPct += nBlast; // Uncapped!
      if (neatBranch === 'A') {
        for (const s of matchedSlots) addSlotPower(s, 3 * neatCopies);
      }
      addWeaponMastery('neat-freak', 1);
      pushStep({
        kind: 'board',
        sourceRef: 'weapon:neat-freak',
        sourceName: neatBranch ? 'Zen Grid' : 'Neat Freak',
        icon: 'delapouite/feather-duster',
        accent: '#0891B2',
        causeText: `Touching cluster → +${nDmg} damage & +${nBlast}% Blast this floor!`,
        badge: `+${nDmg} · +${nBlast}%💥`,
        damageDelta: nDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'sparkle',
        weaponVoiceId: 'neat-freak',
        highlightAttr: 'blast',
        sound: 'anvil',
      });
    }

    // Mirror Shard
    const mirrorCopies = effectiveWeaponTriggers(run, 'mirror-shard', weaponTrigOpts);
    if (mirrorCopies > 0 && fight.lastMatchedSlots.length > 0) {
      const prevSet = new Set(fight.lastMatchedSlots);
      const reused = matchedSlots.filter(s => prevSet.has(s));
      if (reused.length > 0) {
        const mBranch = getLabWeaponEvoBranch(run, 'mirror-shard');
        const targets = new Set<number>();
        for (const s of reused) {
          if (mBranch === 'A') {
            for (const rs of rowSlotsOf(s, fight.board.length)) targets.add(rs);
          } else {
            targets.add(s);
          }
        }
        const targetArr = [...targets];
        const addAmt = (mBranch === 'B' ? 9 : 6) * mirrorCopies;
        for (const tSlot of targetArr) addSlotPower(tSlot, addAmt);
        pushStep({
          kind: 'slot_power',
          sourceRef: 'weapon:mirror-shard',
          sourceName: mBranch ? 'Anvil Row' : 'Mirror Shard',
          icon: 'lorc/anvil',
          accent: '#D97706',
          causeText: `Reused spot → +${addAmt} permanent Spot Power!`,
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
        const allLineSlots = new Set<number>();
        for (const line of completedLines) {
          fight.bingoCount = (fight.bingoCount ?? 0) + 1;
          const idxNum = fight.bingoCount - 1;
          totalBingoRaw += (25 + 15 * idxNum) * bingoCount;
          for (const s of line) {
            allLineSlots.add(s);
            if (!isSlotAoEImmune(fight.board[s], false)) wave0ClearedSlots.add(s);
            stamped.delete(s);
          }
        }
        const affected = [...allLineSlots];
        tryCollectHiddenChest(affected);
        const totalBingoDmg = scaleDmg(totalBingoRaw, 'relic');
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:bingo-card',
          sourceName: 'Bingo Card',
          icon: 'delapouite/bingo',
          accent: '#EA580C',
          causeText: `BINGO #${fight.bingoCount}! Blasted line for +${totalBingoDmg} damage!`,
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

    // Bowling Ball (Orchard-immune!)
    const bowlCopies = effectiveWeaponTriggers(run, 'bowling-ball', weaponTrigOpts);
    if (bowlCopies > 0) {
      const bowlBranch = getLabWeaponEvoBranch(run, 'bowling-ball');
      const boardLen = fight.board.length;
      const mRows = matchedSlots.map(s => Math.floor(s / LAB_GRID_COLS));
      const mCols = matchedSlots.map(s => s % LAB_GRID_COLS);
      const allRow = mRows[0] === mRows[1] && mRows[1] === mRows[2];
      const allCol = mCols[0] === mCols[1] && mCols[1] === mCols[2];
      if (allRow || allCol) {
        const line = allRow ? rowSlotsOf(matchedSlots[0], boardLen) : colSlotsOf(matchedSlots[0], boardLen);
        for (const s of line) {
          if (!isSlotAoEImmune(fight.board[s], false)) wave0ClearedSlots.add(s);
          if (bowlBranch === 'A') addSlotPower(s, 5);
        }
        tryCollectHiddenChest(line);
        const strikeDmg = scaleDmg((bowlBranch === 'B' ? 105 : 60) * bowlCopies, 'weapon');
        addWeaponMastery('bowling-ball', 1);
        pushStep({
          kind: 'laser',
          sourceRef: 'weapon:bowling-ball',
          sourceName: bowlBranch === 'B' ? 'Turkey Strike' : bowlBranch === 'A' ? 'Waxed Lanes' : 'Bowling Ball',
          icon: 'delapouite/bowling-strike',
          accent: '#B91C1C',
          causeText: `3-in-a-line STRIKE → +${strikeDmg} damage!`,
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
        const sharedRow = mRows[0] === mRows[1] ? mRows[0] : mRows[1] === mRows[2] ? mRows[1] : mRows[0] === mRows[2] ? mRows[0] : -1;
        const sharedCol = mCols[0] === mCols[1] ? mCols[0] : mCols[1] === mCols[2] ? mCols[1] : mCols[0] === mCols[2] ? mCols[0] : -1;
        const rowLine = sharedRow >= 0 ? rowSlotsOf(sharedRow * LAB_GRID_COLS, boardLen) : [];
        const colLine = sharedCol >= 0 ? colSlotsOf(sharedCol, boardLen) : [];
        const bowlLine = colLine.length >= rowLine.length ? colLine : rowLine;
        if (bowlLine.length > 0) {
          for (const s of bowlLine) {
            if (!isSlotAoEImmune(fight.board[s], false)) wave0ClearedSlots.add(s);
            if (bowlBranch === 'A') addSlotPower(s, 5);
          }
          tryCollectHiddenChest(bowlLine);
          const bowlDmg = scaleDmg(bowlLine.length * (bowlBranch === 'B' ? 24 : 14) * bowlCopies, 'weapon');
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:bowling-ball',
            sourceName: 'Bowling Ball',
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

    // Card Lasso
    const lassoCopies = effectiveWeaponTriggers(run, 'card-lasso', weaponTrigOpts);
    if (lassoCopies > 0) {
      const lassoBranch = getLabWeaponEvoBranch(run, 'card-lasso');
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
        const pwrAdd = (lassoBranch === 'A' ? 8 : 5) * lassoCopies;
        for (const ts of trapped) {
          fight.board[ts] = { ...fight.board[ts], bonusPoints: (fight.board[ts].bonusPoints ?? 0) + pwrAdd };
        }
        const lassoDmg = scaleDmg(trapped.length * (lassoBranch === 'B' ? 22 : 14) * lassoCopies, 'weapon');
        addWeaponMastery('card-lasso', trapped.length);
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:card-lasso',
          sourceName: lassoBranch ? 'Blast Corral' : 'Card Lasso',
          icon: 'delapouite/lasso',
          accent: '#B45309',
          causeText: `Lassoed ${trapped.length} cards → +${lassoDmg} damage & +${pwrAdd} Power each!`,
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

    // Twin Seed (Orchard-immune!)
    const twinCopies = effectiveWeaponTriggers(run, 'twin-seed', weaponTrigOpts);
    if (twinCopies > 0) {
      const twinBranch = getLabWeaponEvoBranch(run, 'twin-seed');
      const matchedSet = new Set(matchedSlots);
      const poppedTwins: number[] = [];
      const cardsMatchActive = (a: LabCard, b: LabCard) =>
        fight.activeAttributes.every(attr => a[attr] === b[attr]);
      for (let k = 0; k < liveCards.length; k++) {
        const mc = liveCards[k];
        if (mc.isWild) continue;
        const foundIdx = fight.board.findIndex(
          (bc, idx) =>
            !matchedSet.has(idx) &&
            !wave0ClearedSlots.has(idx) &&
            !poppedTwins.includes(idx) &&
            !isSlotAoEImmune(bc, false) &&
            !bc.isWild &&
            (bc.twinOf === mc.id || mc.twinOf === bc.id || cardsMatchActive(bc, mc))
        );
        if (foundIdx >= 0) poppedTwins.push(foundIdx);
      }
      if (poppedTwins.length > 0) {
        for (const ps of poppedTwins) wave0ClearedSlots.add(ps);
        tryCollectHiddenChest(poppedTwins);
        const twinDmg = scaleDmg(poppedTwins.length * (twinBranch === 'B' ? 50 : 32) * twinCopies, 'weapon');
        addWeaponMastery('twin-seed', poppedTwins.length);
        if (twinBranch === 'A') bonusEchoPctThisMatch += 10 * twinCopies;
        pushStep({
          kind: 'echo',
          sourceRef: 'weapon:twin-seed',
          sourceName: twinBranch ? 'Mirrored Echo' : 'Twin Seed',
          icon: 'delapouite/gemini',
          accent: '#0D9488',
          causeText: `Popped ${poppedTwins.length} Twin${poppedTwins.length === 1 ? '' : 's'} for +${twinDmg} damage!`,
          badge: `TWIN +${twinDmg}`,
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

    // Holo Converters (Holo Fuse & Holo Mint)
    if (holoCount > 0) {
      const hf = relicCount(run, 'holo-fuse');
      if (hf > 0 && !pureOpticsLocked && !isEcho) {
        freeBlasts += hf;
        pushStep({
          kind: 'blast',
          sourceRef: 'relic:holo-fuse',
          sourceName: 'Holo Fuse',
          icon: 'lorc/comet-spark',
          accent: '#0369A1',
          causeText: `Holo matched → +${hf} free fresh-card Blast!`,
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
        run.attrs.luck += 4 * hm;
        pushStep({
          kind: 'coin',
          sourceRef: 'relic:holo-mint',
          sourceName: 'Holo Mint',
          icon: 'lorc/gems',
          accent: '#0284C7',
          causeText: `Holo matched → +${c} Coins & +${4 * hm} Luck all climb!`,
          badge: `+${c}¢ · +${4 * hm}🍀`,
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

    // Hydraulic Press / Scrap Press (Trash Compactor Evo A: Board Wipe every 3rd Set -> 2 Glass cards!)
    if (!isEcho && getLabWeaponEvoBranch(run, 'trash-compactor') === 'A' && fight.matches % 3 === 0) {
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

    // ── Fused Weapon Unions (All 24 Curated Phase-1 + 666 Composed Unions via `unions.ts`!) ─
    for (const slot of run.weaponSlots ?? []) {
      if (
        !slot.unionId ||
        !slot.unionPartnerId ||
        slot.unionId.startsWith('union-self-') ||
        slot.unionId.startsWith('self:')
      ) {
        continue;
      }
      if (executedUnionsThisSet.has(slot.uid)) continue;
      executedUnionsThisSet.add(slot.uid);
      const uRef = `weapon:${slot.id}`;
      const uName = slot.unionName ?? 'Weapon Union';

      switch (slot.unionId) {
        case 'union-nova-cannon':
          hasNovaCannonUnion = true;
          break;
        case 'union-solar-refinery': {
          hasSolarRefineryUnion = true;
          const oilSlot = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i])), rng)[0];
          if (oilSlot !== undefined) {
            fight.board[oilSlot] = { ...fight.board[oilSlot], stamps: [...new Set([...(fight.board[oilSlot].stamps ?? []), 'oil' as const])] };
            if (!fight.oiledSlots?.includes(oilSlot)) fight.oiledSlots = [...(fight.oiledSlots ?? []), oilSlot];
          }
          break;
        }
        case 'union-chain-crater': {
          hasChainCraterUnion = true;
          const mSlot = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i]) && !fight.board[i].stamps?.includes('powder')), rng)[0];
          if (mSlot !== undefined) {
            fight.board[mSlot] = { ...fight.board[mSlot], stamps: [...(fight.board[mSlot].stamps ?? []), 'powder'] };
          }
          break;
        }
        case 'union-dragon-forge':
          hasDragonForgeUnion = true;
          break;
        case 'union-frostbite-shiv':
          hasFrostbiteShivUnion = true;
          break;
        case 'union-gilded-dragon': {
          if (!isEcho) {
            const pick = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i) && !isSlotOrchard(fight.board[i])), rng)[0];
            if (pick !== undefined) fight.board[pick] = { ...fight.board[pick], holo: true };
            for (let i = 0; i < fight.board.length; i++) {
              if (fight.board[i].orchardKind === 'greedy_chest' || (fight.board[i].chest ?? 0) > 0) {
                fight.board[i] = { ...fight.board[i], chest: (fight.board[i].chest ?? 15) + 15, bonusMoney: (fight.board[i].bonusMoney ?? 5) + 6 };
              }
            }
            const gCoins = awardCoins(6);
            pushStep({
              kind: 'luck',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'delapouite/golden-egg',
              accent: '#CA8A04',
              causeText: `Gilded Dragon hatched 1 Holo & banked +15 damage and +${gCoins}¢!`,
              badge: `DRAGON +${gCoins}¢`,
              damageDelta: 0,
              coinsDelta: gCoins,
              affectedSlots: pick !== undefined ? [pick] : matchedSlots,
              vfx: 'sparkle',
              highlightAttr: 'coins',
              sound: 'coin',
            });
          }
          break;
        }
        case 'union-accordion-grid': {
          if (!isEcho) {
            const accDmg = scaleDmg(40, 'weapon');
            for (const s of matchedSlots) addSlotPower(s, 4);
            pushStep({
              kind: 'board',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'lorc/gear-hammer',
              accent: '#475569',
              causeText: `Accordion Grid crushed cards for +${accDmg} damage & +4 Spot Power!`,
              badge: `CRUSH +${accDmg}`,
              damageDelta: accDmg,
              coinsDelta: 0,
              affectedSlots: matchedSlots,
              vfx: 'explosion',
              highlightAttr: 'board',
              sound: 'blast',
            });
          }
          break;
        }
        case 'union-twin-kaleidoscope': {
          const anchor = liveCards[2] ?? liveCards[0];
          const targets = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i) && !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel'), rng).slice(0, 2);
          for (const ts of targets) {
            fight.board[ts] = { ...fight.board[ts], shape: anchor.shape, color: anchor.color, number: anchor.number, shading: anchor.shading };
          }
          const tkDmg = scaleDmg(36, 'weapon');
          pushStep({
            kind: 'echo',
            sourceRef: uRef,
            sourceName: uName,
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
          break;
        }
        case 'union-arc-pinball': {
          if (allBolts) {
            boltRefillCount = Math.max(boltRefillCount, 3);
            waveQueue.push({
              kind: 'bounce',
              originSlot: matchedSlots[0],
              overchargeMult: 2,
              hopDepth: 0,
              provenance: 'union-arc-pinball',
              sourceRefOverride: uRef,
              sourceNameOverride: uName,
            });
          }
          break;
        }
        case 'union-avalanche-peak': {
          if (!isEcho) {
            run.attrs.snowballDmg = (run.attrs.snowballDmg ?? 0) + 8;
            if (!pureOpticsLocked) {
              waveQueue.push({
                kind: 'blast',
                originSlot: matchedSlots[0],
                overchargeMult: 1,
                hopDepth: 0,
                provenance: 'union-avalanche-peak',
                sourceRefOverride: uRef,
                sourceNameOverride: uName,
              });
            }
          }
          break;
        }
        case 'union-streamer-pinata': {
          const added = weaveLabLinks(2, true);
          const spDmg = snapped.snappedEdgeCount > 0 ? scaleDmg(28 * snapped.snappedEdgeCount, 'weapon') : 0;
          if (added.length > 0 || spDmg > 0) {
            pushStep({
              kind: 'pinata',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'delapouite/pinata',
              accent: '#DB2777',
              causeText: spDmg > 0 ? `Streamer Piñata snapped Links for +${spDmg} damage!` : 'Streamer Piñata wove +2 Links!',
              badge: spDmg > 0 ? `+${spDmg}` : '+2 LINKS',
              damageDelta: spDmg,
              coinsDelta: 0,
              affectedSlots: added.length > 0 ? added : matchedSlots,
              vfx: 'zap',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          break;
        }
        case 'union-sonic-boom': {
          if (isFastMatch) bonusEchoPctThisMatch += 20;
          if (isEcho) {
            const msAdded = addFightClockMs(fight, 2000);
            if (msAdded > 0) {
              pushStep({
                kind: 'echo',
                sourceRef: uRef,
                sourceName: uName,
                icon: 'lorc/sonic-boom',
                accent: '#7C3AED',
                causeText: 'Sonic Boom Echo added +2s to the clock!',
                badge: '+2s ECHO',
                damageDelta: 0,
                coinsDelta: 0,
                affectedSlots: matchedSlots,
                vfx: 'zap',
                highlightAttr: 'echo',
                sound: 'echo',
              });
            }
          }
          break;
        }
        case 'union-mural-master': {
          const row = rowSlotsOf(matchedSlots[0], fight.board.length);
          for (const rs of row) {
            if (!isSlotOrchard(fight.board[rs]) && fight.board[rs].material !== 'steel') {
              fight.board[rs] = { ...fight.board[rs], color: liveCards[0].color };
            }
            addSlotPower(rs, 4);
          }
          pushStep({
            kind: 'slot_power',
            sourceRef: uRef,
            sourceName: uName,
            icon: 'delapouite/palette',
            accent: '#C026D3',
            causeText: 'Mural Master painted the row & stamped +4 Spot Power!',
            badge: '+4 SPOT ROW',
            damageDelta: 0,
            coinsDelta: 0,
            affectedSlots: row,
            vfx: 'anvil',
            highlightAttr: 'slot_power',
            sound: 'anvil',
          });
          break;
        }
        case 'union-scorched-alley': {
          if (!pureOpticsLocked) {
            waveQueue.push({
              kind: 'fire',
              originSlot: matchedSlots[0],
              overchargeMult: 1,
              hopDepth: 0,
              provenance: 'union-scorched-alley',
              sourceRefOverride: uRef,
              sourceNameOverride: uName,
            });
          }
          break;
        }
        case 'union-bounty-corral': {
          const newlyMarked = stampFreshMarks(fight.board, 2, rng);
          const bcDmg = matchedMarkedSlots.length > 0 ? scaleDmg(25 * matchedMarkedSlots.length, 'weapon') : 0;
          if (bcDmg > 0 || newlyMarked.length > 0) {
            pushStep({
              kind: 'mark',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'delapouite/lasso',
              accent: '#BE123C',
              causeText: bcDmg > 0 ? `Bounty Corral popped Marks for +${bcDmg} damage!` : 'Bounty Corral marked 2 fresh cards!',
              badge: bcDmg > 0 ? `BOUNTY +${bcDmg}` : '+2 MARKS',
              damageDelta: bcDmg,
              coinsDelta: 0,
              affectedSlots: newlyMarked.length > 0 ? newlyMarked : matchedSlots,
              vfx: 'starburst',
              highlightAttr: 'marks',
              sound: 'anvil',
            });
          }
          break;
        }
        case 'union-deadeye-scope': {
          if (matchedMarkedSlots.length > 0) {
            for (const s of matchedSlots) addSlotPower(s, 5);
            const dsDmg = scaleDmg(30 * matchedMarkedSlots.length, 'weapon');
            pushStep({
              kind: 'crit',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'skoll/bullseye',
              accent: '#D97706',
              causeText: `Deadeye Scope hit Marks for +${dsDmg} damage & +5 Spot Power!`,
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
          break;
        }
        case 'union-ironwood-grove': {
          const reused = matchedSlots.some(s => fight.lastMatchedSlots.includes(s));
          if (reused) {
            for (const s of matchedSlots) addSlotPower(s, 6);
            for (let i = 0; i < fight.board.length; i++) {
              if (fight.board[i].orchardKind === 'bonsai') {
                fight.board[i] = { ...fight.board[i], orchardStacks: Math.min(3, (fight.board[i].orchardStacks ?? 0) + 1) };
              }
            }
            pushStep({
              kind: 'slot_power',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'lorc/sprout',
              accent: '#15803D',
              causeText: 'Ironwood Grove ripened Bonsai & added +6 Spot Power!',
              badge: '+6 SPOT · RIPEN',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: matchedSlots,
              vfx: 'anvil',
              highlightAttr: 'slot_power',
              sound: 'anvil',
            });
          }
          break;
        }
        case 'union-storm-beam': {
          if (allBolts) {
            boltRefillCount = 3;
            waveQueue.push(
              { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: uRef, sourceNameOverride: uName },
              { kind: 'laser', originSlot: matchedSlots[0], forcedCol: true, overchargeMult: 1, hopDepth: 0, provenance: 'union-storm-beam', sourceRefOverride: uRef, sourceNameOverride: uName }
            );
          }
          break;
        }
        case 'union-twin-joker': {
          const tjRaw = wildsInMatch > 0 ? 52 : 28;
          const tjDmg = scaleDmg(tjRaw, 'weapon');
          pushStep({
            kind: 'board',
            sourceRef: uRef,
            sourceName: uName,
            icon: 'delapouite/card-joker',
            accent: '#6D28D9',
            causeText: wildsInMatch > 0
              ? `Twin Joker unleashed full-damage Wild burst (+${tjDmg})!`
              : `Twin Joker dealt +${tjDmg} & primes full-damage Wilds!`,
            badge: `JOKER +${tjDmg}`,
            damageDelta: tjDmg,
            coinsDelta: 0,
            affectedSlots: matchedSlots,
            vfx: 'starburst',
            highlightAttr: 'board',
            sound: 'rainbow',
          });
          break;
        }
        case 'union-mirage-chorus': {
          if (isEcho) {
            const mcDmg = scaleDmg(32, 'weapon');
            pushStep({
              kind: 'echo',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'lorc/echo-ripples',
              accent: '#0E7490',
              causeText: `Mirage Chorus amplified Echo for +${mcDmg} damage!`,
              badge: `MIRAGE +${mcDmg}`,
              damageDelta: mcDmg,
              coinsDelta: 0,
              affectedSlots: matchedSlots,
              vfx: 'sparkle',
              highlightAttr: 'echo',
              sound: 'echo',
            });
          }
          break;
        }
        case 'union-bulwark-anvil': {
          if (fight.shields > 0) {
            const addP = 5 * fight.shields;
            for (const s of matchedSlots) addSlotPower(s, addP);
            pushStep({
              kind: 'slot_power',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'lorc/checked-shield',
              accent: '#15803D',
              causeText: `Bulwark Anvil stamped +${addP} Spot Power across matched spots!`,
              badge: `+${addP} SPOT`,
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: matchedSlots,
              vfx: 'anvil',
              highlightAttr: 'slot_power',
              sound: 'anvil',
            });
          }
          break;
        }
        case 'union-woven-grid': {
          if (touching3) {
            const added = weaveLabLinks(2, true);
            const wgDmg = scaleDmg(24, 'weapon');
            pushStep({
              kind: 'link',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'lorc/linked-rings',
              accent: '#0891B2',
              causeText: `Woven Grid wove +2 Links & dealt +${wgDmg} damage!`,
              badge: `WOVEN +${wgDmg}`,
              damageDelta: wgDmg,
              coinsDelta: 0,
              affectedSlots: added.length > 0 ? added : matchedSlots,
              vfx: 'zap',
              highlightAttr: 'links',
              sound: 'link',
            });
          }
          break;
        }
        case 'union-zenith-prism': {
          if (isAllUnique) {
            run.attrs.bonusLaserPct += 20;
            waveQueue.push(
              { kind: 'laser', originSlot: matchedSlots[0], forcedCol: false, overchargeMult: 1, hopDepth: 0, provenance: 'union-zenith-prism', sourceRefOverride: uRef, sourceNameOverride: uName },
              { kind: 'laser', originSlot: matchedSlots[0], forcedCol: true, overchargeMult: 1, hopDepth: 0, provenance: 'union-zenith-prism', sourceRefOverride: uRef, sourceNameOverride: uName }
            );
          }
          break;
        }
        case 'union-gilded-canvas': {
          if (!isEcho) {
            const painted = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !matchedSlots.includes(i) && !isSlotOrchard(fight.board[i])), rng).slice(0, 3);
            for (let k = 0; k < painted.length; k++) {
              const s = painted[k];
              fight.board[s] = {
                ...fight.board[s],
                color: liveCards[0].color,
                ...(k === 0 ? { bonusMoney: (fight.board[s].bonusMoney ?? 0) + 4 } : {}),
              };
            }
            pushStep({
              kind: 'board',
              sourceRef: uRef,
              sourceName: uName,
              icon: 'delapouite/paint-roller',
              accent: '#CA8A04',
              causeText: `Gilded Canvas painted ${painted.length} cards & gilded 1!`,
              badge: 'GILDED ×3',
              damageDelta: 0,
              coinsDelta: 0,
              affectedSlots: painted.length > 0 ? painted : matchedSlots,
              vfx: 'sparkle',
              highlightAttr: 'coins',
              sound: 'holo',
            });
          }
          break;
        }
        default: {
          // Generic acyclic `{ delivery, payload }` executor for ALL 666 composed unions!
          const composed = composeAnyWeaponUnion(slot.id, slot.unionPartnerId);
          if (composed) {
            const payloadId = composed.rule.payloadWeaponId;
            if ((payloadId === 'prismatic-ray' || payloadId === 'mirror-splitter') && !isEcho) {
              waveQueue.push({ kind: 'laser', originSlot: matchedSlots[0], overchargeMult: 1, hopDepth: 0, provenance: composed.id, sourceRefOverride: uRef, sourceNameOverride: composed.name });
            } else if ((payloadId === 'blast-powder' || payloadId === 'proximity-mine') && !pureOpticsLocked) {
              waveQueue.push({ kind: 'blast', originSlot: matchedSlots[0], overchargeMult: 1, hopDepth: 0, provenance: composed.id, sourceRefOverride: uRef, sourceNameOverride: composed.name });
            } else if ((payloadId === 'flint-spark' || payloadId === 'oil-canister') && !pureOpticsLocked) {
              waveQueue.push({ kind: 'fire', originSlot: matchedSlots[0], overchargeMult: 1, hopDepth: 0, provenance: composed.id, sourceRefOverride: uRef, sourceNameOverride: composed.name });
            } else if (payloadId === 'chaos-shard' || payloadId === 'overvolt-coil') {
              waveQueue.push({ kind: 'bounce', originSlot: matchedSlots[0], overchargeMult: 1, hopDepth: 0, provenance: composed.id, sourceRefOverride: uRef, sourceNameOverride: composed.name });
            } else {
              const compDmg = scaleDmg(24, 'weapon');
              pushStep({
                kind: 'damage',
                sourceRef: uRef,
                sourceName: composed.name,
                icon: composed.icon,
                accent: composed.accent,
                causeText: composed.greenText,
                badge: `+${compDmg} UNION`,
                damageDelta: compDmg,
                coinsDelta: 0,
                affectedSlots: matchedSlots,
                vfx: 'starburst',
                highlightAttr: 'board',
                sound: 'rainbow',
              });
            }
          }
          break;
        }
      }
    }

    // ── Enqueue Primary Sequential Fresh-Refill Waves into FIFO `waveQueue`! ─
    const statsPreStream = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

    // 1. LASERS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge!)
    const laserStream = resolveSeqProcCount(statsPreStream.laserPct + bonusLaserPctThisMatch, freeLasers, rng);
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

    // 2. BOUNCES / RICOCHETS (No Math.min(3)! Up to 9 sequential fresh-card waves + >900% overcharge!)
    const bounceStream = resolveSeqProcCount(statsPreStream.ricochetPct + bonusRicochetPctThisMatch, freeRicochets, rng);
    for (let w = 0; w < bounceStream.waves; w++) {
      waveQueue.push({
        kind: 'bounce',
        originSlot: matchedSlots[w % matchedSlots.length],
        overchargeMult: bounceStream.overchargeMult,
        hopDepth: 0,
        provenance: 'primary-bounce',
      });
    }

    // 3. BLASTS (No Math.min(3)! Disabled only if Pure Optics Rig is held!)
    if (!pureOpticsLocked) {
      const circleBlastBonus = hasLabWeapon(run, 'blast-powder') && allCircles
        ? 20 * effectiveWeaponTriggers(run, 'blast-powder', { isFoxFast, isFourthBeat })
        : 0;
      const blastStream = resolveSeqProcCount(statsPreStream.blastPct + circleBlastBonus + bonusBlastPctThisMatch, freeBlasts, rng);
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

    // 4. FIRES (No Math.min(2)! Disabled only if Pure Optics Rig is held!)
    if (!pureOpticsLocked) {
      const orangeFireBonus = hasLabWeapon(run, 'flint-spark') && allOrange
        ? 20 * effectiveWeaponTriggers(run, 'flint-spark', { isFoxFast, isFourthBeat })
        : 0;
      const fireStream = resolveSeqProcCount(statsPreStream.firePct + orangeFireBonus, bonusFires, rng);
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

    // Replant any Harvest Scythe / Mimic Vault / Ancient Orchard sprouts onto clean non-Orchard slots!
    for (const kind of orchardReplants) {
      const slot = shuffle(
        Array.from({ length: fight.board.length }, (_, i) => i).filter(
          i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel' && !fight.board[i].locked
        ),
        rng
      )[0];
      if (slot !== undefined) {
        if (kind === 'greedy_chest') {
          fight.board[slot] = { ...fight.board[slot], orchardKind: 'greedy_chest', orchardStacks: 0, chest: 15, bonusMoney: (fight.board[slot].bonusMoney ?? 0) + 5 };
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
            sourceRefOverride: 'board',
            sourceNameOverride: 'Oil Slick Ignition!',
          });
        }
        if (hasPowder && !pureOpticsLocked) {
          popped = true;
          addWeaponMastery('proximity-mine', 1);
          waveQueue.push({
            kind: 'blast',
            originSlot: s,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'mine-chain',
            crater8: true,
            bonusDmgMult: getLabWeaponEvoBranch(run, 'proximity-mine') === 'B' ? 2 : 1,
            sourceRefOverride: 'weapon:proximity-mine',
            sourceNameOverride: 'Chain Mine Crater',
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
            sourceRefOverride: 'board',
            sourceNameOverride: 'Prism Splitter!',
          });
        }
        if (popped) {
          triggeredCardIdsThisSet.add(c.id);
        }
      }
    };

    while (waveQueue.length > 0 && waveCounter < MAX_TOTAL_WAVES_PER_SET && fight.foeHp - totalDamage > 0) {
      const wave = waveQueue.shift()!;
      if (wave.hopDepth > LAB_MAX_WAVE_HOP_DEPTH) continue;
      if (pureOpticsLocked && (wave.kind === 'blast' || wave.kind === 'fire')) continue;
      waveCounter += 1;
      const liveStats = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins });

      if (wave.kind === 'laser') {
        const rayBranch = getLabWeaponEvoBranch(run, 'prismatic-ray');
        const origin = chooseTargetOrigin(wave.originSlot, s => Boolean(fight.board[s]?.stamps?.includes('mirror')));
        let candidateSlots: number[];
        if (wave.forcedCol) {
          candidateSlots = colSlotsOf(origin, fight.board.length);
        } else if (rayBranch === 'B') {
          // Focus Beam: slices strongest row for triple damage!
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

        // Mirror Splitter check: slicing a Mirror bends Laser 90° (Evo A: splits BOTH ways; Evo B: ×2 & +1 Holo!)
        let mirrorMult = 1;
        const hitMirrorSlot = candidateSlots.find(s => Boolean(fight.board[s]?.stamps?.includes('mirror')));
        if (hitMirrorSlot !== undefined && hasLabWeapon(run, 'mirror-splitter')) {
          const msBranch = getLabWeaponEvoBranch(run, 'mirror-splitter');
          mirrorMult = msBranch === 'B' ? 2.0 : 1.5;
          const perp = wave.forcedCol
            ? rowSlotsOf(hitMirrorSlot, fight.board.length)
            : colSlotsOf(hitMirrorSlot, fight.board.length);
          const bothWays = msBranch === 'A'
            ? [...rowSlotsOf(hitMirrorSlot, fight.board.length), ...colSlotsOf(hitMirrorSlot, fight.board.length)]
            : perp;
          candidateSlots = [...new Set([...candidateSlots, ...bothWays])];
          addWeaponMastery('mirror-splitter', 1);
          if (msBranch === 'B' && candidateSlots.length > 0) {
            const hs = candidateSlots[0];
            if (fight.board[hs]) fight.board[hs] = { ...fight.board[hs], holo: true };
          }
        }

        // Filter Universal Orchard Immunity!
        const slicedSlots = candidateSlots.filter(s => !isSlotAoEImmune(fight.board[s], false));
        for (const s of candidateSlots) aoeHitSlotsThisSet.add(s);
        tryCollectHiddenChest(candidateSlots);

        // Nova Cannon Union: Laser blows up adjacent cards (acyclic cap: 3 per Set!)
        if (hasNovaCannonUnion && !pureOpticsLocked && novaCannonProcsThisSet < 3 && wave.provenance !== 'union-nova-cannon') {
          novaCannonProcsThisSet += 1;
          waveQueue.push({
            kind: 'blast',
            originSlot: origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'union-nova-cannon',
            sourceRefOverride: 'weapon:blast-powder',
            sourceNameOverride: 'Nova Cannon Blast',
          });
        }

        // Solar Refinery Union: Bent Laser ignites Oil Slicks for double Fire!
        if (hasSolarRefineryUnion && mirrorMult > 1 && !pureOpticsLocked && wave.provenance !== 'union-solar-refinery') {
          waveQueue.push({
            kind: 'fire',
            originSlot: hitMirrorSlot ?? origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'union-solar-refinery',
            bonusDmgMult: 2,
            sourceRefOverride: 'weapon:mirror-splitter',
            sourceNameOverride: 'Solar Refinery Inferno',
          });
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const basePerTile = (rayBranch === 'B' ? 26 : 13) * liveStats.laserDamageMult * mirrorMult * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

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
          }
        }
        enqueuePopOffStampsForWave(slicedSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const laserCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.lasersThisFight += 1;
        run.stats.totalLasers += 1;
        addWeaponMastery('prismatic-ray', slicedSlots.length);

        const laserOwnerRef = wave.sourceRefOverride ?? (
          hasLabWeapon(run, 'prismatic-ray')
            ? 'weapon:prismatic-ray'
            : relicCount(run, 'coin-beam') > 0
              ? 'relic:coin-beam'
              : 'relic:prism-shard'
        );

        pushStep({
          kind: 'laser',
          sourceRef: laserOwnerRef,
          sourceName: wave.sourceNameOverride ?? (mirrorMult > 1 ? 'Bent Laser!' : wave.overchargeMult > 1 ? `Mega Laser ×${wave.overchargeMult.toFixed(1)}` : 'Prismatic Ray'),
          icon: 'lorc/laser-blast',
          accent: '#0284C7',
          causeText: `Wave ${waveCounter} sliced ${slicedSlots.length} fresh cards${mirrorMult > 1 ? ' (Mirror bend!)' : ''}!`,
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
        });

        if (laserCrit.isCrit) triggerOnCritPayoffs(slicedSlots, wave.hopDepth + 1);

        // Laser Mint (+6¢ & 1 Gold card!)
        const lm = relicCount(run, 'laser-mint');
        if (lm > 0) {
          const c = awardCoins(6 * lm);
          const untouched = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !toClear.has(i)), rng)[0];
          if (untouched !== undefined) {
            fight.board[untouched] = { ...fight.board[untouched], bonusMoney: (fight.board[untouched].bonusMoney ?? 0) + 4 };
          }
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:laser-mint',
            sourceName: 'Laser Mint',
            icon: 'lorc/laser-precision',
            accent: '#0284C7',
            causeText: `Laser → +${c} Coins & 1 Gold card!`,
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
        const chaosBranch = getLabWeaponEvoBranch(run, 'chaos-shard');
        const superBallExtra = relicCount(run, 'super-ball') * 2;
        const bounceCount = (chaosBranch === 'A' ? 5 : 3) + superBallExtra;
        const nonImmune = Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotAoEImmune(fight.board[i], false));
        const bounceSlots = shuffle(nonImmune, rng).slice(0, Math.min(nonImmune.length, bounceCount));
        for (const s of bounceSlots) aoeHitSlotsThisSet.add(s);
        tryCollectHiddenChest(bounceSlots);

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const perBounceBase = (chaosBranch === 'A' ? 17 : chaosBranch === 'B' ? 23 : 13) * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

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
          }
        }
        if (chaosBranch === 'A' && bounceSlots.length > 0) {
          const surviving = shuffle(
            Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !toClear.has(i) && !fight.board[i].holo),
            rng
          )[0];
          if (surviving !== undefined) fight.board[surviving] = { ...fight.board[surviving], holo: true };
        }
        enqueuePopOffStampsForWave(bounceSlots, wave);

        const preCritDmg = scaleDmg(tileRaw, 'proc');
        const ricCrit = rollCritHit(preCritDmg, liveStats.critPct + bonusCritPctThisMatch, liveStats.critMult);
        const shimmerCoins = shimmerGold > 0 ? awardCoins(shimmerGold) : 0;
        fight.ricochetsThisFight += 1;
        run.stats.totalRicochets += 1;
        addWeaponMastery('chaos-shard', bounceSlots.length);

        pushStep({
          kind: 'ricochet',
          sourceRef: wave.sourceRefOverride ?? (hasLabWeapon(run, 'chaos-shard') ? 'weapon:chaos-shard' : 'relic:bouncer-pin'),
          sourceName: wave.sourceNameOverride ?? (superBallExtra > 0 ? 'Super Ball Bounce' : 'Chaos Shard'),
          icon: 'lorc/bouncing-sword',
          accent: '#4F46E5',
          causeText: `Bounced across ${bounceSlots.length} fresh cards${superBallExtra > 0 ? ` (+${superBallExtra} Super Ball!)` : ''}!`,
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
        });

        if (ricCrit.isCrit) triggerOnCritPayoffs(bounceSlots, wave.hopDepth + 1);

        // Pinball Bombs (every 4 Bounce hits -> free fresh-card Blast!)
        const pb = relicCount(run, 'pinball-bombs');
        if (pb > 0 && !pureOpticsLocked) {
          fight.ricochetBounceCarry += bounceSlots.length;
          const triggered = Math.floor(fight.ricochetBounceCarry / 4) * pb;
          fight.ricochetBounceCarry = fight.ricochetBounceCarry % 4;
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
        const blastBranch = getLabWeaponEvoBranch(run, 'blast-powder');
        const origin = chooseTargetOrigin(wave.originSlot, s => Boolean(fight.board[s]?.stamps?.includes('powder')));
        let rawTargets: number[];
        if (wave.crater8) {
          rawTargets = [...new Set([origin, ...crater8Of(origin, fight.board.length)])];
        } else if (blastBranch === 'A') {
          rawTargets = colSlotsOf(origin, fight.board.length);
        } else {
          const nbs = neighborsOf(origin, fight.board.length);
          rawTargets = nbs.length >= 2 ? shuffle(nbs, rng).slice(0, 3) : nbs;
        }
        const blastedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false));
        for (const s of rawTargets) aoeHitSlotsThisSet.add(s);
        totalBlastsThisSet += 1;
        tryCollectHiddenChest(rawTargets);

        // Chain Crater Union: Blasts detonate every armed Mine on the board!
        if (hasChainCraterUnion && !wave.crater8 && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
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
                sourceRefOverride: 'weapon:proximity-mine',
                sourceNameOverride: 'Chain Crater',
              });
            }
          }
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const basePerCard = (wave.crater8 ? 8.5 : 13) * (wave.bonusDmgMult ?? 1) * wave.overchargeMult;

        for (const s of blastedSlots) {
          const c = fight.board[s];
          const glassX = c.material === 'glass' ? 2 : 1;
          tileRaw += basePerCard * glassX;
          if (c.material === 'gold') shimmerGold += 4;
          if (wave.crater8 && getLabWeaponEvoBranch(run, 'proximity-mine') === 'B') {
            addSlotPower(s, 4);
          }
          if ((c.stickyCharges ?? c.health ?? 1) > 1) {
            const left = (c.stickyCharges ?? c.health ?? 2) - 1;
            fight.board[s] = { ...c, stickyCharges: left, health: left };
          } else {
            toClear.add(s);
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

        const blastOwnerRef = wave.sourceRefOverride ?? (
          hasLabWeapon(run, 'blast-powder')
            ? 'weapon:blast-powder'
            : relicCount(run, 'powder-purse') > 0
              ? 'relic:powder-purse'
              : 'relic:copper-coil'
        );

        pushStep({
          kind: 'blast',
          sourceRef: blastOwnerRef,
          sourceName: wave.sourceNameOverride ?? (wave.crater8 ? 'Mine Crater!' : blastBranch === 'A' ? 'Pyro Mortar' : 'Blast'),
          icon: 'lorc/bright-explosion',
          accent: '#EA580C',
          causeText: `Wave ${waveCounter} blasted ${blastedSlots.length} fresh cards!`,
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
        });

        if (blastCrit.isCrit) triggerOnCritPayoffs(blastedSlots, wave.hopDepth + 1);

        // Pyro Mortar (Blast Powder Evo A): ignites on primary Blast (clean attribution to blast-powder!)
        if (blastBranch === 'A' && wave.provenance !== 'pyro-mortar-fire' && wave.hopDepth === 0) {
          waveQueue.push({
            kind: 'fire',
            originSlot: origin,
            overchargeMult: 1,
            bonusDmgMult: 0.6,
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
          const newLinks = Math.floor(fight.blastedCardsCarry / 4) * sl;
          fight.blastedCardsCarry = fight.blastedCardsCarry % 4;
          if (newLinks > 0) {
            const addedSlots = weaveLabLinks(newLinks, isLabWeaponEvolved(run, 'link-stone'));
            if (addedSlots.length > 0) {
              pushStep({
                kind: 'link',
                sourceRef: 'relic:shrapnel-loom',
                sourceName: 'Shrapnel Loom',
                icon: 'lorc/chained-arrow-heads',
                accent: '#0F766E',
                causeText: `Blast shrapnel → wove +${newLinks} new Link${newLinks === 1 ? '' : 's'}!`,
                badge: `+${newLinks} LINK`,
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
        const eternalBoardFire = relicCount(run, 'eternal-flame') > 0 && (priorFiresInFight + totalFiresTriggeredThisSet) % 3 === 0;
        const flintBranch = getLabWeaponEvoBranch(run, 'flint-spark');
        const origin = chooseTargetOrigin(wave.originSlot, s => Boolean(fight.board[s]?.stamps?.includes('oil') || fight.oiledSlots?.includes(s)));

        const hitOil = Boolean(fight.board[origin]?.stamps?.includes('oil') || fight.oiledSlots?.includes(origin));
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
          fight.oiledSlots = [];
        } else {
          const cardsPerFire = flintBranch ? 4 : 2;
          rawTargets = shuffle(Array.from({ length: fight.board.length }, (_, i) => i), rng).slice(0, cardsPerFire);
        }

        const burnedSlots = rawTargets.filter(s => !isSlotAoEImmune(fight.board[s], false));
        for (const s of rawTargets) aoeHitSlotsThisSet.add(s);
        tryCollectHiddenChest(rawTargets);

        // Dragon Forge Union: every Fire feeds Greedy Chest +12 damage & +4 coins!
        if (hasDragonForgeUnion) {
          for (let ci = 0; ci < fight.board.length; ci++) {
            if (fight.board[ci].orchardKind === 'greedy_chest' || (fight.board[ci].chest ?? 0) > 0) {
              fight.board[ci] = {
                ...fight.board[ci],
                chest: (fight.board[ci].chest ?? 15) + 12,
                bonusMoney: (fight.board[ci].bonusMoney ?? 5) + 4,
              };
            }
          }
        }

        let tileRaw = 0;
        let shimmerGold = 0;
        const toClear = new Set<number>();
        const basePerBurn = (flintBranch === 'B' ? 23 : 13) * (wave.bonusDmgMult ?? 1) * (hitOil && getLabWeaponEvoBranch(run, 'oil-canister') === 'B' ? 2 : 1) * wave.overchargeMult;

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
          }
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

        pushStep({
          kind: 'fire',
          sourceRef: wave.sourceRefOverride ?? (eternalBoardFire ? 'relic:eternal-flame' : hasLabWeapon(run, 'flint-spark') ? 'weapon:flint-spark' : 'relic:gilded-ember'),
          sourceName: wave.sourceNameOverride ?? (eternalBoardFire ? 'Eternal Flame!' : hitOil ? 'Oil Wildfire!' : 'Wildfire'),
          icon: 'lorc/fireball',
          accent: '#DC2626',
          causeText: eternalBoardFire
            ? `3rd Fire ignited the entire board (+${burnCrit.dmg} damage & +2 Spot Power)!`
            : `Burned ${burnedSlots.length} fresh cards & stamped +2 Spot Power!`,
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
        });

        if (burnCrit.isCrit) triggerOnCritPayoffs(burnedSlots, wave.hopDepth + 1);

        // Inferno Core: every Fire triggers 1 free fresh-card Blast (provenance-guarded against Fire <-> Blast loops!)
        if (relicCount(run, 'inferno-core') > 0 && wave.provenance !== 'inferno-core' && wave.hopDepth < LAB_MAX_WAVE_HOP_DEPTH) {
          waveQueue.push({
            kind: 'blast',
            originSlot: burnedSlots[0] ?? origin,
            overchargeMult: 1,
            hopDepth: wave.hopDepth + 1,
            provenance: 'inferno-core',
            sourceRefOverride: 'relic:inferno-core',
            sourceNameOverride: 'Inferno Core Blast',
          });
        }

        // Pyro Mint (+5¢ & 1 Gold card!)
        const pm = relicCount(run, 'pyro-mint');
        if (pm > 0) {
          const c = awardCoins(5 * pm);
          const target = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !toClear.has(i)), rng)[0];
          if (target !== undefined) {
            fight.board[target] = { ...fight.board[target], bonusMoney: (fight.board[target].bonusMoney ?? 0) + 4 };
          }
          pushStep({
            kind: 'coin',
            sourceRef: 'relic:pyro-mint',
            sourceName: 'Pyro Mint',
            icon: 'delapouite/fire-gem',
            accent: '#DC2626',
            causeText: `Fire → +${c} Coins & 1 Gold card!`,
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

        // Smelter's Echo (Bug B11 FIXED: tracked independently on `attrs.smeltersEchoPct` with ZERO global lockout!)
        const se = relicCount(run, 'smelters-echo');
        if (se > 0) {
          fight.burnedCardsCarry += burnedSlots.length;
          const stepsGained = Math.floor(fight.burnedCardsCarry / 6) * se;
          fight.burnedCardsCarry = fight.burnedCardsCarry % 6;
          if (stepsGained > 0) {
            const added = stepsGained * 10;
            run.attrs.smeltersEchoPct = (run.attrs.smeltersEchoPct ?? 0) + added;
            pushStep({
              kind: 'echo',
              sourceRef: 'relic:smelters-echo',
              sourceName: "Smelter's Echo",
              icon: 'lorc/flame-spin',
              accent: '#9333EA',
              causeText: `Burned 6 cards → +${added}% Echo all climb!`,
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

        // Ember Tiger & Oil Canister Evo A: burned refills arrive Orange with Oil Slick!
        const forceOrangeOil = run.fighter === 'Ember Tiger' || getLabWeaponEvoBranch(run, 'oil-canister') === 'A';
        if (toClear.size > 0) {
          if (microRefillsUsed < LAB_MAX_MICRO_REFILLS_PER_SET) {
            microRefillsUsed += 1;
            refillClearedSlots(toClear, { forceOrangeOil });
          } else {
            for (const s of toClear) overflowUnclearedSlots.add(s);
          }
        }
      } else if (wave.kind === 'wipe') {
        // Board Wipe: respects Universal Orchard Immunity, clears Steel Duds (triggering Smelt Hammer!)
        totalWipesThisSet += 1;
        const wipeable = Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotAoEImmune(fight.board[i], true));
        for (const s of wipeable) aoeHitSlotsThisSet.add(s);
        tryCollectHiddenChest(wipeable);
        const smeltCount = relicCount(run, 'smelt-hammer');
        let steelWiped = 0;
        const toClear = new Set<number>();
        for (const s of wipeable) {
          if (fight.board[s].material === 'steel') steelWiped += 1;
          toClear.add(s);
        }
        const wipeDmg = scaleDmg(wipeable.length * 9 * wave.overchargeMult, 'proc');
        pushStep({
          kind: 'blast',
          sourceRef: wave.sourceRefOverride ?? 'board',
          sourceName: wave.sourceNameOverride ?? 'Board Wipe',
          icon: 'lorc/gear-hammer',
          accent: '#475569',
          causeText: `Board Wipe cleared ${wipeable.length} cards!`,
          badge: `WIPE +${wipeDmg}`,
          damageDelta: wipeDmg,
          coinsDelta: 0,
          waveIndex: waveCounter,
          affectedSlots: wipeable,
          vfx: 'explosion',
          weaponVoiceId: 'trash-compactor',
          highlightAttr: 'board',
          sound: 'blast',
        });

        if (steelWiped > 0 && smeltCount > 0) {
          const shDmg = scaleDmg(80 * steelWiped * smeltCount, 'relic');
          const shCoins = awardCoins(10 * steelWiped * smeltCount);
          pushStep({
            kind: 'blast',
            sourceRef: 'relic:smelt-hammer',
            sourceName: 'Smelt Hammer',
            icon: 'lorc/anvil-impact',
            accent: '#EA580C',
            causeText: `Wiped ${steelWiped} Steel card${steelWiped === 1 ? '' : 's'} → +${shDmg} damage & +${shCoins}¢!`,
            badge: `SMELT +${shDmg} · +${shCoins}¢`,
            damageDelta: shDmg,
            coinsDelta: shCoins,
            affectedSlots: wipeable,
            vfx: 'starburst',
            highlightAttr: 'coins',
            sound: 'blast',
          });
        }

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

    // Money Cannon: every coin earned on this Set deals 1 damage (scaled cleanly through whole-chain!)
    const coinsThisSet = fight.coinsEarnedThisFight - coinsBeforeSet;
    if (coinsThisSet > 0 && relicCount(run, 'money-cannon') > 0) {
      const cannonDmg = scaleDmg(coinsThisSet * relicCount(run, 'money-cannon'), 'relic');
      pushStep({
        kind: 'coin',
        sourceRef: 'relic:money-cannon',
        sourceName: 'Money Cannon',
        icon: 'delapouite/gold-stack',
        accent: '#B45309',
        causeText: `${coinsThisSet} coins earned → +${cannonDmg} Money Cannon damage!`,
        badge: `+${cannonDmg} CANNON`,
        damageDelta: cannonDmg,
        coinsDelta: 0,
        affectedSlots: matchedSlots,
        vfx: 'coin',
        highlightAttr: 'coins',
        sound: 'coin',
      });
    }

    // Post-refill board manipulators (World Brush, Clone Mirror, Paint Roller, Clarity Lens!)
    if (!isEcho) {
      const allNonOrchard = Array.from({ length: fight.board.length }, (_, i) => i).filter(
        i => !isSlotOrchard(fight.board[i]) && fight.board[i].material !== 'steel'
      );
      const anchor = liveCards[2] ?? liveCards[0];

      // World Brush (25% shift board toward 3rd card trait + +3 Spot Power; Evo A: 40% color+shape + 2 Holo; Evo B: +3 Gold & +50% burst!)
      const brushCopies = effectiveWeaponTriggers(run, 'world-brush', weaponTrigOpts);
      if (brushCopies > 0 && allNonOrchard.length > 0) {
        const brushBranch = getLabWeaponEvoBranch(run, 'world-brush');
        const chance = Math.min(0.85, (brushBranch === 'A' ? 0.4 : 0.25) * brushCopies);
        if (rng() < chance) {
          for (const s of allNonOrchard) {
            if (fight.board[s].isWild) continue;
            fight.board[s] = {
              ...fight.board[s],
              ...(colorActive ? { color: anchor.color } : {}),
              ...(brushBranch === 'A' && t.shapeActive ? { shape: anchor.shape } : {}),
            };
          }
          if (brushBranch === 'A') {
            for (const hs of shuffle(allNonOrchard, rng).slice(0, 2)) {
              fight.board[hs] = { ...fight.board[hs], holo: true };
            }
          }
          let brushBurst = 0;
          if (brushBranch === 'B') {
            for (const gs of shuffle(allNonOrchard, rng).slice(0, 3)) {
              fight.board[gs] = { ...fight.board[gs], material: 'gold', bonusMoney: (fight.board[gs].bonusMoney ?? 0) + 4 };
            }
            brushBurst = Math.round(firstPassCoreDmg * 0.5);
          }
          addSlotPower(matchedSlots[0], 3 * brushCopies);
          addWeaponMastery('world-brush', 1);
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:world-brush',
            sourceName: brushBranch === 'B' ? 'Gilded Masterpiece' : brushBranch === 'A' ? 'Masterpiece Canvas' : 'World Brush',
            icon: 'delapouite/palette',
            accent: '#C026D3',
            causeText: brushBranch === 'B'
              ? `World Shift → 3 Gold cards & +${brushBurst} damage!`
              : `Shifted board toward your 3rd card & stamped +${3 * brushCopies} Spot Power!`,
            badge: brushBurst > 0 ? `SHIFT +${brushBurst}` : 'WORLD SHIFT!',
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

      // Clone Mirror (2 spots; 15% chance 6 spots; Evo A: 3 spots & 25% whole board; Evo B: Identical ×2 & 2 Holo!)
      const cloneCopies = effectiveWeaponTriggers(run, 'clone-mirror', weaponTrigOpts);
      if (cloneCopies > 0 && allNonOrchard.length > 0) {
        const cloneBranch = getLabWeaponEvoBranch(run, 'clone-mirror');
        const megaOdds = cloneBranch === 'A' ? 0.25 : 0.15;
        const megaHit = rng() < Math.min(0.75, megaOdds * cloneCopies);
        const count = megaHit
          ? (cloneBranch === 'A' ? allNonOrchard.length : Math.min(allNonOrchard.length, 6))
          : Math.min(allNonOrchard.length, (cloneBranch === 'A' ? 3 : 2) * cloneCopies);
        const targets = shuffle(allNonOrchard, rng).slice(0, count);
        for (const s of targets) {
          if (fight.board[s].isWild) continue;
          fight.board[s] = {
            ...fight.board[s],
            shape: anchor.shape,
            color: anchor.color,
            number: anchor.number,
            shading: anchor.shading,
            ...(cloneBranch === 'A' ? { bonusPoints: (fight.board[s].bonusPoints ?? 0) + 4 } : {}),
          };
        }
        if (cloneBranch === 'B' && t.isAllSameEverything) {
          for (const hs of targets.slice(0, 2)) {
            fight.board[hs] = { ...fight.board[hs], holo: true };
          }
        }
        addWeaponMastery('clone-mirror', 1);
        pushStep({
          kind: 'board',
          sourceRef: 'weapon:clone-mirror',
          sourceName: cloneBranch === 'B' ? 'Mirror Image' : cloneBranch === 'A' ? 'Infinite Hall' : 'Clone Mirror',
          icon: 'lorc/twin-shell',
          accent: '#0E7490',
          causeText: `Cloned your last card onto ${targets.length} spots!`,
          badge: `CLONE ×${targets.length}`,
          damageDelta: 0,
          coinsDelta: 0,
          affectedSlots: targets,
          vfx: megaHit ? 'starburst' : 'sparkle',
          weaponVoiceId: 'twin-seed',
          highlightAttr: 'clones',
          sound: 'holo',
        });
      }

      // Paint Roller (Evo A: 4 touching cards for +12 & weaves 1 Link; Evo B: One-color Sets turn 2 painted cards Holo & ×2 damage!)
      const paintCopies = effectiveWeaponTriggers(run, 'paint-roller', weaponTrigOpts);
      if (paintCopies > 0 && colorActive) {
        const paintBranch = getLabWeaponEvoBranch(run, 'paint-roller');
        const splashColor = liveCards[0].color;
        const paintCount = paintBranch === 'A' ? 4 : allSameColor ? 3 : 1;
        const powerAdd = (paintBranch === 'A' ? 12 : allSameColor ? 10 : 6) * paintCopies;
        const targets = shuffle(
          [...new Set(matchedSlots.flatMap(s => neighborsOf(s, fight.board.length)))].filter(
            s => !isSlotOrchard(fight.board[s]) && fight.board[s].material !== 'steel'
          ),
          rng
        ).slice(0, paintCount);
        for (let ti = 0; ti < targets.length; ti++) {
          const pt = targets[ti];
          const makeHolo = paintBranch === 'B' && allSameColor && ti < 2;
          fight.board[pt] = {
            ...fight.board[pt],
            color: splashColor,
            bonusPoints: (fight.board[pt].bonusPoints ?? 0) + powerAdd,
            ...(makeHolo ? { holo: true } : {}),
          };
        }
        if (paintBranch === 'A' && targets.length > 0) {
          weaveLabLinks(paintCopies, isLabWeaponEvolved(run, 'link-stone'));
        }
        if (targets.length > 0) {
          const colorName = splashColor === 'red' ? 'Orange' : splashColor === 'green' ? 'Blue' : 'Purple';
          pushStep({
            kind: 'board',
            sourceRef: 'weapon:paint-roller',
            sourceName: paintBranch === 'B' ? 'Prism Wash' : paintBranch === 'A' ? 'Woven Coat' : 'Paint Roller',
            icon: 'delapouite/paint-roller',
            accent: '#C026D3',
            causeText: `Painted ${targets.length} card${targets.length === 1 ? '' : 's'} ${colorName} (+${powerAdd} Power)!`,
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
            badge: 'CLARITY (FULL ×)',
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

      // Replenish Magnet Marks, Piñata, Mirror Splitter, Proximity Mine, Oil Canister, Link Stone!
      if (hasLabWeapon(run, 'magnet')) {
        const wantMarks = getLabWeaponEvoBranch(run, 'magnet') === 'A' ? 3 : 2;
        const liveMarks = fight.board.filter(c => Boolean(c.marked || c.magnet)).length;
        if (liveMarks < wantMarks) stampFreshMarks(fight.board, wantMarks - liveMarks, rng);
      }
      if (hasLabWeapon(run, 'pinata') && !fight.board.some(c => Boolean(c.bounty))) {
        const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i]) && !isLabCardMarked(fight.board[i])), rng);
        if (avail[0] !== undefined) {
          const hits = 2 + sapCount;
          fight.board[avail[0]] = { ...fight.board[avail[0]], health: hits, stickyCharges: hits, bounty: 80 };
        }
      }
      // Keep Crossbow Sight target refreshed when Magnet isn't equipped!
      if (!hasLabWeapon(run, 'magnet') && hasLabWeapon(run, 'crossbow-sight')) {
        const wantXbowMarks = getLabWeaponEvoBranch(run, 'crossbow-sight') === 'A' ? 2 : 1;
        const curMarks = fight.board.filter(isLabCardMarked).length;
        if (curMarks < wantXbowMarks) {
          stampFreshMarks(fight.board, wantXbowMarks - curMarks, rng);
        }
      }

      if (hasLabWeapon(run, 'mirror-splitter')) {
        const wantMirrors = getLabWeaponEvoBranch(run, 'mirror-splitter') === 'A' ? 3 : 2;
        const curMirrors = fight.board.filter(c => Boolean(c.stamps?.includes('mirror'))).length;
        if (curMirrors < wantMirrors) {
          const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i]) && !fight.board[i].stamps?.includes('mirror')), rng).slice(0, wantMirrors - curMirrors);
          for (const s of avail) fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'mirror'] };
        }
      }
      if (hasLabWeapon(run, 'proximity-mine')) {
        const wantMines = getLabWeaponEvoBranch(run, 'proximity-mine') === 'A' ? 3 : 2;
        const curMines = fight.board.filter(c => Boolean(c.stamps?.includes('powder'))).length;
        if (curMines < wantMines) {
          const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i]) && !fight.board[i].stamps?.includes('powder')), rng).slice(0, wantMines - curMines);
          for (const s of avail) fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'powder'] };
        }
      }
      if (hasLabWeapon(run, 'oil-canister')) {
        const wantOil = getLabWeaponEvoBranch(run, 'oil-canister') === 'A' ? 3 : 2;
        const curOil = fight.board.filter((c, i) => Boolean(c.stamps?.includes('oil') || fight.oiledSlots?.includes(i))).length;
        if (curOil < wantOil) {
          const avail = shuffle(Array.from({ length: fight.board.length }, (_, i) => i).filter(i => !isSlotOrchard(fight.board[i]) && !fight.board[i].stamps?.includes('oil')), rng).slice(0, wantOil - curOil);
          for (const s of avail) {
            fight.board[s] = { ...fight.board[s], stamps: [...(fight.board[s].stamps ?? []), 'oil'] };
            if (!fight.oiledSlots?.includes(s)) fight.oiledSlots = [...(fight.oiledSlots ?? []), s];
          }
        }
      }

      const linkCopies = effectiveWeaponTriggers(run, 'link-stone', { isFoxFast, isFourthBeat });
      if (linkCopies > 0) {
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
            causeText: `Wove +${weaveCount} Link${weaveCount === 1 ? '' : 's'} (${fight.connections.length} live)!`,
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
    }

    if (hasLabWeapon(run, 'neat-freak')) {
      fight.board = sortBoardNeatFreak(fight.board);
      resyncBoardMetadataSlots(fight);
    }
    // Tiered Deck-Safe Solvency Guarantee (`deckEngine.ts`: enforces U+P <= budget & Orchard-free Set!)
    const mandatorySolvSlot =
      fight.dareRuntime?.lethalTrap?.slot ??
      fight.enemyRuntime?.activeBombs?.[0]?.slot ??
      null;
    const solv = resolveDeckSafeSolvency(fight.board as LabBoardCard[], deckState, fight.activeAttributes, {
      simplifiedTrait: fight.simplifiedTrait,
      mandatoryTargetSlot: mandatorySolvSlot,
      requireOrchardFree: true,
      rng,
    });
    fight.board = solv.board;
    deckState = solv.deckState;
    run.deck = deckState.deck;
    resyncBoardMetadataSlots(fight);

    if (!isEcho) {
      fight.lastMatchedSlots = matchedSlots;
      fight.prevMatchColors = liveCards.map(c => c.color);
      fight.prevMatchShapes = liveCards.map(c => c.shape);
    }

    // ══════════════════════════════════════════════════════════════════════════
    // PHASE D: BOUNDED MULTI-ECHO LOOP (Bug B2 FIXED — Loops ALL rolled Echoes!)
    // ══════════════════════════════════════════════════════════════════════════
    const maxEchoDepth = Math.min(
      LAB_ABSOLUTE_MAX_ECHO_DEPTH,
      LAB_MAX_ECHO_DEPTH + (relicCount(run, 'chain-reaction') > 0 ? 1 : 0)
    );
    if (depth < maxEchoDepth && fight.foeHp - totalDamage > 0) {
      const effEchoPct = computeLabLiveStats(run, fight, { coinsEarnedSnapshot: startOfSetTotalCoins }).echoPct + bonusEchoPctThisMatch;
      const rolled = rollMultiProcCount(effEchoPct, rng, maxEchoDepth - depth);
      const totalEchoCount = Math.min(maxEchoDepth - depth, rolled + extraEchoesThisSet);
      const overflowEchoMult =
        effEchoPct > maxEchoDepth * 100
          ? 1 + Math.min(0.5, (effEchoPct - maxEchoDepth * 100) / 400)
          : 1;

      // Bug B2 FIXED: Loop ALL rolled Echoes cleanly (previously a single `if`!)
      for (let e = 0; e < totalEchoCount; e++) {
        if (fight.foeHp - totalDamage <= 0) break;
        const sets = findValidLabSets(fight.board, fight.activeAttributes, { avoidOrchard: true, limit: 1 });
        const fallback = sets.length > 0 ? sets : findValidLabSets(fight.board, fight.activeAttributes, { limit: 1 });
        if (fallback.length === 0) break;
        fight.echoesThisFight += 1;
        run.stats.totalEchoes += 1;
        executeSingleSet(fallback[0], depth + 1 + e, overflowEchoMult);
      }
    }

    // Silence unused variable warning when Count Cadence only increments replays
    void countCadenceTriggered;
  };

  executeSingleSet(selectedCards, 0, 1);

  // Peak Boss 50% Phase-2 Transformation Gate: a shifting Boss entering Phase 2 from above its shift threshold
  // always triggers its climactic 4-Trait Surge instead of dying before Phase 2 starts!
  const bossPhaseFloor =
    fight.enemy.isBoss &&
    !fight.traitShifted &&
    fight.enemy.shiftAtHpPct !== undefined &&
    fight.enemy.shiftTraits &&
    fight.foeHp > Math.floor(fight.foeMaxHp * fight.enemy.shiftAtHpPct)
      ? Math.max(1, Math.floor(fight.foeMaxHp * fight.enemy.shiftAtHpPct))
      : 0;
  fight.foeHp = Math.max(bossPhaseFloor, fight.foeHp - totalDamage);

  // ── Post-Set Active Enemy & Peak Boss Resolution (`enemyEngine.ts`) ────────
  const enemySetCtx: EnemySetContext = {
    matchedSlots: openingSlots,
    matchedCards: liveSelected,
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
    partySize: opts?.partySize ?? 1,
    foeDefeated: fight.foeHp <= 0,
  };
  const enemyPost = applyEnemyOnSetResolved(fight, enemySetCtx, rng, {
    difficulty: run.difficulty,
    run,
    coopMode: opts?.coopMode,
    elapsedMs: fight.elapsedMs,
  });
  fight.board = enemyPost.fight.board;
  fight.foeHp = enemyPost.fight.foeHp;
  fight.shields = enemyPost.fight.shields;
  fight.stolenCoinsPot = enemyPost.fight.stolenCoinsPot;
  fight.activeTrapSlots = enemyPost.fight.activeTrapSlots;
  fight.caged = enemyPost.fight.caged;
  fight.enemyRuntime = enemyPost.enemyRuntime;
  if (enemyPost.run) {
    run.coins = enemyPost.run.coins;
    run.hearts = enemyPost.run.hearts;
  }

  const enemyBurstDmg = enemyPost.crystalBurstDamage + enemyPost.chronoBurstDamage;
  const enemyBonusCoins = enemyPost.gleamCoinsEarned + enemyPost.crystalCoinsEarned + enemyPost.pickpocketCoinsReturned;
  if (enemyBonusCoins > 0) {
    run.attrs.totalCoinsEarned += enemyBonusCoins;
    fight.coinsEarnedThisFight += enemyBonusCoins;
  }
  if (enemyBurstDmg > 0 || enemyBonusCoins > 0) {
    pushStep(
      {
        kind: enemyBurstDmg > 0 ? 'blast' : 'coin',
        sourceRef: 'board',
        sourceName: enemyBurstDmg > 0 ? 'Crystal Shatter!' : 'Foe Spoils!',
        icon: enemyBurstDmg > 0 ? 'lorc/shattered-glass' : 'delapouite/two-coins',
        accent: enemyBurstDmg > 0 ? '#0284C7' : '#CA8A04',
        causeText: enemyPost.events.find(e => e.damageDelta || e.coinsDelta)?.message ?? 'Foe counter-burst resolved!',
        badge: `${enemyBurstDmg > 0 ? `+${enemyBurstDmg} BURST` : ''}${enemyBurstDmg > 0 && enemyBonusCoins > 0 ? ' · ' : ''}${enemyBonusCoins > 0 ? `+${enemyBonusCoins}¢` : ''}`,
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

  // Void-Maw Omega stagger board regrow (+3 waking dormant slots cleanly via `deckEngine.ts`!)
  if (enemyPost.boardRegrowRequested > 0 && fight.board.length < LAB_MAX_BOARD) {
    const nextSize = Math.min(LAB_MAX_BOARD, fight.board.length + enemyPost.boardRegrowRequested);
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
          deckCard: dc ?? undefined,
        }),
        ...(dc?.isCursedChest ? { isCursedChest: true } : {}),
        ...(drawn.usedEphemeralProxy ? { ephemeral: true } : {}),
      });
    }
    resyncBoardMetadataSlots(fight);
  }

  // ── Post-Set Crimson Dare Resolution (`bigBrainEngine.ts`) ─────────────────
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
    { coopMode: opts?.coopMode }
  );
  run.coins = dareRes.run.coins;
  run.hearts = dareRes.run.hearts;
  run.attrs = { ...dareRes.run.attrs };
  fight.board = dareRes.fight.board;
  fight.timeLeftMs = dareRes.fight.timeLeftMs;
  fight.shields = dareRes.fight.shields;
  fight.activeTrapSlots = dareRes.fight.activeTrapSlots;
  fight.caged = dareRes.fight.caged;
  fight.dareRuntime = dareRes.dareRuntime;
  run.dareRuntime = dareRes.dareRuntime;

  // Stamp Retrigger rewards earned from defusing Clockwork Snare directly onto `deckState.deck`!
  if (dareRes.retriggerStampsGranted > 0 && deckState.deck.length > 0) {
    let remaining = dareRes.retriggerStampsGranted;
    const nextDeck = deckState.deck.map(c => {
      if (remaining <= 0 || c.material === 'steel' || (c.retriggerCount ?? 0) >= 2) return c;
      const stamped = applyRetriggerStamp(c, 1);
      if (stamped.applied > 0) remaining -= 1;
      return stamped.card;
    });
    deckState = { ...deckState, deck: nextDeck };
    run.deck = nextDeck;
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
        sourceRef: 'board',
        sourceName: 'Trap Defused!',
        icon: 'lorc/guillotine',
        accent: '#DC2626',
        causeText:
          dareRes.bonusDmgPctGranted > 0
            ? `Defused Guillotine Crown → +${dareRes.bonusDmgPctGranted}% climb damage!`
            : `Defused Clockwork Snare → +${dareRes.retriggerStampsGranted} Retrigger stamps!`,
        badge:
          dareRes.bonusDmgPctGranted > 0
            ? `+${dareRes.bonusDmgPctGranted}% CLIMB!`
            : `+${dareRes.retriggerStampsGranted} ↻ STAMPS!`,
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

  // If a Lethal Dare Trap just armed on Set 1, guarantee solvency anchored on its slot!
  if (dareRes.armedNow.length > 0 && dareRes.dareRuntime.lethalTrap) {
    const trapSolv = resolveDeckSafeSolvency(fight.board as LabBoardCard[], deckState, fight.activeAttributes, {
      simplifiedTrait: fight.simplifiedTrait,
      mandatoryTargetSlot: dareRes.dareRuntime.lethalTrap.slot,
      requireOrchardFree: true,
      rng,
    });
    fight.board = trapSolv.board;
    deckState = trapSolv.deckState;
    run.deck = deckState.deck;
    resyncBoardMetadataSlots(fight);
  }

  // Persist final deck state cleanly onto fight & run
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
    const nextBase: AttributeName[] = resolveFloorBaseAttributes(run, fight.enemy.shiftTraits);
    const prevActive = [...fight.activeAttributes];
    fight.traitShifted = true;
    fight.baseAttributes = nextBase;
    fight.activeAttributes = [...nextBase];
    fight.simplifiedTrait = null;
    fight.clarityMatchesLeft = 0;
    fight.traitShiftBanner = fight.enemy.shiftBanner ?? 'TRAIT SHIFT!';
    fight.board = adaptBoardForTraits(fight.board, prevActive, nextBase, rng, seqRef, run.deck);
    const shiftSolv = resolveDeckSafeSolvency(fight.board as LabBoardCard[], deckState, nextBase, {
      mandatoryTargetSlot: fight.dareRuntime?.lethalTrap?.slot ?? null,
      requireOrchardFree: true,
      rng,
    });
    fight.board = shiftSolv.board;
    fight.deckState = shiftSolv.deckState;
    run.deck = shiftSolv.deckState.deck;
    resyncBoardMetadataSlots(fight);
    pushStep(
      {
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
      },
      { bypassEnemyFilter: true }
    );
  }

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

  return {
    valid: true,
    run,
    fight,
    steps,
    totalDamage,
    totalCoins,
    foeDefeated,
    isRainbow: openingWasRainbow,
    traitMult: openingTraitMult,
    hinted: openingHinted,
  };
};

// ─── Shop Synergy, Soft 3-Path Affinity, Global Signatures & Blood Shop ──────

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
  if (run.weapons.includes(itemId)) return `STACK ${w.name.toUpperCase()}!`;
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
  return true;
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
      return { kind: 'wild_stamp', count: def.craftCount ?? 2 };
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
  // Keep board-tile pickers off Floor 2 Shop 1 when 0 buys have happened so first-shop tutorials stay 1-tap!
  if (def.boardTileStamp && run.floor <= 2 && run.stats.shopBuys === 0) return false;
  return true;
};

const canOfferDare = (run: LabRunState, dareId: string): boolean => {
  if (run.floor < 2 || run.floor > 5) return false;
  const valid = getAvailableCrimsonDares(run, run.difficulty, { shopFloor: run.floor });
  return valid.some(d => d.id === dareId);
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

const computeRerollCostForShop = (floor: number, paidRerolls: number, couponCount: number): number => {
  const idx = Math.min(LAB_REROLL_LADDER.length - 1, Math.max(0, paidRerolls));
  const lateFloorSurcharge = floor >= 4 ? 5 : 0;
  const base = LAB_REROLL_LADDER[idx] + lateFloorSurcharge;
  return Math.max(1, Math.round(base * Math.pow(0.85, couponCount)));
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
  const maxWeapons = maxLabWeaponsFor(nextRun);
  const isTabby = nextRun.fighter === 'Orange Tabby' || Boolean(nextRun.bloodShopHearts);
  const { produced } = buildCurrentProfile(nextRun);

  // Coupon Clip: -10% prices (`0.90^k`), -15% rerolls (`0.85^k`)
  const couponCount = relicCount(nextRun, 'coupon-clip');
  const priceMult = Math.pow(0.9, couponCount);

  const lockedCarry: LabShopOffer[] = (preservedLocks ?? run.lockedShopOffers ?? [])
    .filter(o => !o.sold && o.locked)
    .filter(o => {
      if (o.kind === 'weapon') return nextRun.weapons.length < maxWeapons;
      if (o.kind === 'craft') return canOfferCraft(nextRun, o.itemId);
      if (o.kind === 'dare') return canOfferDare(nextRun, o.itemId);
      return canOfferRelic(nextRun, o.itemId);
    })
    .slice(0, 4)
    .map(o => ({
      ...o,
      synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId),
      bloodShopEligible:
        isTabby &&
        o.price > 0 &&
        !(o.kind === 'relic' && MAX_HEART_GRANTING_RELICS.has(o.itemId)),
    }));

  const offers: LabShopOffer[] = [...lockedCarry];
  const usedWeaponIds = new Set(offers.filter(o => o.kind === 'weapon').map(o => o.itemId));
  const usedRelicIds = new Set(offers.filter(o => o.kind === 'relic').map(o => o.itemId));
  const usedCraftIds = new Set(offers.filter(o => o.kind === 'craft').map(o => o.itemId));
  const usedDareIds = new Set(offers.filter(o => o.kind === 'dare').map(o => o.itemId));
  let cameosInShop = offers.filter(
    o => o.kind === 'relic' && LAB_SIGNATURE_SET.has(o.itemId) && LAB_SIGNATURE_ITEM[nextRun.fighter] !== o.itemId
  ).length;

  // Bug B14 FIXED: Current hero's own Signature is ALWAYS unlocked Run 1 & guaranteed Shop 2 (Floor 3)!
  const ownItem = LAB_SIGNATURE_ITEM[nextRun.fighter];
  if (
    ownItem &&
    nextRun.floor === LAB_SIGNATURE_SHOP_FLOOR &&
    offers.length < 4 &&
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

  const openSlots = Math.max(0, 4 - offers.length);
  const canTakeWeapons = nextRun.weapons.length < maxWeapons;
  const lockedWeaponCount = offers.filter(o => o.kind === 'weapon').length;
  const targetWeapons = !canTakeWeapons
    ? 0
    : nextRun.floor <= 3
      ? Math.max(0, Math.min(openSlots, 2 - lockedWeaponCount))
      : Math.max(0, Math.min(openSlots, (rng() < 0.45 ? 2 : 1) - lockedWeaponCount));

  const heroFit = (kind: LabShopOfferKind, itemId: string) => fitsLabHero(nextRun.fighter, kind, itemId);

  // Duplicate Weapon Stacking supported in Shop (20% owned bias, max 1 same-ID weapon per roll, NO targetTier cap at 3!)
  const pickWeaponForSlot = (offerPos: number): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const candidates = LAB_WEAPONS.filter(w => !usedWeaponIds.has(w.id));
    if (candidates.length === 0) return null;
    const exactTier = candidates.filter(w => w.rarity === targetTier);
    const inTier = candidates.filter(w => w.rarity <= targetTier);
    const pool = exactTier.length > 0 ? exactTier : inTier.length > 0 ? inTier : candidates;

    // Offer #1 (60%): softly bias directly toward Hero/owned-tag weapons so every hero finds synergistic gear!
    if (offerPos === 0 && rng() < 0.6) {
      const heroWeapons = pool.filter(w => heroFit('weapon', w.id) || w.produces.some(a => produced.has(a)));
      const fallbackHero = heroWeapons.length > 0 ? heroWeapons : candidates.filter(w => heroFit('weapon', w.id));
      if (fallbackHero.length > 0) {
        return pickOne(fallbackHero, rng).id;
      }
    }

    const picked = pickWeighted(pool, w => {
      let weight = 1.0;
      const owned = nextRun.weapons.includes(w.id);
      if (owned) weight *= 1.2; // 20% owned bias for stacking!
      if (heroFit('weapon', w.id)) weight *= 1.6;
      if (w.produces.some(a => produced.has(a))) weight *= 1.6;
      if (offerPos === 0 && nextRun.floor <= 4 && w.isBoardShaper) weight *= 1.5;
      return weight;
    }, rng);
    return picked?.id ?? null;
  };

  // Balanced 3-Path Soft Shop Affinity (Offer #1 60% Hero/owned; Offers #2-4 1.6× owned tags + bridges, 0.5× cameo max 1/Shop, ZERO locks!)
  const pickRelicForSlot = (offerPos: number): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const eligible = LAB_RELICS.filter(r => {
      if (usedRelicIds.has(r.id) || !canOfferRelic(nextRun, r.id)) return false;
      const isCameo = Boolean(r.signatureOf && r.signatureOf !== nextRun.fighter);
      if (isCameo && cameosInShop >= 1) return false;
      return true;
    });
    if (eligible.length === 0) return null;
    const exactTier = eligible.filter(r => r.rarity === targetTier);
    const fallbackTier = eligible.filter(r => r.rarity <= targetTier);
    const pool = exactTier.length > 0 ? exactTier : fallbackTier.length > 0 ? fallbackTier : eligible;

    // Guarantee strong hero-tag visibility if no prior offer in this Shop fits the hero yet
    const alreadyHasHeroFit = offers.some(o => Boolean(o.fitsHero));
    if ((offerPos === 0 && rng() < 0.6) || (!alreadyHasHeroFit && offerPos >= 2 && rng() < 0.9)) {
      const heroRelics = pool.filter(r => heroFit('relic', r.id));
      const fallbackHero = heroRelics.length > 0 ? heroRelics : eligible.filter(r => heroFit('relic', r.id) && r.rarity <= Math.max(2, targetTier));
      if (fallbackHero.length > 0) {
        const chosen = pickOne(fallbackHero, rng);
        if (chosen.signatureOf && chosen.signatureOf !== nextRun.fighter) cameosInShop += 1;
        return chosen.id;
      }
    }

    const picked = pickWeighted(pool, r => {
      let weight = 1.0;
      const isCameo = Boolean(r.signatureOf && r.signatureOf !== nextRun.fighter);
      if (isCameo) weight *= LAB_SIGNATURE_CAMEO_WEIGHT; // 0.5× cameo weight
      const fits = heroFit('relic', r.id);
      const connectsBridge = r.from.some(a => produced.has(a));
      const passiveTagMatch = r.from.length === 0 && r.to.some(a => produced.has(a));
      if (fits || connectsBridge || passiveTagMatch) weight *= 1.6;
      return weight;
    }, rng);

    if (picked?.signatureOf && picked.signatureOf !== nextRun.fighter) {
      cameosInShop += 1;
    }
    return picked?.id ?? null;
  };

  for (let wIdx = 0; wIdx < targetWeapons && offers.length < 4; wIdx++) {
    const wid = pickWeaponForSlot(offers.length);
    if (!wid) break;
    usedWeaponIds.add(wid);
    const def = LAB_WEAPON_MAP.get(wid)!;
    const rawPrice = computeLabOfferPrice(def.price, nextRun.floor, nextRun.fighter);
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
      fitsHero: heroFit('weapon', wid),
      bloodShopEligible: isTabby,
    });
  }

  // Unified 4-card Shop: Deck/Tile upgrades (`craft`) and Risk/Dare items (`dare`) roll directly
  // inside the regular 4 Shop cards alongside Weapons & Relics — zero separate Forge/Craft/Dare strips!
  const pickCraftForSlot = (): string | null => {
    const targetTier = rollLabRarity(rarityOdds, rng);
    const eligible = LAB_SHOP_CRAFTS.filter(c => !usedCraftIds.has(c.id) && canOfferCraft(nextRun, c.id));
    if (eligible.length === 0) return null;
    const inTier = eligible.filter(c => c.rarity <= Math.max(2, targetTier));
    const pool = inTier.length > 0 ? inTier : eligible;
    const picked = pickWeighted(pool, c => {
      let weight = 1.0;
      if (heroFit('craft', c.id)) weight *= 1.6;
      if (c.tags?.some(a => produced.has(a))) weight *= 1.4;
      return weight;
    }, rng);
    return picked?.id ?? null;
  };

  let craftsInShop = offers.filter(o => o.kind === 'craft').length;
  let daresInShop = offers.filter(o => o.kind === 'dare').length;
  const wantCraftSlot = craftsInShop === 0 && offers.length < 4 && rng() < 0.45;
  const validDares =
    nextRun.floor >= 2 && nextRun.floor <= 5
      ? getAvailableCrimsonDares(nextRun, nextRun.difficulty, { shopFloor: nextRun.floor }).filter(
          d => !usedDareIds.has(d.id)
        )
      : [];
  // Keep Shop 1 guided tutorial clean (weapons/relics/crafts); Dare items roll on Shops 1–4 when unlocked!
  const wantDareSlot =
    daresInShop === 0 &&
    validDares.length > 0 &&
    offers.length < 4 &&
    !(nextRun.floor === 2 && nextRun.stats.shopBuys === 0) &&
    rng() < 0.28;

  let rIdx = 0;
  let cIdx = 0;
  let dIdx = 0;
  while (offers.length < 4) {
    // Reserve last slots for rolled Deck/Tile craft or Dare item so weapons & hero signature stay prominent first!
    const slotsLeft = 4 - offers.length;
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
      fitsHero: heroFit('relic', rid),
      bloodShopEligible: isTabby && !MAX_HEART_GRANTING_RELICS.has(rid),
    });
    rIdx += 1;
  }

  // Black Market (T3 Raccoon Signature): 1 random paid Shop item is FREE every visit (`rerolls === 0`)!
  if (rerolls === 0 && relicCount(nextRun, 'black-market') > 0 && offers.length > 0) {
    const paidIdx = offers.map((o, idx) => (o.price > 0 ? idx : -1)).filter(idx => idx >= 0);
    if (paidIdx.length > 0) {
      const freeIdx = pickOne(paidIdx, rng);
      offers[freeIdx] = { ...offers[freeIdx], price: 0, gift: true };
    }
  }

  const baseFreeRerolls = (getLabFighterPassive(nextRun.fighter).freeShopRolls ?? 0) + relicCount(nextRun, 'lucky-bunny');
  const freeRerollsLeft = rerolls === 0 ? baseFreeRerolls : 0;
  const paidRerolls = Math.max(0, rerolls - baseFreeRerolls);
  const computedReroll = computeRerollCostForShop(nextRun.floor, paidRerolls, couponCount);

  const shop: LabShopState = {
    offers,
    rarityOdds,
    rerollCost: freeRerollsLeft > 0 ? 0 : computedReroll,
    rerolls,
    freeRerollsLeft,
    slotForgeCount: 0,
    linkForgeCount: 0,
    healed: false,
    dareOffer: null,
  };
  return { run: { ...nextRun, shop }, shop };
};

/** Entering Shop: pays Plump Pig +25% coin interest & stocks offers (or waits for Pending Treasure Chest). */
const enterLabShop = (run: LabRunState): LabRunState => {
  let next = run;
  const interestPct = getLabFighterPassive(run.fighter).shopInterestPct ?? 0;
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
                coinsAfterReward: nextCoins,
              },
            }
          : {}),
      };
    }
  }
  return next.pendingTreasure ? { ...next, shop: null } : generateLabShop(next, 0, next.lockedShopOffers).run;
};

const stockShopAfterChest = (run: LabRunState): LabRunState =>
  run.phase === 'shop' ? generateLabShop(run, 0, run.shop?.offers ?? run.lockedShopOffers).run : run;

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

  // Endless Bosses (F9, F12...) grant +1 Hint
  if (fight.floor > LAB_FINAL_FLOOR && fight.floor % 3 === 0) {
    grantLabHints(nextRunDraft, 1);
  }

  // Clean Floor (Big-Brain Hint-Earner #2): 0 mistakes & 0 Hints all floor -> +1 Hint & +25% climb damage!
  if (
    relicCount(nextRunDraft, 'clean-floor') > 0 &&
    fight.mistakes === 0 &&
    fight.hintsUsed === 0 &&
    (fight.hintedMatches ?? 0) === 0
  ) {
    grantLabHints(nextRunDraft, 1);
    nextRunDraft.attrs.bonusMatchDmgPct = (nextRunDraft.attrs.bonusMatchDmgPct ?? 0) + 25;
  }

  const summary: LabFloorSummary = {
    floor: fight.floor,
    enemyName: fight.enemy.name,
    coinReward,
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

const applyLabItemHeartDelta = (
  kind: LabShopOfferKind,
  itemId: string,
  hearts: number,
  maxHearts: number
): { hearts: number; maxHearts: number } => {
  let nextMaxHearts = maxHearts;
  let nextHearts = hearts;
  if (kind === 'relic') {
    if (itemId === 'glass-furnace') {
      nextMaxHearts = Math.max(1, nextMaxHearts - 3);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'jackpot-crown' || itemId === 'executioners-crown') {
      nextMaxHearts = Math.max(1, nextMaxHearts - 2);
      nextHearts = Math.min(nextHearts, nextMaxHearts);
    } else if (itemId === 'loaded-dice' || itemId === 'devils-bargain' || itemId === 'glass-lance') {
      nextMaxHearts = Math.max(1, nextMaxHearts - 1);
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

/** Treasure Chest: 3 distinct items you can use (boosted rarity odds). */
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

  const wantWeapon = run.weapons.length < maxWeapons && rng() < 0.6;
  if (wantWeapon) {
    const targetTier = rollLabRarity(chestOdds, rng);
    const poolBase = shuffle(LAB_WEAPONS.filter(w => !usedWeapons.has(w.id)), rng);
    if (poolBase.length > 0) {
      const exact = poolBase.filter(w => w.rarity === targetTier);
      const inTier = poolBase.filter(w => w.rarity <= targetTier);
      const pool = exact.length > 0 ? exact : inTier.length > 0 ? inTier : poolBase;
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
  const scratch: LabRunState = { ...run };
  const rng = () => nextLabRand(scratch);
  return buildLabPendingTreasure(scratch, floor, slotIndex, rng);
};

export const claimLabTreasureChoice = (
  run: LabRunState,
  choiceIndex: number
): { run: LabRunState; claimed: LabTreasureChestChoice | null } => {
  const choice = run.pendingTreasure?.choices[choiceIndex];
  if (!choice) return { run, claimed: null };
  const { kind, itemId } = choice;
  const maxWeapons = maxLabWeaponsFor(run);
  const fits = kind === 'weapon' ? run.weapons.length < maxWeapons : canOfferRelic(run, itemId);
  if (!fits) return { run, claimed: null };

  const opened = openLabChest(run, 0);
  const nextWeapons = kind === 'weapon' ? [...run.weapons, itemId] : run.weapons;
  const nextSlots = kind === 'weapon'
    ? [...syncWeaponSlots(run), { uid: `ws-${run.weapons.length}-${itemId}-${run.stats.totalMatches}`, id: itemId, ...(getLabWeaponEvoBranch(run, itemId) ? { evolvedBranch: getLabWeaponEvoBranch(run, itemId)! } : {}) }]
    : syncWeaponSlots(run);
  const masterAnvilBonus = kind === 'relic' && itemId === 'master-anvil' ? 1 : 0; // Bug B13: immediate Spark!
  const next: LabRunState = {
    ...opened,
    ...applyLabItemHeartDelta(kind, itemId, run.hearts, run.maxHearts),
    weapons: nextWeapons,
    weaponSlots: nextSlots,
    relics: kind === 'relic' ? [...run.relics, itemId] : run.relics,
    freeEvoTokens: opened.freeEvoTokens + masterAnvilBonus,
    attrs: itemId === 'duplicator-mirror' ? { ...opened.attrs, nextRelicDuplicate: (opened.attrs.nextRelicDuplicate ?? 0) + 1 } : opened.attrs,
  };
  return { run: stockShopAfterChest(next), claimed: choice };
};

const openLabChest = (run: LabRunState, coins: number): LabRunState => {
  const maps = relicCount(run, 'treasure-map');
  const paid = coins + maps * 20;
  return {
    ...run,
    coins: run.coins + paid,
    pendingTreasure: null,
    attrs: { ...run.attrs, luck: run.attrs.luck + maps * 5, totalCoinsEarned: run.attrs.totalCoinsEarned + paid },
    stats: { ...run.stats, chestsOpened: (run.stats.chestsOpened ?? 0) + 1 },
  };
};

const cashLabChest = (run: LabRunState): LabRunState => openLabChest(run, Math.max(0, run.pendingTreasure?.skipCoins ?? 0));

export const skipLabTreasureChest = (run: LabRunState): LabRunState =>
  run.pendingTreasure ? stockShopAfterChest(cashLabChest(run)) : run;

// ─── Shop Actions (Blood Shop, Escalating Reroll Ladder, Master's Anvil B13!) ─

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
  return { ...run, shop: { ...run.shop, offers: nextOffers } };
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
  if (offer.kind === 'weapon' && run.weapons.length >= maxWeapons) return run;
  if (offer.kind === 'relic' && !canOfferRelic(run, offer.itemId)) return run;
  if (offer.kind === 'craft' && !LAB_SHOP_CRAFT_MAP.has(offer.itemId)) return run;
  if (offer.kind === 'dare' && !LAB_CRIMSON_DARE_MAP.has(offer.itemId)) return run;

  // Orange Tabby 9-Lives Blood Shop: trade 1 Max Heart for any eligible paid Shop item!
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

  // Unified Deck Upgrade & Board-Tile Shop items (`kind === 'craft'`)
  if (offer.kind === 'craft') {
    const def = LAB_SHOP_CRAFT_MAP.get(offer.itemId)!;
    const rtRun = asRunRt(run);
    const nextRun: LabRunRuntimeState = { ...rtRun, attrs: { ...run.attrs } };
    const boardSize = targetLabBoardSize(nextRun);

    if (def.boardTileStamp) {
      const slotIdx = opts?.targetSlot;
      if (slotIdx === undefined || slotIdx < 0 || slotIdx >= boardSize) return run;
      const stamped = applyLabBoardForgeSlot(nextRun, slotIdx, def.boardTileStamp, { free: true });
      nextRun.slotPower = stamped.slotPower;
      nextRun.boardSlotStamps = stamped.boardSlotStamps;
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
    }

    if (canPayWithHeart) {
      nextRun.maxHearts = Math.max(HERO.tabbyMinMaxHearts, run.maxHearts - 1);
      nextRun.hearts = Math.min(run.hearts, nextRun.maxHearts);
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 25;
      nextRun.attrs.bonusBlastPct = (nextRun.attrs.bonusBlastPct ?? 0) + 15;
      nextRun.attrs.bonusEchoPct = (nextRun.attrs.bonusEchoPct ?? 0) + 10;
    } else {
      nextRun.coins = run.coins - offer.price;
    }

    const hookCountBefore = relicCount(run, 'cursed-hook');
    if (offer.locked && hookCountBefore > 0) {
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 10 * hookCountBefore;
      nextRun.attrs.luck += 10 * hookCountBefore;
    }

    const nextOffers = run.shop.offers.map((o, idx) =>
      idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined } : o
    );
    nextRun.stats = { ...run.stats, shopBuys: run.stats.shopBuys + 1 };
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
    const res = activateCrimsonDare(
      run,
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
    if (canPayWithHeart) {
      nextRun.maxHearts = Math.max(HERO.tabbyMinMaxHearts, nextRun.maxHearts - 1);
      nextRun.hearts = Math.min(nextRun.hearts, nextRun.maxHearts);
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 25;
      nextRun.attrs.bonusBlastPct = (nextRun.attrs.bonusBlastPct ?? 0) + 15;
      nextRun.attrs.bonusEchoPct = (nextRun.attrs.bonusEchoPct ?? 0) + 10;
    }
    const hookCountBefore = relicCount(run, 'cursed-hook');
    if (offer.locked && hookCountBefore > 0) {
      nextRun.attrs.bonusMatchDmgPct = (nextRun.attrs.bonusMatchDmgPct ?? 0) + 10 * hookCountBefore;
      nextRun.attrs.luck += 10 * hookCountBefore;
    }
    const nextOffers = run.shop.offers.map((o, idx) =>
      idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined } : o
    );
    nextRun.stats = { ...run.stats, shopBuys: run.stats.shopBuys + 1 };
    nextRun.shop = {
      ...run.shop,
      offers: nextOffers.map(o => (o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(nextRun, o.kind, o.itemId) })),
      dareOffer: null,
    };
    return nextRun;
  }

  const nextWeapons = offer.kind === 'weapon' ? [...run.weapons, offer.itemId] : run.weapons;
  const nextSlots = offer.kind === 'weapon'
    ? [
        ...syncWeaponSlots(run),
        {
          uid: `ws-${run.weapons.length}-${offer.itemId}-${run.stats.shopBuys}`,
          id: offer.itemId,
          ...(getLabWeaponEvoBranch(run, offer.itemId) ? { evolvedBranch: getLabWeaponEvoBranch(run, offer.itemId)! } : {}),
        },
      ]
    : syncWeaponSlots(run);
  const nextRelics = offer.kind === 'relic' ? [...run.relics, offer.itemId] : [...run.relics];

  let startMaxHearts = canPayWithHeart ? run.maxHearts - 1 : run.maxHearts;
  let startHearts = Math.min(run.hearts, startMaxHearts);
  let { hearts: nextHearts, maxHearts: nextMaxHearts } = applyLabItemHeartDelta(
    offer.kind,
    offer.itemId,
    startHearts,
    startMaxHearts
  );
  const nextAttrs = { ...run.attrs };
  let nextFreeEvoTokens = run.freeEvoTokens;

  // Orange Tabby Blood Shop pact: each Max Heart traded grants +25% perm dmg, +15% Blast & +10% Echo!
  if (canPayWithHeart) {
    nextAttrs.bonusMatchDmgPct = (nextAttrs.bonusMatchDmgPct ?? 0) + 25;
    nextAttrs.bonusBlastPct = (nextAttrs.bonusBlastPct ?? 0) + 15;
    nextAttrs.bonusEchoPct = (nextAttrs.bonusEchoPct ?? 0) + 10;
  }

  // Bug B13 FIXED: Master's Anvil grants +1 free Evolution Spark IMMEDIATELY on purchase!
  if (offer.kind === 'relic' && offer.itemId === 'master-anvil') {
    nextFreeEvoTokens += 1;
  }

  // Abyssal Hook: buying a Locked item adds +10% damage & +10 Luck!
  const hookCountBefore = relicCount(run, 'cursed-hook');
  if (offer.locked && hookCountBefore > 0) {
    nextAttrs.bonusMatchDmgPct = (nextAttrs.bonusMatchDmgPct ?? 0) + 10 * hookCountBefore;
    nextAttrs.luck += 10 * hookCountBefore;
  }

  // Shop Mirror duplicates the very next Relic bought for free!
  if (offer.kind === 'relic') {
    if (offer.itemId === 'duplicator-mirror') {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 0) + 1;
    } else if ((nextAttrs.nextRelicDuplicate ?? 0) > 0) {
      nextAttrs.nextRelicDuplicate = (nextAttrs.nextRelicDuplicate ?? 1) - 1;
      const rDef = LAB_RELIC_MAP.get(offer.itemId);
      const countNow = nextRelics.filter(id => id === offer.itemId).length;
      if (rDef && (rDef.maxStacks === undefined || countNow < rDef.maxStacks)) {
        nextRelics.push(offer.itemId);
        if (offer.itemId === 'master-anvil') nextFreeEvoTokens += 1;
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

  // Coupon Clip discounts remaining unlocked offers (-15%) & reroll cost (-25%) immediately!
  if (offer.kind === 'relic' && offer.itemId === 'coupon-clip') {
    nextOffers = nextOffers.map(o =>
      o.sold || o.locked ? o : { ...o, price: Math.max(1, Math.round(o.price * 0.85)) }
    );
    if (nextRerollCost > 0) {
      nextRerollCost = Math.max(1, Math.round(nextRerollCost * 0.75));
    }
  }

  if (offer.kind === 'relic' && offer.itemId === 'cursed-hook') {
    nextOffers = nextOffers.map(o => {
      if (o.sold || !o.locked) return o;
      const baseP = o.preLockPrice ?? o.price;
      return { ...o, preLockPrice: baseP, price: Math.max(1, Math.round(baseP * 0.65)) };
    });
  }

  // Bug B10 FIXED: DELETED undocumented `clearedAll` free reroll exploit!
  const updated: LabRunState = {
    ...run,
    coins: canPayWithHeart ? run.coins : run.coins - offer.price,
    maxHearts: nextMaxHearts,
    hearts: nextHearts,
    weapons: nextWeapons,
    weaponSlots: nextSlots,
    relics: nextRelics,
    freeEvoTokens: nextFreeEvoTokens,
    attrs: nextAttrs,
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1 },
    shop: {
      ...run.shop,
      offers: nextOffers,
      rerollCost: run.shop.freeRerollsLeft > 0 ? 0 : nextRerollCost,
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

  // Bone Dice: every Shop Roll adds +15% damage all climb, costing 1 heart per Roll (requires >1 heart to pay!)
  const boneCount = relicCount(run, 'bone-dice');
  const lockedOffers = run.shop.offers.filter(o => !o.sold && o.locked);
  const nextRerolls = run.shop.rerolls + 1;
  const paid: LabRunState = {
    ...run,
    attrs: { ...run.attrs },
    coins: run.coins - cost,
    stats: { ...run.stats, shopRerolls: run.stats.shopRerolls + 1 },
  };
  if (boneCount > 0 && paid.hearts > 1) {
    const paidHearts = Math.min(boneCount, paid.hearts - 1);
    paid.hearts -= paidHearts;
    paid.attrs.bonusMatchDmgPct = (paid.attrs.bonusMatchDmgPct ?? 0) + 15 * paidHearts;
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
      dareOffer: null,
    },
  };
};

export const forgeLabBoardSlot = (run: LabRunState, slotIndex: number): LabRunState => {
  if (!run.shop || run.coins < LAB_SLOT_FORGE_COST) return run;
  const size = targetLabBoardSize(run);
  if (slotIndex < 0 || slotIndex >= size) return run;
  const nextSlotPower = [...run.slotPower];
  while (nextSlotPower.length < LAB_MAX_BOARD) nextSlotPower.push(0);
  nextSlotPower[slotIndex] = (nextSlotPower[slotIndex] ?? 0) + 8;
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

/**
 * Earned Species-Wide 2-Way Evolution (`A` Engine or `B` Payoff):
 *  - Unlocked ONLY via Free Evolution Sparks (`freeEvoTokens > 0`), earned by clearing
 *    Floor 3 (Elite), Floor 5 (Elite), Endless Elites, or legendary Master's Anvil (Floor 3+)!
 *  - Evolves every copy of `weaponId` on the belt together!
 */
export const evolveLabWeapon = (
  run: LabRunState,
  weaponId: string,
  branch: 'A' | 'B' = 'A'
): LabRunState => {
  if (!run.weapons.includes(weaponId) || run.evolvedWeapons.includes(weaponId)) return run;
  if (run.freeEvoTokens <= 0) return run;

  const nextBranches = { ...(run.evolvedBranches ?? {}), [weaponId]: branch };
  const nextSlots = syncWeaponSlots(run).map(s => (s.id === weaponId ? { ...s, evolvedBranch: branch } : s));
  return {
    ...run,
    freeEvoTokens: run.freeEvoTokens - 1,
    evolvedWeapons: [...run.evolvedWeapons, weaponId],
    evolvedBranches: nextBranches,
    weaponSlots: nextSlots,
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

/** Full-belt `Buy & Fuse`: buys an offered Shop weapon and immediately fuses it with a belt partner! */
export const buyAndFuseLabShopOffer = (
  run: LabRunState,
  offerIndex: number,
  partnerUid: string,
  opts?: { payWithHeart?: boolean }
): LabRunState => {
  if (!run.shop) return run;
  const offer = run.shop.offers[offerIndex];
  if (!offer || offer.sold || offer.kind !== 'weapon') return run;
  const syncedRun: LabRunState = { ...run, weaponSlots: syncWeaponSlots(run) };
  const check = canBuyAndFuse(syncedRun, offer.itemId, offer.price);
  const match = check.matches.find(m => m.partnerSlot.uid === partnerUid);
  if (!match) return run;

  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const payHeart = Boolean(opts?.payWithHeart) && isTabby && !offer.gift && run.maxHearts > HERO.tabbyMinMaxHearts;
  if (opts?.payWithHeart && !payHeart) return run;
  const coinCost = payHeart ? match.fuseFee : match.totalCost;
  if (run.coins < coinCost) return run;

  const baseSlots = syncedRun.weaponSlots!;
  const tempUid = `shop-buy-${offerIndex}-${offer.itemId}-${run.stats.shopBuys}`;
  const tempSlot: LabWeaponSlot = {
    uid: tempUid,
    id: offer.itemId,
    ...(getLabWeaponEvoBranch(run, offer.itemId) ? { evolvedBranch: getLabWeaponEvoBranch(run, offer.itemId)! } : {}),
  };
  const withTemp: LabRunState = {
    ...run,
    coins: run.coins - (payHeart ? 0 : offer.price),
    maxHearts: payHeart ? run.maxHearts - 1 : run.maxHearts,
    hearts: payHeart ? Math.min(run.hearts, run.maxHearts - 1) : run.hearts,
    attrs: payHeart
      ? {
          ...run.attrs,
          bonusMatchDmgPct: (run.attrs.bonusMatchDmgPct ?? 0) + 25,
          bonusBlastPct: (run.attrs.bonusBlastPct ?? 0) + 15,
          bonusEchoPct: (run.attrs.bonusEchoPct ?? 0) + 10,
        }
      : run.attrs,
    weapons: [...run.weapons, offer.itemId],
    weaponSlots: [...baseSlots, tempSlot],
  };
  const fused = fuseWeaponSlots(withTemp, partnerUid, tempUid, match.fuseFee);
  if (!fused.ok) return run;

  const nextOffers = run.shop.offers.map((o, idx) =>
    idx === offerIndex ? { ...o, sold: true, locked: false, preLockPrice: undefined } : o
  );
  return {
    ...fused.run,
    stats: { ...run.stats, shopBuys: run.stats.shopBuys + 1 },
    shop: {
      ...run.shop,
      offers: nextOffers.map(o => (o.sold ? o : { ...o, synergyCallout: computeShopSynergyCallout(fused.run, o.kind, o.itemId) })),
    },
  };
};

/** Explicit Branch A / Branch B evolution action (`unions.ts` / UI friendly alias over `evolveLabWeapon`). */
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
  const cost = Math.max(1, Math.round(baseCost * heroMult * Math.pow(0.85, couponCount)));

  const isTabby = run.fighter === 'Orange Tabby' || Boolean(run.bloodShopHearts);
  const payHeart = Boolean(opts?.payWithHeart) && isTabby && run.maxHearts > HERO.tabbyMinMaxHearts;
  if (opts?.payWithHeart && !payHeart) {
    return { run, applied: false, cost, affectedCardIds: [], affectedSlots: [], warnings: [], reason: 'Cannot pay with a Max Heart.' };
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
    nextRun.attrs = {
      ...nextRun.attrs,
      bonusMatchDmgPct: (nextRun.attrs.bonusMatchDmgPct ?? 0) + 25,
      bonusBlastPct: (nextRun.attrs.bonusBlastPct ?? 0) + 15,
      bonusEchoPct: (nextRun.attrs.bonusEchoPct ?? 0) + 10,
    };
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
      nextSlotPower[slotIdx] = (nextSlotPower[slotIdx] ?? 0) + 8;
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
    const couponCount = relicCount(run, 'coupon-clip');
    const heroMult = getLabFighterPassive(run.fighter).shopPriceMult ?? 1;
    const cost = opts?.free ? 0 : Math.max(1, Math.round(35 * heroMult * Math.pow(0.85, couponCount)));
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
  resyncBoardMetadataSlots(nextFight);
  if (nextFight.deckState) {
    const solv = resolveDeckSafeSolvency(nextFight.board as LabBoardCard[], nextFight.deckState, nextFight.activeAttributes, {
      simplifiedTrait: nextFight.simplifiedTrait,
      mandatoryTargetSlot: nextFight.dareRuntime?.lethalTrap?.slot ?? null,
      requireOrchardFree: true,
    });
    nextFight.board = solv.board;
    nextFight.deckState = solv.deckState;
    resyncBoardMetadataSlots(nextFight);
  }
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
  canBuyAndFuse,
  canFuseWeaponSlots,
  canUseHintWithDare,
  composeAnyWeaponUnion,
  createCrimsonDareRuntimeState,
  createEnemyRuntimeState,
  createFightDeckState,
  createInitialRunDeck,
  fuseWeaponSlots,
  getActiveEnemyAbilities,
  getAvailableCrimsonDares,
  getBigBrainHudPips,
  getDeckSummary,
  getShopCraftCost,
  getUnionPreview,
  resolveDeckSafeSolvency,
  tickEnemyAbilities,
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
  weapons: { id: string; def: LabWeaponDef; evolved: boolean; branch?: 'A' | 'B' }[];
  groupedRelics: { id: string; def: LabRelicDef; count: number }[];
  rarityCounts: Record<LabRarity, number>;
  activeLoops: LabBuildLoop[];
  modifiers: LabBuildModifier[];
  totalItems: number;
}

const fmtMult = (m: number): string => `×${Math.round(m * 100) / 100}`;

export const understudyStatus = (run: LabRunState): { text: string; warn: boolean } | null => {
  const at = run.weapons.indexOf('understudy');
  if (at < 0) return null;
  const nameOf = (id?: string) => (id ? LAB_WEAPON_MAP.get(id)?.name ?? id : null);
  const left = nameOf(run.weapons[at - 1]);
  const branch = getLabWeaponEvoBranch(run, 'understudy');
  const right = branch === 'A' ? nameOf(run.weapons[at + 1]) : null;
  if (left && right) return { text: `⇄ COPIES ${left} + ${right}`, warn: false };
  if (left && branch === 'B') return { text: `← FIRES ${left} ×3`, warn: false };
  if (left) return { text: `← COPIES ${left}`, warn: false };
  if (right) return { text: `→ COPIES ${right}`, warn: false };
  return { text: '⚠ MOVE RIGHT TO COPY A WEAPON', warn: true };
};

export const summarizeLabBuild = (
  run: LabRunState,
  fight?: LabFightState | null
): LabBuildSummary => {
  const stats = computeLabLiveStats(run, fight ?? null);
  const rarityCounts: Record<LabRarity, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };

  const weapons: { id: string; def: LabWeaponDef; evolved: boolean; branch?: 'A' | 'B' }[] = [];
  for (const wid of run.weapons) {
    const def = LAB_WEAPON_MAP.get(wid);
    if (!def) continue;
    const branch = getLabWeaponEvoBranch(run, wid) ?? undefined;
    weapons.push({ id: wid, def, evolved: Boolean(branch), ...(branch ? { branch } : {}) });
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
