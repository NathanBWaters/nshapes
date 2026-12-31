/**
 * Build-aware Shop Auto Buy planner (`src/lab/autoBuy.ts`).
 *
 * Pure, deterministic, zero-RN heuristic used by the Shop's "Auto Buy" button.
 * Runs one decision per 500 ms beat against the live `LabRunState` so every buy,
 * Buy & Fuse, and Roll reacts to newly rolled offers, discounts, and free rolls.
 *
 * Core contract ("smart, never annoying, never actively harms gameplay"):
 *  - Never buys Crimson Dares, Blood-Shop Max-Heart deals, trap-adding relics
 *    (`tardigrade-shell`), extra-trait relics (`prism-veil`), or heart-draining rolls (`bone-dice`).
 *  - Never buys purist/channel-clashing items (`LAB_PRICES`, `pure-optics-rig`,
 *    `rainbow-focus`, `volt-purist`, `chameleon-crown`, etc.) that hurt the player's build.
 *  - Never buys dead payoff relics whose required generator/engine is absent.
 *  - Never shrinks the board unexpectedly or drains hearts into danger.
 *  - Skips off-build filler rather than blindly emptying the shelf, rolls only when
 *    enough coins remain afterward to actually buy something, and respects Plump Pig's reserve.
 */
import type { CharacterName } from '@/types';
import {
  findLabWeaponUnion,
  getLabFighterPassive,
  LAB_CRIMSON_DARE_MAP,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import { getDeckSummary } from './deckEngine';
import {
  canRollLabShop,
  getLabWeaponEvoBranch,
  hasLabWeapon,
  LAB_MAX_ACTIVE_LINKS,
  maxLabWeaponsFor,
  relicCount,
  targetLabBoardSize,
} from './engine';
import { canPayHearts, LAB_LANE_GIFTS, LAB_PRICES, type PricedLane } from './prices';
import { canBuyAndFuse, normalizeWeaponSlots } from './unions';
import type { LabAttrId, LabRunState, LabShopOffer } from './types';

/** Beat interval (ms) between consecutive Auto Buy actions so the player can read every buy & roll. */
export const AUTO_BUY_BEAT_MS = 500;
/** Hard safety cap per Auto Buy activation so nothing can ever loop indefinitely. */
export const AUTO_BUY_MAX_STEPS = 18;
/** Minimum quality/synergy score an item must reach to be bought instead of skipped/rolled past. */
export const AUTO_BUY_MIN_SCORE = 24;
/** Minimum coins kept after paying for a Roll so Auto Buy never wastes your last coins rolling into nothing. */
const MIN_POST_ROLL_COINS = 16;

export interface AutoBuySessionCtx {
  paidRollsUsed: number;
  stepsTaken: number;
  stage: 1 | 2 | 3;
}

export interface AutoBuyBuildIdentity {
  lane: LabAttrId;
  name: string;
  tag: string;
}

export type AutoBuyReasonKind =
  | 'free_gift'
  | 'locked_pickup'
  | 'buy_fuse_union'
  | 'buy_fuse_self'
  | 'signature'
  | 'coupon_first'
  | 'duplicator_mirror'
  | 'master_anvil'
  | 'lucky_bunny'
  | 'lane_multiplier'
  | 'loop_bridge'
  | 'union_setup'
  | 'duplicate_stack'
  | 'primary_weapon'
  | 'primary_relic'
  | 'universal_weapon'
  | 'tile_forge'
  | 'deck_craft'
  | 'survival_gem'
  | 'econ_gem'
  | 'power_gem'
  | 'roll_dodged_danger'
  | 'roll_free'
  | 'roll_paid';

export interface AutoBuyReasonMeta {
  reason: AutoBuyReasonKind;
  matchedLane?: LabAttrId;
  bridgeFrom?: LabAttrId;
  bridgeTo?: LabAttrId;
  partnerName?: string;
  unionName?: string;
  craftId?: string;
  dodgedItemName?: string;
  wasFreeRoll?: boolean;
  rollCost?: number;
}

export type AutoBuyAction =
  | { type: 'buy'; offerIndex: number; targetSlot?: number; score: number; meta: AutoBuyReasonMeta }
  | { type: 'buy_fuse'; offerIndex: number; partnerUid: string; totalCost: number; score: number; meta: AutoBuyReasonMeta }
  | { type: 'roll'; cost: number; wasFree: boolean; meta: AutoBuyReasonMeta };

export interface AutoBuyOfferScore {
  score: number;
  buyAndFuseUid: string | null;
  targetSlot?: number;
  rejectReason?: string;
  meta?: AutoBuyReasonMeta;
}

// ─── Static Guard Sets & Hero Primary Lanes ──────────────────────────────────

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

/** Relics that are always skipped by Auto Buy because they inject traps, extra traits, hurt damage/foes, or drain HP on rolls. */
const ALWAYS_SKIP_RELIC_IDS: ReadonlySet<string> = new Set([
  'tardigrade-shell', // adds a Spike trap card to the deck
  'prism-veil', // adds +1 extra trait on the next floor
  'bone-dice', // costs 1 heart on every Shop Roll
  'glass-furnace', // −3 Max Hearts glass-cannon gamble
  'executioners-crown', // −4 Max Hearts glass-cannon gamble
  'midas-debt', // −20% damage hurts casual clears
  'dread-banner', // +10% foe HP hurts casual clears
  'clarity-lens', // −20% damage every Set
]);

/** Real primary Blast generators (excludes pure passive % boosters like Prism Compass). */
const REAL_BLAST_SOURCES: ReadonlySet<string> = new Set([
  'blast-powder', 'proximity-mine', 'trash-compactor',
  'holo-fuse', 'crit-shrapnel', 'marked-column', 'pinball-bombs', 'tar-detonator', 'sticky-shrapnel', 'overheal-cannon',
]);

/** Real Marks generators (excludes Chests which don't count as Marked cards for Mark payoffs). */
const REAL_MARKS_SOURCES: ReadonlySet<string> = new Set([
  'magnet', 'crossbow-sight', 'mark-spread',
]);

/** Exact Max-Heart loss applied on purchase (`engine.ts:applyLabItemHeartDelta`). */
const RELIC_HEART_COST: Readonly<Record<string, number>> = {
  'glass-furnace': 3,
  'executioners-crown': 4,
  'jackpot-crown': 2,
  'loaded-dice': 1,
  'devils-bargain': 1,
  'glass-lance': 1,
  'harvest-scythe': 1,
  'clean-floor': 1,
};

const HARD_DEP_ATTRS: ReadonlySet<LabAttrId> = new Set([
  'links', 'ricochet', 'bolts', 'fire', 'blast', 'laser', 'echo', 'shields', 'marks', 'clones', 'holo',
]);

const SELF_ENABLING_RELICS: ReadonlySet<string> = new Set([
  'copper-coil', 'prism-shard', 'bouncer-pin', 'shield-mint', 'sharp-whetstone', 'medic-pouch',
  'speed-sparks', 'cramped-dynamite', 'tardigrade-shell', 'glass-lance', 'heart-siphon',
  'static-mint', 'arc-conductor', 'tar-detonator', 'bulwark-bash', 'aegis-nova', 'blood-pact',
  'hot-spot', 'tempo-engine', 'gilded-deck', 'pure-optics-rig', 'chroma-supernova',
  'jackpot-crown', 'thunderhead',
]);

const STICKY_PAYOFF_RELICS: ReadonlySet<string> = new Set([
  'sticky-shrapnel', 'amber-hammer', 'double-dip-sap', 'candy-cannon', 'confetti-nova',
]);

const MARKS_PAYOFF_RELICS: ReadonlySet<string> = new Set([
  'mark-spread', 'bounty-mint', 'marked-column', 'target-surge', 'mark-dominion', 'chain-bounty', 'lightning-rod',
]);

const ORCHARD_GENERATOR_WEAPONS: ReadonlySet<string> = new Set([
  'greedy-chest', 'golden-goose', 'bonsai-sapling',
]);

const ORCHARD_GENERATOR_RELICS: ReadonlySet<string> = new Set([
  'piggy-nest', 'prism-chrysalis',
]);

const HEALER_RELICS: ReadonlySet<string> = new Set([
  'heart-siphon', 'link-mender', 'medic-pouch',
]);

const BOARD_SHRINK_DELTA: Readonly<Record<string, number>> = {
  'weapon:trash-compactor': 3,
  'relic:cramped-dynamite': 3,
  'relic:unique-snowball': 2,
};

const BUILD_LANE_COPY: Readonly<Record<LabAttrId, { name: string; tag: string }>> = {
  laser: { name: 'Laser', tag: 'Laser build' },
  fire: { name: 'Fire', tag: 'Fire build' },
  blast: { name: 'Blast', tag: 'Blast build' },
  rainbow: { name: 'Rainbow', tag: 'Rainbow build' },
  ricochet: { name: 'Bounce', tag: 'Bounce build' },
  echo: { name: 'Echo', tag: 'Echo build' },
  bolts: { name: 'Bolts', tag: 'Bolts build' },
  links: { name: 'Links', tag: 'Links build' },
  marks: { name: 'Marks', tag: 'Marks build' },
  crit: { name: 'Crit', tag: 'Crit build' },
  slot_power: { name: 'Spot-Power', tag: 'Spot build' },
  holo: { name: 'Holo', tag: 'Holo build' },
  clones: { name: 'Clone', tag: 'Clone build' },
  shields: { name: 'Shield', tag: 'Shield build' },
  streak: { name: 'Speed', tag: 'Speed build' },
  coins: { name: 'Vault', tag: 'Vault build' },
  luck: { name: 'Lucky', tag: 'Lucky build' },
  vitality: { name: 'Heart', tag: 'Heart build' },
  prism: { name: 'Variety', tag: 'Variety build' },
  board: { name: 'Big-Board', tag: 'Board build' },
};

const DANGER_REJECT_REASONS: ReadonlySet<string> = new Set([
  'dare',
  'unsafe_relic',
  'price_clash',
  'purist_clash',
  'heart_unsafe',
  'destroys_rainbow',
  'board_shrink',
  'half_dmg_wild',
]);

const offerDisplayName = (offer: LabShopOffer): string => {
  if (offer.kind === 'weapon') return LAB_WEAPON_MAP.get(offer.itemId)?.name ?? 'that card';
  if (offer.kind === 'craft') return LAB_SHOP_CRAFT_MAP.get(offer.itemId)?.name ?? 'that craft';
  if (offer.kind === 'dare') return LAB_CRIMSON_DARE_MAP.get(offer.itemId)?.name ?? 'a risky dare';
  return LAB_RELIC_MAP.get(offer.itemId)?.name ?? 'that item';
};

const UTILITY_LANES: ReadonlySet<LabAttrId> = new Set(['coins', 'luck', 'vitality']);

/**
 * Summarizes the player's active build identity (dominant lane + friendly label)
 * so the Auto Buy ledger can speak directly to what the build is doing.
 */
export const getAutoBuyBuildIdentity = (run: LabRunState): AutoBuyBuildIdentity => {
  const passive = getLabFighterPassive(run.fighter);
  const heroLanes = HERO_PRIMARY_LANES[run.fighter] ?? passive.synergies;
  const heroLaneSet = new Set<LabAttrId>(heroLanes);
  const weights = new Map<LabAttrId, number>();
  const addWeight = (lane: LabAttrId, w: number) => {
    if (lane === 'board') return;
    if (UTILITY_LANES.has(lane) && !heroLaneSet.has(lane)) return;
    weights.set(lane, (weights.get(lane) ?? 0) + w);
  };

  heroLanes.forEach((lane, idx) => addWeight(lane, idx === 0 ? 3.5 : 1.3));

  const slots = normalizeWeaponSlots(run);
  for (const sl of slots) {
    const ids = sl.unionPartnerId && sl.unionPartnerId !== sl.id ? [sl.id, sl.unionPartnerId] : [sl.id];
    for (const wid of ids) {
      const w = LAB_WEAPON_MAP.get(wid);
      if (!w) continue;
      for (const a of w.produces) addWeight(a, 1.3);
    }
  }

  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) continue;
    for (const a of r.to) addWeight(a, 0.85);
    for (const a of r.from) addWeight(a, 0.6);
  }

  let bestLane: LabAttrId = heroLanes.find(l => l !== 'board') ?? 'blast';
  let bestScore = -1;
  for (const [lane, weight] of weights.entries()) {
    if (weight > bestScore) {
      bestScore = weight;
      bestLane = lane;
    }
  }
  const copy = BUILD_LANE_COPY[bestLane] ?? { name: 'Power', tag: 'Power build' };
  return { lane: bestLane, name: copy.name, tag: copy.tag };
};

