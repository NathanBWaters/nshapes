import type React from 'react';
import type { IconName } from '@/components/Icon';
import type { CharacterName } from '@/types';
import type { CreatureHealthState } from '@/utils/creatureAnimations';
import type { FighterAmbientMood, FighterReactionType } from '@/utils/fighterAnimations';
import type { HitTier, MassClass } from '@/utils/motion';

/* -------------------------------------------------------------------------- */
/* Canonical Playable Fighter IDs                                             */
/* -------------------------------------------------------------------------- */

export const RIG_CHARACTER_IDS = [
  'orange_tabby',
  'sly_fox',
  'badger',
  'emperor_penguin',
  'corgi',
  'pelican',
] as const;

export type RigCharacterId = (typeof RIG_CHARACTER_IDS)[number];

export const CHARACTER_NAME_TO_RIG_ID: Readonly<Record<CharacterName, RigCharacterId>> = {
  'Orange Tabby': 'orange_tabby',
  'Sly Fox': 'sly_fox',
  Badger: 'badger',
  'Emperor Penguin': 'emperor_penguin',
  Corgi: 'corgi',
  Pelican: 'pelican',
};

export const RIG_ID_TO_CHARACTER_NAME: Readonly<Record<RigCharacterId, CharacterName>> = {
  orange_tabby: 'Orange Tabby',
  sly_fox: 'Sly Fox',
  badger: 'Badger',
  emperor_penguin: 'Emperor Penguin',
  corgi: 'Corgi',
  pelican: 'Pelican',
};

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
/* Canonical Skeleton & Parametric Sockets (100x100 ViewBox)                  */
/* -------------------------------------------------------------------------- */

export interface Point2D {
  x: number;
  y: number;
}

export type RigBoneName =
  | 'hips'
  | 'torso'
  | 'head'
  | 'armBack'
  | 'armFront'
  | 'legBack'
  | 'legFront'
  | 'tail'
  | 'earBack'
  | 'earFront'
  | 'hatBounce'
  | 'capeSway'
  | 'prop';

export type HatEarMode = 'between' | 'front' | 'behind';

export type MouthStyleKind = 'mammal' | 'cat' | 'canine' | 'beak_short' | 'beak_long';

export interface EyeSocket {
  /** Horizontal midpoint between left & right eyes (0..100 space, shifted right for 3/4 view) */
  x: number;
  /** Vertical eye line (0..100 space) */
  y: number;
  /** Center-to-center distance between left and right eye (e.g. 14 Pelican, 17 Fox, 21 Badger) */
  eyeSpan: number;
  /** Left/rear head silhouette X at eye level where eyewear temple arms terminate cleanly */
  templeX: number;
  /** Optional right/front head edge X for visors/goggles */
  rightTempleX?: number;
  /** Natural eye-line roll angle in degrees (default 0) */
  angle: number;
  /** Base cartoon eye radius in SVG units (default 4.1) */
  eyeRadius?: number;
}

export interface HatSocket {
  /** Crown center X where hatband sits (0..100 space) */
  x: number;
  /** Crown Y where hatband meets the top of the head */
  y: number;
  /** Width of the head across the hatband in SVG units (canonical ref = 30) */
  bandWidth: number;
  /** Resting tilt angle in degrees (negative tilts slightly back-left, positive forward-right) */
  angle: number;
  /** Layering mode of ears relative to hatBack & hatFront */
  earMode: HatEarMode;
}

export interface NeckSocket {
  x: number;
  y: number;
  width: number;
}

export interface TorsoSocket {
  /** Center X of the torso clothing envelope (canonical ref = 50) */
  x: number;
  /** Center Y of the torso clothing envelope (canonical ref = 69.5) */
  y: number;
  /** Width at chest/belly (canonical ref = 28) */
  width: number;
  /** Height from neck to waist hem (canonical ref = 22) */
  height: number;
}

