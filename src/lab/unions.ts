/**
 * Summit Peak Composable Two-Phase Weapon × Weapon Union Engine (Master Plan v3 §5.1–5.2).
 *
 * 100% pure, deterministic TypeScript — zero React imports, ZERO banned words.
 *
 * Architecture:
 *  - Phase 1 (`ENABLE_ALL_666_UNIONS = false`): 36 Self-Fuses (`A + A = Super A`) + 24 Iconic Handcrafted
 *    Cross-Unions (`60` curated Unions).
 *  - Phase 3 (`ENABLE_ALL_666_UNIONS = true`): Full universal `C(36,2) + 36 = 666` Composable Unions
 *    built from one deterministic, acyclic `{ delivery, payload }` grammar!
 *  - Every single one of all `666` pairs passes Mom-copy linting: <= 12 words, 1 plain-English sentence,
 *    Green `+` / Red `−` polarity, and ZERO banned jargon/math-soup.
 */
import type { IconName } from '@/components/Icon';
import { getLabFighterPassive, LAB_WEAPONS, LAB_WEAPON_MAP, LAB_WEAPON_UNIONS } from './catalog';
import type { LabRunState, LabWeaponDef, LabWeaponSlot, LabWeaponUnionDef } from './types';

// ─── Feature Toggle & Economy Constants ──────────────────────────────────────

/** Phase 1 default = false (60 curated Self + Iconic Unions). Flip to true in Phase 3 for all 666! */
export const ENABLE_ALL_666_UNIONS = false;

export const LAB_SELF_FUSE_FEE = 30;
export const LAB_CROSS_FUSE_FEE = 40;
export const LAB_MAX_UNIONS_PER_SLOT = 1;
export const UNION_MAX_DESC_WORDS = 12;

/** Strict player-facing lexical banlist synced with `scripts/validate-summit-peak.ts` & `labItemBullets.test.ts`. */
export const UNION_BANNED_COPY_REGEX =
  /(catch:|downside:|penalty:|tradeoff:|burning the gambit|\bgambit\b|\bdimensions?\b|\battributes?\b|\b[1-5]d\b|\/dim\b|\bpink\b|\bgraces?\b|\binactivity\b|rare\+|\bset damage\b|\beffect damage\b|\bHP\b|\bdmg\b|\bslot power\b|\bprocs?\b|\bKO\b|\btrios?\b|\bricochet\b|\bovershield\b|\breroll\b|\brelic\b|\bpts\b|\bperm\b|\bmult\b|\bevo\b|\bcompound\w*\b)/i;

// ─── Types ───────────────────────────────────────────────────────────────────

export interface UnionGrammarRule {
  /** Primary trigger / delivery channel (always acyclic: delivery -> payload). */
  deliveryWeaponId: string;
  /** Secondary payoff / payload channel. */
  payloadWeaponId: string;
  /** Hard per-Set proc cap guaranteeing finite loop-free termination. */
  maxProcsPerSet: number;
  /** Acyclic guard flag — union effects never re-trigger themselves. */
  acyclicGuard: true;
}

export interface LabComposedUnion extends LabWeaponUnionDef {
  /** Canonical sorted key (`idA+idB`) making `composeAnyWeaponUnion(A, B) === composeAnyWeaponUnion(B, A)`. */
  pairKey: string;
  isCuratedPhase1: boolean;
  greenText: string;
  redText?: string;
  fee: number;
  rule: UnionGrammarRule;
}

export interface CanFuseResult {
  ok: boolean;
  reason?: string;
  isSelfFuse: boolean;
  fee: number;
  union: LabComposedUnion | null;
}

export interface UnionPreview {
  union: LabComposedUnion;
  fee: number;
  isSelfFuse: boolean;
  preservedEvolutions: readonly ('A' | 'B')[];
  greenText: string;
  redText?: string;
  slotsFreed: 1;
}

export interface FuseWeaponSlotsResult {
  ok: boolean;
  reason?: string;
  run: LabRunState;
  fusedSlot: LabWeaponSlot | null;
  union: LabComposedUnion | null;
  coinsSpent: number;
  slotsFreed: number;
}

export interface BuyAndFuseOption {
  partnerSlot: LabWeaponSlot;
  union: LabComposedUnion;
  isSelfFuse: boolean;
  fuseFee: number;
  totalCost: number;
  canAfford: boolean;
}

export interface BuyAndFuseResult {
  eligible: boolean;
  isBeltFull: boolean;
  beltCount: number;
  maxWeapons: number;
  matches: BuyAndFuseOption[];
}

export interface UnionLintIssue {
  unionId: string;
  pairKey: string;
  issue: string;
}

// ─── All 36 Curated Self-Fuses (`A + A = Super A`) ───────────────────────────

interface SelfFuseSpec {
  name?: string;
  desc: string;
  redText?: string;
}

