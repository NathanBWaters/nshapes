import { resolveRigCharacterId } from '../mannequin';
import type { CharacterAppearanceDef, RigCharacterId, RigCharacterName } from '../types';
import { AXOLOTL } from './axolotl';
import { CORGI } from './corgi';
import { EMPEROR_PENGUIN } from './emperorPenguin';
import { ORANGE_TABBY } from './orangeTabby';
import { PANDA } from './panda';
import { SLY_FOX } from './slyFox';

export { AXOLOTL, CORGI, EMPEROR_PENGUIN, ORANGE_TABBY, PANDA, SLY_FOX };

/**
 * All 6 playable NShapes fighters on the unified front-facing 100x100 Mashimaro /
 * mochi plush mannequin, ordered identically to `FIGHTERS` in `src/adventure/data/fighters.ts`.
 */
export const CHARACTERS: readonly CharacterAppearanceDef[] = [
  ORANGE_TABBY,
  SLY_FOX,
  PANDA,
  EMPEROR_PENGUIN,
  CORGI,
  AXOLOTL,
] as const;

export const CHARACTERS_BY_ID: Readonly<Record<RigCharacterId, CharacterAppearanceDef>> = {
  orange_tabby: ORANGE_TABBY,
  sly_fox: SLY_FOX,
  panda: PANDA,
  emperor_penguin: EMPEROR_PENGUIN,
  corgi: CORGI,
  axolotl: AXOLOTL,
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