export interface HandSocket {
  /** Grip X inside armFront space */
  x: number;
  /** Grip Y inside armFront space */
  y: number;
  /** Natural grip rotation in degrees */
  angle?: number;
}

export interface BackSocket {
  /** Upper-back anchor X for capes, wings, backpacks & jetpacks */
  x: number;
  /** Upper-back anchor Y */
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
  'hips' | 'torso' | 'head' | 'armBack' | 'armFront' | 'legBack' | 'legFront' | 'tail' | 'earBack' | 'earFront',
  Point2D
>;

export type BonePivotOverrides = Partial<BonePivotMap>;

/* -------------------------------------------------------------------------- */
/* Declarative Vector SVG Spec (Editable in Pure .ts Without JSX!)            */
/* -------------------------------------------------------------------------- */

export interface RigToneGradient {
  /** Warm upper-left lit tone */
  lit: string;
  /** Core storybook mid-tone */
  base: string;
  /** Cool bottom-right bounce shadow tone */
  shadow: string;
}

/**
 * Semantic fill token resolved against the active character's 2-tone storybook palette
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
  /** Optional custom 3-stop overhead directional gradient overriding `fill` */
  gradient?: RigToneGradient;
  stroke?: RigFillRef;
  strokeWidth?: number;
  opacity?: number;
  lineCap?: 'round' | 'butt' | 'square';
  lineJoin?: 'round' | 'miter' | 'bevel';
  dashArray?: string;
  transform?: string;
  /** Omit this shape during solid-black #121212 Silhouette Audit (e.g. lens glints, inner washes) */
  skipInSilhouette?: boolean;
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
      /** Warm upper-left sunlit rim highlight stroke (auto-stripped in Silhouette Audit) */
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
  /** Core coat/plumage mid-tone */
  base: string;
  /** Cool bottom-right coat/plumage shadow */
  shadow: string;
  /** Secondary belly/muzzle/chest sunlit tone */
  secondaryLit: string;
  /** Secondary belly/muzzle/chest base tone */
  secondary: string;
  /** Secondary shadow tone */
  secondaryShadow: string;
  /** Signature accent (collar, crest, belt buckle, mystic trim) */
  accent: string;
  /** Markings / stripes / dark tips */
  marking: string;
  /** Warm pink nose / tongue / cheek highlight */
  cheek: string;
  /** Eye iris color (defaults to #383838) */
  iris?: string;
  /** Eyelid color during 3-step blink half-lid sweep */
  lidFill?: string;
  /** Set true when eyes sit on dark mask fur (e.g. Badger) so eyes get a crisp white sclera rim */
  darkEyeMask?: boolean;
  /** Ink outline color (defaults to #383838) */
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

export interface CharacterPartsDef {
  head: RigPartContent;
  markings?: RigPartContent;
  earBack: RigPartContent;
  earFront: RigPartContent;
  snoutOrBeak?: RigPartContent;
  /** Optional nose/upper-bill highlight drawn above facial mouth (for layered depth) */
  snoutOverlay?: RigPartContent;
  tail: RigPartContent;
  torsoBase: RigPartContent;
  armBack: RigPartContent;
  armFront: RigPartContent;
  legBack: RigPartContent;
  legFront: RigPartContent;
}

export interface CharacterAppearanceDef {
  id: RigCharacterId;
  name: CharacterName;
  tagline: string;
  icon: IconName;
  massClass: MassClass;
  motion: CharacterMotionProfile;
  palette: CharacterPalette;
  bodyScale: { x: number; y: number };
  sockets: CharacterSockets;
  pivots?: BonePivotOverrides;
  /** Close-up face crop anchor for circular HUD portrait badges (`closeup="face"`) */
  faceCrop: { cx: number; cy: number; scale: number };
  parts: CharacterPartsDef;
}

/* -------------------------------------------------------------------------- */
/* Cosmetics & Parametric Fitting Contracts                                   */
/* -------------------------------------------------------------------------- */

export const COSMETIC_SLOTS = ['hat', 'eyewear', 'outfit', 'cape', 'prop'] as const;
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
  /** Main torso outfit piece (hoodie body, tuxedo jacket, armor cuirass, robe) */
  torso?: CosmeticLayerFn;
  /** Far/left sleeve moving with the armBack bone */
  armBack?: CosmeticLayerFn;
  /** Near/right sleeve moving with the armFront bone */
  armFront?: CosmeticLayerFn;
  /** Neck collar, bowtie, drawstrings, scarf knot, or hood rim */
  neck?: CosmeticLayerFn;
}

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
  /** Back visual layer (hat back brim behind ears, cape/wings behind torso, prop grip back) */
  renderBack?: CosmeticLayerFn;
  /** Front visual layer (hat crown/front brim, eyewear over face, prop in hand, cape clasp/straps) */
  renderFront?: CosmeticLayerFn;
  /** Multi-bone clothing layers for `slot === 'outfit'` */
  outfitLayers?: OutfitLayerRenderers;
  /** Secondary spring follow-through personality hint */
  physics?: 'rigid' | 'bouncy' | 'flowing' | 'floating';
  /** Suggested store preview emotion when equipping this item */
  previewEmotion?: RigEmotionId;
}

