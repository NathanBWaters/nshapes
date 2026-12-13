import { COLORS } from '@/utils/colors';
import type { FighterExpression } from '@/utils/fighterAnimations';
import {
  CharacterAppearanceDef,
  EYE_STYLE_IDS,
  EyeStyleDef,
  EyeStyleId,
  EyeStyleSelection,
  RIG_EMOTION_IDS,
  ResolveRigEmotionInput,
  RigEmotionId,
  RigEmotionMeta,
  RigReactionType,
} from './types';

/* -------------------------------------------------------------------------- */
/* 10 Swappable Mashimaro / Mochi Eye Styles (100% Free in Style Store!)      */
/* -------------------------------------------------------------------------- */

export const EYE_STYLES: readonly EyeStyleDef[] = [
  {
    id: 'happy_arcs',
    name: 'Happy Arcs',
    tagline: 'Cozy smiling ^ ^ crescents (Fox signature)',
    icon: 'caro-asercion/fox',
    blinkable: true,
    free: true,
  },
  {
    id: 'chill_lines',
    name: 'Chill Lines',
    tagline: 'Unbothered cozy - - lines (Tabby signature)',
    icon: 'lorc/cat',
    blinkable: true,
    free: true,
  },
  {
    id: 'diamond_gleam',
    name: 'Diamond Gleam',
    tagline: 'Bold white sparkle diamonds (Panda signature)',
    icon: 'lorc/crystal-shine',
    blinkable: true,
    free: true,
  },
  {
    id: 'googly_wide',
    name: 'Googly Wide',
    tagline: 'Playful wide round peepers (Penguin signature)',
    icon: 'delapouite/penguin',
    blinkable: true,
    free: true,
  },
  {
    id: 'star_eyes',
    name: 'Star Eyes',
    tagline: 'Chunky hand-inked stars (Corgi signature)',
    icon: 'lorc/flat-star',
    blinkable: true,
    free: true,
  },
  {
    id: 'spiral_swirl',
    name: 'Dreamy Swirls',
    tagline: 'Hypnotic double-loop spirals (Axolotl signature)',
    icon: 'lorc/star-swirl',
    blinkable: true,
    free: true,
  },
  {
    id: 'plus_cross',
    name: 'Plush Cross',
    tagline: 'Chunky stitched + + button eyes',
    icon: 'lorc/cross-mark',
    blinkable: true,
    free: true,
  },
  {
    id: 'sleepy_lids',
    name: 'Sleepy Lids',
    tagline: 'Cozy heavy half-lidded chill gaze',
    icon: 'caro-asercion/sloth',
    blinkable: true,
    free: true,
  },
  {
    id: 'target_rings',
    name: 'Target Rings',
    tagline: 'Quirky wide bullseye frog peepers',
    icon: 'lorc/frog',
    blinkable: true,
    free: true,
  },
  {
    id: 'cozy_dots',
    name: 'Cozy Dots',
    tagline: 'Classic plush button eyes with warm glint',
    icon: 'delapouite/sparkles',
    blinkable: true,
    free: true,
  },
] as const;

export const EYE_STYLES_BY_ID: Readonly<Record<EyeStyleId, EyeStyleDef>> = EYE_STYLES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<EyeStyleId, EyeStyleDef>
);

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
  if (!selection || selection === 'default') {
    return character.defaultEyeStyle;
  }
  return isValidEyeStyleId(selection) ? selection : character.defaultEyeStyle;
}

/* -------------------------------------------------------------------------- */
/* Complete Gameplay Emotion Taxonomy (23 Expressive States)                  */
/* -------------------------------------------------------------------------- */