const SELF_FUSE_SPECS: Readonly<Record<string, SelfFuseSpec>> = {
  'link-stone': { desc: 'Weaves 2 Links every Set; snapped Links hit for +16 each.' },
  'blast-powder': { name: 'Siege Mortar', desc: '60% chance to blast a full 3x3 crater for double damage.' },
  'flint-spark': { desc: '60% chance to burn 4 neighbors and leave +4 Spot Power.' },
  'paint-roller': { desc: 'Paints 3 touching cards your color for +14 Card Power each.' },
  'falling-tiles': { desc: 'Falling cards gain +10 power per row and turn Gold.' },
  'neat-freak': { desc: 'Sorts the board; touching Sets add +55 damage and +30% Blast.' },
  'field-stone': { desc: 'Expands board by +6 cards and stamps +6 bottom Spot Power.', redText: '+6 Cards' },
  magnet: { desc: 'Keeps 4 Marked cards on board; matching any deals +45 damage.' },
  'war-drum': { desc: 'Fast Sets add +12 damage per Streak and +10 card power.' },
  'keen-dagger': { desc: 'Adds +45% Crit chance; one-shape Sets gain +45% extra Crit.' },
  snowball: { desc: 'Clean Sets add +6 Snowball damage all climb.', redText: 'Halves on Mistake' },
  'mirror-splitter': { desc: 'Places 4 Mirrors that bend Lasers 90 degrees for double damage.' },
  'oil-canister': { desc: 'Coats 4 spots in Oil Slick; igniting burns for double damage.' },
  'mirror-shard': { desc: 'Reusing any spot stamps +8 permanent Spot Power onto it.' },
  'prismatic-ray': { desc: 'Adds +60% Laser chance (2 Lasers on Rainbows) for +24 each.' },
  'chaos-shard': { desc: 'Adds +70% Bounce chance across 6 cards for +20 damage each.' },
  'rally-horn': { desc: 'All-Bolt Sets add +12 Bolt Charge and refill 2 Bolt cards.' },
  pinata: { desc: 'Hangs 2 Piñatas; cracking either pays +80 damage and +24 coins.' },
  'greedy-chest': { desc: 'Chest grows +30 damage and +10 coins every safe Set.' },
  'aegis-ward': { desc: 'Starts with 4 Shields; each adds +16 damage and +30% Laser.' },
  'trash-compactor': { desc: 'Shrinks board to 6 cards for +40 damage and +50% Blast.', redText: '−6 Cards' },
  'crossbow-sight': { desc: 'Adds +50% Crit chance; Marked cards deal triple Crit damage.' },
  'bowling-ball': { desc: 'Bowled lines hit +24 per card; aligned Strikes score +110 damage.' },
  'card-lasso': { desc: 'Every card caught inside your box adds +20 damage and +10 power.' },
  'twin-seed': { desc: '60% Twin refill chance; popping any Twin deals +60 damage.' },
  'golden-goose': { desc: 'Every safe Set turns 2 cards Holo or Gold.', redText: 'Matching Egg breaks it' },
  'clone-mirror': { desc: 'Copies your last card onto 4 spots; 30% copies the whole board.' },
  'proximity-mine': { desc: 'Plants 4 Mine cards that chain-blast all 8 cards around them.' },
  'bonsai-sapling': { desc: 'Ripens in 3 safe Sets for +50% damage all climb.' },
  'wild-card': { desc: '10% Full Wildcard chance adding +8 extra seconds.', redText: 'Half Damage' },
  'echo-stone': { desc: 'Adds +50% Echo chance to auto-match free extra Sets.', redText: '−10% Damage' },
  'prism-compass': { desc: 'All-Different Sets add +30% Laser and +30% Blast all climb.' },
  'overvolt-coil': { desc: 'All-Bolt Sets refill 5 Bolts, 2 Links, and +70% Bounce.' },
  'sniper-lens': { desc: 'Adds +60% Crit chance; every Crit stamps +6 Spot Power.' },
  understudy: { desc: 'Fires the weapon on its left 3 times every Set.', redText: 'Idle in Slot 1' },
  'world-brush': { desc: '50% chance to shift board toward 3rd card and +6 Spot.' },
};

const canonicalPairKey = (idA: string, idB: string): string =>
  idA <= idB ? `${idA}+${idB}` : `${idB}+${idA}`;

export const LAB_SELF_UNIONS: readonly LabComposedUnion[] = LAB_WEAPONS.map(w => {
  const spec = SELF_FUSE_SPECS[w.id] ?? {
    desc: `Doubles ${w.name} power inside 1 belt slot.`,
  };
  return {
    id: `union-self-${w.id}`,
    pairKey: canonicalPairKey(w.id, w.id),
    parentA: w.id,
    parentB: w.id,
    name: spec.name ?? `Super ${w.name}`,
    desc: spec.desc,
    greenText: spec.desc,
    ...(spec.redText ? { redText: spec.redText } : null),
    icon: w.icon,
    accent: w.accent,
    isSelfFuse: true,
    isCuratedPhase1: true,
    fee: LAB_SELF_FUSE_FEE,
    delivery: w.unionFacets?.delivery,
    payload: w.unionFacets?.payload,
    rule: {
      deliveryWeaponId: w.id,
      payloadWeaponId: w.id,
      maxProcsPerSet: 4,
      acyclicGuard: true,
    },
  };
});

