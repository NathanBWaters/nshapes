import type { CharacterName } from '@/types';
import {
  BonePivotMap,
  BonePose,
  CHARACTER_NAME_TO_RIG_ID,
  CharacterAppearanceDef,
  CharacterSockets,
  EmoteDef,
  EmoteEasingName,
  EyeSocket,
  HandSocket,
  HatSocket,
  MouthSocket,
  NeckSocket,
  Point2D,
  RIG_CHARACTER_IDS,
  RIG_ID_TO_CHARACTER_NAME,
  RigBoneName,
  RigCharacterId,
  SampledBonePose,
  SampledEmoteState,
  TorsoSocket,
  BackSocket,
} from './types';

/* -------------------------------------------------------------------------- */
/* Canonical 100x100 Chibi Mannequin Blueprint                                */
/* -------------------------------------------------------------------------- */

/**
 * Shared 3/4 right-facing chibi mannequin proportions in 0..100 SVG space.
 *
 * Vertical budget (leaves generous headroom for tall hats inside strict 0..100 viewBox):
 *   y =  2..26 : Hats, crowns, halos & tall species ears
 *   y = 26..58 : Chibi head (~32u tall), eye line ~42, mouth ~51
 *   y = 58..81 : Shared torso & outfit clothing envelope (~28w x 22h)
 *   y = 80..92 : Stubby chibi legs & grounded feet (ground line y = 92)
 *
 * Horizontal budget:
 *   x =  4..35 : Tails, flowing capes, wings & backpacks
 *   x = 35..65 : Core mannequin torso & head column
 *   x = 65..96 : Forward arm, held props, Pelican bill
 */
export const MANNEQUIN = {
  viewBoxSize: 100,
  groundY: 92,
  /** Reference band width used by `computeHatFit` (hats are authored at local width 30: x in [-15, 15]) */
  hatReferenceWidth: 30,
  /** Reference torso envelope used by `computeOutfitFit` */
  torsoReference: {
    x: 50,
    y: 69.5,
    width: 28,
    height: 22,
  } as Readonly<TorsoSocket>,
  neckReference: {
    x: 51,
    y: 59,
    width: 21,
  } as Readonly<NeckSocket>,
  /** Default anatomical bone pivots in 0..100 SVG space */
  bones: {
    hips: { x: 50, y: 79 },
    torso: { x: 50, y: 76 },
    head: { x: 51, y: 56 },
    earBack: { x: 41, y: 31 },
    earFront: { x: 63, y: 31 },
    armBack: { x: 37, y: 63 },
    armFront: { x: 62, y: 64 },
    legBack: { x: 42, y: 81 },
    legFront: { x: 57, y: 81 },
    tail: { x: 34, y: 75 },
  } as Readonly<BonePivotMap>,
  /** Default sockets for a balanced chibi head/body */
  defaultSockets: {
    eyes: {
      x: 54,
      y: 42,
      eyeSpan: 18,
      templeX: 33,
      rightTempleX: 71,
      angle: 0,
      eyeRadius: 4.1,
    },
    hat: {
      x: 51,
      y: 27,
      bandWidth: 30,
      angle: -2,
      earMode: 'between',
    },
    neck: {
      x: 51,
      y: 59,
      width: 21,
    },
    torso: {
      x: 50,
      y: 69.5,
      width: 28,
      height: 22,
    },
    handR: {
      x: 72,
      y: 71,
      angle: 0,
    },
    back: {
      x: 38,
      y: 61,
    },
    mouth: {
      x: 55,
      y: 51,
      scale: 1,
      kind: 'mammal',
    },
  } as Readonly<CharacterSockets>,
} as const;

export const ALL_RIG_BONES: readonly RigBoneName[] = [
  'hips',
  'torso',
  'head',
  'armBack',
  'armFront',
  'legBack',
  'legFront',
  'tail',
  'earBack',
  'earFront',
  'hatBounce',
  'capeSway',
  'prop',
];

export const NEUTRAL_BONE_POSE: Readonly<SampledBonePose> = {
  tx: 0,
  ty: 0,
  rot: 0,
  scaleX: 1,
  scaleY: 1,
};

