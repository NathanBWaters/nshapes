import type { RigCharacterId, RigEmotionId } from '@/rig/types';
import type { Expression, EyeSpot, HeroFace } from './types';

const eye = (x: number, y: number, rx: number, ry = rx): EyeSpot => ({ x, y, rx, ry });
const BROWN = '#8A4B2A';
const BLUSH = '#F0827C';

/**
 * Every number is measured on the painted concept (rig units, 0..100), so the live face lands
 * where the painter put it: the heads are turned a little, and no two eyes are quite level.
 */
export const HERO_FACES: Readonly<Record<RigCharacterId, HeroFace>> = {
  orange_tabby: {
    eyes: [eye(33.4, 41.6, 5.6, 5.1), eye(54.9, 40.2, 5.9, 5.2)], iris: [0.74, 0.74], irisColor: BROWN,
    lid: [0.42, 0.42], lidColor: '#E3A868', slant: 1, gaze: [0.05, 0],
    brows: { kind: 'dab', color: '#B27A48', at: [[34.3, 36.4, -10], [52.2, 35.3, 10]] },
    mouth: { x: 44, y: 47.6, w: 4.6, home: 'cat', open: 0 }, cheeks: [[32.6, 48.8], [57.6, 47.6]], cheekColor: BLUSH, whiskers: true,
  },
  sly_fox: {
    eyes: [eye(42.7, 39.8, 5), eye(65, 41.3, 5.2, 4.9)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.02, 0.04], lidColor: '#DD7A3C', slant: 2, gaze: [-0.2, 0.05],
    brows: { kind: 'dab', color: '#FFF8EC', at: [[46, 31.9, 36], [62.1, 34.1, -20]] },
    mouth: { x: 52.8, y: 47.8, w: 5.8, home: 'cat', open: 0 }, cheeks: [[38.7, 45.6], [68.2, 48.3]], cheekColor: BLUSH,
  },
  panda: {
    eyes: [eye(35.2, 43.5, 4.9), eye(60, 41.8, 5)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0, 0], lidColor: '#55504C', slant: 0, gaze: [0.05, 0],
    mouth: { x: 48.1, y: 49.4, w: 5.6, home: 'open', open: 0.62 }, cheeks: [[29.6, 53], [67.9, 50.9]], cheekColor: BLUSH,
  },
  emperor_penguin: {
    eyes: [eye(37.6, 40, 5.6, 5.8), eye(59.5, 40.2, 5.7, 5.7)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0, 0], lidColor: '#F5EEDD', slant: 0, gaze: [0, 0],
    mouth: { x: 48.2, y: 48.8, w: 6, home: 'none', open: 0 }, cheeks: [[33.4, 47.4], [64, 48.2]], cheekColor: BLUSH, billColor: '#EE8A2C',
  },
  corgi: {
    eyes: [eye(37.8, 39.1, 4.4), eye(59.5, 39, 4.4)], iris: [0.82, 0.82], irisColor: BROWN,
    lid: [0, 0], lidColor: '#EBB777', slant: 0, gaze: [0, 0],
    brows: { kind: 'stroke', color: '#6B4326', at: [[38.2, 30.9, -12], [58.6, 30.7, 12]] },
    mouth: { x: 48.5, y: 47.2, w: 6.4, home: 'open', open: 0.95 }, cheeks: [[34.1, 45.2], [62.9, 45.2]], cheekColor: BLUSH,
  },
  axolotl: {
    eyes: [eye(39.1, 39, 5.1), eye(65.3, 40.5, 5.3)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0, 0], lidColor: '#F6C3CB', slant: 0, gaze: [-0.05, -0.1],
    mouth: { x: 51.8, y: 47.3, w: 8.2, home: 'wavy', open: 0 }, cheeks: [[35.2, 45.8], [67.4, 47.8]], cheekColor: BLUSH,
  },
  cairn_turtle: {
    eyes: [eye(41.6, 41, 4.7), eye(64.4, 42, 4.6)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.16, 0.2], lidColor: '#A9D3A0', slant: -13, gaze: [0, 0.05],
    brows: { kind: 'dab', color: '#5F9676', at: [[44.4, 33.5, -14], [62.4, 34.6, 22]] },
    mouth: { x: 52.6, y: 48, w: 4.6, home: 'smile', open: 0 }, cheeks: [[39.2, 47.6], [66, 48.5]], cheekColor: BLUSH,
  },
  ember_tiger: {
    eyes: [eye(37.6, 41.9, 5.2, 4.8), eye(61, 41.7, 5.2, 4.8)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.03, 0.03], lidColor: '#FBF0DC', slant: 7, gaze: [0.05, 0],
    brows: { kind: 'stroke', color: '#3E2415', at: [[39.6, 35, 30], [58.2, 34.9, -30]] },
    mouth: { x: 49.3, y: 50, w: 6, home: 'cat', open: 0 }, cheeks: [[35.2, 48.3], [63.8, 47.8]], cheekColor: BLUSH, teeth: 'fang',
  },
  plump_pig: {
    eyes: [eye(38.6, 35.1, 5.3), eye(62.8, 35.3, 5.3)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.02, 0.02], lidColor: '#F5BDBF', slant: 0, gaze: [0, 0],
    mouth: { x: 50.8, y: 45.8, w: 8.4, home: 'smile', open: 0 }, cheeks: [[33.9, 41.6], [68, 42.4]], cheekColor: BLUSH, lashes: true,
  },
  bandit_raccoon: {
    eyes: [eye(38.8, 39.7, 4.9, 4.3), eye(61.2, 40.4, 4.9, 4.3)], iris: [0.78, 0.78], irisColor: BROWN,
    lid: [0.12, 0.12], lidColor: '#4C4744', slant: 0, gaze: [-0.75, 0],
    brows: { kind: 'dab', color: '#FFF8EC', at: [[42.6, 32, 24], [58.4, 32.4, -22]] },
    mouth: { x: 49.9, y: 48, w: 5, home: 'cat', open: 0 }, cheeks: [[36.1, 46.1], [63.6, 47.2]], cheekColor: BLUSH,
  },
  crafty_platypus: {
    eyes: [eye(42.4, 39.9, 5.6), eye(66, 40.8, 5.4)], iris: [0.68, 0.32], irisColor: '#B0622F',
    lid: [0, 0], lidColor: '#8FA6B8', slant: 0, gaze: [0.1, 0],
    brows: { kind: 'stroke', color: '#2F2620', at: [[41, 31.2, -8], [65.4, 31.8, 10]] },
    mouth: { x: 53.6, y: 53.4, w: 6.4, home: 'open', open: 0.5 }, cheeks: [[36.7, 46.2], [70, 47.6]], cheekColor: BLUSH, billColor: '#8E776B',
  },
  chill_capybara: {
    eyes: [eye(40.3, 37.6, 4.9, 4.5), eye(67.2, 38.9, 4.9, 4.5)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.36, 0.34], lidColor: '#C98A52', slant: -4, gaze: [-0.1, 0],
    mouth: { x: 53.1, y: 49.8, w: 6.8, home: 'cat', open: 0 }, cheeks: [[38.3, 44.4], [67.3, 46.1]], cheekColor: '#E8705F',
  },
  sleepy_sloth: {
    eyes: [eye(43.2, 38.6, 4.8, 4.5), eye(65.8, 41, 4.8, 4.5)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0.42, 0.44], lidColor: '#8B7058', slant: -8, gaze: [-0.05, 0.05],
    mouth: { x: 54, y: 48.2, w: 6.8, home: 'wavy', open: 0 }, cheeks: [[39.3, 45.4], [67.5, 48.4]], cheekColor: BLUSH,
  },
  march_hare: {
    eyes: [eye(36.1, 37.8, 5.8), eye(59.5, 37.8, 5.9)], iris: [0.66, 0.66], irisColor: BROWN,
    lid: [0, 0], lidColor: '#EDB777', slant: 0, gaze: [0.05, 0],
    brows: { kind: 'dab', color: '#FFF8EC', at: [[38.6, 28.4, 6], [56.6, 28.4, -6]] },
    mouth: { x: 47.4, y: 46.8, w: 9.4, home: 'big', open: 0.95 }, cheeks: [[31.4, 45.2], [64.6, 45.2]], cheekColor: BLUSH, teeth: 'buck',
  },
  monkey: {
    eyes: [eye(39.4, 40.1, 5.1), eye(62, 40.2, 5.3)], iris: [0.8, 0.8], irisColor: BROWN,
    lid: [0, 0.03], lidColor: '#F3CFA4', slant: 0, gaze: [-0.05, 0],
    brows: { kind: 'stroke', color: '#4A2A18', at: [[39.8, 31.8, -6], [58.8, 33.9, -24]] },
    mouth: { x: 52.4, y: 48.8, w: 6.2, home: 'smirk', open: 0.5 }, cheeks: [[35, 47.1], [66.6, 47.1]], cheekColor: BLUSH,
  },
};