const SELF_UNION_MAP: ReadonlyMap<string, LabComposedUnion> = new Map(
  LAB_SELF_UNIONS.map(u => [u.parentA, u])
);

// ─── All 24 Phase-1 Iconic Handcrafted Cross-Unions ──────────────────────────

export const LAB_ICONIC_CROSS_UNIONS: readonly LabComposedUnion[] = LAB_WEAPON_UNIONS.map(u => {
  const wA = LAB_WEAPON_MAP.get(u.parentA);
  const wB = LAB_WEAPON_MAP.get(u.parentB);
  const redText = wA?.tradeoffLabel ?? wB?.tradeoffLabel;
  return {
    ...u,
    pairKey: canonicalPairKey(u.parentA, u.parentB),
    isSelfFuse: false,
    isCuratedPhase1: true,
    greenText: u.desc,
    ...(redText ? { redText } : null),
    fee: LAB_CROSS_FUSE_FEE,
    delivery: wA?.unionFacets?.delivery,
    payload: wB?.unionFacets?.payload,
    rule: {
      deliveryWeaponId: u.parentA,
      payloadWeaponId: u.parentB,
      maxProcsPerSet: 3,
      acyclicGuard: true,
    },
  };
});

const ICONIC_UNION_BY_PAIR: ReadonlyMap<string, LabComposedUnion> = new Map(
  LAB_ICONIC_CROSS_UNIONS.map(u => [u.pairKey, u])
);

// ─── Composable `{ delivery, payload }` Grammar for ALL 666 Pairs ────────────

interface WeaponGrammarFacet {
  /** Short evocative prefix word for composed union names. */
  prefix: string;
  /** Short evocative suffix word for composed union names. */
  suffix: string;
  /** Higher priority weapon serves as the delivery trigger; lower serves as payload. */
  deliveryRank: number;
  /** Plain-English trigger subject (2–3 words). */
  deliverySubject: string;
  /** Grammatical plurality of `deliverySubject` for spotless English agreement. */
  plural: boolean;
  /** Plain-English `[singularVerbClause, pluralVerbClause]` (5–7 words, zero banned words!). */
  payload: readonly [string, string];
}