// ─── Build Profile Inspection ────────────────────────────────────────────────

interface AutoBuyBuildProfile {
  primaryLanes: Set<LabAttrId>;
  produced: Set<LabAttrId>;
  consumed: Set<LabAttrId>;
  laneCardCount: Partial<Record<PricedLane, number>>;
  hasLaser: boolean;
  hasBlast: boolean;
  hasFire: boolean;
  hasBounce: boolean;
  hasEcho: boolean;
  hasCrit: boolean;
  hasMarks: boolean;
  hasBolts: boolean;
  hasLinks: boolean;
  hasShields: boolean;
  hasSticky: boolean;
  hasGlass: boolean;
  hasSteel: boolean;
  hasOrchard: boolean;
  hasHealer: boolean;
  deckTrimmed: number;
  upgradedCards: number;
  boltShare: number;
  boardSize: number;
  ownedRelics: Set<string>;
}

const buildProfileFor = (run: LabRunState): AutoBuyBuildProfile => {
  const passive = getLabFighterPassive(run.fighter);
  const primaryLanes = new Set<LabAttrId>(HERO_PRIMARY_LANES[run.fighter] ?? passive.synergies);
  const produced = new Set<LabAttrId>(passive.synergies);
  const consumed = new Set<LabAttrId>(passive.synergies);
  const laneCardCount: Partial<Record<PricedLane, number>> = {};
  const bumpLane = (a: LabAttrId) => {
    if (a === 'laser' || a === 'blast' || a === 'fire' || a === 'ricochet' || a === 'echo') {
      laneCardCount[a] = (laneCardCount[a] ?? 0) + 1;
    }
  };
  for (const a of passive.synergies) bumpLane(a);

  const slots = normalizeWeaponSlots(run);
  const seenWeaponIds: string[] = [];
  for (const sl of slots) {
    seenWeaponIds.push(sl.id);
    if (sl.unionPartnerId && sl.unionPartnerId !== sl.id) seenWeaponIds.push(sl.unionPartnerId);
  }
  for (const wid of seenWeaponIds) {
    const w = LAB_WEAPON_MAP.get(wid);
    if (!w) continue;
    for (const a of w.produces) {
      produced.add(a);
      bumpLane(a);
    }
  }
  const ownedRelics = new Set(run.relics);
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) continue;
    for (const a of r.from) consumed.add(a);
    for (const a of r.to) {
      produced.add(a);
      bumpLane(a);
    }
  }

  const deckSum = run.deck && run.deck.length > 0 ? getDeckSummary(run.deck) : null;
  const deckTrimmed = deckSum ? Math.max(0, 81 - deckSum.totalCards) : 0;
  const boltShare = deckSum && deckSum.totalCards > 0 ? deckSum.byShape.squiggle / deckSum.totalCards : 0.33;
  const upgradedCards = deckSum
    ? deckSum.glassCount +
      deckSum.goldCount +
      deckSum.steelCount +
      deckSum.holoCount +
      deckSum.stickyCount +
      deckSum.singleWildCount +
      deckSum.retriggerCardCount +
      deckSum.totalPopOffStamps
    : 0;

  const hasSticky =
    hasLabWeapon(run, 'pinata') ||
    (hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'B') ||
    ownedRelics.has('tar-detonator') ||
    (deckSum?.stickyCount ?? 0) >= 3;
  const hasGlass = (deckSum?.glassCount ?? 0) > 0;
  const hasSteel = (deckSum?.steelCount ?? 0) >= 2;
  const hasOrchard =
    seenWeaponIds.some(w => ORCHARD_GENERATOR_WEAPONS.has(w)) ||
    run.relics.some(r => ORCHARD_GENERATOR_RELICS.has(r));
  const hasHealer =
    run.fighter === 'Axolotl' || run.relics.some(r => HEALER_RELICS.has(r));

  const hasRealBlast =
    primaryLanes.has('blast') ||
    seenWeaponIds.some(w => REAL_BLAST_SOURCES.has(w)) ||
    run.relics.some(r => REAL_BLAST_SOURCES.has(r));
  const hasRealMarks =
    primaryLanes.has('marks') ||
    seenWeaponIds.some(w => REAL_MARKS_SOURCES.has(w)) ||
    run.relics.some(r => REAL_MARKS_SOURCES.has(r)) ||
    Boolean(run.deck?.some(c => c.marked));

  return {
    primaryLanes,
    produced,
    consumed,
    laneCardCount,
    hasLaser: produced.has('laser') || primaryLanes.has('laser'),
    hasBlast: hasRealBlast,
    hasFire: produced.has('fire') || primaryLanes.has('fire'),
    hasBounce: produced.has('ricochet') || primaryLanes.has('ricochet'),
    hasEcho: produced.has('echo') || primaryLanes.has('echo'),
    hasCrit: produced.has('crit') || primaryLanes.has('crit') || run.fighter === 'March Hare' || run.fighter === 'Sleepy Sloth',
    hasMarks: hasRealMarks,
    hasBolts: produced.has('bolts') || primaryLanes.has('bolts') || hasLabWeapon(run, 'rally-horn') || hasLabWeapon(run, 'overvolt-coil'),
    hasLinks: produced.has('links') || primaryLanes.has('links') || (run.attrs.startingLinks ?? 0) >= 2,
    hasShields: produced.has('shields') || primaryLanes.has('shields') || hasLabWeapon(run, 'aegis-ward'),
    hasSticky,
    hasGlass,
    hasSteel,
    hasOrchard,
    hasHealer,
    deckTrimmed,
    upgradedCards,
    boltShare,
    boardSize: targetLabBoardSize(run),
    ownedRelics,
  };
};

