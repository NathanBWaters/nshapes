import type React from 'react';
import type { BiomeId } from '@/adventure/types';
import type { IconName } from '@/components/Icon';
import type { CreatureHealthState } from '@/utils/creatureAnimations';
import type { FighterAmbientMood, FighterReactionType } from '@/utils/fighterAnimations';
import type { HitTier, MassClass } from '@/utils/motion';

/* -------------------------------------------------------------------------- */
/* Canonical Playable Fighter IDs (15 Playable Fighters)                      */
/* -------------------------------------------------------------------------- */

export const RIG_CHARACTER_IDS = [
  'orange_tabby', 'sly_fox', 'panda', 'emperor_penguin', 'corgi', 'axolotl',
  'cairn_turtle', 'ember_tiger', 'plump_pig', 'bandit_raccoon', 'crafty_platypus',
  'chill_capybara', 'sleepy_sloth', 'march_hare', 'monkey',
] as const;

export type RigCharacterId = (typeof RIG_CHARACTER_IDS)[number];

export type RigCharacterName =
  | 'Orange Tabby' | 'Sly Fox' | 'Panda' | 'Emperor Penguin' | 'Corgi' | 'Axolotl'
  | 'Cairn Turtle' | 'Ember Tiger' | 'Plump Pig' | 'Bandit Raccoon' | 'Crafty Platypus'
  | 'Chill Capybara' | 'Sleepy Sloth' | 'March Hare' | 'Monkey';

export const CHARACTER_NAME_TO_RIG_ID: Readonly<Record<RigCharacterName, RigCharacterId>> = {
  'Orange Tabby': 'orange_tabby', 'Sly Fox': 'sly_fox', Panda: 'panda',
  'Emperor Penguin': 'emperor_penguin', Corgi: 'corgi', Axolotl: 'axolotl',
  'Cairn Turtle': 'cairn_turtle', 'Ember Tiger': 'ember_tiger', 'Plump Pig': 'plump_pig',
  'Bandit Raccoon': 'bandit_raccoon', 'Crafty Platypus': 'crafty_platypus',
  'Chill Capybara': 'chill_capybara', 'Sleepy Sloth': 'sleepy_sloth',
  'March Hare': 'march_hare', Monkey: 'monkey',
};

export const RIG_ID_TO_CHARACTER_NAME: Readonly<Record<RigCharacterId, RigCharacterName>> = {
  orange_tabby: 'Orange Tabby', sly_fox: 'Sly Fox', panda: 'Panda',
  emperor_penguin: 'Emperor Penguin', corgi: 'Corgi', axolotl: 'Axolotl',
  cairn_turtle: 'Cairn Turtle', ember_tiger: 'Ember Tiger', plump_pig: 'Plump Pig',
  bandit_raccoon: 'Bandit Raccoon', crafty_platypus: 'Crafty Platypus',
  chill_capybara: 'Chill Capybara', sleepy_sloth: 'Sleepy Sloth',
  march_hare: 'March Hare', monkey: 'Monkey',
};

/* -------------------------------------------------------------------------- */
/* Swappable Eye Styles, Emotions & Reactions                                 */
/* -------------------------------------------------------------------------- */

export const EYE_STYLE_IDS = [
  'happy_arcs', 'chill_lines', 'diamond_gleam', 'googly_wide', 'star_eyes',
  'spiral_swirl', 'plus_cross', 'sleepy_lids', 'target_rings', 'cozy_dots',
] as const;

export type EyeStyleId = (typeof EYE_STYLE_IDS)[number];
export type EyeStyleSelection = 'default' | EyeStyleId;

export interface EyeStyleDef {
  id: EyeStyleId;
  name: string;
  tagline: string;
  icon: IconName;
  blinkable: boolean;
  free: true;
}

export type CheekBlushStyle = 'oval' | 'hashes';

export const RIG_EMOTION_IDS = [
  'neutral', 'confident', 'focused', 'fired_up', 'urgent_sweat',
  'attack_fierce', 'counter_parry', 'shield_block', 'mistake_oops', 'phew_relief',
  'pain_wince', 'battered_grit', 'dizzy_ko', 'heal_bliss', 'powerup_hype',
  'aha_hint', 'pet_blush', 'ecstatic_joy', 'victory_proud', 'defeat_slump',
  'sleepy_doze', 'cool_shades', 'silly_blep',
] as const;

