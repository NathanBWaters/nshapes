/**
 * What each of the 15 rule-breaking heroes does (`heroRules.ts` — Master Plan v3 §4.2–4.3).
 *
 * The engine, the balance harness, the Shop affinity tag (`fitsLabHero`), and the little sign
 * beside the hero (`LabHeroTell.tsx`) all ask here, and `LAB_HERO_BULLETS` says it in words.
 */
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from './catalog';
import type { LabFightState, LabShopOfferKind } from './types';

/** Sets made within 5s (2T), 6.5s (3T), or 10s (4T) count as fast Sets (matching human median scan physics). */
export const HERO_FAST_MS = 5000;
export const HERO_FAST_3T_MS = 6500;
export const HERO_FAST_4T_MS = 10000;

/** Pinned logical slot index for Cairn Turtle's Middle Spot (exists on all 6–18 boards!). */
export const HERO_CAIRN_SLOT = 4;

/** Canonical sentinel hero for truly neutral balance simulations (zero static hero bias or passive!). */
export const NEUTRAL_SIM_FIGHTER = '__neutral__' as unknown as CharacterName;

/** Canonical starting Hints on ALL 15 heroes (strict 3-Hint scarcity economy). */
export const LAB_STARTING_HINTS = 3;
export const LAB_MAX_HINTS = 5;

export const HERO = {
  // Global defaults
  startingHints: LAB_STARTING_HINTS,
  defaultMaxHearts: 8,
  defaultMaxWeapons: 6,
  defaultStarterCoins: 25,

  // 1. Cairn Turtle (Pinned Middle Spot 4, +6 start / +12 grow, 0.90x without)
  turtleSlot: HERO_CAIRN_SLOT,
  turtleStart: 6,
  turtleGrow: 12,
  turtleOther: 0.9,

  // 2. Emperor Penguin (Color anchor, Rainbow free Laser +1 per 4 Rainbows, 0.75x non-Rainbow)
  penguinOther: 0.75,
  penguinRainbowsPerLaser: 4,

  // 3. Axolotl (+96% Echo, every Echo heals 1 heart, 0.99x on Sets you make)
  axolotlEcho: 96,
  axolotlHeal: 1,
  axolotlOwn: 0.99,

  // 4. Monkey (Left <-> Right wing mirror at 1.08x + full mirror volley; middle column never mirrors)
  monkeyMirrorMult: 1.08,
  monkeySet: 1.0,

  // 5. Panda (3 Weapon slots, ALL damage x1.92)
  pandaMaxWeapons: 3,
  pandaAllDmgMult: 1.92,

  // 6. Crafty Platypus (Base match = 0, Weapons/Lasers/Blasts/Fire/Bounces x3)
  platypusBaseMult: 0,
  platypusGearMult: 3,

  // 7. March Hare (Sets 1 & 2 0.75x damage; Every 3rd Set Crits & fires chain 3x)
  hareBeat: 3,
  hareOnBeat: 1,
  hareSalvoReplays: 3,
  hareOffBeat: 0.75,

  // 8. Sleepy Sloth (0.75x clock speed, wait 4s for x1.4 damage, <4s 0.65x damage, +4s stall buffer)
  slothWaitMs: 4000,
  slothClockSpeedMult: 0.75,
  slothWaited: 1.4,
  slothRushed: 0.65,
  slothStallBufferMs: 4000,

  // 9. Plump Pig (+8% Shop interest, +1% damage per 4 coins held, 80 starter coins)
  pigInterestPct: 8,
  pigCoinsPerPct: 4,
  pigStarterCoins: 80,

  // 10. Bandit Raccoon (9 Weapon slots, +18% damage for each weapon, 2 free Shop Rolls, 55 starter coins)
  raccoonMaxWeapons: 9,
  raccoonRolls: 2,
  raccoonPerWeapon: 0.18,
  raccoonStarterCoins: 55,

  // 11. Orange Tabby (12 Max Hearts, Blood Shop 1 Max Heart/item min 4, +120% dmg, +20% more per spent Max Heart up to 3, 1.0x fight coins)
  tabbyMaxHearts: 12,
  tabbyMinMaxHearts: 4,
  tabbyBaseDmg: 1.2,
  tabbyBloodDmgPerHeart: 0.2,
  tabbyBloodMaxBonusHearts: 3,
  tabbyCoinMult: 1.0,

  // 12. Sly Fox (Clocks 12% shorter; Sets <5s [<6.5s on 3T, <10s on 4T] fire all Weapons 2x & +1s)
  foxFastMs: HERO_FAST_MS,
  foxFast3tMs: HERO_FAST_3T_MS,
  foxFast4tMs: HERO_FAST_4T_MS,
  foxClockStartMult: 0.88,
  foxSeconds: 1,
  foxWeaponRepeats: 2,

  // 13. Corgi (match the golden ball -> +168 damage, x2 Set, and the card turns Holo & Gold for good)
  corgiFetchBurst: 168,
  corgiBallMult: 2,
  corgiAlreadyUpgradedPower: 115,

  // 14. Ember Tiger (Color anchor, All-Orange free Fire & Oil Slick Orange refills, non-Orange 0.45x)
  tigerOther: 0.45,

  // 15. Chill Capybara (Shape anchor, All-Bolt zaps Bolts & converts 1 deck card, non-Bolt 0.70x)
  capybaraOther: 0.7,
  capybaraDeckConverts: 1,
} as const;