const ex = (e: Partial<Expression>): Expression => ({
  eye: 'open', lid: 0, low: 0, slant: 0, pupil: 1, browLift: 0, mouth: 'home', open: 0, cheek: 1, ...e,
});

/** One face per game emotion. A hero's own lids, brows and mouth are added on top. */
export const EXPRESSIONS: Readonly<Record<RigEmotionId, Expression>> = {
  neutral: ex({}),
  confident: ex({ lid: 0.16, low: 0.12, slant: 4, mouth: 'smirk', browLift: 0.6, open: 0.25 }),
  focused: ex({ lid: 0.1, slant: 8, pupil: 0.92, mouth: 'flat', browLift: -0.6 }),
  fired_up: ex({ slant: 13, pupil: 1.05, spark: 'star', mouth: 'big', open: 0.8, browLift: -0.8, cheek: 1.15 }),
  urgent_sweat: ex({ slant: -12, pupil: 0.62, mouth: 'wobble', browLift: 1.8, cheek: 0.7 }),
  attack_fierce: ex({ slant: 17, pupil: 0.9, mouth: 'big', open: 0.95, browLift: -1.2 }),
  counter_parry: ex({ slant: 14, spark: 'star', mouth: 'smirk', open: 0.7, browLift: -0.6 }),
  shield_block: ex({ eye: 'wince', slant: 10, mouth: 'grit', browLift: -1 }),
  mistake_oops: ex({ slant: -12, pupil: 0.72, mouth: 'wobble', browLift: 2, cheek: 1.4 }),
  phew_relief: ex({ eye: 'shut', slant: -6, mouth: 'o', open: 0.35, browLift: 1 }),
  pain_wince: ex({ eye: 'wince', slant: -8, mouth: 'grit', browLift: -0.6, cheek: 1.1, tear: true }),
  battered_grit: ex({ lid: 0.18, slant: 12, mouth: 'grit', browLift: -0.7 }),
  dizzy_ko: ex({ eye: 'dizzy', mouth: 'blep', browLift: 1.4, open: 0.3 }),
  heal_bliss: ex({ eye: 'happy', mouth: 'smile', cheek: 1.5, browLift: 1 }),
  powerup_hype: ex({ pupil: 1.12, spark: 'star', mouth: 'big', open: 1, browLift: 1.8, cheek: 1.25 }),
  aha_hint: ex({ pupil: 1.06, spark: 'star', mouth: 'o', open: 0.55, browLift: 2.2 }),
  pet_blush: ex({ eye: 'happy', mouth: 'cat', cheek: 1.8, browLift: 0.8 }),
  ecstatic_joy: ex({ eye: 'happy', mouth: 'big', open: 1, cheek: 1.5, browLift: 1.4 }),
  victory_proud: ex({ low: 0.14, pupil: 1.1, spark: 'star', mouth: 'big', open: 0.9, browLift: 1.2, cheek: 1.4 }),
  defeat_slump: ex({ lid: 0.2, slant: -17, pupil: 1.12, mouth: 'frown', browLift: 1.4, cheek: 0.8, tear: true }),
  sleepy_doze: ex({ eye: 'shut', mouth: 'o', open: 0.22, browLift: 0.6 }),
  cool_shades: ex({ lid: 0.24, slant: 3, mouth: 'smirk', open: 0.2, browLift: 0.7 }),
  silly_blep: ex({ pupil: 1.1, mouth: 'blep', open: 0.5, browLift: 1.4, cheek: 1.3 }),
};
