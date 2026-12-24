import type { ImageSourcePropType, ViewStyle } from 'react-native';
import type { CosmeticSlot, RigEmotionId } from '@/rig/types';
import { type ITEM_ART } from './itemArt.generated';
import { ITEM, FACE, BONE, clamp } from './pose';

/**
 * Living items: clothes painted in loose pieces, each with a small life of its own.
 * A piece can move by itself all the time (`move`), and answer whatever the hero just did (`kick`).
 */
export interface ItemPiece { src: ImageSourcePropType; w: number; h: number; rim?: ImageSourcePropType; rimPad?: number; }
export type ItemArtTable = Readonly<Record<string, Readonly<Record<string, ItemPiece>>>>;
export type LivingItemId = keyof typeof ITEM_ART;

/** Every move is [size, times a second, head start 0..1]. Sizes are rig units, or degrees where it turns. */
export type MoveKind = 'sway' | 'bob' | 'swim' | 'orbit' | 'rise' | 'fall' | 'flicker' | 'look' | 'blink' | 'jiggle' | 'spin';
/** Every kick is a size; what it does with it is in `pieceStyle`. */
export type KickKind = 'hop' | 'flip' | 'pop' | 'show' | 'grow' | 'shake' | 'out' | 'stretch' | 'whirl';

export interface LivingLayer {
  art: string;
  /** Centre of the piece, measured from where the item is worn. */
  at: readonly [number, number];
  /** Behind the head (hats) or the body (outfits). */
  behind?: boolean;
  /** Rides on another part of the hero: a clasp under the chin, a sleeve on an arm. */
  on?: 'collar' | 'sleeveL' | 'sleeveR';
  flip?: boolean;
  turn?: number;
  /** Point it turns and grows about, as shares of the piece: [0.5, 1] is the middle of its foot. */
  pin?: readonly [number, number];
  move?: readonly [MoveKind, number, number, number?];
  kick?: readonly [KickKind, number];
  /** Shown only when the hero is in good spirits, or only when not. */
  when?: 'glad' | 'glum';
  /** Draw only what lies below this share of the piece, so the rest can sit behind the body. */
  from?: number;
}

const TOP = [0.5, 0] as const, FOOT = [0.5, 1] as const, MID = [0.5, 0.5] as const;
const pair = (l: LivingLayer): LivingLayer[] => [{ ...l, at: [-l.at[0], l.at[1]] }, { ...l, flip: !l.flip, turn: -(l.turn ?? 0) }];

