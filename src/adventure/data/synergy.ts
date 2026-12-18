/**
 * The 30-Node Granular Synergy Graph & Armory Filter Metadata for all 69 Armory Weapons.
 *
 * Replaces the legacy 15-node passive `+0.5 dmg per stack` filler hooks with a dense,
 * build-defining 30-node graph (20 Core Mechanic nodes + 10 Granular Card Trait nodes,
 * promoting `time` and `shields` alongside `streaks` and `vitality`) where every weapon
 * & evolution declares explicit, 100% mechanically honest `enables`, `payoffs`, and
 * Brotato `anti` (tradeoff) edges. See `docs/build-and-evolution-philosophy.md`.
 *
 * Single source of truth consumed by:
 *  - Combat engine (`engine/run.ts`, `engine/fight.ts`, `rules/engine.ts`)
 *  - Weapon UI (`WeaponExplainer.tsx`, Armory Synergy filters, Spire offers)
 *  - Auto-build & Synergy scoring (`loadout.ts`, `loadoutPresets.ts`)
 *  - Synergy Graph Linter (`scripts/validate-synergies.ts`)
 *  - Balance fingerprints (`src/analytics/balanceFingerprints.ts`)
 */
import type {
  FightMetrics,
  SynergyAttrDef,
  SynergyAttrId,
  SynergyCounters,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  WeaponEvolutionDef,
  WeaponSynergyProfile,
} from '../types';
import {
  LEGACY_SYNERGY_ATTR_MAP,
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_ID_SET,
  createEmptySynergyCounters,
  createInitialSynergyCounters,
  isLegacySynergyAttrId,
  isSynergyAttrId,
  normalizeSynergyCounters,
  normalizeSynergyId,
  type LegacySynergyAttrId,
} from './synergyIds';

export type {
  LegacySynergyAttrId,
  SynergyAttrDef,
  SynergyAttrId,
  SynergyCounters,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  WeaponSynergyProfile,
};

export {
  LEGACY_SYNERGY_ATTR_MAP,
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_ID_SET,
  createEmptySynergyCounters,
  createInitialSynergyCounters,
  isLegacySynergyAttrId,
  isSynergyAttrId,
  normalizeSynergyCounters,
  normalizeSynergyId,
};

/** Canonical visual & copy metadata for all 30 Synergy Graph nodes (30/30 verified ICON_REGISTRY keys). */
type AttrRow = readonly [
  id: SynergyAttrId,
  label: string,
  icon: SynergyAttrDef['icon'],
  color: string,
  paleBg: string,
  description: string,
  antiDescription: string,
  opts?: { filterGroup?: SynergyFilterGroupId | null; filterLabel?: string },
];

