/**
 * Summit Peak Weapon Upgrade System (`Lv 1 → Lv 5`) — Single Source of Truth (`src/lab/weaponUpgrades.ts`).
 *
 * Replaces duplicate weapon slots and fusing with two crisp, Mom-readable progression axes:
 *  1. **Upgrades (`Lv 1 → Lv 5`):** Finding an owned weapon again in the Shop or a Treasure Chest
 *     upgrades it in place (0 extra belt slots!). Upgrade cost rises gently per level while power
 *     accelerates convexly so `Lv 4 → Lv 5` is a thrilling capstone jump.
 *  2. **Evolutions (Branch A / Branch B):** Earned from Elites (F3, F5, Endless) & Master's Anvil.
 *     Evolutions inherit 100% of the weapon's `Lv 1 → Lv 5` upgrades AND scale their evolved perk
 *     across all 5 levels too, so evolving never feels like losing base upgrades.
 *
 * 100% pure TypeScript — zero React imports. Both `engine.ts` and `itemBullets.ts` read from here.
 */
import { HERO } from './heroNumbers';
import { LAB_PRICES, type LabPrice, type PricedLane, type PricedSet } from './prices';
import type { LabBullet, LabBulletIcon, LabBullets, LabSetPattern, LabShopOfferKind, LabWeaponSlot, LabWordId } from './types';

export type LabWeaponLevel = 1 | 2 | 3 | 4 | 5;
export const MAX_WEAPON_LEVEL: LabWeaponLevel = 5;

/** Clamp any raw numeric level into canonical `1 | 2 | 3 | 4 | 5`. */
export const clampWeaponLevel = (raw?: number | null): LabWeaponLevel => {
  const n = Math.round(raw ?? 1);
  if (n <= 1) return 1;
  if (n >= 5) return 5;
  return n as LabWeaponLevel;
};

/**
 * Steeper Shop price multiplier when buying an Upgrade (`targetLevel = 2..5`).
 * Gently steeper cost paired with strongly accelerating power makes Lv 4 -> Lv 5 exciting!
 */
export const WEAPON_UPGRADE_PRICE_MULT: Readonly<Record<LabWeaponLevel, number>> = {
  1: 1.0,
  2: 1.15,
  3: 1.35,
  4: 1.6,
  5: 1.95,
};

export const computeWeaponUpgradeOfferPrice = (baseFloorOfferPrice: number, targetLevel: LabWeaponLevel): number =>
  Math.max(1, Math.round(baseFloorOfferPrice * WEAPON_UPGRADE_PRICE_MULT[targetLevel]));

export type Five<T = number> = readonly [T, T, T, T, T];

/** Read the value for `level` (`1..5`) from a 5-step tuple. */
export const atLv = <T>(vals: Five<T>, level: number): T => vals[clampWeaponLevel(level) - 1];

export const PURE_OPTICS_BLAST_PAUSED_LABEL = 'Blast paused · Pure Optics Rig';
export const PURE_OPTICS_FIRE_PAUSED_LABEL = 'Fire paused · Pure Optics Rig';

/** Relics Pure Optics Rig only half switches off: their Blast rests while the rest keeps working. */
export const PARTIAL_PURE_OPTICS_RELICS: ReadonlySet<string> = new Set([
  'union-avalanche-peak',
  'crit-shrapnel',
  'chroma-supernova',
  'jackpot-crown',
  'bolt-surge',
]);

const NON_BLAST_STICKY_PAYOFF_RELICS: ReadonlySet<string> = new Set([
  'amber-hammer',
  'candy-cannon',
  'confetti-nova',
  'double-dip-sap',
  'union-painted-pinata',
]);

export interface PureOpticsRunLike {
  relics: readonly string[];
  weapons?: readonly string[];
  evolvedWeapons?: readonly string[];
  evolvedBranches?: Readonly<Record<string, 'A' | 'B'>>;
  weaponSlots?: readonly LabWeaponSlot[];
  attrs?: { smeltersEchoPct?: number };
}

const hasNonBlastStickyPayoffLike = (run: PureOpticsRunLike): boolean => {
  if (run.relics.some(id => NON_BLAST_STICKY_PAYOFF_RELICS.has(id))) return true;
  const hasFieldStone =
    Boolean(run.weaponSlots?.some(sl => sl.id === 'field-stone')) ||
    Boolean(run.weapons?.includes('field-stone'));
  if (!hasFieldStone) return false;
  const slotBranch = run.weaponSlots?.find(sl => sl.id === 'field-stone')?.evolvedBranch;
  return (slotBranch ?? run.evolvedBranches?.['field-stone']) === 'B';
};

/**
 * Weapons whose Blasts Pure Optics Rig switches off while the rest of their work goes on (every `!pureOpticsLocked`
 * Blast in `engine.ts`): Trash Compactor, Prism Compass, Aegis Ward B and Snowball A. Build and Evolve show it.
 */
export const isWeaponBlastPartlyPausedByPureOptics = (id: string, branch: 'A' | 'B' | null | undefined): boolean =>
  id === 'trash-compactor' ||
  id === 'prism-compass' ||
  (id === 'aegis-ward' && branch === 'B') ||
  (id === 'snowball' && branch === 'A');

/**
 * Single source of truth for compact Pure Optics Rig partial-pause labels across Shop, Chest, Evolve, and Build Drawer.
 * Returns `null` when Pure Optics Rig is not owned, when the item is unaffected, or when it is completely paused.
 */
export const getPureOpticsPartialPauseLabel = (
  run: PureOpticsRunLike | null | undefined,
  kind: LabShopOfferKind,
  id: string,
  branch?: 'A' | 'B' | null
): string | null => {
  if (!run || !run.relics.includes('pure-optics-rig')) return null;
  if (kind === 'weapon') {
    return isWeaponBlastPartlyPausedByPureOptics(id, branch) ? PURE_OPTICS_BLAST_PAUSED_LABEL : null;
  }
  if (kind === 'relic') {
    if (PARTIAL_PURE_OPTICS_RELICS.has(id)) return PURE_OPTICS_BLAST_PAUSED_LABEL;
    // Tar Detonator still pays out through another Sticky payoff; only its Blast rests.
    if (id === 'tar-detonator' && hasNonBlastStickyPayoffLike(run)) return PURE_OPTICS_BLAST_PAUSED_LABEL;
    // Smelter's Echo keeps the Echo it already grew; only new Fire growth rests.
    if (id === 'smelters-echo' && Math.round(run.attrs?.smeltersEchoPct ?? 0) > 0) return PURE_OPTICS_FIRE_PAUSED_LABEL;
  }
  return null;
};

// ─── Complete 36-Weapon Convex Lv 1 → Lv 5 Stat Table ────────────────────────

