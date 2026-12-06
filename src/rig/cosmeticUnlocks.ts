/**
 * Canonical Wardrobe Asset Distribution & Unlock Catalog for NShapes.
 *
 * Every wearable cosmetic (58 across 6 slots), swappable eye style (10), and
 * emote (8) is 100% free to earn through gameplay — never paywalled:
 *   - 10 Starter Wardrobe items (1 per wearable slot + 2 eyes + 2 emotes) are
 *     unlocked from Day 1 so Style Store and "Surprise Me!" are immediately fun.
 *   - Levels 1-1 through 1-5 each award a paired choice of TWO cosmetics from the
 *     SAME apparel slot inspired directly by that level's enemy!
 *   - The remaining 56 assets are distributed thematically across Adventure Mode
 *     levels & bosses (Worlds 1–5 + Side Paths), Adventure Bounties, Starfall
 *     Summit climbs / bosses / Ascensions / Daily runs, and Free Play milestones.
 *
 * Single source of truth: Adventure `levels.ts`, `rewards.ts`, `progress.ts`, `SpireMode.tsx`,
 * `FreePlayMode.tsx`, `StyleStoreModal.tsx`, and `WardrobeUnlockView.tsx` all
 * derive drop triggers and lock hints directly from this file so hints can never
 * drift from actual gameplay rewards.
 */
import type { IconName } from '@/components/Icon';
import { COSMETICS, COSMETICS_BY_ID } from './cosmetics';
import { EYE_STYLES, EYE_STYLES_BY_ID } from './emotions';
import { EMOTES, getEmoteById } from './emotes';
import type {
  CosmeticItemDef,
  CosmeticSlot,
  EmoteDef,
  EyeStyleDef,
  EyeStyleId,
} from './types';

export type WardrobeAssetKind = 'cosmetic' | 'eye' | 'emote';

/** Canonical string key identifying any unlockable wardrobe asset. */
export type WardrobeAssetKey = `cosmetic:${string}` | `eye:${EyeStyleId}` | `emote:${string}`;

export const cosmeticAssetKey = (cosmeticId: string): WardrobeAssetKey =>
  `cosmetic:${cosmeticId}`;
export const eyeAssetKey = (eyeStyleId: EyeStyleId): WardrobeAssetKey =>
  `eye:${eyeStyleId}`;
export const emoteAssetKey = (emoteId: string): WardrobeAssetKey =>
  `emote:${emoteId}`;

export interface ParsedWardrobeAssetKey {
  kind: WardrobeAssetKind;
  id: string;
}

export function parseWardrobeAssetKey(key: string): ParsedWardrobeAssetKey | null {
  const colon = key.indexOf(':');
  if (colon <= 0) return null;
  const kind = key.slice(0, colon);
  const id = key.slice(colon + 1);
  if (!id) return null;
  if (kind === 'cosmetic' && COSMETICS_BY_ID[id]) {
    return { kind: 'cosmetic', id };
  }
  if (kind === 'eye' && EYE_STYLES_BY_ID[id as EyeStyleId]) {
    return { kind: 'eye', id };
  }
  if (kind === 'emote' && getEmoteById(id)) {
    return { kind: 'emote', id };
  }
  return null;
}

export function isValidWardrobeAssetKey(key: unknown): key is WardrobeAssetKey {
  return typeof key === 'string' && parseWardrobeAssetKey(key) !== null;
}

/** Where a wardrobe asset is earned across the game. */
export type WardrobeUnlockSource =
  | { kind: 'starter' }
  | { kind: 'adventure_star'; levelId: string; levelName: string; star: 1 | 2 | 3; isBoss?: boolean }
  | { kind: 'adventure_bounty_count'; count: number }
  | { kind: 'spire_act1_boss' }
  | { kind: 'spire_victory' }
  | { kind: 'spire_ascension'; minAscension: number }
  | { kind: 'spire_daily' }
  | { kind: 'freeplay_sets'; sets: number }
  | { kind: 'freeplay_daily_or_sets'; sets: number };

