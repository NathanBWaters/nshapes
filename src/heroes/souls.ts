import type { RigCharacterId } from '@/rig/types';
import type { HeroSoul } from './types';

type Feel = Omit<HeroSoul, 'acts' | 'reactions'>;
const feel = (creed: string, tempo: number, bounce: number, snap: number, sway: number, tail: readonly [hz: number, deg: number], earDeg: number, breathMs: number, lookEvery: number, blinkEvery: number, actEvery: number): Feel =>
  ({ creed, tempo, bounce, snap, sway, tailHz: tail[0], tailDeg: tail[1], earDeg, breathMs, lookEvery, blinkEvery, actEvery });

export const HERO_FEEL: Readonly<Record<RigCharacterId, Feel>> = {
  orange_tabby: feel('Would like you to know he allowed this.', 0.86, 0.85, 0.9, 0.7, [0.34, 15], 3, 3100, 3.6, 4.4, 7),
  sly_fox: feel('Already three steps ahead. Also has your wallet.', 1.12, 1, 1.15, 1.3, [0.62, 13], 4, 2300, 1.7, 3.2, 6),
  panda: feel('Falls over. Gets up. Asks if there are snacks.', 0.86, 1.15, 0.75, 1.9, [0.5, 6], 3, 2900, 2.8, 3.4, 6.5),
  emperor_penguin: feel('A gentleman, whatever the ice may say.', 1, 1, 1.2, 1.5, [0.8, 6], 2, 2400, 2.4, 3, 6.5),
  corgi: feel('Best day ever! So was yesterday!', 1.2, 1.25, 1.05, 1.1, [3.1, 26], 5, 1500, 1.4, 2.8, 5),
  axolotl: feel('Is thinking about bubbles right now.', 0.82, 1.2, 0.55, 1.8, [0.4, 12], 7, 3200, 3.8, 4.8, 6.5),
  cairn_turtle: feel('Four hundred years old and still shy.', 0.72, 0.8, 0.8, 0.8, [0.2, 0.6], 2, 3600, 3.6, 4.6, 7.5),
  ember_tiger: feel('Extremely fierce. Please do not laugh.', 1.12, 1.15, 1.15, 1, [0.9, 17], 4, 2000, 1.9, 3, 5.5),
  plump_pig: feel('Darling, she woke up like this.', 1, 1.1, 0.9, 1.7, [1.6, 13], 6, 2600, 2.4, 2.4, 6),
  bandit_raccoon: feel('Was never here. You saw nothing.', 1.2, 0.95, 1.25, 0.9, [0.7, 12], 5, 2000, 1, 2.6, 5.5),
  crafty_platypus: feel('It will only explode a little.', 1.1, 1.15, 0.95, 1.2, [1.2, 10], 2, 2200, 1.5, 3.2, 5.5),
  chill_capybara: feel('Everything is fine. Everything is always fine.', 0.66, 0.65, 0.7, 0.8, [0.2, 0], 2, 4200, 6, 6.4, 8),
  sleepy_sloth: feel('Will be right with you. Tuesday, maybe.', 0.52, 0.8, 0.55, 1.6, [0.2, 0], 2, 4600, 5, 3.4, 7),
  march_hare: feel('Had one coffee. One. Per minute.', 1.5, 1.3, 1.35, 1, [4, 11], 9, 1150, 0.8, 1.7, 4.2),
  monkey: feel('That was already broken. Probably.', 1.18, 1.2, 1, 1.5, [0.8, 15], 5, 1900, 1.4, 3, 5),
};