const WEAPON_GRAMMAR: Readonly<Record<string, WeaponGrammarFacet>> = {
  'link-stone': {
    prefix: 'Linked',
    suffix: 'Tether',
    deliveryRank: 20,
    deliverySubject: 'Snapped Links',
    plural: true,
    payload: ['weaves 2 fresh Links on board.', 'weave 2 fresh Links on board.'],
  },
  'blast-powder': {
    prefix: 'Blast',
    suffix: 'Mortar',
    deliveryRank: 18,
    deliverySubject: 'Every Blast',
    plural: false,
    payload: ['fires 1 free fresh Blast.', 'fire 1 free fresh Blast.'],
  },
  'flint-spark': {
    prefix: 'Ember',
    suffix: 'Spark',
    deliveryRank: 17,
    deliverySubject: 'Every Fire',
    plural: false,
    payload: ['burns 2 neighbors for +16 damage.', 'burn 2 neighbors for +16 damage.'],
  },
  'paint-roller': {
    prefix: 'Painted',
    suffix: 'Brush',
    deliveryRank: 22,
    deliverySubject: 'Painted Sets',
    plural: true,
    payload: ['paints 2 nearby cards your color.', 'paint 2 nearby cards your color.'],
  },
  'falling-tiles': {
    prefix: 'Cascade',
    suffix: 'Drop',
    deliveryRank: 25,
    deliverySubject: 'Falling cards',
    plural: true,
    payload: ['adds +8 power to dropped cards.', 'add +8 power to dropped cards.'],
  },
  'neat-freak': {
    prefix: 'Tidy',
    suffix: 'Sweep',
    deliveryRank: 24,
    deliverySubject: 'Touching Sets',
    plural: true,
    payload: ['adds +30 damage and +15% Blast.', 'add +30 damage and +15% Blast.'],
  },
  'field-stone': {
    prefix: 'Sprawl',
    suffix: 'Monolith',
    deliveryRank: 28,
    deliverySubject: 'Row Sets',
    plural: true,
    payload: ['stamps +5 Spot Power on bottom row.', 'stamp +5 Spot Power on bottom row.'],
  },
  magnet: {
    prefix: 'Marked',
    suffix: 'Magnet',
    deliveryRank: 21,
    deliverySubject: 'Marked Sets',
    plural: true,
    payload: ['Marks 2 cards for +25 damage.', 'Mark 2 cards for +25 damage.'],
  },
  'war-drum': {
    prefix: 'Blitz',
    suffix: 'Drum',
    deliveryRank: 30,
    deliverySubject: 'Fast Sets',
    plural: true,
    payload: ['adds +10 Streak damage this floor.', 'add +10 Streak damage this floor.'],
  },
  'keen-dagger': {
    prefix: 'Keen',
    suffix: 'Blade',
    deliveryRank: 16,
    deliverySubject: 'One-shape Sets',
    plural: true,
    payload: ['adds +25% Crit chance this floor.', 'add +25% Crit chance this floor.'],
  },
  snowball: {
    prefix: 'Frost',
    suffix: 'Avalanche',
    deliveryRank: 15,
    deliverySubject: 'Clean Sets',
    plural: true,
    payload: ['adds +5 Snowball damage all climb.', 'add +5 Snowball damage all climb.'],
  },
  'mirror-splitter': {
    prefix: 'Refracted',
    suffix: 'Mirror',
    deliveryRank: 23,
    deliverySubject: 'Bent Lasers',
    plural: true,
    payload: ['places 2 Mirrors boosting Lasers +50%.', 'place 2 Mirrors boosting Lasers +50%.'],
  },
  'oil-canister': {
    prefix: 'Slick',
    suffix: 'Drum',
    deliveryRank: 26,
    deliverySubject: 'Burning Oil',
    plural: false,
    payload: ['coats 2 spots in Oil Slick.', 'coat 2 spots in Oil Slick.'],
  },
  'mirror-shard': {
    prefix: 'Anvil',
    suffix: 'Socket',
    deliveryRank: 27,
    deliverySubject: 'Reused spots',
    plural: true,
    payload: ['stamps +5 permanent Spot Power.', 'stamp +5 permanent Spot Power.'],
  },
  'prismatic-ray': {
    prefix: 'Prism',
    suffix: 'Beam',
    deliveryRank: 19,
    deliverySubject: 'Every Laser',
    plural: false,
    payload: ['fires 1 free fresh Laser.', 'fire 1 free fresh Laser.'],
  },
  'chaos-shard': {
    prefix: 'Pinball',
    suffix: 'Shard',
    deliveryRank: 14,
    deliverySubject: 'Every Bounce',
    plural: false,
    payload: ['bounces lightning across 4 cards.', 'bounce lightning across 4 cards.'],
  },
  'rally-horn': {
    prefix: 'Storm',
    suffix: 'Horn',
    deliveryRank: 32,
    deliverySubject: 'All-Bolt Sets',
    plural: true,
    payload: ['adds +8 Bolt Charge all climb.', 'add +8 Bolt Charge all climb.'],
  },
  pinata: {
    prefix: 'Festive',
    suffix: 'Piñata',
    deliveryRank: 29,
    deliverySubject: 'Cracked Piñatas',
    plural: true,
    payload: ['pays +12 coins and +35 damage.', 'pay +12 coins and +35 damage.'],
  },
  'greedy-chest': {
    prefix: 'Vault',
    suffix: 'Chest',
    deliveryRank: 31,
    deliverySubject: 'Opened Chests',
    plural: true,
    payload: ['grows Chest +20 damage and +6 coins.', 'grow Chest +20 damage and +6 coins.'],
  },
  'aegis-ward': {
    prefix: 'Bulwark',
    suffix: 'Aegis',
    deliveryRank: 13,
    deliverySubject: 'Held Shields',
    plural: true,
    payload: ['grants +1 Shield and +15% Laser.', 'grant +1 Shield and +15% Laser.'],
  },
  'trash-compactor': {
    prefix: 'Crushed',
    suffix: 'Press',
    deliveryRank: 12,
    deliverySubject: 'Compact Sets',
    plural: true,
    payload: ['deals +30 damage and +25% Blast.', 'deal +30 damage and +25% Blast.'],
  },
  'crossbow-sight': {
    prefix: 'Deadeye',
    suffix: 'Sight',
    deliveryRank: 11,
    deliverySubject: 'Marked Crits',
    plural: true,
    payload: ['makes Marked cards always Crit.', 'make Marked cards always Crit.'],
  },
  'bowling-ball': {
    prefix: 'Strike',
    suffix: 'Ball',
    deliveryRank: 33,
    deliverySubject: 'Bowled lines',
    plural: true,
    payload: ['bowls the whole row for +16 each.', 'bowl the whole row for +16 each.'],
  },
  'card-lasso': {
    prefix: 'Corral',
    suffix: 'Lasso',
    deliveryRank: 34,
    deliverySubject: 'Lassoed cards',
    plural: true,
    payload: ['adds +12 power to caught cards.', 'add +12 power to caught cards.'],
  },
  'twin-seed': {
    prefix: 'Twin',
    suffix: 'Seed',
    deliveryRank: 35,
    deliverySubject: 'Popped Twins',
    plural: true,
    payload: ['spawns 1 Twin for +30 damage.', 'spawn 1 Twin for +30 damage.'],
  },
  'golden-goose': {
    prefix: 'Gilded',
    suffix: 'Goose',
    deliveryRank: 36,
    deliverySubject: 'Safe Egg Sets',
    plural: true,
    payload: ['turns 1 card Holo or Gold.', 'turn 1 card Holo or Gold.'],
  },
  'clone-mirror': {
    prefix: 'Mirage',
    suffix: 'Mirror',
    deliveryRank: 10,
    deliverySubject: 'Cloned Sets',
    plural: true,
    payload: ['copies your 3rd card onto 2 spots.', 'copy your 3rd card onto 2 spots.'],
  },
  'proximity-mine': {
    prefix: 'Seismic',
    suffix: 'Mine',
    deliveryRank: 27,
    deliverySubject: 'Mine blasts',
    plural: true,
    payload: ['plants 1 Mine blasting 8 neighbors.', 'plant 1 Mine blasting 8 neighbors.'],
  },
  'bonsai-sapling': {
    prefix: 'Grove',
    suffix: 'Bonsai',
    deliveryRank: 37,
    deliverySubject: 'Ripe Bonsais',
    plural: true,
    payload: ['adds +20% damage all climb.', 'add +20% damage all climb.'],
  },
  'wild-card': {
    prefix: 'Joker',
    suffix: 'Wild',
    deliveryRank: 38,
    deliverySubject: 'Wildcard Sets',
    plural: true,
    payload: ['adds +4 extra seconds on match.', 'add +4 extra seconds on match.'],
  },
  'echo-stone': {
    prefix: 'Sonic',
    suffix: 'Echo',
    deliveryRank: 9,
    deliverySubject: 'Every Echo',
    plural: false,
    payload: ['adds +25% Echo chance this floor.', 'add +25% Echo chance this floor.'],
  },
  'prism-compass': {
    prefix: 'Zenith',
    suffix: 'Compass',
    deliveryRank: 39,
    deliverySubject: 'All-Different Sets',
    plural: true,
    payload: ['adds +15% Laser and Blast all climb.', 'add +15% Laser and Blast all climb.'],
  },
  'overvolt-coil': {
    prefix: 'Arc',
    suffix: 'Coil',
    deliveryRank: 8,
    deliverySubject: 'Bolt storms',
    plural: true,
    payload: ['refills 3 Bolts and +35% Bounce.', 'refill 3 Bolts and +35% Bounce.'],
  },
  'sniper-lens': {
    prefix: 'Apex',
    suffix: 'Lens',
    deliveryRank: 7,
    deliverySubject: 'Every Crit',
    plural: false,
    payload: ['adds +30% Crit and +3 Spot Power.', 'add +30% Crit and +3 Spot Power.'],
  },
  understudy: {
    prefix: 'Encore',
    suffix: 'Stage',
    deliveryRank: 6,
    deliverySubject: 'Copied gear',
    plural: false,
    payload: ['fires your left weapon 1 extra time.', 'fire your left weapon 1 extra time.'],
  },
  'world-brush': {
    prefix: 'Mural',
    suffix: 'Palette',
    deliveryRank: 5,
    deliverySubject: 'Board shifts',
    plural: true,
    payload: ['shifts 2 cards and stamps +3 Spot.', 'shift 2 cards and stamp +3 Spot.'],
  },
};