export interface WardrobeUnlockRule {
  key: WardrobeAssetKey;
  source: WardrobeUnlockSource;
}

/**
 * 10 Starter Wardrobe assets unlocked immediately from Day 1 (1 per wearable
 * slot + 2 eye styles + 2 emotes) so Style Store & Surprise Me! work right away.
 */
export const STARTER_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  'cosmetic:propeller_beanie',
  'cosmetic:cool_shades',
  'cosmetic:star_bandana',
  'cosmetic:explorer_vest',
  'cosmetic:hero_cape',
  'cosmetic:foam_finger',
  'eye:happy_arcs',
  'eye:spiral_swirl',
  'emote:victory_boogie',
  'emote:bouncy_vibe',
];

export const STARTER_WARDROBE_ASSET_SET: ReadonlySet<string> = new Set(STARTER_WARDROBE_ASSET_KEYS);

export interface EarlyCampaignCosmeticPair {
  levelId: '1-1' | '1-2' | '1-3' | '1-4' | '1-5';
  levelName: string;
  enemyName: string;
  slot: CosmeticSlot;
  cosmeticIds: readonly [string, string];
  assetKeys: readonly [WardrobeAssetKey, WardrobeAssetKey];
}

/**
 * Levels 1-1 through 1-5 paired enemy-inspired outfit choices.
 * Each level grants TWO cosmetics from the SAME apparel slot inspired by that level's enemy,
 * automatically merged into star-1 rewards via `cosmeticsForAdventureStar(levelId, 1)`.
 */
export const EARLY_CAMPAIGN_COSMETIC_PAIRS: readonly EarlyCampaignCosmeticPair[] = [
  {
    levelId: '1-1',
    levelName: 'First Light',
    enemyName: 'Dozy Bunny',
    slot: 'hat',
    cosmeticIds: ['bunny_ears_headband', 'sleepy_nightcap'],
    assetKeys: ['cosmetic:bunny_ears_headband', 'cosmetic:sleepy_nightcap'],
  },
  {
    levelId: '1-2',
    levelName: 'Red Clover',
    enemyName: 'Prickle',
    slot: 'neck',
    cosmeticIds: ['clover_leaf_collar', 'prickle_quill_scarf'],
    assetKeys: ['cosmetic:clover_leaf_collar', 'cosmetic:prickle_quill_scarf'],
  },
  {
    levelId: '1-3',
    levelName: 'All Kinds',
    enemyName: 'Clover Frog',
    slot: 'cape',
    cosmeticIds: ['lily_pad_cloak', 'pond_frog_pack'],
    assetKeys: ['cosmetic:lily_pad_cloak', 'cosmetic:pond_frog_pack'],
  },
  {
    levelId: '1-4',
    levelName: 'Boom Practice',
    enemyName: 'Sunny Gecko',
    slot: 'eyewear',
    cosmeticIds: ['sunbeam_shades', 'gecko_goggles'],
    assetKeys: ['cosmetic:sunbeam_shades', 'cosmetic:gecko_goggles'],
  },
  {
    levelId: '1-5',
    levelName: 'Counting Acorns',
    enemyName: 'Nutkin',
    slot: 'outfit',
    cosmeticIds: ['acorn_forager_vest', 'cozy_hoodie'],
    assetKeys: ['cosmetic:acorn_forager_vest', 'cosmetic:cozy_hoodie'],
  },
];

/**
 * Complete unlock distribution for the remaining 66 wardrobe assets across
 * Adventure Mode (54 level/boss drops + 1 bounty milestone), Starfall Summit (8),
 * and Free Play (3).
 */