export const LIVING: Readonly<Record<LivingItemId, { slot: CosmeticSlot; hidesEyes?: boolean; /** Bigger or smaller than its pattern. */ size?: number; /** A tidier arrangement for its store picture. */ thumb?: readonly LivingLayer[]; layers: readonly LivingLayer[] }>> = {
  /* hats: measured from the top of the head */
  goldfish_bowl: { slot: 'hat', size: 1.3, layers: [
    { art: 'bowl', at: [0, -9.6] },
    { art: 'bubble', at: [-5, -9], move: ['rise', 7, 0.42] }, { art: 'bubble', at: [4, -8], move: ['rise', 8, 0.3, 0.5] },
    { art: 'fish', at: [0, -9.4], move: ['swim', 5, 0.17], kick: ['flip', 21] },
  ] },
  snail_express: { slot: 'hat', size: 1.08, layers: [
    { art: 'snail', at: [0, -4], behind: true, move: ['orbit', 21, 0.055] },
    { art: 'hat', at: [0, -5] },
    { art: 'snail', at: [0, -4], move: ['orbit', 21, 0.055], kick: ['hop', 5] },
  ] },
  teapot_hat: { slot: 'hat', size: 1.2, layers: [
    { art: 'pot', at: [0, -7.6], pin: FOOT, kick: ['shake', 5] },
    { art: 'steam', at: [-17, -17], move: ['rise', 9, 0.34] }, { art: 'steam', at: [-16, -16], flip: true, move: ['rise', 10, 0.34, 0.5] },
    { art: 'lid', at: [-0.4, -20], move: ['bob', 0.5, 1.6], kick: ['flip', 15] },
  ] },
  rain_cloud: { slot: 'hat', size: 1.3, layers: [
    { art: 'rainbow', at: [0, -22], behind: true, when: 'glad', pin: FOOT },
    ...[-10, -3.4, 3.6, 10.4].map((x, i): LivingLayer => ({ art: 'drop', at: [x, -10], when: 'glum', move: ['fall', 12, 0.85, (i * 0.37) % 1] })),
    { art: 'cloud', at: [0, -17], move: ['bob', 1.1, 0.24], kick: ['shake', 7] },
  ] },
  pancake_stack: { slot: 'hat', size: 1.2, layers: [
    { art: 'stack', at: [0, -9], pin: FOOT, move: ['jiggle', 0.5, 0] },
    { art: 'top', at: [0, -21.5], move: ['jiggle', 1, 0], kick: ['flip', 20] },
  ] },
  cactus_pal: { slot: 'hat', size: 1.2, layers: [
    { art: 'cactus', at: [0, -9.6], pin: FOOT, move: ['sway', 3, 0.3], kick: ['stretch', 0.12] },
    { art: 'flower', at: [4, -20.5], move: ['sway', 6, 0.3, 0.1], kick: ['grow', 1.5] },
  ] },
  broody_nest: { slot: 'hat', size: 1.25, layers: [
    { art: 'chick', at: [5, -20], behind: true, pin: FOOT, kick: ['pop', 17] },
    { art: 'nest', at: [0, -6.4] },
    { art: 'egg', at: [-6, -13.6], pin: FOOT, turn: -8, move: ['sway', 5, 0.7], kick: ['hop', 5] },
  ] },
  birthday_cake: { slot: 'hat', size: 1.25, layers: [
    { art: 'cake', at: [0, -9], pin: FOOT, move: ['jiggle', 0.4, 0] },
    ...[[-5.6, -21.8], [-0.1, -22.9], [5.2, -21.5]].map((at, i): LivingLayer => ({ art: 'flame', at: at as [number, number], pin: FOOT, move: ['flicker', 0.24, 3.1, i * 0.31], kick: ['out', 1] })),
  ] },
  /* eyewear: measured from between the eyes, which are 10 either side */
  googly_goggles: { slot: 'eyewear', hidesEyes: true, layers: [
    { art: 'eye', at: [-10, 0] }, { art: 'eye', at: [10, 0] },
    { art: 'pupil', at: [-10, 0.6], move: ['look', 3.6, 0] }, { art: 'pupil', at: [10, 0.6], move: ['look', 3.9, 0, 0.5] },
  ] },
  egg_shades: { slot: 'eyewear', hidesEyes: true, layers: [
    { art: 'white', at: [-10, 0] }, { art: 'white', at: [10, 0], turn: 140 },
    { art: 'yolk', at: [-10, 0.4], move: ['look', 1.5, 0], kick: ['stretch', 0.3] }, { art: 'yolk', at: [10, 0.4], move: ['look', 1.6, 0, 0.5], kick: ['stretch', 0.3] },
  ] },
  total_disguise: { slot: 'eyewear', layers: [
    { art: 'tache', at: [0, 14.6], pin: TOP, move: ['sway', 3, 0.5], kick: ['shake', 14] },
    { art: 'glasses', at: [0, 4.8] },
    ...pair({ art: 'brow', at: [10, -9.4], move: ['bob', 0.5, 0.4], kick: ['hop', 5], turn: 4 }),
  ] },
  /* neck: measured from under the chin */
  okayest_medal: { slot: 'neck', size: 1.25, layers: [{ art: 'medal', at: [0, 11], pin: TOP, move: ['sway', 5, 0.42], kick: ['shake', 12] }] },
  spaghetti_scarf: { slot: 'neck', layers: [
    { art: 'meatball', at: [-9, 15], pin: TOP, move: ['sway', 10, 0.55], kick: ['hop', 9] },
    { art: 'scarf', at: [0, 8] },
  ] },
  ferret_scarf: { slot: 'neck', layers: [
    { art: 'tail', at: [24, 11], pin: TOP, move: ['sway', 12, 0.36], kick: ['shake', 16] },
    { art: 'ferret', at: [0, 3.4], move: ['bob', 0.5, 0.3] },
  ] },
  /* outfits: measured from the middle of the tummy */
  box_robot: { slot: 'outfit', size: 1.22, layers: [
    { art: 'box', at: [0, 0.4] },
    { art: 'light', at: [-13.5, 13], move: ['blink', 1, 0.8], kick: ['shake', 20] },
    { art: 'needle', at: [4.7, -1.6], pin: FOOT, move: ['sway', 38, 0.45], kick: ['shake', 90] },
  ] },
  avocado_suit: { slot: 'outfit', size: 1.12, layers: [
    { art: 'avocado', at: [0, -5.6] },
    { art: 'pit', at: [2.2, 3.2], move: ['jiggle', 1.4, 0], kick: ['flip', 9] },
  ] },
  duck_floatie: { slot: 'outfit', layers: [
    { art: 'ring', at: [0, 5], behind: true }, { art: 'ring', at: [0, 5], from: 0.42 },
    { art: 'head', at: [-19, -3], pin: FOOT, move: ['sway', 4, 0.4], kick: ['shake', 13] },
  ] },
  /* back: measured from between the shoulders */
  toaster_jets: { slot: 'cape', layers: [
    ...pair({ art: 'flame', at: [40, 21], pin: TOP, move: ['flicker', 0.26, 4.2] }),
    { art: 'toast', at: [-40.4, -6], kick: ['flip', 25] }, { art: 'toast', at: [40.4, -6], flip: true, kick: ['flip', 31] },
    ...pair({ art: 'toaster', at: [40, 6] }),
  ], thumb: [
    { art: 'flame', at: [0, 15], pin: TOP }, { art: 'toast', at: [0, -13], turn: 12 }, { art: 'toaster', at: [0, 0] },
  ] },
  balloon_bunch: { slot: 'cape', layers: [
    { art: 'blue', at: [-24, -36], pin: FOOT, move: ['sway', 4, 0.21, 0.4], kick: ['shake', 10] },
    { art: 'red', at: [-38, -19], pin: FOOT, turn: -8, move: ['sway', 5, 0.26], kick: ['shake', 12] },
    { art: 'yellow', at: [37, -23], pin: FOOT, turn: 7, move: ['sway', 5, 0.23, 0.7], kick: ['shake', 12] },
  ], thumb: [
    { art: 'red', at: [-10, 2], turn: -14 }, { art: 'blue', at: [10, 1], turn: 14 }, { art: 'yellow', at: [0, -3] },
  ] },
  stowaway_pack: { slot: 'cape', layers: [
    { art: 'hamster', at: [38, -24], pin: FOOT, kick: ['pop', 20] },
    { art: 'pack', at: [25, 4] },
  ] },
  /* in the hand */
  banana_phone: { slot: 'prop', size: 1.35, layers: [
    { art: 'ring', at: [15, -13], pin: MID, kick: ['show', 1] },
    { art: 'banana', at: [5.5, -8], turn: 12, kick: ['shake', 14] },
  ] },
  gerald_rock: { slot: 'prop', size: 1.3, layers: [
    { art: 'rock', at: [5, -5], kick: ['hop', 4] },
    { art: 'pupil', at: [1.5, -6.6], move: ['look', 0.9, 0], kick: ['hop', 4] }, { art: 'pupil', at: [8.4, -6.6], move: ['look', 1, 0, 0.5], kick: ['hop', 4] },
  ] },
  angry_goose: { slot: 'prop', layers: [
    { art: 'honk', at: [26, -25], pin: MID, kick: ['show', 1] },
    { art: 'body', at: [8, 0] },
    { art: 'neck', at: [12, -15.4], pin: FOOT, move: ['sway', 5, 0.4], kick: ['stretch', 0.2] },
  ] },
  extra_boba: { slot: 'prop', size: 1.25, layers: [
    { art: 'pearl', at: [5, -21], kick: ['flip', 11] },
    { art: 'cup', at: [3, -9.5], pin: FOOT, kick: ['shake', 8] },
    { art: 'pearl', at: [0.6, -4], move: ['rise', 9, 0.36] }, { art: 'pearl', at: [5, -4], move: ['rise', 8, 0.29, 0.45] },
  ] },
};

