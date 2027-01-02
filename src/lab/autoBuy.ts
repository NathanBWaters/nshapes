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
  getLabFighterPassive,
  LAB_CRIMSON_DARE_MAP,
  LAB_RELIC_MAP,
  LAB_SHOP_CRAFT_MAP,
  LAB_WEAPON_MAP,
} from './catalog';
import { getDeckSummary } from './deckEngine';
import { labDifficulty } from './difficulty';
import {
  canDuplicateShopOffer,
  canRollLabShop,
  canUpgradeLabWeapon,
  countUpgradedDeckCards,
  getLabWeaponEvoBranch,
  getLabWeaponLevel,
  hasHarvestableOrchardBuild,
  hasLabShadingEnabler,
  hasLabWeapon,
  hasMultiMarkSource,
  hasNonBlastStickyPayoff,
  isRelicBlockedByPureOptics,
  LAB_UNION_GRANTED_LANES,
  labCraftHasEffect,
  labRollHearts,
  MAX_WEAPON_LEVEL,
  maxEffectiveStartingLinks,
  maxLabWeaponsFor,
  normalizeWeaponSlots,
  PURE_OPTICS_BLOCKED_CRAFTS,
  PURE_OPTICS_BLOCKED_WEAPONS,
  SELF_ENABLING_RELIC_IDS,
  targetLabBoardSize,
  unevolvedOwnedWeaponIds,
} from './engine';
import { canPayHearts, LAB_LANE_GIFTS, LAB_PRICES, type PricedLane } from './prices';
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
  | 'weapon_upgrade'
  | 'weapon_capstone'
  | 'signature'
  | 'coupon_first'
  | 'duplicator_mirror'
  | 'master_anvil'
  | 'lucky_bunny'
  | 'lane_multiplier'
  | 'loop_bridge'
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
  upgradeToLevel?: number;
  craftId?: string;
  dodgedItemName?: string;
  wasFreeRoll?: boolean;
  rollCost?: number;
}

export type AutoBuyAction =
  | { type: 'buy'; offerIndex: number; targetSlot?: number; score: number; meta: AutoBuyReasonMeta }
  | { type: 'roll'; cost: number; wasFree: boolean; meta: AutoBuyReasonMeta };

export interface AutoBuyOfferScore {
  score: number;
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
  'Crafty Platypus': ['ricochet', 'slot_power'],
  'March Hare': ['crit', 'marks'],
  'Sleepy Sloth': ['crit', 'slot_power'],
  'Plump Pig': ['coins', 'holo'],
  'Bandit Raccoon': ['luck', 'coins'],
  'Orange Tabby': ['links', 'vitality'],
  'Sly Fox': ['streak'],
  Corgi: ['holo', 'board', 'shields'],
  'Ember Tiger': ['fire', 'blast'],
  'Chill Capybara': ['bolts', 'board'],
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
  'clarity-lens', // −20% damage every Match
]);

/** Real primary Blast generators (excludes pure passive % boosters like Prism Compass & Blast-reactors like Confetti Keg). */
const REAL_BLAST_SOURCES: ReadonlySet<string> = new Set([
  'blast-powder', 'proximity-mine', 'trash-compactor',
  'cramped-dynamite', 'holo-fuse', 'crit-shrapnel', 'marked-column', 'pinball-bombs', 'tar-detonator', 'sticky-shrapnel', 'overheal-cannon', 'powder-purse', 'union-avalanche-peak',
  'union-nova-cannon', 'union-chain-crater', 'chroma-supernova', 'jackpot-crown',
]);

