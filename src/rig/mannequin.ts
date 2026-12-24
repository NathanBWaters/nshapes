import { STORYBOOK_INK } from '@/theme/storybookArtTokens';
import {
  CHARACTER_NAME_TO_RIG_ID, RIG_CHARACTER_IDS, type BonePivotMap, type CharacterAppearanceDef, type CharacterSockets,
  type EmoteEasingName, type MouthSocket, type NeckSocket, type RigBoneName, type RigCharacterId, type RigCharacterName,
  type TorsoSocket,
} from './types';

/* -------------------------------------------------------------------------- */
/* Warm Mashimaro / Mochi Storybook Art Tokens & Unified 100x100 Mannequin    */
/* -------------------------------------------------------------------------- */

export const MOCHI_INK = STORYBOOK_INK;
export const MOCHI_BLUSH = '#E68F88';
export const MOCHI_HIGHLIGHT = '#FFFBF2';
export const MOCHI_GROUND_SHADOW = '#C4AD8E';
export const MOCHI_STROKE = { outer: 2.1, limb: 1.85, inner: 1.2, delicate: 1.0 } as const;

export const MANNEQUIN = {
  viewBoxSize: 100,
  groundY: 91.5,
  ink: MOCHI_INK,
  blush: MOCHI_BLUSH,
  stroke: MOCHI_STROKE,
  headCanonical: { centerX: 50, centerY: 41, crownY: 21.5, width: 52, height: 35.5 },
  plumpEnvelope: { headWidthMin: 50, headWidthMax: 60, neckWidth: 38, torsoWidthMin: 40, torsoWidthMax: 62, torsoY: 72.5, torsoHeight: 32 },
  headTolerance: { centerXMin: 48, centerXMax: 52, eyeYMin: 39.5, eyeYMax: 44.5, eyeSpanMin: 17, eyeSpanMax: 28, crownYMin: 18.5, crownYMax: 24.5, bandWidthMin: 28, bandWidthMax: 42 },
  hatReferenceWidth: 32,
  neckReference: { x: 50, y: 57.5, width: 32 } as Readonly<NeckSocket>,
  torsoReference: { x: 50, y: 71.5, width: 44, height: 31 } as Readonly<TorsoSocket>,
  bones: {
    hips: { x: 50, y: 90.5 }, torso: { x: 50, y: 79 }, head: { x: 50, y: 56 },
    earBack: { x: 33, y: 28 }, earFront: { x: 67, y: 28 },
    armBack: { x: 28, y: 63 }, forearmBack: { x: 25, y: 74 },
    armFront: { x: 72, y: 63 }, forearmFront: { x: 75, y: 74 },
    legBack: { x: 38, y: 86 }, legFront: { x: 62, y: 86 }, tail: { x: 72, y: 79 },
  } as Readonly<BonePivotMap>,
  defaultSockets: {
    eyes: { x: 50, y: 42, eyeSpan: 22, templeX: 24, rightTempleX: 76, angle: 0, eyeRadius: 4.5 },
    hat: { x: 50, y: 21.5, bandWidth: 36, angle: 0, earMode: 'between' },
    neck: { x: 50, y: 57.5, width: 38 },
    torso: { x: 50, y: 72.5, width: 56, height: 32 },
    handR: { x: 80, y: 72, angle: 12 },
    back: { x: 50, y: 58 },
    mouth: { x: 50, y: 47.5, scale: 1, kind: 'mammal' },
  } as Readonly<CharacterSockets>,
} as const;

export const ALL_RIG_BONES: readonly RigBoneName[] = [
  'hips', 'torso', 'head', 'armBack', 'forearmBack', 'armFront', 'forearmFront',
  'legBack', 'legFront', 'tail', 'earBack', 'earFront', 'hatBounce', 'capeSway', 'neckSway', 'prop',
];

/* -------------------------------------------------------------------------- */
/* Character ID / Name Resolution & Legacy Migration                          */
/* -------------------------------------------------------------------------- */

