import type React from 'react';
import type { IconName } from '@/components/Icon';
import type { CreatureHealthState } from '@/utils/creatureAnimations';
import type { FighterAmbientMood, FighterReactionType } from '@/utils/fighterAnimations';
import type { HitTier, MassClass } from '@/utils/motion';

/* -------------------------------------------------------------------------- */
/* Canonical Playable Fighter IDs (15 Playable Fighters)                      */
/* -------------------------------------------------------------------------- */

export const RIG_CHARACTER_IDS = [
  'orange_tabby',
  'sly_fox',
  'panda',
  'emperor_penguin',
  'corgi',
  'axolotl',
  'cairn_turtle',
  'ember_tiger',
  'plump_pig',
  'bandit_raccoon',
  'crafty_platypus',
  'chill_capybara',
  'sleepy_sloth',
  'march_hare',
  'monkey',
] as const;

export type RigCharacterId = (typeof RIG_CHARACTER_IDS)[number];

export type RigCharacterName =
  | 'Orange Tabby'
  | 'Sly Fox'
  | 'Panda'
  | 'Emperor Penguin'
  | 'Corgi'
  | 'Axolotl'
  | 'Cairn Turtle'
  | 'Ember Tiger'
  | 'Plump Pig'
  | 'Bandit Raccoon'
  | 'Crafty Platypus'
  | 'Chill Capybara'
  | 'Sleepy Sloth'
  | 'March Hare'
  | 'Monkey';

export const CHARACTER_NAME_TO_RIG_ID: Readonly<Record<RigCharacterName, RigCharacterId>> = {
  'Orange Tabby': 'orange_tabby',
  'Sly Fox': 'sly_fox',
  Panda: 'panda',
  'Emperor Penguin': 'emperor_penguin',
  Corgi: 'corgi',
  Axolotl: 'axolotl',
  'Cairn Turtle': 'cairn_turtle',
  'Ember Tiger': 'ember_tiger',
  'Plump Pig': 'plump_pig',
  'Bandit Raccoon': 'bandit_raccoon',
  'Crafty Platypus': 'crafty_platypus',
  'Chill Capybara': 'chill_capybara',
  'Sleepy Sloth': 'sleepy_sloth',
  'March Hare': 'march_hare',
  Monkey: 'monkey',
};

export const RIG_ID_TO_CHARACTER_NAME: Readonly<Record<RigCharacterId, RigCharacterName>> = {
  orange_tabby: 'Orange Tabby',
  sly_fox: 'Sly Fox',
  panda: 'Panda',
  emperor_penguin: 'Emperor Penguin',
  corgi: 'Corgi',
  axolotl: 'Axolotl',
  cairn_turtle: 'Cairn Turtle',
  ember_tiger: 'Ember Tiger',
  plump_pig: 'Plump Pig',
  bandit_raccoon: 'Bandit Raccoon',
  crafty_platypus: 'Crafty Platypus',
  chill_capybara: 'Chill Capybara',
  sleepy_sloth: 'Sleepy Sloth',
  march_hare: 'March Hare',
  monkey: 'Monkey',
};

/* -------------------------------------------------------------------------- */
/* Swappable Mashimaro / Mochi Eye Styles (10 Free Styles + 'default')        */
/* -------------------------------------------------------------------------- */

export const EYE_STYLE_IDS = [
  'happy_arcs',
  'chill_lines',
  'diamond_gleam',
  'googly_wide',
  'star_eyes',
  'spiral_swirl',
  'plus_cross',
  'sleepy_lids',
  'target_rings',
  'cozy_dots',
] as const;

export type EyeStyleId = (typeof EYE_STYLE_IDS)[number];

/** Value persisted in `WardrobeLoadout`: `'default'` uses the fighter's signature `defaultEyeStyle`. */
export type EyeStyleSelection = 'default' | EyeStyleId;

export interface EyeStyleDef {
  id: EyeStyleId;
  name: string;
  tagline: string;
  /** Valid registered IconName from src/components/Icon.tsx */
  icon: IconName;
  /** Whether natural 3-step eyelid blinking runs while resting in this eye style */
  blinkable: boolean;
  /** Always 100% free! */
  free: true;
}

export type CheekBlushStyle = 'oval' | 'hashes';

/* -------------------------------------------------------------------------- */
/* Gameplay Emotion & Reaction Taxonomy                                       */
/* -------------------------------------------------------------------------- */

export const RIG_EMOTION_IDS = [
  'neutral',
  'confident',
  'focused',
  'fired_up',
  'urgent_sweat',
  'attack_fierce',
  'counter_parry',
  'shield_block',
  'mistake_oops',
  'grace_relief',
  'pain_wince',
  'battered_grit',
  'dizzy_ko',
  'heal_bliss',
  'powerup_hype',
  'aha_hint',
  'pet_blush',
  'ecstatic_joy',
  'victory_proud',
  'defeat_slump',
  'sleepy_doze',
  'cool_shades',
  'silly_blep',
] as const;

export type RigEmotionId = (typeof RIG_EMOTION_IDS)[number];

