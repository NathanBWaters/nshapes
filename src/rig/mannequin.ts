import { STORYBOOK_INK } from '@/theme/storybookArtTokens';
import {
  CHARACTER_NAME_TO_RIG_ID, RIG_CHARACTER_IDS, RIG_ID_TO_CHARACTER_NAME,
  type BackSocket, type BonePivotMap, type BonePose, type CharacterAppearanceDef,
  type CharacterSockets, type EmoteDef, type EmoteEasingName, type EyeSocket,
  type FacePoseSpec, type HandSocket, type HatSocket, type IdleQuirkKind,
  type MouthSocket, type NeckSocket, type PawGestureId, type PersonalityProfile,
  type Point2D, type RigBoneName, type RigCharacterId, type RigCharacterName,
  type RigVfxCue, type SampledBonePose, type SampledEmoteState,
  type SampledFaceState, type SampledVolumetricState, type TorsoSocket,
  type VolumetricPose,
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

const NEUTRAL_BONE_POSE: Readonly<SampledBonePose> = { tx: 0, ty: 0, rot: 0, scaleX: 1, scaleY: 1 };

const pers = (
  tempoScale: number, squashElasticity: number, secondaryStiffness: number,
  secondaryDamping: number, idleQuirk: IdleQuirkKind, defaultAdditiveTilt: number
): PersonalityProfile => ({ tempoScale, squashElasticity, secondaryStiffness, secondaryDamping, idleQuirk, defaultAdditiveTilt });

const DEFAULT_PERSONALITIES: Readonly<Record<RigCharacterId, PersonalityProfile>> = {
  orange_tabby: pers(1.02, 1.05, 1.0, 0.96, 'tabby_purr_twitch', 0.5),
  sly_fox: pers(1.15, 1.0, 1.18, 0.92, 'fox_alert_flick', 2.2),
  panda: pers(0.85, 1.22, 0.82, 0.95, 'panda_belly_rock', -1.0),
  emperor_penguin: pers(0.95, 1.15, 0.94, 0.88, 'penguin_waddle_flap', 0),
  corgi: pers(1.18, 1.12, 1.15, 0.85, 'corgi_double_bounce', 1.0),
  axolotl: pers(1.05, 1.26, 0.78, 0.84, 'axolotl_gill_float', -0.8),
  cairn_turtle: pers(0.84, 1.12, 0.82, 0.96, 'turtle_shell_hunker', -0.6),
  ember_tiger: pers(1.06, 1.12, 1.1, 0.88, 'tiger_ember_prowl', 1.0),
  plump_pig: pers(1.06, 1.24, 0.96, 0.85, 'pig_snout_wiggle', 0.6),
  bandit_raccoon: pers(1.12, 1.08, 1.14, 0.88, 'raccoon_sneaky_sniff', 1.4),
  crafty_platypus: pers(1.06, 1.2, 0.9, 0.86, 'platypus_tail_paddle', 0.8),
  chill_capybara: pers(0.86, 1.2, 0.82, 0.94, 'capybara_zen_sway', -0.4),
  sleepy_sloth: pers(0.84, 1.18, 0.8, 0.94, 'sloth_cozy_doze', -0.6),
  march_hare: pers(1.16, 1.15, 1.14, 0.85, 'hare_ear_beat_bob', 1.2),
  monkey: pers(1.15, 1.16, 1.12, 0.84, 'monkey_tail_swing', 1.4),
};

export function resolvePersonality(character: CharacterAppearanceDef): PersonalityProfile {
  const base = DEFAULT_PERSONALITIES[character.id] ?? DEFAULT_PERSONALITIES.orange_tabby;
  return character.personality ? { ...base, ...character.personality } : base;
}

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

export function migrateLegacyRigCharacterId(input?: string | null): RigCharacterId | null {
  return resolveRigCharacterId(input);
}

export function migrateLegacyCharacterName(input?: string | null): RigCharacterName | null {
  const id = resolveRigCharacterId(input);
  return id ? RIG_ID_TO_CHARACTER_NAME[id] : null;
}

export function isPlayableRigCharacter(input?: string | null): boolean {
  return resolveRigCharacterId(input) !== null;
}

export function getCharacterNameForRigId(id: RigCharacterId): RigCharacterName {
  return RIG_ID_TO_CHARACTER_NAME[id];
}

export function resolveBonePivots(character: CharacterAppearanceDef): BonePivotMap {
  return { ...MANNEQUIN.bones, ...(character.pivots ?? {}) };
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

const round2 = (v: number): number => Math.round(v * 100) / 100;
const optNum = (v: number | undefined, fallback: number, positiveOnly = false): number =>
  v !== undefined && Number.isFinite(v) && (!positiveOnly || v > 0) ? v : fallback;

export interface EyewearFitOptions {
  lensWidth?: number;
  lensHeight?: number;
  bridgeOffsetRatio?: number;
  templeOffsetRatio?: number;
}

export interface EyewearFitMetrics {
  leftCenter: Point2D;
  rightCenter: Point2D;
  lensWidth: number;
  lensHeight: number;
  bridgeStartX: number;
  bridgeEndX: number;
  bridgeY: number;
  templeStartX: number;
  templeEndX: number;
  templeY: number;
  templeEarDropY: number;
  rightTempleStartX: number;
  rightTempleEndX: number;
  frameLeftX: number;
  frameRightX: number;
  frameWidth: number;
  centerX: number;
  centerY: number;
  angle: number;
  rotateTransform: string;
}

export function computeEyewearFit(eyes: EyeSocket, options: EyewearFitOptions = {}): EyewearFitMetrics {
  const desiredW = optNum(options.lensWidth, 11.4, true);
  const desiredH = optNum(options.lensHeight, 8.0, true);
  const bridgeOffsetRatio = optNum(options.bridgeOffsetRatio, -0.18);
  const templeOffsetRatio = optNum(options.templeOffsetRatio, -0.14);

  const safeSpan = Math.max(10, Number.isFinite(eyes.eyeSpan) ? eyes.eyeSpan : 10);
  const lensWidth = round2(Math.min(desiredW, safeSpan * 0.84));
  const lensHeight = round2(desiredH * (lensWidth / desiredW));
  const halfSpan = safeSpan / 2;
  const halfLensW = lensWidth / 2;

  const leftCenter: Point2D = { x: round2(eyes.x - halfSpan), y: round2(eyes.y) };
  const rightCenter: Point2D = { x: round2(eyes.x + halfSpan), y: round2(eyes.y) };
  const frameLeftX = round2(leftCenter.x - halfLensW);
  const frameRightX = round2(rightCenter.x + halfLensW);
  const templeStartX = round2(frameLeftX + 0.4);
  const rightTempleStartX = round2(frameRightX - 0.4);
  const rightEdge = eyes.rightTempleX ?? round2(eyes.x + (eyes.x - eyes.templeX));
  const templeY = round2(eyes.y + lensHeight * templeOffsetRatio);
  const angle = round2(eyes.angle ?? 0);

  return {
    leftCenter,
    rightCenter,
    lensWidth,
    lensHeight,
    bridgeStartX: round2(leftCenter.x + halfLensW - 0.3),
    bridgeEndX: round2(rightCenter.x - halfLensW + 0.3),
    bridgeY: round2(eyes.y + lensHeight * bridgeOffsetRatio),
    templeStartX,
    templeEndX: round2(Math.min(templeStartX - 1.2, eyes.templeX)),
    templeY,
    templeEarDropY: round2(templeY + Math.max(1.8, lensHeight * 0.28)),
    rightTempleStartX,
    rightTempleEndX: round2(Math.max(rightTempleStartX + 1.2, rightEdge)),
    frameLeftX,
    frameRightX,
    frameWidth: round2(frameRightX - frameLeftX),
    centerX: round2(eyes.x),
    centerY: round2(eyes.y),
    angle,
    rotateTransform: Math.abs(angle) > 0.01 ? `rotate(${angle} ${round2(eyes.x)} ${round2(eyes.y)})` : '',
  };
}

export interface HatFitMetrics {
  x: number; y: number; bandWidth: number; scaleX: number; scaleY: number; angle: number; transform: string;
}

export function computeHatFit(hat: HatSocket, referenceBandWidth: number = MANNEQUIN.hatReferenceWidth): HatFitMetrics {
  const scaleX = round2(clamp(hat.bandWidth / Math.max(12, referenceBandWidth), 0.75, 1.45));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.84, 1.24));
  const x = round2(hat.x), y = round2(hat.y), angle = round2(hat.angle ?? 0);
  const rotPart = Math.abs(angle) > 0.01 ? ` rotate(${angle})` : '';
  return { x, y, bandWidth: round2(hat.bandWidth), scaleX, scaleY, angle, transform: `translate(${x} ${y})${rotPart} scale(${scaleX} ${scaleY})` };
}