const resolveWeaponDef = (weaponOrId: LabWeaponDef | string): LabWeaponDef | null =>
  typeof weaponOrId === 'string' ? LAB_WEAPON_MAP.get(weaponOrId) ?? null : weaponOrId;

/**
 * Deterministically composes a valid, loop-free, <=12-word Union for ANY two weapons
 * in the 36-weapon roster (`C(36,2) + 36 = 666` pairs!).
 * Order-independent: `composeAnyWeaponUnion(A, B)` === `composeAnyWeaponUnion(B, A)`.
 */
export const composeAnyWeaponUnion = (
  weaponA: LabWeaponDef | string,
  weaponB: LabWeaponDef | string
): LabComposedUnion | null => {
  const a = resolveWeaponDef(weaponA);
  const b = resolveWeaponDef(weaponB);
  if (!a || !b) return null;

  // 1. Self-Fuse (`A + A`)
  if (a.id === b.id) {
    return SELF_UNION_MAP.get(a.id) ?? null;
  }

  // 2. Phase-1 Curated Iconic Cross-Union (`24` handcrafted pairs)
  const key = canonicalPairKey(a.id, b.id);
  const curated = ICONIC_UNION_BY_PAIR.get(key);
  if (curated) return curated;

  // 3. Deterministic Composable `{ delivery, payload }` Grammar (remaining 606 pairs!)
  const fA = WEAPON_GRAMMAR[a.id];
  const fB = WEAPON_GRAMMAR[b.id];

  // Pick canonical delivery vs payload ordering (higher deliveryRank drives trigger; tie-break by id)
  const aLeads =
    (fA?.deliveryRank ?? 0) > (fB?.deliveryRank ?? 0) ||
    ((fA?.deliveryRank ?? 0) === (fB?.deliveryRank ?? 0) && a.id < b.id);

  const deliveryW = aLeads ? a : b;
  const payloadW = aLeads ? b : a;
  const dFacet = WEAPON_GRAMMAR[deliveryW.id];
  const pFacet = WEAPON_GRAMMAR[payloadW.id];

  const prefix = dFacet?.prefix ?? deliveryW.name.split(' ')[0];
  let suffix = pFacet?.suffix ?? payloadW.name.split(' ').slice(-1)[0];
  // Avoid redundant names like "Mirror Mirror" or "Drum Drum"
  if (prefix.toLowerCase() === suffix.toLowerCase()) {
    suffix = 'Core';
  }
  const name = `${prefix} ${suffix}`;

  const subject = dFacet?.deliverySubject ?? deliveryW.name;
  const verb = pFacet ? pFacet.payload[dFacet?.plural ? 1 : 0] : 'boosts your next wave.';
  const desc = `${subject} ${verb}`;
  const redText = deliveryW.tradeoffLabel ?? payloadW.tradeoffLabel;

  return {
    id: `union-comp-${key.replace('+', '--')}`,
    pairKey: key,
    parentA: deliveryW.id,
    parentB: payloadW.id,
    name,
    desc,
    greenText: desc,
    ...(redText ? { redText } : null),
    icon: deliveryW.icon as IconName,
    accent: deliveryW.accent,
    isSelfFuse: false,
    isCuratedPhase1: false,
    fee: LAB_CROSS_FUSE_FEE,
    delivery: deliveryW.unionFacets?.delivery,
    payload: payloadW.unionFacets?.payload,
    rule: {
      deliveryWeaponId: deliveryW.id,
      payloadWeaponId: payloadW.id,
      maxProcsPerSet: 3,
      acyclicGuard: true,
    },
  };
};