export type RigEmotionCategory =
  | 'ambient'
  | 'combat'
  | 'feedback'
  | 'celebration'
  | 'playful';

export interface RigEmotionMeta {
  id: RigEmotionId;
  /** Human-readable display label for the Style Store & Dev Studio */
  label: string;
  /** Compact pill label for mobile viewports */
  shortLabel: string;
  category: RigEmotionCategory;
  /** Short description of the gameplay beat that triggers this emotion */
  gameplayTrigger: string;
  /** Accent hex color for badges/chips */
  accentColor: string;
  /** Whether natural 3-step eyelid blinking runs during this emotion */
  blinkable: boolean;
  /** Subtle automatic skeletal pose bias layered onto the rig when this emotion is active */
  poseBias?: {
    headTiltDeg?: number;
    torsoTiltDeg?: number;
    earTiltDeg?: number;
    squashY?: number;
    armLRotDeg?: number;
    foreLRotDeg?: number;
    armRRotDeg?: number;
    foreRRotDeg?: number;
  };
}

/**
 * Extended gameplay reaction vocabulary accepted by SkeletalRigRenderer & FighterAvatar.
 * Fully backward-compatible with every existing FighterReactionType + 'throw', plus rich
 * new gameplay beats (mistake, parry, perfect_parry, block, confident, cool, silly).
 */
export type RigReactionType =
  | FighterReactionType
  | 'throw'
  | 'mistake'
  | 'parry'
  | 'perfect_parry'
  | 'block'
  | 'confident'
  | 'cool'
  | 'silly';

export interface RigReactionEvent {
  type: RigReactionType;
  /** Monotonically increasing ID so repeated identical reactions re-trigger cleanly */
  id: number;
  tier?: HitTier;
  hitTier?: HitTier;
  releaseMs?: number;
}

