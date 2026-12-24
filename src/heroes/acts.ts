import type { EmoteDef, RigCharacterId, RigReactionType } from '@/rig/types';
import { act } from './clips';
import { HERO_FEEL } from './souls';
import type { HeroSoul } from './types';

/**
 * What each hero gets up to when nobody is looking, and how each one celebrates.
 * Write new ones as [milliseconds, easing, key pose]; see `Key` in clips.ts.
 */
type Reactions = Partial<Record<RigReactionType, EmoteDef>>;
interface Repertoire { acts: readonly EmoteDef[]; reactions?: Reactions; }

const REPERTOIRE: Readonly<Record<RigCharacterId, Repertoire>> = {
  /* The cat who tolerates you. */
  orange_tabby: {
    acts: [
      act('tabby_lick', 2600, 'sleepy_doze', [
        [320, 'easeInOut', { armR: 128, head: [0.6, 1.2, 9], root: [0, 0, 2] }],
        [520, 'easeInOut', { armR: 136, head: [1, -0.4, 13], emo: 'silly_blep' }], [760, 'easeInOut', { armR: 126, head: [0.6, 1.6, 8] }],
        [980, 'easeInOut', { armR: 137, head: [1, -0.4, 13] }], [1220, 'easeInOut', { armR: 126, head: [0.6, 1.6, 8] }],
        [1480, 'easeInOut', { armR: 158, head: [0, 0.8, 14], emo: 'pet_blush', earR: 24 }], [1760, 'easeInOut', { armR: 142, head: [0, 1.4, 6], earR: 40 }], [2040, 'easeInOut', { armR: 156, head: [0, 0.6, 13], earR: 10 }],
      ]),
      act('tabby_stretch', 2300, 'sleepy_doze', [
        [420, 'easeInOut', { root: [0, 1, 0, 1.16, 0.8], armL: 62, armR: -62, head: [0, 2.6, 0], ears: 22, tail: 40, emo: 'heal_bliss' }],
        [900, 'easeInOut', { root: [0, 1, 0, 1.2, 0.76], head: [0, 3.2, 4] }],
        [1220, 'overshootPop', { root: [0, -0.6, 0, 0.9, 1.13], arms: 130, head: [0, -1.8, -4], ears: -12 }],
        [1600, 'easeInOut', { root: [0, 0, 0, 0.94, 1.08], arms: 118, head: [0, -1, 5], emo: 'sleepy_doze' }],
      ], 420),
      act('tabby_judge', 2400, 'cool_shades', [
        [260, 'easeInOut', { yaw: 0.9, head: [0, 0.4, -5], tail: 26 }], [900, 'linear', { yaw: 0.9, tail: -14 }],
        [980, 'snapOut', { yaw: -0.15, head: [0, -0.4, 6], ears: -10, emo: 'cool_shades' }], [1700, 'linear', { yaw: -0.15, tail: 22, face: { gazeX: -0.5 } }], [1960, 'easeInOut', { yaw: 0.8, head: [0, 0.6, -6], emo: 'sleepy_doze' }],
      ], 320),
    ],
    reactions: {
      joy: act('tabby_joy', 900, 'confident', [
        [80, 'easeOut', { root: [0, 1.4, 0, 1.09, 0.88], ears: 10 }], [210, 'gravityUp', { root: [0, -8, 0, 0.94, 1.09], armR: -150, armL: 10, tail: 34, ears: -12, head: [0, -1, 6] }],
        [360, 'gravityDown', { root: [0, 0, 0, 1.08, 0.91], armR: -128, head: [0, 1.4, 4] }], [470, 'overshootPop', { root: [0, 0, 0, 0.98, 1.03], armR: -140, head: [0, -0.4, 9], emo: 'pet_blush' }], [640, 'linear', { armR: -132, tail: 12 }],
      ]),
    },
  },
  /* The con artist. */
  sly_fox: {
    acts: [
      act('fox_scheme', 2200, 'cool_shades', [
        [240, 'easeInOut', { armL: -112, armR: 112, head: [0, 1.2, 0], ears: -8, root: [0, 0.6, 0, 1.02, 0.97] }],
        ...[360, 480, 600, 720, 840, 960].map((t, i) => [t, 'easeInOut', { armL: -112 - (i % 2 ? 9 : 0), armR: 112 + (i % 2 ? 0 : 9), yaw: i < 3 ? -0.5 : 0.5 }] as const),
        [1180, 'overshootPop', { armL: -80, armR: 80, head: [0, -0.8, 10], yaw: 0.1, ears: -18, emo: 'confident', fx: 'sparkle_burst' }], [1800, 'linear', { head: [0, -0.4, 12] }],
      ]),
      act('fox_twirl', 1500, 'confident', [
        [130, 'easeOut', { root: [0, 1.6, -5, 1.08, 0.89], arms: 40, tail: -30, turn: 0 }], [620, 'easeInOut', { root: [0, -7, 4, 0.94, 1.08], arms: 104, tail: 46, turn: 4, ears: -14 }],
        [740, 'gravityDown', { root: [0, 0.8, 0, 1.12, 0.87], arms: 44, tail: -20, fx: 'dust_puff' }], [900, 'overshootPop', { root: [-1, -0.4, -6, 0.98, 1.03], armR: -100, armL: 20, head: [0, 0, 11], tail: 18, emo: 'cool_shades' }], [1240, 'linear', { armR: -92 }],
      ]),
      act('fox_innocent', 2300, 'neutral', [
        [120, 'snapOut', { yaw: 0.95, ears: -16, head: [0, -0.8, 0] }], [620, 'linear', { yaw: 0.95 }], [760, 'snapOut', { yaw: -0.95, head: [0, -0.8, 0] }], [1240, 'linear', { yaw: -0.95, tail: 20 }],
        [1420, 'easeInOut', { yaw: 0, head: [0, -1.6, 8], armL: -36, armR: 36, emo: 'phew_relief', fx: 'music_notes', side: 1 }], [1660, 'easeInOut', { head: [0, -1.6, -6] }], [1900, 'easeInOut', { head: [0, -1.2, 7] }],
      ]),
    ],
  },
  /* The lovable tumbler. */
  panda: {
    acts: [
      act('panda_topple', 2900, 'neutral', [
        [300, 'easeInOut', { root: [0, 0, -7], arms: 40 }], [560, 'easeInOut', { root: [0, 0, 9], arms: 60, emo: 'urgent_sweat' }],
        [860, 'gravityDown', { root: [-23, -11, 68, 1, 1], arms: 110, footL: [0, 0, 16], ears: 10, emo: 'pain_wince' }], [910, 'easeOut', { root: [-24, -9, 72, 0.92, 1.06], ears: 26, fx: 'dust_puff', side: 1 }], [1060, 'overshootPop', { root: [-23, -11, 69, 1, 1], ears: 0 }],
        [1500, 'linear', { root: [-23, -11, 69], arms: 90, emo: 'silly_blep' }], [1660, 'easeInOut', { root: [-24, -11, 74], arms: 130 }],
        [1980, 'gravityUp', { root: [0, -1, -13], arms: 80, ears: -12 }], [2180, 'easeInOut', { root: [0, 0, 7], arms: 50, emo: 'pet_blush' }], [2360, 'easeInOut', { root: [0, 0, -3], arms: 20 }],
      ], 360),
      act('panda_tum', 2000, 'pet_blush', [
        [240, 'easeInOut', { armL: -58, armR: 58, head: [0, 2, 0] }], ...[380, 520, 660, 800, 940].map((t, i) => [t, 'easeInOut', { armL: i % 2 ? -58 : -44, armR: i % 2 ? 44 : 58, torso: [0, 0, 0, i % 2 ? 1.05 : 0.99, i % 2 ? 0.98 : 1.02] as const, head: [0, 1.6, i % 2 ? 5 : -5] as const }] as const),
        [1160, 'easeInOut', { torso: [0, 0, 0, 1.1, 0.97], armL: -30, armR: 30, head: [0, 1.2, 8], emo: 'heal_bliss', fx: 'heart_pop' }], [1600, 'linear', { head: [0, 1, 6] }],
      ]),
      act('panda_wiggle', 1900, 'ecstatic_joy', [150, 330, 510, 690, 870, 1050, 1230, 1410].map((t, i) => [t, 'easeInOut', { root: [i % 2 ? 2 : -2, -0.6, i % 2 ? 9 : -9] as const, arms: i % 2 ? 92 : 58, head: [0, 0, i % 2 ? -11 : 11] as const, footL: [0, i % 2 ? -1.6 : 0, i % 2 ? 14 : 0] as const, footR: [0, i % 2 ? 0 : -1.6, i % 2 ? 0 : -14] as const, ...(i === 2 ? { fx: 'music_notes' as const, side: 1 as const } : {}) }] as const)),
    ],
  },
  /* The accident-prone gentleman. */
  emperor_penguin: {
    acts: [
      act('penguin_slip', 2400, 'confident', [
        [260, 'easeInOut', { root: [-3, 0, -5], arms: 30, footL: [0, -1.4, 10], head: [0, -0.8, 4] }], [500, 'easeInOut', { root: [0, 0, 5], arms: 34, footL: [], footR: [0, -1.4, -10] }],
        [600, 'snapOut', { root: [3, 0, -24], arms: 116, footL: [5, -4, 40], footR: [6, -5, 34], emo: 'urgent_sweat' }], [700, 'easeInOut', { root: [2, 0, 20], arms: 130, footL: [-4, -2, -20], footR: [-2, 0, 0] }], [800, 'easeInOut', { root: [0, 0, -18], arms: 104, footR: [4, -3, 24], footL: [0, 0, 0], fx: 'sweat_launch', side: 1 }],
        [910, 'easeInOut', { root: [0, 0, 11], arms: 122, footR: [] }], [1040, 'overshootPop', { root: [0, 0, 0, 1.05, 0.94], arms: 70, ears: 0 }],
        [1240, 'easeInOut', { root: [0, -0.4, 0, 0.98, 1.04], arms: 6, emo: 'neutral', yaw: -0.7 }], [1500, 'easeInOut', { yaw: 0.7 }], [1760, 'easeInOut', { yaw: 0, armL: -44, armR: 44, head: [0, -1.4, 0], emo: 'confident' }],
      ], 380),
      act('penguin_bow', 2000, 'confident', [
        [260, 'easeInOut', { root: [0, -0.6, 0, 0.97, 1.05], armR: -96, armL: 10, head: [0, -1.2, 0] }], [620, 'easeInOut', { root: [0, 0.6, 5, 1.06, 0.89], armR: 58, armL: 46, head: [0, 5, 12], emo: 'heal_bliss' }], [1120, 'linear', { head: [0, 5, 12] }], [1420, 'overshootPop', { root: [0, -0.8, 0, 0.98, 1.04], armR: 0, armL: 0, head: [0, -1, 0], emo: 'confident', fx: 'sparkle_burst' }],
      ]),
      act('penguin_flap', 1700, 'focused', [
        [200, 'easeOut', { root: [0, 1.4, 0, 1.08, 0.89], arms: 0 }], ...[300, 380, 460, 540, 620, 700, 780, 860].map((t, i) => [t, 'easeInOut', { arms: i % 2 ? 42 : 112, root: [0, -i * 0.8, i % 2 ? 2 : -2, 0.97, 1.04] as const, emo: i > 3 ? 'powerup_hype' as const : 'focused' as const }] as const),
        [980, 'gravityDown', { root: [0, 1.4, 0, 1.18, 0.8], arms: 70, head: [0, 2], emo: 'mistake_oops', fx: 'dust_puff' }], [1180, 'overshootPop', { root: [0, 0, 0, 0.99, 1.02], arms: 8, head: [0, 1, -7] }], [1400, 'linear', { head: [0, 1.2, -8] }],
      ]),
    ],
  },
  /* The best boy. */
  corgi: {
    acts: [
      act('corgi_wiggle', 1500, 'ecstatic_joy', [
        [120, 'easeOut', { root: [0, 1.4, 0, 1.1, 0.87], head: [0, 2.6, 0], ears: 12, arms: 30 }], ...[210, 290, 370, 450, 530, 610, 690].map((t, i) => [t, 'easeInOut', { torso: [i % 2 ? 1.6 : -1.6, 0, i % 2 ? 6 : -6] as const, tail: i % 2 ? 44 : -44, head: [0, 2.4, i % 2 ? -5 : 5] as const }] as const),
        [840, 'gravityUp', { root: [0, -12, 0, 0.92, 1.12], arms: 140, torso: [], head: [0, -1.4, 0], ears: -20 }], [1000, 'gravityDown', { root: [0, 1.2, 0, 1.16, 0.83], arms: 50, ears: 18, head: [0, 2], fx: 'heart_pop' }], [1160, 'overshootPop', { root: [0, -0.4, 0, 0.98, 1.03], arms: 14, ears: 0 }],
      ]),
      act('corgi_chase', 1900, 'aha_hint', [
        [140, 'snapOut', { yaw: 1, tail: 30, ears: -14, turn: 0 }], [420, 'linear', { yaw: 1, tail: -30 }], [1240, 'easeInOut', { yaw: 0.4, root: [0, -3, 5, 0.97, 1.04], turn: 12, tail: 40, arms: 50, ears: -16, emo: 'powerup_hype' }],
        [1360, 'easeOut', { root: [0, 0.8, -8, 1.08, 0.9], yaw: 0, head: [0, 1, 12], arms: 40, emo: 'dizzy_ko', fx: 'dust_puff' }], [1500, 'easeInOut', { root: [0, 0, 6], head: [0, 0, -9], emo: 'silly_blep' }], [1640, 'easeInOut', { root: [0, 0, -2], head: [0, 0, 5], arms: 10 }],
      ]),
      act('corgi_tilt', 1900, 'aha_hint', [[130, 'overshootPop', { head: [0, -0.6, 19], ears: -14, earR: 8 }], [700, 'linear', { head: [0, -0.6, 19] }], [820, 'overshootPop', { head: [0, -0.6, -20], ears: -14, earL: -6 }], [1420, 'linear', { head: [0, -0.6, -20], emo: 'silly_blep' }]]),
    ],
    reactions: {
      joy: act('corgi_joy', 1000, 'ecstatic_joy', [60, 210, 330, 480, 600, 740].map((t, i) => [t, i % 2 ? 'gravityUp' : 'gravityDown', { root: i % 2 ? [i === 3 ? 3 : -3, -11 + i, i === 3 ? 7 : -7, 0.92, 1.12] as const : [0, 1.2, 0, 1.14, 0.84] as const, arms: i % 2 ? 146 : 50, ears: i % 2 ? -20 : 20, tail: i % 2 ? 40 : -40, head: [0, i % 2 ? -1.4 : 1.8, i % 2 ? 6 : 0] as const, ...(i === 2 ? { fx: 'dust_puff' as const } : {}) }] as const)),
    },
  },
  /* The daydreamer. */
  axolotl: {
    acts: [
      act('axolotl_float', 3200, 'heal_bliss', [
        [700, 'easeInOut', { root: [-1, -5, -5, 0.98, 1.03], arms: 70, ears: -10, footL: [0, 1, 10], footR: [0, 1, -10], fx: 'bubble_float' }], [1400, 'easeInOut', { root: [1.4, -7.5, 6, 1, 1.01], arms: 96, ears: 9, head: [0, 0, -6] }],
        [2100, 'easeInOut', { root: [-0.8, -6, -4, 0.98, 1.03], arms: 74, ears: -9, head: [0, 0, 6], fx: 'bubble_float' }], [2700, 'easeInOut', { root: [0, 0, 0, 1.05, 0.95], arms: 20, ears: 10, head: [0, 1, 0], footL: [], footR: [] }],
      ], 420),
      act('axolotl_blank', 2700, 'neutral', [[500, 'easeInOut', { head: [0, 0, 12], yaw: 0.3 }], [1500, 'linear', { head: [0, 0, 13], ears: 4 }], [1580, 'overshootPop', { head: [0, -1.4, 0], ears: -24, yaw: 0, root: [0, -2, 0, 0.96, 1.06], emo: 'aha_hint' }], [2000, 'linear', { ears: -16 }], [2260, 'easeInOut', { head: [0, 0.4, 9], ears: 4, root: [], emo: 'neutral' }]]),
      act('axolotl_gills', 1800, 'pet_blush', [160, 320, 480, 640, 800, 960, 1120, 1280].map((t, i) => [t, 'easeInOut', { ears: i % 2 ? 20 : -20, head: [0, i % 2 ? 0.8 : -0.6, i % 2 ? 3 : -3] as const, armL: -100, armR: 100, ...(i === 3 ? { fx: 'heart_pop' as const } : {}) }] as const)),
    ],
  },
  /* The bashful elder. */
  cairn_turtle: {
    acts: [
      act('turtle_hide', 3100, 'urgent_sweat', [
        [150, 'snapOut', { head: [0, 15, 0, 0.92, 0.84], armL: -60, armR: 60, root: [0, 0.8, 0, 1.07, 0.92], fx: 'dust_puff' }], [900, 'linear', { head: [0, 15, 0, 0.92, 0.84] }],
        [1300, 'easeInOut', { head: [0, 9, -3, 0.95, 0.92], yaw: -0.8, emo: 'neutral' }], [1750, 'easeInOut', { yaw: 0.8, head: [0, 8, 3, 0.95, 0.92] }], [2200, 'easeInOut', { yaw: 0, head: [0, -1.4, 0], armL: -20, armR: 20, root: [], emo: 'phew_relief' }],
      ], 440),
      act('turtle_nod', 2900, 'sleepy_doze', [[600, 'easeInOut', { head: [0, 2.6, 7] }], [1100, 'easeInOut', { head: [0, 4.6, 10] }], [1600, 'easeIn', { head: [0, 7, 13] }], [1690, 'snapOut', { head: [0, -2, -4], arms: 54, root: [0, -1.4, 0, 0.97, 1.05], emo: 'aha_hint' }], [2100, 'easeInOut', { head: [0, 0, 0], arms: 8, yaw: -0.4, root: [], emo: 'mistake_oops' }], [2400, 'easeInOut', { yaw: 0.3, emo: 'pet_blush' }]], 380),
      act('turtle_wave', 2500, 'pet_blush', [[500, 'easeInOut', { armR: -128, head: [0, 1.6, 9], yaw: -0.3 }], [850, 'easeInOut', { armR: -150 }], [1200, 'easeInOut', { armR: -124 }], [1550, 'easeInOut', { armR: -148 }], [1900, 'easeInOut', { armR: -40, head: [0, 4, 4], yaw: 0 }]], 420),
    ],
  },
  /* The tiny terror. */
  ember_tiger: {
    acts: [
      act('tiger_roar', 2300, 'focused', [
        [300, 'easeInOut', { root: [0, 1.6, 0, 1.1, 0.86], armL: -30, armR: 30, head: [0, 2.4, 0], ears: 14 }],
        [420, 'overshootPop', { root: [0, -3, 0, 0.9, 1.15], arms: 112, head: [0, -2, 0], ears: -18, emo: 'powerup_hype', fx: 'dust_puff' }], ...[480, 540, 600, 660, 720, 780].map((t, i) => [t, 'linear', { root: [i % 2 ? 0.8 : -0.8, -3, 0, 0.91, 1.14] as const, head: [0, -2, i % 2 ? 2.4 : -2.4] as const }] as const),
        [960, 'easeInOut', { root: [0, 0, 0], arms: 20, head: [0, 0, 0], ears: 0, emo: 'neutral' }], [1200, 'easeInOut', { yaw: -0.8, head: [0, 0.8, 0], armL: -90, armR: 90, emo: 'mistake_oops' }], [1560, 'easeInOut', { yaw: 0.8 }], [1840, 'easeInOut', { yaw: 0, emo: 'pet_blush' }],
      ]),
      act('tiger_jab', 1600, 'attack_fierce', [[180, 'easeOut', { root: [-1, 0, -5], armL: -70, armR: 70, ears: -10 }], ...[260, 340, 420, 500, 580, 660].map((t, i) => [t, 'snapOut', { armL: i % 2 ? -70 : -128, armR: i % 2 ? 128 : 70, root: [i % 2 ? 2 : 1, -0.6, i % 2 ? 6 : -4] as const, head: [0, 0, i % 2 ? -5 : 5] as const }] as const), [820, 'overshootPop', { armR: -140, armL: -30, root: [0, -4, 0, 0.95, 1.07], emo: 'victory_proud', fx: 'sparkle_burst' }], [1000, 'gravityDown', { root: [0, 0.6, 0, 1.08, 0.91] }], [1200, 'easeInOut', { root: [], armR: -130 }]]),
      act('tiger_tail', 1900, 'aha_hint', [[160, 'snapOut', { yaw: 0.95, tail: 34, ears: -14 }], [500, 'linear', { yaw: 0.95, tail: -26 }], [820, 'linear', { yaw: 0.95, tail: 30, emo: 'focused' }], [920, 'snapOut', { root: [6, -4, 17, 0.96, 1.06], armR: -72, armL: 40, yaw: 0.8, tail: -40, emo: 'attack_fierce', fx: 'dust_puff', side: 1 }], [1140, 'easeOut', { root: [2, 0.6, 6, 1.08, 0.9], tail: 20 }], [1360, 'easeInOut', { root: [], yaw: 0, armR: 0, armL: 0, emo: 'pet_blush' }]]),
    ],
  },
  /* The diva. */
  plump_pig: {
    acts: [
      act('pig_hairflip', 1900, 'cool_shades', [[240, 'easeInOut', { head: [0, 1.6, -12], yaw: -0.6, armR: 128 }], [420, 'snapOut', { head: [0, -1.8, 15], yaw: 0.6, armR: -112, ears: -26, root: [0, -0.8, 4, 0.98, 1.04], emo: 'confident', fx: 'sparkle_burst', side: 1 }], [900, 'linear', { head: [0, -1.4, 13] }], [1150, 'easeInOut', { head: [0, 0, 7], yaw: -0.1, armR: -60, emo: 'heal_bliss' }], [1450, 'linear', { armR: -50 }]]),
      act('pig_kiss', 1900, 'pet_blush', [[260, 'easeInOut', { armR: 138, head: [0, 0.6, 5], root: [0, 0, -2], emo: 'heal_bliss' }], [520, 'linear', { armR: 138 }], [700, 'overshootPop', { armR: -84, armL: 14, head: [0, -1, -9], root: [0, 0, 5], ears: -14, emo: 'ecstatic_joy', fx: 'heart_pop', side: 1 }], [1300, 'linear', { armR: -78 }]]),
      act('pig_pirouette', 1700, 'confident', [[160, 'easeOut', { root: [0, 1.4, 0, 1.07, 0.9], armL: -60, armR: 60, turn: 0 }], [900, 'easeInOut', { root: [0, -4, 2, 0.92, 1.1], arms: 158, turn: 8, ears: -18, tail: 30, emo: 'heal_bliss', fx: 'sparkle_burst' }], [1020, 'easeOut', { root: [0, 0.8, 0, 1.08, 0.91], arms: 90 }], [1180, 'overshootPop', { root: [0, 0, 4], armR: -96, armL: 34, head: [0, 0, -8], emo: 'confident' }], [1400, 'linear', { armR: -92 }]]),
    ],
  },
  /* The guilty party. */
  bandit_raccoon: {
    acts: [
      act('raccoon_sneak', 2300, 'focused', [[180, 'snapOut', { yaw: -1, head: [0, 1.6, 0], root: [0, 0.8, 0, 1.04, 0.94], ears: 10 }], [560, 'linear', { yaw: -1 }], [680, 'snapOut', { yaw: 1 }], [1060, 'linear', { yaw: 1 }], [1240, 'snapOut', { root: [4, 0.4, 9], armR: -86, yaw: 0.8, emo: 'silly_blep' }], [1360, 'snapOut', { root: [-2, 0.6, -5, 1.05, 0.93], armR: 66, armL: -66, yaw: 0, head: [0, 2, 0], emo: 'sleepy_doze' }], [1700, 'linear', { head: [0, 2, 0] }], [1860, 'easeInOut', { root: [], head: [0, -1, 6], armR: 20, armL: -20, emo: 'confident', fx: 'music_notes', side: -1 }]]),
      act('raccoon_wash', 1900, 'focused', [[180, 'easeInOut', { armL: -72, armR: 72, head: [0, 2.8, 0] }], ...[260, 340, 420, 500, 580, 660, 740, 820, 900, 980].map((t, i) => [t, 'linear', { armL: i % 2 ? -84 : -66, armR: i % 2 ? 66 : 84, head: [i % 2 ? 0.4 : -0.4, 2.8, 0] as const }] as const), [1180, 'overshootPop', { arms: 118, head: [0, -1, 7], ears: -14, emo: 'heal_bliss', fx: 'sparkle_burst' }], [1520, 'linear', { arms: 108 }]]),
      act('raccoon_caught', 1900, 'neutral', [[60, 'snapOut', { arms: 158, ears: -20, root: [0, -3, 0, 0.93, 1.1], emo: 'mistake_oops' }], [200, 'gravityDown', { root: [0, 0, 0, 1.03, 0.97] }], [820, 'linear', { arms: 158 }], [1000, 'easeInOut', { yaw: -0.8 }], [1200, 'easeInOut', { yaw: 0.8, arms: 120 }], [1420, 'easeInOut', { yaw: 0, arms: 20, head: [0, 1, 8], emo: 'cool_shades' }]]),
    ],
  },
  /* The mad inventor. */
  crafty_platypus: {
    acts: [
      act('platypus_eureka', 2300, 'focused', [[300, 'easeInOut', { armR: 126, head: [0, 1, 9], yaw: 0.3 }], [500, 'easeInOut', { armR: 134, head: [0, 1, 11] }], [700, 'easeInOut', { armR: 124 }], [900, 'easeInOut', { armR: 134, yaw: -0.3, head: [0, 1, -8] }], [1060, 'overshootPop', { armR: -170, armL: 40, root: [0, -8, 4, 0.92, 1.12], head: [0, -1.4, 5], yaw: 0, tail: 30, emo: 'aha_hint', fx: 'sparkle_burst', side: 1 }], [1240, 'gravityDown', { root: [0, 0.8, 2, 1.1, 0.89], tail: -14 }], [1420, 'overshootPop', { root: [0, -0.4, 2], armR: -160, emo: 'powerup_hype' }], [1800, 'linear', { armR: -154 }]]),
      act('platypus_boom', 2100, 'focused', [[220, 'easeInOut', { armL: -80, armR: 80, head: [0, 2.6, 0] }], [420, 'easeInOut', { armL: -92, armR: 72 }], [600, 'easeInOut', { armL: -78, armR: 90 }], [680, 'snapOut', { root: [0, -9, 0, 0.88, 1.18], arms: 126, head: [0, -2, 0], tail: 40, emo: 'pain_wince', fx: 'dust_puff' }], [840, 'gravityDown', { root: [0, 1, 0, 1.14, 0.84], arms: 60, tail: -20, emo: 'dizzy_ko' }], [1080, 'easeInOut', { root: [0, 0, 6], head: [0, 0, -9], arms: 30 }], [1320, 'easeInOut', { root: [0, 0, -4], head: [0, 0, 7] }], [1520, 'overshootPop', { root: [], head: [0, -0.6, 0], armR: -130, armL: 0, emo: 'ecstatic_joy' }], [1760, 'linear', { armR: -122 }]]),
      act('platypus_slap', 1400, 'silly_blep', [120, 300, 480, 660, 840, 1020].map((t, i) => [t, i % 2 ? 'gravityDown' : 'easeOut', { tail: i % 2 ? 26 : -34, root: [0, i % 2 ? 0.8 : -1.8, i % 2 ? 3 : -3, i % 2 ? 1.05 : 0.98, i % 2 ? 0.94 : 1.03] as const, arms: i % 2 ? 30 : 64, ...(i === 1 ? { fx: 'dust_puff' as const, side: 1 as const } : {}) }] as const)),
    ],
  },
  /* The unbothered one. */
  chill_capybara: {
    acts: [
      act('capybara_sigh', 3300, 'sleepy_doze', [[800, 'easeInOut', { root: [0, -0.6, 0, 1, 1.05], head: [0, -1.4, -4], emo: 'heal_bliss' }], [1300, 'linear', { head: [0, -1.4, -4] }], [2100, 'easeInOut', { root: [0, 0.8, 0, 1.09, 0.91], head: [0, 2.4, 4], ears: 14, arms: 12 }]], 700),
      act('capybara_nod', 2600, 'cool_shades', [0, 1, 2, 3, 4, 5].map((i) => [200 + i * 340, 'easeInOut', { head: [0, i % 2 ? -0.8 : 2.2, i % 2 ? -3 : 3] as const, root: [0, i % 2 ? 0 : 0.6, i % 2 ? -1.6 : 1.6] as const, armR: i % 2 ? -16 : -4, ...(i === 1 ? { fx: 'music_notes' as const, side: 1 as const } : {}) }] as const)),
      act('capybara_ear', 2400, 'neutral', [[500, 'linear', { earL: 0 }], [560, 'snapOut', { earL: 40 }], [650, 'snapOut', { earL: -24 }], [740, 'easeInOut', { earL: 30 }], [900, 'easeInOut', { earL: 0 }], [1500, 'easeInOut', { face: { gazeX: -0.8 }, yaw: -0.2 }], [2000, 'easeInOut', { face: { gazeX: 0 }, yaw: 0, emo: 'sleepy_doze' }]]),
    ],
    reactions: {
      joy: act('capybara_joy', 1000, 'heal_bliss', [[220, 'easeInOut', { root: [0, -1, 0, 0.98, 1.04], head: [0, -1, 7], armR: -118, ears: -12 }], [420, 'easeInOut', { armR: -132, head: [0, 0.6, 9] }], [640, 'easeInOut', { armR: -116, emo: 'cool_shades' }]]),
      pain: act('capybara_pain', 760, 'neutral', [[16, 'snapOut', { root: [-5, 0.4, -9, 1.07, 0.92], head: [0, 1, -8], ears: 22 }], [110, 'linear', { root: [-4.6, 0.4, -8.4, 1.07, 0.92] }], [340, 'easeInOut', { root: [0.6, 0, 2], head: [0, 0, 3], ears: 0 }], [540, 'easeInOut', { root: [], head: [0, 0.6, 0], emo: 'cool_shades' }]]),
    },
  },
  /* Not a morning person. */
  sleepy_sloth: {
    acts: [
      act('sloth_wave', 4200, 'pet_blush', [[1100, 'easeInOut', { armR: -138, head: [0, 0.6, 8] }], [1800, 'easeInOut', { armR: -118, head: [0, 1, 4] }], [2500, 'easeInOut', { armR: -140, head: [0, 0.6, 9] }], [3100, 'easeInOut', { armR: -112, head: [0, 2.4, 11], emo: 'sleepy_doze' }]], 900),
      act('sloth_drift', 4000, 'sleepy_doze', [[900, 'easeInOut', { root: [0, 0, 7], head: [0, 2, 8] }], [1900, 'easeIn', { root: [1, 0, 19], head: [0, 3.6, 14], armR: -30 }], [2040, 'snapOut', { root: [0, -1.8, -6, 0.95, 1.07], head: [0, -1.6, -8], arms: 76, emo: 'urgent_sweat' }], [2500, 'easeInOut', { root: [0, 0, 0], head: [0, 0, 0], arms: 10, emo: 'neutral' }], [3300, 'easeInOut', { root: [0, 0, 5], head: [0, 2.2, 8], emo: 'sleepy_doze' }]], 600),
      act('sloth_hug', 3300, 'heal_bliss', [[900, 'easeInOut', { arms: 88, head: [0, -0.8, 0] }], [1700, 'easeInOut', { armL: -96, armR: 96, root: [0, 0.4, 0, 0.95, 1.02], head: [0, 2.4, 8], fx: 'heart_pop' }], [2300, 'easeInOut', { root: [0, 0.4, 4, 0.95, 1.02], head: [0, 2.6, -5] }]], 700),
    ],
    reactions: {
      joy: act('sloth_joy', 1500, 'heal_bliss', [[420, 'easeInOut', { arms: 134, root: [0, -1.4, 0, 0.97, 1.05], head: [0, -1, 5] }], [760, 'easeInOut', { arms: 150, root: [0, -1, 3], head: [0, -0.4, -5], emo: 'ecstatic_joy' }], [1060, 'easeInOut', { arms: 120, root: [0, 0, -2], head: [0, 0.4, 5] }]], 380),
    },
  },
  /* The over-caffeinated one. */
  march_hare: {
    acts: [
      act('hare_vibrate', 1500, 'urgent_sweat', [[80, 'easeOut', { root: [0, 1, 0, 1.06, 0.92], armL: -96, armR: 96, ears: 10 }], ...Array.from({ length: 16 }, (_, i) => [120 + i * 45, 'linear', { root: [i % 2 ? 1.1 : -1.1, 0.8 - i * 0.05, 0, 1.05 - i * 0.004, 0.93 + i * 0.006] as const, head: [i % 3 ? 0.7 : -0.7, 0.6, i % 2 ? 3 : -3] as const, ears: i % 2 ? 14 : -10 }] as const), [900, 'gravityUp', { root: [0, -16, 0, 0.88, 1.18], arms: 156, ears: -26, emo: 'powerup_hype', fx: 'sparkle_burst' }], [1080, 'gravityDown', { root: [0, 1.4, 0, 1.18, 0.8], arms: 40, ears: 28, head: [0, 2.4], fx: 'dust_puff' }], [1240, 'overshootPop', { root: [], arms: 8, ears: 0, head: [] }]], 160),
      act('hare_late', 1700, 'neutral', [[90, 'snapOut', { armL: -118, head: [0, 1.8, -7], yaw: -0.5, ears: -12 }], [420, 'linear', { armL: -118 }], [470, 'snapOut', { arms: 140, ears: -30, root: [0, -6, 0, 0.92, 1.12], head: [0, -1, 0], yaw: 0, emo: 'urgent_sweat', fx: 'sweat_launch', side: 1 }], ...[600, 690, 780, 870, 960, 1050, 1140, 1230].map((t, i) => [t, 'easeInOut', { root: [i % 2 ? 4 : -4, i % 2 ? -2.4 : 0, i % 2 ? 9 : -9] as const, arms: i % 2 ? 70 : 30, footL: [0, i % 2 ? -3 : 0, i % 2 ? 22 : 0] as const, footR: [0, i % 2 ? 0 : -3, i % 2 ? 0 : -22] as const, ears: i % 2 ? 16 : -16 }] as const)], 200),
      act('hare_thump', 1200, 'focused', [100, 190, 280, 370, 460, 550, 640, 730, 820].map((t, i) => [t, i % 2 ? 'gravityDown' : 'easeOut', { footR: [0, i % 2 ? 0 : -3.4, i % 2 ? 0 : -30] as const, root: [0, 0, i % 2 ? 1 : 2.4] as const, armL: -52, armR: 52, earR: i % 2 ? -8 : 14, ...(i === 1 ? { fx: 'dust_puff' as const, side: 1 as const } : {}) }] as const)),
    ],
  },
  /* The prankster. */
  monkey: {
    acts: [
      act('monkey_scratch', 1700, 'silly_blep', [[160, 'easeOut', { armR: -168, armL: -56, head: [0, 0.6, 11], root: [0, 0, 5] }], ...[250, 340, 430, 520, 610, 700, 790, 880].map((t, i) => [t, 'linear', { armR: i % 2 ? -172 : -150, armL: i % 2 ? -66 : -48, head: [0, 0.6, i % 2 ? 9 : 13] as const, earR: i % 2 ? 14 : -8 }] as const), [1060, 'gravityUp', { root: [0, -7, -4, 0.94, 1.09], arms: 130, emo: 'ecstatic_joy' }], [1220, 'gravityDown', { root: [0, 0.8, 0, 1.1, 0.88], arms: 50, fx: 'dust_puff' }], [1360, 'easeInOut', { root: [], arms: 10 }]]),
      act('monkey_tease', 1800, 'silly_blep', [[140, 'overshootPop', { arms: 164, head: [0, 0.6, 0], ears: -14, root: [0, -1, 0] }], ...[300, 420, 540, 660, 780, 900, 1020, 1140].map((t, i) => [t, 'easeInOut', { root: [i % 2 ? 2 : -2, -0.6, i % 2 ? 8 : -8] as const, head: [0, 0, i % 2 ? -10 : 10] as const, ears: i % 2 ? 16 : -16, tail: i % 2 ? 24 : -24, arms: i % 2 ? 150 : 166 }] as const), [1300, 'easeInOut', { root: [], head: [0, 1, 0], arms: 30, emo: 'pet_blush' }]]),
      act('monkey_swing', 2100, 'ecstatic_joy', [[140, 'easeOut', { root: [0, 1.6, 0, 1.1, 0.86], arms: 20 }], [340, 'gravityUp', { root: [-6, -13, -16, 0.95, 1.08], armL: 166, armR: -166, tail: 30 }], [640, 'easeInOut', { root: [6, -11, 18, 0.95, 1.08], tail: -34, footL: [0, 0, 20], footR: [0, 0, 20] }], [940, 'easeInOut', { root: [-6, -12, -18, 0.95, 1.08], tail: 34, footL: [0, 0, -20], footR: [0, 0, -20], emo: 'silly_blep' }], [1240, 'easeInOut', { root: [5, -12, 15, 0.95, 1.08], tail: -30, turn: 0 }], [1500, 'gravityDown', { root: [0, 1, 0, 1.15, 0.83], arms: 60, turn: 4, footL: [], footR: [], fx: 'dust_puff' }], [1660, 'overshootPop', { root: [], arms: 96, emo: 'victory_proud' }]]),
    ],
  },
};

const souls = new Map<RigCharacterId, HeroSoul>();
/** Everything that makes a hero themselves: how they move, what they do alone, how they celebrate. */
export function heroSoul(id: RigCharacterId): HeroSoul {
  let soul = souls.get(id);
  if (!soul) { soul = { ...HERO_FEEL[id], ...REPERTOIRE[id] }; souls.set(id, soul); }
  return soul;
}
