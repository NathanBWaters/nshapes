import {
  CreatureJointPivots,
  CreatureMassClass,
  DEFAULT_CREATURE_PIVOTS,
} from '@/components/creatures/types';
import {
  FighterPersonalityProfile,
  fallbackFighterPersonality,
} from '@/utils/fighterAnimations';
import { normalizeFighterName } from '@/utils/fighterMigration';

interface FighterCreatureMeta {
  pivots: CreatureJointPivots;
  massClass: CreatureMassClass;
  personality: FighterPersonalityProfile;
}

const FIGHTER_CREATURES: Record<string, FighterCreatureMeta> = {
  'Orange Tabby': {
    massClass: 'standard',
    pivots: {
      head: { x: 56, y: 45 },
      leftEar: { x: 42, y: 28 },
      rightEar: { x: 69, y: 29 },
      tail: { x: 26, y: 74 },
      paws: { x: 58, y: 76 },
    },
    personality: {
      name: 'Orange Tabby',
      auraColor: '#FF9538',
      breathCycleMs: 2600,
      breathIntensity: 0.032,
      earSwayDeg: 7,
      tailCycleMs: 1800,
      tailWagDeg: 14,
      idleTiltDeg: 1.5,
      signatureMotif: 'hearts',
    },
  },
  'Sly Fox': {
    massClass: 'nimble',
    pivots: {
      head: { x: 58, y: 46 },
      leftEar: { x: 43, y: 29 },
      rightEar: { x: 70, y: 29 },
      tail: { x: 32, y: 74 },
      paws: { x: 58, y: 80 },
    },
    personality: {
      name: 'Sly Fox',
      auraColor: '#FF6B00',
      breathCycleMs: 2300,
      breathIntensity: 0.028,
      earSwayDeg: 9,
      tailCycleMs: 1500,
      tailWagDeg: 16,
      idleTiltDeg: 2.2,
      signatureMotif: 'embers',
    },
  },
  'Emperor Penguin': {
    massClass: 'standard',
    pivots: {
      head: { x: 52, y: 36 },
      leftEar: { x: 30, y: 54 },
      rightEar: { x: 65, y: 52 },
      tail: { x: 38, y: 36 },
      paws: { x: 50, y: 88 },
    },
    personality: {
      name: 'Emperor Penguin',
      auraColor: '#16AA98',
      breathCycleMs: 3000,
      breathIntensity: 0.026,
      earSwayDeg: 10,
      tailCycleMs: 2200,
      tailWagDeg: 8,
      idleTiltDeg: 3.2,
      signatureMotif: 'frost',
    },
  },
  Corgi: {
    massClass: 'nimble',
    pivots: {
      head: { x: 58, y: 44 },
      leftEar: { x: 40, y: 29 },
      rightEar: { x: 72, y: 29 },
      tail: { x: 18, y: 66 },
      paws: { x: 50, y: 82 },
    },
    personality: {
      name: 'Corgi',
      auraColor: '#FFDE00',
      breathCycleMs: 1650,
      breathIntensity: 0.04,
      earSwayDeg: 11,
      tailCycleMs: 520,
      tailWagDeg: 22,
      idleTiltDeg: 2.5,
      signatureMotif: 'stars',
    },
  },
  Axolotl: {
    massClass: 'standard',
    pivots: {
      head: { x: 42, y: 34 },
      leftEar: { x: 24, y: 54 },
      rightEar: { x: 33, y: 56 },
      tail: { x: 54, y: 50 },
      paws: { x: 42, y: 88 },
    },
    personality: {
      name: 'Axolotl',
      auraColor: '#F29CB0',
      breathCycleMs: 2800,
      breathIntensity: 0.03,
      earSwayDeg: 9,
      tailCycleMs: 2000,
      tailWagDeg: 10,
      idleTiltDeg: 1.8,
      signatureMotif: 'splash',
    },
  },
  Panda: {
    massClass: 'heavy',
    pivots: {
      head: { x: 55, y: 44 },
      leftEar: { x: 34, y: 26 },
      rightEar: { x: 75, y: 26 },
      tail: { x: 20, y: 74 },
      paws: { x: 54, y: 68 },
    },
    personality: {
      name: 'Panda',
      auraColor: '#16AA98',
      breathCycleMs: 2100,
      breathIntensity: 0.036,
      earSwayDeg: 5,
      tailCycleMs: 1700,
      tailWagDeg: 8,
      idleTiltDeg: 2.0,
      signatureMotif: 'shockwave',
    },
  },
  'Cairn Turtle': {
    massClass: 'heavy',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 33, y: 28 },
      rightEar: { x: 67, y: 28 },
      tail: { x: 74, y: 83 },
      paws: { x: 50, y: 86 },
    },
    personality: {
      name: 'Cairn Turtle',
      auraColor: '#7DAE8A',
      breathCycleMs: 2550,
      breathIntensity: 0.036,
      earSwayDeg: 4,
      tailCycleMs: 2100,
      tailWagDeg: 9,
      idleTiltDeg: 1.8,
      signatureMotif: 'shockwave',
    },
  },
  'Ember Tiger': {
    massClass: 'standard',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 31, y: 24 },
      rightEar: { x: 69, y: 24 },
      tail: { x: 74, y: 80 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'Ember Tiger',
      auraColor: '#E59A54',
      breathCycleMs: 2200,
      breathIntensity: 0.036,
      earSwayDeg: 6,
      tailCycleMs: 1350,
      tailWagDeg: 18,
      idleTiltDeg: 2.0,
      signatureMotif: 'embers',
    },
  },
  'Plump Pig': {
    massClass: 'heavy',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 31, y: 25 },
      rightEar: { x: 69, y: 25 },
      tail: { x: 75, y: 78 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'Plump Pig',
      auraColor: '#F3B6BC',
      breathCycleMs: 1950,
      breathIntensity: 0.042,
      earSwayDeg: 7,
      tailCycleMs: 1100,
      tailWagDeg: 14,
      idleTiltDeg: 2.0,
      signatureMotif: 'stars',
    },
  },
  'Bandit Raccoon': {
    massClass: 'nimble',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 32, y: 26 },
      rightEar: { x: 68, y: 26 },
      tail: { x: 72, y: 80 },
      paws: { x: 50, y: 86 },
    },
    personality: {
      name: 'Bandit Raccoon',
      auraColor: '#9AA1AA',
      breathCycleMs: 2100,
      breathIntensity: 0.034,
      earSwayDeg: 8,
      tailCycleMs: 1350,
      tailWagDeg: 18,
      idleTiltDeg: 2.3,
      signatureMotif: 'stars',
    },
  },
  'Crafty Platypus': {
    massClass: 'standard',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 33, y: 28 },
      rightEar: { x: 67, y: 28 },
      tail: { x: 73, y: 79 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'Crafty Platypus',
      auraColor: '#8897A0',
      breathCycleMs: 2450,
      breathIntensity: 0.036,
      earSwayDeg: 5,
      tailCycleMs: 1650,
      tailWagDeg: 14,
      idleTiltDeg: 2.0,
      signatureMotif: 'splash',
    },
  },
  'Chill Capybara': {
    massClass: 'heavy',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 34, y: 24 },
      rightEar: { x: 66, y: 24 },
      tail: { x: 72, y: 82 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'Chill Capybara',
      auraColor: '#A9754A',
      breathCycleMs: 2950,
      breathIntensity: 0.032,
      earSwayDeg: 4,
      tailCycleMs: 2200,
      tailWagDeg: 6,
      idleTiltDeg: 1.4,
      signatureMotif: 'frost',
    },
  },
  'Sleepy Sloth': {
    massClass: 'heavy',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 33, y: 28 },
      rightEar: { x: 67, y: 28 },
      tail: { x: 71, y: 82 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'Sleepy Sloth',
      auraColor: '#BC9E82',
      breathCycleMs: 3100,
      breathIntensity: 0.034,
      earSwayDeg: 3,
      tailCycleMs: 2400,
      tailWagDeg: 6,
      idleTiltDeg: 1.6,
      signatureMotif: 'shockwave',
    },
  },
  'March Hare': {
    massClass: 'nimble',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 34, y: 25 },
      rightEar: { x: 66, y: 25 },
      tail: { x: 76.5, y: 78.5 },
      paws: { x: 50, y: 87 },
    },
    personality: {
      name: 'March Hare',
      auraColor: '#D9A066',
      breathCycleMs: 1750,
      breathIntensity: 0.038,
      earSwayDeg: 11,
      tailCycleMs: 680,
      tailWagDeg: 20,
      idleTiltDeg: 2.4,
      signatureMotif: 'hearts',
    },
  },
  Monkey: {
    massClass: 'nimble',
    pivots: {
      head: { x: 50, y: 56 },
      leftEar: { x: 25, y: 37.8 },
      rightEar: { x: 75, y: 37.8 },
      tail: { x: 73.2, y: 79.4 },
      paws: { x: 50, y: 86 },
    },
    personality: {
      name: 'Monkey',
      auraColor: '#D97706',
      breathCycleMs: 1780,
      breathIntensity: 0.04,
      earSwayDeg: 8,
      tailCycleMs: 920,
      tailWagDeg: 14,
      idleTiltDeg: 2.5,
      signatureMotif: 'stars',
    },
  },
};

function getFighterCreature(characterName?: string | null): FighterCreatureMeta | undefined {
  if (!characterName) return undefined;
  const canonical = normalizeFighterName(characterName);
  return Object.prototype.hasOwnProperty.call(FIGHTER_CREATURES, canonical)
    ? FIGHTER_CREATURES[canonical]
    : undefined;
}

export function getFighterPersonality(characterName?: string | null): FighterPersonalityProfile {
  return getFighterCreature(characterName)?.personality ?? fallbackFighterPersonality(characterName);
}

export function getFighterPivots(characterName?: string | null): CreatureJointPivots {
  return getFighterCreature(characterName)?.pivots ?? DEFAULT_CREATURE_PIVOTS;
}

export function getFighterMassClass(characterName?: string | null): CreatureMassClass {
  return getFighterCreature(characterName)?.massClass ?? 'standard';
}
