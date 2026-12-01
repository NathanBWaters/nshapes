import {
  BackSocket,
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
  RigCharacterName,
  SampledBonePose,
  SampledEmoteState,
  TorsoSocket,
} from './types';

/* -------------------------------------------------------------------------- */
/* Warm Mashimaro / Mochi Storybook Art Tokens                                */
/* -------------------------------------------------------------------------- */

/** Warm dark-espresso hand-inked outline (never harsh cold `#000000`) */
export const MOCHI_INK = '#231A16';
/** Dusty rose plush cheek blush oval / hash color */
export const MOCHI_BLUSH = '#E68F88';
/** Warm muted cream highlight pill color for smooth crowns & noses */
export const MOCHI_HIGHLIGHT = '#FFFBF2';
/** Warm taupe-sand oval grounding shadow matching the doc illustrations */
export const MOCHI_GROUND_SHADOW = '#C4AD8E';

/* -------------------------------------------------------------------------- */
/* Unified FRONT-FACING Mochi Plush Mannequin Blueprint (100x100 ViewBox)     */
/* -------------------------------------------------------------------------- */

/**
 * Shared straight-on FRONT-FACING Mashimaro / mochi plush mannequin in 0..100 SVG space.
 *
 * CRITICAL ALIGNMENT CONTRACT:
 * Every playable fighter (and future fighter!) shares the exact same head center `(50, 41)`,
 * crown height `y ≈ 21.5`, head width `~44u` (`x = 28..72`), eye line `y ≈ 42`,
 * neck seam `y ≈ 57.5`, and plump pear torso `y = 56..87` (`width ≈ 44u`).
 * This guarantees every hat, eyewear, neckwear, outfit, cape, prop, eye style, and emote
 * snaps cleanly across all 6 species with zero awkward drift!
 *
 * Vertical budget:
 *   y =  1..21.5 : Generous headroom for tall hats, propeller beanie, explorer cap, nightcap, fedora, ears
 *   y = 21.5..57 : Unified plump mochi head (~44w x 35.5h), eye line y = 42, mouth y = 47.5, blush y = 48.5
 *   y = 56..59   : Shared curved neck seam (`width ≈ 32`) for bandanas, scarves, collars & neckerchiefs
 *   y = 56..87   : Plump pear mochi torso (`width ≈ 44`, `height ≈ 31`) + tucked front paws/flippers
 *   y = 85..92   : Cute bottom sitting paws / webbed feet / standing legs (ground shadow y = 91.5)
 */
