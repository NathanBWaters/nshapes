/**
 * The 28-Node Granular Synergy Graph & Armory Filter Metadata for all 64 Armory Weapons.
 *
 * Replaces the legacy 15-node passive `+0.5 dmg per stack` filler hooks with a dense,
 * build-defining 28-node graph (18 Core Mechanic nodes + 10 Granular Card Trait nodes)
 * where every weapon & evolution declares explicit `enables`, `payoffs`, and Brotato
 * `anti` (tradeoff) edges. See `docs/build-and-evolution-philosophy.md`.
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
  SynergyHook,
  WeaponSynergyProfile,
} from '../types';
import type { Modifiers, Rule } from '../rules/types';

export type {
  SynergyAttrDef,
  SynergyAttrId,
  SynergyCounters,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  SynergyHook,
  WeaponSynergyProfile,
};

/** Canonical ordered list of all 30 Granular Synergy Graph nodes (20 Core + 10 Card Traits). */
export const SYNERGY_ATTR_IDS: readonly SynergyAttrId[] = [
  // ── 20 Core Mechanic Nodes ──
  'destruction',
  'board_wipe',
  'field_size',
  'board_power',
  'sticky',
  'marks',
  'burn',
  'links',
  'holo',
  'echoes',
  'parries',
  'streaks',
  'time',
  'hazards',
  'coins',
  'graces',
  'shields',
  'hints',
  'vitality',
  'max_hearts',
  // ── 10 Granular Card Trait Nodes ──
  'prism',
  'color_orange',
  'color_blue',
  'color_pink',
  'shape_circle',
  'shape_triangle',
  'shape_bolt',
  'number_diff',
  'number_same',
  'shading',
] as const;

