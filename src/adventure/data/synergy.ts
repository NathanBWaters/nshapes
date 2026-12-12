/**
 * The 30-Node Granular Synergy Graph & Armory Filter Metadata for all 60 Armory Weapons.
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
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_ID_SET,
  createEmptySynergyCounters,
  createInitialSynergyCounters,
  isSynergyAttrId,
} from './synergyIds';

export type {
  SynergyAttrDef,
  SynergyAttrId,
  SynergyCounters,
  SynergyEdgeRole,
  SynergyFilterGroupDef,
  SynergyFilterGroupId,
  WeaponSynergyProfile,
};

export {
  SYNERGY_ATTR_IDS,
  SYNERGY_ATTR_ID_SET,
  createEmptySynergyCounters,
  createInitialSynergyCounters,
  isSynergyAttrId,
};

/** Canonical visual & copy metadata for all 30 Synergy Graph nodes (30/30 verified ICON_REGISTRY keys). */
export const SYNERGY_ATTR_META: Readonly<Record<SynergyAttrId, SynergyAttrDef>> = {
  // ── 20 Core Mechanic Nodes ──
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
    description: 'Temporary Card Power (+N on current cards) vs. permanent Board-Slot Power (+1 on board sockets).',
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
    description: 'All Marked cards — Marker & generic Marks (stacking up to 5 per card), Wanted cards, Piñatas, Greedy Chests, Hot Potatoes, and lifted Curses.',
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
    description: 'Holographic cards (+4 base & ×1.2) that supercharge every Match.',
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
    description: 'Every auto-matched Echo Match (including Axolotl’s Big Scoop — firing all on-match rules) & doubled weapon triggers.',
    antiDescription: 'Suppress or bank Echoes into one colossal multiplied manual Match.',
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
    description: 'Fast Matches, clean streaks, and universal Speed Combo steps.',
    antiDescription: 'Reset your Combo/streak or play slowly (Patience) to cash in huge bursts.',
  },
  time: {
    id: 'time',
    label: 'Time / Clock',
    filterGroup: 'time',
    filterLabel: 'Time',
    icon: 'lorc/hourglass',
    color: '#0284C7',
    paleBg: '#E0F2FE',
    description: 'Time gains, clock slow, freeze, and Patience windows (converts to evo extension & damage on untimed levels).',
    antiDescription: 'Spend seconds off the fight clock (or moves on untimed levels) for massive bursts, wipes, or echoes.',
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
    description: 'Grace 1-trait near-miss forgiveness saves (distinct from Overshield).',
    antiDescription: 'Burn/forfeit Graces (or fight at 0 Graces) for huge risk-reward power.',
  },
  shields: {
    id: 'shields',
    label: 'Overshield',
    filterGroup: 'shields',
    filterLabel: 'Overshield',
    icon: 'lorc/checked-shield',
    color: '#2563EB',
    paleBg: '#DBEAFE',
    description: 'Overshields (persistent or wave) that block any 1 heart loss — mistakes, traps, bombs, thorns, or foe strikes.',
    antiDescription: 'Shatter or spend your own Overshields to unleash massive retaliatory bursts.',
  },
  hints: {
    id: 'hints',
    label: 'Hints',
    filterGroup: 'hints',
    filterLabel: 'Hints',
    icon: 'lorc/light-bulb',
    color: '#854D0E',
    paleBg: '#FEF9C3',
    description: 'Manual Hints held, gained, and spent.',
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
    description: 'Healing hearts, overheals, and full-heart triggers.',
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
  evolutions: {
    id: 'evolutions',
    label: 'Evolutions',
    filterLabel: 'Evolutions',
    icon: 'lorc/crystal-shine',
    color: '#DF5A00',
    paleBg: '#FFEDD5',
    description: 'Shared per-fight EVO Counter (+1 per evolution trigger) powering additive, squared, cubed, and exponential payoffs.',
    antiDescription: 'Cash in your EVO Counter or suppress other evolutions to supercharge a totally different system.',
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
    description: 'Rainbow Matches (all 3 different colors).',
    antiDescription: 'Pure / 1-Diff Matches (only 1 trait differs) — the exact opposite of Rainbows.',
  },
  color_orange: {
    id: 'color_orange',
    label: 'Orange',
    filterGroup: 'color',
    filterLabel: 'Color',
    icon: 'lorc/sun',
    color: '#DF5A00',
    paleBg: '#FFEDD5',
    description: 'All-Orange Matches and Orange card board-sculpting.',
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
    description: 'All-Blue Matches and Blue card board-sculpting.',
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
    description: 'All-Pink Matches and Pink card board-sculpting.',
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
    description: 'All-Circle Matches and Circle card board-sculpting.',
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
    description: 'All-Triangle Matches and Triangle card board-sculpting.',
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
    description: 'All-Bolt Matches and Bolt card board-sculpting.',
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
    description: 'All-different number Matches (1-2-3) and balanced-number refills.',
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
    description: 'Same-number Matches (all 1s, all 2s, or all 3s) and count-locking refills.',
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

/** Map any granular `SynergyAttrId` to its parent Armory filter group chip (undefined for graph-only nodes like `'evolutions'`). */
export const filterGroupForAttr = (attr: SynergyAttrId): SynergyFilterGroupId | undefined =>
  SYNERGY_ATTR_META[attr].filterGroup;

/** Expand a mix of parent filter groups (`color`, `shape`, `number`) and granular nodes into deduplicated `SynergyAttrId`s. */
export const expandFilterGroups = (
  selection: readonly (SynergyFilterGroupId | SynergyAttrId)[]
): SynergyAttrId[] => {
  const out = new Set<SynergyAttrId>();
  for (const item of selection) {
    if (Object.prototype.hasOwnProperty.call(SYNERGY_FILTER_GROUP_MAP, item)) {
      for (const a of SYNERGY_FILTER_GROUP_MAP[item as SynergyFilterGroupId].attrs) out.add(a);
    } else if (Object.prototype.hasOwnProperty.call(SYNERGY_ATTR_META, item)) {
      out.add(item as SynergyAttrId);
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
  'blast-powder': profile('blast-powder', ['destruction'], ['destruction']),
  'rainbow-charm': profile('rainbow-charm', ['prism'], ['prism']),
  'flint-spark': profile('flint-spark', ['burn', 'board_power'], ['burn']),
  'prismatic-ray': profile('prismatic-ray', ['destruction'], ['destruction']),
  'chaos-shard': profile('chaos-shard', ['destruction'], ['destruction']),
  'war-drum': profile('war-drum', ['streaks', 'board_power'], ['streaks']),
  'rally-horn': profile('rally-horn', ['streaks'], ['shape_bolt', 'streaks']),
  pinata: profile('pinata', ['sticky', 'marks'], ['sticky', 'marks']),
  'amplifier-coil': profile('amplifier-coil', ['echoes'], ['echoes']),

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

  // ── 4. Board (4) ──
  'field-stone': profile('field-stone', ['field_size'], ['field_size']),
  'growth-seed': profile('growth-seed', ['field_size', 'board_power'], ['field_size', 'shape_circle']),
  'clarity-lens': profile('clarity-lens', ['prism'], ['prism']),
  'wild-card': profile('wild-card', ['holo', 'prism', 'board_power'], ['holo', 'prism']),

  // ── 5. Survival: Hearts, Overshields & Graces (9) ──
  'mending-charm': profile('mending-charm', ['vitality', 'shields'], ['vitality', 'shields']),
  'life-vessel': profile('life-vessel', ['max_hearts', 'vitality'], ['max_hearts']),
  'life-link': profile('life-link', ['max_hearts', 'shields', 'destruction'], ['vitality', 'shields'], ['vitality']),
  'soul-harvest': profile('soul-harvest', ['vitality', 'destruction'], ['destruction', 'vitality']),
  'revenge-linker': profile('revenge-linker', ['links', 'destruction'], ['hazards', 'vitality'], ['vitality']),
  'second-chance': profile('second-chance', ['graces'], ['graces']),
  'fortune-token': profile('fortune-token', ['graces'], ['graces', 'prism']),
  'grace-conduit': profile('grace-conduit', ['graces', 'destruction'], ['graces']),
  'chaos-conduit': profile('chaos-conduit', ['destruction', 'graces'], ['destruction', 'graces']),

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