/** Real Marks generators synced 1:1 with `engine.ts:isLabCardMarked` (`marked || magnet || chest || bounty || powder`). */
const REAL_MARKS_SOURCES: ReadonlySet<string> = new Set([
  'magnet', 'crossbow-sight', 'proximity-mine', 'pinata', 'greedy-chest', 'union-bounty-corral', 'union-chain-crater',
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

const STICKY_PAYOFF_RELICS: ReadonlySet<string> = new Set([
  'sticky-shrapnel', 'amber-hammer', 'double-dip-sap', 'candy-cannon', 'confetti-nova', 'union-painted-pinata',
]);

const MARKS_PAYOFF_RELICS: ReadonlySet<string> = new Set([
  'mark-spread', 'bounty-mint', 'marked-column', 'target-surge', 'mark-dominion', 'chain-bounty', 'lightning-rod',
  'union-deadeye-scope', 'union-storm-magnet',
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
  const pureOpticsOwned = run.relics.includes('pure-optics-rig');
  const isDeadLane = (lane: LabAttrId) => pureOpticsOwned && (lane === 'blast' || lane === 'fire');
  const addWeight = (lane: LabAttrId, w: number) => {
    if (lane === 'board') return;
    if (isDeadLane(lane)) return;
    if (UTILITY_LANES.has(lane) && !heroLaneSet.has(lane)) return;
    weights.set(lane, (weights.get(lane) ?? 0) + w);
  };

  heroLanes.forEach((lane, idx) => addWeight(lane, idx === 0 ? 3.5 : 1.3));

  const slots = normalizeWeaponSlots(run);
  for (const sl of slots) {
    const w = LAB_WEAPON_MAP.get(sl.id);
    if (!w) continue;
    if (pureOpticsOwned && sl.id === 'proximity-mine') continue;
    const lvBoost = 1 + ((sl.level ?? 1) - 1) * 0.25;
    // Golden Motherlode (`golden-goose:B`) gives up Holo & coin hatches for its big egg: never call that a Holo / Coin build.
    const gooseMotherlode = sl.id === 'golden-goose' && getLabWeaponEvoBranch(run, 'golden-goose') === 'B';
    for (const a of w.produces) {
      if (pureOpticsOwned && sl.id === 'flint-spark' && a === 'slot_power') continue;
      if (gooseMotherlode && (a === 'holo' || a === 'coins')) continue;
      addWeight(a, 1.3 * lvBoost);
    }
  }

  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) continue;
    if (pureOpticsOwned && isRelicBlockedByPureOptics(r)) {
      if (rid === 'crit-shrapnel') addWeight('crit', 0.85);
      continue;
    }
    for (const a of r.to) addWeight(a, 0.85);
    for (const a of r.from) addWeight(a, 0.6);
  }

  let bestLane: LabAttrId = heroLanes.find(l => l !== 'board' && !isDeadLane(l)) ?? (pureOpticsOwned ? 'laser' : 'blast');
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

/** The run as if it did not own `id` at all (used to drop weapons that a relic switches off). */
const withoutWeapon = (run: LabRunState, id: string): LabRunState => ({
  ...run,
  weapons: run.weapons.filter(w => w !== id),
  weaponSlots: run.weaponSlots?.filter(s => s.id !== id),
});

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
  hasMarkPayoff: boolean;
  hasMultiMarks: boolean;
  hasBolts: boolean;
  hasLinks: boolean;
  hasShields: boolean;
  hasSticky: boolean;
  hasNonBlastStickyPayoff: boolean;
  hasGlass: boolean;
  hasSteel: boolean;
  hasOrchard: boolean;
  hasHarvestableOrchard: boolean;
  hasHealer: boolean;
  hasBoltGrower: boolean;
  hasSlotPower: boolean;
  hasUnevolvedWeapon: boolean;
  canTrackThreeTraits: boolean;
  deckTrimmed: number;
  upgradedCards: number;
  boltShare: number;
  boardSize: number;
  ownedRelics: Set<string>;
}

const buildProfileFor = (run: LabRunState): AutoBuyBuildProfile => {
  const passive = getLabFighterPassive(run.fighter);
  const pureOpticsOwned = run.relics.includes('pure-optics-rig');
  // Pure Optics Rig turns off every Blast, so Proximity Mine plants nothing that Marks or powers a spot.
  const deadMines = pureOpticsOwned && hasLabWeapon(run, 'proximity-mine');
  const primaryLanes = new Set<LabAttrId>(HERO_PRIMARY_LANES[run.fighter] ?? passive.synergies);
  const produced = new Set<LabAttrId>();
  const consumed = new Set<LabAttrId>(passive.synergies);
  // Mirror `engine.ts:buildCurrentProfile`: seed only real innate hero productions (never phantom Ember Tiger Blast!).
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
  else if (run.fighter === 'Plump Pig') { produced.add('coins'); }
  else if (run.fighter === 'Bandit Raccoon') { produced.add('luck'); produced.add('coins'); }

  const laneCardCount: Partial<Record<PricedLane, number>> = {};
  const bumpLane = (a: LabAttrId) => {
    if (a === 'laser' || a === 'blast' || a === 'fire' || a === 'ricochet' || a === 'echo') {
      laneCardCount[a] = (laneCardCount[a] ?? 0) + 1;
    }
  };

  const slots = normalizeWeaponSlots(run);
  const seenWeaponIds = slots.map(sl => sl.id);
  for (const wid of seenWeaponIds) {
    const w = LAB_WEAPON_MAP.get(wid);
    if (!w) continue;
    const branch = getLabWeaponEvoBranch(run, wid);
    const skipGooseBHoloCoins = wid === 'golden-goose' && branch === 'B';
    for (const a of w.produces) {
      if (skipGooseBHoloCoins && (a === 'holo' || a === 'coins')) continue;
      if (deadMines && wid === 'proximity-mine' && a === 'marks') continue;
      if (pureOpticsOwned && wid === 'flint-spark' && a === 'slot_power') continue;
      produced.add(a);
      bumpLane(a);
    }
    if (branch) {
      const addEvo = (a: LabAttrId) => { produced.add(a); bumpLane(a); };
      if (wid === 'blast-powder' && branch === 'A' && !pureOpticsOwned) { addEvo('fire'); addEvo('slot_power'); }
      if (wid === 'falling-tiles' && branch === 'A') addEvo('coins');
      if (wid === 'neat-freak' && branch === 'A') addEvo('slot_power');
      if (wid === 'field-stone' && branch === 'A') addEvo('slot_power');
      if (wid === 'magnet' && branch === 'A') addEvo('laser');
      if (wid === 'magnet' && branch === 'B') addEvo('echo');
      if (wid === 'war-drum' && branch === 'A') { addEvo('ricochet'); addEvo('slot_power'); }
      if (wid === 'war-drum' && branch === 'B') addEvo('crit');
      if (wid === 'snowball' && branch === 'A') addEvo('blast');
      if (wid === 'oil-canister' && branch === 'B') addEvo('blast');
      if (wid === 'rally-horn') addEvo('laser');
      if (wid === 'aegis-ward' && branch === 'B') addEvo('blast');
      if (wid === 'crossbow-sight' && branch === 'B') addEvo('laser');
      if (wid === 'bowling-ball' && branch === 'A') addEvo('slot_power');
      if (wid === 'twin-seed' && branch === 'A') addEvo('echo');
      if (wid === 'proximity-mine' && branch === 'B' && !deadMines) addEvo('slot_power');
      if (wid === 'prism-compass' && branch === 'A') addEvo('echo');
      if (wid === 'understudy' && branch === 'B') addEvo('crit');
      if (wid === 'world-brush' && branch === 'B') addEvo('coins');
      if (wid === 'bonsai-sapling' && branch === 'B') addEvo('coins');
      if (wid === 'wild-card' && branch === 'B') addEvo('coins');
      if (
        (wid === 'echo-stone' && branch === 'A') ||
        wid === 'paint-roller' ||
        (wid === 'pinata' && branch === 'A') ||
        (wid === 'clone-mirror' && branch === 'A') ||
        (wid === 'world-brush' && branch === 'A') ||
        (wid === 'chaos-shard' && branch === 'A') ||
        (wid === 'mirror-splitter' && branch === 'B')
      ) {
        addEvo('holo');
      }
    }
  }
  const ownedRelics = new Set(run.relics);
  for (const rid of run.relics) {
    const r = LAB_RELIC_MAP.get(rid);
    if (!r) continue;
    if (pureOpticsOwned && isRelicBlockedByPureOptics(r)) {
      // Preserve Crit Shrapnel's still-active passive +15% Crit lane under Pure Optics Rig.
      if (rid === 'crit-shrapnel') produced.add('crit');
      continue;
    }
    for (const a of r.from) consumed.add(a);
    for (const a of r.to) {
      // Gilded Canvas turns 2 cards Gold (never Holo); avoid leaking phantom Holo into Auto Buy.
      if (rid === 'union-gilded-canvas' && a === 'holo') continue;
      produced.add(a);
      bumpLane(a);
    }
    for (const a of LAB_UNION_GRANTED_LANES[rid] ?? []) {
      produced.add(a);
      bumpLane(a);
    }
  }
  // Preserve already-banked permanent Echo (e.g. from Smelter's Echo before Pure Optics Rig was bought).
  if (
    (run.attrs.bonusEchoPct ?? 0) +
      (run.attrs.smeltersEchoPct ?? 0) +
      (run.attrs.chainReactionEchoPct ?? 0) >
    0
  ) {
    produced.add('echo');
    bumpLane('echo');
  }

  const deckSum = run.deck && run.deck.length > 0 ? getDeckSummary(run.deck) : null;
  if ((deckSum?.holoCount ?? 0) > 0 || (run.attrs.bonusHoloPct ?? 0) > 0) {
    produced.add('holo');
  }
  if ((deckSum?.stamps.prism ?? 0) > 0) {
    produced.add('laser');
    bumpLane('laser');
  }
  if ((deckSum?.stamps.oil ?? 0) > 0) {
    produced.add('fire');
    bumpLane('fire');
  }
  if ((deckSum?.stamps.powder ?? 0) > 0) {
    produced.add('blast');
    produced.add('marks');
    bumpLane('blast');
  }
  if ((deckSum?.stamps.mirror ?? 0) > 0) {
    produced.add('clones');
  }
  // Permanently Marked deck cards (Bounty Ink, cloned Marks) feed Mark payoffs just like Powder stamps.
  if (run.deck?.some(c => Boolean(c.marked))) produced.add('marks');
  const deckTrimmed = deckSum ? Math.max(0, 81 - deckSum.totalCards) : 0;
  const boltShare = deckSum && deckSum.totalCards > 0 ? deckSum.byShape.squiggle / deckSum.totalCards : 0.33;
  const upgradedCards = countUpgradedDeckCards(run.deck);

  const hasSticky =
    hasLabWeapon(run, 'pinata') ||
    (hasLabWeapon(run, 'field-stone') && getLabWeaponEvoBranch(run, 'field-stone') === 'B') ||
    // Tar Detonator only pops Sticky via Blast: under Pure Optics it needs a non-Blast Sticky payoff to count.
    (ownedRelics.has('tar-detonator') && (!pureOpticsOwned || hasNonBlastStickyPayoff(run))) ||
    (!pureOpticsOwned && ownedRelics.has('union-confetti-keg')) ||
    (deckSum?.stickyCount ?? 0) >= 3;
  const hasGlass = (deckSum?.glassCount ?? 0) > 0;
  const hasSteel = (deckSum?.steelCount ?? 0) >= 2;
  const hasOrchard =
    seenWeaponIds.some(w => ORCHARD_GENERATOR_WEAPONS.has(w)) ||
    run.relics.some(r => ORCHARD_GENERATOR_RELICS.has(r));
  const hasHarvestableOrchard = hasHarvestableOrchardBuild(run);
  const hasHealer =
    run.fighter === 'Axolotl' || run.relics.some(r => HEALER_RELICS.has(r));
  const hasBoltGrower =
    (run.attrs.boltCharge ?? 0) > 0 ||
    hasLabWeapon(run, 'rally-horn') ||
    ownedRelics.has('static-mint') ||
    ownedRelics.has('lightning-rod') ||
    ownedRelics.has('union-voltaic-tether');
  const hasSlotPower = produced.has('slot_power') || run.slotPower.some(v => v > 0);
  const hasUnevolvedWeapon = unevolvedOwnedWeaponIds(run).length > (run.freeEvoTokens ?? 0);
  const canTrackThreeTraits =
    run.floor >= 3 || Boolean(labDifficulty(run.difficulty).extraTrait) || hasLabShadingEnabler(run, run.floor);

  if (pureOpticsOwned) {
    produced.delete('blast');
    produced.delete('fire');
    primaryLanes.delete('blast');
    primaryLanes.delete('fire');
    consumed.delete('blast');
    consumed.delete('fire');
    laneCardCount.blast = 0;
    laneCardCount.fire = 0;
  }

  const hasRealBlast =
    !pureOpticsOwned &&
    (seenWeaponIds.some(w => REAL_BLAST_SOURCES.has(w)) ||
      ownedRelics.has('union-avalanche-peak') ||
      (ownedRelics.has('bolt-surge') && (run.attrs.boltCharge ?? 0) >= 15) ||
      (hasLabWeapon(run, 'snowball') && getLabWeaponEvoBranch(run, 'snowball') === 'A') ||
      (hasLabWeapon(run, 'oil-canister') && getLabWeaponEvoBranch(run, 'oil-canister') === 'B') ||
      (hasLabWeapon(run, 'aegis-ward') && getLabWeaponEvoBranch(run, 'aegis-ward') === 'B') ||
      (hasLabWeapon(run, 'prism-compass') && getLabWeaponEvoBranch(run, 'prism-compass') === 'B') ||
      (run.attrs.bonusBlastPct ?? 0) > 0 ||
      run.relics.some(r => REAL_BLAST_SOURCES.has(r)) ||
      (deckSum?.stamps.powder ?? 0) > 0);
  const hasRealMarks =
    primaryLanes.has('marks') ||
    seenWeaponIds.some(w => REAL_MARKS_SOURCES.has(w) && !(deadMines && w === 'proximity-mine')) ||
    run.relics.some(r => REAL_MARKS_SOURCES.has(r) && !(pureOpticsOwned && r === 'union-chain-crater')) ||
    Boolean(run.deck?.some(c => c.marked || c.stamps?.includes('powder')));
  const hasMarkPayoff =
    hasLabWeapon(run, 'magnet') ||
    hasLabWeapon(run, 'crossbow-sight') ||
    ownedRelics.has('union-bounty-corral') ||
    run.relics.some(r => MARKS_PAYOFF_RELICS.has(r) && !(pureOpticsOwned && r === 'marked-column'));

  return {
    primaryLanes,
    produced,
    consumed,
    laneCardCount,
    hasLaser: produced.has('laser') || primaryLanes.has('laser'),
    hasBlast: hasRealBlast,
    hasFire: !pureOpticsOwned && (produced.has('fire') || primaryLanes.has('fire')),
    hasBounce: produced.has('ricochet') || primaryLanes.has('ricochet'),
    hasEcho: produced.has('echo') || primaryLanes.has('echo'),
    hasCrit:
      produced.has('crit') ||
      primaryLanes.has('crit') ||
      run.fighter === 'March Hare' ||
      run.fighter === 'Sleepy Sloth' ||
      ownedRelics.has('crit-shrapnel') ||
      ownedRelics.has('crit-echo') ||
      (run.attrs.bonusCritPct ?? 0) > 0,
    hasMarks: hasRealMarks,
    hasMarkPayoff,
    hasMultiMarks: hasMultiMarkSource(deadMines ? withoutWeapon(run, 'proximity-mine') : run),
    hasBolts: produced.has('bolts') || primaryLanes.has('bolts') || hasLabWeapon(run, 'rally-horn') || hasLabWeapon(run, 'overvolt-coil'),
    hasLinks: produced.has('links') || primaryLanes.has('links') || (run.attrs.startingLinks ?? 0) >= 2,
    hasShields: produced.has('shields') || primaryLanes.has('shields') || hasLabWeapon(run, 'aegis-ward'),
    hasSticky,
    hasNonBlastStickyPayoff: hasNonBlastStickyPayoff(run),
    hasGlass,
    hasSteel,
    hasOrchard,
    hasHarvestableOrchard,
    hasHealer,
    hasBoltGrower,
    hasSlotPower,
    hasUnevolvedWeapon,
    canTrackThreeTraits,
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
  if (profile.ownedRelics.has('pure-optics-rig')) {
    if (isRelicBlockedByPureOptics(r)) return true;
    if (id === 'tar-detonator' && !profile.hasNonBlastStickyPayoff) return true;
  }
  if (STICKY_PAYOFF_RELICS.has(id) && !profile.hasSticky) return true;
  if (id === 'kintsugi-gold' && !profile.hasGlass) return true;
  if (id === 'smelt-hammer' && !(profile.hasSteel && profile.hasBlast)) return true;
  if (id === 'miracle-fertilizer' && !profile.hasOrchard) return true;
  if (id === 'harvest-scythe' && !profile.hasHarvestableOrchard) return true;
  if (id === 'overheal-cannon' && !profile.hasHealer) return true;
  if ((id === 'chain-bounty' || id === 'target-surge') && !profile.hasMultiMarks) return true;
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
  if (id === 'bolt-surge' && !profile.hasBoltGrower) return true;
  if (id === 'gilded-deck' && profile.upgradedCards === 0) return true;
  if ((id === 'omega-anvil' || id === 'living-mountain') && !profile.hasSlotPower) return true;
  if (id === 'ascending-ladder' && !profile.canTrackThreeTraits) return true;
  if (id === 'master-anvil' && !profile.hasUnevolvedWeapon) return true;
  if (id === 'union-frostbite-shiv' && !profile.hasCrit) return true;
  if (r.from.length === 0 || SELF_ENABLING_RELIC_IDS.has(id)) return false;
  const hardFrom = r.from.filter(a => HARD_DEP_ATTRS.has(a));
  if (hardFrom.length === 0) return false;
  return !hardFrom.some(a => profile.produced.has(a));
};

// ─── Offer Scoring ───────────────────────────────────────────────────────────

const reject = (rejectReason: string): AutoBuyOfferScore => ({
  score: -Infinity,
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

  const profile = opts.profile ?? buildProfileFor(run);
  const ref = `${offer.kind}:${offer.itemId}`;
  const isOwnedWeaponUpgrade = offer.kind === 'weapon' && hasLabWeapon(run, offer.itemId);

  // Global price-clash guard (never cut your own primary/active damage lane in half — bypassed for in-place Lv 2–5 upgrades on already-owned weapons!)
  if (!isOwnedWeaponUpgrade && clashesWithBuildPrice(run, profile, ref)) {
    return reject('price_clash');
  }

  // Board-shrinker guard: never shrink a casual player's board below 12 (or below 9 on Panda/compact builds; bypassed when upgrading an owned weapon in place!)
  const shrink = isOwnedWeaponUpgrade ? 0 : (BOARD_SHRINK_DELTA[ref] ?? 0);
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
  if (offer.locked && offer.lockedFromPrevShop && profile.ownedRelics.has('cursed-hook')) score += 20;
  if (offer.signature) score += 40;
  if (offer.synergyCallout) score += 14;

  // ── 1. Weapons (New Weapons + In-Place Lv 1 → Lv 5 Upgrades!) ──
  if (offer.kind === 'weapon') {
    const w = LAB_WEAPON_MAP.get(offer.itemId);
    if (!w) return reject('unknown_weapon');
    if (profile.ownedRelics.has('pure-optics-rig') && PURE_OPTICS_BLOCKED_WEAPONS.has(w.id)) {
      return reject('pure_optics_locked');
    }

    const isOwned = hasLabWeapon(run, w.id);
    if (isOwned && !canUpgradeLabWeapon(run, w.id)) return reject('max_level');

    // Never buy Understudy onto a belt with 0 active (non-paused) weapons!
    const opticsDead = profile.ownedRelics.has('pure-optics-rig');
    const activeWeaponCount = run.weapons.filter(
      id => !(opticsDead && PURE_OPTICS_BLOCKED_WEAPONS.has(id))
    ).length;
    if (!isOwned && w.id === 'understudy' && activeWeaponCount === 0) return reject('understudy_slot0');
    // Never buy Field Stone on Panda (wastes 1 of 3 slots on 0-dmg expansion), Cairn Turtle (clutters Middle Spot 4), or wide boards
    if (!isOwned && w.id === 'field-stone' && (run.fighter === 'Panda' || run.fighter === 'Cairn Turtle' || profile.boardSize >= 15)) return reject('board_clutter');
    // Never buy Wild Card via Auto Buy (half-damage wilds can surprise/weaken casual builds)
    if (!isOwned && w.id === 'wild-card') return reject('half_dmg_wild');
    // Never buy World Brush on Emperor Penguin / Rainbow builds (paints whole board 1 color!)
    if (
      !isOwned &&
      w.id === 'world-brush' &&
      (run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow') || profile.consumed.has('rainbow'))
    ) {
      return reject('destroys_rainbow');
    }

    const maxW = maxLabWeaponsFor(run);
    if (!isOwned && run.weapons.length >= maxW) return reject('belt_full');

    // Generic `board` tag shouldn't inflate off-theme weapons as primary synergies on its own
    // ...and lanes Pure Optics Rig switches off (Blast, Fire) are never a reason to buy, nor the lane Auto-Buy names.
    const specificProduces = w.produces.filter(a => a !== 'board' && !(opticsDead && (a === 'blast' || a === 'fire')));
    const primaryMatch = specificProduces.find(a => profile.primaryLanes.has(a));
    const consumedMatch = specificProduces.find(a => profile.consumed.has(a));
    const producedMatch = specificProduces.find(a => profile.produced.has(a));
    const hitsPrimary = Boolean(primaryMatch);
    const hitsConsumed = Boolean(consumedMatch);
    const hitsProduced = Boolean(producedMatch);

    if (hitsPrimary) score += 26;
    if (hitsConsumed) score += 18;
    else if (hitsProduced) score += 10;

    const willDuplicate = canDuplicateShopOffer(run, offer);
    let upgradeToLevel: number | undefined;
    if (isOwned) {
      const curLv = getLabWeaponLevel(run, w.id);
      upgradeToLevel = Math.min(MAX_WEAPON_LEVEL, curLv + (willDuplicate ? 2 : 1));
      // Accelerating convex upgrade bonuses — Lv 4 -> Lv 5 capstone is a massive priority!
      const lvBonus = upgradeToLevel === 5 ? 52 : upgradeToLevel === 4 ? 38 : upgradeToLevel === 3 ? 32 : 26;
      const dupBonus = willDuplicate ? 14 : 0;
      const evoBonus = getLabWeaponEvoBranch(run, w.id) ? 14 : 0;
      const pandaFocus = run.fighter === 'Panda' ? 12 : 0;
      score += lvBonus + dupBonus + evoBonus + pandaFocus;
    } else {
      if (willDuplicate) {
        upgradeToLevel = 2;
        score += 18;
      }
      // Early belt-filling bonus ONLY for weapons that genuinely align with the build (or strong universal weapons)
      const wantWeapons = run.fighter === 'Bandit Raccoon' ? 7 : Math.min(4, maxW);
      if (run.weapons.length < wantWeapons && (hitsPrimary || hitsConsumed)) {
        score += run.fighter === 'Bandit Raccoon' ? 18 : 12;
      }
    }

    // Strong universal weapons even if their tag isn't on the hero card
    if (w.id === 'understudy' && activeWeaponCount >= 2) score += 22;
    if (w.id === 'pinata') score += 14;
    if (w.id === 'golden-goose' && run.fighter !== 'Emperor Penguin') score += 10;
    if (w.id === 'wild-card' && getLabWeaponEvoBranch(run, 'wild-card') !== 'A') score -= 12;
    if (w.id === 'keen-dagger' && run.fighter === 'Plump Pig') score -= 18; // −20% coins hurts Pig

    // Mild caution on fast-Match weapons for non-Fox players (penalty if slower than 8s)
    if (w.id === 'war-drum' && run.fighter !== 'Sly Fox') score -= 10;

    const matchedLane = primaryMatch ?? consumedMatch ?? producedMatch ?? specificProduces[0];
    let meta: AutoBuyReasonMeta;
    if (offer.locked) {
      meta = { reason: 'locked_pickup', matchedLane, ...(upgradeToLevel ? { upgradeToLevel } : {}) };
    } else if (isFreeGift) {
      meta = { reason: 'free_gift', matchedLane, ...(upgradeToLevel ? { upgradeToLevel } : {}) };
    } else if (isOwned && upgradeToLevel === MAX_WEAPON_LEVEL) {
      meta = { reason: 'weapon_capstone', matchedLane, upgradeToLevel };
    } else if (isOwned && upgradeToLevel !== undefined) {
      meta = { reason: 'weapon_upgrade', matchedLane, upgradeToLevel };
    } else if (hitsPrimary || hitsConsumed || hitsProduced) {
      meta = { reason: 'primary_weapon', matchedLane, ...(upgradeToLevel ? { upgradeToLevel } : {}) };
    } else {
      meta = { reason: 'universal_weapon', matchedLane, ...(upgradeToLevel ? { upgradeToLevel } : {}) };
    }

    return { score, meta };
  }

  // ── 2. Crafts (Deck & Board-Tile Upgrades) ──
  if (offer.kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(offer.itemId);
    if (!c) return reject('unknown_craft');
    if (profile.ownedRelics.has('pure-optics-rig') && PURE_OPTICS_BLOCKED_CRAFTS.has(c.id)) {
      return reject('pure_optics_locked');
    }
    // Same-shelf buys (Pure Optics Rig, a board shrink) can leave a craft with nothing to do.
    if (!labCraftHasEffect(run, c.id)) return reject('craft_no_effect');

    // Never repaint 8 cards one color on Emperor Penguin / Rainbow builds!
    if (c.id === 'craft-repaint-8' && (run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow'))) {
      return reject('destroys_rainbow');
    }
    if (c.startingLinksGain && (run.attrs.startingLinks ?? 0) >= maxEffectiveStartingLinks(run)) {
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
        if (
          !profile.hasSticky &&
          !run.relics.some(
            r => STICKY_PAYOFF_RELICS.has(r) && !(r === 'sticky-shrapnel' && profile.ownedRelics.has('pure-optics-rig'))
          )
        ) {
          return reject('no_sticky_synergy');
        }
        score += 36;
        break;
      case 'craft-steel-2':
        if (!profile.hasBlast) return reject('no_steel_synergy');
        score += profile.ownedRelics.has('smelt-hammer') ? 46 : 18;
        break;
      case 'craft-repaint-8':
        if (
          (run.fighter === 'Ember Tiger' && !profile.ownedRelics.has('pure-optics-rig')) ||
          profile.hasFire ||
          hasLabWeapon(run, 'paint-roller')
        ) {
          score += 32;
        } else {
          score -= 6;
        }
        break;
      case 'craft-bolt-8':
        if (!profile.hasBolts) return reject('no_bolt_synergy');
        score += 38;
        break;
      case 'craft-mark-6':
        if (!profile.hasMarkPayoff) return reject('no_marks_synergy');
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

    const opticsDeadCraft = profile.ownedRelics.has('pure-optics-rig');
    const liveCraftTags = c.tags?.filter(a => a !== 'board' && !(opticsDeadCraft && (a === 'blast' || a === 'fire')));
    const craftPrimaryLane = liveCraftTags?.find(a => profile.primaryLanes.has(a));
    const craftBuildLane = liveCraftTags?.find(a => profile.produced.has(a) || profile.consumed.has(a));
    const craftMatchedLane = craftPrimaryLane ?? craftBuildLane ?? liveCraftTags?.[0];
    const meta: AutoBuyReasonMeta = offer.locked
      ? { reason: 'locked_pickup', matchedLane: craftMatchedLane, craftId: c.id }
      : isFreeGift
        ? { reason: 'free_gift', matchedLane: craftMatchedLane, craftId: c.id }
        : c.boardTileStamp
          ? { reason: 'tile_forge', matchedLane: craftMatchedLane, craftId: c.id }
          : { reason: 'deck_craft', matchedLane: craftMatchedLane, craftId: c.id };

    return { score, targetSlot, meta };
  }

  // ── 3. Relics ──
  const r = LAB_RELIC_MAP.get(offer.itemId);
  if (!r) return reject('unknown_relic');

  if (ALWAYS_SKIP_RELIC_IDS.has(r.id)) return reject('unsafe_relic');
  if (isDeadRelic(r.id, profile)) return reject('dead_relic');
  if (r.id === 'union-painted-pinata' && (run.fighter === 'Emperor Penguin' || profile.primaryLanes.has('rainbow'))) {
    return reject('destroys_rainbow');
  }

  // Heart-costing relic safety (Duplicator Mirror charges item heart cost ONCE, matching engine.ts!)
  const baseHeartCost = RELIC_HEART_COST[r.id] ?? 0;
  if (baseHeartCost > 0) {
    const totalHeartCost = baseHeartCost;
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
  if (r.id === 'color-waltz') {
    // Needs 3 same-color Matches in a row: Rainbows only pause it, so it fights every Rainbow / Chameleon build.
    if (
      run.fighter === 'Emperor Penguin' ||
      (run.fighter === 'Ember Tiger' && !profile.ownedRelics.has('pure-optics-rig')) ||
      profile.primaryLanes.has('rainbow') ||
      profile.ownedRelics.has('rainbow-focus') ||
      profile.ownedRelics.has('chameleon-crown')
    ) {
      return reject('purist_clash');
    }
  }
  if (r.id === 'chameleon-crown') {
    if ((run.fighter === 'Ember Tiger' && !profile.ownedRelics.has('pure-optics-rig')) || profile.hasFire) return reject('purist_clash');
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
      score += profile.hasUnevolvedWeapon ? 44 : 10;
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

  const opticsDeadRelic = profile.ownedRelics.has('pure-optics-rig');
  const liveRelicLane = (a: LabAttrId) =>
    a !== 'board' && !(opticsDeadRelic && (a === 'blast' || a === 'fire'));
  const matchedLane =
    topGiftLane ??
    toPrimary ??
    fromPrimary ??
    toConsumed ??
    fromProduced ??
    r.to.find(liveRelicLane) ??
    r.from.find(liveRelicLane);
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
  } else if (r.id === 'phoenix-feather' || r.id === 'nine-lives' || r.id === 'immortal-bloom') {
    meta = { reason: 'survival_gem', matchedLane };
  } else if (r.id === 'black-market' || r.id === 'piggy-bank' || r.id === 'treasure-map' || r.id === 'lucky-clover') {
    meta = { reason: 'econ_gem', matchedLane };
  } else {
    meta = { reason: 'power_gem', matchedLane };
  }

  return { score, meta };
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

  if (bestBuy) return bestBuy;

  // 2. Nothing worth buying on the current shelf — decide whether rolling is smart & safe
  const hasUnlockedSlot = shop.offers.some(o => o.sold || !o.locked);
  if (!hasUnlockedSlot) return null;

  if (!canRollLabShop(run)) return null;

  // Never let Bone Dice drain hearts into danger (handles multi-stack heart cost AND free rolls)!
  const rollHearts = labRollHearts(run);
  if (rollHearts > 0 && (run.hearts - rollHearts < 5 || shop.rerolls >= 1 || ctx.paidRollsUsed >= 1)) return null;

  const isFreeRoll = shop.freeRerollsLeft > 0;
  const rollMeta = (cost: number, wasFree: boolean): AutoBuyReasonMeta =>
    dodgedItemName
      ? { reason: 'roll_dodged_danger', dodgedItemName, wasFreeRoll: wasFree, rollCost: cost }
      : wasFree
        ? { reason: 'roll_free', wasFreeRoll: true, rollCost: 0 }
        : { reason: 'roll_paid', wasFreeRoll: false, rollCost: cost };

  if (isFreeRoll) {
    // Don't waste a free roll if you're totally broke (Black Market only grants a 0¢ gift on the opening shelf, rerolls === 0!)
    if (spendableCoins >= 12) {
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