/** Returns all 60 Phase-1 curated Unions (36 Self-Fuses + 24 Iconic Cross-Unions). */
export const getPhase1Unions = (): LabComposedUnion[] => [
  ...LAB_SELF_UNIONS,
  ...LAB_ICONIC_CROSS_UNIONS,
];

/** Generates and returns ALL 666 unique unordered Weapon × Weapon pairs (`36` Self + `630` Cross). */
export const getAll666Unions = (): LabComposedUnion[] => {
  const out: LabComposedUnion[] = [];
  for (let i = 0; i < LAB_WEAPONS.length; i++) {
    for (let j = i; j < LAB_WEAPONS.length; j++) {
      const u = composeAnyWeaponUnion(LAB_WEAPONS[i], LAB_WEAPONS[j]);
      if (u) out.push(u);
    }
  }
  return out;
};

// ─── Belt Normalization & Slot Fusion APIs ───────────────────────────────────

/** Ensures a run has concrete `LabWeaponSlot[]` synced with `run.weapons` & `run.evolvedBranches`. */
export const normalizeWeaponSlots = (
  run: Pick<LabRunState, 'weapons' | 'weaponSlots' | 'evolvedWeapons' | 'evolvedBranches'>
): LabWeaponSlot[] => {
  if (run.weaponSlots && run.weaponSlots.length > 0) {
    return run.weaponSlots.map(s => ({ ...s }));
  }
  return run.weapons.map((id, idx) => ({
    uid: `slot-${idx}-${id}`,
    id,
    evolvedBranch:
      run.evolvedBranches?.[id] ?? (run.evolvedWeapons.includes(id) ? 'A' : undefined),
  }));
};

const isWeaponEvolvedForRun = (
  slot: LabWeaponSlot,
  run?: Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'> | null
): boolean =>
  Boolean(
    slot.evolvedBranch ||
      run?.evolvedBranches?.[slot.id] ||
      run?.evolvedWeapons.includes(slot.id)
  );

/**
 * Checks whether two belt weapon slots can fuse cleanly:
 *  - Hard cap: 1 union per slot (already-fused slots cannot fuse again!).
 *  - Self-Fuse (`A + A`): NO Mastery/Evolution required (`30¢`).
 *  - Cross-Fuse (`A + B`): requires >= 1 parent evolved (`40¢`), and respects `allowAll666` flag!
 */
export const canFuseWeaponSlots = (
  slotA: LabWeaponSlot,
  slotB: LabWeaponSlot,
  allowAll666OrRun: boolean | Pick<LabRunState, 'evolvedWeapons' | 'evolvedBranches'> = ENABLE_ALL_666_UNIONS,
  allowAll666Explicit?: boolean
): CanFuseResult => {
  const runCtx = typeof allowAll666OrRun === 'object' ? allowAll666OrRun : null;
  const allowAll666 =
    allowAll666Explicit ??
    (typeof allowAll666OrRun === 'boolean' ? allowAll666OrRun : ENABLE_ALL_666_UNIONS);

  if (slotA.uid === slotB.uid) {
    return { ok: false, reason: 'Cannot fuse a weapon slot with itself.', isSelfFuse: false, fee: 0, union: null };
  }
  if (slotA.unionId || slotB.unionId) {
    return {
      ok: false,
      reason: 'A fused weapon cannot fuse again (max 1 Union per slot).',
      isSelfFuse: slotA.id === slotB.id,
      fee: 0,
      union: null,
    };
  }
  if (!LAB_WEAPON_MAP.has(slotA.id) || !LAB_WEAPON_MAP.has(slotB.id)) {
    return { ok: false, reason: 'Unknown weapon in belt slot.', isSelfFuse: false, fee: 0, union: null };
  }

  const isSelfFuse = slotA.id === slotB.id;
  const union = composeAnyWeaponUnion(slotA.id, slotB.id);
  if (!union) {
    return { ok: false, reason: 'No valid Union found.', isSelfFuse, fee: 0, union: null };
  }

  if (isSelfFuse) {
    return { ok: true, isSelfFuse: true, fee: LAB_SELF_FUSE_FEE, union };
  }

  // Cross-Fuse requires at least 1 evolved parent!
  const parentEvolved =
    isWeaponEvolvedForRun(slotA, runCtx) || isWeaponEvolvedForRun(slotB, runCtx);
  if (!parentEvolved) {
    return {
      ok: false,
      reason: 'Evolve at least 1 of these two weapons before Cross-Fusing.',
      isSelfFuse: false,
      fee: LAB_CROSS_FUSE_FEE,
      union,
    };
  }

  // Phase 1 gate: only the 24 curated Iconic Cross-Unions unlock unless `allowAll666` is enabled!
  if (!allowAll666 && !union.isCuratedPhase1) {
    return {
      ok: false,
      reason: 'This Cross-Union unlocks with Universal Fusion.',
      isSelfFuse: false,
      fee: LAB_CROSS_FUSE_FEE,
      union,
    };
  }

  return { ok: true, isSelfFuse: false, fee: LAB_CROSS_FUSE_FEE, union };
};

