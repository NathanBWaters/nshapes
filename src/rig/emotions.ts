import type { IconName } from '@/components/Icon';
import { COLORS } from '@/utils/colors';
import type { FighterExpression } from '@/utils/fighterAnimations';
import { indexById } from './shapeDsl';
import {
  EYE_STYLE_IDS, RIG_EMOTION_IDS,
  type CharacterAppearanceDef, type EyeStyleDef, type EyeStyleId, type EyeStyleSelection,
  type ResolveRigEmotionInput, type RigEmotionCategory, type RigEmotionId,
  type RigEmotionMeta, type RigReactionType,
} from './types';

/* -------------------------------------------------------------------------- */
/* 10 Swappable Mashimaro / Mochi Eye Styles (100% Free in Style Store!)      */
/* -------------------------------------------------------------------------- */

const eyeStyle = (id: EyeStyleId, name: string, tagline: string, icon: IconName): EyeStyleDef => ({
  id, name, tagline, icon, blinkable: true, free: true,
});

export const EYE_STYLES: readonly EyeStyleDef[] = [
  eyeStyle('happy_arcs', 'Happy Arcs', 'Cozy smiling ^ ^ crescents (Fox signature)', 'caro-asercion/fox'),
  eyeStyle('chill_lines', 'Chill Lines', 'Unbothered cozy - - lines (Tabby signature)', 'lorc/cat'),
  eyeStyle('diamond_gleam', 'Diamond Gleam', 'Bold white sparkle diamonds (Panda signature)', 'lorc/crystal-shine'),
  eyeStyle('googly_wide', 'Googly Wide', 'Playful wide round peepers (Penguin signature)', 'delapouite/penguin'),
  eyeStyle('star_eyes', 'Star Eyes', 'Chunky hand-inked stars (Corgi signature)', 'lorc/flat-star'),
  eyeStyle('spiral_swirl', 'Dreamy Swirls', 'Hypnotic double-loop spirals (Axolotl signature)', 'lorc/star-swirl'),
  eyeStyle('plus_cross', 'Plush Cross', 'Chunky stitched + + button eyes', 'lorc/cross-mark'),
  eyeStyle('sleepy_lids', 'Sleepy Lids', 'Cozy heavy half-lidded chill gaze', 'caro-asercion/sloth'),
  eyeStyle('target_rings', 'Target Rings', 'Quirky wide bullseye frog peepers', 'lorc/frog'),
  eyeStyle('cozy_dots', 'Cozy Dots', 'Classic plush button eyes with warm glint', 'delapouite/sparkles'),
] as const;

export const EYE_STYLES_BY_ID: Readonly<Record<EyeStyleId, EyeStyleDef>> = indexById(EYE_STYLES) as Readonly<Record<EyeStyleId, EyeStyleDef>>;

export function getEyeStyleById(id?: string | null): EyeStyleDef | null {
  if (!id || id === 'default') return null;
  return (EYE_STYLES_BY_ID as Record<string, EyeStyleDef | undefined>)[id] ?? null;
}

export function isValidEyeStyleId(id?: string | null): id is EyeStyleId {
  return Boolean(id && (EYE_STYLE_IDS as readonly string[]).includes(id));
}

export function resolveEyeStyle(
  character: Pick<CharacterAppearanceDef, 'defaultEyeStyle'>,
  selection?: EyeStyleSelection | null
): EyeStyleId {
  if (!selection || selection === 'default') return character.defaultEyeStyle;
  return isValidEyeStyleId(selection) ? selection : character.defaultEyeStyle;
}

/* -------------------------------------------------------------------------- */
/* Complete Gameplay Emotion Taxonomy (23 Expressive States)                  */
/* -------------------------------------------------------------------------- */

const emo = (
  id: RigEmotionId, label: string, shortLabel: string, category: RigEmotionCategory,
  gameplayTrigger: string, accentColor: string, blinkable: boolean, poseBias?: RigEmotionMeta['poseBias']
): RigEmotionMeta =>
  poseBias
    ? { id, label, shortLabel, category, gameplayTrigger, accentColor, blinkable, poseBias }
    : { id, label, shortLabel, category, gameplayTrigger, accentColor, blinkable };

