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
  FacePoseSpec,
  HandSocket,
  HatSocket,
  MouthSocket,
  NeckSocket,
  PawGestureId,
  PersonalityProfile,
  Point2D,
  RIG_CHARACTER_IDS,
  RIG_ID_TO_CHARACTER_NAME,
  RigBoneName,
  RigCharacterId,
  RigCharacterName,
  RigVfxCue,
  SampledBonePose,
  SampledEmoteState,
  SampledFaceState,
  SampledVolumetricState,
  TorsoSocket,
  VolumetricPose,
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
/** Painterly 3-tier hand-inked stroke hierarchy matching the vintage storybook references */
export const MOCHI_STROKE = {
  /** Main head & pear-body outer contour */
  outer: 3.0,
  /** Paws, feet, ears, tail & major cosmetic rims */
  limb: 2.5,
  /** Inner fur seams, chin creases, belly transitions, folds & stripes */
  inner: 1.45,
  /** Delicate stitches, whiskers, gill stalks & fine highlights */
  delicate: 1.2,
} as const;

/* -------------------------------------------------------------------------- */
/* Unified FRONT-FACING Mochi Plush Mannequin Blueprint (100x100 ViewBox)     */
/* -------------------------------------------------------------------------- */

/**
 * Shared straight-on FRONT-FACING Mashimaro / mochi plush mannequin in 0..100 SVG space.
 *
 * CRITICAL ALIGNMENT CONTRACT (Phase 3 Plump Mochi Dumpling Upgrade):
 * Every playable fighter shares the exact same head center `(50, 41)`, crown height `y ≈ 21.5`,
 * eye line `y ≈ 41.5..42.5`, and neck seam `y ≈ 57.5`, while filling a wide plush envelope
 * (`50–60u` chubby dumpling heads flowing seamlessly into `54–62u` pear bodies, or Axolotl's
 * chibi `53u` head over `40u` body).
 *
 * COSMETIC AUTHORING SPACE GUARANTEE:
 * `hatReferenceWidth` (32), `neckReference.width` (32), and `torsoReference` (`x=28..72`, w=44)
 * remain the local authoring coordinate space for cosmetics while `computeHatFit`,
 * `computeNeckFit`, and `computeOutfitFit` scale cleanly up to plump character sockets (`1.45x–1.52x`),
 * guaranteeing every hat, eyewear, neckwear, outfit, cape, and prop fits flush across all 6 species!
 *
 * Vertical budget:
 *   y =  1..21.5 : Generous headroom for tall hats, propeller beanie, explorer cap, nightcap, fedora, ears
 *   y = 21.5..57 : Wide plump mochi head (`50–60w x 35.5h`), eye line y = 42, mouth y = 47.5, blush y = 48.5
 *   y = 56..59   : Shared curved neck seam (`width ≈ 36..40`) for bandanas, scarves, collars & neckerchiefs
 *   y = 56..88   : Wide plump pear mochi torso (`width ≈ 40..62`, `height ≈ 31..33`) + open-rooted limbs
 *   y = 85..92   : Grounded bottom sitting paws / webbed feet / standing legs (ground shadow y = 91.5)
 */