// ─── Smart Board-Tile Slot Picker ────────────────────────────────────────────

/** Picks the strongest non-shrinking board slot for `Tile Anvil` or `Echo Well` without popping a modal. */
export const pickAutoBuyTileSlot = (run: LabRunState, stamp: 'power' | 'echo_well'): number | null => {
  const boardSize = targetLabBoardSize(run);
  if (boardSize <= 0) return null;
  // Inner sanctuary (rows 0–1) never shrinks even against Board Shrinker foes; center slot 4 is easiest to spot!
  const cairn = Math.min(run.cairnSlot ?? 4, boardSize - 1);
  const priority = run.fighter === 'Cairn Turtle'
    ? [cairn, 1, 3, 5, 0, 2]
    : [4, 1, 3, 5, 0, 2];

  if (stamp === 'echo_well') {
    for (const s of priority) {
      if (s >= 0 && s < boardSize && run.boardSlotStamps?.[s] !== 'echo_well') return s;
    }
    for (let s = 0; s < boardSize; s++) {
      if (run.boardSlotStamps?.[s] !== 'echo_well') return s;
    }
    return null;
  }

  if (run.fighter === 'Cairn Turtle') return cairn;
  // Stack power onto the highest-power inner-sanctuary tile (or center slot 4) so Living Mountain / Omega Anvil pop off!
  let bestSlot = Math.min(4, boardSize - 1);
  let bestPow = -1;
  for (const s of priority) {
    if (s < 0 || s >= boardSize) continue;
    const p = run.slotPower[s] ?? 0;
    if (p > bestPow) {
      bestPow = p;
      bestSlot = s;
    }
  }
  return bestSlot;
};