const ATTR_ROWS: readonly AttrRow[] = [
  ["destruction", "Blast", "lorc/bright-explosion", "#EA580C", "#FFEDD5",
    "Explosions, lasers, ricochets, and collateral card clears.",
    "Shield cards from blasts or convert blasts into heals/marks."],
  ["board_wipe", "Board Wipe", "skoll/nuclear-bomb", "#DC2626", "#FEE2E2",
    "Shatter the entire board (including Sticky cards) and deal fresh.",
    "Anchor or cancel a wipe to bank its power into a single mega-hit."],
  ["field_size", "Field Size", "lorc/field", "#15803D", "#DCFCE7",
    "Grow the board up to 21 cards for mega-field builds.",
    "Shrink the board down to 6 cards (2×3) for hyper-dense compact builds.", { filterLabel: "Field" }],
  ["board_power", "Board Power", "lorc/anvil-impact", "#A16207", "#FEF9C3",
    "Temporary Card Power (bonus damage on current cards) vs. permanent Board-Slot Power (bonus damage that stays on board spots all fight).",
    "Drain all board & card power at once to unleash a single burst or heal."],
  ["sticky", "Sticky", "delapouite/sticky-boot", "#854D0E", "#FEF3C7",
    "Multi-hit cards (Piñata, Tar Pit, Chained stays) that stay on the board and pay huge when cracked.",
    "Melt or strip stickiness off cards instantly for speed or burst."],
  ["marks", "Marks", "lorc/archery-target", "#E11D48", "#FFE4E6",
    "All Marked cards — Marker & generic Marks (stacking up to 5 per card), Wanted cards, Piñatas, Greedy Chests, Hot Potatoes, and lifted Curses.",
    "Purge or detonate every Mark on the board at once for an instant payoff."],
  ["burn", "Burn", "lorc/campfire", "#C2410C", "#FFEDD5",
    "Ignite cards into instant synchronous fire cascades.",
    "Quench/extinguish fires for steam bursts, healing, or time freeze."],
  ["links", "Links", "lorc/linked-rings", "#0F766E", "#CCFBF1",
    "Persistent links between board positions that pull partners down together.",
    "Sever/snap all active Links at once for lightning damage or wipes."],
  ["holo", "Holo", "delapouite/sparkles", "#7C3AED", "#F3E8FF",
    "Holographic cards (+4 base & ×1.2) that supercharge every Match.",
    "Shatter or drain Holo cards into permanent scaling, coins, or max hearts."],
  ["echoes", "Echoes", "lorc/echo-ripples", "#2563EB", "#DBEAFE",
    "Every auto-matched Echo Match (including Axolotl’s Big Scoop — firing all on-match rules) & doubled weapon triggers.",
    "Suppress or bank Echoes into one colossal multiplied manual Match."],
  ["parries", "Parries", "lorc/shield-reflect", "#0369A1", "#E0F2FE",
    "Counters, Perfect Gold-Zone Counters, and enemy attack windows.",
    "Intentionally skip a parry or take a hit to unleash massive counter/grudge power."],
  ["streaks", "Speed & Combo", "lorc/power-lightning", "#1D4ED8", "#DBEAFE",
    "Fast Matches, clean streaks, and universal Speed Combo steps.",
    "Reset your Combo/streak or play slowly (Patience) to cash in huge bursts.", { filterLabel: "Speed" }],
  ["time", "Time / Clock", "lorc/hourglass", "#0284C7", "#E0F2FE",
    "Time gains, clock slow, freeze, and Patience windows (converts to bonus damage on untimed levels).",
    "Spend seconds off the fight clock (or moves on untimed levels) for massive bursts, wipes, or echoes.", { filterLabel: "Time" }],
  ["hazards", "Hazards", "lorc/time-bomb", "#991B1B", "#FEE2E2",
    "Self-inflicted or enemy traps, curses, thorns, fuses, fog, frost, and duds.",
    "Cleanse/banish all hazards on board, turning each erased hazard into power."],
  ["coins", "Coins", "lorc/crown-coin", "#B45309", "#FEF3C7",
    "Battle coins and Gold cards earned mid-fight.",
    "Spend/burn battle coins mid-fight to buy massive damage, wipes, or heals."],
  ["shields", "Overshield", "lorc/checked-shield", "#2563EB", "#DBEAFE",
    "Overshields (persistent or wave) that block any 1 heart loss — mistakes, traps, bombs, thorns, or foe strikes.",
    "Shatter or spend your own Overshields to unleash massive retaliatory bursts."],
  ["hints", "Hints", "lorc/light-bulb", "#854D0E", "#FEF9C3",
    "Manual Hints held, gained, and spent.",
    "Burn/forfeit Hints (or fight unhinted at 0 Hints) for permanent scaling."],
  ["vitality", "Healing", "lorc/shining-heart", "#BE123C", "#FFE4E6",
    "Healing hearts and full-heart Overshield triggers.",
    "Sacrifice current Hearts for field growth, massive bursts, or echoes."],
  ["max_hearts", "Max Hearts", "zeromancer/heart-plus", "#9F1239", "#FFE4E6",
    "Permanently raise Max Hearts and scale your build off total heart capacity.",
    "Cut your Max Hearts (Brotato glass-cannon pact) for runaway damage."],
  ["evolutions", "Evolutions", "lorc/crystal-shine", "#DF5A00", "#FFEDD5",
    "Shared per-fight EVO Counter (+1 per evolution trigger) powering additive, squared, cubed, and exponential payoffs.",
    "Cash in your EVO Counter or suppress other evolutions to supercharge a totally different system.", { filterGroup: null }],
  ["prism", "Prism", "lorc/rainbow-star", "#9333EA", "#F3E8FF",
    "Rainbow Matches (all 3 different colors).",
    "Single-difference Matches (only 1 trait differs) — the exact opposite of Rainbows."],
  ["color_orange", "Orange", "lorc/sun", "#DF5A00", "#FFEDD5",
    "All-Orange Matches and Orange card board-sculpting.",
    "Banish Orange from refills or penalize Orange for huge non-Orange payoffs.", { filterGroup: "color", filterLabel: "Color" }],
  ["color_blue", "Blue", "sbed/water-drop", "#007ED9", "#E0F2FE",
    "All-Blue Matches and Blue card board-sculpting.",
    "Banish Blue from refills or drain Blue cards to overheat the board.", { filterGroup: "color", filterLabel: "Color" }],
  ["color_purple", "Purple", "lorc/crystal-shine", "#940E65", "#FCE7F3",
    "All-Purple Matches and Purple card board-sculpting.",
    "Banish Purple from refills or shatter Purple cards for raw damage/coins.", { filterGroup: "color", filterLabel: "Color" }],
  ["shape_circle", "Circles", "delapouite/plain-circle", "#0D9488", "#CCFBF1",
    "All-Circle Matches and Circle card board-sculpting.",
    "Banish Circles from refills or shatter Circles for blasts and wipes.", { filterGroup: "shape", filterLabel: "Shape" }],
  ["shape_triangle", "Triangles", "delapouite/triangle-target", "#4F46E5", "#E0E7FF",
    "All-Triangle Matches and Triangle card board-sculpting.",
    "Banish Triangles from refills or sacrifice Triangles for defense/utility.", { filterGroup: "shape", filterLabel: "Shape" }],
  ["shape_bolt", "Bolts", "sbed/electric", "#B45309", "#FEF3C7",
    "All-Bolt Matches and Bolt card board-sculpting.",
    "Ground/banish Bolts from refills or discharge all Bolts into one shockwave.", { filterGroup: "shape", filterLabel: "Shape" }],
  ["number_diff", "1-2-3", "delapouite/dice-six-faces-three", "#0891B2", "#CFFAFE",
    "All-different number Matches (1-2-3) and balanced-number refills.",
    "Collapse board numbers into identical counts or penalize 1-2-3 to fuel Same-Number.", { filterGroup: "number", filterLabel: "Number" }],
  ["number_same", "Same #", "lorc/cubes", "#4338CA", "#E0E7FF",
    "Same-number Matches (all 1s, all 2s, or all 3s) and count-locking refills.",
    "Forbid Same-Number refills or break same-number streaks to charge 1-2-3 bursts.", { filterGroup: "number", filterLabel: "Number" }],
  ["shading", "Shading", "lorc/layered-armor", "#6D28D9", "#EDE9FE",
    "Self-trigger Shading / Shading Surges on any 3+ trait board for huge payoffs.",
    "Quench/flatten Shading back to Solid to trigger relief bursts, heals, or wipes."],
];