/* -------------------------------------------------------------------------- */
/* Character ID / Name Resolution Helpers                                     */
/* -------------------------------------------------------------------------- */

const NORMALIZED_CHAR_LOOKUP: Record<string, RigCharacterId> = {
  'orange tabby': 'orange_tabby',
  orange_tabby: 'orange_tabby',
  'orange-tabby': 'orange_tabby',
  orangetabby: 'orange_tabby',
  tabby: 'orange_tabby',
  'sly fox': 'sly_fox',
  sly_fox: 'sly_fox',
  'sly-fox': 'sly_fox',
  slyfox: 'sly_fox',
  fox: 'sly_fox',
  badger: 'badger',
  'emperor penguin': 'emperor_penguin',
  emperor_penguin: 'emperor_penguin',
  'emperor-penguin': 'emperor_penguin',
  emperorpenguin: 'emperor_penguin',
  penguin: 'emperor_penguin',
  corgi: 'corgi',
  pelican: 'pelican',
};

/**
 * Resolves any NShapes character name, slug, or ID to a canonical `RigCharacterId`.
 * Returns `null` for enemies or unknown strings so enemy avatars stay untouched.
 */
export function resolveRigCharacterId(
  input?: CharacterName | RigCharacterId | string | null
): RigCharacterId | null {
  if (!input) return null;
  const direct = (CHARACTER_NAME_TO_RIG_ID as Record<string, RigCharacterId | undefined>)[input];
  if (direct) return direct;
  const key = input.trim().toLowerCase();
  return NORMALIZED_CHAR_LOOKUP[key] ?? null;
}

export function isPlayableRigCharacter(input?: string | null): boolean {
  return resolveRigCharacterId(input) !== null;
}

export function getCharacterNameForRigId(id: RigCharacterId): CharacterName {
  return RIG_ID_TO_CHARACTER_NAME[id];
}

export function resolveBonePivots(character: CharacterAppearanceDef): BonePivotMap {
  return {
    ...MANNEQUIN.bones,
    ...(character.pivots ?? {}),
  };
}

export function resolveMouthSocket(sockets: CharacterSockets): Required<MouthSocket> {
  const m = sockets.mouth;
  return {
    x: m?.x ?? sockets.eyes.x + 1,
    y: m?.y ?? sockets.eyes.y + 9,
    scale: m?.scale ?? 1,
    kind: m?.kind ?? 'mammal',
  };
}

/* -------------------------------------------------------------------------- */
/* Parametric Cosmetic Fit Helpers                                            */
/* -------------------------------------------------------------------------- */