export const WEAPON_UPGRADES = {
  'link-stone': {
    links: [2, 2, 3, 3, 5] as Five,
    popDmg: [48, 62, 82, 115, 175] as Five,
    evoALinks: [2, 3, 4, 5, 6] as Five,
    evoAChainDmg: [70, 90, 120, 170, 280] as Five,
    evoBPopDmg: [110, 140, 185, 255, 380] as Five,
  },
  'blast-powder': {
    blastPct: [65, 80, 100, 130, 180] as Five,
    evoAFirePct: [65, 85, 115, 160, 240] as Five,
    evoBBlastBonusPct: [20, 40, 70, 115, 185] as Five,
  },
  'flint-spark': {
    firePct: [35, 50, 70, 100, 150] as Five,
    burnCards: [2, 2, 3, 4, 6] as Five,
    evoAFirePct: [50, 65, 85, 115, 165] as Five,
    evoABurnCards: [5, 6, 7, 9, 12] as Five,
    evoBFireMult: [3, 3.5, 4.2, 5.2, 7] as Five,
  },
  'paint-roller': {
    paintCount: [2, 2, 3, 4, 6] as Five,
    paintDmg: [6, 10, 16, 26, 44] as Five,
    evoAPaintCount: [4, 5, 6, 8, 10] as Five,
    evoAHoloCount: [2, 2, 3, 4, 6] as Five,
    evoAPaintDmg: [30, 40, 55, 80, 125] as Five,
    evoBColorMult: [1.85, 2.1, 2.45, 3, 4] as Five,
  },
  'falling-tiles': {
    dmgPerRow: [12, 16, 22, 32, 50] as Five,
    evoADmgPerRow: [24, 32, 44, 62, 95] as Five,
    evoACoins: [4, 6, 9, 14, 22] as Five,
    evoBDmgPerRow: [38, 50, 68, 96, 145] as Five,
  },
  'neat-freak': {
    touchDmg: [60, 80, 110, 155, 235] as Five,
    evoATouchDmg: [75, 100, 135, 190, 290] as Five,
    evoASpotPower: [5, 7, 10, 15, 24] as Five,
    evoBTouchDmg: [140, 185, 250, 350, 520] as Five,
  },
  'field-stone': {
    extraCards: [3, 3, 4, 5, 6] as Five,
    setDmg: [6, 12, 22, 38, 65] as Five,
    evoAExtraCards: [6, 6, 6, 6, 6] as Five,
    evoASpotPower: [4, 6, 9, 14, 22] as Five,
    evoBPctPer3: [5, 8, 12, 18, 28] as Five,
  },
  magnet: {
    marks: [2, 2, 3, 4, 5] as Five,
    markDmg: [30, 42, 60, 88, 140] as Five,
    evoAMarks: [3, 4, 5, 6, 8] as Five,
    evoBMarkDmg: [65, 85, 115, 165, 250] as Five,
    evoBEchoPct: [25, 35, 50, 70, 105] as Five,
  },
  'war-drum': {
    fastDmg: [20, 28, 40, 58, 90] as Five,
    evoABouncePct: [20, 30, 45, 65, 100] as Five,
    evoASpotPower: [2, 3, 5, 8, 13] as Five,
    evoBFastDmg: [40, 54, 76, 110, 170] as Five,
    evoBCritPct: [15, 20, 30, 45, 70] as Five,
  },
  'keen-dagger': {
    critPct: [30, 40, 55, 80, 120] as Five,
    evoACritPct: [70, 90, 120, 165, 240] as Five,
    evoBCritPct: [40, 55, 75, 105, 155] as Five,
    evoBCritMult: [2.5, 2.75, 3.1, 3.6, 4.5] as Five,
  },
  snowball: {
    growDmg: [5, 7, 10, 15, 24] as Five,
    evoAGrowDmg: [9, 13, 18, 26, 40] as Five,
    evoABlastCount: [1, 1, 2, 2, 3] as Five,
    evoBGrowDmg: [13, 18, 26, 38, 60] as Five,
    evoBHitMult: [1.1, 1.3, 1.6, 2.0, 2.7] as Five,
  },
  'mirror-splitter': {
    mirrors: [2, 3, 4, 5, 7] as Five,
    laserBonusPct: [20, 40, 70, 115, 185] as Five,
    evoAMirrors: [4, 5, 6, 8, 10] as Five,
    evoALasers: [2, 2, 3, 4, 5] as Five,
    evoBLaserMult: [2, 2.4, 3, 3.8, 5] as Five,
    evoBHoloCount: [1, 1, 2, 2, 3] as Five,
  },
  'oil-canister': {
    oilCards: [2, 3, 4, 5, 7] as Five,
    oilFireBonusPct: [20, 40, 70, 115, 185] as Five,
    evoAOilCards: [3, 4, 5, 7, 10] as Five,
    evoBOilMult: [2, 2.4, 3, 3.8, 5] as Five,
    evoBBlasts: [1, 1, 2, 2, 3] as Five,
  },
  'mirror-shard': {
    spotPower: [7, 10, 14, 21, 34] as Five,
    evoARowPower: [12, 16, 23, 34, 54] as Five,
    evoBSpotPower: [20, 28, 40, 58, 92] as Five,
  },
  'prismatic-ray': {
    laserPct: [35, 50, 75, 110, 165] as Five,
    evoALaserBonusPct: [20, 40, 70, 115, 185] as Five,
    evoBLaserMult: [2, 2.4, 3, 3.8, 5] as Five,
  },
  'chaos-shard': {
    bouncePct: [35, 50, 70, 100, 150] as Five,
    bounceHits: [3, 3, 4, 5, 7] as Five,
    evoABounceHits: [5, 6, 7, 9, 12] as Five,
    evoAHoloCount: [1, 1, 2, 2, 4] as Five,
    evoBBouncePct: [50, 65, 90, 125, 180] as Five,
    evoBBounceMult: [2, 2.4, 3, 3.8, 5] as Five,
  },
  'rally-horn': {
    openBolts: [2, 2, 3, 4, 6] as Five,
    boltGrow: [5, 7, 10, 15, 24] as Five,
    evoABoltGrow: [12, 16, 23, 34, 54] as Five,
    evoALasers: [1, 1, 2, 2, 3] as Five,
    evoBBoltMult: [2, 2.4, 3, 3.8, 5] as Five,
    evoBLasers: [1, 1, 2, 2, 3] as Five,
  },
  pinata: {
    bountyDmg: [195, 250, 330, 460, 700] as Five,
    bountyCoins: [12, 16, 22, 30, 45] as Five,
    evoAMult: [2.5, 3, 3.7, 4.7, 6.5] as Five,
    evoBPinatas: [2, 2, 2, 2, 2] as Five,
  },
  'greedy-chest': {
    growDmg: [76, 102, 140, 198, 295] as Five,
    growCoins: [7, 9, 13, 18, 28] as Five,
    evoAReplants: [2, 2, 2, 3, 3] as Five,
  },
  'aegis-ward': {
    startShields: [2, 2, 3, 3, 5] as Five,
    dmgPerShield: [12, 17, 25, 38, 62] as Five,
    evoAStartShields: [3, 3, 4, 5, 6] as Five,
    evoAGainEvery3: [1, 1, 2, 2, 3] as Five,
    evoBStartShields: [3, 3, 4, 5, 6] as Five,
  },
  'trash-compactor': {
    flatDmg: [34, 48, 68, 100, 155] as Five,
    blastPct: [25, 35, 50, 70, 105] as Five,
    evoAFlatDmg: [80, 105, 145, 205, 310] as Five,
    evoAWipeEvery: [3, 3, 3, 2, 2] as Five,
    evoBDmgPct: [25, 40, 65, 105, 175] as Five,
  },
  'crossbow-sight': {
    marks: [1, 2, 2, 3, 4] as Five,
    critBonusDmg: [12, 22, 38, 65, 110] as Five,
    evoAMarks: [3, 4, 5, 6, 8] as Five,
    evoACritMult: [3.25, 3.6, 4.1, 4.9, 6.2] as Five,
    evoBLasers: [1, 1, 2, 2, 3] as Five,
  },
  'bowling-ball': {
    line3Dmg: [60, 82, 115, 165, 255] as Five,
    lineClearMult: [1.0, 1.2, 1.45, 1.85, 2.5] as Five,
    evoASpotPower: [5, 7, 10, 15, 24] as Five,
    evoBClearMult: [2, 2.4, 3, 3.8, 5] as Five,
  },
  'card-lasso': {
    caughtDmg: [14, 20, 28, 42, 68] as Five,
    evoACaughtDmg: [32, 44, 62, 90, 145] as Five,
    evoAMatchBonus: [16, 22, 32, 48, 76] as Five,
    evoBCaughtDmg: [44, 60, 86, 126, 200] as Five,
  },
  'twin-seed': {
    twinDmg: [40, 55, 78, 115, 180] as Five,
    refillChancePct: [18, 24, 32, 44, 60] as Five,
    evoATwinDmg: [50, 68, 95, 140, 220] as Five,
    evoAEchoPct: [15, 20, 28, 40, 60] as Five,
    evoBTwinDmg: [115, 150, 205, 290, 440] as Five,
  },
  'golden-goose': {
    eggDmg: [68, 90, 125, 180, 280] as Five,
    shineCount: [1, 1, 2, 2, 3] as Five,
    evoAEggDmg: [110, 145, 200, 285, 440] as Five,
    evoBStoreDmg: [110, 145, 200, 285, 440] as Five,
  },
  'clone-mirror': {
    chancePct: [25, 35, 45, 60, 80] as Five,
    copies: [3, 3, 4, 4, 5] as Five,
    evoAChancePct: [40, 50, 65, 80, 100] as Five,
    evoACopies: [4, 4, 5, 6, 7] as Five,
    evoACopyDmg: [15, 22, 32, 46, 68] as Five,
    evoBIdenticalMult: [2.2, 2.6, 3.1, 3.8, 5] as Five,
  },
  'proximity-mine': {
    mines: [2, 3, 4, 5, 7] as Five,
    mineBonusPct: [15, 35, 65, 110, 180] as Five,
    evoAMines: [3, 4, 5, 7, 10] as Five,
    evoBMineBonusPct: [50, 75, 110, 165, 260] as Five,
    evoBSpotPower: [4, 6, 9, 14, 22] as Five,
  },
  'bonsai-sapling': {
    harvestPct: [11, 16, 24, 36, 58] as Five,
    evoAHarvestPct: [22, 30, 44, 66, 105] as Five,
    evoBHarvestPct: [50, 68, 95, 140, 220] as Five,
    evoBCoins: [40, 55, 80, 120, 190] as Five,
  },
  'wild-card': {
    spawnPct: [5, 10, 15, 25, 40] as Five,
    useDmg: [15, 25, 40, 65, 110] as Five,
    useSec: [2, 3, 4, 5, 7] as Five,
    evoASpawnPct: [10, 15, 25, 40, 60] as Five,
    evoBCoins: [15, 22, 34, 52, 85] as Five,
    evoBNextMult: [2, 2.3, 2.7, 3.3, 4.5] as Five,
  },
  'echo-stone': {
    echoPct: [30, 40, 55, 80, 120] as Five,
    echoFlatDmg: [45, 65, 95, 140, 220] as Five,
    evoAEchoPct: [55, 70, 95, 130, 185] as Five,
    evoAHoloCount: [3, 4, 5, 7, 10] as Five,
    evoBEchoMult: [1.2, 1.4, 1.7, 2.1, 2.8] as Five,
    evoBGrowPct: [3, 5, 8, 12, 20] as Five,
  },
  'prism-compass': {
    climbPct: [10, 15, 25, 40, 60] as Five,
    evoAClimbPct: [15, 25, 40, 60, 90] as Five,
    evoAEchoClimbPct: [3, 5, 8, 12, 20] as Five,
    evoBClimbPct: [20, 30, 45, 65, 95] as Five,
    evoBShots: [3, 3, 4, 5, 7] as Five,
  },
  'overvolt-coil': {
    boltDmg: [45, 65, 95, 140, 220] as Five,
    refillBolts: [2, 2, 3, 3, 3] as Five,
    evoABoltDmg: [65, 90, 130, 190, 295] as Five,
    evoADeckBolts: [2, 3, 4, 5, 8] as Five,
    evoBBoltDmg: [110, 150, 210, 305, 470] as Five,
  },
  'sniper-lens': {
    critPct: [15, 25, 40, 60, 95] as Five,
    spotPower: [3, 5, 8, 12, 20] as Five,
    evoACritPct: [45, 60, 80, 110, 160] as Five,
    evoBCritPct: [45, 60, 80, 110, 160] as Five,
    evoBCritMult: [2.2, 2.5, 2.9, 3.5, 4.5] as Five,
  },
  understudy: {
    copies: [1, 1, 2, 2, 3] as Five,
    stageDmg: [6, 12, 22, 38, 65] as Five,
    evoACopies: [1, 1, 2, 2, 3] as Five,
    evoAStageDmg: [14, 24, 40, 66, 110] as Five,
    evoBCopies: [2, 2, 3, 4, 5] as Five,
    evoBCritPct: [30, 45, 65, 95, 145] as Five,
  },
  'world-brush': {
    chancePct: [25, 35, 50, 70, 100] as Five,
    paintDmgPct: [20, 40, 70, 115, 185] as Five,
    evoAChancePct: [40, 50, 65, 85, 100] as Five,
    evoADmgPct: [100, 130, 175, 240, 350] as Five,
    evoAHoloCount: [3, 4, 5, 6, 8] as Five,
    evoBChancePct: [40, 50, 65, 85, 100] as Five,
    evoBDmgPct: [125, 160, 215, 295, 430] as Five,
    evoBGoldCount: [3, 4, 5, 6, 8] as Five,
  },
} as const;