export const SYNERGY_ATTR_META: Readonly<Record<SynergyAttrId, SynergyAttrDef>> = Object.fromEntries(
  ATTR_ROWS.map(([id, label, icon, color, paleBg, description, antiDescription, opts]) => [
    id,
    {
      id,
      label,
      ...(opts?.filterGroup === null ? {} : { filterGroup: opts?.filterGroup ?? (id as SynergyFilterGroupId) }),
      filterLabel: opts?.filterLabel ?? label,
      icon,
      color,
      paleBg,
      description,
      antiDescription,
    },
  ])
) as Record<SynergyAttrId, SynergyAttrDef>;

const coreGroup = (attr: SynergyAttrId): SynergyFilterGroupDef => {
  const m = SYNERGY_ATTR_META[attr];
  if (!m.filterGroup) {
    throw new Error(`Synergy node '${attr}' has no Armory filterGroup`);
  }
  return {
    id: m.filterGroup,
    label: m.filterLabel,
    icon: m.icon,
    color: m.color,
    paleBg: m.paleBg,
    attrs: [attr],
  };
};

/**
 * 25 compact Armory filter group chips (20 Core + Prism + Color + Shape + Number + Shading).
 * Tapping `Color`, `Shape`, or `Number` expands inline granular sub-chips in the Armory bar.
 */