function clamp(v: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export interface EyewearFitOptions {
  /** Desired single-lens width before narrow-face clamping (default 10.6) */
  lensWidth?: number;
  /** Desired single-lens height (default 7.4) */
  lensHeight?: number;
  /** Vertical fraction of lens height where the nose bridge sits (0 = center, -0.25 = upper brow; default -0.18) */
  bridgeOffsetRatio?: number;
  /** Vertical fraction of lens height where the temple arm leaves the outer lens (default -0.14) */
  templeOffsetRatio?: number;
}

export interface EyewearFitMetrics {
  leftCenter: Point2D;
  rightCenter: Point2D;
  /** Undistorted lens width (automatically clamped so lenses never collide on narrow faces) */
  lensWidth: number;
  /** Aspect-preserving lens height */
  lensHeight: number;
  /** Dynamic nose bridge X span connecting the inner rims of both lenses */
  bridgeStartX: number;
  bridgeEndX: number;
  bridgeY: number;
  /** 3/4 left temple arm starting at left lens outer rim and landing cleanly on sockets.eyes.templeX */
  templeStartX: number;
  templeEndX: number;
  templeY: number;
  templeEarDropY: number;
  /** Outer bounding edges of the two lenses (great for Cyber Visor / Goggles) */
  frameLeftX: number;
  frameRightX: number;
  frameWidth: number;
  centerX: number;
  centerY: number;
  angle: number;
  /** SVG transform rotating eyewear cleanly around (eyes.x, eyes.y) */
  rotateTransform: string;
}

/**
 * 9-Slice Parametric Eyewear Fitter:
 * - Keeps left & right lenses 100% undistorted and centered over both eyes.
 * - Dynamically stretches or tightens the nose bridge to match `sockets.eyes.eyeSpan`.
 * - Extends the 3/4 temple arm from the outer left rim straight to `sockets.eyes.templeX`
 *   so glasses hug BOTH skinny Sly Fox heads AND wide Badger heads AND Pelican cleanly!
 */
export function computeEyewearFit(
  eyes: EyeSocket,
  options: EyewearFitOptions = {}
): EyewearFitMetrics {
  const desiredW = options.lensWidth ?? 10.4;
  const desiredH = options.lensHeight ?? 7.4;
  const bridgeOffsetRatio = options.bridgeOffsetRatio ?? -0.18;
  const templeOffsetRatio = options.templeOffsetRatio ?? -0.14;

  const safeSpan = Math.max(8, eyes.eyeSpan);
  // Guarantee at least ~16% of eyeSpan remains open for the nose bridge so lenses never overlap
  const lensWidth = round2(Math.min(desiredW, safeSpan * 0.84));
  const aspectScale = lensWidth / desiredW;
  const lensHeight = round2(desiredH * aspectScale);

  const halfSpan = safeSpan / 2;
  const halfLensW = lensWidth / 2;

  const leftCenter: Point2D = {
    x: round2(eyes.x - halfSpan),
    y: round2(eyes.y),
  };
  const rightCenter: Point2D = {
    x: round2(eyes.x + halfSpan),
    y: round2(eyes.y),
  };

  const bridgeStartX = round2(leftCenter.x + halfLensW - 0.3);
  const bridgeEndX = round2(rightCenter.x - halfLensW + 0.3);
  const bridgeY = round2(eyes.y + lensHeight * bridgeOffsetRatio);

  const frameLeftX = round2(leftCenter.x - halfLensW);
  const frameRightX = round2(rightCenter.x + halfLensW);

  const templeStartX = round2(frameLeftX + 0.4);
  const templeEndX = round2(Math.min(templeStartX - 1.5, eyes.templeX));
  const templeY = round2(eyes.y + lensHeight * templeOffsetRatio);
  const templeEarDropY = round2(templeY + Math.max(1.8, lensHeight * 0.3));

  const angle = round2(eyes.angle ?? 0);
  const rotateTransform =
    Math.abs(angle) > 0.01 ? `rotate(${angle} ${round2(eyes.x)} ${round2(eyes.y)})` : '';

  return {
    leftCenter,
    rightCenter,
    lensWidth,
    lensHeight,
    bridgeStartX,
    bridgeEndX,
    bridgeY,
    templeStartX,
    templeEndX,
    templeY,
    templeEarDropY,
    frameLeftX,
    frameRightX,
    frameWidth: round2(frameRightX - frameLeftX),
    centerX: round2(eyes.x),
    centerY: round2(eyes.y),
    angle,
    rotateTransform,
  };
}

export interface HatFitMetrics {
  x: number;
  y: number;
  bandWidth: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  /**
   * Ready-to-use SVG transform string for hats authored in local space:
   * `(0, 0)` = center of hatband resting on crown, `x in [-15, 15]` = band width 30,
   * `y < 0` = hat rising upward, `y > 0` = brim/rim dipping slightly onto forehead.
   */
  transform: string;
}

/**
 * Parametric Hat Fitter:
 * Scales hat width smoothly to `hat.bandWidth` while damping vertical stretch so
 * wide heads (Badger) don't make tall hats overly stretched and slim heads (Fox/Pelican)
 * stay balanced and cute!
 */
export function computeHatFit(
  hat: HatSocket,
  referenceBandWidth: number = MANNEQUIN.hatReferenceWidth
): HatFitMetrics {
  const safeRef = Math.max(10, referenceBandWidth);
  const scaleX = round2(clamp(hat.bandWidth / safeRef, 0.72, 1.32));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.48, 0.82, 1.18));
  const x = round2(hat.x);
  const y = round2(hat.y);
  const angle = round2(hat.angle ?? 0);

  const rotPart = Math.abs(angle) > 0.01 ? ` rotate(${angle})` : '';
  const transform = `translate(${x} ${y})${rotPart} scale(${scaleX} ${scaleY})`;

  return {
    x,
    y,
    bandWidth: round2(hat.bandWidth),
    scaleX,
    scaleY,
    angle,
    transform,
  };
}