export interface ResolveRigEmotionInput {
  /** Optional explicit override (e.g. Style Store emotion tester or Emote keyframe) */
  overrideEmotion?: RigEmotionId | null;
  healthState?: CreatureHealthState;
  mood?: FighterAmbientMood;
  activeReaction?: RigReactionType | null;
  streak?: number;
  /** True while the foe is in a Parry windup / Golden Parry window */
  isParryWindow?: boolean;
  /** True when the fighter currently has an active Grace / shield buffer */
  hasShield?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Canonical Front-Facing Mochi Skeleton & Parametric Sockets (100x100)       */
/* -------------------------------------------------------------------------- */

export interface Point2D {
  x: number;
  y: number;
}

/**
 * Canonical skeletal bones on the unified front-facing mochi mannequin (16 bones):
 * - `armBack` -> `forearmBack`: viewer's LEFT 2-segment gesturing arm (upper arm -> forearm/paw)
 * - `armFront` -> `forearmFront` -> `prop`: viewer's RIGHT 2-segment gesturing arm (upper arm -> forearm/paw -> held prop!)
 * - `legBack` / `legFront`: viewer's LEFT foot / viewer's RIGHT foot (world-space ground-pinnable!)
 * - `earBack` / `earFront`: viewer's LEFT ear (or left gill fronds) / viewer's RIGHT ear (or right gill fronds)
 */
export type RigBoneName =
  | 'hips'
  | 'torso'
  | 'head'
  | 'armBack'
  | 'forearmBack'
  | 'armFront'
  | 'forearmFront'
  | 'legBack'
  | 'legFront'
  | 'tail'
  | 'earBack'
  | 'earFront'
  | 'hatBounce'
  | 'capeSway'
  | 'neckSway'
  | 'prop';

/** Klei/Bluey-style discrete stepped paw gesture variants (swapped on key acting beats, zero 60fps path reparsing!) */
export const PAW_GESTURE_IDS = [
  'rest',
  'wave',
  'fist',
  'clap',
  'cheek',
  'point',
  'guard',
] as const;

export type PawGestureId = (typeof PAW_GESTURE_IDS)[number];

export type HatEarMode = 'between' | 'front' | 'behind';

export type MouthStyleKind =
  | 'mammal'
  | 'cat'
  | 'canine'
  | 'panda_smile'
  | 'axolotl_wave'
  | 'beak_short'
  | 'beak_long';

export interface EyeSocket {
  /** Horizontal midpoint between left & right eyes (locked ~50 on front-facing mochi mannequin) */
  x: number;
  /** Vertical eye line (locked ~41.5..42.5 across all 6 fighters) */
  y: number;
  /** Center-to-center distance between left and right eye (canonical ~20) */
  eyeSpan: number;
  /** Left head silhouette X at eye level where left eyewear temple arm terminates cleanly (~28) */
  templeX: number;
  /** Right head silhouette X at eye level where right eyewear temple arm terminates cleanly (~72) */
  rightTempleX?: number;
  /** Natural eye-line roll angle in degrees (default 0) */
  angle: number;
  /** Base cartoon eye radius in SVG units (default 4.3) */
  eyeRadius?: number;
}

export interface HatSocket {
  /** Crown center X where hatband sits (locked ~50) */
  x: number;
  /** Crown Y where hatband meets top of head (locked ~21..22 for tall-hat headroom) */
  y: number;
  /** Width of the head across the hatband in SVG units (canonical ref = 32) */
  bandWidth: number;
  /** Resting tilt angle in degrees (default 0) */
  angle: number;
  /** Layering mode of ears relative to hatBack & hatFront */
  earMode: HatEarMode;
}

export interface NeckSocket {
  /** Center X of front neck seam (locked ~50) */
  x: number;
  /** Vertical neck seam right under head chin (canonical ~57.5) */
  y: number;
  /** Width across neck seam for bandanas, scarves & collars (canonical ref = 32) */
  width: number;
}

export interface TorsoSocket {
  /** Center X of the plump pear torso clothing envelope (canonical ref = 50) */
  x: number;
  /** Center Y of the torso clothing envelope (canonical ref = 71.5) */
  y: number;
  /** Width at plump mid-belly (canonical ref = 44) */
  width: number;
  /** Height from neck seam to lower belly hem (canonical ref = 31) */
  height: number;
}

export interface HandSocket {
  /** Grip X inside armFront (viewer's right arm) space (canonical ~75) */
  x: number;
  /** Grip Y inside armFront space (canonical ~71) */
  y: number;
  /** Natural grip rotation in degrees (canonical ~12) */
  angle?: number;
}

export interface BackSocket {
  /** Center-back anchor X for symmetric capes, wings, backpacks & jetpacks (canonical ~50) */
  x: number;
  /** Upper-back anchor Y (canonical ~58) */
  y: number;
}

export interface MouthSocket {
  x: number;
  y: number;
  scale?: number;
  kind?: MouthStyleKind;
}

export interface CharacterSockets {
  eyes: EyeSocket;
  hat: HatSocket;
  neck: NeckSocket;
  torso: TorsoSocket;
  handR: HandSocket;
  back: BackSocket;
  mouth?: MouthSocket;
}

export type BonePivotMap = Record<
  | 'hips'
  | 'torso'
  | 'head'
  | 'armBack'
  | 'forearmBack'
  | 'armFront'
  | 'forearmFront'
  | 'legBack'
  | 'legFront'
  | 'tail'
  | 'earBack'
  | 'earFront',
  Point2D
>;

export type BonePivotOverrides = Partial<BonePivotMap>;

/* -------------------------------------------------------------------------- */
/* Declarative Vector SVG Spec (Editable in Pure .ts Without JSX!)            */
/* -------------------------------------------------------------------------- */

export interface RigGradientStop {
  /** Stop offset in `[0, 1]` (or percentage string such as `'55%'`) */
  offset: number | string;
  color: string;
  opacity?: number;
}

export interface RigToneGradient {
  /** Warm upper-left lit tone (used for default 4-stop storybook cel ramp when `stops` is omitted) */
  lit: string;
  /** Core storybook mid-tone */
  base: string;
  /** Cool/warm cel bounce shadow tone */
  shadow: string;
  /** Optional custom linear gradient start/end coordinates (defaults to 0.16, 0.06 -> 0.86, 0.94) */
  x1?: number | string;
  y1?: number | string;
  x2?: number | string;
  y2?: number | string;
  /** Optional custom multi-stop ramp (e.g. vertical feathered fur fades on Fox ears/paws & Axolotl gills) */
  stops?: readonly RigGradientStop[];
}

export interface RigRadialGradient {
  cx: number | string;
  cy: number | string;
  r: number | string;
  fx?: number | string;
  fy?: number | string;
  stops: readonly RigGradientStop[];
}

/**
 * Semantic fill token resolved against the active character's warm muted palette
 * (or any explicit hex color / 'none').
 */
export type RigFillRef =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'marking'
  | 'cheek'
  | 'stroke'
  | 'none'
  | (string & {});

interface RigShapeCommon {
  fill?: RigFillRef;
  /** Optional custom linear gradient overriding `fill` (supports directional `x1..y2` & custom `stops`) */
  gradient?: RigToneGradient;
  /** Optional radial gradient overriding `fill` (soft feathered blush, crown glow, belly bounce light) */
  radialGradient?: RigRadialGradient;
  stroke?: RigFillRef;
  strokeWidth?: number;
  opacity?: number;
  lineCap?: 'round' | 'butt' | 'square';
  lineJoin?: 'round' | 'miter' | 'bevel';
  dashArray?: string;
  transform?: string;
  /** Omit this shape during solid-black #121212 Silhouette Audit (e.g. lens glints, inner washes) */
  skipInSilhouette?: boolean;
  /** Hide this shape when viewing the character's back during 360° turnarounds (e.g. front belly oval, chin cast shadow) */
  frontOnly?: boolean;
  /** Reveal this shape smoothly ONLY when viewing the character's back during 360° turnarounds (e.g. nape shadow, dorsal rim highlight) */
  backOnly?: boolean;
  /** Smoothly hide far-side cheek details (e.g. whiskers) when head turns toward that side during 360° spins */
  hideOnYawSide?: 'left' | 'right';
  /** Lock head marking onto the spherical 3D face plane (`snoutParallaxStyle`, rendered behind `FaceRig`) so eye masks/patches never drift off eyes on 360° spins */
  facePlane?: boolean;
}

export type RigShapeSpec =
  | (RigShapeCommon & { kind: 'path'; d: string })
  | (RigShapeCommon & { kind: 'circle'; cx: number; cy: number; r: number })
  | (RigShapeCommon & { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number })
  | (RigShapeCommon & { kind: 'rect'; x: number; y: number; width: number; height: number; rx?: number; ry?: number })
  | (RigShapeCommon & { kind: 'polygon'; points: string })
  | (RigShapeCommon & { kind: 'line'; x1: number; y1: number; x2: number; y2: number })
  | (RigShapeCommon & { kind: 'star'; cx: number; cy: number; outer: number; inner: number; tips?: number })
  | (RigShapeCommon & { kind: 'sparkle'; cx: number; cy: number; r: number })
  | {
      /** Warm cream highlight rim/pill (auto-stripped in Silhouette Audit) */
      kind: 'rim';
      d: string;
      stroke?: string;
      strokeWidth?: number;
      opacity?: number;
    }
  | {
      /** Nested SVG <G> group for clean parametric transforms in pure .ts files */
      kind: 'group';
      transform?: string;
      opacity?: number;
      skipInSilhouette?: boolean;
      frontOnly?: boolean;
      backOnly?: boolean;
      hideOnYawSide?: 'left' | 'right';
      facePlane?: boolean;
      children: readonly RigShapeSpec[];
    };

export interface RigPartRenderContext {
  palette: CharacterPalette;
  sockets: CharacterSockets;
  emotion: RigEmotionId;
  healthState: CreatureHealthState;
  silhouette: boolean;
}

/**
 * Any character or cosmetic vector part can be authored as a simple declarative
 * `RigShapeSpec[]` array (works cleanly in pure `.ts` files!) OR as a function
 * returning `RigShapeSpec[]` / `React.ReactNode` for reactive emotion/health details.
 */
export type RigPartContent =
  | readonly RigShapeSpec[]
  | ((ctx: RigPartRenderContext) => readonly RigShapeSpec[] | React.ReactNode);

/* -------------------------------------------------------------------------- */
/* Character Appearance Definition                                            */
/* -------------------------------------------------------------------------- */

export interface CharacterPalette {
  /** Warm upper-left sunlit coat/plumage highlight */
  lit: string;
  /** Core muted vintage storybook coat/plumage mid-tone */
  base: string;
  /** Soft bottom-right cel shadow tone */
  shadow: string;
  /** Secondary cream belly/muzzle/chest highlight */
  secondaryLit: string;
  /** Secondary cream belly/muzzle/chest base tone */
  secondary: string;
  /** Secondary soft cel shadow tone */
  secondaryShadow: string;
  /** Signature subtle accent tone */
  accent: string;
  /** Markings / stripes / dark paw dips / eye patches */
  marking: string;
  /** Dusty rose cheek blush & inner ear tone (canonical `#E68F88`) */
  cheek: string;
  /** Eye iris/line ink color (defaults to warm dark espresso `#231A16`) */
  iris?: string;
  /** Eyelid fill color during 3-step blink half-lid sweep */
  lidFill?: string;
  /** Set true when eyes sit on dark mask patches (Panda) so eyes get crisp high-contrast inversion */
  darkEyeMask?: boolean;
  /** Warm dark-espresso hand-inked outline color (canonical `#231A16`) */
  stroke: string;
}

export interface CharacterMotionProfile {
  breathCycleMs: number;
  breathIntensity: number;
  tailCycleMs: number;
  tailWagDeg: number;
  earSwayDeg: number;
  idleTiltDeg: number;
}

export type IdleQuirkKind =
  | 'tabby_purr_twitch'
  | 'fox_alert_flick'
  | 'panda_belly_rock'
  | 'penguin_waddle_flap'
  | 'corgi_double_bounce'
  | 'axolotl_gill_float'
  | 'turtle_shell_hunker'
  | 'tiger_ember_prowl'
  | 'pig_snout_wiggle'
  | 'raccoon_sneaky_sniff'
  | 'platypus_tail_paddle'
  | 'capybara_zen_sway'
  | 'sloth_cozy_doze'
  | 'hare_ear_beat_bob'
  | 'monkey_tail_swing';

/** Per-species retargeting multipliers so one shared animation library feels uniquely alive per animal! */
export interface PersonalityProfile {
  /** Global animation/idle tempo multiplier (Panda ~0.85 heavy, Corgi ~1.18 hyper) */
  tempoScale: number;
  /** Squash & stretch elasticity multiplier (0.8 sturdy .. 1.3 ultra-squishy mochi) */
  squashElasticity: number;
  /** Secondary spring stiffness multiplier for ears, hat, cape, neck */
  secondaryStiffness: number;
  /** Secondary spring damping multiplier */
  secondaryDamping: number;
  /** Species signature idle quirk */
  idleQuirk: IdleQuirkKind;
  /** Subtle additive resting head/body posture bias in degrees */
  defaultAdditiveTilt: number;
}

export interface RigFrondSpec {
  /** Local attachment pivot in 0..100 SVG space where this individual gill/feather/frond pivots */
  pivot: Point2D;
  /** Wave phase lag in radians relative to base gill sway (top leads -> mid -> bottom trails!) */
  phaseLag: number;
  /** Relative angular swing & spring responsiveness multiplier (default 1.0) */
  amplitude?: number;
  /** Declarative shapes for this single frond */
  shapes: readonly RigShapeSpec[];
}

export interface CharacterPartsDef {
  head: RigPartContent;
  /** Optional rear-of-head silhouette rendered cleanly at `|headYaw| > 0.85` during real 360° spins */
  headBack?: RigPartContent;
  markings?: RigPartContent;
  /** Viewer's LEFT ear (or Axolotl left 3 coral gill fronds) */
  earBack: RigPartContent;
  /** Viewer's RIGHT ear (or Axolotl right 3 coral gill fronds) */
  earFront: RigPartContent;
  /** Optional individually articulated viewer-LEFT fronds/feathers (up to 3, cascading spring wave!) */
  earFrondsBack?: readonly RigFrondSpec[];
  /** Optional individually articulated viewer-RIGHT fronds/feathers (up to 3, cascading spring wave!) */
  earFrondsFront?: readonly RigFrondSpec[];
  snoutOrBeak?: RigPartContent;
  /** Optional nose/beak highlight drawn cleanly above facial mouth */
  snoutOverlay?: RigPartContent;
  /** Optional 2-part articulated upper beak (Emperor Penguin opening mouth!) */
  beakUpper?: RigPartContent;
  /** Optional 2-part articulated lower beak (Emperor Penguin jaw hinge!) */
  beakLower?: RigPartContent;
  tail: RigPartContent;
  /** Optional dedicated 360° back-view tail anchored at center rump (50, 82) sweeping horizontally below the neckline */
  tailBack?: RigPartContent;
  /** Optional 3D foreshortened head-on back-view tail plume centered on rump (50, 80) for silky 180° crossover */
  tailBackCenter?: RigPartContent;
  torsoBase: RigPartContent;
  /** Viewer's LEFT upper arm (rounded shoulder cap; nests `forearmBack` when provided!) */
  armBack: RigPartContent;
  /** Optional viewer's LEFT articulated forearm + paw (child of `armBack` bone!) */
  forearmBack?: RigPartContent;
  /** Viewer's RIGHT upper arm (rounded shoulder cap; nests `forearmFront` -> `prop` when provided!) */
  armFront: RigPartContent;
  /** Optional viewer's RIGHT articulated forearm + paw (child of `armFront`; owns `prop` at `sockets.handR`!) */
  forearmFront?: RigPartContent;
  /** Optional Klei-style discrete gesture paw overrides for viewer's LEFT hand */
  pawGesturesBack?: Partial<Record<PawGestureId, RigPartContent>>;
  /** Optional Klei-style discrete gesture paw overrides for viewer's RIGHT hand */
  pawGesturesFront?: Partial<Record<PawGestureId, RigPartContent>>;
  /** Viewer's LEFT sitting paw / webbed foot / standing leg */
  legBack: RigPartContent;
  /** Viewer's RIGHT sitting paw / webbed foot / standing leg */
  legFront: RigPartContent;
}

export type LiveArmTipStyle =
  | 'salamander_3toe'
  | 'plush_paw'
  | 'flipper'
  | 'claw_3'
  | 'webbed_3'
  | 'tentacle_curl'
  | 'tendril';

/**
 * Live-deforming curved Bezier noodle arm specification (`LiveArmLayer.tsx`).
 * Replaces rigid 2-sticker pinned arm stubs & 1-frame paw swaps with a single unbroken
 * 60fps UI-thread spline sweep (`Shoulder -> Elbow -> Hand`) whose shoulder melts
 * seamlessly into the torso and whose paw/fingers morph smoothly with `pawOpen`.
 */
export interface LiveArmSpec {
  /** Horizontal shoulder offset from torso center x=50 (left = 50 - dx, right = 50 + dx) */
  shoulderDx: number;
  /** Vertical shoulder anchor in 0..100 SVG space */
  shoulderY: number;
  /** Upper-arm length from shoulder to elbow control point */
  upperLen: number;
  /** Forearm length from elbow control point to wrist/hand base */
  foreLen: number;
  /** Resting upper-arm outward angle from +Y down in degrees (positive = outward from torso) */
  restUpperDeg: number;
  /** Resting forearm bend angle relative to upper arm (negative = curls inward across belly) */
  restForeDeg: number;
  /** Tube half-width at shoulder, elbow, and wrist (0..100 SVG units) */
  shoulderRadius: number;
  elbowRadius: number;
  wristRadius: number;
  /** Organic live-morphing hand/paw/flipper tip style */
  tipStyle: LiveArmTipStyle;
  /** Primary arm skin/fur fill reference (default 'primary') */
  fill?: RigFillRef;
  /** Optional dipped paw-sock / cuff fill (e.g. Fox espresso socks, Corgi cream mitts) */
  tipAccentFill?: RigFillRef;
  /** Fraction of arm length from hand tip covered by dipped accent (0..0.75) */
  tipAccentFrac?: number;
  /** Hand-inked outline width (default 2.0) */
  strokeWidth?: number;
  /** Optional soft rosy palm pad when waving open */
  showPalmPad?: boolean;
  /** Optional resting pawOpen amount (0..1, default 0.35) */
  restPawOpen?: number;
  /** Optional base outward elevation angle in degrees (0=down, 90=horizontal, >90=upward wave; default 102, Axolotl 82 to clear lower gills) */
  baseOpenDeg?: number;
  /** Optional maximum upward cheer/throw elevation in degrees (default 132, Axolotl 104 to clear lower gills) */
  maxLiftDeg?: number;
  /** Optional bare resting drape angle in degrees (defaults to `-14` belly-tuck; set positive e.g. `26` for outward-draping penguin flippers!) */
  restBaseDeg?: number;
}

export interface CharacterAppearanceDef {
  id: RigCharacterId;
  name: RigCharacterName;
  tagline: string;
  icon: IconName;
  massClass: MassClass;
  /** Signature reference eye style used when `loadout.eyeStyle` is `'default'` */
  defaultEyeStyle: EyeStyleId;
  /** Resting cheek blush treatment (`'oval'` dusty rose blush vs Panda's 3 `'hashes'`) */
  cheekStyle?: CheekBlushStyle;
  motion: CharacterMotionProfile;
  /** Optional per-species cross-character animation personality multipliers (defaults provided in mannequin.ts) */
  personality?: Partial<PersonalityProfile>;
  palette: CharacterPalette;
  bodyScale: { x: number; y: number };
  sockets: CharacterSockets;
  pivots?: BonePivotOverrides;
  /** Close-up face crop anchor for circular HUD portrait badges (`closeup="face"`) */
  faceCrop: { cx: number; cy: number; scale: number };
  /** Optional live-deforming curved Bezier arm config (replaces rigid 2-sticker arms!) */
  liveArm?: LiveArmSpec;
  parts: CharacterPartsDef;
}

/* -------------------------------------------------------------------------- */
/* Cosmetics & Parametric Fitting Contracts                                   */
/* -------------------------------------------------------------------------- */

export const COSMETIC_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number];