export const SYNERGY_FILTER_GROUPS: readonly SynergyFilterGroupDef[] = [
  // 20 Core Mechanic Filter Chips
  coreGroup('destruction'),
  coreGroup('board_wipe'),
  coreGroup('field_size'),
  coreGroup('board_power'),
  coreGroup('sticky'),
  coreGroup('marks'),
  coreGroup('burn'),
  coreGroup('links'),
  coreGroup('holo'),
  coreGroup('echoes'),
  coreGroup('parries'),
  coreGroup('streaks'),
  coreGroup('time'),
  coreGroup('hazards'),
  coreGroup('coins'),
  coreGroup('shields'),
  coreGroup('hints'),
  coreGroup('vitality'),
  coreGroup('max_hearts'),
  // 5 Card Trait Filter Chips (3 expandable)
  coreGroup('prism'),
  {
    id: 'color',
    label: 'Color',
    icon: 'delapouite/palette',
    color: '#DF5A00',
    paleBg: '#FFEDD5',
    attrs: ['color_orange', 'color_blue', 'color_purple'],
    expandable: true,
  },
  {
    id: 'shape',
    label: 'Shape',
    icon: 'delapouite/puzzle',
    color: '#0D9488',
    paleBg: '#CCFBF1',
    attrs: ['shape_circle', 'shape_triangle', 'shape_bolt'],
    expandable: true,
  },
  {
    id: 'number',
    label: 'Number',
    icon: 'delapouite/rolling-dices',
    color: '#0891B2',
    paleBg: '#CFFAFE',
    attrs: ['number_diff', 'number_same'],
    expandable: true,
  },
  coreGroup('shading'),
] as const;

export const SYNERGY_FILTER_GROUP_MAP: Readonly<Record<SynergyFilterGroupId, SynergyFilterGroupDef>> =
  Object.fromEntries(SYNERGY_FILTER_GROUPS.map(g => [g.id, g])) as Record<SynergyFilterGroupId, SynergyFilterGroupDef>;

/** Map any granular `SynergyAttrId` to its parent Armory filter group chip (undefined for graph-only nodes like `'evolutions'`). */
export const filterGroupForAttr = (attr: SynergyAttrId): SynergyFilterGroupId | undefined =>
  SYNERGY_ATTR_META[attr].filterGroup;

/** Expand a mix of parent filter groups (`color`, `shape`, `number`) and granular nodes into deduplicated `SynergyAttrId`s. */
export const expandFilterGroups = (
  selection: readonly (SynergyFilterGroupId | SynergyAttrId | LegacySynergyAttrId)[]
): SynergyAttrId[] => {
  const out = new Set<SynergyAttrId>();
  for (const item of selection) {
    if (Object.prototype.hasOwnProperty.call(SYNERGY_FILTER_GROUP_MAP, item)) {
      for (const a of SYNERGY_FILTER_GROUP_MAP[item as SynergyFilterGroupId].attrs) out.add(a);
    } else {
      const norm = normalizeSynergyId(item);
      if (norm && Object.prototype.hasOwnProperty.call(SYNERGY_ATTR_META, norm)) {
        out.add(norm);
      }
    }
  }
  return [...out];
};