export const WARDROBE_UNLOCK_RULES: readonly WardrobeUnlockRule[] = [
  // ── World 1: Sunny Meadow (1-1..1-5 each grant a 2-item enemy-inspired same-slot pair on ★1!) ──
  // 1-1 First Light (Dozy Bunny) — Hat pair
  { key: 'cosmetic:bunny_ears_headband', source: { kind: 'adventure_star', levelId: '1-1', levelName: 'First Light', star: 1 } },
  { key: 'cosmetic:sleepy_nightcap', source: { kind: 'adventure_star', levelId: '1-1', levelName: 'First Light', star: 1 } },
  // 1-2 Red Clover (Prickle) — Neckwear pair + Cozy Dots ★★★
  { key: 'cosmetic:clover_leaf_collar', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 1 } },
  { key: 'cosmetic:prickle_quill_scarf', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 1 } },
  { key: 'eye:cozy_dots', source: { kind: 'adventure_star', levelId: '1-2', levelName: 'Red Clover', star: 3 } },
  // 1-3 All Kinds (Clover Frog) — Cape/Back pair + Lollipop ★★★
  { key: 'cosmetic:lily_pad_cloak', source: { kind: 'adventure_star', levelId: '1-3', levelName: 'All Kinds', star: 1 } },
  { key: 'cosmetic:pond_frog_pack', source: { kind: 'adventure_star', levelId: '1-3', levelName: 'All Kinds', star: 1 } },
  { key: 'cosmetic:lollipop', source: { kind: 'adventure_star', levelId: '1-3', levelName: 'All Kinds', star: 3 } },
  // 1-4 Boom Practice (Sunny Gecko) — Eyewear pair + Party Cone ★★★
  { key: 'cosmetic:sunbeam_shades', source: { kind: 'adventure_star', levelId: '1-4', levelName: 'Boom Practice', star: 1 } },
  { key: 'cosmetic:gecko_goggles', source: { kind: 'adventure_star', levelId: '1-4', levelName: 'Boom Practice', star: 1 } },
  { key: 'cosmetic:party_cone', source: { kind: 'adventure_star', levelId: '1-4', levelName: 'Boom Practice', star: 3 } },
  // 1-5 Counting Acorns (Nutkin) — Outfit pair + Ribbed Knit Beanie ★★★
  { key: 'cosmetic:acorn_forager_vest', source: { kind: 'adventure_star', levelId: '1-5', levelName: 'Counting Acorns', star: 1 } },
  { key: 'cosmetic:cozy_hoodie', source: { kind: 'adventure_star', levelId: '1-5', levelName: 'Counting Acorns', star: 1 } },
  { key: 'cosmetic:ribbed_knit_beanie', source: { kind: 'adventure_star', levelId: '1-5', levelName: 'Counting Acorns', star: 3 } },
  { key: 'cosmetic:explorer_neckerchief', source: { kind: 'adventure_star', levelId: '1-5F', levelName: 'Fox Den', star: 1 } },
  { key: 'cosmetic:sprout_leaf', source: { kind: 'adventure_star', levelId: '1-6', levelName: 'Rainbow Hunt', star: 1 } },
  { key: 'eye:star_eyes', source: { kind: 'adventure_star', levelId: '1-7', levelName: 'Star Power', star: 3 } },
  { key: 'cosmetic:perched_tangerine', source: { kind: 'adventure_star', levelId: '1-8', levelName: 'Shiny Loot', star: 1 } },
  { key: 'cosmetic:knight_tunic', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 1, isBoss: true } },
  { key: 'emote:hero_bow', source: { kind: 'adventure_star', levelId: '1-10', levelName: 'Shell Shock', star: 3, isBoss: true } },

  // ── World 2: Whispering Woods (9 assets) ──
  { key: 'cosmetic:explorer_cap', source: { kind: 'adventure_star', levelId: '2-1', levelName: 'Ticking Clock', star: 3 } },
  { key: 'cosmetic:frog_bucket_hat', source: { kind: 'adventure_star', levelId: '2-3', levelName: 'Tangled Thicket', star: 3 } },
  { key: 'cosmetic:scholar_glasses', source: { kind: 'adventure_star', levelId: '2-4', levelName: 'A Little Help', star: 3 } },
  { key: 'cosmetic:red_bell_collar', source: { kind: 'adventure_star', levelId: '2-5', levelName: 'Power Up', star: 2 } },
  { key: 'cosmetic:rubber_duck_perch', source: { kind: 'adventure_star', levelId: '2-6', levelName: 'Junk Drawer', star: 3 } },
  { key: 'eye:sleepy_lids', source: { kind: 'adventure_star', levelId: '2-8', levelName: 'Near Miss', star: 3 } },
  { key: 'cosmetic:rainbow_sweater', source: { kind: 'adventure_star', levelId: '2-9', levelName: 'Prism Rush', star: 2 } },
  { key: 'cosmetic:fairy_wings', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 1, isBoss: true } },
  { key: 'emote:happy_zoomies_spin', source: { kind: 'adventure_star', levelId: '2-10', levelName: 'The Web', star: 3, isBoss: true } },

  // ── World 3: Amber Canyon (9 assets) ──
  { key: 'cosmetic:cowboy_hat', source: { kind: 'adventure_star', levelId: '3-2', levelName: 'Sabotage!', star: 3 } },
  { key: 'cosmetic:chef_toque', source: { kind: 'adventure_star', levelId: '3-4', levelName: 'Market Day', star: 3 } },
  { key: 'cosmetic:pirate_vest', source: { kind: 'adventure_star', levelId: '3-5', levelName: 'Dam Breaker', star: 2 } },
  { key: 'cosmetic:rubber_chicken', source: { kind: 'adventure_star', levelId: '3-5P', levelName: "Axolotl's Lagoon", star: 1 } },
  { key: 'cosmetic:tiny_green_fedora', source: { kind: 'adventure_star', levelId: '3-6', levelName: "Fortune's Wheel", star: 1 } },
  { key: 'cosmetic:dapper_bowtie', source: { kind: 'adventure_star', levelId: '3-6', levelName: "Fortune's Wheel", star: 2 } },
  { key: 'cosmetic:heart_glasses', source: { kind: 'adventure_star', levelId: '3-8', levelName: 'Color Me Gone', star: 3 } },
  { key: 'cosmetic:viking_helm', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 1, isBoss: true } },
  { key: 'emote:muscle_flex', source: { kind: 'adventure_star', levelId: '3-10', levelName: 'Stampede', star: 3, isBoss: true } },

  // ── World 4: Frost Peaks (9 assets — Dragon's Roost 1★ grants Wizard Hat + Robe together!) ──
  { key: 'cosmetic:striped_fringe_scarf', source: { kind: 'adventure_star', levelId: '4-3', levelName: 'Circling', star: 3 } },
  { key: 'cosmetic:chunky_knit_muffler', source: { kind: 'adventure_star', levelId: '4-5', levelName: 'Cold Justice', star: 3 } },
  { key: 'cosmetic:cozy_scarf_tails', source: { kind: 'adventure_star', levelId: '4-7', levelName: 'Wild Goose Chase', star: 3 } },
  { key: 'cosmetic:monocle', source: { kind: 'adventure_star', levelId: '4-7E', levelName: "Hoarder's Den", star: 1 } },
  { key: 'eye:chill_lines', source: { kind: 'adventure_star', levelId: '4-8', levelName: 'Polar Night', star: 3 } },
  { key: 'cosmetic:ninja_gi', source: { kind: 'adventure_star', levelId: '4-10', levelName: 'Fang Gully', star: 3 } },
  { key: 'cosmetic:wizard_hat', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 1, isBoss: true } },
  { key: 'cosmetic:wizard_robe', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 1, isBoss: true } },
  { key: 'cosmetic:magic_wand', source: { kind: 'adventure_star', levelId: '4-11', levelName: "Dragon's Roost", star: 3, isBoss: true } },

  // ── World 5: Starfall Summit Campaign (7 assets — 5-5 finale grants Royal Crown + Angel Wings together!) ──
  { key: 'cosmetic:starburst_shades', source: { kind: 'adventure_star', levelId: '5-1', levelName: 'Drowned Gear', star: 3 } },
  { key: 'cosmetic:astronaut_suit', source: { kind: 'adventure_star', levelId: '5-2', levelName: 'The Devourer', star: 3 } },
  { key: 'cosmetic:jet_pack', source: { kind: 'adventure_star', levelId: '5-3', levelName: 'Last Light', star: 3 } },
  { key: 'eye:diamond_gleam', source: { kind: 'adventure_star', levelId: '5-4', levelName: 'Needle Ridge', star: 3 } },
  { key: 'cosmetic:royal_crown', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 1, isBoss: true } },
  { key: 'cosmetic:angel_wings', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 1, isBoss: true } },
  { key: 'cosmetic:golden_halo', source: { kind: 'adventure_star', levelId: '5-5', levelName: 'Starfall', star: 3, isBoss: true } },

  // ── Adventure Bounties Milestone (1 asset) ──
  { key: 'eye:plus_cross', source: { kind: 'adventure_bounty_count', count: 1 } },

  // ── Starfall Summit Roguelike Milestones (8 assets) ──
  { key: 'cosmetic:star_backpack', source: { kind: 'spire_act1_boss' } },
  { key: 'eye:target_rings', source: { kind: 'spire_act1_boss' } },
  { key: 'cosmetic:champion_trophy', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:tiny_top_hat', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:dapper_tuxedo', source: { kind: 'spire_victory' } },
  { key: 'cosmetic:cyber_visor', source: { kind: 'spire_ascension', minAscension: 1 } },
  { key: 'emote:counter_stance', source: { kind: 'spire_ascension', minAscension: 1 } },
  { key: 'emote:cool_shades_flex', source: { kind: 'spire_daily' } },

  // ── Free Play Milestones (3 assets) ──
  { key: 'eye:googly_wide', source: { kind: 'freeplay_sets', sets: 10 } },
  { key: 'emote:dramatic_oops', source: { kind: 'freeplay_sets', sets: 10 } },
  { key: 'cosmetic:pixel_shades', source: { kind: 'freeplay_daily_or_sets', sets: 25 } },
];