export const EMOTION_META: Readonly<Record<RigEmotionId, RigEmotionMeta>> = {
  neutral: {
    id: 'neutral',
    label: 'Calm & Ready',
    shortLabel: 'Calm',
    category: 'ambient',
    gameplayTrigger: 'Default living idle showcasing your equipped Eye Style',
    accentColor: '#4A8E86',
    blinkable: true,
  },
  confident: {
    id: 'confident',
    label: 'Confident Smirk',
    shortLabel: 'Smug',
    category: 'ambient',
    gameplayTrigger: '2-Set combo momentum or winning position',
    accentColor: '#D97B3E',
    blinkable: true,
    poseBias: {
      headTiltDeg: -8,
      torsoTiltDeg: -4,
      earTiltDeg: -6,
      armLRotDeg: 18,
      foreLRotDeg: -16,
      armRRotDeg: -66,
      foreRRotDeg: 38,
    },
  },
  focused: {
    id: 'focused',
    label: 'Locked In',
    shortLabel: 'Focus',
    category: 'ambient',
    gameplayTrigger: '1–2 cards selected while lining up a Set',
    accentColor: '#4A8E86',
    blinkable: true,
    poseBias: {
      headTiltDeg: 6,
      torsoTiltDeg: 4,
      earTiltDeg: -9,
      squashY: 0.96,
      armLRotDeg: 26,
      foreLRotDeg: -28,
      armRRotDeg: -26,
      foreRRotDeg: 28,
    },
  },
  fired_up: {
    id: 'fired_up',
    label: 'Fired Up Streak',
    shortLabel: 'Streak',
    category: 'combat',
    gameplayTrigger: '3+ consecutive Sets in the zone',
    accentColor: '#D96B27',
    blinkable: true,
    poseBias: {
      headTiltDeg: 4,
      torsoTiltDeg: 2,
      earTiltDeg: -9,
      squashY: 1.05,
      armLRotDeg: 98,
      foreLRotDeg: 118,
      armRRotDeg: -98,
      foreRRotDeg: -118,
    },
  },
  urgent_sweat: {
    id: 'urgent_sweat',
    label: 'Clock Panic',
    shortLabel: 'Panic',
    category: 'feedback',
    gameplayTrigger: 'Under 10s left and score target not yet met',
    accentColor: COLORS.redSurface,
    blinkable: false,
    poseBias: {
      headTiltDeg: -6,
      torsoTiltDeg: -3,
      earTiltDeg: 10,
      squashY: 0.94,
      // Asymmetric panic pose (high left alarm wave + defensive right chest-clutch — ZERO mirror-twin T-pose & ZERO tail tangency!)
      armLRotDeg: 98,
      foreLRotDeg: 118,
      armRRotDeg: -22,
      foreRRotDeg: 28,
    },
  },
  attack_fierce: {
    id: 'attack_fierce',
    label: 'Fierce Strike',
    shortLabel: 'Strike',
    category: 'combat',
    gameplayTrigger: 'Throwing a valid Set at the enemy',
    accentColor: COLORS.orangeSurface,
    blinkable: false,
    poseBias: { headTiltDeg: 6, torsoTiltDeg: 5, earTiltDeg: -10, squashY: 1.05 },
  },
  counter_parry: {
    id: 'counter_parry',
    label: 'Counter Parry!',
    shortLabel: 'Parry',
    category: 'combat',
    gameplayTrigger: 'Landing a Counter-Set or golden Perfect Parry',
    accentColor: '#E5B234',
    blinkable: false,
    poseBias: { headTiltDeg: -5, torsoTiltDeg: 4, earTiltDeg: -11, squashY: 1.06 },
  },
  shield_block: {
    id: 'shield_block',
    label: 'Shield Block',
    shortLabel: 'Block',
    category: 'combat',
    gameplayTrigger: 'Bracing against an enemy windup or blocking a hit',
    accentColor: COLORS.tealSurface,
    blinkable: false,
    poseBias: { headTiltDeg: -3, torsoTiltDeg: -4, earTiltDeg: 6, squashY: 0.93 },
  },
  mistake_oops: {
    id: 'mistake_oops',
    label: 'Oops! Mistake',
    shortLabel: 'Oops',
    category: 'feedback',
    gameplayTrigger: 'Invalid Set tap / pattern miss',
    accentColor: '#D9635B',
    blinkable: false,
    poseBias: {
      headTiltDeg: -8,
      torsoTiltDeg: -4,
      earTiltDeg: 12,
      squashY: 0.94,
      armLRotDeg: 22,
      foreLRotDeg: -24,
      armRRotDeg: -22,
      foreRRotDeg: 24,
    },
  },
  phew_relief: {
    id: 'phew_relief',
    label: 'Phew! Close Call',
    shortLabel: 'Phew',
    category: 'feedback',
    gameplayTrigger: 'Close call blocked by an Overshield or narrow escape',
    accentColor: '#4A8E86',
    blinkable: false,
    poseBias: { headTiltDeg: 7, torsoTiltDeg: -2, earTiltDeg: 4, squashY: 0.98 },
  },
  pain_wince: {
    id: 'pain_wince',
    label: 'Ouch! Hit Wince',
    shortLabel: 'Ouch',
    category: 'feedback',
    gameplayTrigger: 'Taking damage from enemy attack, bomb, or thorns',
    accentColor: COLORS.redSurface,
    blinkable: false,
    poseBias: {
      headTiltDeg: -7,
      torsoTiltDeg: -6,
      earTiltDeg: 13,
      squashY: 0.91,
      armLRotDeg: 24,
      foreLRotDeg: -26,
      armRRotDeg: -24,
      foreRRotDeg: 26,
    },
  },
  battered_grit: {
    id: 'battered_grit',
    label: 'Battered Grit',
    shortLabel: 'Grit',
    category: 'combat',
    gameplayTrigger: 'Low HP (battered or critical) refusing to quit',
    accentColor: COLORS.orangeSurface,
    blinkable: true,
    poseBias: { headTiltDeg: -3, torsoTiltDeg: -3, earTiltDeg: 5, squashY: 0.96 },
  },
  dizzy_ko: {
    id: 'dizzy_ko',
    label: 'Dizzy KO',
    shortLabel: 'KO',
    category: 'feedback',
    gameplayTrigger: '0 HP knocked out',
    accentColor: '#5B4D46',
    blinkable: false,
    poseBias: { headTiltDeg: -10, torsoTiltDeg: -7, earTiltDeg: 15, squashY: 0.9 },
  },
  heal_bliss: {
    id: 'heal_bliss',
    label: 'Heal Bliss',
    shortLabel: 'Heal',
    category: 'celebration',
    gameplayTrigger: 'Restoring HP via healing card, weapon, or co-op gift',
    accentColor: '#4A8E86',
    blinkable: false,
    poseBias: { headTiltDeg: 5, earTiltDeg: -4, squashY: 1.04 },
  },
  powerup_hype: {
    id: 'powerup_hype',
    label: 'Power-Up Hype',
    shortLabel: 'Hype',
    category: 'celebration',
    gameplayTrigger: 'Level-up, weapon pickup, or Evolution awakening',
    accentColor: '#E5B234',
    blinkable: false,
    poseBias: { headTiltDeg: -3, earTiltDeg: -12, squashY: 1.06 },
  },
  aha_hint: {
    id: 'aha_hint',
    label: 'Aha! Hint Spark',
    shortLabel: 'Aha!',
    category: 'feedback',
    gameplayTrigger: 'Hint spotted a hidden Set on the board',
    accentColor: '#E5B234',
    blinkable: true,
    poseBias: { headTiltDeg: 10, earTiltDeg: -10, squashY: 1.03 },
  },
  pet_blush: {
    id: 'pet_blush',
    label: 'Pet Blush',
    shortLabel: 'Blush',
    category: 'playful',
    gameplayTrigger: 'Tapped / petted by the player',
    accentColor: '#DF7A73',
    blinkable: false,
    poseBias: { headTiltDeg: 7, earTiltDeg: -5, squashY: 0.94 },
  },
  ecstatic_joy: {
    id: 'ecstatic_joy',
    label: 'Ecstatic Joy!',
    shortLabel: 'Joy',
    category: 'celebration',
    gameplayTrigger: 'Valid Set, mega-match cascade, or 5x pet zoomie',
    accentColor: '#E5B234',
    blinkable: false,
    poseBias: {
      headTiltDeg: -5,
      torsoTiltDeg: 2,
      earTiltDeg: -13,
      squashY: 1.06,
      armLRotDeg: 86,
      foreLRotDeg: 102,
      armRRotDeg: -12,
      foreRRotDeg: -14,
    },
  },
  victory_proud: {
    id: 'victory_proud',
    label: 'Victory Proud',
    shortLabel: 'Win',
    category: 'celebration',
    gameplayTrigger: 'Round victory or boss defeated',
    accentColor: '#E5B234',
    blinkable: false,
    poseBias: {
      headTiltDeg: -5,
      torsoTiltDeg: -2,
      earTiltDeg: -10,
      squashY: 1.05,
      armLRotDeg: 64,
      foreLRotDeg: -38,
      armRRotDeg: -62,
      foreRRotDeg: -82,
    },
  },
  defeat_slump: {
    id: 'defeat_slump',
    label: 'Defeat Slump',
    shortLabel: 'Sad',
    category: 'feedback',
    gameplayTrigger: 'Time-out defeat or trapped in boss cage',
    accentColor: '#6D7682',
    blinkable: false,
    poseBias: { headTiltDeg: -8, torsoTiltDeg: -6, earTiltDeg: 12, squashY: 0.93 },
  },
  sleepy_doze: {
    id: 'sleepy_doze',
    label: 'Sleepy Doze',
    shortLabel: 'Sleepy',
    category: 'ambient',
    gameplayTrigger: 'No board interaction for 8+ seconds',
    accentColor: '#6D7682',
    blinkable: false,
    poseBias: {
      headTiltDeg: 8,
      torsoTiltDeg: 4,
      earTiltDeg: 13,
      squashY: 0.95,
      armLRotDeg: -10,
      foreLRotDeg: 0,
      armRRotDeg: 14,
      foreRRotDeg: 0,
    },
  },
  cool_shades: {
    id: 'cool_shades',
    label: 'Too Cool',
    shortLabel: 'Cool',
    category: 'playful',
    gameplayTrigger: 'Cool Shades Flex emote or styling shades in Style Store',
    accentColor: '#3B312B',
    blinkable: true,
    poseBias: { headTiltDeg: -6, torsoTiltDeg: -3, earTiltDeg: -3 },
  },
  silly_blep: {
    id: 'silly_blep',
    label: 'Silly Blep',
    shortLabel: 'Blep',
    category: 'playful',
    gameplayTrigger: 'Playful emote or cheeky Style Store pose',
    accentColor: '#DF7A73',
    blinkable: false,
    poseBias: { headTiltDeg: 9, earTiltDeg: -6 },
  },
};