export const MANNEQUIN = {
  viewBoxSize: 100,
  groundY: 91.5,
  ink: MOCHI_INK,
  blush: MOCHI_BLUSH,
  /** Locked unified head footprint for cross-species cosmetic snap & validator tolerances */
  headCanonical: {
    centerX: 50,
    centerY: 41,
    crownY: 21.5,
    width: 44,
    height: 35.5,
  },
  /** Strict alignment tolerance band enforced by `validateCharacterSockets` */
  headTolerance: {
    centerXMin: 48,
    centerXMax: 52,
    eyeYMin: 39.5,
    eyeYMax: 44.5,
    eyeSpanMin: 17,
    eyeSpanMax: 23,
    crownYMin: 19.5,
    crownYMax: 24.5,
    bandWidthMin: 28,
    bandWidthMax: 36,
  },
  /** Reference band width used by `computeHatFit` (author hats at local x in [-16, 16], y < 0 up) */
  hatReferenceWidth: 32,
  /** Reference neck seam used by `computeNeckFit` (author neckwear at local x in [-16, 16], y >= 0 drape) */
  neckReference: {
    x: 50,
    y: 57.5,
    width: 32,
  } as Readonly<NeckSocket>,
  /** Reference plump pear torso envelope used by `computeOutfitFit` (`x=28..72, y=56..87`) */
  torsoReference: {
    x: 50,
    y: 71.5,
    width: 44,
    height: 31,
  } as Readonly<TorsoSocket>,
  /** Default anatomical bone pivots in 0..100 SVG space (front-facing symmetry) */
  bones: {
    hips: { x: 50, y: 82 },
    torso: { x: 50, y: 79 },
    head: { x: 50, y: 56 },
    earBack: { x: 35, y: 29 },  // Viewer's LEFT ear / left gill fronds
    earFront: { x: 65, y: 29 }, // Viewer's RIGHT ear / right gill fronds
    armBack: { x: 33, y: 61 },  // Viewer's LEFT shoulder
    armFront: { x: 67, y: 61 }, // Viewer's RIGHT shoulder
    legBack: { x: 40, y: 85 },  // Viewer's LEFT foot/paw
    legFront: { x: 60, y: 85 }, // Viewer's RIGHT foot/paw
    tail: { x: 68, y: 79 },     // Lower-right hip tail (Tabby overrides to left 32, 79)
  } as Readonly<BonePivotMap>,
  /** Default sockets for a balanced front-facing mochi character */
  defaultSockets: {
    eyes: {
      x: 50,
      y: 42,
      eyeSpan: 20,
      templeX: 28,
      rightTempleX: 72,
      angle: 0,
      eyeRadius: 4.3,
    },
    hat: {
      x: 50,
      y: 21.5,
      bandWidth: 32,
      angle: 0,
      earMode: 'between',
    },
    neck: {
      x: 50,
      y: 57.5,
      width: 32,
    },
    torso: {
      x: 50,
      y: 71.5,
      width: 44,
      height: 31,
    },
    handR: {
      x: 75,
      y: 71,
      angle: 12,
    },
    back: {
      x: 50,
      y: 58,
    },
    mouth: {
      x: 50,
      y: 47.5,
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
/* Character ID / Name Resolution + Backward-Compatible Legacy Migration      */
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
  panda: 'panda',
  // Legacy Badger -> Panda automatic migration
  badger: 'panda',
  'emperor penguin': 'emperor_penguin',
  emperor_penguin: 'emperor_penguin',
  'emperor-penguin': 'emperor_penguin',
  emperorpenguin: 'emperor_penguin',
  penguin: 'emperor_penguin',
  corgi: 'corgi',
  axolotl: 'axolotl',
  // Legacy Pelican -> Axolotl automatic migration
  pelican: 'axolotl',
};

/**
 * Resolves any NShapes character name, slug, canonical ID, or legacy `'Badger'`/`'Pelican'`
 * reference to a canonical Phase 2 `RigCharacterId`.
 * Returns `null` for enemies or unknown strings so enemy avatars stay untouched.
 */
export function resolveRigCharacterId(
  input?: RigCharacterName | RigCharacterId | string | null
): RigCharacterId | null {
  if (!input) return null;
  const direct = (CHARACTER_NAME_TO_RIG_ID as Record<string, RigCharacterId | undefined>)[input];
  if (direct) return direct;
  const key = input.trim().toLowerCase();
  return NORMALIZED_CHAR_LOOKUP[key] ?? null;
}

/** Explicitly migrates legacy saved character IDs (`'badger'` -> `'panda'`, `'pelican'` -> `'axolotl'`). */
export function migrateLegacyRigCharacterId(input?: string | null): RigCharacterId | null {
  return resolveRigCharacterId(input);
}

/** Explicitly migrates legacy saved display names (`'Badger'` -> `'Panda'`, `'Pelican'` -> `'Axolotl'`). */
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
  return {
    ...MANNEQUIN.bones,
    ...(character.pivots ?? {}),
  };
}

export function resolveMouthSocket(sockets: CharacterSockets): Required<MouthSocket> {
  const m = sockets.mouth;
  return {
    x: m?.x ?? sockets.eyes.x,
    y: m?.y ?? sockets.eyes.y + 5.5,
    scale: m?.scale ?? 1,
    kind: m?.kind ?? 'mammal',
  };
}

/* -------------------------------------------------------------------------- */
/* Parametric Cosmetic Fit Helpers (Front-Facing Mochi Mannequin)             */
/* -------------------------------------------------------------------------- */

function clamp(v: number, min: number, max: number): number {
  'worklet';
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

export interface EyewearFitOptions {
  /** Desired single-lens width before narrow-face clamping (default 11.4) */
  lensWidth?: number;
  /** Desired single-lens height (default 8.0) */
  lensHeight?: number;
  /** Vertical fraction of lens height where the nose bridge sits (default -0.18) */
  bridgeOffsetRatio?: number;
  /** Vertical fraction of lens height where left/right temple arms leave the outer rims (default -0.14) */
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
  /** Left temple arm starting at left lens outer rim and curving cleanly to sockets.eyes.templeX */
  templeStartX: number;
  templeEndX: number;
  templeY: number;
  templeEarDropY: number;
  /** Symmetric right temple arm starting at right lens outer rim and curving cleanly to sockets.eyes.rightTempleX */
  rightTempleStartX: number;
  rightTempleEndX: number;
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
 * 9-Slice Front-Facing Symmetric Parametric Eyewear Fitter:
 * - Keeps left & right lenses 100% undistorted and centered over both mochi eyes.
 * - Dynamically stretches or tightens the nose bridge to match `sockets.eyes.eyeSpan`.
 * - Terminates BOTH left (`templeX`) and right (`rightTempleX`) ear-arms cleanly on
 *   the outer cheeks of the mochi head!
 */
export function computeEyewearFit(
  eyes: EyeSocket,
  options: EyewearFitOptions = {}
): EyewearFitMetrics {
  const desiredW = options.lensWidth ?? 11.4;
  const desiredH = options.lensHeight ?? 8.0;
  const bridgeOffsetRatio = options.bridgeOffsetRatio ?? -0.18;
  const templeOffsetRatio = options.templeOffsetRatio ?? -0.14;

  const safeSpan = Math.max(10, eyes.eyeSpan);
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
  const templeEndX = round2(Math.min(templeStartX - 1.2, eyes.templeX));
  const defaultRightEdge = round2(eyes.x + (eyes.x - eyes.templeX));
  const rightEdge = eyes.rightTempleX ?? defaultRightEdge;
  const rightTempleStartX = round2(frameRightX - 0.4);
  const rightTempleEndX = round2(Math.max(rightTempleStartX + 1.2, rightEdge));

  const templeY = round2(eyes.y + lensHeight * templeOffsetRatio);
  const templeEarDropY = round2(templeY + Math.max(1.8, lensHeight * 0.28));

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
    rightTempleStartX,
    rightTempleEndX,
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
   * Ready-to-use SVG transform for hats authored in local hat space:
   * `(0, 0)` = crown center resting on `y ≈ 21.5`, `x in [-16, 16]` = band width 32,
   * `y < 0` = crown rising into headroom (`0..21`), `y > 0` = brim/rib cuff hugging forehead.
   */
  transform: string;
}

export function computeHatFit(
  hat: HatSocket,
  referenceBandWidth: number = MANNEQUIN.hatReferenceWidth
): HatFitMetrics {
  const safeRef = Math.max(12, referenceBandWidth);
  const scaleX = round2(clamp(hat.bandWidth / safeRef, 0.78, 1.28));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.85, 1.16));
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

export interface NeckFitMetrics {
  x: number;
  y: number;
  width: number;
  scaleX: number;
  scaleY: number;
  leftX: number;
  rightX: number;
  /**
   * Ready-to-use SVG transform for dedicated `'neck'` cosmetics (Star Bandana,
   * Striped Fringe Scarf, Explorer Neckerchief, Red Bell Collar, Bowtie, Knit Muffler):
   * Local `(0, 0)` sits centered at the front neck seam, `x in [-16, 16]` spans the neck,
   * `y >= 0` drapes warmly over the upper chest!
   */
  transform: string;
}

export function computeNeckFit(
  neck: NeckSocket,
  referenceWidth: number = MANNEQUIN.neckReference.width
): NeckFitMetrics {
  const safeRef = Math.max(12, referenceWidth);
  const scaleX = round2(clamp(neck.width / safeRef, 0.78, 1.28));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.86, 1.18));
  const x = round2(neck.x);
  const y = round2(neck.y);

  return {
    x,
    y,
    width: round2(neck.width),
    scaleX,
    scaleY,
    leftX: round2(x - neck.width / 2),
    rightX: round2(x + neck.width / 2),
    transform: `translate(${x} ${y}) scale(${scaleX} ${scaleY})`,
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
   * SVG transform mapping canonical front-facing mochi pear torso space
   * (`x=50, y=71.5, width=44, height=31`) cleanly onto this character's `sockets.torso`.
   */
  torsoTransform: string;
  /**
   * SVG transform mapping canonical neck space (`(0, 0)` centered, width `32`)
   * cleanly onto this character's `sockets.neck`.
   */
  neckTransform: string;
}

export function computeOutfitFit(torso: TorsoSocket, neck: NeckSocket): OutfitFitMetrics {
  const ref = MANNEQUIN.torsoReference;
  const neckFit = computeNeckFit(neck);

  const scaleX = round2(clamp(torso.width / ref.width, 0.78, 1.28));
  const scaleY = round2(clamp(torso.height / ref.height, 0.82, 1.24));

  const torsoTransform = `translate(${round2(torso.x)} ${round2(torso.y)}) scale(${scaleX} ${scaleY}) translate(${-ref.x} ${-ref.y})`;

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
    neckX: neckFit.x,
    neckY: neckFit.y,
    neckWidth: neckFit.width,
    torsoTransform,
    neckTransform: neckFit.transform,
  };
}