export interface NeckFitMetrics {
  x: number; y: number; width: number; scaleX: number; scaleY: number; leftX: number; rightX: number; transform: string;
}

export function computeNeckFit(neck: NeckSocket, referenceWidth: number = MANNEQUIN.neckReference.width): NeckFitMetrics {
  const scaleX = round2(clamp(neck.width / Math.max(12, referenceWidth), 0.75, 1.48));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.84, 1.28));
  const x = round2(neck.x), y = round2(neck.y);
  return {
    x, y, width: round2(neck.width), scaleX, scaleY,
    leftX: round2(x - neck.width / 2), rightX: round2(x + neck.width / 2),
    transform: `translate(${x} ${y}) scale(${scaleX} ${scaleY})`,
  };
}

export interface OutfitFitMetrics {
  x: number; y: number; width: number; height: number; scaleX: number; scaleY: number;
  leftX: number; rightX: number; topY: number; bottomY: number;
  neckX: number; neckY: number; neckWidth: number; torsoTransform: string; neckTransform: string;
}

export function computeOutfitFit(torso: TorsoSocket, neck: NeckSocket): OutfitFitMetrics {
  const ref = MANNEQUIN.torsoReference;
  const neckFit = computeNeckFit(neck);
  const scaleX = round2(clamp(torso.width / ref.width, 0.75, 1.52));
  const scaleY = round2(clamp(torso.height / ref.height, 0.82, 1.32));
  const x = round2(torso.x), y = round2(torso.y);
  return {
    x, y, width: round2(torso.width), height: round2(torso.height), scaleX, scaleY,
    leftX: round2(torso.x - torso.width / 2), rightX: round2(torso.x + torso.width / 2),
    topY: round2(torso.y - torso.height / 2), bottomY: round2(torso.y + torso.height / 2),
    neckX: neckFit.x, neckY: neckFit.y, neckWidth: neckFit.width,
    torsoTransform: `translate(${x} ${y}) scale(${scaleX} ${scaleY}) translate(${-ref.x} ${-ref.y})`,
    neckTransform: neckFit.transform,
  };
}