export const EMOTION_LIST: readonly RigEmotionMeta[] = RIG_EMOTION_IDS.map(
  (id) => EMOTION_META[id]
);

export const RIG_REACTION_HOLD_MS: Readonly<Record<RigReactionType, number>> = {
  joy: 940,
  ecstatic: 1200,
  pain: 680,
  relief: 950,
  heal: 950,
  powerup: 1050,
  hint: 800,
  pet: 750,
  dizzy_joy: 1250,
  entrance: 750,
  throw: 880,
  mistake: 920,
  parry: 950,
  perfect_parry: 1150,
  block: 820,
  confident: 900,
  cool: 950,
  silly: 950,
};

export function legacyExpressionToEmotion(expression: FighterExpression): RigEmotionId {
  switch (expression) {
    case 'happy':
      return 'ecstatic_joy';
    case 'starry':
      return 'powerup_hype';
    case 'wince':
      return 'pain_wince';
    case 'relieved':
      return 'phew_relief';
    case 'eager':
      return 'focused';
    case 'panic':
      return 'urgent_sweat';
    case 'sleepy':
      return 'sleepy_doze';
    case 'determined':
      return 'confident';
    case 'bruised_grit':
      return 'battered_grit';
    case 'ko':
      return 'dizzy_ko';
    case 'sad':
      return 'defeat_slump';
    case 'blush':
      return 'pet_blush';
    case 'aha':
      return 'aha_hint';
    case 'blink':
    case 'normal':
    default:
      return 'neutral';
  }
}

