/**
 * Single source of truth for all 15 playable NShapes 3D character GLB assets (Track A · Blender 5.3).
 *
 * Each static `require(...)` lets Metro emit a standalone `.glb` static asset that is fetched
 * on-demand ONLY when the user selects that fighter in Style Store 3D mode or `/dev/3d-sandbox`
 * (zero JS startup bloat, zero GPU cost in default 2D mode).
 */
import { Asset } from 'expo-asset';
import type { CosmeticSlot, RigCharacterId } from '@/rig/types';
import { resolveWebRelativeUrl } from './webglResilience';

export { fetchGlbArrayBuffer } from './webglResilience';

export type ThreeDTrackId = 'track_a';

export const CHARACTER_3D_GLBS: Record<RigCharacterId, unknown> = {
  axolotl: require('../../assets/3d/axolotl-blender.glb'),
  orange_tabby: require('../../assets/3d/orange-tabby-blender.glb'),
  sly_fox: require('../../assets/3d/sly-fox-blender.glb'),
  panda: require('../../assets/3d/panda-blender.glb'),
  emperor_penguin: require('../../assets/3d/emperor-penguin-blender.glb'),
  corgi: require('../../assets/3d/corgi-blender.glb'),
  cairn_turtle: require('../../assets/3d/cairn-turtle-blender.glb'),
  ember_tiger: require('../../assets/3d/ember-tiger-blender.glb'),
  chill_capybara: require('../../assets/3d/chill-capybara-blender.glb'),
  bandit_raccoon: require('../../assets/3d/bandit-raccoon-blender.glb'),
  crafty_platypus: require('../../assets/3d/crafty-platypus-blender.glb'),
  plump_pig: require('../../assets/3d/plump-pig-blender.glb'),
  march_hare: require('../../assets/3d/march-hare-blender.glb'),
  sleepy_sloth: require('../../assets/3d/sleepy-sloth-blender.glb'),
  // TODO(blender): export assets/3d/monkey-blender.glb when Blender 5.3 is installed locally
  monkey: require('../../assets/3d/orange-tabby-blender.glb'),
};

export const COSMETIC_3D_PACKS: Record<CosmeticSlot, unknown> = {
  hat: require('../../assets/3d/cosmetics-hats.glb'),
  eyewear: require('../../assets/3d/cosmetics-eyewear.glb'),
  neck: require('../../assets/3d/cosmetics-neck.glb'),
  outfit: require('../../assets/3d/cosmetics-outfits.glb'),
  cape: require('../../assets/3d/cosmetics-capes.glb'),
  prop: require('../../assets/3d/cosmetics-props.glb'),
};

export async function resolveAssetModuleUrl(mod: unknown): Promise<string> {
  const unwrapped =
    mod && typeof mod === 'object' && 'default' in mod
      ? (mod as { default: unknown }).default
      : mod;

  if (typeof unwrapped === 'string') return resolveWebRelativeUrl(unwrapped);
  if (
    unwrapped &&
    typeof unwrapped === 'object' &&
    'uri' in unwrapped &&
    typeof (unwrapped as { uri?: unknown }).uri === 'string'
  ) {
    return resolveWebRelativeUrl((unwrapped as { uri: string }).uri);
  }
  const asset = Asset.fromModule(unwrapped as number);
  await asset.downloadAsync();
  return resolveWebRelativeUrl(asset.localUri ?? asset.uri);
}

export async function resolveCharacter3DGlbUrl(
  characterId: RigCharacterId,
  _track: ThreeDTrackId = 'track_a'
): Promise<string> {
  return resolveAssetModuleUrl(CHARACTER_3D_GLBS[characterId] ?? CHARACTER_3D_GLBS.axolotl);
}

export async function resolveCosmetic3DPackUrl(slot: CosmeticSlot): Promise<string> {
  return resolveAssetModuleUrl(COSMETIC_3D_PACKS[slot]);
}