export const createInitialFightMetrics = (boardSize = 12): FightMetrics => ({
  synergy: createInitialSynergyCounters(boardSize),
  synergyPeak: createInitialSynergyCounters(boardSize),
  sets: 0,
  rainbows: 0,
  sameColorSets: 0,
  colorSets: { red: 0, green: 0, purple: 0 },
  sameShapeSets: 0,
  oneDiffSets: 0,
  sameRowSets: 0,
  numberOnlyDiffSets: 0,
  numberTriadSets: 0,
  purityChains: 0,
  threeStepPurities: 0,
  maxBaseDamage: 0,
  maxSingleHit: 0,
  maxOverkill: 0,
  maxBoardSize: boardSize,
  minBoardSize: boardSize,
  maxCardsDestroyedInSet: 0,
  maxCleanStreak: 0,
  maxCombo: 0,
  quickSets: 0,
  patientSets: 0,
  surgeSets: 0,
  hintedSets: 0,
  hintsUsed: 0,
  heals: 0,
  overheals: 0,
  heartsLost: 0,
  mistakes: 0,
  blasts: 0,
  lasers: 0,
  burns: 0,
  cardsBurned: 0,
  ricochets: 0,
  maxRicochetChain: 0,
  echoes: 0,
  doubleEchoes: 0,
  linksCreated: 0,
  linksDestroyed: 0,
  powerCards: 0,
  goldCards: 0,
  holoCards: 0,
  bonusCardsMatched: 0,
  pinatasBroken: 0,
  stickyBroken: 0,
  boardWipes: 0,
  wipesCancelled: 0,
  coinsSpent: 0,
  shadingTriggered: 0,
  shadingQuenched: 0,
  evosEndedEarly: 0,
  parriesSkipped: 0,
  slotPowerAdded: 0,
  trapsDefused: 0,
  parries: 0,
  perfectParries: 0,
  timeGainedSec: 0,
  doubledTriggers: 0,
  simplifies: 0,
  freezes: 0,
  evolutionsTriggered: 0,
  maxSimultaneousEvos: 0,
  distinctWeaponsEvolved: 0,
  weaponEvos: {},
  trickPayouts: {},
  ownTriggers: {},
});

// ─── Structured 30-Node Profiles for all 60 Armory Weapons ───────────────────

const profile = (
  weaponId: string,
  enables: readonly SynergyAttrId[],
  payoffs: readonly SynergyAttrId[],
  anti: readonly SynergyAttrId[] = []
): WeaponSynergyProfile => ({
  weaponId,
  enables,
  payoffs,
  anti,
  produces: enables,
  consumes: payoffs,
});

/**
 * Base-level 30-Node Synergy Graph profiles covering all 60 Armory weapons.
 * Every tag is 100% mechanically honest to the weapon's base runtime behavior;
 * playstyle-defining mechanics live directly in weapon data (`adventureWeapons.ts` /
 * `weaponTuning.ts`) and 1-sentence evolutions (`weaponEvolutions.ts`).
 */
