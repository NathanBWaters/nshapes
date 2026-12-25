/**
 * What each hero looks for. A hero is one habit: the Set, the moment or the card that is worth more to them than to
 * anybody else, and nearly always worth less when they do without it. The engine, the balance bot and the little sign
 * beside the hero (`LabHeroTell.tsx`) all ask here, and `LAB_HERO_BULLETS` says it in words. Change them together.
 */
import type { CharacterName } from '@/types';
import type { LabFightState } from './types';

/** A Set made within this long of the last one is a fast Set. */
export const HERO_FAST_MS = 5500;

export const HERO = {
  tabbyHit: 7, tabbyPerLostHeart: 10,
  foxPerFast: 5, foxSlow: 0.5,
  corgiCards: 2, corgiPower: 8, corgiPlain: 0.6,
  penguinOther: 0.6, penguinSeconds: 3,
  axolotlEcho: 35, axolotlOwn: 0.75,
  turtleStart: 10, turtleGrow: 5, turtleOther: 0.7,
  tigerFire: 20, tigerEffects: 1.4, tigerSet: 0.6,
  pigCoinsPerDamage: 4, pigRainbow: 7,
  raccoonCoins: 4, raccoonRolls: 2, raccoonSet: 0.85,
  capybaraCharge: 4, capybaraOther: 0.7,
  slothWaitMs: 4000, slothWaited: 2.2, slothRushed: 0.5, slothSpot: 2,
  hareBeat: 3, hareOnBeat: 2, hareOffBeat: 0.7,
  monkeySpot: 5,
} as const;

/** What a hero needs to know about a Set to say what it is worth. */
export interface HeroSet {
  /** The game made this one, not the player: nobody can be too slow or off the beat with it. */
  isEcho: boolean;
  /** Which Set of the floor this is, from 1. */
  nth: number;
  /** How long the player had the board before it. */
  waitedMs: number;
  rainbow: boolean;
  bolts: boolean;
  /** One of its cards is Holo or carries extra damage. */
  bonusCard: boolean;
  /** It uses the spot in the middle of the board. */
  middle: boolean;
}

/** On the hare's beat: every 3rd Set. */
export const onHareBeat = (nth: number): boolean => nth > 0 && nth % HERO.hareBeat === 0;

/** How this hero's habit multiplies the Set's own damage, and the short word the chain shows for it. */
export const heroSetWorth = (hero: CharacterName, set: HeroSet): { mult: number; word?: string } => {
  const times = (mult: number, word: string) => ({ mult, word: `×${mult} ${word}` });
  switch (hero) {
    case 'Sly Fox':
      return set.isEcho || set.nth <= 1 || set.waitedMs <= HERO_FAST_MS ? { mult: 1 } : times(HERO.foxSlow, 'Too slow');
    case 'Corgi': return set.isEcho || set.bonusCard ? { mult: 1 } : times(HERO.corgiPlain, 'No bonus card');
    case 'Emperor Penguin': return set.rainbow ? { mult: 1 } : times(HERO.penguinOther, 'Not a Rainbow');
    case 'Axolotl': return set.isEcho ? { mult: 1 } : times(HERO.axolotlOwn, 'Not an Echo');
    case 'Cairn Turtle': return set.isEcho || set.middle ? { mult: 1 } : times(HERO.turtleOther, 'Not the middle');
    case 'Ember Tiger': return times(HERO.tigerSet, 'Fire does the work');
    case 'Bandit Raccoon': return times(HERO.raccoonSet, 'Busy hands');
    case 'Chill Capybara': return set.bolts ? { mult: 1 } : times(HERO.capybaraOther, 'Not all bolts');
    case 'Sleepy Sloth':
      if (set.isEcho) return { mult: 1 };
      return set.waitedMs >= HERO.slothWaitMs ? times(HERO.slothWaited, 'Rested') : times(HERO.slothRushed, 'Too soon');
    case 'March Hare':
      if (set.isEcho) return { mult: 1 };
      return onHareBeat(set.nth) ? times(HERO.hareOnBeat, 'On the beat') : times(HERO.hareOffBeat, 'Off the beat');
    default: return { mult: 1 };
  }
};

/** The sign beside a hero whose habit is about time, so nobody has to count in their head. */
export type HeroTell =
  /** A ring that empties (be quick) or fills up (wait), and whether a Set made now is a good one. */
  | { kind: 'ring'; share: number; good: boolean; says: string }
  /** Where the next Set falls in the count. */
  | { kind: 'beats'; next: number; of: number; good: boolean; says: string };

export const heroTell = (hero: CharacterName, fight: Pick<LabFightState, 'matches' | 'elapsedMs' | 'lastMatchAtMs'>): HeroTell | null => {
  const waited = Math.max(0, fight.elapsedMs - fight.lastMatchAtMs);
  if (hero === 'Sly Fox') {
    const share = fight.matches === 0 ? 1 : Math.max(0, 1 - waited / HERO_FAST_MS);
    return { kind: 'ring', share, good: share > 0, says: share > 0 ? 'Be quick' : 'Too slow: half damage' };
  }
  if (hero === 'Sleepy Sloth') {
    const share = Math.min(1, waited / HERO.slothWaitMs);
    return { kind: 'ring', share, good: share >= 1, says: share >= 1 ? 'Rested: big damage' : 'Wait' };
  }
  if (hero === 'March Hare') {
    const next = (fight.matches % HERO.hareBeat) + 1;
    return { kind: 'beats', next, of: HERO.hareBeat, good: next === HERO.hareBeat, says: next === HERO.hareBeat ? 'The next Set is the big one' : `The next Set is number ${next} of ${HERO.hareBeat}` };
  }
  return null;
};