export const EMOTION_META: Readonly<Record<RigEmotionId, RigEmotionMeta>> = {
  neutral: emo('neutral', 'Calm & Ready', 'Calm', 'ambient', 'Default living idle showcasing your equipped Eye Style', '#4A8E86', true),
  confident: emo('confident', 'Confident Smirk', 'Smug', 'ambient', '2-Match combo momentum or winning position', '#D97B3E', true,
    { headTiltDeg: -8, torsoTiltDeg: -4, earTiltDeg: -6, armLRotDeg: 18, foreLRotDeg: -16, armRRotDeg: -66, foreRRotDeg: 38 }),
  focused: emo('focused', 'Locked In', 'Focus', 'ambient', '1–2 cards selected while lining up a Match', '#4A8E86', true,
    { headTiltDeg: 6, torsoTiltDeg: 4, earTiltDeg: -9, squashY: 0.96, armLRotDeg: 28, foreLRotDeg: -30, armRRotDeg: -20, foreRRotDeg: 22 }),
  fired_up: emo('fired_up', 'Fired Up Streak', 'Streak', 'combat', '3+ consecutive Matches in the zone', '#D96B27', true,
    { headTiltDeg: 4, torsoTiltDeg: 2, earTiltDeg: -9, squashY: 1.05, armLRotDeg: 102, foreLRotDeg: 120, armRRotDeg: -86, foreRRotDeg: -104 }),
  urgent_sweat: emo('urgent_sweat', 'Clock Panic', 'Panic', 'feedback', 'Under 10s left and foe still standing', COLORS.redSurface, false,
    { headTiltDeg: -6, torsoTiltDeg: -3, earTiltDeg: 10, squashY: 0.94, armLRotDeg: 98, foreLRotDeg: 118, armRRotDeg: -22, foreRRotDeg: 28 }),
  attack_fierce: emo('attack_fierce', 'Fierce Strike', 'Strike', 'combat', 'Throwing a valid Match at the enemy', COLORS.orangeSurface, false,
    { headTiltDeg: 6, torsoTiltDeg: 5, earTiltDeg: -10, squashY: 1.05 }),
  counter_parry: emo('counter_parry', 'Counter Parry!', 'Parry', 'combat', 'Landing a Counter-Match or golden Perfect Parry', '#E5B234', false,
    { headTiltDeg: -5, torsoTiltDeg: 4, earTiltDeg: -11, squashY: 1.06 }),
  shield_block: emo('shield_block', 'Shield Block', 'Block', 'combat', 'Bracing against an enemy windup or blocking a hit', COLORS.tealSurface, false,
    { headTiltDeg: -3, torsoTiltDeg: -4, earTiltDeg: 6, squashY: 0.93 }),
  mistake_oops: emo('mistake_oops', 'Oops! Mistake', 'Oops', 'feedback', 'Invalid Match tap / pattern miss', '#D9635B', false,
    { headTiltDeg: -8, torsoTiltDeg: -4, earTiltDeg: 12, squashY: 0.94, armLRotDeg: 26, foreLRotDeg: -28, armRRotDeg: -16, foreRRotDeg: 18 }),
  phew_relief: emo('phew_relief', 'Phew! Close Call', 'Phew', 'feedback', 'Close call blocked by an Overshield or narrow escape', '#4A8E86', false,
    { headTiltDeg: 7, torsoTiltDeg: -2, earTiltDeg: 4, squashY: 0.98 }),
  pain_wince: emo('pain_wince', 'Ouch! Hit Wince', 'Ouch', 'feedback', 'Taking damage from enemy attack, bomb, or thorns', COLORS.redSurface, false,
    { headTiltDeg: -7, torsoTiltDeg: -6, earTiltDeg: 13, squashY: 0.91, armLRotDeg: 28, foreLRotDeg: -30, armRRotDeg: -18, foreRRotDeg: 20 }),
  battered_grit: emo('battered_grit', 'Battered Grit', 'Grit', 'combat', 'Low Hearts (battered or critical) refusing to quit', COLORS.orangeSurface, true,
    { headTiltDeg: -3, torsoTiltDeg: -3, earTiltDeg: 5, squashY: 0.96 }),
  dizzy_ko: emo('dizzy_ko', 'Dizzy KO', 'KO', 'feedback', '0 Hearts knocked out', '#5B4D46', false,
    { headTiltDeg: -10, torsoTiltDeg: -7, earTiltDeg: 15, squashY: 0.9 }),
  heal_bliss: emo('heal_bliss', 'Heal Bliss', 'Heal', 'celebration', 'Restoring Hearts via healing card, weapon, or co-op gift', '#4A8E86', false,
    { headTiltDeg: 5, earTiltDeg: -4, squashY: 1.04 }),
  powerup_hype: emo('powerup_hype', 'Power-Up Hype', 'Hype', 'celebration', 'Level-up, weapon pickup, or Evolution awakening', '#E5B234', false,
    { headTiltDeg: -3, earTiltDeg: -12, squashY: 1.06 }),
  aha_hint: emo('aha_hint', 'Aha! Hint Spark', 'Aha!', 'feedback', 'Hint spotted a hidden Match on the board', '#E5B234', true,
    { headTiltDeg: 10, earTiltDeg: -10, squashY: 1.03 }),
  pet_blush: emo('pet_blush', 'Pet Blush', 'Blush', 'playful', 'Tapped / petted by the player', '#DF7A73', false,
    { headTiltDeg: 7, earTiltDeg: -5, squashY: 0.94 }),
  ecstatic_joy: emo('ecstatic_joy', 'Ecstatic Joy!', 'Joy', 'celebration', 'Valid Match, mega-match cascade, or 5x pet zoomie', '#E5B234', false,
    { headTiltDeg: -5, torsoTiltDeg: 2, earTiltDeg: -13, squashY: 1.06, armLRotDeg: 86, foreLRotDeg: 102, armRRotDeg: -12, foreRRotDeg: -14 }),
  victory_proud: emo('victory_proud', 'Victory Proud', 'Win', 'celebration', 'Round victory or boss defeated', '#E5B234', false,
    { headTiltDeg: -5, torsoTiltDeg: -2, earTiltDeg: -10, squashY: 1.05, armLRotDeg: 64, foreLRotDeg: -38, armRRotDeg: -62, foreRRotDeg: -82 }),
  defeat_slump: emo('defeat_slump', 'Defeat Slump', 'Sad', 'feedback', 'Time-out defeat or trapped in an Abduction Pod', '#6D7682', false,
    { headTiltDeg: -8, torsoTiltDeg: -6, earTiltDeg: 12, squashY: 0.93 }),
  sleepy_doze: emo('sleepy_doze', 'Sleepy Doze', 'Sleepy', 'ambient', 'No board interaction for 8+ seconds', '#6D7682', false,
    { headTiltDeg: 8, torsoTiltDeg: 4, earTiltDeg: 13, squashY: 0.95, armLRotDeg: -10, foreLRotDeg: 0, armRRotDeg: 14, foreRRotDeg: 0 }),
  cool_shades: emo('cool_shades', 'Too Cool', 'Cool', 'playful', 'Cool Shades Flex emote or styling shades in Style Store', '#3B312B', true,
    { headTiltDeg: -6, torsoTiltDeg: -3, earTiltDeg: -3 }),
  silly_blep: emo('silly_blep', 'Silly Blep', 'Blep', 'playful', 'Playful emote or cheeky Style Store pose', '#DF7A73', false,
    { headTiltDeg: 9, earTiltDeg: -6 }),
};

