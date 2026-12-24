/**
 * Who is in the cast from the start, who each hero brings along, and the item made for each hero (`signatures.ts`).
 *
 * A signature item is an ordinary item in `catalog.ts` with `signatureOf`. It stays out of every shop and chest until a
 * climb has been won as its hero (`progress.ts` puts it in `run.unlockedItems`). From then on it is always for sale in
 * the second shop when you climb as that hero, and turns up for the others like any item of its rarity.
 */
import type { CharacterName } from '@/types';

/** Open from the first climb: 8 of 15. */
export const LAB_STARTING_HEROES: readonly CharacterName[] = [
  'Orange Tabby', 'Sly Fox', 'Corgi', 'Emperor Penguin', 'Axolotl', 'Panda', 'Cairn Turtle', 'Ember Tiger',
];

/** The rest of the cast, in the order they join when a hero has no friend left to bring. */
export const LAB_LOCKED_HEROES: readonly CharacterName[] = [
  'Plump Pig', 'Monkey', 'Bandit Raccoon', 'Crafty Platypus', 'Chill Capybara', 'Sleepy Sloth', 'March Hare',
];

/** The friend a hero brings along, so a locked face can say exactly who to win with. */
export const LAB_FRIEND_OF: Readonly<Partial<Record<CharacterName, CharacterName>>> = {
  'Orange Tabby': 'Plump Pig',
  'Sly Fox': 'Bandit Raccoon',
  Corgi: 'March Hare',
  'Emperor Penguin': 'Crafty Platypus',
  Axolotl: 'Chill Capybara',
  Panda: 'Monkey',
  'Cairn Turtle': 'Sleepy Sloth',
  'Ember Tiger': 'Plump Pig',
};

/** The hero to win with for this one to join (the first that brings them). */
export const heroWhoBrings = (locked: CharacterName): CharacterName | null =>
  (Object.entries(LAB_FRIEND_OF).find(([, friend]) => friend === locked)?.[0] as CharacterName | undefined) ?? null;

export const LAB_SIGNATURE_ITEM: Readonly<Partial<Record<CharacterName, string>>> = {
  'Orange Tabby': 'nine-lives',
  'Sly Fox': 'lightning-tail',
  Corgi: 'golden-bone',
  'Emperor Penguin': 'northern-lights',
  Axolotl: 'high-tide',
  Panda: 'iron-bamboo',
  'Cairn Turtle': 'living-mountain',
  'Ember Tiger': 'eternal-flame',
  'Plump Pig': 'money-cannon',
  'Bandit Raccoon': 'black-market',
  'Crafty Platypus': 'super-ball',
  'Chill Capybara': 'thunderhead',
  'Sleepy Sloth': 'power-nap',
  'March Hare': 'fourth-beat',
  Monkey: 'top-banana',
};

/** The shop where your own signature item is always for sale: the one before this floor. */
export const LAB_SIGNATURE_SHOP_FLOOR = 3;
