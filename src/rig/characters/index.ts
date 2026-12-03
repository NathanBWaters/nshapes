import { resolveRigCharacterId } from '../mannequin';
import type { CharacterAppearanceDef, RigCharacterId, RigCharacterName } from '../types';
import { AXOLOTL } from './axolotl';
import { BANDIT_RACCOON_RIG } from './banditRaccoon';
import { CAIRN_TURTLE_RIG } from './cairnTurtle';
import { CINDER_DRAKE_RIG } from './cinderDrake';
import { CORGI } from './corgi';
import { EMPEROR_PENGUIN } from './emperorPenguin';
import { MARCH_HARE_RIG } from './marchHare';
import { MIMIC_OCTOPUS_RIG } from './mimicOctopus';
import { ORANGE_TABBY } from './orangeTabby';
import { PANDA } from './panda';
import { PRISM_FROG_RIG } from './prismFrog';
import { SLY_FOX } from './slyFox';
import { SNAP_VIPER_RIG } from './snapViper';
import { STORM_JELLYFISH_RIG } from './stormJellyfish';

export {
  AXOLOTL,
  BANDIT_RACCOON_RIG,
  BANDIT_RACCOON_RIG as BANDIT_RACCOON,
  CAIRN_TURTLE_RIG,
  CAIRN_TURTLE_RIG as CAIRN_TURTLE,
  CINDER_DRAKE_RIG,
  CINDER_DRAKE_RIG as CINDER_DRAKE,
  CORGI,
  EMPEROR_PENGUIN,
  MARCH_HARE_RIG,
  MARCH_HARE_RIG as MARCH_HARE,
  MIMIC_OCTOPUS_RIG,
  MIMIC_OCTOPUS_RIG as MIMIC_OCTOPUS,
  ORANGE_TABBY,
  PANDA,
  PRISM_FROG_RIG,
  PRISM_FROG_RIG as PRISM_FROG,
  SLY_FOX,
  SNAP_VIPER_RIG,
  SNAP_VIPER_RIG as SNAP_VIPER,
  STORM_JELLYFISH_RIG,
  STORM_JELLYFISH_RIG as STORM_JELLYFISH,
};

/**
 * All 14 playable NShapes fighters on the unified front-facing 100x100 Mashimaro /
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
  CINDER_DRAKE_RIG,
  PRISM_FROG_RIG,
  BANDIT_RACCOON_RIG,
  MIMIC_OCTOPUS_RIG,
  STORM_JELLYFISH_RIG,
  SNAP_VIPER_RIG,
  MARCH_HARE_RIG,
] as const;

export const CHARACTERS_BY_ID: Readonly<Record<RigCharacterId, CharacterAppearanceDef>> = {
  orange_tabby: ORANGE_TABBY,
  sly_fox: SLY_FOX,
  panda: PANDA,
  emperor_penguin: EMPEROR_PENGUIN,
  corgi: CORGI,
  axolotl: AXOLOTL,
  cairn_turtle: CAIRN_TURTLE_RIG,
  cinder_drake: CINDER_DRAKE_RIG,
  prism_frog: PRISM_FROG_RIG,
  bandit_raccoon: BANDIT_RACCOON_RIG,
  mimic_octopus: MIMIC_OCTOPUS_RIG,
  storm_jellyfish: STORM_JELLYFISH_RIG,
  snap_viper: SNAP_VIPER_RIG,
  march_hare: MARCH_HARE_RIG,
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