export interface OutfitFitMetrics {
  x: number;
  y: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  leftX: number;
  rightX: number;
  topY: number;
  bottomY: number;
  neckX: number;
  neckY: number;
  neckWidth: number;
  /**
   * SVG transform mapping canonical mannequin torso space
   * (`x=50, y=69.5, width=28, height=22`) cleanly onto this character's `sockets.torso`!
   */
  torsoTransform: string;
  /**
   * SVG transform mapping canonical neck/collar space (`(0, 0)` centered, width `21`)
   * cleanly onto this character's `sockets.neck`!
   */
  neckTransform: string;
}

/**
 * Parametric Outfit Fitter:
 * Maps shared mannequin garments cleanly onto each species' torso & collar envelope.
 */
export function computeOutfitFit(torso: TorsoSocket, neck: NeckSocket): OutfitFitMetrics {
  const ref = MANNEQUIN.torsoReference;
  const neckRef = MANNEQUIN.neckReference;

  const scaleX = round2(clamp(torso.width / ref.width, 0.78, 1.32));
  const scaleY = round2(clamp(torso.height / ref.height, 0.82, 1.24));
  const neckScaleX = round2(clamp(neck.width / neckRef.width, 0.78, 1.3));
  const neckScaleY = round2(clamp(1 + (neckScaleX - 1) * 0.45, 0.86, 1.18));

  const torsoTransform = `translate(${round2(torso.x)} ${round2(torso.y)}) scale(${scaleX} ${scaleY}) translate(${-ref.x} ${-ref.y})`;
  const neckTransform = `translate(${round2(neck.x)} ${round2(neck.y)}) scale(${neckScaleX} ${neckScaleY})`;

  return {
    x: round2(torso.x),
    y: round2(torso.y),
    width: round2(torso.width),
    height: round2(torso.height),
    scaleX,
    scaleY,
    leftX: round2(torso.x - torso.width / 2),
    rightX: round2(torso.x + torso.width / 2),
    topY: round2(torso.y - torso.height / 2),
    bottomY: round2(torso.y + torso.height / 2),
    neckX: round2(neck.x),
    neckY: round2(neck.y),
    neckWidth: round2(neck.width),
    torsoTransform,
    neckTransform,
  };
}

export interface CapeFitMetrics {
  x: number;
  y: number;
  scale: number;
  /** SVG transform anchoring local `(0, 0)` at `sockets.back` */
  transform: string;
}

export function computeCapeFit(back: BackSocket, torso?: TorsoSocket): CapeFitMetrics {
  const scale = round2(
    torso ? clamp(torso.height / MANNEQUIN.torsoReference.height, 0.85, 1.18) : 1
  );
  const x = round2(back.x);
  const y = round2(back.y);
  return {
    x,
    y,
    scale,
    transform: `translate(${x} ${y}) scale(${scale})`,
  };
}

export interface PropFitMetrics {
  x: number;
  y: number;
  angle: number;
  /** SVG transform anchoring local `(0, 0)` at the character's right hand grip (`sockets.handR`) */
  transform: string;
}

export function computePropFit(handR: HandSocket): PropFitMetrics {
  const x = round2(handR.x);
  const y = round2(handR.y);
  const angle = round2(handR.angle ?? 0);
  const rotPart = Math.abs(angle) > 0.01 ? ` rotate(${angle})` : '';
  return {
    x,
    y,
    angle,
    transform: `translate(${x} ${y})${rotPart}`,
  };
}

/* -------------------------------------------------------------------------- */
/* Deterministic Emote Keyframe Sampler (Disney Easing Curves)                */
/* -------------------------------------------------------------------------- */

/**
 * Pure worklet-safe easing evaluator matching Disney anticipation/arc/overshoot/settle feel.
 */