/** Monkey's Left <-> Right wing mirror slot lookup (Col 0 <-> Col 2; Col 1 is the calm seam). */
export const getMirrorSlot = (slot: number, boardLen: number, cols = 3): number | null => {
  if (slot < 0 || slot >= boardLen || cols < 2) return null;
  const row = Math.floor(slot / cols);
  const col = slot % cols;
  const mirrorCol = cols - 1 - col;
  if (mirrorCol === col) return null;
  const target = row * cols + mirrorCol;
  return target < boardLen ? target : null;
};

/** What a hero needs to know about a Set to compute its whole-chain habit multiplier. */
export interface HeroSet {
  /** The game made this one, not the player: nobody is punished for timing/beat on an Echo. */
  isEcho: boolean;
  /** Which manual Set of the floor this is, from 1. */
  nth: number;
  /** How long the player had the board before it (ms). */
  waitedMs: number;
  rainbow: boolean;
  bolts: boolean;
  /** All 3 matched cards are Orange (Ember Tiger). */
  orange?: boolean;
  /** Legacy/general bonus-card check (used alongside `goldenBall` for Corgi). */
  bonusCard: boolean;
  /** Includes Corgi's Golden Ball card. */
  goldenBall?: boolean;
  /** Uses Cairn Turtle's Middle Spot (pinned logical slot 4). */
  middle: boolean;
  /** Active trait count on the board (Sly Fox relaxes <5s -> <7s on 4T boards). */
  activeTraitCount?: number;
}

/** On March Hare's salvo beat: every 3rd manual Set. */
export const onHareBeat = (nth: number): boolean => nth > 0 && nth % HERO.hareBeat === 0;

/** Sly Fox's active fast-Set window (5s on 2T; 6.5s on 3T; 9s on 4T). */
export const foxFastWindowMs = (activeTraitCount?: number): number => {
  const traits = activeTraitCount ?? 2;
  if (traits >= 4) return HERO.foxFast4tMs;
  if (traits >= 3) return HERO.foxFast3tMs;
  return HERO.foxFastMs;
};

/**
 * Orange Tabby's damage: a flat bonus, plus more for each Max Heart spent in the Shop (up to 3).
 * The flat part matters: over 3 real climbs one heart was spent in total, so a bonus that needs hearts is no bonus.
 */
export const tabbyBloodDamageMult = (maxHearts: number): number => {
  const spent = Math.min(HERO.tabbyBloodMaxBonusHearts, Math.max(0, HERO.tabbyMaxHearts - maxHearts));
  return 1 + HERO.tabbyBaseDmg + spent * HERO.tabbyBloodDmgPerHeart;
};

/**
 * Whole-chain habit multiplier for all 15 rule-breaking heroes (Master Plan v3 §4.2).
 * Applied ONCE across the whole chain inside `pushStep` (fixing Bug B4!).
 */