export const WEAPON_SYNERGY_PROFILES: Readonly<Record<string, WeaponSynergyProfile>> = {
  // ── 1. Damage (9) ──
  'blast-powder': profile('blast-powder', ['destruction'], ['shape_circle', 'destruction']),
  'rainbow-charm': profile('rainbow-charm', ['prism'], ['prism']),
  'flint-spark': profile('flint-spark', ['burn', 'board_power'], ['color_orange', 'burn']),
  'prismatic-ray': profile('prismatic-ray', ['destruction'], ['destruction']),
  'chaos-shard': profile('chaos-shard', ['destruction'], ['destruction']),
  'war-drum': profile('war-drum', ['streaks', 'board_power'], ['streaks']),
  'rally-horn': profile('rally-horn', ['streaks'], ['shape_bolt', 'streaks']),
  pinata: profile('pinata', ['sticky', 'marks'], ['sticky', 'marks']),
  'amplifier-coil': profile('amplifier-coil', ['echoes'], ['echoes']),
  'card-lasso': profile('card-lasso', [], ['field_size']),
  'bowling-ball': profile('bowling-ball', ['destruction'], ['destruction', 'field_size']),

  // ── 2. Tricks (10) ──
  magnet: profile('magnet', ['marks'], ['marks']),
  'bounty-poster': profile('bounty-poster', ['marks'], ['marks']),
  'mirror-shard': profile('mirror-shard', ['board_power'], ['board_power']),
  'odd-one-out': profile('odd-one-out', [], ['prism'], ['prism']),
  'collectors-album': profile('collectors-album', ['prism'], ['prism']),
  snowball: profile('snowball', ['streaks'], ['streaks']),
  'glass-sword': profile('glass-sword', ['streaks'], ['streaks', 'parries', 'prism']),
  'devils-bargain': profile('devils-bargain', [], ['max_hearts', 'vitality'], ['max_hearts', 'vitality']),
  tightrope: profile('tightrope', ['streaks'], ['streaks']),
  understudy: profile('understudy', ['echoes'], ['echoes']),
  'board-pendulum': profile('board-pendulum', ['destruction', 'streaks'], ['streaks']),
  'long-shot': profile('long-shot', [], ['field_size']),
  'bingo-card': profile('bingo-card', ['destruction'], ['destruction']),
  'polar-opposites': profile('polar-opposites', [], ['color_orange', 'color_blue', 'color_purple', 'shape_circle', 'shape_triangle', 'shape_bolt']),

  // ── 3. Board Gambles (12) ──
  'cursed-idol': profile('cursed-idol', ['hazards', 'marks'], ['hazards', 'marks']),
  'chain-gang': profile('chain-gang', ['sticky', 'links'], ['sticky', 'links']),
  'thorn-bush': profile('thorn-bush', ['hazards'], ['hazards', 'vitality'], ['vitality']),
  rust: profile('rust', ['coins', 'hazards', 'board_power'], ['coins', 'hazards']),
  'tar-pit': profile('tar-pit', ['sticky', 'hazards'], ['sticky', 'hazards']),
  decoy: profile('decoy', [], ['prism'], ['prism']),
  'long-fuse': profile('long-fuse', ['burn', 'hazards'], ['burn', 'hazards']),
  'ice-block': profile('ice-block', ['holo', 'hazards', 'board_power', 'time'], ['holo', 'hazards']),
  'greedy-chest': profile('greedy-chest', ['marks', 'coins'], ['marks', 'coins']),
  'hot-potato': profile('hot-potato', ['marks', 'burn'], ['marks', 'burn']),
  'twin-seed': profile('twin-seed', ['destruction'], ['destruction']),
  'fog-lantern': profile('fog-lantern', ['hazards', 'board_power', 'holo'], ['hazards']),
  'trash-compactor': profile('trash-compactor', ['board_wipe', 'destruction'], ['field_size', 'board_wipe'], ['field_size']),
  'giant-card': profile('giant-card', [], ['field_size'], ['field_size']),
  'golden-goose': profile('golden-goose', ['holo', 'coins'], ['holo', 'coins']),

  // ── 4. Board (4) ──
  'field-stone': profile('field-stone', ['field_size'], ['field_size']),
  'growth-seed': profile('growth-seed', ['field_size', 'board_power'], ['field_size', 'shape_circle']),
  'clarity-lens': profile('clarity-lens', ['prism'], ['prism']),
  'wild-card': profile('wild-card', ['holo', 'prism', 'board_power'], ['holo', 'prism']),
  'falling-tiles': profile('falling-tiles', ['board_power'], ['board_power']),
  'paint-roller': profile('paint-roller', ['board_power', 'color_orange', 'color_blue', 'color_purple'], ['color_orange', 'color_blue', 'color_purple']),
  'neat-freak': profile('neat-freak', [], ['color_orange', 'color_blue', 'color_purple']),
  'keystone-crown': profile('keystone-crown', ['hints'], ['hints']),

  // ── 5. Survival: Hearts & Overshields (5) ──
  'mending-charm': profile('mending-charm', ['vitality', 'shields'], ['vitality', 'shields']),
  'life-vessel': profile('life-vessel', ['max_hearts', 'vitality'], ['max_hearts']),
  'life-link': profile('life-link', ['max_hearts', 'shields', 'destruction', 'links'], ['vitality', 'shields'], ['vitality']),
  'soul-harvest': profile('soul-harvest', ['vitality', 'destruction'], ['destruction', 'vitality']),
  'revenge-linker': profile('revenge-linker', ['links', 'destruction'], ['hazards', 'vitality'], ['vitality']),

  // ── 6. Insight: Hints & Coins (4) ──
  'seeker-lens': profile('seeker-lens', ['hints'], ['hints']),
  'crystal-orb': profile('crystal-orb', ['hints', 'time'], ['hints']),
  'fortunes-favor': profile('fortunes-favor', ['coins'], ['coins']),
  'fortunes-blessing': profile('fortunes-blessing', ['coins', 'hints'], ['coins']),

  // ── 7. Tempo: Time & Evolutions (5) ──
  'chrono-shard': profile('chrono-shard', ['time'], ['time']),
  'time-drop': profile('time-drop', ['time'], ['time']),
  'temporal-rift': profile('temporal-rift', ['time', 'echoes'], ['time', 'echoes']),
  'catalyst-prism': profile('catalyst-prism', ['holo', 'prism', 'evolutions'], ['prism', 'holo']),
  'encore-mask': profile('encore-mask', ['echoes', 'time'], ['echoes', 'evolutions']),

  // ── 8. Chains: Echoes & Links (7) ──
  'echo-stone': profile('echo-stone', ['echoes'], ['echoes']),
  'chain-reaction': profile('chain-reaction', ['echoes'], ['echoes']),
  'cascade-core': profile('cascade-core', ['echoes', 'burn'], ['echoes', 'burn']),
  connector: profile('connector', ['links'], ['links']),
  'web-weaver': profile('web-weaver', ['links'], ['links']),
  'neural-network': profile('neural-network', ['links'], ['links']),
  'echo-chamber': profile('echo-chamber', ['links', 'time'], ['links']),
};