export function evaluateEmoteEasing(t: number, easing: EmoteEasingName = 'easeInOut'): number {
  'worklet';
  const u = clamp(t, 0, 1);
  switch (easing) {
    case 'linear':
      return u;
    case 'easeOut': {
      const inv = 1 - u;
      return 1 - inv * inv * inv;
    }
    case 'easeIn':
      return u * u * u;
    case 'pop': {
      // Ease-out-back playful overshoot
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const d = u - 1;
      return 1 + c3 * d * d * d + c1 * d * d;
    }
    case 'anticipate': {
      // Pullback anticipation dip before springing forward
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return c3 * u * u * u - c1 * u * u;
    }
    case 'snapBack': {
      // Pullback anticipation + playful overshoot
      const c1 = 1.70158;
      const c2 = c1 * 1.525;
      return u < 0.5
        ? (Math.pow(2 * u, 2) * ((c2 + 1) * 2 * u - c2)) / 2
        : (Math.pow(2 * u - 2, 2) * ((c2 + 1) * (u * 2 - 2) + c2) + 2) / 2;
    }
    case 'easeInOut':
    default:
      return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2;
  }
}

function resolvePose(p?: BonePose): SampledBonePose {
  return {
    tx: p?.tx ?? 0,
    ty: p?.ty ?? 0,
    rot: p?.rot ?? 0,
    scaleX: p?.scaleX ?? 1,
    scaleY: p?.scaleY ?? 1,
  };
}

/**
 * Samples an `EmoteDef` deterministically at normalized progress `progress01 ∈ [0, 1]`.
 * Each bone interpolates cleanly between its surrounding keyframes (supporting sparse bone tracks!).
 */
export function sampleEmotePose(emote: EmoteDef, progress01: number): SampledEmoteState {
  const t = emote.loop
    ? ((progress01 % 1) + 1) % 1
    : clamp(progress01, 0, 1);

  const kfs = emote.keyframes;
  let activeEmotion = emote.defaultEmotion;

  for (let i = 0; i < kfs.length; i++) {
    if (kfs[i].t <= t + 0.0001 && kfs[i].emotion) {
      activeEmotion = kfs[i].emotion!;
    }
  }

  const bones = {} as Record<RigBoneName, SampledBonePose>;

  for (let bIdx = 0; bIdx < ALL_RIG_BONES.length; bIdx++) {
    const bone = ALL_RIG_BONES[bIdx];
    let prevT = 0;
    let prevPose: SampledBonePose = { ...NEUTRAL_BONE_POSE };
    let nextT = 1;
    let nextPose: SampledBonePose = { ...NEUTRAL_BONE_POSE };
    let nextEasing: EmoteEasingName = 'easeInOut';
    let foundPrev = false;
    let foundNext = false;

    for (let i = 0; i < kfs.length; i++) {
      const kf = kfs[i];
      const bp = kf.bones[bone];
      if (!bp) continue;
      if (kf.t <= t + 0.0001) {
        prevT = kf.t;
        prevPose = resolvePose(bp);
        foundPrev = true;
      }
      if (!foundNext && kf.t >= t - 0.0001) {
        nextT = kf.t;
        nextPose = resolvePose(bp);
        nextEasing = kf.easing ?? 'easeInOut';
        foundNext = true;
      }
    }

    if (!foundPrev && !foundNext) {
      bones[bone] = { ...NEUTRAL_BONE_POSE };
    } else if (!foundPrev) {
      // Ease in from neutral before first keyframe on this bone
      const span = Math.max(0.0001, nextT);
      const u = evaluateEmoteEasing(t / span, nextEasing);
      bones[bone] = {
        tx: nextPose.tx * u,
        ty: nextPose.ty * u,
        rot: nextPose.rot * u,
        scaleX: 1 + (nextPose.scaleX - 1) * u,
        scaleY: 1 + (nextPose.scaleY - 1) * u,
      };
    } else if (!foundNext || Math.abs(nextT - prevT) < 0.0001) {
      bones[bone] = prevPose;
    } else {
      const localT = (t - prevT) / (nextT - prevT);
      const u = evaluateEmoteEasing(localT, nextEasing);
      bones[bone] = {
        tx: prevPose.tx + (nextPose.tx - prevPose.tx) * u,
        ty: prevPose.ty + (nextPose.ty - prevPose.ty) * u,
        rot: prevPose.rot + (nextPose.rot - prevPose.rot) * u,
        scaleX: prevPose.scaleX + (nextPose.scaleX - prevPose.scaleX) * u,
        scaleY: prevPose.scaleY + (nextPose.scaleY - prevPose.scaleY) * u,
      };
    }
  }

  return { emotion: activeEmotion, bones };
}