export function resolveRigEmotion(input: ResolveRigEmotionInput): RigEmotionId {
  const {
    overrideEmotion,
    healthState = 'pristine',
    mood = 'idle',
    activeReaction = null,
    streak = 0,
    isParryWindow = false,
    hasShield = false,
  } = input;

  if (overrideEmotion) {
    return overrideEmotion;
  }

  if (healthState === 'knocked_out' && activeReaction !== 'heal') {
    return 'dizzy_ko';
  }

  if (activeReaction) {
    switch (activeReaction) {
      case 'parry':
      case 'perfect_parry':
        return 'counter_parry';
      case 'block':
        return 'shield_block';
      case 'mistake':
        return 'mistake_oops';
      case 'throw':
        return 'attack_fierce';
      case 'pain':
        return 'pain_wince';
      case 'relief':
        return 'phew_relief';
      case 'heal':
        return 'heal_bliss';
      case 'powerup':
        return 'powerup_hype';
      case 'hint':
        return 'aha_hint';
      case 'pet':
        return 'pet_blush';
      case 'joy':
      case 'ecstatic':
      case 'dizzy_joy':
        return 'ecstatic_joy';
      case 'confident':
      case 'entrance':
        return 'confident';
      case 'cool':
        return 'cool_shades';
      case 'silly':
        return 'silly_blep';
    }
  }

  if (mood === 'victory') return 'victory_proud';
  if (mood === 'defeat') return 'defeat_slump';
  if (mood === 'urgent') return 'urgent_sweat';
  if (mood === 'anticipation') return 'focused';
  if (mood === 'sleepy') return 'sleepy_doze';

  if (isParryWindow) {
    return hasShield ? 'shield_block' : 'focused';
  }

  if (mood === 'streak' || streak >= 3) {
    return 'fired_up';
  }

  if (mood === 'curious') {
    return 'focused';
  }

  if (streak === 2) {
    return 'confident';
  }

  if (healthState === 'critical' || healthState === 'battered') {
    return 'battered_grit';
  }
  if (healthState === 'scuffed') {
    return 'confident';
  }

  return 'neutral';
}

export function isEmotionBlinkable(emotion: RigEmotionId): boolean {
  return EMOTION_META[emotion].blinkable;
}