export type LabWeaponId = keyof typeof WEAPON_UPGRADES;

// ─── Dynamic Level-Aware Weapon & Evolution Bullets ──────────────────────────

type Line = readonly [LabBulletIcon, string];
interface Extra {
  when?: string;
  set?: LabSetPattern;
  bad?: Line;
  words?: readonly LabWordId[];
}

const line = ([icon, text]: Line): LabBullet => ({ icon, text });
const does = (good: readonly [Line] | readonly [Line, Line], extra: Extra = {}): LabBullets => ({
  good: good.map(line),
  ...(extra.when ? { when: extra.when } : null),
  ...(extra.set ? { set: extra.set } : null),
  ...(extra.bad ? { bad: line(extra.bad) } : null),
  ...(extra.words?.length ? { words: extra.words } : null),
});

const FAST = `Matches under ${HERO.foxFastMs / 1000} seconds`;
const plural = (n: number, one: string, many: string): string => (n === 1 ? `${n} ${one}` : `${n} ${many}`);

const LANE_NAMES: Readonly<Record<PricedLane, string>> = {
  laser: 'Laser',
  blast: 'Blast',
  fire: 'Fire',
  ricochet: 'Bounce',
  echo: 'Echo',
};
const PRICED_SETS: Readonly<Record<PricedSet, Line>> = {
  slower: ['hourglass', ' damage on slower Matches'],
  rushed: ['hourglass', ' damage on Matches under 4s'],
  rainbow: ['rainbow', ' damage on Rainbows'],
  made: ['hit', ' damage on Matches you make'],
  small_foe: ['foe', ' damage to other foes'],
  any: ['hit', ' damage'],
};

const weaponPriceLine = (price: LabPrice): LabBullet => {
  if (price.kind === 'lane') {
    return line([price.lane, price.pct === 50 ? `Half ${LANE_NAMES[price.lane]} damage` : `−${price.pct}% ${LANE_NAMES[price.lane]} damage`]);
  }
  if (price.kind === 'crit') return line(['crit', `−${price.pct}% Crit chance`]);
  const [icon, words] = PRICED_SETS[price.when];
  return line([icon, `−${price.pct}%${words}`]);
};

const weaponPriceWords = (price: LabPrice): readonly LabWordId[] => {
  if (price.kind === 'lane') return [price.lane];
  if (price.kind === 'crit') return ['crit'];
  if (price.when === 'rainbow') return ['rainbow'];
  return price.when === 'small_foe' ? ['elite_boss'] : [];
};