/* -------------------------------------------------------------------------- */
/* Socket & Schema Invariant Validator (Used by Tests & Dev Studio)           */
/* -------------------------------------------------------------------------- */

export interface SocketValidationResult {
  valid: boolean;
  errors: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Validates that a `CharacterAppearanceDef` defines well-formed, in-bounds sockets
 * so hats, eyewear, outfits, capes, and props fit cleanly without NaNs or clipping.
 */
export function validateCharacterSockets(
  character: CharacterAppearanceDef
): SocketValidationResult {
  const errors: string[] = [];
  const { sockets, id } = character;

  if (!RIG_CHARACTER_IDS.includes(id)) {
    errors.push(`Unknown character id "${id}"`);
  }

  const { eyes, hat, neck, torso, handR, back } = sockets;

  // Eyes checks
  if (!isFiniteNum(eyes.x) || eyes.x < 25 || eyes.x > 75) {
    errors.push(`${id}: eyes.x (${eyes.x}) must be in [25, 75]`);
  }
  if (!isFiniteNum(eyes.y) || eyes.y < 22 || eyes.y > 55) {
    errors.push(`${id}: eyes.y (${eyes.y}) must be in [22, 55]`);
  }
  if (!isFiniteNum(eyes.eyeSpan) || eyes.eyeSpan < 10 || eyes.eyeSpan > 30) {
    errors.push(`${id}: eyes.eyeSpan (${eyes.eyeSpan}) must be in [10, 30]`);
  }
  const leftEyeX = eyes.x - eyes.eyeSpan / 2;
  if (!isFiniteNum(eyes.templeX) || eyes.templeX < 12 || eyes.templeX >= leftEyeX - 2) {
    errors.push(
      `${id}: eyes.templeX (${eyes.templeX}) must lie cleanly left of leftEyeX (${leftEyeX})`
    );
  }

  // Hat checks
  if (!isFiniteNum(hat.x) || hat.x < 25 || hat.x > 75) {
    errors.push(`${id}: hat.x (${hat.x}) must be in [25, 75]`);
  }
  if (!isFiniteNum(hat.y) || hat.y < 14 || hat.y > 42) {
    errors.push(`${id}: hat.y (${hat.y}) must be in [14, 42] (needs top headroom for hats)`);
  }
  if (!isFiniteNum(hat.bandWidth) || hat.bandWidth < 18 || hat.bandWidth > 46) {
    errors.push(`${id}: hat.bandWidth (${hat.bandWidth}) must be in [18, 46]`);
  }

  // Torso checks
  if (!isFiniteNum(torso.x) || torso.x < 35 || torso.x > 65) {
    errors.push(`${id}: torso.x (${torso.x}) must be in [35, 65]`);
  }
  if (!isFiniteNum(torso.y) || torso.y < 55 || torso.y > 82) {
    errors.push(`${id}: torso.y (${torso.y}) must be in [55, 82]`);
  }
  if (!isFiniteNum(torso.width) || torso.width < 18 || torso.width > 42) {
    errors.push(`${id}: torso.width (${torso.width}) must be in [18, 42]`);
  }
  if (!isFiniteNum(torso.height) || torso.height < 14 || torso.height > 32) {
    errors.push(`${id}: torso.height (${torso.height}) must be in [14, 32]`);
  }

  // Neck, handR, back checks
  if (!isFiniteNum(neck.x) || !isFiniteNum(neck.y) || !isFiniteNum(neck.width) || neck.width < 12) {
    errors.push(`${id}: invalid neck socket`);
  }
  if (!isFiniteNum(handR.x) || handR.x < 50 || handR.x > 92 || !isFiniteNum(handR.y)) {
    errors.push(`${id}: handR (${handR.x}, ${handR.y}) out of safe grip bounds`);
  }
  if (!isFiniteNum(back.x) || back.x < 20 || back.x > 55 || !isFiniteNum(back.y)) {
    errors.push(`${id}: back (${back.x}, ${back.y}) out of safe bounds`);
  }

  return { valid: errors.length === 0, errors };
}
