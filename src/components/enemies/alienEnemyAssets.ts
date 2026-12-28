import type { ImageSourcePropType } from 'react-native';

export interface AlienEnemyAssetSet {
  readonly idle: ImageSourcePropType;
  readonly closeup: ImageSourcePropType;
  readonly hit_light: ImageSourcePropType;
  readonly hit_medium: ImageSourcePropType;
  readonly hit_heavy: ImageSourcePropType;
  readonly defeated: ImageSourcePropType;
}

const pack = (
  idle: ImageSourcePropType,
  closeup: ImageSourcePropType,
  hit_light: ImageSourcePropType,
  hit_medium: ImageSourcePropType,
  hit_heavy: ImageSourcePropType,
  defeated: ImageSourcePropType
): AlienEnemyAssetSet => ({ idle, closeup, hit_light, hit_medium, hit_heavy, defeated });

export const ALIEN_ENEMY_ASSETS: Readonly<Record<string, AlienEnemyAssetSet>> = {
  'admiral-tentacortex': pack(
    require('../../../assets/enemies/aliens/admiral-tentacortex/idle.webp'), require('../../../assets/enemies/aliens/admiral-tentacortex/idle.webp'), require('../../../assets/enemies/aliens/admiral-tentacortex/hit_medium.webp'),
    require('../../../assets/enemies/aliens/admiral-tentacortex/hit_medium.webp'), require('../../../assets/enemies/aliens/admiral-tentacortex/hit_heavy.webp'), require('../../../assets/enemies/aliens/admiral-tentacortex/hit_heavy.webp')),
  'all-the-brains': pack(
    require('../../../assets/enemies/aliens/all-the-brains/idle.webp'), require('../../../assets/enemies/aliens/all-the-brains/closeup.webp'), require('../../../assets/enemies/aliens/all-the-brains/hit_light.webp'),
    require('../../../assets/enemies/aliens/all-the-brains/hit_medium.webp'), require('../../../assets/enemies/aliens/all-the-brains/hit_heavy.webp'), require('../../../assets/enemies/aliens/all-the-brains/defeated.webp')),
  'arch-psychic-draconis': pack(
    require('../../../assets/enemies/aliens/arch-psychic-draconis/idle.webp'), require('../../../assets/enemies/aliens/arch-psychic-draconis/closeup.webp'), require('../../../assets/enemies/aliens/arch-psychic-draconis/hit_light.webp'),
    require('../../../assets/enemies/aliens/arch-psychic-draconis/hit_medium.webp'), require('../../../assets/enemies/aliens/arch-psychic-draconis/hit_heavy.webp'), require('../../../assets/enemies/aliens/arch-psychic-draconis/defeated.webp')),
  'bling-digger': pack(
    require('../../../assets/enemies/aliens/bling-digger/idle.webp'), require('../../../assets/enemies/aliens/bling-digger/closeup.webp'), require('../../../assets/enemies/aliens/bling-digger/hit_light.webp'),
    require('../../../assets/enemies/aliens/bling-digger/hit_medium.webp'), require('../../../assets/enemies/aliens/bling-digger/hit_heavy.webp'), require('../../../assets/enemies/aliens/bling-digger/defeated.webp')),
  'buzz-fuzz': pack(
    require('../../../assets/enemies/aliens/buzz-fuzz/idle.webp'), require('../../../assets/enemies/aliens/buzz-fuzz/closeup.webp'), require('../../../assets/enemies/aliens/buzz-fuzz/hit_light.webp'),
    require('../../../assets/enemies/aliens/buzz-fuzz/hit_medium.webp'), require('../../../assets/enemies/aliens/buzz-fuzz/hit_heavy.webp'), require('../../../assets/enemies/aliens/buzz-fuzz/defeated.webp')),
  'cardboard-ufo-dummy': pack(
    require('../../../assets/enemies/aliens/cardboard-ufo-dummy/idle.webp'), require('../../../assets/enemies/aliens/cardboard-ufo-dummy/closeup.webp'), require('../../../assets/enemies/aliens/cardboard-ufo-dummy/hit_light.webp'),
    require('../../../assets/enemies/aliens/cardboard-ufo-dummy/hit_medium.webp'), require('../../../assets/enemies/aliens/cardboard-ufo-dummy/hit_heavy.webp'), require('../../../assets/enemies/aliens/cardboard-ufo-dummy/defeated.webp')),
  'chroma-disco': pack(
    require('../../../assets/enemies/aliens/chroma-disco/idle.webp'), require('../../../assets/enemies/aliens/chroma-disco/idle.webp'), require('../../../assets/enemies/aliens/chroma-disco/idle.webp'),
    require('../../../assets/enemies/aliens/chroma-disco/idle.webp'), require('../../../assets/enemies/aliens/chroma-disco/idle.webp'), require('../../../assets/enemies/aliens/chroma-disco/idle.webp')),
  'chrono-architect-zero': pack(
    require('../../../assets/enemies/aliens/chrono-architect-zero/idle.webp'), require('../../../assets/enemies/aliens/chrono-architect-zero/closeup.webp'), require('../../../assets/enemies/aliens/chrono-architect-zero/hit_light.webp'),
    require('../../../assets/enemies/aliens/chrono-architect-zero/hit_medium.webp'), require('../../../assets/enemies/aliens/chrono-architect-zero/hit_heavy.webp'), require('../../../assets/enemies/aliens/chrono-architect-zero/defeated.webp')),
  'chrono-crow': pack(
    require('../../../assets/enemies/aliens/chrono-crow/idle.webp'), require('../../../assets/enemies/aliens/chrono-crow/closeup.webp'), require('../../../assets/enemies/aliens/chrono-crow/hit_light.webp'),
    require('../../../assets/enemies/aliens/chrono-crow/hit_medium.webp'), require('../../../assets/enemies/aliens/chrono-crow/hit_heavy.webp'), require('../../../assets/enemies/aliens/chrono-crow/defeated.webp')),
  'chrono-reaper-nyx': pack(
    require('../../../assets/enemies/aliens/chrono-reaper-nyx/idle.webp'), require('../../../assets/enemies/aliens/chrono-reaper-nyx/closeup.webp'), require('../../../assets/enemies/aliens/chrono-reaper-nyx/hit_light.webp'),
    require('../../../assets/enemies/aliens/chrono-reaper-nyx/hit_medium.webp'), require('../../../assets/enemies/aliens/chrono-reaper-nyx/hit_heavy.webp'), require('../../../assets/enemies/aliens/chrono-reaper-nyx/defeated.webp')),
  'chrono-swoop': pack(
    require('../../../assets/enemies/aliens/chrono-swoop/idle.webp'), require('../../../assets/enemies/aliens/chrono-swoop/closeup.webp'), require('../../../assets/enemies/aliens/chrono-swoop/hit_light.webp'),
    require('../../../assets/enemies/aliens/chrono-swoop/hit_medium.webp'), require('../../../assets/enemies/aliens/chrono-swoop/hit_heavy.webp'), require('../../../assets/enemies/aliens/chrono-swoop/defeated.webp')),
  'cinder-dish': pack(
    require('../../../assets/enemies/aliens/cinder-dish/idle.webp'), require('../../../assets/enemies/aliens/cinder-dish/closeup.webp'), require('../../../assets/enemies/aliens/cinder-dish/hit_light.webp'),
    require('../../../assets/enemies/aliens/cinder-dish/hit_medium.webp'), require('../../../assets/enemies/aliens/cinder-dish/hit_heavy.webp'), require('../../../assets/enemies/aliens/cinder-dish/defeated.webp')),
  'commander-clank-dome': pack(
    require('../../../assets/enemies/aliens/commander-clank-dome/idle.webp'), require('../../../assets/enemies/aliens/commander-clank-dome/closeup.webp'), require('../../../assets/enemies/aliens/commander-clank-dome/hit_light.webp'),
    require('../../../assets/enemies/aliens/commander-clank-dome/hit_medium.webp'), require('../../../assets/enemies/aliens/commander-clank-dome/hit_heavy.webp'), require('../../../assets/enemies/aliens/commander-clank-dome/defeated.webp')),
  'cryo-cortex': pack(
    require('../../../assets/enemies/aliens/cryo-cortex/idle.webp'), require('../../../assets/enemies/aliens/cryo-cortex/closeup.webp'), require('../../../assets/enemies/aliens/cryo-cortex/hit_light.webp'),
    require('../../../assets/enemies/aliens/cryo-cortex/hit_medium.webp'), require('../../../assets/enemies/aliens/cryo-cortex/hit_heavy.webp'), require('../../../assets/enemies/aliens/cryo-cortex/defeated.webp')),
  'dam-bot-chomp': pack(
    require('../../../assets/enemies/aliens/dam-bot-chomp/idle.webp'), require('../../../assets/enemies/aliens/dam-bot-chomp/closeup.webp'), require('../../../assets/enemies/aliens/dam-bot-chomp/hit_light.webp'),
    require('../../../assets/enemies/aliens/dam-bot-chomp/hit_medium.webp'), require('../../../assets/enemies/aliens/dam-bot-chomp/hit_heavy.webp'), require('../../../assets/enemies/aliens/dam-bot-chomp/defeated.webp')),
  'detonator-swarm-pods': pack(
    require('../../../assets/enemies/aliens/detonator-swarm-pods/idle.webp'), require('../../../assets/enemies/aliens/detonator-swarm-pods/closeup.webp'), require('../../../assets/enemies/aliens/detonator-swarm-pods/hit_light.webp'),
    require('../../../assets/enemies/aliens/detonator-swarm-pods/hit_medium.webp'), require('../../../assets/enemies/aliens/detonator-swarm-pods/hit_heavy.webp'), require('../../../assets/enemies/aliens/detonator-swarm-pods/defeated.webp')),
  'dj-ram-toaster': pack(
    require('../../../assets/enemies/aliens/dj-ram-toaster/idle.webp'), require('../../../assets/enemies/aliens/dj-ram-toaster/closeup.webp'), require('../../../assets/enemies/aliens/dj-ram-toaster/hit_light.webp'),
    require('../../../assets/enemies/aliens/dj-ram-toaster/hit_medium.webp'), require('../../../assets/enemies/aliens/dj-ram-toaster/hit_heavy.webp'), require('../../../assets/enemies/aliens/dj-ram-toaster/defeated.webp')),
  'dr-web-plunger': pack(
    require('../../../assets/enemies/aliens/dr-web-plunger/idle.webp'), require('../../../assets/enemies/aliens/dr-web-plunger/closeup.webp'), require('../../../assets/enemies/aliens/dr-web-plunger/hit_light.webp'),
    require('../../../assets/enemies/aliens/dr-web-plunger/hit_medium.webp'), require('../../../assets/enemies/aliens/dr-web-plunger/hit_heavy.webp'), require('../../../assets/enemies/aliens/dr-web-plunger/defeated.webp')),
  'drone-ant-bip': pack(
    require('../../../assets/enemies/aliens/drone-ant-bip/idle.webp'), require('../../../assets/enemies/aliens/drone-ant-bip/closeup.webp'), require('../../../assets/enemies/aliens/drone-ant-bip/hit_light.webp'),
    require('../../../assets/enemies/aliens/drone-ant-bip/hit_medium.webp'), require('../../../assets/enemies/aliens/drone-ant-bip/hit_heavy.webp'), require('../../../assets/enemies/aliens/drone-ant-bip/defeated.webp')),
  'ember-gloop': pack(
    require('../../../assets/enemies/aliens/ember-gloop/idle.webp'), require('../../../assets/enemies/aliens/ember-gloop/closeup.webp'), require('../../../assets/enemies/aliens/ember-gloop/hit_light.webp'),
    require('../../../assets/enemies/aliens/ember-gloop/hit_medium.webp'), require('../../../assets/enemies/aliens/ember-gloop/hit_heavy.webp'), require('../../../assets/enemies/aliens/ember-gloop/defeated.webp')),
  'fang-circuit': pack(
    require('../../../assets/enemies/aliens/fang-circuit/idle.webp'), require('../../../assets/enemies/aliens/fang-circuit/closeup.webp'), require('../../../assets/enemies/aliens/fang-circuit/hit_light.webp'),
    require('../../../assets/enemies/aliens/fang-circuit/hit_medium.webp'), require('../../../assets/enemies/aliens/fang-circuit/hit_heavy.webp'), require('../../../assets/enemies/aliens/fang-circuit/defeated.webp')),
  'fang-dominion': pack(
    require('../../../assets/enemies/aliens/fang-dominion/idle.webp'), require('../../../assets/enemies/aliens/fang-dominion/closeup.webp'), require('../../../assets/enemies/aliens/fang-dominion/hit_light.webp'),
    require('../../../assets/enemies/aliens/fang-dominion/hit_medium.webp'), require('../../../assets/enemies/aliens/fang-dominion/hit_heavy.webp'), require('../../../assets/enemies/aliens/fang-dominion/defeated.webp')),
  'feint-pip': pack(
    require('../../../assets/enemies/aliens/feint-pip/idle.webp'), require('../../../assets/enemies/aliens/feint-pip/closeup.webp'), require('../../../assets/enemies/aliens/feint-pip/hit_light.webp'),
    require('../../../assets/enemies/aliens/feint-pip/hit_medium.webp'), require('../../../assets/enemies/aliens/feint-pip/hit_heavy.webp'), require('../../../assets/enemies/aliens/feint-pip/defeated.webp')),
  'fin-saucer': pack(
    require('../../../assets/enemies/aliens/fin-saucer/idle.webp'), require('../../../assets/enemies/aliens/fin-saucer/closeup.webp'), require('../../../assets/enemies/aliens/fin-saucer/hit_light.webp'),
    require('../../../assets/enemies/aliens/fin-saucer/hit_medium.webp'), require('../../../assets/enemies/aliens/fin-saucer/hit_heavy.webp'), require('../../../assets/enemies/aliens/fin-saucer/defeated.webp')),
  'flip-blink': pack(
    require('../../../assets/enemies/aliens/flip-blink/idle.webp'), require('../../../assets/enemies/aliens/flip-blink/closeup.webp'), require('../../../assets/enemies/aliens/flip-blink/hit_light.webp'),
    require('../../../assets/enemies/aliens/flip-blink/hit_medium.webp'), require('../../../assets/enemies/aliens/flip-blink/hit_heavy.webp'), require('../../../assets/enemies/aliens/flip-blink/defeated.webp')),
  'gamble-imp-krax': pack(
    require('../../../assets/enemies/aliens/gamble-imp-krax/idle.webp'), require('../../../assets/enemies/aliens/gamble-imp-krax/closeup.webp'), require('../../../assets/enemies/aliens/gamble-imp-krax/hit_light.webp'),
    require('../../../assets/enemies/aliens/gamble-imp-krax/hit_medium.webp'), require('../../../assets/enemies/aliens/gamble-imp-krax/hit_heavy.webp'), require('../../../assets/enemies/aliens/gamble-imp-krax/defeated.webp')),
  'glint-bot': pack(
    require('../../../assets/enemies/aliens/glint-bot/idle.webp'), require('../../../assets/enemies/aliens/glint-bot/closeup.webp'), require('../../../assets/enemies/aliens/glint-bot/hit_light.webp'),
    require('../../../assets/enemies/aliens/glint-bot/hit_medium.webp'), require('../../../assets/enemies/aliens/glint-bot/hit_heavy.webp'), require('../../../assets/enemies/aliens/glint-bot/defeated.webp')),
  'gloop-hop': pack(
    require('../../../assets/enemies/aliens/gloop-hop/idle.webp'), require('../../../assets/enemies/aliens/gloop-hop/closeup.webp'), require('../../../assets/enemies/aliens/gloop-hop/hit_light.webp'),
    require('../../../assets/enemies/aliens/gloop-hop/hit_medium.webp'), require('../../../assets/enemies/aliens/gloop-hop/hit_heavy.webp'), require('../../../assets/enemies/aliens/gloop-hop/defeated.webp')),
  'gulp-cortex': pack(
    require('../../../assets/enemies/aliens/gulp-cortex/idle.webp'), require('../../../assets/enemies/aliens/gulp-cortex/closeup.webp'), require('../../../assets/enemies/aliens/gulp-cortex/hit_light.webp'),
    require('../../../assets/enemies/aliens/gulp-cortex/hit_medium.webp'), require('../../../assets/enemies/aliens/gulp-cortex/hit_heavy.webp'), require('../../../assets/enemies/aliens/gulp-cortex/defeated.webp')),
  'haggler-zing': pack(
    require('../../../assets/enemies/aliens/haggler-zing/idle.webp'), require('../../../assets/enemies/aliens/haggler-zing/closeup.webp'), require('../../../assets/enemies/aliens/haggler-zing/hit_light.webp'),
    require('../../../assets/enemies/aliens/haggler-zing/hit_medium.webp'), require('../../../assets/enemies/aliens/haggler-zing/hit_heavy.webp'), require('../../../assets/enemies/aliens/haggler-zing/defeated.webp')),
  'hoard-bot': pack(
    require('../../../assets/enemies/aliens/hoard-bot/idle.webp'), require('../../../assets/enemies/aliens/hoard-bot/closeup.webp'), require('../../../assets/enemies/aliens/hoard-bot/hit_light.webp'),
    require('../../../assets/enemies/aliens/hoard-bot/hit_medium.webp'), require('../../../assets/enemies/aliens/hoard-bot/hit_heavy.webp'), require('../../../assets/enemies/aliens/hoard-bot/defeated.webp')),
  'honk-vortex': pack(
    require('../../../assets/enemies/aliens/honk-vortex/idle.webp'), require('../../../assets/enemies/aliens/honk-vortex/closeup.webp'), require('../../../assets/enemies/aliens/honk-vortex/hit_light.webp'),
    require('../../../assets/enemies/aliens/honk-vortex/hit_medium.webp'), require('../../../assets/enemies/aliens/honk-vortex/hit_heavy.webp'), require('../../../assets/enemies/aliens/honk-vortex/defeated.webp')),
  'hoot-beam': pack(
    require('../../../assets/enemies/aliens/hoot-beam/idle.webp'), require('../../../assets/enemies/aliens/hoot-beam/closeup.webp'), require('../../../assets/enemies/aliens/hoot-beam/hit_light.webp'),
    require('../../../assets/enemies/aliens/hoot-beam/hit_medium.webp'), require('../../../assets/enemies/aliens/hoot-beam/hit_heavy.webp'), require('../../../assets/enemies/aliens/hoot-beam/defeated.webp')),
  'howl-scrambler': pack(
    require('../../../assets/enemies/aliens/howl-scrambler/idle.webp'), require('../../../assets/enemies/aliens/howl-scrambler/closeup.webp'), require('../../../assets/enemies/aliens/howl-scrambler/hit_light.webp'),
    require('../../../assets/enemies/aliens/howl-scrambler/hit_medium.webp'), require('../../../assets/enemies/aliens/howl-scrambler/hit_heavy.webp'), require('../../../assets/enemies/aliens/howl-scrambler/defeated.webp')),
  'hustle-giggle': pack(
    require('../../../assets/enemies/aliens/hustle-giggle/idle.webp'), require('../../../assets/enemies/aliens/hustle-giggle/closeup.webp'), require('../../../assets/enemies/aliens/hustle-giggle/hit_light.webp'),
    require('../../../assets/enemies/aliens/hustle-giggle/hit_medium.webp'), require('../../../assets/enemies/aliens/hustle-giggle/hit_heavy.webp'), require('../../../assets/enemies/aliens/hustle-giggle/defeated.webp')),
  'hydro-pinch': pack(
    require('../../../assets/enemies/aliens/hydro-pinch/idle.webp'), require('../../../assets/enemies/aliens/hydro-pinch/closeup.webp'), require('../../../assets/enemies/aliens/hydro-pinch/hit_light.webp'),
    require('../../../assets/enemies/aliens/hydro-pinch/hit_medium.webp'), require('../../../assets/enemies/aliens/hydro-pinch/hit_heavy.webp'), require('../../../assets/enemies/aliens/hydro-pinch/defeated.webp')),
  'hyper-buzz': pack(
    require('../../../assets/enemies/aliens/hyper-buzz/idle.webp'), require('../../../assets/enemies/aliens/hyper-buzz/closeup.webp'), require('../../../assets/enemies/aliens/hyper-buzz/hit_light.webp'),
    require('../../../assets/enemies/aliens/hyper-buzz/hit_medium.webp'), require('../../../assets/enemies/aliens/hyper-buzz/hit_heavy.webp'), require('../../../assets/enemies/aliens/hyper-buzz/defeated.webp')),
  'ink-nebula': pack(
    require('../../../assets/enemies/aliens/ink-nebula/idle.webp'), require('../../../assets/enemies/aliens/ink-nebula/closeup.webp'), require('../../../assets/enemies/aliens/ink-nebula/hit_light.webp'),
    require('../../../assets/enemies/aliens/ink-nebula/hit_medium.webp'), require('../../../assets/enemies/aliens/ink-nebula/hit_heavy.webp'), require('../../../assets/enemies/aliens/ink-nebula/defeated.webp')),
  'inspector-shush-lens': pack(
    require('../../../assets/enemies/aliens/inspector-shush-lens/idle.webp'), require('../../../assets/enemies/aliens/inspector-shush-lens/closeup.webp'), require('../../../assets/enemies/aliens/inspector-shush-lens/hit_light.webp'),
    require('../../../assets/enemies/aliens/inspector-shush-lens/hit_medium.webp'), require('../../../assets/enemies/aliens/inspector-shush-lens/hit_heavy.webp'), require('../../../assets/enemies/aliens/inspector-shush-lens/defeated.webp')),
  'jammer-zix': pack(
    require('../../../assets/enemies/aliens/jammer-zix/idle.webp'), require('../../../assets/enemies/aliens/jammer-zix/closeup.webp'), require('../../../assets/enemies/aliens/jammer-zix/hit_light.webp'),
    require('../../../assets/enemies/aliens/jammer-zix/hit_medium.webp'), require('../../../assets/enemies/aliens/jammer-zix/hit_heavy.webp'), require('../../../assets/enemies/aliens/jammer-zix/defeated.webp')),
  'junk-worm': pack(
    require('../../../assets/enemies/aliens/junk-worm/idle.webp'), require('../../../assets/enemies/aliens/junk-worm/closeup.webp'), require('../../../assets/enemies/aliens/junk-worm/hit_light.webp'),
    require('../../../assets/enemies/aliens/junk-worm/hit_medium.webp'), require('../../../assets/enemies/aliens/junk-worm/hit_heavy.webp'), require('../../../assets/enemies/aliens/junk-worm/defeated.webp')),
  'magistrate-frost-mind': pack(
    require('../../../assets/enemies/aliens/magistrate-frost-mind/idle.webp'), require('../../../assets/enemies/aliens/magistrate-frost-mind/closeup.webp'), require('../../../assets/enemies/aliens/magistrate-frost-mind/hit_light.webp'),
    require('../../../assets/enemies/aliens/magistrate-frost-mind/hit_medium.webp'), require('../../../assets/enemies/aliens/magistrate-frost-mind/hit_heavy.webp'), require('../../../assets/enemies/aliens/magistrate-frost-mind/defeated.webp')),
  'matriarch-vox-ant': pack(
    require('../../../assets/enemies/aliens/matriarch-vox-ant/idle.webp'), require('../../../assets/enemies/aliens/matriarch-vox-ant/closeup.webp'), require('../../../assets/enemies/aliens/matriarch-vox-ant/hit_light.webp'),
    require('../../../assets/enemies/aliens/matriarch-vox-ant/hit_medium.webp'), require('../../../assets/enemies/aliens/matriarch-vox-ant/hit_heavy.webp'), require('../../../assets/enemies/aliens/matriarch-vox-ant/defeated.webp')),
  'mist-bloop': pack(
    require('../../../assets/enemies/aliens/mist-bloop/idle.webp'), require('../../../assets/enemies/aliens/mist-bloop/closeup.webp'), require('../../../assets/enemies/aliens/mist-bloop/hit_light.webp'),
    require('../../../assets/enemies/aliens/mist-bloop/hit_medium.webp'), require('../../../assets/enemies/aliens/mist-bloop/hit_heavy.webp'), require('../../../assets/enemies/aliens/mist-bloop/defeated.webp')),
  'monolith-brain': pack(
    require('../../../assets/enemies/aliens/monolith-brain/idle.webp'), require('../../../assets/enemies/aliens/monolith-brain/closeup.webp'), require('../../../assets/enemies/aliens/monolith-brain/hit_light.webp'),
    require('../../../assets/enemies/aliens/monolith-brain/hit_medium.webp'), require('../../../assets/enemies/aliens/monolith-brain/hit_heavy.webp'), require('../../../assets/enemies/aliens/monolith-brain/defeated.webp')),
  'napper-tug': pack(
    require('../../../assets/enemies/aliens/napper-tug/idle.webp'), require('../../../assets/enemies/aliens/napper-tug/closeup.webp'), require('../../../assets/enemies/aliens/napper-tug/hit_light.webp'),
    require('../../../assets/enemies/aliens/napper-tug/hit_medium.webp'), require('../../../assets/enemies/aliens/napper-tug/hit_heavy.webp'), require('../../../assets/enemies/aliens/napper-tug/defeated.webp')),
  'nebula-tri-hydra': pack(
    require('../../../assets/enemies/aliens/nebula-tri-hydra/idle.webp'), require('../../../assets/enemies/aliens/nebula-tri-hydra/closeup.webp'), require('../../../assets/enemies/aliens/nebula-tri-hydra/hit_light.webp'),
    require('../../../assets/enemies/aliens/nebula-tri-hydra/hit_medium.webp'), require('../../../assets/enemies/aliens/nebula-tri-hydra/hit_heavy.webp'), require('../../../assets/enemies/aliens/nebula-tri-hydra/defeated.webp')),
  'octo-oracle': pack(
    require('../../../assets/enemies/aliens/octo-oracle/idle.webp'), require('../../../assets/enemies/aliens/octo-oracle/closeup.webp'), require('../../../assets/enemies/aliens/octo-oracle/hit_light.webp'),
    require('../../../assets/enemies/aliens/octo-oracle/hit_medium.webp'), require('../../../assets/enemies/aliens/octo-oracle/hit_heavy.webp'), require('../../../assets/enemies/aliens/octo-oracle/defeated.webp')),
  'oracle-cyclo-vox': pack(
    require('../../../assets/enemies/aliens/oracle-cyclo-vox/idle.webp'), require('../../../assets/enemies/aliens/oracle-cyclo-vox/closeup.webp'), require('../../../assets/enemies/aliens/oracle-cyclo-vox/hit_light.webp'),
    require('../../../assets/enemies/aliens/oracle-cyclo-vox/hit_medium.webp'), require('../../../assets/enemies/aliens/oracle-cyclo-vox/hit_heavy.webp'), require('../../../assets/enemies/aliens/oracle-cyclo-vox/defeated.webp')),
  'orbit-vulture': pack(
    require('../../../assets/enemies/aliens/orbit-vulture/idle.webp'), require('../../../assets/enemies/aliens/orbit-vulture/closeup.webp'), require('../../../assets/enemies/aliens/orbit-vulture/hit_light.webp'),
    require('../../../assets/enemies/aliens/orbit-vulture/hit_medium.webp'), require('../../../assets/enemies/aliens/orbit-vulture/hit_heavy.webp'), require('../../../assets/enemies/aliens/orbit-vulture/defeated.webp')),
  'plated-bumper': pack(
    require('../../../assets/enemies/aliens/plated-bumper/idle.webp'), require('../../../assets/enemies/aliens/plated-bumper/closeup.webp'), require('../../../assets/enemies/aliens/plated-bumper/hit_light.webp'),
    require('../../../assets/enemies/aliens/plated-bumper/hit_medium.webp'), require('../../../assets/enemies/aliens/plated-bumper/hit_heavy.webp'), require('../../../assets/enemies/aliens/plated-bumper/defeated.webp')),
  'poko-spike': pack(
    require('../../../assets/enemies/aliens/poko-spike/idle.webp'), require('../../../assets/enemies/aliens/poko-spike/closeup.webp'), require('../../../assets/enemies/aliens/poko-spike/hit_light.webp'),
    require('../../../assets/enemies/aliens/poko-spike/hit_medium.webp'), require('../../../assets/enemies/aliens/poko-spike/hit_heavy.webp'), require('../../../assets/enemies/aliens/poko-spike/defeated.webp')),
  'pounce-bloop': pack(
    require('../../../assets/enemies/aliens/pounce-bloop/idle.webp'), require('../../../assets/enemies/aliens/pounce-bloop/closeup.webp'), require('../../../assets/enemies/aliens/pounce-bloop/hit_light.webp'),
    require('../../../assets/enemies/aliens/pounce-bloop/hit_medium.webp'), require('../../../assets/enemies/aliens/pounce-bloop/hit_heavy.webp'), require('../../../assets/enemies/aliens/pounce-bloop/defeated.webp')),
  'prism-wing-zyl': pack(
    require('../../../assets/enemies/aliens/prism-wing-zyl/idle.webp'), require('../../../assets/enemies/aliens/prism-wing-zyl/closeup.webp'), require('../../../assets/enemies/aliens/prism-wing-zyl/hit_light.webp'),
    require('../../../assets/enemies/aliens/prism-wing-zyl/hit_medium.webp'), require('../../../assets/enemies/aliens/prism-wing-zyl/hit_heavy.webp'), require('../../../assets/enemies/aliens/prism-wing-zyl/defeated.webp')),
  'puff-burr': pack(
    require('../../../assets/enemies/aliens/puff-burr/idle.webp'), require('../../../assets/enemies/aliens/puff-burr/closeup.webp'), require('../../../assets/enemies/aliens/puff-burr/hit_light.webp'),
    require('../../../assets/enemies/aliens/puff-burr/hit_medium.webp'), require('../../../assets/enemies/aliens/puff-burr/hit_heavy.webp'), require('../../../assets/enemies/aliens/puff-burr/defeated.webp')),
  'radar-flutter': pack(
    require('../../../assets/enemies/aliens/radar-flutter/idle.webp'), require('../../../assets/enemies/aliens/radar-flutter/closeup.webp'), require('../../../assets/enemies/aliens/radar-flutter/hit_light.webp'),
    require('../../../assets/enemies/aliens/radar-flutter/hit_medium.webp'), require('../../../assets/enemies/aliens/radar-flutter/hit_heavy.webp'), require('../../../assets/enemies/aliens/radar-flutter/defeated.webp')),
  'ram-grudge': pack(
    require('../../../assets/enemies/aliens/ram-grudge/idle.webp'), require('../../../assets/enemies/aliens/ram-grudge/closeup.webp'), require('../../../assets/enemies/aliens/ram-grudge/hit_light.webp'),
    require('../../../assets/enemies/aliens/ram-grudge/hit_medium.webp'), require('../../../assets/enemies/aliens/ram-grudge/hit_heavy.webp'), require('../../../assets/enemies/aliens/ram-grudge/defeated.webp')),
  'razor-pulse': pack(
    require('../../../assets/enemies/aliens/razor-pulse/idle.webp'), require('../../../assets/enemies/aliens/razor-pulse/closeup.webp'), require('../../../assets/enemies/aliens/razor-pulse/hit_light.webp'),
    require('../../../assets/enemies/aliens/razor-pulse/hit_medium.webp'), require('../../../assets/enemies/aliens/razor-pulse/hit_heavy.webp'), require('../../../assets/enemies/aliens/razor-pulse/defeated.webp')),
  'scout-bloop': pack(
    require('../../../assets/enemies/aliens/scout-bloop/idle.webp'), require('../../../assets/enemies/aliens/scout-bloop/closeup.webp'), require('../../../assets/enemies/aliens/scout-bloop/hit_light.webp'),
    require('../../../assets/enemies/aliens/scout-bloop/hit_medium.webp'), require('../../../assets/enemies/aliens/scout-bloop/hit_heavy.webp'), require('../../../assets/enemies/aliens/scout-bloop/defeated.webp')),
  'slam-cortex': pack(
    require('../../../assets/enemies/aliens/slam-cortex/idle.webp'), require('../../../assets/enemies/aliens/slam-cortex/closeup.webp'), require('../../../assets/enemies/aliens/slam-cortex/hit_light.webp'),
    require('../../../assets/enemies/aliens/slam-cortex/hit_medium.webp'), require('../../../assets/enemies/aliens/slam-cortex/hit_heavy.webp'), require('../../../assets/enemies/aliens/slam-cortex/defeated.webp')),
  'snare-spinner': pack(
    require('../../../assets/enemies/aliens/snare-spinner/idle.webp'), require('../../../assets/enemies/aliens/snare-spinner/closeup.webp'), require('../../../assets/enemies/aliens/snare-spinner/hit_light.webp'),
    require('../../../assets/enemies/aliens/snare-spinner/hit_medium.webp'), require('../../../assets/enemies/aliens/snare-spinner/hit_heavy.webp'), require('../../../assets/enemies/aliens/snare-spinner/defeated.webp')),
  'snooze-jar': pack(
    require('../../../assets/enemies/aliens/snooze-jar/idle.webp'), require('../../../assets/enemies/aliens/snooze-jar/closeup.webp'), require('../../../assets/enemies/aliens/snooze-jar/hit_light.webp'),
    require('../../../assets/enemies/aliens/snooze-jar/hit_medium.webp'), require('../../../assets/enemies/aliens/snooze-jar/hit_heavy.webp'), require('../../../assets/enemies/aliens/snooze-jar/defeated.webp')),
  'spite-claw': pack(
    require('../../../assets/enemies/aliens/spite-claw/idle.webp'), require('../../../assets/enemies/aliens/spite-claw/closeup.webp'), require('../../../assets/enemies/aliens/spite-claw/hit_light.webp'),
    require('../../../assets/enemies/aliens/spite-claw/hit_medium.webp'), require('../../../assets/enemies/aliens/spite-claw/hit_heavy.webp'), require('../../../assets/enemies/aliens/spite-claw/defeated.webp')),
  'squeak-nibbler': pack(
    require('../../../assets/enemies/aliens/squeak-nibbler/idle.webp'), require('../../../assets/enemies/aliens/squeak-nibbler/closeup.webp'), require('../../../assets/enemies/aliens/squeak-nibbler/hit_light.webp'),
    require('../../../assets/enemies/aliens/squeak-nibbler/hit_medium.webp'), require('../../../assets/enemies/aliens/squeak-nibbler/hit_heavy.webp'), require('../../../assets/enemies/aliens/squeak-nibbler/defeated.webp')),
  'static-cackler': pack(
    require('../../../assets/enemies/aliens/static-cackler/idle.webp'), require('../../../assets/enemies/aliens/static-cackler/closeup.webp'), require('../../../assets/enemies/aliens/static-cackler/hit_light.webp'),
    require('../../../assets/enemies/aliens/static-cackler/hit_medium.webp'), require('../../../assets/enemies/aliens/static-cackler/hit_heavy.webp'), require('../../../assets/enemies/aliens/static-cackler/defeated.webp')),
  'sting-lotus': pack(
    require('../../../assets/enemies/aliens/sting-lotus/idle.webp'), require('../../../assets/enemies/aliens/sting-lotus/closeup.webp'), require('../../../assets/enemies/aliens/sting-lotus/hit_light.webp'),
    require('../../../assets/enemies/aliens/sting-lotus/hit_medium.webp'), require('../../../assets/enemies/aliens/sting-lotus/hit_heavy.webp'), require('../../../assets/enemies/aliens/sting-lotus/defeated.webp')),
  'tally-pip': pack(
    require('../../../assets/enemies/aliens/tally-pip/idle.webp'), require('../../../assets/enemies/aliens/tally-pip/closeup.webp'), require('../../../assets/enemies/aliens/tally-pip/hit_light.webp'),
    require('../../../assets/enemies/aliens/tally-pip/hit_medium.webp'), require('../../../assets/enemies/aliens/tally-pip/hit_heavy.webp'), require('../../../assets/enemies/aliens/tally-pip/defeated.webp')),
  'talon-dome': pack(
    require('../../../assets/enemies/aliens/talon-dome/idle.webp'), require('../../../assets/enemies/aliens/talon-dome/closeup.webp'), require('../../../assets/enemies/aliens/talon-dome/hit_light.webp'),
    require('../../../assets/enemies/aliens/talon-dome/hit_medium.webp'), require('../../../assets/enemies/aliens/talon-dome/hit_heavy.webp'), require('../../../assets/enemies/aliens/talon-dome/defeated.webp')),
  'toot-quill': pack(
    require('../../../assets/enemies/aliens/toot-quill/idle.webp'), require('../../../assets/enemies/aliens/toot-quill/closeup.webp'), require('../../../assets/enemies/aliens/toot-quill/hit_light.webp'),
    require('../../../assets/enemies/aliens/toot-quill/hit_medium.webp'), require('../../../assets/enemies/aliens/toot-quill/hit_heavy.webp'), require('../../../assets/enemies/aliens/toot-quill/defeated.webp')),
  'trooper-ant-bop': pack(
    require('../../../assets/enemies/aliens/trooper-ant-bop/idle.webp'), require('../../../assets/enemies/aliens/trooper-ant-bop/closeup.webp'), require('../../../assets/enemies/aliens/trooper-ant-bop/hit_light.webp'),
    require('../../../assets/enemies/aliens/trooper-ant-bop/hit_medium.webp'), require('../../../assets/enemies/aliens/trooper-ant-bop/hit_heavy.webp'), require('../../../assets/enemies/aliens/trooper-ant-bop/defeated.webp')),
  'tunnel-bore': pack(
    require('../../../assets/enemies/aliens/tunnel-bore/idle.webp'), require('../../../assets/enemies/aliens/tunnel-bore/closeup.webp'), require('../../../assets/enemies/aliens/tunnel-bore/hit_heavy.webp'),
    require('../../../assets/enemies/aliens/tunnel-bore/hit_heavy.webp'), require('../../../assets/enemies/aliens/tunnel-bore/hit_heavy.webp'), require('../../../assets/enemies/aliens/tunnel-bore/defeated.webp')),
  'tycoon-giggle-dome': pack(
    require('../../../assets/enemies/aliens/tycoon-giggle-dome/idle.webp'), require('../../../assets/enemies/aliens/tycoon-giggle-dome/closeup.webp'), require('../../../assets/enemies/aliens/tycoon-giggle-dome/hit_light.webp'),
    require('../../../assets/enemies/aliens/tycoon-giggle-dome/hit_medium.webp'), require('../../../assets/enemies/aliens/tycoon-giggle-dome/hit_heavy.webp'), require('../../../assets/enemies/aliens/tycoon-giggle-dome/defeated.webp')),
  'umbra-lens': pack(
    require('../../../assets/enemies/aliens/umbra-lens/idle.webp'), require('../../../assets/enemies/aliens/umbra-lens/closeup.webp'), require('../../../assets/enemies/aliens/umbra-lens/hit_light.webp'),
    require('../../../assets/enemies/aliens/umbra-lens/hit_medium.webp'), require('../../../assets/enemies/aliens/umbra-lens/hit_heavy.webp'), require('../../../assets/enemies/aliens/umbra-lens/defeated.webp')),
  'vault-beav': pack(
    require('../../../assets/enemies/aliens/vault-beav/idle.webp'), require('../../../assets/enemies/aliens/vault-beav/closeup.webp'), require('../../../assets/enemies/aliens/vault-beav/hit_light.webp'),
    require('../../../assets/enemies/aliens/vault-beav/hit_medium.webp'), require('../../../assets/enemies/aliens/vault-beav/hit_heavy.webp'), require('../../../assets/enemies/aliens/vault-beav/defeated.webp')),
  'viceroy-quill-star': pack(
    require('../../../assets/enemies/aliens/viceroy-quill-star/idle.webp'), require('../../../assets/enemies/aliens/viceroy-quill-star/closeup.webp'), require('../../../assets/enemies/aliens/viceroy-quill-star/hit_light.webp'),
    require('../../../assets/enemies/aliens/viceroy-quill-star/hit_medium.webp'), require('../../../assets/enemies/aliens/viceroy-quill-star/hit_heavy.webp'), require('../../../assets/enemies/aliens/viceroy-quill-star/defeated.webp')),
  'viper-clock': pack(
    require('../../../assets/enemies/aliens/viper-clock/idle.webp'), require('../../../assets/enemies/aliens/viper-clock/closeup.webp'), require('../../../assets/enemies/aliens/viper-clock/hit_light.webp'),
    require('../../../assets/enemies/aliens/viper-clock/hit_medium.webp'), require('../../../assets/enemies/aliens/viper-clock/hit_heavy.webp'), require('../../../assets/enemies/aliens/viper-clock/defeated.webp')),
  'void-maw-omega': pack(
    require('../../../assets/enemies/aliens/void-maw-omega/idle.webp'), require('../../../assets/enemies/aliens/void-maw-omega/closeup.webp'), require('../../../assets/enemies/aliens/void-maw-omega/hit_light.webp'),
    require('../../../assets/enemies/aliens/void-maw-omega/hit_medium.webp'), require('../../../assets/enemies/aliens/void-maw-omega/hit_heavy.webp'), require('../../../assets/enemies/aliens/void-maw-omega/defeated.webp')),
  'wave-surfer-vex': pack(
    require('../../../assets/enemies/aliens/wave-surfer-vex/idle.webp'), require('../../../assets/enemies/aliens/wave-surfer-vex/closeup.webp'), require('../../../assets/enemies/aliens/wave-surfer-vex/hit_light.webp'),
    require('../../../assets/enemies/aliens/wave-surfer-vex/hit_medium.webp'), require('../../../assets/enemies/aliens/wave-surfer-vex/hit_heavy.webp'), require('../../../assets/enemies/aliens/wave-surfer-vex/defeated.webp')),
};
