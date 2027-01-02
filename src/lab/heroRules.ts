/**
 * What each of the 15 rule-breaking heroes does (`heroRules.ts` — Master Plan v3 §4.2–4.3).
 *
 * The engine, the balance harness, the Shop affinity tag (`fitsLabHero`), and the little sign
 * beside the hero (`LabHeroTell.tsx`) all ask here, and `LAB_HERO_BULLETS` says it in words.
 */
import type { CharacterName } from '@/types';
import { getLabFighterPassive, LAB_RELIC_MAP, LAB_SHOP_CRAFT_MAP, LAB_WEAPON_MAP } from './catalog';
import { HERO } from './heroNumbers';
import type { LabFightState, LabShopOfferKind } from './types';

export * from './heroNumbers';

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
  /** Active trait count on the board (Sly Fox has more time on boards with 4). */
  activeTraitCount?: number;
  /** True when Pure Optics Rig pauses Fire/Blast hero passives (e.g. Ember Tiger). */
  pureOpticsLocked?: boolean;
}

/** On March Hare's salvo beat: every 3rd manual Set. */
export const onHareBeat = (nth: number): boolean => nth > 0 && nth % HERO.hareBeat === 0;

/** How quick a Match has to be to count as a Fast Match (`8s` on 2–3 traits, `12s` on 4 traits; shared by Fast Match gear & Sly Fox). */
export const foxFastWindowMs = (activeTraitCount?: number): number =>
  (activeTraitCount ?? 2) >= 4 ? HERO.foxFast4tMs : HERO.foxFastMs;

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
      return set.isEcho ? { mult: 1 } : times(HERO.axolotlOwn, 'Manual Match');
    case 'Monkey':
      return HERO.monkeySet === 1 ? { mult: 1 } : times(HERO.monkeySet, 'Mirror split');
    case 'Panda':
      // Panda's unconditional ×2.6 lives in `computeLabLiveStats().baseDamageMult` so Phoenix wipes, Money Cannon & Build Drawer count it too.
      return { mult: 1 };
    case 'Crafty Platypus':
      // Platypus zeros ONLY the bare match step (zeroBaseMatchDmg) and triples Weapons/Procs (x3).
      return { mult: 1 };
    case 'March Hare':
      if (set.isEcho) return { mult: 1 };
      return onHareBeat(set.nth)
        ? { mult: HERO.hareOnBeat, word: `Salvo ×${HERO.hareOnBeat}` }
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
      return set.pureOpticsLocked || set.orange ? { mult: 1 } : times(HERO.tigerOther, 'Not all Orange');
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
      says: share > 0 ? `Be quick: weapons fire ${HERO.foxWeaponRepeats} times` : 'Too slow for a bonus',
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
        ? `This Match Crits and fires ${HERO.hareSalvoReplays} times`
        : `Match ${next} of ${HERO.hareBeat}`,
    };
  }
  return null;
};