export const heroSetWorth = (hero: CharacterName, set: HeroSet): { mult: number; word?: string } => {
  const times = (mult: number, word: string) => ({ mult, word: `×${mult} ${word}` });
  switch (hero) {
    case 'Cairn Turtle':
      return set.isEcho || set.middle ? { mult: 1 } : times(HERO.turtleOther, 'Missed Middle Spot');
    case 'Emperor Penguin':
      return set.rainbow ? { mult: 1 } : times(HERO.penguinOther, 'Not a Rainbow');
    case 'Axolotl':
      return set.isEcho ? { mult: 1 } : times(HERO.axolotlOwn, 'Manual Set');
    case 'Monkey':
      return HERO.monkeySet === 1 ? { mult: 1 } : times(HERO.monkeySet, 'Mirror split');
    case 'Panda':
      return times(HERO.pandaAllDmgMult, '3-Slot Power');
    case 'Crafty Platypus':
      // Platypus zeros ONLY the bare match step (zeroBaseMatchDmg) and triples Weapons/Procs (x3).
      return { mult: 1 };
    case 'March Hare':
      if (set.isEcho) return { mult: 1 };
      return onHareBeat(set.nth)
        ? { mult: HERO.hareOnBeat, word: 'Salvo ×3' }
        : times(HERO.hareOffBeat, 'Building salvo');
    case 'Sleepy Sloth':
      if (set.isEcho) return { mult: 1 };
      return set.waitedMs >= HERO.slothWaitMs
        ? times(HERO.slothWaited, 'Rested')
        : times(HERO.slothRushed, 'Too soon');
    case 'Plump Pig':
      // Pig scales via +1% damage per few coins held (`HERO.pigCoinsPerPct`, computed live from `run.coins`).
      return { mult: 1 };
    case 'Bandit Raccoon':
    case 'Orange Tabby':
      return { mult: 1 };
    case 'Sly Fox':
      return { mult: 1 };
    case 'Corgi':
      return !set.isEcho && set.goldenBall ? times(HERO.corgiBallMult, 'Golden ball') : { mult: 1 };
    case 'Ember Tiger':
      return set.orange ? { mult: 1 } : times(HERO.tigerOther, 'Not all Orange');
    case 'Chill Capybara':
      return set.bolts ? { mult: 1 } : times(HERO.capybaraOther, 'Not all Bolts');
    default:
      return { mult: 1 };
  }
};

/** Whether a Shop item fits a hero's synergies or is their own Global Signature. */
export const fitsLabHero = (fighter: CharacterName, kind: LabShopOfferKind, itemId: string): boolean => {
  if ((fighter as string) === '__neutral__') return false;
  const passive = getLabFighterPassive(fighter);
  const loves = passive.synergies;
  if (kind === 'weapon') {
    // Cairn Turtle relies on scanning pinned Middle Spot 4 — never bait it into 18-card Field Stone clutter!
    if (fighter === 'Cairn Turtle' && itemId === 'field-stone') return false;
    const w = LAB_WEAPON_MAP.get(itemId);
    if (!w) return false;
    if (passive.starterWeapons.includes(itemId)) return true;
    return w.produces.some(a => loves.includes(a));
  }
  if (kind === 'craft') {
    const c = LAB_SHOP_CRAFT_MAP.get(itemId);
    return Boolean(c?.tags?.some(a => loves.includes(a)));
  }
  if (kind === 'dare') return false;
  const r = LAB_RELIC_MAP.get(itemId);
  if (!r) return false;
  if (r.signatureOf === fighter) return true;
  return r.from.some(a => loves.includes(a)) || r.to.some(a => loves.includes(a));
};

/** The sign beside a hero whose habit is about time or beat cadence, so nobody counts in their head. */
export type HeroTell =
  /** A ring that empties (be quick) or fills up (wait), and whether a Set made now is boosted. */
  | { kind: 'ring'; share: number; good: boolean; says: string }
  /** Where the next Set falls in the count. */
  | { kind: 'beats'; next: number; of: number; good: boolean; says: string };

export const heroTell = (
  hero: CharacterName,
  fight: Pick<LabFightState, 'matches' | 'elapsedMs' | 'lastMatchAtMs'> & {
    activeAttributes?: readonly unknown[];
    baseAttributes?: readonly unknown[];
  }
): HeroTell | null => {
  const waited = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  if (hero === 'Sly Fox') {
    const windowMs = foxFastWindowMs(fight.baseAttributes?.length ?? fight.activeAttributes?.length);
    const share = fight.matches === 0 ? 1 : Math.max(0, 1 - waited / windowMs);
    return {
      kind: 'ring',
      share,
      good: share > 0,
      says: share > 0 ? 'Be quick: weapons fire twice' : 'Too slow for a bonus',
    };
  }
  if (hero === 'Sleepy Sloth') {
    const share = Math.min(1, waited / HERO.slothWaitMs);
    return {
      kind: 'ring',
      share,
      good: share >= 1,
      says: share >= 1 ? `Now: ×${HERO.slothWaited} damage` : `Wait: −${Math.round((1 - HERO.slothRushed) * 100)}% damage`,
    };
  }
  if (hero === 'March Hare') {
    const next = (fight.matches % HERO.hareBeat) + 1;
    return {
      kind: 'beats',
      next,
      of: HERO.hareBeat,
      good: next === HERO.hareBeat,
      says: next === HERO.hareBeat
        ? 'This Set Crits and fires 3 times'
        : `Set ${next} of ${HERO.hareBeat}`,
    };
  }
  return null;
};