export const MANNEQUIN = {
  viewBoxSize: 100,
  groundY: 91.5,
  ink: MOCHI_INK,
  blush: MOCHI_BLUSH,
  stroke: MOCHI_STROKE,
  /** Locked unified head footprint for cross-species cosmetic snap & validator tolerances */
  headCanonical: {
    centerX: 50,
    centerY: 41,
    crownY: 21.5,
    width: 52,
    height: 35.5,
  },
  /** Phase 3 target plump mochi-pear proportions for character sculpting */
  plumpEnvelope: {
    headWidthMin: 50,
    headWidthMax: 60,
    neckWidth: 38,
    torsoWidthMin: 40,
    torsoWidthMax: 62,
    torsoY: 72.5,
    torsoHeight: 32,
  },
  /** Alignment tolerance band enforced by `validateCharacterSockets` */
  headTolerance: {
    centerXMin: 48,
    centerXMax: 52,
    eyeYMin: 39.5,
    eyeYMax: 44.5,
    eyeSpanMin: 17,
    eyeSpanMax: 28,
    crownYMin: 18.5,
    crownYMax: 24.5,
    bandWidthMin: 28,
    bandWidthMax: 42,
  },
  /** Local authoring band width for `computeHatFit` (hats authored in x in [-16, 16]; fitter scales cleanly to plump bandWidth up to 42) */
  hatReferenceWidth: 32,
  /** Local authoring neck space for `computeNeckFit` (neckwear authored in x in [-16, 16]; fitter scales cleanly to plump neck.width up to 46) */
  neckReference: {
    x: 50,
    y: 57.5,
    width: 32,
  } as Readonly<NeckSocket>,
  /** Local authoring torso space for `computeOutfitFit` (`x=28..72, y=56..87`; fitter scales cleanly to plump torso.width up to 64) */
  torsoReference: {
    x: 50,
    y: 71.5,
    width: 44,
    height: 31,
  } as Readonly<TorsoSocket>,
  /** Default anatomical bone pivots in 0..100 SVG space (front-facing symmetry, grounded hips & 2-segment elbows!) */
  bones: {
    hips: { x: 50, y: 90.5 },        // Grounded foot-base pivot so squash/stretch keeps feet planted on groundY=91.5!
    torso: { x: 50, y: 79 },
    head: { x: 50, y: 56 },
    earBack: { x: 33, y: 28 },       // Viewer's LEFT ear / left gill fronds
    earFront: { x: 67, y: 28 },      // Viewer's RIGHT ear / right gill fronds
    armBack: { x: 28, y: 63 },       // Viewer's LEFT rounded shoulder
    forearmBack: { x: 25, y: 74 },   // Viewer's LEFT articulated elbow
    armFront: { x: 72, y: 63 },      // Viewer's RIGHT rounded shoulder
    forearmFront: { x: 75, y: 74 },  // Viewer's RIGHT articulated elbow
    legBack: { x: 38, y: 86 },       // Viewer's LEFT foot/paw (world-space ground-pinnable!)
    legFront: { x: 62, y: 86 },      // Viewer's RIGHT foot/paw (world-space ground-pinnable!)
    tail: { x: 72, y: 79 },          // Lower-right hip tail (Tabby overrides to left)
  } as Readonly<BonePivotMap>,
  /** Default sockets for a balanced plump front-facing mochi character */
  defaultSockets: {
    eyes: {
      x: 50,
      y: 42,
      eyeSpan: 22,
      templeX: 24,
      rightTempleX: 76,
      angle: 0,
      eyeRadius: 4.5,
    },
    hat: {
      x: 50,
      y: 21.5,
      bandWidth: 36,
      angle: 0,
      earMode: 'between',
    },
    neck: {
      x: 50,
      y: 57.5,
      width: 38,
    },
    torso: {
      x: 50,
      y: 72.5,
      width: 56,
      height: 32,
    },
    handR: {
      x: 80,
      y: 72,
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
  'forearmBack',
  'armFront',
  'forearmFront',
  'legBack',
  'legFront',
  'tail',
  'earBack',
  'earFront',
  'hatBounce',
  'capeSway',
  'neckSway',
  'prop',
];

const NEUTRAL_BONE_POSE: Readonly<SampledBonePose> = {
  tx: 0,
  ty: 0,
  rot: 0,
  scaleX: 1,
  scaleY: 1,
};

const DEFAULT_PERSONALITIES: Readonly<Record<RigCharacterId, PersonalityProfile>> = {
  orange_tabby: {
    tempoScale: 1.02,
    squashElasticity: 1.05,
    secondaryStiffness: 1.0,
    secondaryDamping: 0.96,
    idleQuirk: 'tabby_purr_twitch',
    defaultAdditiveTilt: 0.5,
  },
  sly_fox: {
    tempoScale: 1.15,
    squashElasticity: 1.0,
    secondaryStiffness: 1.18,
    secondaryDamping: 0.92,
    idleQuirk: 'fox_alert_flick',
    defaultAdditiveTilt: 2.2,
  },
  panda: {
    tempoScale: 0.85,
    squashElasticity: 1.22,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.95,
    idleQuirk: 'panda_belly_rock',
    defaultAdditiveTilt: -1.0,
  },
  emperor_penguin: {
    tempoScale: 0.95,
    squashElasticity: 1.15,
    secondaryStiffness: 0.94,
    secondaryDamping: 0.88,
    idleQuirk: 'penguin_waddle_flap',
    defaultAdditiveTilt: 0,
  },
  corgi: {
    tempoScale: 1.18,
    squashElasticity: 1.12,
    secondaryStiffness: 1.15,
    secondaryDamping: 0.85,
    idleQuirk: 'corgi_double_bounce',
    defaultAdditiveTilt: 1.0,
  },
  axolotl: {
    tempoScale: 1.05,
    squashElasticity: 1.26,
    secondaryStiffness: 0.78,
    secondaryDamping: 0.84,
    idleQuirk: 'axolotl_gill_float',
    defaultAdditiveTilt: -0.8,
  },
  cairn_turtle: {
    tempoScale: 0.84,
    squashElasticity: 1.12,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.96,
    idleQuirk: 'turtle_shell_hunker',
    defaultAdditiveTilt: -0.6,
  },
  ember_tiger: {
    tempoScale: 1.06,
    squashElasticity: 1.12,
    secondaryStiffness: 1.1,
    secondaryDamping: 0.88,
    idleQuirk: 'tiger_ember_prowl',
    defaultAdditiveTilt: 1.0,
  },
  plump_pig: {
    tempoScale: 1.06,
    squashElasticity: 1.24,
    secondaryStiffness: 0.96,
    secondaryDamping: 0.85,
    idleQuirk: 'pig_snout_wiggle',
    defaultAdditiveTilt: 0.6,
  },
  bandit_raccoon: {
    tempoScale: 1.12,
    squashElasticity: 1.08,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.88,
    idleQuirk: 'raccoon_sneaky_sniff',
    defaultAdditiveTilt: 1.4,
  },
  crafty_platypus: {
    tempoScale: 1.06,
    squashElasticity: 1.2,
    secondaryStiffness: 0.9,
    secondaryDamping: 0.86,
    idleQuirk: 'platypus_tail_paddle',
    defaultAdditiveTilt: 0.8,
  },
  chill_capybara: {
    tempoScale: 0.86,
    squashElasticity: 1.2,
    secondaryStiffness: 0.82,
    secondaryDamping: 0.94,
    idleQuirk: 'capybara_zen_sway',
    defaultAdditiveTilt: -0.4,
  },
  sleepy_sloth: {
    tempoScale: 0.84,
    squashElasticity: 1.18,
    secondaryStiffness: 0.8,
    secondaryDamping: 0.94,
    idleQuirk: 'sloth_cozy_doze',
    defaultAdditiveTilt: -0.6,
  },
  march_hare: {
    tempoScale: 1.16,
    squashElasticity: 1.15,
    secondaryStiffness: 1.14,
    secondaryDamping: 0.85,
    idleQuirk: 'hare_ear_beat_bob',
    defaultAdditiveTilt: 1.2,
  },
  monkey: {
    tempoScale: 1.15,
    squashElasticity: 1.16,
    secondaryStiffness: 1.12,
    secondaryDamping: 0.84,
    idleQuirk: 'monkey_tail_swing',
    defaultAdditiveTilt: 1.4,
  },
};

export function resolvePersonality(character: CharacterAppearanceDef): PersonalityProfile {
  const base = DEFAULT_PERSONALITIES[character.id] ?? DEFAULT_PERSONALITIES.orange_tabby;
  if (!character.personality) return base;
  return {
    ...base,
    ...character.personality,
  };
}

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
  'cairn turtle': 'cairn_turtle',
  cairn_turtle: 'cairn_turtle',
  'cairn-turtle': 'cairn_turtle',
  cairnturtle: 'cairn_turtle',
  turtle: 'cairn_turtle',
  cairn: 'cairn_turtle',
  'ember tiger': 'ember_tiger',
  ember_tiger: 'ember_tiger',
  'ember-tiger': 'ember_tiger',
  embertiger: 'ember_tiger',
  tiger: 'ember_tiger',
  // Legacy Cinder Drake -> Ember Tiger automatic migration
  'cinder drake': 'ember_tiger',
  cinder_drake: 'ember_tiger',
  'cinder-drake': 'ember_tiger',
  cinderdrake: 'ember_tiger',
  drake: 'ember_tiger',
  'plump pig': 'plump_pig',
  plump_pig: 'plump_pig',
  'plump-pig': 'plump_pig',
  plumppig: 'plump_pig',
  pig: 'plump_pig',
  // Legacy Prism Frog -> Plump Pig automatic migration
  'prism frog': 'plump_pig',
  prism_frog: 'plump_pig',
  'prism-frog': 'plump_pig',
  prismfrog: 'plump_pig',
  frog: 'plump_pig',
  'bandit raccoon': 'bandit_raccoon',
  bandit_raccoon: 'bandit_raccoon',
  'bandit-raccoon': 'bandit_raccoon',
  banditraccoon: 'bandit_raccoon',
  raccoon: 'bandit_raccoon',
  'crafty platypus': 'crafty_platypus',
  crafty_platypus: 'crafty_platypus',
  'crafty-platypus': 'crafty_platypus',
  craftyplatypus: 'crafty_platypus',
  platypus: 'crafty_platypus',
  // Legacy Mimic Octopus -> Crafty Platypus automatic migration
  'mimic octopus': 'crafty_platypus',
  mimic_octopus: 'crafty_platypus',
  'mimic-octopus': 'crafty_platypus',
  mimicoctopus: 'crafty_platypus',
  octopus: 'crafty_platypus',
  'chill capybara': 'chill_capybara',
  chill_capybara: 'chill_capybara',
  'chill-capybara': 'chill_capybara',
  chillcapybara: 'chill_capybara',
  capybara: 'chill_capybara',
  // Legacy Storm Jellyfish -> Chill Capybara automatic migration
  'storm jellyfish': 'chill_capybara',
  storm_jellyfish: 'chill_capybara',
  'storm-jellyfish': 'chill_capybara',
  stormjellyfish: 'chill_capybara',
  jellyfish: 'chill_capybara',
  'sleepy sloth': 'sleepy_sloth',
  sleepy_sloth: 'sleepy_sloth',
  'sleepy-sloth': 'sleepy_sloth',
  sleepysloth: 'sleepy_sloth',
  sloth: 'sleepy_sloth',
  // Legacy Snap Viper -> Sleepy Sloth automatic migration
  'snap viper': 'sleepy_sloth',
  snap_viper: 'sleepy_sloth',
  'snap-viper': 'sleepy_sloth',
  snapviper: 'sleepy_sloth',
  viper: 'sleepy_sloth',
  'march hare': 'march_hare',
  march_hare: 'march_hare',
  'march-hare': 'march_hare',
  marchhare: 'march_hare',
  hare: 'march_hare',
  monkey: 'monkey',
  'canopy monkey': 'monkey',
  'cheeky monkey': 'monkey',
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
  const desiredW =
    options.lensWidth !== undefined && Number.isFinite(options.lensWidth) && options.lensWidth > 0
      ? options.lensWidth
      : 11.4;
  const desiredH =
    options.lensHeight !== undefined && Number.isFinite(options.lensHeight) && options.lensHeight > 0
      ? options.lensHeight
      : 8.0;
  const bridgeOffsetRatio =
    options.bridgeOffsetRatio !== undefined && Number.isFinite(options.bridgeOffsetRatio)
      ? options.bridgeOffsetRatio
      : -0.18;
  const templeOffsetRatio =
    options.templeOffsetRatio !== undefined && Number.isFinite(options.templeOffsetRatio)
      ? options.templeOffsetRatio
      : -0.14;

  const rawSpan = Number.isFinite(eyes.eyeSpan) ? eyes.eyeSpan : 10;
  const safeSpan = Math.max(10, rawSpan);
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
  const scaleX = round2(clamp(hat.bandWidth / safeRef, 0.75, 1.45));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.84, 1.24));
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
  const scaleX = round2(clamp(neck.width / safeRef, 0.75, 1.48));
  const scaleY = round2(clamp(1 + (scaleX - 1) * 0.45, 0.84, 1.28));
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

  const scaleX = round2(clamp(torso.width / ref.width, 0.75, 1.52));
  const scaleY = round2(clamp(torso.height / ref.height, 0.82, 1.32));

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
    torso ? clamp(torso.height / MANNEQUIN.torsoReference.height, 0.84, 1.26) : 1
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
    case 'snap':
      // Sakurai Frame-1 explosive easeOutExpo (zero sluggish dead-air startup!)
      return u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(2, -10 * u);
    case 'bounceOut': {
      // Crisp cartoon landing bounce settle
      const n1 = 7.5625;
      const d1 = 2.75;
      if (u < 1 / d1) {
        return n1 * u * u;
      }
      if (u < 2 / d1) {
        const k = u - 1.5 / d1;
        return n1 * k * k + 0.75;
      }
      if (u < 2.5 / d1) {
        const k = u - 2.25 / d1;
        return n1 * k * k + 0.9375;
      }
      const k = u - 2.625 / d1;
      return n1 * k * k + 0.984375;
    }
    case 'arcHold':
      // True fast-launch -> silky floating apex hang (ZERO inverted mid-jump stall!)
      return 1 - Math.pow(1 - u, 3.2);
    case 'gravityUp': {
      // Exact projectile ascent under gravity (easeOutQuad: fast launch -> gentle float at apex)
      const inv = 1 - u;
      return 1 - inv * inv;
    }
    case 'gravityDown':
      // Exact projectile descent under gravity (easeInQuad: accelerating into grounded landing squash!)
      return u * u;
    case 'snapOut':
      // Ultra-crisp 2-3 frame Klei/Bluey pose snap
      return u <= 0 ? 0 : u >= 1 ? 1 : 1 - Math.pow(2, -12 * u);
    case 'overshootPop': {
      // Punchy cartoon back-out overshoot (~14%) settling crisply onto pose
      const c1 = 2.1;
      const c3 = c1 + 1;
      const d = u - 1;
      return 1 + c3 * d * d * d + c1 * d * d;
    }
    case 'stepHold': {
      // Hold-and-snap cadence: 82% steady expressive hold (subtle 8% living drift), then crisp 18% snap!
      if (u < 0.82) {
        return (u / 0.82) * 0.08;
      }
      const s = (u - 0.82) / 0.18;
      const inv = 1 - s;
      return 0.08 + 0.92 * (1 - inv * inv * inv);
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

function sampleScalarTrack(
  kfs: EmoteDef['keyframes'],
  t: number,
  defaultVal: number,
  getter: (kf: EmoteDef['keyframes'][number]) => number | undefined
): number {
  let prevT = 0;
  let prevVal = defaultVal;
  let nextT = 1;
  let nextVal = defaultVal;
  let nextEasing: EmoteEasingName = 'easeInOut';
  let foundPrev = false;
  let foundNext = false;

  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    const v = getter(kf);
    if (v === undefined) continue;
    if (kf.t <= t + 0.0001) {
      prevT = kf.t;
      prevVal = v;
      foundPrev = true;
    }
    if (!foundNext && kf.t >= t - 0.0001) {
      nextT = kf.t;
      nextVal = v;
      nextEasing = kf.easing ?? 'easeInOut';
      foundNext = true;
    }
  }

  if (!foundPrev && !foundNext) return defaultVal;
  if (!foundPrev) {
    const span = Math.max(0.0001, nextT);
    const u = evaluateEmoteEasing(t / span, nextEasing);
    return defaultVal + (nextVal - defaultVal) * u;
  }
  if (!foundNext || Math.abs(nextT - prevT) < 0.0001) return prevVal;
  const u = evaluateEmoteEasing((t - prevT) / (nextT - prevT), nextEasing);
  return prevVal + (nextVal - prevVal) * u;
}

