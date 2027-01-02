/**
 * The 15 heroes' numbers. They stand alone, so the catalog and the rules (`heroRules.ts`) can both ask for them and a
 * hero's clock, slots or interest is never written twice. The comments say what a number is for, never how much it is.
 */
import type { CharacterName } from '@/types';

/** A fast Match window on 2–3 traits (`8s`; 4-trait floors use `HERO.foxFast4tMs` = `12s`, and Match #1 counts). */
export const HERO_FAST_MS = 8000;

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

  // 1. Cairn Turtle: the middle spot starts with power and grows; a price without it
  turtleSlot: HERO_CAIRN_SLOT,
  turtleStart: 6,
  turtleGrow: 32,
  turtleOther: 0.9,

  // 2. Emperor Penguin: a Rainbow fires a free Laser, one more for every few Rainbows; a price on other Matches
  penguinOther: 0.9,
  penguinRainbowsPerLaser: 10,

  // 3. Axolotl: Echoes hit harder and heal; a hair off the Sets you make
  axolotlEcho: 75,
  axolotlHeal: 1,
  axolotlOwn: 0.99,

  // 4. Monkey: left and right wings mirror each other; the middle column never does
  monkeyMirrorMult: 2.5,
  monkeySet: 1.0,

  // 5. Panda: few Weapon slots, all damage up
  pandaMaxWeapons: 3,
  pandaAllDmgMult: 2.6,

  // 6. Crafty Platypus: the match itself is worth 0, everything it carries hits harder
  platypusBaseMult: 0,
  platypusGearMult: 3,

  // 7. March Hare: every 3rd Match Crits, hits harder and fires the chain again; a price on the Matches between
  hareBeat: 3,
  hareOnBeat: 3,
  hareSalvoReplays: 3,
  hareOffBeat: 0.9,

  // 8. Sleepy Sloth: a slow clock, waiting pays, rushing costs; the buffer keeps the stall rule away while it waits
  slothWaitMs: 4000,
  slothClockSpeedMult: 0.75,
  slothWaited: 1.4,
  slothRushed: 0.85,
  slothStallBufferMs: 4000,

  // 9. Plump Pig: interest in the Shop, damage for coins held, dear Rolls
  pigInterestPct: 10,
  pigCoinsPerPct: 3,
  pigRollCostMult: 2,
  pigStarterCoins: 80,

  // 10. Bandit Raccoon: many Weapon slots, damage for each weapon, free Shop Rolls
  raccoonMaxWeapons: 9,
  raccoonRolls: 2,
  raccoonPerWeapon: 0.25,
  raccoonStarterCoins: 55,

  // 11. Orange Tabby: pays in the Shop with max hearts and hits harder for it
  tabbyMaxHearts: 12,
  tabbyMinMaxHearts: 4,
  tabbyBaseDmg: 1.4,
  tabbyBloodDmgPerHeart: 0.2,
  tabbyBloodMaxBonusHearts: 3,
  tabbyCoinMult: 1.0,

  // 12. Sly Fox: a shorter clock; quick Sets fire all Weapons again and give time back. The person in the middle finds
  // about half of their Sets in 5 seconds, so his own limit is wider than an item's; 4 traits take everybody longer.
  foxFastMs: 8000,
  foxFast4tMs: 12000,
  foxClockStartMult: 0.9,
  foxSeconds: 4,
  foxWeaponRepeats: 4,

  // 13. Corgi: the golden ball is worth a burst and multiplies the Set, and its card turns Holo and Gold for good. The
  // burst stays small, or one ball beats a foe of the warm-up floors; the multiplier is what counts late in the climb.
  corgiFetchBurst: 150,
  corgiBallMult: 4,
  corgiAlreadyUpgradedPower: 115,

  // 14. Ember Tiger: an all orange Set starts free Fires; a price on other Sets
  tigerFires: 3,
  tigerOther: 0.9,

  // 15. Chill Capybara: an all Bolt Match zaps Bolts and turns a deck card into one; a price on other Matches
  capybaraOther: 0.4,
  capybaraDeckConverts: 1,
} as const;