export type RigEmotionId = (typeof RIG_EMOTION_IDS)[number];
export type RigEmotionCategory = 'ambient' | 'combat' | 'feedback' | 'celebration' | 'playful';

export interface RigEmotionMeta {
  id: RigEmotionId;
  label: string;
  shortLabel: string;
  category: RigEmotionCategory;
  gameplayTrigger: string;
  accentColor: string;
  blinkable: boolean;
  poseBias?: {
    headTiltDeg?: number; torsoTiltDeg?: number; earTiltDeg?: number; squashY?: number;
    armLRotDeg?: number; foreLRotDeg?: number; armRRotDeg?: number; foreRRotDeg?: number;
  };
}

export type RigReactionType =
  | FighterReactionType
  | 'throw' | 'mistake' | 'parry' | 'perfect_parry' | 'block' | 'confident' | 'cool' | 'silly';

export interface RigReactionEvent {
  type: RigReactionType;
  id: number;
  tier?: HitTier;
  hitTier?: HitTier;
  releaseMs?: number;
}

export interface ResolveRigEmotionInput {
  overrideEmotion?: RigEmotionId | null;
  healthState?: CreatureHealthState;
  mood?: FighterAmbientMood;
  activeReaction?: RigReactionType | null;
  streak?: number;
  isParryWindow?: boolean;
  hasShield?: boolean;
}

/* -------------------------------------------------------------------------- */
/* Canonical 16-Bone Front-Facing Mochi Skeleton & Sockets (100x100)          */
/* -------------------------------------------------------------------------- */

export interface Point2D { x: number; y: number; }

export type RigBoneName =
  | 'hips' | 'torso' | 'head' | 'armBack' | 'forearmBack' | 'armFront' | 'forearmFront'
  | 'legBack' | 'legFront' | 'tail' | 'earBack' | 'earFront'
  | 'hatBounce' | 'capeSway' | 'neckSway' | 'prop';

export const PAW_GESTURE_IDS = ['rest', 'wave', 'fist', 'clap', 'cheek', 'point', 'guard'] as const;
export type PawGestureId = (typeof PAW_GESTURE_IDS)[number];
export type HatEarMode = 'between' | 'front' | 'behind';
export type MouthStyleKind = 'mammal' | 'cat' | 'canine' | 'panda_smile' | 'axolotl_wave' | 'beak_short' | 'beak_long';

export interface EyeSocket {
  x: number; y: number; eyeSpan: number; templeX: number; rightTempleX?: number; angle: number; eyeRadius?: number;
}
export interface HatSocket { x: number; y: number; bandWidth: number; angle: number; earMode: HatEarMode; }
export interface NeckSocket { x: number; y: number; width: number; }
export interface TorsoSocket { x: number; y: number; width: number; height: number; }
export interface HandSocket { x: number; y: number; angle?: number; }
export interface BackSocket { x: number; y: number; }
export interface MouthSocket { x: number; y: number; scale?: number; kind?: MouthStyleKind; }

export interface CharacterSockets {
  eyes: EyeSocket; hat: HatSocket; neck: NeckSocket; torso: TorsoSocket;
  handR: HandSocket; back: BackSocket; mouth?: MouthSocket;
}

export type BonePivotMap = Record<
  'hips' | 'torso' | 'head' | 'armBack' | 'forearmBack' | 'armFront' | 'forearmFront' | 'legBack' | 'legFront' | 'tail' | 'earBack' | 'earFront',
  Point2D
>;
export type BonePivotOverrides = Partial<BonePivotMap>;

/* -------------------------------------------------------------------------- */
/* Declarative Vector SVG Spec                                                */
/* -------------------------------------------------------------------------- */

export interface RigGradientStop { offset: number | string; color: string; opacity?: number; }

export interface RigToneGradient {
  lit: string; base: string; shadow: string;
  x1?: number | string; y1?: number | string; x2?: number | string; y2?: number | string;
  stops?: readonly RigGradientStop[];
}