export function sampleEmotePose(emote: EmoteDef, progress01: number): SampledEmoteState {
  const safeProgress = Number.isFinite(progress01) ? progress01 : 0;
  const t = emote.loop ? ((safeProgress % 1) + 1) % 1 : clamp(safeProgress, 0, 1);
  const kfs = emote.keyframes;
  let activeEmotion = emote.defaultEmotion;
  let pawL: PawGestureId = 'rest';
  let pawR: PawGestureId = 'rest';
  let pinFootL = true;
  let pinFootR = true;
  let activeVfx: RigVfxCue | null = null;

  for (let i = 0; i < kfs.length; i++) {
    const kf = kfs[i];
    if (kf.t <= t + 0.0001) {
      if (kf.emotion) activeEmotion = kf.emotion;
      if (kf.pawL) pawL = kf.pawL;
      if (kf.pawR) pawR = kf.pawR;
      if (kf.pinFootL !== undefined) pinFootL = kf.pinFootL;
      if (kf.pinFootR !== undefined) pinFootR = kf.pinFootR;
      if (kf.vfx && t - kf.t <= 0.16) {
        activeVfx = kf.vfx;
      }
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
      const bp = kf.bones?.[bone];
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

  const volumetric: SampledVolumetricState = {
    headYaw: sampleScalarTrack(kfs, t, 0, (kf) => (kf.volumetric as VolumetricPose | undefined)?.headYaw),
    headPitch: sampleScalarTrack(kfs, t, 0, (kf) => (kf.volumetric as VolumetricPose | undefined)?.headPitch),
    bodyYaw: sampleScalarTrack(kfs, t, 0, (kf) => (kf.volumetric as VolumetricPose | undefined)?.bodyYaw),
  };

  const face: SampledFaceState = {
    blink: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.blink),
    gazeX: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.gazeX),
    gazeY: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.gazeY),
    pupilScale: sampleScalarTrack(kfs, t, 1, (kf) => (kf.face as FacePoseSpec | undefined)?.pupilScale),
    browLTy: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.browLTy),
    browLRot: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.browLRot),
    browRTy: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.browRTy),
    browRRot: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.browRRot),
    mouthOpen: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.mouthOpen),
    mouthWidth: sampleScalarTrack(kfs, t, 1, (kf) => (kf.face as FacePoseSpec | undefined)?.mouthWidth),
    cheekLift: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.cheekLift),
    eyewearPeek: sampleScalarTrack(kfs, t, 0, (kf) => (kf.face as FacePoseSpec | undefined)?.eyewearPeek),
  };

  return {
    emotion: activeEmotion,
    bones,
    volumetric,
    face,
    pawL,
    pawR,
    pinFootL,
    pinFootR,
    activeVfx,
  };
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
  if (!isFiniteNum(eyes.templeX) || eyes.templeX < 14 || eyes.templeX >= leftEyeX - 3) {
    errors.push(`${id}: eyes.templeX (${eyes.templeX}) must lie cleanly left of leftEyeX (${leftEyeX})`);
  }
  if (
    eyes.rightTempleX !== undefined &&
    (!isFiniteNum(eyes.rightTempleX) || eyes.rightTempleX <= rightEyeX + 3 || eyes.rightTempleX > 86)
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

  // Neck seam (supports plump mochi necks up to 48u wide)
  if (!isFiniteNum(neck.x) || neck.x < 46 || neck.x > 54 || !isFiniteNum(neck.y) || neck.y < 52 || neck.y > 63 || !isFiniteNum(neck.width) || neck.width < 22 || neck.width > 48) {
    errors.push(`${id}: neck socket (${neck.x}, ${neck.y}, w=${neck.width}) out of unified mochi neck bounds`);
  }

  // Plump pear torso envelope (supports Axolotl 40u chibi pear through Panda/Penguin/Tabby/Corgi 62u wide pears!)
  if (!isFiniteNum(torso.x) || torso.x < 46 || torso.x > 54) {
    errors.push(`${id}: torso.x (${torso.x}) must align near center [46, 54]`);
  }
  if (!isFiniteNum(torso.y) || torso.y < 65 || torso.y > 79) {
    errors.push(`${id}: torso.y (${torso.y}) must be in [65, 79]`);
  }
  if (!isFiniteNum(torso.width) || torso.width < 34 || torso.width > 66) {
    errors.push(`${id}: torso.width (${torso.width}) must be in [34, 66]`);
  }
  if (!isFiniteNum(torso.height) || torso.height < 24 || torso.height > 38) {
    errors.push(`${id}: torso.height (${torso.height}) must be in [24, 38]`);
  }

  // Right hand prop grip & centered symmetric back cape anchor
  if (!isFiniteNum(handR.x) || handR.x < 64 || handR.x > 94 || !isFiniteNum(handR.y) || handR.y < 56 || handR.y > 84) {
    errors.push(`${id}: handR (${handR.x}, ${handR.y}) out of safe grip bounds`);
  }
  if (!isFiniteNum(back.x) || back.x < 44 || back.x > 56 || !isFiniteNum(back.y) || back.y < 52 || back.y > 66) {
    errors.push(`${id}: back (${back.x}, ${back.y}) must be centered near (50, 58) for front-facing capes/wings`);
  }

  return { valid: errors.length === 0, errors };
}