/** Every wardrobe asset key in the entire catalog (58 cosmetics + 10 eyes + 8 emotes = 76). */
export const ALL_WARDROBE_ASSET_KEYS: readonly WardrobeAssetKey[] = [
  ...COSMETICS.map(c => cosmeticAssetKey(c.id)),
  ...EYE_STYLES.map(e => eyeAssetKey(e.id)),
  ...EMOTES.map(e => emoteAssetKey(e.id)),
];

const SOURCE_BY_KEY = new Map<WardrobeAssetKey, WardrobeUnlockSource>();
for (const key of STARTER_WARDROBE_ASSET_KEYS) {
  SOURCE_BY_KEY.set(key, { kind: 'starter' });
}
for (const rule of WARDROBE_UNLOCK_RULES) {
  SOURCE_BY_KEY.set(rule.key, rule.source);
}

const ADVENTURE_STAR_DROPS = new Map<string, WardrobeAssetKey[]>();
for (const rule of WARDROBE_UNLOCK_RULES) {
  if (rule.source.kind === 'adventure_star') {
    const k = `${rule.source.levelId}:${rule.source.star}`;
    const list = ADVENTURE_STAR_DROPS.get(k);
    if (list) list.push(rule.key);
    else ADVENTURE_STAR_DROPS.set(k, [rule.key]);
  }
}