/** Canonical visual & copy metadata for all 28 Synergy Graph nodes (28/28 verified ICON_REGISTRY keys). */
export const SYNERGY_ATTR_META: Readonly<Record<SynergyAttrId, SynergyAttrDef>> = {
  // ── 18 Core Mechanic Nodes ──
  destruction: {
    id: 'destruction',
    label: 'Blast',
    filterGroup: 'destruction',
    filterLabel: 'Blast',
    icon: 'lorc/bright-explosion',
    color: '#EA580C',
    paleBg: '#FFEDD5',
    description: 'Explosions, lasers, ricochets, and collateral card clears.',
    antiDescription: 'Shield cards from blasts or convert blasts into heals/marks.',
  },
  board_wipe: {
    id: 'board_wipe',
    label: 'Board Wipe',
    filterGroup: 'board_wipe',
    filterLabel: 'Board Wipe',
    icon: 'skoll/nuclear-bomb',
    color: '#DC2626',
    paleBg: '#FEE2E2',
    description: 'Shatter the entire board (including Sticky cards) and deal fresh.',
    antiDescription: 'Anchor or cancel a wipe to bank its power into a single mega-hit.',
  },
  field_size: {
    id: 'field_size',
    label: 'Field Size',
    filterGroup: 'field_size',
    filterLabel: 'Field',
    icon: 'lorc/field',
    color: '#15803D',
    paleBg: '#DCFCE7',
    description: 'Grow the board up to 21 cards for mega-field builds.',
    antiDescription: 'Shrink the board down to 6 cards (2×3) for hyper-dense compact builds.',
  },
  board_power: {
    id: 'board_power',
    label: 'Board Power',
    filterGroup: 'board_power',
    filterLabel: 'Board Power',
    icon: 'lorc/anvil-impact',
    color: '#A16207',
    paleBg: '#FEF9C3',
    description: 'Permanent board-slot damage (+1 to a 3×3/row) vs. temporary card power.',
    antiDescription: 'Drain all board & card power at once to unleash a single burst or heal.',
  },
  sticky: {
    id: 'sticky',
    label: 'Sticky',
    filterGroup: 'sticky',
    filterLabel: 'Sticky',
    icon: 'delapouite/sticky-boot',
    color: '#854D0E',
    paleBg: '#FEF3C7',
    description: 'Multi-hit cards (Piñata, Tar Pit, Monolith, Chained stays) that stay on the board and pay huge when cracked.',
    antiDescription: 'Melt or strip stickiness off cards instantly for speed or burst.',
  },
  marks: {
    id: 'marks',
    label: 'Marks',
    filterGroup: 'marks',
    filterLabel: 'Marks',
    icon: 'lorc/archery-target',
    color: '#E11D48',
    paleBg: '#FFE4E6',
    description: 'All Marked cards — generic Marks, Magnets, Wanted cards, Piñatas, Greedy Chests, Hot Potatoes, and lifted Curses.',
    antiDescription: 'Purge or detonate every Mark on the board at once for an instant payoff.',
  },
  burn: {
    id: 'burn',
    label: 'Burn',
    filterGroup: 'burn',
    filterLabel: 'Burn',
    icon: 'lorc/campfire',
    color: '#C2410C',
    paleBg: '#FFEDD5',
    description: 'Ignite cards into instant synchronous fire cascades.',
    antiDescription: 'Quench/extinguish fires for steam bursts, healing, or time freeze.',
  },
  links: {
    id: 'links',
    label: 'Links',
    filterGroup: 'links',
    filterLabel: 'Links',
    icon: 'lorc/linked-rings',
    color: '#0F766E',
    paleBg: '#CCFBF1',
    description: 'Persistent links between board positions that pull partners down together.',
    antiDescription: 'Sever/snap all active Links at once for lightning damage or wipes.',
  },
  holo: {
    id: 'holo',
    label: 'Holo',
    filterGroup: 'holo',
    filterLabel: 'Holo',
    icon: 'delapouite/sparkles',
    color: '#7C3AED',
    paleBg: '#F3E8FF',
    description: 'Holographic cards (+4 base & ×1.2) that supercharge every Set.',
    antiDescription: 'Shatter or drain Holo cards into permanent scaling, coins, or max hearts.',
  },
  echoes: {
    id: 'echoes',
    label: 'Echoes',
    filterGroup: 'echoes',
    filterLabel: 'Echoes',
    icon: 'lorc/echo-ripples',
    color: '#2563EB',
    paleBg: '#DBEAFE',
    description: 'Every auto-matched Echo Set (including Axolotl’s Big Scoop — firing all on-match rules) & doubled weapon triggers.',
    antiDescription: 'Suppress or bank Echoes into one colossal multiplied manual Set.',
  },
  parries: {
    id: 'parries',
    label: 'Parries',
    filterGroup: 'parries',
    filterLabel: 'Parries',
    icon: 'lorc/shield-reflect',
    color: '#0369A1',
    paleBg: '#E0F2FE',
    description: 'Parries, Perfect Parries, and Staggered enemy windows.',
    antiDescription: 'Intentionally skip a parry or take a hit to unleash massive counter/grudge power.',
  },
  streaks: {
    id: 'streaks',
    label: 'Speed & Combo',
    filterGroup: 'streaks',
    filterLabel: 'Speed',
    icon: 'lorc/power-lightning',
    color: '#1D4ED8',
    paleBg: '#DBEAFE',
    description: 'Fast Sets, clean streaks, and universal Speed Combo steps.',
    antiDescription: 'Reset your Combo/streak or play slowly (Patience) to cash in huge bursts.',
  },
  time: {
    id: 'time',
    label: 'Time',
    filterGroup: 'time',
    filterLabel: 'Time',
    icon: 'lorc/hourglass',
    color: '#0284C7',
    paleBg: '#E0F2FE',
    description: 'Time gains, clock slow, freeze, and Patience windows (converts to evo extension + damage on untimed levels).',
    antiDescription: 'Spend seconds off the clock to buy massive burst damage, wipes, or echoes.',
  },
  hazards: {
    id: 'hazards',
    label: 'Hazards',
    filterGroup: 'hazards',
    filterLabel: 'Hazards',
    icon: 'lorc/time-bomb',
    color: '#991B1B',
    paleBg: '#FEE2E2',
    description: 'Self-inflicted or enemy traps, curses, thorns, fuses, fog, frost, and duds.',
    antiDescription: 'Cleanse/banish all hazards on board, turning each erased hazard into power.',
  },
  coins: {
    id: 'coins',
    label: 'Coins',
    filterGroup: 'coins',
    filterLabel: 'Coins',
    icon: 'lorc/crown-coin',
    color: '#B45309',
    paleBg: '#FEF3C7',
    description: 'Battle coins and Gold cards earned mid-fight.',
    antiDescription: 'Spend/burn battle coins mid-fight to buy massive damage, wipes, or heals.',
  },
  graces: {
    id: 'graces',
    label: 'Graces',
    filterGroup: 'graces',
    filterLabel: 'Graces',
    icon: 'lorc/clover',
    color: '#047857',
    paleBg: '#D1FAE5',
    description: 'Grace 1-trait near-miss saves.',
    antiDescription: 'Burn/forfeit Graces (or fight at 0 Graces) for huge risk-reward power.',
  },
  shields: {
    id: 'shields',
    label: 'Shields',
    filterGroup: 'shields',
    filterLabel: 'Shields',
    icon: 'lorc/checked-shield',
    color: '#2563EB',
    paleBg: '#DBEAFE',
    description: 'Overshields that block any 1 heart loss (mistakes, traps, bombs, thorns, foe strikes).',
    antiDescription: 'Shatter/spend your own Overshields to unleash massive retaliatory bursts.',
  },
  hints: {
    id: 'hints',
    label: 'Hints',
    filterGroup: 'hints',
    filterLabel: 'Hints',
    icon: 'lorc/light-bulb',
    color: '#854D0E',
    paleBg: '#FEF9C3',
    description: 'Hints held, spent, and Keen Eye / Oracle reveals.',
    antiDescription: 'Burn/forfeit Hints (or fight unhinted at 0 Hints) for permanent scaling.',
  },
  vitality: {
    id: 'vitality',
    label: 'Healing',
    filterGroup: 'vitality',
    filterLabel: 'Healing',
    icon: 'lorc/shining-heart',
    color: '#BE123C',
    paleBg: '#FFE4E6',
    description: 'Healing hearts, full-heart triggers, and shields.',
    antiDescription: 'Sacrifice current Hearts for field growth, massive bursts, or echoes.',
  },
  max_hearts: {
    id: 'max_hearts',
    label: 'Max Hearts',
    filterGroup: 'max_hearts',
    filterLabel: 'Max Hearts',
    icon: 'zeromancer/heart-plus',
    color: '#9F1239',
    paleBg: '#FFE4E6',
    description: 'Permanently raise Max Hearts and scale your build off total heart capacity.',
    antiDescription: 'Cut your Max Hearts (Brotato glass-cannon pact) for runaway damage.',
  },

  // ── 10 Granular Card Trait Nodes ──
  prism: {
    id: 'prism',
    label: 'Prism',
    filterGroup: 'prism',
    filterLabel: 'Prism',
    icon: 'lorc/rainbow-star',
    color: '#9333EA',
    paleBg: '#F3E8FF',
    description: 'Rainbow Sets where every active card feature differs.',
    antiDescription: 'Pure / 1-Diff Sets (only 1 feature differs) — the exact opposite of Rainbows.',
  },
  color_orange: {
    id: 'color_orange',
    label: 'Orange',
    filterGroup: 'color',
    filterLabel: 'Color',
    icon: 'lorc/sun',
    color: '#DF5A00',
    paleBg: '#FFEDD5',
    description: 'All-Orange Sets and Orange card board-sculpting.',
    antiDescription: 'Banish Orange from refills or penalize Orange for huge non-Orange payoffs.',
  },
  color_blue: {
    id: 'color_blue',
    label: 'Blue',
    filterGroup: 'color',
    filterLabel: 'Color',
    icon: 'sbed/water-drop',
    color: '#007ED9',
    paleBg: '#E0F2FE',
    description: 'All-Blue Sets and Blue card board-sculpting.',
    antiDescription: 'Banish Blue from refills or drain Blue cards to overheat the board.',
  },
  color_pink: {
    id: 'color_pink',
    label: 'Pink',
    filterGroup: 'color',
    filterLabel: 'Color',
    icon: 'lorc/crystal-shine',
    color: '#940E65',
    paleBg: '#FCE7F3',
    description: 'All-Pink Sets and Pink card board-sculpting.',
    antiDescription: 'Banish Pink from refills or shatter Pink cards for raw damage/coins.',
  },
  shape_circle: {
    id: 'shape_circle',
    label: 'Circles',
    filterGroup: 'shape',
    filterLabel: 'Shape',
    icon: 'delapouite/plain-circle',
    color: '#0D9488',
    paleBg: '#CCFBF1',
    description: 'All-Circle Sets and Circle card board-sculpting.',
    antiDescription: 'Banish Circles from refills or shatter Circles for blasts and wipes.',
  },
  shape_triangle: {
    id: 'shape_triangle',
    label: 'Triangles',
    filterGroup: 'shape',
    filterLabel: 'Shape',
    icon: 'delapouite/triangle-target',
    color: '#4F46E5',
    paleBg: '#E0E7FF',
    description: 'All-Triangle Sets and Triangle card board-sculpting.',
    antiDescription: 'Banish Triangles from refills or sacrifice Triangles for defense/utility.',
  },
  shape_bolt: {
    id: 'shape_bolt',
    label: 'Bolts',
    filterGroup: 'shape',
    filterLabel: 'Shape',
    icon: 'sbed/electric',
    color: '#B45309',
    paleBg: '#FEF3C7',
    description: 'All-Bolt Sets and Bolt card board-sculpting.',
    antiDescription: 'Ground/banish Bolts from refills or discharge all Bolts into one shockwave.',
  },
  number_diff: {
    id: 'number_diff',
    label: '1-2-3',
    filterGroup: 'number',
    filterLabel: 'Number',
    icon: 'delapouite/dice-six-faces-three',
    color: '#0891B2',
    paleBg: '#CFFAFE',
    description: 'All-different number Sets (1-2-3) and balanced-number refills.',
    antiDescription: 'Collapse board numbers into identical counts or penalize 1-2-3 to fuel Same-Number.',
  },
  number_same: {
    id: 'number_same',
    label: 'Same #',
    filterGroup: 'number',
    filterLabel: 'Number',
    icon: 'lorc/cubes',
    color: '#4338CA',
    paleBg: '#E0E7FF',
    description: 'Same-number Sets (all 1s, all 2s, or all 3s) and count-locking refills.',
    antiDescription: 'Forbid Same-Number refills or break same-number streaks to charge 1-2-3 bursts.',
  },
  shading: {
    id: 'shading',
    label: 'Shading',
    filterGroup: 'shading',
    filterLabel: 'Shading',
    icon: 'lorc/layered-armor',
    color: '#6D28D9',
    paleBg: '#EDE9FE',
    description: 'Self-trigger Shading / Shading Surges on any 3+ trait board for huge payoffs.',
    antiDescription: 'Quench/flatten Shading back to Solid to trigger relief bursts, heals, or wipes.',
  },
};