const withWeaponPrice = (id: string, b: LabBullets): LabBullets => {
  const price = LAB_PRICES[`weapon:${id}`];
  if (!price) return b;
  const words = [...new Set([...(b.words ?? []), ...weaponPriceWords(price)])];
  return { ...b, bad: weaponPriceLine(price), ...(words.length > 0 ? { words } : null) };
};

/**
 * Generates exact, Mom-readable `LabBullets` for ANY weapon at ANY level (`1..5`),
 * whether Base, Evolution Branch A, or Evolution Branch B.
 *
 * Evolved cards explicitly preserve and surface the carried-over Lv 1..5 upgrades alongside
 * the evolved mechanic so evolving NEVER feels like losing your base upgrades!
 */
export const buildWeaponBullets = (
  id: string,
  level: number = 1,
  evolved = false,
  branch: 'A' | 'B' = 'A'
): LabBullets | undefined => {
  const lv = clampWeaponLevel(level);
  const i = lv - 1;

  if (!evolved) {
    let base: LabBullets | undefined;
    switch (id as LabWeaponId) {
      case 'link-stone': {
        const u = WEAPON_UPGRADES['link-stone'];
        base = does([['links', `Adds ${u.links[i]} Links every Match`], ['hit', `Match one and both pop for +${u.popDmg[i]}`]], { words: ['links'] });
        break;
      }
      case 'blast-powder': {
        const u = WEAPON_UPGRADES['blast-powder'];
        base = does([['blast', `${u.blastPct[i]}% chance to blast nearby cards`], ['circle', '+1 Blast on 3 circles']], { words: ['blast'] });
        break;
      }
      case 'flint-spark': {
        const u = WEAPON_UPGRADES['flint-spark'];
        base = does([['fire', `${u.firePct[i]}% to burn ${u.burnCards[i]} cards`], ['fire', '+1 Fire on 3 orange cards']], { words: ['fire'] });
        break;
      }
      case 'paint-roller': {
        const u = WEAPON_UPGRADES['paint-roller'];
        base = does([['paint', `Paints ${u.paintCount[i]} cards your color`], ['hit', `+${u.paintDmg[i]} damage on each`]]);
        break;
      }
      case 'falling-tiles': {
        const u = WEAPON_UPGRADES['falling-tiles'];
        base = does([['board', 'Cards fall to fill the gaps'], ['hit', `+${u.dmgPerRow[i]} damage per row they fall`]]);
        break;
      }
      case 'neat-freak': {
        const u = WEAPON_UPGRADES['neat-freak'];
        base = does([['board', 'Keeps the board sorted'], ['hit', `+${u.touchDmg[i]} when your 3 cards touch`]], { words: ['touch'] });
        break;
      }
      case 'field-stone': {
        const u = WEAPON_UPGRADES['field-stone'];
        base = does([['board', `+${u.extraCards[i]} cards on the board`], ['hit', `+${u.setDmg[i]} damage every Match`]], { words: ['board'] });
        break;
      }
      case 'magnet': {
        const u = WEAPON_UPGRADES.magnet;
        base = does([['marks', `Marks ${u.marks[i]} cards on the board`], ['hit', `+${u.markDmg[i]} when you match one`]], { words: ['marks'] });
        break;
      }
      case 'war-drum': {
        const u = WEAPON_UPGRADES['war-drum'];
        base = does([['streak', `+${u.fastDmg[i]} per fast Match in a row`]], { when: FAST, words: ['fast_set'] });
        break;
      }
      case 'keen-dagger': {
        const u = WEAPON_UPGRADES['keen-dagger'];
        base = does([['crit', `+${u.critPct[i]}% Crit chance`]], { bad: ['coins', '−20% coins'], words: ['crit'] });
        break;
      }
      case 'snowball': {
        const u = WEAPON_UPGRADES.snowball;
        base = does([['hit', `Grows +${u.growDmg[i]} damage every Match`], ['hit', 'Hits every Match all climb']], { bad: ['mistake', 'A mistake cuts it in half'], words: ['all_climb'] });
        break;
      }
      case 'mirror-splitter': {
        const u = WEAPON_UPGRADES['mirror-splitter'];
        base = does([['laser', `Puts ${u.mirrors[i]} Mirrors on the board`], ['laser', `Mirror Lasers deal +${u.laserBonusPct[i]}%`]], { words: ['laser'] });
        break;
      }
      case 'oil-canister': {
        const u = WEAPON_UPGRADES['oil-canister'];
        base = does([['fire', `Spills Oil on ${u.oilCards[i]} cards`], ['fire', `Oil Fire burns row +${u.oilFireBonusPct[i]}%`]], { words: ['oil', 'fire'] });
        break;
      }
      case 'mirror-shard': {
        const u = WEAPON_UPGRADES['mirror-shard'];
        base = does([['slot_power', `+${u.spotPower[i]} damage on that spot`]], { when: 'Use a spot 2 Matches in a row', words: ['slot_power'] });
        break;
      }
      case 'prismatic-ray': {
        const u = WEAPON_UPGRADES['prismatic-ray'];
        base = does([['laser', `${u.laserPct[i]}% chance to Laser a row`], ['rainbow', '+1 Laser on a Rainbow']], { words: ['laser', 'rainbow'] });
        break;
      }
      case 'chaos-shard': {
        const u = WEAPON_UPGRADES['chaos-shard'];
        base = does([['ricochet', `${u.bouncePct[i]}% to Bounce on ${u.bounceHits[i]} cards`]], { words: ['ricochet'] });
        break;
      }
      case 'rally-horn': {
        const u = WEAPON_UPGRADES['rally-horn'];
        base = does([['bolts', `Start floors with ${u.openBolts[i]} extra bolts`], ['bolts', `+${u.boltGrow[i]} Bolt damage on 3 bolts`]], { words: ['bolts'] });
        break;
      }
      case 'pinata': {
        const u = WEAPON_UPGRADES.pinata;
        base = does([['hit', `+${u.bountyDmg[i]} damage`], ['coins', `+${u.bountyCoins[i]} coins`]], { when: 'Match the Piñata twice', words: ['pinata'] });
        break;
      }
      case 'greedy-chest': {
        const u = WEAPON_UPGRADES['greedy-chest'];
        base = does([['hit', `+${u.growDmg[i]} damage inside`], ['coins', `+${u.growCoins[i]} coins inside`]], { when: 'Every Match you leave the Chest', words: ['growing'] });
        break;
      }
      case 'aegis-ward': {
        const u = WEAPON_UPGRADES['aegis-ward'];
        base = does([['shields', `${u.startShields[i]} Shields every floor`], ['hit', `+${u.dmgPerShield[i]} damage for each Shield`]], { words: ['shields'] });
        break;
      }
      case 'trash-compactor': {
        const u = WEAPON_UPGRADES['trash-compactor'];
        base = does([['hit', `+${u.flatDmg[i]} damage every Match`], ['blast', `+${u.blastPct[i]}% Blast chance`]], { bad: ['board', '−3 cards on the board'], words: ['blast', 'board'] });
        break;
      }
      case 'crossbow-sight': {
        const u = WEAPON_UPGRADES['crossbow-sight'];
        base = does(
          [
            ['marks', u.marks[i] === 1 ? 'Marks 1 card that always Crits' : `Marks ${u.marks[i]} cards that always Crit`],
            ['crit', `Marked Crits deal +${u.critBonusDmg[i]} damage`],
          ],
          { words: ['marks', 'crit'] }
        );
        break;
      }
      case 'bowling-ball': {
        const u = WEAPON_UPGRADES['bowling-ball'];
        base = does([['hit', `2 in a line clears it at ×${u.lineClearMult[i]}`], ['hit', `+${u.line3Dmg[i]} for all 3 in a line`]], { words: ['line'] });
        break;
      }
      case 'card-lasso': {
        const u = WEAPON_UPGRADES['card-lasso'];
        base = does([['hit', `+${u.caughtDmg[i]} damage for each one`]], { when: 'Cards caught between your 3', words: ['between'] });
        break;
      }
      case 'twin-seed': {
        const u = WEAPON_UPGRADES['twin-seed'];
        base = does([['clones', 'New cards can arrive as twins'], ['hit', `Matching twins pop for +${u.twinDmg[i]}`]]);
        break;
      }
      case 'golden-goose': {
        const u = WEAPON_UPGRADES['golden-goose'];
        const sh = u.shineCount[i];
        base = does([['hit', `+${u.eggDmg[i]} damage`], ['holo', sh === 1 ? '1 card turns Holo or Gold' : `${sh} cards turn Holo or Gold`]], {
          when: 'Every Match you leave the Egg',
          bad: ['mistake', 'Matching the Egg breaks it'],
          words: ['growing', 'holo', 'gold'],
        });
        break;
      }
      case 'clone-mirror': {
        const u = WEAPON_UPGRADES['clone-mirror'];
        base = does(
          [['clones', `Add ${u.copies[i]} copies of 3rd card to deck`], ['copy', 'Copies keep all its effects']],
          { when: `${u.chancePct[i]}% chance every Match`, words: ['deck'] }
        );
        break;
      }
      case 'proximity-mine': {
        const u = WEAPON_UPGRADES['proximity-mine'];
        base = does([['blast', `Puts ${u.mines[i]} Mines on the board`], ['blast', `Match one to blast +${u.mineBonusPct[i]}%`]], { words: ['mine', 'blast'] });
        break;
      }
      case 'bonsai-sapling': {
        const u = WEAPON_UPGRADES['bonsai-sapling'];
        base = does([['board', 'Leave the tree for 3 Matches'], ['hit', `Match it for +${u.harvestPct[i]}% all climb`]], { words: ['growing', 'all_climb'] });
        break;
      }
      case 'wild-card': {
        const u = WEAPON_UPGRADES['wild-card'];
        base = does([['wild', `${u.spawnPct[i]}% of new cards match anything`], ['hourglass', `+${u.useDmg[i]} and +${u.useSec[i]}s when used`]], {
          bad: ['hit', 'Wild Matches deal half damage'],
          words: ['wild'],
        });
        break;
      }
      case 'echo-stone': {
        const u = WEAPON_UPGRADES['echo-stone'];
        base = does([['echo', `+${u.echoPct[i]}% Echo chance`], ['hit', `Echoes deal +${u.echoFlatDmg[i]} more damage`]], { words: ['echo'] });
        break;
      }
      case 'prism-compass': {
        const u = WEAPON_UPGRADES['prism-compass'];
        base = does([['laser', `+${u.climbPct[i]}% Laser and Blast all climb`]], { set: 'different', words: ['prism', 'laser', 'blast', 'all_climb', 'trait'] });
        break;
      }
      case 'overvolt-coil': {
        const u = WEAPON_UPGRADES['overvolt-coil'];
        base = does([['bolts', `+${u.boltDmg[i]} damage`], ['bolts', `Brings back ${u.refillBolts[i]} bolt cards`]], { set: 'bolts' });
        break;
      }
      case 'sniper-lens': {
        const u = WEAPON_UPGRADES['sniper-lens'];
        base = does([['crit', `+${u.critPct[i]}% Crit chance`], ['slot_power', `Every Crit adds +${u.spotPower[i]} to a spot`]], { words: ['crit', 'slot_power'] });
        break;
      }
      case 'understudy': {
        const u = WEAPON_UPGRADES.understudy;
        const c = u.copies[i];
        base = does([['copy', c === 1 ? 'Copies left weapon 1 time' : `Copies left weapon ${c} times`], ['hit', `+${u.stageDmg[i]} bonus damage`]], {
          bad: ['mistake', 'Does nothing in the first slot'],
          words: ['weapon'],
        });
        break;
      }
      case 'world-brush': {
        const u = WEAPON_UPGRADES['world-brush'];
        base = does([['paint', 'Paints the whole board one color'], ['hit', `+${u.paintDmgPct[i]}% damage on that Match`]], { when: `${u.chancePct[i]}% chance every Match` });
        break;
      }
      default:
        return undefined;
    }
    return withWeaponPrice(id, base);
  }

  // ── Evolution Branch A ─────────────────────────────────────────────────────
  if (branch === 'A') {
    switch (id as LabWeaponId) {
      case 'link-stone': {
        const u = WEAPON_UPGRADES['link-stone'];
        return does([['links', `Adds ${u.evoALinks[i]} Links every Match`], ['links', `Links chain for +${u.evoAChainDmg[i]} each`]], { words: ['links'] });
      }
      case 'blast-powder': {
        const u = WEAPON_UPGRADES['blast-powder'];
        return does([['blast', `${u.blastPct[i]}% + 1 on 3 circles blasts column`], ['fire', `Then starts a Fire at ${u.evoAFirePct[i]}% damage`]], { words: ['blast', 'fire'] });
      }
      case 'flint-spark': {
        const u = WEAPON_UPGRADES['flint-spark'];
        return does([['fire', `${u.evoAFirePct[i]}% to burn ${u.evoABurnCards[i]} cards`], ['fire', '+1 Fire on 3 orange cards']], { words: ['fire'] });
      }
      case 'paint-roller': {
        const u = WEAPON_UPGRADES['paint-roller'];
        return does([['paint', `Paints ${u.evoAPaintCount[i]} and ${u.evoAHoloCount[i]} turn Holo`], ['hit', `+${u.evoAPaintDmg[i]} damage on each`]], { words: ['holo'] });
      }
      case 'falling-tiles': {
        const u = WEAPON_UPGRADES['falling-tiles'];
        return does([['hit', `+${u.evoADmgPerRow[i]} damage per fallen row`], ['coins', `Cards that fell pay +${u.evoACoins[i]} coins`]]);
      }
      case 'neat-freak': {
        const u = WEAPON_UPGRADES['neat-freak'];
        return does([['slot_power', `+${u.evoATouchDmg[i]} damage and +${u.evoASpotPower[i]} on spots`], ['board', 'Keeps the board sorted']], { when: 'Your 3 cards touch', words: ['touch', 'slot_power'] });
      }
      case 'field-stone': {
        const u = WEAPON_UPGRADES['field-stone'];
        return does([['board', `+${u.evoAExtraCards[i]} cards on the board`], ['slot_power', `+${u.evoASpotPower[i]} damage on your 3 spots`]], { words: ['board', 'slot_power'] });
      }
      case 'magnet': {
        const u = WEAPON_UPGRADES.magnet;
        return does([['marks', `Marks ${u.evoAMarks[i]} cards for +${u.markDmg[i]}`], ['laser', 'Each Mark fires a free Laser']], { words: ['marks', 'laser'] });
      }
      case 'war-drum': {
        const u = WEAPON_UPGRADES['war-drum'];
        return does([['streak', `+${u.fastDmg[i]} in a row and +${u.evoASpotPower[i]} on spots`], ['ricochet', `+${u.evoABouncePct[i]}% Bounce chance this floor`]], {
          when: FAST,
          words: ['fast_set', 'ricochet', 'this_floor', 'slot_power'],
        });
      }
      case 'keen-dagger': {
        const u = WEAPON_UPGRADES['keen-dagger'];
        return does([['crit', `+${u.evoACritPct[i]}% Crit chance`]], { bad: ['coins', '−20% coins'], words: ['crit'] });
      }
      case 'snowball': {
        const u = WEAPON_UPGRADES.snowball;
        const b = u.evoABlastCount[i];
        return does([['hit', `Grows +${u.evoAGrowDmg[i]} damage every Match`], ['blast', `Every 3rd Match fires ${plural(b, 'Blast', 'Blasts')}`]], {
          bad: ['mistake', 'A mistake cuts it in half'],
          words: ['blast'],
        });
      }
      case 'mirror-splitter': {
        const u = WEAPON_UPGRADES['mirror-splitter'];
        return does([['laser', `Puts ${u.evoAMirrors[i]} Mirrors on the board`], ['laser', `Match for ${u.evoALasers[i]} Lasers at +${u.laserBonusPct[i]}% damage`]], { words: ['laser'] });
      }
      case 'oil-canister': {
        const u = WEAPON_UPGRADES['oil-canister'];
        return does([['fire', `Spills Oil on ${u.evoAOilCards[i]} cards`], ['paint', `+${u.oilFireBonusPct[i]}% Oil Fire and returns orange`]], { words: ['oil', 'fire'] });
      }
      case 'mirror-shard': {
        const u = WEAPON_UPGRADES['mirror-shard'];
        return does([['slot_power', `+${u.evoARowPower[i]} damage on its whole row`]], { when: 'Use a spot 2 Matches in a row', words: ['slot_power'] });
      }
      case 'prismatic-ray': {
        const u = WEAPON_UPGRADES['prismatic-ray'];
        return does([['laser', `${u.laserPct[i]}% +1 Rainbow zaps row and column`], ['laser', `Lasers deal +${u.evoALaserBonusPct[i]}% damage`]], { words: ['laser', 'rainbow'] });
      }
      case 'chaos-shard': {
        const u = WEAPON_UPGRADES['chaos-shard'];
        const h = u.evoAHoloCount[i];
        return does([['ricochet', `${u.bouncePct[i]}% Bounce on ${u.evoABounceHits[i]} cards`], ['holo', h === 1 ? 'Turns 1 card Holo' : `Turns ${h} cards Holo`]], { words: ['ricochet', 'holo'] });
      }
      case 'rally-horn': {
        const u = WEAPON_UPGRADES['rally-horn'];
        const l = u.evoALasers[i];
        return does([['bolts', `+${u.evoABoltGrow[i]} Bolt damage every time`], ['laser', `Fires ${plural(l, 'free Laser', 'free Lasers')}`]], { set: 'bolts', words: ['bolts', 'laser', 'all_climb'] });
      }
      case 'pinata': {
        const u = WEAPON_UPGRADES.pinata;
        return does([['holo', 'Turns up to 8 around it Holo'], ['coins', `Pays +${Math.round(u.bountyDmg[i] * u.evoAMult[i])} and +${Math.round(u.bountyCoins[i] * u.evoAMult[i])} coins`]], { when: 'Break the Piñata', words: ['pinata', 'holo'] });
      }
      case 'greedy-chest': {
        const u = WEAPON_UPGRADES['greedy-chest'];
        return does([['coins', `${u.evoAReplants[i]} new Chests appear`], ['hit', `Grows +${u.growDmg[i]} and +${u.growCoins[i]} coins`]], { when: 'Match the Chest', words: ['growing'] });
      }
      case 'aegis-ward': {
        const u = WEAPON_UPGRADES['aegis-ward'];
        const g = u.evoAGainEvery3[i];
        return does([['shields', `${u.evoAStartShields[i]} Shields and +${u.dmgPerShield[i]} each`], ['shields', `${plural(g, 'more Shield', 'more Shields')} every 3rd Match`]], { words: ['shields'] });
      }
      case 'trash-compactor': {
        const u = WEAPON_UPGRADES['trash-compactor'];
        const every = u.evoAWipeEvery[i] === 2 ? '2nd' : '3rd';
        return does([['hit', `+${u.evoAFlatDmg[i]} damage and +${u.blastPct[i]}% Blast`], ['blast', `Every ${every} Match wipes the board`]], { bad: ['board', '−3 cards on the board'], words: ['blast', 'board_wipe', 'board'] });
      }
      case 'crossbow-sight': {
        const u = WEAPON_UPGRADES['crossbow-sight'];
        return does([['marks', `Marks ${u.evoAMarks[i]} cards that always Crit`], ['marks', `Marked Crits deal ×${u.evoACritMult[i]}`]], { words: ['marks', 'crit'] });
      }
      case 'bowling-ball': {
        const u = WEAPON_UPGRADES['bowling-ball'];
        return does([['slot_power', `+${u.evoASpotPower[i]} on every cleared spot`], ['hit', `×${u.lineClearMult[i]} clear and +${u.line3Dmg[i]} for all 3`]], {
          when: 'Match 2 or 3 in a line',
          words: ['slot_power', 'line'],
        });
      }
      case 'card-lasso': {
        const u = WEAPON_UPGRADES['card-lasso'];
        return does([['hit', `+${u.evoACaughtDmg[i]} for each one`], ['hit', `+${u.evoAMatchBonus[i]} more when matched`]], { when: 'Cards caught between your 3', words: ['between'] });
      }
      case 'twin-seed': {
        const u = WEAPON_UPGRADES['twin-seed'];
        return does([['clones', `More twins pop for +${u.evoATwinDmg[i]} each`], ['echo', `+${u.evoAEchoPct[i]}% Echo per twin popped`]], { words: ['echo'] });
      }
      case 'golden-goose': {
        const u = WEAPON_UPGRADES['golden-goose'];
        const sh = u.shineCount[i];
        return does([['hit', `+${u.evoAEggDmg[i]} damage`], ['holo', sh === 1 ? '1 card turns Holo and Gold' : `${sh} cards turn Holo and Gold`]], {
          when: 'Every Match you leave the Egg',
          bad: ['mistake', 'Matching the Egg breaks it'],
          words: ['growing', 'holo', 'gold'],
        });
      }
      case 'clone-mirror': {
        const u = WEAPON_UPGRADES['clone-mirror'];
        return does(
          [['clones', `Add ${u.evoACopies[i]} copies keeping all effects`], ['holo', `Each gets Holo and +${u.evoACopyDmg[i]} damage`]],
          { when: `${u.evoAChancePct[i]}% to copy 3rd card to deck`, words: ['deck', 'holo'] }
        );
      }
      case 'proximity-mine': {
        const u = WEAPON_UPGRADES['proximity-mine'];
        return does([['blast', `Puts ${u.evoAMines[i]} Mines on the board`], ['blast', `Mines chain at +${u.mineBonusPct[i]}% blast`]], { words: ['mine', 'blast'] });
      }
      case 'bonsai-sapling': {
        const u = WEAPON_UPGRADES['bonsai-sapling'];
        return does([['hit', `Match for +${u.evoAHarvestPct[i]}% damage all climb`], ['board', 'Then a new one appears']], {
          when: 'Grows in 2 Matches',
          words: ['growing', 'all_climb'],
        });
      }
      case 'wild-card': {
        const u = WEAPON_UPGRADES['wild-card'];
        return does([['wild', `${u.evoASpawnPct[i]}% get a wild trait at full damage`], ['hourglass', `+${u.useDmg[i]} damage and +${u.useSec[i]}s when used`]], { words: ['wild', 'trait'] });
      }
      case 'echo-stone': {
        const u = WEAPON_UPGRADES['echo-stone'];
        return does([['echo', `+${u.evoAEchoPct[i]}% Echo chance and +${u.echoFlatDmg[i]} damage`], ['holo', `Every Echo turns ${u.evoAHoloCount[i]} cards Holo`]], { words: ['echo', 'holo'] });
      }
      case 'prism-compass': {
        const u = WEAPON_UPGRADES['prism-compass'];
        return does([['laser', `+${u.evoAClimbPct[i]}% Laser and Blast all climb`], ['echo', `+${u.evoAEchoClimbPct[i]}% Echo all climb`]], {
          set: 'different',
          words: ['prism', 'laser', 'blast', 'echo', 'all_climb', 'trait'],
        });
      }
      case 'overvolt-coil': {
        const u = WEAPON_UPGRADES['overvolt-coil'];
        return does([['bolts', `+${u.evoABoltDmg[i]} damage and brings ${u.refillBolts[i]} bolts`], ['bolts', `Turns ${u.evoADeckBolts[i]} deck cards into bolts`]], { set: 'bolts', words: ['deck'] });
      }
      case 'sniper-lens': {
        const u = WEAPON_UPGRADES['sniper-lens'];
        return does([['crit', `+${u.evoACritPct[i]}% Crit chance`], ['slot_power', `Every Crit adds +${u.spotPower[i]} to 3 spots`]], { words: ['crit', 'slot_power'] });
      }
      case 'understudy': {
        const u = WEAPON_UPGRADES.understudy;
        const c = u.evoACopies[i];
        return does([['copy', c === 1 ? 'Copies both neighbors 1 time' : `Copies both neighbors ${c} times`], ['hit', `+${u.evoAStageDmg[i]} bonus damage`]], { words: ['weapon'] });
      }
      case 'world-brush': {
        const u = WEAPON_UPGRADES['world-brush'];
        return does([['paint', 'Paints the whole board one color'], ['holo', `+${u.evoADmgPct[i]}% and ${u.evoAHoloCount[i]} cards Holo`]], {
          when: `${u.evoAChancePct[i]}% chance every Match`,
          words: ['holo'],
        });
      }
      default:
        return undefined;
    }
  }

  // ── Evolution Branch B ─────────────────────────────────────────────────────
  switch (id as LabWeaponId) {
    case 'link-stone': {
      const u = WEAPON_UPGRADES['link-stone'];
      return does([['links', `Adds ${u.links[i]} Links every Match`], ['hit', `Every Link that pops deals +${u.evoBPopDmg[i]}`]], { words: ['links'] });
    }
    case 'blast-powder': {
      const u = WEAPON_UPGRADES['blast-powder'];
      return does([['blast', `${u.blastPct[i]}% + 1 on 3 circles blasts all 8`], ['blast', `Blasts deal +${u.evoBBlastBonusPct[i]}% damage`]], { words: ['blast'] });
    }
    case 'flint-spark': {
      const u = WEAPON_UPGRADES['flint-spark'];
      return does([['fire', `${u.firePct[i]}% + 1 on 3 orange burns ${u.burnCards[i]} cards`], ['fire', `Fires deal ×${u.evoBFireMult[i]} damage`]], { words: ['fire'] });
    }
    case 'paint-roller': {
      const u = WEAPON_UPGRADES['paint-roller'];
      return does([['paint', `Paints ${u.paintCount[i]} cards for +${u.paintDmg[i]} damage`], ['holo', `Same color hits ×${u.evoBColorMult[i]} and turns Holo`]], { words: ['holo'] });
    }
    case 'falling-tiles': {
      const u = WEAPON_UPGRADES['falling-tiles'];
      return does([['board', 'Cards fall to fill the gaps'], ['hit', `+${u.evoBDmgPerRow[i]} damage per fallen row`]]);
    }
    case 'neat-freak': {
      const u = WEAPON_UPGRADES['neat-freak'];
      return does([['hit', `+${u.evoBTouchDmg[i]} damage`], ['board', 'Keeps the board sorted']], { when: 'Your 3 cards touch', words: ['touch'] });
    }
    case 'field-stone': {
      const u = WEAPON_UPGRADES['field-stone'];
      return does([['board', `+${u.extraCards[i]} cards and all start Sticky`], ['hit', `+${u.evoBPctPer3[i]}% all climb per 3 cleared`]], { words: ['board', 'sticky', 'all_climb'] });
    }
    case 'magnet': {
      const u = WEAPON_UPGRADES.magnet;
      return does([['marks', `Marks ${u.marks[i]} cards for +${u.evoBMarkDmg[i]}`], ['echo', `Each Mark adds +${u.evoBEchoPct[i]}% Echo`]], { words: ['marks', 'echo'] });
    }
    case 'war-drum': {
      const u = WEAPON_UPGRADES['war-drum'];
      return does([['streak', `+${u.evoBFastDmg[i]} per fast Match in a row`], ['crit', `+${u.evoBCritPct[i]}% Crit this floor`]], {
        when: FAST,
        words: ['fast_set', 'crit', 'this_floor'],
      });
    }
    case 'keen-dagger': {
      const u = WEAPON_UPGRADES['keen-dagger'];
      return does([['crit', `+${u.evoBCritPct[i]}% Crit chance`], ['crit', `Crits deal ×${u.evoBCritMult[i]} damage`]], { bad: ['coins', '−20% coins'], words: ['crit'] });
    }
    case 'snowball': {
      const u = WEAPON_UPGRADES.snowball;
      return does([['hit', `Grows +${u.evoBGrowDmg[i]} every Match`], ['hit', `Hits for ×${u.evoBHitMult[i]} Snowball damage`]], { bad: ['mistake', 'A mistake cuts it in half'] });
    }
    case 'mirror-splitter': {
      const u = WEAPON_UPGRADES['mirror-splitter'];
      const h = u.evoBHoloCount[i];
      return does([['laser', `Mirror Lasers deal ×${u.evoBLaserMult[i]}`], ['holo', h === 1 ? 'They turn 1 card Holo' : `They turn ${h} cards Holo`]], {
        when: `Puts ${u.mirrors[i]} Mirrors on the board`,
        words: ['laser', 'holo'],
      });
    }
    case 'oil-canister': {
      const u = WEAPON_UPGRADES['oil-canister'];
      const b = u.evoBBlasts[i];
      return does([['fire', `Oil Fires deal ×${u.evoBOilMult[i]}`], ['blast', `Then fire ${plural(b, 'free Blast', 'free Blasts')}`]], {
        when: `Spills Oil on ${u.oilCards[i]} cards`,
        words: ['oil', 'fire', 'blast'],
      });
    }
    case 'mirror-shard': {
      const u = WEAPON_UPGRADES['mirror-shard'];
      return does([['slot_power', `+${u.evoBSpotPower[i]} damage on that spot`]], { when: 'Use a spot 2 Matches in a row', words: ['slot_power'] });
    }
    case 'prismatic-ray': {
      const u = WEAPON_UPGRADES['prismatic-ray'];
      return does([['laser', `${u.laserPct[i]}% + 1 on Rainbow Lasers a row`], ['laser', `Lasers deal ×${u.evoBLaserMult[i]} damage`]], { words: ['laser', 'rainbow'] });
    }
    case 'chaos-shard': {
      const u = WEAPON_UPGRADES['chaos-shard'];
      return does([['ricochet', `${u.evoBBouncePct[i]}% to Bounce on ${u.bounceHits[i]} cards`], ['hit', `Bounces deal ×${u.evoBBounceMult[i]} damage`]], { words: ['ricochet'] });
    }
    case 'rally-horn': {
      const u = WEAPON_UPGRADES['rally-horn'];
      const l = u.evoBLasers[i];
      return does([['bolts', `Bolt damage +${u.boltGrow[i]} and ×${u.evoBBoltMult[i]}`], ['laser', `Fires ${plural(l, 'free Laser', 'free Lasers')}`]], { set: 'bolts', words: ['bolts', 'laser', 'all_climb'] });
    }
    case 'pinata': {
      const u = WEAPON_UPGRADES.pinata;
      return does([['blast', 'Match both to wipe the board'], ['hit', `Each pays +${u.bountyDmg[i]} and +${u.bountyCoins[i]} coins`]], { when: 'Hangs 2 Piñatas on the board', words: ['pinata', 'board_wipe'] });
    }
    case 'greedy-chest': {
      const u = WEAPON_UPGRADES['greedy-chest'];
      return does([['hit', `Doubles from +${u.growDmg[i]} and +${u.growCoins[i]} coins`], ['coins', 'Match it and a new one appears']], { when: 'Every Match you leave the Chest', words: ['growing'] });
    }
    case 'aegis-ward': {
      const u = WEAPON_UPGRADES['aegis-ward'];
      return does([['shields', `${u.evoBStartShields[i]} Shields and +${u.dmgPerShield[i]} each`], ['blast', 'Every 3rd Match each fires a Blast']], { words: ['shields', 'blast'] });
    }
    case 'trash-compactor': {
      const u = WEAPON_UPGRADES['trash-compactor'];
      return does([['hit', `+${u.flatDmg[i]} and +${u.evoBDmgPct[i]}% damage`], ['blast', `+${u.blastPct[i]}% Blast chance`]], {
        bad: ['board', 'Only 6 cards on the board'],
        words: ['blast', 'board'],
      });
    }
    case 'crossbow-sight': {
      const u = WEAPON_UPGRADES['crossbow-sight'];
      const l = u.evoBLasers[i];
      return does([['laser', `Each Mark fires ${plural(l, 'free Laser', 'free Lasers')}`], ['crit', `Marked Crits deal +${u.critBonusDmg[i]} damage`]], {
        when: u.marks[i] === 1 ? 'Marks 1 card that always Crits' : `Marks ${u.marks[i]} cards that always Crit`,
        words: ['marks', 'crit', 'laser'],
      });
    }
    case 'bowling-ball': {
      const u = WEAPON_UPGRADES['bowling-ball'];
      return does([['hit', `Line clears deal ×${u.evoBClearMult[i]}`], ['hit', `+${Math.round(u.line3Dmg[i] * u.evoBClearMult[i])} for all 3 in a line`]], { words: ['line'] });
    }
    case 'card-lasso': {
      const u = WEAPON_UPGRADES['card-lasso'];
      return does([['hit', `+${u.evoBCaughtDmg[i]} damage for each one`]], { when: 'Cards caught between your 3', words: ['between'] });
    }
    case 'twin-seed': {
      const u = WEAPON_UPGRADES['twin-seed'];
      return does([['clones', 'New cards can arrive as twins'], ['hit', `+${u.evoBTwinDmg[i]} for each twin that pops`]]);
    }
    case 'golden-goose': {
      const u = WEAPON_UPGRADES['golden-goose'];
      return does([['hit', `Stores +${u.evoBStoreDmg[i]} damage inside`], ['hit', 'Match it to burst and lay a new Egg']], { when: 'Every Match you leave the Egg', words: ['growing'] });
    }
    case 'clone-mirror': {
      const u = WEAPON_UPGRADES['clone-mirror'];
      return does(
        [['clones', `Add ${u.copies[i]} copies with all effects`], ['hit', `3 identical cards hit ×${u.evoBIdenticalMult[i]} and copy`]],
        { when: `${u.chancePct[i]}% copies 3rd card to deck`, words: ['clones', 'deck'] }
      );
    }
    case 'proximity-mine': {
      const u = WEAPON_UPGRADES['proximity-mine'];
      return does([['blast', `Mines blast for +${u.evoBMineBonusPct[i]}% damage`], ['slot_power', `+${u.evoBSpotPower[i]} on every spot they hit`]], {
        when: `Puts ${u.mines[i]} Mines on the board`,
        words: ['mine', 'blast', 'slot_power'],
      });
    }
    case 'bonsai-sapling': {
      const u = WEAPON_UPGRADES['bonsai-sapling'];
      return does([['hit', `+${u.evoBHarvestPct[i]}% damage all climb`], ['coins', `+${u.evoBCoins[i]} coins`]], { when: 'Match the grown tree', words: ['growing', 'all_climb'] });
    }
    case 'wild-card': {
      const u = WEAPON_UPGRADES['wild-card'];
      return does([['coins', `+${u.useDmg[i]} damage +${u.evoBCoins[i]} coins +${u.useSec[i]}s`], ['hit', `×${u.evoBNextMult[i]} next non-Wild Match`]], {
        when: `${u.spawnPct[i]}% of new cards are Wild`,
        bad: ['hit', 'Wild Matches deal half damage'],
        words: ['wild'],
      });
    }
    case 'echo-stone': {
      const u = WEAPON_UPGRADES['echo-stone'];
      return does([['echo', `Echoes deal +${u.echoFlatDmg[i]} and ×${u.evoBEchoMult[i]}`], ['echo', `+${u.evoBGrowPct[i]}% Echo this floor every Match`]], {
        when: `+${u.echoPct[i]}% Echo chance`,
        words: ['echo', 'this_floor'],
      });
    }
    case 'prism-compass': {
      const u = WEAPON_UPGRADES['prism-compass'];
      return does([['laser', `+${u.evoBClimbPct[i]}% Laser and Blast all climb`], ['blast', `Fires ${u.evoBShots[i]} Lasers and Blasts`]], {
        set: 'different',
        words: ['prism', 'laser', 'blast', 'all_climb', 'trait'],
      });
    }
    case 'overvolt-coil': {
      const u = WEAPON_UPGRADES['overvolt-coil'];
      return does([['bolts', `+${u.evoBBoltDmg[i]} damage`], ['bolts', `Brings back ${u.refillBolts[i]} bolt cards`]], { set: 'bolts' });
    }
    case 'sniper-lens': {
      const u = WEAPON_UPGRADES['sniper-lens'];
      return does([['crit', `+${u.evoBCritPct[i]}% Crit and ×${u.evoBCritMult[i]} Crit damage`], ['slot_power', `Every Crit adds +${u.spotPower[i]} to a spot`]], { words: ['crit', 'slot_power'] });
    }
    case 'understudy': {
      const u = WEAPON_UPGRADES.understudy;
      return does([['copy', `Copies left weapon ${u.evoBCopies[i]} times`], ['crit', `+${u.evoBCritPct[i]}% Crit chance`]], { words: ['weapon', 'crit'] });
    }
    case 'world-brush': {
      const u = WEAPON_UPGRADES['world-brush'];
      return does([['paint', 'Paints the whole board one color'], ['coins', `+${u.evoBDmgPct[i]}% and ${u.evoBGoldCount[i]} cards Gold`]], {
        when: `${u.evoBChancePct[i]}% chance every Match`,
        words: ['gold'],
      });
    }
    default:
      return undefined;
  }
};

