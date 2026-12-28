/**
 * What each of the 15 rule-breaking heroes does (`heroRules.ts` — Master Plan v3 §4.2–4.3).
 *
 * The engine, the balance harness, the Shop affinity tag (`fitsLabHero`), and the little sign
 * beside the hero (`LabHeroTell.tsx`) all ask here, and `LAB_HERO_BULLETS` says it in words.
 */
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from './catalog';
import type { LabFightState, LabShopOfferKind } from './types';

/** Sets made within 5 seconds count as fast Sets (relaxed to 7s on 4-trait boards for Sly Fox). */
export const HERO_FAST_MS = 5000;
export const HERO_FAST_4T_MS = 7000;

/** Pinned logical slot index for Cairn Turtle's Middle Spot (exists on all 6–18 boards!). */
export const HERO_CAIRN_SLOT = 4;

/** Canonical starting Hints on ALL 15 heroes (strict 3-Hint scarcity economy). */
export const LAB_STARTING_HINTS = 3;
export const LAB_MAX_HINTS = 5;

export const HERO = {
  // Global defaults
  startingHints: LAB_STARTING_HINTS,
  defaultMaxHearts: 8,
  defaultMaxWeapons: 6,
  defaultStarterCoins: 25,

  // 1. Cairn Turtle (Pinned Middle Spot 4, +20 start / +15 grow, 0.75x without)
  turtleSlot: HERO_CAIRN_SLOT,
  turtleStart: 20,
  turtleGrow: 15,
  turtleOther: 0.75,

  // 2. Emperor Penguin (Color anchor, Rainbow free Laser +1 per 10 Rainbows, 0.65x non-Rainbow)
  penguinOther: 0.65,
  penguinRainbowsPerLaser: 10,

  // 3. Axolotl (+20% Echo start, Echo heals 1 heart & +1% Echo all climb, 0.85x manual)
  axolotlEcho: 20,
  axolotlEchoGrow: 1,
  axolotlHeal: 1,
  axolotlOwn: 0.85,

  // 4. Monkey (Left <-> Right wing mirror at 1.0x + full mirror volley; middle column never mirrors)
  monkeyMirrorMult: 1.0,
  monkeySet: 1.0,

  // 5. Panda (3 Weapon slots, ALL damage x1.75)
  pandaMaxWeapons: 3,
  pandaAllDmgMult: 1.75,

  // 6. Crafty Platypus (Base match = 0, Weapons/Lasers/Blasts/Fire/Bounces x3)
  platypusBaseMult: 0,
  platypusGearMult: 3,

  // 7. March Hare (Sets 1 & 2 0.90x damage; Every 3rd Set Crits & fires chain 3x)
  hareBeat: 3,
  hareOnBeat: 1,
  hareSalvoReplays: 3,
  hareOffBeat: 0.9,

  // 8. Sleepy Sloth (0.85x clock speed, wait 4s for x1.40 damage, <4s half damage, +4s stall buffer)
  slothWaitMs: 4000,
  slothClockSpeedMult: 0.85,
  slothWaited: 1.4,
  slothRushed: 0.5,
  slothStallBufferMs: 4000,

  // 9. Plump Pig (+15% Shop interest, +1% damage per 3 coins held, +5% Shop prices, 85 starter coins)
  pigInterestPct: 15,
  pigCoinsPerPct: 3,
  pigShopPriceMult: 1.05,
  pigStarterCoins: 85,

  // 10. Bandit Raccoon (9 Weapon slots, 2 free Shop Rolls, all Sets 0.95x, 55 starter coins)
  raccoonMaxWeapons: 9,
  raccoonRolls: 2,
  raccoonSet: 0.95,
  raccoonStarterCoins: 55,

  // 11. Orange Tabby (10 Max Hearts, Blood Shop 1 Max Heart/item min 5, 0.50x fight coins)
  tabbyMaxHearts: 10,
  tabbyMinMaxHearts: 5,
  tabbyCoinMult: 0.5,

  // 12. Sly Fox (Clocks 35% shorter; Sets <5s [<7s on 4T] fire all Weapons 2x & +1s; 0.85x per hit)
  foxFastMs: HERO_FAST_MS,
  foxFast4tMs: HERO_FAST_4T_MS,
  foxClockStartMult: 0.65,
  foxSeconds: 1,
  foxWeaponRepeats: 2,
  foxSet: 0.85,

  // 13. Corgi (Fetch Golden Ball -> +16 burst + permanent Holo & Gold; without Ball 0.90x)
  corgiPlain: 0.9,
  corgiFetchBurst: 16,
  corgiAlreadyUpgradedPower: 25,

  // 14. Ember Tiger (Color anchor, All-Orange free Fire & Oil Slick Orange refills, non-Orange 0.45x)
  tigerOther: 0.45,

  // 15. Chill Capybara (Shape anchor, All-Bolt zaps Bolts & converts 1 deck card, non-Bolt 0.75x)
  capybaraOther: 0.75,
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

/** Sly Fox's active fast-Set window (5s on 2T/3T; 7s on 4T). */
export const foxFastWindowMs = (activeTraitCount?: number): number =>
  (activeTraitCount ?? 2) >= 4 ? HERO.foxFast4tMs : HERO.foxFastMs;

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
      // Pig scales via +1% damage per 2 coins held (computed live from `run.coins`).
      return { mult: 1 };
    case 'Bandit Raccoon':
      return times(HERO.raccoonSet, '9-Weapon coat');
    case 'Orange Tabby':
      return { mult: 1 };
    case 'Sly Fox':
      // Fox fires all Weapons 2x and adds +1s under 5s (7s on 4T); clocks start 35% shorter, 0.85x on manual hits.
      return set.isEcho ? { mult: 1 } : times(HERO.foxSet, 'Quick paws');
    case 'Corgi':
      return set.isEcho || set.goldenBall || set.bonusCard ? { mult: 1 } : times(HERO.corgiPlain, 'No Golden Ball');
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
  const passive = getLabFighterPassive(fighter);
  const loves = passive.synergies;
  if (kind === 'weapon') {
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
  fight: Pick<LabFightState, 'matches' | 'elapsedMs' | 'lastMatchAtMs'> & { activeAttributes?: readonly unknown[] }
): HeroTell | null => {
  const waited = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  if (hero === 'Sly Fox') {
    const windowMs = foxFastWindowMs(fight.activeAttributes?.length);
    const share = fight.matches === 0 ? 1 : Math.max(0, 1 - waited / windowMs);
    return {
      kind: 'ring',
      share,
      good: share > 0,
      says: share > 0 ? 'Fast Set: Weapons fire twice' : 'Normal speed',
    };
  }
  if (hero === 'Sleepy Sloth') {
    const share = Math.min(1, waited / HERO.slothWaitMs);
    return {
      kind: 'ring',
      share,
      good: share >= 1,
      says: share >= 1 ? 'Rested: +40% damage' : 'Wait 4 seconds',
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
        ? 'Salvo Set: sure Crit and 3x chain'
        : `Set ${next} of ${HERO.hareBeat}: half damage`,
    };
  }
  return null;
};