export const EMOTION_LIST: readonly RigEmotionMeta[] = RIG_EMOTION_IDS.map((id) => EMOTION_META[id]);

export const RIG_REACTION_HOLD_MS: Readonly<Record<RigReactionType, number>> = {
  joy: 940, ecstatic: 1200, pain: 680, relief: 950, heal: 950, powerup: 1050,
  hint: 800, pet: 750, dizzy_joy: 1250, entrance: 750, throw: 880, mistake: 920,
  parry: 950, perfect_parry: 1150, block: 820, confident: 900, cool: 950, silly: 950,
};

const LEGACY_TO_EMOTION: Partial<Record<FighterExpression, RigEmotionId>> = {
  happy: 'ecstatic_joy', starry: 'powerup_hype', wince: 'pain_wince', relieved: 'phew_relief',
  eager: 'focused', panic: 'urgent_sweat', sleepy: 'sleepy_doze', determined: 'confident',
  bruised_grit: 'battered_grit', ko: 'dizzy_ko', sad: 'defeat_slump', blush: 'pet_blush', aha: 'aha_hint',
};

export function legacyExpressionToEmotion(expression: FighterExpression): RigEmotionId {
  return LEGACY_TO_EMOTION[expression] ?? 'neutral';
}

const REACTION_TO_EMOTION: Readonly<Record<RigReactionType, RigEmotionId>> = {
  parry: 'counter_parry', perfect_parry: 'counter_parry', block: 'shield_block', mistake: 'mistake_oops',
  throw: 'attack_fierce', pain: 'pain_wince', relief: 'phew_relief', heal: 'heal_bliss',
  powerup: 'powerup_hype', hint: 'aha_hint', pet: 'pet_blush',
  joy: 'ecstatic_joy', ecstatic: 'ecstatic_joy', dizzy_joy: 'ecstatic_joy',
  confident: 'confident', entrance: 'confident', cool: 'cool_shades', silly: 'silly_blep',
};

const MOOD_TO_EMOTION: Partial<Record<NonNullable<ResolveRigEmotionInput['mood']>, RigEmotionId>> = {
  victory: 'victory_proud', defeat: 'defeat_slump', urgent: 'urgent_sweat',
  anticipation: 'focused', sleepy: 'sleepy_doze',
};

export function resolveRigEmotion(input: ResolveRigEmotionInput): RigEmotionId {
  const { overrideEmotion, healthState = 'pristine', mood = 'idle', activeReaction = null, streak = 0, isParryWindow = false, hasShield = false } = input;
  if (overrideEmotion) return overrideEmotion;
  if (healthState === 'knocked_out' && activeReaction !== 'heal') return 'dizzy_ko';
  if (activeReaction) return REACTION_TO_EMOTION[activeReaction];
  const moodEmo = MOOD_TO_EMOTION[mood];
  if (moodEmo) return moodEmo;
  if (isParryWindow) return hasShield ? 'shield_block' : 'focused';
  if (mood === 'streak' || streak >= 3) return 'fired_up';
  if (mood === 'curious') return 'focused';
  if (streak === 2) return 'confident';
  if (healthState === 'critical' || healthState === 'battered') return 'battered_grit';
  if (healthState === 'scuffed') return 'confident';
  return 'neutral';
}

export function isEmotionBlinkable(emotion: RigEmotionId): boolean {
  return EMOTION_META[emotion].blinkable;
}