export interface CosmeticColorSet {
  primary: string;
  secondary: string;
  accent: string;
  stroke?: string;
}

export interface CosmeticColorSwatch {
  id: string;
  name: string;
  colors: CosmeticColorSet;
}

export interface CosmeticRenderContext {
  sockets: CharacterSockets;
  colors: CosmeticColorSet;
  characterId: RigCharacterId;
  silhouette?: boolean;
  emotion?: RigEmotionId;
}

export type CosmeticLayerFn = (
  sockets: CharacterSockets,
  colors: CosmeticColorSet,
  characterId: RigCharacterId
) => readonly RigShapeSpec[];

export interface OutfitLayerRenderers {
  /** Main torso outfit piece (hoodie, explorer vest, tuxedo, knight tunic, robe) */
  torso?: CosmeticLayerFn;
  /** Viewer's LEFT sleeve moving with the `armBack` bone */
  armBack?: CosmeticLayerFn;
  /** Viewer's RIGHT sleeve moving with the `armFront` bone */
  armFront?: CosmeticLayerFn;
  /** Built-in outfit collar/drawstrings drawn at `sockets.neck` (below dedicated `neck` slot) */
  neck?: CosmeticLayerFn;
}

export type CosmeticAnimatedMode = 'spin_propeller' | 'lens_glint' | 'bob_float';

