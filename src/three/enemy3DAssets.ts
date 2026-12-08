/**
 * Single source of truth for bundled NShapes 3D 2D-cel enemy GLB assets (`assets/3d/enemies/*.glb`).
 *
 * IMPORTANT (Metro / TypeScript bundler invariant):
 *   Every static `require('../../assets/3d/enemies/<slug>.glb')` MUST point to an existing `.glb`
 *   file on disk or Metro/TypeScript will fail to bundle.
 *   All 67 bespoke enemy GLBs (covering all 84 playable enemies via 17 palette-override siblings)
 *   are statically registered below in `ENEMY_3D_GLBS`.
 */
import { Asset } from 'expo-asset';
import {
  ALL_ENEMY_3D_NAMES,
  getEnemy3DProfile,
  type Enemy3DGlbSlug,
} from './enemy3DProfiles';
import { resolveWebRelativeUrl } from './webglResilience';

export { fetchGlbArrayBuffer } from './webglResilience';

export const ENEMY_3D_GLBS: Record<Enemy3DGlbSlug, unknown> = {
  // Built-in smoke & training dummy (1 GLB -> 3 enemies)
  'training-dummy': require('../../assets/3d/enemies/training-dummy.glb'),

  // Rodents & Woodland (14 GLBs -> 20 enemies)
  'junk-rat': require('../../assets/3d/enemies/junk-rat.glb'),
  'sneaky-mouse': require('../../assets/3d/enemies/sneaky-mouse.glb'),
  'greedy-squirrel': require('../../assets/3d/enemies/greedy-squirrel.glb'),
  'dozy-bunny': require('../../assets/3d/enemies/dozy-bunny.glb'),
  'rabbit': require('../../assets/3d/enemies/rabbit.glb'),
  'spiny-hedgehog': require('../../assets/3d/enemies/spiny-hedgehog.glb'),
  'prickle': require('../../assets/3d/enemies/prickle.glb'),
  'old-quillback': require('../../assets/3d/enemies/old-quillback.glb'),
  'burrowing-mole': require('../../assets/3d/enemies/burrowing-mole.glb'),
  'hoarding-beaver': require('../../assets/3d/enemies/hoarding-beaver.glb'),
  'punishing-ermine': require('../../assets/3d/enemies/punishing-ermine.glb'),
  'masked-bandit': require('../../assets/3d/enemies/masked-bandit.glb'),
  'lazy-sloth': require('../../assets/3d/enemies/lazy-sloth.glb'),
  'chihuahua': require('../../assets/3d/enemies/chihuahua.glb'),

  // Beasts & Predators (12 GLBs -> 18 enemies)
  'stalking-wolf': require('../../assets/3d/enemies/stalking-wolf.glb'),
  'cackling-hyena': require('../../assets/3d/enemies/cackling-hyena.glb'),
  'haggling-hyena': require('../../assets/3d/enemies/haggling-hyena.glb'),
  'hyena-boss': require('../../assets/3d/enemies/hyena-boss.glb'),
  'charging-boar': require('../../assets/3d/enemies/charging-boar.glb'),
  'armored-tusks': require('../../assets/3d/enemies/armored-tusks.glb'),
  'raging-bear': require('../../assets/3d/enemies/raging-bear.glb'),
  'fierce-wolverine': require('../../assets/3d/enemies/fierce-wolverine.glb'),
  'ravenous-tapir': require('../../assets/3d/enemies/ravenous-tapir.glb'),
  'dusty-mammoth': require('../../assets/3d/enemies/dusty-mammoth.glb'),
  'feral-fangs': require('../../assets/3d/enemies/feral-fangs.glb'),
  'savage-claws': require('../../assets/3d/enemies/savage-claws.glb'),

  // Winged & Avian (11 GLBs -> 11 enemies)
  'thieving-raven': require('../../assets/3d/enemies/thieving-raven.glb'),
  'magpie': require('../../assets/3d/enemies/magpie.glb'),
  'night-owl': require('../../assets/3d/enemies/night-owl.glb'),
  'wild-goose': require('../../assets/3d/enemies/wild-goose.glb'),
  'circling-vulture': require('../../assets/3d/enemies/circling-vulture.glb'),
  'diving-hawk': require('../../assets/3d/enemies/diving-hawk.glb'),
  'hunting-eagle': require('../../assets/3d/enemies/hunting-eagle.glb'),
  'shadow-bat': require('../../assets/3d/enemies/shadow-bat.glb'),
  'prism-moth': require('../../assets/3d/enemies/prism-moth.glb'),
  'swift-bee': require('../../assets/3d/enemies/swift-bee.glb'),
  'bumble-bomber': require('../../assets/3d/enemies/bumble-bomber.glb'),

  // Reptiles, Amphibians & Bugs (14 GLBs -> 17 enemies)
  'foggy-frog': require('../../assets/3d/enemies/foggy-frog.glb'),
  'clover-frog': require('../../assets/3d/enemies/clover-frog.glb'),
  'sunny-gecko': require('../../assets/3d/enemies/sunny-gecko.glb'),
  'shifting-chameleon': require('../../assets/3d/enemies/shifting-chameleon.glb'),
  'iron-shell': require('../../assets/3d/enemies/iron-shell.glb'),
  'ticking-viper': require('../../assets/3d/enemies/ticking-viper.glb'),
  'venomous-cobra': require('../../assets/3d/enemies/venomous-cobra.glb'),
  'snake': require('../../assets/3d/enemies/snake.glb'),
  'stinging-scorpion': require('../../assets/3d/enemies/stinging-scorpion.glb'),
  'trap-weaver': require('../../assets/3d/enemies/trap-weaver.glb'),
  'swarming-ants': require('../../assets/3d/enemies/swarming-ants.glb'),
  'scout-ant': require('../../assets/3d/enemies/scout-ant.glb'),
  'soldier-ant': require('../../assets/3d/enemies/soldier-ant.glb'),
  'queen-ant': require('../../assets/3d/enemies/queen-ant.glb'),

  // Bosses, Arcane & Aquatic (15 GLBs -> 15 enemies)
  'wet-crab': require('../../assets/3d/enemies/wet-crab.glb'),
  'lurking-shark': require('../../assets/3d/enemies/lurking-shark.glb'),
  'jellyfish': require('../../assets/3d/enemies/jellyfish.glb'),
  'abyssal-octopus': require('../../assets/3d/enemies/abyssal-octopus.glb'),
  'nightmare-squid': require('../../assets/3d/enemies/nightmare-squid.glb'),
  'goblin-saboteur': require('../../assets/3d/enemies/goblin-saboteur.glb'),
  'wicked-imp': require('../../assets/3d/enemies/wicked-imp.glb'),
  'creeping-shadow': require('../../assets/3d/enemies/creeping-shadow.glb'),
  'one-eyed-terror': require('../../assets/3d/enemies/one-eyed-terror.glb'),
  'stone-sentinel': require('../../assets/3d/enemies/stone-sentinel.glb'),
  'ancient-dragon': require('../../assets/3d/enemies/ancient-dragon.glb'),
  'the-hydra': require('../../assets/3d/enemies/the-hydra.glb'),
  'krakens-grasp': require('../../assets/3d/enemies/krakens-grasp.glb'),
  'the-reaper': require('../../assets/3d/enemies/the-reaper.glb'),
  'world-eater': require('../../assets/3d/enemies/world-eater.glb'),
};