const EMPTY_PROFILE = (weaponId: string): WeaponSynergyProfile => profile(weaponId, [], [], []);

export const getWeaponSynergyProfile = (weaponId: string): WeaponSynergyProfile =>
  WEAPON_SYNERGY_PROFILES[weaponId] ?? EMPTY_PROFILE(weaponId);

/**
 * All distinct Synergy attributes a weapon touches (`enables ∪ payoffs ∪ anti ∪ amplifies`).
 * When `beltWeaponIds` is provided and `weaponId === 'understudy'`, dynamically mirrors
 * Understudy's left neighbor's Synergy attributes in belt order.
 */
export const weaponSynergyAttrs = (
  weaponId: string,
  beltWeaponIds?: readonly string[]
): SynergyAttrId[] => {
  const p = getWeaponSynergyProfile(weaponId);
  const out = new Set<SynergyAttrId>([...p.enables, ...p.payoffs, ...p.anti, ...(p.amplifies ?? [])]);
  if (weaponId === 'understudy' && beltWeaponIds && beltWeaponIds.length > 1) {
    const idx = beltWeaponIds.indexOf('understudy');
    const leftId = idx > 0 ? beltWeaponIds[idx - 1] : undefined;
    if (leftId && leftId !== 'understudy') {
      for (const a of weaponSynergyAttrs(leftId)) out.add(a);
    }
  }
  return [...out];
};