export interface CosmeticItemDef {
  id: string;
  name: string;
  slot: CosmeticSlot;
  tagline: string;
  category: string;
  icon?: IconName;
  defaultColors: CosmeticColorSet;
  swatches?: readonly CosmeticColorSwatch[];
  /** Every cosmetic in the Style Store is 100% free! */
  free: true;
  /** Back visual layer (hat back brim, cape/wings behind body, neck back-tie/wrap) */
  renderBack?: CosmeticLayerFn;
  /** Front visual layer (hat crown, eyewear, neck bandana/scarf/collar, prop in hand, cape clasp) */
  renderFront?: CosmeticLayerFn;
  /** Optional live-animated sub-layer (e.g. spinning Propeller Beanie blades or sweeping eyewear lens glint!) */
  renderAnimated?: CosmeticLayerFn;
  /** Animation behavior applied by SkeletalRigRenderer to `renderAnimated` */
  animatedMode?: CosmeticAnimatedMode;
  /** Optional SVG pivot anchor in 0..100 space for `renderAnimated` (e.g. propeller hub) */
  animatedAnchor?: (sockets: CharacterSockets) => Point2D;
  /** Multi-bone clothing layers for `slot === 'outfit'` */
  outfitLayers?: OutfitLayerRenderers;
  /** Secondary spring follow-through personality hint */
  physics?: 'rigid' | 'bouncy' | 'flowing' | 'floating';
  /** Suggested store preview emotion when equipping this item */
  previewEmotion?: RigEmotionId;
}

