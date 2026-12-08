import { resolveRigCharacterId } from '../mannequin';
import type { CharacterAppearanceDef, RigCharacterId, RigCharacterName } from '../types';
import { AXOLOTL } from './axolotl';
import { BANDIT_RACCOON_RIG } from './banditRaccoon';
import { CAIRN_TURTLE_RIG } from './cairnTurtle';
import { CHILL_CAPYBARA_RIG } from './chillCapybara';
import { CORGI } from './corgi';
import { CRAFTY_PLATYPUS_RIG } from './craftyPlatypus';
import { EMBER_TIGER_RIG } from './emberTiger';
import { EMPEROR_PENGUIN } from './emperorPenguin';
import { MARCH_HARE_RIG } from './marchHare';
import { MONKEY } from './monkey';
import { ORANGE_TABBY } from './orangeTabby';
import { PANDA } from './panda';
import { PLUMP_PIG_RIG } from './plumpPig';
import { SLEEPY_SLOTH_RIG } from './sleepySloth';
import { SLY_FOX } from './slyFox';

export {
  AXOLOTL,
  BANDIT_RACCOON_RIG,
  BANDIT_RACCOON_RIG as BANDIT_RACCOON,
  CAIRN_TURTLE_RIG,
  CAIRN_TURTLE_RIG as CAIRN_TURTLE,
  CHILL_CAPYBARA_RIG,
  CHILL_CAPYBARA_RIG as CHILL_CAPYBARA,
  CORGI,
  CRAFTY_PLATYPUS_RIG,
  CRAFTY_PLATYPUS_RIG as CRAFTY_PLATYPUS,
  EMBER_TIGER_RIG,
  EMBER_TIGER_RIG as EMBER_TIGER,
  EMPEROR_PENGUIN,
  MARCH_HARE_RIG,
  MARCH_HARE_RIG as MARCH_HARE,
  MONKEY,
  MONKEY as MONKEY_RIG,
  ORANGE_TABBY,
  PANDA,
  PLUMP_PIG_RIG,
  PLUMP_PIG_RIG as PLUMP_PIG,
  SLEEPY_SLOTH_RIG,
  SLEEPY_SLOTH_RIG as SLEEPY_SLOTH,
  SLY_FOX,
};

/**
 * All 15 playable NShapes fighters on the unified front-facing 100x100 Mashimaro /
 * mochi plush mannequin, ordered identically to `FIGHTERS` in `src/adventure/data/fighters.ts`.
 */
export const CHARACTERS: readonly CharacterAppearanceDef[] = [
  ORANGE_TABBY,
  SLY_FOX,
  PANDA,
  EMPEROR_PENGUIN,
  CORGI,
  AXOLOTL,
  CAIRN_TURTLE_RIG,
  EMBER_TIGER_RIG,
  PLUMP_PIG_RIG,
  BANDIT_RACCOON_RIG,
  CRAFTY_PLATYPUS_RIG,
  CHILL_CAPYBARA_RIG,
  SLEEPY_SLOTH_RIG,
  MARCH_HARE_RIG,
  MONKEY,
] as const;

export const CHARACTERS_BY_ID: Readonly<Record<RigCharacterId, CharacterAppearanceDef>> = {
  orange_tabby: ORANGE_TABBY,
  sly_fox: SLY_FOX,
  panda: PANDA,
  emperor_penguin: EMPEROR_PENGUIN,
  corgi: CORGI,
  axolotl: AXOLOTL,
  cairn_turtle: CAIRN_TURTLE_RIG,
  ember_tiger: EMBER_TIGER_RIG,
  plump_pig: PLUMP_PIG_RIG,
  bandit_raccoon: BANDIT_RACCOON_RIG,
  crafty_platypus: CRAFTY_PLATYPUS_RIG,
  chill_capybara: CHILL_CAPYBARA_RIG,
  sleepy_sloth: SLEEPY_SLOTH_RIG,
  march_hare: MARCH_HARE_RIG,
  monkey: MONKEY,
};

/**
 * Looks up a playable fighter rig definition by `RigCharacterId`, `RigCharacterName`,
 * slug, or legacy `'Badger'`/`'Pelican'` name (migrated automatically to Panda/Axolotl).
 * Returns `null` for enemies or unknown names.
 */
export function findCharacterAppearance(
  idOrName?: RigCharacterId | RigCharacterName | string | null
): CharacterAppearanceDef | null {
  const id = resolveRigCharacterId(idOrName);
  return id ? CHARACTERS_BY_ID[id] : null;
}

/**
 * Looks up a playable fighter rig definition by ID or name, falling back cleanly
 * to `ORANGE_TABBY` when omitted or unknown.
 */
export function getCharacterAppearance(
  idOrName?: RigCharacterId | RigCharacterName | string | null
): CharacterAppearanceDef {
  return findCharacterAppearance(idOrName) ?? ORANGE_TABBY;
}