/* -------------------------------------------------------------------------- */
/* Reusable Cross-Character Emotes                                            */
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

export type EmoteEasingName =
  | 'linear'
  | 'easeInOut'
  | 'easeOut'
  | 'easeIn'
  | 'pop'
  | 'anticipate'
  | 'snapBack';

export interface EmoteKeyframe {
  /** Normalized progress along clip duration in [0, 1] */
  t: number;
  /** Transition easing curve from previous keyframe into this keyframe */
  easing?: EmoteEasingName;
  /** Optional facial emotion active from this keyframe onward */
  emotion?: RigEmotionId;
  /** Per-bone additive transforms */
  bones: Partial<Record<RigBoneName, BonePose>>;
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

export interface SampledEmoteState {
  emotion: RigEmotionId;
  bones: Record<RigBoneName, SampledBonePose>;
}

/* -------------------------------------------------------------------------- */
/* Wardrobe Loadout & Catalog Contracts                                       */
/* -------------------------------------------------------------------------- */

export interface WardrobeLoadout {
  hat?: string | null;
  eyewear?: string | null;
  outfit?: string | null;
  cape?: string | null;
  prop?: string | null;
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
  emotes: readonly EmoteDef[];
  emotesById: Readonly<Record<string, EmoteDef>>;
}

/* -------------------------------------------------------------------------- */
/* Renderer Props Contract                                                    */
/* -------------------------------------------------------------------------- */

export interface SkeletalRigRendererProps {
  /** Character appearance definition OR canonical ID/Name when catalog lookup is wired */
  character: CharacterAppearanceDef;
  /** Equipped cosmetics (either resolved defs or IDs resolved via catalog/prop) */
  equipped?: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  /** Optional colorway overrides per cosmetic slot */
  colorOverrides?: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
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
  /** Battery-safe lightweight mode (zero frame loops; pure GPU withRepeat breathing) */
  lightweight?: boolean;
  /** Quiet mode: face expressions update, body motion stays calm */
  quiet?: boolean;
  /** Framing mode: 'full' renders full chibi body + cosmetics; 'face' zooms cleanly onto face + eyewear + hat */
  closeup?: 'full' | 'face';
  /** Solid #121212 Silhouette Audit mode */
  silhouette?: boolean;
  /** Optional subtle grounding contact shadow below feet (default false so callers control stage shadow) */
  showShadow?: boolean;
  /** Optional eye gaze target (-1..1) */
  gazeOffset?: Point2D;
  /** Optional manual blink stage override (0 open, 1 half, 2 shut) for deterministic snapshots */
  blinkStageOverride?: 0 | 1 | 2;
  /** Optional testID */
  testID?: string;
}