/**
 * Synergy attributes shared between `candidateWeaponId` and any weapon in `otherWeaponIds`.
 * Powers Armory `Synergy Match` filters, `WeaponExplainer` belt-match glow, Spire offers, and `autoBuildLoadout`.
 */
export const beltSynergyOverlap = (
  candidateWeaponId: string,
  otherWeaponIds: readonly string[]
): SynergyAttrId[] => {
  const candSet = new Set<SynergyAttrId>(weaponSynergyAttrs(candidateWeaponId, otherWeaponIds));
  const shared = new Set<SynergyAttrId>();
  for (const oid of otherWeaponIds) {
    if (oid === candidateWeaponId) continue;
    for (const a of weaponSynergyAttrs(oid, otherWeaponIds)) {
      if (candSet.has(a)) shared.add(a);
    }
  }
  return [...shared];
};

export interface SynergyBeltLink {
  attr: SynergyAttrId;
  meta: SynergyAttrDef;
  count: number;
  weaponIds: string[];
}

/** All granular nodes touched by a single evolution (`enables ∪ payoffs ∪ anti ∪ synergyTags`). */
export const evolutionSynergyAttrs = (evo: WeaponEvolutionDef): SynergyAttrId[] => [
  ...new Set<SynergyAttrId>([
    ...(evo.enables ?? []),
    ...(evo.payoffs ?? []),
    ...(evo.anti ?? []),
    ...evo.synergyTags,
  ]),
];

/**
 * Determine whether a weapon (base OR any of its evolutions) matches ALL currently
 * selected Armory filter groups/nodes, and return which evolutions match so the
 * Armory card can highlight the bridging evolution(s).
 */
export const matchWeaponToSynergyFilter = (
  weaponId: string,
  selectedFilters: readonly (SynergyFilterGroupId | SynergyAttrId)[],
  weaponEvos: readonly WeaponEvolutionDef[]
): { matches: boolean; baseMatches: boolean; matchingEvoIds: string[] } => {
  if (selectedFilters.length === 0) {
    return { matches: true, baseMatches: true, matchingEvoIds: [] };
  }
  const requiredBuckets: readonly SynergyAttrId[][] = selectedFilters.map(token =>
    Object.prototype.hasOwnProperty.call(SYNERGY_FILTER_GROUP_MAP, token)
      ? [...SYNERGY_FILTER_GROUP_MAP[token as SynergyFilterGroupId].attrs]
      : [token as SynergyAttrId]
  );

  const baseAttrs = new Set<SynergyAttrId>(weaponSynergyAttrs(weaponId));
  const evoAttrSets = weaponEvos.map(e => ({ id: e.id, attrs: new Set<SynergyAttrId>(evolutionSynergyAttrs(e)) }));
  const combinedAttrs = new Set<SynergyAttrId>(baseAttrs);
  for (const e of evoAttrSets) {
    for (const a of e.attrs) combinedAttrs.add(a);
  }

  const satisfiesAll = (attrSet: ReadonlySet<SynergyAttrId>): boolean =>
    requiredBuckets.every(bucket => bucket.some(a => attrSet.has(a)));

  const baseMatches = satisfiesAll(baseAttrs);
  const matches = satisfiesAll(combinedAttrs);
  if (!matches) return { matches: false, baseMatches: false, matchingEvoIds: [] };

  const matchingEvoIds = evoAttrSets
    .filter(e => requiredBuckets.some(bucket => bucket.some(a => e.attrs.has(a))))
    .map(e => e.id);

  return { matches: true, baseMatches, matchingEvoIds };
};