/* -------------------------------------------------------------------------- */
/* Reusable Cross-Character Emotes (2.5D + Articulated Limbs + Face + VFX)    */
/* -------------------------------------------------------------------------- */

export interface BonePose {
  /** Additive X translation in 0..100 SVG units */
  tx?: number;
  /** Additive Y translation in 0..100 SVG units */
  ty?: number;
  /** Additive rotation in degrees around the bone's anatomical pivot */
  rot?: number;
  /** Multiplicative X scale (default 1) */
  scaleX?: number;
  /** Multiplicative Y scale (default 1) */
  scaleY?: number;
}

/** 2.5D spherical head/torso parallax channels (supports both 3/4 turns [-1, 1] and full 360° spins [0..4]!) */
export interface VolumetricPose {
  /** 2.5D head yaw (`0` front, `±0.5` 3/4 turn, `±1` profile, `2` back-of-head, `4` full 360° spin!) */
  headYaw?: number;
  /** 2.5D head vertical pitch (`-1` looking up .. `+1` bowing down) */
  headPitch?: number;
  /** 2.5D torso/belly twist yaw (`-1..+1`) */
  bodyYaw?: number;
}

/** Continuous 60fps UI-thread facial acting channels layered cleanly inside `FaceRig` */
export interface FacePoseSpec {
  /** Continuous eyelid blink squeeze (`0` open .. `1` shut) */
  blink?: number;
  /** Eye gaze X target (`-1..+1`) */
  gazeX?: number;
  /** Eye gaze Y target (`-1..+1`) */
  gazeY?: number;
  /** Pupil scale (`0.65` shocked pinprick .. `1.28` joy dilation; default `1`) */
  pupilScale?: number;
  /** Left eyebrow vertical shift in SVG units (`-3` raised .. `+2` furrowed) */
  browLTy?: number;
  /** Left eyebrow roll angle in degrees */
  browLRot?: number;
  /** Right eyebrow vertical shift in SVG units */
  browRTy?: number;
  /** Right eyebrow roll angle in degrees */
  browRRot?: number;
  /** Continuous mouth open / laugh chatter / Penguin 2-part beak parting (`0..1`) */
  mouthOpen?: number;
  /** Mouth width multiplier (`0.7` narrow gasp .. `1.35` wide grin; default `1`) */
  mouthWidth?: number;
  /** Cheek push-up lift in SVG units (`0..2.2` on joyful smiles/squints) */
  cheekLift?: number;
  /** Eyewear nose-peek drop in SVG units (`0` seated .. `+3.5` peek over shades!) */
  eyewearPeek?: number;
}