/** Wardrobe asset keys awarded by earning `star` on Adventure `levelId`. */
export function cosmeticsForAdventureStar(levelId: string, star: 1 | 2 | 3): readonly WardrobeAssetKey[] {
  return ADVENTURE_STAR_DROPS.get(`${levelId}:${star}`) ?? [];
}

/** Wardrobe asset keys earned once a player has completed at least `completedCount` Adventure Bounties. */
export function cosmeticsForBountyMilestone(completedCount: number): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  for (const rule of WARDROBE_UNLOCK_RULES) {
    if (rule.source.kind === 'adventure_bounty_count' && completedCount >= rule.source.count) {
      out.push(rule.key);
    }
  }
  return out;
}

export interface SpireUnlockProgressInput {
  /** True when the player just defeated Act 1 Boss OR has reached Act 2+ / bestFloor >= 6 */
  clearedAct1Boss?: boolean;
  /** True when the player won a Summit climb (or has meta.victories >= 1) */
  wonClimb?: boolean;
  /** Highest Ascension cleared (>= 1 unlocks Ascension 1+ cosmetics; -1 if none) */
  highestAscensionCleared?: number;
  /** True when the player has completed a Daily Summit climb */
  completedDaily?: boolean;
}

/** Evaluate all Starfall Summit wardrobe assets earned for the given progress state. */
export function evaluateSpireWardrobeUnlocks(input: SpireUnlockProgressInput): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  const clearedAct1 = Boolean(input.clearedAct1Boss || input.wonClimb);
  const wonClimb = Boolean(input.wonClimb);
  const asc = input.highestAscensionCleared ?? -1;
  const daily = Boolean(input.completedDaily);

  for (const rule of WARDROBE_UNLOCK_RULES) {
    const s = rule.source;
    if (s.kind === 'spire_act1_boss' && clearedAct1) out.push(rule.key);
    else if (s.kind === 'spire_victory' && wonClimb) out.push(rule.key);
    else if (s.kind === 'spire_ascension' && asc >= s.minAscension) out.push(rule.key);
    else if (s.kind === 'spire_daily' && daily) out.push(rule.key);
  }
  return out;
}