async function resolveAssetModuleUrl(mod: unknown): Promise<string> {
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

/** True iff the GLB binary for `slug` is currently bundled in `ENEMY_3D_GLBS`. */
export function hasEnemy3DGlbSlug(slug: string): boolean {
  return Object.prototype.hasOwnProperty.call(ENEMY_3D_GLBS, slug) && Boolean(ENEMY_3D_GLBS[slug as Enemy3DGlbSlug]);
}

/** True iff `enemyName` resolves to a currently bundled 3D GLB (including sibling palette variants). */
export function hasEnemy3DAsset(enemyName: string): boolean {
  const profile = getEnemy3DProfile(enemyName);
  return hasEnemy3DGlbSlug(profile.glbSlug);
}

/** Returns all GLB slugs currently bundled in `ENEMY_3D_GLBS`. */
export function getAvailableEnemy3DSlugs(): Enemy3DGlbSlug[] {
  return Object.keys(ENEMY_3D_GLBS).filter((k) => Boolean(ENEMY_3D_GLBS[k as Enemy3DGlbSlug])) as Enemy3DGlbSlug[];
}

/** Returns all enemy names whose 3D GLB is currently available (including sibling palette overrides). */
export function getAvailableEnemy3DNames(): string[] {
  return ALL_ENEMY_3D_NAMES.filter((name) => hasEnemy3DAsset(name));
}

/** Resolves a bundled GLB URL by `Enemy3DGlbSlug`, or `null` if not yet built/registered. */
export async function resolveEnemy3DGlbUrlBySlug(slug: Enemy3DGlbSlug): Promise<string | null> {
  const mod = ENEMY_3D_GLBS[slug];
  if (!mod) return null;
  return resolveAssetModuleUrl(mod);
}

/** Resolves a bundled GLB URL by enemy display name, or `null` if not yet built/registered. */
export async function resolveEnemy3DGlbUrl(enemyName: string): Promise<string | null> {
  const profile = getEnemy3DProfile(enemyName);
  return resolveEnemy3DGlbUrlBySlug(profile.glbSlug);
}