export type RigVfxKind =
  | 'dust_puff'
  | 'smear_slash'
  | 'smear_wave'
  | 'music_notes'
  | 'sparkle_burst'
  | 'sweat_launch'
  | 'parry_flash'
  | 'heart_pop'
  | 'bubble_float';

export interface RigVfxCue {
  kind: RigVfxKind;
  side?: -1 | 0 | 1;
  color?: string;
}

export type EmoteEasingName =
  | 'linear'
  | 'easeInOut'
  | 'easeOut'
  | 'easeIn'
  | 'pop'
  | 'anticipate'
  | 'snapBack'
  | 'snap'
  | 'bounceOut'
  | 'arcHold'
  | 'gravityUp'
  | 'gravityDown'
  | 'snapOut'
  | 'overshootPop'
  | 'stepHold';

export interface EmoteKeyframe {
  /** Normalized progress along clip duration in [0, 1] */
  t: number;
  /** Transition easing curve from previous keyframe into this keyframe */
  easing?: EmoteEasingName;
  /** Optional facial emotion active from this keyframe onward */
  emotion?: RigEmotionId;
  /** Per-bone additive transforms (optional for face-only or volumetric-only beat keyframes!) */
  bones?: Partial<Record<RigBoneName, BonePose>>;
  /** Optional 2.5D volumetric head/body yaw & pitch targets */
  volumetric?: VolumetricPose;
  /** Optional continuous facial acting channels (blink, gaze, pupils, brows, mouth, cheeks, eyewearPeek) */
  face?: FacePoseSpec;
  /** Optional Klei-style discrete gesture paw swap for viewer's LEFT hand */
  pawL?: PawGestureId;
  /** Optional Klei-style discrete gesture paw swap for viewer's RIGHT hand */
  pawR?: PawGestureId;
  /** Optional world-space foot ground pin (`true` stays flat on floor during tilts; `false` frees foot to kick/step) */
  pinFootL?: boolean;
  pinFootR?: boolean;
  /** Optional rig-local cartoon VFX beat cue fired on this keyframe */
  vfx?: RigVfxCue;
}

export interface EmoteDef {
  id: string;
  name: string;
  tagline: string;
  /** Valid registered IconName from src/components/Icon.tsx */
  icon: IconName;
  durationMs: number;
  loop: boolean;
  defaultEmotion: RigEmotionId;
  /** Every emote in the Style Store is 100% free! */
  free: true;
  keyframes: readonly EmoteKeyframe[];
}