const CHAR_ALIAS_GROUPS: readonly (readonly [RigCharacterId, readonly string[]])[] = [
  ['orange_tabby', ['orange tabby', 'tabby']],
  ['sly_fox', ['sly fox', 'fox']],
  ['panda', ['panda', 'badger']],
  ['emperor_penguin', ['emperor penguin', 'penguin']],
  ['corgi', ['corgi']],
  ['axolotl', ['axolotl', 'pelican']],
  ['cairn_turtle', ['cairn turtle', 'turtle', 'cairn']],
  ['ember_tiger', ['ember tiger', 'tiger', 'cinder drake', 'drake']],
  ['plump_pig', ['plump pig', 'pig', 'prism frog', 'frog']],
  ['bandit_raccoon', ['bandit raccoon', 'raccoon']],
  ['crafty_platypus', ['crafty platypus', 'platypus', 'mimic octopus', 'octopus']],
  ['chill_capybara', ['chill capybara', 'capybara', 'storm jellyfish', 'jellyfish']],
  ['sleepy_sloth', ['sleepy sloth', 'sloth', 'snap viper', 'viper']],
  ['march_hare', ['march hare', 'hare']],
  ['monkey', ['monkey', 'canopy monkey', 'cheeky monkey']],
];

const NORMALIZED_CHAR_LOOKUP: Record<string, RigCharacterId> = (() => {
  const map: Record<string, RigCharacterId> = {};
  for (const [id, aliases] of CHAR_ALIAS_GROUPS) {
    for (const raw of aliases) {
      map[raw] = id;
      if (raw.includes(' ')) {
        map[raw.replace(/ /g, '_')] = id;
        map[raw.replace(/ /g, '-')] = id;
        map[raw.replace(/ /g, '')] = id;
      }
    }
  }
  return map;
})();

export function resolveRigCharacterId(input?: RigCharacterName | RigCharacterId | string | null): RigCharacterId | null {
  if (!input) return null;
  const direct = (CHARACTER_NAME_TO_RIG_ID as Record<string, RigCharacterId | undefined>)[input];
  return direct ?? NORMALIZED_CHAR_LOOKUP[input.trim().toLowerCase()] ?? null;
}

export function resolveMouthSocket(sockets: CharacterSockets): Required<MouthSocket> {
  const m = sockets.mouth;
  return { x: m?.x ?? sockets.eyes.x, y: m?.y ?? sockets.eyes.y + 5.5, scale: m?.scale ?? 1, kind: m?.kind ?? 'mammal' };
}

/* -------------------------------------------------------------------------- */
/* Parametric Cosmetic Fit Helpers (Front-Facing Mochi Mannequin)             */
/* -------------------------------------------------------------------------- */

function clamp(v: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, v));
}

/* -------------------------------------------------------------------------- */
/* Deterministic Emote Keyframe Sampler (Disney Easing Curves)                */
/* -------------------------------------------------------------------------- */