// ─── Reserve & Price Clash Helpers ───────────────────────────────────────────

/** Plump Pig keeps a coin reserve on Floors 2–5 for +damage & +10% Shop interest, then spends freely on Floor 6+. */
export const autoBuyCoinReserve = (run: LabRunState): number => {
  if (run.fighter !== 'Plump Pig' || run.floor >= 6) return 0;
  return Math.min(45, Math.max(25, Math.floor(run.coins * 0.32)));
};

const clashesWithBuildPrice = (run: LabRunState, profile: AutoBuyBuildProfile, ref: string): boolean => {
  const price = LAB_PRICES[ref];
  if (!price) return false;
  if (price.kind === 'lane') {
    if (price.lane === 'laser') return profile.hasLaser;
    if (price.lane === 'blast') return profile.hasBlast;
    if (price.lane === 'fire') return profile.hasFire;
    if (price.lane === 'ricochet') return profile.hasBounce;
    if (price.lane === 'echo') return profile.hasEcho;
  }
  if (price.kind === 'crit') {
    return profile.hasCrit;
  }
  if (price.kind === 'set') {
    if (price.when === 'rainbow') return run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow');
    if (price.when === 'rushed') return run.fighter === 'Sly Fox' || profile.primaryLanes.has('streak');
    if (price.when === 'slower') return run.fighter === 'Sleepy Sloth';
    if (price.when === 'made') return !profile.hasEcho && run.fighter !== 'Axolotl';
  }
  return false;
};

const isDeadRelic = (id: string, profile: AutoBuyBuildProfile): boolean => {
  const r = LAB_RELIC_MAP.get(id);
  if (!r) return true;
  if (STICKY_PAYOFF_RELICS.has(id) && !profile.hasSticky) return true;
  if (id === 'kintsugi-gold' && !profile.hasGlass) return true;
  if (id === 'smelt-hammer' && !(profile.hasSteel && profile.hasBlast)) return true;
  if ((id === 'miracle-fertilizer' || id === 'harvest-scythe') && !profile.hasOrchard) return true;
  if (id === 'overheal-cannon' && !profile.hasHealer) return true;
  if (MARKS_PAYOFF_RELICS.has(id) && !profile.hasMarks) return true;
  if (id === 'copper-coil' && !profile.hasBlast) return true;
  if (id === 'inferno-core' && !profile.hasFire) return true;
  if (id === 'bouncer-pin' && !profile.hasBounce) return true;
  if ((id === 'prism-shard' || id === 'optic-focus') && !profile.hasLaser) return true;
  if (id === 'high-tide' && !profile.hasEcho) return true;
  if (id === 'lightning-rod' && !profile.hasMarks) return true;
  if (id === 'ricochet-prism' && !profile.hasBounce) return true;
  if (id === 'unique-snowball' && !profile.hasBlast) return true;
  if (id === 'pressure-cooker' && profile.boardSize >= 12) return true;
  if (id === 'slim-deck-blade' && profile.deckTrimmed < 4) return true;
  if (r.from.length === 0 || SELF_ENABLING_RELICS.has(id)) return false;
  const hardFrom = r.from.filter(a => HARD_DEP_ATTRS.has(a));
  if (hardFrom.length === 0) return false;
  return !hardFrom.some(a => profile.produced.has(a));
};

// ─── Offer Scoring ───────────────────────────────────────────────────────────

const reject = (rejectReason: string): AutoBuyOfferScore => ({
  score: -Infinity,
  buyAndFuseUid: null,
  rejectReason,
});

/**
 * Scores a single Shop offer for the player's current build.
 * Returns `score: -Infinity` for any harmful, dead, clashing, or unbuyable offer.
 */