export interface CapeFitMetrics {
  x: number; y: number; scale: number; transform: string;
}

export function computeCapeFit(back: BackSocket, torso?: TorsoSocket): CapeFitMetrics {
  const scale = round2(torso ? clamp(torso.height / MANNEQUIN.torsoReference.height, 0.84, 1.26) : 1);
  const x = round2(back.x), y = round2(back.y);
  return { x, y, scale, transform: `translate(${x} ${y}) scale(${scale})` };
}

export interface PropFitMetrics {
  x: number; y: number; angle: number; transform: string;
}

export function computePropFit(handR: HandSocket): PropFitMetrics {
  const x = round2(handR.x), y = round2(handR.y), angle = round2(handR.angle ?? 0);
  const rotPart = Math.abs(angle) > 0.01 ? ` rotate(${angle})` : '';
  return { x, y, angle, transform: `translate(${x} ${y})${rotPart}` };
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

const resolvePose = (p?: BonePose): SampledBonePose => ({
  tx: p?.tx ?? 0, ty: p?.ty ?? 0, rot: p?.rot ?? 0, scaleX: p?.scaleX ?? 1, scaleY: p?.scaleY ?? 1,
});

function sampleTrack<T>(
  kfs: EmoteDef['keyframes'],
  t: number,
  defaultVal: T,
  getter: (kf: EmoteDef['keyframes'][number]) => T | undefined,
  lerp: (a: T, b: T, u: number) => T
): T {
  let prevT = 0, nextT = 1, foundPrev = false, foundNext = false;
  let prevVal = defaultVal, nextVal = defaultVal;
  let nextEasing: EmoteEasingName = 'easeInOut';
  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    const v = getter(kf);
    if (v === undefined) continue;
    if (kf.t <= t + 0.0001) { prevT = kf.t; prevVal = v; foundPrev = true; }
    if (!foundNext && kf.t >= t - 0.0001) { nextT = kf.t; nextVal = v; nextEasing = kf.easing ?? 'easeInOut'; foundNext = true; }
  }
  if (!foundPrev && !foundNext) return defaultVal;
  if (!foundPrev) return lerp(defaultVal, nextVal, evaluateEmoteEasing(t / Math.max(0.0001, nextT), nextEasing));
  if (!foundNext || Math.abs(nextT - prevT) < 0.0001) return prevVal;
  return lerp(prevVal, nextVal, evaluateEmoteEasing((t - prevT) / (nextT - prevT), nextEasing));
}