/** Builds a crisp 1-card Union preview showing Green `+` / Red `−`, fee, preserved evolutions & freed slot. */
export const getUnionPreview = (
  slotA: LabWeaponSlot,
  slotB: LabWeaponSlot,
  allowAll666 = ENABLE_ALL_666_UNIONS
): UnionPreview | null => {
  if (slotA.uid === slotB.uid || slotA.unionId || slotB.unionId) return null;
  const union = composeAnyWeaponUnion(slotA.id, slotB.id);
  if (!union) return null;
  if (!union.isSelfFuse && !allowAll666 && !union.isCuratedPhase1) return null;

  const preservedEvolutions: ('A' | 'B')[] = [];
  if (slotA.evolvedBranch) preservedEvolutions.push(slotA.evolvedBranch);
  if (slotB.evolvedBranch) preservedEvolutions.push(slotB.evolvedBranch);

  return {
    union,
    fee: union.fee,
    isSelfFuse: Boolean(union.isSelfFuse),
    preservedEvolutions,
    greenText: union.greenText,
    redText: union.redText,
    slotsFreed: 1,
  };
};

/**
 * Fuses two weapon slots on the player's belt into 1 Union slot (`2 -> 1`, freeing 1 belt slot!).
 *  - Hard cap: `1` union per slot.
 *  - Preserves evolution branches (`evolvedBranch` + `run.evolvedWeapons` / `run.evolvedBranches`).
 *  - Deducts `fee` (defaults to `30¢` self-fuse / `40¢` cross-fuse).
 */
export const fuseWeaponSlots = (
  run: LabRunState,
  uidA: string,
  uidB: string,
  fee?: number,
  allowAll666 = ENABLE_ALL_666_UNIONS
): FuseWeaponSlotsResult => {
  const slots = normalizeWeaponSlots(run);
  const idxA = slots.findIndex(s => s.uid === uidA);
  const idxB = slots.findIndex(s => s.uid === uidB);
  if (idxA < 0 || idxB < 0) {
    return {
      ok: false,
      reason: 'Weapon slot not found on belt.',
      run,
      fusedSlot: null,
      union: null,
      coinsSpent: 0,
      slotsFreed: 0,
    };
  }

  const slotA = slots[idxA];
  const slotB = slots[idxB];
  const check = canFuseWeaponSlots(slotA, slotB, run, allowAll666);
  if (!check.ok || !check.union) {
    return {
      ok: false,
      reason: check.reason,
      run,
      fusedSlot: null,
      union: null,
      coinsSpent: 0,
      slotsFreed: 0,
    };
  }

  const effectiveFee = fee ?? check.fee;
  if (run.coins < effectiveFee) {
    return {
      ok: false,
      reason: `Need ${effectiveFee} coins to fuse.`,
      run,
      fusedSlot: null,
      union: check.union,
      coinsSpent: 0,
      slotsFreed: 0,
    };
  }

  // Preserve evolution branch cleanly from either parent!
  const preservedBranch =
    slotA.evolvedBranch ??
    slotB.evolvedBranch ??
    run.evolvedBranches?.[slotA.id] ??
    run.evolvedBranches?.[slotB.id];

  const fusedSlot: LabWeaponSlot = {
    uid: `union-${slotA.uid}-${slotB.uid}`,
    id: check.union.parentA,
    unionPartnerId: check.union.parentB,
    unionId: check.union.id,
    unionName: check.union.name,
    ...(preservedBranch ? { evolvedBranch: preservedBranch } : null),
  };

  // Replace earlier index with fused slot, remove the second index -> frees 1 belt slot!
  const keepIdx = Math.min(idxA, idxB);
  const dropIdx = Math.max(idxA, idxB);
  const nextSlots = [...slots];
  nextSlots[keepIdx] = fusedSlot;
  nextSlots.splice(dropIdx, 1);

  const evolvedSet = new Set(run.evolvedWeapons);
  if (slotA.evolvedBranch) evolvedSet.add(slotA.id);
  if (slotB.evolvedBranch) evolvedSet.add(slotB.id);

  const nextEvolvedBranches: Record<string, 'A' | 'B'> = { ...(run.evolvedBranches ?? {}) };
  if (slotA.evolvedBranch) nextEvolvedBranches[slotA.id] = slotA.evolvedBranch;
  if (slotB.evolvedBranch) nextEvolvedBranches[slotB.id] = slotB.evolvedBranch;

  const nextRun: LabRunState = {
    ...run,
    coins: run.coins - effectiveFee,
    weaponSlots: nextSlots,
    weapons: nextSlots.map(s => s.id),
    evolvedWeapons: [...evolvedSet],
    evolvedBranches: nextEvolvedBranches,
  };

  return {
    ok: true,
    run: nextRun,
    fusedSlot,
    union: check.union,
    coinsSpent: effectiveFee,
    slotsFreed: 1,
  };
};