export function evaluateEmoteEasing(t: number, easing: EmoteEasingName = 'easeInOut'): number {
  'worklet';
  const u = clamp(t, 0, 1);
  switch (easing) {
    case 'linear': return u;
    case 'easeOut': { const inv = 1 - u; return 1 - inv * inv * inv; }
    case 'easeIn': return u * u * u;
    case 'pop': { const c1 = 1.70158, d = u - 1; return 1 + (c1 + 1) * d * d * d + c1 * d * d; }
    case 'anticipate': { const c1 = 1.70158; return (c1 + 1) * u * u * u - c1 * u * u; }
    case 'snapBack': {
      const c2 = 1.70158 * 1.525;
      return u < 0.5
        ? (Math.pow(2 * u, 2) * ((c2 + 1) * 2 * u - c2)) / 2
        : (Math.pow(2 * u - 2, 2) * ((c2 + 1) * (u * 2 - 2) + c2) + 2) / 2;
    }
    case 'snap': return u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
    case 'bounceOut': {
      const n1 = 7.5625, d1 = 2.75;
      if (u < 1 / d1) return n1 * u * u;
      if (u < 2 / d1) { const k = u - 1.5 / d1; return n1 * k * k + 0.75; }
      if (u < 2.5 / d1) { const k = u - 2.25 / d1; return n1 * k * k + 0.9375; }
      const k = u - 2.625 / d1; return n1 * k * k + 0.984375;
    }
    case 'arcHold': return 1 - Math.pow(1 - u, 3.2);
    case 'gravityUp': { const inv = 1 - u; return 1 - inv * inv; }
    case 'gravityDown': return u * u;
    case 'snapOut': return u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(2, -12 * u);
    case 'overshootPop': { const c1 = 2.1, d = u - 1; return 1 + (c1 + 1) * d * d * d + c1 * d * d; }
    case 'stepHold': {
      if (u < 0.82) return (u / 0.82) * 0.08;
      const inv = 1 - (u - 0.82) / 0.18;
      return 0.08 + 0.92 * (1 - inv * inv * inv);
    }
    case 'easeInOut':
    default:
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
}

/* -------------------------------------------------------------------------- */
/* Socket & Unified Head-Alignment Invariant Validator                        */
/* -------------------------------------------------------------------------- */

export interface SocketValidationResult { valid: boolean; errors: string[]; }

const inRange = (v: unknown, min: number, max: number): boolean =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;

export function validateCharacterSockets(character: CharacterAppearanceDef): SocketValidationResult {
  const errors: string[] = [];
  const { sockets: { eyes, hat, neck, torso, handR, back }, id } = character;
  const tol = MANNEQUIN.headTolerance;
  const check = (cond: boolean, msg: string) => { if (!cond) errors.push(msg); };

  check(RIG_CHARACTER_IDS.includes(id), `Unknown character id "${id}"`);

  check(inRange(eyes.x, tol.centerXMin, tol.centerXMax), `${id}: eyes.x (${eyes.x}) must align near center [${tol.centerXMin}, ${tol.centerXMax}]`);
  check(inRange(eyes.y, tol.eyeYMin, tol.eyeYMax), `${id}: eyes.y (${eyes.y}) must align in unified eye band [${tol.eyeYMin}, ${tol.eyeYMax}]`);
  check(inRange(eyes.eyeSpan, tol.eyeSpanMin, tol.eyeSpanMax), `${id}: eyes.eyeSpan (${eyes.eyeSpan}) must be in [${tol.eyeSpanMin}, ${tol.eyeSpanMax}]`);
  const leftEyeX = eyes.x - eyes.eyeSpan / 2, rightEyeX = eyes.x + eyes.eyeSpan / 2;
  check(typeof eyes.templeX === 'number' && Number.isFinite(eyes.templeX) && eyes.templeX >= 14 && eyes.templeX < leftEyeX - 3, `${id}: eyes.templeX (${eyes.templeX}) must lie cleanly left of leftEyeX (${leftEyeX})`);
  if (eyes.rightTempleX !== undefined) {
    check(typeof eyes.rightTempleX === 'number' && Number.isFinite(eyes.rightTempleX) && eyes.rightTempleX > rightEyeX + 3 && eyes.rightTempleX <= 86, `${id}: eyes.rightTempleX (${eyes.rightTempleX}) must lie cleanly right of rightEyeX (${rightEyeX})`);
  }

  check(inRange(hat.x, tol.centerXMin, tol.centerXMax), `${id}: hat.x (${hat.x}) must align near center [${tol.centerXMin}, ${tol.centerXMax}]`);
  check(inRange(hat.y, tol.crownYMin, tol.crownYMax), `${id}: hat.y (${hat.y}) must align in unified crown band [${tol.crownYMin}, ${tol.crownYMax}]`);
  check(inRange(hat.bandWidth, tol.bandWidthMin, tol.bandWidthMax), `${id}: hat.bandWidth (${hat.bandWidth}) must be in [${tol.bandWidthMin}, ${tol.bandWidthMax}]`);

  check(inRange(neck.x, 46, 54) && inRange(neck.y, 52, 63) && inRange(neck.width, 22, 48), `${id}: neck socket (${neck.x}, ${neck.y}, w=${neck.width}) out of unified mochi neck bounds`);
  check(inRange(torso.x, 46, 54), `${id}: torso.x (${torso.x}) must align near center [46, 54]`);
  check(inRange(torso.y, 65, 79), `${id}: torso.y (${torso.y}) must be in [65, 79]`);
  check(inRange(torso.width, 34, 66), `${id}: torso.width (${torso.width}) must be in [34, 66]`);
  check(inRange(torso.height, 24, 38), `${id}: torso.height (${torso.height}) must be in [24, 38]`);
  check(inRange(handR.x, 64, 94) && inRange(handR.y, 56, 84), `${id}: handR (${handR.x}, ${handR.y}) out of safe grip bounds`);
  check(inRange(back.x, 44, 56) && inRange(back.y, 52, 66), `${id}: back (${back.x}, ${back.y}) must be centered near (50, 58) for front-facing capes/wings`);

  return { valid: errors.length === 0, errors };
}
