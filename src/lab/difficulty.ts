/**
 * The three ways to climb Summit Peak (`difficulty.ts`).
 *
 * Standard is the climb as it was balanced. Challenging has tougher foes. Big Brain adds one more trait to every
 * floor, which is a different puzzle and not only a bigger number: a fourth trait already pays x1.6 Set damage.
 */
import type { AttributeName } from '@/types';
import type { CraftIconName } from '@/components/papercraft';
import { enemyForLabFloor } from './catalog';
import type { LabDifficultyId, LabEnemyDef } from './types';

export interface LabDifficultyDef {
  id: LabDifficultyId;
  name: string;
  /** One plain line under the buttons. */
  line: string;
  icon: CraftIconName;
  color: string;
  foeHp: number;
  extraTrait: boolean;
  /** How many styles a win lets you keep. */
  styles: number;
}

export const LAB_DIFFICULTIES: readonly LabDifficultyDef[] = [
  { id: 'standard', name: 'Standard', line: 'The climb as it was meant to be.', icon: 'star', color: '#2D8A8A', foeHp: 1, extraTrait: false, styles: 1 },
  { id: 'challenging', name: 'Challenging', line: 'Foes have 80% more health. Win 2 styles.', icon: 'campfire', color: '#C2410C', foeHp: 1.8, extraTrait: false, styles: 2 },
  { id: 'big_brain', name: 'Big Brain', line: 'One more trait on every floor. Win 3 styles.', icon: 'sparkles', color: '#7C3AED', foeHp: 1.6, extraTrait: true, styles: 3 },
];

export const labDifficulty = (id: LabDifficultyId | undefined | null): LabDifficultyDef =>
  LAB_DIFFICULTIES.find(d => d.id === id) ?? LAB_DIFFICULTIES[0];

/** 0, 1, 2: also the number a co-op room carries in its `ascension` field. */
export const labDifficultyRank = (id: LabDifficultyId | undefined | null): number =>
  Math.max(0, LAB_DIFFICULTIES.findIndex(d => d.id === id));

export const labDifficultyFromRank = (rank: number | undefined | null): LabDifficultyId =>
  LAB_DIFFICULTIES[Math.max(0, Math.min(LAB_DIFFICULTIES.length - 1, Math.floor(rank ?? 0)))].id;

const TRAIT_ORDER: readonly AttributeName[] = ['shape', 'color', 'number', 'shading'];

const oneMore = (traits: readonly AttributeName[]): AttributeName[] => {
  const extra = TRAIT_ORDER.find(t => !traits.includes(t));
  return TRAIT_ORDER.filter(t => traits.includes(t) || t === extra);
};

/** The foe on a floor, at this difficulty. Every screen and the engine ask here, so they always agree. */
export const labEnemyFor = (floor: number, difficulty?: LabDifficultyId | null): LabEnemyDef => {
  const foe = enemyForLabFloor(floor);
  const d = labDifficulty(difficulty);
  if (d.foeHp === 1 && !d.extraTrait) return foe;
  const hp = Math.round((foe.hp * d.foeHp) / 5) * 5;
  if (!d.extraTrait) return { ...foe, hp };
  const startTraits = oneMore(foe.startTraits);
  const shiftTraits = foe.shiftTraits ? oneMore(foe.shiftTraits) : undefined;
  const shifts = Boolean(shiftTraits && shiftTraits.some(t => !startTraits.includes(t)));
  return {
    ...foe, hp, startTraits,
    shiftAtHpPct: shifts ? foe.shiftAtHpPct : undefined,
    shiftTraits: shifts ? shiftTraits : undefined,
    shiftBanner: shifts ? (shiftTraits!.length >= 4 ? 'All 4 traits! Sets hit ×1.6' : 'The traits changed!') : undefined,
  };
};