/** Compact 5-level summary rows for the `?` Info page (`Lv 1` .. `Lv 5`), highlighting what jumps at each level. */
export const buildWeaponLevelTrack = (
  id: string,
  evolved = false,
  branch: 'A' | 'B' = 'A'
): { level: LabWeaponLevel; summary: string }[] => {
  const levels: LabWeaponLevel[] = [1, 2, 3, 4, 5];
  const all = levels.map(lv => buildWeaponBullets(id, lv, evolved, branch));
  if (all.some(b => !b)) return [];
  const numsOf = (b: LabBullets): string[] => {
    const src = [b.when ?? '', ...b.good.map(g => g.text)].join(' · ');
    return src.match(/[+×]?\d+(?:\.\d+)?(?:%|st|nd|rd|th|s(?!\w))?/g) ?? [];
  };
  const matrix = all.map(b => numsOf(b!));
  const maxCols = Math.max(...matrix.map(r => r.length));
  const varyingCols: number[] = [];
  for (let c = 0; c < maxCols; c++) {
    const vals = new Set(matrix.map(r => r[c] ?? ''));
    if (vals.size > 1) varyingCols.push(c);
  }
  return levels.map((lv, idx) => {
    const picks = (varyingCols.length > 0 ? varyingCols : [0])
      .map(c => matrix[idx][c])
      .filter(Boolean);
    return { level: lv, summary: picks.join(' · ') };
  });
};