/**
 * Full-belt `Buy & Fuse` checker (works on 6/6 default, Panda 3/3, Raccoon 9/9, or any belt!).
 * Evaluates every belt partner that can fuse with an offered Shop weapon on purchase.
 */
export const canBuyAndFuse = (
  run: LabRunState,
  offeredWeaponId: string,
  offerPrice?: number,
  allowAll666 = ENABLE_ALL_666_UNIONS
): BuyAndFuseResult => {
  const weapon = LAB_WEAPON_MAP.get(offeredWeaponId);
  const slots = normalizeWeaponSlots(run);
  const maxWeapons = run.maxWeapons ?? getLabFighterPassive(run.fighter).maxWeapons ?? 6;
  const isBeltFull = slots.length >= maxWeapons;

  if (!weapon) {
    return { eligible: false, isBeltFull, beltCount: slots.length, maxWeapons, matches: [] };
  }

  const price = offerPrice ?? weapon.price;
  const virtualOfferSlot: LabWeaponSlot = {
    uid: `shop-offer-${offeredWeaponId}`,
    id: offeredWeaponId,
    evolvedBranch:
      run.evolvedBranches?.[offeredWeaponId] ??
      (run.evolvedWeapons.includes(offeredWeaponId) ? 'A' : undefined),
  };

  const matches: BuyAndFuseOption[] = [];
  for (const partner of slots) {
    const check = canFuseWeaponSlots(partner, virtualOfferSlot, run, allowAll666);
    if (!check.ok || !check.union) continue;
    const totalCost = price + check.fee;
    const canAfford =
      run.coins >= totalCost ||
      Boolean(run.bloodShopHearts && run.maxHearts > 1 && run.coins >= check.fee);
    matches.push({
      partnerSlot: partner,
      union: check.union,
      isSelfFuse: check.isSelfFuse,
      fuseFee: check.fee,
      totalCost,
      canAfford,
    });
  }

  return {
    eligible: matches.length > 0,
    isBeltFull,
    beltCount: slots.length,
    maxWeapons,
    matches,
  };
};

// ─── Automated Mom-Copy Linter Across All 666 Pairs ──────────────────────────

const wordCount = (s: string): number => s.trim().split(/\s+/).filter(Boolean).length;

/** Validates a single Union against the <=12-word & zero-banned-words Mom readability standard. */
export const lintUnionCopy = (union: LabComposedUnion): UnionLintIssue[] => {
  const issues: UnionLintIssue[] = [];
  const push = (issue: string) =>
    issues.push({ unionId: union.id, pairKey: union.pairKey, issue });

  if (!union.name.trim()) push('Empty union name.');
  if (!union.desc.trim()) push('Empty union description.');

  const wc = wordCount(union.desc);
  if (wc > UNION_MAX_DESC_WORDS) {
    push(`Description exceeds ${UNION_MAX_DESC_WORDS} words (${wc}): "${union.desc}"`);
  }

  const bannedName = union.name.match(UNION_BANNED_COPY_REGEX);
  if (bannedName) {
    push(`Banned term "${bannedName[0]}" in name "${union.name}"`);
  }

  const bannedDesc = union.desc.match(UNION_BANNED_COPY_REGEX);
  if (bannedDesc) {
    push(`Banned term "${bannedDesc[0]}" in desc "${union.desc}"`);
  }

  if (union.redText) {
    const redWc = wordCount(union.redText);
    if (redWc > 8) {
      push(`Red line exceeds 8 words (${redWc}): "${union.redText}"`);
    }
    const bannedRed = union.redText.match(UNION_BANNED_COPY_REGEX);
    if (bannedRed) {
      push(`Banned term "${bannedRed[0]}" in redText "${union.redText}"`);
    }
  }

  if (!union.rule.acyclicGuard || union.rule.maxProcsPerSet <= 0) {
    push('Union rule missing acyclic termination guard.');
  }

  return issues;
};

/** Runs the automated Mom-copy & loop-safety linter across ALL 666 weapon pairs. */
export const lintAll666Unions = (): { totalChecked: number; issues: UnionLintIssue[] } => {
  const all = getAll666Unions();
  const issues: UnionLintIssue[] = [];
  for (const u of all) {
    issues.push(...lintUnionCopy(u));
  }
  return { totalChecked: all.length, issues };
};
