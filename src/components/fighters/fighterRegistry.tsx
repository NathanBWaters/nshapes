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

type FighterRow = readonly [
  name: string,
  massClass: CreatureMassClass,
  pivots: readonly [hx: number, hy: number, lx: number, ly: number, rx: number, ry: number, tx: number, ty: number, px: number, py: number],
  auraColor: string,
  breathCycleMs: number,
  breathIntensity: number,
  earSwayDeg: number,
  tailCycleMs: number,
  tailWagDeg: number,
  idleTiltDeg: number,
  signatureMotif: FighterPersonalityProfile['signatureMotif'],
];

const FIGHTER_ROWS: readonly FighterRow[] = [
  ['Orange Tabby', 'standard', [56, 45, 42, 28, 69, 29, 26, 74, 58, 76], '#FF9538', 2600, 0.032, 7, 1800, 14, 1.5, 'hearts'],
  ['Sly Fox', 'nimble', [58, 46, 43, 29, 70, 29, 32, 74, 58, 80], '#FF6B00', 2300, 0.028, 9, 1500, 16, 2.2, 'embers'],
  ['Emperor Penguin', 'standard', [52, 36, 30, 54, 65, 52, 38, 36, 50, 88], '#16AA98', 3000, 0.026, 10, 2200, 8, 3.2, 'frost'],
  ['Corgi', 'nimble', [58, 44, 40, 29, 72, 29, 18, 66, 50, 82], '#FFDE00', 1650, 0.04, 11, 520, 22, 2.5, 'stars'],
  ['Axolotl', 'standard', [42, 34, 24, 54, 33, 56, 54, 50, 42, 88], '#F29CB0', 2800, 0.03, 9, 2000, 10, 1.8, 'splash'],
  ['Panda', 'heavy', [55, 44, 34, 26, 75, 26, 20, 74, 54, 68], '#16AA98', 2100, 0.036, 5, 1700, 8, 2.0, 'shockwave'],
  ['Cairn Turtle', 'heavy', [50, 56, 33, 28, 67, 28, 74, 83, 50, 86], '#7DAE8A', 2550, 0.036, 4, 2100, 9, 1.8, 'shockwave'],
  ['Ember Tiger', 'standard', [50, 56, 31, 24, 69, 24, 74, 80, 50, 87], '#E59A54', 2200, 0.036, 6, 1350, 18, 2.0, 'embers'],
  ['Plump Pig', 'heavy', [50, 56, 31, 25, 69, 25, 75, 78, 50, 87], '#F3B6BC', 1950, 0.042, 7, 1100, 14, 2.0, 'stars'],
  ['Bandit Raccoon', 'nimble', [50, 56, 32, 26, 68, 26, 72, 80, 50, 86], '#9AA1AA', 2100, 0.034, 8, 1350, 18, 2.3, 'stars'],
  ['Crafty Platypus', 'standard', [50, 56, 33, 28, 67, 28, 73, 79, 50, 87], '#8897A0', 2450, 0.036, 5, 1650, 14, 2.0, 'splash'],
  ['Chill Capybara', 'heavy', [50, 56, 34, 24, 66, 24, 72, 82, 50, 87], '#A9754A', 2950, 0.032, 4, 2200, 6, 1.4, 'frost'],
  ['Sleepy Sloth', 'heavy', [50, 56, 33, 28, 67, 28, 71, 82, 50, 87], '#BC9E82', 3100, 0.034, 3, 2400, 6, 1.6, 'shockwave'],
  ['March Hare', 'nimble', [50, 56, 34, 25, 66, 25, 76.5, 78.5, 50, 87], '#D9A066', 1750, 0.038, 11, 680, 20, 2.4, 'hearts'],
  ['Monkey', 'nimble', [50, 56, 25, 37.8, 75, 37.8, 73.2, 79.4, 50, 86], '#D97706', 1780, 0.04, 8, 920, 14, 2.5, 'stars'],
];

const FIGHTER_CREATURES: Record<string, FighterCreatureMeta> = Object.fromEntries(
  FIGHTER_ROWS.map(([name, massClass, [hx, hy, lx, ly, rx, ry, tx, ty, px, py], auraColor, breathCycleMs, breathIntensity, earSwayDeg, tailCycleMs, tailWagDeg, idleTiltDeg, signatureMotif]) => [
    name,
    {
      massClass,
      pivots: {
        head: { x: hx, y: hy },
        leftEar: { x: lx, y: ly },
        rightEar: { x: rx, y: ry },
        tail: { x: tx, y: ty },
        paws: { x: px, y: py },
      },
      personality: {
        name, auraColor, breathCycleMs, breathIntensity, earSwayDeg,
        tailCycleMs, tailWagDeg, idleTiltDeg, signatureMotif,
      },
    },
  ])
);

function getFighterCreature(characterName?: string | null): FighterCreatureMeta | undefined {
  if (!characterName) return undefined;
  const canonical = normalizeFighterName(characterName);
  return Object.prototype.hasOwnProperty.call(FIGHTER_CREATURES, canonical) ? FIGHTER_CREATURES[canonical] : undefined;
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