export interface CapeFitMetrics {
  x: number;
  y: number;
  scale: number;
  /** SVG transform anchoring local `(0, 0)` centered at `sockets.back` (`50, 58`) for symmetric capes/wings */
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
  /** SVG transform anchoring local `(0, 0)` at viewer's right hand grip (`sockets.handR`) */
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
      const c1 = 1.70158;
      const c3 = c1 + 1;
      const d = u - 1;
      return 1 + c3 * d * d * d + c1 * d * d;
    }
    case 'anticipate': {
      const c1 = 1.70158;
      const c3 = c1 + 1;
      return c3 * u * u * u - c1 * u * u;
    }
    case 'snapBack': {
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

export function sampleEmotePose(emote: EmoteDef, progress01: number): SampledEmoteState {
  const t = emote.loop ? ((progress01 % 1) + 1) % 1 : clamp(progress01, 0, 1);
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
/* Socket & Unified Head-Alignment Invariant Validator                        */
/* -------------------------------------------------------------------------- */

export interface SocketValidationResult {
  valid: boolean;
  errors: string[];
}

function isFiniteNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/**
 * Validates that a `CharacterAppearanceDef` defines well-formed sockets AND stays
 * tightly locked to the unified front-facing mochi head/body alignment band so
 * every hat, eyewear, neckwear, outfit, cape, prop, and future character swaps cleanly!
 */
export function validateCharacterSockets(
  character: CharacterAppearanceDef
): SocketValidationResult {
  const errors: string[] = [];
  const { sockets, id } = character;
  const tol = MANNEQUIN.headTolerance;

  if (!RIG_CHARACTER_IDS.includes(id)) {
    errors.push(`Unknown character id "${id}"`);
  }

  const { eyes, hat, neck, torso, handR, back } = sockets;

  // Unified front-facing head alignment: eyes
  if (!isFiniteNum(eyes.x) || eyes.x < tol.centerXMin || eyes.x > tol.centerXMax) {
    errors.push(`${id}: eyes.x (${eyes.x}) must align near center [${tol.centerXMin}, ${tol.centerXMax}]`);
  }
  if (!isFiniteNum(eyes.y) || eyes.y < tol.eyeYMin || eyes.y > tol.eyeYMax) {
    errors.push(`${id}: eyes.y (${eyes.y}) must align in unified eye band [${tol.eyeYMin}, ${tol.eyeYMax}]`);
  }
  if (!isFiniteNum(eyes.eyeSpan) || eyes.eyeSpan < tol.eyeSpanMin || eyes.eyeSpan > tol.eyeSpanMax) {
    errors.push(`${id}: eyes.eyeSpan (${eyes.eyeSpan}) must be in [${tol.eyeSpanMin}, ${tol.eyeSpanMax}]`);
  }
  const leftEyeX = eyes.x - eyes.eyeSpan / 2;
  const rightEyeX = eyes.x + eyes.eyeSpan / 2;
  if (!isFiniteNum(eyes.templeX) || eyes.templeX < 18 || eyes.templeX >= leftEyeX - 3) {
    errors.push(`${id}: eyes.templeX (${eyes.templeX}) must lie cleanly left of leftEyeX (${leftEyeX})`);
  }
  if (
    eyes.rightTempleX !== undefined &&
    (!isFiniteNum(eyes.rightTempleX) || eyes.rightTempleX <= rightEyeX + 3 || eyes.rightTempleX > 82)
  ) {
    errors.push(
      `${id}: eyes.rightTempleX (${eyes.rightTempleX}) must lie cleanly right of rightEyeX (${rightEyeX})`
    );
  }

  // Unified front-facing head alignment: hat crown
  if (!isFiniteNum(hat.x) || hat.x < tol.centerXMin || hat.x > tol.centerXMax) {
    errors.push(`${id}: hat.x (${hat.x}) must align near center [${tol.centerXMin}, ${tol.centerXMax}]`);
  }
  if (!isFiniteNum(hat.y) || hat.y < tol.crownYMin || hat.y > tol.crownYMax) {
    errors.push(
      `${id}: hat.y (${hat.y}) must align in unified crown band [${tol.crownYMin}, ${tol.crownYMax}]`
    );
  }
  if (!isFiniteNum(hat.bandWidth) || hat.bandWidth < tol.bandWidthMin || hat.bandWidth > tol.bandWidthMax) {
    errors.push(
      `${id}: hat.bandWidth (${hat.bandWidth}) must be in [${tol.bandWidthMin}, ${tol.bandWidthMax}]`
    );
  }

  // Neck seam
  if (!isFiniteNum(neck.x) || neck.x < 46 || neck.x > 54 || !isFiniteNum(neck.y) || neck.y < 52 || neck.y > 63 || !isFiniteNum(neck.width) || neck.width < 22 || neck.width > 42) {
    errors.push(`${id}: neck socket (${neck.x}, ${neck.y}, w=${neck.width}) out of unified mochi neck bounds`);
  }

  // Plump pear torso envelope
  if (!isFiniteNum(torso.x) || torso.x < 46 || torso.x > 54) {
    errors.push(`${id}: torso.x (${torso.x}) must align near center [46, 54]`);
  }
  if (!isFiniteNum(torso.y) || torso.y < 66 || torso.y > 77) {
    errors.push(`${id}: torso.y (${torso.y}) must be in [66, 77]`);
  }
  if (!isFiniteNum(torso.width) || torso.width < 34 || torso.width > 52) {
    errors.push(`${id}: torso.width (${torso.width}) must be in [34, 52]`);
  }
  if (!isFiniteNum(torso.height) || torso.height < 24 || torso.height > 36) {
    errors.push(`${id}: torso.height (${torso.height}) must be in [24, 36]`);
  }

  // Right hand prop grip & centered symmetric back cape anchor
  if (!isFiniteNum(handR.x) || handR.x < 64 || handR.x > 90 || !isFiniteNum(handR.y) || handR.y < 58 || handR.y > 84) {
    errors.push(`${id}: handR (${handR.x}, ${handR.y}) out of safe grip bounds`);
  }
  if (!isFiniteNum(back.x) || back.x < 44 || back.x > 56 || !isFiniteNum(back.y) || back.y < 52 || back.y > 66) {
    errors.push(`${id}: back (${back.x}, ${back.y}) must be centered near (50, 58) for front-facing capes/wings`);
  }

  return { valid: errors.length === 0, errors };
}