export interface FreePlayUnlockProgressInput {
  /** Sets matched in the current session or best recorded Free Play Sets */
  setsMatched?: number;
  /** True when the player completed a Daily 3-Min Score Attack */
  completedDaily?: boolean;
}

/** Evaluate all Free Play wardrobe assets earned for the given progress state. */
export function evaluateFreePlayWardrobeUnlocks(input: FreePlayUnlockProgressInput): WardrobeAssetKey[] {
  const out: WardrobeAssetKey[] = [];
  const sets = input.setsMatched ?? 0;
  const daily = Boolean(input.completedDaily);

  for (const rule of WARDROBE_UNLOCK_RULES) {
    const s = rule.source;
    if (s.kind === 'freeplay_sets' && sets >= s.sets) out.push(rule.key);
    else if (s.kind === 'freeplay_daily_or_sets' && (daily || sets >= s.sets)) out.push(rule.key);
  }
  return out;
}

/** Look up the canonical unlock source for any wardrobe asset key. */
export function getWardrobeUnlockSource(key: WardrobeAssetKey): WardrobeUnlockSource {
  return SOURCE_BY_KEY.get(key) ?? { kind: 'starter' };
}

/** Short pill label for locked cards inside Style Store (fits narrow 320px/375px cards cleanly). */
export function formatWardrobeUnlockShortHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter':
      return 'FREE';
    case 'adventure_star':
      return source.isBoss && source.star === 1
        ? `${source.levelId} Boss`
        : `${source.levelId} ${'★'.repeat(source.star)}`;
    case 'adventure_bounty_count':
      return source.count === 1 ? '1 Bounty' : `${source.count} Bounties`;
    case 'spire_act1_boss':
      return 'Summit Act 1';
    case 'spire_victory':
      return 'Summit Win';
    case 'spire_ascension':
      return `Summit Asc ${source.minAscension}+`;
    case 'spire_daily':
      return 'Daily Summit';
    case 'freeplay_sets':
      return `Free Play ${source.sets}`;
    case 'freeplay_daily_or_sets':
      return 'Free Play Daily';
  }
}