export const scoreAutoBuyOffer = (
  run: LabRunState,
  offer: LabShopOffer,
  opts: { stage?: 1 | 2 | 3; profile?: AutoBuyBuildProfile } = {}
): AutoBuyOfferScore => {
  if (offer.sold) return reject('sold');
  // Never auto-buy Crimson Dares (risky vows / traps)
  if (offer.kind === 'dare') return reject('dare');

  const stage = opts.stage ?? 2;
  const profile = opts.profile ?? buildProfileFor(run);
  const ref = `${offer.kind}:${offer.itemId}`;

  // Global price-clash guard (never cut your own primary/active damage lane in half!)
  if (clashesWithBuildPrice(run, profile, ref)) {
    return reject('price_clash');
  }

  // Board-shrinker guard: never shrink a casual player's board below 12 (or below 9 on Panda/compact builds)
  const shrink = BOARD_SHRINK_DELTA[ref] ?? 0;
  if (shrink > 0) {
    const minSafeBoard = run.fighter === 'Panda' || profile.ownedRelics.has('pressure-cooker') ? 9 : 12;
    if (profile.boardSize - shrink < minSafeBoard) {
      return reject('board_shrink');
    }
  }

  const isFreeGift = Boolean(offer.gift || offer.price === 0);
  let score = (offer.rarity - 1) * 7;
  if (isFreeGift) score += 24;
  if (offer.locked) score += 22; // Respect a card the player deliberately locked!
  if (offer.signature) score += 40;
  if (offer.synergyCallout) score += 14;

  // ── 1. Weapons ──
  if (offer.kind === 'weapon') {
    const w = LAB_WEAPON_MAP.get(offer.itemId);
    if (!w) return reject('unknown_weapon');

    // Never buy Understudy onto an empty belt (does nothing in slot 0!)
    if (w.id === 'understudy' && run.weapons.length === 0) return reject('understudy_slot0');
    // Never buy Field Stone on Panda (wastes 1 of 3 slots on 0-dmg expansion), Cairn Turtle (clutters Middle Spot 4), or wide boards
    if (w.id === 'field-stone' && (run.fighter === 'Panda' || run.fighter === 'Cairn Turtle' || profile.boardSize >= 15)) return reject('board_clutter');
    // Never buy Wild Card via Auto Buy (half-damage wilds can surprise/weaken casual builds)
    if (w.id === 'wild-card') return reject('half_dmg_wild');
    // Never buy World Brush on Emperor Penguin / Rainbow builds (paints whole board 1 color!)
    if (w.id === 'world-brush' && (run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow'))) return reject('destroys_rainbow');

    const maxW = maxLabWeaponsFor(run);
    let buyAndFuseUid: string | null = null;
    let buyAndFuseUnionName: string | undefined;
    let buyAndFusePartnerName: string | undefined;
    let buyAndFuseIsSelf = false;
    if (run.weapons.length >= maxW) {
      if (stage < 2) return reject('belt_full');
      const baf = canBuyAndFuse({ ...run, weaponSlots: normalizeWeaponSlots(run) }, offer.itemId, offer.price);
      const bestMatch = baf.matches[0];
      if (!bestMatch) return reject('belt_full');
      buyAndFuseUid = bestMatch.partnerSlot.uid;
      buyAndFuseUnionName = bestMatch.union.name;
      buyAndFusePartnerName =
        bestMatch.partnerSlot.unionName ?? LAB_WEAPON_MAP.get(bestMatch.partnerSlot.id)?.name;
      buyAndFuseIsSelf = Boolean(bestMatch.union.isSelfFuse);
      score += run.fighter === 'Panda' ? 42 : 28;
    }

    // Generic `board` tag shouldn't inflate off-theme weapons as primary synergies on its own
    const specificProduces = w.produces.filter(a => a !== 'board');
    const primaryMatch = specificProduces.find(a => profile.primaryLanes.has(a));
    const consumedMatch = specificProduces.find(a => profile.consumed.has(a));
    const producedMatch = specificProduces.find(a => profile.produced.has(a));
    const hitsPrimary = Boolean(primaryMatch);
    const hitsConsumed = Boolean(consumedMatch);
    const hitsProduced = Boolean(producedMatch);
    let handcraftedPartnerName: string | undefined;
    let handcraftedUnionName: string | undefined;
    for (const ew of run.weapons) {
      if (ew === w.id) continue;
      const u = findLabWeaponUnion(ew, w.id);
      if (u && !u.isSelfFuse) {
        handcraftedPartnerName = LAB_WEAPON_MAP.get(ew)?.name;
        handcraftedUnionName = u.name;
        break;
      }
    }
    const hasHandcraftedUnion = Boolean(handcraftedUnionName);
    const isDuplicate = hasLabWeapon(run, w.id);

    if (hitsPrimary) score += 26;
    if (hitsConsumed) score += 18;
    else if (hitsProduced) score += 10;
    if (hasHandcraftedUnion) score += 24;
    if (isDuplicate && (hitsPrimary || hitsConsumed)) score += 20;

    // Early belt-filling bonus ONLY for weapons that genuinely align with the build (or strong universal weapons)
    const wantWeapons = run.fighter === 'Bandit Raccoon' ? 7 : Math.min(4, maxW);
    if (run.weapons.length < wantWeapons && (hitsPrimary || hitsConsumed || hasHandcraftedUnion)) {
      score += run.fighter === 'Bandit Raccoon' ? 18 : 12;
    }

    // Strong universal weapons even if their tag isn't on the hero card
    if (w.id === 'understudy' && run.weapons.length >= 2) score += 22;
    if (w.id === 'pinata') score += 14;
    if (w.id === 'golden-goose' && run.fighter !== 'Emperor Penguin') score += 10;
    if (w.id === 'wild-card') score -= 12;
    if (w.id === 'keen-dagger' && run.fighter === 'Plump Pig') score -= 18; // −20% coins hurts Pig

    // Mild caution on fast-Set weapons for non-Fox players (penalty if slower than 5s)
    if (w.id === 'war-drum' && run.fighter !== 'Sly Fox') score -= 10;

    const matchedLane = primaryMatch ?? consumedMatch ?? producedMatch ?? specificProduces[0];
    let meta: AutoBuyReasonMeta;
    if (buyAndFuseUid) {
      meta = {
        reason: buyAndFuseIsSelf ? 'buy_fuse_self' : 'buy_fuse_union',
        matchedLane,
        partnerName: buyAndFusePartnerName,
        unionName: buyAndFuseUnionName,
      };
    } else if (offer.locked) {
      meta = { reason: 'locked_pickup', matchedLane };
    } else if (isFreeGift) {
      meta = { reason: 'free_gift', matchedLane };
    } else if (hasHandcraftedUnion) {
      meta = {
        reason: 'union_setup',
        matchedLane,
        partnerName: handcraftedPartnerName,
        unionName: handcraftedUnionName,
      };
    } else if (isDuplicate && (hitsPrimary || hitsConsumed)) {
      meta = { reason: 'duplicate_stack', matchedLane };
    } else if (hitsPrimary || hitsConsumed || hitsProduced) {
      meta = { reason: 'primary_weapon', matchedLane };
    } else {
      meta = { reason: 'universal_weapon', matchedLane };
    }

    return { score, buyAndFuseUid, meta };
  }

  // ── 2. Crafts (Deck & Board-Tile Upgrades) ──
  if (offer.kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(offer.itemId);
    if (!c) return reject('unknown_craft');

    // Never repaint 8 cards one color on Emperor Penguin / Rainbow builds!
    if (c.id === 'craft-repaint-8' && (run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow'))) {
      return reject('destroys_rainbow');
    }
    if (c.startingLinksGain && (run.attrs.startingLinks ?? 0) >= LAB_MAX_ACTIVE_LINKS) {
      return reject('links_capped');
    }

    let targetSlot: number | undefined;
    if (c.boardTileStamp) {
      const picked = pickAutoBuyTileSlot(run, c.boardTileStamp);
      if (picked === null) return reject('no_tile_slot');
      targetSlot = picked;
    }

    const hitsPrimary = Boolean(c.tags?.some(a => profile.primaryLanes.has(a)));
    const hitsBuild = Boolean(c.tags?.some(a => profile.produced.has(a) || profile.consumed.has(a)));
    if (hitsPrimary) score += 22;
    else if (hitsBuild) score += 12;

    switch (c.id) {
      case 'craft-retrigger':
        score += 30;
        break;
      case 'craft-echo-well':
        score += run.fighter === 'Cairn Turtle' || run.fighter === 'Axolotl' ? 38 : 26;
        break;
      case 'craft-tile-power':
        score += run.fighter === 'Cairn Turtle' || profile.primaryLanes.has('slot_power') ? 34 : 18;
        break;
      case 'craft-glass-6':
        score += profile.ownedRelics.has('kintsugi-gold') ? 45 : 22;
        break;
      case 'craft-gold-4':
      case 'craft-gold-card':
        score += run.floor <= 4 ? 20 : 6;
        break;
      case 'craft-remove-5':
        score += profile.ownedRelics.has('slim-deck-blade') ? 44 : run.floor <= 5 ? 16 : 6;
        break;
      case 'craft-sticky-7':
        if (!profile.hasSticky && !run.relics.some(r => STICKY_PAYOFF_RELICS.has(r))) return reject('no_sticky_synergy');
        score += 36;
        break;
      case 'craft-steel-2':
        if (!profile.ownedRelics.has('smelt-hammer') && !profile.hasBlast) return reject('no_steel_synergy');
        score += profile.ownedRelics.has('smelt-hammer') ? 46 : 18;
        break;
      case 'craft-repaint-8':
        if (run.fighter === 'Ember Tiger' || profile.hasFire || hasLabWeapon(run, 'paint-roller')) score += 32;
        else score -= 6;
        break;
      case 'craft-bolt-8':
        if (!profile.hasBolts) return reject('no_bolt_synergy');
        score += 38;
        break;
      case 'craft-mark-6':
        if (!profile.hasMarks) return reject('no_marks_synergy');
        score += 34;
        break;
      case 'craft-links-2':
        if (!profile.hasLinks) return reject('no_links_synergy');
        score += 32;
        break;
      case 'craft-oil-3':
        if (!profile.hasFire) return reject('no_fire_synergy');
        score += 32;
        break;
      case 'craft-powder-3':
        if (!profile.hasBlast) return reject('no_blast_synergy');
        score += 32;
        break;
      case 'craft-prism-3':
        if (!profile.hasLaser && !profile.primaryLanes.has('rainbow')) return reject('no_laser_synergy');
        score += 32;
        break;
      case 'craft-mirror-3':
        if (!profile.produced.has('clones') && !profile.produced.has('holo')) return reject('no_clone_synergy');
        score += 28;
        break;
      case 'craft-wild-2':
        score += 22;
        break;
      case 'craft-time-3':
        score += run.fighter === 'Sly Fox' ? 30 : 18;
        break;
    }
    if (profile.ownedRelics.has('gilded-deck')) score += 16;

    const craftPrimaryLane = c.tags?.find(a => a !== 'board' && profile.primaryLanes.has(a));
    const craftBuildLane = c.tags?.find(a => a !== 'board' && (profile.produced.has(a) || profile.consumed.has(a)));
    const craftMatchedLane = craftPrimaryLane ?? craftBuildLane ?? c.tags?.find(a => a !== 'board');
    const meta: AutoBuyReasonMeta = offer.locked
      ? { reason: 'locked_pickup', matchedLane: craftMatchedLane, craftId: c.id }
      : isFreeGift
        ? { reason: 'free_gift', matchedLane: craftMatchedLane, craftId: c.id }
        : c.boardTileStamp
          ? { reason: 'tile_forge', matchedLane: craftMatchedLane, craftId: c.id }
          : { reason: 'deck_craft', matchedLane: craftMatchedLane, craftId: c.id };

    return { score, buyAndFuseUid: null, targetSlot, meta };
  }

  // ── 3. Relics ──
  const r = LAB_RELIC_MAP.get(offer.itemId);
  if (!r) return reject('unknown_relic');

  if (ALWAYS_SKIP_RELIC_IDS.has(r.id)) return reject('unsafe_relic');
  if (isDeadRelic(r.id, profile)) return reject('dead_relic');

  // Heart-costing relic safety (accounts for Duplicator Mirror doubling the penalty!)
  const baseHeartCost = RELIC_HEART_COST[r.id] ?? 0;
  if (baseHeartCost > 0) {
    const dupMult = (run.attrs.nextRelicDuplicate ?? 0) > 0 && (r.maxStacks === undefined || relicCount(run, r.id) + 1 < r.maxStacks) ? 2 : 1;
    const totalHeartCost = baseHeartCost * dupMult;
    const projectedMax = run.maxHearts - totalHeartCost;
    const projectedCur = Math.min(run.hearts, projectedMax);
    if (projectedMax < 5 || projectedCur < 5) return reject('heart_unsafe');
    score -= totalHeartCost * 6;
  }

  // Purist keystone & channel-sabotage guards
  if (r.id === 'pure-optics-rig') {
    if (!profile.hasLaser || profile.hasBlast || profile.hasFire) return reject('purist_clash');
    score += 48;
  }
  if (r.id === 'rainbow-focus' || r.id === 'chroma-supernova') {
    if (run.fighter !== 'Emperor Penguin' && !profile.primaryLanes.has('rainbow')) return reject('purist_clash');
    score += 42;
  }
  if (r.id === 'volt-purist') {
    if (run.fighter !== 'Chill Capybara' && !(profile.hasBolts && profile.boltShare >= 0.45)) return reject('purist_clash');
    score += 42;
  }
  if (r.id === 'unique-purist') {
    if (!hasLabWeapon(run, 'prism-compass') && !profile.ownedRelics.has('five-star-genius')) return reject('purist_clash');
    score += 36;
  }
  if (r.id === 'chameleon-crown') {
    if (run.fighter === 'Ember Tiger' || profile.hasFire) return reject('purist_clash');
    if (run.fighter !== 'Emperor Penguin' && !profile.primaryLanes.has('rainbow')) return reject('off_habit');
    score += 32;
  }
  if (r.id === 'medic-pouch') {
    // −10% damage all climb is actively unhelpful when healthy
    if (run.hearts >= run.maxHearts - 1) return reject('medic_healthy');
    score -= 12;
  }
  if (r.id === 'devils-bargain') {
    // Costs −1 max heart and scales off missing hearts: skip on healthy/healer builds
    if (run.hearts >= run.maxHearts - 1 || profile.hasHealer) return reject('healthy_no_bargain');
  }

  // Hero signature bonus
  if (r.signatureOf === run.fighter) score += 42;

  // Lane overlap & engine loop completion
  const fromPrimary = r.from.find(a => a !== 'board' && profile.primaryLanes.has(a));
  const toPrimary = r.to.find(a => a !== 'board' && profile.primaryLanes.has(a));
  const fromProduced = r.from.find(a => a !== 'board' && profile.produced.has(a));
  const toConsumed = r.to.find(a => a !== 'board' && profile.consumed.has(a));
  const fromHitsPrimary = Boolean(fromPrimary);
  const toHitsPrimary = Boolean(toPrimary);
  const fromHitsProduced = Boolean(fromProduced);
  const toHitsConsumed = Boolean(toConsumed);

  if (fromHitsPrimary || toHitsPrimary) score += 26;
  if (fromHitsProduced && toHitsConsumed) score += 28;
  else if (fromHitsProduced) score += 20;
  else if (toHitsConsumed) score += 12;

  // Lane-gift scaling multipliers (`copper-coil`, `optic-focus`, `prism-shard`, `inferno-core`, `bouncer-pin`, `high-tide`, etc.)
  const laneGifts = LAB_LANE_GIFTS[ref];
  let topGiftLane: LabAttrId | undefined;
  if (laneGifts) {
    let giftPower = 0;
    let bestGiftCnt = -1;
    for (const g of laneGifts) {
      const cnt = profile.laneCardCount[g.lane] ?? 0;
      if (cnt > 0) {
        giftPower += g.each ? 14 + cnt * 9 : 20;
        if (cnt > bestGiftCnt) {
          bestGiftCnt = cnt;
          topGiftLane = g.lane;
        }
      }
    }
    if (giftPower === 0) return reject('unused_lane_gift');
    score += giftPower;
  }

  // Archetype-state synergies
  if (r.id === 'slim-deck-blade' && profile.deckTrimmed >= 5) score += 32;
  if (r.id === 'kintsugi-gold' && profile.hasGlass) score += 38;
  if (r.id === 'gilded-deck' && (profile.upgradedCards >= 4 || run.fighter === 'Corgi')) score += 36;
  if (STICKY_PAYOFF_RELICS.has(r.id) && profile.hasSticky) score += 34;
  if (MARKS_PAYOFF_RELICS.has(r.id) && profile.hasMarks) score += 30;
  if ((r.id === 'bulwark-bash' || r.id === 'aegis-nova') && profile.hasShields) score += 34;
  if (r.id === 'blood-pact' && (run.hearts <= 6 || run.maxHearts <= 6)) score += 34;
  if ((r.id === 'hot-spot' || r.id === 'living-mountain' || r.id === 'omega-anvil') && (run.fighter === 'Cairn Turtle' || profile.primaryLanes.has('slot_power') || run.slotPower.some(p => p >= 10))) {
    score += 36;
  }
  if (r.id === 'heavy-purse' && (run.fighter === 'Plump Pig' || run.coins >= 80)) score += 28;
  if (r.id === 'cursed-hook' && offer.locked) score += 20;

  // Universal high-value economy, utility & survivability gems
  switch (r.id) {
    case 'coupon-clip':
      // Buy FIRST when affordable so remaining shelf items & rolls get 10% cheaper right away!
      score += run.floor <= 5 ? 38 : 16;
      break;
    case 'lucky-bunny':
      score += run.floor <= 5 ? 34 : 18;
      break;
    case 'duplicator-mirror':
      score += 36;
      break;
    case 'master-anvil':
      score += run.weapons.some(w => !run.evolvedWeapons.includes(w)) ? 44 : 10;
      break;
    case 'black-market':
      score += run.floor <= 5 ? 34 : 8;
      break;
    case 'phoenix-feather':
    case 'nine-lives':
      score += 28;
      break;
    case 'immortal-bloom':
      score += 28;
      break;
    case 'iron-bamboo':
    case 'fourth-beat':
      score += 32;
      break;
    case 'piggy-bank':
      score += run.floor <= 4 ? 26 : 0;
      break;
    case 'treasure-map':
      score += run.floor <= 5 ? 24 : 4;
      break;
    case 'lucky-clover':
      score += run.floor <= 4 ? 18 : 6;
      break;
    case 'silver-bullet':
      score += run.floor >= 3 ? 26 : 16;
      break;
    case 'bingo-card':
      score += 26;
      break;
    case 'lightning-tail':
    case 'tempo-engine':
      score += run.fighter === 'Sly Fox' ? 28 : -8;
      break;
    case 'power-nap':
      score += run.fighter === 'Sleepy Sloth' ? 32 : -8;
      break;
    case 'ascending-ladder':
    case 'color-waltz':
    case 'count-cadence':
    case 'shape-carousel':
    case 'five-star-genius':
      // Mini-challenge relics require deliberate pattern-hunting; don't force on Auto Buy unless hero already fits
      score -= 10;
      break;
  }

  const matchedLane = topGiftLane ?? toPrimary ?? fromPrimary ?? toConsumed ?? fromProduced ?? r.to.find(a => a !== 'board') ?? r.from.find(a => a !== 'board');
  let meta: AutoBuyReasonMeta;
  if (offer.locked) {
    meta = { reason: 'locked_pickup', matchedLane };
  } else if (r.signatureOf === run.fighter || offer.signature) {
    meta = { reason: 'signature', matchedLane };
  } else if (r.id === 'coupon-clip') {
    meta = { reason: 'coupon_first', matchedLane };
  } else if (r.id === 'duplicator-mirror') {
    meta = { reason: 'duplicator_mirror', matchedLane };
  } else if (r.id === 'master-anvil') {
    meta = { reason: 'master_anvil', matchedLane };
  } else if (r.id === 'lucky-bunny') {
    meta = { reason: 'lucky_bunny', matchedLane };
  } else if (isFreeGift) {
    meta = { reason: 'free_gift', matchedLane };
  } else if (topGiftLane) {
    meta = { reason: 'lane_multiplier', matchedLane: topGiftLane };
  } else if (fromProduced && toConsumed && fromProduced !== toConsumed) {
    meta = { reason: 'loop_bridge', bridgeFrom: fromProduced, bridgeTo: toConsumed, matchedLane: toConsumed };
  } else if (fromHitsPrimary || toHitsPrimary || fromHitsProduced || toHitsConsumed) {
    meta = { reason: 'primary_relic', matchedLane };
  } else if (r.id === 'phoenix-feather' || r.id === 'nine-lives' || r.id === 'immortal-bloom' || r.id === 'iron-bamboo') {
    meta = { reason: 'survival_gem', matchedLane };
  } else if (r.id === 'black-market' || r.id === 'piggy-bank' || r.id === 'treasure-map' || r.id === 'heavy-purse' || r.id === 'lucky-clover') {
    meta = { reason: 'econ_gem', matchedLane };
  } else {
    meta = { reason: 'power_gem', matchedLane };
  }

  return { score, buyAndFuseUid: null, meta };
};

// ─── Next-Step Auto Buy Decision Engine ──────────────────────────────────────

/**
 * Computes the single next Shop action for Auto Buy, or `null` when Auto Buy should stop.
 */
export const chooseNextAutoBuyAction = (
  run: LabRunState,
  ctx: AutoBuySessionCtx
): AutoBuyAction | null => {
  const shop = run.shop;
  if (!shop || run.phase !== 'shop') return null;
  if (ctx.stepsTaken >= AUTO_BUY_MAX_STEPS) return null;

  const reserve = autoBuyCoinReserve(run);
  const spendableCoins = Math.max(0, run.coins - reserve);

  // 1. Pick the highest-scoring affordable offer on the current three-card shelf
  const profile = buildProfileFor(run);
  let bestBuy:
    | { type: 'buy'; offerIndex: number; targetSlot?: number; score: number; meta: AutoBuyReasonMeta }
    | { type: 'buy_fuse'; offerIndex: number; partnerUid: string; totalCost: number; score: number; meta: AutoBuyReasonMeta }
    | null = null;
  let dodgedItemName: string | undefined;

  for (let idx = 0; idx < shop.offers.length; idx++) {
    const offer = shop.offers[idx];
    if (!offer || offer.sold || !canPayHearts(run, offer.kind, offer.itemId)) continue;

    const evalRes = scoreAutoBuyOffer(run, offer, { stage: ctx.stage, profile });
    if (!Number.isFinite(evalRes.score)) {
      if (!dodgedItemName && evalRes.rejectReason && DANGER_REJECT_REASONS.has(evalRes.rejectReason)) {
        dodgedItemName = offerDisplayName(offer);
      }
      continue;
    }

    const isFreeGift = Boolean(offer.gift || offer.price === 0);
    const minScore = isFreeGift ? 10 : AUTO_BUY_MIN_SCORE;
    if (evalRes.score < minScore) continue;
    const meta: AutoBuyReasonMeta = evalRes.meta ?? { reason: 'power_gem' };

    if (evalRes.buyAndFuseUid) {
      const baf = canBuyAndFuse({ ...run, weaponSlots: normalizeWeaponSlots(run) }, offer.itemId, offer.price);
      const match = baf.matches.find(m => m.partnerSlot.uid === evalRes.buyAndFuseUid);
      if (!match || !match.canAfford || spendableCoins < match.totalCost) continue;
      if (!bestBuy || evalRes.score > bestBuy.score) {
        bestBuy = {
          type: 'buy_fuse',
          offerIndex: idx,
          partnerUid: evalRes.buyAndFuseUid,
          totalCost: match.totalCost,
          score: evalRes.score,
          meta,
        };
      }
    } else {
      // Respect Plump Pig's reserve on Floors 2–5 (only bypass for 0¢ free gifts!)
      const allowedCoins = isFreeGift ? run.coins : spendableCoins;
      if (allowedCoins < offer.price) continue;
      if (!bestBuy || evalRes.score > bestBuy.score) {
        bestBuy = {
          type: 'buy',
          offerIndex: idx,
          ...(evalRes.targetSlot !== undefined ? { targetSlot: evalRes.targetSlot } : null),
          score: evalRes.score,
          meta,
        };
      }
    }
  }

  if (bestBuy) return bestBuy;

  // 2. Nothing worth buying on the current shelf — decide whether rolling is smart & safe
  const hasUnlockedSlot = shop.offers.some(o => o.sold || !o.locked);
  if (!hasUnlockedSlot) return null;

  if (!canRollLabShop(run)) return null;

  // Never let Bone Dice drain hearts into danger!
  const ownsBoneDice = relicCount(run, 'bone-dice') > 0;
  if (ownsBoneDice && (run.hearts <= 5 || ctx.paidRollsUsed >= 1)) return null;

  const isFreeRoll = shop.freeRerollsLeft > 0;
  const rollMeta = (cost: number, wasFree: boolean): AutoBuyReasonMeta =>
    dodgedItemName
      ? { reason: 'roll_dodged_danger', dodgedItemName, wasFreeRoll: wasFree, rollCost: cost }
      : wasFree
        ? { reason: 'roll_free', wasFreeRoll: true, rollCost: 0 }
        : { reason: 'roll_paid', wasFreeRoll: false, rollCost: cost };

  if (isFreeRoll) {
    // Don't waste a free roll if you're totally broke with no Black Market to spawn a 0¢ gift!
    if (spendableCoins >= 12 || relicCount(run, 'black-market') > 0) {
      return { type: 'roll', cost: 0, wasFree: true, meta: rollMeta(0, true) };
    }
    return null;
  }

  const maxPaidRolls = run.fighter === 'Plump Pig' ? 1 : run.coins >= 85 || run.fighter === 'Panda' ? 4 : 3;
  const maxRerollPrice = run.fighter === 'Plump Pig' ? 20 : 20;
  if (
    ctx.paidRollsUsed < maxPaidRolls &&
    shop.rerollCost <= maxRerollPrice &&
    spendableCoins >= shop.rerollCost + MIN_POST_ROLL_COINS
  ) {
    return {
      type: 'roll',
      cost: shop.rerollCost,
      wasFree: false,
      meta: rollMeta(shop.rerollCost, false),
    };
  }

  return null;
};

/** True when pressing Auto Buy right now would take at least one useful action. */
export const canAutoBuyNow = (run: LabRunState, stage: 1 | 2 | 3 = 2): boolean =>
  chooseNextAutoBuyAction(run, { paidRollsUsed: 0, stepsTaken: 0, stage }) !== null;
