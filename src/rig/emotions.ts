import { COLORS } from '@/utils/colors';
import type { FighterExpression } from '@/utils/fighterAnimations';
import {
  RIG_EMOTION_IDS,
  ResolveRigEmotionInput,
  RigEmotionId,
  RigEmotionMeta,
  RigReactionType,
} from './types';

/* -------------------------------------------------------------------------- */
/* Complete Gameplay Emotion Taxonomy (23 Expressive States)                  */
/* -------------------------------------------------------------------------- */

export const EMOTION_META: Readonly<Record<RigEmotionId, RigEmotionMeta>> = {
  neutral: {
    id: 'neutral',
    label: 'Calm & Ready',
    shortLabel: 'Calm',
    category: 'ambient',
    gameplayTrigger: 'Default living idle between plays',
    accentColor: COLORS.logicTeal,
    blinkable: true,
  },
  confident: {
    id: 'confident',
    label: 'Confident Smirk',
    shortLabel: 'Smug',
    category: 'ambient',
    gameplayTrigger: '2-Set combo momentum or winning position',
    accentColor: COLORS.impactOrange,
    blinkable: true,
    poseBias: { headTiltDeg: -4, torsoTiltDeg: -2, earTiltDeg: -4 },
  },
  focused: {
    id: 'focused',
    label: 'Locked In',
    shortLabel: 'Focus',
    category: 'ambient',
    gameplayTrigger: '1–2 cards selected while lining up a Set',
    accentColor: COLORS.logicTeal,
    blinkable: true,
    poseBias: { headTiltDeg: 5, torsoTiltDeg: 3, earTiltDeg: -9 },
  },
  fired_up: {
    id: 'fired_up',
    label: 'Fired Up Streak',
    shortLabel: 'Streak',
    category: 'combat',
    gameplayTrigger: '3+ consecutive Sets in the zone',
    accentColor: COLORS.impactOrange,
    blinkable: true,
    poseBias: { headTiltDeg: 4, torsoTiltDeg: 3, earTiltDeg: -8, squashY: 1.03 },
  },
  urgent_sweat: {
    id: 'urgent_sweat',
    label: 'Clock Panic',
    shortLabel: 'Panic',
    category: 'feedback',
    gameplayTrigger: 'Under 10s left and score target not yet met',
    accentColor: COLORS.redSurface,
    blinkable: false,
    poseBias: { headTiltDeg: -3, earTiltDeg: 7, squashY: 0.96 },
  },
  attack_fierce: {
    id: 'attack_fierce',
    label: 'Fierce Strike',
    shortLabel: 'Strike',
    category: 'combat',
    gameplayTrigger: 'Throwing a valid Set at the enemy',
    accentColor: COLORS.orangeSurface,
    blinkable: false,
    poseBias: { headTiltDeg: 7, torsoTiltDeg: 6, earTiltDeg: -10, squashY: 1.05 },
  },
  counter_parry: {
    id: 'counter_parry',
    label: 'Counter Parry!',
    shortLabel: 'Parry',
    category: 'combat',
    gameplayTrigger: 'Landing a Counter-Set or golden Perfect Parry',
    accentColor: COLORS.actionYellow,
    blinkable: false,
    poseBias: { headTiltDeg: -6, torsoTiltDeg: 5, earTiltDeg: -12, squashY: 1.06 },
  },
  shield_block: {
    id: 'shield_block',
    label: 'Shield Block',
    shortLabel: 'Block',
    category: 'combat',
    gameplayTrigger: 'Bracing against an enemy windup or blocking a hit',
    accentColor: COLORS.tealSurface,
    blinkable: false,
    poseBias: { headTiltDeg: -4, torsoTiltDeg: -5, earTiltDeg: 6, squashY: 0.93 },
  },
  mistake_oops: {
    id: 'mistake_oops',
    label: 'Oops! Mistake',
    shortLabel: 'Oops',
    category: 'feedback',
    gameplayTrigger: 'Invalid Set tap / pattern miss',
    accentColor: COLORS.impactRed,
    blinkable: false,
    poseBias: { headTiltDeg: -8, torsoTiltDeg: -4, earTiltDeg: 11, squashY: 0.92 },
  },
  grace_relief: {
    id: 'grace_relief',
    label: 'Phew! Grace Save',
    shortLabel: 'Phew',
    category: 'feedback',
    gameplayTrigger: 'Near-miss forgiven by a Grace clover',
    accentColor: COLORS.logicTeal,
    blinkable: false,
    poseBias: { headTiltDeg: 8, torsoTiltDeg: -2, earTiltDeg: 4, squashY: 0.98 },
  },
  pain_wince: {
    id: 'pain_wince',
    label: 'Ouch! Hit Wince',
    shortLabel: 'Ouch',
    category: 'feedback',
    gameplayTrigger: 'Taking damage from enemy attack, bomb, or thorns',
    accentColor: COLORS.redSurface,
    blinkable: false,
    poseBias: { headTiltDeg: -12, torsoTiltDeg: -9, earTiltDeg: 14, squashY: 0.86 },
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
    accentColor: COLORS.slateCharcoal,
    blinkable: false,
    poseBias: { headTiltDeg: -10, torsoTiltDeg: -8, earTiltDeg: 15, squashY: 0.9 },
  },
  heal_bliss: {
    id: 'heal_bliss',
    label: 'Heal Bliss',
    shortLabel: 'Heal',
    category: 'celebration',
    gameplayTrigger: 'Restoring HP via healing card, weapon, or co-op gift',
    accentColor: COLORS.logicTeal,
    blinkable: false,
    poseBias: { headTiltDeg: 5, earTiltDeg: -4, squashY: 1.04 },
  },
  powerup_hype: {
    id: 'powerup_hype',
    label: 'Power-Up Hype',
    shortLabel: 'Hype',
    category: 'celebration',
    gameplayTrigger: 'Level-up, weapon pickup, or Evolution awakening',
    accentColor: COLORS.actionYellow,
    blinkable: false,
    poseBias: { headTiltDeg: -3, earTiltDeg: -12, squashY: 1.07 },
  },
  aha_hint: {
    id: 'aha_hint',
    label: 'Aha! Hint Spark',
    shortLabel: 'Aha!',
    category: 'feedback',
    gameplayTrigger: 'Hint spotted a hidden Set on the board',
    accentColor: COLORS.actionYellow,
    blinkable: true,
    poseBias: { headTiltDeg: 11, earTiltDeg: -10, squashY: 1.03 },
  },
  pet_blush: {
    id: 'pet_blush',
    label: 'Pet Blush',
    shortLabel: 'Blush',
    category: 'playful',
    gameplayTrigger: 'Tapped / petted by the player',
    accentColor: COLORS.impactRed,
    blinkable: false,
    poseBias: { headTiltDeg: 7, earTiltDeg: -5, squashY: 0.94 },
  },
  ecstatic_joy: {
    id: 'ecstatic_joy',
    label: 'Ecstatic Joy!',
    shortLabel: 'Joy',
    category: 'celebration',
    gameplayTrigger: 'Valid Set, mega-match cascade, or 5x pet zoomie',
    accentColor: COLORS.actionYellow,
    blinkable: false,
    poseBias: { headTiltDeg: -4, earTiltDeg: -12, squashY: 1.06 },
  },
  victory_proud: {
    id: 'victory_proud',
    label: 'Victory Proud',
    shortLabel: 'Win',
    category: 'celebration',
    gameplayTrigger: 'Round victory or boss defeated',
    accentColor: COLORS.actionYellow,
    blinkable: false,
    poseBias: { headTiltDeg: -5, torsoTiltDeg: -2, earTiltDeg: -10, squashY: 1.05 },
  },
  defeat_slump: {
    id: 'defeat_slump',
    label: 'Defeat Slump',
    shortLabel: 'Sad',
    category: 'feedback',
    gameplayTrigger: 'Time-out defeat or trapped in boss cage',
    accentColor: '#64748B',
    blinkable: false,
    poseBias: { headTiltDeg: -8, torsoTiltDeg: -6, earTiltDeg: 12, squashY: 0.93 },
  },
  sleepy_doze: {
    id: 'sleepy_doze',
    label: 'Sleepy Doze',
    shortLabel: 'Sleepy',
    category: 'ambient',
    gameplayTrigger: 'No board interaction for 8+ seconds',
    accentColor: '#64748B',
    blinkable: false,
    poseBias: { headTiltDeg: 7, torsoTiltDeg: 3, earTiltDeg: 9, squashY: 0.96 },
  },
  cool_shades: {
    id: 'cool_shades',
    label: 'Too Cool',
    shortLabel: 'Cool',
    category: 'playful',
    gameplayTrigger: 'Cool Shades Flex emote or styling shades in Style Store',
    accentColor: COLORS.slateCharcoal,
    blinkable: true,
    poseBias: { headTiltDeg: -6, torsoTiltDeg: -3, earTiltDeg: -3 },
  },
  silly_blep: {
    id: 'silly_blep',
    label: 'Silly Blep',
    shortLabel: 'Blep',
    category: 'playful',
    gameplayTrigger: 'Playful emote or cheeky Style Store pose',
    accentColor: COLORS.impactRed,
    blinkable: true,
    poseBias: { headTiltDeg: 9, earTiltDeg: -6 },
  },
};

