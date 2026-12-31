/**
 * Who is in the cast from the start, who each hero brings along, and the Global Signature made
 * for each hero (`signatures.ts` — Master Plan v3 §4.4).
 *
 * Every hero's OWN Signature is ALWAYS unlocked from Run 1 and guaranteed in Shop 2 (Floor 3),
 * ending the Signature Catch-22 lockout (Bug B14). Other heroes' Signatures appear as global
 * cameos at `LAB_SIGNATURE_CAMEO_WEIGHT` (0.5×, max 1 cameo per Shop).
 */
import type { CharacterName } from '@/types';

/** Open from the first climb: three heroes that are easy to play, and to choose between. Everybody else is won. */
export const LAB_STARTING_HEROES: readonly CharacterName[] = ['Orange Tabby', 'Axolotl', 'Panda'];
/** Picked for you the first time: a small board, one plain number, and the bomb you know from the demo. */
export const LAB_FIRST_HERO: CharacterName = 'Panda';

/** The rest of the cast, in the order they join when a hero has no friend left to bring. */
export const LAB_LOCKED_HEROES: readonly CharacterName[] = [
  'Corgi', 'Sly Fox', 'Emperor Penguin', 'Ember Tiger', 'Cairn Turtle', 'Plump Pig',
  'Monkey', 'Bandit Raccoon', 'Crafty Platypus', 'Chill Capybara', 'Sleepy Sloth', 'March Hare',
];

/** The friend a hero brings along, so a locked face can say exactly who to win with. */
export const LAB_FRIEND_OF: Readonly<Partial<Record<CharacterName, CharacterName>>> = {
  'Orange Tabby': 'Corgi',
  Axolotl: 'Emperor Penguin',
  Panda: 'Sly Fox',
  Corgi: 'March Hare',
  'Emperor Penguin': 'Crafty Platypus',
  'Sly Fox': 'Bandit Raccoon',
  'March Hare': 'Ember Tiger',
  'Crafty Platypus': 'Chill Capybara',
  'Bandit Raccoon': 'Plump Pig',
  'Ember Tiger': 'Monkey',
  'Chill Capybara': 'Cairn Turtle',
  'Cairn Turtle': 'Sleepy Sloth',
};

/** The hero to win with for this one to join (the first that brings them). */
export const heroWhoBrings = (locked: CharacterName): CharacterName | null =>
  (Object.entries(LAB_FRIEND_OF).find(([, friend]) => friend === locked)?.[0] as CharacterName | undefined) ?? null;

/** All 15 Global Signature Relics (re-tiered: 3 T2 / 7 T3 / 5 T4 in `catalog.ts`). */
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

export const LAB_SIGNATURE_SET: ReadonlySet<string> = new Set(
  Object.values(LAB_SIGNATURE_ITEM).filter((id): id is string => Boolean(id))
);

/** Cross-hero cameo weight in the global Shop pool (max 1 cameo per Shop). */
export const LAB_SIGNATURE_CAMEO_WEIGHT = 0.5;

/** The shop where your own signature item is always for sale: the one before Floor 3 (Shop 2). */
export const LAB_SIGNATURE_SHOP_FLOOR = 3;

/** Find which hero owns a Signature relic ID (or null for non-signature relics). */
export const signatureOwnerOf = (relicId: string): CharacterName | null => {
  for (const [hero, sigId] of Object.entries(LAB_SIGNATURE_ITEM)) {
    if (sigId === relicId) return hero as CharacterName;
  }
  return null;
};

/**
 * Own hero's Signature is ALWAYS unlocked from Run 1 (fixes Bug B14 Signature Catch-22 Lockout!).
 * Other heroes' Signatures are available as cross-hero cameos once won (or globally when `allowGlobalCameos` is true).
 */
export const isSignatureUnlockedForHero = (
  hero: CharacterName,
  relicId: string,
  unlockedItems?: readonly string[],
  allowGlobalCameos = true
): boolean => {
  if (!LAB_SIGNATURE_SET.has(relicId)) return true;
  if (LAB_SIGNATURE_ITEM[hero] === relicId) return true;
  if (allowGlobalCameos) return true;
  return Boolean(unlockedItems?.includes(relicId));
};