const lerpNum = (a: number, b: number, u: number): number => a + (b - a) * u;
const lerpBone = (a: SampledBonePose, b: SampledBonePose, u: number): SampledBonePose => ({
  tx: a.tx + (b.tx - a.tx) * u, ty: a.ty + (b.ty - a.ty) * u, rot: a.rot + (b.rot - a.rot) * u,
  scaleX: a.scaleX + (b.scaleX - a.scaleX) * u, scaleY: a.scaleY + (b.scaleY - a.scaleY) * u,
});

export function sampleEmotePose(emote: EmoteDef, progress01: number): SampledEmoteState {
  const safeProgress = Number.isFinite(progress01) ? progress01 : 0;
  const t = emote.loop ? ((safeProgress % 1) + 1) % 1 : clamp(safeProgress, 0, 1);
  const kfs = emote.keyframes;
  let emotion = emote.defaultEmotion;
  let pawL: PawGestureId = 'rest', pawR: PawGestureId = 'rest';
  let pinFootL = true, pinFootR = true;
  let activeVfx: RigVfxCue | null = null;

  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.t > t + 0.0001) continue;
    if (kf.emotion) emotion = kf.emotion;
    if (kf.pawL) pawL = kf.pawL;
    if (kf.pawR) pawR = kf.pawR;
    if (kf.pinFootL !== undefined) pinFootL = kf.pinFootL;
    if (kf.pinFootR !== undefined) pinFootR = kf.pinFootR;
    if (kf.vfx && t - kf.t <= 0.16) activeVfx = kf.vfx;
  }

  const bones = {} as Record<RigBoneName, SampledBonePose>;
  for (const bone of ALL_RIG_BONES) {
    bones[bone] = sampleTrack(kfs, t, { ...NEUTRAL_BONE_POSE }, (kf) => {
      const bp = kf.bones?.[bone];
      return bp ? resolvePose(bp) : undefined;
    }, lerpBone);
  }

  const sVol = (k: keyof VolumetricPose) => sampleTrack(kfs, t, 0, (kf) => kf.volumetric?.[k], lerpNum);
  const sFace = (k: keyof FacePoseSpec, def = 0) => sampleTrack(kfs, t, def, (kf) => kf.face?.[k], lerpNum);

  const volumetric: SampledVolumetricState = {
    headYaw: sVol('headYaw'), headPitch: sVol('headPitch'), bodyYaw: sVol('bodyYaw'),
  };
  const face: SampledFaceState = {
    blink: sFace('blink'), gazeX: sFace('gazeX'), gazeY: sFace('gazeY'), pupilScale: sFace('pupilScale', 1),
    browLTy: sFace('browLTy'), browLRot: sFace('browLRot'), browRTy: sFace('browRTy'), browRRot: sFace('browRRot'),
    mouthOpen: sFace('mouthOpen'), mouthWidth: sFace('mouthWidth', 1), cheekLift: sFace('cheekLift'), eyewearPeek: sFace('eyewearPeek'),
  };

  return { emotion, bones, volumetric, face, pawL, pawR, pinFootL, pinFootR, activeVfx };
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