export const EMOTION_LIST: readonly RigEmotionMeta[] = RIG_EMOTION_IDS.map(
  (id) => EMOTION_META[id]
);

/**
 * Duration (ms) each extended `RigReactionType` holds its facial expression before
 * smoothly settling back to ambient mood.
 */
export const RIG_REACTION_HOLD_MS: Readonly<Record<RigReactionType, number>> = {
  joy: 900,
  ecstatic: 1200,
  pain: 800,
  relief: 950,
  heal: 950,
  powerup: 1050,
  hint: 800,
  pet: 750,
  dizzy_joy: 1250,
  entrance: 750,
  throw: 520,
  mistake: 900,
  parry: 950,
  perfect_parry: 1150,
  block: 820,
  confident: 900,
  cool: 950,
  silly: 950,
};

/**
 * Maps legacy `FighterExpression` values cleanly to our rich 23-state `RigEmotionId` taxonomy.
 */
export function legacyExpressionToEmotion(expression: FighterExpression): RigEmotionId {
  switch (expression) {
    case 'happy':
      return 'ecstatic_joy';
    case 'starry':
      return 'powerup_hype';
    case 'wince':
      return 'pain_wince';
    case 'relieved':
      return 'grace_relief';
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

/**
 * Resolves the exact `RigEmotionId` to render from live gameplay context.
 * Priority order:
 *   1. Explicit override (Style Store / Emote keyframe)
 *   2. Knocked-out (unless actively healing)
 *   3. One-shot gameplay reaction (parry, mistake, block, throw, pain, heal, etc.)
 *   4. Continuous high-priority mood (victory, defeat, urgent, anticipation, sleepy)
 *   5. Live combat tactical state (parry window readiness, streak, curious, confident combo)
 *   6. Battle-wear health expression (battered/critical grit, scuffed focus)
 *   7. Neutral
 */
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
        return 'grace_relief';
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