const GLAD = new Set<RigEmotionId>(['fired_up', 'counter_parry', 'phew_relief', 'heal_bliss', 'powerup_hype', 'pet_blush', 'ecstatic_joy', 'victory_proud', 'aha_hint', 'silly_blep', 'cool_shades']);
export const isGlad = (e: RigEmotionId): boolean => GLAD.has(e);

/** Seconds since the last kick when there has not been one. */
export const NO_KICK = 99;
const wave = (t: number, hz: number, start: number): number => { 'worklet'; return Math.sin((t * hz + start) * 6.2832); };

/** Where one piece is right now. The same sum draws it live and standing still. */
export function pieceStyle(p: readonly number[], l: LivingLayer, w: number, h: number, unit: number): ViewStyle {
  'worklet';
  const t = p[ITEM.time], k = p[ITEM.kick], glad = p[ITEM.glad];
  let x = 0, y = 0, r = l.turn ?? 0, sx = l.flip ? -1 : 1, sy = 1, o = 1;
  if (l.move) {
    const kind = l.move[0], n = l.move[1], hz = l.move[2], start = l.move[3] ?? 0, a = wave(t, hz, start);
    if (kind === 'sway') r += a * n;
    else if (kind === 'bob') y += a * n;
    else if (kind === 'swim') { x += a * n; y += wave(t, hz * 2.3, 0) * 0.8; sx *= clamp(Math.cos((t * hz + start) * 6.2832) * 5, -1, 1); }
    else if (kind === 'orbit') {
      const c = Math.cos((t * hz + start) * 6.2832);
      x += c * n; y += a * n * 0.17; sx *= clamp(-a * 5, -1, 1) * (0.86 + a * 0.14); sy *= 0.86 + a * 0.14;
      o = l.behind ? (a < 0 ? 1 : 0) : (a < 0 ? 0 : 1);
    } else if (kind === 'rise' || kind === 'fall') {
      const u = (((t * hz + start) % 1) + 1) % 1;
      y += (kind === 'rise' ? -u : u * u) * n; o = kind === 'rise' ? Math.sin(u * 3.1416) : Math.min(1, (1 - u) * 4); if (kind === 'rise') x += wave(u, 1.4, start) * 0.9;
    } else if (kind === 'flicker') { const f = a * 0.6 + wave(t, hz * 1.73, start + 0.2) * 0.4; sy *= 1 + f * n; sx *= 1 - f * n * 0.4; r += f * 5; }
    else if (kind === 'spin') {
      // Seen from the side, a turning blade gets shorter and longer. A kick adds whole turns, so it ends where it began.
      const turns = l.kick && l.kick[0] === 'whirl' && k >= 0 && k < 4 ? l.kick[1] * (1 - Math.pow(1 - k / 4, 3)) : 0, c = Math.cos((t * hz + turns) * 6.2832);
      sx *= c < 0 ? Math.min(-0.12, c) : Math.max(0.12, c);
    } else if (kind === 'blink') o = a > -0.2 ? 1 : 0.35;
    else {
      const slide = clamp(p[BONE.hat + 2] * (0.13 + start * 0.05), -1, 1);
      if (kind === 'look') { x += clamp(p[FACE.gazeX] * 0.62 - slide, -1, 1) * n; y += clamp(0.5 + p[FACE.gazeY] * 0.5 + p[BONE.hat + 1] * 0.3, -1, 1) * n; }
      else { x -= slide * 2.4 * n; y += clamp(p[BONE.hat + 1] * 0.35, -2, 0.4) * n; r += slide * 5 * n; }
    }
  }
  if (l.kick) {
    const kind = l.kick[0], n = l.kick[1];
    if (kind === 'pop') {
      const up = k < 0 ? 0 : k < 0.26 ? 1.12 * Math.sin((k / 0.26) * 1.75) : k < 1.7 ? 1 : k < 1.95 ? 1 - (k - 1.7) / 0.25 : 0;
      y += (1 - up) * n; if (up > 0.9) r += Math.sin(k * 11) * 4;
      if (up <= 0.02) o = 0;
    } else if (kind === 'show') {
      const on = k < 0 || k > 1.05 ? 0 : k < 0.1 ? k / 0.1 : k > 0.9 ? (1.05 - k) / 0.15 : 1, s = 0.6 + 0.4 * on + Math.max(0, Math.sin(k * 19)) * 0.16;
      o = on; sx *= s * n; sy *= s * n;
    } else if (kind === 'grow') {
      const on = k < 0 ? 0 : k < 0.3 ? 1.14 * Math.sin((k / 0.3) * 1.75) : k < 2 ? 1 : Math.max(0, 1 - (k - 2) / 0.5), s = 0.62 + (n - 0.62) * on;
      sx *= s; sy *= s; r += on * 24;
    } else if (k >= 0 && k < 2.2) {
      if (kind === 'hop' || kind === 'flip') {
        const long = 0.42 + n * 0.014, u = Math.min(1, k / long), land = k > long && k < long + 0.18 ? Math.sin(((k - long) / 0.18) * 3.1416) : 0;
        y -= 4 * u * (1 - u) * n; if (kind === 'flip' && u < 1) r += u * 360 * (l.flip ? -1 : 1);
        sy *= 1 - land * 0.16; sx *= 1 + land * 0.12;
      } else if (kind === 'shake') r += Math.sin(k * 34) * n * Math.exp(-k * 3.4);
      else if (kind === 'out') o *= k < 0.12 || k > 1.5 ? 1 : k > 1.3 ? (k - 1.3) / 0.2 : 0;
      else if (kind === 'stretch') { const s = Math.sin(k * 17) * Math.exp(-k * 3.2) * n; sy *= 1 + s; sx *= 1 - s * 0.6; }
    }
  }
  if (l.when === 'glad') { o *= glad; sx *= 0.6 + 0.4 * glad; sy *= 0.6 + 0.4 * glad; } else if (l.when === 'glum') o *= 1 - glad;
  const pin = l.pin, px = pin ? (pin[0] - 0.5) * w * unit : 0, py = pin ? (pin[1] - 0.5) * h * unit : 0;
  return { opacity: o, transform: [{ translateX: x * unit + px }, { translateY: y * unit + py }, { rotate: `${r}deg` }, { scaleX: sx }, { scaleY: sy }, { translateX: -px }, { translateY: -py }] };
}
