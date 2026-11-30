import type { CharacterName } from '@/types';
import { resolveRigCharacterId } from '../mannequin';
import type { CharacterAppearanceDef, RigCharacterId } from '../types';
import { BADGER } from './badger';
import { CORGI } from './corgi';
import { EMPEROR_PENGUIN } from './emperorPenguin';
import { ORANGE_TABBY } from './orangeTabby';
import { PELICAN } from './pelican';
import { SLY_FOX } from './slyFox';

export { BADGER, CORGI, EMPEROR_PENGUIN, ORANGE_TABBY, PELICAN, SLY_FOX };

/**
 * All 6 playable NShapes fighters on the shared 100x100 3/4-right chibi mannequin,
 * ordered identically to `FIGHTERS` in `src/adventure/data/fighters.ts`.
 */
export const CHARACTERS: readonly CharacterAppearanceDef[] = [
  ORANGE_TABBY,
  SLY_FOX,
  BADGER,
  EMPEROR_PENGUIN,
  CORGI,
  PELICAN,
] as const;

export const CHARACTERS_BY_ID: Readonly<Record<RigCharacterId, CharacterAppearanceDef>> = {
  orange_tabby: ORANGE_TABBY,
  sly_fox: SLY_FOX,
  badger: BADGER,
  emperor_penguin: EMPEROR_PENGUIN,
  corgi: CORGI,
  pelican: PELICAN,
};

/**
 * Looks up a playable fighter rig definition by `RigCharacterId`, display `CharacterName`,
 * or slug. Returns `null` for enemies or unknown names.
 */
export function findCharacterAppearance(
  idOrName?: RigCharacterId | CharacterName | string | null
): CharacterAppearanceDef | null {
  const id = resolveRigCharacterId(idOrName);
  return id ? CHARACTERS_BY_ID[id] : null;
}

/**
 * Looks up a playable fighter rig definition by ID or name, falling back cleanly
 * to `ORANGE_TABBY` when omitted or unknown.
 */
export function getCharacterAppearance(
  idOrName?: RigCharacterId | CharacterName | string | null
): CharacterAppearanceDef {
  return findCharacterAppearance(idOrName) ?? ORANGE_TABBY;
}