export interface RigRadialGradient {
  cx: number | string; cy: number | string; r: number | string;
  fx?: number | string; fy?: number | string;
  stops: readonly RigGradientStop[];
}

export type RigFillRef = 'primary' | 'secondary' | 'accent' | 'marking' | 'cheek' | 'stroke' | 'none' | (string & {});

interface RigShapeCommon {
  fill?: RigFillRef;
  gradient?: RigToneGradient;
  radialGradient?: RigRadialGradient;
  stroke?: RigFillRef;
  strokeWidth?: number;
  opacity?: number;
  lineCap?: 'round' | 'butt' | 'square';
  lineJoin?: 'round' | 'miter' | 'bevel';
  dashArray?: string;
  transform?: string;
  skipInSilhouette?: boolean;
  frontOnly?: boolean;
  backOnly?: boolean;
  hideOnYawSide?: 'left' | 'right';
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
  | { kind: 'rim'; d: string; stroke?: string; strokeWidth?: number; opacity?: number }
  | {
      kind: 'group'; transform?: string; opacity?: number;
      skipInSilhouette?: boolean; frontOnly?: boolean; backOnly?: boolean;
      hideOnYawSide?: 'left' | 'right'; facePlane?: boolean;
      children: readonly RigShapeSpec[];
    };

export interface RigPartRenderContext {
  palette: CharacterPalette;
  sockets: CharacterSockets;
  emotion: RigEmotionId;
  healthState: CreatureHealthState;
  silhouette: boolean;
}

export type RigPartContent =
  | readonly RigShapeSpec[]
  | ((ctx: RigPartRenderContext) => readonly RigShapeSpec[] | React.ReactNode);

/* -------------------------------------------------------------------------- */
/* Character Appearance & Live Arm Definitions                                */
/* -------------------------------------------------------------------------- */

export interface CharacterPalette {
  lit: string; base: string; shadow: string;
  secondaryLit: string; secondary: string; secondaryShadow: string;
  accent: string; marking: string; cheek: string;
  iris?: string; lidFill?: string; darkEyeMask?: boolean;
  stroke: string;
}

export interface CharacterMotionProfile {
  breathCycleMs: number; breathIntensity: number; tailCycleMs: number;
  tailWagDeg: number; earSwayDeg: number; idleTiltDeg: number;
}

export type IdleQuirkKind =
  | 'tabby_purr_twitch' | 'fox_alert_flick' | 'panda_belly_rock' | 'penguin_waddle_flap'
  | 'corgi_double_bounce' | 'axolotl_gill_float' | 'turtle_shell_hunker' | 'tiger_ember_prowl'
  | 'pig_snout_wiggle' | 'raccoon_sneaky_sniff' | 'platypus_tail_paddle' | 'capybara_zen_sway'
  | 'sloth_cozy_doze' | 'hare_ear_beat_bob' | 'monkey_tail_swing';

export interface PersonalityProfile {
  tempoScale: number; squashElasticity: number; secondaryStiffness: number;
  secondaryDamping: number; idleQuirk: IdleQuirkKind; defaultAdditiveTilt: number;
}

export interface RigFrondSpec {
  pivot: Point2D; phaseLag: number; amplitude?: number; shapes: readonly RigShapeSpec[];
}

export interface CharacterPartsDef {
  head: RigPartContent; headBack?: RigPartContent; markings?: RigPartContent;
  earBack: RigPartContent; earFront: RigPartContent;
  earFrondsBack?: readonly RigFrondSpec[]; earFrondsFront?: readonly RigFrondSpec[];
  snoutOrBeak?: RigPartContent; snoutOverlay?: RigPartContent;
  beakUpper?: RigPartContent; beakLower?: RigPartContent;
  tail: RigPartContent; tailBack?: RigPartContent; tailBackCenter?: RigPartContent;
  torsoBase: RigPartContent;
  armBack: RigPartContent; forearmBack?: RigPartContent;
  armFront: RigPartContent; forearmFront?: RigPartContent;
  pawGesturesBack?: Partial<Record<PawGestureId, RigPartContent>>;
  pawGesturesFront?: Partial<Record<PawGestureId, RigPartContent>>;
  legBack: RigPartContent; legFront: RigPartContent;
}

export type LiveArmTipStyle = 'salamander_3toe' | 'plush_paw' | 'flipper' | 'claw_3' | 'webbed_3' | 'tentacle_curl' | 'tendril';

export interface LiveArmSpec {
  shoulderDx: number; shoulderY: number; upperLen: number; foreLen: number;
  restUpperDeg: number; restForeDeg: number;
  shoulderRadius: number; elbowRadius: number; wristRadius: number;
  tipStyle: LiveArmTipStyle;
  fill?: RigFillRef; tipAccentFill?: RigFillRef; tipAccentFrac?: number;
  strokeWidth?: number; showPalmPad?: boolean; restPawOpen?: number;
  baseOpenDeg?: number; maxLiftDeg?: number; restBaseDeg?: number;
}

export interface CharacterAppearanceDef {
  id: RigCharacterId; name: RigCharacterName; tagline: string; icon: IconName;
  massClass: MassClass; defaultEyeStyle: EyeStyleId; cheekStyle?: CheekBlushStyle;
  motion: CharacterMotionProfile; personality?: Partial<PersonalityProfile>;
  palette: CharacterPalette; bodyScale: { x: number; y: number };
  sockets: CharacterSockets; pivots?: BonePivotOverrides;
  faceCrop: { cx: number; cy: number; scale: number };
  liveArm?: LiveArmSpec; parts: CharacterPartsDef;
}

/* -------------------------------------------------------------------------- */
/* Cosmetics & Parametric Fitting Contracts                                   */
/* -------------------------------------------------------------------------- */

export const COSMETIC_SLOTS = ['hat', 'eyewear', 'neck', 'outfit', 'cape', 'prop'] as const;
export type CosmeticSlot = (typeof COSMETIC_SLOTS)[number];

export interface CosmeticColorSet { primary: string; secondary: string; accent: string; stroke?: string; }
export interface CosmeticColorSwatch { id: string; name: string; colors: CosmeticColorSet; }

export interface CosmeticRenderContext {
  sockets: CharacterSockets; colors: CosmeticColorSet; characterId: RigCharacterId;
  silhouette?: boolean; emotion?: RigEmotionId;
}

export type CosmeticLayerFn = (
  sockets: CharacterSockets, colors: CosmeticColorSet, characterId: RigCharacterId
) => readonly RigShapeSpec[];

export interface OutfitLayerRenderers {
  torso?: CosmeticLayerFn; armBack?: CosmeticLayerFn; armFront?: CosmeticLayerFn; neck?: CosmeticLayerFn;
}

export type CosmeticAnimatedMode = 'spin_propeller' | 'lens_glint' | 'bob_float';

export interface CosmeticItemDef {
  id: string; name: string; slot: CosmeticSlot; tagline: string; category: string;
  icon?: IconName; defaultColors: CosmeticColorSet; swatches?: readonly CosmeticColorSwatch[]; free: true;
  renderBack?: CosmeticLayerFn; renderFront?: CosmeticLayerFn; renderAnimated?: CosmeticLayerFn;
  animatedMode?: CosmeticAnimatedMode; animatedAnchor?: (sockets: CharacterSockets) => Point2D;
  outfitLayers?: OutfitLayerRenderers;
  physics?: 'rigid' | 'bouncy' | 'flowing' | 'floating';
  previewEmotion?: RigEmotionId;
  /** Painted in moving pieces by `src/heroes/living.ts`; it has no vector shapes and no colour choices. */
  living?: true;
}

/* -------------------------------------------------------------------------- */
/* Cross-Character Emotes & Sampled Pose Contracts                            */
/* -------------------------------------------------------------------------- */

export interface BonePose { tx?: number; ty?: number; rot?: number; scaleX?: number; scaleY?: number; }
export interface VolumetricPose { headYaw?: number; headPitch?: number; bodyYaw?: number; }

export interface FacePoseSpec {
  blink?: number; gazeX?: number; gazeY?: number; pupilScale?: number;
  browLTy?: number; browLRot?: number; browRTy?: number; browRRot?: number;
  mouthOpen?: number; mouthWidth?: number; cheekLift?: number; eyewearPeek?: number;
}

export type RigVfxKind =
  | 'dust_puff' | 'smear_slash' | 'smear_wave' | 'music_notes'
  | 'sparkle_burst' | 'sweat_launch' | 'parry_flash' | 'heart_pop' | 'bubble_float';

export interface RigVfxCue { kind: RigVfxKind; side?: -1 | 0 | 1; color?: string; }

export type EmoteEasingName =
  | 'linear' | 'easeInOut' | 'easeOut' | 'easeIn' | 'pop' | 'anticipate' | 'snapBack'
  | 'snap' | 'bounceOut' | 'arcHold' | 'gravityUp' | 'gravityDown' | 'snapOut' | 'overshootPop' | 'stepHold';

export interface EmoteKeyframe {
  t: number; easing?: EmoteEasingName; emotion?: RigEmotionId;
  bones?: Partial<Record<RigBoneName, BonePose>>;
  volumetric?: VolumetricPose; face?: FacePoseSpec;
  pawL?: PawGestureId; pawR?: PawGestureId;
  pinFootL?: boolean; pinFootR?: boolean; vfx?: RigVfxCue;
}

export interface EmoteDef {
  id: string; name: string; tagline: string; icon: IconName;
  durationMs: number; loop: boolean; defaultEmotion: RigEmotionId; free: true;
  keyframes: readonly EmoteKeyframe[];
}

export interface SampledBonePose { tx: number; ty: number; rot: number; scaleX: number; scaleY: number; }
export interface SampledVolumetricState { headYaw: number; headPitch: number; bodyYaw: number; }

export interface SampledFaceState {
  blink: number; gazeX: number; gazeY: number; pupilScale: number;
  browLTy: number; browLRot: number; browRTy: number; browRRot: number;
  mouthOpen: number; mouthWidth: number; cheekLift: number; eyewearPeek: number;
}

export interface SampledEmoteState {
  emotion: RigEmotionId;
  bones: Record<RigBoneName, SampledBonePose>;
  volumetric: SampledVolumetricState;
  face: SampledFaceState;
  pawL: PawGestureId; pawR: PawGestureId;
  pinFootL: boolean; pinFootR: boolean;
  activeVfx: RigVfxCue | null;
}

/* -------------------------------------------------------------------------- */
/* Wardrobe Loadout, Catalog & Renderer Props                                 */
/* -------------------------------------------------------------------------- */

export interface WardrobeLoadout {
  hat?: string | null; eyewear?: string | null; neck?: string | null;
  outfit?: string | null; cape?: string | null; prop?: string | null;
  eyeStyle?: EyeStyleSelection | null;
  swatches?: Partial<Record<CosmeticSlot, string>>;
  favoriteEmoteId?: string | null;
  /** A dyed coat of this hero (`src/heroes/coats.ts`), and an eye colour. Left out when natural. */
  coat?: string; iris?: string;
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

export type RigCadence = 'storybook' | 'smooth';
export type RigRestingFacing = 'front' | 'right';

export interface SkeletalRigRendererProps {
  character: CharacterAppearanceDef;
  equipped?: Partial<Record<CosmeticSlot, CosmeticItemDef | null>>;
  colorOverrides?: Partial<Record<CosmeticSlot, CosmeticColorSet | undefined>>;
  eyeStyle?: EyeStyleSelection | null;
  coat?: string | null;
  iris?: string | null;
  size?: number;
  biomeId?: BiomeId;
  cadence?: RigCadence;
  restingFacing?: RigRestingFacing;
  paperRim?: boolean;
  paperRimWidth?: number;
  lineBoil?: boolean;
  emotion?: RigEmotionId | null;
  mood?: FighterAmbientMood;
  healthState?: CreatureHealthState;
  reaction?: RigReactionEvent | null;
  streak?: number;
  emote?: EmoteDef | null;
  emotePlayId?: number;
  scrubEmoteProgress?: number;
  animate?: boolean;
  paused?: boolean;
  lightweight?: boolean;
  quiet?: boolean;
  closeup?: 'full' | 'face';
  silhouette?: boolean;
  showShadow?: boolean;
  shadowTestID?: string;
  gazeOffset?: Point2D;
  blinkStageOverride?: 0 | 1 | 2;
  timeScale?: number;
  testID?: string;
}