export interface SampledBonePose {
  tx: number;
  ty: number;
  rot: number;
  scaleX: number;
  scaleY: number;
}

export interface SampledVolumetricState {
  headYaw: number;
  headPitch: number;
  bodyYaw: number;
}

export interface SampledFaceState {
  blink: number;
  gazeX: number;
  gazeY: number;
  pupilScale: number;
  browLTy: number;
  browLRot: number;
  browRTy: number;
  browRRot: number;
  mouthOpen: number;
  mouthWidth: number;
  cheekLift: number;
  eyewearPeek: number;
}

export interface SampledEmoteState {
  emotion: RigEmotionId;
  bones: Record<RigBoneName, SampledBonePose>;
  volumetric: SampledVolumetricState;
  face: SampledFaceState;
  pawL: PawGestureId;
  pawR: PawGestureId;
  pinFootL: boolean;
  pinFootR: boolean;
  activeVfx: RigVfxCue | null;
}

/* -------------------------------------------------------------------------- */
/* Wardrobe Loadout & Catalog Contracts                                       */
/* -------------------------------------------------------------------------- */

export interface WardrobeLoadout {
  hat?: string | null;
  eyewear?: string | null;
  neck?: string | null;
  outfit?: string | null;
  cape?: string | null;
  prop?: string | null;
  /** Swappable eye style (`'default'` uses character's signature eyes) */
  eyeStyle?: EyeStyleSelection | null;
  /** Optional colorway swatch ID per cosmetic slot */
  swatches?: Partial<Record<CosmeticSlot, string>>;
  /** Optional favorite emote ID for quick triggering */
  favoriteEmoteId?: string | null;
}

export type CharacterWardrobeMap = Record<RigCharacterId, WardrobeLoadout>;

export interface WardrobeCatalog {
  characters: readonly CharacterAppearanceDef[];
  charactersById: Readonly<Record<RigCharacterId, CharacterAppearanceDef>>;
  cosmetics: readonly CosmeticItemDef[];
  bySlot: Readonly<Record<CosmeticSlot, readonly CosmeticItemDef[]>>;
  byId: Readonly<Record<string, CosmeticItemDef>>;
  eyeStyles: readonly EyeStyleDef[];
  eyeStylesById: Readonly<Record<EyeStyleId, EyeStyleDef>>;
  emotes: readonly EmoteDef[];
  emotesById: Readonly<Record<string, EmoteDef>>;
}

/* -------------------------------------------------------------------------- */
/* Renderer Props Contract                                                    */
/* -------------------------------------------------------------------------- */

export interface SkeletalRigRendererProps {
  /** Character appearance definition */
  character: CharacterAppearanceDef;
  /** Equipped cosmetics per slot (`hat`, `eyewear`, `neck`, `outfit`, `cape`, `prop`) */
  equipped?: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  /** Optional colorway overrides per cosmetic slot */
  colorOverrides?: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  /** Optional swappable Eye Style (`'default'` or explicit `EyeStyleId`) */
  eyeStyle?: EyeStyleSelection | null;
  /** Pixel width & height of the rendered stage (default 96) */
  size?: number;
  /** Explicit gameplay emotion override (takes priority over mood/reaction when set) */
  emotion?: RigEmotionId | null;
  /** Continuous gameplay ambient mood */
  mood?: FighterAmbientMood;
  /** Battle-wear health state */
  healthState?: CreatureHealthState;
  /** Active one-shot reaction event */
  reaction?: RigReactionEvent | null;
  /** Current match streak (fuels fired_up emotion & bigger cheer hops) */
  streak?: number;
  /** Active emote clip to play across the skeleton */
  emote?: EmoteDef | null;
  /** Incrementing nonce to re-trigger a non-looping emote cleanly */
  emotePlayId?: number;
  /** Optional normalized emote scrub position [0..1] for deterministic testing / screenshots */
  scrubEmoteProgress?: number;
  /** Whether animations run (default true) */
  animate?: boolean;
  /** Temporarily freeze the live animation loop without unmounting the skeletal rig (e.g., modal overlay open) */
  paused?: boolean;
  /** Battery-safe lightweight mode (zero frame loops; pure GPU withRepeat breathing) */
  lightweight?: boolean;
  /** Quiet mode: face expressions update, body motion stays calm */
  quiet?: boolean;
  /** Framing mode: 'full' renders full mochi body + cosmetics; 'face' zooms cleanly onto face + eyewear + hat */
  closeup?: 'full' | 'face';
  /** Solid #121212 Silhouette Audit mode */
  silhouette?: boolean;
  /** Optional warm muted grounding oval shadow below feet (default false so battle stage controls its own shadow) */
  showShadow?: boolean;
  /** Optional eye gaze target (-1..1) */
  gazeOffset?: Point2D;
  /** Optional manual blink stage override (0 open, 1 half, 2 shut) for deterministic snapshots */
  blinkStageOverride?: 0 | 1 | 2;
  /** Optional simulation playback speed multiplier (`1` normal, `0.25` slow-motion physics audit) */
  timeScale?: number;
  /** Optional testID */
  testID?: string;
}