const coreGroup = (attr: SynergyAttrId): SynergyFilterGroupDef => {
  const m = SYNERGY_ATTR_META[attr];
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
 * 23 compact Armory filter group chips (18 Core + Prism + Color + Shape + Number + Shading).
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
  coreGroup('graces'),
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
    attrs: ['color_orange', 'color_blue', 'color_pink'],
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

/** Map any granular `SynergyAttrId` to its parent Armory filter group chip. */
export const filterGroupForAttr = (attr: SynergyAttrId): SynergyFilterGroupId =>
  SYNERGY_ATTR_META[attr].filterGroup;

/** Expand a mix of parent filter groups (`color`, `shape`, `number`) and granular nodes into deduplicated `SynergyAttrId`s. */
export const expandFilterGroups = (
  selection: readonly (SynergyFilterGroupId | SynergyAttrId)[]
): SynergyAttrId[] => {
  const out = new Set<SynergyAttrId>();
  for (const item of selection) {
    if (item in SYNERGY_FILTER_GROUP_MAP) {
      for (const a of SYNERGY_FILTER_GROUP_MAP[item as SynergyFilterGroupId].attrs) out.add(a);
    } else if (item in SYNERGY_ATTR_META) {
      out.add(item as SynergyAttrId);
    }
  }
  return [...out];
};

export const createInitialSynergyCounters = (boardSize = 12): SynergyCounters => ({
  destruction: 0,
  board_wipe: 0,
  field_size: Math.max(0, boardSize - 12),
  board_power: 0,
  sticky: 0,
  marks: 0,
  burn: 0,
  links: 0,
  holo: 0,
  echoes: 0,
  parries: 0,
  streaks: 0,
  time: 0,
  hazards: 0,
  coins: 0,
  graces: 0,
  shields: 0,
  hints: 0,
  vitality: 0,
  max_hearts: 0,
  prism: 0,
  color_orange: 0,
  color_blue: 0,
  color_pink: 0,
  shape_circle: 0,
  shape_triangle: 0,
  shape_bolt: 0,
  number_diff: 0,
  number_same: 0,
  shading: 0,
});

export const createInitialFightMetrics = (boardSize = 12): FightMetrics => ({
  synergy: createInitialSynergyCounters(boardSize),
  synergyPeak: createInitialSynergyCounters(boardSize),
  sets: 0,
  rainbows: 0,
  sameColorSets: 0,
  colorSets: { red: 0, green: 0, purple: 0 },
  sameShapeSets: 0,
  oneDiffSets: 0,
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
  gracesSaved: 0,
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

// ─── Structured 28-Node Profiles for all 64 Armory Weapons ───────────────────

const profile = (
  weaponId: string,
  enables: readonly SynergyAttrId[],
  payoffs: readonly SynergyAttrId[],
  anti: readonly SynergyAttrId[] = [],
  hooks: readonly SynergyHook[] = []
): WeaponSynergyProfile => ({
  weaponId,
  enables,
  payoffs,
  anti,
  produces: enables,
  consumes: payoffs,
  hooks,
});

/**
 * Base-level 28-Node Synergy Graph profiles covering ALL 64 Armory weapons.
 * Noisy passive `+0.5 dmg per stack` filler hooks are pruned (`hooks: []`);
 * genuine playstyle-defining weapon mechanics live directly in weapon data
 * (`adventureWeapons.ts` / `weaponTuning.ts`) and 1-sentence evolutions (`weaponEvolutions.ts`).
 */
export const WEAPON_SYNERGY_PROFILES: Readonly<Record<string, WeaponSynergyProfile>> = {
  // ── 1. Damage (9) ──
  'blast-powder': profile('blast-powder', ['destruction', 'coins'], ['destruction']),
  'rainbow-charm': profile('rainbow-charm', ['prism'], ['prism']),
  'flint-spark': profile('flint-spark', ['burn'], ['burn']),
  'prismatic-ray': profile('prismatic-ray', ['destruction'], ['destruction']),
  'chaos-shard': profile('chaos-shard', ['destruction'], ['destruction']),
  'war-drum': profile('war-drum', ['streaks', 'board_power'], ['streaks']),
  'rally-horn': profile('rally-horn', ['streaks'], ['shape_bolt', 'streaks']),
  pinata: profile('pinata', ['sticky', 'marks'], ['sticky', 'marks']),
  'amplifier-coil': profile('amplifier-coil', ['echoes'], ['echoes']),

  // ── 2. Tricks (10) ──
  magnet: profile('magnet', ['marks'], ['marks']),
  'bounty-poster': profile('bounty-poster', ['marks', 'coins'], ['marks']),
  'mirror-shard': profile('mirror-shard', ['board_power'], ['board_power']),
  'odd-one-out': profile('odd-one-out', ['number_same'], ['prism'], ['prism']),
  'collectors-album': profile(
    'collectors-album',
    ['prism', 'color_orange', 'color_blue', 'color_pink'],
    ['prism', 'shape_circle', 'shape_triangle', 'shape_bolt']
  ),
  snowball: profile('snowball', ['streaks'], ['streaks']),
  'glass-sword': profile('glass-sword', ['parries', 'prism'], ['parries', 'prism']),
  'devils-bargain': profile('devils-bargain', ['vitality'], ['max_hearts', 'vitality'], ['max_hearts', 'vitality']),
  tightrope: profile('tightrope', ['board_power', 'streaks'], ['board_power', 'streaks']),
  understudy: profile('understudy', ['echoes'], ['echoes']),

  // ── 3. Board Gambles (12) ──
  'cursed-idol': profile('cursed-idol', ['hazards'], ['hazards']),
  'chain-gang': profile('chain-gang', ['sticky', 'links', 'hazards'], ['sticky', 'links']),
  'thorn-bush': profile('thorn-bush', ['hazards'], ['hazards', 'vitality'], ['vitality']),
  rust: profile('rust', ['coins', 'hazards'], ['coins']),
  'tar-pit': profile('tar-pit', ['sticky', 'hazards'], ['sticky']),
  decoy: profile('decoy', ['marks', 'hazards'], ['marks', 'hazards']),
  'long-fuse': profile('long-fuse', ['burn', 'hazards'], ['burn', 'hazards']),
  'ice-block': profile('ice-block', ['sticky', 'holo', 'hazards'], ['sticky', 'holo']),
  'greedy-chest': profile('greedy-chest', ['marks', 'coins'], ['marks', 'coins']),
  'hot-potato': profile('hot-potato', ['marks', 'burn'], ['marks', 'burn']),
  'twin-seed': profile('twin-seed', ['destruction', 'number_same'], ['destruction']),
  'fog-lantern': profile('fog-lantern', ['hazards', 'board_power'], ['hazards']),

  // ── 4. Board (4) ──
  'field-stone': profile('field-stone', ['field_size'], ['field_size']),
  'growth-seed': profile('growth-seed', ['field_size'], ['field_size']),
  'clarity-lens': profile('clarity-lens', ['prism'], ['prism']),
  'wild-card': profile('wild-card', ['holo', 'prism', 'board_power'], ['holo', 'prism']),

  // ── 5. Survival: Hearts & Graces (9) ──
  'mending-charm': profile('mending-charm', ['vitality'], ['vitality']),
  'life-vessel': profile('life-vessel', ['max_hearts', 'vitality'], ['max_hearts']),
  'life-link': profile('life-link', ['max_hearts', 'destruction', 'links'], ['vitality', 'parries'], ['vitality']),
  'soul-harvest': profile('soul-harvest', ['vitality'], ['destruction']),
  'revenge-linker': profile('revenge-linker', ['links', 'destruction'], ['hazards', 'vitality'], ['vitality']),
  'second-chance': profile('second-chance', ['graces'], ['graces']),
  'fortune-token': profile('fortune-token', ['graces'], ['graces']),
  'grace-conduit': profile('grace-conduit', ['graces', 'destruction'], ['graces']),
  'chaos-conduit': profile('chaos-conduit', ['destruction', 'graces'], ['destruction']),

  // ── 6. Insight: Hints & Coins (6) ──
  'seeker-lens': profile('seeker-lens', ['hints'], ['hints']),
  'crystal-orb': profile('crystal-orb', ['hints'], ['hints']),
  'oracle-eye': profile('oracle-eye', ['hints'], ['hints', 'streaks'], ['streaks']),
  'mystic-sight': profile('mystic-sight', ['hints'], ['hints']),
  'fortunes-favor': profile('fortunes-favor', ['coins'], ['coins']),
  'fortunes-blessing': profile('fortunes-blessing', ['coins', 'hints'], ['coins']),

  // ── 7. Tempo: Time & Evolutions (5) ──
  'chrono-shard': profile('chrono-shard', ['streaks'], ['streaks']),
  'time-drop': profile('time-drop', ['streaks'], ['streaks']),
  'temporal-rift': profile('temporal-rift', ['echoes'], ['echoes', 'streaks']),
  'catalyst-prism': profile('catalyst-prism', ['holo', 'prism'], ['prism', 'holo']),
  'encore-mask': profile('encore-mask', ['streaks'], ['streaks']),

  // ── 8. Chains: Echoes & Links (7) ──
  'echo-stone': profile('echo-stone', ['echoes'], ['echoes']),
  'chain-reaction': profile('chain-reaction', ['echoes'], ['echoes']),
  'cascade-core': profile('cascade-core', ['echoes', 'burn'], ['echoes', 'burn']),
  connector: profile('connector', ['links'], ['links']),
  'web-weaver': profile('web-weaver', ['links'], ['links']),
  'neural-network': profile('neural-network', ['links'], ['links']),
  'echo-chamber': profile('echo-chamber', ['links', 'streaks'], ['links']),
};

/** Flat lookup of `SynergyHook[]` per Armory weapon ID (all 64 weapons). */
export const WEAPON_SYNERGY_HOOKS: Readonly<Record<string, readonly SynergyHook[]>> = Object.fromEntries(
  Object.entries(WEAPON_SYNERGY_PROFILES).map(([id, p]) => [id, p.hooks])
);

const EMPTY_PROFILE = (weaponId: string): WeaponSynergyProfile => profile(weaponId, [], [], []);

export const getWeaponSynergyProfile = (weaponId: string): WeaponSynergyProfile =>
  WEAPON_SYNERGY_PROFILES[weaponId] ?? EMPTY_PROFILE(weaponId);

export const getWeaponSynergyHooks = (weaponId: string): readonly SynergyHook[] =>
  WEAPON_SYNERGY_HOOKS[weaponId] ?? [];

/** All distinct Synergy attributes a weapon touches (`enables ∪ payoffs ∪ anti ∪ amplifies`). */
export const weaponSynergyAttrs = (weaponId: string): SynergyAttrId[] => {
  const p = getWeaponSynergyProfile(weaponId);
  return [...new Set<SynergyAttrId>([...p.enables, ...p.payoffs, ...p.anti, ...(p.amplifies ?? [])])];
};

/**
 * Synergy attributes shared between `candidateWeaponId` and any weapon in `otherWeaponIds`.
 * Powers Armory `Synergy Match` filters, `WeaponExplainer` belt-match glow, Spire offers, and `autoBuildLoadout`.
 */
export const beltSynergyOverlap = (
  candidateWeaponId: string,
  otherWeaponIds: readonly string[]
): SynergyAttrId[] => {
  const candSet = new Set<SynergyAttrId>(weaponSynergyAttrs(candidateWeaponId));
  const shared = new Set<SynergyAttrId>();
  for (const oid of otherWeaponIds) {
    if (oid === candidateWeaponId) continue;
    for (const a of weaponSynergyAttrs(oid)) {
      if (candSet.has(a)) shared.add(a);
    }
  }
  return [...shared];
};

export interface SynergyEvalContext {
  hearts?: number | null;
  maxHearts?: number | null;
  timeLeft?: number | null;
  movesLeft?: number | null;
  liveLinks?: number;
}

const lvVal = (base: number, perLevel: number, level: number): number =>
  Math.round((base + perLevel * Math.max(0, Math.min(4, Math.floor(level) - 1))) * 100) / 100;

const hookRawValue = (hook: SynergyHook, synergy: SynergyCounters, ctx?: SynergyEvalContext): number => {
  if (hook.liveSource === 'currentHearts') return Math.max(0, ctx?.hearts ?? 0);
  if (hook.liveSource === 'missingHearts') {
    return ctx?.hearts != null && ctx?.maxHearts != null ? Math.max(0, ctx.maxHearts - ctx.hearts) : 0;
  }
  if (hook.liveSource === 'timeLeftChunks') {
    if (ctx?.timeLeft != null) return Math.floor(Math.max(0, ctx.timeLeft) / 10);
    if (ctx?.movesLeft != null) return Math.max(0, ctx.movesLeft);
    return 0;
  }
  if (hook.liveSource === 'liveLinks') return Math.max(0, ctx?.liveLinks ?? 0);
  return Math.max(0, synergy[hook.attr] ?? 0);
};

export interface SynergyDamageLine {
  hookId: string;
  attr: SynergyAttrId;
  steps: number;
  amount: number;
  note: string;
}

/**
 * Evaluate any remaining declarative base-damage Synergy hooks of one equipped weapon
 * (returns `{ total: 0, items: [] }` when passive filler hooks are pruned).
 */
export const evaluateWeaponSynergyDamage = (
  weaponId: string,
  level: number,
  synergy: SynergyCounters,
  ctx?: SynergyEvalContext
): { total: number; items: SynergyDamageLine[] } => {
  const hooks = getWeaponSynergyHooks(weaponId);
  let total = 0;
  const items: SynergyDamageLine[] = [];
  for (const h of hooks) {
    if (!h.baseDamagePerStep) continue;
    const raw = hookRawValue(h, synergy, ctx);
    const step = h.step && h.step > 0 ? h.step : 1;
    let steps = Math.floor(raw / step);
    if (h.cap !== undefined) steps = Math.min(h.cap, steps);
    if (steps <= 0) continue;
    const per = lvVal(h.baseDamagePerStep.base, h.baseDamagePerStep.perLevel, level);
    const amount = Math.round(per * steps * 100) / 100;
    if (amount <= 0) continue;
    total += amount;
    items.push({
      hookId: h.id,
      attr: h.attr,
      steps,
      amount,
      note: `${SYNERGY_ATTR_META[h.attr].label} synergy (${steps}×)`,
    });
  }
  return { total: Math.round(total * 100) / 100, items };
};

/**
 * Evaluate standing modifier deltas granted by a weapon's `modPerStep` Synergy hooks.
 */
export const evaluateWeaponSynergyModifiers = (
  weaponId: string,
  level: number,
  synergy: SynergyCounters,
  ctx?: SynergyEvalContext
): Modifiers => {
  const hooks = getWeaponSynergyHooks(weaponId);
  const out: Record<string, number> = {};
  for (const h of hooks) {
    if (!h.modPerStep) continue;
    const raw = hookRawValue(h, synergy, ctx);
    const step = h.step && h.step > 0 ? h.step : 1;
    let steps = Math.floor(raw / step);
    if (h.cap !== undefined) steps = Math.min(h.cap, steps);
    if (steps <= 0) continue;
    const per = lvVal(h.modPerStep.base, h.modPerStep.perLevel, level);
    const key = h.modPerStep.key as string;
    out[key] = (out[key] ?? 0) + Math.round(per * steps * 100) / 100;
  }
  return out as Modifiers;
};

/** All cross-edge Rules contributed by a weapon's Synergy hooks (resolved cleanly by `sources.ts`). */
export const weaponSynergyRules = (weaponId: string): Rule[] =>
  getWeaponSynergyHooks(weaponId)
    .map(h => h.crossEdgeRule)
    .filter((r): r is Rule => !!r);