/** Full plain-English unlock hint shown in Style Store captions & reward explainers. */
export function formatWardrobeUnlockHint(source: WardrobeUnlockSource): string {
  switch (source.kind) {
    case 'starter':
      return 'Starter Wardrobe — unlocked from the start!';
    case 'adventure_star':
      return source.isBoss && source.star === 1
        ? `Defeat Boss ${source.levelId} ${source.levelName} in Adventure`
        : `Earn ${'★'.repeat(source.star)} on ${source.levelId} ${source.levelName} in Adventure`;
    case 'adventure_bounty_count':
      return source.count === 1
        ? 'Complete your first Bounty in Adventure Mode'
        : `Complete ${source.count} Bounties in Adventure Mode`;
    case 'spire_act1_boss':
      return 'Defeat the Act 1 Boss in Starfall Summit';
    case 'spire_victory':
      return 'Win a Starfall Summit climb';
    case 'spire_ascension':
      return `Clear Starfall Summit Ascension ${source.minAscension}+`;
    case 'spire_daily':
      return 'Complete a Daily Climb in Starfall Summit';
    case 'freeplay_sets':
      return `Make ${source.sets} Matches in Free Play`;
    case 'freeplay_daily_or_sets':
      return `Finish a Free Play Daily or make ${source.sets} Matches`;
  }
}

const SLOT_LABEL: Readonly<Record<CosmeticSlot, string>> = {
  hat: 'Hat',
  eyewear: 'Shades',
  neck: 'Neckwear',
  outfit: 'Outfit',
  cape: 'Cape',
  prop: 'Prop',
};

const SLOT_ICON: Readonly<Record<CosmeticSlot, IconName>> = {
  hat: 'delapouite/jester-hat',
  eyewear: 'lorc/spectacles',
  neck: 'lorc/gem-pendant',
  outfit: 'lorc/angel-outfit',
  cape: 'lorc/angel-wings',
  prop: 'lorc/crystal-wand',
};

export interface WardrobeAssetDisplay {
  key: WardrobeAssetKey;
  kind: WardrobeAssetKind;
  id: string;
  name: string;
  tagline: string;
  categoryLabel: string;
  icon: IconName;
  source: WardrobeUnlockSource;
  shortHint: string;
  fullHint: string;
  slot?: CosmeticSlot;
  cosmetic?: CosmeticItemDef;
  eyeStyle?: EyeStyleDef;
  emote?: EmoteDef;
}

/** Resolve rich UI display metadata for any wardrobe asset key. */
export function describeWardrobeAsset(key: WardrobeAssetKey): WardrobeAssetDisplay | null {
  const parsed = parseWardrobeAssetKey(key);
  if (!parsed) return null;
  const source = getWardrobeUnlockSource(key);
  const shortHint = formatWardrobeUnlockShortHint(source);
  const fullHint = formatWardrobeUnlockHint(source);

  if (parsed.kind === 'cosmetic') {
    const item = COSMETICS_BY_ID[parsed.id];
    if (!item) return null;
    return {
      key,
      kind: 'cosmetic',
      id: item.id,
      name: item.name,
      tagline: item.tagline,
      categoryLabel: SLOT_LABEL[item.slot],
      icon: SLOT_ICON[item.slot],
      source,
      shortHint,
      fullHint,
      slot: item.slot,
      cosmetic: item,
    };
  }

  if (parsed.kind === 'eye') {
    const eye = EYE_STYLES_BY_ID[parsed.id as EyeStyleId];
    if (!eye) return null;
    return {
      key,
      kind: 'eye',
      id: eye.id,
      name: eye.name,
      tagline: eye.tagline,
      categoryLabel: 'Eye Style',
      icon: eye.icon,
      source,
      shortHint,
      fullHint,
      eyeStyle: eye,
    };
  }

  const emote = getEmoteById(parsed.id);
  if (!emote) return null;
  return {
    key,
    kind: 'emote',
    id: emote.id,
    name: emote.name,
    tagline: emote.tagline,
    categoryLabel: 'Emote',
    icon: emote.icon,
    source,
    shortHint,
    fullHint,
    emote,
  };
}
